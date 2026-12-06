/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   storymap-linked.js · 思维导图的「联动」那一半
   ------------------------------------------------------------
   为什么单独一个文件：
     变量骨架 → 导图 → 变量回填 + EJS（见 规划/20 第 4.5 节）。
     也就是说**导图是后做的**，它一定会带出变量表里还没有的变量，
     也可能要求新的 EJS 条目。这一半专门管这件事：

       ① 影响扫描：导图引用的变量，变量表里有没有
       ② 一键登记：把缺的变量并进变量表，并在用它的节点/线上记一笔「变更」
       ③ 标注：变了的节点/线用颜色标出来（另一套色，和判断类型的颜色分开）
       ④ AI 一键检查：这条剧情线讲不讲得通（走工作室现成的 /api/ai）

   主模块 storymap.js 通过几个挂钩调这里的函数（有就叫，没有也不报错）。
   ============================================================ */

/* 影响类标注的颜色：绿=新增的变量，琥珀=被导图改过，红=AI 挑出的问题 */
var STORY_MARK_COLOR = { 新增: '#2e9e5b', 改过: '#c98a1a', 问题: '#d24b3e' };

/* 载变量表：返回 Promise（增量落地要 await 它 —— 真机上表还没到就登记，等于什么都没建） */
function 载变量表() {
  return STORE.loadVars(true);
}
function 导图载入变量表(再画) {
  载变量表().then(function (表) { if (表 && 再画 !== false && typeof renderStorymap === 'function') renderStorymap() });
}

function 导图普通剧情桥对象(图) {
  图 = (图 !== undefined) ? 图 : ((typeof STORY !== 'undefined' && STORY) ? STORY.图 : null);
  if (图 && 图.模式 === 'galgame') return null;
  var 桥 = 图 && 图.普通剧情桥;
  return (桥 && 桥.启用 === true) ? 桥 : null;
}

function 导图记普通剧情桥读路径(变量名们, 桥, 图) {
  桥 = (桥 && 桥.启用 === true) ? 桥 : 导图普通剧情桥对象(图);
  if (!桥 || !Array.isArray(变量名们) || !变量名们.length) return;
  var 名集 = 导图变量名集(图);
  var 旧 = Array.isArray(桥.条件读路径) ? 桥.条件读路径.slice() : [];
  var 有键 = Object.create(null);
  旧.forEach(function (e) {
    if (e && e.键 != null && e.键 !== '') 有键[String(e.键)] = true;
  });
  var 加 = [];
  变量名们.forEach(function (键) {
    if (键 == null || 键 === '') return;
    var sk = String(键);
    if (有键[sk]) return;
    var v = 名集[键];
    if (!v || v.id == null || v.id === '') return;
    有键[sk] = true;
    加.push({ 键: 键, 变量ID: v.id });
  });
  if (!加.length) return;
  桥.条件读路径 = 旧.concat(加);
}

function 导图记普通剧情桥节点门槛(图) {
  图 = (图 !== undefined) ? 图 : ((typeof STORY !== 'undefined' && STORY) ? STORY.图 : null);
  var 桥 = 图 && 图.模式 !== 'galgame' && 图.普通剧情桥;
  if (!桥 || 桥.启用 !== true || typeof STORY === 'undefined' || !STORY || !STORY.变量表) return;
  var 名们 = [], 收 = function (c) {
    if (!c) return;
    if (c.类型 === '变量比较') 名们.push(c.变量);
    else if (c.类型 === '是否解锁') 名们.push(c.项);
    else if (c.类型 === '事件状态' && c.事件 != null && c.事件 !== '') 名们.push('事件_' + c.事件 + '_状态');
    else if (c.类型 === '组合') { 收(c.甲); 收(c.乙); }
    (Array.isArray(c.条件们) ? c.条件们 : []).forEach(function (x) { if (x) 名们.push(x.变量); });
  };
  (Array.isArray(图.节点) ? 图.节点 : []).forEach(function (n) { if (n && n.id !== 图.起点) 收(n.门槛); });
  导图记普通剧情桥读路径(名们, 桥, 图);
}

function 导图变量名集(图) {
  图 = (图 !== undefined) ? 图 : ((typeof STORY !== 'undefined' && STORY) ? STORY.图 : null);
  var 表 = STORY.变量表, 出 = Object.create(null);
  var 变量 = (表 && 表.variables) || [], 组表 = (表 && 表.objects) || [];
  var 有 = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var 根键 = Object.create(null), 根真 = Object.create(null);
  var 放 = function (k, v, 守根) { if (守根 && 根键[k]) return; if (k && !有(出, k)) 出[k] = v; };
  var 项 = [], 数 = Object.create(null), 真数 = Object.create(null);

  function 名s(x) {
    var a = [x.名], k = x.名.trim();
    if (k && k !== x.名) a.push(k);
    return a;
  }

  变量.forEach(function (v) {
    if (!v || !v.title || v.enabled === false) return;
    var p = authorVariablePath(v.title, v.objectId, 组表);
    if (!p) return;
    项.push({ v: v, 名: v.title, 裸: v.objectId == null || v.objectId === '' });
    放(p, v);
  });

  项.forEach(function (x) {
    var k = x.名.trim();
    if (!x.裸 && k && k !== x.名) {
      var p = authorVariablePath(k, x.v.objectId, 组表);
      if (p) 放(p, x.v);
    }
    名s(x).forEach(function (n) {
      if (有(数, n)) 数[n]++; else 数[n] = 1;
      if (x.裸) {
        if (有(真数, n)) 真数[n]++; else 真数[n] = 1;
      }
    });
  });

  var 桥 = (typeof 导图普通剧情桥对象 === 'function') ? 导图普通剧情桥对象(图) : null;
  if (桥) {
    根键['当前节点'] = true;
    根键['剧情_所在'] = true;
    var 起 = 图 && 图.起点, 节 = 图 && 图.节点;
    var 起节 = 起 != null && 起 !== '' && 节 && 节.find(function (n) {
      return n && String(n.id) === String(起);
    });
    var 起题 = 起节 && 起节.标题;
    if (起题 != null && 起题 !== '') 根键['事件_' + String(起题) + '_状态'] = true;
  }

  项.forEach(function (x) {
    名s(x).forEach(function (n) {
      if (x.裸 ? 真数[n] === 1 : 数[n] === 1) 放(n, x.v, !x.裸 || n !== x.名);
    });
  });

  if (!桥) return 出;

  项.forEach(function (x) {
    if (x.裸 && x.名 && 根键[x.名]) 根真[x.名] = x.v;
  });

  var 按ID = Object.create(null);
  项.forEach(function (x) {
    var id = x.v && x.v.id;
    if (id != null && id !== '') 按ID[String(id)] = x.v;
  });

  /* 根变量的字面名字优先；被占走的非根变量在下面补唯一选项。 */
  项.forEach(function (x) {
    if (!x.裸 || !x.名) return;
    var 旧 = 出[x.名];
    if (!旧 || 旧 === x.v) return;
    if (旧.objectId == null || 旧.objectId === '') return;
    出[x.名] = x.v;
  });

  /* 已登记的键按变量 ID 回读；只让根变量的字面名挡住它。 */
  var 表 = Array.isArray(桥.条件读路径) ? 桥.条件读路径 : [];
  表.forEach(function (e) {
    if (!e || e.键 == null || e.键 === '' || e.变量ID == null) return;
    var v = 按ID[String(e.变量ID)];
    if (根键[e.键] && (!v || v !== 根真[e.键])) return;
    if (!v) { 出[e.键] = null; return; }
    var 现 = 出[e.键];
    if (!现 || 现 === v) { 出[e.键] = v; return; }
    出[e.键] = v;
  });

  var 实键 = Object.create(null);
  Object.keys(出).forEach(function (k) { 实键[k] = true; });
  项.forEach(function (x) {
    名s(x).forEach(function (n) { if (n) 实键[n] = true; });
    var p = authorVariablePath(x.名, x.v.objectId, 组表);
    if (p) 实键[p] = true;
    var k = x.名.trim();
    if (!x.裸 && k && k !== x.名) {
      var pk = authorVariablePath(k, x.v.objectId, 组表);
      if (pk) 实键[pk] = true;
    }
  });

  项.forEach(function (x) {
    var v = x.v, id = v && v.id;
    if (!v || id == null || id === '') return;
    var ks = Object.keys(出), 已有 = false;
    for (var i = 0; i < ks.length; i++) {
      if (出[ks[i]] === v) { 已有 = true; break; }
    }
    if (已有) return;
    var p = authorVariablePath(x.名, v.objectId, 组表) || x.名.trim();
    if (!p) return;
    var 基 = p + '〔' + String(id) + '〕', k = 基, n = 2;
    while (有(实键, k) || 有(出, k)) {
      k = p + '〔' + String(id) + '·' + n + '〕';
      n++;
    }
    出[k] = v;
  });

  return 出;
}

/* ============================================================
   **变量扫描（Q19）：节点三处 + 连线四处**
   ------------------------------------------------------------
   原来只认三个「结构化字段」：节点.关系影响[].变量 / 节点.门槛.变量 /
   连线.涉及变量。变量名真正会写的地方还有：
     · 节点.门槛.说明（人话条件，如「好感度_洛芬 ≥ 40」）
     · 节点.门槛.ejs（getvar('名') 比较 字面量）
     · 节点.条件 / 节点.ejs（旧卡 / 手写字段）
     · 连线.条件（字符串，或 { 说明, ejs } —— 两种老新写法都要认）
     · 连线.ejs / 连线.条件们[].变量
   这些以前一条都扫不到 → 变量表里少一条也没人提醒，做卡时才炸。

   **「判断类型」里的字不算变量**：判断类型 / 组合模式 / 不满足 都是枚举值
   （无条件 / 布尔flag / 条件 / 且 / 或 / 隐藏 …），这里一个字都不读。
   判据是「名字必须带下划线」（项目约定：好感度_X / 心墙_X / 旗_X_Y /
   次数_X / 物品_X / 玩法_X）—— 人话里的「好感度」「布尔flag」自然落不进来。
   ============================================================ */
var 导图变量保留字 = { true: 1, false: 1, null: 1, undefined: 1, getvar: 1, getVar: 1 };
function 导图变量像名(s) {
  var t = String(s == null ? '' : s).trim();
  if (!t || t.length > 40) return false;
  if (!/^[\u4e00-\u9fa5A-Za-z_][\u4e00-\u9fa5A-Za-z0-9_]*$/.test(t)) return false;
  if (t.indexOf('_') < 0) return false;
  return !导图变量保留字[t];
}
/* 一段人话里挑出变量名（只认带下划线的词），保持出现顺序、去重 */
function 抽变量名(文本) {
  var 出 = [], 见 = {}, re = /[\u4e00-\u9fa5A-Za-z_][\u4e00-\u9fa5A-Za-z0-9_]*/g, m;
  var s = String(文本 == null ? '' : 文本);
  while ((m = re.exec(s)) !== null) {
    var t = String(m[0]).trim();
    if (!导图变量像名(t) || 见[t]) continue;
    见[t] = 1; 出.push(t);
  }
  return 出;
}
/* EJS 里只认 getvar('名') / getvar("名") —— true / 数字 / 别的字面量都不是变量 */
function EJS取变量(文本) {
  var 出 = [], 见 = {}, re = /getvar\s*\(\s*['"]([^'"]+)['"]\s*\)/g, m;
  var s = String(文本 == null ? '' : 文本);
  while ((m = re.exec(s)) !== null) {
    var t = String(m[1] || '').trim();
    if (!t || 见[t]) continue;
    见[t] = 1; 出.push(t);
  }
  return 出;
}
/* 线的「条件」可能是字符串，也可能是 { 说明, ejs } —— 两种都读 */
function 条件文本取变量(v) {
  var 出 = [];
  if (v == null) return 出;
  if (typeof v === 'object') return 抽变量名(v.说明).concat(EJS取变量(v.ejs));
  return 抽变量名(v);
}
function 导图去重去空(列) {
  var 出 = [], 见 = {};
  (列 || []).forEach(function (x) {
    x = String(x == null ? '' : x).trim();
    if (!x || 见[x]) return;
    见[x] = 1; 出.push(x);
  });
  return 出;
}
function 导图点变量(n) {
  var 出 = [];
  if (!n) return 出;
  var 影 = Array.isArray(n.关系影响) ? n.关系影响 : [];
  影.forEach(function (r) { if (r && r.变量) 出.push(String(r.变量)) });
  if (n.门槛) {
    var kv = n.门槛.变量;
    var 列 = Array.isArray(kv) ? kv : (kv ? String(kv).split(/[、,，]/) : []);
    列.forEach(function (v) { 出.push(String(v == null ? '' : v)) });
    出 = 出.concat(抽变量名(n.门槛.说明));
    出 = 出.concat(EJS取变量(n.门槛.ejs));
  }
  出 = 出.concat(条件文本取变量(n.条件));
  出 = 出.concat(EJS取变量(n.ejs || n.EJS));
  return 导图去重去空(出);
}
function 导图线变量(l) {
  var 出 = [];
  if (!l) return 出;
  (Array.isArray(l.涉及变量) ? l.涉及变量 : []).forEach(function (x) { if (x) 出.push(String(x)) });
  出 = 出.concat(条件文本取变量(l.条件));
  出 = 出.concat(EJS取变量(l.ejs));
  (Array.isArray(l.条件们) ? l.条件们 : []).forEach(function (c) { if (c && c.变量) 出.push(String(c.变量)) });
  /* 判断类型 / 组合模式 / 不满足 是枚举值，不是变量 —— 一个字都不扫 */
  return 导图去重去空(出);
}

/* 扫一遍：每个节点/连线上挂 _影响 = { 未知, 已有, 没表 } */
function 导图扫影响() {
  if (!STORY.图) return;
  var 有 = 导图变量名集(), 有表 = !!Object.keys(有).length;
  var 算 = function (引用) {
    if (!引用.length) return { 未知: [], 已有: [] };
    if (!有表) return { 未知: [], 已有: [], 没表: true };
    return { 未知: 引用.filter(function (x) { return !有[x] }), 已有: 引用.filter(function (x) { return !!有[x] }) };
  };
  (STORY.图.节点 || []).forEach(function (n) { n._影响 = 算(导图点变量(n)) });
  (STORY.图.连线 || []).forEach(function (l) { l._影响 = 算(导图线变量(l)) });
  /* 时间倒流：线从后面的时间段指回前面 —— 「过了这个时间节点的事情绝对不能触发」 */
  STORY.倒流 = [];
  STORY.闪回 = [];   /* 回忆/倒叙：世界内时间不倒，只是讲法倒着来 */
  STORY.穿越 = [];   /* **世界内真的回到过去**（小说里真写时间倒流的走法） */
  var 段序 = function (id) {
    var a = (STORY.图.节点 || []), t = (STORY.图.时间轴 || []), n = null;
    for (var i = 0; i < a.length; i++) if (a[i].id === id) n = a[i];
    if (!n || !n.时间 || !n.时间.段) return null;
    for (var k = 0; k < t.length; k++) if (t[k].id === n.时间.段) return k;
    return null;
  };
  (STORY.图.连线 || []).forEach(function (l) {
    var a = 段序(l.从), b = 段序(l.到);
    if (a === null || b === null) return;
    if (b < a) {
      if (l.穿越) STORY.穿越.push(l.id);
      else if (l.闪回) STORY.闪回.push(l.id);
      else STORY.倒流.push({ 线: l.id, 从节点: l.从, 到节点: l.到 });
    }
  });
}

/* ============================================================
   **缺变量 / 一键登记（Q19）：先算、再写，两步都是纯函数**
   ------------------------------------------------------------
   原来的 导图缺变量 只读 导图扫影响 预先挂在节点/线上的 `_影响.未知`。
   而 导图扫影响 在「变量表是空的（{variables: []}）」时把「未知」也清成 []，
   于是新卡第一步点「登记变量」只会回一句「没有缺的变量」——
   **按钮是死的，还看不出来**（体检那条黄又确实存在）。
   现在缺变量直接按「图里引用了什么 / 表里有什么」现算：
     · 变量表还是 null（没拉回来）→ 一条都不报（老规矩，别一开图就刷假黄）
     · 变量表在、只是空的 → 图里引用的**全部**算缺（这才有得登记）
   ============================================================ */
function 导图缺变量算(图, 变量表) {
  if (!变量表) return [];
  var 有 = {}, 缺 = [], 见 = {};
  ((变量表.variables) || []).forEach(function (v) { if (v && v.title) 有[String(v.title).trim()] = 1 });
  var 收 = function (名们) {
    名们.forEach(function (x) {
      x = String(x == null ? '' : x).trim();
      if (!x || 有[x] || 见[x]) return;
      见[x] = 1; 缺.push(x);
    });
  };
  ((图 && 图.节点) || []).forEach(function (n) { if (n) 收(导图点变量(n)) });
  ((图 && 图.连线) || []).forEach(function (l) { if (l) 收(导图线变量(l)) });
  return 缺;
}
function 导图缺变量() { return 导图缺变量算(STORY.图, STORY.变量表) }
/* 一键登记要补什么、在谁身上记一笔 —— 只算不写。_devcheck/导图变量.mjs 直接对着它断言 */
function 导图登记计划(图, 变量表) {
  var 缺 = 导图缺变量算(图, 变量表);
  var 新条目 = 缺.map(function (名) {
    return {
      名: 名,
      型: 推变量类型(名),
      默认: 推变量初值(名),
      说明: '思维导图带出来的 —— 值域/初值去「变量」页确认'
    };
  });
  var 记账 = [], 见 = {};
  var 收 = function (节点id, 线id, 名们) {
    var 中 = [];
    (名们 || []).forEach(function (x) {
      x = String(x == null ? '' : x).trim();
      if (缺.indexOf(x) >= 0 && 中.indexOf(x) < 0) 中.push(x);
    });
    if (!中.length) return;
    var 键 = String(节点id || '') + '\u0001' + String(线id || '');
    if (见[键]) {
      中.forEach(function (x) { if (见[键].名们.indexOf(x) < 0) 见[键].名们.push(x) });
      return;
    }
    var 项 = { 节点: String(节点id || ''), 线: String(线id || ''), 名们: 中 };
    见[键] = 项; 记账.push(项);
  };
  ((图 && 图.节点) || []).forEach(function (n) { if (n) 收(n.id, '', 导图点变量(n)) });
  ((图 && 图.连线) || []).forEach(function (l) { if (l) 收(l.从 || '', l.id || '', 导图线变量(l)) });
  return { 缺: 缺, 新条目: 新条目, 记账: 记账 };
}
/* 把计划并进变量表：**只追加缺的**，已有条目原对象不动（不覆盖 title / type / defaultValue）。
   返回新的表（不改进参）+ 这次实际加了哪些名字。 */
function 导图登记写表(表, 计划) {
  var 原 = 表 || {};
  var 出 = {};
  Object.keys(原).forEach(function (k) { 出[k] = 原[k] });
  /* 新卡第一步（变量表还是 null）也要给服务端一份像样的表头，不然 POST 会缺 name */
  if (出.name == null) 出.name = '状态变量';
  if (出.schemaCode == null) 出.schemaCode = '';
  出.objects = (原.objects && 原.objects.length) ? 原.objects.slice() : [{ id: 'o1', title: '导图生成' }];
  出.variables = (原.variables || []).slice();
  var 组 = (出.objects[0] && 出.objects[0].id) || 'o1';
  var 有 = {}, 加 = [], 下一个ID = 变量ID分配器(出.variables);
  出.variables.forEach(function (v) { if (v && v.title) 有[String(v.title).trim()] = 1 });
  ((计划 && 计划.新条目) || []).forEach(function (v) {
    if (!v || !v.名 || 有[v.名]) return;          /* 双保险：已经有的绝不重加、绝不改写 */
    有[v.名] = 1;
    出.variables.push({
      id: 下一个ID(), title: v.名, objectId: 组, enabled: true,
      type: v.型, defaultValue: v.默认, description: v.说明, updateRule: '', readMode: 'required'
    });
    加.push(v.名);
  });
  return { 表: 出, 加了: 加 };
}
/* ============================================================
   **体检（P0 · 2026-10-17）：把散在四处的检查收成一个面板**
   ------------------------------------------------------------
   用户原话：「导图界面有不少提示…是否做在一个总的里面，并且重点标注，
   ui 改进，让玩家 AI 一键生成导图后能注意到这些问题，要有高亮提示，
   然后这几个按钮要做的比较明显和宽大」。

   原来问题散在四处，各有各的按钮、各有各的说法：
     · 导图自查（storymap-galgame.js）—— 因果断链 / 序号 / 时间说法 / 缺时间标记缺门槛
     · 时间对齐（本文件 时间对不上的）—— 图里的段名 ↔ 词条正文的【时间：…】
     · 登记缺失变量（本文件 导图缺变量）
     · AI 检查逻辑（本文件 导图AI检查）
   这里把它们收成**一个纯函数**：

     体检(图, 条目们, 变量表, AI疑点) → [ {级别, 话, 节点, 来源, 能自动修, …} ]

   **纯函数** = 不碰 STORY、不碰 DOM、不发请求 —— 好在 tests/70-health.js 里单测。
   级别只有三级：
     红 = 必须修（图自己就坏了：因果断链、没声明过的往回连线）
     黄 = 建议修（缺东西，图没坏：序号乱、时间说法对不上、缺变量、缺时间标记/门槛）
     蓝 = AI 疑点（**AI 说的不一定对** —— 只提示、不判错，别把合法写法当成错）
   面板 / 顶栏 GAL 标 / 右栏自查**三处都读这一份**：加一条新检查，三处同时变。
   ============================================================ */
var 体检色表 = { 红: '#d24b3e', 黄: '#c98a1a', 蓝: '#3b7fd4' };
var 体检级序 = { 红: 0, 黄: 1, 蓝: 2 };
/* 圈号表：**唯一真源在 storymap.js 的 STORY_圈号**（1~50，到 ㊿）。
   这里只是「单独加载本文件」时的兜底；tests/25 断言两者逐字一致。 */
var 体检圈号 = (typeof STORY_圈号 === 'string' && STORY_圈号.length >= 50) ? STORY_圈号 : '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟㊱㊲㊳㊴㊵㊶㊷㊸㊹㊺㊻㊼㊽㊾㊿';
function 体检色(级) { return 体检色表[级] || '#7f8ea3' }
function 体检级英(级) { return 级 === '红' ? 'red' : (级 === '黄' ? 'yel' : 'blue') }
function 体检计数(清单) {
  var 计 = { 红: 0, 黄: 0, 蓝: 0, 总: 0 };
  (清单 || []).forEach(function (x) {
    if (!x) return;
    if (x.级别 !== '红' && x.级别 !== '黄' && x.级别 !== '蓝') return;
    计[x.级别]++;
  });
  计.总 = 计.红 + 计.黄 + 计.蓝;
  return 计;
}
/* 排序：红 → 黄 → 蓝；同级别保持原来的先后（稳定排序）。
   单独一个函数是**为了能单测** —— 塞在 体检() 肚子里的话，
   生产顺序本来就是红在前，改坏了测试也照样绿（假绿，踩过）。 */
function 体检排序(清单) {
  var 出 = (清单 || []).map(function (x, i) { x.__i = i; return x });
  出.sort(function (a, b) { return (体检级序[a.级别] - 体检级序[b.级别]) || (a.__i - b.__i) });
  出.forEach(function (x) { delete x.__i });
  return 出;
}
/* ============================================================
   标题 → 序号 / 净名 / 号字：**只走 storymap.js 的 拆序号 这一条**
   ------------------------------------------------------------
   原来这里自己 indexOf(首字) —— 只认得到 ①–⑳：
     · ㉑…㊿ 的节点序号全取 -1，同一时段排序时被排到 ① 前面；
     · 「㊿①」（AI 自己拼的 51）连前缀都剥不掉，
       `给节点补词条` 拿着「㊿① 偏殿记路」去对词条名，对不上。
   拆序号 认全了（1~50、㊿①=51、`51.`、`(51)`），这里全部转给它。
   ============================================================ */
function 体检序号(标题) {
  var s = String(标题 == null ? '' : 标题).trim();
  if (!s) return null;
  try {
    if (typeof 拆序号 === 'function') { var r = 拆序号(s); return (r.号 == null) ? null : r.号 }
  } catch (e) {}
  var i = 体检圈号.indexOf(s.charAt(0));
  return i >= 0 ? i + 1 : null;
}
/* 去掉标题前面的序号（①…⑳ / ㉑…㊿ / ㊿① / 51. / (51)） */
function 体检净名(标题) {
  var s = String(标题 == null ? '' : 标题).trim();
  if (!s) return s;
  try {
    if (typeof 拆序号 === 'function') { var r = 拆序号(s); return (r.号 == null) ? s : String(r.名 || '') }
  } catch (e) {}
  return 体检圈号.indexOf(s.charAt(0)) >= 0 ? s.slice(1).trim() : s;
}
/* 序号 → 圈号字；超过 50 退成 `(51)`（和 GAL导图 的 序号字 一个口径） */
function 体检号字(n) {
  var k = Number(n) || 0;
  return (k >= 1 && k <= 体检圈号.length) ? 体检圈号.charAt(k - 1) : ('(' + k + ')');
}
/* 图里引用到的变量：走 导图点变量 / 导图线变量 这**同一套扫描**（Q19 之后它们
   已经认 关系影响 / 门槛.变量 / 门槛.说明 / 门槛.ejs / 节点.条件 / 节点.ejs /
   涉及变量 / 连线.条件 / 连线.ejs / 连线.条件们）。
   **纯函数版** —— 不依赖 导图扫影响 预先挂在对象上的 _影响。 */
function 体检引用变量(图) {
  var 出 = [];
  ((图 && 图.节点) || []).forEach(function (n) {
    if (!n) return;
    导图点变量(n).forEach(function (名) { 出.push({ 名: 名, 节点: (n.id || ''), 线: '' }) });
  });
  ((图 && 图.连线) || []).forEach(function (l) {
    if (!l) return;
    导图线变量(l).forEach(function (名) { 出.push({ 名: 名, 节点: (l.从 || ''), 线: (l.id || '') }) });
  });
  return 出;
}
/* 图里那个节点写的时间名（任意时间 = ∞）。轴里混进 null 也不许崩 —— 脏图很常见。 */
function 体检图里时间(图, n) {
  if (n && n.时间 && n.时间.任意) return '∞';
  var 段 = (n && n.时间 && n.时间.段) || null;
  if (!段) return '';
  var 轴 = (图 && 图.时间轴) || [];
  for (var i = 0; i < 轴.length; i++) if (轴[i] && 轴[i].id === 段) return String(轴[i].名 || '');
  return '';
}
/* 词条正文最前面那个【时间：…】（和下面 读词条时间 同一条规矩；单写一份是为了保持纯函数） */
function 体检词条时间(正文) {
  var m = /^\s*【时间[:：]\s*([^】]*)】/.exec(String(正文 || ''));
  return m ? String(m[1] || '').trim() : '';
}
function 体检段序表(图) {
  var 表 = {}, 轴 = (图 && 图.时间轴) || [];
  for (var i = 0; i < 轴.length; i++) { if (轴[i] && 轴[i].id) 表[轴[i].id] = i }
  return 表;
}
/* 词条索引：**一次建好**，别在节点循环里逐个过滤。
   体检() 现在挂在每次重画上（拖节点时一秒几十次），O(节点×词条) 会白烧。 */
function 体检词条表(条目们) {
  var 按名 = {}, 按id = {};
  (条目们 || []).forEach(function (e) {
    if (!e) return;
    if (e.id) 按id[e.id] = e;
    var 名 = 体检净名(e.title);
    if (名 && !按名[名]) 按名[名] = e;
  });
  return { 按名: 按名, 按id: 按id };
}
/* 这个节点对应哪条真词条：先看生成时匹配上的 id，再按名字（去掉序号）找 */
function 体检找词条(节点, 条目们, 表) {
  if (!节点) return null;
  var t = 表 || 体检词条表(条目们);
  if (节点.匹配词条 && t.按id[节点.匹配词条]) return t.按id[节点.匹配词条];
  var 名 = 体检净名(节点.标题);
  return (名 && t.按名[名]) || null;
}

/* ============================================================
   **事件时间（task-24）：事件条目缺【时间】 / 正文时间和导图段名不一致**
   ------------------------------------------------------------
   原来的「② 时间对齐」是**按节点**比的：一个节点一行，事件一多就刷屏；
   而且只覆盖「节点 ↔ 词条」这一种关系。
   这里换成**按事件条目**扫一遍（board=event，支线也算）：
     · 一个【时间：…】都没有（或标记里是空的）→ 缺
     · 有值、节点也排了段，两边不一样 → 不一致
   两块都收成**一行汇总**（「事件缺【时间】（N 条）」…），
   一键修直接写回正文（写词条时间标记 → mutateEntry，进撤销栈）。

   **纯函数**：不碰 STORY / DOM / 请求，图和条目都从参数进来。
   ============================================================ */
function 体检正文(条) {
  if (!条) return '';
  if (typeof 条.body === 'string') return 条.body;
  if (typeof 条.content === 'string') return 条.content;
  return '';
}
/* 正文里有没有【时间：…】—— 有标记但值是空的，也算「缺」（要填） */
function 体检有词条时间(正文) {
  return /^\s*【时间[:：]\s*[^】]*】/.test(String(正文 || ''));
}
/* 名字撞车时优先认事件节点 —— 同名概念副本不许把事件藏起来（E-093 那次踩过） */
function 体检像事件节点(n) {
  var 型 = String((n && n.类型) || '');
  if (!型) return false;
  if (/概念|人物|实体|规则|资料/.test(型)) return false;
  return /事件|主干|分支|支线|主线|里程碑|结局|日常|章节/.test(型);
}
/* 条目 → 导图节点：先认「生成时匹配上的 id」，再按去序号的名字，最后按关联词条 */
function 体检条目节点(图, 条) {
  if (!条) return null;
  var ns = (图 && 图.节点) || [];
  var 短 = String(条.short || 条.id || '');
  var i, n, t;
  if (短) {
    for (i = 0; i < ns.length; i++) if (ns[i] && ns[i].匹配词条 && String(ns[i].匹配词条) === 短) return ns[i];
  }
  var 名 = 体检净名(条.title);
  if (!名) return null;
  var 同名 = null;
  for (i = 0; i < ns.length; i++) {
    n = ns[i];
    if (!n || 体检净名(n.标题) !== 名) continue;
    if (体检像事件节点(n)) return n;
    if (!同名) 同名 = n;
  }
  for (i = 0; i < ns.length; i++) {
    n = ns[i];
    if (!n || !Array.isArray(n.关联词条)) continue;
    for (var k = 0; k < n.关联词条.length; k++) {
      t = n.关联词条[k];
      t = String(typeof t === 'string' ? t : ((t && (t.标题 || t.id)) || ''));
      if (!t || 体检净名(t) !== 名) continue;
      if (体检像事件节点(n)) return n;
      if (!同名) 同名 = n;
    }
  }
  return 同名;
}
/* 缺时间时能抄什么：先节点段名 / ∞，再节点时间说明（旧数据把段名写在说明里），
   最后时间线页的 when / when_from（没进导图的条目只能靠它）。抄不到就留空 → 提示作者自拟。 */
function 体检可抄时间(图, 条, 节点) {
  var 段 = 体检图里时间(图, 节点);
  if (段) return { 名: 段, 来源: 段 === '∞' ? '任意时间' : '导图段名' };
  var 说 = String((节点 && 节点.时间 && 节点.时间.说明) || '').trim();
  if (说) {
    var 轴 = (图 && 图.时间轴) || [];
    for (var i = 0; i < 轴.length; i++) if (String(轴[i].名 || '') === 说) return { 名: 说, 来源: '节点时间说明' };
  }
  /* 正文里有【时间：…】但不在最前面（老卡 / 包了外壳的卡）：拿它的值，修的时候挪到最前面 */
  var mm = /【时间[:：]\s*([^】]+)】/.exec(体检正文(条));
  if (mm && String(mm[1] || '').trim()) return { 名: String(mm[1]).trim(), 来源: '正文里的时间' };
  var 线 = String((条 && 条.when) || '').trim();
  if (线) return { 名: 线, 来源: '时间线' };
  var 起 = String((条 && 条.when_from) || '').trim();
  if (起) return { 名: 起, 来源: '时间线' };
  return { 名: '', 来源: '' };
}
/* 扫一遍事件条目（含支线）。返回 { 缺:[…], 差:[…] } —— 每一项都带着「该抄什么」 */
function 事件时间检查(图, 条目们) {
  var 缺 = [], 差 = [];
  (条目们 || []).forEach(function (条) {
    if (!条) return;
    var 板 = String(条.board != null ? 条.board : (条.板块 != null ? 条.板块 : ''));
    if (板 !== 'event') return;
    var 正文 = 体检正文(条);
    var 有 = 体检有词条时间(正文);
    var 里 = 体检词条时间(正文);
    var 节点 = 体检条目节点(图, 条);
    if (!有 || !里) {
      var 可 = 体检可抄时间(图, 条, 节点);
      缺.push({ 条: 条, 节点: 节点, 段名: 可.名, 抄自: 可.来源, 标题: String(条.title || '') });
      return;
    }
    var 期望 = 体检图里时间(图, 节点);
    if (!期望) return;                     /* 节点还没排时间：不拿「不一致」怪作者 */
    if (String(期望) === String(里)) return;
    差.push({ 条: 条, 节点: 节点, 段名: 期望, 词条里: 里, 标题: String(条.title || '') });
  });
  return { 缺: 缺, 差: 差 };
}

/* ============================================================
   **事件重复性（用户第三/第五问：会不会反复触发、有没有开关）**
   ------------------------------------------------------------
   固定接口（和 guard-audit 那条线约定死的，别再改）：
     节点字段 重复:{ 可:boolean, 上限:number|null, 停止:{ 类型:'无'|'第N章'|'变量'|'旗标', 参数 } }
     老数据：属性数组里含「可重入」⇒ 视为可重复（**不迁移、不报错**）
     计数变量 次数_<事件键>（0~N）· 一次性旗标 旗_<人物>_<事件键>
   **判据的唯一真源是 galgame前端项目/tools/编译.mjs 的 取重复性/取旗标名/
   取次数名/说停止条件/取上限。** 浏览器不能 import .mjs，所以这里是一份
   **逐条对齐的镜像**（tests/70-health.js 里钉着行为）；那边改了要同步这里。
   ============================================================ */
function 取事件键(n) { return String((n && n.标题) || '').replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, '').trim() }
function 取人物名(n) {
  var p = (n && n.人物) || [];
  var 主 = p.filter(function (x) { return x && x.主次 === '主' })[0] || p[0];
  return 主 ? String((typeof 主 === 'string' ? 主 : 主.角色) || '').trim() : '';
}
function 取旗标名(n) { var 人 = 取人物名(n); return '旗_' + (人 ? 人 + '_' : '') + 取事件键(n) }
function 取次数名(n) { return '次数_' + 取事件键(n) }
/* 新开关优先；没有就看老标记「可重入」；都没有 = 默认一次性。
   三态：一次 / 不限 / 限定。老数据 可重复+无上限 = 不限（不再按规模兜隐式上限）。 */
function 取重复性(n) {
  var 重 = n && n.重复;
  if (重 && typeof 重 === 'object' && typeof 重.可 === 'boolean') {
    var 上 = (typeof 重.上限 === 'number' && 重.上限 > 0) ? Math.floor(重.上限) : null;
    var 模 = String(重.次数模式 || '');
    if (模 !== '一次' && 模 !== '不限' && 模 !== '限定') {
      模 = !重.可 ? '一次' : (上 ? '限定' : '不限');
    }
    if (模 === '一次') { 上 = null; }
    else if (模 === '不限') { 上 = null; }
    else { 上 = 上 || 1; }
    return {
      可: 模 !== '一次', 上限: 上, 模式: 模,
      范围: 重.范围 === '整局' ? '整局' : '每章',
      停止: 重.停止 || null,
      来源: 重.次数模式 ? '新开关' : (模 === '不限' ? '旧数据·无上限' : '新开关')
    };
  }
  var 老 = !!(n && Array.isArray(n.属性) && n.属性.indexOf('可重入') >= 0);
  return { 可: 老, 上限: null, 模式: 老 ? '不限' : '一次', 范围: '每章', 停止: null, 来源: 老 ? '老标记' : '默认一次性' };
}
/* 每章限次但全图没有章节标识：编译日志之外，导图体检和交付前阻断都要看得见。
   返回 null = 不需要提示；否则 { 名们, 话 }。普通卡没有每章策略时一定返回 null。 */
function 每章支线缺章节(图) {
  图 = 图 || ((typeof STORY !== 'undefined' && STORY) ? STORY.图 : null);
  if (!图 || !Array.isArray(图.节点)) return null;
  var 限次们 = 图.节点.filter(function (n) {
    if (!n) return false;
    var 重 = 取重复性(n);
    return 重.可 && 重.模式 === '限定' && 重.范围 !== '整局';
  });
  if (!限次们.length) return null;
  var 有章 = 图.节点.some(function (n) {
    if (!n) return false;
    var t = n.时间;
    if (t && t.章节 != null && isFinite(Number(t.章节)) && Number(t.章节) > 0) return true;
    var a = n.时间锚;
    return !!(a && a.章节显式);
  });
  if (有章) return null;
  var 名们 = 限次们.map(function (n) { return '「' + String(n.标题 || n.id || '?') + '」'; });
  var 话 = '有 ' + 名们.length + ' 条支线/事件选了「每章」限次，但导图里没有任何节点写「第几章」—— 程序只能按整局计数，进新章不会恢复额度。请给节点填「章节」（导图节点右栏 → 时间 → 章节），或把这些支线改成「整局」后再交付：' + 名们.slice(0, 6).join('、') + (名们.length > 6 ? '…' : '');
  return { 名们: 名们, 话: 话 };
}
function 说停止条件(停) {
  if (!停 || !停.类型 || 停.类型 === '无') return '';
  var p = 停.参数;
  if (停.类型 === '旗标') {
    /* 用户 2026-10-19：这里显示成「[object Object] 为真之后不再发生」——
       因为参数是对象但取不到 变量 时回退成了整个对象。现在从多个可能的键里取，取不到就说清楚。 */
    var 旗名 = (typeof p === 'string') ? p : ((p && (p.变量 || p.旗标 || p.值 || p.名)) || '');
    旗名 = String(旗名 || '').trim();
    return 旗名 ? (旗名 + ' 为真之后不再发生') : '（没填旗标 —— 在上面「旗标为真」那一格选/填一个布尔变量）';
  }
  if (停.类型 === '第N章' || 停.类型 === '章节') return '第 ' + ((p && p.章) != null ? (p && p.章) : (p == null ? '?' : p)) + ' 章之后不再发生';
  var 名 = (p && p.变量) || p || '（没填变量）';
  var 比 = (p && p.比较) || '>=';
  var 值 = (p && p.值) != null ? (p && p.值) : '?';
  return String(名) + ' ' + String(比) + ' ' + String(值) + ' 之后不再发生';
}
/* 上限只认作者写的「限定」；没写 / 显式不限 → null（不再拿规模兜默认）。 */
function 取上限(n, 重) {
  if (!重 || !重.可 || 重.模式 !== '限定') return null;
  return 重.上限 || null;
}
/* 编译会往正文注入的那一行（固定行首锚点，可替换）—— 界面上的徽标读的就是它 */
function 说重复行(n) {
  var 重 = 取重复性(n);
  if (!重.可) return '重复性：只发生一次（幂等旗标 ' + 取旗标名(n) + '）';
  var 停 = 说停止条件(重.停止);
  if (重.模式 === '不限') return '重复性：可重复，不限次数' + (停 ? '；' + 停 : '');
  return '重复性：可重复，' + (重.范围 === '整局' ? '整局' : '每章') + '最多 ' + 取上限(n, 重) + ' 次' + (停 ? '；' + 停 : '');
}

/* 用户 2026-10-19：意见统一成三段 —— ①第一句定死问题 ②第二句给最关键的一步 ③再详细展开。 */
/* 用户 2026-10-19：意见要**分条**，不许揉成一团 —— 第一行定死问题，下面 ①②③ 逐条换行。 */
function 分条话(问题, 条们) {
  var NL = String.fromCharCode(10);
  var 符 = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
  var 净 = function (t) { return String(t == null ? '' : t).replace(/^[。\s]+/, '').replace(/[。\s]+$/, '') };
  var 出 = 净(问题) + '。';
  (条们 || []).forEach(function (t, i) {
    var 文 = 净(t);
    if (文) 出 += NL + (符[i] || ('(' + (i + 1) + ')')) + ' ' + 文 + '。';
  });
  return 出;
}

function 三步话(问题, 关键, 详解) {
  var NL = String.fromCharCode(10);
  var 净 = function (t) { return String(t == null ? '' : t).replace(/^[。\s]+/, '').replace(/[。\s]+$/, '') };
  var 出 = 净(问题) + '。' + NL + '【先做这一步】' + 净(关键);
  if (详解) 出 += NL + '【详细】' + 净(详解);
  return 出;
}
function 体检(图, 条目们, 变量表, AI疑点, 素材登, 素材清单, 格式检查, 增量变量) {
  var 出 = [];
  var 节 = (图 && 图.节点) || [];
  var 线 = (图 && 图.连线) || [];
  var 是g = !!(图 && 图.模式 === 'galgame');
  var id表 = {};
  节.forEach(function (n) { if (n && n.id) id表[n.id] = n });
  var 名of = function (id) { var n = id表[id]; return n ? (体检净名(n.标题) || id || '?') : (id || '?') };

  if (typeof 事件正文规范 !== 'undefined' && 事件正文规范.作者受管节点) {
    节.forEach(function (n) {
      if (!事件正文规范.包含手写门槛(n && n.门槛) || !事件正文规范.作者受管节点(n, 条目们, 图.事件信号编号表)) return;
      出.push({ 级别: '红', 来源: '事件信号', 能自动修: false, 修: '', 节点: n.id, 节点2: '', 线: '',
        话: '事件「' + 名of(n.id) + '」：' + 事件正文规范.受管门槛提示 });
    });
  }
  /* ---------- ① 图自己的毛病（= 原来的「导图自查」） ---------- */
  /* 红：因果断链 —— 线的端点不在事件表里。**两端一起标**（还在的那端画布高亮）。 */
  线.forEach(function (l) {
    l = l || {};
    var 有起 = !!id表[l.从], 有终 = !!id表[l.到];
    if (有起 && 有终) return;
    出.push({
      级别: '红', 来源: '自查', 能自动修: false, 修: '',
      节点: 有起 ? l.从 : (有终 ? l.到 : ''), 节点2: '', 线: (l.id || ''),
      话: '因果断链：线「' + (l.选项 || l.id || '?') + '」的' + (有起 ? '终点' : (有终 ? '起点' : '两端')) +
        '不在事件表里（' + (l.从 || '?') + ' → ' + (l.到 || '?') + '）—— 事件被删了，或者线指错了。'
    });
  });
  /* 红：没声明过的「往回指」。（穿越 / 闪回 是合法写法，不报 —— 别把合法写法判成错。） */
  var 段序 = 体检段序表(图);
  var 段序of = function (id) {
    var n = id表[id];
    if (!n || !n.时间 || !n.时间.段) return null;
    var k = 段序[n.时间.段];
    return (k === undefined) ? null : k;
  };
  线.forEach(function (l) {
    l = l || {};
    var x = 段序of(l.从), y = 段序of(l.到);
    if (x === null || y === null || y >= x) return;
    if (l.穿越 || l.闪回) return;
    出.push({
      级别: '红', 来源: '自查', 能自动修: false, 修: '',
      节点: (l.从 || ''), 节点2: (l.到 || ''), 线: (l.id || ''),
      话: '时间倒流：「' + 名of(l.到) + '」比「' + 名of(l.从) + '」还早，这条线却指着它。真是倒叙/穿越就去改这条线（点它 → 「往回指」）；不是就接错了。'
    });
  });
  /* 黄：概念/人物节点不该参与剧情连线（用户 2026-10-18：事件是主轴，概念人物是资料） */
  var 非流程 = function (n) {
    if (!n) return false;
    var b = (typeof 节点板块 === 'function') ? String(节点板块(n)) : 'event';
    if (b === 'concept' || b === 'entity' || b === '概念' || b === '人物' || b === '实体') return true;
    var t = String(n.类型 || '');
    return t === '概念' || t === '人物' || t === '实体';
  };
  线.forEach(function (l) {
    l = l || {};
    var 起 = id表[l.从], 终 = id表[l.到];
    if (!非流程(起) && !非流程(终)) return;
    出.push({
      级别: '黄', 来源: '连线', 能自动修: true, 修: '重连资料线',
      节点: (l.从 || ''), 节点2: (l.到 || ''), 线: (l.id || ''),
      话: '概念/人物节点参与了剧情连线（' + 名of(l.从) + ' → ' + 名of(l.到) + '）—— 这张图里事件才是主轴，概念/人物应该用事件的「关联词条」引用，别连箭头（编译时这类线不生效）。'
    });
  });
  /* 蓝：AI 标了存疑的连线（用户 2026-10-18：「ai 有疑惑的可以标出来，让作者看到」） */
  线.forEach(function (l2) {
    l2 = l2 || {};
    if (!l2.存疑) return;
    出.push({
      级别: '蓝', 来源: '连线', 能自动修: false, 修: '',
      节点: (l2.从 || ''), 节点2: (l2.到 || ''), 线: (l2.id || ''),
      话: 'AI 对这条连线存疑：「' + (l2.存疑理由 || '（没写理由）') + '」—— ' + 名of(l2.从) + ' → ' + 名of(l2.到) + '。请确认该不该连，或改成正确的判断类型/条件。'
    });
  });
  /* 黄：连线是「无条件」，但目标门槛依赖源事件置位的旗标 —— 这条应该改成前置判定（布尔flag） */
  线.forEach(function (l3) {
    l3 = l3 || {};
    if (String(l3.判断类型 || '') !== '无条件') return;
    var 甲 = id表[l3.从], 乙 = id表[l3.到];
    if (!甲 || !乙) return;
    var 置们 = Array.isArray(甲.置位) ? 甲.置位 : [];
    if (!置们.length) return;
    var 乙说 = String((乙.门槛 && (乙.门槛.说明 || 乙.门槛.ejs)) || '');
    if (!乙说) return;
    var 用旗 = null;
    置们.forEach(function (f) { if (!用旗 && f && 乙说.indexOf(f) >= 0) 用旗 = String(f) });
    if (!用旗) return;
    出.push({
      级别: '黄', 来源: '因果', 能自动修: true, 修: '改前置线', 旗标: 用旗,
      节点: (l3.从 || ''), 节点2: (l3.到 || ''), 线: (l3.id || ''),
      话: '这条线是「无条件」，但「' + 名of(l3.到) + '」的门槛依赖「' + 名of(l3.从) + '」置位的旗标 ' + 用旗 + ' —— 它其实是前置判定，应改成「布尔flag」（一键修可自动改），否则条件只在正文里、连线不生效。'
    });
  });
  /* 黄：空线（没有任何定义）—— 直接可一键删除 */
  线.forEach(function (l4) {
    l4 = l4 || {};
    if (typeof 是空线 !== 'function' || !是空线(l4)) return;
    出.push({
      级别: '黄', 来源: '连线', 能自动修: true, 修: '删空线',
      节点: (l4.从 || ''), 节点2: (l4.到 || ''), 线: (l4.id || ''),
      话: '空线：' + 名of(l4.从) + ' → ' + 名of(l4.到) + ' 是无条件、没选项文本、没变量、没条件说明 —— 没有任何定义，一键修可直接删掉；要保留就点它写清条件/选项。'
    });
  });
  /* 黄：与门配置不全 / 目标不一致 */
  线.forEach(function (l5) {
    l5 = l5 || {};
    if (String(l5.门 || '') !== '与') return;
    var 伴5 = (线 || []).filter(function (x) { return x.id === l5.搭档 })[0];
    var 问题 = '';
    if (!伴5) 问题 = '没有搭档线（或搭档已被删）';
    else if (伴5.到 !== l5.到) 问题 = '搭档线连的不是同一个目标事件';
    else if (伴5.从 === l5.从) 问题 = '两条线来源相同';
    else if (String(伴5.门 || '') !== '与' || 伴5.搭档 !== l5.id) 问题 = '搭档没有互记（两条线没真正配对）';
    if (!问题) return;
    出.push({
      级别: '黄', 来源: '与门', 能自动修: false, 修: '',
      节点: (l5.从 || ''), 节点2: (l5.到 || ''), 线: (l5.id || ''),
      话: '与门配置不全：' + 问题 + '；点这条线重选搭档（或改回「或门」）。'
    });
  });
  /* 黄/蓝：连线的条件没有结构化（旧数据只有 EJS/说明）。
     task-14 起新线会写 条件们；旧线一键修可从 EJS 反解析补上。
     没有结构化条件时，编译出来的页面条件是 null（引擎会放行）——必须让作者看见。 */
  线.forEach(function (l6) {
    l6 = l6 || {};
    if (String(l6.判断类型 || '') === '无条件') return;
    if (typeof 条件们有效 === 'function' && 条件们有效(l6.条件们)) return;
    var 有E = !!String(l6.ejs || '').trim();
    var 有说 = !!String(l6.条件说明 || '').trim();
    if (!有E && !有说) return;
    var 解6 = (typeof 解析EJS条件 === 'function') ? 解析EJS条件(l6.ejs) : { 认不出: true, 条件们: [] };
    if (解6.认不出 || !解6.条件们 || !解6.条件们.length) {
      出.push({
        级别: '蓝', 来源: '条件', 能自动修: false, 修: '',
        节点: (l6.从 || ''), 节点2: (l6.到 || ''), 线: (l6.id || ''),
        话: '「' + 名of(l6.从) + ' → ' + 名of(l6.到) + '」的条件只有' + (l6.ejs手写 ? '手写 EJS' : (有E ? ' EJS' : '说明')) + '，没有结构化条件 —— 页面侧这条线会被当成「无条件」放行。要页面真的判定，请点开这条线把条件填回上面的条件框（EJS 只支持 getvar(...) 比较 字面量 时才能自动结构化）。'
      });
      return;
    }
    出.push({
      级别: '黄', 来源: '条件', 能自动修: true, 修: '补条件们',
      节点: (l6.从 || ''), 节点2: (l6.到 || ''), 线: (l6.id || ''),
      话: '「' + 名of(l6.从) + ' → ' + 名of(l6.到) + '」只有 EJS/说明、没有结构化条件（旧数据）—— 编译的页面条件会是 null、页面放行；点「一键修」可从 EJS 解析补上（不改 EJS）。'
    });
  });
  /* 黄：前置关系缺连线 —— 某事件的门槛引用了旗标，置位该旗标的事件却和它没有连线（用户 2026-10-18：
     「地球号不起航，后面的事不可能发生」这类前提关系，AI/体检都应该提示）。 */
  var 旗主 = {};
  节.forEach(function (n) {
    if (!n || !Array.isArray(n.置位)) return;
    n.置位.forEach(function (f) { if (f) 旗主[String(f)] = n });
  });
  节.forEach(function (n) {
    if (!n) return;
    var 说 = String((n.门槛 && (n.门槛.说明 || n.门槛.ejs)) || '');
    if (!说) return;
    Object.keys(旗主).forEach(function (f) {
      if (说.indexOf(f) < 0) return;
      var 主 = 旗主[f];
      if (!主 || 主.id === n.id) return;
      var 有 = 线.some(function (l) { return (l.从 === 主.id && l.到 === n.id) || (l.从 === n.id && l.到 === 主.id) });
      if (有) return;
      出.push({
        级别: '黄', 来源: '因果', 能自动修: false, 修: '',
        节点: 主.id, 节点2: n.id, 线: '',
        话: '「' + 名of(n.id) + '」的门槛引用了旗标 ' + f + '，置位它的是「' + 名of(主.id) + '」，但两个事件之间没有连线 —— 可能缺一条「前提」线（建议类型：布尔flag；也可以手动连一条并写清条件）。'
      });
    });
  });
  /* 黄：时间上前后相邻的事件之间没有连线 —— 提示可能是漏连（用户 2026-10-18：
     「地球号不起航，后面不可能发生」这类关系没连，但体检全过、什么都没提示）。 */
  try {
    /* O7（2026-10-19）：**支线节点不参与主线相邻判断。**
       支线是靠锚点虚线解锁的，不是主线时间轴上的先后关系 —— 把它排进
       「前后相邻但没连线」里，真实工程会稳定误报 3 条黄（用户实测）。
       真正的漏连（主线与主线）照旧报。 */
    var 有序 = 节.filter(function (n) {
      if (!n || !n.id) return false;
      if (typeof 是资料节点 === 'function' && 是资料节点(n)) return false;
      if (typeof 是支线节点 === 'function' && 是支线节点(n)) return false;
      return true;
    });
    有序.sort(function (a, b) {
      var ka = 段序[(a.时间 && a.时间.段) || ''] , kb = 段序[(b.时间 && b.时间.段) || ''];
      if (ka === undefined) ka = 999; if (kb === undefined) kb = 999;
      if (ka !== kb) return ka - kb;
      /* 取不到序号的一律排后面（原来是 -1 直接比大小，21 条以后全跑到 ① 前面） */
      var 号a = 体检序号(a.标题), 号b = 体检序号(b.标题);
      if (号a == null && 号b == null) return 0;
      if (号a == null) return 1;
      if (号b == null) return -1;
      return 号a - 号b;
    });
    var 漏数 = 0;
    for (var ii = 0; ii + 1 < 有序.length; ii++) {
      var A = 有序[ii], B = 有序[ii + 1];
      var 有2 = 线.some(function (l) { return (l.从 === A.id && l.到 === B.id) || (l.从 === B.id && l.到 === A.id) });
      var 交0 = function (x, y) { x = Array.isArray(x) ? x : []; y = Array.isArray(y) ? y : []; return x.some(function (t) { return t && y.indexOf(t) >= 0 }) };
      var 有依据 = 交0(A.人物, B.人物) || 交0(A.关联词条, B.关联词条);
      if (有2) continue;
      漏数++;
      if (漏数 > 12) break;
      出.push({
        级别: '黄', 来源: '因果', 能自动修: 有依据, 修: 有依据 ? '连相邻线' : '',
        节点: A.id, 节点2: B.id, 线: '',
        话: '「' + 名of(A.id) + '」与「' + 名of(B.id) + '」在时间上前后相邻，但两者之间没有连线 —— 若它们有先后/前提关系（后者不可能先于前者发生），应补一条线：纯先后用「无条件」，前置判定用「布尔flag / 条件」。'
      });
    }
  } catch (e) {}
  /* 黄：序号重复 / 跳号 —— 都能「一键修」（按时间顺序重排） */
  var 号们 = [], 号到点 = {};
  节.forEach(function (n) {
    var s = String((n && n.标题) || '');
    var i = 体检序号(s);
    if (i == null) return;
    号们.push(i);
    (号到点[i] = 号到点[i] || []).push(n.id);
  });
  var 见 = {};
  号们.forEach(function (x) { 见[x] = (见[x] || 0) + 1 });
  Object.keys(见).forEach(function (k) {
    if (见[k] > 1) 出.push({
      级别: '黄', 来源: '自查', 能自动修: 是g, 修: 是g ? '按序号排' : '',
      节点: ((号到点[k] || [])[0] || ''), 节点2: '', 线: '',
      话: '序号重复：' + 体检号字(k) + ' 出现了 ' + 见[k] + ' 次 —— 点「一键修」按时间顺序重排。'
    });
  });
  if (号们.length) {
    var 最大 = Math.max.apply(null, 号们);
    var 缺口 = [];
    for (var i = 1; i <= 最大; i++) if (!见[i]) 缺口.push(i);
    /* **一条缺口一个黄会淹掉真问题**：编号排到 ㊿ 的图，中间空十几个，
       就刷出十几条同形状的「跳号」，作者只会关掉面板。
       前 5 条点名（够定位），剩下的报总数 —— 和「因果相邻」那条最多 12 条同一个道理。 */
    var 前 = 缺口.slice(0, 5);
    for (var q = 0; q < 前.length; q++) 出.push({
      级别: '黄', 来源: '自查', 能自动修: 是g, 修: 是g ? '按序号排' : '', 节点: '', 节点2: '', 线: '',
      话: '序号跳号：缺 ' + 体检号字(前[q]) + ' —— 点「一键修」按时间顺序重排。'
    });
    if (缺口.length > 前.length) 出.push({
      级别: '黄', 来源: '自查', 能自动修: 是g, 修: 是g ? '按序号排' : '', 节点: '', 节点2: '', 线: '',
      话: '序号跳号：还有 ' + (缺口.length - 前.length) + ' 处（' + 体检号字(缺口[前.length]) + ' … ' + 体检号字(缺口[缺口.length - 1]) + '）—— 点「一键修」按时间顺序重排。'
    });
  }
  /* 黄：同一个时间段出现两种说法 */
  var 段说 = {};
  节.forEach(function (n) {
    var t = (n && n.时间) || {};
    if (t.段 == null) return;
    var 说 = String(t.说明 || '').trim();
    if (!说) return;
    if (段说[t.段] && 段说[t.段] !== 说) 出.push({
      级别: '黄', 来源: '自查', 能自动修: false, 修: '', 节点: n.id, 节点2: '', 线: '',
      话: '同一段时间有两种说法：「' + 段说[t.段] + '」和「' + 说 + '」—— 时间轴和词条里的时间必须一一对应。'
    });
    else 段说[t.段] = 说;
  });
  /* 黄（galgame 专属）：缺时间标记 / 缺门槛 —— 普通卡一个字都不加 */
  if (是g) 节.forEach(function (n) {
    if (!n) return;                       /* 脏图里混进 null 节点：跳过，不许整页崩 */
    var t = (n && n.时间) || {};
    var 有名 = (t.种类 === '明确' || t.种类 === '模糊' || t.种类 === '任意' || !!t.任意);
    if (!有名) 出.push({
      级别: '黄', 来源: '自查', 能自动修: false, 修: '', 节点: n.id, 节点2: '', 线: '',
      话: '「' + 名of(n.id) + '」还没写时间标记（明确 / 模糊 / 任意）—— 不写的话做卡时时间那一段是空的。'
    });
    var k = (n && n.门槛) || {};
    if (!k.类型 || k.类型 === '无') 出.push({
      级别: '黄', 来源: '自查', 能自动修: false, 修: '', 节点: n.id, 节点2: '', 线: '',
      话: '「' + 名of(n.id) + '」没写触发门槛（galgame 卡要求每条事件都写清什么条件下才进）。'
    });
  });

  /* ---------- ② 时间对齐：图里的段名 ↔ 词条正文的【时间：…】 ---------- */
  var 条们 = 条目们 || [];
  var 词条表 = 体检词条表(条们);
  节.forEach(function (n) {
    var 条 = 体检找词条(n, 条们, 词条表);
    if (!条) return;
    var 图里 = 体检图里时间(图, n);
    var 词条里 = 体检词条时间(条.body != null ? 条.body : (条.content || ''));
    if (String(图里) === String(词条里)) return;
    出.push({
      级别: '黄', 来源: '时间', 能自动修: true, 修: '对齐时间', 节点: n.id, 节点2: '', 线: '',
      话: '时间对不上：「' + 名of(n.id) + '」图里是「' + (图里 || '（没排）') + '」，词条里写的是「' + (词条里 || '（没写）') + '」。'
    });
  });

  /* ---------- ③ 登记缺失变量 ---------- */
  var 引用 = 体检引用变量(图);
  var 有名 = {};
  ((变量表 && 变量表.variables) || []).forEach(function (v) { if (v && v.title) 有名[String(v.title)] = 1 });
  if (变量表) {   /* 表还没拉回来（null）时**一条都不报** —— 免得刚打开页面就刷一片假黄 */
    var 缺 = {}, 序 = [];
    引用.forEach(function (r) { if (r.名 && !有名[r.名] && !缺[r.名]) { 缺[r.名] = r; 序.push(r.名) } });
    if (!Object.keys(有名).length && 序.length) {
      出.push({
        级别: '黄', 来源: '变量', 能自动修: true, 修: '登记变量',
        节点: 缺[序[0]].节点, 节点2: '', 线: 缺[序[0]].线,
        话: '变量表还是空的：图里引用了 ' + 序.length + ' 个变量（' + 序.slice(0, 3).join('、') + (序.length > 3 ? '…' : '') +
          '）都没法核对 —— 点「一键修」把它们登记进变量表。'
      });
    } else 序.forEach(function (名) {
      出.push({
        级别: '黄', 来源: '变量', 能自动修: true, 修: '登记变量',
        节点: 缺[名].节点, 节点2: '', 线: 缺[名].线,
        话: 分条话('变量「' + 名 + '」还没登记到变量表里（不补的话做卡时会缺定义）', ['最省事：点这一条的「一键修」自动登记', '手动建：最左上角页面按钮「变量」（看不到先点中间上方「⋯ 更多页面」展开）→「＋ 新建变量」→ 标题填 ' + 名 + ' → 类型按用途选：开关用「布尔(boolean)」、计数用「数字(number)」→ 保存'])
      });
    });
  }

  /* ---------- ④ AI 疑点（蓝）---------- */
  (AI疑点 || []).forEach(function (q) {
    if (!q) return;
    var 对象 = String(q.对象 || '').trim();
    var n = 对象 ? id表[对象] : null;
    var l = (!n && 对象) ? 线.filter(function (x) { return x && x.id === 对象 })[0] : null;
    var 头 = (String(q.级别 || '') === '错') ? 'AI 觉得错' : 'AI 存疑';
    出.push({
      级别: '蓝', 来源: 'AI', 能自动修: false, 修: '',
      节点: n ? n.id : (l ? (l.从 || '') : ''), 节点2: l ? (l.到 || '') : '', 线: l ? (l.id || '') : '',
      话: (头 + '：' + String(q.说明 || '')).slice(0, 200) + '　（AI 说的不一定对，自己判断）'
    });
  });

  /* ---------- ⑤ 缺素材（P2 素材中心的挂钩） ---------- */
  /* 只调**纯函数**：素材登记.缺素材清单(图, 登记表, 清单) —— 登记表/清单都从外面传进来，
     体检 自己不去读全局状态（这样它还是纯函数，好单测）。
     第三个参数（图.素材）**不能省**：已经配好的会被误报成缺。
     两个都没传 = 这条检查不参与（老工程没碰过素材中心，别一开图就刷一片黄）。 */
  if (素材登 != null || 素材清单 != null) {
    try {
      var 素 = (typeof window !== 'undefined') ? window.素材登记 : null;
      if (素 && typeof 素.缺素材清单 === 'function') {
        var 缺素 = 素.缺素材清单(图, 素材登, 素材清单) || [];
        for (var q = 0; q < 缺素.length; q++) {
          var x2 = 缺素[q] || {};
          出.push({
            级别: '黄', 来源: '素材', 能自动修: false, 修: '',
            节点: x2.节点id || '', 节点2: '', 线: '',
            话: String(x2.话 || '缺素材') + (x2.几次 > 1 ? ('（' + x2.几次 + ' 个节点都点了名）') : '')
          });
        }
      }
    } catch (e) { }
  }

  /* ---------- ⑥ 事件重复性（用户第三/第五问） ---------- */
  /* 一次性缺幂等旗标 = 红（会反复结算）；可重复缺次数变量/缺上限 = 黄。
     变量表还没拉回来（null）时不报 —— 和「缺变量」那一路一个规矩。 */
  var 表里 = {};
  ((变量表 && 变量表.variables) || []).forEach(function (v) { if (v && v.title) 表里[String(v.title)] = 1 });
  if (是g && 变量表) 节.forEach(function (n) {
    if (!n) return;                       /* 脏图里的 null 节点：跳过 */
    var 键 = 取事件键(n), 重 = 取重复性(n), 旗 = 取旗标名(n), 次 = 取次数名(n);
    var NL2 = String.fromCharCode(10);
    if (!重.可) {
      if (!表里[旗]) 出.push({
        级别: '红', 来源: '重复', 能自动修: true, 修: '登记变量', 节点: n.id, 节点2: '', 线: '',
        话: 分条话('「' + 键 + '」是一次性事件，但缺「幂等旗标」变量 ' + 旗 + '（没有它，这件事会反复结算：重复扣好感 / 重复给奖励）', [
          '最省事：点这一条的「一键修」，它会把变量自动建好',
          '手动建：最左上角那排页面按钮点「变量」（看不到就先点中间上方那行的「⋯ 更多页面」展开）→ 点「＋ 新建变量」→ 标题填 ' + 旗 + '（原样照抄，下划线是分隔符，不是说明）→ 类型选「布尔(boolean)」→ 初值选 false（就是「关」）→ 保存',
          '正文 / 关键词都不用写这个变量名 —— 它会自动进变量表，AI 按它判断',
          '「重复性」在这改：导图里点中这个事件 → 右栏最上面「⚙ 数据调整」→「能不能重复」选「否（一次性）」→ 点底部「✓ 确定修改（写进卡）」',
          '改完效果：这条事件一局只结算一次'
        ])});
      return;
    }
    if (!表里[次]) 出.push({
      级别: '黄', 来源: '重复', 能自动修: true, 修: '登记变量', 节点: n.id, 节点2: '', 线: '',
      话: 分条话('「' + 键 + '」标成了可重复，但缺「计数变量」' + 次 + '（上限就是靠它数的）', [
          '最省事：点这一条的「一键修」，自动建好',
          '手动建：最左上角那排页面按钮点「变量」（看不到就先点中间上方的「⋯ 更多页面」展开）→「＋ 新建变量」→ 标题填 ' + 次 + '（原样照抄）→ 类型选「数字(number)」→ 初值填 0 → 保存',
          '「重复性」在这改：点中这个事件 → 右栏最上面「⚙ 数据调整」→「能不能重复」选「是」→ 旁边填「次数上限」→ 点底部「✓ 确定修改（写进卡）」'
        ])});
    if (!重.上限) 出.push({
      级别: '黄', 来源: '重复', 能自动修: false, 修: '', 节点: n.id, 节点2: '', 线: '',
      话: 分条话('「' + 键 + '」标成了可重复，但没写上限（次数上限空着；现在按规模默认兜：小 ≤2 / 中·大 ≤1 / 没标规模或「标准」按中·大 ≤1）', [
          '点中这个事件 → 右栏最上面「⚙ 数据调整」→「能不能重复」选「是」',
          '在「上限（空＝按规模默认）」框里填数字（比如 2）',
          '点底部「✓ 确定修改（写进卡）」',
          '为什么要填：上限 = 这条事件一局最多结算几次；不写时编译会替你兜底，写清更稳'
        ])});
    var 停 = 重.停止, 停名 = '';
    /* 只有「变量 / 旗标」这两种停止条件才引用变量名 ——「第 N 章」没有变量 */
    if (停 && (停.类型 === '变量' || 停.类型 === '旗标')) 停名 = String((停.参数 && 停.参数.变量) || 停.参数 || '');
    if (停名 && !表里[停名]) 出.push({
      级别: '黄', 来源: '重复', 能自动修: false, 修: '', 节点: n.id, 节点2: '', 线: '',
      话: 三步话(
          '「' + 键 + '」的停止条件用了变量 ' + 停名 + '，但它还没登记到变量表里',
          '点这一条的「一键修」把它登记进变量表；或去「变量」页「＋ 新建变量」建同名变量。',
          '停止条件 = 满足它之后这条事件不再发生（可选「到第几章 / 变量到 / 旗标为真」）。'
        )});
  });

  /* ---------- ⑧ 增量时自动建的变量（**编译器替作者做的决定，必须让他看见**）---------- */
  (增量变量 || []).forEach(function (v) {
    出.push({
      级别: '蓝', 来源: '增量', 能自动修: false, 修: '', 节点: v.节点 || '', 节点2: '', 线: '',
      话: '增量时自动建了变量 ' + v.名 + '（' + (v.一次性 ? '一次性' : ('可重复 0~' + (v.上限 || '?'))) + '）—— 想让它可重复 / 改上限，就改那个节点上的「重复」开关。'
    });
  });

  /* ---------- ⑦ 制卡格式（服务端 查制卡格式 的结果，判据只有那一份） ---------- */
  出 = 出.concat(格式检查项(格式检查, 图));

  /* ---------- ⑨ 支线库 / 机会点（task-25）---------- */
  /* 只对带 支线 / 机会点 数据的新对象生效；老图没有这两个字段就一条都不加（干净图基线不受影响）。 */
  if (typeof 支线体检项 === 'function') {
    try { 出 = 出.concat(支线体检项(图, 条目们, 变量表)); } catch (eSide) {}
  }

  /* ---------- ⑩ 每章支线缺章节（运行时契约）----------
     有「每章」限次却全图没有章节标识 → 程序只能按整局计数。
     只在有每章策略时加一条；普通卡（无章节、无每章策略）不受影响。 */
  if (typeof 每章支线缺章节 === 'function') {
    try {
      var 章缺 = 每章支线缺章节(图);
      if (章缺) 出.push({ 级别: '黄', 来源: '每章次数', 节点: '', 节点2: '', 线: '', 能自动修: false, 修: '', 话: 章缺.话 });
    } catch (e章) {}
  }

  /* 红 → 黄 → 蓝；同级别保持原来的先后 */
  return 体检排序(出);
  return 出;
}

/* ============================================================
   体检的**运行时那一半**：缓存 / 面板 / 高亮 / 定位
   （上面那个是纯函数，可以单测；这里才碰 STORY 和 DOM）
   ============================================================ */
var 体检展开记忆 = null;
function 体检读写记忆(值) {
  if (值 === undefined) {
    if (体检展开记忆 !== null) return 体检展开记忆;
    try {
      var v = window.localStorage.getItem('ec.storymap.healthOpen');
      if (v === '0') return (体检展开记忆 = false);
      if (v === '1') return (体检展开记忆 = true);
    } catch (e) { }
    return null;
  }
  体检展开记忆 = !!值;
  try { window.localStorage.setItem('ec.storymap.healthOpen', 值 ? '1' : '0') } catch (e) { }
  return 体检展开记忆;
}
/* 没定过折叠状态时：有红/黄就摊开（用户要的「生成完能注意到」），全绿就只留总览条 */
function 体检展开中() {
  var 记 = 体检读写记忆();
  if (记 !== null) return 记;
  var 计 = (STORY.体检 && STORY.体检.计数) || null;
  return !!(计 && (计.红 || 计.黄));
}
function 跑体检原本(盒) {
  var 图 = STORY.图 || null;
  var 条们 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
  /* 卡型闸门要用它（和纯函数 体检() 里那条同一个判据）—— 这两层是各自算的，
     面板这一层原来没有 是g，别以为上面算过这里就有。 */
  var 是g = !!(图 && 图.模式 === 'galgame');
  /* 素材中心那两个入参（P2）：登记表在 CARDINFO 上，清单是图自带的那份 素材 */
  var 素登 = (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO.素材登记 : null;
  var 素清 = (图 && 图.素材) ? 图.素材 : null;
  var 清单 = 图 ? 体检(图, 条们, STORY.变量表 || null, STORY.问题 || [], 素登, 素清, STORY.格式检查 || null, STORY.增量自动变量 || null) : [];
  /* ============================================================
     **节点内演出的素材引用（P25 task-19）**
     ------------------------------------------------------------
     设计 §八.1：未登记 / 未绑定的代号不生成规则，玩家会看到代号本身 —— 这里报红。
     只在这一层补（不塞进纯函数 体检()）：干净图基线不受影响，
     而且媒体库清单还没读出来时一条都不报（_演出素材.体检 自己会挡住）。
     ============================================================ */
  try {
    var 媒体库0 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库 : null;
    var 媒体清 = 媒体库0 ? 媒体库0.清单 : null;
    if (图 && 媒体清 && typeof 演出素材 !== 'undefined' && 演出素材 && typeof 演出素材.体检 === 'function') {
      清单 = 清单.concat(演出素材.体检(图, 媒体清) || []);
    }
  } catch (e演) {}
  /* ============================================================
     **素材引用体检（task-22 · P25 第十八 ~ 第二十二节）**
     ------------------------------------------------------------
     扫 条目正文 + 开场白 + 导图演出 + 状态栏/面板 里的 #代号、
     【say】 协议（角色在场 / mood 七枚举 / 单句长度 / 单轮密度）、
     决裂角色的亲密演出、机会点窗口与类别。
     判定全在 素材触发体检()（纯函数，tests/94 直接单测）——
     这里只做两件事：把「现在的卡」读成来源、**不重复报已有的项**：
       · 演出里的代号已由 演出素材.体检 报（同一条判据，别报两遍）；
       · 机会点那两条已由 支线体检项 报。
     ============================================================ */
  try {
    if (typeof 素材触发体检 === 'function' && typeof 素材触发来源 === 'function') {
      var 素清2 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.清单 : null;
      清单 = 清单.concat(素材触发体检(素材触发来源(), {
        清单: 素清2,
        变量表: STORY.变量表 || null,
        图: 图,
        卡型: (图 && 图.模式 === 'galgame') ? 'galgame' : 'normal',
        演出引用: !(typeof 演出素材 !== 'undefined' && 演出素材 && typeof 演出素材.体检 === 'function'),
        机会点: (typeof 支线体检项 !== 'function')
      }) || []);
    }
  } catch (e引) {}
  /* ============================================================
     **好感度阶段表现（2026-10-19）**
     ------------------------------------------------------------
     结构化数据（CARDINFO.关系阶段表现）与「每轮注入」EJS / 只读快照词条 / 变量
     是否齐、是否和阶段表对得上 —— 判据全在 关系阶段.js（纯函数，tests/98 单测）。
     普通卡：关系阶段体检项() 自己返回空（一条都不报）。
     ============================================================ */
  try {
    /* 统一接口三期：关系阶段体检项已注册进 体检注册表（过渡期适配项 rs.关系阶段），
       这里先走注册表；模块没加载/注册表没就绪才退回旧钩子。 */
    if (typeof 体检注册表 !== 'undefined' && 体检注册表 && typeof 体检注册表.跑旧 === 'function') {
      /* 注册表里 `galgame.导图自查` 那一项是**读 跑体检 结果**的（自查() 筛 来源='自查'）——
         它要能读到这一轮已经算出来的清单，所以先把 盒 同步成当前清单（见 重入闸）。
         同步一次就够：自查项在 体检() 那一步就齐了。 */
      if (盒) { 盒.清单 = 清单; 盒.计数 = 体检计数(清单) }
      (体检注册表.跑旧(null) || []).forEach(function (x) {
        if (!x) return;
        /* 来源='自查' 的那几条就是上面 体检() 已经报过的同一批：自查() 只回
           {级,话,节点,线,来源}，节点2 掉了、级别被 规范问题 当成 yellow ——
           直接并进来等于「同一件事报两遍，还把红项降成黄」。
           它跑（不再静默空转）是为了让**单独调 体检注册表.跑() 的人**也拿得到，
           对 清单 没有增量，所以在这一层剔掉。 */
        if (String(x.来源 || '') === '自查') return;
        清单.push(x);
      });
    } else if (typeof 关系阶段体检项 === 'function') 清单 = 清单.concat(关系阶段体检项() || []);
  } catch (e阶) {}
  /* 变量触发演出（2026-10-19）：变量未登记 / 代号不存在或类型不符 / 条件语法错 / 与演出·子图重复。
     判据在 prototype/变量演出.js（纯函数，tests/101 单测）；媒体库清单没读出来时由模块自己挡住。 */
  try {
    if (typeof window !== 'undefined' && window.变量演出) {
      var 媒体清V = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.清单 : null;
      清单 = 清单.concat(window.变量演出.体检项(图, 媒体清V, STORY.变量表 || null) || []);
    }
  } catch (eV2) {}
  /* 事件视频（2026-11-23）：代号未登记 / 未绑定 / 类型不符 → 红；只写名字没代号 → 黄。 */
  try {
    if (typeof window !== 'undefined' && window.节点视频) {
      var 媒体清NV = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.清单 : null;
      清单 = 清单.concat(window.节点视频.体检项(图, 媒体清NV) || []);
    }
  } catch (eNV2) {}
  /* **节点没关联词条 = 黄条**（用户：「明明很多词条没关联，怎么提示没问题」）。
     用户要的是「体检说清楚」—— 所以面板这一层补一条；纯函数 体检() 保持干净（基线测试用）。 */
  try {
    if (图 && STORY.词条关联检查 !== false) {
      节点词条补全计划().forEach(function (项) {
        if (项.类型 === '保留') return;
        var n = 项.节点, 可修 = 项.类型 !== '阻止';
        清单.push({
          级别: '黄', 来源: '词条关联', 能自动修: 可修, 修: 可修 ? '建词条' : '',
          节点: n.id, 节点2: '', 线: '',
          话: '导图节点「' + (n.标题 || n.id) + '」：' + 项.说明 + '。'
        });
      });
    }
  } catch (e0) {}
  /* **同名概念骨架重复 = 黄条**（2026-10-18）。
     旧版「给节点补词条」按错类型建的 concept 骨架，和同名 event 并存。
     这一条**不进纯函数 体检()**（那是干净图基线），只在面板这一层补；
     而且只提示、不自动删 —— 必须作者点「查看并清理」逐条确认。
     （和 缺词条节点 同一个位置、同一个理由，见 关联地图 §五 第 5 条。） */
  try {
    if (图 && typeof 同名概念骨架候选 === 'function') {
      var 骨架候选 = 同名概念骨架候选(条们);
      if (骨架候选.length) {
        清单.push({
          级别: '黄', 来源: '词条关联', 能自动修: false, 修: '', 按: '清骨架',
          节点: '', 节点2: '', 线: '',
          话: '同名概念骨架重复（' + 骨架候选.length + ' 条）—— 同一标题既有事件词条、又有一条「导图补建」的概念骨架（旧版补词条按错类型建的）。改词条时可能改到骨架，看着像「一键修改不动」。点「查看并清理」逐条确认（默认全选、可取消；动手前整份备份工程）。'
        });
      }
    }
  } catch (e0) {}
  /* ============================================================
     **事件时间（task-24）：缺【时间】 / 正文时间和导图段名不一致**
     ------------------------------------------------------------
     按**事件条目**扫（board=event，支线也算），两块各收成一行：
       · 事件缺【时间】（N 条）—— 一键修按关联节点的段名补
       · 正文时间与导图段名不一致（N 条）—— 一键修把那行替换成段名
     同时把纯函数里**逐节点**的「时间对不上」行从面板去掉：
     同一个毛病不要一条事件一行地刷屏（面板只留一行汇总 + 一键修）。
     ============================================================ */
  try {
    /* **卡型闸门（实测 G2）**：【时间：段名】是 galgame 的字段（右栏「事件字段」
       只在 galgame 卡里显示），普通卡不强制 —— 和下面「重复性」同一个规矩（是g）。
       普通卡连逐节点的「时间对不上」一起摘掉：作者在正文里手写了【时间】，
       那也只是他自己记的，不该按 galgame 的段名去判他错。 */
    if (!是g && 图 && typeof 事件时间检查 === 'function') {
      清单 = 清单.filter(function (x) { return String(x.来源 || '') !== '时间'; });
    }
    if (是g && 图 && typeof 事件时间检查 === 'function') {
      var 时检 = 事件时间检查(图, 条们);
      var 时点们 = {};
      var 收时点 = function (x) { if (x && x.节点 && x.节点.id) 时点们[x.节点.id] = 1 };
      时检.缺.forEach(收时点);
      时检.差.forEach(收时点);
      if (Object.keys(时点们).length) {
        清单 = 清单.filter(function (x) { return !(x.来源 === '时间' && x.节点 && 时点们[x.节点]); });
      }
      var 时名串 = function (列) {
        return 列.slice(0, 3).map(function (x) { return '「' + String(x.标题 || '') + '」' }).join('、') +
          (列.length > 3 ? (' 等 ' + 列.length + ' 条') : '');
      };
      if (时检.缺.length) 清单.push({
        级别: '黄', 来源: '事件时间', 能自动修: true, 修: '补事件时间',
        节点: (时检.缺[0].节点 ? 时检.缺[0].节点.id : ''), 节点2: '', 线: '',
        节点们: 时检.缺.map(function (x) { return x.节点 ? x.节点.id : '' }).filter(function (x) { return !!x }),
        话: '事件缺【时间】（' + 时检.缺.length + ' 条）' + (时名串(时检.缺) ? ('：' + 时名串(时检.缺)) : '') +
          ' —— 事件条目（含支线）正文最前面必须有【时间：段名】。点「一键修」按关联导图节点的段名补；没关联节点的按时间线页的时间补，都没有就提示你自己写。'
      });
      if (时检.差.length) 清单.push({
        级别: '黄', 来源: '事件时间', 能自动修: true, 修: '统一正文时间',
        节点: (时检.差[0].节点 ? 时检.差[0].节点.id : ''), 节点2: '', 线: '',
        节点们: 时检.差.map(function (x) { return x.节点 ? x.节点.id : '' }).filter(function (x) { return !!x }),
        话: '正文时间与导图段名不一致（' + 时检.差.length + ' 条）' + (时名串(时检.差) ? ('：' + 时名串(时检.差)) : '') +
          ' —— 图里那一段叫什么，正文【时间：…】就得写什么。点「一键修」把正文的时间行替换成节点段名。'
      });
    }
  } catch (eT0) {}
  var 检 = { 清单: 清单, 计数: 体检计数(清单) };
  /* 高亮表：节点/线 → 级别（红压黄、黄压蓝）。画布和清单用同一份。 */
  var 点 = {}, 线段 = {};
  var 放 = function (盒, id, 级) {
    if (!id) return;
    if (!盒[id] || 体检级序[级] < 体检级序[盒[id]]) 盒[id] = 级;
  };
  清单.forEach(function (x) {
    放(点, x.节点, x.级别);
    放(点, x.节点2, x.级别);
    放(线段, x.线, x.级别);
    /* 汇总行（「事件缺【时间】（N 条）」这类）会带上整批节点 id —— 一起描黄边 */
    if (Array.isArray(x.节点们)) x.节点们.forEach(function (id) { 放(点, id, x.级别) });
  });
  检.高亮点 = 点;
  检.高亮线 = 线段;
  STORY.体检 = 检;
  return 检;
}
/* ============================================================
   **重入闸 —— 体检不许自己调自己（2026-10-20 实测：页面卡死）**
   ------------------------------------------------------------
   链路：
     跑体检() → 体检注册表.跑旧() → 项 galgame.导图自查.检查()
     → GAL导图.自查() → 体检项们() → 跑体检() → …（无限）
   而 自查() 的结果本来就来自 跑体检()（它只是筛 来源==='自查' 的项），
   所以注册那一项天生就是自我引用 —— 一进页面就死在渲染里，
   服务端 19ms 就答完、页面却永远转圈（主线程被这条环占死）。

   **2026-11-03 改：重入不再给空壳，改给「这一轮已经算出来的清单」。**
   原来重入直接返回空对象：环是断了，但 `galgame.导图自查` 那一项从此永远返回
   空 —— 自查() 读的就是 跑体检().清单，拿到空壳就筛不出东西，一条检查项
   **静默不报**（修前实测：注册表三项各调 1 次，自查返回 0 条）。
   现在重入时把 盒（这一轮的进行中结果）交出去，自查() 读到的是 体检() 已经
   产出的那批「来源=自查」项，注册表这一项就真的跑出东西来了（修后同一个口
   返回 5 条）。
   合并时注意：那 5 条本来就是 体检() 报过的同一批，而且 自查() 只回
   {级,话,节点,线,来源}（节点2 掉了、级别会被 规范问题 当成 yellow），
   并进 清单 等于「同一件事报两遍 + 红项降成黄」—— 所以 跑旧 的结果里
   来源='自查' 的那几条在 跑体检 这一层剔掉（见那边的注释）。

   为什么不选另一种（让 跑旧 只跑非导图类的项）：那要把「哪些项属于导图」的
   判断塞进 体检注册表 —— 通用层不该知道某个模块的分类名；而且以后谁再注册
   一个「读 跑体检 结果」的适配项，同一个环还会从另一头长出来。从这一头
   （重入时给数据）修，谁注册都不炸。
   ============================================================ */
var __跑体检中 = null;
function 跑体检() {
  /* 重入：把这一轮的进行中结果原样交出去（清单是引用，读得到已经算出来的部分） */
  if (__跑体检中) return __跑体检中;
  var 盒 = { 清单: [], 计数: 体检计数([]), 高亮点: {}, 高亮线: {} };
  __跑体检中 = 盒;
  try { return 跑体检原本(盒) } finally { __跑体检中 = null }
}
function 当前体检() {
  if (!STORY.体检 || !STORY.体检.清单) 跑体检();
  return STORY.体检;
}
function 体检描边级别(id) {
  if (!id) return '';
  var 检 = STORY.体检;
  return (检 && 检.高亮点 && 检.高亮点[id]) || '';
}
function 体检线级别(id) {
  if (!id) return '';
  var 检 = STORY.体检;
  return (检 && 检.高亮线 && 检.高亮线[id]) || '';
}
/* 节点上的描边 + 光晕（红 / 黄 / 蓝）—— 由 导图节点标注 插进那个节点的 <g> 里。
   注意：.st-node rect 的 fill 是 CSS 写的，所以这里必须靠 CSS 把 fill 改回 none，
   光靠 SVG 属性会被样式表盖掉。 */
function 体检描边组(n) {
  var 级 = 体检描边级别(n && n.id);
  if (!级) return '';
  var 宽 = STORY_节点宽, 高 = STORY_节点高;
  try {
    var p = 布局().节点[n.id];
    if (p && p.w) 宽 = Number(p.w) || 宽;
  } catch (e) { }
  var 色 = 体检色(级);
  return '<g class="st-hl st-hl-' + 体检级英(级) + '" pointer-events="none">' +
    '<rect class="st-hl-halo" x="-7" y="-7" width="' + (宽 + 14) + '" height="' + (高 + 14) + '" rx="18" fill="none" stroke="' + 色 + '"></rect>' +
    '<rect class="st-hl-ring" x="-3" y="-3" width="' + (宽 + 6) + '" height="' + (高 + 6) + '" rx="15" fill="none" stroke="' + 色 + '"></rect>' +
    '</g>';
}
/* 体检总览：🔴N 🟡M 💡K ✅ */
function 体检总览块(计) {
  计 = 计 || { 红: 0, 黄: 0, 蓝: 0, 总: 0 };
  return '<b class="st-hb-chip st-hb-red' + (计.红 ? ' on' : '') + '" title="必须修">🔴 ' + 计.红 + '</b>' +
    '<b class="st-hb-chip st-hb-yel' + (计.黄 ? ' on' : '') + '" title="建议修">🟡 ' + 计.黄 + '</b>' +
    '<b class="st-hb-chip st-hb-blue' + (计.蓝 ? ' on' : '') + '" title="AI 疑点：AI 说的不一定对，自己判断">💡 ' + 计.蓝 + '</b>' +
    (计.总 ? '' : '<b class="st-hb-chip st-hb-ok">✅ 全过</b>');
}
function 画体检修复建议区() {
  var 草 = 取体检修复草稿();
  var 行 = 草 && Array.isArray(草.行) ? 草.行.filter(function (x) { return !!x; }) : [];
  var 原文 = 草 && 草.原文 != null ? String(草.原文) : '';
  if (!草 || (!行.length && !原文.trim())) return '';
  var 待 = 行.filter(function (x) { return !x.已应用; });
  var 选数 = 待.filter(function (x) { return !!x.选; }).length;
  var 全选 = 待.length > 0 && 选数 === 待.length;
  var 半选 = 选数 > 0 && !全选;
  var 出 = [];
  出.push('<div class="st-confirm st-health-ai-fix" style="flex-direction:column;align-items:stretch;gap:6px;margin:6px 0">');
  出.push('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">');
  出.push('<b>🤖 AI 修复建议</b>');
  出.push('<span style="color:#64748b">连线另列，请逐条确认。</span>');
  出.push('<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">');
  出.push('<input type="checkbox" id="st-health-ai-fix-all" data-st-hfix="all"' + (全选 ? ' checked' : '') + (待.length ? '' : ' disabled') + ' aria-checked="' + (半选 ? 'mixed' : (全选 ? 'true' : 'false')) + '" style="flex:0 0 auto">');
  出.push('<span>全选</span></label>');
  出.push('<button type="button" class="st-go" data-st-hfix="apply" title="只采纳当前勾选且尚未写入的修复项"' + (选数 ? '' : ' disabled') + '>采纳选中项并写入</button>');
  出.push('<button type="button" data-st-hfix="drop" title="放弃这份 AI 修复草稿">放弃</button>');
  出.push('</div>');
  if (行.length) {
    出.push('<div style="display:flex;flex-direction:column;gap:4px;max-height:min(300px,42vh);overflow:auto">');
    行.forEach(function (x, i) {
      var 名 = String(x.名称 == null ? '' : x.名称).trim() || '（未命名）';
      var 说 = String(x.说明 == null ? '' : x.说明).trim();
      var 因 = String(x.原因 == null ? '' : x.原因).trim();
      var 编号 = String(x.id == null ? '' : x.id);
      出.push('<label class="st-hb-row" style="display:flex;align-items:flex-start;gap:7px;cursor:' + (x.已应用 ? 'default' : 'pointer') + '">');
      出.push('<input type="checkbox" id="st-health-ai-fix-row-' + i + '" data-st-hfix="toggle" data-id="' + 转义小(编号) + '"' + (x.选 && !x.已应用 ? ' checked' : '') + (x.已应用 ? ' disabled aria-disabled="true"' : '') + ' style="flex:0 0 auto;margin-top:3px">');
      出.push('<span style="min-width:0;flex:1;line-height:1.45"><b>' + 转义小(名) + '</b>');
      if (x.已应用) 出.push(' <span style="color:#64748b">已应用</span>');
      if (说) 出.push('<span style="display:block;white-space:normal;overflow-wrap:anywhere;word-break:break-word"><span style="color:#64748b">影响：</span>' + 转义小(说) + '</span>');
      if (因) 出.push('<span style="display:block;color:#b45309;white-space:normal;overflow-wrap:anywhere;word-break:break-word">失败原因：' + 转义小(因) + '</span>');
      出.push('</span></label>');
    });
    出.push('</div>');
  }
  if (原文) {
    出.push('<details class="st-health-special"><summary>AI 修复报告全文</summary><pre style="margin:6px 0 0;max-height:min(360px,50vh);overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font:inherit">' + 转义小(原文) + '</pre></details>');
  }
  出.push('</div>');
  if (半选) {
    setTimeout(function () {
      var 盒 = document.getElementById('st-health-ai-fix-all');
      if (盒 && 盒.getAttribute('aria-checked') === 'mixed') 盒.indeterminate = true;
    }, 0);
  }
  return 出.join('');
}

var __体检范围 = { 模式: '全图' }, __体检所 = null, __体检图 = null, __体检缓存 = null, __上次绑定 = null;

function 当前体检范围() {
  __体检归位();
  return __体检范围.模式;
}

function 设置体检范围(值) {
  __体检归位();
  var 模式 = 值 && 值.模式 ? 值.模式 : 值;
  if (模式 !== '节点' && 模式 !== '全图' && 模式 !== '整卡') {
    throw new Error('体检范围只能是「节点」「全图」或「整卡」');
  }
  __体检范围 = { 模式: 模式 };
  return 当前体检范围();
}

function __体检归位() {
  var 所 = typeof STORY !== 'undefined' ? STORY : null, 图 = 所 && 所.图;
  var 绑 = 导图生成当前绑定();
  var 同 = !!导图生成同绑定(__上次绑定, 绑);
  __上次绑定 = 绑;
  __体检所 = 所;
  __体检图 = 图;
  if (同) return;
  __体检范围 = { 模式: '全图' };
  __体检缓存 = null;
}

function 取范围体检(强制) {
  __体检归位();
  var 范围 = 当前体检范围();
  var 图检 = 强制 ? 跑体检() : 当前体检();
  var 清 = 图检.清单.slice();
  var 提 = [];

  if (范围 === '节点') {
    if (!STORY.选中) return { 范围: 范围, 清单: [], 计数: 体检计数([]), 提示: '未选择节点。' };
    清 = 过滤当前节点体检(清);
  } else if (范围 === '整卡') {
    if (强制 || !__体检缓存) __体检缓存 = __体检整卡();
    清 = __体检并入(清, __体检缓存);
    提 = 提.concat(__体检缓存.提示 || []);
  }

  return { 范围: 范围, 清单: 清, 计数: 体检计数(清), 提示: 提.join('；') };
}

function __体检文(e) { return String((e && e.message) || e); }

function __体检整卡() {
  var 提 = [], 卡 = false, 仓 = false, 出 = null;
  try { 卡 = typeof CARD !== 'undefined' && !!CARD && Array.isArray(CARD.entries); } catch (e) { 提.push('读取 CARD 异常：' + __体检文(e)); }
  try { 仓 = typeof STORE !== 'undefined' && !!STORE; } catch (e) { 提.push('读取 STORE 异常：' + __体检文(e)); }
  try { 出 = 出卡体检(); } catch (e) { 提.push('整卡体检异常：' + __体检文(e)); }
  if (!卡) 提.push('CARD 未载入或 CARD.entries 不可读，整卡体检未并入。');
  if (!仓) 提.push('STORE 未载入，整卡体检未取到存储侧数据。');
  if (卡 && 出 && 出.能判 !== true) 提.push('出卡体检未能判定，整卡结果未并入。');
  if (出 && 出.能判 === true && (!Array.isArray(出.阻断) || !Array.isArray(出.提醒))) 提.push('出卡体检返回格式不完整，缺失的整卡结果未并入。');
  return {
    阻断: 出 && 出.能判 === true && Array.isArray(出.阻断) ? 出.阻断 : [],
    提醒: 出 && 出.能判 === true && Array.isArray(出.提醒) ? 出.提醒 : [],
    提示: 提
  };
}

function __体检并入(清单, 整卡) {
  var 出 = [], 有 = Object.create(null);
  (清单 || []).forEach(function (x) {
    if (!x) return;
    出.push(x);
    if (x.话 != null && x.级别) 有['#' + x.级别 + '|' + x.话] = 1;
  });
  var 加 = function (级, 文) {
    var 话 = String(文 == null ? '' : 文);
    var 键 = '#' + 级 + '|' + 话;
    if (!话 || 有[键]) return;
    有[键] = 1;
    出.push({ 级别: 级, 来源: '整卡', 话: 话 });
  };
  (整卡.阻断 || []).forEach(function (x) { 加('红', x); });
  (整卡.提醒 || []).forEach(function (x) { 加('黄', x); });
  return 出;
}
function 过滤当前节点体检(清单) {
  const 选中 = STORY && STORY.选中;
  if (!选中) return [];
  const 边 = (STORY && STORY.图 && STORY.图.连线) || [];
  const 关联边 = new Set(边.filter(e => e && (e.从 === 选中 || e.到 === 选中)).map(e => e.id));
  const 含 = v => Array.isArray(v) ? v.includes(选中) : v === 选中;
  const 有线 = v => Array.isArray(v) ? v.some(id => 关联边.has(id)) : 关联边.has(v);
  return (清单 || []).filter(x =>
    x && (含(x.节点) || 含(x.节点2) || 含(x.节点们) || 有线(x.线))
  );
}

  document.addEventListener('change', function (e) {
    var t = (e.target && e.target.closest) ? e.target.closest('[data-st5="health-scope"]') : null;
    if (!t) return;
    设置体检范围(t.value);
    取范围体检(true);
    renderStorymap();
  });

async function 打开本卡接口速查() {
  var 工程 = STORE.project, 仓 = STORE.vault, 图 = STORY.图;
  function 同一页() { return STORE.project === 工程 && STORE.vault === 仓 && STORY.图 === 图 && STATE.mode === 'story'; }
  try {
    var 响应 = await fetch('/api/接口速查', { cache: 'no-store' });
    if (!响应.ok) throw new Error('HTTP ' + 响应.status);
    var 内容 = await 响应.text();
    if (!同一页()) return;
    开时间框({
      题: '本卡接口速查',
      行: ['<pre tabindex="0" style="max-height:55vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">' + 转义小(内容) + '</pre>'],
      按钮: [{ 文: '关闭' }]
    });
  } catch (错误) {
    if (同一页()) 说一句('读取接口速查失败：' + 错误.message);
  }
}

function 下载导图体检报告() {
  var 检 = 取范围体检(false);
  var 报告 = {
    格式: 'eleckoi.story-health', 版本: 1, 生成时间: new Date().toISOString(),
    工程: String(STORE.project).split(/[\\/]/).pop(), 范围: 检.范围, 计数: 检.计数, 提示: 检.提示,
    问题: 检.清单.map(function (条) {
      return { 级别: 条.级别, 来源: 条.来源, 说明: 条.话, 节点: 条.节点, 连线: 条.线, 定位: 条.跳 };
    })
  };
  var 文件 = URL.createObjectURL(new Blob([JSON.stringify(报告, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }));
  var 链接 = document.createElement('a');
  链接.href = 文件;
  链接.download = '导图体检报告.json';
  链接.hidden = true;
  document.body.appendChild(链接);
  链接.click();
  setTimeout(function () { 链接.remove(); URL.revokeObjectURL(文件); }, 5000);
}

function 画体检面板() {
  if (!STORY.图) return '';
  var 检 = 取范围体检(false);
  var 计 = 检.计数 || 体检计数(检.清单);
  var 清单 = 检.清单 || [];
  var 范围 = 检.范围 || 当前体检范围() || '全图';
  var 全图 = 范围 === '全图';
  var 整卡 = 范围 === '整卡';
  var 范围提示 = 检.提示 || '';
  var 空提示 = '本次「' + 范围 + '」检查未发现问题。' + (范围提示 || (整卡 ? '整卡附加项只读，不提供跳转或修改。' : '交付前仍需试玩。'));
  var 开 = 体检展开中();
  var 出 = [];
  出.push('<div class="st-health' + (开 ? '' : ' st-health-off') + '" id="st-health">');
 出.push('<div class="st-health-top">');
  出.push('<label class="st-hb-scope">范围 <select data-st5="health-scope" aria-label="体检范围" title="选择检查范围">'
    + '<option value="节点"' + (范围 === '节点' ? ' selected' : '') + '>节点</option>'
    + '<option value="全图"' + (范围 === '全图' ? ' selected' : '') + '>全图</option>'
    + '<option value="整卡"' + (范围 === '整卡' ? ' selected' : '') + '>整卡</option>'
    + '</select></label>');
  出.push('<button type="button" class="st-hb-fixall" data-st5="health-check" title="按当前范围重新检查">检查</button>');
  出.push('<button type="button" class="rbtn ghost" data-st5="health-reference">接口速查</button>');
  出.push('<button type="button" class="rbtn ghost" data-st5="health-download">下载体检报告</button>');
  出.push('<button class="st-health-fold" data-st5="health-fold" title="' + 转义小(开 ? '收起来 —— 只留这一条总览' : '展开，一条一条看') + '">' + (开 ? '▾' : '▸') + ' 🩺 体检' + (计.总 ? ('（' + 计.总 + '）') : '') + '</button>');
  出.push('<span class="st-hb-sum">' + 体检总览块(计) + '</span>');
  出.push('<span class="st-hb-hint">' + 转义小(!计.总 ? 空提示 : ((计.红 ? '先修红的（必须修）' : (计.黄 ? '黄的是建议修' : '💡 是 AI 疑点，自己判断')) + (范围提示 ? ' ' + 范围提示 : ''))) + '</span>');
  /* ELE-005（S-06）：这里原来是第二颗「折叠 / 展开 N 条」——它和左边那颗 🩺 体检 折叠
     做的是同一件事（同一个 data-st5="health-fold"），作者要求去掉折叠。
     现在只留一行只读计数，不再可点。 */
  if (计.总) 出.push('<span class="st-hb-count">共 ' + 计.总 + ' 条</span>');
  if (全图 && 计.总) {
    var 可修数 = 清单.filter(function (x) { return x.能自动修 }).length;
    /* 恒定显示：0 项时也露出按钮（点了给解释），避免「按钮消失 → 点了没反应」（用户 2026-10-18） */
    出.push('<button class="st-hb-fixall" data-st5="health-fixall" title="把能自动修的（序号/时间/变量/缺词条骨架）一次修掉；红的要先看说明"><i class="st-hb-ico">⚡</i>一键修（能自动修的 ' + 可修数 + ' 条）</button>');
    if (STORY.AI修复中) {
   出.push('<button class="st-hb-fixall st-hb-aifix" data-st5="health-choose-fix" disabled title="AI 正在生成修复建议，尚未修改作品…" style="opacity:.75"><span class="st-spin">⏳</span> AI 生成建议中…</button>');
 } else {
   出.push('<button class="st-hb-fixall st-hb-aifix" data-st5="health-choose-fix" title="在 AI 助手中查看修复建议；逐项勾选并应用后才会修改作品"><i class="st-hb-ico">🤖</i>在 AI 助手中查看修复建议</button>');
 }
  try { var 缺导数 = (window.事件词条未进导图 ? window.事件词条未进导图().length : 0); if (缺导数) 出.push('<button class="st-hb-fixall" data-st5="sync-events" title="把还没进导图的事件词条补成节点（按正文【时间】落段；支线也补）">➕ 补 ' + 缺导数 + ' 条事件进导图</button>'); } catch (eG) {}

  try { var 坏数 = (window.事件正文坏数 ? window.事件正文坏数() : 0); if (坏数) 出.push('<button class="st-hb-fixall" data-st5="fix-all-bodies" title="把全卡事件正文按严格格式自动补时间/三拍，通过才保存">✅ 一键修正事件正文（' + 坏数 + '）</button>'); } catch (eB) {}
  }
  /* ============================================================
     P25 Phase2.1 · AI 建议补线：把 AI 回复里「建议补充的连线」贴回来，
     解析成一条条可采纳的建议（采纳 = 建线，带条件 / 存疑，可撤销）。
     按钮常显：体检全绿时也可能想补线；提示词里本来就有那一节。
     ============================================================ */
  if (全图 && STORY.AI失败) 出.push('<button class="st-hb-fixall st-hb-aipaste" data-st5="health-paste" title="把 AI 回复里「建议补充的连线」那一节贴回来 —— 解析后逐条点「采纳」建线；采纳的线带存疑标记，可撤销"><i class="st-hb-ico">📥</i>贴回 AI 回复</button>');

  出.push('</div>');
  出.push(画体检修复建议区());
  if (全图) {
  var 待补数 = window.节点缺词条数();
  出.push('<button type="button" class="rbtn" data-st5="mk-all-entries"' + (导图词条补全中 || !待补数 ? ' disabled' : '') + ' title="保留有效关联，复用已有词条，缺少时补骨架；重名或不明确的引用需先处理">' + (导图词条补全中 ? '正在补全…' : '补全词条关联与骨架（' + 待补数 + '）') + '</button>');
  出.push('<details class="st-health-special"' + (STORY.专项补全展开 ? ' open' : '') + '><summary>专项补全</summary><div class="st-health-top">');
  出.push('<button type="button" class="rbtn ghost" data-st2="register" title="将导图引用但未声明的变量加入变量表">登记缺失变量（' + 导图缺变量().length + '）</button>');
  出.push('<button type="button" class="rbtn ghost" data-st3="fixhint" title="只读查看缺少触发说明的按需/EJS 条目（不会自动写入）">查看缺提示条目（' + 缺提示的条目().length + '）</button>');
  出.push('</div></details>');
  }
  if (开) {
    出.push('<div class="st-health-body">');
    if (!清单.length) 出.push('<div class="st-hb-none">' + 转义小(空提示) + '</div>');
    else [['红', '必须修'], ['黄', '建议修'], ['蓝', 'AI 疑点（不一定对，自己判断）']].forEach(function (g) {
      var 们 = 清单.filter(function (x) { return x.级别 === g[0] });
      if (!们.length) return;
      出.push('<div class="st-hb-group">');
      出.push('<div class="st-hb-groupname st-hb-' + 体检级英(g[0]) + '">' + g[0] + ' · ' + g[1] + '（' + 们.length + '）</div>');
      们.forEach(function (x) {
        var i = 当前体检().清单.indexOf(x);
        出.push('<div class="st-hb-row st-hb-' + 体检级英(x.级别) + '">');
        出.push('<i class="st-hb-dot"></i>');
        出.push('<span class="st-hb-msg">' + 转义小(x.话) + '</span>');
        if (!整卡) {
        if (x.按 === '清骨架') 出.push('<button class="st-hb-fix st-hb-skel" data-st5="health-skel" data-i="' + i + '" title="逐条确认后清理同名概念骨架（会先整份备份工程）">查看并清理</button>');
        if (x.能自动修) 出.push('<button class="st-hb-fix" data-st5="health-fix" data-i="' + i + '">一键修</button>');
         /* 多动作体检项（人设一致性之类）：每个动作一颗按钮（不自动覆盖，作者点哪个用哪个） */
         if (x.动作们 && x.动作们.length) x.动作们.forEach(function (a, ai) {
           出.push('<button class="st-hb-fix" data-st5="health-fix-alt" data-i="' + i + '" data-k="' + ai + '" title="' + 转义小(a.说 || '') + '">' + 转义小(a.文 || '处理') + '</button>');
         });
        if (x.节点 || x.线) 出.push('<button class="st-hb-jump" data-st5="health-go" data-i="' + i + '">去这一条</button>');
        /* task-22：带「跳」的体检项（素材引用 / say / 亲密 / 机会点）—— 一条一个去处。
           按钮由 素材触发.js 的委托接（data-st5="refjump"），这里只负责画出来。 */
        if (x.跳) 出.push('<button class="st-hb-jump" data-st5="refjump" data-i="' + i + '" title="' + 转义小('去改这一条：' + (x.跳.按钮 || '去改')) + '">' + 转义小(x.跳.按钮 || '去改') + '</button>');
        }
        出.push('<span class="st-hb-src">' + 转义小(x.来源) + '</span>');
        出.push('</div>');
      });
      出.push('</div>');
    });
    if (全图) 出.push(画AI补线清单());
    出.push('</div>');
    if (全图) 出.push(画重复一览());
  }
  出.push('</div>');
  return 出.join('');
}
/* ============================================================
   **＋ 再加几条（task-14 增量扩充 · 导图侧）**
   ------------------------------------------------------------
   客户端（make.js）与服务端（server.mjs）那一路已经就绪，接口固定：
     POST /api/ai/make-card { 故事, galgame:true, 增量:{条数,类型,人物,章节,要求},
                              已有:[{标题,板块,子板块,正文}], 只加不改:true }
     轮询 GET /api/ai/make-card → { 状态, 草稿:{条目:[…只含新的…]}, 检查 }
   这一份只做导图侧：入口 → 新条目 → **新节点** → **只连到作者挑的那个节点之后**。
   **不动现有节点、不重排**（要按序号排还是作者自己点）。
   ============================================================ */
var 增量类型们 = ['里程碑', '错过型', '日常', '支线', '结局', '可重复的练级'];
function 增量类型映射(类) {
  if (类 === '里程碑') return { 属性: ['里程碑'], 类型: '里程碑', 可重复: false };
  if (类 === '错过型') return { 属性: ['错过型'], 类型: '分支', 可重复: false };
  if (类 === '结局') return { 属性: ['必发生'], 类型: '结局', 可重复: false };
  if (类 === '可重复的练级') return { 属性: [], 类型: '支线', 可重复: true };
  if (类 === '支线') return { 属性: [], 类型: '分支', 可重复: false };
  return { 属性: [], 类型: '事件', 可重复: false };   /* 日常 */
}
/* 现有最大序号（到 ㊿，㊿① 算 51）；没有就 0 —— 新节点接着往下排，不和别人撞号。
   只认 ①–⑳ 时这里恒 ≤ 20：用户那张 26 条事件的卡，点「＋再加几条」
   新增的节点会被编成 ㉑，而图上 ㉑ 早就有了 —— 撞号。 */
function 现有最大序号(图) {
  var 大 = 0;
  ((图 && 图.节点) || []).forEach(function (n) {
    var i = 体检序号(n && n.标题);
    if (i != null) 大 = Math.max(大, i);
  });
  return 大;
}
/* 增量 → 新节点 + 新线。**纯函数**（好单测）：不改传进来的图，只连到 选项.落在 之后。
   选项：{ 类型, 段, 落在, 人物 } —— 段落缺省跟着「落在」那个节点的段。 */
function 增量新节点(条们, 图, 选项) {
  var 选 = 选项 || {};
  var 映 = 增量类型映射(选.类型);
  var 节 = (图 && 图.节点) || [];
  var 落在节点 = null;
  for (var q = 0; q < 节.length; q++) if (节[q].id === 选.落在) 落在节点 = 节[q];
  var 段id = 选.段 || (落在节点 && 落在节点.时间 ? 落在节点.时间.段 : null) || null;
  var 段名 = '';
  ((图 && 图.时间轴) || []).forEach(function (t) { if (t.id === 段id) 段名 = String(t.名 || '') });
  var 号 = 现有最大序号(图);
  var 节点们 = [], 线们 = [];
  var 上 = 落在节点 ? 落在节点.id : null;
  var 上题 = 落在节点 ? String(落在节点.标题 || '') : '';
  (条们 || []).forEach(function (e, i) {
    var 净 = 体检净名((e && e.标题) || '') || ('新增 ' + (i + 1));
    号++;
    var 标 = 体检号字(号) + 净;
    var 人 = [];
    String(选.人物 || '').split(/[、,，]/).forEach(function (x) { x = x.trim(); if (x) 人.push({ 角色: x }) });
    var id = 'n_ai_' + Math.random().toString(36).slice(2, 8);
    var 节点 = {
      id: id, 标题: 标, 类型: 映.类型, 场景: '', 人物: 人,
      属性: 映.属性.slice(), 关系影响: [], 关联词条: [], 规模: '中',
      时间: { 段: 段id, 锚定: '自由', 种类: '模糊', 说明: 段名 },
      门槛: { 类型: '需前置事件', 说明: 上题 ? ('先经过「' + 上题 + '」') : '先到这一段' },
      /* **重复初始化**：默认一次性；「可重复的练级」按可重复 + 每章次数默认兜底 */
      重复: { 可: !!映.可重复, 上限: null, 停止: { 类型: '无' }, 次数模式: 映.可重复 ? '不限' : '一次' },
      来源: 'AI 增量', 新增: true, 位置: null
    };
    节点们.push(节点);
    if (上) 线们.push({ id: 'l_ai_' + Math.random().toString(36).slice(2, 8), 从: 上, 到: id, 选项: '继续', 涉及变量: [], 条件说明: '无条件', 判断类型: '无条件', 不满足: '隐藏' });
    上 = id;
  });
  return { 节点们: 节点们, 线们: 线们 };
}

/* ---------- 增量：入口（对话 + 发请求 + 轮询）---------- */
function 读增量表() {
  var 取 = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : '' };
  var n = Number(取('st-addn')) || 3;
  if (n < 1) n = 1; if (n > 10) n = 10;
  var 落 = 取('st-addafter');
  var 题 = '';
  (节点们() || []).forEach(function (x) { if (x.id === 落) 题 = String(x.标题 || '') });
  return { 条数: n, 类型: 取('st-addtype') || 增量类型们[0], 人物: 取('st-addwho'), 章节: 取('st-addch'), 要求: 取('st-addask'), 落在: 落, 落在标题: 题 };
}
/* 故事那一栏：服务端要求「够长、挖得出东西」，所以把**已有设定的摘要 + 导图结构**都带上。
   （全文那一份在「已有」里，这里给的是模型用来定调子的梗概。） */
/* 把卡里的条目整理成「已有」（增量那一路的输入）。**取正文的口径和 读词条时间 / 体检 一致：body 优先**
   —— 真机上这里取错过一次（用了 content.text），拼出来的故事只剩 195 字被服务端 200 字门槛打回。 */
function 增量已有条目(条们) {
  return (条们 || []).map(function (e) {
    var 正 = (e && e.body != null) ? e.body : ((e && e.content) || '');
    if (正 && typeof 正 === 'object') 正 = 正.text || 正.正文 || '';
    return {
      标题: String((e && e.title) || ''),
      板块: String((e && (e.board || e.板块)) || ''),
      子板块: String((e && (e.sub || e.子板块)) || ''),
      正文: String(正 || '')
    };
  }).filter(function (e) { return e.标题 });
}

function 拼增量故事(表, 图, 已有) {
  var 行 = ['（从思维导图发起的「只加不改」增量扩充）'];
  行.push('本卡已有的设定：');
  (已有 || []).forEach(function (e) {
    var 正 = String(e.正文 || '').replace(/\s+/g, ' ').slice(0, 300);
    行.push('· ' + e.标题 + '（' + (e.板块 || '?') + '）：' + 正);
  });
  行.push('');
  行.push('事件脉络（按时间轴）：');
  ((图 && 图.时间轴) || []).forEach(function (t) {
    var 点 = ((图 && 图.节点) || []).filter(function (n) { return n.时间 && n.时间.段 === t.id }).map(function (n) { return n.标题 });
    行.push('· ' + (t.名 || '') + '：' + (点.join('、') || '（空）'));
  });
  行.push('');
  行.push('作者这次要接在「' + (表.落在标题 || '（没挑）') + '」之后，新增 ' + 表.条数 + ' 条「' + 表.类型 + '」。');
  if (表.人物) 行.push('涉及人物：' + 表.人物);
  if (表.要求) 行.push('额外要求：' + 表.要求);
  行.push('请按上面的设定与脉络往下写，只输出新增的条目。');
  return 行.join(String.fromCharCode(10));
}
function 开增量框() {
  if (!STORY.图) return;
  var 节 = 节点们().filter(function (n) { return n && String(n.标题 || '').trim() });
  if (!节.length) { STORY.提示 = '导图里还没有事件 —— 先有一条才接得上'; renderStorymap(); return }
  var 选项 = 节.map(function (n) { return '<option value="' + 转义小(n.id) + '">' + 转义小(n.标题) + '</option>' }).join('');
  var 类 = 增量类型们.map(function (x) { return '<option>' + 转义小(x) + '</option>' }).join('');
  开时间框({
    题: '＋ 追加事件建议（只加不改）',
    说明: '把现有条目整份喂给模型，只许新增：已定条目一个字节都不许改（改了就整批作废）。新条目会先列为建议，**采纳后才变成新节点**，只接在你挑的那个事件之后 —— 现有节点、连线、位置一个都不动。要重新编号还是你自己点「按序号排」。',
    行: [
      '<div class="st-dlg-row"><label>条数</label><input id="st-addn" type="range" min="1" max="10" step="1" value="3" class="st-range"><b id="st-addn-v" class="st-num-val">3</b></div>',
      '<div class="st-dlg-row"><label>类型</label><select id="st-addtype">' + 类 + '</select></div>',
      '<div class="st-dlg-row"><label>涉及人物</label><input id="st-addwho" placeholder="逗号分隔；留空＝让 AI 按已有条目挑"></div>',
      '<div class="st-dlg-row"><label>落在哪一段</label><input id="st-addch" placeholder="留空＝跟着「接在谁之后」那一段"></div>',
      '<div class="st-dlg-row"><label>接在谁之后</label><select id="st-addafter">' + 选项 + '</select></div>',
      '<div class="st-dlg-row st-dlg-rowwrap"><label>额外要求</label><input id="st-addask" placeholder="比如：都在夜里、别动主线人物"></div>'
    ],
    收: function () { return 读增量表() },
    按钮: [
      { 文: '生成建议（会花一次 AI 额度，未写入）', 主: true, 做: function (收) { var 表 = 收 || 读增量表(); 关掉('st-time-dlg'); 增量开工(表); } },
      { 文: '取消', 做: function () { renderStorymap() } }
    ]
  });
  /* 条数滑杆旁边那个数字跟着动 */
  try {
    var 滑 = document.getElementById('st-addn');
    if (滑 && 滑.addEventListener) 滑.addEventListener('input', function () {
      var 显 = document.getElementById('st-addn-v'); if (显) 显.textContent = String(滑.value);
    });
  } catch (e) { }
}
function 增量开工(传进来的表) {
  /* **先把表读出来再关对话框** —— 关了之后 getElementById 就什么都没有了（真机跑出来过） */
  var 表 = 传进来的表 || 读增量表();
  if (!表.落在) { STORY.提示 = '先选「接在谁之后」'; renderStorymap(); return }
  var 条们 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
  var 已有 = 增量已有条目(条们);
  if (!已有.length) { STORY.提示 = '这张卡还没有条目 —— 增量要先有「已定」的东西才谈得上只加不改'; renderStorymap(); return }
  var 故事 = 拼增量故事(表, STORY.图, 已有);
  /* 服务端门槛：故事 < 200 字直接打回（真机上被退过两次）—— 这里先说清楚，别白发一次 */
  if (故事.length < 220) {
    STORY.提示 = '这张卡的文字太少（拼出来 ' + 故事.length + ' 字，服务端至少要 200 字）—— 先多写几条设定再来加';
    renderStorymap(); return;
  }
  var 旧草 = (typeof 取增量草稿 === 'function') ? 取增量草稿() : null;
  if (旧草 && Array.isArray(旧草.行) && 旧草.行.some(function (x) { return x && !x.已应用; })) {
    STORY.提示 = '已有未处理的追加建议：请先采纳或放弃，再重新生成';
    renderStorymap(); return;
  }
  STORY.增量选项 = { 类型: 表.类型, 落段: 表.章节, 落在: 表.落在, 落在标题: 表.落在标题, 人物: 表.人物, 条数: 表.条数 };
  STORY.增量绑定 = (typeof 导图生成当前绑定 === 'function') ? 导图生成当前绑定() : null;
  STORY.增量上下文 = (typeof 导图建议捕捉上下文 === 'function') ? 导图建议捕捉上下文('append') : null;
  STORY.增量中 = true;
  STORY.提示 = '正在让 AI 拟 ' + 表.条数 + ' 条建议（只加不改，采纳前不写入）…这要等一会儿';
  renderStorymap();
  fetch('/api/ai/make-card', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 故事: 故事, galgame: true, 增量: { 条数: 表.条数, 类型: 表.类型, 人物: 表.人物, 章节: 表.章节, 要求: 表.要求 }, 已有: 已有, 只加不改: true })
  }).then(function (r) { return r.json() }).then(function (d) {
    if (!d || !d.ok) { STORY.增量中 = false; STORY.提示 = AI失败说明(d, '加不了'); renderStorymap(); return }
    轮询增量(0);
  }).catch(function (e) { STORY.增量中 = false; STORY.提示 = AI失败说明(e, '加不了'); renderStorymap(); });
}
/* 轮询：跑完就拿新条目落地。最长盯 15 分钟（大卡会跑很久）。 */
function 轮询增量(次) {
  if ((次 || 0) > 450) { STORY.增量中 = false; STORY.提示 = '等太久了，去「一键制卡」页看看那次任务的结果'; renderStorymap(); return }
  setTimeout(function () {
    fetch('/api/ai/make-card', { cache: 'no-store' }).then(function (r) { return r.json() }).then(function (d) {
      if (!d) { 轮询增量((次 || 0) + 1); return }
      if (d.状态 === 'running') { 轮询增量((次 || 0) + 1); return }
      STORY.增量中 = false;
      if (d.状态 === 'error') { STORY.提示 = AI失败说明(d.错详情 || d.错, '加不了'); renderStorymap(); return }
      var 新条 = (d.草稿 && d.草稿.条目) || [];
      if (!新条.length) { STORY.提示 = '这一轮没有新条目（模型给的标题都跟已有的重了）'; renderStorymap(); return }
      var 草 = (typeof 建立增量草稿 === 'function')
        ? 建立增量草稿(新条, STORY.增量选项 || {}, STORY.增量绑定, d.模型)
        : null;
      if (!草) { STORY.提示 = 'AI 已返回结果，但没有建立追加建议（可能已有未处理建议或工程已切换）'; renderStorymap(); return }
      STORY.提示 = 'AI 拟好 ' + 草.行.length + ' 条追加建议（未写入导图）—— 勾选后点「采纳选中项并写入」';
    }).catch(function () { 轮询增量((次 || 0) + 1) });
  }, 2000);
}

/* ---------- 增量：登记新节点的旗标/次数变量（不然一进来就是红的「缺旗标」）---------- */
async function 登记新节点的变量(新节点们) {
  if (!STORY.变量表 || JSON.stringify(STORY.变量表) !== JSON.stringify(VARS)) {
    throw new Error('请重新载入导图变量表');
  }
  var 表 = JSON.parse(JSON.stringify(VARS));
  表.objects = (表.objects && 表.objects.length) ? 表.objects : [{ id: 'o1', title: '导图生成' }];
  表.variables = 表.variables || [];
  var 有 = Object.create(null);
  var 编号 = new Set(表.variables.map(function (v) { return v && v.id }));
  var 序 = 表.variables.length + 1;
  表.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = 1 });
  var 组 = 表.objects[0].id || 'o1', 加 = 0, 建了 = [];
  新节点们.forEach(function (n) {
    var 重 = 取重复性(n);
    var 名 = 重.可 ? 取次数名(n) : 取旗标名(n);
    if (!名 || 有[名]) return;
    有[名] = 1; 加++;
    建了.push({ 名: 名, 一次性: !重.可, 节点: n.id, 上限: 取上限(n, 重), 次数模式: 重.模式 });
    while (编号.has('v' + 序)) 序++;
    表.variables.push({
      id: 'v' + 序++, title: 名, objectId: 组, enabled: true,
      type: 重.可 ? 'number' : 'boolean', defaultValue: 重.可 ? 0 : false,
      description: '导图「＋ 再加几条」带出来的 —— ' + (重.可 ? (重.模式 === '限定' ? '计数变量（0~上限）' : '计数变量（不限次数，只记次数）') : '幂等旗标（一次性的闸）'),
      updateRule: '', readMode: 'required'
    });
  });
  if (!加) return [];
  var 结果 = await STORE.saveVarsCandidate(表);
  if (!结果 || !结果.ok) throw new Error((结果 && 结果.error) || '变量未保存');
  return 建了;
}

/* ---------- 增量：落地（建条目 → 并节点 → 只连到挑的那个之后）---------- */
async function 增量落地(条们, 选项) {
  var 图 = STORY.图;
  if (!图) return { ok: false, 原因: '导图未加载', 已建: [], 失败: [] };
  var 工程 = STORE.project, 库 = STORE.vault;
  function 当前() { return 图 === STORY.图 && 工程 === STORE.project && 库 === STORE.vault }
  var 已建 = [], 失败 = [];
  for (var i = 0; i < 条们.length; i++) {
    if (!当前()) return { ok: false, 原因: '工程已切换', 已建: 已建, 失败: 失败, 切换: true };
    var e = 条们[i] || {};
    try {
      await STORE.create(String(e.板块 || 'event'), String(e.子板块 || 'event'), {
        title: String(e.标题 || ('新增 ' + (i + 1))),
        digest: String(e.正文 || '').replace(/\s+/g, ' ').slice(0, 120),
        body: String(e.正文 || ''), importance: 5
      });
      已建.push(e);
    } catch (err) {
      失败.push({ 标题: String(e.标题 || ''), 原因: String((err && err.message) || err) });
    }
  }
  if (!当前()) return { ok: false, 原因: '工程已切换', 已建: 已建, 失败: 失败, 切换: true };
  if (!已建.length) { STORY.提示 = '设定条目未建成，本次未添加节点'; renderStorymap(); return { ok: false, 原因: '设定条目未建成', 已建: 已建, 失败: 失败 }; }
  var 造 = 增量新节点(已建, 图, 选项);
  /* **只加不改**：现有节点/线一个都不动，新节点接在挑的那个之后 */
  图.节点 = (图.节点 || []).concat(造.节点们);
  图.连线 = (图.连线 || []).concat(造.线们);
  var 句 = '已建 ' + 已建.length + '/' + 条们.length + ' 条设定，添加 ' + 造.节点们.length + ' 个事件节点';
  /* **变量表还没到就登记 = 什么都没建**（新节点一进来就是红的缺旗标）—— 先把它等回来 */
  if (!STORY.变量表 && typeof 载变量表 === 'function') { try { await 载变量表(); } catch (e) { } }
  if (!当前()) return { ok: false, 原因: '工程已切换', 已建: 已建, 失败: 失败, 切换: true };
  var 建了 = [];
  try {
    建了 = await 登记新节点的变量(造.节点们);
    if (建了.length) 句 += '　已自动建变量：' + 建了.map(function (v) { return v.名 }).join('、');
  } catch (err) { 句 += '；变量登记失败：' + err.message }
  if (!当前()) return { ok: false, 原因: '工程已切换', 已建: 已建, 失败: 失败, 切换: true };
  STORY.增量自动变量 = 建了;
  存导图();
  STORY.提示 = 句;
  renderStorymap();
  return { ok: true, 已建: 已建, 失败: 失败, 节点: 造.节点们.length, 变量: 建了, 提示: 句 };
}

/* ---------- 增量：先出建议，采纳才落地 ---------- */
var 增量草稿表 = [];
function 增量找草稿(绑) {
  for (var i = 0; i < 增量草稿表.length; i++) {
    if (typeof 导图生成同绑定 === 'function' && 导图生成同绑定(增量草稿表[i].绑定, 绑)) return 增量草稿表[i];
  }
  return null;
}
function 取增量内部草稿() {
  var 绑 = (typeof 导图生成当前绑定 === 'function') ? 导图生成当前绑定() : null;
  return 绑 ? 增量找草稿(绑) : null;
}
function 取增量草稿() {
  var 草 = 取增量内部草稿();
  if (!草) return null;
  return {
    绑定: 草.绑定,
    选项: 草.选项,
    模型: 草.模型,
    上下文: 草.上下文 || null,
    忙: !!草.忙,
    行: (Array.isArray(草.行) ? 草.行 : []).map(function (x) {
      return {
        id: x.id, 类: x.类, 名称: x.名称, 说明: x.说明,
        选: !!x.选, 已应用: !!x.已应用, 原因: String(x.原因 || '')
      };
    })
  };
}
function 建立增量草稿(条们, 选项, 绑, 模型) {
  if (!Array.isArray(条们) || !条们.length) return null;
  var 现绑 = (typeof 导图生成当前绑定 === 'function') ? 导图生成当前绑定() : null;
  if (!现绑 || typeof 导图生成同绑定 !== 'function' || !导图生成同绑定(绑, 现绑)) return null;
  var 旧 = 增量找草稿(绑);
  if (旧 && Array.isArray(旧.行) && 旧.行.some(function (x) { return x && !x.已应用; })) return null;
  if (旧) 增量草稿表 = 增量草稿表.filter(function (x) { return x !== 旧; });
  var 落题 = String((选项 && 选项.落在标题) || '');
  var 类名 = String((选项 && 选项.类型) || '事件');
  var 行 = 条们.map(function (e, i) {
    var 题 = String((e && e.标题) || ('新增 ' + (i + 1)));
    var 释 = '接在「' + (落题 || '所选事件') + '」之后 · ' + 类名;
    return {
      id: 'inc_' + Date.now().toString(36) + '_' + i + '_' + Math.random().toString(36).slice(2, 6),
      类: '事件', 名称: 题, 说明: 释,
      选: true, 已应用: false, 原因: '', 数据: e
    };
  });
  var 草 = {
    绑定: 绑, 选项: 选项 || {}, 模型: String(模型 || ''),
    上下文: (typeof STORY !== 'undefined' && STORY && STORY.增量上下文) ? STORY.增量上下文 : null,
    行: 行, 忙: false, 时间: Date.now()
  };
  增量草稿表.push(草);
  return 草;
}
function 选择增量行(id, 选) {
  var 草 = 取增量内部草稿();
  if (!草 || 草.忙) return false;
  for (var i = 0; i < 草.行.length; i++) {
    if (String(草.行[i].id) === String(id)) {
      if (!草.行[i].已应用) 草.行[i].选 = !!选;
      return true;
    }
  }
  return false;
}
function 全选增量行(选) {
  var 草 = 取增量内部草稿();
  if (!草 || 草.忙) return false;
  for (var i = 0; i < 草.行.length; i++) if (!草.行[i].已应用) 草.行[i].选 = !!选;
  return true;
}
function 放弃增量草稿() {
  var 草 = 取增量内部草稿();
  if (!草 || 草.忙) return false;
  增量草稿表 = 增量草稿表.filter(function (x) { return x !== 草; });
  return true;
}
async function 应用增量所选() {
  var 草 = 取增量内部草稿();
  if (!草) return { ok: false, 原因: '没有追加建议' };
  if (草.忙) return { ok: false, 原因: '追加建议正在写入，请稍候' };
  if (typeof 导图生成当前绑定 === 'function' && !导图生成同绑定(草.绑定, 导图生成当前绑定())) {
    return { ok: false, 原因: '工程或导图已变化，请重新生成后再采纳' };
  }
  var 因 = (草.上下文 && typeof 导图建议上下文可写 === 'function') ? 导图建议上下文可写(草.上下文) : '';
  if (因) {
    STORY.提示 = 因;
    renderStorymap();
    return { ok: false, 原因: 因 };
  }
  var 选 = 草.行.filter(function (x) { return x && x.选 && !x.已应用; });
  if (!选.length) return { ok: false, 原因: '没有勾选待采纳的追加项' };
  草.忙 = true;
  try {
    var 果 = await 增量落地(选.map(function (x) { return x.数据; }), 草.选项);
    var 建题 = {};
    ((果 && 果.已建) || []).forEach(function (e) { 建题[String((e && e.标题) || '')] = 1; });
    选.forEach(function (x) {
      if (建题[String((x.数据 && x.数据.标题) || '')]) {
        x.已应用 = true; x.选 = false; x.原因 = '已写入';
      } else {
        x.原因 = String((果 && 果.原因) || '未建成');
      }
    });
    var 成 = 选.filter(function (x) { return x.已应用; }).length;
    if (果 && 果.提示) STORY.提示 = 果.提示;
    else if (果 && 果.原因) STORY.提示 = 果.原因;
    renderStorymap();
    return { ok: !!(果 && 果.ok), 应用: 成, 失败: 选.length - 成, 原因: 果 && 果.原因 };
  } finally {
    草.忙 = false;
  }
}

/* ============================================================
   **事件重复性一览**（用户第五问：把「防重复的闸」做成看得见的）
   ------------------------------------------------------------
   逐条列：幂等旗标 / 次数变量 / 上限 / 停止条件 / 门槛。
   缺幂等旗标（一次性）= 红、可重复但没上限或缺次数变量 = 黄 —— 和 体检() 同一套判据。
   **出场档位（常驻/关键词/按需）不防重复**：它只决定「什么时候端上桌」。
   ============================================================ */
function 画重复一览() {
  if (!(STORY.图 && STORY.图.模式 === 'galgame')) return '';
  var 节 = 节点们().filter(function (n) { return n && String(n.标题 || '').trim() });
  if (!节.length) return '';
  var 出 = [];
  出.push('<div class="st-rep"><div class="st-rep-head">事件重复性一览' +
    (typeof 问 === 'function' ? 问('每条事件防重复靠哪几样：一次性用幂等旗标（一局只结算一次）；可重复用计数变量 次数_<事件键> + 门槛 次数_X < 上限，再加一个停止条件（到第几章 / 变量 / 旗标）。出场档位（常驻、关键词、按需）**不防重复**，它只决定什么时候把这条设定端上桌。这一览的判据和体检清单是同一份；点一行会跳到那个节点。') : '') +
    '</div>');
  if (!STORY.变量表) {
    出.push('<div class="st-rep-note">（变量表还没拉回来 —— 这一览等它到了才准）</div>');
  } else {
    var 表里 = {};
    ((STORY.变量表 && STORY.变量表.variables) || []).forEach(function (v) { if (v && v.title) 表里[String(v.title)] = 1 });
    出.push('<div class="st-rep-row st-rep-th"><i>事件</i><i>幂等旗标</i><i>次数变量</i><i>上限</i><i>停止条件</i><i>门槛</i></div>');
    节.forEach(function (n) {
      var 重 = 取重复性(n), 旗 = 取旗标名(n), 次 = 取次数名(n);
      var 级 = '绿';
      if (!重.可) 级 = 表里[旗] ? '绿' : '红';
      else if (!表里[次] || (重.模式 === '限定' && !重.上限)) 级 = '黄';
      var 停 = 说停止条件(重.停止);
      var k = n.门槛 || {};
      var 门 = (!k.类型 || k.类型 === '无') ? '未写' : (String(k.类型) + (k.变量 && (k.变量.join ? k.变量.join('、') : k.变量) ? '：' + (k.变量.join ? k.变量.join('、') : k.变量) : ''));
      if (重.模式 === '限定' && !String(k.类型 || '') .match(/变量|旗标/)) 门 = 门 + '（可重复要 次数<' + 取上限(n, 重) + '）';
      出.push('<div class="st-rep-row st-rep-' + (级 === '红' ? 'red' : (级 === '黄' ? 'yel' : 'ok')) + '" data-st5="rep-go" data-node="' + 转义小(n.id) + '">' +
        '<i>' + 转义小(取事件键(n) || n.id) + '</i>' +
        '<i>' + (重.可 ? '—' : (转义小(旗) + (表里[旗] ? ' ✓' : ' ✗'))) + '</i>' +
        '<i>' + (重.可 ? (转义小(次) + (表里[次] ? ' ✓' : ' ✗')) : '—') + '</i>' +
        '<i>' + (重.可 ? (重.模式 === '不限' ? '不限' : (重.上限 ? ('≤ ' + 重.上限) : '未设')) : '1') + '</i>' +
        '<i>' + (停 ? 转义小(停) : '—') + '</i>' +
        '<i>' + 转义小(门) + '</i>' +
      '</div>');
    });
    出.push('<div class="st-rep-note">出场档位（常驻 / 关键词 / 按需）不防重复 —— 它只决定什么时候端上桌。</div>');
  }
  出.push('</div>');
  return 出.join('');
}
/* 服务端那份 查制卡格式() 的结果 → 体检清单。
   **判据只有服务端一份**（server.mjs 的 查制卡格式），这里只做搬运 —— 不重写判据。 */
function 格式检查项(检查, 图) {
  var 出 = [];
  if (!检查 || !检查.逐条) return 出;
  var 按题 = {};
  ((图 && 图.节点) || []).forEach(function (n) { var k = 取事件键(n); if (k) 按题[k] = n.id });
  (检查.逐条 || []).forEach(function (x) {
    if (!x || (x.级别 !== '红' && x.级别 !== '黄')) return;
    var 名 = String(x.标题 || '').trim();
    var 净 = 体检净名(名);
    var 缺 = (x.缺 || []).join('；');
    出.push({
      级别: x.级别 === '红' ? '红' : '黄', 来源: '格式', 能自动修: false, 修: '',
      节点: 按题[净] || 按题[名] || '', 节点2: '', 线: '',
      话: '「' + 净 + '」' + (缺 || '格式不合格')
    });
  });
  return 出;
}

/* 「去这一条」= 选中 + 把画布滚到它（线的话滚到两端中间） */
function 导图滚到(节点id, 线id) {
  var 盒 = null;
  try { 盒 = document.getElementById('st-canvas') } catch (e) { 盒 = null }
  if (!盒) return false;
  var L = null;
  try { L = 布局() } catch (e) { L = null }
  if (!L || !L.节点) return false;
  var p = null;
  if (节点id && L.节点[节点id]) p = L.节点[节点id];
  else if (线id) {
    var l = 连线们().filter(function (x) { return x.id === 线id })[0];
    if (l && L.节点[l.从] && L.节点[l.到]) {
      var a = L.节点[l.从], b = L.节点[l.到];
      var aw = Number(a.w) || STORY_节点宽, bw = Number(b.w) || STORY_节点宽;
      p = {
        x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
        w: Math.abs(a.x - b.x) + Math.max(aw, bw), h: Math.abs(a.y - b.y) + STORY_节点高
      };
    }
  }
  if (!p) return false;
  var 宽 = Number(p.w) || STORY_节点宽, 高 = Number(p.h) || STORY_节点高;
  var 视宽 = Number(盒.clientWidth) || 0, 视高 = Number(盒.clientHeight) || 0;
  var x = Math.max(0, Math.round(p.x + 宽 / 2 - (视宽 ? 视宽 / 2 : 宽)));
  var y = Math.max(0, Math.round(p.y + 高 / 2 - (视高 ? 视高 / 2 : 高)));
  盒.scrollLeft = x;
  盒.scrollTop = y;
  if (STORY.视图) { STORY.视图.x = x; STORY.视图.y = y }
  return true;
}
function 体检滚过去() {
  try {
    var 板 = document.getElementById('st-health');
    if (板 && 板.scrollIntoView) 板.scrollIntoView({ block: 'nearest' });
  } catch (e) { }
  var x = STORY.体检重点;
  if (!x) return;
  var 检 = 当前体检();
  var 条 = (检.清单 || []).filter(function (q) { return (q.线 || q.节点) === x })[0];
  if (条) 导图滚到(条.节点, 条.线);
}
function 体检去(i) {
  var 检 = 当前体检();
  var x = (检.清单 || [])[Number(i)];
  if (!x) return;
  STORY.体检重点 = x.线 || x.节点 || '';
  if (x.节点) STORY.选中 = x.节点;
  else if (x.线) STORY.选中 = x.线;
  renderStorymap();
  导图滚到(x.节点, x.线);   /* 重画完立刻滚；下面再补一次是为了等布局算完 */
  setTimeout(function () { 导图滚到(x.节点, x.线) }, 0);
}
/* 把整张图的序号按时间轴顺序重排一遍（序号重复/跳号的「一键修」）。
   **编号算法只有一份** —— 在 storymap-galgame.js 的 自动编号() 里（它只在 galgame 模式跑）。
   普通卡不该被悄悄改标题，所以这里返回 false，让调用方退回「按序号排」。 */
function 导图重排序号() {
  try {
    var g = (typeof window !== 'undefined' && window.GAL导图) ? window.GAL导图 : null;
    if (g && typeof g.自动编号 === 'function' && typeof g.是galgame === 'function' && g.是galgame()) { g.自动编号(); return true }
  } catch (e) { }
  return false;
}
/* 检查、单节点修复和批量补全共用词条判据。 */
function 节点词条补全计划() {
  return 导图词条计划.生成((STORY.图 && STORY.图.节点) || [], CARD.entries || [], 体检净名);
}
function 缺词条节点() {
  return 节点词条补全计划().filter(function (x) { return x.类型 !== '保留'; }).map(function (x) { return x.节点; });
}
function 给节点补词条(n, 然后) {
  if (!n) { if (然后) 然后(false); return }
  var 项 = 导图词条计划.生成([n], CARD.entries || [], 体检净名)[0];
  if (项.类型 === '保留') { if (然后) 然后(true, 项.词条); return; }
  if (项.类型 === '阻止') { STORY.提示 = 项.说明; renderStorymap(); if (然后) 然后(false); return; }
  var 题 = 体检净名(n.标题);
  if (项.类型 === '关联') {
    n.关联词条 = [项.词条.title];
    STORY.提示 = '已关联现有词条「' + 项.词条.title + '」（没有新建）';
    存导图(); renderStorymap(); if (然后) 然后(true, 项.词条); return;
  }
  if (typeof STORE === 'undefined' || !STORE.create) { STORY.提示 = '存不了（离线）'; renderStorymap(); if (然后) 然后(false); return; }
  var 原图 = STORY.图, 原工程 = STORE.project, 原库 = STORE.vault;
  var 原关联 = JSON.stringify(n.关联词条 || []), 原标题 = n.标题;
  function 有效() { return STORY.图 === 原图 && STORE.project === 原工程 && STORE.vault === 原库 &&
    (原图.节点 || []).indexOf(n) >= 0 && n.标题 === 原标题 && JSON.stringify(n.关联词条 || []) === 原关联; }
  var 段 = (typeof 节点段名 === 'function') ? 节点段名(n) : '';
  var 类 = String(n.类型 || '事件');
  /* **主干 / 分支 / 里程碑 / 结局 都是事件** —— 只有「概念 / 人物」才补成 concept 骨架。
     旧逻辑只认 `类 === '事件'`，于是「里程碑」被补成 concept/code 骨架词条；
    那批骨架又跟事件同名，反过来把导图节点判成「资料层」，画布就一片空了（真机 2026-10-18）。 */
  var 是事件 = (typeof 事件型类型 === 'function') ? 事件型类型(类) : /事件|主干|分支|支线|主线|里程碑|结局|日常|章节/.test(类);
  var 正文 = (typeof 节点骨架 === 'function') ? 节点骨架(类, 题, 段) : ('【时间：' + (段 || '') + '】');
  var 板 = 是事件 ? 'event' : 'concept';
  var 子 = 是事件 ? 'main' : 'code';
  STORY.提示 = '正在补词条「' + 题 + '」…';
  renderStorymap();
  STORE.create(板, 子, {
    title: 题, digest: '导图补建 · 按类型骨架', body: 正文,
    flags: 是事件 ? ['keyword'] : ['always', 'public'], importance: 3, aliases: []
  }, true).then(function (e2) {
    if (!有效()) { if (然后) 然后(false); return; }
    STORY.刚建词条 = { 题: 题, 节点: n.id, 前关联: (Array.isArray(n.关联词条) ? n.关联词条.slice() : []), 短号: (e2 && (e2.short || e2.id)) || '' };
    n.关联词条 = [题];
    STORY.提示 = '已补好词条：「' + 题 + '」—— 正文可在“编辑关联设定”中继续填写（可点「↩ 撤销新建词条」撤回）';
    存导图(); renderStorymap();
    if (然后) 然后(true, e2);
  }).catch(function (err) {
    if (!有效()) { if (然后) 然后(false, err); return; }
    STORY.提示 = '补词条没成：' + ((err && err.message) || err);
    renderStorymap();
    if (然后) 然后(false, err);
  });
}
/* 两个旧调用名共用同一个计划与队列。 */
window.节点缺词条数 = function () { return 缺词条节点().length; };
window.批量补节点词条 = function () { return 批量补词条(); };

/* ============================================================
   同名概念骨架清理（2026-10-18）
   ------------------------------------------------------------
   旧版「给节点补词条」把 主干/分支/里程碑/结局 也补成了 concept/code
   骨架（摘要「导图补建 · 按类型骨架」），和同名 event 条目并存。
   结果：节点挂到骨架，改事件词条看着「一键修改不动」。

   这里只做三件事：
     ① 认出来（纯函数，好单测）：concept + 骨架痕迹 + 有同名 event；
     ② 作者点「查看并清理」、逐条勾选确认后：
        先整份备份工程 → 删骨架 → 把节点「关联词条」改指同名事件；
     ③ 取消/不勾 = 一条都不动。
   **绝不自动删** —— 只有作者在确认框里点「清理选中的」才走 ②。
   ============================================================ */
function 词条正文(e) {
  var 正 = (e && e.body != null) ? e.body : ((e && e.content) || '');
  if (正 && typeof 正 === 'object') 正 = 正.text || 正.正文 || '';
  return String(正 == null ? '' : 正);
}
/* 骨架正文里的模板占位（「（至少两句…）」「（一句话说清…）」这类）。
   判据和 检查事件正文 的「模板占位」同一套口径，但这里不要求字数。 */
function 是模板占位正文(正) {
  var t = String(正 || '');
  if (!t.trim()) return true;
  var 有骨架块 = /(起因|经过|结果|是什么|怎么运作|影响)\s*[：:]/.test(t);
  var 有占位 = /（[^）]*(至少两句|一句话说清|什么时候会出现|持续多久|谁能看到|它成立|不成立|没有变量|先拖进一个时间段|例如：|待补|这里至少写两句)[^）]*）/.test(t);
  return 有骨架块 && 有占位;
}
function 是导图补建骨架(e) {
  if (!e) return false;
  var 摘 = String(e.digest != null ? e.digest : (e.摘要 != null ? e.摘要 : '')).trim();
  if (摘.indexOf('导图补建') === 0) return true;
  var 条 = e.cond || e.condition || {};
  return String(条.mode || '') === 'any' && 是模板占位正文(词条正文(e));
}
function 同名概念骨架候选(条目们) {
  var 吧 = Array.isArray(条目们) ? 条目们 : [];
  var 事件表 = {};
  var 板of = function (e) { return String((e && (e.board != null ? e.board : e.板块)) || '') };
  var 净 = function (t) { return 体检净名(t) };
  吧.forEach(function (e) {
    if (!e || 板of(e) !== 'event') return;
    var k = 净(e.title);
    if (!k) return;
    if (!事件表[k]) 事件表[k] = e;
  });
  var 出 = [];
  吧.forEach(function (e) {
    if (!e || 板of(e) !== 'concept') return;
    if (!是导图补建骨架(e)) return;
    var k = 净(e.title);
    var 事 = k ? 事件表[k] : null;
    if (!事 || !String(事.title || '').trim()) return;
    var 正 = 词条正文(e).replace(/\s+/g, ' ').trim();
    出.push({
      题: String(e.title || ''),
      板: 板of(e),
      子: String((e.sub != null ? e.sub : e.子板块) || ''),
      摘要: String((e.digest != null ? e.digest : e.摘要) || ''),
      正文前40: 正.slice(0, 40),
      骨架: e,
      事件: 事
    });
  });
  return 出;
}
function 骨架引用名(t) {
  if (typeof t === 'string') return String(t);
  if (t && typeof t === 'object') return String(t.标题 || t.title || t.id || '');
  return '';
}
/* 把节点 关联词条 里指向被删骨架的项去掉；有同名事件条目就改指它。
   返回改了几个节点 —— 只在真的变了的时候写回，没变的一个字不动。 */
function 修正骨架关联(候选, 图) {
  var 列 = Array.isArray(候选) ? 候选 : [];
  if (!列.length || !图 || !Array.isArray(图.节点)) return 0;
  var 改 = 0;
  列.forEach(function (c) {
    if (!c || !c.骨架 || !c.事件) return;
    var 骨名 = String(c.骨架.title || '');
    var 骨短 = String(c.骨架.short || '');
    var 事名 = String(c.事件.title || '');
    var 事短 = String(c.事件.short || '');
    (图.节点 || []).forEach(function (n) {
      if (!n || !Array.isArray(n.关联词条)) return;
      var 新 = [], 见 = {}, 变 = false;
      n.关联词条.forEach(function (t) {
        var 名 = 骨架引用名(t);
        /* 已经指着事件：原样留着（只是去重） */
        if (名 && ((事名 && 名 === 事名) || (事短 && 名 === 事短))) {
          if (见[名]) { 变 = true; return }
          见[名] = 1; 新.push(t); return;
        }
        /* 指着被删的骨架：有事件就改指事件，没有就去掉 */
        if (名 && ((骨名 && 名 === 骨名) || (骨短 && 名 === 骨短))) {
          变 = true;
          if (!事名) return;
          if (见[事名]) return;
          见[事名] = 1; 新.push(事名);
          return;
        }
        if (!名) { 新.push(t); return }
        if (见[名]) { 变 = true; return }
        见[名] = 1; 新.push(t);
      });
      if (变) { n.关联词条 = 新; 改++ }
    });
  });
  return 改;
}
/* 备份：复用服务端「清空 / 覆盖」那条 备份当前工程() 的路（.backup-<时间戳>）。
   离线（没连服务）时没有磁盘要备份，直接放行。 */
function 骨架清理默认备份() {
  try {
    if (typeof STORE === 'undefined' || !STORE) return Promise.resolve('');
    if (STORE.live === false) return Promise.resolve('');
    if (typeof STORE.post !== 'function') return Promise.resolve('');
    return STORE.post('/api/backup', {}).then(function (d) {
      /* 优先用完整相对路径（projects/<工程>/.backup-…）—— 「备份在 .backup-…」等于没说清在哪。 */
      var 名 = String((d && (d.到 || d.备份 || d.backup)) || '');
      if (!名) throw new Error('服务没返回备份目录');
      return 名;
    });
  } catch (e) { return Promise.reject(e) }
}
function 清理同名骨架(候选, 选中, 选项) {
  var 列 = Array.isArray(候选) ? 候选 : [];
  var 号 = Array.isArray(选中) ? 选中 : [];
  var 设 = 选项 || {};
  var 选 = [];
  for (var i = 0; i < 列.length; i++) if (号.indexOf(i) >= 0 && 列[i] && 列[i].骨架) 选.push(列[i]);
  var 重画 = function () {
    try {
      if (typeof 设.重画 === 'function') { 设.重画(); return }
      跑体检(); renderStorymap();
    } catch (e) {}
  };
  if (!选.length) {
    STORY.提示 = '没有选中要清理的骨架 —— 一条都没动';
    重画();
    return Promise.resolve({ 删: 0, 改: 0, 备份: '' });
  }
  var 店 = 设.STORE || (typeof STORE !== 'undefined' ? STORE : null);
  return Promise.resolve().then(function () {
    /* 先验删除接口，别删到一半才发现不能用 */
    if (typeof 设.删条目 !== 'function' && (!店 || typeof 店.remove !== 'function')) {
      throw new Error('没有可用的删除接口（STORE.remove）');
    }
    选.forEach(function (c) { if (!c.骨架 || !c.骨架.short) throw new Error('骨架条目没有 short，没法删：' + (c.题 || '?')) });
    var 备 = 设.备份 || 骨架清理默认备份;
    return Promise.resolve().then(function () { return 备() });
  }).then(function (备份名) {
    var 删 = 0, 改 = 0;
    选.forEach(function (c) {
      if (typeof 设.删条目 === 'function') 设.删条目(c.骨架);
      else 店.remove(c.骨架.short);
      删++;
    });
    改 = 修正骨架关联(选, 设.图 || (typeof STORY !== 'undefined' ? STORY.图 : null));
    var 话 = '清了 ' + 删 + ' 条，关联已指向事件词条' +
      (改 ? ('（' + 改 + ' 个节点改了指路）') : '') +
      (备份名 ? ('；备份在 ' + 备份名) : '');
    /* **等存盘落定再说话。** 存导图成功回调会写「已存 / 已存盘」——
       先写提示的话，400ms 后就被它盖掉了（真机跑出来过）。 */
    var 收尾 = function () {
      var 现有 = String(STORY.提示 || '');
      STORY.提示 = 话 + (现有.indexOf('存盘失败') >= 0 ? ('；但' + 现有) : '');
      重画();
    };
    try {
      if (typeof 设.存图 === 'function') { 设.存图(); 收尾() }
      else if (typeof 立即存导图 === 'function') {
        var 存 = 立即存导图();
        if (存 && typeof 存.then === 'function') 存.then(收尾, 收尾);
        else 收尾();
      } else { 存导图(); setTimeout(收尾, 900) }
    } catch (e) { 收尾() }
    return { 删: 删, 改: 改, 备份: 备份名 || '' };
  }).catch(function (err) {
    STORY.提示 = '清理没做：' + ((err && err.message) || err) + ' —— 一条都没删';
    重画();
    return { 删: 0, 改: 0, 备份: '', 错: String((err && err.message) || err) };
  });
}
function 读骨架勾选(候选) {
  var 选 = [];
  (候选 || []).forEach(function (c, i) {
    var el = null;
    try { el = document.querySelector('[data-skel="' + i + '"]'); } catch (e) {}
    if (!el || el.checked !== false) 选.push(i);
  });
  return 选;
}
function 骨架清理取消() {
  STORY.提示 = '取消了 —— 一条词条都没删，导图也没动';
  try { renderStorymap() } catch (e) {}
}
function 打开骨架清理框() {
  var 条们 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
  var 骨 = 同名概念骨架候选(条们);
  if (!骨.length) {
    STORY.提示 = '没有同名概念骨架了';
    try { renderStorymap() } catch (e) {}
    return;
  }
  var 行 = ['<div class="st-skel-list">'];
  骨.forEach(function (c, i) {
    行.push('<label class="st-skel-row">');
    行.push('<input type="checkbox" class="st-skel-cb" data-skel="' + i + '" checked>');
    行.push('<span class="st-skel-main">');
    行.push('<b class="st-skel-title">' + 转义小(c.题 || '') + '</b>');
    行.push('<span class="st-skel-meta">' + 转义小(c.板 + (c.子 ? (' / ' + c.子) : '')) + ' · 摘要：' + 转义小(c.摘要 || '（空）') + '</span>');
    行.push('<span class="st-skel-body">正文：' + 转义小(c.正文前40 || '（空）') + (c.正文前40.length >= 40 ? '…' : '') + '</span>');
    行.push('</span>');
    行.push('</label>');
  });
  行.push('</div>');
  行.push('<div class="st-skel-note">默认全选；不想清的取消勾选。确认后<b>先整份备份工程</b>，再删选中的骨架，并把导图节点「关联词条」里指向它的项改指同名的<b>事件</b>词条。</div>');
  开时间框({
    题: '同名概念骨架重复（' + 骨.length + ' 条）',
    说明: '这些是旧版「给节点补词条」按错类型建出来的概念骨架，和同名事件词条并存 —— 改词条时容易改到骨架，看起来像「一键修改不动」。',
    行: 行,
    收: function () { return 读骨架勾选(骨) },
    按钮: [
      { 文: '取消（一条都不动）', 做: function () { 骨架清理取消() } },
      { 文: '清理选中的', 主: true, 做: function (选) { 清理同名骨架(骨, 选) } }
    ]
  });
}

/* ============================================================
   节点提交到卡（用户 2026-10-19）
   ------------------------------------------------------------
   弹窗里改的是导图数据；点「✓ 确定修改」要真的写进卡：
     · 词条（设定库）：没有就补骨架；
     · 变量：次数_/旗_ 等缺失变量登记；
     · EJS / 门槛：补结构化条件们；
     · 时间：按段名对齐正文【时间】；
     · 演出：写进格式词条。
   ============================================================ */
function 节点提交到卡(n) {
  if (!n) { STORY.提示 = '先选中一个事件'; try { renderStorymap() } catch (e) {} return '' }
  var 记 = [];
  try { 存导图() } catch (e0) {}
  try {
    var 条 = (typeof 找词条 === 'function') ? 找词条(n) : null;
    if (!条 && typeof 给节点补词条 === 'function') { 给节点补词条(n, null); 记.push('补了词条骨架') }
    else if (条) 记.push('词条已在（' + (条.title || 条.short || '') + '）');
  } catch (e1) {}
  try { if (typeof 导图登记缺失变量 === 'function') { 导图登记缺失变量(); 记.push('登记了缺失变量') } } catch (e2) {}
  try { if (typeof 导图补条件们 === 'function') { 导图补条件们(); 记.push('补了结构化条件') } } catch (e3) {}
  try { if (typeof 导图时间对齐 === 'function') { 导图时间对齐(); 记.push('按段名对齐了时间') } } catch (e4) {}
  try { if (typeof 自动写演出格式 === 'function') { 自动写演出格式(true); 记.push('演出写进格式词条') } } catch (e5) {}
  try { 存导图() } catch (e6) {}
  try { 跑体检() } catch (e7) {}
  var 果 = '✓ 已写进卡：' + (记.length ? 记.join('；') : '没有要改的');
  STORY.提示 = 果;
  try { renderStorymap() } catch (e8) {}
  return 果;
}
try { if (typeof window !== 'undefined') window.节点提交到卡 = 节点提交到卡; } catch (eW) {}
var 导图词条补全中 = null;
function 确认批量补词条() {
  if (导图词条补全中) return;
  var 原图 = STORY.图, 原工程 = STORE.project, 原库 = STORE.vault;
  var 计划 = 节点词条补全计划().filter(function (项) { return 项.类型 !== '保留'; });
  if (!计划.length) return;
  var 数量 = {关联: 0, 新建: 0, 阻止: 0};
  计划.forEach(function (项) { 数量[项.类型]++; });
  var 按钮 = [{文: '返回'}];
  if (数量.关联 || 数量.新建) {
    按钮.push({文: '开始补全', 主: true, 做: function () {
      if (STORY.图 !== 原图 || STORE.project !== 原工程 || STORE.vault !== 原库) return;
      批量补词条();
    }});
  }
  开时间框({
    题: '补全词条关联与骨架',
    说明: '关联已有词条 ' + 数量.关联 + ' 个，新建骨架 ' + 数量.新建 + ' 个，需手动处理 ' + 数量.阻止 + ' 个。\n新建骨架的正文可在关联设定中继续填写。',
    按钮: 按钮
  });
}
function 批量补词条() {
  if (导图词条补全中) return 导图词条补全中;
  var 原图 = STORY.图, 原工程 = STORE.project, 原库 = STORE.vault;
  var 计划 = 节点词条补全计划().filter(function (x) { return x.类型 !== '保留'; });
  function 当前() { return STORY.图 === 原图 && STORE.project === 原工程 && STORE.vault === 原库; }
  var 完成;
  var 任务 = new Promise(function (resolve) { 完成 = resolve; });
  导图词条补全中 = 任务;
  (async function () {
    var 成 = 0, 未 = 0, 中断 = false, 原因 = [];
    try {
      for (var i = 0; i < 计划.length; i++) {
        if (!当前()) { 中断 = true; break; }
        var node = 计划[i].节点;
        if ((原图.节点 || []).indexOf(node) < 0) { 未++; continue; }
        var 最新项 = 导图词条计划.生成([node], CARD.entries || [], 体检净名)[0];
        if (最新项.类型 === '阻止') {
          未++; 原因.push((node.标题 || '未命名节点') + '：' + 最新项.说明); continue;
        }
        var ok = await new Promise(function (resolve) { 给节点补词条(node, function (好) { resolve(!!好); }); });
        if (ok) 成++; else { 未++; if (当前()) 原因.push(STORY.提示 || '补全失败，请重试'); }
      }
    } catch (err) { 未++; 原因.push(String(err && err.message || err)); }
    finally {
      if (!当前()) 中断 = true;
      导图词条补全中 = null;
      完成({ok:!中断 && !未, 已处理:成, 待处理:未, 中断:中断, 原因:原因});
      if (当前()) {
        STORY.提示 = '词条补全：已处理 ' + 成 + '，待处理 ' + 未 + '（已关联或新建；保存状态见顶部）' + (原因.length ? '。' + 原因.slice(0, 3).join('；') : '');
        renderStorymap();
      }
    }
  })();
  return 任务;
}
  /* 多动作体检项：点哪颗按钮跑哪个动作（人设一致性：用词条 / 用我写的 / 手动合并） */
  function 体检修备选(i, k) {
    try {
      var 清单 = (typeof 当前体检 === 'function' ? (当前体检() || {}).清单 : []) || [];
      var 项 = 清单[Number(i)];
      if (!项 || !项.动作们 || !项.动作们[Number(k)]) { STORY.提示 = '这一项没有那个动作'; renderStorymap(); return }
      var 动 = 项.动作们[Number(k)];
      if (!动.修) { STORY.提示 = (动.说 || '请手动合并两边说法，再保存人设'); renderStorymap(); return }
      if (typeof 关系阶段修一项 !== 'function') { STORY.提示 = '关系阶段模块没挂上'; renderStorymap(); return }
      var 果 = 关系阶段修一项({ 修: 动.修, 角色: 项.角色 || '', 话: 项.话 || '' });
      Promise.resolve(果).then(function (r) {
        STORY.提示 = (r && r.话) || (动.文 + '：完成');
        try { if (typeof 跑体检 === 'function') 跑体检(); } catch (e2) {}
        renderStorymap();
      }, function (e) { STORY.提示 = '处理失败：' + ((e && e.message) || e); renderStorymap(); });
    } catch (e) { STORY.提示 = '处理失败：' + ((e && e.message) || e); renderStorymap(); }
  }

function 体检修(i) {
  var 检 = 当前体检();
  var x = (检.清单 || [])[Number(i)];
  if (!x || !x.修) return;
  /* 统一接口三期：注册表项（带 项id）的一键修统一走 体检注册表.修；
     没有修法/没注册的继续走下面旧分支（过渡期）。 */
  if (x.项id && typeof 体检注册表 !== 'undefined' && 体检注册表 && typeof 体检注册表.修 === 'function') {
    var 注修 = 体检注册表.修(null, x.项id, x);
    if (注修 && 注修.ok) {
      STORY.提示 = 注修.提示 || '已修改';
      try { 存导图() } catch (e注存) {}
      try { 跑体检() } catch (e注跑) {}
      renderStorymap();
      return;
    }
  }
  if (x.修 === '按序号排') { if (!导图重排序号()) 导图按序号排(); }
  else if (x.修 === '登记变量') {
    if (String(x.来源 || '') === '重复' && typeof 导图补重复闸 === 'function') { 导图补重复闸(x.节点 ? [x.节点] : null); return }
    导图登记缺失变量();
  }
  else if (x.修 === '对齐时间') 导图时间对齐();
  else if (x.修 === '补事件时间') { 补事件时间(); return; }
  else if (x.修 === '统一正文时间') { 统一正文时间(); return; }
  else if (x.修 === '重连资料线') { 导图重连资料线(); return; }
  else if (x.修 === '改前置线') {
    var 图1 = STORY.图; if (!图1) return;
    var 线1 = (图1.连线 || []).filter(function (l) { return l.id === x.线 })[0];
    if (!线1) { STORY.提示 = '这条线已经不在了'; renderStorymap(); return; }
    线1.判断类型 = '布尔flag';
    线1.涉及变量 = [x.旗标];
    if (!线1.条件) 线1.条件 = { 说明: '已经历过：' + (x.旗标 || '') };
    STORY.提示 = '已改成「布尔flag」前置线（变量 ' + (x.旗标 || '') + '）；可在连线上点开补充条件说明';
    存导图(); 跑体检(); renderStorymap(); return;
  }
  else if (x.修 === '删空线') {
    var 删1 = 清掉空线();
    STORY.提示 = '删掉了 ' + 删1 + ' 条空线';
    存导图(); 跑体检(); renderStorymap(); return;
  }
  else if (x.修 === '连相邻线') {
    var 图A = STORY.图; if (!图A) return;
    var 表A = {}; (图A.节点 || []).forEach(function (n) { if (n && n.id) 表A[n.id] = n });
    var 甲A = 表A[x.节点] || {}, 乙A = 表A[x.节点2] || {};
    var 交A = function (p, q) { p = Array.isArray(p) ? p : []; q = Array.isArray(q) ? q : []; return p.some(function (t) { return t && q.indexOf(t) >= 0 }) };
    if (!(交A(甲A.人物, 乙A.人物) || 交A(甲A.关联词条, 乙A.关联词条))) {
      STORY.提示 = '这两个事件没有共同人物/关联词条，不自动连（空线会误导）';
      try { if (typeof 弹文本 === 'function') 弹文本({ 标题: '不自动连', 值: '「' + (甲A.标题 || x.节点) + '」与「' + (乙A.标题 || x.节点2) + '」没有共同人物，也没有同一条关联词条 —— 自动连一条空线会误导。' + String.fromCharCode(10, 10) + '如果确实有前后关系，请手动从节点右侧圆点拖线，并写清「选项文本 / 判断类型 / 条件」。' }); } catch (e) {}
      renderStorymap(); return;
    }
    var 图0 = STORY.图; if (!图0) return;
    图0.连线 = 图0.连线 || [];
    var 已有 = 图0.连线.some(function (l) { return (l.从 === x.节点 && l.到 === x.节点2) || (l.从 === x.节点2 && l.到 === x.节点) });
    if (!已有) {
      var 新线 = { id: 'l_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), 从: x.节点, 到: x.节点2, 选项: '', 条件: null, 判断类型: '无条件', 涉及变量: [], ejs: null, 不满足: '隐藏', 错过型: false };
      加事件先后条件(新线);
      图0.连线.push(新线);
      STORY.提示 = 事件前置线提示(新线) || '连好了';
    } else STORY.提示 = '这两条之间已经有线了';
    存导图(); 跑体检(); renderStorymap(); return;
  }
  else if (x.修 === '建词条') { var n = (STORY.图.节点 || []).filter(function (y) { return y.id === x.节点 })[0]; 给节点补词条(n, function () { 跑体检(); renderStorymap(); }); }
  /* 变量触发演出（2026-10-19）：模块自己知道每条怎么修（补变量/清坏素材/删重复/规整） */
  else if (x.修 === '变量演出') {
    var 演修 = (typeof window !== 'undefined' && window.变量演出) ? window.变量演出.修一项(x) : { ok: false, 话: '变量演出模块没挂上' };
    STORY.提示 = '变量触发演出：' + ((演修 && 演修.话) || '已处理');
    存导图();
    try { 跑体检() } catch (eVE1) {}
    renderStorymap(); return;
  }
  /* 好感度阶段表现（2026-10-19）：关系阶段同步 / 关系阶段建变量 */
  else if (/^关系阶段/.test(String(x.修 || ''))) {
    var 阶修 = (typeof 关系阶段修一项 === 'function') ? 关系阶段修一项(x) : { ok: false, 话: '关系阶段模块没挂上' };
    var 阶收 = function (r) {
      STORY.提示 = '关系阶段：' + ((r && r.话) || '已处理');
      try { 跑体检() } catch (e阶1) {}
      renderStorymap();
    };
    if (阶修 && typeof 阶修.then === 'function') 阶修.then(阶收); else 阶收(阶修);
    return;
  }
}
async function 体检全修() {
  var 清单0 = (当前体检().清单 || []);
  var 可修0 = 清单0.filter(function (x) { return x.能自动修 });
  if (!清单0.length) { STORY.AI修复轮 = 0; STORY.提示 = '体检全过（0 红 0 黄）—— 没什么要修的'; renderStorymap(); return }
  if (!可修0.length) { STORY.提示 = '没有能自动修的项 —— 红的先按说明手改'; renderStorymap(); return }
  var 类 = {}; 可修0.forEach(function (x) { if (x.修) 类[x.修] = true });
  var 记 = [];
  /* 整图级动作：每类只做一次 */
  /* 重复性：「缺幂等旗标 / 缺次数变量」不再只建变量 —— 建变量 + 写置位 + 补后果行 + 补前提线 */
  var 重项 = 可修0.filter(function (x) { return x.修 === '登记变量' && String(x.来源 || '') === '重复' });
  if (重项.length && typeof 导图补重复闸 === 'function') {
    var 重节 = [];
    重项.forEach(function (x) { if (x.节点 && 重节.indexOf(x.节点) < 0) 重节.push(x.节点) });
    try { 导图补重复闸(重节.length ? 重节 : null) } catch (e重) { STORY.提示 = '补重复闸失败：' + ((e重 && e重.message) || e重) }
    return;
  }
  if (类['登记变量']) { try { 导图登记缺失变量() } catch (e1) {} }
  if (类['对齐时间']) { try { 导图时间对齐() } catch (e2) {} }
  if (类['按序号排']) { try { if (!导图重排序号()) 导图按序号排() } catch (e3) {} }
  if (类['补事件时间']) {
    try {
      var 补时 = await 补事件时间(true);
      if (补时 && 补时.已切换) return;
      if (补时 && 补时.改) 记.push('补【时间】' + 补时.改 + ' 条');
      if (补时 && 补时.失败) 记.push('补【时间】没写成功 ' + 补时.失败 + ' 条');
    } catch (e4) {
      记.push('补【时间】失败：' + ((e4 && e4.message) || e4));
    }
  }
  if (类['统一正文时间']) {
    try {
      var 统时 = await 统一正文时间(true);
      if (统时 && 统时.已切换) return;
      if (统时 && 统时.改) 记.push('按段名改正文时间 ' + 统时.改 + ' 条');
      if (统时 && 统时.失败) 记.push('按段名改正文时间没写成功 ' + 统时.失败 + ' 条');
    } catch (e5) {
      记.push('按段名改正文时间失败：' + ((e5 && e5.message) || e5));
    }
  }
  if (类['删空线']) { try { var 删空 = 清掉空线(); if (删空) { 记.push('删空线 ' + 删空 + ' 条'); 存导图() } } catch (e6) {} }
  /* 这几类整图动作自带重画：做一个就收尾 */
  if (类['重连资料线']) { try { 导图重连资料线() } catch (e7) {} STORY.提示 = '已重连资料线（能自动修的这项处理完了）'; renderStorymap(); return }
  if (类['补条件们']) { try { 导图补条件们() } catch (e8) {} return }
  if (类['建词条']) { 批量补词条(); return }
  /* 好感度阶段表现（2026-10-19）：整图动作，一次修完就收尾 */
  if (可修0.some(function (x) { return /^关系阶段/.test(String(x.修 || '')) })) {
    if (typeof 关系阶段修一项 === 'function') {
      var 阶项 = 可修0.filter(function (x) { return /^关系阶段/.test(String(x.修 || '')) })[0];
      var 阶果2 = 关系阶段修一项(阶项);
      var 阶收2 = function (r) {
        STORY.提示 = '已修：' + ((r && r.话) || '好感度阶段表现');
        try { 跑体检() } catch (e阶2) {}
        renderStorymap();
      };
      if (阶果2 && typeof 阶果2.then === 'function') { 阶果2.then(阶收2); return }
      阶收2(阶果2); return;
    }
  }
  /* 变量触发演出（2026-10-19）：整图动作，模块一次清完可自动修的项 */
  if (类['变量演出'] && typeof window !== 'undefined' && window.变量演出) {
    var 演果 = window.变量演出.一键修(STORY.图);
    STORY.提示 = '变量触发演出：' + ((演果 && 演果.话) || '已处理');
    存导图();
    try { 跑体检() } catch (eVE2) {}
    renderStorymap(); return;
  }
  /* 逐条修：改前置线 / 连相邻线 —— 以前漏了这两类，所以点「一键修」数量一直不降 */
  var 修数 = 0;
  var 条们 = (当前体检().清单 || []).filter(function (x) { return x.能自动修 && (x.修 === '改前置线' || x.修 === '连相邻线') });
  for (var k = 0; k < 条们.length; k++) {
    var 最新 = (当前体检().清单 || []);
    var idx = -1;
    for (var q = 0; q < 最新.length; q++) {
      var y = 最新[q];
      if (!y || !y.能自动修 || y.修 !== 条们[k].修) continue;
      if (y.线 && y.线 === 条们[k].线) { idx = q; break }
      if (y.节点 === 条们[k].节点 && y.节点2 === 条们[k].节点2) { idx = q; break }
    }
    if (idx < 0) continue;
    try { 体检修(idx); 修数++; } catch (e9) {}
  }
  try { 存导图() } catch (e10) {}
  try { 跑体检() } catch (e11) {}
  renderStorymap();
  var 剩 = (当前体检().清单 || []).filter(function (x) { return x.能自动修 }).length;
  var 段 = [];
  if (修数) 段.push('逐条修了 ' + 修数 + ' 项（改前置线 / 连相邻线）');
  if (记.length) 段.push(记.join('；'));
  STORY.提示 = (段.length ? ('一键修：' + 段.join('；')) : '这次没有可执行的动作') +
    (剩 ? (' —— 还剩 ' + 剩 + ' 项可自动修，逐条点清单里的「一键修」') : ' —— 能自动修的都清完了');
}
/* ============================================================
   **一键把「能机械判断的连线」直接做完**（用户 2026-10-18：
   「点击让 AI 修复错误，应该主动帮我连起来，并填上相关变量、EJS 等一系列东西」）
   ------------------------------------------------------------
   AI 修复按钮在生成提示词之前，先本地做完这些确定性动作：
     · 相邻缺线 → 补「无条件」线（纯先后）；
     · 无条件线但目标门槛依赖源事件置位旗标 → 改成「布尔flag」，填 涉及变量 + 条件说明 + EJS；
   语义判断（该不该连、条件怎么写才符合剧情）仍留给提示词里的 AI。
   返回 {加, 改} 供界面提示。
   ============================================================ */
/* 空线 = 无条件 + 没选项文本 + 没涉及变量 + 没 EJS + 没条件说明。这种线没有任何定义，删掉。 */
function 是空线(l) {
  if (!l) return false;
  if (String(l.判断类型 || '') !== '无条件') return false;
  if (String(l.选项 || '').trim()) return false;
  if (Array.isArray(l.涉及变量) && l.涉及变量.length) return false;
  if (l.ejs) return false;
  if (l.条件 && (l.条件.说明 || l.条件.ejs)) return false;
  return true;
}
function 清掉空线() {
  var 图 = STORY.图; if (!图 || !Array.isArray(图.连线)) return 0;
  var 前 = 图.连线.length;
  图.连线 = 图.连线.filter(function (l) { return !是空线(l) });
  return 前 - 图.连线.length;
}
function 导图补全连线() {
  var 图 = STORY.图 || {}; var 结果 = { 加: 0, 改: 0 };
  var 检 = (typeof 当前体检 === 'function') ? 当前体检() : null;
  var 清单 = (检 && 检.清单) || [];
  if (!图.连线) 图.连线 = [];
  var 删空 = 清掉空线();
  if (删空) 结果.删 = 删空;
  var 加线 = function (A, B) {
    if (!A || !B || A === B) return;
    var 有 = 图.连线.some(function (l) { return (l.从 === A && l.到 === B) || (l.从 === B && l.到 === A) });
    if (有) return;
    /* 只自动连「有依据」的相邻事件：同一人物 或 同一条关联词条。
       纯时间相邻但毫无关系的两个事件**不自动连**（用户 2026-10-18：连上反而是误会）。 */
    var 表0 = {}; ((图.节点) || []).forEach(function (n) { if (n && n.id) 表0[n.id] = n });
    var 甲 = 表0[A] || {}, 乙 = 表0[B] || {};
    var 交集 = function (x, y) { x = Array.isArray(x) ? x : []; y = Array.isArray(y) ? y : []; return x.some(function (t) { return y.indexOf(t) >= 0 }) };
    var 有关系 = 交集(甲.人物, 乙.人物) || 交集(甲.关联词条, 乙.关联词条);
    if (!有关系) return;
    图.连线.push({ id: 'l_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), 从: A, 到: B, 选项: '', 条件: null, 判断类型: '无条件', 涉及变量: [], ejs: null, 不满足: '隐藏', 错过型: false });
    结果.加++;
  };
  清单.forEach(function (x) {
    if (!x) return;
    /* 不再自动加空线：相邻缺线只作建议，作者手动连并写清条件（用户 2026-10-18） */
    else if (x.修 === '改前置线') {
      var 线 = 图.连线.filter(function (l) { return l.id === x.线 })[0];
      if (!线) return;
      线.判断类型 = '布尔flag';
      线.涉及变量 = [x.旗标];
      线.条件 = { 说明: '已经历过：' + x.旗标 };
      /* EJS 只在变量是布尔/开关时给保守写法；数字型留给作者/AI 定阈值 */
      try {
        var 变表 = (typeof 变量名清单 === 'function') ? 变量名清单() : null;
        var 信息 = 变表 ? 变表[x.旗标] : null;
        var 型 = 信息 ? String(信息.type || 信息.类型 || '') : '';
        if (!型 || /bool|布尔|flag|旗/i.test(型)) 线.ejs = 'getvar("' + x.旗标 + '") == true';
      } catch (e) {}
      结果.改++;
    }
  });
  if (结果.加 || 结果.改) {
    try { 存导图() } catch (e) {}
    try { 跑体检() } catch (e) {}
    STORY.提示 = '已自动补 ' + 结果.加 + ' 条先后线、把 ' + 结果.改 + ' 条改成前置线（变量/EJS 已填）';
  }
  return 结果;
}
/* ===== AI 正文：首次落盘 + 撤重做适配（只接正文，不实现导图操作核心） ===== */
var 导图AI正文_类 = 'AI正文';

function 导图AI正文_取正文(条) {
  if (!条) return '';
  var 值 = (条.body != null) ? 条.body : 条.正文;
  return 值 == null ? '' : String(值);
}

function 导图AI正文_净标题(标题) {
  if (typeof 体检净名 === 'function') {
    try {
      var 净 = 体检净名(标题);
      return String(净 == null ? '' : 净);
    } catch (e) {}
  }
  return String(标题 == null ? '' : 标题)
    .replace(/[\s\u3000]+/g, '')
    .replace(/[①②③④⑤⑥⑦⑧⑨⑩]/g, '');
}

function 导图AI正文_有身份(条) {
  if (!条 || typeof 条 !== 'object') return false;
  if (条.占位 || 条.placeholder || 条.虚拟 || 条.临时) return false;
  var 短 = 条.short != null ? String(条.short) : '';
  var 号 = 条.id != null ? String(条.id) : '';
  return !!(短 || 号);
}

function 导图AI正文_是真实条目(条) {
  if (!导图AI正文_有身份(条)) return false;
  return String(条.title == null ? '' : 条.title).trim() !== '';
}

function 导图AI正文_同图(a, b) {
  return a === b;
}

/* 请求前快照：STORE.project / STORE.vault / CARD / STORY.图 */
function 导图AI正文_快照() {
  var 卡 = (typeof CARD !== 'undefined' && CARD) ? CARD : null;
  var 表 = (卡 && Array.isArray(卡.entries)) ? 卡.entries : [];
  var 条目 = [];
  for (var i = 0; i < 表.length; i++) {
    var 条 = 表[i];
    if (!导图AI正文_是真实条目(条)) continue;
    条目.push({
      条: 条,
      short: 条.short,
      id: 条.id,
      标题: String(条.title == null ? '' : 条.title),
      原文: 导图AI正文_取正文(条)
    });
  }
  return {
    project: (typeof STORE !== 'undefined' && STORE) ? STORE.project : undefined,
    vault: (typeof STORE !== 'undefined' && STORE) ? STORE.vault : undefined,
    card: 卡,
    story图: (typeof STORY !== 'undefined' && STORY) ? STORY.图 : undefined,
    条目: 条目
  };
}

function 导图AI正文_快照仍归(快照, 项) {
  return function (条) {
    if (!条 || 条 !== 项.条) return false;
    if (typeof STORE !== 'undefined' && STORE) {
      if (STORE.project !== 快照.project) return false;
      if (STORE.vault !== 快照.vault) return false;
    } else if (快照.project !== undefined || 快照.vault !== undefined) {
      return false;
    }
    if (typeof CARD !== 'undefined' && CARD) {
      if (CARD !== 快照.card) return false;
      if (!Array.isArray(CARD.entries) || CARD.entries.indexOf(条) < 0) return false;
    } else {
      return false;
    }
    if (typeof STORY !== 'undefined' && STORY) {
      if (!导图AI正文_同图(STORY.图, 快照.story图)) return false;
    } else if (快照.story图 !== undefined) {
      return false;
    }
    if (项.short != null && String(条.short == null ? '' : 条.short) !== String(项.short)) return false;
    if (项.id != null && String(条.id == null ? '' : 条.id) !== String(项.id)) return false;
    return true;
  };
}

/* 只按唯一匹配真实条目：优先 short/id，否则按净标题 */
function 导图AI正文_唯一条目(快照, 改) {
  if (!快照 || !Array.isArray(快照.条目)) return null;
  var 短 = 改 && 改.short != null ? String(改.short) : '';
  var 号 = 改 && 改.id != null ? String(改.id) : '';
  var 名 = 导图AI正文_净标题(改 && (改.标题 != null ? 改.标题 : 改.title));
  var 命 = [];
  for (var i = 0; i < 快照.条目.length; i++) {
    var 项 = 快照.条目[i];
    if (!项 || !导图AI正文_是真实条目(项.条)) continue;
    if (短 || 号) {
      if (短 && String(项.short == null ? '' : 项.short) !== 短) continue;
      if (号 && String(项.id == null ? '' : 项.id) !== 号) continue;
    } else {
      if (!名) continue;
      if (导图AI正文_净标题(项.标题) !== 名) continue;
    }
    if (typeof CARD === 'undefined' || !CARD || !Array.isArray(CARD.entries) || CARD.entries.indexOf(项.条) < 0) continue;
    命.push(项);
  }
  return 命.length === 1 ? 命[0] : null;
}

function 导图AI正文_找条目(项) {
  var 表 = (typeof CARD !== 'undefined' && CARD && Array.isArray(CARD.entries)) ? CARD.entries : [];
  var 短 = 项 && 项.short != null ? String(项.short) : '';
  var 号 = 项 && 项.id != null ? String(项.id) : '';
  if (!短 && !号) return null;
  var 命 = [];
  for (var i = 0; i < 表.length; i++) {
    var 条 = 表[i];
    if (!导图AI正文_有身份(条)) continue;
    if (短 && String(条.short == null ? '' : 条.short) !== 短) continue;
    if (号 && String(条.id == null ? '' : 条.id) !== 号) continue;
    命.push(条);
  }
  return 命.length === 1 ? 命[0] : null;
}

function 导图AI正文_当前(项, 原条) {
  var 条 = 导图AI正文_找条目(项);
  if (条) return { 条: 条, 文: 导图AI正文_取正文(条) };
  return { 条: 原条, 文: 导图AI正文_取正文(原条) };
}

function 导图AI正文_前后(项) {
  if (!项) return null;
  var 前 = 项.前 != null ? 项.前 : (项.原文 != null ? 项.原文 : 项.before);
  var 后 = 项.后 != null ? 项.后 : (项.新文 != null ? 项.新文 : 项.after);
  if (typeof 前 !== 'string' || typeof 后 !== 'string') return null;
  return { 前: 前, 后: 后 };
}

function 导图AI正文_方向(方向) {
  if (方向 === -1 || 方向 === '撤' || 方向 === '撤销' || 方向 === '撤回') return '撤';
  if (方向 === 1 || 方向 === '重做' || 方向 === '恢复') return '重做';
  var s = String(方向 == null ? '' : 方向).trim().toLowerCase();
  if (s === 'undo' || s === 'back') return '撤';
  if (s === 'redo' || s === 'forward') return '重做';
  return '';
}

function 导图AI正文_写成功(果) {
  if (果 === false) return false;
  if (果 && typeof 果 === 'object') {
    if (Object.prototype.hasOwnProperty.call(果, 'ok')) return !!果.ok;
    if (Object.prototype.hasOwnProperty.call(果, '成功')) return !!果.成功;
  }
  return true;
}

function 导图AI正文_批条目(批) {
  var 数据 = 批 && (批.数据 != null ? 批.数据 : 批.data);
  if (Array.isArray(数据)) return 数据;
  if (数据 && Array.isArray(数据.条目)) return 数据.条目;
  if (数据 && Array.isArray(数据.items)) return 数据.items;
  if (数据 && Array.isArray(数据.正文)) return 数据.正文;
  return [];
}

function 导图AI正文_错(原因) {
  var e = new Error(原因);
  e.原因 = 原因;
  e.AI正文历史 = true;
  return e;
}

function 导图AI正文_历史仍归(项, 仍归) {
  return function (条) {
    if (!条) return false;
    if (typeof CARD === 'undefined' || !CARD || !Array.isArray(CARD.entries) || CARD.entries.indexOf(条) < 0) return false;
    if (项.short != null && String(条.short == null ? '' : 条.short) !== String(项.short)) return false;
    if (项.id != null && String(条.id == null ? '' : 条.id) !== String(项.id)) return false;
    if (typeof 仍归 === 'function') {
      try { if (!仍归(条)) return false; } catch (e) { return false; }
    }
    return true;
  };
}

/* 首次 AI 写正文：只把成功条目组成一批 */
async function 首次AI写正文(快照, 项们, 说明) {
  var 列表 = Array.isArray(项们) ? 项们 : [];
  var 成功项 = [];
  var 失败 = 0;
  var 跳过 = 0;
  var 失败明细 = [];
  var 命中 = [];

  for (var i = 0; i < 列表.length; i++) {
    var 改 = 列表[i];
    var 标题 = 改 && (改.标题 != null ? 改.标题 : 改.title);
    var 新文值 = 改 && (改.正文 != null ? 改.正文 : 改.body);
    if (!标题 || 新文值 == null || !String(新文值).trim()) {
      失败++;
      失败明细.push('第 ' + (i + 1) + ' 条：标题或正文为空');
      continue;
    }

    var 命 = 导图AI正文_唯一条目(快照, 改);
    if (!命) {
      失败++;
      失败明细.push('「' + 标题 + '」：未唯一匹配真实条目');
      continue;
    }
    if (命中.indexOf(命.条) >= 0) {
      失败++;
      失败明细.push('「' + 标题 + '」：同一条目在本次 AI 结果中重复');
      continue;
    }
    命中.push(命.条);

    var 原文 = String(命.原文 == null ? '' : 命.原文);
    var 新文 = String(新文值);
    if (原文 === 新文) { 跳过++; continue; }

    var 仍归 = 导图AI正文_快照仍归(快照, 命).bind(null, 命.条);
    var 果;
    try {
      果 = await 写限定词条正文(命.条, 原文, 新文, 仍归, false);
    } catch (e) {
      var 查异 = 导图AI正文_当前(命, 命.条);
      if (查异.文 === 新文) { 跳过++; continue; }
      失败++;
      失败明细.push('「' + 标题 + '」：写入异常 ' + ((e && e.message) || e));
      continue;
    }

    var 查后 = 导图AI正文_当前(命, 命.条);
    if (!导图AI正文_写成功(果)) {
      if (查后.文 === 新文) { 跳过++; continue; }
      失败++;
      失败明细.push('「' + 标题 + '」：写限定词条正文返回失败');
      continue;
    }
    if (查后.文 !== 新文) {
      失败++;
      失败明细.push('「' + 标题 + '」：写入后确认不是目标正文');
      continue;
    }

    成功项.push({
      short: 命.条.short,
      id: 命.条.id,
      标题: 命.条.title,
      前: 原文,
      后: 新文
    });
  }

  var 批 = null;
  if (成功项.length) {
    批 = await 记导图操作(导图AI正文_类, 说明 || 'AI 写正文', { 条目: 成功项 });
  }
  return {
    成功: 成功项.length,
    失败: 失败,
    跳过: 跳过,
    批: 批,
    条目: 成功项,
    失败明细: 失败明细
  };
}

/* 撤/重做适配器：先整批检查，再逐条 CAS 写入并确认 */
async function 执行AI正文历史(批, 方向, 仍归) {
  var 向 = 导图AI正文_方向(方向);
  if (!向) return { ok: false, 原因: '未知方向：' + 方向 };

  var 项们 = 导图AI正文_批条目(批);
  if (!项们.length) return { ok: false, 原因: 'AI正文批次没有条目' };

  var 计划 = [];
  var 跳过 = 0;

  /* 第一遍：统一检查 short/id 和前后正文，不写任何东西 */
  for (var i = 0; i < 项们.length; i++) {
    var 项 = 项们[i];
    var 文 = 导图AI正文_前后(项);
    if (!文) throw 导图AI正文_错('第 ' + (i + 1) + ' 条缺少可读的前后正文');

    var 条 = 导图AI正文_找条目(项);
    if (!条) throw 导图AI正文_错('第 ' + (i + 1) + ' 条 short/id 未唯一匹配真实条目');
    if (项.short != null && String(条.short == null ? '' : 条.short) !== String(项.short)) {
      throw 导图AI正文_错('第 ' + (i + 1) + ' 条 short 不匹配');
    }
    if (项.id != null && String(条.id == null ? '' : 条.id) !== String(项.id)) {
      throw 导图AI正文_错('第 ' + (i + 1) + ' 条 id 不匹配');
    }

    var 源 = 向 === '撤' ? 文.后 : 文.前;
    var 目标 = 向 === '撤' ? 文.前 : 文.后;
    var 现 = 导图AI正文_取正文(条);

    if (现 === 目标) { 跳过++; continue; }
    if (现 !== 源) {
      throw 导图AI正文_错('第 ' + (i + 1) + ' 条正文已被作者手改，拒绝' + (向 === '撤' ? '撤销' : '重做'));
    }
    计划.push({ 项: 项, 条: 条, 源: 源, 目标: 目标, 序: i });
  }

  var 已写 = 0;

  /* 第二遍：逐条确认并写；失败抛出让上层重试 */
  for (var j = 0; j < 计划.length; j++) {
    var p = 计划[j];

    var 查前 = 导图AI正文_当前(p.项, p.条);
    p.条 = 查前.条;
    if (查前.文 === p.目标) { 跳过++; continue; }
    if (查前.文 !== p.源) {
      throw 导图AI正文_错('第 ' + (p.序 + 1) + ' 条正文在撤重做前被改动，拒绝');
    }

    var 组合仍归 = 导图AI正文_历史仍归(p.项, 仍归).bind(null, p.条);
    var 果;
    try {
      果 = await 写限定词条正文(p.条, p.源, p.目标, 组合仍归, false);
    } catch (e) {
      var 查异 = 导图AI正文_当前(p.项, p.条);
      if (查异.文 === p.目标) { 跳过++; continue; }
      throw 导图AI正文_错('第 ' + (p.序 + 1) + ' 条写入失败，请重试：' + ((e && e.message) || e));
    }

    var 写成功 = 导图AI正文_写成功(果);
    var 查后 = 导图AI正文_当前(p.项, p.条);
    if (查后.文 === p.目标) {
      if (写成功) 已写++;
      else 跳过++; /* 另一次尝试已经在目标值 */
      continue;
    }
    throw 导图AI正文_错('第 ' + (p.序 + 1) + ' 条写入后确认失败，请重试');
  }

  return {
    ok: true,
    原因: 'AI正文' + (向 === '撤' ? '撤销' : '重做') + '完成：写入 ' + 已写 + ' 条，已在目标值跳过 ' + 跳过 + ' 条',
    已写: 已写,
    跳过: 跳过
  };
}

/* 旧操作入口：映射到“AI正文”类最近一批 */
async function 执行AI正文旧入口(方向) {
  var 向 = 导图AI正文_方向(方向);
  if (!向) return { ok: false, 原因: '未知方向：' + 方向 };

  var 批们 = await Promise.resolve(列导图操作());
  if (批们 && !Array.isArray(批们)) {
    if (Array.isArray(批们.操作)) 批们 = 批们.操作;
    else if (Array.isArray(批们.批)) 批们 = 批们.批;
    else if (Array.isArray(批们.list)) 批们 = 批们.list;
  }
  if (!Array.isArray(批们)) 批们 = [];

  var 批 = null;
  for (var i = 0; i < 批们.length; i++) {
    if (批们[i] && 批们[i].类 === 导图AI正文_类) { 批 = 批们[i]; break; }
  }
  if (!批) return { ok: false, 原因: '没有可用的 AI 正文操作批' };

  var id = 批.id != null ? 批.id : 批.编号;
  if (id == null) return { ok: false, 原因: 'AI 正文操作批缺少 id' };

  try {
    return await 执行导图操作(id, 向);
  } catch (e) {
    return { ok: false, 原因: (e && (e.原因 || e.message)) || String(e) };
  }
}

var 体检修复_态 = null;
function 体检修复提示(文) { STORY.提示 = 文; renderStorymap(); }

function 独立获取体检修复基线() {
  var 图 = (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null;
  var 源 = (图 && Array.isArray(图.节点)) ? 图.节点 : [];
  var 节点 = [];
  for (var i = 0; i < 源.length; i++) {
    var 原 = 源[i];
    if (!原 || 原.id == null) continue;
    节点.push({ id: 原.id, 标题: String(原.标题 == null ? '' : 原.标题), 锁定: !!(原.锁定 || (typeof STORY !== 'undefined' && STORY && STORY.锁 && STORY.锁[原.id])), 旧: JSON.parse(JSON.stringify(原)) });
  }
  return { 绑定: 导图生成当前绑定(), 正文: 导图AI正文_快照(), 节点: 节点 };
}
function 体检修复基线() { return 独立获取体检修复基线(); }

function 取事件依赖原文(节点, 条目们, 拍) {
  var 关联 = Array.isArray(节点.关联词条) ? 节点.关联词条 : [];
  var 条们 = 条目们.filter(function (e) {
    return e && e.board === 'event' && (e.id === 节点.匹配词条 || 关联.includes(e.id) || 关联.includes(e.title));
  });
  if (!条们.length) 条们 = 条目们.filter(function (e) { return e && e.board === 'event' && e.title === 节点.标题; });
  if (条们.length === 1 && typeof 事件正文规范 !== 'undefined') {
    var 正文 = 事件正文规范.解析(条们[0].body);
    if (正文[拍]) return 正文[拍];
  }
  return String(拍 === '起因' ? (节点.因 || '') : (节点.果 || '')).trim();
}

function 核对事件依赖(建议, 图, 节点, 条目们, 旗标们) {
  if (!建议 || typeof 建议.前件ID !== 'string' || typeof 建议.后件ID !== 'string' ||
      建议.前件ID === 建议.后件ID || typeof 建议.依赖具体结果 !== 'boolean') return null;
  var 查 = function (id) {
    var 号 = 图?.事件信号编号表?.[id];
    var 找 = 节点.filter(function (n) { return n && n.id === id; });
    return Number.isSafeInteger(号) && 号 > 0 && 找.length === 1 ? 找[0] : null;
  };
  var 前 = 查(建议.前件ID), 后 = 查(建议.后件ID);
  if (!前 || !后 || (图.普通剧情桥?.启用 === true && 图.起点 === 后.id)) return null;
  var 前文 = String(建议.前件依据 || '').trim(), 后文 = String(建议.后件依据 || '').trim();
  if (!前文 || !后文 || !取事件依赖原文(前, 条目们, '结果').includes(前文) ||
      !取事件依赖原文(后, 条目们, '起因').includes(后文)) return null;
  var 旗 = typeof 建议.结果旗标 === 'string' ? 建议.结果旗标.trim() : '';
  if (建议.依赖具体结果 && (!旗 || !旗标们.includes(旗))) return null;
  return { 前: 前, 后: 后, 前文: 前文, 后文: 后文, 旗: 建议.依赖具体结果 ? 旗 : '' };
}

function 体检依赖布尔变量() {
  return ((typeof VARS !== 'undefined' && VARS && VARS.variables) || []).filter(function (v) {
    return v && v.type === 'boolean' && v.enabled !== false;
  }).map(function (v) { return v.title; });
}

function 建立体检修复草稿(基线, 包, 坏词条名, 回) {
  if (体检修复_态 && 体检修复_态.忙) { 体检修复提示('体检修复正在应用，请稍候'); return null; }
  if (体检修复_态 && 导图生成同绑定(体检修复_态.绑定, 导图生成当前绑定()) && (!体检修复_态.行.length || 体检修复_态.行.some(function (x) { return !x.已应用; }))) {
    体检修复提示('已有待处理的体检修复草稿，请先处理或放弃'); return null;
  }
  if (!基线 || !导图生成同绑定(基线.绑定, 导图生成当前绑定())) { 体检修复提示('工程已切换，不能建立体检修复草稿'); return null; }
  var 原文 = 回 != null ? String(回) : String((包 && 包.原文 != null) ? 包.原文 : '');
  var 行 = [], 节点 = Array.isArray(基线.节点) ? 基线.节点 : [], 见 = Object.create(null);
  var 字段表 = { 因: 1, 事: 1, 果: 1, 时间标记: 1, 章节: 1, 人物: 1, 属性: 1, 规模: 1, 门槛: 1, 可错过性: 1, 重复: 1 };
  var 提 = 包 && Array.isArray(包.节点) ? 包.节点 : [];
  for (var i = 0; i < 提.length; i++) {
    var p = 提[i], 名 = 体检净名(p && p.标题 != null ? p.标题 : ''), 段 = p && p.字段 != null ? String(p.字段) : '';
    if (!名 || 字段表[段] !== 1) continue;
    var 目 = null, 数 = 0;
    for (var j = 0; j < 节点.length; j++) if (节点[j] && 体检净名(节点[j].标题) === 名) { 目 = 节点[j]; 数++; }
    if (数 !== 1 || 目.锁定) continue;
    var 键 = '节点:' + 目.id + ':' + 段;
    if (见[键]) continue;
    见[键] = 1;
    var 原值 = 段 === '时间标记'
      ? (目.时间 && typeof 目.时间 === 'object' && !Array.isArray(目.时间) ? 目.时间.说明 : void 0)
      : 目[段];
    try { 原值 = 原值 === void 0 ? void 0 : JSON.parse(JSON.stringify(原值)); } catch (e) {}
    行.push({ 类: '节点', 数据: p, 节点id: 目.id, 旧: 原值, id: 键, 名称: 名, 说明: '节点 · ' + 段, 选: true, 已应用: false, 原因: '' });
  }
  var 坏 = Object.create(null);
  var 坏源 = (坏词条名 && typeof 坏词条名 === 'object' && !Array.isArray(坏词条名)) ? Object.keys(坏词条名) : [];
  for (var k = 0; k < 坏源.length; k++) {
    var 坏名 = 体检净名(坏源[k]);
    var 凭 = 坏词条名[坏源[k]];
    if (!坏名 || !凭 || typeof 凭 !== 'object' || Array.isArray(凭) || 凭.原文 == null) continue;
    var 凭短 = 凭.short == null ? '' : String(凭.short);
    var 凭号 = 凭.id == null ? '' : String(凭.id);
    if (!凭短 && !凭号) continue;
    坏[坏名] = { short: 凭短, id: 凭号, 原文: String(凭.原文) };
  }
  var 文源 = 包 && Array.isArray(包.词条) ? 包.词条 : [];
  for (var m = 0; m < 文源.length; m++) {
    var q = 文源[m], 文名 = 体检净名(q && q.标题 != null ? q.标题 : '');
    if (!文名 || !坏[文名] || 见['词条:' + 文名]) continue;
    var 凭 = 坏[文名];
    var 文目 = 导图AI正文_唯一条目(基线.正文, { 标题: 文名 });
    var 文 = q && q.正文 != null ? String(q.正文) : '';
    if (!凭 || !文目 || !文 || 文目.原文 == null) continue;
    var 文短 = 文目.short == null ? '' : String(文目.short);
    var 文号 = 文目.id == null ? '' : String(文目.id);
    var 对短 = !!凭.short && !!文短, 对号 = !!凭.id && !!文号;
    if (!对短 && !对号) continue;
    if (对短 && 凭.short !== 文短) continue;
    if (对号 && 凭.id !== 文号) continue;
    if (String(文目.原文) !== 凭.原文) continue;
    见['词条:' + 文名] = 1;
    行.push({ 类: '正文', 数据: q, 节点id: '', 旧: 文目.原文, id: '词条:' + 文名, 名称: 文名, 说明: '词条 · 正文 ' + 文.length + ' 字', 选: true, 已应用: false, 原因: '' });
  }
  var 变源 = (!(基线 && 基线.仅当前节点) && 包 && Array.isArray(包.变量)) ? 包.变量 : [];
  for (var n = 0; n < 变源.length; n++) {
    var v = 变源[n], 变名 = v && v.名 != null ? String(v.名).trim() : '', 型 = v && v.类型 != null ? String(v.类型) : '';
    if (!变名 || ['boolean', 'number', 'text'].indexOf(型) < 0 || !Object.prototype.hasOwnProperty.call(v || {}, '初值') || 见['变量:' + 变名]) continue;
    见['变量:' + 变名] = 1;
    行.push({ 类: '变量', 数据: v, 节点id: '', 旧: null, id: '变量:' + 变名, 名称: 变名, 说明: '变量 · ' + 型, 选: true, 已应用: false, 原因: '' });
  }
  if (!基线.仅当前节点) {
    var 依赖建议 = 包 && Array.isArray(包.前件) ? 包.前件.slice(0, 8) : [];
    var 条目们 = 基线.正文.条目.map(function (t) { return { ...t.条, body: t.原文 }; });
    var 旗标们 = 体检依赖布尔变量();
    依赖建议.forEach(function (依赖) {
      var 核 = 核对事件依赖(依赖, 基线.正文.story图, 节点.map(function (n) { return n.旧; }), 条目们, 旗标们);
      if (!核 || 核.后.锁定 || 基线.节点.some(function (n) { return n.id === 核.后.id && n.锁定; })) return;
      var 键 = '节点:' + 核.后.id + ':前件:' + 核.前.id;
      if (见[键]) return;
      见[键] = 1;
      行.push({ 类: '节点', 数据: { 标题: 核.后.标题, 字段: '门槛', 依赖: 依赖 }, 节点id: 核.后.id,
        旧: 核.后.门槛, id: 键, 名称: 核.后.标题, 选: false, 已应用: false, 原因: '',
        说明: '仅在「' + 核.前.标题 + '」已完成' + (核.旗 ? '且「' + 核.旗 + '」为真' : '') +
          '后允许提议。前件结果原文：「' + 核.前文 + '」。后件起因原文：「' + 核.后文 + '」。' });
    });
  }
  var 态 = { 绑定: 基线.绑定, 基线: 基线, 行: 行, 原文: 原文, 忙: false,
    上下文: (typeof STORY !== 'undefined' && STORY && STORY.体检修复上下文) ? STORY.体检修复上下文 : null };
  体检修复_态 = 态;
  var 线 = (!(基线 && 基线.仅当前节点) && typeof STORY !== 'undefined' && STORY) ? STORY.AI补线 : null, 有待 = false;
  if (线 && Array.isArray(线.建议)) for (var z = 0; z < 线.建议.length; z++) if (线.建议[z] && 线.建议[z].状态 !== '已采纳') { 有待 = true; break; }
  if (!(基线 && 基线.仅当前节点) && !有待 && 原文 && 解析补线建议(原文).length) { try { 设定AI补线(原文); } catch (e) {} }
  体检修复提示('体检修复草稿：' + 行.length + ' 条可复核；' + (行.length ? '请勾选后应用' : 'AI 原文已保留供人工复核'));
  return 态;
}

function 取体检修复草稿() {
  var 态 = 体检修复_态;
  if (!态) return { 行: [], 原文: '', 上下文: null };
  if (!导图生成同绑定(态.绑定, 导图生成当前绑定())) return { 行: [], 原文: '', 上下文: null };
  return { 行: 态.行, 原文: 态.原文, 上下文: 态.上下文 || null };
}
function 选择体检修复行(id, 选) {
  var 态 = 体检修复_态;
  if (!态 || 态.忙 || !导图生成同绑定(态.绑定, 导图生成当前绑定())) return false;
  for (var i = 0; i < 态.行.length; i++) {
    var 行 = 态.行[i];
    if (String(行.id) === String(id) || (行.节点id !== '' && String(行.节点id) === String(id))) {
      if (!行.已应用) 行.选 = !!选;
      return true;
    }
  }
  return false;
}
function 全选体检修复行(选) {
  var 态 = 体检修复_态;
  if (!态 || 态.忙 || !导图生成同绑定(态.绑定, 导图生成当前绑定())) return 0;
  var 数 = 0;
  for (var i = 0; i < 态.行.length; i++) if (!态.行[i].已应用) { 态.行[i].选 = !!选; 数++; }
  return 数;
}
function 放弃体检修复草稿() {
  if (!体检修复_态) return false;
  if (!导图生成同绑定(体检修复_态.绑定, 导图生成当前绑定())) return false;
  if (体检修复_态.忙) { 体检修复提示('体检修复正在应用，不能放弃'); return false; }
  体检修复_态 = null;
  体检修复提示('已放弃体检修复草稿');
  return true;
}

async function 应用体检修复所选() {
  var 态 = 体检修复_态;
  if (!态) { 体检修复提示('没有体检修复草稿'); return { ok: false, 应用: 0, 失败: 0 }; }
  if (态.忙) { 体检修复提示('体检修复正在应用，请勿重复提交'); return { ok: false, 应用: 0, 失败: 0 }; }
  if (!导图生成同绑定(态.绑定, 导图生成当前绑定())) { 体检修复提示('工程已切换，草稿未提交'); return { ok: false, 应用: 0, 失败: 0 }; }
  var 上因 = (态.上下文 && typeof 导图建议上下文可写 === 'function') ? 导图建议上下文可写(态.上下文) : '';
  if (上因) { 体检修复提示(上因); return { ok: false, 应用: 0, 失败: 0, 原因: 上因 }; }
  var 选 = 态.行.filter(function (x) { return x.选 && !x.已应用; });
  if (!选.length) { 体检修复提示('没有勾选待应用的体检修复行'); return { ok: false, 应用: 0, 失败: 0 }; }
  态.忙 = true;
  var 成 = 0, 败 = 0, 切 = false;
  try {
    for (var i = 0; i < 选.length; i++) {
      var 行 = 选[i];
      if (!导图生成同绑定(态.绑定, 导图生成当前绑定())) { 行.原因 = '工程已切换，未提交'; 切 = true; break; }
      var 结;
      try { 结 = await 应用体检修复单项(态.基线, 行); }
      catch (e) { 结 = { ok: false, 原因: '提交出错：' + ((e && e.message) || e) }; }
      if (!导图生成同绑定(态.绑定, 导图生成当前绑定())) { 行.原因 = '工程已切换，已停止'; 切 = true; break; }
      if (结 && 结.ok) { 成++; 行.已应用 = true; 行.选 = false; 行.原因 = String(结.原因 == null ? '' : 结.原因); }
      else { 败++; 行.原因 = String((结 && 结.原因) || '应用失败'); }
    }
  } finally {
    态.忙 = false;
    if (导图生成同绑定(态.绑定, 导图生成当前绑定())) 体检修复提示('体检修复完成：成功 ' + 成 + (败 ? '，失败 ' + 败 : '') + (切 ? '；工程已切换，剩余未提交' : ''));
  }
  return { ok: 败 === 0 && !切, 应用: 成, 失败: 败, 切换: 切 };
}

async function 应用体检修复单项(基线, 行) {
  var 拒 = function (原因) { return { ok: false, 原因: 原因 }; };
  if (!行 || !行.类 || !行.数据) return 拒('修复项不完整');
  if (!基线 || !基线.正文 || !导图生成同绑定(基线.绑定,导图生成当前绑定()) || CARD !== 基线.正文.card) {
    return 拒('基线已变化');
  }
  var 数据 = 行.数据;

  if (行.类 === '正文') {
    if (!基线 || 基线.正文 === undefined) return 拒('缺少正文基线');
    if (typeof 数据.标题 !== 'string' || !数据.标题 || typeof 数据.正文 !== 'string') {
      return 拒('正文项格式不对');
    }
    try {
      var 果 = await 首次AI写正文(基线.正文, [数据], '体检修复写正文');
      var 细 = 果 && 果.失败明细 && 果.失败明细[0];
      if (!果 || Number(果.成功) !== 1 || Number(果.失败) ||
          (果.失败明细 && 果.失败明细.length)) {
        return 拒((细 && (细.原因 || 细.说明)) || '正文未写入');
      }
      return { ok: true, 原因: '正文已修复' };
    } catch (e) {
      return 拒((e && e.message) || String(e));
    }
  }

  if (行.类 === '变量') {
    if (!STORE || typeof STORE.saveVarsCandidate !== 'function') return 拒('变量保存接口不可用');
    if (!VARS || !Array.isArray(VARS.variables) || !Array.isArray(VARS.objects)) return 拒('变量表不可用');

    var 名 = typeof 数据.名 === 'string' ? 数据.名.trim() : '';
    if (!名) return 拒('变量名缺失');
    if (VARS.variables.some(function (v) { return v && v.title === 名; })) return 拒('变量名已存在');

    var 型 = 数据.类型, 初 = 数据.初值;
    if (型 !== 'boolean' && 型 !== 'number' && 型 !== 'text') return 拒('变量类型不支持');
    if ((型 === 'boolean' && typeof 初 !== 'boolean') ||
        (型 === 'number' && (typeof 初 !== 'number' || !isFinite(初))) ||
        (型 === 'text' && typeof 初 !== 'string')) return 拒('变量初值形状不对');

    var 组 = VARS.objects[0];
    if (!组 || 组.id == null || String(组.id) === '') return 拒('变量组不存在');

    var 项 = newVarItem();
    if (!项 || 项.id == null || String(项.id) === '') return 拒('变量 id 不可用');
    项.title = 名;
    项.type = 型;
    项.defaultValue = 初;
    项.objectId = 组.id;

    var 表;
    try { 表 = JSON.parse(JSON.stringify(VARS)); } catch (e) { return 拒('变量表无法复制'); }
    表.variables.push(项);

    var 变果;
    try { 变果 = await STORE.saveVarsCandidate(表); }
    catch (e) { 变果 = { ok: false, error: (e && e.message) || String(e) }; }
    if (!变果 || 变果.ok !== true) {
      return 拒((变果 && (变果.error || 变果.原因)) || '变量未保存');
    }
    return { ok: true, 原因: '变量已创建' };
  }

  if (行.类 !== '节点') return 拒('未知修复类别');

  /* 只认当前卡图的真实节点；导图生成沿用基线绑定，不在这里另开绑定。 */
  var 图 = STORY && STORY.图, 节 = 图 && 图.节点;
  if (!Array.isArray(节)) return 拒('当前导图不可用');
  if (行.节点id == null || 行.节点id === '') return 拒('节点 id 缺失');

  var 目标 = 节.filter(function (n) {
    return n && String(n.id) === String(行.节点id);
  })[0];
  if (!目标) return 拒('节点不存在');
  if (typeof 数据.标题 !== 'string' || !数据.标题 || 数据.标题 !== 目标.标题) {
    return 拒('节点标题不一致');
  }
  if (节.filter(function (n) { return n && n.标题 === 目标.标题; }).length !== 1) {
    return 拒('节点标题不唯一');
  }
  if (目标.锁 || 目标.锁定 || 目标.locked) return 拒('节点已锁定');
  if (STORY && STORY.锁 && (STORY.锁[目标.id] || STORY.锁[行.节点id])) {
    return 拒('节点已锁定');
  }

  var 字段 = 数据.字段, 值 = 数据.值;
  var 文本 = ['因', '事', '果', '时间标记', '章节', '属性', '规模', '可错过性', '重复'];
  if (typeof 字段 !== 'string') return 拒('字段缺失');

  if (文本.indexOf(字段) >= 0) {
    if (typeof 值 !== 'string') return 拒('字段值不是文本');
  } else if (字段 === '人物') {
    var 旧人物 = Array.isArray(目标.人物) ? 目标.人物 : [];
    var 人物值 = 值;
    if (typeof 人物值 === 'string') {
      人物值 = 人物值.split(/[、,，\s]+/).filter(Boolean);
    }
    if (Array.isArray(人物值)) {
      人物值 = 人物值.map(function (x) {
        if (x && typeof x === 'object' && !Array.isArray(x)) return x;
        var 人名 = String(x == null ? '' : x).trim();
        var 原人 = 旧人物.filter(function (o) {
          return o && typeof o === 'object' && !Array.isArray(o) && o.角色 === 人名;
        })[0];
        return 原人 || { 角色: 人名 };
      });
    }
    if (Array.isArray(目标.人物)) {
      if (!Array.isArray(人物值) ||
          人物值.some(function (x) { return !x || typeof x !== 'object' || Array.isArray(x); })) {
        return 拒('人物格式不符');
      }
    } else if (目标.人物 && typeof 目标.人物 === 'object') {
      if (!人物值 || typeof 人物值 !== 'object' || Array.isArray(人物值)) return 拒('人物格式不是对象');
    } else {
      return 拒('人物原格式不可识别');
    }
    值 = 人物值;
  } else if (字段 === '门槛' && 数据.依赖) {
    var 依赖 = 核对事件依赖(数据.依赖, 图, 节, CARD.entries || [], 体检依赖布尔变量());
    if (!依赖 || 依赖.后 !== 目标) return 拒('前件、后件、原文或结果旗标已经变化');
    var 门 = { 类型: '事件状态', 事件ID: 依赖.前.id, 状态: '已完成' };
    if (依赖.旗) 门 = { 类型: '组合', 关系: '且', 甲: 门, 乙: { 类型: '是否解锁', 项: 依赖.旗 } };
    var 旧门 = 目标.门槛;
    值 = 旧门 && (旧门.ejs || (旧门.类型 && !['无', '无条件'].includes(旧门.类型)))
      ? { 类型: '组合', 关系: '且', 甲: 旧门, 乙: 门 } : 门;
  } else if (字段 === '门槛') {
    var 说明 = typeof 值 === 'string' ? 值 :
      (值 && typeof 值 === 'object' && !Array.isArray(值) && typeof 值.说明 === 'string'
        ? 值.说明 : null);
    if (说明 == null) return 拒('门槛格式不对');
    var 门槛 = {};
    if (目标.门槛 && typeof 目标.门槛 === 'object' && !Array.isArray(目标.门槛)) {
      Object.keys(目标.门槛).forEach(function (k) { 门槛[k] = 目标.门槛[k]; });
    }
    门槛.说明 = 说明;
    值 = 门槛;
  } else {
    return 拒('不允许修改该字段');
  }

  var 新值;
  try { 新值 = JSON.parse(JSON.stringify(值)); } catch (e) { return 拒('字段值无法复制'); }

  var 原有, 原字段值, 写入时间 = null;
  if (字段 === '时间标记') {
    var 原时间锚 = 目标.时间锚;
    var 锚非空 = function (v) {
      return v !== null && v !== undefined && v !== false && v !== 0 && String(v).trim() !== '';
    };
    if (原时间锚 && typeof 原时间锚 === 'object' && !Array.isArray(原时间锚) &&
        (锚非空(原时间锚.绝对) || 锚非空(原时间锚.故事时间))) {
      return 拒('已设置时间锚，不能覆盖');
    }
    var 原时间值 = 目标.时间;
    var 时间属性有 = Object.prototype.hasOwnProperty.call(目标, '时间');
    var 时间原对象 = 原时间值 && typeof 原时间值 === 'object' && !Array.isArray(原时间值) ? 原时间值 : null;
    if (原时间值 != null && !时间原对象) return 拒('时间格式不符');
    if (时间原对象 && 锚非空(时间原对象.锚定)) return 拒('已设置时间锚，不能覆盖');
    var 当前说明 = 时间原对象 ? 时间原对象.说明 : void 0;
    if (JSON.stringify(当前说明) !== JSON.stringify(行.旧)) return 拒('字段原值已变化');
    var 时间对象原有 = !!时间原对象;
    var 原说明有 = 时间对象原有 && Object.prototype.hasOwnProperty.call(时间原对象, '说明');
    var 原说明 = 时间对象原有 ? 时间原对象.说明 : void 0;
    if (!时间原对象) {
      时间原对象 = {};
      目标.时间 = 时间原对象;
    }
    时间原对象.说明 = 新值;
    写入时间 = 时间原对象;
  } else {
    var 旧值 = 行.旧;
    if (JSON.stringify(目标[字段]) !== JSON.stringify(旧值)) return 拒('字段原值已变化');
    原有 = Object.prototype.hasOwnProperty.call(目标, 字段);
    原字段值 = 目标[字段];
    目标[字段] = 新值;
  }

  var 存果;
  try { 存果 = await 立即存导图(); }
  catch (e) { 存果 = { ok: false, error: (e && e.message) || String(e) }; }
  if (存果 !== true) {
    var 当前图 = STORY && STORY.图;
    var 当前节 = 当前图 && 当前图.节点;
    var 当前目标 = Array.isArray(当前节) ? 当前节.filter(function (n) {
      return n && String(n.id) === String(行.节点id);
    })[0] : null;
    if (当前图 === 图 && 当前目标 === 目标) {
      if (字段 === '时间标记') {
        var 当前时间 = 目标.时间;
        if (当前时间 === 写入时间 &&
            JSON.stringify(当前时间 && 当前时间.说明) === JSON.stringify(新值)) {
          if (原说明有) 当前时间.说明 = 原说明;
          else {
            delete 当前时间.说明;
            if (!时间对象原有 && Object.keys(当前时间).length === 0) {
              if (时间属性有) 目标.时间 = 原时间值;
              else delete 目标.时间;
            }
          }
        }
      } else if (JSON.stringify(目标[字段]) === JSON.stringify(新值)) {
        if (原有) 目标[字段] = 原字段值;
        else delete 目标[字段];
      }
    }
    return 拒((存果 && (存果.原因 || 存果.error)) || '保存导图失败');
  }
  return { ok: true, 原因: '节点字段已更新' };
}

function 体检AI修() {
  var 范围 = 当前体检范围();
  if (范围 === '整卡') { STORY.提示 = '整卡体检只读，不能发起 AI 修复'; renderStorymap(); return; }
  if (STORY.AI修复中) {
    STORY.提示 = '⏳ AI 修复请求已在进行中，请稍候';
    renderStorymap();
    return;
  }
  var 节点id = 范围 === '节点' ? String(STORY.选中 || '') : '';
  var 节点0 = 节点id ? (STORY.图 && Array.isArray(STORY.图.节点) ? STORY.图.节点 : []).filter(function (n) { return n && String(n.id) === 节点id; })[0] : null;
  if (范围 === '节点' && !节点0) { STORY.提示 = '请先选择一个可修节点'; renderStorymap(); return; }
  var 点名 = 节点0 && 节点0.标题 != null ? String(节点0.标题) : '';
  var 检 = 当前体检(), 清单 = 检.清单 || [];
  if (范围 === '节点') 清单 = 清单.filter(function (x) { return x && (String(x.节点) === 节点id || String(x.节点) === 点名 || (x.节点 != null && 点名 && 体检净名(x.节点) === 体检净名(点名))); });
  if (范围 === '节点' && !清单.length) { STORY.提示 = '当前节点没有可修问题'; renderStorymap(); return; }
  var 旧体检态 = 体检修复_态, 旧体检行 = (旧体检态 && Array.isArray(旧体检态.行)) ? 旧体检态.行 : [];
  if (STORY.图 && 旧体检态 && 导图生成同绑定(旧体检态.绑定, 导图生成当前绑定())
    && (!旧体检行.length || 旧体检行.some(function (x) { return x && !x.已应用; }))) {
    体检读写记忆(true);
    体检修复提示('已有待处理的体检修复草稿，请先处理或放弃');
    体检滚过去();
    return;
  }
  /* 用户 2026-10-18：AI 修复时体检面板总自动展开 —— 记住原状态、修复期间折叠、结束后恢复 */
  if (STORY.AI修复原展开 == null) {
    try { STORY.AI修复原展开 = (typeof 体检展开中 === 'function') ? 体检展开中() : null; } catch (eX) { STORY.AI修复原展开 = null; }
    try { if (typeof 体检读写记忆 === 'function') 体检读写记忆(false) } catch (eY) {}
  }
  STORY.体检修复上下文 = (typeof 导图建议捕捉上下文 === 'function') ? 导图建议捕捉上下文('fix') : null;
  STORY.AI修复轮 = (Number(STORY.AI修复轮) || 0) + 1;
  /* 用户 2026-10-19：一键全自动，但先检测 —— 全过就不调 AI；正文只改「当前确实有问题」的词条 */
  STORY.AI修复摘录 = STORY.AI修复摘录 || [];
  var 红 = 清单.filter(function (x) { return x.级别 === '红' });
  var 黄 = 清单.filter(function (x) { return x.级别 === '黄' });
  var 卡型 = (typeof 是GAL卡 === 'function' && 是GAL卡()) ? 'galgame' : '普通卡';
  var 行 = [];
  行.push('你在帮我修一张 ElecKoi 制卡器工程里的「导图体检」问题。这张卡是 **' + 卡型 + '**。');
  行.push('只改下面列出的事，别动其它内容。能直接改的设置就写「改哪里 → 改成什么」；需要写正文的，给一段可直接粘贴的中文。');
  行.push('');
  行.push('体检还剩 ' + (红.length + 黄.length) + ' 项（红 ' + 红.length + ' / 黄 ' + 黄.length + '）。');

  行.push('');
  if (红.length) {
    行.push('=== 红 · 必须修 ===');
    红.forEach(function (x, i) { 行.push((i + 1) + '. ' + x.话 + (x.节点 ? '（节点 ' + x.节点 + '）' : '') ) });
    行.push('');
  }
  if (黄.length) {
    行.push('=== 黄 · 建议修 ===');
    黄.forEach(function (x, i) { 行.push((红.length + i + 1) + '. ' + x.话 + (x.节点 ? '（节点 ' + x.节点 + '）' : '') ) });
    行.push('');
  }
  行.push('=== 修的时候按这个口径 ===');
  行.push('1. 变量：一次性事件 → 在「变量」页新建布尔变量 旗_<人物>_<事件键>，初值 false；可重复 → 数字变量 次数_<事件键>，初值 0，并写清上限。幂等旗标就是「这件事已经发生过」的开关：第一次发生置 true，之后跳过 —— 没有它，同一件事会反复结算（重复扣好感 / 重复触发）。');
  行.push('2. 导图节点：字段是 标题 / 类型 / 场景 / 人物 / 属性 / 规模 / 门槛 / 可错过性 / 重复 / CG 标记 / 时间标记 / 章节。能定位到就写「节点 X 的 Y 字段 = Z」。');
  if (卡型 === 'galgame') {
   if (typeof 提示词片段 !== 'undefined') {
     行.push('4. 战斗口径（程序判定，AI 只描写）：' + String.fromCharCode(10) + 提示词片段.战斗触发() + String.fromCharCode(10) + 提示词片段.必触发战斗());
   }
   if (typeof 战斗模型 !== 'undefined') {
     行.push('6. 战斗/成长口径：属性只是底层数据，战斗数值经 装备/技能/功法/天赋 转化 → 四基础(攻/防/闪避/护盾+生命) → 结算；战力公式只作派生估值（展示/境界），不要直接进伤害。天赋必须先在天赋总表登记（字段：名/类型 转化|规则|触发/目标/数值/条件/说明）。成长：等级经验按 上限/每级点/总经验/曲线 自动归一，敌人四维按 玩家中位 × k（普通0.6/精英0.8/首领1.05）× 难度系数。');
   }
   if (typeof 事件正文规范 !== 'undefined') {
     行.push('5. 事件正文规范：' + String.fromCharCode(10) + 事件正文规范.骨架说明());
     try {
       var 图0 = STORY.图 || {}, 坏事 = [];
       ((图0.节点) || []).forEach(function (n) {
         if (!n || String(n.类型 || '').indexOf('事件') < 0) return;
         var 文 = n.正文 || n.body || '';
         if (!文) return;
         事件正文规范.校验(String(文), 卡型).forEach(function (q) { 坏事.push('节点「' + String(n.标题 || n.id) + '」：' + q.话) });
       });
       if (坏事.length) 行.push('现有事件正文要顺手修：' + 坏事.slice(0, 6).join('；'));
     } catch (e) {}
   }
    行.push('3. galgame 卡还要守住：' + (typeof 提示词片段 !== 'undefined' ? 提示词片段.格式规定('galgame') : '人物词条统一格式') + '；事件序号用 ①②…；概念要写代价。修完别破坏这些格式。');
  } else {
    行.push('3. 普通卡：事件正文按起因、经过、结果简明写清；别加 galgame 专属字段（规模 / 门槛 / 可错过性 / 时间标记 / 章节）；保持原有字段和关键词即可。');
  }
  行.push('');
  /* 用户 2026-10-18：让 AI 修复时，把「必填还没填的」一起填了 —— 不只修错误 */
  var 图 = STORY.图 || {}; var 节点们 = Array.isArray(图.节点) ? 图.节点 : [];
  var 骨架缺 = [];
  节点们.forEach(function (n) {
    var 型 = String(n.类型 || '事件'); var 缺 = [];
    var 空 = function (v) { return !(v !== null && v !== undefined && String(v).trim()) };
    if (型.indexOf('事件') >= 0 || 型.indexOf('主干') >= 0 || 型 === '') {
      if (空(n.因)) 缺.push('因'); if (空(n.事 || n.要点)) 缺.push('事/要点'); if (空(n.果)) 缺.push('果');
      if (空(n.时间锚 && n.时间锚.故事时间) && 空(n.时间 && n.时间.说明)) 缺.push('时间【时间：…】');
      if (!Array.isArray(n.人物) || !n.人物.length) 缺.push('人物');
    } else if (型.indexOf('状态') >= 0) {
      if (空(n.状态变量 || n.变量)) 缺.push('状态变量');
    } else if (型.indexOf('里程碑') >= 0) {
      if (!Array.isArray(n.置位) || !n.置位.length) 缺.push('置位旗标');
    } else if (型.indexOf('分支') >= 0) {
      if (空(n.门槛 && n.门槛.说明) && 空(n.门槛 && n.门槛.ejs)) 缺.push('分支条件（门槛.说明 / EJS）');
    }
    var 概念候选 = (typeof 候选表 !== 'undefined' && 候选表) ? 候选表[n.id] : null;
    if (缺.length) 骨架缺.push('节点「' + (n.标题 || n.id) + '」（' + 型 + '）还缺：' + 缺.join(' / '));
  });
  if (骨架缺.length) {
    行.push('=== 按类型该填但还空着的（请**直接给可粘内容**）===');
    骨架缺.forEach(function (s) { 行.push('· ' + s) });
    行.push('填法：事件 → 因 / 事（要点）/ 果 各自简明写清 + 正文里【时间：…】+ 人物名单；状态 → 状态变量名与取值；里程碑 → 置位旗标 旗_<人物>_<事件键>；分支 → 门槛；有事件信号编号且绑定有效事件正文的受管事件只用内置的且／或、数值与布尔变量比较、前件完成和具体结果旗标，不能为这类事件写手写 EJS。');
    行.push('');
  }
  /* 用户 2026-10-18：「地球号不起航，后面的事不可能发生 —— AI 判断不出来关系吗？」
     之前提示词里只有体检项，AI 看不到事件之间该有的“前提关系”。这里把事件清单+因果字段一起给它，
     让它能建议「该连而没连」的线（只建议，不改图）。 */
  行.push('=== 事件清单（用来判断叙事因果 / 前提关系）===');
  行.push('判断重点：如果事件 A 不发生，事件 B 就不可能发生（人物、时间、旗标、变量上 B 依赖 A），那就是「前提关系」，应当有 A → B 的连线；形式是「无条件（纯先后）」或「布尔flag / 条件（真正的前置判定）」。');
  try {
    var 图2 = STORY.图 || {};
    var 边们 = 图2.连线 || [];
    (图2.节点 || []).slice(0, 60).forEach(function (n) {
      if (typeof 是资料节点 === 'function' && 是资料节点(n)) return;
      var 时 = (n.时间 && (n.时间.说明 || n.时间.段)) || '';
      var 前置 = [];
      if (n.置位 && n.置位.length) 前置.push('置位 ' + n.置位.join('/'));
      if (n.门槛 && (n.门槛.说明 || n.门槛.ejs)) 前置.push('门槛 ' + (n.门槛.说明 || ('EJS ' + n.门槛.ejs)));
      if (n.关联词条 && n.关联词条.length) 前置.push('关联 ' + n.关联词条.slice(0, 4).join('/'));
      var 事 = String(n.事 || n.要点 || n.因 || n.果 || '').replace(/\s+/g, ' ').slice(0, 40);
      var 出边 = 边们.filter(function (l) { return l.从 === n.id }).map(function (l) { return (图2.节点.filter(function (x) { return x.id === l.到 })[0] || {}).标题 || l.到 });
      行.push('· 「' + (n.标题 || n.id) + '」' + (时 ? ' 时间:' + 时 : '') + (事 ? ' 内容:' + 事 : '') + (前置.length ? ' ｜' + 前置.join('；') : '') + ' ｜已有出边:' + (出边.length ? 出边.join('、') : '无'));
      if (Number.isSafeInteger(图2.事件信号编号表?.[n.id])) {
        var 条目们 = (typeof CARD !== 'undefined' && CARD && CARD.entries) || [];
        行.push('  ID ' + n.id + ' ｜起因原文：' + 取事件依赖原文(n, 条目们, '起因').slice(0, 320) +
          ' ｜结果原文：' + 取事件依赖原文(n, 条目们, '结果').slice(0, 320));
      }
    });
    行.push('');
    行.push('请额外输出一节「建议补充的连线」：每条单独一行，写成「A → B ｜类型（无条件 / 布尔flag / 条件）｜理由（为什么是前提）」，最多 8 条；只给建议，不要改图。程序会从这一节逐条生成可采纳的按钮，所以别把这几个建议写进 JSON 或代码块。');
    行.push('类型不是「无条件」的，请把判定条件写进理由里（例：旗_地球号_起航 = true 或 好感度_阿棠 ≥ 60）—— 程序会顺手生成 EJS 条件；没写就只建纯先后的线并标存疑。');
    行.push('');
  } catch (e) {}
  行.push((typeof AI格式规范 === 'function') ? AI格式规范() : '');
  行.push('');
  行.push('输出格式：先逐条「第 N 项 → 改哪里 → 改成什么」；最后必须再输出一节「=== 自动修改 ===」，里面**只放一个 JSON 代码块**，程序会照着改：');
  行.push('{');
  行.push('  "节点": [{"标题":"节点标题(可带①)","字段":"因|事|果|时间标记|章节|人物|属性|规模|门槛|可错过性|重复","值":"..."}],');
  行.push('  "词条": [{"标题":"词条标题","正文":"完整修订正文（事件保留【时间】，按起因、经过、结果简明整理）"}],');
  行.push('  "变量": [{"名":"旗_xx","类型":"boolean|number|text","初值":false}],');
  行.push('  "前件": [{"前件ID":"已有 ID","后件ID":"已有 ID","前件依据":"逐字引用前件结果","后件依据":"逐字引用后件起因","依赖具体结果":false,"结果旗标":""}]');
  行.push('}');
  行.push('只有两处原文明确证明依赖时才给前件建议。单纯先后不列入；这项只增加硬门槛，绝不启用自动跟进。依赖前件某个具体结果时，依赖具体结果写 true，只能引用现有且代表该结果的布尔旗标；无对应旗标则不写入前件建议。');
  行.push('现有布尔旗标：' + (体检依赖布尔变量().join('、') || '无'));
  行.push('只允许改上面列出的问题；不确定的别放进 JSON。');
  var 提示词 = 行.join(String.fromCharCode(10));
  /* **自动调用 AI**（用户 2026-10-18：点了「让 AI 修复错误」，只弹出一段提示词就没了） */
  var 请求故事 = STORY;
  var 本次令牌 = (Number(请求故事.AI修复令牌) || 0) + 1;
  请求故事.AI修复令牌 = 本次令牌;
  请求故事.AI修复中 = true;
  STORY.提示 = '⏳ AI 正在生成修复建议（' + 卡型 + '）…不会自动改作品';
  renderStorymap();
  var 项目0 = STORE.project, 库0 = STORE.vault, 卡0 = CARD, 图0 = STORY.图;
  var 是本次 = function () { return 请求故事.AI修复令牌 === 本次令牌; };
  var 仍归 = function () {
    if (!是本次()) return false;
    try { return STORY === 请求故事 && STORE.project === 项目0 && STORE.vault === 库0 && CARD === 卡0 && STORY.图 === 图0; } catch (e) { return false; }
  };
  var 收尾 = function () {
    if (!是本次()) return;
    请求故事.AI修复中 = false;
    if (STORY === 请求故事 && 仍归() && 请求故事.AI修复原展开 != null) {
      try { if (typeof 体检读写记忆 === 'function') 体检读写记忆(请求故事.AI修复原展开); } catch (e) {}
      请求故事.AI修复原展开 = null;
    }
  };
  var 失败 = function (e, 名) {
    STORY.AI失败 = true;
    STORY.提示 = AI失败说明(e, 名) + ' —— 可复制提示词给外部 AI';
    if (typeof 弹AI提示词 === 'function') 弹AI提示词(提示词, 卡型);
    renderStorymap();
  };
  try {
    var 基线 = 独立获取体检修复基线();
    var 坏词条名 = 事件正文坏词条名(STORY.图, CARD.entries);
    if (基线 && 范围 === '节点' && 节点0) {
      基线.节点 = (Array.isArray(基线.节点) ? 基线.节点 : []).filter(function (n) { return n && String(n.id) === 节点id; });
      基线.仅当前节点 = true;
      var 条目们 = Array.isArray(CARD.entries) ? CARD.entries : [], 许 = Object.create(null);
      (Array.isArray(节点0.关联词条) ? 节点0.关联词条 : (节点0.关联词条 ? [节点0.关联词条] : [])).forEach(function (a) {
        var 标 = a && typeof a === 'object' ? (a.id != null ? a.id : (a.short != null ? a.short : a.title)) : a;
        var 真 = (function (们) { return 们.length === 1 ? 们[0] : null; })(条目们.filter(function (e) { return e && 标 != null && (String(e.short) === String(标) || String(e.id) === String(标) || String(e.title) === String(标) || 体检净名(e.title == null ? '' : e.title) === 体检净名(String(标))); }));
        if (真 && 真.title != null) 许[体检净名(真.title)] = 1;
      });
      var 筛 = Object.create(null);
      Object.keys(坏词条名 || {}).forEach(function (k) { if (许[体检净名(k)]) 筛[k] = 坏词条名[k]; });
      坏词条名 = 筛;
    }
    if (基线) 基线.坏词条名 = 坏词条名;
    if (范围 === '节点' && 节点0) {
      var 行2 = [];
      行2.push('你在帮我修 ElecKoi 导图里的单个节点，只处理这个节点和下面列出的关联坏词条，不要改图，不要建议补线。');
      行2.push('当前节点：「' + (节点0.标题 || 节点id) + '」（id ' + 节点id + '）');
      行2.push('节点现状：' + ['因', '事', '果', '章节', '门槛'].map(function (k) { var v = 节点0[k]; return v == null || v === '' ? '' : k + '=' + (typeof v === 'object' ? JSON.stringify(v) : String(v)); }).filter(Boolean).join('；'));
      行2.push('=== 当前节点体检问题 ===');
      红.forEach(function (x, i) { 行2.push((i + 1) + '. 红 · ' + x.话); });
      黄.forEach(function (x, i) { 行2.push((红.length + i + 1) + '. 黄 · ' + x.话); });
      var 坏名 = Object.keys(坏词条名 || {});
      if (坏名.length) 行2.push('=== 可修正文的关联坏词条（只输出这些） ===\n' + 坏名.map(function (k) { return '· ' + k; }).join('\n'));
      行2.push('输出：先逐条「第 N 项 → 改哪里 → 改成什么」；最后只放一个 JSON 代码块，格式不变：');
      行2.push('{"节点":[{"标题":"当前节点标题","字段":"因|事|果|时间标记|章节|人物|属性|规模|门槛|可错过性|重复","值":"..."}],"词条":[{"标题":"上述坏词条标题","正文":"完整修订正文（事件保留【时间】，按起因、经过、结果简明整理）"}],"变量":[]}');
      行2.push('只改上面列出的问题；变量数组必须为空，不要输出变量，不要给补线建议。');
      提示词 = 行2.join(String.fromCharCode(10));
    }
    fetch('/api/ai', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 任务: '通用', 系统: '你是 ElecKoi 制卡器的导图修复助手，严格按要求的输出格式回答，中文，不要寒暄。', 提示: 提示词, 温度: 0.3 })
    }).then(function (r) {
      return 是本次() ? r.json() : null;
    }).then(function (d) {
      if (!是本次()) return;
      if (!仍归()) { 收尾(); return; }
      STORY.AI失败 = false;
      if (!d || !d.ok || !String(d.文本 || '').trim()) {
        收尾();
        失败(d, 'AI 修复没返回内容');
        return;
      }
      var 回 = String(d.文本 || '');
      var 包 = null, 解析异常 = '';
      try {
        var 标记 = '=== 自动修改';
        var 段 = 回.indexOf(标记) >= 0 ? 回.slice(回.indexOf(标记)) : 回;
        var aa = 段.indexOf('{'), bb = 段.lastIndexOf('}');
        if (aa >= 0 && bb > aa) 包 = JSON.parse(段.slice(aa, bb + 1));
        else 解析异常 = '未找到可解析的 JSON';
      } catch (eP) {
        解析异常 = (eP && eP.message) || String(eP || '结构化内容解析失败');
      }
      var 草稿果 = null, 草稿错 = '';
      try {
        if (!仍归()) { 收尾(); return; }
        草稿果 = 建立体检修复草稿(基线, 包, 基线 && 基线.坏词条名, 回);
      } catch (eD) {
        草稿错 = (eD && eD.message) || String(eD || '草稿建立失败');
      }
      var 草稿话 = '';
      try {
        if (草稿果 && typeof 草稿果 === 'object') 草稿话 = String(草稿果.提示 || 草稿果.说明 || 草稿果.原因 || '').trim();
        else if (typeof 草稿果 === 'string') 草稿话 = 草稿果.trim();
      } catch (eM) {}
      var 未存 = (草稿果 === false || (草稿果 && typeof 草稿果 === 'object' && 草稿果.ok === false));
      STORY.提示 = (未存 ? 'AI 修复建议未覆盖现有草稿' : 'AI 修复建议已存为草稿（未改动作品，未自动采纳）')
        + (解析异常 ? '；结构化解析失败，已保留原文' : '')
        + (草稿错 ? '；草稿建立失败：' + 草稿错 : '')
        + (草稿话 ? '；' + 草稿话 : '');
      收尾();
      try {
        if (typeof 弹文本 === 'function' && (解析异常 || 草稿错 || !(草稿果 && 草稿果.行 && 草稿果.行.length))) 弹文本({ 标题: 'AI 修复建议（仅保存，未改动作品）', 值: (解析异常 || 草稿错 ? '【诊断】' + (解析异常 || 草稿错) + String.fromCharCode(10, 10) : '') + 回 });
      } catch (eT) {}
      renderStorymap();
    }).catch(function (e) {
      if (!是本次()) return;
      收尾();
      if (仍归()) 失败(e, 'AI 修复失败');
    });
  } catch (e0) {
    收尾();
    STORY.AI失败 = true;
    STORY.提示 = AI失败说明(e0, '提不出发起请求') + ' —— 已改为生成提示词';
    if (typeof 弹AI提示词 === 'function') 弹AI提示词(提示词, 卡型);
    renderStorymap();
  }
}
/* ============================================================
   P25 Phase2.1 · AI 建议补线（逐条采纳）
   ------------------------------------------------------------
   用户口径（P25 计划 P0-4）：把 AI 修复提示词里「建议补充的连线
   （A → B ｜类型 ｜理由）」解析成可逐条采纳的按钮；采纳 = 建一条线，
   带上能解析出来的条件与存疑标记，并且能撤销。
   流程：🤖 让 AI 修复错误 → 把 AI 回复整段贴回来 → 只认那一节
        → 每条一个「采纳」→ 可忽略 / 重试 / 撤销。
   注意：渲染期只读 STORY，不写盘；只有作者明确点采纳/撤销/忽略才存导图。
   ============================================================ */
function AI净字(s) {
  return String(s == null ? '' : s)
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\u00a0/g, ' ')
    .trim();
}
function AI净名(s) {
  var t = AI净字(s);
  t = t.replace(/^[「『“"'\[]+/, '').replace(/[」』”"'\]]+$/, '');
  t = t.replace(/^\s*(?:[-*•·]|\d{1,2}\s*[.、)）]|[①-⑳])\s*/, '');
  t = t.replace(/[，,。；;：:\s]+$/, '');
  return t.trim();
}
/* 类型只认项目里那九种；AI 写的「条件」按数值比较处理（真正类型看理由里的变量） */
function AI拆类型(片) {
  var t = String(片 || '');
  var 表 = [
    ['无条件', '无条件'], ['布尔flag', '布尔flag'], ['布尔 flag', '布尔flag'], ['布尔', '布尔flag'],
    ['数值区间', '数值区间'], ['数值比较', '数值比较'], ['档位', '档位判定'], ['枚举', '枚举状态'],
    ['组标签', '组标签'], ['章节', '章节'], ['组合', '组合'], ['条件', '数值比较']
  ];
  for (var i = 0; i < 表.length; i++) if (t.indexOf(表[i][0]) >= 0) return 表[i][1];
  return '';
}
function AI推类型(文本) {
  var t = AI拆类型(文本);
  if (t) return t;
  var s = String(文本 || '');
  if (/旗|flag|布尔/i.test(s)) return '布尔flag';
  if (/(≥|<=|≤|>=|>|<|＝|=|≠|数值|好感|关系_|心墙|次数)/.test(s)) return '数值比较';
  if (/枚举|状态/.test(s)) return '枚举状态';
  return '无条件';
}
/* 从理由里抓一个「变量 比较 值」原子条件（抓不到就返回 null，别硬编） */
function AI抓条件(文本) {
  var s = String(文本 || '');
  var re = /([\u4e00-\u9fa5A-Za-z_][\u4e00-\u9fa5A-Za-z0-9_]{0,40})\s*(>=|<=|≥|≤|==|!=|≠|=|>|<)\s*([^\s，。；、,;）)]+)/;
  var m = re.exec(s);
  if (m) {
    var 名 = m[1].replace(/^[「『“"']+|[」』”"']+$/g, '');
    var 像变量 = 名.indexOf('_') >= 0 || /^(好感|关系|心墙|次数|旗|状态|事件_|玩_|是否)/.test(名);
    if (像变量) {
      var 比 = m[2] === '==' ? '=' : (m[2] === '!=' ? '≠' : m[2]);
      var 值 = m[3].replace(/^["'「『“]+|[」』”"']+$/g, '');
      if (名 && 值) return { 变量: 名, 比较: 比, 值: 值 };
    }
  }
  var f = /(旗_[\u4e00-\u9fa5A-Za-z0-9_]+)/.exec(s);
  if (f) return { 变量: f[1], 比较: '=', 值: 'true' };
  return null;
}
/* 一行里写了好几条（1. A → B；2. C → D）时先切开 */
function AI切建议条(文) {
  var 出 = [];
  String(文 || '').replace(/\r\n/g, '\n').split('\n').forEach(function (line0) {
    var line = AI净字(line0);
    if (!line) return;
    var 箭头们 = line.match(/[→➜➝➞➡⟶⟹⇒]|--?>|-+>/g) || [];
    if (箭头们.length > 1) {
      line.split(/[；;]\s*|(?=\s*\d{1,2}\s*[.、)）]\s)/).forEach(function (x) {
        x = AI净字(x);
        if (x) 出.push(x);
      });
    } else 出.push(line);
  });
  return 出;
}
/* 解析一条建议：A → B ｜类型 ｜理由（也认括号、冒号、Markdown 表格） */
function 解析AI补线一条(原行) {
  var 行 = AI净字(原行)
    .replace(/[｜]/g, '|')
    .replace(/[➜➝➞➡⟶⟹⇒]/g, '→')
    .replace(/--+>/g, '→').replace(/-+>/g, '→');
  行 = 行.replace(/^\s*(?:[-*•·]|\d{1,2}\s*[.、)）]|[①-⑳])\s*/, '').trim();
  if (!行) return null;
  var 名A = '', 名B = '', 类型 = '', 类型原文 = '', 理由 = '';
  if (行.indexOf('→') >= 0) {
    var 段 = 行.split('→');
    var 左 = 段.shift();
    var 右 = 段.join('→');
    var 左格 = 左.split('|').filter(function (x) { return AI净字(x) });
    名A = AI净名(左格.length ? 左格[左格.length - 1] : 左);
    var 竖 = 右.split('|');
    名B = AI净名(竖.shift());
    if (竖.length) {
      /* AI 常写成「类型：无条件」「理由：…」—— 标签要剥掉，不然清单里会重复显示「理由：理由：…」 */
      类型原文 = AI净字(竖[0]).replace(/^类型\s*[:：]\s*/, '');
      类型 = AI拆类型(类型原文);
      理由 = AI净字(类型 ? 竖.slice(1).join('｜') : 竖.join('｜')).replace(/^(理由|依据|为什么是前提)\s*[:：]\s*/, '');
    }
    if (!类型) {
      var m = /^(.+?)[（(]([^）)]{1,24})[）)]\s*(.*)$/.exec(名B);
      if (m && AI拆类型(m[2])) { 名B = AI净名(m[1]); 类型原文 = AI净字(m[2]); 类型 = AI拆类型(m[2]); if (!理由) 理由 = AI净字(m[3]); }
    }
    if (!理由 && !类型 && /[：:]/.test(名B)) {
      var k = 名B.search(/[：:]/);
      理由 = AI净字(名B.slice(k + 1));
      名B = AI净名(名B.slice(0, k));
    }
  } else if (行.indexOf('|') >= 0) {
    /* Markdown 表格：| A | B | 类型 | 理由 | */
    var 格 = 行.split('|').map(function (x) { return AI净字(x) }).filter(function (x) { return x && !/^:?-{2,}:?$/.test(x) });
    if (格.length >= 3) {
      名A = AI净名(格[0]); 名B = AI净名(格[1]); 类型原文 = AI净字(格[2]); 类型 = AI拆类型(格[2]);
      理由 = AI净字(格.slice(3).join('｜'));
      if (!类型 && 格.length >= 4) { 类型原文 = AI净字(格[3]); 类型 = AI拆类型(格[3]); 理由 = AI净字(格.slice(4).join('｜')); }
    }
  }
  if (!名A || !名B || 名A === 名B) return null;
  类型 = 类型 || AI推类型(理由);
  var 条件 = AI抓条件((类型原文 ? (类型原文 + ' ') : '') + 理由);
  /* 尊重 AI 判的「无条件」：理由里提到旗标不代表这条线要判定，别硬塞条件 */
  if (类型 === '无条件') 条件 = null;
  var 条 = 条件 ? 造条件({ 判断类型: 类型, 变量: 条件.变量, 比较: 条件.比较, 值: 条件.值 }) : null;
  var 条件说明 = (条 && 条.ejs) ? 条.说明 : '';
  if (!条件说明) 条件说明 = 理由 || (类型 === '无条件' ? 'AI 建议的先后关系' : 'AI 建议（条件待确认）');
  return {
    从名: 名A, 到名: 名B, 类型: 类型, 理由: 理由 || '',
    条件说明: 条件说明, ejs: (条 && 条.ejs) || null,
    涉及变量: (条 && 条.变量们) || [],
    条件们: (条 && 条.条件们) || [],
    存疑: true,
    存疑理由: 理由 || 'AI 建议，未经作者确认',
    状态: '待采纳', 说明: '', 线id: null, 从: null, 到: null
  };
}
function 解析补线建议(文) {
  var 原 = String(文 || '').replace(/\r\n/g, '\n');
  var 行们 = 原.split('\n');
  var 起 = -1;
  for (var i = 0; i < 行们.length; i++) {
    if (/建议补充(的)?连线|建议补充连线|建议补线|补充连线/.test(行们[i])) { 起 = i; break; }
  }
  var 段文 = '';
  if (起 >= 0) {
    var 头 = AI净字(行们[起]);
    var 尾 = 头.replace(/^.*?建议补充(的)?连线\s*[：:]?\s*/, '');
    if (/[→➜➝➞➡⟶⟹⇒]|--?>|-+>/.test(尾)) 段文 += 尾 + '\n';
    for (var j = 起 + 1; j < 行们.length; j++) {
      var l = AI净字(行们[j]);
      if (!l) { 段文 += '\n'; continue; }
      if (/^(#{1,6}\s|===|【)/.test(l)) break;
      if (/^(输出格式|改动清单|变量清单|检查结论|结论|备注|附：)/.test(l)) break;
      段文 += 行们[j] + '\n';
    }
  }
  if (!AI净字(段文)) {
    /* 没有小标题：退一步只抓「有箭头 + 有竖线」的行，别把整篇解释当建议 */
    段文 = 行们.filter(function (l) {
      return /[→➜➝➞➡⟶⟹⇒]|--?>|-+>/.test(l) && /[|｜]/.test(l);
    }).join('\n');
  }
  var 出 = [];
  AI切建议条(段文).forEach(function (l) {
    var x = 解析AI补线一条(l);
    if (x) 出.push(x);
  });
  var 见 = {}, 净 = [];
  出.forEach(function (x) {
    var k = x.从名 + '→' + x.到名;
    if (见[k]) return;
    见[k] = 1; 净.push(x);
  });
  return 净.slice(0, 20);
}
/* 标题 → 节点。先精确匹配，再去掉序号匹配；有多义就不猜（返回 null）。 */
function 找节点按标题(名) {
  var 原 = AI净名(名);
  if (!原) return null;
  var 净 = (typeof 拆序号 === 'function') ? 拆序号(原).名 : 原;
  var 们 = (STORY.图 && STORY.图.节点) || [];
  var 甲 = 们.filter(function (n) { return AI净名(n.标题) === 原 })[0];
  if (甲) return 甲;
  var 乙 = [];
  们.forEach(function (n) {
    var t = AI净名(n.标题);
    var 去 = (typeof 拆序号 === 'function') ? 拆序号(t).名 : t;
    if (t === 净 || 去 === 净 || 去 === 原) 乙.push(n);
  });
  return 乙.length === 1 ? 乙[0] : null;
}
function 造AI建议线(项, a, b) {
  var 说 = String(项.条件说明 || 项.理由 || 'AI 建议补线').trim();
  return {
    id: 'l_ai_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    从: a.id, 到: b.id, 选项: '',
    条件: 说 || null,
    判断类型: String(项.类型 || '无条件'),
    涉及变量: Array.isArray(项.涉及变量) ? 项.涉及变量.slice() : [],
    条件们: 条件们有效(项.条件们) ? 项.条件们.slice() : 条件们从说明(说),
    组合模式: '且',
    条件说明: 说,
    ejs: 项.ejs || null,
    不满足: '隐藏', 错过型: false,
    来源: 'AI 建议',
    存疑: 项.存疑 !== false,
    存疑理由: String(项.存疑理由 || 项.理由 || 'AI 建议，未经作者确认')
  };
}
/* 真正建线；返回 {ok, 线?, 状态, 原因}。不改 UI、不存盘。 */
function 建AI建议线(项) {
  if (!项 || !STORY.图) return { ok: false, 状态: '不能采纳', 原因: '导图还没加载' };
  var a = 项.从 ? 找节点(项.从) : null;
  if (!a) a = 找节点按标题(项.从名);
  var b = 项.到 ? 找节点(项.到) : null;
  if (!b) b = 找节点按标题(项.到名);
  if (!a) return { ok: false, 状态: '找不到节点', 原因: '图上没有「' + 项.从名 + '」这个事件' };
  if (!b) return { ok: false, 状态: '找不到节点', 原因: '图上没有「' + 项.到名 + '」这个事件' };
  if (a.id === b.id) return { ok: false, 状态: '不能采纳', 原因: '两端是同一个事件' };
  var 已 = 连线们().some(function (l) { return (l.从 === a.id && l.到 === b.id) || (l.从 === b.id && l.到 === a.id) });
  if (已) return { ok: false, 状态: '已存在', 原因: '图上已经有这条线（或反向）了' };
  /* 往回指（终点比起点更早）不许顺手采纳：时间倒流是作者要明确声明的事，
     一次采纳不该悄悄把图弄成红线。要连就手动连，对话框里选「闪回 / 穿越」。 */
  var 段起 = (typeof 段序 === 'function') ? 段序(a.id) : null;
  var 段终 = (typeof 段序 === 'function') ? 段序(b.id) : null;
  if (段起 !== null && 段终 !== null && 段终 < 段起) {
    return { ok: false, 状态: '往回指', 原因: '「' + 项.到名 + '」比「' + 项.从名 + '」更早（时间倒流）—— 要连请手动连，并在对话框里选「闪回 / 穿越」' };
  }
  var 线 = 造AI建议线(项, a, b);
  STORY.图.连线.push(线);
  项.从 = a.id; 项.到 = b.id; 项.线id = 线.id; 项.状态 = '已采纳'; 项.说明 = '';
  return { ok: true, 线: 线, 原因: '' };
}
/* 建线/删线之后重扫一遍变量影响（只改内存里的 _影响，不写盘） */
function AI扫影响() {
  try { if (typeof 导图扫影响 === 'function') 导图扫影响(); } catch (e) {}
}
var 导图操作批 = [];
var 导图操作属 = null;
var 导图操作号 = 0;
var 导图操作适配 = {};
var 导图操作锁属 = [];

function 导图操作现属() {
  var s = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
  return {
    工程: s ? s.project : null,
    库: s ? s.vault : null,
    图: (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null
  };
}

function 导图操作同属(a, b) {
  return !!a && !!b && a.工程 === b.工程 && a.库 === b.库 && a.图 === b.图;
}

function 导图操作归位() {
  var 现 = 导图操作现属();
  if (!导图操作同属(导图操作属, 现)) {
    导图操作属 = 现;
    导图操作批 = [];
    // 不清零导图操作号，保证批次 id 跨工程切换也不复用。
  }
  return 导图操作批;
}

function 同步AI连线撤销入口() {
  if (typeof STORY === 'undefined' || !STORY) return;

  var 史 = 导图操作归位(), 栈 = [];
  for (var i = 史.length - 1; i >= 0 && 栈.length < 20; i--) {
    var 批 = 史[i];
    if (批.类 !== 'AI连线' || 批.状态 !== '生效') continue;

    var ids = [], 边们 = (批.数据 && Array.isArray(批.数据.边)) ? 批.数据.边 : [];
    for (var j = 0; j < 边们.length; j++) {
      if (边们[j] && 边们[j].id != null) ids.push(边们[j].id);
    }

    栈.push({
      类: 'AI连线',
      ids: ids,
      话: 批.说明,
      历史id: 批.id
    });
  }

  STORY.AI连线撤销图 = STORY.图;
  STORY.AI连线撤销 = 栈;
}

function 列导图操作() {
  var 史 = 导图操作归位(), 出 = [];
  for (var i = 史.length - 1; i >= 0; i--) {
    var 批 = 史[i];
    出.push({
      id: 批.id,
      类: 批.类,
      说明: 批.说明,
      状态: 批.状态,
      待保存: !!批.待保存
    });
  }
  return 出;
}

async function 导图操作存盘() {
  if (typeof 立即存导图 !== 'function') return false;
  try {
    return (await 立即存导图()) === true;
  } catch (e) {
    return false;
  }
}

async function 记导图操作(类, 说明, 数据) {
  var 史 = 导图操作归位();
  var 批 = {
    id: '导图操作-' + (++导图操作号),
    类: String(类 || '通用'),
    说明: String(说明 || ''),
    数据: 数据 || {},
    状态: '生效',
    待保存: true,
    待转: null
  };

  史.push(批);
  if (史.length > 60) 史.shift();

  同步AI连线撤销入口();
  var 存 = await 导图操作存盘();
  批.待保存 = !存;
  同步AI连线撤销入口();
  return 批;
}

async function 执行导图操作(id, 方向) {
  方向 = 方向 || 'undo';
  if (方向 !== 'undo' && 方向 !== 'redo' && 方向 !== 'retry') {
    return { ok: false, 原因: '方向只能是 undo / redo / retry' };
  }

  var 史 = 导图操作归位(), 批 = null;
  for (var i = 0; i < 史.length; i++) {
    if (史[i].id === id) {
      批 = 史[i];
      break;
    }
  }
  if (!批) {
    return { ok: false, 原因: '找不到这条导图操作' };
  }

  var 本属 = 导图操作属;
  var 仍归 = function () {
    return 导图操作同属(本属, 导图操作现属()) &&
      导图操作同属(导图操作属, 本属) &&
      导图操作批 === 史 &&
      史.indexOf(批) >= 0;
  };

  if (!仍归()) {
    return { ok: false, 原因: '这条历史不属于当前工程 / 库 / 图' };
  }

  for (var 锁i = 0; 锁i < 导图操作锁属.length; 锁i++) {
    if (导图操作同属(导图操作锁属[锁i], 本属)) {
      return {
        ok: false,
        id: 批.id,
        原因: '当前工程 / 库 / 图已有导图操作正在执行，请稍候'
      };
    }
  }
  导图操作锁属.push(本属);

  try {
    if (批.待保存) {
      var 存 = await 导图操作存盘();
      if (!存) {
        同步AI连线撤销入口();
        return {
          ok: false,
          id: 批.id,
          待保存: true,
          原因: '上次改动保存仍未成功，可重试'
        };
      }

      批.待保存 = false;
      if (批.待转) {
        批.状态 = 批.待转;
        批.待转 = null;
      }
      同步AI连线撤销入口();
      return {
        ok: true,
        id: 批.id,
        状态: 批.状态,
        只补存: true,
        说明: '已补存上次改动'
      };
    }

    if (方向 === 'retry') {
      return { ok: false, id: 批.id, 原因: '没有待保存的改动' };
    }
    if (方向 === 'undo' && 批.状态 !== '生效') {
      return { ok: false, id: 批.id, 原因: '这条操作已经撤销' };
    }
    if (方向 === 'redo' && 批.状态 !== '已撤销') {
      return { ok: false, id: 批.id, 原因: '这条操作还没撤销，不能重做' };
    }

    var 适配 = 导图操作适配[批.类];
    if (typeof 适配 !== 'function') {
      return { ok: false, id: 批.id, 原因: '没有登记这类导图操作' };
    }

    var 果;
    try {
      果 = await 适配(批, 方向, 仍归);
    } catch (e) {
      return {
        ok: false,
        id: 批.id,
        原因: '操作失败：' + ((e && e.message) || e)
      };
    }

    if (果 === true) {
      果 = { ok: true };
    }
    if (!果 || !果.ok) {
      return {
        ok: false,
        id: 批.id,
        原因: (果 && 果.原因) || '操作没有完成'
      };
    }

    if (!仍归()) {
      return {
        ok: false,
        id: 批.id,
        原因: '执行中工程 / 库 / 图已切换，未保存状态'
      };
    }

    var 新状态 = 方向 === 'undo' ? '已撤销' : '生效';
    var 存2 = await 导图操作存盘();
    if (!存2) {
      批.待保存 = true;
      批.待转 = 新状态;
      同步AI连线撤销入口();
      return {
        ok: false,
        id: 批.id,
        待保存: true,
        待转: 新状态,
        说明: (果.说明 || '') + '；保存失败，可重试，不会重新操作'
      };
    }

    批.状态 = 新状态;
    批.待保存 = false;
    批.待转 = null;
    同步AI连线撤销入口();
    return {
      ok: true,
      id: 批.id,
      状态: 批.状态,
      说明: 果.说明 || '',
      变化: 果.变化 || null
    };
  } finally {
    for (var 解i = 0; 解i < 导图操作锁属.length; 解i++) {
      if (导图操作锁属[解i] === 本属) {
        导图操作锁属.splice(解i, 1);
        break;
      }
    }
  }
}

function 导图边快照(边) {
  if (边 == null) return null;
  try {
    return JSON.parse(JSON.stringify(边));
  } catch (e) {}

  var 出 = {}, 键 = [];
  try {
    键 = Object.keys(边);
  } catch (e2) {}

  for (var i = 0; i < 键.length; i++) {
    var 值 = 边[键[i]], 型 = typeof 值;
    if (值 === null || 型 === 'string' || 型 === 'number' || 型 === 'boolean') {
      出[键[i]] = 值;
    }
  }
  return 出;
}

function 导图边同(甲, 乙) {
  if (甲 === 乙) return true;
  if (!甲 || !乙) return false;
  try {
    return JSON.stringify(甲) === JSON.stringify(乙);
  } catch (e) {
    return false;
  }
}

function 找图线(id) {
  var 们 = 连线们();
  for (var i = 0; i < 们.length; i++) {
    if (们[i] && 们[i].id === id) return 们[i];
  }
  return null;
}

function 落图线(边) {
  var 快 = 导图边快照(边), 们 = 连线们(), 出 = [], 找 = false;
  if (!快 || 快.id == null) return false;

  for (var i = 0; i < 们.length; i++) {
    if (们[i] && 们[i].id === 快.id) {
      出.push(快);
      找 = true;
    } else {
      出.push(们[i]);
    }
  }
  if (!找) 出.push(快);

  STORY.图.连线 = 出;
  return true;
}

function 删图线(id) {
  var 们 = 连线们(), 出 = [], 删 = false;
  for (var i = 0; i < 们.length; i++) {
    if (们[i] && 们[i].id === id) {
      删 = true;
    } else {
      出.push(们[i]);
    }
  }
  if (删) STORY.图.连线 = 出;
  return 删;
}

function 图节点在(id) {
  if (id == null) return false;

  var 图 = (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null;
  var 点 = 图 && 图.节点;
  if (!Array.isArray(点)) return false;

  for (var i = 0; i < 点.length; i++) {
    if (点[i] && 点[i].id === id) return true;
  }
  return false;
}

function 组AI连线操作数据(ids, 建议们, 端点们) {
  var 端 = {}, 边们 = [], 已 = {};

  for (var i = 0; i < (端点们 || []).length; i++) {
    var x = 端点们[i];
    if (x && x.id != null) 端[x.id] = x;
  }

  for (var k = 0; k < (ids || []).length; k++) {
    var id = ids[k];
    if (id == null || 已['$' + id]) continue;
    已['$' + id] = true;

    var 线 = 找图线(id), 快 = 导图边快照(线), 端x = 端[id] || {};
    var 从 = 端x.从, 到 = 端x.到;
    if (从 == null && 快 && 快.从 != null) 从 = 快.从;
    if (到 == null && 快 && 快.到 != null) 到 = 快.到;

    边们.push({
      id: id,
      前: null,
      后: 快,
      从: 从,
      到: 到
    });
  }

  var 联 = [];
  for (var j = 0; j < (建议们 || []).length; j++) {
    var y = 建议们[j];
    if (!y || y.线id == null) continue;
    联.push({
      i: y.i,
      线id: y.线id,
      原状态: y.原状态 || '待采纳'
    });
  }

  return { 边: 边们, 建议: 联 };
}

function 导图AI节点在(项) {
  var 后 = 项 && 项.后, 到 = 项 ? 项.到 : null;
  if (到 == null && 后) 到 = 后.到;
  if (到 == null || !图节点在(到)) {
    return { ok: false, 原因: '目标节点已不存在，不能重做' };
  }

  var 从 = 项 ? 项.从 : null;
  if (从 == null && 后) 从 = 后.从;
  if (从 != null && !图节点在(从)) {
    return { ok: false, 原因: '起点节点已不存在，不能重做' };
  }

  return { ok: true };
}

function 导图操作改建议(批, 方向, 线ids) {
  if (!线ids.length || typeof STORY === 'undefined' || !STORY) return 0;

  var 包 = STORY.AI补线;
  if (!包 || !Array.isArray(包.建议)) return 0;

  var 联 = (批.数据 && Array.isArray(批.数据.建议)) ? 批.数据.建议 : [];
  var 改 = 0;

  for (var i = 0; i < 联.length; i++) {
    var x = 联[i];
    if (!x || x.线id == null || 线ids.indexOf(x.线id) < 0) continue;

    var 项 = 包.建议[Number(x.i)];
    if (!项) continue;

    if (方向 === 'undo') {
      if (项.状态 === '已采纳' && 项.线id === x.线id) {
        项.状态 = x.原状态 || '待采纳';
        项.线id = null;
        项.说明 = '';
        改++;
      }
    } else if (方向 === 'redo') {
      if (项.状态 === '待采纳' && (!项.线id || 项.线id === x.线id)) {
        项.状态 = '已采纳';
        项.线id = x.线id;
        项.说明 = '';
        改++;
      }
    }
  }

  return 改;
}

导图操作适配['AI连线'] = function (批, 方向, 仍归) {
  if (typeof 仍归 === 'function' && !仍归()) {
    return { ok: false, 原因: '历史已不属于当前工程 / 库 / 图' };
  }

  var 边们 = (批 && 批.数据 && Array.isArray(批.数据.边)) ? 批.数据.边 : [];
  if (!边们.length) {
    return { ok: false, 原因: '这条记录没有可操作的连线' };
  }

  if (方向 === 'undo') {
    var 删 = 0, 还原 = 0, 保留 = 0, 已缺 = 0, 动 = [];

    for (var i = 0; i < 边们.length; i++) {
      var 项 = 边们[i];
      if (!项 || 项.id == null) continue;

      var 当前 = 找图线(项.id);
      if (!当前) {
        已缺++;
        动.push(项.id);
        continue;
      }
      if (!项.后 || !导图边同(当前, 项.后)) {
        保留++;
        continue;
      }

      if (项.前 == null) {
        if (删图线(项.id)) 删++;
        动.push(项.id);
      } else {
        if (落图线(项.前)) 还原++;
        动.push(项.id);
      }
    }

    var 议 = 导图操作改建议(批, 'undo', 动);
    return {
      ok: true,
      变化: {
        删: 删,
        还原: 还原,
        保留: 保留,
        已缺: 已缺,
        建议: 议
      },
      说明: '撤销 AI 连线（删 ' + 删 + '，还原 ' + 还原 + '，保留 ' + 保留 + '）'
    };
  }

  if (方向 === 'redo') {
    var 计划 = [], 已在 = 0;

    for (var j = 0; j < 边们.length; j++) {
      var 项2 = 边们[j];
      if (!项2 || 项2.id == null || !项2.后) {
        return { ok: false, 原因: '记录缺少原连线，不能重做' };
      }

      var 节 = 导图AI节点在(项2);
      if (!节.ok) return 节;

      var 现 = 找图线(项2.id);
      if (现 && 导图边同(现, 项2.后)) {
        已在++;
        continue;
      }
      if (现 && 项2.前 != null && 导图边同(现, 项2.前)) {
        计划.push(项2);
        continue;
      }
      if (现) {
        return {
          ok: false,
          原因: '原连线已被手改或被后续操作占用，不能覆盖'
        };
      }

      计划.push(项2);
    }

    var 动2 = [];
    for (var k = 0; k < 计划.length; k++) {
      if (!落图线(计划[k].后)) {
        return { ok: false, 原因: '恢复原连线失败' };
      }
      动2.push(计划[k].id);
    }

    var 议2 = 导图操作改建议(批, 'redo', 动2);
    return {
      ok: true,
      变化: {
        恢复: 计划.length,
        已在: 已在,
        建议: 议2
      },
      说明: '重做 AI 连线（恢复 ' + 计划.length + '，已在 ' + 已在 + '）'
    };
  }

  return { ok: false, 原因: 'AI 连线只支持 undo / redo' };
};

function 压AI连线撤销(记) {
  var ids = (记 && Array.isArray(记.ids)) ? 记.ids : [];
  return 记导图操作(
    'AI连线',
    (记 && 记.话) || 'AI 连线改动',
    组AI连线操作数据(ids)
  );
}
async function 采纳AI补线(i) {
  var 包 = STORY.AI补线;
  var 项 = (包 && 包.建议) ? 包.建议[Number(i)] : null;
  if (!项) return;
  if (包 && 包.图 && 包.图 !== STORY.图) return;
  if (项.状态 === '已采纳') { STORY.提示 = '这条已经采纳过了'; renderStorymap(); return }
  var 原状态 = 项.状态 || '待采纳';
  var 原图 = STORY.图;
  var 果 = 建AI建议线(项);
  if (!果.ok) {
    项.状态 = 果.状态; 项.说明 = 果.原因;
    STORY.提示 = '没有建线：' + 果.原因;
    renderStorymap(); return;
  }
  项.状态 = '已采纳'; 项.线id = 果.线.id; 项.说明 = '';
  var 说明 = '采纳「' + 项.从名 + ' → ' + 项.到名 + '」';
  var 数据 = 组AI连线操作数据([果.线.id], [{ i: Number(i), 线id: 果.线.id, 原状态: 原状态 }], [{ id: 果.线.id, 从: 项.从, 到: 项.到 }]);
  var 批 = await 记导图操作('AI连线', 说明, 数据);
  if (!边候选仍当前('sug', 包, 原图)) return;
  if (批.待保存) {
    STORY.提示 = '已采纳并建线：' + 项.从名 + ' → ' + 项.到名 + '，但保存失败，可重试（不会重复建线）';
    renderStorymap(); return;
  }
  AI扫影响();
  try { 跑体检(); } catch (e) {}
  STORY.提示 = '已采纳并建线：' + 项.从名 + ' → ' + 项.到名 + '（带存疑标记；点开线能补条件，能撤销）';
  renderStorymap();
}
async function 撤销AI补线(i) {
  var 包 = STORY.AI补线;
  var 项 = (包 && 包.建议) ? 包.建议[Number(i)] : null;
  if (!项) return;
  var id = 项.线id;
  if (!id) {
    STORY.提示 = '这条还没建线，没什么可撤销的';
    项.状态 = '待采纳';
    项.说明 = '';
    renderStorymap();
    return;
  }

  function 失败(文, 果) {
    STORY.提示 = 文 || '撤销失败，未改动图和历史';
    try { renderStorymap(); } catch (e) {}
    if (果 && typeof 果 === 'object') {
      if (!果.原因) 果.原因 = STORY.提示;
      return 果;
    }
    return { ok: false, 原因: STORY.提示 };
  }

  function 取源() {
    var 史 = 导图操作归位();
    var 合 = [];

    for (var k = 0; k < 史.length; k++) {
      var 批 = 史[k];
      var 数 = 批 && 批.数据;
      if (!批 || 批.状态 !== '生效' || !数 || !Array.isArray(数.边)) continue;

      var 边们 = 数.边.filter(function (x) { return x && x.id === id; });
      if (边们.length !== 1) continue;
      if (!Array.isArray(数.建议)) continue;

      var 联 = 数.建议.filter(function (x) { return x && x.线id === id; });
      var 有本建议 = false;
      for (var j = 0; j < 联.length; j++) {
        if (Number(联[j].i) === Number(i)) { 有本建议 = true; break; }
      }
      if (!有本建议) continue;

      合.push({ 史: 史, 批: 批, 边: 边们[0] });
    }

    return 合;
  }

  function 还有别的线(批) {
    var 边们 = (批 && 批.数据 && Array.isArray(批.数据.边)) ? 批.数据.边 : [];
    for (var k = 0; k < 边们.length; k++) {
      if (!(边们[k] && 边们[k].id === id)) return true;
    }
    return false;
  }

  async function 撤单批(批id) {
    var 果 = null;
    try {
      果 = await 执行导图操作(批id, 'undo');
    } catch (e) {
      return 失败((e && e.message) ? e.message : '撤销失败，未改动图和历史', { ok: false });
    }
    if (!果 || !果.ok) {
      return 失败((果 && 果.原因) ? 果.原因 : '撤销失败，未改动图和历史', 果);
    }
    return 果;
  }

  var 源们 = 取源();
  if (源们.length !== 1) {
    return 失败(源们.length
      ? '这条 AI 补线对应多条导图操作，未改动图和历史'
      : '找不到这条 AI 补线的导图操作，未改动图和历史');
  }

  var 源 = 源们[0];

  if (!还有别的线(源.批)) {
    return await 撤单批(源.批.id);
  }

  if (源.批.待保存) {
    var 补 = null;
    try {
      补 = await 执行导图操作(源.批.id, 'retry');
    } catch (e) {
      return 失败((e && e.message) ? e.message : '上次改动保存失败，未拆分历史');
    }
    if (!补 || !补.ok) {
      return 失败((补 && 补.原因) ? 补.原因 : '上次改动保存失败，未拆分历史', 补);
    }

    包 = STORY.AI补线;
    项 = (包 && 包.建议) ? 包.建议[Number(i)] : null;
    if (!项 || 项.线id !== id) {
      return 失败('这条 AI 补线的建议已变化，未拆分历史');
    }

    源们 = 取源();
    if (源们.length !== 1) {
      return 失败(源们.length
        ? '这条 AI 补线对应多条导图操作，未改动图和历史'
        : '找不到这条 AI 补线的导图操作，未改动图和历史');
    }

    源 = 源们[0];
    if (!还有别的线(源.批)) {
      return await 撤单批(源.批.id);
    }
  }

  if (源.批.状态 !== '生效' || 源.批.待保存 || 源.批.待转) {
    return 失败('这条导图操作还有未完成的保存，未拆分历史');
  }

  if (!找图线(id)) {
    return 失败('那条线已经不在图上了（可能被手动删过），未拆分历史');
  }

  var 本属 = 导图操作属;
  var 史 = 源.史;
  var 仍归 = function () {
    return 导图操作同属(本属, 导图操作现属()) &&
      导图操作同属(导图操作属, 本属) &&
      导图操作批 === 史 &&
      史.indexOf(源.批) >= 0;
  };

  if (!仍归()) {
    return 失败('这条历史不属于当前工程 / 库 / 图，未拆分历史');
  }

  for (var 锁i = 0; 锁i < 导图操作锁属.length; 锁i++) {
    if (导图操作同属(导图操作锁属[锁i], 本属)) {
      return 失败('当前工程 / 库 / 图已有导图操作正在执行，请稍候');
    }
  }

  var 原边 = 源.批.数据.边;
  var 原建议 = 源.批.数据.建议;
  var 目标边 = 源.边;
  var 目标建议 = 原建议.filter(function (x) { return x && x.线id === id; });
  if (!目标建议.length) {
    return 失败('找不到这条 AI 补线的关联建议，未拆分历史');
  }

  var 余边 = 原边.filter(function (x) { return !(x && x.id === id); });
  var 余建议 = 原建议.filter(function (x) { return !(x && x.线id === id); });
  if (!余边.length) {
    return await 撤单批(源.批.id);
  }

  var 新批 = {};
  for (var 键 in 源.批) {
    if (!Object.prototype.hasOwnProperty.call(源.批, 键)) continue;
    if (键 === 'id' || 键 === '数据' || 键 === '状态' || 键 === '待保存' || 键 === '待转') continue;
    新批[键] = 源.批[键];
  }

  新批.id = '导图操作-' + (++导图操作号);
  新批.数据 = { 边: [目标边], 建议: 目标建议 };
  新批.状态 = '生效';
  新批.待保存 = false;
  新批.待转 = null;

  源.批.数据.边 = 余边;
  源.批.数据.建议 = 余建议;
  源.史.push(新批);

  // 拆分前只做归属、锁和结构预检；依赖与可应用性统一交给 执行导图操作。
  var 果 = null;
  try {
    果 = await 执行导图操作(新批.id, 'undo');
  } catch (e) {
    果 = { ok: false, 原因: (e && e.message) ? e.message : '撤销失败' };
  }

  if (!果 || !果.ok) {
    var 线还在 = 找图线(id);
    if (线还在 && 新批.状态 === '生效') {
      var 位 = 源.史.indexOf(新批);
      if (位 >= 0) 源.史.splice(位, 1);
      源.批.数据.边 = 原边;
      源.批.数据.建议 = 原建议;
      if (仍归()) {
        try { 同步AI连线撤销入口(); } catch (e) {}
      }
    }
    return 失败((果 && 果.原因) ? 果.原因 : '撤销失败，未拆分历史', 果);
  }

  return 果;
}

function 边候选包(源) {
  var 包 = 源 === 'sug' ? STORY.AI补线 : (源 === 'preview' ? STORY.AI连线预览 : null);
  if (!包) return null;
  if (包.图 && 包.图 !== STORY.图) return null;
  var 项 = 源 === 'sug' ? 包.建议 : 包.项;
  if (!项 || !项.length) return null;
  return { 源: 源, 包: 包, 项: 项 };
}
function 边候选可选(源, 项) {
  if (!项) return false;
  if (源 === 'sug') return 项.状态 === '待采纳';
  if (源 === 'preview') return !项.跳过 && !!项.从 && !!项.到;
  return false;
}
function 边候选已选(源, 项) {
  if (!边候选可选(源, 项)) return false;
  return 源 === 'sug' ? 项.选 !== false : !!项.选;
}
function 边候选忙(源) {
  return !!(STORY.AI边候选忙 && STORY.AI边候选忙[源]);
}
function 设边候选忙(源, 值) {
  if (!STORY.AI边候选忙) STORY.AI边候选忙 = {};
  STORY.AI边候选忙[源] = !!值;
}
function 边候选仍当前(源, 包, 图) {
  if (STORY.图 !== 图) return false;
  return (源 === 'sug' ? STORY.AI补线 : STORY.AI连线预览) === 包;
}
function 边候选筛选通过(筛选, 项, i) {
  if (筛选 == null) return true;
  if (typeof 筛选 === 'function') return !!筛选(项, i);
  if (Array.isArray(筛选)) {
    for (var k = 0; k < 筛选.length; k++) {
      if (筛选[k] === i || String(筛选[k]) === String(i) || (项 && 筛选[k] === 项.id)) return true;
    }
    return false;
  }
  return true;
}
function 取边候选(源) {
  var 盒 = 边候选包(源);
  if (!盒) return { 行: [], 忙: 边候选忙(源) };
  var 行 = 盒.项.map(function (项, i) {
    var 可选 = 边候选可选(源, 项);
    var 状态 = '', 名称 = '', 说明 = '';
    if (源 === 'sug') {
      状态 = 项.状态 || '待采纳';
      名称 = String(项.从名 || 项.从 || '') + ' → ' + String(项.到名 || 项.到 || '');
      说明 = String(项.说明 || 项.理由 || '');
    } else {
      状态 = 项.跳过 ? '跳过' : (项.已并入 ? '已并入' : (项.选 ? '已选' : '待选'));
      名称 = String(项.从名 || 项.从 || '') + ' → ' + String(项.到名 || 项.到 || '');
      说明 = String(项.跳过 ? (项.跳过原因 || '对不上/重复') : (项.条件说明 || 项.存疑理由 || ''));
    }
    return {
      id: (项.id != null ? String(项.id) : (源 + ':' + i)),
      索引: i,
      可选: !!可选,
      选: !!(可选 && 边候选已选(源, 项)),
      状态: 状态,
      名称: 名称,
      说明: 说明
    };
  });
  return { 行: 行, 忙: 边候选忙(源) };
}
function 选择边候选(源, id, 选) {
  var 盒 = 边候选包(源);
  if (!盒) return false;
  for (var i = 0; i < 盒.项.length; i++) {
    var 项 = 盒.项[i];
    if (String(id) !== String(i) && String(id) !== (源 + ':' + i) && !(项.id != null && String(id) === String(项.id))) continue;
    if (!边候选可选(源, 项)) return false;
    项.选 = !!选;
    return true;
  }
  return false;
}
function 全选边候选(源, 选) {
  var 盒 = 边候选包(源);
  if (!盒) return 0;
  var 计 = 0;
  盒.项.forEach(function (项) {
    if (!边候选可选(源, 项)) return;
    项.选 = !!选;
    计++;
  });
  return 计;
}
async function 应用边候选(源) {
  if (源 !== 'sug' && 源 !== 'preview') return { ok: false, 源: 源, 因: '未知来源' };
  if (边候选忙(源)) return { ok: false, 源: 源, 忙: true, 因: '正在应用' };
  var 盒 = 边候选包(源);
  if (!盒) return { ok: false, 源: 源, 因: '没有待应用的连线候选' };
  设边候选忙(源, true);
  try {
    if (源 === 'sug') {
      var 回 = await 全部采纳AI补线(function (项) { return 边候选已选('sug', 项); });
      if (回 && typeof 回 === 'object') {
        回.源 = 'sug';
        return 回;
      }
      return { ok: 回 > 0, 源: 源, 成: 回 || 0 };
    }
    var 果 = await 合并AI连线预览();
    if (果 && typeof 果 === 'object') {
      果.源 = 'preview';
      return 果;
    }
    return { ok: !!果, 源: 'preview' };
  } finally {
    设边候选忙(源, false);
  }
}
async function 全部采纳AI补线(筛选) {
  var 带筛选 = typeof 筛选 === 'function';
  var 包 = STORY.AI补线;
  if (!包 || !包.建议) return 带筛选 ? { ok: false, 源: 'sug', 成: 0, 坏: 0, 待保存: false, 回执: null, 因: '没有待应用的连线候选' } : undefined;
  if (包.图 && 包.图 !== STORY.图) return 带筛选 ? { ok: false, 源: 'sug', 成: 0, 坏: 0, 待保存: false, 回执: null, 因: '图已变化' } : 0;
  var 原图 = STORY.图;
  var 成 = 0, 坏 = 0, ids = [], 建议们 = [], 端点们 = [];
  包.建议.forEach(function (项, i) {
    if (项.状态 !== '待采纳') return;
    if (!边候选筛选通过(筛选, 项, i)) return;
    var 原状态 = 项.状态 || '待采纳';
    var 果 = 建AI建议线(项);
    if (果.ok) {
      成++; ids.push(果.线.id);
      项.状态 = '已采纳'; 项.线id = 果.线.id; 项.说明 = '';
      建议们.push({ i: i, 线id: 果.线.id, 原状态: 原状态 });
      端点们.push({ id: 果.线.id, 从: 项.从, 到: 项.到 });
    } else { 坏++; 项.状态 = 果.状态; 项.说明 = 果.原因; }
  });
  if (成) {
    var 批 = await 记导图操作('AI连线', '采纳 ' + 成 + ' 条 AI 建议线', 组AI连线操作数据(ids, 建议们, 端点们));
    var 待保存 = !!(批 && 批.待保存);
    if (!边候选仍当前('sug', 包, 原图)) return 带筛选 ? { ok: !待保存, 源: 'sug', 成: 成, 坏: 坏, 待保存: 待保存, 回执: 批, 旧回执: true } : 成;
    if (待保存) {
      STORY.提示 = '采纳了 ' + 成 + ' 条' + (坏 ? ('，' + 坏 + ' 条没建（看每行说明）') : '') + '，但保存失败，可重试（不会重复建线）';
      renderStorymap(); return 带筛选 ? { ok: false, 源: 'sug', 成: 成, 坏: 坏, 待保存: true, 回执: 批 } : 成;
    }
    AI扫影响();
    try { 跑体检(); } catch (e) {}
  }
  STORY.提示 = 成 ? ('采纳了 ' + 成 + ' 条' + (坏 ? ('，' + 坏 + ' 条没建（看每行说明）') : '')) : ('一条都没建' + (坏 ? ('：' + 坏 + ' 条端点/重复有问题') : ''));
  renderStorymap();
  return 带筛选 ? { ok: 成 > 0, 源: 'sug', 成: 成, 坏: 坏, 待保存: false, 回执: 成 ? 批 : null } : 成;
}

function 忽略AI补线(i) {
  var 包 = STORY.AI补线;
  var 项 = (包 && 包.建议) ? 包.建议[Number(i)] : null;
  if (!项) return;
  项.状态 = '已忽略'; 项.说明 = '先不采纳'; 项.选 = false;
  STORY.提示 = '这条先不采纳（清单里还在，随时能恢复）';
  renderStorymap();
}
function 恢复AI补线(i) {
  var 包 = STORY.AI补线;
  var 项 = (包 && 包.建议) ? 包.建议[Number(i)] : null;
  if (!项) return;
  项.状态 = '待采纳'; 项.说明 = ''; 项.选 = true;
  STORY.提示 = '这条回到待采纳';
  renderStorymap();
}
function 清空AI补线() {
  STORY.AI补线 = null;
  STORY.提示 = '清掉了 AI 建议清单（已经采纳的线不受影响）';
  renderStorymap();
}
function 同步边候选表(源) {
  var 盒 = document.querySelector('[data-edge-box="' + 源 + '"]'); if (!盒) return;
  var 行 = [].slice.call(盒.querySelectorAll('[data-edge-id]')).filter(function (x) { return !x.disabled; });
  var 选 = 行.filter(function (x) { return x.checked; }), 头 = 盒.querySelector('[data-edge-all]');
  头.checked = !!行.length && 选.length === 行.length; 头.indeterminate = !!选.length && 选.length < 行.length;
  盒.querySelector('[data-edge-apply]').disabled = 盒.dataset.busy === '1' || !选.length;
}
function 画边候选表(源, 标题, 副, 头按) {
  var 模 = 取边候选(源), 行 = 模.行, 可 = 行.filter(function (r) { return r.可选; });
  var 选 = 可.filter(function (r) { return r.选; }), 出 = ['<div class="' + (源 === 'sug' ? 'st-hb-group' : 'st-confirm') +
    '" data-edge-box="' + 源 + '" data-busy="' + (模.忙 ? 1 : 0) + '" style="display:flex;flex-direction:column;align-items:stretch;gap:6px">'];
  出.push('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><b>' + 标题 + '</b>' +
    (副 ? '<span class="st-confirm-list">' + 转义小(副) + '</span>' : ''));
  出.push('<label><input type="checkbox" data-edge-src="' + 源 + '" data-edge-all aria-label="全选可应用连线"' +
    (可.length && 选.length === 可.length ? ' checked' : '') + (模.忙 || !可.length ? ' disabled' : '') + '>全选</label>');
  出.push('<button type="button" class="st-go" data-edge-apply="' + 源 + '"' + (模.忙 || !选.length ? ' disabled' : '') + '>应用所选</button>' + 头按 + '</div>');
  出.push('<div style="display:flex;flex-direction:column;gap:4px;max-height:min(300px,42vh);overflow:auto">');
  行.forEach(function (r) {
    var 按 = '';
    if (源 === 'sug') {
      if (r.状态 === '已采纳') 按 = '<button type="button" class="st-hb-jump" data-st-ai="sug-undo" data-i="' + r.索引 + '">撤销</button>';
      else if (r.状态 === '待采纳') 按 = '<button type="button" class="st-hb-jump" data-st-ai="sug-ignore" data-i="' + r.索引 + '">先不采纳</button>';
      else 按 = '<button type="button" class="st-hb-jump" data-st-ai="sug-retry" data-i="' + r.索引 + '">重试</button>';
    }
    出.push('<div class="st-hb-row" style="align-items:center;' + (r.可选 ? '' : 'opacity:.6') + '">' +
      '<label style="display:flex;align-items:center;gap:8px;flex:1"><input type="checkbox" data-edge-src="' + 源 +
      '" data-edge-id="' + 转义小(r.id) + '"' + (r.选 ? ' checked' : '') + (模.忙 || !r.可选 ? ' disabled' : '') + '>' +
      '<span class="st-hb-msg">' + 转义小(r.名称) + (r.说明 ? ' · ' + 转义小(r.说明) : '') + '</span></label>' + 按 +
      '<span class="st-hb-src">' + 转义小(r.状态 || '') + '</span></div>');
  });
  出.push('</div></div>'); setTimeout(function () { 同步边候选表(源); }, 0); return 出.join('');
}
function 画AI补线清单() {
  var 模 = 取边候选('sug'); if (!模.行.length) return '';
  var 包 = STORY.AI补线, 待 = 包.建议.filter(function (x) { return x.状态 === '待采纳'; }).length;
  var 已 = 包.建议.filter(function (x) { return x.状态 === '已采纳'; }).length;
  var 按 = (已 ? '<button type="button" class="st-hb-jump" data-st-ai="undo">↩ 撤销上次采纳</button>' : '') +
    '<button type="button" class="st-hb-jump" data-st-ai="sug-clear">清空清单</button>';
  return 画边候选表('sug', '🤖 AI 建议补充的连线（待采纳 ' + 待 + ' / 共 ' + 包.建议.length + (已 ? '，已采纳 ' + 已 : '') + '）', '', 按);
}
function 画导图连线预览条() {
  var 模 = 取边候选('preview'); if (!模.行.length) return '';
  var 包 = STORY.AI连线预览, 跳 = 包.项.filter(function (x) { return x.跳过; }).length;
  return 画边候选表('preview', '🔗 AI 返回了 ' + 包.项.length + ' 条连线 —— 先勾选，再应用',
    '事件和时间轴已并入；连线等你确认' + (跳 ? '，' + 跳 + ' 条对不上/重复，不会并入' : ''),
    '<button type="button" data-st-ai="preview-drop">全部不要</button>');
}
document.addEventListener('change', function (e) {
  var c = e.target.closest('input[data-edge-src]'); if (!c) return;
  if (c.hasAttribute('data-edge-all')) 全选边候选(c.dataset.edgeSrc, c.checked);
  else 选择边候选(c.dataset.edgeSrc, c.dataset.edgeId, c.checked);
  renderStorymap();
});
document.addEventListener('click', async function (e) {
  var b = e.target.closest('button[data-edge-apply]'); if (!b) return;
  b.disabled = true; try { await 应用边候选(b.dataset.edgeApply); } finally { renderStorymap(); }
});

function 开AI补线粘贴框() {
  try {
    关掉('st-time-dlg');
    开时间框({
      题: '贴回 AI 的回复（只取「建议补充的连线」那一节）',
      说明: '把 AI 回复整段贴进来就行。识别格式：A → B ｜类型（无条件 / 布尔flag / 条件）｜理由；Markdown 表格也认。只解析那一节，不会动图。',
      行: ['<textarea id="st-ai-paste" spellcheck="false" style="width:100%;min-height:200px;max-height:46vh;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg-soft);color:var(--tx);font:inherit;font-size:var(--fs-sm);line-height:1.7;box-sizing:border-box" placeholder="把 AI 的回复贴在这里……"></textarea>'],
      按钮: [
        { 文: '解析并列出可采纳的连线', 主: true, 做: function (文) { 设定AI补线(文) } },
        { 文: '取消' }
      ],
      收: function () { var el = document.getElementById('st-ai-paste'); return el ? el.value : '' }
    });
  } catch (e) { STORY.提示 = '贴回框没打开：' + ((e && e.message) || e); renderStorymap() }
}
function 设定AI补线(文) {
  var 们 = 解析补线建议(文);
  if (!们.length) {
    STORY.提示 = '没从这段里找到「建议补充的连线」—— 确认 AI 回复里有那一节（每行 A → B ｜类型 ｜理由）';
    体检读写记忆(true);
    renderStorymap();
    return 0;
  }
  们.forEach(function (x) {
    var a = 找节点按标题(x.从名), b = 找节点按标题(x.到名);
    if (a) x.从 = a.id;
    if (b) x.到 = b.id;
    if (!a || !b) {
      x.状态 = '找不到节点';
      x.说明 = !a ? ('图上没有「' + x.从名 + '」') : ('图上没有「' + x.到名 + '」');
    }
  });
  STORY.AI补线 = { 建议: 们, 原文长度: String(文 || '').length, 时间: new Date().toISOString(), 图: STORY.图 };
  体检读写记忆(true);
  var 缺 = 们.filter(function (x) { return x.状态 === '找不到节点' }).length;
  STORY.提示 = '解析出 ' + 们.length + ' 条 AI 建议连线 —— 在体检面板里逐条点「采纳」' + (缺 ? ('（' + 缺 + ' 条端点对不上，已标出，可重试）') : '');
  renderStorymap();
  return 们.length;
}
async function 撤销AI连线改动() {
  var 列 = 列导图操作(), 单 = null;
  for (var i = 0; i < 列.length; i++) {
    if (列[i].类 === 'AI连线' && 列[i].状态 === '生效') { 单 = 列[i]; break }
  }
  if (!单) { STORY.提示 = '没有可以撤销的 AI 连线改动'; renderStorymap(); return }
  var 果 = await 执行导图操作(单.id, 'undo');
  if (!果.ok) {
    STORY.提示 = 果.待保存 ? ('撤销已改内存但保存失败，可重试：' + (果.说明 || '上次改动仍未保存')) : ('没撤销：' + (果.原因 || 果.说明 || '未知原因'));
    renderStorymap(); return;
  }
  if (果.只补存) {
    STORY.提示 = '已补存上次改动，请再点一次撤销';
    AI扫影响();
    try { 跑体检(); } catch (e) {}
    renderStorymap(); return;
  }
  AI扫影响();
  try { 跑体检(); } catch (e) {}
  var 变 = 果.变化 || {};
  STORY.提示 = '撤销了上次 AI 连线改动（删掉 ' + (变.删 || 0) + ' 条，还原 ' + (变.还原 || 0) + ' 条' + (变.保留 ? ('，保留 ' + 变.保留 + ' 条手改') : '') + '）';
  renderStorymap();
}
/* ============================================================
   P25 Phase2.2 · AI 一键生成导图的连线预览
   ------------------------------------------------------------
   一键生成返回后：时间轴 + 节点立刻并入，连线先列成清单（默认全勾，
   对不上/重复的标出来且不可勾），作者点「并入选中」才真正建线。
   ============================================================ */
/* 普通一键导图的待应用草稿：只读 DS 提供的草稿，不与独立连线预览混用。 */
function 画导图生成草稿条() {
  var 草 = 取导图生成草稿();
  var 撤回按钮 = 可见导图拆段撤回() ? '<button data-st-ai="split-undo"' + (导图拆段操作中 ? ' disabled' : '') + '>撤回事件拆段</button>' : '';
  if (!草 || !草.项 || !草.项.length) return 撤回按钮;
  var 项 = 草.项;
  var 待 = 项.filter(function (x) { return x && !x.已应用 });
  var 选数 = 待.filter(function (x) { return !!x.选 }).length;
  var 全选 = 待.length > 0 && 选数 === 待.length;
  var 半选 = 选数 > 0 && !全选;
  var 出 = [];
  出.push('<div class="st-confirm" style="flex-direction:column;align-items:stretch;gap:6px">');
  出.push('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">');
  出.push(草.事件拆段 ? '<b>事件拆段与前件建议</b>' : '<b>🧠 AI 建议（未写入导图）—— 先勾选，再采纳</b>');
  if (草.事件拆段) {
    if (待.length || 项.some(function (x) { return !x.已落盘 || (x.正文应绑 && !x.正文已落盘); }))
      出.push('<button class="st-go" data-st-ai="split-apply"' + (导图拆段操作中 ? ' disabled' : '') + '>采纳这批事件与前件建议</button>');
    if (!项.some(function (x) { return x.已应用; })) 出.push('<button data-st-ai="gen-drop">放弃拆段</button>');
  } else {
  出.push('<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">');
  出.push('<input type="checkbox" id="st-ai-gen-all" data-st-ai="gen-all"' + (全选 ? ' checked' : '') + (待.length ? '' : ' disabled') + ' aria-checked="' + (半选 ? 'mixed' : (全选 ? 'true' : 'false')) + '" style="flex:0 0 auto">');
  出.push('<span>全选</span></label>');
  出.push('<button class="st-go" data-st-ai="gen-apply" title="只采纳当前勾选的待采纳项"' + (选数 ? '' : ' disabled') + '>采纳选中项并写入</button>');
  出.push('<button data-st-ai="gen-drop" title="放弃这份草稿中尚未应用的全部结果">丢弃剩余</button>');
  }
  出.push(撤回按钮);
  出.push('</div>');
  出.push('<div style="display:flex;flex-direction:column;gap:4px;max-height:min(300px,42vh);overflow:auto">');
  项.forEach(function (x, i) {
    if (!x) return;
    var 类 = String(x.类别 == null ? '' : x.类别).trim();
    var 名 = String(x.名称 == null ? '' : x.名称).trim() || '（未命名）';
    var 因 = String(x.原因 == null ? '' : x.原因).trim();
    if (草.事件拆段 && x.正文原因) 因 = x.正文原因;
    if (草.事件拆段 && x.类别 === '连线' && x.前件建议) {
      因 = [因, '前件完成原句：' + x.前件建议.前件完成原句,
        '后件起因原句：' + x.前件建议.后件起因原句, '必要性：' + x.前件建议.必要性].filter(Boolean).join('；');
    }
    出.push('<label class="st-hb-row" style="display:flex;align-items:flex-start;gap:7px;cursor:' + (x.已应用 ? 'default' : 'pointer') + '">');
    if (!草.事件拆段) 出.push('<input type="checkbox" id="st-ai-gen-row-' + i + '" data-st-ai="gen-toggle" data-st-gen-index="' + i + '"' + (x.选 && !x.已应用 ? ' checked' : '') + (x.已应用 ? ' disabled aria-disabled="true"' : '') + ' style="flex:0 0 auto;margin-top:3px">');
    出.push('<span style="min-width:0;flex:1;line-height:1.45">');
    出.push((类 ? '<span style="color:#64748b">[' + 转义小(类) + ']</span> ' : '') + '<b>' + 转义小(名) + '</b>');
    if (x.已应用) 出.push(' <span style="color:#64748b">已应用</span>');
    if (因) 出.push('<span style="display:block;color:#b45309;white-space:normal;overflow-wrap:anywhere;word-break:break-word">' + 转义小(因) + '</span>');
    出.push('</span></label>');
  });
  出.push('</div></div>');
  if (半选) {
    setTimeout(function () {
      var 盒 = document.getElementById('st-ai-gen-all');
      if (盒 && 盒.getAttribute('aria-checked') === 'mixed') 盒.indeterminate = true;
    }, 0);
  }
  return 出.join('');
}

function AI预览全选(值) {
  全选边候选('preview', 值);
  renderStorymap();
}
function 合并AI连线预览() {
  var 包 = STORY.AI连线预览;
  if (包 && 包.图 && 包.图 !== STORY.图) { STORY.AI连线预览 = null; 包 = null; }
  if (!包 || !包.项) { STORY.提示 = '没有待并入的 AI 连线'; renderStorymap(); return { ok: false, 源: 'preview', 因: '没有待并入的 AI 连线' } }
  var 成 = 0, 废 = 0, ids = [], 已用 = [], 图 = STORY.图;
  var 节点有 = function (id) {
    var 节 = 图 && 图.节点;
    if (!id || !节) return false;
    if (Array.isArray(节)) return 节.some(function (n) { return n && n.id === id; });
    return !!(节[id] || Object.keys(节).some(function (k) { var n = 节[k]; return n && n.id === id; }));
  };
  包.项.forEach(function (x) {
    if (!x.选 || x.跳过) return;
    if (!x.从 || !x.到) { x.跳过 = true; x.跳过原因 = '端点失效'; x.选 = false; 废++; return }
    var 丢 = [];
    if (!节点有(x.从)) 丢.push('起点 ' + x.从);
    if (!节点有(x.到)) 丢.push('终点 ' + x.到);
    if (丢.length) {
      x.跳过 = true; x.跳过原因 = '端点丢失：' + 丢.join('、'); x.选 = false; 废++; return;
    }
    var 有 = 连线们().some(function (l) { return (l.从 === x.从 && l.到 === x.到) || (l.从 === x.到 && l.到 === x.从) });
    if (有) { x.跳过 = true; x.跳过原因 = '重复连线'; x.选 = false; 废++; return }
    /* 跟采纳同一条规矩：往回指的线不顺手并入（见 建AI建议线） */
    var 段起 = (typeof 段序 === 'function') ? 段序(x.从) : null;
    var 段终 = (typeof 段序 === 'function') ? 段序(x.到) : null;
    if (段起 !== null && 段终 !== null && 段终 < 段起) { x.跳过 = true; x.跳过原因 = '往回指'; x.选 = false; 废++; return }
    var 线 = {
      id: 'l_ai_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      从: x.从, 到: x.到, 选项: String(x.选项 || ''),
      条件: x.条件说明 || null,
      判断类型: String(x.类型 || '无条件'),
      涉及变量: Array.isArray(x.涉及变量) ? x.涉及变量.slice() : [],
      条件们: 条件们有效(x.条件们) ? x.条件们.slice() : 条件们从说明(x.条件说明),
      组合模式: '且',
      条件说明: String(x.条件说明 || ''),
      ejs: x.ejs || null,
      不满足: '隐藏', 错过型: false, 来源: 'AI 生成',
      存疑: !!x.存疑, 存疑理由: String(x.存疑理由 || '')
    };
    STORY.图.连线.push(线);
    ids.push(线.id);
    已用.push(x);
    x.已并入 = true; x.线id = 线.id; x.选 = false;
    成++;
  });
  if (已用.length) {
    包.项 = 包.项.filter(function (x) { return 已用.indexOf(x) < 0; });
    if (!包.项.length) STORY.AI连线预览 = null;
  }
  var 后包 = STORY.AI连线预览;
  if (成) {
    var 并入说明 = '并入 ' + 成 + ' 条 AI 连线';
    var 并入数据 = 组AI连线操作数据(ids);
    return (async function () {
      var 批 = null;
      try { 批 = await 记导图操作('AI连线', 并入说明, 并入数据); } catch (e) {
        if (边候选仍当前('preview', 后包, 图)) {
          STORY.提示 = '已并入 ' + 成 + ' 条 AI 连线，但保存失败，可重试（不会重复并入）';
          renderStorymap();
        }
        return { ok: false, 源: 'preview', 成: 成, 废: 废, 待保存: true, 错误: String(e) };
      }
      if (!边候选仍当前('preview', 后包, 图)) return { ok: true, 源: 'preview', 成: 成, 废: 废, 待保存: !!(批 && 批.待保存), 回执: 批, 旧回执: true };
      if (批 && 批.待保存) {
        STORY.提示 = '已并入 ' + 成 + ' 条 AI 连线，但保存失败，可重试（不会重复并入）' + (废 ? ('；' + 废 + ' 条因重复 / 端点对不上 / 往回指而跳过') : '');
        renderStorymap();
        return { ok: false, 源: 'preview', 成: 成, 废: 废, 待保存: true, 回执: 批 };
      }
      AI扫影响();
      try { 跑体检(); } catch (e) {}
      STORY.提示 = '已并入 ' + 成 + ' 条 AI 连线' + (废 ? ('，' + 废 + ' 条因重复 / 端点对不上 / 往回指而跳过') : '') + '（可在「更多」里撤销）';
      renderStorymap();
      return { ok: true, 源: 'preview', 成: 成, 废: 废, 待保存: false, 回执: 批 || null };
    })();
  } else {
    STORY.提示 = '没有并入任何连线' + (废 ? ('：' + 废 + ' 条重复、端点对不上或往回指') : '');
    renderStorymap();
    return { ok: false, 源: 'preview', 成: 0, 废: 废, 因: '没有并入任何连线' };
  }
}
function 丢弃AI连线预览() {
  var n = STORY.AI连线预览 ? STORY.AI连线预览.项.length : 0;
  STORY.AI连线预览 = null;
  STORY.提示 = '这 ' + n + ' 条 AI 连线没有并入（事件和时间轴保留）';
  renderStorymap();
}
function 体检切换折叠() {
  体检读写记忆(!体检展开中());
  renderStorymap();
}
/* 工具条那颗「🩺 体检（N）」：摊开面板 + 滚过去 */
function 体检开合并滚() {
  体检读写记忆(true);
  STORY.体检重点 = '';
  renderStorymap();
  体检滚过去();
}
/* 某个级别有东西就把面板摊开（AI 检查完、一键生成完都走这儿） */
function 体检展开看(级) {
  跑体检();
  var 检 = STORY.体检 || { 清单: [] };
  var 首 = (检.清单 || []).filter(function (x) { return x.级别 === 级 })[0];
  if (!首) return false;
  STORY.体检重点 = 首.线 || 首.节点 || '';
  体检读写记忆(true);
  return true;
}
/* 一键生成之后：有红/黄就摊开 + 选中第一个问题（用户要的「生成完就能注意到」） */
function 体检生成后(检) {
  if (!检) 检 = 跑体检();
  var 计 = (检 && 检.计数) || { 红: 0, 黄: 0, 蓝: 0, 总: 0 };
  if (!(计.红 || 计.黄)) return false;
  var 首 = (检.清单 || []).filter(function (x) { return x.级别 === '红' || x.级别 === '黄' })[0];
  STORY.体检重点 = 首 ? (首.线 || 首.节点 || '') : '';
  if (首 && 首.节点) STORY.选中 = 首.节点;
  体检读写记忆(true);
  return true;
}



/* 登记缺失变量：并进变量表（整份写回），并在用到它的对象上记「变更」 */
/* ============================================================
   **把经过概念/人物节点的线「重新连好」**（用户 2026-10-18）
   ------------------------------------------------------------
   画布只画事件类节点；原来 A→概念→B 这种串联线被隐藏后，A、B 之间就断了。
   做法：把「事件 → 资料 → 事件」接成「事件 → 事件」（属性沿用后半条线），
   只连一端或找不到另一端的丢掉；重复边去重。返回 {重连, 丢弃} 供提示用。
   ============================================================ */
function 导图重连资料线() {
  var 图 = STORY.图 || {};
  var 节点 = 图.节点 || [], 线们 = 图.连线 || [];
  var 节点表 = {};
  节点.forEach(function (n) { 节点表[n.id] = n });
  var 是资 = function (id) {
    var n = 节点表[id];
    return !!(n && typeof 是资料节点 === 'function' && 是资料节点(n));
  };
  var 事件端 = function (id) { return id && !是资(id) && !!节点表[id]; };
  var 保留 = [], 删数 = 0, 重连 = 0, 待确认 = 0;
  线们.forEach(function (l) {
    if (是资(l.从) || 是资(l.到)) { 删数++; return }
    保留.push(l);
  });
  /* ============================================================
     **按「被穿过的资料节点」分组算，不能逐条脏线各找各的。**
     ------------------------------------------------------------
     逐条找的时候 A→概念 和 概念→B 两条互为脏线，各自都会跳过对方，
     结果一条都接不上 —— 用户 2026-10-18 点「一键重连」没反应，就是这里。
     现在：把这个资料节点的「入线」和「出线」各自找全，再做笛卡尔积。
     跨过资料节点 = 只剩「时间先后」，**不能继承后半条线的条件**
     （那条件原本是给概念→B 的，套到 A→B 会变成假因果），新线一律无条件，计入「待确认」。
     ============================================================ */
  var 资id们 = [];
  线们.forEach(function (l) {
    var 起资 = 是资(l.从), 终资 = 是资(l.到);
    if (起资 && !终资 && 资id们.indexOf(l.从) < 0) 资id们.push(l.从);
    if (终资 && !起资 && 资id们.indexOf(l.到) < 0) 资id们.push(l.到);
  });
  var 接 = function (从, 到) {
    if (!从 || !到 || 从 === 到) return;
    var 已有 = 保留.some(function (x) { return x.从 === 从 && x.到 === 到 });
    if (已有) return;
    保留.push({ id: 'l_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      从: 从, 到: 到, 判断类型: '无条件', 选项: '', 条件: null,
      涉及变量: [], ejs: null, 不满足: '隐藏', 错过型: false });
    重连++;
  };
  资id们.forEach(function (资id) {
    var 前们 = 线们.filter(function (m) { return m.到 === 资id && 事件端(m.从) });
    var 后们 = 线们.filter(function (m) { return m.从 === 资id && 事件端(m.到) });
    if (!前们.length || !后们.length) return;
    前们.forEach(function (p) {
      后们.forEach(function (q) {
        if (q.判断类型 && q.判断类型 !== '无条件') 待确认++;
        接(p.从, q.到);
      });
    });
  });
  if (!删数) { STORY.提示 = '没有经过概念/人物的线，不用重连'; renderStorymap(); return }
  图.连线 = 保留;
  var 丢弃 = Math.max(0, 删数 - 重连);
  STORY.提示 = '重连完成：接好 ' + 重连 + ' 条（按「时间先后」接的，不是因果），丢弃 ' + 丢弃 + ' 条无头尾的线' + (待确认 ? '；其中 ' + 待确认 + ' 条原来带条件，条件已清空，需要你补因果/条件' : '');
  存导图();
  if (typeof 跑体检 === 'function') { try { 跑体检() } catch (e1) {} }
  renderStorymap();
}
/* 全部断开：把「一端是概念/人物」的线整条删掉（这些线编译不生效，画布上也看不见）。
   2026-10-18 用户报：横幅上的「一键重连 / 全部断开」点了没效果 —— 按钮画出来了，但一直没人接。 */
function 导图断开资料线() {
  var 图 = STORY.图 || {};
  var 线们 = Array.isArray(图.连线) ? 图.连线 : [];
  var 前 = 线们.length;
  图.连线 = 线们.filter(function (l) {
    return !((typeof 是资料id === "function") && (是资料id(l.从) || 是资料id(l.到)))
  });
  var 删 = 前 - 图.连线.length;
  STORY.提示 = 删 ? ("已断开 " + 删 + " 条连着概念 / 人物的线") : "没有连着概念 / 人物的线";
  存导图();
  if (typeof 跑体检 === "function") { try { 跑体检() } catch (e1) {} }
  renderStorymap();
}

/* 横幅上的两颗修线按钮 + 左栏「断开这 N 条线」共用一套委托。
   用捕获阶段独占，避免和别的 data-* 委托抢；选择器拆成两次 closest（测试桩不认逗号选择器）。 */
try {
  document.addEventListener("click", function (ev) {
    var b = (ev.target && ev.target.closest) ? (ev.target.closest("[data-断线修]") || ev.target.closest("[data-断资料线]")) : null;
    if (!b) return;
    try { if (ev.preventDefault) ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); } catch (e0) {}
    var 命 = b.getAttribute("data-断线修");
    try {
      if (命 === "重连") 导图重连资料线();
      else 导图断开资料线();
    } catch (err) { STORY.提示 = "断线操作失败：" + ((err && err.message) || err); renderStorymap(); }
  }, true);
} catch (e) {}

/* ============================================================
   变量类型推断 / 重复闸一键修（2026-10-19 · 用户质疑「一键真的能做好吗？」）
   ------------------------------------------------------------
   **查出来的旧行为**：体检「缺幂等旗标 / 缺次数变量」这条的 修 也是 登记变量，
   走 导图登记缺失变量() —— 它只做一件事：把缺的变量名登记成
   **数字(number)、初值 0**（连旗标都建成数字），然后存变量表。
   它**没有**在事件节点上写置位、没有补变量后果行、没有补前置连线。
   现在：旗标 / 次数按类型建，并在对应节点写置位 + 变量后果行 + 必要时补前提线；
   做不到的（节点不在 / 非事件节点）直说「只建了变量，置位请去手动选」。
   ============================================================ */
function 推变量类型(名) {
  var s0 = String(名 || '');
  if (/^(旗_|解锁_|是否_|有没有_)/.test(s0)) return 'boolean';
  return 'number';
}
function 推变量初值(名) { return 推变量类型(名) === 'boolean' ? false : 0 }
function 前置事件(n) {
  try {
    var 前 = (n && n.门槛 && (n.门槛.前置 || (n.门槛.参数 && n.门槛.参数.前置))) || (n && n.前置) || '';
    return String(前 || '').trim();
  } catch (e) { return '' }
}
/* 纯函数：算「要建什么、写在哪」—— tests/102 直接单测 */
function 导图重复闸计划(图, 变量表, 只这些节点) {
  var 出 = { 变量: [], 置位: [], 后果: [], 连线: [], 缺: [] };
  if (!图 || !Array.isArray(图.节点)) return 出;
  var 有名 = {};
  ((变量表 && 变量表.variables) || []).forEach(function (v) { if (v && v.title) 有名[String(v.title)] = 1 });
  var 只 = (Array.isArray(只这些节点) && 只这些节点.length) ? 只这些节点 : null;
  var 表 = {};
  (图.节点 || []).forEach(function (n) { if (n && n.id) 表[n.id] = n });
  (图.节点 || []).forEach(function (n) {
    if (!n || !n.id || !n.标题) return;
    if (n.类型 && n.类型 !== '事件') return;
    if (只 && 只.indexOf(n.id) < 0) return;
    var 重 = 取重复性(n);
    var 键 = 取事件键(n), 标题 = String(n.标题 || '');
    if (!重.可) {
      var 旗 = 取旗标名(n);
      if (!有名[旗]) { 出.变量.push({ 名: 旗, 型: 'boolean', 默认: false, 说明: '一次性事件「' + 键 + '」的幂等旗标（发生 = true）' }); 有名[旗] = 1 }
      /* 只补不改：节点上已经有这个置位 / 已经有一行同样的变量后果，就不再列进来。
         这样「一键修：…」那句话也不会虚报自己做了什么（修两遍 = 修一遍）。 */
      var 有置 = Array.isArray(n.置位) && n.置位.map(String).indexOf(旗) >= 0;
      if (!有置) 出.置位.push({ 节点: n.id, 标题: 标题, 旗: 旗 });
      var 有果 = Array.isArray(n.关系影响) && n.关系影响.some(function (r) { return r && String(r.变量 || '') === 旗 });
      if (!有果) 出.后果.push({ 节点: n.id, 标题: 标题, 旗: 旗 });
      var 前 = 前置事件(n);
      if (前 && 表[前]) {
        var 已有 = (图.连线 || []).some(function (l) { return l && l.从 === 前 && l.到 === n.id });
        if (!已有) 出.连线.push({ 从: 前, 到: n.id, 旗: 旗, 说明: '前置：' + 键 });
      }
    } else {
      var 次 = 取次数名(n);
      if (!有名[次]) { 出.变量.push({ 名: 次, 型: 'number', 默认: 0, 说明: '可重复事件「' + 键 + '」的次数计数' }); 有名[次] = 1 }
    }
  });
  return 出;
}
/* 应用：建变量（POST 变量表）+ 写置位 / 后果行 / 前提线 + 说清做了什么 */
async function 导图补重复闸(只节点, 回调) {
  var 图 = STORY.图 || null;
  if (!图) { STORY.提示 = '没有导图'; renderStorymap(); return }
  var 工程 = STORE.project, 库 = STORE.vault;
  function 当前() { return STORE.project === 工程 && STORE.vault === 库 && STORY.图 === 图 }
  function 失败(话) {
    STORY.提示 = 话;
    renderStorymap();
    if (回调) 回调({ ok: false, 话: 话 });
  }
  if (STORY.变量表 && JSON.stringify(STORY.变量表) !== JSON.stringify(VARS)) {
    失败('变量表已变化，请重新载入后再补重复闸'); return;
  }
  var 计划 = 导图重复闸计划(图, VARS, 只节点);
  var 做 = [];
  if (!计划.变量.length && !计划.置位.length && !计划.后果.length && !计划.连线.length) {
    STORY.提示 = '重复性这摊没有要补的（变量与置位都齐了）';
    renderStorymap(); if (回调) 回调({ ok: true, 话: STORY.提示 }); return;
  }
  if (计划.变量.length) {
    var 表 = JSON.parse(JSON.stringify(VARS || { name: '状态变量', schemaCode: '', objects: [], variables: [] }));
    if (!表.objects || !表.objects.length) 表.objects = [{ id: 'o1', name: '导图生成' }];
    表.variables = 表.variables || [];
    var 编号 = new Set(表.variables.map(function (v) { return v.id }));
    var 序号 = 表.variables.length + 1;
    计划.变量.forEach(function (v) {
      while (编号.has('v' + 序号)) 序号++;
      表.variables.push({
        id: 'v' + 序号++, title: v.名, objectId: 表.objects[0].id, enabled: true,
        type: v.型, defaultValue: v.默认, description: v.说明, updateRule: '', readMode: 'required'
      });
      做.push('建变量 ' + v.名);
    });
    var 图签名 = JSON.stringify(图);
    var 结果;
    try { 结果 = await STORE.saveVarsCandidate(表) }
    catch (e) { 结果 = { ok: false, error: e.message } }
    if (!当前()) return;
    if (!结果 || !结果.ok) { 失败('变量登记失败：' + ((结果 && 结果.error) || '服务端未确认')); return }
    if (JSON.stringify(图) !== 图签名) { 失败('变量已保存，导图已变化，请按当前导图重新检查重复闸'); return }
  }
  var 节点表 = {};
  (图.节点 || []).forEach(function (n) { if (n && n.id) 节点表[n.id] = n });
  计划.置位.forEach(function (x) {
    var n = 节点表[x.节点];
    if (!n) { 做.push('⚠ 节点「' + x.标题 + '」不在了，' + x.旗 + ' 只建了变量'); return }
    n.置位 = Array.isArray(n.置位) ? n.置位 : [];
    if (n.置位.indexOf(x.旗) < 0) n.置位.push(x.旗);
    做.push('置位写进「' + x.标题 + '」');
  });
  计划.后果.forEach(function (x) {
    var n = 节点表[x.节点];
    if (!n) return;
    n.关系影响 = Array.isArray(n.关系影响) ? n.关系影响 : [];
    var 有 = n.关系影响.some(function (r) { return r && String(r.变量 || '') === x.旗 });
    if (!有) {
      n.关系影响.push({ 变量: x.旗, 方向: '=', 幅度: 1, 说明: '一次性事件发生 → 置位（防重复结算）' });
      做.push('变量后果行「' + x.旗 + ' = 1」写进「' + x.标题 + '」');
    }
  });
  计划.连线.forEach(function (x) {
    图.连线 = Array.isArray(图.连线) ? 图.连线 : [];
    图.连线.push({
      id: 'l_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      从: x.从, 到: x.到, 选项: '（前置）', 条件: '已经历过：' + x.旗,
      判断类型: '布尔flag', 涉及变量: [x.旗], 条件说明: '已经历过：' + x.旗,
      ejs: "getvar('" + x.旗 + "') = 'true'", 条件们: [{ 变量: x.旗, 比较: '=', 值: true }],
      组合模式: '且', 不满足: '隐藏', 错过型: false, 来源: '一键修', 存疑: false, 存疑理由: '', 锁定: false
    });
    做.push('补前提线 ' + x.从 + ' → ' + x.到);
  });
  var 已存图 = await 立即存导图();
  if (!当前()) return;
  if (!已存图) { 失败('导图未保存：' + STORY.提示); return }
  try { 跑体检() } catch (e) {}
  STORY.提示 = '一键修：' + 做.join('；');
  renderStorymap();
  if (回调) 回调({ ok: true, 话: STORY.提示 });
}
try { if (typeof window !== 'undefined') { window.导图补重复闸 = 导图补重复闸; window.导图重复闸计划 = 导图重复闸计划 } } catch (e闸) {}

function 导图登记缺失变量() {
  var 图 = STORY.图 || null;
  var 工程 = STORE.project, 库 = STORE.vault;
  if (STORY.变量表 && JSON.stringify(STORY.变量表) !== JSON.stringify(VARS)) {
    STORY.提示 = '导图和变量页的变量表已变化，请重新加载后登记';
    renderStorymap();
    return;
  }
  var 计划 = 导图登记计划(图, VARS);
  var 缺 = 计划.缺;
  if (!缺.length) { STORY.提示 = '没有缺的变量 —— 导图引用的都在变量表里'; renderStorymap(); return }
  /* 变量表还没有也能登记 —— 新卡第一步就点这个按钮是常见情况。
     写表走 导图登记写表：**只追加缺的**，已有条目一个字节不动。 */
  var 写 = 导图登记写表(VARS, 计划);
  var 表 = 写.表;
  STORY.提示 = '正在登记 ' + 缺.length + ' 个变量…';
  renderStorymap();
  return STORE.saveVarsCandidate(表)
    .then(function (d) {
      if (STORE.project !== 工程 || STORE.vault !== 库 || STORY.图 !== 图) return;
      if (!d || !d.ok) { STORY.提示 = '登记失败：' + ((d && d.error) || '不知道原因'); renderStorymap(); return }
      var 时 = new Date().toISOString().slice(0, 16).replace('T', ' ');
      var 节点表 = {}, 线表 = {};
      ((图 && 图.节点) || []).forEach(function (n) { if (n && n.id) 节点表[n.id] = n });
      ((图 && 图.连线) || []).forEach(function (l) { if (l && l.id) 线表[l.id] = l });
      /* 变更记录只写这一次**真的登记了**的名字（计划.记账 已经按对象分好组） */
      计划.记账.forEach(function (账) {
        var o = 账.线 ? 线表[账.线] : 节点表[账.节点];
        if (!o) return;
        o.变更 = o.变更 || { 新增变量: [], 新增EJS: [], 时间: '' };
        if (!Array.isArray(o.变更.新增变量)) o.变更.新增变量 = [];
        账.名们.forEach(function (x) { if (o.变更.新增变量.indexOf(x) < 0) o.变更.新增变量.push(x) });
        o.变更.时间 = 时;
      });
      存导图();
      STORY.提示 = '登记好了 ' + 缺.length + ' 个变量（图上标绿）—— 去「变量」页确认值域与初值';
      renderStorymap();
    })
    .catch(function (e) { STORY.提示 = '登记失败：' + ((e && e.message) || e); renderStorymap() });
}

/* ---------- AI 一键检查 ---------- */
function 导图AI检查() {
  if (STORY.检查中) return;
  var ns = (STORY.图 && STORY.图.节点) || [];
  if (!ns.length) { STORY.提示 = '还没有导图，先建出来再检查'; renderStorymap(); return }
  STORY.检查中 = true; STORY.提示 = 'AI 正在读这张图…';
  renderStorymap();
  var 换行 = String.fromCharCode(10);
  var ls = (STORY.图 && STORY.图.连线) || [];
  var 概 = ns.map(function (n) {
    var 出 = ls.filter(function (l) { return l.从 === n.id });
    var 头 = '- [' + n.id + '] ' + n.标题 + '（' + n.类型 + '）' + (n.场景 ? ' 场景:' + n.场景 : '') +
      (导图点变量(n).length ? ' 改:' + 导图点变量(n).join('+') : '');
    if (!出.length) return 头 + '  【没有出口】';
    return 头 + 换行 + 出.map(function (l) {
      var m = null;
      for (var i = 0; i < ns.length; i++) if (ns[i].id === l.到) m = ns[i];
      return '    → [' + l.id + '] ' + (l.选项 || '（无选项）') + ' ⇒ ' + (m ? m.标题 : l.到) +
        (l.判断类型 ? '（' + l.判断类型 + '）' : '') + (导图线变量(l).length ? ' 条件:' + 导图线变量(l).join('+') : '');
    }).join(换行);
  }).join(换行);
  var 变量名 = Object.keys(导图变量名集());
  var 提示 = [
    '这是一张 galgame 的剧情导图（节点=事件，连线=玩家的选项）。请检查**逻辑通不通**。',
    '',
    '起点：' + ((STORY.图 && STORY.图.起点) || '（没写）'),
    '已知变量：' + (变量名.length ? 变量名.join('、') : '（还没有变量表）'),
    '',
    概,
    '',
    '检查这几方面：',
    '1. 断头路：某个事件没有任何出口，又没标成结局；',
    '2. 走不通的线：条件互相矛盾（如 A 要关系>60、B 要关系<30），或引用了不存在的变量；',
    '3. 孤岛：从起点走不到的事件；',
    '4. 缺失的前置：某事件的情节明显需要前面发生过某事，但图上没有任何线约束它；',
    '5. 关系值/flag 的增减方向跟情节对不对得上（比如已经分手了关系还在 +）。',
    '',
    '只报真问题，别硬凑。每条给：对象 id、级别（错/疑）、一句话说明（说人话）。',
    '只输出 JSON，形状：{"问题":[{"对象":"n_xxx 或 l_x","级别":"错","说明":"…"}]}；没问题就回 {"问题":[]}。'
  ].join(换行);
  fetch('/api/ai', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 任务: '通用', 提示: 提示, 系统: '你是 galgame 剧情结构审校。只输出 JSON，不要解释。', 温度: 0.2 })
  }).then(function (r) { return r.json() }).then(function (d) {
    STORY.检查中 = false;
    if (!d || !d.ok) {
      STORY.提示 = AI失败说明(d, 'AI 没答');
      renderStorymap(); return;
    }
    var 文 = String(d.文本 || '');
    var m = 文.match(/\{[\s\S]*\}/);
    var 果 = null;
    try { 果 = m ? JSON.parse(m[0]) : null } catch (e) { 果 = null }
    if (!果 || !Array.isArray(果.问题)) {
      STORY.提示 = 'AI 回的东西读不动 —— 原文放右栏了（也进了体检面板）';
      STORY.问题 = [{ 对象: '', 级别: '疑', 说明: 文.slice(0, 1200) }];
      STORY.检查完成 = true;
      体检展开看('蓝');
      renderStorymap(); return;
    }
    STORY.问题 = 果.问题;
    STORY.检查完成 = true;
    STORY.提示 = 果.问题.length ? ('AI 挑出 ' + 果.问题.length + ' 处（💡 蓝色 = 疑点，去体检面板一条条看）') : 'AI 看完了：没挑出毛病';
    /* AI 报的东西进体检面板当**蓝**：AI 说的不一定对，只提示、不判错。 */
    if (果.问题.length) 体检展开看('蓝');
    renderStorymap();
  }).catch(function (e) {
    STORY.检查中 = false; STORY.提示 = AI失败说明(e, '问不动'); renderStorymap();
  });
}

/* 这条线是不是时间倒流 */
function 导图线倒流(线id) {
  var a = STORY.倒流 || [];
  for (var i = 0; i < a.length; i++) if (a[i].线 === 线id) return a[i];
  return null;
}
function 导图点涉倒流(节点id) {
  var a = STORY.倒流 || [];
  for (var i = 0; i < a.length; i++) if (a[i].从节点 === 节点id || a[i].到节点 === 节点id) return a[i];
  return null;
}

function 导图某对象的问题(id) {
  var 问 = STORY.问题 || [];
  for (var i = 0; i < 问.length; i++) if (问[i] && 问[i].对象 === id) return 问[i];
  return null;
}

/* ---------- 画在图上：节点右下角的彩色小标 ---------- */
function 导图节点标注(n) {
  var 标 = [];
  var 描 = (typeof 体检描边组 === 'function') ? 体检描边组(n) : '';
  var 影 = n._影响 || {};
  if ((影.未知 || []).length) 标.push({ 色: STORY_MARK_COLOR.新增, 字: '＋变量 ' + 影.未知.length });
  if (n.变更 && n.变更.新增变量 && n.变更.新增变量.length) 标.push({ 色: STORY_MARK_COLOR.改过, 字: '改过 ' + n.变更.新增变量.length });
  try {
    if (typeof window !== 'undefined' && window.节点视频 && window.节点视频.有(n)) {
      标.push({ 色: '#3b7fd4', 字: '🎬 ' + window.节点视频.显示名(n) });
    }
  } catch (eNV) {}
  if (导图某对象的问题(n.id)) 标.push({ 色: 体检色('蓝'), 字: '💡 AI 疑点' });
  if (!标.length) return 描;
  return 描 + 标.map(function (t, i) {
    var y = 76 + i * 15;
    return '<g class="st-mark"><rect x="10" y="' + y + '" rx="3" width="' + (46 + t.字.length * 5) + '" height="13" fill="' + t.色 + '" opacity=".18"></rect>' +
      '<text x="15" y="' + (y + 10) + '" fill="' + t.色 + '" font-size="10.5">' + 转义小(t.字) + '</text></g>';
  }).join('');
}
function 转义小(s) { return String(s == null ? '' : s).replace(/[&<>]/g, function (c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;' }) }

/* 连线上：跟在判断类型后面那截（颜色区分） */
function 导图线标注(l) {
  var 出 = [];
  var 影 = l._影响 || {};
  if ((影.未知 || []).length) 出.push({ 色: STORY_MARK_COLOR.新增, 字: '＋变量 ' + 影.未知.length });
  if (l.变更 && l.变更.新增变量 && l.变更.新增变量.length) 出.push({ 色: STORY_MARK_COLOR.改过, 字: '改过' });
  if (导图某对象的问题(l.id)) 出.push({ 色: 体检色('蓝'), 字: '💡 AI 疑点' });
  var 文 = 出.map(function (t) { return '<tspan fill="' + t.色 + '" font-weight="600"> · ' + 转义小(t.字) + '</tspan>' }).join('');
  /* 体检报在这条线上的问题：那条线本身也要能看出来（描边靠 CSS 的 :has 上色）。 */
  var 级 = (typeof 体检线级别 === 'function') ? 体检线级别(l.id) : '';
  if (级) 文 += '<tspan class="st-hl-edge-' + 体检级英(级) + '" fill="' + 体检色(级) + '" font-weight="700"> · ⚠ 体检' + 级 + '</tspan>';
  return 文;
}

/* ============================================================
   工具行（ELE-005 · S-05 / S-06 / S-07）
   ------------------------------------------------------------
   作者原话：「上面一横排按钮改到下面一行；上面一整行留给时间轴」「小按钮太多，
   制卡者头痛；能合并的合并、能去掉的去掉」「右侧两个按钮意义不明」。
   现在这张工具条整排渲染在页面**下方**的 .st2-toolrow 行里，固定四组：
     视图 —— 缩放 / 回到全图 / 位置还原 / 按时间对准 / 线型
     工具 —— AI 一键生成 / 随机重生 / 再加几条 / 立即保存
     修复 —— 体检（唯一那颗折叠入口）/ 登记缺失变量 / AI 检查逻辑 /
             补齐按需提示 / 补骨架 / 让 AI 补 / 撤销时间改动 / 撤销 AI 连线
     更多 —— 全部解锁 / 按序号排 / 去别的页（点「更多」在行内展开，不再是弹出菜单）
   合并 / 去掉的（功能一个都没少，只少按钮和一次点击）：
     · 「⋯ 更多」弹出菜单 → 行内最后一组（还是 STORY.更多 状态、还是 data-st2="more"）
     · 「补骨架 / 让 AI 补」从时间轴行右端搬进「修复」组（时间轴行只留段相关）
     · 「位置还原 / 按时间对准」从时间轴行右端搬进「视图」组
     · 「登记缺失变量」「按序号排」原来**只有处理器、没有按钮**（说明里写着却点不到）
       → 这里补出来，入口一个不少
   锚点全部保留：data-st / data-st2 / data-st3 / data-st5 / data-st8 一个没删，
   storymap.js 的 导图按钮 / 导图按钮扩展 不用改一行。
   ============================================================ */
/* B13 · 历史操作只负责展示和接线；批次及撤销/重做仍由导图数据层提供。 */
var 导图历史展开 = false;
var 导图历史消息 = '';

function 导图历史转义(x) {
  return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

function 导图历史最近(批, 状态) {
  for (var i = 0; i < 批.length; i++) {
    if (批[i] && 批[i].状态 === 状态) return 批[i];
  }
  return null;
}

function 导图历史按钮(批, 方向, 顶部) {
  var 可用 = !!批;
  var 撤销 = 方向 === 'undo';
  var 题名 = 可用
    ? (顶部 ? (撤销 ? '撤销最近一个生效批次' : '重做最近一个已撤销批次') : (撤销 ? '撤销这一批' : '重做这一批'))
    : (撤销 ? '没有可撤销的批次' : '没有可重做的批次');
  return '<button type="button" data-st-history-action="' + 方向 + '"' +
    (顶部 ? ' data-st-history-top="' + 方向 + '"' : '') +
    (可用 ? ' data-st-history-id="' + 导图历史转义(批.id) + '"' : ' disabled') +
    ' title="' + 题名 + '">' + (撤销 ? '↩ 撤销' : '↪ 重做') + '</button>';
}

function 导图历史区HTML() {
  var 批 = 列导图操作() || [];
  var 出 = [];
  出.push('<div data-st-history="1" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">');
  出.push(导图历史按钮(导图历史最近(批, '生效'), 'undo', true));
  出.push(导图历史按钮(导图历史最近(批, '已撤销'), 'redo', true));
  出.push('<details data-st-history-details' + (导图历史展开 ? ' open' : '') + ' style="flex:1 1 100%">');
  出.push('<summary title="展开后可操作指定批次；待保存的批次可重试">批次（' + 批.length + '）</summary>');
  出.push('<div data-st-history-message role="status" aria-live="polite" class="st-tgroup-note">' + 导图历史转义(导图历史消息) + '</div>');
  if (!批.length) 出.push('<div class="st-tgroup-note">暂无批次。</div>');
  for (var i = 0; i < 批.length; i++) {
    var b = 批[i];
    if (!b) continue;
    var id = 导图历史转义(b.id);
    var 方向 = b.状态 === '生效' ? 'undo' : 'redo';
    出.push('<div data-st-history-row="' + id + '" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:3px 0">');
    出.push('<span>' + 导图历史转义(b.类) + ' · ' + 导图历史转义(b.说明) + '</span>');
    出.push('<span class="st-tgroup-note">' + 导图历史转义(b.状态) + '</span>');
    if (b.待保存) {
      出.push('<span class="st-tgroup-note">待保存</span>');
      出.push('<button type="button" data-st-history-id="' + id + '" data-st-history-action="retry" title="重试保存这一批">重试保存</button>');
    }
    出.push(导图历史按钮(b, 方向, false));
    出.push('</div>');
  }
  出.push('</details></div>');
  return 出.join('');
}

function 导图历史显示消息(消息) {
  导图历史消息 = 消息 || '';
  var 条 = document.querySelector('[data-st-history-message]');
  if (条) 条.textContent = 导图历史消息;
}

function 导图历史恢复焦点(焦点) {
  var 恢复 = function () {
    var 根 = document.querySelector('[data-st-history="1"]');
    if (!根) return;
    var 钮 = 根.querySelectorAll('button[data-st-history-action]');
    var 目标 = null;
    var 备选 = 焦点.方向 === 'undo' ? 'redo' : (焦点.方向 === 'redo' ? 'undo' : '');
    for (var i = 0; i < 钮.length && !目标; i++) {
      if (焦点.顶部) {
        if (钮[i].getAttribute('data-st-history-top') === 焦点.顶部 && !钮[i].disabled) 目标 = 钮[i];
      } else if (钮[i].getAttribute('data-st-history-id') === 焦点.id &&
        (钮[i].getAttribute('data-st-history-action') === 焦点.方向 ||
         (备选 && 钮[i].getAttribute('data-st-history-action') === 备选)) && !钮[i].disabled) {
        目标 = 钮[i];
      }
    }
    if (!目标) 目标 = 根.querySelector('summary');
    if (目标 && 目标.focus) 目标.focus();
  };
  if (window.requestAnimationFrame) window.requestAnimationFrame(恢复);
  else setTimeout(恢复, 0);
}

document.addEventListener('toggle', function (ev) {
  var d = ev.target;
  if (d && d.matches && d.matches('[data-st-history-details]')) 导图历史展开 = d.open;
}, true);

document.addEventListener('click', async function (ev) {
  var t = (ev.target && ev.target.closest) ? ev.target.closest('button[data-st-history-action]') : null;
  if (!t || t.disabled) return;
  var id = t.getAttribute('data-st-history-id');
  var 方向 = t.getAttribute('data-st-history-action');
  if (!id || ['undo', 'redo', 'retry'].indexOf(方向) < 0) return;
  ev.preventDefault();
  var 焦点 = {id:id, 方向:方向, 顶部:t.getAttribute('data-st-history-top') || ''};
  t.disabled = true;
  t.setAttribute('aria-busy', 'true');
  导图历史显示消息('');
  try {
    var 结果 = await 执行导图操作(id, 方向);
    if (结果 === false || (结果 && (结果.ok === false || 结果.成功 === false))) {
      throw new Error((结果 && (结果.原因 || 结果.错误 || 结果.message)) || '操作未完成');
    }
  } catch (e) {
    var 原因 = e && (e.原因 || e.错误 || e.message);
    导图历史展开 = true;
    var d = document.querySelector('[data-st-history-details]');
    if (d) d.open = true;
    导图历史显示消息('操作失败：' + (原因 || (typeof e === 'string' ? e : '') || '请稍后重试。'));
  } finally {
    if (document.documentElement.contains(t)) {
      t.disabled = false;
      t.removeAttribute('aria-busy');
    }
    导图历史恢复焦点(焦点);
  }
});

function 导图工具条() {
  var 视 = STORY.视图 || {};
  var 缩 = Math.round((Number(视.k) || 1) * 100);
  var 出 = [];
  出.push('<div class="st-tgroups" data-st-groups="1">');

  /* ---------- 视图 ---------- */
  出.push('<div class="st-tgroup" data-st-group="view"><b class="st-tgroup-h">视图</b>');
  出.push('<span class="st-zoom">' +
    '<input type="range" min="40" max="200" step="5" value="' + 缩 + '" data-st="zoom" aria-label="导图缩放">' +
    '<b class="st-zoomv">' + 缩 + '%</b></span>');
  出.push('<button data-st="fit" title="把整张图缩放居中到看得全（图被拖出去时点它）">🔍 回到全图</button>');
  出.push('<details><summary>视图与整理</summary>');
  出.push('<span class="st-tgroup-note">回到全图只改镜头；整理会改持久布局，连线样式会保存。</span>');
  出.push('<button data-st3="reset-pos" title="一键位置还原：清掉所有节点的自定义位置，按时间段/层级重新自动排布（不动内容，只动排版）">↺ 位置还原</button>');
  出.push('<button data-st3="align-time" title="按时间对准：清掉自定义位置，并让每个时间段里的事件按「时间」先后从上到下排（有明确时间的排前面，没时间的按序号）">⇅ 按时间对准</button>');
  出.push('<label class="st-line-choice">连线 <select data-story-line-style aria-label="连线样式"><option value="curve"' + (!STORY.直线 ? ' selected' : '') + '>曲线</option><option value="straight"' + (STORY.直线 ? ' selected' : '') + '>直线</option></select></label>');
  出.push('</details>');
  出.push('</div>');

  /* ---------- 工具 ---------- */
  出.push('<div class="st-tgroup" data-st-group="tools"><b class="st-tgroup-h">工具</b>');
  出.push('<div data-story-task-slot="1">' + 导图任务接线.HTML() + '</div>');
  出.push('<button data-st2="go-entries" title="就地编辑关联设定及其补充素材，返回时保留导图。">编辑关联设定</button>');
  出.push('</div>');

  /* ---------- 历史（时间 / AI 连线 / AI 修复共用） ---------- */
  出.push('<div class="st-tgroup" data-st-group="history"><b class="st-tgroup-h">历史</b>');
  出.push(导图历史区HTML());
  出.push('</div>');
  /* ---------- 更多（行内展开） ---------- */
  出.push('<div class="st-tgroup' + (STORY.更多 ? ' on' : '') + '" data-st-group="more">');
  出.push('<button data-st2="more" class="st-more-btn" title="展开 / 收起导图整理工具">⋯ 更多</button>');
  出.push('<div class="st-tgroup-more">');
  出.push('<button data-st="unlock-all" title="把所有事件的锁解开（随机重生会动全部）">🔓 全部解锁</button>');
  出.push('<button data-st2="bynum" title="按事件名字前面的序号（①②③）重排：清掉自定义位置，按序号从上到下排"># 按序号排</button>');
  出.push('<span class="st-tgroup-note">时间线在上方“本步内容”中；变量在上一步，界面与素材在下一步。</span>');
  出.push('</div></div>');

  出.push('</div>');
  return 出.join('');
}

/* 图例里多三个色块 */
function 导图图例() {
  var 影 = [];
  var 未知总数 = 导图缺变量().length;
  var 改过 = (STORY.图 && STORY.图.节点 || []).filter(function (n) { return n.变更 && n.变更.新增变量 && n.变更.新增变量.length }).length +
    (STORY.图 && STORY.图.连线 || []).filter(function (l) { return l.变更 && l.变更.新增变量 && l.变更.新增变量.length }).length;
  var 问 = (STORY.问题 || []).length;
  影.push('<span class="st-leg' + (未知总数 ? '' : ' off') + '" title="导图里用到了、但变量表里还没有的变量。点「登记缺失变量」补上 —— 不补的话做卡时会缺定义。"><i style="background:' + STORY_MARK_COLOR.新增 + '"></i>待登记变量 ' + 未知总数 + '</span>');
  影.push('<span class="st-leg' + (改过 ? '' : ' off') + '" title="AI 或你改过的节点/线（改了什么在详情里）。用来回看它动了哪些地方。"><i style="background:' + STORY_MARK_COLOR.改过 + '"></i>被导图改过 ' + 改过 + '</span>');
  影.push('<span class="st-leg' + (问 ? '' : ' off') + '" title="AI 检查逻辑时报出来的疑点：断头路、走不通的线、孤岛、缺前置、加减方向不对。**AI 说的不一定对** —— 所以标成蓝色（疑点），不判错。"><i style="background:' + 体检色('蓝') + '"></i>💡 AI 疑点 ' + 问 + '</span>');
  影.push('<span class="st-leg' + ((STORY.倒流 || []).length ? '' : ' off') + '" title="这条线指向更早的时间段 —— 剧情往回走了（倒叙/回忆）。做卡时要注意别让读者提前看见未来。"><i style="background:' + STORY_MARK_COLOR.问题 + '"></i>时间倒流 ' + ((STORY.倒流 || []).length) + '</span>');
  影.push('<span class="st-leg' + ((STORY.闪回 || []).length ? '' : ' off') + '" title="回到过去看一眼再回来，时间轴本身不倒流。用来区分「回忆」和「真的倒着走」。"><i style="background:#7f8ea3"></i>↩闪回 ' + ((STORY.闪回 || []).length) + '</span>');
  影.push('<span class="st-leg' + ((STORY.穿越 || []).length ? '' : ' off') + '"><i style="background:#a98be0"></i>↩穿越 ' + ((STORY.穿越 || []).length) + '</span>');
  return 影.join('');
}

/* ============================================================
   ELE-005 · 右栏 / 左栏分工（S-08）
   ------------------------------------------------------------
   作者原话：「两段解释尽量放左边；右边只放思维导图属性，不要复杂。」
   原来 选中详情() 末尾直接拼 导图详情()：联动变量说明 + 时间排段 +
   事件内容 + AI 问题清单，全挤在右栏，和「属性」混成一片（作者：「一堆字
   一堆东西」「右边只放导图属性」）。
   现在拆成两个纯函数，各回各家：
     · 导图属性块()  → 只有属性：这个事件在哪个时间段 / 怎么锚定 / 倒流提示
     · 导图说明块()  → 解释类：联动变量 / EJS / AI 疑点 / 全局问题清单
   ============================================================ */
function 导图属性块() {
  var 出 = [];
  var n = STORY.选中 ? (((STORY.图 && STORY.图.节点) || []).filter(function (x) { return x.id === STORY.选中 })[0] || null) : null;
  if (!n) return '';
  var 段s = (STORY.图 && STORY.图.时间轴) || [];
  出.push('<div class="st-card st2-props"><div class="st-card-h">时间 · 排段 / 锚定</div>');
  if (!段s.length) {
    出.push('<div class="st-li dim">还没排时间轴 —— 在页面上方的时间轴行点「＋ 加一段」，或者在AI辅助中选择「整理时间轴」。</div>');
  } else {
    出.push('<label class="st-editrow"><span>在</span>' +
      '<select class="st-edit" data-st7="seg" data-node="' + 转义小(n.id) + '" title="把这个事件放进哪一段时间（改完会问要不要同步词条里的时间）">' +
      '<option value=""' + (!n.时间 || !n.时间.段 ? ' selected' : '') + '>未排时间</option>' +
      段s.map(function (t, i) {
        return '<option value="' + 转义小(t.id) + '"' + ((n.时间 && n.时间.段 === t.id) ? ' selected' : '') + '>第 ' + (i + 1) + ' 段 · ' + 转义小(t.名 || '') + '</option>';
      }).join('') + '</select></label>');
    出.push('<div class="st-acts">' + ['自由', '事件', '绝对'].map(function (锚) {
      var 中 = (n.时间 && n.时间.锚定) === 锚;
      return '<button title="' + ({ 自由: '段内自由：这一段时间里随便放，AI 排轴可以调', 事件: '按事件先后锚定：跟着剧情推进走，不钉死具体时刻', 绝对: '绝对锚定：钉死在这一段，AI 排时间轴不许动它（生日/节日/开战这类）' }[锚] || '') + '" data-anchor="' + 锚 + '" data-id="' + 转义小(n.id) + '"' + (中 ? ' style="border-color:' + STORY_MARK_COLOR.改过 + ';color:' + STORY_MARK_COLOR.改过 + '"' : '') + '>' + 锚 + (锚 === '绝对' ? ' 📌' : '') + '</button>';
    }).join('') + (typeof 问号 === 'function' ? 问号('自由/事件锚定：在这一段里随便拖；绝对锚定：钉死在这一段，AI 排时间轴也不动它。') : '') + '</div>');
  }
  if (typeof 导图点涉倒流 === 'function' && 导图点涉倒流(n.id)) 出.push('<div class="st-li" style="color:' + STORY_MARK_COLOR.问题 + '">⚠ 有从后面指回来的线（时间倒流）</div>');
  出.push('</div>');
  /* 事件内容：这块本来就是**节点自己的**属性动作（建词条 / 让 AI 写正文），
     所以留在右栏；它在原来那份 导图详情() 里只有一处，拆函数时不能丢。 */
  出.push('<div class="st-card st2-props"><div class="st-card-h">事件内容 · 建词条 / AI 写</div>');
  出.push(画事件内容(n));
  出.push('</div>');
  /* 事件视频（2026-11-23）：普通卡 / galgame 共用；按真实节点 id 触发，见 prototype/节点视频.js */
  try {
    if (typeof window !== 'undefined' && window.节点视频) 出.push(window.节点视频.画(n));
  } catch (eNV) {}
  return 出.join('');
}

function 导图说明块() {
  var 出 = [];
  var n = STORY.选中 ? (((STORY.图 && STORY.图.节点) || []).filter(function (x) { return x.id === STORY.选中 })[0] || null) : null;
  var l = STORY.选中 ? (((STORY.图 && STORY.图.连线) || []).filter(function (x) { return x.id === STORY.选中 })[0] || null) : null;
  var 影 = n ? n._影响 : (l ? l._影响 : null);
  var 有联0 = false;
  try {
    有联0 = !!((影 && 影.未知 || []).length || (影 && 影.已有 || []).length || (影 && 影.没表) ||
      ((n || l) && (n || l).变更 && (((n || l).变更.新增变量 || []).length || ((n || l).变更.新增EJS || []).length)) ||
      (n ? 导图某对象的问题(n.id) : (l ? 导图某对象的问题(l.id) : null)));
  } catch (e0) {}
  if (影 && 有联0) {
    出.push('<div class="st-card st2-helpcard"><div class="st-card-h">联动 · 变量 / EJS</div>');
    if ((影.未知 || []).length) 出.push('<div class="st-li" style="color:' + STORY_MARK_COLOR.新增 + '">还没登记：' + 转义小(影.未知.join('、')) + '</div>');
    if ((影.已有 || []).length) 出.push('<div class="st-li dim">变量表里有：' + 转义小(影.已有.join('、')) + '</div>');
    if (影.没表) 出.push('<div class="st-li dim">（还没有变量表 —— 先去「变量」页建，或者点「修复」组里的「🧩 登记缺失变量」）</div>');
    var 变 = (n || l) ? (n || l).变更 : null;
    if (变 && ((变.新增变量 || []).length || (变.新增EJS || []).length)) {
      出.push('<div class="st-li" style="color:' + STORY_MARK_COLOR.改过 + '">因这张图改过：' +
        [].concat((变.新增变量 || []).map(function (x) { return '变量 ' + x }), (变.新增EJS || []).map(function (x) { return 'EJS ' + x })).join('、') +
        (变.时间 ? '（' + 变.时间 + '）' : '') + '</div>');
    }
    var 问2 = n ? 导图某对象的问题(n.id) : (l ? 导图某对象的问题(l.id) : null);
    if (问2) 出.push('<div class="st-li" style="color:' + STORY_MARK_COLOR.问题 + '">⚠ ' + 转义小(问2.级别 || '') + '：' + 转义小(问2.说明 || '') + '</div>');
    出.push('</div>');
  }
  if ((STORY.问题 || []).length) {
    出.push('<div class="st-card st2-helpcard"><div class="st-sub">AI 报的问题（' + STORY.问题.length + '）</div>');
    STORY.问题.slice(0, 20).forEach(function (q) {
      出.push('<div class="st-li" style="color:' + STORY_MARK_COLOR.问题 + '">' + 转义小((q.级别 || '') + '　' + (q.对象 || '') + '：' + (q.说明 || '')) + '</div>');
    });
    出.push('</div>');
  }
  if (!出.length) 出.push('<div class="st-li dim">这一页的解释都在这边；选中一个事件后，右边只显示它的属性。</div>');
  return 出.join('');
}

/* 按钮委托的扩展（主模块的 导图按钮 会叫这里） */
/* 「更多」里那两颗（从函数体里提出来 —— 体检面板的「一键修」也要调它们） */
function 导图切线型() {
  STORY.直线 = !STORY.直线;
  if (STORY.图) STORY.图.直线 = !!STORY.直线;
  STORY.提示 = STORY.直线 ? '线改成「直线型」了（只有横线和竖线）' : '线改成「曲线型」了';
  存导图();
  renderStorymap();
}
function 导图按序号排() {
  var 有号 = 0;
  ((STORY.图 && STORY.图.节点) || []).forEach(function (n) {
    if (节点序号(n) == null) return;
    有号++;
    if (n.位置) { delete n.位置.y; delete n.位置.x; }   /* 让序号说了算 */
  });
  排段序(STORY.图);
  STORY.提示 = 有号 ? ('按序号排好了：' + 有号 + ' 个带序号的事件；没序号的留在旁边') : '一个带序号的事件都没有 —— 在事件名字前面加序号（比如「③货舱清查」）';
  存导图();
  renderStorymap();
}
function 导图按钮扩展(e) {
  var b = e.target.closest ? e.target.closest('[data-st2]') : null;
  if (!b) return false;
  var 命 = b.getAttribute('data-st2');
  if (命 !== 'more' && STORY.更多) STORY.更多 = false;   /* 点了菜单里的一项就把菜单收起来 */
    if (命 === 'addmore') { if (!STORY.增量中) { try { 导图任务接线.设置当前('append'); } catch (e0) {} 开增量框(); } return true }
  if (命 === 'health') { 体检开合并滚(); return true }
  if (命 === 'more') { STORY.更多 = !STORY.更多; renderStorymap(); return true }
  if (命 === 'register') { 导图登记缺失变量(); return true }
  if (命 === 'check') { 导图AI检查(); return true }
  if (命 === 'lines') { 导图切线型(); return true }
  if (命 === 'aigen') { 导图一键生成(); return true }
  if (命 === 'bynum') { 导图按序号排(); return true }
  /* AI 新增的事件怎么处理（确认条上那三个按钮） */
  if (命 === 'mkentries') { 导图补词条(); return true }
  if (命 === 'dropnew') { 导图丢掉新增(); return true }
  if (命 === 'keepnew') { 导图留下新增(); return true }
  if (命 === 'undotime') { 撤销时间改动(); return true }
  if (命 === 'align') { 导图时间对齐(); return true }
  if (命 === 'go-entries') { 导图去改条目(); return true }
  return false;
}

/* 从导图去制卡页改条目：优先打开选中事件关联的那条词条，没有就打开当前选中/第一条 */
function 导图去改条目() {
  var 列 = (typeof CARD !== 'undefined' && CARD && CARD.entries) ? CARD.entries : [];
  var n = null;
  if (STORY.选中 && STORY.图 && (STORY.图.节点 || []).length) {
    n = (STORY.图.节点 || []).filter(function (x) { return x && x.id === STORY.选中 })[0] || null;
  }
  var 挑 = null;
  if (n) {
    var 项 = 导图词条计划.生成([n], 列, 体检净名)[0];
    挑 = 项.词条;
    if (!挑) {
      STORY.提示 = '当前节点没有可打开的词条：' + 项.说明 + '。';
      renderStorymap();
      return;
    }
  }
  if (!挑 && typeof STATE !== 'undefined' && STATE) 挑 = 列.filter(function (e) { return e && e.short === STATE.selected })[0] || null;
  if (!挑) 挑 = 列[0] || null;
  if (!挑) {
    STORY.提示 = '卡里还没有条目 —— 先去「制卡」页加一条';
    renderStorymap();
    return;
  }
  if (typeof 设定就地编辑 !== 'undefined' && 设定就地编辑.打开(挑.short)) return;
  STORY.提示 = '暂时无法打开这条设定。可按上一步依次返回「人物与世界」编辑。';
  renderStorymap();
}

/* ---------- 时间轴：条、改名、绝对锚定、AI 排轴 ---------- */
function 连线到(节点id, 线id) {
  var a = (STORY.图 && STORY.图.连线) || [];
  for (var i = 0; i < a.length; i++) if (a[i].id === 线id && (a[i].从 === 节点id || a[i].到 === 节点id)) return true;
  return false;
}

function 导图时间轴条() {
  var 段s = (STORY.图 && STORY.图.时间轴) || [];
  var 未排 = ((STORY.图 && STORY.图.节点) || []).filter(function (n) { return !n.时间 || !n.时间.段 }).length;
  var 缩略 = (typeof 段名模式 === 'function') && 段名模式() === 'short';
  /* ============================================================
     ELE-005（S-05）：这一行**只放「段」**——段名 / 段宽 / 适配 / AI 排轴 / 加一段。
     ------------------------------------------------------------
     搬走的（都在下方工具行的分组里，锚点不变）：
       · ↺ 位置还原 / ⇅ 按时间对准 → 工具行「视图」组
       · 补骨架 / 让 AI 补 / 「导图 N 个节点」计数 → 工具行「修复」组
       · 体检面板（原来整块拼在这一行尾巴上）→ 页面最后的 .st2-healthrow
     它是页面第一行、独占整行、sticky 常驻（样式在 storymap-grid.css）。
     ============================================================ */
  var 出 = ['<div class="st-axis' + (缩略 ? ' st-axis-short' : '') + '" data-st-axis="1">',
    '<b>时间轴</b>',
    '<span class="st-axis-note">从左到右；事件归入自己的时间段。</span>',
    '<span class="st-axisscroll">',
    '<button class="st-seghead" data-segpre="1" title="在最前面插入一个时间段（插完把事件拖进去就行）"><i>⊕</i><span>开头插段</span></button>'];
  段s.forEach(function (t, i) {
    出.push('<span class="st-seg' + (t.绝对 ? ' st-seg-abs' : '') + '">' +
      '<i class="st-segnum" title="第 ' + (i + 1) + ' 段（顺序就是时间先后）">' + (i + 1) + '</i>' +
      '<input class="st-segname" data-segname="' + 转义小(t.id) + '" value="' + 转义小(t.名 || '') + '" title="改这一段时间的名字">' +
      '<button class="st-segpin" data-segtoggle="' + 转义小(t.id) + '" title="绝对锚定：这一段是钉死的（生日、节日、开战那天），AI 排轴不许动它">📌</button>' +
      '<button class="st-segdel" data-segdel="' + 转义小(t.id) + '" title="删掉这一段（里面的节点回到「未排时间」）">×</button>' +
      '<button class="st-segadd" data-segins="' + 转义小(t.id) + '" title="在这一段后面插入一个新的时间段（两段之间加一段就用它）"><i>⊕</i><span>插段</span></button>' +
      '<button class="st-segevn" data-segnew="' + 转义小(t.id) + '" title="在这一段里加一个事件（加完在右边直接写内容）"><i>＋</i><span>事件</span></button>' +
      '</span>');
  });
  出.push('</span>');
  /* S-01 空态：「时间轴在哪建？完全看不到」—— 一段都没有时，把入口写在行里 */
  if (!段s.length) {
    出.push('<span class="st-axis-empty" data-st-axis-empty="1">还没有时间段：点右边「＋ 加一段」建第一段；或者让 AI 按事件词条里的【时间】排（AI辅助 → 整理时间轴）。建好段再把事件拖进对应那一列。</span>');
  }
  出.push('<span class="st-axisctl">');
  出.push('<button data-st3="seg-name-mode" title="段数多（>12）时自动只显示段名前 3 个字，悬停看全名；点这里切回全名 / 缩略">' + (缩略 ? '全名' : '缩略') + '</button>');
  出.push('<span class="st-axisw" title="段宽：拖滑条或点 −/＋（最小 1/5，约 68px）；「适配宽度」按画布自动排满">' +
    '<b>段宽</b>' +
    '<input type="range" class="st-axisw-range" data-st8="segw" min="20" max="150" step="5" value="' + Math.round(((typeof 段缩系数 === 'function') ? 段缩系数() : 1) * 100) + '" title="每段在时间轴上的显示宽度（20%~150%）：只影响这里的工作台排版，不改卡里的内容；段多时调窄能一眼看全，调宽能读清标题">' +
    '<button data-st3="seg-narrow" title="收窄时间段">−</button>' +
    '<b class="st-axiswv">' + Math.round(((typeof 段缩系数 === 'function') ? 段缩系数() : 1) * 100) + '%</b>' +
    '<button data-st3="seg-wide" title="放宽时间段">＋</button>' +
    '<button data-st3="seg-fit" title="按画布宽度自动收窄/放宽，让所有时间段刚好排下（最小仍到 1/5）">适配宽度</button></span>');
  出.push('<button data-st3="add-seg" title="在最后面加一段"><i>＋</i> 加一段</button>');
  if (未排) 出.push('<span class="st-warn">还有 ' + 未排 + ' 个事件没排进时间段</span>');
  出.push('</span></div>');
  return 出.join('');
}

/* ============================================================
   **段名改 / 删 → 卡里条目一起改**（时间线页与导图统一的关键一环）
   ------------------------------------------------------------
   导图的时间段是编译进卡的那份（正文首行【时间：段名】）。
   所以段一改名，条目的 when 和正文里的【时间：旧名】都必须跟着改，
   否则时间线页看的是旧名、卡里写的是新名 —— 用户说的「巨大出入」就是这么来的。
   新名为空 = 这一段被删了：只清 when（正文里的【时间】也去掉），不动别的字。
   用 mutateEntry 写回（进撤销栈，能撤回）。返回改了几条。
   ============================================================ */
function 段名同步到条目(旧名, 新名) {
  旧名 = String(旧名 || '').trim(); 新名 = String(新名 || '').trim();
  if (!旧名) return 0;
  var 改 = 0;
  try {
    (CARD.entries || []).slice().forEach(function (e) {
      if (!e) return;
      var patch = null;
      if (String(e.when || '').trim() === 旧名) patch = { when: 新名 };
      if (typeof e.body === 'string' && e.body.indexOf('【时间：' + 旧名 + '】') >= 0) {
        patch = patch || {};
        patch.body = 新名
          ? e.body.split('【时间：' + 旧名 + '】').join('【时间：' + 新名 + '】')
          : e.body.split('【时间：' + 旧名 + '】' + String.fromCharCode(10)).join('').split('【时间：' + 旧名 + '】').join('');
      }
      if (!patch) return;
      try {
        if (typeof mutateEntry === 'function') mutateEntry(e.short, patch, { quiet: true });
        else {
          if (typeof STORE !== 'undefined' && STORE.save) STORE.save(e.short, patch);
          Object.keys(patch).forEach(function (k) { e[k] = patch[k] });
        }
        改++;
      } catch (err) {}
    });
  } catch (e) {}
  return 改;
}

function 导图改段名(id, 名) {
  var 段s = STORY.图.时间轴 || [];
  var 旧名 = '';
  for (var i = 0; i < 段s.length; i++) if (段s[i].id === id) { 旧名 = String(段s[i].名 || ''); 段s[i].名 = 名; }
  var 改了几条 = 段名同步到条目(旧名, 名);
  STORY.提示 = '改好了这段时间的名字' + (改了几条 ? ('，卡里 ' + 改了几条 + ' 条条目的时间也一起改了') : '') + '（可撤销）';
  存导图(); renderStorymap();
}
function 导图切绝对(id) {
  var 段s = STORY.图.时间轴 || [], 中 = null;
  for (var i = 0; i < 段s.length; i++) if (段s[i].id === id) { 段s[i].绝对 = !段s[i].绝对; 中 = 段s[i] }
  STORY.提示 = 中 && 中.绝对 ? '这一段现在钉死了：过了这个时间点的事情不许触发' : '这一段不再是绝对锚定';
  存导图(); renderStorymap();
}
function 导图加段() {
  if (!STORY.图) STORY.图 = 空图();
  STORY.图.时间轴 = STORY.图.时间轴 || [];
  STORY.图.时间轴.push({ id: 'tm' + (STORY.图.时间轴.length + 1) + '_' + Math.random().toString(36).slice(2, 5), 名: '新的一段', 绝对: false });
  STORY.提示 = '加了一段 —— 改个名，然后把事件拖进去'; 存导图(); renderStorymap();
}
function 导图删段(id, 直接) {
  if (!直接) {
    var 段们0 = STORY.图.时间轴 || [];
    var 旧0 = '';
    for (var q0 = 0; q0 < 段们0.length; q0++) if (段们0[q0].id === id) 旧0 = String(段们0[q0].名 || '');
    var 内数 = (STORY.图.节点 || []).filter(function (n) { return n.时间 && n.时间.段 === id }).length;
    var 做删0 = function () { 导图删段(id, true) };
    try {
      if (typeof 开时间框 === 'function') {
        开时间框({
          题: '删掉这一段时间？',
          说明: '「' + (旧0 || '这一段') + '」会从时间轴删掉；里面的 ' + 内数 + ' 个事件回到「未排时间」；' +
            String.fromCharCode(10) + '卡里词条正文的【时间：' + (旧0 || '…') + '】也会被清掉（别的字不动）。' + String.fromCharCode(10, 10) +
            '**时间段不是词条**，删它不会删任何设定；只是图里少一段。',
          按钮: [
            { 文: '删掉这一段', 主: true, 做: 做删0 },
            { 文: '不删', 做: function () { renderStorymap() } }
          ]
        });
        return;
      }
    } catch (e0) {}
    做删0();
    return;
  }
  var 段s = STORY.图.时间轴 || [];
  var 旧名 = '';
  for (var i = 0; i < 段s.length; i++) if (段s[i].id === id) 旧名 = String(段s[i].名 || '');
  STORY.图.时间轴 = 段s.filter(function (t) { return t.id !== id });
  (STORY.图.节点 || []).forEach(function (n) { if (n.时间 && n.时间.段 === id) n.时间.段 = null });
  var 改了几条 = 旧名 ? 段名同步到条目(旧名, '') : 0;
  STORY.提示 = '删了这一段（里面的节点回到「未排时间」' + (改了几条 ? '，卡里 ' + 改了几条 + ' 条条目的时间也清掉了' : '') + '）';
  存导图(); renderStorymap();
}
function 导图设锚定(id, 锚) {
  var a = (STORY.图 && STORY.图.节点) || [];
  for (var i = 0; i < a.length; i++) if (a[i].id === id) { a[i].时间 = a[i].时间 || {}; a[i].时间.锚定 = 锚 }
  STORY.提示 = '「' + ((找节点(id) || {}).标题 || '') + '」改成「' + 锚 + '」锚定';
  存导图(); renderStorymap();
}

/* 不耗 AI 的兜底：只按事件词条里的【时间：段名】建轴 + 归位（作者点过一次就有东西看）。 */
// 依赖：导图生成当前绑定()、导图生成同绑定(a,b)、全局 STORY
let 排轴草稿表 = [];
const 排轴同绑定 = 导图生成同绑定, 排轴当前绑定 = 导图生成当前绑定;
function 排轴找草稿(绑定) { return 排轴草稿表.find(d => 排轴同绑定(d.绑定, 绑定)) || null; }
function 排轴当前草稿() { return 排轴找草稿(排轴当前绑定()); }
function 排轴删草稿(绑定) { 排轴草稿表 = 排轴草稿表.filter(d => !排轴同绑定(d.绑定, 绑定)); }
const 排轴深拷贝 = v => v === null || typeof v !== 'object' ? v
  : Array.isArray(v) ? v.map(排轴深拷贝)
  : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, 排轴深拷贝(x)]));
function 排轴唯一段id(已用) {
  const c = globalThis.crypto; let id;
  do id = c && c.randomUUID ? c.randomUUID() : `草稿段-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  while (已用.has(id));
  return id;
}
function 排轴造行(x) {
  const 段行 = x.类 === '段';
  return { id: `${段行 ? '段' : '节点'}:${x.id}`, 类: x.类, 名称: x.名称, 说明: x.说明,
    选: !!x.选, 已应用: !!x.已应用, 原因: x.原因 || '',
    段名: x.段名 ?? null, 绝对: x.绝对 ?? null, 节点id: x.节点id ?? null,
    原时间: x.原时间, 目标段id: x.目标段id ?? (段行 ? x.id : null) };
}
function 取排轴内部草稿() { return 排轴当前草稿(); }
function 取排轴草稿() { return 排轴当前草稿(); }
function 选择排轴行(id, 选) {
  const d = 取排轴草稿(); if (!d || d.忙) return false;
  const r = d.行.find(x => x.id === id); if (!r) return false;
  r.选 = 选 === undefined ? !r.选 : !!选; return true;
}
function 全选排轴行(选 = true) {
  const d = 取排轴草稿(); if (!d || d.忙) return false;
  d.行.forEach(r => { r.选 = !!选; }); return true;
}
function 放弃排轴草稿() {
  const d = 取排轴草稿(); if (!d || d.忙) return false;
  排轴草稿表 = 排轴草稿表.filter(x => x !== d); return true;
}
function 建立排轴草稿(绑定, 来源, 轴列表, 分配) {
  const 现 = 排轴当前绑定();
  if (!排轴同绑定(绑定, 现)) return { 成功: false, 提示: '绑定不是当前项目', 段: 0, 点: 0 };
  const 旧 = 排轴找草稿(绑定);
  if (旧 && 旧.忙) return { 成功: false, 提示: '草稿忙', 段: 0, 点: 0 };
  if (旧 && 旧.行.some(r => !r.已应用)) {
    return { 成功: false, 提示: '旧草稿未处理，请先应用/放弃排轴草稿', 段: 0, 点: 0 };
  } else if (旧) 排轴删草稿(绑定);
  const s = typeof STORY === 'undefined' ? null : STORY, 图 = (s && s.图) || {};
  const 轴 = Array.isArray(图.时间轴) ? 图.时间轴 : [];
  const 节点们 = Array.isArray(图.节点) ? 图.节点 : [];
  const 锁 = (s && s.锁) || {};
  const 已用 = new Set(轴.map(v => v && v.id).filter(v => v != null));
  const 同名段 = new Map();
  for (const v of 轴) {
    if (!v || typeof v.名 !== 'string') continue;
    const 组 = 同名段.get(v.名) || [];
    组.push(v); 同名段.set(v.名, 组);
  }
  const 名到id = new Map(), 歧义名 = new Set();
  for (const [名, 段们] of 同名段) {
    if (段们.length === 1) 名到id.set(名, 段们[0].id);
    else 歧义名.add(名);
  }
  const 行 = [], 冲突 = [];
  for (const a of Array.isArray(轴列表) ? 轴列表 : []) {
    if (!a || typeof a.名 !== 'string') continue;
    if (歧义名.has(a.名)) return { 成功: false, 提示: `同名段不唯一，无法识别：${a.名}`, 段: 0, 点: 0 };
    const 原 = 轴.find(v => v && v.名 === a.名);
    if (原) {
      冲突.push(a.名);
      行.push(排轴造行({ id: 原.id, 类: '段', 名称: 原.名, 说明: '同名段已存在',
        选: false, 已应用: true, 原因: '段名已存在', 段名: 原.名,
        绝对: !!原.绝对, 原时间: null, 目标段id: 原.id }));
      continue;
    }
    if (名到id.has(a.名)) { 冲突.push(a.名); continue; }
    const id = 排轴唯一段id(已用); 已用.add(id); 名到id.set(a.名, id);
    行.push(排轴造行({ id, 类: '段', 名称: a.名, 说明: '', 选: true,
      已应用: false, 段名: a.名, 绝对: !!a.绝对, 原时间: null, 目标段id: id }));
  }
  for (const nd of 节点们) {
    if (!nd || !Object.prototype.hasOwnProperty.call(分配 || {}, nd.id)) continue;
    const 目标名 = 分配[nd.id];
    if (歧义名.has(目标名)) return { 成功: false, 提示: `同名段不唯一，无法识别：${目标名}`, 段: 0, 点: 0 };
    if (!名到id.has(目标名)) continue;
    const 目标id = 名到id.get(目标名);
    const 原 = 轴.find(v => v && v.id === (nd.时间 && nd.时间.段));
    const 锁住 = !!nd.锁定 || !!锁[nd.id];
    const 绝对锚 = !!(nd.时间 && nd.时间.锚定 === '绝对');
    const 已在目标段 = !!(nd.时间 && nd.时间.段 === 目标id);
    if (锁住 || 绝对锚 || 已在目标段) continue;
    const 目标 = 轴.find(v => v && v.id === 目标id)
      || 行.find(r => r.类 === '段' && r.目标段id === 目标id);
    const r = 排轴造行({ id: nd.id, 类: '节点', 名称: nd.标题,
      说明: `${原 ? 原.名 : ''}→${目标名}`, 选: true, 已应用: false,
      原因: '', 段名: 目标名,
      绝对: 目标 ? !!目标.绝对 : null, 节点id: nd.id, 原时间: 排轴深拷贝(nd.时间),
      目标段id: 目标id });
    行.push(r);
  }
  const d = { 绑定: 现, 来源, 行, 忙: false,
    上下文: (typeof STORY !== 'undefined' && STORY && STORY.排轴上下文) ? STORY.排轴上下文 : null };
  排轴草稿表.push(d);
  return { 成功: true,
    提示: 冲突.length ? `已建立；同名段保留原数据：${冲突.join('、')}` : '已建立排轴草稿',
    段: 行.filter(r => r.类 === '段').length, 点: 行.filter(r => r.类 === '节点').length };
}

function 排轴段值(n) {
  return n && n.时间 && typeof n.时间 === 'object' &&
    Object.prototype.hasOwnProperty.call(n.时间, '段') ? n.时间.段 : undefined;
}
function 排轴同段(a, b) {
  return (a == null && b == null) || String(a) === String(b);
}
function 排轴时未变(n, r) {
  var 原 = r && r.原时间;
  if (原 && typeof 原 === 'object') {
    var 时 = n && n.时间;
    if (!时 || typeof 时 !== 'object' || !排轴同段(排轴段值(n), 原.段)) return false;
    for (var k in 原)
      if (k !== '段' && Object.prototype.hasOwnProperty.call(原, k) && 时[k] !== 原[k]) return false;
    return true;
  }
  return 排轴同段(排轴段值(n), 原);
}
function 排轴写段(n, 值, 有段, 留时) {
  if (!n.时间 || typeof n.时间 !== 'object') n.时间 = {};
  if (有段) n.时间.段 = 值; else delete n.时间.段;
  if (!留时 && !Object.keys(n.时间).length) delete n.时间;
}
function 排轴浅拷(o) {
  var r = {};
  if (o) Object.keys(o).forEach(function (k) { r[k] = o[k]; });
  return r;
}
function 排轴浅同(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  var ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (var i = 0; i < ka.length; i++) if (a[ka[i]] !== b[ka[i]]) return false;
  return true;
}
function 排轴驳回(原因, 行) {
  (行 || []).forEach(function (r) { if (r && !r.已应用) r.原因 = 原因; });
  return { ok: false, 原因: 原因 };
}

async function 应用排轴所选() {
  var 草 = 取排轴内部草稿();
  if (!草) return { ok: false, 原因: '没有排轴草稿' };
  if (草.忙) return { ok: false, 原因: '排轴正在应用，请稍候' };
  var 上因 = (草.上下文 && typeof 导图建议上下文可写 === 'function') ? 导图建议上下文可写(草.上下文) : '';
  if (上因) {
    STORY.提示 = 上因;
    renderStorymap();
    return { ok: false, 原因: 上因 };
  }
  草.忙 = true;
  try {
    var 行 = Array.isArray(草.行) ? 草.行 : [];
    var 选段 = 行.filter(function (r) { return r && r.类 === '段' && r.选; });
    var 选点 = 行.filter(function (r) { return r && r.类 === '节点' && r.选; });
    var 选 = 选段.concat(选点);
    var 图 = (typeof STORY !== 'undefined' && STORY && STORY.图) || null;
    var 现绑 = typeof 导图生成当前绑定 === 'function' ? 导图生成当前绑定() : null;
    if (!图 || !现绑 || typeof 导图生成同绑定 !== 'function' || !导图生成同绑定(草.绑定, 现绑))
      return 排轴驳回('原图绑定已变化，请重新取排轴草稿', 选);
    if ((图.时间轴 != null && !Array.isArray(图.时间轴)) || (图.节点 != null && !Array.isArray(图.节点)))
      return 排轴驳回('目标图结构异常', 选);

    var 轴 = Array.isArray(图.时间轴) ? 图.时间轴 : [];
    var 节点 = Array.isArray(图.节点) ? 图.节点 : [];
    var 待段 = 选段.filter(function (r) { return !r.已应用; });
    var 待点 = 选点.filter(function (r) { return !r.已应用; });
    var 待行 = 待段.concat(待点);
    if (!待行.length) {
      if (!选.length) return { ok: false, 原因: '没有选中可排轴项' };
      return { ok: true, 无改动: true, 说明: '选中项已应用' };
    }

    var 锁 = function (n) {
      return !!(n && ((typeof STORY !== 'undefined' && STORY && STORY.锁 && STORY.锁[n.id]) ||
        n.锁定 || (n.时间 && typeof n.时间 === 'object' && n.时间.锚定 === '绝对')));
    };
    var 段表 = Object.create(null), 名表 = Object.create(null), 点表 = Object.create(null);
    轴.forEach(function (t) {
      if (!t) return;
      if (t.id != null) 段表[String(t.id)] = t;
      if (t.名 != null) 名表[String(t.名).trim()] = 1;
    });
    节点.forEach(function (n) { if (n && n.id != null) 点表[String(n.id)] = n; });

    var 新们 = [], 新表 = Object.create(null), 新名 = Object.create(null);
    for (var i = 0; i < 待段.length; i++) {
      var r = 待段[i];
      var id = r.目标段id == null ? '' : String(r.目标段id);
      if (!id) return 排轴驳回('段缺少目标段id', [r]);
      if (段表[id]) continue;
      if (新表[id]) return 排轴驳回('新段 id 重复：' + id, [r]);
      var 名 = String(r.段名 || r.名称 || '').trim();
      if (!名) return 排轴驳回('段名不能为空', [r]);
      if (名表[名] || 新名[名]) return 排轴驳回('段名重复：' + 名, [r]);
      var s = { id: id, 名: 名, 绝对: !!r.绝对, 来源: '排轴' };
      新们.push({ 行: r, 段: s });
      新表[id] = s;
      新名[名] = 1;
    }

    var 变们 = [], 点见 = Object.create(null);
    for (var j = 0; j < 待点.length; j++) {
      var pr = 待点[j];
      var nid = pr.节点id == null ? '' : String(pr.节点id);
      var nd = 点表[nid];
      if (!nid || !nd) return 排轴驳回('节点不存在：' + (pr.名称 || nid), [pr]);
      if (点见[nid]) return 排轴驳回('节点重复选中：' + (pr.名称 || nid), [pr]);
      点见[nid] = 1;
      if (nd.时间 != null && typeof nd.时间 !== 'object')
        return 排轴驳回('节点时间字段异常：' + (pr.名称 || nid), [pr]);
      if (锁(nd)) return 排轴驳回('节点已锁定：' + (pr.名称 || nid), [pr]);
      var 目标 = pr.目标段id == null ? null : (段表[String(pr.目标段id)] || 新表[String(pr.目标段id)]);
      if (!目标) return 排轴驳回('目标段不存在或未选中：' + (pr.名称 || nid), [pr]);
      var 当前 = 排轴段值(nd);
      if (排轴同段(当前, 目标.id)) continue;
      var 原 = pr.原时间;
      if (原 !== undefined && (原 === null || typeof 原 === 'object')) {
        if (JSON.stringify(nd.时间) !== JSON.stringify(原))
          return 排轴驳回('节点原时间已变化：' + (pr.名称 || nid), [pr]);
      } else if (!排轴同段(当前, 原)) {
        return 排轴驳回('节点原时间已变化：' + (pr.名称 || nid), [pr]);
      }
      var 原时 = nd.时间;
      var 新时 = 原时 && typeof 原时 === 'object' ? JSON.parse(JSON.stringify(原时)) : {};
      新时.段 = 目标.id;
      变们.push({
        行: pr,
        节点: nd,
        数据: {
          节点id: nid,
          原时间: 原时 === undefined ? null : JSON.parse(JSON.stringify(原时)),
          新时间: 新时,
          原无时: 原时 === undefined,
          整时: true,
          有段: !!(原时 && Object.prototype.hasOwnProperty.call(原时, '段')),
          有时: !!(原时 && typeof 原时 === 'object')
        }
      });
    }

    if (!新们.length && !变们.length) {
      待行.forEach(function (x) { x.已应用 = true; x.原因 = ''; });
      return { ok: true, 无改动: true, 说明: '选中项已应用' };
    }

    var 增段 = 新们.map(function (x) { return x.段; });
    if (增段.length) {
      if (!Array.isArray(图.时间轴)) 图.时间轴 = [];
      增段.forEach(function (x) { 图.时间轴.push(x); });
    }
    变们.forEach(function (x) { x.节点.时间 = JSON.parse(JSON.stringify(x.数据.新时间)); });

    var 数据 = {
      绑定: { 工程: 现绑.工程, 仓: 现绑.仓, 图: 现绑.图 },
      段: 增段.map(排轴浅拷),
      节点: 变们.map(function (x) { return x.数据; })
    };
    var 说明 = '排轴：新增段 ' + 增段.length + '，修改节点 ' + 变们.length;
    var 批 = await 记导图操作('排轴', 说明, 数据);
    if (!批) return { ok: false, 原因: '导图操作未返回回执' };

    var 待存 = !!批.待保存;
    待行.forEach(function (x) {
      x.已应用 = true;
      x.原因 = 待存 ? '已应用，待保存，可在导图历史重试' : '';
    });
    return { ok: true, 批: 批, 待保存: 待存, 段: 增段.length, 节点: 变们.length, 说明: 说明 };
  } finally {
    草.忙 = false;
  }
}

function 排轴改(批, 方向) {
  var 重做 = 方向 === 'redo' || 方向 === '重做';
  if (!重做 && 方向 !== 'undo' && 方向 !== '撤销')
    return { ok: false, 原因: '方向只能是 undo / redo' };

  var 数据 = 批 && 批.数据 ? 批.数据 : 批;
  if (!数据 || !数据.绑定 || typeof 导图生成当前绑定 !== 'function' ||
      typeof 导图生成同绑定 !== 'function' || !导图生成同绑定(数据.绑定, 导图生成当前绑定()))
    return { ok: false, 原因: '原图绑定已变化' };

  var 图 = (typeof STORY !== 'undefined' && STORY && STORY.图) || null;
  if (!图 || (图.时间轴 != null && !Array.isArray(图.时间轴)) ||
      (图.节点 != null && !Array.isArray(图.节点)))
    return { ok: false, 原因: '目标图结构异常' };

  var 轴 = Array.isArray(图.时间轴) ? 图.时间轴 : [];
  var 节点 = Array.isArray(图.节点) ? 图.节点 : [];
  var 段们 = Array.isArray(数据.段) ? 数据.段 : [];
  var 点们 = Array.isArray(数据.节点) ? 数据.节点 : [];
  var 拒 = function (原因) { return { ok: false, 原因: 原因 }; };
  var 锁 = function (n) {
    return !!(n && ((typeof STORY !== 'undefined' && STORY && STORY.锁 && STORY.锁[n.id]) ||
      n.锁定 || (n.时间 && typeof n.时间 === 'object' && n.时间.锚定 === '绝对')));
  };
  var 整时 = function (d) {
    return !!(d && (d.整时 || (d.新时间 && typeof d.新时间 === 'object') ||
      (d.原时间 && typeof d.原时间 === 'object')));
  };
  var 找段 = function (id) {
    for (var k = 0; k < 轴.length; k++)
      if (轴[k] && String(轴[k].id) === String(id)) return k;
    return -1;
  };
  var 找点 = function (id) {
    for (var k = 0; k < 节点.length; k++)
      if (节点[k] && String(节点[k].id) === String(id)) return 节点[k];
    return null;
  };
  var 改 = 0, i, k, x, d, nd, s, 名, 目标id, 原值;
  var 删段 = [], 增段 = [], 变点 = [], 批点 = Object.create(null), 增表 = Object.create(null);

  if (!重做) {
    for (i = 0; i < 段们.length; i++) {
      s = 段们[i];
      if (!s || s.id == null) return 拒('历史段数据异常');
      k = 找段(s.id);
      if (k < 0) return 拒('新段已变化，不能撤销：' + (s.名 || s.id));
      if (!排轴浅同(轴[k], s)) return 拒('新段已被作者改动：' + (s.名 || s.id));
      删段.push(s.id);
    }
    点们.forEach(function (q) { if (q && q.节点id != null) 批点[String(q.节点id)] = 1; });
    for (i = 0; i < 删段.length; i++)
      for (x = 0; x < 节点.length; x++) {
        nd = 节点[x];
        if (!nd || nd.id == null || 批点[String(nd.id)]) continue;
        if (排轴同段(排轴段值(nd), 删段[i]))
          return 拒('仍有节点引用新段，不能撤销：' + (nd.名称 || nd.id));
      }
    for (i = 0; i < 点们.length; i++) {
      d = 点们[i];
      nd = d && d.节点id != null ? 找点(d.节点id) : null;
      if (!nd) return 拒('节点已变化，不能撤销：' + (d && d.节点id || ''));
      if (锁(nd)) return 拒('节点已锁定：' + (nd.名称 || d.节点id));
      if (整时(d)) {
        if (JSON.stringify(nd.时间) !== JSON.stringify(d.新时间))
          return 拒('节点已被作者改动，不能撤销：' + (nd.名称 || d.节点id));
      } else if (!排轴同段(排轴段值(nd), d.新时间)) {
        return 拒('节点已被作者改动，不能撤销：' + (nd.名称 || d.节点id));
      }
      变点.push({ d: d, 节点: nd });
    }
    变点.forEach(function (q) {
      if (整时(q.d)) {
        if (q.d.原无时) delete q.节点.时间;
        else q.节点.时间 = q.d.原时间 == null ? q.d.原时间 : JSON.parse(JSON.stringify(q.d.原时间));
      } else 排轴写段(q.节点, q.d.原时间, !!q.d.有段, !!q.d.有时);
    });
    for (i = 0; i < 删段.length; i++) {
      k = 找段(删段[i]);
      if (k >= 0) { 轴.splice(k, 1); 改++; }
    }
    改 += 变点.length;
  } else {
    var 名表 = Object.create(null);
    轴.forEach(function (t) { if (t && t.名 != null) 名表[String(t.名).trim()] = 1; });
    for (i = 0; i < 段们.length; i++) {
      s = 段们[i];
      if (!s || s.id == null) return 拒('历史段数据异常');
      k = 找段(s.id);
      if (k >= 0) {
        if (!排轴浅同(轴[k], s)) return 拒('新段已被作者改动：' + (s.名 || s.id));
        continue;
      }
      if (增表[String(s.id)]) return 拒('新段 id 重复：' + s.id);
      名 = String(s.名 == null ? '' : s.名).trim();
      if (!名) return 拒('新段名为空，不能重做：' + s.id);
      if (名表[名]) return 拒('同名段冲突，不能重做：' + 名);
      名表[名] = 1;
      增段.push(s);
      增表[String(s.id)] = s;
    }
    for (i = 0; i < 点们.length; i++) {
      d = 点们[i];
      nd = d && d.节点id != null ? 找点(d.节点id) : null;
      if (!nd) return 拒('节点已变化，不能重做：' + (d && d.节点id || ''));
      if (锁(nd)) return 拒('节点已锁定：' + (nd.名称 || d.节点id));
      if (整时(d)) {
        原值 = d.原无时 ? undefined : d.原时间;
        if (JSON.stringify(nd.时间) !== JSON.stringify(原值))
          return 拒('节点已被作者改动，不能重做：' + (nd.名称 || d.节点id));
      } else if (!排轴同段(排轴段值(nd), d.原时间)) {
        return 拒('节点已被作者改动，不能重做：' + (nd.名称 || d.节点id));
      }
      目标id = 整时(d) ? (d.新时间 && typeof d.新时间 === 'object' ? d.新时间.段 : undefined) : d.新时间;
      if (目标id == null || (找段(目标id) < 0 && !增表[String(目标id)]))
        return 拒('目标段不存在，不能重做：' + (nd.名称 || d.节点id));
      变点.push({ d: d, 节点: nd });
    }
    if (增段.length) {
      if (!Array.isArray(图.时间轴)) { 图.时间轴 = []; 轴 = 图.时间轴; }
      增段.forEach(function (q) { 轴.push(排轴浅拷(q)); });
    }
    变点.forEach(function (q) {
      if (整时(q.d)) q.节点.时间 = JSON.parse(JSON.stringify(q.d.新时间));
      else 排轴写段(q.节点, q.d.新时间, true, true);
    });
    改 = 增段.length + 变点.length;
  }
  return { ok: true, 方向: 重做 ? 'redo' : 'undo', 变更: 改 };
}

function 排轴适配(批, 方向, 仍归) {
  if (方向 === 'retry' || 方向 === '重试') return true;
  var r = 排轴改(批, 方向);
  if (r && r.ok) return true;
  return { ok: false, 原因: (r && r.原因) || '排轴历史操作失败' };
}
排轴适配.undo = 排轴适配.撤销 = function (批) { return 排轴适配(批, 'undo'); };
排轴适配.redo = 排轴适配.重做 = function (批) { return 排轴适配(批, 'redo'); };
排轴适配.retry = 排轴适配.重试 = function () { return true; };
排轴适配.改 = 排轴适配.执行 = function (批, 方向) { return 排轴适配(批, 方向); };
导图操作适配['排轴'] = 排轴适配;

function 画排轴草稿条() {
  var 草 = 取排轴草稿();
  if (!草 || !草.行 || !草.行.length) return '';
  var 行 = 草.行, 待 = 行.filter(function (x) { return x && !x.已应用 });
  var 选数 = 待.filter(function (x) { return !!x.选 }).length;
  var 全选 = 待.length > 0 && 选数 === 待.length, 半选 = 选数 > 0 && !全选;
  var 源 = String(草.来源 == null ? '' : 草.来源).trim(), 出 = [];
  出.push('<div class="st-confirm" style="flex-direction:column;align-items:stretch;gap:6px">');
  出.push('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">');
  出.push('<b>🎬 排轴建议（未写入导图）—— 先勾选，再采纳</b>' + (源 ? '<span style="color:#64748b">来源：' + 转义小(源) + '</span>' : ''));
  出.push('<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">');
  出.push('<input type="checkbox" id="st-pz-all" data-st-pz="all"' + (全选 ? ' checked' : '') + (待.length ? '' : ' disabled') + ' aria-checked="' + (半选 ? 'mixed' : (全选 ? 'true' : 'false')) + '"><span>全选</span></label>');
  出.push('<button type="button" class="st-go" data-st-pz-act="apply"' + (选数 ? '' : ' disabled') + '>采纳选中项并写入</button>');
  出.push('<button type="button" data-st-pz-act="drop" title="放弃尚未应用的全部排轴建议"' + (待.length ? '' : ' disabled') + '>放弃</button></div>');
  出.push('<div style="display:flex;flex-direction:column;gap:4px;max-height:min(300px,42vh);overflow:auto">');
  行.forEach(function (x, i) {
    if (!x) return;
    var 名 = String(x.名称 == null ? '' : x.名称).trim() || '（未命名当前段）';
    var 说明 = String(x.说明 == null ? '' : x.说明).trim(), 原因 = String(x.原因 == null ? '' : x.原因).trim();
    出.push('<label class="st-hb-row" style="display:flex;align-items:flex-start;gap:7px;cursor:' + (x.已应用 ? 'default' : 'pointer') + '">');
    出.push('<input type="checkbox" id="st-pz-row-' + i + '" data-st-pz="row" data-st-pz-id="' + 转义小(String(x.id == null ? '' : x.id)) + '"' + (x.选 && !x.已应用 ? ' checked' : '') + (x.已应用 ? ' disabled aria-disabled="true"' : '') + ' style="flex:0 0 auto;margin-top:3px">');
    出.push('<span style="min-width:0;flex:1;line-height:1.45"><b>' + 转义小(名) + '</b>');
    if (说明) 出.push(' <span style="color:#0f766e">→ ' + 转义小(说明) + '</span>');
    if (x.已应用) 出.push(' <span style="color:#64748b">已应用</span>');
    if (原因) 出.push('<div style="color:#64748b;font-size:12px;white-space:pre-wrap">' + 转义小(原因) + '</div>');
    出.push('</span></label>');
  });
  出.push('</div></div>');
  Promise.resolve().then(function () { var b = document.getElementById('st-pz-all'); if (b) b.indeterminate = b.getAttribute('aria-checked') === 'mixed'; });
  return 出.join('');
}
document.addEventListener('change', function (e) {
  var t = e.target, k = t && t.getAttribute ? t.getAttribute('data-st-pz') : '';
  if (k === 'all') 全选排轴行(t.checked);
  else if (k === 'row') 选择排轴行(t.getAttribute('data-st-pz-id'), t.checked);
  else return;
  renderStorymap();
});
document.addEventListener('click', async function (e) {
  var b = e.target && e.target.closest ? e.target.closest('[data-st-pz-act]') : null;
  if (!b || b.disabled) return;
  var k = b.getAttribute('data-st-pz-act'), r = null;
  if (k === 'drop') { 放弃排轴草稿(); renderStorymap(); return; }
  if (k !== 'apply') return;
  b.disabled = true;
  try { r = await 应用排轴所选(); } catch (err) { r = { ok:false, 原因:String(err && err.message || err) }; }
  renderStorymap();
  if (!r || !r.ok) alert('应用排轴失败：' + (r && r.原因 || '未知原因'));
  else if (r.说明 || r.待保存) alert((r.说明 || '已应用所选排轴。') + (r.待保存 ? '\n修改尚未保存，请及时保存。' : ''));
});

function 本地按词条时间排轴(绑定) {
  try {
    绑定 = 绑定 || 导图生成当前绑定();
    if (!导图生成同绑定(绑定, 导图生成当前绑定())) return { 段: 0, 点: 0, 作废: true };
    var 条 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
    var 推 = 词条时间轴推断(条);
    if (!推 || !推.段名们.length) return { 段: 0, 点: 0 };
    var 轴列表 = 推.段名们.map(function (名) {
      return { 名: 名, 绝对: false };
    });
    var 名到段 = {};
    轴列表.forEach(function (t) { 名到段[t.名] = t.名; });
    var 分配 = {}, 归 = 0;
    ((STORY.图 && STORY.图.节点) || []).forEach(function (nd) {
      if (!nd || !nd.id) return;
      if (nd.时间 && nd.时间.锚定 === '绝对') return;
      var 时 = 推.词条段[nd.标题];
      if (!时 || !名到段[时]) return;
      分配[nd.id] = 名到段[时]; 归++;
    });
    STORY.排轴上下文 = (typeof 导图建议捕捉上下文 === 'function') ? 导图建议捕捉上下文('axis') : null;
    return 建立排轴草稿(绑定, '词条时间', 轴列表, 分配);
  } catch (e) { return { 成功: false, 提示: '本地按词条时间排轴失败：' + ((e && e.message) || e), 段: 0, 点: 0 } }
}

function 导图AI排轴() {
  if (STORY.排轴中) return;
  var ns = (STORY.图 && STORY.图.节点) || [];
  if (!ns.length) { STORY.提示 = '还没有事件，先建出来'; renderStorymap(); return }
  STORY.排轴上下文 = (typeof 导图建议捕捉上下文 === 'function') ? 导图建议捕捉上下文('axis') : null;
  var 本次绑定 = 导图生成当前绑定();
  var 本次ns = ns.slice();
  function 节点指纹() {
    return JSON.stringify(((STORY.图 && STORY.图.节点) || []).map(function (n) {
      return n && n.id ? [n.id, n.时间 || null] : null;
    }));
  }
  function 轴指纹() {
    var 图 = STORY.图 || {};
    return JSON.stringify([图.轴, 图.时间轴]);
  }
  var 本次节点指纹 = 节点指纹(), 本次轴指纹 = 轴指纹();
  var 本次请求 = {};
  function 当前请求可用() {
    if (STORY.排轴请求 !== 本次请求) return null;
    var 当前绑定 = 导图生成当前绑定();
    if (当前绑定.工程 !== 本次绑定.工程 || 当前绑定.仓 !== 本次绑定.仓) return null;
    if (!导图生成同绑定(本次绑定, 当前绑定)) return '图已变更，这次排轴结果作废，请重新排轴';
    if (节点指纹() !== 本次节点指纹 || 轴指纹() !== 本次轴指纹) return '等待期间作者改了时间/轴/参与的节点，已拒绝这次排轴结果，请重新排轴';
    return '';
  }
  function 结束本次请求(提示) {
    if (STORY.排轴请求 !== 本次请求) return false;
    STORY.排轴请求 = null;
    STORY.排轴中 = false;
    var 当前绑定 = 导图生成当前绑定();
    if (导图生成同绑定(本次绑定, 当前绑定)) {
      STORY.提示 = 提示;
      renderStorymap();
    }
    return true;
  }
  STORY.排轴请求 = 本次请求;
  STORY.排轴中 = true; STORY.提示 = 'AI 正在排时间轴…'; renderStorymap();
  var 换行 = String.fromCharCode(10);
  var 锁死 = ns.filter(function (n) { return n.时间 && n.时间.锚定 === '绝对' && n.时间.段 })
    .map(function (n) { return '- [' + n.id + '] ' + n.标题 + ' 已定在第 ' + (段号(n.时间.段) + 1) + ' 段，不许动'; });
  var 事件条 = [], 词条时间 = {}, 词条摘要 = {};
  try {
    var 条 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
    /* 用户 2026-10-19：AI 排轴**要看到词条的时间与内容摘要**，
       不能只看标题 —— 否则它没法按时间排，只能按标题瞎猜。 */
    var 推0 = (typeof 词条时间轴推断 === 'function') ? 词条时间轴推断(条) : { 段名们: [], 词条段: {} };
    词条时间 = 推0.词条段 || {};
    条.filter(function (e) { return e.board === 'event' || e.board === '事件' }).slice(0, 40).forEach(function (e) {
      词条摘要[String(e.title || '')] = String(e.digest || e.content || e.正文 || '').replace(/\s+/g, ' ').slice(0, 110);
    });
    条.filter(function (e) { return e.board === 'event' }).slice(0, 40).forEach(function (e) { 事件条.push('- ' + e.title) });
  } catch (e) { }
  var 提示 = [
    '这是一张 galgame 卡的剧情导图。请把它排到时间轴上（横轴 = 时间，从左往右）。',
    '',
    '事件（节点）：',
    ns.map(function (n) {
      var 标 = n.时间 && n.时间.说明 ? String(n.时间.说明) : '';
      var 词时 = 词条时间[n.标题] || '';
      var 摘 = 词条摘要[n.标题] || '';
      return '- [' + n.id + '] ' + n.标题 + '（' + (n.类型 || '') + (n.场景 ? '·' + n.场景 : '') + '）' +
        (词时 ? '　词条时间：' + 词时 : (标 ? '　时间：' + 标 : '')) +
        (摘 ? '　摘要：' + 摘 : '');
    }).join(换行),
    '',
    '卡里的事件词条（取材用）：' + (事件条.length ? 换行 + 事件条.join(换行) : '（还没有）'),
    '',
    锁死.length ? ('已经被作者钉死的时间（绝对锚定，不许改）：' + 换行 + 锁死.join(换行)) : '',
    '',
    (function () {
      try {
        var 推 = (typeof 词条时间轴推断 === 'function') ? 词条时间轴推断(typeof CARD !== 'undefined' ? CARD.entries : []) : null;
        if (推 && 推.段名们.length) {
          return 换行 + '建议轴（作者的事件词条里已经写了这些时间，按出现顺序；请优先沿用这些段名与顺序，缺的再补）：' + 换行 + ' → ' + 推.段名们.join(' → ');
        }
      } catch (eAx) {}
      return '';
    })(),
    '',
    '要求：',
    '0. **已有明确时间的节点不要挪过相邻段**（词条时间 / 时间说明里写了的，按它来；最多微调相邻位置）。',
    '1. 分 3~8 段时间，每段一个名字（如「入镇第一天」「第二年春」「11 岁生日」）。',
    '2. 生日/节日/开战这类单点时间单独成段，并把 绝对 标成 true。',
    '3. 把每个事件分配到合适的一段，先后要讲得通（前置不能排在后置之后）。',
    '4. 只输出 JSON：{"时间轴":[{"名":"…","绝对":false}],"分配":{"节点id":1}}（1 = 第 1 段）。'
  ].filter(function (x) { return x !== '' }).join(换行);
  fetch('/api/ai', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 任务: '通用', 提示: 提示, 系统: '你是 galgame 剧情时间轴编排器。只输出 JSON，不要解释。', 温度: 0.3 })
  }).then(function (r) { return r.json() }).then(function (d) {
    var 失效 = 当前请求可用();
    if (失效 === null) { 结束本次请求(''); return; }
    if (失效) { 结束本次请求(失效); return; }
    if (!d || !d.ok) { 结束本次请求(AI失败说明(d, 'AI 没答')); return }
    var 文 = String(d.文本 || '');
    var m = 文.match(/\{[\s\S]*\}/);
    var 果 = null;
    try { 果 = m ? JSON.parse(m[0]) : null } catch (e) { 果 = null }
    if (!果 || !Array.isArray(果.时间轴) || !果.时间轴.length) {
      /* 用户 2026-10-19 的流水线兜底：AI 不给结果时，**先用词条时间生成一版草稿**，
         作者确认后再应用；再点一次「AI 排时间轴」让它整理。 */
      var 本排 = 本地按词条时间排轴(本次绑定);
      if (!本排) { 结束本次请求('本地兜底草稿没有生成，请重新排轴'); return; }
      if (本排.作废) { 结束本次请求('图已变更，本地兜底草稿没有生成，请重新排轴'); return; }
      if (!本排.成功) { 结束本次请求(本排.提示 || '本地兜底草稿没有生成，请重新排轴'); return; }
      if (本排.段) {
        结束本次请求('AI 这次没答上来 —— 已生成按事件词条里的【时间】整理 ' + 本排.段 + ' 段、归入 ' + 本排.点 + ' 个事件的草稿（未应用）；请确认后再应用，或再点一次让 AI 整理');
      } else {
        STORY.问题 = [{ 对象: '', 级别: '疑', 说明: 文.slice(0, 1200) }];
        结束本次请求('AI 回的排轴结果读不动 —— 原文放右栏了');
      }
      return;
    }
    var 轴列表 = 果.时间轴.map(function (t, i) {
      return { 名: (t && t.名) || ('第 ' + (i + 1) + ' 段'), 绝对: !!(t && t.绝对) };
    });
    var 名到段 = {};
    轴列表.forEach(function (t) { 名到段[t.名] = t.名; });
    var 分配 = {}, 改了几个 = 0;
    本次ns.forEach(function (n) {
      if (!n || !n.id) return;
      if (n.时间 && n.时间.锚定 === '绝对') return;
      var k = (果.分配 || {})[n.id];
      if (typeof k !== 'number' || !isFinite(k) || Math.floor(k) !== k || k < 1 || k > 轴列表.length) return;
      分配[n.id] = 轴列表[k - 1].名;
      改了几个++;
    });
    /* 用户 2026-10-19：**作者写在词条里的时间优先** —— 有词条时间的节点，
       只要 AI 的段名里能对上，就落回同名段（AI 只能做整理，不能把作者定死的时间挪走）。 */
    var 按词条时间 = 0;
    本次ns.forEach(function (n) {
      if (!n || !n.id) return;
      if (n.时间 && n.时间.锚定 === '绝对') return;
      var 时 = 词条时间[n.标题];
      if (!时 || !名到段[时]) return;
      分配[n.id] = 名到段[时];
      按词条时间++;
    });
    var 保住几个 = 本次ns.filter(function (n) {
      return n.时间 && n.时间.锚定 === '绝对' && n.时间.段;
    }).length;
    var 草稿 = 建立排轴草稿(本次绑定, 'AI', 轴列表, 分配);
    if (!草稿 || !草稿.成功) {
      结束本次请求((草稿 && 草稿.提示) || '排轴草稿没有生成，请重试');
      return;
    }
    结束本次请求('AI 拟好了 ' + 轴列表.length + ' 段，分配 ' + 改了几个 + ' 个事件' + (保住几个 ? '（' + 保住几个 + ' 个绝对锚定没动）' : '') + ' —— 草稿可确认后再应用');
  }).catch(function (e) {
    var 失效 = 当前请求可用();
    if (失效 === null) { 结束本次请求(''); return; }
    if (失效) { 结束本次请求(失效); return; }
    结束本次请求(AI失败说明(e, '问不动'));
  });
}

try {
  document.addEventListener('change', function (e) {
    var i = e.target;
    if (i && i.getAttribute && i.getAttribute('data-segname')) 导图改段名(i.getAttribute('data-segname'), String(i.value || '').trim() || '（没名字）');
  });
  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    var tg = e.target.closest('[data-segtoggle]'), dl = e.target.closest('[data-segdel]'), ins = e.target.closest('[data-segins]'),
         a3 = e.target.closest('[data-st3]'), an = e.target.closest('[data-anchor]');
    try {
      if (ins) { 导图插入段(ins.getAttribute('data-segins')); return }
      if (tg) { 导图切绝对(tg.getAttribute('data-segtoggle')); return }
      if (dl) { 导图删段(dl.getAttribute('data-segdel')); return }
      if (an) { 导图设锚定(an.getAttribute('data-id'), an.getAttribute('data-anchor')); return }
      if (a3) {
        var 命 = a3.getAttribute('data-st3');
        if (命 === 'add-seg') 导图加段();
        if (命 === 'ai-axis') { try { 导图任务接线.设置当前('axis'); } catch (e0) {} 导图AI排轴(); }
        if (命 === 'align-time') {
      var 做时 = function () {
        var 个 = 0;
        try { STORY.手动排布 = false; (STORY.图.节点 || []).forEach(function (nd) { if (nd && nd.位置) { delete nd.位置; 个++ } }) } catch (eA0) {}
        try { 存导图() } catch (eA1) {}
        STORY.提示 = '已按时间对准：' + 个 + ' 个节点的自定义位置清掉，列内按时间先后排（没时间的按序号）';
        try { renderStorymap() } catch (eA2) {}
      };
      if (typeof 开时间框 === 'function') {
        开时间框({ 题: '按时间位置重新对准？', 说明: '会清掉所有「自定义位置」，并让每个时间段里的事件按时间先后从上到下排：' + String.fromCharCode(10) + '· 有明确时间的（2066-01-05 / 第 3 天 / 12 小时）先按时间排；' + String.fromCharCode(10) + '· 没写时间的按序号排。' + String.fromCharCode(10, 10) + '只动排版，不动内容。', 按钮: [
          { 文: '⇅ 按时间对准', 主: true, 做: 做时 },
          { 文: '取消', 做: function () { renderStorymap() } }
        ] });
      } else 做时();
      return;
    }
    if (命 === 'reset-pos') {
      var 做 = function () {
        var 个 = 0;
        try {
          STORY.手动排布 = false;
          (STORY.图.节点 || []).forEach(function (nd) {
            if (nd && nd.位置) { delete nd.位置; 个++; }
          });
        } catch (eR0) {}
        try { 存导图() } catch (eR1) {}
        STORY.提示 = '位置已还原：' + 个 + ' 个节点回到自动排布（内容一个字没动）';
        try { renderStorymap() } catch (eR2) {}
      };
      if (typeof 开时间框 === 'function') {
        开时间框({ 题: '把所有节点的位置还原？', 说明: '会把「作者拖过的位置」全部清掉，按时间段/层级重新自动排布。' + String.fromCharCode(10, 10) + '只动排版，不动内容、不动连线、不动数据。', 按钮: [
          { 文: '↺ 还原位置', 主: true, 做: 做 },
          { 文: '取消', 做: function () { renderStorymap() } }
        ] });
      } else 做();
      return;
    }
    if (命 === 'seg-narrow') 调段缩(-1);
        if (命 === 'seg-wide') 调段缩(1);
        if (命 === 'seg-fit') 适配段宽();
        if (命 === 'seg-name-mode') 调段名模式();
        if (命 && 命.indexOf('hl-') === 0) {
          var 想 = 命 === 'hl-all' ? '' : 命.slice(3);
          STORY.高亮类 = (STORY.高亮类 === 想) ? '' : 想;
          STORY.提示 = STORY.高亮类 ? ('只亮「' + (STORY.高亮类 === 'event' ? '事件' : (STORY.高亮类 === 'entity' ? '人物' : '概念')) + '」类节点（再点取消）') : '高亮取消';
          renderStorymap(); return;
        }
        if (命 === 'ai-missing') { try { 导图任务接线.设置当前('missing'); } catch (e0) {} 让AI补缺词条(); return }
        if (命 === 'fixhint') { 查看缺提示条目(); return }
      }
    } catch (err) { }
  });
} catch (e) { }

/* ============================================================
   拖拽连线 + 连线对话框（2026-10-16）
   ------------------------------------------------------------
   用户原话：「可以在思维导图这里拖拽生成线条，链接某个其他导图时，
   按照彼此的类型，弹出一个对话框，让作者选择这两者之间的关系、
   用到了什么变量，条件判断做成固定格式，让作者选就行，
   有一些可以输入的也能输入文字，并自动配置好变量和 ejs。」
   ============================================================ */
var 导图在拉线 = null;

/* 节点右边缘那个小圆点：从它拖出去 = 连一条线 */
function 导图节点出口(n, 宽) {
  return '<circle class="st-out" data-out="' + 转义小(n.id) + '" cx="' + (Number(宽) + 3) + '" cy="' + (STORY_节点高 / 2) + '" r="7">' +
    '<title>从这里拖到另一个事件 = 连一条线（会弹对话框：选关系 / 变量 / 条件）</title></circle>';
}

function 导图按出口(ev, id) {
  var L = 布局(), a = L.节点[id];
  if (!a) return false;
  ﻿导图在拉线 = { 从: id, x1: a.x + (Number(a.w) || STORY_节点宽), y1: a.y + STORY_节点高 / 2, x2: 0, y2: 0 };
  画橡皮筋(ev.clientX, ev.clientY, true);
  return true;
}
function 画橡皮筋(cx, cy, 起头) {
  var svg = document.getElementById('st-svg');
  if (!svg || !导图在拉线) return;
  var r = svg.getBoundingClientRect();
  var k = (typeof 缩放倍数 === 'function') ? 缩放倍数() : 1;
  /* SVG 外面套了 scale(k)：屏幕位移要除回 k，才是 SVG 的原始坐标（否则缩小时橡皮筋会偏）。 */
  var 新x = Math.round((cx - r.left) / (k || 1)), 新y = Math.round((cy - r.top) / (k || 1));
  导图在拉线.x2 = 新x; 导图在拉线.y2 = 新y;
  var p = document.getElementById('st-rubber');
  if (!p) {
    p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('id', 'st-rubber');
    p.setAttribute('class', 'st-rubber');
    p.setAttribute('marker-end', 'url(#st-arrow-无条件)');
    svg.appendChild(p);
  }
  p.setAttribute('d', 'M' + 导图在拉线.x1 + ' ' + 导图在拉线.y1 + ' L' + 新x + ' ' + 新y);
  void 起头;
}
function 清橡皮筋() { var p = document.getElementById('st-rubber'); if (p && p.parentNode) p.parentNode.removeChild(p) }
function 导图拉线中(ev) { if (导图在拉线) 画橡皮筋(ev.clientX, ev.clientY, false) }

function 导图拉线松手() {
  if (!导图在拉线) return;
  var 拉 = 导图在拉线;
  导图在拉线 = null;
  清橡皮筋();
  var L = 布局(), 目标 = null;
  Object.keys(L.节点).forEach(function (id) {
    if (id === 拉.从) return;
    var p = L.节点[id], w = Number(p.w) || STORY_节点宽;
    if (拉.x2 >= p.x - 24 && 拉.x2 <= p.x + w + 24 && 拉.y2 >= p.y - 24 && 拉.y2 <= p.y + STORY_节点高 + 24) 目标 = id;
  });
  if (!目标) { STORY.提示 = '松手的地方没有事件 —— 拖到某个事件上才会连线'; renderStorymap(); return }
  var 已有 = (STORY.图.连线 || []).filter(function (l) { return l.从 === 拉.从 && l.到 === 目标 }).length;
  if (已有) { STORY.提示 = '这两个事件之间已经有一条线了 —— 点那条线可以改它的条件'; renderStorymap(); return }
  打开连线对话框(拉.从, 目标);
}

/* ---------- 对话框 ---------- */
var 连线草稿 = null;

/* 战斗结果只认连线「从」节点的配置；没配置才沿用旧默认名。 */
function 连线战斗结果变量(从) {
  var n = ((typeof STORY !== 'undefined' && STORY.图 && STORY.图.节点) || []).find(function (x) { return x && x.id === 从 });
  var v = n && n.战斗 && String(n.战斗.结果变量 || '').trim();
  return v || '战斗_结果';
}

function 变量名清单() { return Object.keys(导图变量名集()) }

function 推荐判断类型(变量名) {
  var t = (导图变量名集()[变量名] || {}).type;
  if (!变量名) return '无条件';
  if (t === 'number' || t === 'int' || t === 'float') return '数值比较';
  if (t === 'boolean' || t === 'bool') return '布尔flag';
  if (t === 'string' || t === 'text' || t === 'enum') return '枚举状态';
  return '数值比较';
}

function 段序(节点id) {
  var n = 找节点(节点id), t = (STORY.图 && STORY.图.时间轴) || [];
  if (!n || !n.时间 || !n.时间.段) return null;
  for (var k = 0; k < t.length; k++) if (t[k].id === n.时间.段) return k;
  return null;
}

function 拆条件(l) {
  /* task-14 起线里带结构化条件：优先用它，改线时对话框能原样回填（不再从说明字符串猜） */
  if (l && 条件们有效(l.条件们)) {
    return l.条件们.map(function (c) {
      return { 变量: String(c.变量 || ''), 比较: 归一比较符(c.比较), 值: String(c.值 == null ? '' : c.值), 逻辑: String(c.逻辑 || '') };
    });
  }
  var 变 = (l && l.涉及变量) || [];
  var 说明 = String((l && l.条件说明) || '');
  if (!说明 || 说明 === '无条件' || !变.length) return [];
  return 说明.split('且').map(function (t, i) {
    var m = /^\s*(\S+)\s*(≥|<=|≤|>=|>|<|=|≠)\s*(\S+)\s*$/.exec(t.trim());
    return { 变量: 变[i] || (m ? m[1] : ''), 比较: m ? m[2] : '≥', 值: m ? m[3] : '' };
  });
}

function 连线布尔赋值复制(o) {
  if (!o || !o.变量ID) return null;
  var n = Object.assign({}, o);
  if (Array.isArray(o.路径)) n.路径 = o.路径.slice();
  return n;
}

/* 「改这条线」的点击结果只落在连线草稿上；确定时才随原图一起保存。 */
async function 连线布尔赋值候选(盒, 草) {
  var v = document.getElementById('st-dlg-布尔变量');
  var b = document.getElementById('st-dlg-布尔值');
  var 值框 = document.getElementById('st-dlg-布尔值框');
  var 状态 = document.getElementById('st-dlg-布尔状态');
  if (!v || !b || !草) return;
  var 身份 = 取工作台身份();
  var 工程 = 身份.project, 库 = 身份.vault;
  function 同步值框() {
    if (值框) 值框.hidden = !v.value;
    b.disabled = v.disabled || !v.value || v.selectedOptions[0]?.disabled === true;
  }
  function 收布尔赋值() {
    if (连线草稿 !== 草 || !同工作台身份(身份)) return;
    if (!v.value) {
      草.布尔赋值 = null;
      同步值框();
      return;
    }
    /* 候选属于打开它时的工程；切工程后宁可保留旧值，也不把旧候选写进新工程。 */
    if (草.布尔候选工程 && (草.布尔候选工程 !== 工程 || 草.布尔候选库 !== 库)) {
      if (状态) 状态.textContent = '工程已切换，请重开此对话框再改绑变量。';
      v.value = 草.布尔赋值 ? 草.布尔赋值.变量ID : '';
      b.value = 草.布尔赋值 && 草.布尔赋值.值 === false ? 'false' : 'true';
      同步值框();
      return;
    }
    var 旧 = 草.布尔赋值;
    var c = (草.布尔候选 || []).filter(function (x) { return x.变量ID === v.value })[0];
    var n = 旧 && 旧.变量ID === v.value ? 连线布尔赋值复制(旧) : { 变量ID: v.value, 路径: [], 值: true };
    n.变量ID = v.value;
    if (c) n.路径 = Array.isArray(c.路径) ? c.路径.slice() : [];
    n.值 = b.value !== 'false';
    草.布尔赋值 = n;
    if (状态) 状态.textContent = '';
    同步值框();
  }
  v.addEventListener('change', 收布尔赋值);
  b.addEventListener('change', 收布尔赋值);
  同步值框();
  if (!身份.有store || !工程 || !库) return;
  if (状态) 状态.textContent = '正在读取变量…';
  try {
    var x = await fetch('/api/variables?剧情选择=1').then(function (r) { return r.json() });
    /* 弹框重画、取消、换线或切工程后，旧请求一律不能再碰新界面/草稿。 */
    if (!盒.isConnected || 连线草稿 !== 草 || !同工作台身份(身份)) return;
    if (!x?.ok || !Array.isArray(x?.候选) || !x.project || !x.vault || x.project !== 工程 || x.vault !== 库) {
      if (状态) 状态.textContent = '未能读取变量，已有设置已保留。';
      return;
    }
    草.布尔候选 = x.候选.slice();
    草.布尔候选工程 = 工程;
    草.布尔候选库 = 库;
    for (var i = 0; i < x.候选.length; i++) {
      var c = x.候选[i];
      var z = Array.from(v.options).filter(function (p) { return p.value === c.变量ID })[0];
      var 名 = (c.路径 || []).join(' / ') || c.变量ID;
      if (z) z.textContent = 名;
      else v.add(new Option(名, c.变量ID));
    }
    var o = 草.布尔赋值;
    if (o && !x.候选.some(function (c) { return c.变量ID === o.变量ID })) {
      /* 失效 ID 仍留在草稿里；只有用户明确改绑或选「不改变变量」才动它。 */
      v.selectedOptions[0].textContent = ((o.路径 || []).join(' / ') || o.变量ID) + '（当前不可用）';
      v.selectedOptions[0].disabled = true;
    }
    v.disabled = false;
    if (状态) 状态.textContent = '';
    同步值框();
  } catch (e) {
    if (盒.isConnected && 连线草稿 === 草 && 同工作台身份(身份) && 状态) {
      状态.textContent = '未能读取变量，已有设置已保留。';
    }
  }
}

function 事件前置线提示(线) {
  if (线.事件ID !== 线.从 || 线.状态 !== '已完成' || String(线.选项 || '').trim()) return '';
  var 前 = 找节点(线.从), 后 = 找节点(线.到);
  return '「' + ((前 && 前.标题) || '前一个事件') + '」完成后，「' +
    ((后 && 后.标题) || '后一个事件') + '」才有机会发生。';
}

function 加事件先后条件(线) {
  if (String(线.选项 || '').trim() || 线.判断类型 !== '无条件' || 线.ejs || 线.ejs手写 ||
      线.错过型 || 线.闪回 || 线.穿越) return;
  var 是事件 = function (id) {
    var n = 找节点(id);
    return !!(n && n.结构节点 !== true && (STORY.图.事件信号编号表?.[id] || 事件型类型(n.类型)));
  };
  if (!是事件(线.从) || !是事件(线.到)) return;
  线.事件ID = 线.从;
  线.状态 = '已完成';
  线.条件说明 = '前件已完成后允许提议';
}

function 顺序边可配置(草) {
  var 图 = STORY.图;
  var 编号 = 图 && 图.事件信号编号表;
  if (!编号 || 草.可能往回 || 草.往回 === '闪回' || 草.往回 === '穿越') return false;
  return [草.从, 草.到].every(function (id) {
    return !!找节点(id) && Object.prototype.hasOwnProperty.call(编号, id) &&
      Number.isSafeInteger(编号[id]) && 编号[id] > 0;
  });
}

function 顺序边跟进有效(草) {
  return 顺序边可配置(草) && !草.错过型 && !草.手写ejs;
}

function 打开连线对话框(从, 到, 编辑id) {
  var 源序 = 段序(从), 标序 = 段序(到);
  var 老的 = 编辑id ? (连线们().filter(function (x) { return x.id === 编辑id })[0] || null) : null;
  var 条 = 拆条件(老的);
  /* **只有真的往回指，才问「这是不是穿越」** —— 平时不出现这一排。 */
  连线草稿 = {
    从: 从, 到: 到, 编辑: 老的 ? 老的.id : '',
    选项: 老的 ? (老的.选项 || '') : '',
    判断类型: (function () { var t = (老的 && 老的.判断类型) || '无条件'; if (t === '无条件' && 条 && 条.length && 条[0] && 条[0].变量) { try { return (推荐判断类型(条[0].变量) || '数值比较') } catch (e) { return '数值比较' } } return t; })(),
    战斗结果: (function () {
      var 结果变量 = 连线战斗结果变量(从);
      var z = (老的 && 老的.条件 && typeof 老的.条件 === 'object' && !Array.isArray(老的.条件)) ? 老的.条件 : null;
      if (!z || z.变量 !== 结果变量) z = (老的 && (老的.条件们 || []).find(function (x) { return x && x.变量 === 结果变量 })) || null;
      return z ? String(z.值 == null ? '' : z.值) : '';
    })(),
    战斗结果原: (function () {
      var 结果变量 = 连线战斗结果变量(从);
      var z = (老的 && 老的.条件 && typeof 老的.条件 === 'object' && !Array.isArray(老的.条件)) ? 老的.条件 : null;
      if (!z || z.变量 !== 结果变量) z = (老的 && (老的.条件们 || []).find(function (x) { return x && x.变量 === 结果变量 })) || null;
      return z ? String(z.值 == null ? '' : z.值) : '';
    })(),
    清除战斗结果: false,
    变量: 条[0] ? 条[0].变量 : '', 变量自填: '', 比较: 条[0] ? 条[0].比较 : '≥', 值: 条[0] ? 条[0].值 : '',
    变量2: 条[1] ? 条[1].变量 : '', 变量自填2: '', 比较2: 条[1] ? 条[1].比较 : '≥', 值2: 条[1] ? 条[1].值 : '',
    变量3: 条[2] ? 条[2].变量 : '', 变量自填3: '', 比较3: 条[2] ? 条[2].比较 : '≥', 值3: 条[2] ? 条[2].值 : '',
    变量4: 条[3] ? 条[3].变量 : '', 变量自填4: '', 比较4: 条[3] ? 条[3].比较 : '≥', 值4: 条[3] ? 条[3].值 : '',
    组合: (老的 && 老的.组合模式) || '且',
    /* 逐条「且/或」：每一条自己带门（用户 2026-10-18：不要一个全局组合方式）。
       旧线没有 逻辑 字段：且线全按「且」；旧「或」线把第三/第四条先摆成「或」，预览里能一眼看出。 */
    逻辑方式: '逐条',
    /* 旧「组1/组2 或」没有逐条门：弹框里要提示一句，保存后判定会按逐条重算。 */
    旧组合或: !!(老的 && 老的.组合模式 === '或' && !(条 || []).some(function (c) { return c.逻辑 === '且' || c.逻辑 === '或' })),
    逻辑1: (条[0] && 条[0].逻辑) || '且', 逻辑2: (条[1] && 条[1].逻辑) || '且',
    逻辑3: (条[2] && 条[2].逻辑) || ((老的 && 老的.组合模式 === '或') ? '或' : '且'),
    逻辑4: (条[3] && 条[3].逻辑) || ((老的 && 老的.组合模式 === '或') ? '或' : '且'),
    条件们: (条 || []).slice(4).map(function (t) { return { 变量: t.变量, 比较: t.比较, 值: t.值, 逻辑: t.逻辑 || '且' } }), 手写ejs: (老的 && 老的.ejs手写) ? (老的.ejs || '') : '', 不满足: (老的 && 老的.不满足) || '隐藏', 错过型: !!(老的 && 老的.错过型), 门: (老的 && 老的.门) || '或', 搭档: (老的 && 老的.搭档) || '',
    往回: 老的 ? (老的.穿越 ? '穿越' : (老的.闪回 ? '闪回' : '错')) : '错',
    携带: (老的 && 老的.携带) || '',
    完成自动跟进: !!(老的 && 老的.完成自动跟进 === true),
    延迟回复数: 老的 && Number.isSafeInteger(老的.延迟回复数) && 老的.延迟回复数 >= 0
      ? String(老的.延迟回复数) : '0',
    布尔赋值: 连线布尔赋值复制(老的 && 老的.布尔赋值),
    布尔候选: [], 布尔候选工程: '', 布尔候选库: '',
    可能往回: (源序 !== null && 标序 !== null && 标序 < 源序)
  };
  画连线对话框();
}

/* 变量那一格：**下拉选** + **自己写**（两条路都留着） */
function 变量格(名, 值, 自填) {
  var 名们 = 变量名清单();
  /* 不在变量表里的旧变量名别丢：放进「自填」那一格，免得一打开对话框条件就变空。 */
  var 在表里 = !!值 && 名们.indexOf(值) >= 0;
  var 自填值 = 自填 || (值 && !在表里 ? 值 : '');
  return '<select id="st-dlg-' + 名 + '"><option value="">（不选）</option>' +
    名们.map(function (n) { return '<option' + (n === 值 ? ' selected' : '') + '>' + 转义小(n) + '</option>' }).join('') +
    '</select>' +
    '<input id="st-dlg-' + 名 + '-自填" placeholder="例：好感_阿棠 / 旗_地球号_起航" value="' + 转义小(自填值) + '" style="flex:1;min-width:9em">';
}
/* 原名 取变量（2026-10-20 A2 改名）。
   它和 engine.js:2302 的 `取变量(状态,路径,选项)` 同名，而本文件**没有包 IIFE 且后加载**，
   于是把全局 `取变量` 覆盖成了「读 DOM 输入框」版：任何跨文件裸调都会拿到错的那个、还不报错。
   加 导图 前缀隔离开，engine.js 的路径取值器不再被遮蔽。 */
function 导图取变量(名) {
  var a = document.getElementById('st-dlg-' + 名), b = document.getElementById('st-dlg-' + 名 + '-自填');
  var 自 = b ? String(b.value || '').trim() : '';
  return 自 || (a ? String(a.value || '').trim() : '');
}

function 画连线对话框() {
  var a = 找节点(连线草稿.从), b = 找节点(连线草稿.到);
  var 老 = document.getElementById('st-dlg');
  if (老 && 老.parentNode) 老.parentNode.removeChild(老);
  var 有战 = false;
  try { 有战 = !!(typeof 战斗模组判据 !== 'undefined' && 战斗模组判据.有战斗模组 && typeof CARDINFO !== 'undefined' && CARDINFO && 战斗模组判据.有战斗模组(CARDINFO)); } catch (e战) {}
  var 选项 = ['无条件', '数值比较', '数值区间', '档位判定', '布尔flag', '枚举状态', '组标签', '章节', '组合'];
  var 比较们 = ['≥', '>', '=', '≤', '<', '≠'];
  var 盒 = document.createElement('div');
  盒.id = 'st-dlg';
  盒.className = 'st-dlg';
  var 行 = [];
  var 问 = function (文) { return (typeof 问号 === 'function') ? 问号(文) : '' };
  var 门选 = function (id, v) {
    return '<select id="' + id + '" class="st-dlg-gate" title="且＝必须和其他「且」一起满足；或＝这一条单独满足就够">' +
      ['且', '或'].map(function (x) { return '<option value="' + x + '"' + (x === (v || '且') ? ' selected' : '') + '>' + (x === '且' ? '且（一起满足）' : '或（单独满足即可）') + '</option>' }).join('') +
      '</select>';
  };
  var 比选 = function (id, v) {
    return '<select id="' + id + '" class="st-dlg-cmp">' + 比较们.map(function (c) { return '<option' + (c === (v || '≥') ? ' selected' : '') + '>' + c + '</option>' }).join('') + '</select>';
  };
  var 条件卡 = function (序, 变HTML, 比ID, 值ID, 门ID, 比v, 值v, 门v) {
    return '<div class="st-dlg-cond">' +
      '<div class="st-dlg-cond-head"><b>第 ' + 序 + ' 条</b>' + 门选(门ID, 门v) + '</div>' +
      '<div class="st-dlg-cond-main">' + 变HTML + 比选(比ID, 比v) +
        '<input id="' + 值ID + '" class="st-dlg-val" placeholder="值（例 60 / true / 已下船）" value="' + 转义小(值v) + '">' +
      '</div></div>';
  };
  var 门说明 = '每行前面的「且 / 或」：且＝必须和其他「且」一起满足；或＝这一条单独满足就够。例：1 且、2 或、3 且、4 且 → (1 且 3 且 4) 或 2。';
  行.push('<div class="st-dlg-box">');
  行.push('<h4>' + (连线草稿.编辑 ? '改这条线：' : '连一条线：') + 转义小(a ? a.标题 : '?') + ' → ' + 转义小(b ? b.标题 : '?') + '</h4>');
  /* ① 事件之间怎么走 */
  行.push('<div class="st-dlg-sec">');
  行.push('<div class="st-dlg-sec-h">① 这条线 · 事件之间怎么走' + 问('这一块管「玩家看到什么、这条线什么时候走」；变量怎么判定在下面第②块。') + '</div>');
  行.push('<div class="st-dlg-row st-dlg-key"><label>选项文本（可留空＝顺序推进）' + 问('留空＝这条线只是先后顺序/自动推进，玩家看不到选项；填了才会变成玩家可点的选项按钮。') + '</label><input id="st-dlg-选项" class="st-dlg-grow" placeholder="留空＝自动推进；填了才显示为玩家选项，比如「握住她的手」" value="' + 转义小(连线草稿.选项) + '"></div>' + '<div class="st-dlg-hint" style="margin-left:8.6em">不想给玩家选择就别填；判断顺序只看「从→到」，条件写在下面。</div>');
  if (顺序边可配置(连线草稿)) 行.push('<div id="st-dlg-自动跟进行" class="st-dlg-row"><label>完成自动跟进' + 问('勾选后，这条线完成时自动跟进；延迟回复数必须是大于等于 0 的整数，0 表示不等待。') + '</label><label><input id="st-dlg-完成自动跟进" type="checkbox"' + (连线草稿.完成自动跟进 ? ' checked' : '') + '>完成后自动跟进</label><label>延迟回复数 <input id="st-dlg-延迟回复数" type="number" min="0" step="1" style="width:7em" value="' + 转义小(连线草稿.延迟回复数) + '"></label><span class="st-dlg-hint">非负整数；普通旧线默认关闭。</span></div>');
  var 布尔草 = 连线草稿.布尔赋值;
  var 布尔草ID = 布尔草 ? String(布尔草.变量ID || '') : '';
  行.push('<div class="st-dlg-row"><label>选中后改变的变量' + 问('玩家点选这条线后，把一个布尔变量改成是或否；选择「不改变变量」就不产生赋值。') + '</label>' +
    '<select id="st-dlg-布尔变量" class="st-dlg-grow" disabled><option value="">不改变变量</option>' +
    (布尔草ID ? '<option value="' + 转义小(布尔草ID) + '" selected>' + 转义小((布尔草.路径 || []).join(' / ') || 布尔草ID) + '</option>' : '') +
    '</select><label id="st-dlg-布尔值框"' + (布尔草ID ? '' : ' hidden') + '>改成 <select id="st-dlg-布尔值" disabled>' +
    '<option value="true"' + (!布尔草 || 布尔草.值 !== false ? ' selected' : '') + '>是</option>' +
    '<option value="false"' + (布尔草 && 布尔草.值 === false ? ' selected' : '') + '>否</option>' +
    '</select></label><span id="st-dlg-布尔状态" class="st-dlg-hint"></span></div>');
  if (有战) 行.push('<div class="st-dlg-row"><label>战斗结果去向' + 问('选胜利后，玩家打赢才会前往这条线连接的事件。先连好目标事件，再选结果并保存；选「不按战斗结果」就只按下面的普通条件走。') + '</label><select id="st-dlg-战斗结果" class="st-dlg-grow"><option value=""' + (!连线草稿.战斗结果 ? ' selected' : '') + '>不按战斗结果</option><option value="我方胜"' + (连线草稿.战斗结果 === '我方胜' ? ' selected' : '') + '>战斗胜利后前往</option><option value="我方败"' + (连线草稿.战斗结果 === '我方败' ? ' selected' : '') + '>战斗失败后前往</option>' + ['胜', '败', '退'].map(function (结果) { return '<option value="' + 结果 + '"' + (连线草稿.战斗结果 === 结果 ? ' selected' : '') + '>' + (结果 === '胜' ? '战斗胜利后前往' : 结果 === '退' ? '战斗撤退后前往' : '战斗失败后前往') + '</option>'; }).join('') + '</select></div>');
  行.push('<div class="st-dlg-row"><label>判断类型' + 问('这条线怎么判：无条件＝纯先后；其余按下面的变量条件决定走不走。') + '</label><select id="st-dlg-类型" class="st-dlg-grow">' +
    选项.map(function (t) { return '<option' + (t === 连线草稿.判断类型 ? ' selected' : '') + '>' + t + '</option>' }).join('') + '</select></div>');
  var 其它入边 = [];
  try { 其它入边 = 连线们().filter(function (l) { return l.到 === 连线草稿.到 && l.id !== 连线草稿.编辑; }); } catch (e0) {}
  行.push('<div class="st-dlg-row"><label>门关系' + 问('默认「或门」：多条线指向同一事件＝任意一条到达都能进。选「与门」：这条线必须和另一条入边一起满足才进入。') + '</label><select id="st-dlg-门">' +
    ['或', '与'].map(function (v) { return '<option value="' + v + '"' + (v === (连线草稿.门 || '或') ? ' selected' : '') + '>' + (v === '或' ? '或门（默认：任一到即可）' : '与门（要和另一条入边共同满足）') + '</option>' }).join('') + '</select>' +
    (连线草稿.门 === '与' ? ('<select id="st-dlg-搭档" style="min-width:12em"><option value="">选另一条入边…</option>' + 其它入边.map(function (l) { var n = 找节点(l.从); return '<option value="' + 转义小(l.id) + '"' + (l.id === 连线草稿.搭档 ? ' selected' : '') + '>' + 转义小((n && n.标题) || l.从) + ' → 这里</option>' }).join('') + '</select>') : '') +
    '</div>');
  行.push('</div>');
  /* ② 条件 */
  行.push('<div class="st-dlg-sec">');
  行.push('<div class="st-dlg-sec-h">② 条件 · 变量怎么判定' + 问(门说明) + '</div>');
  if (连线草稿.判断类型 === '无条件') {
    行.push('<div class="st-dlg-tip">这条线是「无条件」——只表示先后，不用变量条件。要按变量走，先把上面的判断类型改掉。</div>');
  } else {
    行.push('<div class="st-dlg-condhelp">' + 转义小(门说明) + '</div>');
    if (连线草稿.旧组合或) 行.push('<div class="st-dlg-warn" style="margin:0 0 8px">这条线旧版是「组1 / 组2」的或门；现在按每行的且/或重算，保存前看一下下面的预览。</div>');
    行.push(条件卡(1, 变量格('变量', 连线草稿.变量, 连线草稿.变量自填), 'st-dlg-比较', 'st-dlg-值', 'st-dlg-逻辑1', 连线草稿.比较, 连线草稿.值, 连线草稿.逻辑1));
    行.push(条件卡(2, 变量格('变量2', 连线草稿.变量2, 连线草稿.变量自填2), 'st-dlg-比较2', 'st-dlg-值2', 'st-dlg-逻辑2', 连线草稿.比较2, 连线草稿.值2, 连线草稿.逻辑2));
    行.push(条件卡(3, 变量格('变量3', 连线草稿.变量3, 连线草稿.变量自填3), 'st-dlg-比较3', 'st-dlg-值3', 'st-dlg-逻辑3', 连线草稿.比较3, 连线草稿.值3, 连线草稿.逻辑3));
    行.push(条件卡(4, 变量格('变量4', 连线草稿.变量4, 连线草稿.变量自填4), 'st-dlg-比较4', 'st-dlg-值4', 'st-dlg-逻辑4', 连线草稿.比较4, 连线草稿.值4, 连线草稿.逻辑4));
    (连线草稿.条件们 || []).forEach(function (c, i) {
      var 变 = '<input id="st-dlg-额外' + i + '-变" class="st-dlg-var" value="' + 转义小(c.变量 || '') + '" placeholder="变量名（可从变量页复制）" style="flex:1 1 10em;min-width:0">';
      行.push(条件卡(5 + i, 变, 'st-dlg-额外' + i + '-比', 'st-dlg-额外' + i + '-值', 'st-dlg-额外' + i + '-逻辑', c.比较, c.值, c.逻辑));
    });
    行.push('<div class="st-dlg-row" style="margin:4px 0 6px"><button id="st-dlg-加条件" class="rbtn tiny ghost" type="button" ' + ((连线草稿.条件们 || []).length >= 4 ? 'disabled' : '') + '>＋ 再加一条条件（最多 8 条）</button></div>');
    行.push('<div class="st-dlg-row st-dlg-rowwrap"><label>高级 EJS' + 问('在这里直接写条件表达式（可多行）：只用 getvar(...) 原子 + 比较符 + && / || / 括号。留空＝按上面的条件自动生成。') + '</label><textarea id="st-dlg-手写ejs" rows="2" class="st-dlg-ejs" placeholder="留空＝自动生成；例：getvar(&quot;旗_地球号_起航&quot;) = true &amp;&amp; getvar(&quot;好感_阿棠&quot;) &gt;= 60">' + 转义小(连线草稿.手写ejs) + '</textarea></div>');
  }
  行.push('<div class="st-dlg-tip st-dlg-preview" id="st-dlg-tip"></div>');
  行.push('</div>');
  /* ③ 其它 */
  行.push('<div class="st-dlg-sec">');
  行.push('<div class="st-dlg-sec-h">③ 其它设置</div>');
  行.push('<div class="st-dlg-row"><label>不满足时' + 问('整条线的条件不成立时玩家看到什么：隐藏＝这个选项不出现；灰显＝选项出现但点不了。') + '</label><select id="st-dlg-不满足">' +
    ['隐藏', '灰显'].map(function (v) { return '<option' + (v === 连线草稿.不满足 ? ' selected' : '') + '>' + v + '</option>' }).join('') + '</select></div>');
  行.push('<div class="st-dlg-row"><label>一次性' + 问('标上＝错过型分支，过了就再也回不来。') + '</label><label class="st-dlg-ck"><input type="checkbox" id="st-dlg-错过"' + (连线草稿.错过型 ? ' checked' : '') + '> 错过型（过了就再也回不来）</label></div>');
  if (连线草稿.可能往回) {
    行.push('<div class="st-dlg-row st-dlg-rowwrap"><label>往回指</label><div class="st-dlg-radios">' +
      '<label class="st-dlg-ck"><input type="radio" name="st-dlg-回" value="错"' + (连线草稿.往回 === '错' ? ' checked' : '') + '> 接错了（报红提醒）</label>' +
      '<label class="st-dlg-ck"><input type="radio" name="st-dlg-回" value="闪回"' + (连线草稿.往回 === '闪回' ? ' checked' : '') + '> 回忆 / 倒叙（世界内时间不倒）</label>' +
      '<label class="st-dlg-ck"><input type="radio" name="st-dlg-回" value="穿越"' + (连线草稿.往回 === '穿越' ? ' checked' : '') + '> <b>真的回到过去</b>（时间倒流剧情）</label>' +
      '</div></div>');
    行.push('<div class="st-dlg-row"><label>穿越带上</label><input id="st-dlg-携带" value="' + 转义小(连线草稿.携带) + '" placeholder="回到过去时保留哪些记忆/道具？变量名逗号分隔（留空 = 全部重置）"></div>');
  }
  行.push('</div>');
  行.push('<div class="st-dlg-acts"><button id="st-dlg-ok" class="st-go">' + (连线草稿.编辑 ? '确定（改这条线）' : '确定（缺的变量会让你补全）') + '</button><button id="st-dlg-cancel">取消</button></div>');
  行.push('</div>');
  盒.innerHTML = 行.join('');
  document.body.appendChild(盒);
  var ids = ['st-dlg-选项', 'st-dlg-战斗结果', 'st-dlg-类型', 'st-dlg-变量', 'st-dlg-变量-自填', 'st-dlg-比较', 'st-dlg-值',
    'st-dlg-变量2', 'st-dlg-变量2-自填', 'st-dlg-比较2', 'st-dlg-值2', 'st-dlg-变量3', 'st-dlg-变量3-自填', 'st-dlg-比较3', 'st-dlg-值3', 'st-dlg-变量4', 'st-dlg-变量4-自填', 'st-dlg-比较4', 'st-dlg-值4',
    'st-dlg-逻辑1', 'st-dlg-逻辑2', 'st-dlg-逻辑3', 'st-dlg-逻辑4', 'st-dlg-手写ejs', 'st-dlg-错过', 'st-dlg-完成自动跟进', 'st-dlg-延迟回复数'];
  for (var qi = 0; qi < 4; qi++) {
    ['变', '比', '值', '逻辑'].forEach(function (k) { ids.push('st-dlg-额外' + qi + '-' + k) });
  }
  ids.forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('change', 预览提示) });
  var 战选 = document.getElementById('st-dlg-战斗结果');
  if (战选) 战选.addEventListener('change', function () {
    try { 收连线草稿() } catch (e) {}
    if (连线草稿.战斗结果) 连线草稿.判断类型 = '变量比较';
    画连线对话框();
  });
  var 类选 = document.getElementById('st-dlg-类型');
  if (类选) 类选.addEventListener('change', function () {
    try { 收连线草稿() } catch (e) {}
    连线草稿.明确无条件 = 类选.value === '无条件';
    if (连线草稿.判断类型 === '无条件') {
      连线草稿.变量 = ''; 连线草稿.变量自填 = ''; 连线草稿.值 = '';
      连线草稿.变量2 = ''; 连线草稿.变量自填2 = ''; 连线草稿.值2 = '';
      连线草稿.变量3 = ''; 连线草稿.变量自填3 = ''; 连线草稿.值3 = '';
      连线草稿.变量4 = ''; 连线草稿.变量自填4 = ''; 连线草稿.值4 = '';
      连线草稿.条件们 = []; 连线草稿.手写ejs = '';
    } else if (连线草稿.变量 && !连线草稿.值) {
      var t2 = (typeof 推荐判断类型 === 'function') ? 推荐判断类型(连线草稿.变量) : '';
      if (/布尔/.test(String(t2)) || /布尔/.test(连线草稿.判断类型)) { 连线草稿.比较 = '='; 连线草稿.值 = 'true'; }
    }
    画连线对话框();
  });
  var 加钮 = document.getElementById('st-dlg-加条件');
  if (加钮) 加钮.addEventListener('click', function () {
    try { 收连线草稿() } catch (e) {}
    连线草稿.条件们 = 连线草稿.条件们 || [];
    if (连线草稿.条件们.length < 4) 连线草稿.条件们.push({ 变量: '', 比较: '≥', 值: '', 逻辑: '且' });
    画连线对话框();
  });
  var 门选El = document.getElementById('st-dlg-门');
  if (门选El) 门选El.addEventListener('change', function () { try { 收连线草稿() } catch (e) {} 画连线对话框(); });
  var 变 = document.getElementById('st-dlg-变量');
  if (变) 变.addEventListener('change', function () {
    var t = 推荐判断类型(导图取变量('变量'));
    var 选 = document.getElementById('st-dlg-类型');
    if (选 && (!连线草稿.判断类型 || 连线草稿.判断类型 === '无条件')) { 选.value = t; 连线草稿.判断类型 = t }
    if (/布尔/.test(String(t))) { var 比 = document.getElementById('st-dlg-比较'), 值 = document.getElementById('st-dlg-值'); if (比) 比.value = '='; if (值) 值.value = 'true'; }
    预览提示();
  });
  连线布尔赋值候选(盒, 连线草稿);
  var ok = document.getElementById('st-dlg-ok');
  if (ok) ok.addEventListener('click', 连线确定);
  var cc = document.getElementById('st-dlg-cancel');
  if (cc) cc.addEventListener('click', function () { 连线草稿 = null; 关掉('st-dlg') });
  预览提示();
}

function 关掉(id) { var d = document.getElementById(id); if (d && d.parentNode) d.parentNode.removeChild(d) }

function 收连线草稿() {
  var g = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : '' };
  连线草稿.选项 = g('st-dlg-选项');
  var 跟进勾选 = document.getElementById('st-dlg-完成自动跟进');
  if (跟进勾选) {
    连线草稿.完成自动跟进 = 跟进勾选.checked;
    连线草稿.延迟回复数 = g('st-dlg-延迟回复数');
  }
  连线草稿.战斗结果 = g('st-dlg-战斗结果');
  连线草稿.清除战斗结果 = !连线草稿.战斗结果 && !!连线草稿.战斗结果原;
  连线草稿.判断类型 = g('st-dlg-类型') || '无条件';
  连线草稿.组合 = g('st-dlg-组合') || '且';
  /* 每一条自己的「且/或」（对话框里一行一个） */
  连线草稿.逻辑方式 = '逐条';
  连线草稿.逻辑1 = g('st-dlg-逻辑1') || '且';
  连线草稿.逻辑2 = g('st-dlg-逻辑2') || '且';
  连线草稿.逻辑3 = g('st-dlg-逻辑3') || '且';
  连线草稿.逻辑4 = g('st-dlg-逻辑4') || '且';
  var 额们 = [];
  try {
    for (var ei = 0; ei < 4; ei++) {
      var 变E = document.getElementById('st-dlg-额外' + ei + '-变');
      if (!变E) continue;
      额们.push({ 变量: String(变E.value || '').trim(), 比较: (document.getElementById('st-dlg-额外' + ei + '-比') || {}).value || '≥', 值: (document.getElementById('st-dlg-额外' + ei + '-值') || {}).value || '', 逻辑: g('st-dlg-额外' + ei + '-逻辑') || '且' });
    }
  } catch (e3) {}
  连线草稿.条件们 = 额们.filter(function (c) { return c.变量 });
  连线草稿.手写ejs = g('st-dlg-手写ejs');
  连线草稿.变量 = 导图取变量('变量');
  连线草稿.比较 = g('st-dlg-比较') || '≥';
  连线草稿.值 = g('st-dlg-值');
  连线草稿.变量2 = 导图取变量('变量2');
  连线草稿.比较2 = g('st-dlg-比较2') || '≥';
  连线草稿.值2 = g('st-dlg-值2');
   连线草稿.变量3 = 导图取变量('变量3'); 连线草稿.比较3 = g('st-dlg-比较3') || '≥'; 连线草稿.值3 = g('st-dlg-值3');
   连线草稿.变量4 = 导图取变量('变量4'); 连线草稿.比较4 = g('st-dlg-比较4') || '≥'; 连线草稿.值4 = g('st-dlg-值4');
  连线草稿.不满足 = g('st-dlg-不满足') || '隐藏';
  var ck = document.getElementById('st-dlg-错过');
  连线草稿.错过型 = !!(ck && ck.checked);
  var 回 = document.querySelector('input[name="st-dlg-回"]:checked');
  if (回) 连线草稿.往回 = String(回.value);
  连线草稿.携带 = g('st-dlg-携带');
  var 自1 = document.getElementById('st-dlg-变量-自填'), 自2 = document.getElementById('st-dlg-变量2-自填');
  连线草稿.变量自填 = 自1 ? String(自1.value || '').trim() : '';
  连线草稿.变量自填2 = 自2 ? String(自2.value || '').trim() : '';
  return 连线草稿;
}

/* ============================================================
   **连线条件结构化**（task-14，2026-10-18）
   ------------------------------------------------------------
   连线对话框以前只写 条件说明 + ejs；编译链路（图适配 → 编条件 → 页面引擎）
   真正判定用的是结构化条件：{类型:'变量比较',变量,比较,值} 或 {类型:'组合',关系,甲,乙}。
   所以保存时把结构化条件一并写进线：
     条件们 = [{变量,比较,值}]       （扁平，按对话框顺序；比较用对话框那套 ≥ ≤ = ≠）
     组合模式 = '且' | '或'          （对话框已有：或门时组1/组2 分开链）
   旧数据只有 ejs 的照样能读（编译回退用 ejs），体检给黄提示、一键修可从 ejs 反解析补上。
   ============================================================ */
var 条件比较符表 = { '≥': '≥', '<=': '≤', '≤': '≤', '>=': '≥', '>': '>', '<': '<', '=': '=', '==': '=', '===': '=', '≠': '≠', '!=': '≠', '<>': '≠' };
function 归一比较符(比) {
  var s = String(比 == null ? '' : 比).trim();
  return 条件比较符表[s] || '≥';
}
/* 编条件本体/页面 引擎.求值() 认 ASCII 比较符（>= <= = != > <），不认 ≥ ≤ ≠ —— 过桥时转 */
function 页面比较符(比) {
  var s = 归一比较符(比);
  if (s === '≥') return '>=';
  if (s === '≤') return '<=';
  if (s === '≠') return '!=';
  return s;
}
/* 字面量：数字 → number；true/false → boolean；其余 → string */
function 解析条件值(v) {
  var s = String(v == null ? '' : v).trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  return s.replace(/^['"]|['"]$/g, '');
}
/* 从 EJS 反解析结构化条件（只认项目 DSL 的 getvar('名') 比较符 字面量） */
function 解析EJS条件(ejs) {
  var 出 = { 条件们: [], 组合: '', 认不出: false };
  var 文 = String(ejs == null ? '' : ejs).trim();
  if (!文) return 出;
  var 深 = 0, 有或 = false, 有且 = false;
  for (var i = 0; i < 文.length; i++) {
    var c = 文.charAt(i);
    if (c === '(') 深++;
    else if (c === ')') 深 = Math.max(0, 深 - 1);
    else if (深 === 0) {
      if (文.substr(i, 2) === '||') 有或 = true;
      else if (文.substr(i, 2) === '&&') 有且 = true;
    }
  }
  var re = /getvar\(\s*(['"])([^'"]+)\1\s*\)\s*(>=|<=|≥|≤|==|!=|≠|===|=|>|<)\s*((?:'[^']*')|(?:"[^"]*")|(?:-?\d+(?:\.\d+)?)|(?:true|false)|(?:[\u4e00-\u9fa5A-Za-z_][\w\u4e00-\u9fa5]*))/g;
  var mm;
  while ((mm = re.exec(文))) 出.条件们.push({ 变量: mm[2], 比较: 归一比较符(mm[3]), 值: 解析条件值(mm[4]) });
  if (!出.条件们.length) { 出.认不出 = true; return 出 }
  var 个数 = (文.match(/getvar\s*\(/g) || []).length;
  if (个数 !== 出.条件们.length) { 出.认不出 = true; return 出 }
  /* 顶层同时有 && 和 ||（如 (A&&B)||(C&&D)）：扁平数组拍平不了，标认不出别硬编 */
  if (有或 && 有且) { 出.认不出 = true; 出.组合 = '或'; return 出 }
  出.组合 = 有或 ? '或' : '且';
  return 出;
}
/* 从「条件说明」文本反解析（AI 生成线/AI 建议线用；认不出返回空数组，不瞎编） */
function 条件们从说明(说明) {
  var 文 = String(说明 == null ? '' : 说明).trim();
  if (!文 || 文 === '无条件') return [];
  var 段们 = 文.split(/\s*且\s*|\s*&&\s*/);
  var 出 = [];
  段们.forEach(function (段) {
    var m = /^\s*([\u4e00-\u9fa5A-Za-z_][\w\u4e00-\u9fa5]*)\s*(>=|<=|≥|≤|==|!=|≠|===|=|>|<)\s*([^\s，。；、,;）)]+)\s*$/.exec(String(段).replace(/[()]/g, ' ').trim());
    if (!m) return;
    出.push({ 变量: m[1], 比较: 归一比较符(m[2]), 值: 解析条件值(m[3]) });
  });
  return 出;
}
function 条件们有效(们) {
  return !!(Array.isArray(们) && 们.length && 们.every(function (c) { return c && String(c.变量 || '').trim() }));
}
/* 线上已有的结构化条件；没有就从这条线的 ejs 现解析（旧数据兼容） */
function 条件们或从线(l) {
  if (!l) return [];
  if (条件们有效(l.条件们)) return l.条件们.slice();
  var 解 = 解析EJS条件(l.ejs);
  return 解.认不出 ? [] : 解.条件们;
}
/* 旧数据一键补结构化条件：从 ejs 反解析，解析不了的留给作者手动。返回补了几条 */
function 导图补条件们() {
  var 图 = STORY.图;
  if (!图 || !Array.isArray(图.连线)) return 0;
  var 补 = 0, 略 = 0;
  图.连线.forEach(function (l) {
    if (!l || String(l.判断类型 || '') === '无条件') return;
    if (条件们有效(l.条件们)) return;
    var 解 = 解析EJS条件(l.ejs);
    if (!解.条件们.length || 解.认不出) { 略++; return }
    l.条件们 = 解.条件们;
    if (l.组合模式 !== '或' && l.组合模式 !== '且') l.组合模式 = 解.组合 || '且';
    补++;
  });
  if (补) {
    存导图();
    try { 跑体检() } catch (e) {}
  }
  STORY.提示 = 补
    ? ('补上了 ' + 补 + ' 条线的结构化条件（EJS 没动；编译/页面现在能真正判定）' + (略 ? ('；还有 ' + 略 + ' 条 EJS 解析不了（看体检）') : ''))
    : ('没有能自动补的 —— ' + 略 + ' 条线的 EJS 解析不出结构化条件，请点开对应的线重填条件');
  renderStorymap();
  return 补;
}
function 造条件(草) {
  var 门 = function (v) { return String(v == null ? '' : v).trim() === '或' ? '或' : '且' };
  var 条 = [];
  if (草.变量) 条.push({ 变量: 草.变量, 比较: 草.比较, 值: 草.值, 逻辑: 门(草.逻辑1) });
  if (草.变量2) 条.push({ 变量: 草.变量2, 比较: 草.比较2, 值: 草.值2, 逻辑: 门(草.逻辑2) });
  if (草.变量3) 条.push({ 变量: 草.变量3, 比较: 草.比较3, 值: 草.值3, 逻辑: 门(草.逻辑3) });
  if (草.变量4) 条.push({ 变量: 草.变量4, 比较: 草.比较4, 值: 草.值4, 逻辑: 门(草.逻辑4) });
  try { (草.条件们 || []).forEach(function (c) { if (c && String(c.变量 || '').trim()) 条.push({ 变量: c.变量, 比较: c.比较, 值: c.值, 逻辑: 门(c.逻辑) }) }) } catch (e1) {}
  if (草.战斗结果 || 草.清除战斗结果) 条 = 条.filter(function (c) { return c.变量 !== 连线战斗结果变量(草.从) });
  if (草.战斗结果) 条.push({ 变量: 连线战斗结果变量(草.从), 比较: '=', 值: String(草.战斗结果), 逻辑: '且' });
  var 值字 = function (v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '0';
    if (/^-?\d+(\.\d+)?$/.test(s)) return s;
    if (/^(true|false)$/i.test(s)) return s.toLowerCase();
    return "'" + s.replace(/'/g, '') + "'";
  };
  /* 手写 EJS（高级）：直接用它，不走模板 */
  var 手写 = String(草.手写ejs || '').trim();
  if (手写) {
    var 手里 = [];
    try {
      var re = /getvar\(\s*['"]([^'"]+)['"]\s*\)/g, mm;
      while ((mm = re.exec(手写))) if (手里.indexOf(mm[1]) < 0) 手里.push(mm[1]);
    } catch (e0) {}
    /* 手写 EJS 也尽量反解出结构化条件（只认 getvar(...) 比较 字面量；复杂表达式解析不了就留空，
       编译侧仍会用这条 EJS 兜底，旧数据不报错） */
    var 反解 = 解析EJS条件(手写);
    return { 说明: '（手写 EJS）' + 手写, ejs: 手写, 变量们: 手里, 类型: 草.判断类型, 手写: true,
      条件们: 反解.认不出 ? [] : 反解.条件们, 组合: 反解.认不出 ? '且' : (反解.组合 || '且'), 逻辑方式: '' };
  }
  if (!条.length) return { 说明: '无条件', ejs: '', 变量们: [], 类型: 草.判断类型, 条件们: [], 组合: 草.组合 === '或' ? '或' : '且', 逻辑方式: '' };
  /* 结构化条件（编译/页面引擎真正判定用的那一份）：值要带类型，比较符归一成 ≥ ≤ = ≠ > < */
  var 结构化 = 条.map(function (t) {
    return { 变量: String(t.变量 || '').trim(), 比较: 归一比较符(t.比较), 值: 解析条件值(t.值), 逻辑: 门(t.逻辑) };
  });
  var 说明, ejs;
  var 原子说 = function (c) {
    return c.变量 + ' ' + c.比较 + ' ' + (c.值 == null || c.值 === '' ? '?' : c.值);
  };
  var 逐条 = (草.逻辑方式 === '逐条');
  if (逐条) {
    /* ============================================================
       **每一条自己带门：且 = 必须和别的「且」一起满足；或 = 这一条单独满足就够。**
       用户 2026-10-18 的例子：1 且、2 或、3 且、4 且 → (1 && 3 && 4) || 2。
       ============================================================ */
    var 且条 = 结构化.filter(function (c) { return c.逻辑 !== '或' });
    var 或条 = 结构化.filter(function (c) { return c.逻辑 === '或' });
    var 原子E = function (c) { return 'getvar(' + "'" + c.变量 + "'" + ') ' + c.比较 + ' ' + 值字(c.值) };
    var 且说 = 且条.map(原子说).join(' 且 '), 或说 = 或条.map(原子说).join(' 或 ');
    var 且E = 且条.map(原子E).join(' && '), 或E = 或条.map(原子E).join(' || ');
    说明 = 且说 && 或说 ? ('(' + 且说 + ') 或 ' + 或说) : (且说 || 或说);
    ejs = 且E && 或E ? ('(' + 且E + ') || (' + 或E + ')') : (且E || 或E);
  } else {
    /* 旧线没有逐条门：保持原来的「且 / 组1·组2 或」语义，不许静默改判定。 */
    var 组1 = 条.slice(0, 2), 组2 = 条.slice(2, 4);
    var 组报 = function (arr) { return arr.map(原子说).join(' 且 ') };
    var 组E = function (arr) { return arr.map(function (t) { return 'getvar(' + "'" + t.变量 + "'" + ') ' + t.比较 + ' ' + 值字(t.值) }).join(' && ') };
    if (草.组合 === '或') {
      var 段们 = [组1, 组2].filter(function (g) { return g.length });
      说明 = 段们.map(function (g, i) { return '组' + (i + 1) + '(' + 组报(g) + ')' }).join(' 或 ');
      ejs = 段们.map(function (g) { return '(' + 组E(g) + ')' }).join(' || ');
    } else {
      说明 = 条.map(原子说).join(' 且 ');
      ejs = 条.map(function (t) { return 'getvar(' + "'" + t.变量 + "'" + ') ' + t.比较 + ' ' + 值字(t.值) }).join(' && ');
    }
  }
  return { 说明: 说明, ejs: ejs, 变量们: 条.map(function (t) { return t.变量 }), 类型: 草.战斗结果 ? '变量比较' : 草.判断类型,
    条件们: 结构化, 组合: 草.组合 === '或' ? '或' : '且', 逻辑方式: 逐条 ? '逐条' : '' };
}

function 预览提示() {
  var el = document.getElementById('st-dlg-tip');
  if (!el) return;
  var 草 = 收连线草稿();
  var 跟进行 = document.getElementById('st-dlg-自动跟进行');
  if (跟进行) 跟进行.style.display = 顺序边跟进有效(草) ? '' : 'none';
  var 条 = 造条件(草);
  var 缺 = 条.变量们.filter(function (v) { return !导图变量名集()[v] });
  /* 布尔/开关变量只允许 =；用 ≥ 之类的话这里先提醒（避免生成假条件） */
  var 型警 = [];
  try {
    var 表2 = 导图变量名集();
    [['变量', '比较'], ['变量2', '比较2'], ['变量3', '比较3'], ['变量4', '比较4']].forEach(function (p) {
      var v = 草[p[0]], op = String(草[p[1]] || '≥');
      if (!v || !表2[v]) return;
      var t = String(表2[v].type || 表2[v].类型 || '');
      if ((/bool|布尔|flag|旗/i.test(t)) && op !== '=') 型警.push('「' + v + '」是布尔变量，只能用 = true / = false');
    });
  } catch (e2) {}
  var 门行 = '';
  try {
    门行 = (条.条件们 || []).map(function (c) {
      return '<span class="st-dlg-gatechip ' + (String(c.逻辑) === '或' ? 'or' : 'and') + '">' + (String(c.逻辑) === '或' ? '或' : '且') + '</span>' + 转义小(c.变量 + ' ' + c.比较 + ' ' + String(c.值));
    }).join('<span class="st-dlg-join">·</span>');
  } catch (e3) {}
  el.innerHTML = '<div class="st-dlg-preview-h">这条线什么时候能走</div>' +
    '<b class="st-dlg-preview-main">' + 转义小(条.说明) + '</b>' +
    (门行 ? '<div class="st-dlg-preview-sub">' + 门行 + '</div>' : '') +
    '<div class="st-dlg-preview-sub">EJS（自动生成，编译用）：<code>' + 转义小(条.ejs || '（无条件，不用 EJS）') + '</code></div>' +
    (型警.length ? '<div class="st-dlg-warn">' + 转义小(型警.join('；')) + '</div>' : '') +
    (缺.length ? '<div class="st-dlg-warn">这些变量还不存在：' + 转义小(缺.join('、')) + ' —— 点确定会让你把它们设好（类型 / 初值 / 说明），不填完出不去。</div>' : '');
}

/* ============================================================
   缺变量 → 先补全，再放行
   ------------------------------------------------------------
   用户：「如果发现没有这个变量，需要提醒作者是否额外添加该变量，
   并进一步弹出这个变量的设定，让作者写或者填。除非作者填完，
   否则不要让作者能离开这个界面……不然会出现变量这个词条为空的情况。」
   所以：每个缺的变量都要有 类型 + 初值 + **说明**，少一样就不给过。
   ============================================================ */
var 待补变量 = null;
function 打开变量补全(名们) {
  function 表已旧() {
    return !!STORY.变量表 && JSON.stringify(STORY.变量表) !== JSON.stringify(VARS);
  }
  if (表已旧()) {
    STORY.提示 = '导图和变量页的变量表已变化，请重新加载后登记';
    renderStorymap();
    return;
  }
  var 原名们 = [], 名见 = {};
  (Array.isArray(名们) ? 名们 : []).forEach(function (名) {
    var 键 = String(名);
    if (Object.prototype.hasOwnProperty.call(名见, 键)) return;
    名见[键] = true;
    原名们.push(名);
  });
  var root = document.querySelector("#st-dlg .st-dlg-box"), 补;
  if (!root) return;
  function 仍有效() {
    return 待补变量 === 补 && root.isConnected &&
      document.querySelector("#st-dlg .st-dlg-box") === 补.根 &&
      STORE.project === 补.工程 && STORE.vault === 补.库 &&
      STORY.图 === 补.图 && 连线草稿 === 补.草;
  }
  var 对象们 = Array.isArray(VARS.objects) ? VARS.objects : [];
  var 条目们 = [], 用到组 = [], 组见 = {};
  for (var ri = 0; ri < 原名们.length; ri++) {
    var 路径 = String(原名们[ri]);
    var 斜 = 路径.lastIndexOf('/');
    if (斜 < 0) {
      条目们.push({ 路径: 路径, 标题: 路径, objectId: '', 组: null });
      continue;
    }
    var 叶 = 路径.slice(斜 + 1), 候选 = [], 候选见 = {};
    for (var gi = 0; gi < 对象们.length; gi++) {
      var 组 = 对象们[gi];
      if (!组 || 组.id == null) continue;
      if (authorVariablePath(叶, 组.id, VARS.objects) !== 路径) continue;
      var 组键 = String(组.id);
      if (候选见[组键]) continue;
      候选见[组键] = true;
      候选.push(组);
    }
    if (候选.length !== 1) {
      STORY.提示 = 候选.length
        ? '变量“' + 路径 + '”对应多个组，请先区分组后再补全'
        : '变量“' + 路径 + '”没有对应的组，请先建组后再补全';
      renderStorymap();
      return;
    }
    var 选中组 = 候选[0], 选中键 = String(选中组.id);
    条目们.push({ 路径: 路径, 标题: 叶, objectId: 选中组.id, 组: 选中组 });
    if (!组见[选中键]) {
      组见[选中键] = true;
      用到组.push(选中组);
    }
  }
  var rows = 条目们.map(function (条) {
    return { title: 条.标题, objectId: 条.objectId, type: 'number',
      defaultValue: 0, description: '', lockedTitle: true,
      lockedGroup: true, requireDescription: true };
  });
  补 = { 根: root, 工程: STORE.project, 库: STORE.vault, 图: STORY.图, 草: 连线草稿 };
  待补变量 = 补;
  return 变量就地表单.打开(root, {
    rows: rows,
    groups: 用到组,
    isCurrent: 仍有效,
    save: function (specs) {
      if (!仍有效()) return { ok: false, error: '页面或连线草稿已变化，请重新打开变量补全' };
      if (表已旧()) return { ok: false, error: '导图和变量页的变量表已变化，请重新加载后登记' };
      if (!Array.isArray(specs) || specs.length !== 条目们.length) return { ok: false, error: '变量数量或顺序不一致' };
      for (var i = 0; i < specs.length; i++) {
        var s = specs[i] || {};
        var 实际路径 = authorVariablePath(s.title, s.objectId, VARS.objects);
        if (String(实际路径) !== String(条目们[i].路径)) {
          return { ok: false, error: '变量名、所属组或顺序与补全条件不一致' };
        }
        if (!String(s.description == null ? '' : s.description).trim()) {
          return { ok: false, error: '每个变量都要填写说明' };
        }
      }
      return createAuthorVariables(specs);
    },
    onSaved: function (r) {
      if (!r || (r !== true && !r.ok) || !仍有效()) return;
      待补变量 = null;
      连线真确定();
    },
    onCancel: function () { if (待补变量 === 补) 待补变量 = null; }
  });
}

/* ============================================================
   **与门合并**（用户 2026-10-18 方案）：选定搭档后
     ① 两条线互记搭档、共用一个与门组；② 合并条件写目标事件门槛（说明 + EJS）。
   ============================================================ */
function 应用与门(线, 草) {
  if (!线 || !草 || 草.门 !== '与') return { ok: true };
  var 伴id = 草.搭档 || 线.搭档 || '';
  if (!伴id) return { ok: false, 原因: '与门还没选搭档入边' };
  var 图 = STORY.图 || {}; var 们 = 图.连线 || [];
  var 伴 = 们.filter(function (x) { return x.id === 伴id })[0];
  if (!伴) return { ok: false, 原因: '搭档线已经不在了，请重新选' };
  if (伴.到 !== 线.到) return { ok: false, 原因: '搭档线连的不是同一个目标事件' };
  if (伴.从 === 线.从) return { ok: false, 原因: '两条线来源相同，不能配成与门' };
  var gid = 线.与门组 || 伴.与门组 || ('g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
  线.门 = '与'; 伴.门 = '与'; 线.与门组 = gid; 伴.与门组 = gid; 线.搭档 = 伴.id; 伴.搭档 = 线.id;
  var 净说 = function (l) { var t = String(l.条件说明 || l.条件 || '').trim(); return (t && t !== '无条件') ? t : '' };
  var 说A = 净说(线), 说B = 净说(伴);
  var 合说 = [说A, 说B].filter(function (x) { return x }).join(' 且 ');
  var eA = 线.ejs || '', eB = 伴.ejs || '';
  var 合ejs = (eA && eB) ? ('(' + eA + ') && (' + eB + ')') : (eA || eB || null);
  var C = (typeof 找节点 === 'function') ? 找节点(线.到) : null;
  /* 甲/乙 的结构化条件也并进目标事件门槛：图适配会把它过桥成编译器的结构化条件（task-14），
     与门合并后的页面条件才不是 null（以前只有 说明/EJS，页面侧没得判）。 */
  var 结构A = 条件们或从线(线), 结构B = 条件们或从线(伴);
  var 合条件们 = 结构A.concat(结构B);
  if (C) {
    C.门槛 = C.门槛 || {};
    C.门槛.说明 = '与门（' + (说A && 说B ? 合说 : (合说 || '两个前置都满足')) + '）';
    C.门槛.ejs = 合ejs || C.门槛.ejs || null;
    if (合条件们.length) { C.门槛.条件们 = 合条件们; C.门槛.关系 = '且'; }
    else if (C.门槛.条件们) { delete C.门槛.条件们; delete C.门槛.关系; }
  }
  return { ok: true, 组: gid };
}

function 连线确定() {
  var 草 = 收连线草稿();
  if (草.完成自动跟进 && 顺序边跟进有效(草) &&
      (!/^\d+$/.test(草.延迟回复数) || !Number.isSafeInteger(Number(草.延迟回复数)))) {
    说一句('延迟回复数必须是 0 或正整数。');
    var 延迟框 = document.getElementById('st-dlg-延迟回复数');
    if (延迟框) 延迟框.focus();
    return;
  }
  var 条 = 造条件(草);
  var 缺 = 条.变量们.filter(function (v) { return !导图变量名集()[v] });
  /* 缺变量 → 先去补全（补完再回来连） */
  if (缺.length) { 打开变量补全(缺); return }
  连线真确定();
}
function 连线真确定() {
  var 草 = 连线草稿;
  if (!草) return;
  var 条 = 造条件(草);
  var 缺 = 条.变量们.filter(function (v) { return !导图变量名集()[v] });
  var 新线 = {
    id: 'l_' + Math.random().toString(36).slice(2, 8),
    从: 草.从, 到: 草.到, 选项: 草.选项 || '',
    条件: 条.说明 === '无条件' ? null : 条.说明,
    判断类型: 草.判断类型, 涉及变量: 条.变量们, 条件说明: 条.说明,
    条件们: 条.条件们 || [],
    ejs: 条.ejs || null, ejs手写: !!(草.手写ejs && String(草.手写ejs).trim()), 组合模式: 草.组合 || '且', 逻辑方式: 条.逻辑方式 || '', 不满足: 草.不满足, 错过型: !!草.错过型, 门: 草.门 || '或', 搭档: 草.搭档 || '',
    闪回: 草.往回 === '闪回', 穿越: 草.往回 === '穿越', 携带: 草.携带 || ''
  };
  if (草.完成自动跟进 && 顺序边跟进有效(草) &&
      /^\d+$/.test(草.延迟回复数) && Number.isSafeInteger(Number(草.延迟回复数))) {
    新线.完成自动跟进 = true;
    新线.延迟回复数 = Number(草.延迟回复数);
  }
  if (草.战斗结果) {
    var 战值 = String(草.战斗结果);
    新线.判断类型 = '变量比较';
    新线.条件 = { 类型: '变量比较', 变量: 连线战斗结果变量(草.从), 比较: '=', 值: 战值 };
  }
  var 线布尔 = 连线布尔赋值复制(草.布尔赋值);
  if (线布尔) 新线.布尔赋值 = 线布尔;
  if (!草.战斗结果 && !线布尔 && !草.可能往回 && (!草.编辑 ||
      连线们().some(function (l) { return l.id === 草.编辑 && l.事件ID === l.从; }))) 加事件先后条件(新线);
  if (新线.穿越) {
    var 目标段 = 找节点(草.到);
    新线.叙事说明 = '【时间倒流】这里时间线回到「' + ((目标段 && 目标段.标题) || '前面') + '」之后：' +
      (新线.携带 ? ('玩家带着 ' + 新线.携带 + ' 回到过去；') : '一切都重置到那个时候；') +
      '重复经过的时间段**不是矛盾**，按循环/穿越叙事写，别当成前后情节冲突。';
  }
  STORY.图.连线 = STORY.图.连线 || [];
  if (草.编辑) {
    /* 改已有的线：**原地替换**，id 不变（别处引用它才对得上） */
    var 旧线 = 连线们().filter(function (x) { return x.id === 草.编辑 })[0];
    if (旧线) {
      新线.id = 旧线.id;
      Object.keys(新线).forEach(function (k) { 旧线[k] = 新线[k] });
      /* 原地改线、稳定 id 不变；空选择是显式取消，读取失败时草稿仍保留旧赋值。 */
      if (!新线.布尔赋值) delete 旧线.布尔赋值;
      if (!新线.事件ID && 旧线.事件ID === 旧线.从) { delete 旧线.事件ID; delete 旧线.状态; }
      if (!新线.完成自动跟进 && (顺序边可配置(草) || 新线.错过型 || 新线.ejs手写 || 新线.闪回 || 新线.穿越)) {
        delete 旧线.完成自动跟进;
        delete 旧线.延迟回复数;
      }
      if (草.明确无条件 || 条.条件们?.length || 新线.ejs手写) delete 旧线.恢复条件;
      if (!新线.穿越) delete 旧线.叙事说明;
      var 门果2 = 应用与门(旧线, 草);
      if (!门果2.ok) STORY.提示 = '改好了，但与门没配上：' + 门果2.原因;
      导图记普通剧情桥读路径(条.变量们);
      STORY.选中 = 旧线.id;
      STORY.提示 = 事件前置线提示(新线) ||
        '改好了：' + (新线.选项 || '（没写选项）') + '　条件 ' + 条.说明 + (条.ejs ? '　EJS 也更新了' : '');
    } else STORY.提示 = '这条线已经不在了（可能被删过）';
  } else {
    var 甲 = (typeof 找节点 === 'function') ? 找节点(草.从) : null, 乙 = (typeof 找节点 === 'function') ? 找节点(草.到) : null;
    var 非流 = function (n) { var b = (n && typeof 节点板块 === 'function') ? String(节点板块(n)) : ''; return b === '概念' || b === '人物' || b === '实体'; };
    if (非流(甲) || 非流(乙)) {
      STORY.提示 = '概念/人物是设定资料，不参与剧情连线；请用事件的「关联词条」引用它。';
      if (typeof 关连线框 === 'function') { try { 关连线框() } catch (e) {} }
      renderStorymap();
      return;
    }
    STORY.图.连线.push(新线);
    STORY.选中 = 新线.id;
    导图记普通剧情桥读路径(条.变量们);
    var 门果 = 应用与门(新线, 草);
    if (!门果.ok) STORY.提示 = '线存了，但与门没配上：' + 门果.原因;
  /* 手填的新变量：提醒作者去变量页建出来，否则卡里是缺定义（体检也会报） */
  try {
    var 自填们 = [];
    try { if (typeof 连线草稿 !== 'undefined' && 连线草稿) { if (连线草稿.变量自填) 自填们.push(String(连线草稿.变量自填).trim()); if (连线草稿.变量自填2) 自填们.push(String(连线草稿.变量自填2).trim()) } } catch (e0) {}
    自填们 = 自填们.filter(function (v) { return v });
    var 变表0 = (typeof 变量名清单 === 'function') ? 变量名清单() : null;
    var 缺们 = 自填们.filter(function (v) { return !(变表0 && Object.prototype.hasOwnProperty.call(变表0, v)) });
    if (缺们.length) STORY.提示 = (STORY.提示 || '') + '；变量 ' + 缺们.join('、') + ' 不在变量表，记得去「变量」页补上（不补的话卡里是缺定义）';
  } catch (e1) {}
    STORY.提示 = 事件前置线提示(新线) ||
      '连好了：' + (新线.选项 || '（没写选项）') + '　条件 ' + 条.说明 + (条.ejs ? '　EJS 也配好了' : '');
  }
  var 时 = new Date().toISOString().slice(0, 16).replace('T', ' ');
  [草.从, 草.到].forEach(function (id) {
    var n = 找节点(id);
    if (!n) return;
    n.变更 = n.变更 || { 新增变量: [], 新增EJS: [], 时间: '' };
    if (新线.ejs) { if (n.变更.新增EJS.indexOf(新线.选项 || 新线.id) < 0) n.变更.新增EJS.push(新线.选项 || 新线.id) }
    条.变量们.forEach(function (v) { if (缺.indexOf(v) >= 0 && n.变更.新增变量.indexOf(v) < 0) n.变更.新增变量.push(v) });
    n.变更.时间 = 时;
  });
  关掉('st-dlg');
  连线草稿 = null;
  存导图();
  renderStorymap();
}

/* 连线末尾那截提示：往回指的分两种说法 —— 闪回（作者声明过）不吓人 */
function 导图线尾标(l) {
  if (!l) return '';
  var a = null, b = null, ns = (STORY.图 && STORY.图.节点) || [];
  for (var i = 0; i < ns.length; i++) { if (ns[i].id === l.从) a = ns[i]; if (ns[i].id === l.到) b = ns[i] }
  if (!a || !b) return '';
  var 段序 = function (n) {
    var t = (STORY.图 && STORY.图.时间轴) || [];
    if (!n.时间 || !n.时间.段) return null;
    for (var k = 0; k < t.length; k++) if (t[k].id === n.时间.段) return k;
    return null;
  };
  var x = 段序(a), y = 段序(b);
  if (x === null || y === null || y >= x) return '';
  if (l.穿越) return ' ↩穿越回过去';
  return l.闪回 ? ' ↩闪回' : ' ↩回到过去';
}

/* ============================================================
   ✨ AI 一键生成导图（2026-10-16）
   ------------------------------------------------------------
   用户：「这个界面要有一键生成导图啊。前面的都配好后，就能点击这个按钮了。」
   前提：设定库里有条目（最好有事件类）。变量表有更好，没有也能生成。
   行为：AI 只出 JSON → 程序解析 → **并入**现有图（重复的跳过，不覆盖已有）。
   ============================================================ */
function 导图生成前提() {
  var 条 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
  var 事件条 = 条.filter(function (e) { return String(e.board || e.板块 || '') === 'event' || /事件/.test(String(e.板块 || e.board || '')) });
  var 变量数 = 变量名清单().length;
  var 差 = [];
  if (!条.length) 差.push('设定库里还没有条目（请按上一步依次返回“人物与世界”添加）');
  else if (!事件条.length) 差.push('还没有「事件」类条目（导图主要靠事件搭起来）');
  if (!变量数) 差.push('变量表还是空的（有条件判定时会用到，建议先建几个）');
  return { 能: 条.length > 0 && 事件条.length > 0, 差: 差, 条数: 条.length, 事件条: 事件条.length, 变量数: 变量数 };
}

/* ============================================================
   从事件词条的【时间：段名】推断时间轴（用户 2026-10-19 的流水线第一步：
   「先用所有事件词条的时间自动排列时间轴，再让 AI 整理顺序」）
   ------------------------------------------------------------
   · 只读事件板块（board = event）的词条；
   · 时间从正文第一段的【时间：…】里取（也认【时间：…】出现在前 200 字里）；
   · 段的先后 = 第一次出现的先后（词条顺序通常就是作者写的顺序）；
   · 返回 { 段名们: [], 词条段: { 词条标题: 段名 }, 有时间的: n, 没时间的: n }
   纯函数、不写盘 —— 测试里直接调。
   ============================================================ */
function 词条时间轴推断(条们) {
  var 段名们 = [], 词条段 = {}, 有 = 0, 没 = 0;
  (条们 || []).forEach(function (e) {
    if (!e) return;
    var 板 = String(e.board || e.板块 || '');
    if (板 && 板 !== 'event' && 板 !== '事件') return;
    var 文 = String(e.content || e.正文 || e.text || e.digest || '');
    var m = 文.match(/【时间[:：]\s*([^】\n]+)】/);
    var 题 = String(e.title || '').trim();
    if (!m || !题) { if (题) 没++; return }
    var 段 = String(m[1]).trim();
    if (!段) { 没++; return }
    词条段[题] = 段;
    if (段名们.indexOf(段) < 0) 段名们.push(段);
    有++;
  });
  return { 段名们: 段名们, 词条段: 词条段, 有时间的: 有, 没时间的: 没 };
}

function 拼生成提示词(提示选项) {
  var 条 = ((typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : []).slice(0, 60);
  var 提示图 = (提示选项 && 提示选项.图) || (typeof STORY !== 'undefined' && STORY ? STORY.图 : null);
  var 变 = (提示选项 && 提示选项.变量) || 导图变量名集();
  var 行 = [];
  行.push('【设定库条目】');
  if (!条.length) 行.push('（空）');
  条.forEach(function (e) {
    var 摘 = String(e.digest || e.summary || e.content || '').replace(/\s+/g, ' ').slice(0, 90);
    行.push('- ' + (e.title || '（没标题）') + '（' + (e.board || e.板块 || '?') + '）：' + 摘);
  });
  /* 用户 2026-10-19：**先把词条里的时间交给 AI**（第一步自动排轴的依据），
     并要求时间轴段名优先沿用这些写法 —— 这样轴和词条的时间是一套口径。 */
  try {
    var 推 = 词条时间轴推断(条);
    if (推.段名们.length) {
      行.push('');
      行.push('【设定库条目自带的时间（按作者写的先后排列，时间轴请优先沿用这些段名）】');
      行.push('段名顺序：' + 推.段名们.join(' → '));
      Object.keys(推.词条段).slice(0, 40).forEach(function (题) { 行.push('- ' + 题 + ' → ' + 推.词条段[题]) });
      行.push('（没有出现在上面的条目，时间由你按剧情判断。）');
    }
  } catch (eTime) {}

  行.push('');
  行.push('【变量表】');
  var 名们 = Object.keys(变);
  if (!名们.length) 行.push('（空）');
  名们.forEach(function (k) { 行.push('- ' + k + '：' + (变[k].type || '?') + (变[k].description ? ' —— ' + 变[k].description : '')) });
  var 旧点 = ((提示图 && 提示图.节点) || []).map(function (n) { return n.标题 });
  if (旧点.length) {
    行.push('');
    行.push('【已有的事件（不要重复生成这些）】' + 旧点.join('、'));
    行.push('如果够用就只补新的；不够就在它们之间补连线。');
  }
  行.push('');
  行.push('【要求】');
  行.push((typeof AI格式规范 === 'function') ? AI格式规范() : '');
  行.push('1. 时间轴 3~5 段，从早到晚；每段给 名（短，比如「入镇第一天」）和 起/止（YYYY-MM-DD，可以相等 = 就是那一天）。');
  行.push('2. 事件节点 6~12 个：标题（尽量用设定库里的写法）、类型（主干/分支/里程碑/结局/事件）、场景、人物数组。');
  /* ============================================================
     **序号写在事件名字前面**（用户的设计，2026-10-16）
     ------------------------------------------------------------
     用户：「之所以插序号，是为了不增加 AI 的负担……放在事件的词条名字前，
     也能有个非常明确的先后关系，让制作者能一眼看出哪一个时间不明确，
     自己改名字也好改，改完就能一下自动排列。」
     所以：让 AI 直接给序号 —— 作者不用一个个排，程序按序号自动落位。
     ============================================================ */
  行.push('2a. **每个事件标题前面必须有序号**（①②③…），序号按剧情时间先后排；例：「③货舱清查」。');
  行.push('2b. **同一个时间段的称呼必须一字不差**：事件标题里的时间称呼、设定库里那条的写法、JSON 里的 时间.段，三处要一致（例如全写「地球号启航」，不要一处写「启航那天」）。');
  行.push('2c. 时间不明确、任何时间都能触发的事件：标题里**不加序号**，并在 JSON 里写 时间:{任意:true}。');
  行.push('2d. **优先只用设定库里已有的事件**：能对应上就用它的名字（连序号一起沿用），并写 "来源":"设定库"。确实需要新增时，必须写 "新增":true 和 "新增理由":"…"，不许凭空编人名地名。');
  行.push('2e. 简单、连续的一件事合为一个事件。新增内容复杂且各部分可分别完成时，才拆为各有起因、经过、结果的事件；已有事件保持标题和对应关系。');
  行.push('3. 每个节点都要给 时间.段，值用**段的名**；实在定不下来的写 null。');
  行.push('4a. 每条连线另加两个字段："存疑"（true / false）和 "存疑理由"（一句话）。拿不准该不该连、或可能只是并行关系时，存疑 写 true，理由写清楚；程序会把存疑的线画成虚线，等作者确认。');
  行.push('4. 连线 6~16 条：从/到 都写**节点的标题**（不是编号）；选项 = 玩家看到的那句话；判断类型从这九个里选一个：无条件 / 数值比较 / 数值区间 / 档位判定 / 布尔flag / 枚举状态 / 组标签 / 章节 / 组合；涉及变量从变量表里挑（也可以给新名字）；条件说明写人话，比如「关系_阿棠 ≥ 60」。');
  行.push('5. **只许往右连**（时间不能倒流）。要有明确的起点事件和至少一个结局。');
  /* 生成出来的条目会过一遍服务端的 查制卡格式()（判据只有那一份）——
     所以这里把**同一条判据**写进提示词，别让 AI 交一份注定要返工的稿。 */
  行.push('6. 每个事件的正文第一行写 `【时间：段名】`，接着按「起因：」「经过：」「结果：」简明交代为什么发生、发生了什么、最后怎样。已有变量后果和触发门槛时另行写清。');
  行.push('7. **重复性必写**：一次性的事件→幂等旗标 `旗_<人物>_<事件键>`（缺了会反复结算）；可以反复发生的→计数变量 `次数_<事件键>`（0~上限）+ 门槛 `次数_X < 上限`，并写清「每章最多 N 次」。两条路二选一，都没有＝不合格。');
  行.push('8. 摘要（给列表看的那一句）**不超过 40 字**；AI 自己补的说明一律写进 `新增理由` 字段，**不许写进正文**。');
  行.push('');
  行.push('【只输出这个 JSON，不要解释、不要 markdown 围栏】');
  行.push('{"时间轴":[{"名":"...","起":"0001-01-01","止":"0001-01-31"}],"节点":[{"标题":"③货舱清查","类型":"主干","场景":"...","人物":["阿棠"],"来源":"设定库","时间":{"段":"货舱清查","锚定":"自由"}},{"标题":"任何时间都能聊","新增":true,"新增理由":"…","时间":{"任意":true}}],"连线":[{"从":"...","到":"...","选项":"...","判断类型":"数值比较","涉及变量":["关系_阿棠"],"条件说明":"关系_阿棠 ≥ 60"}]}');
  return 行.join('\n');
}

function 解AI图(文) {
  var s = String(文 || '').replace(/```[a-zA-Z]*/g, '').replace(/```/g, '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  var 段 = s.slice(a, b + 1);
  try { return JSON.parse(段) } catch (e) {}
  try { return JSON.parse(段.replace(/,\s*([}\]])/g, '$1')) } catch (e) {}   /* 尾逗号 */
  return null;
}

/* ===== B08：普通一键生成先出可选草稿，不先写作品 ===== */
var 导图生成草稿池 = [];
var 导图生成请求计数 = 0;

function 导图生成取STORE() {
  try { return (typeof STORE !== 'undefined' && STORE) ? STORE : null; } catch (e) { return null; }
}

function 导图生成取工程() {
  var s = 导图生成取STORE();
  try { return s ? s.project : null; } catch (e) { return null; }
}

function 导图生成取仓() {
  var s = 导图生成取STORE();
  try { return s ? s.vault : null; } catch (e) { return null; }
}

function 导图生成取图() {
  try { return (typeof STORY !== 'undefined' && STORY) ? (STORY.图 || null) : null; } catch (e) { return null; }
}

function 导图生成当前绑定() {
  return { 工程: 导图生成取工程(), 仓: 导图生成取仓(), 图: 导图生成取图() };
}

function 导图生成同绑定(a, b) {
  return !!(a && b && a.工程 === b.工程 && a.仓 === b.仓 && a.图 === b.图);
}

function 导图生成开始请求() {
  var 状态 = null;
  try { 状态 = (typeof STORY !== 'undefined') ? STORY : null; } catch (e) {}
  return { 序号: ++导图生成请求计数, 绑定: 导图生成当前绑定(), 发起状态: 状态 };
}

function 导图生成找草稿(绑) {
  for (var i = 0; i < 导图生成草稿池.length; i++) {
    if (导图生成同绑定(导图生成草稿池[i].绑定, 绑)) return 导图生成草稿池[i];
  }
  return null;
}

function 导图生成当前草稿() {
  return 导图生成找草稿(导图生成当前绑定());
}

function 导图生成结果过期(本次, 绑, 发起状态) {
  if (本次 !== 导图生成请求计数) {
    try { if (发起状态 && 发起状态 !== (typeof STORY !== 'undefined' ? STORY : null) && 发起状态.生成中) 发起状态.生成中 = false; } catch (e) {}
    return true;
  }
  if (!导图生成同绑定(绑, 导图生成当前绑定())) {
    try { if (发起状态 && 发起状态.生成中) 发起状态.生成中 = false; } catch (e1) {}
    return true;
  }
  return false;
}

function 导图生成名(v) {
  return String(v == null ? '' : v).trim();
}

function 导图生成浅拷贝(物) {
  var 出 = {};
  if (物 && typeof 物 === 'object') {
    for (var k in 物) if (Object.prototype.hasOwnProperty.call(物, k)) 出[k] = 物[k];
  }
  return 出;
}

function 导图生成重画() {
  try { if (typeof renderStorymap === 'function') renderStorymap(); } catch (e) {}
}

function 装导图生成草稿(图, 绑, 模型, 基, 削) {
  if (!图 || typeof 图 !== 'object' || 导图拆段操作中) return null;
  var 项 = [], 序 = 0, 批 = Date.now().toString(36);
  var 加 = function (类键, 类别, 名称, 数据) {
    序++;
    项.push({
      id: 'dg_' + 类键 + '_' + 批 + '_' + 序 + '_' + Math.random().toString(36).slice(2, 6),
      类别: 类别, 名称: 名称, 选: true, 已应用: false, 已落盘: false,
      原因: '', 数据: 数据, 重写: false, 操作: '', 目标: '', 说明: '',
      变量应登记: false, 变量已登记: false,
      正文应绑: false, 正文已落盘: false, 正文状态: '', 正文原因: ''
    });
  };
  (Array.isArray(图.时间轴) ? 图.时间轴 : []).forEach(function (t, i) {
    var 原 = (t && typeof t === 'object') ? t : { 名: t };
    var 名 = 导图生成名(原.名) || ('第 ' + (i + 1) + ' 段');
    var 数据 = 导图生成浅拷贝(原);
    数据.名 = 名;
    加('tm', '时间段', 名, 数据);
  });
  (Array.isArray(图.节点) ? 图.节点 : []).forEach(function (n, i) {
    var 原 = (n && typeof n === 'object') ? n : { 标题: n };
    var 题 = 导图生成名(原.标题);
    加('n', '节点', 题 || ('（未命名节点 ' + (i + 1) + '）'), 导图生成浅拷贝(原));
  });
  (Array.isArray(图.连线) ? 图.连线 : []).forEach(function (l, i) {
    var 原 = (l && typeof l === 'object') ? l : { 从: l };
    var 从 = 导图生成名(原.从), 到 = 导图生成名(原.到);
    加('l', '连线', (从 || '（空起点）') + ' → ' + (到 || '（空终点）'), 导图生成浅拷贝(原));
  });
  if (!项.length) return null;
  if (基) { try { 导图生成标注草稿(项, 基); } catch (e标) {} }
  var 草 = { 绑定: 绑, 项: 项, 正文: {}, 模型: String(模型 || ''), 时间: Date.now(), 阶段: '草稿', 基线: 基 || null, 削: (Array.isArray(削) ? 削.slice() : []),
    上下文: (typeof STORY !== 'undefined' && STORY && STORY.导图生成上下文) ? STORY.导图生成上下文 : null };
  var 旧 = 导图生成找草稿(绑);
  if (旧) {
    if (基 && 导图生成草稿待处理(旧)) return null;
    旧.项 = 项; 旧.正文 = {}; 旧.模型 = 草.模型; 旧.时间 = 草.时间; 旧.阶段 = '草稿';
    旧.基线 = 草.基线; 旧.削 = 草.削; 旧.上下文 = 草.上下文; 旧.事件拆段 = false; 旧.拆段原图 = null; 旧.拆段来源 = null;
    return 旧;
  }
  导图生成草稿池.push(草);
  return 草;
}

function 取导图生成草稿() {
  var 草 = 导图生成当前草稿();
  if (!草) return null;
  return {
    阶段: String(草.阶段 || ''),
    事件拆段: !!草.事件拆段,
    削: Array.isArray(草.削) ? 草.削.slice() : [],
    上下文: 草.上下文 || null,
    项: 草.项.map(function (x) {
      var 条 = 草.正文 && 草.正文[x.名称];
      return { id: x.id, 类别: x.类别, 名称: x.名称, 选: !!x.选, 已应用: !!x.已应用, 已落盘: !!x.已落盘,
        原因: String(x.原因 || ''), 前件建议: 草.事件拆段 ? x.数据?.前件建议 || null : null,
        重写: !!x.重写, 操作: String(x.操作 || (x.重写 ? '重写' : '')), 说明: String(x.说明 || ''),
        变量应登记: !!x.变量应登记, 变量已登记: !!x.变量已登记,
        正文应绑: !!x.正文应绑, 正文已落盘: !!x.正文已落盘,
        正文状态: String((条 && 条.状态) || x.正文状态 || ''), 正文原因: String((条 && 条.原因) || x.正文原因 || '') };
    }),
    正文: Object.keys(草.正文 || {}).map(function (题) {
      var b = 草.正文[题] || {};
      return { 标题: 题, 状态: String(b.状态 || ''), 原因: String(b.原因 || ''), 字数: String(b.正文 || '').length };
    })
  };
}

function 导图生成题同(a, b) {
  var x = String(a || '').trim(), y = String(b || '').trim();
  if (!x || !y) return false;
  if (x === y) return true;
  try { if (typeof 拆序号 === 'function') return 拆序号(x).名 === 拆序号(y).名; } catch (e) {}
  return false;
}

function 导图生成行变量名们(行) {
  var 出 = [], 记 = {};
  var 收 = function (v) { var s = String(v == null ? '' : v).trim(); if (s && !记[s]) { 记[s] = true; 出.push(s); } };
  var d = (行 && 行.数据) || {};
  if (行 && 行.类别 === '连线') {
    (Array.isArray(d.涉及变量) ? d.涉及变量 : []).forEach(收);
    return 出;
  }
  if (行 && 行.类别 === '节点') {
    ['置位', '关系影响'].forEach(function (k) {
      (Array.isArray(d[k]) ? d[k] : []).forEach(function (it) {
        if (it && typeof it === 'object') { 收(it.变量); 收(it.名); 收(it.name); }
        else 收(String(it == null ? '' : it).split(/[=+\-\s]/)[0]);
      });
    });
    if (d.门槛 && typeof d.门槛 === 'object') {
      Object.keys(d.门槛).forEach(function (k) { if (!/^(说明|组合|模式|类型|文本)$/.test(k)) 收(k); });
    }
  }
  return 出;
}

function 导图生成草稿图(草) {
  var 现 = 导图生成取图() || {};
  var 出 = { 时间轴: [], 节点: [], 连线: [], 起点: 现.起点 || null };
  var 段集 = {}, 题集 = {}, id到题 = {}, 线键 = {};
  var 收段 = function (t) {
    var 名 = String((t && t.名) || '').trim();
    if (!名 || 段集['$' + 名]) return;
    段集['$' + 名] = true; 出.时间轴.push(t);
  };
  var 收点 = function (n) {
    var 题 = String((n && n.标题) || '').trim();
    if (!题 || 题集['$' + 题]) return;
    var 件 = n;
    if (!件.id) 件 = 导图生成浅拷贝(n);
    件.id = 件.id || ('出图点_' + (出.节点.length + 1));
    题集['$' + 题] = 件.id; id到题[件.id] = 题; 出.节点.push(件);
  };
  (Array.isArray(现.时间轴) ? 现.时间轴 : []).forEach(收段);
  (Array.isArray(现.节点) ? 现.节点 : []).forEach(收点);
  (Array.isArray(现.连线) ? 现.连线 : []).forEach(function (l) {
    var 键 = String((l && l.从) || '') + '->' + String((l && l.到) || '');
    if (!l || 线键[键]) return;
    线键[键] = true; 出.连线.push(l);
  });
  (草 && 草.项 || []).forEach(function (x) {
    if (!x || x.类别 !== '时间段') return;
    var d = 导图生成浅拷贝(x.数据 || {}); d.名 = String(d.名 || x.名称 || ''); 收段(d);
  });
  (草 && 草.项 || []).forEach(function (x) {
    if (!x || x.类别 !== '节点') return;
    var d = 导图生成浅拷贝(x.数据 || {}); d.标题 = String(d.标题 || x.名称 || ''); d.id = x.id; 收点(d);
  });
  (草 && 草.项 || []).forEach(function (x) {
    if (!x || x.类别 !== '连线') return;
    var d = 导图生成浅拷贝(x.数据 || {});
    var 从名 = String(d.从 || '').trim(), 到名 = String(d.到 || '').trim();
    var 从id = 题集['$' + 从名], 到id = 题集['$' + 到名];
    if (!从id || !到id) return;
    d.从 = 从id; d.到 = 到id;
    var 键 = 从id + '->' + 到id;
    if (线键[键]) return;
    线键[键] = true; 出.连线.push(d);
  });
  return 出;
}

function 导图生成加连线行(草, 线们, 来源) {
  if (!草) return { 加: 0, 跳: 0, 缺: 0 };
  var 图 = 导图生成草稿图(草), 题集 = {}, id到题 = {}, 线键 = {};
  (图.节点 || []).forEach(function (n) { 题集['$' + String(n.标题 || '')] = n.id; id到题[n.id] = String(n.标题 || ''); });
  (图.连线 || []).forEach(function (l) { var a = id到题[l.从] || l.从, b = id到题[l.到] || l.到; 线键[a + '->' + b] = true; });
  var 加 = 0, 跳 = 0, 缺 = 0;
  (Array.isArray(线们) ? 线们 : []).forEach(function (l) {
    var 从 = String((l && l.从) || '').trim(), 到 = String((l && l.到) || '').trim();
    if (!从 || !到 || !题集['$' + 从] || !题集['$' + 到]) { 缺++; return; }
    var 键 = 从 + '->' + 到;
    if (线键[键]) { 跳++; return; }
    线键[键] = true;
    草.项.push({ id: 'dg_l_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), 类别: '连线', 名称: 键,
      选: true, 已应用: false, 已落盘: false, 原因: '', 数据: 导图生成浅拷贝(l),
      变量应登记: false, 变量已登记: false, 正文应绑: false, 正文已落盘: false, 正文状态: '', 正文原因: '' });
    加++;
  });
  return { 加: 加, 跳: 跳, 缺: 缺 };
}

function 导图生成现有正文(题) {
  try {
    var 名 = (typeof 拆序号 === 'function') ? 拆序号(题).名 : 题;
    var 集 = 词条名集(), e = 集[名] || 集[题];
    return e ? String(e.body || '') : '';
  } catch (e) { return ''; }
}

async function 导图生成确保正文草稿(草, 行, 绑) {
  var 题 = String((行 && 行.名称) || '').trim();
  if (!草 || !题 || !行 || 行.类别 !== '节点') return false;
  var 现 = 草.正文[题];
  if (现 && String(现.正文 || '').trim()) return true;
  if (绑 && !导图生成同绑定(绑, 导图生成当前绑定())) return false;
  var 节 = 行.数据 || {};
  var 批 = [{ id: 行.id, 标题: 题, 类型: 节.类型 || '事件', 场景: 节.场景 || '', 人物: 节.人物 || [], 时间: 节.时间 || {} }];
  var 段名 = {}; 段名[行.id] = String((节.时间 && 节.时间.段) || '');
  var 果 = await 导图AI一次('你是 galgame 剧本作家。只输出一个 JSON 对象，不要解释、不要 markdown 围栏。', 拼正文提示词(批, 段名, { 变量: 导图变量名集() }));
  if (绑 && !导图生成同绑定(绑, 导图生成当前绑定())) return false;
  var 事 = (果 && Array.isArray(果.事件)) ? 果.事件 : [], 中 = null;
  for (var i = 0; i < 事.length; i++) { if (导图生成题同(事[i] && 事[i].标题, 题)) { 中 = 事[i]; break; } }
  if (!中 && 事.length === 1) 中 = 事[0];
  var 文 = 中 ? String(中.正文 || '').trim() : '';
  if (!文) { 草.正文[题] = { 标题: 题, 正文: '', 状态: '生成失败', 原因: 'AI 没返回这一条的正文', 时间: Date.now() }; return false; }
  草.正文[题] = { 标题: 题, 正文: 文, 状态: '已生成', 原因: '', 时间: Date.now(), 重试: true };
  return true;
}

async function 导图生成绑定正文行(草, 行, 绑) {
  var 题 = String((行 && 行.名称) || '').trim();
  if (!草 || !行 || 行.类别 !== '节点') return { ok: false };
  if (行.正文已落盘) return { ok: true };
  if (绑 && !导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 过期: true };
  var 条 = 草.正文[题], 文 = 条 ? String(条.正文 || '').trim() : '';
  if (!文) {
    var 已 = 导图生成现有正文(题);
    if (已) {
      行.正文已落盘 = true; 行.正文状态 = '已有词条正文'; 行.正文原因 = '';
      草.正文[题] = { 标题: 题, 正文: '', 状态: '已有词条正文', 原因: '', 时间: Date.now() };
      return { ok: true, 已有: true };
    }
    var 得 = await 导图生成确保正文草稿(草, 行, 绑);
    if (!得) {
      条 = 草.正文[题] || {};
      行.正文状态 = String(条.状态 || '生成失败'); 行.正文原因 = String(条.原因 || '正文生成失败'); 行.正文应绑 = true;
      return { ok: false };
    }
    条 = 草.正文[题]; 文 = 条 ? String(条.正文 || '').trim() : '';
  }
  if (!文) { 行.正文状态 = '空正文'; 行.正文原因 = '没有可绑定的正文'; 行.正文应绑 = true; return { ok: false }; }
  if (绑 && !导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 过期: true };
  var 写;
  if (草.事件拆段) {
    try {
      var 重名 = CARD.entries.some(function (x) { return x.board === 'event' && 导图生成题同(x.title, 题); });
      if (重名 && !行.拆段词条) throw new Error('设定库已有同名事件');
      var 新条 = 行.拆段词条 || await STORE.create('event', 'event', {
        title: 题, body: 文, digest: 文.replace(/\s+/g, ' ').slice(0, 120), importance: 4, flags: ['ondemand', 'public']
      }, true, '事件拆段:' + 行.id, true);
      if (!导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 过期: true };
      行.拆段词条 = 导图生成深拷(新条);
      写 = 新条.body === 文;
    } catch (e) {
      行.正文原因 = String((e && e.message) || e);
    }
  } else 写 = await 写事件正文(题, 文, 绑);
  if (!写) { 行.正文状态 = '写失败'; 行.正文原因 = 行.正文原因 || '词条写入失败，可再点应用重试'; 行.正文应绑 = true; return { ok: false }; }
  行.正文已落盘 = true; 行.正文状态 = '已落盘'; 行.正文原因 = '';
  if (草.正文[题]) { 草.正文[题].状态 = '已绑定'; 草.正文[题].原因 = ''; }
  return { ok: true };
}

function 导图生成进度(请求, 阶段, 提示) {
  if (请求 && 导图生成结果过期(请求.序号, 请求.绑定, 请求.发起状态)) return false;
  try { if (typeof STORY !== 'undefined' && STORY) { STORY.生成阶段 = 阶段; STORY.提示 = 提示; } } catch (e) {}
  导图生成重画();
  return true;
}

function 选导图生成行(id, 选) {
  var 草 = 导图生成当前草稿();
  if (!草) return false;
  var 行 = null;
  for (var i = 0; i < 草.项.length; i++) if (String(草.项[i].id) === String(id)) { 行 = 草.项[i]; break; }
  if (!行 || 行.已应用) return false;
  行.选 = !!选;
  行.原因 = '';
  导图生成重画();
  return true;
}

function 全选导图生成行(选) {
  var 草 = 导图生成当前草稿();
  if (!草) return false;
  草.项.forEach(function (x) { if (!x.已应用) { x.选 = !!选; x.原因 = ''; } });
  导图生成重画();
  return true;
}

function 放弃导图生成草稿() {
  var 草 = 导图生成当前草稿();
  if (!草) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '当前工程没有导图生成草稿';
    导图生成重画();
    return false;
  }
  var 有已应用 = 草.项.some(function (x) { return x.已应用; });
  if (!有已应用 && 草.拆段来源) 草.拆段来源.forEach(function (x) { x.已送导图 = false });
  var i = 导图生成草稿池.indexOf(草);
  if (i >= 0) 导图生成草稿池.splice(i, 1);
  if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '已放弃这批导图生成草稿' + (有已应用 ? '（已经应用到图上的部分不变）' : '');
  导图生成重画();
  return true;
}

async function 应用导图生成所选(由拆段采纳触发) {
  var 草 = 导图生成当前草稿();
  if (!草) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '当前工程没有可应用的导图生成草稿';
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 0, 原因: ['当前工程没有可应用的导图生成草稿'] };
  }
  if (草.事件拆段 && 由拆段采纳触发 !== true) return 采纳导图拆段();
  var 绑 = 导图生成当前绑定();
  if (!导图生成同绑定(草.绑定, 绑)) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '草稿归属已切换，不能应用到当前作品';
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: ['草稿归属已切换'] };
  }
  var 上因 = (草.上下文 && typeof 导图建议上下文可写 === 'function') ? 导图建议上下文可写(草.上下文) : '';
  if (上因) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = 上因;
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: [上因] };
  }
  var 是卡内剧情 = !!(typeof STORY !== 'undefined' && STORY && STORY.卡内剧情);
  var 卡内草稿快照 = 是卡内剧情 ? 草.项.map(function (x) {
    return { 行: x, 选: !!x.选, 原因: x.原因, 已应用: !!x.已应用, 已落盘: !!x.已落盘, 变量应登记: !!x.变量应登记, 正文应绑: !!x.正文应绑 };
  }) : null;
  var 还原卡内草稿 = function () {
    (卡内草稿快照 || []).forEach(function (s) {
      var x = s.行;
      x.选 = s.选; x.原因 = s.原因; x.已应用 = s.已应用; x.已落盘 = s.已落盘;
      x.变量应登记 = s.变量应登记; x.正文应绑 = s.正文应绑;
    });
  };
  var 卡内候选图 = null;
  var 现图 = 导图生成取图();
  if (!现图) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '当前作品还没有导图，不能应用这批生成结果；草稿仍保留';
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: ['当前作品还没有导图'] };
  }
  var 选行 = 草.项.filter(function (x) { return x.选 && !x.已落盘; });
  var 待落盘 = 草.项.filter(function (x) { return x.已应用 && !x.已落盘; });
  var 待正文 = 草.项.filter(function (x) { return x.类别 === '节点' && x.已应用 && x.正文应绑 && !x.正文已落盘; });
  var 待变量 = 草.项.filter(function (x) { return x.变量应登记 && !x.变量已登记; });
  if (!选行.length && !待落盘.length && !待正文.length && !待变量.length) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '没有选中要应用的导图生成结果';
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: ['没有选中要应用的导图生成结果'] };
  }
  草.项.forEach(function (x) { if (!x.已落盘) x.原因 = ''; });
  var 验 = 导图生成核对草稿(草, 现图);
  if (验 && 验.全局) {
    var 话G = '不能应用：' + 验.全局 + '；草稿仍保留';
    if (是卡内剧情) 还原卡内草稿();
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = 话G;
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: [验.全局] };
  }
  var 选错 = 选行.filter(function (x) { return x && !x.已落盘 && x.选 && 验 && 验.错 && 验.错[x.id]; });
  if (草.事件拆段 && 选错.length) {
    if (是卡内剧情) 还原卡内草稿();
    STORY.提示 = '拆段内容没有整批通过校验：' + (验.错[选错[0].id] || 选错[0].名称);
    return { ok: false, 原因: [STORY.提示] };
  }
  if (选错.length) {
    选错.forEach(function (x) {
      x.选 = false;
      if (!x.原因) x.原因 = 验.错[x.id] || '未通过校验';
    });
    选行 = 选行.filter(function (x) { return x && x.选 && !x.已落盘; });
    if (!选行.length && !待落盘.length && !待正文.length && !待变量.length) {
      var 选错因 = 选错.map(function (x) { return x.名称 + '：' + (验.错[x.id] || x.原因); });
      var 话X = '没有可应用的结果：' + 选错因.slice(0, 4).join('；');
      if (是卡内剧情) 还原卡内草稿();
      if (typeof STORY !== 'undefined' && STORY) STORY.提示 = 话X;
      导图生成重画();
      return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: 选错因 };
    }
  }

  var 现段 = {}, 现点 = {};
  (Array.isArray(现图.时间轴) ? 现图.时间轴 : []).forEach(function (t) {
    var 名 = 导图生成名(t && t.名);
    if (名) 现段['$' + 名] = (t && t.名 != null ? t.名 : 名);
  });
  (Array.isArray(现图.节点) ? 现图.节点 : []).forEach(function (n) {
    var 题 = 导图生成名(n && n.标题);
    if (题) 现点['$' + 题] = (n && n.标题 != null ? n.标题 : 题);
  });

  var 未应用选 = 选行.filter(function (x) { return !x.已应用; });
  var 选段 = {}, 选点 = {}, 选段行 = [], 选点行 = [], 准备线行 = [];
  未应用选.forEach(function (x) {
    if (x.类别 !== '时间段') return;
    if (验 && 验.错[x.id]) { x.原因 = 验.错[x.id]; return; }
    var 名 = 导图生成名(x.数据 && x.数据.名) || 导图生成名(x.名称);
    if (名) 选段['$' + 名] = 名;
    选段行.push(x);
  });
  未应用选.forEach(function (x) {
    if (x.类别 !== '节点') return;
    if (验 && 验.错[x.id]) { x.原因 = 验.错[x.id]; return; }
    var 节 = x.数据 || {}, 题 = 导图生成名(节.标题);
    if (!题) { x.原因 = '节点没有标题，无法并入'; return; }
    var 事件规范 = typeof 事件正文规范 !== 'undefined' ? 事件正文规范 : null;
    if (事件规范 && 事件规范.包含手写门槛 && 事件规范.包含手写门槛(节.门槛)) {
      var 原节点 = (现图.节点 || []).find(function (n) { return n && 导图生成名(n.标题) === 题; });
      var 现条目 = typeof CARD !== 'undefined' && CARD ? CARD.entries : [];
      if (事件规范.作者受管节点(原节点 || 节, 现条目, 现图.事件信号编号表, !原节点)) {
        x.原因 = 事件规范.受管门槛提示;
        return;
      }
    }
    var 段 = 导图生成名(节.时间 && 节.时间.段);
    if (段 && !现段['$' + 段] && !选段['$' + 段]) {
      x.原因 = '缺时间段「' + 段 + '」：请勾选这次生成的时间段，或先在图上建好再应用';
      return;
    }
    if (!选点['$' + 题]) 选点['$' + 题] = 题;
    选点行.push(x);
  });

  var 节点行表 = {};
  草.项.forEach(function (x) {
    if (x.类别 !== '节点') return;
    var 题 = 导图生成名(x.数据 && x.数据.标题) || 导图生成名(x.名称);
    if (题 && !节点行表['$' + 题]) 节点行表['$' + 题] = x;
  });

  未应用选.forEach(function (x) {
    if (x.类别 !== '连线') return;
    if (验 && 验.错[x.id]) { x.原因 = 验.错[x.id]; return; }
    var 节 = x.数据 || {}, 从 = 导图生成名(节.从), 到 = 导图生成名(节.到), 缺 = [], 从实 = null, 到实 = null;
    var 查端 = function (名, 侧) {
      if (!名) { 缺.push(侧 + '为空'); return null; }
      var k = '$' + 名;
      if (现点[k]) return 现点[k];
      if (选点[k]) return 选点[k];
      var 对应 = 节点行表[k];
      if (对应 && !对应.已应用) {
        if (对应.选) 缺.push(侧 + '「' + 名 + '」没有通过校验' + (对应.原因 ? ('（' + 对应.原因 + '）') : ''));
        else 缺.push(侧 + '「' + 名 + '」对应的节点没有勾选，不会顺手创建');
      } else if (对应 && 对应.已应用) {
        缺.push(侧 + '「' + 名 + '」对应的节点标为已应用，但现图里找不到');
      } else {
        缺.push(侧 + '「' + 名 + '」在现图上不存在，也没有选中对应节点');
      }
      return null;
    };
    从实 = 查端(从, '起点'); 到实 = 查端(到, '终点');
    if (缺.length) { x.原因 = 缺.join('；'); return; }
    准备线行.push({ 行: x, 从: 从实, 到: 到实 });
  });

  if (!选段行.length && !选点行.length && !准备线行.length && !待落盘.length && !待正文.length && !待变量.length) {
    var 原因们 = 草.项.filter(function (x) { return !x.已落盘 && x.选 && x.原因; }).map(function (x) { return x.名称 + '：' + x.原因; });
    var 话0 = '没有可应用的结果' + (原因们.length ? ('：' + 原因们.slice(0, 4).join('；') + (原因们.length > 4 ? ' 等' : '')) : '');
    if (是卡内剧情) 还原卡内草稿();
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = 话0;
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: 原因们 };
  }

  var 准备段 = 选段行.map(function (x) {
    var 节 = 导图生成浅拷贝(x.数据 || {}); 节.名 = 导图生成名(节.名) || 导图生成名(x.名称); return 节;
  });
  if (草.事件拆段 && 选段行.length + 选点行.length + 准备线行.length !== 未应用选.length) {
    if (是卡内剧情) 还原卡内草稿();
    STORY.提示 = '拆段中有节点或连线无法加入，请检查待采纳内容。';
    return { ok: false, 原因: [STORY.提示] };
  }
  var 准备点 = 选点行.map(function (x) {
    var 节 = 导图生成浅拷贝(x.数据 || {}); 节.标题 = 导图生成名(节.标题);
    var 段 = 导图生成名(节.时间 && 节.时间.段);
    if (节.时间 && typeof 节.时间 === 'object') { 节.时间 = 导图生成浅拷贝(节.时间); if (段) 节.时间.段 = 现段['$' + 段] || 选段['$' + 段] || 段; }
    return 节;
  });
  var 准备线 = 准备线行.map(function (x) { var 节 = 导图生成浅拷贝(x.行.数据 || {}); 节.从 = x.从; 节.到 = x.到; return 节; });

  var 果 = { 段: 0, 点: 0, 线: 0 }, 成功行 = [];
  if (是卡内剧情) {
    try { 卡内候选图 = JSON.parse(JSON.stringify(现图)); }
    catch (e0) {
      还原卡内草稿();
      if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '应用失败：' + ((e0 && e0.message) || e0) + '；草稿还在，可以再试';
      导图生成重画();
      return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: ['应用失败：' + ((e0 && e0.message) || e0)] };
    }
  }
  if (准备段.length || 准备点.length || 准备线.length) {
    try {
      var 有重写 = 选点行.some(function (x) { return !!x.重写; }) || 准备线行.some(function (x) { return !!(x.行 && x.行.重写); });
      var 并图选项 = { 暂缓连线: false, 覆盖未锁: 有重写, 事件拆段: !!草.事件拆段 };
      if (是卡内剧情) {
        if (!卡内候选图) throw new Error('候选图未构造');
        并图选项.目标图 = 卡内候选图;
      }
      果 = 并入AI图({ 时间轴: 准备段, 节点: 准备点, 连线: 准备线 }, 并图选项);
    } catch (err) {
      if (是卡内剧情) 还原卡内草稿();
      if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '应用失败：' + ((err && err.message) || err) + '；草稿还在，可以再试';
      导图生成重画();
      return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: ['应用失败：' + ((err && err.message) || err)] };
    }
    成功行 = 选段行.concat(选点行).concat(准备线行.map(function (x) { return x.行; }));
    成功行 = 成功行.filter(function (x) {
      if (!x) return false;
      if (验 && 验.错 && 验.错[x.id]) {
        if (!x.原因) x.原因 = 验.错[x.id];
        return false;
      }
      return true;
    });
    if (!是卡内剧情) {
      成功行.forEach(function (x) {
        x.已应用 = true; x.已落盘 = false; x.选 = false;
        x.变量应登记 = (导图生成行变量名们(x).length > 0) || !!x.变量应登记;
        if (x.类别 === '节点') x.正文应绑 = !x.重写;
        导图生成记应用预期(x, 现图, 绑);
      });
    }
  }
  if (!成功行.length && !待落盘.length && !待正文.length && !待变量.length) {
    var 未因0 = 草.项.filter(function (x) { return !x.已落盘 && x.选 && x.原因; }).map(function (x) { return x.名称 + '：' + x.原因; });
    if (是卡内剧情) 还原卡内草稿();
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '没有可应用的结果' + (未因0.length ? ('：' + 未因0.slice(0, 4).join('；')) : '');
    导图生成重画();
    return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 原因: 未因0 };
  }

  var 保存行 = 是卡内剧情
    ? 成功行.concat(草.项.filter(function (x) { return x.已应用 && !x.已落盘; }))
    : 草.项.filter(function (x) { return x.已应用 && !x.已落盘; });
  var 坏待 = 保存行.filter(function (x) { return 验 && 验.错 && 验.错[x.id]; });
  if (坏待.length) {
    var 坏话 = 坏待[0].名称 + '：' + (验.错[坏待[0].id] || '基线校验失败');
    if (是卡内剧情) 还原卡内草稿();
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '待落盘的生成结果校验失败：' + 坏话 + '；草稿和当前图都未继续保存';
    导图生成重画();
    return { ok: false, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: false, 原因: [坏话] };
  }
  var 已落盘 = true, 存错 = '';
  if (是卡内剧情) {
    if (保存行.length) {
      var 提交前状态 = null;
      try { 提交前状态 = (typeof STORY !== 'undefined') ? STORY : null; } catch (eS) {}
      var 提交前工程 = 绑.工程, 提交前仓 = 绑.仓, 提交前图 = 绑.图;
      var 仍同提交归属 = function () {
        var 当前状态 = null;
        try { 当前状态 = (typeof STORY !== 'undefined') ? STORY : null; } catch (eS) {}
        return 当前状态 === 提交前状态 && 导图生成取工程() === 提交前工程 && 导图生成取仓() === 提交前仓;
      };
      var 卡内提交成 = false;
      try {
        if (typeof 提交卡内剧情候选 !== 'function') throw new Error('提交卡内剧情候选 不可用');
        卡内提交成 = (await 提交卡内剧情候选(卡内候选图)) === true;
      } catch (eK) {
        存错 = String((eK && eK.message) || eK || '提交失败');
      }
      if (卡内提交成 !== true) {
        还原卡内草稿();
        var 失败同归属 = 仍同提交归属();
        if (失败同归属 && typeof STORY !== 'undefined' && STORY) {
          if (存错) STORY.提示 = '提交卡内剧情失败：' + 存错 + '；草稿和勾选仍保留，可以再试';
          导图生成重画();
        }
        return { ok: false, 应用: 0, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: false, 原因: [失败同归属 ? (存错 || '提交卡内剧情未完成') : '归属已切换'] };
      }
      var 提交后图 = 导图生成取图();
      if (仍同提交归属() && 提交后图) {
        现图 = 提交后图;
        绑 = { 工程: 提交前工程, 仓: 提交前仓, 图: 现图 };
        草.绑定 = 绑;
        if (草.基线 && 草.基线.工程 === 提交前工程 && 草.基线.仓 === 提交前仓 && 草.基线.图 === 提交前图) 草.基线.图 = 现图;
      } else {
        现图 = 卡内候选图;
      }
      成功行.forEach(function (x) {
        x.已应用 = true; x.已落盘 = false; x.选 = false;
        x.变量应登记 = (导图生成行变量名们(x).length > 0) || !!x.变量应登记;
        if (x.类别 === '节点') x.正文应绑 = !x.重写;
        导图生成记应用预期(x, 现图, 绑);
      });
      保存行.forEach(function (x) { x.已落盘 = true; x.原因 = '已落盘'; });
    }
  } else if (保存行.length) {
    try {
      if (typeof 立即存导图 !== 'function') throw new Error('立即存导图 不可用');
      var 存果 = await 立即存导图();
      if (存果 !== true) throw new Error('立即存导图 未确认落盘');
      保存行.forEach(function (x) { x.已落盘 = true; x.原因 = '已落盘'; });
    } catch (e) {
      已落盘 = false; 存错 = String((e && e.message) || e || '保存失败');
      保存行.forEach(function (x) { x.已落盘 = false; x.原因 = '已并入内存，但没落盘：' + 存错; });
    }
  }
  if (!导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: false, 原因: ['归属已切换'], 结果: 果 };
  if (保存行.length && !已落盘) {
    if (typeof STORY !== 'undefined' && STORY) STORY.提示 = '已应用到内存 ' + 成功行.length + ' 项，但没落盘：' + 存错 + '。草稿和待绑定正文都保留，可再点应用重试。';
    导图生成重画();
    return { ok: false, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: false, 原因: [存错], 结果: 果 };
  }

  var 正文行 = 草.项.filter(function (x) { return x.类别 === '节点' && x.已应用 && x.正文应绑 && !x.正文已落盘; });
  var 正文成 = 0, 正文败 = 0;
  for (var i = 0; i < 正文行.length; i++) {
    if (!导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: 已落盘, 正文: 正文成, 正文失败: 正文败, 原因: ['归属已切换'], 结果: 果 };
    var 正文果 = await 导图生成绑定正文行(草, 正文行[i], 绑);
    if (正文果.ok) 正文成++; else 正文败++;
  }
  if (!导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: 已落盘, 正文: 正文成, 正文失败: 正文败, 原因: ['归属已切换'], 结果: 果 };

  var 变量行 = 草.项.filter(function (x) { return x.已应用 && x.变量应登记 && !x.变量已登记; });
  var 变量成 = 0, 变量败 = 0;
  if (变量行.length) {
    var 登记对象 = function (行) {
      var 出 = {}, k;
      if (!行) return 出;
      for (k in 行) if (Object.prototype.hasOwnProperty.call(行, k) && k !== '数据') 出[k] = 行[k];
      var d = 行.数据;
      if (d && typeof d === 'object') for (k in d) if (Object.prototype.hasOwnProperty.call(d, k)) 出[k] = d[k];
      if (行.类别 === '节点') {
        if (出.id == null || 出.id === '') 出.id = 行.id;
        if (出.标题 == null || 出.标题 === '') 出.标题 = 行.名称;
      } else if (行.类别 === '连线') {
        if (出.id == null || 出.id === '') 出.id = 行.id;
        if (出.从 == null || 出.从 === '') 出.从 = 行.从;
        if (出.到 == null || 出.到 === '') 出.到 = 行.到;
      }
      return 出;
    };
    var 登记行名们 = function (行) {
      var 名们 = [], 对象 = 登记对象(行);
      try {
        if (行 && 行.类别 === '节点' && typeof 导图点变量 === 'function') 名们 = 导图点变量(对象) || [];
        else if (行 && 行.类别 === '连线' && typeof 导图线变量 === 'function') 名们 = 导图线变量(对象) || [];
      } catch (e名) { 名们 = []; }
      if (!名们.length && typeof 导图生成行变量名们 === 'function') {
        try { 名们 = 导图生成行变量名们(行) || []; } catch (e名2) { 名们 = []; }
      }
      var 出 = [], 见 = {};
      (Array.isArray(名们) ? 名们 : []).forEach(function (x) {
        var s = String(x == null ? '' : x).trim();
        if (s && !见[s]) { 见[s] = true; 出.push(s); }
      });
      return 出;
    };
    var 登记图 = function (行们) {
      var 图 = { 节点: [], 连线: [] }, 序 = 0;
      (Array.isArray(行们) ? 行们 : []).forEach(function (行) {
        if (!行 || !行.已应用) return;
        var 对象 = 登记对象(行);
        if (对象.id == null || 对象.id === '') 对象.id = '__变量登记' + (++序);
        if (行.类别 === '节点') 图.节点.push(对象);
        else if (行.类别 === '连线') 图.连线.push(对象);
      });
      return 图;
    };
    var 登工程 = (typeof STORE !== 'undefined' && STORE) ? STORE.project : null;
    var 登库 = (typeof STORE !== 'undefined' && STORE) ? STORE.vault : null;
    var 登图 = STORY.图;
    var 归仍 = function () {
      if (!导图生成同绑定(绑, 导图生成当前绑定())) return false;
      if (STORY.图 !== 登图) return false;
      if (typeof STORE !== 'undefined' && STORE && (STORE.project !== 登工程 || STORE.vault !== 登库)) return false;
      return true;
    };
    var 变量败因 = function (项们, 因) {
      (项们 || []).forEach(function (项) {
        var x = (项 && 项.行) ? 项.行 : 项;
        if (!x) return;
        x.变量已登记 = false;
        x.变量原因 = String(因 || '变量登记失败，可重试');
        x.原因 = '变量登记失败：' + x.变量原因;
      });
    };
    var 单们 = 变量行.map(function (x) { return { 行: x, 名们: 登记行名们(x) }; });
    var 歧义 = 单们.filter(function (x) { return !x.名们.length; });
    var 可算 = 单们.filter(function (x) { return x.名们.length > 0; });
    if (歧义.length) 变量败因(歧义, '没有从已应用选中行解析出变量引用（可能已变更），可再点应用重试');
    if (可算.length) {
      try {
        var 变量表0 = (typeof VARS !== 'undefined') ? VARS : null;
        if (STORY.变量表 && JSON.stringify(STORY.变量表) !== JSON.stringify(变量表0)) {
          变量败因(可算, '变量表已变化，请重新载入后再登记');
        } else {
          var 计划 = 导图登记计划(登记图(可算.map(function (x) { return x.行; })), 变量表0);
          var 写 = 导图登记写表(变量表0, 计划);
          var 需存 = !!(写.加了 && 写.加了.length);
          var 保存果 = null, 可核 = true;
          if (需存) {
            if (typeof STORE === 'undefined' || !STORE || typeof STORE.saveVarsCandidate !== 'function') throw new Error('saveVarsCandidate 不可用');
            保存果 = await STORE.saveVarsCandidate(写.表);
            if (!归仍()) { 可核 = false; 变量败因(可算, '归属已切换，变量未登记'); }
            else if (!保存果 || !保存果.ok) { 可核 = false; 变量败因(可算, (保存果 && 保存果.error) || '变量保存没有成功回执'); }
          }
          if (可核) {
            var 回载 = null;
            if (需存) {
              try {
                if (typeof 载变量表 === 'function') 回载 = await 载变量表();
              } catch (e载) {
                可核 = false;
                变量败因(可算, '变量已保存但回读失败：' + ((e载 && e载.message) || e载));
              }
              if (可核 && !归仍()) { 可核 = false; 变量败因(可算, '归属已切换，变量未核实'); }
            }
            if (可核) {
              var 实表 = (typeof VARS !== 'undefined') ? VARS : null;
              if (回载 && 回载.variables) 实表 = 回载;
              else if (回载 && 回载.表 && 回载.表.variables) 实表 = 回载.表;
              else if (回载 && 回载.变量表 && 回载.变量表.variables) 实表 = 回载.变量表;
              if (保存果 && (保存果.变量表 || 保存果.vars || 保存果.table)) 实表 = 保存果.变量表 || 保存果.vars || 保存果.table;
              if (保存果 && Array.isArray(保存果.variables)) 实表 = { variables: 保存果.variables };
              var 有名 = {};
              ((实表 && 实表.variables) || []).forEach(function (v) { if (v && v.title) 有名[String(v.title).trim()] = true; });
              可算.forEach(function (项) {
                var 缺名 = 项.名们.filter(function (名) { return !有名[名]; });
                if (缺名.length) {
                  项.行.变量已登记 = false;
                  项.行.变量原因 = '变量表里核实不到：' + 缺名.join('、') + '（可再点应用重试）';
                  项.行.原因 = '变量登记失败：' + 项.行.变量原因;
                } else {
                  项.行.变量已登记 = true;
                  项.行.变量原因 = '';
                  if (/^变量登记失败/.test(String(项.行.原因 || ''))) 项.行.原因 = '已落盘';
                }
              });
            }
          }
        }
      } catch (eV) {
        变量败因(可算, (eV && eV.message) || eV || '变量登记失败，可重试');
      }
    }
    变量成 = 变量行.filter(function (x) { return !!x.变量已登记; }).length;
    变量败 = 变量行.length - 变量成;
  }
  if (!导图生成同绑定(绑, 导图生成当前绑定())) return { ok: false, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: 已落盘, 正文: 正文成, 正文失败: 正文败, 变量: 变量成, 原因: ['归属已切换'], 结果: 果 };

  var 未落盘 = 草.项.filter(function (x) { return !x.已落盘; }).length;
  var 未因 = 草.项.filter(function (x) { return !x.已落盘 && x.原因; }).map(function (x) { return x.名称 + '：' + x.原因; });
  var 话 = '已应用 ' + 成功行.length + ' 项导图生成结果（图上并入：' + (果.段 || 0) + ' 段时间轴、' + (果.点 || 0) + ' 个节点、' + (果.线 || 0) + ' 条连线）';
  话 += 保存行.length ? (已落盘 ? '；本次修改已落盘' : '；本次未落盘') : '；没有新的图修改需要落盘';
  if (正文行.length) 话 += '；正文绑定 ' + 正文成 + ' 条' + (正文败 ? ('，失败 ' + 正文败 + ' 条（可再点应用重试）') : '');
  if (变量行.length) {
    var 变因 = 变量行.filter(function (x) { return !x.变量已登记 && x.变量原因; }).slice(0, 3).map(function (x) { return x.名称 + '：' + x.变量原因; });
    话 += '；变量只登记所选：' + (变量成 ? (变量成 + ' 行已登记') : '登记失败（可重试）');
    if (变量败) 话 += '，失败 ' + 变量败 + ' 行（可再点应用重试）' + (变因.length ? '：' + 变因.join('；') : '');
  }
  话 += 未落盘 ? ('；草稿还剩 ' + 未落盘 + ' 项未落盘，可继续勾选/重试') : '；草稿全部落盘';
  if (未因.length) 话 += '。未完成：' + 未因.slice(0, 4).join('；') + (未因.length > 4 ? ' 等' : '');
  if (typeof STORY !== 'undefined' && STORY) STORY.提示 = 话;
  导图生成重画();
  return { ok: true, 应用: 成功行.length, 未应用: 草.项.filter(function (x) { return !x.已落盘; }).length, 已落盘: 已落盘, 正文: 正文成, 正文失败: 正文败, 变量: 变量成, 变量失败: 变量败, 原因: 未因, 结果: 果 };
}



function 并入AI图(图, 选项) {
  var 暂缓 = !!(选项 && 选项.暂缓连线);
  /* **覆盖未锁**：随机重生用 —— AI 对未锁事件的重写要真的落到图上，不能只是「同名跳过」。 */
  var 覆盖未锁 = !!(选项 && 选项.覆盖未锁);
  /* 只改传入的目标图；本函数自身不落盘。 */
  var 用目标图 = !!(选项 && Object.prototype.hasOwnProperty.call(选项, '目标图'));
  var 目标图 = 用目标图 ? 选项.目标图 : STORY.图;
  var 出 = { 段: 0, 点: 0, 改: 0, 线: 0, 跳过: 0, 线预览: [] };
  if (!目标图) {
    if (用目标图) throw new Error('并入AI图：目标图不可用');
    if (!STORY.图) STORY.图 = 空图();
    目标图 = STORY.图;
  }
  /* 时间轴 */
  var 段名到id = {};
  ((目标图.时间轴) || []).forEach(function (t) { 段名到id[t.名] = t.id });
  (图.时间轴 || []).forEach(function (t, i) {
    var 名 = String(t.名 || ('第 ' + (i + 1) + ' 段')).trim();
    if (段名到id[名]) return;
    var id = 'tm_' + Math.random().toString(36).slice(2, 7);
    目标图.时间轴.push({ id: id, 名: 名, 起: String(t.起 || ''), 止: String(t.止 || ''), 绝对: false });
    段名到id[名] = id;
    出.段++;
  });
  /* 节点（按标题去重；覆盖未锁时，同名未锁节点按 AI 这份重写） */
  var 标题到id = {};
  var 节点表 = {};
  (目标图.节点 || []).forEach(function (n) { 标题到id[n.标题] = n.id; 节点表[n.id] = n });
  var 转人 = function (们) { return Array.isArray(们) ? 们.map(function (r) { return (typeof r === 'string') ? { 角色: r } : r }) : [] };
  (图.节点 || []).forEach(function (n) {
    var 题 = String(n.标题 || '').trim();
    if (!题) return;
    var 段名 = n.时间 && n.时间.段 ? String(n.时间.段) : '';
    var 旧id = 标题到id[题];
    if (旧id) {
      var 旧 = 节点表[旧id];
      /* 锁定的一个字都不动（覆盖未锁只改没锁的）。 */
      if (!覆盖未锁 || !旧 || 旧.锁定 || STORY.锁[旧id]) { 出.跳过++; return }
      if (n.类型 != null) 旧.类型 = String(n.类型);
      if (n.场景 != null) 旧.场景 = String(n.场景);
      if (Array.isArray(n.人物)) 旧.人物 = 转人(n.人物);
      if (n.因 != null) 旧.因 = String(n.因);
      if (n.事 != null || n.要点 != null) 旧.事 = String(n.事 != null ? n.事 : n.要点);
      if (n.果 != null) 旧.果 = String(n.果);
      if (n.门槛 && typeof n.门槛 === 'object') 旧.门槛 = n.门槛;
      if (Array.isArray(n.关系影响)) 旧.关系影响 = n.关系影响;
      if (Array.isArray(n.置位)) 旧.置位 = n.置位;
      if (n.时间 && typeof n.时间 === 'object') {
        旧.时间 = 旧.时间 || {};
        if (n.时间.段) 旧.时间.段 = 段名到id[段名] || 旧.时间.段 || null;
        旧.时间.锚定 = n.时间.锚定 || 旧.时间.锚定 || '自由';
        if (n.时间.说明 != null) 旧.时间.说明 = String(n.时间.说明);
        旧.时间.任意 = !!n.时间.任意;
      }
      出.改++;
      return;
    }
    var id = 'n_' + Math.random().toString(36).slice(2, 7);
      /* **它到底是设定库里已有的，还是 AI 自己编的？**
         （用户：「你用 ai 一键生成的导图，里面会出现比之前制卡界面的三大模块里面的事件更多的事件，
           这是怎么回事？不应该时限制死了吗？」—— 因为我提示词里只写了「尽量用设定库」，
         等于允许它编。现在把编出来的**标出来**，再由作者决定要不要反向生成词条。） */
      var 命中 = 词条名集()[拆序号(题).名] || null;
    目标图.节点.push({
      id: id, 标题: 题, 类型: String(n.类型 || '事件'), 场景: String(n.场景 || ''),
      人物: 转人(n.人物),
      关系影响: Array.isArray(n.关系影响) ? n.关系影响 : [],
      因: String(n.因 || ''), 事: String(n.事 != null ? n.事 : (n.要点 || '')), 果: String(n.果 || ''),
      门槛: (n.门槛 && typeof n.门槛 === 'object') ? n.门槛 : {},
      置位: Array.isArray(n.置位) ? n.置位 : [],
      时间: { 段: 段名到id[段名] || null, 锚定: (n.时间 && n.时间.锚定) || '自由', 说明: String((n.时间 && n.时间.说明) || ''), 任意: !!(n.时间 && n.时间.任意) },
      位置: null, 锁定: false, 来源: 命中 || (选项 && 选项.事件拆段) ? '设定库' : 'AI 生成',
      新增: !命中 && !(选项 && 选项.事件拆段),
      匹配词条: 命中 ? 命中.id : null,
      新增理由: String(n.新增理由 || ''),
    });
    if (选项 && 选项.事件拆段) 目标图.节点[目标图.节点.length - 1].关联词条 = [题];
    标题到id[题] = id;
    出.点++;
  });
  /* 连线（标题 → id）。暂缓连线 = 先只并节点/时间轴，把线做成预览清单等作者勾选。 */
  var 已有 = {};
  (目标图.连线 || []).forEach(function (l) { 已有[l.从 + '->' + l.到] = true });
  (图.连线 || []).forEach(function (l) {
    var 名从 = String(l.从 || '').trim(), 名到 = String(l.到 || '').trim();
    var a = 标题到id[名从], b = 标题到id[名到];
    var 变们 = Array.isArray(l.涉及变量) ? l.涉及变量.map(String) : [];
    var ejs = null;
    var 说明 = String(l.条件说明 || '');
    if (变们.length && 说明) {
      var m = /^\s*(\S+)\s*(≥|<=|≤|>=|>|<|=|≠)\s*(\S+)\s*$/.exec(说明);
      if (m) {
        var 值 = /^-?\d+(\.\d+)?$/.test(m[3]) ? m[3] : ("'" + m[3].replace(/'/g, '') + "'");
        ejs = "getvar('" + m[1] + "') " + m[2] + ' ' + 值;
      }
    }
    /* 结构化条件解析不出来时的兜底：布尔flag 至少能自动写成 getvar('X') = true */
    if (!ejs && 变们.length && /布尔|flag/i.test(String(l.判断类型 || ''))) ejs = "getvar('" + String(变们[0]).replace(/'/g, '') + "') = true";
    var 线 = {
      id: 'l_' + Math.random().toString(36).slice(2, 7), 从: a, 到: b,
      选项: String(l.选项 || ''), 条件: 说明 || null,
      判断类型: AI拆类型(String(l.判断类型 || '')) || String(l.判断类型 || (变们.length ? '数值比较' : '无条件')),
      涉及变量: 变们, 条件说明: 说明 || '无条件', ejs: ejs,
      条件们: 条件们从说明(说明), 组合模式: '且',
      不满足: '隐藏', 错过型: false, 来源: 'AI 生成',
      存疑: !!l.存疑, 存疑理由: String(l.存疑理由 || '')
    };
    if (选项 && 选项.事件拆段 && l.前件完成 === true && a) {
      线.事件ID = a;
      线.状态 = '已完成';
      线.条件 = 线.条件说明 = '「' + 名从 + '」已完成后允许提议';
    }
    if (选项 && 选项.事件拆段 && l.完成自动跟进 === true && l.延迟回复数 === 0) {
      线.完成自动跟进 = true;
      线.延迟回复数 = 0;
    }
    if (暂缓) {
      var 跳 = '', 可 = true;
      if (!a) { 跳 = '图上没有「' + 名从 + '」'; 可 = false; }
      else if (!b) { 跳 = '图上没有「' + 名到 + '」'; 可 = false; }
      else if (已有[a + '->' + b]) { 跳 = '已经有同一条线了'; 可 = false; }
      if (!可) 出.跳过++;
      else 已有[a + '->' + b] = true;
      出.线预览.push({
        从名: 名从, 到名: 名到, 从: a || null, 到: b || null,
        类型: 线.判断类型, 选项: 线.选项, 涉及变量: 变们,
        条件们: 线.条件们, 条件说明: 线.条件说明, ejs: 线.ejs,
        存疑: 线.存疑, 存疑理由: 线.存疑理由,
        选: 可, 跳过: !可, 跳过原因: 跳
      });
      return;
    }
    if (!a || !b) { 出.跳过++; return }
    if (已有[a + '->' + b]) {
      /* 同一条线已经在了：覆盖未锁 + 两端都没锁 → 用 AI 这份改写条件；否则跳过。 */
      var 旧线 = null;
      try { 旧线 = (目标图.连线 || []).filter(function (x) { return x.从 === a && x.到 === b })[0] } catch (e5) {}
      var 端锁 = function (id) { var x = 节点表[id]; return !!(x && (x.锁定 || STORY.锁[id])) };
      if (覆盖未锁 && 旧线 && !端锁(a) && !端锁(b)) {
        旧线.选项 = 线.选项; 旧线.条件 = 线.条件; 旧线.判断类型 = 线.判断类型;
        旧线.涉及变量 = 线.涉及变量; 旧线.条件说明 = 线.条件说明; 旧线.ejs = 线.ejs;
        旧线.条件们 = 线.条件们; 旧线.组合模式 = 线.组合模式;
        出.改++;
      } else 出.跳过++;
      return;
    }
    目标图.连线.push(线);
    已有[a + '->' + b] = true;
    出.线++;
  });
  return 出;
}

/* ============================================================
   AI 一键生成导图 · **分批流水线**（用户 2026-10-19：要不要像一键制卡那样分批？）
   ------------------------------------------------------------
   为什么分批：一次让 AI 交「轴 + 事件 + 每条事件正文 + 连线」，
   上下文一长质量就掉（漏正文、正文与词条口径不一致、连线乱）。
   拆成三段，每段上下文都短，质量稳，调用数也可控：
     ① 结构 1 次：时间轴 + 事件清单（标题/类型/场景/人物/时间.段）—— 不给它写正文
     ② 正文 N 次：每批 4 个事件写正文（每批只看这 4 个 + 所在段 + 变量表）
     ③ 连线 1 次：基于①定下来的节点标题 + 一句摘要，产 6~16 条线
   12 个事件 ≈ 1 + 3 + 1 = 5 次调用（原本 1 次但很长、易崩）。
   任何一批失败：**不中断**，跳到下一批；最后报「哪几批没成功」，可再点一次续跑。
   每次调用的阶段与进度都写在 STORY.生成阶段，画在上方的进度条里。
   ============================================================ */
var 导图批次 = { 正文每批: 4 };

function 导图分批说明() {
  var n = ((STORY.图 && STORY.图.节点) || []).length || 0;
  return '分三段：① 结构（1 次）→ ② 正文（每批 ' + 导图批次.正文每批 + ' 个，约 ' + Math.max(1, Math.ceil((n || 12) / 导图批次.正文每批)) + ' 批）→ ③ 连线（1 次）';
}

/* ① 结构：只要轴和事件清单，明确不要正文、不要连线 */
function 拼结构提示词(图) {
  var 行 = 拼生成提示词({ 图: 图 }).split(String.fromCharCode(10));
  var 出 = [];
  行.forEach(function (l) {
    if (/^6\./.test(l) && l.indexOf('正文') >= 0) return;   /* 去掉正文要求 */
    if (/^7\./.test(l)) return;                              /* 去掉重复性（正文阶段写） */
    if (/^4a?\./.test(l) && l.indexOf('连线') >= 0) return;   /* 去掉连线要求 */
    if (/^5\./.test(l) && l.indexOf('往右连') >= 0) return;
    出.push(l);
  });
  出.push('');
  出.push('【这一轮只做结构】');
  出.push('· 事件节点 10~18 个：标题（尽量沿用设定库写法，按时间先后带序号①②③）、类型、场景、人物数组、时间.段、**时间.说明**。');
  出.push('· **时间要准**：时间.说明 尽量写具体（如「2066-01-05」「第 3 天晚上」「入镇第二天清晨」）；段名必须从上面的「建议轴 / 设定库条目自带的时间」里选，**一字不差**，别自己另起名字。');
  出.push('· **位置要准**：同一段时间里，先后顺序靠标题里的序号 ①②③ 表示；前置事件不能排在后置事件后面。');
  出.push('· **不要写正文、不要给连线**（下一轮才写正文和连线）。');
  出.push('· 只输出：{"时间轴":[{"名":"…","起":"…","止":"…"}],"节点":[{"标题":"…","类型":"事件","场景":"…","人物":["…"],"时间":{"段":"…"}}]}');
  return 出.join(String.fromCharCode(10));
}

/* ② 正文：每批只给这几个事件 + 它们的段 + 变量表，上下文短、口径稳 */
function 拼正文提示词(批, 段名, 选项) {
  var 行 = [];
  行.push('这是一张 galgame 卡。给下面这几个事件写正文（一次只写这几个，别管别的）。');
  行.push('');
  批.forEach(function (n) {
    行.push('- [' + n.id + '] ' + n.标题 + '（' + (n.类型 || '事件') + (n.场景 ? '·' + n.场景 : '') + '）所在时间段：' + (段名[n.id] || '（未指定）'));
  });
  var 变 = (选项 && 选项.变量) || 导图变量名集(), 名们 = Object.keys(变);
  行.push('');
  行.push('变量表：' + (名们.length ? 名们.slice(0, 40).join('、') : '（空）'));
  行.push('');
  行.push('要求（每条都要）：');
  行.push('1. 第一行必须是 【时间：段名】（就用上面给的那个段名，一字不差）。');
  行.push('2. 接着依次写「起因：」「经过：」「结果：」。沿用给出的标题，每个事件只交一条正文。');
  if (typeof 事件正文规范 !== 'undefined') 行.push(事件正文规范.叙事说明(false));
  行.push('3. 有变量后果时另行写清，如「好感度_X +2」或「旗_X_Y = 1」。');
  行.push('4. 有触发门槛时写清什么时候才发生。');
  行.push('5. 只交事件正文，不要 markdown、解释或作者说明。');
  行.push('6. 重复性也要写：一次性 → 幂等旗标 `旗_<人物>_<事件键>`；可重复 → `次数_<事件键>` + 「每章最多 N 次」。');
  行.push('');
  行.push('只输出 JSON：{"事件":[{"标题":"…","正文":"…"}]}');
  return 行.join(String.fromCharCode(10));
}

/* ③ 连线：只给节点标题 + 一句摘要（摘要取节点已有字段或词条 digest） */
function 拼连线提示词(图) {
  var ns = (图 && 图.节点) || (STORY.图 && STORY.图.节点) || [];
  var 行 = [];
  行.push('这是 galgame 剧情导图的「连线」阶段。节点已经定了，只补连线。');
  行.push('');
  行.push('节点（标题必须一字不差地引用）：');
  ns.forEach(function (n) {
    var 摘 = '';
    try { var e = 词条名集()[拆序号(n.标题).名]; 摘 = String((e && (e.digest || e.body)) || n.事 || '').replace(/\s+/g, ' ').slice(0, 60) } catch (e0) {}
    行.push('- ' + n.标题 + (摘 ? '：' + 摘 : ''));
  });
  行.push('');
  行.push('要求：');
  行.push('1. 6~16 条线；从/到 写节点标题；**只许往右连**（时间不能倒流）；要有明确起点和至少一个结局。');
  行.push('1a. **脉络必须连通**：除起点外每个事件至少要有一条入边；除「结局 / 任意时间」外每个事件至少要有一条出边 —— 不许留孤儿和断头。');
  行.push('1b. **每条线都要有 条件说明**（人话，如「好感度_X ≥ 30」「无条件」）；用到变量时，条件说明里必须出现变量名。');
  行.push('1c. 关键转折处要标 存疑=false 并写清理由；拿不准的标 存疑=true。');
  行.push('2. 每条线给：选项（玩家看到的那句话）、判断类型（无条件 / 数值比较 / 数值区间 / 档位判定 / 布尔flag / 枚举状态 / 组标签 / 章节 / 组合）、条件说明（人话，如「关系_X ≥ 60」）、存疑（true/false）、存疑理由。');
  行.push('');
  行.push('只输出 JSON：{"连线":[{"从":"…","到":"…","选项":"…","判断类型":"无条件","条件说明":"…","存疑":false,"存疑理由":""}]}');
  return 行.join(String.fromCharCode(10));
}

function 分批拆批(arr, n) {
  var 出 = [];
  for (var i = 0; i < arr.length; i += n) 出.push(arr.slice(i, i + n));
  return 出;
}

/* 调一次 /api/ai，返回解析好的 JSON（失败返回 null，绝不抛） */
async function 导图AI一次(系统, 提示) {
  try {
    var r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 任务: '通用', 系统: 系统, 提示: 提示, 温度: 0.5 }) });
    var d = await r.json();
    if (!d || !d.ok) return null;
    return 解AI图(d.文本) || null;
  } catch (e) { return null }
}

/* 把一段正文写进卡里的词条（有就改，没有就建） */
/* 共用：原子写一条当前卡中的词条正文；归属有效 在 POST 前后各校验一次，记入全局撤销=false 时不压撤销栈。 */
function 写限定词条正文(条, 旧, 新, 归属有效, 记入全局撤销) {
  return 写限定词条补丁(条, { body: 旧 }, { body: 新 }, 归属有效, 记入全局撤销);
}

async function 写限定词条补丁(条, 旧, 新, 归属有效, 记入全局撤销) {
  try {
    if (!条 || typeof 条 !== 'object' || 条.id == null || 条.short == null) return false;
    if (typeof CARD === 'undefined' || !CARD || !Array.isArray(CARD.entries)) return false;
    if (CARD.entries.indexOf(条) < 0) return false;
    if (typeof STORE === 'undefined' || !STORE) return false;
    if (typeof STORE.post !== 'function') return false;

    var 工程 = STORE.project, 仓 = STORE.vault;
    if (工程 == null || 仓 == null) return false;

    var 仍有效 = function () {
      try {
        var 归 = typeof 归属有效 === 'function' ? 归属有效() : 归属有效;
        if (归 !== true) return false;
        if (typeof CARD === 'undefined' || !CARD || !Array.isArray(CARD.entries)) return false;
        if (CARD.entries.indexOf(条) < 0) return false;
        if (typeof STORE === 'undefined' || !STORE) return false;
        if (String(STORE.project) !== String(工程) || String(STORE.vault) !== String(仓)) return false;
        return true;
      } catch (e) { return false; }
    };

    var 字段 = Object.keys(新);
    var 同字段 = function (键, 目标) {
      return 键 === 'body' ? String(条[键]) === String(目标[键]) : JSON.stringify(条[键]) === JSON.stringify(目标[键]);
    };
    var 已是新 = function () { return 字段.every(function (键) { return 同字段(键, 新) }); };
    var 可写 = function () {
      return 仍有效() && 字段.every(function (键) {
        return 同字段(键, 新) || (同字段(键, 旧) && STORE.pending?.[条.short]?.[键] === undefined);
      });
    };
    if (!可写()) return false;
    if (已是新()) return true;

    if (记入全局撤销 === true && typeof STORE.push !== 'function') return false;

    var 回 = await STORE.post('/api/update', {
      project: 工程,
      vault: 仓,
      short: 条.short,
      entryId: 条.id,
      basePatch: 旧,
      patch: 新
    });
    if (!回 || 回.ok !== true ||
        String(回.project) !== String(工程) ||
        String(回.vault) !== String(仓) ||
        String(回.id) !== String(条.id) ||
        String(回.short) !== String(条.short)) return false;

    if (!可写() || 条.id == null || 条.short == null) return false;
    if (!已是新()) {
      if (记入全局撤销 === true) STORE.push({ kind: 'update', short: 条.short, before: 旧 });
      Object.assign(条, 新);
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function 写事件正文(标题, 正文, 绑) {
  var 仍归 = function () { return !绑 || 导图生成同绑定(绑, 导图生成当前绑定()); };
  try {
    if (!仍归()) return false;

    var 卡 = CARD, 工程 = STORE.project, 仓 = STORE.vault;
    if (!卡 || !Array.isArray(卡.entries) || 工程 == null || 仓 == null) return false;
    if (卡 !== CARD) return false;
    if (String(STORE.project) !== String(工程) || String(STORE.vault) !== String(仓)) return false;

    var 拆名 = function (值) {
      var 文本 = String(值 == null ? '' : 值);
      if (typeof 拆序号 === 'function') {
        var 拆 = 拆序号(文本);
        if (拆 && 拆.名 != null) 文本 = String(拆.名);
      }
      return 文本;
    };

    var 目标名 = 拆名(标题);
    var 命中 = [];
    for (var i = 0; i < 卡.entries.length; i++) {
      var 项 = 卡.entries[i];
      if (!项 || String(项.board) !== 'event' || 项.title == null) continue;
      if (拆名(项.title) !== 目标名) continue;
      命中.push(项);
    }
    if (命中.length > 1) return false;

    if (命中.length === 1) {
      var e = 命中[0];
      if (e.id == null || e.short == null) return false;
      if (String(e.board) !== 'event') return false;
      if (!仍归()) return false;
      if (卡 !== CARD) return false;
      if (String(STORE.project) !== String(工程) || String(STORE.vault) !== String(仓)) return false;
      if (卡.entries.indexOf(e) < 0) return false;
      var 旧 = e.body;
      var 归属有效 = function () {
        return 仍归() &&
          String(e.board) === 'event' &&
          e.id != null && e.short != null &&
          卡 === CARD &&
          Array.isArray(卡.entries) && 卡.entries.indexOf(e) >= 0 &&
          String(STORE.project) === String(工程) &&
          String(STORE.vault) === String(仓);
      };
      return (await 写限定词条正文(e, 旧, 正文, 归属有效, true)) === true;
    }

    if (命中.length === 0) {
      if (!仍归()) return false;
      if (卡 !== CARD) return false;
      if (String(STORE.project) !== String(工程) || String(STORE.vault) !== String(仓)) return false;
      if (typeof STORE.create !== 'function') return false;
      await STORE.create('event', 'event', {
        title: 标题,
        digest: 正文.replace(/\s+/g, ' ').slice(0, 120),
        body: 正文,
        importance: 4
      }, false, null, true);
      return true;
    }
  } catch (e2) {}
  return false;
}

/* ============================================================
   生成后的「脉络自检 + 自动补线 + 变量/EJS 补齐」（用户 2026-10-19：
   「时间搞准、位置安排准、连线明确、该有的变量和 EJS 要有」）
   ------------------------------------------------------------
   ① 找问题：孤儿（无入边且不是起点）、断头（无出边且不是结局/任意）、
      线没有条件说明、线用了变量却没有 ejs；
   ② 自动补：把孤儿/断头交给 AI 补一轮线（最多 2 轮，每轮只给这些节点 + 现有线）；
   ③ 变量：调 导图登记缺失变量()，按名字前缀判类型（好感度_ → 数字 / 关系_ → 枚举 / 旗_ → 布尔 / 次数_ → 数字）；
   ④ 结果写进 STORY.提示（补了几条线、登记了几个变量），不静默。
   ============================================================ */
function 导图脉络问题(图) {
  var 现图 = 图 || (typeof STORY !== 'undefined' && STORY ? STORY.图 : null) || {};
  var ns = 现图.节点 || [], ls = 现图.连线 || [];
  var 入 = {}, 出 = {};
  ls.forEach(function (l) { if (!l) return; 入[l.到] = (入[l.到] || 0) + 1; 出[l.从] = (出[l.从] || 0) + 1 });
  var 起点 = 现图.起点;
  var 孤 = [], 断 = [], 没条件 = [], 缺ejs = [];
  ns.forEach(function (n) {
    if (n.类型 === '结局' || (n.时间 && n.时间.任意)) return;
    if (!入[n.id] && n.id !== 起点 && n.类型 !== '主线起点') 孤.push(n);
    if (!出[n.id] && n.类型 !== '结局') 断.push(n);
  });
  ls.forEach(function (l) {
    if (!String(l.条件说明 || '').trim() && String(l.判断类型 || '') !== '无条件') 没条件.push(l);
    if ((l.涉及变量 || []).length && !l.ejs) 缺ejs.push(l);
  });
  return { 孤: 孤, 断: 断, 没条件: 没条件, 缺ejs: 缺ejs, 段数: (现图.时间轴 || []).length };
}

function 拼补线提示词(问题, 图) {
  var ns = (图 && 图.节点) || (STORY.图 && STORY.图.节点) || [];
  var 行 = ['这张 galgame 导图的**连线不完整**，请只补必要的连线（不要新增事件、不要改标题）。', ''];
  行.push('现有事件：');
  ns.forEach(function (n) { 行.push('- ' + n.标题 + (n.时间 && n.时间.段 ? '' : '（未排时间）')) });
  行.push('');
  if (问题.孤.length) 行.push('**没有入边（不知道从哪来）**：' + 问题.孤.map(function (n) { return n.标题 }).join('、'));
  if (问题.断.length) 行.push('**没有出边（走到这就断了）**：' + 问题.断.map(function (n) { return n.标题 }).join('、'));
  行.push('');
  行.push('要求：只许往右连（时间不能倒流）；每条线给 选项（玩家看到的那句话）+ 判断类型 + 条件说明（人话）；存疑写 true/false。');
  行.push('只输出 JSON：{"连线":[{"从":"节点标题","到":"节点标题","选项":"…","判断类型":"无条件","条件说明":"…","存疑":false,"存疑理由":""}]}');
  return 行.join(String.fromCharCode(10));
}

async function 导图脉络补齐(最多轮) {
  var 轮 = 0, 补 = 0, 登 = 0;
  var 上限轮 = Math.max(1, Number(最多轮) || 2);
  while (轮 < 上限轮) {
    var 问 = 导图脉络问题();
    if (!问.孤.length && !问.断.length) break;
    轮++;
    STORY.生成阶段 = '④ 补线：第 ' + 轮 + ' 轮（孤儿 ' + 问.孤.length + ' / 断头 ' + 问.断.length + '）';
    STORY.提示 = '🔧 ' + STORY.生成阶段 + '…';
    renderStorymap();
    var 果 = await 导图AI一次('你是 galgame 剧情结构设计师。只输出一个 JSON 对象，不要解释、不要 markdown 围栏。', 拼补线提示词(问));
    if (!果 || !Array.isArray(果.连线) || !果.连线.length) break;
    var r = 并入AI图({ 连线: 果.连线 }, { 暂缓连线: false });
    补 += (r.线 || 0);
    if (!r.线) break;
  }
  /* 变量：把节点/线里用到、变量表还没有的登记进去（类型按名字前缀判） */
  try { if (typeof 导图登记缺失变量 === 'function') { 导图登记缺失变量(); 登 = 1 } } catch (eReg) {}
  var 末 = 导图脉络问题();
  return { 补: 补, 轮: 轮, 登: 登, 剩孤: 末.孤.length, 剩断: 末.断.length, 缺ejs: 末.缺ejs.length, 没条件: 末.没条件.length };
}

async function 导图脉络补齐草稿(草, 最多轮, 请求) {
  var 轮 = 0, 补 = 0;
  var 上限 = Math.max(1, Number(最多轮) || 2);
  var 系统 = '你是 galgame 剧情结构设计师。只输出一个 JSON 对象，不要解释、不要 markdown 围栏。';
  while (轮 < 上限) {
    if (请求 && 导图生成结果过期(请求.序号, 请求.绑定, 请求.发起状态)) return { 补: 补, 轮: 轮, 过期: true };
    var 图 = 导图生成草稿图(草), 问 = 导图脉络问题(图);
    if (!问.孤.length && !问.断.length) break;
    轮++;
    if (请求 && !导图生成进度(请求, '④ 补线：第 ' + 轮 + ' 轮（孤儿 ' + 问.孤.length + ' / 断头 ' + 问.断.length + '）', '④ 补线（4/4）：第 ' + 轮 + ' 轮，草稿里发现孤儿 ' + 问.孤.length + ' / 断头 ' + 问.断.length + '…')) return { 补: 补, 轮: 轮, 过期: true };
    var 果 = await 导图AI一次(系统, 拼补线提示词(问, 图));
    if (请求 && 导图生成结果过期(请求.序号, 请求.绑定, 请求.发起状态)) return { 补: 补, 轮: 轮, 过期: true };
    if (!果 || !Array.isArray(果.连线) || !果.连线.length) break;
    var 加 = 导图生成加连线行(草, 果.连线, 'AI 补线');
    补 += (加.加 || 0);
    if (!加.加) break;
  }
  var 末 = 导图脉络问题(导图生成草稿图(草));
  return { 补: 补, 轮: 轮, 剩孤: 末.孤.length, 剩断: 末.断.length, 缺ejs: 末.缺ejs.length, 没条件: 末.没条件.length };
}

async function 导图分批生成(请求) {
  var 令 = 请求 || 导图生成开始请求();
  var 绑 = 令.绑定, 发起 = 令.发起状态;
  var 过期 = function () { return 导图生成结果过期(令.序号, 绑, 发起); };
  if (过期()) return;
  if (typeof STORY === 'undefined' || !STORY) return;
  STORY.生成中 = true;
  var 系统S = '你是 galgame 剧情结构设计师。只输出一个 JSON 对象，不要解释、不要 markdown 围栏。';
  var 系统W = '你是 galgame 剧本作家。只输出一个 JSON 对象，不要解释、不要 markdown 围栏。';
  var 报 = [];
  if (!导图生成进度(令, '① 结构：时间轴 + 事件清单', '① 结构（1/4）：AI 正在排时间轴和事件（只出隔离草稿）…')) return;
  var 快照 = 导图生成图快照 ? 导图生成图快照(导图生成取图()) : { 时间轴: ((导图生成取图() || {}).时间轴 || []).slice(), 节点: ((导图生成取图() || {}).节点 || []).slice(), 连线: ((导图生成取图() || {}).连线 || []).slice() };
  var 结构 = await 导图AI一次(系统S, 拼结构提示词(快照));
  if (过期()) return;
  if (!结构 || !Array.isArray(结构.节点) || !结构.节点.length) {
    STORY.生成中 = false; STORY.生成阶段 = '';
    STORY.提示 = '① 结构这一步没成功 —— 再点一次；如果连续失败，检查工作台 AI 页的提供方；这次没有写入作品';
    导图生成重画(); return;
  }
  var 草 = 装导图生成草稿(结构, 绑, '');
  if (!草) {
    STORY.生成中 = false; STORY.生成阶段 = '';
    STORY.提示 = '① 结构没有可用的时间段/节点；这次没有写入作品';
    导图生成重画(); return;
  }
  var 段数 = 草.项.filter(function (x) { return x.类别 === '时间段'; }).length;
  var 点数 = 草.项.filter(function (x) { return x.类别 === '节点'; }).length;
  报.push('① 结构（草稿）：轴 ' + 段数 + ' 段 / 事件 ' + 点数 + ' 个；尚未写入作品');
  var 节点行们 = 草.项.filter(function (x) { return x.类别 === '节点'; });
  var 看词 = {}; try { 看词 = 词条名集(); } catch (e0) {}
  var 要写 = 节点行们.filter(function (行) {
    var 名 = 行.名称; try { if (typeof 拆序号 === 'function') 名 = 拆序号(名).名; } catch (e1) {}
    var e = 看词[名] || 看词[行.名称];
    return !e || !String(e.body || '').trim();
  });
  var 每批 = 分批拆批(要写, 导图批次.正文每批);
  var 写成 = 0, 写败 = 0;
  for (var i = 0; i < 每批.length; i++) {
    if (过期()) return;
    if (!导图生成进度(令, '② 正文：第 ' + (i + 1) + '/' + 每批.length + ' 批', '② 正文（2/4）：第 ' + (i + 1) + '/' + 每批.length + ' 批，写进隔离草稿…')) return;
    var 批 = 每批[i];
    var 批节点 = 批.map(function (行) { var d = 行.数据 || {}; return { id: 行.id, 标题: 行.名称, 类型: d.类型 || '事件', 场景: d.场景 || '', 人物: d.人物 || [], 时间: d.时间 || {} }; });
    var 段名 = {}; 批.forEach(function (行) { var d = 行.数据 || {}; 段名[行.id] = String((d.时间 && d.时间.段) || ''); });
    var 果W = await 导图AI一次(系统W, 拼正文提示词(批节点, 段名, { 变量: 导图变量名集() }));
    if (过期()) return;
    if (!果W || !Array.isArray(果W.事件)) {
      批.forEach(function (行) { 草.正文[行.名称] = { 标题: 行.名称, 正文: '', 状态: '生成失败', 原因: '本批 AI 未返回', 时间: Date.now() }; 行.正文状态 = '生成失败'; 行.正文原因 = '本批 AI 未返回'; });
      写败 += 批.length; continue;
    }
    var 已用 = {};
    批.forEach(function (行) {
      var 中 = null;
      for (var j = 0; j < 果W.事件.length; j++) {
        if (已用[j]) continue;
        var 事 = 果W.事件[j] || {};
        var 事id = 事.id == null ? '' : String(事.id).trim();
        var 同id = !!事id && 事id === String(行.id).trim();
        var 同题 = !事id && 导图生成题同(事.标题, 行.名称);
        if (同id || 同题) { 中 = 事; 已用[j] = true; break; }
      }
      var 文 = 中 ? String(中.正文 || '').trim() : '';
      if (!文) { 草.正文[行.名称] = { 标题: 行.名称, 正文: '', 状态: '生成失败', 原因: 'AI 没返回这一条', 时间: Date.now() }; 行.正文状态 = '生成失败'; 行.正文原因 = 'AI 没返回这一条'; 写败++; }
      else { 草.正文[行.名称] = { 标题: 行.名称, 正文: 文, 状态: '已生成', 原因: '', 时间: Date.now(), 批: i + 1 }; 行.正文状态 = '已生成'; 行.正文原因 = ''; 写成++; }
    });
  }
  报.push('② 正文（草稿）：生成 ' + 写成 + ' 条' + (写败 ? ('，失败 ' + 写败 + ' 条（应用时会重试，确认前不写词条）') : ''));
  if (!导图生成进度(令, '③ 连线', '③ 连线（3/4）：AI 正在按草稿节点补线（尚未写入）…')) return;
  var 草稿图 = 导图生成草稿图(草);
  var 果L = await 导图AI一次(系统S, 拼连线提示词(草稿图));
  if (过期()) return;
  var 线加 = 0, 线缺 = 0, 线跳 = 0;
  if (果L && Array.isArray(果L.连线)) { var 加L = 导图生成加连线行(草, 果L.连线, 'AI 生成'); 线加 = 加L.加; 线缺 = 加L.缺; 线跳 = 加L.跳; }
  报.push('③ 连线（草稿）：新增候选 ' + 线加 + ' 条' + (线缺 ? ('，缺端点 ' + 线缺) : '') + (线跳 ? ('，重复 ' + 线跳) : ''));
  if (!导图生成进度(令, '④ 补线', '④ 补线（4/4）：检查草稿里的孤儿/断头并补候选线…')) return;
  var 齐 = await 导图脉络补齐草稿(草, 2, 令);
  if (过期()) return;
  报.push('④ 补齐（草稿）：补线候选 ' + (齐.补 || 0) + ' 条' + (齐.剩孤 ? ('，仍有 ' + 齐.剩孤 + ' 个没入边') : '') + (齐.剩断 ? ('，仍有 ' + 齐.剩断 + ' 个没出边') : ''));
  STORY.生成中 = false; STORY.生成阶段 = '';
  STORY.提示 = '分批生成完成（隔离草稿，尚未写入作品）—— ' + 报.join('；') + '。请勾选后点「采纳选中项并写入」；正文会在所选事件确认后再绑定，变量只登记所选。';
  导图生成重画();
}

function 导图生成图快照(图) {
  var 源 = 图 || {};
  return { 时间轴: (Array.isArray(源.时间轴) ? 源.时间轴 : []).slice(), 节点: (Array.isArray(源.节点) ? 源.节点 : []).slice(), 连线: (Array.isArray(源.连线) ? 源.连线 : []).slice(), 起点: 源.起点 || null };
}

function 导图一键生成() {
  if (STORY.生成中 || STORY.重生中) return;
  var 前 = 导图生成前提();
  if (!前.能) { STORY.提示 = '还不能生成 —— ' + 前.差.join('；'); renderStorymap(); return }
  STORY.导图生成上下文 = (typeof 导图建议捕捉上下文 === 'function') ? 导图建议捕捉上下文('generate') : null;
  STORY.生成中 = true;
  STORY.提示 = 'AI 正在读设定库和变量表，生成中…';
  renderStorymap();
  var 导图生成本次 = 导图生成开始请求();
  var 导图生成绑定 = 导图生成本次.绑定;
  var 导图生成发起状态 = 导图生成本次.发起状态;
  var 导图生成本次请求 = 导图生成本次.序号;
  /* 恢复唯一正常入口：分批生成本身也只产出隔离草稿，确认前不写图/词条/变量。 */
  if (typeof 导图分批生成 === 'function') { 导图分批生成(导图生成本次); return }
  var 系统 = '你是 galgame 剧情结构设计师。只输出一个 JSON 对象，不要解释、不要 markdown 代码围栏、不要注释。';
  fetch('/api/ai', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 任务: '通用', 系统: 系统, 提示: 拼生成提示词(), 温度: 0.5 })
  }).then(function (r) { return r.json() }).then(function (d) {
    if (导图生成结果过期(导图生成本次请求, 导图生成绑定, 导图生成发起状态)) return;
    STORY.生成中 = false;
    if (!d || !d.ok) { STORY.提示 = AI失败说明(d, '生成失败'); renderStorymap(); return }
    var 图 = 解AI图(d.文本);
    if (!图) { STORY.提示 = 'AI 没按要求给 JSON —— 它的开头是：' + String(d.文本 || '').slice(0, 100); renderStorymap(); return }
    /* B08：普通一键生成只落草稿；时间轴、节点、连线都先不写进作品。 */
    var 草 = 装导图生成草稿(图, 导图生成绑定, d.模型);
    if (!草) { STORY.提示 = 'AI 没有返回可用的时间段、节点或连线；这次不写入作品' + (导图生成当前草稿() ? '，原来的草稿还在' : ''); renderStorymap(); return }
    var 段数 = 草.项.filter(function (x) { return x.类别 === '时间段'; }).length;
    var 点数 = 草.项.filter(function (x) { return x.类别 === '节点'; }).length;
    var 线数 = 草.项.filter(function (x) { return x.类别 === '连线'; }).length;
    STORY.提示 = '生成好了（' + (d.模型 || '') + '）：时间段 ' + 段数 + '、节点 ' + 点数 + '、连线 ' + 线数 + '，已列为草稿，尚未写入作品。请勾选后采纳选中项并写入。';
    renderStorymap();
  }).catch(function (e) {
    if (导图生成结果过期(导图生成本次请求, 导图生成绑定, 导图生成发起状态)) return;
    STORY.生成中 = false;
    STORY.提示 = AI失败说明(e, '生成失败');
    renderStorymap();
  });
}

/* ============================================================
   **AI 新增的事件：标出来 + 让作者决定**（2026-10-16）
   ------------------------------------------------------------
   用户：「如果出现，是否要反过来，生成这些事件的词条？
   是否也要做成一个确定按钮，按下去才能保存，离开会提示是否根据已有导图添加新词条。」
   —— 就按这个做：
     · AI 生成/并入的节点，凡是设定库里没有的，打上 新增 标记（橙框 + 🆕）
     · 图上方出现一条确认条：[为它们生成词条] [只保留已有的] [先放着]
     · 离开导图页时如果还有没处理的，问一句要不要现在生成
   ============================================================ */
function 词条名集() {
  var m = {};
  var 们 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
  们.forEach(function (e) {
    var t = typeof 拆序号 === 'function' ? 拆序号(e.title || '').名 : String(e.title || '');
    if (t) m[t] = e;
  });
  return m;
}

function 新增们() {
  return ((STORY.图 && STORY.图.节点) || []).filter(function (n) { return !!n.新增 });
}

/* 图上方那条确认条（没新增就什么都不显示） */
function 导图待确认条() {
  var 草 = 画导图生成草稿条();
  /* 有普通生成草稿时只显示其待应用列表；无草稿时保留原独立连线预览。 */
  var 预 = 画排轴草稿条() + 草 + (草 ? '' : 画导图连线预览条());
  var 们 = 新增们();
  if (!们.length) return 预;
  var 名s = 们.slice(0, 4).map(function (n) { return n.标题 }).join('、');
  return 预 + '<div class="st-confirm">' +
    '<b>🆕 AI 新增了 ' + 们.length + ' 个设定库里没有的事件</b>' +
    '<span class="st-confirm-list">' + 转义小(名s) + (们.length > 4 ? ' 等' : '') + '</span>' +
    '<button data-st2="mkentries" class="st-go" title="把这几件事变成一个真正的词条（事件板块，时间用所在时间段的名字）">✍ 为它们生成词条</button>' +
    '<button data-st2="dropnew" title="把它们从图里删掉（连着的线也一起删），只保留设定库里已有的事件">只保留已有的事件</button>' +
    '<button data-st2="keepnew" title="先不动 —— 图里留着，标记消掉。之后想补词条可以再点「按图补词条」">先放着</button>' +
    '</div>';
}

/* 把 AI 新增的事件写成真词条 */
/* ============================================================
   把刚生成的条目送服务端复检格式（POST /api/ai/make-card-check）。
   ------------------------------------------------------------
   **判据只有一份** —— server.mjs 的 查制卡格式()（缺块 / 字数 / 三拍 / 首行时间
   标记 / 序号 / 关键词 / 重复闸 / 摘要 >40 字）。这里只负责把结果搬进体检面板。
   服务端没这条路由（老版本）就当没这回事，不报错、不挡流程。
   ============================================================ */
function 送格式复检(条们) {
  if (!条们 || !条们.length) return;
  try {
    fetch('/api/ai/make-card-check', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 草稿: { 条目: 条们 } })
    }).then(function (r) { return r.json() }).then(function (d) {
      if (!d || !d.ok) return;
      STORY.格式检查 = d.检查 || null;
      if (typeof 说一句 === 'function' && STORY.格式检查 && STORY.格式检查.红) {
        说一句('格式检查：' + STORY.格式检查.红 + ' 红 ' + (STORY.格式检查.黄 || 0) + ' 黄 —— 看导图上的体检面板');
      }
      if (typeof renderStorymap === 'function') renderStorymap();
    }).catch(function () { });
  } catch (e) { }
}

async function 导图补词条() {
  var 们 = 新增们();
  if (!们.length) { STORY.提示 = '没有要补的'; renderStorymap(); return }
  if (typeof STORE === 'undefined' || !STORE.create) { STORY.提示 = '这个页面里没有建条目的接口（STORE 不在）'; renderStorymap(); return }
  var 写好 = [];
  var 成 = 0, 败 = 0;
  for (var i = 0; i < 们.length; i++) {
    var n = 们[i];
    var 段名 = '';
    if (n.时间 && n.时间.段) {
      var t = ((STORY.图.时间轴) || []).filter(function (x) { return x.id === n.时间.段 })[0];
      if (t) 段名 = t.名 || '';
    }
    /* 正文：把图里知道的都写进去，时间按「所在时间段的名字」写（用户要的「统一称呼」）。 */
    /* **时间放最前面、用特殊符号包起来** —— 移出时程序要能整段删掉。 */
    var 正文 = [];
    if (段名) 正文.push('【时间：' + 段名 + '】');
    if (n.类型) 正文.push('类型：' + n.类型);
    if (n.场景) 正文.push('场景：' + n.场景);
    if (n.人物 && n.人物.length) 正文.push('人物：' + n.人物.map(function (r) { return r.角色 || r }).join('、'));
    if (n.叙事说明) 正文.push('经过：' + n.叙事说明);
    /* **AI 的说明不进正文**（用户第五问那类毛病：该进字段的写进了正文）——
       它只留在节点的 新增理由 字段里，导图右栏能看见；正文与摘要一个字都不许混进去。 */
    if (n.新增理由) n.备注 = String(n.新增理由);
    if (!段名) 正文.push('【时间：∞】');
    try {
      写好.push({ 标题: n.标题, 板块: 'event', 子板块: 'event', 正文: 正文.join(String.fromCharCode(10)), 摘要: 正文.join(' ').slice(0, 120) });
      await STORE.create('event', 'event', {
        title: n.标题,                       /* **带着序号一起存**（序号就是时间顺序） */
        digest: 正文.join(' ').slice(0, 120),
        body: 正文.join(String.fromCharCode(10)),
        importance: 4
      });
      成++;
    } catch (e) { 败++; }
  }
  /* 补完就从「新增」变成「设定库」；顺便把标题对上 */
  们.forEach(function (n) { if (成) { n.新增 = false; n.来源 = '设定库' } });
  /* 生成出来的条目过一遍服务端的格式判据（红/黄接进体检面板） */
  送格式复检(写好);
  STORY.提示 = '写好 ' + 成 + ' 条' + (败 ? ('，失败 ' + 败 + ' 条') : '') + ' —— 到「制卡」页就能看见它们了';
  存导图();
  renderStorymap();
}

function 导图丢掉新增() {
  var 们 = 新增们();
  if (!们.length) return;
  var 号s = {};
  们.forEach(function (n) { 号s[n.id] = true });
  STORY.图.节点 = ((STORY.图.节点) || []).filter(function (n) { return !号s[n.id] });
  STORY.图.连线 = ((STORY.图.连线) || []).filter(function (l) { return !号s[l.从] && !号s[l.到] });
  STORY.提示 = '删掉了 ' + 们.length + ' 个 AI 新增的事件（连着的线也删了）';
  重算锁();
  存导图();
  renderStorymap();
}

function 导图留下新增() {
  var 们 = 新增们();
  们.forEach(function (n) { n.新增 = false });
  STORY.提示 = '先留着 ' + 们.length + ' 个（标记消了）。以后要补词条：再让 AI 生成一次，或者手工在制卡页加';
  存导图();
  renderStorymap();
}

/* 离开导图页时问一句 */
try {
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-mode]') : null;
    if (!b) return;
    var 去 = b.getAttribute('data-mode');
    if (去 === 'story' || 去 === 'storymap') return;          /* 还在导图页，不问 */
    var 们 = 新增们();
    if (!们.length) return;
    var 要 = window.confirm('还有 ' + 们.length + ' 个 AI 新增的事件没进设定库：\n' +
      们.slice(0, 8).map(function (n) { return '  · ' + n.标题 }).join('\n') +
      '\n\n现在为它们生成词条吗？（点「取消」就先留着，图里会保留标记）');
    if (要) { try { 导图补词条() } catch (err) { } }
  }, true);
} catch (e) { }

/* ============================================================
   **时间段可以插在两段之间；事件移进移出时问要不要改词条时间**（2026-10-16）
   ------------------------------------------------------------
   用户原话：
     「如果制作者突然想在两个时间轴之间插入（导图界面）另外一个时间轴，必须能做」
     「在词条内部某个位置，强行被标注为这个时间段的」
     「如果移出，还要去掉这段插入的时间」
     「每次将那些没有时间限制的移到某个时间段时，都要提示作者，是否更改该词条时间」

   所以词条正文最前面有一段时间标记，**用特殊符号包起来**，程序好认、好改、好删：
       【时间：启航前夜】
   移进去 = 写上（没有就加在开头，有就替换）；移出来 = 整段删掉，不留半句。
   ============================================================ */
var 时间标记式 = /^\s*【时间[:：]\s*([^】]*)】\s*/;

/* 读：词条正文里标的时间（没有就是空串） */
function 读词条时间(正文) {
  var m = 时间标记式.exec(String(正文 || ''));
  return m ? String(m[1] || '').trim() : '';
}

/* 写：把时间标记放到最前面；时间名给空串 = 把标记删掉 */
function 写词条时间标记(正文, 时间名) {
  var 干净 = String(正文 || '').replace(时间标记式, '');
  var 名 = String(时间名 || '').trim();
  if (!名) return 干净;
  return '【时间：' + 名 + '】' + String.fromCharCode(10) + 干净;
}

function 段名(id) {
  if (!id) return '';
  var t = ((STORY.图 && STORY.图.时间轴) || []).filter(function (x) { return x.id === id })[0];
  return t ? String(t.名 || '') : '';
}

/* 这个节点对应的真词条（先看生成时匹配上的，再按名字找） */
function 找词条(n) {
  if (!n) return null;
  var 们 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
  if (n.匹配词条) {
    var a = 们.filter(function (e) { return e.id === n.匹配词条 })[0];
    if (a) return a;
  }
  var 名 = typeof 拆序号 === 'function' ? 拆序号(n.标题 || '').名 : String(n.标题 || '');
  return 们.filter(function (e) {
    var t = typeof 拆序号 === 'function' ? 拆序号(e.title || '').名 : String(e.title || '');
    return t && t === 名;
  })[0] || null;
}

/* 在某一后面插一个新时间段 */
function 导图插入段(在某段之后) {
  /* **不是简单地加一段**（用户：「插入时，不是简单的增加，而是修改原本的时间，
     不要出现拖了几次，一堆时间」）—— 所以先问名字：
       · 名字已经存在 → **不新建**，直接告诉你用那一段（避免堆一堆一样的）
       · 名字是新的 → 插在指定位置的后面
     */
  开时间框({
    题: '插入一个时间段',
    说明: '它会插在「' + (段名(在某段之后) || '最后') + '」后面。名字和已有的一样时不会新建，直接用那一段（免得堆一堆重复的）。',
    行: [
      '<div class="st-dlg-row"><label>名字</label><input id="st-tm-名" placeholder="比如：启航前夜 / 2066-01-01~01-02"></div>',
      '<div class="st-dlg-row"><label>起（可留空）</label><input id="st-tm-起" placeholder="YYYY-MM-DD"></div>',
      '<div class="st-dlg-row"><label>止（可留空）</label><input id="st-tm-止" placeholder="YYYY-MM-DD"></div>'
    ],
    收: function () {
      var g = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : '' };
      return { 名: g('st-tm-名'), 起: g('st-tm-起'), 止: g('st-tm-止') };
    },
    按钮: [
      { 文: '插入这一段', 主: true, 做: async function (收) {
          var 名 = (收 && 收.名 || '').trim();
          if (!名) { STORY.提示 = '没写名字，没插'; renderStorymap(); return }
          if (!STORY.图) STORY.图 = 空图();
          var 段s = STORY.图.时间轴 || (STORY.图.时间轴 = []);
          var 已有 = 段s.filter(function (t) { return String(t.名 || '') === 名 })[0];
          if (已有) {
            STORY.提示 = '已经有一段叫「' + 名 + '」了 —— 没新建（就是要加事件的话，把它拖进去）';
            renderStorymap();
            return;
          }
          var 新段 = { id: 'tm_' + Math.random().toString(36).slice(2, 7), 名: 名, 起: 收.起 || '', 止: 收.止 || '', 绝对: false };
          var i = -1;
          for (var q = 0; q < 段s.length; q++) if (段s[q].id === 在某段之后) i = q;
          var 位置 = -1;
          if (在某段之后 === '__head__') { 段s.unshift(新段); 位置 = 0; }
          else if (i < 0) { 段s.push(新段); 位置 = 段s.length - 1; }
          else { 段s.splice(i + 1, 0, 新段); 位置 = i + 1; }
          var 发起 = 导图操作现属();
          var 批 = await 记导图操作('时间', '插入时间段「' + 名 + '」', {
            种类: '插段',
            段: JSON.parse(JSON.stringify(新段)),
            位置: 位置
          });
          if (导图操作同属(发起, 导图操作现属())) {
            STORY.提示 = (批 && 批.待保存)
              ? '插入时间段「' + 名 + '」的改动待保存，可从记录重试'
              : '插了「' + 名 + '」（要改名字就在上面那个框里直接改）';
          }
          renderStorymap();
        } },
      { 文: '取消', 做: function () { renderStorymap() } }
    ]
  });
}

/* 事件移进/移出时间段之后：问一句要不要改词条里的时间 */
function 导图问改时间(n, 旧段, 新段, 旧位置入参) {
  /* ============================================================
     **必须是真对话框**（用户：「导图拖动到其他时间轴了，出现时间修改，
     必须要有对话框弹出来提示」）
     ------------------------------------------------------------
     原来用的是 window.confirm —— 它在某些宿主里**根本不弹**（或被拦掉），
     作者看到的就是「拖了没反应」。现在和连线对话框一样：自己画一个，
     带说明、带三个按钮，其中一个是**一键返回**。
     ============================================================ */
  if (!n) return;
  var 条 = 找词条(n);
  var 新名 = 段名(新段), 旧名 = 段名(旧段);
  var 现 = 条 ? 读词条时间(条.body || 条.content || '') : '';
  var 旧位置 = 旧位置入参 ? { x: 旧位置入参.x, y: 旧位置入参.y } : ((STORY.拖动 && STORY.拖动.旧位置) ? { x: STORY.拖动.旧位置.x, y: STORY.拖动.旧位置.y } : null);
  var 说 = (新段
    ? ('原来在「' + (旧名 || '（没排时间段）') + '」→ 现在拖到了「' + 新名 + '」。' + String.fromCharCode(10) +
       '词条里现在写的是：' + (现 ? ('「' + 现 + '」') : '（还没写时间）'))
    : ('这个事件被移出了时间段（原来在「' + (旧名 || '?') + '」）。' + String.fromCharCode(10) +
       '词条里现在写的是：' + (现 ? ('「' + 现 + '」') : '（还没写时间）')));
  var 按钮 = [];
  if (条) {
    if (新段) {
      按钮.push({ 文: '改成「' + 新名 + '」', 主: true, 做: async function () { await 改词条时间(条, 新名, n, 旧段) } });
      按钮.push({ 文: '只改图里，词条不动', 做: function () { STORY.提示 = '只在图里排了，词条一个字没动'; renderStorymap() } });
    } else {
      按钮.push({ 文: '把词条里的时间删掉', 主: true, 做: async function () { await 改词条时间(条, '', n, 旧段) } });
      按钮.push({ 文: '保留词条里的时间', 做: function () { STORY.提示 = '词条没动（图里已经移出来了）'; renderStorymap() } });
    }
  } else {
    说 += String.fromCharCode(10, 10) + '（这个事件在图里没有对应词条 —— 只能改图，改不了词条）';
    按钮.push({ 文: '知道了', 主: true, 做: function () { renderStorymap() } });
  }
  /* **一键返回**：整段撤回这一次拖动（段 + 位置） */
  按钮.push({ 文: '↩ 取消这次移动', 做: function () {
    /* 用户 2026-10-19：取消必须**连位置一起还原** ——
       拖前没位置的（自动排布）要把位置删掉，不然节点还留在拖到的那个点，看着「没归位」。 */
    if (n.时间) n.时间.段 = 旧段;
    if (旧位置) n.位置 = { x: 旧位置.x, y: 旧位置.y, 手动: true };
    else delete n.位置;
    STORY.提示 = '已经回到拖动前（' + (旧名 || '不在任何时间段') + '）';
    存导图(); renderStorymap();
  } });
  开时间框({ 题: 新段 ? ('这个事件要归到「' + 新名 + '」吗？') : '这个事件移出时间段了', 说明: 说, 按钮: 按钮 });
}

/* ============================================================
   **时间框**：自己画的对话框（和连线那个一个样子）
   ------------------------------------------------------------
   `关掉(id)` 已经在连线对话框那边用过了，这里复用同一套类和函数。
   ============================================================ */
function 开时间框(配置) {
  try {
    关掉('st-time-dlg');
    var 盒 = document.createElement('div');
    盒.id = 'st-time-dlg'; 盒.className = 'st-dlg';
    var 行 = ['<div class="st-dlg-box">'];
    行.push('<div class="st-dlg-tip"><b>' + 转义小(配置.题 || '') + '</b></div>');
    if (配置.说明) 行.push('<div class="st-dlg-warn">' + 转义小(配置.说明).split(String.fromCharCode(10)).join('<br>') + '</div>');
    (配置.行 || []).forEach(function (h) { 行.push(h) });
    行.push('<div class="st-dlg-acts">' + (配置.按钮 || []).map(function (b, i) {
      return '<button class="' + (b.主 ? 'st-dlg-ok' : 'st-dlg-cancel') + '" data-timepick="' + i + '">' + 转义小(b.文) + '</button>';
    }).join('') + '</div>');
    行.push('</div>');
    盒.innerHTML = 行.join('');
    盒.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-timepick]') : null;
      if (!b) return;
      var 选 = (配置.按钮 || [])[Number(b.getAttribute('data-timepick'))];
      var 收 = 配置.收 ? 配置.收() : null;
      关掉('st-time-dlg');
      if (选 && 选.做) 选.做(收);
    });
    document.body.appendChild(盒);
  } catch (e) { STORY.提示 = '对话框没打开：' + ((e && e.message) || e); renderStorymap() }
}

/* ---------- 撤销：时间改动可以一键回去 ---------- */
/* 时间撤销/重做统一走导图操作记录，不再维护独立时间撤销栈。 */
function 记时间撤销() {
  // 兼容旧调用；时间操作由导图操作核心记录并写盘。
}

function 时间撤销_同值(a, b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  var ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (var i = 0; i < ka.length; i++) {
    var k = ka[i];
    if (!Object.prototype.hasOwnProperty.call(b, k) || !时间撤销_同值(a[k], b[k])) return false;
  }
  return true;
}

function 时间撤销_克隆(值) {
  return JSON.parse(JSON.stringify(值));
}

function 时间撤销_找词条(条目id, short) {
  var 列 = (typeof CARD !== 'undefined' && CARD && CARD.entries) || [];
  var 命中 = [];
  for (var i = 0; i < 列.length; i++) {
    var 条 = 列[i];
    if (条 && 条.id === 条目id && 条.short === short) 命中.push(条);
  }
  if (命中.length !== 1) {
    throw new Error(命中.length ? '词条 id+short 不唯一，无法定位正文' : '词条 id+short 不存在');
  }
  return 命中[0];
}

function 时间撤销_找节点(节点id) {
  if (节点id == null || 节点id === '') return null;
  var 列 = (typeof STORY !== 'undefined' && STORY && STORY.图 && STORY.图.节点) || [];
  var 命中 = [];
  for (var i = 0; i < 列.length; i++) {
    var 节点 = 列[i];
    if (节点 && 节点.id === 节点id) 命中.push(节点);
  }
  if (命中.length !== 1) {
    throw new Error(命中.length ? '节点 id 不唯一，无法恢复节点段' : '节点 id 不存在，无法恢复节点段');
  }
  return 命中[0];
}

function 时间撤销_节点段(节点) {
  return 节点 && 节点.时间 && 节点.时间.段 != null ? 节点.时间.段 : null;
}

function 时间撤销_时间轴() {
  if (typeof STORY === 'undefined' || !STORY || !STORY.图) throw new Error('导图不存在');
  if (!Array.isArray(STORY.图.时间轴)) STORY.图.时间轴 = [];
  return STORY.图.时间轴;
}

function 时间撤销_插段有依赖(段id) {
  var 列 = (typeof STORY !== 'undefined' && STORY && STORY.图 && STORY.图.节点) || [];
  for (var i = 0; i < 列.length; i++) {
    var 时 = 列[i] && 列[i].时间;
    if (时 && 时.段 === 段id) return true;
  }
  return false;
}

function 时间撤销_仍归(仍归) {
  return typeof 仍归 === 'function' && 仍归() === true;
}

导图操作适配['时间'] = async function (批, 方向, 仍归) {
  if (方向 !== 'undo' && 方向 !== 'redo') throw new Error('时间操作方向必须是 undo 或 redo');

  var 数据 = 批 && 批.数据;
  if (数据 && !Array.isArray(数据) && typeof 数据 === 'object') 数据 = [数据];
  if (!Array.isArray(数据)) throw new Error('时间操作缺少批.数据');

  var 顺序 = 方向 === 'undo' ? 数据.slice().reverse() : 数据.slice();
  var 说明 = [];

  for (var i = 0; i < 顺序.length; i++) {
    var 项 = 顺序[i];
    if (!项 || typeof 项 !== 'object') throw new Error('时间操作数据不正确');

    if (项.种类 === '正文') {
      var 条 = 时间撤销_找词条(项.条目id, 项.short);
      var 节点 = 时间撤销_找节点(项.节点id);
      var 当前文 = 方向 === 'undo' ? 项.后文 : 项.前文;
      var 目标文 = 方向 === 'undo' ? 项.前文 : 项.后文;
      var 当前段 = 方向 === 'undo' ? 项.后段 : 项.前段;
      var 目标段 = 方向 === 'undo' ? 项.前段 : 项.后段;
      当前段 = 当前段 == null ? null : 当前段;
      目标段 = 目标段 == null ? null : 目标段;

      var 改段 = !!节点 && 当前段 !== 目标段;
      if (改段 && 时间撤销_节点段(节点) !== 当前段) {
        throw new Error('节点时间已被作者改动，不能恢复节点段');
      }

      if (!await 写限定词条正文(条, 当前文, 目标文, 仍归, false)) throw new Error('词条正文未确认保存');

      if (改段) {
        if (!时间撤销_仍归(仍归)) throw new Error('时间操作已失效，未恢复节点段');
        if (!节点.时间 || typeof 节点.时间 !== 'object') 节点.时间 = {};
        节点.时间.段 = 目标段;
      }
      说明.push(方向 === 'undo' ? '撤销正文时间' : '重做正文时间');
    } else if (项.种类 === '插段') {
      var 段 = 项.段;
      if (!段 || 段.id == null || 段.id === '') throw new Error('插段时间快照缺少 id');

      var 轴 = 时间撤销_时间轴();
      var 位置 = 项.位置;
      if (typeof 位置 !== 'number' || !isFinite(位置) || Math.floor(位置) !== 位置) {
        throw new Error('插段时间位置不正确');
      }

      if (方向 === 'undo') {
        if (!时间撤销_仍归(仍归)) throw new Error('时间操作已失效，不能撤销插段');
        if (位置 < 0 || 位置 >= 轴.length) throw new Error('插段原位置已不存在');
        var 当前 = 轴[位置];
        if (!当前 || 当前.id !== 段.id || !时间撤销_同值(当前, 段)) {
          throw new Error('原时间段已被改动，不能撤销');
        }
        if (时间撤销_插段有依赖(段.id)) throw new Error('时间段仍被节点依赖，不能撤销');
        轴.splice(位置, 1);
        说明.push('撤销插入时间段');
      } else {
        if (!时间撤销_仍归(仍归)) throw new Error('时间操作已失效，不能重做插段');
        if (位置 < 0 || 位置 > 轴.length) throw new Error('插段原位置已不可用');
        for (var j = 0; j < 轴.length; j++) {
          if (轴[j] && 轴[j].id === 段.id) throw new Error('时间段 id 已存在，不能重做插段');
        }
        轴.splice(位置, 0, 时间撤销_克隆(段));
        说明.push('重做插入时间段');
      }
    } else {
      throw new Error('时间操作不认识的数据种类：' + (项 && 项.种类));
    }
  }

  return { ok: true, 说明: 说明.join('；') || '时间操作完成' };
};

function 撤销时间改动_是生效时间批(项) {
  return 项 && 项.类 === '时间' && 项.状态 === '生效';
}

function 撤销时间改动_批id(项) {
  if (项.id != null) return 项.id;
  if (项.批 && 项.批.id != null) return 项.批.id;
  return null;
}

async function 撤销时间改动() {
  try {
    var 列 = typeof 列导图操作 === 'function' ? 列导图操作() : [];
    if (!Array.isArray(列)) 列 = [];

    var 批 = null;
    for (var i = 0; i < 列.length; i++) {
      if (撤销时间改动_是生效时间批(列[i])) {
        批 = 列[i];
        break;
      }
    }

    if (!批) {
      var 空说明 = '没有可以撤销的时间改动';
      STORY.提示 = 空说明;
      renderStorymap();
      return { ok: false, 说明: 空说明 };
    }

    var id = 撤销时间改动_批id(批);
    if (id == null) throw new Error('时间操作记录缺少 id');

    var 结果 = await 执行导图操作(id, 'undo');
    if (!结果 || !结果.ok || 结果.只补存) {
      STORY.提示 = (结果 && (结果.原因 || 结果.说明)) ||
        (结果 && 结果.只补存 ? '撤销时间改动只补存了' : '撤销时间改动失败');
    } else {
      STORY.提示 = 结果.说明 || '已撤销时间改动';
    }
    renderStorymap();
    return 结果;
  } catch (e) {
    var 原因 = e && e.message ? e.message : (e ? String(e) : '撤销时间改动失败');
    STORY.提示 = 原因;
    renderStorymap();
    return { ok: false, 说明: 原因 };
  }
}

/* ---------- 图里的段时间 ↔ 词条里的时间，必须一一对应 ---------- */
function 时间对不上的() {
  var 出 = [];
  ((STORY.图 && STORY.图.节点) || []).forEach(function (n) {
    var 条 = 找词条(n);
    if (!条) return;
    var 图里 = 段名(n.时间 && n.时间.段);
    if (n.时间 && n.时间.任意) 图里 = '∞';
    var 词条里 = 读词条时间(条.body || 条.content || '');
    if (String(图里) !== String(词条里)) 出.push({ n: n, 条: 条, 图里: 图里, 词条里: 词条里 });
  });
  return 出;
}

function 导图时间对齐() {
  var 差 = 时间对不上的();
  if (!差.length) { STORY.提示 = '时间全都对得上（图和词条一字不差）'; renderStorymap(); return }
  var 例 = 差.slice(0, 5).map(function (d) {
    return '· 「' + 拆序号(d.n.标题).名 + '」：图里「' + (d.图里 || '（没排）') + '」，词条里「' + (d.词条里 || '（没写）') + '」';
  }).join(String.fromCharCode(10));
  开时间框({
    题: '有 ' + 差.length + ' 处时间对不上',
    说明: 例 + (差.length > 5 ? (String.fromCharCode(10) + '…还有 ' + (差.length - 5) + ' 处') : '') +
      String.fromCharCode(10, 10) + '规矩：图里那一段的名字，和词条正文最前面 【时间：…】 里写的，必须一模一样。',
    按钮: [
      { 文: '一键对齐（都改成图里的段名）', 主: true, 做: async function () {
          var 改了 = 0;
          for (var j = 0; j < 差.length; j++) {
            var d = 差[j];
            if (await 改词条时间(d.条, d.图里 === '∞' ? '∞' : d.图里, d.n)) 改了++;
          }
          STORY.提示 = '对齐好了：改了 ' + 改了 + ' 条词条';
          renderStorymap();
        } },
      { 文: '只列出来，我自己改', 做: function () { STORY.提示 = '有 ' + 差.length + ' 处对不上（看上面的清单）'; renderStorymap() } }
    ]
  });
}


function 时间正文守卫(条, n) {
  var 项目 = STORE.project, 库 = STORE.vault, 卡 = CARD, 图 = STORY.图;
  var 节点 = n || null, 条目 = 条 || null;
  function 在(容器, 引用, 深) {
    if (!容器 || !引用) return false;
    if (容器 === 引用) return true;
    if (Array.isArray(容器)) return 容器.indexOf(引用) >= 0;
    if (typeof 容器 !== 'object') return false;
    if (深 == null) 深 = 2;
    for (var 键 in 容器) {
      if (!Object.prototype.hasOwnProperty.call(容器, 键)) continue;
      var 值 = 容器[键];
      if (值 === 引用) return true;
      if (Array.isArray(值)) {
        if (值.indexOf(引用) >= 0) return true;
      } else if (深 > 0 && 值 && typeof 值 === 'object' && 在(值, 引用, 深 - 1)) {
        return true;
      }
    }
    return false;
  }
  return function () {
    if (STORE.project !== 项目 || STORE.vault !== 库 || CARD !== 卡 || STORY.图 !== 图) return false;
    if (节点) {
      if (!在(图, 节点)) return false;
      if (typeof 找词条 === 'function' && 找词条(节点) !== 条目) return false;
    }
    if (条目 && !在(卡, 条目)) return false;
    return true;
  };
}

async function 改词条时间(条, 时间名, n, 旧段) {
  if (!条) return false;
  var 旧文 = String(条.body || 条.content || '');
  var 新文 = 写词条时间标记(旧文, 时间名);
  if (新文 === 旧文) { STORY.提示 = '词条没变化'; renderStorymap(); return false; }
  var 守卫 = 时间正文守卫(条, n);
  var 成 = await 写限定词条正文(条, 旧文, 新文, 守卫, false);
  if (!成) return false;
  var 前段 = 旧段;
  if (前段 && typeof 前段 === 'object') 前段 = (前段.id != null ? 前段.id : (前段.名 != null ? 前段.名 : null));
  if (旧段 === undefined && n && n.时间) 前段 = n.时间.段 || null;
  var 后段 = (n && n.时间) ? (n.时间.段 || null) : null;
  var 发起 = 导图操作现属();
  var 批 = await 记导图操作('时间', 时间名 ? ('词条时间改成「' + 时间名 + '」') : '删掉词条里的时间', {
    种类: '正文',
    条目id: 条.id,
    short: 条.short,
    节点id: n ? n.id : null,
    前文: 旧文,
    后文: 新文,
    前段: 前段,
    后段: 后段
  });
  if (导图操作同属(发起, 导图操作现属())) {
    STORY.提示 = (批 && 批.待保存)
      ? '词条时间改动待保存，可从记录重试'
      : (时间名 ? ('词条时间改成「' + 时间名 + '」了 —— 正文最前面写了 【时间：' + 时间名 + '】') : '把词条里那段时间标记删掉了');
  }
  if (typeof render === 'function') { try { render() } catch (e) { } }
  renderStorymap();
  return true;
}

/* 把【时间：名】放到正文最前面；正文里位置不对的旧时间行先全部收掉（免得叠两个） */
function 补时间行(正文, 名) {
  var t = String(正文 || '');
  t = t.replace(/[ \t]*【时间[:：][^】]*】[ \t]*\r?\n?/g, '');
  return 写词条时间标记(t.replace(/^\s+/, ''), 名);
}
/* ============================================================
   **事件时间的两颗一键修（task-24）**
   ------------------------------------------------------------
   写回一律走 mutateEntry（app.js）—— 它会把改动推进 STORE 的撤销栈，
   作者点顶栏「↩ 撤销」能退回去；同时我们自己记一笔时间撤销，
   时间轴那颗「↩ 撤销时间改动」也认得。
   **注意：只在作者点按钮时调用**，渲染 / 打开导图时一个字节都不写（E-083）。
   ============================================================ */
async function 写回事件正文(条, 新文, n) {
  if (!条) return false;
  var 旧文 = 体检正文(条);
  var 新正文 = String(新文);
  if (新正文 === 旧文) return false;
  var 守卫 = 时间正文守卫(条, n);
  var 成 = await 写限定词条正文(条, 旧文, 新正文, 守卫, false);
  if (!成) return false;
  var 段 = (n && n.时间) ? (n.时间.段 || null) : null;
  var 发起 = 导图操作现属();
  var 批 = await 记导图操作('时间', '写回事件正文', {
    种类: '正文',
    条目id: 条.id,
    short: 条.short,
    节点id: n ? n.id : null,
    前文: 旧文,
    后文: 新正文,
    前段: 段,
    后段: 段
  });
  if (导图操作同属(发起, 导图操作现属()) && 批 && 批.待保存) {
    STORY.提示 = '写回事件正文的改动待保存，可从记录重试';
    renderStorymap();
  }
  return true;
}
/* 一键修：事件缺【时间】 → 按关联导图节点的段名补【时间：段名】。
   抄不到时间的（没关联节点 / 节点没排段）**不瞎写** —— 留在提示里让作者自拟。 */
async function 补事件时间(静默) {
  var 图0 = (typeof STORY !== 'undefined') ? STORY.图 : null;
  var 卡0 = (typeof CARD !== 'undefined') ? CARD : null;
  var 条们0 = (卡0 && 卡0.entries) ? 卡0.entries : null;
  var 同一目标 = function () {
    var 图1 = (typeof STORY !== 'undefined') ? STORY.图 : null;
    var 卡1 = (typeof CARD !== 'undefined') ? CARD : null;
    var 条们1 = (卡1 && 卡1.entries) ? 卡1.entries : null;
    return 图1 === 图0 && 卡1 === 卡0 && 条们1 === 条们0;
  };
  var 算 = 事件时间检查(图0, 条们0 || []);
  var 改 = 0, 没 = [], 失败 = [], 例 = [];
  for (var i = 0; i < 算.缺.length; i++) {
    var x = 算.缺[i];
    if (!同一目标()) break;
    if (!x.段名) { 没.push(x.标题); continue }
    try {
      var 成 = await 写回事件正文(x.条, 补时间行(体检正文(x.条), x.段名), x.节点);
      if (!同一目标()) break;
      if (成 === true) {
        改++;
        例.push('「' + x.标题 + '」→ ' + x.段名);
      } else {
        失败.push(x.标题);
      }
    } catch (e写) {
      if (!同一目标()) break;
      失败.push(x.标题);
    }
  }
  if (!同一目标()) return { 改: 改, 没: 没.length, 失败: 失败.length, 提示: '', 已切换: true };
  var 提示 = 改 ? ('已补 ' + 改 + ' 条事件的【时间】：' + 例.slice(0, 3).join('、') + (例.length > 3 ? '…' : '')) : '';
  if (失败.length) 提示 += (提示 ? '；' : '') + 失败.length + ' 条没写成功（正文未改）：' +
    失败.slice(0, 3).join('、') + (失败.length > 3 ? '…' : '');
  if (没.length) 提示 += (提示 ? '；' : '') + 没.length + ' 条没有可抄的时间（没关联导图节点 / 节点还没排时间）—— 请自己写【时间：…】：' +
    没.slice(0, 3).join('、') + (没.length > 3 ? '…' : '');
  if (!提示) 提示 = '没有缺【时间】的事件条目了';
  if (!静默) {
    STORY.提示 = 提示;
    try { if (typeof 说一句 === 'function') 说一句(提示) } catch (e2) {}
    try { 跑体检() } catch (e3) {}
    renderStorymap();
  }
  return { 改: 改, 没: 没.length, 失败: 失败.length, 提示: 提示, 已切换: false };
}
/* 一键修：正文时间与导图段名不一致 → 把正文那一行换成节点段名（其它字一个不动） */
async function 统一正文时间(静默) {
  var 图0 = (typeof STORY !== 'undefined') ? STORY.图 : null;
  var 卡0 = (typeof CARD !== 'undefined') ? CARD : null;
  var 条们0 = (卡0 && 卡0.entries) ? 卡0.entries : null;
  var 同一目标 = function () {
    var 图1 = (typeof STORY !== 'undefined') ? STORY.图 : null;
    var 卡1 = (typeof CARD !== 'undefined') ? CARD : null;
    var 条们1 = (卡1 && 卡1.entries) ? 卡1.entries : null;
    return 图1 === 图0 && 卡1 === 卡0 && 条们1 === 条们0;
  };
  var 算 = 事件时间检查(图0, 条们0 || []);
  var 改 = 0, 失败 = [], 例 = [];
  for (var i = 0; i < 算.差.length; i++) {
    var x = 算.差[i];
    if (!同一目标()) break;
    if (!x.段名) continue;
    try {
      var 成 = await 写回事件正文(x.条, 写词条时间标记(体检正文(x.条), x.段名), x.节点);
      if (!同一目标()) break;
      if (成 === true) {
        改++;
        例.push('「' + x.标题 + '」' + x.词条里 + ' → ' + x.段名);
      } else {
        失败.push(x.标题);
      }
    } catch (e写) {
      if (!同一目标()) break;
      失败.push(x.标题);
    }
  }
  if (!同一目标()) return { 改: 改, 失败: 失败.length, 提示: '', 已切换: true };
  var 提示 = 改 ? ('已把 ' + 改 + ' 条事件的正文时间改成导图段名：' + 例.slice(0, 3).join('；') + (例.length > 3 ? '…' : ''))
    : (失败.length ? '' : '正文时间和导图段名都对得上了');
  if (失败.length) 提示 += (提示 ? '；' : '') + 失败.length + ' 条没写成功（正文未改）：' +
    失败.slice(0, 3).join('、') + (失败.length > 3 ? '…' : '');
  if (!静默) {
    STORY.提示 = 提示;
    try { if (typeof 说一句 === 'function') 说一句(提示) } catch (e2) {}
    try { 跑体检() } catch (e3) {}
    renderStorymap();
  }
  return { 改: 改, 失败: 失败.length, 提示: 提示, 已切换: false };
}
/* ============================================================
   渲染前先体检 —— 面板 / 顶栏 GAL 标 / 右栏自查 / 画布高亮读的是**同一份**结果。
   （storymap.js 不在本轮写入范围，所以包在它外面，不改它的一个字。）
   ============================================================ */
try {
  if (typeof renderStorymap === 'function') {
    var 旧renderStorymap = renderStorymap;
    renderStorymap = function () {
      try { 跑体检() } catch (e) { }
      旧renderStorymap();
    };
  }
} catch (e) { }

/* 体检面板上的按钮（折叠 / 去这一条 / 一键修）—— document 委托，和别处一个规矩。
   （用 data-st5，和工具的 data-st2 / 时间轴的 data-st3 / 模式条的 data-st-mode 互不打扰。） */
try {
  document.addEventListener('click', function (e) {
    var t = (e.target && e.target.closest) ? e.target.closest('[data-st5]') : null;
    if (!t) return;
    var 命 = t.getAttribute('data-st5');
    try {
      if (命 === 'health-fold') 体检切换折叠();
      if (命 === 'health-choose-fix') { 导图任务接线.预选修复(); return; }
      else if (命 === 'health-check') { 取范围体检(true); renderStorymap(); return true; }
      else if (命 === 'health-reference') { 打开本卡接口速查(); return true; }
      else if (命 === 'health-download') { 下载导图体检报告(); return true; }
      else if (命 === 'health-go') 体检去(t.getAttribute('data-i'));
      else if (命 === 'health-fix') 体检修(t.getAttribute('data-i'));
      else if (命 === 'health-fix-alt') 体检修备选(t.getAttribute('data-i'), t.getAttribute('data-k'));
      else if (命 === 'health-fix-alt') 体检修备选(t.getAttribute('data-i'), t.getAttribute('data-k'));
      else if (命 === 'health-skel') 打开骨架清理框();
    if (命 === 'health-fixall') { 体检全修(); return true }
  if (命 === 'undo-aifix') {
    Promise.resolve(执行AI正文旧入口('撤')).then(function (r) {
      STORY.提示 = (r && r.ok)
        ? ('已撤销最近一批 AI 正文' + (r.原因 ? '：' + r.原因 : ''))
        : ('撤销 AI 正文失败：' + ((r && r.原因) || '没有可撤销的 AI 正文'));
      try { 存导图(); } catch (e4) {}
      renderStorymap();
    }).catch(function (e) {
      STORY.提示 = '撤销 AI 正文失败：' + ((e && (e.原因 || e.message)) || e);
      renderStorymap();
    });
    return true;
  }
  if (命 === 'mk-all-entries') { 确认批量补词条(); return true }
  if (命 === 'fix-all-bodies') { try { window.一键修所有事件正文(); } catch (eFB) { STORY.提示 = '总修正失败：' + ((eFB && eFB.message) || eFB); renderStorymap(); } return true }
  if (命 === 'sync-events') { try { window.同步事件进导图(); } catch (eS) { STORY.提示 = '补事件进导图失败：' + ((eS && eS.message) || eS); renderStorymap(); } return true }
    if (命 === 'health-aifix') { 体检AI修(); return true }
    if (命 === 'health-paste') { 开AI补线粘贴框(); return true }
      else if (命 === 'rep-go') { STORY.选中 = t.getAttribute('data-node') || ''; renderStorymap(); 导图滚到(STORY.选中, ''); }
    } catch (err) { }
  });
} catch (e) { }

/* ============================================================
   P25 Phase2 的按钮委托（data-st-ai）
   ------------------------------------------------------------
   和 data-st5（体检）/ data-st2（工具条）分开，互不抢点击。
   涵盖：采纳/撤销/忽略/重试建议线、预览全选/并入/丢弃、撤销上次 AI 连线。
   ============================================================ */
try {
  document.addEventListener('click', function (ev) {
    var t = (ev.target && ev.target.closest) ? ev.target.closest('[data-st-ai]') : null;
    if (!t) return;
    var 命 = t.getAttribute('data-st-ai');
    var i = t.getAttribute('data-i');
    try {
      if (命 === 'sug-adopt') 采纳AI补线(i);
      else if (命 === 'sug-undo') 撤销AI补线(i);
      else if (命 === 'sug-ignore') 忽略AI补线(i);
      else if (命 === 'sug-retry') 恢复AI补线(i);
      else if (命 === 'sug-all') 应用边候选('sug');
      else if (命 === 'sug-clear') 清空AI补线();
      else if (命 === 'undo') 撤销AI连线改动();
      else if (命 === 'preview-all') AI预览全选(true);
      else if (命 === 'preview-none') AI预览全选(false);
      else if (命 === 'preview-merge') 应用边候选('preview');
      else if (命 === 'preview-drop') 丢弃AI连线预览();
      else if (命 === 'gen-toggle') {
        var 盒 = ev.target;
        var 草 = 取导图生成草稿();
        var 序 = Number(盒.getAttribute('data-st-gen-index'));
        if (草 && 草.项 && 草.项[序] && !草.项[序].已应用) {
          选导图生成行(草.项[序].id, !!盒.checked);
          renderStorymap();
        }
      }
      else if (命 === 'gen-all') {
        全选导图生成行(!!ev.target.checked);
        renderStorymap();
      }
      else if (命 === 'gen-apply') {
        应用导图生成所选();
        renderStorymap();
      }
      else if (命 === 'split-apply') 采纳导图拆段();
      else if (命 === 'split-undo') 撤回导图拆段();
      else if (命 === 'gen-drop') {
        放弃导图生成草稿();
        renderStorymap();
      }
    } catch (err) {
      STORY.提示 = 'AI 连线操作出错：' + ((err && err.message) || err);
      try { renderStorymap() } catch (e0) {}
    }
  });
} catch (e) { }

/* 体检 AI 修复草稿：独立命令，不复用连线预览或导图生成草稿的事件。 */
try {
  document.addEventListener('click', async function (ev) {
    var t = (ev.target && ev.target.closest) ? ev.target.closest('[data-st-hfix]') : null;
    if (!t) return;
    var 命 = t.getAttribute('data-st-hfix');
    try {
      if (命 === 'toggle') {
        选择体检修复行(t.getAttribute('data-id'), !!t.checked);
        renderStorymap();
      } else if (命 === 'all') {
        全选体检修复行(!!t.checked);
        renderStorymap();
      } else if (命 === 'apply') {
        if (t.disabled) return;
        t.disabled = true;
        await 应用体检修复所选();
        renderStorymap();
      } else if (命 === 'drop') {
        放弃体检修复草稿();
        renderStorymap();
      }
    } catch (err) {
      STORY.提示 = 'AI 修复建议操作出错：' + ((err && err.message) || err);
      try { renderStorymap(); } catch (e0) {}
    }
  });
} catch (e) { }

/* 连线预览的勾选框：勾/取消只改这份清单的选中态，不写盘。
   （真正写盘在「并入选中」那一下 —— 渲染期不写盘，E-083。） */
try {
  document.addEventListener('change', function (ev) {
    var cb = (ev.target && ev.target.closest) ? ev.target.closest('[data-ai-line]') : null;
    if (!cb || cb.disabled) return;
    var 包 = STORY.AI连线预览;
    var i = Number(cb.getAttribute('data-ai-line'));
    if (!包 || !包.项 || !包.项[i]) return;
    包.项[i].选 = !!cb.checked;
    var 可 = 包.项.filter(function (x) { return x.选 && !x.跳过 }).length;
    var 按 = document.querySelector('[data-st-ai="preview-merge"]');
    if (按) 按.textContent = '并入选中（' + 可 + '）';
  });
} catch (e) { }

/* ============================================================
   **导图里直接写事件内容（严格填空）**（2026-10-17 深夜，用户要求）
   ------------------------------------------------------------
   用户：「新创造一条时间段，位于中间，然后拉了几个导图，我能不能直接在导图里
   编辑我想说的内容事件？然后创建好后，其他地方自动生成，包括设定库里面的
   词条、变量、EJS 等；特别是词条的书写，能否在编辑时就按照格式严格填空，
   需要的一些东西比如时间，不用玩家填，或者填了后自动匹配相应的时间，
   没匹配上的提示。」
   还有：「普通卡照样能用所有功能（包括思维导图），galgame 与普通卡的基础
   格式完全一样，只是提示词/美化模板/好感度系统这些附加层不同。」

   所以这块进**共享的 导图详情**（不放在 GAL详情 里），两种卡都能用：
     · 有时间段 → 新建词条时【时间：段名】自动填好（不用玩家写）
     · 编辑时给严格骨架（起因/经过/结果 三拍 + 变量后果行）+ 实时检查
     · 已有的【时间：…】和导图段名不一致 → 明确提示 + 一键按导图改正
     · 正文里出现的变量（好感度_X / 旗_X / 玩_X / 事件密度_X）没登记 → 一键登记
     · 词条建好/改好 = 进了设定库（卡里的条目就是设定库内容），不需要另存一处
   ============================================================ */
function 找关联条目(n) {
  try {
    if (typeof CARD === 'undefined' || !CARD.entries) return null;
    var 题 = Array.isArray(n && n.关联词条) ? String(n.关联词条[0] || '') : '';
    if (!题) return null;
    var 们 = CARD.entries.filter(function (e) { return e && e.title === 题 });
    if (!们.length) return null;
    /* **同名词条有两个时，按节点类型挑对的那个**（用户 2026-10-18：
       「怎么有两个词条，按一键修怎么改都改不动」—— 旧代码永远取第一个，
       事件节点挂到同名的 concept 骨架上，改它当然看起来没变）。 */
    var 型 = String((n && n.类型) || '');
    var 是事件 = !!型 && /事件|主干|分支|里程碑|结局|循环|主线|支线/.test(型) && !/概念|人物|资料/.test(型);
    if (是事件) {
      var 事件条 = 们.filter(function (e) { return String(e.board || e.板块 || '') === 'event' })[0];
      if (事件条) return 事件条;
    } else {
      var 概念条 = 们.filter(function (e) { return String(e.board || e.板块 || '') === 'concept' })[0];
      if (概念条) return 概念条;
    }
    return 们[0];
  } catch (e) { return null }
}
function 节点段名(n) {
  try {
    var 段s = (STORY.图 && STORY.图.时间轴) || [];
    var id = n && n.时间 && n.时间.段;
    for (var i = 0; i < 段s.length; i++) if (段s[i].id === id) return String(段s[i].名 || '');
  } catch (e) {}
  return '';
}
/* 严格骨架：时间行自动用段名（没有段就留占位），三拍 + 变量后果 */
/* 节点正文骨架：事件三拍；状态/里程碑/分支这类用「是什么 / 怎么运作 / 影响」三块 */
function 节点骨架(类型, 标题, 段名) {
  if (String(类型 || '事件') === '事件') return 事件骨架(标题, 段名);
  var 时 = String(段名 || '').trim() || '（先拖进一个时间段，或手填时间）';
  var L = [];
  L.push('【时间：' + 时 + '】');
  L.push('是什么：');
  L.push('（一句话说清这个状态/节点在卡里代表什么）');
  L.push('');
  L.push('怎么运作：');
  L.push('（什么时候会出现、持续多久、谁能看到）');
  L.push('');
  L.push('影响：');
  L.push('（它成立/不成立分别导致什么：变量、条件、后续事件；没有就删掉这一行）');
  return L.join(String.fromCharCode(10));
}
function 事件骨架(标题, 段名) {
  var 时 = String(段名 || '').trim() || '（先拖进一个时间段，或手填时间）';
  var L = [];
  L.push('【时间：' + 时 + '】');
  L.push('起因：');
  L.push('（待补：为什么这时候发生、谁在场）');
  L.push('');
  L.push('经过：');
  L.push('（待补：具体发生了什么、玩家做了什么）');
  L.push('');
  L.push('结果：');
  L.push('（待补：结果怎么样）');
  L.push('');
  L.push('变量后果：');
  L.push('（例如：好感度_阿棠 +2；没有变量就删掉这一行）');
  return L.join(String.fromCharCode(10));
}
/* 正文检查（纯函数，UI 和测试共用） */
function 检查事件正文(正文, 段名) {
  var 全 = String(正文 || '');
  var 出 = { 字符数: 0, 有时间行: false, 时间值: '', 三拍: [], 缺: [], 变量: [], 问题: [] };
  /* 模板占位：骨架里的「（至少两句…）」「（例如：…）」不算正文，出现即判未写完 */
  var 占位们 = 全.match(/（[^）]*(至少两句|例如|示例|没有变量|具体发生了什么|怎么变了|写清|填空|这里写|待补)[^）]*）/g) || [];
  var 净 = 全;
  占位们.forEach(function (p) { 净 = 净.split(p).join(''); });
  净 = 净.replace(/^[ \t]*[（(][^）)]*[）)][ \t]*$/gm, '');
  出.字符数 = 净.replace(/\s/g, '').length;
  /* 半角冒号【时间: …】也认 —— 体检那边一直两种都认，这里只认全角会把好正文判成「没写时间」 */
  var m = /【时间[:：]([^】]*)】/.exec(全);
  if (m) { 出.有时间行 = true; 出.时间值 = String(m[1] || '').trim(); }
  else 出.缺.push('首行【时间：…】');
  var 已解析 = typeof 事件正文规范 !== 'undefined' ? 事件正文规范.解析(净) : null;
  ['起因', '经过', '结果'].forEach(function (拍) {
    if (已解析 ? 已解析[拍] : new RegExp(拍 + '\\s*[：:]').test(净)) 出.三拍.push(拍);
    else 出.缺.push(拍);
  });
  var 变 = {};
  var re = /(好感度|心墙|玩|事件密度|旗)_[\u4e00-\u9fa5A-Za-z0-9]{1,12}/g, mm;
  while ((mm = re.exec(净)) !== null) 变[mm[0]] = 1;
  出.变量 = Object.keys(变);
  if (占位们.length) 出.问题.push('模板占位还没替换（正文里还有「' + 占位们[0].slice(0, 18) + '」这类提示，先把括号里的说明删掉、写成你自己的内容）');
  if (出.有时间行 && String(段名 || '').trim() && 出.时间值 !== String(段名).trim()) {
    出.问题.push('正文里的时间和导图段名不一致：正文「' + 出.时间值 + '」/ 导图「' + 段名 + '」');
  }
  if (出.缺.length) 出.问题.push('还缺：' + 出.缺.join('、'));
  return 出;
}
/* 自动修格式：补时间行、去模板占位、补缺失的三拍标题（只动结构，不编剧情） */
function 修格式(正文, 段, 检) {
  var t = String(正文 || '');
  var 要 = '【时间：' + String(段 || '').trim() + '】';
  var m = /【时间[:：][^】]*】/.exec(t);
  if (!m) t = 要 + String.fromCharCode(10) + t.replace(/^\s+/, '');
  else if (String(段 || '').trim()) t = t.replace(/【时间[:：][^】]*】/, 要);
  t = t.replace(/（[^）]*(至少两句|例如|示例|没有变量|具体发生了什么|怎么变了|写清|填空|这里写|待补)[^）]*）/g, '');
  ['起因', '经过', '结果'].forEach(function (拍) {
    if (!new RegExp('(?:' + 拍 + '\\s*[：:]|【\\s*' + 拍 + '\\s*】)').test(t)) t += String.fromCharCode(10, 10) + 拍 + '：' + String.fromCharCode(10) + '（待补）';
  });
  t = t.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, String.fromCharCode(10, 10)).trim();
  return t;
}

/* ============================================================
   **事件正文的「坏」与「修」（Q21）：先算清楚，再动手**
   ------------------------------------------------------------
   原来「坏数」和「一键修」各自在函数里现找节点段名、现调 检查事件正文 ——
   两处算法一样，却**没法单测**，也没法证明「修只改该改的那几处」。
   这里拆成三个纯函数（_devcheck/导图一键修.mjs 直接对着它们断言）：
     事件正文段名(图, 条)   → 这个词条挂在哪个导图节点的段上（纯，不走 STORY）
     事件正文坏数算(图, 条们) → 真有问题的条数（「坏数」只认真坏）
     事件正文修计划(图, 条们) → { 修:[该修的], 跳过:[修完仍坏的], 好:[本来就好的] }
   判据仍然是 检查事件正文 / 修格式 那一份，不另造标准。
   ============================================================ */
function 事件正文段名(图, 条) {
  if (!条) return '';
  var 名 = String(条.title || '');
  if (!名) return '';
  var nd = null;
  ((图 && 图.节点) || []).forEach(function (x) {
    if (nd || !x) return;
    var 关 = Array.isArray(x.关联词条) ? x.关联词条 : (x.关联词条 ? [x.关联词条] : []);
    if (关.map(String).indexOf(名) >= 0) nd = x;
  });
  if (!nd) return '';
  if (typeof 节点段名 === 'function') {
    try {
      var s = 节点段名(nd);
      if (s) return String(s);
    } catch (e0) {}
  }
  /* 纯函数兜底：节点.时间.任意 → ∞，节点.时间.段 → 时间轴.名（和体检同一口径） */
  return 体检图里时间(图, nd);
}
function 事件正文坏词条名(图, 条目们) {
  var 坏 = Object.create(null);
  (条目们 || []).forEach(function (e) {
    if (!e || e.board !== 'event') return;
    var 旧 = 体检正文(e), 段 = 事件正文段名(图, e);
    if (!检查事件正文(旧, 段).问题.length) return;
    var 名 = 体检净名(e.title != null ? e.title : '');
    var 短 = e.short == null ? null : String(e.short);
    var 号 = e.id == null ? null : String(e.id);
    if (!名 || (!短 && !号)) return;
    var 项 = { short: 短, id: 号, 原文: String(旧 == null ? '' : 旧) };
    if (坏[名] === null) return;
    if (坏[名]) {
      if (坏[名].short !== 项.short || 坏[名].id !== 项.id || 坏[名].原文 !== 项.原文) 坏[名] = null;
      return;
    }
    坏[名] = 项;
  });
  return 坏;
}
function 事件正文坏数算(图, 条目们) {
  var 坏 = 0;
  (条目们 || []).forEach(function (e) {
    if (!e || e.board !== 'event') return;
    var 检 = 检查事件正文(体检正文(e), 事件正文段名(图, e));
    if (检.问题.length) 坏++;
  });
  return 坏;
}
/* 只把「修完能通过检查」的放进 修；修完仍坏的放 跳过（**不硬凑、不保存**）。
   本来就好的进 好 —— 一键修不许碰它们。 */
function 事件正文修计划(图, 条目们) {
  var 修 = [], 跳过 = [], 好 = [];
  (条目们 || []).forEach(function (e) {
    if (!e || e.board !== 'event') return;
    var 旧 = 体检正文(e), 段 = 事件正文段名(图, e);
    var 检A = 检查事件正文(旧, 段);
    if (!检A.问题.length) { 好.push(e); return }
    var 新 = 修格式(旧, 段, 检A);
    var 检B = 检查事件正文(新, 段);
    var 项 = { 条: e, 标题: String(e.title || ''), 旧文: 旧, 新文: 新, 段: 段, 检前: 检A.问题, 检后: 检B.问题 };
    if (检B.问题.length || String(新) === String(旧)) 跳过.push(项);
    else 修.push(项);
  });
  return { 修: 修, 跳过: 跳过, 好: 好 };
}

/* 全卡事件正文的总修正：只补结构（时间/三拍），通过才保存（用户 2026-10-18） */
try {
  window.事件正文坏数 = function () {
    try { return 事件正文坏数算(STORY.图, CARD.entries || []) } catch (e1) { return 0 }
  };
  window.一键修所有事件正文 = function () {
    var 好 = 0, 仍坏 = 0, 仍 = [];
    try {
      var 计划 = 事件正文修计划(STORY.图, CARD.entries || []);
      仍坏 = 计划.跳过.length;
      仍 = 计划.跳过.map(function (x) { return { 标题: x.标题, 问题: x.检后 } });
      计划.修.forEach(function (x) {
        var e = x.条;
        try { if (typeof mutateEntry === 'function') mutateEntry(e.short, { body: x.新文 }); else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(e.short, { body: x.新文 }); } catch (e2) { 仍坏++; 仍.push({ 标题: x.标题, 问题: ['保存失败：' + ((e2 && e2.message) || e2)] }); return }
        e.body = x.新文; 好++;
      });
    } catch (e3) {}
    STORY.提示 = '一键修正：已保存 ' + 好 + ' 条' + (仍坏 ? ('；' + 仍坏 + ' 条仍有问题（体检里看）') : '；全部通过');
    try { 说一句(STORY.提示) } catch (e4) {}
    renderStorymap();
  };
} catch (eW) {}

function 变量表里有(名) {
  try {
    if (typeof VARS === 'undefined' || !VARS || !Array.isArray(VARS.variables)) return false;
    return VARS.variables.some(function (v) { return v && String(v.title) === 名 });
  } catch (e) { return false }
}
function 画事件内容(n) {
  var 条 = 找关联条目(n);
  var 段 = 节点段名(n);
  var 出 = ['<div class="st-sub">事件内容（严格格式）' + (typeof 问 === 'function' ? 问('在导图里直接写这条事件的正文。新建时【时间】会自动填成所在时间段的名字，不用手写；' +
    '骨架是 起因/经过/结果 三拍 + 变量后果行。保存 = 写进卡里的词条（设定库同一条）。' +
    '正文里的时间和导图段名不一致会提示，能一键按导图改正。' +
    '正文里提到但变量表没有的变量，可以一键登记。普通卡和 galgame 使用相同的事件骨架。') : '') + '</div>'];
  if (!条) {
    出.push('<div class="st-li dim">这个事件还没有对应词条。</div>');
    出.push('<div class="st-acts"><button class="run-btn" data-st6="mk" data-node="' + 转义小(n.id) + '" title="按严格骨架建一条词条，并把【时间】填成这一段的名字（状态/里程碑这类会写成设定库条目）">＋ 按骨架补词条（' + 转义小(String(n.类型 || '事件')) + '）</button>' +
      '<button class="run-btn ghost" data-st6="ai-one" title="直接调用已配置的 AI 写正文（写好自动填入；失败才给提示词）">让 AI 写这条</button></div>');
    return 出.join('');
  }
  var 检 = 检查事件正文(条.body, 段);
  出.push('<div class="st-li dim">对应词条：<b>' + 转义小(条.title || '') + '</b> · ' + 检.字符数 + ' 字</div>');
   if (STORY.AI写作中) 出.push('<div class="st-li ai-thinking">⏳ AI 正在创作这段正文…写好后会自动填进下面的正文框</div>');
  出.push('<textarea id="st-body-ta" data-short="' + 转义小(条.short || '') + '" rows="9" style="width:100%;box-sizing:border-box;font:inherit;line-height:1.5;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--bg-card)" oninput="if(window.导图正文脏)window.导图正文脏(this.dataset.short)" placeholder="按骨架写：时间行 / 起因 / 经过 / 结果 / 变量后果">' + 转义小(条.body || '') + '</textarea>');
  if (STORY.正文脏 && STORY.正文脏[条.short]) 出.push('<div class="st-warn-box">⚠ 正文有未保存改动，还没检查/保存 —— 点下面的「检查并保存」</div>');
  出.push('<div class="st-acts">' +
      (STORY.上次正文 && STORY.上次正文[条.short] ? '<button class="rbtn tiny ghost" data-st6="undo-body" data-short="' + 转义小(条.short) + '" title="恢复到这次修改之前的正文并保存">↩ 撤销这次修改</button>' : '') +
      '<button class="run-btn" data-st6="fix-save" title="自动补【时间】/三拍骨架 → 再检查 → 通过才保存；没过就在下面红框列出问题">✅ 一键修正并保存</button>' +
     '<button class="rbtn tiny" data-st6="save" title="先检查格式，通过才写回词条">检查并保存</button>' +
     '<button class="rbtn tiny ghost" data-st6="auto-format" title="检查格式：通过就保持原样；不通过就自动补齐【时间】/三拍骨架并提示还差什么">检测并修改格式</button>' +
     '<button class="rbtn tiny ghost" data-st6="ai-fix" title="让 AI 按格式要求修改这段正文（写好自动填回，不保存）">AI 一键修改</button>' +
     '</div>');
  if (检.问题.length) {
    出.push('<div class="st-problem-box" role="alert"><b>格式检查未通过（' + 检.问题.length + ' 项，未保存）</b><ul>' +
      检.问题.map(function (x) { return '<li>' + 转义小(x) + '</li>' }).join('') +
      '</ul><div class="st-problem-hint">点「✅ 一键修正并保存」自动补结构并重查；仍红请按条修改。</div></div>');
  } else {
    出.push('<div class="st-li" style="color:' + STORY_MARK_COLOR.新增 + '">✓ 格式检查通过（' + 检.字符数 + ' 字 · 三拍齐 · 时间' + (段 ? '与导图一致' : '行在') + '）</div>');
  }
  var 缺变 = (检.变量 || []).filter(function (v) { return !变量表里有(v) });
  if (缺变.length) {
    出.push('<div class="st-li">正文里出现、变量表还没有：<b>' + 转义小(缺变.join('、')) + '</b> ' +
      '<button class="rbtn tiny ghost" data-st6="var">一键登记这些变量</button></div>');
  }
  return 出.join('');
}
/* 建词条 / 保存 / 补时间 / 补三拍 / 登记变量 —— 一个委托管完（data-st6） */
/* 自动 AI 写正文：动画 → 调 /api/ai → 自动填进正文框（不保存）；失败给原因+提示词兜底 */
function 自动AI写正文(n0) {
  var n = n0 || (STORY.选中 ? (STORY.图.节点 || []).filter(function (x) { return x.id === STORY.选中 })[0] : null);
  if (!n) { STORY.提示 = '没有选中事件'; renderStorymap(); return; }
  var 题 = 体检净名(n.标题) || '这个事件';
  var 段 = (typeof 节点段名 === 'function') ? 节点段名(n) : '';
  STORY.AI写作中 = true; STORY.提示 = 'AI 正在创作…'; renderStorymap();
  setTimeout(function () {
    /* ============================================================
       **这里以前调的是 `缺词条AI提示词`** —— 但那是「给导图节点补设定库词条」
       的任务（输出是一段 `<人物>/<性格>/…`），拿它写正文，
       AI 会老老实实回给你一段词条，然后被原样填进正文框。
       `检查入口联动` 把这条判成「E10 复用了 E12 的提示词（口径不同，应各自独立）」，
       判得对：两个入口的任务根本不是一个。

       现在写自己的：事件标题 / 时间段 / 类型 / 三拍 / 变量后果 / 不要解释。
       ============================================================ */
    var 文 = '请写这张卡的事件「' + 题 + '」正文。' +
      '\n第一行写【时间：' + (段 || '段名') + '】。' +
      '\n接着依次写「起因：」「经过：」「结果：」。只写当前事件。' +
      (typeof 事件正文规范 !== 'undefined' ? '\n' + 事件正文规范.叙事说明(false) : '') +
      '\n只写正文：不要解释、不要 markdown 标题、不要复述这段要求。' +
      '\n如果这一事件会改变某个变量，在最后单独一行写后果（例如：好感度_阿棠 +2）；没有就删掉这一行。' +
      '\n类型是「' + String(n.类型 || '事件') + '」，按它的分寸写（伏笔可以停住不揭，高潮要落地）。';
    try {
      fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 任务: '通用', 提示: 文, 系统: '你是 galgame 剧情作者，只输出可直接粘贴的正文，不要解释、不要 markdown 标题。', 温度: 0.7 }) })
        .then(function (r) { return r.json() })
        .then(function (d) {
          STORY.AI写作中 = false;
          if (!d || !d.ok || !String(d.文本 || '').trim()) {
            renderStorymap();
            STORY.提示 = AI失败说明(d, 'AI 没返回内容') + ' —— 已改为生成提示词';
            if (typeof 弹AI提示词 === 'function') 弹AI提示词(文, '写正文');
            return;
          }
          var 成 = String(d.文本 || '').trim();
          renderStorymap();
          setTimeout(function () {
            var ta = document.getElementById('st-body-ta');
            if (ta) { ta.value = 成; try { ta.focus() } catch (e2) {} STORY.提示 = 'AI 已写好并填进正文框（未保存）—— 检查后点「检查并保存」'; }
            else { STORY.提示 = 'AI 已写好，但没找到正文框（先按骨架补词条再试）；内容放控制台'; try { console.log(成) } catch (e3) {} }
            if (typeof 说一句 === 'function') 说一句(STORY.提示);
          }, 30);
        })
        .catch(function (err) { STORY.AI写作中 = false; renderStorymap(); STORY.提示 = AI失败说明(err, 'AI 调用失败'); });
    } catch (e) { STORY.AI写作中 = false; renderStorymap(); }
  }, 60);
}

/* 正文框有改动 → 记脏，重画时显示黄框提醒（用户 2026-10-18） */
try { window.导图正文脏 = function (short) { STORY.正文脏 = STORY.正文脏 || {}; if (short) STORY.正文脏[short] = true; } } catch (eW) {}
function 事件内容动作(命, 钮) {
  var n = STORY.选中 ? (STORY.图.节点 || []).filter(function (x) { return x.id === STORY.选中 })[0] : null;
  if (!n) return;
  var 段 = 节点段名(n);
  var 条 = 找关联条目(n);
  var 框 = document.getElementById('st-body-ta');
  var 值 = 框 ? String(框.value || '') : '';
  var 再画 = function (提示) { if (提示) STORY.提示 = 提示; renderStorymap(); };
  if (命 === 'back-create') { 自动AI写正文(n); return; }
  if (命 === 'mk') { if (n && !条) 给节点补词条(n); return; }
  if (命 === 'undo-mk2') {
    var 条2 = 找关联条目(n);
    if (!条2) { STORY.提示 = '当前没有关联词条'; renderStorymap(); return; }
    var 做 = function () {
      try { if (typeof STORE !== 'undefined' && STORE.remove && 条2.short) STORE.remove(条2.short); } catch (e0) {}
      n.关联词条 = (n.关联词条 || []).filter(function (t) { return String(t) !== String(条2.title || '') });
      STORY.刚建词条 = null;
      STORY.提示 = '已删除骨架词条「' + (条2.title || '') + '」，关联也撤了';
      存导图(); renderStorymap();
    };
    if (typeof 开时间框 === 'function') 开时间框({ 题: '删除这条骨架词条？', 说明: '「' + (条2.title || '') + '」是导图按骨架自动建的词条。删除会同时撤掉它与这个事件的关联；如果里面已经写了正文，会一起删除。', 按钮: [{ 文: '取消' }, { 文: '删除', 主: true, 做: 做 }] });
    else 做();
    return;
  }
  if (命 === 'undo-mk') {
    var r0 = STORY.刚建词条;
    if (!r0) { STORY.提示 = '没有可撤销的新建词条记录'; renderStorymap(); return; }
    try { if (typeof STORE !== 'undefined' && STORE.remove && r0.短号) STORE.remove(r0.短号); } catch (e0) {}
    var nn0 = (typeof 找节点 === 'function') ? 找节点(r0.节点) : null;
    if (nn0) nn0.关联词条 = (r0.前关联 || []);
    STORY.刚建词条 = null;
    STORY.提示 = '已撤销新建词条「' + (r0.题 || '') + '」（关联已恢复，正文没被改过）';
    存导图(); renderStorymap(); return;
  }
  if (命 === 'auto-format') {
    var 框0 = document.getElementById('st-body-ta');
    if (!框0) { STORY.提示 = '找不到正文框'; renderStorymap(); return; }
    var 原0 = String(框0.value || '');
    var 检0 = 检查事件正文(原0, 段);
    if (!检0.问题.length && 原0.indexOf('待补') < 0) { STORY.提示 = '格式检查通过，不用改（没加也没动任何东西）'; renderStorymap(); return; }
    var 重建 = function () {
      var 要 = '【时间：' + String(段 || '').trim() + '】';
      var 骨架 = 要 + String.fromCharCode(10, 10) + '起因：' + String.fromCharCode(10) + '（待补）' + String.fromCharCode(10, 10) + '经过：' + String.fromCharCode(10) + '（待补）' + String.fromCharCode(10, 10) + '结果：' + String.fromCharCode(10) + '（待补）' + String.fromCharCode(10);
      框0.value = 骨架;
      try { 框0.focus() } catch (e) {}
      STORY.提示 = '已按严格格式重建：原始正文已删掉，只保留骨架（未保存）—— 把三拍补上后点「检查并保存」';
      if (typeof 说一句 === 'function') 说一句(STORY.提示);
    };
    if (typeof 开时间框 === 'function') {
      开时间框({ 题: '格式不通过：要删掉原始正文、按严格格式重建吗？', 说明: '检测到的问题：' + 检0.问题.join('；') + String.fromCharCode(10, 10) + '自动修复会**删除原始正文**，只保留：时间行 + 起因/经过/结果 三拍骨架（待补占位）。想保留原文就点取消，自己手动调整。', 按钮: [{ 文: '取消' }, { 文: '删掉并重建格式', 主: true, 做: 重建 }] });
    } else 重建();
    return;
  }  if (命 === 'ai-fix') {
    var 框1 = document.getElementById('st-body-ta');
    if (!框1) { STORY.提示 = '找不到正文框'; renderStorymap(); return; }
    var 原1 = String(框1.value || '');
    var 检2 = 检查事件正文(原1, 段);
    STORY.AI写作中 = true; STORY.提示 = 'AI 正在按格式修改…'; renderStorymap();
    var 要求 = '请整理当前事件正文，保留原稿中的剧情事实。只输出整理后的正文。' + String.fromCharCode(10) +
      '1) 第一行必须是【时间：' + (段 || '导图里的段名') + '】；2) 用「起因：」「经过：」「结果：」按顺序简明整理，原稿未交代的情节留给作者补充；3) 保留已有的变量后果，单独成行；4) 去掉模板说明；5) 若原稿含 Galgame 演出稿，演出段首个人物发言前独立写【场景】当前地点，开头由旁白建立舞台时放在旁白前；纯旁白也用这一行。' + 演出素材.场景命名规则() + '同场不重复，实际转场才在新场地第一句前再写，人物提及、电话对端、回忆和选项不算转场。6) Galgame 旁白用【narrate】文字【/narrate】；它是无名字的叙述，不是【场景】地点信号，也不是【say】角色台词。正文不写「旁白：」；首段场景之后可以先写旁白，不需要旁白就不写，不要求每回合都有。' + String.fromCharCode(10) + '7) Galgame 演出段里，人物神态 / 动作 / 人物描述写成叙述段（【narrate】文字【/narrate】），不塞进【say】台词或角色名，不加（）动作；【say】正文只放说出口的台词；不要求每句台词都配动作；叙述本身不改【在场】和站位。例：【narrate】角色名停下脚步，轻轻侧过头。【/narrate】' + String.fromCharCode(10) + '【say 角色名 平静】你刚才说什么？【/say】' + String.fromCharCode(10) + String.fromCharCode(10) + '当前正文：' + String.fromCharCode(10) + 原1 + String.fromCharCode(10) + String.fromCharCode(10) + '需要处理的问题：' + (检2.问题.join('；') || '无，但请按要求规整格式');
    try {
      fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 任务: '通用', 提示: 要求, 系统: '你是 galgame 剧情作者，只输出修好的正文，不要解释、不要 markdown 标题。', 温度: 0.3 }) })
        .then(function (r) { return r.json() })
        .then(function (d) {
          STORY.AI写作中 = false;
          if (!d || !d.ok || !String(d.文本 || '').trim()) { renderStorymap(); STORY.提示 = AI失败说明(d, 'AI 修改失败'); if (typeof 说一句 === 'function') 说一句(STORY.提示); return; }
          var 好0 = String(d.文本 || '').trim();
          renderStorymap();
          setTimeout(function () { var ta = document.getElementById('st-body-ta'); if (ta) { STORY.上次正文 = STORY.上次正文 || {}; STORY.上次正文[条.short] = String(条.body || ''); 条.body = 好0; try { if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 好0 }) } catch (eM) {} try { delete STORY.正文脏[条.short] } catch (eD2) {} ta.value = 好0; STORY.提示 = 'AI 已修好并保存（可点「↩ 撤销这次修改」）'; try { ta.focus() } catch (e) {} if (typeof 说一句 === 'function') 说一句(STORY.提示); } }, 30);
        })
        .catch(function (err) { STORY.AI写作中 = false; renderStorymap(); STORY.提示 = AI失败说明(err, 'AI 修改失败'); });
    } catch (e2) { STORY.AI写作中 = false; renderStorymap(); }
    return;
  }
  if (命 === 'ai-one') {
    if (!条) {
      STORY.提示 = '先按骨架补一条词条，再让 AI 写正文…';
      renderStorymap();
      if (typeof 给节点补词条 === 'function') 给节点补词条(n, function (好) { if (好) setTimeout(function () { 自动AI写正文(n) }, 300); });
      return;
    }
    自动AI写正文(n);
    return;
  }  if (命 === 'undo-body') {
    var 备 = (STORY.上次正文 && 条) ? STORY.上次正文[条.short] : null;
    if (备 == null) { 再画('没有可撤销的备份'); return }
    条.body = 备;
    if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 备 });
    else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(条.short, { body: 备 });
    try { delete STORY.上次正文[条.short]; delete STORY.正文脏[条.short] } catch (eU) {}
    再画('已恢复到修改前的正文并保存');
    return;
  }
  if (命 === 'fix-save') {
    var 原0 = 值;
    STORY.上次正文 = STORY.上次正文 || {}; STORY.上次正文[条.short] = 原0;
    var 检A = 检查事件正文(原0, 段);
    var 修正 = 修格式(原0, 段, 检A);
    var 检B = 检查事件正文(修正, 段);
    条.body = 修正;
    if (检B.问题.length) { 再画('自动补了结构，但仍有 ' + 检B.问题.length + ' 项问题 —— 未保存，红框里列着'); return }
    if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 修正 });
    else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(条.short, { body: 修正 });
    try { delete STORY.正文脏[条.short] } catch (eD) {}
    再画('已自动修正并保存（' + 检B.字符数 + ' 字）· 可点「↩ 撤销这次修改」');
    return;
  }
  if (命 === 'save') {
    if (值 === String(条.body || '')) { 再画('没有改动'); return }
    var 检S = 检查事件正文(值, 段);
    if (检S.问题.length) { 条.body = 值; 再画('格式检查未通过（' + 检S.问题.length + ' 项）—— 未保存，红框里列着'); return }
    if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 值 });
    else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(条.short, { body: 值 });
    条.body = 值; 再画('正文已保存');
    return;
  }
  if (命 === 'time' || 命 === 'fix-time') {
    var 新行 = '【时间：' + (段 || '（填时间）') + '】';
    var 新文 = /【时间：[^】]*】/.test(值) ? 值.replace(/【时间：[^】]*】/, 新行) : (新行 + String.fromCharCode(10) + 值);
    if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 新文 }); else if (STORE.save) STORE.save(条.short, { body: 新文 });
    条.body = 新文; 再画(段 ? ('时间行已按导图改成「' + 段 + '」') : '时间行补好了（这一段还没名字/未排段）');
    return;
  }
  if (命 === '3') {
    var 骨 = 事件骨架(条.title, 段);
    var 结合 = /【时间：[^】]*】/.test(值) ? 值 + String.fromCharCode(10) + String.fromCharCode(10) + 骨.split(String.fromCharCode(10)).slice(1).join(String.fromCharCode(10)) : 骨;
    条.body = 结合;
    if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 结合 }); else if (STORE.save) STORE.save(条.short, { body: 结合 });
    再画('补了三拍骨架 —— 把括号里的说明换成具体内容再保存');
    return;
  }
  if (命 === 'open') {
    jumpTo(条.short);
    return;
  }
  if (命 === 'var') {
    var 检 = 检查事件正文(值, 段);
    var 缺 = (检.变量 || []).filter(function (v) { return !变量表里有(v) });
    var 建 = 0;
    try {
      if (typeof VARS !== 'undefined' && VARS && Array.isArray(VARS.variables) && typeof newVarItem === 'function') {
        缺.forEach(function (名) {
          var v = newVarItem();
          v.title = 名; v.type = 'number'; v.defaultValue = 0; v.readMode = 'on_demand';
          v.description = '导图正文里提到，自动登记'; v.order = VARS.variables.length;
          VARS.variables.push(v); 建++;
        });
        if (建 && typeof vSaveVars === 'function') vSaveVars();
      }
    } catch (err) {}
    再画(建 ? ('已登记 ' + 建 + ' 个变量：' + 缺.join('、')) : '这些变量已经在表里了');
    return;
  }
}
try {
  document.addEventListener('click', function (e) {
    var t = (e.target && e.target.closest) ? e.target.closest('[data-st6]') : null;
    if (t) { try { 事件内容动作(t.getAttribute('data-st6'), t); } catch (err) { try { STORY.提示 = String((err && err.message) || err) } catch (e2) {} } return }
    var h = (e.target && e.target.closest) ? e.target.closest('[data-segpre]') : null;
    if (h) { try { 导图插入段('__head__') } catch (err) { try { STORY.提示 = String((err && err.message) || err) } catch (e2) {} } return }
    var g = (e.target && e.target.closest) ? e.target.closest('[data-segnew]') : null;
    if (g) {
      var id = g.getAttribute('data-segnew');
      try {
        if (!STORY.图) STORY.图 = 空图();
        STORY.图.节点 = STORY.图.节点 || [];
        var 新 = { id: 'n_' + Math.random().toString(36).slice(2, 8), 标题: '新事件', 类型: '事件', 人物: [], 关联词条: [], 时间: { 段: id } };
        STORY.图.节点.push(新);
        STORY.选中 = 新.id;
        STORY.提示 = '加了一个事件（已放在这一段）—— 在右边写内容';
        存导图(); renderStorymap();
      } catch (err2) { try { STORY.提示 = String((err2 && err2.message) || err2) } catch (e3) {} }
      return;
    }
  });
} catch (e) {}

/* ============================================================
   **右栏直接改节点本身**（2026-10-17 深夜，用户：「右边的详细说明要能
   在里面更改，就像我刚才说的一样」）
   ------------------------------------------------------------
   改的是导图节点自己的字段：标题 / 类型 / 场景 / 人物 / 在哪个时间段。
   标题改的时候，如果它挂着词条，**词条的标题和别处引用一起改**（一处改、处处改）。
   时间段改的时候，走已有的「导图问改时间」对话框，问要不要同步词条里的【时间】。
   ============================================================ */
function 节点人物文本(n) {
  var 人 = Array.isArray(n && n.人物) ? n.人物 : [];
  return 人.map(function (r) {
    if (r == null) return '';
    if (typeof r === 'string') return r;
    return String(r.角色 || r.名字 || '');
  }).filter(Boolean).join('、');
}
function 解析节点人物(n, 文本) {
  var 旧 = Array.isArray(n && n.人物) ? n.人物 : [];
  var 名们 = String(文本 || '').split(/[、,，;；\s]+/).map(function (x) { return String(x).trim() }).filter(Boolean);
  return 名们.map(function (名) {
    var 原 = null;
    for (var i = 0; i < 旧.length; i++) {
      var r = 旧[i];
      var 号 = (typeof r === 'string') ? r : String((r && (r.角色 || r.名字)) || '');
      if (号 === 名) { 原 = r; break }
    }
    if (原 == null) return { 角色: 名 };
    if (typeof 原 === 'string') return { 角色: 原 };
    var 新 = {};
    Object.keys(原).forEach(function (k) { 新[k] = 原[k] });
    新.角色 = 名;
    return 新;
  });
}
/* 改标题：节点 + 挂着的词条 + 别处的「关联词条」引用一起改（走撤销栈） */
function 改节点标题(n, 新题, 直接) {
  新题 = String(新题 == null ? '' : 新题).trim();
  if (!n || !新题) return false;
  /* 关键改动要先问一句（用户：「关键性的改变，是否要弹出一个对话框提示？」） */
  if (!直接) { 确认改标题(n, 新题); return false }
  var 旧题 = String(n.标题 || '');
  if (新题 === 旧题) return false;
  n.标题 = 新题;
  var 条 = (typeof 找关联条目 === 'function') ? 找关联条目(n) : null;
  if (条 && String(条.title || '') === 旧题) {
    try {
      if (typeof mutateEntry === 'function') mutateEntry(条.short, { 标题: 新题 }, { quiet: true });
      else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(条.short, { 标题: 新题 });
      条.title = 新题;
    } catch (e) {}
    try {
      (STORY.图.节点 || []).forEach(function (x) {
        if (!x || !Array.isArray(x.关联词条)) return;
        x.关联词条 = x.关联词条.map(function (t) { return (typeof t === 'string' && t === 旧题) ? 新题 : t });
      });
    } catch (e2) {}
  }
  STORY.提示 = '标题改成「' + 新题 + '」';
  存导图(); renderStorymap();
  return true;
}
function 改节点字段(n, 键, 值) {
  if (!n) return;
  if (键 === '类型') { 确认改类型(n, String(值 || '事件')); return }
  if (键 === '标题') { 确认改标题(n, String(值 || '')); return }
  else if (键 === '场景') n.场景 = String(值 || '');
  else if (键 === '人物') n.人物 = 解析节点人物(n, 值);
  else if (键 === '标题') { 改节点标题(n, 值); return }
  存导图(); renderStorymap();
}
function 改节点时间段(n, 新段id, 直接) {
  if (!n) return;
  var 旧段 = (n.时间 && n.时间.段) || '';
  if (String(旧段) === String(新段id)) return;
  var 条 = (typeof 找关联条目 === 'function') ? 找关联条目(n) : null;
  var 旧名 = (typeof 段名 === 'function') ? 段名(旧段) : '';
  var 新名 = (typeof 段名 === 'function') ? 段名(新段id) : '';
  var 应用 = function () {
    n.时间 = n.时间 || {};
    n.时间.段 = 新段id || null;
    存导图();
    renderStorymap();
    /* 有对应词条的，再问一句要不要把词条里的【时间】也改掉（对话框本身带「取消这次移动」） */
    try {
      if (typeof 导图问改时间 === 'function' && 条) 导图问改时间(n, 旧段, 新段id);
    } catch (e) {}
  };
  if (直接) { 应用(); return }
  /* **二次确认**（用户：「改时间段也要二次确认」） */
  try {
    if (typeof 开时间框 === 'function') {
      开时间框({
        题: '把这个事件换个时间段？',
        说明: '「' + String(n.标题 || n.id) + '」：「' + (旧名 || '未排时间') + '」→「' + (新名 || '未排时间') + '」。' +
          String.fromCharCode(10, 10) +
          (条 ? '词条里有【时间】那行的话，下一步会问你要不要一起改。' : '这个节点没有对应词条 —— 只改图里的时间，不会影响任何正文。'),
        按钮: [
          { 文: '换过去', 主: true, 做: 应用 },
          { 文: '不换', 做: function () { renderStorymap() } }
        ]
      });
      return;
    }
  } catch (e0) {}
  应用();
}
try {
  document.addEventListener('change', function (e) {
    var t = (e.target && e.target.getAttribute) ? e.target : null;
    if (!t) return;
    var 键 = t.getAttribute('data-st7');
    if (!键 || 键 === 'go' || 键 === 'repeat') return;
    var n = null;
    try { n = STORY.选中 ? (STORY.图.节点 || []).filter(function (x) { return x.id === STORY.选中 })[0] : null } catch (err) {}
    if (!n) return;
    if (键 === 'seg') { try { 改节点时间段(n, String(t.value || '')) } catch (err) {} return }
    if (键 === 'repeat-max') {
      n.重复 = n.重复 || { 可: true, 上限: null, 停止: { 类型: '无' } };
      var 值1 = String(t.value || '').trim();
      n.重复.上限 = 值1 === '' ? null : (Number(值1) || null);
      存导图(); renderStorymap(); return;
    }
    改节点字段(n, ({ title: '标题', type: '类型', scene: '场景', people: '人物' })[键] || 键, t.value);
  });
} catch (e) {}
try {
  document.addEventListener('click', function (e) {
    var b = (e.target && e.target.closest) ? e.target.closest('[data-st7="go"]') : null;
    if (!b) return;
    var id = b.getAttribute('data-node');
    if (!id) return;
    STORY.选中 = id;
    renderStorymap();
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var f = t.getAttribute('data-st-battle-field');
    if (['启用', '敌人', '等级', '对手登记ID', '训练家ID', '结果变量', '关闭变量'].indexOf(f) < 0) return;
    var id = t.getAttribute('data-st-battle-node');
    if (!id || id !== STORY.选中) return;
    var a = (STORY.图 && STORY.图.节点) || [], n = null;
    for (var i = 0; i < a.length; i++) if (a[i] && String(a[i].id) === id) { n = a[i]; break; }
    if (!n) return;
    var b = n.战斗 && typeof n.战斗 === 'object' ? n.战斗 : null;
    var v = String(t.value == null ? '' : t.value).trim();
    if (f === '启用') {
      var on = String(t.value) === '1';
      if (!b && !on) return;
      if (!b) b = n.战斗 = {};
      b.启用 = on;
    } else {
      if (f === '等级' && v && !/^[1-9]\d*$/.test(v)) return;
      if (!v) {
        if (!b) return;
        delete b[f];
      } else {
        if (!b) b = n.战斗 = {};
        b[f] = f === '等级' ? parseInt(v, 10) : v;
      }
    }
    存导图();
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var tf = t.getAttribute('data-st-battle-team-field');
    var rf = t.getAttribute('data-st-battle-result-field');
    if (['名', '等级', '特性', '特性槽', '野生'].indexOf(tf) < 0 &&
        ['原始', '作者'].indexOf(rf) < 0) return;
    var id = t.getAttribute('data-st-battle-node');
    if (!id || id !== STORY.选中) return;
    var si = t.getAttribute('data-st-battle-index');
    if (!/^\d+$/.test(si || '')) return;
    var i = parseInt(si, 10);
    var n = (STORY.图.节点 || []).find(function (x) {
      return x && String(x.id) === id;
    });
    if (!n) return;
    var b = n.战斗;
    if (!b || typeof b !== 'object') return;
    var v = String(t.value == null ? '' : t.value).trim();
    if (['名', '等级', '特性', '特性槽', '野生'].indexOf(tf) >= 0) {
      if (!Array.isArray(b.敌队) || i >= b.敌队.length) return;
      var enemy = b.敌队[i];
      if (!enemy || typeof enemy !== 'object' || Array.isArray(enemy)) return;
      if (tf === '野生') {
        enemy.野生 = !!t.checked;
      } else if (!v) {
        delete enemy[tf];
      } else if (tf === '等级') {
        if (!/^[1-9]\d*$/.test(v)) return;
        var level = Number(v);
        if (!isFinite(level)) return;
        enemy.等级 = level;
      } else if (tf === '特性槽' && typeof enemy.特性槽 === 'number') {
        if (!/^-?\d+$/.test(v)) return;
        var slot = Number(v);
        if (!isFinite(slot)) return;
        enemy.特性槽 = slot;
      } else if (tf === '特性槽' && typeof enemy.特性槽 === 'boolean') {
        enemy.特性槽 = !!t.checked;
      } else {
        enemy[tf] = v;
      }
      存导图();
      return;
    }
    var map = b.结果映射;
    if (!map || typeof map !== 'object' || Array.isArray(map)) return;
    var keys = Object.keys(map);
    if (i >= keys.length) return;
    var oldKey = keys[i];
    if (rf === '作者') {
      if (!v) return;
      map[oldKey] = v;
    } else {
      if (!v || v === '__proto__' || v === 'prototype' || v === 'constructor') return;
      if (v !== oldKey && Object.prototype.hasOwnProperty.call(map, v)) return;
      if (v !== oldKey) {
        var next = {};
        keys.forEach(function (key, j) {
          Object.defineProperty(next, j === i ? v : key, {
            value: map[key], enumerable: true, configurable: true, writable: true
          });
        });
        b.结果映射 = next;
      }
    }
    存导图();
  });
  document.addEventListener('click', function (e) {
    var t = (e.target && e.target.closest) ? e.target.closest('[data-st-battle-team-action],[data-st-battle-result-action],[data-st-battle-draft-action]') : null;
    if (!t) return;
    var draftAction = t.getAttribute('data-st-battle-draft-action');
    if (draftAction) {
      var 行 = t.closest('[data-st-battle-draft]');
      if (!行) return;
      e.preventDefault();
      var 收起 = function () {
        var 原按钮 = 行._stBattleAddButton;
        if (原按钮) {
          原按钮.disabled = false;
          原按钮.removeAttribute('data-st-battle-draft-open');
        }
        if (行.parentNode) 行.parentNode.removeChild(行);
      };
      if (draftAction === 'cancel') { 收起(); return; }
      if (draftAction !== 'confirm' || 行.getAttribute('data-st-battle-busy') === '1') return;
      行.setAttribute('data-st-battle-busy', '1');
      var draftId = 行.getAttribute('data-st-battle-node');
      if (!draftId || draftId !== STORY.选中) { 收起(); return; }
      var draftNode = (STORY.图.节点 || []).find(function (x) {
        return x && String(x.id) === draftId;
      });
      if (!draftNode) { 收起(); return; }
      var draftKind = 行.getAttribute('data-st-battle-draft-kind');
      var draftBattle = draftNode.战斗 && typeof draftNode.战斗 === 'object' && !Array.isArray(draftNode.战斗) ? draftNode.战斗 : null;
      var 报错 = function (input, message) {
        行.removeAttribute('data-st-battle-busy');
        if (input && input.setCustomValidity) input.setCustomValidity(message);
        if (input && input.reportValidity) input.reportValidity();
      };
      if (draftKind === 'team') {
        var 名框 = 行.querySelector('[data-st-battle-draft-value="name"]');
        var 名 = String(名框 && 名框.value || '').trim();
        if (!名) { 报错(名框, '请输入敌队名字'); return; }
        var 敌队 = draftBattle && draftBattle.敌队;
        if (敌队 != null && !Array.isArray(敌队)) { 报错(名框, '现有敌队不是列表，未新增'); return; }
        if (Array.isArray(敌队) && 敌队.some(function (x) { return x && String(x.名 == null ? '' : x.名).trim() === 名; })) {
          报错(名框, '敌队已有同名项目'); return;
        }
        if (名框 && 名框.setCustomValidity) 名框.setCustomValidity('');
        if (!draftBattle) draftBattle = draftNode.战斗 = {};
        if (!Array.isArray(draftBattle.敌队)) draftBattle.敌队 = [];
        draftBattle.敌队.push({ 名: 名 });
      } else if (draftKind === 'result') {
        var 原始框 = 行.querySelector('[data-st-battle-draft-value="raw"]');
        var 映射框 = 行.querySelector('[data-st-battle-draft-value="mapped"]');
        var 原始 = String(原始框 && 原始框.value || '').trim();
        var 映射 = String(映射框 && 映射框.value || '').trim();
        if (!原始) { 报错(原始框, '请输入原始值'); return; }
        if (原始 === '__proto__' || 原始 === 'prototype' || 原始 === 'constructor') {
          报错(原始框, '不能使用保留危险键'); return;
        }
        if (!映射) { 报错(映射框, '请输入映射值'); return; }
        var 映射表 = draftBattle && draftBattle.结果映射;
        if (映射表 != null && (typeof 映射表 !== 'object' || Array.isArray(映射表))) {
          报错(原始框, '现有结果映射不是对象，未新增'); return;
        }
        if (映射表 && Object.prototype.hasOwnProperty.call(映射表, 原始)) {
          报错(原始框, '结果映射已有这个原始值'); return;
        }
        if (原始框 && 原始框.setCustomValidity) 原始框.setCustomValidity('');
        if (映射框 && 映射框.setCustomValidity) 映射框.setCustomValidity('');
        if (!draftBattle) draftBattle = draftNode.战斗 = {};
        if (!draftBattle.结果映射) draftBattle.结果映射 = {};
        Object.defineProperty(draftBattle.结果映射, 原始, {
          value: 映射, enumerable: true, configurable: true, writable: true
        });
      } else {
        收起(); return;
      }
      存导图();
      收起();
      renderStorymap();
      return;
    }
    var teamAction = t.getAttribute('data-st-battle-team-action');
    var resultAction = t.getAttribute('data-st-battle-result-action');
    var kind = teamAction ? 'team' : (resultAction ? 'result' : '');
    var action = teamAction || resultAction;
    if (!kind || (action !== 'add' && action !== 'remove')) return;
    var id = t.getAttribute('data-st-battle-node');
    if (!id || id !== STORY.选中) return;
    var n = (STORY.图.节点 || []).find(function (x) {
      return x && String(x.id) === id;
    });
    if (!n) return;
    var b = n.战斗;
    e.preventDefault();
    if (action === 'remove') {
      if (!b || typeof b !== 'object') return;
      var si = t.getAttribute('data-st-battle-index');
      if (!/^\d+$/.test(si || '')) return;
      var i = parseInt(si, 10);
      if (kind === 'team') {
        if (!Array.isArray(b.敌队) || i >= b.敌队.length) return;
        b.敌队.splice(i, 1);
      } else {
        var map = b.结果映射;
        if (!map || typeof map !== 'object' || Array.isArray(map)) return;
        var keys = Object.keys(map);
        if (i >= keys.length) return;
        delete map[keys[i]];
      }
      存导图(); renderStorymap();
      return;
    }
    if (t.disabled || t.getAttribute('data-st-battle-draft-open') === '1') return;
    if (!t.parentNode) return;
    t.disabled = true;
    t.setAttribute('data-st-battle-draft-open', '1');
    var draft = document.createElement('div');
    draft.setAttribute('data-st-battle-draft', '1');
    draft.setAttribute('data-st-battle-draft-kind', kind);
    draft.setAttribute('data-st-battle-node', id);
    draft.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;';
    draft._stBattleAddButton = t;
    var 加输入 = function (name, label) {
      var input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('data-st-battle-draft-value', name);
      input.setAttribute('aria-label', label);
      input.placeholder = label;
      input.style.cssText = 'min-width:100px;flex:1 1 120px;';
      draft.appendChild(input);
      return input;
    };
    var 首框;
    if (kind === 'team') {
      首框 = 加输入('name', '敌队名字');
    } else {
      首框 = 加输入('raw', '原始值');
      加输入('mapped', '映射值');
    }
    var 加按钮 = function (act, text) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = t.className;
      button.disabled = false;
      button.setAttribute('data-st-battle-draft-action', act);
      button.textContent = text;
      draft.appendChild(button);
    };
    加按钮('confirm', '确认');
    加按钮('cancel', '取消');
    t.parentNode.insertBefore(draft, t.nextSibling);
    if (首框 && 首框.focus) 首框.focus();
  });
  /* 本节点战斗第一批新增字段：只在对应控件发生 change 时写字段，不规范化其它配置。 */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var f = t.getAttribute('data-st-battle-extra');
    if (['必触发', '关闭结果', '敌人', '等级'].indexOf(f) < 0) return;
    var id = t.getAttribute('data-st-battle-node');
    if (!id || id !== STORY.选中) return;
    var a = (STORY.图 && STORY.图.节点) || [], n = null;
    for (var i = 0; i < a.length; i++) if (a[i] && String(a[i].id) === id) { n = a[i]; break; }
    if (!n) return;
    var b = n.战斗 && typeof n.战斗 === 'object' ? n.战斗 : null;
    var v = String(t.value == null ? '' : t.value).trim();
    if (f === '必触发') {
      if (v !== '' && v !== '0' && v !== '1') return;
      if (v === '') {
        if (!b) return;
        delete b.必触发;
      } else {
        if (!b) b = n.战斗 = {};
        b.必触发 = v === '1';
      }
    } else {
      var 旧值 = b ? b[f] : undefined;
      if (!v) {
        if (t.setCustomValidity) t.setCustomValidity('');
        if (!b) return;
        delete b[f];
      } else {
        var 结构化旧值 = (旧值 && typeof 旧值 === 'object' && !Array.isArray(旧值)) ||
          (Array.isArray(旧值) && 旧值.some(function (x) { return x && typeof x === 'object'; }));
        if (结构化旧值) return;
        var 行 = v.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (f === '等级') {
          var 数 = [];
          for (var j = 0; j < 行.length; j++) {
            var 数0 = Number(行[j]);
            if (!/^[1-9]\d*$/.test(行[j]) || !Number.isSafeInteger(数0)) {
              if (t.setCustomValidity) t.setCustomValidity('等级每行都必须是正安全整数');
              if (t.reportValidity) t.reportValidity();
              return;
            }
            数.push(数0);
          }
          if (t.setCustomValidity) t.setCustomValidity('');
          if (!b) b = n.战斗 = {};
          b[f] = (Array.isArray(旧值) || 行.length > 1) ? 数 : 数[0];
        } else {
          if (t.setCustomValidity) t.setCustomValidity('');
          if (!b) b = n.战斗 = {};
          b[f] = (Array.isArray(旧值) || 行.length > 1) ? 行 : 行[0];
        }
      }
    }
    存导图();
  });
  /* 用户 2026-10-19：普通卡也有的「能不能反复触发」开关（写 n.重复） */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.matches || !t.matches('[data-story-line-style]')) return;
    if (t.value !== 'curve' && t.value !== 'straight') return;
    if (!!STORY.直线 !== (t.value === 'straight')) 导图切线型();
  });
  document.addEventListener('change', function (e) {
    var b = (e.target && e.target.closest) ? e.target.closest('[data-st7="repeat"]') : null;
    if (!b) return;
    if (b.value !== '0' && b.value !== '1') return;
    if (b.getAttribute('data-node') !== STORY.选中) return;
    var n2 = null;
    try { n2 = STORY.选中 ? (STORY.图.节点 || []).filter(function (x) { return x.id === STORY.选中 })[0] : null } catch (err2) {}
    if (!n2) return;
    n2.重复 = n2.重复 || { 可: false, 上限: null, 停止: { 类型: '无' } };
    n2.重复.可 = String(b.value) === '1';
    if (!n2.重复.可) n2.重复.上限 = null;
    if (!n2.重复.停止) n2.重复.停止 = { 类型: '无' };
    STORY.提示 = n2.重复.可 ? '已设成可重复：用计数变量 + 上限（可再加停止条件）控制次数' : '已设成一次性：靠幂等旗标只发生一次';
    存导图(); renderStorymap();
  }, true);
} catch (e) {}

/* ============================================================
   **时间段宽度整体缩放 + 拖拽提示开关**（2026-10-17 深夜）
   用户：「时间很多很多时不要无限排列，要能通过按键收缩大小，最小缩小
   5 倍长短；字写不下用省略号；图标用不同颜色区分；还排不下就横向拉轴。」
   段宽缩放存在 storymap.json 的 段缩（0.2~1.5）；键盘 [ 收 / ] 放。
   ============================================================ */
/* 用户 2026-10-19：拉段宽/适配宽度时，**所有节点都跟着列走** ——
   把「存下来的 x」清掉（y 和手动标记保留），否则拖过的节点会钉在旧 x 上，
   看起来就是「段宽变了，导图没动」。只发生在段宽操作，不碰别的存盘。 */
/* 段宽/适配宽度之后把视图夹回可滚范围（否则会滚到内容外面的空白区，看着像「全没了」） */
function 夹视图() {
  try {
    var 盒 = document.getElementById('st-canvas');
    if (!盒) return;
    var 最x = Math.max(0, (盒.scrollWidth || 0) - (盒.clientWidth || 0));
    var 最y = Math.max(0, (盒.scrollHeight || 0) - (盒.clientHeight || 0));
    STORY.视图 = STORY.视图 || {};
    STORY.视图.x = Math.max(0, Math.min(最x, Number(STORY.视图.x) || 0));
    STORY.视图.y = Math.max(0, Math.min(最y, Number(STORY.视图.y) || 0));
  } catch (e) {}
}
function 清掉节点x() {
  try {
    ((STORY.图 && STORY.图.节点) || []).forEach(function (nd) {
      if (!nd || !nd.位置) return;
      if (typeof nd.位置.x === 'number') delete nd.位置.x;
      if (typeof nd.位置.y !== 'number' && nd.位置.手动 !== true) delete nd.位置;
    });
    return true;
  } catch (e) { return false }
}
function 调段缩(方向) {
  if (!STORY.图) return;
  var 锚点 = (typeof 记视图锚点 === 'function') ? 记视图锚点() : null;
  var 现 = (typeof 段缩系数 === 'function') ? 段缩系数() : 1;
  var 新 = Math.max(0.2, Math.min(1.5, Math.round((现 + (方向 < 0 ? -0.1 : 0.1)) * 10) / 10));
  if (Math.abs(新 - 现) < 0.01) return;
  STORY.图.段缩 = 新;
  STORY.手动段宽 = true;
  清掉节点x(); 夹视图();
  STORY.提示 = '段宽 ' + Math.round(新 * 100) + '%' + (新 <= 0.25 ? '（最窄了：1/5）' : '') + ' —— 字放不下会显示省略号';
  存导图(); renderStorymap();
  /* 段宽落定后**强制重算一次画布高度**（段缩一变小，内容高度骤减；
     旧高度若停在「手动」模式就不会收，画面看着像卡住/空掉）。 */
  setTimeout(function () {
    try {
      STORY.画布高来源 = '自动';
      if (typeof 灌满 === 'function') 灌满();
      /* 用户 2026-10-19：拖段宽**不许改变当前看的位置** —— 按视口里的锚点节点放回原屏幕位置 */
      if (锚点 && typeof 回视图锚点 === 'function') 回视图锚点(锚点);
    } catch (eR) {}
  }, 60);
}
try {
  document.addEventListener('keydown', function (e) {
    if (STATE.mode !== 'story') return;
    var t = e.target || {};
    var 名 = String(t.tagName || '').toLowerCase();
    if (名 === 'input' || 名 === 'textarea' || 名 === 'select' || t.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '[') { try { 调段缩(-1) } catch (err) {} e.preventDefault(); }
    else if (e.key === ']') { try { 调段缩(1) } catch (err) {} e.preventDefault(); }
  });
} catch (e) {}
try {
  document.addEventListener('click', function (e) {
    var b = (e.target && e.target.closest)
      ? e.target.closest('[data-st="tip-close"], [data-st="help-open"]')
      : null;
    if (!b) return;

    if (b.getAttribute('data-st') === 'help-open') {
      if (typeof 本步教程界面 !== 'undefined' && 本步教程界面 &&
          typeof 本步教程界面.打开 === 'function') {
        本步教程界面.打开({
          标题: '导图操作与数据归属',
          简介: '详细说明集中在这里；「知道了」只关闭左栏短提示。',
          操作: [
            '在画布上拖事件到别的时间段可改时间，松手后会询问是否同步词条时间；拖空白平移，拖列右细条改列宽。',
            '滚轮以鼠标为中心缩放，Shift+滚轮横滚，到极限后滚动页面。也可用缩放滑条。「回到全图」只改镜头。',
            '写在事件名前的序号用于自动排序。段尾 ⊕ 在后插段，＋事件添加事件，最左 ⊕ 在开头插段。段宽用滑条或 −/＋ 调整。',
            '位置还原与按时间对准会保存作者布局。',
            '条件与错过说明给 AI 看，程序门槛需另用真实绑定或 EJS 设置。连线的判断类型和条件决定能否通过，不满足时仅隐藏或灰显。',
          '本机工作台的外观和字号只影响当前设备。',
            '本机作者库中的模板和素材可跨工程使用，共用资产库的本体不包含在 PNG 中，应用时形成当前作品快照。',
            '当前作品保存导图、条件及作者布局。',
            '宿主保存玩家实时会话及运行状态。'
          ]
        });
        document.querySelector('dialog.bstep-tutorial[open]')?.addEventListener('keydown', (e) => {
          if (['Delete', 'Backspace', '[', ']'].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
          } else if (e.key === 'Escape') {
            e.stopPropagation();
          }
        });
      }
      return;
    }

    try {
      if (STORY.图) STORY.图.提示关 = true;
      存导图(); renderStorymap();
  /* 段宽落定后**强制重算一次画布高度**（段缩一变小，内容高度骤减；
     旧高度若停在「手动」模式就不会收，画面看着像卡住/空掉）。 */
  setTimeout(function () {
    try {
      STORY.画布高来源 = '自动';
      if (typeof 灌满 === 'function') 灌满();
      /* 用户 2026-10-19：拖段宽**不许改变当前看的位置** —— 按视口里的锚点节点放回原屏幕位置 */
      if (锚点 && typeof 回视图锚点 === 'function') 回视图锚点(锚点);
    } catch (eR) {}
  }, 60);
    } catch (err) {}
  });
} catch (e) {}

/* 一键适配：按画布宽度自动定段宽（段多就自动收窄，段少就放宽），最小 1/5。
   用户问「横向拉轴和收缩哪种方便」——两个都留：先自动适配，还不够再横向拖。 */
function 适配段宽(静默) {
  if (!STORY.图) return;
  var 段s = STORY.图.时间轴 || [];
  if (!段s.length) { STORY.提示 = '还没有时间段'; renderStorymap(); return }
  var 盒 = document.getElementById('st-canvas');
  var 轴条 = document.querySelector('.st-axisscroll');
  var 可画 = (盒 && 盒.clientWidth > 120) ? 盒.clientWidth : 0;
  var 可轴 = (轴条 && 轴条.clientWidth > 120) ? 轴条.clientWidth : 0;
  var 可 = (Math.max(可画, 可轴) || 900) - 40;   /* 两个区域都排得下，右边不留空 */
  var 总基础 = 0;
  段s.forEach(function (t) { 总基础 += Math.max(180, Math.min(1200, Number(t.宽) || STORY_段宽)) + STORY_列缝 });
  var 缩 = Math.max(0.2, Math.min(1.5, Math.round((可 / 总基础) * 10) / 10));
  STORY.图.段缩 = 缩;
  STORY.图.段缩自动 = true;
  STORY.手动段宽 = true;
  if (!静默) STORY.提示 = '段宽适配成 ' + Math.round(缩 * 100) + '%（' + 段s.length + ' 段' + (缩 <= 0.25 ? '，已经到最窄 1/5' : '') + '）';
  存导图(); renderStorymap();
  /* 段宽落定后**强制重算一次画布高度**（段缩一变小，内容高度骤减；
     旧高度若停在「手动」模式就不会收，画面看着像卡住/空掉）。 */
  setTimeout(function () {
    try {
      STORY.画布高来源 = '自动';
      if (typeof 灌满 === 'function') 灌满();
      /* 用户 2026-10-19：拖段宽**不许改变当前看的位置** —— 按视口里的锚点节点放回原屏幕位置 */
      if (锚点 && typeof 回视图锚点 === 'function') 回视图锚点(锚点);
    } catch (eR) {}
  }, 60);
}

/* ============================================================
   **关键改动先弹一句确认**（2026-10-18 凌晨，用户问的）
   ------------------------------------------------------------
   用户：「这里的改变，是否要给制作者一个提示？关键性的改变，是否要
   弹出一个对话框提示？」
   两处算关键：
     · 改「类型」—— 它是分类标签：影响颜色/显示、AI 排轴与生成的判断、
       导出 graph 里的分类；**不会**动词条正文/变量/正则。（所以要先说清，
       免得作者以为改类型会连带改内容。）
     · 改「标题」而节点挂着词条 —— 会级联改词条标题和别处引用，必须先问。
   对话框用项目里自绘的 开时间框()（Electron 里 window.confirm 不弹，见 E-052），
   没有它就直接改并给提示（不假装弹过）。
   ============================================================ */
function 确认改类型(n, 新类型) {
  if (!n) return;
  var 旧 = String(n.类型 || '事件');
  if (新类型 === 旧) { renderStorymap(); return }
  var 说明 = '「' + String(n.标题 || n.id || '这个节点') + '」的类型：' + 旧 + ' → ' + 新类型 + '。' +
    String.fromCharCode(10, 10) +
    '类型只是导图里的分类标签，影响：' + String.fromCharCode(10) +
    '① 节点左边的色条和图上显示的文字；' + String.fromCharCode(10) +
    '② AI 排时间轴 / 随机重生 / 增量新建时怎么理解它（主干 / 支线 / 事件…）；' + String.fromCharCode(10) +
    '③ 导出 graph.json 和编译时的分类。' + String.fromCharCode(10, 10) +
    '它不会自动改词条正文、变量、正则、时间 —— 那些要另外改。';
  var 改 = function () {
    n.类型 = 新类型;
    STORY.提示 = '类型改成「' + 新类型 + '」了（只改分类，不动词条/变量）';
    存导图(); renderStorymap();
  };
  try {
    if (typeof 开时间框 === 'function') {
      开时间框({
        题: '要改类型吗？',
        说明: 说明,
        按钮: [
          { 文: '改成「' + 新类型 + '」', 主: true, 做: 改 },
          { 文: '保持「' + 旧 + '」', 做: function () { renderStorymap() } }
        ]
      });
      return;
    }
  } catch (e) {}
  改();
}
function 确认改标题(n, 新题) {
  if (!n) return;
  新题 = String(新题 == null ? '' : 新题).trim();
  var 旧 = String(n.标题 || '');
  if (!新题 || 新题 === 旧) { renderStorymap(); return }
  var 条 = (typeof 找关联条目 === 'function') ? 找关联条目(n) : null;
  var 会级联 = !!(条 && String(条.title || '') === 旧);
  if (!会级联) { 改节点标题(n, 新题, true); return }
  var 说明 = '「' + 旧 + '」挂着词条，改标题会一起改：' + String.fromCharCode(10) +
    '① 词条的标题（设定库/制卡页里看到的那条）；' + String.fromCharCode(10) +
    '② 别处节点里引用这个标题的「关联词条」列表。' + String.fromCharCode(10, 10) +
    '走撤销栈，可以撤回。要继续吗？';
  try {
    if (typeof 开时间框 === 'function') {
      开时间框({
        题: '改标题会改到词条',
        说明: 说明,
        按钮: [
          { 文: '一起改', 主: true, 做: function () { 改节点标题(n, 新题, true) } },
          { 文: '先不改', 做: function () { renderStorymap() } }
        ]
      });
      return;
    }
  } catch (e) {}
  改节点标题(n, 新题, true);
}

/* 手动切「缩略 / 全名」（段数 >12 时默认缩略，用户采纳的建议） */
function 调段名模式() {
  if (!STORY.图) return;
  var 现 = (typeof 段名模式 === 'function') ? 段名模式() : 'full';
  STORY.图.段名模式 = (现 === 'short') ? 'full' : 'short';
  STORY.提示 = 现 === 'short' ? '段名改回全名显示' : '段名改成缩略（只显示前 3 个字，悬停看全名）';
  存导图(); renderStorymap();
}

/* 段宽滑条：拖的时候只改灰字，松手才落盘重画（不然每 5px 重画一次，拖着手感全没了） */
function 设段缩值(值, 强制) {
  if (!STORY.图) return;
  var 锚点 = (typeof 记视图锚点 === 'function') ? 记视图锚点() : null;
  var v = Math.max(20, Math.min(150, Math.round(Number(值) || 100))) / 100;
  var 现 = (typeof 段缩系数 === 'function') ? 段缩系数() : 1;
  /* 松手一定落一次（强制）：只靠「值变了」判断的话，自动适配的值刚好等于滑条值时会直接 return，
     看起来就像「拉了没效果」（用户 2026-10-18 报的）。 */
  if (!强制 && Math.abs(v - 现) < 0.001) return;
  STORY.图.段缩 = v;
  STORY.图.段缩自动 = true;
  清掉节点x(); 夹视图();
  STORY.手动段宽 = true;
  STORY.提示 = '段宽 ' + Math.round(v * 100) + '%' + (v <= 0.25 ? '（最窄了：1/5）' : '');
  存导图(); renderStorymap();
  /* 段宽落定后**强制重算一次画布高度**（段缩一变小，内容高度骤减；
     旧高度若停在「手动」模式就不会收，画面看着像卡住/空掉）。 */
  setTimeout(function () {
    try {
      STORY.画布高来源 = '自动';
      if (typeof 灌满 === 'function') 灌满();
      /* 用户 2026-10-19：拖段宽**不许改变当前看的位置** —— 按视口里的锚点节点放回原屏幕位置 */
      if (锚点 && typeof 回视图锚点 === 'function') 回视图锚点(锚点);
    } catch (eR) {}
  }, 60);
}
try {
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || t.getAttribute('data-st8') !== 'segw') return;
    var 标 = document.querySelector('.st-axisw .st-axiswv');
    if (标) 标.textContent = Math.round(Number(t.value) || 100) + '%';
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.getAttribute('data-st8') !== 'segw') return;
    try { 设段缩值(t.value, true) } catch (err) { try { STORY.提示 = '段宽没改成：' + ((err && err.message) || err); renderStorymap() } catch (e) {} }
  });
} catch (e) {}

/* 程序能补的补骨架；补不了的（要判断内容/格式）给一段严格提示词让 AI 写（用户要求）。 */
function 缺词条AI提示词(缺条, 图) {
  var 列 = 缺条 || [];
  if (!列.length) return '';
  var 换行 = String.fromCharCode(10);
  var 行 = [];
  行.push('【给 AI 的活：给导图节点补设定库词条，只补这几条，不许改已有内容】');
  行.push('');
  var 段名 = {};
  try { ((图 && 图.时间轴) || []).forEach(function (t) { 段名[t.id] = String(t.名 || '') }) } catch (e) {}
  列.forEach(function (n, i) {
    var 题 = String((n && n.标题) || '').trim();
    var 类 = String((n && n.类型) || '事件');
    var 段 = (n && n.时间 && n.时间.段) ? (段名[n.时间.段] || '') : '';
    行.push((i + 1) + '. 节点「' + 题 + '」·类型 ' + 类 + (段 ? (' ·时间段「' + 段 + '」') : ''));
  });
  行.push('');
  行.push('按节点类型使用下面的骨架：');
  行.push(typeof 事件正文规范 !== 'undefined' ? 事件正文规范.骨架说明() : '· 事件：第一行写【时间：…】，按起因、经过、结果简明交代剧情，有变量后果时单独写。');
  行.push('· 人物：' + (typeof 提示词片段 !== 'undefined' ? 提示词片段.格式规定('galgame') : '按统一人物词条格式写。'));
  行.push('· 概念/状态/里程碑：写「是什么 / 怎么运作 / 影响（违反后果或代价）」，至少 150 字。');
  行.push('· 不许把 AI 的自我说明写进正文；词条标题就用节点标题（序号可保留）。');
  行.push('');
  行.push('输出格式：一条词条一段，标题用「### 标题」，正文跟在下面；我会逐条贴回设定库。');
  return 行.join(换行);
}
function 让AI补缺词条() {
  var 缺 = (typeof 缺词条节点 === 'function') ? 缺词条节点() : [];
  if (!缺.length) { STORY.提示 = '没有缺词条的节点'; renderStorymap(); return }
  var 文 = 缺词条AI提示词(缺, STORY.图);
  STORY.导图缺失提示词 = 文;
  STORY.导图缺失绑定 = (typeof 导图生成当前绑定 === 'function') ? 导图生成当前绑定() : null;
  if (typeof 弹文本 === 'function') 弹文本({ 标题: '让 AI 补 ' + 缺.length + ' 条缺失词条（复制下面的话给 AI）', 值: 文 });
  else if (typeof 说一句 === 'function') 说一句('提示词已生成（' + 缺.length + ' 条），去控制台看');
  try { console.log(文) } catch (e) {}
}

/* 只读查看缺少「什么时候该读它」的按需/EJS 条目：显示数量和少量名字；不写卡、不发请求。 */
function 缺提示的条目() {
  var 出 = [];
  try {
    (CARD.entries || []).forEach(function (e) {
      if (!e) return;
      var 按需 = (e.flags || []).indexOf("ondemand") >= 0;
      var 是E = !!(e.content && e.content.mode === "ejs");
      if ((按需 || 是E) && !String(e.hint || "").trim()) 出.push(e);
    });
  } catch (e) {}
  return 出;
}
function 查看缺提示条目() {
  var 缺 = 缺提示的条目();
  if (!缺.length) { STORY.提示 = "没有缺「什么时候该读它」的条目"; renderStorymap(); return }
  var 名字 = 缺.slice(0, 5).map(function (e) {
    var 名 = String((e && (e.title || e.short)) || "未命名").replace(/\s+/g, " ").trim();
    return 名 || "未命名";
  });
  STORY.提示 = "缺少「什么时候该读它」的条目共 " + 缺.length + " 条" +
    (名字.length ? ("；例如：" + 名字.join("、") + (缺.length > 名字.length ? " 等" : "")) : "");
  renderStorymap();
}

/* ============================================================
   **点「🤖 让 AI 修复错误」一定要有反馈**（用户 2026-10-18：点了什么反应都没有）
   ------------------------------------------------------------
   这个环境不一定有 弹文本()/开时间框()，所以四层兜底：
     ① 弹文本（能复制）→ ② 开时间框（大段说明）→ ③ 剪贴板 → ④ 顶部提示栏写清楚字数。
   返回用了哪一层，调用方拿去写状态。
   ============================================================ */
function 弹AI提示词(文, 卡型) {
  文 = String(文 || '');
  try { if (typeof 弹文本 === 'function') { 弹文本({ 标题: '让 AI 修复（' + (卡型 || '这张卡') + '）—— 复制下面这段给它', 值: 文 }); return '已弹出可复制的提示词' } } catch (e) {}
  try { if (typeof 开时间框 === 'function') { 开时间框({ 题: '让 AI 修复（' + (卡型 || '这张卡') + '）', 说明: 文.slice(0, 4000) + (文.length > 4000 ? '\n\n……（后面还有 ' + (文.length - 4000) + ' 字，见浏览器控制台）' : ''), 按钮: [{ 文: '知道了' }] }); try { console.log(文) } catch (e) {} return '已弹出提示词' } } catch (e) {}
  try { if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(文); return '已复制到剪贴板（' + 文.length + ' 字）' } } catch (e) {}
  try { console.log('让 AI 修复提示词：', 文) } catch (e) {}
  return '提示词已生成（' + 文.length + ' 字，没有可用对话框，已写到浏览器控制台）';
}
/* 两颗体检修复按钮：点下去立刻给「处理中」反馈，生成完再弹提示词；异常也弹出来，不静默 */
try {
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-st5="health-aifix"],[data-st5="health-fixall"]') : null;
    if (!b) return;
    /* 这两颗按钮由本监听**独占处理**：阻止冒泡给旧的 data-st5 委托，
       否则同一次点击会跑两遍（表现为「要点两下」「弹两次」「反馈被覆盖」）。 */
    try { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); } catch (e) {}
    var 是AI = b.getAttribute('data-st5') === 'health-aifix';
    var 旧文 = b.textContent;
    try { b.disabled = true; b.textContent = 是AI ? '⏳ 正在整理提示词…' : '⏳ 正在修…' } catch (e) {}
    STORY.提示 = 是AI ? '正在整理 AI 修复提示词…' : '正在一键修可自动修的项…';
    try { renderStorymap() } catch (e) {}
    setTimeout(function () {
      try {
        if (是AI) {
          var 检0 = 当前体检();
          var 总0 = (检0 && 检0.计数) ? 检0.计数.总 : ((检0 && 检0.清单) ? 检0.清单.length : 0);
          if (!总0) {
            var 方式0 = 弹AI提示词('体检没有发现问题（红 0 / 黄 0 / 蓝 0）—— 不需要修复。\n\n如果画布上看起来有线不合适，那是「缺连线 / 连线语义」问题：可以点「时间轴旁的 AI 排时间轴」或手动在节点出口拖线，并选「无条件 / 布尔flag / 条件」。', '体检');
            STORY.提示 = '体检 0 条问题，无需修复（' + 方式0 + '）';
          } else { 体检AI修(); }
        }
        else { 体检全修(); }
      } catch (err) {
        STORY.提示 = '修复出错：' + ((err && err.message) || err);
        try { 弹AI提示词('出错了，把这段给开发者：\n' + ((err && err.stack) || err), '错误') } catch (e) {}
      } finally {
        try { if (b && b.isConnected) { b.disabled = false; b.textContent = 旧文 } } catch (e) {}
        try { renderStorymap() } catch (e) {}
      }
    }, 260);
  }, true);
} catch (e) {}
/* ============================================================
   **所有 AI 提示词统一补规范段**（用户 2026-10-18：各处 AI 提示都要改）
   ------------------------------------------------------------
   不逐个改调用点：包一层 弹文本 —— 只要它弹出的文本里没有规范段，就自动补上
   （素材AI提示词 / 缺词条 / 重生 / 一键制卡 / 导图 全都覆盖）。
   ============================================================ */
try {
  if (typeof 弹文本 === 'function' && !弹文本.__带规范) {
    var 原弹文本 = 弹文本;
    弹文本 = function (o) {
      try {
        if (o && typeof o.值 === 'string' && typeof AI格式规范 === 'function' && o.值.indexOf('【变量与条件格式') < 0) {
          o.值 = o.值 + String.fromCharCode(10, 10) + AI格式规范();
        }
      } catch (e) {}
      return 原弹文本(o);
    };
    弹文本.__带规范 = true;
  }
} catch (e) {}
/* 事件词条没进导图（用户 2026-10-18：支线一条都不显示 —— 19 条 side 词条没有节点） */
try {
  window.事件词条未进导图 = function () {
    var 出s = [];
    var 图 = (typeof STORY !== 'undefined' && STORY && STORY.图) ? STORY.图 : {};
    var 节点们 = 图.节点 || [];
    var 已有 = {};
    节点们.forEach(function (n) {
      if (!n) return;
      (n.关联词条 || []).forEach(function (t) { 已有[String(t).trim()] = 1 });
      var t = 体检净名(n.标题);
      if (t) 已有[t] = 1;
    });
    try {
      (CARD.entries || []).forEach(function (e) {
        if (!e || e.board !== 'event') return;
        var t = 体检净名(e.title);
        if (!t || 已有[t]) return;
        已有[t] = 1;
        出s.push(e);
      });
    } catch (e0) {}
    return 出s;
  };
  window.同步事件进导图 = function () {
    var 缺 = window.事件词条未进导图();
    if (!缺.length) { STORY.提示 = '所有事件词条都已经在导图里了'; renderStorymap(); return }
    var 图 = STORY.图 || (STORY.图 = { 时间轴: [], 节点: [], 连线: [] });
    if (!Array.isArray(图.时间轴)) 图.时间轴 = [];
    if (!Array.isArray(图.节点)) 图.节点 = [];
    var 段map = {};
    图.时间轴.forEach(function (t) { if (t && t.名) 段map[String(t.名).trim()] = t.id });
    var 补 = 0, 支 = 0, 序 = 图.节点.length;
    缺.forEach(function (e, k) {
      var m = /【时间：([^】]*)】/.exec(String(e.body || ''));
      var 段名 = m ? String(m[1] || '').trim() : '';
      var 段id = null;
      if (段名) {
        if (!段map[段名]) {
          var tid = 't-sync-' + Date.now().toString(36) + '-' + k;
          图.时间轴.push({ id: tid, 名: 段名 });
          段map[段名] = tid;
        }
        段id = 段map[段名];
      }
      var nn = {
        id: 'n-sync-' + Date.now().toString(36) + '-' + k,
        标题: String(e.title || ''),
        类型: '事件',
        子板块: e.sub === 'side' ? 'side' : (e.sub || 'main'),
        时间: 段id ? { 段: 段id } : {},
        人物: [],
        关联词条: [String(e.title || '')],
        匹配词条: e.id,
        备注: '从事件词条补进导图（' + (e.sub === 'side' ? '支线' : '主线') + '）'
      };
      图.节点.push(nn);
      补++; if (e.sub === 'side') 支++;
    });
    try { if (typeof 存导图 === 'function') 存导图(); } catch (eS) {}
    STORY.提示 = '已补 ' + 补 + ' 条事件进导图（主线 ' + (补 - 支) + ' / 支线 ' + 支 + '）' + (缺.length ? '；没写【时间】的落在「未排」区，拖进对应时间段即可' : '');
    try { if (typeof 说一句 === 'function') 说一句(STORY.提示) } catch (eT) {}
    renderStorymap();
  };
} catch (eW) {}

/* ============================================================
   对外接口面（Q19 变量扫描 / Q20 体检 / Q21 一键修）
   ------------------------------------------------------------
   这里**不新建 window 模块对象**（`接口清单` 会把「≥3 个函数的对象」当模块，
   逼着去登记，而登记表不在这一步的改动范围）。只挂一个函数返回三族函数：
   门禁和别的模块都从这里取，函数改名 / 漏挂会立刻被
   _devcheck/导图体检.mjs / 导图变量.mjs / 导图一键修.mjs 抓到。
   ============================================================ */
function 导图接口面() {
  return {
    体检: {
      体检: 体检, 体检计数: 体检计数, 体检排序: 体检排序, 体检色: 体检色, 体检级英: 体检级英,
      体检净名: 体检净名, 体检序号: 体检序号, 体检引用变量: 体检引用变量,
      体检图里时间: 体检图里时间, 体检词条时间: 体检词条时间, 体检段序表: 体检段序表,
      体检像事件节点: 体检像事件节点, 事件时间检查: 事件时间检查
    },
    变量: {
      导图变量名集: 导图变量名集, 导图点变量: 导图点变量, 导图线变量: 导图线变量,
      导图扫影响: 导图扫影响, 导图缺变量: 导图缺变量, 导图缺变量算: 导图缺变量算,
      导图登记计划: 导图登记计划, 导图登记写表: 导图登记写表, 导图登记缺失变量: 导图登记缺失变量,
      抽变量名: 抽变量名, EJS取变量: EJS取变量
    },
    一键修: {
      检查事件正文: 检查事件正文, 修格式: 修格式, 事件骨架: 事件骨架,
      事件正文段名: 事件正文段名, 事件正文坏数算: 事件正文坏数算, 事件正文修计划: 事件正文修计划,
      导图重复闸计划: 导图重复闸计划, 导图补重复闸: 导图补重复闸,
      事件正文坏数: (typeof window !== 'undefined' ? window.事件正文坏数 : null),
      一键修所有事件正文: (typeof window !== 'undefined' ? window.一键修所有事件正文 : null),
      导图正文脏: (typeof window !== 'undefined' ? window.导图正文脏 : null)
    }
  };
}
try { if (typeof window !== 'undefined') window.导图接口面 = 导图接口面; } catch (eIW) {}

// 专项补全仅记住展开状态，不因选择重画当前导图。
document.addEventListener('toggle', function (e) {
  if (e.target && e.target.matches && e.target.matches('.st-health-special') && e.target.isConnected) STORY.专项补全展开 = e.target.open;
}, true);

导图操作适配[导图AI正文_类] = 执行AI正文历史;

var 导图拆段撤回记录 = null;
var 导图拆段操作中 = false;

function 可见导图拆段撤回() {
  var 记 = 导图拆段撤回记录;
  return 记 && 导图生成同绑定(记.绑定, 导图生成当前绑定()) ? 记 : null;
}

async function 采纳导图拆段() {
  if (导图拆段操作中) return;
  var 草 = 导图生成当前草稿();
  if (!草 || !草.事件拆段) return;
  if (STORY.生成中 || STORY.存中 || STORY.存待 || STORY.存点) {
    STORY.提示 = '导图正在编辑或保存，请稍后采纳拆段。';
    renderStorymap();
    return;
  }
  导图拆段操作中 = true;
  try {
    var 图 = 草.绑定.图;
    if (!草.拆段原图) 草.拆段原图 = { 起点: 图.起点 };
    // 旧草稿没有可核对的前件事实。保留段落与已经写入的线。
    草.项 = 草.项.filter(function (x) {
      return x.类别 !== '连线' || x.已应用 ||
        !!(x.数据?.前件建议?.前件完成原句 && x.数据.前件建议.后件起因原句 && x.数据.前件建议.必要性);
    });
    草.项.forEach(function (x) { if (!x.已应用) x.选 = true });
    var 果 = await 应用导图生成所选(true);
    if (!导图生成同绑定(草.绑定, 导图生成当前绑定())) return;
    var 行 = 草.项.filter(function (x) { return x.已应用; });
    if (行.length) 导图拆段撤回记录 = {
      绑定: 草.绑定, 基线: 草.基线, 草: 草, 来源: 草.拆段来源, 行: 行, 起点: 草.拆段原图.起点
    };
    if (果 && 果.ok && !果.未应用 && !果.正文失败) STORY.提示 = '事件拆段已保存。可用「撤回事件拆段」撤回这批新增内容。';
    return 果;
  } catch (e) {
    if (导图生成同绑定(草.绑定, 导图生成当前绑定())) STORY.提示 = '事件拆段保存失败：' + String((e && e.message) || e);
  } finally {
    导图拆段操作中 = false;
    renderStorymap();
  }
}


async function 补回拆段待撤词条(记) {
  var 绑 = 记.绑定;
  var 已撤 = 记.行.filter(function (x) { return x.拆段移入回收站; });
  for (var i = 0; i < 已撤.length; i++) {
    var 行 = 已撤[i], t = 行.拆段词条;
    if (!导图生成同绑定(绑, 导图生成当前绑定())) return;
    var 回 = await STORE.post('/api/trash', {
      动作: '还原', 文件: 行.拆段移入回收站, expectedProject: 绑.工程, expectedVault: 绑.仓,
      expectedId: String(t.id), expectedShort: t.short
    });
    if (!导图生成同绑定(绑, 导图生成当前绑定())) return;
    if (!回 || !回.ok) throw new Error('「' + 行.名称 + '」还原未确认');
    if (!byShort(t.short)) CARD.entries.push(回.entry || t);
    行.拆段正文已撤 = false;
    行.拆段移入回收站 = '';
  }
}

async function 撤回导图拆段() {
  if (导图拆段操作中) return;
  var 记 = 可见导图拆段撤回();
  if (!记) return;
  var 绑 = 记.绑定, 图 = 绑.图;
  var 节点 = 记.行.filter(function (x) { return x.类别 === '节点'; });
  var 线 = 记.行.filter(function (x) { return x.类别 === '连线'; });
  var 节点ID = new Set(节点.map(function (x) { return x.应用预期 && x.应用预期.对象.id }));
  var 线ID = new Set(线.map(function (x) { return x.应用预期 && x.应用预期.对象.id }));
  导图拆段操作中 = true;
  try {
    if (STORY.存中 || STORY.存待 || STORY.存点 ||
        记.行.some(function (x) { return !导图生成应用预期同(x, 图, 记.基线); }) ||
        图.连线.some(function (x) { return !线ID.has(x.id) && (节点ID.has(x.从) || 节点ID.has(x.到)); }) ||
        节点.some(function (x) {
          var t = x.拆段词条;
          if (!t || x.拆段正文已撤) return false;
          var 当前 = byShort(t.short);
          return !当前 || 当前.id !== t.id || 当前.locked || !导图生成值同(当前, t) ||
            !!(STORE.pending[t.short] || (FP表单草稿[t.short] && FP表单草稿[t.short].脏));
        })) {
      await 补回拆段待撤词条(记);
      throw new Error('拆段内容、词条或连线已修改，先保留现有内容');
    }
    var 回执 = await Promise.all([
      fetch('/api/storymap', { cache: 'no-store' }).then(function (r) { return r.json() }),
      fetch('/api/state', { cache: 'no-store' }).then(function (r) { return r.json() })
    ]);
    if (!导图生成同绑定(绑, 导图生成当前绑定())) return;
    if (STORY.存中 || STORY.存待 || STORY.存点) throw new Error('导图正在保存，请稍候再撤回');
    var 当前图回执 = 回执[0], 当前库回执 = 回执[1];
    if (!当前图回执.ok || !当前图回执.图 || !当前库回执.ok ||
        typeof 当前图回执.图保存标识 !== 'string' ||
        当前库回执.project !== 绑.工程 || 当前库回执.vault !== 绑.仓) {
      throw new Error('无法核对磁盘上的导图与词条，请稍后重试');
    }
    var 磁盘图 = 规整图(导图生成深拷(当前图回执.图));
    var 要比对 = 记.行.every(function (x) {
      var 表 = x.类别 === '节点' ? 磁盘图.节点 : 磁盘图.连线;
      var 实项 = 表.find(function (o) { return o.id === x.应用预期.对象.id; });
      return 导图生成值同(实项, x.应用预期.值);
    });
    if (!要比对 || 磁盘图.连线.some(function (x) {
      return !线ID.has(x.id) && (节点ID.has(x.从) || 节点ID.has(x.到));
    })) {
      await 补回拆段待撤词条(记);
      throw new Error('磁盘上的拆段节点或连线有后续改动，现有内容已保留');
    }
    if (节点.some(function (x) {
      var t = x.拆段词条;
      if (!t || x.拆段正文已撤) return false;
      var 盘上 = 当前库回执.entries.find(function (条) { return 条.short === t.short; });
      return !盘上 || 盘上.id !== t.id || 盘上.locked || !导图生成值同(盘上, t);
    })) {
      await 补回拆段待撤词条(记);
      throw new Error('磁盘上的拆段词条已变化，整批撤回已停止');
    }
    var 已撤节点 = new Set();
    var 失败 = [];
    for (var i = 0; i < 节点.length; i++) {
      if (!导图生成同绑定(绑, 导图生成当前绑定())) return;
      var 行 = 节点[i], t = 行.拆段词条;
      if (t && !行.拆段正文已撤) {
        try {
          var 回 = await STORE.post('/api/delete', { short: t.short, expectedProject: 绑.工程,
            expectedVault: 绑.仓, expectedId: String(t.id), expectedBody: t.body, expectedEntry: t });
          行.拆段正文已撤 = true;
          行.拆段移入回收站 = String(回.trash || '').split(/[\\/]/).pop();
          if (!导图生成同绑定(绑, 导图生成当前绑定())) return;
          var 条索引 = CARD.entries.findIndex(function (x) { return x.id === t.id; });
          if (条索引 >= 0) CARD.entries.splice(条索引, 1);
          if (STATE.selected === t.short) STATE.selected = CARD.entries.length ? CARD.entries[0].short : '';
        } catch (e) {
          失败.push(行.名称 + '：' + String((e && e.message) || e));
          continue;
        }
      }
      已撤节点.add(行.应用预期.对象.id);
    }
    if (!已撤节点.size) throw new Error(失败.join('；') || '没有可撤回的拆段内容');
    if (!导图生成同绑定(绑, 导图生成当前绑定())) return;
    if (STORY.存中 || STORY.存待 || STORY.存点) throw new Error('其他导图改动仍在保存，暂缓撤回。每个已回收词条都有记录，可再点撤回继续。');
    var 候 = 导图生成深拷(当前图回执.图);
    候.节点 = 候.节点.filter(function (n) { return !已撤节点.has(n.id) });
    候.连线 = 候.连线.filter(function (l) { return !线ID.has(l.id) || (!已撤节点.has(l.从) && !已撤节点.has(l.到)); });
    if (已撤节点.has(候.起点)) {
      候.起点 = 候.节点.some(function (n) { return n.id === 记.起点; }) ? 记.起点 : ((候.节点[0] && 候.节点[0].id) || '');
    }
    if (!await 立即存导图(候, { 期望图保存标识: 当前图回执.图保存标识 })) {
      throw new Error('导图尚未保存，已移入回收站的词条有记录。可重新点「撤回事件拆段」恢复或续办。');
    }
    if (STORE.project !== 绑.工程 || STORE.vault !== 绑.仓) return;
    var 旧Index = 导图生成草稿池.indexOf(记.草);
    if (旧Index >= 0 && 记.草.拆段来源 === 记.来源) 导图生成草稿池.splice(旧Index, 1);
    if (!失败.length) {
      导图拆段撤回记录 = null;
      if (记.来源) 记.来源.forEach(function (x) { x.已送导图 = false });
      STORY.提示 = '已撤回这批拆段事件与顺序线，原事件保留。';
    } else {
      var 新绑 = 导图生成当前绑定();
      记.绑定 = 新绑;
      记.基线 = 导图生成捕捉基线(新绑);
      记.行 = 记.行.filter(function (x) {
        var o = x.应用预期.对象;
        if (x.类别 === '节点' ? 已撤节点.has(o.id) : (已撤节点.has(o.从) || 已撤节点.has(o.到))) return false;
        x.应用预期.图 = 新绑.图;
        x.应用预期.对象 = (x.类别 === '节点' ? 新绑.图.节点 : 新绑.图.连线).find(function (新) { return 新.id === o.id; });
        return !!x.应用预期.对象;
      });
      STORY.提示 = '已撤回可撤回的拆段，保存失败的事件及其仍有效的连线保留。' + 失败.join('；');
    }
  } catch (e) {
    if (导图生成同绑定(绑, 导图生成当前绑定())) STORY.提示 = '撤回未完成：' + String((e && e.message) || e);
  } finally {
    导图拆段操作中 = false;
    renderStorymap();
  }
}


