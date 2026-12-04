/* ============================================================
   支线库.js · 思维导图左栏「支线库」+ 支线创建向导 + 机会点（task-25）
   ------------------------------------------------------------
   设计正本：P25-素材立绘联动设计-20261018.md §十八 ~ §二十一
     · 左栏常驻可折叠面板，两个 Tab：支线模板 / 机会点模板
     · 点模板（或拖到主线节点 80px 内）→ 向导 → 预览 → 创建
     · 创建必须走同一条「自动依赖生成管道」：
         事件词条（event/side，正文含【时间】+锚点）
         + 缺失变量（好感度_ / 关系_ / 次数_ / 旗_ 锚点）
         + EJS 条件词条（concept/code）
         + 导图节点（虚线框）+ 锚点虚线
         + 体检 0 红
     · 机会点挂在主线节点上：{名,类别,开启条件,在场,窗口,冷却,否决,权重}
       导图节点上用虚线小圆点标出来；右栏「机会点」区可改

   约定（和项目其它文件一样）：
     · 界面上的解释一律写成 问(...)（用户定的规矩）
     · 不直接改作者的工程数据：只有作者点「创建 / 添加 / 删除」才写
     · 纯函数（模板表 / 依赖计划 / 校验 / 锚点吸附 / 体检项）单独可测
   ============================================================ */

/* ---------- 小工具 ---------- */
function 支线逃(s) {
  var t = String(s == null ? '' : s);
  if (typeof esc === 'function') { try { return esc(t) } catch (e) {} }
  return t.replace(/[&<>"]/g, function (c) {
    return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;';
  });
}
function 支线问(说明) { return (typeof 问 === 'function') ? 问(说明) : ''; }
function 支线字(s) { return String(s == null ? '' : s).replace(/\s/g, '').length }
function 支线夹(s, n) {
  var t = String(s == null ? '' : s);
  return t.length > n ? (t.slice(0, Math.max(1, n - 1)) + '…') : t;
}
function 支线去空(s) { return String(s == null ? '' : s).trim() }
function 支线拆词(s) {
  return String(s == null ? '' : s).split(/[、,，;；\n]+/).map(function (x) { return x.trim() }).filter(function (x) { return !!x });
}

/* ---------- 主动来信数据层（2026-11-26）
   ------------------------------------------------------------
   规范写入键：节点.支线.主动联系
   兼容读取：节点.主动联系（旧扁平位置）、主动联系.来信 / 内容、
             主动联系.标题/正文/消息/人物/演出/场景/台词们、
             选项.接受/婉拒/改期、上次联系变量。
   改期门槛：只有 主动联系.改期选项 非空才出现第三键；改期后可再邀默认不写。
   未识别字段原样保留；数据层只负责归一，界面控件见 支线向导HTML() 与 支线读主动来信()。 */
function 支线对象(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }
function 支线有键(x, k) { return !!x && Object.prototype.hasOwnProperty.call(x, k); }
function 支线克隆(x) {
  if (x === undefined) return undefined;
  try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; }
}
function 支线有值(x) {
  if (x === undefined || x === null) return false;
  if (typeof x === 'string') return x.trim() !== '';
  if (Array.isArray(x)) return x.length > 0;
  if (typeof x === 'object') return Object.keys(x).length > 0;
  return true;
}
function 支线数(x, 缺) {
  var n = Number(x);
  return isFinite(n) ? n : (缺 == null ? 0 : 缺);
}
function 支线夹整(x, 小, 大, 缺) {
  var n = Math.floor(支线数(x, 缺 == null ? 0 : 缺));
  return Math.max(小, Math.min(大, n));
}
function 支线并入(旧, 新) {
  var 出 = 支线对象(支线克隆(旧));
  var 新0 = 支线对象(新);
  Object.keys(新0).forEach(function (k) {
    var nv = 新0[k], ov = 出[k];
    if (nv && typeof nv === 'object' && !Array.isArray(nv) && ov && typeof ov === 'object' && !Array.isArray(ov)) {
      出[k] = 支线并入(ov, nv);
    } else {
      出[k] = 支线克隆(nv);
    }
  });
  return 出;
}
function 支线主动来信合并(联) {
  var x = 支线对象(联);
  var 来信 = 支线对象(x.来信);
  var 内容 = 支线对象(x.内容);
  var 出 = {};
  Object.keys(内容).forEach(function (k) { 出[k] = 支线克隆(内容[k]); });
  Object.keys(来信).forEach(function (k) { 出[k] = 支线克隆(来信[k]); });
  /* 引擎口径：扁平键优先；正文旧别名是 消息；场景即使空串也算显式覆盖。 */
  if (支线有值(x.标题)) 出.标题 = 支线克隆(x.标题);
  if (支线有值(x.正文)) 出.正文 = 支线克隆(x.正文);
  else if (支线有值(x.消息)) 出.正文 = 支线克隆(x.消息);
  if (x.场景 !== undefined && x.场景 !== null) 出.场景 = 支线克隆(x.场景);
  ['人物', '演出', '台词们'].forEach(function (k) {
    if (支线有值(x[k])) 出[k] = 支线克隆(x[k]);
  });
  return 出;
}
function 支线主动联系规整(源, 环) {
  if (源 === undefined || 源 === null) return null;
  var 源0 = 支线对象(源);
  if (!Object.keys(源0).length) return null;
  var 出 = 支线克隆(源0) || {};
  ['启用', '婉拒后可再邀', '改期后可再邀', '允许无时间门'].forEach(function (k) {
    if (出[k] !== undefined) 出[k] = (出[k] === true || String(出[k]).toLowerCase() === 'true');
  });
  if (出.未见天 !== undefined) 出.未见天 = 支线夹整(出.未见天, 0, 365, 0);
  if (出.冷却天 !== undefined) 出.冷却天 = 支线夹整(出.冷却天, 0, 365, 0);
  if (出.婉拒间隔 !== undefined && 出.婉拒间隔 !== null && 支线去空(出.婉拒间隔) !== '') 出.婉拒间隔 = 支线夹整(出.婉拒间隔, 0, 365, 0);
  if (出.改期间隔 !== undefined && 出.改期间隔 !== null && 支线去空(出.改期间隔) !== '') 出.改期间隔 = 支线夹整(出.改期间隔, 0, 365, 0);
  if (出.最早天 !== undefined) 出.最早天 = 支线夹整(出.最早天, 0, 999, 0);
  if (出.最晚天 !== undefined) 出.最晚天 = 支线夹整(出.最晚天, 0, 999, 0);
  if (出.次数上限 !== undefined) 出.次数上限 = Math.max(1, Math.min(99, 支线夹整(出.次数上限, 1, 99, 1)));
  if (出.优先级 !== undefined) 出.优先级 = 支线数(出.优先级, 0);
  if (出.好感 !== undefined) 出.好感 = 支线数(出.好感, 0);
  if (出.关系 !== undefined) 出.关系 = 支线去空(出.关系);
  if (出.角色 !== undefined) 出.角色 = 支线去空(出.角色);
  ['时间变量', '上次见面变量', '接受变量', '婉拒变量'].forEach(function (k) {
    if (出[k] !== undefined) 出[k] = 支线去空(出[k]);
  });
  ['接受选项', '婉拒选项', '改期选项'].forEach(function (k) {
    if (出[k] !== undefined) 出[k] = String(出[k] == null ? '' : 出[k]).trim();
  });
  if (支线有值(出.上次联系变量)) {
    if (!支线有值(出.上次主动联系变量)) 出.上次主动联系变量 = 支线克隆(出.上次联系变量);
    delete 出.上次联系变量;
  }
  var 选项 = 支线对象(出.选项);
  if (Object.keys(选项).length) {
    if (支线有值(选项.接受)) 出.接受选项 = String(选项.接受).trim();
    if (支线有值(选项.婉拒)) 出.婉拒选项 = String(选项.婉拒).trim();
    if (支线有值(选项.改期)) 出.改期选项 = String(选项.改期).trim();
    delete 选项.接受; delete 选项.婉拒; delete 选项.改期;
    if (Object.keys(选项).length) 出.选项 = 选项; else delete 出.选项;
  }
  var 来 = 支线主动来信合并(出);
  if (Object.keys(来).length) 出.来信 = 来;
  else if (出.来信 !== undefined) 出.来信 = 支线对象(出.来信);
  delete 出.内容;
  ['标题', '正文', '消息', '人物', '演出', '场景', '台词们'].forEach(function (k) { delete 出[k]; });
  return 出;
}
/* 收信配乐只读现有节点的变量触发规则：「进入节点」发生在赴约后，不能算作收信配乐。
   这里只生成入口摘要，不把音乐规则复制进主动联系或来信数据。 */
function 支线收信配乐规则(c) {
  var n = (c && c.换) ? 支线旧支线(c) : null;
  var 列 = (n && Array.isArray(n.变量触发)) ? n.变量触发 : [];
  return 列.filter(function (r) {
    var 动 = 支线对象(r && r.动作);
    var 类 = String(动.类型 || '');
    return String((r && r.时机) || '') === '收到来信' && (类 === 'BGM' || 类 === '停止BGM');
  });
}
function 支线收信配乐摘要(c) {
  var 规则 = 支线收信配乐规则(c);
  var 尾 = '；「进入节点」是赴约后';
  if (!规则.length) return '收信配乐：尚未设置（只看「收到来信」时机的 BGM / 停止 BGM）' + 尾;
  var 文 = 规则.slice(0, 3).map(function (r, i) {
    var 动 = 支线对象(r && r.动作);
    if (String(动.类型 || '') === '停止BGM') return '停曲';
    var 名 = 支线去空(动.名称) || 支线去空(动.代号) || ('第 ' + (i + 1) + ' 条未选曲');
    return 'BGM《' + 支线夹(名, 24) + '》';
  });
  if (规则.length > 3) 文.push('另 ' + (规则.length - 3) + ' 条');
  return '收信配乐：' + 文.join('、') + '（收到来信、玩家决定前）' + 尾;
}
function 支线旧支线(c) {
  if (!c || !c.换) return null;
  try {
    /* 卡内剧情编辑时 STORY.图 是空的，旧节点在 STORY.卡内剧情.图 里；
       两处都只读查找，不把候选图写回。 */
    var 图们 = [];
    if (STORY.图 && Array.isArray(STORY.图.节点)) 图们.push(STORY.图);
    if (STORY.卡内剧情 && STORY.卡内剧情.图 && Array.isArray(STORY.卡内剧情.图.节点)) 图们.push(STORY.卡内剧情.图);
    for (var g = 0; g < 图们.length; g++) {
      var ns = 图们[g].节点;
      for (var i = 0; i < ns.length; i++) {
        if (ns[i] && String(ns[i].id) === String(c.换)) return ns[i];
      }
    }
  } catch (e) {}
  return null;
}
function 支线旧主动联系(c) {
  var n = 支线旧支线(c);
  if (!n) return null;
  var a = 支线数据(n);
  var 有扁平 = 支线有键(n, '主动联系');
  var 有嵌套 = !!(a && 支线有键(a, '主动联系'));
  if (!有扁平 && !有嵌套) return null;
  /* 双源只在读旧数据时规范并入：先各自迁别名，再嵌套覆盖重叠字段；
     递归合并保留两边未识别字段和嵌套信息。空对象也保留为显式空源。 */
  var 环 = 支线主动联系环境(c);
  var 扁 = 有扁平 ? 支线主动联系规整(n.主动联系, 环) : null;
  var 嵌 = 有嵌套 ? 支线主动联系规整(a.主动联系, 环) : null;
  if (!扁 && !嵌) return {};
  return 支线并入(扁, 嵌);
}
function 支线人物键(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return '';
  var 键们 = ['角色', '名', '人物', '名字'];
  for (var i = 0; i < 键们.length; i++) {
    if (支线有键(x, 键们[i]) && 支线去空(x[键们[i]])) return 键们[i];
  }
  for (var j = 0; j < 键们.length; j++) if (支线有键(x, 键们[j])) return 键们[j];
  return '角色';
}
function 支线人物名(x) {
  if (typeof x === 'string') return x.trim();
  var 键 = 支线人物键(x);
  return 键 ? 支线去空(x[键]) : '';
}
function 支线人物改名(x, 新名) {
  if (typeof x === 'string') return 新名;
  var 出 = {};
  Object.keys(x).forEach(function (k) { 出[k] = x[k]; });
  出[支线人物键(x)] = 新名;
  return 出;
}
function 支线人物主位(人们) {
  var 首 = -1;
  for (var i = 0; i < 人们.length; i++) {
    if (!支线人物名(人们[i])) continue;
    if (首 < 0) 首 = i;
    var x = 人们[i];
    if (x && typeof x === 'object' && !Array.isArray(x) && String(x.主次 || '') === '主') return i;
  }
  return 首;
}
function 支线节点主角(n) {
  var 人 = (n && Array.isArray(n.人物)) ? n.人物 : [];
  var 位 = 支线人物主位(人);
  return 位 >= 0 ? 支线人物名(人[位]) : '';
}
/* 规则联系人只用于判断向导有没有主动改角色；场上主角另从人物阵容取。 */
function 支线规则联系人(n) {
  var a = 支线数据(n) || {};
  return 支线去空(a.角色) || 支线节点主角(n);
}
/* 编辑旧支线时，历史入口曾把「内容标题」误当角色传进默认草稿。
   打开向导时记录显示基线；最终草稿带基线时原样尊重作者输入（含清空），
   没有基线的旧调用才回正这个已知历史值。 */
function 支线草角色(c) {
  var 角色 = 支线去空(c && c.角色);
  if (c && 支线有键(c, '_角色编辑基线')) return 角色;
  var n = 支线旧支线(c);
  if (!n) return 角色;
  var a = 支线数据(n) || {};
  var 旧题 = 支线去空(a.内容 && a.内容.标题);
  var 旧角 = 支线规则联系人(n);
  if (!旧角) return 角色;
  if (!角色 || (旧题 && 角色 === 旧题 && 角色 !== 旧角)) return 旧角;
  return 角色;
}
/* 支线自己的时间层（和 主动联系.最早天/最晚天、节点.时间.段/说明 分开）：
   草稿.时间 = { 最早天?: number|string|'', 最晚天?: number|string|'' }
   - 键存在且为空 = 作者清空该层限制（落盘删键）；
   - 键不存在 = 作者没编辑，旧节点 支线.时间 里的值/未知键原样保留；
   - 0 是有效天，不等于留空；旧节点只在回读/基线里出现，不因普通保存重写。 */
var 支线时间键们 = ['最早天', '最晚天'];
function 支线时间键(键) { return 支线时间键们.indexOf(String(键)) >= 0; }
function 支线时间值(v) {
  if (v === undefined) return undefined;
  if (v === null) return '';
  var s = 支线去空(v);
  if (s === '') return '';
  return 支线夹整(s, 0, 999, 0);
}
function 支线时间取编辑(基线, 已编辑, 草时) {
  var 出 = 支线对象(支线克隆(已编辑));
  var 现值 = 支线克隆(支线对象(基线)) || {};
  Object.keys(出).forEach(function (键) {
    if (!支线时间键(键)) { delete 出[键]; return; }
    var 新 = 支线时间值(出[键]);
    if (新 === '') delete 现值[键];
    else if (新 !== undefined) 现值[键] = 新;
    else delete 出[键];
  });
  /* 已规整过的草稿再被界面改值：和现值比，按键覆盖/清空；
     旧值没动的键保持“未编辑”，不会被整段重写。 */
  Object.keys(支线对象(草时)).forEach(function (键) {
    if (!支线时间键(键)) return;
    var 新 = 支线时间值(草时[键]);
    if (新 === undefined) return;
    var 原 = 支线时间值(现值[键]);
    if (新 === '') {
      if (支线有键(现值, 键)) 出[键] = '';
    } else if (!支线有键(现值, 键) || 原 !== 新) {
      出[键] = 新;
    }
  });
  return 出;
}
function 支线时间草稿(c) {
  var 草时 = 支线对象(c && c.时间);
  var 基线 = {}, 编辑 = {};
  if (c && 支线有键(c, '_时间编辑')) {
    基线 = 支线对象(c._时间编辑基线);
    编辑 = 支线时间取编辑(基线, c._时间编辑, 草时);
  } else {
    var n = 支线旧支线(c);
    基线 = 支线对象(n && n.支线 && n.支线.时间);
    编辑 = 支线时间取编辑(基线, {}, 草时);
  }
  var 值 = 支线克隆(基线) || {};
  Object.keys(编辑).forEach(function (键) {
    var 新 = 支线时间值(编辑[键]);
    if (新 === '') delete 值[键];
    else if (新 !== undefined) 值[键] = 新;
  });
  return { 值: 值, 基线: 基线, 编辑: 编辑 };
}
function 支线时间补丁(旧时, 草) {
  var 旧 = 支线对象(旧时);
  var 基线 = (草 && 支线有键(草, '_时间编辑基线')) ? 支线对象(草._时间编辑基线) : 旧;
  var 编辑 = 支线时间取编辑(基线, (草 && 支线有键(草, '_时间编辑')) ? 草._时间编辑 : {}, 草 && 草.时间);
  var 出 = 支线克隆(旧) || {};
  var 有变 = false;
  Object.keys(编辑).forEach(function (键) {
    var 新 = 支线时间值(编辑[键]);
    if (新 === '') {
      if (支线有键(出, 键)) { delete 出[键]; 有变 = true; }
    } else if (新 !== undefined && !支线同值(出[键], 新)) {
      出[键] = 新; 有变 = true;
    }
  });
  return { 有变: 有变, 时间: 出, 删除: Object.keys(出).length === 0 };
}
function 支线来信父日期(c,键) {
  var 编 = 支线对象(c && c._时间编辑);
  if (支线有键(编, 键)) return 支线夹整(编[键], 0, 999, 0);
  var 时 = 支线对象(c && c.时间);
  if (!支线有键(时, 键)) {
    var n = 支线旧支线(c);
    时 = 支线对象(n && n.支线 && n.支线.时间);
  }
  return 支线夹整(时[键], 0, 999, 0);
}
/* 日期输入框只显示有效天；0 必须显示为 "0"，不能当成空。 */
function 支线日期显示值(v) {
  var 值 = 支线时间值(v);
  return (值 === undefined || 值 === '') ? '' : String(值);
}
/* 子来信留空时用父日期做 placeholder 提示；只读显示，不写子层数据。 */
function 支线日期继承提示(时, 键) {
  var 值 = 支线时间值(支线对象(时)[键]);
  return (值 === undefined || 值 === '') ? '继承父窗口：不限' : '继承父窗口：第' + 值 + '天';
}
function 支线更新子日期提示(c) {
  if (typeof document === 'undefined') return;
  var 时 = 支线对象(c && c.时间);
  [['st-wz-最早天', '最早天'], ['st-wz-最晚天', '最晚天']].forEach(function (项) {
    var 输 = document.getElementById(项[0]);
    if (!输) return;
    输.placeholder = 支线日期继承提示(时, 项[1]);
  });
}
function 支线主动联系环境(c) {
  return {
    频率: 支线对象(c && c.频率),
    条件: 支线对象(c && c.条件),
    时间: 支线对象(c && c.时间),
    变量: 支线对象(c && c.变量),
    角色: 支线去空(c && c.角色)
  };
}
function 支线主动联系草稿(c) {
  /* 只有“没有这个键”才读旧节点；null / {} 是作者的显式清空，不能回落旧值。 */
  var 源 = (c && 支线有键(c, '主动联系')) ? c.主动联系 : 支线旧主动联系(c);
  if (源 === null || 源 === undefined) return null;
  return 支线主动联系规整(源, 支线主动联系环境(c));
}
/* 与运行引擎同一优先级：显式「主动联系.启用」优先，缺省才退回「频率.主动」。
   旧节点的主动联系也要走规整，兼容旧字符串布尔值；没有显式启用时不擅自迁移老卡。 */
function 支线主动开关(c) {
  var 联 = 支线主动联系草稿(c);
  if (联 && 联.启用 !== undefined) return 联.启用 === true;
  return !!((c && c.频率) && c.频率.主动);
}
function 支线运行账(变量) {
  var 看 = 变量;
  if (typeof 看 === 'string') { try { 看 = JSON.parse(看); } catch (e) { 看 = {}; } }
  看 = 支线对象(看);
  var 账 = 看._支线运行;
  if (typeof 账 === 'string') { try { 账 = JSON.parse(账); } catch (e) { 账 = {}; } }
  return 支线对象(账);
}
function 支线主动联系见面记录(变量, 角色) {
  var 账 = 支线运行账(变量);
  var 记 = 支线对象(账.见面)[String(角色 == null ? '' : 角色)];
  if (!记 || !支线有值(记.天)) return null;
  return { 天: 支线数(记.天, 0), 节点: String(记.节点 || ''), 会话: String(记.会话 || '') };
}
function 支线主动联系真实天数(变量, 角色, 时间变量) {
  var 看 = 变量;
  if (typeof 看 === 'string') { try { 看 = JSON.parse(看); } catch (e) { 看 = {}; } }
  看 = 支线对象(看);
  var 名 = 支线去空(时间变量) || 'story_day';
  var 今 = 支线数(看[名], 0);
  var 记 = 支线主动联系见面记录(变量, 角色);
  if (!记 || !(今 > 0) || !(记.天 > 0)) return null;
  return Math.max(0, Math.floor(今) - Math.floor(记.天));
}

/* ============================================================
   条件组 / 收束组 / 内容分流（2026-11-25）
   ------------------------------------------------------------
   形状和导图连线完全一致：条件们 = [{变量,比较,值,逻辑}]，
   组合模式 = '且' | '或'，逻辑方式 = '' | '逐条'。
   比较符最终交给 EJS接口.比较()（门槛 / EJS 的唯一真源），
   归一 / 反解优先走 storymap-linked.js 的 归一比较符 / 页面比较符 /
   解析条件值，本文件只在旧环境没载入它们时兜底 —— 不另立语法。
   旧支线没有这些字段：规整后一律为空，生成物与以前逐字一致。
   ============================================================ */
var 支线比较符表 = { '≥': '≥', '<=': '≤', '≤': '≤', '>=': '≥', '>': '>', '<': '<', '=': '=', '==': '=', '===': '=', '≠': '≠', '!=': '≠', '<>': '≠' };
function 支线归一比较(比) {
  if (typeof 归一比较符 === 'function') { try { return 归一比较符(比) } catch (e0) {} }
  var s = String(比 == null ? '' : 比).trim();
  return 支线比较符表[s] || '≥';
}
function 支线比转ASCII(比) {
  if (typeof 页面比较符 === 'function') { try { return 页面比较符(比) } catch (e0) {} }
  var s = 支线归一比较(比);
  if (s === '≥') return '>=';
  if (s === '≤') return '<=';
  if (s === '≠') return '!=';
  return s;
}
function 支线条件值(v) {
  if (typeof 解析条件值 === 'function') { try { return 解析条件值(v) } catch (e0) {} }
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  var s = String(v == null ? '' : v).trim().replace(/^['"]|['"]$/g, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  return s;
}
function 支线条件们规整(行们) {
  if (!Array.isArray(行们)) return [];
  var 出 = [];
  行们.forEach(function (raw) {
    if (!raw || typeof raw !== 'object') return;
    var 变量 = 支线去空(raw.变量);
    if (!变量) return;
    出.push(支线并入(raw, { 变量: 变量, 比较: 支线归一比较(raw.比较), 值: 支线条件值(raw.值), 逻辑: raw.逻辑 === '或' ? '或' : '且' }));
  });
  return 出;
}
function 支线条件们有(行们) { return 支线条件们规整(行们).length > 0; }
function 支线条件变量们(行们) {
  var 出 = [];
  支线条件们规整(行们).forEach(function (c) { if (c.变量 && 出.indexOf(c.变量) < 0) 出.push(c.变量) });
  return 出;
}
function 支线字面(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return "'" + String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
function 支线条件组EJS(行们, 组合模式, 逻辑方式, 手写ejs) {
  var 手写 = 支线去空(手写ejs);
  if (手写) return 手写;
  var 条 = 支线条件们规整(行们);
  if (!条.length) return '';
  var 原子 = function (c) {
    if (typeof EJS接口 !== 'undefined' && EJS接口 && typeof EJS接口.比较 === 'function') {
      try { return EJS接口.比较(c.变量, 支线比转ASCII(c.比较), c.值) } catch (e0) {}
    }
    return "getvar('" + String(c.变量).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "') " + 支线比转ASCII(c.比较) + ' ' + 支线字面(c.值);
  };
  if (String(逻辑方式 || '') === '逐条') {
    var 且 = 条.filter(function (c) { return c.逻辑 !== '或' });
    var 或 = 条.filter(function (c) { return c.逻辑 === '或' });
    var 且E = 且.map(原子).join(' && ');
    var 或E = 或.map(原子).join(' || ');
    if (且E && 或E) return '(' + 且E + ') || (' + 或E + ')';
    return 且E || 或E;
  }
  return 条.map(原子).join(组合模式 === '或' ? ' || ' : ' && ');
}
function 支线条件组人话(行们, 组合模式, 逻辑方式, 手写ejs) {
  var 手写 = 支线去空(手写ejs);
  if (手写) return '手写 EJS：' + 手写;
  var 条 = 支线条件们规整(行们);
  if (!条.length) return '';
  var 原子 = function (c) { return c.变量 + ' ' + c.比较 + ' ' + String(c.值) };
  if (String(逻辑方式 || '') === '逐条') {
    var 且 = 条.filter(function (c) { return c.逻辑 !== '或' });
    var 或 = 条.filter(function (c) { return c.逻辑 === '或' });
    var 且说 = 且.map(原子).join(' 且 ');
    var 或说 = 或.map(原子).join(' 或 ');
    if (且说 && 或说) return '(' + 且说 + ') 或 ' + 或说;
    return 且说 || 或说;
  }
  return 条.map(原子).join(组合模式 === '或' ? ' 或 ' : ' 且 ');
}
function 支线键(规) {
  var c = 规 || {};
  return 支线去空((c.内容 && c.内容.标题) || '').replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, '').trim() || String(c.模板 || '支线');
}
function 支线收束有(规) {
  var s = (规 && 规.收束) || {};
  return !!(s.启用 && (支线去空(s.手写ejs) || 支线条件们有(s.条件们)));
}
function 支线结束旗名(规) {
  var 键 = 支线键(规);
  var 人 = 支线去空(规 && 规.角色);
  return '旗_' + (人 ? 人 + '_' : '') + 键 + '_结束';
}
function 支线收束EJS(规) {
  var s = (规 && 规.收束) || {};
  if (!s.启用) return '';
  return 支线条件组EJS(s.条件们, s.组合模式, s.逻辑方式, s.手写ejs);
}
function 支线收束人话(规) {
  var s = (规 && 规.收束) || {};
  if (!s.启用) return '';
  return 支线条件组人话(s.条件们, s.组合模式, s.逻辑方式, s.手写ejs);
}
function 支线冷却EJS(规, 变量) {
  var m = 支线次数模式(规 && 规.频率);
  if (m !== '限定' || !变量 || !变量.次数) return '';
  var n = 支线次数上限(规.频率);
  if (!(n >= 1)) return '';
  return 'getvar("' + 变量.次数 + '") >= ' + n;
}
function 支线分流规整(分流们) {
  if (!Array.isArray(分流们)) return [];
  var 出 = [];
  分流们.forEach(function (raw, i) {
    if (!raw || typeof raw !== 'object') return;
    var 名 = 支线去空(raw.名) || ('分流' + (i + 1));
    var 正 = String(raw.正文 == null ? '' : raw.正文);
    var 条 = 支线条件们规整(raw.条件们);
    var 手 = 支线去空(raw.手写ejs);
    if (!正.trim() && !条.length && !手) return;
    出.push(支线并入(raw, { 名: 名, 条件们: 条, 组合模式: raw.组合模式 === '或' ? '或' : '且', 逻辑方式: raw.逻辑方式 === '逐条' ? '逐条' : '', 手写ejs: 手, 正文: 正 }));
  });
  return 出;
}
function 支线条件行检查(行们, 标签) {
  var 错 = [];
  (Array.isArray(行们) ? 行们 : []).forEach(function (raw, i) {
    if (!raw || typeof raw !== 'object') return;
    var 变量 = 支线去空(raw.变量);
    if (!变量) return;
    var 位 = 标签 + '第 ' + (i + 1) + ' 行';
    if (!支线去空(raw.比较)) 错.push(位 + '没选比较符');
    if (raw.值 === undefined || raw.值 === null || String(raw.值).trim() === '') 错.push(位 + '没填值');
    if (!/^[\u4e00-\u9fa5A-Za-z_][\w\u4e00-\u9fa5]*$/.test(变量)) 错.push(位 + '变量名不合法：' + 变量);
  });
  return 错;
}
function 支线EJS检查(文本, 标签) {
  var t = 支线去空(文本);
  if (!t) return [];
  if (typeof EJS接口 !== 'undefined' && EJS接口 && typeof EJS接口.校验 === 'function') {
    try {
      var r = EJS接口.校验(t);
      if (r && r.ok) return [];
      return ((r && r.问题) || ['EJS 不合法']).map(function (x) { return 标签 + '：' + x });
    } catch (e0) {}
  }
  return [];
}
function 支线当前() {
  try {
    if (typeof STORY === 'undefined' || !STORY || !STORY.图) return null;
    if (!STORY.选中) return null;
    return (STORY.图.节点 || []).filter(function (n) { return n && n.id === STORY.选中 })[0] || null;
  } catch (e) { return null }
}
function 支线条目们() {
  try { return (typeof CARD !== 'undefined' && CARD && CARD.entries) ? CARD.entries : [] } catch (e) { return [] }
}

/* ============================================================
   一、支线模板表（galgame 常见五组 · 设计 §十八）
   ------------------------------------------------------------
   每个模板自带：默认频率 / 主动性 / 好感阈值 / 关系门 / 机会类别 /
   否决 / 正文原则（只写动机+表现原则，不写死台词与场景）。
   ============================================================ */
var 支线分组表 = [
  { 大类: '互动', 说明: '关系往前推一步的主动动作', 子类: [
    { 名: '主动牵手', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 40, 关系: '好感以上', 亲密: true, 机会: ['亲密', '日常'], 否决: ['战斗中', '危机'],
      动机: '她想靠近你，又怕太明显，于是从最小的一步开始试探。',
      正文: '她先一步靠近，指尖试探着碰到你的手背 —— 不像告白，更像确认。写她犹豫的那一下：缩回去又伸出来，或干脆把手塞进你掌心装作随口。牵上之后别急着说话，让沉默替她把意思说完；若被拒绝就自然收回，不闹脾气，隔几场再试。' },
    { 名: '拥抱', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 50, 关系: '好感以上', 亲密: true, 机会: ['亲密', '日常'], 否决: ['战斗中', '危机'],
      动机: '她需要一个能靠一下的地方，而你正好在。',
      正文: '理由要小：冷了、累了、刚被吓到，都行。她从侧面或背后靠过来，把重量交给你一会儿，再若无其事地退开。写呼吸与停顿，别写长台词。抱过之后的余温要带进下一场 —— 她说话会不自觉更轻，或故意更冷淡。' },
    { 名: '亲吻', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 70, 关系: '亲密', 亲密: true, 机会: ['亲密'], 否决: ['战斗中', '危机', '公共场合'],
      动机: '气氛已经推到临界，只差谁先动。',
      正文: '先有铺垫：眼神停住、呼吸变近、谁都没先退。可以由她主动，但动机要真实（怕失去、刚重逢、酒意、赌气），不能凭空发生。亲完必须有后果：退开、装没事，或干脆把话挑明。别在公共场合、战斗或危机里发生。' },
    { 名: '邀约', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 40, 关系: '普通以上', 亲密: false, 机会: ['日常', '亲密'], 否决: ['战斗中', '危机'],
      动机: '她想和你单独待一会儿，但不想把话说得太直。',
      正文: '她提出一起去某个地方，理由具体（顺路、有事要问、想让你看样东西），而不是「我们出去约会吧」。写她怎么把话说得像顺便，又在你答应时露出藏不住的期待。被拒绝也别纠缠，只把下次的线头留下。' },
    { 名: '安慰', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 20, 关系: '普通以上', 亲密: false, 机会: ['日常', '战斗', '剧情'], 否决: ['战斗中'],
      动机: '她看见你不对劲，想管又怕越界。',
      正文: '她察觉你不痛快，但不会直接问。先做点小事：递水、坐旁边、把你手里的活接过去，再给一句不算安慰的安慰。写克制 —— 她想靠近又怕越界；你若开口，她才顺势留下。她走的时候会多留一句没头没尾的叮嘱。' },
    { 名: '吃醋', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 50, 关系: '好感以上', 亲密: false, 机会: ['日常', '剧情'], 否决: ['战斗中', '危机'],
      动机: '她看见你和别人走得近，嘴上不认，行为先露馅。',
      正文: '她看见你和别人亲近，先沉默，再用别扭的方式表达：突然冷淡、话里带刺、把原本要给你的东西收回去。写她不承认吃醋，却在细节里露馅。别写成撒泼；给她台阶，也给你察觉的机会。' },
    { 名: '送礼物', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 30, 关系: '普通以上', 亲密: false, 机会: ['日常', '节日'], 否决: ['战斗中'],
      动机: '她准备了一样东西，找借口送到你手里。',
      正文: '礼物要有来历：自己做的、路上捡的、早就买好一直没敢给。递过来时先解释用途，再观察你的反应。写手忙脚乱与故作随意之间那点差。收到之后她的高兴藏在后面几场的小动作里，不必当场说破。' }
  ] },
  { 大类: '再登场', 说明: '久未出场 / 意外撞见 / 重逢', 子类: [
    { 名: '主动回归', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 40, 关系: '普通以上', 亲密: false, 机会: ['日常', '休息'], 否决: ['战斗中', '危机', '决裂'],
      动机: '她很久没出现了，这次是自己找上来的。',
      正文: '她很久没出现了，这次主动找上来：来信、托人带话、在你常去的地方等着。先给出「为什么现在回来」的理由（听说你出事、期限到了、只是路过），再写她的克制 —— 不质问你去哪了，只确认你还在。别瞬移出现，给她赶来的过程。' },
    { 名: '意外相遇', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: false, 好感: 0, 关系: '任意', 亲密: false, 机会: ['意外'], 否决: ['战斗中'],
      动机: '在没预料的地方撞上，谁都没准备好。',
      正文: '在没预料的地点撞见：她先愣住，接着用一句不相干的话遮掩。按当前关系定性 —— 决裂就冷淡点头，普通就寒暄两句，好感以上才多一点停留。写环境声先停一拍，再让人物开口。' },
    { 名: '久别重逢', 频率: { 可重复: false, 上限: 1, 范围: '整局' }, 主动: false, 好感: 50, 关系: '任意', 亲密: false, 机会: ['剧情', '日常'], 否决: ['战斗中'],
      动机: '隔了太久，久到两个人都要重新认一遍。',
      正文: '隔了很长一段时间再见。先写你认不出她的那半秒（发型、衣着、气质变了），再写她认出你时的反应。别急着叙旧，让两个人先把「原来是你」消化掉。重逢后的第一句话要短，短到有点尴尬才对。' }
  ] },
  { 大类: '关系', 说明: '决裂 / 重逢 / 复合契机 / 误会试探', 子类: [
    { 名: '决裂', 频率: { 可重复: false, 上限: 1, 范围: '整局' }, 主动: true, 好感: 0, 关系: '非决裂', 亲密: false, 机会: ['剧情'], 否决: ['战斗中'],
      动机: '矛盾攒到头了，她把话说死。',
      正文: '矛盾不是一天攒成的。写导火索之前先有一句「其实早就……」，再把话说死：她提出分开，理由具体且站得住。别让她哭着求你留下；决裂要干脆，但留一处没说完的细节。决裂后关系变量变「决裂」，好感不一定要降。' },
    { 名: '决裂重逢', 频率: { 可重复: false, 上限: 1, 范围: '整局' }, 主动: false, 好感: 30, 关系: '决裂', 亲密: false, 机会: ['剧情', '日常'], 否决: ['战斗中'],
      动机: '决裂之后第一次正面碰上，两个人都装作没事。',
      正文: '决裂之后第一次正面碰上。谁都装作不在意，又都记得对方的习惯。她可能还按老样子给你留了位置，反应过来后立刻冷下去。写克制的关心：话到嘴边改成公事公办。不要复合，只把裂缝摊开给人看。' },
    { 名: '复合契机', 频率: { 可重复: false, 上限: 1, 范围: '整局' }, 主动: true, 好感: 50, 关系: '决裂', 亲密: false, 机会: ['剧情', '日常'], 否决: ['战斗中', '危机'],
      动机: '一件小事把两个人重新推到一处，谁都不肯先认输。',
      正文: '一件小事把两个人重新推到一处：共同的麻烦、旧物、别人的误会。她先松口，但不认输 —— 用「这次先这样」给自己留台阶。写她试探你的态度，也写你接不接。复合与否交给选择，别自动和好。' },
    { 名: '误会试探', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: true, 好感: 40, 关系: '任意', 亲密: false, 机会: ['日常', '剧情'], 否决: ['战斗中'],
      动机: '她听说了半截话，往坏处想，又不肯直接问。',
      正文: '她听到或看到半截话，就往坏处想。接下来几场都用反话和试探：故意提起那个人、问你「她是谁」、把话题绕回同一件事。写她想问又不敢问的样子。误会不点破，留到后面几场再解。' }
  ] },
  { 大类: '日常', 说明: '闲聊 / 训练 / 打工 / 收集', 子类: [
    { 名: '闲聊', 频率: { 可重复: true, 上限: 2, 范围: '每章' }, 主动: false, 好感: 20, 关系: '任意', 亲密: false, 机会: ['日常', '休息'], 否决: ['战斗中', '危机'],
      动机: '没别的目的，就是想和你说几句话。',
      正文: '没有目的的一次说话。挑一个具体的小话题（天气、吃的、路上见闻），让她说几句自己的看法。写她放松时的语气差异 —— 熟人面前和在生人面前不一样。别推进主线，也别塞伏笔，让这一场只是喘口气。' },
    { 名: '训练', 频率: { 可重复: true, 上限: 2, 范围: '每章' }, 主动: false, 好感: 20, 关系: '任意', 亲密: false, 机会: ['日常', '休息'], 否决: ['战斗中', '危机'],
      动机: '她在练本事，你正好能搭把手。',
      正文: '她在练某样东西（剑、乐器、投篮、台词），你路过或被拉去搭手。写她认真时的样子和不服输的劲；练到一半出个小岔子，气氛松下来。训练内容不必专业，重点是两个人一起把时间用掉。' },
    { 名: '打工', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: false, 好感: 20, 关系: '任意', 亲密: false, 机会: ['日常'], 否决: ['战斗中', '危机'],
      动机: '她临时接了份活，你在旁边看见她另一面。',
      正文: '她临时接了份活（店里帮忙、搬运、发传单），你撞见或被叫去搭把手。写她在工作里的另一面：麻利、抱怨、对客人客气、对你随意。收工时分享一点报酬（吃的、分成），关系在日常里往前走一格。' },
    { 名: '收集', 频率: { 可重复: true, 上限: 2, 范围: '每章' }, 主动: false, 好感: 20, 关系: '任意', 亲密: false, 机会: ['日常', '收集'], 否决: ['战斗中', '危机'],
      动机: '她在攒一样东西，差最后一个。',
      正文: '她在攒某样东西（票根、石头、旧唱片），拉你一起找。写她讲起收藏时眼睛发亮，也写她舍不得送又硬要塞给你一件的矛盾。收集本身不必完成，留一个还能继续找的理由；下一次她会记得叫上你。' }
  ] },
  { 大类: '战斗·危机', 说明: '并肩 / 救援 / 牺牲', 子类: [
    { 名: '并肩', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: false, 好感: 30, 关系: '普通以上', 亲密: false, 机会: ['战斗'], 否决: [],
      动机: '这一场必须一起打，谁也不能退。',
      正文: '战斗里两个人背靠背。写配合：谁先出手、谁补位、彼此不用说话也知道下一步。别写招式细节，写信任 —— 她在你身后时你敢把后背交出去。打完给一个喘息的小动作：递水、拍肩、互相看一眼。' },
    { 名: '救援', 频率: { 可重复: true, 上限: 1, 范围: '每章' }, 主动: false, 好感: 30, 关系: '普通以上', 亲密: false, 机会: ['战斗', '剧情'], 否决: [],
      动机: '她陷进危险，你只能现在赶过去。',
      正文: '她陷进危险，你赶到（或反过来）。写赶路时的慌与到现场后的稳，先解决眼前问题再谈情绪。被救的人不说谢谢，改用别的方式记着（之后更黏、更听话、或更别扭）。危机过后必须留一处后怕。' },
    { 名: '牺牲', 频率: { 可重复: false, 上限: 1, 范围: '整局' }, 主动: false, 好感: 60, 关系: '好感以上', 亲密: false, 机会: ['战斗', '剧情'], 否决: [],
      动机: '她在一瞬间决定替你挡下最重的那一下。',
      正文: '她替你挡下最重的那一下。写决定发生在一瞬间，没有豪言；事后她的状况要具体（伤、失踪、代价），不能轻描淡写。牺牲不是终点时必须写清代价与后续，否则别用这个模板；用之前先想清楚后面几场怎么接。' }
  ] }
];

var 支线关系档们 = [
  { 值: '任意', 说明: '任意关系' },
  { 值: '非决裂', 说明: '只要没决裂' },
  { 值: '普通以上', 说明: '普通 / 好感 / 亲密' },
  { 值: '好感以上', 说明: '好感 / 亲密' },
  { 值: '亲密', 说明: '只在亲密' },
  { 值: '决裂', 说明: '只在决裂' }
];

/* 模板展平与查询（纯函数） */
function 支线模板们() {
  var 出 = [];
  支线分组表.forEach(function (组) {
    (组.子类 || []).forEach(function (t) {
      出.push({
        名: t.名, 大类: 组.大类, 子类: t.名, 分组说明: 组.说明,
        频率: t.频率, 主动: !!t.主动, 好感: Number(t.好感) || 0,
        关系: t.关系 || '任意', 亲密: !!t.亲密,
        机会: (t.机会 || []).slice(), 否决: (t.否决 || []).slice(),
        动机: t.动机 || '', 正文: t.正文 || ''
      });
    });
  });
  return 出;
}
function 支线大类们() { return 支线分组表.map(function (g) { return g.大类 }) }
function 支线子类们(大类) {
  var g = 支线分组表.filter(function (x) { return x.大类 === 大类 })[0];
  return g ? g.子类.map(function (t) { return t.名 }) : [];
}
function 支线模板(名) {
  var s = String(名 == null ? '' : 名);
  var 全 = 支线模板们();
  for (var i = 0; i < 全.length; i++) if (全[i].名 === s) return 全[i];
  return null;
}
/* 次数三态：一次 / 不限 / 限定。新数据写 `次数模式`；老数据按 可重复+上限 推断。
   这里**不再按规模兜默认上限** —— 作者没选「限定」就是「不限」。 */
function 支线次数模式(频) {
  var f = 频 || {};
  var m = String(f.次数模式 || '');
  if (m === '一次' || m === '不限' || m === '限定') return m;
  if (!f.可重复) return '一次';
  var n = Number(f.上限);
  if (!isFinite(n) || n <= 0) return '不限';
  return '限定';
}
function 支线次数上限(频) {
  if (支线次数模式(频) !== '限定') return null;
  return Math.max(1, Math.min(99, Math.floor(Number(频 && 频.上限) || 1)));
}
function 支线频率文本(频) {
  var f = 频 || {};
  var m = 支线次数模式(f);
  if (m === '一次') return '一次性';
  if (m === '不限') return '不限次数';
  return (f.范围 === '整局' ? '整局' : '每章') + ' ' + 支线次数上限(f) + ' 次';
}

/* ============================================================
   二、左栏「支线库」面板（可折叠 · 两个 Tab）
   ============================================================ */
function 支线已用数(模板名) {
  var c = 0;
  try {
    ((STORY.图 && STORY.图.节点) || []).forEach(function (n) {
      if (n && n.支线 && String(n.支线.模板 || '') === String(模板名 || '')) c++;
    });
  } catch (e) {}
  return c;
}
function 支线模板卡HTML(t, 已用) {
  var 用 = Number(已用) || 0;
  return '<button class="st-tplcard" type="button" data-支线模板="' + 支线逃(t.名) + '" ' +
    'title="拖到主线节点上 = 直接用那个节点当解锁锚点；点一下 = 打开创建向导">' +
    '<b class="st-tplname">' + 支线逃(t.名) + '</b>' +
    '<span class="st-tplmeta">' + 支线逃(t.大类) + ' · ' + 支线逃(支线频率文本(t.频率)) + ' · ' + (t.主动 ? '主动' : '被动') + '</span>' +
    (用 ? '<i class="st-tplused">已用 ×' + 用 + '</i>' : '') +
    '</button>';
}
function 支线库面板() {
  var tab = (typeof STORY !== 'undefined' && STORY.支线Tab === '机会') ? '机会' : '支线';
  var 展 = !(typeof STORY !== 'undefined' && STORY.支线收起 === true);
  var h = [];
  h.push('<details class="st-sidebook"' + (展 ? ' open' : '') + ' data-支线展开="' + (展 ? '1' : '0') + '">');
  h.push('<summary class="st-sbsum"><b>支线库</b><span class="st-sbhint">模板 / 机会点 · 拖到主线节点上就挂成锚点</span>' +
    '<span class="st-sbcount">已建 ' + 支线已用总数() + '</span></summary>');
  h.push('<div class="st-sbtabs">' +
    '<button type="button" class="st-sbtab' + (tab === '支线' ? ' on' : '') + '" data-支线库="tab-支线">支线模板</button>' +
    '<button type="button" class="st-sbtab' + (tab === '机会' ? ' on' : '') + '" data-支线库="tab-机会">机会点模板</button>' +
    '</div>');
  if (tab === '支线') {
    支线分组表.forEach(function (g) {
      h.push('<div class="st-tplgroup" data-group="' + 支线逃(g.大类) + '">');
      h.push('<div class="st-tplgroup-h">' + 支线逃(g.大类) + '<span>' + 支线逃(g.说明) + '</span></div>');
      (g.子类 || []).forEach(function (t, i) {
        var 全 = 支线模板(t.名);
        h.push(支线模板卡HTML(全 || { 名: t.名, 大类: g.大类, 频率: t.频率, 主动: t.主动 }, 支线已用数(t.名)));
      });
      h.push('</div>');
    });
    h.push('<div class="st-sbnote">点模板开向导；拖动时靠近主线节点（80px 内）会高亮，松手就用它当锚点。</div>');
  } else {
    h.push('<div class="st-tplgroup">');
    h.push('<div class="st-tplgroup-h">机会点模板<span>拖到主线节点 = 给那个节点挂一个机会点</span></div>');
    机会点模板们().forEach(function (t) {
      h.push('<button class="st-tplcard" type="button" data-机会模板="' + 支线逃(t.名) + '" ' +
        'title="拖到主线节点（或点一下先选节点再加）：' + 支线逃(机会点模板说明(t)) + '">' +
        '<b class="st-tplname">' + 支线逃(t.名) + '</b>' +
        '<span class="st-tplmeta">' + 支线逃(机会点类别文本(t.类别)) + ' · ' + 支线逃(机会点冷却文本(t.冷却)) + ' · 权重 ' + (Number(t.权重) || 0) + '</span>' +
        '</button>');
    });
    h.push('</div>');
    /* 说明重写（2026-10-27 · 作者：「这个支线库的说明还是不够明白和简单。
       要说清楚，这里是干什么的？修改这里能影响什么？用一个具体例子说明。
       怎么用？和谁一起用？」—— 按小白能读懂的顺序：是什么 → 影响什么 → 例子 → 怎么做 → 和谁配） */
    h.push('<div class="st-sbnote">' +
      '<b>这个面板是干什么的</b><br>' +
      '给「主线节点」挂一个「什么时候可以发生支线」的许可。' +
      '<b>不挂 = 走到那个节点只能走主线，不会岔出别的事。</b><br><br>' +
      '<b>改这里会影响什么</b><br>' +
      '挂了「深夜独处」→ 玩家走到那个节点的那几回合，系统才允许"深夜独处"这类支线被 AI 想到。<br>' +
      '没挂 → 同样的支线<b>永远不会出现</b>，AI 想都不会想。<br><br>' +
      '<b>举个例子</b><br>' +
      '你在「第 3 章 · 雨夜客栈」这个节点上挂了「深夜独处」。<br>' +
      '玩家当晚在客栈休息 → 系统判定「现在可以深夜独处」→ AI 才有机会写「半夜有人敲门」。<br>' +
      '<b>这个节点没挂的话，玩家在客栈睡十晚也不会有人敲门。</b><br><br>' +
      '<b>怎么用</b><br>' +
      '① 左边点中一个主线节点 → ② 把这个模板拖到它上面（拖不动就点一下，先选节点再加）→ ' +
      '③ 想调「多久能来一次 / 多大概率」，选中节点后右栏「机会点」区改。<br><br>' +
      '<b>和谁一起用</b><br>' +
      '· <b>主线节点</b> —— 挂许可的地方（就是这一页画布上的那些方块）<br>' +
      '· <b>支线模板</b> —— 真正写「半夜有人敲门」那段剧情的地方（上面那个页签）<br>' +
      '· <b>角色</b> —— 支线里出场的人，在设定库里建' +
      '</div>');
  }
  h.push('</details>');
  try { STORY.支线渲染时 = Date.now() } catch (eT) {}
  return h.join('');
}
function 支线切Tab(v) {
  STORY.支线Tab = (String(v) === '机会' || String(v) === 'tab-机会') ? '机会' : '支线';
  try { renderStorymap() } catch (e) {}
}
function 支线已用总数() {
  var c = 0;
  try {
    ((STORY.图 && STORY.图.节点) || []).forEach(function (n) { if (n && n.支线) c++ });
  } catch (e) {}
  return c;
}

/* ============================================================
   三、机会点：模板 / 规整 / 编辑 / 导图标记（设计 §十二）
   ============================================================ */
function 机会点模板们() {
  return [
    { 名: '深夜独处', 类别: ['亲密', '日常'], 条件: ['好感度_%角色% >= 40'], 在场: [], 窗口: { 类型: '本节点', N: 1, 到: '' }, 冷却: { 范围: '每章', 次: 1 }, 否决: ['战斗中', '危机'], 权重: 50 },
    { 名: '节日', 类别: ['日常', '亲密', '收集'], 条件: [], 在场: [], 窗口: { 类型: '接下来', N: 2, 到: '' }, 冷却: { 范围: '每章', 次: 1 }, 否决: ['战斗中'], 权重: 40 },
    { 名: '战斗间隙', 类别: ['战斗', '剧情'], 条件: [], 在场: [], 窗口: { 类型: '本节点', N: 1, 到: '' }, 冷却: { 范围: '每章', 次: 2 }, 否决: ['危机', '逃脱中'], 权重: 60 },
    { 名: '休息', 类别: ['日常', '收集', '亲密'], 条件: [], 在场: [], 窗口: { 类型: '接下来', N: 2, 到: '' }, 冷却: { 范围: '每章', 次: 2 }, 否决: ['战斗中'], 权重: 35 },
    { 名: '意外相遇', 类别: ['意外'], 条件: [], 在场: [], 窗口: { 类型: '本节点', N: 1, 到: '' }, 冷却: { 范围: '每章', 次: 1 }, 否决: ['战斗中', '危机'], 权重: 8 }
  ];
}
function 机会点模板(名) {
  var s = String(名 == null ? '' : 名), 全 = 机会点模板们();
  for (var i = 0; i < 全.length; i++) if (全[i].名 === s) return 全[i];
  return null;
}
function 机会点模板说明(t) {
  return '类别 ' + 机会点类别文本(t.类别) + '；' + 机会点冷却文本(t.冷却) + '；窗口 ' + 机会点窗口文本(t.窗口);
}
var 机会点类别全集 = ['日常', '亲密', '战斗', '剧情', '收集', '意外'];
function 机会点类别文本(列) {
  var a = Array.isArray(列) ? 列.filter(function (x) { return !!x }) : [];
  return a.length ? a.join('/') : '（未选类别）';
}
function 机会点窗口文本(w) {
  var x = w || {};
  if (x.类型 === '接下来') return '接下来 ' + Math.max(1, Math.floor(Number(x.N) || 1)) + ' 个节点';
  if (x.类型 === '直到') return '直到 ' + (x.到 ? ('节点 ' + x.到) : '某个节点');
  return '本节点';
}
function 机会点冷却文本(c) {
  var x = c || {};
  var 次 = Math.max(1, Math.floor(Number(x.次) || 1));
  if (x.范围 === '整局') return '整局 ' + 次 + ' 次';
  if (x.范围 === '每轮') return '每 ' + 次 + ' 轮';
  return '每章 ' + 次 + ' 次';
}
function 机会点默认(模板名, 角色) {
  var t = 机会点模板(模板名) || 机会点模板们()[0];
  var 人 = 支线去空(角色);
  var 条 = (t.条件 || []).map(function (s) { return String(s).replace(/%角色%/g, 人) }).filter(function (s) { return !/^好感度_\s*>=/.test(s) || !!人 });
  return 机会点规整({
    id: '', 名: t.名, 类别: (t.类别 || []).slice(), 开启条件: 条, 在场: (t.在场 || []).slice(),
    窗口: { 类型: t.窗口.类型, N: t.窗口.N, 到: t.窗口.到 || '' },
    冷却: { 范围: t.冷却.范围, 次: t.冷却.次 },
    否决: (t.否决 || []).slice(), 权重: Number(t.权重) || 50, 模板: t.名
  });
}
function 机会点新id(列) {
  var 有 = {};
  (列 || []).forEach(function (o) { if (o && o.id) 有[String(o.id)] = 1 });
  var i = 1;
  while (有['opp-' + (i < 10 ? '00' + i : (i < 100 ? '0' + i : i))]) i++;
  return 'opp-' + (i < 10 ? '00' + i : (i < 100 ? '0' + i : i));
}
function 机会点规整(o, 列) {
  var x = o || {};
  var 类别 = (Array.isArray(x.类别) ? x.类别 : 支线拆词(x.类别)).filter(function (c) { return 机会点类别全集.indexOf(c) >= 0 });
  var 条 = Array.isArray(x.开启条件) ? x.开启条件.map(String).filter(function (s) { return !!String(s).trim() }) : 支线拆词(x.开启条件);
  var 窗 = x.窗口 || {};
  var 窗型 = (窗.类型 === '接下来' || 窗.类型 === '直到') ? 窗.类型 : '本节点';
  var 冷 = x.冷却 || {};
  var 冷范 = (冷.范围 === '整局' || 冷.范围 === '每轮') ? 冷.范围 : '每章';
  return {
    id: String(x.id || ''),
    名: 支线去空(x.名) || '（未命名机会）',
    兼容名: 支线去空(x.兼容名),
    类别: 类别.length ? 类别 : ['日常'],
    开启条件: 条,
    在场: Array.isArray(x.在场) ? x.在场.map(String).filter(function (s) { return !!String(s).trim() }) : 支线拆词(x.在场),
    窗口: { 类型: 窗型, N: Math.max(1, Math.min(9, Math.floor(Number(窗.N) || 1))), 到: String(窗.到 || '') },
    冷却: { 范围: 冷范, 次: Math.max(1, Math.min(9, Math.floor(Number(冷.次) || 1))) },
    否决: Array.isArray(x.否决) ? x.否决.map(String).filter(function (s) { return !!String(s).trim() }) : 支线拆词(x.否决),
    权重: Math.max(0, Math.min(100, Math.round(Number(x.权重) || 0))),
    模板: String(x.模板 || '')
  };
}
function 机会点们(n) {
  if (!n || !Array.isArray(n.机会点)) return [];
  return n.机会点.map(function (o, i) { return 机会点规整(o) });
}
function 机会点加(n, 模板名, 角色) {
  if (!n) return null;
  n.机会点 = Array.isArray(n.机会点) ? n.机会点 : [];
  var o = 机会点默认(模板名, 角色);
  o.id = 机会点新id(n.机会点);
  n.机会点.push(o);
  return o;
}
function 机会点删(n, id) {
  if (!n || !Array.isArray(n.机会点)) return false;
  var 前 = n.机会点.length;
  n.机会点 = n.机会点.filter(function (o) { return String((o || {}).id || '') !== String(id || '') });
  return n.机会点.length !== 前;
}
function 机会点改(n, id, 字段, 值) {
  if (!n || !Array.isArray(n.机会点)) return false;
  for (var i = 0; i < n.机会点.length; i++) {
    var o = n.机会点[i];
    if (!o || String(o.id || '') !== String(id || '')) continue;
    if (字段 === '类别') o.类别 = 值;
    else if (字段 === '开启条件') o.开启条件 = 值;
    else if (字段 === '在场') o.在场 = 值;
    else if (字段 === '否决') o.否决 = 值;
    else if (字段 === '窗口类型') { o.窗口 = o.窗口 || {}; o.窗口.类型 = 值 }
    else if (字段 === '窗口N') { o.窗口 = o.窗口 || {}; o.窗口.N = Math.max(1, Math.min(9, Math.floor(Number(值) || 1))) }
    else if (字段 === '窗口到') { o.窗口 = o.窗口 || {}; o.窗口.到 = String(值 || '') }
    else if (字段 === '冷却范围') { o.冷却 = o.冷却 || {}; o.冷却.范围 = 值 }
    else if (字段 === '冷却次') { o.冷却 = o.冷却 || {}; o.冷却.次 = Math.max(1, Math.min(9, Math.floor(Number(值) || 1))) }
    else if (字段 === '权重') o.权重 = Math.max(0, Math.min(100, Math.round(Number(值) || 0)));
    else o[字段] = 值;
    return true;
  }
  return false;
}
/* 条件里的变量名：认 getvar("x") 和 「好感度_阿棠 >= 40」两种写法 */
function 机会点条件变量(文) {
  var s = String(文 == null ? '' : 文), 出 = [];
  var re = /getvar\(\s*['"]([^'"]+)['"]\s*\)/g, m;
  while ((m = re.exec(s))) if (出.indexOf(m[1]) < 0) 出.push(m[1]);
  var re2 = /([\u4e00-\u9fa5A-Za-z_][\w\u4e00-\u9fa5]*)\s*(?:>=|<=|≥|≤|!=|≠|===|==|=|>|<)/g;
  while ((m = re2.exec(s))) {
    var 名 = m[1];
    if (['true', 'false', 'getvar'].indexOf(名) >= 0) continue;
    if (出.indexOf(名) < 0) 出.push(名);
  }
  return 出;
}
function 机会点窗口节点(o) {
  var x = o && o.窗口 ? o.窗口 : {};
  if (x.类型 === '直到' && x.到) return [String(x.到)];
  return [];
}

/* 导图节点上的虚线小圆点（设计：机会点用虚线小圆点标机会点，鼠标浮出名称/条件） */
function 机会点节点标记(n, 宽) {
  var 们 = 机会点们(n);
  if (!们.length) return '';
  var 宽0 = Number(宽) || 200;
  return 们.map(function (o, i) {
    var x = Math.round(宽0 - 18 - i * 14), y = 68;
    var 提 = '机会点：' + o.名 + '（' + 机会点类别文本(o.类别) + '）' + '｜' + 机会点窗口文本(o.窗口) + '｜' + 机会点冷却文本(o.冷却) +
      (o.开启条件.length ? ('｜条件：' + o.开启条件.join(' 且 ')) : '') +
      (o.否决.length ? ('｜否决：' + o.否决.join('、')) : '') + '｜权重 ' + o.权重;
    return '<g class="st-oppdot" data-opp="' + 支线逃(n.id) + '" data-opp-id="' + 支线逃(o.id) + '">' +
      '<title>' + 支线逃(提) + '</title>' +
      '<circle cx="' + x + '" cy="' + y + '" r="5"></circle>' +
      '</g>';
  }).join('');
}

/* ============================================================
   四、支线节点：视觉 / 右栏详情 / 锚点虚线
   ============================================================ */
function 支线数据(n) { return (n && n.支线 && typeof n.支线 === 'object') ? n.支线 : null }
function 是支线节点(n) {
  if (!n) return false;
  if (支线数据(n)) return true;
  return /支线/.test(String(n.类型 || ''));
}
function 支线锚点们(n) {
  var a = 支线数据(n);
  return (a && Array.isArray(a.锚点)) ? a.锚点.map(String) : [];
}
function 支线锚点旗(锚点节点) {
  if (!锚点节点) return '';
  try {
    if (typeof 取旗标名 === 'function') return 取旗标名(锚点节点);
    if (typeof 取事件键 === 'function') return '旗_' + 取事件键(锚点节点);
  } catch (e) {}
  return '旗_' + String(锚点节点.标题 || '锚点').replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, '');
}
function 支线节点标签(n) {
  var a = 支线数据(n);
  if (!a) return '';
  var 段 = [];
  var 锚 = 支线锚点们(n);
  if (锚.length) {
    var 名们 = [];
    try {
      (STORY.图.节点 || []).forEach(function (m) { if (m && 锚.indexOf(String(m.id)) >= 0) 名们.push(String(m.标题 || m.id)) });
    } catch (e) {}
    段.push('锚点：' + (名们.length ? 名们.join(' / ') : ('缺 ' + 锚.length + ' 个')));
  } else if (a.独立) 段.push('独立支线');
  else 段.push('缺锚点');
  段.push(支线频率文本(a.频率));
  段.push(支线主动开关(a) ? '主动型' : '被动型');
  return 段.join(' · ');
}
/* 画在节点左下角的一行小字（虚线框是 CSS 上的 .st-side-line） */
function 支线节点角标(n, 宽) {
  if (!是支线节点(n)) return '';
  var 文 = 支线节点标签(n);
  if (!文) return '';
  var 宽0 = Number(宽) || 200;
  var 能 = Math.max(6, Math.floor((宽0 - 28) / 10));
  return '<text class="st-sidebadge" x="6" y="94">' + 支线逃(支线夹(文, 能)) + '</text>';
}
/* 锚点虚线：虚线框 + 「必须经历 X 解锁」 */
function 支线锚点线们(图, L) {
  var 行 = [];
  var ns = (图 && 图.节点) || [];
  var 位 = (L && L.节点) || {};
  var 找 = function (id) { for (var i = 0; i < ns.length; i++) if (ns[i] && String(ns[i].id) === String(id)) return ns[i]; return null };
  ns.forEach(function (n) {
    if (!是支线节点(n)) return;
    var b = 位[n.id];
    if (!b) return;
    支线锚点们(n).forEach(function (id, i) {
      var a = 位[id];
      var 主 = 找(id);
      if (!a || !主) return;
      var x1 = Math.round(Number(a.x) + (Number(a.w) || 200) / 2), y1 = Math.round(Number(a.y) + 78);
      var x2 = Math.round(Number(b.x) + (Number(b.w) || 200) / 2), y2 = Math.round(Number(b.y));
      var mx = Math.round((x1 + x2) / 2), my = Math.round((y1 + y2) / 2);
      var 文 = '必须经历「' + 支线夹(主.标题 || id, 12) + '」解锁';
      行.push('<g class="st-anchorline" data-anchor-line="' + 支线逃(n.id) + '">' +
        '<title>' + 支线逃(文) + '</title>' +
        '<path d="M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2 + '" stroke-dasharray="4 5"></path>' +
        '<circle cx="' + x1 + '" cy="' + y1 + '" r="3"></circle>' +
        '<text x="' + mx + '" y="' + my + '" text-anchor="middle">' + 支线逃(文) + '</text>' +
        '</g>');
    });
  });
  return 行.join('');
}

/* ============================================================
   五、草稿：默认值 / 规整 / 校验（纯函数）
   ============================================================ */
function 支线人名表() {
  var 出 = [];
  try {
    (CARD.entries || []).forEach(function (e) {
      if (!e) return;
      if (String(e.board || '') === 'entity' && /person_main|person_minor/.test(String(e.sub || ''))) {
        var t = String(e.title || '').trim();
        if (t && 出.indexOf(t) < 0) 出.push(t);
      }
    });
  } catch (e0) {}
  return 出;
}
function 支线默认角色() {
  var 人 = 支线人名表();
  if (人.length) return 人[0];
  try {
    var ns = (STORY.图 && STORY.图.节点) || [];
    for (var i = 0; i < ns.length; i++) {
      var p = (ns[i] && ns[i].人物) || [];
      if (p.length) {
        var x = p[0];
        var 名 = String(typeof x === 'string' ? x : ((x && (x.角色 || x.名)) || ''));
        if (名) return 名;
      }
    }
  } catch (e1) {}
  return '';
}
function 支线默认草稿(模板名, 锚点们, 角色) {
  var t = 支线模板(模板名);
  if (!t) {
    var 全 = 支线模板们();
    t = 全[0];
  }
  var 锚 = Array.isArray(锚点们) ? 锚点们.filter(function (x) { return !!x }).map(String) : (锚点们 ? [String(锚点们)] : []);
  return {
    模板: t.名, 大类: t.大类, 子类: t.名,
    角色: 支线去空(角色) || 支线默认角色(),
    锚点: 锚, 锚点语义: '任一', 独立: 锚.length ? false : false,
    条件: {
      好感: Number(t.好感) || 0,
      关系: t.关系 || '任意',
      在场: [],
      无第三方: false,
      否决: (t.否决 || []).slice(),
      额外旗标: [],
      条件们: [],
      组合模式: '且',
      逻辑方式: '',
      手写ejs: ''
    },
    频率: {
      次数模式: 支线次数模式(t.频率),
      可重复: 支线次数模式(t.频率) !== '一次',
      上限: 支线次数上限(t.频率),
      范围: (t.频率 && t.频率.范围 === '整局') ? '整局' : '每章',
      冷却: '',
      冷却天: 0,
      时间变量: 'story_day',
      主动: !!t.主动
    },
    收束: { 启用: true, 条件们: [], 组合模式: '且', 逻辑方式: '', 手写ejs: '', 原因: '', 收束后: '' },
    内容: { 标题: t.名, 正文: t.正文 || '', 关键词: [t.名], 分流们: [] },
    机会类别: (t.机会 || []).slice(),
    亲密: !!t.亲密,
    换: ''
  };
}
function 支线规整草稿(草) {
  var c = 草 || {};
  var t = 支线模板(c.模板) || 支线模板(c.子类) || null;
  var 内 = 支线对象(c.内容);
  var 频 = 支线对象(c.频率);
  var 条 = 支线对象(c.条件);
  var 收 = 支线对象(c.收束);
  var 标题 = 支线去空(内.标题) || (t ? t.名 : '新支线');
  var 角色 = 支线草角色(c);
  var 模 = 支线次数模式(频);
  var 条件 = 支线并入(条, {
    好感: Math.max(0, Math.min(100, Math.round(Number(条.好感) || 0))),
    关系: 支线关系档们.some(function (x) { return x.值 === 条.关系 }) ? 条.关系 : '任意',
    在场: Array.isArray(条.在场) ? 条.在场.map(String).filter(function (x) { return !!x }) : 支线拆词(条.在场),
    无第三方: !!条.无第三方,
    否决: Array.isArray(条.否决) ? 条.否决.map(String).filter(function (x) { return !!x }) : 支线拆词(条.否决),
    额外旗标: Array.isArray(条.额外旗标) ? 条.额外旗标.map(String).filter(function (x) { return !!x }) : 支线拆词(条.额外旗标),
    条件们: 支线条件们规整(条.条件们),
    组合模式: 条.组合模式 === '或' ? '或' : '且',
    逻辑方式: 条.逻辑方式 === '逐条' ? '逐条' : '',
    手写ejs: 支线去空(条.手写ejs)
  });
  var 频率 = 支线并入(频, {
    次数模式: 模,
    可重复: 模 !== '一次',
    上限: 模 === '限定' ? 支线次数上限(频) : null,
    范围: 频.范围 === '整局' ? '整局' : '每章',
    冷却: 支线去空(频.冷却),
    冷却天: Math.max(0, Math.min(365, Math.floor(Number(频.冷却天) || 0))),
    时间变量: 支线去空(频.时间变量) || 'story_day',
    主动: !!频.主动
  });
  var 收束 = 支线并入(收, {
    启用: 收.启用 === true,
    条件们: 支线条件们规整(收.条件们),
    组合模式: 收.组合模式 === '或' ? '或' : '且',
    逻辑方式: 收.逻辑方式 === '逐条' ? '逐条' : '',
    手写ejs: 支线去空(收.手写ejs),
    原因: 支线去空(收.原因),
    收束后: String(收.收束后 == null ? '' : 收.收束后)
  });
  var 内容 = 支线并入(内, {
    标题: 标题,
    正文: String(内.正文 == null ? '' : 内.正文),
    关键词: Array.isArray(内.关键词) ? 内.关键词.map(String).filter(function (x) { return !!x }) : 支线拆词(内.关键词),
    分流们: 支线分流规整(内.分流们)
  });
  var 出 = {
    模板: t ? t.名 : String(c.模板 || ''),
    大类: t ? t.大类 : String(c.大类 || '互动'),
    子类: t ? t.名 : String(c.子类 || ''),
    角色: 角色,
    锚点: Array.isArray(c.锚点) ? c.锚点.map(String) : [],
    锚点语义: c.锚点语义 === '全部' ? '全部' : '任一',
    独立: !!c.独立,
    条件: 条件,
    频率: 频率,
    收束: 收束,
    内容: 内容,
    机会类别: Array.isArray(c.机会类别) ? c.机会类别.slice() : [],
    亲密: c.亲密 != null ? !!c.亲密 : !!(t && t.亲密),
     换: String(c.换 || '')
   };
    /* 只在内存草稿/计划里传递，不写入节点.支线；用于识别作者是否主动改角色。 */
    if (c && 支线有键(c, '_角色编辑基线')) 出._角色编辑基线 = 支线去空(c._角色编辑基线);
    /* 支线时间只覆盖 支线.时间 的最早天/最晚天；旧节点时间作基线回读，
       未知键由 支线时间补丁 原样保留。没有有效时间就不落空对象。 */
    var 时 = 支线时间草稿(c);
    if (Object.keys(时.值).length) 出.时间 = 时.值;
    if (Object.keys(时.基线).length || Object.keys(时.编辑).length) {
      出._时间编辑基线 = 支线克隆(时.基线) || {};
      出._时间编辑 = 支线克隆(时.编辑) || {};
    }
    var 联 = 支线主动联系草稿(c);
   if (联) 出.主动联系 = 联;
   else if (c && 支线有键(c, '主动联系')) 出.主动联系 = {};
   /* 原始草稿有没有主动联系键，才是作者是否动过这层；旧数据回读不算编辑。 */
   if (c && 支线有键(c, '_主动联系编辑')) 出._主动联系编辑 = !!c._主动联系编辑;
   else if (c && 支线有键(c, '主动联系')) 出._主动联系编辑 = true;
   return 出;
}
/* 校验：错 = 拦住创建；警 = 提示但不拦 */
function 支线校验(草, 环境) {
  var c = 支线规整草稿(草);
  var 错 = [], 警 = [];
  var 题 = 支线去空(c.内容.标题);
  if (!题) 错.push('标题不能空');
  else if (题.length > 20) 错.push('标题 ' + 题.length + ' 字，超过 20 字上限');
  var 正 = 支线字(c.内容.正文);
  if (!正) 错.push('正文不能空（默认 80~250 字）');
  else {
    if (正 > 300) 错.push('正文 ' + 正 + ' 字，超过 300 字上限（过长会被 AI 稀释）');
    if (正 < 80) 警.push('正文只有 ' + 正 + ' 字，短于建议的 80 字');
    else if (正 > 250) 警.push('正文 ' + 正 + ' 字，超过建议的 250 字（还能用，但越长越容易被稀释）');
  }
  var 图 = (环境 && 环境.图) || (typeof STORY !== 'undefined' ? STORY.图 : null);
  /* 卡内剧情模式：STORY.图 只是空舞台，锚点校验要读 STORY.卡内剧情.图；
     否则旧卡在向导保存前会被误报“锚点不在图上”。只在舞台为空时回退。 */
  if ((!图 || !Array.isArray(图.节点) || !图.节点.length) &&
      typeof STORY !== 'undefined' && STORY && STORY.卡内剧情 && STORY.卡内剧情.图) 图 = STORY.卡内剧情.图;
  var id表 = {};
  ((图 && 图.节点) || []).forEach(function (n) { if (n && n.id) id表[String(n.id)] = n });
  if (!c.独立) {
    if (!c.锚点.length) 错.push('先选主线锚点（必须经历哪些主线事件才解锁）；确实不挂主线就勾「独立支线」');
    else {
      var 丢 = c.锚点.filter(function (id) { return !id表[id] });
      if (丢.length) 错.push('锚点里有 ' + 丢.length + ' 个节点已经不在图上了：' + 丢.join('、'));
    }
  }
  if (支线次数模式(c.频率) === '限定' && !(支线次数上限(c.频率) >= 1)) 错.push('限定次数的支线要写次数上限');
  if (c.亲密 && (c.条件.关系 === '任意' || c.条件.关系 === '决裂')) {
    错.push('亲密类模板的关系门不能是「' + c.条件.关系 + '」—— 决裂（哪怕高好感）不能直接走亲密，请改成「好感以上」或「亲密」');
  }
  if (c.条件.好感 > 0 && !c.角色) 警.push('没选角色：好感度_ / 关系_ 变量不会生成，好感条件写不进 EJS');
  if (!c.条件.否决.length) 警.push('没写否决条件：AI 可能在战斗/危机里强行插入');
  /* 额外条件组 / 收束组 / 内容分流（新字段；旧数据为空，不报） */
  var 原条 = (草 && 草.条件 && Array.isArray(草.条件.条件们)) ? 草.条件.条件们 : [];
  支线条件行检查(原条, '额外条件').forEach(function (x) { 错.push(x) });
  支线EJS检查(c.条件.手写ejs, '额外条件').forEach(function (x) { 错.push(x) });
  if (c.收束.启用) {
    var 原收 = (草 && 草.收束 && Array.isArray(草.收束.条件们)) ? 草.收束.条件们 : [];
    支线条件行检查(原收, '收束条件').forEach(function (x) { 错.push(x) });
    支线EJS检查(c.收束.手写ejs, '收束条件').forEach(function (x) { 错.push(x) });
    if (!c.收束.条件们.length && !c.收束.手写ejs && 支线次数模式(c.频率) !== '一次' && !支线次数上限(c.频率)) {
      警.push('启用了收束但没有收束条件，也不是一次性支线 —— 这条支线会一直可接；要永久结束就补一个收束条件');
    }
  }
  c.内容.分流们.forEach(function (b, i) {
    if (!支线去空(b.正文)) 警.push('内容分流「' + b.名 + '」没有正文');
    var 原分 = (草 && 草.内容 && Array.isArray(草.内容.分流们) && 草.内容.分流们[i]) ? 草.内容.分流们[i] : null;
    if (原分) {
      支线条件行检查(原分.条件们, '内容分流「' + b.名 + '」').forEach(function (x) { 错.push(x) });
      支线EJS检查(原分.手写ejs, '内容分流「' + b.名 + '」').forEach(function (x) { 错.push(x) });
    }
  });
  var 分流名 = {};
  c.内容.分流们.forEach(function (b) {
    if (分流名[b.名]) 错.push('内容分流重名：' + b.名 + '（第一个匹配的会一直赢，后面的永远轮不到）');
    分流名[b.名] = 1;
  });
  return { 错: 错, 警: 警, 草: c };
}
function 支线重复(图, 草) {
  var c = 支线规整草稿(草);
  var 锚 = c.锚点.slice().sort().join('|');
  var 找 = null;
  ((图 && 图.节点) || []).forEach(function (n) {
    if (!n || !n.支线 || 找) return;
    if (String(n.支线.模板 || '') !== c.模板) return;
    var 他 = (Array.isArray(n.支线.锚点) ? n.支线.锚点.map(String) : []).sort().join('|');
    if (他 === 锚) 找 = n;
  });
  return 找;
}
function 支线名字唯一(基, 已有) {
  var 名 = 支线去空(基) || '新支线';
  var 有 = {};
  (已有 || []).forEach(function (x) { 有[String(x)] = 1 });
  if (!有[名]) return 名;
  var i = 2;
  while (有[名 + ' ' + i]) i++;
  return 名 + ' ' + i;
}

/* ============================================================
   六、自动依赖生成管道（设计 §二十：词条 + 变量 + EJS + 连线 + 校验）
   ============================================================ */
function 支线关系EJS(变量名, 档) {
  /* 统一口径（2026-10-19）：以阶段表六档（死敌/仇视/寻常/交好/信任/知心）为准；
     旧五档（陌生/普通/好感/亲密/决裂）只做兼容映射 —— 判据里把旧名当同义名，
     不覆盖已有卡值。具体条件由 关系阶段.关系条件兼容() 生成（只含 getvar 比较 字面量）。 */
  try {
    if (typeof 关系阶段 !== 'undefined' && 关系阶段 && typeof 关系阶段.关系条件兼容 === 'function') {
      var e = 关系阶段.关系条件兼容(变量名, 档);
      if (e) return e;
    }
  } catch (e0) {}
  var v = 'getvar("' + 变量名 + '")';
  if (档 === '决裂') return v + ' !== "仇视" && ' + v + ' !== "寻常" && ' + v + ' !== "交好" && ' + v + ' !== "信任" && ' + v + ' !== "知心" && ' + v + ' !== "陌生" && ' + v + ' !== "普通" && ' + v + ' !== "好感" && ' + v + ' !== "亲密"';
  if (档 === '亲密') return v + ' !== "死敌" && ' + v + ' !== "仇视" && ' + v + ' !== "寻常" && ' + v + ' !== "交好" && ' + v + ' !== "信任" && ' + v + ' !== "陌生" && ' + v + ' !== "普通" && ' + v + ' !== "好感"';
  if (档 === '好感以上') return v + ' !== "死敌" && ' + v + ' !== "仇视" && ' + v + ' !== "寻常" && ' + v + ' !== "交好" && ' + v + ' !== "陌生" && ' + v + ' !== "普通" && ' + v + ' !== "决裂"';
  if (档 === '普通以上') return v + ' !== "死敌" && ' + v + ' !== "仇视" && ' + v + ' !== "寻常" && ' + v + ' !== "陌生" && ' + v + ' !== "决裂"';
  if (档 === '非决裂') return v + ' !== "死敌" && ' + v + ' !== "决裂"';
  return '';
}
function 支线关系说明(档) {
  var x = 支线关系档们.filter(function (r) { return r.值 === 档 })[0];
  return x ? x.说明 : '任意关系';
}
function 支线段名(锚点节点们, 图) {
  var 段 = '';
  var 段们 = (图 && 图.时间轴) || [];
  for (var i = 0; i < (锚点节点们 || []).length; i++) {
    var n = 锚点节点们[i];
    if (!n || !n.时间 || !n.时间.段) continue;
    for (var k = 0; k < 段们.length; k++) if (段们[k] && 段们[k].id === n.时间.段) 段 = String(段们[k].名 || '');
    if (段) break;
  }
  return 段;
}
function 支线词条正文(规, 标题, 段名, 锚点节点们, 变量) {
  var L = [];
  L.push('【时间：' + (段名 || '未排') + '】');
  L.push('起因：' + (支线模板(规.模板) ? 支线模板(规.模板).动机 : '（写清她为什么主动）'));
  L.push('经过：' + 规.内容.正文);
  var 果 = [];
  if (变量 && 变量.旗) 果.push(变量.旗 + ' = 1');
  if (变量 && 变量.好感) 果.push(变量.好感 + ' +2');
  if (变量 && 变量.次数) 果.push(变量.次数 + ' +1');
  if (变量 && 变量.关系) 果.push(变量.关系 + ' 按剧情调整');
  L.push('结果：' + (果.length ? 果.join('；') : '（关系/变量按剧情结算）'));
  if (规.收束.启用) {
    var 收话 = 支线收束人话(规);
    if (变量 && 变量.收束) {
      L.push('关闭：' + (收话 || '（没有收束条件）') + '；成立时写 ' + 变量.收束 + ' = true，此后永久关闭；结束优先于重开。');
    } else {
      L.push('关闭：没有收束条件；只按次数 / 一次性收口。次数用完或冷却只是暂不可用，不是永久结束。');
    }
    if (规.收束.收束后) L.push('收束后：' + 规.收束.收束后);
    L.push('结算：同一条回执 / 同一轮回复只结算一次；' + (变量.次数 ? (变量.次数 + ' 只在真正开始新一次时 +1；') : '') + '同一回执不重复 +次数 / 好感。');
    L.push('主线：支线结束只关闭这条支线，主线照常推进。');
  }
  var 锚名 = (锚点节点们 || []).map(function (n) { return '「' + String((n && n.标题) || n && n.id || '?') + '」' }).join(规.锚点语义 === '全部' ? ' + ' : ' / ');
  L.push('解锁：' + (规.独立 ? '独立支线（不挂主线锚点）' : ('必须经历 ' + 锚名 + ' 之后（' + 规.锚点语义 + '）')) +
    '；' + 支线频率文本(规.频率) + '；' + (支线主动开关(规) ? 'NPC 主动型（低频）' : 'NPC 被动型') + '。');
  return L.join(String.fromCharCode(10));
}
function 支线EJS正文(规, 标题, 变量, 锚点节点们) {
  var 件 = [];
  var 锚旗 = (变量 && 变量.锚点旗) || [];
  if (锚旗.length) 件.push(规.锚点语义 === '全部' ? ('(' + 锚旗.map(function (f) { return 'getvar("' + f + '")' }).join(' && ') + ')') : ('(' + 锚旗.map(function (f) { return 'getvar("' + f + '")' }).join(' || ') + ')'));
  if (变量 && 变量.好感) 件.push('getvar("' + 变量.好感 + '") >= ' + (Number(规.条件.好感) || 0));
  if (变量 && 变量.关系) {
    var r = 支线关系EJS(变量.关系, 规.条件.关系);
    if (r) 件.push(r);
  }
  var 模 = 支线次数模式(规.频率);
  if (模 === '限定' && 变量 && 变量.次数) 件.push('getvar("' + 变量.次数 + '") < ' + 支线次数上限(规.频率));
  else if (模 === '一次' && 变量 && 变量.旗) 件.push('!getvar("' + 变量.旗 + '")');
  (规.条件.额外旗标 || []).forEach(function (f) { 件.push('getvar("' + f + '")') });
  /* 任意变量条件组（物资 / 战斗结果 / story_day / 时段 / 章节号 / 事件状态都走这里；
     形状与连线条件一致，EJS 由 EJS接口 生成）。旧数据为空，不改变原条件。 */
  var 额外E = 支线条件组EJS(规.条件.条件们, 规.条件.组合模式, 规.条件.逻辑方式, 规.条件.手写ejs);
  if (额外E) 件.push('(' + 额外E + ')');
  /* 收束：只写原生旗标（旗_<角色>_<键>_结束）+ 节点.重复.停止；
     旧数据 收束.启用=false，一个条件都不变。 */
  var 收E = 规.收束.启用 ? 支线收束EJS(规) : '';
  if (变量 && 变量.收束) {
    件.push('!getvar("' + 变量.收束 + '")');
    if (收E) 件.push('!(' + 收E + ')');
  }
  if (!件.length) 件.push('true');
  var 行 = [];
  行.push('<% if (' + 件.join(' && ') + ') { %>');
  行.push('【支线可触发】' + 支线夹(标题, 20) + '（' + 规.大类 + ' · ' + 规.子类 + '）—— 解锁条件已满足，可以在自然时机发生，不必强行插入。');
  行.push('【约束】' + 支线频率文本(规.频率) + (规.条件.否决.length ? ('；不得在' + 规.条件.否决.join(' / ') + '中发生') : '') + '；只写动机与表现原则，不写死台词。' + (规.收束.启用 ? '；同一回执只结算一次；支线结束只关支线，主线照常推进。' : ''));
  if (规.条件.无第三方) 行.push('【约束】要求只有你们两人在场，有第三个人就换个时机。');
  行.push('<% } %>');
  /* 关闭 / 冷却 分流（原生 重复.停止 + 旗标）。结束分支永远排第一：结束优先于重开。 */
  if (规.收束.启用 && 变量 && 变量.收束) {
    var 收束E = 'getvar("' + 变量.收束 + '")';
    var 冷E = 支线冷却EJS(规, 变量);
    var 分支们 = [];
    分支们.push({ e: 收束E, 话: '【支线关闭】' + 支线夹(标题, 20) + ' —— 已经永久关闭，不会再开始；主线照常推进。' + (规.收束.收束后 ? ('余波：' + 规.收束.收束后) : '') });
    if (收E) 分支们.push({ e: 收E, 话: '【支线可收束】' + 支线夹(标题, 20) + ' —— 收束条件已满足（' + (支线收束人话(规) || '见收束组') + '）。本轮回执只结算一次：写 ' + 变量.收束 + ' = true，并写清余波；结束优先于重开；主线照常推进。' });
    if (模 === '一次' && 变量.旗) 分支们.push({ e: 'getvar("' + 变量.旗 + '")', 话: '【支线关闭】' + 支线夹(标题, 20) + ' —— 一次性支线已经发生过。若是刚才这一轮刚发生，写 ' + (变量.收束 || '收束旗标') + ' = true；同一回执不重复结算。' });
    if (冷E) 分支们.push({ e: 冷E, 话: '【支线暂不可用】' + 支线夹(标题, 20) + ' —— ' + 支线频率文本(规.频率) + '的额度已用完（冷却中），不是永久结束；' + (规.频率.范围 === '每章' ? '进入下一章恢复额度后再接。' : '本局额度用完，重开一局才恢复；本局内不要再接。') });
    分支们.forEach(function (b, i) {
      行.push('<% ' + (i === 0 ? 'if' : '} else if') + ' (' + b.e + ') { %>');
      行.push(b.话);
    });
    行.push('<% } %>');
  }
  /* 内容分流：按条件挑一段“本次怎么写”，第一个满足的分支赢；默认分支只写一段。 */
  var 分流们 = (规.内容 && 规.内容.分流们) || [];
  if (分流们.length) {
    var 条件分流 = [], 默认分流 = null;
    分流们.forEach(function (b) {
      var e = 支线条件组EJS(b.条件们, b.组合模式, b.逻辑方式, b.手写ejs);
      if (e) 条件分流.push({ e: e, b: b });
      else if (!默认分流) 默认分流 = b;
    });
    if (变量 && 变量.收束) 行.push('<% if (!getvar("' + 变量.收束 + '")) { %>');
    if (条件分流.length) {
      条件分流.forEach(function (x, i) {
        行.push('<% ' + (i === 0 ? 'if' : '} else if') + ' (' + x.e + ') { %>');
        行.push('【内容分流·' + 支线夹(x.b.名, 20) + '】' + x.b.正文);
      });
      if (默认分流) {
        行.push('<% } else { %>');
        行.push('【内容分流·' + 支线夹(默认分流.名, 20) + '】' + 默认分流.正文);
      }
      行.push('<% } %>');
    } else if (默认分流) {
      行.push('【内容分流·' + 支线夹(默认分流.名, 20) + '】' + 默认分流.正文);
    }
    if (变量 && 变量.收束) 行.push('<% } %>');
  }
  return 行.join(String.fromCharCode(10));
}
function 支线变量计划(规, 锚点节点们, 变量表, 旧变量) {
  var 出 = [];
  var 有 = {};
  ((变量表 && 变量表.variables) || []).forEach(function (v) { if (v && v.title) 有[String(v.title)] = 1 });
  var 加 = function (名, 型, 初, 说) {
    if (!名 || 有[名]) return;
    有[名] = 1;
    出.push({ title: 名, type: 型, defaultValue: 初, description: 说 });
  };
  var 旧 = 支线对象(旧变量);
  var 旧值 = function (键) { return 支线去空(旧[键]); };
  var 人 = 规.角色;
  /* 已有节点重存：旧别名优先（尤其 次数_沈澄_晚潮回信 这类非标准别名），
     自定义键原样保留；只有旧值缺位时才按当前角色/标题补默认名。
     这样只改配乐等非变量字段不会把 次数_ 重新按标题生成。 */
  var 变量 = 支线克隆(旧) || {};
  var 好感 = 旧值('好感') || (人 ? '好感度_' + 人 : '');
  var 关系 = 旧值('关系') || (人 ? '关系_' + 人 : '');
  if (好感) 变量.好感 = 好感; else delete 变量.好感;
  if (关系) 变量.关系 = 关系; else delete 变量.关系;
  if (好感) 加(好感, 'number', 0, '对' + (人 || '角色') + '的好感度（0~100），与关系状态解耦；决裂后也可能很高');
  if (关系) 加(关系, 'string', '寻常', (人 || '角色') + ' 与玩家的关系状态（六档：死敌 / 仇视 / 寻常 / 交好 / 信任 / 知心；只管行为门禁，不等于好感）。旧卡的五档值按 陌生→寻常、普通→交好、好感→信任、亲密→知心、决裂→死敌 兼容，不覆盖已有卡值。');
  var 键 = 支线去空(规.内容.标题).replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, '').trim() || 规.模板 || '支线';
  var 人物名 = 规.角色 || '';
  变量.旗 = 旧值('旗') || ('旗_' + (人物名 ? 人物名 + '_' : '') + 键);
  /* 一次性支线不建 次数_，所以这里也不能写成 次数_：词条正文按 变量.次数 写
     「结果：… 次数_X +1」，写了个不存在的变量，作者看到的是「建好了」，AI 却去改一个
     变量表里没有的名（2026-10-30 Q26 查出来的）。可重复才有次数。 */
  变量.次数 = 支线次数模式(规.频率) !== '一次' ? (旧值('次数') || ('次数_' + 键)) : '';
  if (!变量.次数) delete 变量.次数;
  变量.收束 = 支线收束有(规) ? (旧值('收束') || 支线结束旗名(规)) : '';
  if (!变量.收束) delete 变量.收束;
  /* 锚点旗是当前锚点派生值；旧卡里的旧锚点旗不沿用，避免新规则被旧门卡住。 */
  变量.锚点旗 = [];
  加(变量.旗, 'boolean', false, '「' + 键 + '」的幂等旗标：发生一次就置 true，防止重复结算');
  if (变量.次数) 加(变量.次数, 'number', 0, '「' + 键 + '」已发生的次数（' + 支线频率文本(规.频率) + '）');
  if (变量.收束) 加(变量.收束, 'boolean', false, '「' + 键 + '」的收束旗标：true = 永久关闭；由收束条件成立时写入，节点.重复.停止 也指向它');
  (锚点节点们 || []).forEach(function (n) {
    var f = 支线锚点旗(n);
    if (!f) return;
    if (变量.锚点旗.indexOf(f) < 0) 变量.锚点旗.push(f);
    加(f, 'boolean', false, '「' + String((n && n.标题) || n && n.id || '锚点') + '」发生过（支线解锁锚点）');
  });
  (规.条件.额外旗标 || []).forEach(function (f) {
    var 名 = /^旗_/.test(f) ? f : ('旗_' + f);
    加(名, 'boolean', false, '支线的额外条件旗标');
  });
  return { 变量们: 出, 变量: 变量 };
}
function 支线依赖计划(草, 环境) {
  var 环 = 环境 || {};
  var 图 = 环.图 || (typeof STORY !== 'undefined' ? STORY.图 : null);
  var 条们 = 环.条目们 || 支线条目们();
  var 变表 = 环.变量表 || (typeof STORY !== 'undefined' ? STORY.变量表 : null);
  var 校 = 支线校验(草, { 图: 图 });
  var 规 = 校.草;
  var id表 = {};
  ((图 && 图.节点) || []).forEach(function (n) { if (n && n.id) id表[String(n.id)] = n });
  var 锚点节点们 = 规.独立 ? [] : 规.锚点.map(function (id) { return id表[id] }).filter(function (x) { return !!x });
  var 段名 = 支线段名(锚点节点们, 图);
  var 已有题 = (条们 || []).map(function (e) { return String((e && e.title) || '') });
  var 标题 = (规.换 && id表[规.换]) ? String(id表[规.换].标题 || '') : 支线名字唯一(规.内容.标题, 已有题);
  var 旧节 = null;
  if (规.换) {
    if (图 && Array.isArray(图.节点)) 旧节 = 图.节点.filter(function (n) { return n && String(n.id) === String(规.换) })[0] || null;
    /* 卡内剧情预览时 STORY.图 是空的，旧节点只在只读的回读路径里取。 */
    if (!旧节) 旧节 = 支线旧支线(规);
  }
  var 旧变 = (旧节 && 支线数据(旧节)) ? 支线数据(旧节).变量 : null;
  var 变计 = 支线变量计划(规, 锚点节点们, 变表, 旧变);
  var 计 = {
    ok: 校.错.length === 0,
    错: 校.错, 警: 校.警, 草: 规, 标题: 标题,
    段名: 段名, 变量们: 变计.变量们, 变量: 变计.变量,
    锚点们: 锚点节点们.map(function (n) { return { id: String(n.id), 标题: String(n.标题 || n.id), 旗: 支线锚点旗(n) } })
  };
  计.词条 = {
    board: 'event', sub: 'side', title: 标题,
    digest: '支线 · ' + 规.大类 + ' · ' + 规.子类 + '（自动生成）',
    body: 支线词条正文(规, 标题, 段名, 锚点节点们, 计.变量),
    importance: 4, flags: ['keyword', 'progress', 'public'],
    aliases: 规.内容.关键词.filter(function (k) { return k && k !== 标题 }).slice(0, 6)
  };
  计.EJS = {
    board: 'concept', sub: 'code',
    title: (规.换 && 已有题.indexOf('支线触发_' + 标题) >= 0) ? ('支线触发_' + 标题) : 支线名字唯一('支线触发_' + 标题, 已有题),
    digest: '支线触发条件（自动生成 · 变量 + EJS）',
    body: 支线EJS正文(规, 标题, 计.变量, 锚点节点们),
    importance: 6, flags: ['ondemand', 'public'],
    content: { mode: 'ejs', role: 'standard' }, cond: { mode: 'none', keywords: [] }
  };
  /* 节点：类型「支线」= 事件类（虚线框由 CSS 画）；时间跟着锚点所在段走 */
  计.锚点条件 = (function () {
    var 旗们 = 计.锚点们.map(function (a) { return a.旗 }).filter(function (x) { return !!x });
    if (!旗们.length) return '';
    var 连 = 规.锚点语义 === '全部' ? ' && ' : ' || ';
    return 旗们.map(function (f) { return 'getvar("' + f + '")' }).join(连);
  })();
  计.锚点说明 = 计.锚点们.map(function (a) { return '「' + a.标题 + '」' }).join(规.锚点语义 === '全部' ? ' + ' : ' / ');

  var 旧停 = (旧节 && 旧节.重复 && 旧节.重复.停止) ? 旧节.重复.停止 : null;
  var 支线生成 = {
    模板: 规.模板, 大类: 规.大类, 子类: 规.子类,
    锚点: 规.独立 ? [] : 规.锚点.slice(), 锚点语义: 规.锚点语义, 独立: 规.独立,
    条件: 规.条件, 频率: 规.频率, 收束: 规.收束, 内容: 规.内容, 机会类别: 规.机会类别, 亲密: !!规.亲密,
    变量: { 好感: 计.变量.好感, 关系: 计.变量.关系, 旗: 计.变量.旗, 次数: 计.变量.次数, 收束: 计.变量.收束, 锚点旗: 计.变量.锚点旗 }
  };
  /* 支线自己的时间层：只放 支线.时间（最早天/最晚天），不放节点.时间；空对象不落。 */
  var 支线时 = 支线对象(规.时间);
  if (Object.keys(支线时).length) 支线生成.时间 = 支线克隆(支线时);
  if (支线有键(规, '主动联系')) 支线生成.主动联系 = 规.主动联系;
  /* 新建才写「自动」；换模板/重存旧卡时不改旧值。 */
  if (!规.换) 支线生成.自动 = true;
  计.节点 = {
    id: 'side_' + Math.random().toString(36).slice(2, 8),
    标题: 标题, 类型: '支线', 场景: '', 人物: 规.角色 ? [规.角色] : [],
    音乐: {}, cg: null,
    时间: { 段: (锚点节点们[0] && 锚点节点们[0].时间 && 锚点节点们[0].时间.段) || null, 锚定: '自由', 说明: 段名, 种类: 段名 ? '模糊' : '任意' },
    时间锚: {}, 门槛: (function () {      var 旗们 = 计.锚点们.map(function (a) { return a.旗 }).filter(function (x) { return !!x });      if (!旗们.length) return { 类型: '无', 说明: '', ejs: '' };      return { 类型: '需前置事件', 变量: 旗们, 说明: '必须经历 ' + 计.锚点说明 + ' 之后（' + 规.锚点语义 + '）才解锁', ejs: 计.锚点条件 };    })(), 关系影响: [], 关联词条: [标题],
    锁定: false, 位置: 环.位置 || null,
    属性: [], 支线: 支线生成,
    重复: (function () {
      var 模 = 支线次数模式(规.频率);
      return {
        可: 模 !== '一次',
        上限: 模 === '限定' ? 支线次数上限(规.频率) : null,
        停止: 旧停 || (计.变量.收束 ? { 类型: '旗标', 参数: 计.变量.收束 } : null),
        次数模式: 模,
        范围: 规.频率.范围 === '整局' ? '整局' : '每章'
      };
    })()
  };
  计.锚点线们 = 计.锚点们.map(function (a) {
    return { 从: a.id, 到: 计.节点.id, 标注: '必须经历「' + a.标题 + '」解锁', 虚线: true };
  });
  计.摘要 = {
    词条: 计.词条.title, EJS: 计.EJS.title,
    变量: 计.变量们.map(function (v) { return v.title }),
    收束旗: 计.变量.收束 || '',
    收束: 支线收束人话(规) || (规.收束.启用 ? '（未写收束条件）' : '（旧卡未启用）'),
    分流: (规.内容.分流们 || []).map(function (b) { return b.名 }),
    锚点线: 计.锚点线们.length,
    节点: 计.节点.id
  };
  return 计;
}

/* 返回 null = 作者没主动改角色，旧.人物原样不动；否则只更新场上主角对应项。 */
function 支线人物随主角更新(旧, 计) {
  if (!旧 || !计 || !计.草) return null;
  var 草 = 计.草;
  var 新名 = 支线去空(草.角色);
  var 基线 = 支线有键(草, '_角色编辑基线') ? 支线去空(草._角色编辑基线) : 支线规则联系人(旧);
  if (新名 === 基线) return null;
  var 人们 = Array.isArray(旧.人物) ? 旧.人物.slice() : [];
  var 主位 = 支线人物主位(人们);
  if (主位 < 0) return 新名 ? 人们.concat([新名]) : null;
  if (!新名) 人们.splice(主位, 1);
  else 人们[主位] = 支线人物改名(人们[主位], 新名);
  return 人们;
}

/* 已有绑定原样保留；只有缺少本次事件词条时才补一个，不重复添加。 */
function 支线补关联词条(旧, 标题) {
  var 题 = 支线去空(标题);
  if (!题) return 旧;
  if (!Array.isArray(旧)) return [题];
  if (旧.indexOf(题) >= 0) return 旧;
  return 旧.concat([题]);
}
function 支线同值(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  var 甲 = Array.isArray(a), 乙 = Array.isArray(b);
  if (甲 !== 乙) return false;
  if (甲) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (!支线同值(a[i], b[i])) return false;
    return true;
  }
  var 键们 = Object.keys(a), 他键 = Object.keys(b);
  if (键们.length !== 他键.length) return false;
  for (var j = 0; j < 键们.length; j++) {
    var 键 = 键们[j];
    if (!支线有键(b, 键) || !支线同值(a[键], b[键])) return false;
  }
  return true;
}
/* 用旧节点还原向导打开时的规则基线；只比较，不把基线写进数据。 */
function 支线旧规则草稿(旧) {
  var 源 = 支线对象(支线克隆(支线数据(旧)));
  var 角 = 支线规则联系人(旧);
  delete 源.主动联系;
  源.换 = String(旧.id == null ? '' : 旧.id);
  源.角色 = 角;
  源._角色编辑基线 = 角;
  源.主动联系 = {};
  /* 旧时间只做基线；未知键保留，不能因重存被当成作者本轮编辑。 */
  var 旧时 = 支线对象(源.时间);
  if (Object.keys(旧时).length) {
    源._时间编辑基线 = 支线克隆(旧时);
    源._时间编辑 = {};
  }
  return 支线规整草稿(源);
}
/* 角色/标题只影响默认别名；旧别名会由 支线变量计划 保留，
   所以它们变化不再触发 变量 重写（否则会把 次数_沈澄_晚潮回信 改成 次数_晚潮回信）。 */
function 支线变量相关有变(旧, 新) {
  return !支线同值(旧.锚点, 新.锚点) ||
    !支线同值(旧.独立, 新.独立) ||
    !支线同值(支线次数模式(旧.频率), 支线次数模式(新.频率)) ||
    !支线同值(支线收束有(旧), 支线收束有(新)) ||
    !支线同值(旧.条件 && 旧.条件.额外旗标, 新.条件 && 新.条件.额外旗标);
}
function 支线重复相关有变(旧, 新) {
  var 旧频 = 旧.频率 || {}, 新频 = 新.频率 || {};
  var 旧模 = 支线次数模式(旧频), 新模 = 支线次数模式(新频);
  /* 次数/范围/收束才改重复；角色和标题不重写 重复.停止。 */
  return 旧模 !== 新模 ||
    (旧模 === '限定' && !支线同值(支线次数上限(旧频), 支线次数上限(新频))) ||
    !支线同值(旧频.范围, 新频.范围) ||
    !支线同值(支线收束有(旧), 支线收束有(新));
}

/* 把计划写进图（纯：只改传进去的图对象） */
function 支线写入图(图, 计) {
  if (!图 || !计 || !计.节点) return null;
  图.节点 = Array.isArray(图.节点) ? 图.节点 : [];
  图.连线 = Array.isArray(图.连线) ? 图.连线 : [];
  var 旧 = null;
  if (计.草 && 计.草.换) 旧 = 图.节点.filter(function (n) { return String(n.id) === String(计.草.换) })[0] || null;
  if (旧) {
    /* 旧对照必须先取：人物更新会改场上主角，标题更新也不能污染本次重存比较。 */
    var 旧支 = 支线数据(旧) || {};
    var 新支 = 计.节点.支线 || {};
    var 旧草 = 支线旧规则草稿(旧);
    var 草 = 计.草;
    var 新角色 = 支线去空(草.角色);
    var 角色基线 = 支线有键(草, '_角色编辑基线') ? 支线去空(草._角色编辑基线) : 旧草.角色;
    var 作者改了角色 = 新角色 !== 角色基线;
    var 人物 = 支线人物随主角更新(旧, 计);
    var 变量有变 = 支线变量相关有变(旧草, 草);
    var 重复有变 = 支线重复相关有变(旧草, 草);
    /* 支线.时间 只按作者显式编辑的最早天/最晚天改；节点.时间 不在本补丁里。 */
    var 时果 = 支线时间补丁(旧支.时间, 草);
    /* 换模板/重存只覆盖本次向导认识的字段；旧卡里的未知字段（时间/上次变量/
       自动/可见阶段/截止/自定义说明等）原样保留。 */
    var 支线补丁 = {};
    ['模板', '大类', '子类', '锚点', '锚点语义', '独立', '条件', '频率', '收束', '内容'].forEach(function (键) {
      if (!支线同值(旧草[键], 草[键])) 支线补丁[键] = 新支[键];
    });
    /* 机会类别/亲密没有向导控件，只有换模板时才随新模板更新。 */
    if (!支线同值(旧草.模板, 草.模板)) {
      支线补丁.机会类别 = 新支.机会类别;
      支线补丁.亲密 = 新支.亲密;
    }
    /* 只有旧卡本就有规则角色、且作者偏离打开向导时的基线，才同步这个字段；
       未改或旧卡无此字段时原样保留，显式清空写空串。 */
    if (作者改了角色 && 支线有键(旧支, '角色')) 支线补丁.角色 = 新角色;
    if (变量有变) {
      /* 新计划已按旧别名生成；这里再用对象合并兜底，保证未知自定义键不丢。 */
      var 变量补丁 = 支线并入(旧支.变量, 新支.变量);
      ['好感', '关系', '旗', '次数', '收束'].forEach(function (键) {
        if (支线有键(变量补丁, 键) && 支线去空(变量补丁[键]) === '') delete 变量补丁[键];
      });
      支线补丁.变量 = 变量补丁;
    }
    if (计.词条.title) 旧.标题 = 计.词条.title;
    if (人物 !== null) 旧.人物 = 人物;
    旧.支线 = 支线并入(旧支, 支线补丁);
    if (时果.有变) {
      if (时果.删除) delete 旧.支线.时间;
      else 旧.支线.时间 = 时果.时间;
    }
    if (重复有变) {
      var 重复补丁 = 支线并入(旧.重复, 计.节点.重复);
      /* 作者没动停止条件时，原 重复.停止 必须原样留下。 */
      if (旧.重复 && 旧.重复.停止 && !重复补丁.停止) 重复补丁.停止 = 支线克隆(旧.重复.停止);
      旧.重复 = 重复补丁;
    }
    旧.关联词条 = 支线补关联词条(旧.关联词条, 计.词条.title);
    /* 节点自己的时间（段/说明）只由节点时间编辑器真实修改；这里不读不写。
       支线时间另走 旧.支线.时间，避免两处同名最早天/最晚天互相覆盖。 */
    /* 主动联系只在作者动过这层时更新；旧数据回读不算编辑，不能因重存清掉引用。
       旧扁平 节点.主动联系 仍需迁到 支线.主动联系，迁完才删扁平键。 */
    var 联编辑 = !!(计.草 && 计.草._主动联系编辑);
    var 有扁联 = 支线有键(旧, '主动联系');
    var 有嵌联 = 支线有键(旧支, '主动联系');
    var 作者联 = 支线有键(计.节点.支线, '主动联系') ? 支线主动联系规整(计.节点.支线.主动联系, 支线主动联系环境(计.草)) : null;
    if (联编辑) {
      if (作者联) 旧.支线.主动联系 = 作者联;
      else delete 旧.支线.主动联系;
      delete 旧.主动联系;
    } else if (有扁联) {
      if (作者联) {
        旧.支线.主动联系 = 作者联;
        delete 旧.主动联系;
      } else if (有嵌联) {
        delete 旧.主动联系;
      }
      /* 没有任何可迁内容时保留旧扁平对象，不冒充已迁移。 */
    } else {
      /* 已有嵌套时，扁平旧键只是历史重复；删掉不影响引用。 */
      delete 旧.主动联系;
    }
    /* 只迁移当前正在换模板/重存的节点；不遍历其它节点，不改未编辑节点演出。 */
    return 旧;
  }
  var 新 = JSON.parse(JSON.stringify(计.节点));
  图.节点.push(新);
  return 新;
}

/* 变量落库：整表 POST（和「登记缺失变量」同一条路） */
function 支线登记变量(变量们, 然后) {
  var 工程 = STORE.project, 库 = STORE.vault, 图 = STORY.图;
  var 好 = function (前, 后, 错) {
    /* 归属由调用方的 当前() 统一判定；过期也必须回调，调用方才能结束 busy。 */
    if (然后) 然后(前, 后, 错);
  };
  if (!变量们 || !变量们.length) { 好([], []); return; }
  if (!VARS || (STORY.变量表 && JSON.stringify(STORY.变量表) !== JSON.stringify(VARS))) {
    好(变量们.map(function (v) { return v.title }), [], '请重新载入变量表'); return;
  }
  var t = JSON.parse(JSON.stringify(VARS));
  t.objects = (t.objects && t.objects.length) ? t.objects : [{ id: 'o1', title: '支线自动生成' }];
  t.variables = t.variables || [];
  var 组 = t.objects[0].id || 'o1';
  var 有 = Object.create(null);
  t.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = 1 });
  var 编号 = new Set(t.variables.map(function (v) { return v && v.id }));
  var 号 = t.variables.length + 1, 新 = [];
  变量们.forEach(function (v) {
    if (!v || !v.title || 有[v.title]) return;
    有[v.title] = 1;
    新.push(v.title);
    while (编号.has('v' + 号)) 号++;
    t.variables.push({
      id: 'v' + 号++, title: v.title, objectId: 组, enabled: true,
      type: v.type || 'number', defaultValue: v.defaultValue == null ? 0 : v.defaultValue,
      description: v.description || '支线库自动生成 —— 值域/初值去「变量」页确认',
      updateRule: '', readMode: 'required'
    });
  });
  if (!新.length) { 好([], []); return; }
  return STORE.saveVarsCandidate(t).then(function (d) {
    if (!d || !d.ok) { 好(新, [], (d && d.error) || '变量保存未获确认'); return }
    好(新, 新);
  }, function (err) { 好(新, [], err.message) });
}

/* 结果提示（创建完弹一次，列名称，可点跳转） */
function 支线结果面板(结果) {
  var 老 = document.getElementById('st-sideresult');
  if (老 && 老.parentNode) 老.parentNode.removeChild(老);
  var 盒 = document.createElement('div');
  盒.id = 'st-sideresult';
  盒.className = 'st-dlg';
  var 行 = [];
  行.push('<div class="st-dlg-box st-swz-box">');
  行.push('<h4>' + (结果.ok === false ? '支线待补全' : (结果.换 ? '换模板完成' : '支线建好了')) + '：' + 支线逃(结果.标题 || '') + '</h4>');
  行.push('<div class="st-swz-sum">');
  行.push('<div class="st-swz-sumrow"><b>事件词条</b><span>' + 支线逃(结果.词条 || '') + '</span>' +
    '<button class="rbtn tiny ghost" data-支线跳="author">去看看</button></div>');
   行.push('<div class="st-swz-sumrow"><b>EJS 词条</b><span>' + 支线逃(结果.EJS || '') + '</span>' +
     '<button class="rbtn tiny ghost" data-支线跳="code">去看看</button></div>');
  if (结果.换 && (结果.词条更新 || 结果.EJS更新)) {
    行.push('<div class="st-swz-sumrow"><b>词条保护</b><span>事件：' + 支线逃(结果.词条更新 || '') + '；EJS：' + 支线逃(结果.EJS更新 || '') + '</span></div>');
    if (结果.词条更新 === '保留手写' || 结果.EJS更新 === '保留手写') {
      行.push('<div class="st-dlg-tip">手写正文 / 人工摘要未改；本次只保存已确认的支线规则。</div>');
    }
  }

  var 缺写 = 结果.变量未落盘 || [];
  行.push('<div class="st-swz-sumrow"><b>变量</b><span>' + 支线逃((结果.变量们 || []).join('、') || (缺写.length ? ('没写进去：' + 缺写.join('、')) : '（没有新增）')) + '</span>' +
    ((结果.变量们 || []).length ? '<button class="rbtn tiny ghost" data-支线跳="vars">去变量页</button>' : '') + '</div>');
  行.push('<div class="st-swz-sumrow"><b>锚点线</b><span>' + (结果.锚点线 || 0) + ' 条（虚线，表示解锁依赖）</span></div>');
  行.push('<div class="st-swz-sumrow"><b>体检</b><span>' + 支线逃(结果.体检 || '') + '</span><button class="rbtn tiny ghost" data-支线跳="health">看体检</button></div>');
  行.push('</div>');
  if (缺写.length) 行.push('<div class="st-dlg-tip st-swz-warn">变量表没写进去（服务离线？）：' + 支线逃(缺写.join('、')) + ' —— 联网后去变量页补登记。</div>');
  if ((结果.体检清单 || []).length) {
    行.push('<div class="st-dlg-tip">' + (结果.体检清单 || []).map(function (x) { return '· ' + 支线逃(x) }).join('<br>') + '</div>');
  }
  行.push('<div class="st-dlg-acts"><button id="st-sideresult-ok" class="st-go">知道了</button></div>');
  行.push('</div>');
  盒.innerHTML = 行.join('');
  document.body.appendChild(盒);
  var 好 = document.getElementById('st-sideresult-ok');
  if (好) 好.addEventListener('click', function () { 支线关掉('st-sideresult') });
}

function 支线关掉(id) {
  var 盒 = document.getElementById(id);
  if (盒 && 盒.parentNode) 盒.parentNode.removeChild(盒);
}

/* 既有支线的词条更新必须拿到带工程/仓/词条身份的回执。app.js 的 mutateEntry
   只返回 boolean，且不等待 STORE.save；STORE.save 虽返回 Promise，却不带上述身份。
   这里复用 STORE.post 的服务端限定更新合同，不另建提交入口。 */
function 支线确认保存依赖(图, 卡, 要写词条, 要写变量) {
  if (typeof STORE === 'undefined' || !STORE) return ['STORE 未接入'];
  var 缺 = [];
  if (STORE.live !== true) 缺.push('未连接可确认的本地服务');
  if (!支线去空(STORE.project) || !支线去空(STORE.vault)) 缺.push('缺少工程 / 设定库归属');
  if (!图 || !Array.isArray(图.节点) || !Array.isArray(图.连线)) 缺.push('导图身份无效');
  if (!卡 || !Array.isArray(卡.entries)) 缺.push('CARD.entries 未接入');
  if (typeof 存导图 !== 'function') 缺.push('存导图({立即确认:true}) 未接入');
  /* 卡内剧情不在这里拦：支线落库会复制候选图，走 提交卡内剧情候选 的确认路径。 */
  if (要写词条) {
    if (typeof STORE.post !== 'function') 缺.push('STORE.post 未接入');
    if (typeof STORE.push !== 'function') 缺.push('STORE.push 未接入');
  }
  if (要写变量 && typeof STORE.saveVarsCandidate !== 'function') 缺.push('变量保存接口未接入');
  return 缺;
}
function 支线正式词条(题, 板, 子, 卡) {
  var 名 = 支线去空(题);
  if (!名) return { 条: null, 错: '没有目标词条标题' };
  var 列 = (卡 && Array.isArray(卡.entries) ? cardEntries(卡) : []).filter(function (e) {
    return e && String(e.title || '') === 名 && String(e.board || '') === 板 && String(e.sub || '') === 子;
  });
  if (列.length !== 1) return { 条: null, 错: (列.length ? '同名同板块词条不唯一' : '找不到正式词条') + '：' + 名 };
  var 条 = 列[0];
  if (!支线去空(条.short) || String(条.id == null ? '' : 条.id) === '') return { 条: null, 错: '词条缺少 short / id：' + 名 };
  var 同号 = cardEntries(卡).filter(function (e) { return e && String(e.short) === String(条.short) });
  if (同号.length !== 1) return { 条: null, 错: 'short 对应词条不唯一，拒绝猜目标：' + 条.short };
  return { 条: 条, 错: '' };
}
function cardEntries(卡) { return 卡 && Array.isArray(卡.entries) ? 卡.entries : []; }
/* 只有旧正文逐字等于“按旧节点规则重算出的旧自动稿”才允许更新；节点明确标了
   自动=false、旧规则无法重算、或正文已手改，都按手稿保留。人工摘要同样逐字判源。 */
function 支线自动稿更新计划(条, 旧节点, 旧计, 新计, 类) {
  var 标签 = 类 === 'EJS' ? 'EJS 词条' : '事件词条';
  var 出 = { 状态: '缺少正式依赖', 条: 条 || null, 补丁: {}, 基: {}, 说明: 标签 + '缺少正式依赖', 尝试过: false, 工程: '', 库: '', 还原: '无需还原' };
  if (!条) return 出;
  var 旧稿 = 旧计 && (类 === 'EJS' ? 旧计.EJS : 旧计.词条);
  var 新稿 = 新计 && (类 === 'EJS' ? 新计.EJS : 新计.词条);
  if (!旧稿 || !新稿 || !旧计.ok) {
    出.状态 = '保留手写'; 出.说明 = 标签 + '的旧规则无法重算，不能确认旧自动稿'; return 出;
  }
  if (旧节点 && 支线数据(旧节点) && 支线数据(旧节点).自动 === false) {
    出.状态 = '保留手写'; 出.说明 = 标签 + '所属节点标为人工内容'; return 出;
  }
  if (String(条.body == null ? '' : 条.body) !== String(旧稿.body == null ? '' : 旧稿.body)) {
    出.状态 = '保留手写'; 出.说明 = 标签 + '旧正文不是可确认的旧自动稿'; return 出;
  }
  if (String(条.body == null ? '' : 条.body) !== String(新稿.body == null ? '' : 新稿.body)) {
    出.补丁.body = String(新稿.body == null ? '' : 新稿.body);
    出.基.body = String(条.body == null ? '' : 条.body);
  }
  if (类 !== 'EJS' &&
      String(条.digest == null ? '' : 条.digest) === String(旧稿.digest == null ? '' : 旧稿.digest) &&
      String(条.digest == null ? '' : 条.digest) !== String(新稿.digest == null ? '' : 新稿.digest)) {
    出.补丁.digest = String(新稿.digest == null ? '' : 新稿.digest);
    出.基.digest = String(条.digest == null ? '' : 条.digest);
  }
  if (!Object.keys(出.补丁).length) {
    出.状态 = '无需改动'; 出.说明 = 标签 + '生成文本没有变化'; return 出;
  }
  Object.keys(出.补丁).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(出.基, k)) 出.基[k] = 支线克隆(条[k]) });
  出.状态 = '待写入'; 出.说明 = 标签 + '已确认是旧自动稿，生成文本有变化';
  return 出;
}
function 支线写正式词条(计, 当前, 卡) {
  if (!计 || 计.状态 !== '待写入') return Promise.resolve(计);
  var 条 = 计.条, 补 = 计.补丁, 基 = 计.基;
  var 拒 = function (状态, 话) { 计.状态 = 状态; 计.说明 = 话; return Promise.resolve(计) };
  if (!当前() || CARD !== 卡 || cardEntries(卡).indexOf(条) < 0) return 拒('已过期', '词条所属工程 / 卡 / 导图已切换');
  if (!STORE.live || !支线去空(STORE.project) || !支线去空(STORE.vault) || typeof STORE.post !== 'function') return 拒('缺少正式依赖', '词条保存缺少可确认的服务依赖');
  var 待 = STORE.pending && STORE.pending[条.short];
  var 撞 = Object.keys(补).filter(function (k) { return 待 && Object.prototype.hasOwnProperty.call(待, k) });
  if (撞.length) return 拒('写入失败', '词条有未保存编辑（' + 撞.join('、') + '），未覆盖');
  var 已变 = Object.keys(补).filter(function (k) {
    return !支线同值(条[k], 基[k]) && !支线同值(条[k], 补[k]);
  });
  if (已变.length) return 拒('写入失败', '词条同字段已被修改（' + 已变.join('、') + '），未覆盖');
  计.工程 = STORE.project; 计.库 = STORE.vault;
  var 请求;
  try {
    请求 = STORE.post('/api/update', {
      project: 计.工程, vault: 计.库, short: 条.short, entryId: 条.id,
      basePatch: 基, patch: 补
    });
    计.尝试过 = true;
  } catch (e) {
    return 拒('写入失败', '词条保存请求未发出：' + String((e && e.message) || e));
  }
  return Promise.resolve(请求).then(function (回) {
    if (!回 || 回.ok !== true || String(回.project) !== String(计.工程) || String(回.vault) !== String(计.库) ||
        String(回.id) !== String(条.id) || String(回.short) !== String(条.short)) {
      return 拒('写入未确认', '词条保存回执缺少或不属于当前工程 / 词条');
    }
    if (!当前() || CARD !== 卡 || cardEntries(卡).indexOf(条) < 0) return 拒('已过期', '词条保存回执回来时归属已切换');
    var 后待 = STORE.pending && STORE.pending[条.short];
    var 后撞 = Object.keys(补).filter(function (k) { return 后待 && Object.prototype.hasOwnProperty.call(后待, k) });
    if (后撞.length) return 拒('写入失败', '保存期间词条出现新的未保存编辑（' + 后撞.join('、') + '）');
    var 后变 = Object.keys(补).filter(function (k) {
      return !支线同值(条[k], 基[k]) && !支线同值(条[k], 补[k]);
    });
    if (后变.length) return 拒('写入失败', '保存期间词条同字段已被修改（' + 后变.join('、') + '）');
    计.状态 = '已写入'; 计.说明 = '服务端已确认，等导图确认'; return 计;
  }, function (e) {
    return 拒('写入失败', '词条保存失败：' + String((e && e.message) || e));
  });
}
function 支线顺序写正式词条(计划们, 当前, 卡) {
  var 已写 = [], 失败话 = '', 链 = Promise.resolve();
  计划们.forEach(function (计) {
    链 = 链.then(function () {
      if (失败话) return;
      return 支线写正式词条(计, 当前, 卡).then(function () {
        if (计.尝试过) 已写.push(计);
        if (['写入失败', '写入未确认', '缺少正式依赖', '已过期'].indexOf(计.状态) >= 0) 失败话 = 计.说明;
      }, function (e) {
        计.状态 = '写入失败'; 计.说明 = '词条保存失败：' + String((e && e.message) || e);
        if (计.尝试过) 已写.push(计);
        失败话 = 计.说明;
      });
    });
  });
  return 链.then(function () { return { ok: !失败话, 已写: 已写, 错: 失败话 } });
}
/* 后续变量/导图失败时，只对本次确实尝试过的自动稿做带身份的补偿写入；
   补偿未确认也不冒充已还原，原节点可按同一 CAS 合同重试。 */
function 支线回滚正式词条(已写, 当前, 卡) {
  var 链 = Promise.resolve();
  已写.forEach(function (计) {
    链 = 链.then(function () {
      if (!计.尝试过) return;
      if (!当前() || CARD !== 卡 || cardEntries(卡).indexOf(计.条) < 0) {
        计.还原 = '未确认：归属已切换'; return;
      }
      var 请求;
      try {
        请求 = STORE.post('/api/update', {
          project: 计.工程, vault: 计.库, short: 计.条.short, entryId: 计.条.id,
          basePatch: 计.补丁, patch: 计.基
        });
      } catch (e) {
        计.还原 = '未确认：' + String((e && e.message) || e); return;
      }
      return Promise.resolve(请求).then(function (回) {
        if (!回 || 回.ok !== true || String(回.project) !== String(计.工程) || String(回.vault) !== String(计.库) ||
            String(回.id) !== String(计.条.id) || String(回.short) !== String(计.条.short)) throw new Error('还原回执不匹配');
        计.还原 = '已还原'; if (计.状态 === '已写入') 计.状态 = '已还原';
      }, function (e) { 计.还原 = '未确认：' + String((e && e.message) || e) });
    });
  });
  return 链.then(function () { return 已写 });
}
function 支线应用正式词条(已写, 当前, 卡) {
  var 错 = [];
  已写.forEach(function (计) {
    if (计.状态 !== '已写入') return;
    var 条 = 计.条, 补 = 计.补丁, 基 = 计.基;
    if (!当前() || CARD !== 卡 || cardEntries(卡).indexOf(条) < 0) { 错.push(计.说明 + '：本地归属已切换'); return }
    var 待 = STORE.pending && STORE.pending[条.short];
    var 撞 = Object.keys(补).filter(function (k) { return 待 && Object.prototype.hasOwnProperty.call(待, k) });
    if (撞.length) { 错.push('本地词条有更新的未保存编辑（' + 撞.join('、') + '），未覆盖'); return }
    var 已变 = Object.keys(补).filter(function (k) { return !支线同值(条[k], 基[k]) && !支线同值(条[k], 补[k]) });
    if (已变.length) { 错.push('本地词条同字段已被修改（' + 已变.join('、') + '），未覆盖'); return }
    var 已是目标 = Object.keys(补).every(function (k) { return 支线同值(条[k], 补[k]) });
    if (!已是目标) {
      var 前 = {};
      Object.keys(补).forEach(function (k) { 前[k] = 支线克隆(基[k]) });
      try { STORE.push({ kind: 'update', short: 条.short, before: 前 }) } catch (e) { 错.push('本地撤销记录失败：' + String((e && e.message) || e)); return }
      Object.keys(补).forEach(function (k) { 条[k] = 支线克隆(补[k]) });
    }
    计.状态 = '已更新';
  });
  return { ok: 错.length === 0, 错: 错 };
}
function 支线确认存图(当前) {
  if (typeof 存导图 !== 'function') return Promise.resolve({ ok: false, 错: '缺少正式依赖：存导图({立即确认:true}) 未接入' });
  if (!当前()) return Promise.resolve({ ok: false, 过期: true, 错: '工程 / 库 / 导图已切换，未提交' });
  return Promise.resolve().then(function () { return 存导图({ 立即确认: true }) }).then(function (确认) {
    if (!当前()) return { ok: false, 过期: true, 错: '导图保存回执回来时归属已切换' };
    if (确认 !== true) return { ok: false, 错: '导图保存未获真实确认，未提示已保存' };
    return { ok: true };
  }, function (e) { return { ok: false, 错: '导图保存失败：' + String((e && e.message) || e) } });
}
function 支线还原节点(图, 节点, 快照, 变后, 当前) {
  if (!当前() || !图 || (图.节点 || []).indexOf(节点) < 0 || !支线同值(节点, 变后)) return false;
  Object.keys(节点).forEach(function (k) { delete 节点[k] });
  Object.keys(快照).forEach(function (k) { 节点[k] = 支线克隆(快照[k]) });
  return true;
}

/* 创建 / 保存（真正的副作用那一半）。回调 然后(结果) */
function 支线落库(草, 然后, 编辑收信配乐) {
  var 存储 = (typeof STORE !== 'undefined') ? STORE : null;
  var 故事 = (typeof STORY !== 'undefined') ? STORY : null;
  var 卡 = (typeof CARD !== 'undefined') ? CARD : null;
  var 工程 = 存储 ? 存储.project : undefined, 库 = 存储 ? 存储.vault : undefined;
  /* 卡内剧情编辑：STORY.图 只是空舞台，真实旧图在 STORY.卡内剧情.图。
     所有支线规则先写进候选副本，成功后才由 提交卡内剧情候选 替换并确认。 */
  var 卡内 = (故事 && 故事.卡内剧情 && typeof 故事.卡内剧情 === 'object') ? 故事.卡内剧情 : null;
  var 卡内标识 = 卡内 ? String(卡内.标识 || '') : '';
  var 图 = 卡内 ? (支线克隆(卡内.图) || {}) : (故事 ? 故事.图 : null);
  if (卡内) {
    图.节点 = Array.isArray(图.节点) ? 图.节点 : [];
    图.连线 = Array.isArray(图.连线) ? 图.连线 : [];
    图.时间轴 = Array.isArray(图.时间轴) ? 图.时间轴 : [];
  }
  var 原选中 = 故事 ? 故事.选中 : null;
  var 收信配乐 = 编辑收信配乐 === true;
  var 卡内已提交 = false;
  function 当前() {
    try {
      if (typeof STORE === 'undefined' || typeof STORY === 'undefined' || typeof CARD === 'undefined' ||
          STORE !== 存储 || STORY !== 故事 || CARD !== 卡 || 存储.project !== 工程 || 存储.vault !== 库) return false;
      if (卡内) {
        if (STORY.卡内剧情 === 卡内 && String(卡内.标识 || '') === 卡内标识) return true;
        return 卡内已提交 && !STORY.卡内剧情 && !!STORY.图;
      }
      return STORY.图 === 图;
    } catch (e) { return false }
  }
  function 结束(结果) { if (然后) 然后(结果) }
  function 说错(结果) { try { if (typeof 说一句 === 'function') 说一句((结果.错 && 结果.错.join('；')) || '支线保存失败') } catch (e) {} }
  var 开工 = function () {
    if (!存储 || !故事 || !卡 || !图) {
      结束({ ok: false, 缺依赖: ['STORE / STORY / CARD / 导图未接入'], 错: ['缺少正式依赖：STORE / STORY / CARD / 导图未接入'] }); return;
    }
    if (!当前()) { 结束({ ok: false, 过期: true, 错: ['项目、库、卡或导图已切换，请重新打开原节点保存'] }); return; }
    if (卡内 && typeof 提交卡内剧情候选 !== 'function') {
      结束({ ok: false, 缺依赖: ['提交卡内剧情候选 未接入'], 错: ['缺少正式依赖：提交卡内剧情候选 未接入'] }); return;
    }
    var 计 = 支线依赖计划(草, { 图: 图 });
    if (!计.ok) {
      if (然后) 然后({ ok: false, 错: 计.错, 警: 计.警 });
      else try { 说一句(计.错.join('；')) } catch (e) {}
      return;
    }
    var 换 = !!计.草.换;
    var 旧 = 支线重复(图, 计.草);
    if (旧 && !换) {
      STORY.提示 = '已经建过同样的支线（「' + 旧.标题 + '」，同模板同锚点）—— 没重复创建';
      try { renderStorymap() } catch (e) {}
      if (然后) 然后({ ok: false, 重复: 旧.标题, 错: ['已存在：' + 旧.标题] });
      return;
    }
    var 结果 = { ok: true, 标题: 计.词条.title, 词条: 计.词条.title, EJS: 计.EJS.title, 变量们: [], 锚点线: 计.锚点线们.length, 体检: '待跑', 体检清单: [], 换: 计.草.换 || '', 节点: 计.草.换 || '', 词条更新: '', EJS更新: '', 错: [], 缺依赖: [], 写入失败: [] };
    var 旧节点 = 换 ? ((图.节点 || []).filter(function (n) { return n && String(n.id) === String(计.草.换) })[0] || null) : null;
    var 旧快照 = 旧节点 ? 支线克隆(旧节点) : null;
    var 写计划们 = [];
    if (换) {
      if (!旧节点) {
        结果.ok = false; 结果.缺依赖 = ['原支线节点不在当前导图']; 结果.错 = ['缺少正式依赖：原支线节点不在当前导图'];
        说错(结果); 结束(结果); return;
      }
      var 旧计 = 支线依赖计划(支线旧规则草稿(旧节点), { 图: 图, 条目们: 支线条目们(), 变量表: STORY.变量表 });
      var 条找 = 支线正式词条(计.词条.title, 'event', 'side', 卡);
      var ejs找 = 支线正式词条(计.EJS.title, 'concept', 'code', 卡);
      var 词条计 = 支线自动稿更新计划(条找.条, 旧节点, 旧计, 计, '事件');
      var ejs计 = 支线自动稿更新计划(ejs找.条, 旧节点, 旧计, 计, 'EJS');
      写计划们 = [词条计, ejs计];
      结果.词条更新 = 词条计.状态; 结果.EJS更新 = ejs计.状态;
      var 要写词条 = 写计划们.some(function (x) { return x.状态 === '待写入' });
      var 缺 = 支线确认保存依赖(图, 卡, 要写词条, 计.变量们.length > 0);
      if (条找.错) 缺.push('事件词条：' + 条找.错);
      if (ejs找.错) 缺.push('EJS 词条：' + ejs找.错);
      if (缺.length) {
        写计划们.forEach(function (x) { if (x.状态 === '待写入' || x.状态 === '缺少正式依赖') x.状态 = '缺少正式依赖' });
        结果.词条更新 = 词条计.状态; 结果.EJS更新 = ejs计.状态;
        结果.ok = false; 结果.缺依赖 = 缺; 结果.错 = ['缺少正式依赖：' + 缺.join('；')];
        说错(结果); 结束(结果); return;
      }
    } else if (typeof STORE === 'undefined' || !STORE.create) {
      结果.ok = false; 结果.错 = ['STORE 不可用（离线？）']; 说错(结果); 结束(结果); return;
    }
    if (换 && 收信配乐 && STORY.选中 !== 原选中) {
      结果.ok = false; 结果.过期 = true; 结果.错 = ['保存前选中节点已切换，请重新打开原节点'];
      说错(结果); 结束(结果); return;
    }
    var 存好 = function () {
      if (!当前()) { 结果.ok = false; 结果.过期 = true; 结果.错 = ['保存回执回来时项目、库、卡或导图已切换']; 说错(结果); 结束(结果); return; }
      if (收信配乐 && STORY.选中 !== 结果.节点) {
        结果.ok = false; 结果.过期 = true; 结果.错 = ['保存时选中节点已切换，请重新打开原节点']; 说错(结果); 结束(结果); return;
      }
      if (!结果.ok) { 说错(结果); 结束(结果); return; }
      try {
        if (typeof 跑体检 === 'function') {
          var 检 = 跑体检();
          var 红们 = ((检 && 检.清单) || []).filter(function (x) { return x.级别 === '红' });
          结果.体检 = 红们.length ? ('🔴 ' + 红们.length + ' 条必须修') : '0 红';
          结果.体检清单 = 红们.slice(0, 5).map(function (x) { return String(x.话 || '') });
        }
      } catch (e2) {}
      STORY.提示 = 换
        ? ('已保存支线规则：事件词条 ' + 结果.词条更新 + '、EJS ' + 结果.EJS更新 + '，导图已确认 —— 体检 ' + 结果.体检)
        : ('已自动创建：事件词条 1、变量 ' + 结果.变量们.length + '、EJS 词条 1、锚点线 ' + 结果.锚点线 + ' —— 体检 ' + 结果.体检);
      try { renderStorymap() } catch (e3) {}
      支线结果面板(结果);
      结束(结果);
    };
    /* 线上图仍走 存导图({立即确认:true})；卡内剧情走候选图 + 确认替换。
       两条路都只在真实回执后才提示成功，取消/失败原样回报。 */
    var 提交图 = function () {
      if (!卡内) return 支线确认存图(当前);
      if (typeof 提交卡内剧情候选 !== 'function') return Promise.resolve({ ok: false, 错: '缺少正式依赖：提交卡内剧情候选 未接入' });
      if (!当前()) return Promise.resolve({ ok: false, 过期: true, 错: '卡内剧情归属已切换，未提交' });
      var 提交前提示 = 故事 ? 故事.提示 : '';
      return Promise.resolve().then(function () { return 提交卡内剧情候选(图); }).then(function (成) {
        if (成 === true) {
          卡内已提交 = true;
          if (!当前()) return { ok: false, 过期: true, 错: '卡内剧情替换回执回来时归属已切换' };
          return { ok: true };
        }
        var 话 = (故事 && 故事.提示 && 故事.提示 !== 提交前提示) ? String(故事.提示) : '卡内剧情未替换，本次支线未保存';
        return { ok: false, 错: 话 };
      }, function (e) {
        return { ok: false, 错: '卡内剧情替换失败：' + String((e && e.message) || e) };
      });
    };
    var 写入口;
    if (换) 写入口 = 支线顺序写正式词条(写计划们, 当前, 卡);
    else 写入口 = Promise.resolve().then(function () {
      return STORE.create('event', 'side', 计.词条, true);
    }).then(function () {
      if (!当前()) throw new Error('项目、库、卡或导图已切换，本次创建已过期');
      return STORE.create('concept', 'code', 计.EJS, true);
    }).then(function () {
      return { ok: true, 已写: [], 错: '' };
    }).catch(function (err) {
      return { ok: false, 已写: [], 错: '支线词条创建失败：' + String((err && err.message) || err) };
    });
    var 已写 = [], 待还原节点 = null, 节点变后 = null, 图已确认 = false;
    写入口.then(function (写果) {
      已写 = 写果.已写;
      if (!写果.ok) {
        return 支线回滚正式词条(写果.已写, 当前, 卡).then(function () {
          结果.ok = false; 结果.写入失败 = [写果.错]; 结果.错 = [写果.错];
          写计划们.forEach(function (x) { if (x.还原 && x.还原.indexOf('未确认') === 0) 结果.错.push(x.还原) });
           STORY.提示 = 换 ? '支线词条保存失败，原节点可重试' : '支线词条创建失败，请核对已建词条后再重试'; 说错(结果); 结束(结果);

        });
      }
      return new Promise(function (resolve) {
        支线登记变量(计.变量们, function (想加, 加好, 错) { resolve({ 想加: 想加 || [], 加好: 加好 || [], 错: 错 || '' }) });
      }).then(function (变果) {
        结果.变量们 = 变果.加好;
         if (变果.错 && 换) {
           return 支线回滚正式词条(写果.已写, 当前, 卡).then(function () {
             结果.ok = false; 结果.错 = ['变量登记失败：' + 变果.错]; 结果.写入失败 = 结果.错.slice();
             STORY.提示 = '支线保存失败，原节点可重试'; 说错(结果); 结束(结果);
           });
         }
         if (变果.错) {
          结果.ok = false; 结果.错 = ['变量登记失败：' + 变果.错];
          结果.变量未落盘 = 变果.想加.filter(function (x) { return 变果.加好.indexOf(x) < 0 });
         }

         if (换 && 收信配乐 && STORY.选中 !== 原选中) {
           return 支线回滚正式词条(写果.已写, 当前, 卡).then(function () {
             结果.ok = false; 结果.过期 = true; 结果.错 = ['保存期间选中节点已切换，请重新打开原节点'];
             STORY.提示 = '选中节点已切换，本次支线保存未提交'; 说错(结果); 结束(结果);
           });
         }
         if (换 && !支线同值(旧节点, 旧快照)) {
           return 支线回滚正式词条(写果.已写, 当前, 卡).then(function () {
             结果.ok = false; 结果.过期 = true; 结果.错 = ['原支线节点在保存期间已变化，请重新打开原节点重试'];
             STORY.提示 = '原支线节点已变化，本次保存未提交'; 说错(结果); 结束(结果);
           });
         }
          var 节点 = 支线写入图(图, 计);

        if (!节点 || !当前()) {
          return 支线回滚正式词条(写果.已写, 当前, 卡).then(function () {
            结果.ok = false; 结果.过期 = true; 结果.错 = ['写图时归属已切换或原节点丢失']; 说错(结果); 结束(结果);
          });
        }
        结果.节点 = 节点.id;
        STORY.选中 = 节点.id;
         var 变后 = 换 ? 支线克隆(节点) : null;
         待还原节点 = 换 ? 节点 : null; 节点变后 = 变后;
          if (!换 && !收信配乐 && !卡内) { try { 存导图() } catch (e) {} 存好(); return; }
          return 提交图().then(function (存果) {

           if (!存果.ok) {
             var 还原 = 换 ? 支线还原节点(图, 节点, 旧快照, 变后, 当前) : true;
             return 支线回滚正式词条(写果.已写, 当前, 卡).then(function () {
                var 未还原 = 写果.已写.filter(function (x) { return x.还原 && x.还原.indexOf('未确认') === 0 });
                结果.ok = false; 结果.错 = [存果.错 + (未还原.length ? '；部分自动稿写入未确认，原节点可重试' : '')];
                /* 卡内剧情新节点未替换成功时，候选节点没有落到 STORY.图；
                   不把候选 id 冒充已存在节点，重开向导仍按“新建”处理。 */
                if (卡内 && !换) 结果.节点 = '';
                if (存果.过期 || (换 && !还原)) 结果.过期 = true;
               STORY.提示 = 卡内 ? ('卡内剧情未替换：' + 存果.错) : '支线保存未确认，未提示已保存';
               try { renderStorymap() } catch (e4) {}
               说错(结果); 结束(结果);
             });
            }
            图已确认 = true; 待还原节点 = null; 节点变后 = null;
            var 本地 = 支线应用正式词条(写果.已写, 当前, 卡);

           if (!本地.ok) {
             结果.ok = false; 结果.部分成功 = true; 结果.错 = ['导图已确认保存，但本地词条状态冲突：' + 本地.错.join('；')];
             STORY.提示 = '导图已存，词条本地状态待核对'; 说错(结果); 结束(结果); return;
           }
           if (换) { 结果.词条更新 = 词条计.状态; 结果.EJS更新 = ejs计.状态; }
           存好();

        });
      });
    }).catch(function (err) {
      var 话 = String((err && err.message) || err);
      if (!图已确认 && 待还原节点) 支线还原节点(图, 待还原节点, 旧快照, 节点变后, 当前);
      var 收尾 = 图已确认 ? Promise.resolve() : 支线回滚正式词条(已写, 当前, 卡);
      return 收尾.then(function () {
        结果.ok = false;
        结果.错 = [图已确认 ? ('服务端已确认保存，但本地收尾失败：' + 话) : ('支线保存失败：' + 话)];
        if (卡内 && !换 && !图已确认) 结果.节点 = '';
        if (图已确认) 结果.部分成功 = true;
        STORY.提示 = 图已确认 ? '服务端已存，本地收尾待核对' : '支线保存失败，原节点可重试';
        try { renderStorymap() } catch (e5) {}
        说错(结果); 结束(结果);
      });
    });
  };
  /* 变量表还没拉回来时先拉一次 —— 不然会把已有的 好感度_ / 关系_ 再建一遍 */
  try {
    if (typeof 载变量表 === 'function' && typeof STORE !== 'undefined' && STORE.live && !(typeof STORY !== 'undefined' && STORY.变量表)) {
      Promise.resolve(载变量表()).then(开工, 开工);
      return;
    }
  } catch (eT) {}
  开工();
}

/* ============================================================
   七、创建向导（弹窗 · 分步 · 默认折叠）
   ============================================================ */
var 支线草 = null;

function 支线选HTML(id, 项们, 值) {
  return '<select id="' + id + '" class="st-swz-sel">' + 项们.map(function (o) {
    return '<option value="' + 支线逃(o[0]) + '"' + (String(o[0]) === String(值) ? ' selected' : '') + '>' + 支线逃(o[1]) + '</option>';
  }).join('') + '</select>';
}
function 支线锚点下拉(草) {
  var ns = [];
  try {
    ns = ((STORY.图 && STORY.图.节点) || []).filter(function (n) {
      if (!n) return false;
      if (typeof 是资料节点 === 'function' && 是资料节点(n)) return false;
      if (是支线节点(n)) return false;
      return true;
    });
  } catch (e) {}
  var 选 = (草 && 草.锚点) || [];
  if (!ns.length) return '<div class="st-li dim">这张图还没有主线事件 —— 先在画布上加事件，再回来挂锚点；也可以勾「独立支线」。</div>';
  return '<select id="st-wz-锚点" class="st-swz-anchors" multiple size="' + Math.min(8, Math.max(3, ns.length)) + '">' +
    ns.map(function (n) {
      return '<option value="' + 支线逃(n.id) + '"' + (选.indexOf(String(n.id)) >= 0 ? ' selected' : '') + '>' +
        支线逃(String(n.标题 || n.id)) + '（' + 支线逃(String(n.类型 || '事件')) + '）</option>';
    }).join('') + '</select>';
}
function 支线条件表(段,组) {
  组=组||{};
  const 条件=Array.isArray(组.条件)?组.条件:[];
  const 模式=组.模式==='或'?'或':'且';
  const 文=值=>支线逃(值==null?'':值);
  const 选=(值,期望)=>值===期望?' selected':'';
  const 行=条件.map((条,序)=>{
    条=条||{};
    const 比较=条.比较||'=',逻辑=条.逻辑==='或'?'或':'且';
    return `<div data-条件行="${文(序)}" style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:4px 0">
      <input data-变量 aria-label="变量" placeholder="变量" size="10" value="${文(条.变量)}">
      <select data-比较 aria-label="比较">${['≥','≤','=','≠','>','<'].map(符=>`<option${选(比较,符)}>${符}</option>`).join('')}</select>
      <input data-值 aria-label="值" placeholder="值" size="10" value="${文(条.值)}">
      <label>与下条 <select data-逻辑 aria-label="逐条逻辑"><option${选(逻辑,'且')}>且</option><option${选(逻辑,'或')}>或</option></select></label>
      <button type="button" data-删条件="${文(序)}">删除</button>
    </div>`;
  }).join('');
  return `<fieldset data-支线组="${文(段)}" style="min-width:0">
    <legend>条件组</legend>
    <label>组合 <select data-组合><option${选(模式,'且')}>且</option><option${选(模式,'或')}>或</option></select></label>
    <div data-条件列表 style="display:flex;flex-direction:column;align-items:flex-start;min-width:0">${行}</div>
    <button type="button" data-加条件>添加条件</button>
  </fieldset>`;
}
function 支线规则HTML(c) {
  c = c || {};
  var 条件 = c.条件 || {};
  var 收束 = c.收束 || {};
  var 内容 = c.内容 || {};
  var 分流们 = 内容.分流们 || [];
  var 行 = [];
  行.push('<div id="st-wz-规则">');
  行.push('<div class="st-dlg-sec st-swz-sec"><h5>何时能接</h5>');
  行.push(支线条件表('触发', {条件:条件.条件们 || [], 模式:条件.组合模式 || '且'}));
  行.push('</div>');
  行.push('<div class="st-dlg-sec st-swz-sec"><h5>何时结束</h5>');
  行.push('<label><input type="checkbox" id="st-wz-结束开关"' + (收束.启用 ? ' checked' : '') + '>满足收束条件后结束</label>');
  行.push('<label>结束原因 <input id="st-wz-结束原因" value="' + 支线逃(收束.原因 || '') + '"></label>');
  行.push('<label>结束后文本 <textarea id="st-wz-结束后">' + 支线逃(收束.收束后 || '') + '</textarea></label>');
  行.push(支线条件表('收束', {条件:收束.条件们 || [], 模式:收束.组合模式 || '且'}));
  行.push('</div>');
  行.push('<div class="st-dlg-sec st-swz-sec"><h5>条件变化后演哪段</h5>');
  for (var i = 0; i < 分流们.length; i++) {
    var x = 分流们[i] || {};
    行.push('<div data-支线分流行>');
    行.push('<label>分流名 <input data-分流名 value="' + 支线逃(x.名 || '') + '"></label>');
    行.push('<textarea data-分流正文>' + 支线逃(x.正文 || '') + '</textarea>');
    行.push('<button type="button" data-删分流>删除分流</button>');
    行.push(支线条件表('分流' + i, {条件:x.条件们 || [], 模式:x.组合模式 || '且'}));
    行.push('</div>');
  }
  行.push('<button type="button" data-加分流>添加分流</button>');
  行.push('</div></div>');
  return 行.join('');
}
function 支线向导HTML(草) {
  var c = 支线规整草稿(草);
  var t = 支线模板(c.模板) || 支线模板们()[0];
  var 大类们 = 支线大类们();
  var 子们 = 支线子类们(c.大类);
  var 行 = [];
  行.push('<div class="st-dlg-box st-swz-box">');
  行.push('<h4>新建支线 · ' + 支线逃(c.模板 || '') + ' ' + 支线问('向导先定「解锁锚点」，再定条件与频率。拖模板到主线节点上是快捷方式：靠近 80px 会高亮，松手就用它当锚点。') + '</h4>');
  行.push('<div class="st-swz-steps">');
  /* ① 归类 */
  行.push('<div class="st-dlg-sec st-swz-sec">');
  行.push('<div class="st-dlg-sec-h">① 归类（大类 → 子类）' + 支线问('选完子类会自动带出该模板的默认频率 / 主动性 / 好感阈值 / 正文原则，后面都能改。') + '</div>');
  行.push('<div class="st-dlg-row"><label>大类</label>' +
    支线选HTML('st-wz-大类', 大类们.map(function (g) { return [g, g] }), c.大类) +
    '<label>子类</label>' +
    '<select id="st-wz-子类" class="st-swz-sel">' + 子们.map(function (s) {
      return '<option value="' + 支线逃(s) + '"' + (s === c.子类 ? ' selected' : '') + '>' + 支线逃(s) + '</option>';
    }).join('') + '</select></div>');
  行.push('</div>');
  /* ② 锚点 */
  行.push('<div class="st-dlg-sec st-swz-sec">');
  行.push('<div class="st-dlg-sec-h">② 解锁锚点（必填；不挂主线就勾下面的独立支线）' + 支线问('支线不按时间窗口解锁：必须先在主线经历过这些事件。选多个时要定「任一 / 全部」。') + '</div>');
  行.push(支线锚点下拉(c));
  行.push('<div class="st-dlg-row st-swz-radios">' +
    '<label class="st-dlg-ck"><input type="radio" name="st-wz-语义" value="任一"' + (c.锚点语义 === '任一' ? ' checked' : '') + '> 经历任一即可</label>' +
    '<label class="st-dlg-ck"><input type="radio" name="st-wz-语义" value="全部"' + (c.锚点语义 === '全部' ? ' checked' : '') + '> 必须全部经历过</label>' +
    '<label class="st-dlg-ck"><input type="checkbox" id="st-wz-独立"' + (c.独立 ? ' checked' : '') + '> 独立支线（不挂主线）</label>' +
    '</div>');
  行.push('</div>');
  /* ③ 条件 */
  行.push('<details class="st-swz-sec st-swz-fold"' + (c.条件.好感 > 0 ? ' open' : '') + '>');
  行.push('<summary>③ 触发条件' + 支线问('好感度是独立数值，和关系状态解耦：决裂也可能高好感。关系门只管「允不允许发生」。') + '</summary>');
  行.push('<div class="st-dlg-row"><label>角色</label><input id="st-wz-角色" class="st-swz-in" list="st-wz-人名" value="' + 支线逃(c.角色) + '" placeholder="谁主动（用于 好感度_ / 关系_ 变量）"><datalist id="st-wz-人名">' +
    支线人名表().map(function (n) { return '<option value="' + 支线逃(n) + '"></option>' }).join('') + '</datalist></div>');
  行.push('<div class="st-dlg-row"><label>好感度 ≥</label><input id="st-wz-好感" type="range" min="0" max="100" step="5" value="' + c.条件.好感 + '">' +
    '<input id="st-wz-好感数" type="number" min="0" max="100" step="1" class="st-swz-num" value="' + c.条件.好感 + '"></div>');
  行.push('<div class="st-dlg-row"><label>关系状态</label>' +
    支线选HTML('st-wz-关系', 支线关系档们.map(function (r) { return [r.值, r.值 + '（' + r.说明 + '）'] }), c.条件.关系) + '</div>');
  行.push('<div class="st-dlg-row"><label>在场要求</label><input id="st-wz-在场" class="st-swz-in" value="' + 支线逃(c.条件.在场.join('、')) + '" placeholder="逗号分隔，留空 = 不限"></div>');
  行.push('<div class="st-dlg-row"><label>否决<i class="st-opp-tag ai" title="给 AI 看：什么情况下不许出现（如 战斗中、危机、公共场合）。程序不解析，只带给 AI。">给 AI 看</i></label><input id="st-wz-否决" class="st-swz-in" value="' + 支线逃(c.条件.否决.join('、')) + '" placeholder="出现即不得发生：战斗中、危机、刚被拒绝"></div>');
  行.push('<div class="st-dlg-row"><label class="st-dlg-ck"><input type="checkbox" id="st-wz-无第三方"' + (c.条件.无第三方 ? ' checked' : '') + '> 要求没有第三个人在场</label></div>');
  行.push('<div class="st-dlg-row"><label>额外旗标</label><input id="st-wz-旗标" class="st-swz-in" value="' + 支线逃(c.条件.额外旗标.join('、')) + '" placeholder="条件旗标，逗号分隔，留空 = 无"></div>');
  行.push('</details>');
  /* ④ 次数与主动性（三态固定选择；只有「限定」才填次数和范围） */
  var 模 = 支线次数模式(c.频率);
  行.push('<details class="st-swz-sec st-swz-fold" open>');
  行.push('<summary>④ 次数与主动性' + 支线问('仅一次 = 整局只发生一次（靠幂等旗标）；不限次数 = 可反复发生，不设次数上限；限定次数 = 由作者写清次数和范围（每章 / 整局）。NPC 主动型只影响提示语气。') + '</summary>');
  行.push('<div class="st-dlg-row"><label>次数</label>' +
    支线选HTML('st-wz-次数模式', [['一次', '仅一次（整局一次）'], ['不限', '不限次数'], ['限定', '限定次数']], 模) + '</div>');
  行.push('<div class="st-dlg-row" data-支线限次="1"' + (模 === '限定' ? '' : ' hidden') + '>' +
    '<label>上限</label><input id="st-wz-上限" type="number" min="1" max="99" class="st-swz-num" value="' + (支线次数上限(c.频率) || 1) + '">' +
    支线选HTML('st-wz-范围', [['每章', '每章'], ['整局', '整局']], c.频率.范围) + '</div>');
  行.push('<div class="st-dlg-row"><label>冷却<i class="st-opp-tag prog" title="程序读：同一个机会点多久能用一次、能用几次（每章 / 整局 / 每轮 + 次数）。这是防重复的关键。">程序读</i></label><input id="st-wz-冷却" class="st-swz-in" value="' + 支线逃(c.频率.冷却) + '" placeholder="可选：每章 1 次 / 3 轮，留空 = 按次数设置"></div>');
  行.push('<div class="st-dlg-row"><label class="st-dlg-ck"><input type="checkbox" id="st-wz-主动"' + (支线主动开关(c) ? ' checked' : '') + '> NPC 主动发起（默认关）</label></div>');
  var 支时父 = 支线对象(c.时间);
  行.push(
    '<div class="st-dlg-row"><label for="st-wz-父-最早天">支线开始日</label>' +
    '<input id="st-wz-父-最早天" class="st-swz-num" type="number" min="0" max="999" step="1" value="' +
    支线逃(支线日期显示值(支时父.最早天)) + '" placeholder="留空 = 不限"></div>',
    '<div class="st-dlg-row"><label for="st-wz-父-最晚天">支线截止日</label>' +
    '<input id="st-wz-父-最晚天" class="st-swz-num" type="number" min="0" max="999" step="1" value="' +
    支线逃(支线日期显示值(支时父.最晚天)) + '" placeholder="留空 = 不限"></div>'
  );
  var 主动来信设置 = c.主动联系 || {};
  var 主动来信内容 = 主动来信设置.来信 || {};
  行.push('<details class="st-swz-sec st-swz-fold"><summary>作者主动来信设置</summary>');
  行.push('<div class="st-dlg-row"><span>' + 支线逃(支线收信配乐摘要(c)) + '</span> <button type="button" id="st-wz-invite-bgm">保存支线并编辑收信配乐</button></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-冷却天">冷却天数</label><input type="number" id="st-wz-冷却天" min="0" max="365" step="1" class="st-swz-num" value="' + 支线逃(主动来信设置.冷却天 != null ? 主动来信设置.冷却天 : (c.频率.冷却天 != null ? c.频率.冷却天 : '')) + '"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-时间变量">时间变量</label><input id="st-wz-时间变量" class="st-swz-in" value="' + 支线逃(主动来信设置.时间变量 != null ? 主动来信设置.时间变量 : (c.频率.时间变量 != null ? c.频率.时间变量 : '')) + '"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-未见天">未见天数</label><input type="number" id="st-wz-未见天" min="0" max="365" step="1" class="st-swz-num" value="' + 支线逃(主动来信设置.未见天 != null ? 主动来信设置.未见天 : '') + '"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-最早天">最早寄信日</label><input type="number" id="st-wz-最早天" min="0" max="999" step="1" class="st-swz-num" value="' + 支线逃(支线日期显示值(主动来信设置.最早天)) + '" placeholder="' + 支线逃(支线日期继承提示(支时父, '最早天')) + '"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-最晚天">最晚寄信日</label><input type="number" id="st-wz-最晚天" min="0" max="999" step="1" class="st-swz-num" value="' + 支线逃(支线日期显示值(主动来信设置.最晚天)) + '" placeholder="' + 支线逃(支线日期继承提示(支时父, '最晚天')) + '"></div>');
  行.push('<div class="st-dlg-row"><span class="st-swz-count">父窗口留空为不限；子来信留空即继承。第 0 天有效。</span></div>');
  ['可见阶段','截止'].forEach(function (键,i){
    var 值 = 主动来信设置[键];
    var 文本 = 值 == null ? '' : (typeof 值 === 'string' ? 值 : JSON.stringify(值,null,2));
    行.push('<div class="st-dlg-row"><label for="st-wz-' + 键 + '">' + ['何时寄出','何时结束'][i] + '</label><textarea id="st-wz-' + 键 + '" rows="3" placeholder="简短旗标或条件表达式">' + 支线逃(文本) + '</textarea><span class="st-swz-count">可填简短旗标或条件表达式。</span></div>');
  });
  var 来信场景关联 = {};
  (Array.isArray(c.锚点) ? c.锚点 : []).forEach(function (id) { 来信场景关联[String(id)] = true; });
  if (c.换) 来信场景关联[String(c.换)] = true;
  var 来信场景名们 = [];
  try {
    ((STORY.图 && STORY.图.节点) || []).forEach(function (n) {
      if (!n || !来信场景关联[String(n.id)]) return;
      var 场景名 = 支线去空(n.场景);
      if (场景名 && 来信场景名们.indexOf(场景名) < 0) 来信场景名们.push(场景名);
    });
  } catch (e) {}
  行.push('<div class="st-dlg-row"><label for="st-wz-来信场景">收信时的场景</label><input type="text" id="st-wz-来信场景" class="st-swz-in" list="st-wz-来信场景列表" value="' + 支线逃(主动来信内容.场景 != null ? 主动来信内容.场景 : '') + '" placeholder="留空沿用支线节点的场景"><datalist id="st-wz-来信场景列表">' + 来信场景名们.map(function (名) { return '<option value="' + 支线逃(名) + '"></option>' }).join('') + '</datalist></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-来信标题">来信标题</label><input id="st-wz-来信标题" class="st-swz-in" value="' + 支线逃(主动来信内容.标题 != null ? 主动来信内容.标题 : (主动来信设置.标题 || '')) + '"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-来信正文">来信正文</label><textarea id="st-wz-来信正文" class="st-swz-in">' + 支线逃(主动来信内容.正文 != null ? 主动来信内容.正文 : (主动来信设置.正文 || '')) + '</textarea></div>');
  行.push(支线来信人物HTML(主动来信内容));
  行.push(支线来信台词HTML(主动来信内容));
  行.push('<div class="st-dlg-row"><label for="st-wz-接受选项">接受选项</label><input id="st-wz-接受选项" class="st-swz-in" value="' + 支线逃(主动来信设置.接受选项 || '') + '"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-婉拒选项">婉拒选项</label><input id="st-wz-婉拒选项" class="st-swz-in" value="' + 支线逃(主动来信设置.婉拒选项 || '') + '"></div>');
  行.push('<div class="st-dlg-row"><label class="st-dlg-ck"><input type="checkbox" id="st-wz-婉拒后可再邀"' + (主动来信设置.婉拒后可再邀 ? ' checked' : '') + '> 婉拒后可再邀</label></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-婉拒间隔">婉拒后间隔（故事天）</label><input type="number" id="st-wz-婉拒间隔" min="0" max="365" step="1" class="st-swz-num" value="' + 支线逃(主动来信设置.婉拒间隔 != null ? 主动来信设置.婉拒间隔 : '') + '" placeholder="留空 = 默认用冷却天"></div>');
  var 来信专用字段 = [
    { 键: '角色', 类型: 'text', 提示: '留空 = 继承支线；例如：阿棠' },
    { 键: '好感', 类型: 'number' },
    { 键: '关系', 类型: 'text', 提示: '留空 = 继承支线；例如：普通以上' },
    { 键: '次数上限', 类型: 'number', 步长: '1' },
    { 键: '婉拒上限', 类型: 'number', 步长: '1' },
    { 键: '改期上限', 类型: 'number', 步长: '1' }
  ];
  行.push('<section class="st-dlg-row" style="border:2px solid #b98a45;border-radius:8px;padding:12px;background:#fff8e8"><strong style="font-size:15px">来信门槛与收束</strong><div style="opacity:.75;margin:4px 0 10px">仅本卡显式填写时覆盖；留空则继承支线。婉拒上限、改期上限大于 0 并到数时才置结束变量，需在下方「关联故事变量」中指定结束变量；0 表示不按此次数结束。</div>');
  来信专用字段.forEach(function(字段) {
    var 来信原值 = 主动来信设置[字段.键];
    var 来信显示值 = 来信原值 != null ? String(来信原值) : '';
    var 来信输入属性 = 字段.类型 === 'number' ? ' type="number"' + (字段.步长 ? ' step="' + 字段.步长 + '"' : '') : ' type="text"';
    行.push('<div class="st-dlg-row"><label for="st-wz-来信-' + 支线逃(字段.键) + '">' + 支线逃(字段.键) + '</label><input' + 来信输入属性 + ' id="st-wz-来信-' + 支线逃(字段.键) + '" data-wz-invite-key="' + 支线逃(字段.键) + '" class="st-swz-in" value="' + 支线逃(来信显示值) + '" placeholder="' + 支线逃(字段.提示 || '留空 = 继承支线') + '"></div>');
  });
  var 来信变量字段 = [
    { 键: '上次见面日变量' },
    { 键: '上次见面变量' },
    { 键: '上次主动联系变量' },
    { 键: '次数变量' },
    { 键: '接受变量' },
    { 键: '婉拒变量' },
    { 键: '婉拒次数变量' },
    { 键: '改期变量' },
    { 键: '改期次数变量' },
    { 键: '下次联系变量' },
    { 键: '结束变量' }
  ];
  行.push('<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700">关联故事变量</summary><div style="margin-top:8px">');
  来信变量字段.forEach(function(字段) {
    var 来信原值 = 主动来信设置[字段.键];
    var 来信显示值 = 来信原值 != null ? String(来信原值) : '';
    行.push('<div class="st-dlg-row"><label for="st-wz-来信-' + 支线逃(字段.键) + '">' + 支线逃(字段.键) + '</label><input type="text" id="st-wz-来信-' + 支线逃(字段.键) + '" data-wz-invite-key="' + 支线逃(字段.键) + '" class="st-swz-in" value="' + 支线逃(来信显示值) + '" placeholder="留空 = 继承支线"></div>');
  });
  行.push('</div></details></section>');
  行.push('<div class="st-dlg-row"><label for="st-wz-改期选项">改期选项</label><input id="st-wz-改期选项" class="st-swz-in" value="' + 支线逃(主动来信设置.改期选项 || '') + '" placeholder="可选：留空则不显示第三键；不写具体角色"></div>');
  行.push('<div class="st-dlg-row"><label for="st-wz-改期间隔">改期间隔（故事时间单位）</label><input type="number" id="st-wz-改期间隔" min="0" step="1" class="st-swz-num" value="' + 支线逃(主动来信设置.改期间隔 != null ? 主动来信设置.改期间隔 : '') + '"></div>');
  行.push('<div class="st-dlg-row"><label class="st-dlg-ck"><input type="checkbox" id="st-wz-改期后可再邀"' + (主动来信设置.改期后可再邀 ? ' checked' : '') + '> 改期后可再邀</label></div>');
  行.push('</details>');
  行.push('</details>');
  /* ⑤ 内容 */
  行.push('<details class="st-swz-sec st-swz-fold">');
  行.push('<summary>⑤ 内容（标题 ≤20；正文建议 80~250，上限 300）' + 支线问('模板已填好正文原则。正文只写动机与表现原则，不写死台词与场景，AI 才好按现场发挥。') + '</summary>');
  行.push('<div class="st-dlg-row"><label>标题</label><input id="st-wz-标题" class="st-swz-in" maxlength="20"' + (c.换 ? ' disabled title="换模板不改标题 —— 改名会让别处的关联断掉；要改名去制卡页改词条标题"' : '') + ' value="' + 支线逃(c.内容.标题) + '"><span class="st-swz-count" id="st-wz-标题数">' + 支线字(c.内容.标题) + '/20</span></div>');
  行.push('<div class="st-dlg-row st-swz-rowtop"><label>正文</label><textarea id="st-wz-正文" class="st-swz-ta" rows="6">' + 支线逃(c.内容.正文) + '</textarea></div>');
  行.push('<div class="st-dlg-row"><span class="st-swz-count" id="st-wz-正文数">' + 支线字(c.内容.正文) + ' 字（建议 80~250，上限 300）</span></div>');
  行.push('<div class="st-dlg-row"><label>关键词</label><input id="st-wz-关键词" class="st-swz-in" value="' + 支线逃(c.内容.关键词.join('、')) + '" placeholder="玩家说到这些词才容易进（默认 = 模板名）"></div>');
  行.push(支线规则HTML(c));
  行.push('</details>');
  /* ⑥ 预览 */
  行.push('<div class="st-swz-prev" id="st-wz-预览">' + 支线预览HTML(草) + '</div>');
  行.push('</div>');
  行.push('<div class="st-wz-newbie">🌱 新手不用改上面任何设置 —— 锚点、条件、频率、内容都已经给好默认值，<b>直接点「创建」就行</b>（想细调再展开⑥之前那几项）。</div>');
  行.push('<div class="st-dlg-acts"><button id="st-wz-ok" class="st-go">' + (c.换 ? '保存修改' : '创建（自动建词条 / 变量 / EJS / 锚点线）') + '</button>' +
    '<button id="st-wz-cancel">取消</button></div>');
  行.push('</div>');
  return 行.join('');
}
function 支线预览HTML(草) {
  var 计 = 支线依赖计划(草, null);
  var 行 = [];
  行.push('<div class="st-dlg-preview-h">将要生成</div>');
  if (!计.ok) {
    行.push('<div class="st-swz-warn">还差：' + 计.错.map(function (x) { return 支线逃(x) }).join('；') + '</div>');
  } else {
    行.push('<div class="st-swz-prevrow"><b>事件词条</b><span>' + 支线逃(计.词条.title) + '（event/side）</span></div>');
    行.push('<div class="st-swz-prevrow"><b>锚点关系</b><span>' + (计.锚点们.length ? 计.锚点们.map(function (a) { return 支线逃(a.标题) }).join(计.草.锚点语义 === '全部' ? ' + ' : ' / ') + '（虚线，解锁依赖）' : '独立支线（不挂主线）') + '</span></div>');
    行.push('<div class="st-swz-prevrow"><b>EJS 条件</b><span>' + 支线逃(计.EJS.title) + '</span></div>');
    行.push('<div class="st-swz-prevrow"><b>变量</b><span>' + 支线逃((计.变量们.map(function (v) { return v.title }) || []).join('、') || '（没有新增）') + '</span></div>');
    行.push('<div class="st-swz-prevrow"><b>频率</b><span>' + 支线逃(支线频率文本(计.草.频率)) + ' · ' + (支线主动开关(计.草) ? 'NPC 主动型' : 'NPC 被动型') + '</span></div>');
    行.push('<div class="st-swz-prevrow"><b>EJS</b><code class="st-swz-code">' + 支线逃(计.EJS.body.split(String.fromCharCode(10))[0]) + '</code></div>');
  }
  (计.警 || []).forEach(function (w) { 行.push('<div class="st-swz-warn">提示：' + 支线逃(w) + '</div>') });
  return 行.join('');
}
function 支线读规则(c) {
  const 根 = document.querySelector('#st-wz-规则');
  if (!根) return c;
  /* 旧卡兼容：只补缺失结构；旧卡没有收束配置时保持不启用。 */
  if (!c.条件 || typeof c.条件 !== 'object' || Array.isArray(c.条件)) c.条件 = {好感: 0, 关系: '任意', 在场: [], 无第三方: false, 否决: [], 额外旗标: [], 条件们: [], 组合模式: '且', 逻辑方式: '', 手写ejs: ''};
  if (!c.收束 || typeof c.收束 !== 'object' || Array.isArray(c.收束)) c.收束 = {启用: false, 条件们: [], 组合模式: '且', 逻辑方式: '', 手写ejs: '', 原因: '', 收束后: ''};
  if (!c.内容 || typeof c.内容 !== 'object' || Array.isArray(c.内容)) c.内容 = {标题: '', 正文: '', 关键词: [], 分流们: []};
  if (!Array.isArray(c.内容.分流们)) c.内容.分流们 = [];
  const 读值 = (行, 选择器, 原值) => {
    const 元素 = 行.querySelector(选择器);
    if (!元素) return 原值;
    if (元素.type === 'checkbox') return 元素.checked;
    const 值 = 元素.value;
    if (typeof 原值 === 'number') {
      const 数 = Number(值);
      return String(值).trim() !== '' && Number.isFinite(数) ? 数 : 原值;
    }
    if (typeof 原值 === 'boolean') {
      if (值 === 'true') return true;
      if (值 === 'false') return false;
      return 原值;
    }
    return 值;
  };
  根.querySelectorAll('[data-支线组]').forEach(组元素 => {
    const 键 = 组元素.dataset.支线组;
    const 组 = 键 === '触发' ? c.条件 : 键 === '收束' ? c.收束 : 键.startsWith('分流') ? c.内容.分流们[Number(键.slice(2))] : null;
    if (!组) return;
    const 原条件们 = 组.条件们 || [];
    组.条件们 = [...组元素.querySelectorAll('[data-条件行]')].map((行, i) => {
      const 原 = 原条件们[i] || {};
      return {...原, 变量: 读值(行, '[data-变量]', 原.变量), 值: 读值(行, '[data-值]', 原.值), 比较: 读值(行, '[data-比较]', 原.比较), 逻辑: 读值(行, '[data-逻辑]', 原.逻辑)};
    });
    const 有且 = 组.条件们.some(条 => 条.逻辑 === '且');
    const 有或 = 组.条件们.some(条 => 条.逻辑 === '或');
    组.逻辑方式 = 有且 && 有或 ? '逐条' : '';
    const 组合 = 组元素.querySelector('select[data-组合]');
    if (组合) 组.组合模式 = 组合.value;
  });
  const 开关 = document.querySelector('#st-wz-结束开关');
  const 原因 = document.querySelector('#st-wz-结束原因');
  const 收束后 = document.querySelector('#st-wz-结束后');
  if (开关) c.收束.启用 = 开关.checked;
  if (原因) c.收束.原因 = 原因.value;
  if (收束后) c.收束.收束后 = 收束后.value;
  const 原分流们 = c.内容.分流们 || [];
  c.内容.分流们 = [...根.querySelectorAll('[data-支线分流行]')].map((行, i) => ({...原分流们[i], 名: 读值(行, '[data-分流名]', 原分流们[i] && 原分流们[i].名), 正文: 读值(行, '[data-分流正文]', 原分流们[i] && 原分流们[i].正文)}));
  return c;
}
/* 主动来信的逐句对白：作者只填一行一行的表单，不需要接触标签或 JSON。 */
/* 主动来信的收信出场人物：逐行记录人物名、主次和表情，保存到来信.人物。 */
function 支线来信人物HTML(内容) {
  var 人物 = Array.isArray(内容 && 内容.人物) ? 内容.人物 : [];
  var 行 = ['<section class="st-dlg-row" id="st-wz-来信人物" style="border:1px solid #d8c9ad;border-radius:8px;padding:10px;background:#fffdf8">',
    '<strong>收信时的出场人物</strong><span class="st-swz-count">一行一位；填写人物名，选择主次并可填表情。保存到来信.人物。</span>',
    '<div style="display:grid;gap:6px;margin-top:8px">'];
  人物.forEach(function (原, i) {
    var 名 = 支线人物名(原);
    var 对象 = (原 && typeof 原 === 'object' && !Array.isArray(原)) ? 原 : null;
    var 主次 = 对象 && 对象.主次 === '次' ? '次' : '主';
    var 表情 = 对象 && 对象.表情 != null ? 对象.表情 : '';
    行.push('<div data-来信人物行="' + i + '" style="display:grid;grid-template-columns:minmax(120px,1fr) 76px minmax(90px,.7fr) auto;gap:5px;align-items:center">' +
      '<input class="st-swz-in" data-人物名 value="' + 支线逃(名) + '" placeholder="人物名" list="st-wz-人名" aria-label="第' + (i + 1) + '位人物名">' +
      '<select class="st-swz-in" data-人物主次 aria-label="第' + (i + 1) + '位人物主次"><option value="次"' + (主次 === '次' ? ' selected' : '') + '>次</option><option value="主"' + (主次 === '主' ? ' selected' : '') + '>主</option></select>' +
      '<input class="st-swz-in" data-人物表情 value="' + 支线逃(表情) + '" placeholder="表情" aria-label="第' + (i + 1) + '位人物表情">' +
      '<button type="button" class="rbtn tiny ghost" data-删来信人物="' + i + '">删除</button></div>');
  });
  if (!人物.length) 行.push('<span class="st-swz-count">尚未添加出场人物；未填写时沿用节点。</span>');
  行.push('</div><div class="st-acts" style="margin-top:8px"><button type="button" class="rbtn tiny" data-加来信人物>＋ 新增出场人物</button></div></section>');
  return 行.join('');
}
function 支线来信台词HTML(内容) {
  var 台词们 = Array.isArray(内容 && 内容.台词们) ? 内容.台词们 : [];
  var 行 = ['<section class="st-dlg-row" id="st-wz-逐句对白" style="border:1px solid #d8c9ad;border-radius:8px;padding:10px;background:#fffdf8">',
    '<strong>逐句对白</strong><span class="st-swz-count">一行一条；选择说话或旁白，再填角色、表情和文本。保存到来信.台词们。</span>',
    '<div style="display:grid;gap:6px;margin-top:8px">'];
  台词们.forEach(function (原, i) {
    var 对象 = (原 && typeof 原 === 'object' && !Array.isArray(原)) ? 原 : null;
    var 文本 = 对象 ? (支线有值(对象.文) ? 对象.文 : (支线有值(对象.台词) ? 对象.台词 : (支线有值(对象.正文) ? 对象.正文 : ''))) : 原;
    var 角色 = 对象 ? (支线去空(对象.角色) || 支线去空(对象.who)) : '';
    var 表情 = 对象 ? (支线去空(对象.表情) || 支线去空(对象.mood)) : '';
    var 类型 = 对象 && ['narrate','narration','旁白'].includes(对象.种) ? '旁白' : '说话';
    行.push('<div data-wz-台词行="' + i + '" style="display:grid;grid-template-columns:76px minmax(80px,.7fr) minmax(70px,.55fr) minmax(160px,2fr) auto;gap:5px;align-items:center">' +
      '<select class="st-swz-in" data-wz-台词类 aria-label="第' + (i + 1) + '条类型"><option value="说话"' + (类型 === '说话' ? ' selected' : '') + '>说话</option><option value="旁白"' + (类型 === '旁白' ? ' selected' : '') + '>旁白</option></select>' +
      '<input class="st-swz-in" data-wz-台词角色 value="' + 支线逃(角色) + '" placeholder="角色" list="st-wz-人名" aria-label="第' + (i + 1) + '条角色">' +
      '<input class="st-swz-in" data-wz-台词表情 value="' + 支线逃(表情) + '" placeholder="表情" aria-label="第' + (i + 1) + '条表情">' +
      '<input class="st-swz-in" data-wz-台词文本 value="' + 支线逃(文本 == null ? '' : 文本) + '" placeholder="文本" aria-label="第' + (i + 1) + '条文本">' +
      '<button type="button" class="rbtn tiny ghost" data-删台词="' + i + '">删除</button></div>');
  });
  if (!台词们.length) 行.push('<span class="st-swz-count">尚未添加逐句内容；上面的来信正文仍可单独使用。</span>');
  行.push('</div><div class="st-acts" style="margin-top:8px"><button type="button" class="rbtn tiny" data-加台词>＋ 新增对白或旁白</button></div></section>');
  return 行.join('');
}
function 支线读来信人物(联, 建) {
  var 盒 = document.getElementById('st-wz-来信人物');
  if (!盒) return;
  var 原来信 = 支线对象(联 && 联.来信);
  var 原们 = Array.isArray(原来信.人物) ? 原来信.人物 : null;
  var 行们 = Array.prototype.slice.call(盒.querySelectorAll('[data-来信人物行]'));
  if (!原们 && !行们.length) return;
  var 人物 = 行们.map(function (行, i) {
    var 原 = 原们 && 原们[i];
    var 是对象 = !!(原 && typeof 原 === 'object' && !Array.isArray(原));
    var 值 = function (名) { var el = 行.querySelector('[data-人物' + 名 + ']'); return el ? String(el.value == null ? '' : el.value) : ''; };
    var 串 = function (x) { return String(x == null ? '' : x); };
    var 原名 = 支线人物名(原);
    var 原主次 = 是对象 && 原.主次 === '次' ? '次' : '主';
    var 原表情 = 是对象 && 原.表情 != null ? 原.表情 : '';
    if (值('名') === 串(原名) && 值('主次') === 原主次 && 值('表情') === 串(原表情)) return 原;
    var 出 = 是对象 ? 支线克隆(原) : {};
    出[是对象 ? 支线人物键(原) : '角色'] = 值('名');
    出.主次 = 值('主次') === '主' ? '主' : '次';
    出.表情 = 值('表情');
    return 出;
  });
  联 = 建();
  var 来 = 支线对象(联.来信);
  if (人物.length) 来.人物 = 人物;
  else delete 来.人物;
  联.来信 = 来;
}
function 支线读来信台词(联, 建) {
  var 盒 = document.getElementById('st-wz-逐句对白');
  if (!盒) return;
  var 原来信 = 支线对象(联 && 联.来信);
  var 原们 = Array.isArray(原来信.台词们) ? 原来信.台词们 : null;
  var 行们 = Array.prototype.slice.call(盒.querySelectorAll('[data-wz-台词行]'));
  if (!原们 && !行们.length) return;
  var 台词们 = 行们.map(function (行, i) {
    var 原 = 原们 && 原们[i];
    var 是对象 = !!(原 && typeof 原 === 'object' && !Array.isArray(原));
    var 出 = 是对象 ? 支线克隆(原) : {};
    var 值 = function (名) { var el = 行.querySelector('[data-wz-台词' + 名 + ']'); return el ? String(el.value == null ? '' : el.value) : ''; };
    var 旁白 = 值('类') === '旁白';
    var 原类型 = 是对象 && ['narrate','narration','旁白'].includes(原.种) ? '旁白' : '说话';
    var 原文本 = 是对象 ? (支线有值(原.文) ? 原.文 : (支线有值(原.台词) ? 原.台词 : (支线有值(原.正文) ? 原.正文 : ''))) : 原;
    var 原角色 = 是对象 ? (支线去空(原.角色) || 支线去空(原.who)) : '';
    var 原表情 = 是对象 ? (支线去空(原.表情) || 支线去空(原.mood)) : '';
    var 串 = function (x) { return String(x == null ? '' : x); };
    if (值('类') === 原类型 && 值('角色') === 串(原角色) && 值('表情') === 串(原表情) && 值('文本') === 串(原文本)) return 原;
    var 出 = 是对象 ? 支线克隆(原) : {};
    var 文本键 = 是对象 && 支线有键(出, '台词') ? '台词' : (是对象 && 支线有键(出, '正文') ? '正文' : (旁白 ? '正文' : '文'));
    var 角色键 = 是对象 && 支线有键(出, '角色') ? '角色' : 'who';
    var 表情键 = 是对象 && 支线有键(出, '表情') ? '表情' : 'mood';
    ['文', '台词', '正文'].forEach(function (键) { if (键 !== 文本键) delete 出[键]; });
    出[文本键] = 值('文本');
    出.种 = 旁白 ? 'narrate' : 'say';
    if (旁白) { delete 出.who; delete 出.角色; }
    else {
      出[角色键] = 值('角色');
      var 另一角色键 = 角色键 === '角色' ? 'who' : '角色';
      if (支线有键(出, 另一角色键)) 出[另一角色键] = 值('角色');
    }
    出[表情键] = 值('表情');
    var 另一表情键 = 表情键 === '表情' ? 'mood' : '表情';
    if (支线有键(出, 另一表情键)) 出[另一表情键] = 值('表情');
    return 出;
  });
  联 = 建();
  var 来 = 支线对象(联.来信);
  if (台词们.length) 来.台词们 = 台词们;
  else delete 来.台词们;
  联.来信 = 来;
}
/* 读取 Kimi 的主动来信控件；控件不存在时保持 c 原样（旧 UI 不接也能用）。
   控件 ID 固定：st-wz-冷却天 / st-wz-时间变量 / st-wz-未见天 /
   st-wz-来信标题 / st-wz-来信正文 / st-wz-接受选项 / st-wz-婉拒选项 /
   st-wz-婉拒后可再邀 / st-wz-婉拒间隔 / st-wz-改期选项 / st-wz-改期间隔 / st-wz-改期后可再邀。
   改期三键只在作者显式填写/勾选时写入；改期选项为空不创建第三键。 */
function 支线读主动来信(c) {
  if (!c) return c;
  if (typeof document === 'undefined') return c;
  var 有控件 = false;
  ['st-wz-冷却天', 'st-wz-时间变量', 'st-wz-未见天', 'st-wz-最早天', 'st-wz-最晚天', 'st-wz-可见阶段', 'st-wz-截止', 'st-wz-来信标题', 'st-wz-来信正文', 'st-wz-接受选项', 'st-wz-婉拒选项', 'st-wz-婉拒后可再邀', 'st-wz-婉拒间隔', 'st-wz-改期选项', 'st-wz-改期间隔', 'st-wz-改期后可再邀'].forEach(function (id) {
    if (document.getElementById(id)) 有控件 = true;
  });
  if (!有控件) return c;
  var 读 = function (id) {
    var el = document.getElementById(id);
    if (!el) return null;
    if (el.type === 'checkbox') return !!el.checked;
    return String(el.value == null ? '' : el.value);
  };
  c.频率 = 支线对象(c.频率);
  var 新 = (c.主动联系 !== undefined) ? c.主动联系 : 支线旧主动联系(c);
  var 联 = (新 === null || 新 === undefined) ? null : 支线主动联系规整(新, 支线主动联系环境(c));
  var 建 = function () { if (!联) 联 = {}; return 联; };
  var 来信字段 = function (键, 值, 有值) {
    if (!联) return;
    var 来 = 支线对象(联.来信);
    if (有值) 来[键] = 值; else delete 来[键];
    if (Object.keys(来).length) 联.来信 = 来; else delete 联.来信;
  };
  var 冷 = 读('st-wz-冷却天');
  if (冷 !== null) {
    var 冷天 = 支线夹整(冷, 0, 365, 0);
    c.频率.冷却天 = 冷天;
    if (联 && 联.冷却天 !== undefined) 联.冷却天 = 冷天;
  }
  var 时 = 读('st-wz-时间变量');
  if (时 !== null) {
    var 时名 = 支线去空(时) || 'story_day';
    c.频率.时间变量 = 时名;
    if (联 && 联.时间变量 !== undefined) 联.时间变量 = 时名;
  }
  var 未 = 读('st-wz-未见天');
  if (未 !== null) {
    if (支线去空(未) !== '') 建().未见天 = 支线夹整(未, 0, 365, 0);
    else if (联 && 联.未见天 !== undefined) 联.未见天 = 0;
  }
  ['最早天', '最晚天'].forEach(function (键) {
    var 值 = 读('st-wz-' + 键);
    if (值 === null) return;
    if (支线去空(值) === '') {
      /* 清空子层 = 恢复继承：只删本层显式键；联不存在时不动，也不新建空联。 */
      if (联 && 支线有键(联, 键)) delete 联[键];
    } else {
      /* 只有作者手填非空值才建子层；0 是有效天，不能用 || 吞掉。 */
      建()[键] = 支线夹整(值, 0, 999, 0);
    }
  });
  var 题 = 读('st-wz-来信标题');
  if (题 !== null) {
    if (支线去空(题) !== '') { 建(); 来信字段('标题', 题, true); }
    else 来信字段('标题', '', false);
  }
  支线读来信人物(联, 建);
  支线读来信台词(联, 建);
  var 景 = 读('st-wz-来信场景');
  if (景 !== null) {
    if (支线去空(景) !== '') { 建(); 来信字段('场景', 景, true); }
    else 来信字段('场景', '', false);
  }
  var 正 = 读('st-wz-来信正文');
  if (正 !== null) {
    if (支线去空(正) !== '') { 建(); 来信字段('正文', 正, true); }
    else 来信字段('正文', '', false);
  }
  var 接 = 读('st-wz-接受选项');
  if (接 !== null) {
    if (支线去空(接) !== '') 建().接受选项 = 支线去空(接);
    else if (联) delete 联.接受选项;
  }
  var 拒 = 读('st-wz-婉拒选项');
  if (拒 !== null) {
    if (支线去空(拒) !== '') 建().婉拒选项 = 支线去空(拒);
    else if (联) delete 联.婉拒选项;
  }
  var 再 = 读('st-wz-婉拒后可再邀');
  if (再 !== null) {
    if (再 === true) 建().婉拒后可再邀 = true;
    else if (联) 联.婉拒后可再邀 = false;
  }
  var 改 = 读('st-wz-改期选项');
  if (改 !== null) {
    if (支线去空(改) !== '') 建().改期选项 = 支线去空(改);
    else if (联) delete 联.改期选项;
  }
  ['可见阶段', '截止'].forEach(function (键) {
    var 输 = document.getElementById('st-wz-' + 键);
    if (!输) return;
    输.setCustomValidity('');
    var 文 = String(输.value == null ? '' : 输.value);
    var 有原 = !!(联 && Object.prototype.hasOwnProperty.call(联, 键));
    var 原 = 有原 ? 联[键] : undefined;
    var 原序列 = null;
    if (有原) {
      if (typeof 原 === 'string') 原序列 = 原;
      else {
        try { 原序列 = JSON.stringify(原); } catch (e) { 原序列 = String(原); }
      }
    }
    if (支线去空(文) === '') {
      if (联) delete 联[键];
      return;
    }
    if (有原 && 文 === 原序列) return;
    var 剪 = 支线去空(文);
    var 值 = 文;
    if (剪.charAt(0) === '{' || 剪.charAt(0) === '[') {
      try {
        值 = JSON.parse(文);
      } catch (e) {
        输.setCustomValidity(键 + '的 JSON 格式无效');
        return;
      }
      if (有原 && 原序列 !== null) {
        try { if (JSON.stringify(值) === 原序列) return; } catch (e) {}
      }
    } else if (键 === '截止' && 有原 && typeof 原 === 'number') {
      值 = Number(剪);
      if (!isFinite(值)) {
        输.setCustomValidity('截止必须是有效数字');
        return;
      }
    }
    建()[键] = 值;
  });
  var 来信根 = document.getElementById('st-sidewiz');
  if (来信根) Array.prototype.slice.call(来信根.querySelectorAll('input[data-wz-invite-key]')).forEach(function (输) {
    var 键 = 输.getAttribute('data-wz-invite-key');
    if (!键) return;
    var 文本键 = 键 === '角色' || 键 === '关系' || /变量$/.test(键);
    var 好感键 = 键 === '好感';
    var 次数键 = 键 === '次数上限';
    var 上限键 = 键 === '婉拒上限' || 键 === '改期上限';
    if (!文本键 && !好感键 && !次数键 && !上限键) return;
    输.setCustomValidity('');
    var 文 = String(输.value == null ? '' : 输.value);
    var 剪 = 支线去空(文);
    if (剪 === '') {
      if (联) delete 联[键];
      return;
    }
    if (文本键) {
      建()[键] = 剪;
      return;
    }
    if (输.type === 'number') {
      if (次数键) { 输.min = '1'; 输.max = '99'; 输.step = '1'; }
      else if (上限键) { 输.min = '0'; 输.max = '99'; 输.step = '1'; }
      else if (好感键) 输.step = 'any';
    }
    var 值 = Number(剪);
    if (!isFinite(值)) {
      输.setCustomValidity(键 + '必须是有效数字');
      return;
    }
    if ((次数键 || 上限键) && (!Number.isInteger(值) || 值 < (次数键 ? 1 : 0) || 值 > 99)) {
      输.setCustomValidity(键 + (次数键 ? '必须是 1 到 99 的整数' : '必须是 0 到 99 的整数（0 表示不按此次数结束）'));
      return;
    }
    建()[键] = 值;
  });
  var 拒隔 = 读('st-wz-婉拒间隔');
  if (拒隔 !== null) {
    if (支线去空(拒隔) !== '') 建().婉拒间隔 = 支线夹整(拒隔, 0, 365, 0);
    else if (联) delete 联.婉拒间隔;
  }
  var 隔 = 读('st-wz-改期间隔');
  if (隔 !== null) {
    if (支线去空(隔) !== '') 建().改期间隔 = 支线夹整(隔, 0, 365, 0);
    else if (联) delete 联.改期间隔;
  }
  var 改再 = 读('st-wz-改期后可再邀');
  if (改再 !== null) {
    if (改再 === true) 建().改期后可再邀 = true;
    else if (联) 联.改期后可再邀 = false;
  }
  if (联 && Object.keys(联).length) c.主动联系 = 支线主动联系规整(联, 支线主动联系环境(c));
  /* 只有已存在的联层被作者清空才保留显式空对象；null 联不写空联。 */
  else if (联) c.主动联系 = {};
  return c;
}
function 支线读向导() {
  var g = function (id) { var el = document.getElementById(id); return el ? String(el.value == null ? '' : el.value) : null };
  var c = 支线草 ? JSON.parse(JSON.stringify(支线草)) : 支线默认草稿(支线模板们()[0].名, []);
  var 类 = g('st-wz-大类'); if (类) c.大类 = 类;
  var 子 = g('st-wz-子类'); if (子) c.子类 = 子;
  var t = 支线模板(子 || c.子类);
  if (t) { c.模板 = t.名; c.大类 = t.大类; }
  var 角色 = g('st-wz-角色'); if (角色 !== null) c.角色 = 角色.trim();
  /* 锚点多选 */
  var 选 = document.getElementById('st-wz-锚点');
  if (选) {
    var 中 = [];
    try {
      Array.prototype.slice.call(选.options || []).forEach(function (o) { if (o.selected) 中.push(String(o.value)) });
    } catch (e) {}
    c.锚点 = 中;
  }
  var 独 = document.getElementById('st-wz-独立');
  if (独) c.独立 = !!独.checked;
  var 语 = document.querySelector('input[name="st-wz-语义"]:checked');
  if (语) c.锚点语义 = (语.value === '全部') ? '全部' : '任一';
  var 好 = g('st-wz-好感数'); if (好 !== null) c.条件.好感 = Math.max(0, Math.min(100, Number(好) || 0));
  var 关 = g('st-wz-关系'); if (关) c.条件.关系 = 关;
  var 在 = g('st-wz-在场'); if (在 !== null) c.条件.在场 = 支线拆词(在);
  var 否 = g('st-wz-否决'); if (否 !== null) c.条件.否决 = 支线拆词(否);
  var 无 = document.getElementById('st-wz-无第三方'); if (无) c.条件.无第三方 = !!无.checked;
  var 旗 = g('st-wz-旗标'); if (旗 !== null) c.条件.额外旗标 = 支线拆词(旗);
  var 模 = g('st-wz-次数模式');
  if (!模) 模 = 支线次数模式(c.频率);
  c.频率.次数模式 = (模 === '一次' || 模 === '不限' || 模 === '限定') ? 模 : '一次';
  c.频率.可重复 = c.频率.次数模式 !== '一次';
  if (c.频率.次数模式 === '限定') {
    var 上 = g('st-wz-上限'); if (上 !== null) c.频率.上限 = Math.max(1, Math.min(99, Number(上) || 1));
    var 范 = g('st-wz-范围'); if (范) c.频率.范围 = (范 === '整局') ? '整局' : '每章';
  } else {
    c.频率.上限 = null;
  }
  var 冷 = g('st-wz-冷却'); if (冷 !== null) c.频率.冷却 = 冷.trim();
  var 冷天 = g('st-wz-冷却天'); if (冷天 !== null) c.频率.冷却天 = Math.max(0, Math.min(365, Math.floor(Number(冷天) || 0)));
  var 时变 = g('st-wz-时间变量'); if (时变 !== null) c.频率.时间变量 = 时变.trim() || 'story_day';
  var 主 = document.getElementById('st-wz-主动'); if (主) { c.频率.主动 = !!主.checked; if (c.主动联系 && typeof c.主动联系 === 'object' && Object.prototype.hasOwnProperty.call(c.主动联系, '启用')) c.主动联系.启用 = !!主.checked; }
  var 题 = g('st-wz-标题'); if (题 !== null) c.内容.标题 = 题;
  var 正 = g('st-wz-正文'); if (正 !== null) c.内容.正文 = 正;
  var 词 = g('st-wz-关键词'); if (词 !== null) c.内容.关键词 = 支线拆词(词);
  /* 父日期走作者既有的 支线时间草稿/基线/编辑 合约：每个变动的键只记本次数值或 '',
     A→B→A 删除本键改动；未改键与未知键原样保留。0 是有效天。 */
  var 父时草 = 支线时间草稿(c);
  var 父基线 = 父时草.基线 || {};
  var 父编辑 = 父时草.编辑 || {};
  var 父当前 = 父时草.值 || {};
  var 读了父日期 = false;
  [['st-wz-父-最早天', '最早天'], ['st-wz-父-最晚天', '最晚天']].forEach(function (项) {
    var 输 = document.getElementById(项[0]);
    if (!输) return;
    var 键 = 项[1];
    var 新值 = 支线时间值(String(输.value == null ? '' : 输.value));
    if (新值 === undefined) return;
    if (新值 === '') {
      if (支线有键(父基线, 键)) 父编辑[键] = '';
      else delete 父编辑[键];
      delete 父当前[键];
    } else {
      var 原值 = 支线有键(父基线, 键) ? 支线时间值(父基线[键]) : undefined;
      if (原值 !== undefined && 原值 === 新值) delete 父编辑[键];
      else 父编辑[键] = 新值;
      父当前[键] = 新值;
    }
    读了父日期 = true;
  });
  if (读了父日期) {
    c.时间 = 父当前;
    c._时间编辑基线 = 支线克隆(父基线) || {};
    c._时间编辑 = 父编辑;
  }
  支线读主动来信(c);
  return 支线读规则(c);
}
function 支线向导刷新() {
  var 草 = 支线读向导();
  支线草 = 草;
  支线更新子日期提示(草);
  var 格 = document.getElementById('st-wz-预览');
  if (格) 格.innerHTML = 支线预览HTML(草);
  var 题 = document.getElementById('st-wz-标题数');
  if (题) 题.textContent = 支线字(草.内容.标题) + '/20';
  var 正 = document.getElementById('st-wz-正文数');
  if (正) 正.textContent = 支线字(草.内容.正文) + ' 字（建议 80~250，上限 300）';
  var 好 = document.getElementById('st-wz-好感');
  var 数 = document.getElementById('st-wz-好感数');
  if (好 && 数 && String(好.value) !== String(数.value)) 好.value = 数.value;
  var 模 = document.getElementById('st-wz-次数模式');
  var 限 = document.querySelector('[data-支线限次]');
  if (模 && 限) 限.hidden = String(模.value || '') !== '限定';
}
/* 换模板时把该模板的默认值套到草稿和输入框上（锚点 / 角色 / 在场这些保留作者填的） */
function 支线套用模板(名) {
  var t = 支线模板(名);
  if (!t) return null;
  var c = 支线草 || {};
  c.模板 = t.名; c.大类 = t.大类; c.子类 = t.名;
  c.条件 = c.条件 || {};
  c.条件.好感 = Number(t.好感) || 0;
  c.条件.关系 = t.关系 || '任意';
  c.条件.否决 = (t.否决 || []).slice();
  c.频率 = {
    次数模式: 支线次数模式(t.频率),
    可重复: 支线次数模式(t.频率) !== '一次',
    上限: 支线次数上限(t.频率),
    范围: (t.频率 && t.频率.范围 === '整局') ? '整局' : '每章',
    冷却: '', 冷却天: 0, 时间变量: 'story_day', 主动: !!t.主动
  };
  var 旧分流 = (c.内容 && Array.isArray(c.内容.分流们)) ? c.内容.分流们.slice() : [];
  c.内容 = { 标题: t.名, 正文: t.正文 || '', 关键词: [t.名], 分流们: 旧分流 };
  c.机会类别 = (t.机会 || []).slice();
  c.亲密 = !!t.亲密;
  支线草 = c;
  var 填 = function (id, v) {
    var el = document.getElementById(id);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  };
  填('st-wz-子类', c.子类);
  填('st-wz-好感', c.条件.好感); 填('st-wz-好感数', c.条件.好感);
  填('st-wz-关系', c.条件.关系); 填('st-wz-否决', c.条件.否决.join('、'));
  填('st-wz-次数模式', c.频率.次数模式); 填('st-wz-上限', 支线次数上限(c.频率) || 1); 填('st-wz-范围', c.频率.范围);
  填('st-wz-主动', 支线主动开关(c)); 填('st-wz-标题', c.内容.标题); 填('st-wz-正文', c.内容.正文); 填('st-wz-关键词', c.内容.关键词.join('、'));
  支线向导刷新();
  return c;
}
/* 大类变了：子类列表换成这一组的，默认选第一个子类 */
function 支线换子类(大类) {
  var 子们 = 支线子类们(大类);
  if (!子们.length) return null;
  var 子 = document.getElementById('st-wz-子类');
  if (子) 子.innerHTML = 子们.map(function (s) { return '<option value="' + 支线逃(s) + '">' + 支线逃(s) + '</option>' }).join('');
  if (支线草) 支线草.大类 = 大类;
  return 支线套用模板(子们[0]);
}

function 打开支线向导(模板名, 锚点id, 预设) {
  var 预 = 预设 || {};
  var 草 = 预.草 ? JSON.parse(JSON.stringify(预.草)) : 支线默认草稿(模板名, 锚点id ? [锚点id] : [], 预.角色);
  if (预.换) 草.换 = String(预.换);
  /* 记住向导首次显示的角色；保存失败重开时沿用原基线，不把中途值当成原值。 */
  if (草.换 && !支线有键(草, '_角色编辑基线')) 草.角色 = 草._角色编辑基线 = 支线草角色(草);
  支线草 = 草;
  var 老 = document.getElementById('st-sidewiz');
  if (老 && 老.parentNode) 老.parentNode.removeChild(老);
  var 盒 = document.createElement('div');
  盒.id = 'st-sidewiz';
  盒.addEventListener('click', function (ev) {
    var 钮 = ev.target && ev.target.closest ? ev.target.closest('[data-加条件],[data-删条件],[data-加分流],[data-删分流]') : null;
    if (!钮 || !盒.contains(钮)) return;
    var c = 支线读向导();
    var 组 = 钮.closest('[data-支线组]');
    var 段 = 组 ? 组.getAttribute('data-支线组') : '';
    if (段 === '触发' || 段 === '收束') {
      var 节 = 段 === '触发' ? c.条件 : c.收束;
      if (钮.hasAttribute('data-加条件')) 节.条件们.push({变量:'',比较:'=',值:'',逻辑:'且'});
      else 节.条件们.splice(Number(钮.getAttribute('data-删条件')), 1);
    } else if (钮.hasAttribute('data-加分流')) {
      c.内容.分流们.push({名:'',正文:'',条件们:[],组合模式:'且'});
    } else if (段.indexOf('分流') === 0) {
      var i = Number(段.slice(2));
      if (钮.hasAttribute('data-加条件')) c.内容.分流们[i].条件们.push({变量:'',比较:'=',值:'',逻辑:'且'});
      else c.内容.分流们[i].条件们.splice(Number(钮.getAttribute('data-删条件')), 1);
    } else if (钮.hasAttribute('data-删分流')) {
      var 行 = 钮.closest('[data-支线分流行]');
      if (行 && 行.parentNode) c.内容.分流们.splice(Array.prototype.indexOf.call(行.parentNode.children, 行), 1);
    }
    支线草 = c;
    var 旧 = document.getElementById('st-wz-规则');
    if (旧) 旧.outerHTML = 支线规则HTML(c);
    支线向导刷新();
  });
  盒.addEventListener('click', function (e) {
    var 目标 = e.target;
    var 人物钮 = 目标 && typeof 目标.closest === 'function' ? 目标.closest('[data-加来信人物],[data-删来信人物]') : null;
    if (人物钮 && 盒.contains(人物钮)) {
      var 人物草 = 支线读向导();
      var 人物联 = 支线主动联系草稿(人物草) || {};
      var 人物来信 = 支线对象(人物联.来信);
      var 人物们 = Array.isArray(人物来信.人物) ? 人物来信.人物.slice() : [];
      if (人物钮.hasAttribute('data-加来信人物')) 人物们.push({角色:'',主次:'次',表情:''});
      else {
        var 人物索引 = Number(人物钮.getAttribute('data-删来信人物'));
        if (!Number.isInteger(人物索引) || 人物索引 < 0 || 人物索引 >= 人物们.length) return;
        人物们.splice(人物索引, 1);
      }
      if (人物们.length) 人物来信.人物 = 人物们;
      else delete 人物来信.人物;
      人物联.来信 = 人物来信;
      人物草.主动联系 = 人物联;
      支线草 = 人物草;
      var 人物区 = 盒.querySelector('#st-wz-来信人物');
      if (人物区) 人物区.outerHTML = 支线来信人物HTML(人物来信);
      支线向导刷新();
      return;
    }
    var 钮 = 目标 && typeof 目标.closest === 'function' ? 目标.closest('[data-加台词],[data-删台词]') : null;
    if (!钮 || !盒.contains(钮)) return;
    var c = 支线读向导();
    var 联 = 支线主动联系草稿(c) || {};
    var 来 = 支线对象(联.来信);
    var 词 = Array.isArray(来.台词们) ? 来.台词们.slice() : [];
    if (钮.hasAttribute('data-加台词')) 词.push({种:'say',角色:'',表情:'',文:''});
    else { var i = Number(钮.getAttribute('data-删台词')); if (!Number.isInteger(i) || i<0 || i>=词.length) return; 词.splice(i,1); }
    if (词.length) 来.台词们 = 词; else delete 来.台词们;
    联.来信 = 来; c.主动联系 = 联; 支线草 = c;
    var 区 = 盒.querySelector('#st-wz-逐句对白');
    if (区) 区.outerHTML = 支线来信台词HTML(来);
    支线向导刷新();
  });
  盒.className = 'st-dlg';
  盒.innerHTML = 支线向导HTML(草);
  document.body.appendChild(盒);
  var 后 = document.getElementById('st-wz-cancel');
  if (后) 后.addEventListener('click', function () { 支线关掉('st-sidewiz'); 支线草 = null });
  var 好 = document.getElementById('st-wz-ok');
  var 配乐钮 = document.getElementById('st-wz-invite-bgm'), 从配乐提交 = false;
  if (配乐钮) 配乐钮.addEventListener('click', function () {
    从配乐提交 = true;
    try { 好.click(); } finally { 从配乐提交 = false; }
  });
  if (好) 好.addEventListener('click', function () {
    var 去配乐 = 从配乐提交, 原工程 = STORE.project, 原库 = STORE.vault, 原图 = STORY.图;
    var c = 支线读向导();
    支线草 = c;
    var 坏 = null;
    ['可见阶段', '截止'].forEach(function (键) {
      if (坏) return;
      var 输 = document.getElementById('st-wz-' + 键);
      if (输 && 输.validity && !输.validity.valid) 坏 = 输;
    });
    if (!坏) {
      var 查 = document.querySelectorAll('#st-sidewiz input[data-wz-invite-key]');
      for (var 查i = 0; 查i < 查.length; 查i++) {
        if (查[查i].validity && !查[查i].validity.valid) { 坏 = 查[查i]; break; }
      }
    }
    if (坏) { try { 坏.reportValidity(); } catch (e) {} return; }
    var 校 = 支线校验(c, null);
    if (校.错.length) { 支线向导刷新(); try { 说一句(校.错[0]) } catch (e) {} return }
    支线关掉('st-sidewiz');
    支线落库(c, function (果) {
      if (去配乐 && 果 && 果.ok && STORE.project===原工程 && STORE.vault===原库 && STORY.图===原图 && STORY.选中===果.节点 && window.GAL导图 && window.GAL导图.点字段) { 支线关掉('st-sideresult'); window.GAL导图.点字段('节点弹窗','look:收信配乐'); return; }
      if (!果 || !果.ok) {
        var 话 = (果 && 果.错 && 果.错.join('；')) || '没建成';
        try { 说一句(话) } catch (e) {}
        /* 重复创建：只提示，不再弹一遍向导（作者多半是想换锚点，让他自己改） */
        if (果 && 果.重复) return;
        if (果 && 果.过期) return;
        var 草c = JSON.parse(JSON.stringify(c));
        if (STORE.project===原工程 && STORE.vault===原库 && STORY.图===原图 && 果 && 果.节点) {
          草c.换 = 果.节点;
          var 重开旧 = (STORY.图.节点 || []).filter(function (n) { return n && String(n.id) === String(果.节点) })[0] || null;
           if (重开旧) {
             /* 既有节点重试只选回原节点，不清理同名/同规则节点，避免误伤作者关联。 */
             if (!c.换) {
               var 重复们 = (STORY.图.节点 || []).filter(function (n) {
                 return n && n !== 重开旧 && String(n.id) !== String(果.节点) && n.支线 && 支线同值(n.支线, 重开旧.支线) && String(n.标题 || '') === String(重开旧.标题 || '');
               });
               if (重复们.length) {
                 var 删ids = 重复们.map(function (n) { return String(n.id) });
                 STORY.图.节点 = STORY.图.节点.filter(function (n) { return 删ids.indexOf(String(n && n.id)) < 0 });
                 STORY.图.连线 = (STORY.图.连线 || []).filter(function (l) { return !l || (删ids.indexOf(String(l.从)) < 0 && 删ids.indexOf(String(l.到)) < 0) });
               }
             }
             STORY.选中 = 重开旧.id;
           }

        }
        打开支线向导(草c.模板 || 模板名, null, { 草: 草c });
      }
    }, 去配乐);
  });
  /* 大类 / 子类级联 */
  var 大 = document.getElementById('st-wz-大类');
  if (大) 大.addEventListener('change', function () { 支线换子类(String(大.value || '')) });
  var 子 = document.getElementById('st-wz-子类');
  if (子) 子.addEventListener('change', function () { 支线套用模板(String(子.value || '')) });
  /* 可见阶段 / 截止 / 作者来信字段：改一下就更新预览与字数 */
  ['st-wz-可见阶段', 'st-wz-截止'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', 支线向导刷新);
    el.addEventListener('change', 支线向导刷新);
  });
  Array.prototype.slice.call(盒.querySelectorAll('input[data-wz-invite-key]')).forEach(function (el) {
    el.addEventListener('input', 支线向导刷新);
    el.addEventListener('change', 支线向导刷新);
  });
  /* 条件 / 频率 / 内容：改一下就更新预览与字数 */
  ['st-wz-角色', 'st-wz-好感', 'st-wz-好感数', 'st-wz-关系', 'st-wz-在场', 'st-wz-否决', 'st-wz-无第三方', 'st-wz-旗标',
    'st-wz-次数模式', 'st-wz-上限', 'st-wz-范围', 'st-wz-冷却', 'st-wz-主动', 'st-wz-父-最早天', 'st-wz-父-最晚天', 'st-wz-冷却天', 'st-wz-时间变量', 'st-wz-未见天', 'st-wz-最早天', 'st-wz-最晚天', 'st-wz-来信场景', 'st-wz-来信标题', 'st-wz-来信正文', 'st-wz-接受选项', 'st-wz-婉拒选项', 'st-wz-婉拒后可再邀', 'st-wz-婉拒间隔', 'st-wz-改期选项', 'st-wz-改期间隔', 'st-wz-改期后可再邀', 'st-wz-标题', 'st-wz-正文', 'st-wz-关键词', 'st-wz-锚点', 'st-wz-独立'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', 支线向导刷新);
    el.addEventListener('change', 支线向导刷新);
  });
  Array.prototype.slice.call(document.querySelectorAll('input[name="st-wz-语义"]')).forEach(function (el) {
    el.addEventListener('change', 支线向导刷新);
  });
  var 好滑 = document.getElementById('st-wz-好感');
  if (好滑) 好滑.addEventListener('input', function () {
    var 数 = document.getElementById('st-wz-好感数');
    if (数) 数.value = 好滑.value;
    支线向导刷新();
  });
}

/* ============================================================
   八、拖模板到主线节点（80px 内高亮吸附）
   ============================================================ */
function 点距矩形(点, r) {
  if (!点 || !r) return 1e9;
  var 左 = Number(r.left), 右 = (r.right != null ? Number(r.right) : 左 + Number(r.width || 0));
  var 上 = Number(r.top), 下 = (r.bottom != null ? Number(r.bottom) : 上 + Number(r.height || 0));
  var dx = 0, dy = 0;
  if (点.x < 左) dx = 左 - 点.x; else if (点.x > 右) dx = 点.x - 右;
  if (点.y < 上) dy = 上 - 点.y; else if (点.y > 下) dy = 点.y - 下;
  return Math.sqrt(dx * dx + dy * dy);
}
function 主线候选节点(图) {
  var g = 图 || (typeof STORY !== 'undefined' ? STORY.图 : null);
  return ((g && g.节点) || []).filter(function (n) {
    if (!n || !n.id) return false;
    try {
      if (typeof 是资料节点 === 'function' && 是资料节点(n)) return false;
    } catch (e) {}
    if (是支线节点(n)) return false;
    return true;
  });
}
function 最近节点(点, 候选, 阈值) {
  var 限 = Number(阈值) || 80, 最 = null;
  (候选 || []).forEach(function (c) {
    if (!c) return;
    var 距 = Number(c.距);
    if (!isFinite(距) || 距 > 限) return;
    if (!最 || 距 < 最.距) 最 = c;
  });
  return 最;
}
function 支线拖拽找节点(ev) {
  var svg = document.getElementById('st-svg');
  if (!svg || !ev) return null;
  var 点 = { x: Number(ev.clientX) || 0, y: Number(ev.clientY) || 0 };
  var 候 = [];
  主线候选节点().forEach(function (n) {
    var g = null;
    try { g = svg.querySelector('[data-node="' + n.id + '"]') } catch (e) {}
    if (!g || !g.getBoundingClientRect) return;
    var r = g.getBoundingClientRect();
    候.push({ id: String(n.id), 标题: String(n.标题 || n.id), 距: 点距矩形(点, r) });
  });
  return 最近节点(点, 候, 80);
}
function 清支线吸附() {
  var svg = document.getElementById('st-svg');
  if (!svg) return;
  try {
    Array.prototype.slice.call(svg.querySelectorAll('.st-side-drop')).forEach(function (el) {
      if (el.classList && el.classList.remove) el.classList.remove('st-side-drop');
    });
  } catch (e) {}
  var 影 = document.getElementById('st-sideghost');
  if (影 && 影.parentNode) 影.parentNode.removeChild(影);
}
function 支线吸附高亮(节点id) {
  var svg = document.getElementById('st-svg');
  if (!svg) return;
  try {
    Array.prototype.slice.call(svg.querySelectorAll('[data-node]')).forEach(function (el) { el.classList.remove('st-side-drop') });
    if (节点id) {
      var g = svg.querySelector('[data-node="' + 节点id + '"]');
      if (g && g.classList) g.classList.add('st-side-drop');
    }
  } catch (e) {}
}
function 支线拖影(ev, 文) {
  var 影 = document.getElementById('st-sideghost');
  if (!影) {
    影 = document.createElement('div');
    影.id = 'st-sideghost';
    影.className = 'st-sideghost';
    try { document.body.appendChild(影) } catch (e) {}
  }
  影.textContent = 文 || '';
  影.style.left = Math.round(Number(ev.clientX) || 0) + 'px';
  影.style.top = Math.round((Number(ev.clientY) || 0) + 14) + 'px';
}
function 支线卡按下(ev) {
  var b = ev && ev.target && ev.target.closest ? ev.target.closest('[data-支线模板]') : null;
  var o = ev && ev.target && ev.target.closest ? ev.target.closest('[data-机会模板]') : null;
  if (!b && !o) return;
  if (o) {
    STORY.支线拖 = { 类: '机会', 名: String(o.getAttribute('data-机会模板')), x0: ev.clientX, y0: ev.clientY, 动过: false, 落点: null };
    return;
  }
  STORY.支线拖 = { 类: '支线', 名: String(b.getAttribute('data-支线模板')), x0: ev.clientX, y0: ev.clientY, 动过: false, 落点: null };
}
function 支线拖动中(ev) {
  var d = STORY.支线拖;
  if (!d) return;
  var dx = Number(ev.clientX) - Number(d.x0), dy = Number(ev.clientY) - Number(d.y0);
  if (!d.动过 && Math.abs(dx) + Math.abs(dy) <= 5) return;
  d.动过 = true;
  var 落 = 支线拖拽找节点(ev);
  d.落点 = 落 ? 落.id : null;
  支线吸附高亮(d.落点);
  支线拖影(ev, (d.类 === '机会' ? '机会点：' : '') + d.名 + (落 ? ('　→ 松手挂到「' + 落.标题 + '」') : '　→ 松手开向导（没靠近主线节点）'));
}
function 支线松手(ev) {
  var d = STORY.支线拖;
  if (!d) return;
  STORY.支线拖 = null;
  清支线吸附();
  if (!d.动过) return;
  STORY.刚拖过 = { 名: d.名, 类: d.类, 时: Date.now() };
  if (d.类 === '机会') {
    if (!d.落点) { try { 说一句('把机会点模板拖到主线节点上（80px 内会高亮）') } catch (e) {} return }
    var n = null;
    try { n = (STORY.图.节点 || []).filter(function (x) { return x && String(x.id) === String(d.落点) })[0] } catch (e0) {}
    if (!n) return;
    机会点加(n, d.名, 支线默认角色());
    STORY.选中 = n.id;
    STORY.提示 = '给「' + (n.标题 || n.id) + '」加了机会点：' + d.名;
    try { 存导图() } catch (e1) {}
    try { renderStorymap() } catch (e2) {}
    return;
  }
  打开支线向导(d.名, d.落点, { 角色: 支线默认角色() });
}

/* ============================================================
   九、右栏：支线详情 + 机会点编辑区
   ============================================================ */
function 支线详情面板(n) {
  var a = 支线数据(n);
  if (!a) return '';
  var 行 = [];
  行.push('<div class="st-card st-sideinfo">');
  行.push('<div class="st-card-h">支线 · 模板来源' + 支线问('这条支线的模板、解锁锚点、频率与主动性。改模板：点「换模板」会重新套用并更新词条正文。') + '</div>');
  行.push('<div class="st-li"><b>' + 支线逃(a.模板 || '（没记模板）') + '</b> · ' + 支线逃(a.大类 || '') + ' / ' + 支线逃(a.子类 || '') + '</div>');
  行.push('<div class="st-li">' + 支线逃(支线节点标签(n)) + '</div>');
  行.push('<div class="st-li">变量：' + 支线逃([(a.变量 && a.变量.好感), (a.变量 && a.变量.关系), (a.变量 && a.变量.旗), (a.变量 && a.变量.次数), (a.变量 && a.变量.收束)].filter(function (x) { return !!x }).join('、') || '（没有）') + '</div>');
  行.push('<div class="st-acts">' +
    '<button class="rbtn tiny" data-支线换模板="' + 支线逃(n.id) + '">编辑支线规则与模板…</button>' +
    '<button class="rbtn tiny ghost" data-支线去条目="' + 支线逃(n.id) + '">去改词条</button>' +
    '</div>');
  行.push('</div>');
  return 行.join('');
}
function 机会点面板(n) {
  if (!n) return '';
  var 们 = 机会点们(n);
  var 行 = [];
  行.push('<div class="st-card st-oppcard" data-opp-node="' + 支线逃(n.id) + '">');
  行.push('<div class="st-card-h">机会点' + 支线问('【机会点是什么】它是「时机许可」：只有某个机会点可用时，对应类别的支线才会被放进 AI 的候选；没有可用机会点，那条支线这一轮就不会发生。' +
      String.fromCharCode(10, 10) + '【怎么用】① 先给它起名（同一节点别重名）；② 勾类别（哪类支线能用：日常/亲密/战斗/剧情/收集/意外）；③ 开启条件写一句人话（如 好感度_洛芬 ≥ 40）；④ 在场写谁能参与；⑤ 窗口定「这个时机多久内有效」；⑥ 冷却定「多久能用一次、能用几次」；⑦ 否决写什么情况不许出现；⑧ 权重定优先级。' +
      String.fromCharCode(10, 10) + '【玩家会看到什么】玩家看不到机会点本身 —— 它是后台的「许可」。效果是：到时候了（比如深夜独处），对应支线才可能出现；不到时候（比如战斗中），AI 不会硬塞。冷却与上限保证同一段剧情不会反复刷同一条支线。' +
      String.fromCharCode(10, 10) + '【三个常见误会】' +
      String.fromCharCode(10) + '① 它**不提高也不降低所在事件的发生门槛** —— 事件还是按连线/门槛走；它只管「这个时机能不能出支线」。' +
      String.fromCharCode(10) + '② 它**不是为别的导图准备**的：它服务于本卡的机会点/支线体系（编译后只影响支线事件词条与给 AI 的提示，不进 graph.json，不改玩法数值）。' +
      String.fromCharCode(10) + '③ **权重不是概率百分比**，是 0~100 的优先级：同一时刻有多个机会点可用时，权重高的先被 AI 考虑（40 比 8 更容易被选中）。' +
      String.fromCharCode(10, 10) + '【标记含义】🟦 程序读 = 按格式填，写错不生效；🟪 给 AI 看 = 自然语言随便写；🟩 两边都用 = 既要格式，AI 也会读到。') + '</div>');
  行.push('<div class="st-opp-whereami">它<b>不改变这个事件本身</b>会不会发生 —— 它管的是：<b>以这个节点为时机</b>，哪一类支线现在允许出现。</div>');
  /* 用户 2026-10-19：每个框都要标清楚「程序读 / 给 AI 看」——作者才知道怎么写 */
  行.push('<div class="st-opplegend">' +
    '<i class="st-opp-tag prog">程序读</i>按格式填，写错这条就不生效　·　' +
    '<i class="st-opp-tag ai">给 AI 看</i>自然语言随便写，AI 自己理解　·　' +
    '<i class="st-opp-tag both">两边都用</i>既要按格式，AI 也会读到</div>');
  行.push('<div class="st-oppacts">' + 机会点模板们().map(function (t) {
    return '<button class="rbtn tiny ghost" data-opp-add="' + 支线逃(t.名) + '" title="' + 支线逃(机会点模板说明(t)) + '">＋ ' + 支线逃(t.名) + '</button>';
  }).join('') + '</div>');
  if (!们.length) {
    行.push('<div class="st-li dim">还没有机会点。上面四个模板随便点一个，或从左栏「机会点模板」拖到这个节点上。</div>');
    行.push('</div>');
    return 行.join('');
  }
  var 节点选项 = function (值) {
    var 选 = [];
    try { ((STORY.图 && STORY.图.节点) || []).forEach(function (m) { if (m && m.id && !是支线节点(m)) 选.push([String(m.id), String(m.标题 || m.id)]) }) } catch (e) {}
    return 选.map(function (o) { return '<option value="' + 支线逃(o[0]) + '"' + (o[0] === String(值) ? ' selected' : '') + '>' + 支线逃(o[1]) + '</option>' }).join('');
  };
  们.forEach(function (o, i) {
    行.push('<details class="st-opp" data-opp-id="' + 支线逃(o.id) + '"' + (i === 0 ? ' open' : '') + '>');
    行.push('<summary class="st-opphead"><b>' + 支线逃(o.名) + '</b><span>' + 支线逃(机会点类别文本(o.类别)) + ' · ' + 支线逃(机会点冷却文本(o.冷却)) + ' · 权重 ' + o.权重 + '</span></summary>');
    行.push('<div class="st-oppbody">');
    行.push('<div class="st-dlg-row"><label>名<i class="st-opp-tag both" title="两边都用：程序拿它做标识（同名会互相干扰），AI 也把它当这次机会的名字读。随便起个短名，别重名。">两边都用</i></label><input class="st-edit" data-oppf="名" data-opp-id="' + 支线逃(o.id) + '" value="' + 支线逃(o.名) + '"></div>');
    行.push('<div class="st-dlg-row st-oppcat"><label>类别<i class="st-opp-tag both" title="两边都用：程序按类别决定「哪类支线能进候选」，AI 也据此挑场合。勾错类别，支线就永远等不到时机。">两边都用</i></label>' + 机会点类别全集.map(function (c) {
      return '<label class="st-dlg-ck"><input type="checkbox" data-oppc="' + 支线逃(c) + '" data-opp-id="' + 支线逃(o.id) + '"' + (o.类别.indexOf(c) >= 0 ? ' checked' : '') + '> ' + 支线逃(c) + '</label>';
    }).join('') + '</div>');
    行.push('<div class="st-dlg-row st-swz-rowtop"><label>开启条件<i class="st-opp-tag ai" title="给 AI 看：写成一句人话条件（如 好感度_洛芬 ≥ 40），AI 自己判断够不够格；程序只把它原样带给 AI。">给 AI 看</i></label><textarea class="st-edit st-opp-ta" rows="2" data-oppf="开启条件" data-opp-id="' + 支线逃(o.id) + '" placeholder="每行一条，例如：好感度_阿棠 >= 40">' + 支线逃(o.开启条件.join(String.fromCharCode(10))) + '</textarea></div>');
    行.push('<div class="st-dlg-row"><label>在场<i class="st-opp-tag both" title="两边都用：程序按名单过滤「谁能参与」，AI 也知道这场戏谁在场。逗号分隔；留空 = 不限。">两边都用</i></label><input class="st-edit" data-oppf="在场" data-opp-id="' + 支线逃(o.id) + '" value="' + 支线逃(o.在场.join('、')) + '" placeholder="逗号分隔，留空 = 不限"></div>');
    行.push('<div class="st-dlg-row"><label>窗口<i class="st-opp-tag prog" title="程序读：这个时机在多久之内有效（本节点 / 接下来 N 个节点 / 直到某个节点）。选错窗口，机会点会过期或者一直挂着。">程序读</i></label><select class="st-edit" data-oppf="窗口类型" data-opp-id="' + 支线逃(o.id) + '">' +
      [['本节点', '本节点'], ['接下来', '接下来 N 个节点'], ['直到', '直到某个节点']].map(function (x) {
        return '<option value="' + x[0] + '"' + (o.窗口.类型 === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
      }).join('') + '</select>' +
      '<input type="number" class="st-edit st-opp-num" min="1" max="9" data-oppf="窗口N" data-opp-id="' + 支线逃(o.id) + '" value="' + o.窗口.N + '">' +
      (o.窗口.类型 === '直到' ? '<select class="st-edit" data-oppf="窗口到" data-opp-id="' + 支线逃(o.id) + '"><option value="">选结束节点…</option>' + 节点选项(o.窗口.到) + '</select>' : '') +
      '</div>');
    行.push('<div class="st-dlg-row"><label>冷却<i class="st-opp-tag prog" title="程序读：同一个机会点多久能用一次、能用几次（每章 / 整局 / 每轮 + 次数）。这是防重复的关键。">程序读</i></label><select class="st-edit" data-oppf="冷却范围" data-opp-id="' + 支线逃(o.id) + '">' +
      [['每章', '每章'], ['整局', '整局'], ['每轮', '每轮']].map(function (x) {
        return '<option value="' + x[0] + '"' + (o.冷却.范围 === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
      }).join('') + '</select>' +
      '<input type="number" class="st-edit st-opp-num" min="1" max="9" data-oppf="冷却次" data-opp-id="' + 支线逃(o.id) + '" value="' + o.冷却.次 + '">' +
      '<span class="st-swz-count">' + 支线逃(机会点冷却文本(o.冷却)) + '</span></div>');
    行.push('<div class="st-dlg-row"><label>否决<i class="st-opp-tag ai" title="给 AI 看：什么情况下不许出现（如 战斗中、危机、公共场合）。程序不解析，只带给 AI。">给 AI 看</i></label><input class="st-edit" data-oppf="否决" data-opp-id="' + 支线逃(o.id) + '" value="' + 支线逃(o.否决.join('、')) + '" placeholder="战斗中、危机、刚被拒绝"></div>');
    行.push('<div class="st-dlg-row"><label>权重<i class="st-opp-tag prog" title="程序读：多个机会点同时可用时的优先级（0~100，越大越先被考虑）。">程序读</i></label><input type="number" class="st-edit st-opp-num" min="0" max="100" data-oppf="权重" data-opp-id="' + 支线逃(o.id) + '" value="' + o.权重 + '"></div>');
    行.push('<div class="st-acts"><button class="rbtn tiny ghost" data-opp-del="' + 支线逃(o.id) + '">删掉这个机会点</button></div>');
    行.push('</div></details>');
  });
  行.push('</div>');
  return 行.join('');
}
function 支线右栏面板(n) {
  if (!n) return '';
  try { if (typeof 是资料节点 === 'function' && 是资料节点(n)) return ''; } catch (e0) {}
  return 支线详情面板(n) + 机会点面板(n);
}

/* ============================================================
   十、体检项（纯函数 · 设计 §十二.5 / §十八 / §二十）
   ============================================================ */
function 支线体检项(图, 条目们, 变量表) {
  var 出 = [];
  var ns = (图 && 图.节点) || [];
  var id表 = {};
  ns.forEach(function (n) { if (n && n.id) id表[String(n.id)] = n });
  var 表里 = {};
  ((变量表 && 变量表.variables) || []).forEach(function (v) { if (v && v.title) 表里[String(v.title)] = 1 });
  var 题们 = (条目们 || []).map(function (e) { return String((e && e.title) || '') });
  var 是g = !!(图 && 图.模式 === 'galgame');
  var 推 = function (级别, 来源, 节点, 话, 修) {
    出.push({ 级别: 级别, 来源: 来源, 能自动修: !!修, 修: 修 || '', 节点: 节点 || '', 节点2: '', 线: '', 话: 话 });
  };
  /* 支线节点 */
  ns.forEach(function (n) {
    var a = 支线数据(n);
    if (!a) return;
    var 题 = String(n.标题 || n.id);
    var 锚 = Array.isArray(a.锚点) ? a.锚点.map(String) : [];
    if (!a.独立 && !锚.length) 推('红', '支线', n.id, '支线「' + 题 + '」没有解锁锚点 —— 它永远不会出现在候选里。选一个主线事件当锚点，或标成独立支线。');
    锚.forEach(function (id) {
      if (!id表[id]) 推('红', '支线', n.id, '支线「' + 题 + '」的锚点节点不存在（' + id + '）—— 那个主线事件被删了，重新选锚点。');
    });
    /* 支线节点没有出边 = 玩家进入后回不去主线；可重复支线的计数/状态也回不到「空闲」。 */
    var 出边数 = 0;
    ((图 && 图.连线) || []).forEach(function (l) { if (l && String(l.从) === String(n.id)) 出边数++; });
    if (!出边数) 推('黄', '支线', n.id, '支线「' + 题 + '」没有出口 —— 玩家进入后回不到主线，可重复支线也无法再开。给这个节点画一条回主线/回锚点的边（多时段可分开写条件）。');
    if (!a.模板) 推('黄', '支线', n.id, '支线「' + 题 + '」没记模板来源 —— 右栏「换模板」重新套一个。');
    var 频 = a.频率 || {};
    if (频.可重复 && !(Number(频.上限) >= 1)) 推('红', '支线', n.id, '支线「' + 题 + '」可重复但没写次数上限 —— 会无限触发。');
    if (a.亲密 && (a.条件 && (a.条件.关系 === '任意' || a.条件.关系 === '决裂'))) {
      推('红', '支线', n.id, '「' + 题 + '」是亲密类模板，关系门却是「' + (a.条件.关系 || '任意') + '」—— 决裂（哪怕高好感）不能直接走亲密，改成「好感以上 / 亲密」或改用重逢、克制类模板。');
    }
    var 变 = a.变量 || {};
    if (!是g) {
      if (变.旗 && !表里[变.旗]) 推('黄', '支线', n.id, '支线「' + 题 + '」的幂等旗标 ' + 变.旗 + ' 还没登记到变量表。');
      if (频.可重复 && 变.次数 && !表里[变.次数]) 推('黄', '支线', n.id, '支线「' + 题 + '」可重复，但计数变量 ' + 变.次数 + ' 还没登记。');
      if (变.好感 && !表里[变.好感]) 推('黄', '支线', n.id, '支线「' + 题 + '」用的 ' + 变.好感 + ' 还没登记到变量表。');
      if (变.关系 && !表里[变.关系]) 推('黄', '支线', n.id, '支线「' + 题 + '」用的 ' + 变.关系 + ' 还没登记到变量表。');
    }
    /* 新字段：任意变量条件组 / 收束组 / 内容分流。旧卡没有这些字段就一条都不报。 */
    支线条件变量们(a.条件 && a.条件.条件们).forEach(function (v) {
      if (!表里[v]) 推('黄', '支线', n.id, '支线「' + 题 + '」的额外条件引用了变量 ' + v + '，它还没登记到变量表。');
    });
    if (a.收束 && a.收束.启用) {
      if (支线收束有({ 收束: a.收束 }) && !变.收束) 推('黄', '支线', n.id, '支线「' + 题 + '」启用了收束，但没有收束旗标 —— 重新生成一次支线，或补 ' + 支线结束旗名({ 角色: (n.人物 || [])[0] || '', 内容: a.内容 || {} }) + '。');
      else if (变.收束 && !表里[变.收束]) 推('黄', '支线', n.id, '支线「' + 题 + '」的收束旗标 ' + 变.收束 + ' 还没登记到变量表。');
      支线条件变量们(a.收束.条件们).forEach(function (v) {
        if (!表里[v]) 推('黄', '支线', n.id, '支线「' + 题 + '」的收束条件引用了变量 ' + v + '，它还没登记到变量表。');
      });
      if (!支线条件们有(a.收束.条件们) && !支线去空(a.收束.手写ejs) && 频.次数模式 !== '一次' && !(Number(频.上限) >= 1)) {
        推('黄', '支线', n.id, '支线「' + 题 + '」启用了收束，但没写收束条件，也不是一次性/限定次数 —— 它会一直可接，永远不会永久结束。');
      }
    }
    (a.内容 && Array.isArray(a.内容.分流们) ? a.内容.分流们 : []).forEach(function (b) {
      支线条件变量们(b.条件们).forEach(function (v) {
        if (!表里[v]) 推('黄', '支线', n.id, '支线「' + 题 + '」的内容分流「' + String(b.名 || '') + '」引用了变量 ' + v + '，它还没登记到变量表。');
      });
    });
  });
  /* 机会点 */
  ns.forEach(function (n) {
    if (!n || !Array.isArray(n.机会点) || !n.机会点.length) return;
    var 见id = {};
    n.机会点.forEach(function (raw, i) {
      var o = 机会点规整(raw);
      var 题 = '「' + String(n.标题 || n.id) + '」的机会点「' + o.名 + '」';
      if (!o.id) 推('黄', '机会点', n.id, 题 + ' 没有 id —— 右栏删掉重加一个模板即可补齐。');
      else if (见id[o.id]) 推('红', '机会点', n.id, 题 + ' 的 id 重复（' + o.id + '）—— 两个机会点会互相覆盖。');
      见id[o.id] = 1;
      var 到 = 机会点窗口节点(o);
      到.forEach(function (id) {
        if (!id表[id]) 推('红', '机会点', n.id, 题 + ' 的窗口结束节点不存在（' + id + '）—— 窗口永远关不上，重选结束节点。');
      });
      if (!o.类别.length) 推('黄', '机会点', n.id, 题 + ' 没选类别 —— 没有类别的机会点不会放任何支线进来。');
      if (o.类别.indexOf('亲密') >= 0 && !(o.冷却 && o.冷却.次 >= 1)) 推('黄', '机会点', n.id, 题 + ' 是亲密类机会点，必须写冷却/次数（否则会被反复插入）。');
      var 缺变 = [];
      o.开启条件.forEach(function (条) {
        机会点条件变量(条).forEach(function (v) { if (v && !表里[v] && 缺变.indexOf(v) < 0) 缺变.push(v) });
      });
      缺变.forEach(function (v) { 推('黄', '机会点', n.id, 题 + ' 的开启条件引用了变量 ' + v + '，它还没登记到变量表。') });
    });
  });
  return 出;
}

/* ============================================================
   十一、事件绑定（document 层委托；和别的页一样只挂一次）
   ============================================================ */
try {
  document.addEventListener('mousedown', function (ev) {
    if (!ev || !ev.target || !ev.target.closest) return;
    支线卡按下(ev);
  });
} catch (e) {}
try {
  document.addEventListener('mousemove', function (ev) {
    if (!STORY || !STORY.支线拖) return;
    支线拖动中(ev);
  });
  document.addEventListener('mouseup', function (ev) {
    if (!STORY || !STORY.支线拖) return;
    支线松手(ev);
  });
} catch (e) {}
try {
  document.addEventListener('click', function (ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    /* 左栏 Tab */
    var tab = t.closest('[data-支线库]');
    if (tab) {
      支线切Tab(String(tab.getAttribute('data-支线库') || ''));
      return;
    }
    /* 模板卡：点一下开向导（刚拖过就不开） */
    var 模 = t.closest('[data-支线模板]');
    if (模) {
      var 名 = String(模.getAttribute('data-支线模板'));
      var 刚 = STORY.刚拖过;
      if (刚 && 刚.类 === '支线' && 刚.名 === 名 && (Date.now() - Number(刚.时 || 0) < 600)) return;
      打开支线向导(名, null, { 角色: 支线默认角色() });
      return;
    }
    var 机 = t.closest('[data-机会模板]');
    if (机) {
      var 机名 = String(机.getAttribute('data-机会模板'));
      var 刚2 = STORY.刚拖过;
      if (刚2 && 刚2.类 === '机会' && 刚2.名 === 机名 && (Date.now() - Number(刚2.时 || 0) < 600)) return;
      var n0 = 支线当前();
      if (!n0) { try { 说一句('先在画布上选一个主线节点，再点机会点模板') } catch (e) {} return }
      机会点加(n0, 机名, 支线默认角色());
      STORY.提示 = '给「' + (n0.标题 || n0.id) + '」加了机会点：' + 机名;
      try { 存导图() } catch (e2) {}
      try { renderStorymap() } catch (e3) {}
      return;
    }
    /* 机会点圆点：选中那个节点并展开 */
    var 点 = t.closest('[data-opp]');
    if (点) {
      var nid = String(点.getAttribute('data-opp'));
      STORY.选中 = nid;
      try { renderStorymap() } catch (e4) {}
      return;
    }
    /* 加机会点 / 删 */
    var 加 = t.closest('[data-opp-add]');
    if (加) {
      var nn = 支线当前();
      if (!nn) return;
      机会点加(nn, String(加.getAttribute('data-opp-add')), 支线默认角色());
      STORY.提示 = '已加机会点';
      try { 存导图() } catch (e5) {}
      try { renderStorymap() } catch (e6) {}
      return;
    }
    var 删 = t.closest('[data-opp-del]');
    if (删) {
      var n2 = 支线当前();
      if (!n2) return;
      if (机会点删(n2, String(删.getAttribute('data-opp-del')))) {
        STORY.提示 = '删掉了一个机会点';
        try { 存导图() } catch (e7) {}
        try { renderStorymap() } catch (e8) {}
      }
      return;
    }
    /* 支线详情：换模板 / 去改词条 */
    var 换 = t.closest('[data-支线换模板]');
    if (换) {
      var 换id = String(换.getAttribute('data-支线换模板'));
      var 换n = ((STORY.图 && STORY.图.节点) || []).filter(function (x) { return x && String(x.id) === 换id })[0];
      var a0 = 支线数据(换n);
      if (!a0) return;
      var 草 = 支线默认草稿(a0.模板 || 支线模板们()[0].名, a0.锚点 || [], 支线规则联系人(换n));
      草.换 = 换id;
      草.独立 = !!a0.独立;
      草.锚点语义 = a0.锚点语义 === '全部' ? '全部' : '任一';
       if (a0.内容) 草.内容 = JSON.parse(JSON.stringify(a0.内容));
       if (a0.条件) 草.条件 = JSON.parse(JSON.stringify(a0.条件));
       if (a0.频率) 草.频率 = JSON.parse(JSON.stringify(a0.频率));
       /* 旧支线没有 收束 字段：换模板时保持旧行为（不启用状态/收束），
          新支线才走 支线默认草稿 的 启用:true。 */
       草.收束 = a0.收束 ? JSON.parse(JSON.stringify(a0.收束)) : { 启用: false, 条件们: [], 组合模式: '且', 逻辑方式: '', 手写ejs: '', 原因: '', 收束后: '' };
       打开支线向导(草.模板, null, { 草: 草 });
      return;
    }
    var 去 = t.closest('[data-支线去条目]');
    if (去) {
      var 去id = String(去.getAttribute('data-支线去条目'));
      var 去n = ((STORY.图 && STORY.图.节点) || []).filter(function (x) { return x && String(x.id) === 去id })[0];
      if (!去n) return;
      var 题 = String((去n.关联词条 || [])[0] || '');
      var 条 = 支线条目们().filter(function (e) { return e && String(e.title || '') === 题 })[0];
      var 走 = function () {
        if (条) { try { STATE.selected = 条.short } catch (e) {} }
        try { location.hash = 条 ? ('#author/simple/' + 条.short) : '#author' } catch (e9) {}
        if (typeof render === 'function') render();
      };
      if (typeof 切页 === 'function') 切页('author', 走); else 走();
      return;
    }
    /* 结果面板里的跳转 */
    var 跳 = t.closest('[data-支线跳]');
    if (跳) {
      var 到 = String(跳.getAttribute('data-支线跳'));
      支线关掉('st-sideresult');
      if (到 === 'vars' && typeof 切页 === 'function') { 切页('vars'); return }
      if (到 === 'code' && typeof 切页 === 'function') { 切页('code'); return }
      if (到 === 'health') {
        try { if (typeof 体检开合并滚 === 'function') 体检开合并滚(); } catch (e10) {}
        return;
      }
      if (到 === 'author' && typeof 切页 === 'function') { 切页('author'); return }
      return;
    }
  });
} catch (e) {}
try {
  document.addEventListener('change', function (ev) {
    var t = ev && ev.target;
    if (!t || !t.getAttribute) return;
    var id = t.getAttribute('data-opp-id');
    if (!id) return;
    var n = 支线当前();
    if (!n) return;
    if (t.getAttribute('data-oppc')) {
      var c = String(t.getAttribute('data-oppc'));
      var o = (n.机会点 || []).filter(function (x) { return x && String(x.id) === id })[0];
      if (!o) return;
      var 列 = Array.isArray(o.类别) ? o.类别.slice() : [];
      var i = 列.indexOf(c);
      if (i >= 0) 列.splice(i, 1); else 列.push(c);
      o.类别 = 列;
    } else {
      var f = t.getAttribute('data-oppf');
      if (!f) return;
      var 值 = String(t.value == null ? '' : t.value);
      if (f === '类别' || f === '开启条件' || f === '在场' || f === '否决') {
        机会点改(n, id, f, 支线拆词(值));
      } else 机会点改(n, id, f, 值);
    }
    STORY.提示 = '机会点已改（自动保存）';
    try { 存导图() } catch (e) {}
  });
} catch (e) {}

/* 折叠状态记住（只改 STORY，不写盘） */
try {
  document.addEventListener('toggle', function (ev) {
    var t = ev && ev.target;
    if (!t || !t.classList || !t.classList.contains) return;
    if (t.classList.contains('st-sidebook')) {
      /* 用户 2026-10-19：点一下支线模板，面板自己折叠了 ——
         原因是渲染/替换节点时浏览器也会发 toggle，监听器把它当成用户操作记了下来。
         现在两道闸：① 渲染时的 toggle 不算（400ms 内 + 状态与渲染值一致）；
         ② 只有「当前 open 与渲染时记的 data-支线展开 不一致」才算用户真的点了标题。 */
      var 记的 = t.getAttribute('data-支线展开');
      var 现 = t.open ? '1' : '0';
      if (记的 === 现) return;
      if (Date.now() - (Number(STORY.支线渲染时) || 0) < 400) return;
      STORY.支线收起 = !t.open;
      t.setAttribute('data-支线展开', 现);
    }
  }, true);
} catch (e) {}
