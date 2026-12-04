/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   素材触发.js · 「素材触发面板」+「引用体检」（P25 task-22）
   ------------------------------------------------------------
   设计：P25-素材立绘联动设计-20261018.md 第十八 ~ 第二十二节
     · 八.1   未登记 / 未绑定的代号不生成规则，玩家会看到代号本身
     · 七     【say 角色 心情】 协议（每轮按注入范围、默认约 8~12 句、单句 ≤60 字、
              默认 400~650 字、mood 七枚举、who 必须在【在场】里）
     · 九     普通卡也有状态栏 / 面板，素材按「适用」过滤
     · 十二.5 / 十八  体检：机会点窗口结束节点不存在 → 红 / 类别为空 → 黄
     · 十六   决裂 ≠ 低好感：决裂角色不能直接走亲密演出

   ------------------------------------------------------------
   这一份做两件事：

     ① 右栏「素材触发」面板（选中节点时）
        列出本节点演出 + 正文里引用的素材代号、绑定状态、
        触发时机（进入 / 剧情中 / 两者）、适用卡型、缺失与未绑定红项，
        每条都能一键跳到素材库 / 设定库 / 演出那一行。
        —— 只读，不自动改作者的内容。

     ② 引用体检（纯函数）
        扫 条目正文 + 开场白 + 导图演出 + 状态栏/面板 里的 #代号；
        【say】协议的 who / mood / 单句长度 / 单轮密度；
        决裂角色的亲密演出；机会点窗口与类别。
        由 storymap-linked.js 的 跑体检() 接进体检面板；
        **体检() 那个纯函数一个字节都不动**（干净图基线靠它）。

   ------------------------------------------------------------
   为什么判定和数据分开：
     能算的全在 素材触发体检(来源们, 选项) 里 —— 不碰 STORY / DOM / 请求，
     tests/94-素材触发.js 直接喂夹具单测。
     读全局只在 素材触发来源() 这一步（它是纯收集，不判定）。

   为什么每条都带「跳」：
     用户的要求是「修复建议逐条可点（跳到对应编辑处），不自动改作者内容」。
     所以体检项里只带 跳:{类型, …}，界面那边渲染成按钮。
   ============================================================ */

var 素材触发版本 = 1;
/* 七枚举 = 设计第七节的 mood 白名单（前端立绘映射只认这几个） */
var 素材触发七枚举 = ['平静', '微笑', '生气', '难过', '惊讶', '害羞', '思考'];
/* 亲密类演出的词（命中即认为这一条演出是亲密互动） */
var 素材触发亲密词 = ['亲吻', '接吻', '拥抱', '抱住', '抱紧', '牵手', '亲密', '告白', '依偎', '靠进怀里'];
var 素材触发换行 = String.fromCharCode(10);
var 素材触发单句上限 = 60;
var 素材触发轮句上限 = 12;
var 素材触发轮字上限 = 650;

/* ---------- 小工具 ---------- */
function 素材触发文(x) { return String(x === null || x === undefined ? '' : x).trim() }
function 素材触发数组(x) { return Array.isArray(x) ? x : [] }
function 素材触发转义(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function 素材触发唯一(列) {
  var 见 = {}, 出 = [];
  (列 || []).forEach(function (x) {
    var k = String(x === null || x === undefined ? '' : x);
    if (!k || 见[k]) return;
    见[k] = 1; 出.push(x);
  });
  return 出;
}
function 素材触发含(列, x) {
  for (var i = 0; i < (列 || []).length; i++) if (String(列[i]) === String(x)) return true;
  return false;
}
function 素材触发连接(列, 分) {
  var 用 = (分 === undefined) ? '、' : String(分);
  return (列 || []).filter(function (x) { return 素材触发文(x) !== '' }).join(用);
}
/* 「环境值」：优先用传进来的（测试 / 脚本），没有才读全局 —— 读全局那一步不抛错 */
function 素材触发环境值(环, 键, 回退) {
  if (环 && Object.prototype.hasOwnProperty.call(环, 键)) return 环[键];
  try { return 回退() } catch (e) { return null }
}

/* ---------- 清单 / 媒体条目（纯查表，不写盘） ---------- */
function 素材触发规范(清单) {
  if (清单 === null || 清单 === undefined) return null;
  try {
    if (typeof 媒体清单 !== 'undefined' && 媒体清单 && typeof 媒体清单.规范清单 === 'function') {
      return 媒体清单.规范清单(清单);
    }
  } catch (e) { }
  return 清单;
}
function 素材触发找条(清单, 码) {
  if (!清单) return null;
  var 要 = 素材触发文(码).toUpperCase();
  if (!要) return null;
  var 条们 = Array.isArray(清单) ? 清单 : 素材触发数组(清单.条目);
  /* 规范清单 已经把我们喂进来的 code 归一成 '#P1' 这种形状 */
  for (var i = 0; i < 条们.length; i++) {
    var t = 条们[i];
    if (t && String(t.code || '').toUpperCase() === 要) return t;
  }
  return null;
}
function 素材触发已绑(条) { return !!(条 && Array.isArray(条.关联) && 条.关联.length) }
function 素材触发适用(条, 卡型) {
  if (!条) return true;
  var 型 = 素材触发文(卡型);
  if (型 !== 'galgame' && 型 !== 'normal') return true;
  var 适 = 素材触发文(条.适用) || 'both';
  if (适 === 'both') return true;
  return 适 === 型;
}
function 素材触发适用名(条) {
  var 适 = 素材触发文(条 && 条.适用) || 'both';
  if (适 === 'galgame') return '仅 galgame';
  if (适 === 'normal') return '仅普通卡';
  return '两类卡都行';
}
/* 卡型：显式给了就用；否则看 图.模式 / 是GAL卡()；都没有 = 普通卡 */
function 素材触发卡型(入) {
  var 选 = 入 || {};
  var 显 = 素材触发文(选.卡型);
  if (显 === 'galgame' || 显 === 'normal') return 显;
  var 图 = 选.图;
  if (图 && 素材触发文(图.模式) === 'galgame') return 'galgame';
  try { if (typeof 是GAL卡 === 'function') return 是GAL卡() ? 'galgame' : 'normal' } catch (e) { }
  return 'normal';
}
/* 变量初值表：变量条目在客户端叫「初值」，服务端 / 接口叫 default_value / defaultValue */
function 素材触发变量初值(变量表) {
  var 出 = {};
  (素材触发数组(变量表 && 变量表.variables) || []).forEach(function (v) {
    if (!v || !v.title) return;
    var 值 = '';
    if (v.初值 !== undefined && v.初值 !== null) 值 = v.初值;
    else if (v.default_value !== undefined && v.default_value !== null) 值 = v.default_value;
    else if (v.defaultValue !== undefined && v.defaultValue !== null) 值 = v.defaultValue;
    else if (v.initial !== undefined && v.initial !== null) 值 = v.initial;
    出[String(v.title)] = 素材触发文(值);
  });
  return 出;
}

/* ---------- 代号提取（真源 = 媒体清单.提取引用；没有它才退回本地正则） ---------- */
function 素材触发码们(文本) {
  var s = String(文本 === null || 文本 === undefined ? '' : 文本);
  try {
    if (typeof 媒体清单 !== 'undefined' && 媒体清单 && typeof 媒体清单.提取引用 === 'function') {
      var 收 = 媒体清单.提取引用(s);
      return 素材触发数组(收 && 收.引用);
    }
  } catch (e) { }
  var 出 = [], 见 = {};
  var re = /#\s*([A-Za-z])\s*([1-9][0-9]{0,3})/g, m;
  while ((m = re.exec(s)) !== null) {
    var 码 = '#' + m[1].toUpperCase() + String(Number(m[2]));
    if (!见[码]) { 见[码] = 1; 出.push(码) }
  }
  return 出;
}

/* ---------- <say> 协议解析 ---------- */
function 素材触发属性(头, 名) {
  var s = String(头 === null || 头 === undefined ? '' : 头);
  var re = new RegExp(名 + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
  var m = re.exec(s);
  if (!m) return '';
  var 值 = (m[1] !== undefined) ? m[1] : ((m[2] !== undefined) ? m[2] : m[3]);
  return 素材触发文(值);
}
/* 新台词协议 → 内部旧标签（2026-10-22 晚）。
   和 `galgame前端项目/页面/引擎.js` 的 `归一台词` 同一套规则 ——
   两边一个在插件、一个在卡里，跨边界不能互相 require，只能各留一份；
   判据是 `_devcheck/格式双轨.mjs` 用同一组样本喂两边（见台词协议检查）。 */
function 素材触发归一台词(文本) {
  return String(文本 === null || 文本 === undefined ? '' : 文本)
    .replace(/【say\s+([^】\s]+)(?:\s+([^】]*?))?\s*】([\s\S]*?)【\/\s*say\s*】/gi,
      function (m, who, mood, txt) {
        return '<say who="' + who + '"' + (mood ? ' mood="' + mood + '"' : '') + '>' + txt + '</say>';
      })
    .replace(/【narrate\s*】([\s\S]*?)【\/\s*narrate\s*】/gi, '<narrate>$1</narrate>')
    .replace(/【choice\s*】([\s\S]*?)【\/\s*choice\s*】/gi, '<choice>$1</choice>');
}
/* 返回 { 行们:[{who, mood, 词, 字, 闭}], 未闭合 } */
function 素材触发言行们(文本) {
  var s = 素材触发归一台词(String(文本 === null || 文本 === undefined ? '' : 文本));
  var 出 = [], 未闭 = 0;
  var re = /<say\b([^>]*)>/gi, m;
  while ((m = re.exec(s)) !== null) {
    var 头 = m[1] || '';
    var 起 = re.lastIndex;
    var 尾 = s.indexOf('</say>', 起);
    var 闭 = 尾 >= 0;
    if (!闭) { 未闭++; 尾 = s.length }
    var 词 = s.slice(起, 尾);
    出.push({
      who: 素材触发属性(头, 'who'), mood: 素材触发属性(头, 'mood'),
      词: 词, 字: 素材触发文(词).length, 闭: 闭
    });
    if (闭) re.lastIndex = 尾 + 6;
  }
  return { 行们: 出, 未闭合: 未闭 };
}
/* 同一条文本里的【在场】：没有就返回 null（**不能当成「谁都不在场」**，那是假红） */
function 素材触发在场们(文本) {
  var s = String(文本 === null || 文本 === undefined ? '' : 文本);
  var m = /【在场】([^\n【】]*)/.exec(s);
  if (!m) return null;
  return 素材触发文(m[1]).split(/[、,，\/／\s]+/).map(素材触发文).filter(function (x) { return !!x });
}
/* 演出时机归一成设计里的三个词 */
function 素材触发时机名(值) {
  var s = 素材触发文(值);
  if (!s || s === '进入节点' || s === '进入') return '进入';
  if (s === '剧情中') return '剧情中';
  if (s === '两者') return '两者';
  return s;
}

/* ============================================================
   一、来源收集（读全局 / 或传进来；**只收集不判定**）
   ------------------------------------------------------------
   一个来源 = 一段「会进卡里的文本」：
     { 类:'词条'|'开场白'|'演出'|'面板', 名, 文本,
       码们?(显式代号清单，演出用), 查say?(要不要查 say), 在场?(节点人物),
       节点?(节点 id), 跳?{类型,…} }
   ============================================================ */
function 素材触发格式条目名() {
  try { if (typeof 格式条目名 !== 'undefined' && 格式条目名) return String(格式条目名) } catch (e) { }
  return '输出格式规定';
}
function 素材触发第二格式名() {
  try { if (typeof 第二格式名 !== 'undefined' && 第二格式名) return String(第二格式名) } catch (e) { }
  return '输出格式规定（新窗口）';
}
function 素材触发演出条文名() {
  try { if (typeof 演出条文标题 !== 'undefined' && 演出条文标题) return String(演出条文标题) } catch (e) { }
  return '演出与界面规定（导图自动生成）';
}
/* 格式规定 / 演出规定 = 写给 AI 的协议样例，里面的 <say> 是模板不是台词；
   扫它会把示例判成红项（假红）。素材词条同理（【触发】那行带示例标签）。 */
function 素材触发是协议条目(题) {
  var t = 素材触发文(题);
  if (!t) return false;
  if (t === 素材触发格式条目名() || t === 素材触发第二格式名() || t === 素材触发演出条文名()) return true;
  return /^输出格式规定/.test(t);
}
function 素材触发是素材词条(e) {
  try {
    if (typeof 素材词条 !== 'undefined' && 素材词条 && typeof 素材词条.是素材词条 === 'function') {
      return !!素材词条.是素材词条(e);
    }
  } catch (e2) { }
  return false;
}
function 素材触发节点人物(n) {
  var 出 = [];
  (素材触发数组(n && n.人物) || []).forEach(function (p) {
    var 名 = 素材触发文(typeof p === 'string' ? p : (p && (p.角色 || p.名)));
    if (名) 出.push(名);
  });
  return 出;
}
/* 文本里既没代号、也没 say 标签 → 不建来源（2000 条词条的卡上，这一步很关键） */
function 素材触发要看(文本) {
  var s = String(文本 === null || 文本 === undefined ? '' : 文本);
  return s.indexOf('#') >= 0 || /<\s*say\b/i.test(s);
}
function 素材触发来源(环) {
  环 = 环 || {};
  var 出 = [];
  var 卡 = 素材触发环境值(环, '卡', function () { return (typeof CARD !== 'undefined') ? CARD : null });
  var 开场 = 素材触发环境值(环, '开场白', function () { return (typeof OPENINGS !== 'undefined') ? OPENINGS : null });
  var 图 = 素材触发环境值(环, '图', function () { return (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null });
  var 应用 = 素材触发环境值(环, '应用', function () { return (typeof APPS !== 'undefined') ? APPS : null });

  /* ① 条目正文 */
  (素材触发数组(卡 && 卡.entries) || []).forEach(function (e) {
    if (!e) return;
    var 题 = 素材触发文(e.title) || 素材触发文(e.short) || '（没标题）';
    if (素材触发是协议条目(题)) return;
    var 文本 = (typeof e.body === 'string') ? e.body : '';
    if (!文本 || !素材触发要看(文本)) return;
    出.push({
      类: '词条', 名: '词条「' + 题 + '」', 文本: 文本,
      查say: !素材触发是素材词条(e),
      跳: { 类型: '词条', 题: 题, short: 素材触发文(e.short), 按钮: '去改词条' }
    });
  });

  /* ② 开场白 */
  (素材触发数组(开场 && 开场.items) || []).forEach(function (o, i) {
    if (!o) return;
    var 文本 = String(o.content === undefined || o.content === null ? '' : o.content);
    if (!文本 || !素材触发要看(文本)) return;
    出.push({
      类: '开场白', 名: '开场白「' + (素材触发文(o.title) || ('第 ' + (i + 1) + ' 条')) + '」', 文本: 文本,
      查say: true, 序: i,
      跳: { 类型: '开场白', 序: i, 按钮: '去改开场白' }
    });
  });

  /* ③ 导图节点里的演出（代号存在 n.演出[].素材，是冻结的代号） */
  (素材触发数组(图 && 图.节点) || []).forEach(function (n) {
    if (!n) return;
    var 题 = 素材触发文(n.标题) || 素材触发文(n.id) || '（没标题）';
    var 在场 = 素材触发节点人物(n);
    (素材触发数组(n.演出) || []).forEach(function (x, i) {
      if (!x) return;
      var 码 = 素材触发文(x.素材);
      var 文本 = 码 + ' ' + 素材触发文(x.说明) + ' ' + 素材触发文(x.值);
      if (!素材触发要看(文本)) return;
      出.push({
        类: '演出', 名: '节点「' + 题 + '」第 ' + (i + 1) + ' 条演出', 文本: 文本,
        码们: 码 ? [码] : [], 查say: true, 在场: 在场, 节点: 素材触发文(n.id), 序: i,
        跳: { 类型: '演出', 节点: 素材触发文(n.id), 序: i, 按钮: '去改演出' }
      });
    });
  });

  /* ④ 状态栏 / 面板（美化页「应用」的每一条：生成的页面 + 那节格式规定） */
  (素材触发数组(应用 && 应用.items) || []).forEach(function (it, i) {
    if (!it) return;
    /* **先看这条面板自己的文本里有没有 #**，没有就整条跳过 ——
       app生成() 会现拼一整页 HTML（几百 KB 的那种），每帧都拼会卡拖拽。
       代号只可能来自 标题 / 手写 / 参数 / 格式正文，这几样都在原文里。 */
    var 原文 = '';
    try { 原文 = JSON.stringify({ 标题: it.标题, 手写: it.手写, 参数: it.参数, 格式正文: it.格式正文 }) } catch (e0) { 原文 = '' }
    if (原文.indexOf('#') < 0) return;
    var 模板名 = 素材触发文(it.标题);
    if (!模板名) {
      try {
        if (typeof app模板 === 'function') {
          var t = app模板(it.模板);
          if (t && t.名) 模板名 = String(t.名);
        }
      } catch (e) { }
    }
    if (!模板名) 模板名 = 素材触发文(it.模板) || ('第 ' + (i + 1) + ' 条');
    var 文本 = '';
    try { if (typeof app生成 === 'function') 文本 += String(app生成(it) || '') + 素材触发换行 } catch (e2) { }
    try { if (typeof 读应用格式 === 'function') 文本 += String(读应用格式(it) || '') + 素材触发换行 } catch (e3) { }
    文本 += 素材触发文(it.手写);
    if (!文本 || !素材触发要看(文本)) return;
    出.push({
      /* 面板是 HTML / JS，不是台词 —— 只查代号，不查 say（那里的 【say】 是字符串） */
      类: '面板', 名: '面板「' + 模板名 + '」', 文本: 文本, 查say: false, 序: i,
      跳: { 类型: '面板', 序: i, 按钮: '去美化页' }
    });
  });

  return 出;
}

/* ============================================================
   二、引用体检（**纯函数**）
   ------------------------------------------------------------
   素材触发体检(来源们, 选项) → [ {级别, 来源, 话, 节点, 跳, 码, 类} ]
   选项：
     清单          媒体库清单（null / 没传 = 媒体库还没读出来 → 代号一条都不报）
     变量表        查 关系_<角色> 的初值（决裂）
     图            机会点 / 亲密演出 / 支线
     卡型          galgame / normal（不给就按 图.模式 推）
     演出引用      false = 跳过演出里的代号（那边由 演出素材.体检 报，别重复）
     机会点        false = 跳过机会点两条（那边由 支线体检项 报，别重复）
   ============================================================ */
function 素材触发体检(源们, 选项) {
  var 选 = 选项 || {};
  var 出 = [];
  var 清 = 素材触发规范(选.清单);
  var 卡型 = 素材触发卡型({ 卡型: 选.卡型, 图: 选.图 });
  var 变量初值 = 素材触发变量初值(选.变量表);
  var 图 = 选.图 || null;
  var 跳过演码 = (选.演出引用 === false);
  var 查机会点 = (选.机会点 !== false);
  var 加 = function (级, 源, 话, 跳, 节点, 码, 类) {
    出.push({
      级别: 级, 来源: 源, 能自动修: false, 修: '',
      节点: 节点 || '', 节点2: '', 线: '',
      话: 话, 跳: 跳 || null, 码: 码 || '', 类: 类 || ''
    });
  };

  (素材触发数组(源们) || []).forEach(function (源) {
    if (!源) return;
    var 名 = 素材触发文(源.名) || '（没名的地方）';
    var 跳 = 源.跳 || null;
    var 节点 = 素材触发文(源.节点);

    /* ---------- ① 素材代号 ---------- */
    if (清 && !(跳过演码 && 源.类 === '演出')) {
      var 码们 = Array.isArray(源.码们)
        ? 素材触发唯一((源.码们 || []).map(素材触发文).filter(function (x) { return !!x }))
        : 素材触发码们(源.文本);
      (码们 || []).forEach(function (码) {
        var 条 = 素材触发找条(清, 码);
        if (!条) {
          加('红', '素材引用',
            名 + ' 里写了 ' + 码 + '，但素材库里没有这个代号 —— 导出时它原样保留，玩家会看到 ' + 码 + ' 本身。' +
            '修复建议：去素材库登记一条（代号对不上就把正文里的改成已登记的那个）。', 跳, 节点, 码, '未登记');
          return;
        }
        if (!素材触发适用(条, 卡型)) {
          加('红', '素材引用',
            名 + ' 里的 ' + 码 + ' 是「' + 素材触发适用名(条) + '」的素材，这张卡用不上 —— 导出不会给它生成规则。' +
            '修复建议：去素材库把「适用」改成两类卡都行，或换一条这张卡能用的。', 跳, 节点, 码, '不适用');
          return;
        }
        if (!素材触发已绑(条)) {
          加('红', '素材引用',
            名 + ' 里的 ' + 码 + ' 登记了、但还没绑定词条 —— 不生成规则，也不进打包。' +
            '修复建议：去素材库把 ' + 码 + ' 绑到一条词条（绑定会顺带生成素材词条）。', 跳, 节点, 码, '未绑定');
          return;
        }
        if (素材触发文(条.类型) === 'link') {
          加('黄', '素材引用',
            名 + ' 里的 ' + 码 + ' 是链接型（网络链接）—— 不进前端打包，玩家离线就看不到。' +
            '修复建议：要进包就换文件型素材；确实要外链就保持，但别指望离线能看。', 跳, 节点, 码, '链接型');
        }
      });
    }

    /* ---------- ② <say> 协议 ---------- */
    if (源.查say !== false) {
      var 解 = 素材触发言行们(源.文本);
      if (解.行们.length || 解.未闭合) {
        var 在场 = 素材触发在场们(源.文本);
        if (!在场 && Array.isArray(源.在场) && 源.在场.length) 在场 = 源.在场.slice();
        var 总字 = 0;
        解.行们.forEach(function (行, i) {
          var 位 = '第 ' + (i + 1) + ' 句';
          总字 += 行.字;
          if (在场 && 在场.length && 行.who && !素材触发含(在场, 行.who)) {
            加('红', 'say 协议',
              名 + ' ' + 位 + '：who「' + 行.who + '」不在同一条的【在场】里（在场：' + 素材触发连接(在场) + '）—— ' +
              '页面不会给不在场的人说话，也不会切立绘。修复建议：改 who，或在同一条的【在场】里补上他/她，或改成 【narrate】…【/narrate】 旁白。',
              跳, 节点, '', 'who不在场');
          }
          if (!素材触发表情可用(清, 行, 卡型)) {
            加('红', 'say 协议',
              名 + ' ' + 位 + '：mood「' + 行.mood + '」没有匹配可用立绘。' +
              '请改用已绑定的表情、省略 mood，或先登记对应立绘。',
              跳, 节点, '', 'mood不在枚举');
          }
          if (行.字 > 素材触发单句上限) {
            加('黄', 'say 协议',
              名 + ' ' + 位 + ' ' + 行.字 + ' 字，超过 ' + 素材触发单句上限 + ' 字 —— 一行太长，页面上会挤成一坨。' +
              '修复建议：拆成几个 【say】（一句一行）。', 跳, 节点, '', '单句超长');
          }
        });
        if (解.未闭合) {
          加('黄', 'say 协议',
            名 + ' 里有 ' + 解.未闭合 + ' 个 【say …】没闭合 —— 页面会把后面整段都当成台词。修复建议：补上 【/say】。',
            跳, 节点, '', 'say未闭合');
        }
        if (解.行们.length > 素材触发轮句上限 || 总字 > 素材触发轮字上限) {
          加('黄', 'say 协议',
            名 + ' 一轮 ' + 解.行们.length + ' 句 / ' + 总字 + ' 字，超过上限（最多 ' + 素材触发轮句上限 + ' 句、整轮 ' +
            素材触发轮字上限 + ' 字）—— AI 会照抄这个密度，回复会被稀释。修复建议：拆成两轮，或删掉次要台词。',
            跳, 节点, '', '单轮超限');
        }
      }
    }
  });

  /* ---------- ③ 决裂角色 + 亲密演出 = 红（设计第十六节） ---------- */
  (素材触发亲密项(图, 清) || []).forEach(function (k) {
    var 破 = [];
    (k.角色们 || []).forEach(function (人) {
      var 值 = 素材触发文(变量初值['关系_' + 人]);
      /* 六档口径（2026-10-19）：旧卡是「决裂」，新卡是「死敌」—— 两种都算决裂 */
      if (值 === '决裂' || 值 === '死敌') 破.push(人);
    });
    if (!破.length) return;
    加('红', '亲密',
      '「' + k.题 + '」是亲密演出（' + 素材触发连接(k.理由们) + '），但 ' +
      破.map(function (人) { return '关系_' + 人 + ' 的初值是「决裂」' }).join('、') +
      ' —— 决裂（哪怕高好感）不能直接走亲密。修复建议：先换成「决裂重逢 / 复合契机」把关系推回来，或改用非亲密模板。',
      { 类型: '节点', 节点: k.节点.id, 按钮: '去右栏' }, k.节点.id, '', '决裂亲密');
  });

  /* ---------- ④ 机会点：窗口结束节点不存在 = 红；类别为空 = 黄 ---------- */
  if (图 && 查机会点) {
    var id表 = {};
    (素材触发数组(图.节点) || []).forEach(function (m) { if (m && m.id) id表[String(m.id)] = 1 });
    (素材触发数组(图.节点) || []).forEach(function (n) {
      if (!n || !Array.isArray(n.机会点)) return;
      var 题0 = 素材触发文(n.标题) || 素材触发文(n.id) || '?';
      n.机会点.forEach(function (o) {
        if (!o) return;
        var 题 = '「' + 题0 + '」的机会点「' + (素材触发文(o.名) || '?') + '」';
        (素材触发窗口到们(o) || []).forEach(function (id) {
          if (id表[id]) return;
          加('红', '机会点',
            题 + ' 的窗口结束节点不存在（' + id + '）—— 那个主线事件被删了，窗口永远关不上。' +
            '修复建议：右栏「机会点 → 窗口」重选一个结束节点，或改成「本节点 / 接下来 N 个节点」。',
            { 类型: '节点', 节点: n.id, 按钮: '去右栏' }, n.id, '', '窗口节点不存在');
        });
        var 类 = Array.isArray(o.类别) ? o.类别.filter(function (x) { return !!素材触发文(x) }) : [];
        if (!类.length) {
          加('黄', '机会点',
            题 + ' 没选类别 —— 没有类别的机会点不会放任何支线进来。' +
            '修复建议：右栏勾一个类别（日常 / 亲密 / 战斗 / 剧情 / 收集 / 意外）。',
            { 类型: '节点', 节点: n.id, 按钮: '去右栏' }, n.id, '', '类别为空');
        }
      });
    });
  }

  return 出;
}

/* 亲密节点：支线模板 / 机会点类别 / 演出说明里出现亲密词 */
function 素材触发表情可用(清, 行, 卡型) {
  if (!行.mood) return true;
  var 登记 = typeof 素材登记 !== 'undefined' ? 素材登记 : null;
  var 媒体 = typeof 媒体清单 !== 'undefined' ? 媒体清单 : null;
  var 正式 = 登记?.Gal立绘表情 || 素材触发七枚举;
  var 规范 = 登记?.规范Gal立绘表情 || 素材触发文;
  var 条目 = 素材触发数组(清 && 清.条目).filter(function (条) {
    return 条.类别 === '立绘' && 条.角色 === 行.who && 条.文件 && 素材触发已绑(条) && 素材触发适用(条, 卡型);
  });
  if (卡型 !== 'galgame' || !条目.length) return 正式.includes(规范(行.mood));
  return 条目.some(function (条) {
    var 键 = 媒体?.换装表情?.(条.表情)?.[2] || 条.表情;
    return 键 === 行.mood || 规范(键) === 规范(行.mood);
  });
}
function 素材触发亲密项(图, 清) {
  var 出 = [];
  (素材触发数组(图 && 图.节点) || []).forEach(function (n) {
    if (!n) return;
    var 题 = 素材触发文(n.标题) || 素材触发文(n.id) || '?';
    var 角色们 = [], 理由们 = [];
    var 支 = (n.支线 && typeof n.支线 === 'object') ? n.支线 : null;
    if (支 && 支.亲密) {
      var 角 = 素材触发文(支.角色);
      if (角) 角色们.push(角);
      理由们.push('支线模板「' + (素材触发文(支.模板) || 素材触发文(支.子类) || '?') + '」');
    }
    (素材触发数组(n.机会点) || []).forEach(function (o) {
      if (!o) return;
      var 类 = Array.isArray(o.类别) ? o.类别 : [];
      if (!素材触发含(类, '亲密')) return;
      理由们.push('机会点「' + (素材触发文(o.名) || '?') + '」（亲密）');
      (素材触发数组(o.在场) || []).forEach(function (人) {
        var 名 = 素材触发文(人);
        if (名 && !素材触发含(角色们, 名)) 角色们.push(名);
      });
    });
    (素材触发数组(n.演出) || []).forEach(function (x, i) {
      if (!x) return;
      var 说 = 素材触发文(x.说明) + ' ' + 素材触发文(x.值);
      var 中 = false;
      (素材触发亲密词 || []).forEach(function (w) { if (说.indexOf(w) >= 0) 中 = true });
      if (!中) return;
      理由们.push('第 ' + (i + 1) + ' 条演出（' + (素材触发文(x.类型) || '?') + '）');
      var 条 = 素材触发找条(清, 素材触发文(x.素材));
      var 角2 = 素材触发文(条 && 条.角色);
      if (角2 && !素材触发含(角色们, 角2)) 角色们.push(角2);
    });
    if (!理由们.length) return;
    (素材触发节点人物(n) || []).forEach(function (人) {
      if (人 && !素材触发含(角色们, 人)) 角色们.push(人);
    });
    if (!角色们.length) return;
    出.push({ 节点: n, 题: 题, 角色们: 角色们, 理由们: 素材触发唯一(理由们) });
  });
  return 出;
}
/* 机会点的窗口结束节点（字段 到；老数据可能叫 结束节点） */
function 素材触发窗口到们(o) {
  var w = (o && o.窗口) || {};
  var 到 = (w.到 !== undefined && w.到 !== null) ? w.到 : ((w.结束节点 !== undefined) ? w.结束节点 : '');
  var 列 = Array.isArray(到) ? 到 : String(到 === null || 到 === undefined ? '' : 到).split(/[、,，\s]+/);
  return 列.map(素材触发文).filter(function (x) { return !!x });
}

/* ============================================================
   三、单节点引用清单（面板 + 体检共用同一份判据）
   ============================================================ */
function 素材触发素材词条(码) {
  try {
    var 卡 = (typeof CARD !== 'undefined') ? CARD : null;
    var 条们 = 素材触发数组(卡 && 卡.entries);
    for (var i = 0; i < 条们.length; i++) {
      var e = 条们[i];
      if (!e) continue;
      if (typeof 素材词条 !== 'undefined' && 素材词条 && typeof 素材词条.是素材词条 === 'function') {
        try { if (素材词条.是素材词条(e, 码)) return e } catch (e2) { }
      }
    }
  } catch (e3) { }
  return null;
}
function 素材触发节点引用(n, 选项) {
  var 选 = 选项 || {};
  var 清 = 素材触发规范(选.清单 !== undefined ? 选.清单 : ((typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.清单 : null));
  var 卡型 = 素材触发卡型({ 卡型: 选.卡型, 图: 选.图 });
  var 卡 = (选.卡 !== undefined) ? 选.卡 : ((typeof CARD !== 'undefined') ? CARD : null);
  var 条们 = 素材触发数组(卡 && 卡.entries);
  var 行们 = [], 见 = {};
  var 加 = function (码, 时机, 出处) {
    var 要 = 素材触发文(码).toUpperCase();
    if (!要) return;
    var 行 = 见[要];
    if (!行) {
      var 条 = 素材触发找条(清, 要);
      行 = {
        码: 要, 条: 条, 已登记: !!条, 已绑: 素材触发已绑(条), 适用: 素材触发适用(条, 卡型),
        名称: 素材触发文(条 && (条.名称 || 条.用途)), 类别: 素材触发文(条 && 条.类别),
        类型: 素材触发文(条 && 条.类型), 适用名: 素材触发适用名(条),
        时机们: [], 出处们: [], 红: [], 黄: []
      };
      见[要] = 行; 行们.push(行);
    }
    if (时机 && !素材触发含(行.时机们, 时机)) 行.时机们.push(时机);
    if (出处 && !素材触发含(行.出处们, 出处)) 行.出处们.push(出处);
  };
  (素材触发数组(n && n.演出) || []).forEach(function (x, i) {
    var 码 = 素材触发文(x && x.素材);
    if (!码) return;
    加(码, 素材触发时机名(x && x.时机), '演出 ' + (i + 1));
  });
  /* 正文：节点对应哪条真词条 —— 和事件时间是同一个判据（体检找词条） */
  var 条 = null;
  try { if (typeof 体检找词条 === 'function') 条 = 体检找词条(n, 条们) } catch (e) { 条 = null }
  if (!条 && n) {
    var 名 = 素材触发文(n.标题);
    if (名) {
      for (var i2 = 0; i2 < 条们.length; i2++) {
        var e2 = 条们[i2];
        if (e2 && 素材触发文(e2.title) === 名) { 条 = e2; break }
      }
    }
  }
  var 正文 = 条 ? String(条.body === undefined || 条.body === null ? '' : 条.body) : '';
  素材触发码们(正文).forEach(function (码) { 加(码, '剧情中', '正文') });
  /* 状态判定（和 素材触发体检 同一条口径，只是这里按行汇总） */
  行们.forEach(function (行) {
    if (!行.已登记) { 行.红.push('未登记'); return }
    if (!行.适用) 行.红.push('只给「' + 行.适用名 + '」用');
    if (!行.已绑) 行.红.push('还没绑定词条');
    if (行.类型 === 'link') 行.黄.push('链接型：不进打包');
  });
  return { 行们: 行们, 条: 条, 正文: 正文, 卡型: 卡型, 清: 清 };
}

/* ============================================================
   四、右栏面板（只读；按钮全走 data-trg 委托）
   ============================================================ */
function 素材触发chip(文, 色, 底) {
  return '<span style="display:inline-block;font-size:11px;line-height:1.5;padding:1px 7px;border-radius:999px;border:1px solid ' +
    色 + ';background:' + 底 + ';color:' + 色 + ';white-space:nowrap">' + 素材触发转义(文) + '</span>';
}
function 素材触发右栏面板(n) {
  if (!n) return '';
  /* 概念 / 人物是资料层，没有演出也没有正文 —— 不占右栏 */
  try { if (typeof 是资料节点 === 'function' && 是资料节点(n)) return '' } catch (e0) { }
  var 集 = 素材触发节点引用(n);
  var 行们 = 集.行们 || [];
  var 红行 = 0, 黄行 = 0, 好行 = 0;
  行们.forEach(function (行) {
    if (行.红.length) 红行++; else if (行.黄.length) 黄行++; else 好行++;
  });
  var 出 = [];
  出.push('<div class="st-card st-sideinfo" data-素材触发="' + 素材触发转义(n.id || '') + '">');
  出.push('<div class="st-card-h">素材触发 · 本节点的素材' +
    (typeof 问 === 'function'
      ? 问('这一段把「这个节点里用到的素材」摊开：代号 / 绑定状态 / 触发时机（进入 · 剧情中 · 两者）/ 适用卡型。'
        + '未登记、未绑定、卡型不符是红项 —— 导出时它们不生成规则，玩家会看到代号本身或空白。'
        + '每条都能跳到素材库 / 设定库，去改就行（这里不会自动改你的正文）。')
      : '') + '</div>');
  if (!行们.length) {
    /* **空态按卡型分叉（实测 G3）**：普通卡没有「演出 · 子图」那个面板
       （它是 galgame 的 GAL详情），提示不能把人指到一个不存在的地方去。 */
    出.push('<div class="st-li dim">这个节点还没有引用任何素材代号 —— ' + (集.卡型 === 'galgame'
      ? '在下面「演出 · 子图」里选一条已绑定素材，或者把 #代号 写进事件正文。'
      : '把 #代号 写进事件正文（例：#B2），或者去美化页「插入素材」登记一条素材、绑定到词条。') + '</div>');
    出.push('</div>');
    return 出.join('');
  }
  出.push('<div class="st-li" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
    '<b>' + 行们.length + '</b> 个代号' +
    素材触发chip('已就绪 ' + 好行, '#2e7d55', '#eaf6ef') +
    (红行 ? 素材触发chip('红 ' + 红行, '#c0392b', '#fdeceb') : '') +
    (黄行 ? 素材触发chip('黄 ' + 黄行, '#b9770e', '#fff6e3') : '') +
    素材触发chip(集.卡型 === 'galgame' ? 'galgame 卡' : '普通卡', '#6b5b45', '#f6efe3') +
    '</div>');
  行们.forEach(function (行) {
    var 边 = 行.红.length ? '#e3b1ab' : (行.黄.length ? '#e8cf9c' : '#e4dacb');
    var 底 = 行.红.length ? '#fdf3f2' : (行.黄.length ? '#fffaf0' : '#fffdf8');
    /* 右栏只有 ~270px 宽 —— 一条分三行摆（代号+名字 / 状态胶囊 / 按钮），
       别把六样东西挤进一个 flex 行里（真机截图里会绕成迷宫）。 */
    出.push('<div data-trg-row="' + 素材触发转义(行.码) + '" style="border:1px solid ' + 边 + ';border-radius:11px;' +
      'padding:7px 9px;margin:7px 0;background:' + 底 + '">');
    出.push('<div style="display:flex;gap:6px;align-items:baseline;min-width:0">');
    出.push('<b style="font-size:13px;color:#b5541c;flex:none">' + 素材触发转义(行.码) + '</b>');
    出.push('<span style="font-size:12px;color:#4a4034;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
      (行.已登记 ? (素材触发转义(行.名称 || '（没名字）') + ' · ' + 素材触发转义(行.类别 || '')) : '素材库里没有这个代号') + '</span>');
    出.push('</div>');
    出.push('<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:5px">');
    /* 状态胶囊按「真实原因」逐个挂 —— 别把「卡型不符」也写成「未绑定」
       （两件事的修法不一样：一个去改适用，一个去绑词条）。 */
    (行.时机们.length ? 行.时机们 : ['剧情中']).forEach(function (t) {
      出.push(素材触发chip(t, '#3f6d8f', '#eef4f8'));
    });
    if (!行.已登记) {
      出.push(素材触发chip('未登记', '#c0392b', '#fdeceb'));
    } else {
      出.push(素材触发chip(行.适用名, 行.适用 ? '#6b5b45' : '#c0392b', 行.适用 ? '#f6efe3' : '#fdeceb'));
      if (!行.适用) 出.push(素材触发chip('卡型不符', '#c0392b', '#fdeceb'));
      if (!行.已绑) 出.push(素材触发chip('未绑定', '#c0392b', '#fdeceb'));
      if (行.类型 === 'link') 出.push(素材触发chip('链接型', '#b9770e', '#fff6e3'));
      if (行.适用 && 行.已绑 && 行.类型 !== 'link') 出.push(素材触发chip('已绑定', '#2e7d55', '#eaf6ef'));
    }
    出.push('</div>');
    var 词条条 = 素材触发素材词条(行.码);
    出.push('<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px">');
    出.push('<button class="rbtn tiny ghost" data-trg="media" data-code="' + 素材触发转义(行.码) + '" title="去设定库 → 素材库，按这个代号搜">素材库</button>');
    if (词条条) 出.push('<button class="rbtn tiny ghost" data-trg="entry" data-title="' + 素材触发转义(词条条.title) + '" title="去设定库改这条素材词条">素材词条</button>');
    else if (集.条) 出.push('<button class="rbtn tiny ghost" data-trg="entry" data-title="' + 素材触发转义(集.条.title) + '" title="去设定库改这条事件词条（代号写在正文里）">设定库</button>');
    if (行.出处们.length) 出.push('<span style="font-size:11px;color:#8a7a66;align-self:center">' + 素材触发转义(行.出处们.join(' · ')) + '</span>');
    出.push('</div>');
    出.push('</div>');
  });
  /* 红项一句话汇总（逐条原因已经挂在行上，这里是「到底缺什么」） */
  var 红们 = 行们.filter(function (行) { return 行.红.length }).map(function (行) { return 行.码 + '（' + 行.红.join('、') + '）' });
  if (红们.length) {
    出.push('<div class="st-li" style="border:1px solid #e3b1ab;border-radius:10px;background:#fdeceb;color:#8f2a20;padding:7px 9px;font-size:12px">' +
      '<b>缺失 / 未绑定：</b>' + 素材触发转义(红们.join('；')) +
      '<br>这些代号导出时不会生成规则 —— 玩家看到的是代号本身或空白。点上面的「素材库」去登记 / 绑定。' +
      '</div>');
  }
  /* say 协议摘要（只在正文里真有 【say】 时出现） */
  var 解 = 素材触发言行们(集.正文);
  if (解.行们.length) {
    var 坏mo = 解.行们.filter(function (行) { return !素材触发表情可用(集.清, 行) }).length;
    var 最长 = 0;
    解.行们.forEach(function (行) { if (行.字 > 最长) 最长 = 行.字 });
    出.push('<div class="st-li" style="font-size:12px;color:#5c5245;border-top:1px dashed #e4dacb;margin-top:6px;padding-top:6px">' +
      '正文里的 <b>【say】</b>：' + 解.行们.length + ' 句 · 最长一句 ' + 最长 + ' 字' +
      (坏mo ? ' · <span style="color:#c0392b">' + 坏mo + ' 句使用了未知或未绑定的补充表情</span>' : ' · mood 全部合法') +
      (解.未闭合 ? ' · <span style="color:#b9770e">' + 解.未闭合 + ' 个没闭合</span>' : '') +
      '</div>');
  }
  if (集.条) {
    出.push('<div class="st-acts"><button class="rbtn tiny ghost" data-trg="entry" data-title="' + 素材触发转义(集.条.title) + '" title="去设定库打开这条事件词条">去改正文</button>');
    /* 「去改演出」只给 galgame 卡 —— 普通卡没有那个面板（实测 G3：
       从 galgame 改回普通卡的老图上还留着演出，点了会滚到空处）。 */
    if (集.卡型 === 'galgame' && (素材触发数组(n.演出) || []).length) {
      出.push('<button class="rbtn tiny ghost" data-trg="show" data-node="' + 素材触发转义(n.id || '') + '" data-i="0" title="滚到右栏下面的「演出 · 子图」">去改演出</button>');
    }
    出.push('</div>');
  }
  出.push('</div>');
  return 出.join('');
}

/* ============================================================
   五、跳转（修复建议逐条可点 —— 只带路，不改内容）
   ============================================================ */
function 素材触发滚到(选择器, 次) {
  var 试 = function (n) {
    try {
      var el = document.querySelector(选择器);
      if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'center' }); return }
    } catch (e) { }
    if ((n || 0) < 6) setTimeout(function () { 试((n || 0) + 1) }, 60);
  };
  setTimeout(function () { 试(0) }, (次 || 0));
}
function 素材触发去词条(题, short) {
  var 卡 = null;
  try { 卡 = (typeof CARD !== 'undefined') ? CARD : null } catch (e) { }
  var 条们 = 素材触发数组(卡 && 卡.entries);
  var 中 = null;
  for (var i = 0; i < 条们.length; i++) {
    var e = 条们[i];
    if (!e) continue;
    if (short && 素材触发文(e.short) === 素材触发文(short)) { 中 = e; break }
    if (!中 && 素材触发文(e.title) === 素材触发文(题)) 中 = e;
  }
  var 走 = function () {
    try {
      if (中) { STATE.selected = 中.short; location.hash = '#author/simple/' + 中.short }
      else { location.hash = '#author' }
    } catch (e2) { }
    try { if (typeof render === 'function') render() } catch (e3) { }
  };
  try {
    if (typeof 切页 === 'function') 切页('author', 走); else 走();
  } catch (e4) { 走() }
}
function 素材触发去开场白(序) {
  var 走 = function () {
    素材触发滚到('[data-op-title="' + Number(序) + '"]', 30);
  };
  try {
    if (typeof 切页 === 'function') 切页('openings', 走); else { 走() }
  } catch (e) { 走() }
}
function 素材触发去演出(节点, 序) {
  try {
    if (typeof STORY !== 'undefined' && STORY) STORY.选中 = 节点 || '';
    if (typeof renderStorymap === 'function') renderStorymap();
  } catch (e) { }
  素材触发滚到('[data-演出行="' + Number(序 || 0) + '"]', 60);
}
function 素材触发去面板(序) {
  try { if (typeof APPS_选 !== 'undefined') APPS_选 = Math.max(0, Number(序) || 0) } catch (e) { }
  var 走 = function () { 素材触发滚到('.apcard, #apps', 30) };
  try {
    if (typeof 切页 === 'function') 切页('apps', 走); else 走();
  } catch (e2) { 走() }
}
function 素材触发去素材库(码) {
  var 码0 = 素材触发文(码).toUpperCase();
  try { if (typeof 素材库UI !== 'undefined' && 素材库UI) 素材库UI.搜索 = 码0 } catch (e) { }
  try { if (typeof 记板块折叠 === 'function') 记板块折叠('eke-media', false) } catch (e2) { }
  var 走 = function () {
    /* 先滚到搜索框（证据：面板确实展开了），再滚到那一行 */
    素材触发滚到('#sk-search', 30);
    if (码0) 素材触发滚到('[data-sk-row="' + 码0 + '"]', 140);
  };
  try {
    if (typeof 切页 === 'function') 切页('author', 走); else 走();
  } catch (e3) { 走() }
}
function 素材触发跳(跳) {
  var j = 跳 || {};
  var 型 = 素材触发文(j.类型);
  try {
    if (型 === '词条') return 素材触发去词条(j.题, j.short);
    if (型 === '开场白') return 素材触发去开场白(j.序);
    if (型 === '演出') return 素材触发去演出(j.节点, j.序);
    if (型 === '面板') return 素材触发去面板(j.序);
    if (型 === '素材库') return 素材触发去素材库(j.码);
    if (型 === '节点') {
      if (typeof STORY !== 'undefined' && STORY) STORY.选中 = j.节点 || '';
      if (typeof renderStorymap === 'function') renderStorymap();
      if (typeof 导图滚到 === 'function') 导图滚到(j.节点, '');
      return;
    }
  } catch (e) { }
}
/* 体检面板上那颗「去改」：按清单序号找到这一条，走它自己的跳 */
function 素材触发按体检跳(i) {
  var 检 = null;
  try { 检 = (typeof 当前体检 === 'function') ? 当前体检() : null } catch (e) { }
  var x = ((检 && 检.清单) || [])[Number(i)];
  if (!x) return;
  if (x.跳) 素材触发跳(x.跳);
  else if (typeof 体检去 === 'function') 体检去(i);
}

/* ============================================================
   六、事件委托（data-trg / data-st5="refjump"）
   ------------------------------------------------------------
   和别处一样挂在 document 上、只挂一次；用 data-trg 独立命名，
   不去抢 data-st / data-st5 已有的那些按钮。
   ============================================================ */
try {
  document.addEventListener('click', function (ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    /* 两个选择器分开找 —— 合并选择器（逗号）在测试桩里认不出来，
       而且和别处的委托拆开更不容易互相抢。 */
    var 按 = t.closest('[data-st5="refjump"]') || t.closest('[data-trg]');
    if (!按) return;
    if (按.getAttribute('data-st5') === 'refjump') { 素材触发按体检跳(按.getAttribute('data-i')); return }
    var 型 = 素材触发文(按.getAttribute('data-trg'));
    try {
      if (型 === 'media') { 素材触发去素材库(按.getAttribute('data-code')); return }
      if (型 === 'entry') { 素材触发去词条(按.getAttribute('data-title'), ''); return }
      if (型 === 'show') { 素材触发去演出(按.getAttribute('data-node'), 按.getAttribute('data-i')); return }
    } catch (e) { }
  });
} catch (e) { }
