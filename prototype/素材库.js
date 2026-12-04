/* ============================================================
   素材库.js · 设定库页的「素材库」大模块（task-17 · 2026-10-18）
   ------------------------------------------------------------
   它只管**展示与管理**，不另存一份数据：
     · 真源   = 工程 vault/media/manifest.json
     · 内存   = 媒体库.清单（apps.js 那份状态，和美化页共用同一个对象）
     · 读写   = 媒体库读() / 媒体库写()（同一套，别在这里再写一套看盘逻辑）
   上传入口仍然在美化页的「媒体库」—— 这一页不重复做上传，只做：
     总览（B/L/P/A/V 各多少）→ 未绑定混放 → 已绑定按类别折叠 →
     每行：复制代号 / 预览 / 改名 / 换文件（代号冻结）/ 解绑 / 删除，
     外加搜索、已用容量、以及「卡里引用了什么 → 会生成什么正则」的落点。

   为什么落点要摆在这一页（设计 P25 §八.1）：
     AI 正文里写的是 #P1 这样的代号，玩家看到的却是 <img> / <audio>。
     作者在素材库这一行就该看见「这条素材会变成什么」，不该跑去正则页猜 ——
     猜错了就是一张破图，或者一个不出声的播放器。

   只给「卡里真的引用了 + 已经绑定」的代号生成规则（设计 §八.1 最后一条）：
     没引用的不生成（省得正则页一堆用不上的规则）；
     没绑定的不生成（这条素材还没归到某条词条 / 事件上，玩家那边也没它出场的机会），
     正文里的代号**原样保留** —— 所以行内要明说「为什么没生成」，别让人以为坏了。

   代号规则（P25 §一）：CG=P、立绘=L、背景=B、音频=A（BGM / 环境音 / 音效 / 语音共用一串）、
   视频=V；分配后**冻结** —— 改名 / 换文件 / 换链接都不动它。旧的 #C 仍然认，但不再产生新的 #C。

   这一份不写盘、不读盘、不碰 DOM 事件以外的东西：所有落盘都走 媒体库写()，
   和服务端那道校验是同一条路（别绕开它）。
   ============================================================ */
var 素材库UI = { 搜索: '', 抽屉搜索: '', 话: '', 话坏: false };

function 素材库api() {
  try { return (typeof 媒体清单 !== 'undefined' && 媒体清单) ? 媒体清单 : null } catch (e) { return null }
}
/* 「媒体库」那个状态对象在 apps.js 里（和美化页共用）。拿不到就返回 null，
   后面的每一处都要能容忍 null —— 少一个文件不该把整页画崩。 */
function 素材库库() {
  try { return (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库 : null } catch (e) { return null }
}
function 素材库清单() {
  var 库 = 素材库库();
  return (库 && 库.清单) ? 库.清单 : null;
}
/* 体积文案：和美化页同一份实现（媒体库体积 在 apps.js）。
   它是纯显示函数，不是数据层 —— 但别抄第二份，单位口径会漂。 */
function 素材库体积(n) {
  try { if (typeof 媒体库体积 === 'function') return 媒体库体积(n) } catch (e) {}
  var v = Number(n) || 0;
  if (v >= 1048576) return (Math.round(v / 1048576 * 10) / 10) + ' MB';
  if (v >= 1024) return Math.round(v / 1024) + ' KB';
  return v + ' B';
}
/* 已绑定 = 记了关联词条（manifest 的 关联）。状态字段跟着它走，别用 状态 单判：
   老 manifest 里可能有「关联有值、状态没刷新」的条目。 */
function 素材库已绑(条) {
  return !!(条 && Array.isArray(条.关联) && 条.关联.length);
}
/* 行内绑定的下拉项：和美化页插入素材同一份（apps.js 的 词条选项HTML）；
   立绘只列人物词条。拿不到就返回空串 —— 少一个文件不该把整页画崩。 */
function 素材库绑定选项(条) {
  try {
    if (typeof 词条选项HTML === 'function') return 词条选项HTML(条 && 条.类别, '');
  } catch (e) {}
  return '';
}

/* ============================================================
   操作根（T25 库抽屉作用域）
   ------------------------------------------------------------
   同一个 素材库面板HTML() 现在会同时出现在「设定库页」和顶栏
   「素材库」抽屉里。两边各有独立 DOM 和工具状态：
   搜索框、行内按钮、提示条和刷新都只认自己这块 data-sk 容器。
   不能再 document.getElementById('sk-search') / 全局 render() ——
   那样输入或刷新会落到另一块面板，抽屉里的操作还会把主编辑区重画。
   ============================================================ */
function 素材库操作根(节点) {
  try { return (节点 && 节点.closest) ? 节点.closest('[data-sk="1"]') : null } catch (e) { return null }
}
function 素材库是抽屉根(根) {
  try { return !!(根 && 根.getAttribute && 根.getAttribute('data-sk-drawer') === '1') } catch (e) { return false }
}
/* 重画会把旧根换掉，异步回调手里拿的还是旧根；按同一作用域找回当前那块。 */
function 素材库找当前根(抽屉) {
  try {
    var 们 = document.querySelectorAll('[data-sk="1"]');
    for (var i = 0; i < 们.length; i++) {
      if (素材库是抽屉根(们[i]) === !!抽屉) return 们[i];
    }
  } catch (e) {}
  return null;
}
/* 只重画这一块；返回是否成功。失败时调用方退回原来的 render()。 */
function 素材库重画根(根, 焦点) {
  try {
    if (!根 || typeof 根.replaceWith !== 'function') return false;
    var 抽屉 = 素材库是抽屉根(根);
    if (根.isConnected === false) {
      var 活根 = 素材库找当前根(抽屉);
      if (!活根) return false;
      根 = 活根;
    }
    var 包 = document.createElement('div');
    包.innerHTML = 素材库面板HTML(抽屉 ? { 抽屉: true } : null);
    var 新根 = (包.children && 包.children[0]) || null;
    if (!新根) return false;
    根.replaceWith(新根);
    if (焦点) {
      var 框 = null;
      try { 框 = 新根.querySelector('[data-sk-search]') } catch (e) {}
      if (框) {
        try { if (typeof 框.focus === 'function') 框.focus() } catch (e1) {}
        try { if (typeof 框.setSelectionRange === 'function') 框.setSelectionRange(999, 999) } catch (e2) {}
      }
    }
    return true;
  } catch (e) { return false }
}

/* 顶部那五个字母：B / L / P / A / V。
   名字写死（A 底下有四个类别，取第一个会写成「BGM」）——
   类别表只用来**认字母**，别拿它当名字表。 */
function 素材库字母表() {
  var api = 素材库api();
  var 名 = { B: '背景', L: '立绘', P: 'CG', A: '音频', V: '视频' };
  var 序 = { B: 0, L: 1, P: 2, A: 3, V: 4 };
  var 出 = [], 见 = {};
  if (!api) return 出;
  var 表 = Array.isArray(api.类别表) ? api.类别表 : [];
  for (var i = 0; i < 表.length; i++) {
    var 字 = String(表[i].字母 || '');
    if (!字) continue;
    if (!见[字]) { 见[字] = { 字母: 字, 名: 名[字] || String(表[i].键), 类别: [] }; 出.push(见[字]) }
    见[字].类别.push(String(表[i].键));
  }
  出.sort(function (a, b) {
    var x = 序[a.字母], y = 序[b.字母];
    return (x === undefined ? 9 : x) - (y === undefined ? 9 : y);
  });
  return 出;
}

/* 总览：每个字母多少条 / 已绑多少条；总量与链接数。 */
function 素材库总览(清单) {
  var api = 素材库api();
  var 出 = { 条数: 0, 已绑: 0, 未绑: 0, 总字节: 0, 总MB: 0, 链接: 0, 字母: 素材库字母表() };
  if (!api) return 出;
  var 清 = api.规范清单(清单);
  出.条数 = 清.条目.length;
  var 字表 = {}, 类字 = {};
  出.字母.forEach(function (x) { x.数 = 0; x.已绑 = 0; 字表[x.字母] = x });
  (api.类别表 || []).forEach(function (c) { 类字[c.键] = c.字母 });
  清.条目.forEach(function (条) {
    出.总字节 += 条.体积 || 0;
    if (条.类型 === 'link') 出.链接++;
    var 绑 = 素材库已绑(条);
    if (绑) 出.已绑++; else 出.未绑++;
    var 格 = 字表[类字[条.类别]];
    if (格) { 格.数++; if (绑) 格.已绑++ }
  });
  出.总MB = Math.round(出.总字节 / 1048576 * 10) / 10;
  return 出;
}

/* 超限（单文件 20MB / 整卡 200MB）：报出来，但不拦 —— 服务端那道校验才是闸门。
   这里只负责「一眼看见是哪一条超了」。 */
function 素材库容量问题(清单) {
  var api = 素材库api();
  var 出 = { 单文件: [], 整卡: false, 总字节: 0, 单上限: 0, 总上限: 0 };
  if (!api) return 出;
  var 清 = api.规范清单(清单);
  出.单上限 = api.单文件上限 || (20 * 1024 * 1024);
  出.总上限 = api.总量上限 || (200 * 1024 * 1024);
  清.条目.forEach(function (条) {
    出.总字节 += 条.体积 || 0;
    if ((条.体积 || 0) > 出.单上限) 出.单文件.push({ code: 条.code, 名称: 条.名称, 体积: 条.体积 });
  });
  出.整卡 = 出.总字节 > 出.总上限;
  return 出;
}

/* 卡里真正引用到的代号：条目正文 + 开场白 + 导图节点演出。
   走 媒体清单.收集引用()（和导出链、编译链同一个函数）——
   口径只有一份，别在这里自己写正则扫正文。 */
function 素材库卡引用(清单, 选项) {
  var api = 素材库api();
  if (!api) return { 引用: [], 停止: [], 未登记: [], 按来源: {} };
  var 条目们 = [], 开场 = [], 图 = null;
  try {
    if (typeof CARD !== 'undefined' && CARD && Array.isArray(CARD.entries)) {
      条目们 = CARD.entries.map(function (e) { return { 标题: e && e.title, 正文: e && e.body } });
    }
  } catch (e) {}
  try {
    if (typeof OPENINGS !== 'undefined' && OPENINGS && Array.isArray(OPENINGS.items)) {
      开场 = OPENINGS.items;
    }
  } catch (e) {}
  try { if (typeof STORY !== 'undefined' && STORY && STORY.图) 图 = STORY.图 } catch (e) {}
  return api.收集引用({ 条目们: 条目们, 开场: 开场, 图: 图 }, 清单, 选项);
}

/* 程序配乐直接消费配置，不依赖正文媒体正则。这里仅把作者配置里的使用处显示在素材行。 */
function 素材库配乐位置(清单, 图, 卡) {
  var api = 素材库api(), 位置 = new Map(), 缓存 = new Map();
  function 列(x) { return Array.isArray(x) ? x : [] }
  function 查(键) {
    键 = typeof 键 === 'string' ? 键.trim() : '';
    if (!键) return null;
    if (!缓存.has(键)) {
      var 条 = api.查媒体(清单, 键);
      var 引用 = 条 ? [] : api.提取引用(键).引用;
      缓存.set(键, 引用.length === 1 ? api.查媒体(清单, 引用[0]) : 条);
    }
    return 缓存.get(键);
  }
  function 记(引用, 来源) {
    var 条 = 查(typeof 引用 === 'string' ? 引用 : 引用?.代号);
    if (条?.类别 !== 'BGM') return;
    if (!位置.has(条.code)) 位置.set(条.code, new Set());
    位置.get(条.code).add(来源);
  }
  var 节点名 = new Map(), 地点名 = new Map();
  for (var 节 of 列(图?.节点)) {
    if (!节) continue;
    var 名 = 节.标题 || 节.id;
    节点名.set(节.id, 名);
    var 节点 = '节点「' + 名 + '」';
    记(节.音乐?.bgm, 节点 + ' · 节点配乐');
    记(节.普通配乐?.bgm, 节点 + ' · 普通剧情配乐' + (图.普通剧情桥?.启用 === true ? '' : '（剧情桥未启用）'));
    for (var 演 of 列(节.演出)) {
      if (String(演?.类型 || '').trim().toUpperCase() === 'BGM') {
        记(演.值 || 演.素材 || 演.代号 || 演.code, 节点 + ' · 节点演出' + (演.时机 ? '（' + 演.时机 + '）' : ''));
      }
    }
    for (var 规 of 列(节.变量触发)) {
      var 动 = 规?.动作;
      if (动?.类型 === 'BGM') 记(动.代号 || 动.名称 || 动.素材, 节点 + ' · 变量触发（' + (规.时机 || '进入节点') + '）');
    }
    for (var 目标 of 列(节.目标)) {
      记(目标?.奖励?.BGM, 节点 + ' · 人物目标奖励' + (目标?.标题 ? '「' + 目标.标题 + '」' : ''));
    }
  }
  if (卡?.制作区?.确定 === true) 记(卡.制作区.参数?.开场配乐, '作品开场配乐');
  for (var [事件, 表白] of Object.entries(卡?.关系阶段表现?.表白 || {})) {
    记(表白?.曲, '节点「' + (节点名.get(事件) || 事件) + '」 · 表白正式接受');
  }
  for (var 地 of 列(卡?.自动背景?.地点)) if (地?.id) 地点名.set(地.id, 地.名称 || 地.id);
  for (var 项 of 列(卡?.场景音频?.规则)) {
    if (!项) continue;
    var 值 = 项.值;
    if (项.目标 === '地点') 值 = 地点名.get(值) || 值;
    if (项.目标 === '节点') 值 = 节点名.get(值) || 值;
    if (项.目标 === 'CG') 值 = 查(值)?.名称 || 值;
    var 场景 = '场景音频 · ' + 项.目标 + '「' + 值 + '」' +
      (卡.场景音频.启用 === true ? '' : '（未启用）');
    if (项.主曲?.动作 === '切换') 记(项.主曲.素材, 场景 + ' · 主曲');
    for (var 层 of 列(项.音层)) {
      if (层?.轨道 === 'bgm') 记(层.素材, 场景 + (层.循环 === false ? ' · 单播音层' : ' · 循环音层'));
    }
  }
  return 位置;
}

/* ============================================================
   卡里引用了什么 → 该生成哪些规则
   ------------------------------------------------------------
   返回：
     引用     卡里出现的媒体代号（含未登记 / 未绑定的）
     未登记   卡里有、manifest 里没有 → 原样保留（玩家会看到代号本身）
     未绑定   登记了、但没关联词条 → 原样保留（绑定后再点更新即可）
     规则     要写进正则页的规则（媒体 + 停止码）
     代号们   真的生成了规则的代号（行内落点用它）
     停止码们 真的生成了的停止码
     落点     代号 → 会替换成的那段 HTML（行内展示用，纯字符串）
   ============================================================ */
function 素材库该生成(清单, 收, 选项) {
  var api = 素材库api();
  选项 = 选项 || {};
  var 卡型 = 选项.卡型 || 选项.适用卡型;
  var 范围 = 选项.范围 || (typeof 当前素材范围 === 'function' ? 当前素材范围(卡型) : 卡型);
  var 出 = { 引用: [], 未登记: [], 未绑定: [], 不适用: [], 规则: [], 代号们: [], 停止码们: [], 落点: {} };
  /* 还没读到 manifest（老工程 / 读失败）→ 一条都不算。
     不是「空清单」——空清单是「工程里确实一个素材都没有」，那还能按卡里写的代号报「未登记」。 */
  if (!api || !清单) return 出;
  var 清 = api.规范清单(清单);
  if (!收 || typeof 收 !== 'object') 收 = 素材库卡引用(清);
  出.引用 = (收.引用 || []).slice();
  出.未登记 = (收.未登记 || []).slice();
  var 要 = [];
  for (var i = 0; i < 出.引用.length; i++) {
    var 码 = 出.引用[i];
    var 条 = api.查媒体(清, 码);
    if (!条) continue;                    /* 未登记：原样保留，不生成 */
    /* task-21：适用卡型不符 → 不生成规则（玩家会看到代号原文？不会：这张卡里它根本没被渲染） */
    if (范围 && api.媒体适合当前卡 && !api.媒体适合当前卡(条, 范围)) { 出.不适用.push(码); continue }
    if (!素材库已绑(条)) { 出.未绑定.push(码); continue }
    要.push(码);
  }
  var 停 = (收.停止 || []).slice();
  /* 停止码（#X0B 等）不绑任何素材 —— 它只是「把这一轨关掉」的暗号，
     所以卡里写了就生成（替换成 display:none 的占位，屏幕上什么都不出现）。 */
  var 规 = api.生成媒体规则(清, { 引用: 要, 停止: 停 }, { 范围: 范围 });
  出.规则 = 规.规则 || [];
  出.代号们 = (规.代号们 || []).slice();
  出.停止码们 = (规.停止码们 || []).slice();
  for (var j = 0; j < 要.length; j++) {
    var t = api.查媒体(清, 要[j]);
    if (!t) continue;
    try { 出.落点[要[j]] = api.媒体元素(t, {}) } catch (e) {}
  }
  return 出;
}

/* 把新规则并进正则页的规则表：mdc-* / mstop-* 是我们生成的，整段换掉；
   别的规则（作者的、应用页的 med-*）一个字节都不动。
   返回 { 规则, 删过, 加过 } —— 纯函数，测试直接调它。 */
function 素材库并正则(现有, 新规则) {
  var 旧 = Array.isArray(现有) ? 现有 : [];
  var 新 = Array.isArray(新规则) ? 新规则 : [];
  var 留 = [], 删过 = 0;
  for (var i = 0; i < 旧.length; i++) {
    var id = String((旧[i] && 旧[i].id) || '');
    if (媒体规范.是生成规则id(id)) { 删过++; continue }
    留.push(旧[i]);
  }
  return { 规则: 留.concat(新), 删过: 删过, 加过: 新.length };
}

/* 一条素材的落点（会替换成的那段 HTML）。没绑定的不生成，所以这里不判绑定。 */
function 素材库落点(条) {
  var api = 素材库api();
  if (!api || !条) return '';
  try { return api.媒体元素(条, {}) } catch (e) { return '' }
}

/* ============================================================
   一行
   ------------------------------------------------------------
   代号 / 名称 / 类别 / 类型 / 体积 / 绑定状态 + 六个动作，
   下面再跟一行落点（或一句「为什么没生成」）。
   ============================================================ */
function 素材库图片显示HTML(条) {
  if (条.轨道 !== 'image' && 条.轨道 !== 'character') return '';
  const 图 = 条.图片显示 || {};
  const code = esc(条.code);
  const 适配 = 图.适配 === 'cover' ? 'cover' : 'contain';
  return `<details><summary>图片设置</summary>
<label>宽度（像素）<input class="apf-in" name="宽" type="number" min="1" max="4096" step="1" value="${esc(图.宽 ?? '')}" placeholder="自动"></label>
<label>高度（像素）<input class="apf-in" name="高" type="number" min="1" max="4096" step="1" value="${esc(图.高 ?? '')}" placeholder="自动"></label>
<label>水平焦点（%）<input class="apf-in" name="焦点X" type="number" min="0" max="100" step="1" value="${esc(图.焦点X ?? 50)}"></label>
<label>垂直焦点（%）<input class="apf-in" name="焦点Y" type="number" min="0" max="100" step="1" value="${esc(图.焦点Y ?? 50)}"></label>
<label>适配<select class="apf-in" name="适配"><option value="cover"${适配 === 'cover' ? ' selected' : ''}>填满并裁切</option><option value="contain"${适配 === 'contain' ? ' selected' : ''}>完整显示</option></select></label>
<button type="button" class="rbtn" data-sk-image-save="${code}">保存</button>
<button type="button" class="rbtn" data-sk-image-reset="${code}">恢复默认</button>
</details>`;
}
function 素材库行HTML(条, 上) {
  var 码 = String((条 && 条.code) || '');
  var 码键 = esc(码);
  var 绑 = 素材库已绑(条);
  var 关 = (条 && Array.isArray(条.关联)) ? 条.关联 : [];
  var 引 = !!(上 && 上.引用 && 上.引用[码]);
  var 配乐位置 = 上?.配乐位置?.get(码);
  var 落 = (引 && 绑 && 上 && 上.落点) ? String(上.落点[码] || '') : '';
  var h = '<div class="sk-row' + (绑 ? '' : ' sk-row-off') + '" data-sk-row="' + 码键 + '">';
  h += '<b class="sk-code" title="媒体代号：AI 正文里只写它（分配后冻结，改名 / 换文件都不动）">' + esc(码) + '</b>';
  h += '<button class="rbtn tiny ghost" data-sk-copy="' + 码键 + '" title="复制代号（贴进正文 / 给 AI）">复制</button>';
  h += '<b class="sk-name" title="' + esc(条 && 条.文件) + '">' + esc(条 && 条.名称) + '</b>';
  h += '<span class="sk-tag">' + esc(条 && 条.类别) + '</span>';
  h += '<span class="sk-tag">' + esc(条 && 条.类型 === 'link' ? '链接' : '文件') + '</span>';
  h += '<span class="sk-size">' + esc(素材库体积(条 && 条.体积)) + '</span>';
  h += 绑
    ? '<span class="sk-bind" title="绑定的词条 / 事件（只记在 manifest 的「关联」里，不改词条正文）">已绑定 ' + esc(关.join('、')) + '</span>'
    : '<span class="sk-bind off" title="还没绑到任何词条 / 事件：卡里引用它也不会生成正则">未绑定</span>';
  h += '<span class="sk-acts">';
  /* 未绑定的行给一个「绑定到词条…」下拉：绑定 = 记 manifest 关联 +
     生成 / 更新卡内素材词条（task-18）。和美化页「插入素材」同一条路。 */
  if (!绑) {
    var 冻因 = globalThis.制作区?.冻结原因?.();
    h += '<select class="apf-in" data-sk-bind="' + 码键 + '"' + (冻因 ? ' disabled' : '') +
      ' title="' + esc(冻因 || '绑定到一条词条 —— 会记 manifest 的关联，并生成 / 更新卡内「素材词条」（concept/code）') + '" style="width:11em;height:28px">' +
      '<option value="">绑定到词条…</option>' + 素材库绑定选项(条) + '</select>';
  }
  h += '<button class="rbtn tiny" data-sk-play="' + 码键 + '" title="图片放大 / 音频试听 / 视频试看（不写盘）">预览</button>';
  h += '<button class="rbtn tiny ghost" data-sk-rename="' + 码键 + '" title="改显示名（代号冻结，不会变）">改名</button>';
  h += '<button class="rbtn tiny ghost" data-sk-replace="' + 码键 + '" title="换一个文件（代号冻结；正文里的代号不用改）">换文件</button>';
  if (绑) h += '<button class="rbtn tiny ghost" data-sk-unbind="' + 码键 + '" title="清掉关联词条 —— 它回到「未绑定」，但素材还在库里">解绑</button>';
  h += '<button class="rbtn tiny ghost" data-sk-del="' + 码键 + '" title="从 manifest 删掉这条（代号不复用）">删除</button>';
  h += '</span>';
  if (落) {
    h += '<span class="sk-land" title="' + esc(落) + '">落点 <code>' + esc(落) + '</code></span>';
  } else if (引 && !绑) {
    h += '<span class="sk-warn">卡里引用了 ' + esc(码) + '，但这条还没绑定 —— <b>不生成规则</b>，正文里的代号原样保留</span>';
  } else if (绑 && !引 && !配乐位置?.size) {
    h += '<span class="sk-note2">卡里还没引用它 —— 引用了才生成正则</span>';
  }
  if (配乐位置?.size) {
    h += '<span class="sk-land">程序配乐使用处：' + esc([...配乐位置].join('；')) + '</span>';
  }
  h += 素材库图片显示HTML(条) + '</div>';
  return h;
}

/* ============================================================
   整块
   ============================================================ */
function 素材库面板HTML(选项) {
  var 库 = 素材库库();
  var 抽屉 = !!(选项 && 选项.抽屉);
  var 搜索值 = 抽屉 ? 素材库UI.抽屉搜索 : 素材库UI.搜索;
  var api = 素材库api();
  var 折着 = (typeof 板块折着的 === 'function') ? 板块折着的('eke-media') : false;
  var h = 抽屉 ? '<section class="studio-media-drawer" data-sk="1" data-sk-drawer="1">'
    : '<details class="pcard pcd" data-fold="eke-media" data-sk="1"' + (折着 ? '' : ' open') + '>';
  var 收尾 = 抽屉 ? '</div></section>' : '</div></details>';
  var 清 = 库 ? 库.清单 : null;
  var 概 = (api && 清) ? 素材库总览(清) : null;
  if (!抽屉) h += '<summary class="pcard-title"><i class="fold-caret" aria-hidden="true"></i>素材库' +
    '<span class="pcard-sub">背景 B · 立绘 L · CG P · 音频 A · 视频 V</span>' +
    (概 ? '<span class="sk-capmin">已用 ' + esc(概.总MB) + ' / 200 MB</span>' : '') +
    qtip('sk-about', '素材库这一块是干什么的',
      '这里管的是<b>素材文件本身</b>（图 / 音频 / 视频），不是卡的素材词条。' +
      '素材默认「未绑定」，可以跨卡用；绑定（记关联词条）之后才算这张卡的素材。' +
      '<b>绑定还会在卡里生成 / 更新一条「素材词条」</b>（concept/code，标题 = 用途名，正文四行：代号 / 文件 / 用法 / 触发）——' +
      '那只是复制一份快照进卡：之后改名 / 换文件不影响它，解绑也不删它（要删请手动删）。<br><br>' +
      '<b>上传入口在美化页的「媒体库」</b> —— 这一页只做展示与管理（预览 / 改名 / 换文件 / 解绑 / 删除），' +
      '未绑定的行可以直接用「绑定到词条…」下拉绑。<br><br>' +
      '<b>代号</b> = # + 字母 + 数字：B 背景、L 立绘、P CG、A 音频（BGM / 环境音 / 音效 / 语音共用一串）、V 视频。' +
      '分配后冻结 —— 改名 / 换文件 / 换链接都不动它，所以正文里的代号永远指得对。<br><br>' +
      '<b>正则</b>只给「卡里真的引用了 + 已经绑定」的代号生成：' +
      '<code>#P1</code> → <code>img</code>（src 指向 assets/media 里的真文件名）、' +
      '<code>#A1</code> → <code>audio</code>（controls preload="none"）、' +
      '<code>#V1</code> → <code>video</code>（controls）、' +
      '<code>#X0B</code> → 隐藏占位。没绑定 / 没登记的代号原样保留（玩家会看到代号本身）。') +
    '</summary>';
  h += '<div class="sk-body">';
  /* 公共分类入口不依赖工程 manifest：即使素材库尚未读出，也能直接浏览作者公共库。 */
  h += '<div class="sk-bar"><button class="rbtn" data-sk-public-library="1" title="浏览工作室公共素材分类；Galgame 可明确把整组加入本卡">公共素材分类</button>' +
    '<span class="sk-note2">工作室共享 · 浏览不会改卡 · 可创建自定义分类</span></div>';
  if (typeof 是GAL卡 === 'function' && 是GAL卡()) h += '<div class="sk-bar"><button type="button" class="rbtn ghost" data-sk-character-pack>人物素材包</button></div>';
  h += '<div class="sk-bar"><button class="rbtn ghost" data-sk-native-videos>查看角色库视频</button>' +
    '<span data-sk-native-videos-status role="status"></span></div><ul data-sk-native-videos-list hidden></ul>';

  /* ---- 没读 / 读不到：一句话 + 一颗按钮，不自动重试（E-076） ---- */
  if (!api) {
    h += '<div class="sk-empty">媒体清单.js 没加载（index.html 少一行？）—— 素材库读不了。</div>';
    h += 收尾;
    return h;
  }
  if (!库 || !清) {
    if (库 && 库.读错) h += '<div class="sk-err">读不到素材库：' + esc(库.读错) + '</div>';
    else if (库 && 库.读中) h += '<div class="sk-empty">正在读素材库…</div>';
    else h += '<div class="sk-empty">素材库还没读出来。它存在工程的 <code>vault/media/manifest.json</code> ' +
      '里 —— 点「读取素材库」看有哪些素材、用了多少容量。</div>';
    h += '<div class="sk-bar">' +
      '<button class="run-btn" data-sk-reload="1" title="从磁盘读一次 manifest">⟳ 读取素材库</button>' +
      '<span class="sk-note2">上传在美化页「媒体库」；这一页只管展示与管理</span>' +
      '</div>';
    if (typeof STORE !== 'undefined' && STORE.live && STORE.project && 库 && !库.读错 && !库.读中 && !库.已试) { try { 媒体库读(); } catch (e) {} }
    h += 收尾;
    return h;
  }

  var 搜索工具 = '<div class="sk-bar">' +
    '<input class="apf-in sk-search"' + (抽屉 ? '' : ' id="sk-search"') + ' data-sk-search="1" placeholder="搜索 代号 / 名称 / 类别 / 文件" value="' + esc(搜索值) + '">' +
    '<button class="rbtn ghost" data-sk-reload="1" title="从磁盘重新读一次 manifest（别的窗口改过、或读失败时用）">⟳ 重新读</button>' +
    '<button class="rbtn ghost" data-sk-builtin="1" title="从内置素材库选背景 / CG / 音乐 / 环境音 / 立绘，保存到本工程素材库">内置素材</button>' +
    '<button class="rbtn ghost" data-sk-goto-upload="1" title="上传入口在美化页的「媒体库」">去美化页上传</button>' +
    '</div>';
  if (抽屉) h += 搜索工具;

  /* ---- ① 总览：五个字母各多少 ---- */
  h += '<div class="sk-ov">';
  for (var i = 0; i < 概.字母.length; i++) {
    var 格 = 概.字母[i];
    var 提 = (格.类别.length === 1 && 格.类别[0] === 格.名) ? 格.名 : (格.名 + '：' + 格.类别.join(' / '));
    h += '<div class="sk-ov-i" title="' + esc(提) + '">' +
      '<span class="sk-ov-l">' + esc(格.字母) + '</span>' +
      '<span class="sk-ov-n">' + esc(格.名) + '</span>' +
      '<b class="sk-ov-c">' + 格.数 + '</b>' +
      '<i class="sk-ov-b">已绑 ' + 格.已绑 + '</i></div>';
  }
  h += '</div>';
  h += '<div class="sk-legend">代号 = <b>#</b> + 字母 + 数字（字母是类型，数字按字母各排各的）；' +
    '分配后冻结 —— 改名 / 换文件都不动它。旧的 <code>#C</code> 仍然认，但不再产生新的。</div>';

  /* ---- ② 容量：已用 / 上限 ---- */
  var 容 = 素材库容量问题(清);
  var 占比 = 容.总上限 > 0 ? Math.min(100, Math.round(容.总字节 / 容.总上限 * 100)) : 0;
  h += '<div class="sk-cap' + (容.整卡 ? ' over' : '') + '">' +
    '<span class="sk-cap-t">已用 <b>' + esc(概.总MB) + ' MB</b> / ' + Math.round(容.总上限 / 1048576) + ' MB</span>' +
    '<span class="sk-capbar"><i class="sk-capfill" style="width:' + 占比 + '%"></i></span>' +
    '<span class="sk-note2">' + (抽屉 ? '剩余 ' + (Math.max(0, 容.总上限 - 容.总字节) / 1048576).toFixed(1) + ' MB · ' : '') +
    '单文件 ≤ ' + Math.round(容.单上限 / 1048576) + ' MB · ' +
    '共 ' + 概.条数 + ' 个（已绑定 ' + 概.已绑 + ' · 未绑定 ' + 概.未绑 + (概.链接 ? ' · 链接 ' + 概.链接 : '') + '）</span></div>';
  if (容.单文件.length) {
    h += '<div class="sk-warn">有 ' + 容.单文件.length + ' 个文件超过单文件上限：' +
      容.单文件.slice(0, 6).map(function (x) { return esc(x.code) + ' ' + esc(x.名称) + '（' + esc(素材库体积(x.体积)) + '）' }).join('、') +
      (容.单文件.length > 6 ? '…' : '') + ' —— 播放器那边可能加载不动，压一下再传。</div>';
  }
  if (容.整卡) h += '<div class="sk-warn">整卡素材总量超过 200 MB（' + esc(概.总MB) + ' MB）—— 导出/进游戏会明显变慢。</div>';

  /* ---- ③ 工具条：搜索 / 重读 / 去上传 ---- */
  if (!抽屉) h += 搜索工具;

  /* 冲突后保留的改动：在素材库这一页也能直接重放，不用绕去美化页 */
  var 库待 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.待保存 : null;
  if (库待) {
    h += '<div class="sk-warn">素材库有改动没写入：' + esc(库待.说明 || '素材库已被其他窗口更新。');
    if (库待.冲突属性 === '名称' && 库待.码) {
      h += ' <button class="rbtn tiny" data-sk-keep-saved="1" title="保留另一窗口已保存的名字；放弃本窗口这次改名">保留已保存名「' + esc(库待.已保存值 || '') + '」</button>' +
        '<button class="rbtn tiny ghost" data-sk-use-mine="1" title="把本窗口的改名显式写入最新素材库">采用我的改名「' + esc(库待.本次值 || '') + '」</button></div>';
    } else {
      h += ' <button class="rbtn tiny" data-sk-retry-pending="1" title="重新读取最新素材库，再把这次改动重放到最新清单上">重新读取后重试</button>' +
        '<button class="rbtn tiny ghost" data-sk-drop-pending="1">放弃这些改动</button></div>';
    }
  }

  /* ---- ④ 分两区：未绑定混放 / 已绑定按类别 ---- */
  var 搜 = String(搜索值 || '').trim().toLowerCase();
  var 配乐位置 = 素材库配乐位置(清, globalThis.STORY?.图, globalThis.CARDINFO);
  var 匹配 = function (条) {
    if (!搜) return true;
    return [条.code, 条.名称, 条.类别, 条.类型 === 'link' ? '链接' : '文件', 条.文件, 条.原始文件名,
      (条.关联 || []).join(' '), ...(配乐位置.get(条.code) || [])].join(' ').toLowerCase().indexOf(搜) >= 0;
  };
  var 全部 = (清.条目 || []).filter(function (条) { return typeof 媒体条目适用当前卡 !== 'function' || 媒体条目适用当前卡(条); });
  var 引收 = 素材库卡引用(清);
  var 计 = 素材库该生成(清, 引收);
  var 上文 = {
    引用: {}, 落点: 计.落点 || {}, 配乐位置: 配乐位置
  };
  (引收.引用 || []).forEach(function (码) { 上文.引用[码] = true });

  var 未绑 = 全部.filter(function (x) { return !素材库已绑(x) && 匹配(x) });
  var 已绑 = 全部.filter(function (x) { return 素材库已绑(x) && 匹配(x) });
  var 未绑总 = 全部.filter(function (x) { return !素材库已绑(x) }).length;

  h += '<details class="sk-sec" data-sk-unbound="1"' + (搜 ? ' open' : ' open') + '>' +
    '<summary class="sk-sec-h"><i class="fold-caret" aria-hidden="true"></i><b>未绑定素材</b>' +
    '<span class="sk-sec-n">' + 未绑.length + ' 个' + (搜 ? '（搜索命中 / 共 ' + 未绑总 + '）' : '') + '</span>' +
    '<span class="sk-sec-t">全部混放 · 可以跨卡用</span></summary>';
  if (!未绑.length) h += '<div class="sk-empty">' + (搜 ? '没有命中的未绑定素材' : '没有未绑定素材') + '。</div>';
  else for (var u = 0; u < 未绑.length; u++) h += 素材库行HTML(未绑[u], 上文);
  h += '</details>';

  /* 类别：只列「真的有已绑定素材」的那些（空类别不占版面）。
     类别表里没有的老类别也要列出来 —— 不然那几条在界面上彻底消失。 */
  var 类序 = [], 见过 = {};
  (api.类别表 || []).forEach(function (c) { if (!见过[c.键]) { 见过[c.键] = true; 类序.push(c.键) } });
  全部.forEach(function (x) { if (x && x.类别 && !见过[x.类别]) { 见过[x.类别] = true; 类序.push(x.类别) } });
  var 组数 = 0;
  for (var k = 0; k < 类序.length; k++) {
    var 类 = 类序[k];
    var 项 = 已绑.filter(function (x) { return x.类别 === 类 });
    if (!项.length) continue;
    组数++;
    h += '<details class="sk-sec" data-sk-cat="' + esc(类) + '"' + (搜 ? ' open' : '') + '>' +
      '<summary class="sk-sec-h"><i class="fold-caret" aria-hidden="true"></i><b>' + esc(类) + '</b>' +
      '<span class="sk-sec-n">' + 项.length + ' 个</span>' +
      '<span class="sk-sec-t">（已绑定）</span></summary>';
    for (var m = 0; m < 项.length; m++) h += 素材库行HTML(项[m], 上文);
    h += '</details>';
  }
  if (!组数) {
    h += '<div class="sk-empty">还没有已绑定的素材' +
      (搜 ? '（搜索没命中已绑定的）' : ' —— 绑定在美化页「插入素材」里做：选类别 / 词条 → 选素材 → 确定并登记') + '。</div>';
  }

  /* ---- ⑤ 素材引用正则：卡里引用了什么、会生成什么 ---- */
  var 规条 = (计.规则 || []).length;
  var 码们 = (计.代号们 || []).slice();
  var 停们 = (计.停止码们 || []).slice();
  h += '<div class="sk-regex">' +
    '<div class="sk-regexh"><b>素材引用正则</b>' +
    '<span>卡里引用了 ' + (引收.引用 || []).length + ' 个代号 · 会生成 ' + 规条 + ' 条规则</span>' +
    qtip('sk-regex-about', '这些规则是怎么算出来的',
      '只给「卡里真的引用了 + 已经绑定」的代号生成规则 —— ' +
      '引用在词条正文 / 开场白 / 导图演出里找（和导出链同一个函数）。<br><br>' +
      '<b>图片</b> → <code>img</code>（src 指向 assets/media 里的真文件名；链接型用原 URL）；' +
      '<b>音频</b> → <code>audio</code>（controls preload="none"）；' +
      '<b>视频</b> → <code>video</code>（controls）；' +
      '<b>停止码</b> <code>#X0B</code> → 隐藏占位（屏幕上什么都不出现）。<br><br>' +
      '未绑定 / 未登记的代号<b>不生成规则</b>：正文里的代号原样保留，玩家会看到它本身。' +
      '绑定之后再点一次「一键更新到正则页」就有了。<br><br>' +
      '更新是<b>整段替换</b>我们生成的那几条（<code>mdc-*</code> / <code>mstop-*</code>），' +
      '作者自己的规则一条都不动。') +
    '</div>';
  if (码们.length || 停们.length) {
    h += '<div class="sk-codes">' + 码们.concat(停们).map(function (码) {
      return '<span class="sk-codechip">' + esc(码) + '</span>';
    }).join('') + '</div>';
  }
  if (计.未绑定.length) {
    h += '<div class="sk-warn">这几个代号卡里引用了，但素材还没绑定 —— 不生成规则，原文保留：' +
      计.未绑定.map(function (码) { return esc(码) }).join('、') +
      '（去美化页「插入素材」绑定，或者在这条素材的关联里补上词条）</div>';
  }
  if (计.未登记.length) {
    h += '<div class="sk-warn">这几个代号卡里写了，但素材库里没有登记 —— 原文保留：' +
      计.未登记.map(function (码) { return esc(码) }).join('、') +
      '（去美化页媒体库登记一条，代号对不上就改正文）</div>';
  }
  h += '<div class="sk-bar">' +
    '<button class="run-btn" data-sk-regex="1"' + (规条 ? '' : ' disabled') +
    ' title="把这 ' + 规条 + ' 条规则写进正则页并保存（只换我们生成的那几条）">⟳ 一键更新到正则页</button>' +
    '<button class="rbtn ghost" data-sk-goto-regex="1" title="去正则页看这 ' + 规条 + ' 条规则">去正则页</button>' +
    '<span class="sk-note2">' + (规条 ? '更新后玩家那边才会把代号换成图 / 播放器' : '现在没有要生成的规则（卡里没引用已绑定的代号）') + '</span>' +
    '</div>';
  if (素材库UI.话) h += '<div class="sk-result' + (素材库UI.话坏 ? ' bad' : '') + '">' + esc(素材库UI.话) + '</div>';
  h += '</div>';

  h += 收尾;
  return h;
}

/* 提示：既说一句（右下角），也留在这块里（重绘后还看得见）。
   给了操作根就只重画那一块；没给（旧调用）仍走原来的整页 render()。 */
function 素材库提示(话, 坏, 根) {
  素材库UI.话 = String(话 || '');
  素材库UI.话坏 = !!坏;
  try { if (typeof 说一句 === 'function') 说一句(素材库UI.话) } catch (e) {}
  if (根 && 素材库重画根(根)) return;
  try { if (typeof render === 'function') render() } catch (e) {}
}
function 素材库写清单(新清单, 成, 败, 重放) {
  try {
    var p = 媒体库写(新清单, 重放);
    if (p && p.then) {
      p.then(function (清) { if (成) 成(清) }, function (e) { if (败) 败(e) });
      return;
    }
    if (成) 成(新清单);
  } catch (e) { if (败) 败(e) }
}

/* ============================================================
   改名 —— 代号冻结（改的是 名称，服务端的 manifest 校验会管重名 / 长度）
   ============================================================ */
function 素材库保存图片显示(按钮, 根) {
  var 重置 = 按钮.hasAttribute('data-sk-image-reset');
  var 码 = 按钮.getAttribute(重置 ? 'data-sk-image-reset' : 'data-sk-image-save');
  var 盒 = 按钮.closest('details'), 清 = 素材库清单();
  if (!清 || !盒) return;
  var 显示 = null;
  if (!重置) {
    显示 = {};
    for (var 键 of ['宽', '高', '适配', '焦点X', '焦点Y']) {
      var 控件 = 盒.querySelector('[name="' + 键 + '"]');
      if (!控件 || !控件.reportValidity()) return;
      显示[键] = 键 === '适配' ? 控件.value : (控件.value === '' ? null : Number(控件.value));
    }
  }
  var 补 = {图片显示:显示};
  var r = 素材库api().改媒体(清, 码, 补, {现在:Date.now()});
  if (!r.ok) { 素材库提示(r.错误.join('；'), true, 根); return; }
  按钮.disabled = true;
  素材库写清单(r.清单, function () {
    素材库提示(码 + (重置 ? ' 已恢复默认显示' : ' 已保存图片显示'), false, 根);
  }, function (错) {
    按钮.disabled = false;
    素材库提示('未保存：' + String(错.message || 错), true, 根);
  }, function (最新) {
    var 再 = 素材库api().改媒体(最新, 码, 补, {现在:Date.now()});
    if (!再.ok) throw new Error((再.错误 || []).join('；'));
    return 再.清单;
  });
}
function 素材库改名(码, 根) {
  var api = 素材库api();
  var 清 = 素材库清单();
  if (!api || !清) { 素材库提示('素材库还没读出来，先点「读取素材库」', true, 根); return }
  var 条 = api.查媒体(清, 码);
  if (!条) { 素材库提示('没有这条素材：' + 码, true, 根); return }
  var 收 = function (新名) {
    if (新名 === null || 新名 === undefined) return;
    新名 = String(新名).trim();
    if (!新名 || 新名 === 条.名称) return;
    var 补 = { 名称: 新名 };
    var r = api.改媒体(清, 码, 补, { 现在: Date.now() });
    if (!r.ok) { 素材库提示('没改成：' + (r.错误 || []).join('；'), true, 根); return }
    素材库写清单(r.清单, function () {
      素材库提示('已改名：' + 码 + '「' + 条.名称 + '」→「' + 新名 + '」（代号没变）', false, 根);
    },      function (e) { 素材库提示('没存进素材库：' + ((e && e.message) || e), true, 根) },
    function (最新) {
      var 最条 = api.查媒体(最新, 码);
      if (!最条) {
        var 缺 = '同一素材「' + 码 + '」已在其他窗口删除；本窗口改名「' + 新名 + '」未写入。';
        if (媒体库.待保存) 媒体库.待保存.说明 = 缺;
        throw new Error(缺);
      }
      if (最条.名称 !== 条.名称) {
        var 冲 = '同一素材「' + 码 + '」的名称已在其他窗口改为「' + 最条.名称 + '」；本窗口要改为「' + 新名 + '」。已保存名未被覆盖。';
        if (媒体库.待保存) {
          媒体库.待保存.说明 = 冲;
          媒体库.待保存.冲突属性 = '名称';
          媒体库.待保存.码 = 码;
          媒体库.待保存.已保存值 = 最条.名称;
          媒体库.待保存.本次值 = 新名;
          /* 同一属性的冲突不自动重试；交给作者选「保留已保存名」或「采用我的改名」。 */
          媒体库.待保存.重放 = null;
        }
        throw new Error(冲);
      }
      var 再 = api.改媒体(最新, 码, 补, { 现在: Date.now() });
      if (!再.ok) throw new Error((再.错误 || []).join('；'));
      return 再.清单;
    });
  };
  if (typeof 弹输入 === 'function') {
    弹输入({ 标题: '给 ' + 码 + ' 改个名字', 说明: '代号 ' + 码 + ' 冻结不变 —— 正文里写的代号不用改。名字会变成用途名（' + 条.用途 + ' 会跟着换）。', 值: 条.名称, 确定: '改名' }).then(收);
    return;
  }
  /* 没有对话框（旧环境 / 测试桩）时不要静默失败 —— 说出来 */
  素材库提示('这个环境没有 弹输入()，改不了名字', true, 根);
}

/* ============================================================
   换文件 —— 代号冻结；上传走 STORE.uploadMedia（和媒体库同一个口）
   ------------------------------------------------------------
   换完只改 manifest 里的 文件 / 体积 / 类型 / 原始文件名：
   代号、名称、用途、关联、触发全都不动，所以正文和正则都不用改，
   只要点一次「一键更新到正则页」把落点刷成新文件名。
   ============================================================ */
function 素材库换文件(码, 根) {
  var api = 素材库api();
  var 清 = 素材库清单();
  if (!api || !清) { 素材库提示('素材库还没读出来，先点「读取素材库」', true, 根); return }
  var 条 = api.查媒体(清, 码);
  if (!条) { 素材库提示('没有这条素材：' + 码, true, 根); return }
  if (typeof STORE === 'undefined' || !STORE || typeof STORE.uploadMedia !== 'function') {
    素材库提示('这个环境不能上传文件（STORE 没挂）', true, 根); return;
  }
  var 轨 = String(条.轨道 || '');
  var 收 = 轨 === 'video' ? 'video/*' : ((轨 === 'bgm' || 轨 === 'amb' || 轨 === 'sfx' || 轨 === 'voice') ? 'audio/*' : 'image/*');
  /* 取文件框：先问 getElementById（真浏览器里第二次点就是同一个框，
     测试桩里它也能拿到同一个元素），没有才建 —— 每次点都新建会在
     document.body 里堆一摞看不见的 input。 */
  var 框 = null;
  try { 框 = document.getElementById('sk-file-input') } catch (e0) {}
  if (!框) {
    框 = document.createElement('input');
    框.type = 'file'; 框.id = 'sk-file-input'; 框.style.display = 'none';
    try { document.body.appendChild(框) } catch (e1) {}
  }
  框.accept = 收;
  框.value = '';
  框.onchange = function () {
    var f = 框.files && 框.files[0];
    if (!f) return;
    素材库提示('正在上传「' + String(f.name || '') + '」…', false, 根);
    STORE.uploadMedia(f, String(f.name || '素材').replace(/\.[a-z0-9]+$/i, '')).then(function (d) {
      var 新路 = (d && d.path) ? String(d.path) : '';
      if (!新路) { 素材库提示('上传没返回文件路径', true, 根); return }
      var 补 = { 文件: 新路, 类型: 'file', 体积: (d && d.bytes) || 0, 原始文件名: String(f.name || '') };
      var r = api.改媒体(清, 码, 补, { 现在: Date.now() });
      if (!r.ok) { 素材库提示('换文件没成：' + (r.错误 || []).join('；'), true, 根); return }
      素材库写清单(r.清单, function () {
        素材库提示('已换文件：' + 码 + '「' + 条.名称 + '」→ ' + 新路 + '（代号没变；记得点「一键更新到正则页」刷新落点）', false, 根);
      }, function (e) { 素材库提示('没存进素材库：' + ((e && e.message) || e), true, 根) },
    function (最新) {
      var 再 = api.改媒体(最新, 码, 补, { 现在: Date.now() });
      if (!再.ok) throw new Error((再.错误 || []).join('；'));
      return 再.清单;
    });
    }).catch(function (e) { 素材库提示('上传失败：' + ((e && e.message) || e), true, 根) });
    框.value = '';
  };
  try { 框.click() } catch (e) { 素材库提示('打不开选文件框：' + ((e && e.message) || e), true, 根) }
}

/* ============================================================
   解绑 —— 只清 manifest 的「关联」，素材本身还在库里（回到未绑定）
   ============================================================ */
function 素材库解绑(码, 根) {
  var api = 素材库api();
  var 清 = 素材库清单();
  if (!api || !清) { 素材库提示('素材库还没读出来，先点「读取素材库」', true, 根); return }
  var 条 = api.查媒体(清, 码);
  if (!条) { 素材库提示('没有这条素材：' + 码, true, 根); return }
  /* 解绑只删 manifest 的「关联」—— **卡内素材词条不删**（设计 §二.2 / task-18）。
     提示里点名那条词条，作者想删的时候知道去设定库删哪一条。 */
  var 词题 = '';
  try { 词题 = (typeof 素材词条 !== 'undefined' && 素材词条) ? 素材词条.用途名(条) : '' } catch (e) { 词题 = '' }
  var 词尾 = 词题
    ? '；卡内「素材词条」' + 词题 + ' 保留（解绑只删关联，要删请到设定库手动删）'
    : '；卡内「素材词条」保留（解绑只删关联，要删请到设定库手动删）';
  var 真的解 = function () {
    var 补 = { 关联: [] };
    var r = api.改媒体(清, 码, 补, { 现在: Date.now() });
    if (!r.ok) { 素材库提示('没解绑成：' + (r.错误 || []).join('；'), true, 根); return }
    素材库写清单(r.清单, function () {
      素材库提示('已解绑 ' + 码 + '「' + 条.名称 + '」' + (条.关联.length ? '（原关联：' + 条.关联.join('、') + '）' : '') +
        ' —— 它回到「未绑定」，素材还在库里；卡里的引用会原样保留（不再生成规则）' + 词尾, false, 根);
    }, function (e) { 素材库提示('没存进素材库：' + ((e && e.message) || e), true, 根) },
    function (最新) {
      var 再 = api.改媒体(最新, 码, 补, { 现在: Date.now() });
      if (!再.ok) throw new Error((再.错误 || []).join('；'));
      return 再.清单;
    });
  };
  if (typeof 开时间框 === 'function' && 条.关联 && 条.关联.length) {
    开时间框({
      题: '把 ' + 码 + '「' + 条.名称 + '」解绑？',
      说明: '它会从「已绑定」回到「未绑定」，素材本身不删。卡里正文写了 ' + 码 + ' 的地方会原样保留代号（不再生成正则）。' +
        ' 卡内的「素材词条」不会被删 —— 解绑只删关联，要删请到设定库手动删。要重新绑回去，去美化页「插入素材」。',
      按钮: [{ 文: '取消' }, { 文: '解绑', 主: true, 做: 真的解 }]
    });
    return;
  }
  真的解();
}

/* ============================================================
   一键更新到正则页
   ------------------------------------------------------------
   ① 先确保正则页已经从磁盘读回来 —— 没读回来就保存 = 把卡里的正则清空
      （saveRegex 自己也有这道护栏，这里先等一下，别让作者白点）；
   ② 只换我们生成的 mdc-* / mstop-*，别人的规则一条不动；
   ③ 存完说清「加了几条、删了几条」—— 不然作者不知道有没有生效。
   ============================================================ */
function 素材库更新正则(完成, 根) {
  var api = 素材库api();
  var 清 = 素材库清单();
  var 完 = function (成) { if (typeof 完成 === 'function') 完成(成) };
  if (!api || !清) { 素材库提示('素材库还没读出来，先点「读取素材库」', true, 根); 完(false); return }
  var 工程 = STORE.project, 仓 = STORE.vault, 模板 = globalThis.CARDINFO?.制作区;
  function 同工程() { return STORE.project === 工程 && STORE.vault === 仓; }
  function 存(回执) {
    if (!同工程()) { 完(false); return; }
    if (回执?.ok === false || !STORE.live || !STORE.正则已读回来 || typeof STORE.saveRegex !== 'function') {
      素材库提示('正则未读回或未连接工程，未更新。', true, 根); 完(false); return;
    }
    var 冻因 = globalThis.制作区?.冻结原因?.();
    if (冻因 || globalThis.CARDINFO?.制作区 !== 模板 || 素材库清单() !== 清) {
      素材库提示(冻因 || '模板或素材已变化，请重新更新。', true, 根); 完(false); return;
    }
    var 计 = 素材库该生成(清);
    if (!(计.规则 || []).length) {
      素材库提示('没有要生成的规则：卡里还没有引用「已绑定」的代号（未绑定 / 未登记的原样保留）', true, 根); 完(false); return;
    }
    var 旧 = (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) ? REGEX_RULES : [];
    var 并 = 素材库并正则(旧, 计.规则);
    try { REGEX_RULES = 并.规则 } catch (e) { 素材库提示('正则表换不上：' + ((e && e.message) || e), true, 根); 完(false); return }
    var 提交内容 = JSON.stringify(并.规则);
    function 失败(因) {
      if (同工程()) {
        if (REGEX_RULES === 并.规则 && JSON.stringify(REGEX_RULES) === 提交内容) REGEX_RULES = 旧;
        素材库提示('正则没存上：' + 因, true, 根);
      }
      完(false);
    }
    var p;
    try { p = STORE.saveRegex(); } catch (e) { 失败(e.message || e); return; }
    Promise.resolve(p).then(function (d) {
      if (!同工程()) { 完(false); return; }
      if (!d || d.ok !== true || d.local) { 失败(d?.因为 || '服务端未确认'); return; }
      素材库提示('已更新到正则页：加 ' + 并.加过 + ' 条、换掉旧的 ' + 并.删过 + ' 条（' +
        (计.代号们 || []).concat(计.停止码们 || []).join(' ') + '）', false, 根);
      完(true);
    }).catch(function (e3) {
      失败((e3 && e3.message) || e3);
    });
  };
  /* 还没读回来 → 先读一次（读失败也别硬存：saveRegex 会拦住并说明原因） */
  if (typeof STORE !== 'undefined' && STORE && !STORE.正则已读回来 && typeof STORE.loadRegex === 'function') {
    Promise.resolve(STORE.loadRegex()).then(存, function () { 完(false); });
    return;
  }
  存();
}

/* ---- 重新读：清掉内存那份，让 媒体库读() 真去问一次 ---- */
function 素材库重读(根) {
  var 库 = 素材库库();
  if (!库) { 素材库提示('媒体库状态没挂上', true, 根); return }
  库.清单 = null; 库.读错 = ''; 库.已试 = false; 库.读中 = false;
  if (typeof 媒体库读 === 'function') {
    var p = 媒体库读();
    if (p && p.then) p.then(function () { if (根 && 根.isConnected !== false) 素材库重画根(根) }, function () {});
  }
  else { try { render() } catch (e) {} }
}

/* 同一素材的名称已被另一窗口改过：不自动覆盖，让作者二选一。 */
function 素材库保留已保存名(根) {
  var 待 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.待保存 : null;
  var 名 = 待 && 待.已保存值;
  try { if (typeof 媒体库 !== 'undefined' && 媒体库) 媒体库.待保存 = null } catch (e) {}
  var 重读 = (typeof 媒体库重新读 === 'function') ? 媒体库重新读() : null;
  Promise.resolve(重读).then(function () {
    素材库提示(名 ? ('已保留另一窗口保存的名字「' + 名 + '」，本窗口这次改名未写入。') : '已保留已保存值，本窗口这次改名未写入。', false, 根);
  }, function () {
    素材库提示(名 ? ('已保留另一窗口保存的名字「' + 名 + '」，本窗口这次改名未写入。') : '已保留已保存值，本窗口这次改名未写入。', false, 根);
  });
}
function 素材库采用我的改名(根) {
  var 待 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.待保存 : null;
  var api = 素材库api();
  if (!待 || 待.冲突属性 !== '名称' || !待.码 || !待.本次值) { 素材库提示('没有可采用的同名改名', true, 根); return }
  if (!api) { 素材库提示('媒体清单.js 没加载，采用不了这次改名', true, 根); return }
  Promise.resolve(typeof 媒体库重新读 === 'function' ? 媒体库重新读() : null).then(function (最新) {
    if (!最新) throw new Error('素材库还没读出来，请重新读取后重试');
    var r = api.改媒体(最新, 待.码, { 名称: 待.本次值 }, { 现在: Date.now() });
    if (!r.ok) throw new Error((r.错误 || []).join('；'));
    return Promise.resolve(媒体库写(r.清单)).then(function () {
      if (typeof 媒体库 !== 'undefined' && 媒体库) 媒体库.待保存 = null;
      素材库提示('已采用本窗口的改名「' + 待.本次值 + '」。', false, 根);
    });
  }).catch(function (e) {
    var 话 = String((e && e.message) || e);
    if (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.待保存) {
      媒体库.待保存.说明 = 话;
      媒体库.待保存.冲突属性 = '名称';
      媒体库.待保存.码 = 待.码;
      媒体库.待保存.本次值 = 待.本次值;
      媒体库.待保存.重放 = null;
      try {
        var 查 = 媒体库.清单 ? api.查媒体(媒体库.清单, 待.码) : null;
        if (查) 媒体库.待保存.已保存值 = 查.名称;
      } catch (e2) {}
    }
    素材库提示('没采用成：' + 话, true, 根);
  });
}

/* ============================================================
   内置素材入口（K3 统一素材选择组件）
   ------------------------------------------------------------
   K3 组件只负责选内置/上传、保存到工程素材库；这里把它挂到
   实际作者工作台「素材库」页。保存成功后组件自己会走
   STORE.保存作者素材 → 媒体库重新读()，本页按现有重画逻辑刷新。
   ============================================================ */
var 素材库内置选 = null, 素材库内置挂 = null, 素材库内置根 = null;
function 素材库打开内置选材(根) {
  if (typeof window.创建内置素材选择器 !== 'function') {
    素材库提示('内置素材选择器还没加载，请刷新工作台后重试。', true, 根);
    return;
  }
  if (!window.STORE || typeof window.STORE.保存作者素材 !== 'function') {
    素材库提示('当前工作台没有素材保存接口，请先打开一个作者工程。', true, 根);
    return;
  }
  素材库内置根 = 根;
  if (!素材库内置选) {
    素材库内置挂 = document.createElement('div');
    素材库内置挂.hidden = true;
    document.body.appendChild(素材库内置挂);
    素材库内置选 = window.创建内置素材选择器(素材库内置挂, {
      store: window.STORE,
      use: 'background',
      allowCategorySwitch: true,
      onBind: function (条) {
        var 名 = (条 && (条.名称 || 条.code)) || '素材';
        素材库提示('已加入素材库：' + 名 + (条 && 条.code ? '（' + 条.code + '）' : '') + '。可用行内「绑定到词条…」继续绑定。', false, 素材库内置根);
      }
    });
    素材库内置选.trigger.style.display = 'none';
  }
  素材库内置选.open();
}

function 素材库人物包(人物ID) {
  var 工程 = STORE.project, 仓 = STORE.vault;
  if (!STORE.live || !工程 || !仓 || document.querySelector('dialog[data-studio-person-pack]')) return;
  var 原焦点 = document.activeElement;
  var 框 = document.createElement('dialog');
  框.className = 'studio-surface studio-surface--form';
  框.setAttribute('data-studio-person-pack', '');
  框.setAttribute('aria-labelledby', 'studio-person-pack-title');
  框.innerHTML = '<header class="studio-surface__head">' +
    '<h2 class="studio-surface__title" id="studio-person-pack-title">人物素材包</h2>' +
    '<form method="dialog"><button type="submit" class="studio-control studio-control--close" ' +
    'aria-label="关闭人物素材包" data-pack-close autofocus>关闭</button></form></header>' +
    '<div class="studio-surface__body"><fieldset class="studio-fields" aria-busy="true" disabled>' +
    '<label class="studio-field-label">本卡人物 <select class="studio-field" data-pack-person>' +
    '<option value="">正在读取人物…</option></select></label>' +
    '<div class="studio-pack__directions">' +
    '<section class="studio-pack__direction"><h3>收录到素材库</h3>' +
    '<p>收录已登记的本地立绘和有明确归属的其他图片。</p>' +
    '<button type="button" class="studio-control" data-pack-store>收录此人的本卡图片</button></section>' +
    '<section class="studio-pack__direction"><h3>从素材库绑定</h3>' +
    '<label class="studio-field-label">素材包 <select class="studio-field" data-pack-source ' +
    'aria-describedby="studio-person-pack-source"><option value="">正在读取素材包…</option></select></label>' +
    '<p class="studio-pack__selected" id="studio-person-pack-source" data-pack-selected></p>' +
    '<button type="button" class="studio-control studio-control--primary" data-pack-use>绑定到本卡人物</button>' +
    '</section></div></fieldset></div>' +
    '<p class="studio-surface__status" data-pack-status role="status" aria-live="polite" aria-atomic="true"></p>';
  var 取 = function (键) { return 框.querySelector('[data-pack-' + 键 + ']'); };
  var 人物 = 取('person'), 来源 = 取('source'), 状态 = 取('status'), 控件 = 框.querySelector('fieldset');
  var 数据, 保存中 = false;
  function 在本卡() { return 框.open && STORE.project === 工程 && STORE.vault === 仓 }
  function 选项(值, 名) { return new Option(名, 值) }
  function 更新按钮() {
    取('store').disabled = !人物.value;
    取('use').disabled = !人物.value || !来源.value;
    var 选中说明 = 来源.value ? 来源.selectedOptions[0].textContent : '';
    来源.title = 选中说明;
    var 包 = (数据?.人物素材包 || []).find(function (项) { return 项.id === 来源.value });
    取('selected').textContent = 包 && 人物.value
      ? (包.作品 || 包.来源 || '素材库') + ' · ' + 包.名称 + ' → ' + 人物.selectedOptions[0].textContent + ' · ' + 包.成员.length + ' 张'
      : 选中说明;
  }
  function 设状态(话, 出错) {
    状态.dataset.tone = 出错 ? 'error' : '';
    状态.textContent = 话;
  }
  function 设忙(值) {
    控件.disabled = 值;
    控件.setAttribute('aria-busy', String(值));
  }
  async function 读取(保留人物, 保留包) {
    var 回 = await STORE.读取作者素材分类();
    if (!在本卡()) return;
    数据 = 回;
    人物.replaceChildren(选项('', '选择本卡人物'), ...(回.本卡人物 || []).map(function (项) { return 选项(项.id, 项.title + '（' + 项.short + '）') }));
    来源.replaceChildren(选项('', '选择人物素材包'), ...(回.人物素材包 || []).map(function (包) {
      return 选项(包.id, 包.名称 + ' · ' + (包.作品 || 包.来源) + ' · ' + 包.成员.length + ' 张');
    }));
    人物.value = 保留人物 || '';
    来源.value = 保留包 || '';
    更新按钮();
  }
  async function 操作(动作) {
    if (!在本卡() || 控件.disabled) return;
    保存中 = true;
    取('close').disabled = true;
    设忙(true);
    设状态('正在保存…');
    var 选人 = 人物.value, 选包 = 来源.value;
    try {
      var 回 = await STORE.保存作者素材分类({ 动作: 动作, 人物ID: 选人, 包ID: 选包, revision: 数据.revision });
      if (!在本卡()) return;
      await 读取(选人, 回.包ID);
      if (!在本卡()) return;
      设状态(动作 === '收录人物素材包' ? '已收录 ' + 回.总数 + ' 张图片。'
        : '已绑定 ' + 回.总数 + ' 张图片，新增 ' + 回.新增 + ' 张，复用 ' + 回.复用 + ' 张。');
    } catch (错误) {
      if (!在本卡()) return;
      if (错误.冲突) await 读取(选人, 选包).catch(function () {});
      if (在本卡()) 设状态(错误.message, true);
    } finally {
      保存中 = false;
      取('close').disabled = false;
      if (在本卡()) 设忙(false);
    }
  }
  人物.onchange = 来源.onchange = 更新按钮;
  取('store').onclick = function () { 操作('收录人物素材包') };
  取('use').onclick = function () { 操作('绑定人物素材包') };
  框.addEventListener('cancel', function (事件) { if (保存中) 事件.preventDefault() });
  框.addEventListener('close', function () {
    框.remove();
    if (原焦点?.isConnected && STORE.project === 工程 && STORE.vault === 仓) 原焦点.focus({ preventScroll: true });
  }, { once: true });
  document.body.appendChild(框);
  框.showModal();
  设状态('正在读取人物和素材包…');
  读取(人物ID).then(function () {
    if (在本卡()) { 设忙(false); 设状态(''); }
  }).catch(function (错误) {
    if (在本卡()) {
      控件.setAttribute('aria-busy', 'false');
      设状态(错误.message, true);
    }
  });
}

/* ============================================================
   事件：全走委托，挂在自己的监听里（别塞进别人的 click 监听 —— E-081）
   ============================================================ */
try {
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el;
    var 操作根 = 素材库操作根(t);
    el = t.closest('[data-sk-character-pack]');
    if (el) { 素材库人物包(el.getAttribute('data-sk-character-pack')); return; }
    el = t.closest('[data-sk-public-library]');
    if (el) {
      var 公共体 = el.closest('.sk-body');
      if (!公共体) return;
      if (公共体._skPublicLibrary) {
        公共体._skPublicLibrary.面板.hidden = false;
        return;
      }
      if (typeof STORE === 'undefined' || !STORE || typeof STORE.读取作者素材分类 !== 'function' || typeof STORE.保存作者素材分类 !== 'function') {
        素材库提示('当前工作台没有作者素材分类接口，请先打开一个作者工程。', true, 操作根);
        return;
      }
      var 公共面板 = document.createElement('section');
      公共面板.className = 'sk-sec';
      公共面板.setAttribute('data-sk-public-library-panel', '1');
      var 公共顶 = document.createElement('div');
      公共顶.className = 'sk-bar';
      var 公共题 = document.createElement('b');
      公共题.textContent = '公共素材分类';
      var 公共收起 = document.createElement('button');
      公共收起.type = 'button'; 公共收起.className = 'rbtn tiny ghost';
      公共收起.setAttribute('data-sk-public-close', '1'); 公共收起.textContent = '收起';
      var 公共状态话 = document.createElement('span');
      公共状态话.className = 'sk-note2'; 公共状态话.setAttribute('role', 'status');
      公共顶.append(公共题, 公共收起, 公共状态话);
      var 公共分类列 = document.createElement('div');
      公共分类列.className = 'sk-bar';
      var 公共组 = document.createElement('div');
      var 公共新建条 = document.createElement('div');
      公共新建条.className = 'sk-bar';
      var 公共名称框 = document.createElement('input');
      公共名称框.className = 'apf-in'; 公共名称框.placeholder = '新分类名称';
      公共名称框.setAttribute('aria-label', '新分类名称');
      var 公共新建钮 = document.createElement('button');
      公共新建钮.type = 'button'; 公共新建钮.className = 'rbtn';
      公共新建钮.setAttribute('data-sk-public-create', '1'); 公共新建钮.textContent = '新增分类';
      公共新建条.append(公共名称框, 公共新建钮);
      公共面板.append(公共顶, 公共分类列, 公共组, 公共新建条);
      var 公共入口条 = el.closest('.sk-bar');
      公共体.insertBefore(公共面板, 公共入口条 ? 公共入口条.nextSibling : null);
      var 公共状态 = {
        面板: 公共面板, revision: 0, 分类: [], 素材: [], 推荐本卡: false,
        所选: '', 忙: false
      };
      公共体._skPublicLibrary = 公共状态;
      function 公共错误(e) {
        return String((e && (e.message || e.error || e.错误 || e.因为)) || e || '未知错误');
      }
      公共状态.提示 = function (话, 坏) {
        公共状态话.textContent = String(话 || '');
        公共状态话.className = 坏 ? 'sk-err' : 'sk-note2';
      };
      公共状态.分类ID = function (条) { return String((条 && 条.id) || ''); };
      公共状态.素材组 = function (条) {
        return String((条 && (条.分类ID ?? 条.分类id ?? 条.分类Id ?? 条.分类)) || '');
      };
      公共状态.素材名 = function (条) {
        if (typeof 条 === 'string') return 条;
        return String((条 && (条.名称 || 条.标题 || 条.name || 条.code || 条.文件)) || '未命名素材');
      };
      公共状态.采用 = function (d) {
        if (!d || typeof d !== 'object' || d.ok === false) throw new Error(公共错误(d) || '读取分类失败');
        公共状态.revision = d.revision;
        公共状态.分类 = Array.isArray(d.分类) ? d.分类 : [];
        公共状态.素材 = Array.isArray(d.素材) ? d.素材 : [];
        公共状态.推荐本卡 = !!d.推荐本卡;
        var 还有 = 公共状态.分类.some(function (c) { return 公共状态.分类ID(c) === 公共状态.所选; });
        if (!还有) 公共状态.所选 = 公共状态.分类.length ? 公共状态.分类ID(公共状态.分类[0]) : '';
      };
      公共状态.画 = function () {
        公共分类列.replaceChildren();
        if (!公共状态.分类.length) {
          var 空类 = document.createElement('span');
          空类.className = 'sk-empty'; 空类.textContent = '还没有分类，可在下方新增。';
          公共分类列.appendChild(空类);
        }
        公共状态.分类.forEach(function (c) {
          var id = 公共状态.分类ID(c);
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'rbtn tiny' + (id === 公共状态.所选 ? '' : ' ghost');
          b.setAttribute('data-sk-public-category', id);
          b.setAttribute('aria-pressed', id === 公共状态.所选 ? 'true' : 'false');
          b.textContent = String((c && c.名称) || '未命名分类');
          b.disabled = 公共状态.忙;
          公共分类列.appendChild(b);
        });
        公共组.replaceChildren();
        var 所选类 = 公共状态.分类.find(function (c) { return 公共状态.分类ID(c) === 公共状态.所选; });
        if (所选类) {
          var 组题 = document.createElement('div');
          组题.className = 'sk-bar';
          var 组名 = document.createElement('b');
          组名.textContent = String(所选类.名称 || '未命名分类');
          组题.appendChild(组名);
          if (公共状态.推荐本卡) {
            var 全加 = document.createElement('button');
            全加.type = 'button'; 全加.className = 'rbtn';
            全加.setAttribute('data-sk-public-add-all', '1'); 全加.textContent = '全部加入本卡';
            全加.disabled = 公共状态.忙;
            组题.appendChild(全加);
          }
          公共组.appendChild(组题);
          var 素材按id = {};
          公共状态.素材.forEach(function (m) {
            if (m && m.id !== undefined && m.id !== null) 素材按id[String(m.id)] = m;
          });
          var 组素材 = (Array.isArray(所选类.成员) ? 所选类.成员 : []).map(function (id) {
            return 素材按id[String(id)];
          }).filter(function (m) { return !!m; });
          if (!组素材.length) {
            var 空素材 = document.createElement('div');
            空素材.className = 'sk-empty'; 空素材.textContent = '这个分类里还没有素材。';
            公共组.appendChild(空素材);
          } else {
            var 列表 = document.createElement('ul');
            列表.setAttribute('data-sk-public-materials', '1');
            组素材.forEach(function (m) {
              var li = document.createElement('li');
              li.textContent = 公共状态.素材名(m);
              列表.appendChild(li);
            });
            公共组.appendChild(列表);
          }
        }
        公共名称框.disabled = 公共状态.忙;
        公共新建钮.disabled = 公共状态.忙;
      };
      公共状态.完成 = function () {
        公共状态.忙 = false; el.disabled = false; 公共状态.画();
      };
      公共状态.读取 = function () {
        if (公共状态.忙) return;
        公共状态.忙 = true; el.disabled = true; 公共状态.提示('正在读取公共素材分类…'); 公共状态.画();
        Promise.resolve().then(function () { return STORE.读取作者素材分类(); }).then(function (d) {
          公共状态.采用(d); 公共状态.提示('浏览不会改卡。');
        }).catch(function (e) {
          公共状态.提示('读取失败：' + 公共错误(e), true);
        }).finally(公共状态.完成);
      };
      公共状态.保存 = function (参数, 成功话, 新名) {
        if (公共状态.忙) return;
        公共状态.忙 = true; el.disabled = true; 公共状态.提示('正在保存…'); 公共状态.画();
        var 回执 = null;
        Promise.resolve().then(function () { return STORE.保存作者素材分类(参数); }).then(function (r) {
          if (r && r.ok === false) throw new Error(公共错误(r));
          回执 = r || {};
          return STORE.读取作者素材分类();
        }).then(function (d) {
          公共状态.采用(d);
          var 新分类ID = 回执 && 回执.分类ID !== undefined && 回执.分类ID !== null ? String(回执.分类ID) : '';
          if (新名 && 新分类ID) {
            var 新建 = 公共状态.分类.find(function (c) { return 公共状态.分类ID(c) === 新分类ID; });
            if (新建) 公共状态.所选 = 新分类ID;
          }
          if (参数.动作 !== '一键全部添加到本卡') { 公共状态.提示(成功话); return; }
          var 新增 = Math.max(0, Number(回执.新增) || 0);
          var 复用 = Math.max(0, Number(回执.复用) || 0);
          var 失败 = Math.max(0, Number(回执.失败) || 0);
          var 计数话 = '新增 ' + 新增 + ' 个、复用 ' + 复用 + ' 个、失败 ' + 失败 + ' 个';
          if (失败 > 0 || 回执.全部完成 === false) {
            var 明细 = Array.isArray(回执.明细) ? 回执.明细 : [];
            var 首个失败 = 明细.find(function (x) { return x && x.状态 === '失败'; });
            var 首错话 = '';
            if (首个失败) {
              首错话 = '；首个失败：' + String(首个失败.id || '未命名素材') +
                (首个失败.错误 ? '（' + String(首个失败.错误) + '）' : '');
            }
            公共状态.提示('未全部完成：' + 计数话 + 首错话 + '。已完成的新增/复用素材已保留。', true);
          } else {
            公共状态.提示('已完成：' + 计数话 + '。');
          }
        }).catch(function (e) {
          公共状态.提示('操作失败：' + 公共错误(e), true);
        }).finally(公共状态.完成);
      };
      公共面板.addEventListener('click', function (e2) {
        var x = e2.target && e2.target.closest ? e2.target : null;
        if (!x) return;
        var 收起钮 = x.closest('[data-sk-public-close]');
        if (收起钮) { 公共面板.hidden = true; return; }
        if (公共状态.忙) return;
        var 类钮 = x.closest('[data-sk-public-category]');
        if (类钮) {
          公共状态.所选 = 类钮.getAttribute('data-sk-public-category') || '';
          公共状态.提示(''); 公共状态.画(); return;
        }
        if (x.closest('[data-sk-public-create]')) {
          var 名称 = String(公共名称框.value || '').trim();
          if (!名称) { 公共状态.提示('请先填写分类名称。', true); return; }
          if (公共状态.分类.some(function (c) { return String(c.名称 || '') === 名称; })) {
            公共状态.提示('已经有同名分类。', true); return;
          }
          公共名称框.value = '';
          公共状态.保存({ 动作: '保存分类', 名称: 名称, revision: 公共状态.revision }, '已新增分类。', 名称);
          return;
        }
        if (x.closest('[data-sk-public-add-all]')) {
          if (!公共状态.推荐本卡 || !公共状态.所选) return;
          公共状态.保存({ 动作: '一键全部添加到本卡', 分类ID: 公共状态.所选, revision: 公共状态.revision }, '已把所选分类的全部素材加入本卡。');
        }
      });
      公共状态.读取();
      return;
    }
    el = t.closest('[data-sk-native-videos]');
    if (el) {
      var body = el.closest('.sk-body');
      var status = body.querySelector('[data-sk-native-videos-status]');
      var list = body.querySelector('[data-sk-native-videos-list]');
      el.disabled = true;
      fetch('/api/asset-videos').then(function (response) { return response.json(); }).then(function (data) {
        if (!data.ok) throw Error(data.error || '读取视频失败');
        list.replaceChildren();
        for (const video of data.items) {
          const item = document.createElement('li');
          const reference = document.createElement('code');
          reference.textContent = video.reference;
          item.append(video.name + ' ', reference);
          list.append(item);
        }
        list.hidden = !data.items.length;
        status.textContent = data.items.length ? data.items.length + ' 个视频' : '当前工程尚无角色库视频';
      }).catch(function (error) { status.textContent = error.message; }).finally(function () { el.disabled = false; });
      return;
    }
    el = t.closest('[data-sk-copy]');
    if (el) {
      var 码 = el.getAttribute('data-sk-copy');
      if (typeof 媒体库复制 === 'function') 媒体库复制(码); else 素材库提示('代号：' + 码, false, 操作根);
      return;
    }
    el = t.closest('[data-sk-image-save],[data-sk-image-reset]');
    if (el) { 素材库保存图片显示(el, 操作根); return; }
    el = t.closest('[data-sk-play]');
    if (el) {
      var 码2 = el.getAttribute('data-sk-play');
      if (typeof 媒体库预览 === 'function') 媒体库预览(码2);
      else 素材库提示('这个环境没有预览（媒体库预览 没加载）', true, 操作根);
      return;
    }
    el = t.closest('[data-sk-rename]');
    if (el) { 素材库改名(el.getAttribute('data-sk-rename'), 操作根); return; }
    el = t.closest('[data-sk-replace]');
    if (el) { 素材库换文件(el.getAttribute('data-sk-replace'), 操作根); return; }
    el = t.closest('[data-sk-unbind]');
    if (el) { 素材库解绑(el.getAttribute('data-sk-unbind'), 操作根); return; }
    el = t.closest('[data-sk-del]');
    if (el) {
      var 码3 = el.getAttribute('data-sk-del');
      if (typeof 媒体库删 === 'function') 媒体库删(码3);
      else 素材库提示('这个环境删不了（媒体库删 没加载）', true, 操作根);
      return;
    }
    el = t.closest('[data-sk-regex]');
    if (el) {
      /* 制作区（task-20）：模板没确定 → 不生成正则；按钮留着，点了说清原因（别静默） */
      var 制冻 = '';
      try { if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') 制冻 = 制作区.冻结原因(); } catch (e) {}
      if (制冻) { 素材库提示('先定模板：' + 制冻, true, 操作根); return }
      素材库更新正则(undefined, 操作根); return;
    }
    el = t.closest('[data-sk-retry-pending]');
    if (el) {
      if (typeof 媒体库重试待保存 === 'function') 媒体库重试待保存();
      else 素材库提示('这个环境不能重试待保存改动', true, 操作根);
      return;
    }
    el = t.closest('[data-sk-drop-pending]');
    if (el) {
      try { if (typeof 媒体库 !== 'undefined' && 媒体库) 媒体库.待保存 = null } catch (e) {}
      素材库提示('已放弃待保存的素材库改动', false, 操作根);
      return;
    }
    el = t.closest('[data-sk-keep-saved]');
    if (el) { 素材库保留已保存名(操作根); return; }
    el = t.closest('[data-sk-use-mine]');
    if (el) { 素材库采用我的改名(操作根); return; }
    el = t.closest('[data-sk-reload]');
    if (el) { 素材库重读(操作根); return; }
    el = t.closest('[data-sk-builtin]');
    if (el) { 素材库打开内置选材(操作根); return; }

    el = t.closest('[data-sk-goto-upload]');
    if (el) { 切页('apps'); return; }
    el = t.closest('[data-sk-goto-regex]');
    if (el) { 切页('regex'); return; }
  });
  /* 行内绑定（未绑定的行上那个下拉）：选词条 → 绑定 + 生成素材词条。
     下拉选完清回占位项，作者能看出「刚才那一下已经生效」。 */
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    var 码 = t.getAttribute('data-sk-bind');
    if (!码) return;
    var 操作根 = 素材库操作根(t);
    var 标题 = String(t.value || '');
    t.value = '';
    if (!标题) return;
    if (typeof 媒体库行内绑定 === 'function') 媒体库行内绑定(码, 标题);
    else 素材库提示('这个环境绑不了（媒体库行内绑定 没加载）', true, 操作根);
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute || !t.getAttribute('data-sk-search')) return;
    var 根 = 素材库操作根(t);
    if (!根) return;
    var 值 = String(t.value || '');
    if (素材库是抽屉根(根)) 素材库UI.抽屉搜索 = 值;
    else 素材库UI.搜索 = 值;
    if (素材库重画根(根, true)) return;
    /* 桩 / 旧环境里换不了这块：退回整页重画，但仍按这块的值恢复焦点。 */
    if (typeof render === 'function') {
      render();
      try {
        var 框 = document.querySelector('[data-sk-search]');
        if (框) { 框.focus(); if (typeof 框.setSelectionRange === 'function') 框.setSelectionRange(999, 999) }
      } catch (e) {}
    }
  });
} catch (e) {}
