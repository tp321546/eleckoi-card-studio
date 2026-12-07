/* 自动同步自 prototype/engine.js —— 别直接改这个文件，改那个再跑 build-plugin.mjs */
/* 自动同步自 prototype/engine.js —— 别直接改这个文件，改那个再跑 build-plugin.mjs */
/* ============================================================
   engine.js  ·  共享引擎
   ------------------------------------------------------------
   制作器（浏览器）和运行端插件（DSH cordis 插件）用的是同一份。

   约束：**顶层只能用 var / function**，不能有 const / let / import / export
   —— 插件在 Node 里用 vm.runInContext 加载它，const/let 不会挂到 global 上。

   所以这里不放任何 UI 代码，也不碰 CARD / STATE / STORE 这些界面全局。
   纯函数：给输入，出结果。
   ============================================================ */

/* ---------- 可调配置（作者可改，界面在「参数」页） ---------- */
var CONFIG = {
  T_full: 0.72, T_digest: 0.48, T_index: 0.24,
  W_S: 0.65, W_I: 0.20, W_G: 0.15,
  kappa: 1.0,
  coef_imp: 0.30, coef_deg: 0.10, maxDeg: 5,
  life_base: 0.5, life_span: 1.5,
  quota_full: 2, quota_digest: 5, quota_index: 30,
  index_listed: 5,      /* 索引卡实际点名几条，其余用"另有 N 条"声明 */
  compete_limit: 12,    /* 一轮里同时竞争的候选数安全线 */
  mmr_lambda: 0.30,     /* 干扰惩罚强度，越大越不容忍重复 */
  /* AI 自己说出来的名词算多重。1.0 = 和玩家一样，0 = 完全不算。
     默认 0.5 —— 玩家说才算「真的提到」，AI 说是「故事里带到」，
     降一半但**不归零**：不然 AI 主动引入的东西下一轮就接不上了。 */
  w_ai: 0.50
};

/* 出厂默认值，供「一键默认」还原 */
var CONFIG_DEFAULTS = Object.assign({}, CONFIG);


/* ============================================================
   滑条配色 / 范围 / 公式说明 —— 全删了
   ------------------------------------------------------------
   SLIDER_LO/HI、hexToRgb、mixHex、sliderColor、CONFIG_LIMITS、
   VAR_DOCS 这一批都是给已删的「参数页」用的（拖滑块改数字，
   而那些数字运行时不存在）。没有一处调用了。
   ============================================================ */
function resetConfig() {
  Object.keys(CONFIG_DEFAULTS).forEach(function (k) { CONFIG[k] = CONFIG_DEFAULTS[k]; });
  rebuildTiers();
}
/* configChanged 删了 —— 只服务已删的参数页。 */



/* ---------- 板块参数表 ---------- */
var BOARDS = {
  entity: {
    label: '实体', hint: '这写的是「谁（实体）」', color: '#5aa9e6',
    subs: {
      person_main:  { label: '人物 · 主要/在场', minTier: 'digest',  F_base: 0.34, F_max: 0.48, w_t: 0.60, w_tau: 0.40, h_t_eff: 48, h_tau_eff: 30, what: "主角、常驻的伙伴 —— 每一轮都该在场的人" },
      person_minor: { label: '人物 · 次要/离场', minTier: 'index',   F_base: 0.12, F_max: 0.24, w_t: 0.60, w_tau: 0.40, h_t_eff: 40, h_tau_eff: 20, what: "偶尔露面的配角、还没认识的人 —— 离场就不占地方" },
      org:          { label: '组织',             minTier: 'index',   F_base: 0.12, F_max: 0.24, w_t: 0.55, w_tau: 0.45, h_t_eff: 60, h_tau_eff: 45, what: "队伍、门派、公司、势力" },
      place:        { label: '地点',             minTier: 'index',   F_base: 0.12, F_max: 0.24, w_t: 0.55, w_tau: 0.45, h_t_eff: 48, h_tau_eff: 30, what: "城镇、房间、地牢 —— 故事发生在哪儿" },
      item_key:     { label: '物品 · 关键',      minTier: 'index',   F_base: 0.12, F_max: 0.24, w_t: 0.70, w_tau: 0.30, h_t_eff: 18, h_tau_eff: 10, what: "剧情绕不开的道具（那把钥匙、那封信）" },
      item_plain:   { label: '物品 · 普通',      minTier: 'index',   F_base: 0.06, F_max: 0.24, w_t: 0.70, w_tau: 0.30, h_t_eff: 8,  h_tau_eff: 5 , what: "普通装备、杂物 —— 提到才想起来" },
      creature:     { label: '种族生物',         minTier: 'index',   F_base: 0.12, F_max: 0.24, w_t: 0.55, w_tau: 0.45, h_t_eff: 60, h_tau_eff: 45, what: "非人的族类：妖怪、精灵、异兽" },
      ambient:      { label: '氛围 / 路人',      minTier: 'dormant', F_base: 0.00, F_max: 0.06, w_t: 0.85, w_tau: 0.15, h_t_eff: 6,  h_tau_eff: 2 , what: "背景板：街上的摊贩、天气、闲聊" }
    }
  },
  event: {
    label: '事件', hint: '这写的是「什么事（事件）」', color: '#e6a15a',
    subs: {
      main:    { label: '主线 · 进行中', minTier: 'digest', F_base: 0.34, F_max: 0.48, w_t: 0.70, w_tau: 0.30, h_t_eff: 60,  h_tau_eff: 45, what: "正经推进的那条线" },
      side:    { label: '支线 · 进行中', minTier: 'index',  F_base: 0.12, F_max: 0.24, w_t: 0.80, w_tau: 0.20, h_t_eff: 24,  h_tau_eff: 15, what: "支线、小任务、约好的事" },
      history: { label: '背景史事',      minTier: 'index',  F_base: 0.12, F_max: 0.24, w_t: 0.25, w_tau: 0.75, h_t_eff: 240, h_tau_eff: 360, what: "已经过去的事 —— 交代世界用" },
      done:    { label: '已完成 · 转史事', minTier: 'index', F_base: 0.12, F_max: 0.24, w_t: 0.25, w_tau: 0.75, h_t_eff: 200, h_tau_eff: 300, what: "做过的事，收进档案不再每轮提" }
    }
  },
  concept: {
    label: '概念', hint: '这写的是「什么规矩（概念）」', color: '#e879b9',
    subs: {
      secret:  { label: '秘密真相',   minTier: 'digest', F_base: 0.34, F_max: 0.48, w_t: 0.10, w_tau: 0.90, h_t_eff: 600, h_tau_eff: 720, what: "玩家还不知道的底牌" },
      theme:   { label: '主题母题',   minTier: 'digest', F_base: 0.34, F_max: 0.48, w_t: 0.20, w_tau: 0.80, h_t_eff: 400, h_tau_eff: 600, what: "故事在讲什么（孤独、救赎、长大）" },
      rule:    { label: '世界观规则', minTier: 'index',  F_base: 0.12, F_max: 0.24, w_t: 0.30, w_tau: 0.70, h_t_eff: 240, h_tau_eff: 360, what: "这个世界怎么运转 —— 什么能做、什么不能" },
      power:   { label: '力量体系',   minTier: 'index',  F_base: 0.12, F_max: 0.24, w_t: 0.30, w_tau: 0.70, h_t_eff: 240, h_tau_eff: 360, what: "等级、技能、法术、战斗规则" },
      culture: { label: '社会文化',   minTier: 'index',  F_base: 0.12, F_max: 0.24, w_t: 0.30, w_tau: 0.70, h_t_eff: 180, h_tau_eff: 300, what: "风俗、节日、语言、钱怎么花" },
      /* 写代码的地方。ElecKoi 里对应 contentMode:'ejs'
         —— 要么是「动态控制器」（渲染结果成为 Agent 必读），要么是「引用设定」（供控制器 getwi 读） */
      code:    { label: '动态条目 / 控制器', minTier: 'index', F_base: 0.12, F_max: 0.24, w_t: 0.30, w_tau: 0.70, h_t_eff: 240, h_tau_eff: 360, what: "会被当成程序跑的条目（每轮算一遍）" }
    }
  }
};

/* ============================================================
   细项图标
   ------------------------------------------------------------
   用户：「还要加一个不同细项的分支图标，比如物品就给一个箱子图标，
          人物就是人的图标等。」

   **为什么单独一张表，而不是塞进每个细项定义里。**
   BOARDS 那张表里每个细项还挂着一堆运行时参数（F_base / w_t / h_t_eff…），
   那部分是**数值**，这一部分是**外观** —— 混在一起以后想改图标得先
   在一堆浮点数里找。分开之后这里一眼能扫完。

   下面是合并函数：把图标贴回 BOARDS，树那边照旧读 b.subs[sk].icon。
   ============================================================ */
var SUB_ICONS = {
  entity: {
    person_main:  '👤',   /* 人 */
    person_minor: '👥',   /* 两个人 = 次要 */
    org:          '🏛',   /* 建筑立柱 = 组织 */
    place:        '📍',   /* 图钉 = 地点 */
    item_key:     '🗝',   /* 钥匙 = 关键物品 */
    item_plain:   '📦',   /* 箱子 = 普通物品（用户点名要的那个） */
    creature:     '🐾',   /* 爪印 = 生物 */
    ambient:      '🌫'    /* 雾 = 氛围/路人 */
  },
  event: {
    main:    '🎯',   /* 靶心 = 主线 */
    side:    '📌',   /* 图钉 = 支线 */
    history: '📜',   /* 卷轴 = 背景史事 */
    done:    '✅'    /* 勾 = 已完成 */
  },
  concept: {
    secret:  '🔒',   /* 锁 = 秘密 */
    theme:   '🎭',   /* 面具 = 主题母题 */
    rule:    '📐',   /* 尺规 = 规则 */
    power:   '⚡',   /* 闪电 = 力量体系 */
    culture: '🏮',   /* 灯笼 = 社会文化 */
    code:    '💻'    /* 电脑 = 动态条目 / 控制器 */
  }
};
/* 贴回 BOARDS。找不到对应细项就留空 —— 不报错，界面照常能用。 */
Object.keys(SUB_ICONS).forEach(function (bk) {
  var g = BOARDS[bk];
  if (!g) return;
  Object.keys(SUB_ICONS[bk]).forEach(function (sk) {
    if (g.subs[sk]) g.subs[sk].icon = SUB_ICONS[bk][sk];
  });
});

/* ---------- 四档（跟随 CONFIG，可调） ---------- */
var TIERS = [
  { id: 'full',    label: '完整讲给 AI 听', plain: '完整讲', min: 0.72, color: '#4ade80' },
  { id: 'digest',  label: '只提一句',       plain: '提一句', min: 0.48, color: '#a3e635' },
  { id: 'index',   label: '只在名单里挂着', plain: '挂名单', min: 0.24, color: '#94a3b8' },
  { id: 'dormant', label: '完全搁下了',     plain: '搁下了', min: 0,    color: '#475569' }
];

function rebuildTiers() {
  TIERS[0].min = CONFIG.T_full;
  TIERS[1].min = CONFIG.T_digest;
  TIERS[2].min = CONFIG.T_index;
}
rebuildTiers();

function tierOf(P) {
  for (var i = 0; i < TIERS.length; i++) if (P >= TIERS[i].min) return TIERS[i];
  return TIERS[TIERS.length - 1];
}

/* ---------- 重要度档位 ---------- */
var STARS = [
  { v: 10, label: '核心',   mark: '★★★', color: '#f5c451' },
  { v: 7,  label: '重要',   mark: '★★',  color: '#c9b458' },
  { v: 4,  label: '常规',   mark: '★',   color: '#8a9bb0' },
  { v: 2,  label: '次要',   mark: '·',   color: '#6b7a8f' },
  { v: 0,  label: '一次性', mark: '∘',   color: '#556070' }
];

function starOf(v) {
  var best = STARS[STARS.length - 1];
  for (var i = 0; i < STARS.length; i++) if (v >= STARS[i].v) { best = STARS[i]; break; }
  return best;
}

/* ---------- 可见性作用域 ---------- */
var AGENTS = [
  { id: 'narrator',       label: '导演 / 叙事' },
  { id: 'character:ren',  label: '角色 · 凌霜' },
  { id: 'system',         label: '世界观 / 设定校验' }
];

function scopeOf(entry) {
  if (entry.scope) return entry.scope;
  if (entry.visibility === 'restricted') return ['narrator'];
  return ['narrator', 'character:ren', 'system'];
}

/* ---------- 推导 ---------- */
/* 兜底参数 —— 板块/子板块对不上时用它。
   以前这里返回 null，导致手改 frontmatter 写错一个子板块就整页崩。 */
var FALLBACK_SUB = {
  label: '未知子板块', minTier: 'dormant',
  F_base: 0, F_max: 0.12, w_t: 0.6, w_tau: 0.4, h_t_eff: 24, h_tau_eff: 24
};

function subParams(entry) {
  var b = BOARDS[entry.board];
  if (b && b.subs[entry.sub]) return b.subs[entry.sub];
  return FALLBACK_SUB;          /* 永远不返回 null */
}

/* 对不上就说出来，别默默用兜底值 */
function subIssue(entry) {
  var b = BOARDS[entry.board];
  if (!b) return '板块「' + entry.board + '」不存在';
  if (!b.subs[entry.sub]) return '子板块「' + entry.sub + '」不在「' + b.label + '」下面';
  return '';
}

/* ============================================================
   **`entity/person_main` 这种键 → 给人看的中文名。**
   ------------------------------------------------------------
   用户：「设定库页面，entity/person_main 41 …… 这些添加中文解释。」

   BOARDS 里本来就写着中文名（label）和一句「什么该放这儿」（what），
   只是那块分布图**直接把键印上去了** —— 白白浪费了已经有的东西。

   为什么要留着原键：**它是 AI 看到的那个路径**。
   `eleckoi_glob_setting_files` 返回的就是 `entity/person_main`，
   所以两个都给 —— 中文给人看，键给「AI 看到的是什么」对账用。
   ============================================================ */
function 细名(k) {
  const p = String(k == null ? '' : k).split('/');
  const b = BOARDS[p[0]];
  if (!b) return String(k == null ? '' : k);
  const s = b.subs[p[1]];
  return (s && s.label) || String(k == null ? '' : k);
}
function 板名(k) {
  const b = BOARDS[String(k == null ? '' : k).split('/')[0]];
  return (b && b.label) || String(k == null ? '' : k);
}
/* 那个格子的小图标（SUB_ICONS 那张表已经贴进 BOARDS 了）*/
function 细分图标(k) {
  const p = String(k == null ? '' : k).split('/');
  const b = BOARDS[p[0]];
  const s = b && b.subs[p[1]];
  return (s && s.icon) || '·';
}
/* 鼠标停上去看的那句 —— 这个格子该放什么 */
function 细说明(k) {
  const p = String(k == null ? '' : k).split('/');
  const b = BOARDS[p[0]];
  const s = b && b.subs[p[1]];
  if (!s) return '';
  return (s.what || '') + (s.what ? '\n\n' : '') + 'AI 看到的路径：' + p[0] + '/' + p[1];
}

function defaultLifeMul(I) { return CONFIG.life_base + CONFIG.life_span * I; }

function deriveParams(entry, ctx) {
  var sub = subParams(entry);
  var I = entry.importance / 10;
  var degIn = ctx.inDegree(entry.short);
  var degNorm = Math.min(1, degIn / CONFIG.maxDeg);
  var ovr = entry.ovr || {};

  var Fraw = sub.F_base + CONFIG.coef_imp * I + CONFIG.coef_deg * degNorm;
  var Fd = Math.min(Fraw, sub.F_max);
  var F = (ovr.F == null) ? Fd : Math.max(0, Math.min(ovr.F, sub.F_max));

  var dLife = defaultLifeMul(I);
  var lifeMul = (ovr.lifeMul == null) ? dLife : Math.max(0.1, Math.min(ovr.lifeMul, 5));

  var h_t_eff = sub.h_t_eff * lifeMul;
  var h_tau_eff = sub.h_tau_eff * lifeMul;
  var h_t_raw = sub.w_t * h_t_eff;
  var h_tau_raw = sub.w_tau * h_tau_eff;

  return {
    sub: sub, I: I, degIn: degIn, degNorm: degNorm,
    Fraw: Fraw, Fd: Fd, F: F, F_max: sub.F_max, F_base: sub.F_base,
    dLife: dLife, lifeMul: lifeMul,
    h_t_eff: h_t_eff, h_tau_eff: h_tau_eff, h_t_raw: h_t_raw, h_tau_raw: h_tau_raw,
    S0: I, overridden: (ovr.F != null || ovr.lifeMul != null)
  };
}

/* 双时钟衰减 */
function decayFactor(d, dt, dtau) {
  var delta = d.sub.w_t * (dt / d.h_t_raw) + d.sub.w_tau * (dtau / d.h_tau_raw);
  return Math.pow(2, -delta);
}

/* 触及（饱和式） */
/* 注意：一轮最多算一次，所以这里没有「说多次叠加」的档。 */
var MENTION = { name: 1.0, refer: 0.6, brush: 0.3 };

function touchS(S, m) {
  var gain = 1 - Math.pow(2, -m / CONFIG.kappa);
  return Math.min(1, S + (1 - S) * gain);
}

/* 优先级 */
function priorityOf(S, I, G, F) {
  return Math.max(F, CONFIG.W_S * S + CONFIG.W_I * I + CONFIG.W_G * G);
}

/* ---------------- 注意力：内容重叠度 + 干扰惩罚排序 ---------------- */

/* ============================================================
   **把一条规则编译成真正的正则。**
   ------------------------------------------------------------
   用户：「试一下里面……状态栏，正则，开场白等渲染出来的效果为什么没显示？」

   查出来一个**大 bug**：从酒馆卡导进来的正则，查找式存的是
   **正则字面量** —— 带斜杠和旗标的那种：

     /\[宝可梦状态栏_始\]([\s\S]*?)\[宝可梦状态栏_末\]/s

   而工作室原来是这么用的：

     new RegExp(r.pattern, r.flags || 'g')

   于是整个 `/.../s` 被当成**模式本身** —— 它在文里去找字面量的斜杠。
   **永远不可能匹配。** 所以：
     · 「试一下」里 7 条正则全部不命中
     · 状态栏 / 论坛 / 洛托姆手机 …一律没渲染
     · 玩家那边同样跑不出来（导出的卡里存的也是这个写法）

   这是**从酒馆卡导进来就带着的问题**，不是某一张卡的。

   **两种写法都得认**（作者手写时也会写 `/.../gi`）：
     字符串 '/abc/gi'  → 正则 /abc/gi
     字符串 'abc'      → 正则 /abc/   用规格里给的旗标，没有就 g
     已经是正则        → 原样返回（沙箱里 realm 不同，不能 instanceof）
   ============================================================ */
function 编译正则(式, 旗) {
  /* 鸭子类型 —— 测试沙箱的 realm 和这里不是一个，instanceof 会误判 */
  if (式 && typeof 式.test === 'function' && typeof 式.source === 'string') return 式
  var t = String(式 == null ? '' : 式)
  var m = /^\/([\s\S]*)\/([dgimsuvy]*)$/.exec(t)
  if (m) {
    try { return new RegExp(m[1], m[2] || 'g') } catch (e) { return null }
  }
  try { return new RegExp(t, 旗 || 'g') } catch (e) { return null }
}

/* ============================================================
   **ElecKoi 怎么读「查找式」—— 逐字照它的解析器。**
   ------------------------------------------------------------
   上面那个 `编译正则` 是**我们自己的**读法（宽松，两种写法都认），
   合作室里预览、试一下都用它 —— 那是对的。

   但**卡交到 ElecKoi 手里是另一套规则**：

     function parseRegexPattern(pattern) {            // dsh-product-data
       const trimmed = pattern.trim()
       if (trimmed.length >= 3 && trimmed.startsWith('/')) {
         const closing = trimmed.lastIndexOf('/')       // ← 最后一个斜杠
         if (closing > 0) return { body: trimmed.slice(1, closing), flags: trimmed.slice(closing + 1) }
       }
       return { body: trimmed, flags: '' }
     }
     supportedFlags = new Set(['g', 'i', 'm', 's'])     // ← 只认这四个

   而 decodePortableRegexRules 里：

     const validationMessage = validateRegexRule(rule)   // 真的 new RegExp 一遍
     if (validationMessage) throw new Error(`角色卡正则"…"无效：${validationMessage}`)

   一抛，**整张卡导不进去**（那个 throw 一路上没人接）。

   ---- 两套读法在哪儿会分叉 ----

     写法            我们的编译正则        ElecKoi
     /foo/x          认不出来→当裸串      抛错「不支持的正则标志：x」
     /a/b/c          认不出来→当裸串      抛错（body=a/b, flags=c）
     /[/             编译失败→报不合法    抛错（正则本身不合法）
     \[X\]/g         编译成功、永远不命中  编译成功、永远不命中（一样）

   前三行就是我们导出成功、拖进去被拒的原因 —— 而工作室一个字都不报
   （`regexValidate` 用的是我们那套读法）。**这正是「规格体检」该管的事。**
   ============================================================ */
function 埃解正则(pattern) {
  var t = String(pattern == null ? '' : pattern).trim()
  if (t.length >= 3 && t.charAt(0) === '/') {
    var c = t.lastIndexOf('/')
    if (c > 0) return { body: t.slice(1, c), flags: t.slice(c + 1) }
  }
  return { body: t, flags: '' }
}
function 埃支持旗标() { return ['g', 'i', 'm', 's'] }
/* ============================================================
   **忠实于 ElecKoi 的编译 —— 「试一下」必须用它。**
   ------------------------------------------------------------
   上面那段照着解析器抄了 `parseRegexPattern`，但**漏了应用那一半**：

     if (!parsed.flags.includes('g')) {
       const match = expression.exec(text)      // 只 exec 一次
       …                                          // 只替换这一处
     }

   也就是说：**不写 `/…/g` 就只替换第一处。**

   而工作室这边 `applyRegexRules` 传的是 `r.flags || 'g'` ——
   正则规则根本没有 `flags` 这个字段（那是卡条目的），所以恒等于 'g'：
   **工作室一直在「替换全部」。**

   于是：一段回复里有两块【状态】时，「试一下」两块都变好看，
   进卡里只有第一块被渲染 —— **预览在撒谎**。

   这个函数就是照 ElecKoi 那半边做的：用解析出来的旗标，不塞默认值。
   ============================================================ */
function 埃编译(式) {
  var p = 埃解正则(式)
  try { return new RegExp(p.body, p.flags) } catch (e) { return null }
}

/* 这条规则会不会「只替换第一处」（= 作者忘了写 /…/g）。 */
function 埃只管第一处(式) {
  return 埃解正则(式).flags.indexOf('g') < 0
}

/* 这条规则 ElecKoi 收不收。收 → null；不收 → 一句为什么。 */
function 埃正则会拒(规则) {
  var 式 = String((规则 && 规则.pattern) || '')
  if (!式.trim()) return null          /* 空的它会编译成空正则，不抛 */
  var p = 埃解正则(式)
  var 认 = 埃支持旗标()
  var 坏 = []
  p.flags.split('').forEach(function (f) { if (认.indexOf(f) < 0 && 坏.indexOf(f) < 0) 坏.push(f) })
  if (坏.length) {
    return 'ElecKoi 不认这些正则标志：' + 坏.join('') + '（它只认 g i m s）—— 它会直接拒收整张卡'
  }
  try { new RegExp(p.body, p.flags) } catch (e) {
    return '正则本身不合法：' + ((e && e.message) || e) + ' —— ElecKoi 会拒收整张卡'
  }
  return null
}

/* 能过 ElecKoi，但「看着就是写错了」的写法。返回 null 或者一句提醒。

   **只报很确定的那种。** 猜错一条，作者会去改一个本来就对的正则 ——
   比漏报一条麻烦得多（用户的话：猜错的比不猜麻烦）。 */
function 埃正会静默失效(规则) {
  var t = String((规则 && 规则.pattern) || '').trim()
  if (!t) return null
  if (t.charAt(0) === '/') return null      /* 按字面量写法读的，交给上面那条管 */
  /* 尾巴上挂着 /g /gi 之类、开头又没有斜杠。
     ElecKoi 会把它当**光秃秃的模式** —— 于是它去找字面量的「/g」，永远命中不了。
     判据收紧一点：尾巴必须**全是标志字母**，免得把 `a/gi` 这种真模式误伤。 */
  var m = /\/([gims]{1,4})$/.exec(t)
  if (!m) return null
  return '查找式尾巴上挂着「/' + m[1] + '」，开头却没有斜杠 —— ' +
    'ElecKoi 会把它当光秃秃的模式，于是去匹配字面量的斜杠 —— 永远命中不了。' +
    '想要标志就写成 /…/' + m[1] + '，不想要就把尾巴去掉'
}

/* ============================================================
   **「宏运行时」——目标里有「设定内容」又带 `{{` 的规则会炸整轮。**
   ------------------------------------------------------------
   用户报的（玩《道渊》时）：

     Regex rule im12 requires the macro runtime

   查 ElecKoi 源码，那句是这么抛的（`dsh-product-data`）：

     const expand = (value, escape) => {
       if (!value.includes('{{')) return value;
       if (!options.expandMacros) throw new Error(`Regex rule ${rule.id} requires the macro runtime`);
       return options.expandMacros(value, escape);
     };

   而它被套在三样东西上：pattern（开了替换时）、trimStrings、**替换串**。

   **关键是：它查的是「有没有连续两个花括号」这个纯文本特征**，
   不看那到底是不是宏。替换串里是一整段 HTML/JS 的时候，
   代码里出现 `{{` 太正常了 —— 照样判成「需要宏」。

   然后是致命的一步：ElecKoi 有三处调正则**不传 options**，
   其中一处在**构建提示词**时给「设定内容」套规则：

     transformCollectionSurface(entry.content, regexRules, 'SettingContent', 'Prompt')

   那里没有 `expandMacros` —— 于是**每轮都抛**，整轮提示词构建失败。
   用户看到的就是「提示错误：Regex rule … requires the macro runtime」。

   判据（三条同时成立才报）：
     ① 规则是开着的
     ② 目标里有 SettingContent（卡里是 placement 含 5）
     ③ pattern / 替换串 / trimStrings 里出现 `{{`
   （另外两处不传 options 的调用点是「试跑一条规则」和另一个 surface，
     前者只在作者点按钮时炸，不那么要命。）
   ============================================================ */
function 埃要宏(r) {
  if (!r || r.enabled === false) return ''
  var 目 = (r.targets || r.作用目标 || [])
  if (!Array.isArray(目)) 目 = []
  if (目.indexOf('SettingContent') < 0) return ''
  var 拼 = String(r.pattern || '') + String(r.replacement || '') +
    ((r.trimStrings || []).join ? (r.trimStrings || []).join('') : '')
  if (拼.indexOf('{{') < 0) return ''
  return '目标里有「设定内容」，而正文里出现了连续两个花括号 `{{` —— ' +
    'ElecKoi 构建提示词的那一步**没有宏运行时**，会直接抛 ' +
    '`Regex rule … requires the macro runtime`，**整轮提示词就构不出来了**。' +
    '（它只认「有没有 `{{`」这个文本特征，不看你那是不是宏 —— ' +
      '替换串里是一段 HTML / JS 的时候最容易踩。）' +
    '改法：这类规则大多是给**显示**用的 —— 勾上「只在显示时套」，' +
      '或者把目标里的「设定内容」去掉。'
}

/* ============================================================
   **做卡的人最容易踩的一脚：规则被 ElecKoi 从中间劈开。**
   ------------------------------------------------------------
   用户报的（《千恋万花》）：

     「主界面不应该出现大量代码，应该是一个类似 galgame 的窗口」

   查出来了，**卡本身没写错**：四条正则接力把 `<gal>` 和 `|…|` 拼成
   一整页 HTML，拼完是一份完整文档，ElecKoi 是会渲染成窗口的。

   问题出在 ElecKoi 的**一条额外处理**上：
   它给**每一条规则**的替换串单独看一眼 —— 如果那段「长得像一段 HTML」
   （有带 class/style 的标签，或者成对的 <div>…</div>），
   就给它两边加上 `<!-- eleckoi:rich-replacement:start/end -->` 标记，
   意思是「这一段单独当一个小页面渲染」。

   单条出整页 HTML 的卡这么处理是对的。
   但**接力拼页面的卡就被劈开了**：

     标记之前  →  ```html + 整个 CSS/HTML 头   →  当代码块显示
     标记之内  →  一小段 HTML                   →  渲染成小窗口
     标记之后  →  对话数据 + 一大段 JS          →  当代码块显示

   **玩家看到的就是「一大坨代码中间夹着个小方块」。**
   而作者看不出来 —— 每条规则单看都对。

   判据（三条同时成立才报）：
     ① 这张卡里**有规则开了代码围栏**（替换串以 ``` 开头）
     ② 另一条规则的替换串**像个 HTML 片段**（带 class/style 的标签，
        或成对的 <div>…</div>），而且它自己**不是**完整文档
        （没有以 ``` 开头、没有 <!doctype html>）
     ③ 它也没被围栏包住

   改法：**把那条合并进开围栏的那一条**（一条规则一次产出整页），
   或者让它的替换串别带 HTML 标签（把 HTML 交给页面里的 JS 去建）。
   ============================================================ */
function 有带属性的标签(t) {
  return /<(?:a|abbr|address|article|aside|b|blockquote|body|button|canvas|caption|code|dd|details|dialog|div|dl|dt|em|fieldset|figcaption|figure|footer|form|h[1-6]|head|header|i|iframe|img|input|label|li|main|nav|ol|p|pre|q|section|select|small|span|strong|sub|summary|sup|svg|table|td|textarea|th|thead|tr|u|ul|video)\s+[^>]*?(?:style|class|id|on[a-z]+|data-[a-z0-9_-]+)\s*=/i.test(t)
}
function 有成对块(t) {
  return /<(div|section|article|main|header|footer|nav|aside|table|form|button|details|dialog|canvas|svg)(?:\s[^>]*)?>[\s\S]*?<\/\1\s*>/i.test(t)
}
function 是完整文档(t) {
  const s = String(t).trim()
  if (/^(?: {0,3})(?:`{3,}|~{3,})/.test(s)) return true   /* 自己开了围栏 */
  return /<!doctype\s+html/i.test(s) || /<html[\s>]/i.test(s) || /<head[\s>]/i.test(s)
}
/* 这条替换串会被 ElecKoi 单独包上「富消息」标记吗 */
function 看像HTML片段(t) {
  const s = String(t || '')
  if (!s.includes('<')) return ''
  if (是完整文档(s)) return ''
  if (有成对块(s) || 有带属性的标签(s)) return '像一段 HTML'
  return ''
}

/* 一次体检一批规则 —— 导出前的规格体检和正则页都用这一份。 */
function 正则体检(规则们) {
  var 拒 = [], 疑 = []
  var 规则们2 = Array.isArray(规则们) ? 规则们 : []
  /* **先看整批：有没有人开围栏。** 开了围栏才谈得上「被劈开」。 */
  var 有开围栏的 = 规则们2.some(function (r) { return /^(?: {0,3})(?:`{3,}|~{3,})/.test(String((r && r.replacement) || '').trim()) })
  ;规则们2.forEach(function (r) {
    var 名 = String((r && r.name) || '').slice(0, 30) || '(没名字)'
    var a = 埃正则会拒(r)
    if (a) 拒.push({ 名: 名, 为什么: a })
    var b = 埃正会静默失效(r)
    if (b) 疑.push({ 名: 名, 为什么: b })
    var c = 埃要宏(r)
    if (c) 拒.push({ 名: 名, 为什么: c })
    /* 整批里有人开围栏时，才检查这条会不会把那一页劈开 */
    if (有开围栏的 && 看像HTML片段(r && r.replacement)) {
      疑.push({ 名: 名, 为什么:
        '它的替换串是一段 HTML 片段（' + 看像HTML片段(r.replacement) + '），' +
        '而你这张卡里有别的规则在开代码围栏 —— ElecKoi 会给这一段' +
        '<b>单独包上「富消息」标记</b>，把那一页 HTML 从中间劈成两半：' +
        '标记之前当代码块、标记之后也当代码块，玩家看到的是一大坨代码。' +
        '改法：把这条并进开围栏那一条（一条规则一次产出整页），' +
        '或者让它的替换串不带 HTML（页面里的 JS 去建）。' })
    }
  })
  return { 拒: 拒, 疑: 疑 }
}

function normText(s) {
  return String(s == null ? '' : s).replace(/[^0-9A-Za-z\u4e00-\u9fa5]/g, '');
}
/* ============================================================
   **bigram 缓存 —— 同一个字符串只算一次。**
   ------------------------------------------------------------
   用户：「大型卡（150 多条词条），导入后，切换不通标签页，会很卡，
          甚至卡死，想尽一切办法优化。」

   量出来：设定库那一页 **37 秒**。根子在两处，这是第一处 ——
   `bigrams()` 每调一次就把整个字符串拆成上千个对象键。
   而它一次相似度计算要被调 4 遍（两条 × 名字+正文）。

   同一个条目的那两组 bigram 是**不变量**，算一次存着就行。
   缓存不能无限长（作者改一条就产生新字符串），所以满了整块清掉。
   ============================================================ */
var _bigram缓存 = {};
var _bigram键数 = 0;
function bigrams(s) {
  var 文 = String(s == null ? '' : s);
  var 有 = _bigram缓存[文];
  if (有) return 有;
  var t = normText(文), out = {};
  if (t.length < 2) { if (t) out[t] = 1; }
  else for (var i2 = 0; i2 < t.length - 1; i2++) { var g = t.slice(i2, i2 + 2); out[g] = (out[g] || 0) + 1; }
  /* 满了整块清 —— 简单，而且不会一直涨上去 */
  if (_bigram键数 > 4000) { _bigram缓存 = {}; _bigram键数 = 0 }
  /* 顺手把键数组存进去 —— 热循环里就不用每次 Object.keys 了。
     键名用 \u0000 开头：真正的大 bigram 只可能是 0-9A-Za-z汉字，撞不上。 */
  out['\u0000键'] = Object.keys(out);
  _bigram缓存[文] = out; _bigram键数++;
  return out;
}
/* 交集/并集之比，**直接吃 bigram 集**。

   **为什么不直接吃字符串：** 那样每次比较都要把两边重新拆一遍、
   再拿整串去查缓存（缓存键要哈希整条 240 字的正文）。
   `orderWithMMR` 里一次要比较几千回 —— 实测这一处占了整个 simlate 的大头。

   现在由调用方（orderWithMMR）把每条的 bigram 集**预算一次**，
   这里只做集合运算。 */
function jaccard集(A, B) {
  var ka = A['\u0000键'], kb = B['\u0000键'];
  if (!ka.length || !kb.length) return 0;
  /* **遍历短的那一边。** 交集大小跟遍历谁无关，但循环次数差很多 ——
     一条是「名字」（十几字），一条是「正文」（两百多字）。 */
  var 小 = ka, 大 = B, 小长 = ka.length;
  if (kb.length < ka.length) { 小 = kb; 大 = A; 小长 = kb.length }
  var inter = 0;
  for (var i = 0; i < 小长; i++) if (大[小[i]]) inter++;
  var union = ka.length + kb.length - inter;
  return union ? inter / union : 0;
}

/* 吃字符串的老写法 —— 留着给别处用（引擎自检里有） */
function jaccard(a, b) { return jaccard集(bigrams(a), bigrams(b)) }

/* 把一条设定的两套 bigram 集先算好。
   **键名很短**是有意的：这两个对象会被塞进热循环的比较函数里。 */
function 相似集(e) {
  return {
    名: bigrams([e.title].concat(e.aliases || []).join(' ')),
    文: bigrams((e.digest || '') + ' ' + String(e.body || '').slice(0, 240))
  };
}

/* 两条设定有多"像"。只算内容重叠，不算关系远近——关系近的往往是互补，不是重复 */
/* 两条设定有多"像"。只算内容重叠，不算关系远近 —— 关系近的往往是互补，不是重复 */
function similarity(a, b) {
  var x = 相似集(a), y = 相似集(b);
  return Math.min(1, 0.65 * jaccard集(x.名, y.名) + 0.35 * jaccard集(x.文, y.文));
}

/* 贪心 MMR：每次挑"分数 − λ×与已选的最大重叠"最高的那个 */
/* ============================================================
   **贪心 MMR：分数 − λ×与已选的最大重叠。**
   ------------------------------------------------------------
   用户：「大型卡（150 多条词条），导入后，切换不通标签页，会很卡，
          甚至卡死，想尽一切办法优化。」

   量出来：设定库那一页 **37 秒**（153 条）。

   老写法是「每挑出一条，就把整池子重算一遍」：

     while (pool.length) {                  // n 次
       for (i < pool.length)                // n 次
         for (j < out.length)               // n 次
           similarity(pool[i], out[j])      // ← 每次重建两组 bigram
     }

   即 **O(n³)**：153³ = 358 万次 similarity，每次又要拆上千个 bigram ——
   一共约 36 亿次操作。实测正好 37 秒。

   **但那个内层循环是白算的。** 我们要的只是「跟已选的那些里最像的一个」——
   每挑出一条，只要拿它跟剩下的各量一次、取较大的那个就行：

     maxSim[i] = max( 上轮存的 , similarity(pool[i], 刚挑出的) )

   于是 n² 而不是 n³（153² = 2.3 万次）。

   **结果必须一模一样** —— 这不是「差不多就行」的地方：
     · 初始 maxSim 要算上 forced 那几条（它们一开始就在 out 里）
     · 扫描顺序和并列时的取舍和老写法一致（都在池子里从前往后，谁先谁赢）
   专门写了条测试对比新旧两个版本的输出。
/* ============================================================
   **贪心 MMR：分数 − λ×与已选的最大重叠。**
   ------------------------------------------------------------
   用户：「大型卡（150 多条词条），导入后，切换不通标签页，会很卡，
          甚至卡死，想尽一切办法优化。」
        「有些卡会出现 2000 个条目……至少要能动。」

   老写法是「每挑出一条，就把整池子重算一遍」：

     while (pool.length) {                  // n 次
       for (i < pool.length)                // n 次
         for (j < out.length)               // n 次
           similarity(pool[i], out[j])      // ← 每次重建两组 bigram
     }

   即 **O(n³)**：153³ = 358 万次 similarity。第一轮优化把内层改成
   「只跟刚挑出的那条量一次」，降到 O(n²)（153² = 2.3 万次）。

   **但 2000 条时 n² 还是 400 万次 —— 实测「ElecKoi 预览」那一页 14 秒。**
   CPU 剖面显示 94% 的时间在 jaccard / bigrams。

   ---- 剪枝点在哪 ----

   配额是 `quota_full 2 + quota_digest 5 + quota_index 30 = 37` 条。
   赋值那一段是这么走的：每条要么 dormant（什么都不占），
   要么占掉 1 个配额单位。所以：

     **挑够 37 条「档位不是 dormant」的之后，剩下的注定全是 dormant。**

   而 MMR 之后的顺序，只对「谁会占掉配额」和「顺序」有影响 ——
   剩下的那些既然全 dormant，它们之间的先后就不影响赋值了。
   所以挑够就停，剩下的按**原顺序**接在后面。

   2000 条：400 万次 similarity → 约 7.4 万次。**50 倍。**

   **赋值结果和顺序都逐条对比过**（tests/40-scale.js 里那条对账测试
   把老算法整段抄进测试里，两边输出必须一模一样）。
   ============================================================ */
function orderWithMMR(rows, lambda) {
  var forced = rows.filter(function (r) { return !!r.forced; });
  var pool = rows.filter(function (r) { return !r.forced; });
  var out = forced.slice();

  /* ============================================================
     **把每条的 bigram 集先算好。**
     ------------------------------------------------------------
     原来是每次比较都现叫 `similarity(a, b)` —— 它内部要重建
     「标题+别名」和「摘要+正文前 240 字」两串字符串，再拿整串去查
     bigram 缓存（键是整条 240 字的正文，查一次要哈希一遍）。

     实测 153 条：一次 orderWithMMR 调 similarity **4842 次**，33 ms。
     一个页面渲染 55 ms 里它占一半多。

     现在每条只算一次集，比较时纯做集合运算。
     ============================================================ */
  var pool集 = pool.map(function (r) { return 相似集(r.e) });
  var forced集 = forced.map(function (r) { return 相似集(r.e) });
  var 像 = function (x, y) {
    return Math.min(1, 0.65 * jaccard集(x.名, y.名) + 0.35 * jaccard集(x.文, y.文));
  };

  /* 强制项之间也量一下重叠，只报警不剔除 */
  forced.forEach(function (r, i) {
    /* **用下标，不能用 o 上的什么字段。**
       forced.slice(0, i) 里第 k 个就是 forced 里的第 k 个 ——
       而 o 是「行」（{e, d, S…}），它身上没有自己的下标。
       （我第一版写了 `o.__i`，那是不存在的，会算出 undefined。） */
    forced.slice(0, i).forEach(function (o, k) {
      var s = 像(forced集[i], forced集[k]);
      if (s >= 0.5) r.clash = (r.clash ? r.clash + '、' : '') + o.e.short + ' ' + o.e.title;
    });
  });

  var n = pool.length;
  /* **挑够多少条就没必要再挑了。** 见上面那段说明。 */
  var 要挑够 = CONFIG.quota_full + CONFIG.quota_digest + CONFIG.quota_index;
  var 已占配额 = forced.length;   /* 强制项在最前面，它们先占 */
  var 挑够了 = 已占配额 >= 要挑够;

  var maxSim = new Array(n);
  var 活 = new Array(n);
  var 剩 = n;
  for (var i = 0; i < n; i++) {
    活[i] = true;
    /* **初始值必须算上 forced** —— 它们一开始就在 out 里，
       漏掉的话第一条挑出来的就不是同一个了。 */
    var m = 0;
    for (var f = 0; f < forced.length; f++) {
      var s0 = 像(pool集[i], forced集[f]);
      if (s0 > m) m = s0;
    }
    maxSim[i] = m;
  }

  while (剩 && !挑够了) {
    var bi = -1, bv = -Infinity, bp = 0;
    for (var k = 0; k < n; k++) {
      if (!活[k]) continue;
      var v = pool[k].P - lambda * maxSim[k];
      if (v > bv) { bv = v; bi = k; bp = maxSim[k]; }
    }
    /* 兜底：全被淘汰过一轮的话挑第一个还活着的（老写法此时是 bi=0） */
    if (bi < 0) { for (var a2 = 0; a2 < n; a2++) if (活[a2]) { bi = a2; bv = pool[a2].P; bp = maxSim[a2]; break } }
    var picked = pool[bi];
    picked.mmrPenalty = bp;
    picked.mmrScore = bv;
    out.push(picked);
    活[bi] = false;
    剩--;
    /* 这一条会不会占配额 —— 会的话就记一笔 */
    if (tierOf(picked.P).id !== 'dormant') {
      已占配额++;
      if (已占配额 >= 要挑够) 挑够了 = true;
    }
    /* **增量更新**：只要跟刚挑出来的这条量一次 */
    if (剩 && !挑够了) {
      for (var m2 = 0; m2 < n; m2++) {
        if (!活[m2]) continue;
        var s2 = 像(pool集[m2], pool集[bi]);
        if (s2 > maxSim[m2]) maxSim[m2] = s2;
      }
    }
  }
  /* 剩下的按原顺序接上 —— 它们注定全是 dormant，先后不影响赋值。 */
  if (剩) {
    for (var k2 = 0; k2 < n; k2++) if (活[k2]) { out.push(pool[k2]); 活[k2] = false }
  }
  return out;
}

/* 沉档求解：从当前 S 出发多少轮跌破 target。null = 地板托住 */
function turnsToDrop(d, baseS, target) {
  if (d.F >= target) return null;
  var rest = target - CONFIG.W_I * d.I;
  if (rest <= 0) return null;
  var Sneed = rest / CONFIG.W_S;
  if (Sneed >= baseS) return 0;
  return Math.log(baseS / Sneed) / Math.LN2 * d.h_t_eff;
}

/* 升档求解：要几次点名（m=1）才能重新够到 target。null = 永远够不到 */
function mentionsToRise(d, fromS, target) {
  if (CONFIG.W_I * d.I + CONFIG.W_S >= target && fromS >= 1) return null;
  var S = fromS;
  for (var n = 1; n <= 200; n++) {
    S = touchS(S, MENTION.name);
    var P = Math.max(d.F, CONFIG.W_S * S + CONFIG.W_I * d.I);
    if (P >= target) return n;
  }
  return null;
}



/* ============================================================
   以下是从 data.js / eleckoi.js / app.js **逐字搬过来**的纯逻辑
   制作器和运行端插件都要用 —— 所以只能有一份，别在别处再写
   ============================================================ */

/* ---------- 三组标签（原 data.js） ---------- */
var FLAG_GROUPS = [
  {
    id: 'trigger', label: '触发方式', mode: 'single',
    note: '选一个 · 决定 ElecKoi「触发」区里选什么',
    items: [
      { id: 'always',   label: '常驻',       tone: 'ok',     ele: '提示词常驻',        desc: '每一轮都在 AI 眼前' },
      { id: 'keyword',  label: '关键词触发', tone: 'accent', ele: '两个都不选',        desc: '玩家说到、或剧情碰到，才拿出来' },
      { id: 'ondemand', label: '按需查询',   tone: 'violet', ele: 'Agent 读取 · 选读', desc: '平时不出场，AI 主动去翻才拿到' }
    ]
  },
  {
    id: 'visibility', label: '谁能看', mode: 'single',
    note: '选一个 · ElecKoi 没有对应字段，靠插件自己过滤',
    items: [
      { id: 'public',     label: '公开', tone: 'dim',    ele: '（无对应字段）', desc: '所有角色都能看到' },
      { id: 'restricted', label: '受限', tone: 'violet', ele: '（无对应字段）', desc: '只有特定角色能拿到，连名字都不露' }
    ]
  },
  {
    id: 'traits', label: '其它属性', mode: 'multi',
    note: '可多选 · 不影响触发，只是给插件和 UI 看的标记',
    items: [
      /* **这三个原来没写 ele**，于是卡片上渲染出字面的「ElecKoi：undefined」。
         它们是本工具自己的标记，ElecKoi 那边确实没有对应字段 ——
         那就照实写「无对应字段」，不能空着。 */
      { id: 'stateful', label: '有状态', tone: 'warn', ele: '（无对应字段）', desc: '持有者 / 位置 / 状态会变', soon: '变量投影还没接，目前只是个标记' },
      { id: 'progress', label: '可推进', tone: 'accent', ele: '（无对应字段）', desc: '有「进行中 / 已完成」' },
      { id: 'stub',     label: '无正文', tone: 'dim', ele: '（无对应字段）', desc: '只登记，不写正文' }
    ]
  }
];

var TRIGGER_FLAGS = ['always', 'keyword', 'ondemand'];
var VIS_FLAGS = ['public', 'restricted'];
var TRAIT_FLAGS = ['stateful', 'progress', 'stub'];

/* ---------- flags 归一化（原 app.js） ---------- */
function normalizeFlags(list) {
  list = list || [];
  var trig = TRIGGER_FLAGS.filter(function (f) { return list.indexOf(f) >= 0; });
  var vis = VIS_FLAGS.filter(function (f) { return list.indexOf(f) >= 0; });
  return {
    trigger: trig[0] || 'keyword',
    visibility: vis[0] || 'public',
    traits: TRAIT_FLAGS.filter(function (f) { return list.indexOf(f) >= 0; }),
    conflict: trig.length > 1 || vis.length > 1,
    conflictList: trig.slice(1).concat(vis.slice(1))
  };
}

function packFlags(n) {
  return [n.trigger].concat(n.traits).concat([n.visibility]);
}

/* ---------- 内容类型（原 data.js） ---------- */
var CONTENT_MODES = [
  { id: 'plain_text', label: '纯文本',   ele: "contentMode: 'plain_text'" },
  { id: 'ejs',        label: 'EJS 模板', ele: "contentMode: 'ejs'" }
];

var EJS_ROLES = [
  { id: 'standard',      label: '动态控制器', ele: "dynamicMode: 'standard'",
    desc: '渲染结果直接成为 Agent 必读 —— 每轮都跑一遍，按当轮变量算出来' },
  { id: 'ejs_reference', label: '引用设定',   ele: "dynamicMode: 'ejs_reference'",
    desc: '不直接注入，专门给控制器用 getwi(标题) 读的数据' }
];

function contentModeOf(e) {
  var c = e.content && e.content.mode;
  if (c === 'ejs') return 'ejs';
  return 'plain_text';
}
function ejsRoleOf(e) {
  var c = e.content && e.content.role;
  return c === 'ejs_reference' ? 'ejs_reference' : 'standard';
}

/* ---------- 插入位置（原 eleckoi.js，逐字） ---------- */
/* 板块 → 我的默认插入位置（可被 inject.position 覆盖） */
var BOARD_POSITION = { concept: 'instructions', event: 'insert_point_1', entity: 'insert_point_3' };

function positionOf(e) {
  return (e.inject && e.inject.position) || BOARD_POSITION[e.board] || 'insert_point_3';
}
function roleOf(e) {
  return positionOf(e) === 'instructions' ? 'system' : 'user';
}

/* 作者的说法 → ElecKoi 的 triggerMode。只有这一份 */
/* 我的触发方式 → ElecKoi 的 triggerMode。
   ------------------------------------------------------------
   **ElecKoi 只有两条路能把设定送进模型**（conversation-context.mjs 的 settingInjections）：
     · triggerMode === 'always' 且有 position  → 每轮自动注入
     · triggerMode === 'agent_tool' + agentReadStrategy === 'required' → 进必读缓存
   **没有「关键词自动注入」这回事。** 关键词匹配是**插件在算**的。

   所以「关键词触发」在导出时必须是 'always' ——
   插件每轮重算谁在场，它放进设定库的那些，就该被注入。
   以前我把它映射成 null，结果**两边都不沾，设定根本没送到 AI 眼前**。
   （这个 bug 是靠「AI 完全没按卡里的名字说话」才发现的：
     整个会话文件里「白鲸礁灯塔」出现 0 次。） */
/* 我的触发方式 → ElecKoi 的 triggerMode。
   ------------------------------------------------------------
   **ElecKoi 只有两条路**（conversation-context.mjs 的 settingInjections）：
     · triggerMode === 'always' 且有 position  → 每轮自动注入
     · triggerMode === 'agent_tool' + agentReadStrategy === 'required' → 进必读缓存
   还有一条**给 AI 用的工具路** —— 会话里实测到 AI 会调：
     eleckoi_grep_setting_files { pattern: "灯塔|阿澈|暴风雨" }
   也就是「AI 自己按关键词去库里搜」。**那才是 ElecKoi 的关键词模型。**

   ⚠️ **插件改不动运行时的设定库。**
   ElecKoi 调插件时传的是 structuredClone(input)（conversationLifecycle.ts），
   插件改的是副本，原对象纹丝不动 —— 所以「插件每轮重算档位再注回去」走不通。

   于是这里改成**卡自身能兑现**的映射：
     作者标了常驻 → 'always'（每轮注入）
     其余         → 'agent_tool'（放进库，AI 用工具按需搜/读）
   档位、重要程度、衰减仍然是**工作室里的模拟**，帮作者判断用的，
   它们不会变成运行时的行为。 */
function eleTriggerOf(mine) {
  return mine === 'always' ? 'always' : 'agent_tool';
}


/* 触发方式说两套话：作者点的 vs ElecKoi 界面上的 */
function triggerLabelOf(tm) {
  return tm === 'always' ? '常驻' : (tm === 'agent_tool' ? '按需查询' : '关键词触发');
}

function triggerEleLabel(tm) {
  return tm === 'always' ? '提示词常驻' : (tm === 'agent_tool' ? 'Agent 读取' : '两个都不选');
}

/* ---------- 附加条件（原 eleckoi.js + app.js，逐字） ---------- */
/* ============================================================
   **条件档位和词表，读进来先兜一遍。**
   ------------------------------------------------------------
   引擎是界面和插件**共用**的那一份 —— 所以这里必须自己兜，
   不能指望调用方送进来的形状是对的。

   真踩过：`cond.keywords` 是个逗号字符串（老文件里我们自己写坏的，
   见 开发方针 附七），于是下面 `condPass` 里那句

     c.keywords.forEach(...)     ← 字符串没有 forEach

   当场 TypeError。而 `condPass` 一崩，命中判断整条就完了。

   两个旧拼法（`keyword` / `keywords`）认成 `any` —— 理由见
   server.mjs 里 `认条件档` 那段（简版：最接近原意，而且保得住那些词）。
   ============================================================ */
function condOf(e) {
  var c = (e && e.cond) || {};
  var ks = c.keywords;
  if (!Array.isArray(ks)) {
    /* 逗号字符串也认 —— 老数据就是这个形状 */
    ks = (typeof ks === 'string' && ks.trim())
      ? ks.split(',').map(function (x) { return x.trim() }).filter(Boolean)
      : [];
  }
  var m = String(c.mode == null ? '' : c.mode).trim() || 'none';
  if (m === 'keyword' || m === 'keywords') m = 'any';
  return { mode: m, keywords: ks };
}

function condPass(e, text) {
  var c = (typeof condOf === 'function') ? condOf(e) : { mode: 'none', keywords: [] };
  if (c.mode === 'none' || !c.keywords.length) return true;
  var n = 0;
  c.keywords.forEach(function (k) { if (k && text.indexOf(k) >= 0) n++; });
  if (c.mode === 'any') return n >= 1;
  if (c.mode === 'all') return n === c.keywords.length;
  if (c.mode === 'not_any') return n === 0;
  return true;
}

function condLabel(e) {
  var c = (typeof condOf === 'function') ? condOf(e) : { mode: 'none', keywords: [] };
  if (c.mode === 'none' || !c.keywords.length) return '';
  return { any: '附加词至少中一个', all: '附加词全部都要', not_any: '附加词都不能出现' }[c.mode] +
    '：' + c.keywords.join('、');
}


/* ============================================================
   模拟内核（原 app.js 的 currentS / literalHit / simulate）
   ------------------------------------------------------------
   改成**显式传参**，不碰 CARD / CTX / RUNTIME 这些界面全局 ——
   这样运行端插件也能直接调，不需要先造一个假的界面环境。
   ============================================================ */

/* 一条设定现在的 S 值（原 currentS，runtime/ctx 改成参数） */
/* 记账用哪个键 —— **优先 id，不是 short**。
   short（I7 / C12）是同板块内 max+1 生成的：删掉编号最大的那条，
   下一条新的会**拿到同一个 short**，于是它会继承前一条的记忆量。
   id 是创建时生成一次就再也不变的，不会复用。 */
function runtimeKey(entry) { return entry.id || entry.short }

function currentSIn(entry, runtime, ctx) {
  /* 老数据可能按 short 存，两边都认 */
  var st = runtime[runtimeKey(entry)] || runtime[entry.short];
  if (!st) return 0;
  /* ============================================================
     **记忆淡出已停用**（2026-11-01 · 作者定）
     ------------------------------------------------------------
     原来这里按「过了几回合 / 过了多少剧情时间」做半衰期衰减：
       var dt   = ctx.turn      - st.tLast
       var dtau = ctx.storyTime - st.tauLast
       return st.S * decayFactor(d, dt, dtau)

     但 **`turn` 全仓没有一处 `+1`** → `dt` 恒 0 → `decayFactor` 恒 1
     → **这项衰减从来没生效过**。一条设定一旦被提到就永远不会淡出。

     与其留着一个「假装在工作」的机制（`_devcheck` 里也没有任何门禁测它），
     不如明说：**`S` = 累计重要度，只增不减**。
     遗忘交给模型的上下文窗口（满了会丢最早的）——
     那是无差别遗忘、不是按重要性遗忘，但至少它真的在发生。

     `decayFactor()` 函数**留着不删**：它是这套算法的记录，将来真要按重要性
     遗忘时还能用。`ctx` 参数也留着（调用方按这个签名传，别改动别人）。 */
  return Math.max(0, Math.min(1, st.S));
}

/* 字面命中（原 app.js literalHit，逐字） */
function literalHit(e, text) {
  var names = [e.title].concat(e.aliases || []);
  for (var i = 0; i < names.length; i++) {
    var w = names[i];
    if (!w) continue;
    var idx = text.indexOf(w);
    if (idx < 0) continue;
    var before = text.slice(Math.max(0, idx - 6), idx);
    var negated = /没|不|别|从未|怎么可能|如果/.test(before);
    var m = (w === e.title) ? MENTION.name : MENTION.refer;
    if (negated) m = MENTION.brush;
    if (!condPass(e, text)) return { m: 0, word: w, negated: false, blocked: condLabel(e) };
    return { m: m, word: w, negated: negated };
  }
  return null;
}

/* 主模拟（原 app.js simulate，逐字 + 显式传参） */
function simulateCore(entries, text, perspective, ctx, runtime, opts) {
  var map = {};
  entries.forEach(function (e) { map[e.short] = e; });
  function byS(s) { return map[s] || null; }

  var rows = [];
  var hits = {};
  var pool = entries.filter(function (e) { return scopeOf(e).indexOf(perspective) >= 0; });
  pool.forEach(function (e) { var h = literalHit(e, text); if (h) hits[e.short] = h; });

  /* AI 最近自己说的话也扫一遍 —— 同样的检测，**权重按比例降**（CONFIG.w_ai）。
     降而不归零：AI 主动引入的东西，下一轮得还能接上。
     玩家和 AI 都提到时取高的那个（玩家的权重天然更高）。 */
  var aiText = (opts && opts.aiText) ? String(opts.aiText) : '';
  if (aiText) {
    pool.forEach(function (e) {
      var h = literalHit(e, aiText);
      if (!h || h.blocked) return;
      var scaled = { m: h.m * CONFIG.w_ai, word: h.word, negated: h.negated, blocked: h.blocked, fromAI: true };
      /* **取高的，不相加** —— 见下面那条「一轮最多算一次」的规则 */
      if (!hits[e.short] || hits[e.short].m < scaled.m) hits[e.short] = scaled;
    });
  }

  /* ── 一轮最多算一次 ──────────────────────────────────────────
     hits[short] 是「这一轮这条被触及了多少」，而它**只存一个值**。
     所以：
       · 同一句话里说 5 次 → 还是一次的量（literalHit 不数次数）
       · 玩家和 AI 都提到  → 取高的那个，不相加
       · AI 的两条回复都提到 → 还是一次的量
     这是有意的：一轮里反复念叨同一个词，不该比好好提一次更管用。
     self-check：任何一条的 m 都不该超过单次命中的上限。 */

  var prevP = {};
  pool.forEach(function (e) {
    var d = deriveParams(e, ctx);
    prevP[e.short] = priorityOf(currentSIn(e, runtime, ctx), d.I, 0, d.F);
  });

  var graph = {};
  Object.keys(hits).forEach(function (s) {
    ((byS(s) || {}).links || []).forEach(function (l) {
      var w = l.weight || 1.0;
      if (!graph[l.to] || graph[l.to].w < w) graph[l.to] = { w: w, from: s, type: l.type };
    });
  });

  pool.forEach(function (e) {
    var d = deriveParams(e, ctx);
    var S = currentSIn(e, runtime, ctx);
    var reasons = [];
    var hit = hits[e.short];
    if (hit && hit.blocked) {
      reasons.push('关键词「' + hit.word + '」命中了，但附加条件没过（' + hit.blocked + '），不触发');
    } else if (hit) {
      S = touchS(S, hit.m);
      reasons.push((hit.fromAI ? 'AI 提到「' : '字面命中「') + hit.word + '」' +
        (hit.negated ? '但被否定，降档' : '') +
        (hit.fromAI ? '（按 ' + CONFIG.w_ai + ' 折算）' : ''));
    }
    var a = e.scene_anchor || {};
    if ((a.locations || []).indexOf(ctx.scene.location) >= 0) {
      S = touchS(S, MENTION.brush);
      reasons.push('主角正在' + ((byS(ctx.scene.location) || {}).title || '这里'));
    }
    if (e.board === 'event' && e.status === 'open') {
      S = touchS(S, 0.2);
      reasons.push('还没结束的事，一直有张力');
    }
    var G = 0;
    if (graph[e.short]) {
      G = graph[e.short].w * (prevP[graph[e.short].from] || 0);
      var src = byS(graph[e.short].from);
      reasons.push('被 ' + graph[e.short].from + ' ' + ((src || {}).title || '') + ' 带出来（' + graph[e.short].type + '）');
    }
    var P = priorityOf(S, d.I, G, d.F);
    rows.push({ e: e, d: d, S: S, G: G, P: P, tier: tierOf(P), reasons: reasons, hit: hit, baseS: currentSIn(e, runtime, ctx) });
  });

  // 强制档 + 配额
  rows.forEach(function (r) {
    if (!r.hit || r.hit.negated || r.hit.blocked) return;
    /* 玩家提到的 —— 不管说的是标题还是别名，**都给正文**。
       ------------------------------------------------------------
       以前只有说全名（m>=1.0）才给正文，说别名只给「标题：一句话」。
       后果：作者把名字取得越长，玩家越不可能说全 ——
       **越重要的设定反而越给不全**，AI 只能半懂不懂地编。
       （潮汐灯塔那张卡上真实发生过：玩家说「灯塔」，AI 拿到了
         「白鲸礁灯塔：离岸三里」这一句，于是自己编了「鲸落角」「回魂灯」。）
       配额（quota_full）会兜住总量，不会无限膨胀。 */
    r.forced = r.hit.fromAI ? 'digest' : 'full';
  });
  var ordered = orderWithMMR(rows, CONFIG.mmr_lambda);

  var quota = { full: CONFIG.quota_full, digest: CONFIG.quota_digest, index: CONFIG.quota_index };
  var used = { full: 0, digest: 0, index: 0 };
  ordered.forEach(function (r) {
    var want = r.forced || r.tier.id;
    if (want === 'dormant') { r.assigned = 'dormant'; r.cut = null; return; }
    var isStub = (r.e.flags || []).indexOf('stub') >= 0;
    if (want === 'full' && isStub) { want = 'digest'; r.cut = '标了「无正文」，最高只能到「只提一句」'; }
    if (want === 'full' && used.full >= quota.full) { want = 'digest'; r.cut = '完整讲的配额满了'; }
    if (want === 'digest' && used.digest >= quota.digest) { want = 'index'; r.cut = (r.cut ? r.cut + '，' : '') + '摘要配额满了'; }
    if (want === 'index' && used.index >= quota.index) { want = 'dormant'; r.cut = (r.cut ? r.cut + '，' : '') + '名单也满了'; }
    used[want] = (used[want] || 0) + 1;
    r.assigned = want;
  });

  ordered.compete = ordered.filter(function (r) { return r.assigned !== 'dormant'; }).length;
  ordered.all = rows;
  return ordered;
}


/* ============================================================
   投影内核（原 eleckoi.js 的 projectLibrary）
   ------------------------------------------------------------
   opts.openings  开场白（制作器传全局，插件传读到的文件）
   opts.gate      可选：条件判定。变量卡着的条目不进设定库。
                  制作器不传（没有运行时状态），插件传。
   ============================================================ */
function projectLibraryCore(rows, opts) {
  /* ============================================================
     **参数传错要说清楚，别报「Cannot read properties of undefined」。**
     ------------------------------------------------------------
     这个函数要的是**行**（`{e: 条目, p: 投影}`），不是裸条目数组。
     我拿 `projectLibrary(CARD.entries)` 试性能的时候，报的是
     `Cannot read properties of undefined (reading 'flags')` ——
     完全看不出是参数形状的问题，得翻进引擎才知道。
     ============================================================ */
  if (rows && rows.length && rows[0] && rows[0].e === undefined) {
    throw new Error('projectLibrary 要的是「行」（{e: 条目, p: 投影}），传进来的是裸条目 —— 用 simulate() 或者自己 map 一下：' +
      'rows = entries.map(e => ({ e: e, p: projectEntryCore(e) }))')
  }
  opts = opts || {};
  var OP = opts.openings || { items: [], defaultId: '' };
  var entries = [];
  var stats = { always: 0, keyword: 0, index: 0, dormant: 0, restricted: 0, chars: 0 };
  var indexLines = [];
  var indexShorts = [];
  var absent = [];   /* 没进设定库的，也要能点回制卡页 */

  rows.forEach(function (r, i) {
    var e = r.e;
    /* 作者选的触发方式永远说了算 —— 之前这里写死 full?'always':null，
       结果在制卡页改了触发方式，设定库纹丝不动 */
    var nf = normalizeFlags(e.flags);
    var wantAlways = nf.trigger === 'always';
    var wantTool = nf.trigger === 'ondemand';

    /* 受限条目根本不进设定库 —— 留在插件侧，靠带身份的工具给 */
    if (e.visibility === 'restricted') {
      stats.restricted++; absent.push({ short: e.short, title: e.title, why: 'restricted' }); return;
    }

    /* 条件边：变量卡着的条目这轮不进 —— 判定函数由调用方给 */
    if (opts.gate && !opts.gate(e)) {
      stats.gated = (stats.gated || 0) + 1;
      absent.push({ short: e.short, title: e.title, why: 'gated' });
      return;
    }

    /* 「引用设定」（ejs_reference）**必须独立存在**，不管档位算成什么。
       理由：它是给控制器 getwi("标题") 读的**数据**，不是给 AI 看的注意力。
       · 掉进 dormant → 直接被丢 → getwi 找不到 → 控制器静默失效
       · 掉进 index  → 被并进索引卡 → 同样找不到那条独立的
       ElecKoi 自己也把 ejs_reference 排除在「必读设定缓存」之外，
       所以让它常驻**不占任何注意力成本**。 */
    /* ============================================================
       **「引用设定」和「是不是 EJS 模板」是两回事。**
       ------------------------------------------------------------
       用户报的：导进《道渊》之后，动态条目里 17 条爆红 ——
       「getwi 读的『玄天界介绍』不是引用设定」。

       查原卡：那 17 条是 `content_mode: plain_text` +
       `dynamic_mode: ejs_reference` —— **纯文本正文的引用设定**。

       而我们一直当成「引用设定 = EJS 模板 + 引用角色」，
       于是：(a) 存盘时角色被丢掉（server.mjs 的 modelToData）
             (b) 这里也认不出来，把它当普通条目投出去
             (c) 导出时 dynamic_mode 被写成 standard
       一圈下来，那 17 条在卡里就是普通设定，
       而 C95 / C157 那两个控制器 getwi 它们 —— 全部失败，
       控制器整条渲染成空，从 AI 眼前消失。

       ElecKoi 的模型里这两个维度是**正交的**：
         content_mode  = 正文是模板还是死文字
         dynamic_mode  = 它是控制器还是给人读的数据
       ============================================================ */
    var isEjsRef = ejsRoleOf(e) === 'ejs_reference';

    /* 常驻的条目永远不会「搁下了」—— 作者说了它每一轮都在 AI 眼前 */
    if (r.assigned === 'dormant' && !wantAlways && !isEjsRef) {
      stats.dormant++; absent.push({ short: e.short, title: e.title, why: 'dormant', P: r.P }); return;
    }
    /* 常驻的条目也不会被并进索引卡 */
    if (r.assigned === 'index' && !wantAlways && !isEjsRef) {
      indexLines.push(e.title + ' ' + e.short);
      indexShorts.push(e.short);
      stats.index++;
      return;                       /* 不单独进设定库，并进索引卡 */
    }

    var isStub = (e.flags || []).indexOf('stub') >= 0;
    var full = (r.assigned === 'full') && !isStub;
    var cMode = contentModeOf(e);
    var isEjs = cMode === 'ejs';
    var cRole = ejsRoleOf(e);
    var elevated = wantAlways && (r.assigned === 'dormant' || r.assigned === 'index');
    var content = full ? (e.body || e.digest) : (e.title + '：' + e.digest);
    /* 配图只在「完整讲」这一档加 —— 那时 AI 才真的在读这条。
       挂名单/提一句那两档只是标题，塞图进去纯属浪费额度。 */
    if (full) content += mediaLinesOf(e);
    /* ============================================================
       **入队条件也要进上下文**（B52-5 · 2026-10-26）
       ------------------------------------------------------------
       `可入队` 是**条目 YAML 头**上的字段，而注入只读 `body` / `digest` ——
       不加这一段，作者在条目上填的入队条件 **AI 永远看不到**，
       于是「AI 自己判断该不该入队」就变成了瞎猜：它要么永远不提，
       要么随口让人入队（队伍里多一个，后面的剧情不认）。

       为什么拼在这个人的正文后面、不另起一条汇总词条：
       条件属于这一个人 —— AI 读到「林玥」时才知道她什么情况下会跟你走。
       拆成一条「入队总表」反而要它自己去对上「这条属于谁」，
       而 AI 对不上表是常态。

       为什么**不**做导图节点：入队是 AI **判定后输出的信号**（`@@J`），
       链路已经通了，多一层节点只是多一个作者要填的表。

       老卡没有 `可入队` 这个字段 → 这一段完全不执行，一个字节不变。
       ============================================================ */
    /* ============================================================
       **出场条件**（B52-5 · 2026-10-26）
       ------------------------------------------------------------
       用户问：「有没有没经过这个事件，角色就不会自动出来的设定？」
       ——有，但要真挡住，得让这一条**在 AI 眼里根本不存在**。
       现在这一步只做到「告诉 AI 别提前拉人」：条件写进上下文，
       AI 看到「这个人还没到出场的时候」，就不会自己编她出现。

       **真·硬开关（条件不满足整条不进上下文）还差一步**：
       要把正文包成 EJS（`<% if (…) { %>…<% } %>`），宿主渲染成空。
       `engine` 里那个 `opts.gate` 钩子（1229 行）就是干这个的，
       但**玩家端没人传** —— 只有制作器预览能传。所以硬开关得走 EJS。
       这一轮先把软提示做出来：能挡住八成的「AI 提前让角色登场」，
       又不改动任何条目的存储格式（改格式的风险大得多）。
       ============================================================ */
    if (e.出场) {
      content += '\n（出场条件：' + String(e.出场) + ' —— **不满足时这个人还没登场**，' +
        '不要主动让她/他出现，也不要替她/他说话。玩家提前点名也不行：那是「还不到时候」，' +
        '用剧情挡住（不在场 / 没消息 / 别人代答），别硬拉出来）';
    }
    if (e.可入队) {
      /* 标题可能带类别前缀（`人物·林玥`），而 `@@J` 要的是名字 */
      var 队名 = String(e.title || '').split(/[·・]/).pop().trim();
      if (队名) {
        content += '\n（入队条件：' + String(e.可入队) + ' —— 满足时才在正文写 `@@J ' + 队名 +
          '@@`；要让她/他离开写 `@@J -' + 队名 + '@@`。不满足就别写，写了队伍会多一个人而后续剧情不认）';
      }
    }
    /* ============================================================
       **离队条件**（B52-5 · 2026-10-26）
       ------------------------------------------------------------
       用户专门补过一句「还有离队的也要有」。和入队是两件事：
         · 入队 = 她愿意跟你走
         · 离队 = 她走了（不是失踪、不是死，是**从队伍里出去**）
       所以两条说明分开写，别让 AI 以为「关系变差」就等于「离队」。

       没有 `离队` 字段的老卡：这一段不执行，一个字节不变。
       ============================================================ */
    if (e.离队) {
      var 离名 = String(e.title || '').split(/[·・]/).pop().trim();
      if (离名) {
        content += '\n（离队条件：' + String(e.离队) + ' —— 到了这一步她会离开队伍（是「走了」，不是失踪也不是死），' +
          '在正文里写 `@@J -' + 离名 + '@@`。没到这一步别写：写了队伍会少一个人，而后面剧情还以为她在）';
      }
    }
    var pos = positionOf(e);

    entries.push({
      id: e.id || ('dsh-' + e.short),
      title: e.title,
      source_short: e.short,
      triggerMode: eleTriggerOf(nf.trigger),
      /* ============================================================
         **这里和导出对不上了，是个真 bug。**
         原来写的是：
           isEjs ? 'normal' : (wantAlways ? 'required' : (full ? 'required' : 'keyword'))
         —— 中间那一层用的是 `full`，也就是**工作室算出来的档位**。
         于是「潮位 / 灯油 / 门的锁」这三条 EJS 数据条目，
         设定库页显示 `normal`，而卡里导出的其实是 `keyword`。

         导出那边（projectEntryCore）用的是作者的选择：
           always ? 'required' : (tool ? 'normal' : 'keyword')

         **一份数据两个算法，迟早打架。** 现在两边都按作者的选择算 ——
         触发方式本来就只有作者说了算（卡里也没有别的东西能影响它）。
         ============================================================ */
      agentReadStrategy: wantAlways ? 'required' : (wantTool ? 'normal' : 'keyword'),
      elevated: elevated,
      authorTrigger: nf.trigger,
      contentMode: cMode,
      dynamicMode: cRole,
      /* **作者写的优先，没写才用算出来的默认。**
         这一行是 AI 决定「该不该读这条」的唯一线索 ——
         默认值是给 EJS 条目用的，普通条目以前一律空着，等于没线索。
         （导出读的是 agentSelectionHint，见 server.mjs 的 agent_selection_hint。） */
      agentSelectionHint: (e.hintUse !== false && String(e.hint || '').trim())
        ? String(e.hint || '')
        : '',
      /* 关键词只管「什么时候触发」，跟给多少内容无关。
         以前写的是 (isEjs || full) ? [] —— 那是「完整讲→常驻」时代的残留，
         改成「触发方式跟作者走」之后，完整档的条目关键词会被清空，
         结果它在 ElecKoi 那边永远不触发。只有 EJS 条目才该清空。 */
      keywords: isEjs ? [] : dedupWords([e.title].concat(e.aliases || [])),
      conditionKeywords: condOf(e).mode === 'none' ? [] : condOf(e).keywords,
      keywordCondition: condOf(e).mode,
      position: pos,
      insertRole: roleOf(e),
      content: content,
      tier: full ? 'full' : r.assigned,
      P: r.P,
      rank: i + 1,                    /* 最终排序里的位次（有跳号，反映真实位次） */
      forced: !!r.forced,             /* 字面命中 → 保送前排 */
      mmrPenalty: r.mmrPenalty || 0,  /* P 之外还要扣掉内容重叠的分 */
      reasons: (r.reasons || []).slice(),
      order: entries.length + 1,      /* 写进设定库的连续序号 */
      chars: content.length
    });
    stats.chars += content.length;
    if (full) stats.always++; else stats.keyword++;
  });

  /* 开场白：ElecKoi 里也是一条设定库条目，kind 是 'opening' */
  if (OP.items && OP.items.length) {
    entries.unshift({
      id: 'dsh-opening',
      title: (OP.items.filter(function (o) { return o.id === OP.defaultId; })[0] || OP.items[0]).title,
      kind: 'opening',
      isOpening: true,
      openingMessages: OP.items.map(function (o) {
        return { id: o.id, title: o.title, content: o.content, initialVariableStateJson: JSON.stringify(o.vars || {}) };
      }),
      defaultOpeningMessageId: OP.defaultId || OP.items[0].id,
      triggerMode: 'always',
      agentReadStrategy: 'required',
      contentMode: 'plain_text',
      dynamicMode: 'standard',
      agentSelectionHint: '',
      keywords: [],
      position: 'instructions',
      insertRole: 'system',
      /* content 放默认开场白的正文 —— 和 ElecKoi 导入酒馆卡时一致（它也是 content: openings[0]）。
         以前这里写的是一句描述文字，那是**占位符混进数据**，不该出现在要发出去的卡里。 */
      content: ((OP.items.filter(function (o) { return o.id === OP.defaultId; })[0] || OP.items[0]).content) || '',
      tier: 'opening',
      P: null,
      rank: null,
      reasons: [],
      order: 0,
      chars: OP.items.reduce(function (n, o) { return n + String(o.content || '').length; }, 0)
    });
    stats.openings = OP.items.length;
  }

  /* 合成条目：索引卡。它不是卡里的东西，是插件每轮造出来的 */
  if (indexLines.length) {
    var listed = indexLines.slice(0, CONFIG.index_listed);
    var rest = indexLines.length - listed.length;
    var body = '【手边可查】' + listed.join(' · ');
    if (rest) body += '\n【另有】' + rest + ' 条未列出 —— 需要时用 card.search 查';
    entries.push({
      id: 'dsh-card-index',
      title: '手边可查的设定',
      synthetic: true,
      triggerMode: 'always',
      agentReadStrategy: 'required',
      keywords: [],
      position: 'insert_point_5',
      insertRole: 'user',
      content: body,
      tier: 'index-card',
      P: null,
      rank: null,
      reasons: [],
      order: 0,
      chars: body.length,
      merged: indexShorts.slice(),
      mergedAll: indexLines.length
    });
    stats.chars += body.length;
    stats.always++;
    stats.indexCardLines = listed.length;
    stats.indexCardRest = rest;
  }
  return { entries: entries, stats: stats, absent: absent };
}



/* ============================================================
   动态条目 / EJS 分析
   ------------------------------------------------------------
   正则**逐字照抄** ElecKoi 自己的检测代码
   （@eleckoi/web-client .../settingLibraries/model/…）
   别自己发明判定规则 —— 判定不一致，投影就会和 ElecKoi 打架。
   ============================================================ */

/* 是不是 EJS：内容里出现 <% <%= <%- <%# 之一 */
function ejsIsController(content) {
  return /<%[_=\-#]?/.test(String(content || ''));
}

/* getwi('标题') 里写死的标题 —— 返回数组（可能重复，去重由调用方做） */
function ejsLiteralTargets(content) {
  var targets = [];
  var pattern = /getwi\s*\(\s*(?:(?:null|["'`][^"'`]*["'`])\s*,\s*)?(["'`])([^"'`]+)\1/gi;
  var m;
  while ((m = pattern.exec(String(content || '')))) targets.push(m[2]);
  return targets;
}

/* getwi 的参数不是固定字符串 → 动态引用，只能保守地认为它读了所有非控制器条目 */
function ejsHasDynamic(content) {
  var callPattern = /getwi\s*\(([^)]*)\)/gi;
  var literalArguments = /^\s*(?:(?:null|["'`][^"'`]*["'`])\s*,\s*)?["'`][^"'`]+["'`]\s*$/i;
  var m;
  while ((m = callPattern.exec(String(content || '')))) {
    if (!literalArguments.test(m[1])) return true;
  }
  return false;
}

function ejsCallCount(content) {
  return (String(content || '').match(/getwi\s*\(/gi) || []).length;
}

/* 一条 EJS 条目的自身情况 */
function codeInfoOf(e) {
  var content = String((e && (e.body || e.digest)) || '');
  var isCtrl = ejsIsController(content);
  var targets = isCtrl ? ejsLiteralTargets(content) : [];
  var uniq = [];
  targets.forEach(function (t) { if (uniq.indexOf(t) < 0) uniq.push(t); });
  return {
    short: e.short, title: e.title,
    declared: contentModeOf(e) === 'ejs',
    declaredRole: ejsRoleOf(e),   /* 作者声明的角色 */
    isEjs: isCtrl,
    isController: isCtrl,
    targets: uniq,
    dynamic: isCtrl ? ejsHasDynamic(content) : false,
    calls: ejsCallCount(content)
  };
}

/* 整张卡的代码分析：控制器 → 读谁；材料 → 被谁读 */
/* ============================================================
   正文互引分析 —— 200 条卡的核心
   ------------------------------------------------------------
   **依据是 ElecKoi 的 matchingKeywordEntryIds（逐字抄的）：**

     const directMatches = entries.filter(e => matchesKeywordText(e.raw, 最近对话))
     let frontier = new Map(directMatches.map(e => [e, e.raw.keywordRecursionDepth]))
     while (frontier.size) {
       for (const [source, remaining] of frontier) {
         if (remaining <= 0 || !source.content.trim()) continue
         for (const candidate of entries) {
           if (!matchesKeywordText(candidate.raw, source.content)) continue
           matchedIds.add(candidate.raw.id)
           nextFrontier.set(candidate, remaining - 1)
         }
       }
       frontier = nextFrontier
     }

   说人话：**A 被命中后，如果 A 的正文里出现了 B 的关键词，B 也进必读清单。**
   前提是 A 的 keywordRecursionDepth ≥ 1。

   这就是卡里唯一的「关系」真机制 —— 而我们的导出一直写死 0，等于关着。

   这一块只做「谁提到了谁」的事实扫描，不改任何东西。
   ============================================================ */

/* 模拟 ElecKoi 的 containsKeyword（中文走 includes） */
function textHitsKeyword(text, keyword, ignoreCase) {
  var k = String(keyword || '').trim();
  if (k.length < 2) return false;   /* 一个字太宽，不算 */
  var t = String(text || '');
  if (ignoreCase === false) return t.indexOf(k) >= 0;
  return t.toLocaleLowerCase().indexOf(k.toLocaleLowerCase()) >= 0;
}

/*
  返回：
    out[short] = [{ short, title, 词: [...] }]   —— 这条的正文提到了谁
    in[short]  = [{ short, title, 词: [...] }]   —— 谁提到了这条
*/
function analyzeLinks(entries) {
  var out = {}, into = {};
  entries.forEach(function (e) { out[e.short] = []; into[e.short] = []; });

  /* ============================================================
     **两处白算，让这一页从 330ms 掉到几十毫秒。**
     ------------------------------------------------------------
     用户：「大型卡（150 多条词条），导入后，切换不通标签页，会很卡，
            甚至卡死，想尽一切办法优化。」

     老写法是双重循环里每对都干这两件事：

       ① keywordsOf(b)  —— 同一个 b 被重算 n 遍
       ② textHitsKeyword 里 `t.toLocaleLowerCase()`
          —— **整段正文降大小写**，而正文可以有两千字。
             153 条 × 153 条 × 平均 5 个词 ≈ 11 万次，
             每次都在两千字上跑一遍 —— 那是两亿多次字符操作。

     现在：每段的降一次、每个词降一次，循环里只剩 indexOf。

     **判据必须和 textHitsKeyword 一模一样**（那里先 trim、再看长度、
     再拿 trim 过的词去搜），不然「互引」的结果会变。
   ============================================================ */
  var 词表 = {};
  entries.forEach(function (e) {
    var 出 = [];
    keywordsOf(e).forEach(function (k0) {
      /* **逐字照抄原来的写法。**
         原来是 `k && k.word ? k.word : String(k || '')` ——
         换成 `||` 链看着更短，但对 0/'' 的处理不一样（0 会被吃掉）。
         而 textHitsKeyword 是「先 trim、再判长度、再拿 trim 过的词去搜」，
         报出来的词却是**没 trim 的原文** —— 这两处都得照做，
         不然界面显示的「是哪个词命中的」会变。 */
      var k = k0 && k0.word ? k0.word : String(k0 || '');
      var t = String(k || '').trim();
      if (t.length < 2) return;                 /* 一个字太宽，不算 —— 和老规矩一致 */
      出.push({ 词: k, 低: t.toLocaleLowerCase() });
    });
    词表[e.short] = 出;
  });

  /* ============================================================
     **正文的字位指纹 —— 用来一眼排除掉绝大多数不可能命中的词。**
     ------------------------------------------------------------
     用户：「有些卡会出现 2000 个条目……至少要能动。」

     剖面显示 renderCode 里 **98% 的时间在这一段**：
     两两一对（2000² = 400 万）再乘上每条的词数，
     每次都在一遍五千字的正文上跑 `indexOf`。

     **有假否定吗？没有。** 一个词只要真出现在正文里，
     它的每个字必定也在正文里。所以「有字不在」=> 必定不出现，
     可以直接跳过那次 indexOf。反过来不成立（字都在也可能不出现），
     那种才真去 indexOf —— 判定和原来一模一样。

     用「代次」标记而不是每次清零：`位[c] = 代`，查的时候比相等。
     每个字符 O(1)，不用清 64KB。
     ============================================================ */
  /* ============================================================
     **按「首字」找，别两两配对。**
     ------------------------------------------------------------
     用户：「有些卡会出现 2000 个条目……至少要能动。」

     加完字位指纹之后还是 n²：2000×2000 = 400 万对，
     每对都要把 b 的所有关键词过一遍 —— 实测涨得还是偏平方
     （1000→2000 涨 3.65 倍）。

     **关键观察：一个词的首个字不在正文里，它绝不可能出现在正文里。**
     所以：把关键词按**首字**分桶；每篇正文只需要遍历
     「这篇里出现过哪些不同的字」（中文大约一千多个，而且到头就饱和），
     再查那几个桶。

     于是每篇的开销和**卡的大小无关**（只和正文里不同字的个数有关），
     整体从 O(n²) 变成 O(n)。

     **输出必须逐字一样**：原来是「按条目顺序遍历 b，b 自己的词按原顺序」。
     这里先按词聚合，最后照着原顺序还原 —— 两个顺序都得对，
     不然 tests/40-scale.js 那条对账会红。
     ============================================================ */

  /* ============================================================
     **用 Aho-Corasick 一次扫完，别再两两配对。**
     ------------------------------------------------------------
     用户：「有些卡会出现 2000 个条目……至少要能动。」

     走过的弯：
       ① 原来 n² 对 × 每对的词 —— 2000 条 = 400 万对，7.8 秒
       ② 加字位指纹预筛 —— 快了 10 倍，但还是 n²（1000→2000 涨 3.65 倍）
       ③ 按「首字」分桶 —— **反而慢到 41 秒**。
          中文标题首字高度重复（都从「第」「的」开头），
          桶里几千个词，每个还得 indexOf 一遍。教训：
          **不要用「常见字」当分桶键。**

     **正解是多模式匹配。** 把所有词建成一棵字典树，
     补上失败链（Aho-Corasick），然后**每篇正文只走一遍**：
     走到的节点上挂着哪些词，就是这篇里出现的词。

     复杂度从 O(卡大小²) 变成 O(正文总长 + 命中数) ——
     和卡有多少条**没关系**了。

     **输出必须逐字一样**：原来是「按条目顺序遍历，条目自己的词按原顺序」。
     这里先按词聚合再照原顺序还原 —— 两个顺序都得对。
     tests/40-scale.js 里那条对账会红给你看。
     ============================================================ */

  /* 词 → 谁有它。同一个词在不同条目下各算一条；
     同一条里重复出现也各算一条（和原来「遍历 词表[b] 的每一项」一致）。 */
  var 词主 = Object.create(null);
  entries.forEach(function (b, bi) {
    var 词 = 词表[b.short] || [];
    for (var t = 0; t < 词.length; t++) {
      var kw = 词[t].低;
      if (!词主[kw]) 词主[kw] = [];
      词主[kw].push({ 序: bi, 词: 词[t].词, 位: t });
    }
  });

  /* ---- 建字典树 + 失败链 ---- */
  var 根 = { 下: new Map(), 失: null, 中: null };
  Object.keys(词主).forEach(function (kw) {
    var 节 = 根;
    for (var i = 0; i < kw.length; i++) {
      var c = kw.charCodeAt(i);
      var 下 = 节.下.get(c);
      if (!下) { 下 = { 下: new Map(), 失: null, 中: null }; 节.下.set(c, 下) }
      节 = 下;
    }
    if (!节.中) 节.中 = [];
    节.中.push(kw);
  });
  /* 广度优先补失败链。**用下标游标，不用 shift()** —— shift 是 O(n)。 */
  var 队 = [];
  根.下.forEach(function (n) { n.失 = 根; 队.push(n) });
  for (var qi = 0; qi < 队.length; qi++) {
    var 节2 = 队[qi];
    var 子键 = [];
    节2.下.forEach(function (子, c2) { 子键.push([c2, 子]) });
    for (var ki = 0; ki < 子键.length; ki++) {
      var c2 = 子键[ki][0];
      var 子 = 子键[ki][1];
      var f = 节2.失;
      while (f && !f.下.get(c2)) f = f.失;
      子.失 = (f && f.下.get(c2)) ? f.下.get(c2) : 根;
      /* 把失败节点的命中并进来 —— 这样走路时不用顺着失败链回溯 */
      if (子.失.中) 子.中 = 子.中 ? 子.中.concat(子.失.中) : 子.失.中.slice();
      队.push(子);
    }
  }

  /* ---- 每篇正文走一遍 ---- */
  entries.forEach(function (a, ai) {
    var body = String(a.body || '');
    if (!body.trim()) return;
    var 低体 = body.toLocaleLowerCase();
    var 照条 = Object.create(null);
    var 节3 = 根;
    for (var i = 0; i < 低体.length; i++) {
      var c3 = 低体.charCodeAt(i);
      while (节3 !== 根 && !节3.下.get(c3)) 节3 = 节3.失;
      节3 = 节3.下.get(c3) || 根;
      var 中词 = 节3.中;
      if (!中词) continue;
      for (var m = 0; m < 中词.length; m++) {
        var 主们 = 词主[中词[m]];
        for (var z = 0; z < 主们.length; z++) {
          var o = 主们[z];
          if (o.序 === ai) continue;      /* 自己不跟自己 */
          var 档 = 照条[o.序];
          if (!档) 档 = 照条[o.序] = { 序: o.序, 词们: [] };
          /* 同一个词在同一篇里可能被报到多次（多次出现）—— 只记一次 */
          if (档.词们.length && 档.词们[档.词们.length - 1].位 === o.位) continue;
          档.词们.push(o);
        }
      }
    }
    /* **照原顺序还原**：外按条目在 entries 里的先后，内按词在 词表[b] 里的先后 */
    var 序们 = Object.keys(照条).map(Number).sort(function (m2, n2) { return m2 - n2 });
    for (var s = 0; s < 序们.length; s++) {
      var 档2 = 照条[序们[s]];
      档2.词们.sort(function (m3, n3) { return m3.位 - n3.位 });
      var b2 = entries[档2.序];
      var 中 = 档2.词们.map(function (o2) { return o2.词 });
      out[a.short].push({ short: b2.short, title: b2.title, 词: 中 });
      into[b2.short].push({ short: a.short, title: a.title, 词: 中 });
    }
  });
  /* 键名叫 into 不叫 in —— in 是 JS 关键字，读代码时容易看错 */
  return { out: out, into: into };
}

/* 关联传播的开销体检 —— 200 条卡用得上 */
/* ============================================================
   **ElecKoi 的单条注入上限：40,000 字。**
   ------------------------------------------------------------
   从 ElecKoi 自己的源码里读到的（asar 里 requestProjectionPlan 那段）：

     settingInjections(context) …
       content: entry.content.slice(0, 40_000),

   **一条设定的正文，进模型之前被切片到 4 万字，多出来的直接丢。**
   不报错、不提示、界面上也看不出来 —— 是静默截断。

   实测（《异世界重生录》[重制版]）：
     角色描述       47,701 字 → 丢掉 7,701 字
     世界书条目 88  39,779 字 → 刚好卡在下面（差 221 字）

   这个数写在这儿当**唯一来源** —— 界面上那句话、体检里的那条、
   拆卡工具的分界线，都读它，不许各写一份（写两份迟早对不上，见 E-101）。
   ============================================================ */
var 单条注入上限 = 40000

/* 超长的有哪几条。正文按「真的会进模型的那一段」算 ——
   和 scaleReport 别的部分一个规矩。 */
function 超长条目(entries) {
  var 果 = []
  ;(entries || []).forEach(function (e) {
    var 文 = String(e.body || e.digest || '')
    if (文.length > 单条注入上限) 果.push({ short: e.short, title: e.title, n: 文.length, 丢: 文.length - 单条注入上限, body: 文 })
  })
  return 果
}
function scaleReport(entries) {
  var 常驻 = entries.filter(function (e) { return (e.flags || []).indexOf('always') >= 0 });
  var 常驻正文 = 常驻.reduce(function (n, e) { return n + String(e.body || e.digest || '').length }, 0);
  /* ============================================================
     一次 glob 的返回体量
     ------------------------------------------------------------
     **按 ElecKoi 的 summary() 真实结构算字符数**，不凭感觉估：

       {"path":"...","title":"...","read_strategy":"on_demand",
        "selection_hint":"...","content_delivery":"tool_result"}

     实测：一条 158 字符（标题 5 字、注释 22 字、路径 25 字符）。
     拆开是固定部分（键名 + 引号 + 逗号）约 106 字符，
     再加 path / title / selection_hint。

     **token 换算用实测比例**：
       JSON 字符数 ÷ 2.28 = token
     （这是从真卡算出来的：31,947 字符 → 13,985 token。
       中文按 1 字 1 token、其余按 3.5 字符 1 token 加权得到。）
     ============================================================ */
  var 每条 = entries.reduce(function (n, e) {
    return n + 106 + String(e.title || '').length + String(e.hint || '').length
      + String(e.short || '').length + String(e.sub || '').length + 12;
  }, 0);
  var 别名数 = entries.reduce(function (n, e) { return n + (e.aliases || []).length }, 0);
  var 空提示 = entries.filter(function (e) {
    return (e.flags || []).indexOf('ondemand') >= 0 && !String(e.hint || '').trim();
  });
  var 细分 = {};
  entries.forEach(function (e) {
    var k = e.board + '/' + e.sub;
    细分[k] = (细分[k] || 0) + 1;
  });
  /* 必读清单的字符数（常驻的每轮都在里面） */
  var 清单字符 = 常驻.reduce(function (n, e) {
    return n + 106 + String(e.title || '').length + String(e.hint || '').length
      + String(e.short || '').length + String(e.sub || '').length + 12;
  }, 0);
  return {
    总数: entries.length,
    常驻数: 常驻.length,
    常驻字数: 常驻正文,
    清单字符: 清单字符,
    一次glob字符: 每条,
    别名平均: entries.length ? Math.round(别名数 / entries.length * 10) / 10 : 0,
    超长: 超长条目(entries),
    上限: 单条注入上限,
    空提示: 空提示.map(function (e) { return { short: e.short, title: e.title } }),
    细分: 细分
  };
}

/* ============================================================
   每轮上下文预算（token / 注意力）
   ------------------------------------------------------------
   回答一个作者最该问的问题：这张卡每轮大概要占多少上下文？
   分成四类算，因为**只有一部分是每轮都付钱的**：

     always   正文每轮都进「缓存设定区」，还要在必读清单里占一行
     keyword  平时不出现；命中多少条就注入多少条正文
     ondemand 不命中就不占（AI 主动翻才拿）
     EJS      模板会每轮渲染（只有按需那条路真的会跑），
              引用设定（ejs_reference）只是数据，不直接注入

   token 换算和 scaleReport 用同一套实测比例：
     · 中文正文 1 字 ≈ 1 token
     · 必读清单那种 JSON 结构 ÷ 2.28

   窗口按 128K token 估（ElecKoi 常见配置）。5%~10% 是
   6.4K~12.8K，建议线取常用的 8K~12K；这里只提醒，不拦保存 / 导出。
   ============================================================ */
var 上下文窗口TOKEN = 128000
var 常驻建议上限 = 3
var 每轮命中建议上限 = 8
var 每轮TOKEN建议低 = 8000
var 每轮TOKEN建议高 = 12000

/** 一条条目真正会进上下文的正文长度。 */
function 条目正文字符(e) {
  if (!e) return 0
  return String(e.body || e.digest || '').length
}

/** 必读清单里一条摘要行的字符数 —— 和 scaleReport 同一套算法。 */
function 条目清单字符(e) {
  if (!e) return 0
  return 106 + String(e.title || '').length + String(e.hint || '').length +
    String(e.short || '').length + String(e.sub || '').length + 12
}

function 是EJS内容(e) {
  return !!(e && e.content && e.content.mode === 'ejs')
}

/* ============================================================
   上下文预算报表 —— 纯函数，两页共用这一份
   ------------------------------------------------------------
   opts.rows  可选：simulate() 出来的行，用来数「本轮实际命中几条」
              （没传就只算上限，不猜实际命中）
   ============================================================ */
function 上下文预算报表(entries, opts) {
  var 全部 = Array.isArray(entries) ? entries : []
  var 常驻 = [], 关键词 = [], 按需 = [], EJS们 = [], 已关 = 0
  全部.forEach(function (e) {
    if (!e) return
    if (e.enabled === false) { 已关++; return }
    if (是EJS内容(e)) EJS们.push(e)
    var f = e.flags || []
    if (f.indexOf('always') >= 0) 常驻.push(e)
    else if (f.indexOf('ondemand') >= 0) 按需.push(e)
    else 关键词.push(e)   /* 没有触发标记的按关键词算 —— 和导出那条路一致 */
  })

  var 常驻字符 = 常驻.reduce(function (n, e) { return n + 条目正文字符(e) }, 0)
  var 清单字符 = 常驻.reduce(function (n, e) { return n + 条目清单字符(e) }, 0)
  var 常驻token = Math.round(常驻字符 + 清单字符 / 2.28)
  var 关键词字符 = 关键词.reduce(function (n, e) { return n + 条目正文字符(e) }, 0)
  var 按需字符 = 按需.reduce(function (n, e) { return n + 条目正文字符(e) }, 0)

  /* 关键词命中上限：按「最多命中 8 条」估，取正文最长的 8 条 —— 这是最坏情况。
     不拿全部关键词相加，那会把「平时一条都不出现」的条目算成每轮都付。 */
  var 命中上限条数 = Math.min(关键词.length, 每轮命中建议上限)
  var 上限正文 = 关键词.map(条目正文字符).sort(function (a, b) { return b - a }).slice(0, 命中上限条数)
  var 关键词上限字符 = 上限正文.reduce(function (n, x) { return n + x }, 0)
  var 关键词上限token = Math.round(关键词上限字符)

  var 每轮token = 常驻token + 关键词上限token
  var 占窗口百分比 = 上下文窗口TOKEN ? (每轮token / 上下文窗口TOKEN * 100) : 0

  /* 本轮实际命中：常驻本来就每轮都在；关键词看 simulate 的命中。 */
  var 实际 = null
  if (opts && Array.isArray(opts.rows)) {
    var 命中数 = 0
    opts.rows.forEach(function (r) {
      var e = r && r.e
      if (!e || e.enabled === false) return
      if ((e.flags || []).indexOf('always') >= 0) { 命中数++; return }
      if (r.hit && !r.hit.negated && !r.hit.blocked) 命中数++
    })
    实际 = { 条数: 命中数 }
  }

  var EJS控制器 = EJS们.filter(function (e) { return !(e.content && e.content.role === 'ejs_reference') })
  var EJS引用 = EJS们.filter(function (e) { return e.content && e.content.role === 'ejs_reference' })

  return {
    总数: 全部.length,
    已关: 已关,
    窗口: 上下文窗口TOKEN,
    常驻: { 条数: 常驻.length, 字符: 常驻字符, 清单字符: 清单字符, token: 常驻token },
    关键词: {
      条数: 关键词.length, 字符: 关键词字符,
      命中上限条数: 命中上限条数, 上限字符: 关键词上限字符, 上限token: 关键词上限token
    },
    按需: { 条数: 按需.length, 字符: 按需字符 },
    EJS: { 条数: EJS们.length, 控制器: EJS控制器.length, 引用: EJS引用.length },
    上限条数: 常驻.length + 命中上限条数,
    每轮token: 每轮token,
    占窗口百分比: 占窗口百分比,
    实际: 实际
  }
}

/* ============================================================
   每轮注意力告诫 —— 纯函数：给定报表，说哪几项超了（只提醒，不拦）
   ============================================================ */
function 上下文告诫(报表) {
  var 项 = []
  var 最高 = 0
  function 加(级, 题, 话) {
    项.push({ 级: 级, 题: 题, 话: 话 || '' })
    /* ok 只是「没超」的说明，不能把等级抬成黄。 */
    if (级 === 'red') 最高 = 2
    else if (级 === 'yellow' && 最高 < 1) 最高 = 1
  }
  if (!报表) return { 级: '', 项: 项 }
  var 常 = 报表.常驻 || { 条数: 0 }
  var 实 = 报表.实际
  if (常.条数 > 常驻建议上限) {
    加(常.条数 >= 常驻建议上限 * 2 ? 'red' : 'yellow',
      '常驻 ' + 常.条数 + ' 条（建议 ≤ ' + 常驻建议上限 + ' 条）',
      '常驻条目每轮都占用上下文，越多越容易让模型忘事。')
  }
  if (实 && 实.条数 > 每轮命中建议上限) {
    加(实.条数 > 每轮命中建议上限 * 1.5 ? 'red' : 'yellow',
      '本轮实际命中 ' + 实.条数 + ' 条（建议 ≤ ' + 每轮命中建议上限 + ' 条）',
      '关键词命中会整条注入；这句话一次翻出太多条，会稀释注意力。')
  }
  if (报表.每轮token > 每轮TOKEN建议低) {
    加(报表.每轮token > 每轮TOKEN建议高 ? 'red' : 'yellow',
      '每轮最多约 ' + 报表.每轮token.toLocaleString() + ' token',
      '建议控制在 ' + 每轮TOKEN建议低.toLocaleString() + '~' + 每轮TOKEN建议高.toLocaleString() +
      ' token（' + Math.round(报表.窗口 / 1000) + 'K 窗口的 5~10%）。')
  }
  if (!项.length) 加('ok', '目前在建议范围内', '常驻、命中条数与每轮 token 都没超建议线。')
  return { 级: 最高 === 2 ? 'red' : (最高 === 1 ? 'yellow' : 'ok'), 项: 项 }
}

function analyzeCode(entries) {
  var byShort = {}, byTitle = {};
  entries.forEach(function (e) { byTitle[e.title] = e; });

  var infos = entries.map(function (e) { return codeInfoOf(e); });
  infos.forEach(function (i) { byShort[i.short] = i; i.readBy = []; i.reads = []; });

  var controllers = infos.filter(function (i) { return i.isController; });
  var materialIds = {};

  controllers.forEach(function (c) {
    if (c.dynamic) {
      /* 动态引用：只能认为它读了所有非控制器条目 */
      entries.forEach(function (e) {
        var t = byShort[e.short];
        if (!t || t.isController) return;
        c.reads.push({ short: e.short, title: e.title, dynamic: true });
        t.readBy.push({ short: c.short, title: c.title });
        materialIds[e.short] = true;
      });
      return;
    }
    /* ============================================================
       **getwi 读任意普通设定 —— 0.3.5 / DSH 0.2.2-rc.5 的实测契约。**
       ------------------------------------------------------------
       上游 v0.3.5 的
         packages/client/features/dsh-client-roleplay/src/host/virtual-setting-directory.mjs
       里 `settingReferenceIndex(library, catalog)` 把**除固定条目外的所有条目**
       按 title 和完整 path 放进索引；`setting-library-tools.mjs` 的
       `renderEjsController → getwi` 再从这份索引里取：

         const nested = matches[0]
         if (nested.raw.contentMode === 'plain_text') return nested.content
         if (nested.raw.contentMode === 'ejs') return render(nested, chain)

       也就是说：
         · 不再要求 dynamicMode / role 是 `ejs_reference`；
         · plain_text 直接返回正文，ejs 继续渲染；
         · 标题或完整路径必须唯一，否则抛错；
         · triggerMode 不影响 getwi 的候选集（always 也能被读）。

       所以这里只检查「标题存在」和「没有读自己」；不再把普通设定报成
       「不是引用设定」，也不再按常驻/按需去判定读不到。
       ============================================================ */
    c.targets.forEach(function (title) {
      var e = byTitle[title];
      if (!e) { c.missing = (c.missing || []).concat([title]); return; }
      if (e.short === c.short) return;              /* 自己读自己，忽略 */
      c.reads.push({ short: e.short, title: e.title });
      byShort[e.short].readBy.push({ short: c.short, title: c.title });
      materialIds[e.short] = true;
    });
  });

  /* 检查项 */
  var issues = [];
  infos.forEach(function (i) {
    var e = entries.filter(function (x) { return x.short === i.short; })[0];
    if (i.isEjs && !i.declared) {
      issues.push({ level: 'bad', short: i.short, title: i.title,
        msg: '正文里有 EJS 标记，但内容类型还写着「纯文本」—— ElecKoi 会把它当普通设定，那段模板不会被执行' });
    }
    if (!i.isEjs && i.declared && i.declaredRole === 'standard') {
      issues.push({ level: 'warn', short: i.short, title: i.title,
        msg: '声明成「动态控制器」但正文里没有 <% 之类的标记 —— 每轮跑不出任何东西' });
    }
    /* ============================================================
       **常驻 EJS：0.3.5 已支持，本工具仍统一按按需投影。**
       ------------------------------------------------------------
       上游 v0.3.5 的 `resolvePlacedSettingTemplates` 会渲染
       `contentMode === 'ejs' && triggerMode === 'always' && position` 的条目，
       所以带插入位置的常驻 EJS 在 0.2.2-rc.5 上会正常渲染。

       本工具导出时仍把作者选的「常驻」投影成 agent_tool + normal，
       以兼容旧宿主并保持现有卡行为；这里只提示界面显示与卡内投影不完全一致。
       ============================================================ */
    if (i.isEjs && i.declaredRole !== 'ejs_reference' &&
        (e.flags || []).indexOf('always') >= 0 && !是关系阶段注入条目(e)) {
      issues.push({ level: 'warn', short: i.short, title: i.title,
        msg: '这条是动态控制器，却被标成了「常驻」。导出时本工具仍统一投影为' +
          '「按需查询」（渲染后进每轮必读清单），以兼容旧宿主；' +
          '0.3.5 / DSH 0.2.2-rc.5 本身已支持带插入位置的常驻 EJS 渲染。' +
          '界面显示与卡内投影仍不完全一致，可按需把触发方式改回「按需查询」。' });
    }
    if (i.isController && i.missing && i.missing.length) {
      issues.push({ level: 'bad', short: i.short, title: i.title,
        msg: 'getwi 找这几条找不到：' + i.missing.join('、') + '（标题要一字不差）' });
    }
    if (i.isController && i.dynamic) {
      issues.push({ level: 'warn', short: i.short, title: i.title,
        msg: 'getwi 的参数不是固定字符串，只能认为它读了所有非控制器条目 —— 引用图不准' });
    }
    if (i.isController && !i.dynamic && !i.targets.length) {
      issues.push({ level: 'info', short: i.short, title: i.title,
        msg: '这个控制器没读任何别的设定' });
    }
    /* 「引用设定」是 0.3.4 及以前的角色名。0.3.5 / DSH 0.2.2-rc.5 已把
       普通设定与引用设定合一：getwi 可按 title 或完整 path 读取任意普通设定，
       不再要求 dynamicMode === 'ejs_reference'，也不按 triggerMode 过滤候选集。
       旧角色的条目仍可导入，但不必再为 getwi 特意声明成引用设定。 */
    var declaredRef = i.declaredRole === 'ejs_reference' && !i.isController;
    if (declaredRef && !i.readBy.length) {
      issues.push({ level: 'info', short: i.short, title: i.title,
        msg: '「引用设定」是 0.3.4 及以前的角色名；0.3.5 起普通设定与引用设定已合一，' +
          'getwi 可以直接读普通设定。这张卡仍可导入，但不必再为 getwi 特意标成引用设定。' });
    }
  });

  return {
    infos: infos, byShort: byShort,
    controllers: controllers,
    materials: infos.filter(function (i) { return !i.isController; }),
    materialIds: materialIds,
    issues: issues
  };
}


/* codeRefsTo / codeReadsOf 删了 —— 没人调用（代码页直接用 analyzeCode 的结果）。 */


/* ============================================================
   「命中按钮」—— 点在按钮里的文字上时，当成点在按钮上
   ------------------------------------------------------------
   用户：「为什么有时候点能在上面出代码，有时候没反应。」
   「中间那一行文字点不到。」

   界面上的按钮几乎都长这样：
     <button data-ctpl="0"><b>状态栏</b><i>变量变人话…</i></button>
   点在**文字**上时 ev.target 是里面的 <b> / <i> / <span> ——
   它们身上**没有** data-ctpl，处理器一读就拿到 null，于是「没反应」。
   点在按钮的留白上才碰得到。

   这个毛病在这个项目里**犯过三次**（群聊那个 ×、变量那排按钮、用法模板），
   所以不再一个个改处理器，在这里一次兜住：
   **只要点中的位置在某个 <button> 里，就把命中目标换成那个 button。**

   边界很紧：
     · 点到的地方本来就不是按钮 → 原样返回（select / input / textarea 不受影响）
     · 点到的就是按钮 → 原样返回
     · 点到按钮里的子元素 → 换成那个按钮
   所以像 `t.id === 'c-inj-pos'`（select）这种判断不会被打乱。

   放在 engine.js 里是因为它最先加载，别的文件都能用 ——
   而且**只碰传进来的那个参数**，不引用任何全局。
   ============================================================ */
function 命中按钮(目标) {
  var t = 目标;
  if (!t || !t.closest) return t;
  if (t.tagName === 'BUTTON') return t;
  return t.closest('button') || t;
}


/* ============================================================
   EJS 渲染器 —— **纯函数，不碰界面**
   ------------------------------------------------------------
   从 app.js 搬过来的。**为什么要搬：插件也要用它。**

   原本只有工作室（界面侧）会渲染 EJS，所以它写在 app.js 里。
   但「常驻的 EJS 不渲染」那个洞要靠插件补 —— 插件每轮跑的时候
   得自己先把模板算成纯文本，再以「常驻」的身份写进去，
   这样它既能每轮都在，内容又是活的。插件拿不到 app.js，
   所以渲染器必须在引擎里（引擎是两边共用的那一份）。

   **这个文件里不许出现 DOM / VARS / CARD / RUNTIME**
   （有一条测试盯着「引擎纯净性」）。所以状态和取正文都是参数。

   规则和 ElecKoi 的 compileEjs 一模一样：
     <% %>   原样当代码跑（能写 if / for / await）
     <%= %>  __out += __toText(值) —— String(值)，**不转义**
     <%- %>  同上（ElecKoi 里这两支走同一条路）
     <%# %>  整段丢掉
   ============================================================ */

/* getvar / getLocalVar 的取值：支持 '甲/乙' 这种路径，也认 'stat_data/甲' 前缀 */
/* ============================================================
   **正则替换里的变量宏 —— 照 ElecKoi 那套。**
   ------------------------------------------------------------
   用户报的：
     「<%= getvar("偷渡是否暴露") %> 变量面板的渲染还是显示这个没问题吧？」
     「点一下插到光标那儿……就出现这个：<%= getvar("距第三次污染") %>」

   **不行 —— 那个 EJS 在显示链路上根本不会执行。**

   查了 ElecKoi 的源码（dsh-product-data）：
     · EJS（`<% %>`）只用于 `contentMode=ejs` 的**设定条目** ——
       那是给 **AI 读**的（agent_tool 的选读设定），不是给玩家看的。
     · 显示那条路（`rulesForSurface(…, 'Display')`）走完之后调的是
       `compatibility.resolveVariableMacros(...)`，
       而它认的写法是 `{{get_message_variable::路径}}`（compatibility-mvu）。

   所以他们那边的原话是：

     const getMessageVariableMacro = /\{\{get_message_variable::(.*?)\}\}/gi;

   路径按 `.` 分，形状和我们的 `变量树` 一模一样
   （ElecKoi 那边叫 buildVariableState：`{对象名: {变量名: 值}}`）——
   变量不在对象里就直接写变量名。

   预览必须**自己把这条宏解掉**，不然「试一下」显示的是宏原文，
   而进卡里显示的是值 —— 预览又撒谎了。
   ============================================================ */
/* 卡里那棵变量树 = 玩家里那份。没有就空对象。 */
/* ============================================================
   **老写法迁移：`<%= getvar("X") %>` → 原生宏。**
   ------------------------------------------------------------
   老版本预设和「加变量」按钮插的都是 EJS —— 那个在显示链路上不执行，
   玩家看到的是源码。已经存进卡里的那些得**自动换掉**，
   不然作者得一条条手改（而且他不知道为什么）。

   只认**最简单那一形**：`<%= getvar("名字") %>`。
   带判断的（`getvar(…) < 3 ? … : …`）换不了 —— 那种宏表达不了，
   留着不动，交给下面那条「还有 EJS」的告警去喊。
   ============================================================ */
function 迁移老写法(文) {
  var s = String(文 == null ? '' : 文);
  if (s.indexOf('getvar') < 0) return s;
  return s.replace(/<%=?\s*getvar\(\s*['\"]([^'\"]+)['\"]\s*\)\s*%>/g, function (全, 名) {
    return '{{get_message_variable::' + String(名).trim() + '}}';
  });
}

/* ============================================================
   **宏里的名字补成完整路径。**
   ------------------------------------------------------------
   ElecKoi 是按 `对象名.变量名` 取的（`buildVariableState` 就是那么建的），
   只写变量名**取不到**，会显示 null。

   作者手写、预设、老迁移过来的，都只写得起名字 ——
   所以在这里补全。已经带 `.` 或 `/` 的当路径，不动。
   ============================================================ */
function 补全变量路径(文) {
  var s = String(文 == null ? '' : 文);
  if (s.indexOf('_message_variable::') < 0) return s;
  return s.replace(/\{\{(get_message_variable|format_message_variable)::([\s\S]*?)\}\}/gi,
    function (全, 类, 路) {
      var p = String(路 == null ? '' : 路).trim();
      if (!p || /[.\/]/.test(p)) return 全;
      var 找 = null;
      var 们 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
      for (var i = 0; i < 们.length; i++) {
        if (们[i] && 们[i].title === p && 们[i].enabled !== false) { 找 = 们[i]; break }
      }
      if (!找) return 全;
      return '{{' + 类 + '::' + 变量路径(找) + '}}';
    });
}

/* 这段里还有没有没解掉的 EJS（`<% %>`）—— 有就是「玩家会看到源码」。 */
function 有没解掉的EJS(文) { return /<%/.test(String(文 == null ? '' : 文)); }

function 当前变量状态() {
  try {
    if (typeof VARS === 'undefined' || !VARS) return {};
    if (typeof 变量树 !== 'function') return {};
    return 变量树(VARS, typeof 变量初始值 === 'function' ? 变量初始值(VARS) : null);
  } catch (e) { return {} }
}

/* 照着 ElecKoi 的 compactValue 抄：字符串原样，别的 String()，空给 null。 */
function 变量值成文(值) {
  if (值 === null || 值 === undefined) return 'null';
  if (typeof 值 === 'string') return 值;
  if (typeof 值 === 'object') { try { return JSON.stringify(值) } catch (e) { return String(值) } }
  return String(值);
}

/* 路径取值：`.` 分（也认 `stat_data.` 前缀和 `/` —— 作者手写容易串）。
   找不到就是 null，和 ElecKoi 一样。 */
function 按路径取值(状态, 路径) {
  var 段 = String(路径 == null ? '' : 路径).trim().split(/[./]/).filter(Boolean);
  if (段[0] === 'stat_data') 段.shift();
  if (!段.length) return 状态;
  var 值 = 状态;
  for (var i = 0; i < 段.length; i++) {
    if (值 == null || typeof 值 !== 'object') return null;
    值 = 值[段[i]];
    if (值 === undefined) return null;
  }
  return 值;
}

/* 把 `{{get_message_variable::…}}` / `{{format_message_variable::…}}` 换成真值。
   文本里没有这串就直接返回 —— 和 ElecKoi 那个早退一样，别白跑。 */
function 解变量宏(文, 状态) {
  var s = String(文 == null ? '' : 文);
  if (s.indexOf('_message_variable::') < 0) return s;
  var 树 = 状态 || 当前变量状态();
  s = s.replace(/\{\{get_message_variable::([\s\S]*?)\}\}/gi, function (全, 路) {
    return 变量值成文(按路径取值(树, 路));
  });
  s = s.replace(/\{\{format_message_variable::([\s\S]*?)\}\}/gi, function (全, 路) {
    return 变量值成文(按路径取值(树, 路));
  });
  return s;
}

/* 卡里有哪些变量，各自该写成什么路径。占位面板和变量插座都用它。 */
function 变量路径(v) {
  if (!v) return '';
  var 们 = (typeof VARS !== 'undefined' && VARS && VARS.objects) ? VARS.objects : [];
  var 表 = {};
  们.forEach(function (o) { if (o && o.id) 表[o.id] = o });
  var 链 = [];
  var 走 = v.objectId, 防 = 0;
  while (走 && 表[走] && 防++ < 20) { 链.unshift(String(表[走].name || 表[走].title || '').trim()); 走 = 表[走].parentId }
  链.push(String(v.title || '').trim());
  return 链.filter(Boolean).join('.');
}

function 取变量(状态, 路径, 选项) {
  if (路径 == null || !String(路径).trim()) return 状态;
  var 段 = String(路径).split('/').filter(Boolean);
  if (段[0] === 'stat_data') 段.shift();
  var 值 = 状态;
  for (var i = 0; i < 段.length; i++) {
    if (值 == null) { 值 = undefined; break }
    值 = 值[段[i]];
  }
  if (值 === undefined && 选项 && Object.prototype.hasOwnProperty.call(选项, 'defaults')) {
    return 选项.defaults;
  }
  return 值;
}

/* ============================================================
   助手函数 —— 按 ElecKoi 的 renderEjsController 里那个 context 给全
   ------------------------------------------------------------
   getvar / getLocalVar / getMessageVar / variables / stat_data /
   matchChatMessages / _ / lastMessageId / lastUserMessage / getwi
   （print 不在这里 —— 它是编译进生成代码里的，和 ElecKoi 一样。）

   **覆盖**那一项是给插件的：工作室没有对话历史，所以
   matchChatMessages 永远 false、lastMessageId 给 0；
   插件那边有真的 history，就把真的传进来覆盖掉。
   ============================================================ */
/* ============================================================
   **matchChatMessages：照 ElecKoi 的实现来。**
   ------------------------------------------------------------
   原来工作室这边是 `matchChatMessages: function () { return false }`
   —— 一句话：永远不匹配。

   后果是：简单模式里一选「玩家提到」或者「提到就带出」，
   **预览永远是空的**。作者看着那个空框，只会以为代码是坏的。
   （这两张卡恰恰是最有用的那两张。）

   现在照着 ElecKoi 源码里那个 createMessageMatcher 重写一遍：
     选了 role 就只挑那个角色
     start / end 是**负数就从末尾往数**，默认 start=-2、end=末尾
     正则在每一条上单独 test（所以要先 lastIndex = 0）
     options.and 为真时是「全都匹配」，否则「有一条匹配就算」

   工作室没有对话历史，但「设定库」页有一句作者写的测试台词，
   就把它当成唯一的用户消息 —— 那句话是真的、作者能改，
   所以预览出来的结果也是真的。
   ============================================================ */
function 造消息匹配(消息表) {
  var 表 = Array.isArray(消息表) ? 消息表 : [];
  /* **用鸭子类型，不用 `instanceof RegExp`。**
     ------------------------------------------------------------
     ElecKoi 那边写的是 `value instanceof RegExp` —— 它是安全的，
     因为编译出来的代码和 asPattern 在同一个 realm 里。

     但在我这儿会出事：自检沙箱里跑测试代码的 realm **和引擎不是同一个**，
     于是测试里写的 `/铜钥匙/g` 不是引擎那个 RegExp 的实例 →
     被当成**字符串**走另一条路 → 每次都新建一个正则。
     后果是「同一个正则连着用两次」这类 bug 在测试里**永远测不出来**
     （我拿它试破坏时才发现的：去掉 lastIndex 重置，测试照样全绿）。

     鸭子类型没有这个问题，而且在浏览器里行为和 instanceof 完全一样。 */
  var 是正则 = function (v) {
    return !!v && typeof v.test === 'function' && typeof v.source === 'string'
  };
  var 取式 = function (v) {
    if (是正则(v)) return v;
    var t = String(v == null ? '' : v);
    var m = /^\/(.*)\/([dgimsuvy]*)$/.exec(t);
    try { return m ? new RegExp(m[1], m[2]) : new RegExp(t) }
    catch (e) { return { test: function (c) { return String(c).indexOf(t) >= 0 }, lastIndex: 0 } }
  };
  var 试 = function (re, 文) { re.lastIndex = 0; return re.test(文) };
  return function (模式, 选项) {
    选项 = 选项 || {};
    var 选 = 表;
    if (选项.role) 选 = 选.filter(function (m) { return m.role === 选项.role });
    var 起 = Number.isInteger(选项.start) ? 选项.start : -2;
    var 止 = Number.isInteger(选项.end) ? 选项.end : 选.length;
    var 从 = 起 < 0 ? Math.max(选.length + 起, 0) : Math.min(起, 选.length);
    var 到 = 止 < 0 ? Math.max(选.length + 止, 0) : Math.min(止, 选.length);
    var 们 = (Array.isArray(模式) ? 模式 : [模式]).map(取式);
    return 选.slice(从, 到).some(function (m) {
      return 选项.and === true
        ? 们.every(function (re) { return 试(re, m.content) })
        : 们.some(function (re) { return 试(re, m.content) });
    });
  };
}

function 造EJS助手(状态, 覆盖) {
  var o = {
    getvar: function (键, 选项) { return 取变量(状态, 键, 选项) },
    getLocalVar: function (键, 选项) { return 取变量(状态, 键, 选项) },
    getMessageVar: function (键, 选项) {
      /* ElecKoi 那边找不到那一轮时会退回当前状态（fallbackState），这里照做 */
      return 取变量(状态, 键, 选项);
    },
    variables: 状态,
    stat_data: 状态,
    matchChatMessages: function () { return false },
    lastMessageId: 0,
    lastUserMessage: '',
    TavernHelper: { getLastMessageId: function () { return 0 } },
    _: {
      /* 只给了常用的几个 —— 用到别的会明确报错，不会静默出错 */
      map: function (a, f) { return (a || []).map(f) },
      filter: function (a, f) { return (a || []).filter(f) },
      find: function (a, f) { return (a || []).filter(f)[0] },
      includes: function (a, x) { return (a || []).indexOf(x) >= 0 },
      join: function (a, s) { return (a || []).join(s == null ? ',' : s) },
      isEmpty: function (a) { return !a || !a.length },
      size: function (a) { return a ? a.length : 0 },
      keys: function (o2) { return Object.keys(o2 || {}) },
      values: function (o2) { return Object.keys(o2 || {}).map(function (k) { return o2[k] }) },
      get: function (o2, 路, 默认) { var r = 取变量(o2, 路, undefined); return r === undefined ? 默认 : r },
      isArray: function (a) { return Array.isArray(a) },
      isString: function (a) { return typeof a === 'string' },
      isNumber: function (a) { return typeof a === 'number' },
      uniq: function (a) { return (a || []).filter(function (x, i, s) { return s.indexOf(x) === i }) },
      toNumber: function (a) { return Number(a) },
      toString: function (a) { return String(a == null ? '' : a) }
    }
  };
  if (覆盖) Object.keys(覆盖).forEach(function (k) { o[k] = 覆盖[k] });
  return o;
}

/* 真正跑一遍。**异步** —— 因为 getwi 在 ElecKoi 里是 async。 */
async function 渲染EJS(源, 状态, 取正文, 覆盖) {
  var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  var pat = /<%([_=%\-#]?)([\s\S]*?)([-_]?%>)/g;
  var 码 = 'let __out = ""; ' +
    'const print = (...vs) => { __out += vs.map(__toText).join(" "); };';
  var 游标 = 0, 去空白 = '', m;
  function 贴文(raw) {
    var t = raw;
    if (去空白 === 'all') t = t.replace(/^\s+/, '');
    if (去空白 === 'line') t = t.replace(/^\r?\n/, '');
    去空白 = '';
    if (t) 码 += '__out += ' + JSON.stringify(t) + ';';
  }
  /* **额外的一条 lint。**
     ElecKoi 遇到没闭合的 <% 会把它当普通文字（它的正则要配对的 %>）——
     不报错。但写出来的人一定不是这个意思，所以这里直接报出来。 */
  var 开数 = (源.match(/<%/g) || []).length;
  var 闭数 = (源.match(/%>/g) || []).length;
  if (开数 > 闭数) throw new Error('有个 <% 没有闭合（缺 %>）');
  while ((m = pat.exec(源)) !== null) {
    var 文 = 源.slice(游标, m.index);
    if (m[1] === '_') 文 = 文.replace(/\s+$/, '');
    贴文(文);
    if (m[1] === '=' || m[1] === '-') 码 += '__out += __toText((' + m[2] + '));';
    else if (m[1] === '%') 码 += '__out += "<%" + ' + JSON.stringify(m[2]) + ' + "%>";';
    else if (m[1] !== '#') 码 += m[2];
    去空白 = m[3].charAt(0) === '_' ? 'all' : (m[3].charAt(0) === '-' ? 'line' : '');
    游标 = pat.lastIndex;
  }
  贴文(源.slice(游标));
  码 += 'return __out;';
  var 助手 = 造EJS助手(状态, 覆盖);
  /* getwi 永远是 async —— 和 ElecKoi 一样。忘了 await 就会渲染出
     `[object Promise]`，那是实机会发生的真事，不替它遮。 */
  助手.getwi = async function (标题) {
    if (!取正文) return '';
    var r = await 取正文(标题);
    return r == null ? '' : r;
  };
  var f = new AsyncFunction('ctx', '__toText', 'with (ctx) { ' + 码 + ' }');
  /* __toText 就是 ElecKoi 的 toText：String(值)，**不转义** */
  var __toText = function (x) { return x == null ? '' : String(x) };
  return await f(助手, __toText);
}

/* ============================================================
   EJS 模板里能用的名字 —— **照着 ElecKoi 源码抄的**
   ------------------------------------------------------------
   来源：setting-library-tools.mjs 里 renderEjsController 的 context
   和 compileEjs 编译进去的那个 print。逐字是：

     const context = {
       getvar, getLocalVar, getMessageVar,
       variables: state, stat_data: state,
       matchChatMessages, _: createLodashCompat(),
       lastMessageId, lastUserMessage,
       TavernHelper: { getLastMessageId: () => lastMessageId }
     }
     // 再加上 render() 里定义的 getwi（async，读别的条目正文）
     // compileEjs 里写死的：let __out = ""; const print = (...vs) => ...

   **改这个清单之前先去源码对一遍。**
   原来这里写的是 `['getwi']` —— 而且那个变量压根没被用过
   （真正过滤的是函数里另一个写死的数组），于是模板里写 getvar
   会被误报成「我没有依据」。而 getvar 才是读变量的正确写法。
   ============================================================ */
var EJS_VERIFIED_HELPERS = [
  'getvar',            /* 读变量，同步 */
  'getLocalVar',       /* getvar 的别名 */
  'getMessageVar',     /* 读某一轮的变量值 */
  'variables',         /* 整个变量树 */
  'stat_data',         /* 同上（ElecKoi 里就是同一个对象） */
  'matchChatMessages',  /* 按对话内容判断 */
  '_',                 /* lodash 兼容层 */
  'lastMessageId',
  'lastUserMessage',
  'TavernHelper',
  'getwi',             /* 读另一条设定的正文 —— async，要 await */
  'print',             /* 编译进去的：拼进输出 */
  '__toText'           /* 编译进去的：内部用的 String(值) */
];

/* 不算「函数调用」的关键字 */
var EJS_KEYWORDS = ['if', 'for', 'while', 'switch', 'function', 'return', 'catch', 'typeof',
  'await', 'new', 'do', 'delete', 'void', 'in', 'of', 'case', 'else', 'throw', 'yield', 'with'];

/* JS 自带的那些 —— 模板里调用它们不算「没依据」 */
var EJS_BUILTINS = ['String', 'Number', 'Boolean', 'Array', 'Object', 'JSON', 'Math', 'Date',
  'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'Map', 'Set',
  'WeakMap', 'WeakSet', 'Promise', 'Symbol', 'BigInt', 'Intl', 'Proxy', 'Reflect', 'ArrayBuffer',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'decodeURI', 'decodeURIComponent', 'encodeURI',
  'encodeURIComponent', 'structuredClone', 'setTimeout', 'clearTimeout', 'setInterval',
  'clearInterval', 'console', 'Boolean', 'escape', 'unescape', 'isFinite'];

/* ============================================================
   模板里用了「我不认识的名字」—— 说实话，别装懂
   ------------------------------------------------------------
   返回的是：既不是关键字、也不是 JS 自带、也不是 ElecKoi 给的那些
   函数名。**正常模板应该返回空数组。**

   两类不算：
     · 方法调用（`arr.map(f)` 里的 map）—— 前面带点，跳过
     · 模板自己在 <%% %%> 里定义的名字（function 甲(){} / var 乙 = …）
   ============================================================ */
function ejsUnknownHelpers(content) {
  var src = String(content || '');

  /* 模板自己定义的名字 */
  var 自有 = [];
  var d;
  var re定义 = /(?:function\s+([\w$\u4e00-\u9fa5]+)|(?:var|let|const)\s+([\w$\u4e00-\u9fa5]+)\s*=)/g;
  while ((d = re定义.exec(src))) {
    var 名 = d[1] || d[2];
    if (名 && 自有.indexOf(名) < 0) 自有.push(名);
  }

  var found = [];
  /* 前面那个捕获组用来排除方法调用（`x.map(`）—— 它要求调用前面
     不是点。不加这一条的话，`arr.filter(fn)` 里的 filter 会被报出来。 */
  var re = /(^|[^.\w$])([a-zA-Z_$\u4e00-\u9fa5][\w$\u4e00-\u9fa5]*)\s*\(/g;
  var m;
  while ((m = re.exec(src))) {
    var n = m[2];
    if (EJS_KEYWORDS.indexOf(n) >= 0) continue;
    if (EJS_BUILTINS.indexOf(n) >= 0) continue;
    if (EJS_VERIFIED_HELPERS.indexOf(n) >= 0) continue;
    if (自有.indexOf(n) >= 0) continue;
    if (found.indexOf(n) < 0) found.push(n);
  }
  return found;
}


/* 单条投影（原 eleckoi.js projectEntry）—— 导出和预览都用它 */
/* 配图怎么变成正文里的一行 —— 由调用方提供。
   不提供就完全不加，行为和以前一模一样（工作室里默认不提供）。
   插件那边会给一个：读文件 → 小图内联成 data URI，大图给 http 地址。 */
/* **必须是个容器对象**，不能是裸的 var。
   插件那边是 Object.assign(E, 沙箱) —— 拷贝的是**属性值的引用**。
   E.CONFIG.k = 1 能生效（改的是同一个对象），
   但 E.MEDIA_TAGGER = fn 是**替换**，传不进沙箱，标签器永远不会被调用。
   （这个坑我踩过：测试里怎么都不生效，查了半天。） */
var MEDIA = { tagger: null };

function mediaLinesOf(entry) {
  if (!MEDIA.tagger) return '';
  var out = '';
  try {
    (entry.media || []).forEach(function (m) {
      var s = '';
      try { s = MEDIA.tagger(m) || '' } catch (err) { s = '' }
      if (s) out += (out ? '\n' : '\n') + s;
    });
  } catch (err) { return '' }
  return out;
}

/* 只认「💗 人物好感设定」系统自生成的关系阶段注入条目；
   作者手写的 EJS（没有这个来源标记）仍走原来的导出策略。 */
function 是关系阶段注入条目(e) {
  return !!(e && e.from && String(e.from.src || '') === 'galgame-relation-stage')
}
function projectEntryCore(e) {
  var f = e.flags || [];
  var always = f.indexOf('always') >= 0;
  var tool = f.indexOf('ondemand') >= 0;

  var triggerMode = eleTriggerOf(always ? 'always' : (tool ? 'ondemand' : 'keyword'));
  var readStrategy = always ? 'required' : (tool ? 'normal' : 'keyword');
  var cMode0 = contentModeOf(e);
  /* ============================================================
     **EJS 条目不能走「关键词」那条读法。**
     ------------------------------------------------------------
     关键词那三行是给**普通条目**用的：标题 + 别名当触发词。
     而 EJS 条目的关键词**一定是空的**（下面 `isEjs2 ? [] : …`）——
     它靠控制器每轮渲染后注入，不靠词。

     于是「选了关键词触发的 EJS 条目」就成了一个死组合：

       readStrategy = 'keyword'
       keywords     = []
       ↓  ElecKoi 的 setting-library-tools.mjs 第 348 行：
       .filter((entry) => entry.readStrategy !== 'keyword' ||
                          keywordMatches.has(entry.raw.id))
       ↓
       永远命中不了 → 整条被过滤 → **永远不渲染。**

     这不是「作者选错了」—— 界面本来就允许那么选，选了也没提示。
     所以在数据出口这儿兜住：EJS 条目一律 normal（AI 可以主动查/每轮渲）。
     界面上另外给提示（见 code.js 的注入面板）。
     ============================================================ */
  /* ============================================================
     **关系阶段系统条目也按下面原规则，不再走 always；**
     **作者手写 EJS（无机器来源）与本条同路，原提示保留。**
     **EJS 条目只有「按需查询 + normal」这一种组合真的会跑。**
     ------------------------------------------------------------
      **常驻（always）的 EJS 是坏的，而且是静默的。** 这一条不是推的，
     是四条证据对出来的 —— **三条在 ElecKoi 自己的代码里**：

       ① 它自己的界面就这么判断「这条 EJS 是活的」
          （out/renderer/assets/index-*.js，ContentSection）：

            const ejs = entry.triggerMode === "agent_tool" &&
                        entry.agentReadStrategy !== "required" &&
                        entry.contentMode === "ejs"

          —— 和下面第 ③ 条合起来，就是「**只有 agent_tool + 非 required**
          这一种组合会被当动态控制器**。

       ② 它自己转酒馆卡的时候，写进去的就是这一档
          （renderer 里 parseSillyTavern 那段）：

            if (ejsController(entry.content)) return { ...entry,
              agentSelectionHint: '酒馆 EJS 动态控制器，渲染结果为 Agent 必读',
              agentReadStrategy: 'normal', dynamicMode: 'standard',
              contentMode: 'ejs', keywords: [], … }

          注意它还顺手把 keywords 清空了 —— 所以「EJS 的关键词是空的」
          不是引擎在运行时清的，是**建/转的时候就空着**。

       ③ 运行时的渲染条件（resources/dsh/setting-library-tools.mjs，
          runtimeCatalogOf）：

       · 渲染只有一条路：`contentMode === 'ejs' && readStrategy !== 'required'`
       · 而注入的那份内容来自 `runtimeContext()` —— 它读的是**数据库基线**，
         渲染结果只存在于 tools 那条路的 catalog 里。
         （实测：agent_tool + required 注入出来的就是
           `[Setting #S01: 状态栏]\n<%= getvar('潮位') %>` —— 原文。）
       · triggerMode === 'always' 走 settingInjections 的 automatic 分支，
         内容同样来自 runtimeContext —— **也是原文**。

     所以常驻的 EJS，不管 readStrategy 选什么，进上下文的都是一串 `<% %>`。
     keyword 也不行：EJS 条目的关键词一定是空的（下面 isEjs2 ? [] : …），
     永远命中不了 → 整条被过滤掉。

     唯一能跑的是 agent_tool + normal：渲染出来之后打上
     promotedToRequiredThisTurn，requiredFiles() 把它列进「必读设定」，
     AI 按协议每轮用 eleckoi_read_setting_files 读进去；
     算出来是空的时候整条不出现。**这正是作者要的「每轮都在」。**

     （作者选的那个「常驻」仍留在 flags 里没动 —— 界面照旧显示他选的，
       另外在 analyzeCode 里报一条，让他知道导出时按这条走。）
     ============================================================ */
  if (cMode0 === 'ejs') {
    /* 所有 EJS（含关系阶段系统条目）都走 agent_tool + normal：
       这是 ElecKoi 0.3.3 唯一会执行模板、并读取当前会话变量的路径。
       常驻/必读拿到的仍是模板原文，不能作为会话级投影。 */
    readStrategy = 'normal'
    triggerMode = 'agent_tool'
  }
  /* 「要不要带关键词」看的是**作者选了什么**，不是投影出来的 triggerMode。
     投影那边现在恒为 'always'（ElecKoi 只有那两条路），
     再拿它来判断，关键词会一个都不带。 */
  var hasKeywordBox = !always && !tool;
  var hasReadBox = triggerMode === 'agent_tool';

  var cMode2 = cMode0;
  var isEjs2 = cMode2 === 'ejs';
  /* 标题本身也算一个触发关键词 —— 不然作者不填别名时，连自己叫什么都触发不了 */
  /* EJS 条目由控制器每轮渲染后注入，不靠关键词触发 */
  var keywords = (hasKeywordBox && !isEjs2) ? dedupWords([e.title].concat(e.aliases || [])) : [];
  var cond = condOf(e);
  var position = positionOf(e);

  return {
    short: e.short,
    title: e.title,
    triggerMode: triggerMode,
    triggerLabel: triggerMode ? eleLabel(ELE_TRIGGER_OPTIONS, triggerMode) : '两个都不选',
    triggerIsKeyword: triggerMode === null,
    readStrategy: readStrategy,
    readLabel: hasReadBox ? eleLabel(ELE_READ_OPTIONS, readStrategy) : '（不显示这一项）',
    showRead: hasReadBox,
    /* **原样值优先。** 上面那些判断用的是归一的 cMode2 / ejsRoleOf
       （行为一致，不会出乱子），但**带出去的值要是作者写的那个** ——
       我们不认识的值（例如 single_condition）不能在这一步被抹成 standard。 */
    contentMode: (e.content && e.content.mode) || cMode2,
    dynamicMode: (e.content && e.content.role) || ejsRoleOf(e),
    /* **作者写的优先**（可用勾选框关掉，关掉就用系统默认）。
       导出读的就是这一行 —— 见 server.mjs 的 entryToCard：agent_selection_hint: p.agentSelectionHint。
       （以前这里只有 EJS 分支，普通条目永远空着，等于 AI 没有线索。） */
    agentSelectionHint: (e.hintUse !== false && String(e.hint || '').trim())
      ? String(e.hint || '')
      : '',
    keywords: keywords,
    conditionKeywords: cond.mode === 'none' ? [] : cond.keywords,
    keywordCondition: cond.mode,
    showKeywords: hasKeywordBox,
    position: position,
    positionLabel: eleLabel(ELE_POSITIONS, position),
    source: always ? '缓存设定区' : (hasKeywordBox ? '关键词命中时注入' : 'Agent 主动调用')
  };
}

/* 我的标签 → ElecKoi 界面的对照表 */
var FLAG_MAP = [
  { flag: 'always', mine: '总是会想起来', trigger: '提示词常驻', read: '必读', kw: '不显示', land: '缓存设定区，每轮都在' },
  { flag: 'keyword', mine: '提到才想起来', trigger: '两个都不选', read: '（界面不显示）', kw: '显示，填别名', land: '触发关键词命中时注入' },
  { flag: 'ondemand', mine: '很少用到', trigger: 'Agent 读取', read: '选读 / 必读', kw: '不显示', land: 'AI 主动来查才拿到' }
];


/* ============================================================
   本轮投影：把 simulate 的结果变成 ElecKoi 真正会收到的那份设定库
   依据：ConversationRuntimePreparation.settingLibraryBaseline = { source, projected }
        source    = 卡里的原始设定库
        projected = 本轮实际要用的（插件在 prepare 里写的就是它）
   ============================================================ */

/* 四档 → ElecKoi 能懂的东西 */
/* 只是把界面全局喂给引擎 —— 真正的逻辑在 engine.js，插件用的是同一份 */


/* ============================================================
   **认变量：照 ElecKoi 自己的转换器来。**
   ------------------------------------------------------------
   用户：「可以参考 ele 本身的自带的变量转换。」

   ElecKoi 里那个转换器在
     node_modules/@eleckoi/dsh-product-data/src/domain/characterTransfer/mvuImport.ts
   叫 `convertMvuVariables(extensions, worldBook, openings)`。
   下面这一整块是**照着它逐条搬的**（逻辑一样，名字换成中文），
   这样认出来的东西和 ElecKoi 自己导一张 MVU 卡得到的东西一致。

   它的路子是：

     ① 初始状态从哪来（按优先级）
          extensions.tavern_helper.variables   显式写好的
          [InitVar] 世界书条目                   YAML / JSON 正文
          （开场白里的 <initvar> 是**每段各自**的，另算）
     ② 结构从哪来
          tavern_helper.scripts 里的 registerMvuSchema(z.object({…}))
          —— **静态解析，不执行**。解析出来就是变量树 + 类型 + 说明。
     ③ 每个变量怎么变的
          [Mvu_update]…更新规则 条目 里的 YAML，按路径对到每个变量

   只有①②都没有的时候，才回退到「读文本块」那条兜底路。
   ============================================================ */

/* ---------- 它那边的几个小工具，照搬 ---------- */

function mv是表(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }
function mv取表(v) { return mv是表(v) ? v : undefined }
function mv字符串(v) { return typeof v === 'string' ? v : '' }
function mv数组(v) { return Array.isArray(v) ? v : [] }
/* 值 → 存进 variables.json 的字符串 */
function mv序列化(v) { return typeof v === 'string' ? v : JSON.stringify(v) }
/* 值 → 变量类型 */
function mv值类型(v) {
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (Array.isArray(v)) return 'array';
  return 'text';
}

/* 去掉注释 —— **但要尊重字符串**（正文里的 // 不是注释）。 */
function mv去注释(src) {
  var 出 = '';
  var i = 0;
  var 引 = '';
  var 转 = false;
  var s = String(src || '');
  while (i < s.length) {
    var c = s[i];
    if (引) {
      出 += c;
      if (转) 转 = false;
      else if (c === '\\') 转 = true;
      else if (c === 引) 引 = '';
      i += 1; continue;
    }
    if (c === "'" || c === '"' || c === '`') { 引 = c; 出 += c; i += 1; continue }
    if (c === '/' && s[i + 1] === '/') {
      出 += '  '; i += 2;
      while (i < s.length && s[i] !== '\n' && s[i] !== '\r') { 出 += ' '; i += 1 }
      continue;
    }
    if (c === '/' && s[i + 1] === '*') {
      出 += '  '; i += 2;
      while (i < s.length) {
        if (s[i] === '*' && s[i + 1] === '/') { 出 += '  '; i += 2; break }
        出 += (s[i] === '\n' || s[i] === '\r') ? s[i] : ' ';
        i += 1;
      }
      continue;
    }
    出 += c; i += 1;
  }
  return 出;
}

/* ============================================================
   **把「点号前面的空白」压掉（引号里的不动）。**
   ------------------------------------------------------------
   prettier 排版的 zod schema 长这样：

     甲: z
       .object({ … })

   这在 JS 里完全合法，但下面那串判断写的是 `v.indexOf('z.object(') === 0`
   —— **开头对不上，一路掉到最后那个兜底，这个字段就被整个丢掉了。**

   实测：一张宝可梦卡 13 个顶层变量只认出 3 个，
   而那 3 个恰好是唯一写成一行的那种（`z.record(...).prefault({})`）。
   也就是说**越用心排版的卡丢得越多**。

   压掉点号前面的空白之后，`z\n  .object(` 等价于 `z.object(`。
   引号里的内容一个字符都不碰（`.describe('a. b')` 还是原样）。
   ============================================================ */
function mv紧链(src) {
  var s = String(src || '');
  var 出 = '';
  var 引 = '', 转 = false;
  for (var i = 0; i < s.length; i += 1) {
    var c = s[i];
    if (引) {
      出 += c;
      if (转) 转 = false;
      else if (c === '\\') 转 = true;
      else if (c === 引) 引 = '';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { 引 = c; 出 += c; continue }
    if (c === '.') {
      出 = 出.replace(/[ \t\r\n]+$/, '');
      出 += c;
      continue;
    }
    出 += c;
  }
  return 出;
}

/* 按顶层分隔符切 —— 括号里、引号里的不算 */
function mv切顶层(src, 隔) {
  var 出 = [];
  var 起 = 0, 深 = 0, 引 = '', 转 = false;
  var s = String(src || '');
  for (var i = 0; i < s.length; i += 1) {
    var c = s[i];
    if (引) {
      if (转) 转 = false;
      else if (c === '\\') 转 = true;
      else if (c === 引) 引 = '';
    } else if (c === "'" || c === '"' || c === '`') 引 = c;
    else if (c === '(' || c === '[' || c === '{') 深 += 1;
    else if (c === ')' || c === ']' || c === '}') 深 -= 1;
    else if (c === 隔 && 深 === 0) { 出.push(s.slice(起, i).trim()); 起 = i + 1 }
  }
  出.push(s.slice(起).trim());
  return 出.filter(function (x) { return x });
}

/* 顶层那个字符在第几 —— 找不到给 -1 */
function mv找顶层(src, 目标) {
  var 深 = 0, 引 = '', 转 = false;
  var s = String(src || '');
  for (var i = 0; i < s.length; i += 1) {
    var c = s[i];
    if (引) {
      if (转) 转 = false;
      else if (c === '\\') 转 = true;
      else if (c === 引) 引 = '';
    } else if (c === "'" || c === '"' || c === '`') 引 = c;
    else if (c === '(' || c === '[' || c === '{') 深 += 1;
    else if (c === ')' || c === ']' || c === '}') 深 -= 1;
    else if (c === 目标 && 深 === 0) return i;
  }
  return -1;
}

/* 配对的右括号在第几 */
function mv配对(src, 起, 开, 闭) {
  var s = String(src || '');
  if (起 < 0 || s[起] !== 开) return -1;
  var 深 = 0, 引 = '', 转 = false;
  for (var i = 起; i < s.length; i += 1) {
    var c = s[i];
    if (引) {
      if (转) 转 = false;
      else if (c === '\\') 转 = true;
      else if (c === 引) 引 = '';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') 引 = c;
    else if (c === 开) 深 += 1;
    else if (c === 闭 && (深 -= 1) === 0) return i;
  }
  return -1;
}

/* `z.object({...})` 里括号内的参数，按顶层逗号切开 */
function mv调用参数(v) {
  var 开 = String(v).indexOf('(');
  var 闭 = mv配对(v, 开, '(', ')');
  return 闭 < 0 ? null : mv切顶层(String(v).slice(开 + 1, 闭), ',');
}

/* `.prefault('x')` 里那个字面量 */
function mv字面量(src) {
  var v = String(src || '').trim();
  if (!v) return undefined;
  try { return JSON.parse(v); } catch (e) {}
  if (v.indexOf('JSON.parse(') === 0 && mv配对(v, 10, '(', ')') === v.length - 1) {
    try {
      var inner = JSON.parse(v.slice(11, -1));
      if (typeof inner === 'string') return JSON.parse(inner);
    } catch (e) {}
    return undefined;
  }
  if ((v[0] === "'" && v[v.length - 1] === "'") || (v[0] === '"' && v[v.length - 1] === '"')) return v.slice(1, -1);
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === '[]') return [];
  if (v === '{}') return {};
  var n = Number(v);
  return isFinite(n) ? n : undefined;
}

/* ---------- 解析 zod schema ---------- */

function mv值节点(类型, 附加) {
  var o = { kind: 'value', type: 类型, enumValues: [], integer: false, description: '' };
  if (附加) Object.keys(附加).forEach(function (k) { o[k] = 附加[k] });
  return o;
}

/* 一串 `.int().min().max().describe().prefault()` */
function mv套链(node, src) {
  if (node.kind !== 'value') return node;
  var s = String(src || '');
  var m默认 = /\.(?:prefault|default|catch)\(/.exec(s);
  var m说明 = /\.describe\((['"])([\s\S]*?)\1\)/.exec(s);
  var m夹 = /clamp\([^,]+,\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\)/.exec(s);
  var m最小 = /\.(?:min|gte)\((-?\d+(?:\.\d+)?)/.exec(s);
  var m最大 = /\.(?:max|lte)\((-?\d+(?:\.\d+)?)/.exec(s);
  var 默认源 = undefined;
  if (m默认) {
    var 默认开 = m默认.index + m默认[0].length - 1;
    var 默认闭 = mv配对(s, 默认开, '(', ')');
    if (typeof 默认闭 === 'number' && 默认闭 >= 0) 默认源 = s.slice(默认开 + 1, 默认闭);
  }
  var 默认值 = 默认源 === undefined ? node.defaultValue : mv字面量(默认源);
  var 出 = {};
  Object.keys(node).forEach(function (k) { 出[k] = node[k] });
  if (默认值 !== undefined) 出.defaultValue = 默认值;
  出.description = (m说明 ? m说明[2] : '') || node.description || '';
  var 小 = m最小 ? Number(m最小[1]) : (m夹 ? Number(m夹[1]) : NaN);
  var 大 = m最大 ? Number(m最大[1]) : (m夹 ? Number(m夹[2]) : NaN);
  if (isFinite(小)) 出.minimum = 小;
  if (isFinite(大)) 出.maximum = 大;
  出.integer = s.indexOf('.int(') >= 0;
  return 出;
}

function mv解析表达式(src, 环境) {
  /* **先紧链再判。** 见 mv紧链 那段 —— 不紧的话，
     prettier 排过版的 schema 会**整片整片地被丢掉**。 */
  var v = mv紧链(String(src || '').trim());
  if (环境.has(v)) return 环境.get(v);
  var 基 = null;
  if (v.indexOf('z.object(') === 0) {
    var 参 = mv调用参数(v);
    var 体 = 参 && 参[0] ? 参[0].trim() : '';
    if (!体 || 体[0] !== '{' || 体[体.length - 1] !== '}') return undefined;
    var 字段 = new Map();
    mv切顶层(体.slice(1, -1), ',').forEach(function (f) {
      var 冒 = mv找顶层(f, ':');
      if (冒 <= 0) return;
      var k = f.slice(0, 冒).trim().replace(/^['"]|['"]$/g, '');
      var 子 = mv解析表达式(f.slice(冒 + 1), 环境);
      if (k && 子) 字段.set(k, 子);
    });
    基 = { kind: 'object', fields: 字段, description: '' };
  } else if (v.indexOf('z.record(') === 0) {
    var 甲 = mv调用参数(v);
    var 式 = 甲 && 甲.length ? 甲[甲.length - 1].trim() : '';
    var 子2 = 式 ? (环境.get(式) || mv解析表达式(式, 环境)) : undefined;
    if (子2) 基 = { kind: 'record', value: 子2, description: '' };
  } else if (v.indexOf('z.enum(') === 0) {
    var s2 = v.indexOf('[');
    var e2 = mv配对(v, s2, '[', ']');
    var 枚举 = [];
    if (e2 >= 0) {
      try {
        var 解 = JSON.parse(v.slice(s2, e2 + 1).replace(/'/g, '"'));
        if (Array.isArray(解)) 枚举 = 解.filter(function (x) { return typeof x === 'string' && x });
      } catch (err) {}
    }
    基 = mv值节点('string', { enumValues: 枚举 });
  }
  else if (v.indexOf('z.coerce.number(') === 0 || v.indexOf('z.number(') === 0) 基 = mv值节点('number');
  else if (v.indexOf('z.boolean(') === 0 || v.indexOf('z.coerce.boolean(') === 0) 基 = mv值节点('boolean');
  else if (v.indexOf('z.array(') === 0) 基 = mv值节点('array');
  else if (v.indexOf('z.string(') === 0 || v.indexOf('z.coerce.string(') === 0) 基 = mv值节点('string');
  else return 环境.get(v.split('.')[0] || '');
  return 基 ? mv套链(基, v) : undefined;
}

/* 一段脚本正文 → 变量树的骨架。**静态解析，不执行。**
   优先标准 Schema 声明；否则取最后可解析的声明（作者常常中间写几个片段，最后那个才是整棵树）；
   一个声明都解析不出时，尝试把整段当作单个 z 表达式。 */
function mv解析schema(src) {
  var 文 = mv去注释(src).replace(/\b([A-Za-z_$][\w$]*)\.z\./g, 'z.');
  var 环境 = new Map();
  var re = /\b(?:const|let|var)\s+/g;
  var m;
  while ((m = re.exec(文))) {
    var 起 = m.index + m[0].length;
    var i = 起, 深 = 0, 引 = '', 转 = false;
    while (i < 文.length) {
      var c = 文[i];
      if (引) {
        if (转) 转 = false;
        else if (c === '\\') 转 = true;
        else if (c === 引) 引 = '';
      } else if (c === "'" || c === '"' || c === '`') 引 = c;
      else if (c === '(' || c === '[' || c === '{') 深 += 1;
      else if (c === ')' || c === ']' || c === '}') 深 -= 1;
      else if (c === ';' && 深 === 0) break;
      i += 1;
    }
    mv切顶层(文.slice(起, i), ',').forEach(function (声明) {
      var 等 = mv找顶层(声明, '=');
      if (等 <= 0) return;
      var 名 = 声明.slice(0, 等).trim().split(/\s+/).pop() || '';
      var 节 = mv解析表达式(声明.slice(等 + 1).trim(), 环境);
      if (名 && 节) 环境.set(名, 节);
    });
  }
  if (环境.has('Schema')) return 环境.get('Schema');
  var 全 = Array.from(环境.values());
  if (全.length) return 全[全.length - 1];
  return mv解析表达式(文.trim().replace(/;\s*$/, ''), 环境);
}

/* 骨架 → 一段 zod 代码（写回卡里时 ElecKoi 就认这个） */
function mv生成schema(node) {
  if (node.kind === 'object') {
    return 'z.object({' + Array.from(node.fields).map(function (x) {
      return JSON.stringify(x[0]) + ':' + mv生成schema(x[1]);
    }).join(',') + '})';
  }
  if (node.kind === 'record') return 'z.record(z.string(),' + mv生成schema(node.value) + ')';
  var 码 = node.enumValues.length ? ('z.enum(' + JSON.stringify(node.enumValues) + ')')
    : node.type === 'number' ? 'z.coerce.number()'
    : node.type === 'boolean' ? 'z.boolean()'
    : node.type === 'array' ? 'z.array(z.unknown())' : 'z.string()';
  if (node.integer) 码 += '.int()';
  if (node.minimum !== undefined) 码 += '.min(' + node.minimum + ')';
  if (node.maximum !== undefined) 码 += '.max(' + node.maximum + ')';
  if (node.description) 码 += '.describe(' + JSON.stringify(node.description) + ')';
  if (node.defaultValue !== undefined) 码 += '.prefault(' + JSON.stringify(node.defaultValue) + ')';
  return 码;
}

function mv兜底值(node) {
  if (node.defaultValue !== undefined) return node.defaultValue;
  if (node.type === 'number') return 0;
  if (node.type === 'boolean') return false;
  if (node.type === 'array') return [];
  return node.enumValues[0] || '';
}

/* schema 和实际给的初始状态合起来 —— **给的值优先，缺的用 schema 里的默认** */
function mv合并默认(node, 给的) {
  if (node.kind === 'value') return 给的 !== undefined && 给的 !== null ? 给的 : mv兜底值(node);
  if (node.kind === 'record') return mv取表(给的) || {};
  var 源 = mv取表(给的);
  var 果 = {};
  node.fields.forEach(function (子, k) { 果[k] = mv合并默认(子, 源 ? 源[k] : undefined) });
  if (源) Object.keys(源).forEach(function (k) { if (!(k in 果)) 果[k] = 源[k] });
  return 果;
}

/* ---------- 更新规则 ---------- */

/* `[Mvu_update]…更新规则` 那条正文 → { 按路径, 按末段 } 两张表。
   它就是 YAML，每个路径下面写 `check:` 再列几条。 */
function mv解析更新规则(src) {
  var 收 = new Map();
  var 路 = [];
  var 行们 = String(src || '').split(/\r?\n/);
  var i = 0;
  while (i < 行们.length) {
    var 行 = 行们[i] == null ? '' : 行们[i];
    var 剪 = 行.trim();
    if (!剪 || 剪[0] === '-' || 剪.indexOf(':') < 0) { i += 1; continue }
    var 缩 = 行.search(/\S/);
    var 键 = 剪.slice(0, 剪.indexOf(':')).trim().replace(/^['"]|['"]$/g, '');
    while (路.length && 缩 <= 路[路.length - 1].缩) 路.pop();
    if (键 === 'check') {
      var 止 = i + 1;
      while (止 < 行们.length && (!(行们[止] || '').trim() || (行们[止] || '').search(/\S/) > 缩)) 止 += 1;
      var 条 = 行们.slice(i + 1, 止).map(function (x) { return x.trim() }).filter(function (x) { return x });
      var 路名 = 路.map(function (x) { return x.键 }).filter(function (x) { return x !== '变量更新规则' }).join('.');
      if (路名 && 条.length) {
        var 旧 = 收.get(路名) || [];
        收.set(路名, 旧.concat(条));
      }
      i = 止; continue;
    }
    if (剪.slice(-1) === ':' && ['变量更新规则', 'type', 'range'].indexOf(键) < 0) 路.push({ 缩: 缩, 键: 键 });
    i += 1;
  }
  var 按路径 = new Map();
  收.forEach(function (值, 键) {
    var 去重 = [];
    值.forEach(function (x) { if (去重.indexOf(x) < 0) 去重.push(x) });
    按路径.set(键, 去重.join('\n'));
  });
  var 末段集 = new Map();
  按路径.forEach(function (值, 键) {
    var 段 = 键.split('.').pop();
    if (!段) return;
    var 旧 = 末段集.get(段) || [];
    末段集.set(段, 旧.concat([值]));
  });
  var 按末段 = new Map();
  末段集.forEach(function (值, 键) {
    var 去重 = [];
    值.forEach(function (x) { if (去重.indexOf(x) < 0) 去重.push(x) });
    按末段.set(键, 去重.join('\n'));
  });
  return { 按路径: 按路径, 按末段: 按末段 };
}

function mv取规则(规则, 路径) {
  var 全 = (路径 || []).filter(function (x) { return x }).join('.');
  if (规则.按路径.has(全)) return 规则.按路径.get(全);
  var 末 = (路径 || [])[路径.length - 1] || '';
  return 规则.按末段.get(末) || '';
}

/* ---------- 骨架 → variables.json 那套 ---------- */

var MV_固定对象id = 'fixed-variable-initialization-object';

function mv变量对象(id, 名, 父id, 说明, 更新规则, 动态键, 序) {
  return { id: id, name: 名, parentId: 父id, enabled: true, description: 说明,
    updateRule: 更新规则, dynamicKey: !!动态键, order: 序, treeViewOrder: 序,
    createdAt: '', updatedAt: '' };
}

function mv变量项(id, 名, 对象id, 类型, 默认值文本, 说明, 更新规则, 序) {
  return { id: id, title: 名, objectId: 对象id, enabled: true, type: 类型,
    defaultValue: 默认值文本, description: 说明, updateRule: 更新规则,
    /* **ElecKoi 自己导 MVU 卡就是用 on_demand。**
       跟着它，别自作主张改成 required —— 一张 MVU 卡动辄上百个变量，
       全设成「每轮必读」会把上下文撑爆。
       （作者要哪几条每轮都在，去变量页自己调。） */
    readMode: 'on_demand', order: 序, treeViewOrder: 序,
    writers: [], gates: [], conds: [],
    icon: 类型 === 'number' ? '🔢' : (类型 === 'boolean' ? '🔘' : (类型 === 'array' ? '📋' : '📝')),
    kind: 'mvu', fromEntry: '', updateRuleManual: false, createdAt: '', updatedAt: '' };
}

/* 有初始状态、没 schema —— 照着状态的长相搭树。 */
function mv从状态转配置(状态, 规则) {
  var 对象们 = [], 变量们 = [], 序号 = 0;
  var 走 = function (值表, 父id, 父路径) {
    Object.keys(值表).forEach(function (k, i) {
      var 子 = 值表[k];
      var 路 = 父路径.concat([k]);
      var 表 = mv取表(子);
      if (表) {
        var id = 'vo-' + (++序号);
        对象们.push(mv变量对象(id, k, 父id, '', mv取规则(规则, 路), false, i + 1));
        走(表, id, 路);
      } else if (子 !== null && 子 !== undefined) {
        变量们.push(mv变量项('v-' + (++序号), k, 父id, mv值类型(子), mv序列化(子), '', mv取规则(规则, 路), i + 1));
      }
    });
  };
  /* ============================================================
     **只有初始值时，schema 得我们自己补。**
     ------------------------------------------------------------
     ElecKoi 原版这条路（stateToVariableConfig）传的是一段空字符串 ——
     也就是说纯 [InitVar] 的卡导进 ElecKoi，`schema_code` 是空的。

     而这个项目自己记着一条实测：**schema_code 空着 = 变量读不到**，
     AI 调 eleckoi_read_variables 拿回 `not_found`（见下面「变量初始值」那段的注释）。

     所以要补上。**但不在这里补** —— 这里是「认出来」的阶段，
     真正写进卡是 `projectVariablesCore()` 干的，它会照变量表生成 schema。
     这里留空，是为了让转换结果和 ElecKoi 那份**逐字一致**，
     好比对、好排查。（导出那一步会把空的填上。）

     这条在 tests/30-vars.js 里钉着：认出来的 schema 可以是空，
     但经过 projectVariablesCore 之后必须是满的。
     ============================================================ */
  走(状态, '', []);
  return { 初始状态: 状态, schema: '', 对象们: 对象们, 变量们: 变量们 };
}

/* 有 schema —— 结构、类型、说明全照它来，值优先用卡里给的。 */
function mv从Schema转配置(根, 初始状态, 规则) {
  var 对象们 = [], 变量们 = [], 序号 = 0;
  var 加节点 = function (名, node, 父id, 序, 给的值, 路) {
    if (node.kind === 'object') {
      var id = 'vo-' + (++序号);
      对象们.push(mv变量对象(id, 名, 父id, node.description, mv取规则(规则, 路), false, 序));
      var 给表 = mv取表(给的值);
      Array.from(node.fields).forEach(function (x, i) {
        加节点(x[0], x[1], id, i + 1, 给表 ? 给表[x[0]] : undefined, 路.concat([x[0]]));
      });
      return;
    }
    if (node.kind === 'record') {
      var id2 = 'vo-' + (++序号);
      对象们.push(mv变量对象(id2, 名 || '动态对象', 父id, node.description, '', true, 序));
      if (node.value.kind === 'object') {
        Array.from(node.value.fields).forEach(function (x, i) {
          加节点(x[0], x[1], id2, i + 1, undefined, [x[0]]);
        });
      }
      return;
    }
    var 值 = (给的值 !== undefined && 给的值 !== null) ? 给的值
      : (node.defaultValue !== undefined ? node.defaultValue : mv兜底值(node));
    变量们.push(mv变量项('v-' + (++序号), 名, 父id, node.type, mv序列化(值),
      node.description, mv取规则(规则, 路), 序));
  };
  if (根.kind === 'object') {
    Array.from(根.fields).forEach(function (x, i) {
      加节点(x[0], x[1], '', i + 1, 初始状态 ? 初始状态[x[0]] : undefined, [x[0]]);
    });
  } else if (根.kind === 'record') {
    加节点('动态对象', 根, '', 1, 初始状态, []);
  } else {
    加节点('值', 根, '', 1, 初始状态 ? 初始状态['值'] : undefined, ['值']);
  }
  var 种子 = mv合并默认(根, 初始状态);
  return {
    初始状态: (种子 && typeof 种子 === 'object' && !Array.isArray(种子)) ? 种子 : { 值: 种子 },
    schema: 'const Schema = ' + mv生成schema(根),
    对象们: 对象们, 变量们: 变量们
  };
}

/* ---------- 总入口 ---------- */

/* 来源 = { 显式变量, initVar对象, schema原文, 更新规则原文, 开场内联 }
   （服务端导入时抽出来存进 vault/.tavern-mvu.json） */
function mv转换(来源) {
  来源 = 来源 || {};
  var 显式 = mv取表(来源.显式变量);
  var initVar = mv取表(来源.initVar对象) || mv取表(来源.initVar);
  var 开场内联 = mv数组(来源.开场内联);
  var 初始状态 = null;
  /* ============================================================
     **优先级：[InitVar] → 开场 <initvar> → tavern_helper.variables。**
     ------------------------------------------------------------
     原来 `tavern_helper.variables` 排在**最前面** —— 实测栽了：

     《命定之诗与黄昏之歌》那张卡，`tavern_helper.variables` 里放的是
     **地图编辑器自己的状态**（`map_markers` / `map_drawings` /
     `status_edit_enabled`，就 3 个键），而真正的游戏变量
     （主角 / 世界 / 属性 / 任务…）在 `[InitVar]世界初始设定` 那一条里。
     排在最前面 → 抓了 3 个地图标记，**真变量一个没进来**。

     **ElecKoi 自己压根不读 `tavern_helper.variables`。**
     （在 @eleckoi 全源码里搜过，一处都没有。）
     它的 mvuImport.ts 认的是：
       registerMvuSchema 的脚本 → [InitVar] 条目 → 开场里的 <initvar>
     所以按它的顺序来。

     `tavern_helper.variables` 留作**兜底** —— 有卡只在那儿放状态、
     又没有 [InitVar]，那还是能用上。有正经来源时不让它抢。
     ============================================================ */
  if (initVar && Object.keys(initVar).length) { 初始状态 = initVar; 出处 = '[InitVar] 条目' }
  else if (开场内联.length && mv取表(开场内联[0].对象)) { 初始状态 = 开场内联[0].对象; 出处 = '开场白里的 <initvar>' }
  else if (显式 && Object.keys(显式).length) { 初始状态 = 显式; 出处 = 'tavern_helper.variables' }

  var 规则 = mv解析更新规则(来源.更新规则原文);
  var 骨架 = 来源.schema原文 ? mv解析schema(来源.schema原文) : undefined;

  if (骨架) {
    var 果 = mv从Schema转配置(骨架, 初始状态 || {}, 规则);
    果.出处 = 出处 + ' ＋ registerMvuSchema';
    return 果;
  }
  if (初始状态 && Object.keys(初始状态).length) {
    var 果2 = mv从状态转配置(初始状态, 规则);
    果2.出处 = 出处;
    return 果2;
  }
  return null;
}

/* 开场白里 `<initvar>` 覆盖过的状态 —— ElecKoi 每段开场白各存一份。 */
function mv开场状态(基础状态, 开场文) {
  var 内 = /<initvar(?:\s[^>]*)?>([\s\S]*?)<\/initvar>/i.exec(String(开场文 || ''));
  return 内 ? 内[1] : (基础状态 || '');
}

/* ============================================================
   **兜底：读文本块。**
   ------------------------------------------------------------
   上面那条路（标准 MVU）走不通时用这个 —— 那类卡很多：
   没有 tavern_helper、没有 [InitVar]、没有 schema，
   但开场白结尾有一整段 `[组] 键: 值 [/组]`，再由一条正则渲染成 HTML。

   **不算标准，所以放在最后。** 认出来时会在界面上说清楚。
   ============================================================ */
function 认出找块(文) {
  var 出 = [];
  var re = /\[([^\]\/][^\]]*)\]/g;
  var m;
  while ((m = re.exec(文))) {
    var 名 = m[1].trim();
    var 尾 = '[/' + 名 + ']';
    var i = 文.indexOf(尾, m.index + m[0].length);
    if (i < 0) continue;
    var 里 = 文.slice(m.index + m[0].length, i);
    if (!/[:：]/.test(里)) continue;
    出.push({ 名: 名, 里: 里 });
  }
  return 出;
}

/* ============================================================
   **拆键：按缩进认嵌套。**
   ------------------------------------------------------------
   用户：「认出变量里面没有初始值所以才没有勾选吗？……
          但你是不是只看了一个开场白？」

   查下来发现一个更实在的毛病：**嵌套被拍平了。**

   那张卡的「洛托姆手机」（C7）用的是这种写法：

     [bag]
       item_1:
         name: {{背包物品1中文名}}
         english_name: {{对应小写英文名}}
         count: {{数量}}
       item_2:
         ...

   原来的实现是「每行 trim 完按冒号切」—— **完全不看缩进**。
   于是 `item_1:` 被当成「值空、跳过」，它底下那三行全成了顶层键，
   而且只出现一次（本该每个 item 各一份）。
   识别出来是 `name`、`english_name`、`count` ——
   一眼就看得出不对，也就没人敢勾。

   **修法**：值空的那行（`item_1:`）当父压栈，后面缩进更深的行拼成
   `父_子`。拼**下划线**而不是斜杠是有意的 —— 下游那个
   「编号_字段」的拆分（`队伍1_等级` → 组「队伍1」+ 字段「等级」）
   本来就认这种写法，所以这一处修完，别的地方一个字都不用动。

   **带空格的键不当父**（`- 甲: 乙` 那种列表项不是嵌套头）。
   ============================================================ */
function 认出拆键(里) {
  var 出 = [];
  var 行们 = String(里).split('\n');
  var 栈 = [];    /* 值空、当父用的那些：{ 缩进, 键 } */
  for (var n = 0; n < 行们.length; n++) {
    var 原 = String(行们[n]);
    var s = 原.trim();
    if (!s || s.slice(0, 2) === '//') continue;
    var i = s.indexOf(':');
    if (i < 1) continue;
    var k = s.slice(0, i).trim();
    var v = s.slice(i + 1).trim();
    if (!k || k.length > 40) continue;

    /* 数缩进。tab 当 4 个空格 —— 混着用的文件不少 */
    var 缩 = 0;
    for (var q = 0; q < 原.length; q++) {
      var ch = 原.charAt(q);
      if (ch === ' ') 缩 += 1;
      else if (ch === '\t') 缩 += 4;
      else break;
    }
    /* 比这一行深的父已经结束；**同缩进的兄弟也顶掉** */
    while (栈.length && 栈[栈.length - 1].缩进 >= 缩) 栈.pop();

    if (!v) {
      if (k.indexOf(' ') < 0 && k.length <= 20) 栈.push({ 缩进: 缩, 键: k });
      continue;
    }
    var 全 = 栈.map(function (x) { return x.键 }).concat([k]).join('_');
    if (全.length > 60) continue;   /* 太长下游也放不下 */
    出.push([全, v]);
  }
  return 出;
}

function 认出猜类型(样本们) {
  var s = (样本们 || []).filter(function (x) { return String(x == null ? '' : x).trim() });
  if (!s.length) return 'text';
  var 全 = function (re) { return s.every(function (x) { return re.test(String(x).trim()) }) };
  if (全(/^-?\d+(\.\d+)?$/)) return 'number';
  if (全(/^(是|否|true|false|yes|no)$/i)) return 'boolean';
  if (全(/[,，]/)) return 'array';
  return 'text';
}

function 认出默认值(类型, 样本们) {
  var s = (样本们 || []).filter(function (x) { return String(x == null ? '' : x).trim() });
  if (!s.length) return 类型 === 'number' ? '0' : '';
  var 首 = String(s[0]).trim();
  if (类型 === 'number') { var n = Number((首.match(/-?\d+(\.\d+)?/) || [NaN])[0]); return isNaN(n) ? '0' : String(n) }
  if (类型 === 'boolean') return /^(是|true|yes)$/i.test(首) ? 'true' : 'false';
  return 首;
}

/* 值是不是「真的值」。
   **`{{...}}` 是占位符**（作者写的说明，或者酒馆宏 {{user}}）。
   注意别一刀切：`15,poke-ball.png` 里没有大括号，那是真值。 */
function 认出是真值(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return false;
  if (/^\{\{[\s\S]*\}\}$/.test(s)) return false;
  if (/^\{\{/.test(s)) return false;
  return true;
}

/* 键本身是不是占位符 —— 是的话这一组是**动态键**（键名由运行时决定）。
   宝可梦那张卡的 `{{精灵球名1}}: {{数量1}},…` 就是这种。 */
function 认出是占位键(k) { return /^\{\{[\s\S]*\}\}$/.test(String(k || '').trim()) }

/* 动态组里那个字段该叫什么 —— 从作者写的值模板里推。
   `{{数量1}},{{精灵球1的图标文件名.png}}` → `数量`
   推不出来就返回空，调用方用「值」兜着。 */
function 认出字段名(模板) {
  var m = /\{\{([^}]*)\}\}/.exec(String(模板 || ''));
  if (!m) return '';
  var 名 = m[1].trim().replace(/\d+$/, '').replace(/[\s，,、。].*$/, '').trim();
  /* 图标文件名那种不是状态，跳过 */
  if (/\.(png|gif|jpg|jpeg|svg|webp)$/i.test(名)) return '';
  if (!名 || 名.length > 12) return '';
  return 名;
}

function 认出文本块变量(条目们, 开场们) {
  var 规范 = {}, 规范值 = {}, 实值 = {};
  var 条 = 条目们 || [], 开 = 开场们 || [];
  var a, b, c, d, e, f, k, v, 名, 键们;

  /* ---- ① 条目正文 = 说明（有哪些键、值长什么样） ---- */
  for (a = 0; a < 条.length; a++) {
    var 块s = 认出找块(String(条[a].body == null ? '' : 条[a].body));
    for (b = 0; b < 块s.length; b++) {
      名 = 块s[b].名;
      键们 = 认出拆键(块s[b].里);
      if (!键们.length) continue;
      if (!规范[名]) { 规范[名] = {}; 规范值[名] = {} }
      for (c = 0; c < 键们.length; c++) {
        规范[名][键们[c][0]] = 条[a].title || '';
        规范值[名][键们[c][0]] = 键们[c][1];
      }
    }
  }

  /* ---- ② 开场白 = 真值 ----
     **这里不能见 `{{` 就跳过。** 开场白里常有 {{user}} 这种酒馆宏 ——
     那是正文的一部分，不是「这段是说明」。
     （先前就是这么误判的：「训练家信息」只在说明里出现过，因为
       开场白那段带着 `名字: {{user}}`，整块被当成说明了。） ---- */
  for (d = 0; d < 开.length; d++) {
    var 块2 = 认出找块(String(开[d].content == null ? '' : 开[d].content));
    for (e = 0; e < 块2.length; e++) {
      名 = 块2[e].名;
      键们 = 认出拆键(块2[e].里);
      if (!键们.length) continue;
      if (!实值[名]) 实值[名] = {};
      for (f = 0; f < 键们.length; f++) {
        k = 键们[f][0]; v = 键们[f][1];
        if (!实值[名][k]) 实值[名][k] = [];
        if (!认出是真值(v)) continue;   /* 占位符不当初始值 */
        if (实值[名][k].length < 6) 实值[名][k].push(v);
      }
    }
  }

  /* ---- ③ 合成组 ---- */
  var 组名们 = {};
  Object.keys(规范).forEach(function (x) { 组名们[x] = 1 });
  Object.keys(实值).forEach(function (x) { 组名们[x] = 1 });
  var 组 = [];
  Object.keys(组名们).sort().forEach(function (名2) {
    var 说明键 = 规范[名2] || {};
    /* **组可能只出现在开场白里，没有任何一条词条写过它。**
       那时 `规范[名2]` 是空的，`规范值[名2]` 是 undefined ——
       下面拿它当表用就会崩（Q93 实测：作者看到的是机器话）。
       补一个空表：这组照样认得出来，只是「没有说明」，来源那一句会说清原因。 */
    if (!规范值[名2]) 规范值[名2] = {};
    var 真值表 = 实值[名2] || {};
    var 说明名的们 = Object.keys(说明键);
    var 真值名的们 = Object.keys(真值表).filter(function (x) { return (真值表[x] || []).length });
    if (!说明名的们.length && !真值名的们.length) return;

    /* 动态键：说明里那把键**基本全是占位符** */
    var 占位几个 = 说明名的们.filter(认出是占位键).length;
    var 是动态 = 说明名的们.length > 0 && 占位几个 >= Math.max(1, Math.floor(说明名的们.length * 0.6));
    /* 另一种动态：说明键是例子名字（妈妈/大吾），值里带 `子键: 值` */
    if (!是动态 && 说明名的们.length) {
      var 带冒号 = 说明名的们.filter(function (x) { return /[:：]/.test(String(说明值(规范值[名2], x))) }).length;
      if (带冒号 >= Math.max(1, Math.floor(说明名的们.length * 0.6))) 是动态 = true;
    }

    var 项 = [];
    var 说明 = '';
    var 有真值 = 真值名的们.length > 0;

    if (是动态) {
      /* 这一组是「按名字索引的一堆东西」—— 每个实例下面挂几个字段。 */
      var 子键样本 = {}, 子键序 = [];
      var 单字段名 = '';
      真值名的们.forEach(function (实例) {
        (真值表[实例] || []).forEach(function (v2) {
          var s2 = String(v2);
          var i2 = s2.indexOf(':');
          if (i2 > 0 && !/^\/\//.test(s2)) {
            /* `好感度: 90` 这种 —— 字段名就在值里 */
            var 子 = s2.slice(0, i2).trim();
            var 值2 = s2.slice(i2 + 1).trim();
            if (!子键样本[子]) { 子键样本[子] = []; 子键序.push(子) }
            if (子键样本[子].length < 6) 子键样本[子].push(值2);
          } else if (s2.trim()) {
            /* 值里没有字段名（`5,poke-ball.png`）—— 整块就是一个字段的值 */
            if (!单字段名) 单字段名 = '值';
            if (!子键样本[单字段名]) { 子键样本[单字段名] = []; 子键序.push(单字段名) }
            if (子键样本[单字段名].length < 6) 子键样本[单字段名].push(s2);
          }
        });
      });
      /* 推一个更贴切的名字：从作者的说明模板里取 `{{数量1}}` → 「数量」 */
      if (子键序.length === 1 && 子键序[0] === '值') {
        for (var g = 0; g < 说明名的们.length; g++) {
          var 推 = 认出字段名(规范值[名2][说明名的们[g]]);
          if (推) {
            var 旧 = 子键序[0];
            子键样本[推] = 子键样本[旧];
            delete 子键样本[旧];
            子键序[0] = 推;
            break;
          }
        }
      }
      /* 说明里的子字段（哪怕还没真值）也列出来 —— 不然作者不知道有它 */
      说明名的们.forEach(function (实例) {
        var t = String(规范值[名2][实例] || '');
        var 段s = t.split(/\s*[,，]\s*/);
        段s.forEach(function (段) {
          var i3 = 段.indexOf(':');
          if (i3 <= 0) return;
          var 子2 = 段.slice(0, i3).trim();
          if (!子2 || 认出是占位键(子2)) return;
          if (!子键样本[子2]) { 子键样本[子2] = []; 子键序.push(子2) }
        });
      });
      子键序.forEach(function (子3) {
        var t3 = 认出猜类型(子键样本[子3]);
        项.push({ 名: 子3, 类型: t3, 默认: 认出默认值(t3, 子键样本[子3]), 样本: 子键样本[子3] || [] });
      });
      /* 实例名当样本，让作者看得出这一组装的是谁 */
      说明 = 真值名的们.length ? ('按名字索引：' + 真值名的们.slice(0, 6).join('、') + (真值名的们.length > 6 ? ' 等 ' + 真值名的们.length + ' 个' : '')) : '按名字索引';
    } else {
      /* 普通组：键就是键。带编号的（`队伍1_等级`）拆成子对象。 */
      var 全名 = {};
      说明名的们.forEach(function (x) { 全名[x] = 1 });
      真值名的们.forEach(function (x) { 全名[x] = 1 });
      var 编号 = {}, 平 = [];
      Object.keys(全名).forEach(function (x) {
        if (认出是占位键(x)) return;      /* 占位键不进变量表 */
        var m2 = /^(.+?)(\d+)_(.+)$/.exec(x);
        if (m2) {
          var 子名 = m2[1] + m2[2];
          if (!编号[子名]) 编号[子名] = [];
          编号[子名].push({ 名: m2[3], 样本: 真值表[x] || [], 说明值: 规范值[名2][x] || '' });
        } else 平.push({ 名: x, 样本: 真值表[x] || [], 说明值: 规范值[名2][x] || '' });
      });
      平.forEach(function (x) {
        var t4 = 认出猜类型(x.样本);
        项.push({ 名: x.名, 类型: t4, 默认: 认出默认值(t4, x.样本), 样本: x.样本,
          说明: 认出是真值(x.说明值) ? '' : String(x.说明值 || '').replace(/\{\{|\}\}/g, '').slice(0, 40) });
      });
      Object.keys(编号).sort().forEach(function (子名2) {
        项.push({ 名: 子名2, 子: 编号[子名2].map(function (y) {
          var t5 = 认出猜类型(y.样本);
          return { 名: y.名, 类型: t5, 默认: 认出默认值(t5, y.样本), 样本: y.样本 };
        }) });
      });
    }
    if (!项.length) return;
    组.push({
      名: 名2,
      /* **这里别写 markdown 星号。** 界面上是 esc() 直出的，
         `**没找到真值**` 会原样显示成那堆星号（真出现过）。 */
      来源: 有真值
        ? (说明名的们.length ? '规范在正文、真值在开场白'
          /* **说清是哪一组、该怎么改。**
             这种组以前会让引擎崩掉（Q93），作者看到的是机器话。
             现在不崩了，但也不能默默认出来 —— 它的字段全靠开场白那段推，
             没有词条兜着，改起来（比如别处引用这组）就是没依据的。
             所以直接把「哪一组 + 两条出路」写在来源里，作者一眼能照着做。 */
          : ('开场白里提到了「' + 名2 + '」这组，但没有任何一条词条写过它 —— '
            + '要么补一条写它的词条，要么删掉开场白里那段'))
        /* **说清是从哪个条目来的。**
           用户：「哪些没有自动勾选上的是什么意思？比如那个 bag，
                  为什么没有用自动勾选？」
           光说「在正文里」他不知道是哪条 —— 写上条目名他就能自己去翻。
           实测那张卡的 12 个没初始值的组全来自《洛托姆手机》
           （那是另一块面板，呼出手机才显示，所以开场白里没有它的值）。 */
        : ('只在《' + (规范[名2][说明名的们[0]] || '正文') + '》的格式说明里，开场白里没有它的值'),
      把握: 有真值 ? '有初始值' : '没初始值',
      映射: 是动态,
      说明: 说明,
      来自条目: 说明名的们.length ? (规范[名2][说明名的们[0]] || '') : '',
      项: 项
    });
  });
  var 数 = 0;
  组.forEach(function (g2) { g2.项.forEach(function (x) { 数 += x.子 ? x.子.length : 1 }) });
  return { 组: 组, 统计: { 组数: 组.length, 变量数: 数,
    有初始值的组: 组.filter(function (g3) { return g3.把握 === '有初始值' }).length } };
}

/* 小的取值助手 —— 上面用了一次，写出来比内联好读 */
function 说明值(表, k) { return 表 ? (表[k] || '') : '' }

/* ---------- 界面上用的那个入口 ---------- */

/* 统一入口。来源：
     { 酒馆变量: <服务端抽的那份>, 条目们: [...], 开场们: [...] }
   返回 { 组, 统计, 路子, 标准, 配置 } —— 配置 能直接写进 variables.json。 */
function 认出变量(来源) {
  来源 = 来源 || {};
  var 酒 = 来源.酒馆变量 || {};
  var 果 = mv转换(酒);
  if (果 && (果.变量们.length || 果.对象们.length)) {
    var 组 = mv配置变组(果);
    return { 组: 组, 统计: { 组数: 果.对象们.length, 变量数: 果.变量们.length,
        有初始值的组: 果.对象们.length },
      路子: '酒馆变量系统（' + (果.出处 || '来源没标') + '）',
      标准: true,
      配置: { initialStateJson: JSON.stringify(果.初始状态, null, 2),
        schemaCode: 果.schema || '', objects: 果.对象们, variables: 果.变量们 } };
  }
  var 块 = 认出文本块变量(来源.条目们, 来源.开场们);
  块.路子 = '文本状态栏块（这张卡没有标准的酒馆变量来源）';
  块.标准 = false;
  块.配置 = null;
  return 块;
}

/* 把 mv 那套（对象们 / 变量们）翻成界面上「一组一项」的样子，好显示给人勾。 */
function mv配置变组(果) {
  var 对象表 = {};
  (果.对象们 || []).forEach(function (o) { 对象表[o.id] = o });
  var 变量照组 = {};
  (果.变量们 || []).forEach(function (v) {
    var 键 = v.objectId || '';
    if (!变量照组[键]) 变量照组[键] = [];
    变量照组[键].push(v);
  });
  var 转项 = function (v) {
    return { 名: v.title, 类型: v.type, 默认: v.defaultValue,
      样本: [v.defaultValue], 说明: v.description || '', 规则: v.updateRule || '' };
  };
  var 顶层 = (果.对象们 || []).filter(function (o) { return !o.parentId || !对象表[o.parentId] });
  var 组 = 顶层.map(function (o) {
    var 项 = (变量照组[o.id] || []).map(转项);
    (果.对象们 || []).filter(function (x) { return x.parentId === o.id }).forEach(function (c) {
      项.push({ 名: c.name, 子: (变量照组[c.id] || []).map(转项) });
    });
    return { 名: o.name, 来源: '酒馆变量系统', 把握: '有初始值',
      映射: !!o.dynamicKey, 说明: o.description || '', 规则: o.updateRule || '',
      来自条目: '', 项: 项 };
  });
  /* 没归到任何对象、直接挂在根上的变量 */
  var 光杆 = (果.变量们 || []).filter(function (v) { return !v.objectId || !对象表[v.objectId] });
  if (光杆.length) {
    组.unshift({ 名: '（最外层）', 来源: '酒馆变量系统', 把握: '有初始值', 映射: false,
      说明: '', 规则: '', 来自条目: '', 项: 光杆.map(转项) });
  }
  return 组;
}

/* 把提议变成 variables.json 那一套。**只造选中的那几组。**
   标准 MVU 认出来的那份（有 schemaCode）优先照搬 ——
   里面的 schema 和初始状态都是 ElecKoi 自己那套，最准。 */
function 变量提议转配置(提议, 选中的组名) {
  var 要 = 选中的组名 || [];
  var 原 = 提议.配置;
  if (原 && 原.objects && 原.objects.length) {
    var 留 = {};
    (原.objects || []).forEach(function (o) { if (要.indexOf(o.name) >= 0) 留[o.id] = true });
    /* **子对象跟着父走。** 只勾了「队伍状态」，它下面那六个队伍也得留下， */
    /* 不然树是断的（变量挂在一个没被留下的对象上）。 */
    var 变了 = true;
    while (变了) {
      变了 = false;
      (原.objects || []).forEach(function (o) {
        if (o.parentId && 留[o.parentId] && !留[o.id]) { 留[o.id] = true; 变了 = true }
      });
    }
    return {
      objects: (原.objects || []).filter(function (o) { return 留[o.id] }),
      variables: (原.variables || []).filter(function (v) { return !v.objectId || 留[v.objectId] }),
      schemaCode: 原.schemaCode || '',
      initialStateJson: 原.initialStateJson || '{}'
    };
  }
  /* 文本块那条路：一样造 objects + variables，schema 由引擎照变量表生成 */
  var 对象们 = [], 变量们 = [], i = 0, 序号 = 0;
  (提议.组 || []).forEach(function (g) {
    if (要.indexOf(g.名) < 0) return;
    var 组id = 'vo' + (++i);
    对象们.push({ id: 组id, name: g.名, parentId: '', enabled: true,
      description: g.说明 || (g.来自条目 ? ('从「' + g.来自条目 + '」的正文里认出来的') : '从开场白里认出来的'),
      updateRule: '', dynamicKey: !!g.映射, order: 对象们.length, treeViewOrder: 对象们.length,
      createdAt: '', updatedAt: '' });
    var 加一条 = function (名, 类型, 默认, 父id) {
      变量们.push({ id: 'v' + (++序号), title: 名, objectId: 父id || 组id, enabled: true,
        type: 类型, defaultValue: 默认,
        description: '从开场白的状态栏块里认出来的。原来是「' + g.名 + '」里的一个字段。',
        updateRule: '', readMode: 'required', order: 变量们.length, treeViewOrder: 变量们.length,
        writers: [], gates: [], conds: [],
        icon: 类型 === 'number' ? '🔢' : (类型 === 'boolean' ? '🔘' : '📝'),
        kind: 'detected', fromEntry: '', updateRuleManual: false });
    };
    g.项.forEach(function (x) {
      if (!x.子) { 加一条(x.名, x.类型, x.默认, 组id); return }
      var 子id = 'vo' + (++i);
      对象们.push({ id: 子id, name: x.名, parentId: 组id, enabled: true,
        description: '「' + g.名 + '」里带编号的那几条',
        updateRule: '', dynamicKey: false, order: 对象们.length, treeViewOrder: 对象们.length,
        createdAt: '', updatedAt: '' });
      x.子.forEach(function (y) { 加一条(y.名, y.类型, y.默认, 子id) });
    });
  });
  return { objects: 对象们, variables: 变量们, schemaCode: '', initialStateJson: '{}' };
}
/* ============================================================
   变量初始值 + zod schema
   ------------------------------------------------------------
   **这里修的是一个真 bug。** 工作室一直导出 `schema_code: ""`，
   而 ElecKoi 靠那段 zod 定义认变量。

   证据（ElecKoi 自己的数据库）：
     宝可梦-战斗MVU12.5 schema_code  145 字  → 变量生效 ✓
     潮汐灯塔          schema_code    0 字  → 变量不生效 ✗
     星尘物语          schema_code    0 字  → 变量不生效 ✗

   不生效的表现：AI 调 eleckoi_read_variables 拿回
     { "status": "not_found",
       "message": "存在当前变量配置中没有的路径…" }
   然后它就只能瞎猜数字 —— 那张卡上 AI 写「潮位 2.5」是碰巧蒙对了默认值。

   格式抄的是能用的那张卡：
     const Schema = z.object({"世界":z.object({"当前时间":z.string().prefault("未知")})})
   ------------------------------------------------------------
   **关键不变式：schema 里的默认值必须和 initial_state 一致。**
   两边各算一遍的话迟早对不上（一边改了另一边忘了），
   所以下面先算出唯一的初始值，schema 直接照着它生成。
   ============================================================ */

/* 唯一的「初始值长什么样」—— initialStateJson 和 schema 都用它 */
/* 一个变量的 defaultValue → 真的 JS 值。**按类型转。** */
function 一个变量的值(v) {
  var val = v.defaultValue;
  if (v.type === 'number') { var n = Number(val); return isNaN(n) ? 0 : n }
  if (v.type === 'boolean') return /^(true|1|是|yes)$/i.test(String(val));
  if (v.type === 'array') {
    try {
      var a = JSON.parse(val);
      return Array.isArray(a) ? a : [String(a)];
    } catch (e) {
      return String(val == null ? '' : val).split(/[,，]/).map(function (s) { return s.trim() }).filter(Boolean);
    }
  }
  return String(val == null ? '' : val);
}

function 变量初始值(VARS) {
  var init = {};
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    var val = v.defaultValue;
    if (v.type === 'number') { var n = Number(val); init[v.title] = isNaN(n) ? 0 : n; }
    else if (v.type === 'boolean') init[v.title] = /^(true|1|是|yes)$/i.test(String(val));
    else if (v.type === 'array') {
      try {
        var a = JSON.parse(val);
        init[v.title] = Array.isArray(a) ? a : [String(a)];
      } catch (e) {
        init[v.title] = String(val == null ? '' : val).split(/[,，]/)
          .map(function (s) { return s.trim(); }).filter(Boolean);
      }
    }
    else init[v.title] = String(val == null ? '' : val);
  });
  return init;
}

/* 一个值 → 一段 zod。用的是能跑通那几张卡的写法（prefault）。 */
function zod片段(v) {
  if (Array.isArray(v)) {
    /* 列表允许混合 JSON 元素（对象/数值/null/嵌套），不再逐项 String()。
       先按保守 replacer 序列化：非有限数、undefined/function/symbol/bigint 一律抛错；
       循环引用由 JSON.stringify 自身抛错。再把序列化结果作为 JSON 字符串字面量嵌入。 */
    var 安全JSON = JSON.stringify(v, function (k, x) {
      if (x === undefined) throw new TypeError('zod片段: 数组含 undefined，无法序列化');
      if (typeof x === 'number' && !isFinite(x)) throw new TypeError('zod片段: 数组含非有限数 ' + x);
      if (typeof x === 'function' || typeof x === 'symbol' || typeof x === 'bigint')
        throw new TypeError('zod片段: 数组含 ' + typeof x + '，无法序列化');
      return x;
    });
    return 'z.array(z.unknown()).prefault(JSON.parse(' + JSON.stringify(安全JSON) + '))';
  }
  if (typeof v === 'number' && isFinite(v)) return 'z.coerce.number().prefault(' + v + ')';
  if (typeof v === 'boolean') return 'z.boolean().prefault(' + (v ? 'true' : 'false') + ')';
  return 'z.string().prefault(' + JSON.stringify(String(v == null ? '' : v)) + ')';
}
/* ============================================================
   变量上下限 —— **唯一真源**（工作室这条路 与 galgame 编译链 共用这一份）
   ------------------------------------------------------------
   以前两边各写一份，而且工作室这份**根本没有上下限**：
     · 这里只照初始值的类型生成 z.coerce.number().prefault(N)
     · galgame 的 tools/编译.mjs 自己写了一份 .min/.max/.transform
   于是同一张卡走两条路行为不一样 —— 工作室导出的卡里，AI 写 12 就是 12，
   没有任何夹取。这就是「上限/夹取」一直只活在文档里的原因。

   四个字段挂在变量对象上（缺了 = 不锁死，老卡不改也能开、也能导出）：
     最小 / 最大 / 下限策略（不锁死·固定·里程碑解锁）/ 下限表达式
   ============================================================ */
function 变量限(v) {
  var o = v || {};
  var raw小 = o.最小 !== undefined ? o.最小 : o.min;
  var raw大 = o.最大 !== undefined ? o.最大 : o.max;
  var 最小 = (typeof raw小 === 'number' && isFinite(raw小)) ? raw小 : null;
  var 最大 = (typeof raw大 === 'number' && isFinite(raw大)) ? raw大 : null;
  var 策略 = o.下限策略 || (最小 == null ? '不锁死' : '固定');
  if (['不锁死', '固定', '里程碑解锁'].indexOf(策略) < 0) 策略 = '不锁死';
  return { 最小: 最小, 最大: 最大, 策略: 策略, 表达式: String(o.下限表达式 || '') };
}
/* 单个变量的 zod 后缀：.min(0).max(10) —— 不锁死且没最大就返回空串 */
function 变量schema后缀(v) {
  var L = 变量限(v);
  var s = '';
  if (L.策略 !== '不锁死' && L.最小 != null) s += '.min(' + L.最小 + ')';
  if (L.最大 != null) s += '.max(' + L.最大 + ')';
  return s;
}
/* 固定选项：变量自带「固定选项」时，补一段 refine 只允许取值落在其中
   没有 own 固定选项或 undefined → 不加后缀；选项本身不合法直接抛错，不静默放行 */
function 固定选项schema后缀(v, type) {
  if (!v || !Object.prototype.hasOwnProperty.call(v, '固定选项') || v.固定选项 === undefined) return '';
  var 选项 = v.固定选项;
  type = type || v.type || v.值类型;
  if (type !== 'string' && type !== 'number') throw new Error('固定选项的 type 只支持 string/number');
  if (!Array.isArray(选项) || 选项.length === 0) throw new Error('固定选项必须是非空数组');
  var 见过 = [];
  for (var i = 0; i < 选项.length; i++) {
    var x = 选项[i];
    if (typeof x !== type) throw new Error('固定选项的每一项都必须是 ' + type);
    if (type === 'number' && !isFinite(x)) throw new Error('固定选项中的 number 必须是有限数');
    if (type === 'string' && String(x).trim() === '') throw new Error('固定选项中的 string 不能为空');
    if (见过.indexOf(x) !== -1) throw new Error('固定选项不能重复');
    见过.push(x);
  }
  return '.refine(function(value){return ' + JSON.stringify(选项) + '.indexOf(value)!==-1;},{message:' + JSON.stringify('取值必须在固定选项中') + '})';
}
/* 这个变量要不要夹（有下限策略或有上限就要） */
function 变量要夹吗(v) {
  var L = 变量限(v);
  if (L.策略 === '固定' && L.最小 != null) return true;
  if (L.策略 === '里程碑解锁' && L.表达式) return true;
  return L.最大 != null;
}
/* 一句夹取（键可以是 o.名，也可以是 o["队伍1"]["HP"] 这种嵌套访问）
   下限三种口径与 galgame 编译链完全一致：
     固定       → 常数
     里程碑解锁 → 用「下限表达式」（例如 (o.flag_x === true ? 0 : 60)）
   上限缺省 100（同样是编译链的老口径，别改，改了行为就变） */
function 变量夹取句(键, v) {
  var L = 变量限(v);
  var 下限 = '';
  if (L.策略 === '里程碑解锁' && L.表达式) 下限 = L.表达式;
  else if (L.策略 === '固定' && L.最小 != null) 下限 = String(L.最小);
  var 低 = 下限 ? 'Math.max(Number(' + 键 + ') || 0, ' + 下限 + ')' : 'Number(' + 键 + ') || 0';
  var 上 = (L.最大 != null) ? L.最大 : 100;
  return '  ' + 键 + ' = Math.min(' + 低 + ', ' + 上 + ');';
}
/* galgame 编译链要的整段：变量定义按名夹取（扁平，编译链的变量本来就是扁平的） */
function 变量夹取段(变量们) {
  return (变量们 || []).filter(变量要夹吗).map(function (v) { return 变量夹取句('o[' + JSON.stringify(String(v.名)) + ']', v) });
}
/* 变量名在 zod 里当键写作什么（中文名要引号） */
function 变量符号(名) {
  var s = String(名 == null ? '' : 名);
  return /^[A-Za-z_$][\w$]*$/.test(s) || /^[\u4e00-\u9fa5\w]+$/.test(s) ? s : JSON.stringify(s);
}
/* 单个变量 → 一行 zod 字段（galgame 编译链与工作室共用）
   array 复用 zod片段(v.初值) 生成数组 schema；初值必须是真实数组，
   否则抛带变量名的错。固定选项先验证 metadata，再对初值做严格
   indexOf 检查（不转换），有选项时追加 refine。 */
function 单变量schema(键, v) {
  var 名 = v && v.名;
  var 类型 = v && v.值类型;
  var 初 = v && v.初值;
  var 固定后缀 = 固定选项schema后缀(v, 类型);
  if (固定后缀 && v.固定选项.indexOf(初) < 0)
    throw new Error('变量「' + String(名) + '」的初值不在固定选项中：' + JSON.stringify(初));
  if (类型 === 'array') {
    if (!Array.isArray(初))
      throw new Error('变量「' + String(名) + '」的初值必须是真实数组');
    return '  ' + 键 + ': ' + zod片段(初) + 固定后缀 + ',';
  }
  if (类型 === 'number') return '  ' + 键 + ': z.number()' + 变量schema后缀(v) + 固定后缀 + ',';
  if (类型 === 'boolean') return '  ' + 键 + ': z.boolean().default(' + (初 === true ? 'true' : 'false') + ')' + 固定后缀 + ',';
  return '  ' + 键 + ': z.string()' + 固定后缀 + ',';
}
/* 整段 schema —— **这段原来在 tools/编译.mjs 里**，现在搬过来当唯一真源，
   编译链那边只转发（别再写第二份）。 */
function 编变量schema(变量们, 上限夹取) {
  var 表 = (变量们 || []).map(function (v) { return Object.assign({}, v) });
  /* 老接口兼容：编译链把「里程碑解锁」放在单独的 上限夹取 数组里 */
  (上限夹取 || []).forEach(function (f) {
    var t = null;
    表.forEach(function (x) { if (x.名 === f.名) t = x });
    if (!t) return;
    t.下限策略 = '里程碑解锁';
    t.下限表达式 = f.下限表达式 || '';
    if (typeof f.最大 === 'number') t.最大 = f.最大;
  });
  var 字段 = 表.map(function (v) { return 单变量schema(变量符号(v.名), v) }).join('\n');
  var 句 = 变量夹取段(表);
  var 尾 = 句.length
    ? '.transform(function (s) {\n  var o = Object.assign({}, s);\n' + 句.join('\n') + '\n  return o;\n})'
    : '';
  /* 固定选项在 transform（夹取）之后复查：夹取可能把值推出固定选项，
     这里用 o[JSON.stringify(v.名)] 读回实际值，越界即 refine 失败。 */
  var 固定后验 = [];
  表.forEach(function (v) {
    if (!v || !Object.prototype.hasOwnProperty.call(v, '固定选项') || v.固定选项 === undefined) return;
    if (!固定选项schema后缀(v, v.值类型)) return;
    固定后验.push(JSON.stringify(v.固定选项) + '.indexOf(o[' + JSON.stringify(String(v.名)) + '])!==-1');
  });
  var 选项尾 = 固定后验.length
    ? '.refine(function (o) { return ' + 固定后验.join(' && ') + '; }, {message:' + JSON.stringify('计算后的变量值必须在固定选项中') + '})'
    : '';
  return 'z.looseObject({\n' + 字段 + '\n})' + 尾 + 选项尾;
}


/* 生成 schema —— 照着初始值来，两者不可能对不上。
   形状抄的是能跑通那张卡：
     const Schema = z.object({"世界":z.object({"当前时间":z.string().prefault("未知")})}) */
function 生成schema(VARS, init) {
  /* ============================================================
     **数字变量要带上上下限，并且真的夹一次。**
     ------------------------------------------------------------
     变量定义按「实际完整路径」查 —— 对象化的变量标题常重名
     （队伍1/HP、队伍2/HP），按裸标题取第一个会把夹取配到别的变量上。
     路径按变量树的同一套规则生成：根变量是 [标题]；对象内变量是
     对象路径（name||title||id 逐层经 parentId 拼）再接标题。
     缺父节点/父节点被禁用的对象按变量树的行为落到根；objectId 不存在
     的变量也落到根。父子成环明确 throw，相同完整路径重复也 throw。
     夹取句里的「o[...]」仍按原字符串路径写，不改。
     **只在变量真的设了上下限时才动**：没设的卡导出来和以前一字不差。
     ============================================================ */
  var 定表 = Object.create(null);
  var 变量路 = 变量路解析器(VARS);
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    var 路 = 变量路(v);
    var 键 = JSON.stringify(路);
    if (定表[键] !== undefined) throw new Error('变量完整路径重复：' + 键);
    定表[键] = v;
  });
  var 夹句 = [];
  var 固定后验 = [];
  function 造(值表, 前缀, parts) {
    var 段 = Object.keys(值表).map(function (k) {
      var v = 值表[k];
      var 路 = 前缀 + '[' + JSON.stringify(k) + ']';
      var 子 = parts.concat(k);
      if (v && typeof v === 'object' && !Array.isArray(v)) return JSON.stringify(k) + ':' + 造(v, 路, 子);
      var 定 = 定表[JSON.stringify(子)];
      var 值 = zod片段(v);
      if (定 && typeof v === 'number' && isFinite(v) && 变量要夹吗(定)) {
        var 后 = 变量schema后缀(定);
        if (后) 值 = 'z.coerce.number()' + 后 + '.prefault(' + v + ')';
        夹句.push(变量夹取句('o' + 路, 定));
      }
      var 固定后缀 = 固定选项schema后缀(定, typeof v);
      if (固定后缀) {
        if (定.固定选项.indexOf(v) < 0) throw new Error('变量默认值不在固定选项中：' + JSON.stringify(子));
        值 += 固定后缀;
        固定后验.push(JSON.stringify(定.固定选项) + '.indexOf(o' + 路 + ')!==-1');
      }
      return JSON.stringify(k) + ':' + 值;
    });
    return 'z.object({' + 段.join(',') + '})';
  }
  var 体 = 造(init, '', []);
  var 尾 = 夹句.length
    ? '.transform(function (s) {\n  var o = Object.assign({}, s);\n' + 夹句.join('\n') + '\n  return o;\n})'
    : '';
  var 选项尾 = 固定后验.length
    ? '.refine(function(o){return ' + 固定后验.join('&&') + ';},{message:"计算后的变量值必须在固定选项中"})'
    : '';
  return 'const Schema = ' + 体 + 尾 + 选项尾;
}

/* 把变量按「对象」嵌套成树 —— 界面上的 objectId / parentId 要变成真的层级 */
function 变量树(VARS, init) {
  /* ============================================================
     **值按「变量自己」算，不看那个平铺的 init。**
     ------------------------------------------------------------
     `变量初始值()` 出来的是 `{标题: 值}` —— **平铺的，没有层级**。
     而这里的变量是带对象的：

       队伍状态 / 队伍1 / HP
       队伍状态 / 队伍2 / HP        ← 同名

     两个都叫 HP、都在 队伍状态 下面。按标题查 init 的话，
     **后一个把前一个盖掉**，于是队伍1..6 的 HP 变成同一个数。
     （实测：认出来的宝可梦盒子 盒子1~4 全变成了暴烈龙那个值。）

     所以这里改成**每个变量算自己的值** —— 同名不同组互不影响。
     ============================================================ */
  var 对象表 = {};
  (VARS.objects || []).forEach(function (o) { if (o.enabled !== false) 对象表[o.id] = o });
  /* **根一开始是空的。** init 的键是按标题排的平铺值 ——
     直接铺进根的话，带对象的变量会在根和对象里各出现一次（真踩过：
     第一次跑出来 schema 里「当前时间」既在顶层又在"世界"里）。
     这里只挑"没有归到任何对象"的那些进根。 */
  var 根 = {};
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    if (v.objectId && 对象表[v.objectId]) return;
    根[v.title] = 一个变量的值(v);
  });

  /* 先建对象的骨架（对象自己也可能嵌套 —— parentId） */
  var 对象值 = {};
  Object.keys(对象表).forEach(function (id) {
    var o = 对象表[id];
    if (!对象值[id]) 对象值[id] = {};
  });
  var 顶层对象 = [];
  Object.keys(对象表).forEach(function (id) {
    var o = 对象表[id];
    /* 对象名两种写法都认：变量页建的对象用 title，支线库自动建的也是 title；
       只读 name 会把它挂到 "undefined" 底下（导出 initial_state 里真出现过这个键）。 */
    var 对象名 = String(o.name || o.title || o.id || '');
    if (o.parentId && 对象值[o.parentId]) 对象值[o.parentId][对象名] = 对象值[id];
    else 顶层对象.push(id);
  });
  /* 变量填进去 */
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    var val = 一个变量的值(v);
    if (v.objectId && 对象值[v.objectId]) 对象值[v.objectId][v.title] = val;
    else 根[v.title] = val;
  });
  /* 顶层对象并入根 */
  顶层对象.forEach(function (id) { var o = 对象表[id]; 根[String(o.name || o.title || o.id || '')] = 对象值[id] });
  return 根;
}

/* 变量投影（原 variables.js projectVariables）—— 导出要用 */
function projectVariablesCore(VARS, cardName) {
  /* 旧工程可只有根变量，无分组；只有分组时也可省略变量列表。 */
  var objects = VARS.objects === undefined ? [] : VARS.objects;
  var variables = VARS.variables === undefined ? [] : VARS.variables;
  if (!Array.isArray(objects) || !Array.isArray(variables)) {
    throw new TypeError('变量表的 objects 和 variables 字段必须是数组');
  }
  /* **先算初始值，schema 照着它生成。**
     以前这里是 `schemaCode: VARS.schemaCode || ''` —— 而 VARS.schemaCode
     永远是空的（界面上没有地方填），所以导出的一直是空 schema，
     ElecKoi 认不出任何变量路径。 */
  var init = 变量初始值(VARS);
  var 取变量路 = 变量路解析器(VARS);
  var out = {
    name: VARS.name || ((cardName || '') + ' 的状态'),
    /* 作者自己写了就用他的（高级用法），否则自动生成 */
    schemaCode: String(VARS.schemaCode || '').trim() || 生成schema(VARS, 变量树(VARS, init)),
    initialStateJson: '{}',
    objects: objects.map(function (o, i) {
      return {
        id: o.id, name: String(o.name || o.title || ''), parentId: o.parentId || '', enabled: o.enabled !== false,
        description: o.description || '', updateRule: o.updateRule || '',
        dynamicKey: !!o.dynamicKey, order: i, treeViewOrder: i,
        createdAt: '', updatedAt: ''
      };
    }),
    variables: variables.map(function (v, i) {
      return {
        id: v.id, title: v.title, objectId: v.objectId || '', enabled: v.enabled !== false,
        type: v.type || '', defaultValue: String(v.defaultValue == null ? '' : v.defaultValue),
        description: v.description || '', updateRule: effectiveRule(v, undefined, 取变量路),
        readMode: v.readMode || 'required', order: i, treeViewOrder: i,
        /* 上下限：有才写（兼容中英 最小/最大 与 min/max；undefined 会被 JSON.stringify 丢掉，老卡导出来一字不差） */
        最小: (typeof v.最小 === 'number' && isFinite(v.最小)) ? v.最小 : ((typeof v.min === 'number' && isFinite(v.min)) ? v.min : undefined),
        最大: (typeof v.最大 === 'number' && isFinite(v.最大)) ? v.最大 : ((typeof v.max === 'number' && isFinite(v.max)) ? v.max : undefined),
        下限策略: v.下限策略 || undefined,
        下限表达式: v.下限表达式 || undefined,
        固定选项: Array.isArray(v.固定选项) ? v.固定选项.slice() : undefined,
        createdAt: '', updatedAt: ''
      };
    }),
    expandedObjectIds: Object.keys(VARS.expanded || {}).filter(function (k) { return VARS.expanded[k]; }),
    activeVersionId: '',
    versions: []
  };
  /* **初始值只算一次**（上面已经算过），schema 和它同源 ——
     两边各算一遍的话迟早对不上。 */
  out.initialStateJson = JSON.stringify(变量树(VARS, init), null, 2);
  return out;
}

/* ---------------- 页面 ---------------- */


/* 从选项表里取显示名（原 eleckoi.js）—— 投影要用，所以搬进来了 */
function eleLabel(list, value) {
  for (var i = 0; i < list.length; i++) if (list[i].value === value) return list[i].label;
  return '—';
}


/* ElecKoi 界面上的取值表（原 eleckoi.js）—— 是数据不是界面，所以也在引擎里 */
var ELE_TRIGGER_OPTIONS = [
  { value: 'agent_tool', label: 'Agent 读取' },
  { value: 'always', label: '提示词常驻' }
];

var ELE_READ_OPTIONS = [
  { value: 'required', label: '必读' },
  { value: 'normal', label: '选读' }
];

var ELE_POSITIONS = [
  { value: 'instructions', label: '系统指令' },
  { value: 'insert_point_1', label: '设定插入点 1' },
  { value: 'insert_point_2', label: '设定插入点 2' },
  { value: 'insert_point_3', label: '设定插入点 3' },
  { value: 'insert_point_4', label: '设定插入点 4' },
  { value: 'insert_point_5', label: '设定插入点 5' }
];


/* ---------- 更新规则（原 variables.js）----------
   标题查找改成传进来的函数 —— 引擎里没有 byShort 那种界面全局。 */
var VAR_OP_LABELS = { set: '设为', add: '加上', sub: '减去' };

/* ============================================================
   **「谁改它」里那些空行不算数。**
   ------------------------------------------------------------
   用户：「谁改它，它卡谁，点加一条⋯⋯」

   点一下「＋ 加一条」就会压进一行 { short:'', op:'set', value:'', when:'' }。
   那行**什么都没填**，但原来的代码把它当真的：

     · genUpdateRule 照样渲染 → 进卡的更新规则变成「「」让 铜币 设为」
       （一个空条目名 + 一个空值，AI 读了只会莫名其妙）
     · genRuleFromConds 看到 writers 非空就让路 → 作者自己写的那段
       「【什么时候改它】⋯」**被完全顶掉**

   实测：铜币那个变量本来是作者手写的规则，卡里存的却是「「」让 铜币 设为」。

   空行的判据：条目没选、值没写、什么时候没写 —— 三个都空才算空。
   （只把 op 从「设为」改成「加上」不算填过。）
   ============================================================ */
function 写过没(w) {
  return !!w && (String(w.short || '').trim() !== '' ||
    String(w.value == null ? '' : w.value).trim() !== '' ||
    String(w.when || '').trim() !== '');
}
function 真的writers(v) {
  return ((v && v.writers) || []).filter(写过没);
}

function genUpdateRule(v, titleOf) {
  if (!v) return '';
  var 行 = 真的writers(v);
  if (!行.length) return v.updateRule || '';
  return 行.map(function (w) {
    var t = titleOf ? (titleOf(w.short) || w.short) : w.short;
    return (w.when ? w.when + '：' : '') + '「' + t + '」让 ' + v.title + ' ' +
      (VAR_OP_LABELS[w.op] || w.op) + (w.op === 'set' ? '' : ' ') + w.value;
  }).join(String.fromCharCode(10));
}

/* ============================================================
   条件方框 → 更新规则（可视化模式用的那套）
   ------------------------------------------------------------
   **放这里，不是放 vars-simple.js。** 因为导出（projectVariablesCore）
   和界面必须用**同一份**代码 —— 分开写迟早对不上。
   （上面那句注释本来就写着「导出和插件用的是同一份」，同一回事。）

   ============================================================
   **这个函数是在补一个真 bug。**

   可视化模式的「条件方框」把条件存在 v.conds 里，界面上按它
   实时生成一段规则文字显示出来 —— 但那只是**显示**。
   导出走的是 effectiveRule()，它只看 writers（详细模式那套旧机制），
   v.conds 它压根不看。

   结果：作者在条件方框里写的「什么时候改、怎么改」，
        界面上显示得好好的，**一个都没进卡**。
   （实测：11 个变量里有 7 个的 update_rule 是空的。）
   ============================================================ */
var VC_OPS = {
  delta: { label: '加/减', 词: function (v) {
    var n = String(v).replace(/^\+/, '');
    return n.charAt(0) === '-' ? '减少 ' + n.slice(1) : '增加 ' + n;
  } },
  set:   { label: '设为',    词: function (v) { return '改成 ' + v } },
  push:  { label: '加进列表', 词: function (v) { return '加进列表：' + v } },
  del:   { label: '从列表去掉', 词: function (v) { return '从列表里去掉：' + v } }
};

function 值形状说明(v) {
  if (v.type === 'number') {
    var 有加 = (v.conds || []).some(function (c) { return c.op === 'delta' });
    if (有加) return '是整数。加/减用 delta，**不要自己算完再 replace**（自己算容易和当前值差一轮）';
    return '是数字。要改就 replace 成一个新数字';
  }
  if (v.type === 'boolean') return '只能是 true 或 false，不要写成「是 / 否 / 有 / 没有」这些字';
  if (v.type === 'array') return '是数组。加一项用 insert /' + (v.title || '变量名') + '/-，不要整个 replace';
  return '是一段文字。改的时候用 replace 整段换掉';
}

/* 没有条件方框的时候给一句最朴素的 —— 总比空着好。
   update_rule 空着的话，AI 完全不知道什么时候该动这个变量。 */
/* **引擎里没有 NL 那种外面定义的常量。**
   我第一版从 vars-simple.js 抄过来时把 `+ NL +` 一起抄了 ——
   界面里没事（那边有定义），但引擎在空沙箱里跑就炸
   「NL is not defined」。引擎必须是自足的，换行直接写 '\n'。 */
/* 变量完整路径解析器：schema 与自动规则共用同一套对象树规则。 */
function 变量路解析器(VARS) {
  var 对象表 = Object.create(null);
  (VARS && VARS.objects || []).forEach(function (o) { if (o.enabled !== false) 对象表[o.id] = o });
  var 路缓存 = Object.create(null);
  function 对象路(id, 栈) {
    if (路缓存[id]) return 路缓存[id];
    栈 = 栈 || [];
    if (栈.indexOf(id) >= 0) throw new Error('变量对象父子关系成环：' + 栈.concat(id).join(' → '));
    var o = 对象表[id];
    var 名 = String(o.name || o.title || o.id || '');
    var 路 = (o.parentId && 对象表[o.parentId])
      ? 对象路(o.parentId, 栈.concat(id)).concat(名)
      : [名];
    路缓存[id] = 路;
    return 路;
  }
  return function (v) {
    return (v && v.objectId && 对象表[v.objectId])
      ? 对象路(v.objectId, []).concat(v.title)
      : [v && v.title];
  };
}

function 指针转义(段) {
  return String(段).replace(/~/g, '~0').replace(/\//g, '~1');
}

function 变量指针(路) {
  return '/' + (路 || []).map(指针转义).join('/');
}

function genRuleFromConds(v, 变量路) {
  if (!v) return '';
  function 当前指针() {
    return typeof 变量路 === 'function'
      ? 变量指针(变量路(v))
      : '/' + 指针转义(v.title || '变量名');
  }
  var cs = (v.conds || []).filter(function (c) { return String(c.when || '').trim() });
  if (!cs.length) {
    /* 旧的 writers 机制会自己生成，别抢它的活 ——
       但**只在它真的写了东西的时候**。全是空行的话，
       这里该继续往下走，去兜作者手写的 updateRule（见 真的writers）。 */
    if (真的writers(v).length) return '';
    return '【什么时候改它】' + '\n' +
      ' · 剧情里发生了会改变「' + (v.title || '它') + '」的事时' + '\n' +
      '【怎么改】' + '\n' +
      ' · 先 eleckoi_read_variables 看现在的值，再用 eleckoi_apply_variable_patch 改' + '\n' +
      ' · path 写 ' + 当前指针();
  }
  var 行2 = ['【什么时候改它】'];
  cs.forEach(function (c) {
    var op = VC_OPS[c.op] || VC_OPS.set;
    var 值 = String(c.value == null ? '' : c.value).trim();
    if (值) 行2.push(' · 当「' + String(c.when).trim() + '」时 → ' + op.词(值));
    else 行2.push(' · 当「' + String(c.when).trim() + '」时 → ' + op.label + '（具体多少你自己判断）');
  });
  /* 末尾那句「先读后改」是专门拦最典型的那个错：
     模型不是「不知道要改」，是「忘了先看一眼现在是多少」，于是凭记忆算，差一轮。 */
  行2.push('【怎么改】');
  行2.push(' · 用 eleckoi_apply_variable_patch，path 写 ' + 当前指针());
  行2.push(' · ' + 值形状说明(v));
  行2.push(' · **先读后改** —— 动手前先 eleckoi_read_variables 确认现在的值，别凭记忆算');
  return 行2.join('\n');
}

function effectiveRule(v, titleOf, 变量路) {
  /* **三条路，顺序不能反。**
     ① 作者手写的 → 用他的（那是他斟酌过的字）
     ② 条件方框 → 按方框生成（可视化模式）
     ③ 都没有 → 旧的 writers 机制（详细模式那套）

     **②里那句 `if (g)` 是关键。** 界面（变量卡）显示的是
     genRuleFromConds 的结果，导出走的是这里 —— 两边的答案必须一样，
     不然会出现「界面上有规则、导出是空的」。
     有 writers 的老变量，genRuleFromConds 会返回空串把活让给 ③。 */
  if (!v) return '';
  if (v.updateRuleManual) return v.updateRule || '';
  var g = genRuleFromConds(v, 变量路);
  if (g) return g;
  return genUpdateRule(v, titleOf);
}


/* ============================================================
   **隐私分级注入（Q38 · 2026-10-30）**
   ------------------------------------------------------------
   用户：「AI 可能让路人说出『你身上只有 3 枚灵石』。」

   这不是 AI 乱说 —— 是我们**没告诉它什么话不该由谁说**。
   注入里一直没有「可见性」这一层，于是玩家身上的一切在 AI 眼里
   都是茶馆里可以随口聊的闲话。

   ------------------------------------------------------------
   **不是藏起来不给 AI。**
   私密档**照旧进注入**（AI 必须知道你有多少钱，不然买卖、记账、
   还价、剧情全错），只是给这些字加一句「谁能说」。
   把私密档从注入里删掉 = AI 自己也忘了 → 比让它说漏更糟。

   ------------------------------------------------------------
   **档位挂在 `义.术语` 上**（扩展键，见 `自由包.js` 的 扩展键们）：
     义.术语['可见性.钱']   = '公开' | '可能' | '绝对私密'
     义.术语['可见性.道具'] / ['可见性.身份'] / ['可见性.关系']
   为什么不用新顶层键：`自由包.编译` 会把不认得的**顶层**键报黄
   （「保留了但不一定生效」），而 `术语` 是认得的扩展键，
   它的子键没有任何校验 —— 和 `义.术语['迁移.N']` 是同一个挂法。

   **没标 = 公开。** 老卡一个键都没有 → 四类全公开 → 整段一个字不出。
   写错的档词也按公开处理（不许因为没标 / 写错就把数据当私密），
   另外由 `隐私校验` 报一条黄，让作者知道那一条没生效。

   ------------------------------------------------------------
   **数字只对公开档说。**
   公开档：可以带数字（悬赏榜、账房公开的余额）。
   可能档：只给名字 + 「大概有些」。
   私密档：只给名字，数一个字都不写 —— AI 要精确值时去
   `eleckoi_read_variables` 读（那才是它该用的路）。
   所以「私密档不出现具体数字」说的是**这段字里不报数**，
   不是「AI 拿不到」：钱还在变量里，一分没少。
   ============================================================ */
var 隐私类们 = ['钱', '道具', '身份', '关系'];
var 隐私档们 = ['公开', '可能', '绝对私密'];
/* 查验类剧情：只有这三路能把私密档摆到明面上。
   写在这里是为了让门禁和规句读同一份 —— 规句里手抄一遍，改的时候必然漏一处。 */
var 隐私查验词 = ['搜身', '账房', '掌柜'];
var 隐私规句 = '上面标「私密」的，你自己心里有数就行：无关角色不许说出，也不许替他们推断' +
  '（「瞧他那样，怕不是连饭钱都掏不出」这种猜也不行）。' +
  '只有当事人自己开口，或者' + 隐私查验词.join(' / ') + '这类查验剧情，' +
  '才能把它摆到明面上 —— 摆出来之后，就按公开那一档演。';

/** 档词 → 三档之一；认不出返回 null（调用方按公开兜，别在这里猜） */
function 隐私档词(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  if (s === '公开' || s === '公' || s === 'public' || s === 'open' || s === '谁都知道') return '公开';
  if (s === '可能' || s === '半公开' || s === 'maybe' || s === 'likely' || s === '坊间') return '可能';
  if (s === '绝对私密' || s === '私密' || s === '私' || s === 'private' || s === 'secret' || s === '隐秘') return '绝对私密';
  return null;
}

/** 世界定义 → 四类的档。缺 / 写错一律公开 */
function 隐私档位(义) {
  var t = (义 && typeof 义 === 'object' && 义.术语 && typeof 义.术语 === 'object') ? 义.术语 : {};
  var 出 = {};
  隐私类们.forEach(function (k) {
    出[k] = 隐私档词(t['可见性.' + k]) || '公开';
  });
  return 出;
}

/** 档位表自己的毛病（写错的档词 / 不认识的类名）—— 给界面和门禁用 */
function 隐私校验(义) {
  var 出 = [];
  var t = (义 && typeof 义 === 'object' && 义.术语 && typeof 义.术语 === 'object') ? 义.术语 : {};
  Object.keys(t).forEach(function (k) {
    if (k.indexOf('可见性.') !== 0) return;
    var 类 = k.slice('可见性.'.length);
    if (隐私类们.indexOf(类) < 0) {
      出.push({ 级别: '黄', 键: k,
        话: '可见性只认「钱 / 道具 / 身份 / 关系」四类，「' + 类 + '」写了不生效' });
      return;
    }
    var 原 = String(t[k] == null ? '' : t[k]).trim();
    if (!原) return;
    if (隐私档词(原) === null) {
      出.push({ 级别: '黄', 键: k,
        话: '「' + 原 + '」不是三档里的一档（公开 / 可能 / 绝对私密）—— 按公开处理了' });
    }
  });
  return 出;
}

function 隐私文(x) { return x == null ? '' : String(x).trim() }
function 隐私数(x) { var n = Number(x); return isFinite(n) ? n : null }

/** 钱 → 一句。公开带数；可能只给「大概」；私密只给名字 */
function 隐私钱(v, 态) {
  if (v == null || v === '') return '';
  var o = (v && typeof v === 'object') ? v : { 数: v };
  var 名 = 隐私文(o.名) || '钱';
  if (态 === '公开') {
    var n = 隐私数(o.数);
    if (n !== null) return 名 + ' ' + n + (隐私文(o.单位) ? ' ' + 隐私文(o.单位) : '');
    return 名 + (隐私文(o.档) ? ' ' + 隐私文(o.档) : ' 有一些');
  }
  if (态 === '可能') return 名 + ' 大概有些';
  return 名 + '（多少在变量里，别在人前报数）';
}

/** 道具 → 一句。只有公开档带件数 */
function 隐私道具(v, 态) {
  var 列 = Array.isArray(v) ? v : ((v == null || v === '') ? [] : [v]);
  var 名们 = 列.map(function (x) {
    if (x && typeof x === 'object') {
      var 名 = 隐私文(x.名);
      var n = 隐私数(x.数);
      return 名 + (态 === '公开' && n !== null && n > 1 ? '×' + n : '');
    }
    return 隐私文(x);
  }).filter(Boolean);
  return 名们.join('、');
}

function 隐私身份(v) {
  var 列 = Array.isArray(v) ? v : ((v == null || v === '') ? [] : [v]);
  return 列.map(function (x) { return 隐私文(x) }).filter(Boolean).join('、');
}

/** 关系：认 `{名: 档}` 表、数组、一句话三种写法 */
function 隐私关系(v) {
  if (!v) return '';
  if (typeof v === 'string') return 隐私文(v);
  if (Array.isArray(v)) return v.map(function (x) { return 隐私文(x) }).filter(Boolean).join(' · ');
  return Object.keys(v).map(function (k) {
    var x = 隐私文(v[k]);
    return k + (x ? ' ' + x : '');
  }).filter(Boolean).join(' · ');
}

/**
 * 分组：四类各按自己的档落到 公开 / 可能 / 私密 三组。
 * @param 义   世界定义（读 `义.术语['可见性.X']`；没有就全公开）
 * @param 快照 当前状态 `{ 钱, 道具, 身份, 关系 }` —— 缺哪类就不出哪类
 * @param 选项 `{ 已查验: ['钱'] | 'all' | {钱:true} }` —— 查验过的私密档转公开
 */
function 隐私分组(义, 快照, 选项) {
  var 档 = 隐私档位(义);
  var 快 = (快照 && typeof 快照 === 'object') ? 快照 : {};
  var 选 = (选项 && typeof 选项 === 'object') ? 选项 : {};
  var 查 = {};
  var 已 = 选.已查验;
  if (已 === 'all' || 已 === '全部') 隐私类们.forEach(function (k) { 查[k] = 1 });
  else if (Array.isArray(已)) 已.forEach(function (k) { 查[k] = 1 });
  else if (已 && typeof 已 === 'object') Object.keys(已).forEach(function (k) { if (已[k]) 查[k] = 1 });

  var 组 = { 公开: [], 可能: [], 私密: [] };
  隐私类们.forEach(function (类) {
    var 值 = 快[类];
    var 原档 = 档[类];
    /* 查验过的私密档按公开演 —— 但**内容也换成公开那份**（带数字）。
       只把名字挪到公开组、正文还是「多少在变量」，等于查验了个寂寞。 */
    var 态 = 原档;
    if (原档 === '绝对私密' && 查[类]) 态 = '公开';
    var 文 = 类 === '钱' ? 隐私钱(值, 态)
      : 类 === '道具' ? 隐私道具(值, 态)
        : 类 === '身份' ? 隐私身份(值)
          : 隐私关系(值);
    if (!文) return;
    var 块 = 类 + ' ' + 文 + (原档 === '绝对私密' && 查[类] ? '（已查验）' : '');
    if (态 === '可能') 组.可能.push(块);
    else if (态 === '绝对私密') 组.私密.push(块);
    else 组.公开.push(块);
  });
  return 组;
}

/**
 * 注入正文：三组 + 一句规矩。全公开时返回空串（老卡一个字节不变）。
 * 空组整行不出 —— 空行也是 token，AI 还会把它当段落分隔。
 * 返回值是纯文本，要进 EJS 的话调用方自己转义 `<%` / `%>`。
 */
function 隐私注入(义, 快照, 选项) {
  var 组 = 隐私分组(义, 快照, 选项);
  /* 一件需要护着的事都没有 → 一个字都不说。
     老卡（没有 `可见性.*` 任何一个键）走的就是这一条。 */
  if (!组.可能.length && !组.私密.length) return '';
  var 出 = [];
  if (组.公开.length) 出.push('【见·公开】' + 组.公开.join(' · '));
  if (组.可能.length) 出.push('【见·可能】' + 组.可能.join(' · '));
  if (组.私密.length) 出.push('【见·私密】' + 组.私密.join(' · '));
  /* 规句只在**真的有私密档**时出 —— 没私密的东西却念一遍规矩，是噪音。 */
  if (组.私密.length) 出.push('【见·规】' + 隐私规句);
  return 出.join('\n');
}


/* 关键词诊断（原 app.js）—— 搬进引擎，好让审卡脚本和界面用同一份。
   `allEntries` 只是为了查「这个词是不是别的条目在用」。 */
/* 标题和别名可能写着同一个词 —— 去重，别在关键词列表里出现两遍。
   （诊断那边留着原始列表，因为它要能报出「重复了，写一次就够」。） */
function dedupWords(list) {
  var out = [], seen = {};
  (list || []).forEach(function (w) {
    w = String(w == null ? '' : w).trim();
    if (!w || seen[w]) return;
    seen[w] = true; out.push(w);
  });
  return out;
}

function keywordsOf(e) {
  var list = [{ word: e.title, from: 'title' }];
  (e.aliases || []).forEach(function (a) { if (a) list.push({ word: a, from: 'alias' }); });
  return list;
}

function aliasesOf(e) { return (e && e.aliases) || [] }

function keywordIssuesCore(e, allEntries) {
  var ks = keywordsOf(e);
  var issues = [], seen = {};
  ks.forEach(function (k) {
    if (!k.word) return;
    if (seen[k.word]) issues.push({ level: 'bad', word: k.word, msg: '重复了，写一次就够' });
    seen[k.word] = true;
    if (k.word.length <= 1) issues.push({ level: 'warn', word: k.word, msg: '只有 1 个字，几乎处处会命中' });
  });
  /* ============================================================
     **太宽的词 —— 「那次」这种别名会误伤一大片。**
     ------------------------------------------------------------
     关键词是靠 `<b>纯子串</b>` 命中的（`literalHit` 里就是
     `text.indexOf(word) >= 0`）。所以**词越短、越常见，命中得越离谱**：
     「那次」这种词，玩家随口一句就中，这条设定每轮都往外冒，
     把真正该出场的东西挤掉 —— 而作者看不出来，因为界面上一切正常。

     两种「宽」，判据不一样，所以分两级：

       **① 它本身就是个虚词**（那次 / 这个 / 什么 / 自己 …）
          跟这条设定毫无关系，纯粹是碰巧命中。→ warn（基本一定错）

       **② 它在卡里到处出现** —— 别的条目的正文里也写着它。
          玩家提那些条目的时候，这条也会被带出来。→ tip（让作者自己判）
          比如一个庞大的家族设定，好多条目都提它 —— 那是**故意的**。

     **词表永远不全**（中文虚词列不完），所以②那半**靠数据算**，不靠表。
     两条并存：表管「一眼就错」，数据管「这段内容里它太泛」。
     ============================================================ */
  var 虚词 = ('那次 这次 那次 那个 这个 那些 这些 那种 这种 什么 怎么 为什么 因为 所以 但是 然后 ' +
    '时候 东西 事情 地方 一个 两个 自己 我们 他们 她们 你们 它们 大家 别的 其他 之类 ' +
    '已经 还是 就是 可能 应该 如果 只要 虽然 可是 而且 并且 或者 不过 其实 由于 为了 ' +
    '通过 关于 对于 于是 因此 而且 一边 之后 之前 现在 当时 那里 这里 一样 一直 ' +
    '有点 有点 有些 很多 不少 全部 所有 任何 某个 每个 各种').split(/\s+/);
  var 虚词表 = {};
  虚词.forEach(function (w) { if (w) 虚词表[w] = true });
  ks.forEach(function (k) {
    if (!k.word || k.word.length > 3) return;
    if (虚词表[k.word]) {
      issues.push({ level: 'warn', word: k.word, msg:
        '是个常见虚词 —— 玩家随口一句就会命中它，这条设定会<b>每轮都往外冒</b>。' +
        '换个它独有的叫法（比如它在故事里的称呼）' });
      return;
    }
    /* ② 数据那半：**别的条目里有多少条正文写着它** */
    var MINE2 = allEntries || [e];
    /* **不要在太小的卡上做统计 —— 但这一点靠下面那句门槛就够。**
       （「另外 5 条都写着它」至少要 6 条卡才够得着。）
       原来这里还有一句 `if (MINE2.length < 4) return` ——
       **它是死的**：3 条的卡最多也只有 2 个「别人」，够不到 5。
       死代码比没写更坏：它会让人以为门槛在这里，改的时候改错地方。 */
    var 别人提到 = 0;
    MINE2.forEach(function (o) {
      if (!o || o.short === e.short) return;
      var 文 = String(o.digest || '') + ' ' + String(o.body || '');
      if (文.indexOf(k.word) >= 0) 别人提到++;
    });
    var 比例 = 别人提到 / Math.max(1, MINE2.length - 1);
    if (别人提到 >= 5 && 比例 >= 0.5) {
      issues.push({ level: 'tip', word: k.word, msg:
        '这条词在卡里很泛 —— <b>另外 ' + 别人提到 + ' 条</b>的正文里也写着它。' +
        '玩家提那些条目的时也会把这条带出来。' +
        '（如果本来就是个大概念、你确实想这样，忽略即可）' });
    }
  });
  /* 同一条目里「短词是长词的一部分」**不是问题** ——
     「苍梧城」+「苍梧」都写进去正是想要的效果（玩家说哪个都能中）。
     以前这里会报 14 条，全是噪音。真正要查的是**跨条目**的冲突，见下面。 */
  var MINE = allEntries || [e];
  ks.forEach(function (a) {
    if (!a.word) return;
    MINE.forEach(function (other) {
      if (!other || other.short === e.short) return;
      var theirs = [other.title].concat(other.aliases || []);
      theirs.forEach(function (w) {
        if (!w || w === a.word) return;
        /* 我说的词，是别人名字的一部分 → 玩家提别人时我也会被带出来 */
        if (w.length > a.word.length && w.indexOf(a.word) === 0) {
          if (!seen['x' + a.word]) {
            seen['x' + a.word] = true;
            issues.push({ level: 'warn', word: a.word, msg:
              '是「' + other.title + '」的开头 —— 玩家提「' + w + '」时，这条<b>也会</b>一起被触发' });
          }
        }
      });
    });
  });
  /* 反方向的问题：标题比玩家可能会说的**长**。
     「旧地图」写得好好的，玩家一句「地图」就漏了 —— 差一个字整条不触发。
     规则：标题开头是常见修饰词，去掉它还剩 ≥2 字，而那个短词又不在关键词里。 */
  var tw = String(e.title || '');
  var MODS = '旧新大小老古真假第原副半全前后内外上下';
  if (tw.length >= 3 && MODS.indexOf(tw.charAt(0)) >= 0) {
    var shorter = tw.slice(1);
    if (shorter.length >= 2 && !ks.some(function (k) { return k.word === shorter; })) {
      issues.push({ level: 'tip', word: shorter, suggest: shorter, msg:
        '标题是「' + tw + '」—— 玩家多半只会说「' + shorter + '」，那样<b>不会命中</b>' });
    }
  }
  /* ── 模糊/过长的说法 ──────────────────────────────
     两条都是同一个病：作者写的名字和玩家嘴里说的对不上。
     ① 一个别名都没有 —— 玩家只要换个说法就整条漏掉
     ② 标题太长 ——「星尘剑的手感」六个字，没人会完整说出来 */
  var has = {};
  ks.forEach(function (k) { if (k.word) has[k.word] = true; });

  if (aliasesOf(e).length === 0) {
    issues.push({ level: 'warn', word: e.title, msg:
      '这条<b>一个别名都没有</b> —— 玩家只要不叫得和你一模一样，它就永远不触发' });
  }

  if (tw.length >= 5) {
    /* 按「的 / 之 / · / 、」拆开，挑出能单独当关键词的片段 */
    var parts = tw.split(/[的之·・、／\/|]/).filter(function (x) { return x.length >= 2 && x !== tw });
    var mine = (allEntries || [e]).filter(function (x) { return x && x.short !== e.short });
    var ok = [], clash = [];
    parts.forEach(function (p) {
      if (has[p]) return;
      var other = mine.filter(function (x) {
        return x.title === p || (x.aliases || []).indexOf(p) >= 0;
      })[0];
      if (other) clash.push({ w: p, who: other.title }); else ok.push({ w: p, who: '' });
    });
    if (ok.length) {
      issues.push({ level: 'tip', word: ok[0].w, suggest: ok[0].w, msg:
        '标题有 ' + tw.length + ' 个字，玩家几乎不会完整说出来 —— 要不要把「' + ok[0].w + '」也加上？' });
    }
    clash.forEach(function (c) {
      issues.push({ level: 'info', word: c.w, msg:
        '「' + c.w + '」已经被另一条设定（「' + c.who + '」）用了 —— 加到这里，玩家提任意一个时<b>两条会一起触发</b>，想清楚再决定' });
    });
    if (!ok.length && !clash.length) {
      issues.push({ level: 'tip', word: tw, suggest: '', msg:
        '标题有 ' + tw.length + ' 个字，玩家几乎不会完整说出来 —— 想个短一点的叫法加进去' });
    }
  }
  return { list: ks, issues: issues };
}

/* ============================================================
   批量归类：猜一条该放哪个板块
   ------------------------------------------------------------
   从 Tavern 卡导进来的东西**全堆在「概念 / 世界观规则」** ——
   几十条一条条拖不现实。这里按名字和正文里的线索猜一下，
   **只给建议，不自动改**：猜错了比没猜更麻烦，得让作者过一眼。

   返回 { board, sub, why, sure } —— sure 是"有多确定"，
   低确定度的在界面上排后面，作者可以只看前几条。
   ============================================================ */

/* 权重：越"专有"的线索分越高。
   单个常见字（"塔""城"）不该决定一条是什么 ——
   那正是上一版误判 8/11 的原因。 */
var SLOT_HINTS = [
  { re: /(这是|本条是|一个)(人物|角色)/,                    s: 4, board: 'entity',  sub: 'person_main', why: '正文自报是人物' },
  { re: /(年龄|身高|外貌|长相|发色|瞳色|生日)[：:]/g,          s: 2, board: 'entity',  sub: 'person_main', why: '在列人物档案' },
  { re: /(性格|喜欢|讨厌|口头禅)[：:]/g,                      s: 1, board: 'entity',  sub: 'person_main', why: '在讲一个人的喜好' },
  { re: /(门派|宗门|组织|团体|公会|势力|家族|阵营)(的|是|：)/g,  s: 2, board: 'entity',  sub: 'org',         why: '在讲一个组织' },
  { re: /(位于|坐落|地处|坐标)[：:]/g,                        s: 3, board: 'entity',  sub: 'place',       why: '在标位置' },
  { re: /(村庄|小镇|城市|森林|海岛|遗迹|洞窟|宫殿)(的|里|中|：)/g, s: 2, board: 'entity', sub: 'place',     why: '在讲一处地方' },
  { re: /(武器|道具|装备|法宝|钥匙|丹药|材料|宝石|令牌)(的|是|：)/g, s: 2, board: 'entity', sub: 'item_plain', why: '在讲一件东西' },
  { re: /(战争|战役|事变|惨案|灾难|事故)(的|是|：|中)/g,        s: 2, board: 'event',   sub: 'history',     why: '在讲过去的事' },
  { re: /(曾经|多年前|三年前|那一年|以前)/g,                   s: 1, board: 'event',   sub: 'history',     why: '提到了过去' },
  { re: /(现在|此刻|当前|正在)(的|，|,|。)/g,                  s: 1, board: 'event',   sub: 'main',        why: '在讲当下' },
  { re: /(规则|体系|定律|机制|功法|等级|货币|历法|风俗|禁忌)(的|是|：)/g, s: 2, board: 'concept', sub: 'rule', why: '在讲一套规则' },
  { re: /(秘密|真相|不可告人)(的|是|：)/g,                      s: 2, board: 'concept', sub: 'secret',      why: '像是秘密' },
  { re: /其实是/g,                                            s: 1, board: 'concept', sub: 'secret',      why: '提到了隐情' },
  { re: /<%|getwi\s*\(|getvar\s*\(|\{状态\}/g,             s: 4, board: 'concept', sub: 'code',        why: '正文里有代码' }
]

/* 名字比正文短、噪声少，所以名字线索权重要乘 1.5 */
var NAME_HINTS = [
  { re: /(城|镇|村|岛|山|海|谷|林|塔|港|关|殿|宫|窟|遗迹|之地|大陆)$/, s: 2, board: 'entity', sub: 'place',       why: '名字像地方' },
  /* 单字后缀太弱 —— 「凌家灭门」会因为结尾的「门」被猜成组织。
       改成两道：要么是明确的组织词，要么带「门/派/宗/帮」但前面还有字。 */
  { re: /(公会|协会|商会|军团|门派|宗门|家族|氏族|军团|集团|公司|组织|联盟|议会|教会)$/, s: 2, board: 'entity', sub: 'org', why: '名字像组织' },
  { re: /[\u4e00-\u9fa5]{2,}(门|派|宗|帮|盟|团)$/,                          s: 1, board: 'entity', sub: 'org', why: '名字可能像组织' },
  /* 事件名 —— 「灭门」「之死」「之变」这些一看就是发生了什么事 */
  { re: /(灭门|之死|之变|之战|之役|惨案|覆灭|陨落|叛变|失踪|血案|事变)$/,        s: 3, board: 'event',  sub: 'history', why: '名字像一桩事件' },
  { re: /(之书|法典|守则|规矩|法则|体系|大全|百科|指南)$/,             s: 2, board: 'concept', sub: 'rule',       why: '名字像规则' },
  { re: /(之战|之役|事件|事变|惨案|传说|秘闻|往事)$/,                  s: 2, board: 'event',  sub: 'history',     why: '名字像历史' }
]

/* ============================================================
   **分类器只认「自我介绍」，不认「提到过」。**
   ------------------------------------------------------------
   用户报的：《道渊》制卡页说 6 条像放错了地方，逐条看下来 5 条是错的。

   拆开看，每一条误报都是同一个毛病 —— **正文里提过某个词就算数**：

     「识海、神魂、精血」正文里有「操控法宝的核心枢纽」
       → 判成「在讲一件东西」→ 建议从概念/规则挪到实体/物品
     「玄天界核心规则」正文里有「高阶法宝的铸造」→ 同上
     「玄天界宗门生成」正文里有「- 小型宗门：元婴修士出任宗主」
       → 判成「在讲一个组织」→ 建议挪到实体/组织
     「人物详情：夜魅魇」是张人物卡，正文里有「主修功法：」「好感机制：」
       → 判成「在讲一套规则」→ **建议从人物挪回概念/规则**（把分好的又拆了）

   而线索的措辞本来写的是「在讲一件东西」—— 语义是**这条就是**，
   代码实现的却是**正文里出现过**。差的就是这一层。

   ---- 两条改法 ----

   ① **正文线索只在行首算数。** 一条设定自我介绍的时候是这么写的：
        「外貌：…」「规则：…」「位于：…」—— 关键词在行首，是个标签。
      夹在句子里的是叙述（「高阶法宝的铸造」），那不是自我介绍。

   ② **同族条目是更硬的证据。** 「人物详情：XXX」这一族 180 条全在人物格，
      那新来的一条就该在人物格 —— 这是作者自己定的规矩，比猜词准得多。
      同族不足 3 条、或者没占到 6 成，就不算数（宁可不提）。

   ③ 名字线索是**最弱**的，只补不强：正文够长（>200 字）的时候，
      光凭名字不给建议 —— 「黑暗森林」正文 1313 字写的是一条铁律，
      名字里有个「林」就判成地点，那是被表面字形骗了。
   ============================================================ */

/* 行首标签：去掉 # 标题号、列表符号、序号，剩下的算这一行的开头 */
function 剥行首(l) {
  return String(l == null ? '' : l).replace(/^\s*(?:#+|\*|[-·•]|\d+[.、])\s*/, '').trim()
}

/* 这套线索在多少**行**的开头出现过（最多数 3 行） */
function 行首命中数(行们, re) {
  var 锚 = new RegExp('^(?:' + re.source + ')')
  var n = 0
  for (var i = 0; i < 行们.length && n < 3; i++) if (锚.test(行们[i])) n++
  return n
}

/* 同族：{ 名: '势力详情', 分: { 'entity/org': 15, 'concept/rule': 9 } }
   返回这一族里最集中的那一格 —— 不够集中就返回 null。 */
function 同族指向(同族) {
  if (!同族 || !同族.分) return null
  var 键 = Object.keys(同族.分)
  var 总 = 0
  键.forEach(function (k) { 总 += 同族.分[k] })
  if (总 < 3) return null
  键.sort(function (a, b) { return 同族.分[b] - 同族.分[a] })
  var 首 = 同族.分[键[0]], 次 = 同族.分[键[1]] || 0
  /* 占到六成，而且至少是第二名的 1.5 倍 —— 拉不开就说明这一族自己也乱 */
  if (首 / 总 < 0.6) return null
  if (次 && 首 / 次 < 1.5) return null
  var p = 键[0].split('/')
  return { board: p[0], sub: p[1], n: 首, 总: 总,
    why: '同族「' + 同族.名 + '」的 ' + 总 + ' 条里 ' + 首 + ' 条在这儿' }
}

function suggestSlot(e, 同族) {
  var body = String(e.body || '')
  var tail = String(e.digest || '')
  var name = String(e.title || '')
  var 行们 = (body + '\n' + tail).split('\n').map(剥行首).filter(Boolean)
  var score = {}
  function add(board, sub, why, n) {
    var k = board + '/' + sub
    if (!score[k]) score[k] = { board: board, sub: sub, why: why, n: 0 }
    score[k].n += n
  }
  /* 正文线索 —— **只在行首**（见上面那段说明） */
  SLOT_HINTS.forEach(function (h) {
    var 中 = 行首命中数(行们, h.re)
    if (中) add(h.board, h.sub, h.why, h.s * 中)
  })
  var 有正文线索 = Object.keys(score).length > 0
  /* 名字线索，权重 ×1.5。**只补不强** —— 正文够长就不光看名字。 */
  NAME_HINTS.forEach(function (h) {
    if (!h.re.test(name)) return
    if (!有正文线索 && body.length > 200) return
    add(h.board, h.sub, h.why, h.s * 1.5)
  })
  /* 同族 —— 作者自己定的规矩，按 3 分算（够 sure=2） */
  var 族 = 同族指向(同族)
  if (族) add(族.board, 族.sub, 族.why, 3)
  if (!Object.keys(score).length) return null
  var rank = Object.keys(score).map(function (k) { return score[k] })
    .sort(function (a, b) { return b.n - a.n })
  var top = rank[0], second = rank[1]
  /* **要够分，而且要和第二名拉开** ——
     拉不开就说明线索互相矛盾（或者只是提过一嘴），宁可不猜。 */
  if (top.n < 2) return null
  if (second && top.n < second.n * 1.6) return null
  return { board: top.board, sub: top.sub, why: top.why, sure: top.n >= 4 ? 3 : 2 }
}

/* ============================================================
   **动态条目做几条合适 —— 甜区在这张表里。**
   ------------------------------------------------------------
   用户：「这个 ejs 也不是越多越好，这个需要给出一个数量说明，保持多少比较好。」

   原来只有一句「不超过总数的三分之一」。**那句话对大卡完全失效** ——
   374 条的三分之一是 124 条，早就把上下文吃光了，
   可它读起来像个目标（「我还有余量」）。

   ---- 两件事要分清 ----

   **甜区（这张表）** —— 给建议用的。做卡和写提示词照它说。

     | 卡规模        | 动态条目 |
     | 10 条以内     | 1~2      |
     | 10~30 条      | 2~4      |
     | 30 条以上     | 3~6      |

   **硬上限（三分之一）** —— 引擎导入时会砍的线。它是个粗筛，
   防的是「两百条卡里塞了一百条模板」那种明显失控，**不是目标**。

   两者差得远（大卡：甜区 3~6，硬线 124），这不是矛盾 ——
   硬线**故意留得宽**：一旦砍就是删作者的东西，宁可放过去让人自己判断，
   也不要因为「超过 6 条」就把原卡设计好的 24 条状态栏砍掉 18 条。
   （道渊那张就是 24 条，从酒馆卡带过来的，那是原作者的设计。）

   ---- 为什么不能多 ----

   ① **标成「每轮都在」的，每轮都占上下文。** 动态控制器默认是按需的
      （条件成立才算、才出现），可一旦设成常驻，它跑出来的正文每轮都要进提示词。
   ② **每条跑出来还有正文。** 模板本身几百字，渲染完也是一段要读的字。
   ③ **「引用设定」不算在内** —— 它是数据，不注入提示词，
      跟着控制器走。但它也不能拿来凑数：没人 getwi 读它就是白写。

   ---- 超了怎么办 ----

   **不是必须删。** 先看有没有「其实不该做成模板」的（静态设定包了一层）——
   那种留着也不占多少（按需的，条件不成立就不出现）。
   真正该盯的是**常驻的那几条**：它们才是每轮都在付钱的。
   ============================================================ */
function ejs甜区(总条数) {
  var n = Math.max(0, Math.floor(Number(总条数) || 0))
  if (n <= 10) return { 少: 1, 多: 2, 档: '小卡' }
  if (n <= 30) return { 少: 2, 多: 4, 档: '中卡' }
  return { 少: 3, 多: 6, 档: '大卡' }
}

/* 一条条目是不是「动态控制器」（会跑、会注入的那种）。
   引用设定不算 —— 它是数据。 */
function 是动态控制器(e) {
  if (!e || !e.content) return false
  if (e.content.mode !== 'ejs') return false
  if (e.content.role === 'ejs_reference') return false
  return true
}

/* 这张卡的动态条目情况 —— 界面和提示词都用这一份，别各算各的。 */
function 数动态条目(条目们) {
  var 全部 = Array.isArray(条目们) ? 条目们 : []
  var 控制器 = [], 引用 = [], 常驻 = []
  全部.forEach(function (e) {
    if (!e || !e.content) return
    if (e.content.role === 'ejs_reference') { 引用.push(e); return }
    if (e.content.mode !== 'ejs') return
    控制器.push(e)
    if ((e.flags || []).indexOf('always') >= 0) 常驻.push(e)
  })
  var 甜 = ejs甜区(全部.length)
  return {
    总数: 全部.length,
    控制器: 控制器.length,
    引用: 引用.length,
    常驻: 常驻.length,
    甜区: 甜,
    偏多: 控制器.length > 甜.多,
    硬线: Math.max(1, Math.floor(全部.length / 3))
  }
}

/* needsReslot 删了 —— 没人调用（suggestSlot 还被 server.mjs 用，保留）。 */






