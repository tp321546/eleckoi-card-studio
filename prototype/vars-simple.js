/* ============================================================
   vars-simple.js · 变量的可视化模式
   ------------------------------------------------------------
   用户要的：「类似于游戏窗口，作者输入名称或选择前面制卡界面已经
   做好的物品等词条，给他们选择标签（已经做好词条了的就可以在这里
   跳过），然后再根据前面制卡页面添加的一些物品道具人物等模块，
   进行一些更详细的设定，比如添加对应的简单图标，可以让作者自己选，
   做几个条件方框，每次满足什么条件，变量如何改变，做成简单的形式，
   然后系统根据这些自行生成变量的代码文本。」

   ============================================================
   **先回答「变量真的能进卡吗」「怎么才牢靠」**
   （这两个是查 ElecKoi 源码得出的，不是猜的）
   ============================================================

   ① **能进卡。** 导出时会带 variable_config，里面有：
        schema_code    —— 一份 **Zod 校验代码**（作者的）
        objects        —— 变量组（可嵌套）
        variables      —— 一个个变量，带 type / default_value /
                          description / update_rule / read_mode
        initial_state  —— 初始值

   ② **牢靠靠三层，一层比一层硬：**

        ┌─ read_mode: 'required'
        │    每轮必读。AI 的清单里会有一条 required_variables，
        │    「本回合必须逐项读取」—— 这是它跑不掉的。
        │
        ├─ update_rule（作者写的更新规则）
        │    AI 每次读这个变量都会看到它（eleckoi_read_variables 会
        │    连 description + update_rule 一起返回）。
        │    所以规则写得具体 = 每次都提醒一遍。
        │
        └─ schema_code（Zod）—— **这是硬闸**
             变量工具里那句逐字是：
               「作者 Zod 校验失败时状态不改变」
             也就是说 AI 就算写错格式，**状态根本不会变**，
             它自己会看到 validation_error 然后重试。

     **本页生成的「条件方框」两样都产出**：
        · 给人看的规则文本 → update_rule
        · 给机器把关的约束   → 收紧 schema_code
     这样「模型忘了」和「模型乱写」是两道不同的防线。

   ③ **EJS 用得上，但只能读、不能写。**
      ElecKoi 给 EJS 的沙箱里只有这些（renderEjsController 逐字）：
        getvar / getLocalVar / getMessageVar / variables / stat_data
        getwi（读别的设定条目的正文）
        matchChatMessages / _（lodash）/ lastMessageId / lastUserMessage
      **一个写变量的函数都没有。** 改值只有一条路：
        AI 调 eleckoi_apply_variable_patch
      （这是设计如此 —— 每轮能跑代码改状态的话，卡就不可复现了。）

      所以分工是：
        **EJS = 展示**（把变量渲染成状态栏、把数值算成文字）
        **条件方框 = 更新**（生成规则给 AI，让它调 patch）
   ============================================================ */

/* ============================================================
   模板库：一个游戏里最常见的几样
   ------------------------------------------------------------
   用户点名要的：道具、关键任务道具、经验、技能、等级。

   每套模板给：类型、默认值、图标、说明、以及**一组已填好的条件方框**。
   条件方框是重点 —— 那才是「牢靠」的来源。
   ============================================================ */
/* ============================================================
   重名检测
   ------------------------------------------------------------
   **重名的变量会被静默丢掉一个。**

   变量名就是导出时 schema 里的键：
     z.object({"剧情开关": …, "剧情开关": …})
   JS 对象字面量里重复的键**后者覆盖前者** —— 于是第一个变量
   在 AI 那边根本不存在，而界面上两个都好好摆着，没人知道。

   初始值也一样：变量初始值() 里是 init[v.title] = …，同一个道理。

   所以只要有两个**启用着的**变量同名，就在卡片上红着脸说出来。
   ============================================================ */
/* ============================================================
   **重名只算「同一个组下面」的。**
   ------------------------------------------------------------
   用户：「哪些重复的特性，可以给作者提示。」

   原来这个函数只比 title，不看组 —— 于是 `队伍1/名字` 和
   `队伍2/名字` 被当成重名，警告写着「导出时只会留下一个」。

   **那是错的。** 变量名进的是**树**里的键：

     队伍状态.队伍1.名字
     队伍状态.队伍2.名字        ← 不同位置，各存各的

   实测（宝可梦那张卡 120 个变量）：导出后
     队伍1.等级 = 95   队伍2.等级 = 94
     schema 里「名字」出现 7 次，同名不同组各有一份。

   真正会丢值的只有**同一个组下面同名的** —— 那才是同一个键。
   所以这里按 objectId 分。
   ============================================================ */
function 重名变量(名, 对象id) {
  var t = String(名 || '').trim();
  if (!t) return [];
  return VARS.variables.filter(function (x) {
    if (x.enabled === false) return false;
    if (String(x.title || '').trim() !== t) return false;
    /* 没给组就只按名字找（调用方要的是「一共几个同名的」那种时候） */
    if (对象id === undefined) return true;
    return (x.objectId || '') === (对象id || '');
  });
}

function 重名提示(v) {
  var 同 = 重名变量(v.title, v.objectId);
  if (同.length < 2) return '';
  return '<div class="vc2-dup">⚠ 这个组里还有 ' + (同.length - 1) + ' 个变量也叫「' + esc(v.title) + '」—— ' +
    '同一组下同名的<b>导出时只会留下一个</b>（那才是同一个键）。' +
    '名字在不同组下可以一样（队伍1/名字 和 队伍2/名字 是两回事）。</div>';
}


var VAR_TEMPLATES = {
  /* ============================================================
     **每个模板都挂在制卡页的哪个大模块、哪个细项下面** ——
     就是 BOARDS 里那些（entity / event / concept 和它们的 subs）。
     这样「加变量」和「做词条」用同一套分类，不用记两遍。

     用户点名的：经验值、技能、等级、生命、体力、属性 ——
     都在 concept / power（力量体系 ⚡）下面。

     hot: true  = 常用，摆成一排横条标签，点一下就加
     其余的     = 收进三大模块的下拉里（放不下）
     ============================================================ */

  /* ---------------- 实体 ---------------- */
  item: {
    label: '道具', icon: '📦', type: 'number', def: '0',
    board: 'entity', sub: 'item_plain', hot: true,
    desc: '身上有多少个',
    conds: [
      { when: '玩家捡到或拿到它', op: 'delta', value: '1' },
      { when: '玩家用掉一个', op: 'delta', value: '-1' }
    ]
  },
  keyitem: {
    label: '关键道具', icon: '🗝', type: 'boolean', def: 'false',
    board: 'entity', sub: 'item_key', hot: true,
    desc: '是不是拿到了（剧情钥匙，有或没有）',
    conds: [
      { when: '玩家拿到它', op: 'set', value: 'true' },
      { when: '玩家把它交出去或弄丢', op: 'set', value: 'false' }
    ]
  },
  money: {
    label: '钱', icon: '💰', type: 'number', def: '0',
    board: 'entity', sub: 'item_plain',
    desc: '手头有多少',
    conds: [
      { when: '玩家拿到钱', op: 'delta', value: '（多少）' },
      { when: '玩家花掉钱', op: 'delta', value: '-（多少）' }
    ]
  },
  equip: {
    label: '装备', icon: '🗡', type: 'boolean', def: 'false',
    board: 'entity', sub: 'item_key',
    desc: '身上是不是带着它',
    conds: [
      { when: '玩家装备上它', op: 'set', value: 'true' },
      { when: '玩家把它卸下或丢了', op: 'set', value: 'false' }
    ]
  },
  alive: {
    label: '还在场吗', icon: '👤', type: 'boolean', def: 'true',
    board: 'entity', sub: 'person_main',
    desc: '这个人在不在场 / 还活着吗',
    conds: [
      { when: '这个人离场、死了或失踪', op: 'set', value: 'false' },
      { when: '这个人重新出现', op: 'set', value: 'true' }
    ]
  },
  bond: {
    label: '好感度', icon: '💗', type: 'number', def: '0',
    board: 'entity', sub: 'person_minor',
    desc: '这个人对你的好感有多少',
    conds: [
      { when: '玩家做了让对方高兴的事', op: 'delta', value: '5' },
      { when: '玩家做了让对方不高兴的事', op: 'delta', value: '-5' }
    ]
  },
  where: {
    label: '现在在哪', icon: '📍', type: 'string', def: '',
    board: 'entity', sub: 'place',
    desc: '此刻人在什么地方',
    conds: [
      { when: '玩家换了个地方', op: 'set', value: '（新地点）' }
    ]
  },

  /* ---------------- 事件 ---------------- */
  /* ============================================================
     🏳 旗标（2026-10-19 用户点名）
     ------------------------------------------------------------
     「变量」页「常用」那一排加一颗旗标：点一下直接建一个布尔变量，
     初值 false，名字先给占位「旗_新旗标」，并选中它让作者马上改名字。
     同名撞车自动加 _2 / _3。建完导图「记录 · 置位旗标」下拉与门槛
     「需旗标」下拉立刻能选到它（都读同一份 VARS.variables）。
     ============================================================ */
  flagquick: {
    label: '旗标', icon: '🏳', type: 'boolean', def: 'false',
    board: 'event', sub: 'main', hot: true,
    namePrefix: '旗_新旗标',
    desc: '「这件事发生过没有」的开关；一次性事件靠它防重复结算',
    conds: [
      { when: '这件事第一次发生了', op: 'set', value: 'true' }
    ]
  },
  flag: {
    label: '剧情开关', icon: '🚩', type: 'boolean', def: 'false',
    board: 'event', sub: 'main', hot: true,
    desc: '这件事发生了没有',
    conds: [
      { when: '这件事发生了', op: 'set', value: 'true' },
      { when: '这件事被推翻或撤销了', op: 'set', value: 'false' }
    ]
  },
  progress: {
    label: '进度', icon: '🎯', type: 'number', def: '0',
    board: 'event', sub: 'main',
    desc: '这条线走到百分之多少了',
    conds: [
      { when: '往前推进一步', op: 'delta', value: '10' }
    ]
  },
  step: {
    label: '到了哪一步', icon: '📌', type: 'string', def: '',
    board: 'event', sub: 'side',
    desc: '现在卡在哪个环节',
    conds: [
      { when: '事情推到了下一个环节', op: 'set', value: '（新环节）' }
    ]
  },
  clock: {
    label: '过了多久', icon: '⏳', type: 'number', def: '0',
    board: 'event', sub: 'history',
    desc: '从开头到现在过了多少天（或小时）',
    conds: [
      { when: '剧情里过了一天', op: 'delta', value: '1' }
    ]
  },
  ended: {
    label: '结束了吗', icon: '✅', type: 'boolean', def: 'false',
    board: 'event', sub: 'done',
    desc: '这条线是不是已经完结了',
    conds: [
      { when: '这条线彻底收尾', op: 'set', value: 'true' }
    ]
  },

  /* ---------------- 概念 · 力量体系 ---------------- */
  level: {
    label: '等级', icon: '🎖', type: 'number', def: '1',
    board: 'concept', sub: 'power', hot: true,
    desc: '现在几级',
    conds: [
      { when: '经验够了、该升一级', op: 'delta', value: '1' },
      { when: '被降级、封印或掉境界', op: 'delta', value: '-1' }
    ]
  },
  exp: {
    label: '经验值', icon: '✨', type: 'number', def: '0',
    board: 'concept', sub: 'power', hot: true,
    desc: '攒了多少经验',
    conds: [
      { when: '玩家完成一件有分量的事', op: 'delta', value: '10' },
      { when: '玩家做出关键选择且成功', op: 'delta', value: '50' }
    ]
  },
  hp: {
    label: '生命', icon: '❤', type: 'number', def: '100',
    board: 'concept', sub: 'power', hot: true,
    desc: '还剩多少（归零就失去行动能力，别偷偷回满）',
    conds: [
      { when: '受伤', op: 'delta', value: '-20' },
      { when: '休息或治疗', op: 'delta', value: '20' }
    ]
  },
  stamina: {
    label: '体力', icon: '⚡', type: 'number', def: '100',
    board: 'concept', sub: 'power', hot: true,
    desc: '还剩多少力气',
    conds: [
      { when: '剧烈运动或长时间赶路', op: 'delta', value: '-15' },
      { when: '睡了一觉或吃饱休息过', op: 'delta', value: '60' }
    ]
  },
  skill: {
    label: '技能', icon: '⚔', type: 'array', def: '',
    board: 'concept', sub: 'power', hot: true,
    desc: '已经学会的技能名单（会一项就加一项）',
    conds: [
      { when: '玩家学会一项新技能', op: 'push', value: '（技能名）' },
      { when: '技能被废掉或忘了', op: 'del', value: '（技能名）' }
    ]
  },
  attr: {
    label: '属性', icon: '🧬', type: 'array', def: '力量, 敏捷, 智慧, 体质',
    board: 'concept', sub: 'power', hot: true,
    desc: '这个世界有哪些属性（名字自己定，想加就加）',
    conds: [
      { when: '玩家开辟了一项新属性', op: 'push', value: '（属性名）' },
      { when: '某项属性不适用了', op: 'del', value: '（属性名）' }
    ]
  },
  skillpt: {
    label: '技能点', icon: '🔹', type: 'number', def: '0',
    board: 'concept', sub: 'power',
    desc: '还剩几点可以分配',
    conds: [
      { when: '升级或完成事件给了技能点', op: 'delta', value: '1' },
      { when: '花掉一点', op: 'delta', value: '-1' }
    ]
  },

  /* ---------------- 概念 · 其他 ---------------- */
  ruleon: {
    label: '规矩生效了吗', icon: '📐', type: 'boolean', def: 'false',
    board: 'concept', sub: 'rule',
    desc: '这条世界规则现在是不是起作用',
    conds: [
      { when: '条件满足、规矩开始生效', op: 'set', value: 'true' },
      { when: '条件不成立、规矩失效', op: 'set', value: 'false' }
    ]
  },
  secretopen: {
    label: '秘密揭开了吗', icon: '🔓', type: 'boolean', def: 'false',
    board: 'concept', sub: 'secret',
    desc: '玩家知不知道这件事',
    conds: [
      { when: '玩家知道了真相', op: 'set', value: 'true' },
      { when: '真相又被盖回去了', op: 'set', value: 'false' }
    ]
  },
  /* 2026-10-29 · Q67：删掉了模板 `fame`（board: `concept` / sub: `culture`，
     desc 是「别人怎么看你」）。
     理由：作者问「这个社会属性到底有什么用」，查完全仓 —— **没有任何公式读它**。
     它只活在名字表 + 状态栏一格 + 这个默认变量里，等于「填了也不会发生任何事」。
     真正管「别人怎么看你」的是 `底子.名望话`（名声点 → 档，中立档不出字），
     那才是有系统的那个；这一格是历史遗留，删了不欠任何东西。
     别为了保住这个名字再造一个空系统。 */
  text: {
    label: '一段文字', icon: '📝', type: 'string', def: '',
    board: 'concept', sub: 'theme',
    desc: '会变的一句话',
    conds: [
      { when: '这件事有了明确的说法', op: 'set', value: '（写成一句话）' }
    ]
  }
};

/* 能选的图标（图标是给作者自己看的，不进卡 —— 卡里没有这个字段） */
var VAR_ICONS = ['📦','🗝','✨','⚔','🎖','❤','🚩','📝','💰','🧪','🔑','📜','🕯','⚗','🎣','🧭','⛵','🌊','🔥','❄','⚡','🌙','⭐','🎭','🎯','🗺','🧰','💎','🍞','💊','🏹','🗡','🛡','👑','👤','👥','🐾','🏛','📍','🌫','🎵','⏳','🔒','🔓','✅','❗','❓'];
/* ============================================================
   VC_OPS / 值形状说明 / genRuleFromConds
   ------------------------------------------------------------
   **这三样搬到 engine.js 了。**

   为什么搬 —— 那是在补一个真 bug：
   导出（projectVariablesCore）走的是 effectiveRule()，
   而它原来只看 writers（详细模式那套旧机制），**压根不看 v.conds**。
   所以条件方框生成的规则，界面上显示得好好的，**一个都没进卡**。
   （实测：11 个变量里有 7 个的 update_rule 是空的。）

   规则生成和导出判定必须用同一份代码，所以挪进引擎。
   界面照样调 genRuleFromConds，名字没变。
   ============================================================ */

/* ============================================================
   从模板加一个变量
   ============================================================ */
function 唯一变量名(基, objectId) {
  基 = String(基 || '').trim() || '新变量';
  var 域 = objectId == null ? '' : String(objectId);
  var 名 = 基, n = 2;
  var 有 = function (x) {
    return (typeof VARS !== 'undefined' && VARS.variables || []).some(function (v) {
      if (!v) return false;
      var 项域 = v.objectId == null ? '' : String(v.objectId);
      return 项域 === 域 && String(v.title || '').trim() === x;
    });
  };
  while (有(名)) { 名 = 基 + '_' + n; n++ }
  return 名;
}
function 加模板变量(键, 名字) {
  var t = VAR_TEMPLATES[键];
  if (!t) return;
  var v = newVarItem();
  v.title = 名字 || 唯一变量名(t.namePrefix || t.label, v.objectId);
  v.type = t.type;
  v.defaultValue = t.def;
  v.description = t.desc;
  v.icon = t.icon;
  v.kind = 键;
  /* 条件是**深拷**过来的 —— 共用一份的话，改一个变量的条件，
     所有同模板的变量都会跟着变。 */
  v.conds = t.conds.map(function (c) { return { when: c.when, op: c.op, value: c.value } });
  /* **必读。** 用户要的就是「不会轻易被模型忘掉」——
     而 required 是唯一能保证「每轮它都看得见」的档。
     （on_demand 的变量要 AI 主动去翻，那正是会忘的那类。） */
  v.readMode = 'required';
  /* 记着哪个模块的下拉开着 —— 加完会重绘，不记就要重新点开。 */
  if (!t.hot) VAR_MOD_OPEN = t.board;
  /* ============================================================
     **加到最上面，不是最下面。**
     ------------------------------------------------------------
     用户：「变量添加，不应该添加到最下面，应该是添加到最上面，
            让制作者看得到。」

     加在末尾的话，变量一多、要往下翻好久才看得到新加的那个 ——
     点一下跟没反应一样。（本来想用 push 之后滚到底，
     但那还是让人往下找；加到顶上是**它自己出现在眼前**。）
     ============================================================ */
  VARS.variables.unshift(v);
  vSaveVars();
  render();
  /* **复用详细模式那个「亮出新加的行」** —— 它已经做了滚动 + 闪烁 +
     把光标落到名字框（加一条本来就是要给它起名）。
     自己再写一个只会两套行为各走各的。 */
  亮出新加的行('[data-vidx="0"]');
  /* **要返回它。** 下面「从词条建变量」还要往它身上写 fromEntry，
     而现在它不再固定在末尾了，不能再按 VARS.variables.length-1 取。 */
  return v;
}


/* ============================================================
   从制卡页做好的词条建变量
   ------------------------------------------------------------
   用户：「输入名称或者选择前面制卡界面已经做好的物品等词条，
          给他们选择标签（已经做好词条了的就可以在这里跳过）」

   **「已经做好词条的可以跳过」是什么意思** ——
   那条词条本身已经写了正文，AI 读设定就知道它是什么了。
   这里不需要再写一遍「它是什么」，只要做**它的状态**：
   有几个、拿到了没有。

   所以从词条建的变量，名字直接用词条标题（这样 AI 一眼对得上），
   说明那栏自动指向那条设定，而不是复述一遍。
   ============================================================ */
function 从词条建变量(short, 类型) {
  var e = byShort(short);
  if (!e) return;
  /* 已经建过同名的就别再建（同一条词条点两次不该出两个变量） */
  var 已有 = VARS.variables.filter(function (v) { return v.fromEntry === short })[0];
  if (已有) { window.alert('「' + e.title + '」已经有变量了 —— 在下面能找到。'); return }
  var 键 = 类型 || ((e.board === 'entity' && e.sub === 'item_key') ? 'keyitem' : 'item');
  /* **用返回值，不要按末尾取。** 现在是加在最上面的（unshift）。 */
  var v = 加模板变量(键, e.title);
  if (!v) return;
  v.fromEntry = short;
  /* **说明那栏指向词条，不复述。** 复述的话两处内容会各改各的，
     时间一长必定对不上 —— 而 AI 会同时看到两份，更乱。 */
  v.description = '设定库里有「' + e.title + '」的正文，这里只管它现在是几个 / 有没有';
  v.updateRuleManual = false;   /* 让它跟着条件方框走 */
  vSaveVars();
  render();
}

/* ============================================================
   渲染：可视化模式
   ============================================================ */
function renderVarsSimple(app, resolver) {
  var h = '';
  /* 重名是硬伤 —— 汇总放页顶，一眼看到全部（不用往下滚一条条找）。 */
  if (typeof 重名汇总 === 'function') h += 重名汇总();

  /* ============================================================
     加变量
     ------------------------------------------------------------
     用户：「加一个变量这一模块的底色颜色要加深，突出。」
           「可以结合前面制卡里面三大模块里面的东西子模块进行添加，
             常见的做成横条标签，放不下的做成三个大模块的下拉菜单。」

     所以分两层：
       常用   → 一排横条标签，点一下就加
       全部   → 按**制卡页那三大模块**收进下拉里，组内再按细项分
                （就是 BOARDS 里 entity/event/concept 和它们的 subs，
                  「做词条」和「加变量」用同一套分类，不用记两遍）

     ============================================================
     **下面折叠里必须是「全的」，一样都不能少。**
     ------------------------------------------------------------
     用户：「下面的子模块必须保证齐全，不能少，哪怕在上面添加了
            常用，下面折叠里面的也不能消失。」

     我第一版按 hot 过滤过 —— 常用过的不在下拉里出现（怕重复）。
     那是错的：常用的那些**就不在下面了**，等于被搬走了。
     现在下拉收该模块的**全部**模板，常用的在上面和下面各有一份。
     ============================================================ */
  h += '<div class="vsec vadd"><div class="vsec-h">加一个变量' +
    '<span>点一下就加好了，下面再改细节</span></div>';

  var 全部 = Object.keys(VAR_TEMPLATES);
  var 常用 = 全部.filter(是常用);

  h += '<div class="vadd-hot"><em>常用</em>';
  if (!常用.length) {
    h += '<span class="vadd-none">还没有常用的 —— 下面每个模板右边有个 ☆，' +
      '点它就放到这一排，随时能点。</span>';
  }
  常用.forEach(function (k) { h += 模板按钮(k, true) });
  h += '</div>';

  h += '<div class="vadd-mods">';
  ['entity', 'event', 'concept'].forEach(function (bk) {
    var B = BOARDS[bk];
    if (!B) return;
    /* **该模块的全部**，不排除常用的 —— 上面加了常用，这里也还在。 */
    var 这模块 = 全部.filter(function (k) { return VAR_TEMPLATES[k].board === bk });
    if (!这模块.length) return;
    h += '<details class="vmod"' + (VAR_MOD_OPEN === bk ? ' open' : '') +
      ' data-vmod="' + bk + '">' +
      '<summary style="color:var(--bd-' + bk + ')">' +
      '<i class="fold-caret" aria-hidden="true"></i>' +
      '<span class="dot" style="background:var(--bd-' + bk + ')"></span>' +
      esc(B.label) + '<span class="count">' + 这模块.length + '</span></summary>';
    Object.keys(B.subs).forEach(function (sk) {
      var 这组 = 这模块.filter(function (k) { return VAR_TEMPLATES[k].sub === sk });
      if (!这组.length) return;
      var 小图标 = B.subs[sk].icon || '·';
      h += '<div class="vmod-sub"><em>' + 小图标 + ' ' + esc(B.subs[sk].label) + '</em>';
      这组.forEach(function (k) { h += 模板按钮(k, true) });
      h += '</div>';
    });
    h += '</details>';
  });
  h += '</div>';

  var 模板说明展开 = document.querySelector('#studio-variable-template-guide')?.open;
  h += '<details class="studio-inline-disclosure" id="studio-variable-template-guide"' + (模板说明展开 ? ' open' : '') +
    '><summary>模板与读法</summary><div class="vtpl-note">加完可以在下面改名字、图标、条件。' +
    '「读法」默认是<b>必读</b> —— 每轮 AI 都看得见，这是「不会被忘掉」的关键。<br>' +
    '<b>属性</b>那种「名字你自己定、想加就加」的，做成列表写进去就行（逗号隔开）；' +
    '每个属性要单独记数值的话，点几次<b>数字</b>、分别改名字。</div></details>';
  h += '</div>';

  /* ---------- 变量卡片 ---------- */
  if (!VARS.variables.length) {
    h += '<div class="md-empty">还没有变量。可使用模板、词条或卡内识别添加变量。</div>';
  }
  VARS.variables.forEach(function (v, i) {
    h += 变量卡(v, i, resolver);
  });

  var 识别 = typeof 认变量面板 === 'function' ? 认变量面板() : '';
  var 改名 = typeof AI改名面板 === 'function' ? AI改名面板() : '';
  if (识别 || 改名) {
    var 识别展开 = document.querySelector('#studio-variable-import-tools')?.open;
    h += '<details class="studio-inline-disclosure" id="studio-variable-import-tools"' + (识别展开 ? ' open' : '') +
      '><summary>从卡内识别和整理变量</summary>' + 识别 + 改名 + '</details>';
  }
  h += 从词条面板();
  return h;
}
/* ============================================================
   「从词条里挑」那个面板
   ------------------------------------------------------------
   列出制卡页里**适合当变量**的词条 —— 物品、人物、地点这些。
   已经建过变量的划掉（用户说「已经做好词条了的就可以在这里跳过」）。
   ============================================================ */
function 从词条面板() {
  var 能当变量的 = (CARD.entries || []).filter(function (e) {
    /* 代码条目不是「东西」，是逻辑 —— 拿它当变量没意义 */
    if (e.board === 'concept' && e.sub === 'code') return false;
    return true;
  });
  if (!能当变量的.length) return '';
  var 已建 = {};
  VARS.variables.forEach(function (v) { if (v.fromEntry) 已建[v.fromEntry] = true });
  var h = '<div class="vsec"><div class="vsec-h">从制卡页的词条加' +
    '<span>它是什么已经写在词条里了 —— 这里只做「它现在是几个/有没有」</span>' +
    qtip('vsel-about', '为什么要有这个',
      '设定库的条目写的是<b>它是什么</b>（铜钥匙是一把磨得发亮的铜钥匙）。' +
      '那是固定事实，写一次就够。<br><br>' +
      '但玩家会<b>拿到它、用掉它、把它弄丢</b> —— 那部分是会变的，' +
      '得做成变量。从词条建变量时，名字直接用词条标题，' +
      '这样 AI 一眼能把「设定里的铜钥匙」和「变量里的铜钥匙」对上。') +
    '</div>';
  h += '<div class="vpick">';
  能当变量的.forEach(function (e) {
    var 建过 = !!已建[e.short];
    h += '<button class="vpick-b' + (建过 ? ' done' : '') + '" data-vpick="' + esc(e.short) + '"' +
      (建过 ? ' title="已经有变量了"' : ' title="点一下给它建一个变量"') + '>' +
      '<i>' + ((BOARDS[e.board] && BOARDS[e.board].subs[e.sub] && BOARDS[e.board].subs[e.sub].icon) || '·') + '</i>' +
      '<span>' + esc(e.title) + '</span>' +
      (建过 ? '<em>已有</em>' : '') +
      '</button>';
  });
  h += '</div></div>';
  return h;
}

/* ============================================================
   一张变量卡
   ------------------------------------------------------------
   从上到下：图标 → 名字 → 类型 → 条件方框 → 生成的规则（可展开看）
   ============================================================ */
/* ============================================================
   模板按钮 / 初始量控件
   ============================================================ */

/* 哪个大模块的下拉是开着的。
   加完一个变量会重绘，不记着的话每次都要重新点开。 */
var VAR_MOD_OPEN = '';

/* ============================================================
   常用：可以自己钉
   ------------------------------------------------------------
   用户：「或者给个添加，让作者自己能添加常用的子模块在最上面，
          随时能点。」

   内置的 hot 只是默认值；作者能加也能去掉：
     add —— 自己加进常用的
     del —— 把内置的那个从常用里去掉

   两条分开记，效果是「没动过的跟着内置走，动过的按作者的意思来」。

   **钉不钉不影响下面下拉的完整性** —— 那只决定它上不上那一排。
   ============================================================ */
var VARPIN_KEY = 'eleckoi.varpins';
var 钉记忆 = null;

function 读钉() {
  if (钉记忆) return 钉记忆;
  钉记忆 = { add: {}, del: {} };
  try {
    var o = JSON.parse(localStorage.getItem(VARPIN_KEY) || '{}') || {};
    钉记忆 = { add: o.add || {}, del: o.del || {} };
  } catch (e) {}
  return 钉记忆;
}

function 是常用(k) {
  var t = VAR_TEMPLATES[k];
  if (!t) return false;
  var m = 读钉();
  if (m.del[k]) return false;
  return !!t.hot || !!m.add[k];
}

function 换钉(k) {
  var t = VAR_TEMPLATES[k];
  if (!t) return;
  var m = 读钉();
  if (是常用(k)) {
    delete m.add[k];
    /* 内置的要去掉得记一笔 —— 不然下次读又是「内置 = 常用」 */
    if (t.hot) m.del[k] = true;
  } else {
    delete m.del[k];
    m.add[k] = true;
  }
  /* 是「你怎么看」，不是「卡是什么」—— 存本地，不写进卡 */
  try { localStorage.setItem(VARPIN_KEY, JSON.stringify(m)) } catch (e) {}
}

function 模板按钮(k, 带星) {
  var t = VAR_TEMPLATES[k];
  if (!t) return '';
  var 钉 = 是常用(k);
  return '<button class="vtpl-b" data-vtpl="' + k + '" title="' + esc(t.desc || t.label) + '">' +
    '<i>' + t.icon + '</i><span>' + t.label + '</span>' +
    (带星
      ? '<b class="vtpl-pin' + (钉 ? ' on' : '') + '" data-vpin="' + k + '" title="' +
        (钉 ? '从上面那排「常用」里拿掉（下面这个还在）' : '放到上面那排「常用」，随时能点') +
        '">' + (钉 ? '★' : '☆') + '</b>'
      : '') +
    '</button>';
}

/* ============================================================
   初始量：控件跟着**数据类型**走
   ------------------------------------------------------------
   用户：「变量也要进行变量数据类型的划分⋯⋯初始量数字的可以自己
   填写，但是否的需要做个下拉菜单选择，防止出错。文字，列表，也是
   一样，需要规范的就规范。包括数字，里面不允许填写其他字符，
   只允许数字。或者不用下拉菜单，给个错误提示也行。」

   所以：
     是/否 → 下拉（就两个值，选不可能选错）
     数字  → 数字键盘 + 校验（填了别的就红着脸说出来）
     列表  → 提示用逗号隔开
     文字  → 随便填
   ============================================================ */
function 初值控件(v, i, 样式) {
  var 值 = String(v.defaultValue == null ? '' : v.defaultValue);
  var 名 = 'data-vv-def="' + i + '" aria-label="初始量"';
  var 类 = 样式 || 'vc2-def';
  /* 卡片作者钉死了候选项时，初始量只能从这几项里选。 */
  if (v.固定选项 !== undefined) {
    var cs = v.固定选项;
    var 错 = '<span class="' + 类 + '" ' + 名 + '>固定选项配置有误，需为非空数组，且元素同为文字或同为有限数字</span>';
    if (v.type !== 'string' && v.type !== 'number') return 错;
    if (!Array.isArray(cs) || !cs.length) return 错;
    var 数字 = null;
    for (var k = 0; k < cs.length; k++) {
      var c = cs[k];
      if (typeof c !== v.type) return 错;
      if (typeof c === 'string') {
        if (!c.trim()) return 错;
        if (数字 === true) return 错;
        数字 = false;
      } else if (typeof c === 'number') {
        if (!isFinite(c)) return 错;
        if (数字 === false) return 错;
        数字 = true;
      } else {
        return 错;
      }
    }
    var 当前 = 数字 === true ? (值.trim() ? Number(值) : NaN) : 值;
    var 命中 = cs.indexOf(当前);
    var 选 = '<select class="' + 类 + '" ' + 名 + '>';
    if (命中 < 0) 选 += '<option value="" disabled selected>请选择有效选项</option>';
    for (var j = 0; j < cs.length; j++) {
      var 项 = esc(String(cs[j]));
      选 += '<option value="' + 项 + '"' + (命中 === j ? ' selected' : '') + '>' + 项 + '</option>';
    }
    return 选 + '</select>';
  }
  if (v.type === 'boolean') {
    var 真 = 一个变量的值(v);
    return '<select class="' + 类 + '" ' + 名 + '>' +
      '<option value="false"' + (真 ? '' : ' selected') + '>否</option>' +
      '<option value="true"' + (真 ? ' selected' : '') + '>是</option></select>';
  }
  if (v.type === 'number') {
    return '<input class="' + 类 + ' num" type="number" step="any" inputmode="decimal" ' + 名 +
      ' value="' + esc(值) + '" placeholder="只填数字">';
  }
  if (v.type === 'array') {
    return '<input class="' + 类 + '" ' + 名 + ' value="' + esc(值) + '" placeholder="用逗号隔开，比如：剑, 盾, 药">';
  }
  return '<input class="' + 类 + '" ' + 名 + ' value="' + esc(值) + '" placeholder="一段文字">';
}

/* 类型和值对不上就说出来。
   **导出本身是安全的**（引擎里 isNaN 的会落成 0、不认识的布尔落成 false），
   但作者得知道要改，不然他填的东西被悄悄改掉才叫难受。 */
function 初值问题(v) {
  var s = String(v.defaultValue == null ? '' : v.defaultValue).trim();
  if (v.type === 'number' && s && !/^-?\d+(\.\d+)?$/.test(s)) {
    return '数字类型只能填数字（现在是「' + s + '」）';
  }
  if (v.type === 'boolean' && s && !/^(true|false|1|0|是|否)$/i.test(s)) {
    return '是/否类型只能填 true 或 false（现在是「' + s + '」）';
  }
  return '';
}

/* 换了类型就把初始量修成那个类型认得的值。
   不修的话，一个「数字 40」被改成「是/否」之后，值还是 40 ——
   界面上看着没事，导出的却是坏的。 */
function 修初值(v) {
  if (!v) return v;
  var s = String(v.defaultValue == null ? '' : v.defaultValue).trim();
  if (v.type === 'boolean') {
    v.defaultValue = /^(true|1|是|yes|on|有)$/i.test(s) ? 'true' : 'false';
  } else if (v.type === 'number') {
    v.defaultValue = /^-?\d+(\.\d+)?$/.test(s) ? s : '0';
  } else if (v.type === 'array') {
    /* 已经是 JSON 数组的就摊平；本来就是逗号分隔的就留着 */
    if (/^\[/.test(s)) {
      try {
        var a = JSON.parse(s);
        if (Array.isArray(a)) v.defaultValue = a.map(function (x) { return String(x) }).join(', ');
      } catch (e) {}
    }
  }
  return v;
}


/* ============================================================
   变量 → 条件 → 条目：三件事连起来
   ------------------------------------------------------------
   用户：「变量→条件→条目，这在变量建立的时候就要有这些选择，
          比如变量触发 ejs 的生成。需要联动，毕竟 ejs 可以依赖
          变量输出不同的内容，产生不同的效果。」

   所以在变量卡里直接能配 —— 不用跑去「动态条目」页从头建。
   **建出来自动设成「按需查询」**，因为那是 EJS 唯一能跑起来的
   触发方式（「常驻」不会被渲染，「关键词触发」的关键词会被清空）。
   ============================================================ */

/* 这个变量被哪些条目的正文引用了 —— 认 getvar("名字") 这种写法 */
/* 这个变量被哪些条目的正文引用了 —— 认 getvar("名字") 这种写法。

   **原来是一条变量扫一遍全表。** 用户：「有些卡会出现 2000 个条目。」
   120 个变量 × 2000 条 = 24 万次正文扫描（每篇五千字），
   实测变量页 2275 ms —— 光这一处就占了 56%。

   现在反过来：**扫一遍所有正文，把引号里的名字全捞出来建索引。**
   2000 次扫描，不是 24 万次。

   判据和原来**逐字一致**：原来查的是
     b.indexOf('"' + 名 + '"') >= 0 || b.indexOf("'" + 名 + "'") >= 0
   也就是「这个名字以**完整的引号对**形式出现」。
   捞出 `"名字"` 这种整块、再去掉引号比对 —— 等价的。
   （`"abc名字"` 两边都不算命中：引号不在名字紧左边。）
   tests/40-scale.js 里有一条拿老写法对账。 */
var __引用索引 = null, __引用索引条 = null, __引用索引长 = -1, __引用索引变量数 = -1;

function 重建引用索引() {
  var m = Object.create(null);
  var 条 = CARD.entries || [];
  var 引号串 = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/g;
  for (var i = 0; i < 条.length; i++) {
    var b = String(条[i].body || '');
    if (!b) continue;
    /* EJS 标签边界插入换行，阻止普通文案引号跨标签吞掉真实 getvar 参数；非模板文本仍按原引号规则扫描 */
    b = b.replace(/<%[\s\S]*?%>/g, function (s) { return '\n' + s + '\n'; });
    引号串.lastIndex = 0;
    var mm;
    while ((mm = 引号串.exec(b))) {
      var k;
      try {
        k = mm[1].charAt(0) === '"' ? JSON.parse(mm[1]) : mm[1].slice(1, -1).replace(/\\(['\\])/g, '$1');
      } catch (e) {
        continue;
      }
      if (!m[k]) m[k] = [];
      /* 同一条里出现两次只记一次 —— 原来 filter 也是这个行为 */
      if (m[k][m[k].length - 1] !== 条[i]) m[k].push(条[i]);
    }
  }
  __引用索引 = m;
  __引用索引条 = 条;
  __引用索引长 = 条.length;
  __引用索引变量数 = (VARS.variables || []).length;
}

function 清引用索引() { __引用索引 = null; }

function 变量被哪些条目用(名) {
  if (!名) return [];
  var 条 = CARD.entries || [];
  /* 变量数也算进来 —— 新加一个变量可能正好被某条引用着 */
  if (__引用索引 === null || __引用索引条 !== 条 || __引用索引长 !== 条.length ||
      __引用索引变量数 !== (VARS.variables || []).length) 重建引用索引();
  var 中 = __引用索引[String(名)];
  if (中 === undefined) { 重建引用索引(); 中 = __引用索引[String(名)]; }
  return 中 || [];
}

/* 专用卡（GAL / 宝可梦能力）才走 EJS 值片段；普通卡显示玩家面板。 */
function 是专用变量卡() {
  return 是GAL卡() ||
    window.战斗包?.判能力({模式:window.CARDINFO?.战斗模组?.模式})?.模式 === 'pokemon';
}

/* 从变量生成一条动态条目，然后跳过去让作者写正文 */
function 从变量建条目(v, 式) {
  if (!v || !String(v.title || '').trim()) return;
  if (式 === '显示' && !是专用变量卡()) {
    打开变量的玩家面板(v);
    return;
  }
  var 名 = String(v.title).trim();
  var 基 = 名 + (式 === '条件' ? '·条件' : '·状态栏');
  var 用 = 基, n = 2;
  while ((CARD.entries || []).some(function (e) { return e.title === 用 })) { 用 = 基 + ' ' + n; n++ }
  /* 两个动作都走模板页的片段生成器：条件取条件片段，显示取值片段。
     显示路径也按变量所在的组取，不能再拿标题手拼裸名。 */
  var 片段 = 变量片段(v, 式 === '条件' ? '条件' : '值');
  if (!片段) return;
  var 正文 = (式 === '条件')
    ? 片段
    : ('【' + 名 + '】' + 片段 + '【/' + 名 + '】');
  var 摘要 = (式 === '条件')
    ? ('「' + 名 + '」的值满足条件时提供内容')
    : ('显示「' + 名 + '」这个变量的值');
  var 建 = STORE.create('concept', 'code', {
    id: '', short: '', title: 用, board: 'concept', sub: 'code', importance: 5,
    visibility: 'public', status: null, aliases: [], digest: 摘要,
    body: 正文,
    /* **按需查询** —— EJS 只有这一档真的会跑（见文件头那段说明） */
    flags: ['ondemand', 'public'], links: [], media: [], ovr: {},
    cond: { mode: 'none', keywords: [] },
    content: { mode: 'ejs', role: 'standard' }, scene_anchor: { locations: [], carriers: [] }
  });
  /* 建完跳到制卡页那一条 —— 作者接下来本来就要写正文 */
  if (建 && 建.then) {
    建.then(function (e) {
      if (e && e.short) { try { jumpTo(e.short) } catch (err) {} }
      else { try { render() } catch (err) {} }
    });
  }
}

function 变量卡(v, i, resolver) {
  var 自动 = !v.updateRuleManual;
  /* **显示和导出走同一个函数。**
     原来显示用 genRuleFromConds、导出用 effectiveRule —— 两条路，
     于是出现过「界面上有规则、卡里是空的」。 */
  var 规则 = typeof effectiveRuleUI === 'function' ? effectiveRuleUI(v, resolver) : genRuleFromConds(v, resolver);
  var h = '<div class="vcard2' + (v.enabled === false ? ' off' : '') + '" data-vidx="' + i + '">';

  /* ---- 头：图标 + 名字 + 操作 ---- */
  h += '<div class="vc2-head">';
  h += '<button class="vc2-ico" data-vicon="' + i + '" title="换个图标（只给你自己看，不进卡）">' +
    (v.icon || '·') + '</button>';
  h += '<input class="vc2-name" data-vv-title="' + i + '" value="' + esc(v.title) + '" placeholder="它叫什么">';
  h += '<select class="vc2-type" data-vv-type="' + i + '">';
  [['number', '数字'], ['boolean', '是/否'], ['string', '文字'], ['array', '列表']].forEach(function (t) {
    h += '<option value="' + t[0] + '"' + ((v.type || 'number') === t[0] ? ' selected' : '') + '>' + t[1] + '</option>';
  });
  h += '</select>';
  h += '<button class="vc2-del" data-vv-del="' + i + '" title="删掉这个变量">×</button>';
  h += '</div>';

  /* ---- 第二行：初始量 + 说明 + 读法 ---- */
  /* 用户：「初始量就是初始量，不要写什么一开始是。」 */
  h += '<div class="vc2-row">';
  h += '<label class="vc2-f"><span>初始量</span>' + 初值控件(v, i) + '</label>';
  h += '<label class="vc2-f grow"><span>说明<em>给 AI 看的，一句话</em></span>' +
    '<input data-vv-desc="' + i + '" value="' + esc(v.description || '') + '" placeholder="比如：身上还剩几个"></label>';
  /* **data-vv-read 只放序号，值要从 select 自己读。**
     原来写的是 i + ':required' —— 后半截写死了，于是处理器
     怎么读都是 'required'，**永远切不到「按需」**。
     （而且它挂在 click 上，一松手就 render()，把刚打开的下拉框
       销毁掉，所以还得一直按着鼠标。改法见 app.js 那个 change。） */
  h += '<label class="vc2-f"><span>读法</span>' + 变量读法下拉(v, i) + '</label>';
  h += '</div>';
  h += authorChoicesEditorHTML(v, i);
  /* 类型和值对不上就说出来 —— 用户：「给个错误提示也行」 */
  var 初值毛病 = 初值问题(v);
  if (初值毛病) h += '<div class="vc2-bad">⚠ ' + esc(初值毛病) + '</div>';

  /* 重名要说出来 —— 见上面 重名变量() 那段 */ 
  h += 重名提示(v);

  /* ---- 条件方框 ---- */
  h += '<div class="vc2-conds">';
  h += '<div class="vc2-conds-h">什么时候它会变' +
    qtip('vcond-' + i, '条件方框是干什么的',
      '你在这里写「满足什么条件 → 它怎么变」，' +
      '系统会把它翻译成<b>给 AI 的更新规则</b>（update_rule）。<br><br>' +
      '为什么这样更牢靠：AI 每次读这个变量，' +
      'ElecKoi 都会把这条规则连着一起给它 —— ' +
      '<b>等于每轮提醒一次</b>，而不是开头说一次就算了。<br><br>' +
      '写得越具体越好。写「受伤时减 20」比写「受伤时变少」牢靠得多。') +
    '</div>';
  (v.conds || []).forEach(function (c, ci) {
    h += '<div class="vc2-cond">';
    h += '<span class="vc2-when">当</span>';
    h += '<input class="vc2-cwhen" data-vcond-when="' + i + ':' + ci + '" value="' + esc(c.when || '') + '" placeholder="玩家做了什么 / 发生了什么">';
    h += '<select class="vc2-cop" data-vcond-op="' + i + ':' + ci + '">';
    Object.keys(VC_OPS).forEach(function (k) {
      h += '<option value="' + k + '"' + (c.op === k ? ' selected' : '') + '>' + VC_OPS[k].label + '</option>';
    });
    h += '</select>';
    h += '<input class="vc2-cval" data-vcond-val="' + i + ':' + ci + '" value="' + esc(c.value == null ? '' : c.value) + '" placeholder="多少 / 什么">';
    h += '<button class="vc2-cdel" data-vcond-del="' + i + ':' + ci + '" title="删掉这条">×</button>';
    h += '</div>';
  });
  h += '<button class="vc2-cadd" data-vcond-add="' + i + '">＋ 再加一条条件</button>';
  h += '</div>';

  /* ============================================================
     **然后呢 · 让它去干点事**
     ------------------------------------------------------------
     用户：「变量→条件→条目，这在变量建立的时候就要有这些选择，
            比如变量触发 ejs 的生成。需要联动，毕竟 ejs 可以依赖
            变量输出不同的内容，产生不同的效果。」

     变量自己只是让 AI 知道现在是多少。想让它影响**玩家看到什么**，
     得配一条动态条目 —— 那里才能写条件、写分支。

     所以在变量卡里直接能配。**建出来自动是「按需查询」**
     （EJS 只有那一档真的会跑）。
     ============================================================ */
  /* 按组内完整路径查；取径为空（例如分组已失效）就不查，
     不能回退成 v.title 去误认另一个同名变量。 */
  var 引用路径 = authorVariablePath(v.title, v.objectId, VARS.objects);
  var 用了 = 引用路径 ? 变量被哪些条目用(引用路径) : [];
  h += '<div class="vc2-link">';
  h += '<div class="vc2-link-h">然后呢 · 让它去干点事</div>';
  if (用了.length) {
    h += '<div class="vc2-link-note">已经有 <b>' + 用了.length + '</b> 条在用它：</div>';
    h += '<div class="vc2-link-chips">';
    用了.forEach(function (x) {
      h += '<button class="vc2-chip" data-goto="' + esc(x.short) + '">⚡ ' + esc(x.title) + '</button>';
    });
    h += '</div>';
    h += '<div class="vc2-link-btns">';
    h += '<button class="vc2-mk ghost" data-vmk="' + i + ':条件">再加一条给 AI 的线索</button>';
  } else {
    h += '<div class="vc2-link-btns">';
    h += '<button class="vc2-mk" data-vmk="' + i + ':条件">添加给 AI 的条件线索</button>';
  }
  h += '<button class="vc2-mk" data-vmk="' + i + ':显示">' +
    (是专用变量卡()
      ? '把值告诉 AI'
      : '显示在玩家面板') +
    '</button>';
  if (!是GAL卡() && !是专用变量卡() && (v.type === 'boolean' || v.type === 'number')) {
    h += '<button class="vc2-mk" data-vmk="' + i + ':剧情" title="先进入第四步。有剧情后点连线「改这条线」；没有选项先在第四步点「玩家剧情选择」。示例：铜钥匙数量≥1才显示开门。">去第四步设剧情显示条件</button>';
  }
  h += '</div>';
  h += '</div>';

  /* ---- 生成的规则（可展开） ---- */
  h += '<details class="vc2-gen"><summary>' +
    (自动 ? '系统生成的规则' : '你手写的规则') +
    '<em>AI 每次读这个变量都会看到它</em></summary>';
  if (自动) {
    h += '<pre class="vc2-pre">' + esc(规则) + '</pre>';
    h += '<div class="vc2-gennote">这段是照着上面的条件自动生成的。' +
      '要自己写就点下面那个按钮，改完就不自动了。</div>';
    h += '<button class="rbtn ghost" data-vv-rulemanual="' + i + '">改成我自己写</button>';
  } else {
    h += '<textarea class="vc2-rule" data-vv-rule="' + i + '" rows="6">' + esc(v.updateRule || '') + '</textarea>';
    h += '<button class="rbtn ghost" data-vv-ruleauto="' + i + '">改回自动生成</button>';
  }
  h += '</details>';

  h += '</div>';
  return h;
}
/* ============================================================
   换了条件就重算规则
   ------------------------------------------------------------
   **只在「自动」的时候重算。** 作者手写了规则的话不能覆盖他 ——
   那是他自己斟酌过的字。
   ============================================================ */
function 重整规则(i) {
  var v = VARS.variables[i];
  if (!v) return;
  if (v.updateRuleManual) return;   /* 手写的不动 */
  v.updateRule = genRuleFromConds(v, 变量路解析器(VARS));
}

/* ============================================================
   换图标 —— 弹一个小的选图标面板
   ------------------------------------------------------------
   图标**不进卡**（卡里没有这个字段），纯粹是作者自己看着方便。
   所以它存在本地那份变量数据里就行，不额外处理。
   ============================================================ */
function 换图标(i) {
  var v = VARS.variables[i];
  if (!v) return;
  var 旧 = document.getElementById('ico-mask');
  if (旧 && 旧.parentNode) 旧.parentNode.removeChild(旧);
  var m = document.createElement('dialog');
  m.id = 'ico-mask';
  m.className = 'studio-surface studio-surface--picker studio-variable-icons';
  m.setAttribute('aria-labelledby', 'studio-variable-icon-title');
  m.innerHTML = '<header class="studio-surface__head">' +
    '<h2 class="studio-surface__title" id="studio-variable-icon-title">给「' + esc(v.title || '这个变量') + '」选个图标</h2>' +
    '<form method="dialog"><button type="submit" class="studio-control studio-control--close" id="ico-x" autofocus>取消</button></form></header>' +
    '<div class="studio-surface__body"><p class="studio-surface__summary">这个图标只显示在工作台。</p><div class="ico-grid">' +
      VAR_ICONS.map(function (c) {
        return '<button class="ico-b' + (v.icon === c ? ' on' : '') + '" data-ico="' + c + '">' + c + '</button>';
      }).join('') +
    '</div></div>';
  m.addEventListener('close', function () { m.remove() }, { once: true });
  document.body.appendChild(m);
  m.showModal();
  m.addEventListener('click', function (ev) {
    var t = 命中按钮(ev.target);
    var 选 = t.closest ? t.closest('[data-ico]') : null;
    if (选) {
      v.icon = 选.getAttribute('data-ico');
      /* 图标不进卡，不用 writeRuntimeCard —— 但还是要存，
         不然刷新就回到默认的那个。 */
      vSaveVars();
      m.close();
      render();
      return;
    }
    if (t === m) m.close();
  });
}

/* ============================================================
   固定选项编辑草稿（基础状态）
   ------------------------------------------------------------
   只保存「编辑到一半」的表单状态，不碰 VARS、不碰卡。
   键 = [库, 工程, 变量 id] 的 JSON；无 id 的变量没有草稿键（返回 ''）。
   签名只覆盖 enabled / lines / defaultValue 三项，
   用于判断草稿是否真的和已保存值不同。清空只删当前库/工程的草稿。
   ============================================================ */
var AUTHOR_OPTIONS_DRAFTS = new Map();

function authorOptionsDraftKey(v) {
  if (!v || v.id === undefined || v.id === null || v.id === '') return '';
  var s = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
  return JSON.stringify([(s && s.vault) || '', (s && s.project) || '', v.id]);
}

function authorOptionsDraft(v) {
  var key = authorOptionsDraftKey(v);
  if (!key) return null;
  var d = AUTHOR_OPTIONS_DRAFTS.get(key);
  if (d) return d;
  var 列表 = Array.isArray(v.固定选项) ? v.固定选项 : [];
  d = {
    enabled: v.固定选项 !== undefined,
    lines: 列表.map(function (x) { return String(x); }).join('\n'),
    defaultValue: String(v.defaultValue == null ? '' : v.defaultValue),
    open: false,
    needsReload: false,
    saving: false
  };
  AUTHOR_OPTIONS_DRAFTS.set(key, d);
  return d;
}

function authorOptionsDraftSignature(d) {
  d = d || {};
  return JSON.stringify([
    !!d.enabled,
    String(d.lines == null ? '' : d.lines),
    String(d.defaultValue == null ? '' : d.defaultValue)
  ]);
}

function clearAuthorOptionsDrafts() {
  var s = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
  var vault = (s && s.vault) || '', project = (s && s.project) || '';
  Array.from(AUTHOR_OPTIONS_DRAFTS.keys()).forEach(function (key) {
    var parts;
    try { parts = JSON.parse(key); } catch (e) { return; }
    if (!Array.isArray(parts) || parts.length !== 3) return;
    if (parts[0] === vault && parts[1] === project) AUTHOR_OPTIONS_DRAFTS.delete(key);
  });
}

/* ============================================================
   固定选项编辑器
   ------------------------------------------------------------
   **只出 HTML，不接事件。** 启用 / 保存由调用方绑 data-vopt-* 处理。
   没有固定选项、类型又不是文字/数字的，这一栏没有意义 —— 直接不出。
   ============================================================ */
function authorChoicesEditorHTML(v, i) {
  v = v || {};
  /* 有草稿就从草稿回填；没 id 时按当前变量造一份临时草稿，但不写进 Map */
  var draft = authorOptionsDraft(v);
  if (!draft) {
    draft = {
      enabled: v.固定选项 !== undefined,
      lines: (Array.isArray(v.固定选项) ? v.固定选项 : []).map(function (x) { return String(x); }).join('\n'),
      defaultValue: String(v.defaultValue == null ? '' : v.defaultValue),
      open: false,
      needsReload: false,
      saving: false
    };
  }
  var 有固定 = !!draft.enabled;
  if (!有固定 && v.type !== 'string' && v.type !== 'number') return '';

  /* 按草稿分行，纯空行不当作选项；选项值保留原行文本 */
  var 列表 = String(draft.lines == null ? '' : draft.lines).split('\n').filter(function (s) {
    return String(s).trim() !== '';
  });
  var 当前 = String(draft.defaultValue == null ? '' : draft.defaultValue);
  /* 数字类型按有限 Number 比（'1.0' 与 1 视为同一个值），其余严格比字符串 */
  var 当前数 = (v.type === 'number' && 当前.trim()) ? Number(当前) : NaN;
  var 命中一项 = function (x) {
    if (v.type === 'number') {
      var n = Number(x);
      return isFinite(当前数) && isFinite(n) && n === 当前数;
    }
    return String(x) === 当前;
  };
  var 命中 = 列表.some(命中一项);

  var h = '<details class="vc2-opts"' + (draft.open ? ' open' : '') + '><summary>固定选项</summary>';
  h += '<div class="vc2-optform" data-vopt-form="' + i + '" data-vopt-id="' +
    esc(v.id == null ? '' : v.id) + '">';

  h += '<label class="vc2-optline"><input type="checkbox" data-vopt-enabled' +
    (有固定 ? ' checked' : '') + '> 启用固定选项</label>';

  h += '<label class="vc2-optline"' + (有固定 ? '' : ' hidden') + '><span>可选值</span>' +
    '<textarea data-vopt-lines rows="4" placeholder="一行一个">' +
    esc(draft.lines == null ? '' : draft.lines) +
    '</textarea></label>';

  h += '<label class="vc2-optline"' + (有固定 ? '' : ' hidden') + '><span>默认值</span>' +
    '<select data-vopt-default>' +
    '<option value=""' + (命中 ? '' : ' selected') + '>请选择</option>';
  列表.forEach(function (x) {
    var s = esc(String(x));
    h += '<option value="' + s + '"' + (命中一项(x) ? ' selected' : '') + '>' + s + '</option>';
  });
  h += '</select></label>';

  var 保存字 = draft.saving ? '保存中…' : (draft.needsReload ? '请重新加载后核对' : '保存选项');
  h += '<button class="rbtn" type="button" data-vopt-save="' + i + '"' +
    ((draft.saving || draft.needsReload) ? ' disabled' : '') + '>' + 保存字 + '</button>';
  h += '<span class="vc2-optstatus" data-vopt-status>' +
    (draft.needsReload ? '请重新加载后核对' : '') + '</span>';
  h += '</div></details>';
  return h;
}

/* ============================================================
   固定选项：保存
   ------------------------------------------------------------
   由 data-vopt-save 的点击处理调用。读表单里的三项
   （启用 / 可选值 / 默认值）交给 saveAuthorVariableOptions，
   保存期间冻结控件、防重复提交；只有表单仍指向同一工程、
   同一变量时才回写状态与按钮。
   ============================================================ */
async function saveAuthorOptionsForm(form) {
  if (!form || form.__voptSaving) return;
  var i = Number(form.getAttribute('data-vopt-form')), v = VARS.variables[i];
  var enabled = form.querySelector('[data-vopt-enabled]');
  var lines = form.querySelector('[data-vopt-lines]');
  var def = form.querySelector('[data-vopt-default]');
  var status = form.querySelector('[data-vopt-status]');
  var btn = form.querySelector('[data-vopt-save]');
  if (!v || !enabled || !lines || !def || !btn || btn.disabled) return;
  if (String(form.getAttribute('data-vopt-id')) !== String(v.id)) return;
  var draft = authorOptionsDraft(v), key = authorOptionsDraftKey(v);
  if (!draft || !key || draft.saving || draft.needsReload) return;
  var project = STORE.project, vault = STORE.vault, id = v.id;
  function current() { return form.isConnected && STORE.project === project && STORE.vault === vault && VARS.variables[i] && VARS.variables[i].id === id; }
  var spec = { enabled: enabled.checked, lines: lines.value, defaultValue: def.value };
  draft.enabled = spec.enabled;
  draft.lines = spec.lines;
  draft.defaultValue = spec.defaultValue;
  var signature = authorOptionsDraftSignature(draft);
  var controls = Array.prototype.map.call(form.querySelectorAll('input,textarea,select,button'), function(el) { return {el:el,disabled:el.disabled}; });
  form.__voptSaving = true;
  draft.saving = true;
  controls.forEach(function(x) { x.el.disabled = true; });
  if (status) status.textContent = '保存中…';
  var result;
  try {
    result = await saveAuthorVariableOptions(i, spec);
    if (result && result.ok && current()) document.querySelectorAll('[data-vv-def="' + i + '"]').forEach(function(node) { node.outerHTML = 初值控件(VARS.variables[i], i, node.className); });
    if (current() && status) status.textContent = result && result.ok ? '已保存' : ((result && result.error) || '保存失败');
    if (result && result.ok) {
      if (AUTHOR_OPTIONS_DRAFTS.get(key) === draft && authorOptionsDraftSignature(draft) === signature) AUTHOR_OPTIONS_DRAFTS.delete(key);
    } else if (result && (result.saved || result.conflict)) {
      draft.needsReload = true;
    }
    return result;
  } catch (e) {
    var 已保存 = !!(result && result.ok);
    result = {ok:false,error:((e && e.message) || String(e))};
    if (已保存) { result.saved = true; result.error = '变量已保存，但界面更新失败，请重新加载后核对：' + result.error; }
    if (current() && status) status.textContent = result.error;
    return result;
  } finally {
    draft.saving = false;
    form.__voptSaving = false;
    if (current()) {
      controls.forEach(function(x) { if (x.el.isConnected) x.el.disabled = x.disabled; });
      if (result && (result.saved || result.conflict)) { btn.disabled = true; btn.textContent = '请重新加载后核对'; }
    }
    /* 保存期间页面可能整块重绘：旧表单脱离文档，新表单是按 saving=true
       画出来的，保存按钮会一直禁用、状态停在「保存中…」。只要工程 / 库
       没换、当前索引仍是同一变量，就按活草稿把每个同目标表单的按钮与
       状态补回真实值。saved / conflict 一律要求重新加载后再核对，
       这一步只把按钮置灰，绝不解禁。 */
    var 当前变量 = (typeof VARS !== 'undefined' && VARS.variables) ? VARS.variables[i] : null;
    if (STORE.project === project && STORE.vault === vault && 当前变量 && 当前变量.id === id) {
      var 后续修改 = !!(result && result.ok && AUTHOR_OPTIONS_DRAFTS.get(key) === draft && authorOptionsDraftSignature(draft) !== signature);
      var liveDraft = authorOptionsDraft(当前变量);
      if (liveDraft) {
        if (result && (result.saved || result.conflict)) liveDraft.needsReload = true;
        if (result && result.ok) liveDraft.open = draft.open;
        var 提示;
        if (!(result && result.ok)) 提示 = (result && result.error) || '保存失败';
        else if (后续修改) 提示 = '此前内容已保存，当前修改尚未保存';
        else 提示 = '已保存';
        Array.prototype.forEach.call(document.querySelectorAll('[data-vopt-form]'), function (f) {
          if (Number(f.getAttribute('data-vopt-form')) !== i) return;
          if (String(f.getAttribute('data-vopt-id')) !== String(id)) return;
          var liveBtn = f.querySelector('[data-vopt-save]');
          if (liveBtn) {
            liveBtn.disabled = !!liveDraft.needsReload;
            liveBtn.textContent = liveDraft.needsReload ? '请重新加载后核对' : '保存选项';
          }
          var liveStatus = f.querySelector('[data-vopt-status]');
          if (liveStatus) liveStatus.textContent = 提示;
        });
      }
    }
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.VOPT_SAVE_BOUND) {
  window.VOPT_SAVE_BOUND = true;
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-vopt-save]');
    if (!b || b.disabled) return;
    var f = b.closest('[data-vopt-form]');
    if (f) saveAuthorOptionsForm(f);
  });
}

/* ============================================================
   固定选项：编辑草稿的就地记录
   ------------------------------------------------------------
   **只记草稿，不写 VARS、不保存。** 作者在表单里改了还没点保存，
   重绘 / 切页回来时应该还是他改到一半的样子。
   记录只发生在 data-vopt-form 上，且必须对得上当前变量的 id，
   防止重绘后序号漂移把值记到别的变量头上。
   input 实时保留可选值；change 走冒泡记录当前值（本文件早于
   app.js 重建默认值下拉，这里不重建、不碰 needsReload/saving）。
   toggle 不冒泡，所以用捕获。
   ============================================================ */
function 找固定选项草稿(target) {
  var form = target && target.closest && target.closest('[data-vopt-form]');
  if (!form) return null;
  var i = Number(form.getAttribute('data-vopt-form'));
  if (!isFinite(i)) return null;
  var v = (typeof VARS !== 'undefined' && VARS.variables) ? VARS.variables[i] : null;
  if (!v) return null;
  var 表id = String(form.getAttribute('data-vopt-id') == null ? '' : form.getAttribute('data-vopt-id'));
  if (String(v.id == null ? '' : v.id) !== 表id) return null;
  var d = authorOptionsDraft(v);
  return d ? { d: d, form: form } : null;
}

function bindAuthorOptionsDraft() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.VOPT_DRAFT_BOUND) return;
  window.VOPT_DRAFT_BOUND = true;

  document.addEventListener('input', function (ev) {
    var el = ev.target;
    var o = 找固定选项草稿(el);
    if (!o || !el) return;
    if (el.hasAttribute('data-vopt-lines')) o.d.lines = el.value;
    else if (el.hasAttribute('data-vopt-enabled')) o.d.enabled = !!el.checked;
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    var o = 找固定选项草稿(el);
    if (!o || !el) return;
    if (el.hasAttribute('data-vopt-enabled')) o.d.enabled = !!el.checked;
    else if (el.hasAttribute('data-vopt-lines')) o.d.lines = el.value;
    else if (el.hasAttribute('data-vopt-default')) o.d.defaultValue = el.value;
  });

  document.addEventListener('toggle', function (ev) {
    var t = ev.target;
    if (!t || !t.classList || !t.classList.contains('vc2-opts')) return;
    /* details 是表单的外层，closest 找不到自己的孩子 —— 从里面取表单 */
    var form = t.querySelector && t.querySelector('[data-vopt-form]');
    var o = form ? 找固定选项草稿(form) : null;
    if (o) o.d.open = !!t.open;
  }, true);
}

bindAuthorOptionsDraft();
