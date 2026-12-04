/* ============================================================
   data.js · 占位卡（**空的**）+ 预设标签
   ------------------------------------------------------------
   这是「还没连上服务端时」的占位 —— 页面启动时先拿它渲染，
   `STORE.boot()` 一拿到 `/api/state` 就整份换掉。

   **它必须是空的。** 原来这里塞着 16 条「星尘物语」：
     · 服务器没起时，作者看到一张他没见过的小说设定
     · 直接双击 index.html 也一样
     · 而且这个文件随包发给别人
   （同一类毛病以前出过一次：卡名写死之后「清空」清不掉它，
     所以 `name` 那会儿已经被清空了。条目是漏网的那一半。）

   真的卡只有一个来源：`/api/state`。
   测试要用的那份在 `tests/fixture-card.js`（不随包发）。
   ============================================================ */

var CARD = {
  cardId: '',
  name: '',
  scene: { location: '', participants: [] },
  turn: 0,
  storyTime: 0,
  entries: []
};

/* 运行时状态：S / 最近触及轮次 / 最近触及剧情时间。
   同样空着 —— 真值从 /api/state 来。 */
var RUNTIME = {};

/* 下面三份是界面自己的清单（预设标签、关系类型、方向），和卡无关。 */
/* 预设标签 */
var PRESETS = [
  { id:'person',  label:'主要角色', board:'entity',  sub:'person_main', importance:7,  flags:['always','stateful','public'] },
  { id:'npc',     label:'次要角色', board:'entity',  sub:'person_minor',importance:4,  flags:['keyword','public'] },
  { id:'item',    label:'关键道具', board:'entity',  sub:'item_key',    importance:7,  flags:['keyword','stateful','public'] },
  { id:'place',   label:'地点',     board:'entity',  sub:'place',       importance:4,  flags:['keyword','public'] },
  { id:'org',     label:'组织',     board:'entity',  sub:'org',         importance:4,  flags:['keyword','public'] },
  { id:'ongoing', label:'正在发生', board:'event',   sub:'main',        importance:7,  flags:['always','progress','public'] },
  { id:'side',    label:'支线',     board:'event',   sub:'side',        importance:4,  flags:['keyword','progress','public'] },
  { id:'history', label:'往事',     board:'event',   sub:'history',     importance:4,  flags:['keyword','public'] },
  { id:'lore',    label:'背景设定', board:'concept', sub:'rule',        importance:4,  flags:['keyword','public'] },
  { id:'secret',  label:'核心秘密', board:'concept', sub:'secret',      importance:10, flags:['ondemand','restricted'] },
  { id:'extra',   label:'路人甲',   board:'entity',  sub:'ambient',     importance:0,  flags:['keyword','public'] },
  { id:'stub',    label:'占位登记', board:null,      sub:null,          importance:0,  flags:['keyword','stub'] }
];

/* FLAG_GROUPS / TRIGGER_FLAGS / VIS_FLAGS / TRAIT_FLAGS 都搬到 engine.js 了
   —— 制作器和运行端插件要共用同一份，不能各写一个 */

/* 关系类型表 —— 一律用白话，括号里写清楚谁指谁 */
var LINK_TYPES = [
  /* ============================================================
     **每条关系带一个「方向」**
     ------------------------------------------------------------
     语义方向指的是：这条设定是**施加者**还是**承受者**。

       out（它对别人）   它出现在那件事里 / 它持有那个东西 …
                          —— 「它」是主语，箭头从这里射出去

       in（别人对它）    那件事牵扯到它 / 它被那个人知道 …
                          —— 「它」是宾语，箭头射向这里

     为什么要分：混在一个下拉条里的时候，**看不出来你在建的是哪种**。
     选了「它出现在那件事里」却挑一个人名当目标 —— 逻辑上不通，
     但下拉条里一点提示都没有。分开之后方向变成第一个决定，
     类型列表也跟着短一半。
     ============================================================ */
  { id: 'participates_in', dir: 'out', label: '它出现在那件事里', who: '人物 / 物品 → 事件' },
  { id: 'introduced_in',   dir: 'out', label: '它在那一幕出场',   who: '人物 / 物品 → 事件' },
  { id: 'instance_of',     dir: 'out', label: '它属于那个概念',   who: '实体 → 概念' },
  { id: 'part_of',         dir: 'out', label: '它是那个的一部分', who: '概念 → 概念 / 组织 → 组织' },
  { id: 'causes',          dir: 'out', label: '它导致了那件事',   who: '事件 → 事件' },
  { id: 'located_in',      dir: 'out', label: '它在那个地方',     who: '人 / 组织 / 物品 → 地点' },
  { id: 'owns',            dir: 'out', label: '它持有那个东西',   who: '人物 → 物品' },
  { id: 'knows_about',     dir: 'out', label: '它知道那件事',     who: '人物 → 事件 / 概念' },
  { id: 'afflicts',        dir: 'out', label: '它作用在那个人身上', who: '概念 → 人物' },
  { id: 'foreshadows',     dir: 'out', label: '它在暗示那件事',   who: '事件 → 秘密 / 概念' },
  { id: 'witnessed_by',    dir: 'out', label: '它目睹了那件事',   who: '地点 → 事件' },
  { id: 'depicts',         dir: 'out', label: '它画的是那个地方', who: '物品 → 地点' },

  { id: 'caused_by',       dir: 'in',  label: '它是那件事引起的', who: '概念 / 事件 → 事件' },
  { id: 'involves',        dir: 'in',  label: '那件事牵扯到它',   who: '事件 → 人 / 组织' },
  { id: 'known_by',        dir: 'in',  label: '它被那个人知道',   who: '秘密 → 人物' },
  { id: 'belongs_to',      dir: 'in',  label: '它归那个人 / 组织管', who: '人物 / 物品 → 组织' },
  { id: 'guarded_by',      dir: 'in',  label: '它由那个人守着',   who: '物品 / 地点 → 人物' },
  /* ------------------------------------------------------------
     **这一条是给「变量」用的。**
     变量页的「谁改它」写出来是
       「铜钥匙」让 门的锁 设为 false
     —— 那是一条实打实的关联，但它既不是"它导致了那件事"（那是事件用的），
     也不是"它作用在那个人身上"（那是人物用的）。
     所以给它一个自己的类型，补连线的时候才不会乱贴标签。
     ------------------------------------------------------------ */
  { id: 'changes_state',   dir: 'out', label: '它改变了那个东西的状态', who: '人物 / 物品 / 事件 → 会变的东西（变量）' },

  /* 兜底：分不清方向的时候用。**放在 out 里** —— 数据里的边是从这条射出去的。 */
  { id: 'relates_to',      dir: 'out', label: '就是有关系（兜底）', who: '分不清时用这个' }
];

/* 方向的两个选项 —— 界面上先选这个，再选具体类型 */
var LINK_DIRS = [
  { id: 'out', mark: '→', label: '它在指着别人',
    hint: '它对别人做了什么、它属于什么、它在哪儿' },
  { id: 'in',  mark: '←', label: '别人在指着它',
    hint: '它被谁管着、被谁守着、被那件事牵扯到' }
];

/* linksOfDir / linkLabel 删了 —— 只服务已删的关系编辑器。 */


/* CONTENT_MODES / EJS_ROLES / contentModeOf / ejsRoleOf 也搬到 engine.js 了 */
