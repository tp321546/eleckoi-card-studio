/**
 * 道具效果 —— 「什么时候生效」的那一层。
 *
 * ## 为什么要有这个模块
 *
 * 数据包里 587 个道具，能读出来的只有「加什么」：
 *   弱点保险 `{类型:'能力变化', 变化:{攻击:2, 特攻:2}}`
 *   电气种子 `{类型:'能力变化', 变化:{防御:1}}`
 *
 * **没有一条写了「什么时候加」**。弱点保险是「被效果绝佳招式打中时」，
 * 电气种子是「在电气场地上登场时」，胆怯球是「被威吓时」。
 * 按「一上场就 +2」实现的话，十三条全是错的 —— 所以宁可不做。
 * 现在 `data/pokemon/道具效果.json` 把它们补齐，这个模块负责按触发时机调。
 *
 * ## 触发时机只有八种
 *
 *   持有时     —— 只改面板/伤害，不产生事件（讲究系列、进化奇石、属性增强道具）
 *   开场       —— 登场一次（种子、狂暴基因）
 *   出招       —— 这一击的增伤与反伤（生命宝珠、达人带）
 *   被打中     —— 挨打之后（球根、雪球、亚开果）
 *   被克制打中 —— 只在效果绝佳时（弱点保险、谜芝果）
 *   被威吓     —— 攻击被降时（胆怯球）
 *   中状态     —— 挂上异常时（解状态树果）
 *   回合末     —— 每回合结算（剩饭、黑色污泥、火焰宝珠、残血吃果）
 *
 * **一次性道具用 `方.道具用[原名]` 记**，不删 `档.携带` ——
 * 删了的话下一场就没了，而道具是「这一场吃掉、下一场还在」。
 */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window
    : ((typeof global !== 'undefined') ? global : this);

  function 状态施加选项(态,基础) {
    var M=根.宝可梦异常;
    if (态 && 态.选项 && 态.选项.模式 === 'pokemon' && (!M || typeof M.状态选项 !== 'function')) throw new Error('缺少宝可梦异常模块，拒绝施加未经校验的宝可梦状态');
    return M && typeof M.状态选项 === 'function' ? M.状态选项(态,基础) : 基础;
  }

  function 数(x) { x = Number(x); return isFinite(x) ? x : 0 }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 夹(v, a, b) { return v < a ? a : (v > b ? b : v) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 是对象(x) { return !!x && typeof x === 'object' && !是数组(x) }

  /* 宝可梦品阶投影标记：只认 宝可梦品阶.js 写出的合法形状。
     其它来源的 `宝可梦品阶投影` 字段一律当作没有，避免拿半截标记去改数值。 */
  function 投影标记(it) {
    var p = it && it.宝可梦品阶投影;
    if (!p || typeof p !== 'object' || p.版本 !== 1) return null;
    if (!Number.isInteger(p.档位) || p.档位 < 0 || p.档位 > 4) return null;
    if (typeof p.倍率 !== 'number' || !isFinite(p.倍率)) return null;
    return p;
  }
  function 投影倍率(it) { var p = 投影标记(it); return p ? p.倍率 : 1 }
  /* 馈赠身份只认生成器写出的两个稳定标记；无方查询仍保留目录展示，不在这里拦。 */
  function 是馈赠条目(it) {
    return !!(it && (it.馈赠 === true || (typeof it.id === 'string' && it.id.indexOf('gift_') === 0)));
  }

  /* 数一个单位身上某个状态的现有层数（与开场逐层施加用同一口径）。 */
  function 状态层数(态, 谁, id) {
    var Z = 根.状态;
    var 表v = (态 && 态.状态表) || (Z && typeof Z.表 === 'function' ? Z.表({}) : null);
    var 键 = (表v && Z && typeof Z.找 === 'function') ? Z.找(表v, id) : '';
    var 要 = 键 || 文(id);
    var 列 = (谁 && 谁.状态) || [];
    for (var i = 0; i < 列.length; i++) {
      if (列[i] && 文(列[i].状态) === 要) return Math.max(1, 数(列[i].层));
    }
    return 0;
  }

  var 索引 = null;
  var 登记键=Object.create(null),登记过的场=Object.create(null);
  function 规范登记快照(x){
    if(!根.战斗输入快照)throw Error('缺少动态道具登记快照模块');
    if(!x || typeof x!=='object' || Array.isArray(x))throw Error('动态道具登记快照格式无效');
    var v=根.战斗输入快照.建立({登记:x}).值.登记;
    if(!v)throw Error('动态道具登记只支持完整JSON定义');
    Object.keys(v).forEach(function(k){var t=v[k];if(!t || typeof t!=='object' || Array.isArray(t) || !文(t.名) || (k!==文(t.名) && k!==文(t.原名)))throw Error('动态道具登记别名与定义不符');});
    return v;
  }
  function 登记快照(){var out={},t=表();Object.keys(登记键).sort().forEach(function(k){Object.defineProperty(out,k,{value:t[k],enumerable:true,writable:true,configurable:true});});return 规范登记快照(out);}
  function 登记文本(x){function 排(v){if(Array.isArray(v))return v.map(排);if(v && typeof v==='object'){var o={};Object.keys(v).sort().forEach(function(k){Object.defineProperty(o,k,{value:排(v[k]),enumerable:true});});return o;}return v;}return JSON.stringify(排(x));}
  function 核对本场登记(id,x){var v=规范登记快照(x),text=登记文本(v);if(typeof id!=='string' || !id || (登记过的场[id] && 登记过的场[id]!==text) || 登记文本(登记快照())!==text)throw Error('本场动态道具定义已变化，保留存档但不能继续，请重新开战');登记过的场[id]=text;return true;}
  function 恢复本场登记(id,x){
    var v=规范登记快照(x),text=登记文本(v);
    if(登记过的场[id])return 核对本场登记(id,v);
    var now=登记快照();
    if(Object.keys(now).length && 登记文本(now)!==text)throw Error('当前动态道具登记与本场定义不同，请重新开战');
    var t=表();Object.keys(v).forEach(function(k){Object.defineProperty(t,k,{value:v[k],enumerable:true,writable:true,configurable:true});登记键[k]=true;});
    return 核对本场登记(id,v);
  }

  /* ============================================================
     **「按效果类型放行」的那张白名单**（2026-11-01 · 道具这一道闸）
     ------------------------------------------------------------
     原来的判据是**数据形状**：`触发 || 吃` 两个字段有其一就进门。
     于是 193 件「有效果、没写触发」的道具被一句话 `return` 掉，
     而且**连它们是什么类型都没人看过** —— 静默，事后也无从查。

     现在判据换成**类型**：只有本表里有落地函数的 `效果[].类型` 才进门。
     空表 = 一件都不放行 —— 这是**当前**的状态，不是漏写：

       形态变化 155 件（超进化 93 / 强制 62）
             需要形态表 + 战斗期改写单位，本模块没有这条路径，放进来也一分不涨
       Z结晶    35 件
             Z 招式走 `战斗页.Z纯晶()`，读的是作者填的 `档.Z纯晶`，不读这里
       自然之恩 20 件
             只给招式「自然之恩」提供威力，全仓没有一处读 `效果.威力`

     一句话：**门后面是空的。** 无条件开闸只会把 193 条没有消费方的数据
     塞进索引 —— 战斗结果一个数都不会变，还会让 10 件能用的树果被同名空壳
     顶掉（`tests/道具效果.js` 里有这 10 条的反证）。
     要让它们真生效，缺的是数据（补 `触发`）与引擎（形态表 / Z / 自然之恩），
     不是这道闸。

     **落地一类，就往这里加一条** `类型: function (态, 方, 效, 事) {…}`
     —— 闸会自己为那一类打开，`表()` 不用再动。
     ============================================================ */
  var 效果落地 = {};

  /** 这件道具的 `效果[]` 里，有没有**已经落地**的类型。
   *  空表阶段恒 false —— 这是有意的：没落地就进来，等于把静默失败搬个地方。 */
  function 可放行(it) {
    var 效 = 是数组(it && it.效果) ? it.效果 : [];
    for (var i = 0; i < 效.length; i++) {
      var t = 文(效[i] && 效[i].类型);
      if (t && typeof 效果落地[t] === 'function') return true;
    }
    return false;
  }

  /** 现在白名单里有哪几类（空数组 = 一类都没落地） */
  function 效果类型们() { return Object.keys(效果落地) }

  /**
   * 被闸挡在门外的道具清单 —— **把「静默」变成可查**。
   *
   * 以前这些件在 `表()` 里第一句就 `return`，没有任何地方能看到它们；
   * 作者配了「妙蛙花进化石」不生效，只能靠猜。这个函数不改任何行为，
   * 只把「谁被挡、因为什么」列出来：`类型们` 非空 = 那一类还没落地；
   * 空 = 这件连效果都没有。
   *
   * @returns {Array} [{ 原名, 名, 类型们, 为什么 }]
   */
  function 未放行() {
    var 出 = [];
    var D = 根.宝可梦数据;
    if (!D || !是数组(D.道具)) return 出;
    D.道具.forEach(function (it) {
      if (!it || !文(it.原名)) return;
      if (it.触发 || it.吃 || 可放行(it)) return;
      var 类 = [];
      (是数组(it.效果) ? it.效果 : []).forEach(function (e) {
        var t = 文(e && e.类型);
        if (t && 类.indexOf(t) < 0) 类.push(t);
      });
      出.push({
        原名: 文(it.原名), 名: 文(it.名), 类型们: 类,
        为什么: 类.length ? '效果类型未落地' : '无效果'
      });
    });
    return 出;
  }

  /** 手写效果表：键是道具的**英文原名**（编号不可靠，见 E-165） */
  function 表() {
    if (索引) return 索引;
    索引 = Object.create(null);
    var D = 根.宝可梦数据;
    if (!D || !是数组(D.道具)) return 索引;
    D.道具.forEach(function (it) {
      if (!it || !文(it.原名)) return;
      /* 闸（2026-11-01）：**按效果类型放行**，不是按数据形状。
         以前这里只认 `触发 / 吃` 两个字段，193 件「有效果、没写触发」的
         一并挡掉且不留痕 —— 现在多一条出口：`效果[].类型` 已在 `效果落地`
         里的才进。空表 = 一件不放行，理由与验收标准都写在上面的注释里。 */
      if (!(it.触发 || it.吃 || 可放行(it))) return;
      /* 两个键都登记：`档.携带` 有的写英文原名、有的写中文名（作者填的时候两种都有）。
         只认一种的话，另一半会静默不生效 —— 看起来就是「这个道具在卡里没用」。 */
      索引[it.原名] = it;
      if (文(it.名)) 索引[it.名] = it;
      if (文(it.id)) 索引[it.id] = it;
    });

    /* ---------------- 神兽馈赠（2026-10-21 补） ----------------
       142 件普通 + 50 件高级，以前**一件都没有代码读** ——
       `data/神兽-馈赠.js` 躺在那里，界面上写着「攻击 +20%」，
       打起来一点都不加，而且不报错。
       它们的字段是另一套（`乘` / `加` / `属性乘` / `属性加` / `每回合` / `开局状态`），
       这里就地转成和道具同一套形状：`乘` → `属性乘`（1+值），`加` → `属性加`。
       不转的话，驱动层一个字段都认不出来。 */
    (D.物品表 ? D.物品表() : []).filter(function(g) { return g && g.馈赠 }).forEach(function(g) {
      if (!文(g.名)) return;
      var it = { id:g.id, 名:文(g.名), 原名:文(g.原名)||文(g.名), 触发:'持有时', 馈赠:true, 来源神兽原名:g.来源神兽原名, 馈赠槽位:g.馈赠槽位, 品阶:g.品阶名, 说明:文(g.说明) };
      var 乘 = {}, 加 = {};
      Object.keys(g.乘 || {}).forEach(function(k) { 乘[k] = 1 + 数(g.乘[k]) });
      Object.keys(g.属性乘 || {}).forEach(function(k) { 乘[k] = (乘[k] == null ? 1 : 乘[k]) * (1 + 数(g.属性乘[k])) });
      Object.keys(g.加 || {}).forEach(function(k) { 加[k] = 数(g.加[k]) });
      Object.keys(g.属性加 || {}).forEach(function(k) { 加[k] = (加[k] == null ? 0 : 加[k]) + 数(g.属性加[k]) });
      if (Object.keys(乘).length) it.属性乘 = 乘;
      if (Object.keys(加).length) it.属性加 = 加;
      if (g.每回合) it.每回合 = g.每回合;
      if (g.开局状态) it.开局状态 = g.开局状态;
      if (g.限制) it.限制 = g.限制;
      it.锁招 = (g.限制 || []).some(function(r) { return (typeof r === 'string' ? r : r && r.话) === '只能使用同一个招式' });
      索引[it.名] = it;
      if (文(it.原名)) 索引[it.原名] = it;
      var k=文(g.id);k&&k!=="__proto__"&&k!=="prototype"&&k!=="constructor"&&(索引[k]=it);
    });
    return 索引;
  }

  // 身份列表不缓存有效性；每次按明确玩法及当前特性判断。
  // Showdown sim/pokemon.ts ignoringItem / data/items.ts ignoreKlutz。
  // 非序列化关联：读取当前战场，不缓存会被替换的环境对象。
  var 持物战场 = new WeakMap();
  function 关联战场(方,态) { if(方 && typeof 方==='object' && 态)持物战场.set(方,态);return 方; }
  function 继承战场(副,原) { return 关联战场(副,原 && 持物战场.get(原)); }
  /* 新公开入口：把「选项」挂到方上，供尚未直接传选项的调用链读取本场配置。
     复用 持物战场 WeakMap；已有真实战场时不覆盖，避免把本场环境换掉。 */
  function 关联选项(方,选项) {
    if(方 && typeof 方==='object' && 选项 && typeof 选项==='object' && !持物战场.get(方)) {
      持物战场.set(方,持物战场.get(选项) || { 选项:选项, 环境:选项.环境 || {} });
    }
    return 方;
  }
  function 持物有效(方,值,选项) {
    var mode=选项 && 选项.模式 || 方 && 方.持物模式;
    if(mode!=='pokemon')return true;
    var B=根.战斗模块,D=根.宝可梦数据;
    if(!B || !B.特性条 || !B.有效特性条 || !D || !D.查道具)throw Error('宝可梦持物有效性缺少特性或道具身份入口');
    var item=D.查道具(值),ability=B.有效特性条(方);
    if(item && Array.isArray(item.分类) && item.分类.includes('isPrimalOrb'))return true;
    var 场=方 && 持物战场.get(方) || 选项 && 持物战场.get(选项);
    var 空间=场 && 场.环境 && 场.环境.宝可梦空间 && 场.环境.宝可梦空间.魔法空间;
    if(场 && 场.选项 && 场.选项.模式==='pokemon' && 空间 && Number(空间.剩余)>0)return false;
    if((方 && 方.状态 || []).some(function(x){return x && x.状态==='st_查封' && Number(x.剩余)>0;}))return false;
    return !ability || ability.id!=='ab_klutz' || !!(item && Array.isArray(item.分类) && (item.分类.includes('ignoreKlutz') || item.分类.includes('isPrimalOrb')));
  }
  function 有效携带(方,选项) { return 携带的(方).filter(function(x){return 持物有效(方,x,选项);}); }

  function 携带项(方) {
    var 档 = 方 && 方.档 || 方 || {}, 列 = [];
    ['携带','携带道具','装备','持物'].some(function(k) { if(Object.prototype.hasOwnProperty.call(档,k)) { 列=档[k]; return true; } return false; });
    return 是数组(列) ? 列 : (列 == null ? [] : [列]);
  }

  /** 这个单位身上带着什么（档中的持物项）。
   * 通用效果使用英文原名记一次性道具，中文/英文混写也只会消费一次。 */
  function 携带的(方) {
    var 列 = 携带项(方);
    var 见 = Object.create(null), D=根.宝可梦数据;
    return 列.map(function(x) {
      var n=D && D.物品键 ? D.物品键(x) : typeof x==='string'?x:x && (x.id||x.原名||x.名);
      if (!n || ['__proto__','prototype','constructor'].indexOf(n)>=0) return '';
      var it=条目(n), 身份=it && (it.id||it.原名||it.名)||n;
      if (见[身份]) return ''; 见[身份]=true;
      return it && (it.原名||it.名)||n;
    }).filter(Boolean);
  }

  /* ============================================================
     **俗称别名**（2026-11-01 · 加在「查名」这一层）
     ------------------------------------------------------------
     数据里是官方译名，作者写的是口语：写「剩饭」查不到「吃剩的东西」，
     `条目()` 返回 null —— 于是零效果、零报错，作者只会以为「这个道具没用」。
     归一放在这里，是因为**所有查询都经过 `条目()`**（`携带的()` 也只是先查再翻原名）；
     散到每个调用点去过一遍，迟早漏一处。

     **每条右边都必须是数据里真实存在的 `道具[].名`**，来源写在行尾。
     认不出来的关系一律不写 —— 编出来的别名比不认更坏：
     作者写对了却被悄悄改到另一件道具上，比查不到还难查。
     ============================================================ */
  var 别名 = {
    '剩饭': '吃剩的东西',     /* Leftovers · 老译名；数据名「吃剩的东西」 */
    '专爱头带': '讲究头带',   /* Choice Band · 「专爱」是「讲究」的旧译 */
    '专爱眼镜': '讲究眼镜',   /* Choice Specs */
    '专爱围巾': '讲究围巾',   /* Choice Scarf */
    '专头': '讲究头带',       /* 专爱头带的简称 */
    '专眼': '讲究眼镜',
    '专围': '讲究围巾',
    '背心': '突击背心',       /* Assault Vest · 数据里只有这一件「背心」 */
    '突袭背心': '突击背心',   /* 常见笔误 */
    '命玉': '生命宝珠'        /* Life Orb · 社区简称 */
  };

  /** 别名归一：认得的换成真名，认不得的原样返回（**不猜**） */
  function 归一别名(名) { var n = 文(名); return Object.prototype.hasOwnProperty.call(别名,n) ? 别名[n] : n }

  /* 没查到的名字 —— 记下来，**别让它静默**。
     以前 `条目('火箭炮')` 返回 null 就结束了，作者看不到任何东西。 */
  var 未命中表 = [];

  /** 两个名字有多像（0~1）。只用来提示「是不是想写 X」，不改任何行为 */
  function 像度(a, b) {
    a = 文(a); b = 文(b);
    if (!a || !b) return 0;
    var 同 = 0, 见 = {};
    for (var i = 0; i < b.length; i++) 见[b.charAt(i)] = 1;
    for (var j = 0; j < a.length; j++) if (见[a.charAt(j)]) 同++;
    return (2 * 同) / (a.length + b.length);
  }

  /** 最像的候选（别名右值 + 表里所有键）。没一个够像就返回 '' —— **不给错提示** */
  function 疑是(名) {
    var t = 表(), 候 = [], 见 = {};
    Object.keys(别名).forEach(function (k) {
      var v = 别名[k];
      if (!见[v]) { 见[v] = 1; 候.push(v) }
    });
    Object.keys(t).forEach(function (k) {
      if (!见[k]) { 见[k] = 1; 候.push(k) }
    });
    var 最 = '', 分 = 0;
    for (var i = 0; i < 候.length; i++) {
      var s = 像度(名, 候[i]);
      if (s > 分) { 分 = s; 最 = 候[i] }
    }
    return 分 >= 0.5 ? 最 : '';
  }

  /** 裸查：别名归一后查表，**不出声**（`提示()` 要用它，出声会自己递归） */
  function 裸查(名) {
    var D=根.宝可梦数据, n=D && D.物品键 ? D.物品键(名) : typeof 名==='string'?名:'';
    if (!n || ['__proto__','prototype','constructor'].indexOf(n)>=0) return null;
    var t=表(), 标准=D && D.查道具 && D.查道具(n);
    return t[n] || t[归一别名(n)] || 标准 && (t[标准.id] || t[标准.原名] || t[标准.名]) || null;
  }

  /** 数据里到底有没有这个名字（不管闸放没放行）。
   *  分开判，是为了「写错名」和「有这件但没落地」给出**两句话** ——
   *  混成一句「未找到」会让作者去改名字，而问题其实在数据/引擎那一层。 */
  function 道有(名) {
    var n = 文(名), D = 根.宝可梦数据;
    if (!n || !D || !是数组(D.道具)) return false;
    n = 归一别名(n);
    for (var i = 0; i < D.道具.length; i++) {
      var it = D.道具[i];
      if (!it) continue;
      if (文(it.id) === n || 文(it.名) === n || 文(it.原名) === n) return true;
    }
    return false;
  }

  function 已接官方专属(值) {
    var D = 根.宝可梦数据, item = D && D.查道具 && D.查道具(值);
    return !!item && 官方专属规则.some(function (r) { return r.道具ID === item.id; });
  }

  /**
   * 查不到时给作者看的那一句。查得到返回 ''。
   * 两种「没有」要分开说：
   *   写错名  →「未找到道具：火箭炮」/「…（是不是想写「吃剩的东西」？）」
   *   有但没落地 →「道具「妙蛙花进化石」在数据里有，但它的效果还没落地（这一场不结算）」
   */
  function 提示(名) {
    if (裸查(名) || 已接官方专属(名)) return '';
    var n = 文(名);
    if (道有(n)) return '道具「' + n + '」在数据里有，但它的效果还没落地（这一场不结算）';
    var 疑 = 疑是(n);
    return '未找到道具：' + n + (疑 ? '（是不是想写「' + 疑 + '」？）' : '');
  }

  /** 这一场查过但没查到的名字（去重，最多留 50 条） */
  function 未命中() { return 未命中表.slice() }

  /** 清空未命中记录（换一场 / 跑测试时用） */
  function 清未命中() { 未命中表.length = 0 }

  /* 只记「真的查不到」的 —— 「有这件但没落地」由 `未放行()` 那份清单管，
     两处都记会让作者在两份名单里找同一个问题。 */
  function 记未命中(名) {
    var n = 文(名);
    if (!n || 道有(n) || 已接官方专属(n) || 未命中表.indexOf(n) >= 0) return;
    if (未命中表.length < 50) 未命中表.push(n);
    try { console.warn('[道具效果] ' + 提示(n)) } catch (e) {}
  }

  /**
   * 按名查条目 —— **别名在这里归一，查不到会出声**。
   * 返回 null 是「真的没有这件道具」，不是「我没查」；
   * 要一句话解释（给界面/日志用）就调 `提示(名)`。
   */
  function 条目(名, 方) {
    var D=根.宝可梦数据;
    if (D && D.物品键 && !D.物品键(名)) return null;
    var it = 裸查(名);
    if (!it) { 记未命中(名); return it; }
    /* 无方 = 原来的纯查表，保持所有旧调用与 携带的() 的归一口径。 */
    if (!方 || typeof 方 !== 'object') return it;
    var 场 = 持物战场.get(方);
    var 选 = 场 && 场.选项;
    if (!选 || 选.模式 !== 'pokemon') return it;
    var M = 根.Mod层;
    /* 持有效果同样受本场开关约束：关闭 / 缺快照时既有持物保留身份，但不提供加成。 */
    if (是馈赠条目(it) && (!M || typeof M.本场生效 !== 'function' || M.本场生效(选.mod配置, 'mod_legend_gift') !== true)) return null;
    if (!M || typeof M.本场生效 !== 'function' || M.本场生效(选.mod配置, 'mod_item_tier') !== true) return it;
    var P = 根.宝可梦品阶;
    if (!P || typeof P.投影 !== 'function') throw new Error('宝可梦品阶已启用，但缺少宝可梦品阶模块，无法投影道具品阶');
    if (!D || typeof D.查道具 !== 'function') throw new Error('宝可梦品阶投影缺少宝可梦道具数据入口');

    var 键 = D.物品键 ? D.物品键(名) : 名;
    var 元数据 = D.查道具(键 || 名) || null;
    var 标准ID = 文(元数据 && 元数据.id) || 文(it.id) || 文(键) || 文(名);
    var 档位, 有档 = false;
    /* 同一物品可能被写成字符串、对象或别名；按稳定 ID 找回原始持物对象，
       品阶只从作者自己的持物项上读，不从索引/元数据反推。 */
    携带项(方).forEach(function (v) {
      var 归一 = D.物品键 ? D.物品键(v) : (typeof v === 'string' ? v : v && (v.id || v.原名 || v.名));
      var 件 = D.查道具(归一 || v);
      var id = 文(件 && 件.id) || 文(归一) || 文(v && typeof v === 'object' ? (v.id || v.原名 || v.名) : v);
      if (!id || id !== 标准ID) return;
      var 档 = (v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, '品阶') && v.品阶 !== undefined) ? v.品阶 : 1;
      if (!有档) { 档位 = 档; 有档 = true; return; }
      if (档位 !== 档) throw new Error('道具「' + (文(it.名) || 文(名)) + '」在携带项里出现了多个品阶（' + 档位 + ' 与 ' + 档 + '），无法确定用哪一个；请只保留一个品阶');
    });
    if (!有档) 档位 = 1;
    return P.投影(it, 档位, { 模式:'pokemon', mod配置:选.mod配置, 元数据:元数据 });
  }
  function 用过(方, 名) { return !!(方 && 方.道具用 && 方.道具用[名]) }
  function 记用(方, 名) { if (!方) return; (方.道具用 = 方.道具用 || {})[名] = true }

  /**
   * 注册「作者自定义道具」—— 来自 `物品绑定`（2026-10-21 夜）。
   *
   * 为什么非要有这个口子：这里所有查询都是**按名字**（`条目(名)`），
   * 作者在绑定界面里配的装备/丹药不在 `pk-道具.js` 里 ——
   * 不注册的话 `条目(名)` 恒 null，于是 `持有时` 收不到任何倍率、
   * `减伤倍` 返回 1、`保命` 永远 false：**配了等于没配，一句错都不报**。
   *
   * 只往索引里加条目，**不动内置表、不动任何公式**。
   * 同一个名字再注册会覆盖（作者改完参数重新开战就该用新的）。
   *
   * @param {Array} 条们 [{ id, 名, 原名, 触发, 属性乘:{}, 属性加:{}, … }]
   * @returns {number} 注册后索引里的总条数（0 = 什么都没注册进去）
   */
  function 注册(条们) {
    if (!是数组(条们) || !条们.length) return Object.keys(表()).length;
    var 待=[];
    条们.forEach(function (it) {
      if (!是对象(it)) return;
      var 名 = 文(it.名), 原 = 文(it.原名) || 名;
      if (!名) return;
      var clone=根.战斗输入快照 && 根.战斗输入快照.建立({条:it}).值.条;
      if(!clone)throw Error('动态道具登记只支持完整JSON定义');
      it=clone;
      /* `携带的()` 会把中文名翻成 `原名` 再查，所以两个键都得有 */
      it.原名 = 原;
      if (!是对象(it.属性乘)) it.属性乘 = {};
      if (!是对象(it.属性加)) it.属性加 = {};
      if (!文(it.触发)) it.触发 = '持有时';
      待.push({名:名,原:原,条:it});
    });
    var t = 表(),加=0; /* 所有定义先校验，失败不部分覆盖已有索引。 */
    待.forEach(function(x){var 名=x.名,原=x.原,it=x.条;
      t[原] = it;
      t[名] = it;
      登记键[原]=true;登记键[名]=true;
      加++;
    });
    return 加;
  }

  /**
   * 未最终进化 = 道具「进化奇石」的条件。
   *
   * 三级判据，从准到粗：
   *   ① 档里显式写了 `未最终进化` / `最终进化` —— 作者说了算
   *   ② `进化链.链(名)` 能给出一条链 → 看它在链里的位置（妙蛙种子 0/3 = 未最终）
   *   ③ 都没有 → **放行**。宁可多给一份加成，也不要让一个道具静默失效 ——
   *      静默失效最难查：作者会以为「进化奇石没用」，然后去调别的地方。
   */
  function 未最终进化(方) {
    var d = (方 && 方.档) || {};
    if (d.未最终进化 != null) return !!d.未最终进化;
    if (d.最终进化 === true) return false;
    var L = 根.进化链;
    if (L && typeof L.链 === 'function') {
      try {
        var 名 = 文(d.名) || 文(d.原名) || 文(方 && 方.名);
        var 链 = L.链(名);
        if (链 && 链.length > 1) {
          var 位 = 链.indexOf(名);
          if (位 >= 0) return 位 < 链.length - 1;
        }
        if (链 && 链.length === 1) return false;   /* 单段，本来就没有「最终形态」 */
      } catch (e) {}
    }
    return true;
  }

  /* ---------------- 一、持有时：面板与伤害 ---------------- */

  /**
   * 返回 { 属性乘:{攻击:1.5}, 通用增伤, 物理增伤, 特殊增伤, 克制增伤, 元素增伤:[{元素,比例}], 禁变化 }
   * **没有携带道具时全部是 1 / 空** —— 零副作用。
   */
  function 持有时(方, 含出招) {
    var 出 = { 属性乘: {}, 属性加: {}, 通用增伤: 1, 物理增伤: 1, 特殊增伤: 1, 克制增伤: 1, 元素增伤: [], 禁变化: false, 名们: [] };
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it) return;
      if (it.一次性 && 用过(方, 原名)) return; // 常驻加成也尊重本场消耗
      /* 「持有时」是常驻倍率；「出招」里也有倍率类（生命宝珠 ×1.3）——
         它不常驻在面板上，只乘这一击，所以要一起收进来，不能只认 '持有时'。 */
      var 算 = it.触发 === '持有时' || (含出招 && it.触发 === '出招');
      if (!算) return;
      if (it.条件 && it.条件['未最终进化'] && !未最终进化(方)) return;
      出.名们.push(文(it.名) || 原名);
      Object.keys(it.属性乘 || {}).forEach(function (k) {
        出.属性乘[k] = (出.属性乘[k] == null ? 1 : 出.属性乘[k]) * 数(it.属性乘[k]);
      });
      /* 平加（馈赠的 `加:{防御:6}` / `属性加:{敏捷:8}`）：和乘同一个通道，
         但量纲是「点」，不能折成百分比 —— 折了以后 +6 会变成「按基数放大」。 */
      Object.keys(it.属性加 || {}).forEach(function (k) {
        出.属性加[k] = (出.属性加[k] == null ? 0 : 出.属性加[k]) + 数(it.属性加[k]);
      });
      if (数(it.增伤通用) > 0) 出.通用增伤 *= 数(it.增伤通用);
      if (数(it.物理增伤) > 0) 出.物理增伤 *= 数(it.物理增伤);
      if (数(it.特殊增伤) > 0) 出.特殊增伤 *= 数(it.特殊增伤);
      if (数(it.克制增伤) > 0) 出.克制增伤 *= 数(it.克制增伤);
      if (it.增伤 && 文(it.增伤.元素)) 出.元素增伤.push({ 元素: 文(it.增伤.元素), 比例: 数(it.增伤.比例) });
      if (it.禁变化) 出.禁变化 = true;
    });
    return 出;
  }

  /** 面板倍率（讲究头带 ×1.5、进化奇石 ×1.5…）。没有道具恒 1 */
  function 面板倍(方, 键) {
    var 乘 = 持有时(方).属性乘;
    var v = 数(乘[键]);
    return v > 0 ? v : 1;
  }

  /** 面板平加（馈赠的 `加:{防御:6}`）。没有道具恒 0 */
  function 面板加(方, 键) {
    var 加 = 持有时(方).属性加;
    return 数(加[键]);
  }

  /** 会心等级加成（焦点镜 / 锐利之爪）：一级约 +12.5% 暴击率 */  function 会心加(方) {
    var 加 = 0;
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || it.触发 !== '持有时') return;
      if (it.一次性 && 用过(方, 原名)) return; // 常驻加成也尊重本场消耗
      if (it.条件 && it.条件['未最终进化'] && !未最终进化(方)) return;
      if (数(it.会心加) > 0) 加 += 数(it.会心加);
    });
    return 加;
  }

  /** 命中倍（广角镜 ×1.1）。没有道具恒 1 */
  function 命中倍(方) {
    var 倍 = 1;
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || it.触发 !== '持有时') return;
      if (it.一次性 && 用过(方, 原名)) return; // 常驻加成也尊重本场消耗
      if (it.条件 && it.条件['未最终进化'] && !未最终进化(方)) return;
      if (数(it.命中倍) > 0) 倍 *= 数(it.命中倍);
    });
    return 倍;
  }

  /** 气势披带：满血时该倒而没倒。返回那件道具，没有就 null（不改任何东西） */
  function 保命(方) {
    var 出 = null;
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || !it.保命) return;
      if (it.一次性 && 用过(方, 原名)) return;
      出 = { 原名: 原名, it: it };
    });
    return 出;
  }

  /** 这一击的增伤倍（生命宝珠 ×1.3、达人带克制 ×1.2、木炭火招 ×1.2） */
  function 增伤倍(方, 元素, 类型, 克制倍) {
    var h = 持有时(方, true);
    var 倍 = h.通用增伤;
    if (文(类型) === '物理') 倍 *= h.物理增伤;
    else if (文(类型) === '特殊') 倍 *= h.特殊增伤;
    (h.元素增伤 || []).forEach(function (x) {
      if (x.元素 === 文(元素)) 倍 *= 1 + 数(x.比例);
    });
    if (数(克制倍) > 1) 倍 *= h.克制增伤;
    return 倍;
  }

  /* ---------------- 二、通用：把一件道具的「结果」落地 ---------------- */

  function 给能力(目标, 表, 事, 谁) {
    Object.keys(表 || {}).forEach(function (k) {
      var n = Math.round(数(表[k]));
      if (!n) return;
      if (k === '暴击率') {
        目标.增益.暴击率 = 夹(数(目标.增益.暴击率) + n, -6, 6);
        事.说明.push('【' + 谁 + '】更容易击中要害');
        return;
      }
      目标.增益[k] = 夹(数(目标.增益[k]) + n, -6, 6);
      事.说明.push('【' + 谁 + '】' + 目标.名 + ' ' + k + (n > 0 ? ' +' : ' ') + n);
    });
  }

  function 回复(态, 事, 目标, 原名, it, 比例, 点) {
    var 前 = 数(目标.当前生命), 上 = 数(目标.最大生命);
    var 量 = 数(点) > 0 ? 数(点) : Math.round(上 * 数(比例));
    量 = Math.min(量, Math.max(0, 上 - 前));
    if (量 <= 0 || 前 <= 0 || 数(目标.禁疗) > 0) return 0;
    var Z = 根.状态;
    var 状 = Z && Z.影响 && Z.影响(目标, {表:态 && 态.状态表, 红线:态 && 态.红线});
    if (状 && 状.禁回复) return 0;
    目标.当前生命 = Math.min(上, 前 + 量);
    if (态 && 态.选项 && 态.选项.模式 === 'pokemon' && 目标.当前生命 > 前) {
      var id = 目标.档 && 目标.档.个体ID || 目标.个体ID;
      var 名 = 文(目标.名), 道具ID = 文(it.id || 原名), 道具名 = 文(it.名) || 原名;
      var key = 'item:' + 道具ID + ':heal';
      if (typeof id !== 'string' || !id || id.trim() !== id || /[\u0000-\u001f\u007f]/.test(id)) {
        (态.来源记录诊断 || (态.来源记录诊断 = [])).push({sourceKind:'held-item',sourceKey:key,reason:'missing-stable-individual-id'});
      } else {
        (事.实际回复 || (事.实际回复 = [])).push({
          sourceKind:'held-item', sourceKey:key, itemID:道具ID, itemName:道具名,
          sourceID:id, targetID:id, sourceName:名, targetName:名,
          hpBefore:前, hpAfter:目标.当前生命, maxHP:上,
          actualHealing:目标.当前生命 - 前, round:态.回合
        });
      }
    }
    return 量;
  }

  function 解状态(态, 目标, 列, 事) {
    var Z = 根.状态;
    if (!Z || !是数组(目标.状态) || !目标.状态.length) return;
    var 全 = (是数组(列) ? 列 : []).indexOf('全部') >= 0;
    var 留 = [], 解了 = [];
    目标.状态.forEach(function (x) {
      var 名 = x.状态;
      var 定 = Z.表 ? Z.表({ 规则包: 态 && 态.规则包 })[Z.找(Z.表({ 规则包: 态 && 态.规则包 }), 名) || 名] : null;
      var 显 = 定 ? 定.名 : 名;
      if (全 || (是数组(列) && 列.indexOf(显) >= 0) || (是数组(列) && 列.indexOf(名) >= 0)) 解了.push(显);
      else 留.push(x);
    });
    if (!解了.length) return;
    目标.状态 = 留;
    事.说明.push('解除了 ' + 解了.join('、'));
  }

  /**
   * 把一件道具落地。`时机` 只影响文案，不改行为。
   * 返回是否真的发生了（用于「一次性」与日志）。
   */
  function 用(态, 目标, 原名, it, 事, 时机) {
    var 名 = 文(it.名) || 原名;
    var 吃了 = false;

    if (it.吃) {
      var c = it.吃;
      if (数(c.回复) > 0 || 数(c.回复点) > 0) {
        var 回 = 回复(态, 事, 目标, 原名, it, c.回复, c.回复点);
        if (回 > 0) { 事.说明.push('【' + 名 + '】回复 ' + 回); 吃了 = true }
      }
      if (c.解状态) { 解状态(态, 目标, c.解状态, 事); 吃了 = true }
      if (c.能力) { 给能力(目标, c.能力, 事, 名); 吃了 = true }
      if (数(c.PP) > 0 && 目标.资源 && 目标.资源.PP) {
        目标.资源.PP.当前 = Math.min(目标.资源.PP.最大, 数(目标.资源.PP.当前) + 数(c.PP));
        事.说明.push('【' + 名 + '】PP 补了 ' + 数(c.PP));
        吃了 = true;
      }
    }
    if (it.能力) { 给能力(目标, it.能力, 事, 名); 吃了 = true }
    if (数(it.回复) > 0) {
      var r = 回复(态, 事, 目标, 原名, it, it.回复);
      if (r > 0) { 事.说明.push('【' + 名 + '】回复 ' + r); 吃了 = true }
    }
    if (数(it.反伤) > 0) { 吃了 = true }   /* 反伤由调用方算（要知道打了多少） */
    if (it.自我状态) {
      var Z = 根.状态;
      if (Z && Z.加 && !(目标.状态 || []).length) {
        /* 只有带合法品阶投影、且投影给出非负整数层数时，才按层循环。
           0 层表示「本档不施加」，不能退回原来的 1 次；无投影仍保持原一次。 */
        var 按层 = !!投影标记(it) && Number.isInteger(it.自我状态层数) && it.自我状态层数 >= 0;
        var 层 = 按层 ? it.自我状态层数 : 1;
        for (var n = 0; n < 层; n++) {
          var 前 = 状态层数(态, 目标, it.自我状态);
          var 结 = Z.加(目标, it.自我状态, 状态施加选项(态,{ 表: 态 && 态.状态表, 红线: 态 && 态.红线, 回合: 数(态 && 态.回合) }));
          目标.状态 = 结.状态;
          (结.日志 || []).forEach(function (t) { 事.说明.push('【' + 名 + '】' + t) });
          吃了 = true;
          if (按层 && !(状态层数(态, 目标, it.自我状态) > 前)) break;
        }
      }
    }
    if (吃了 && it.一次性) 记用(目标, 原名);
    return 吃了;
  }

  /* ---------------- 三、八个时机 ---------------- */

  /** 开场：种子（看场地）、狂暴基因 */
  function 开场(态, 侧) {
    状态施加选项(态,{}); // 缺必需模块不能被逐层施加的局部catch吞掉。
    var 事 = { 方: 侧, 道具: true, 说明: [] };
    var 方 = 态 && 态[侧];
    if (!方) return 事;
    var 场地 = 文(态.环境 && 态.环境.场地);
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it) return;
      /* 馈赠的 `开局状态`（剧毒珠 / 火焰珠）：不看 `触发`，看字段本身。
         它们没写触发时机 —— 那是馈赠那一套字段，不是道具那一套。

         **层数**：`状态.加()` 的选项是 `表 / 红线 / 回合 / 来源 / 概率随机数`
         （见 prototype/状态.js 的 `加()`），**没有 `层数` 这个入参** ——
         一次调用只挂一层。所以这里按 `s.层数`（缺省 1）逐层调用同一个 API，
         而不是自己往 `谁.状态` 里塞重复条目：叠不叠、叠到几层、刷新类保不保 1 层、
         连控免疫，全部仍由 `加()` 判。到顶那一次它只刷新时间，5 层红线与
         状态自身上限都不会被绕过。 */
      if (it.开局状态 && 根.状态 && 根.状态.加) {
        it.开局状态.forEach(function (s) {
          if (s.层数 === 0) return; // 品阶投影明确给 0 层：不施加，也不回落成 1。
          var 谁 = 文(s.目标) === '对手' ? (态[侧 === '我' ? '敌' : '我']) : 方;
          var 名 = 文(it.名) || 原名;
          var 要层 = Math.floor(数(s.层数));
          if (!(要层 > 0)) 要层 = 1;
          for (var n = 0; n < 要层; n++) {
            try {
              var 前 = 状态层数(态, 谁, 文(s.状态));
              var 结 = 根.状态.加(谁, 文(s.状态), 状态施加选项(态,{
                表: 态.状态表, 红线: 态.红线, 回合: 数(态 && 态.回合)
              }));
              谁.状态 = 结.状态;
              (结.日志 || []).forEach(function (t) { 事.说明.push('【' + 名 + '】' + t) });
              var 后 = 状态层数(态, 谁, 文(s.状态));
              /* 哪一层不再涨（刷新 / 取高 / 到顶 / 免疫挡下），就停 ——
                 免得把「已满 N 层，只刷新时间」刷成一长串重复日志。 */
              if (!(后 > 前)) break;
            } catch (e) { break }
          }
        });
      }
      if (it.触发 !== '开场') return;
      if (it.一次性 && 用过(方, 原名)) return;
      var c = it.条件 || {};
      if (c.场地 && c.场地 !== 场地) return;
      用(态, 方, 原名, it, 事, '开场');
    });
    return 事;
  }

  /**
   * 挨打前的减伤（17 个属性果 ×0.5）。
   * **必须在扣血之前算** —— 先扣再减等于没减。
   * 返回 { 倍, 消耗: [原名] }，调用方扣完血再 `记用`。
   */
  function 减伤倍(方, 元素, 类型, 克制倍) {
    var 倍 = 1, 消耗 = [], 说明 = [];
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || it.触发 !== '被打中' || !(数(it.减伤) > 0)) return;
      if (it.一次性 && 用过(方, 原名)) return;
      var c = it.条件 || {};
      if (c.元素 && c.元素 !== 文(元素)) return;
      if (c.招式类型 && c.招式类型 !== 文(类型)) return;
      倍 *= (1 - 夹(数(it.减伤), 0, 0.9));
      消耗.push(原名);
      说明.push('【' + (文(it.名) || 原名) + '】这一击只吃了 ' + Math.round((1 - 数(it.减伤)) * 100) + '%');
    });
    return { 倍: 倍, 消耗: 消耗, 说明: 说明 };
  }

  /** 挨打之后：球根 / 雪球 / 弱点保险 / 亚开果 / 反伤果 */
  function 被打(态, 守, 攻, 招, 果, 事) {
    var 元素 = 文(招 && 招.元素), 类型 = 文(招 && 招.类型);
    var 克制 = 数(果 && 果.克制倍, 1);
    有效携带(守).forEach(function (原名) {
      var it = 条目(原名, 守);
      if (!it) return;
      if (it.触发 !== '被打中' && it.触发 !== '被克制打中') return;
      if (数(it.减伤) > 0) return;      /* 减伤在扣血前处理 */
      if (it.一次性 && 用过(守, 原名)) return;
      if (it.触发 === '被克制打中' && !(克制 > 1)) return;
      var c = it.条件 || {};
      if (c.元素 && c.元素 !== 元素) return;
      if (c.招式类型 && c.招式类型 !== 类型) return;
      /* 凹凸头盔：接触类招式打上来，攻方吃 1/6。判据是招式的 `标志.contact`，
         不是「名字里有没有拳」—— 数据里有这个标志，不用白不用。 */
      if (数(it.接触反伤) > 0) {
        if (!(招 && 招.标志 && 招.标志.contact) || !攻) return;
        var PK接触=态 && 态.选项 && 态.选项.模式==='pokemon';
        if(PK接触 && !根.战斗模块.宝可梦接触伤害允许(攻,招))return;
        var 倍 = 投影倍率(it);
        var 反伤 = PK接触 && it.id==='it_rockyhelmet'?
          Math.max(1,Math.floor(根.战斗模块.宝可梦原生命上限(攻)/6 * 倍)):
          Math.max(1, Math.round(数(攻.最大生命) * 数(it.接触反伤)));
        if(PK接触)反伤=Math.min(数(攻.当前生命),反伤);
        var 来源HP前=数(攻.当前生命);攻.当前生命 = Math.max(0, 数(攻.当前生命) - 反伤);
        根.逐源事实.记(态,事,守,攻,'held-item','item:'+文(it.id || 原名)+':contact',来源HP前);
        事.说明.push('【' + (文(it.名) || 原名) + '】反伤 ' + 反伤);
        return;
      }
      用(态, 守, 原名, it, 事, '被打中');
      if (数(it.反伤) > 0 && 攻 && 数(事.伤害) > 0) {
        var 来源HP前=数(攻.当前生命);var 反 = Math.max(1, Math.round(数(守.最大生命) * 数(it.反伤)));
        攻.当前生命 = Math.max(0, 数(攻.当前生命) - 反);
        根.逐源事实.记(态,事,守,攻,'held-item','item:'+文(it.id || 原名)+':hit',来源HP前);
        事.说明.push('【' + (文(it.名) || 原名) + '】反伤 ' + 反);
        记用(守, 原名);
      }
    });
  }

  /** 被威吓：只有这里能触发胆怯球 */
  function 被威吓(态, 方, 事) {
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || it.触发 !== '被威吓') return;
      if (it.一次性 && 用过(方, 原名)) return;
      用(态, 方, 原名, it, 事, '被威吓');
    });
  }

  /** 中状态：解状态树果 */
  function 中状态(态, 方, 事) {
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || it.触发 !== '中状态') return;
      if (it.一次性 && 用过(方, 原名)) return;
      用(态, 方, 原名, it, 事, '中状态');
    });
  }

  /**
   * 宝可梦的吃剩的东西与黑色污泥先于水流环和异常伤害。
   * 其它持物及残血果仍在后段结算，阶段参数省略时执行完整持物流程。
   */
  function 回合末(态, 侧, 阶段) {
    var 事 = { 方: 侧, 道具: true, 说明: [] };
    var 方 = 态 && 态[侧];
    if (!方 || 数(方.当前生命) <= 0) return 事;

    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it) return;
      if (阶段) {
        var 早期 = ['it_leftovers', 'it_blacksludge'].includes(it.id);
        if (早期 !== (阶段 === '状态前')) return;
      }
      /* 馈赠的 `每回合:{回复:0.0625}`（余粮 / 盘根）：字段在 `每回合` 里，
         不在 `触发` 上。只认 `触发 === '回合末'` 的话，这两件永远不回血。 */
      if (it.每回合 && (数(it.每回合.回复) > 0 || 数(it.每回合.回复点) > 0)) {
        var 回x = 回复(态, 事, 方, 原名, it, it.每回合.回复, it.每回合.回复点);
        if (回x > 0) 事.说明.push('【' + (文(it.名) || 原名) + '】回复 ' + 回x);
      }
      if (it.触发 !== '回合末') return;
      if (it.一次性 && 用过(方, 原名)) return;
      var c = it.条件 || {};
      if (c.元素 && c.元素 !== 文(方.元素)) {
        /* 黑色污泥：不是毒系就掉血 */
        if (数(it.否则掉血) > 0) {
          var 掉 = Math.max(1, Math.round(数(方.最大生命) * 数(it.否则掉血)));
          var 来源HP前=数(方.当前生命);方.当前生命 = Math.max(0, 数(方.当前生命) - 掉);
        根.逐源事实.记(态,事,方,方,'held-item','item:'+文(it.id || 原名)+':wrong-type',来源HP前);
          事.说明.push('【' + (文(it.名) || 原名) + '】不是毒系，掉 ' + 掉);
        }
        return;
      }
      if (c.无状态) {
        var Z = 根.状态;
        var 有 = Z && Z.找 && Z.表
          ? (方.状态 || []).some(function (x) { return 文(x.状态) === c.无状态 || 文(x.状态).indexOf(c.无状态) >= 0 })
          : false;
        if (有) return;
      }
      if (数(it.掉血) > 0) {
        var d = Math.max(1, Math.round(数(方.最大生命) * 数(it.掉血)));
        var 来源HP前=数(方.当前生命);方.当前生命 = Math.max(0, 数(方.当前生命) - d);
        根.逐源事实.记(态,事,方,方,'held-item','item:'+文(it.id || 原名)+':end-turn',来源HP前);
        事.说明.push('【' + (文(it.名) || 原名) + '】掉 ' + d);
      }
      用(态, 方, 原名, it, 事, '回合末');
    });

    if (阶段 === '状态前') return 事;
    /* 残血吃果（放在最后：上面的回复先算完） */
    有效携带(方).forEach(function (原名) {
      var it = 条目(原名, 方);
      if (!it || it.触发 !== '残血') return;
      if (it.一次性 && 用过(方, 原名)) return;
      var 比 = 数(it.条件 && it.条件['生命比'], 0.25);
      if (数(方.当前生命) / Math.max(1, 数(方.最大生命)) > 比) return;
      用(态, 方, 原名, it, 事, '残血');
    });
    return 事;
  }

  /** 出招后：生命宝珠自伤、爽喉喷雾、PP 果 */
  function 出招后(态, 攻, 招, 事) {
    有效携带(攻).forEach(function (原名) {
      var it = 条目(原名, 攻);
      if (!it || it.触发 !== '出招') return;
      if (it.一次性 && 用过(攻, 原名)) return;
      var c = it.条件 || {};
      if (c.声音招 && !(招 && 招.标志 && 招.标志.sound)) return;
      if (c.资源空 && 攻.资源 && 攻.资源[c.资源空] && 数(攻.资源[c.资源空].当前) > 0) return;
      if (数(it.反伤) > 0) {
        var 来源HP前=数(攻.当前生命);var 反 = Math.max(1, Math.round(数(攻.最大生命) * 数(it.反伤)));
        攻.当前生命 = Math.max(0, 数(攻.当前生命) - 反);
        根.逐源事实.记(态,事,攻,攻,'held-item','item:'+文(it.id || 原名)+':after-move',来源HP前);
        事.说明.push('【' + (文(it.名) || 原名) + '】反作用力 ' + 反);
      }
      用(态, 攻, 原名, it, 事, '出招');
    });
  }

  /** 事件里的道具增伤是不是「一次性」—— 只有生命宝珠这类要记 */
  function 要记增伤(方) {
    return 有效携带(方).some(function (原名) {
      var it = 条目(原名, 方);
      return it && it.触发 === '出招' && it.一次性;
    });
  }

  /**
   * 讲究系列：出过一招之后就锁死那一招。返回锁定的招名（没锁返回 ''）。
   *
   * 为什么录在**单位**上（）而不是道具上：同一个道具这一场只属于一个人，
   * 但战斗态是可序列化的 —— 录在道具上会写进数据文件，下一场还带着。
   */
  function 锁着(方) {
    if (方 && 方.极巨化) return ''; // 极巨期间暂停讲究锁，原锁留在可序列化单位上。
    var 有 = 有效携带(方).some(function (原名) {
      var it = 条目(原名, 方);
      return it && it.锁招;
    });
    return 有 ? 文(方 && 方.锁招) : '';
  }
  /** 出过招就记下来（只有带着「锁招」道具才记） */
  function 记招(方, 招名) {
    if (!方 || 方.极巨化) return;
    var 有 = 有效携带(方).some(function (原名) {
      var it = 条目(原名, 方);
      return it && it.锁招;
    });
    if (有 && 文(招名) && !文(方.锁招)) {
      var 招 = ((方.档 || {}).招式 || []).filter(function(m) { return m && m.名 === 招名 })[0];
      方.锁招 = 文(招 && (招.原招名 || 招.原招) || 招名);
    }
  }

  var 官方专属规则 = [{"道具ID":"it_adamantorb","物种ID":["pk_dialga","pk_dialgaorigin"],"属性":["钢","龙"],"分子":4915,"分母":4096,"规则版本":"现代主规则","来源":{"commit":"62597d90b2f888200dead4762f739f638ac1cf7c","path":"data/items.ts","line":95,"baseSpeciesNum":[483],"types":["Steel","Dragon"]}},{"道具ID":"it_lustrousorb","物种ID":["pk_palkia","pk_palkiaorigin"],"属性":["水","龙"],"分子":4915,"分母":4096,"规则版本":"现代主规则","来源":{"commit":"62597d90b2f888200dead4762f739f638ac1cf7c","path":"data/items.ts","line":3634,"baseSpeciesNum":[484],"types":["Water","Dragon"]}},{"道具ID":"it_souldew","物种ID":["pk_latias","pk_latiasmega","pk_latios","pk_latiosmega"],"属性":["超能","龙"],"分子":4915,"分母":4096,"规则版本":"现代主规则","来源":{"commit":"62597d90b2f888200dead4762f739f638ac1cf7c","path":"data/items.ts","line":5907,"baseSpeciesNum":[380,381],"types":["Psychic","Dragon"]}}];
  function 匹配专属规则(rules,itemID,speciesID,type){return rules.find(r=>r.道具ID===itemID&&r.物种ID.includes(speciesID)&&r.属性.includes(type))||null}// END
  function 收集官方威力修饰(方, 招, 选项, 变化) {
    if (!选项 || 选项.模式 !== "pokemon") return [];
    if (!招 || !(Number(招.威力) > 0) || 文(招.类型) === "变化" || 变化 && (变化.固定 != null || 变化.必杀)) return [];
    var 持 = 携带项(方);
    if (!持.length) return [];
    var D = 根.宝可梦数据;
    if (!D || typeof D.查道具 !== "function" || typeof D.查图鉴 !== "function") throw Error("缺少官方物品/物种身份入口");
    var 档 = 方 && 方.档 || {}, speciesID = 档.图鉴 && 档.图鉴.id || 档.原名 || 档.图鉴 && 档.图鉴.原名;
    if (!speciesID) return [];
    var 图 = D.查图鉴(speciesID);
    if (!图) return []; // 物种身份只读图鉴或原名。
    var seen = new Set(), out = [], 元素 = 文(招.元素);
    持.forEach(function (value) {
      var item = D.查道具(value), id = item && item.id;
      if (!id || seen.has(id)) return;
      if (!持物有效(方, value, 选项)) return;
      seen.add(id);
      var r = 匹配专属规则(官方专属规则, id, 图.id, 元素);
      if (!r) return;
      if (裸查(id)) throw Error("专属持物已有通用效果，请核验重复消费:" + id);
      out.push({ ID:"item:" + id, 名称:id, 分类:"持物", 优先级:15, 分子:r.分子, 分母:r.分母,
        道具ID:id, 物种ID:图.id, 元素:元素, 来源:r.来源, 规则版本:r.规则版本 });
    });
    return out;
  }
  var API = {
    关联战场: 关联战场, 继承战场: 继承战场, 关联选项: 关联选项, 持物有效: 持物有效, 有效携带: 有效携带,
    收集官方威力修饰: 收集官方威力修饰,
    表: 表, 条目: 条目, 携带的: 携带的, 注册: 注册, 登记快照:登记快照, 核对本场登记:核对本场登记, 恢复本场登记:恢复本场登记,
    /* 俗称：查名归一 + 查不到时的那句话（2026-11-01） */

    /** 整张俗称别名表（键是作者会写的口语，值是数据里的真名）。只读副本 */
    别名表: function () { return Object.assign({}, 别名) },
    归一: 归一别名, 提示: 提示, 疑是: 疑是, 未命中: 未命中, 清未命中: 清未命中,
    /* 闸：可查、可验（`tests/道具效果.js` 钉的就是这三样） */
    可放行: 可放行, 未放行: 未放行, 效果类型们: 效果类型们,
    持有时: 持有时, 面板倍: 面板倍, 面板加: 面板加, 增伤倍: 增伤倍,
    会心加: 会心加, 命中倍: 命中倍, 保命: 保命, 锁着: 锁着, 记招: 记招,
    开场: 开场, 减伤倍: 减伤倍, 被打: 被打, 被威吓: 被威吓,
    中状态: 中状态, 回合末: 回合末, 出招后: 出招后,
    用过: 用过, 记用: 记用, 要记增伤: 要记增伤
  };

  try { if (typeof window !== 'undefined') window.道具效果 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
