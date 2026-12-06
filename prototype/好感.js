/* ============================================================
   好感.js · 三套「关系」的边界，以及宝可梦亲密度（2026-10-21）
   ============================================================
   用户原话（这一轮把三套东西彻底分开了）：
     「5 人设的话，好感度就是不一样的，宝可梦的好感度单独做
      （就是原作好感度，但是移动距离改成回合数，一回合加 1 点。
       这个不需要 ai 判断，每隔 10 回合给 ai 汇报一次，
       如果出现 ai 汇报好感变化，那下一回合就立刻返回汇报一次，
       或者干脆每回合必定汇报一次？酒馆变量系统中怎么做得？），
      npc 的好感度看是普通卡还是 galgame 卡，galgame 按照 galgame 做，
      普通卡，就是普通的好感度，这个你简单的对照 galgame 的情况设计一个简化模型。」

   ------------------------------------------------------------
   三套东西，三个前缀，**不许混**：

    好感度_<人物>     人 ↔ 人，galgame 那套（六档 / 心墙 / 门槛 / 里程碑 / 日常）
    好感_<人物>       人 ↔ 人，普通卡**独立**的那套（一个数 + 三档 + 一条固定模板；2026-10-27）
    个体档.亲密       人 ↔ 宝可梦，唯一0..255；额外增长由mod_bond闸

   为什么不能再合并：
     ① `好感度_` 和 `好感_` 是**两套设计**，不是同一套的两档 ——
        作者 08:02：「普通卡的好感度，简单设计一下就行，没必要套用 galgame 的，
        两者游玩节奏完全不一样……和 galgame 的好感度完全不同，不能混用」。
        galgame 一句话能把心墙敲碎；普通卡没有心墙、没有门槛、没有事件密度，
        只有一个「攒到哪一档」的数。硬合并会让普通卡长出它用不上的东西，
        也会让 galgame 的体检对着普通卡报「缺心墙」。
     ② 宝可梦亲密按稳定个体ID保存，与人际两套好感分离；
        额外羁绊神技只读同一个亲密值，不另存第二账。

   ------------------------------------------------------------
   **魅力 → 好感获得系数**（Q68 · 2026-10-30 · 只在普通卡生效）：
     作者原话：「魅力保留，做成普通卡战斗包里的简单好感度系数附加属性；
     galgame 模式时魅力被禁用、由 galgame（关系阶段 / 演法）代替。」

     一条公式，不扩散：`好感系数 = 0.8 + 魅力 × 0.004`（0 → 0.80 / 50 → 1.00 / 100 → 1.20）。
     **只乘好感获得，损失原样落账；galgame 恒 1；不进任何战斗公式。**
     细节全写在下面「魅力 → 好感获得系数」那一节的注释里，这里只留一句索引 ——
     别在这儿再抄一份公式，抄两份就会漂。

   ------------------------------------------------------------
   **为什么不用 EJS 自增**（用户问的「酒馆变量怎么做得」）：
     酒馆的 EJS 只给 `getvar`（读），没有 `setvar` / `addvar` ——
     那是**宏**（`{{addvar::x::1}}`），而宏和 EJS 的求值顺序不由我们定。
     项目铁律是「计算在前端，AI 只输出数据」，所以 +1 由程序写进变量，
     EJS 只负责把算好的值渲染给 AI 看。
     —— 这样换酒馆版本、换插件，数字都不会漂。
   ============================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 夹(v, 低, 高) { return v < 低 ? 低 : (v > 高 ? 高 : v) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  /* 演法那两句的真源在 `演法.js`；这里**只调**，不抄（门禁 `演法` B 组钉住）。
     和 `关系阶段.挂演法` 同一个套路：拿不到模块就整段不出，不报错也不降级成半句。 */
  function 演法模块() { try { return (typeof 演法 !== 'undefined' && 演法) ? 演法 : null } catch (e) { return null } }
  function 挂演法(行, 版) {
    var Y = 演法模块();
    if (!Y || !行) return 行;
    var 日常 = (版 === 'galgame');
    var 笔 = 日常 && typeof Y.总则演法 === 'function' ? Y.总则演法()
      : (typeof Y.总则 === 'function' ? Y.总则() : '');
    var 抄 = 日常 && typeof Y.防抄演法 === 'function' ? Y.防抄演法()
      : (typeof Y.防抄 === 'function' ? Y.防抄() : '');
    if (笔) 行.push(笔);
    if (抄) 行.push(抄);
    return 行;
  }

  /* ============================================================
     一、宝可梦个体亲密（基础值与附加增长分离）
     ============================================================ */

  var 亲密上限 = 255;      /* 原作上限就是 255，别改 */
  var 每回合 = 1;          /* 用户附加策略，非声称原作通用步数常数 */
  var 汇报间隔 = 10;       /* 用户点名：每 10 回合汇报一次 */

  function 亲密档表() { return 根.亲密度 ? 根.亲密度.阶段表 : []; }

  function 亲密值(档) {
    if (!根.亲密度) throw Error('亲密度模块未加载');
    var r=根.亲密度.规范({个体ID:档 && 档.个体ID,亲密:档 && 档.亲密,初值来源:档 && 档.亲密初值来源});
    return 根.亲密度.取值([r],r.个体ID);
  }

  function 亲密档名(v) {
    return 根.亲密度 ? 根.亲密度.阶段(v) : null;
  }

  function 亲密展示(档) {
    try {
      var 值 = 亲密值(档), 阶 = 亲密档名(值);
      return 阶 ? {值:值, 阶段:阶.名, 话:阶.话} : null;
    } catch (e) { return null; }
  }

  /**
   * 宝可梦个体亲密的程序增减入口。人类好感声明不调用这里。
   */
  function 加亲密(档, 分) {
    if (!根.亲密度) throw Error('亲密度模块未加载');
    var r=根.亲密度.变更({个体ID:档 && 档.个体ID,亲密:档 && 档.亲密,初值来源:档 && 档.亲密初值来源},分);
    档.亲密=r.后;
    return {前:r.前,后:r.后,变了:r.变化};
  }

  /**
   * 一回合过去，亲密度 +1。**由程序调，不由 AI 判**（用户点名）。
   * 只在「这一场它上场了」的时候加 —— 躺在球里没动的宝可梦不该涨。
   */
  function 过一回合(态, 侧) {
    if (!态 || !态.选项 || 态.选项.模式!=='pokemon' || !(态.选项.mod配置 && 态.选项.mod配置.开启 && 态.选项.mod配置.开启.mod_bond===true)) return null;
    var u=态[侧],round=Number(态.刚结束回合);
    if (!u || !(round>0) || u.亲密参与回合!==round || Number(u.当前生命)<=0 || u.亲密增长回合===round) return null;
    var r=加亲密(u.档,1);u.亲密增长回合=round;u.亲密本场=数(u.亲密本场)+(r.后-r.前);return r;
  }

  /**
   * 这一回合该不该把亲密度报给 AI。
   *
   * 三条触发（用户给了两个，我补了第三个）：
   *   ① 每 10 回合一次（基准节奏）
   *   ② AI 上一次报了好感变化 → **下一回合立刻再报**（让它看见自己那一手的后果）
   *   ③ 跨档的那一刻必报（「习惯」变「亲近」是玩家能感知的节点，等到第 10 回合就凉了）
   *
   * 为什么不「每回合都报」：`亲密_` 是个 0~255 的数，每回合报等于每回合花 token
   * 说一句「还是那个数」。而这套系统玩家能感知的只有「档变了」。
   */
  function 该汇报(态, 侧) {
    var u = 态 && 态[侧];
    if (!态 || !态.选项 || 态.选项.模式!=='pokemon') return false;
    try {亲密值(u && u.档);} catch(e) {return false;}
    if (!u) return false;
    var 轮 = Math.max(1, Math.round(数(态.回合, 1)));
    if (u.亲密要报) return true;                       /* ② AI 动过，下一回合补报 */
    if (轮 % 汇报间隔 === 0) return true;              /* ① 每 10 回合 */
    var 前 = 亲密档名(数(u.亲密上轮)).名, 现 = 亲密档名(亲密值(u.档)).名;
    if (前 !== 现) return true;                        /* ③ 跨档 */
    return false;
  }

  /** 每回合收尾：记下「上轮是多少」，供 ③ 跨档判断用 */
  function 收回合(态, 侧) {
    var u = 态 && 态[侧];
    if (!u) return;
    u.亲密上轮 = 亲密值(u.档);
    u.亲密要报 = false;   /* 报过一次就清掉，不然会一直报 */
  }

  /** AI 主动报了「好感变化」—— 标记下一回合补报一次 */
  function 标变化(态, 侧) {
    var u = 态 && 态[侧];
    if (u) u.亲密要报 = true;
  }

  /* ============================================================
     二、给 AI 的「亲密汇报」
     ------------------------------------------------------------
     一段话，三件事：现在多喜欢你 / 离下一档多远 / 该不该写点什么。
     **只在这个该汇报的回合出现** —— 常驻的话，30 回合就是 30 份同样的文字。
     ============================================================ */
  function 注入(态, 侧, 选项) {
    var o = 选项 || {};
    var u = 态 && 态[侧];
    if (!态 || !态.选项 || 态.选项.模式!=='pokemon') return '';
    try {亲密值(u && u.档);} catch(e) {return '';}
    if (!u) return '';
    if (!该汇报(态, 侧) && o.强制 !== true) return '';
    var v = 亲密值(u.档), 档 = 亲密档名(v);
    var 下 = 亲密档表().filter(function (x) { return x.到 > v })[0] || null;
    var 行 = ['【' + u.名 + ' 亲密 ' + v + '/' + 亲密上限 + '｜' + 档.名 + '】' + 档.话];
    if (下) 行.push('再 ' + (下.到 - v + 1) + ' 点到「' + 下.名 + '」—— 别直接报数字，写它怎么对你。');
    else 行.push('已经到顶了。');
    return 行.join(' ');
  }

  /* ============================================================
     三、普通卡好感：一套**独立**的简单设计（2026-10-27 作者要求重做）
     ------------------------------------------------------------
     作者原话（08:02，一字不改）：
       「普通卡的好感度，简单设计一下就行，没必要套用galgame的，两者游玩节奏
         完全不一样。设计一个简单的好感度系统给普通卡就ok，要注意有提示，
         和galgame的好感度完全不同，不能混用，」

     所以这一节**不是**「六档砍成三档」——那是移植思路，作者已经否了。
     两条线的节奏本来就不一样，硬套只会得到「少了两档、别的照旧」的半成品：

       galgame：每轮都在演。好感是**这一场戏的即时反馈** —— 所以有六档、
                有心墙压表演深度、有门槛拦着不让一步到位、有事件密度控节奏。
       普通卡：长期推进 + 偶尔一次互动。好感是**一段关系攒出来的分量** ——
                只需要知道「现在到哪一档、该用什么口气」，一格就够。

     于是这一套只有三样：**一个数、三档、一条固定模板**。

       数值  `好感_<角色>`   0 ~ 100，初值 0（普通卡从「不认识」往上走，没有负向）
       档    陌生 0~29 ／ 熟识 30~69 ／ 亲近 70~100
       演出  一条固定模板：每轮只吐当前那一档的一句话（句子内置，作者不用填）

     ------------------------------------------------------------
     **和 galgame 那套的三条硬边界**（混用是这次要防的头号事故）：

       ① 前缀不同：这里是 `好感_`，galgame 是 `好感度_`。两个前缀**互不匹配**，
          同一张卡也不许同时挂两套（`普通体检` 会报一条黄，界面也写着「不能混用」）。
       ② 数据不同：这里写 `CARDINFO.普通好感`；galgame 写 `CARDINFO.关系阶段表现`。
          一个字都不许写进对方那一边 —— 写进去 galgame 的体检就会误报
          「这个角色缺心墙 / 缺里程碑 / 六档表现是空的」，而作者根本没开 galgame。
       ③ 档名不同：陌生 / 熟识 / 亲近 vs 死敌 / 仇视 / 寻常 / 交好 / 信任 / 知心。
          **一个字都不重** —— 重了就会出现「这张卡的好感到底是哪一套」的悬案。

     ------------------------------------------------------------
     **为什么不用 galgame 那种 `<% var v = …; if (…) { %> … <% } else if … %>`**：
     那是为「六档 × 四个字段（行为/称呼/台词/边界）」准备的骨架 —— 几十行、
     要按档渲染整段人设。普通卡每档只有**一句话**，一个输出表达式就够（见 `普通注入EJS`）。
     少一层结构，作者改的时候也不会改坏。

     **为什么档句子内置、不给作者填**：三档各一句是**模板**，不是设定。
     让作者填，就会出现「六张卡五个写法」；而这三句本来就是通用口径
     （陌生人只说场面话 / 熟人搭把手 / 自己人肯担风险）。想定制就改注入条目本身。
     ============================================================ */
  var 普通前缀 = '好感_';
  var 普通数据键 = '普通好感';
  var 普通上下 = { 小: 0, 大: 100 };
  var 普通档 = [
    { 名: '陌生', 起: 0, 止: 29, 演: '只说场面话，不会为你破例' },
    { 名: '熟识', 起: 30, 止: 69, 演: '愿意多说两句，顺手的小忙会帮' },
    { 名: '亲近', 起: 70, 止: 100, 演: '愿意为你担风险，会主动替你想办法' }
  ];
  var 换行 = String.fromCharCode(10);

  function 读CARDINFO() { try { return (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO : null } catch (e) { return null } }
  function 读CARD() { try { return (typeof CARD !== 'undefined' && CARD) ? CARD : null } catch (e) { return null } }
  function 读VARS() { try { return (typeof VARS !== 'undefined' && VARS) ? VARS : null } catch (e) { return null } }
  function 变量模块() { try { return (typeof 变量接口 !== 'undefined' && 变量接口) ? 变量接口 : null } catch (e) { return null } }
  function 条目模块() { try { return (typeof 词条接口 !== 'undefined' && 词条接口) ? 词条接口 : null } catch (e) { return null } }
  function 页名() {
    var m = 条目模块();
    var 们 = Array.prototype.slice.call(arguments).filter(function (x) { return x !== null && x !== undefined && String(x) !== '' });
    return m ? m.页名(们[0], 们[1]) : 们.join('·');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /** 夹到 0~100 的整数（玩家侧容错：填 130 就是 100，填 -20 就是 0，不报错） */
  function 普通值(v) {
    var n = 数(v);
    return Math.round(夹(n, 普通上下.小, 普通上下.大));
  }

  /** 数值 → 那一档（返回整条：名 / 起 / 止 / 演） */
  function 普通档名(v) {
    var n = 普通值(v);
    for (var i = 0; i < 普通档.length; i++) if (n <= 普通档[i].止) return 普通档[i];
    return 普通档[普通档.length - 1];
  }

  function 普通档表() {
    return 普通档.map(function (x) { return { 名: x.名, 起: x.起, 止: x.止, 演: x.演 } });
  }

  /** 一档那句「AI 该用什么口气」 */
  function 档句(x) { return String(x.名) + '：' + String(x.演) }

  /* ============================================================
     **两套好感共用一条词条 + 一套格式**（2026-10-28 · 作者口径）
     ------------------------------------------------------------
     作者原话：
       「普通卡的好感度阶段，给 ai 演出用的，和 galgame 的好感度阶段可以
         共用一个格式，一个设定库词条（这样很多情况下就可以不修改了，
         反正都是给 ai 看的演出，写成一样也无所谓）。只不过切换的时候
         注意内部的插入内容切换过来就行。」

     **标题里不带「普通」也不带「关系阶段」**。带模式名就变成两条：
     切换之后 AI 两套都读、自己挑一个 —— 作者以为在改 A，读到的却是 B。
     现在同一个角色永远只有这一条，切模式 = 同一个标题下**正文被另一个写入方改写**。

     两套一致的是：
       · 标题   `好感·<角色>·每轮注入`（一人一条，两套都写这一条）
       · 抬头   `【名 · 当前阶段：档】`（普通卡读稿省去数值区间）
       · 字段   `行为：…`（galgame 还有 称呼 / 台词倾向 / 亲密边界）

     两套不同的只有**里面填什么**：普通卡三档、每档一句「行为」；
     galgame 六档、每档四个字段。这正是作者说的「写成一样也无所谓」。

     **数值与变量前缀仍然分开**（`好感_` 0~100 / `好感度_` -99~100）：
     格式可以共用，数据不能混 —— 混了以后「42」是三档制还是六档制就说不清。
     ============================================================ */

  /** 两套共用的那一条：`好感·<角色>·每轮注入`（空名字返回空串，不造半个标题）
   *
   *  为什么不走本文件的 `页名()`：那个包装只接两个参数（`m.页名(们[0], 们[1])`），
   *  三段标题会被悄悄截成 `好感·阿棠` —— 而这种错**不报错**，
   *  只表现为「切换模式后多出一条」，最难查。这里直接按分隔符拼。 */
  function 统一题(名) {
    var n = 文(名);
    if (!n) return '';
    var m = 条目模块();
    var 隔 = (m && m.格式 && m.格式.分隔符) ? m.格式.分隔符 : '·';
    return ['好感', n, '每轮注入'].join(隔);
  }

  /** 大卡合并态标题：当普通卡角色超过 12 名（或显式开启 合并在场注入）时，
   *  把 N 条「好感·<角色>·每轮注入」收束为 1 条动态按需 EJS，
   *  仅吐当前好感 > 0（已结识 / 有交情）角色与主角魅力，大幅省 token 并防设定目录爆炸。 */
  var 合并阈值 = 12;
  function 合并题() { return 页名('普通好感', '在场态度'); }
  function 应用合并普通好感(名们, 数据) {
    var d = (数据 && typeof 数据 === 'object') ? 数据 : 读普通();
    if (d && d.合并在场注入 === true) return true;
    if (d && d.合并在场注入 === false) return false;
    var n = 是数组(名们) ? 名们.length : 0;
    return n > 合并阈值;
  }

  /** 两套共用的抬头：`【林玥 · 当前阶段：交好】好感度 30 ~ 59`
   *  区间写法必须和 `关系阶段.区间文` 一样（`起 ~ 止`，两边各一个空格）——
   *  差一个空格，作者会以为这两条是两套东西。 */
  function 统一抬头(名, 档, 仅阶段) {
    var d = 档 || {};
    var 抬头 = '【' + 文(名) + ' · 当前阶段：' + 文(d.名) + '】';
    return 仅阶段 ? 抬头 : 抬头 + '好感度 ' + String(d.起) + ' ~ ' + String(d.止);
  }

  /** 两套共用的字段行：`行为：…`（空值不出这一行，不写「（还没写）」） */
  function 统一字段(键, 值) {
    var v = 文(值);
    return v ? (文(键) + '：' + v) : '';
  }

  /**
   * 规范化一份普通卡好感数据。
   *
   * **认不出来的字段一律留着**（塞进 `.旧`）：这一页只要重画一次就把作者的数据吃掉，
   * 是它最不该犯的错。以前的版本存过 `档: {陌生: '…'}` 这种逐档句子，
   * 现在的设计不用它了 —— 但老卡上真有，也不许静默丢掉，界面会标「（旧档）」。
   */
  function 规范普通(x) {
    var d = (x && typeof x === 'object') ? x : {};
    var 出 = { 版本: 2, 魅力: 魅力数值(d.魅力), 角色: {} };
    if (typeof d.合并在场注入 === 'boolean') 出.合并在场注入 = d.合并在场注入;
    var 源 = (d.角色 && typeof d.角色 === 'object') ? d.角色 : {};
    Object.keys(源).forEach(function (名) {
      var k = 文(名);
      if (!k) return;
      var r = (源[名] && typeof 源[名] === 'object') ? 源[名] : {};
      var 一 = { 值: 普通值(r.值) };
      var 旧 = {}, 有旧 = false;
      Object.keys(r).forEach(function (k2) {
        if (k2 === '值') return;
        旧[k2] = r[k2];
        有旧 = true;
      });
      if (有旧) 一.旧 = 旧;
      出.角色[k] = 一;
    });
    return 出;
  }

  /** 读卡里的普通卡好感（没有 = 空对象。**不建字段**：打开页面不等于开户） */
  function 读普通() {
    var ci = 读CARDINFO();
    return 规范普通(ci ? ci[普通数据键] : null);
  }

  /** 写回卡：只写 `CARDINFO.普通好感` 这一个键，别的一概不碰 */
  function 存普通(数据) {
    var ci = 读CARDINFO();
    var d = 规范普通(数据);
    if (ci) ci[普通数据键] = d;
    return d;
  }

  /** 这张卡上有哪些人：设定库的人物词条 + 已经配过好感的（这一页不新建人物） */
  function 普通角色清单(卡) {
    var C = 卡 || 读CARD();
    var 出 = [], 有 = {};
    function 加(x) {
      x = 文(x);
      if (!x || 有[x]) return;
      有[x] = true; 出.push(x);
    }
    try {
      ((C && C.entries) || []).forEach(function (e) {
        if (!e) return;
        if (文(e.board || e.板) !== 'entity') return;
        var 子 = 文(e.sub || e.子);
        if (子 !== 'person_main' && 子 !== 'person_minor') return;
        加(e.title || e.标题);
      });
    } catch (e) {}
    Object.keys(读普通().角色).forEach(加);
    return 出.sort(function (a, b) { try { return a.localeCompare(b, 'zh') } catch (e) { return a < b ? -1 : 1 } });
  }

  /**
   * 每轮注入（**整张卡一条**）：每个 NPC 一句，`<%= … %>` 一个输出表达式。
   *
   * 形状（比 galgame 少一层结构：没有 `<% var v = …; %>`，也没有 `if/else if` 分支块）：
   *   【阿棠】<%= (Number(getvar('好感_阿棠')) || 0) < 30 ? '陌生：…' : ((…) < 70 ? '熟识：…' : '亲近：…') %>
   *
   * 为什么要 `getvar`：不读变量，注入就是一段**永远不变**的静态文字 ——
   * 那「每轮只吐当前那一档」是假的（永远吐第一次写进去的那档）。
   * 但除了这一次读值 + 一个三目，没有别的东西 —— 这就是「简单」的落点。
   *
   * 为什么不在注入里报数字：项目铁律「数值由程序算，AI 只演」。报了数字，
   * AI 就会在正文里写「她对你的好感 42」——玩家看到的是一个不该出现的数。
   */
  function 普通注入EJS(名们) {
    var 们 = (是数组(名们) ? 名们 : []).map(文).filter(function (x) { return !!x });
    if (!们.length) return '';
    var 行 = [];
    行.push('<%# 好感 · 每轮注入（普通卡这一套）· 和 galgame **共用这一条**：切模式时正文换掉，标题不变 · 自动生成，别手改 %>');
    们.forEach(function (名) {
      /* **括号必须是这个位置**：`Number(getvar(…)) || 0 < 30` 会被 JS 读成
         `Number(…) || (0 < 30)` —— 永远真，三档永远吐「陌生」。
         这种错不报错、只看得出「怎么一直是陌生」，所以变量整体括一次再比。 */
      var 变量名 = JSON.stringify(普通前缀 + 名).replace(/%>/g, '%\\u003e');
      var e = '(Number(getvar(' + 变量名 + ')) || 0)';
      普通档.forEach(function (d, i) {
        /* 最后一档用 `else` 兜底：值被变量接口夹在 0~100，但玩家侧万一写了 130，
           用 `<= 止` 会三档全不中、整段一个字节都不出（AI 就当她没设定）。 */
        var 末 = (i === 普通档.length - 1);
        行.push(i === 0
          ? '<% if (' + e + ' <= ' + Number(d.止) + ') { %>'
          : (末 ? '<% } else { %>' : '<% } else if (' + e + ' <= ' + Number(d.止) + ') { %>'));
        行.push(统一抬头(名, d, true));
        行.push(统一字段('行为', d.演));
      });
      行.push('<% } %>');
    });
    /* 主角魅力：**只说档，一个数字都不给**（队列 Q68：系数由程序算，不进注入）。
       报一个数给 AI，它就会在正文里替你算账（「她对你的好感涨了 8%」这种）。
       **档跟系数必须读同一个源**（`读魅力`：变量优先、卡级兜底）——
       两边各读一处，就会出现「注入说寻常、系数按出众算」这种对不上的话。
       为什么写在这条里：普通卡没有「主角」那条注入（那是 galgame 的），
       而魅力影响的是**每个角色对你的好感涨速**，跟着好感那一句一起给最自然。
       代价：每个角色一条，这句就重复 N 份（N 一般 2~4 人，一句 30 字，认了）。 */
    var 魅档 = 魅力档名(读魅力());
    行.push('主角魅力：' + 魅档.名 + '（' + 魅档.说 + '）');
    /* 末尾两句（笔法 + 防抄）：这一条里全是「照着演」的档位指引
       （`行为：客客气气` 这种），不挂的话 AI 会把档位词原样搬进正文。
       用 **galgame 版**（起/接/落）—— 这里没有「出手接触」。 */
    return 挂演法(行, 'galgame').join(换行);
  }

  /** 大卡合并态按需 EJS：只吐当前好感 > 0（已结识 / 有交情）角色，
   *  未相识陌生人（好感 = 0）零字节不占上下文，避免百人卡刷屏耗 token。 */
  function 普通合并注入EJS(名们) {
    var 们 = (是数组(名们) ? 名们 : []).map(文).filter(function (x) { return !!x });
    if (!们.length) return '';
    var 名表串 = JSON.stringify(们).replace(/%>/g, '%\\u003e');
    var 档串 = JSON.stringify(普通档.map(function (d) { return [d.止, d.名, d.演] })).replace(/%>/g, '%\\u003e');
    var 魅档 = 魅力档名(读魅力());
    var 行 = [
      '<%# 好感 · 在场态度合并注入（普通卡大角色池专用 · 自动生成，别手改） %>',
      '<% var __人 = ' + 名表串 + ', __档 = ' + 档串 + ', __出 = [];',
      'for (var __i = 0; __i < __人.length; __i++) {',
      '  var __名 = __人[__i], __v = Number(getvar(' + JSON.stringify(普通前缀) + ' + __名)) || 0;',
      '  if (__v <= 0) continue;',
      '  var __d = __档[__档.length - 1];',
      '  for (var __j = 0; __j < __档.length; __j++) { if (__v <= __档[__j][0]) { __d = __档[__j]; break; } }',
      '  __出.push("【" + __名 + " · 当前阶段：" + __d[1] + "】行为：" + __d[2]);',
      '} %>',
      '<% if (__出.length) { %><%- __出.join("\\n") %><% } else { %>当前尚无已熟识角色（其余未结识者均按「陌生：只说场面话，不会为你破例」自然应对）。<% } %>',
      '未列入上表的角色默认处于「陌生」阶段：初见不识主角，只说场面话，不主动破例。',
      '主角魅力：' + 魅档.名 + '（' + 魅档.说 + '）'
    ];
    return 挂演法(行, 'galgame').join(换行);
  }

  /** 期望的注入条目：小卡（<=12人）一人一条、标题与 galgame 共用；
   *  大卡（>12人或显式启用 合并在场注入）自动收束为 1 条动态按需 EJS，保护 AI 注意力与 token。 */
  function 普通条目(名们, 数据) {
    var 们 = (是数组(名们) ? 名们 : []).map(文).filter(function (x) { return !!x });
    if (应用合并普通好感(们, 数据)) {
      if (!们.length) return [];
      return [{
        角色: '__合并__',
        标题: 合并题(),
        正文: 普通合并注入EJS(们),
        板: 'concept', 子: 'code',
        flags: ['ondemand', 'public'],
        内容: { mode: 'ejs', role: 'standard' },
        提示: '当本轮出现已相识人物、或需要确认某位角色当前对主角的态度档位时读取。',
        别名: []
      }];
    }
    return 们.map(function (名) {
      return {
        角色: 名,
        标题: 统一题(名),
        正文: 普通注入EJS([名]),
        板: 'concept', 子: 'code',
        flags: ['ondemand', 'public'],
        内容: { mode: 'ejs', role: 'standard' },
        别名: []
      };
    });
  }

  /** 该建哪些变量（一人一条，0~100） */
  function 普通变量清单(名们, 角色值) {
    return (是数组(名们) ? 名们 : []).map(function (n) {
      var 名 = 文(n);
      if (!名) return null;
      return {
        名: 普通前缀 + 名, 类型: 'number', 初值: 普通值(角色值 && 角色值[名] && 角色值[名].值), 小: 普通上下.小, 大: 普通上下.大,
        说明: '普通卡好感：' + 名 + ' 现在跟你到哪一档（' + 普通上下.小 + '~' + 普通上下.大 + '，初值沿用作者设定）。' +
          '档：陌生 0~29 / 熟识 30~69 / 亲近 70~100。**和 galgame 的 好感度_ 不是同一套，不要混用**。'
      };
    }).filter(Boolean);
  }

  /* ---------------- 写入（「装进卡」唯一入口） ---------------- */

  function 找条目(卡, 题) {
    var C = 卡 || 读CARD();
    return ((C && C.entries) || []).filter(function (e) { return e && 文(e.title || e.标题) === 文(题) })[0] || null;
  }

  /** 写/更**一条**注入，返回 '新建' | '更新' | '没变' | '建失败'
   *
   *  **按标题找**（不是按 short）：这一条可能是 galgame 那个写入方建的，
   *  按 short 找不到就会再建一条同名的 —— 于是 AI 两套都读。
   *  按标题找 = 切换模式时**接管**同一条，这正是「共用一个词条」的落点。
   */
  function 写一条(卡, 望) {
    var 旧 = 找条目(卡, 望.标题);
    if (!旧) {
      try {
        if (typeof STORE !== 'undefined' && STORE && typeof STORE.create === 'function') {
          /* 第四个参数 = 不记撤销：这条是**派生**的（正文由档表生成），
             作者改的是好感数值，不是这段文字 —— 和 `关系阶段.建条目` 同一个口径。 */
          STORE.create(望.板, 望.子, { title: 望.标题, body: 望.正文, aliases: 望.别名, flags: 望.flags, content: 望.内容, hint: 望.提示 || '', hintUse: !!望.提示 }, true);
          return '新建';
        }
      } catch (e) {}
      var 条 = 条目模块();
      if (条 && typeof 条.upsert === 'function') {
        var u = 条.upsert(卡, { 标题: 望.标题, 正文: 望.正文, 板: 望.板, 子: 望.子, flags: 望.flags, 内容: 望.内容, hint: 望.提示 || '', hintUse: !!望.提示 });
        return (u && u.ok) ? '新建' : '建失败';
      }
      return '建失败';
    }
    var 变 = false;
    if (String(旧.body || '') !== 望.正文) { 旧.body = 望.正文; 变 = true }
    if (!旧.board) 旧.board = 望.板;
    if (!旧.sub) 旧.sub = 望.子;
    if (!旧.content) { 旧.content = 望.内容; 变 = true }
    else if (旧.content.mode !== 'ejs') { 旧.content.mode = 'ejs'; 变 = true }
    /* 接管时补 ondemand：作者手建的那条可能没有它，而**少了它就是常驻** ——
       EJS 注入的是源码原文，一条就吃掉几百字。 */
    var 旗 = 是数组(旧.flags) ? 旧.flags.slice() : [];
    if (旗.indexOf('ondemand') < 0) { 旧.flags = 旗.concat(['ondemand']); 变 = true }
    if (望.提示 && !文(旧.hint)) { 旧.hint = 望.提示; 旧.hintUse = true; 变 = true }
    return 变 ? '更新' : '没变';
  }

  function 普通存错(动, r) {
    var 因 = r && (r.错 || r.error || r.message || r.reason);
    return 动 + '失败：' + (因 || (typeof r === 'string' ? r : '操作被拒绝'));
  }

  async function 写一条确认(卡, 望, 同界) {
    var 旧 = 找条目(卡, 望.标题);
    if (!旧) {
      try {
        if (typeof STORE !== 'undefined' && STORE && typeof STORE.create === 'function') {
          var 键 = '普通好感·' + 望.板 + '·' + 望.子 + '·' + 望.标题;
          var 新 = await STORE.create(望.板, 望.子, { title: 望.标题, body: 望.正文, aliases: 望.别名, flags: 望.flags, content: 望.内容, hint: 望.提示 || '', hintUse: !!望.提示 }, true, 键, true);
          if (!新 || !(新.short || 新.id)) return { ok: false, 错: 普通存错('新建', 新) };
          if (同界 && !同界()) return { ok: false, 错: '卡片已切换，已停止写入' };
          return { ok: true, 状态: '新建' };
        }
      } catch (e) { return { ok: false, 错: 普通存错('新建', e) } }
      var 条 = 条目模块();
      if (条 && typeof 条.upsert === 'function') {
        var u = 条.upsert(卡, { 标题: 望.标题, 正文: 望.正文, 板: 望.板, 子: 望.子, flags: 望.flags, 内容: 望.内容, hint: 望.提示 || '', hintUse: !!望.提示 });
        return (u && u.ok) ? { ok: true, 状态: '新建', local: true } : { ok: false, 错: 普通存错('本地新建', u), local: true };
      }
      return { ok: false, 错: '没有可用的建条接口', local: true };
    }
    var 副本 = Object.assign({}, 旧, {
      content: 旧.content && typeof 旧.content === 'object' ? Object.assign({}, 旧.content) : 旧.content,
      flags: 是数组(旧.flags) ? 旧.flags.slice() : 旧.flags
    });
    var 试卡 = Object.assign({}, 卡, { entries: (卡.entries || []).map(function (e) { return e === 旧 ? 副本 : e }) });
    var 状 = 写一条(试卡, 望);
    if (状 === '没变' && 副本.board === 旧.board && 副本.sub === 旧.sub) return { ok: true, 状态: 状 };
    if (状 !== '更新' && 状 !== '没变') return { ok: false, 错: '更新判定：' + 状 };
    状 = '更新';
    if (typeof STORE === 'undefined' || !STORE || typeof STORE.save !== 'function') {
      旧.body = 副本.body; 旧.board = 副本.board; 旧.sub = 副本.sub; 旧.content = 副本.content; 旧.flags = 副本.flags;
      return { ok: true, 状态: 状, local: true };
    }
    try {
      var 存 = await STORE.save(旧.short, { body: 副本.body, content: 副本.content, flags: 副本.flags, board: 副本.board, sub: 副本.sub });
      if (!存 || 存.ok !== true) return { ok: false, 错: 普通存错('更新', 存) };
      if (同界 && !同界()) return { ok: false, 错: '卡片已切换，已停止写入' };
      旧.body = 副本.body; 旧.board = 副本.board; 旧.sub = 副本.sub; 旧.content = 副本.content; 旧.flags = 副本.flags;
      return { ok: true, 状态: 状 };
    } catch (e) { return { ok: false, 错: 普通存错('更新', e) } }
  }

  /** 一句人话：这次装卡对词条做了什么（页面直接印这句） */
  function 条目话(计) {
    var 段 = [];
    if (计.新建) 段.push('新建 ' + 计.新建 + ' 条');
    if (计.更新) 段.push('更新 ' + 计.更新 + ' 条');
    if (计.建失败) 段.push('建失败 ' + 计.建失败 + ' 条');
    return 段.length ? 段.join(' / ') : '没变';
  }

  /** 老卡迁移：以前是**整卡一条** `普通好感·每轮注入`，现在改成一人一条。
   *
   *  不清掉它 = 两条注入同时进 AI（旧那条还会按「整卡」把每个人都念一遍），
   *  而作者看不出哪条是新的。**只认那一个确切标题**，不按前缀扫 ——
   *  按前缀扫会把作者自己写的「普通好感·杂谈」也删掉。
   */
  async function 清旧条(卡, 同界) {
    var C = 卡 || 读CARD();
    if (!C || !是数组(C.entries)) return { ok: true, 删: 0 };
    var 旧题 = 页名('普通好感', '每轮注入');
    var 删 = 0;
    var 旧们 = C.entries.slice();
    for (var j = 0; j < 旧们.length; j++) {
      var e = 旧们[j];
      if (!e || 文(e.title || e.标题) !== 旧题) continue;
      if (typeof STORE !== 'undefined' && STORE && typeof STORE.post === 'function' && e.short) {
        var r;
        try { r = await STORE.post('/api/delete', { short: e.short }); }
        catch (err) { return { ok: false, 错: 普通存错('删除旧注入', err) }; }
        if (!r || r.ok !== true) return { ok: false, 错: 普通存错('删除旧注入', r) };
        if (同界 && !同界()) return { ok: false, 错: '卡片已切换，旧注入未删' };
        var 快 = JSON.parse(JSON.stringify(e)), 位 = C.entries.indexOf(e);
        if (位 >= 0) { C.entries.splice(位, 1); if (typeof STORE.push === 'function') STORE.push({ kind: 'delete', entry: 快 }); }
        删++; continue;
      }
      var 条 = 条目模块();
      if (条 && typeof 条.删 === 'function') { if (条.删(C, 旧题) > 0) { 删++; continue } }
      var i = C.entries.indexOf(e);
      if (i >= 0) { C.entries.splice(i, 1); 删++ }
    }
    return { ok: true, 删: 删 };
  }

  /**
   * 把普通卡好感装进卡：变量 + 每轮注入（一人一条）。
   * **不建快照条目、不写人物词条** —— 演出句就在注入那一行里，
   * 再往人物词条抄一份，就有两个地方要同步（而这两处一定会不同步）。
   */
  async function 普通写入(卡, 数据) {
    var C = 卡 || 读CARD();
    if (!C) return Promise.resolve({ ok: false, 错: '卡没载入（CARD 不在）' });
    var 有存 = typeof STORE !== 'undefined' && STORE, 工 = 有存 && 有存.project, 仓 = 有存 && 有存.vault, 老卡 = C;
    function 同界() { return !有存 || (typeof STORE !== 'undefined' && STORE && STORE.project === 工 && STORE.vault === 仓 && 读CARD() === 老卡) }
    var 旧数 = 读普通();
    var d = 规范普通(数据 || 旧数);
    /* **魅力不许被装卡顺手清零**（Q68）：调用方递进来的通常只有 `角色`（页面只改好感值），
       而 `规范普通` 对缺的字段一律给缺省 50 —— 那样「作者刚把魅力调到 88，
       一点『装进卡』就变回 50」，而且一声不响。调用方没提魅力，就沿用卡里那一格。 */
    d.魅力 = 魅力数值((数据 && typeof 数据 === 'object' && 数据.魅力 != null) ? 数据.魅力 : 旧数.魅力);
    var 名们 = 普通角色清单(C);
    if (!名们.length) return Promise.resolve({ ok: false, 错: '这张卡里还没有人物词条 —— 先去设定库建人（这一页不新建人物）' });
    名们.forEach(function (n) { if (!d.角色[n]) d.角色[n] = { 值: 0 } });
    存普通(d);

    var 果 = { ok: true, 变量: { 建: [], 冲突: [] }, 条目: '没变', 错: '' };

    /* ① 变量 */
    var V = 读VARS();
    if (!V) { 果.ok = false; 果.错 = '变量表没载入（VARS 不在）'; return Promise.resolve(果) }
    V.variables = 是数组(V.variables) ? V.variables : [];
    var 有 = {};
    V.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = v });
    var 变量器 = 变量模块();
    /* **魅力那一条单独加**（Q68）：它不属于「一人一条」的 `好感_<角色>`，
       所以不进 `普通变量清单`（那个函数的契约就是「一人一条」，门禁钉着）。
       初值取卡级默认（`CARDINFO.普通好感.魅力`，作者在设计期填；没填 = 50）。 */
    普通变量清单(名们, d.角色).concat([魅力变量条目()]).forEach(function (要) {
      var 现 = 有[要.名];
      if (现) {
        if (String(现.type || '') !== 'number') 果.变量.冲突.push(要.名 + '（现有类型 ' + (现.type || '未指定') + '，应为数字）');
        return;
      }
      var r = 变量器 ? 变量器.ensure(V, 要) : null;
      if (r && r.ok) {
        if (r.新建) 果.变量.建.push(要.名);
        有[要.名] = r.变量;
        return;
      }
      var v = {
        title: 要.名, id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        objectId: '', enabled: true, type: 'number', defaultValue: String(要.初值 == null ? 0 : 要.初值), description: 要.说明,
        updateRule: '', readMode: 'on_demand', order: V.variables.length, writers: [], gates: [],
        最小: 要.小, 最大: 要.大, 下限策略: '固定'
      };
      V.variables.push(v); 有[要.名] = v; 果.变量.建.push(要.名);
    });
    try {
      if (typeof STORE !== 'undefined' && STORE && typeof STORE.saveVars === 'function') {
        var 变果 = await STORE.saveVars();
        if (!变果 || 变果.ok !== true) { 果.ok = false; 果.错 = 普通存错('变量保存', 变果); return 果; }
        if (!同界()) { 果.ok = false; 果.错 = '卡片已切换，已停止写入'; return 果; }
      } else if (typeof vSaveVars === 'function') vSaveVars();
    } catch (e) { 果.ok = false; 果.错 = 普通存错('变量保存', e); return 果; }

    /* ② 每轮注入：小卡一人一条；大角色池自动合为 1 条动态在场态度 EJS */
    var 计 = { 新建: 0, 更新: 0, 没变: 0, 建失败: 0 };
    var 写们 = 普通条目(名们, d);
    for (var i = 0; i < 写们.length; i++) {
      var r = await 写一条确认(C, 写们[i], 同界);
      if (!r.ok) {
        计.建失败++; 果.ok = false; 果.错 = '条目「' + 写们[i].标题 + '」' + r.错;
        果.条目 = 条目话(计); return 果;
      }
      计[r.状态] = (计[r.状态] || 0) + 1;
      if (r.local) 果.local = true;
    }
    果.条目 = 条目话(计);
    /* ③ 老卡迁移（2026-10-28）：上一版是整卡一条，标题是 `普通好感·每轮注入`。
       不清掉它就等于两条注入同时进 AI。 */
    var 迁 = await 清旧条(C, 同界);
    if (!迁.ok) { 果.ok = false; 果.错 = 迁.错; return 果; }
    if (迁.删) 果.迁移 = '清掉旧版「整卡一条」注入 ' + 迁.删 + ' 条';

    try {
      if (typeof STORE !== 'undefined' && STORE && typeof STORE.saveCard === 'function') {
        var 卡果 = await STORE.saveCard();
        if (!卡果 || 卡果.ok !== true) { 果.ok = false; 果.错 = 普通存错('卡片保存', 卡果); }
      }
    } catch (e) { 果.ok = false; 果.错 = 普通存错('卡片保存', e); }
    return 果;
  }

  /* ---------------- 体检（红/黄/蓝都说人话） ---------------- */
  function 普通体检(卡, 数据) {
    var C = 卡 || 读CARD();
    var d = 规范普通(数据 || 读普通());
    var 出 = [];
    var 名们 = 普通角色清单(C);
    var 缺条 = [];
    var 名表 = {};
    var 有普通 = false, 有gal = false;
    try {
      ((读VARS() || {}).variables || []).forEach(function (v) {
        var t = String((v && v.title) || '');
        名表[t] = v;
        if (t.indexOf(普通前缀) === 0) 有普通 = true;
        if (t.indexOf('好感度_') === 0) 有gal = true;
      });
    } catch (e) {}

    /* **两套变量同时存在**（2026-10-28 改口径）：
       以前报黄、让作者删掉另一组 —— 但作者现在定的是「切换模式」，
       切换过就一定两组都在，那条黄会变成每张卡都响的噪音。

       为什么现在只报蓝：**演出词条只有一条**（标题两套共用），它读哪一组
       由当前模式决定；开 galgame 时以 galgame 为主、普通好感不参与演出。
       所以两组变量并存不再等于「AI 会挑一个」——牌子已经不在它手里了。 */
    if (有普通 && 有gal) {
      出.push({
        级别: '蓝', 码: '两套变量都在（切过模式）',
        话: '这张卡里既有 `' + 普通前缀 + '<角色>`（普通卡那套，0~100 三档），又有 `好感度_<角色>`（galgame 那套）—— ' +
          '通常是切换过模式留下的。**不影响演出**：每轮注入只有一条（`' + 统一题('<角色>') + '`），' +
          '读的是当前模式那一套；开 galgame 时以 galgame 为主，普通好感不再参与演出。' +
          '想清爽就把不用的那一组删掉（不删也不会串味）。'
      });
    }

    var 合并态 = 应用合并普通好感(名们, d);
    var 有合并条 = 合并态 ? !!找条目(C, 合并题()) : false;
    名们.forEach(function (名) {
      var r = d.角色[名] || { 值: 0 };
      var 原 = 数(r.值, 0);
      if (原 < 普通上下.小 || 原 > 普通上下.大) {
        出.push({ 级别: '黄', 码: '好感越界', 话: '「' + 名 + '」是 ' + 原 + '，超出 ' + 普通上下.小 + '~' + 普通上下.大 + '（按边界算）' });
      }
      if (!名表[普通前缀 + 名]) {
        出.push({ 级别: '黄', 码: '缺变量', 话: '缺 `' + 普通前缀 + 名 + '` —— 点「装进卡」会补上；不补的话每轮注入永远按 0（陌生）念' });
      }
      /* 词条按**统一标题**找：galgame 建的那一条也算数（两套共用一条）；
         大卡合并态只认 1 条「普通好感·在场态度」。 */
      if (!合并态 && !找条目(C, 统一题(名))) 缺条.push(名);
      if (r.旧) {
        出.push({
          级别: '蓝', 码: '（旧档）', 话: '「' + 名 + '」身上还有旧版留下的字段（' +
            Object.keys(r.旧).join('、') + '）—— 没删，原样留着；现在的设计只用「值」那一格，' +
            '确认不要了再自己清掉（工具不替你删数据）'
        });
      }
    });
    if (合并态 && 名们.length && !有合并条) {
      出.push({
        级别: '黄', 码: '缺每轮注入',
        话: '当前为大角色池合并模式（' + 名们.length + ' 人），还缺少「' + 合并题() + '」按需注入条目 —— 点一次「装进卡」即自动生成。'
      });
    } else if (缺条.length) {
      出.push({
        级别: '黄', 码: '缺每轮注入',
        话: '「' + 缺条.join('、') + '」还没有每轮注入那一条（`' + 统一题('<角色>') + '`）—— ' +
          '点一次「装进卡」就全建齐。没这一条，AI 不知道她们现在跟你到哪一档，会按自己想象的演'
      });
    }
    return 出;
  }

  /* ============================================================
     三·附、魅力 → 好感获得系数（Q68 · 2026-10-30 · **普通卡专用**）
     ------------------------------------------------------------
     作者口径（一字不改）：「魅力保留，做成普通卡战斗包里的简单好感度
     系数附加属性；galgame 模式时魅力被禁用、由 galgame（关系阶段 / 演法）代替。」

     一条公式，不扩散：
       好感系数 = 0.8 + 魅力 × 0.004      （0 → 0.80 / 50 → 1.00 / 100 → 1.20）
       结果保留两位小数。

     四条边界（写死在这一节，别在别处再乘一次）：
       ① **只乘「好感获得」**：`@@H 林玥 +2` 这种增长乘系数；
          损失（-2）原样落账 —— 不做「魅力高连掉好感都少」。
       ② **galgame 恒 1**：那张卡的感情线由六档 + 心墙 + 演法管，
          魅力在那边一栏是灰的（`魅力系数(任意值, true) === 1`）。
       ③ **不进战斗**：伤害 / 克制 / 命中一律不读魅力
          （门禁 `好感系数` 最后一条钉着，别偷偷接进战斗公式）。
       ④ **不进注入的数字**：注入只说档（出众 / 寻常 / 木讷），
          系数由程序算 —— 报给 AI 一个数，它就会在正文里替你算账。

     **魅力存在哪**（这是这一节唯一的「数据在哪」）：
       · 运行期真源 = 变量 `主角_魅力`（0~100，装进卡时建，初值取卡级默认）。
         为什么不叫 `日常_魅力`：那是 galgame 六维那一套（`日常` 启用才建），
         而这一条**只为普通卡**服务；两个变量各归各的，切模式互不覆盖
         ——「切模式不丢魅力值」靠的就是这一点，不是靠额外兜底。
       · 卡级默认 = `CARDINFO.普通好感.魅力`（设计期那一格，缺省 50）。
       · 两者都没有 → 50（= 系数 1.00，老卡零影响）。
     ============================================================ */
  var 魅力变量 = '主角_魅力';
  var 魅力默认 = 50;           /* 什么都没设 = 50 = 系数 1.00：老卡一张都不受影响 */
  var 魅力上下 = { 小: 0, 大: 100 };
  var 系数基 = 0.8;
  var 系数步 = 0.004;
  /* 档位只给 AI 一个「这人什么气场」的说法，**不带任何数字**。
     分界取 30 / 60：初值 50 落在「寻常」—— 出厂卡的系数正好 1.00，
     作者看到「寻常」不会以为哪儿配错了。 */
  var 魅力档 = [
    { 到: 29, 名: '木讷', 说: '你开口容易冷场，好感涨得比常人慢' },
    { 到: 59, 名: '寻常', 说: '你不招人烦，也不特别让人记住' },
    { 到: 100, 名: '出众', 说: '你这种人气场足，好感涨得比常人快' }
  ];

  /** 现在是不是 galgame 卡（数据真源和 `关系阶段.是g卡` 同一个：STORY.图.模式） */
  function 是g卡() {
    try { return !!(typeof STORY !== 'undefined' && STORY && STORY.图 && STORY.图.模式 === 'galgame') } catch (e) { return false }
  }

  /**
   * 魅力数值：夹到 0~100。
   * **非数字按 50**（null / '' / undefined / 'abc'）—— 不能按 0：
   * 按 0 会变成 0.80，等于「没填就等于木讷」，作者会莫名其妙被扣两成。
   */
  function 魅力数值(v) {
    if (v == null) return 魅力默认;
    if (typeof v === 'string' && !v.trim()) return 魅力默认;
    var n = Number(v);
    if (!isFinite(n)) return 魅力默认;
    return 夹(n, 魅力上下.小, 魅力上下.大);
  }

  /** 好感获得系数（**唯一真源**；两位小数；galgame 恒 1） */
  function 魅力系数(v, 是否galgame) {
    if (是否galgame === true) return 1;
    var 百 = 魅力数值(v);
    return Math.round((系数基 + 百 * 系数步) * 100) / 100;
  }

  /** 魅力落在哪一档（返回整条：名 / 说 / 到） */
  function 魅力档名(v) {
    var n = 魅力数值(v);
    for (var i = 0; i < 魅力档.length; i++) if (n <= 魅力档[i].到) return 魅力档[i];
    return 魅力档[魅力档.length - 1];
  }

  /**
   * **只放大获得**：幅 > 0 才乘，损失原样返回。
   * 为什么单独一个函数而不是在 `吃声明` 里就地乘：这条边界（只乘获得）
   * 是队列点名的，写成一个能被门禁直接点名验的函数，以后改坏了会红。
   */
  function 好感获得(幅, 魅力v, 是否galgame) {
    var n = 数(幅, 0);
    if (!(n > 0)) return n;
    var 倍 = 魅力系数(魅力v, 是否galgame);
    if (Math.abs(倍 - 1) < 0.0000001) return n;
    return Math.round(n * 倍 * 100) / 100;
  }

  /** 卡级默认（设计期那一格）：`CARDINFO.普通好感.魅力`，缺省 50。**不建字段** */
  function 卡里魅力() {
    var d = 读普通();
    return 魅力数值(d.魅力);
  }

  /** 写回卡级默认（只动 `CARDINFO.普通好感.魅力` 这一格） */
  function 存魅力(v) {
    var ci = 读CARDINFO();
    var 值 = 魅力数值(v);
    if (!ci) return 值;
    var d = 读普通();
    d.魅力 = 值;
    ci[普通数据键] = d;
    return 值;
  }

  /**
   * **现在生效的魅力**：四处来源按顺序挑，同一个数只在这一个函数里挑。
   *   ① `选.魅力`              —— 调用方明确给了（门禁 / 页面预览）
   *   ② `选.变量`（就是账）     —— 运行期：`吃声明(声明们, 账)` 的账 = 变量表
   *   ③ 页面上的全局变量表       —— 编辑期：`VARS.variables` 里那条的初值
   *   ④ 卡级默认                —— `CARDINFO.普通好感.魅力`（再没有就 50）
   */
  function 读魅力(选) {
    var o = (选 && typeof 选 === 'object') ? 选 : {};
    function 真的(v) { return v != null && !(typeof v === 'string' && !v.trim()) }
    if (真的(o.魅力)) return 魅力数值(o.魅力);
    var 表 = (o.变量 && typeof o.变量 === 'object') ? o.变量 : null;
    if (表 && 真的(表[魅力变量])) return 魅力数值(表[魅力变量]);
    var G = 读VARS();
    if (G && 是数组(G.variables)) {
      var 条 = G.variables.filter(function (v) { return v && String(v.title) === 魅力变量 })[0];
      if (条 && 真的(条.defaultValue)) return 魅力数值(条.defaultValue);
    }
    return 卡里魅力();
  }

  /** 该建哪一条魅力变量（装进卡时跟 `好感_<角色>` 一起建） */
  function 魅力变量条目(初值) {
    return {
      名: 魅力变量, 类型: 'number', 初值: 魅力数值(初值 == null ? 卡里魅力() : 初值), 小: 0, 大: 100,
      说明: '主角魅力（0~100，普通卡专用）：只影响**好感获得**的系数（0.8 + 魅力 × 0.004，' +
        '两位小数），好感损失不乘；galgame 卡不用它（那边用关系阶段与演法）。' +
        '**不进任何战斗公式**（伤害 / 克制 / 命中都不读它）。'
    };
  }

  /* ---------------- 界面（普通卡那一块；日常模组页直接塞进页面） ---------------- */
  /**
   * 为什么渲染函数放在这个模块里：它和注入 / 变量是同一套数据。
   * 拆到页面那边就会出现「页面能改 100、注入按 80 算」这种两处各写一份的老毛病。
   * 只吐 HTML 字符串，不摸 DOM（门禁要能直接验真 HTML）。
   */
  function 画普通好感段(卡, 页内 = false) {
    var C = 卡 || 读CARD();
    var d = 读普通();
    var 名们 = 普通角色清单(C);
    var h = [];
    h.push('<div class="dl-sec" data-hg="sec">');
    h.push('<div class="dl-sec-h"><b>💗 普通卡 · 好感</b>' +
      '<span class="dl-hint">数值 ' + 普通上下.小 + '~' + 普通上下.大 + '，初值 0；三档：' +
      普通档.map(function (x) { return x.名 + ' ' + x.起 + '~' + x.止 }).join(' / ') +
      '。每轮只把<b>当前那一档</b>的一句话交给 AI。</span></div>');
    h.push('<div class="dl-sec-b">');

    /* **改口径（2026-10-28）**：作者原话「可以共用一个格式，一个设定库词条……
       只不过切换的时候注意内部的插入内容切换过来就行」。
       所以这里不再说「不能混用」，改成说清**什么共用、什么分开**：
       演出词条与骨架共用（切换时正文自动换），数值 / 变量前缀 / 档名仍各是各的。 */
    h.push('<div class="dl-issue"><b>和 galgame 共用同一条演出词条。</b>' +
      '<code>' + 统一题('<角色>') + '</code> 这一条两套都写：' +
      '普通卡填三档 + 一句「行为」，AI 读取当前档名与行为。galgame 填六档与各档的演出字段。' +
      '切换模式时同一条词条的正文会被另一套改写 —— 不用建两条，也不用删。' +
      '分开的只有数据：变量前缀（<code>' + 普通前缀 + '&lt;角色&gt;</code> / <code>好感度_&lt;角色&gt;</code>）、' +
      '存的地方（<code>CARDINFO.' + 普通数据键 + '</code> / <code>关系阶段表现</code>）、档名（陌生/熟识/亲近 vs 六档）。' +
      '<b>开 galgame 时以 galgame 为主，普通好感不再参与演出。</b></div>');

    /* ============================================================
       **魅力那一行**（Q68）：只读，且**故意不做成能改的输入框**
       ------------------------------------------------------------
       为什么不做成可编辑：`画普通好感段` 只吐 HTML，改值的事件绑定在
       `日常模组页.js` 的 `data-dl` 处理里；那边没有「魅力」这个键，
       新加一个 input 会**改不动、也不报错**（静默失效比没有更糟）。
       所以这一格只负责「让你看得见它真生效」，改数走已有的两条路：
         · 「变量」页：把 `主角_魅力` 的初值改成 0~100（装进卡时建那一条）
         · 或者把 `CARDINFO.普通好感.魅力` 改掉再点「装进卡」（初值跟着变）
       galgame 卡：整栏灰掉 + 一句说明（队列：galgame 用关系阶段与演法，不用魅力）。
       ============================================================ */
    var g卡 = 是g卡();
    var 魅 = g卡 ? 卡里魅力() : 读魅力();
    var 魅档 = 魅力档名(魅);
    var 魅倍 = 魅力系数(魅, g卡);
    var 魅显 = Math.round(魅 * 10) / 10;
    h.push('<div class="dl-row" data-hg-ml="1">');
    h.push('<span class="dl-npc-n">魅力</span>');
    h.push('<input class="dl-in-n" type="number" min="' + 魅力上下.小 + '" max="' + 魅力上下.大 + '" step="1" value="' + 魅显 + '"' +
      (g卡 ? ' disabled' : ' readonly') +
      ' data-hg-ml-值="1" title="' + (g卡
        ? 'galgame 卡不用魅力：这张卡的感情线由关系阶段（六档 / 心墙 / 演法）管，这一格不参与任何计算'
        : '主角魅力 0~100，只影响**好感获得**的系数（0.8 + 魅力 × 0.004）。这一格只读：改数去「变量」页把 主角_魅力 的初值改成 0~100（装进卡时才建那一条）') + '">');
    h.push('<span class="dl-badge"' + (g卡 ? '' : ' data-hg-ml-档="1"') + '>' + 魅档.名 + '</span>');
    if (g卡) {
      h.push('<span class="dl-hint">已停用 —— galgame 用关系阶段与演法，不用魅力（系数恒 1，不进任何计算）</span>');
    } else {
      h.push('<span class="dl-hint" data-hg-ml-倍="1">好感 +N × ' + 魅倍.toFixed(2) + '</span>');
      h.push('<span class="dl-hint">' + esc(魅档.说) + '；<b>只放大获得</b>，掉好感不乘。变量 <code>' + 魅力变量 + '</code></span>');
    }
    h.push('</div>');

    if (!名们.length) {
      h.push('<p class="dl-hint">设定库里还没有人物词条 —— 先去 <b>设定库</b> 建人（这一页不新建人物），建完回来这里就有得配了。</p>');
    } else {
      h.push('<p class="dl-hint">改完数值会自动存进 <code>CARDINFO.' + 普通数据键 + '</code>；' +
        '要让玩家侧真的跑起来，还要点<b>「装进卡」</b> —— 那一步才建 <code>' + 普通前缀 + '&lt;角色&gt;</code> 变量、' +
        '写 <code>' + 统一题('<角色>') + '</code>（<b>一人一条，和 galgame 共用</b>）。</p>');
      h.push('<div class="dl-rows">');
      名们.forEach(function (名) {
        var r = d.角色[名] || { 值: 0 };
        var 档 = 普通档名(r.值);
        h.push('<div class="dl-row" data-hg-row="' + 名 + '">');
        h.push('<span class="dl-npc-n"><b>' + 名 + '</b></span>');
        h.push('<input class="dl-in-n" type="number" min="' + 普通上下.小 + '" max="' + 普通上下.大 + '" step="1" value="' + r.值 + '"' +
          ' data-dl="普通值" data-名="' + 名 + '" title="这一位现在的好感（' + 普通上下.小 + '~' + 普通上下.大 + '，初值按这里设置，未填写时为 0）。改完自动存；想让玩家侧生效再点「装进卡」。这一格和 galgame 的 好感度_ 不是同一套">');
        h.push('<span class="dl-badge" data-hg-badge="' + 名 + '">' + 档.名 + '</span>');
        h.push('<span class="dl-hint">' + esc(档.演) + '</span>');
        if (r.旧) h.push('<span class="dl-badge dl-badge-warn" title="旧版留下的字段（' + esc(Object.keys(r.旧).join('、')) + '）—— 原样保留，没删；现在的设计只用「值」这一格">（旧档）</span>');
        h.push('</div>');
      });
      h.push('</div>');
      h.push('<p class="dl-hint">三档那三句是<b>固定模板</b>（陌生人只说场面话 / 熟人搭把手 / 自己人肯担风险），不在这里改；' +
        '想换口气就装进卡后直接改那条注入条目。</p>');
      if (!页内) {
        h.push('<div class="dl-actions">' +
          '<button class="dl-btn dl-btn-p" data-dl-act="普通装卡" title="建 ' + 普通前缀 + '&lt;角色&gt; 变量 + 写「' + 统一题('<角色>') + '」—— 这一条和 galgame **共用**：切模式时正文会被另一套改写，标题不变，所以不会多出第二条">装进卡（建变量 + 每轮注入）</button>' +
          '</div>');
      }
    }
    h.push('<div class="dl-note" data-dl-out="普通装卡"></div>');
    if (!页内) {
      h.push('<p class="dl-note" data-dl-note="普通装卡"></p>');
    }
    h.push('</div></div>');
    return h.join('');
  }

  /* ---------------- 旧的「五档」接口（保留名字，语义收敛到三档） ---------------- */
  /* 为什么保留：`接口登记` 里 `好感.NPC档名` 是登记过的常用入口，删了会让
     「接口清单」那条门禁红（登记了但运行时没有）。
     语义务必写成三档 —— 原来那版五档（陌生/眼熟/熟络/亲近/交心）已经废弃：
     一个模块里躺两套普通卡模型，谁都不知道该信哪套。

     **老数据怎么办**：那版五档**从来没有落过盘** —— `NPC档` 只是个数组，
     `NPC档名 / NPC注入` 是纯函数，全仓没有任何一行代码把五档写进卡
     （grep 过：只有 `接口登记` 引用这两个名字）。所以不存在「老卡的五档值
     被重算成三档」这件事。为防万一，`规范普通` 仍然把认不出的字段原样留在
     `.旧` 里，界面标「（旧档）」，体检报一条蓝 —— 不静默删数据。 */
  function NPC档名(v) { return 普通档名(v); }
  function NPC注入(人物, 值) {
    var 名 = 文(人物);
    if (!名) return '';
    var 档 = 普通档名(值);
    return '【' + 名 + ' 好感 ' + 普通值(值) + '｜' + 档.名 + '】' + 档.演;
  }

  /* ============================================================
     四、变量与校验
     ============================================================ */
  function 变量表() {
    return []; // 个体档是唯一亲密账，不生成按名字变量。
  }

  function 校验(档) {
    try {亲密值(档);return [];}catch(e){return [{级别:'红',码:'亲密待录或非法',话:String(e.message || e)}];}
  }

  /* ============================================================
     **吃声明**（2026-10-28 · 清单 B4-14 · C-5 的 B 方案）
     ------------------------------------------------------------
     AI 在正文里写一句 `@@H 林玥 +2 因="替她挡了一刀"`，
     协议层把它读成 `{名, 幅, 因}`，**落账在这里**。

     为什么落账必须走程序：
       · 上下限只有一处（galgame -99~100 / 普通卡 0~100）；
       · 档名要跟着重算（30 分跨档了，`关系_` / 档名得变），AI 算不了；
       · 一次一句、日志里有旧值→新值，写错了好查。

     认**两种前缀**（三套关系里这一条只管前两套）：
       好感度_<名>  galgame：-99~100，可选「重算阶段」
       好感_<名>    普通卡：0~100，档名由 `普通档名` 给
     两个都有（galgame 卡里也可能有普通那套）**按 galgame 走** —— 那张卡本来就按六档演。

     @return {账, 改们, 跳过} —— `账` 是新表，不改调用方那份
     ============================================================ */
  function 吃声明(声明们, 账, 选) {
    var 旧账 = (账 && typeof 账 === 'object') ? 账 : {};
    var 新账 = {};
    Object.keys(旧账).forEach(function (k) { 新账[k] = 旧账[k] });
    var o = (选 && typeof 选 === 'object') ? 选 : {};
    var 改们 = [], 跳过 = [], 冲突 = [];
    /* **魅力系数：一次算好，别在循环里每人算一遍**（Q68）。
       何时不用它：① galgame 卡（`选.是否galgame` 或这条走的是 `好感度_` 那套）
       ② 幅度 <= 0（损失不乘）。判定全在 `好感获得` 里，这里只负责把数给它。 */
    var 魅v = 读魅力({ 魅力: o.魅力, 变量: 新账 });

    (声明们 || []).forEach(function (d) {
      if (!d || typeof d !== 'object') return;
      var 名 = 文(d.名);
      var 幅 = Math.round(数(d.幅, 0));
      /* 一次最多三档：AI 会一次写 +20，那是它代替玩家做决定 */
      if (幅 > 3) 幅 = 3;
      if (幅 < -3) 幅 = -3;

      if (!名) { 跳过.push({ 名: '', 话: '没写是谁' }); return }
      if (!幅) { 跳过.push({ 名: 名, 话: '幅度是 0（或者没写）' }); return }

      var gal = ('好感度_' + 名) in 新账;
      var 普 = ('好感_' + 名) in 新账;
      if (o.是否galgame === true && !gal && 普) {
        跳过.push({ 名: 名, 话: '显式开了 galgame，但卡里只有「好感_' + 名 + '」—— 先补上「好感度_' + 名 + '」' });
        return;
      }
      if (!gal && !普) {
        /* 硬写会造一个变量表里没有的键：本轮生效、下一轮读不到 ——
           作者看到「好感加了又没了」，这是最难查的那种错。 */
        跳过.push({ 名: 名, 话: '卡里没有「好感度_' + 名 + '」或「好感_' + 名 + '」—— 先在这张卡里加上她' });
        return;
      }
      /* **两套都开着**（作者 16:31 的口径）：开了 galgame 就以 galgame 为主，
         普通那套该关。这里按 galgame 记，但**必须说一句** ——
         不说的话，普通那套的注入会一直显示旧值，作者会以为「好感没生效」。 */
      if (gal && 普) {
        冲突.push({
          名: 名,
          话: '两套好感都开着（`好感度_' + 名 + '` 和 `好感_' + 名 + '`）—— 这次只记了 galgame 那套；' +
            '普通那套要关掉（去「日常模组 · 普通卡好感」把它删了），不然它会一直停在旧值'
        });
      }

      var 键 = gal ? ('好感度_' + 名) : ('好感_' + 名);
      var 上 = gal ? { 小: -99, 大: 100 } : 普通上下;
      var 旧 = 数(新账[键], 0);
      /* **只乘获得**（Q68）：`好感_` 那套（普通卡）且这一笔是涨的，才乘魅力系数；
         galgame 那套（`好感度_`）与卡片处在 galgame 模式时恒 1 —— 两条任一成立就不乘。
         损失（幅 < 0）在 `好感获得` 里原样返回，所以这里不需要再判一次。 */
      var 幅落 = (gal || o.是否galgame === true) ? 幅 : 好感获得(幅, 魅v, false);
      var 新 = Math.max(上.小, Math.min(上.大, 旧 + 幅落));
      新账[键] = 新;

      var 阶名 = '';
      if (gal) {
        if (typeof o.阶段 === 'function') {
          try { 阶名 = 文(o.阶段(名, 新)) } catch (e) { 阶名 = '' }
          if (阶名) 新账['关系_' + 名] = 阶名;
        }
      } else {
        /* 普通卡没有「阶段」变量，档名只进日志（注入那边自己按值判档）。
           `普通档名()` 返回的是**档对象**（`{名,起,止,演}`），不是字符串 ——
           直接拼进话里会变成 [object Object]。 */
        try {
          var 档物 = 普通档名(新);
          阶名 = 文(档物 && 档物.名);
        } catch (e) { 阶名 = '' }
      }

      改们.push({ 名: 名, 旧: 旧, 新: 新, 实: 新 - 旧, 阶段: 阶名, 因: 文(d.因), 套: gal ? 'galgame' : '普通' });
    });

    return { 账: 新账, 改们: 改们, 跳过: 跳过, 冲突: 冲突 };
  }

  /** 日志用的一句话（**给作者看**，里面可以带数字；AI 看不到它） */
  function 话(改) {
    if (!改) return '';
    var s = 改.名 + ' ' + (改.实 >= 0 ? '+' : '') + 改.实;
    if (改.旧 !== 改.新) s += '（' + 改.旧 + ' → ' + 改.新 + '）';
    if (改.阶段) s += '，现在是「' + 改.阶段 + '」';
    if (改.因) s += '。因为' + 改.因;
    return s;
  }


  // 只读训练家身份是人类关系的身份入口。玩家本人和宝可梦从不进入此账。
  function 关系训练家(原训练家档) {
    if (!原训练家档) return [];
    if (!根.训练家登记) throw Error('缺少训练家身份模块');
    var x = typeof 原训练家档 === 'string' ? JSON.parse(原训练家档) : 原训练家档;
    return 根.训练家登记.规范账(x).人物;
  }

  function 读训练家关系(文本) {
    if (!文本) return {版本:1, 值:{}, 回执:{}};
    var 账 = JSON.parse(文本);
    if (!账 || 账.版本 !== 1 || !账.值 || !账.回执 ||
        typeof 账.值 !== 'object' || Array.isArray(账.值) ||
        typeof 账.回执 !== 'object' || Array.isArray(账.回执) ||
        Object.values(账.值).some(function (v) { return !Number.isInteger(v) || v < 0 || v > 100; }) ||
        Object.values(账.回执).some(function (v) { return v !== true; })) {
      throw Error('人类NPC好感账格式无效');
    }
    return 账;
  }

  function 训练家关系(原账, 原训练家档) {
    var 账 = 读训练家关系(原账);
    return 关系训练家(原训练家档).map(function (人) {
      var id = 人.训练家.id;
      var 值 = Object.hasOwn(账.值, id) ? 账.值[id] : 0;
      var 阶 = 普通档名(值);
      return {id:id, 名:人.名, 值:值, 阶段:阶.名, 话:阶.演};
    });
  }

  function 训练家关系改(原账, 原训练家档, 声明们, 消息) {
    if (!消息 || typeof 消息.会话ID !== 'string' || !消息.会话ID ||
        typeof 消息.消息ID !== 'string' || !消息.消息ID) throw Error('人类NPC好感更新缺少消息身份');
    if (!Array.isArray(声明们) || !声明们.length) throw Error('没有人类NPC好感声明');
    var 账 = 读训练家关系(原账);
    var 回执 = JSON.stringify([消息.会话ID, 消息.消息ID]);
    if (Object.hasOwn(账.回执, 回执)) return {文本:原账, 改们:[], 重复:true};
    var 人们 = new Map(训练家关系(原账, 原训练家档).map(function (x) { return [x.id, x]; }));
    var 本次 = new Set();
    var 改们 = 声明们.map(function (d) {
      var id = d && d.名, 人 = 人们.get(id);
      if (!人) throw Error('这位人类NPC尚未登记，请使用行动索引中的稳定身份');
      if (本次.has(id)) throw Error('同一消息每位人类NPC只能更新一次');
      if (!Number.isInteger(d.幅) || !d.幅 || Math.abs(d.幅) > 3) throw Error('人类NPC好感变化只能为±1至±3');
      本次.add(id);
      // 使用普通关系的增减和档位。动态账不另建按名变量，也不引入Gal的心墙。
      var 计 = 吃声明([d], {['好感_' + id]:人.值});
      var 结 = 计.改们[0];
      if (!结) throw Error('无法计算本次人类NPC好感');
      Object.defineProperty(账.值,id,{value:结.新, enumerable:true, configurable:true, writable:true});
      return Object.assign({},结,{id:id,名:人.名});
    });
    账.回执[回执] = true;
    return {文本:JSON.stringify(账), 改们:改们, 重复:false};
  }

  var API = {
    亲密上限: 亲密上限, 每回合: 每回合, 汇报间隔: 汇报间隔,
    get 亲密档() { return 亲密档表(); }, NPC档: 普通档,
    亲密值: 亲密值, 亲密档名: 亲密档名, 亲密展示: 亲密展示, 加亲密: 加亲密,
    过一回合: 过一回合, 该汇报: 该汇报, 收回合: 收回合, 标变化: 标变化,
    注入: 注入, NPC档名: NPC档名, NPC注入: NPC注入,
    变量表: 变量表, 校验: 校验,
    /* 普通卡好感（一个数 + 三档 + 一条固定模板 · 2026-10-27）：**独立设计**，不是 galgame 的简化版。
       界面在「日常模组 → 💗 普通卡 · 好感」；数据在 `CARDINFO.普通好感`。 */
    普通前缀: 普通前缀, 普通数据键: 普通数据键, 普通上下: 普通上下,
    普通档: 普通档, 普通档表: 普通档表, 普通档名: 普通档名, 普通值: 普通值,
    规范普通: 规范普通, 读普通: 读普通, 存普通: 存普通, 普通角色清单: 普通角色清单,
    普通变量清单: 普通变量清单, 普通注入EJS: 普通注入EJS, 普通合并注入EJS: 普通合并注入EJS, 普通条目: 普通条目,
    合并题: 合并题, 应用合并普通好感: 应用合并普通好感,
    普通写入: 普通写入, 普通体检: 普通体检, 画普通好感段: 画普通好感段, 档句: 档句,
    /* 两套共用（2026-10-28）：标题 / 抬头 / 字段 / 写一条 —— `关系阶段` 也调这几个，
       它那边不许再拼一份标题，否则「共用一条」就是嘴上说说。 */
    统一题: 统一题, 统一抬头: 统一抬头, 统一字段: 统一字段, 写一条: 写一条, 条目话: 条目话,
    吃声明: 吃声明, 话: 话, 训练家关系: 训练家关系, 训练家关系改: 训练家关系改,
    /* 魅力 → 好感获得系数（Q68）：公式 / 档位 / 只乘获得 / 魅力存在哪，全在
       上面「魅力 → 好感获得系数」那一节。**别绕过 `好感获得` 自己乘**。 */
    魅力变量: 魅力变量, 魅力默认: 魅力默认, 魅力上下: 魅力上下, 魅力档: 魅力档,
    魅力数值: 魅力数值, 魅力系数: 魅力系数, 魅力档名: 魅力档名, 好感获得: 好感获得,
    读魅力: 读魅力, 卡里魅力: 卡里魅力, 存魅力: 存魅力, 魅力变量条目: 魅力变量条目
  };
  if (根) 根.好感 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
