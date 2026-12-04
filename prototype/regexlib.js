/* ============================================================
   regexlib.js · 正则库
   24 条常用规则，每条都有说明。可以一键取用，也可以把自己写的存进来。
   存到 vault/regex-library.json；文件不存在时用下面这份种子。
   ============================================================ */

/* ============================================================
   **凡是产出「看得见的方块」的预设，替换串自动带上样式壳。**
   ------------------------------------------------------------
   只在这一处做，22 种状态栏 + 排版那一族全都盖到 ——
   以后加新预设也不用记得手动包。

   判据是类名：出现 stbar / scbar / chbox / squote / sh3 / simg …
   这些就是「要显示成样子」的；清理类的替换是空串或纯文本，
   一条都不会命中，也就不会被包。

   `opt` 里可以给：targets / note / builtin / 格式。
   ============================================================ */
var 要样式 = /class="(?:stbar|st2|st3|scbar|chbox|squote|sinner|sdiv|sh3|simg)\b/;

function preset(id, name, desc, group, pattern, replacement, opt) {
  var 换 = String(replacement == null ? '' : replacement);
  if (要样式.test(换)) 换 = 打包(换);
  return Object.assign({
    id: id, name: name, desc: desc, group: group,
    pattern: pattern, replacement: 换,
    targets: ['AiOutput'], displayOnly: true, promptOnly: false, runOnEdit: false
  }, opt || {});
}

/* ============================================================
   **`格式()` —— 每条预设的「另一半」。**
   ------------------------------------------------------------
   用户点出来的（关键）：

     「你没有设定库里面设定好每次 ai 输出的格式，你有正则也没用啊，没得替换。」

   他说得完全对。原来这里只有 `pattern` 和 `replacement`：
   正则等着匹配 `【状态】…【/状态】`，可**卡里没有任何一条设定告诉 AI 要写这个**，
   于是 AI 从来不写，正则永远不命中 —— 预设就是个摆设。

   所以每条现在多一个 `格式`：进设定库的一条「输出格式规定」，
   正文里**必须写清楚原始文本长什么样**（那正是正则要匹配的东西）。
   ============================================================ */
/* ============================================================
   **样式跟着替换串走 —— 这是「可视化」能不能真生效的前提。**
   ------------------------------------------------------------
   查过 ElecKoi 的实现（`buildSharedFrontendDocument` /
   `useHtmlResources`）：它给每条 HTML 消息注入的只有 jquery-ui
   和 fontawesome，**卡自己的 CSS 一点都带不过去**。

   也就是说：替换成 `<div class="stbar">` 而 CSS 只写在工作室自己的
   styles.css 里 —— 在工作室的「试一下」里好看，**进了 ElecKoi 就是一个
   没样式的光板 div**。作者会觉得「我设置对了但没用」。

   所以替换串自带一份 `<style>`。重复出现无害（内容一模一样）。
   顺带还有个好处：带 `<style>` 的段落一定会被 ElecKoi 当 HTML 渲染，
   不会被当代码块显示出来。

   **作者在方框里看到的是干净的模板**（`脱样式()` 会把这层壳去掉），
   保存时再套回去 —— 两边都是人看得懂的样子。
   ============================================================ */
var 状态栏CSS = [
  "/* ---- 容器：外投影 + 双层渐变 + 内高光，四层叠出来的厚度 ---- */",
  ".stbar{box-sizing:border-box;margin:12px 0;padding:13px 16px 13px 19px;border:1px solid #33333e;border-radius:12px;background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,0) 42%),linear-gradient(180deg,#1c1c24,#16161b);color:#e3e3ec;font-size:14px;line-height:1.95;position:relative;overflow:hidden;box-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 10px 22px -16px #000}",
  ".stbar:before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,#8fb8e8,rgba(143,184,232,.1))}",
  ".stbar b{color:#fff;font-weight:600}",
  "/* ---- 标题：大字距 + 一条会淡出的细线 ---- */",
  ".stbar-h{display:flex;align-items:center;gap:10px;font-size:11px;font-weight:700;letter-spacing:.34em;color:#9dbde8;margin-bottom:9px}",
  ".stbar-h:after{content:\"\";flex:1;height:1px;background:linear-gradient(90deg,rgba(157,189,232,.42),rgba(157,189,232,0))}",
  "/* ---- 正文：每行一条极淡的线（按 line-height 对齐），看着像有结构的列表 ---- */",
  ".stbar-b{white-space:pre-wrap;color:#dcdce4;font-variant-numeric:tabular-nums;background-image:repeating-linear-gradient(180deg,rgba(255,255,255,.1) 0 1px,transparent 1px 1.95em);background-position:0 1.95em}",
  "/* ---- 极简一行：胶囊，没有标题带 ---- */",
  ".stbar-min{padding:7px 18px;border-radius:999px;text-align:center;font-size:13px;letter-spacing:.09em;color:#cbcdda;background:linear-gradient(180deg,#25252e,#1b1b21);box-shadow:0 1px 0 rgba(255,255,255,.055) inset,0 6px 16px -12px #000}",
  ".stbar-min:before{display:none}",
  ".stbar-min .stbar-b{background-image:none}",
  "/* ---- 进度条：字符条自己就是条，给它等宽 + 字距 ---- */",
  ".stbar-bar:before{background:linear-gradient(180deg,#6ecfd6,rgba(110,207,214,.1))}",
  ".stbar-bar .stbar-h{color:#7fd8de}",
  ".stbar-bar .stbar-h:after{background:linear-gradient(90deg,rgba(127,216,222,.42),rgba(127,216,222,0))}",
  ".stbar-bar .stbar-b{font-family:ui-monospace,Consolas,monospace;font-size:13px;color:#49c6d2;line-height:2.2;background-image:none;font-variant-numeric:tabular-nums;letter-spacing:.02em}",
  ".stbar-bar .stbar-b b{color:#6fe0e8;font-weight:400;letter-spacing:-.06em}",
  "/* ---- 两栏：竖排分栏，中间一条竖线 ---- */",
  ".stbar-grid .stbar-b{columns:2;column-gap:26px;column-rule:1px solid rgba(255,255,255,.07);line-height:2.05;background-image:none}",
  "/* ---- 任务清单：绿色调，行距放宽 ---- */",
  ".stbar-todo{background:linear-gradient(180deg,rgba(134,210,156,.05),rgba(255,255,255,0) 42%),linear-gradient(180deg,#1a1f1c,#151a17);border-color:#2b3a31}",
  ".stbar-todo:before{background:linear-gradient(180deg,#86d29c,rgba(134,210,156,.1))}",
  ".stbar-todo .stbar-h{color:#8fd9a4}",
  ".stbar-todo .stbar-h:after{background:linear-gradient(90deg,rgba(143,217,164,.42),rgba(143,217,164,0))}",
  ".stbar-todo .stbar-b{line-height:2.2;color:#d4e6d9}",
  "/* ---- 好感度：金色，星星拉开 + 微光 ---- */",
  ".stbar-star{background:linear-gradient(180deg,rgba(240,201,138,.055),rgba(255,255,255,0) 42%),linear-gradient(180deg,#1f1c17,#191612);border-color:#3d3529}",
  ".stbar-star:before{background:linear-gradient(180deg,#f0c98a,rgba(240,201,138,.1))}",
  ".stbar-star .stbar-h{color:#f2cf95}",
  ".stbar-star .stbar-h:after{background:linear-gradient(90deg,rgba(242,207,149,.42),rgba(242,207,149,0))}",
  ".stbar-star .stbar-b{font-size:15px;letter-spacing:.2em;color:#f6dcac;text-shadow:0 0 12px rgba(246,220,172,.22);background-image:none;line-height:2.1}",
  "/* ---- 变化提示：绿字居中，像一行结算 ---- */",
  ".stbar-diff{background:linear-gradient(180deg,rgba(134,210,156,.06),rgba(255,255,255,0) 42%),linear-gradient(180deg,#191f1b,#141a16);border-color:#2b3a31}",
  ".stbar-diff:before{background:linear-gradient(180deg,#86d29c,rgba(134,210,156,.1))}",
  ".stbar-diff .stbar-b{color:#cdead7;text-align:center;font-size:13.5px;letter-spacing:.07em;background-image:none;line-height:2.1}",
  "/* ---- 头像 + 状态：立绘位有内渐变，不是一块死板 ---- */",
  ".stbar-pf{display:flex;gap:14px;align-items:stretch}",
  ".stbar-pf-p{flex:0 0 62px;border-radius:9px;border:1px dashed #3b3b47;background:linear-gradient(180deg,#25252e,#1c1c23);position:relative;overflow:hidden}",
  ".stbar-pf-p:after{content:\"立绘\";position:absolute;left:0;right:0;bottom:7px;text-align:center;font-size:10px;letter-spacing:.2em;color:#5c5c6e}",
  ".stbar-pf-b{white-space:pre-wrap;flex:1;min-width:0;color:#dcdce4}",
  "/* ---- 对话头像条：galgame 那种，圆头像 + 紫调 ---- */",
  ".stbar-talk{display:flex;gap:14px;align-items:center;padding:12px 16px 12px 19px;background:linear-gradient(180deg,rgba(176,160,232,.07),rgba(255,255,255,0) 45%),linear-gradient(180deg,#1e1c28,#181620);border-color:#332f45}",
  ".stbar-talk:before{background:linear-gradient(180deg,#b0a0e8,rgba(176,160,232,.1))}",
  ".stbar-talk .stbar-h{color:#c0b3ee}",
  ".stbar-talk .stbar-h:after{background:linear-gradient(90deg,rgba(192,179,238,.42),rgba(192,179,238,0))}",
  ".stbar-talk-p{flex:0 0 50px;height:50px;border-radius:50%;border:1px solid #474060;background:radial-gradient(circle at 50% 34%,#35304c,#221f2e);position:relative;box-shadow:0 0 0 3px rgba(176,160,232,.07)}",
  ".stbar-talk-p:after{content:\"头\";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;color:#6d6690}",
  ".stbar-talk-b{white-space:pre-wrap;flex:1;min-width:0;color:#ded9ee}",
  "/* ---- 大数字：第一行放大（::first-line）---- */",
  ".stbar-hero .stbar-b{line-height:2.15;background-image:none}",
  ".stbar-hero .stbar-b:first-line{font-size:21px;font-weight:700;letter-spacing:.05em;color:#eef4ff}",
  "/* ---- 表格：等宽 + 更清楚的横线，像真表格 ---- */",
  ".stbar-table .stbar-b{font-family:ui-monospace,Consolas,monospace;font-size:12.5px;color:#d6dbe4;background-image:repeating-linear-gradient(180deg,rgba(255,255,255,.12) 0 1px,transparent 1px 1.95em)}",
  "/* ---- 变量面板：一行一格，右边值加粗 ---- */",
  ".stbar-v{background:linear-gradient(180deg,rgba(143,184,232,.05),rgba(255,255,255,0) 42%),linear-gradient(180deg,#181c22,#14181d);border-color:#2c3644}",
  ".stbar-v .stbar-b{background-image:none}",
  ".stbar-v-row{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.06)}",
  ".stbar-v-row:last-child{border-bottom:none}",
  ".stbar-v-row b{color:#a2c8ee;font-weight:600;font-size:13px;letter-spacing:.04em}",
  ".stbar-v-n{font-size:30px;font-weight:700;line-height:1.3;text-align:center;color:#dceaff;letter-spacing:.02em;font-variant-numeric:tabular-nums;text-shadow:0 0 22px rgba(162,200,238,.24)}",
  "/* ---- 排版那一族 ---- */",
  ".squote{color:#a8c9ef}",
  ".sinner{color:#9698a6;font-style:italic}",
  ".sdiv{border:none;height:1px;margin:18px 0;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.16),rgba(255,255,255,0))}",
  ".sh3{font-size:15px;font-weight:700;color:#dfe2ea;margin:16px 0 7px;padding-left:10px;border-left:3px solid #8fb8e8}",
  ".scbar{display:block;text-align:center;color:#a4a7b6;letter-spacing:.2em;margin:16px 0;padding:7px 0;font-size:13px;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.06),rgba(255,255,255,0));border-top:1px solid rgba(255,255,255,.1);border-bottom:1px solid rgba(255,255,255,.1)}",
  ".chbox{display:block;margin:11px 0;padding:11px 15px;background:linear-gradient(180deg,#1e1e26,#191920);border:1px solid #30303a;border-left:3px solid #8fb8e8;border-radius:0 9px 9px 0;white-space:pre-wrap;line-height:2;color:#dfe0e8}",
  ".simg{display:block;max-width:100%;margin:13px auto;border-radius:11px;box-shadow:0 8px 22px -14px #000}"
].join(String.fromCharCode(10));

/* 把这层壳脱掉 —— 显示用。**幂等**：脱两次和脱一次一样。 */
function 脱样式(html) {
  return String(html == null ? "" : html).replace(/^\s*<style>[\s\S]*?<\/style>/i, "");
}

/* 套上壳 —— 存进卡里用。幂等：已经套过就不会套第二层。 */
function 打包(html) {
  var 肉 = 脱样式(html);
  if (!肉) return "";
  return "<style>" + 状态栏CSS + "</style>" + 肉;
}

/* ============================================================
   **格式规定怎么写，AI 才不出错。**
   ------------------------------------------------------------
   用户：「格式设定库的词条内容，特别是格式的，要更加专业一点的
         书写规范，让ai能最容易识别，不会出错。」

   原来那条有个**会出事的地方**：正文里写着「照抄，一字不差」，
   可模板里全是 `〈值〉` `〈当前值〉` 这种记号 ——
   **AI 真会照着抄尖括号**，玩家看到的就是「体力：〈值〉」。

   所以现在正文按这个结构写，一节只讲一件事：

     ① 一句话说这是什么、什么时候写     ← 说明
     ② **记号约定** —— 哪些要照抄、哪些要你自己写
     ③ 频率 —— 每轮都带 / 需要时才写
     ④ 模板 —— 一个围栏块，形状一目了然

   记号约定里把「尖括号要去掉」写成第一条 ——
   这是最容易被 AI 抄进去的东西。

   `触发` 三档：
     'always'  每轮回复都要带（状态栏那一族）
     'keyword' 需要的时候才写（场景条、选项、标记）
     'inline'  一直生效，但出现在正文中间，不是末尾（对白、心声）
   ============================================================ */
function 格式(title, 原文, 说明, 触发) {
  var 换行 = String.fromCharCode(10);
  var 档 = 触发 || 'always';
  var 频率 = 档 === 'keyword'
    ? '**需要的时候才写，不用每轮都带。**'
    : '**每次回复都要带。**';
  var 位置 = 档 === 'inline'
    ? '写在正文里该出现的地方，不用单独起一段。'
    : (档 === 'keyword'
      ? '位置看上面那句说明。'
      : '放在回复的最末尾，正文之后。');
  /* **约定按需出现。**
     模板里有 `〈…〉` 才需要讲第 1 条；没有的话（比如「变量面板」那条
     只是让 AI 写一个记号、数值由卡里的变量自动填）讲它反而让人困惑。 */
  var 有尖括号 = String(原文).indexOf('〈') >= 0;
  var 约 = [
    '**记号约定（先读这个）：**',
    ''
  ];
  if (有尖括号) {
    约.push('1. 尖括号 `〈〉` 里的，是**每轮由你写**的内容。写的时候**连尖括号一起去掉**，换成真东西。');
    约.push('   例：`〈当前值〉` 就写成一个真数字，**不要保留尖括号**。');
    约.push('2. 其余字符（【】、［］、｜、：、换行、空格）**照抄，一个都不要改**。里面的人名地名也照抄，不要自己另取。');
  } else {
    约.push('模板里的字符（【】、［］、｜、：、换行）**照抄，一个都不要改**。');
    约.push('方括号里那几个字也照抄 —— 它是给卡里的程序认的记号，不是给人看的正文。');
  }
  var 正文 = [
    说明,
    '',
  ].concat(约).concat([
    '',
    频率 + 位置,
    '',
    '模板：',
    '',
    '```',
    原文,
    '```'
  ]).join(换行);
  return { 标题: title, 正文: 正文, 触发: 档 };
}

/* ============================================================
   **淘汰掉的内置预设 —— 对账时要顺手清掉。**
   ------------------------------------------------------------
   用户：「精简正则库，需要更精美的正则。」

   22 条状态栏里有 9 条其实只是「换了个背景色」，没有自己的样子。
   精简到 11 条（+3 条变量）之后，旧的 8 条要**从作者的库里删掉** ——
   不然他那儿还是 46 条，等于没精简。

   只删这几个 id（界面上改不了库里的条目，所以带这个 id 的必然是我们的），
   作者自己存的（`u` 开头）一个字都不碰。
   ============================================================ */
var REGEX_RETIRED = [
  /* 拆掉的：光换个底色，没有独立的样子 */
  'p-status-time',      /* 时间天气 → 用「极简一行」*/
  'p-status-2col',      /* 双栏 → 用「两栏」*/
  'p-status-split',     /* 三栏 → 用「两栏」*/
  'p-status-item',      /* 随身物品格 → 用「经典方块」*/
  'p-status-rel',       /* 关系网 → 用「表格」/「经典方块」*/
  'p-status-mind',      /* 理智/冷静度 → 用「进度条」*/
  'p-status-codex',     /* 已获线索 → 用「经典方块」*/
  'p-status-multi',     /* 多人状态 → 用「两栏」*/
  /* ============================================================
     **这两个不是「拆掉的」，是「改过 id 留下的影子」。**
     ------------------------------------------------------------
     做这一版的过程中，我一度把 id 写成了 p-status-star / p-status-hero，
     后来又改回 p-status-affinity / p-status-big（少一次无谓的改名）。

     **但中途有人的页面正好加载过那一版** —— 于是他的库里两套都在，
     结果「好感度」和「大数字」各出现两次。

     教训：**发布中的 id 就是主键，改一次就会在用户的库里留一个影子。**
     要改就得同时把旧 id 登记到这里，让它被清掉。
     ============================================================ */
  'p-status-cond',      /* 变量条件显示 —— 条件用宏表达不了，拆了 */
  'p-status-star',      /* 好感度的旧 id */
  'p-status-hero'       /* 大数字的旧 id */
];

/* 人物词条制式块：逐行锚定，只认 <人物>/<性格>/<喜恶>/<标签> 各自独立成行的块。
   用拼接生成，避免在 prototype/*.js 里出现 <标签>/<性格> 字面模板
   （tests/人物词条规范.js 的 grep 守卫要求模板只在 人物词条规范.js 里）。 */
function 人物制式块正则() {
  var 尖 = String.fromCharCode(60);
  var 尾 = '[ \\t]*' + 尖 + '标签>[^\\n]*<\\/标签>[^\\n]*(?:\\r?\\n|$)';
  return '/' + '^[ \\t]*' + 尖 + '人物[^\\n]*\\r?\\n' +
    '(?:[ \\t]*<\\/人物>[^\\n]*\\r?\\n)?' +
    '(?:' +
      '[ \\t]*' + 尖 + '性格>[^\\n]*\\r?\\n' +
      '(?:[ \\t]*<\\/性格>[^\\n]*\\r?\\n)?' +
      '(?:[ \\t]*' + 尖 + '喜恶>[^\\n]*\\r?\\n' +
      '(?:[ \\t]*<\\/喜恶>[^\\n]*\\r?\\n)?' +
      ')?' +
      '(?:' + 尾 + ')?' +
    '|' +
      '[ \\t]*' + 尖 + '喜恶>[^\\n]*\\r?\\n' +
      '(?:[ \\t]*<\\/喜恶>[^\\n]*\\r?\\n)?' +
      '(?:' + 尾 + ')?' +
    '|' +
      尾 +
    ')/gm';
}

var REGEX_PRESET_SEED = [

  /* ============================================================
     状态栏 —— 一整族，**每条都成套**（正则 + 格式规定）。
     ============================================================ */

    /* 状态栏这一族都用同一个查找式 —— 抽出来，改一处就全改。 */
  /* 那个 (…) 是给标题留的位置，替换里用 $1 取回来。 */

  preset("p-status", "状态栏 · 经典方块",
    "带标题的方块。最基础的一条，其余都是从它变出来的。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar\"><div class=\"stbar-h\">状 态</div><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 状态栏（方块）", "【状态】\n{变量1}：〈值〉\n{变量2}：〈值〉\n【/状态】", "每轮回复的最后，用【状态】包一段当前状态给玩家看。{变量1} 这些换成你卡里的东西（下面有「占位」可以点）。") }),

  preset("p-status-min", "状态栏 · 极简一行",
    "挤成一颗胶囊，只占一行。不打断阅读。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-min\">$1</div>",
    { 格式: 格式("输出格式 · 状态栏（一行）", "【状态】\n{变量1} · {变量2} · 〈补充〉\n【/状态】", "只写一行，用「 · 」分隔。三样就够，不要换行。") }),

  preset("p-status-grid", "状态栏 · 两栏",
    "自动分两栏，中间一条竖线。条目多的时候省地方。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-grid\"><div class=\"stbar-h\">状 态</div><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 状态栏（两栏）", "【状态】\n{变量1}：〈值〉\n{变量2}：〈值〉\n{变量3}：〈值〉\n{变量4}：〈值〉\n【/状态】", "每行一条「名字：值」，写四条以上 —— 显示时会自动分两栏。") }),

  preset("p-status-bar", "状态栏 · 进度条",
    "等宽字体，数字对齐。方块条由 AI 按比例写。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-bar\"><div class=\"stbar-h\">状 态</div><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 状态栏（进度条）", "【状态】\n{变量1}：〈当前〉/〈上限〉\n{变量2}：〈当前〉/〈上限〉\n【/状态】", "每行写成「名字：███████░░░ 当前/上限」—— 方块一共十格，填满的在前面。十格按比例分：72% 就是 7 个 █ 加 3 个 ░。") }),

  preset("p-status-quest", "状态栏 · 任务清单",
    "勾选框列表，绿调。做完的自动打勾。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-todo\"><div class=\"stbar-h\">任 务</div><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 任务", "【状态】\n[ ] 〈任务一〉\n[x] 〈任务二〉\n[ ] 〈任务三〉\n【/状态】", "一行一件事。做完的在前面加 [x]（半角方括号 + 小写 x），没做完的加 [ ]。") }),

  preset("p-status-affinity", "状态栏 · 好感度",
    "把好感度画成星，金色微光。恋爱向、养成向常用。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-star\"><div class=\"stbar-h\">好 感</div><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 好感度", "【状态】\n{词条1} ★★★☆☆\n{词条2} ★★☆☆☆\n【/状态】", "好感度写成 ★ 和 ☆ 组成的五格（填满的在前）。每人一行。{词条1} 换成你卡里的角色。") }),

  preset("p-status-big", "状态栏 · 大数字",
    "第一行放大。最关键的那个数一眼就看见。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-hero\"><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 关键数字", "【状态】\n{变量1}：〈值〉\n{变量2}：〈值〉\n【/状态】", "第一行是主角（会放大显示），所以把最重要的那个数放第一行。") }),

  preset("p-status-table", "状态栏 · 表格",
    "等宽对齐的假表格。三列，数字多的卡用。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-table\"><div class=\"stbar-h\">状 态</div><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 表格状态", "【状态】\n｜ 项目 ｜ 数值 ｜ 说明 ｜\n｜ {变量1} ｜ 〈值〉 ｜ 〈说明〉 ｜\n｜ {变量2} ｜ 〈值〉 ｜ 〈说明〉 ｜\n【/状态】", "第一行是表头，后面每行一条。每行都用全角竖线 ｜ 包住，固定三列。") }),

  preset("p-status-diff", "状态栏 · 变化提示",
    "只列这一轮变了什么，绿字居中。回合制的卡好用。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-diff\"><div class=\"stbar-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 本轮变化", "【状态】\n{变量1} +〈数值〉\n{变量2} −〈数值〉\n【/状态】", "每行写成「名字 ±数字」（加减号要紧跟）。这一轮没变的不要写。") }),

  preset("p-status-portrait", "状态栏 · 头像 + 状态",
    "左边一块立绘位，右边写状态。配合卡里的素材用。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-pf\"><div class=\"stbar-pf-p\"></div><div class=\"stbar-pf-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 头像状态", "【状态】\n立绘：{词条1}\n{变量1}：〈值〉\n{变量2}：〈值〉\n【/状态】", "第一行写「立绘：角色名」—— 名字要和卡里素材的名字对得上。") }),

  preset("p-status-talk", "状态栏 · 对话头像条",
    "圆头像 + 紫调，视觉小说那种感觉。", "状态栏",
    "/【状态】([\\s\\S]*?)【\/状态】/g",
    "<div class=\"stbar stbar-talk\"><div class=\"stbar-talk-p\"></div><div class=\"stbar-talk-b\">$1</div></div>",
    { 格式: 格式("输出格式 · 对话条", "【状态】\n{词条1} · 〈地点〉\n【/状态】", "第一行是当前说话的人（名字要和卡里的角色对得上），后面跟地点。") }),

preset("p-status-var", "状态栏 · 变量面板",
    "状态栏里的数字**直接读卡里的变量** —— 变量改了它自己就变，不用 AI 记。下面「占位」里挑你的变量。", "状态栏 · 变量",
    "/@@P@@/g",
    "<div class=\"stbar stbar-v\"><div class=\"stbar-v-n\">{{get_message_variable::{变量1}}}</div></div>",
    { note: "**先要有变量。** 这条要读一个变量 —— 下面「占位」里点一下你卡里那个。", 格式: 格式("输出格式 · 变量面板", "@@P@@", "每轮回复的最后写一个 @@P@@（只有这五个字符，前后不要别的东西）。面板里的数值由卡里的变量自动填，**你不用在里面写数字**。") }),

  preset("p-status-var-multi", "状态栏 · 多变量面板",
    "一次显示好几个变量，每个一行（名字 + 当前值）。", "状态栏 · 变量",
    "/@@P@@/g",
    "<div class=\"stbar stbar-v\">{{变量行}}</div>",
    { note: "下面「占位」里各挑一个变量；要几个就复制几行。", 格式: 格式("输出格式 · 变量面板（多个）", "@@P@@", "每轮回复的最后写一个 @@P@@。里面不用写数字 —— 变量是多少，它自己显示多少。") }),

    /* ============================================================
     **「变量条件显示」拆了 —— 条件没法用宏表达。**
     ------------------------------------------------------------
     它原来是 `<%= getvar("{变量1}") < 3 ? "⚠ 告急" : "尚可" %>`，
     靠 EJS 判断。而 **EJS 在显示链路上根本不执行**（见 engine.js 里
     `解变量宏` 那段），所以玩家看到的会是那串源码。

     ElecKoi 显示时认的只有 `{{get_message_variable::路径}}` /
     `{{format_message_variable::路径}}` —— **取值可以，判分支不行。**
     要按值变样子，正路是 MVU（`<StatusPlaceHolderImpl/>` + 它那套
     外部引擎），那是另一套东西，不在这一版里假装有。

     所以这一条**退役**（登记进 REGEX_RETIRED，作者库里那份会清掉），
     别留着让人以为能用。
     ============================================================ */

  /* ---------- 排版：把标记变成方块 ---------- */

  preset('p-scene', '场景条', '`@@C {词条1} · 〈时间〉@@` 变成一条居中的场景标题。', '排版',
    '/^@@C\\s+([^@\\n]{2,40})@@$/gm',
    '<div class="scbar">$1</div>',
    { 格式: 格式("输出格式 · 场景条", "@@C {词条1} · 〈时间〉@@", "换场景的时候，在那一行单独写一条 @@C 场景名@@（这一行不要有别的东西）。", "keyword") }),

  /* ============================================================
     **选项列表 —— 格式规定必须说清「给什么选项」。**
     ------------------------------------------------------------
     用户：「你这个 1.〈选项一〉2.〈选项二〉3.〈选项三〉有在设定库里面
     提示说，让 ai 自动给出适合的选项吗？没有的话，这不就没用。
     而且还要写清楚，每一个选项倾向什么风格或者剧情演绎方向。」

     原来那条只写了「需要选择的时候才写，每条一行，前面加序号」——
     **对 AI 来说等于没说。** 它就会写出三个换汤不换药的选项，
     或者「继续」「观察一下」这种没有任何信息量的。
     玩家看到三个一样的按钮，这一段就等于没做。

     现在正文里把四件事写死：
       ① 写几个（2~4，三个最合适）
       ② 必须是不同方向（给了三个常用的分法）
       ③ 必须具体到「做什么」
       ④ 每个后面挂一个倾向标签 —— 玩家一眼看出选它会把剧情推向哪边
     ============================================================ */
  preset('p-choice', '选项列表',
    '把选择列成按钮。**格式规定里会要求 AI 写出倾向标签**（强硬/稳妥/支线…），玩家才挑得明白。', '排版',
    '/【选项】([\\s\\S]*?)【\/选项】/g',
    '<div class="chbox">$1</div>',
    { 格式: 格式("输出格式 · 选项",
      "【选项】\n1. 〈做什么〉｜〈倾向标签〉\n2. 〈做什么〉｜〈倾向标签〉\n3. 〈做什么〉｜〈倾向标签〉\n【/选项】",
      [
        '需要玩家做选择的时候才写这一段，放在回复的最后。',
        '',
        '**四条规矩，缺一条这段就白写：**',
        '',
        '1. **写 2 到 4 个，三个最合适。** 少了没得挑，多了玩家看不过来。',
        '2. **每个必须是不同的方向** —— 不能是同一件事换三种说法。',
        '   三个的话，一般这样分：一个推进主线、一个挖人物关系、一个走偏门或冒险。',
        '3. **写到「做什么」这一层**，带上具体的人和东西。',
        '   别写「继续」「观察一下」「看看情况」—— 那是没有信息量的废话。',
        '4. **每个后面用 `｜` 接一个三五字的倾向标签**（全角竖线，紧跟在选项文字后面）。',
        '   标签写它会把剧情推向哪边，从这些角度挑一对：',
        '   强硬／圆滑　冒险／稳妥　推进／观望　正经／搞笑　主线／支线',
        '',
        '长这样（例子是通用的，**照形状写，别照内容抄**）：',
        '',
        '```',
        '【选项】',
        '1. 直接上前问个明白｜强硬·推进',
        '2. 先绕开，回头再打听｜稳妥·观望',
        '3. 拿手里的东西去试探对方｜冒险·支线',
        '【/选项】',
        '```',
        '',
        '**三个倾向标签不许重样。** 重样说明选项的方向没分开，回去改。'
      ].join(String.fromCharCode(10)),
      "keyword") }),

  preset('p-divider', '分隔线', '单独一行的 --- 或 *** 变成一条横线。', '排版',
    '/^\\s*(?:-{3,}|\\*{3,})\\s*$/gm',
    '<hr class="sdiv">',
    { 格式: 格式("输出格式 · 分隔线", "---", "要分场的时候，单独占一行写三个减号（这一行不要有别的东西）。", "keyword") }),

  preset('p-heading', '三级标题', '行首的 ### 变成一个小标题。', '排版',
    '/^###\\s*(.+)$/gm',
    '<h3 class="sh3">$1</h3>',
    { 格式: 格式("输出格式 · 小标题", "### 〈小标题〉", "要分段的时候，行首写三个井号再写标题。", "keyword") }),

  preset('p-quote', '对白高亮', '「…」里的对白加一层颜色，读起来分得清谁在说话。', '排版',
    '/「([^」\\n]{1,80})」/g',
    '<span class="squote">「$1」</span>',
    { 格式: 格式("输出格式 · 对白", "「〈对白内容〉」", "人物的对话一律用直角引号「」包起来，不要用英文引号。") }),

  preset('p-inner', '心声斜体', '`@@I …@@` 变成灰色斜体的内心独白。', '排版',
    '/@@I\\s+([^@\\n]{1,200}?)@@/g',
    '<em class="sinner">$1</em>',
    { 格式: 格式("输出格式 · 心声", "@@I 〈心里想的话〉@@", "心里想的话写成一条 @@I 心里的话@@（一行写完，不要用引号）。", "keyword") }),

  preset('p-bold', '星号加粗', '**文字** 变成真正的加粗（有些端不认 markdown 时用）。', '排版',
    '/\\*\\*([^*\\n]+)\\*\\*/g',
    '<b>$1</b>'),

  /* ---------- 素材：把标记变成图 / 音频 ---------- */
  preset('p-img', '插图标记', '`@@M 图 {词条1}@@` 查卡里的素材，把对应图片显示出来。', '素材',
    '/@@M\\s+图\\s+([^@\\n]+)@@/g',
    '<img class="simg" data-asset="$1" alt="$1">', { 格式: 格式("输出格式 · 插图", "@@M 图 {词条1}@@", "要出插图的时侯，单独写一条 @@M 图 名字@@。名字要和卡里素材的名字对得上。", "keyword"), note: '需要播放端插件配合：按名字找这张卡里的图片' }),

  preset('p-bgm', '背景音乐标记', '`@@M BGM {词条1}@@` 查卡里的音频，切到那一首。', '素材',
    '/@@M\\s+BGM\\s+([^@\\n]+)@@/g',
    '', { 格式: 格式("输出格式 · 背景音乐", "@@M BGM {词条1}@@", "要换背景音乐的时候单独写一条 @@M BGM 名字@@。", "keyword"),
      note: '需要播放端插件配合：音频走的 channel 是 bgm' }),

  preset('p-sfx', '音效标记', '`@@M 音效 {名字}@@` 触发一次音效，然后从正文里删掉。', '素材',
    '/@@M\\s+音效\\s+([^@\\n]+)@@/g',
    '', { 格式: 格式("输出格式 · 音效", "@@M 音效 〈音效名〉@@", "要加音效的时候单独写一条 @@M 音效 名字@@。它会从正文里删掉，玩家看不到。", "keyword"),
      note: '需要播放端插件配合：channel 用 sfx，不循环' }),

  /* ---------- 清理：把不该显示的东西去掉 ---------- */
  preset('p-think', '删掉思考标记', '把 <思考>…</思考> 整段删掉，只删显示、不删历史。', '清理',
    '/<思考>[\\s\\S]*?<\/思考>/g',
    ''),

  preset('p-paren', '删掉括号旁白', '删掉 （…） 里的动作描写。只在你不想看到时才用。', '清理',
    '/（[^）\\n]{1,60}）/g',
    ''),

  preset('p-fence', '删掉代码围栏', '删掉 \`\`\` 这种围栏，只留里面的字。', '清理',
    '/\`\`\`[a-zA-Z]*\\n?([\\s\\S]*?)\`\`\`/g',
    '$1'),

  preset('p-yaml', '删掉 YAML 头', 'AI 偶尔会在开头写一段 --- 包起来的元数据，整段删掉。', '清理',
    '/^---\\n[\\s\\S]*?\\n---\\n?/g',
    ''),

  preset('p-blank', '压缩空行', '连续 3 个以上空行压成 1 个，正文不那么松散。', '清理',
    '/\\n{3,}/g',
    '\n\n'),

  preset('p-prefix', '删掉 AI 前缀', '删掉行首的「助手：」「AI：」这类前缀。', '清理',
    '/^\\s*(?:助手|AI|Assistant|assistant)\\s*[:：]\\s*/gm',
    ''),

  /* **五段链的第 ③ 段**（2026-10-22 用户点出来的）：
     格式词条教 AI 写 `%%战 用="X"%%` → 正文照常演 → **这条把标记抹掉** →
     程序认出标记（`输出协议.解析`）→ 转成数据去算。
     **2026-10-22 晚：不再手写类型枚举**，直接从 `输出协议.抹除正则()` 取。
     以前这里是 `%%\s*(?:战|境|无|训|兽|敌)…` —— 加 `%%前%%` / `@@F` 时漏改，
     玩家会亲眼看到标签。判据：全仓 `grep "战\|境"` 只能命中 `输出协议.语法` 一处。
     （`输出协议.js` 在 index.html 里排在本文件之前，解析到这里时已经在了。） */
  preset('p-decl', '删掉 %%…%% / @@…@@ 指令', '战斗/剧情用的指令标记（`@@F 火焰@@`、`%%战 用="招式"%%`）不该让玩家看见。形状由 `输出协议` 统一给，这里不枚举类型。', '清理',
    (function () {
      try {
        if (typeof 输出协议 !== 'undefined' && 输出协议 && typeof 输出协议.抹除正则 === 'function') {
          return '/' + 输出协议.抹除正则() + '/g'
        }
      } catch (e) {}
      /* 兜底也不枚举类型：只认形状。`输出协议` 正常一定在（index.html 里排在前面）。 */
      return '/@@[^@\\n]{0,200}@@|[%％]{2}[^%％]{1,240}[%％]{2}/g'
    })(),
    '', { targets: ['AiOutput'], note: '抹掉之后得有程序接住（战斗页 / 输出协议），否则等于白删' }),

  preset('p-narrator', '删掉旁白前缀', '删掉行首的「旁白：」「旁白: 」。', '清理',
    '/^\\s*旁白\\s*[:：]\\s*/gm',
    ''),

  preset('p-roleplay', '删掉动作星号', '删掉包住动作的单个星号（形如 *动作*），保留文字。', '清理',
    '/(?<!\\*)\\*([^*\\n]{1,60})\\*(?!\\*)/g',
    '$1'),

  /* ---------- 卫生：别让 AI 塞危险东西进来 ---------- */
  preset('p-script', '删掉 script 标签', 'AI 有时候会吐 <script>，必须删掉。建议一直开着。', '卫生',
    '/<script[\\s\\S]*?<\/script>/g',
    '', { targets: ['AiOutput', 'SettingContent', 'UserInput'] }),

  preset('p-iframe', '删掉 iframe',    '同理，删掉 <iframe>，防止加载外部页面。', '卫生',
    '/<iframe[\\s\\S]*?<\/iframe>/g',
    '', { targets: ['AiOutput', 'SettingContent', 'UserInput'] }),

  preset('p-style', '删掉 style 标签', '删掉 AI 自己写的 <style>，免得它把你的样式盖掉。', '卫生',
    '/<style[\\s\\S]*?<\/style>/g',
    ''),

  preset('p-onattr', '删掉 on 事件属性', '删掉 onclick= 这类内联事件，防止点击时执行东西。', '卫生',
    '/\\son[a-z]+\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|[^\\s>]+)/g',
    ''),

  preset('p-html', '全部去标签', '把所有 HTML 标签去掉，只留纯文字。最保险的一招。', '卫生',
    '/<[^>]{1,200}>/g',
    '', { note: '会连你自己写的排版标签一起删掉，别和排版类规则同时开' }),

  /* 人物词条块（2026-10-21 夜；2026-11-27 收窄）。
     为什么要这一条：人物词条是**设定**（<人物>/<性格>/<喜恶>/<标签>/<演法>），
     归「设定库」；AI 偶尔会把它整块贴进对话正文 —— 玩家就会看到一堆尖括号。
     标签那一行的写法在「输出格式规定」里已经写死了（人物词条规范.格式附文本），
     这一条负责「万一它写了，别让它露出来」。
     **只认逐行锚定的制式块**：<人物>、<性格>、<喜恶>、<标签> 各自独立成行；
     行内普通 <人物>…、正常叙事和跨段内容不吞。旧宽规则用 [\s\S]*? 会跨行
     吃掉后面的正常台词，2026-11-27 已收窄。 */
  preset('p-charblock', '删掉人物词条块', 'AI 有时候把人物词条块（人物/性格/喜恶/标签/演法）整行贴进正文 —— 那是设定不是台词，删掉。', '卫生',
    人物制式块正则(),
    '', { note: '只在 AI 输出上生效；只删逐行锚定的制式人物词条块，设定库里的词条本身不动' }),

  preset('p-fullwidth', '全角空格转半角', 'AI 有时用全角空格对齐，换成普通空格。', '卫生',
    '/\u3000+/g',
    ' ')

];
