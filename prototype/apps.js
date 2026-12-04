/* ============================================================
   apps.js · 应用页
   ------------------------------------------------------------
   **它是什么。** ElecKoi 的富消息 iframe 能拿到作者的 71 个接口
   （实测过：20ms 就拿到，见桌面那份《重前端测试-怎么用》）。
   所以「重前端」可以**直接写在卡里** —— 不用绕道脚本库。

   这一页就是干这个的：

     挑模板 → 填参数 → 看预览 → 导出成一条正则写进卡

   **导出的东西长什么样。** 一条「围栏正则」：

     pattern:     /^[\s\S]*$/               匹配整条消息
     replacement: $& + 一个 ```html 围栏 + 整个页面

   ElecKoi 认出这种块之后（detectFrontendFencedPresentation），
   会把它**拆出来单独渲染成一个 iframe**，而不是当普通文本显示。

   **为什么用 $&。** 它代表「匹配到的原文」——
   页面是**接在消息后面**，不是替掉消息。

   **这一页不碰卡里别的东西。** 只存一份「哪个模板、填了什么」，
   真正进卡的是它生成的那条正则（和「正则」页同一份数据）。
   ============================================================ */

var APPS = { items: [] };
/* 现在在编辑第几条。存 localStorage —— 刷新别跳回去。 */
var APPS_选 = 0;
try {
  var _ai = parseInt(localStorage.getItem('eleckoi.appsSel') || '', 10);
  if (_ai >= 0) APPS_选 = _ai;
} catch (e) {}
/* 预览框高度，同上。 */
var APP_PVH = 360;
try {
  var _ah = parseInt(localStorage.getItem('eleckoi.appsPvH') || '', 10);
  if (_ah > 100) APP_PVH = _ah;
} catch (e) {}
var APP_模板 = [];

/* ============================================================
   **「改了没应用」的共用回调（P3 · 待应用.js 用）。**
   ------------------------------------------------------------
   在美化页改了参数 / 标题 / 模板 / 手写代码，都要点「应用当前效果」
   才真的进卡。离开这一页时 待应用 会弹三选一；点「去应用」就调这个 ——
   把当前选中那条的「✦ 应用当前效果」按一下。
   找不到那颗按钮就返回 false —— 不假装做过（待应用 会留着登记）。
   ============================================================ */
function 美化去应用() {
  return 美化保存执行('current', APPS_选).then(function (成功) {
    // 待应用的统一调用方会在true时清整页；其他效果未应用时不能放行。
    return 成功 && !(typeof 待应用 !== 'undefined' && 待应用.有('apps'));
  });
}

/* ------------------------------------------------------------
   存 / 读
   ------------------------------------------------------------ */
var 应用来源 = null;
function 当前应用来源(来源) {
  return 来源 && 应用来源 === 来源 && STORE.live && STORE.project === 来源.工程 && STORE.vault === 来源.仓;
}
function 可保存的页面效果() {
  return APPS.items.filter(function (a) {
    return a && (String(a.标题 || '').trim() || (a.参数 && Object.keys(a.参数).length));
  });
}
function 页面效果有待确认() {
  return 当前应用来源(应用来源) && (应用来源.待存草稿 || 应用来源.保存 || 应用自动有待定(应用来源));
}
function 页面效果可切换作品() {
  if (!当前应用来源(应用来源)) return true;
  应用自动刷新待存(应用来源);
  return !应用来源.待存草稿 || window.confirm('页面效果还没保存。确定放弃草稿并切换作品吗？');
}

/* B05：普通编辑按工程/仓/效果 ID 防抖，只提交当前效果。 */
var 应用自动延迟 = 450;
function 应用自动深拷贝(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
function 应用自动同(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
function 应用自动状态(来源) { if (!来源) return null; if (!来源.自动) 来源.自动 = {计时:new Map(),在途:new Map(),失败:new Map(),序号:0}; return 来源.自动; }
function 应用自动盘表(列表) {
  var 表 = new Map();
  if (Array.isArray(列表)) for (var 项 of 列表) if (项 && 项.id !== undefined) 表.set(项.id, 项);
  return 表;
}
function 应用自动排队(来源,任务) {
  var 本次 = Promise.resolve(来源 && 来源.保存).catch(function () {}).then(任务);
  var 收尾 = 本次.finally(function () { if (来源 && 来源.保存 === 收尾) 来源.保存 = null; });
  if (来源) 来源.保存 = 收尾;
  return 收尾;
}
function 应用自动等载入(来源) {
  var 载入 = (typeof STORE !== 'undefined') ? STORE.应用载入 : null;
  if (!载入) return Promise.resolve(true);
  return Promise.resolve(载入).then(function (r) {
    return !!r && r.ok !== false && 当前应用来源(来源) && !STORE.应用读失败;
  }, function () { return false; });
}
function 应用自动记盘规则(id,回执规) {
  if (!回执规 || typeof STORE === 'undefined') return;
  var 新规 = 应用自动深拷贝(回执规); if (新规.fromApp === undefined) 新规.fromApp = id;
  var 表 = Array.isArray(STORE.正则盘规则) ? STORE.正则盘规则.slice() : [], 位 = -1;
  for (var k = 0; k < 表.length; k++) { var 旧 = 表[k]; if (旧 && (旧.id === 新规.id || (新规.fromApp !== undefined && 旧.fromApp === 新规.fromApp))) { 位 = k; break; } }
  if (位 >= 0) 表[位] = Object.assign({},表[位],新规); else 表.push(新规);
  STORE.正则盘规则 = 表;
}
function 应用自动停(来源) { var 态 = 来源 && 来源.自动; if (!态) return; for (var 计时 of 态.计时.values()) clearTimeout(计时); 态.计时.clear(); }
function 应用自动盘项(来源,id) { var 列表 = 来源 && Array.isArray(来源.盘项) ? 来源.盘项 : []; for (var 项 of 列表) if (项 && 项.id === id) return 应用自动深拷贝(项); return null; }
function 应用自动出规则(项) {
  if (!项) return null;
  var 规 = null;
  if (typeof app出规则 === 'function') 规 = app出规则(项);
  else if (typeof app出卡 === 'function') { var 卡 = app出卡(项); 规 = 卡 && (卡.规则 || 卡.rule) || null; }
  if (!规) return null;
  var 模板 = 规.replacement;
  var 绑 = 出卡的规则([规])[0];
  if (绑 && 模板 !== undefined && 绑.replacement !== 模板) 绑.replacementTemplate = 模板;
  return 绑 || 规;
}
function 应用自动基规则(基项,id) {
  var 表 = (typeof STORE !== 'undefined' && Array.isArray(STORE.正则盘规则)) ? STORE.正则盘规则 : [];
  var 规id = 基项 && 基项.规则id;
  if (规id !== undefined && 规id !== null) for (var 规 of 表) if (规 && 规.id === 规id) return 应用自动深拷贝(规);
  for (var 按应用 of 表) if (按应用 && 按应用.fromApp === id) return 应用自动深拷贝(按应用);
  return null;
}
function 应用自动记失败(来源,id,错) { var 态 = 应用自动状态(来源); if (!态) return; 态.失败.set(id,String((错 && 错.message) || 错 || '效果未能确认保存')); }
function 应用自动报错(来源,id,错) {
  var 文 = String((错 && 错.message) || 错 || '效果未能确认保存');
  if (文.indexOf('效果') !== 0) 文 = '效果未确认：' + 文;
  应用自动记失败(来源,id,文);
  STORE.应用读失败 = 文;
  if (typeof 美化保存刷新 === 'function') 美化保存刷新();
}
function 应用自动清错(来源,id) {
  var 态 = 应用自动状态(来源); if (!态) return;
  var 旧 = 态.失败.get(id); 态.失败.delete(id);
  var 余 = 态.失败.size ? (态.失败.values().next().value || '') : '';
  if (旧 !== undefined && STORE.应用读失败 === 旧) STORE.应用读失败 = 余;
}
function 应用自动有待定(来源) { var 态 = 来源 && 来源.自动; return !!(态 && (态.计时.size || 态.在途.size)); }
function 应用自动刷新待存(来源) { if (!当前应用来源(来源)) return; 来源.待存草稿 = JSON.stringify(可保存的页面效果()) !== JSON.stringify(来源.盘项); }
function 应用自动试着同步(来源) {
  if (!当前应用来源(来源) || 应用自动有待定(来源)) return;
  应用自动刷新待存(来源);
  if (来源.待存草稿) return;
  if (typeof 安排同步格式 === 'function') 安排同步格式();
}
function 应用自动排(来源,项) {
  if (!STORE.live || !当前应用来源(来源) || !项 || !项.id) return false;
  var 态 = 应用自动状态(来源), id = 项.id, 旧 = 态.计时.get(id);
  if (旧) clearTimeout(旧);
  var 计时 = setTimeout(function () { 态.计时.delete(id); 应用自动发(来源,id); }, 应用自动延迟);
  态.计时.set(id,计时);
  来源.待存草稿 = true;
  return true;
}
function 应用自动校验(来源,项) {
  try { var 错 = typeof app生成错了 === 'function' ? app生成错了(项) : ''; if (错) { 应用自动记失败(来源,项.id,错); return false; } return true; }
  catch (e) { 应用自动记失败(来源,项.id,e); return false; }
}
function 应用自动合入基线(来源,id,回执项) {
  var 新项 = 应用自动深拷贝(回执项); if (新项.id === undefined) 新项.id = id;
  var 列表 = Array.isArray(来源.盘项) ? 来源.盘项.slice() : [], 位 = -1;
  for (var k = 0; k < 列表.length; k++) if (列表[k] && 列表[k].id === id) { 位 = k; break; }
  if (位 >= 0) 列表[位] = 新项; else 列表.push(新项);
  来源.盘项 = 列表;
}
function 应用自动合入规则(id,回执规) {
  if (!回执规 || typeof REGEX_RULES === 'undefined' || !Array.isArray(REGEX_RULES)) return;
  var 新规 = 应用自动深拷贝(回执规); if (新规.fromApp === undefined) 新规.fromApp = id;
  var 位 = -1;
  for (var k = 0; k < REGEX_RULES.length; k++) { var 旧 = REGEX_RULES[k]; if (旧 && (旧.id === 新规.id || 旧.fromApp === id)) { 位 = k; break; } }
  if (位 >= 0) REGEX_RULES[位] = Object.assign({},REGEX_RULES[位],新规); else REGEX_RULES.push(新规);
}
function 应用自动合入应用(来源,id,快照,回执项,回执规,完整应用) {
  if (!完整应用 || !Array.isArray(完整应用.items)) throw Error('服务端没有返回完整应用列表');
  var 旧盘表 = 应用自动盘表(来源.盘项), 服务表 = 应用自动盘表(完整应用.items);
  if (!服务表.has(id)) throw Error('服务端完整应用列表缺少已存效果');
  var 本地 = Array.isArray(APPS.items) ? APPS.items : [], 结果 = [], 用了 = new Set(), 采纳 = null;
  for (var k = 0; k < 本地.length; k++) {
    var 本地项 = 本地[k];
    if (!本地项 || 本地项.id === undefined) { 结果.push(本地项); continue; }
    var 编号 = 本地项.id, 旧盘 = 旧盘表.get(编号), 服务 = 服务表.get(编号);
    用了.add(编号);
    if (编号 === id) {
      if (应用自动同(本地项,快照)) {
        var 新项 = 应用自动深拷贝(回执项); if (新项.id === undefined) 新项.id = id;
        if (回执规 && 回执规.id && 服务 && 服务.规则id === 回执规.id) 新项.规则id = 回执规.id;
        结果.push(新项); 采纳 = 新项;
      } else 结果.push(本地项);
    } else if (服务) {
      if (旧盘 && 应用自动同(本地项,旧盘)) 结果.push(应用自动深拷贝(服务));
      else 结果.push(本地项);
    } else if (!旧盘 || !应用自动同(本地项,旧盘)) 结果.push(本地项);
  }
  for (var j = 0; j < 完整应用.items.length; j++) {
    var 服务项 = 完整应用.items[j];
    if (!服务项 || 服务项.id === undefined || 用了.has(服务项.id) || 旧盘表.has(服务项.id)) continue;
    结果.push(应用自动深拷贝(服务项));
  }
  var 本地表 = 应用自动盘表(本地), 新盘 = [];
  for (var s = 0; s < 完整应用.items.length; s++) {
    var 基项 = 完整应用.items[s], 基旧 = 基项 && 旧盘表.get(基项.id), 基本 = 基项 && 本地表.get(基项.id);
    if (!基项 || 基项.id === id || (!基旧 && !基本) || (基旧 && 基本 && 应用自动同(基本, 基旧))) 新盘.push(应用自动深拷贝(基项));
    else if (基旧) 新盘.push(应用自动深拷贝(基旧));
  }
  旧盘表.forEach(function (项, 编号) {
    if (!服务表.has(编号) && (!本地表.has(编号) || !应用自动同(本地表.get(编号), 项))) 新盘.push(应用自动深拷贝(项));
  });
  APPS.items = 结果;
  来源.盘项 = 新盘;
  APP_预览签 = '';
  if (typeof app预览稍后 === 'function') app预览稍后();
  return 采纳;
}
function 应用自动更新版本(来源,版本) {
  if (版本 === undefined || 版本 === null) return;
  var 旧 = 来源.revision;
  if (旧 === undefined || 旧 === null) { 来源.revision = 版本; return; }
  var 新数 = Number(版本), 旧数 = Number(旧);
  if (isFinite(新数) && isFinite(旧数)) { if (新数 > 旧数) 来源.revision = 版本; return; }
  来源.revision = 版本;
}
function 应用自动发(来源,id) {
  if (!STORE.live || !当前应用来源(来源)) return;
  var 态 = 应用自动状态(来源);
  if (态.在途.has(id)) return;
  var 本次 = {号:++态.序号,快照:null,基项:null,已发:false};
  态.在途.set(id,本次);
  var 载入 = 应用自动等载入(来源);
  应用自动排队(来源,function () {
    return 载入.then(function (可发) {
      if (!可发 || !STORE.live || !当前应用来源(来源) || 态.在途.get(id) !== 本次) return null;
      if (window.待应用?.有("apps")) return null;
      var 项 = null;
      for (var k = 0; k < (APPS.items || []).length; k++) if (APPS.items[k] && APPS.items[k].id === id) { 项 = APPS.items[k]; break; }
      if (!项 || !应用自动校验(来源,项)) return null;
      if (typeof STORE !== 'undefined' && STORE.应用已读回来 === false) throw Error('页面效果尚未读回，不能确认效果基线');
      if (typeof STORE !== 'undefined' && STORE.正则已读回来 === false) throw Error('正则尚未读回，效果基线未知');
      var 快照 = 应用自动深拷贝(项), 基项 = 应用自动盘项(来源,id), 规;
      try { 规 = 应用自动出规则(快照); }
      catch (e) { 应用自动记失败(来源,id,e); return null; }
      if (!规) { 应用自动记失败(来源,id,'这个模板没有生成出规则'); return null; }
      var 基规 = 应用自动基规则(基项,id), 起始规 = null;
      if (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) {
        for (var q = 0; q < REGEX_RULES.length; q++) {
          var 起始行 = REGEX_RULES[q];
          if (起始行 && (起始行.fromApp === id || (规.id !== undefined && 起始行.id === 规.id) || (快照.规则id !== undefined && 起始行.id === 快照.规则id))) { 起始规 = 应用自动深拷贝(起始行); break; }
        }
      }
      本次.快照 = 快照; 本次.基项 = 基项; 本次.起始规 = 起始规; 本次.已发 = true;
      return STORE.post('/api/apps/effect',{project:来源.工程,vault:来源.仓,item:快照,rule:规,baseItem:基项,baseRule:基规}).then(function (d) {
        if (!当前应用来源(来源) || 态.在途.get(id) !== 本次) return;
        if (!d || d.ok === false || d.local) throw Error((d && d.error) || '效果未能确认保存');
        if (d.project !== undefined && d.project !== 来源.工程) throw Error('服务端工程已切换，请重新打开当前工程。');
        if (d.vault !== undefined && d.vault !== 来源.仓) throw Error('服务端仓已切换，请重新打开当前工程。');
        if (!d.item || !d.rule) throw Error('服务端没有返回已确认的效果');
        if (d.item.id !== undefined && d.item.id !== id) throw Error('服务端返回的效果编号不一致');
        if (!d.apps || !Array.isArray(d.apps.items)) throw Error('服务端没有返回完整应用列表');
        if (!应用自动同(应用自动盘项(来源,id),基项)) throw Error('效果基线已经更新，请重新读取后再试。');
        var 采纳 = 应用自动合入应用(来源,id,快照,d.item,d.rule,d.apps);
        var 当前规 = null;
        if (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) {
          for (var r = 0; r < REGEX_RULES.length; r++) {
            var 当前行 = REGEX_RULES[r];
            if (当前行 && (当前行.fromApp === id || (规.id !== undefined && 当前行.id === 规.id) || (d.rule.id !== undefined && 当前行.id === d.rule.id) || (本次.起始规 && 本次.起始规.id !== undefined && 当前行.id === 本次.起始规.id) || (快照.规则id !== undefined && 当前行.id === 快照.规则id))) { 当前规 = 应用自动深拷贝(当前行); break; }
          }
        }
        if (应用自动同(当前规,本次.起始规)) 应用自动合入规则(id,d.rule);
        应用自动记盘规则(id,d.rule);
        应用自动更新版本(来源,d.revision);
        if (采纳) 本次.快照 = 应用自动深拷贝(采纳);
        应用自动清错(来源,id);
        应用自动刷新待存(来源);
      });
    });
  }).catch(function (e) {
    if (!当前应用来源(来源)) return;
    应用自动刷新待存(来源);
    应用自动报错(来源,id,e);
  }).finally(function () {
    var 还是本次 = 态.在途.get(id) === 本次;
    if (还是本次) 态.在途.delete(id);
    if (!当前应用来源(来源)) return;
    if (!还是本次 && 态.在途.has(id)) return;
    var 当前 = null;
    for (var n = 0; n < (APPS.items || []).length; n++) if (APPS.items[n] && APPS.items[n].id === id) { 当前 = APPS.items[n]; break; }
    if (本次.已发 && 当前 && !应用自动同(当前,本次.快照)) 应用自动排(来源,当前);
    else 应用自动试着同步(来源);
  });
}
STORE.应用自动重试 = function (id) {
  var 来源 = 应用来源;
  if (!当前应用来源(来源)) return false;
  var 态 = 应用自动状态(来源);
  var 编号 = id ? [id] : Array.from(态.失败.keys()), 排了 = false;
  for (var 一个 of 编号) {
    var 项 = null;
    for (var k = 0; k < (APPS.items || []).length; k++) if (APPS.items[k] && APPS.items[k].id === 一个) { 项 = APPS.items[k]; break; }
    if (项) { 应用自动排(来源,项); 排了 = true; }
  }
  return 排了;
};

// 读取期间允许继续编辑。不同项目逐项合并，同时改了同一项时保留草稿并提示核对。
function 合并应用读取(基线, 本地, 磁盘) {
  var 同 = function (a,b) { return JSON.stringify(a) === JSON.stringify(b); };
  if (同(本地,基线)) return 磁盘;
  if (同(磁盘,基线) || 同(本地,磁盘)) return 本地;
  function 索引(列表) {
    var 表 = new Map();
    for (var 项 of 列表) {
      if (!项?.id || 表.has(项.id)) throw Error('效果编号无法区分，草稿已保留。请先复制草稿，再重新打开工程核对。');
      表.set(项.id,项);
    }
    return 表;
  }
  var 旧 = 索引(基线), 本 = 索引(本地), 盘 = 索引(磁盘), 采用表 = new Map();
  for (var id of new Set([...本.keys(), ...盘.keys()])) {
    var 之前 = 旧.get(id), 草稿 = 本.get(id), 已存 = 盘.get(id);
    if (!同(草稿,之前) && !同(已存,之前) && !同(草稿,已存)) {
      throw Error('同一效果在两处都改过，草稿已保留。请先复制草稿，再重新打开工程核对。');
    }
    var 采用 = 同(草稿,之前) ? 已存 : 草稿;
    if (采用 !== undefined) 采用表.set(id,采用);
  }
  var 基序 = [];
  for (var 基项 of 基线) if (采用表.has(基项.id)) 基序.push(基项.id);
  function 投影(列表) {
    var 序 = [];
    for (var 项 of 列表) if (旧.has(项.id) && 采用表.has(项.id)) 序.push(项.id);
    return 序;
  }
  var 本序 = 投影(本地), 盘序 = 投影(磁盘);
  var 本重 = !同(本序,基序), 盘重 = !同(盘序,基序);
  if (本重 && 盘重 && !同(本序,盘序)) {
    throw Error('同一效果在两处都改过，草稿已保留。请先复制草稿，再重新打开工程核对。');
  }
  function 过滤(列表) {
    var 序 = [];
    for (var 项 of 列表) if (采用表.has(项.id)) 序.push(项.id);
    return 序;
  }
  var 骨, 待排 = [];
  if (本重 && !盘重) { 骨 = 过滤(本地); 待排.push(磁盘); }
  else if (盘重 && !本重) { 骨 = 过滤(磁盘); 待排.push(本地); }
  else if (本重 && 盘重) { 骨 = 过滤(本地); 待排.push(磁盘); }
  else { 骨 = 基序.slice(); 待排.push(本地,磁盘); }
  var 有 = new Set(骨), 插入的 = new Set();
  function 补入(源) {
    for (var i = 0; i < 源.length; i++) {
      var 项 = 源[i], id = 项?.id;
      if (!id || !采用表.has(id) || 有.has(id)) continue;
      var 前 = null, 后 = null;
      for (var p = i - 1; p >= 0; p--) {
        var 前id = 源[p]?.id;
        if (前id && 有.has(前id)) { 前 = 前id; break; }
      }
      for (var q = i + 1; q < 源.length; q++) {
        var 后id = 源[q]?.id;
        if (后id && 有.has(后id)) { 后 = 后id; break; }
      }
      var 前位 = 前 === null ? -1 : 骨.indexOf(前);
      var 后位 = 后 === null ? -1 : 骨.indexOf(后), 位;
      if (前位 >= 0) {
        if (后位 > 前位 && !旧.has(后)) {
          位 = 后位;
        } else {
          位 = 前位 + 1;
          while (位 < 骨.length && 插入的.has(骨[位])) 位++;
        }
      } else if (后位 >= 0) {
        位 = 后位;
      } else {
        位 = 骨.length;
      }
      骨.splice(位,0,id);
      有.add(id);
      插入的.add(id);
    }
  }
  for (var 源 of 待排) 补入(源);
  return 骨.map(function (id) { return 采用表.get(id); });
}

STORE.loadApps = function () {
  if (!STORE.live) {
    STORE.应用已读回来 = true;
    STORE.应用读失败 = '';
    return Promise.resolve({ok:true,local:true});
  }
  if (!当前应用来源(应用来源)) {
    if (应用来源) { 应用自动停(应用来源); APPS = {items:[]}; APPS_选 = 0; }
    应用来源 = {工程:STORE.project, 仓:STORE.vault, 盘项:[], revision:undefined, 保存:null};
  }
  var 来源 = 应用来源;
  STORE.应用已读回来 = false;
  STORE.应用读失败 = '';
  function 仍当前() { return 当前应用来源(来源) && STORE.应用载入 === 本次; }
  function 读取() { return fetch('/api/apps',{cache:'no-store'}); }
  var 请求 = 来源.保存 ? 来源.保存.then(读取) : 读取();
  var 本次 = 请求.then(function (r) {
    return r.json().then(function (d) {
      if (r.ok === false || !d?.ok) throw Error(d?.error || '未能读取页面效果');
      return d;
    });
  }).then(function (d) {
    if (!仍当前()) return {ok:false,stale:true};
    if ((d.project !== undefined && d.project !== 来源.工程) || (d.vault !== undefined && d.vault !== 来源.仓)) throw Error('服务端工程已切换，请重新打开当前工程。');
    if (d.apps !== null && !Array.isArray(d.apps?.items)) throw Error('读取到的页面效果列表无效');
    var 盘项 = d.apps?.items || [];
    var 选中 = APPS.items[APPS_选]?.id;
    var 合并 = 合并应用读取(来源.盘项,APPS.items,盘项);
    来源.盘项 = JSON.parse(JSON.stringify(盘项));
    来源.revision = d.revision;
    APPS = Object.assign({},d.apps,{items:合并});
    来源.待存草稿 = JSON.stringify(合并) !== JSON.stringify(盘项);
    var 位置 = 选中 ? 合并.findIndex(function (x) { return x?.id === 选中; }) : -1;
    APPS_选 = 位置 >= 0 ? 位置 : Math.max(0,Math.min(APPS_选,合并.length-1));
    STORE.应用已读回来 = true;
    应用自动试着同步(来源);
    return {ok:true};
  }).catch(function (error) {
    if (!仍当前()) return {ok:false,stale:true};
    STORE.应用读失败 = String(error.message || error);
    return {ok:false,因为:STORE.应用读失败};
  }).finally(function () {
    if (STORE.应用载入 === 本次) STORE.应用载入 = null;
  });
  STORE.应用载入 = 本次;
  return 本次;
};

STORE.saveApps = function (移除) {
  var 删 = Array.isArray(移除) && 移除.length ? new Set(移除) : null;
  if (!STORE.live) {
    if (删) APPS.items = APPS.items.filter(function (x) { return !删.has(x?.id); });
    return Promise.resolve({ok:true,local:true});
  }
  var 来源 = 应用来源;
  function 拒绝() { return {ok:false,因为:STORE.应用读失败 || '请先重新读取当前工程的页面效果。'}; }
  if (!当前应用来源(来源)) return Promise.resolve(拒绝());
  if (来源.删除中) return 来源.删除中.then(function (r) { return r.ok && 当前应用来源(来源) ? STORE.saveApps(移除) : 拒绝(); });
  if (STORE.应用载入) {
    return STORE.应用载入.then(function (r) { return r.ok && 当前应用来源(来源) ? STORE.saveApps(移除) : 拒绝(); });
  }
  if (!STORE.应用已读回来) return Promise.resolve(拒绝());
  async function 写入() {
    if (!当前应用来源(来源) || STORE.应用读失败) return 拒绝();
    var 项目 = 可保存的页面效果();
    var 数据 = JSON.parse(JSON.stringify(Object.assign({},APPS,{items:项目})));
    var body = {工程:来源.工程,仓:来源.仓,revision:来源.revision};
    if (删) body.移除 = Array.from(删); else body.apps = 数据;
    try {
      var r = await STORE.post('/api/apps',body);
      if (!r?.ok || r.local) throw Error(r?.error || '工程未确认保存页面效果');
      if (!当前应用来源(来源)) return {ok:false,stale:true};
      if (删) {
        APPS.items = APPS.items.filter(function (x) { return !删.has(x?.id); });
        来源.盘项 = 来源.盘项.filter(function (x) { return !删.has(x?.id); });
      } else 来源.盘项 = 数据.items;
      来源.revision = r.revision;
      来源.待存草稿 = JSON.stringify(可保存的页面效果()) !== JSON.stringify(来源.盘项);
      if (!来源.待存草稿) 应用自动试着同步(来源);
      return r;
    } catch (error) {
      if (!当前应用来源(来源)) return {ok:false,stale:true};
      STORE.应用已读回来 = false;
      STORE.应用读失败 = String(error.message || error);
      if (typeof 美化保存刷新 === 'function') 美化保存刷新();
      return 拒绝();
    }
  }
  var 本次 = (来源.保存 || Promise.resolve()).then(写入).finally(function () {
    if (来源.保存 === 本次) 来源.保存 = null;
    if (来源.删除中 === 本次) 来源.删除中 = null;
  });
  来源.保存 = 本次;
  if (删) 来源.删除中 = 本次;
  return 本次;
};

function app新增(id) {
  return {
    id: 'ap' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    模板: id || 'status',
    标题: '',
    参数: {},
    规则id: '',
    开: true,
    /* **格式规定**：这条应用要 AI 配合写什么。
       空串 = 用模板给的那份（见 读应用格式）。
       作者改过之后就不再自动跟 —— 和页面代码那边的「手写优先」一个规矩。 */
    格式正文: '',
    格式标题: '',
    触发: ''
  };
}
function 打开变量的玩家面板(v) {
  const 路径 = authorVariablePath(v.title, v.objectId, VARS.objects);
  if (!路径) { app说('这张卡没有可打开的变量'); return; }

  const 工程 = STORE.project, 库 = STORE.vault, 现场 = STORE.live;
  const 未变 = () => !!STORE.live && STORE.project === 工程 && STORE.vault === 库 && STORE.live === 现场;
  if (!未变()) return;

  切页('apps', async function () {
    if (!未变()) return;

    let 载入;
    try {
      载入 = await STORE.loadApps();
    } catch {
      app说('应用载入失败，请稍后重试');
      return;
    }
    if (!未变() || STATE.mode !== 'apps') return;
    if (!载入.ok) { app说('应用载入失败，请稍后重试'); return; }

    const 列表 = APPS.items.filter(x => x.模板 === 'status');
    if (列表.length > 1) {
      app说('先选一个状态面板，再在「要显示哪些」里勾选：' + 路径);
      return;
    }

    let 目标, 改动 = false, 原因 = '', 不可改 = false, 全显 = false, 已包含 = false;
    if (列表.length === 0) {
      const 新页 = app新增('status');
      新页.标题 = '状态面板';
      新页.参数.变量 = [路径];
      APPS.items.push(新页);
      目标 = 新页;
      改动 = true;
      原因 = '新增状态面板';
    } else {
      目标 = 列表[0];
      if (app手写了(目标) || 目标.开 === false) {
        不可改 = true;
      } else {
        const 变量 = app参数(目标).变量;
        if (变量.length === 0) 全显 = true;
        else if (变量.includes(路径)) 已包含 = true;
        else { 变量.push(路径); 改动 = true; 原因 = '状态面板加入变量'; }
      }
    }

    APPS_选 = APPS.items.indexOf(目标);
    APP_预览签 = '';
    render();

    if (不可改) { app说('状态面板已关闭或为手写，未自动修改；请到「应用」页检查该面板的开关和「要显示哪些」'); return; }
    if (全显) { app说('状态面板已全显，已包含该变量；如需写入，请点击“应用当前效果”'); return; }
    if (已包含) { app说('状态面板已包含该变量；如需写入，请点击“应用当前效果”'); return; }
    if (!改动) return;

    待应用.记('apps', 原因, 美化去应用);
    let r;
    try {
      r = await STORE.saveApps();
    } catch {
      app说('保存失败，修改已保留在草稿中，请稍后重试');
      return;
    }
    if (!未变()) return;
    if (r.ok && !r.local) {
      app说('保存成功，请点击“应用当前效果”');
    } else if (!r.ok) {
      app说('保存失败，修改已保留在草稿中，请稍后重试');
    } else {
      app说('尚未同步，请稍后重试');
    }
  }, { 点击步骤: 'appearance' });
}

/* 当前卡类型下「可新选」的模板：普通卡隐藏 galgame 专属（id 以 gal- 开头）。
   已经套用的不隐藏 —— 作者套过的东西不能凭空消失，只在旁边提示「当前卡类型不适用」。 */
function 可用模板() {
  try {
    var 是G = (typeof 是GAL卡 === 'function') ? 是GAL卡() : true;
    if (!是G) return APP_模板.filter(function (t) { return String(t.id || '').indexOf('gal-') !== 0 });
  } catch (e) {}
  return APP_模板;
}
function app模板(id) {
  return APP_模板.filter(function (t) { return t.id === id; })[0] || APP_模板[0];
}
/* 参数取出来，缺的用默认值补上 —— 免得生成函数到处判空。 */
function app参数(item) {
  var t = app模板(item && item.模板);
  var p = {};
  (t && t.字段 || []).forEach(function (f) {
    var v = (item && item.参数) ? item.参数[f.键] : undefined;
    p[f.键] = (v === undefined || v === null || (Array.isArray(v) && !v.length && Array.isArray(f.默认)))
      ? f.默认 : v;
  });
  return p;
}

/* ============================================================
   **应用页的「格式规定」—— 和正则页共用同一条设定条目。**
   ------------------------------------------------------------
   用户的要求（原话）：

     「应用页里面，添加格式相关的设定库词条的对话框，能在里面直接修改格式，
       要求与正则那边一一对应⋯⋯自动产生并有关格式的设定库词条，
       与正则那边相同，渲染，显示都要相同，都可以随时自行更改。」

   **为什么应用页也要写格式规定：**
   原来这一页的结论是「不用写」—— 因为它导出的正则带 `$&`，
   页面是接在消息后面显示的。这个结论**只对了一半**：
   面板自己不用 AI 写，可**面板要显示的东西往往得 AI 配合** ——
      · 状态面板读变量 → 得有人每轮把变量更新掉；
      · 场景切换 → 得让 AI 每轮末尾给几条能选的行动；
      · 设定查询 → 得让 AI 别把设定原文整段抄进正文。
   这些都是**「让 AI 做一件事」**，写在设定库里最合适。

   所以现在：应用页和正则页往**同一条**「输出格式规定」里写，
   一节一条、编号连着数（见 regex.js 的 拼格式正文自动）。
   一处改，两边都变 —— 这就是「一一对应」。

   **三层数据，各管各的：**
     `item.格式正文`  '' = 跟模板给的自动那份；非空 = 作者手写，优先
     `item.格式标题`  这一节在总表里叫什么（留空按模板名拼）
     `item.触发`      always / keyword / inline —— 影响的是措辞
   ============================================================ */

/* 模板给的那份（作者没手写过就用它） */
function app格式自动(item) {
  var t = app模板(item && item.模板);
  if (!t || typeof t.格式 !== 'function') return null;
  var p = app参数(item);
  try {
    var r = t.格式(p);
    if (!r) return null;
    /* 允许模板直接返回一段字符串 —— 不给标题就用模板名拼。 */
    if (typeof r === 'string') return { 格式标题: '', 格式正文: r, 触发: '' };
    return r;
  } catch (e) { return null }
}

/* 这一条实际的格式正文（手写优先） */
function 读应用格式(item) {
  var 手 = String((item && item.格式正文) || '');
  if (手.trim()) return 手;
  var 自 = app格式自动(item);
  return (自 && 自.格式正文) || '';
}

/* 这一节在总表里叫什么 */
function 读应用格式标题(item) {
  var 手 = String((item && item.格式标题) || '').trim();
  if (手) return 手;
  var 自 = app格式自动(item);
  if (自 && String(自.格式标题 || '').trim()) return String(自.格式标题).trim();
  var 名 = String((item && item.标题) || '').trim();
  var t = app模板(item && item.模板);
  return '应用页 · ' + (名 || (t ? t.名 : '面板'));
}

/* 作者手改过没有 */
function 应用格式手写(item) { return !!String((item && item.格式正文) || '').trim() }

/* 模板会不会给一份 */
function 应用模板有格式(item) {
  var 自 = app格式自动(item);
  return !!(自 && String(自.格式正文 || '').trim());
}

/* 这条现在到底有没有一节格式（决定设定库里有没有它这一节） */
function 应用带格式(item) {
  if (item && item.开 === false) return false;
  return !!String(读应用格式(item) || '').trim();
}

/* ============================================================
   **改这一节 / 改回自动 / 清掉。**
   ------------------------------------------------------------
   和正则页那套一模一样（存的是「源头」，不是拼出来的结果）。
   改完立刻同步设定库里那一条 —— 用户体验是「点保存，卡里就变了」。
   ============================================================ */
function 应用格式存后(回执, 成功, 失败) {
  var 完 = false;
  function 成(值) {
    if (完) return;
    完 = true;
    if (值 === false || (值 && (值.ok === false || 值.success === false))) 失败();
    else 成功();
  }
  function 败() {
    if (完) return;
    完 = true;
    失败();
  }
  if (回执 && typeof 回执.then === 'function') 回执.then(成, 败);
  else 成(回执);
}
function 存应用格式(i, 文, 标题, 存完) {
  var item = APPS.items[i];
  if (!item) {
    if (存完) 存完(false);
    return;
  }
  var 旧文 = item.格式正文;
  var 旧题 = item.格式标题;
  var 新文 = String(文 == null ? '' : 文);
  var 新题 = 标题 !== undefined ? String(标题 || '') : 旧题;
  function 回滚() {
    if (item.格式正文 === 新文 && (标题 === undefined || item.格式标题 === 新题)) {
      item.格式正文 = 旧文;
      if (标题 !== undefined) item.格式标题 = 旧题;
    }
  }
  item.格式正文 = 新文;
  if (标题 !== undefined) item.格式标题 = 新题;
  var 回执;
  try {
    回执 = STORE.saveApps();
  } catch (错) {
    if (!存完) throw 错;
    回滚();
    存完(false);
    return;
  }
  if (!存完) {
    if (typeof 安排同步格式 === 'function') 安排同步格式();
    else if (typeof 同步格式条目 === 'function') 同步格式条目();
    return;
  }
  应用格式存后(回执, function () {
    存完(true);
  }, function () {
    回滚();
    存完(false);
  });
}
/* 改回「跟模板自动走」 */
function 应用格式回自动(i, 存完) {
  var 弹窗 = APP_格式弹窗 && APP_格式弹窗.定位 ? APP_格式弹窗 : null;
  if (弹窗) {
    var 当前目 = 找应用格式项(弹窗.定位);
    if (!当前目) return;
    i = APPS.items.indexOf(当前目);
  }
  var item = APPS.items[i];
  if (!item) return;
  var 旧文 = item.格式正文;
  var 旧题 = item.格式标题;
  var 题盒 = 弹窗 ? document.getElementById('apfmt-title') : null;
  var 文盒 = 弹窗 ? document.getElementById('apfmt-ta') : null;
  var 旧输入文 = 文盒 ? String(文盒.value) : '';
  var 旧输入题 = 题盒 ? String(题盒.value) : '';
  var 存号 = 0;
  if (弹窗) {
    存号 = (弹窗.存号 || 0) + 1;
    弹窗.存号 = 存号;
  }
  item.格式正文 = '';
  item.格式标题 = '';
  var 回执;
  try {
    回执 = STORE.saveApps();
  } catch (错) {
    if (!弹窗 && !存完) throw 错;
    if (item.格式正文 === '' && item.格式标题 === '') {
      item.格式正文 = 旧文;
      item.格式标题 = 旧题;
    }
    if (存完) 存完(false);
    return;
  }
  if (!弹窗 && !存完) {
    if (typeof 安排同步格式 === 'function') 安排同步格式();
    return;
  }
  应用格式存后(回执, function () {
    if (弹窗) {
      if (APP_格式弹窗 !== 弹窗 || 弹窗.存号 !== 存号) return;
      var 后目 = 找应用格式项(弹窗.定位);
      if (!后目 || 后目 !== item) return;
    }
    if (typeof 安排同步格式 === 'function') 安排同步格式();
    if (弹窗) {
      var 后输入文 = 文盒 ? String(文盒.value) : '';
      var 后输入题 = 题盒 ? String(题盒.value) : '';
      if (后输入文 !== 旧输入文 || 后输入题 !== 旧输入题) return;
      关应用格式弹窗();
    }
    if (存完) 存完(true);
  }, function () {
    if (item.格式正文 === '' && item.格式标题 === '') {
      item.格式正文 = 旧文;
      item.格式标题 = 旧题;
    }
    if (存完) 存完(false);
  });
}

/* ------------------------------------------------------------
   共有样式 —— 每个生成的页面都带这一段
   ------------------------------------------------------------
   深色，和 ElecKoi 的对话底色搭。**body 会被 ElecKoi 压成透明**
   （它注入的那段 background:transparent），所以底色要自己给。
   ------------------------------------------------------------ */
function app基础样式() {
  return [
    'html,body{margin:0;padding:0;background:transparent}',
    'body{font:14px/1.7 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e3e3ec}',
    '.ap{box-sizing:border-box;margin:10px 0;padding:12px 14px;border:1px solid #33333e;border-radius:12px;',
    'background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,0) 42%),linear-gradient(180deg,#1c1c24,#16161b);',
    'box-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 10px 22px -16px #000}',
    '.ap-t{font-size:12px;letter-spacing:.08em;color:#8b8ba3;margin:0 0 10px}',
    '.ap-row{display:flex;align-items:center;gap:10px;padding:5px 0;border-bottom:1px dashed rgba(255,255,255,.06)}',
    '.ap-row:last-child{border-bottom:0}',
    '.ap-k{flex:0 0 auto;min-width:5em;color:#a9a9c0}',
    '.ap-v{margin-left:auto;font-variant-numeric:tabular-nums;color:#fff}',
    '.ap-bar{position:relative;flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.09);overflow:hidden}',
    '.ap-bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:linear-gradient(90deg,#e07a2f,#ffb066)}',
    '.ap-btn{display:inline-block;margin:4px 6px 4px 0;padding:7px 14px;border:1px solid #3c3c4a;border-radius:9px;',
    'background:#22222c;color:#e3e3ec;cursor:pointer;font:inherit;transition:.15s}',
    '.ap-btn:hover{background:#2c2c3a;border-color:#e07a2f}',
    '.ap-btn:active{transform:translateY(1px)}',
    '.ap-btn[disabled]{opacity:.55;cursor:default}',
    '.ap-mut{color:#7b7b93;font-size:12px}',
    '.ap-err{color:#ff8a8a}',
    '.ap-li{padding:6px 0;border-bottom:1px dashed rgba(255,255,255,.06)}',
    '.ap-li:last-child{border-bottom:0}',
    '.ap-s{color:#7b7b93;font-size:12px;margin-left:8px}'
  ].join('\n');
}

/* ------------------------------------------------------------
   外壳 —— 每个页面都长这样
   ------------------------------------------------------------ */
/* **meta 那一行是关键。** 它声明「我要用原生作者接口」。
   ElecKoi 只认这一个记号（readAuthorDocumentDeclaration）——
   没有它就走 SharedMessageFrame 那条路：只给样式，不给接口。 */
/**
 * @param {string} 标题
 * @param {string} 正文   HTML 片段
 * @param {string} 脚本   `<script type="module">` 里的正文
 * @param {string} [前置] 插在 module **之前**的普通脚本（2026-10-22 加）
 *
 * 为什么要有第 4 个参数：战斗页要装 2.38 MB 的 `战斗运行时`，那些文件是
 * 「IIFE 挂 `window.X`」的古董写法 —— 放在 `<script type="module">` 里，
 * 顶层的 `var` 不会挂到 window，模块之间互相找不到。
 * 放普通 `<script>` 才行。**只加这个位，别在外壳里塞业务逻辑。**
 */
function app外壳(标题, 正文, 脚本, 前置) {
  var 前 = String(前置 || '');
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="eleckoi-author-api" content="0.1.0">',
    /* 自动战斗页等生成页与玩家页同一套软键盘口径：压缩布局视口，现有底部输入行留在键盘上方。 */
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">',
    '<title>' + esc(标题 || '应用页') + '</title>',
    '<style>' + app基础样式() + '</style>',
    '</head>',
    '<body>',
    正文,
    /* 可选行只用一个 `null` 占位，**不要**用 `.filter(x => x !== '')` ——
       那会把「正文为空」「脚本为空」这两行一起吃掉（8 个调用方全受影响）。
       2026-10-22 审查抓到。 */
    (前 ? ('<script>' + 前.split('<' + '/script').join('<' + '\\/script') + '<' + '/script>') : null),
    '<script type="module">',
    脚本体(),
    脚本,
    '<' + '/script>',
    '</body>',
    '</html>'
  ].filter(function (x) { return x !== null }).join('\n');
}

/* 每个页面都要的那一段：拿到接口、出错别白屏。
   **预览时没有 ElecKoiReady，就发一份假数据** ——
   这样作者在工作室里就能看见样子，不用每次导进卡里试。 */
function 脚本体() {
  return [
    'const 假 = {',
    '  app: { getInfo: async () => ({ name: "预览" }) },',
    '  variables: {',
    '    getState: async () => (window.__预览变量 || {}),',
    '    setState: async () => {}, merge: async () => {}, applyPatch: async () => {}',
    '  },',
    '  input: { get: async () => "", set: async () => {}, append: async () => {}, clear: async () => {}, send: async () => {} },',
    '  audio: { play: async () => {}, pause: async () => {}, stop: async () => {}, getState: async () => ({ playing: false }) },',
    '  settingLibrary: { current: async () => (window.__预览条目 || { entries: [] }) },',
    '  messages: { current: async () => ({}) },',
    '  chat: { current: async () => ({}) },',
    '  events: { on: () => () => {}, list: async () => ({ items: [] }) }',
    '};',
    '/* 真环境里 ElecKoiReady 是个 Promise —— 等它给出接口。 */',
    'const api = (window.ElecKoiReady && typeof window.ElecKoiReady.then === "function")',
    '  ? await window.ElecKoiReady : 假;',
    'const $ = (s) => document.querySelector(s);',
    'const $$ = (s) => Array.from(document.querySelectorAll(s));',
    '/* 元素里的文本可能来自变量 —— 转义一下，别让变量里的尖括号变成标签。 */',
    'const 安 = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));',
    'function 写(html) { const r = $("#ap-root"); if (r) r.innerHTML = html; }',
    'function 出错(e) {',
    '  const r = $("#ap-root");',
    '  const m = String((e && e.message) || e);',
    '  if (r) r.innerHTML = "<div class=ap><p class=ap-err>出错了：" + 安(m) + "</p></div>";',
    '}',
    'window.addEventListener("error", (e) => 出错(e.error || e));',
    'window.addEventListener("unhandledrejection", (e) => 出错(e.reason));',
    'window.安 = 安; window.写 = 写; window.出错 = 出错;',
    'window.$ = $; window.$$ = $$;'
  ].join('\n') + '\n';
}

/* ------------------------------------------------------------
   六个模板
   ------------------------------------------------------------
   每个模板：
     id      存进文件用的
     名      界面上的名字
     一句    给作者看的一句话
     接口    用到了哪些接口（界面上显示，让人知道它在干什么）
     字段    表单：{ 键, 标签, 类型, 默认, 说明 }
     生成    参数 → 整个页面 HTML
   ------------------------------------------------------------ */

/* ==== 1. 状态面板 ============================================ */
APP_模板.push({
  id: 'status',
  名: '状态面板',
  一句: '把变量画成一排格子。AI 每回一句就自动刷新。',
  接口: ['variables.getState', 'events.on'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '状态' },
    { 键: '变量', 标签: '要显示哪些', 类型: 'lines', 默认: [],
      说明: '一行一个，照变量页那棵树写全（如 灯光/灯油）。留空 = 全都显示。' }
  ],
  /* ============================================================
     **状态面板与 AI 的关系：显示变量，不等于授权改值。**
     ------------------------------------------------------------
     面板读的是**变量**，不是正文 —— 正文里不用再写一遍状态。
     这里选中的项目只决定显示范围，不能据此让 AI 任意改动数值。

     只有作者原有规则中已明确交给 AI 的少量判断，才按规则处理；
     其余数值以程序结算为准。变量名从参数里取（作者选了哪几个，
     这儿就列哪几个）——**参数改了，这一段跟着变**
     （作者自己手改过格式时，仍以他写的为准）。空列表 = 显示全部变量。
     ============================================================ */
  格式: function (p) {
    var 选 = (p.变量 || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    var C = String.fromCharCode(10);
    var 单 = 选.length
      ? 选.map(function (x) { return '- ' + x; }).join(C)
      : '- （留空，显示全部变量）';
    return {
      格式标题: '应用页 · 状态面板',
      触发: 'always',
      格式正文: [
        '这块状态面板只用于显示变量；这里选中的变量只决定显示范围，**并不授予你随意改值的权限**。',
        '只有作者已有规则中明确交给你的少量判断，才可按规则处理；其余数值一律以程序结算为准。',
        '当前显示范围如下（留空表示全部变量），**不要在正文里重复播报这些数值，也不要自行改值**。',
        '',
        单
      ].join(C)
    };
  },
  生成: function (p) {
    var 标题 = String(p.标题 || '状态');
    var 选 = (p.变量 || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    return app外壳(标题,
      '<div class="ap" id="ap-root">' + app状态栏初值(p) + '</div>',
      [
        '/* 变量页那棵树是嵌的（{组:{名:值}}）—— 先拍平成「组/名」。 */',
        'function 拍平(o, 前) {',
        '  const 果 = [];',
        '  for (const k of Object.keys(o || {})) {',
        '    const v = o[k], 路 = 前 ? 前 + "/" + k : k;',
        '    if (v && typeof v === "object" && !Array.isArray(v)) 果.push(...拍平(v, 路));',
        '    else 果.push([路, v, k]);',
        '  }',
        '  return 果;',
        '}',
        'const 要 = ' + JSON.stringify(选) + ';',
        'function 显示(v) {',
        '  if (v === true) return "✓";',
        '  if (v === false) return "✗";',
        '  if (v == null) return "—";',
        '  if (Array.isArray(v)) return v.length + " 项";',
        '  return 安(v);',
        '}',
        'function 是数(v) {',
        '  if (typeof v === "number") return v;',
        '  if (typeof v === "string" && /^-?\\d+(\\.\\d+)?$/.test(v.trim())) return Number(v);',
        '  return null;',
        '}',
        'async function 画() {',
        '  let st = {};',
        '  try { st = await api.variables.getState(); } catch (e) {}',
        '  let 行 = 拍平(st, "");',
        '  /* 选了就按选中的挑；没选全都上。 */',
        '  if (要.length) {',
        '    const 精 = 要.map((w) => 行.some((r) => r[0] === w));',
        '    行 = 行.filter((r) => 要.some((w, i) => 精[i] ? r[0] === w : r[0] === w || r[0].endsWith("/" + w) || r[2] === w));',
        '  }',
        '  if (!行.length) {',
        '    写("<div class=ap><p class=ap-t>" + 安(' + JSON.stringify(标题) + ') + "</p>" +',
        '       "<p class=ap-mut>" + 安(要.length ? "没找到这些变量：" + 要.join("、") : "这张卡还没有变量") + "</p></div>");',
        '    return;',
        '  }',
        '  const 格 = 行.map((r) => {',
        '    const 名 = r[0], 值 = r[1], 数 = 是数(值);',
        '    /* 数字画进度条：绝对值当百分比，封顶 100。 */',
        '    if (数 !== null) {',
        '      const 满 = Math.min(100, Math.max(1, Math.abs(数)));',
        '      return "<div class=ap-row><span class=ap-k>" + 安(名) + "</span>" +',
        '        "<span class=ap-bar><i style=\\"width:" + 满 + "%\\"></i></span>" +',
        '        "<span class=ap-v>" + 显示(值) + "</span></div>";',
        '    }',
        '    return "<div class=ap-row><span class=ap-k>" + 安(名) + "</span>" +',
        '      "<span class=ap-v>" + 显示(值) + "</span></div>";',
        '  }).join("");',
        '  写("<div class=ap><p class=ap-t>" + 安(' + JSON.stringify(标题) + ') + "</p>" + 格 + "</div>");',
        '}',
        '画();',
        '/* 消息一变就重画 —— 不然 AI 改了数值，面板还是旧的。 */',
        'api.events.on("messages.changed", 画);',
        'api.events.on("agent.run.finished", 画);'
      ].join('\n')
    );
  }
});

/* ==== 2. 场景切换 ============================================ */
APP_模板.push({
  id: 'scene',
  名: '场景切换',
  一句: '一排按钮，点了就替玩家说那句话 —— 换场景、推剧情。',
  接口: ['input.set', 'input.send'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '你想做什么？' },
    { 键: '按钮', 标签: '按钮', 类型: 'lines', 默认: ['推门进去 | 我推开门走进去', '先看看 | 我先在门口看看情况'],
      说明: '一行一个，写成「按钮上写什么 | 点了替你发什么」。' }
  ],
  /* ============================================================
     **场景切换要 AI 配合的那件事：每轮末尾给几条能选的行动。**
     ------------------------------------------------------------
     面板上那几个按钮是作者写死的快捷动作。
     可玩家真正想做的事，多半不在那几个按钮里 ——
     所以让 AI 每轮末尾顺带给 2–4 条**这一回合里真做得到**的行动，
     玩家照着打字就行。
     ============================================================ */
  格式: function (p) {
    var C = String.fromCharCode(10);
    var 们 = (p.按钮 || []).map(function (x) {
      var s = String(x), i = s.indexOf('|');
      return i < 0 ? s.trim() : s.slice(0, i).trim();
    }).filter(Boolean);
    var 提 = 们.length ? ('（面板上那几个按钮是：' + 们.join('、') + '。）') : '';
    return {
      格式标题: '应用页 · 场景切换',
      触发: 'keyword',
      格式正文: [
        '每轮回复的最后，给玩家 2–4 条「接下来能做什么」。',
        '',
        '写法：',
        '- 一行一条，**只写动作本身** —— 不要写编号、不要写「选项：」、不要写序号符号。',
        '- 每条不超过 20 个字。',
        '- 必须是这一回合的情境里**真的做得到**的，别写做不到的。',
        '- 用玩家视角写（「我推开门」这种），和面板按钮一个口气。',
        '',
        提 + (提 ? C : '') + '玩家也可能直接点那些按钮，也可能自己打字 —— 三种都要接得住。'
      ].join(C)
    };
  },
  生成: function (p) {
    var 标题 = String(p.标题 || '');
    var 们 = (p.按钮 || []).map(function (x) {
      var s = String(x), i = s.indexOf('|');
      return i < 0 ? { 名: s.trim(), 话: s.trim() }
                   : { 名: s.slice(0, i).trim(), 话: s.slice(i + 1).trim() };
    }).filter(function (b) { return b.名 || b.话; });
    var 头 = 标题 ? '<p class="ap-t">' + esc(标题) + '</p>' : '';
    return app外壳(标题 || '场景切换',
      '<div class="ap" id="ap-root">' + 头 + '</div>',
      [
        'const 们 = ' + JSON.stringify(们) + ';',
        'const 头 = ' + JSON.stringify(头) + ';',
        '写(头 + 们.map((b, i) => "<button class=ap-btn data-i=" + i + ">" + 安(b.名) + "</button>").join(""));',
        '$$("[data-i]").forEach((el) => {',
        '  el.onclick = async () => {',
        '    const b = 们[Number(el.getAttribute("data-i"))];',
        '    if (!b) return;',
        '    el.disabled = true;',
        '    const 原 = el.textContent;',
        '    el.textContent = "发送中…";',
        '    try {',
        '      /* **先填进输入框再发。** 比直接 chat.send 稳：',
        '         玩家能在输入框里看见自己"说了"什么，也能反悔。 */',
        '      await api.input.set(b.话);',
        '      await api.input.send();',
        '      el.textContent = "已发出 ✓";',
        '    } catch (e) {',
        '      el.disabled = false;',
        '      el.textContent = 原 + "（失败：" + String((e && e.message) || e) + "）";',
        '    }',
        '  };',
        '});'
      ].join('\n')
    );
  }
});

/* ==== 3. 音乐盒 ============================================== */
APP_模板.push({
  id: 'audio',
  名: '音乐盒',
  一句: '一排曲目，点了放背景音乐（ElecKoi 自己有播放器，不用外挂）。',
  接口: ['audio.play', 'audio.pause', 'audio.stop', 'audio.getState'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '♪ 音乐' },
    { 键: '曲目', 标签: '曲目', 类型: 'lines', 默认: [],
      说明: '一行一个，写成「歌名 | 音频地址」。地址可以是卡里素材的路径，也可以是网址。' }
  ],
  生成: function (p) {
    var 标题 = String(p.标题 || '♪ 音乐');
    var 们 = (p.曲目 || []).map(function (x) {
      var s = String(x), i = s.indexOf('|');
      return i < 0 ? { 名: s.trim(), 址: s.trim() }
                   : { 名: s.slice(0, i).trim(), 址: s.slice(i + 1).trim() };
    }).filter(function (b) { return b.址; });
    return app外壳(标题,
      '<div class="ap" id="ap-root"></div>',
      [
        'const 们 = ' + JSON.stringify(们) + ';',
        'let 在放 = -1;',
        'function 画() {',
        '  if (!们.length) { 写("<div class=ap><p class=ap-mut>还没配曲目。</p></div>"); return; }',
        '  const 排 = 们.map((b, i) =>',
        '    "<button class=\\"ap-btn" + (在放 === i ? " on" : "") + "\\" data-i=" + i + ">" +',
        '    (在放 === i ? "❚❚ " : "▶ ") + 安(b.名 || b.址) + "</button>").join("");',
        '  写("<div class=ap><p class=ap-t>" + 安(' + JSON.stringify(标题) + ') + "</p>" + 排 +',
        '    (在放 >= 0 ? "<button class=ap-btn data-stop=1>■ 停</button>" : "") +</div>");',
        '  绑定();',
        '}',
        'function 绑定() {',
        '  $$("[data-i]").forEach((el) => {',
        '    el.onclick = async () => {',
        '      const i = Number(el.getAttribute("data-i"));',
        '      try {',
        '        if (在放 === i) { await api.audio.pause("bgm"); }',
        '        else { await api.audio.play({ url: 们[i].址, channel: "bgm" }); 在放 = i; }',
        '      } catch (e) { await 出错(e); }',
        '      画();',
        '    };',
        '  });',
        '  const st = $("[data-stop]");',
        '  if (st) st.onclick = async () => {',
        '    try { await api.audio.stop("bgm"); } catch (e) {}',
        '    在放 = -1; 画();',
        '  };',
        '}',
        '画();',
        '/* 播放状态会从 ElecKoi 那侧变（比如自动停了）—— 跟着更新按钮。 */',
        'api.events.on("audio.state.changed", (s) => {',
        '  if (s && s.playing === false && 在放 >= 0) { 在放 = -1; 画(); }',
        '});'
      ].join('\n')
    );
  }
});

/* ==== 4. 快捷输入 ============================================ */
APP_模板.push({
  id: 'quick',
  名: '快捷输入',
  一句: '点了把一段话填进输入框 —— 不发送，你自己看着改。',
  接口: ['input.set'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '想说点什么' },
    { 键: '按钮', 标签: '按钮', 类型: 'lines', 默认: [],
      说明: '一行一个，写成「按钮上写什么 | 点了填什么」。' }
  ],
  生成: function (p) {
    var 标题 = String(p.标题 || '');
    var 们 = (p.按钮 || []).map(function (x) {
      var s = String(x), i = s.indexOf('|');
      return i < 0 ? { 名: s.trim(), 话: s.trim() }
                   : { 名: s.slice(0, i).trim(), 话: s.slice(i + 1).trim() };
    }).filter(function (b) { return b.话; });
    var 头 = 标题 ? '<p class="ap-t">' + esc(标题) + '</p>' : '';
    return app外壳(标题 || '快捷输入',
      '<div class="ap" id="ap-root">' + 头 + '</div>',
      [
        'const 们 = ' + JSON.stringify(们) + ';',
        '写(' + JSON.stringify(头) + ' + 们.map((b, i) =>',
        '  "<button class=ap-btn data-i=" + i + " title=" + 安(b.话).replace(/"/g, "&quot;") + ">" +',
        '  安(b.名) + "</button>").join(""));',
        '$$("[data-i]").forEach((el) => {',
        '  el.onclick = async () => {',
        '    const b = 们[Number(el.getAttribute("data-i"))];',
        '    if (!b) return;',
        '    const 原 = el.textContent;',
        '    try {',
        '      /* **只填不发。** 这是和「场景切换」的区别：',
        '         那个是替玩家说话（等于按了发送），这个是给个起手式。 */',
        '      await api.input.set(b.话);',
        '      el.textContent = "已填入 ✓";',
        '      setTimeout(() => { el.textContent = 原; }, 1200);',
        '    } catch (e) {',
        '      el.textContent = "失败：" + String((e && e.message) || e);',
        '      setTimeout(() => { el.textContent = 原; }, 2000);',
        '    }',
        '  };',
        '});'
      ].join('\n')
    );
  }
});

/* ==== 5. 设定查询 ============================================ */
APP_模板.push({
  id: 'lore',
  名: '设定查询',
  一句: '把设定库的条目列出来，点一条展开正文 —— 玩家自己查。',
  接口: ['settingLibrary.current', 'settingLibrary.getEntry'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '📖 设定' },
    { 键: '条目', 标签: '只显示这些', 类型: 'lines', 默认: [],
      说明: '一行一个条目名（写一部分也算）。留空 = 全部列出。' },
    { 键: '上限', 标签: '最多列几条', 类型: 'text', 默认: '30' }
  ],
  /* ============================================================
     **设定查询要 AI 配合的那件事：别把设定原文抄进正文。**
     ------------------------------------------------------------
     面板会把设定条目一条条列出来给玩家点开看。
     而 AI 不知道有这块面板 —— 它经常「贴心」地把整段设定原文
     抄进正文。于是玩家连着看到两份一样的东西，正文还长得没法读。
     ============================================================ */
  格式: function (p) {
    var C = String.fromCharCode(10);
    return {
      格式标题: '应用页 · 设定查询',
      触发: 'keyword',
      格式正文: [
        '设定库里的条目，玩家能在这块面板上自己点开看。',
        '',
        '所以：**不要把设定条目的原文整段抄进正文。**',
        '需要用到某条设定的时候，用你自己的话写进剧情就行 ——',
        '该交代的信息交代到，别照抄。',
        '',
        '（抄一遍会让玩家连着看到两份一样的东西，正文也长得没法读。）'
      ].join(C)
    };
  },
  生成: function (p) {
    var 标题 = String(p.标题 || '📖 设定');
    var 要 = (p.条目 || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    var 上限 = Math.max(1, Math.min(200, parseInt(p.上限, 10) || 30));
    return app外壳(标题,
      '<div class="ap" id="ap-root"><p class="ap-mut">正在读设定库…</p></div>',
      [
        'const 要 = ' + JSON.stringify(要) + ', 上限 = ' + 上限 + ';',
        'let 全部 = [];',
        'function 名(e) { return String((e && (e.title || e.name)) || ""); }',
        'function 文(e) {',
        '  return String((e && (e.content || e.body || e.digest)) || "");',
        '}',
        'function 画() {',
        '  let 们 = 全部;',
        '  if (要.length) 们 = 们.filter((e) => 要.some((w) => 名(e).indexOf(w) >= 0));',
        '  const 总 = 们.length;',
        '  们 = 们.slice(0, 上限);',
        '  if (!们.length) {',
        '    写("<div class=ap><p class=ap-t>" + 安(' + JSON.stringify(标题) + ') + "</p>" +',
        '      "<p class=ap-mut>" + 安(要.length ? "没找到：" + 要.join("、") : "这张卡还没有设定条目") + "</p></div>");',
        '    return;',
        '  }',
        '  const 排 = 们.map((e, i) =>',
        '    "<div class=ap-li><button class=ap-btn data-i=" + i + ">" + 安(名(e) || "(无名)") + "</button>" +',
        '    "<div class=ap-body id=ab" + i + " hidden><p class=ap-mut></p></div></div>").join("");',
        '  写("<div class=ap><p class=ap-t>" + 安(' + JSON.stringify(标题) + ') +</div>".replace("</div>", "") +',
        '    (总 > 上限 ? "（共 " + 总 + " 条，只列前 " + 上限 + "）" : "") + "</p>" + 排 + "</div>");',
        '  $$("[data-i]").forEach((el) => {',
        '    el.onclick = async () => {',
        '      const i = Number(el.getAttribute("data-i"));',
        '      const 盒 = document.getElementById("ab" + i);',
        '      if (!盒) return;',
        '      if (!盒.hidden) { 盒.hidden = true; return; }',
        '      /* 正文可能是懒加载的 —— 第一次点的时候才去拿整条。 */',
        '      let 体 = 文(们[i]);',
        '      const id = 们[i] && 们[i].id;',
        '      if (!体 && id) {',
        '        try { const 全 = await api.settingLibrary.getEntry(id); 体 = 文(全); } catch (e) {}',
        '      }',
        '      盒.querySelector("p").textContent = 体 || "（这条没有正文）";',
        '      盒.hidden = false;',
        '    };',
        '  });',
        '}',
        '/* settingLibrary.current() 有的版本返回数组，有的包一层 —— 两种都认。 */',
        'try {',
        '  const lib = await api.settingLibrary.current();',
        '  全部 = Array.isArray(lib) ? lib : ((lib && (lib.entries || lib.items)) || []);',
        '} catch (e) {}',
        '画();'
      ].join('\n')
    );
  }
});

/* ==== 6. 空白 ================================================ */
APP_模板.push({
  id: 'blank',
  名: '空白页',
  一句: '一张白纸。自己想写什么写什么。',
  接口: ['（随你）'],
  字段: [
    { 键: '标题', 标签: '页面标题', 类型: 'text', 默认: '我的面板' },
    { 键: '正文', 标签: '页面内容', 类型: 'area', 默认: '',
      说明: '直接写 HTML。会用 <div class="ap" id="ap-root"> 包起来。' },
    { 键: '脚本', 标签: '要跑的脚本', 类型: 'area', 默认: '',
      进阶: true,
      说明: '可选。能直接用 api 这个变量（接口都在它身上）和 写() / 安() / $() 这几个小工具。' }
  ],
  生成: function (p) {
    var 标题 = String(p.标题 || '我的面板');
    var 正文 = String(p.正文 || '');
    var 脚本 = String(p.脚本 || '');
    return app外壳(标题,
      '<div class="ap" id="ap-root">' + 正文 + '</div>',
      脚本 || '/* 没写脚本 —— 那就只显示上面那段 HTML。 */'
    );
  }
});

/* ==== 7. 开场填写（单页）====================================== */
/* ============================================================
   **第一个「交互档」模板。** 规矩见《ElecKoi制卡器-前端与状态栏-条例》第十五条：
     ① 单页多步 —— 这里是一页填完，绝不跳转
        （宿主每个文档只发一次 frontend-ready、从不重发，一跳转就可能永久空白）
     ② 写变量：路 A `api.variables.merge` / 路 B `setVariables`（合并语义）
     ③ 开始对话：路 A `api.input.send` / 路 B `triggerSlash('/send …')`
        ✗ **不能用 generate()** —— 它只返回一段文本，不往对话里加消息（2026-10-15 实测）
     ④ 校验和加减全在客户端做完，点「创建」才写
   ============================================================ */
APP_模板.push({
  id: 'setup-single',
  名: '开场填写（单页）',
  一句: '开局让玩家填几项，点「创建」就写进变量、开始对话。',
  分类: '开场',
  路线: 'both',
  接口: ['variables.merge', 'input.send', '（路 B：setVariables / triggerSlash）'],
  字段: [
    { 键: '标题', 标签: '页面标题', 类型: 'text', 默认: '创建你的角色' },
    { 键: '项目', 标签: '要填什么', 类型: 'lines', 默认: [
      '角色.姓名 | 姓名 | 文本 | ',
      '角色.年龄 | 年龄 | 数字 | 18',
      '角色.性别 | 性别 | 选项:男,女,其他 | 男',
      '角色.难度 | 难度 | 选项:普通,困难,地狱 | 普通'
    ],
      选变量: true,
      说明: '一行一项，用竖线分隔：变量路径 | 显示名 | 类型 | 默认值。' +
        '类型支持「文本 / 数字 / 选项:A,B,C / 长文本 / 多选:A,B / 加点:A,B,C|总点数」。' +
        '**加点**是给玩家分配属性点用的（默认值那一栏写总点数，如 10），' +
        '提交时写成一串 JSON（`{"灵根":3}`）—— `主角自建` 会把它加进属性池。' +
        '（加点目前只在「开场填写（单页）」里可用。）' },
    { 键: '按钮', 标签: '按钮文字', 类型: 'text', 默认: '创建角色' },
    { 键: '开始语', 标签: '点完之后发什么', 类型: 'text', 默认: '（我的角色设定好了，开始吧）',
      说明: '这句会作为**玩家发言**发出去，用来把 AI 叫起来。' }
  ],
  格式: function (p) {
    var C = String.fromCharCode(10);
    return {
      格式标题: '应用页 · 开场填写',
      触发: 'always',
      格式正文: [
        '玩家的开局资料是**在界面里填的**，填完会直接写进变量。',
        '',
        '**不要再在正文里问一遍姓名、年龄这些。** 也别让玩家「回复数字选择」。',
        '变量里已经有了就用它 —— 拿不准就先读一次变量。'
      ].join(C)
    };
  },
  生成: function (p) {
    var 标题 = String(p.标题 || '创建你的角色');
    var 按钮 = String(p.按钮 || '创建角色');
    var 开始语 = String(p.开始语 || '（我的角色设定好了，开始吧）');
    /* 把「一行一项」解析成结构。竖线分隔，缺的用兜底。 */
    var 项 = (p.项目 || []).map(function (x) { return String(x).trim(); }).filter(Boolean).map(function (行) {
      var 段 = 行.split('|').map(function (s) { return String(s).trim(); });
      var 型 = 段[2] || '文本';
      var 选 = [];
      var m = /^选项\s*[:：]\s*(.*)$/.exec(型);
      if (m) { 选 = m[1].split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean); 型 = '选项'; }
      /* **多选**（2026-10-24）：`多选:温柔,元气` → 一排勾选框，提交时用 `、` 连起来。
         主角的性格标签就是靠它让玩家选的（变量 `主角_标签` 是顿号串）。 */
      var mm = /^多选\s*[:：]\s*(.*)$/.exec(型);
      if (mm) { 选 = mm[1].split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean); 型 = '多选'; }
      /* **加点**（2026-10-25 B15 第 2 步）：
         `加点:灵根,神识,体质|10` → 几行数字输入，总和不能超过 10，
         提交时写成 JSON 串（`{"灵根":3,"神识":2}`），由 `主角自建.初始属性` 加进属性池。
         为什么用数字输入而不是加减按钮：按钮要写一堆 DOM 绑定，
         数字输入在手机上还能直接输入，且错值一眼看得出来。 */
      var mp = /^加点\s*[:：]\s*(.*)$/.exec(型);
      if (mp) { 选 = mp[1].split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean); 型 = '加点'; }
      return { 路: 段[0] || '', 名: 段[1] || 段[0] || '（没写名）', 型: 型, 选: 选,
               默: 段[3] !== undefined ? 段[3] : (型 === '选项' && 选.length ? 选[0] : (型 === '加点' ? '10' : '')) };
    });
    return app外壳(标题,
      '<div class="ap" id="ap-root"><p class="ap-mut">正在准备表单…</p></div>',
      [
        'const 项 = ' + JSON.stringify(项) + ';',
        'const 标题 = ' + JSON.stringify(标题) + ';',
        'const 按钮文 = ' + JSON.stringify(按钮) + ';',
        'const 开始语 = ' + JSON.stringify(开始语) + ';',
        '',
        '/* ============================================================',
        '   **两条路都走。**',
        '   路 A = ElecKoi 的原生作者接口（页面里有 <meta eleckoi-author-api> 才有）',
        '   路 B = 卡里嵌的兼容层（酒馆 shim：setVariables / triggerSlash）',
        '   —— 条例第三条：目标是「让现有的卡跑起来」，不是只认一条路。',
        '   **注意**：脚本体() 在没有真接口时会 api 兜底成「假」对象，',
        '   所以不能靠 api 判断走哪条路，要直接看 window.ElecKoiReady 在不在。',
        '   ============================================================ */',
        'const 有真接口 = !!(window.ElecKoiReady && typeof window.ElecKoiReady.then === "function");',
        'async function 写变量(对象) {',
        '  if (有真接口) return api.variables.merge(对象);',
        '  if (typeof window.setVariables === "function") return window.setVariables(对象);',
        '  if (typeof window.updateVariablesWith === "function") return window.updateVariablesWith(function () { return 对象; });',
        '  throw new Error("两条路都没有 —— 写不了变量");',
        '}',
        'async function 发消息(文) {',
        '  if (有真接口) { if (api.input.append) await api.input.append(文); return api.input.send(); }',
        '  if (typeof window.triggerSlash === "function") return window.triggerSlash("/send " + 文);',
        '  throw new Error("两条路都没有 —— 发不了消息");',
        '}',
        '',
        '/* 把「角色.姓名」这种路径塞进嵌套对象。 */',
        'function 塞(盒, 路, 值) {',
        '  const 段 = String(路).split(".").filter(Boolean);',
        '  if (!段.length) return;',
        '  let cur = 盒;',
        '  for (let i = 0; i < 段.length - 1; i++) { if (!cur[段[i]] || typeof cur[段[i]] !== "object") cur[段[i]] = {}; cur = cur[段[i]]; }',
        '  cur[段[段.length - 1]] = 值;',
        '}',
        '',
        'let 完成 = false;',
        'function 画() {',
        '  写("<div class=ap><p class=ap-t>" + 安(标题) + "</p>" +',
        '     "<div id=ap-f></div>" +',
        '     "<div style=\\"margin-top:14px;display:flex;align-items:center;gap:10px\\">" +',
        '     "<button class=ap-btn id=ap-go>" + 安(按钮文) + "</button>" +',
        '     "<span class=ap-mut id=ap-hint></span></div></div>");',
        '  const f = $("#ap-f");',
        '  f.innerHTML = 项.map(function (it, i) {',
        '    const id = "ap-i" + i;',
        '    if (it.型 === "选项") {',
        '      return "<div class=ap-row><span class=ap-k>" + 安(it.名) + "</span>" +',
        '        "<select id=" + id + " style=\\"margin-left:auto\\">" + it.选.map(function (o) {',
        '          return "<option" + (String(o) === String(it.默) ? " selected" : "") + ">" + 安(o) + "</option>";',
        '        }).join("") + "</select></div>";',
        '    }',
        '    if (it.型 === "多选") {',
        '      const 已 = String(it.默 || "").split(/[、,，]/).map(function (x) { return x.trim() });',
        '      return "<div style=\\"padding:6px 0\\"><div class=ap-k style=\\"margin-bottom:6px\\">" + 安(it.名) +',
        '        "<span class=ap-mut style=\\"margin-left:6px\\">可多选</span></div><div id=" + id + " data-multi=\\"1\\">" +',
        '        it.选.map(function (o, k) {',
        '          const on = 已.indexOf(o) >= 0;',
        '          return "<label class=ap-chk style=\\"display:inline-flex;align-items:center;gap:4px;margin:0 10px 6px 0;cursor:pointer\\">" +',
        '            "<input type=checkbox value=\\"" + 安(o) + "\\"" + (on ? " checked" : "") + ">" + 安(o) + "</label>";',
        '        }).join("") + "</div></div>";',
        '    }',
        '    if (it.型 === "长文本") {',
        '      return "<div style=\\"padding:6px 0\\"><div class=ap-k style=\\"margin-bottom:4px\\">" + 安(it.名) + "</div>" +',
        '        "<textarea id=" + id + " rows=3 style=\\"width:100%;box-sizing:border-box\\">" + 安(it.默) + "</textarea></div>";',
        '    }',
        '    if (it.型 === "加点") {',
        '      const 总 = Number(it.默 || 10) || 10;',
        '      return "<div style=\\"padding:6px 0\\" data-plus=\\"" + 总 + "\\" id=" + id + ">" +',
        '        "<div class=ap-k style=\\"margin-bottom:6px\\">" + 安(it.名) +',
        '        "<span class=ap-mut style=\\"margin-left:6px\\">共 " + 总 + " 点，自己分</span></div>" +',
        '        it.选.map(function (o) {',
        '          return "<div class=ap-row><span class=ap-k style=\\"width:5em\\">" + 安(o) + "</span>" +',
        '            "<input type=number min=0 max=" + 总 + " value=0 data-pt=\\"" + 安(o) + "\\" style=\\"margin-left:auto;width:6em\\"></div>";',
        '        }).join("") +',
        '        "<div class=ap-mut>还剩 <b data-left>" + 总 + "</b> 点</div></div>";',
        '    }',
        '    return "<div class=ap-row><span class=ap-k>" + 安(it.名) + "</span>" +',
        '      "<input id=" + id + " style=\\"margin-left:auto;width:8em\\" value=\\"" + 安(it.默) + "\\"></div>";',
        '  }).join("");',
        '  /* 加点：每改一个数就重算「还剩几点」，超了标红（提交时还会再拦一次） */',
        '  Array.prototype.forEach.call(document.querySelectorAll("[data-plus]"), function (b) {',
        '    const 总 = Number(b.getAttribute("data-plus")) || 0;',
        '    const 左 = b.querySelector("[data-left]");',
        '    const 算 = function () {',
        '      let 用 = 0;',
        '      Array.prototype.forEach.call(b.querySelectorAll("input[data-pt]"), function (x) {',
        '        用 += Math.max(0, Math.floor(Number(x.value) || 0));',
        '      });',
        '      if (左) { 左.textContent = String(总 - 用); 左.style.color = (总 - 用) < 0 ? "#c0392b" : ""; }',
        '    };',
        '    b.addEventListener("input", 算); 算();',
        '  });',
        '  $("#ap-go").onclick = 提交;',
        '}',
        '',
        'async function 提交() {',
        '  if (完成) return;',
        '  const 提示 = $("#ap-hint");',
        '  const 盒 = {};',
        '  for (let i = 0; i < 项.length; i++) {',
        '    const it = 项[i];',
        '    let v = String(($("#ap-i" + i) || {}).value == null ? "" : $("#ap-i" + i).value).trim();',
        '    if (it.型 === "多选") {',
        '      const 盒2 = $("#ap-i" + i);',
        '      const 勾 = 盒2 ? Array.prototype.slice.call(盒2.querySelectorAll("input:checked")).map(function (x) { return x.value }) : [];',
        '      v = 勾.join("、");',
        '    } else if (it.型 === "数字") {',
        '      if (!/^-?\\d+(\\.\\d+)?$/.test(v)) { 提示.textContent = "「" + it.名 + "」要填数字"; 提示.className = "ap-err"; return; }',
        '      v = Number(v);',
        '    } else if (it.型 === "加点") {',
        '      /* 收成 JSON 串：`{"灵根":3,"神识":2}`；0 点的不写进去 */',
        '      const 盒点 = $("#ap-i" + i);',
        '      const 总 = Number(it.默 || 10) || 10;',
        '      let 用 = 0; const 分 = {};',
        '      if (盒点) Array.prototype.forEach.call(盒点.querySelectorAll("input[data-pt]"), function (x) {',
        '        const n = Math.max(0, Math.floor(Number(x.value) || 0));',
        '        if (n > 0) { 分[x.getAttribute("data-pt")] = n; 用 += n; }',
        '      });',
        '      if (用 > 总) { 提示.textContent = "「" + it.名 + "」只能分 " + 总 + " 点，你分了 " + 用; 提示.className = "ap-err"; return; }',
        '      v = JSON.stringify(分);',
        '    } else if (it.型 === "选项" && it.选.length && it.选.indexOf(v) < 0) {',
        '      v = it.选[0];',
        '    }',
        '    if (it.路) 塞(盒, it.路, v);',
        '  }',
        '  完成 = true;',
        '  $("#ap-go").disabled = true;',
        '  提示.className = "ap-mut"; 提示.textContent = "正在创建…";',
        '  try {',
        '    await 写变量(盒);',
        '    await 发消息(开始语);',
        '    提示.textContent = "好了 —— 开始吧。";',
        '  } catch (e) {',
        '    完成 = false; $("#ap-go").disabled = false;',
        '    提示.className = "ap-err"; 提示.textContent = "失败了：" + ((e && e.message) || e);',
        '  }',
        '}',
        '',
        '画();'
      ].join('\n')
    );
  }
});

/* ==== 8. 开场向导（多步）====================================== */
/* ============================================================
   **第二个「交互档」模板 —— 单页多步。**
   ------------------------------------------------------------
   条例第十五条那四条，一条不落：
     ① 单页多步 —— 几步都是同一份文档里的 div，只是藏起来，
        没有第二次加载（frontend-ready 每个文档只发一次、从不重发）
     ② 写变量：路 A api.variables.merge / 路 B setVariables（合并语义）
     ③ 开始对话：路 A api.input.send / 路 B triggerSlash('/send …')
        ✗ 不用 generate() —— 它只返回一段文本，不往对话里加消息（实测）
     ④ 校验、加减、下拉全在客户端做完，点最后那一步才写

   和 setup-single 两处不一样：
     · 分步 —— 带上一步 / 下一步，步骤条能点回已经走过的那几步
     · **表单骨架是生成时就写进 HTML 的** —— input 的 value 直接烤
       `{{get_message_variable::路径}}`，所以首屏一到就有值。
       setup-single 是 JS 现画表单，条例第十四条要的正是
       「别等 JS 跑完才看见东西」。
   ============================================================ */
APP_模板.push({
  id: 'setup-wizard',
  名: '开场向导（多步）',
  一句: '开局分几步问完（有上一步/下一步），最后一次写进变量、开始对话。',
  分类: '开场',
  路线: 'both',
  接口: ['variables.merge', 'input.send', '（路 B：setVariables / triggerSlash）'],
  字段: [
    { 键: '标题', 标签: '页面标题', 类型: 'text', 默认: '创建你的角色' },
    { 键: '步骤', 标签: '分几步', 类型: 'lines', 默认: [
      '基本 | 先定个名字',
      '属性 | 分配你的属性',
      '确认 | 看一眼，没问题就创建'
    ],
      进阶: true,
      说明: '一行一步：步骤名 | 这一步的说明（说明可以省）。最多 6 步。\n哪一步没配字段，它就自动列一份「已填内容」的清单 —— 当确认页用。' },
    { 键: '项目', 标签: '每一步要填什么', 类型: 'lines', 默认: [
      '基本 | 角色.姓名 | 姓名 | 文本 | ',
      '基本 | 角色.年龄 | 年龄 | 数字 | 18',
      '基本 | 角色.性别 | 性别 | 选项:男,女,其他 | 男',
      '属性 | 角色.力量 | 力量 | 数字 | 5',
      '属性 | 角色.敏捷 | 敏捷 | 数字 | 5',
      '属性 | 角色.难度 | 难度 | 选项:普通,困难,地狱 | 普通'
    ],
      选变量: true,
      说明: '一行一项，五段用竖线分隔：步骤名 | 变量路径 | 显示名 | 类型 | 默认值。\n' +
        '类型支持「文本 / 数字 / 选项:A,B,C / 长文本」。\n' +
        '步骤名可以省（省了就归到第一步）；写了个没列过的名字，会自动补一步。' },
    { 键: '按钮', 标签: '最后一步的按钮文字', 类型: 'text', 默认: '创建角色' },
    { 键: '开始语', 标签: '点完之后发什么', 类型: 'text', 默认: '（我的角色设定好了，开始吧）',
      说明: '这句会作为**玩家发言**发出去，用来把 AI 叫起来。' }
  ],
  格式: function (p) {
    var C = String.fromCharCode(10);
    return {
      格式标题: '应用页 · 开场向导',
      触发: 'always',
      格式正文: [
        '玩家的开局资料是**在界面里分几步填的**，填完点最后那一步的按钮就直接写进变量。',
        '',
        '**不要再在正文里问一遍姓名、年龄、属性这些。** 也别让玩家「回复数字选一个」。',
        '变量里已经有了就直接用 —— 拿不准就先读一次变量。'
      ].join(C)
    };
  },
  生成: function (p) {
    var 标题 = String(p.标题 || '创建你的角色');
    var 按钮 = String(p.按钮 || '创建角色');
    var 开始语 = String(p.开始语 || '（我的角色设定好了，开始吧）');

    /* ---------- 解析「分几步」 ---------- */
    var 步 = (p.步骤 || []).map(function (x) { return String(x).trim(); }).filter(Boolean)
      .map(function (行) {
        var 段 = 行.split('|').map(function (s) { return String(s).trim(); });
        return { 名: 段[0] || '', 说明: 段.slice(1).join(' | ') };
      }).slice(0, 6);

    /* ---------- 解析「每一步要填什么」 ---------- */
    var 步名表 = {};
    步.forEach(function (s, i) { 步名表[s.名] = i; });
    /* 什么才像步骤名：短、不含路径分隔符。
       这条判据是防「默认值里带了竖线」把一行拆成五段时被误当成步骤名。 */
    function 像步骤名(x) { return !!x && x.length <= 12 && !/[.\\/{}]/.test(x) }
    var 项 = [];
    (p.项目 || []).map(function (x) { return String(x).trim(); }).filter(Boolean).forEach(function (行) {
      var 段 = 行.split('|').map(function (s) { return String(s).trim(); });
      var 第步 = 0;
      if (段.length >= 5 && 步名表[段[0]] !== undefined) { 第步 = 步名表[段[0]]; 段 = 段.slice(1); }
      else if (段.length >= 5 && 像步骤名(段[0])) {
        /* 「分几步」里没写过这个名字 —— 自动补一步，别静默丢掉 */
        步.push({ 名: 段[0], 说明: '' });
        第步 = 步.length - 1;
        步名表[段[0]] = 第步;
        段 = 段.slice(1);
      }
      var 型 = 段[2] || '文本';
      var 选 = [];
      var m = /^选项\s*[:：]\s*(.*)$/.exec(型);
      if (m) { 选 = m[1].split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean); 型 = '选项'; }
      /* 多选（2026-10-24）：和单页模板同一套写法 `多选:A,B,C` */
      var mm = /^多选\s*[:：]\s*(.*)$/.exec(型);
      if (mm) { 选 = mm[1].split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean); 型 = '多选'; }
      var 默 = 段.length > 3 ? 段.slice(3).join('|') : (型 === '选项' && 选.length ? 选[0] : '');
      项.push({ 路: 段[0] || '', 名: 段[1] || 段[0] || '（没写名）', 型: 型, 选: 选, 默: 默, 步: 第步 });
    });

    if (!步.length) 步 = [{ 名: '开始', 说明: '' }];
    步.forEach(function (s, i) { if (!s.名) s.名 = '第 ' + (i + 1) + ' 步'; });
    var 每步 = 步.map(function () { return []; });
    项.forEach(function (it, i) {
      if (!(it.步 >= 0) || it.步 >= 每步.length) it.步 = 每步.length - 1;
      每步[it.步].push(i);
    });

    /* ---------- 表单骨架：生成时就写进 HTML ---------- */
    var 字段HTML = 项.map(function (it, i) {
      var id = 'ap-i' + i;
      var 宏 = '{{get_message_variable::' + it.路 + '}}';
      if (it.型 === '选项') {
        var 选们 = it.选.length ? it.选 : [it.默];
        return '<div class="ap-row"><span class="ap-k">' + esc(it.名) + '</span>' +
          '<select id="' + id + '" class="ap-in" data-预="' + esc(宏) + '">' +
          选们.map(function (o) {
            return '<option' + (String(o) === String(it.默) ? ' selected' : '') + '>' + esc(o) + '</option>';
          }).join('') + '</select></div>';
      }
      if (it.型 === '多选') {
        var 已 = String(it.默 || '').split(/[、,，]/).map(function (x) { return x.trim() });
        return '<div class="ap-fld" id="' + id + '" data-multi="1"><div class="ap-k">' + esc(it.名) +
          '<span class="ap-mut" style="margin-left:6px">可多选</span></div>' +
          '<div>' + it.选.map(function (o) {
            var on = 已.indexOf(o) >= 0;
            return '<label class="ap-chk" style="display:inline-flex;align-items:center;gap:4px;margin:0 10px 6px 0;cursor:pointer">' +
              '<input type="checkbox" value="' + esc(o) + '"' + (on ? ' checked' : '') + '>' + esc(o) + '</label>';
          }).join('') + '</div></div>';
      }
      if (it.型 === '长文本') {
        return '<div class="ap-fld"><div class="ap-k">' + esc(it.名) + '</div>' +
          '<textarea id="' + id + '" class="ap-in" rows="3">' + esc(宏) + '</textarea></div>';
      }
      return '<div class="ap-row"><span class="ap-k">' + esc(it.名) + '</span>' +
        '<input id="' + id + '" class="ap-in"' + (it.型 === '数字' ? ' inputmode="numeric"' : '') +
        ' value="' + esc(宏) + '"></div>';
    });
    /* 没配字段的那一步 = 确认页。生成时先按默认值填一遍，首屏不留空；JS 进来再换实时值。 */
    function 摘要(用默认) {
      if (!项.length) return '<p class="ap-mut">这一步没有要填的 —— 直接点下一步。</p>';
      return 项.map(function (it) {
        return '<div class="ap-row"><span class="ap-k">' + esc(it.名) + '</span>' +
          '<span class="ap-v">' + esc(用默认 ? (it.默 || '—') : '—') + '</span></div>';
      }).join('');
    }
    var 步骤HTML = 步.map(function (s, k) {
      var 组 = 每步[k] || [];
      var 身 = 组.length ? 组.map(function (i) { return 字段HTML[i]; }).join('')
        : '<div class="ap-sum" id="ap-sum-' + k + '">' + 摘要(true) + '</div>';
      return '<div class="ap-step" data-i="' + k + '"' + (k ? ' hidden' : '') + '>' +
        '<div class="ap-sh">' + esc(s.名) + '</div>' +
        (s.说明 ? '<p class="ap-mut ap-sd">' + esc(s.说明) + '</p>' : '') + 身 + '</div>';
    }).join('');
    var 片HTML = 步.map(function (s, k) {
      return '<span class="ap-chip' + (k ? '' : ' on') + '" data-k="' + k + '">' +
        (k + 1) + '. ' + esc(s.名) + '</span>';
    }).join('');
    var 正文 =
      '<style>' + [
        /* **这条不能省。** 浏览器默认的 [hidden]{display:none} 是 UA 样式，
           而下面 .ap-btn{display:inline-block} 是作者样式 —— 作者样式赢，
           于是 hidden 属性形同虚设（第 1 步的「上一步」会一直露着，截图抓到的）。 */
        '[hidden]{display:none!important}',
        '.ap-steps{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}',
        '.ap-chip{padding:2px 9px;border:1px solid #33333e;border-radius:999px;font-size:12px;color:#8b8ba3;cursor:pointer}',
        '.ap-chip.on{color:#fff;border-color:#e07a2f;background:rgba(224,122,47,.16)}',
        '.ap-chip.done{color:#c9c9da}',
        '.ap-sh{font-size:13px;color:#fff;margin:2px 0 2px}',
        '.ap-sd{margin:0 0 8px}',
        '.ap-in{margin-left:auto;min-width:8em;padding:4px 8px;border:1px solid #3c3c4a;border-radius:8px;background:#1b1b22;color:#e3e3ec;font:inherit}',
        '.ap-in:focus{outline:none;border-color:#e07a2f}',
        '.ap-fld{padding:6px 0}',
        '.ap-fld .ap-k{margin-bottom:4px}',
        '.ap-fld .ap-in{width:100%;box-sizing:border-box;margin-left:0}',
        '.ap-foot{display:flex;align-items:center;gap:10px;margin-top:12px}',
        '.ap-foot .ap-mut{margin-left:auto}'
      ].join('') + '</style>' +
      '<div class="ap" id="ap-root">' +
      '<div class="ap-t">' + esc(标题) + '</div>' +
      '<div class="ap-steps">' + 片HTML + '</div>' +
      步骤HTML +
      '<div class="ap-foot">' +
      '<button class="ap-btn" id="ap-prev"' + (步.length > 1 ? '' : ' hidden') + '>上一步</button>' +
      '<button class="ap-btn" id="ap-next">' + esc(步.length > 1 ? '下一步' : 按钮) + '</button>' +
      '<span class="ap-mut" id="ap-hint">第 1 / ' + 步.length + ' 步</span>' +
      '</div></div>';

    /* 往页面里塞 JSON 时把 < 转义掉 —— 作者的默认值里万一有收尾标签，
       整个 module 脚本会被 HTML 解析器当场截断（注释体检那条查的就是这个）。 */
    function 内嵌(x) { return JSON.stringify(x).replace(/</g, '\\u003c') }

    var 脚本 = [
      'const 项 = ' + 内嵌(项) + ';',
      'const 步 = ' + 内嵌(步) + ';',
      'const 每步 = ' + 内嵌(每步) + ';',
      'const 按钮文 = ' + 内嵌(按钮) + ';',
      'const 开始语 = ' + 内嵌(开始语) + ';',
      '',
      '/* 两条路都走（条例第三条）。**不能靠 api 判断走哪条** ——',
      '   脚本体() 在没有真接口时会把它兜底成「假」对象，会静默走错分支。 */',
      'const 有真接口 = !!(window.ElecKoiReady && typeof window.ElecKoiReady.then === "function");',
      'async function 写变量(对象) {',
      '  if (有真接口) return api.variables.merge(对象);',
      '  if (typeof window.setVariables === "function") return window.setVariables(对象);',
      '  if (typeof window.updateVariablesWith === "function") return window.updateVariablesWith(function () { return 对象; });',
      '  throw new Error("两条路都没有 —— 写不了变量");',
      '}',
      'async function 发消息(文) {',
      '  if (有真接口) { if (api.input.append) await api.input.append(文); return api.input.send(); }',
      '  if (typeof window.triggerSlash === "function") return window.triggerSlash("/send " + 文);',
      '  throw new Error("两条路都没有 —— 发不了消息");',
      '}',
      '/* 把「角色.姓名」这种路径塞进嵌套对象。 */',
      'function 塞(盒, 路, 值) {',
      '  const 段 = String(路).split(".").filter(Boolean);',
      '  if (!段.length) return;',
      '  let cur = 盒;',
      '  for (let i = 0; i < 段.length - 1; i++) { if (!cur[段[i]] || typeof cur[段[i]] !== "object") cur[段[i]] = {}; cur = cur[段[i]]; }',
      '  cur[段[段.length - 1]] = 值;',
      '}',
      'function 元素(i) { return document.getElementById("ap-i" + i) }',
      'function 值(i) {',
      '  const el = 元素(i); if (!el) return "";',
      '  /* 多选那个框是 div（一排 checkbox），`el.value` 是 undefined ——',
      '     直接读就会永远拿到空串，玩家勾了也白勾。这里单独走一条。 */',
      '  if (项[i] && 项[i].型 === "多选") {',
      '    const 勾 = Array.prototype.slice.call(el.querySelectorAll("input:checked")).map(function (x) { return x.value });',
      '    return 勾.join("、");',
      '  }',
      '  return String(el.value == null ? "" : el.value).trim();',
      '}',
      '',
      '/* ============================================================',
      '   **HTML 里烤的是变量，不是默认值 —— 这里补一次。**',
      '   ------------------------------------------------------------',
      '   生成时 input 的 value 写的是 {{get_message_variable::路径}}：',
      '     · 变量里已经有值 → 首屏就是真值（条例第十四条要的正是这个）',
      '     · 没有那个变量 / 宏没被替换 → 空、留着 {{…}}、或者 "null"',
      '   这三种都换成作者填的默认值。',
      '   ============================================================ */',
      'function 补默认() {',
      '  项.forEach(function (it, i) {',
      '    const el = 元素(i);',
      '    if (!el) return;',
      '    if (it.型 === "选项") {',
      '      const 预 = el.getAttribute("data-预") || "";',
      '      const 想 = (预 && 预.indexOf("{{") < 0 && it.选.indexOf(预) >= 0) ? 预 : String(it.默);',
      '      if (it.选.indexOf(想) >= 0) el.value = 想;',
      '      el.removeAttribute("data-预");',
      '      return;',
      '    }',
      '    if (it.型 === "多选") return;   /* 勾选状态在骨架里就烤好了，不用补 */',
      '    const v = String(el.value == null ? "" : el.value);',
      '    if (!v.trim() || v.indexOf("{{") >= 0 || v === "null" || v === "undefined") el.value = it.默;',
      '  });',
      '}',
      '',
      'function 摘要HTML() {',
      '  if (!项.length) return "<p class=ap-mut>这一步没有要填的 —— 直接点下一步。</p>";',
      '  return 项.map(function (it, i) {',
      '    return "<div class=ap-row><span class=ap-k>" + 安(it.名) + "</span>" +',
      '      "<span class=ap-v>" + 安(值(i) || "—") + "</span></div>";',
      '  }).join("");',
      '}',
      '',
      'let 当前 = 0, 最远 = 0, 完成 = false;',
      'function 画() {',
      '  const 块 = document.querySelectorAll(".ap-step");',
      '  for (let i = 0; i < 块.length; i++) {',
      '    if (i === 当前) 块[i].removeAttribute("hidden"); else 块[i].setAttribute("hidden", "");',
      '  }',
      '  const 片 = document.querySelectorAll(".ap-chip");',
      '  for (let i = 0; i < 片.length; i++) {',
      '    片[i].classList.toggle("on", i === 当前);',
      '    片[i].classList.toggle("done", i <= 最远 && i !== 当前);',
      '  }',
      '  const 上 = document.getElementById("ap-prev");',
      '  const 下 = document.getElementById("ap-next");',
      '  if (上) { 上.disabled = 完成; if (当前 === 0) 上.setAttribute("hidden", ""); else 上.removeAttribute("hidden"); }',
      '  if (下) { 下.disabled = 完成; 下.textContent = (当前 === 步.length - 1) ? 按钮文 : "下一步"; }',
      '  const 提 = document.getElementById("ap-hint");',
      '  if (提) 提.textContent = "第 " + (当前 + 1) + " / " + 步.length + " 步";',
      '  /* 没配字段的那一步是确认页 —— 清单要跟着现在的输入走 */',
      '  const 单 = document.querySelectorAll(".ap-sum");',
      '  for (let i = 0; i < 单.length; i++) 单[i].innerHTML = 摘要HTML();',
      '}',
      'function 提示(话, 是错) {',
      '  let el = document.getElementById("ap-错");',
      '  if (!el) {',
      '    el = document.createElement("div");',
      '    el.id = "ap-错";',
      '    const 根 = document.querySelector(".ap-foot");',
      '    if (根 && 根.parentNode) 根.parentNode.appendChild(el);',
      '  }',
      '  el.textContent = 话 || "";',
      '  el.className = 是错 ? "ap-err" : "ap-mut";',
      '}',
      '/* 这一步过得去吗 —— 过得去就返回空串 */',
      'function 查一步(k) {',
      '  const 组 = 每步[k] || [];',
      '  for (let j = 0; j < 组.length; j++) {',
      '    const it = 项[组[j]], v = 值(组[j]);',
      '    if (!v) return "「" + it.名 + "」还没填";',
      '    if (it.型 === "数字" && !/^-?\\d+(\\.\\d+)?$/.test(v)) return "「" + it.名 + "」要填数字";',
      '  }',
      '  return "";',
      '}',
      'function 去(k) {',
      '  if (k < 0 || k >= 步.length) return;',
      '  const 坏 = 查一步(当前);',
      '  if (k > 当前 && 坏) { 提示(坏, true); return }',
      '  if (k > 最远) 最远 = k;',
      '  当前 = k;',
      '  提示("", false);',
      '  画();',
      '}',
      'async function 提交() {',
      '  if (完成) return;',
      '  const 坏 = 查一步(当前);',
      '  if (坏) { 提示(坏, true); return }',
      '  完成 = true;',
      '  画();',
      '  提示("正在创建…", false);',
      '  const 盒 = {};',
      '  项.forEach(function (it, i) { if (it.路) 塞(盒, it.路, 值(i)) });',
      '  /* 数字字段要存成数字 —— 存字符串的话卡那边的加减会变成拼串 */',
      '  项.forEach(function (it, i) {',
      '    if (it.型 !== "数字" || !it.路) return;',
      '    const v = 值(i);',
      '    if (!/^-?\\d+(\\.\\d+)?$/.test(v)) return;',
      '    const 段 = it.路.split(".").filter(Boolean);',
      '    if (!段.length) return;',
      '    let cur = 盒;',
      '    for (let j = 0; j < 段.length - 1; j++) cur = cur[段[j]];',
      '    cur[段[段.length - 1]] = Number(v);',
      '  });',
      '  try {',
      '    await 写变量(盒);',
      '    await 发消息(开始语);',
      '    提示("好了 —— 开始吧。", false);',
      '  } catch (e) {',
      '    完成 = false;',
      '    画();',
      '    提示("失败了：" + ((e && e.message) || e), true);',
      '  }',
      '}',
      '',
      '补默认();',
      '画();',
      'const 下 = document.getElementById("ap-next");',
      'const 上 = document.getElementById("ap-prev");',
      'if (下) 下.onclick = function () { if (当前 === 步.length - 1) 提交(); else 去(当前 + 1) };',
      'if (上) 上.onclick = function () { 去(当前 - 1) };',
      'const 片 = document.querySelectorAll(".ap-chip");',
      'for (let i = 0; i < 片.length; i++) {',
      '  片[i].onclick = (function (k) {',
      '    return function () {',
      '      if (k <= 最远) 去(k);',
      '      else 提示("一步一步来 —— 先点下一步。", false);',
      '    };',
      '  })(i);',
      '}',
      '/* 回车 = 下一步（在输入框里按回车不该什么都没发生） */',
      'document.addEventListener("keydown", function (ev) {',
      '  if (ev.key !== "Enter" || ev.shiftKey) return;',
      '  const t = ev.target || {};',
      '  if (t.tagName === "TEXTAREA") return;',
      '  ev.preventDefault();',
      '  if (下) 下.click();',
      '});'
    ].join('\n');

    return app外壳(标题, 正文, 脚本);
  }
});

/* ==== 9. 进度条组（纯值档）==================================== */
/* ============================================================
   **第一个「纯值档」模板 —— 一行 JS 都没有。**
   ------------------------------------------------------------
   条例第十三条的选档判据：「只是把变量值摆出来」→ 纯值档。
   进度条看着像要算百分比，其实用 HTML 自带的 <progress> 就够了：

     <progress value="{{get_message_variable::角色.气血}}" max="100">

   宏在玩家那条路上**会真的被替换**（条例第二十八条实测过），
   所以页面一到就有值、AI 每轮更新变量它就跟着变 ——
   不用 iframe、不用事件、不用一行脚本。
   ============================================================ */
APP_模板.push({
  id: 'bars',
  名: '进度条组',
  一句: '把数值变量画成一排进度条。纯值档：零 JS，AI 一改就变。',
  接口: ['（不需要接口）'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '状态' },
    { 键: '变量', 标签: '要画哪些变量', 类型: 'lines', 默认: [],
      选变量: true,
      说明: '一行一个。想单独设上限就写「路径 | 满值 | 显示成什么」。留空 = 全都显示。' },
    { 键: '满值', 标签: '默认满值', 类型: 'text', 默认: '100',
      说明: '没在上一栏单独写上限的，用这个数当满格（比如气血上限 120 就填 120）。' }
  ],
  格式: function (p) {
    var 选 = (p.变量 || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    var C = String.fromCharCode(10);
    var 单 = 选.length
      ? 选.map(function (x) { return '- ' + String(x).split('|')[0].trim(); }).join(C)
      : '- （还没挑变量 —— 到应用页那一栏点几个）';
    return {
      格式标题: '应用页 · 进度条组',
      触发: 'always',
      格式正文: [
        '这一排进度条读的是卡里的变量。**正文里不要再报一遍这些数字。**',
        '',
        '你要做的是：**每轮回复结束时，把下面这些变量的值更新成最新。**',
        '',
        单,
        '',
        '更新用变量工具直接改值。'
      ].join(C)
    };
  },
  生成: function (p) {
    var 标题 = String(p.标题 || '状态');
    var 满 = String(p.满值 || '100').trim() || '100';
    var 项 = (p.变量 || []).map(function (x) { return String(x).trim(); }).filter(Boolean).map(function (行) {
      var 段 = 行.split('|').map(function (s) { return String(s).trim(); });
      /* ============================================================
         **两种写法都认。**
         ------------------------------------------------------------
         这一栏本来是「路径 | 满值 | 显示名」三段；
         但「选变量」面板写进去的是开局那种四段
         「路径 | 显示名 | 类型 | 默认值」——
         不认的话显示名会取到「类型」那一段，标签就变成「数字 / 文本」
         （真机上就是这么显示的，看截图才发现）。

         判据：**第三段长得像类型名**（文本/数字/选项/长文本）→ 按四段解。
         ============================================================ */
      var 是类型 = /^(文本|数字|选项|长文本)/.test(段[2] || '');
      if (段.length >= 4 && 是类型) {
        return { 路: 段[0] || '', 满: 满, 名: 段[1] || (段[0] || '').split('.').pop() };
      }
      return { 路: 段[0] || '', 满: 段[1] || 满, 名: 段[2] || (段[0] || '').split('.').pop() };
    }).filter(function (x) { return x.路 });
    var 身 = 项.length
      ? 项.map(function (it) {
        return '<div class="apb-row"><span class="apb-k">' + esc(it.名) + '</span>' +
          '<progress class="apb" value="{{get_message_variable::' + it.路 + '}}" max="' + esc(it.满) + '"></progress>' +
          '<span class="apb-v">{{get_message_variable::' + it.路 + '}}</span></div>';
      }).join('')
      : '<p class="ap-mut">还没挑变量 —— 到应用页「要画哪些变量」那栏点几个。</p>';
    return app外壳(标题,
      '<style>' + [
        '.apb-row{display:flex;align-items:center;gap:10px;padding:5px 0}',
        '.apb-k{flex:0 0 auto;min-width:4.5em;color:#a9a9c0}',
        '.apb{flex:1;height:10px;border:0;border-radius:5px;background:rgba(255,255,255,.09);appearance:none;-webkit-appearance:none}',
        '.apb::-webkit-progress-bar{background:rgba(255,255,255,.09);border-radius:5px}',
        '.apb::-webkit-progress-value{background:linear-gradient(90deg,#e07a2f,#ffb066);border-radius:5px}',
        '.apb::-moz-progress-bar{background:linear-gradient(90deg,#e07a2f,#ffb066);border-radius:5px}',
        '.apb-v{margin-left:auto;font-variant-numeric:tabular-nums;color:#fff;min-width:3em;text-align:right}'
      ].join('') + '</style>' +
      '<div class="ap"><div class="ap-t">' + esc(标题) + '</div>' + 身 + '</div>', '');
  }
});

/* ==== 10. 链接按钮（纯值档）================================== */
/* 条例第八条：超链接**必须**带 target="_blank" + rel="noopener noreferrer"，
   不带会把卡自己冲掉。外链资源（图/音/视频）不归这块管 —— 见第七条。 */
APP_模板.push({
  id: 'links',
  名: '链接按钮',
  一句: '一排能点开的网址（带外链安全标记）。只能跳网页，不能当外链资源用。',
  接口: ['（不需要接口）'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '相关链接' },
    { 键: '链接', 标签: '有哪些链接', 类型: 'lines', 默认: ['攻略站 | https://example.com'],
      说明: '一行一个：「显示成什么 | 网址」。网址不写 http 的话自动补 https。' }
  ],
  生成: function (p) {
    var 标题 = String(p.标题 || '相关链接');
    var 项 = (p.链接 || []).map(function (x) { return String(x).trim(); }).filter(Boolean).map(function (行) {
      var 段 = 行.split('|').map(function (s) { return String(s).trim(); });
      var 名 = 段[0] || 段[1] || '';
      var 址 = 段[1] || 段[0] || '';
      if (址 && !/^https?:\/\//i.test(址)) 址 = 'https://' + 址;
      return { 名: 名, 址: 址 };
    }).filter(function (x) { return x.址 });
    var 身 = 项.length
      ? '<div class="apl-box">' + 项.map(function (it) {
        return '<a class="apl" href="' + esc(it.址) + '" target="_blank" rel="noopener noreferrer">' +
          esc(it.名 || it.址) + '</a>';
      }).join('') + '</div>'
      : '<p class="ap-mut">还没写链接。</p>';
    return app外壳(标题,
      '<style>' + [
        '.apl-box{display:flex;flex-wrap:wrap;gap:8px}',
        '.apl{display:inline-block;padding:6px 12px;border:1px solid #3c3c4a;border-radius:9px;background:#22222c;color:#e3e3ec;text-decoration:none}',
        '.apl:hover{border-color:#e07a2f;background:#2c2c3a}'
      ].join('') + '</style>' +
      '<div class="ap"><div class="ap-t">' + esc(标题) + '</div>' + 身 +
      '<p class="ap-mut" style="margin:8px 0 0">点开的是系统浏览器。' +
      '图片 / 音乐 / 视频**不要**用外链（会被拦成整块错误框）—— 那些走「能内联就内联」。</p></div>', '');
  }
});

/* ==== 11. 折叠抽屉（纯值档）================================== */
/* 用户：「能藏起来当下拉条的，放在下拉条里。」
   <details> 是浏览器自带的下拉，**零 JS**，而且高度交给兼容层量（不自己写）。 */
APP_模板.push({
  id: 'fold',
  名: '折叠抽屉',
  一句: '几条能点开的抽屉（默认收起）。里面放长说明、设定、规则都行。',
  接口: ['（不需要接口）'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '说明' },
    { 键: '抽屉', 标签: '有哪些抽屉', 类型: 'lines', 默认: ['怎么用 | 在这里写这一条的正文。\n可以换行，也可以插 {{get_message_variable::角色.姓名}} 这样的变量。'],
      说明: '一行一个：「标题 | 内容」。内容里想换行就写 \\n。' },
    { 键: '首个展开', 标签: '第一个默认展开', 类型: '选项', 默认: '否', 说明: '填「是」的话第一个抽屉一进来就是开的。' }
  ],
  生成: function (p) {
    var 标题 = String(p.标题 || '说明');
    var 开 = String(p.首个展开 || '否').trim() === '是';
    var 项 = (p.抽屉 || []).map(function (x) { return String(x); }).filter(function (x) { return x.trim() }).map(function (行) {
      var i = 行.indexOf('|');
      var 名 = i >= 0 ? 行.slice(0, i).trim() : 行.trim();
      var 文 = i >= 0 ? 行.slice(i + 1).trim() : '';
      return { 名: 名, 文: 文 };
    });
    var 身 = 项.length
      ? 项.map(function (it, k) {
        /* 正文里的 \n 换成 <br>；变量宏原样留着（让宿主去替）。 */
        var 文 = esc(it.文).split('\\n').join('<br>');
        return '<details class="apd"' + (k === 0 && 开 ? ' open' : '') + '><summary>' + esc(it.名) + '</summary>' +
          '<div class="apd-b">' + 文 + '</div></details>';
      }).join('')
      : '<p class="ap-mut">还没有抽屉。</p>';
    return app外壳(标题,
      '<style>' + [
        '.apd{border:1px solid #33333e;border-radius:10px;margin:0 0 8px;background:rgba(255,255,255,.02)}',
        '.apd>summary{padding:7px 12px;cursor:pointer;color:#c9c9da;list-style:none}',
        '.apd>summary::-webkit-details-marker{display:none}',
        '.apd>summary::before{content:"▸ ";color:#e07a2f}',
        '.apd[open]>summary::before{content:"▾ "}',
        '.apd-b{padding:2px 12px 10px;color:#c9c9da;line-height:1.7}'
      ].join('') + '</style>' +
      '<div class="ap"><div class="ap-t">' + esc(标题) + '</div>' + 身 + '</div>', '');
  }
});

/* ==== 12. 图集（纯值档）====================================== */
/* 条例第七条：小图内联成 data URL，大图给外链 + 提示「可能看不到」。
   第十六条③：**每张图都要 onerror 兜底** —— 一个资源挂了不该把整块界面变成错误框。 */
APP_模板.push({
  id: 'gallery',
 名: '图集',
  一句: '几张图排成一行（小图建议内联成 data URL，外链有被拦的风险）。',
  接口: ['（不需要接口）'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '图集' },
    { 键: '图片', 标签: '有哪些图', 类型: 'lines', 默认: [],
      说明: '一行一个：「图片地址 | 说明」。地址可以是 data:image/... （内联，推荐）或 https 外链（可能被拦）。' },
    { 键: '宽度', 标签: '每张多宽', 类型: 'text', 默认: '140', 说明: '像素数，比如 140。' }
  ],
  生成: function (p) {
    var 标题 = String(p.标题 || '图集');
    var 宽 = String(p.宽度 || '140').replace(/[^\d]/g, '') || '140';
    var 项 = (p.图片 || []).map(function (x) { return String(x).trim(); }).filter(Boolean).map(function (行) {
      var 段 = 行.split('|').map(function (s) { return String(s).trim(); });
      return { 址: 段[0] || '', 说: 段[1] || '' };
    }).filter(function (x) { return x.址 });
    var 身 = 项.length
      ? '<div class="apg-row">' + 项.map(function (it, k) {
        return '<figure class="apg"><img src="' + esc(it.址) + '" alt="' + esc(it.说) + '" ' +
          'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'">' +
          '<figcaption style="display:none">图 ' + (k + 1) + ' 没加载出来' +
          (it.说 ? '（' + esc(it.说) + '）' : '') + '</figcaption>' +
          (it.说 ? '<div class="apg-c">' + esc(it.说) + '</div>' : '') + '</figure>';
      }).join('') + '</div>'
      : '<p class="ap-mut">还没加图 —— 建议先把小图压到 300KB 以内、转成 data URL 再贴进来。</p>';
    return app外壳(标题,
      '<style>' + [
        '.apg-row{display:flex;flex-wrap:wrap;gap:10px}',
        '.apg{margin:0;width:' + 宽 + 'px}',
        '.apg img{width:100%;border-radius:8px;display:block;background:#22222c}',
        '.apg-c{font-size:12px;color:#8b8ba3;margin-top:4px}'
      ].join('') + '</style>' +
      '<div class="ap"><div class="ap-t">' + esc(标题) + '</div>' + 身 + '</div>', '');
  }
});

/* ============================================================
   **选变量：开局模板点一下就填**
   ------------------------------------------------------------
   用户：「开局的前端要能选择变量」。

   原来「要填什么」那一栏得自己手打：

     角色.姓名 | 姓名 | 文本 | 18

   路径背错一个字，变量就写不进去 —— **而且不报错**，玩家填完
   什么也没发生。所以照正则页那套「点一下就填」的规矩来：
   把变量页那棵树按组列出来，点一下自动拼成一行加进去，再点一下拿掉；
   类型和默认值都跟着变量自己的设置走。
   ============================================================ */
function app变量表() {
  var 果 = [];
  try {
    var 们 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
    var 对 = (typeof VARS !== 'undefined' && VARS && VARS.objects) ? VARS.objects : [];
    var 组名 = {};
    对.forEach(function (o) { if (o && o.id) 组名[o.id] = String(o.name || '') });
    们.forEach(function (v) {
      if (!v || v.enabled === false) return;
      var 名 = String(v.title || '').trim();
      if (!名) return;
      var 组 = 组名[v.objectId] || '';
      var 路 = authorVariablePath(名, v.objectId, 对, '.');
      if (!路) return;
      var 型 = v.type === 'number' ? '数字' : (v.type === 'boolean' ? '选项:是,否' : '文本');
      var 默 = (v.defaultValue == null) ? '' : String(v.defaultValue);
      if (型 === '选项:是,否') 默 = (/^(false|0|否)$/i.test(默) ? '否' : '是');
      果.push({ 路: 路, 短: 名, 组: 组, 型: 型, 默: 默 });
    });
  } catch (e) {}
  return 果;
}
/* 这一步/这一栏现在有哪几行 —— 用来判断「加过没有」 */
function app选变量有(值) {
  var 有 = {};
  app行转列(app列转行(值)).forEach(function (x) {
    var 段 = String(x).split('|').map(function (s) { return String(s).trim() });
    var 路 = 段.length >= 5 ? 段[1] : 段[0];
    if (路) 有[路] = true;
  });
  return 有;
}
function app选变量面板(i, f, 值) {
  var 表 = app变量表();
  var 有 = app选变量有(值);
  var 步名 = [];
  try {
    var it = APPS.items[i] || {};
    var 步文 = app列转行((it.参数 || {})['步骤'] || []);
    if (步文) 步名 = 步文.split('\n').map(function (x) { return String(x).split('|')[0].trim() }).filter(Boolean);
  } catch (e) {}
  var h = '<div class="rslot apvsel">';
  h += '<div class="rslot-h">从变量表挑' +
    '<span>点一下加进「' + esc(f.标签) + '」，再点一下拿掉 —— 不用手打路径，类型和默认值自动跟着变量走。</span></div>';
  if (步名.length) {
    h += '<div class="rslot-row"><label class="apv-step">加到哪一步 <select data-ap-vstep="' + i + '">' +
      步名.map(function (n, k) { return '<option value="' + esc(n) + '"' + (k ? '' : ' selected') + '>' + esc(n) + '</option>' }).join('') +
      '</select></label><i class="rslot-none">第 2 步起会自动拼「步骤名 | 路径 | 显示名 | 类型 | 默认值」</i></div>';
  }
  if (!表.length) {
    h += '<div class="rslot-row"><i class="rslot-none">这张卡还没有变量 —— 去「变量」那页建几个，回来点它们</i></div>';
  } else {
    var 组们 = {};
    表.forEach(function (x) { var g = x.组 || '（没分组）'; (组们[g] = 组们[g] || []).push(x) });
    Object.keys(组们).forEach(function (g) {
      h += '<div class="apv-g"><b>' + esc(g) + '</b><div class="rslot-chips">' +
        组们[g].map(function (x) {
          return '<button class="rslot-chip' + (有[x.路] ? ' on' : '') + '"' +
            ' data-ap-vchip="' + i + '|' + esc(f.键) + '|' + esc(x.路) + '|' + esc(x.短) + '|' + esc(x.型) + '|' + esc(x.默) + '"' +
            ' title="' + (有[x.路] ? '点一下拿掉' : esc(x.型 + '，默认 ' + (x.默 || '（空）'))) + '">' +
            esc(x.短) + '<i>' + esc(x.型.replace(/^选项:/, '')) + '</i></button>';
        }).join('') + '</div></div>';
    });
  }
  h += '</div>';
  return h;
}

/* ------------------------------------------------------------
   生成
   ------------------------------------------------------------ */
/* ============================================================
   **手写的优先。**
   ------------------------------------------------------------
   详细模式下作者能直接改页面代码（那一整段 HTML）。
   改过之后 item.手写 就是字符串 —— 这时候**不再从模板生成**，
   否则他一改参数、那段代码就被模板盖掉了（等于白改）。

   想回到模板：点「从模板重新生成」，把手写清掉。
   ============================================================ */
function app手写了(item) {
  return !!(item && typeof item.手写 === 'string' && item.手写.trim());
}
function app生成(item) {
  if (app手写了(item)) return String(item.手写);
  var t = app模板(item && item.模板);
  if (!t || typeof t.生成 !== 'function') return '';
  try { return String(t.生成(app参数(item)) || ''); }
  catch (e) { return ''; }
}
/* 生成时出错了没有 —— 出错了就别让作者导进卡里。
   手写的不算错 —— 那是他自己写的，哪怕写坏了他也看得见。 */
function app生成错了(item) {
  if (app手写了(item)) return '';
  var t = app模板(item && item.模板);
  if (!t || typeof t.生成 !== 'function') return '模板不认识';
  try { t.生成(app参数(item)); return ''; }
  catch (e) { return String((e && e.message) || e); }
}
/* 详细模式那个框里显示什么：手写的就用他的，没有就现生成一份给他改。 */
function app代码框内容(item) {
  return app手写了(item) ? String(item.手写) : app生成(item);
}

/* 预览用的假变量：照变量页那棵树，做成 ElecKoi 那边的嵌套样子。
   **用真名字** —— 作者一眼就知道自己写的路径对不对。 */
function app假变量() {
  var 状态 = (typeof 当前变量状态 === 'function') ? 当前变量状态() : null;
  if (状态 && typeof 状态 === 'object' && Object.keys(状态).length) return 状态;
  return { 示例组: { 示例变量: 42 } };
}
/* 预览用的假设定条目。 */
function app假条目() {
  var 果 = [];
  try {
    var 们 = (typeof ENTRIES !== 'undefined' && Array.isArray(ENTRIES)) ? ENTRIES : [];
    们.slice(0, 8).forEach(function (e) {
      果.push({ id: e.id, title: e.title || e.short || '(无名)', content: e.digest || e.body || '' });
    });
  } catch (e) {}
  if (!果.length) 果 = [
    { id: 'x1', title: '示例条目一', content: '这是预览用的假正文。' },
    { id: 'x2', title: '示例条目二', content: '真进到卡里的时候，这里显示的是设定库里的真内容。' }
  ];
  return { entries: 果 };
}

/* 预览专用：在 <body> 后面塞一段假数据，好让页面在工作室里也能跑起来。 */
/* ============================================================
   **预览里把变量宏换成假值。**
   ------------------------------------------------------------
   纯值档（进度条组、折叠抽屉、数值行…）读的是

     {{get_message_variable::角色.气血}}

   而这个宏是**宿主**在玩家那条路上替换的 —— 工作室预览里没有宿主。
   不换的话作者看到的是一串 `{{…}}` 原文、进度条也是空的，
   等于没有预览（和「自定义正则的 $1 要先换掉」同一条道理）。

   取不到的变量给 0：进度条要一个数，文字场合看着也不像坏了。
   ============================================================ */
function app替宏(文) {
  var 假 = {};
  try { 假 = app假变量() } catch (e) {}
  var 取 = function (路) {
    var 段 = String(路 || '').trim().split('.').filter(Boolean);
    var cur = 假;
    for (var i = 0; i < 段.length; i++) {
      if (cur == null || typeof cur !== 'object') return undefined;
      if (cur[段[i]] === undefined && i === 0 && /^(stat_data|变量|variables)$/.test(段[0])) continue;
      /* 顶层名字对不上时，退一步按**叶子名**找一遍（样本卡的变量常挂在组里） */
      if (i === 段.length - 1 && cur[段[i]] === undefined) {
        const leaf = 段[i];
        const 找叶 = function (o) { if (!o || typeof o !== 'object') return undefined; if (o[leaf] !== undefined) return o[leaf]; for (const k of Object.keys(o)) { const r = 找叶(o[k]); if (r !== undefined) return r } return undefined };
        if (找叶(假) !== undefined) return 找叶(假);
      }
      cur = cur[段[i]];
    }
    return cur;
  };
  return String(文 == null ? '' : 文).replace(
    /\{\{\s*(?:get|format)_message_variable\s*::\s*([^}]+?)\s*\}\}/g,
    function (m, 路) {
      var v = 取(路);
      if (v === undefined || v === null) return '0';
      if (typeof v === 'object') return JSON.stringify(v);
      return String(v);
    }
  );
}

function app加假数据(html) {
  var 垫 = '<script>window.__预览变量=' + JSON.stringify(app假变量()) +
    ';window.__预览条目=' + JSON.stringify(app假条目()) + ';<' + '/script>';
  return String(html).replace('<body>', '<body>' + 垫);
}

/* ------------------------------------------------------------
   导出成正则
   ------------------------------------------------------------ */
/* 围栏写法：$& 是「匹配到的原文」—— 页面接在消息后面，不替掉消息。 */
function app出替换(html) {
  return '$&' + '\n\n' + '```html' + '\n' + html + '\n' + '```';
}

function app出规则(item) {
  var t = app模板(item && item.模板);
  var 文 = app生成(item);
  var 标题 = String(item && item.标题 || '').trim() || (t ? t.名 : '应用页');
  /* ============================================================
     **两种形状：自己写的原文 vs 生成的页面。**
     ------------------------------------------------------------
     ① 面板类模板（状态面板/场景切换/…）：`生成()` 吐的是一整张页面，
        所以包成围栏块、接在消息后面（`$&` 是匹配到的原文），
        查找式固定成「整条消息」。
     ② `自定义正则`（模板上标了 原样: true）：作者**直接写替换文本**，
        查找式也是他自己填的 —— 一个字都不要动他的。

        （硬套 ① 的话，他写的那条会被再包一层围栏，
          而且查找式被换成「整条消息」—— 等于两条都不对。）
     ============================================================ */
  var 原样 = !!(t && t.原样);
  var 查 = 原样 ? String(app参数(item).查找式 || '').trim() : '/^[\\s\\S]*$/';
  if (原样 && !查) 查 = '/^[\\s\\S]*$/';
  return {
    id: 'ap-' + (item.id || 'x'),
    name: '应用页 · ' + 标题,
    pattern: 查,
    replacement: 原样 ? 文 : app出替换(文),
    targets: ['UserInput', 'AiOutput'],
    enabled: item.开 !== false,
    /* **只在显示时改。** 发给 AI 的历史还是干净原文 ——
       不然每轮都把这个页面的 HTML 喂回去，上下文几轮就爆了。 */
    displayOnly: true,
    promptOnly: false,
    runOnEdit: true,
    /* 排在最后 —— 让别的正则先跑完，页面接在最终结果后面。 */
    order: 原样 ? 500 : 900,
    /* **这个标记有两处用处。**
       ① regex.js 的 带格式的规则() 拿它把这条**剔出去** ——
          这一条的格式规定由应用自己带着，两边都算的话总表里会出现两遍；
       ② 正则页那张卡片看到它就显示「这条是应用页来的」。 */
    fromApp: item.id
  };
}

/* 导出第 i 条。已经有同 id 的规则就**就地替换**，不会越导越多。 */
function app导出(i, 静默, 仅生成) {
  var item = APPS.items[i];
  if (!item) return false;
  var 错 = app生成错了(item);
  if (错) { if (!静默) alert('这个模板生成失败了，先修好再导出：\n\n' + 错); return false; }
  var 规 = app出规则(item);
  if (typeof 正则改动前 === 'function') 正则改动前();
  var 位 = -1;
  for (var k = 0; k < REGEX_RULES.length; k++) {
    if (REGEX_RULES[k] && (REGEX_RULES[k].id === 规.id || REGEX_RULES[k].fromApp === item.id)) { 位 = k; break; }
  }
  if (位 >= 0) REGEX_RULES[位] = Object.assign({}, REGEX_RULES[位], 规);
  else REGEX_RULES.push(规);
  item.规则id = 规.id;
  if (仅生成) return true;
  if (typeof STORE.saveRegex === 'function') STORE.saveRegex();
  STORE.saveApps();
  /* ============================================================
     **导出之后要把设定库那条也对一遍。**
     ------------------------------------------------------------
     这一条应用可能带着一节格式规定（状态面板/场景切换/设定查询都有），
     而「谁要进那条」是按 带格式的应用() 算的 —— 它看的是**应用开没开**。
     导出的时候作者可能刚把「开」打开，那这一节就该进去。
     ============================================================ */
  if (typeof 安排同步格式 === 'function') 安排同步格式();
  else if (typeof 同步格式条目 === 'function') 同步格式条目();

  return true;
}
function app撤回(i) {
  var item = APPS.items && APPS.items[i];
  if (!item) return Promise.resolve({ok:false,因为:'应用不存在',stale:true});
  var id = item.id, 来源 = 应用来源;
  var 规范规则id = (id === undefined || id === null) ? null : 'ap-' + id;

  /* 离线仍按原样撤掉本地规则；连服务器的撤回还要等回执。 */
  function 本地撤回() {
    if (typeof 正则改动前 === 'function') 正则改动前();
    if (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) {
      var 本地基项 = (typeof 应用自动盘项 === 'function') ? 应用自动盘项(来源,id) : null;
      var 本地基规 = 本地基项 ? 取盘基规则(本地基项) : null;
      var 本地命中 = 同源命中(REGEX_RULES,item,本地基项,本地基规);
      if (本地命中.length) {
        for (var k = REGEX_RULES.length - 1; k >= 0; k--) {
          var r = REGEX_RULES[k];
          if (!同源行(r,item,本地基项,本地基规)) continue;
          if (本地基规 ? 应用自动同(r,本地基规) : true) REGEX_RULES.splice(k,1);
        }
      }
    }
    if (Object.prototype.hasOwnProperty.call(item, '规则id')) item.规则id = '';
    else delete item.规则id;
    if (typeof STORE.saveRegex === 'function') STORE.saveRegex();
    STORE.saveApps();
    if (typeof 安排同步格式 === 'function') 安排同步格式();
  }

  if (!STORE.live) {
    try { 本地撤回(); }
    catch (e) { return Promise.resolve({ok:false,因为:String((e && e.message) || e || '离线撤回失败'),stale:true}); }
    return Promise.resolve({ok:true,因为:'离线已撤回',stale:false});
  }
  if (!来源 || !当前应用来源(来源)) return Promise.resolve({ok:false,因为:'当前应用来源已切换',stale:true});
  if (id === undefined || id === null) return Promise.resolve({ok:false,因为:'应用缺少编号',stale:true});

  /* 单项抑制：只停这个效果的待发计时；已发出的保存让它回来合并，但不再重排。 */
  var 态 = 应用自动状态(来源);
  var 计时 = 态.计时.get(id);
  if (计时) { clearTimeout(计时); 态.计时.delete(id); }
  var 在途 = 态.在途.get(id);
  if (在途) {
    if (!在途.已发) 态.在途.delete(id);
    在途.已发 = false;
  }

  function 无显式来源(行) {
    return !!(行 && (行.fromApp === undefined || 行.fromApp === null || 行.fromApp === ''));
  }

  function 规则确属应用(行, 基项) {
    if (!行) return false;
    if (!无显式来源(行)) return 行.fromApp === id;
    return !!(规范规则id && 基项 && 基项.规则id === 规范规则id && 行.id === 规范规则id);
  }

  function 同源行(行, 项, 基项, 基规) {
    if (!行) return false;
    if (!无显式来源(行)) return 行.fromApp === id;
    return !!(基项 && 基规 && 规则确属应用(行, 基项) && 应用自动同(行, 基规));
  }

  function 规则标记(行) {
    return (行 && 行.id !== undefined && 行.id !== null && 行.id !== '') ? String(行.id) : '（无编号）';
  }

  function 报规则冲突(命中, 动作) {
    var 号 = [], 重复 = false;
    for (var k = 0; k < 命中.length; k++) {
      var 标 = 规则标记(命中[k]);
      if (号.indexOf(标) >= 0) 重复 = true;
      号.push(标);
    }
    throw Error((重复 ? '应用效果规则重复' : '应用效果规则存在冲突') + '（' + 号.join('、') + '），' + 动作);
  }

  function 同源命中(列表, 项, 基项, 基规) {
    var 命中 = [];
    if (Array.isArray(列表)) {
      for (var k = 0; k < 列表.length; k++) {
        if (同源行(列表[k], 项, 基项, 基规)) 命中.push(列表[k]);
      }
    }
    if (命中.length > 1) 报规则冲突(命中, '无法安全撤回');
    return 命中;
  }

  function 盘规则唯一(列表, 基项) {
    var 命中 = [];
    if (Array.isArray(列表)) {
      for (var k = 0; k < 列表.length; k++) {
        if (规则确属应用(列表[k], 基项)) 命中.push(列表[k]);
      }
    }
    if (命中.length > 1) 报规则冲突(命中, '无法安全确定撤回基线');
    return 命中[0] || null;
  }

  function 取盘基规则(基项) {
    var 盘列 = (typeof STORE !== 'undefined' && STORE && Array.isArray(STORE.正则盘规则)) ? STORE.正则盘规则 : null;
    var 盘规 = 盘列 ? 盘规则唯一(盘列, 基项) : null;
    if (盘规) return 应用自动深拷贝(盘规);
    if (typeof 应用自动基规则 === 'function') {
      var 备选 = 应用自动基规则(基项,id);
      if (备选 && 规则确属应用(备选, 基项)) return 应用自动深拷贝(备选);
    }
    return null;
  }

  var 载入 = 应用自动等载入(来源);
  return 应用自动排队(来源, function () {
    return 载入.then(function (可发) {
      if (!可发 || !STORE.live || !当前应用来源(来源)) return {ok:false,因为:'当前应用来源已切换',stale:true};
      var 当前项 = null;
      for (var k = 0; k < (APPS.items || []).length; k++) if (APPS.items[k] && APPS.items[k].id === id) { 当前项 = APPS.items[k]; break; }
      if (!当前项) return {ok:false,因为:'应用不存在',stale:true};
      if (typeof STORE !== 'undefined' && STORE.应用已读回来 === false) throw Error('页面效果尚未读回，不能确认效果基线');
      if (typeof STORE !== 'undefined' && STORE.正则已读回来 === false) throw Error('正则尚未读回，效果基线未知');

      var 快照 = 应用自动深拷贝(当前项);
      var 基项 = 应用自动盘项(来源,id);
      var 基规 = 取盘基规则(基项);
      var 起始规 = null;
      if (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) {
        var 起始命中 = 同源命中(REGEX_RULES,快照,基项,基规);
        if (起始命中.length) 起始规 = 应用自动深拷贝(起始命中[0]);
      }

      return STORE.post('/api/apps/effect',{action:'withdraw',item:{id:id},baseItem:基项,baseRule:基规,project:来源.工程,vault:来源.仓}).then(function (d) {
        if (!当前应用来源(来源)) return {ok:false,因为:'当前应用来源已切换',stale:true};
        if (!d || d.ok === false || d.local) throw Error((d && d.error) || '效果未确认撤回');
        if (d.project !== undefined && d.project !== 来源.工程) throw Error('服务端工程已切换，请重新打开当前工程。');
        if (d.vault !== undefined && d.vault !== 来源.仓) throw Error('服务端仓已切换，请重新打开当前工程。');
        if (!d.item || (d.item.id !== undefined && d.item.id !== id)) throw Error('服务端没有返回已确认的撤回效果');
        if (d.rule) throw Error('服务端没有确认撤回效果规则');
        if (!d.apps || !Array.isArray(d.apps.items)) throw Error('服务端没有返回完整应用列表');
        if (!应用自动同(应用自动盘项(来源,id),基项)) throw Error('效果基线已经更新，请重新读取后再试。');

        var 回执项 = 应用自动深拷贝(d.item);
        if (回执项.id === undefined) 回执项.id = id;
        var 合入前有规则id = Object.prototype.hasOwnProperty.call(当前项,'规则id');
        var 合入前规则id = 当前项.规则id;
        var 规则id稍后改过 = 合入前有规则id !== Object.prototype.hasOwnProperty.call(快照,'规则id') ||
          !应用自动同(合入前规则id,快照.规则id);
        应用自动合入应用(来源,id,快照,回执项,null,d.apps);

        var 保留规 = null;
        if (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) {
          var 当前命中 = 同源命中(REGEX_RULES,快照,基项,基规);
          if (当前命中.length) {
            var 规行 = 当前命中[0];
            var 仍是基线 = 基规 ? 应用自动同(规行,基规) : (起始规 ? 应用自动同(规行,起始规) : false);
            if (!仍是基线) 保留规 = 应用自动深拷贝(规行);
          }
          for (var x = REGEX_RULES.length - 1; x >= 0; x--) {
            var 旧规 = REGEX_RULES[x];
            if (!同源行(旧规,快照,基项,基规)) continue;
            if (基规 ? 应用自动同(旧规,基规) : (起始规 ? 应用自动同(旧规,起始规) : false)) REGEX_RULES.splice(x,1);
          }
        }

        if (typeof STORE !== 'undefined' && Array.isArray(STORE.正则盘规则) && 基规) {
          var 现盘规 = 盘规则唯一(STORE.正则盘规则, 基项);
          if (现盘规 && 应用自动同(现盘规,基规)) {
            var 新盘规 = [];
            for (var y = 0; y < STORE.正则盘规则.length; y++) {
              var 盘行 = STORE.正则盘规则[y];
              if (盘行 && 同源行(盘行,基项,基项,基规) && 应用自动同(盘行,基规)) continue;
              新盘规.push(盘行);
            }
            STORE.正则盘规则 = 新盘规;
          }
        }

        var 现项 = null;
        for (var n = 0; n < (APPS.items || []).length; n++) if (APPS.items[n] && APPS.items[n].id === id) { 现项 = APPS.items[n]; break; }
        if (现项) {
          if (规则id稍后改过) {
            if (合入前有规则id) 现项.规则id = 合入前规则id;
            else delete 现项.规则id;
          } else if (Object.prototype.hasOwnProperty.call(d.item, '规则id')) {
            if (d.item.规则id === undefined) delete 现项.规则id;
            else 现项.规则id = d.item.规则id;
          } else {
            delete 现项.规则id;
          }
        }

        应用自动更新版本(来源,d.revision);
        应用自动清错(来源,id);
        应用自动刷新待存(来源);
        if (typeof 安排同步格式 === 'function') 安排同步格式();
        else if (typeof 同步格式条目 === 'function') 同步格式条目();
        return {ok:true,因为:保留规 ? '已撤回，保留了后续改动' : '已撤回',stale:false};
      });
    });
  }).catch(function (e) {
    var 文 = String((e && e.message) || e || '效果未确认撤回');
    if (当前应用来源(来源)) {
      应用自动刷新待存(来源);
      应用自动报错(来源,id,e);
    }
    return {ok:false,因为:文,stale:!(来源 && 当前应用来源(来源)) || /基线|读回|切换|工程|仓/.test(文)};
  });
}
/* 这条导出了没有 —— 界面要显示状态。 */
function app已导出(item) {
  for (var k = 0; k < REGEX_RULES.length; k++) {
    var r = REGEX_RULES[k];
    if (r && (r.fromApp === item.id || r.id === 'ap-' + item.id)) return true;
  }
  return false;
}

/* 参数里那些「一行一条」的框，转成数组存。 */
function app行转列(文) {
  return String(文 || '').split('\n')
    .map(function (x) { return x.trim(); })
    .filter(function (x) { return x.length > 0; });
}
function app列转行(列) {
  return (Array.isArray(列) ? 列 : []).join('\n');
}

/* 表单里改一个参数。 */
function app改参(i, 键, 值) {
  var item = APPS.items[i];
  if (!item) return;
  if (!item.参数) item.参数 = {};
  item.参数[键] = 值;
  STORE.saveApps();
}

/* ------------------------------------------------------------
   界面
   ------------------------------------------------------------ */
/* 预览只在「内容真变了」时才重载 iframe ——
   不然每敲一个字整块重画，光标都会跳。 */
var APP_预览签 = '';

function app字段控件(i, f, 值) {
  var 名 = 'data-ap-f="' + i + ':' + f.键 + '"';
  var 控;
  if (f.类型 === 'lines' || f.类型 === 'area') {
    var rows = f.类型 === 'area' ? 8 : Math.max(3, Math.min(10, app列转行(值).split('\n').length + 1));
    var 文 = f.类型 === 'area' ? String(值 == null ? '' : 值) : app列转行(值);
    控 = '<textarea class="apf-box" rows="' + rows + '" ' + 名 + ' placeholder="' +
      esc(f.说明 || '') + '">' + esc(文) + '</textarea>';
  } else {
    控 = '<input class="apf-in" ' + 名 + ' value="' + esc(值 == null ? '' : 值) + '" placeholder="' +
      esc(f.说明 || '') + '">';
  }
  /* ============================================================
     **选变量的字段：上面给「点一下」的，原文那一串收进下拉条里。**
     ------------------------------------------------------------
     用户：「开局的前端要能选择变量」「ui 要简洁，能藏起来当下拉条的
     放在下拉条里」。默认一眼看到的就是「点哪几个变量」。
     ============================================================ */
  if (f.选变量) {
    var 几行 = app行转列(app列转行(值)).filter(function (x) { return String(x).trim() }).length;
    return app选变量面板(i, f, 值) +
      '<details class="apf-adv"><summary>手动改这 ' + 几行 + ' 行（一般不用动）</summary>' + 控 + '</details>';
  }
  return 控;
}

function app列表项(item, i) {
  var t = app模板(item && item.模板);
  var 导了 = app已导出(item);
  var 标 = String(item.标题 || '').trim() || (t ? t.名 : '未命名');
  var 目标 = esc(String(item && item.id != null ? item.id : ''));
  var 当前 = i === APPS_选;
  var h = '<button type="button" class="apcard' + (当前 ? ' on' : '') + '"' +
    ' data-ap-pick="' + i + '" data-ap-target-id="' + 目标 + '"' +
    ' aria-pressed="' + (当前 ? 'true' : 'false') + '"' +
    ' title="' + esc(当前 ? '当前项' : '选择此项') + '">';
  h += '<div class="apcard-head">';
  h += '<span class="rord">' + (i + 1) + '</span>';
  h += '<b class="apcard-name">' + esc(标) + '</b>';
  h += '<span class="apcard-tag">' + esc(t ? t.名 : '?') + '</span>';
  h += '<span class="apcard-dot ' + (导了 ? 'ok' : '') + '" title="' +
    (导了 ? '已经写进卡里了' : '还没导出') + '">' + (导了 ? '已进卡' : '未导出') + '</span>';
  h += '</div></button>';
  return h;
}

/* ============================================================
   **卡里的变量，带上分组路径。**
   ------------------------------------------------------------
   状态面板要的是「照变量页那棵树写全（如 灯光/灯油）」——
   所以这儿拼成「组名/变量名」；没分组的就只有变量名。
   ============================================================ */
function app变量路径() {
  var 果 = [];
  try {
    var 们 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
    var 对 = (typeof VARS !== 'undefined' && VARS && VARS.objects) ? VARS.objects : [];
    var 组名 = {};
    对.forEach(function (o) { if (o && o.id) 组名[o.id] = String(o.name || '') });
    们.forEach(function (v) {
      if (!v || !String(v.title || '').trim() || v.enabled === false) return;
      var 组 = 组名[v.objectId] || '';
      var 路 = authorVariablePath(String(v.title), v.objectId, 对, '/');
      if (!路) return;
      果.push({ 路: 路, 组: 组 });
    });
  } catch (e) {}
  return 果;
}

/* ============================================================
   **点一下就填 —— 变量 / 条目不用手打。**
   ------------------------------------------------------------
   用户：「应用页⋯⋯也没办法像正则简单模式一样，直接添加变量等词条。」

   正则页简单模式里那些槽位是**点卡里的东西**填的（占位面板），
   而应用页这边原来是个光秃秃的多行框 —— 要作者自己去变量页
   把路径背下来（「灯光/灯油」），背错一个字面板就是空的，而且不报错。

   现在同一个规矩：列出来、点一下加进去、再点一下拿掉。
   **只对「变量 / 条目」这种有语义的多行框生效** ——
   按钮、曲目那种自由文本不掺和（那儿本来就该自己写）。
   ============================================================ */
function app芯片(i, f, 值) {
  var 是变 = /变量/.test(String(f.键 || ''));
  var 是条 = /条目|设定/.test(String(f.键 || ''));
  if (f.类型 !== 'lines' || (!是变 && !是条)) return '';
  var 们 = [];
  try {
    们 = 是变 ? app变量路径() : ((typeof 卡里词条 === 'function') ? 卡里词条() : []);
  } catch (e) { 们 = [] }
  var 有 = {};
  app行转列(app列转行(值)).forEach(function (x) { 有[x] = true });
  var h = '<div class="rslot">';
  h += '<div class="rslot-h">' + (是变 ? '卡里的变量' : '卡里的设定条目') +
    '<span>点一下加进上面的框，再点一下拿掉 —— 不用手打。</span></div>';
  if (!们.length) {
    h += '<div class="rslot-row"><i class="rslot-none">这张卡还没有' + (是变 ? '变量' : '设定条目') +
      ' —— 去「' + (是变 ? '变量' : '设定库') + '」那页建一个，回来点它</i></div>';
  } else {
    h += '<div class="rslot-chips">';
    们.slice(0, 30).forEach(function (x) {
      var 名 = 是变 ? String(x.路 || '') : String(x.title || '');
      if (!名) return;
      h += '<button class="rslot-chip' + (有[名] ? ' on' : '') + '"' +
        ' data-ap-chip="' + i + '|' + esc(f.键) + '|' + esc(名) + '"' +
        ' title="' + (有[名] ? '点一下拿掉' : '点一下加进去') + '">' + esc(名) + '</button>';
    });
    if (们.length > 30) h += '<i class="rslot-none">…还有 ' + (们.length - 30) + ' 个（先摆前 30 个）</i>';
    h += '</div>';
  }
  h += '</div>';
  return h;
}

/* ============================================================
   **设定库那边 —— 这条应用跟设定库是什么关系。**
   ------------------------------------------------------------
   用户：「应用页，怎么看不到设定库相应的格式词条⋯⋯」
        「应用页里面，添加格式相关的设定库词条的对话框，
          能在里面直接修改格式，要求与正则那边一一对应」

   原来是死板的一句「这条应用页不用写格式规定」。
   现在分成两半说：

   ① **这条应用自己那一节** —— 可以看、可以改，改的是一个对话框。
      有格式的（状态面板 / 场景切换 / 设定查询）显示正文摘要；
      没有的说清楚「为什么不用」，并且给一个按钮「还是要加一节」。
   ② **整条**长什么样 —— 卡里只有一条「输出格式规定」，
      正则那几节和应用这几节**合在一起**。给个入口去看整条。
   ============================================================ */
var app格式开 = null;
var app预览开 = null;
function app设定块(item) {
  var 格名 = (typeof 格式条目名 !== 'undefined') ? 格式条目名 : '输出格式规定';
  var i = APPS.items.indexOf(item);
  var 有 = 应用带格式(item);
  var 手写 = 应用格式手写(item);
  var 模板给 = 应用模板有格式(item);
  var 正文 = 读应用格式(item) || '';
  var 标题 = 读应用格式标题(item);
  /* 用户 2026-10-19：这一整块可折叠 —— galgame 默认收起，普通卡默认展开；手动切过就记住 */
  var 是G1 = (typeof 是GAL卡 === 'function') ? !!是GAL卡() : true;
  var 默认开1 = !是G1;
  var 开1 = (app格式开 === null || typeof app格式开 === 'undefined') ? 默认开1 : !!app格式开;
  var h = '';
  /* 用户 2026-10-19：不再自己折一层 —— 整个下半区由外层一个折叠统一管 */

  /* ---------- ① 这一条自己那一节 ---------- */
  h += '<div class="rfmt apfmt' + (有 ? '' : ' rc-vio') + '">';
  h += '<div class="rfmt-head"><b>' + (有 ? 'i' : '·') + '</b> 设定库 · <b>' + esc(格名) + '</b> 的这一节：<span>';
  if (有) {
    h += '这一节叫 <b>' + esc(标题) + '</b>' + (手写 ? '，现在是你手写的' : '，跟着模板自动走') +
      '。它和正则页那几节<b>合在同一条</b>里进设定库。';
  } else {
    h += '这个模板不用写格式规定 —— 它是纯交互的（点了就做事），AI 不用配合写任何东西。想加也行，见下面的按钮。';
  }
  h += '</span></div>';

  if (有) {
    var 摘 = 正文.length > 600 ? (正文.slice(0, 600) + String.fromCharCode(10) + '………（还有 ' + (正文.length - 600) + ' 字，点「改这一节」看全文）') : 正文;
    h += '<pre class="apfmt-peek">' + esc(摘) + '</pre>';
    h += '<div class="rfmt-foot">';
    h += '<button class="rbtn tiny" data-ap-fmt-open="' + i + '">✎ 改这一节</button>';
    if (手写) h += '<button class="rbtn tiny ghost" data-ap-fmt-auto="' + i + '" title="丢掉手写这一份，改回跟模板自动走">改回跟模板走</button>';
    h += '<button class="rbtn tiny ghost" data-r-fmt-goto="' + esc(格名) + '">看整条设定</button>';
    h += '<span class="rrep-hint">这一条是给 AI 看的，玩家看不到</span>';
    h += '</div>';
  } else {
    h += '<div class="rfmt-foot" style="border-top:0;padding-top:0">';
    h += '<button class="rbtn tiny ghost" data-ap-fmt-open="' + i + '">还是要加一节</button>';
    if (模板给) h += '<span class="rrep-hint">模板本来给你写了一份，但你把它清空了</span>';
    h += '</div>';
  }
  h += '</div>';

  /* ---------- ② 整条：谁在里面 ---------- */
  var 共 = 0, 应用数 = 0, 有那条 = false;
  try {
    共 = (typeof 带格式的规则 === 'function') ? 带格式的规则().length : 0;
    应用数 = (typeof 带格式的应用 === 'function') ? 带格式的应用().length : 0;
    有那条 = (typeof 有没有那条格式 === 'function') && 有没有那条格式();
  } catch (e2) {}
  h += '<div class="rfmt">';
  h += '<div class="rfmt-head"><b>i</b> 整条长什么样：<span>卡里只有<b>一条</b>「' + esc(格名) +
    '」，所有要 AI 写东西的地方都在里面 —— 正则有 ' + 共 + ' 节' +
    (应用数 ? '，应用页有 ' + 应用数 + ' 节' : '') + '，编号连着数。' +
    '（分开放的话，几条互相矛盾的硬要求，AI 不知道听谁的。）</span></div>';
  h += '<div class="rfmt-foot" style="border-top:0;padding-top:0">' +
    '<span class="rrep-hint">' + (有那条 ? '卡里已经有这一条了' : '卡里还没有这一条 —— 改完点保存就会建出来') + '</span>' +
    '</div></div>';
  return h;
}

/* ============================================================
   **格式对话框 —— 就是用户要的那个「能在里面直接修改」。**
   ------------------------------------------------------------
   为什么做成弹窗而不是就地一个框：
   应用页右栏本来就窄，正文动辄十几行，就地摆会被挤成一条缝。
   弹窗能铺开、能看全文，改完关掉回原处。

   **改的是「源头」**（这一条应用自己的 格式正文），不是拼出来的那一条。
   拼出来的那条下次任何一处变动都会重算 —— 直接改它等于白改。
   （和正则页 存格式 那套一个道理。）
   ============================================================ */
var APP_格式弹窗 = null;

function 应用格式定位(item) {
  return item ? { 工程: STORE.project, 仓: STORE.vault, id: item.id } : null;
}
function 找应用格式项(定位) {
  if (!定位 || 定位.工程 !== STORE.project || 定位.仓 !== STORE.vault) return null;
  for (var i = 0; i < APPS.items.length; i += 1) {
    var item = APPS.items[i];
    if (item && item.id === 定位.id) return item;
  }
  return null;
}
function 应用格式下标(定位) {
  var item = 找应用格式项(定位);
  return item ? APPS.items.indexOf(item) : -1;
}

function 开应用格式弹窗(i, 触发) {
  var item = APPS.items[i];
  if (!item) return;
  APP_格式弹窗 = {
    定位: 应用格式定位(item),
    文: 读应用格式(item),
    标题: 读应用格式标题(item),
    触发: 触发 || document.activeElement,
    滚动Y: window.pageYOffset || document.documentElement.scrollTop || 0,
    滚动X: window.pageXOffset || document.documentElement.scrollLeft || 0
  };
  画应用格式弹窗();
}
function 关应用格式弹窗() {
  var 态 = APP_格式弹窗;
  APP_格式弹窗 = null;
  画应用格式弹窗();
  if (!态) return;
  setTimeout(function () {
    var 触发 = 态.触发;
    if (触发 && 触发.focus && document.documentElement.contains(触发)) {
      try { 触发.focus({ preventScroll: true }); }
      catch (e) { try { 触发.focus(); } catch (e2) {} }
    }
    try { window.scrollTo(态.滚动X, 态.滚动Y); } catch (e) {}
  }, 0);
}

function 画应用格式弹窗() {
  var 盒 = document.getElementById('apfmt-mask');
  if (!APP_格式弹窗) { if (盒 && 盒.parentNode) 盒.parentNode.removeChild(盒); return }
  if (!盒) {
    盒 = document.createElement('div');
    盒.id = 'apfmt-mask';
    盒.className = 'apfmt-mask';
    盒.addEventListener('mousedown', function (ev) { if (ev.target === 盒) 关应用格式弹窗(); });
    document.body.appendChild(盒);
  }
  var h = '';
  h += '<div class="apfmt-dlg studio-surface studio-surface--form" role="dialog" aria-label="格式规定">';
  h += '<div class="studio-surface__head"><h2 class="studio-surface__title">格式规定</h2>' +
    '<button class="studio-control studio-control--icon studio-control--close" data-ap-fmt-close="1" ' +
    'aria-label="关闭格式规定">×</button></div><div class="studio-surface__body">';
  h += '<div class="rfld"><span>这一节叫什么</span>' +
    '<input class="apf-in" id="apfmt-title" value="' + esc(APP_格式弹窗.标题) + '" placeholder="在总表里显示的小节名"></div>';
  h += '<label class="rfld"><span>正文<em>（直接把要求写给 AI 看 —— 说清「什么时候写、写成什么样」）</em></span>' +
    '<textarea class="rmono apfmt-ta" id="apfmt-ta" rows="18" spellcheck="false">' + esc(APP_格式弹窗.文) + '</textarea></label>';
  h += '<p class="studio-surface__summary">保存后更新设定库的「输出格式规定」，供 AI 每轮读取。</p></div>';
  h += '<div class="studio-surface__actions">';
  h += '<button class="studio-control" data-ap-fmt-auto="' + 应用格式下标(APP_格式弹窗.定位) + '" title="恢复并使用模板内容">改回跟模板走</button>';
  h += '<button class="studio-control" data-ap-fmt-close="1">取消</button>';
  h += '<button class="studio-control studio-control--primary" data-ap-fmt-save="1">保存到设定库</button>';
  h += '</div></div>';
  盒.innerHTML = h;
}

/* ============================================================
   页面
   ============================================================ */
/* ============================================================
 **美化页「插入素材」口**（用户：插入口导图留、美化也留，两处共用一份数据）
 和「素材中心」「导图节点的背景 / 音乐 / CG」用同一张登记表：
 一处登记 / 改名，三处一起变。这里只做：选类别 → 名字留空自动命名 →
 校验链接 → 查重提示 → 登记 → 能自动配的配掉（CG 解锁变量），
 配不了的给 AI 提示词（素材AI提示词()，在 media.js）。
 ============================================================ */
var 美化落库话 = '';

/* ============================================================
   **一键落库**（用户：「自动插入设定库的，也要做出一键落库」）
   ------------------------------------------------------------
   小白不该知道一次改动落在几个地方。这一颗把该写的全写一遍，并回报：
     ① 应用项 / 正则  → STORE.saveApps / saveRegex
     ② 变量          → vSaveVars
     ③ 素材登记/卡 KV → STORE.saveCard
     ④ 设定库那一条「输出格式规定」→ 同步格式条目()（没有需要就说明）
   返回 { ok, 写了[], 没写成[], 细节[], 设定库{标题,存在} }。
   ============================================================ */
async function 一键落库(范围) {
  var 报 = { ok: true, 写了: [], 没写成: [], 细节: [], 设定库: null };
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 任务 = [['应用项', 'saveApps'], ['正则', 'saveRegex'], ['变量', 'saveVars'], ['素材登记/卡信息', 'saveCard']];
  for (var i = 0; i < 任务.length; i++) {
    var 名 = 任务[i][0], 方法 = 任务[i][1];
    if (范围 && 范围.indexOf(名) < 0) continue;
    try {
      if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓) throw new Error('工程连接已变化或未连接，未继续保存');
      if (typeof STORE[方法] !== 'function') throw new Error('保存接口不可用');
      var 果 = await STORE[方法]();
      if (!果 || 果.ok !== true || 果.local) throw new Error((果 && (果.因为 || 果.error)) || '未收到工程保存成功结果');
      报.写了.push(名);
    } catch (e) { 报.没写成.push(名 + '：' + String(e.message || e)); }
  }
  try {
    if (报.没写成.some(function (x) { return /^(应用项|正则)：/.test(x); })) throw new Error('应用项或正则未保存，本次不继续同步格式');
    if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓) throw new Error('工程连接已变化或未连接，未同步格式');
    if (typeof 同步格式条目 !== 'function') throw new Error('格式同步接口不可用');
    var 格式 = await 同步格式条目();
    if (!格式 || 格式.ok !== true) throw new Error((格式 && 格式.说明) || '格式未保存');
    报.设定库 = { 标题: typeof 格式条目名 === 'undefined' ? '' : 格式条目名, 存在: !!格式.条目 };
    if (格式.条目) 报.写了.push('输出格式');
    if (格式.说明) 报.细节.push(格式.说明);
  } catch (e) { 报.没写成.push('输出格式：' + String(e.message || e)); }
  报.ok = 报.没写成.length === 0;
  return 报;
}

/* 落库差异：只在真的“还差东西”时提示（用户 2026-10-18 选方案 B） */
function 美化落库差异() {
  var 差 = [];
  try { if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function' && 制作区.冻结原因()) return 差 } catch (e) {}
  try {
    if (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单 && typeof REGEX_RULES !== 'undefined') {
      var 已绑 = (媒体库.清单.条目 || []).filter(function (x) { return x && x.关联 && x.关联.length });
      var mdc = (REGEX_RULES || []).filter(function (r) { return r && String(r.id || '').indexOf('mdc-') === 0 });
      if (已绑.length && 已绑.length !== mdc.length) 差.push('素材正则 ' + mdc.length + '/' + 已绑.length + ' 条');
    }
  } catch (e) {}
  try {
    var 有格式 = (CARD.entries || []).some(function (e) { return e && e.title === '输出格式规定' });
    if (!有格式) 差.push('缺输出格式规定词条');
  } catch (e) {}
  return 差;
}
function 美化一键落库() {
  return 美化保存执行('project', APPS_选);
}

/* 上一次「插入素材」的结果 —— 记在模块里，重画之后还留在卡片上（不然刚要看的提示一闪就没） */
var 美化插入话 = '';

/* ============================================================
   **立绘 / 素材插入（P24 前置，2026-10-18）**
   ------------------------------------------------------------
   用户要求：直接在这个界面做，不要跳走。
   · 立绘：先选人物词条 + 表情（固定罗马序号）→ 名字自动「角色（Ⅰ）」；
     关键词必须是全名且只有一个；重名要提醒。
   · 其它类别：可绑定一个词条（如「神奇海螺」绑海螺音效），不绑则用自定义名/自动名。
   · 只看当前类别+绑定对象的那几条；换人自动切换列表；每条可删。
   ============================================================ */
var 美化插入类 = '立绘';
/* 表单里已经填了的值得跨重画保留（换类别 / 换绑定会重画，别把作者打的字清掉） */
var 美化插入文件 = '';
var 美化插入登记中 = null;
var 美化插入来源 = '';
var 美化插入上传中 = false;
var 美化插入名 = '';
/* 上一次「按文件名自动起的名」——换了文件才覆盖它；作者手填的名字不动（实测 G5）。 */
var 美化插入自动名 = '';
var 美化插入表情 = '';
var 美化插入套装 = '';
/* 就地上传时 STORE.uploadMedia 回来的真实字节数 —— 登记时必须写进 manifest（O6：以前一律 0）。
   从媒体库选一条时也会带上那一条的体积。 */
var 美化插入体积 = 0;
/* 卡类型归属（2026-10-18 用户）：普通卡的素材库不显示 galgame 专属素材；没有就显示 0。 */
var 媒体仅GAL类 = ['立绘'];
function 媒体适用当前卡(类) {
  try { if (typeof 是GAL卡 === 'function' && !是GAL卡() && 媒体仅GAL类.indexOf(类) >= 0) return false } catch (e) {}
  return true;
}
/* task-21：**按条目**判适用（比按类别细）——普通卡也能看见/绑定「适用普通卡」的立绘，
   只是 galgame 专属那几条不列出来。 */
function 当前素材范围(卡) {
  var api = 媒体库API();
  卡 = 卡 || ((typeof 是GAL卡 === 'function' && 是GAL卡()) ? 'galgame' : 'normal');
  return api?.素材范围(卡, typeof CARDINFO === 'undefined' ? null : CARDINFO?.战斗模组) || 卡;
}
function 媒体条目适用当前卡(条) {
  return 媒体库API()?.媒体适合当前卡(条, 当前素材范围()) ?? true;
}
function 当前素材类() {
  /* 用户 2026-10-18：选「立绘」被回退成背景/CG —— 不再按适用性偷偷回退，保持作者选择。 */
  return 美化插入类 || '立绘';
}
var 美化插入绑定 = '';
var 罗马表 = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];
/* ============================================================
   **表情 7 个，唯一真源 = `制作区.表情枚举`**（2026-10-26 小白走查 R2）
   ------------------------------------------------------------
   走查原话：「文案说 7 个，下拉 12 个，还缺「思考」」。
   病根就在这儿：基底写死了 12 个（高兴 / 伤心 / 微妙 / 悲伤 / 哭泣 / 无语…），
   和 AI 真正会用的那 7 个（`制作区.表情枚举`）完全对不上 ——
   文案说 7 个、下拉给 12 个、「思考」还不在里面，于是出卡自检永远报「缺思考」，
   作者照它去补也补不出来。

   现在**先取 `制作区.表情枚举`**（7 个，顺序照它，字面照它）。
   兜底那 12 个只留给「制作区 没加载」的场合（单独开某个页面 / 老单页）：
   宁可多给几项让人有得选，也不能让下拉变成空的。
   （老卡里已经存在的 12 枚举素材**不删不改** —— 反填时由 表情选项 补一项标「旧表情」。）
   ============================================================ */
function 表情表取() {
  var 底 = ['高兴', '伤心', '微妙', '微笑', '难过', '悲伤', '哭泣', '害羞', '平静', '惊讶', '生气', '无语'];
  var 补充 = typeof 媒体清单 !== 'undefined' ? (媒体清单.补充立绘表情 || []) : [];
  try {
    if (typeof 制作区 !== 'undefined' && 制作区 &&
      Array.isArray(制作区.表情枚举) && 制作区.表情枚举.length) {
      return 制作区.表情枚举.concat(补充);
    }
  } catch (e) {}
  var 自 = [];
  try { 自 = Array.isArray(CARDINFO.表情表) ? CARDINFO.表情表 : [] } catch (e) {}
  return 底.concat(补充, 自).filter(function (x, i, arr) { return x && arr.indexOf(x) === i });
}
function 立绘角色选项() {
  var 出 = [];
  try {
    (CARD.entries || []).forEach(function (e) {
      if (!e || e.board !== 'entity') return;
      var 子 = String(e.sub || '');
      if (子 === 'person_main' || 子 === 'person_minor') 出.push(e.title);
    });
  } catch (e) {}
  if (美化插入绑定 && 出.indexOf(美化插入绑定) < 0 &&
      (媒体库.清单?.条目 || []).some(function (条) { return 条.类别 === '立绘' && 条.角色 === 美化插入绑定; })) {
    出.push(美化插入绑定);
  }
  return 出.map(function (t) { return '<option value="' + esc(t) + '"' + (美化插入绑定 === t ? ' selected' : '') + '>' + esc(t) + '</option>' }).join('');
}
/* 绑定哪条词条：**按板块分组列全部**（用户 2026-10-18：『环境音后面不应该是其他词条吗？'
   『或者所有模块的都行？』→ 答案是所有模块都行，但用 optgroup 分人物 / 事件 / 概念 / 其它，
   一眼能找到；立绘例外：只列人物词条（立绘的绑定义是「这个角色」）。 */
function 词条选项HTML(类, 选中) {
  var 组 = [
    { 名: '人物 / 实体', 键: 'entity', 项: [] },
    { 名: '事件', 键: 'event', 项: [] },
    { 名: '概念 / 规矩', 键: 'concept', 项: [] },
    { 名: '其它', 键: '', 项: [] }
  ];
  var 找组 = function (b) {
    for (var i = 0; i < 组.length; i++) if (组[i].键 === String(b || '')) return 组[i];
    return 组[3];
  };
  /* **按用途收窄候选**（2026-10-25 作者：『背景怎么还能绑定这些』—— 下拉里全是草药）。
     立绘 = 只人物；背景 / CG / 视频 / 音频 = 只概念与事件（素材词条），不收实体。
     实体是「人物 + 材料 + 装备」，跟背景/音乐没有任何关系，混进来只会让人选错。 */
  var 只要概念 = ['背景', 'CG', '视频', 'BGM', '音效', '环境音', '主色'].indexOf(类) >= 0;
  try {
    (CARD.entries || []).forEach(function (e) {
      if (!e || !e.title) return;
      if (类 === '立绘' && e.board !== 'entity') return;
      if (只要概念 && e.board === 'entity') return;
      找组(e.board).项.push(e.title);
    });
  } catch (e) {}
  var 出 = [];
  var 先 = String(选中 || '');
  /* **老值不能被悄悄弄丢**（2026-10-25）：收窄候选之后，一张老卡里可能把「星见」绑在环境音上。
     如果列表里干脆没有它，下拉会显示成「未选」，作者一保存就断了。
     所以：当前值不在任何组里 → 单独放一个「已绑（类型不符）」组，保住它并提醒换。 */
  if (先) {
    var 在组里 = false;
    组.forEach(function (g) { if (g.项.indexOf(先) >= 0) 在组里 = true });
    if (!在组里) {
      出.push('<optgroup label="已绑（类型不符，建议换一个）">' +
        '<option value="' + esc(先) + '" selected>' + esc(先) + '（当前值）</option></optgroup>');
    }
  }
  组.forEach(function (g) {
    if (!g.项.length) return;
    if (类 === '立绘' && g.键 !== 'entity') return;
    if (只要概念 && g.键 === 'entity') return;
    出.push('<optgroup label="' + esc(g.名) + '（' + g.项.length + '）">' +
      g.项.slice(0, 200).map(function (t) {
        return '<option value="' + esc(t) + '"' + (先 === t ? ' selected' : '') + '>' + esc(t) + '</option>';
      }).join('') + '</optgroup>');
  });
  return 出.join('');
}
function 分组词条选项(类) { return 词条选项HTML(类, 美化插入绑定); }
function 绑定词条选项(类) { return 分组词条选项(类); }
/* 表情：**第一项是空 = 默认（平静）**（用户 2026-10-18：『都应该有个是空吧，或者自动空』）。
   2026-10-25 作者走查：『罗马序号是什么？我要不要管？』—— 小白看不懂。
   所以下拉里**只显示中文表情名**；序号只是内部身份，不给人看。 */
function 表情选项(选中, 旧表情) {
  var 表 = Array.from(new Set(表情表取().concat(旧表情 || [])));
  var 先 = String(选中 == null ? '' : 选中);
  /* 老卡里存着「高兴 / 悲伤 / 无语」这类 12 枚举的旧表情 —— 7 项里没有它。
     不补一项的话浏览器会默默选中第一项（平静），作者一改别的格，表情就被换掉了。
     补上之后它至少显示的是真的，并**明确标出 AI 不会用**（R2：素材不删不改）。 */
  var 旧 = (先 && 表.indexOf(先) < 0) ? 先 : '';
  return '<option value=""' + (选中 ? '' : ' selected') + '>（默认：平静）</option>' +
    (旧 ? '<option value="' + esc(旧) + '" selected>' + esc(旧) + '（旧表情，AI 不会用）</option>' : '') +
    表.map(function (m) {
      return '<option value="' + esc(m) + '"' + (m === 选中 ? ' selected' : '') + '>' + esc(m) + '</option>';
    }).join('');
}
function 可绑定立绘套装() {
  return 当前素材类() === '立绘' && typeof 是GAL卡 === 'function' && 是GAL卡();
}
function 立绘套装表情(套装, 表情) {
  var 套 = String(套装 || '').trim();
  var 情 = String(表情 || '').trim() || '平静';
  return 套 && 套 !== '校服' ? '换装·' + 套 + '·' + 情 : 情;
}
function 规范立绘位(表情) {
  var 情 = String(表情 || '').trim() || '平静';
  var 装 = 媒体库API()?.换装表情(情);
  var 单情 = 装 ? 装[2] : 情;
  return 立绘套装表情(装 ? 装[1] : '', globalThis.素材登记?.规范Gal立绘表情(单情) || 单情);
}
function 立绘属于本卡人物(条, 角色) {
  if (!条.人物素材绑定) return 条.角色 === 角色;
  if (条.人物素材绑定.备选) return false;
  return (CARD.entries || []).some(function (项) { return 项.id === 条.人物素材绑定.人物ID && 项.title === 角色; });
}
function 找立绘位(清, 角色, 表情) {
  var 已有 = (清?.条目 || []).filter(function (条) {
    return 条.类别 === '立绘' && 立绘属于本卡人物(条, 角色) && 媒体条目适用当前卡(条);
  });
  var 精确 = 已有.filter(function (条) { return (条.表情 || '平静') === 表情; });
  var 候选 = 精确.length ? 精确 : 已有.filter(function (条) { return 规范立绘位(条.表情) === 规范立绘位(表情); });
  if (候选.length > 1) throw new Error('该角色、套装及表情有多条旧绑定：' + 候选.map(条 => 条.code).join('、') + '。请先确认要保留的素材。');
  return 候选[0];
}
function 立绘套装字段(清, 角色, 套装) {
  var api = 媒体库API();
  var 词 = globalThis.素材登记?.Gal立绘表情 || 表情表取();
  var 套 = String(套装 || '').trim();
  var 已有 = new Set(['校服', '日常装', '约会装', '睡衣', '泳衣']);
  var 已绑 = new Set();
  var 旧表情 = new Set();
  for (var 条 of 清?.条目 || []) {
    if (条.类别 !== '立绘' || !立绘属于本卡人物(条, 角色) || !媒体条目适用当前卡(条)) continue;
    var 装 = api?.换装表情(条.表情);
    if (装) 已有.add(装[1]);
    var 所在套 = 装 ? 装[1] : '';
    if (所在套 === (套 === '校服' ? '' : 套)) 旧表情.add(装 ? 装[2] : 条.表情);
    if (条.文件 && (api?.已绑(条) || (!条.仅显式引用 && !条.作者素材来源?.length))) 已绑.add(规范立绘位(条.表情));
  }
  var 缺 = 词.filter(function (词) { return !已绑.has(立绘套装表情(套, 词)); });
  var 描述 = '选择人物后查看这套立绘的表情。';
  if (角色) {
    描述 = '已登记 ' + (词.length - 缺.length) + '/' + 词.length + ' 个常用表情。';
    if (缺.length) {
      描述 += ' 缺：' + 缺.join('、') + '。';
      if (!缺.includes('平静')) 描述 += ' 缺失时用本套平静图。';
      else if (缺.length < 词.length) 描述 += ' 缺失时用本套已有的一张图。建议补一张平静图。';
    }
  }
  return { 套装备选: Array.from(已有, 名 => ({ 值: 名, 名称: 名 })), 立绘覆盖: 描述,
    旧表情: Array.from(旧表情).filter(Boolean) };
}
function 扩展名取(路径) {
  var s = String(路径 || '').split('?')[0].split('#')[0];
  if (/^https?:\/\//i.test(s)) return '.链接';
  var m = /\.([A-Za-z0-9]{2,5})$/.exec(s);
  return m ? ('.' + m[1].toLowerCase()) : '.jpg';
}
/* 立绘的显示名：「角色（罗马序号）」。
   **序号按这个角色已有的立绘数排**（O6）：阿棠第一张 Ⅰ、第二张 Ⅱ；
   老版按「表情在表情表里的序」命名，于是平静 = Ⅸ、微笑 = Ⅳ，同名文件
   还会撞名。这里只看 名称 里已经是「角色（罗马）」的条目，取最大序号 +1；
   没有就 Ⅰ。用途（立绘_角色_表情）不受影响，表情仍然记在用途/表情字段里。 */
function 立绘序号名(清, 角色) {
  var 角 = String(角色 || '').trim();
  if (!角) return '';
  var 数 = 0, 已用 = {};
  try {
    var 条们 = (清 && Array.isArray(清.条目)) ? 清.条目 : [];
    for (var i = 0; i < 条们.length; i++) {
      var 条 = 条们[i];
      if (!条 || String(条.类别) !== '立绘') continue;
      if (String(条.角色 || '') !== 角) continue;
      数++;
      /* 老命名（按表情序号）也认：它占了的罗马数字不能再拿来当第 N 张 */
      var m = new RegExp('（([' + 罗马表.join('') + '])）$').exec(String(条.名称 || ''));
      if (m) { var 旧序 = 罗马表.indexOf(m[1]) + 1; if (旧序 > 0) 已用[旧序] = 1; }
    }
  } catch (e) { }
  /* 第几张 = 已有这个角色的立绘数 + 1；撞了旧序号就往后顺延 */
  var 新 = 数 + 1;
  while (已用[新] && 新 < 200) 新++;
  return 角 + '（' + (罗马表[新 - 1] || String(新)) + '）';
}
/* 旧的「角色（表情序号）」命名还留着：有地方按它给文件名/提示用时别断（不参与新命名）。 */
function 立绘名(角色, 表情, 路径) {
  var 序 = 表情表取().indexOf(表情) + 1;
  return 角色 + '（' + (罗马表[序 - 1] || 序) + '）' + 扩展名取(路径);
}
function 插入记录表() {
  try { if (!Array.isArray(CARDINFO.素材插入)) CARDINFO.素材插入 = [] } catch (e) { return [] }
  return CARDINFO.素材插入;
}
function 当前插入筛选(项) {
  if (!项) return false;
  if (项.类 !== 美化插入类) return false;
  if (美化插入类 === '立绘') return 项.绑定 === 美化插入绑定;
  return true;
}
function 插入列表HTML() {
  var 们 = 插入记录表().filter(当前插入筛选);
  if (!们.length) return '<div class="apf-h" style="margin-top:8px">这个' + (当前素材类() === '立绘' ? (美化插入绑定 ? '人物的' : '人物（先选人物）的') : '类别') + '还没有登记的素材（0 个）。</div>';
  return '<div style="margin-top:8px"><b style="font-size:var(--fs-sm)">已登记（' + 们.length + '）</b>' +
    们.map(function (x) {
      return '<div class="gal-ins-row" style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px dashed var(--line-2)">' +
        '<b style="min-width:13em">' + esc(x.文件名 || x.用途) + '</b>' +
        '<span class="apf-h" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(x.文件) + '</span>' +
        '<button class="rbtn tiny ghost" data-ins-del="' + esc(x.用途) + '" title="从这张卡的登记里删掉">✕ 删除</button></div>';
    }).join('') + '</div>';
}
var 美化插入AI说明 = '';
var 美化插入AI忙 = false;
function 美化素材AI() {
  if (美化插入AI忙) return;
  var 校 = 插入素材校验();
  var 草 = 校.草稿 || {};
  if (!校.ok) {
    显示插入校验(校);
    var 伪解0 = { 类: 草.类别 || 'CG', 名: 草.名 || 由文件取名(草.文件) };
    var 基础0 = (typeof 素材AI提示词 === 'function') ? 素材AI提示词(伪解0, (草.类别 || 'CG') + '_' + (伪解0.名 || '…')) : '';
    if (typeof 弹文本 === 'function') 弹文本({ 标题: '先修格式；这是给 AI 的补充提示', 值: '先修下面这几处格式问题（修好再登记）：' + String.fromCharCode(10) + '· ' + 校.错误.join(String.fromCharCode(10) + '· ') + String.fromCharCode(10, 10) + '下面是给 AI 补素材说明用的提示词：' + String.fromCharCode(10) + 基础0 });
    return;
  }
  var 伪解 = { 类: 草.类别 || 'CG', 名: 草.名 || 由文件取名(草.文件) };
  var 提示 = ((typeof 素材AI提示词 === 'function') ? 素材AI提示词(伪解, (草.类别 || 'CG') + '_' + (伪解.名 || '…')) : '') +
    String.fromCharCode(10, 10) + '请只输出 2~3 句中文「素材说明」：它是什么、什么时候出现最合适、和剧情或角色的关系；不要标题、不要列表、不要代号。';
  美化插入AI忙 = true;
  var 钮 = document.getElementById('gal-ins-ai');
  var 旧 = 钮 ? 钮.innerHTML : '';
  if (钮) { 钮.disabled = true; 钮.innerHTML = '<span class="gal-spin">⏳</span> AI 正在补…'; }
  fetch('/api/ai', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 任务: '通用', 提示: 提示, 系统: '你是游戏素材说明助手，只输出简洁中文说明。', 温度: 0.4 })
  }).then(function (r) { return r.json() }).then(function (d) {
    美化插入AI忙 = false;
    if (钮) { 钮.disabled = false; 钮.innerHTML = 旧 || '让 AI 补格式'; }
    if (!d || !d.ok) { 美化插入话 = AI失败说明(d, 'AI 没问到'); 显示插入校验({ ok: true, 错误: [美化插入话] }); if (typeof render === 'function') render(); return }
    美化插入AI说明 = String(d.文本 || '').trim();
    美化插入话 = 'AI 已补好素材说明 —— 登记时会写进素材词条的【说明】';
    if (typeof render === 'function') render();
  }).catch(function (e) {
    美化插入AI忙 = false;
    if (钮) { 钮.disabled = false; 钮.innerHTML = 旧 || '让 AI 补格式'; }
    美化插入话 = AI失败说明(e, 'AI 没问到');
    if (typeof render === 'function') render();
  });
}


/* 用户 2026-10-19：一整个横杠的「应用当前效果」（所有美化完成后统一确定） */
function 更新到卡横条() {
  return 美化保存控件HTML();
}
try { if (typeof window !== 'undefined') window.更新到卡横条 = 更新到卡横条; } catch (e) {}

/* ============================================================
   **B41-2 · 从设定库「去传立绘」时，把这块预选好。**
   ------------------------------------------------------------
   用户：「建完人物，下一步要传立绘 —— 点过去还得自己找类别、
          自己找这个人，跟没带路一样。」

   所以点击那一下先把三个模块级变量填好，再切页：
     · 类   = '立绘' —— 类别下拉直接落在立绘，表情控件才跟着出来
     · 绑定 = 那个人物词条的**标题**（和下拉里 option 的 value 是同一个字符串）
     · 表情 = ''（不预设表情 —— 预设了作者会以为已经选过）

   用在什么地方：app.js 的「下一步：给 XX 传立绘」那张卡，点按钮时调它。
   怎么改：只改这三个值，不碰登记逻辑 —— 素材仍然要点「确定并登记」才进卡。
   改了影响什么：只影响**下一次**画出插入素材控件时三个下拉的默认值；
                 已登记的素材、媒体库、卡里的词条，一个都不动。
   ============================================================ */
function 预选插入素材(o) {
  if (typeof 角色素材库页 !== 'undefined') 角色素材库页.显示演出();
  o = o || {};
  if (typeof o.类 === 'string') 美化插入类 = o.类;
  if (typeof o.绑定 === 'string') 美化插入绑定 = o.绑定;
  var 旧套装 = typeof o.表情 === 'string' ? 媒体库API()?.换装表情(o.表情) : null;
  if (typeof o.表情 === 'string') 美化插入表情 = 旧套装 ? 旧套装[2] : o.表情;
  美化插入套装 = typeof o.套装 === 'string' ? o.套装 : (旧套装 ? 旧套装[1] : '');
  /* **顺手清掉「文件 / 名字」（2026-10-25）**：从「阿棠」跳过来、上次填的却是别人的路径，
     作者只挑个表情就点登记 —— 图会挂到阿棠名下，而他不会发现。
     少点一次 vs 错绑一个人，后者代价大得多。 */
  if (o.清空文件 !== false) { 美化插入文件 = ''; 美化插入名 = ''; 美化插入自动名 = '' }
  return { 类: 美化插入类, 绑定: 美化插入绑定, 表情: 美化插入表情 };
}
try { if (typeof window !== 'undefined') window.预选插入素材 = 预选插入素材; } catch (e) {}

/* ============================================================
   **普通卡：模板一确定，say 协议就要进「输出格式规定」**（实测 G1）
   ------------------------------------------------------------
   普通卡导出时带 3 条 mdlg-* 对话正则（server.mjs 的 普通卡要对话正则：
   制作区.确定 = true 且模板 id 以 normal 开头）—— 可 AI 没被告知要写
   【say】/【narrate】/【choice】，那三条正则等于空转（实测导出卡 0 条格式词条）。
   这里只是**触发**：正文由 演出素材.格式节 → regex.js 的 演出附文本 →
   同步格式条目 拼（和 galgame 共用同一条链，不另建词条、不建第二条格式链）。
   同步是幂等的（内容一样不写盘），所以挂在重画上、多调几次不要紧。
   ============================================================ */
function 同步普通卡格式() {
  try {
    if (typeof 是GAL卡 === 'function' && 是GAL卡()) return;
    if (typeof 演出素材 === 'undefined' || !演出素材 || typeof 演出素材.普通卡已确定 !== 'function') return;
    if (!演出素材.普通卡已确定()) return;
    if (typeof 安排同步格式 === 'function') 安排同步格式();
    else if (typeof 同步格式条目 === 'function') 同步格式条目();
  } catch (e) {}
}

var app底部开 = null;
/* ============================================================
   **① 从这里开始 · 给玩家做前端页面**（2026-10-24 第二版）
   ------------------------------------------------------------
   用户两句话定了这一块的位置和做法：
     「你这个跳转的位置还是不对，不能直接跳转到美化页的最下面。」
     「这一系列的东西要高亮显示！特别是需要单独使用的那几个，
       比如开场，比如状态栏等。」

   · 位置：制作区下面（制作区定「卡长什么样」，这块定「玩家点开看到什么」）。
     从别的页跳过来落在这儿，不再吊在页面最末。
   · 分组：⚡ 一整套（小白一键）/ ★ 单独用（开场·状态栏·进度条…）/ 其他 / 高级 DIY。
   · **点模板不再立刻建** —— 先出「确认卡」：长什么样、检查三项、再点才建。
     用户：「选择模板，选好了，检查一下是否匹配，然后按确定，所有都自动配好。」
   ============================================================ */
/* 这几页**单独就能用**（不依赖别的页面）—— 用户点名要突出「开场」「状态栏」 */
var APP_星模板 = ['setup-single', 'gal-hud', 'bars', 'gal-scene'];
/* 一整套 = 开场填写 + 状态栏 + 场景切换 + 选项块；四页建齐就能玩 */
var APP_整套 = ['setup-single', 'gal-hud', 'gal-scene', 'gal-choice'];
var APP_高级模板 = ['raw', 'blank'];

function 模板在表(id) { return app模板(id) || null }
function 模板名(id) { var t = 模板在表(id); return t ? String(t.名 || id) : String(id) }
function 模板一句(id) { var t = 模板在表(id); return t ? String(t.一句 || '') : '' }

var 页面模板选择 = '';
var 页面模板批量组 = '*';
var 页面模板批量动作 = 'install';
function 画开始区() {
  var 全 = 可用模板();
  if (!全.some(function (x) { return x.id === 页面模板选择; })) 页面模板选择 = 全.length ? 全[0].id : '';
  var 组们 = typeof 玩家页 === 'undefined' ? [] : 玩家页.分组们();
  var 全计 = typeof 玩家页 === 'undefined' ? { 已建: 0, 共: 0 } : 玩家页.组计数('*');
  var 组 = [{ id: '*', 名: '全部分组', 已建: 全计.已建, 总数: 全计.共 }].concat(组们.map(function (g) {
    var 计 = 玩家页.组计数(g.键);
    return { id: g.键, 名: g.名.replace(/[⚡★]/g, '').trim(), 已建: 计.已建, 总数: 计.共 };
  }));
  if (!组.some(function (g) { return g.id === 页面模板批量组; })) 页面模板批量组 = '*';
  var html = 页面模板界面.HTML({ 模板: 全.map(function (t) {
    return { id: t.id, 名: t.名, 说明: t.一句 || '',
      分组: APP_高级模板.indexOf(t.id) >= 0 ? '自定义页面与正则' : APP_星模板.indexOf(t.id) >= 0 ? '常用效果' : '其他效果',
      已建数: APPS.items.filter(function (x) { return x && x.模板 === t.id; }).length };
  }), 选中: 页面模板选择, 批量组: 组, 批量选中: 页面模板批量组, 批量动作: 页面模板批量动作,
    可撤销: typeof 玩家页 !== 'undefined' && 玩家页.可撤销全卸(), 是GAL: typeof 是GAL卡 === 'function' && 是GAL卡() });
  return typeof 玩家页 !== 'undefined' && 玩家页.批量忙() ? html.replace(/<(button|select)\b/g, '<$1 disabled') : html;
}

function 页面模板刷新() {
  var el = document.getElementById('ap-start');
  if (!el) return;
  var 焦点 = el.contains(document.activeElement) ? document.activeElement.id : '';
  el.outerHTML = 画开始区();
  var next = 焦点 && document.getElementById(焦点);
  if (next) next.focus({ preventScroll: true });
}
document.addEventListener('change', function (e) {
  if (e.target.id === 'page-template-select') 页面模板选择 = e.target.value;
  else if (e.target.id === 'page-template-group') 页面模板批量组 = e.target.value;
  else if (e.target.id === 'page-template-action') 页面模板批量动作 = e.target.value;
  else return;
  页面模板刷新();
});
document.addEventListener('click', function (e) {
  if (e.target.closest('#page-template-preview')) {
    if (可用模板().some(function (x) { return x.id === 页面模板选择; })) 开模板确认(页面模板选择);
    return;
  }
  if (e.target.closest('#page-template-batch')) {
    var r;
    if (页面模板批量动作 === 'install') r = 玩家页.全装(页面模板批量组);
    else if (页面模板批量动作 === 'remove') r = 玩家页.全卸(页面模板批量组);
    if (r) Promise.resolve(r).then(function (果) { app说(果.话); });
  }
});

/* ------------------------------------------------------------
   模板确认卡（点模板 → 先看，再建）
   ------------------------------------------------------------ */
var APP_确认 = null;   /* { id } 或 { pack:true } */

function 开模板确认(id) { APP_确认 = { id: String(id) }; 画模板确认() }
function 开整套确认() { APP_确认 = { pack: true }; 画模板确认() }
function 关模板确认() {
  APP_确认 = null;
  var m = document.getElementById('aptpl-mask');
  if (m && m.parentNode) m.parentNode.removeChild(m);
}

/* 三项检查：卡型对不对 / 会不会重复 / 生成得出来吗。
   **不猜、不美化** —— 哪条不过就照实说，作者自己决定。 */
function 模板检查(id) {
  var 项 = [];
  var 在表 = !!模板在表(id);
  var 可用 = 可用模板().some(function (x) { return x.id === id });
  项.push(在表 && 可用
    ? { 好: true, 话: '卡型对得上（这是「' + ((typeof 是GAL卡 === 'function' && 是GAL卡()) ? 'galgame' : '普通卡') + '」能用的模板）' }
    : { 好: false, 话: 在表 ? '这是 galgame 专用页，普通卡用不了 —— 先在顶部切成 galgame 卡' : '模板表里没有这个 id：' + id });
  var 已有 = (APPS.items || []).filter(function (x) { return x && x.模板 === id }).length;
  项.push(已有
    ? { 好: true, 话: '卡里已经有 ' + 已有 + ' 条同样的页面 —— 再建就是第 ' + (已有 + 1) + ' 条（想省事就先去左边点开那条改）' }
    : { 好: true, 话: '卡里还没有这一页，会新建 1 条' });
  var 生得出 = true, 生错 = '';
  try { 生得出 = !!String(app生成({ 模板: id, 参数: {} }) || '').length } catch (e) { 生得出 = false; 生错 = (e && e.message) || String(e) }
  项.push(生得出
    ? { 好: true, 话: '页面代码生成得出来（用默认参数试过一遍）' }
    : { 好: false, 话: '用默认参数生成失败' + (生错 ? '：' + 生错 : '') + ' —— 先别建，报给作者修' });
  return 项;
}

function 画模板确认() {
  if (!APP_确认) { 关模板确认(); return }
  var 盒 = document.getElementById('aptpl-mask');
  if (!盒) {
    盒 = document.createElement('div');
    盒.id = 'aptpl-mask';
    盒.className = 'aptpl-mask';
    盒.addEventListener('mousedown', function (ev) { if (ev.target === 盒) 关模板确认() });
    document.body.appendChild(盒);
  }
  var 是整 = !!APP_确认.pack;
  var 主id = 是整 ? 'setup-single' : APP_确认.id;
  /* **普通卡不装 galgame 那三页**（Q211 · 2026-11-01 · 作者指出）
     ------------------------------------------------------------
     `APP_整套` 里 `gal-hud`（状态栏）/ `gal-scene`（场景）/ `gal-choice`（选择）
     是 **galgame 专属** —— 作者原话：
     「普通卡和战斗包一起的时候，点装整套，还是会显示这个（galgame 前端）」
     「战斗包和普通卡，最重要的，其实不应该有 galgame 的界面，只需要有个状态栏就行」

     所以按卡型分：
       · galgame 卡 → 还是那四页
       · 普通卡 / 战斗包 → **只建 `setup-single`（开场填写）**
     等 Q210（战斗包自动带状态栏）做完，这里再给普通卡挂一个**非 galgame 的**状态栏。 */
  var 是GAL = false;
  try { 是GAL = (typeof 是GAL卡 === 'function') && !!是GAL卡() } catch (e) { 是GAL = false }
  var 整们 = 是GAL ? APP_整套 : ['setup-single'];
  var 单们 = 是整 ? 整们.filter(function (id) { return 可用模板().some(function (x) { return x.id === id }) }) : [主id];
  var 缺 = 是整 ? 单们.filter(function (id) { return !(APPS.items || []).some(function (x) { return x && x.模板 === id }) }) : 单们;

  var h = '';
  h += '<div class="aptpl-dlg" role="dialog">';
  h += '<div class="aptpl-h"><b>' + (是整 ? (是GAL ? '⚡ 一整套 galgame 前端' : '⚡ 一整套（普通卡：只建开场填写，不装 galgame 那三块）') : esc(模板名(主id))) + '</b>' +
    '<span>' + (是整 ? ('会建 ' + 缺.length + ' 页，其余已经有了就跳过') : esc(模板一句(主id))) + '</span>' +
    '<button class="apfmt-x" data-aptpl-x="1" title="关掉（什么都不建）">×</button></div>';

  h += '<div class="aptpl-body">';
  /* 左：长什么样（真 iframe，假数据） */
  h += '<div class="aptpl-pv"><div class="aptpl-pv-h">玩家看到的样子<span>下面是真跑出来的，不是截图；数据是假的</span></div>' +
    '<iframe id="aptpl-f" sandbox="allow-scripts allow-same-origin" title="模板预览"></iframe></div>';
  /* 右：检查 + 建完之后要做什么 */
  h += '<div class="aptpl-side">';
  h += '<div class="aptpl-side-h"><b>检查</b><span>三项，过不了就别建</span></div>';
  h += '<ul class="aptpl-chk">';
  (是整 ? 单们 : [主id]).forEach(function (id) {
    模板检查(id).forEach(function (x) {
      h += '<li class="' + (x.好 ? 'ok' : 'bad') + '">' + (x.好 ? '✓ ' : '✗ ') +
        (是整 ? '<b>' + esc(模板名(id)) + '</b>：' : '') + esc(x.话) + '</li>';
    });
  });
  h += '</ul>';
  /* **这一页具体要填什么，点名列出来**（2026-10-24 用户：
     「点了开场白后，那个地方填写什么，复制粘贴什么，你得告诉小白」）。
     字段名直接从模板定义里读 —— 不另抄一份，改了模板这里跟着变。 */
  if (!是整) {
    var 字们 = (模板在表(主id) || {}).字段 || [];
    if (字们.length) {
      h += '<div class="aptpl-side-h"><b>这一页要填什么</b><span>右边那几格，一共 ' + 字们.length + ' 项</span></div>';
      h += '<ul class="aptpl-flds">';
      字们.forEach(function (f) {
        h += '<li><b>' + esc(f.标签 || f.键) + '</b>' +
          (f.说明 ? '<span>' + esc(String(f.说明).slice(0, 90)) + '</span>' : '') + '</li>';
      });
      h += '</ul>';
    }
  }
  h += '<div class="aptpl-side-h"><b>建完之后</b><span>三步，别漏第四步</span></div>';
  h += '<ol class="aptpl-next">' +
    '<li>在<b>右边</b>把这一页的参数填两句（标题、要填什么）；用默认值也能跑。</li>' +
    '<li>点<b>「✦ 应用当前效果」</b> —— 不点就只在工作室里，玩家的卡里没有。</li>' +
    '<li>在<b>下面「看效果」</b>里点「放大试玩」真点一遍。</li>' +
    '<li>（可选）要抠细节：<b>日常模组</b>里改主角/属性，这套页面会自动跟着变。</li>' +
    '</ol>';
  if (!是整) {
    h += '<div class="aptpl-tip">💡 只想快点能玩？回上面点 <b>⚡ 装整套</b> —— 四页一次建齐。</div>';
  }
  h += '</div></div>';

  h += '<div class="aptpl-f">' +
    '<button class="run-btn" data-aptpl-ok="1">' + (是整 ? ('⚡ 建这 ' + 缺.length + ' 页') : '✓ 就用这个') + '</button>' +
    '<button class="rbtn ghost" data-aptpl-x="1">取消</button>' +
    '<span class="aptpl-fh">' + (是整 ? '已有的页跳过，不改你调过的参数' : '建好会直接跳到右边那条的编辑区') + '</span>' +
    '</div>';
  h += '</div>';
  盒.innerHTML = h;
  /* 预览画出来（用默认参数，不写盘） */
  try { app画一项({ 模板: 主id, 参数: {} }, 'aptpl-f') } catch (e) {}
}

/* 确认之后到底要建哪几条 —— 写成函数，不留在点击处理函数里。
   原因很实在：那条处理函数里**不许出现多行回调收尾 `});`** ——
   门禁靠 `indexOf('  });')` 找函数结尾，深处缩进的 `});` 会被当成结尾，
   后面的分支就「消失」了（实测把 data-ap-un 判成不存在）。 */
function 确认要建清单() {
  var 出 = [];
  if (!APP_确认) return 出;
  if (APP_确认.pack) {
    /* **和检查单用同一份清单**（Q211）：检查单按卡型过滤了，这里也必须过滤 ——
       否则会出现「检查单只列 1 页、确认后建了 4 页」，比不改更糟。 */
    var 整们 = [];
    try { 整们 = ((typeof 是GAL卡 === 'function') && !!是GAL卡()) ? APP_整套 : ['setup-single'] } catch (e) { 整们 = APP_整套 }
    for (var i = 0; i < 整们.length; i++) {
      var id = 整们[i];
      if (!可用模板().some(function (x) { return x.id === id })) continue;
      if ((APPS.items || []).some(function (x) { return x && x.模板 === id })) continue;
      出.push(id);
    }
    return 出;
  }
  if (APP_确认.id) 出.push(APP_确认.id);
  return 出;
}

/* 真的建（确认之后）—— 一条或整套 */
function 建模板(ids) {
  var 建了 = [];
  ids.forEach(function (id) {
    if (!可用模板().some(function (x) { return x.id === id })) return;
    var 新页 = app新增(id);
    if (!String(新页.标题 || '').trim()) 新页.标题 = 模板名(id) || id;
    APPS.items.push(新页);
    建了.push(模板名(id));
  });
  if (!建了.length) { app说('没有可建的了'); 关模板确认(); return }
  APPS_选 = APPS.items.length - 1;
  APP_预览签 = '';
  STORE.saveApps();
  if (typeof 待应用 !== 'undefined' && 待应用) 待应用.记('apps', '「美化」的改动还没写进卡里（要点「应用当前效果」）', 美化去应用);
  try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
  关模板确认();
  render();
  app说('建好了：' + 建了.join('、') + ' —— 右边填两句，再点「应用当前效果」');
}

/* ============================================================
   格式体检（2026-10-26 · 美化页 · 紧贴在「出卡前自检」下面）
   ------------------------------------------------------------
   作者口径：「两套状态栏 / 格式节打架这类问题**不会拦住你出卡**，
             但试卡时一眼能看出来。想清干净就按下面每条说的去关一个。」

   **判据不在这里。** 一律转调 `格式规范.兼容(卡, 选项)`，
   本文件只做三件事：挑出那四条黄、把「码 + 话」原样画出来、给一颗「去处理」。

   为什么不自己写一份文案表：判据改一次、界面就得改一次，两份一定漂。
   所以 `码` 和 `话` 都照抄兼容()的返回值 —— 这里只留一个**码名单**当筛子
   （兼容() 还会报别的黄，那些归各自页面管，不在这块面板上刷屏）。

   **只读**：不调 同步格式条目() —— 那是写盘动作，体检不该有副作用。
   点名那四个函数名不是笔误：门禁会扫本面板的函数体，确认里面没这个调用。
   ============================================================ */
var 格式体检码表 = [
  '两套 HUD 同时在场',
  '格式节互相打架',
  '两节标题撞车',
  '两条 HUD 正则 order 不同'
];

/* 现卡的形状照 兼容() 要的那几样拼（变量 / 词条 / 正则 / 卡型 / 模组开关）。
   取不到的就不给 —— 兼容() 自己按缺省处理，不会因为少一个键就崩。 */
function 格式体检现卡() {
  var 卡 = { 卡型: '', 变量: [], entries: [], regex_rules: [] };
  try {
    if (typeof CARD !== 'undefined' && CARD) {
      卡.entries = Array.isArray(CARD.entries) ? CARD.entries : [];
      卡.卡型 = CARD.卡型 || CARD.类型 || '';
      卡.状态栏 = CARD.状态栏;
      卡.栏_HTML = CARD.栏_HTML;
      卡.日常模组 = CARD.日常模组;
      卡.战斗模组 = CARD.战斗模组;
      卡.面板配置 = CARD.面板配置;
      卡.总页面板 = CARD.总页面板;
    }
  } catch (e) {}
  try { if (typeof VARS !== 'undefined' && VARS && Array.isArray(VARS.variables)) 卡.变量 = VARS.variables } catch (e) {}
  try { if (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) 卡.regex_rules = REGEX_RULES } catch (e) {}
  return 卡;
}

/* 面板要的那几条：级别必须是「黄」、码必须在上面那张名单里。
   **码与话都照抄兼容()** —— 不在这里另写一份；(喂) 只给门禁用，正常渲染不传。 */
function 格式体检列(喂) {
  var 规范 = null;
  try { 规范 = (typeof 格式规范 !== 'undefined') ? 格式规范 : null } catch (e) {}
  if (!规范 || typeof 规范.兼容 !== 'function') return null;
  var 卡 = (喂 && 喂.卡) ? 喂.卡 : 格式体检现卡();
  var 选 = (喂 && 喂.选项) ? 喂.选项 : {};
  var 出 = [];
  try { 出 = 规范.兼容(卡, 选) || [] } catch (e) { return null }
  var 列 = [];
  for (var i = 0; i < 出.length; i++) {
    var x = 出[i];
    if (!x || x.级别 !== '黄') continue;
    if (格式体检码表.indexOf(String(x.码)) < 0) continue;
    /* 兼容() 的话里带 markdown 粗体（**不强制改**）—— 在这儿当正文显示，去掉星号 */
    列.push({ 码: String(x.码), 话: String(x.话 == null ? '' : x.话).replace(/\*\*/g, '') });
  }
  return 列;
}

/* 一条的「去处理」去哪儿 + title 写什么（用在什么地方 / 怎么改 / 改了影响什么）。
   四条全指向**正则页**：两套 HUD 是两条正则、两节打架是往同一条「输出格式规定」
   里拼的两条正则、order 更是正则自己的字段 —— 只有正则页能一条条看见并关掉。
   导图页（story）只有剧情节点，看不到状态栏，所以不往那儿送。 */
function 格式体检去处(条) {
  var 话 = 条.话;
  var 题 = /「([^」]+)」和「([^」]+)」/.exec(话);
  var 序 = /（(\d+)\s*与\s*(\d+)）/.exec(话);
  var 三段 = '';
  if (条.码 === '两套 HUD 同时在场') {
    三段 = '用在什么地方：卡里同时挂了「洛托姆状态栏」（变量 栏_HTML / 正则 eleckoi-psb-css）和「galgame 状态栏」' +
      '（应用页导出的 ap-gal-hud），两条正则都在改 AI 的输出。' +
      '怎么改：去「正则」页看那两条 HUD 正则，留一条、把另一条关掉 —— galgame 卡留 ap-gal-hud，其它卡留洛托姆。' +
      '改了影响什么：关掉的那条不再往正文里塞状态栏，另一条照旧；关错了随时开回来，卡不会坏。' +
      '为什么算问题：两套都跑时玩家会看到上下两条状态栏，数字还互相打架。' +
      '不改也行：多一条不会崩，只是试卡时一眼看得出来。' +
      '（不往「导图」页送：那一页只有剧情节点，看不到状态栏，也关不掉任何一条。）';
  } else if (条.码 === '格式节互相打架') {
    三段 = '用在什么地方：设定库那条「输出格式规定」里，一节要 AI 每轮写【状态】并填数字，另一节说「数字只能来自注入、AI 不许自己算」—— ' +
      '两节拼进同一份注入，AI 照哪节写都会违另一节。' +
      '怎么改：去「正则」页，每条正则下面都写着它往「输出格式规定」里拼的是哪一节；把不要的那条正则关掉，那一节就不再拼进去。' +
      '改了影响什么：注入少一节，AI 只按留下的那节写；被关的正则还在列表里，随时开回来。' +
      '为什么算问题：玩家会看到「这轮有状态栏、下轮没有」，或者正文里冒出「好感 +2」这种数字。' +
      '不改也行：不拦出卡，只是 AI 的表现会时好时坏。';
  } else if (条.码 === '两节标题撞车') {
    三段 = '用在什么地方：设定库那条「输出格式规定」里有两节的标题都带「状态栏」' +
      (题 ? '——「' + 题[1] + '」和「' + 题[2] + '」' : '（两节标题撞了）') +
      '，在设定库里翻的时候分不清哪节是废的。' +
      '怎么改：去「正则」页，找到往这两节拼内容的那两条正则，关掉不要的那一条（两节都住在同一条「输出格式规定」里，删节要删正则）。' +
      '改了影响什么：少了那一节，AI 只按剩下那节写状态栏；正则还在列表里，随时开回来。' +
      '为什么算问题：两节都在教 AI 怎么写状态栏，内容还互相矛盾，玩家看到的状态栏会前后不一致。' +
      '不改也行：不拦出卡，只是以后改格式容易改错节。';
  } else if (条.码 === '两条 HUD 正则 order 不同') {
    三段 = '用在什么地方：两条 HUD 正则（洛托姆 eleckoi-psb-css 与应用页 ap-gal-hud）都作用在 AI 输出上，' +
      'order 一个是 ' + (序 ? 序[1] : '?') + '、一个是 ' + (序 ? 序[2] : '?') +
      ' —— 谁先替换取决于排序，不是你的本意。' +
      '怎么改：去「正则」页把要留的那条排到最前（拖到列表最上方，或把 order 调小 / 调成一致）。' +
      '改了影响什么：先跑的那条先改输出，后跑的看到的是改过的文本；排反了会出现半截状态栏、HTML 裸露成文字。' +
      '为什么算问题：玩家可能看到「状态栏没渲染出来，代码直接显示成文字」。' +
      '不改也行：现在顺序恰好的可能性也有，但出问题时第一个该查这里。';
  } else {
    三段 = 话 + '　不改也行：这只是提醒，不拦住出卡。';
  }
  return { 页: 'regex', 说: 三段 };
}

/* 面板本身。一条都没有时给一行绿字 —— 别让人以为「面板没画出来」。 */
function 格式体检HTML(喂) {
  var 列 = 格式体检列(喂);
  if (列 === null) return '';
  var h = '<div class="ccs" id="fmt-selfcheck">';
  h += '<div class="ccs-h"><b>格式体检（提醒，不阻断）</b>' +
    '<span class="ccs-sub" title="只读：只读卡里的变量 / 设定库词条 / 正则，不改任何数据、不写盘，也不会替你调正则顺序。判据来自 格式规范.兼容()。">' +
    '检查状态栏与输出格式是否重复；以下结果不代替实际试玩。</span></div>';
  if (!列.length) {
    h += '<div class="ccs-ok">✓ 格式排列没发现重叠（状态栏 / galgame 模板 / 正则 order）</div>';
    h += '</div>';
    return h;
  }
  for (var i = 0; i < 列.length; i++) {
    var 条 = 列[i], 去 = 格式体检去处(条);
    h += '<div class="ccs-row" title="' + esc(去.说) + '">' +
      '<span class="fmtk-dot" title="黄：提醒，不阻断出卡"></span>' +
      '<span class="fmtk-code">' + esc(条.码) + '</span>' +
      '<span class="ccs-txt"> —— ' + esc(条.话) + '</span>' +
      ' —— ' +
      '<details class="ccs-method"><summary>处理方法</summary><p>' + esc(去.说) + '。点顶部步骤「规则与玩法」，在正则编辑中处理，再回到「界面与素材」检查。</p></details>' +
      '</div>';
  }
  h += '</div>';
  return h;
}

function renderApps() {
  var 底部设定 = '';
  if (STATE.mode !== 'apps') return;
  var el = document.getElementById('apps');
  if (!el) return;
  var 原OP = el.querySelector('[data-bp-first-op]');
  var 专用界面 = window.战斗模组页?.宝可梦外观HTML?.() || '';
  var h = 专用界面;
  if (专用界面) {
    if (typeof opPokemonFirstScreenHTML === 'function') h += opPokemonFirstScreenHTML();
    var 附加已打开 = el.querySelector('[data-pokemon-message-effects]')?.open;
    h += '<details data-pokemon-message-effects class="apx"' + (附加已打开 ? ' open' : '') + '><summary>附加页面与消息素材</summary>';
  } else {
    if (typeof galgame开关HTML === 'function') h += '<div class="gal-swithrow">' + galgame开关HTML('apps') + '</div>';
    // 通用卡先定模板，再使用素材绑定和页面效果。
    try {
      if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.画分区 === 'function') h += 制作区.画分区();
    } catch (e) {
      h += '<div class="apf-h">制作区没画出来：' + esc((e && e.message) || e) + '</div>';
    }
  }
  try { h += 画开始区() } catch (e) { h += '<div class="apf-h">模板区没画出来：' + esc((e && e.message) || e) + '</div>'; }
  /* ============================================================
     **玩家页（B38 · 2026-10-27）** —— 美化页顶部第三块。
     ------------------------------------------------------------
     作者 2026-10-25：「这个新建页面在哪？这布局乱来的吗？也太不明显了。」
     「这下面都没模板了。」「这里怎么没有一键全装……还有点了能否一键卸载？」

     它管「玩家点开看到什么」：三张开关大卡（状态栏 / 背景 / 音频）、
     背景与 BGM 直连、＋ 新建页面 / 四种新建、分组一键全装全卸、小白 DIY 三档。
     位置在制作区**下面**（模板定了，才知道这三项存哪儿），
     也在「① 从这里开始」**上面**（新建入口要比模板列表更靠前）。
     ============================================================ */
  try {
    if (!专用界面 && typeof 玩家页 !== 'undefined' && 玩家页 && typeof 玩家页.画分区 === 'function') h += 玩家页.画分区();
  } catch (eP) {
    h += '<div class="apf-h">玩家页没画出来：' + esc((eP && eP.message) || eP) + '</div>';
  }
  /* 刚登记的素材还没绑触发点 → 在美化页顶部提醒 + 一键去思维导图（用户 2026-10-18 要求）。
     P2：状态以 manifest 为准（没关联词条/触发点的 = 待绑定）；manifest 还没读到时才退回旧 CARDINFO 字段。 */
  try {
    var 待绑 = [];
    if (媒体库.清单 && 媒体库.清单.条目) {
      待绑 = 媒体库.清单.条目.filter(function (x) {
        return x && x.状态 === '待绑定' && (typeof 媒体条目适用当前卡 === 'function' ? 媒体条目适用当前卡(x) : true)
      }).map(function (x) { return (x.code || '') + ' ' + (x.名称 || '') });
    } else {
      待绑 = Array.isArray(CARDINFO.待绑定素材) ? CARDINFO.待绑定素材.slice() : [];
    }
    if (待绑.length) {
      h += '<div class="rnote" style="border-left:4px solid var(--warn-tx,#e0a03d);margin:0 0 12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<b>有 ' + 待绑.length + ' 个素材还没绑定触发点</b>：' + esc(待绑.slice(0, 3).join('、')) + (待绑.length > 3 ? ' 等' : '') +
        '<span class="apf-h" style="flex:1;min-width:12em">剧情播放时机在「剧情与开场」步骤中配置；此处管理素材与绑定。</span>' +
        '<button class="rbtn tiny ghost" data-bind-later="1">先放这（不提醒）</button></div>';
    }
  } catch (e) {}



  /* ============================================================
     **① 从这里开始 · 给玩家做前端页面**（2026-10-24 第二版）
     ------------------------------------------------------------
     用户两句话定死了这一块的位置和做法：
       「你这个跳转的位置还是不对，不能直接跳转到美化页的最下面。」
       「这一系列的东西要高亮显示！特别是需要单独使用的那几个，
         比如开场，比如状态栏等。」

     所以：
       · 位置挪到**制作区下面**（制作区定「卡长什么样」，这块定「玩家点开看到什么」），
         不再吊在页面最末；从别的页跳过来直接落在这儿。
       · 分成三组：⚡ 一整套（小白一键）/ ★ 单独用（开场·状态栏·进度条…）/ 其他。
       · **点模板不再立刻建**：先弹「确认卡」—— 长什么样、检查结果、再点就用。
         （用户：「选择模板，选好了，检查一下是否匹配，然后按确定，所有都自动配好」）
     ============================================================ */


  /* ============================================================
     **插入素材（整卡共享）** —— 用户：插入口「思维导图留、美化也留，两者共同显示」，
     改一处所有地方一起改。这里和「素材中心」「导图节点的背景/音乐/CG」共用同一张登记表。
     ============================================================ */
  /* 用户 2026-10-18：顺序改成「先上传（媒体库）→ 再绑定（插入素材）」 */

  if (typeof 角色素材库页 !== 'undefined') h += 角色素材库页.起始HTML()+'<div data-scene-assets>';
  try {
    var 素API3 = (typeof 素材登记API === 'function') ? 素材登记API() : null;
    if (素API3 && typeof 素API3.自动用途 === 'function') {
      /* ============================================================
         **B41-3 / B41-6 · 插入素材最顶上那张「带路卡」**（2026-10-25 作者反馈）
         ------------------------------------------------------------
         作者原话：
           「想让某段剧情放某张图，我该去哪儿？这一屏全是按钮，看不懂。」
           「角色、物品、触发、美术文件，到底哪个放哪儿？」

         这张卡钉两件事：
           ① 想让「某段剧情」配「某张图 / 某段音乐」→ **去思维导图**
              （选中那一格 → 点「CG」→ 选图，不用写任何格式）；
           ② 三句话分清三个地方：设定库 / 思维导图 / 插入素材 各管什么。

         **位置在紫色大框之前** —— 从「设定库 · 去传立绘」跳过来时，
         第一眼看到的是这张卡，不是一屏下拉和按钮。
         `id="ins-anchor"` 就是跳过来要滚到的那个点（app.js 渲染完滚这儿）。
         ============================================================ */
      h += '<section id="ins-anchor" data-gal-asset-insert="1">' + 插入素材控件HTML(素API3) +
        '<div class="apf-h" style="margin-top:6px">单文件 ≤ 20MB · 整卡 ≤ 200MB · 音频 / 视频自动配播放器 · 也支持外链</div>' +
        '<div class="apf-h" id="gal-ins-msg" style="margin-top:6px">' + (美化插入话 || '选择用途、对象和素材来源，最后保存。') + '</div>' +
        插入列表HTML() +
        '</section>';
    }
  } catch (e) {}


  try { h += 媒体库HTML(); } catch (e) { h += '<div class="apf-h">媒体库区块没画出来：' + esc((e && e.message) || e) + '</div>'; }
  if (typeof 角色素材库页 !== 'undefined') h += '</div><section class="apx" data-role-assets hidden></section>';
  /* 外接 API 的提示 */
  var _aux严 = (function () {
    try {
      if (typeof aux体检 !== 'function') return [];
      if (!AUX.扫过了) aux体检();
      return AUX.命中.filter(function (x) { return x.严重 });
    } catch (e) { return [] }
  })();
  if (_aux严.length) {
    h += '<div class="rnote" style="border-left:4px solid var(--warn-tx,#e0a03d)">' +
      '<b>这张卡里有外接 API</b>：扫到 ' + _aux严.length + ' 处 ' +
      '（' + _aux严.slice(0, 3).map(function (x) { return esc(x.出处) }).join('、') +
      (_aux严.length > 3 ? ' 等' : '') + '）。<br>' +
      'ElecKoi 里玩家没有 key 可填，而且会给玩家添第二份钱 —— ' +
      '可以在顶部的「辅助任务」中换成子智能体。' +
      '</div>';
  }

  /* ============================================================
     **一张应用页都没有时，右栏整块（含「导出原生卡」）都不画。**
     ------------------------------------------------------------
     而「导出三件套」跟应用页没关系 —— 它是给玩家的交付包
     （卡 + 前端 ZIP + 导入说明）。galgame 那条路**本来就没有应用页**，
     按钮要是在右栏里，作者在最需要它的那一刻反而看不见它。
     所以这里补一份：只在「一条应用页都没有」时画，两种状态各一颗，不重复。
     ============================================================ */
  /* ============================================================
     **galgame 套装（2026-10-17 加）。**
     ------------------------------------------------------------
     用户：「美化里面，是否要做个专用的 galgame 的前端（包括状态栏）
            的模板，让玩家直接能做选择」

     四件专用模板（前端页 / 状态栏 / 场景切换 / 选项块）都在
     galgame套件.js 里；这儿只借一行位置，把那一块画在通用模板之前。
     **本文件只加这两段**：上面那些模板、下面那张列表都不动。
     ============================================================ */
  try {
    /* **普通卡不显示 galgame 套装区**（切普通卡后整块收起；切回来恢复）。 */
    var 是G套 = !专用界面 && ((typeof 是GAL卡 === 'function') ? 是GAL卡() : true);
    if (是G套 && window.GAL套件 && typeof window.GAL套件.画分区 === 'function') h += window.GAL套件.画分区();
    /* 普通卡没有 galgame 套装区：同一条「应用当前效果」横条放到同一位置 */
    if (!是G套 && typeof window.更新到卡横条 === 'function') h += window.更新到卡横条();
  } catch (e) {}
  if (!APPS.items.length) {
    /* 空态交给「玩家页」那块画（B38-5）：作者原话「这下面都没模板了。」
       只说一句"还没有"等于没说 —— 空态要给出**为什么空**和**怎么来**两条路
       （＋ 新建页面 / ⬆ 上传模板 JSON）。玩家页没装上（老页面缓存）时退回原来那句。 */
    var 空图 = '';
    try {
      if (!专用界面 && typeof 玩家页 !== 'undefined' && 玩家页 && typeof 玩家页.空态HTML === 'function') 空图 = 玩家页.空态HTML();
    } catch (eE) { 空图 = '' }
    h += 空图 || '<div class="rempty">还没有应用页。<br>下面挑一个模板开始。</div>';
    h += '<div class="apf-wrap"><div class="apf-code-h"><b>交付给玩家</b>' +
      '<span class="apf-code-tag">完成界面设置后，点顶部步骤「试玩与交付」导出。</span></div></div>';
  } else {
    h += '<div class="apgrid">';

    /* 左：列表 */
    h += '<div class="apcol">';
    APPS.items.forEach(function (it, i) { h += app列表项(it, i); });
    h += '</div>';

    /* 右：表单 + 预览 */
    var item = APPS.items[APPS_选];
    h += '<div class="apcol">';
    if (item) {
      var t = app模板(item.模板);
      var p = app参数(item);
      var 导了 = app已导出(item);
      var 当前名 = String(item.标题 || '').trim() || (t ? t.名 : '未命名');
      var 目标 = esc(String(item.id != null ? item.id : ''));
      h += '<div class="apcurrent" data-ap-target-id="' + 目标 + '">';
      h += '<div class="apcurrent-title">当前效果：<b>' + esc(当前名) + '</b></div>';
      h += '<div class="apcard-act apcurrent-act">';
      h += '<button type="button" class="rmv" data-ap-mv="' + APPS_选 + ':-1" data-ap-target-id="' + 目标 + '"' +
        (APPS_选 === 0 ? ' disabled' : '') + ' title="上移当前效果" aria-label="上移效果：' + esc(当前名) + '">↑ 上移</button>';
      h += '<button type="button" class="rmv" data-ap-mv="' + APPS_选 + ':1" data-ap-target-id="' + 目标 + '"' +
        (APPS_选 === APPS.items.length - 1 ? ' disabled' : '') + ' title="下移当前效果" aria-label="下移效果：' + esc(当前名) + '">↓ 下移</button>';
      h += (导了 ? '<button type="button" class="rmv" data-ap-un="' + APPS_选 + '" data-ap-target-id="' + 目标 +
        '" title="从卡上撤下效果，保留这条配置" aria-label="从卡撤下效果：' + esc(当前名) + '">从卡撤下效果</button>' : '');
      h += '<button type="button" class="rdel" data-ap-del="' + APPS_选 + '" data-ap-target-id="' + 目标 +
        '" title="只删配置；已进卡的效果仍在卡上" aria-label="删除效果配置：' + esc(当前名) + '">删除效果配置</button>';
      h += '</div></div>';

      /* ============================================================
         **顶上这一条是主操作 —— 做完了就往卡里放。**
         ------------------------------------------------------------
         用户：「优化应用页的ui，让一些按钮更加突出显眼，
               比如应用当前效果，添加卡的变量这些比较重要的地方。」

         原来「更新卡里」混在左边列表每张卡的小按钮排里（class rmv / rsave），
         和「往上挪」「删掉」一个分量 —— 作者填完一屏参数，得回头去左边找。
         现在把它提到右栏最顶、整条铺开、主题色。
         ============================================================ */
      /* 用户 2026-10-19：「应用当前效果」挪到套装区底部（所有美化完成后统一的确定），
         这里只留「＋ 添加卡的变量」，整条铺开做成单独的按钮。 */
      /* 用户 2026-10-19：这颗按钮什么时候能按、什么时候不用按，要写清楚（并给出禁用原因） */
      var 变量需求 = [];
      try { 变量需求 = (app参数(item).变量 || []).map(function (x) { var t = String(x || '').trim(); return t ? (t.split('/').pop() || t) : '' }).filter(Boolean) } catch (eVR) {}
      var 已有表 = null;
      try { 已有表 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : null } catch (eVT) {}
      var 缺变量 = null, 不能按原因 = '';
      if (!变量需求.length) 不能按原因 = '这条模板不需要新变量（面板是纯交互的，没有要建的东西）';
      else if (!已有表) 不能按原因 = '变量表还没读回来 —— 等一两秒再点，或先去「变量」页看一眼再回来';
      else {
        var 已有名 = {};
        已有表.forEach(function (v) { if (v && v.title) 已有名[String(v.title)] = 1 });
        缺变量 = 变量需求.filter(function (x) { return !已有名[x] });
        if (!缺变量.length) 不能按原因 = '这条面板要的变量卡里都已经有了（再点也不会有变化）';
      }
      var 能按 = !!(缺变量 && 缺变量.length);
      h += '<div class="apact apact-one">';
      h += '<button class="apact-2" data-ap-vars="' + APPS_选 + '"' + (能按 ? '' : ' disabled') +
        ' title="' + esc(能按
          ? ('把这条面板要显示的变量一次建进卡里（这次会建 ' + 缺变量.length + ' 个：' + 缺变量.slice(0, 4).join('、') + (缺变量.length > 4 ? '…' : '') + '）—— 建完在「变量」页能改类型和初值')
          : ('现在不用按：' + 不能按原因)) + '">＋ 添加卡的变量（这条面板要显示的变量，一次建进卡里）</button>';
      h += 问 ? 问('什么时候按：面板里写了「要显示哪些变量」，而卡里还没有这些变量时按 —— 它会按面板列的名字一次建好（重名会自动跳过，不会建重复）。' +
        ' 什么时候不用按：① 卡里已经全有了（按钮会变灰并写明原因）；② 这条模板是纯交互的，本来就不要变量；③ 变量表还没读回来（等一两秒）。' +
        ' 另外：「变量」页也能手动一个个建；导出前建议先按一次，免得面板引用到不存在的变量。') : '';
      h += '<button class="apact-3" data-ap-see="1" title="在下面看它长什么样">看效果</button>';
      h += '</div>';
      h += '<div class="apact-note">' + (导了
        ? '已经进卡了 —— 改完参数后在「保存界面设置」中点「应用当前效果」覆盖那一条。'
        : '还没进卡 —— 在「保存界面设置」中点「应用当前效果」才会出现在卡里。') + '</div>';

      h += '<div class="rcard rc-accent">';
      h += '<div class="rfld"><span>叫什么</span><input class="apf-in" data-ap-title="' + APPS_选 +
        '" value="' + esc(item.标题 || '') + '" placeholder="' + esc(t ? t.名 : '') + '（留空就用模板名）"></div>';
      h += '<div class="rfld"><span>用哪个模板</span>';
      h += '<div class="apf-tpl">';
      可用模板().forEach(function (x) {
        h += '<button class="apf-tplb' + (x.id === item.模板 ? ' on' : '') + '" data-ap-tpl="' + APPS_选 + ':' + x.id +
          '" title="' + esc(x.一句) + '">' + esc(x.名) + '</button>';
      });
      h += '</div></div>';
      if (app手写了(item)) {
        h += '<p class="apf-warn">你手改过下面的代码 —— <b>这些参数改了就不生效了</b>。' +
          '想回到「改参数」的方式，点代码框上面的「从模板重新生成」。</p>';
      }
      if (t) {
        try {
          if (typeof 是GAL卡 === 'function' && !是GAL卡() && String(t.id || '').indexOf('gal-') === 0) {
            h += '<p class="apf-warn"><b>当前是普通卡</b>：这条用的是 galgame 专属模板 —— 切回 galgame 或换一个普通模板；内容不会丢。</p>';
          }
        } catch (e) {}
        h += '<p class="apf-note">' + esc(t.一句) + '　<code>' + esc((t.接口 || []).join(' · ')) + '</code></p>';
        (t.字段 || []).forEach(function (f) {
          /* ============================================================
             **能藏起来的一律收进下拉条**（用户：「ui 要简洁，一眼看到重点」）。
             ------------------------------------------------------------
             ① 模板标了「进阶」的字段 → 整块进 <details>，不占地方；
             ② 标了「选变量」的（开局 / 进度条）→ 上面是「点一下就能加」的变量表，
                原文那一串由 app字段控件 收进另一个 <details>。
             ============================================================ */
          if (f.进阶) {
            h += '<details class="apf-adv"><summary>' + esc(f.标签) + '</summary>' +
              (f.说明 ? '<em class="apf-tip">' + esc(f.说明) + '</em>' : '') +
              app字段控件(APPS_选, f, p[f.键]) + '</details>';
            return;
          }
          h += '<div class="rfld"><span>' + esc(f.标签) +
            (f.说明 ? '　<em>' + esc(f.说明) + '</em>' : '') + '</span>' +
            app字段控件(APPS_选, f, p[f.键]) + '</div>';
          if (!f.选变量) h += app芯片(APPS_选, f, p[f.键]);
        });
      }
      h += '</div>';

      底部设定 = app设定块(item);   /* 挪到最下面的统一折叠里（用户 2026-10-19） */

      /* ============================================================
         **详细模式：直接改页面代码。**
         ------------------------------------------------------------
         简单模式是「挑模板 + 填空」；详细模式把**生成出来的那一整段**
         摆出来让你改 —— 高端作者可以在这儿写模板给不了的东西。
         ============================================================ */
      /* ============================================================
         **代码框只在详细模式出现。**
         ------------------------------------------------------------
         简单模式是「挑模板 + 填空」—— 摆一个巨大的代码框在那儿，
         新手会以为「这是必须填的」，然后去动它（一动参数就不生效了）。
         （测试里钉着这条：简单模式不该出现 data-ap-code。）
         ============================================================ */
      if (STATE.ui === 'full') {
      h += '<div class="apf-code">';
      h += '<div class="apf-code-h"><b>页面代码</b>' +
        '<span class="apf-code-tag">' + (app手写了(item) ? '✎ 你手写的（参数不生效）' : '跟着模板自动生成') + '</span>';
      h += '<button class="rsave" data-ap-code-save="' + APPS_选 + '">按这段改</button>';
      /* **按钮一直在，只是没手写的时候是灰的。**
         原来写成「手写过才画出来」—— 那作者第一次进来根本不知道有这个功能。
         灰着比看不见好：看得见 = 知道「改坏了还能回来」。 */
      h += '<button class="rmv" data-ap-regen="' + APPS_选 + '"' + (app手写了(item)
        ? ' title="丢掉手写的，回到模板生成"'
        : ' disabled title="现在这份就是模板生成的 —— 手改过之后这个按钮才有用"') + '>从模板重新生成</button>';
      h += '</div>';
      var 生成错 = app生成错了(item);
      if (生成错) h += '<div class="apf-err">这段代码生成的时候就出错了，先修好再导出：<br><br>' + esc(生成错) + '</div>';
      h += '<textarea class="rmono apf-code-ta" data-ap-code="' + APPS_选 + '" rows="14" spellcheck="false"' +
        ' placeholder="生成好的页面代码会显示在这儿，也可以直接改">' + esc(app代码框内容(item)) + '</textarea>';
      h += '<div class="apf-h">改完点「按这段改」才生效。改过之后上面那些参数就不起作用了 —— ' +
        '想回去就点「从模板重新生成」。</div>';
      h += '</div>';
      }
    } else {
      h += '<div class="rempty">左边挑一条，或者下面加一条。</div>';
    }

    /* ============================================================
       下半区合成**一个**折叠（用户 2026-10-19）：
       设定库格式规定 + 预览 / 导出原生卡 / 交付三件套 全在里面，默认收起。
       ============================================================ */
    var 底部开1 = (app底部开 === true);
    h += '<details class="ap-bottom-fold" data-ap-bottom-fold="1"' + (底部开1 ? ' open' : '') + '>';
    h += '<summary class="ap-bottom-sum">📚 设定库格式规定与预览' +
      '<span class="ap-bottom-tag">' + (底部开1 ? '收起' : '这一整块平时收着，第一眼只看上面那条应用') + '</span></summary>';
    h += 底部设定;
    h += '<style>' +
      '.apf-wrap.apf-big{position:fixed;inset:12px;z-index:1000;display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;padding:12px;background:#1b1b21;box-shadow:0 0 0 100vmax rgba(0,0,0,.72)}' +
      '.apf-wrap.apf-big .apf-code-h,.apf-wrap.apf-big .apf-h{flex:none}' +
      '.apf-wrap.apf-big .apf-frame{flex:1;min-height:0}' +
      '.apf-wrap.apf-big #app-pv{height:100%!important}' +
      '</style>';
    h += '<div class="apf-wrap">';
    h += '<div class="apf-code-h"><b>看效果</b>' +
      '<span class="apf-code-tag">在工作室里用假数据先跑一遍 —— 不用每次都导进卡里试</span>' +
      '<button class="rsave" data-app-pv="1">重新预览</button>' +
      '<button class="rsave apf-play" data-app-pv-big="1" aria-controls="app-pv" aria-expanded="false" title="铺开来真的点一点：点按钮、播放、开链接">⛶ 放大预览</button></div>';
    h += '<div class="apf-frame"><iframe id="app-pv" sandbox="allow-scripts allow-same-origin" style="width:100%;height:' + APP_PVH + 'px;border:0;background:#1b1b21"></iframe></div>';
    h += '<div class="apf-h">预览里读的是<b>假数据</b>（变量值、设定条目都是编的）—— ' +
      '真进到卡里才是真数据。</div>';
    h += '</div>';
    h += '</details>';   /* 下半区统一折叠到此为止 */

    h += '</div>';   /* apcol 右 */
    h += '</div>';   /* apgrid */
  }

  /* 模板区已经不在这儿了 —— 挪到 `.apgrid` **上面**（2026-10-24 第二版）。
     用户原话：「你这个跳转的位置还是不对，不能直接跳转到美化页的最下面。」
     根因就是它长在页面最末：`scrollIntoView` 再准也只能滚到最底下。
     现在由「开始区」在列表上方画，这里只留一行指路（万一有人滚到底）。 */
  h += '<div class="apadd-tail">找模板？<b>在上面「① 从这里开始」</b> —— ' +
    '新页面都从那加；加完右边填参数，点「应用当前效果」才进卡。</div>';
  if (专用界面) h += '</details>';

  el.innerHTML = h;
  if (typeof 角色素材库页 !== 'undefined') 角色素材库页.挂接(el);
  if (专用界面) {
    window.战斗模组页.挂接宝可梦外观(el.querySelector('[data-pokemon-appearance]'), 原OP);
    if (typeof opMountPokemonFirstScreen === 'function') opMountPokemonFirstScreen(el.querySelector('[data-op-pk-first-screen]'));
  } else if (原OP) window.待应用?.清('apps-op');
  /* **从别的页跳过来要落到具体那一条**（2026-10-24）：
     日常模组点「去美化页 → 新建开场填写」时，会先设 `美化要定位='开场填写'`；
     这里渲染完把它滚到中间、闪两下。不然作者面对 20 个按钮还得自己找。 */
  try {
    var 定位 = String(根.美化要定位 || '');
    根.美化要定位 = '';
    if (定位) setTimeout(function () {
      try {
        /* **先滚到模板区，再找那一颗**（2026-10-24 第二版）。
           模板区从页面最末挪到了制作区下面，所以「滚到中间」现在真的落在上半屏 ——
           原来的问题是它在最底下，怎么滚都只能到页尾。 */
        var 区 = document.getElementById('ap-start');
        if (区 && 区.scrollIntoView) 区.scrollIntoView({ block: 'start' });
        /* 先给整块一个「你到了」的提示条（比只闪一颗按钮稳 —— 万一名字对不上也能看见） */
        if (区) {
          var 提 = document.createElement('div');
          提.className = 'apstart-jump';
          提.setAttribute('data-ap-jump', '1');
          提.innerHTML = '👇 刚刚从别的页跳过来：点下面高亮的 <b>' + esc(定位) + '</b> —— ' +
            '会先给你看它长什么样、检查缺什么，再点「就用这个」才建。';
          if (区.firstChild && 区.insertBefore) 区.insertBefore(提, 区.firstChild);
          setTimeout(function () { try { if (提.parentNode) 提.parentNode.removeChild(提) } catch (eJ) {} }, 12000);
        }
        var 钮们 = el.querySelectorAll('[data-ap-new]');
        var 目 = null;
        for (var i = 0; i < 钮们.length; i++) {
          if (String(钮们[i].textContent || '').indexOf(定位) >= 0) { 目 = 钮们[i]; break }
        }
        if (目) {
          目.classList.add('ap-flash');
          setTimeout(function () { try { 目.classList.remove('ap-flash') } catch (e2) {} }, 6000);
        }
        /* **意图明确就直接把确认卡弹出来**（2026-10-24 第二版）。
           从「日常模组 → ⚡ 用模板做」跳过来的作者，要的就是「开场填写」这一页；
           让人再自己找一遍、再点一遍，等于入口白给。
           确认卡里照样有「取消」，不想要随时关。 */
        var 对得上 = { '开场填写': 'setup-single', '状态栏': 'gal-hud', '进度条': 'bars' }[定位];
        if (对得上 && 可用模板().some(function (x) { return x.id === 对得上 })) {
          setTimeout(function () { try { 开模板确认(对得上) } catch (eO) {} }, 240);
        }
      } catch (e1) {}
    }, 40);
  } catch (e0) {}
  /* 普通卡：模板一确定就把 say 协议写进「输出格式规定」（实测 G1；幂等，多调不要紧） */
  if (!专用界面) 同步普通卡格式();
  画应用格式弹窗();
  app预览稍后();
  /* galgame 套装那四张预览卡：它们各自的 iframe 要画一遍。 */
  try { if (window.GAL套件 && typeof window.GAL套件.画预览们 === 'function') window.GAL套件.画预览们(); } catch (e) {}
}

/* ============================================================
   预览 —— 把生成的页面塞进一个 iframe 里跑
   ============================================================ */
/* ============================================================
   **试玩：把这一条应用铺开来真的点。**
   ------------------------------------------------------------
   用户：「前端和状态栏还要能在这个板块能被点击使用，播放音乐视频等，
   直观展示网页链接的东西 —— 就相当于一个可以直接游玩的卡的界面。」

   右栏那块预览只有 ' + APP_PVH + ' 像素高，点得着但看不见全貌。
   这个按钮把同一份页面铺成一大块（盖住应用页），而且：
     · **点击真的会响应** —— 就是那个 iframe 在跑，不是截图；
     · 允许 autoplay / 全屏（ElecKoi 的帧也带 autoplay，这儿对齐）；
     · 数据还是假的（变量、设定条目都是编的），真数据要进卡里才有。
   ============================================================ */
function app试玩Esc(e) {
  if (e.defaultPrevented) return;
  if (e.key !== 'Escape' && e.key !== 'Esc') return;
  var f = document.getElementById('app-pv');
  var 层 = f && f.closest ? f.closest('.apf-big') : null;
  if (!层) return;
  e.preventDefault();
  app关试玩();
}
function app开试玩() {
  var f = document.getElementById('app-pv');
  var 层 = f && f.closest ? f.closest('.apf-wrap') : null;
  if (!层) return;
  层.classList.add('apf-big');
  var b = 层.querySelector('[data-app-pv-big]');
  if (b) {
    b.textContent = '⛶ 收起预览';
    b.setAttribute('aria-expanded', 'true');
    b.title = '收起预览（Esc）';
  }
  document.addEventListener('keydown', app试玩Esc);
  try {
    if (f.contentDocument) f.contentDocument.addEventListener('keydown', app试玩Esc);
  } catch (e) {}
}
function app关试玩() {
  var f = document.getElementById('app-pv');
  var 层 = f && f.closest ? f.closest('.apf-wrap') : null;
  document.removeEventListener('keydown', app试玩Esc);
  try {
    if (f && f.contentDocument) f.contentDocument.removeEventListener('keydown', app试玩Esc);
  } catch (e) {}
  if (!层) return;
  层.classList.remove('apf-big');
  var b = 层.querySelector('[data-app-pv-big]');
  if (b) {
    b.textContent = '⛶ 放大预览';
    b.setAttribute('aria-expanded', 'false');
    b.title = '铺开来真的点一点：点按钮、播放、开链接';
  }
}

/* ============================================================
   **预览任意一条**（2026-10-24 抽出来）
   ------------------------------------------------------------
   原来只有 `app画画预览(id)`，它写死读 `APPS.items[APPS_选]`。
   现在「模板确认卡」要预览**还没建出来**的那一条（`{模板:id, 参数:{}}`），
   所以把「画一个 item」和「画当前选中那条」拆成两层：
     app画一项(item, 目标id)  ← 谁都能调
     app画画预览(id)          ← 画当前选中的（老调用点一个字不用改）
   ============================================================ */
function app画一项(item, 目标id) {
  var f = document.getElementById(目标id || 'app-pv');
  if (!f) return;
  if (!item) { f.srcdoc = ''; return }
  var t = app模板(item.模板);
  var 文 = app生成(item);
  /* 宏换成假值 —— 见 app替宏 那段（纯值档不换就看不到东西） */
  文 = app替宏(文);
  if (!文 && !(t && t.原样)) {
    f.srcdoc = '<!doctype html><meta charset="utf-8"><body style="background:#1b1b21;color:#8b8ba3;font:13px sans-serif;padding:16px">这个模板还没生成出东西来。</body>';
    return;
  }
  if (t && t.原样) {
    /* ============================================================
       **自定义正则的预览：先把 $1 / $& 换成示例。**
       ------------------------------------------------------------
       不换的话，作者看到的是一整块写着 `$1` 的占位符 ——
       那样预览等于没预览（看不出样式到底好不好看）。
       ============================================================ */
    var 样 = String(文).replace(/\$&/g, '【这里放匹配到的整段原文】').replace(/\$(\d)/g, function (m, n) { return '【第 ' + n + ' 个括号里的内容】' });
    f.srcdoc = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<style>html,body{margin:0;padding:14px;background:#1b1b21;color:#e3e3ec;' +
      'font:14px/1.7 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}</style>' +
      '</head><body>' + 样 + '</body></html>';
    return;
  }
  /* 预览时补一份假数据 —— 见 app加假数据 那段 */
  f.srcdoc = app加假数据(文);
}

/** 画「当前选中那一条」——老调用点全走这儿 */
function app画画预览(目标id) {
  app画一项(APPS.items[APPS_选], 目标id);
}

function app预览刷新() {
  var item = APPS.items[APPS_选];
  var 签 = item ? (item.id + '|' + String(item.模板 || '') + '|' + JSON.stringify(item.参数 || {}) + '|' + String(item.手写 || '').length) : '';
  /* ============================================================
     **帧是刚重建的就一定要重画。**
     ------------------------------------------------------------
     只看签名会漏：`renderApps` 每次都把 `#apps` 的 innerHTML 换掉，
     于是那个 iframe **是个全新的空壳** —— 而签名没变，
     判定「画过了」直接返回，**新帧就永远白着**。

     踩到的样子：加了一条、右边预览框一片空白，点「重新预览」才有。
     （「重新预览」是强制画的，所以那条路正常。）
     ============================================================ */
  var f = document.getElementById('app-pv');
  var 帧是空的 = !f || !String(f.srcdoc || '').length;
  if (签 === APP_预览签 && !帧是空的) return;
  APP_预览签 = 签;
  app画画预览();
}

/* 打字的时候不想每敲一个字母就重建 iframe（会闪）——
   拖一小会儿再画。 */
var APP_预览钟 = null;
function app预览稍后() {
  if (APP_预览钟) clearTimeout(APP_预览钟);
  APP_预览钟 = setTimeout(function () { APP_预览钟 = null; app预览刷新(); }, 260);
}


/* ============================================================
   点 / 打字
   ============================================================ */
function app说(文) {
  try { if (typeof 说一句 === 'function') 说一句(文) } catch (e) {}
}

/* ============================================================
   **「添加卡的变量」—— 面板要显示的变量，一次建进卡里。**
   ------------------------------------------------------------
   用户点名要这个按钮显眼：「比如应用当前效果，添加卡的变量这些
   比较重要的地方。」

   为什么需要它：状态面板要「照变量页那棵树写全」的路径，
   而作者写面板的时候卡里往往**还没有这些变量** ——
   于是他得跑去变量页一个个手建、名字还得跟面板里写的一模一样。
   现在反向来：面板里写了什么，就照着建什么。

   **重名的跳过，不覆盖。** 覆盖会悄悄改掉卡里已有的东西 ——
   那种「我什么都没动，它怎么变了」最难查。

   **顺手把变量更新规定补上。** 建了变量没人更新，面板还是一片「—」，
   所以建完顺带同步一次格式规定（那条会告诉 AI 每轮更新它们）。
   ============================================================ */
function app添加变量(i) {
  var item = APPS.items[i];
  if (!item) return;
  if (typeof VARS === 'undefined' || !VARS || !VARS.variables) { alert('变量页还没读回来，等一下再点。'); return }
  /* 面板里填的路径：可能是「组/名」，也可能只有「名」。**取最后一段当变量名。** */
  var 要 = (app参数(item).变量 || []).map(function (x) {
    var s = String(x || '').trim();
    return s ? (s.split('/').pop() || s) : '';
  }).filter(Boolean);
  if (!要.length) {
    alert('这条面板还没有要显示的变量。\n先在「要显示哪些」那个框里点几个（或者自己写几行），再来点这个。');
    return;
  }
  var 有 = {};
  VARS.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = true });
  var 加 = [], 过 = [];
  要.forEach(function (名) { if (有[名]) { 过.push(名); return } 有[名] = true; 加.push(名) });
  if (!加.length) { app说('这些变量卡里都有了：' + 过.join('、') + ' —— 一个都没重复建'); return }
  if (!confirm('要给这张卡加 ' + 加.length + ' 个变量吗？\n\n' + 加.join('、') +
    (过.length ? ('\n\n（这 ' + 过.length + ' 个已经有了，跳过：' + 过.join('、') + '）') : '') +
    '\n\n加完在「变量」那页能改类型和初值。')) return;
  var 加成功 = [];
  加.forEach(function (名) {
    var nv = newVarItem();
    nv.title = 名;
    nv.type = 'number';
    nv.defaultValue = '0';
    nv.description = '给「' + (String(item.标题 || '').trim() || '应用面板') + '」用的';
    nv.readMode = 'required';
    nv.order = VARS.variables.length;
    VARS.variables.push(nv);
    加成功.push(名);
  });
  try {
    if (typeof vSaveVars === 'function') vSaveVars();
    else if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars();
  } catch (e) { app说('加进去了，但没存住：' + ((e && e.message) || e)); return }
  /* 建完顺手把格式规定同步一遍 —— 那条会告诉 AI「每轮更新这些变量」 */
  try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
  app说('加了 ' + 加成功.length + ' 个变量' + (过.length ? '，跳过 ' + 过.length + ' 个已有的' : '') +
    ' —— 去「变量」那页能看到');
  render();
}

document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  var el;
/* ---------- 美化页的「插入素材」口 ---------- */
  if (t.id === 'gal-write-all') { 美化一键落库(); return }
  if (t.getAttribute && t.getAttribute('data-go-bind')) {
    切页('story', function () {
      app说('点要触发的节点 → 右栏「节点内演出」→ ＋加一条演出，类型选 CG/音频，值填素材用途名。');
    });
    return;
  }
  if (t.getAttribute && t.getAttribute('data-bind-later')) {
    try { CARDINFO.待绑定素材 = [] } catch (e) {}
    app说('好的，先放着 —— 记得之后去导图绑触发点（素材不会自己出现）。');
    if (typeof render === 'function') render();
    return;
  }
  /* 模板没确定 → 绑定冻结：这两颗按钮在冻结时也已经 disabled，这里再挡一次（键盘/旧页面也拦住） */
  var 制冻 = '';
  try { if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') 制冻 = 制作区.冻结原因(); } catch (e) {}
  if (t.id === 'gal-ins-pick') {
    try { if (typeof 插入素材就地上传 === 'function') 插入素材就地上传(); else if (typeof 去素材中心 === 'function') 去素材中心(); } catch (e) {} return
  }
  if (t.id === 'gal-ins-picklib') { try { if (typeof 从媒体库选素材 === 'function') 从媒体库选素材(t); } catch (e) {} return }
  if (t.id === 'gal-ins-add') {
    if (制冻 && (美化插入绑定 || 当前素材类() === '立绘')) { app说(制冻); return }
    美化插入素材(); return
  }
  if (t.id === 'gal-ins-ai') { 美化素材AI(); return }
  if (t.getAttribute && t.getAttribute('data-gal-ins-aiclr')) { 美化插入AI说明 = ''; if (typeof render === 'function') render(); return }
  /* ---------- 格式那一节 ---------- */
  el = t.closest('[data-ap-fmt-open]');
  if (el) { 开应用格式弹窗(parseInt(el.getAttribute('data-ap-fmt-open'), 10) || 0); return }
  el = t.closest('[data-ap-fmt-close]');
  if (el) { 关应用格式弹窗(); return }
  el = t.closest('[data-ap-fmt-auto]');
  if (el) {
    var ii = parseInt(el.getAttribute('data-ap-fmt-auto'), 10);
    var it0 = APPS.items[ii];
    if (it0 && 应用格式手写(it0) && !confirm('丢掉你手写的那一节，改回跟模板自动走？\n\n（手写的那份会被模板给的那份替掉）')) return;
    应用格式回自动(ii);
    关应用格式弹窗();
    app说('这一节改回跟模板自动走了');
    render();
    return;
  }
  el = t.closest('[data-ap-fmt-save]');
  if (el) {
    if (!APP_格式弹窗) return;
    var 弹窗 = APP_格式弹窗;
    var 题盒 = document.getElementById('apfmt-title');
    var 文盒 = document.getElementById('apfmt-ta');
    var 新文 = 文盒 ? String(文盒.value) : '';
    var 新题 = 题盒 ? String(题盒.value) : '';
    var 目 = 找应用格式项(弹窗 && 弹窗.定位);
    if (!目) {
      app说('应用页里那条已经删了');
      关应用格式弹窗();
      return;
    }
    var 当前位 = APPS.items.indexOf(目);
    var 存号 = (弹窗.存号 || 0) + 1;
    弹窗.存号 = 存号;
    /* 空 = 清掉这一节；和模板给的一样 = 不存手写（这样以后模板改了能跟着变） */
    var 存文 = '';
    var 存题 = 新题;
    var 存话 = '这一节清空了 —— 设定库里那一条也会跟着少一节';
    if (新文.trim()) {
      var 自 = app格式自动(目);
      var 同模板 = 自 && String(自.格式正文 || '') === 新文;
      存文 = 同模板 ? '' : 新文;
      存题 = 同模板 ? '' : 新题;
      存话 = 同模板 ? '和模板给的一样，就不用另存一份了' : '这一节存好了 —— 卡里那条设定立刻跟着变';
    }
    存应用格式(当前位, 存文, 存题, function (成) {
      if (!成) {
        if (APP_格式弹窗 === 弹窗 && 弹窗.存号 === 存号) app说('没存上，再试一次');
        return;
      }
      if (APP_格式弹窗 !== 弹窗 || 弹窗.存号 !== 存号) return;
      var 后目 = 找应用格式项(弹窗.定位);
      if (!后目 || 后目 !== 目) return;
      if (typeof 安排同步格式 === 'function') 安排同步格式();
      else if (typeof 同步格式条目 === 'function') 同步格式条目();
      var 后文 = 文盒 ? String(文盒.value) : '';
      var 后题 = 题盒 ? String(题盒.value) : '';
      if (后文 !== 新文 || 后题 !== 新题) return;
      app说(存话);
      关应用格式弹窗();
    });
    render();
    return;
  }
  /* ---------- 主操作 ---------- */
  el = t.closest('[data-ap-out]');
  if (el) {
    var oi = parseInt(el.getAttribute('data-ap-out'), 10) || 0;
    美化保存执行('current', oi);
    return;
  }
  el = t.closest('[data-ap-vars]');
  if (el) { app添加变量(parseInt(el.getAttribute('data-ap-vars'), 10) || 0); return }
  el = t.closest('[data-ap-see]');
  if (el) {
    var f = document.getElementById('app-pv');
    if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center', behavior: 'smooth' });
    APP_预览签 = '';
    app预览刷新();
    return;
  }
  el = t.closest('[data-app-pv]');
  if (el) { APP_预览签 = ''; app预览刷新(); app说('重新画了'); return }
  el = t.closest('[data-app-pv-big]');
  if (el) {
    if (el.getAttribute('aria-expanded') === 'true') app关试玩();
    else app开试玩();
    return;
  }

  /* ---------- 列表 ---------- */
  /* **点模板先出确认卡，不立刻建**（2026-10-24 第二版）：
     用户要的是「选择模板 → 检查是否匹配 → 按确定 → 所有都自动配好」。
     原来一点就建，作者还没看清长什么样、卡里已经多一条了。 */
  el = t.closest('[data-ap-new]');
  if (el) {
    APP_预览签 = '';
    开模板确认(el.getAttribute('data-ap-new'));
    return;
  }
  el = t.closest('[data-ap-pack]');
  if (el) { 开整套确认(); return }
  el = t.closest('[data-aptpl-x]');
  if (el) { 关模板确认(); return }
  el = t.closest('[data-aptpl-ok]');
  if (el) { 建模板(确认要建清单()); return }
  el = t.closest('[data-ap-del]');
  if (el) {
    var 删id = el.getAttribute('data-ap-target-id');
    var 删项 = APPS.items[APPS_选];
    if (!删id || !删项 || String(删项.id) !== 删id) 删项 = 找应用格式项(应用格式定位({id:删id}));
    if (!删项) return;
    var 删来源 = 应用来源, 删工程 = STORE.project, 删仓 = STORE.vault;
    if (STORE.live && !当前应用来源(删来源)) return;
    if (!confirm('删掉这一条？\n\n（只从应用页删掉，卡里那条正则要另外点「撤回」）')) return;
    var 删选 = APPS_选, 删前选 = APPS.items[删选];
    STORE.saveApps([删项.id]).then(function (r) {
      if (!r || !r.ok) { if (!r || !r.stale) 说一句((r && r.因为) || '页面效果未删除'); return; }
      if (STORE.project !== 删工程 || STORE.vault !== 删仓 || (STORE.live && !当前应用来源(删来源))) return;
      if (APPS_选 === 删选) {
        var 新选 = APPS.items.indexOf(删前选);
        APPS_选 = 新选 < 0 ? Math.max(0,Math.min(删选,APPS.items.length-1)) : 新选;
        if (新选 < 0) APP_预览签 = '';
      }
      render();
    });
    return;
  }
  el = t.closest('[data-ap-un]');
  if (el) {
    var 撤id = el.getAttribute('data-ap-target-id');
    var 撤项 = APPS.items[APPS_选];
    if (!撤id || !撤项 || String(撤项.id) !== 撤id) 撤项 = 找应用格式项(应用格式定位({id:撤id}));
    if (!撤项) return;
    var 撤来源 = 应用来源, 撤工程 = STORE.project, 撤仓 = STORE.vault;
    if (STORE.live && !当前应用来源(撤来源)) return;
    if (!confirm('把这一条从卡里撤掉？\n\n（应用配置还在，随时能再点「应用当前效果」放回去）')) return;
    var 撤i = APPS.items.indexOf(撤项);
    if (撤i < 0) return;
    app撤回(撤i).then(function (r) {
      if (STORE.project !== 撤工程 || STORE.vault !== 撤仓 || (STORE.live && !当前应用来源(撤来源))) return;
      if (!r || !r.ok) { if (!r || !r.stale) 说一句((r && r.因为) || '没能从卡里撤回'); return; }
      if (r.stale) return;
      render();
      app说('从卡里撤掉了');
    });
    return;
  }
  el = t.closest('[data-ap-mv]');
  if (el) {
    var 移id = el.getAttribute('data-ap-target-id');
    var 移项 = APPS.items[APPS_选];
    if (!移id || !移项 || String(移项.id) !== 移id) 移项 = 找应用格式项(应用格式定位({id:移id}));
    if (!移项) return;
    var 移i = APPS.items.indexOf(移项);
    var mv = String(el.getAttribute('data-ap-mv')).split(':');
    var 步 = parseInt(mv[mv.length - 1], 10) || 0;
    if (移i < 0 || !步) return;
    步 = 步 < 0 ? -1 : 1;
    var 到 = 移i + 步;
    if (到 < 0 || 到 >= APPS.items.length) return;
    var 移来源 = 应用来源, 移工程 = STORE.project, 移仓 = STORE.vault;
    if (STORE.live && !当前应用来源(移来源)) return;
    var 移位 = APPS.items[到], 移选 = APPS.items[APPS_选];
    APPS.items[移i] = 移位;
    APPS.items[到] = 移项;
    if (移选 === 移项) APPS_选 = 到;
    else if (移选 === 移位) APPS_选 = 移i;
    var 移序 = APPS.items.slice();
    STORE.saveApps().then(function (r) {
      if (STORE.project !== 移工程 || STORE.vault !== 移仓 || (STORE.live && !当前应用来源(移来源))) return;
      if (r && r.ok) return;
      if (r && r.stale) return;
      var 同序 = 移序.length === APPS.items.length;
      for (var k = 0; 同序 && k < 移序.length; k += 1) if (移序[k] !== APPS.items[k]) 同序 = false;
      var 现选 = APPS.items[APPS_选];
      if (同序) {
        APPS.items[移i] = 移项;
        APPS.items[到] = 移位;
        if (现选 === 移项) APPS_选 = 移i;
        else if (现选 === 移位) APPS_选 = 到;
        APP_预览签 = '';
      }
      render();
      说一句((r && r.因为) || '页面效果未保存');
    });
    render();
    return;
  }
  el = t.closest('[data-ap-tpl]');
  if (el) {
    var tt = String(el.getAttribute('data-ap-tpl')).split(':');
    var ti = parseInt(tt[0], 10) || 0, 新模板 = tt[1];
    var tit = APPS.items[ti];
    if (!tit || tit.模板 === 新模板) return;
    /* **换模板会把手写那份冲掉。** 手写过就先问一句。 */
    if (app手写了(tit) && !confirm('换模板会丢掉你手写的页面代码，继续？')) return;
    tit.模板 = 新模板;
    tit.手写 = '';
    /* 格式那一节：没手写过就跟着新模板走 */
    if (!应用格式手写(tit)) { tit.格式标题 = ''; }
    APP_预览签 = '';
    STORE.saveApps();
    if (typeof 待应用 !== 'undefined' && 待应用) 待应用.记('apps', '「美化」的改动还没写进卡里（要点「应用当前效果」）', 美化去应用);
    try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
    render();
    return;
  }
  el = t.closest('[data-ap-code-save]');
  if (el) {
    var ci = parseInt(el.getAttribute('data-ap-code-save'), 10) || 0;
    var cit = APPS.items[ci];
    var 框 = document.querySelector('[data-ap-code="' + ci + '"]');
    if (!cit || !框) return;
    var 正文 = String(框.value || '');
    var 自生 = '';
    try { var tm = app模板(cit.模板); 自生 = tm && tm.生成 ? String(tm.生成(app参数(cit)) || '') : '' } catch (e) {}
    cit.手写 = (正文.trim() === 自生.trim()) ? '' : 正文;
    APP_预览签 = '';
    STORE.saveApps();
    if (typeof 待应用 !== 'undefined' && 待应用) 待应用.记('apps', '「美化」的改动还没写进卡里（要点「应用当前效果」）', 美化去应用);
    render();
    app说(cit.手写 ? '按你写的这段跑了 —— 上面的参数不再生效' : '和模板生成的一样，没另存一份');
    return;
  }
  el = t.closest('[data-ap-regen]');
  if (el) {
    var ri = parseInt(el.getAttribute('data-ap-regen'), 10) || 0;
    var rit = APPS.items[ri];
    if (!rit) return;
    if (!confirm('丢掉你手写的代码，回到模板生成的那份？')) return;
    rit.手写 = '';
    APP_预览签 = '';
    STORE.saveApps();
    if (typeof 待应用 !== 'undefined' && 待应用) 待应用.记('apps', '「美化」的改动还没写进卡里（要点「应用当前效果」）', 美化去应用);
    render();
    app说('回到模板生成的了');
    return;
  }
  /* ============================================================
     **选变量芯片：点一下往「要填什么」里加一行。**
     ------------------------------------------------------------
     加的是**整行** `路径 | 显示名 | 类型 | 默认值`（开局模板要的形状），
     而上面那个 data-ap-chip 加的是光秃秃一个路径（状态面板那种形状）——
     两种形状不一样，所以是两个处理器，别合并。
     ============================================================ */
  el = t.closest('[data-ap-vchip]');
  if (el) {
    var vc = String(el.getAttribute('data-ap-vchip')).split('|');
    var vi = parseInt(vc[0], 10) || 0;
    var v键 = vc[1] || '', v路 = vc[2] || '', v名 = vc[3] || '', v型 = vc[4] || '文本', v默 = vc.slice(5).join('|');
    var 条 = APPS.items[vi];
    if (!条 || !v路) return;
    if (!条.参数) 条.参数 = {};
    /* 向导那种分步的：前面拼上「步骤名 | 」 */
    var 步选 = document.querySelector('[data-ap-vstep="' + vi + '"]');
    var 前 = (步选 && 步选.value) ? (步选.value + ' | ') : '';
    var 这行 = 前 + v路 + ' | ' + v名 + ' | ' + v型 + ' | ' + (v默 || '');
    var 现 = app行转列(条.参数[v键]);
    var 命中 = -1;
    for (var q = 0; q < 现.length; q++) {
      var 段 = String(现[q]).split('|').map(function (s) { return String(s).trim() });
      var 段路 = 段.length >= 5 ? 段[1] : 段[0];
      if (段路 === v路) { 命中 = q; break }
    }
    if (命中 >= 0) 现.splice(命中, 1); else 现.push(这行);
    条.参数[v键] = 现;
    APP_预览签 = '';
    if (!STORE.live || window.待应用?.有("apps")) {
      STORE.saveApps();
    } else {
      应用自动排(应用来源, 条);
    }
    if (!STORE.live && !应用格式手写(条)) {
      try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
    }
    render();
    return;
  }

  /* 点一下就填的芯片：变量 / 设定条目 */
  el = t.closest('[data-ap-chip]');
  if (el) {
    var cp2 = String(el.getAttribute('data-ap-chip')).split('|');
    var 位 = parseInt(cp2[0], 10) || 0;
    var 键 = cp2[1] || '';
    var 名 = cp2.slice(2).join('|');
    var 条 = APPS.items[位];
    if (!条) return;
    if (!条.参数) 条.参数 = {};
    var 现 = app行转列(条.参数[键]);
    var k2 = 现.indexOf(名);
    if (k2 >= 0) 现.splice(k2, 1); else 现.push(名);
    条.参数[键] = 现;
    /* **格式那一节要跟着重算。** 状态面板那节的正文里列着选了哪些变量 ——
       不重算的话，作者点了变量、格式里还是「还没选变量」。 */
    APP_预览签 = '';
    if (!STORE.live || window.待应用?.有("apps")) {
      STORE.saveApps();
    } else {
      应用自动排(应用来源, 条);
    }
    if (!STORE.live && !应用格式手写(条)) {
      try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
    }
    render();
    return;
  }
  /* 美化页顶部那排「相关页」入口（用户：别的功能都要与美化/导图两个中心一一对应） */
  el = t.closest('[data-glass-jump]');
  if (el) {
    var 去哪 = String(el.getAttribute('data-glass-jump') || '');
    if (去哪 === '素材') { if (typeof 去素材中心 === 'function') 去素材中心(); return }
    if (去哪) { 切页(去哪); return }
  }
  el = t.closest('[data-ap-goto]');
  if (el) {
    var 哪条 = String(el.getAttribute('data-ap-goto') || '');
    if (!哪条) return;
    if (!jumpTo(哪条)) app说('这条设定已经不存在，请重新选择');
    return;
  }

  /* ============================================================
     **「选中」这一支必须排在最后一个。**
     ------------------------------------------------------------
     导出 / 撤回 / 删 / 挪 / 换模板 那几个按钮**都在卡片里面**，
     而卡片本身带 `data-ap-pick`（点卡片 = 选中这一条）。

     这一支原来排在前面 —— 于是点「应用当前效果」会先撞上外层那张卡片，
     **永远走不到导出分支**。表现是「点了没反应」：
     正则一条没多、盘上也没有 regex.json，而且**不报任何错**。

     所以它必须排最后。（tests/00-all.js 里钉着这个顺序 ——
     不是钉「有没有这段代码」，而是钉位置。）
     ============================================================ */
  el = t.closest('[data-ap-pick]');
  if (el) {
    var pi = parseInt(el.getAttribute('data-ap-pick'), 10) || 0;
    if (pi === APPS_选) return;
    APPS_选 = pi;
    APP_预览签 = '';
    render();
    return;
  }
});

/* 打字：参数框和标题框 */
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t || !t.getAttribute) return;
  var fk = t.getAttribute('data-ap-f');
  if (fk) {
    var 位 = fk.indexOf(':');
    var i = parseInt(fk.slice(0, 位), 10) || 0;
    var 键 = fk.slice(位 + 1);
    var it = APPS.items[i];
    if (!it) return;
    if (!it.参数) it.参数 = {};
    var 型 = 'text';
    var tm = app模板(it.模板);
    (tm && tm.字段 || []).forEach(function (x) { if (x.键 === 键) 型 = x.类型 });
    it.参数[键] = (型 === 'lines') ? app行转列(t.value) : t.value;
    APP_预览签 = '';
    应用自动排(应用来源, it);
    /* 格式那一节等自动回执确认后再算：还有未确认改动时先不动格式，
       避免把草稿写进总表。离线没有回执，仍按旧法即时同步。 */
    if (!STORE.live && !应用格式手写(it)) {
      try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
    }
    if (型 !== 'lines') app预览稍后();
    return;
  }
  var tk = t.getAttribute('data-ap-title');
  if (tk !== null && tk !== undefined && tk !== '') {
    var ti = parseInt(tk, 10) || 0;
    var tit = APPS.items[ti];
    if (!tit) return;
    tit.标题 = t.value;
    APP_预览签 = '';
    应用自动排(应用来源, tit);
    return;
  }
  var ck = t.getAttribute('data-ap-code');
  if (ck !== null && ck !== undefined && ck !== '') { APP_预览签 = ''; app预览稍后(); return }
});


/* ============================================================
   **自定义正则 —— 自己写查找式和替换。**
   ------------------------------------------------------------
   用户：「还可以自行编写正则，存在这里。」

   「存在这里」= 存在**应用页**（apps.json）里，和那些面板一起管：
   一样能预览、能带一节格式规定、能「应用当前效果」。
   不想用模板的人把这一页当正则编辑器用也行。

   **它和前面几种模板的区别：**那几种都是「生成一个页面 → 包进围栏」，
   这个是**直接写替换文本**（模板上的 原样: true 就是标记这个）。
   所以出规则的时候不再包围栏、查找式也不再固定。
   ============================================================ */
APP_模板.push({
  id: 'raw',
  名: '自定义正则',
  一句: '自己写查找式和替换 —— 想做什么做什么，配置存在应用页这边。',
  接口: ['（随你）'],
  原样: true,
  字段: [
    { 键: '查找式', 标签: '查找式', 类型: 'text',
      默认: '/【状态】([\\s\\S]*?)【\\/状态】/g',
      说明: '写成 /正文/标志 的样子。标志里 g 是「全部匹配」，i 是不分大小写，m 是 ^$ 按行算。' },
    { 键: '替换', 标签: '替换成什么', 类型: 'area',
      默认: '<div style="margin:10px 0;padding:10px 12px;border:1px solid #33333e;border-radius:10px;background:#22222c;color:#e3e3ec;white-space:pre-wrap;font:14px/1.7 system-ui,sans-serif">$1</div>',
      说明: '$1 是第 1 个括号里匹配到的内容，$& 是整段匹配。要写页面就写 HTML —— ElecKoi 会渲染它。' }
  ],
  生成: function (p) { return String(p.替换 == null ? '' : p.替换) },
  格式: function () {
    return {
      格式标题: '应用页 · 自定义正则',
      触发: 'keyword',
      格式正文: [
        '这条正则靠匹配你回复里的某段原文工作 —— **你不写那段原文，它就永远不命中。**',
        '',
        '所以：每次要用到它的时候，按下面这个形状写（写成什么样以正则那边的查找式为准）：',
        '',
        '模板：',
        '',
        '（到「应用页」那条的应用配置里，把这一段改成你真正要求 AI 写的样子。）'
      ].join(String.fromCharCode(10))
    };
  }
});

/* ==== 战斗状态栏（普通卡）==================================== */
/* ============================================================
   作者原话（2026-11-01）：
     「战斗包和普通卡，最重要的，其实**不应该有 galgame 的界面**，
       只需要有个状态栏就行……除了你显示的这些外还要有**背包**，点击能打开，
       看到里面玩家的物品（还要有与玩家对战的人的基础信息，比如血量等，
       和玩家差不多的面板，可以做成**左边玩家，右边敌人**。如果是多人对战，
       左边就是玩家队伍，右边就是敌方队伍，**敌人的招式可以不显示**）。」
     「状态栏里面可以有**音乐**，可以有**头像**，可以有各种 **CG 突变**等等的。
       但界面不是 galgame 的。」

   **为什么 id 用 `bt-` 而不是 `gal-`**：`可用模板()` 会把 `gal-` 开头的
   模板对普通卡过滤掉 —— 而这块**正是普通卡要的那个状态栏**。
   （`gal-` 开头的那套是立绘 + 对话框，普通卡不要它。）

   **数据从哪来（唯一真源，名字一个都不新造）**：`战斗_*` 那一组变量，
   由 `战斗模块.js` 的 `变量补丁()` 与 `战斗页.js` 每回合写。
   2026-11-01 逐个 grep 过，**真实形状全是字符串**，只有一格是 JSON：

     战斗_回合   number（`Number(态.回合)`）
     战斗_我方   「阿棠｜轻伤｜中毒×2」—— 三段：名字｜伤档｜状态
     战斗_敌方   「【对面】石傀(炼气·轻伤·境界跟你相当)\n【对面共 2 个，还能动 1 个】」
     战斗_队伍   「★阿棠 Lv3 100/100 [毒] ｜ 阿禾 …」
     战斗_背包   **JSON 字符串**，`JSON.stringify(态.背包)`，形状 `[{名,数}]`
     战斗_态     **JSON 字符串**（`瘦态(态)`）—— **唯一带数字的那一格**：
                 { 回合, 我:{名,档,当前生命,最大生命,护盾,资源:{灵力:{当前,最大}},状态[]},
                   敌:{…同形状…}, 我方队:[档], 敌方队:[档], 我驻:{号:{生命,满血,状态}},
                   敌驻:{…}, 背包:[{名,数}], 结束 }
     战斗_招式 / 战斗_这一手 / 战斗_本回合 / 战斗_这一下 / 战斗_结果 /
     战斗_变化 / 战斗_战利 / 战斗_试炼 / 战斗_道具
                都是给人/AI 看的**一句话**，画不了进度条（也不该画）。

   所以渲染的分工是死的：
     · **血 / 灵力 / 护盾的数字与百分比 → `战斗_态` 的 JSON**（只有它有数）；
     · **名字 / 境界 / 状态 / 结果 → 文本格**（那里本来就是人话：
       `伤档话()` 与 `状态.描述()` 已经翻过一遍，不要再拿 `状态` 的英文键去显示）；
     · 没有 `战斗_态`（这一场没跑过战斗页）→ **只按文本画**，一根条都不画。
       空条比没有条更误导（玩家会以为血是 0）。

   **敌方不画招式**（作者明确）。我方招式读 `战斗_态.我.档.招式` ——
   那是 `单位档案.取招` 之后挂在档上的真表（含内置的普通攻击 / 防御）。
   注意 `战斗_可用` **不是**可用招列表：它是「这一回合因为射程够不着、
   暂时用不了的那几招」（`战斗模块.js` 里那个 IIFE），拿它当按钮会反。
   ============================================================ */
APP_模板.push({
  id: 'bt-hud',
  名: '战斗状态栏（普通卡）',
  一句: '普通卡的战斗栏：左边我方队伍、右边敌方队伍、血/灵力/护盾三条，基础三动作一排、招式单独一排，「道具 ▾」点开是分类选择卡（选中了主界面显示，再点才用）。不是 galgame 那套立绘界面。',
  接口: ['variables.getState', 'input.set', 'input.send', 'events.on', 'audio.getState'],
  字段: [
    { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '战斗' },
    { 键: '显示哪几块', 标签: '显示哪几块', 类型: 'lines',
      默认: ['我方队伍', '敌方队伍', '背包', '按钮', '对话'],
      说明: '一行一块，删掉哪行就不画哪块。认得这五块：我方队伍 / 敌方队伍 / 背包 / 按钮 / 对话。「道具 ▾」那一行跟着「按钮」块走。' },
    { 键: '对话占位字', 标签: '对话占位字', 类型: 'text',
      默认: '说点什么 —— 出招、用道具、还是聊天都行（例：我用落石印打他）',
      说明: '底下那个输入框的提示字。这个框是**对话框**（右边那个键写「发送」），不只是拿来出招。' }
  ],
  /* ============================================================
     **这块要来 AI 配合的那件事：只补事实。**
     ------------------------------------------------------------
     面板上的数字是**程序**算的（战斗页点完招式写回变量），
     所以正文里再报一遍，玩家就会看到两个对不上的数。
     AI 该干的只有「把发生的事演出来」，不该算账 —— 更不能编敌方招式
     （敌方那一栏根本不显示招式，编了也不会出现，只会误导）。
     ============================================================ */
  格式: function (p) {
    var C = String.fromCharCode(10);
    return {
      格式标题: '应用页 · 战斗状态栏',
      触发: 'always',
      格式正文: [
        '这块战斗栏读的是卡里的 `战斗_*` 变量 —— **面板上的数字由程序写，正文里不要再抄一遍。**',
        '抄一遍就会对不上：面板是程序算的那一份，正文是你写的那一份。',
        '',
        '你要补的只有**事实**：',
        '- 谁掉了血、掉到什么程度（「阿棠被砸得一个趔趄，左臂抬不起来」这种），',
        '- 谁身上多了 / 少了什么状态（中毒、流血、禁疗），',
        '- 这一手打没打到、谁先动。',
        '',
        '**不要写**：伤害数字、威力、剩余血量百分比、任何算式。那些是程序的活。',
        '',
        '**不要编敌方招式。** 面板上敌方那一栏没有招式（作者定：敌人的招式不显示），',
        '你写了也不会显示，只会让玩家以为对面下一招是那个。',
        '',
        '变量口径（每轮按这个更新成最新，只填事实）：',
        '- `战斗_回合` 数字，这一场打到第几回合。',
        '- `战斗_我方` 「名字｜伤档｜状态」，如「阿棠｜轻伤｜中毒×2」。',
        '- `战斗_敌方` 「【对面】名字(境界·伤·状态)」，多人用空格隔开；**不写对面用了什么招**。',
        '- `战斗_结果` 判完才写（完胜 / 险胜 / 惨胜 / 败北 / 撤退 / 未分胜负），没判完留空。',
        '',
        '`战斗_背包` / `战斗_态` 由程序自己维护 —— **你不要去改这两格**。',
        '玩家不点按钮、直接打字出招时，照他那句话算（「我用落石印打他」就是一招）。'
      ].join(C)
    };
  },
  /* ============================================================
     **这个模板长什么样**（作者 2026-11-01 要看界面 —— 静态预览，照这个读）
     ------------------------------------------------------------
     作者 2026-11-01 第二轮的六条：底下那个按钮写「发送」（那是对话框，不只在出招）、
     框做大做宽、招式**单独一排**、道具点开才选、别挤、敌方不显示招式/道具。

       ┌─ 战斗 ──────────────────────────────────────────────────┐
       │ 我方                  敌方                              │
       │ ┌──────────────┐    ┌──────────────┐                     │
       │ │ [阿] 阿棠     │    │ [石] 石傀     │                     │
       │ │ 血   ▓▓▓▓ 78/100   │ 血   ▓▓▓ 40/90    │                 │
       │ │ 灵力 ▓▓ 3/9        │ 灵力 ▓ 1/6        │                 │
       │ │ 护盾 0             │ 护盾 0            │                 │
       │ └──────────────┘    └──────────────┘                     │
       │   ↑ 我方这一格**可点**＝「守护他」    ↑ 敌方不可点         │
       │                                                          │
       │ 回合 3   [背包 ▾]  [♪ 音乐（未接）]                       │
       │                                                          │
       │ 第 1 排：[普通攻击] [守护] [防御]      ← 只占自己这一行     │
       │ 第 2 排：[落石印] [引雷] [缠丝] [破军]  ◀ 1/3 ▶           │
       │          ↑ 招式和基础动作**不挤在同一行**（作者：「技能招式  │
       │            单独做成一排」）；一页 4 个，多了才出箭头       │
       │                                                          │
       │ 一件算一次出手  [道具 ▾]  已选：伤药 ×3                  │
       │   │   ↑ 主界面只有这一行；左边那句是**唯一的规则说明**     │
       │   └→ ┌─ 选择卡（绝对定位浮层，min-width 260）───┐          │
       │      │ 丹药（3）                       ◀ 1/1 ▶ │          │
       │      │ 疗伤丹                        ×2        │          │
       │      │ 回灵丹                        ×1        │          │
       │      │                                            │          │
       │      │ 符箓卷轴（2）                             │          │
       │      │ 爆符                          ×1        │          │
       │      │ 火符                          ×4        │          │
       │      │                                            │          │
       │      │ 暗器投掷（9）                   ◀ 1/2 ▶ │          │
       │      │ 飞镖                          ×5        │          │
       │      │ …（这一页 8 个，第 9 个在下一页）          │          │
       │      └──────────────────────────────────────────┘          │
       │   ↑ 组序固定：丹药 → 符箓卷轴 → 暗器投掷 → 装备 → 其他；   │
       │     空组**不画**（连标题都没有），组标题后面带件数。        │
       │     一组一页 8 个，箭头在**该组标题那一行右侧**，各翻各的。 │
       │   ↑ 点一件 = **选中**（不立刻用）；主界面那格变成它，      │
       │     再点「已选」那一格才真发 `用「名字」`。                │
       │     **背包空了 → 按钮 disabled 并写「没有道具」**；        │
       │     用不了的置灰并写原因（用光了 / 这一场结束了 / 你已经倒了）│
       │                                                          │
       │  ┌────────────────────────────────────────┐ ┌────────┐   │
       │ │ 说点什么 —— 出招、用道具、还是聊天都行… │ │  发送  │   │
       │ └────────────────────────────────────────┘ └────────┘   │
       └──────────────────────────────────────────────────────────┘

     **窗口窄了怎么办**：招式格是 CSS Grid 的
     `repeat(auto-fit, minmax(110px, 1fr))` + `max-width:520px` ——
     宽度够时一排 4 个，不够时列数自己降（4 → 3 → 2 → 1），一页仍然是那 4 个。
     不写 media query：模板生成的是独立页面，媒体查询在 ElecKoi 里不保证生效。
     ============================================================ */
  生成: function (p) {
    var 标题 = String(p.标题 || '战斗');
    var 块 = [];
    (p.显示哪几块 || []).forEach(function (x) {
      /* 允许作者写成「背包（一点就开）」这种 —— 括号后面是给人看的注解 */
      var s = String(x).replace(/[（(].*$/, '').trim();
      if (s && 块.indexOf(s) < 0) 块.push(s);
    });
    if (!块.length) 块 = ['我方队伍', '敌方队伍', '背包', '按钮', '对话'];
    var 占位 = String(p.对话占位字 || '说点什么 —— 出招、用道具、还是聊天都行（例：我用落石印打他）');
    var 要对话 = 块.indexOf('对话') >= 0;
    return app外壳(标题,
      '<div id="ap-root" style="padding:2px 0;color:#e3e3ec"></div>' +
      /* 「对话」那一行**放在 #ap-root 外面**：`写()` 每次整块换 innerHTML，
         输入框跟着换的话，玩家打到一半的字和焦点都会被清掉。
         作者 2026-11-01：「下面那里不要写出招，应该是写个发送。因为这个对话框能用于对话的。」
         「所以对话框做大，做宽。」→ 框 44px 高、14px 字、占满宽度，按钮写「发送」。 */
      (要对话
        ? '<div id="bt-hud-talk" style="display:flex;align-items:stretch;gap:10px;margin-top:12px">' +
          '<input id="bt-hud-in" type="text" placeholder="' + esc(占位) + '"' +
          ' style="flex:1 1 auto;min-width:0;min-height:44px;box-sizing:border-box;font:14px/1.5 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:12px 14px;border-radius:10px;border:1px solid #33333e;background:#16161d;color:#e3e3ec;outline:none">' +
          '<button id="bt-hud-send" type="button"' +
          ' style="flex:0 0 auto;font:14px/1.4 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:12px 24px;border-radius:10px;border:1px solid #3f3f4e;background:#25252f;color:#e3e3ec;cursor:pointer;white-space:nowrap">发送</button>' +
          '</div>'
        : '') +
      /* CG 突变容器：**默认隐藏，没素材就不显示**。
         `战斗_*` 里没有 CG 变量、`单位档案.建()` 也不抄头像/CG 字段
         （2026-11-01 查过，它是白名单），所以这里只留位、不接内容 ——
         等 CG 模块定了再接（那时候往 `#bt-hud-cg` 上挂背景图 + 亮一下就行）。 */
      '<div id="bt-hud-cg" style="display:none;position:fixed;left:0;top:0;width:100%;height:100%;background:#000 center/cover no-repeat;opacity:0;pointer-events:none;transition:opacity .18s"></div>',
      [
        '/* ===== 作者调的三格（生成时就展开了，运行期不再改） ===== */',
        'const 标题 = ' + JSON.stringify(标题) + ';',
        'const 块 = ' + JSON.stringify(块) + ';',
        'const 要块 = (名) => 块.indexOf(名) >= 0;',
        '',
        '/* ===== 小工具 ===== */',
        'const 字 = (v) => String(v == null ? "" : v).trim();',
        'const 数 = (v) => { const n = Number(v); return isFinite(n) ? n : 0 };',
        '/* 属性值里可能带引号（卡里的名字谁写的都有），安() 只管 < > & —— 这里补一道。 */',
        'const 属字 = (v) => 安(v).replace(/"/g, "&quot;");',
        'function 百(值, 满) {',
        '  if (!(数(满) > 0)) return 0;',
        '  return Math.max(0, Math.min(100, Math.round(数(值) / 数(满) * 100)));',
        '}',
        '',
        '/* ===== 取变量 ===== */',
        '/* 变量树可能是嵌的（{组:{名:值}}），先直取、再拍平找一遍。 */',
        'function 取(st, 键) {',
        '  if (st && Object.prototype.hasOwnProperty.call(st, 键) && st[键] != null) return st[键];',
        '  const 栈 = [st];',
        '  while (栈.length) {',
        '    const o = 栈.pop();',
        '    if (!o || typeof o !== "object") continue;',
        '    for (const k of Object.keys(o)) {',
        '      const v = o[k];',
        '      if (k === 键) return v;',
        '      if (v && typeof v === "object" && !Array.isArray(v)) 栈.push(v);',
        '    }',
        '  }',
        '  return null;',
        '}',
        '',
        '/* ===== 三条进度条 ===== */',
        '/* 宽度一律走内联 style 的 `width: N%`（本模板一个新类名都不加：',
        '   进卡页面拿不到宿主 CSS，类名得自带样式，那又会多出一套要维护的东西）。 */',
        'function 条(值, 满, 色) {',
        '  /* 条是**可伸缩**的（`flex:1 1 60px`）：右边那一列在窄屏上只有半屏宽，',
        '     写死 86px 会把数字挤出去。宽度只有内层那个 `width: N%` 是算出来的。 */',
        '  /* 条高 8 → 10、圆角 4 → 5（作者 2026-11-01：「反正是状态栏，大一些无所谓」）。',
        '     `max-width` 也跟着放宽 —— 条是这套里最该厚的东西，太细看着像装饰线。 */',
        '  return `<span style="flex:1 1 60px;min-width:48px;max-width:170px;height:10px;border-radius:5px;background:rgba(255,255,255,.12);overflow:hidden"><i style="display:block;height:10px;border-radius:5px;width:${百(值, 满)}%;background:${色}"></i></span>`;',
        '}',
        'function 行(标, 条们, 右) {',
        '  return `<div style="display:flex;align-items:center;gap:10px;margin:6px 0;font-size:13px"><span style="flex:0 0 32px;color:#8f8fa6;font-size:13px">${安(标)}</span>${条们}<span style="margin-left:auto;color:#e8e8f0;font-size:13px;font-variant-numeric:tabular-nums">${安(右)}</span></div>`;',
        '}',
        '/* `紧` = 左边那三个常驻动作专用（作者：「左边三个常驻招式可以稍稍紧促一点」）。',
        '   招式格不加 —— 招式名长短不一，挤小了会全变成省略号。 */',
        'function 钮(标, 属, 灰, 紧) {',
        '  const 距 = 紧 ? "5px 10px" : "6px 13px";',
        '  return `<button type="button" ${属}${灰 ? " disabled" : ""} style="font:13px/1.35 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:${距};border-radius:8px;border:1px solid ${灰 ? "#2c2c36" : "#3f3f4e"};background:${灰 ? "#1b1b23" : "#25252f"};color:${灰 ? "#5f5f70" : "#e3e3ec"};cursor:${灰 ? "not-allowed" : "pointer"};white-space:nowrap">${标}</button>`;',
        '}',
        '/* 道具钮：**和招式长得不一样**（`战斗页` 那套 `.bt-usebtn` 的青绿系）。',
        '   语义也不同 —— 招式是「打一下」，道具是「一件东西换一次出手」，',
        '   同一个灰按钮会让人以为它也是招式。三档色都是内联 style，不加类名。',
        '   `宽` = RPG 背包里那一整行的样式：`名字 ……… ×数量`（数量贴右）。 */',
        'function 物钮(标, 属, 灰, 宽) {',
        '  return `<button type="button" ${属}${灰 ? " disabled" : ""} style="font:13px/1.35 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:${宽 ? "7px 11px" : "6px 13px"};border-radius:9px;border:1px solid ${灰 ? "#2a3a37" : "#2f5a52"};background:${灰 ? "#181f1d" : "#1b2a27"};color:${灰 ? "#5a6f6b" : "#bfe6dc"};cursor:${灰 ? "not-allowed" : "pointer"};white-space:nowrap${宽 ? ";display:flex;align-items:center;gap:8px;width:100%;min-width:0;text-align:left" : ""}">${标}</button>`;',
        '}',
        '',
        '/* ===== 一格单位（左边玩家 / 右边敌人，同一套画法） ===== */',
        '/* 头像：`单位档案.建()` 是白名单，档案里**没有头像字段**（2026-11-01 查过），',
        '   所以这一格是「名字首字的小方图」（38×38），不是整身大图 —— 等素材模块定了再接真头像。 */',
        'function 单位(u, 侧, 自称) {',
        '  const 名 = 字(u.名) || "？";',
        '  const 副 = [字(u.境界), 数(u.级) > 0 ? ("Lv" + 数(u.级)) : ""].filter(Boolean).join(" · ");',
        '  const 头 = `<div style="flex:0 0 44px;width:44px;height:44px;border-radius:10px;background:linear-gradient(180deg,#2b2b38,#20202a);border:1px solid #3a3a48;display:flex;align-items:center;justify-content:center;color:#cfcfe0;font-size:17px">${安(名.slice(0, 1))}</div>`;',
        '  const 题 = `<div style="min-width:0"><div style="color:#fff;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${安(名)}</div><div style="color:#8f8fa6;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${安(副 || "境界未知")}</div></div>`;',
        '  let 条们 = "";',
        '  if (u.备) {',
        '    条们 = `<div style="color:#8f8fa6;font-size:13px;margin:6px 0">还没上场（血未知）</div>`;',
        '  } else {',
        '    const 血 = 数(u.当前), 血满 = 数(u.最大), 盾 = 数(u.盾);',
        '    条们 += 行("血", 条(血, 血满, "#e0565f"), 血满 > 0 ? (血 + "/" + 血满) : "——");',
        '    const 灵 = u.灵 ? 数(u.灵.当前) : 0, 灵满 = u.灵 ? 数(u.灵.最大) : 0;',
        '    条们 += 灵满 > 0 ? 行("灵力", 条(灵, 灵满, "#5b8cff"), 灵 + "/" + 灵满) : 行("灵力", "", "——");',
        '    条们 += 行("护盾", 条(盾, 血满, "#ffb066"), String(盾));',
        '  }',
        '  if (u.状) 条们 += `<div style="margin:6px 0 0;font-size:13px;color:#b9b9c9;overflow:hidden;text-overflow:ellipsis"><span style="color:#8f8fa6">状态 </span>${安(u.状)}</div>`;',
        '  /* 队伍栏「点队友 = 守护他」：作者原话是「左边玩家，右边敌人」，点队友去护他最自然。',
        '     只有**我方、不是自己、已经上场**的格子可点；点自己没意义，点敌方更不能发东西。 */',
        '  const 可守 = 侧 === "我" && 名 !== "？" && 名 !== 字(自称) && !u.备;',
        '  return `<div${可守 ? ` data-hud-pick="${属字(名)}" title="点他 = 守护他"` : ""} style="flex:1 1 0;min-width:0;border:1px solid #33333e;border-radius:12px;background:#1b1b23;padding:18px 20px${可守 ? ";cursor:pointer" : ""}"><div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;min-width:0">${头}${题}</div>${条们}</div>`;',
        '}',
        '',
        '/* ===== 队伍：场上的那只取运行态，替补取「离场时的样子」 ===== */',
        '/* `我方队` / `敌方队` 存的是**原始档**（只有等级/名字这些），',
        '   运行态在 `态.我` / `态.敌`，替补的血在 `态.我驻[k]` / `态.敌驻[k]`。',
        '   这三处的分工是 `战斗模块.js` 定的，这里只照着读。 */',
        'function 由单位(u, 侧, 文) {',
        '  return {',
        '    名: 字(u.名),',
        '    级: u.档 && (u.档.等级 != null ? u.档.等级 : u.档.级),',
        '    境界: 字(u.档 && (u.档.境界 || u.档.境界名)),',
        '    备: false,',
        '    当前: 数(u.当前生命), 最大: 数(u.最大生命),',
        '    盾: 数(u.护盾),',
        '    灵: (u.资源 && u.资源.灵力) ? { 当前: 数(u.资源.灵力.当前), 最大: 数(u.资源.灵力.最大) } : null,',
        '    状: 侧 === "我" ? 我状态文(文) : 敌状态文(文, 字(u.名))',
        '  };',
        '}',
        'function 档们(态, 侧, 文) {',
        '  const 队 = 态 && (侧 === "我" ? 态.我方队 : 态.敌方队);',
        '  const 驻 = (态 && (侧 === "我" ? 态.我驻 : 态.敌驻)) || {};',
        '  const 现 = 态 && (侧 === "我" ? 态.我 : 态.敌);',
        '  const 号 = 数(态 && (侧 === "我" ? 态.我队号 : 态.敌队号));',
        '  const 列 = Array.isArray(队) ? 队 : [];',
        '  const 出 = [];',
        '  if (!列.length) { if (现) 出.push(由单位(现, 侧, 文)); return 出 }',
        '  列.forEach(function (档, k) {',
        '    if (k === 号 && 现) { 出.push(由单位(现, 侧, 文)); return }',
        '    const 存 = 驻[k];',
        '    出.push({',
        '      名: 字(档 && 档.名) || ((侧 === "我" ? "我方" : "敌方") + (k + 1)),',
        '      级: 档 && (档.等级 != null ? 档.等级 : 档.级),',
        '      境界: 字(档 && (档.境界 || 档.境界名)),',
        '      备: !存,',
        '      当前: 存 ? 数(存.生命) : 0, 最大: 存 ? 数(存.满血) : 0,',
        '      盾: 0, 灵: null, 状: ""',
        '    });',
        '  });',
        '  return 出;',
        '}',
        '',
        '/* ===== 状态：读文本格，**不去解英文键** ===== */',
        '/* `战斗_我方` = 「名字｜伤档｜状态」，第三段就是 `状态.描述()` 的人话。 */',
        'function 我状态文(文) {',
        '  const 段 = String(文 || "").split("｜");',
        '  return 段.length > 2 ? 字(段.slice(2).join("｜")) : "";',
        '}',
        '/* `战斗_敌方` = 「【对面】名(境界·伤·相对·状态·刚用「X」) …」—— 一组括号就是一只。',
        '   这里**不把它解析成对象**，只做两件事：',
        '     ① 按名字找它自己那组括号（多人时不许把第一个人的状态贴到别人身上）；',
        '     ② 括号里那几段按「像不像状态」分一下 —— 含下面那几个词的算描述，',
        '        剩下的是状态（「中毒2层」「流血」本来就是 `状态.描述()` 写的人话）。 */',
        'const 是描述 = /境界|比你|低不少|相当|完好|轻伤|重伤|大残|濒死|倒地|半血|刚用|无视/;',
        'function 敌括号(文, 名) {',
        '  const s = String(文 || "");',
        '  /* 用 indexOf 而不是 new RegExp：名字里带 `(` `.` 这种字符时正则会被搅乱 */',
        '  if (名) {',
        '    const i = s.indexOf(名 + "(");',
        '    const j = i >= 0 ? s.indexOf(")", i) : -1;',
        '    if (j > i) return s.slice(i + 名.length + 1, j);',
        '  }',
        '  const m = s.match(/\\(([^)]*)\\)/);',
        '  return m ? m[1] : "";',
        '}',
        'function 敌状态文(文, 名) {',
        '  return 敌括号(文, 名).split("·").map(字).filter(function (x) { return !!x && !是描述.test(x) }).join(" · ");',
        '}',
        '',
        '/* ===== 背包 ===== */',
        '/* `战斗_背包` 是 JSON 字符串（`JSON.stringify(态.背包)`），条目只有 `{名,数}` 两格。 */',
        'function 解背包(原) {',
        '  let 列 = 原;',
        '  if (typeof 原 === "string") { try { 列 = JSON.parse(原) } catch (e) { 列 = [] } }',
        '  if (!Array.isArray(列)) return [];',
        '  return 列.map(function (x) {',
        '    return {',
        '      名: 字(x && (x.名 != null ? x.名 : x.词条)),',
        '      数量: 数(x && (x.数 != null ? x.数 : x.份数))',
        '    };',
        '  }).filter(function (x) { return !!x.名 });',
        '}',
        '/* 「不能用」的判据**全是态里现成的东西**，一条都不自己算，就这三条：',
        '     · 数量 ≤ 0            —— 用光了（`战斗页.背包行` 也是按这条过滤的）',
        '     · `战斗_结果` 非空   —— 这一场已经判完，道具用不上',
        '     · 我方当前生命 ≤ 0   —— 人已经倒下',
        '   作者 2026-11-01 定案：「丹药也消耗一次行动，不用分开了，就放在道具里面」——',
        '   所有道具都是「用一次算一次出手」，所以这里**没有**任何按类别的额外闸门。',
        '   卡上的背包条目只有 `{名,数}`，**没写「什么时候不能用」** ——',
        '   所以除这三条之外一律可点，别把「我不确定」说成「不能用」。 */',
        'function 不能用(件, 态, 结果) {',
        '  if (件.数量 <= 0) return "用光了";',
        '  if (结果) return "这一场结束了";',
        '  if (态 && 态.我 && 数(态.我.当前生命) <= 0) return "你已经倒了";',
        '  return "";',
        '}',
        '/* 这一场是哪个包：`态.包id`（`开战` 写的那一格）；老调用方没有就读卡上的模式。',
        '   只用来挡一件事：**宝可梦包里没有「丹药」这一类**，整包归「其他」',
        '   （引擎 `是丹药物()` 对 pokemon 直接 return false —— 两边得同一个答案）。 */',
        'function 本包id(态) {',
        '  return 字(态 && 态.包id) || 字((typeof CARDINFO !== "undefined" && CARDINFO && CARDINFO.战斗模组) ? CARDINFO.战斗模组.模式 : "");',
        '}',
        '',
        '/* ===== 各块 ===== */',
        'function 文本卡(标, 文) {',
        '  return `<div style="flex:1 1 0;min-width:0;border:1px solid #33333e;border-radius:12px;background:#1b1b23;padding:12px 14px"><div style="color:#8f8fa6;font-size:13px;margin-bottom:4px">${安(标)}</div><div style="color:#e3e3ec;font-size:13px;white-space:pre-wrap">${安(文 || "（还没开战）")}</div></div>`;',
        '}',
        'function 背包块(包, 态, 结果) {',
        '  if (!包.length) {',
        '    return `<div style="margin:12px 0 0;padding:12px 14px;border:1px dashed #3a3a48;border-radius:12px;color:#8f8fa6;font-size:13px">背包是空的 —— 这一场没有可用道具。</div>`;',
        '  }',
        '  /* 这里的按钮也改成「选中」而不是「立刻用」：和「道具 ▾」那张卡**同一个出口**，',
        '     两处行为不能不一样（一处点了就发、一处点了只选，玩家会以为其中一个坏了）。',
        '     判据只有 `不能用()` 一处 —— 那边删了丹药那条，这边自动跟着一起放开。 */',
        '  const 们 = 包.map(function (件) {',
        '    const 因 = 不能用(件, 态, 结果);',
        '    const 标 = 安(件.名) + ` <span style="color:#8f8fa6">×${件.数量}</span>` + (因 ? ` <span style="color:#8f8fa6;font-size:12px">（${安(因)}）</span>` : "");',
        '    const 属 = `data-hud-选="${属字(件.名)}"` + (因 ? ` title="${属字(因)}"` : "");',
        '    return 钮(标, 属, !!因);',
        '  }).join("");',
        '  return `<div style="margin:12px 0 0;padding:12px 14px;border:1px solid #33333e;border-radius:12px;background:#16161d"><div style="color:#8f8fa6;font-size:13px;margin-bottom:8px">背包</div><div style="display:flex;flex-wrap:wrap;gap:8px">${们}</div></div>`;',
        '}',
        '/* ===== 道具：点一下弹选择卡 → 选中 → 主界面显示 → 再点才用 ===== */',
        '/* 作者 2026-11-01：「（丹药类）都可以不在主界面展示，点一下弹出对话框，选择就好。',
        '   主界面会显示出你选中的东西。」「道具那里如果多了，也要有翻页键。」',
        '',
        '   所以主界面只剩一行 `[道具 ▾] 已选：伤药 ×3`。点「道具 ▾」弹**选择卡**',
        '   （内联 style 绝对定位，做法照「守护谁」那张浮层）。',
        '',
        '   **卡按 RPG 背包那样分类**（作者 2026-11-01 第三轮：「道具背包里面要分类，',
        '   就像 RPG 游戏里面的背包一样」）：丹药 / 符箓卷轴 / 暗器投掷 / 装备 / 其他，',
        '   顺序固定、空组不画，组标题后面带件数，每组一页 8 个、各翻各的。',
        '   **分类只说「是什么」，回合那件事一个字都不提** —— 作者已经把规则统一了：',
        '   「丹药也消耗一次行动，不用分开了，就放在道具里面」。所有道具都是用一次算一次出手。',
        '',
        '   **分组依据从哪儿来**：`战斗_背包` 每件只有 `{名,数}`，**没有类型**。',
        '   类型去卡上那份绑定表里按名字取：`CARDINFO.战斗模组.物品绑定[].用法`',
        '   （`物品绑定.用法们` 那四个值：装备 / 丹药 / 消耗 / 投掷）。',
        '   取不到 → 归「其他」，不猜。 */',
        'let 选物 = "";',
        'let 开道具 = false;',
        '/* 一页 8 个（RPG 背包一屏的量）；每组一个页码，各翻各的。 */',
        'const 物页 = { 丹: 0, 符: 0, 投: 0, 装: 0, 他: 0 };',
        'const 物页大小 = 8;',
        '/* 组的**顺序是死的**（作者按 RPG 背包的读法给的）：丹药 → 符箓卷轴 → 暗器投掷 → 装备 → 其他。',
        '   `键` 只用来存页码、走 `data-hud-wpg`，不上屏；`题` 是给玩家看的组标题。 */',
        'const 组序 = [',
        '  { 键: "丹", 题: "丹药" },',
        '  { 键: "符", 题: "符箓卷轴" },',
        '  { 键: "投", 题: "暗器投掷" },',
        '  { 键: "装", 题: "装备" },',
        '  { 键: "他", 题: "其他" }',
        '];',
        '/* 绑定表 → { 名字: {用法, 类} }。读不到就返回空表（全部归「其他」）。',
        '   `用法` 缺省填「装备」和 `物品绑定.读用法()` 一致 —— 引擎那边也是这么兜的，',
        '   界面要跟着兜同一个值，不能自己另认一套。 */',
        'function 用法表() {',
        '  const 表 = {};',
        '  try {',
        '    const m = (typeof CARDINFO !== "undefined" && CARDINFO && CARDINFO.战斗模组) ? CARDINFO.战斗模组 : null;',
        '    const 列 = m ? (Array.isArray(m.物品绑定) ? m.物品绑定',
        '      : (Array.isArray(m.物品) ? m.物品 : [])) : [];',
        '    列.forEach(function (r) {',
        '      if (!r) return;',
        '      const 名 = 字(r.词条 || r.名 || r.原名);',
        '      if (!名) return;',
        '      表[名] = { 用法: 字(r.用法) || "装备", 类: 字(r.类) };',
        '    });',
        '  } catch (e) {}',
        '  return 表;',
        '}',
        '/* 一件道具归哪一组 —— **只看绑定行那一格 `用法`**，不在这儿造第二套分类：',
        '     · `用法="丹药"`                       → 丹药',
        '     · `用法="消耗"` 且 `类` 里带「丹」  → 丹药（老口径，老数据里丹药就是存成「消耗+类:丹药」的）',
        '     · `用法="消耗"`（其余）               → 符箓卷轴',
        '     · `用法="投掷"`                       → 暗器投掷',
        '     · `用法="装备"`                       → 装备',
        '     · 表里没这一件 / 认不出的值           → 其他',
        '   上面那两条「丹药」和引擎 `是丹药物()` / `物品用法()` 是**同一条判据**，不另立一套。',
        '   `包id` 只挡一件事：**宝可梦包里没有「丹药」这一类**，全部落进「其他」（引擎 `是丹药物()`',
        '   直接 return false），所以它整包归「其他」—— 界面和引擎不能各说各话。 */',
        'function 归组(件, 表, 包id) {',
        '  if (包id === "pokemon") return "他";',
        '  const r = 表[件.名];',
        '  if (!r) return "他";',
        '  if (r.用法 === "丹药") return "丹";',
        '  if (r.用法 === "消耗") return (r.类 || "").indexOf("丹") >= 0 ? "丹" : "符";',
        '  if (r.用法 === "投掷") return "投";',
        '  if (r.用法 === "装备") return "装";',
        '  return "他";',
        '}',
        '/* 包 → 五个桶（键和 `组序` 一一对上；空的桶留着，画的时候自己跳过）。 */',
        'function 分五组(包, 表, 包id) {',
        '  const 桶 = { 丹: [], 符: [], 投: [], 装: [], 他: [] };',
        '  包.forEach(function (件) { 桶[归组(件, 表, 包id)].push(件) });',
        '  return 桶;',
        '}',
        '/* 翻页箭头：到边了就 disabled + opacity:.35（和招式的箭头同一套画法）。',
        '   尺寸比招式那对小一号 —— 它是挂在**组标题那一行右侧**的，得压得住标题行高。 */',
        'function 物箭(组, 向, 可) {',
        '  return `<button type="button" data-hud-wpg="${组}|${向}"${可 ? "" : " disabled"} style="font:11px/1.3 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:2px 7px;border-radius:6px;border:1px solid ${可 ? "#3f3f4e" : "#2c2c36"};background:${可 ? "#25252f" : "#1b1b23"};color:${可 ? "#e3e3ec" : "#5f5f70"};cursor:${可 ? "pointer" : "not-allowed"};opacity:${可 ? 1 : 0.35}">${向 === "prev" ? "◀" : "▶"}</button>`;',
        '}',
        '/* 一组（丹药 / 符箓卷轴 / 暗器投掷 / 装备 / 其他）：',
        '   标题 `题（件数）` 12px 灰字 + 右侧这一组自己的 `◀ n/m ▶`，',
        '   底下一列竖排的 `名字 ……… ×数量`（数量右对齐），一页 8 个。',
        '   组里没有东西 → 返回空串（**不画空标题**）。 */',
        'function 物组(组, 题, 件们, 态, 结果) {',
        '  if (!件们.length) return "";',
        '  const 总页 = Math.max(1, Math.ceil(件们.length / 物页大小));',
        '  const 当 = Math.min(Math.max(数(物页[组]), 0), 总页 - 1);',
        '  const 这页 = 件们.slice(当 * 物页大小, 当 * 物页大小 + 物页大小);',
        '  const 钮们 = 这页.map(function (件) {',
        '    const 因 = 不能用(件, 态, 结果);',
        '    const 标 = `<span style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis">${安(件.名)}</span>`',
        '      + (因 ? `<span style="flex:0 0 auto;font-size:12px;opacity:.8">${安(因)}</span>` : "")',
        '      + `<span style="flex:0 0 auto;opacity:.72;font-variant-numeric:tabular-nums">×${件.数量}</span>`;',
        '    const 属 = `data-hud-选="${属字(件.名)}"` + (因 ? ` title="${属字(因)}"` : "");',
        '    return 物钮(标, 属, !!因, true);',
        '  }).join("");',
        '  const 翻 = 总页 > 1',
        '    ? `<span style="display:flex;align-items:center;gap:5px">${物箭(组, "prev", 当 > 0)}<span style="font-size:12px;color:#9a9ab0;font-variant-numeric:tabular-nums">${当 + 1}/${总页}</span>${物箭(组, "next", 当 < 总页 - 1)}</span>`',
        '    : "";',
        '  return `<div style="margin:0 0 10px">`',
        '    + `<div style="display:flex;align-items:center;gap:8px;margin:0 0 6px"><span style="color:#8f8fa6;font-size:12px">${安(题)}（${件们.length}）</span>${翻 ? `<span style="margin-left:auto">${翻}</span>` : ""}</div>`',
        '    + `<div style="display:grid;grid-template-columns:1fr;gap:6px">${钮们}</div>`',
        '    + `</div>`;',
        '}',
        '/* 主界面那一行 + 展开的选择卡（卡的 innerHTML 每次只换这一块，别处不动）。 */',
        'function 物区内(包, 态, 结果, 表) {',
        '  /* 规则统一之后**只剩这一句总说明**（作者：「一件算一次出手」），放在道具行开头。',
        '     早先这里还有一行「上一手吃了什么」的提示，随规则统一一起删了 —— 现在没有这件事。 */',
        '  const 说明 = `<span style="color:#8f8fa6;font-size:12px;white-space:nowrap">一件算一次出手</span>`;',
        '  if (!包.length) {',
        '    return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">${说明}`',
        '      + `<button type="button" disabled style="font:13px/1.35 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:8px 14px;border-radius:9px;border:1px solid #2a3a37;background:#181f1d;color:#5a6f6b;cursor:not-allowed;white-space:nowrap">道具 ▾</button>`',
        '      + `<span style="color:#8f8fa6;font-size:13px">没有道具</span></div>`;',
        '  }',
        '  const 开钮 = `<button type="button" data-hud-物开="1" title="${开道具 ? "收起来" : "点一下挑一件（选中了不立刻用）"}" style="font:13px/1.35 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:8px 14px;border-radius:9px;border:1px solid ${开道具 ? "#4f7f76" : "#2f5a52"};background:${开道具 ? "#233832" : "#1b2a27"};color:#bfe6dc;cursor:pointer;white-space:nowrap">道具 ${开道具 ? "▴" : "▾"}</button>`;',
        '  /* 这一场是哪个包（`态.包id`，老调用方退卡上的模式）—— 只用来挡宝可梦伤药。 */',
        '  const 包id = 本包id(态);',
        '  /* 「已选」那一格：**点它才真的用**（选中只是选中）。 */',
        '  const 选件 = 包.filter(function (x) { return x.名 === 选物 })[0] || null;',
        '  const 选因 = 选件 ? 不能用(选件, 态, 结果) : "";',
        '  const 已选 = 选件',
        '    ? (选因',
        '      ? `<div title="${属字(选因)}" style="display:flex;align-items:center;gap:6px;padding:8px 12px;border:1px dashed #3a3a48;border-radius:9px;color:#6f6f80;font-size:13px">已选：${安(选件.名)} <span>×${选件.数量}</span><span style="font-size:12px">（${安(选因)}）</span></div>`',
        '      : `<div data-hud-用="1" title="点一下就用这件" style="display:flex;align-items:center;gap:6px;padding:8px 12px;border:1px solid #4f7f76;border-radius:9px;background:#1b2a27;color:#d8f2ea;font-size:13px;cursor:pointer">已选：${安(选件.名)} <span style="opacity:.78">×${选件.数量}</span><span style="color:#7fb3a8;font-size:12px">点它就用</span></div>`)',
        '    : `<div style="color:#8f8fa6;font-size:13px">还没选 —— 点「道具 ▾」挑一件</div>`;',
        '  const 桶 = 分五组(包, 表, 包id);',
        '  /* 卡按 `组序` 一排到底；空组由 `物组()` 自己返回空串 —— 这一行不用再判一次。 */',
        '  const 卡 = 开道具',
        '    ? `<div style="position:absolute;left:0;top:calc(100% + 6px);z-index:9;min-width:260px;max-width:min(420px,94vw);padding:12px 14px;border:1px solid #3f3f4e;border-radius:12px;background:#20202a;box-shadow:0 10px 24px -12px #000">`',
        '      + 组序.map(function (g) { return 物组(g.键, g.题, 桶[g.键], 态, 结果) }).join("")',
        '      + `</div>`',
        '    : "";',
        '  return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">${说明}${开钮}${已选}</div>` + 卡;',
        '}',
        '/* 外层容器带 `data-hud-物`：点这里面的东西不算「点空白处」，浮层不该关。 */',
        'function 道具块(包, 态, 结果, 表) {',
        '  return `<div id="bt-hud-物" data-hud-物="1" style="position:relative;margin:12px 0 0">${物区内(包, 态, 结果, 表)}</div>`;',
        '}',
        '/* 开合 / 翻页 / 选中只重画这一块 —— 输入框在 `#ap-root` 外面，玩家打到一半的字不能丢。 */',
        'function 画物区() {',
        '  const 盒 = $("#bt-hud-物");',
        '  if (盒 && 缓) 盒.innerHTML = 物区内(缓.包, 缓.态, 缓.结果, 缓.表);',
        '}',
        '/* ===== 招式区 ===== */',
        '/* 作者 2026-11-01 原话：「第一个页面只显示 4 个招式或者 6 个？然后还有多余的招式',
        '   用一个箭头，点一下，换一页。」定案：**一页 6 个（3 列 × 2 行）**，',
        '   基础动作（普通攻击 / 守护 / 防御）**不占页**，钉在招式区左边一直可见。',
        '   列数交给 CSS Grid 自己降（`repeat(auto-fit, minmax(120px, 1fr))`）——',
        '   这是独立页面，media query 在 ElecKoi 里不保证生效，别写死断点。 */',
        /* 作者 2026-11-01 07:0x：「那就 4 个」—— 从 6 改成 4（2 列 × 2 行）。
           4 个比 6 个稳：招式名字长短不一，3 列在窄窗里会被截得很惨。 */
        'const 页大小 = 4;',
        'let 招式页 = 0;',
        'let 开守护 = false;',
        '/* 最近一次画出来的那几样 —— 翻页时**只重画按钮区**，靠它。',
        '   整页重画会把 `#bt-hud-in` 之外的东西都换掉（焦点、滚动位置），页也要重算一遍。 */',
        'let 缓 = null;',
        '/* 平A / 防御 的名字可能被卡写成「平A」「普攻」「攻击」——',
        '   照 `战斗页` 那份口径取档里那个真名，别在这里造第二个名单。 */',
        'function 平A名(招们) {',
        '  for (let i = 0; i < 招们.length; i++) if (/^(平A|平a|普攻|普通攻击|攻击)$/.test(招们[i])) return 招们[i];',
        '  return "普通攻击";',
        '}',
        'function 防御名(招们) {',
        '  for (let i = 0; i < 招们.length; i++) if (/^防御/.test(招们[i])) return 招们[i];',
        '  return "防御";',
        '}',
        '/* 翻页箭头：到边了就 disabled + opacity:.35（不画一对点得动的假箭头）。 */',
        'function 箭(向, 可) {',
        '  return `<button type="button" data-hud-pg="${向}"${可 ? "" : " disabled"} style="font:13px/1.4 -apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:5px 10px;border-radius:8px;border:1px solid ${可 ? "#3f3f4e" : "#2c2c36"};background:${可 ? "#25252f" : "#1b1b23"};color:${可 ? "#e3e3ec" : "#5f5f70"};cursor:${可 ? "pointer" : "not-allowed"};opacity:${可 ? 1 : 0.35}">${向 === "prev" ? "◀" : "▶"}</button>`;',
        '}',
        '/* **招式类型的小色块**（2026-11-01 定稿）：红「物」/ 蓝「特」/ 紫「真」。',
        '   三处画的是**同一段 HTML**（战斗页 / 这里 / 随卡出货的总页），',
        '   10px / 2px 圆角 / 白字 / 右侧留 4px —— 玩家在哪一页都看得出这一招是物攻还是特攻。',
        '   判据是抄的：这一页随卡进 ElecKoi，拿不到 prototype 的 `战斗模型.判伤`，',
        '   所以照它那四级取法抄一遍：伤 → 伤害类型 → 伤害标签 → 类型。',
        '   口径的真源仍是 `战斗模型.伤害类型表`（含别名表 `伤别名`）—— 那边改，这里跟着改。',
        '   认不出的非空值按物攻（和 `判伤` 的兜底一致）；四个字段都空就一个 span 都不画。 */',
        'function 伤块(m) {',
        '  const 原 = 字(m && (m.伤 || m.伤害类型 || m.伤害标签 || m.类型));',
        '  if (!原) return "";',
        '  const 是真 = (原 === "真伤" || 原 === "真实" || 原 === "真伤效果" || 原 === "真实伤害");',
        '  const 是特 = (原 === "特攻" || 原 === "特攻破体" || 原 === "特殊" || 原 === "法术" || 原 === "术法" || 原 === "精神" || 原 === "法伤" || 原 === "破体");',
        '  const 色 = 是真 ? "#8b5cf6" : (是特 ? "#4a7fd9" : "#d9534f");',
        '  const 标字 = 是真 ? "真" : (是特 ? "特" : "物");',
        '  return `<span title="${安(原)}" style="display:inline-block;font-size:10px;line-height:13px;padding:0 3px;border-radius:2px;background:${色};color:#fff;margin-right:4px;vertical-align:middle">${标字}</span>`;',
        '}',
        'function 按钮块(招们, 结果, 队友们, 招表) {',
        '  const 禁 = !!结果;',
        '  const 平 = 平A名(招们), 防 = 防御名(招们);',
        '  /* 招式格里**不放**这三个：它们在左边钉着，放两遍就是两个按钮发同一句话。 */',
        '  const 格招 = 招们.filter(function (n) { return n !== 平 && n !== 防 && n !== "守护" });',
        '  const 总页 = Math.max(1, Math.ceil(格招.length / 页大小));',
        '  if (招式页 > 总页 - 1) 招式页 = 总页 - 1;',
        '  if (招式页 < 0) 招式页 = 0;',
        '  const 这页 = 格招.slice(招式页 * 页大小, 招式页 * 页大小 + 页大小);',
        '',
        '  /* 第 1 排：钉死三个（作者：「里面就要有普通攻击、守护、防御」）。',
        '     **只占自己这一行、靠左、不拉满** —— 作者 2026-11-01：「技能招式单独做成一排，',
        '     不要和常驻的三招挤在一起……不要给人太挤的感觉。」 */',
        '  const 守禁 = 禁 || !队友们.length;',
        '  const 基钮 = [',
        /* 属性**不带值**（`data-hud-act`，后面不跟 =码）：
           点击处理是 `closest("[data-hud-act]")`，只看「有没有这个属性」，不看值。
           带一个值就会被 `_devcheck/动作总账.mjs` 当成一个「动作码」去对账，
           而那个码根本没有 `=== 'atk'` 分支（分派靠属性本身）—— 于是报「裸的 2 个」。
           不带值就既不会误报，行为也一字不差。 */
        '    钮(伤块(招表[平]) + 安(平), `data-hud-act`, 禁, true),',
        '    钮("守护", `data-hud-guard-open="1"` + (队友们.length ? ` title="点一下选要护的人"` : ` title="没有队友可守"`), 守禁, true),',
        '    钮(伤块(招表[防]) + 安(防), `data-hud-act`, 禁, true)',
        '  ].join("");',
        '  /* 选人的小浮层：内联 style 的绝对定位卡片，挂在左边那一列里（那列是 relative）。 */',
        '  const 浮 = (开守护 && !守禁)',
        '    ? `<div data-hud-guard="1" style="position:absolute;left:0;top:calc(100% + 4px);z-index:9;min-width:148px;padding:8px;border:1px solid #3f3f4e;border-radius:10px;background:#20202a;box-shadow:0 10px 24px -12px #000"><div style="color:#8f8fa6;font-size:12px;margin:0 0 6px 2px">守护谁</div><div style="display:flex;flex-direction:column;gap:6px">' +
        '      ${队友们.map(function (n) { return 钮(安(n), `data-hud-pick="${属字(n)}"`, false) }).join("")}</div></div>`',
        '    : "";',
        '',
        '  /* 招式格（第 2 排）：4 个一页，列数自己降。',
        '     作者：「又没限制多大」→ `max-width` 从 340 放宽到 520，一排 4 个不挤。 */',
        '  const 格 = 这页.length',
        '    ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;max-width:520px">${这页.map(function (n) { return 钮(伤块(招表[n]) + 安(n), `data-mv="${属字(n)}"`, 禁) }).join("")}</div>`',
        '    : `<div style="color:#8f8fa6;font-size:13px;padding:8px 2px">没有别的招式 —— 只能用上面这三个。</div>`;',
        '',
        '  /* 只有一页就**不画箭头**（也不画页码）：一页的时候「1/1」是废话。 */',
        '  const 翻 = 总页 > 1',
        '    ? `<div style="flex:0 0 auto;align-self:center;display:flex;align-items:center;gap:6px;margin:0 0 0 4px">${箭("prev", 招式页 > 0)}<span style="font-size:13px;color:#9a9ab0;font-variant-numeric:tabular-nums">${招式页 + 1}/${总页}</span>${箭("next", 招式页 < 总页 - 1)}</div>`',
        '    : "";',
        '',
        '  const 头 = 结果 ? `<div style="font-size:13px;color:#9a9ab0;margin:0 0 12px">本场：${安(结果)}</div>` : "";',
        '  /* 两排各占一行（`flex-direction:column`），row-gap 10px；',
        '     原来那一版把基础动作和招式格塞进同一个 `nowrap` 的行里 —— 3 个 + 4 个挤在一起，',
        '     窄一点就全糊。拆开以后两排各管各的，谁多谁少都不影响对方。 */',
        '  return 头 + `<div style="display:flex;flex-direction:column;gap:10px">`',
        '    + `<div data-hud-guard="1" style="position:relative;align-self:flex-start;display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0">${基钮}${浮}</div>`',
        '    + `<div style="display:flex;align-items:flex-start;flex-wrap:wrap;gap:10px;min-width:0">${格}${翻}</div>`',
        '    + `</div>`;',
        '}',
        '/* 翻页 / 开关浮层只重画这一块 —— 输入框在 `#ap-root` 外面，玩家打到一半的字不能丢。 */',
        'function 画按钮区() {',
        '  const 盒 = $("#bt-hud-act");',
        '  if (盒 && 缓) 盒.innerHTML = 按钮块(缓.招们, 缓.结果, 缓.队友们, 缓.招表);',
        '}',
        '',
        '/* ===== 出招：所有按钮都走这一条出口（`input.send`） ===== */',
        'let 开背包 = false;',
        'async function 出招(话, 钮) {',
        '  if (!话) return;',
        '  if (钮) 钮.disabled = true;',
        '  try {',
        '    /* **先填进输入框再发**（同「场景切换」那条）：玩家看得见自己"说了"什么。 */',
        '    await api.input.set(话);',
        '    await api.input.send();',
        '  } catch (e) { if (钮) 钮.disabled = false; 出错(e) }',
        '}',
        '',
        '/* ===== 画 ===== */',
        'async function 画() {',
        '  let st = {};',
        '  try { st = (await api.variables.getState()) || {} } catch (e) {}',
        '  let 态 = null;',
        '  try { const s = 字(取(st, "战斗_态")); if (s) 态 = JSON.parse(s) } catch (e) { 态 = null }',
        '  const 没数 = !态;            /* 没有 JSON = 没跑过战斗页 → 只按文本画 */',
        '  const 回合 = 数(取(st, "战斗_回合"));',
        '  const 我方文 = 字(取(st, "战斗_我方"));',
        '  const 敌方文 = 字(取(st, "战斗_敌方"));',
        '  const 结果 = 字(取(st, "战斗_结果"));',
        '  const 包 = 解背包(取(st, "战斗_背包"));',
        '  const 我队 = 档们(态, "我", 我方文);',
        '  const 敌队 = 档们(态, "敌", 敌方文);',
        '  /* 「自己」= `战斗_态.我.名`（场上那只）。守护的目标是**除自己以外**的队友，',
        '     单挑时这个表是空的 → 「守护」按钮置灰。 */',
        '  const 自称 = 字(态 && 态.我 && 态.我.名) || 字(我队[0] && 我队[0].名);',
        '  const 队友们 = 我队.map(function (u) { return 字(u.名) })',
        '    .filter(function (n) { return !!n && n !== 自称 });',
        '  const 招们 = (function () {',
        '    const 档 = 态 && 态.我 && 态.我.档;',
        '    const 列 = (档 && Array.isArray(档.招式)) ? 档.招式 : [];',
        '    const 名们 = [];',
        '    列.forEach(function (m) { const n = 字(m && (m.名 || m)); if (n && 名们.indexOf(n) < 0) 名们.push(n) });',
        '    /* 内置那两招按 `招式名单()` 的口径兜底（档.招式 里一般已经有）。 */',
        '    if (名们.indexOf("普通攻击") < 0) 名们.push("普通攻击");',
        '    if (名们.indexOf("防御") < 0) 名们.push("防御");',
        '    return 名们;',
        '  })();',
        '  /* 名字 → 招式对象：伤害类型只能问招式自己的字段（`伤 / 伤害类型 / 伤害标签 / 类型`），',
        '     而 `招们` 只存了名字 —— 所以在这里把对象按名字挂回去。没有的（内置平A / 防御）不画色块。 */',
        '  const 招表 = (function () {',
        '    const 档 = 态 && 态.我 && 态.我.档;',
        '    const 列 = (档 && Array.isArray(档.招式)) ? 档.招式 : [];',
        '    const 表 = {};',
        '    列.forEach(function (m) { const n = 字(m && (m.名 || m)); if (n && !表[n]) 表[n] = m });',
        '    return 表;',
        '  })();',
        '  /* 曲子名：`战斗_*` 里没有音乐变量，`api.audio.getState()` 是项目里现成的那个',
        '     （「音乐盒」模板用的就是它）。读不到就显示「音乐（未接）」并禁用 ——',
        '     等音乐模块定了再接，这里不自己造 API。 */',
        '  let 曲 = "";',
        '  try { const a = await api.audio.getState(); 曲 = 字(a && (a.title || a.名 || a.曲名 || a.url)) } catch (e) {}',
        '',
        '  const 段们 = [];',
        '  /* 道具分类表（绑定行的 `用法`/`类`）—— 背包清单、选择卡、已选那格共用这一份。 */',
        '  const 表 = 用法表();',
        '  if (要块("我方队伍") || 要块("敌方队伍")) {',
        '    const 半 = [];',
        '    const 栏 = (队, 侧, 文) => {',
        '      if (没数) return 文本卡(侧 === "我" ? "我方" : "敌方", 文);',
        '      /* 左「我方」右「敌方」——这个小标题必须有：多人对战两边格子长得一样，',
        '         不标一句根本分不清哪边是自己。 */',
        '      return `<div style="flex:1 1 0;min-width:0"><div style="color:#8f8fa6;font-size:13px;margin:0 0 6px 2px">${侧 === "我" ? "我方" : "敌方"}</div><div style="display:flex;flex-direction:column;gap:8px">${队.map(function (u) { return 单位(u, 侧, 自称) }).join("")}</div></div>`;',
        '    };',
        '    if (要块("我方队伍")) 半.push(栏(我队, "我", 我方文));',
        '    if (要块("敌方队伍")) 半.push(栏(敌队, "敌", 敌方文));',
        '    段们.push(`<div style="display:flex;gap:18px;align-items:flex-start">${半.join("")}</div>`);',
        '  }',
        '  /* 顶栏：回合 + 背包开关 + 音乐。作者没勾「背包」就不给开关（看不见的开关最烦人）。 */',
        '  const 音 = 钮("♪ " + 安(曲 || "音乐（未接）"), 曲 ? "" : `title="还没接音乐模块 —— 等定了再接"`, !曲);',
        '  const 包钮 = 要块("背包") ? 钮("背包 " + (开背包 ? "▴" : "▾"), "data-开背包=1", false) : "";',
        '  段们.push(`<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:12px 0 0;font-size:13px;color:#9a9ab0"><span style="font-variant-numeric:tabular-nums">回合 ${回合 || 0}</span>${包钮}${音}</div>`);',
        '  if (要块("背包") && 开背包) 段们.push(背包块(包, 态, 结果));',
        '  /* 按钮区单独一个容器 `#bt-hud-act`：翻页 / 开浮层只换它自己的 innerHTML。 */',
        '  if (要块("按钮")) {',
        '    缓 = { 招们: 招们, 结果: 结果, 队友们: 队友们, 包: 包, 态: 态, 表: 表, 招表: 招表 };',
        '    段们.push(`<div id="bt-hud-act" style="margin-top:12px">${按钮块(招们, 结果, 队友们, 招表)}</div>`);',
        '    /* 招式区下面那一行「道具 ▾」+ 已选 —— **常驻**，不跟着「背包 ▾」收放。',
        '       它不在 `#bt-hud-act` 里面：招式翻页只该重画招式那几个按钮，道具行不该跟着抖；',
        '       反过来也一样（`画物区()` 只换 `#bt-hud-物`）。 */',
        '    段们.push(道具块(包, 态, 结果, 表));',
        '  }',
        '',
        '  写(`<div style="margin-bottom:12px;color:#fff;font-size:16px">${安(标题)}</div>` + 段们.join(""));',
        '}',
        '',
        '/* 事件委托挂在 #ap-root 上：`写()` 每次只换 innerHTML，容器本身不重建。 */',
        '$("#ap-root").addEventListener("click", async (e) => {',
        '  const t = e.target;',
        '  if (!t || !t.closest) return;',
        '  const 招 = t.closest("[data-mv]");',
        '  if (招 && !招.disabled) { await 出招("我用「" + 招.getAttribute("data-mv") + "」", 招); return }',
        '  /* 道具分两步：**点一件只是选中**（`data-hud-选`），再点主界面那格「已选」',
        '     （`data-hud-用`）才真发 `用「名字」`。作者：「主界面会显示出你选中的东西。」 */',
        '  const 选 = t.closest("[data-hud-选]");',
        '  if (选 && !选.disabled) {',
        '    选物 = 选.getAttribute("data-hud-选");',
        '    开道具 = false;',
        '    画物区();',
        '    return;',
        '  }',
        '  const 真的用 = t.closest("[data-hud-用]");',
        '  if (真的用 && 选物) { await 出招("用「" + 选物 + "」", 真的用); return }',
        '  /* 「道具 ▾」开合 */',
        '  const 物开 = t.closest("[data-hud-物开]");',
        '  if (物开 && !物开.disabled) { 开道具 = !开道具; 画物区(); return }',
        '  /* 选择卡里五组各自的翻页（一组一页 8 个，各翻各的）。',
        '     `data-hud-wpg` 的值是「组键|向」，组键只认 `物页` 里那五个 ——',
        '     认不出就不动（别让别的属性值顺手改出一个负页码）。 */',
        '  const 物页钮 = t.closest("[data-hud-wpg]");',
        '  if (物页钮 && !物页钮.disabled) {',
        '    const 段 = String(物页钮.getAttribute("data-hud-wpg")).split("|");',
        '    const 组 = 段[0];',
        '    if (Object.prototype.hasOwnProperty.call(物页, 组)) {',
        '      物页[组] = Math.max(0, 数(物页[组]) + (段[1] === "next" ? 1 : -1));',
        '    }',
        '    画物区();',
        '    return;',
        '  }',
        '  /* 「守护谁」：浮层里那个人名、以及队伍栏我方队友那一格，走**同一条出口** */',
        '  const 守谁 = t.closest("[data-hud-pick]");',
        '  if (守谁) { 开守护 = false; 画按钮区(); await 出招("守护 " + 守谁.getAttribute("data-hud-pick")); return }',
        '  /* 翻页：只重画按钮区 —— 整页重画会把焦点和滚动位置一起清掉 */',
        '  const 页钮 = t.closest("[data-hud-pg]");',
        '  if (页钮 && !页钮.disabled) {',
        '    招式页 += (页钮.getAttribute("data-hud-pg") === "next" ? 1 : -1);',
        '    画按钮区();',
        '    return;',
        '  }',
        '  /* 基础动作（普通攻击 / 防御）：按钮上写的就是要发的那句话 */',
        '  const 基 = t.closest("[data-hud-act]");',
        '  if (基 && !基.disabled) { await 出招(字(基.textContent), 基); return }',
        '  const 守开 = t.closest("[data-hud-guard-open]");',
        '  if (守开 && !守开.disabled) { 开守护 = !开守护; 画按钮区(); return }',
        '  if (t.closest("[data-开背包]")) { 开背包 = !开背包; await 画(); return }',
        '  /* 点到别处 = 关掉浮层（别的动作该做的已经做完了，这里是兜底） */',
        '  if (开守护) { 开守护 = false; 画按钮区() }',
        '  if (开道具) { 开道具 = false; 画物区() }',
        '});',
        '',
        '/* 点在 `#ap-root` 外面（比如底下那个输入框）也要关浮层 —— 那条路不经过上面的委托。 */',
        'document.addEventListener("click", (e) => {',
        '  const t = e.target;',
        '  if (!开守护 && !开道具) return;',
        '  if (t && t.closest && t.closest("[data-hud-guard]")) return;',
        '  if (t && t.closest && t.closest("[data-hud-物]")) return;',
        '  if (开守护) { 开守护 = false; 画按钮区() }',
        '  if (开道具) { 开道具 = false; 画物区() }',
        '});',
        '',
        '/* 底下那个输入框在 #ap-root 外面，只绑一次。 */',
        'const 话框 = $("#bt-hud-in"), 话钮 = $("#bt-hud-send");',
        'if (话框 && 话钮) {',
        '  const 送 = async () => {',
        '    const v = 字(话框.value);',
        '    if (!v) return;',
        '    try { await api.input.set(v); await api.input.send(); 话框.value = "" } catch (e) { 出错(e) }',
        '  };',
        '  话钮.addEventListener("click", 送);',
        '  话框.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); 送() } });',
        '}',
        '',
        '画();',
        '/* 消息一变就重画 —— 不然程序改了变量，面板还是旧的。 */',
        'api.events.on("messages.changed", 画);',
        'api.events.on("agent.run.finished", 画);'
      ].join('\n')
    );
  }
});

/* ============================================================
   **AI —— 搜一条，或者让它写一条。**
   ------------------------------------------------------------
   用户：「设计一个按钮，能让ai搜索或者创造大型正则。」

   两件事合在一个对话框里，因为它们回答的是同一个问题
   （「我需要一条做某事的正则，去哪儿弄」）：

     · **在库里找找** —— 本地搜，瞬间出结果，不花钱。
       （库就是「正则」页左边那一列预设，含作者自己存的。）
     · **让 AI 写一条** —— 说人话描述要什么，让它按 ElecKoi 的
       正则结构写一条完整的（查找式 + 替换 + 那一节格式规定）。
       走 /api/ai（用 ElecKoi 自己配好的那个模型，不另要 key）。

   搜出来的、写出来的，都**先摆在这儿看**（含预览），点「用它」才落。
   —— AI 写正则**经常写得差一点**（少个 g、括号没配平、$1 写成 \1），
      直接塞进卡里作者都不知道出了什么事。所以必须先看得见。
   ============================================================ */
var APP_AI = null;

function 开应用AI() {
  APP_AI = { 开: true, 词: '', 忙: false, 果: [], 错: '', 说过: '' };
  画应用AI();
}
function 关应用AI() { APP_AI = null; 画应用AI(); }

/* 本地搜：名字、说明、分组、查找式都过一遍 */
function app搜库(词) {
  var q = String(词 || '').trim().toLowerCase();
  var 库 = [];
  try { 库 = (typeof REGEX_LIB !== 'undefined' && REGEX_LIB) ? REGEX_LIB : [] } catch (e) {}
  if (!q) return 库.slice(0, 12).map(function (p) { return { 名: p.name, 说明: p.desc, 组: p.group, 查找式: p.pattern, 替换: p.replacement, 格式正文: (p.格式 && p.格式.正文) || '', 格式标题: (p.格式 && p.格式.标题) || '' } });
  var 果 = [];
  库.forEach(function (p) {
    var 堆 = [p.name, p.desc, p.group, p.pattern, p.replacement].join(' ').toLowerCase();
    if (堆.indexOf(q) < 0) {
      /* 拆成单字再试一次 —— 「状态栏」搜不到「状态」，两个字就搜得到 */
      var 单 = q.split('');
      if (!单.every(function (c) { return 堆.indexOf(c) >= 0 })) return;
    }
    果.push({ 名: p.name, 说明: p.desc, 组: p.group, 查找式: p.pattern, 替换: p.replacement, 格式正文: (p.格式 && p.格式.正文) || '', 格式标题: (p.格式 && p.格式.标题) || '' });
  });
  return 果;
}

function appAI让写() {
  if (!APP_AI || APP_AI.忙) return;
  var 词 = String((document.getElementById('apai-词') || {}).value || '').trim();
  if (!词) { APP_AI.错 = '先说一句你想要什么'; 画应用AI(); return }
  APP_AI.词 = 词;
  APP_AI.忙 = true;
  APP_AI.错 = '';
  画应用AI();
  /* 把卡里现成的东西给模型看一眼 —— 它写出来的正则才对得上真名字 */
  var 变量名 = [];
  try { 变量名 = app变量路径().map(function (x) { return x.路 }) } catch (e) {}
  var 条目名 = [];
  try { 条目名 = (typeof CARD !== 'undefined' && CARD.entries ? CARD.entries : []).map(function (e) { return String(e.title || '') }).filter(Boolean) } catch (e) {}
  var 系统 = [
    '你是 ElecKoi 卡的正则作者。ElecKoi 是跑在浏览器里的文字冒险客户端，',
    '卡作者可以用「正则」把 AI 回复里的某些原文换成 HTML 或删掉。',
    '',
    '正则规则的结构（照抄这个形状，别自己发明字段）：',
    '  { name, pattern, replacement, displayOnly }',
    '其中 pattern 写成 /正文/标志 —— 标志里 g 是全部匹配。',
    'replacement 里 $1 $2 是括号捕获，$& 是整段匹配。',
    'displayOnly 为 true 时只改显示，发给 AI 的历史还是干净原文（一般都要 true）。',
    '',
    '另外你要写一段「格式规定」：那是给 AI 看的一句话要求，',
    '告诉它「每次回复里要按什么形状写那段原文」—— 正则靠它才有东西可换。',
    '',
    '**只输出一行 JSON，不要 markdown 代码围栏，不要解释。** 形状：',
    '{"名称":"…","说明":"…","查找式":"/…/g","替换":"…","格式正文":"…"}',
    '其中「替换」和「格式正文」里的换行一律写成 \\n。'
  ].join(String.fromCharCode(10));
  var 提示 = [
    '卡名：' + (function () { try { return String((CARD && CARD.name) || '（没写）') } catch (e) { return '（没写）' } })(),
    '卡里的变量：' + (变量名.length ? 变量名.slice(0, 40).join('、') : '（还没有）'),
    '卡里的设定条目：' + (条目名.length ? 条目名.slice(0, 40).join('、') : '（还没有）'),
    '',
    '作者想要这样一条正则（用他的原话，说人话，不用管术语）：',
    词,
    '',
    '请写一条完整的。做得扎实一点：该有的样式、该说的话都写进去。'
  ].join(String.fromCharCode(10));
  fetch('/api/ai', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 任务: '通用', 提示: 提示, 系统: 系统, 温度: 0.3 })
  }).then(function (r) { return r.json() }).then(function (d) {
    if (!APP_AI) return;
    APP_AI.忙 = false;
    APP_AI.说过 = d && d.模型 ? ('用的模型：' + d.模型) : '';
    if (!d || !d.ok) { APP_AI.错 = AI失败说明(d, '没问到模型'); 画应用AI(); return }
    var 条 = appAI解析(String(d.文本 || ''));
    if (!条) { APP_AI.错 = '模型回的东西看不懂 —— 原文留在下面，可以自己抄进「自定义正则」：\n\n' + String(d.文本 || '').slice(0, 1500); 画应用AI(); return }
    APP_AI.果 = [条];
    APP_AI.错 = '';
    画应用AI();
  }).catch(function (e) {
    if (!APP_AI) return;
    APP_AI.忙 = false;
    APP_AI.错 = AI失败说明(e, '问不动');
    画应用AI();
  });
}

/* 模型回的东西解析成一条 —— **宽进**：围栏、前后废话都忍 */
function appAI解析(文) {
  var s = String(文 || '').trim();
  /* 去掉 markdown 围栏 */
  s = s.replace(/^\s*\x60\x60\x60[a-z]*\s*/i, '').replace(/\x60\x60\x60\s*$/, '').trim();
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  var o = null;
  try { o = JSON.parse(s) } catch (e) { return null }
  if (!o || typeof o !== 'object') return null;
  var 查 = String(o['查找式'] || o.pattern || '').trim();
  var 替 = String(o['替换'] || o.replacement || '');
  if (!查 || !替) return null;
  return {
    名: String(o['名称'] || o.name || '').trim() || 'AI 写的一条',
    说明: String(o['说明'] || o.desc || '').trim(),
    组: 'AI 写的',
    查找式: 查,
    替换: 替,
    格式正文: String(o['格式正文'] || '').trim(),
    格式标题: String(o['名称'] || o.name || '').trim() ? ('应用页 · ' + String(o['名称'] || o.name).trim()) : '应用页 · AI 写的'
  };
}

/* 把一条（库里的或 AI 写的）落成应用页上的一条 */
function appAI采用(k) {
  if (!APP_AI || !APP_AI.果[k]) return;
  var 条 = APP_AI.果[k];
  var 新 = app新增('raw');
  新.标题 = 条.名;
  新.参数 = { 查找式: 条.查找式, 替换: 条.替换 };
  新.格式正文 = String(条.格式正文 || '');
  新.格式标题 = String(条.格式标题 || '');
  APPS.items.push(新);
  APPS_选 = APPS.items.length - 1;
  APP_预览签 = '';
  STORE.saveApps();
  try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
  关应用AI();
  render();
  app说('加好了「' + 条.名 + '」—— 右边能改查找式和替换，改完点「应用当前效果」');
}

function 画应用AI() {
  var 盒 = document.getElementById('apai-mask');
  if (!APP_AI) { if (盒 && 盒.parentNode) 盒.parentNode.removeChild(盒); return }
  if (!盒) {
    盒 = document.createElement('div');
    盒.id = 'apai-mask';
    盒.className = 'apfmt-mask';
    盒.addEventListener('mousedown', function (ev) { if (ev.target === 盒) 关应用AI(); });
    document.body.appendChild(盒);
  }
  var h = '';
  h += '<div class="apfmt-dlg studio-surface studio-surface--task" role="dialog" aria-label="查找或生成正则">';
  h += '<div class="studio-surface__head"><h2 class="studio-surface__title">查找或生成正则</h2>' +
    '<button class="studio-control studio-control--icon studio-control--close" data-ap-ai-close="1" ' +
    'aria-label="关闭正则助手">×</button></div><div class="studio-surface__body">';
  h += '<label class="rfld"><span>你想要一条做什么的正则？<em>（例：把【状态】那一段画成一块漂亮的面板）</em></span>' +
    '<textarea class="apfmt-ta" id="apai-词" rows="3" placeholder="例：每次回复末尾的【状态】那一段，画成一排带进度条的格子">' + esc(APP_AI.词) + '</textarea></label>';
  h += '<div class="apfmt-dlg-f">';
  h += '<button class="studio-control" data-ap-ai-search="1">搜索本地库</button>';
  h += '<button class="studio-control studio-control--primary" data-ap-ai-write="1"' + (APP_AI.忙 ? ' disabled' : '') + '>' + (APP_AI.忙 ? 'AI 正在写…' : '用 AI 生成') + '</button>';
  if (APP_AI.说过) h += '<span class="rrep-hint" role="status">' + esc(APP_AI.说过) + '</span>';
  h += '</div>';
  if (APP_AI.忙) {
    h += '<div class="apf-note">正在问模型 —— 写一条大正则要十几秒，别关这个框。</div>';
  }
  if (APP_AI.错) {
    h += '<div class="apf-err" style="white-space:pre-wrap;max-height:210px;overflow:auto">' + esc(APP_AI.错) + '</div>';
  }
  if (APP_AI.果.length) {
    h += '<div class="apai-果">';
    APP_AI.果.forEach(function (k, i) {
      h += '<div class="apai-条">';
      h += '<div class="apai-条-h"><b>' + esc(k.名) + '</b>' + (k.组 ? '<span class="apcard-tag">' + esc(k.组) + '</span>' : '') +
        '<button class="rsave" data-ap-ai-use="' + i + '">用它</button></div>';
      if (k.说明) h += '<div class="apf-note">' + esc(k.说明) + '</div>';
      h += '<div class="apai-段"><i>查找式</i><code>' + esc(k.查找式) + '</code></div>';
      h += '<div class="apai-段"><i>替换</i><pre>' + esc(String(k.替换).slice(0, 900)) + '</pre></div>';
      if (k.格式正文) h += '<div class="apai-段"><i>格式规定（会进设定库）</i><pre>' + esc(String(k.格式正文).slice(0, 700)) + '</pre></div>';
      h += '</div>';
    });
    h += '</div>';
  }
  h += '</div></div>';
  盒.innerHTML = h;
}

document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  var el;
  /* 正则页那张卡片上「去应用页改这一节」 */
  el = t.closest('[data-regex-to-app]');
  if (el) {
    var 找 = String(el.getAttribute('data-regex-to-app') || '');
    var kk = -1;
    for (var z = 0; z < APPS.items.length; z += 1) { if (APPS.items[z] && APPS.items[z].id === 找) { kk = z; break } }
    if (kk < 0) { app说('应用页里那条已经删了'); return }
    开应用格式弹窗(kk, el);
    return;
  }
  el = t.closest('[data-ap-ai]');
  if (el) { 开应用AI(); return }
  el = t.closest('[data-ap-ai-close]');
  if (el) { 关应用AI(); return }
  el = t.closest('[data-ap-ai-write]');
  if (el) { appAI让写(); return }
  el = t.closest('[data-ap-ai-search]');
  if (el) {
    var q = String((document.getElementById('apai-词') || {}).value || '').trim();
    APP_AI.词 = q;
    APP_AI.果 = app搜库(q).slice(0, 10);
    APP_AI.错 = APP_AI.果.length ? '' : ('库里没找到「' + q + '」。\n可以换个说法再搜，或者点「让 AI 写一条」让它给你造一条。');
    画应用AI();
    return;
  }
  el = t.closest('[data-ap-ai-use]');
  if (el) { appAI采用(parseInt(el.getAttribute('data-ap-ai-use'), 10) || 0); return }
});


/* ============================================================
   **状态面板的初值 —— 帧一到就有值，别先空一拍。**
   ------------------------------------------------------------
   条例第十三条：交互档也要把初值烤进 HTML。
   status 原来在 #ap-root 里只放一句「正在读变量…」，那一排数值要等 iframe 里
   JS 跑完才出现 —— ElecKoi 里就是**先空一下再刷出来**
   （离线拆开看：几个变量的宏一个都没有）。

   这儿按「名字 + 宏」先铺一遍；iframe 里的 JS 照旧接管（它会把 #ap-root 整个重画），
   所以**逻辑一行没动**，只是**到得更早**。

   ⚠️ 这个函数是**追加在文件末尾**的 —— 上一版把 19 行插进模板中间，
      锚点那行（var 选 = …）在 bars 里也有一份，结果插错了函数、生成时直接炸。
      新加的东西一律追加到末尾，就不会再有这种撞车。
   ============================================================ */
function app状态栏初值(p) {
  var 选 = (p && p.变量 || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
  var 要烤 = 选.length ? 选 : app变量路径().map(function (x) { return x.路 });
  if (!要烤.length) return '<p class="ap-mut">正在读变量…</p>';
  return 要烤.map(function (路) {
    var 短 = String(路).split('/').pop();
    return '<div style="display:flex;align-items:baseline;gap:10px;padding:4px 0">' +
      '<span style="color:#a9a9c0;min-width:4.5em">' + esc(短) + '</span>' +
      /* ⚠️ 宏路径按**点**拆（卡体检 B42 就是这么判的：拿 `.` 取头，要求它是变量树顶层）；
         而 JS 那边读的是**拍平后的键**（斜杠）—— 所以只有宏这一处换成点。 */
      '<span style="font-variant-numeric:tabular-nums">{{get_message_variable::' + String(路).replace(/\//g, '.') + '}}</span></div>';
  }).join('');
}
/* ============================================================
   **切卡类型时美化这边要跟着变**（用户：正常卡不是 galgame 对话框，
   也不需要第二个设定库格式词条；切换要自动消失/增加第二个格式词条，内容自动设置好）
   ------------------------------------------------------------
   · galgame → 建/更新「输出格式规定（新窗口）」（第二个格式词条；作者改过的从备用位置取回）
   · 普通卡 → 收进备用位置再撤掉那一条（不再真删，切回来原样还原）
   · 当前在美化页就重画（模板/套装按 是GAL卡() 走）
   ============================================================ */
var 第二格式名 = '输出格式规定（新窗口）';
/* ============================================================
   **第二窗口那条「输出格式规定（新窗口）」的正文**（单一真源）
   ------------------------------------------------------------
   用户：切多窗口时第二格式词条要自动建/更新，内容和第一窗口「自动设置好」。
   所以这里只负责拼：抬头 + 媒体协议 + 开窗规则 + **say 对话协议 / 立绘映射**
   第二窗口只教这一轮独有的界面输出，不把主窗日常格式再塞一遍。
   演出那一节来自 演出素材.js 的 格式节()（和第一窗口用的是同一份文案）——
   两处都别自己写 say 协议（写两份早晚漂开）。
   ============================================================ */
function 拼第二格式正文() {
  var 模 = (typeof 取窗口模式 === 'function') ? 取窗口模式() : '覆盖';
  var 演 = (typeof 演出附文本 === 'function') ? String(演出附文本() || '') : '';
  return 演出素材.第二窗口格式(模, 演, (typeof 窗口模式表 !== 'undefined' && 窗口模式表[模]) || 模);
}
/* **参数叫「要第二窗」，不叫「要GAL」**（2026-10-24 改名）。
   它原来叫 `要GAL`，于是三个调用点都照着名字传「是不是 galgame」——
   可这条词条的寿命是「galgame **且** 多窗口」，名字把人带沟里了。
   现在唯一判据在 `演出素材.要第二窗()`，调用方只传结果。 */
/* **在途标记**（2026-10-26）：STORE.create 是异步的，而两条调用路径
   （设窗口模式 / 演出素材.同步）会在**同一个 tick** 里都进到这里。
   两边都是「先查有没有 → 没有再 create」，查的时候都还是 null → 建两条。
   它不报错，只是偶发多出一条同名第二格式词条（刷新后又只剩一条），最难查。
   这里用模块级标记挡住第二次；then/catch 里一定要清掉，
   否则将来库抛一次错就永远建不了。 */
var 第二格式在建 = false;

/* ============================================================
   **备用位置：切走时收起来，切回来取回去**（2026-11-02 作者：切回来不许丢信息）
   ------------------------------------------------------------
   原来切走是**真删**：STORE.remove 掉，卡里那条就没了；切回多窗口只能按模板
   重拼一份正文 —— 作者手改过的字再也回不来（以前靠 `制作区.记住的形态` 事后
   重建，结果对，但过程里数据是真的删过的，记忆一丢 / 换台机器就没了）。

   现在先「收」再删：整条原样写进 `CARDINFO.备用词条[标题]`（跟着 card.json 走），
   切回多窗口从这里取回。取回分两种：
     · 作者没改过 → 用当场重拼的正文（和改动前逐字节一样，照旧自动跟随格式节）；
     · 作者改过（手改标记）→ 原样用他那一份，之后任何同步都不再按模板盖掉它。

   **为什么不挂在 `CARDINFO.制作区` 下面**：制作区 的 写状态() 每次都会整块重写
   那一个字段（只保留它认识的键），挂在里面会被下一次切模板顺手抹掉。

   三个小函数写在**本函数体内**（只这里用）：门禁是从源码里整段抠这个函数去跑的，
   依赖外层私有函数会让抠出来的那份跑不起来。
   ============================================================ */
var 美化同步队尾 = Promise.resolve();
function 美化同步卡类型(要第二窗) {
  var 备用键 = '备用词条';
  var 时STORE = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
  var 时工程 = 时STORE ? 时STORE.project : null;
  var 时库 = 时STORE ? 时STORE.vault : null;
  var 时卡 = (typeof CARD !== 'undefined' && CARD) ? CARD : null;
  var 时信息 = (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO : null;
  function 上下文仍在() {
    if (!时STORE || typeof STORE === 'undefined' || STORE !== 时STORE) return false;
    if (时STORE.project !== 时工程) return false;
    if (时STORE.vault !== 时库) return false;
    if (typeof CARD === 'undefined' || CARD !== 时卡) return false;
    if (typeof CARDINFO === 'undefined' || CARDINFO !== 时信息) return false;
    return true;
  }
  function 读备用() {
    try {
      if (!时信息 || typeof 时信息 !== 'object') return null;
      var 表 = 时信息[备用键];
      if (!表 || typeof 表 !== 'object') return null;
      var r = 表[第二格式名];
      return (r && typeof r === 'object') ? r : null;
    } catch (e) { return null }
  }
  async function 写备用(条, 自动正文) {
    if (!条) return { ok: false, 说明: '没有可记录的词条' };
    if (!上下文仍在()) return { ok: false, 说明: '工程、卡或卡信息已变化，已取消' };
    if (!时STORE || !时STORE.live) return { ok: false, 说明: '离线模式不能写备用词条' };
    if (!时信息 || typeof 时信息 !== 'object') return { ok: false, 说明: '卡信息不可用' };
    if (typeof 时STORE.saveCard !== 'function') return { ok: false, 说明: '当前存储不支持保存卡信息' };
    var 旧表 = 时信息[备用键];
    var 旧表在 = !!(旧表 && typeof 旧表 === 'object');
    var 旧条 = 旧表在 ? 旧表[第二格式名] : undefined;
    var 表 = 旧表在 ? 旧表 : {};
    var 正 = String(条.body || '');
    var 自 = String(自动正文 || '');
    表[第二格式名] = {
      标题: 第二格式名,
      板: 条.board || 'concept',
      子: 条.sub || 'code',
      正文: 正,
      /* 算不出自动正文时也按「作者改过」算：宁可原样留着，也别拿空串把它盖掉 */
      手改: (自 === '') ? true : (正 !== 自),
      摘要: String(条.digest || ''),
      标记: Array.isArray(条.flags) ? 条.flags : ['always', 'public'],
      权重: 条.importance || 5,
      别名: Array.isArray(条.aliases) ? 条.aliases : []
    };
    if (!旧表在) 时信息[备用键] = 表;
    var 存;
    try { 存 = await 时STORE.saveCard(); } catch (e) { 存 = { ok: false }; }
    if (!上下文仍在()) return { ok: false, 说明: '保存备用词条后工程、卡或卡信息已变化' };
    if (!(存 && 存.ok === true && !存.local)) {
      try {
        if (旧表在) {
          if (旧条 === undefined) delete 表[第二格式名];
          else 表[第二格式名] = 旧条;
        } else {
          delete 时信息[备用键];
        }
      } catch (e) {}
      return { ok: false, 说明: '备用词条保存失败' };
    }
    return { ok: true, 说明: '备用词条已保存' };
  }
  async function 清备用() {
    if (!上下文仍在()) return { ok: false, 说明: '工程、卡或卡信息已变化，已取消' };
    if (!时信息 || typeof 时信息 !== 'object') return { ok: true, 说明: '卡信息不可用，无需清理' };
    var 表 = 时信息[备用键];
    if (!表 || typeof 表 !== 'object' || !表[第二格式名]) return { ok: true, 说明: '没有备用词条需要清理' };
    if (!时STORE || !时STORE.live || typeof 时STORE.saveCard !== 'function') return { ok: false, 说明: '离线模式不能清理备用词条' };
    var 旧条 = 表[第二格式名];
    delete 表[第二格式名];
    var 表空 = !Object.keys(表).length;
    if (表空) delete 时信息[备用键];
    var 存;
    try { 存 = await 时STORE.saveCard(); } catch (e) { 存 = { ok: false }; }
    if (!上下文仍在()) return { ok: false, 说明: '清理备用词条后工程、卡或卡信息已变化' };
    if (!(存 && 存.ok === true && !存.local)) {
      try {
        if (表空) 时信息[备用键] = 表;
        表[第二格式名] = 旧条;
      } catch (e) {}
      return { ok: false, 说明: '清理备用词条保存失败' };
    }
    return { ok: true, 说明: '备用词条已清理' };
  }
  async function 删词条(条, 自动正文) {
    if (!条 || !条.short) return { ok: false, 说明: '没有可删除的词条' };
    if (!上下文仍在()) return { ok: false, 说明: '工程、卡或卡信息已变化，已取消' };
    if (!时STORE || !时STORE.live || typeof 时STORE.post !== 'function') return { ok: false, 说明: '离线模式不能删除词条' };
    /* **顺序不能反**：先收进备用位置（正文 / 摘要 / 标记 / 权重 / 别名），
       保存成功后再删盘上那条。反了就只剩一个 short，正文再也拿不回来。 */
    var 备 = await 写备用(条, 自动正文);
    if (!备.ok) return 备;
    if (!上下文仍在()) return { ok: false, 说明: '写备用后工程、卡或卡信息已变化' };
    var 删 = await 时STORE.post('/api/delete', { short: 条.short });
    if (!上下文仍在()) return { ok: false, 说明: '删除词条后工程、卡或卡信息已变化' };
    if (!删 || 删.ok !== true || 删.local) return { ok: false, 说明: (删 && 删.message) ? String(删.message) : '删除词条失败' };
    try { if (typeof 时STORE.push === 'function') 时STORE.push({ kind: 'delete', entry: 条 }); } catch (e) {}
    时卡.entries = (时卡.entries || []).filter(function (e) { return !e || e.short !== 条.short });
    try {
      if (typeof STATE !== 'undefined' && STATE && STATE.selected === 条.short) {
        STATE.selected = (时卡.entries && 时卡.entries.length) ? 时卡.entries[0].short : '';
      }
    } catch (e) {}
    /* **删完也要刷一次**：切回单窗口后条目删了、可页面上还挂着，得手动点一下卡型才消失。 */
    try { if (typeof render === 'function') render(); } catch (e) {}
    return { ok: true, 说明: '第二格式词条已删除' };
  }
  var 执行 = async function () {
    try {
      if (!上下文仍在()) return { ok: false, 说明: '工程、卡或卡信息已变化，已取消' };
      if (!时卡 || typeof 时卡 !== 'object') return { ok: false, 说明: '当前卡不可用' };
      var 有 = null;
      try { 有 = (时卡.entries || []).filter(function (e) { return e && e.title === 第二格式名 })[0] || null } catch (e) {}
      var 正文 = '';
      try { 正文 = 拼第二格式正文(); } catch (e) {}
      var 备用 = 读备用();
      if (要第二窗) {
        if (有) {
          var 现文 = String(有.body || '');
          if (备用 && 备用.手改) {
            /* 这条正文归作者：只把「他现在改成什么样」记回备用位置，绝不按模板盖掉 */
            if (现文 === 正文) {
              /* 他又改回自动那份了，标记没意义 */
              var 清1 = await 清备用();
              if (!清1.ok) return 清1;
              return { ok: true, 说明: '作者已改回自动内容，备用记录已清理' };
            }
            if (现文 !== String(备用.正文 || '')) {
              var 写1 = await 写备用(有, 正文);
              if (!写1.ok) return 写1;
              return { ok: true, 说明: '已记录作者手改内容' };
            }
            return { ok: true, 说明: '保留作者手改内容' };
          }
          if (现文 !== 正文) {
            if (!时STORE || !时STORE.live || typeof 时STORE.save !== 'function') return { ok: false, 说明: '离线模式不能保存正文' };
            var 存文 = await 时STORE.save(有.short, { body: 正文 });
            if (!上下文仍在()) return { ok: false, 说明: '保存正文后工程、卡或卡信息已变化' };
            if (!(存文 && 存文.ok === true && !存文.local)) return { ok: false, 说明: '正文保存失败' };
            /* 保存成功后才改内存 */
            有.body = 正文;
          }
          /* 正文已经是自动那份，备用位置没有留下的价值（留着反而会旧） */
          if (备用) {
            var 清2 = await 清备用();
            if (!清2.ok) return 清2;
          }
          return { ok: true, 说明: '第二格式词条已同步' };
        }
        if (!时STORE || !时STORE.live || typeof 时STORE.create !== 'function') return { ok: false, 说明: '离线模式不能创建词条' };
        var 取回 = !!(备用 && 备用.手改);
        var 资料 = {
          title: 第二格式名,
          digest: (备用 && 备用.摘要) ? 备用.摘要 : 'galgame 多窗口的第二窗口格式（自动生成；切回单窗口 / 普通卡会自动删，删掉的正文收在记忆里，切回多窗口原样还原）',
          /* 手改过的那条原样取回；没改过的当场重拼（和原来逐字节一样） */
          body: 取回 ? String(备用.正文 || '') : 正文,
          flags: (备用 && 备用.标记) ? 备用.标记 : ['always', 'public'],
          importance: (备用 && 备用.权重) ? 备用.权重 : 5,
          aliases: (备用 && 备用.别名) ? 备用.别名 : []
        };
        var e2 = await 时STORE.create('concept', 'code', 资料, true);
        if (!上下文仍在()) return { ok: false, 说明: '创建词条后工程、卡或卡信息已变化' };
        if (!e2 || !e2.short) return { ok: false, 说明: '创建词条未返回有效 short' };
        /* STORE.create 自己会 push entry 和 render，这里不重复 push */
        if (typeof 演出素材 !== 'undefined' && 演出素材.要第二窗 && !演出素材.要第二窗()) {
          /* 建完发现已经不需要第二窗口了：直接按删除路径回收，不递归调用自己 */
          return await 删词条(e2, 正文);
        }
        /* 手改的那条**留着记录**——它是「别再按模板盖」的唯一凭据；自动那份用完就清 */
        if (!取回) {
          var 清3 = await 清备用();
          if (!清3.ok) return 清3;
        }
        return { ok: true, 说明: '第二格式词条已创建' };
      }
      if (!有) return { ok: true, 说明: '没有需要删除的第二格式词条' };
      return await 删词条(有, 正文);
    } catch (err) {
      try { console.error('[美化同步卡类型]', err) } catch (e) {}
      return { ok: false, 说明: '同步失败：' + ((err && err.message) || err) };
    }
  };
  美化同步队尾 = 美化同步队尾.then(执行, 执行);
  return 美化同步队尾;
}

/* ============================================================
   **P22 双窗口：工作室侧设置（2026-10-18）**
   ------------------------------------------------------------
   卡级设置，存在 CARDINFO（vault/card.json）：
     · 覆盖：单窗口一直聊（默认，最省事）
     · 追加：玩家可以点按钮再开一个窗口，旧窗口压黑/自我休眠
   第二格式词条的内容会按这个模式自动更新（「美化同步卡类型」里拼进去）。
   运行时的开窗按钮/旧块黑屏靠前端页 + 插件，这里只负责「写得对」。
   ============================================================ */
var 窗口模式表 = {
  '覆盖': '单窗口覆盖',
  '追加': '多窗口追加（旧块黑屏）'
};
function 取窗口模式() {
  try { return (CARDINFO && 窗口模式表[CARDINFO.输出窗口模式]) ? CARDINFO.输出窗口模式 : '覆盖' } catch (e) { return '覆盖' }
}
/* ============================================================
   两种窗口模式说明（2026-10-18 用户反馈⑤：说得更清楚）
   ------------------------------------------------------------
   用户要的是「一句话就能分清」：
     单窗口 = 所有内容同一个窗口覆盖显示；
     多窗口 = 聊满后旧窗口压黑、点「再开一个窗口」，新窗口第一轮只出界面。
   这几句进**问号**（页面上只留当前模式那一行），不再往页面堆长句。
   ============================================================ */
function 窗口模式说明(v) {
  if (v === '追加') {
    return '多窗口追加（旧块黑屏）：所有内容还是同一张卡，只是分在几个窗口里显示 —— 一个窗口聊满之后，' +
      '玩家点「再开一个窗口」接着聊；旧窗口当场压黑、不再接收操作，状态从变量 / localStorage 恢复。' +
      '新窗口第一轮只出界面、正文留空，下一轮才开始正常对话。';
  }
  return '单窗口覆盖：所有内容（正文 / 面板 / 场景 / 选项）都在同一个窗口里覆盖显示，换一段就盖掉上一段，' +
    '最省事、最不容易出错；不做旧块黑屏。';
}
function 设窗口模式(v) {
  if (!是GAL卡()) return Promise.resolve({ ok: false, preflight: true, 话: '只有 galgame 卡才能设置窗口模式' });
  if (!Object.hasOwn(窗口模式表, v)) return Promise.resolve({ ok: false, preflight: true, 话: '未知的窗口模式：' + v });
  var 区 = (typeof 制作区 !== 'undefined' && 制作区) ? 制作区 : null;
  if (!区 || typeof 区.应用模板 !== 'function') return Promise.resolve({ ok: false, preflight: true, 话: '制作区接口缺失，窗口模式未写卡' });
  return 区.应用模板(v === '追加' ? 'gal-say-multi' : 'gal-say-single', { 窗口: v });
}
try {
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-winmode]') : null;
    if (!b||b.disabled) return;
    var 果 = 设窗口模式(b.getAttribute('data-winmode'));
    /* 只补「前置校验失败、根本没写卡」的明确一句；共用动作失败由制作区自己的提示负责 */
    if (果 && typeof 果.then === 'function') 果.then(function (r) {
      if (r && r.preflight===true && !r.moved && !r.busy && r.话) { try { if (typeof 说一句 === 'function') 说一句(r.话) } catch (e) {} }
    });
  });
} catch (e) {}

/* ============================================================
   **插入素材的格式检测（2026-10-18 用户要求）**
   ------------------------------------------------------------
   用户原话：「有检测吗？得有提示玩家格式不对，才能点 AI 补格式吧」
   所以：填文件 / 名字 / 绑定时就检查，把「哪里不对」贴在按钮上方；
   点「确定并登记」前再校验一遍（不过就不写 manifest）；
   「让 AI 补格式」只在**真有格式问题**时给针对性的补写提示，没问题就直说不用补。
   检查口径与 P0/P1 同一份：媒体清单 的 名称合法 / 本地路径错 / 校验条（URL 白名单、路径 sanitize、类别、属性）。
   ============================================================ */
function 由路径取扩展(文件) {
  var s = String(文件 || '').split('?')[0].split('#')[0].replace(/\\/g, '/');
  var m = /[.]([A-Za-z0-9]{1,5})$/.exec(s);
  return m ? m[1].toLowerCase() : '';
}
function 类别扩展要求(类) {
  if (类 === '立绘' || 类 === '背景' || 类 === 'CG') return { 类: 'image', 扩展: ['png', 'jpg', 'jpeg', 'webp', 'gif'] };
  if (类 === 'BGM' || 类 === '环境音' || 类 === '音效' || 类 === '语音') return { 类: 'audio', 扩展: ['mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac'] };
  if (类 === '视频') return { 类: 'video', 扩展: ['mp4', 'webm', 'mov', 'm4v'] };
  return null;
}
function 插入素材草稿() {
  var 块 = function (id) { return document.getElementById(id); };
  var 类 = (typeof 当前素材类 === 'function') ? 当前素材类() : 'CG';
  var 绑定框 = 块('gal-ins-绑定'), 表情框 = 块('gal-ins-表情'), 套装框 = 块('gal-ins-套装'), 名框 = 块('gal-ins-名'), 文件框 = 块('gal-ins-文件');
  var 绑定 = 绑定框 ? String(绑定框.value || '') : '';
  var 表情 = 表情框 ? String(表情框.value || '') : 美化插入表情;
  var 套装 = 套装框 ? String(套装框.value || '').trim() : '';
  var 名 = 名框 ? String(名框.value || '').trim() : 美化插入名;
  var 文件 = 文件框 ? String(文件框.value || '').trim() : 美化插入文件;
  var 链 = /^https?:\/\//i.test(文件);
  var 自绑用途 = 绑定 === '__media_use__' && (类 === '背景' || 类 === 'BGM');
  var 项 = { 类别: 类, 文件: 文件, 类型: 链 ? 'link' : 'file', 体积: (链 ? 0 : (Number(美化插入体积) || 0)), 说明: '', 名称: 名 };
  if (类 === '立绘') {
    项.角色 = 绑定; 项.表情 = 立绘套装表情(套装, 表情);
    if (绑定) 项.关联 = [绑定];
  } else if (自绑用途) {
    var 自动名 = 名 || 由文件取名(文件).replace(/[\\/:*?"<>|#【】\s]/g, '_').slice(0, 30);
    if (自动名.length < 2) 自动名 = 类 + '_' + 自动名;
    项.名称 = 自动名; 项.用途 = (类 === 'BGM' ? 'BGM_' : '背景_') + 自动名; 项.关联 = [项.用途];
  } else if (绑定) 项.关联 = [绑定];
  return { 类别: 类, 绑定: 绑定, 表情: 表情, 套装: 套装, 名: 名, 文件: 文件, 项: 项, 自绑用途: 自绑用途 };
}
function 准备素材登记项(api, 清, 输入, 自绑用途) {
  var 项 = Object.assign({}, 输入);
  var 名 = 项.名称;
  if (!名 && 项.类别 === '立绘' && 项.角色) 名 = 立绘序号名(清, 项.角色);
  if (!名 || 清.条目.some(function (条) { return 条.名称 === 名; })) {
    名 = api.自动名称(清, 名 || 由文件取名(项.文件));
  }
  项.名称 = 名;
  if (自绑用途) {
    项.用途 = api.规范用途(项);
    项.关联 = [项.用途];
  }
  return 项;
}
function 插入素材校验() {
  var api = 媒体库API();
  var 错 = [], 警 = [];
  var 草 = 插入素材草稿();
  if (!api) return { ok: false, 错误: ['媒体清单.js 没加载（index.html 少一行？）'], 警告: [], 草稿: 草 };
  if (!草.文件) 错.push('先填文件路径或链接（或点「上传本地文件」去素材中心传一份）');
  else {
    if (/^(javascript|vbscript|file|about|chrome):/i.test(草.文件)) 错.push('这个地址不能用：只允许 http(s) 链接或工程内相对路径');
    else if (!/^https?:\/\//i.test(草.文件)) {
      var 路错 = api.本地路径错(草.文件);
      if (路错) 错.push(路错);
    }
    var 扩 = 由路径取扩展(草.文件);
    var 要 = 类别扩展要求(草.类别);
    if (要 && 扩 && 要.扩展.indexOf(扩) < 0) 错.push('文件格式对不上：「' + 草.类别 + '」要 ' + 要.扩展.join(' / ') + '，这条是 .' + 扩 + '（换素材，或改类别）');
    if (要 && !扩 && /^https?:\/\//i.test(草.文件)) 警.push('链接里看不出文件类型，先按「' + 草.类别 + '」登记；玩家那边加载失败就换直链');
  }
  if (草.类别 === '立绘' && !草.绑定) 错.push('立绘要先选人物词条（名称 = 角色（罗马序号））');
  if (草.套装 && 草.套装 !== '校服' && !api.换装表情(草.项.表情)) 错.push('套装可选日常装、约会装、睡衣或泳衣，也可在类别后用「·」添加款名。请使用常用表情。');
  if (/[_\s/\\<>#【】]/.test(草.套装)) 错.push('套装名不能有空格、下划线、斜杠或格式标记。');
  if (草.名 && !api.名称合法(草.名)) 错.push('名字要 2~40 字，且不能有空格 / 斜杠 / 冒号 / 【】 / #');
  /* 再用 P0 的校验条兜一遍（URL 白名单 / 路径 / 类别 / 属性同一份口径） */
  try {
    var 清 = 媒体库.清单 || api.新清单();
    var 原位 = 可绑定立绘套装() && 草.绑定 ? 找立绘位(清, 草.绑定, 草.项.表情) : null;
    var 草条 = 原位 ? Object.assign({}, 原位, 草.项, { 名称: 草.名 || 原位.名称, 表情: 原位.表情, 用途: 原位.用途 })
      : 准备素材登记项(api, 清, 草.项, 草.自绑用途);
    if (草.项.名称 && 草.项.名称 !== 草条.名称) 警.push('已有同名素材，将自动加序号保存为「' + 草条.名称 + '」');
    if (原位) 警.push('保存将更新 ' + 原位.code + '，沿用这一位置的原短号。');
    else {
      草条.id = 'tmp-插入素材校验';
      草条.code = api.下个短号(清, 草.类别) || '#C1';
    }
    var 校 = api.校验条(api.规范条(草条), 清, { 忽略id: 原位?.id });
    (校.错误 || []).forEach(function (x) {
      if (错.indexOf(x) < 0) 错.push(x);
    });
    (校.警告 || []).forEach(function (x) { if (x.indexOf('体积未知') < 0 && 警.indexOf(x) < 0) 警.push(x); });
  } catch (e) { if (错.indexOf('检查时出错：' + ((e && e.message) || e)) < 0) 错.push('检查时出错：' + ((e && e.message) || e)); }
  return { ok: !错.length, 错误: 错, 警告: 警, 草稿: 草 };
}
function 显示插入校验(校) {
  var 错 = (校 && 校.错误) || [], 警 = (校 && 校.警告) || [];
  var 话 = '';
  if (错.length) 话 = '有 ' + 错.length + ' 处要改：' + 错.join('；');
  else if (警.length) 话 = '可以登记；提醒：' + 警.join('；');
  else 话 = '格式检查通过，可以「确定并登记」。';
  美化插入话 = 话;
  try {
    var 盒 = document.getElementById('gal-ins-msg');
    if (盒) { 盒.textContent = 话; 盒.style.color = 错.length ? '#8a3b3b' : ''; }
  } catch (e) {}
  return { ok: !错.length, 错误: 错, 警告: 警, 话: 话 };
}

/* ============================================================
   **插入素材控件（2026-10-18 用户反馈修正）**
   ------------------------------------------------------------
   用户原话：「环境音或者其他什么模块，后面不应该是其他词条吗？或者所有模块的都行？
   或者在前面再加一个 3 大板块选择？而且后面的下拉条，包括表情下拉条，都应该有个空吧，
   或者自动空？环境音怎么可能有高兴。前面的大模块下拉条换了，后面也要跟着换」
   落法：
     · 不加多余的板块下拉 —— 绑定词条用 optgroup 按板块分组列**全部**（所有板块都能绑）；
     · 立绘例外：只列人物词条（立绘的绑定义是「这个角色」）；
     · 表情控件**只在立绘**出现；第一项是空 = 默认（平静），不再默认「高兴」；
     · 类别下拉一换就整张卡重画（后面的控件跟着换，绑定值清空，避免残留不相关词条）。
   ============================================================ */
function 插入素材控件HTML(素API3) {
  var 类 = 当前素材类();
  var 绑定选项 = 类 === '立绘'
    ? '<option value="">请选择人物</option><optgroup label="人物 / 实体">' + 立绘角色选项() + '</optgroup>'
    : '<option value="">暂不绑定</option>' + 分组词条选项(类);
  if (类 === '背景' || 类 === 'BGM') 绑定选项 = '<option value="">仅存入素材库</option><option value="__media_use__"' + (美化插入绑定 === '__media_use__' ? ' selected' : '') + '>登记为可调用' + (类 === 'BGM' ? '音乐' : '背景') + '</option>' + 词条选项HTML(类, 美化插入绑定 === '__media_use__' ? '' : 美化插入绑定);
  var 冻因 = '';
  if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') 冻因 = 制作区.冻结原因();
  var 来源 = 美化插入来源 || (/^https?:\/\//i.test(美化插入文件) ? 'link' : 'upload');
  var 可配置套装 = 可绑定立绘套装();
  var 套装字段 = 可配置套装 ? 立绘套装字段(媒体库.清单, 美化插入绑定, 美化插入套装) : {};
  var 内容 = 素材绑定界面.HTML({
    类别: 类, 类别选项: ((素API3 && 素API3.类别表) || []).map(function (c) { return {值: c.键, 名称: c.键}; }),
    绑定选项HTML: 绑定选项, 表情选项HTML: 表情选项(美化插入表情, 套装字段.旧表情),
    文件: 美化插入文件, 名称: 美化插入名, 来源: 来源,
    可配置套装: 可配置套装, 套装: 美化插入套装, ...套装字段,
    批量可用: STORE.live && !冻因,
    冻结原因: (美化插入绑定 || 类 === '立绘') ? 冻因 : '', AI说明: 美化插入AI说明, 已绑定: !!美化插入绑定
  });
  return '<fieldset id="gal-ins-fields" style="border:0;padding:0;margin:0;min-width:0"' +
    ((美化插入上传中 || 美化插入登记中) ? ' disabled' : '') + '>' + 内容 + '</fieldset>';
}

/* ============================================================
   P2 · 媒体库（manifest 唯一真源）— 美化页分区（2026-10-18）
   ------------------------------------------------------------
   数据只在两处：工程里 vault/media/manifest.json（真源）与内存 媒体库.清单。
   · 读：GET /api/media-manifest（一次；失败**不自动重试**，给「重新读」按钮 —— E-076）
   · 写：POST /api/media-manifest {清单}（服务端校验通过才落盘；失败原样报出来）
   · 代号 = #短号，分配后冻结；AI 只输出代号；真实文件名/链接只在 manifest 与正则里。
   验收（task-34 P2）：上传/改名/换链接代号不变；超限有提示；换卡类型列表同步过滤。
   ============================================================ */
var 媒体库 = { 清单: null, 指纹: '', 待保存: null, 读错: '', 读中: false, 搜索: '', 查看全部: false, 上传中: '', 上传进度: 0, 已试: false, 迁移: null };

function 媒体库重置工程() {
  Object.assign(媒体库, { 清单:null, 指纹:'', 待保存:null, 读错:'', 读中:false, 搜索:'', 查看全部:false, 已试:false, 迁移:null, 读任务:null });
}

function 媒体库API() {
  return (typeof 媒体清单 !== 'undefined' && 媒体清单) ? 媒体清单 : null;
}
function 媒体库提示(话) {
  话 = String(话 || '');
  /* 同一页上「插入素材」那张卡也用这句话显示结果（两个入口共享一条状态） */
  美化插入话 = 话;
  媒体库.读错 = '';
  if (typeof 说一句 === 'function') 说一句(话);
  if (typeof render === 'function') render();
}
function 媒体库重新读() {
  媒体库.清单 = null; 媒体库.指纹 = ''; 媒体库.读错 = ''; 媒体库.已试 = false; 媒体库.读任务 = null;
  return 媒体库读();
}
function 媒体库读(继续) {
  var api = 媒体库API(), 工程 = STORE.project, 仓 = STORE.vault;
  var 同工程 = function () { return STORE.project === 工程 && STORE.vault === 仓; };
  var p;
  if (!api) p = Promise.resolve(null);
  else if (媒体库.清单) p = Promise.resolve(媒体库.清单);
  else if (媒体库.读任务 && 媒体库.读工程 === 工程 && 媒体库.读仓 === 仓) p = 媒体库.读任务;
  else {
    媒体库.读中 = true; 媒体库.已试 = true; 媒体库.读错 = '';
    媒体库.读工程 = 工程; 媒体库.读仓 = 仓;
    p = Promise.resolve().then(function () { return fetch('/api/media-manifest', {cache:'no-store'}); }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      if (!同工程()) return null;
      if (!d || !d.ok || (d.校验 && d.校验.ok === false)) throw new Error([].concat(d && (d.错误 || d.error || (d.校验 && d.校验.错误)) || '素材清单读取失败').join('；'));
      媒体库.清单 = api.规范清单(d.清单); 媒体库.迁移 = d.迁移 || null;
      媒体库.指纹 = String(d.指纹 || '');
      return 媒体库.清单;
    }).catch(function (e) {
      if (同工程()) 媒体库.读错 = '读不到素材库：' + String(e.message || e) + '。请点击重新读。';
      return null;
    }).finally(function () {
      if (媒体库.读任务 === p) { 媒体库.读任务 = null; 媒体库.读中 = false; }
      if (同工程() && typeof render === 'function') render();
    });
    媒体库.读任务 = p;
  }
  return p.then(function (清) { var 有效 = 同工程() ? 清 : null; if (继续) 继续(有效); return 有效; });
}
function 媒体库写(新清单, 重放) {
  var 写工程 = STORE.project, 写仓 = STORE.vault;
  var api = 媒体库API();
  if (!api) return Promise.reject(new Error('媒体清单.js 没加载'));
  if (typeof fetch !== 'function') return Promise.reject(new Error('这个环境没有 fetch'));
  function 冲突错(d, 待写) {
    var 话 = (d && 错误文字(d)) || '素材库已被其他窗口更新，请重新读取后再保存。';
    var e = new Error(话);
    e.冲突 = true;
    e.待保存 = api.规范清单(待写);
    e.指纹 = String((d && d.指纹) || '');
    e.当前错误 = d && (d.错误 || d.error);
    return e;
  }
  function 错误文字(d) {
    var a = [].concat((d && (d.错误 || d.error)) || []);
    return a.length ? a.join('；') : '';
  }
  function 提交(清单, 基指纹, 已重试) {
    return fetch('/api/media-manifest', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 清单: 清单, 工程: 写工程, 仓: 写仓, 基指纹: 基指纹 || '' })
    }).then(function (r) {
      return Promise.resolve().then(function () { return r.json(); }).catch(function () { return null; }).then(function (d) {
        if (r.status === 409 || (d && d.ok === false && d.冲突 === true)) {
          var e = 冲突错(d, 清单);
          /* 冲突时**不改内存里的旧清单 / 旧指纹**：否则下一次还会拿旧整表去覆盖。 */
          媒体库.待保存 = { 清单: e.待保存, 指纹: 基指纹 || '', 重放: (typeof 重放 === 'function') ? 重放 : null, 说明: e.message, 时间: Date.now() };
          if (!已重试 && typeof 重放 === 'function') {
            return 媒体库重新读().then(function (最新) {
              if (!最新) throw e;
              return Promise.resolve().then(function () { return 重放(最新); }).then(function (果) {
                var 再清 = (果 && 果.清单 !== undefined) ? 果.清单 : 果;
                if (!再清) throw e;
                return 提交(api.规范清单(再清), 媒体库.指纹, true);
              });
            }, function () { throw e; });
          }
          throw e;
        }
        if (!d || !d.ok) throw new Error(错误文字(d) || '保存失败');
        if (STORE.project !== 写工程 || STORE.vault !== 写仓) throw new Error('工程已变化，未覆盖当前素材库');
        媒体库.清单 = api.规范清单(d.清单);
        媒体库.指纹 = String(d.指纹 || '');
        媒体库.待保存 = null;
        return 媒体库.清单;
      });
    });
  }
  return 提交(api.规范清单(新清单), 媒体库.指纹 || '', false);
}
function 媒体库重试待保存() {
  var 待 = 媒体库.待保存;
  if (!待 || typeof 待.重放 !== 'function') { 媒体库提示('没有可重试的待保存改动'); return Promise.resolve(false); }
  return 媒体库重新读().then(function (最新) {
    if (!最新) { 媒体库提示('素材库还没读出来，先点「重新读」再重试'); return false; }
    return Promise.resolve().then(function () { return 待.重放(最新); }).then(function (果) {
      var 清 = (果 && 果.清单 !== undefined) ? 果.清单 : 果;
      return 媒体库写(清, 待.重放).then(function () { 媒体库提示('待保存改动已写入素材库'); return true; });
    }).catch(function (e) { 媒体库提示('重试没写成：' + ((e && e.message) || e)); return false; });
  });
}
function 由文件取名(文件) {
  var s = String(文件 || '').split('?')[0].split('#')[0];
  s = s.slice(s.lastIndexOf('/') + 1);
  var i = s.lastIndexOf('.');
  if (i > 0) s = s.slice(0, i);
  return s.replace(/^[0-9a-z]{6,10}-/i, '') || '素材';
}
document.addEventListener('change', async function (ev) {
  var input = ev.target;
  if (!input.matches || !input.matches('[data-mk3-title-upload]')) return;
  var file = input.files && input.files[0];
  if (!file) return;
  var project = STORE.project;
  var vault = STORE.vault;
  var card = CARDINFO;
  var token = (input.__mk3TitleUploadToken || 0) + 1;
  input.__mk3TitleUploadToken = token;
  if (token === 1) input.__mk3TitleUploadWasDisabled = !!input.disabled;
  input.disabled = true;
  var fieldset = input.closest('fieldset');
  var status = fieldset && fieldset.querySelector('[data-mk3-title-status]');
  var 仍有效 = function () {
    return input.__mk3TitleUploadToken === token && STORE.project === project && STORE.vault === vault && CARDINFO === card;
  };
  if (status) status.textContent = '正在上传…';
  try {
    var 回执 = await STORE.uploadMedia(file, file.name);
    if (!仍有效()) return;
    if (!回执 || !回执.path) throw new Error('上传回执缺少文件路径');
    var 登记 = await 媒体库登记项({类别:'背景',名称:file.name,用途:'标题_'+file.name,文件:回执.path,体积:回执.bytes,原始文件名:file.name,类型:'file',适用:'galgame',关联:[]}, true, false);
    if (!仍有效()) return;
    if (登记 !== true) throw new Error('背景素材登记失败');
    var 条目 = 媒体库.清单.条目.find(function (项) {
      return 项.类别 === '背景' && 项.文件 === 回执.path;
    });
    if (!条目) throw new Error('未找到已登记的背景素材');
    var 改 = 制作区.改参数('开场图', 条目.code);
    if (!改 || !改.ok) throw new Error('标题背景参数未保存：' + ((改 && 改.话) || '未知原因'));
    var 保存 = await 制作区.等待保存();
    if (!仍有效()) return;
    if (保存 === false || (保存 && 保存.ok === false)) throw new Error('标题背景保存失败');
    if (status) status.textContent = '已上传并设为标题背景';
  } catch (err) {
    if (!仍有效()) return;
    if (status) status.textContent = '上传失败：' + (err.message || err);
  } finally {
    if (input.__mk3TitleUploadToken === token) {
      input.disabled = !!input.__mk3TitleUploadWasDisabled;
      input.__mk3TitleUploadToken = 0;
    }
  }
});
function 媒体库体积(bytes) {
  var n = Number(bytes) || 0;
  if (n >= 1048576) return (Math.round(n / 1048576 * 10) / 10) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}
/** 登记一条：能复用的直接说复用；新代号由 媒体清单 分配并冻结 */
function 作者立绘登记(api, 清, 项, 预期) {
  var 原 = 找立绘位(清, 项.角色, 项.表情);
  var 版本 = 原 ? JSON.stringify([原.id, 原.文件, 原.名称, 原.哈希]) : '';
  if (预期.版本 === undefined) 预期.版本 = 版本;
  else if (预期.版本 !== 版本) throw new Error('这张立绘已被另一窗口修改，请重新查看后再保存。');
  if (!原) return api.新增媒体(清, 准备素材登记项(api, 清, 项, false), { 现在: Date.now() });
  var 补 = {
    名称: 项.名称 || 原.名称, 文件: 项.文件, 类型: 项.类型,
    体积: 项.体积 || (原.文件 === 项.文件 ? 原.体积 : 0),
    关联: Array.from(new Set([...(原.关联 || []), ...(项.关联 || [])])),
    适用: 原.适用, 表情: 原.表情
  };
  if (原.文件 !== 项.文件) {
    补.哈希 = 项.哈希 || '';
    补.扩展 = 项.扩展 || 由路径取扩展(项.文件);
    补.原始文件名 = 项.原始文件名 || '';
  }
  return api.改媒体(清, 原.code, 补, { 现在: Date.now() });
}
function 登记后素材词条(条, 前) {
  if (媒体库API()?.换装表情(条.表情)) {
    var 词 = globalThis.素材词条;
    var 已有 = 词?.找(CARD?.entries, 词.用途名(条), 条.code);
    if (!已有) return Promise.resolve({ ok: true, 话: 前 + '；已绑定套装和表情' });
  }
  return 绑定后生成素材词条(条, 前);
}
function 由立绘文件识别表情(输入) {
  var api = 媒体库API();
  var 素 = globalThis.素材登记;
  var 已登记 = 输入.类别 === '立绘' && (api?.换装表情(输入.表情)?.[2] || 输入.表情);
  var 名 = 由文件取名(输入.原始文件名 || 输入.名称 || 输入.name).replace(/[)）】]+$/, '');
  var 末尾 = 名.split(/[-_·.\s（(【]+/).pop();
  for (var 词 of [已登记, 末尾]) {
    var 情 = 素?.规范Gal立绘表情(词);
    if (素?.Gal立绘表情.includes(情)) return 情;
  }
  return '';
}
async function 保存立绘批量(上下文, 候选) {
  var api = 媒体库API();
  if (!上下文.有效() || !api || !候选.length || 美化插入登记中) return;
  var 清 = 媒体库.清单 || await 媒体库读();
  if (!上下文.有效() || !清 || 美化插入登记中) return;
  var 计划 = [];
  var 跳过 = [];
  var 见 = new Set();
  for (var 选 of 候选) {
    var 情 = 由立绘文件识别表情(选);
    var 名 = 选.原始文件名 || 选.名称 || 选.name;
    if (!情) { 跳过.push(名); continue; }
    if (见.has(情)) throw new Error('已选择多张「' + 情 + '」，请保留一张后重试。');
    见.add(情);
    var 表情 = 立绘套装表情(上下文.套装, 情);
    var 原 = 找立绘位(清, 上下文.角色, 表情);
    计划.push({ 选: 选, 名: 名, 表情: 表情, 原: 原, 预期: {} });
  }
  if (!计划.length) throw new Error('没有识别到常用表情。文件名末尾请写表情，例如「林晴-微笑.png」。');
  var 更新 = 计划.filter(条 => 条.原).map(条 => 条.原.code);
  var 提醒 = 上下文.角色 + ' · ' + (上下文.套装 || '默认立绘') + '，绑定 ' + 计划.length + ' 张。';
  if (更新.length) 提醒 += '\n以下位置会换图并沿用短号：' + 更新.join('、') + '。';
  if (跳过.length) 提醒 += '\n这些文件未识别出表情，将跳过：' + 跳过.join('、') + '。';
  if (!confirm(提醒) || !上下文.有效()) return;
  async function 执行() {
    var 上传令牌 = 计划.some(条 => 条.选 instanceof File) ? crypto.randomUUID() : '';
    for (var 条 of 计划) {
      if (!上下文.有效()) throw new Error('当前工程或绑定目标已改变。');
      var 选 = 条.选;
      if (选 instanceof File) {
        var 上传 = await STORE.uploadMedia(选, 由文件取名(选.name),
          { scope: { project: 上下文.工程, vault: 上下文.仓, type: '立绘' }, token: 上传令牌 });
        if (!上传?.path) throw new Error(条.名 + ' 未返回上传路径。');
        选 = { 文件: 上传.path, 类型: 'file', 体积: 上传.bytes || 0 };
      }
      条.项 = { 类别: '立绘', 角色: 上下文.角色, 表情: 条.表情, 文件: 选.文件, 类型: 选.类型,
        体积: 选.体积 || 0, 哈希: 选.哈希 || '', 扩展: 选.扩展, 原始文件名: 条.名,
        适用: 上下文.范围, 关联: [上下文.角色] };
      条.预期.版本 = 条.原 ? JSON.stringify([条.原.id, 条.原.文件, 条.原.名称, 条.原.哈希]) : '';
    }
    var 回执 = [];
    var 对照 = function (最新) {
      if (!上下文.有效()) throw new Error('当前工程或绑定目标已改变。');
      if (globalThis.制作区?.冻结原因?.()) throw new Error(制作区.冻结原因());
      回执 = [];
      for (var 条 of 计划) {
        var 果 = 作者立绘登记(api, 最新, 条.项, 条.预期);
        if (!果.ok) throw new Error(条.名 + '：' + 果.错误.join('；'));
        回执.push(果.条目);
        最新 = 果.清单;
      }
      return 最新;
    };
    await 媒体库写(对照(媒体库.清单 || 清), 对照);
    var 词条问题 = [];
    for (var 条 of 回执) {
      if (!上下文.有效()) return;
      var 词 = await 登记后素材词条(条, 条.code);
      if (!词.ok) 词条问题.push(词.话);
    }
    if (上下文.有效()) 媒体库提示('已绑定 ' + 回执.length + ' 张立绘，短号：' +
      回执.map(条 => 条.code).join('、') + (词条问题.length ? '。需处理：' + 词条问题.join('；') : '。'));
  }
  美化插入登记中 = 执行();
  重画插入原步(上下文.有效);
  try { await 美化插入登记中; }
  finally { 美化插入登记中 = null; 重画插入原步(上下文.有效); }
}
function 打开立绘批量入口(从图库) {
  var api = 媒体库API(), 守卫 = 捕获插入上下文守卫(), 草 = 插入素材草稿();
  if (!api || !可绑定立绘套装() || !STORE.live || !守卫 || !守卫() || 美化插入登记中) return;
  if (!草.绑定) { 媒体库提示('先选要绑定的人物。'); return; }
  if (草.套装 && 草.套装 !== '校服' &&
      (/[_\s/\\<>#【】]/.test(草.套装) || !api.换装表情(立绘套装表情(草.套装, '平静')))) {
    媒体库提示('套装可选日常装、约会装、睡衣或泳衣，也可用「·」添加款名。'); return;
  }
  var 上下文 = { 工程: STORE.project, 仓: STORE.vault, 范围: 当前素材范围(), 角色: 草.绑定, 套装: 草.套装,
    有效: function () { return 守卫() && 美化插入绑定 === 草.绑定 && 美化插入套装 === 草.套装; } };
  var 保存 = function (项) {
    return 保存立绘批量(上下文, 项).catch(function (e) { if (上下文.有效()) 媒体库提示('批量绑定失败：' + e.message); });
  };
  if (!从图库) {
    var 文件框 = document.createElement('input');
    文件框.type = 'file'; 文件框.multiple = true; 文件框.accept = '.png,.jpg,.jpeg,.webp,.gif'; 文件框.hidden = true;
    文件框.addEventListener('change', function () {
      var 文件们 = Array.from(文件框.files || []);
      文件框.remove();
      void 保存(文件们);
    }, { once: true });
    文件框.addEventListener('cancel', function () { 文件框.remove(); }, { once: true });
    document.body.appendChild(文件框);
    文件框.click();
    return;
  }
  媒体库读(function (清) {
    if (!清 || !上下文.有效()) return;
    var 选图 = 清.条目.filter(条 => ['立绘', '背景', 'CG'].includes(条.类别) && 条.文件 && 媒体条目适用当前卡(条));
    if (!选图.length) { 媒体库提示('当前作品的素材库还没有图片。'); return; }
    var 旧 = document.getElementById('gal-ins-批量图库'); if (旧) 旧.close();
    var 对话 = document.createElement('dialog');
    对话.id = 'gal-ins-批量图库';
    对话.className = 'studio-surface studio-surface--picker';
    对话.setAttribute('aria-labelledby', 'studio-bulk-portraits-title');
    对话.innerHTML = '<form method="dialog" class="studio-surface__frame">' +
      '<header class="studio-surface__head"><h2 class="studio-surface__title" id="studio-bulk-portraits-title">从本卡图库批量绑定立绘</h2></header>' +
      '<div class="studio-surface__body"><p>' + esc(草.绑定 + ' · ' + (草.套装 || '默认立绘')) + '</p>' +
      '<fieldset class="studio-fields"><legend>选择图片</legend><div>' +
      选图.map((条, i) => '<label class="studio-choice"><input type="checkbox" name="图片" value="' + i + '"><span>' +
        esc(条.code + ' ' + 条.名称 + ' · ' + (由立绘文件识别表情(条) || '未识别表情')) + '</span></label>').join('') +
      '</div></fieldset></div><footer class="studio-surface__actions">' +
      '<button type="submit" class="studio-control" value="取消" autofocus>取消</button>' +
      '<button type="submit" class="studio-control studio-control--primary" value="绑定">绑定所选图片</button></footer></form>';
    对话.addEventListener('close', function () {
      var 选择 = Array.from(对话.querySelectorAll('input[name="图片"]:checked'), 项 => 选图[Number(项.value)]);
      if (对话.returnValue === '绑定' && 选择.length) void 保存(选择);
      对话.remove();
    }, { once: true });
    document.body.appendChild(对话);
    对话.showModal();
  });
}
function 媒体库登记项(项, 跳过审核, 自绑用途, 是作者立绘位) {
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 同工程 = function () { return STORE.project === 工程 && STORE.vault === 仓; };
  var api = 媒体库API();
  if (!api) { 媒体库.读错 = '媒体清单.js 没加载'; 媒体库提示('媒体清单.js 没加载'); return Promise.resolve(false); }
  if (项.适用 === undefined) 项.适用 = 当前素材范围();
  var 执行 = function () {
    return new Promise(function (好) {
      var r = null;
      var 预期 = {};
      var 登记到 = function (清) {
        if (!同工程()) throw new Error('工程已变化，本次登记已停止');
        var 冻因 = 项.关联 && 项.关联.length && globalThis.制作区?.冻结原因?.();
        if (冻因) throw new Error(冻因);
        if (!清) throw new Error('媒体库还没读出来，先点「重新读」');
        if (!是作者立绘位) Object.assign(项, 准备素材登记项(api, 清, 项, 自绑用途));
        var 果 = 是作者立绘位 ? 作者立绘登记(api, 清, 项, 预期) : api.新增媒体(清, 项, {});
        if (!果.ok) throw new Error('没登记成：' + (果.错误 || []).join('；'));
        r = 果;
        return 果.清单;
      };
      var 开写 = function (清) {
        if (!同工程()) { 好(false); return; }
        try {
          var 新清 = 登记到(清);
          if (r.复用) {
            var 前复 = '这条已经在媒体库里了（' + r.条目.code + '），直接复用';
            /* 复用一条**已经绑定**的素材 = 又绑了一次 → 素材词条照样刷新（幂等）。 */
            if (!(r.条目.关联 && r.条目.关联.length)) { 媒体库提示(前复); 好(true); return; }
            登记后素材词条(r.条目, 前复).then(function (g) { if (同工程()) 媒体库提示(g.话); 好(同工程() && !!g.ok); });
            return;
          }
          媒体库写(新清, function (最新) { return 登记到(最新); }).then(function () {
            if (!同工程()) { 好(false); return; }
            媒体库.读错 = '';
            var 前 = r.复用
              ? ('这条已经在媒体库里了（' + r.条目.code + '），直接复用')
              : ((r.改了 ? '已更新原短号：' : '已登记：') + r.条目.code + '「' + r.条目.名称 + '」' + ((r.警告 && r.警告.length) ? '（' + r.警告.join('；') + '）' : ''));
            /* 绑定成功（有关联）→ 自动生成 / 更新卡内「素材词条」（task-18）。
               没绑定（「保存但不绑定」/ 只是上传）→ 不动卡。 */
            if (!(r.条目.关联 && r.条目.关联.length)) { 媒体库提示(前); 好(true); return; }
            登记后素材词条(r.条目, 前).then(function (g) {
              if (是作者立绘位) Object.assign(项, r.条目);
              if (同工程()) 媒体库提示(g.话);
              好(同工程() && !!g.ok);
            });
          }).catch(function (e) { 媒体库提示('没存进媒体库：' + ((e && e.message) || e)); 好(false); });
        } catch (e) { if (同工程()) 媒体库提示('素材登记失败：' + String(e.message || e)); 好(false); }
      };
      if (媒体库.清单) { 开写(媒体库.清单); return; }
      媒体库读(开写);
    });
  };
  var 关联 = (项.关联 && 项.关联.length) ? 项.关联.slice() : [];
  if (!关联.length || 跳过审核 || typeof 开时间框 !== 'function') return 执行();
  var 立绘 = 项.类别 === '立绘';
  return new Promise(function (完成) {
  var 已选 = false;
  var 提交 = function () { 已选 = true; Promise.resolve(执行()).then(完成, function () { 完成(false); }); };
  var 按钮 = [{ 文: '取消', 做: function () { 已选 = true; 完成(false); } }];
  if (!立绘) 按钮.push({ 文: '保存但不绑定', 做: function () { 项.关联 = []; 提交(); } });
  按钮.push({ 文: 立绘 ? '确认登记（绑定角色）' : '保存并绑定', 主: true, 做: 提交 });
  开时间框({
    题: '登记这条素材，并绑定「' + 关联.join('、') + '」？',
    说明: '确认后会做两件事：① 在媒体 manifest 里记「关联词条」；② 在**本卡**生成 / 更新一条「素材词条」' +
      '（concept/code，标题 = 用途名），正文是【素材】#代号 · 类别/类型 /【文件】/【用法】/【触发】四行 —— 等于把这条素材复制一份快照进卡。' +
      ' 它不会改你绑的那条词条的正文 / 关键词 / 格式词条；绑定之后改媒体库也不影响这张卡（要刷新就再绑定一次）。' +
      ' 解绑只删关联，素材词条留着（要删请到设定库手动删）。' +
      (立绘 ? ' （立绘的绑定同时决定它的角色名：名称 = 角色（罗马序号）。）' : ''),
    按钮: 按钮
  });
  var 框 = document.getElementById('st-time-dlg');
  if (!框) { 完成(false); return; }
  var 观察 = new MutationObserver(function () { if (!框.isConnected) { 观察.disconnect(); if (!已选) 完成(false); } });
  观察.observe(document.body, { childList: true });
  });
}
/* ============================================================
   绑定成功 → 生成 / 更新卡内「素材词条」（task-18 · 2026-10-18）
   ------------------------------------------------------------
   两个绑定入口共用这一条：插入素材的「确定并登记」、媒体库行内绑定。
   真正的生成在 素材词条.js（数据层，写回只走 STORE.create / mutateEntry）；
   这里只做两件事：调它、把结果拼成一句人话。
   失败也照实说出来（带了「没生成」和原因）—— 别让作者以为绑上了却没有词条。
   ============================================================ */
function 绑定后生成素材词条(条, 前话) {
  var 前 = String(前话 || '');
  var 词 = (typeof 素材词条 !== 'undefined' && 素材词条) ? 素材词条 : null;
  if (!词) return Promise.resolve({ ok: false, 话: 前 + '；素材词条.js 没加载，没生成素材词条' });
  var p;
  try { p = 词.生成(条) } catch (e) {
    return Promise.resolve({ ok: false, 话: 前 + '；素材词条没生成：' + ((e && e.message) || e) });
  }
  return Promise.resolve(p).then(function (r) {
    if (r && r.ok) {
      var 动 = r.动作 === '更新' ? '已更新素材词条' : (r.动作 === '无变化' ? '素材词条已经是这个内容' : '已生成素材词条');
      var 尾 = (r.条 && r.条.short) ? (' ' + r.条.short + '「' + r.条.title + '」（' + r.板 + '/' + r.子 + '）') : '';
      var 警 = (r.体检 && r.体检.警告 && r.体检.警告.length) ? '（' + r.体检.警告.join('；') + '）' : '';
      return { ok: true, 话: 前 + '；' + 动 + 尾 + 警, 结果: r };
    }
    var 错 = (r && r.错误 && r.错误.length) ? r.错误.join('；') : '未知原因';
    var 做 = (r && r.动作 === '更新') ? '素材词条没更新' : '素材词条没生成';
    return { ok: false, 话: 前 + '；' + 做 + '：' + 错, 结果: r };
  }).catch(function (e) {
    return { ok: false, 话: 前 + '；素材词条没生成：' + ((e && e.message) || e), 结果: null };
  });
}

/* ============================================================
   媒体库行内绑定（媒体库每一行上的那个下拉）
   ------------------------------------------------------------
   和「插入素材 → 确定并登记」是同一件事的快捷方式：
   写 manifest 的「关联」→ 存盘 → 生成 / 更新素材词条。
   只绑一条词条（下单选中的那条）；要绑多条走插入素材那边。
   ============================================================ */
function 媒体库行内绑定(码, 标题) {
  var api = 媒体库API();
  if (!api) { 媒体库提示('媒体清单.js 没加载'); return Promise.resolve(false) }
  码 = String(码 || '').trim();
  标题 = String(标题 || '').trim();
  if (!码 || !标题) return Promise.resolve(false);
  var 冻因 = globalThis.制作区?.冻结原因?.();
  if (冻因) { 媒体库提示(冻因); return Promise.resolve(false); }
  var 清 = 媒体库.清单;
  if (!清) { 媒体库提示('媒体库还没读出来（先点「重新读」再绑定）'); return Promise.resolve(false) }
  var 条 = api.查媒体(清, 码);
  if (!条) { 媒体库提示('没有这条素材：' + 码); return Promise.resolve(false) }
  if (!媒体条目适用当前卡(条)) { 媒体库提示('请先把这条素材的适用范围设为当前作品可用。'); return Promise.resolve(false) }
  var 绑定到 = function (基清) {
    var 当条 = api.查媒体(基清, 码);
    if (!当条) return { ok: false, 错误: ['没有这条素材：' + 码] };
    if (!媒体条目适用当前卡(当条)) return { ok: false, 错误: ['请先把这条素材的适用范围设为当前作品可用。'] };
    var 关 = (当条.关联 || []).slice();
    if (关.indexOf(标题) < 0) 关.push(标题);
    return api.改媒体(基清, 码, { 关联: 关 }, { 现在: Date.now() });
  };
  var r = 绑定到(清);
  if (!r.ok) { 媒体库提示('没绑成：' + (r.错误 || []).join('；')); return Promise.resolve(false) }
  return 媒体库写(r.清单, function (最新) {
    var 再 = 绑定到(最新);
    if (!再.ok) throw new Error('没绑成：' + (再.错误 || []).join('；'));
    r = 再;
    return 再.清单;
  }).then(function (新清) {
    var 新条 = api.查媒体(新清, 码) || r.条目;
    var 前 = '已绑定 ' + 码 + '「' + 新条.名称 + '」→「' + 标题 + '」';
    媒体库.读错 = '';
    return 绑定后生成素材词条(新条, 前).then(function (g) {
      媒体库提示(g.话);
      return !!g.ok;
    });
  }).catch(function (e) {
    媒体库提示('没存进媒体库：' + ((e && e.message) || e));
    return false;
  });
}
function 媒体库迁移() {
  var api = 媒体库API();
  var 报 = 媒体库.迁移 && 媒体库.迁移.报告;
  var 话 = 报 ? ('旧素材登记里有 ' + 报.迁移 + ' 条可以迁移' + (报.跳过.length ? '，' + 报.跳过.length + ' 条要手工处理' : '') + '。迁过来以后代号就固定了。') : '没有可迁移的旧素材登记。';
  if (typeof 开时间框 !== 'function') { 媒体库提示(话); return; }
  开时间框({
    题: '把旧素材登记迁进媒体库？',
    说明: 话,
    按钮: [
      { 文: '取消' },
      { 文: '迁移', 主: true, 做: function () {
        fetch('/api/media-manifest', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ 动作: '迁移旧登记', 工程: STORE.project, 仓: STORE.vault, 基指纹: 媒体库.指纹 || '' })
        }).then(function (r) {
          return Promise.resolve().then(function () { return r.json(); }).then(function (d) { return { 状态: r.status, 数据: d }; });
        }).then(function (果) {
          var d = 果.数据;
          if (果.状态 === 409 || (d && d.ok === false && d.冲突 === true)) {
            var 话2 = (d && [].concat(d.错误 || d.error || '素材库已被其他窗口更新，请重新读取后再迁移').join('；')) || '素材库已被其他窗口更新，请重新读取后再迁移';
            媒体库重新读();
            throw new Error(话2 + '（已重新读取最新素材库，请核对后再点迁移）');
          }
          if (!d || !d.ok) throw new Error((d && (d.错误 || d.error)) ? [].concat(d.错误 || d.error).join('；') : '迁移失败');
          媒体库.清单 = api ? api.规范清单(d.清单) : null;
          媒体库.指纹 = String(d.指纹 || '');
          媒体库.迁移 = null;
          媒体库.待保存 = null;
          媒体库提示('已迁移 ' + ((d.迁移 && d.迁移.迁移) || 0) + ' 条到媒体库');
        }).catch(function (e) { 媒体库提示('迁移失败：' + ((e && e.message) || e)); });
      } }
    ]
  });
}
/* 模板制作 / 页面效果 / 制作区当前参数里也存着素材代号。
   删素材前一起算，否则模板还会引用一个已删掉的代号。 */
function 素材库模板引用(清单) {
  var 出 = {};
  var api = 媒体库API();
  var 基准 = null;
  try { 基准 = api && api.规范清单(清单); } catch (e) { 基准 = null; }
  if (!基准) return 出;
  var 有码 = {};
  (基准.条目 || []).forEach(function (条) { if (条 && 条.code) 有码[条.code] = 1; });
  var 收 = function (参, 出处) {
    if (!参 || typeof 参 !== 'object') return;
    var 码们 = [];
    try {
      if (typeof 模板制作 !== 'undefined' && 模板制作 && typeof 模板制作.模板引用码们 === 'function') {
        码们 = 模板制作.模板引用码们(参) || [];
      }
    } catch (e) {}
    for (var i = 0; i < 码们.length; i++) {
      var 码 = String(码们[i] || '');
      if (!码 || !有码[码]) continue;
      if (!出[码]) 出[码] = [];
      if (出[码].indexOf(出处) < 0) 出[码].push(出处);
    }
  };
  try {
    var 卡信息 = (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO : null;
    var 库 = 卡信息 && 卡信息.模板制作;
    if (库) {
      var 模板们 = 库.模板们 || 库.模板 || {};
      if (模板们 && typeof 模板们 === 'object' && !Array.isArray(模板们)) {
        Object.keys(模板们).forEach(function (id) {
          var t = 模板们[id];
          if (!t || typeof t !== 'object') return;
          收(t.参数 !== undefined ? t.参数 : t, '模板「' + id + '」');
        });
      }
    }
    if (卡信息 && 卡信息.制作区) 收(卡信息.制作区.参数 !== undefined ? 卡信息.制作区.参数 : 卡信息.制作区, '制作区当前参数');
    var 页面 = (typeof APPS !== 'undefined' && APPS && Array.isArray(APPS.items)) ? APPS.items : [];
    for (var i = 0; i < 页面.length; i++) {
      var it = 页面[i];
      if (!it || typeof it !== 'object') continue;
      收(it.参数 !== undefined ? it.参数 : it, '页面「' + (it.标题 || it.模板 || (i + 1)) + '」');
    }
  } catch (e) {}
  return 出;
}
function 媒体库删除占用(清单, 码) {
  var api = 媒体库API(); if (!api) return null;
  var 条 = api.查媒体(清单 || api.新清单(), 码);
  if (!条) return null;
  var 使用处 = (条.关联 || []).slice();
  var 卡引用 = typeof 素材库卡引用 === 'function' && 素材库卡引用(清单, {包含停用:true, 列出位置:true});
  if (卡引用 && 卡引用.引用位置) 使用处 = 使用处.concat(卡引用.引用位置[条.code] || []);
  var 模引用 = 素材库模板引用(清单);
  if (模引用 && 模引用[条.code]) 使用处 = 使用处.concat(模引用[条.code]);
  var 去重 = [];
  for (var i = 0; i < 使用处.length; i++) if (去重.indexOf(使用处[i]) < 0) 去重.push(使用处[i]);
  return { 条: 条, 使用处: 去重 };
}
function 媒体库删(码) {
  var api = 媒体库API(); if (!api) return;
  if (!媒体库.清单) { 媒体库提示('媒体库还没读出来（先点「重新读」再删除）'); return; }
  var 查 = 媒体库删除占用(媒体库.清单, 码);
  if (!查) { 媒体库提示('没有这条素材：' + 码); return; }
  if (查.使用处.length) { 媒体库提示('请先处理 ' + 码 + '「' + 查.条.名称 + '」的引用：' + 查.使用处.join('、')); return; }
  var 删除在 = function (清) {
    var 再查 = 媒体库删除占用(清, 码);
    if (!再查) throw new Error('没有这条素材：' + 码);
    if (再查.使用处.length) throw new Error('请先处理 ' + 码 + '「' + 再查.条.名称 + '」的引用：' + 再查.使用处.join('、'));
    var r = api.删媒体(清, 码);
    if (!r.ok) throw new Error('没删成：' + (r.错误 || []).join('；'));
    return r;
  };
  var 真的删 = function () {
    var r;
    try { r = 删除在(媒体库.清单); } catch (e) { 媒体库提示(e.message || e); return; }
    媒体库写(r.清单, function (最新) { return 删除在(最新).清单; }).then(function () {
      媒体库提示('已删除 ' + 码 + '「' + 查.条.名称 + '」' + ((查.条.关联 && 查.条.关联.length) ? '（它绑的词条：' + 查.条.关联.join('、') + '，正则会由编译链按引用重算）' : ''));
    }).catch(function (e) { 媒体库提示('没存进媒体库：' + ((e && e.message) || e)); });
  };
  if (typeof 开时间框 === 'function') {
    开时间框({ 题: '删掉 ' + 码 + '「' + 查.条.名称 + '」？', 说明: 'manifest 里删掉后，编译链下次就不会再给它生成正则；已经发出去的历史消息不受影响。', 按钮: [{ 文: '取消' }, { 文: '删掉', 主: true, 做: 真的删 }] });
  } else 真的删();
}
function 媒体库改适用(码, 适) {
  var api = 媒体库API(); if (!api) return;
  if (!媒体库.清单) { 媒体库提示('媒体库还没读出来（先点「重新读」再改适用）'); return; }
  var 改在 = function (清) {
    var r = api.改媒体(清, 码, { 适用: 适 });
    if (!r.ok) throw new Error('没改成：' + (r.错误 || []).join('；'));
    return r;
  };
  var r;
  try { r = 改在(媒体库.清单); } catch (e) { 媒体库提示(e.message || e); return; }
  媒体库写(r.清单, function (最新) { return 改在(最新).清单; }).then(function () { 媒体库提示(码 + ' 适用：' + api.适用名[适]); })
    .catch(function (e) { 媒体库提示('没存进媒体库：' + ((e && e.message) || e)); });
}
function 媒体库复制(码) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(String(码)); 媒体库提示('已复制代号 ' + 码); return; }
  } catch (e) {}
  if (typeof 弹文本 === 'function') 弹文本({ 标题: '媒体代号（复制给 AI 用）', 值: String(码) });
  else 媒体库提示('代号：' + 码);
}
function 媒体库预览(码) {
  var api = 媒体库API(); if (!api) return;
  var 条 = api.查媒体(媒体库.清单 || api.新清单(), 码);
  if (!条) { 媒体库提示('没有这条素材：' + 码); return; }
  try {
    var 源 = (typeof mediaSrc === 'function') ? mediaSrc(条.文件) : 条.文件;
    var 盒 = document.createElement('div');
    盒.id = 'ml-preview';
    盒.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:24px';
    var 内 = '';
    if (条.轨道 === 'video') 内 = '<video controls playsinline src="' + 源 + '" style="max-width:90vw;max-height:80vh;border-radius:12px;background:#000"></video>';
    else if (条.轨道 === 'bgm' || 条.轨道 === 'amb' || 条.轨道 === 'sfx' || 条.轨道 === 'voice') 内 = '<div style="background:#fff;border-radius:12px;padding:18px 22px;max-width:80vw"><b>' + 条.code + ' · ' + 条.名称 + '</b><br><audio controls autoplay src="' + 源 + '" style="margin-top:10px;width:60vw;max-width:520px"></audio></div>';
    else 内 = '<img src="' + 源 + '" alt="" style="max-width:90vw;max-height:80vh;border-radius:12px;background:#fff">';
    盒.innerHTML = 内 + '<button style="position:absolute;top:18px;right:18px;font-size:22px;line-height:1;padding:6px 12px;border-radius:10px;border:0;cursor:pointer">✕</button>';
    盒.addEventListener('click', function (ev) { if (ev.target === 盒 || (ev.target && ev.target.tagName === 'BUTTON')) { try { document.body.removeChild(盒) } catch (e) {} } });
    document.body.appendChild(盒);
  } catch (e) { 媒体库提示('预览打不开：' + ((e && e.message) || e)); }
}
function 媒体库用链接() {
  var 收 = function (址) {
    址 = String(址 || '').trim();
    if (!址) return;
    if (!/^https?:\/\//i.test(址)) { 媒体库提示('只收 http / https 链接（javascript: / data: 一律不行）'); return; }
    媒体库登记项({ 类别: 当前素材类(), 类型: 'link', 文件: 址, 体积: 0, 关联: [] });
  };
  if (typeof 弹输入 === 'function') 弹输入({ 标题: '用链接登记媒体', 说明: '支持图片 / 音频 / 视频的 http(s) 直链；玩家那边要联网才能加载。', 值: '', 确定: '登记' }).then(收);
  else 媒体库提示('这个环境没有 弹输入()，没法输入链接');
}
/* 多个文件排队上传（拖放/多选）：一次只写一条 manifest，避免并发覆盖 */
var 媒体库队 = [];
function 媒体库排下一个() {
  if (媒体库.上传中) return;
  while (媒体库队.length && (媒体库队[0].工程 !== STORE.project || 媒体库队[0].仓 !== STORE.vault)) 媒体库队.shift();
  if (!媒体库队.length) return;
  媒体库上传(媒体库队.shift());
}
function 媒体库拖放(files) {
  if (!files || !files.length) return;
  var 记录 = {工程:STORE.project, 仓:STORE.vault, 适用:当前素材范围(), 类别:当前素材类()};
  for (var i = 0; i < files.length; i++) 媒体库队.push(Object.assign({file:files[i]}, 记录));
  if (files.length > 1) 媒体库提示('收到 ' + files.length + ' 个文件，排队上传中…');
  媒体库排下一个();
}
function 媒体库上传(任务) {
  var file = 任务.file;
  var 名 = String(file.name || '文件');
  媒体库.上传中 = 名;
  媒体库.上传进度 = 0;
  if (typeof render === 'function') render();
  var 收尾 = function () { 媒体库.上传中 = ''; 媒体库.上传进度 = 0; 媒体库排下一个(); };
  if (typeof STORE === 'undefined' || typeof STORE.uploadMedia !== 'function') { 媒体库提示('这个环境不能上传文件（STORE 没挂）'); 收尾(); return; }
  var 表 = null;
  try { 表 = setInterval(function () {
    if (!媒体库.上传中) { clearInterval(表); 表 = null; return; }
    var v = Number(媒体库.上传进度) || 0;
    if (v < 90) { 媒体库.上传进度 = Math.min(90, v + 5); var b = document.getElementById('ml-prog-bar'); if (b) b.style.width = 媒体库.上传进度 + '%'; }
  }, 240); } catch (e0) {}
  var 停 = function () { try { if (表) { clearInterval(表); 表 = null; } } catch (e1) {} 媒体库.上传进度 = 0; };
  try {
    STORE.uploadMedia(file, 由文件取名(名)).then(function (d) {
      if (任务.工程 !== STORE.project || 任务.仓 !== STORE.vault) { 停(); 收尾(); return; }
      var 路径 = d && d.path ? String(d.path) : '';
      if (!路径) { 停(); 媒体库提示('上传没返回文件路径'); 收尾(); return; }
      /* **显式给名称**：留空时 自动名称() 在「媒体库还是空清单」时会返回空串，
         新增媒体校验就报「用途名写法不对：「」」——真机上传 0% 后卡在这里（2026-10-18）。 */
      var 试名 = ''
      try { 试名 = String(由文件取名(名) || '').replace(/[\\/:*?"<>|#【】\s]/g, '_').slice(0, 30) } catch (e2) {}
      if (!试名 || 试名.length < 2) 试名 = '素材_' + Date.now().toString(36)
      var p = 媒体库登记项({ 名称: 试名, 类别: 任务.类别 === '立绘' ? 'CG' : 任务.类别, 适用:任务.适用, 文件: 路径, 体积: (d && d.bytes) || 0, 原始文件名: 名, 类型: 'file' });
      (p && p.then ? p : Promise.resolve()).then(function () { 停(); 收尾(); });
    }).catch(function (e) { 停(); 媒体库提示('上传失败：' + ((e && e.message) || e)); 收尾(); });
  } catch (e) { 停(); 媒体库提示('上传失败：' + ((e && e.message) || e)); 收尾(); }
}
/* ============================================================
   R05 · CG 全卡 / 逐张 作者设置（2026-11-28）
   ------------------------------------------------------------
   入口一：素材库 CG 分类上方 → 全卡 CG 进 / 退场默认；
   入口二：每条 CG 行内 → 覆盖本方向，或单独恢复继承。
   只写既有正式位置：
     · 全卡默认：card.json 根键 CG进退场（CARDINFO 整卡保存）；
     · 单张覆盖：media/manifest.json 条目.效果.进场 / 效果.退场；
     · 旧 效果.出场/时长/缓动/延迟 原样保留，不删不改。
   保存复用 STORE.saveCard / 媒体库写 的完整对象事务；
   不新建第二份清单、第二张媒体面板或第二条保存通道。
   来源：K3《CG作者设置.js》+《render 替换片段》，按键名映射到本工程正式契约。
   ============================================================ */
/* R05 · K3 官方 CG 效果预览面板：原样合入，不改 UI。 */
function 打开CG效果预览(初始代号, 候选, 读取) {
  const 列表 = Array.isArray(候选) ? 候选 : [];
  const 对话框 = document.createElement('dialog');
  对话框.className = 'cgx-preview';
  对话框.lang = 'zh-CN';
  对话框.setAttribute('aria-label', '作者 CG 效果预览');
  对话框.innerHTML = `
    <style>
      .cgx-preview{width:min(960px,calc(100vw - 24px));max-height:calc(100vh - 24px);padding:0;border:1px solid #444;border-radius:14px;background:#17191f;color:#f4f4f5;box-shadow:0 20px 70px #0009;overflow:auto}
      .cgx-preview::backdrop{background:#05070bcc;backdrop-filter:blur(3px)}
      .cgx-body{padding:16px}.cgx-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
      .cgx-head h2{margin:0;font-size:20px}.cgx-list{display:flex;gap:10px;overflow:auto;margin:16px 0;padding:3px}
      .cgx-card{flex:1 0 140px;min-height:66px;padding:10px 12px;text-align:left;border:1px solid #555;border-radius:10px;background:#252932;color:inherit;cursor:pointer}
      .cgx-card[aria-pressed="true"]{border-color:#8ab4ff;background:#263b60;box-shadow:0 0 0 2px #8ab4ff44}
      .cgx-card small,.cgx-card strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cgx-card small{opacity:.72;margin-bottom:5px}
      .cgx-stage{position:relative;height:min(56vh,520px);min-height:220px;overflow:hidden;border-radius:10px;background:#090a0d;perspective:1000px}
      .cgx-stage img{display:block;width:100%;height:100%;object-fit:contain}.cgx-curtain{position:absolute;inset:0;opacity:0;pointer-events:none}
      .cgx-status{min-height:1.6em;margin:12px 0;color:#c7cad1}.cgx-actions{display:flex;flex-wrap:wrap;gap:10px}
      .cgx-actions button{padding:8px 16px;cursor:pointer}.cgx-actions button:disabled{opacity:.45;cursor:not-allowed}
      @media(max-width:560px){.cgx-body{padding:12px}.cgx-stage{min-height:180px}.cgx-card{flex-basis:120px}}
    </style>
    <div class="cgx-body">
      <header class="cgx-head"><h2 data-title>CG 效果预览</h2><button type="button" class="rbtn" data-close aria-label="关闭预览">关闭</button></header>
      <div class="cgx-list" role="group" aria-label="CG 候选，整张卡片均可选择"></div>
      <div class="cgx-stage"><img data-image alt=""><div class="cgx-curtain" data-curtain></div></div>
      <div class="cgx-status" data-status role="status" aria-live="polite"></div>
      <div class="cgx-actions"><button type="button" class="rbtn" data-in>重播进场</button><button type="button" class="rbtn" data-out>重播退场</button></div>
    </div>`;
  const $ = s => 对话框.querySelector(s);
  const 图 = $('[data-image]'), 幕 = $('[data-curtain]'), 提示 = $('[data-status]');
  const 进 = $('[data-in]'), 退 = $('[data-out]'), 卡片 = [];
  const 动画 = new Set(), 计时 = new Set();
  let 数据 = null, 当前 = null, 序 = 0;
  const 数值 = (v, d) => Number.isFinite(parseFloat(v)) ? Math.max(0, parseFloat(v)) : d;
  const 停止 = () => {
    序++; 动画.forEach(a => a.cancel()); 动画.clear();
    计时.forEach(clearTimeout); 计时.clear();
    幕.style.opacity = '0'; 图.style.transform = 'none'; 图.style.transformOrigin = 'center';
  };
  const 完成 = (n, 进场, 文本) => {
    if (n !== 序) return;
    动画.forEach(a => a.cancel()); 动画.clear(); 计时.forEach(clearTimeout); 计时.clear();
    幕.style.opacity = '0'; 图.style.opacity = 进场 ? '1' : '0';
    图.style.transform = 'none'; 图.style.transformOrigin = 'center'; 提示.textContent = 文本;
  };
  const 加载失败 = e => {
    进.disabled = 退.disabled = true; 提示.style.color = '#ff9b9b';
    提示.textContent = '加载失败：' + (e && e.message ? e.message : e || '图片无法显示');
  };
  const 选择 = c => {
    停止(); 当前 = c; 数据 = null; 进.disabled = 退.disabled = true;
    卡片.forEach(x => x.b.setAttribute('aria-pressed', String(x.c === c)));
    $('[data-title]').textContent = c.名称 || String(c.code); 图.style.opacity = '0';
    提示.style.color = ''; 提示.textContent = '正在读取 CG……';
    const n = 序;
    try {
      const d = 读取(c.code);
      if (!d || !d.文件) throw new Error('未返回有效的图片地址');
      数据 = d; $('[data-title]').textContent = d.名称 || c.名称 || String(c.code);
      图.alt = d.名称 || c.名称 || String(c.code);
      图.onload = () => { if (n !== 序) return; 图.style.opacity = '1'; 进.disabled = 退.disabled = false; 提示.textContent = '已加载，可分别重播进场或退场。'; };
      图.onerror = () => { if (n === 序) 加载失败('图片无法显示'); };
      图.src = d.文件;
    } catch (e) { 加载失败(e); }
  };
  const 播放 = 进场 => {
    if (!数据 || !图.naturalWidth) return;
    停止(); const n = 序, 配置 = (数据.效果 || {})[进场 ? '进场' : '退场'];
    const 效果 = String(配置 && 配置.效果 || '无').replace(/\s/g, '');
    const 名称 = 进场 ? '进场' : '退场'; 提示.style.color = '';
    if (!配置 || 效果 === '无' || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return 完成(n, 进场, 名称 + '已直接完成（无效果或减少动态）。');
    const 时长 = 数值(配置.时长, 450), 延迟 = 数值(配置.延迟, 0);
    if (!时长) return 完成(n, 进场, 名称 + '已完成。');
    try {
      图.style.opacity = 进场 ? '0' : '1';
      if (效果 === '黑屏' || 效果 === '白闪') {
        幕.style.background = 效果 === '黑屏' ? '#000' : '#fff';
        const a = 幕.animate([{opacity:0},{opacity:1,offset:.5},{opacity:0}],
          {duration:时长,delay:延迟,easing:配置.缓动 || 'ease',fill:'both'});
        动画.add(a);
        const t = setTimeout(() => { 计时.delete(t); if (n === 序) 图.style.opacity = 进场 ? '1' : '0'; }, 延迟 + 时长 / 2);
        计时.add(t); a.onfinish = () => 完成(n, 进场, 名称 + '播放完成：' + 效果);
      } else {
        图.style.opacity = '1'; let 帧;
        if (['淡入','淡出','交叉淡化'].includes(效果))
          帧 = [{opacity:进场?0:1},{opacity:进场?1:0}];
        else if (效果 === '滑入')
          帧 = [{transform:`translateX(${进场?'7%':'0'})`},{transform:`translateX(${进场?'0':'-7%'})`}];
        else if (效果 === '翻页') {
          图.style.transformOrigin = 进场 ? 'left center' : 'right center';
          帧 = [{transform:`rotateY(${进场?-70:0}deg)`},{transform:`rotateY(${进场?0:70}deg)`}];
        } else if (效果 === '缩放')
          帧 = [{transform:`scale(${进场?.82:1})`},{transform:`scale(${进场?1:.82})`}];
        else if (效果 === '推近')
          帧 = [{transform:`scale(${进场?1.16:1})`},{transform:`scale(${进场?1:1.2})`}];
        else throw new Error('不支持的效果「' + 效果 + '」');
        const a = 图.animate(帧, {duration:时长,delay:延迟,easing:配置.缓动 || 'ease',fill:'both'});
        动画.add(a); a.onfinish = () => 完成(n, 进场, 名称 + '播放完成：' + 效果);
      }
      提示.textContent = '正在播放' + 名称 + '：' + 效果;
    } catch (e) {
      完成(n, 进场, ''); 提示.style.color = '#ff9b9b'; 提示.textContent = '播放失败：' + e.message;
    }
  };
  列表.forEach(c => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rbtn cgx-card';
    const code = document.createElement('small'), name = document.createElement('strong');
    code.textContent = c.code; name.textContent = c.名称 || c.code; b.append(code, name);
    b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => 选择(c));
    $('.cgx-list').append(b); 卡片.push({b,c});
  });
  进.addEventListener('click', () => 播放(true)); 退.addEventListener('click', () => 播放(false));
  $('[data-close]').addEventListener('click', () => 对话框.close());
  对话框.addEventListener('click', e => {
    if (e.target !== 对话框) return;
    const r = 对话框.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) 对话框.close();
  });
  对话框.addEventListener('close', () => { 停止(); 对话框.remove(); });
  document.body.append(对话框); 对话框.showModal();
  const 首张 = 列表.find(c => c.code === 初始代号) || 列表[0];
  if (首张) 选择(首张); else { 进.disabled = 退.disabled = true; 提示.textContent = '没有可预览的候选。'; }
  return 对话框;
}

var CG作者设置 = (function () {
  'use strict';

  var 继承值 = '__CG_INHERIT__';
  var 兜底效果表 = ['无', '淡入', '淡出', '滑入', '黑屏', '白闪', '翻页', '缩放', '推近', '交叉淡化'];
  var 自 = { 忙: false, 错误: '', 保存整卡: null, 保存素材清单: null };
  var 预览 = null;

  function 克隆(x) {
    if (!x || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map(克隆);
    var y = {};
    Object.keys(x).forEach(function (k) { y[k] = 克隆(x[k]); });
    return y;
  }
  function 方向名(field) { return field === 'enter' ? '进场' : '退场'; }
  function 错文本(e) { return String(e && (e.message || e) || e || '未知错误'); }
  function 媒体API() {
    return (typeof 媒体清单 !== 'undefined' && 媒体清单) ? 媒体清单 : null;
  }
  function 效果表() {
    var api = 媒体API();
    return (api && Array.isArray(api.CG方向效果表) && api.CG方向效果表.length) ? api.CG方向效果表 : 兜底效果表;
  }
  function 卡对象() {
    return (typeof CARDINFO !== 'undefined' && CARDINFO && typeof CARDINFO === 'object') ? CARDINFO : null;
  }
  function 冻结原因() {
    try {
      if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') {
        return 制作区.冻结原因() || '';
      }
    } catch (e) { return 错文本(e); }
    return '';
  }
  function 刷新() {
    /* 不改 STATE.mode、当前卡、搜索词或任何选择状态；走原 render 以保住滚动与焦点。 */
    if (typeof render === 'function') render();
  }
  function 提示(话) {
    try { if (typeof 说一句 === 'function') 说一句(话); } catch (e) {}
  }
  function 报错(e) {
    自.错误 = 错文本(e);
    提示(自.错误);
    刷新();
  }
  function 是对象(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function 是继承(v) { return 是对象(v) && (v.继承 === true || v.继承 === '继承' || v.继承 === '全卡'); }
  function 可用方向(v) { return 是对象(v) && !是继承(v); }
  function 方向效果名(v) {
    if (!可用方向(v)) return '';
    var 效 = v.效果;
    if (效 === undefined || 效 === null || String(效) === '') 效 = v.出场;
    return String(效 === undefined || 效 === null ? '' : 效);
  }
  function 读卡默认盒() {
    var c = 卡对象();
    if (!c) return {};
    if (是对象(c.CG进退场)) return c.CG进退场;
    var 旧 = c.制作区 && c.制作区.参数 && c.制作区.参数.CG进退场;
    if (是对象(旧)) return 旧;
    return {};
  }
  function 读默认() {
    var 盒 = 读卡默认盒();
    return {
      进场: 可用方向(盒.进场) ? 盒.进场 : null,
      退场: 可用方向(盒.退场) ? 盒.退场 : null
    };
  }
  function 解析继承方向(条, field) {
    var api = 媒体API();
    if (api && typeof api.解析CG效果 === 'function') {
      try {
        var 效 = api.解析CG效果(条 && 条.效果, 读默认());
        var v = 效 && 效[方向名(field)];
        if (可用方向(v)) return v;
      } catch (e) {}
    }
    var 默 = 读默认()[方向名(field)];
    return 可用方向(默) ? 默 : null;
  }
  function 读单项(条, field) {
    var 效 = 条 && 条.效果;
    var v = 效 && 效[方向名(field)];
    if (可用方向(v)) return { 自有: true, 值: v };
    return { 自有: false, 值: 解析继承方向(条, field) };
  }
  function 效果选项(当前) {
    var h = '', 表 = 效果表(), 已有 = {};
    表.forEach(function (值) {
      var v = String(值);
      已有[v] = true;
      h += '<option value="' + esc(v) + '"' + (String(当前) === v ? ' selected' : '') + '>' + esc(v) + '</option>';
    });
    if (当前 && !已有[String(当前)]) {
      h += '<option value="' + esc(String(当前)) + '" selected>' + esc(String(当前)) + '（既有设置）</option>';
    }
    return h;
  }
  function 全卡选项HTML(当前) {
    return '<option value=""' + (!当前 ? ' selected' : '') + '>不指定（保持旧卡行为）</option>' + 效果选项(当前);
  }
  function 单项选项HTML(state, field) {
    var h = '';
    if (!state.自有) {
      var 默 = 可用方向(state.值) ? state.值 : 读默认()[方向名(field)];
      var 描 = 默 ? (方向效果名(默) + (默.时长 !== undefined ? ' ' + 默.时长 + 'ms' : '')) : (field === 'enter' ? '旧字段' : '未设置');
      h += '<option value="' + 继承值 + '" selected>继承全卡（' + esc(描) + '）</option>';
    }
    return h + 效果选项(state.自有 ? 方向效果名(state.值) : '');
  }
  function 禁用属性() {
    var why = 冻结原因();
    return (自.忙 || why) ? ' disabled title="' + esc(自.忙 ? '正在保存 CG 设置…' : ('冻结：' + why)) + '"' : '';
  }
  var 参数表 = ['时长', '缓动', '延迟'];
  function 合法参数值(参数, 原值) {
    var v = String(原值 === null || 原值 === undefined ? '' : 原值).trim();
    if (参数 === '时长' || 参数 === '延迟') {
      if (!/^\d+$/.test(v)) throw new Error('CG ' + 参数 + '必须是 0 到 3000 的整数。');
      var n = Number(v);
      if (n < 0 || n > 3000) throw new Error('CG ' + 参数 + '必须在 0 到 3000 毫秒之间。');
      return n;
    }
    if (参数 === '缓动') {
      if (['ease', 'linear', 'ease-out'].indexOf(v) < 0) throw new Error('CG 缓动只支持 ease、linear、ease-out。');
      return v;
    }
    throw new Error('不支持的 CG 参数「' + 参数 + '」。');
  }
  function 参数显示值(field, 值) {
    return 可用方向(值) ? 规范方向对象(field, 值) : {};
  }
  function 参数禁用属性(值, 继承) {
    var why = 冻结原因();
    if (自.忙) return ' disabled title="正在保存 CG 设置，请稍候…"';
    if (why) return ' disabled title="冻结：' + esc(why) + '"';
    if (继承) return ' disabled title="继承全卡默认；先给这个方向选一个效果，再改时长/缓动/延迟"';
    var 效 = 方向效果名(值);
    if (!效) return ' disabled title="效果未指定；先给这个方向选一个效果"';
    if (效 === '无') return ' disabled title="效果为「无」，不需要时长/缓动/延迟"';
    return '';
  }
  /* K3 官方参数 UI：字段属性由调用方给，参数名写进控件的 data 属性。 */
  function CG方向参数HTML(字段属性, 生效值, 禁用属性) {
    const 值 = 生效值 || {};
    const 时长 = esc(String(值.时长 ?? 0));
    const 延迟 = esc(String(值.延迟 ?? 0));
    const 缓动 = ['ease', 'linear', 'ease-out'].includes(值.缓动) ? 值.缓动 : 'ease';
    const 属性 = 参数 => `${字段属性} data-cg-parameter="${参数}" ${禁用属性 || ''}`;
    const 选中 = 选项 => 缓动 === 选项 ? 'selected' : '';
    return `
      <label class="apf-h">
        <span>时长(ms)</span>
        <input class="apf-in" type="number" min="0" max="3000" step="1"
          value="${时长}" ${属性('时长')}>
      </label>
      <label class="apf-h">
        <span>缓动</span>
        <select class="apf-in" ${属性('缓动')}>
          <option value="ease" ${选中('ease')}>缓入缓出（ease）</option>
          <option value="linear" ${选中('linear')}>匀速（linear）</option>
          <option value="ease-out" ${选中('ease-out')}>缓出（ease-out）</option>
        </select>
      </label>
      <label class="apf-h">
        <span>延迟(ms)</span>
        <input class="apf-in" type="number" min="0" max="3000" step="1"
          value="${延迟}" ${属性('延迟')}>
      </label>
    `;
  }

  /* ---- R05 只读预览：候选 / 读取 / 开合都走 K3 官方面板，不写任何状态。 ---- */
  function 查CG条(code) {
    try {
      var api = (typeof 媒体库API === 'function') ? 媒体库API() : 媒体API();
      if (api && typeof api.查媒体 === 'function' && 媒体库 && 媒体库.清单) {
        return api.查媒体(媒体库.清单, code) || null;
      }
    } catch (e) {}
    return null;
  }
  function 有CG源(条) {
    return !!(条 && 条.类别 === 'CG' && 条.文件);
  }
  function 全卡候选() {
    var 出 = [];
    if (typeof 媒体库 === 'undefined' || !媒体库 || !媒体库.清单 || !Array.isArray(媒体库.清单.条目)) return 出;
    var api = 媒体API();
    for (var i = 0; i < 媒体库.清单.条目.length; i++) {
      var 条 = 媒体库.清单.条目[i];
      if (!条 || 条.类别 !== 'CG') continue;
      if (typeof 媒体条目适用当前卡 === 'function' && !媒体条目适用当前卡(条)) continue;
      var 已绑 = (api && typeof api.已绑 === 'function') ? api.已绑(条) : !!(条.关联 && 条.关联.length);
      if (!已绑) continue;
      出.push({ code: 条.code, 名称: 条.名称 || 条.code });
    }
    return 出;
  }
  function 预览读取(条) {
    if (!有CG源(条)) throw new Error('这张 CG 没有可预览的图片源。');
    var api = 媒体API();
    if (!api || typeof api.解析CG效果 !== 'function') throw new Error('媒体清单.解析CG效果 没加载，无法读取效果。');
    return {
      文件: (typeof mediaSrc === 'function') ? mediaSrc(条.文件) : 条.文件,
      名称: 条.名称 || 条.code,
      效果: api.解析CG效果(条.效果, 读默认())
    };
  }
  function 预览入口(值) {
    var 键 = String(值 || '');
    var 旧 = 预览;
    if (旧 && 旧.盒 && 旧.盒.open && document.body.contains(旧.盒)) {
      try { 旧.盒.close(); } catch (e) {}
      预览 = null;
      if (旧.键 === 键) return;
    }
    var 候选 = [], 初始 = '';
    if (键 === 'all') {
      候选 = 全卡候选();
      初始 = 候选.length ? 候选[0].code : '';
    } else {
      var 条 = 查CG条(键);
      if (有CG源(条) && (typeof 媒体条目适用当前卡 !== 'function' || 媒体条目适用当前卡(条))) {
        候选 = [{ code: 条.code, 名称: 条.名称 || 条.code }];
        初始 = 条.code;
      }
    }
    var 盒 = null;
    try { 盒 = 打开CG效果预览(初始, 候选, function (code) { return 预览读取(查CG条(code)); }); }
    catch (e) { 提示('预览打不开：' + 错文本(e)); return; }
    if (!盒) return;
    预览 = { 键: 键, 盒: 盒 };
    盒.addEventListener('close', function () { if (预览 && 预览.盒 === 盒) 预览 = null; });
  }

  /* 入口一：插在素材库 CG 分类区域的 details 之前。 */
  function 全卡HTML() {
    var d = 读默认();
    var dis = 禁用属性();
    var h = '<div data-cg-author-defaults="1" style="margin:10px 0 4px;padding:10px 12px;border:1px solid #8b78c9;border-radius:12px;background:#faf8ff">' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>全卡 CG 进 / 退场默认</b>' +
      (typeof 问 === 'function' ? 问('只作为每张 CG 的缺省值；单张可在素材行内分别覆盖或恢复继承，恢复继承只影响对应方向。时长/缓动/延迟随效果保存；效果为「无」或未指定时不可改。') : '') +
      '<label class="apf-h">进场 <select class="apf-in" data-cg-default="enter"' + dis + '>' + 全卡选项HTML(方向效果名(d.进场)) + '</select></label>' +
      '<label class="apf-h">退场 <select class="apf-in" data-cg-default="exit"' + dis + '>' + 全卡选项HTML(方向效果名(d.退场)) + '</select></label></div>' +
      '<div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-top:6px">' +
        '<span class="apf-h" style="font-weight:600;align-self:center">进场参数</span>' +
        CG方向参数HTML('data-cg-default-parameter="enter"', 参数显示值('enter', d.进场), 参数禁用属性(d.进场, false)) +
        '<span class="apf-h" style="font-weight:600;align-self:center;margin-left:8px">退场参数</span>' +
        CG方向参数HTML('data-cg-default-parameter="exit"', 参数显示值('exit', d.退场), 参数禁用属性(d.退场, false)) +
      '</div>';
    if (自.忙) h += '<div class="apf-h" style="margin-top:6px;color:#5b3fd0">正在保存 CG 设置，请稍候…</div>';
    if (自.错误) h += '<div role="alert" style="margin-top:6px;padding:6px 8px;border:1px solid #d98a80;border-radius:8px;background:#fff1f0;color:#8b2820">CG 设置未保存：' + esc(自.错误) + '</div>';
    h += '<div style="margin-top:8px"><button type="button" class="rbtn tiny ghost" data-cg-preview="all" title="只读预览：已绑定且适用当前卡的 CG；不保存、不改玩家数据">预览已绑定 CG 效果</button></div>';
    return h + '</div>';
  }

  /* 入口二：加在既有媒体库行内；非 CG 行返回空字符串。 */
  function 行内HTML(条) {
    if (!条 || 条.类别 !== 'CG') return '';
    var en = 读单项(条, 'enter'), ex = 读单项(条, 'exit');
    var dis = 禁用属性();
    var code = esc(条.code);
    function 一边(field, state) {
      return '<span data-cg-row-part="' + field + '" style="display:inline-flex;gap:3px;align-items:center;flex-wrap:wrap">' +
        '<span class="apf-h">' + 方向名(field) + '</span>' +
        '<select class="apf-in" data-cg-item="' + code + '" data-cg-field="' + field + '" aria-label="' + esc(条.名称) + 方向名(field) + '"' + dis + '>' +
        单项选项HTML(state, field) +
        '</select><button type="button" class="rbtn tiny ghost" data-cg-reset="' + code + '" data-cg-field="' + field + '" title="仅恢复' + 方向名(field) + '继承全卡默认"' + ((!state.自有 || 自.忙 || 冻结原因()) ? ' disabled' : '') + '>恢复继承</button>' +
        CG方向参数HTML('data-cg-item="' + code + '" data-cg-field="' + field + '"', 参数显示值(field, state.值), 参数禁用属性(state.值, !state.自有)) +
        '</span>';
    }
    var 预览钮 = (有CG源(条) && (typeof 媒体条目适用当前卡 !== 'function' || 媒体条目适用当前卡(条)))
      ? '<button type="button" class="rbtn tiny ghost" data-cg-preview="' + code + '" title="只读预览这张 CG 的进场 / 退场效果；不保存、不改玩家数据">预览效果</button>'
      : '';
    return '<span data-cg-row="' + code + '" style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap">' + 一边('enter', en) + 一边('exit', ex) + 预览钮 + '</span>';
  }

  /* ---- 保存适配：成功前不提交到 CARDINFO / 媒体库.清单；失败可重试。 ---- */
  function 写整卡(完整卡) {
    try {
      if (typeof 自.保存整卡 === 'function') return 自.保存整卡(完整卡);
      if (typeof STORE !== 'undefined' && STORE && typeof STORE.saveCard === 'function') {
        return STORE.saveCard(完整卡, { 原文修订: true });
      }
    } catch (e) { return Promise.reject(e); }
    return Promise.reject(new Error('找不到整卡保存接口 STORE.saveCard。'));
  }
  function 写清单(完整清单, 重放) {
    try {
      if (typeof 自.保存素材清单 === 'function') return 自.保存素材清单(完整清单);
      if (typeof 媒体库写 === 'function') return 媒体库写(完整清单, 重放);
    } catch (e) { return Promise.reject(e); }
    return Promise.reject(new Error('找不到素材清单写入接口 媒体库写。'));
  }
  function 规范方向对象(field, 原) {
    var api = 媒体API();
    if (api && typeof api.规范CG方向 === 'function') {
      var 规 = api.规范CG方向(原, 方向名(field));
      if (规) return 规;
    }
    var 基 = 可用方向(原) ? 克隆(原) : {};
    var 效 = 方向效果名(基);
    if (效果表().indexOf(效) < 0) 效 = field === 'enter' ? '淡入' : '淡出';
    基.效果 = 效;
    if (基.时长 === undefined) 基.时长 = field === 'enter' ? 550 : 420;
    if (基.缓动 === undefined) 基.缓动 = 'ease';
    if (基.延迟 === undefined) 基.延迟 = 0;
    delete 基.出场; delete 基.继承;
    return 基;
  }
  function 合成方向(field, 原, 值, 参数) {
    参数 = 参数 || '效果';
    if (参数 !== '效果' && 参数表.indexOf(参数) < 0) throw new Error('不支持的 CG 参数「' + 参数 + '」。');
    var 有原 = 可用方向(原);
    var 基 = 有原 ? 克隆(原) : {};
    if (!有原) {
      if (参数 !== '效果') throw new Error('这个方向还没有独立覆盖，已拒绝只改' + 参数 + '。');
      var 默 = 读默认()[方向名(field)];
      if (可用方向(默)) 基 = 克隆(默);
    }
    if (参数 === '效果') {
      基.效果 = 值;
    } else {
      var 效 = 方向效果名(基);
      if (!效 || 效 === '无') throw new Error('这个方向的效果为「无」或未指定，已拒绝只改' + 参数 + '。');
      基[参数] = 值;
    }
    return 规范方向对象(field, 基);
  }
  function 最新清单() {
    if (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单 && Array.isArray(媒体库.清单.条目)) {
      return Promise.resolve(媒体库.清单);
    }
    if (typeof 媒体库读 === 'function') {
      return Promise.resolve(媒体库读()).then(function (清) {
        if (!清 || !Array.isArray(清.条目)) throw new Error('素材库还没有完整清单；请先点「重新读」再保存。');
        return 清;
      });
    }
    return Promise.reject(new Error('素材库状态不存在。'));
  }
  function 改清单(最新, op) {
    var 完整 = 克隆(最新);
    if (!完整 || !Array.isArray(完整.条目)) throw new Error('素材清单不是完整清单，已停止保存，避免覆盖其它素材。');
    var index = -1;
    for (var i = 0; i < 完整.条目.length; i++) {
      if (完整.条目[i] && String(完整.条目[i].code) === String(op.code)) { index = i; break; }
    }
    if (index < 0) throw new Error('最新素材清单中找不到 ' + op.code + '，未写入。');
    var 条 = 完整.条目[index];
    if (!是对象(条.效果)) 条.效果 = {};
    var 键 = 方向名(op.field);
    if (op.reset) {
      delete 条.效果[键];
    } else {
      var 原 = 可用方向(条.效果[键]) ? 条.效果[键] : null;
      var 参数 = op.参数 || '效果';
      if (参数 !== '效果' && !原) {
        throw new Error('最新清单里 ' + op.code + ' 的' + 键 + '已经不再独立覆盖，已拒绝改' + 参数 + '，避免把继承值写成覆盖。');
      }
      条.效果[键] = 合成方向(op.field, 原, op.value, 参数);
    }
    return 完整;
  }
  function 标记待保存(op) {
    if (typeof 媒体库 === 'undefined' || !媒体库 || !媒体库.待保存) return;
    媒体库.待保存.CG作者设置 = { code: op.code, field: op.field, value: op.value, reset: !!op.reset, 参数: op.参数 || '效果' };
  }
  function 存默认(field, value, 参数) {
    if (自.忙) return;
    if (field !== 'enter' && field !== 'exit') return 报错(new Error('CG 方向不合法。'));
    参数 = 参数 || '效果';
    if (参数 !== '效果' && 参数表.indexOf(参数) < 0) return 报错(new Error('不支持的 CG 参数「' + 参数 + '」。'));
    var why = 冻结原因();
    if (why) return 报错(new Error(why));
    var 卡 = 卡对象();
    if (!卡) return 报错(new Error('当前没有可保存的卡。'));
    var store = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
    if (!store) return 报错(new Error('工作台状态 STORE 不存在。'));
    var 草稿 = 克隆(卡);
    var 盒 = 是对象(草稿.CG进退场) ? 克隆(草稿.CG进退场) : {};
    /* 旧草稿若把默认放在制作区.参数，编辑时提升到卡根，避免两处各留一份。 */
    var 旧 = 草稿.制作区 && 草稿.制作区.参数 && 草稿.制作区.参数.CG进退场;
    if (是对象(旧)) {
      ['进场', '退场'].forEach(function (k) {
        if (!可用方向(盒[k]) && 可用方向(旧[k])) 盒[k] = 克隆(旧[k]);
      });
    }
    var 原 = 盒[方向名(field)];
    if (参数 === '效果') {
      if (String(value) === '') delete 盒[方向名(field)];
      else 盒[方向名(field)] = 合成方向(field, 原, String(value), '效果');
    } else {
      var 规;
      try { 规 = 合法参数值(参数, value); } catch (e) { return 报错(e); }
      if (!可用方向(原)) return 报错(new Error('全卡' + 方向名(field) + '还没有效果，不能只改' + 参数 + '。'));
      var 效 = 方向效果名(原);
      if (!效 || 效 === '无') return 报错(new Error('全卡' + 方向名(field) + '的效果为「无」或未指定，不能只改' + 参数 + '。'));
      try { 盒[方向名(field)] = 合成方向(field, 原, 规, 参数); } catch (e) { return 报错(e); }
    }
    if (可用方向(盒.进场) || 可用方向(盒.退场)) 草稿.CG进退场 = 盒;
    else delete 草稿.CG进退场;
    if (是对象(旧) && 草稿.制作区 && 草稿.制作区.参数) delete 草稿.制作区.参数.CG进退场;
    var 工程 = store.project, 仓 = store.vault;
    var 代 = (typeof 卡载入代 !== 'undefined') ? 卡载入代 : 0;
    自.忙 = true; 自.错误 = ''; 刷新();
    Promise.resolve().then(function () { return 写整卡(草稿); }).then(function () {
      var 当前代 = (typeof 卡载入代 !== 'undefined') ? 卡载入代 : 0;
      var 仍当前 = 卡对象() === 卡 && (!store.live || (store.project === 工程 && store.vault === 仓 && 当前代 === 代));
      if (仍当前) {
        if (可用方向(盒.进场) || 可用方向(盒.退场)) 卡.CG进退场 = 盒;
        else delete 卡.CG进退场;
        if (是对象(旧) && 卡.制作区 && 卡.制作区.参数) delete 卡.制作区.参数.CG进退场;
      }
      自.忙 = false; 自.错误 = ''; 刷新();
    }).catch(function (e) {
      自.忙 = false; 自.错误 = '全卡' + 方向名(field) + '默认保存失败：' + 错文本(e); 提示(自.错误); 刷新();
    });
  }
  function 存单项(code, field, value, reset, 参数) {
    if (自.忙) return;
    if (field !== 'enter' && field !== 'exit') return 报错(new Error('CG 方向不合法。'));
    参数 = 参数 || '效果';
    if (reset) 参数 = '效果';
    if (参数 !== '效果' && 参数表.indexOf(参数) < 0) return 报错(new Error('不支持的 CG 参数「' + 参数 + '」。'));
    var why = 冻结原因();
    if (why) return 报错(new Error(why));
    if (typeof 媒体库 === 'undefined' || !媒体库) return 报错(new Error('素材库状态不存在。'));
    if (媒体库.待保存) return 报错(new Error('素材库已有未保存改动；请先使用原来的「重新读取后重试」或「放弃这些改动」。'));
    if (!String(code || '').trim()) return 报错(new Error('素材代号为空，未写入。'));
    if (!reset && 参数 !== '效果') {
      try { value = 合法参数值(参数, value); } catch (e) { return 报错(e); }
    }
    var op = { code: code, field: field, value: value, reset: !!reset, 参数: 参数 };
    var 重放 = function (再最新) { return 改清单(再最新, op); };
    自.忙 = true; 自.错误 = ''; 刷新();
    最新清单().then(function (最新) {
      return 写清单(改清单(最新, op), 重放);
    }).then(function () {
      自.忙 = false; 自.错误 = ''; 刷新();
    }).catch(function (e) {
      自.忙 = false;
      /* 只认自己留下的待保存；别的素材操作留下的提示条不改写。 */
      var 标 = 'CG ' + op.code + ' 的' + 方向名(op.field) + (参数 === '效果' ? '设置' : 参数);
      if (typeof 媒体库 !== 'undefined' && 媒体库.待保存 && 媒体库.待保存.重放 === 重放) {
        标记待保存(op);
        媒体库.待保存.说明 = 标 + '未写入：' + 错文本(e);
        自.错误 = '';
      } else {
        自.错误 = 标 + '保存失败：' + 错文本(e);
        提示(自.错误);
      }
      刷新();
    });
  }

  function 最近(target, attr) {
    var n = target;
    while (n && n !== document) {
      if (n.getAttribute && n.hasAttribute && n.hasAttribute(attr)) return n;
      n = n.parentNode;
    }
    return null;
  }
  function 吃掉(ev) {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  }
  function 点击(ev) {
    var n = ev && 最近(ev.target, 'data-cg-preview');
    if (n) {
      吃掉(ev);
      if (!n.disabled) 预览入口(n.getAttribute('data-cg-preview'));
      return true;
    }
    n = ev && 最近(ev.target, 'data-cg-reset');
    if (n) {
      吃掉(ev);
      if (!n.disabled) 存单项(n.getAttribute('data-cg-reset'), n.getAttribute('data-cg-field'), null, true);
      return true;
    }
    return false;
  }
  function 变更(ev) {
    var p = ev && 最近(ev.target, 'data-cg-parameter');
    if (p) {
      吃掉(ev);
      var 参数 = p.getAttribute('data-cg-parameter');
      var 值;
      try { 值 = 合法参数值(参数, p.value); } catch (e) { 报错(e); return true; }
      var 默 = p.getAttribute('data-cg-default-parameter');
      if (默 === 'enter' || 默 === 'exit') {
        存默认(默, 值, 参数);
        return true;
      }
      var 码 = p.getAttribute('data-cg-item');
      var 向 = p.getAttribute('data-cg-field');
      if (!String(码 || '').trim() || (向 !== 'enter' && 向 !== 'exit')) {
        报错(new Error('CG 参数控件缺少素材代号或方向，未保存。'));
        return true;
      }
      存单项(码, 向, 值, false, 参数);
      return true;
    }
    var n = ev && 最近(ev.target, 'data-cg-default');
    if (n) {
      吃掉(ev);
      存默认(n.getAttribute('data-cg-default'), String(n.value));
      return true;
    }
    n = ev && 最近(ev.target, 'data-cg-item');
    if (n) {
      吃掉(ev);
      var value = String(n.value);
      var code = n.getAttribute('data-cg-item');
      var field = n.getAttribute('data-cg-field');
      if (value === 继承值) 存单项(code, field, null, true);
      else 存单项(code, field, value, false);
      return true;
    }
    return false;
  }
  function 绑定(root) {
    root = root || (typeof document !== 'undefined' ? document : null);
    if (!root || root.__CG作者设置绑定) return;
    root.__CG作者设置绑定 = true;
    /* capture：只拦截本组件自己的控件，其它媒体库事件继续走原处理器。 */
    root.addEventListener('click', function (ev) { 点击(ev); }, true);
    root.addEventListener('change', function (ev) { 变更(ev); }, true);
  }

  自.全卡HTML = 全卡HTML;
  自.行内HTML = 行内HTML;
  自.存默认 = 存默认;
  自.存单项 = 存单项;
  自.点击 = 点击;
  自.变更 = 变更;
  自.绑定 = 绑定;
  return 自;
})();
function 媒体库行HTML(条, api) {
  var 适 = 条.适用 || 'both';
  var 选项 = api.适用表.map(function (值) {
    return '<option value="' + esc(值) + '"' + (适 === 值 ? ' selected' : '') + '>' + esc(api.适用名[值]) + '</option>';
  }).join('');
  var 关联 = (条.关联 && 条.关联.length) ? ('绑定：' + 条.关联.join('、')) : '待绑定触发点';
  var 关联提示 = '绑定会记 manifest 的「关联词条」，并给这张卡生成 / 更新一条「素材词条」（concept/code，正文四行：代号 / 文件 / 用法 / 触发）—— ' +
    '不会改你绑的那条词条；绑定之后改媒体库不影响这张卡。解绑只删关联，素材词条留着（要删请到设定库手动删）';
  /* 未绑定的行给一个「绑定到词条…」下拉（行内绑定）：和插入素材「确定并登记」同一条路（task-18）。 */
  var 绑选 = '';
  if (!(条.关联 && 条.关联.length) && 媒体条目适用当前卡(条)) {
    /* 模板没确定 → 行内绑定下拉禁用（和插入素材那张卡同一条冻结口径） */
    var 冻因2 = '';
    try { if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') 冻因2 = 制作区.冻结原因(); } catch (e) {}
    绑选 = '<select class="apf-in" data-ml-bind="' + esc(条.code) + '"' + (冻因2 ? ' disabled' : '') +
      ' title="' + esc(冻因2 ? ('素材绑定冻结：' + 冻因2) : '直接绑定到一条词条：记 manifest 关联，并生成 / 更新卡内素材词条') + '" style="width:12em">' +
      '<option value="">绑定到词条…</option>' + 词条选项HTML(条.类别, '') + '</select>';
  }
  return '<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px dashed var(--line-2);flex-wrap:wrap">' +
    '<b title="媒体代号：AI 只输出这个" style="min-width:4.5em;color:var(--accent,#b06a3b)">' + esc(条.code) + '</b>' +
    '<button class="rbtn tiny ghost" data-ml-copy="' + esc(条.code) + '" title="复制代号">复制</button>' +
    '<b style="min-width:8em">' + esc(条.名称) + '</b>' +
    '<span class="apf-h" title="' + esc(关联提示) + '">' + esc(条.类型 === 'link' ? '链接' : '文件') + ' · ' + esc(媒体库体积(条.体积)) + ' · ' + esc(关联) + '</span>' +
    '<span style="flex:1"></span>' +
    绑选 +
    '<select class="apf-in" data-ml-fit="' + esc(条.code) + '" aria-label="' + esc(条.名称) + '的适用范围">' + 选项 + '</select>' +
    CG作者设置.行内HTML(条) +
    '<button class="rbtn tiny ghost" data-ml-play="' + esc(条.code) + '" title="试听 / 试看">试听/试看</button>' +
    素材库图片显示HTML(条) +
    '</div>';
}
function 媒体库HTML() {
  CG作者设置.绑定();
  var api = 媒体库API();
  var 范围 = 当前素材范围();
  var h = '<div class="apx" data-media-lib="1">';
  h += '<div class="apx-flow"><b>媒体库</b>' + (typeof 问 === 'function' ? 问('媒体不进设定库：这里登记的每个素材有一个代号（# + 类型字母 + 数字，如 #P21；P=CG），分配后冻结，改名/换文件/换链接都不动它。编译时只给卡里实际引用到的代号生成正则：AI 正文写 #P21 → 玩家看到真图/播放器。文件放工程 media/ 或 vault/media/ 下，也可用 http(s) 链接；单文件 ≤20MB、整卡 ≤200MB。') : '') + '</div>';
  var 统计 = null;
  try { if (媒体库.清单 && api) 统计 = api.清单统计(媒体库.清单); } catch (e) {}
  var 钮 = 'height:34px;padding:0 16px;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-sizing:border-box';
  h += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px">' +
    '<input class="apf-in" id="ml-search" placeholder="搜索 名称 / 代号 / 文件" value="' + esc(媒体库.搜索) + '" style="width:14em;height:34px;box-sizing:border-box">' +
    '<select id="ml-scope" class="apf-in" aria-label="素材库显示范围"><option value="current"' + (媒体库.查看全部 ? '' : ' selected') + '>当前组合 · ' + esc(api?.适用名[范围] || 范围) + '</option><option value="all"' + (媒体库.查看全部 ? ' selected' : '') + '>全部素材</option></select>' +
    '<input type="file" id="ml-file" multiple accept="image/*,audio/*,video/*" style="display:none">' +
    '<button class="run-btn" data-ml-upload="1" title="只入库、不绑定任何人：传完得到 #代号，之后在场景 / 面板 / 立绘里引用" style="' + 钮 + '">批量导入文件</button>' +
    '<button class="rbtn ghost" data-ml-refresh="1" title="从磁盘重新读一次 manifest —— 别的窗口改过、或读失败时用" style="' + 钮 + '">⟳ 重新读</button>' +
    (统计 ? '<span class="apf-h">共 ' + 统计.条数 + ' 个 · 待绑定 ' + 统计.待绑定 + ' 个 · ' + 统计.总MB + ' MB</span>' : '') +
    '</div>';
  h += '<div class="apf-h" style="margin-top:4px">单个素材与链接在上方表单添加；多个文件可批量导入或拖入。</div>';
  h += '<div id="ml-drop" class="ml-drop" title="把文件从电脑拖到这里，松手即上传（图片 / 音频 / 视频）">把图片 / 音频 / 视频拖到这里上传（多个文件会排队）</div>';
  if (媒体库.上传中) {
    h += '<div class="ml-prog" title="上传中"><i id="ml-prog-bar" style="width:' + (Number(媒体库.上传进度) || 0) + '%"></i></div>';
    h += '<div class="apf-h" style="margin-top:6px">正在上传：' + esc(媒体库.上传中) + '（' + (Number(媒体库.上传进度) || 0) + '% 左右 · 大文件会慢一点）</div>';
  }
  if (媒体库.读错) h += '<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:#fff6e8;border:1px solid #e0a03d;color:#5a4632">媒体库：' + esc(媒体库.读错) + '</div>';
  if (媒体库.待保存) {
    var 待条数 = (媒体库.待保存.清单 && Array.isArray(媒体库.待保存.清单.条目)) ? 媒体库.待保存.清单.条目.length : 0;
    h += '<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:#fff1f0;border:1px solid #d98a80;color:#5a3a35;display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
      '<span style="flex:1;min-width:12em">素材库有改动没写入（共 ' + 待条数 + ' 条）。' + esc(媒体库.待保存.说明 || '') + '</span>' +
      '<button class="rbtn tiny" data-ml-retry="1" title="重新读取最新素材库，再把这次改动重放上去；不会用旧整表覆盖模板导入的新素材">重新读取后重试</button>' +
      '<button class="rbtn tiny ghost" data-ml-retry-cancel="1">放弃这些改动</button></div>';
  }
  if (!媒体库.清单) {
    if (媒体库.读中) h += '<div class="apf-h" style="margin-top:8px">正在读媒体库…</div>';
    else if (!媒体库.读错) h += '<div class="apf-h" style="margin-top:8px">还没读媒体库（点「重新读」或上传一条就会读）。</div>';
    h += '</div>';
    if (STORE.live && STORE.project && !媒体库.读中 && !媒体库.已试 && !媒体库.读错 && api) { try { 媒体库读(); } catch (e) {} }
    return h;
  }
  var 空 = 媒体库.清单.条目.length === 0;
  if (空) {
    h += '<div class="rempty" style="margin-top:10px">媒体库里还没有素材（0 个）。<br>在上方表单添加素材，或批量导入文件。' +
      (媒体库.迁移 && 媒体库.迁移.报告 && 媒体库.迁移.报告.迁移 > 0 ? '<br><br>发现旧「素材登记」里有 ' + 媒体库.迁移.报告.迁移 + ' 条可迁移：<button class="rbtn" data-ml-migrate="1" style="margin-left:6px">一键迁移</button>' : '') +
      '</div>';
  } else {
    /* 用户 2026-10-18：媒体库上传的（未绑定）全部混放在一处，可跨卡使用；
       绑定后（有关联词条/触发点）才归到 CG / 背景 / BGM 等类别分组里。 */
    var 全部 = (媒体库.清单.条目 || []).filter(function (x) { return 媒体库.查看全部 || 媒体条目适用当前卡(x); });
    var 搜 = String(媒体库.搜索 || '').trim();
    var 匹配 = function (x) {
      if (!搜) return true;
      return [x.code, x.名称, x.文件, x.类别].join(' ').indexOf(搜) >= 0;
    };
    var 已绑 = 全部.filter(function (x) { return x && x.关联 && x.关联.length; });
    var 未绑 = 全部.filter(function (x) { return x && !(x.关联 && x.关联.length) && 匹配(x); });
    h += '<details data-ml-unbound="1" open style="margin-top:10px;border:2px solid #5b3fd0;border-radius:12px;padding:6px 12px;background:#faf7ff">' +
      '<summary style="cursor:pointer;padding:4px 0"><b style="color:#5b3fd0">未绑定素材</b> · ' + 未绑.length + ' 个' +
      '</summary>' +
      (未绑.length ? 未绑.map(function (x) { return 媒体库行HTML(x, api) }).join('') : '<div class="apf-h" style="margin:6px 0">此范围没有未绑定素材。</div>') +
      '</details>';
    for (var i = 0; i < api.类别表.length; i++) {
      var c = api.类别表[i];
      /* task-21：不再整类隐藏（普通卡也可能要用立绘当状态栏头像）；
         改成逐条按「适用」过滤，galgame 专属条目在普通卡下不列。 */
      var 项 = 已绑.filter(function (x) { return x.类别 === c.键 && 匹配(x); });
      if (!项.length) continue;
      h += (c.键 === 'CG' ? CG作者设置.全卡HTML() : '') +
        '<details data-ml-cat="' + esc(c.键) + '"' + (搜 ? ' open' : '') + ' style="margin-top:10px;border:1px solid var(--line);border-radius:12px;padding:6px 12px">' +
        '<summary style="cursor:pointer;padding:4px 0"><b>' + esc(c.键) + '</b> · ' + 项.length + ' 个 <span style="color:#8a7a66;font-size:12px">（已绑定）</span></summary>';
      for (var j = 0; j < 项.length; j++) h += 媒体库行HTML(项[j], api);
      h += '</details>';
    }
  }
  h += '</div>';
  return h;
}
function 美化插入素材() {
  if (美化插入登记中) return 美化插入登记中;
  var 登记工程 = STORE.project, 登记仓 = STORE.vault, 说明快照 = 美化插入AI说明;
  var 同工程 = function () { return STORE.project === 登记工程 && STORE.vault === 登记仓; };
  var api = 媒体库API();
  if (!api) { 美化插入话 = '媒体清单.js 没加载（index.html 少一行？）'; if (typeof render === 'function') render(); return; }
  /* 先做格式检测：不过就不弹审核、不写 manifest（用户要求：得先提示格式不对） */
  var 校 = 插入素材校验();
  显示插入校验(校);
  if (!校.ok) return;
  var 草 = 校.草稿;
  var 项 = 草.项;
  var 登0 = 媒体库登记项(项, true, 草.自绑用途, 可绑定立绘套装());
  美化插入登记中 = Promise.resolve(登0).then(function (好) {
    if (!同工程()) return false;
    if (!好 || !说明快照) return !!好;
    try {
      var 题0 = (typeof 素材词条 !== 'undefined' && 素材词条 && 素材词条.用途名) ? 素材词条.用途名(项) : '';
      if (!题0) return;
      var 条0 = (CARD.entries || []).filter(function (e) { return e && e.title === 题0 })[0];
      if (!条0) return;
      var 正0 = String(条0.body || '');
      if (正0.indexOf('【说明】') < 0) {
        if (typeof mutateEntry === 'function') mutateEntry(条0.short, { body: 正0 + String.fromCharCode(10) + '【说明】' + 说明快照 });
        条0.body = 正0 + String.fromCharCode(10) + '【说明】' + 说明快照;
        美化插入话 = '已登记，并把 AI 素材说明写进「' + 题0 + '」的正文';
      }
    } catch (e) {}
    if (美化插入AI说明 === 说明快照) 美化插入AI说明 = '';
    return true;
  }).catch(function (e) { if (同工程()) 美化插入话 = '登记未完成：' + String(e.message || e); return false;
  }).finally(function () {
    美化插入登记中 = null;
    if (同工程() && STATE.mode === 'apps') renderApps();
    /* 第五步「模板制作」里登记完，素材候选也要立刻出现新代号；
       否则作者得手动切页才看得到刚上传的立绘（2026-11-20 定点复验）。 */
    else if (同工程() && typeof 模板制作 !== 'undefined' && 模板制作 && typeof 模板制作.renderTplMake === 'function' && document.getElementById('tplmake')) {
      try { 模板制作.renderTplMake() } catch (e2) {}
    }
  });
  if (STATE.mode === 'apps') renderApps();
  return 美化插入登记中;
}
/* ---- 事件（追加在文件末尾，避免插进别人的监听器里 —— E-081） ---- */
try {
  /* 拖放上传：只认媒体库那块 #ml-drop，避免把文件拖到别的页面时浏览器直接打开它 */
  document.addEventListener('dragover', function (ev) {
    var z = ev.target && ev.target.closest ? ev.target.closest('#ml-drop') : null;
    if (!z) return;
    if (ev.preventDefault) ev.preventDefault();
    z.classList.add('over');
  });
  document.addEventListener('dragleave', function (ev) {
    var z = ev.target && ev.target.closest ? ev.target.closest('#ml-drop') : null;
    if (z) z.classList.remove('over');
  });
  document.addEventListener('drop', function (ev) {
    var z = ev.target && ev.target.closest ? ev.target.closest('#ml-drop') : null;
    if (!z) return;
    if (ev.preventDefault) ev.preventDefault();
    z.classList.remove('over');
    var fs2 = ev.dataTransfer && ev.dataTransfer.files;
    if (fs2 && fs2.length) 媒体库拖放(fs2);
  });
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el;
    el = t.closest('#gal-ins-batch-upload,#gal-ins-batch-library');
    if (el) { 打开立绘批量入口(el.id === 'gal-ins-batch-library'); return; }
    el = t.closest('[data-ml-upload]');
    if (el) { var 框 = document.getElementById('ml-file'); if (框 && 框.click) 框.click(); return; }
    el = t.closest('[data-ml-retry]');
    if (el) { 媒体库重试待保存(); return; }
    el = t.closest('[data-ml-retry-cancel]');
    if (el) { 媒体库.待保存 = null; 媒体库提示('已放弃待保存的素材库改动'); return; }
    el = t.closest('[data-ml-refresh]');
    if (el) { 媒体库重新读(); return; }
    el = t.closest('[data-ml-link]');
    if (el) { 媒体库用链接(); return; }
    el = t.closest('[data-ml-copy]');
    if (el) { 媒体库复制(el.getAttribute('data-ml-copy')); return; }
    el = t.closest('[data-ml-play]');
    if (el) { 媒体库预览(el.getAttribute('data-ml-play')); return; }
    el = t.closest('[data-ml-migrate]');
    if (el) { 媒体库迁移(); return; }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'ml-scope') {
      媒体库.查看全部 = t.value === 'all';
      if (typeof render === 'function') render();
      document.getElementById('ml-scope')?.focus({preventScroll:true});
      return;
    }
    if (t.id === 'gal-ins-source') {
      if (['upload', 'library', 'link'].indexOf(t.value) < 0) return;
      var 当前名框 = document.getElementById('gal-ins-名'), 当前文件框 = document.getElementById('gal-ins-文件');
      if (当前名框) 美化插入名 = 当前名框.value;
      if (当前文件框) 美化插入文件 = 当前文件框.value;
      美化插入来源 = t.value;
      if (typeof render === 'function') render();
      return;
    }
    /* 插入素材：类别一换，后面的控件整排跟着换（绑定值清空，避免留下不相关的词条） */
    if (t.id === 'gal-ins-类') {
      var 新类 = String(t.value || 'CG');
      /* 用户 2026-10-18：选「立绘」会被悄悄换成 CG —— 这是当初按适用性硬回退的 bug。
         现在保持作者选择；不适用的类别只在提示里说，不偷偷改。 */
      if (typeof 媒体适用当前卡 === 'function' && !媒体适用当前卡(新类)) {
        try { 美化插入话 = '提示：当前是普通卡，「' + 新类 + '」通常用于 galgame；仍可按你的选择登记。' } catch (e0) {}
      }
      美化插入类 = 新类;
      美化插入绑定 = '';
      美化插入表情 = '';
      美化插入套装 = '';
      美化插入话 = '';
      if (typeof render === 'function') render();
      /* 重画完立刻按新类别检查一遍（文件名多半还在，格式可能就不对了） */
      try { 显示插入校验(插入素材校验()) } catch (e) {}
      return;
    }
    /* 立绘换人物 → 下面的「已登记」列表跟着切（用户要求：换人物自动切列表） */
    if (t.id === 'gal-ins-绑定') {
      美化插入绑定 = String(t.value || '');
      美化插入文件 = String((document.getElementById('gal-ins-文件') || {}).value || 美化插入文件);
      美化插入名 = String((document.getElementById('gal-ins-名') || {}).value || 美化插入名);
      if (typeof render === 'function') render();
      try { 显示插入校验(插入素材校验()) } catch (e) {}
      return;
    }
    if (t.id === 'gal-ins-套装') {
      美化插入套装 = String(t.value || '').trim();
      t.value = 美化插入套装;
      var 内容 = 立绘套装字段(媒体库.清单, 美化插入绑定, 美化插入套装);
      var 覆盖 = document.getElementById('gal-ins-立绘覆盖');
      if (覆盖) 覆盖.textContent = 内容.立绘覆盖;
      var 表情框 = document.getElementById('gal-ins-表情');
      if (表情框) 表情框.innerHTML = 表情选项(美化插入表情, 内容.旧表情);
      try { 显示插入校验(插入素材校验()) } catch (e) {}
      return;
    }
    if (t.id === 'gal-ins-表情') {
      美化插入表情 = String(t.value || '');
      try { 显示插入校验(插入素材校验()) } catch (e) {}
      return;
    }
    if (t.id === 'gal-ins-文件' || t.id === 'gal-ins-名') {
      if (t.id === 'gal-ins-文件') 美化插入文件 = String(t.value || '');
      else 美化插入名 = String(t.value || '');
      try { 显示插入校验(插入素材校验()) } catch (e) {}
      return;
    }
    if (t.id === 'ml-file' && t.files && t.files.length) { 媒体库拖放(t.files); t.value = ''; return; }
    /* 媒体库行内绑定：选一条词条就绑上（并生成 / 更新素材词条）。选完清空下拉，
       下一次还能选别的 —— 不清的话作者看不到「刚选的那条已经生效」。 */
    var 绑 = t.getAttribute ? t.getAttribute('data-ml-bind') : null;
    if (绑) {
      var 标语 = String(t.value || '');
      t.value = '';
      if (标语) 媒体库行内绑定(绑, 标语);
      return;
    }
    var 适 = t.getAttribute ? t.getAttribute('data-ml-fit') : null;
    if (适) { 媒体库改适用(适, String(t.value || 'both')); return; }
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'gal-ins-文件') {
      var 新路 = String(t.value || '');
      if (新路 !== 美化插入文件) 美化插入体积 = 0;   /* 手改路径 = 不知道真实体积；别把上一条的字节数记到这条上 */
      美化插入文件 = 新路;
      return;
    }
    if (t.id === 'gal-ins-名') { 美化插入名 = String(t.value || ''); return; }
    if (t.id !== 'ml-search') return;
    媒体库.搜索 = String(t.value || '');
    if (typeof render === 'function') {
      render();
      try { var 框2 = document.getElementById('ml-search'); if (框2 && 框2.focus) 框2.focus(); } catch (e) {}
    }
  });
} catch (e) {}

/* ============================================================
   **上传回来之后的状态更新**（文件 / 体积 / 名字 / 提示）
   ------------------------------------------------------------
   从 DOM 事件里拆出来：真浏览器里那个 file input 要「先不存在」才建得出来
   （getElementById 返回 null 才会走到建元素那一支），单元测试的 DOM 桩
   一 getElementById 就把壳建好了 —— 事件挂不上去。所以这条路要能被直接调。

   起名规则（实测 G5）：就地上传以前只在「名字为空」时才拿文件名当建议名，
   而登记完不清空 → 连着传四个文件，四条全叫第一个文件的名
   （背景_雨夜街道 / _2 / _3 / _4）。现在：
     · 换了文件 = 新的一条 → 名字跟着新文件重起（非立绘按文件名）；
     · 立绘不吃文件名（登记时按「角色（罗马序号）」排），但要把上一条
       留下的（自动）名字清掉，免得拿别人的名字去登记；
     · 同一份文件重传（作者手填了名字时常见）→ 保留他填的。
   ============================================================ */
function 插入素材收到上传(文件名, 路径, 字节) {
  var p = String(路径 || '');
  if (!p) { 美化插入话 = '上传没返回路径'; if (STATE.mode === 'apps' && typeof render === 'function') render(); return false }
  var 换文件 = (String(美化插入文件 || '') !== p);
  美化插入文件 = p;
  /* O6：真实字节数记下来，登记时写进 manifest（以前一律 0 → 媒体库显示「体积未知」） */
  美化插入体积 = Number(字节) || 0;
  if (当前素材类() === '立绘') {
    if (!美化插入名 || 美化插入名 === 美化插入自动名) { 美化插入名 = ''; 美化插入自动名 = '' }
  } else if (换文件 || !美化插入名 || 美化插入名 === 美化插入自动名) {
    var 自动 = String(文件名 || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 30);
    美化插入名 = 自动;
    美化插入自动名 = 自动;
  }
  美化插入话 = '已上传：' + p + (美化插入体积 ? ('（' + 媒体库体积(美化插入体积) + '）') : '') + '（尚未登记，请点击保存）';
  /* 第五步「模板制作」也内嵌了这张插入素材表单，但 STATE.mode 不是 apps；
     原来只在 apps 重画，作者在模板页上传完看到文件框还是空的，点保存就被
     「先填文件路径」挡住。这里直接回填可见控件，不依赖整页重画。 */
  try {
    var 文框 = document.getElementById('gal-ins-文件');
    if (文框 && String(文框.value || '') !== p) 文框.value = p;
    var 名框 = document.getElementById('gal-ins-名');
    if (名框 && !String(名框.value || '').trim() && 美化插入名 && 当前素材类() !== '立绘') 名框.value = 美化插入名;
    var 提 = document.getElementById('gal-ins-msg');
    if (提) 提.textContent = 美化插入话;
  } catch (e) {}
  if (STATE.mode === 'apps' && typeof render === 'function') render();
  return true;
}

/* 插入素材：就地选文件上传并回填路径（用户 2026-10-18：别跳去素材中心/制卡页） */
var 插入素材待回执 = null;
function 插入素材就地上传() {
  if (美化插入上传中) return;
  var fi = document.getElementById('gal-ins-file-input');
  if (!fi) {
    fi = document.createElement('input');
    fi.type = 'file'; fi.id = 'gal-ins-file-input';
    fi.accept = 'image/*,audio/*,video/*';
    fi.style.display = 'none';
    document.body.appendChild(fi);
    fi.addEventListener('change', function () {
      var 守卫 = fi.__插入守卫;
      fi.__插入守卫 = null;
      var f = fi.files && fi.files[0];
      if (!f || 美化插入上传中 || !守卫 || !守卫()) return;
      fi.value = '';
      if (typeof STORE === 'undefined' || typeof STORE.uploadMedia !== 'function') {
        if (typeof 说一句 === 'function') 说一句('这个环境不能上传文件');
        return;
      }
      var 绑定 = 美化插入绑定, 表情 = 美化插入表情, 套装 = 美化插入套装;
      var 文件 = 美化插入文件, 名称 = 美化插入名;
      var 卡型 = typeof 是GAL卡 === 'function' && 是GAL卡();
      var 名 = String(f.name || '素材').replace(/\.[a-z0-9]+$/i, '');
      var 工程 = STORE.project, 仓 = STORE.vault, 类型 = 当前素材类();
      var 节点 = STATE.mode === 'story' && typeof STORY !== 'undefined' && STORY.插素材开 && STORY.选中 != null && STORY.图 != null;
      var 旧 = 插入素材待回执;
      var 回执 = 节点 && 旧 && 旧.文件名 === f.name && 旧.守卫() ? 旧 : null;
      if (节点 && !回执) 回执 = { 守卫: 守卫, 文件名: f.name, token: crypto.randomUUID() };
      if (节点) 插入素材待回执 = 回执;
      美化插入来源 = 'upload';
      美化插入上传中 = true;
      美化插入话 = '正在上传 ' + f.name + '…';
      重画插入原步(守卫);
      Promise.resolve().then(function () {
        return 节点 ? STORE.uploadMedia(f, 名, { scope: { project: 工程, vault: 仓, type: 类型 }, token: 回执.token }) : STORE.uploadMedia(f, 名);
      }).then(function (d) {
        if (d && d.path && 回执 && 插入素材待回执 === 回执) 插入素材待回执 = null;
        if (!守卫 || !守卫()) return;
        if (绑定 !== 美化插入绑定 || 表情 !== 美化插入表情 || 套装 !== 美化插入套装 ||
            文件 !== 美化插入文件 || 名称 !== 美化插入名 || 美化插入来源 !== 'upload' ||
            卡型 !== (typeof 是GAL卡 === 'function' && 是GAL卡())) {
          美化插入话 = '文件已上传，但当前素材填写已变化，未覆盖当前内容。文件路径：' + String(d && d.path || '未返回');
          return;
        }
        if (!d || !d.path) throw new Error('上传没有返回文件路径');
        插入素材收到上传(String(f.name || ''), d.path, d.bytes || 0);
      }).catch(function (e) {
        if (守卫 && 守卫()) 美化插入话 = (回执 && e && e.name === 'AbortError') ? '上传超时。重新选择同一个文件即可重试。' : '上传失败：' + ((e && e.message) || e);
      }).finally(function () {
        美化插入上传中 = false;
        var 上传字段 = document.getElementById('gal-ins-fields');
        if (上传字段) 上传字段.disabled = false;
        重画插入原步(守卫);
      });
    });
  }
  fi.__插入守卫 = 捕获插入上下文守卫();
  fi.click();
}

/* 插入上下文守卫：锁定项目/库、原步骤、素材类/范围；story 再锁定导图与选中节点 */
function 捕获插入上下文守卫() {
  var 工程 = STORE.project, 仓 = STORE.vault, 步 = STATE.mode;
  var 类 = 当前素材类(), 范围 = 当前素材范围();
  var 图, 选中, 展开;
  if (步 === 'story') {
    if (typeof STORY === 'undefined' || !STORY) return null;
    图 = STORY.图; 选中 = STORY.选中; 展开 = !!STORY.插素材开;
  }
  return function () {
    if (STORE.project !== 工程 || STORE.vault !== 仓 || STATE.mode !== 步 ||
        当前素材类() !== 类 || 当前素材范围() !== 范围) return false;
    if (步 !== 'story') return true;
    return !!(展开 && typeof STORY !== 'undefined' && STORY && STORY.插素材开 &&
      STORY.图 === 图 && STORY.选中 === 选中);
  };
}
function 重画插入原步(守卫) {
  if (!守卫 || !守卫()) return;
  if (STATE.mode === 'story' && typeof renderStorymap === 'function') renderStorymap();
  else if (typeof render === 'function') render();
}

/* 插入素材：从媒体库选一条已上传素材，回填路径/名字（用户 2026-10-18） */
function 从媒体库选素材(触发钮) {
  var 守卫 = 捕获插入上下文守卫();
  var 目标控件 = (触发钮 && 触发钮.closest) ? 触发钮.closest('.st-ins-inplace') : null;
  function 仍在原处() {
    if (!守卫 || !守卫()) return false;
    if (!目标控件) return true;
    return !!(触发钮 && 触发钮.closest && document.documentElement.contains(触发钮) &&
      document.documentElement.contains(目标控件) && 触发钮.closest('.st-ins-inplace') === 目标控件);
  }
  var api = (typeof 媒体库API === 'function') ? 媒体库API() : null;
  if (!api) { if (typeof 说一句 === 'function') 说一句('媒体清单.js 没加载'); return }
  var escAttr = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;') };
  var 画 = function (清单) {
    if (!仍在原处()) return;
    var 条们 = ((清单 && Array.isArray(清单.条目)) ? 清单.条目 : []).filter(媒体条目适用当前卡);
    var 旧 = document.getElementById('gal-picklib'); if (旧) 旧.remove();
    var 盒 = document.createElement('div'); 盒.id = 'gal-picklib';
    盒.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(40,26,12,.38);display:flex;align-items:center;justify-content:center;padding:24px';
    var 行们 = 条们.map(function (t) {
      return '<button data-gal-pickfile="' + escAttr(t.文件) + '" data-gal-pickname="' + escAttr(t.名称) + '" data-gal-picksize="' + (Number(t.体积) || 0) + '" style="display:flex;gap:10px;align-items:center;width:100%;text-align:left;padding:9px 12px;border:1px solid #eadbc8;border-radius:10px;background:#fff;margin:5px 0;cursor:pointer">'
        + '<b style="color:#d2691e;min-width:3.2em">' + escAttr(t.code || t.代号 || '') + '</b>'
        + '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escAttr(t.名称 || '') + '</span>'
        + '<span style="color:#8a7a66;font-size:12px">' + escAttr(t.类别 || '') + ' · ' + escAttr(t.文件 || '') + '</span></button>';
    }).join('') || '<div style="padding:16px;color:#8a7a66">当前模式没有可选素材。关闭后可选择上传文件，或在媒体库中添加素材。</div>';
    盒.innerHTML = '<div style="background:#fffdf8;border-radius:16px;padding:16px 18px;width:min(760px,92vw);max-height:70vh;overflow:auto;box-shadow:0 24px 70px rgba(0,0,0,.28)">'
      + '<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><b style="font-size:15px;color:#5a3a1a">从媒体库选一条</b>'
      + '<span style="color:#8a7a66;font-size:12px">选中后自动回填路径和名字</span>'
      + '<button id="gal-picklib-x" style="margin-left:auto;border:0;background:transparent;font-size:18px;cursor:pointer">✕</button></div>' + 行们 + '</div>';
    document.body.appendChild(盒);
    盒.addEventListener('click', function (ev) {
      var t2 = ev.target; if (!t2) return;
      if (t2.id === 'gal-picklib-x' || t2 === 盒) { 盒.remove(); return }
      var b = t2.closest ? t2.closest('[data-gal-pickfile]') : null;
      if (!b) return;
      if (!仍在原处()) { 盒.remove(); return; }
      美化插入来源 = 'library';
      美化插入文件 = b.getAttribute('data-gal-pickfile') || '';
      /* 立绘：名称仍按「角色（罗马序号）」自动排（下次登记重新算），别把旧素材的名字带进来；
         其它类别沿用选中的名字。体积跟着带过去，免得新登记又记 0。 */
      美化插入体积 = Number(b.getAttribute('data-gal-picksize')) || 0;
      if (当前素材类() !== '立绘') 美化插入名 = b.getAttribute('data-gal-pickname') || '';
      盒.remove();
      if (typeof render === 'function') render();
      try { if (typeof 插入素材校验 === 'function') 显示插入校验(插入素材校验()) } catch (e) {}
      if (typeof 说一句 === 'function') 说一句('已选素材：' + 美化插入名 + '（' + 美化插入文件 + '）');
    });
  };
  if (媒体库 && 媒体库.清单) 画(媒体库.清单);
  else if (typeof 媒体库读 === 'function') 媒体库读(画);
  else 画(null);
}

try {
  document.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.matches && d.matches('details[data-apfmt-fold]')) app格式开 = !!d.open;
  }, true);
} catch (e) {}

try {
  document.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.matches && d.matches('details[data-ap-pv-fold]')) {
      app预览开 = !!d.open;
      if (d.open) { try { if (typeof app预览稍后 === 'function') app预览稍后() } catch (e) {} }
    }
  }, true);
} catch (e) {}

try {
  document.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.matches && d.matches('details[data-ap-bottom-fold]')) app底部开 = !!d.open;
  }, true);
} catch (e) {}

/* ============================================================
   「格式体检 · 去处理」的点击（2026-10-26）
   ------------------------------------------------------------
   **必须挂在文件末尾这一段**，不能挪到面板函数旁边：
   `tests/00-all.js` 那条「选中（pick）必须最后判」是取 apps.js 里
   **第一个** `document.addEventListener('click', function (ev) {`
   来当「应用页那张总处理函数」的。这条监听要是排在它前面，
   那条测试就会把这块当成总处理函数 —— 里面当然找不到 data-ap-new，
   报出「处理函数里找不到 data-ap-new」这种看着像真 bug 的假警报。
   （我自己踩了一次：放前面 → selftest 红。）
   ============================================================ */
try {
  document.addEventListener('click', function (ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    var b = t.closest('[data-fmtk-go]');
    if (!b) return;
    var 页 = b.getAttribute('data-fmtk-go') || 'regex';
    /* 四条都跳正则页（两套 HUD 的正则、往「输出格式规定」拼节的规则都在那儿）。 */
    切页(页);
  });
} catch (e) {}
