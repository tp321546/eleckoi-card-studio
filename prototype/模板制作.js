/* ============================================================
   模板制作.js · 「🧩 模板制作」页（2026-10-19）
   ------------------------------------------------------------
   位置：页面标签「外观」右边、「工程备份」左边（mode = tplmake）。
   galgame 卡：五块模板区。
   普通卡：状态栏参数编辑（真源 CARDINFO.制作区，复用「美化 → 制作区」的 状态栏字段 /
           改参数 / 套用确定；不新增模式选择或正文输入，不跳页）。
           模板库：存入作者库 / 导入 / 导出 / 应用到当前卡；保存与导入不改卡，
           只有应用才写 CARDINFO.模板制作.模板们['normal-say'] 随卡快照。
           导出格式 eleckoi.tpl-make v1，显式 模式=normal、id=normal-say。
   宝可梦卡：独立前端（模板库「宝可梦·旅途与对战」），本页不接管、不改战斗模组，
           也不能套用普通卡模板。

   五块模板区（和「美化 → 前端 → 套装预览」是同一套面板）：
     ① 设置菜单（gal-settings，扩展面板，层级 20）
     ② CG 图鉴库（gal-cgdex，扩展面板，层级 10）
     ③ 状态栏 HUD（gal-hud，内建）
     ④ 选项块（gal-choice，内建）
     ⑤ 场景切换（gal-scene，内建）
   每块都给：⬆ 导入模板 / ✓ 装载该模板 / ⬇ 导出模板 / 实时预览 / 参数设置 /
   素材（＋插入 / 📚绑定）/ BGM·音效选择 / 接口声明（变量·正则·媒体·格式词条）。
   数据存在 CARDINFO.模板制作（卡里），同时镜像进 套装库（美化页读的就是它）；
   页面只是「模板参数」，装载后才写进卡的应用页 / 词条 / 变量。
   ============================================================ */
(function () {
  'use strict';
  var C = String.fromCharCode(10);
  var 数据键 = '模板制作';
  var 模板导入中 = false;

  function 逃(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;'));
    });
  }
  /* 字段帮助统一走可聚焦、可触摸的 ?：真 button + data-exp，
     复用 app.js 的展开 / Esc 收起 / 重绘后焦点恢复；不再用只靠
     title 悬停的 span.q（键盘与触屏都够不到）。 */
  function 问号(s, 键) {
    var 文 = String(s == null ? '' : s);
    if (!文) return '';
    var k = 't:tplhelp:' + String(键 || 文);
    var 开 = false;
    try { 开 = !!(typeof STATE !== 'undefined' && STATE && (STATE.explainAll || (STATE.explainOne && STATE.explainOne[k]))); } catch (e) { 开 = false; }
    var h = '<button type="button" class="qmark" data-exp="' + 逃(k) + '" title="' + 逃(文) + '" aria-label="说明"' +
      (开 ? ' aria-expanded="true"' : ' aria-expanded="false"') + '>?</button>';
    if (开) h += '<div class="expbox" data-exp-box="' + 逃(k) + '" tabindex="-1">' + 逃(文) + '</div>';
    return h;
  }
  function 说(话) { try { if (typeof 说一句 === 'function') 说一句(话) } catch (e) {} }
  /* ============================================================
     操作根（T25 库抽屉作用域）
     ------------------------------------------------------------
     同一份 画页面HTML() 会同时画在 #tplmake 和顶栏「模板库」抽屉里。
     参数 / 普通卡保存 / 导入这些控件在两边同名，不能再 document.querySelector
     抓「第一份」——那样会操作另一块面板，刷新也会把主编辑区重画掉。
     事件里先取自己这块根，再在根里查控件、只重画这一块。
     ============================================================ */
  var 模板抽屉标记 = 'data-tpl-drawer';
  function 模板操作根(节点) {
    try {
      if (!节点 || !节点.closest) return null;
      return 节点.closest('[data-tpl-drawer]') || 节点.closest('#tplmake') || null;
    } catch (e) { return null }
  }
  function 模板在抽屉(根) {
    try { return !!(根 && 根.getAttribute && 根.getAttribute(模板抽屉标记) === '1') } catch (e) { return false }
  }
  function 模板根查(根, 选择器) {
    try { return (根 && 根.querySelector) ? 根.querySelector(选择器) : null } catch (e) { return null }
  }
  function 模板根查们(根, 选择器) {
    try { return (根 && 根.querySelectorAll) ? 根.querySelectorAll(选择器) : [] } catch (e) { return [] }
  }
  function 模板重画根(根) {
    if (!根) return false;
    if (根.isConnected === false) {
      var 活根 = null;
      try { 活根 = document.querySelector('[data-tpl-drawer="1"]') } catch (e0) {}
      if (活根) 根 = 活根;
    }
    var 活 = null, 键 = '';
    try {
      活 = document.activeElement;
      if (活 && 根.contains && 根.contains(活) && typeof focusKey === 'function') 键 = focusKey(活);
    } catch (e) {}
    try { 根.innerHTML = 画页面HTML(); } catch (e) { return false }
    if (!作者库就绪 && !作者库加载中 && typeof 载作者库 === 'function') {
      try {
        载作者库().then(function () {
          try { if (根.isConnected !== false) 根.innerHTML = 画页面HTML() } catch (e2) {}
        }, function () {});
      } catch (e3) {}
    }
    if (键) {
      var 新 = 模板根查(根, 键);
      if (新 && typeof 新.focus === 'function') {
        try { 新.focus({ preventScroll: true }) } catch (e4) { try { 新.focus() } catch (e5) {} }
      }
    }
    return true;
  }
  /* 抽屉根只重画自己；主页面仍走原来的整页 render()（它本来就带焦点/滚动恢复）。 */
  function 模板重画(根) {
    if (根 && 模板在抽屉(根)) return 模板重画根(根);
    try { if (typeof render === 'function') render() } catch (e) {}
    return false;
  }
  function 深(o) { try { return JSON.parse(JSON.stringify(o)) } catch (e) { return o } }
  function 是g卡() { try { return (typeof 是GAL卡 === 'function') ? !!是GAL卡() : true } catch (e) { return true } }
  function CARDINFO读() { try { return (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO : null } catch (e) { return null } }
  function 套件() { try { return (typeof GAL套件 !== 'undefined' && GAL套件) ? GAL套件 : null } catch (e) { return null } }
  function 扩展() { try { return (typeof GAL面板扩展 !== 'undefined' && GAL面板扩展) ? GAL面板扩展 : null } catch (e) { return null } }
  function 媒体库清单() { try { return (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单) ? 媒体库.清单 : null } catch (e) { return null } }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 有(x) { return x !== null && x !== undefined && String(x).trim() !== '' }
  /* 完整素材代号：字母 + 序号，后面不能再跟字母 / 数字。
     这样 #A1 不会命中 #A10（前缀）也不会命中 #A1B2C3（颜色）。 */
  var 素材码源 = '#[A-Z][1-9][0-9]{0,3}(?![0-9A-Za-z])';
  function 新素材码正则() { return new RegExp(素材码源, 'g') }

  /* ---------------- 五块定义 ---------------- */
  function 默认参(id) {
    /* 扩展面板的默认参用 扩.默认设置参/默认CG参 拿 —— 不能调 扩.参数(id)：
       那个会回头问 模板制作.读模板 → 默认参 → 无限递归（被 try 吞掉后返回错默认值）。 */
    var 扩 = 扩展(), 参 = null;
    try {
      if (扩 && id === 'gal-settings' && typeof 扩.默认设置参 === 'function') 参 = 扩.默认设置参();
      else if (扩 && id === 'gal-cgdex' && typeof 扩.默认CG参 === 'function') 参 = 扩.默认CG参();
    } catch (e) {}
    if (参) return 深(参);
    /* 普通卡模板的默认参数来自 制作区（状态栏字段只有一份定义）；
       不走 galgame 五块模板的兜底，避免把 normal-say 当成 gal-scene。 */
    if (id === 'normal-say') {
      var 区 = 制作区模块();
      try {
        if (区 && typeof 区.默认参数 === 'function') {
          var 普 = 区.默认参数('normal-say');
          if (普 && typeof 普 === 'object') return 深(普);
        }
      } catch (e) {}
      return {};
    }
    if (id === 'gal-hud') return { 显示项: { 好感度条: true, 心墙条: true, 阶段名: true, story_day: true },
      字号: 12, 位置: '右上', 层级: 0, 遮罩: 0, 背景: 'transparent', 主色: '#e07a2f', 圆角: 12, 描边: 1, 图标: '', 动画: 0, 素材: {}, BGM: '' };
    if (id === 'gal-choice') return { 显示项: { 上限提示: true },
      字号: 13, 位置: '下半', 层级: 0, 遮罩: 0, 背景: 'transparent', 主色: '#e07a2f', 圆角: 10, 描边: 1, 图标: '', 动画: 160, 素材: {}, BGM: '' };
    return { 显示项: { 场景窗: true, BGM: true, 标题: true },
      字号: 13, 位置: '全屏', 层级: 0, 遮罩: 0, 背景: 'linear-gradient(180deg,#12121a,#000)', 主色: '#e07a2f', 圆角: 10, 描边: 1, 图标: '', 动画: 0, 素材: {}, BGM: '' };
  }
  function 定义们() {
    return [
      { id: 'gal-settings', 名: '设置菜单', 类别: '外置菜单', 层级: (typeof 常量 !== 'undefined') ? 常量.面板层级('设置') : 20,
        副: '主界面之上 · 遮罩 · 音量 / 字速 / 返回标题',
        说明: '层级 20（可调）。桌面 / 手机都是「主界面 0 < CG 图鉴 10 < 设置菜单 20」；点遮罩 / Esc / ✕ 关闭，关闭后焦点回主界面。',
        素材类: ['图标', '封面'], 依赖: { 变量: ['（无新变量）'], 正则: [], 媒体: ['图标 / 封面'], 设定库: [] } },
      { id: 'gal-cgdex', 名: 'CG 图鉴库', 类别: '画廊', 层级: (typeof 常量 !== 'undefined') ? 常量.面板层级('CG图鉴') : 10,
        副: '已解锁 / 未解锁剪影 · 与导图 cg 标记双向',
        说明: '层级 10（可调）。清单来自导图节点 cg 标记（可导入 / 跳转 / 改名同步）；解锁变量 解锁_CG_<CG名> 由事件置位；未解锁显示剪影与「???」。',
        素材类: ['CG', '封面', '锁定剪影', '缩略图'], 依赖: { 变量: ['解锁_CG_<CG名>（布尔，事件置位）'], 正则: [], 媒体: ['CG 代号 #P<n>', '锁定剪影'], 设定库: [] } },
      { id: 'gal-hud', 名: '状态栏（HUD）', 类别: '内建面板', 层级: 0,
        副: '好感度 / 心墙条 + 阶段名 + story_day',
        说明: '只读变量；阶段名按阶段表算。参数只存模板（字号 / 位置 / 颜色 / 遮罩），装载后写进卡的应用页。',
        素材类: ['立绘', '图标'], 依赖: { 变量: ['好感度_<角色>', '心墙_<角色>'], 正则: [], 媒体: ['立绘 / 图标'], 设定库: [] } },
      { id: 'gal-choice', 名: '选项块', 类别: '内建面板', 层级: 0,
        副: '本轮 AI 生成 3 或 4 项 · 可自由输入',
        说明: '位置、字号和按钮样式可调。只显示本轮 AI 提议。提交真实玩家行动后，由模型判断发生事实，程序按既有事件信号与资格处理。',
        素材类: ['按钮', '图标'], 依赖: { 变量: [], 正则: [], 媒体: ['按钮 / 图标'], 设定库: [] } },
      { id: 'gal-scene', 名: '场景切换（背景+BGM）', 类别: '内建面板', 层级: 0,
        副: '换场景窗 / 放 BGM / 替玩家发一句',
        说明: '背景 = 图片（媒体库背景代号）或纯色 / 渐变；BGM / 音效从媒体库已绑定素材里选，可试听。',
        素材类: ['背景', 'BGM', '音效', 'CG'], 依赖: { 变量: [], 正则: [], 媒体: ['背景 #B<n>', 'BGM / 音效 #A<n>'], 设定库: [] } }
    ];
  }
  function 定义(id) { var 们 = 定义们(); for (var i = 0; i < 们.length; i++) if (们[i].id === id) return 们[i]; return null }

  /* ---------------- 数据：读 / 写 / 镜像进套装库 ---------------- */
  function 读全部() {
    var ci = CARDINFO读(), 原 = ci ? ci[数据键] : null;
    var 出 = { 版本: 1, 顺序: [], 模板们: {} };
    if (原 && typeof 原 === 'object') {
      出.顺序 = Array.isArray(原.顺序) ? 原.顺序.slice() : [];
      出.模板们 = (原.模板们 && typeof 原.模板们 === 'object') ? 深(原.模板们) : {};
      if (typeof 原.普通已应用 === 'string' && 原.普通已应用) 出.普通已应用 = 原.普通已应用;
    }
    return 出;
  }
  function 写全部(d) {
    var ci = CARDINFO读();
    if (!ci) return false;
    ci[数据键] = d;
    try { if (typeof STORE !== 'undefined' && STORE.saveCard) STORE.saveCard() } catch (e) {}
    return true;
  }
  function 读模板(id) {
    var d = 读全部();
    var t = d.模板们[id];
    if (!t) return { id: id, 参数: 默认参(id), 页面: null, 依赖: (定义(id) || {}).依赖 || {}, 来源: '默认', 更新于: '', 装载指纹: '' };
    var 参 = (t.参数 && typeof t.参数 === 'object') ? 深(t.参数) : 默认参(id);
    return { id: id, 参数: 参, 页面: t.页面 || null, 依赖: t.依赖 || (定义(id) || {}).依赖 || {}, 来源: t.来源 || '作者', 更新于: t.更新于 || '', 装载指纹: String(t.装载指纹 || '') };
  }
  function 写模板(id, 参, 选项) {
    选项 = 选项 || {};
    var d = 读全部();
    var 旧 = d.模板们[id] || {};
    d.模板们[id] = {
      参数: 深(参 || 默认参(id)),
      页面: 选项.页面 || 旧.页面 || null,
      依赖: 选项.依赖 || 旧.依赖 || (定义(id) || {}).依赖 || {},
      来源: 选项.来源 || 旧.来源 || '作者',
      更新于: new Date().toISOString(),
      /* 装载指纹：只有「装载成功」那一下才写。改参数（这里）必须原样带过去 ——
         它记的是「上一次装进卡时参数长什么样」，被改参数顺手抹掉就等于
         徽标永远回不到「已改 · 未装载」（走查 Y1）。 */
      装载指纹: (选项.装载指纹 !== undefined) ? String(选项.装载指纹) : String(旧.装载指纹 || '')
    };
    if (d.顺序.indexOf(id) < 0) d.顺序.push(id);
    写全部(d);
    同步套装库(id);
    记待应用();
    return true;
  }
  /* 导入专用：等真实 saveCard 回执，成功后才把候选写回内存。
     导入期间卡 / 模板被别的入口改过就不覆盖，工程切走则留在原工程核对。 */
  function 写模板持久(id, 参, 选项, 来) {
    选项 = 选项 || {};
    来 = 来 || 捕获来源();
    if (!仍来源(来)) return Promise.resolve({ ok: false, moved: true, 错: '工程或卡已切换，模板没有保存' });
    var ci = 来.card;
    if (!ci) return Promise.resolve({ ok: false, 错: '卡还没加载，模板没有保存' });
    if (typeof STORE === 'undefined' || !STORE || typeof STORE.saveCard !== 'function') {
      return Promise.resolve({ ok: false, 错: '保存接口没加载，模板没有写入；原模板 / 导入内容保持不变' });
    }
    var d = 读全部();
    var 旧 = d.模板们[id] || {};
    d.模板们[id] = {
      参数: 深(参 || 默认参(id)),
      页面: 选项.页面 || 旧.页面 || null,
      依赖: 选项.依赖 || 旧.依赖 || (定义(id) || {}).依赖 || {},
      来源: 选项.来源 || 旧.来源 || '作者',
      更新于: new Date().toISOString(),
      装载指纹: (选项.装载指纹 !== undefined) ? String(选项.装载指纹) : String(旧.装载指纹 || '')
    };
    /* 名 / 面板：整套前端页随卡保存时要带上；五块模板不传这两项就原样保留，不多写空键。 */
    if (选项.名 !== undefined) d.模板们[id].名 = 整文(选项.名);
    else if (旧.名 !== undefined) d.模板们[id].名 = 旧.名;
    if (选项.面板 !== undefined) d.模板们[id].面板 = 深(选项.面板);
    else if (旧.面板 !== undefined) d.模板们[id].面板 = 深(旧.面板);
    if (d.顺序.indexOf(id) < 0) d.顺序.push(id);
    var 原数据 = ci[数据键], 原签名 = '';
    try { 原签名 = JSON.stringify(原数据 === undefined ? null : 原数据) }
    catch (e) { return Promise.resolve({ ok: false, 错: '复制当前模板数据失败，模板没有写入：' + ((e && e.message) || e) }) }
    return Promise.resolve().then(function () {
      if (!仍来源(来)) return { ok: false, moved: true, 错: '工程或卡已切换，模板没有保存' };
      var 现签名 = '';
      try { 现签名 = JSON.stringify(ci[数据键] === undefined ? null : ci[数据键]) } catch (e) { 现签名 = '#' }
      if (现签名 !== 原签名) return { ok: false, 冲突: true, 错: '模板在导入期间被修改，本次没有覆盖；请重新导入' };
      /* 不在函数入口拍整卡旧快照：等待期间别的入口可能已经保存了变量 / 应用页 / 战斗模组等。
         保存前取当下 ci，只替换本模板字段，其他字段用最新值。 */
      var 候选卡;
      try {
        候选卡 = 深(ci);
        候选卡[数据键] = 深(d);
      } catch (e) {
        return { ok: false, 错: '复制当前卡数据失败，模板没有写入：' + ((e && e.message) || e) };
      }
      var 存;
      /* 素材槽保存走原文修订 CAS：调用时绑定卡片修订，服务端不确认就不写回 CARDINFO。 */
      var 存选项 = (选项.原文修订 === true) ? { 原文修订: true } : undefined;
      try { 存 = STORE.saveCard(候选卡, 存选项) } catch (e) { 存 = Promise.reject(e) }
      return Promise.resolve(存).then(function (r) {
        if (!仍来源(来)) return { ok: false, moved: true, 错: '工程已切换；本次保存结果没有写入当前工程，请在原工程核对' };
        if (r && r.local === true) return { ok: false, 错: '本地服务离线，模板没有落盘；原模板 / 导入内容保持不变' };
        if (!r || r.ok !== true) return { ok: false, 错: '服务端未确认保存，模板没有落盘；原模板 / 导入内容保持不变' };
        var 结签名 = '';
        try { 结签名 = JSON.stringify(ci[数据键] === undefined ? null : ci[数据键]) } catch (e) { 结签名 = '#' }
        if (结签名 !== 原签名) return { ok: false, 冲突: true, 错: '保存期间模板又被修改，本次没有覆盖当前数据' };
        ci[数据键] = d;
        try { 同步套装库(id); 记待应用(); } catch (e) {}
        return { ok: true };
      }, function (e) {
        return { ok: false, 错: '保存失败：' + ((e && e.message) || e) };
      });
    });
  }
  /* 镜像进套装库：美化页「套装预览」/导出套装读的就是这一份。
     · 内建三块：只把参数记进 库.模板制作（不覆盖页面模板，避免和「导入模板」打架）
     · 两块扩展：连页面 / 参数 / 依赖一起写进 库.面板 —— 它们就出现在套装预览里，可单独装载/卸载 */
  function 同步套装库(id) {
    var k = 套件();
    if (!k || typeof k.读库 !== 'function' || typeof k.存库 !== 'function') return false;
    try {
      var 库 = k.读库();
      if (!库 || typeof 库 !== 'object') 库 = { 面板: [], 顺序: [] };
      库.面板 = Array.isArray(库.面板) ? 库.面板 : [];
      库.顺序 = Array.isArray(库.顺序) ? 库.顺序 : [];
      库.模板制作 = (库.模板制作 && typeof 库.模板制作 === 'object') ? 库.模板制作 : {};
      var t = 读模板(id);
      库.模板制作[id] = { 参数: t.参数, 依赖: t.依赖, 时间: new Date().toISOString() };
      var 扩 = 扩展(), 面板 = null;
      if (扩 && 扩.内建面板) { var 们 = 扩.内建面板(); 面板 = 们.filter(function (x) { return x.id === id })[0] || null }
      if (面板) {
        var 页 = 面板.页面 || {};
        var 位 = -1;
        for (var i = 0; i < 库.面板.length; i++) if (库.面板[i] && 库.面板[i].id === id) { 位 = i; break }
        var 项 = {
          id: id, 名: 面板.名, 副: 面板.副, 类型: 'custom', 模板: 'gal-custom', 自定义: true,
          页面: { html: 页.html || '', css: 页.css || '', js: 页.js || '' },
          参数: t.参数, 依赖: 面板.依赖 || {}, 来源套装: '模板制作',
          说明: 面板.说明 || ''
        };
        if (位 < 0) 库.面板.push(项); else 库.面板[位] = 项;
        if (库.顺序.indexOf(id) < 0) 库.顺序.push(id);
        /* 面板整包导入后，套装库有一条 覆盖 在盖着模板。
           作者在「模板制作」可见参数编辑器改的仍是这份模板；不同步覆盖的话，
           改完页面/导出还是导入时那份（2026-11-21 定向复验）。
           这里把覆盖的参数与页面一起更新，保证可见编辑器、预览、再导出同源。 */
        var 覆 = (库.覆盖 && typeof 库.覆盖 === 'object' && !Array.isArray(库.覆盖)) ? 库.覆盖[id] : null;
        if (覆 && typeof 覆 === 'object' && !Array.isArray(覆)) {
          覆.参数 = 深(t.参数);
          覆.页面 = { html: String(页.html || ''), css: String(页.css || ''), js: String(页.js || '') };
          覆.依赖 = 深(t.依赖 || 面板.依赖 || {});
          覆.时间 = Date.now();
          覆.来源 = 覆.来源 || '模板制作';
        }
      }
      return k.存库(库) !== false;
    } catch (e) { return false }
  }
  /* ============================================================
     **「装载过之后又改了参数」怎么认**（走查 Y1 · 2026-10-26）
     ------------------------------------------------------------
     原来卡片右上角那颗徽标只看一件事：APPS 里有没有这一条。
     于是作者在「⚙ 参数设置」里改完字号 / 位置 / 遮罩，徽标照样写「已装载」——
     改动其实只落在模板里，卡里的页面还是旧的那份，得自己再滚回去点一次「装载」。
     作者看到「已装载」就不会再去点，整轮改动白做，而且一句错都不报。

     现在多记一个「装载指纹」：装载成功那一刻，把参数压成一个短串存进
     `模板制作.模板们[id].装载指纹`。徽标改成三态：
       未装载        —— 卡里没有这一块
       已装载        —— 卡里有，而且现在的参数和装载时一模一样
       已改 · 未装载  —— 卡里有，但参数在装载之后又动过（可点，点了就装载）

     老卡没有这个指纹（装过一次但没记过）→ 一律当「已装载」，
     绝不因为「没记过」就把所有卡的徽标刷成黄的。
     ============================================================ */
  function 参指纹(参) {
    try {
      var s = JSON.stringify(参 || {});
      var h = 5381;
      for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
      return h.toString(36) + '-' + s.length;
    } catch (e) { return '' }
  }
  function 装了吗(id) {
    var 定 = 定义(id);
    if (!定) return false;
    try {
      if (typeof APPS === 'undefined' || !APPS || !是数组(APPS.items)) return false;
      return APPS.items.some(function (it) {
        return it && (it.模板 === id || (it.模板 === 'gal-custom' && String(it.标题) === 定.名));
      });
    } catch (e) { return false }
  }
  function 改过没装吗(id) {
    if (!装了吗(id)) return false;
    var t = 读模板(id);
    var 记 = String(t.装载指纹 || '');
    if (!记) return false;          /* 老卡：没记过指纹，按「已装载」算 */
    return 记 !== 参指纹(t.参数);
  }
  function 改过未装的们() {
    return 顺序().filter(function (id) { return 改过没装吗(id) });
  }
  function 写指纹(id, 指纹) {
    var d = 读全部();
    var 旧 = d.模板们[id];
    if (!旧 || typeof 旧 !== 'object') return false;
    旧.装载指纹 = String(指纹 == null ? 参指纹(读模板(id).参数) : 指纹);
    return 写全部(d);
  }
  /* ---------------- 待应用登记 ---------------- */
  function 刷新待应用() {
    try {
      if (typeof 待应用 === 'undefined' || !待应用) return;
      var 剩 = 改过未装的们();
      if (!剩.length) { if (typeof 待应用.清 === 'function') 待应用.清('tplmake'); return }
      待应用.记('tplmake',
        '「模板制作」里改过的参数还没装进卡（' + 剩.map(function (id) { return (定义(id) || {}).名 || id }).join('、') +
        '）—— 点卡片右上角的「已改 · 未装载」，或那一行的「✓ 装载该模板」',
        function () {
          var 们 = 改过未装的们(), 好 = 0;
          for (var i = 0; i < 们.length; i++) if (装载(们[i])) 好++;
          刷新待应用();
          return 好 > 0 || 改过未装的们().length === 0;
        });
    } catch (e) {}
  }
  function 记待应用() { 刷新待应用() }

  function 顺序() {
    var d = 读全部(), 出 = [];
    d.顺序.forEach(function (id) { if (定义(id) && 出.indexOf(id) < 0) 出.push(id) });
    定义们().forEach(function (t) { if (出.indexOf(t.id) < 0) 出.push(t.id) });
    return 出;
  }
  function 设顺序(新序) {
    var d = 读全部();
    d.顺序 = (新序 || []).filter(function (id) { return !!定义(id) });
    写全部(d);
    try {
      var k = 套件();
      if (k && k.读库 && k.存库) { var 库 = k.读库(); 库.顺序 = d.顺序.slice(); k.存库(库) }
    } catch (e) {}
    return d.顺序;
  }
  function 层级表() {
    var d = 读全部();
    function 层(id, 兜) {
      var t = d.模板们[id];
      var n = t && t.参数 ? Number(t.参数.层级) : NaN;
      return isFinite(n) ? n : 兜;
    }
    var cg = 层('gal-cgdex', (typeof 常量 !== 'undefined') ? 常量.面板层级('CG图鉴') : 10), st = 层('gal-settings', (typeof 常量 !== 'undefined') ? 常量.面板层级('设置') : 20);
    return [
      { 名: '主界面', 层: 0, 可调: false, 行为: '常驻层：不遮挡下面；打开 CG 图鉴 / 设置菜单时它还在最底下。' },
      { 名: 'CG 图鉴库', 层: cg, 可调: true, 行为: '点主界面「CG 图鉴」出现；遮罩盖住主界面；关闭后焦点回主界面。' },
      { 名: '设置菜单', 层: st, 可调: true, 行为: '点主界面「设置」出现；最高层，同时只开一层；关闭后焦点回主界面。' }
    ];
  }

  /* ---------------- 装载 / 卸载 ---------------- */
  function 装载(id, 根) {
    if (!是g卡()) { 说('「模板制作」只对 galgame 卡生效 —— 这五块面板普通卡用不到；普通卡的状态栏（头像 / 名字样式 / 背景 / 音频）在「美化 → 状态栏」里调'); return false }
    var t = 定义(id);
    if (!t) { 说('没有这块模板'); return false }
    var k = 套件();
    if (!k || typeof k.套用 !== 'function') { 说('galgame套件没加载，装载不了'); return false }
    同步套装库(id);
    try {
      k.套用(id);
      /* 装进去了 → 把「这次的参数长什么样」记下来，徽标才会回到「已装载」。
         不记的话改一次参数就永远挂在「已改 · 未装载」上（下一次改参数又对不上）。 */
      写指纹(id);
      刷新待应用();
      模板重画(根);
      return true;
    } catch (e) { 说('装载出错：' + ((e && e.message) || e)); return false }
  }
  function 卸载(id, 根) {
    var t = 定义(id);
    if (!t) return false;
    var 项们 = APPS.items.filter(function (it) {
      return it && (it.模板 === id || (it.模板 === 'gal-custom' && String(it.标题) === t.名));
    });
    if (!项们.length) { 说('「' + t.名 + '」现在没装在卡里'); return false; }
    function 完成() {
      说('已卸载「' + t.名 + '」，随时可以再装载。');
      刷新待应用();
      模板重画(根);
      return true;
    }
    if (!STORE.live) {
      APPS.items = APPS.items.filter(function (it) { return !项们.includes(it); });
      return 完成();
    }
    return STORE.saveApps(项们.map(function (it) { return it.id; })).then(function (r) {
      if (r.ok) return 完成();
      if (!r.stale) 说(r.因为 || '模板未卸载');
      return false;
    });
  }

  /* ---------------- 导入 / 导出 ---------------- */
  function 导出数据(id) {
    if (String(id) === 'normal-say') return 导出普通数据();
    var t = 读模板(id), 定 = 定义(id);
    return {
      格式: 'eleckoi.tpl-make', 版本: 1, id: id, 名: (定 ? 定.名 : id),
      参数: t.参数, 页面: t.页面, 依赖: t.依赖, 更新时间: new Date().toISOString()
    };
  }
  /* ============================================================
     固定槽位导入的覆盖确认
     ------------------------------------------------------------
     normal-say 和 galgame 五块模板都写固定的 id：导入会替换那一格。
     卡里已有同 id 且参数与导入的不同时，必须先问一句：
       确认 = 用导入的这份覆盖；
       取消 = 原模板一个字节都不动。
     优先用全站自绘的 确认删除；没有就用 window.confirm；
     两者都不可用时宁可拒绝覆盖，也不静默替换。
     ============================================================ */
  function 确认覆盖固定模板(名, 旧参, 新参, 附注) {
    function 串(x) {
      try { return JSON.stringify(x == null ? {} : x) } catch (e) { return String(x) }
    }
    function 截(s) {
      s = String(s == null ? '' : s);
      return s.length > 240 ? s.slice(0, 240) + '…' : s;
    }
    var 说明 = '导入的「' + 名 + '」参数和卡里已有的这一份不同：' +
      C + C + '现有：' + 截(串(旧参)) +
      C + C + '导入：' + 截(串(新参)) +
      C + C + '确认 = 用导入的这份覆盖；取消 = 保留现有模板，什么都不改。' +
      (附注 ? C + C + 附注 : '');
    try {
      if (typeof 确认删除 === 'function' && typeof document !== 'undefined' && document) {
        return Promise.resolve(确认删除({
          标题: '覆盖已有模板「' + 名 + '」？',
          说明: 说明,
          可撤: '取消不会修改现有模板；覆盖后如需找回，只能重新导入旧模板。',
          确定: '覆盖', 取消: '取消'
        })).then(function (v) { return v !== null; }, function () { return false });
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return Promise.resolve(!!window.confirm(说明));
      }
    } catch (e2) {}
    return Promise.resolve(false);
  }
  async function 导入数据(文本, idHint) {
    var o = null;
    try { o = (typeof 文本 === 'string') ? JSON.parse(文本) : 文本 } catch (e) { return { ok: false, 错: '不是合法 JSON：' + ((e && e.message) || e) } }
    if (!o || typeof o !== 'object' || 是数组(o)) return { ok: false, 错: '模板 JSON 是空的' };
    var id = String(o.id || idHint || '');
    var 模式 = String(o.模式 || '');
    var 原始id = String(o.id || '');
    var 目标 = String(idHint || '');
    /* 目标模式守卫：导入目标决定接受哪种 JSON，普通卡与 galgame 模板不互相串门；
       任何一种拒绝都发生在 写模板 之前。 */
    if (目标 === 'normal-say') {
      if (原始id !== 'normal-say' || 模式 !== 'normal') {
        return { ok: false, 错: '导入目标是普通卡模板，只接受普通卡模板 JSON：文件里的模板种类和模式必须是普通卡' };
      }
    } else if (目标 && (原始id === 'normal-say' || 模式 === 'normal')) {
      return { ok: false, 错: '导入目标是 galgame 模板「' + 目标 + '」，不能导入普通卡 JSON' };
    }
    /* 普通卡模板必须显式 模式=normal、id=normal-say，走严格校验；
       不把普通卡 JSON 混进 galgame 五块模板的宽松导入路径。 */
    if (模式 === 'normal' || id === 'normal-say') return 导入普通数据(o);
    /* galgame 模板只在 gal 卡且非宝可梦模式下导入。 */
    if (!是g卡() || 是宝可梦模式()) return { ok: false, 错: 是宝可梦模式() ? '宝可梦卡使用独立前端，不能导入 galgame 模板' : '当前不是 galgame 卡，不能导入 galgame 模板' };
    if (!定义(id)) return { ok: false, 错: '这份 JSON 的 id「' + id + '」不是五块模板之一（应为 gal-settings / gal-cgdex / gal-hud / gal-choice / gal-scene）' };
    /* 目标模板必须和 JSON 明写的 id 一致；不允许借 idHint 把 A 模板写进 B。 */
    if (目标 && 原始id && 原始id !== 目标) {
      return { ok: false, 错: '导入目标是「' + 目标 + '」，但 JSON 的 id 是「' + 原始id + '」—— 目标模板和内容不一致，整份拒绝' };
    }
    /* galgame 模板同样严格校验协议 / 版本（普通卡在 导入普通数据 里已校验）。 */
    if (String(o.格式 || '') !== 'eleckoi.tpl-make') return { ok: false, 错: '格式不对：应为 eleckoi.tpl-make（实际「' + String(o.格式 || '') + '」）' };
    if (o.版本 !== 1) return { ok: false, 错: '版本不对：只支持 1（实际「' + String(o.版本) + '」）' };
    if (!o.参数 || typeof o.参数 !== 'object' || 是数组(o.参数)) return { ok: false, 错: '缺少 参数 对象' };
    /* 2026-11-20：模板 JSON 可带 素材包（见 导出数据带素材）。
       素材包也有自己的协议 / 版本；缺字段或版本不对整份拒绝。 */
    if (o.素材包) {
      if (!是对象(o.素材包)) return { ok: false, 错: '素材包格式不对：应为对象' };
      if (o.素材包.版本 !== 1 || String(o.素材包.协议 || '') !== 'eleckoi.tpl-make.media+dataUrl') {
        return { ok: false, 错: '素材包协议 / 版本不对：应为 eleckoi.tpl-make.media+dataUrl v1' };
      }
      if (!是数组(o.素材包.条目)) return { ok: false, 错: '素材包缺少 条目 数组' };
    }
    if (模板导入中) return { ok: false, busy: true, 错: '上一次模板导入还没完成，请稍候再试' };
    /* 固定槽位已有同 id 且参数不同：先问一句再覆盖。
       比较放在素材落地之前 —— 取消时不会有文件写进工程。 */
    var 旧项 = null, 旧参 = null;
    try {
      var 旧全 = 读全部();
      旧项 = 旧全.模板们[id];
      旧参 = (旧项 && 旧项.参数 && typeof 旧项.参数 === 'object' && !是数组(旧项.参数)) ? 深(旧项.参数) : null;
    } catch (e) {}
    if (旧项 && 旧参 && !同值(旧参, o.参数)) {
      var 确 = await 确认覆盖固定模板((定义(id) || {}).名 || id, 旧参, o.参数, '');
      if (!确) return { ok: false, 取消: true, 错: '已取消覆盖，原模板保持不变' };
    }
    模板导入中 = true;
    try {
      var 来 = 捕获来源();
      if (!来.card) return { ok: false, 错: '卡还没加载，模板没有导入' };
      /* 素材先落地，再写模板；同代号不同内容会重映射，参数里的引用同步改写。 */
      var 落 = { ok: true, 重映射: {}, 落地: [], 复用: [] };
      if (o.素材包 && o.素材包.条目.length) {
        落 = await 落地模板素材(o.素材包.条目, 来);
        if (!落.ok) {
          var 尾 = (落.已回收 && 落.已回收.length) ? '；本次已上传文件已移入工程 .trash，可恢复' : ((落.回收失败 && 落.回收失败.length) ? '；本次已上传文件暂未回收，保留在 media/ 待核对' : '');
          return { ok: false, 错: String(落.错 || '素材导入失败') + 尾, moved: !!落.moved, 已回收: 落.已回收 || [], 回收失败: 落.回收失败 || [], 素材: 落 };
        }
        if (落.重映射 && Object.keys(落.重映射).length) o.参数 = 替换参数素材码(o.参数, 落.重映射, 当前码集());
      }
      var 存 = await 写模板持久(id, o.参数, { 页面: o.页面 || null, 依赖: o.依赖 || null, 来源: '导入' }, 来);
      if (!存 || 存.ok !== true) {
        var 撤 = null, 撤话 = '';
        if (落.落地.length) {
          try { 撤 = await 撤回落库素材(来, 落) }
          catch (e) { 撤 = { ok: false, 错: String((e && e.message) || e) } }
          if (撤 && 撤.ok) {
            撤话 = '；本次新增素材已撤销 ' + 撤.已撤.length + ' 条';
            if (撤.未找到.length) 撤话 += '，另有 ' + 撤.未找到.length + ' 条已不在清单';
            if (撤.保留.length) 撤话 += '，保留 ' + 撤.保留.length + ' 条（' + 撤.保留.map(function (x) { return x.代号 + '：' + x.原因 }).join('、') + '）';
          } else {
            撤话 = '；本次新增素材未自动撤销：' + ((撤 && 撤.错) || '未知原因');
            var 留 = (撤 && 撤.保留 && 撤.保留.length)
              ? 撤.保留.map(function (x) { return x.代号 })
              : ((撤 && 撤.已撤 && 撤.已撤.length) ? [] : 落.落地.map(function (x) { return x.代号 }));
            if (留.length) 撤话 += '。请在素材库核对/手动删除：' + 留.join('、');
          }
        }
        return { ok: false, moved: !!(存 && 存.moved), 错: (落.落地.length ? '模板未保存' + 撤话 + '；' : '') + ((存 && (存.错 || 存.话)) || '模板保存失败'), 素材: 落, 撤: 撤 };
      }
      var 话 = '已导入「' + (定义(id) || {}).名 + '」的模板参数';
      if (落.落地.length) 话 += '；随包素材 ' + 落.落地.length + ' 件已落盘';
      if (落.复用.length) 话 += '；复用既有素材 ' + 落.复用.length + ' 件';
      if (落.重映射 && Object.keys(落.重映射).length) 话 += '；同代号不同内容已重映射：' + Object.keys(落.重映射).map(function (k) { return k + '→' + 落.重映射[k] }).join('、');
      return { ok: true, id: id, 话: 话, 素材: 落 };
    } finally {
      模板导入中 = false;
    }
  }
  function 下载(名, 文) {
    try {
      if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
      var b = new Blob([文], { type: 'application/json;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = 名;
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove() } catch (e) {} }, 1000);
      return true;
    } catch (e) { return false }
  }
  /* ============================================================
     模板素材随包（2026-11-20）
     ------------------------------------------------------------
     界面模板 JSON 只记代号时，换到没有素材库 / 同代号不同内容的工程，
     立绘 / 背景 / BGM 会变成坏引用。导出时把模板参数引用到的、已登记且
     已绑定的文件素材按「代号 + 媒体清单字段 + dataUrl 数据」随包带上；
     导入时优先复用内容相同的既有素材，缺的走 /api/media 落盘并登记，
     同代号不同内容则分配同类别的新代号并改写模板参数里的引用。
     复用既有协议：/api/media 写文件、/api/media-manifest 写清单、
     媒体规范.规范条目 统一字段；不另造一套素材存储。
     ============================================================ */
  function 是对象(x) { return x !== null && typeof x === 'object' && !是数组(x) }
  /* 模板参数里只有这些字段按语义装素材代号：素材映射 / BGM / 视频 / 图标 / 清单.代号 / 背景。
     其余字段（主色、动画、位置……）可能是 #A12 这种合法 CSS 颜色，不能当代号改。 */
  function 是CSS颜色串(s) {
    return /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(String(s == null ? '' : s).trim());
  }
  function 是样式串(s) {
    return 是CSS颜色串(s) || /(?:rgba?|hsla?|linear-gradient|radial-gradient|conic-gradient)\s*\(/i.test(String(s == null ? '' : s));
  }
  /* 当前媒体清单里的代号集合。背景字段既要允许 #B12 这种合法短颜色，
     又要让同一写法但已登记成背景素材的代号进包 —— 只能靠清单匹配区分。 */
  function 码集(列) {
    var 出 = Object.create(null);
    (是数组(列) ? 列 : []).forEach(function (b) {
      var c = String(b && (b.code || b.代号) || '').trim().toUpperCase();
      if (c) 出[c] = 1;
    });
    return 出;
  }
  function 当前码集() {
    try { var 清 = 媒体库清单(); return 码集(清 && 清.条目) } catch (e) { return Object.create(null) }
  }
  function 是已登记码(s, 已码) {
    var k = String(s == null ? '' : s).trim().toUpperCase();
    return !!(k && 已码 && 已码[k]);
  }
  function 遍历素材字段(参, 处理, 已码) {
    function 走(v, 键, 在素材表) {
      if (typeof v === 'string') {
        if (在素材表 || 键 === 'BGM' || 键 === '视频' || 键 === '图标' || 键 === '代号') { 处理(v, false); return }
        if (键 === '背景') {
          /* 已登记代号优先（#B12 也是 CSS 三位色）；未登记才按样式串跳过。 */
          if (是已登记码(v, 已码) || !是样式串(v)) 处理(v, true);
          return;
        }
        return;
      }
      if (是数组(v)) { v.forEach(function (x) { 走(x, 键, 在素材表) }); return }
      if (是对象(v)) {
        Object.keys(v).forEach(function (k) { 走(v[k], k, 键 === '素材') });
      }
    }
    走(参, '', false);
  }
  function 模板引用码们(参, 已码) {
    var 集 = Object.create(null), 出 = [];
    已码 = 已码 || 当前码集();
    遍历素材字段(参, function (s) {
      var re = 新素材码正则(), m = null, t = String(s == null ? '' : s);
      while ((m = re.exec(t))) { if (!集[m[0]]) { 集[m[0]] = 1; 出.push(m[0]) } }
    }, 已码);
    return 出;
  }
  /* 只改素材语义字段，并且每个字段一趟替换完；不会碰主色 / 渐变里的颜色串。
     背景字段若在清单里已登记，按代号处理；映射键本身也一定是代号。 */
  function 替换参数素材码(参, 映射, 已码) {
    if (!映射 || !Object.keys(映射).length) return 参;
    var 认 = Object.assign(Object.create(null), 已码 || 当前码集());
    Object.keys(映射).forEach(function (k) { var c = String(k || '').trim().toUpperCase(); if (c) 认[c] = 1 });
    var 出 = 深(参);
    function 走(v, 键, 在素材表) {
      if (typeof v === 'string') {
        if (在素材表 || 键 === 'BGM' || 键 === '视频' || 键 === '图标' || 键 === '代号') return 替换素材码(v, 映射);
        if (键 === '背景') return (是已登记码(v, 认) || !是样式串(v)) ? 替换素材码(v, 映射) : v;
        return v;
      }
      if (是数组(v)) return v.map(function (x) { return 走(x, 键, 在素材表) });
      if (是对象(v)) {
        var o = {};
        Object.keys(v).forEach(function (k) { o[k] = 走(v[k], k, 键 === '素材') });
        return o;
      }
      return v;
    }
    return 走(出, '', false);
  }
  function 字节转B64(buf) {
    var b = new Uint8Array(buf), 片 = [], 步 = 0x8000;
    for (var i = 0; i < b.length; i += 步) 片.push(String.fromCharCode.apply(null, b.subarray(i, i + 步)));
    return btoa(片.join(''));
  }
  function base64字节(s) {
    var t = String(s || '').replace(/^data:[^,]*,/, '');
    var bin = atob(t), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }
  function 文件Mime(名) {
    var s = String(名 || '').toLowerCase();
    if (/\.png$/.test(s)) return 'image/png';
    if (/\.(jpg|jpeg)$/.test(s)) return 'image/jpeg';
    if (/\.webp$/.test(s)) return 'image/webp';
    if (/\.gif$/.test(s)) return 'image/gif';
    if (/\.mp3$/.test(s)) return 'audio/mpeg';
    if (/\.ogg$/.test(s)) return 'audio/ogg';
    if (/\.wav$/.test(s)) return 'audio/wav';
    if (/\.m4a$/.test(s)) return 'audio/mp4';
    if (/\.mp4$/.test(s)) return 'video/mp4';
    if (/\.webm$/.test(s)) return 'video/webm';
    return 'application/octet-stream';
  }
  function 媒体清单API() {
    try { return (typeof 媒体清单 !== 'undefined' && 媒体清单) ? 媒体清单 : null } catch (e) { return null }
  }
  function 捕获来源() {
    var 有库 = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
    return { STORE: 有库, project: 有库 ? 有库.project : '', vault: 有库 ? 有库.vault : '', card: CARDINFO读() };
  }
  function 仍来源(来) {
    try {
      return !!来 && !!来.STORE && typeof STORE !== 'undefined' && STORE === 来.STORE &&
        STORE.project === 来.project && STORE.vault === 来.vault && CARDINFO读() === 来.card;
    } catch (e) { return false }
  }
  function 新令牌() {
    try { if (typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID() } catch (e) {}
    var h = '0123456789abcdef', s = '';
    for (var i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) s += '-';
      else if (i === 14) s += '4';
      else if (i === 19) s += h.charAt(8 + Math.floor(Math.random() * 4));
      else s += h.charAt(Math.floor(Math.random() * 16));
    }
    return s;
  }
  /* 不读缓存：导入前要拿到服务端此刻的清单 + 指纹，随后整份写入时用它做乐观并发基线。 */
  async function 读媒体清单快照(来) {
    if (typeof fetch !== 'function') throw new Error('这个环境没有 fetch，读不到素材库');
    var r = await fetch('/api/media-manifest', { cache: 'no-store' });
    if (!仍来源(来)) throw new Error('工程或卡已切换，本次导入已停止');
    if (!r.ok) throw new Error('素材库读取失败（HTTP ' + r.status + '）');
    var d = await r.json();
    if (!仍来源(来)) throw new Error('工程或卡已切换，本次导入已停止');
    if (!d || !d.ok) throw new Error([].concat((d && (d.错误 || d.error || (d.校验 && d.校验.错误))) || '素材清单读取失败').join('；'));
    if (d.校验 && d.校验.ok === false) throw new Error([].concat(d.校验.错误 || '素材清单校验失败').join('；'));
    var api = 媒体清单API();
    if (!api) throw new Error('媒体清单.js 没加载，无法导入模板素材');
    return { 清单: api.规范清单(d.清单), 指纹: String(d.指纹 || ''), 有: !!d.有, api: api };
  }
  /* 整份清单一次写入，带基线指纹；服务端发现别的窗口先改过就 409，不会静默覆盖。 */
  async function 写媒体清单带基线(清单, 基指纹, 来) {
    if (!仍来源(来)) throw new Error('工程或卡已切换，本次导入已停止');
    var r = await fetch('/api/media-manifest', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 清单: 清单, 工程: 来.project, 仓: 来.vault, 基指纹: 基指纹 })
    });
    var d = null;
    try { d = await r.json() } catch (e) {}
    if (!仍来源(来)) throw new Error('工程或卡已切换，本次导入已停止');
    if (r.status === 409 || (d && d.ok === false && d.冲突 === true)) {
      throw new Error((d && [].concat(d.错误 || '素材库已被其他窗口更新').join('；')) || '素材库已被其他窗口更新，请重新读取后再导入');
    }
    if (!d || d.ok !== true) throw new Error([].concat((d && (d.错误 || d.error)) || ('素材清单保存失败（HTTP ' + r.status + '）')).join('；'));
    var api = 媒体清单API();
    var 新清 = api ? api.规范清单(d.清单) : d.清单;
    try {
      if (typeof 媒体库 !== 'undefined' && 媒体库) { 媒体库.清单 = 新清; 媒体库.读错 = ''; }
    } catch (e) {}
    return { 清单: 新清, 指纹: String(d.指纹 || '') };
  }
  /* 只回收本次导入、带同一令牌上传且尚未写进清单的文件。
     服务端会重算文件名里的令牌哈希，不匹配 / 已登记 / 不是本工具命名的文件一律不动。 */
  async function 清理上传文件(来, 令牌, 路径们) {
    if (!是数组(路径们) || !路径们.length || !来 || !令牌) return { ok: true, 移走: [], 跳过: [] };
    try {
      var r = await fetch('/api/media-discard', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 工程: 来.project, 仓: 来.vault, 令牌: 令牌, 作用域: 'tpl-make', 文件: 路径们 })
      });
      var d = null;
      try { d = await r.json() } catch (e) {}
      if (!d || d.ok !== true) return { ok: false, 移走: [], 跳过: [], 错: (d && (d.error || d.错)) || ('HTTP ' + r.status) };
      var 移走 = 是数组(d.移走) ? d.移走 : [];
      var 跳过 = 是数组(d.跳过) ? d.跳过 : [];
      /* 「已登记，未动」是正常保留；其余跳过（令牌不符 / 不存在 / 移动失败）
         都不能当成已回收。回执原样带回，调用方要看得见。 */
      var 真跳过 = 跳过.filter(function (x) {
        var 因 = String((x && x.原因) || '');
        return !/^(已登记|文件不存在)/.test(因);
      });
      return { ok: 真跳过.length === 0, 移走: 移走, 跳过: 跳过, 错: 真跳过.length ? '有 ' + 真跳过.length + ' 个文件未回收' : '' };
    } catch (e) { return { ok: false, 移走: [], 跳过: [], 错: String((e && e.message) || e) } }
  }
  async function 收集模板素材(参) {
    var 清 = 媒体库清单();
    if (!清) {
      try { if (typeof 媒体库读 === 'function') await 媒体库读() } catch (e) {}
      清 = 媒体库清单();
    }
    if (!清 || !是数组(清.条目)) return { 包: [], 缺: ['媒体库未连接'], 超限: [] };
    var 码们 = 模板引用码们(参, 码集(清.条目)), 包 = [], 缺 = [], 超限 = [], 总 = 0;
    var 单限 = 8 * 1024 * 1024, 总限 = 16 * 1024 * 1024;
    for (var i = 0; i < 码们.length; i++) {
      var 码 = 码们[i], 原 = null;
      for (var j = 0; j < 清.条目.length; j++) {
        var b = 清.条目[j];
        if (b && String(b.代号 || b.code) === 码) { 原 = b; break }
      }
      if (!原) { 缺.push(码); continue }
      var 条 = 原;
      try { if (typeof 媒体规范 !== 'undefined' && 媒体规范 && typeof 媒体规范.规范条目 === 'function') 条 = 媒体规范.规范条目(原) } catch (e) {}
      /* 规范条目只给显示面（代号/名/类别/文件/用途名），类型 / 体积 / 关联仍在原条目上；
         两处合并判断，别把 file 误当 link。 */
      var 类型 = String(原.类型 || 条.类型 || ((原.文件 || 条.文件) ? 'file' : 'link'));
      var 文件 = String(原.文件 || 条.文件 || '');
      var 体积 = Number(原.体积 || 条.体积 || 0) || 0;
      var 共用 = { 代号: 码, 名称: 原.名称 || 条.名称 || 条.名 || 码, 类别: 原.类别 || 条.类别 || '',
        用途: 原.用途 || 条.用途 || '', 用途名: 原.用途名 || 条.用途名 || '', 角色: 原.角色 || 条.角色 || '', 表情: 原.表情 || 条.表情 || '',
        关联: 是数组(原.关联) ? 原.关联.slice() : (是数组(条.关联) ? 条.关联.slice() : []),
        适用: 原.适用 || 条.适用 || 'galgame' };
      /* 链接型不抓远程内容：只把链接地址和用途元数据迁到目标库，导入时按同一文件地址复用。 */
      if (类型 === 'link') {
        if (!/^https?:\/\//i.test(文件)) { 缺.push(码 + '（链接地址不合法）'); continue }
        包.push(Object.assign(共用, { 类型: 'link', 文件: 文件, 体积: 0, mime: '', 数据: '' }));
        continue;
      }
      if (类型 !== 'file' || !文件) { 缺.push(码 + '（非文件型不随包）'); continue }
      if (!/^media\//.test(文件)) { 缺.push(码 + '（文件不在 media/）'); continue }
      if (体积 > 单限 || 总 > 总限) { 超限.push(码); continue }
      try {
        var r = await fetch('/' + 文件.replace(/^\/+/, ''), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var buf = await r.arrayBuffer();
        if (buf.byteLength > 单限 || 总 + buf.byteLength > 总限) { 超限.push(码); continue }
        总 += buf.byteLength;
        /* 规范条目只给显示面；用途 / 角色 / 表情 / 关联 / 适用 仍在原条目上。
           少了「用途 / 角色」，目标库会拒收立绘（2026-11-20 定点复验）。 */
        包.push(Object.assign(共用, { 类型: 'file', 文件: 文件,
          体积: buf.byteLength, mime: 文件Mime(文件), 数据: 字节转B64(buf) }));
      } catch (e) { 缺.push(码 + '（读文件失败：' + ((e && e.message) || e) + '）') }
    }
    return { 包: 包, 缺: 缺, 超限: 超限 };
  }
  async function 导出数据带素材(id) {
    var o = 导出数据(id);
    if (!o) return null;
    if (String(id) === 'normal-say') return o;
    try {
      var 收 = await 收集模板素材(o.参数);
      if (收.包.length) {
        o.素材包 = { 版本: 1, 协议: 'eleckoi.tpl-make.media+dataUrl', 条目: 收.包 };
        o.素材包说明 = { 共: 收.包.length, 缺: 收.缺, 超限: 收.超限 };
      } else if (收.缺.length || 收.超限.length) {
        o.素材包说明 = { 共: 0, 缺: 收.缺, 超限: 收.超限 };
      }
    } catch (e) { o.素材包说明 = { 共: 0, 缺: ['素材打包失败：' + ((e && e.message) || e)] } }
    return o;
  }
  function 码字母(码) { var m = /^#([A-Z])([1-9][0-9]{0,3})$/.exec(String(码 || '').toUpperCase()); return m ? m[1] : '' }
  function 码数字(码) { var m = /^#([A-Z])([1-9][0-9]{0,3})$/.exec(String(码 || '').toUpperCase()); return m ? Number(m[2]) : 0 }
  function 下一个码(清, 码) {
    var 字 = 码字母(码) || 'L', 上 = 0;
    (清.条目 || []).forEach(function (b) { var c = String((b && (b.代号 || b.code)) || ''); if (码字母(c) === 字) 上 = Math.max(上, 码数字(c)) });
    if (清.序号 && 清.序号[字]) 上 = Math.max(上, Number(清.序号[字]) || 0);
    return '#' + 字 + (上 + 1);
  }
  async function 同内容素材(已, 项, 字节, 缓存) {
    if (!已) return false;
    var 链接 = String(项 && 项.类型 || 'file') === 'link';
    if (链接) return String(已.类型 || '') === 'link' && String(已.文件 || '') === String(项.文件 || '');
    if (String(已.类型 || '') === 'link' || !已.文件) return false;
    var 项哈 = String(项 && 项.哈希 || '').toLowerCase(), 已哈 = String(已.哈希 || '').toLowerCase();
    if (项哈 && 已哈) return 项哈 === 已哈;
    if (Number(已.体积) > 0 && 字节 && Number(已.体积) !== 字节.length) return false;
    缓存 = 缓存 || {};
    var 键 = String(已.文件);
    var 旧 = 缓存[键];
    if (!旧) {
      try {
        var r = await fetch('/' + 键.replace(/^\/+/, ''), { cache: 'no-store' });
        if (!r.ok) return false;
        旧 = new Uint8Array(await r.arrayBuffer());
        缓存[键] = 旧;
      } catch (e) { return false }
    }
    if (旧.length !== 字节.length) return false;
    for (var i = 0; i < 旧.length; i++) if (旧[i] !== 字节[i]) return false;
    return true;
  }
  async function 上传模板素材(项, 来, 令牌) {
    if (!仍来源(来)) throw new Error('工程或卡已切换，本次导入已停止');
    var mime = 项.mime || 文件Mime(项.文件 || 项.名称 || '');
    var dataUrl = 'data:' + mime + ';base64,' + String(项.数据 || '').replace(/^data:[^,]*,/, '');
    var r = await fetch('/api/media', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dataUrl: dataUrl,
        name: String(项.名称 || 项.代号 || '模板素材'),
        scope: { project: 来.project, vault: 来.vault, type: 'tpl-make' },
        token: 令牌
      })
    });
    var d = null;
    try { d = await r.json() } catch (e) {}
    if (!仍来源(来)) throw new Error('工程或卡已切换，本次导入已停止');
    if (!d || !d.ok || !d.path) throw new Error((d && (d.error || d.错)) || ('HTTP ' + r.status));
    return d;
  }
  /* 素材包条目 → 媒体清单字段（和 媒体清单.js 同一套字段名）。
     导出侧现在会带 用途 / 角色 / 表情 / 关联；老包只带 用途名 时，
     立绘从「立绘_角色_表情」反推，避免目标库因缺角色名拒收。 */
  function 素材项字段(项, 用码) {
    var 类别 = String(项.类别 || '立绘');
    var 用途 = String(项.用途 || 项.用途名 || '');
    var 角色 = String(项.角色 || '');
    var 表情 = String(项.表情 || '');
    if (类别 === '立绘') {
      if (用途.indexOf('立绘_') === 0) {
        var 段 = 用途.split('_');
        if (段.length >= 3) { if (!角色) 角色 = 段[1]; if (!表情) 表情 = 段[2] }
      }
      if (!用途 && 角色) 用途 = '立绘_' + 角色 + '_' + (表情 || '平静');
    }
    var 名称 = String(项.名称 || (角色 ? (角色 + '（' + (表情 || '平静') + '）') : 用码));
    return { 类别: 类别, 用途: 用途, 角色: 角色, 表情: 表情, 名称: 名称 };
  }
  function 素材项问题(项, 原码) {
    var 类 = String(项.类别 || '');
    var 字段 = 素材项字段(项, 原码);
    if (类 === '立绘') {
      if (!字段.角色) return '立绘缺少角色名';
      if (!字段.用途) return '立绘缺少用途';
    }
    if (String(项.类型 || 'file') === 'link') {
      if (!/^https?:\/\//i.test(String(项.文件 || ''))) return '链接型缺少 http(s) 地址';
    } else if (!项.数据) return '缺少文件数据';
    return '';
  }
  function 包扩展(项, 链接) {
    var s = String(项.扩展 || '').replace(/^[.]/, '').toLowerCase();
    if (/^[a-z0-9]{1,5}$/.test(s)) return s;
    var f = String(项.文件 || '').split('?')[0].split('#')[0];
    var m = /[.]([A-Za-z0-9]{1,5})$/.exec(f);
    if (m) return m[1].toLowerCase();
    var mt = String(项.mime || '').toLowerCase();
    if (mt.indexOf('png') >= 0) return 'png';
    if (/jpe?g/.test(mt)) return 'jpg';
    if (mt.indexOf('webp') >= 0) return 'webp';
    if (mt.indexOf('gif') >= 0) return 'gif';
    if (mt.indexOf('mpeg') >= 0) return 'mp3';
    if (mt.indexOf('ogg') >= 0) return 'ogg';
    if (mt.indexOf('wav') >= 0) return 'wav';
    if (mt.indexOf('mp4') >= 0) return 'mp4';
    if (mt.indexOf('webm') >= 0) return 'webm';
    return 链接 ? '' : 'bin';
  }
  function 构造素材条(项, 用码, 文件, 体积, 链接, id) {
    var 字段 = 素材项字段(项, 用码);
    var 条 = {
      id: id, code: 用码, 名称: 字段.名称, 类别: 字段.类别,
      类型: 链接 ? 'link' : 'file', 文件: 文件,
      用途: 字段.用途, 角色: 字段.角色, 表情: 字段.表情,
      原始文件名: String(项.原始文件名 || 项.文件名 || ''),
      体积: 链接 ? 0 : 体积, 扩展: 包扩展(项, 链接),
      哈希: String(项.哈希 || '').toLowerCase(),
      适用: String(项.适用 || 'galgame'),
      轨道: String(项.轨道 || ''),
      播放: 项.播放, 触发: 项.触发,
      关联: 是数组(项.关联) ? 项.关联.slice() : [],
      效果: 项.效果, 说明: String(项.说明 || ''),
      状态: (String(项.状态) === 'ok' || String(项.状态) === '待绑定') ? String(项.状态) : undefined,
      创建: 项.创建, 更新: 项.更新, 图片显示: 项.图片显示
    };
    Object.keys(条).forEach(function (k) { if (条[k] === undefined) delete 条[k] });
    var api = 媒体清单API();
    return api ? api.规范条(条) : 条;
  }
  function 取唯一id(清, 计划, 用码) {
    var 已 = Object.create(null);
    (清.条目 || []).forEach(function (b) { if (b && b.id) 已[String(b.id)] = 1 });
    (计划 || []).forEach(function (p) { if (p.id) 已[String(p.id)] = 1 });
    var 基 = 'tpl-' + String(用码 || '').replace('#', ''), id = 基, n = 2;
    while (已[id]) { id = 基 + '-' + n; n++ }
    return id;
  }
  async function 落地模板素材(包们, 来) {
    if (!是数组(包们) || !包们.length) return { ok: true, 重映射: {}, 落地: [], 复用: [] };
    来 = 来 || 捕获来源();
    if (!仍来源(来)) return { ok: false, moved: true, 错: '工程或卡已切换，本次导入已停止' };
    var api = 媒体清单API();
    if (!api) return { ok: false, 错: '媒体清单.js 没加载，无法导入模板素材' };
    var 单限 = Number(api.单文件上限) || 20 * 1024 * 1024;
    var 总限 = Number(api.总量上限) || 200 * 1024 * 1024;
    /* ① 整包预检：代号、字段、base64、体积、包内同代号异内容全部在联网 / 上传前处理。
       包内重复的同代号同内容条目只留一条；同代号不同内容没有安全的映射方式，整包拒绝。 */
    var 唯一 = [], 见码 = Object.create(null), 总 = 0;
    for (var i0 = 0; i0 < 包们.length; i0++) {
      var 项 = 包们[i0] || {};
      var 原码 = String(项.代号 || 项.code || '').trim().toUpperCase();
      if (!原码) return { ok: false, 错: '素材包第 ' + (i0 + 1) + ' 条没有代号' };
      if (!/^#[A-Z][1-9][0-9]{0,3}$/.test(原码)) return { ok: false, 错: '素材「' + 原码 + '」代号写法不对（要 # + 字母 + 数字，如 #L1）' };
      var 链接 = String(项.类型 || 'file') === 'link';
      var 字段 = 素材项字段(项, 原码);
      var 问 = 素材项问题(项, 原码);
      if (问) return { ok: false, 错: '素材「' + 原码 + '」不合格：' + 问 };
      var 字节 = null;
      if (!链接) {
        try { 字节 = base64字节(项.数据) } catch (e) { return { ok: false, 错: '素材「' + 原码 + '」数据不是合法 base64' } }
        if (!字节.length) return { ok: false, 错: '素材「' + 原码 + '」文件数据为空' };
        if (字节.length > 单限) return { ok: false, 错: '素材「' + 原码 + '」超过单文件上限 ' + Math.round(单限 / 1048576) + 'MB' };
        总 += 字节.length;
        if (总 > 总限) return { ok: false, 错: '素材包总量超过 ' + Math.round(总限 / 1048576) + 'MB 上限' };
      }
      var 等价键 = JSON.stringify([链接 ? 'link' : 'file', String(项.文件 || ''), 链接 ? '' : String(项.数据 || ''),
        String(项.哈希 || ''), 字段.名称, 字段.类别, 字段.用途, 字段.角色, 字段.表情,
        是数组(项.关联) ? 项.关联.slice() : [], String(项.适用 || ''), String(项.轨道 || ''),
        项.播放, 项.触发, 项.效果, String(项.说明 || ''), String(项.原始文件名 || 项.文件名 || ''),
        String(项.扩展 || ''), 项.图片显示, 项.创建, 项.更新, String(项.状态 || '')]);
      if (见码[原码]) {
        if (见码[原码].等价键 !== 等价键) return { ok: false, 错: '素材包内代号 ' + 原码 + ' 出现多次且内容不同，整包拒绝（请先改代号）' };
        continue;
      }
      var p = { 项: 项, 原码: 原码, 字段: 字段, 链接: 链接, 字节: 字节, 体积: 链接 ? 0 : 字节.length, 等价键: 等价键 };
      见码[原码] = p;
      唯一.push(p);
    }
    /* ② 读服务端此刻的清单作为基线；后面的预检、上传、写入都钉在这个工程 / 卡上。 */
    var 快;
    try { 快 = await 读媒体清单快照(来) }
    catch (e) { return { ok: false, moved: !仍来源(来), 错: (e && e.message) || e } }
    if (!仍来源(来)) return { ok: false, moved: true, 错: '工程或卡已切换，本次导入已停止' };
    var 清 = 快.清单;
    var 已码 = Object.create(null), 已名 = Object.create(null), 已用途 = Object.create(null), 已用 = Object.create(null);
    var 序号 = Object.assign({}, 清.序号 || {});
    (清.条目 || []).forEach(function (b) {
      var c = String(b && (b.code || b.代号) || '');
      if (c) { 已码[c] = b; 已用[c] = 1; var 字 = 码字母(c); if (字) 序号[字] = Math.max(Number(序号[字]) || 0, 码数字(c)); }
      if (b && b.名称) 已名[String(b.名称)] = b;
      if (b && b.用途) 已用途[String(b.用途)] = b;
    });
    function 分配码(原码) {
      var 字 = 码字母(原码) || 'L', n = Number(序号[字]) || 0, c;
      do { n++; c = '#' + 字 + n } while (已用[c]);
      已用[c] = 1; 序号[字] = n;
      return c;
    }
    /* ③ 定计划：能复用就复用；同代号异内容换同类新代号；同名 / 同用途异内容在上传前拒绝。 */
    var 计划 = [], 重映射 = {}, 复用 = [], 计划名 = Object.create(null), 计划用途 = Object.create(null), 缓存 = {};
    for (var i = 0; i < 唯一.length; i++) {
      var p = 唯一[i], 已有码 = 已码[p.原码], 同名, 同用;
      if (已有码 && await 同内容素材(已有码, p.项, p.字节, 缓存)) { 复用.push(p.原码); continue }
      同名 = 已名[p.字段.名称];
      if (同名) {
        if (await 同内容素材(同名, p.项, p.字节, 缓存)) { 重映射[p.原码] = String(同名.code || 同名.代号); 复用.push(p.原码); continue }
        return { ok: false, 错: '名称「' + p.字段.名称 + '」已被同库另一素材占用且内容不同，整包拒绝（请先改名）' };
      }
      if (p.字段.用途) {
        同用 = 已用途[p.字段.用途];
        if (同用) {
          if (await 同内容素材(同用, p.项, p.字节, 缓存)) { 重映射[p.原码] = String(同用.code || 同用.代号); 复用.push(p.原码); continue }
          return { ok: false, 错: '用途「' + p.字段.用途 + '」已被同库另一素材占用且内容不同，整包拒绝' };
        }
      }
      var 计划同名 = 计划名[p.字段.名称];
      if (计划同名) {
        if (计划同名.等价键 === p.等价键) { 重映射[p.原码] = 计划同名.用码; 复用.push(p.原码); continue }
        return { ok: false, 错: '素材包内两条「' + p.字段.名称 + '」内容不同，整包拒绝' };
      }
      if (p.字段.用途 && 计划用途[p.字段.用途]) {
        var 计划同用 = 计划用途[p.字段.用途];
        if (计划同用.等价键 === p.等价键) { 重映射[p.原码] = 计划同用.用码; 复用.push(p.原码); continue }
        return { ok: false, 错: '素材包内两条用途「' + p.字段.用途 + '」内容不同，整包拒绝' };
      }
      p.用码 = 已有码 ? 分配码(p.原码) : p.原码;
      if (!已有码) 已用[p.原码] = 1;
      if (p.用码 !== p.原码) 重映射[p.原码] = p.用码;
      p.id = 取唯一id(清, 计划, p.用码);
      p.占位 = 'media/tpl-' + p.用码.replace('#', '') + (包扩展(p.项, p.链接) ? ('.' + 包扩展(p.项, p.链接)) : '');
      p.计划条 = 构造素材条(p.项, p.用码, p.占位, p.体积, p.链接, p.id);
      计划.push(p);
      计划名[p.字段.名称] = p;
      if (p.字段.用途) 计划用途[p.字段.用途] = p;
    }
    if (!计划.length) return { ok: true, 重映射: 重映射, 落地: [], 复用: 复用, 指纹: 快.指纹 };
    var 预清 = 深(清);
    for (var v = 0; v < 计划.length; v++) {
      预清.条目.push(计划[v].计划条);
      var 字0 = 码字母(计划[v].用码);
      if (字0) 预清.序号[字0] = Math.max(Number(预清.序号[字0]) || 0, 码数字(计划[v].用码));
    }
    var 预校 = api.清单校验(预清);
    if (!预校.ok) return { ok: false, 错: '素材包预检未通过：' + (预校.错误 || []).join('；') };
    /* ④ 全部通过后才上传；任何一件失败都不写清单，模板也不会保存。
       已上传但尚未登记的文件用同一令牌回收到工程 .trash，既不留孤立文件，也不碰别人的文件。 */
    var 令牌 = 新令牌(), 上载 = Object.create(null), 本次上传 = [];
    async function 回收本次(结果) {
      if (本次上传.length) {
        var 回 = null;
        try { 回 = await 清理上传文件(来, 令牌, 本次上传) } catch (e) { 回 = { ok: false, 错: String((e && e.message) || e) } }
        if (回 && 回.ok === true) {
          结果.已回收 = 本次上传.slice();
          if (回.跳过 && 回.跳过.length) 结果.回收跳过 = 回.跳过;
        } else {
          结果.回收失败 = 本次上传.slice();
          if (回 && 回.跳过 && 回.跳过.length) 结果.回收跳过 = 回.跳过;
          if (回 && 回.错) 结果.回收错 = 回.错;
        }
      }
      return 结果;
    }
    for (var u = 0; u < 计划.length; u++) {
      var pu = 计划[u];
      if (pu.链接) continue;
      try {
        var 上 = await 上传模板素材(pu.项, 来, 令牌);
        上载[pu.用码] = String(上.path || '');
        if (!上载[pu.用码]) throw new Error('服务端没有返回文件路径');
        本次上传.push(上载[pu.用码]);
      } catch (e) {
        return await 回收本次({ ok: false, moved: !仍来源(来), 错: '素材「' + pu.原码 + '」导入失败：' + ((e && e.message) || e) + '（素材清单没有改动）' });
      }
    }
    if (!仍来源(来)) return await 回收本次({ ok: false, moved: true, 错: '工程或卡已切换，本次导入已停止（上传文件已回收）' });
    /* ⑤ 用真实路径重建条目，整份校验一次，再带基线指纹一次写入。 */
    var 新清 = 深(清), 落地 = [];
    for (var w = 0; w < 计划.length; w++) {
      var pw = 计划[w];
      var 文件 = pw.链接 ? String(pw.项.文件 || '') : 上载[pw.用码];
      var 条 = 构造素材条(pw.项, pw.用码, 文件, pw.体积, pw.链接, pw.id);
      新清.条目.push(条);
      var 字1 = 码字母(pw.用码);
      if (字1) 新清.序号[字1] = Math.max(Number(新清.序号[字1]) || 0, 码数字(pw.用码));
      落地.push({ 代号: pw.用码, 文件: 文件, 类型: pw.链接 ? 'link' : 'file' });
    }
    var 校 = api.清单校验(新清);
    if (!校.ok) return await 回收本次({ ok: false, 错: '素材已上传，但清单校验未通过（未写入）：' + (校.错误 || []).join('；'), 已上传: 落地 });
    var 写;
    try { 写 = await 写媒体清单带基线(新清, 快.指纹, 来) }
    catch (e) { return await 回收本次({ ok: false, moved: !仍来源(来), 错: '素材清单保存失败：' + ((e && e.message) || e), 已上传: 落地 }) }
    return { ok: true, 重映射: 重映射, 落地: 落地, 复用: 复用, 指纹: 写.指纹,
      令牌: 令牌, 上传: 本次上传.slice() };
  }
  /* 模板写入失败时，只撤本次新增、当前卡不再引用、且文件/条目仍是本次落地的素材。
     先重读清单拿最新基线；任何冲突都不覆盖，原样提示让作者核对。
     上传文件在清单撤销后再按同一令牌回收，回执里的「跳过」不算成功。 */
  async function 撤回落库素材(来, 落) {
    var 记 = { ok: true, 已撤: [], 保留: [], 未找到: [], 回收: { ok: true, 移走: [], 跳过: [] }, 错: '' };
    var 落地 = (落 && 是数组(落.落地)) ? 落.落地 : [];
    if (!落地.length) return 记;
    if (!仍来源(来)) { 记.ok = false; 记.错 = '工程或卡已切换，本次新增素材未自动撤销；请回原工程核对'; return 记 }
    var api = 媒体清单API();
    if (!api) { 记.ok = false; 记.错 = '媒体清单.js 没加载，无法撤销本次素材'; return 记 }
    var 快;
    try { 快 = await 读媒体清单快照(来) }
    catch (e) { 记.ok = false; 记.错 = '读不到最新素材库，未自动撤销：' + ((e && e.message) || e); return 记 }
    if (!仍来源(来)) { 记.ok = false; 记.错 = '工程或卡已切换，本次新增素材未自动撤销；请回原工程核对'; return 记 }
    var 清 = 快.清单, 卡文 = '';
    try { 卡文 = JSON.stringify(来.card || {}) } catch (e) { 卡文 = '' }
    /* 保存失败可能是「服务端已写、客户端没收到回执」。撤素材前再看一眼服务端卡：
       若模板已经落到盘上并引用本次素材，就不能删。读不到就明说，不冒险。 */
    if (typeof STORE !== 'undefined' && STORE && STORE.live === true && typeof fetch === 'function') {
      try {
        var 卡r = await fetch('/api/card', { cache: 'no-store' });
        var 卡d = await 卡r.json();
        if (!卡r.ok || !卡d || 卡d.ok !== true || !卡d.card || typeof 卡d.card !== 'object') throw new Error('HTTP ' + 卡r.status);
        if (!仍来源(来)) { 记.ok = false; 记.错 = '工程或卡已切换，本次新增素材未自动撤销；请回原工程核对'; return 记 }
        卡文 += String.fromCharCode(10) + JSON.stringify(卡d.card);
      } catch (e) {
        记.ok = false;
        记.错 = '读不到最新卡，无法确认素材是否仍被引用，未自动撤销：' + ((e && e.message) || e);
        return 记;
      }
    }
    var 删 = Object.create(null);
    for (var i = 0; i < 落地.length; i++) {
      var x = 落地[i], code = String(x && x.代号 || '').trim().toUpperCase();
      if (!code) continue;
      var 条 = null;
      (清.条目 || []).forEach(function (b) {
        if (!条 && String(b && (b.code || b.代号) || '').trim().toUpperCase() === code) 条 = b;
      });
      if (!条) { 记.未找到.push(code); continue }
      /* 只删本次落地的那一条：文件名必须仍是导入时记下的那个。 */
      if (String(条.文件 || '') !== String(x.文件 || '')) { 记.保留.push({ 代号: code, 原因: '文件已被其他保存改动' }); continue }
      /* 卡里任何地方还引用这个完整代号就保留（颜色 / 长代号不算）。 */
      var 引 = new RegExp(code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![0-9])');
      if (引.test(卡文)) { 记.保留.push({ 代号: code, 原因: '仍被卡引用' }); continue }
      删[code] = 条;
    }
    var 删码 = Object.keys(删);
    if (!删码.length) return 记;
    var 新清 = 深(清);
    新清.条目 = (新清.条目 || []).filter(function (b) {
      var c = String(b && (b.code || b.代号) || '').trim().toUpperCase();
      return !删[c];
    });
    var 校 = api.清单校验(新清);
    if (!校.ok) {
      记.ok = false;
      记.错 = '撤销后素材清单校验未通过，未写入：' + ((校.错误 || []).join('；') || '未知原因');
      记.保留 = 记.保留.concat(删码.map(function (c) { return { 代号: c, 原因: '校验未通过' } }));
      return 记;
    }
    try { await 写媒体清单带基线(新清, 快.指纹, 来) }
    catch (e) {
      记.ok = false;
      记.错 = '素材清单已被其他窗口更新，未自动撤销（未覆盖）：' + ((e && e.message) || e);
      记.保留 = 记.保留.concat(删码.map(function (c) { return { 代号: c, 原因: '清单冲突，未覆盖' } }));
      return 记;
    }
    记.已撤 = 删码;
    if (落.令牌 && 是数组(落.上传) && 落.上传.length) {
      var 回 = null;
      try { 回 = await 清理上传文件(来, 落.令牌, 落.上传) } catch (e) { 回 = { ok: false, 错: String((e && e.message) || e) } }
      记.回收 = 回 || { ok: false, 错: '没有回收回执' };
      if (!记.回收.ok) {
        记.ok = false;
        记.错 = '素材清单已撤销，但上传文件未全部回收：' + (记.回收.错 || JSON.stringify(记.回收.跳过 || []));
      }
    }
    return 记;
  }
  function 替换素材码(v, 映射) {
    if (!映射 || !Object.keys(映射).length) return v;
    if (typeof v === 'string') {
      /* 一趟替换：只认完整代号，并且替换结果不会再被下一轮映射命中。
         旧写法按映射键逐个 split/join，#A1→#A2 之后又被 #A2→#A3 命中，
         既会串改，也会把颜色 / 长代号的前缀一起改掉。 */
      return v.replace(新素材码正则(), function (码) {
        return Object.prototype.hasOwnProperty.call(映射, 码) ? String(映射[码]) : 码;
      });
    }
    if (是数组(v)) return v.map(function (x) { return 替换素材码(x, 映射) });
    if (是对象(v)) { var o = {}; Object.keys(v).forEach(function (k) { o[k] = 替换素材码(v[k], 映射) }); return o }
    return v;
  }
  async function 导出模板(id) {
    var o = await 导出数据带素材(id);
    if (!o) {
      var 错 = (String(id) === 'normal-say') ? '还没有保存过普通卡模板（或已存参数不合法）' : '没有可导出的模板数据';
      if (String(id) === 'normal-say') 普通记话(错, true);
      说(错);
      return false;
    }
    var 好 = 下载('模板-' + o.名 + '.json', JSON.stringify(o, null, 2));
    var 尾 = '';
    try {
      var 说明 = o.素材包说明 || {};
      var 随包 = (o.素材包 && 是数组(o.素材包.条目)) ? o.素材包.条目.length : 0;
      var 缺 = 是数组(说明.缺) ? 说明.缺 : [];
      var 超限 = 是数组(说明.超限) ? 说明.超限 : [];
      if (随包 || 缺.length || 超限.length) {
        var 段 = ['实际随包素材 ' + 随包 + ' 件'];
        if (缺.length) 段.push('缺失/读取失败 ' + 缺.length + ' 件：' + 缺.slice(0, 3).join('、'));
        if (超限.length) 段.push('超限 ' + 超限.length + ' 件：' + 超限.slice(0, 3).join('、') + '（单件 8MiB、合计 16MiB）');
        尾 = '（' + 段.join('；') + '）';
      }
    } catch (e) {}
    说(好 ? ('已导出「' + o.名 + '」模板 JSON' + 尾) : '导出失败（这个环境不能下载）');
    return 好;
  }

  /* ---------------- 素材 / BGM ---------------- */
  function 已绑定们() {
    var 清 = 媒体库清单();
    if (!清 || !是数组(清.条目)) return [];
    /* 媒体清单.js 规范清单 的条目主键是 code（不是 代号）；
       这里统一走 媒体规范.规范条目，避免素材下拉只剩「（不绑）」。
       只看「已登记且已绑定」的条目，和媒体库页同一口径。 */
    return 清.条目.filter(function (b) {
      return b && (b.代号 || b.code) && (是数组(b.关联) ? b.关联.length : String(b.关联 || '').trim());
    }).map(function (b) {
      try { if (typeof 媒体规范 !== 'undefined' && 媒体规范 && typeof 媒体规范.规范条目 === 'function') return 媒体规范.规范条目(b) } catch (e) {}
      return Object.assign({}, b, { 代号: b.代号 || b.code });
    });
  }
  function 素材候选(id) {
    var 定 = 定义(id) || {};
    var 要 = 定.素材类 || [];
    var 全 = 已绑定们();
    return 全.filter(function (b) {
      var 类 = String(b.类别 || '');
      return 要.some(function (k) { return k === 类 || k.indexOf(类) === 0 || 类.indexOf(k) === 0 });
    });
  }
  /* 模板素材槽：图片/音频走内置素材选择器；视频走共用素材选取器（卡内 #V 或角色库原片 asset://）。
     保存只走模板现有 写模板持久 → STORE.saveCard(候选卡,{原文修订:true})，成功后写回 CARDINFO，刷新可重开。 */
  function 模板素材类型(用途) {
    var u = String(用途 || '');
    if (u === '视频') return '视频';
    if (u === 'BGM' || u === '音效' || u === '音乐' || u === '环境音' || u === '音频') return '音频';
    return '图片';
  }
  function 模板素材选择用途(用途) {
    var u = String(用途 || '');
    if (u === 'BGM' || u === '音乐' || u === '音频') return 'music';
    if (u === '音效' || u === '环境音') return 'ambient';
    if (u === '立绘') return 'portrait';
    if (u === 'CG') return 'cg';
    return 'background';
  }
  function 模板素材选择值(条) {
    if (!条 || typeof 条 !== 'object') return '';
    var 原 = (条.原片 && typeof 条.原片 === 'object') ? 条.原片 : ((条.original && typeof 条.original === 'object') ? 条.original : null);
    var 值 = 条.code || 条.代号 || 条.码 || (原 && (原.reference || 原.引用)) || 条.reference || 条.引用 || '';
    if (!值 && 条.条目 && typeof 条.条目 === 'object') return 模板素材选择值(条.条目);
    return String(值 || '').trim();
  }
  var 模板内置素材选择器 = null;
  function 关模板内置素材选择器() {
    var 包 = 模板内置素材选择器;
    模板内置素材选择器 = null;
    if (!包) return;
    try { 包.选.destroy() } catch (e) {}
    try { 包.挂.remove() } catch (e) {}
  }
  function 模板素材保存(id, 用途, 值, 根, 成功话) {
    if (!id || !用途) { 说('素材槽缺少模板或用途，未保存'); return Promise.resolve(false) }
    var t = 读模板(id), 参 = 深(t.参数 || {});
    var 素 = (参.素材 && typeof 参.素材 === 'object' && !是数组(参.素材)) ? 参.素材 : {};
    素[用途] = String(值 == null ? '' : 值);
    参.素材 = 素;
    var 来 = 捕获来源();
    if (!来.card) { 说('卡还没加载，素材没有保存'); return Promise.resolve(false) }
    return 写模板持久(id, 参, { 原文修订: true }, 来).then(function (r) {
      if (!r || r.ok !== true) {
        说('素材没有保存：' + ((r && (r.错 || r.话)) || '保存接口未确认'));
        try { 模板重画(根) } catch (e) {}
        return false;
      }
      说(成功话 || ('已绑定「' + 用途 + '」素材' + (值 ? ('：' + 值) : '')));
      try { 模板重画(根) } catch (e) {}
      return true;
    }, function (e) {
      说('素材没有保存：' + ((e && e.message) || e));
      try { 模板重画(根) } catch (e2) {}
      return false;
    });
  }
  function 开模板内置素材选择器(id, 用途, 根) {
    var 类 = 模板素材类型(用途);
    if (类 === '视频') { 开模板视频素材选择器(id, 用途, 根); return }
    if (typeof window === 'undefined' || typeof window.创建内置素材选择器 !== 'function') {
      说('内置素材选择器还没加载 —— 刷新工作台再试');
      return;
    }
    var 素 = (读模板(id).参数 || {}).素材 || {};
    var 现 = String(素[用途] || '');
    关模板内置素材选择器();
    var 挂 = document.createElement('div');
    挂.hidden = true;
    document.body.appendChild(挂);
    var 包 = { 挂: 挂, 选: null };
    try {
      包.选 = window.创建内置素材选择器(挂, {
        store: (typeof STORE !== 'undefined' ? STORE : undefined),
        use: 模板素材选择用途(用途),
        allowCategorySwitch: false,
        getValue: function () { return { code: 现 }; },
        onBind: function (条) {
          var 值 = 模板素材选择值(条);
          if (!值) throw new Error('素材保存后没有返回媒体代号或原片引用');
          return 模板素材保存(id, 用途, 值, 根, '已绑定「' + 用途 + '」素材：' + 值).then(function (好) {
            if (!好) throw new Error('模板没有保存，素材未绑定');
            setTimeout(function () { if (模板内置素材选择器 === 包) 关模板内置素材选择器(); }, 0);
            return true;
          });
        }
      });
    } catch (e) {
      try { 挂.remove() } catch (e2) {}
      说('打开素材选择器失败：' + ((e && e.message) || e));
      return;
    }
    模板内置素材选择器 = 包;
    包.选.trigger.style.display = 'none';
    try { 包.选.setValue({ code: 现 }); } catch (e) {}
    Promise.resolve(包.选.open()).catch(function (e) {
      说('打开素材选择器失败：' + ((e && e.message) || e));
    });
  }
  function 开模板视频素材选择器(id, 用途, 根) {
    if (typeof 素材选择器 === 'undefined' || !素材选择器 || typeof 素材选择器.打开 !== 'function') {
      说('共用素材选取器没加载 —— 刷新工作台再试');
      return;
    }
    var 素 = (读模板(id).参数 || {}).素材 || {};
    var 现 = String(素[用途] || '');
    var 当前 = null;
    if (/^asset:\/\//i.test(现)) 当前 = { 渠道: '角色库', 引用: 现, 格式: /\.webm(?:\?|#|$)/i.test(现) ? 'webm' : 'mp4', 名: 现, 体积: 0 };
    else if (现) 当前 = { 渠道: '卡内', 码: 现, 文件: '', 名: 现, 类别: '视频', 体积: 0 };
    素材选择器.打开({
      标题: '模板素材 · 选择视频',
      槽: '视频',
      当前: 当前,
      有当前: !!现,
      on选: function (sel) {
        var 值 = String((sel && (sel.码 || sel.引用)) || '').trim();
        if (!值) return false;
        模板素材保存(id, 用途, 值, 根, '已绑定「' + 用途 + '」视频：' + 值);
        return true;
      },
      on解绑: function () {
        模板素材保存(id, 用途, '', 根, '已解除「' + 用途 + '」视频绑定');
        return true;
      }
    });
  }
  function 可选BGM们() {
    return 已绑定们().filter(function (b) {
      var 类 = String(b.类别 || '');
      return 类 === 'BGM' || 类 === '环境音' || 类 === '音效';
    }).map(function (b) {
      /* 统一形状走 媒体规范.规范条目（代号/类别/文件/用途名 只有一份口径） */
      if (typeof 媒体规范 !== 'undefined' && 媒体规范 && 媒体规范.规范条目) return 媒体规范.规范条目(b);
      return { 代号: String(b.代号), 名: String(b.名称 || b.用途名 || ''), 类别: String(b.类别 || ''), 文件: String(b.文件 || b.文件路径 || ''), 用途名: String(b.用途名 || '') };
    });
  }
  function 试听(文件) {
    try {
      if (!文件) return false;
      if (typeof Audio !== 'function') return false;
      if (!window.__模板试听) window.__模板试听 = null;
      try { if (window.__模板试听) { window.__模板试听.pause(); window.__模板试听 = null } } catch (e) {}
      var a = new Audio(文件);
      window.__模板试听 = a;
      a.play().catch(function () {});
      return true;
    } catch (e) { return false }
  }

  /* ---------------- 接口声明 / 一键补 ---------------- */
  function 接口们(id) {
    var 定 = 定义(id) || {};
    var 组 = [];
    var 扩 = 扩展(), k = 套件();
    var 面板 = null;
    try { if (扩 && 扩.内建面板) 面板 = 扩.内建面板().filter(function (x) { return x.id === id })[0] || null } catch (e) {}
    if (!面板 && k && k.找面板) { try { 面板 = k.找面板(id) } catch (e2) {} }
    if (面板) {
      var 清单 = null;
      try {
        if (扩 && 扩.是扩展面板 && 扩.是扩展面板(面板)) { var 一 = 扩.接口清单(面板); 清单 = (一 && 一.组) ? 一.组 : 一 }
        else if (k && k.面板接口清单) 清单 = k.面板接口清单(面板);
      } catch (e3) {}
      if (是数组(清单) && 清单.length) 组 = 清单;
    }
    if (!组.length) {
      var 依 = 定.依赖 || {};
      组 = [
        { 键: '变量', 名: '变量名', 说: '装载时缺哪补哪，已有的不动', 项: (依.变量 || []).map(function (x) { return { 文: x, 说: '' } }) },
        { 键: '正则', 名: '正则', 说: '围栏正则由装载生成；媒体代号现算 mdc-* / mstop-*', 项: (依.正则 || []).map(function (x) { return { 文: x, 说: '' } }) },
        { 键: '媒体', 名: '媒体代号', 说: '走媒体库已绑定素材', 项: (依.媒体 || []).map(function (x) { return { 文: x, 说: '' } }) },
        { 键: '词条', 名: '格式词条', 说: '装载时生成 / 更新对应格式词条', 项: (依.设定库 || []).map(function (x) { return { 文: x.标题, 说: '自动生成' } }) }
      ];
    }
    /* 五类接口固定顺序：变量 / 正则 / 媒体 / 格式词条 / 说明（层级与焦点） */
    var 应有 = ['变量', '正则', '媒体', '词条'];
    var 果 = 应有.map(function (k2) {
      var 一 = 组.filter(function (g) { return g && (g.键 === k2 || (k2 === '词条' && (g.键 === '词条' || g.键 === '格式词条'))) })[0];
      return 一 || { 键: k2, 名: k2, 说: '', 项: [] };
    });
    /* 第五类：模板自己的说明（层级 / 遮罩 / 焦点返回 / 导出键） */
    果.push({ 键: '说明', 名: '层级与联动', 说: '这块模板装载后怎么和别的模块配合', 项: [
      { 文: '层级 ' + (Number((读模板(id).参数 || {}).层级) || 0), 说: (typeof 常量 !== 'undefined') ? 常量.层级说明() : '主界面 0 < CG 图鉴 10 < 设置菜单 20（可调）' },
      { 文: '遮罩 ' + (Number((读模板(定.id || id).参数 || {}).遮罩) || 0), 说: '遮罩透明度；0 = 不遮罩' },
      { 文: '导出键 模板制作', 说: '参数存在 card.json 的 模板制作；套装库镜像给「美化 → 套装预览」' }
    ] });
    return 果;
  }
  function 补变量(名) {
    try {
      if (typeof VARS === 'undefined' || !VARS || !是数组(VARS.variables) || typeof newVarItem !== 'function') return false;
      if (VARS.variables.some(function (v) { return v && v.title === 名 })) return false;
      var 果 = (typeof 变量接口 !== 'undefined') ? 变量接口.ensure(VARS, { 名: 名, 类型: 变量接口.推类型(名), 初值: 'false', 说明: 'CG 图鉴解锁：这张 CG 解锁了没有（由事件置位）' }) : null;
      if (!果 || !果.ok) return false;
      try { if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars() } catch (e) {}
      return true;
    } catch (e) { return false }
  }
  function 补接口(id, 根) {
    var 记 = [], 定 = 定义(id) || {};
    /* ① 格式词条：缺的才建，不覆盖作者改过的 */
    var 词们 = (定.依赖 && 定.依赖.设定库) || [];
    try {
      if (typeof CARD !== 'undefined' && CARD && 是数组(CARD.entries) && typeof STORE !== 'undefined' && STORE.create) {
        词们.forEach(function (词) {
          if (!词 || !词.标题) return;
          var 有 = CARD.entries.some(function (e) { return e && e.title === 词.标题 });
          if (有) return;
          var 规 = (typeof 词条接口 !== 'undefined') ? 词条接口.规范({ 标题: 词.标题, 正文: 词.正文 || '', 板: 'concept', 子: 'code', flags: ['keyword', 'public'] }) : null;
          STORE.create(规 ? 规.板 : 'concept', 规 ? 规.子 : 'code', { title: 规 ? 规.标题 : 词.标题, body: 规 ? 规.正文 : (词.正文 || ''), flags: ['keyword', 'public'] }, true);
          记.push('词条「' + 词.标题 + '」');
        });
      }
    } catch (e) {}
    /* ② 变量：CG 图鉴每条 CG 一个 解锁_CG_<名>（布尔，事件置位）；命名走 词条命名.js */
    try {
      if (id === 'gal-cgdex') {
        var 清 = 读模板(id).参数.清单 || [];
        清.forEach(function (x) {
          var 名 = typeof x === 'string' ? x : (x && x.名);
          if (!名) return;
          var 变名 = 词条命名.CG解锁变量(名);
    if (补变量(变名)) 记.push('变量 ' + 变名);
        });
      }
    } catch (e) {}
    说(记.length ? ('补好了：' + 记.join('、')) : '这块模板的接口已经齐了（缺的才补，已有的没动）');
    模板重画(根);
    return { ok: true, 补了: 记 };
  }

  /* ---------------- 导图 CG 双向 ---------------- */
  function 节点们() { try { return (typeof STORY !== 'undefined' && STORY && STORY.图 && 是数组(STORY.图.节点)) ? STORY.图.节点 : [] } catch (e) { return [] } }
  function 节点名(n) { return String((n && (n.标题 || n.id)) || ''); }
  function 导图CG们() {
    var 出 = [];
    节点们().forEach(function (n) {
      if (!n || !n.cg) return;
      if (!n.cg.有) return;
      var 名 = String(n.cg.名 || '').trim() || 节点名(n);
      出.push({ 节点: String(n.id || ''), 节点标题: 节点名(n), 名: 名, 解锁变量: 词条命名.CG解锁变量(名) });
    });
    return 出;
  }
  function CG导入(id, 根) {
    var 们 = 导图CG们();
    var t = 读模板(id || 'gal-cgdex');
    var 参 = t.参数;
    var 旧 = 是数组(参.清单) ? 参.清单 : [];
    var 有 = {};
    旧.forEach(function (x) { var n = typeof x === 'string' ? x : (x && x.名); if (n) 有[n] = 1 });
    var 加 = 0;
    们.forEach(function (c) {
      if (有[c.名]) return;
      参.清单 = 参.清单 || [];
      参.清单.push({ 名: c.名, 节点: c.节点, 代号: '', 解锁: false, 解锁变量: c.解锁变量 });
      加++;
    });
    if (!参.清单) 参.清单 = [];
    写模板(id || 'gal-cgdex', 参);
    说(加 ? ('从导图导入了 ' + 加 + ' 张 CG') : '导图里的 CG 都已经在清单里了');
    模板重画(根);
    return 加;
  }
  function CG跳节点(节点id) {
    try {
      if (typeof STORY === 'undefined' || !STORY) return false;
      STORY.选中 = String(节点id);
      if (typeof 切页 === 'function') 切页('story');
      else if (typeof renderStorymap === 'function') renderStorymap();
      return true;
    } catch (e) { return false }
  }
  function CG改名(旧名, 新名, 根) {
    旧名 = String(旧名 || '').trim(); 新名 = String(新名 || '').trim();
    if (!旧名 || !新名) return { ok: false, 错: '旧名 / 新名都要填' };
    var 改节点 = 0;
    节点们().forEach(function (n) {
      if (n && n.cg && n.cg.有) {
        var 名 = String(n.cg.名 || '').trim() || 节点名(n);
        if (名 === 旧名) { n.cg.名 = 新名; 改节点++ }
      }
    });
    var t = 读模板('gal-cgdex'), 参 = t.参数;
    (是数组(参.清单) ? 参.清单 : []).forEach(function (x) {
      if (typeof x === 'string') return;
      if (x && x.名 === 旧名) { x.名 = 新名; x.解锁变量 = 词条命名.CG解锁变量(新名) }
    });
    写模板('gal-cgdex', 参);
    try { if (typeof 存导图 === 'function') 存导图() } catch (e) {}
    说('改名同步：导图节点改了 ' + 改节点 + ' 个，清单同步；解锁变量名要按新名字重建');
    模板重画(根);
    return { ok: true, 改节点: 改节点 };
  }
  function CG建解锁变量(名) {
    var 变名 = 词条命名.CG解锁变量(名);
    var 好 = 补变量(变名);
    说(好 ? ('建好了解锁变量 ' + 变名 + '（初值 false，等事件置位）') : (变名 + ' 已经有了'));
    return 好;
  }

  /* ---------------- 预览 ---------------- */
  function 预览页(id, 参) {
    参 = 参 || 读模板(id).参数;
    var 扩 = 扩展();
    try {
      if (扩 && id === 'gal-settings' && typeof 扩.设置页 === 'function') return 扩.设置页({ 参数: 参 });
      if (扩 && id === 'gal-cgdex' && typeof 扩.CG页 === 'function') return 扩.CG页({ 参数: 参, 预览: true });
    } catch (e) {}
    /* 内建三块的示意预览（和真面板同骨架，颜色 / 字号 / 圆角 / 层级都按参数走） */
    var 色 = 逃(参.主色 || '#e07a2f'), 号 = Math.max(10, Number(参.字号 || 12)), 圆 = Math.max(0, Number(参.圆角 || 10)), 边 = Math.max(0, Number(参.描边 || 1)), 背 = 逃(参.背景 || 'transparent');
    var 显 = 参.显示项 || {};
    var css = '.tpl-mock{position:relative;width:100%;min-height:170px;background:' + 背 + ';overflow:hidden;font-family:inherit;color:#e9e3f5;padding:10px;box-sizing:border-box}' + C +
      '.tpl-box{background:rgba(18,14,26,.85);border:' + 边 + 'px solid ' + 色 + ';border-radius:' + 圆 + 'px;padding:8px 10px;font-size:' + 号 + 'px}' + C +
      '.tpl-row{display:flex;align-items:center;gap:8px;margin:5px 0}' + C +
      '.tpl-bar{flex:1;height:7px;border-radius:4px;background:rgba(255,255,255,.12);position:relative;overflow:hidden}' + C +
      '.tpl-bar>i{position:absolute;left:0;top:0;bottom:0;width:62%;background:' + 色 + ';border-radius:4px}' + C +
      '.tpl-btn{display:block;width:100%;margin:5px 0;padding:7px 9px;border-radius:' + 圆 + 'px;border:1px solid ' + 色 + ';background:rgba(224,122,47,.12);color:#ffe3c8;text-align:left;font:inherit}' + C +
      '.tpl-stage{height:96px;border-radius:' + 圆 + 'px;border:1px solid ' + 色 + ';background:linear-gradient(180deg,#2a2338,#12101a);display:flex;align-items:flex-end;padding:8px;color:#cfc7e4}';
    var html = '';
    if (id === 'gal-hud') {
      html = '<div class="tpl-mock"><div class="tpl-box">' + C +
        '<div style="font-weight:700">林玥 ' + (显.阶段名 === false ? '' : ('<span style="margin-left:6px;color:' + 色 + '">交好</span>')) + '</div>' + C +
        (显.好感度条 === false ? '' : '<div class="tpl-row"><span>好感度</span><span class="tpl-bar"><i></i></span></div>') + C +
        (显.心墙条 === false ? '' : '<div class="tpl-row"><span>心墙</span><span class="tpl-bar"><i style="width:40%"></i></span></div>') + C +
        (显.story_day === false ? '' : '<div style="opacity:.7">第 7 天</div>') + C +
        '</div></div>';
    } else if (id === 'gal-choice') {
      html = '<div class="tpl-mock"><div class="tpl-box">' +
        '<div class="tpl-btn">① 接过她递来的伞</div><div class="tpl-btn">② 装作没看见</div><div class="tpl-btn">③ 问她要不要一起走</div>' +
        '<div style="opacity:.65;font-size:11px;margin-top:4px">预览示意：真实回复给出三或四项，可以直接输入</div></div></div>';
    } else {
      html = '<div class="tpl-mock"><div class="tpl-box">' +
        (显.标题 === false ? '' : '<div style="font-weight:700;margin-bottom:6px">场景 · 雨夜教室</div>') +
        '<div class="tpl-stage">' + (显.场景窗 === false ? '' : '场景窗（背景 + BGM）') + '</div>' +
        (显.BGM === false ? '' : '<div style="margin-top:6px;opacity:.8">♫ 雨声（#A1）</div>') +
        '</div></div>';
    }
    return { html: html, css: css, js: '' };
  }
  function 预览文档(id, 参) {
    var 页 = 预览页(id, 参);
    return '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#0d0b12;font-family:system-ui,"Microsoft YaHei",sans-serif}' + C + 页.css + '</style></head><body>' + 页.html + '</body></html>';
  }

  /* ---------------- 页面渲染 ---------------- */
  var 界面 = { 展开: {}, 提示: '', 拖: '', 普通提示: '', 普通错: false, 普通忙: false, 普通预览: false, 普通模板名: '' };
  function 展开中(id, 块) { return !!(界面.展开[id + '|' + 块]) }
  function 画开关(块, id, 标) {
    return '<button class="tpl-fold' + (展开中(id, 块) ? ' on' : '') + '" data-tplmake="fold" data-id="' + 逃(id) + '" data-块="' + 块 + '">' + 标 + (展开中(id, 块) ? ' ▾' : ' ▸') + '</button>';
  }
  function 画参数区(id, 参, 定) {
    var 显 = 参.显示项 || {};
    var 键们 = [];
    if (id === 'gal-settings') 键们 = ['标题', '音量', '背景音乐', '文本速度', '返回标题'];
    else if (id === 'gal-cgdex') 键们 = ['名称', '缩略图', '未解锁剪影', '进度'];
    else if (id === 'gal-hud') 键们 = ['好感度条', '心墙条', '阶段名', 'story_day'];
    else if (id === 'gal-choice') 键们 = ['上限提示'];
    else 键们 = ['场景窗', 'BGM', '标题'];
    var h = '<div class="tpl-p">';
    h += '<div class="tpl-lab">显示项</div><div class="tpl-checks">' + 键们.map(function (k) {
      return '<label class="tpl-ck"><input type="checkbox" data-tplmake="param" data-id="' + 逃(id) + '" data-k="显示项.' + 逃(k) + '"' + (显[k] !== false ? ' checked' : '') + '>' + 逃(k) + '</label>';
    }).join('') + '</div>';
    h += '<div class="tpl-grid">';
    h += '<label class="tpl-f"><span>字号</span><input type="number" min="10" max="30" data-tplmake="param" data-id="' + 逃(id) + '" data-k="字号" value="' + 逃(参.字号 || 12) + '"></label>';
    var 位置们 = ['右上', '左上', '下半', '居中', '全屏'];
    h += '<label class="tpl-f"><span>位置</span><select data-tplmake="param" data-id="' + 逃(id) + '" data-k="位置">' + 位置们.map(function (p) { return '<option value="' + p + '"' + (String(参.位置 || '') === p ? ' selected' : '') + '>' + p + '</option>' }).join('') + '</select></label>';
    h += '<label class="tpl-f"><span>层级 z-index</span><input type="number" min="0" max="999" data-tplmake="param" data-id="' + 逃(id) + '" data-k="层级" value="' + 逃(参.层级 == null ? 0 : 参.层级) + '"></label>';
    h += '<label class="tpl-f"><span>遮罩透明度</span><input type="number" min="0" max="1" step="0.05" data-tplmake="param" data-id="' + 逃(id) + '" data-k="遮罩" value="' + 逃(参.遮罩 == null ? 0 : 参.遮罩) + '"></label>';
    h += '</div>';
    h += '<div class="tpl-lab" style="margin-top:8px">美化</div><div class="tpl-grid">';
    h += '<label class="tpl-f" style="grid-column:1/-1"><span>背景（纯色 / 渐变 / 图片代号 #B&#8203;n）</span><input data-tplmake="param" data-id="' + 逃(id) + '" data-k="背景" value="' + 逃(参.背景 || '') + '"></label>';
    h += '<label class="tpl-f"><span>主色</span><input type="color" data-tplmake="param" data-id="' + 逃(id) + '" data-k="主色" value="' + 逃(参.主色 || '#e07a2f') + '"></label>';
    h += '<label class="tpl-f"><span>按钮圆角</span><input type="number" min="0" max="40" data-tplmake="param" data-id="' + 逃(id) + '" data-k="圆角" value="' + 逃(参.圆角 == null ? 10 : 参.圆角) + '"></label>';
    h += '<label class="tpl-f"><span>描边</span><input type="number" min="0" max="6" data-tplmake="param" data-id="' + 逃(id) + '" data-k="描边" value="' + 逃(参.描边 == null ? 1 : 参.描边) + '"></label>';
    h += '<label class="tpl-f"><span>图标</span><input data-tplmake="param" data-id="' + 逃(id) + '" data-k="图标" value="' + 逃(参.图标 || '') + '" placeholder="emoji 或素材代号"></label>';
    h += '<label class="tpl-f"><span>动画时长 ms</span><input type="number" min="0" max="2000" step="20" data-tplmake="param" data-id="' + 逃(id) + '" data-k="动画" value="' + 逃(参.动画 == null ? 200 : 参.动画) + '"></label>';
    h += '</div></div>';
    return h;
  }
  /* 素材槽写入 参数.素材[用途]；玩家前端导出时解析视频代号或角色库原片。 */
  function 画素材区(id) {
    var 定 = 定义(id) || {}, 要 = 定.素材类 || [], 候 = 素材候选(id);
    var t = 读模板(id), 参 = t.参数 || {}, 素 = (参.素材 && typeof 参.素材 === 'object' && !是数组(参.素材)) ? 参.素材 : {};
    var h = '<div class="tpl-p">';
    if (!候.length) h += '<div class="tpl-note">媒体库里还没有「已绑定」的素材 —— 先用下面「＋ 插入素材」登记 / 绑定一个（登记即进媒体库、生成素材词条与正则），或者去「美化 → 媒体库」。</div>';
    function 画用途行(用途, 可选) {
      var 槽候 = 用途 === '视频' ? 已绑定们().filter(function (b) { return b.类别 === '视频'; }) : 候;
      var 现值 = String(素[用途] || '');
      h += '<div class="tpl-matrow"><span>' + 逃(用途) + (可选 ? '（可选）' : '') + '</span>' +
        '<select data-tplmake="mat" data-id="' + 逃(id) + '" data-用途="' + 逃(用途) + '"><option value="">' + (可选 ? '解除绑定' : '（不绑）') + '</option>' +
        (可选 && 现值 && !槽候.some(function (b) { return String(b.代号) === 现值 }) ? '<option value="' + 逃(现值) + '" selected>' + 逃(现值 + ' · 当前') + '</option>' : '') +
        槽候.map(function (b) { return '<option value="' + 逃(b.代号) + '"' + (b.代号 === 现值 ? ' selected' : '') + '>' + 逃(b.代号 + ' · ' + (b.用途名 || b.名称 || '')) + '</option>' }).join('') +
        '</select>' +
        '<button type="button" class="rbtn tiny ghost" data-tplmake="library-slot" data-id="' + 逃(id) + '" data-用途="' + 逃(用途) + '">从素材库选择</button>' +
        (可选 ? '<span class="tpl-note" title="在玩家前端打开此面板后，可以播放绑定的视频。">当前：' + (现值 ? 逃(现值) : '未绑定') + '</span>' : '') +
        '</div>';
    }
    var 已画 = [], 有视频 = false;
    要.forEach(function (用途) {
      if (!用途 || 已画.indexOf(用途) !== -1) return;
      已画.push(用途);
      if (用途 === '视频') 有视频 = true;
      画用途行(用途, false);
    });
    if (!有视频) 画用途行('视频', true);
    h += '<details class="tpl-ins" data-tpl-ins="1"' + (插素开 ? ' open' : '') +
      '><summary>＋ 插入素材（登记 / 绑定，原地展开，不跳页）</summary>';
    try {
      if (typeof 插入素材控件HTML === 'function') {
        h += '<div class="tpl-insbox">' + 插入素材控件HTML((typeof 媒体库API === 'function') ? 媒体库API() : null) + '</div>';
      } else h += '<div class="tpl-note">这一版没有「插入素材」控件（apps.js 没加载？）—— 可以先去「美化 → 媒体库」登记。</div>';
    } catch (e) {
      h += '<div class="tpl-note">插入素材控件这次没画出来：' + 逃((e && e.message) || e) + ' —— 可以先去「美化 → 媒体库」登记。</div>';
    }
    h += '<div class="tpl-note">登记 / 绑定走的就是美化页那套：登记即进媒体库 → 自动生成素材词条与 mdc-* 正则；模板参数里只记代号。</div>';
    h += '</details></div>';
    return h;
  }
  function 画BGM区(id) {
    var 们 = 可选BGM们(), t = 读模板(id), 参 = t.参数, 现 = String(参.BGM || '');
    var h = '<div class="tpl-p">';
    if (!们.length) h += '<div class="tpl-note">媒体库里还没有已绑定的 BGM / 环境音 / 音效 —— 去「美化 → 媒体库」绑定一条（#A&lt;n&gt; 代号）。</div>';
    else {
      h += '<div class="tpl-matrow"><span>BGM / 音效</span><select data-tplmake="bgm" data-id="' + 逃(id) + '"><option value="">（不放）</option>' +
        们.map(function (b) { return '<option value="' + 逃(b.代号) + '"' + (b.代号 === 现 ? ' selected' : '') + '>' + 逃(b.代号 + ' · ' + (b.用途名 || b.名) + '（' + b.类别 + '）') + '</option>' }).join('') + '</select></div>';
    }
    var 中 = 们.filter(function (b) { return b.代号 === 现 })[0];
    h += '<div class="tpl-acts"><button class="rbtn tiny ghost" data-tplmake="试听" data-id="' + 逃(id) + '" data-文件="' + 逃(中 ? 中.文件 : '') + '"' + (中 && 中.文件 ? '' : ' disabled') + '>▶ 试听</button>' +
      '<span class="tpl-note">' + (中 ? ('当前：' + 逃(中.用途名 || 中.名) + '（' + 逃(中.类别) + '）') : '当前：不放 BGM') + ' · 只记代号，装载后由前端播</span></div></div>';
    return h;
  }
  function 画接口区(id) {
    var 组们 = 接口们(id);
    var h = '<div class="tpl-p">';
    var 项 = [];
    组们.forEach(function (g) { 项 = 项.concat((g.项 || []).map(function (x) { return x; })) });
    if (!项.length) h += '<div class="tpl-note">这块模板不需要新接口（纯外观）。</div>';
    if (id === 'gal-cgdex') {
      h += '<div class="tpl-lab">与导图 cg 标记双向</div>';
      var cg们 = 导图CG们();
      if (!cg们.length) h += '<div class="tpl-note">导图里还没有勾「有 CG」的事件 —— 去「思维导图」给事件勾上，再回来点「从导图导入」。</div>';
      else h += '<div class="tpl-cglist">' + cg们.map(function (c) {
        return '<div class="tpl-cgrow"><b>' + 逃(c.名) + '</b><span class="tpl-note">节点：' + 逃(c.节点标题) + '</span>' +
          '<button class="rbtn tiny ghost" data-tplmake="cg跳" data-节点="' + 逃(c.节点) + '">去导图</button>' +
          '<button class="rbtn tiny ghost" data-tplmake="cg变量" data-名="' + 逃(c.名) + '" title="建 解锁_CG_<名>（布尔，初值 false，由事件置位）">建解锁变量</button></div>';
      }).join('') + '</div>';
      h += '<div class="tpl-acts"><button class="rbtn tiny" data-tplmake="cg导入" data-id="gal-cgdex">从导图导入 CG 清单</button>' +
        '<input class="tpl-in" data-tplmake="cg改名旧" placeholder="旧 CG 名">→<input class="tpl-in" data-tplmake="cg改名新" placeholder="新 CG 名">' +
        '<button class="rbtn tiny ghost" data-tplmake="cg改名" data-id="gal-cgdex">改名同步（导图 + 清单）</button></div>';
    }
    h += '<div class="tpl-lab">接口清单（五类）</div><div class="tpl-ifaces">';
    组们.forEach(function (g) {
      h += '<div class="tpl-iface"><b>' + 逃(g.名 || g.键) + '</b><span>' + 逃(g.说 || '') + '</span>' +
        ((g.项 || []).length ? '<ul>' + g.项.map(function (x) { return '<li>' + 逃(x.文) + (x.说 ? (' —— ' + 逃(x.说)) : '') + '</li>' }).join('') + '</ul>' : '') + '</div>';
    });
    h += '</div><div class="tpl-acts"><button class="rbtn tiny" data-tplmake="补接口" data-id="' + 逃(id) + '">✓ 一键补接口（缺哪补哪，不动已有）</button></div>';
    /* 导入模板：文件 / 粘贴 JSON 两条都行 */
    h += '<div class="tpl-lab" style="margin-top:8px">⬆ 导入模板</div><div class="tpl-acts">' +
      '<input type="file" accept="application/json,.json" data-tplmake="file" data-id="' + 逃(id) + '">' +
      '<input class="tpl-in" style="flex:1 1 14em" data-tplmake="importtext" data-id="' + 逃(id) + '" placeholder="或者把模板 JSON 粘在这里">' +
      '<button class="rbtn tiny ghost" data-tplmake="import" data-id="' + 逃(id) + '">导入这段 JSON</button></div>';
    h += '</div>';
    return h;
  }
  function 画卡片(id, 序) {
    var 定 = 定义(id), t = 读模板(id), 参 = t.参数;
    var 已装 = 装了吗(id), 已改 = 改过没装吗(id);
    var h = '<div class="tpl-card" data-tpl-card="' + 逃(id) + '" draggable="true" data-tplmake="dragcard" data-id="' + 逃(id) + '">';
    var 层值 = 定.层级 || 0;
    try {
      var 层表 = 层级表();
      层表.forEach(function (r) {
        if (!r || !r.名) return;
        if (r.名 === 定.名 || 定.名.indexOf(r.名.slice(0, 2)) === 0) 层值 = r.层;
      });
    } catch (e0) {}
    /* 徽标三态（走查 Y1）。三段式说明：用在什么地方 / 怎么改 / 改了影响什么。 */
    var 徽标说明 = '【用在什么地方】这块面板装进卡之后，玩家在主界面看到的就是它（参数只存模板，装载才写进卡）。' +
      '【怎么改】展开下面「⚙ 参数设置」改字号 / 位置 / 层级 / 遮罩 / 配色 —— 改完这里会变成「已改 · 未装载」。' +
      '【改了影响什么】只动这块面板的外观与层级，不动词条正文、不动变量；点这里 = 立刻重新装载，装完回到「已装载」。';
    h += '<div class="tpl-h"><b>🧩 ' + 逃(定.名) + '</b><span class="tpl-badge">' + 逃(定.类别) + ' · 层级 ' + 逃(层值) + '</span>' +
      (已改
        ? ('<button class="tpl-state act dirty" data-tplmake="装载" data-id="' + 逃(id) + '" title="' + 逃(徽标说明) + '">已改 · 未装载</button>')
        : ('<span class="tpl-state' + (已装 ? ' on' : '') + '" title="' + 逃(徽标说明) + '">' + (已装 ? '已装载' : '未装载') + '</span>')) +
      '</div>';
    h += '<div class="tpl-sub">' + 逃(定.副) + ' ' + 问号(定.说明, 'panel-' + id) + '</div>';
    h += '<div class="tpl-acts">' +
      '<button class="rbtn tiny" data-tplmake="导入" data-id="' + 逃(id) + '">⬆ 导入模板</button>' +
      '<button class="rbtn tiny" data-tplmake="装载" data-id="' + 逃(id) + '">✓ 装载该模板</button>' +
      '<button class="rbtn tiny ghost" data-tplmake="卸载" data-id="' + 逃(id) + '">↺ 卸载该模板</button>' +
      '<button class="rbtn tiny ghost" data-tplmake="刷新" data-id="' + 逃(id) + '">◻ 刷新预览</button></div>';
    h += '<iframe class="tpl-pv" data-tpl-pv="' + 逃(id) + '" sandbox="allow-scripts" srcdoc="' + 逃(预览文档(id, 参)) + '"></iframe>';
    h += 画开关('参数', id, '⚙ 参数设置（显示项 / 默认值 / 字号 / 位置 / 层级 / 遮罩）');
    if (展开中(id, '参数')) h += 画参数区(id, 参, 定);
    h += 画开关('素材', id, '🖼 素材（插入 / 绑定 / 锁定剪影 / 封面）');
    if (展开中(id, '素材')) h += 画素材区(id);
    h += 画开关('BGM', id, '🎵 BGM · 音效（媒体库已绑定素材，可选可试听）');
    if (展开中(id, 'BGM')) h += 画BGM区(id);
    h += 画开关('接口', id, '🔌 接口声明（变量 / 正则 / 媒体代号 / 格式词条）');
    if (展开中(id, '接口')) h += 画接口区(id);
    h += '</div>';
    return h;
  }
  function 画层级表() {
    var 行们 = 层级表();
    var h = '<details class="tpl-levels"><summary>🪜 层级表（谁点开什么、遮罩与焦点返回）</summary><table class="tpl-table"><thead><tr><th>层</th><th>z-index</th><th>怎么出现 / 行为</th></tr></thead><tbody>';
    行们.forEach(function (r) {
      h += '<tr><td>' + 逃(r.名) + '</td><td>' + (r.可调
        ? '<input type="number" min="0" max="999" class="tpl-in tpl-z" data-tplmake="层级" data-id="' + (r.名 === 'CG 图鉴库' ? 'gal-cgdex' : 'gal-settings') + '" value="' + 逃(r.层) + '">'
        : ('<b>' + 逃(r.层) + '</b>（固定）')) + '</td><td>' + 逃(r.行为) + '</td></tr>';
    });
    h += '</tbody></table><div class="tpl-note">主界面 0 &lt; CG 图鉴库 10 &lt; 设置菜单 20（可调；同时只开一层；关掉的层把焦点还给主界面）。</div></details>';
    return h;
  }
  function 画AI区() {
    var h = '<details class="tpl-ai"><summary>🤖 各面板装载时会按哪些接口（给 AI 的声明）</summary><div class="tpl-tablewrap"><table class="tpl-table"><thead><tr><th>模板</th><th>装载后写什么</th><th>层级 / 遮罩 / 事件</th></tr></thead><tbody>';
    定义们().forEach(function (t) {
      var 组 = 接口们(t.id);
      var 项 = [];
      组.forEach(function (g) { (g.项 || []).forEach(function (x) { 项.push(x.文) }) });
      h += '<tr><td><b>' + 逃(t.名) + '</b><br><span class="tpl-note">' + 逃(t.id) + '</span></td><td>' + 逃(项.slice(0, 6).join('；') || '纯外观，无新接口') + '</td><td>' + 逃(组.filter(function (g) { return g.键 === '说明' })[0] ? '层级/遮罩见「层级表」' : ('层级 ' + t.层级)) + '；' + (t.id === 'gal-cgdex' ? '解锁_CG_<名> 由事件置位' : '关闭后焦点回主界面') + '</td></tr>';
    });
    h += '</tbody></table></div><div class="tpl-note">接口速查.md / AI制卡说明书 / 前端与模板接口说明 里有同一份清单（模板制作页 · 五块规格）。</div></details>';
    return h;
  }

  /* ============================================================
     普通卡 · 状态栏编辑（2026-11-15）
     ------------------------------------------------------------
     原来普通卡整页只有一句「不做这五块面板」。现在不改模式、不加正文输入，
     直接把「美化 → 制作区」已有的 状态栏字段 / 改参数 / 套用确定 接到本页：
       · 字段元数据来自 制作区.状态栏字段（枚举 / 开关 / 当前值都按它画）
       · 参数真源是 CARDINFO.制作区.参数（不另开第二份）
        · 点「✓ 应用到当前卡」走 制作区.套用确定，失败把原因显眼地留在按钮下面
     宝可梦独立模式不进入这块编辑（它有「模板库」里的独立前端），只显示说明。
     模板库（T-23 收口）：存入作者库 / 导入 / 导出 / 应用到当前卡。
       · 存入和导入只写作者级库，不改当前卡；
       · 有「应用到当前卡」才写 CARDINFO.模板制作.模板们 随卡快照，不复制作品真源；
       · 应用仍走 制作区.选模板 + 套用确定；宝可梦卡不能套用普通卡模板。
     ============================================================ */
  function 数组(x) { return 是数组(x) ? x : [] }
  function 制作区模块() {
    try { return (typeof window !== 'undefined' && window.制作区) ? window.制作区 : null } catch (e) { return null }
  }
  function 普通模板() {
    var 区 = 制作区模块();
    if (!区) return null;
    try {
      if (typeof 区.找模板 === 'function') {
        var t = 区.找模板('normal-say');
        if (t && t.卡型 === 'normal') return t;
      }
      var 表 = 是数组(区.模板表) ? 区.模板表 : [];
      for (var i = 0; i < 表.length; i++) if (表[i] && 表[i].卡型 === 'normal') return 表[i];
    } catch (e) {}
    return null;
  }
  function 战斗玩法() {
    var ci = CARDINFO读();
    var 模 = ci && ci.战斗模组;
    if (!模 || typeof 模 !== 'object' || 模.启用 === false) return '';
    return String(模.模式 || '').trim();
  }
  function 是宝可梦模式() {
    var m = 战斗玩法().toLowerCase();
    return m === 'pokemon' || m === '宝可梦';
  }
  function 宝可梦模板模块() {
    try { return (typeof window !== 'undefined' && window.宝可梦模板) ? window.宝可梦模板 : null } catch (e) { return null }
  }
  function 模板库模块() {
    try { return (typeof window !== 'undefined' && window.模板库) ? window.模板库 : null } catch (e) { return null }
  }
  function 界面模板选择模块() {
    try { return (typeof window !== 'undefined' && window.界面模板选择) ? window.界面模板选择 : null } catch (e) { return null }
  }
  function 当前格式() { return 是g卡() ? 'galgame' : 'normal' }
  function 当前玩法() {
    var m = 战斗玩法().toLowerCase();
    if (m === 'pokemon' || m === '宝可梦') return 'pokemon';
    if (m === 'cultivation' || m === '修仙') return 'cultivation';
    if (m === 'generic' || m === '通用') return 'generic';
    return '';
  }
  function 玩法中文() {
    var w = 当前玩法();
    return w === 'cultivation' ? '修仙' : (w === 'generic' ? '通用' : (w === 'pokemon' ? '宝可梦' : '无战斗'));
  }
  function 整文(x) { return String(x == null ? '' : x).trim() }
  function 同值(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || 是数组(a) !== 是数组(b)) return false;
    if (是数组(a)) {
      return a.length === b.length && a.every(function (值, i) { return 同值(值, b[i]); });
    }
    var 键们 = Object.keys(a);
    return 键们.length === Object.keys(b).length && 键们.every(function (键) {
      return Object.prototype.hasOwnProperty.call(b, 键) && 同值(a[键], b[键]);
    });
  }
  function 整档卡变量名们() {
    var V = null;
    try { if (typeof STORE !== 'undefined' && STORE && typeof STORE.currentAuthorVars === 'function') V = STORE.currentAuthorVars() } catch (e) {}
    if (!V || !是数组(V.variables)) { try { V = (typeof VARS !== 'undefined' && VARS) ? VARS : null } catch (e2) {} }
    if (!V || !是数组(V.variables)) return null;
    var 出 = [];
    V.variables.forEach(function (v) { var n = 整文(v && v.title); if (n) 出.push(n) });
    return 出;
  }
  /* ============================================================
     导出前会生成哪些变量 / 条目标题：只认当前模式导出端的静态声明
     ------------------------------------------------------------
     以前用 /^战斗_/ 判「导出前自动补齐」—— 作者自己起的
     「战斗_作者虚构」也会被当成会生成，模板适配于是给了绿灯，
     导出后才发现变量根本不存在。现在只把 战斗进卡.计划(卡)
     真列出来的变量名 / 条目标题当作会生成；模块未载入、卡未载入
     或计划算不出来时返回 null，由调用方写「待确认」，绝不按前缀猜。
     同一张卡 + 同一份战斗模组的结果做缓存，避免每次重画都重算。
     ============================================================ */
  var 导出生成缓存 = null;
  function 导出生成静态名们() {
    var 卡 = CARDINFO读();
    if (!卡) return null;
    var 进卡 = null, 装配 = null;
    try {
      进卡 = (typeof window !== 'undefined' && window.战斗进卡) ? window.战斗进卡 : null;
      装配 = (typeof window !== 'undefined' && window.数据装配) ? window.数据装配 : null;
    } catch (e) { 进卡 = null; 装配 = null }
    /* 没有 数据装配.变量表 时 计划 会退回一份不完整兜底，不能当静态声明用。 */
    if (!进卡 || typeof 进卡.计划 !== 'function' || !装配 || typeof 装配.变量表 !== 'function') return null;
    var 签 = '';
    try { 签 = JSON.stringify(卡.战斗模组 || null) } catch (e) { 签 = '' }
    if (导出生成缓存 && 导出生成缓存.卡 === 卡 && 导出生成缓存.签 === 签) return 导出生成缓存.值;
    var 果 = null;
    try { 果 = 进卡.计划(卡, {}) } catch (e) { 果 = null }
    if (!果) return null;
    /* 计划自己都报了红（规则包缺失 / 数据没载入）时，变量表不可信 → 交给调用方标待确认。 */
    if (是数组(果.问题) && 果.问题.some(function (q) { return q && q.级别 === '红' })) return null;
    var 变 = 是数组(果.变量) ? 果.变量.map(function (v) { return 整文(v && v.名) }).filter(Boolean) : [];
    var 条 = 是数组(果.条目) ? 果.条目.map(function (v) { return 整文(v && v.标题) }).filter(Boolean) : [];
    var 值 = { 变量: 变, 条目: 条 };
    导出生成缓存 = { 卡: 卡, 签: 签, 值: 值 };
    return 值;
  }
  function 导出生成变量名们() {
    var 静 = 导出生成静态名们();
    return 静 ? 静.变量 : null;
  }
  function 导出生成条目名们() {
    var 静 = 导出生成静态名们();
    return 静 ? 静.条目 : null;
  }
  function 整档卡条目名们() {
    var 卡 = null;
    try { 卡 = (typeof CARD !== 'undefined' && CARD) ? CARD : null } catch (e) {}
    if (!卡 || !是数组(卡.entries)) return null;
    return 卡.entries.map(function (e) { return e && e.title }).filter(function (x) { return !!整文(x) }).map(function (x) { return 整文(x) });
  }
  function 整档卡正则名们() {
    try {
      var 们 = (typeof REGEX_RULES !== 'undefined' && 是数组(REGEX_RULES)) ? REGEX_RULES : null;
      if (!们) return null;
      var 出 = [];
      们.forEach(function (r) {
        [r && r.id, r && r.name].forEach(function (v) {
          var s = 整文(v);
          if (s && 出.indexOf(s) < 0) 出.push(s);
        });
      });
      return 出;
    } catch (e) { return null }
  }

  /* ============================================================
     整套前端模板（T-23 · 2026-11-23）：普通 / 普通+修仙 / 通用
     ------------------------------------------------------------
     和宝可梦具名模板同一套做法：内置清单（模板库.js）+ 卡内已保存 /
     跨工程导入的整份模板（CARDINFO.模板制作.模板们），按「格式 + 玩法」
     过滤。五块面板模板是另一层，不混进这份下拉。

     区分三类依赖，只有最后一类才写「待试玩」：
     ① 静态必需且缺失 → 阻止应用，写清名称 / 影响 / 修法；
     ② 导出前由战斗进卡自动补齐（变量 / 注入）→ 正面说明，不算缺失；
     ③ 资料未载入或动态脚本无法静态核对 → 仅对这几项标待试玩。
     ============================================================ */
  var 普通整档选中 = '';
  var 普通选择明确 = false;
  var 普通选择所属卡 = null;
  var 普通选择所属工程, 普通选择所属库;
  var 普通快照前缀 = 'card-snapshot:';
  function 同步普通选择所属卡() {
    var 本卡 = CARDINFO读();
    var 库 = typeof STORE !== 'undefined' && STORE;
    var 工程 = 库 && 库.project, 仓 = 库 && 库.vault;
    if (本卡 === 普通选择所属卡 && 工程 === 普通选择所属工程 && 仓 === 普通选择所属库) return;
    普通选择所属卡 = 本卡;
    普通选择所属工程 = 工程;
    普通选择所属库 = 仓;
    普通整档选中 = '';
    普通选择明确 = false;
    界面.普通模板名 = '';
  }

  /* ============================================================
     作者级整套模板库（T-23 续 · 2026-11-23）
     ------------------------------------------------------------
     原来「保存到模板库 / 保存当前为具名模板 / 导入模板」都只写当前卡
     `CARDINFO.模板制作.模板们`，新建空白工程看不到。这里加一层磁盘上的
     作者级库（GET/POST /api/tpllib），跨工程共用；卡里仍只保留已经应用
     过的那一份快照。库本身不塞进卡，换工程 / 删工程都不影响。
     ============================================================ */
  var 作者库 = [];
  var 作者库修订 = '';
  var 作者库就绪 = false;
  var 作者库加载中 = false;
  function 作者库列表() { return 是数组(作者库) ? 作者库 : [] }
  /* 读整库时一并拿服务端修订号；写整库必须带回它，避免两个窗口各自
     基于旧快照提交、把对方刚存的模板覆盖掉。 */
  function 作者库读盘() {
    if (typeof STORE !== 'undefined' && STORE && STORE.live !== true) return Promise.resolve({ 列: 作者库列表(), 修订: 作者库修订 });
    if (typeof fetch !== 'function') return Promise.resolve({ 列: 作者库列表(), 修订: 作者库修订 });
    return fetch('/api/tpllib', { cache: 'no-store' }).then(function (r) {
      if (!r || !r.ok) throw new Error('HTTP ' + (r && r.status));
      return r.json();
    }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || '作者模板库读取失败');
      return { 列: 是数组(d.条目们) ? d.条目们 : [], 修订: 整文(d.revision) };
    });
  }
  function 载作者库() {
    if (作者库加载中) return Promise.resolve(作者库列表());
    作者库加载中 = true;
    return 作者库读盘().then(function (盘) {
      作者库 = 盘.列;
      作者库修订 = 盘.修订;
      作者库就绪 = true;
      return 盘.列;
    }, function () {
      作者库就绪 = true;
      return 作者库列表();
    }).finally(function () { 作者库加载中 = false; });
  }
  function 作者库项(项) {
    if (!项 || typeof 项 !== 'object' || 是数组(项)) return null;
    var id = 整文(项.id);
    if (!id) return null;
    var 参 = 项.参数;
    if (!参 || typeof 参 !== 'object' || 是数组(参)) return null;
    var 依 = (项.依赖 && typeof 项.依赖 === 'object' && !是数组(项.依赖)) ? 深(项.依赖) : {};
    var 前 = 整文(参.前端模板) || 整文(依.前端模板);
    if (前 && 前 !== 'normal-say' && 前 !== 'normal-page' && 前 !== 'normal') return null;
    if (!前 && id !== 'normal-say' && 整文(依.格式).toLowerCase() !== 'normal' && 整文(依.格式) !== '普通') return null;
    if (整文(依.玩法) && 整文(依.玩法) !== 当前玩法()) return null;
    return {
      id: id, 名: 整文(项.名) || id, 参数: 深(参), 依赖: 依,
      来源: 整文(项.来源) || '作者库', 更新于: 整文(项.更新于), 内置: false, 作者库: true,
      作用域: 整文(项.作用域) || '状态栏参数'
    };
  }
  function 作者库列() {
    var 出 = [];
    作者库列表().forEach(function (项) { var x = 作者库项(项); if (x) 出.push(x) });
    return 出;
  }
  function 作者库新ID(列) {
    var 基 = 'normal-lib-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    var 已有 = {};
    (是数组(列) ? 列 : 作者库列表()).forEach(function (x) { if (x && x.id) 已有[x.id] = 1 });
    var id = 基, i = 1;
    while (已有[id]) id = 基 + '-' + (++i);
    return id;
  }
  function 作者库写盘(列, 修订) {
    if (typeof STORE === 'undefined' || !STORE || STORE.live !== true) {
      return Promise.resolve({ ok: false, 话: '本地服务未连接，作者模板库没有落盘' });
    }
    if (typeof STORE.post !== 'function') {
      return Promise.resolve({ ok: false, 话: '保存接口没加载，作者模板库没有落盘' });
    }
    return STORE.post('/api/tpllib', { 条目们: 列, revision: 修订 }).then(function (r) {
      if (!r || r.ok !== true || r.local === true) return { ok: false, 话: (r && r.error) || '服务端未确认保存' };
      return { ok: true, 修订: 整文(r.revision) };
    }, function (e) {
      var 话 = (e && e.message) || String(e);
      if (/已在其他窗口修改|请重新读取/.test(话)) return { ok: false, 冲突: true, 话: 话 };
      return { ok: false, 话: 话 };
    });
  }
  /* 库项版本：键名排序后的整条指纹（含 更新于 / 参数 / 依赖 / 名字）。
     用来判断「这次要更新的仍是操作开始时那一条、那一版」，不靠名字。 */
  function 库项规范化(值) {
    if (值 === null || typeof 值 !== 'object') return 值;
    if (是数组(值)) return 值.map(库项规范化);
    var 出 = {}, 键们 = Object.keys(值).sort();
    for (var i = 0; i < 键们.length; i++) 出[键们[i]] = 库项规范化(值[键们[i]]);
    return 出;
  }
  function 库项版本(项) {
    if (!项 || typeof 项 !== 'object') return '';
    try { return JSON.stringify(库项规范化(项)) } catch (e) { return 整文(项.更新于) }
  }
  function 作者库原始项(id) {
    var 找 = 整文(id);
    if (!找) return null;
    var 列 = 作者库列表();
    for (var i = 0; i < 列.length; i++) if (列[i] && 整文(列[i].id) === 找) return 列[i];
    return null;
  }
  /* 写一条到作者级库。新条目生成一次性稳定 id（存盘后不再变）。
     更新本人已选条目时，调用方必须带上操作开始时那一条的稳定 id 与版本：
       · 只按 id 定位，**不再按名字猜目标**；
       · 版本对不上（别的窗口改过 / 删了）就报冲突，不覆盖、也不改指另一条；
       · 不同 id 重名一律拒绝 —— 提示改名，或让作者在下拉里明确选中那一条。
     整库写入带服务端修订号；409 重试沿用同一个 id / 版本做判断，
     不会因为重新读盘就静默改写成另一条同名模板。 */
  function 作者库写入(项, 选项) {
    选项 = (选项 && typeof 选项 === 'object') ? 选项 : {};
    var 更新已选 = 选项.更新已选 === true;
    var 固定ID = 整文(项.id);
    var 期望版本 = (选项.期望版本 == null) ? null : String(选项.期望版本);
    if (更新已选 && !固定ID) {
      return Promise.resolve({ ok: false, 冲突: true, 话: '更新已选模板时缺少稳定 id，未保存。' });
    }
    var 新ID = 更新已选 ? 固定ID : (固定ID || 作者库新ID(作者库列表()));
    var 尝试 = 0;
    function 写一次() {
      尝试++;
      return 作者库读盘().then(function (盘) {
        var 列 = 是数组(盘.列) ? 盘.列.slice() : [];
        var 名 = 整文(项.名);
        var 目标ID = 新ID;
        if (!更新已选) {
          /* 新建：生成的 id 若已被别人占用，换一个，绝不覆盖别人的条目。 */
          var 已占 = 列.some(function (x) { return x && 整文(x.id) === 目标ID });
          if (已占) 目标ID = 作者库新ID(列);
        }
        var 同ID项 = null, 同名项 = null, 位 = -1;
        for (var i = 0; i < 列.length; i++) {
          var x = 列[i];
          if (!x || typeof x !== 'object') continue;
          if (整文(x.id) === 目标ID) { 同ID项 = x; 位 = i }
          else if (整文(x.名) === 名) 同名项 = x;
        }
        if (更新已选) {
          if (!同ID项) {
            return { ok: false, 冲突: true, 话: '你选中的模板已经不在作者模板库里（可能被其他窗口删除）；本次未保存，请刷新后重选，或改个名字另存。' };
          }
          if (期望版本 != null && 期望版本 !== '' && 库项版本(同ID项) !== 期望版本) {
            return { ok: false, 冲突: true, 话: '你选中的模板「' + (整文(同ID项.名) || 名) + '」已在其他窗口被修改；为避免覆盖别的改动，本次未保存。请刷新后重选，或改个名字另存。' };
          }
        }
        if (同名项) {
          return { ok: false, 冲突: true, 话: '作者模板库里已有同名模板「' + 名 + '」；没有覆盖。请换一个名字，或先在下拉里选中「' + 名 + '」再保存以确认更新那一条。' };
        }
        var 新项 = Object.assign({}, 项, { id: 目标ID, 模式: '普通', 更新于: new Date().toISOString() });
        if (位 >= 0) 列[位] = 新项;
        else 列.push(新项);
        return 作者库写盘(列, 盘.修订).then(function (r) {
          if (!r || r.ok !== true) {
            if (r && r.冲突 && 尝试 < 3) return 写一次();
            return { ok: false, 话: (r && r.话) || '作者模板库写入失败' };
          }
          作者库 = 列;
          作者库修订 = r.修订 || '';
          作者库就绪 = true;
          return { ok: true, 条目: 新项 };
        });
      }, function (e) {
        return { ok: false, 话: '作者模板库读不到：' + ((e && e.message) || e) };
      });
    }
    return 写一次();
  }

  function 普通整档列() {
    var d = 读全部(), 出 = [], 玩 = 当前玩法();
    Object.keys(d.模板们 || {}).forEach(function (id) {
      var 项 = d.模板们[id];
      if (!项 || typeof 项 !== 'object' || 是数组(项)) return;
      var 参 = 项.参数;
      if (!参 || typeof 参 !== 'object' || 是数组(参)) return;
      var 依 = (项.依赖 && typeof 项.依赖 === 'object' && !是数组(项.依赖)) ? 深(项.依赖) : {};
      var 前 = 整文(参.前端模板) || 整文(依.前端模板);
      if (前 && 前 !== 'normal-say' && 前 !== 'normal-page' && 前 !== 'normal') return;
      if (!前 && id !== 'normal-say' && 整文(依.格式).toLowerCase() !== 'normal' && 整文(依.格式) !== '普通') return;
      if (整文(依.玩法) && 整文(依.玩法) !== 玩) return;
      出.push({ id: id, 名: 整文(项.名) || id, 参数: 普通快照参数(参), 依赖: 依,
        来源: 整文(项.来源) || '作者', 更新于: 整文(项.更新于), 内置: false });
    });
    return 出;
  }
  function 普通整档可选() {
    同步普通选择所属卡();
    var T = 模板库模块();
    if (!T || typeof T.按模式 !== 'function') return [];
    var 库列 = 作者库列();
    /* 同一作者模板既可能更新过，也可能在本卡保留原快照。选项身份分开，
       应用仍写回原卡内 ID，避免留下两份内容相同的快照。 */
    var 卡列 = 普通整档列().map(function (项) {
      return Object.assign({}, 项, { id: 普通快照前缀 + 项.id,
        依赖: Object.assign({ 格式: 'normal' }, 项.依赖) });
    });
    var 合 = 库列.concat(卡列);
    var 列 = [];
    try { 列 = T.按模式('普通', 合, 当前玩法()) || [] } catch (e) { return [] }
    /* 下拉里把真实作用域写出来：内置的是整套前端页；作者库 / 卡内
       保存的是「正文与状态栏」参数模板。两者共用应用流程，但不是
       同一个存储层，不能只看名字。 */
    var 库范围 = Object.create(null);
    库列.forEach(function (x) { if (x && x.id) 库范围[x.id] = 整文(x.作用域) || '状态栏参数' });
    列.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      if (x.内置 === true) x.范围标签 = '整套前端';
      else if (库范围[x.id]) x.范围标签 = 库范围[x.id];
      else x.范围标签 = '卡内快照';
    });
    return 列;
  }
  function 普通整档找(列, id) {
    var n = 整文(id);
    for (var i = 0; i < (列 || []).length; i++) if (列[i] && 整文(列[i].id) === n) return 列[i];
    return null;
  }
  function 普通整档当前ID(列) {
    var 区 = 制作区模块(), s = null;
    try { s = 区 ? 区.状态() : null } catch (e) {}
    if (!s || s.模板 !== 'normal-say') return '';
    var 参 = 深(s.参数 || {});
    var 记录 = 读全部().普通已应用;
    if (记录 === 'normal-page' && 同值(参, 普通整档默认参())) return 'normal-page';
    if (记录 && 记录 !== 'normal-page') {
      var 已应用 = 普通整档找(列, 普通快照前缀 + 记录);
      if (已应用 && 同值(已应用.参数, 参)) return 已应用.id;
    }
    /* 旧卡只有参数可以对照。只有唯一一份卡内快照与实际参数一致时才认作它。 */
    var 命中 = (列 || []).filter(function (x) {
      return x && x.id.indexOf(普通快照前缀) === 0 && 同值(x.参数, 参);
    });
    if (命中.length === 1) return 命中[0].id;
    if (!命中.length && 同值(参, 普通整档默认参())) return 'normal-page';
    return '';
  }
  function 普通整档默认参() {
    var 区 = 制作区模块();
    try { return 区 && typeof 区.默认参数 === 'function' ? (区.默认参数('normal-say') || {}) : {} } catch (e) { return {} }
  }
  function 普通整档适配(t) {
    var 红 = [], 待 = [], 行 = [], T = 模板库模块(), 玩 = 当前玩法();
    if (!t) { 红.push('请选择整套前端模板。'); return { 可应用: false, 红: 红, 待试玩: 待, 行: 行 } }
    var 参 = (t.参数 && typeof t.参数 === 'object') ? 深(t.参数) : null;
    var 前 = 整文(参 && 参.前端模板) || 整文(t.依赖 && t.依赖.前端模板) || 'normal-say';
    var 基 = T && typeof T.取 === 'function' ? T.取(前) : null;
    if (!基 || 整文(基.模式) !== '普通') {
      红.push('本卡找不到整套前端模板「' + 前 + '」（不存在或不是普通格式）：玩家拿不到正文与状态栏，导出可能被拒。修复入口：重新导入该模板，或改用内置「普通·总页」。');
    } else {
      var 契约 = (T && typeof T.可应用 === 'function') ? T.可应用(基) : { 可应用: true, 红: [] };
      (契约.红 || []).forEach(function (x) {
        红.push('前端契约「' + (基.名 || 基.id) + '」' + x + '：玩家打开会空白或回落普通界面。修复入口：恢复该模板的页面 / 入口 / root+chat 绑定，或改用内置模板。');
      });
      行.push('前端：格式 ' + 整文(基.格式 || '—') + '；入口 ' + 整文(基.入口 || '—') +
        '；绑定 ' + 整文(基.绑定位 || '—') + '/' + 整文(基.视图 || '—') +
        '；' + (基.打包 && 基.打包.出前端包 === true ? '出前端包（必须带运行时）' : '不出前端包'));
    }
    if (!普通模板()) {
      红.push('本卡前端缺少「普通卡 · 正文与状态栏」模板（制作区 normal-say）：应用后状态栏参数不知道写到哪里。修复入口：回「界面与素材」确认制作区已载入，或先修复当前卡格式。');
    }
    if (参) {
      var 判 = 普通参数校验(参);
      if (!判.ok) 红.push('模板参数无效（' + 判.错 + '）：应用后不会写入或导出被拒。修复入口：重新导入或改用内置模板。');
    } else if (t.内置 !== true) {
      红.push('模板缺少参数：应用后不知道用哪组状态栏。修复入口：重新导入该模板或改用内置模板。');
    }
    var 依 = (t.依赖 && typeof t.依赖 === 'object') ? t.依赖 : {};
    var 需变 = 是数组(依.变量) ? 依.变量 : [];
    var 需设 = 是数组(依.设定库) ? 依.设定库 : [];
    var 卡变 = 整档卡变量名们(), 卡条 = 整档卡条目名们();
    if (需变.length) {
      if (!卡变) 待.push('变量表尚未载入，无法核对 ' + 需变.join('、') + '；重开工程后再选一次即可确认。');
      else {
        var 生成变 = 玩 ? 导出生成变量名们() : [];
        需变.forEach(function (n) {
          n = 整文(n);
          if (!n || 卡变.indexOf(n) >= 0) return;
          if (生成变 && 生成变.indexOf(n) >= 0) 行.push('变量 ' + n + ' 由战斗进卡在导出前自动补齐（当前玩法导出计划已声明，生成前补齐，不算缺失）');
          else if (生成变 === null) 待.push('变量「' + n + '」是否由当前玩法在导出前生成，导出计划尚未载入，无法静态核对；待确认后再应用。');
          else 红.push('本卡缺少变量「' + n + '」：变量表与当前玩法导出计划都没有它，应用后这一块读不到值。修复入口：第四步「剧情与开场」→ 变量 → 新建变量 ' + n + '；或改用不带该依赖的模板。');
        });
      }
    }
    if (需设.length) {
      var 标题们 = 需设.map(function (x) { return typeof x === 'string' ? x : 整文(x && x.标题) }).filter(Boolean);
      if (标题们.length) {
        if (!卡条) 待.push('设定库尚未载入，无法核对 ' + 标题们.join('、') + '；重开工程后再确认。');
        else {
          var 生成设条 = 玩 ? 导出生成条目名们() : [];
          标题们.forEach(function (n) {
            if (卡条.indexOf(n) >= 0) return;
            if (生成设条 && 生成设条.indexOf(n) >= 0) 行.push('设定词条「' + n + '」由战斗进卡在导出前生成（当前玩法导出计划已声明，不算缺失）');
            else if (生成设条 === null) 待.push('设定词条「' + n + '」是否由当前玩法在导出前生成，导出计划尚未载入，无法静态核对；待确认。');
            else 红.push('本卡缺少设定词条「' + n + '」：设定库与当前玩法导出计划都没有它，应用后这套模板读不到对应资料。修复入口：第二步「人物与世界」→ 设定库 → 新建同名条目；或改用不带该依赖的模板。');
          });
        }
      }
    }
    if (基) {
      var 基变 = 是数组(基.变量) ? 基.变量 : [];
      var 基注 = 是数组(基.注入) ? 基.注入 : [];
      if (!玩) {
        if (基变.length || 基注.length) 行.push('本卡未启用战斗玩法：总页的战斗变量 / 注入不参与本次导出，只核对正文与状态栏。');
      } else {
        var 生成变量 = 导出生成变量名们();
        var 生成条目 = 导出生成条目名们();
        if (基变.length) {
          if (!卡变) 待.push('变量表尚未载入，无法核对 ' + 基变.join('、') + '；重开工程后再确认。');
          else {
            var 缺变 = 基变.filter(function (n) { return 卡变.indexOf(整文(n)) < 0 });
            if (!缺变.length) 行.push('变量：' + 基变.join('、') + ' 已在变量表声明');
            else {
              var 会生成变 = [], 待核变 = [], 真缺变 = [];
              缺变.forEach(function (n) {
                n = 整文(n);
                if (!n) return;
                if (生成变量 && 生成变量.indexOf(n) >= 0) 会生成变.push(n);
                else if (生成变量 === null) 待核变.push(n);
                else 真缺变.push(n);
              });
              if (会生成变.length) 行.push('变量 ' + 会生成变.join('、') + ' 由战斗进卡在导出前自动补齐（当前玩法导出计划已声明，生成前补齐，不算缺失）');
              if (待核变.length) 待.push('变量 ' + 待核变.join('、') + ' 是否由当前玩法在导出前生成，导出计划尚未载入，无法静态核对；待确认。');
              if (真缺变.length) 红.push('本卡缺少变量「' + 真缺变.join('、') + '」：变量表与当前玩法导出计划都没有它，应用后读不到值。修复入口：第四步「剧情与开场」→ 变量 → 按名新建；或改用不带该依赖的模板。');
            }
          }
        }
        if (基注.length) {
          if (!卡条) 待.push('设定库尚未载入，无法核对注入 ' + 基注.join('、') + '；重开工程后再确认。');
          else {
            var 缺注 = 基注.filter(function (n) { return 卡条.indexOf(整文(n)) < 0 });
            if (!缺注.length) 行.push('注入：' + 基注.join('、') + ' 已在设定库声明');
            else {
              var 会生成注 = [], 待核注 = [];
              缺注.forEach(function (n) {
                n = 整文(n);
                if (!n) return;
                if (生成条目 && 生成条目.indexOf(n) >= 0) 会生成注.push(n);
                else 待核注.push(n);
              });
              if (会生成注.length) 行.push('注入 ' + 会生成注.join('、') + ' 由战斗进卡在导出前生成（当前玩法导出计划已声明，生成前补齐，不算缺失）；导出后需确认已写入');
              if (待核注.length) 待.push('注入 ' + 待核注.join('、') + ' 是否由当前玩法在导出前生成，' + (生成条目 === null ? '导出计划尚未载入，无法静态核对；待确认。' : '当前导出计划没有声明它，待确认（不会自动生成）。'));
            }
          }
        }
      }
    }
    return { 可应用: 红.length === 0, 红: 红, 待试玩: 待, 行: 行 };
  }
  function 普通整档适配HTML(适配) {
    var V = 界面模板选择模块();
    if (V && typeof V.适配HTML === 'function') return V.适配HTML(适配);
    var h = [];
    (适配 && 适配.行 || []).forEach(function (x) { h.push('<div class="bp-hint">✓ ' + 逃(x) + '</div>') });
    (适配 && 适配.待试玩 || []).forEach(function (x) { h.push('<div class="bp-hint">◷ ' + 逃(x) + '</div>') });
    (适配 && 适配.红 || []).forEach(function (x) { h.push('<div class="bp-hint">⛔ ' + 逃(x) + '</div>') });
    return h.join('');
  }
  function 普通整档选项HTML(列, 选择) {
    var V = 界面模板选择模块();
    if (V && typeof V.整套选项HTML === 'function') return V.整套选项HTML(列, 选择);
    var o = ['<option value="">请选择整套前端模板</option>'];
    (列 || []).forEach(function (t) {
      o.push('<option value="' + 逃(t.id) + '"' + (t.id === 选择 ? ' selected' : '') + '>' +
        (t.内置 ? '[内置] ' : '[' + 逃(t.来源 || '作者') + '] ') + 逃(t.名 || t.id) + '</option>');
    });
    return o.join('');
  }
  function 普通参数变化HTML(t) {
    var 用默认 = !(t && t.参数 && typeof t.参数 === 'object');
    try {
      var 状态 = 制作区模块().状态();
      if (!状态) throw new Error('未取得当前作品参数');
      var 原值 = 状态 && 状态.模板 === 'normal-say' ? 状态.参数 : 普通整档默认参();
      var 选值 = 用默认 ? 普通整档默认参() : t.参数;
      var 判 = 普通参数校验(选值);
      if (!判.ok) throw new Error(判.错 || '所选模板参数无效');
      if (!原值 || typeof 原值 !== 'object') throw new Error('未取得当前作品参数');
      var 后值 = 判.参数;
      var 字段 = 普通字段表();
      var 行 = [];
      var 显值 = function(v) {
        if (v === '') return '空白';
        if (v === undefined) return '未设置';
        if (v === null) return '空';
        if (typeof v === 'object') {
          try { return JSON.stringify(v); } catch (e) { return String(v); }
        }
        return String(v);
      };
      Object.keys(字段).forEach(function(键) {
        var 前 = 原值 ? 原值[键] : undefined;
        var 后 = 后值[键];
        if (同值(前, 后)) return;
        var 说明 = 字段[键] || {};
        行.push('<div style="margin:6px 0;overflow-wrap:anywhere;"><strong>' + 逃(String(说明.标签 || 说明.键 || 键)) + '</strong>：' + 逃(显值(前)) + ' → ' + 逃(显值(后)) + '</div>');
      });
      var 注 = 用默认 ? '<div style="margin:4px 0;opacity:.75;overflow-wrap:anywhere;">模板未提供参数，按默认参数比较。</div>' : '';
      if (状态.模板 !== 'normal-say') 注 = '<div class="tpl-note" style="margin:4px 0;opacity:.75;overflow-wrap:anywhere;">当前作品尚未使用正文与状态栏模板。旧值取默认参数，新值取所选模板的参数。</div>' + 注;
      if (!行.length) return 注 + '<div style="margin:8px 0;overflow-wrap:anywhere;">参数无变化。</div>';
      return 注 + '<details style="margin:8px 0;overflow-wrap:anywhere;"><summary>参数变化（' + 逃(String(行.length)) + '）</summary>' + 行.join('') + '</details>';
    } catch (错) {
      return '<div style="margin:8px 0;overflow-wrap:anywhere;">无法预览参数变化：' + 逃(错 && 错.message ? 错.message : String(错)) + '</div>';
    }
  }

  function 画普通整套区() {
    var V = 界面模板选择模块();
    var 列 = 普通整档可选();
    if (!列.length) return '';
    var 当前 = 普通整档当前ID(列);
    var 选 = 普通整档选中;
    if (!普通选择明确 || !普通整档找(列, 选)) {
      普通选择明确 = false;
      选 = 当前 || (列[0] && 整文(列[0].id)) || '';
    }
    普通整档选中 = 选;
    var 选模板 = 普通整档找(列, 选), 适配 = 普通整档适配(选模板);
    var 已应用 = !!选模板 && !!当前 && 当前 === 选;
    var 模式话 = '普通 · ' + 玩法中文();
    if (V && typeof V.整套HTML === 'function') {
      return '<div data-tpl-whole-kind="normal">' + 普通参数变化HTML(选模板) + V.整套HTML({
        模板: 列, 当前: 选, 已应用: 已应用, 模式话: 模式话, 适配: 适配, 状态话: '',
        标题: '已存模板（正文与状态栏）', 摘要名: '正文与状态栏模板',
        应用话: '✓ 应用到当前卡（所选模板）',
        不保存导入: true,
        简版说明: '选择只预览。应用作者模板时会保存随卡快照；内置模板使用默认参数。保存 / 导入统一用下方「存入模板库」。'
      }) + '</div>';
    }
    return '<div data-tpl-whole-kind="normal" class="tpl-card" data-tpl-normal-whole="1">' +
      '<div class="tpl-h"><b>已存模板（正文与状态栏）</b><span class="mk3-state ' + (已应用 ? 'ok' : 'warn') + '">' + (已应用 ? '已应用' : '待应用') + '</span></div>' +
      '<div class="tpl-sub">模式：' + 逃(模式话) + ' · 选择只预览，应用才写卡</div>' +
      '<label>已存模板 <select class="bp-sel" data-tpl-whole-choice>' + 普通整档选项HTML(列, 选) + '</select></label>' +
      普通参数变化HTML(选模板) +
      '<div class="bp-actions"><button type="button" class="bp-btn bp-btn-p" data-tpl-whole-apply' + (适配.可应用 ? '' : ' disabled') + '>✓ 应用到当前卡（所选模板）</button></div>' +
      '<div data-tpl-whole-adapt>' + 普通整档适配HTML(适配) + '</div>' +
      '<div class="tpl-note">保存 / 导入统一用下方「存入模板库」。' + 问号('【用途】选择已存整套模板并预览；作者库与卡内快照不是同一层，选项里已标出来。' +
        '【玩家看到什么】应用前玩家看到的仍是旧界面；点「应用到当前卡」后才换成所选模板。' +
        '【填写方式与依赖】模板从固定下拉选，不自由填写；应用会先核对本卡前端契约、变量与设定库依赖，缺项会列在下方并阻止应用。', 'normal-whole-note') + '</div></div>';
  }
  function 普通整档新ID(名) {
    var d = 读全部();
    var 基 = 'normal-whole-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    var id = 基, i = 1;
    while (d.模板们[id]) id = 基 + '-' + (++i);
    return id;
  }
  function 普通整档保存(名) {
    var 可用 = 普通功能可用();
    if (!可用.ok) return Promise.resolve(可用);
    var 名2 = 整文(名);
    if (!名2) return Promise.resolve({ ok: false, 话: '请填写模板名称' });
    if (作者库列().some(function (x) { return 整文(x.名) === 名2 })) {
      return Promise.resolve({ ok: false, 冲突: true, 话: '作者模板库里已有同名模板「' + 名2 + '」；没有覆盖，请换一个名字。' });
    }
    if (普通整档列().some(function (x) { return 整文(x.名) === 名2 })) {
      return Promise.resolve({ ok: false, 冲突: true, 话: '当前卡已有同名模板「' + 名2 + '」；没有覆盖，请换一个名字。' });
    }
    var 区 = 制作区模块();
    if (!区) return Promise.resolve({ ok: false, 话: '「制作区」模块没加载，保存不了普通卡模板' });
    var s = null;
    try { s = 区.状态() } catch (e) {}
    s = s || { 模板: '', 参数: {} };
    var 参 = null;
    if (s.模板 === 'normal-say' && s.参数 && typeof s.参数 === 'object') {
      try { 参 = (typeof 区.补参数 === 'function') ? 区.补参数('normal-say', s.参数) : 深(s.参数) } catch (e2) { 参 = 深(s.参数) }
    } else {
      try { 参 = (typeof 区.默认参数 === 'function') ? 区.默认参数('normal-say') : null } catch (e3) { 参 = null }
    }
    if (!参) return Promise.resolve({ ok: false, 话: '拿不到普通卡参数，保存失败' });
    var 判 = 普通参数校验(参);
    if (!判.ok) return Promise.resolve({ ok: false, 话: '当前参数不合法，未保存：' + 判.错 });
    /* 只进作者级库（跨工程），不复制进当前卡；点「应用整套模板」才写卡。 */
    var 依赖 = { 格式: 'normal', 前端模板: 'normal-say' };
    return 作者库写入({ 名: 名2, 参数: 判.参数, 依赖: 依赖, 来源: '作者库', 作用域: '状态栏参数' }, { 拒绝同名: true }).then(function (r) {
      if (!r || r.ok !== true) return Object.assign({}, r || {}, { ok: false, 话: (r && r.话) || '保存失败' });
      var id = 整文(r.条目 && r.条目.id);
      普通整档选中 = id;
      普通选择明确 = true;
      return { ok: true, id: id, 名: 名2, 话: '已保存到作者模板库「' + 名2 + '」（跨工程可见）；点「应用整套模板」才写入当前卡' };
    });
  }
  function 普通整档导入数据(o) {
    var 可用 = 普通功能可用();
    if (!可用.ok) return Promise.resolve({ ok: false, 话: 可用.话 });
    if (!o || typeof o !== 'object' || 是数组(o)) return Promise.resolve({ ok: false, 话: '模板 JSON 是空的' });
    if (o.格式 && 整文(o.格式) !== 'eleckoi.tpl-make') return Promise.resolve({ ok: false, 话: '格式不对：应为 eleckoi.tpl-make（实际「' + 整文(o.格式) + '」）' });
    if (o.版本 != null && o.版本 !== 1) return Promise.resolve({ ok: false, 话: '版本不对：只支持 1（实际「' + 整文(o.版本) + '」）' });
    var 参 = o.参数;
    if (!参 || typeof 参 !== 'object' || 是数组(参)) return Promise.resolve({ ok: false, 话: '缺少 参数 对象' });
    if (o.依赖 != null && (typeof o.依赖 !== 'object' || 是数组(o.依赖))) return Promise.resolve({ ok: false, 话: '依赖格式不对：应为对象' });
    var 前 = 整文(参.前端模板) || 整文(o.依赖 && o.依赖.前端模板) || 'normal-say';
    var T = 模板库模块(), 基 = T && typeof T.取 === 'function' ? T.取(前) : null;
    if (!基 || 整文(基.模式) !== '普通') return Promise.resolve({ ok: false, 话: '模式不对：这不是普通格式的整套模板（前端模板=' + 前 + '）' });
    var 判 = 普通参数校验(参);
    if (!判.ok) return Promise.resolve({ ok: false, 话: 判.错 });
    var 名 = 整文(o.名) || 整文(o.名称) || '导入模板';
    if (作者库列().some(function (x) { return 整文(x.名) === 名 })) return Promise.resolve({ ok: false, 冲突: true, 话: '作者模板库里已有同名模板「' + 名 + '」；没有覆盖，请先改名再导入。' });
    if (普通整档列().some(function (x) { return 整文(x.名) === 名 })) return Promise.resolve({ ok: false, 冲突: true, 话: '当前卡已有同名模板「' + 名 + '」；没有覆盖，请先改名再导入。' });
    var 依赖 = (o.依赖 && typeof o.依赖 === 'object') ? 深(o.依赖) : {};
    依赖.格式 = 依赖.格式 || 'normal';
    依赖.前端模板 = 依赖.前端模板 || 'normal-say';
    /* 只进作者级库（跨工程），不自动应用、也不塞进当前卡。 */
    return 作者库写入({ 名: 名, 参数: 判.参数, 依赖: 依赖, 来源: '导入', 作用域: '状态栏参数' }, { 拒绝同名: true }).then(function (r) {
      if (!r || r.ok !== true) return Object.assign({}, r || {}, { ok: false, 话: (r && r.话) || '写模板库失败' });
      var id = 整文(r.条目 && r.条目.id);
      普通整档选中 = id;
      普通选择明确 = true;
      return { ok: true, id: id, 名: 名, 话: '已导入到作者模板库「' + 名 + '」（跨工程可见）—— 未自动应用，点「应用整套模板」才写进卡' };
    });
  }
  function 普通整档应用(t) {
    var 可用 = 普通功能可用();
    if (!可用.ok) return Promise.resolve(可用);
    if (!t) return Promise.resolve({ ok: false, 话: '请选择整套前端模板' });
    /* 提交前重验：按钮生成后依赖可能已被别处改掉，不能只信渲染时那一刻的结果。 */
    var 适配 = 普通整档适配(t);
    if (!适配 || 适配.可应用 !== true) {
      return Promise.resolve({ ok: false, 待试玩: (适配 && 适配.待试玩) || [],
        话: '整套前端模板还有未满足的依赖，未应用：' + (((适配 && 适配.红) || []).join('；') || '未知原因') });
    }
    var 参 = t.参数;
    if (!参 || typeof 参 !== 'object') 参 = 普通整档默认参();
    var 判 = 普通参数校验(参);
    if (!判.ok) return Promise.resolve({ ok: false, 话: '模板参数无效：' + 判.错 });
    var 区 = 制作区模块();
    if (!区 || typeof 区.应用模板 !== 'function') return Promise.resolve({ ok: false, 话: '「制作区」缺少应用模板接口，未应用整套模板' });
    var 快照id = t.id.indexOf(普通快照前缀) === 0 ? t.id.slice(普通快照前缀.length) : t.id;
    return Promise.resolve(区.应用模板('normal-say', { 参数: 判.参数, 来源模板: 'normal-say' })).then(function (r) {
      if (r && r.ok === false) return r;
      var 话 = (r && (r.话 || r.错)) || ('已应用整套模板「' + (t.名 || t.id) + '」');
      /* 保留原来随卡的已应用快照：只有「应用」才把这份参数写回当前卡
         `模板制作.模板们`，库本身不塞进卡。内置模板照旧不写。 */
      if (t.内置 === true && !读全部().普通已应用) return Object.assign({ ok: true }, r || {}, { 话: 话 });
      if (t.内置 === true) {
        return 写普通快照(null, '应用', { id: 'normal-page', 只记应用: true }).then(function (s) {
          return Object.assign({ ok: true }, r || {}, {
            话: s && s.ok ? 话 : 话 + '；未保存已应用模板身份：' + ((s && s.话) || '保存接口未确认')
          });
        });
      }
      var 依 = (t.依赖 && typeof t.依赖 === 'object' && !是数组(t.依赖)) ? 深(t.依赖) : {};
      依.格式 = 整文(依.格式) || 'normal';
      依.前端模板 = 整文(依.前端模板) || 'normal-say';
      return 写普通快照(判.参数, '应用', { id: 快照id, 名: t.名 || 快照id, 依赖: 依 }).then(function (s) {
        if (!s || s.ok !== true) {
          return Object.assign({ ok: true }, r || {}, { 话: 话 + '；随卡快照没有保存：' + ((s && (s.话 || s.错)) || '保存接口未确认') });
        }
        普通整档选中 = 普通快照前缀 + 快照id;
        普通选择明确 = true;
        return Object.assign({ ok: true }, r || {}, { 话: 话 + '；已随卡保存' });
      }, function (e) {
        return Object.assign({ ok: true }, r || {}, { 话: 话 + '；随卡快照保存失败：' + ((e && e.message) || e) });
      });
    });
  }

  /* ---------------- Galgame 整套前端模板（读取现有套装库） ---------------- */
  /* 卡内随卡保存的整套前端页（T-23 · 2026-11-23 续）：
     整套应用除了写套装库（localStorage），还要用既有的工程保存接口写进
     CARDINFO.模板制作.模板们。这样换机 / 换工程后仍能在下拉里选回来，
     不会因为 localStorage 不跟卡走而丢失。 */
  function gal卡内整套列() {
    var d = 读全部(), 出 = [];
    Object.keys(d.模板们 || {}).forEach(function (id) {
      var 项 = d.模板们[id];
      if (!项 || typeof 项 !== 'object' || 是数组(项)) return;
      var 依 = (项.依赖 && typeof 项.依赖 === 'object' && !是数组(项.依赖)) ? 深(项.依赖) : {};
      if (整文(依.整套) !== 'galgame') return;
      出.push({
        id: id, 名: 整文(项.名) || id, 内置: false, 来源: 整文(项.来源) || '随卡',
        页面: (项.页面 && typeof 项.页面 === 'object') ? 深(项.页面) : {},
        参数: (项.参数 && typeof 项.参数 === 'object') ? 深(项.参数) : {},
        依赖: 依, 面板: 是数组(项.面板) ? 深(项.面板) : [],
        更新于: 整文(项.更新于)
      });
    });
    return 出;
  }
  function gal整档列() {
    var k = 套件(), 出 = [], 见 = {};
    if (!k || typeof k.前端模板们 !== 'function') return 出;
    try {
      (k.前端模板们() || []).forEach(function (x) {
        var id = 整文(x.id);
        if (!id || 见[id]) return;
        见[id] = 1;
        出.push({ id: id, 名: 整文(x.名) || id, 内置: !!x.内置,
          来源: 整文(x.来源) || (x.内置 ? '内置' : '作者'),
          页面: x.页面 || {}, 参数: x.参数 || {}, 依赖: x.依赖 || {},
          面板: 是数组(x.面板) ? x.面板 : [], 更新于: '' });
      });
    } catch (e) { 出 = [] }
    /* 同 id 以本机套装库为准；卡内那份只补套装库里没有的（换机后的主体来源）。 */
    gal卡内整套列().forEach(function (x) {
      if (!x || !x.id || 见[x.id]) return;
      见[x.id] = 1;
      出.push(x);
    });
    return 出;
  }
  function gal整档当前ID() {
    var k = 套件(), 本地 = [], 本地有自定义 = false;
    if (!k || typeof k.前端当前id !== 'function') return '';
    try {
      本地 = k.前端模板们() || [];
      本地有自定义 = 本地.some(function (x) { return x && !x.内置 });
    } catch (e) {}
    var id = 整文(k.前端当前id());
    /* 本机套装库里有作者模板：以套装库的当前选择为准（包括作者主动切回内置）。
       本机只有内置、卡里却有随卡保存的整套：说明换了机器 / 工程，按卡内最近一次应用。 */
    if (本地有自定义 || !本地.length) return id;
    var 卡 = gal卡内整套列(), 最新 = null;
    卡.forEach(function (x) {
      if (!最新 || String(x.更新于 || '') > String(最新.更新于 || '')) 最新 = x;
    });
    return 最新 && 最新.id ? 最新.id : id;
  }
  function gal整档找(列, id) {
    var n = 整文(id);
    for (var i = 0; i < (列 || []).length; i++) if (列[i] && 整文(列[i].id) === n) return 列[i];
    return null;
  }
  function gal整档适配(t) {
    var 红 = [], 待 = [], 行 = [], k = 套件(), 玩 = 当前玩法();
    if (!t) { 红.push('请选择整套前端模板。'); return { 可应用: false, 红: 红, 待试玩: 待, 行: 行 } }
    if (!是g卡()) 红.push('当前卡不是 Galgame 格式：应用后会换错前端契约。修复入口：先切到 Galgame 卡，或改用普通卡整套模板。');
    if (玩 === 'pokemon') 红.push('当前玩法是宝可梦：宝可梦使用独立前端，不能套用 Galgame 整套模板。修复入口：回第 3 步切换玩法，或改用宝可梦专用模板。');
    var 空 = false;
    try { if (k && typeof k.前端模板空白 === 'function') 空 = !!k.前端模板空白(t) } catch (e) { 空 = false }
    if (空) 红.push('模板「' + (t.名 || t.id) + '」的页面是空白的：玩家只会看到空壳。修复入口：在「美化 → 前端」换一份有页面的模板，或重新导入。');
    var 页 = t.页面 || {}, js = 整文(页.js), html = 整文(页.html), css = 整文(页.css);
    if (!空) 行.push('页面：HTML ' + html.length + ' 字 / CSS ' + css.length + ' 字 / JS ' + js.length + ' 字');
    var 板 = 是数组(t.面板) ? t.面板 : [];
    行.push('前端契约：Galgame 内嵌通道（不出前端包、不绑 root）；自带面板 ' + 板.length + ' 块。下方五块面板模板是另一层，分别维护。');
    if (/getvar|getMessageVar|matchChatMessages|<%|\{\{/.test(js)) {
      待.push('页面脚本含动态字段（变量读取 / EJS / 模板占位）：静态无法核对运行结果，只能待试玩确认；应用不会因此被拦。');
    }
    /* 依赖核对：只有「应用时真的会自动生成」的项才豁免。
       自动项直接从套装自己的装载包算（前端装载包 → 接口声明），不凭字段名猜；
       前端页自身的设定词条不在装载包里写应用项，必须真在设定库存在。 */
    var 封 = null, 自动变 = [], 自动规 = [];
    try { if (k && typeof k.前端装载包 === 'function') 封 = k.前端装载包(t) } catch (e0) { 封 = null }
    try {
      if (封 && k && typeof k.接口声明 === 'function') {
        var 声 = k.接口声明(封.面板 || []) || {};
        自动变 = 是数组(声.变量) ? 声.变量.map(整文).filter(Boolean) : [];
        自动规 = 是数组(声.正则) ? 声.正则.map(整文).filter(Boolean) : [];
      }
    } catch (e1) {}
    var 依 = (t.依赖 && typeof t.依赖 === 'object' && !是数组(t.依赖)) ? t.依赖 : {};
    var 需变 = [], 需规 = [], 需词 = [], 面板词 = Object.create(null);
    /* 键的取法和 接口声明() 保持一致：变量取 名，正则优先 id，设定词条取 标题。 */
    function 收名(列, 类) {
      var 出 = [];
      (是数组(列) ? 列 : []).forEach(function (x) {
        var n = typeof x === 'string' ? 整文(x) : '';
        if (!n && x && typeof x === 'object') {
          if (类 === '正则') n = 整文(x.id != null ? x.id : (x.名 != null ? x.名 : x.name));
          else if (类 === '变量') n = 整文(x.名 != null ? x.名 : x.name);
          else n = 整文(x.标题);
        }
        if (n && 出.indexOf(n) < 0) 出.push(n);
      });
      return 出;
    }
    需变 = 收名(依.变量, '变量'); 需规 = 收名(依.正则, '正则'); 需词 = 收名(依.设定库, '设定库');
    板.forEach(function (b) {
      var d0 = (b && b.依赖 && typeof b.依赖 === 'object' && !是数组(b.依赖)) ? b.依赖 : {};
      收名(d0.变量, '变量').forEach(function (n) { if (需变.indexOf(n) < 0) 需变.push(n) });
      收名(d0.正则, '正则').forEach(function (n) { if (需规.indexOf(n) < 0) 需规.push(n) });
      收名(d0.设定库, '设定库').forEach(function (n) { if (需词.indexOf(n) < 0) 需词.push(n) });
      /* 只有带 标题 + 正文 的设定词条会被 套用 → 写面板设定库 真正写进应用项；
         纯字符串依赖不算自动生成，缺失时仍按必需项判红。 */
      (是数组(d0.设定库) ? d0.设定库 : []).forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        var n = 整文(x.标题);
        if (n) 面板词[n] = 1;
      });
    });
    var 卡变 = 整档卡变量名们(), 卡条 = 整档卡条目名们(), 卡规 = 整档卡正则名们();
    if (需变.length) {
      if (!卡变) 待.push('变量表尚未载入，无法核对 ' + 需变.join('、') + '；重开工程后再选一次即可确认。');
      else {
        var 生成变 = 玩 ? 导出生成变量名们() : [];
        需变.forEach(function (n) {
          if (!n || 卡变.indexOf(n) >= 0) return;
          if (自动变.indexOf(n) >= 0) 行.push('变量 ' + n + ' 由套装装载接口在应用时自动补齐（前端装载包已声明，不算缺失）');
          else if (生成变 && 生成变.indexOf(n) >= 0) 行.push('变量 ' + n + ' 由战斗进卡在导出前自动补齐（当前玩法导出计划已声明，不算缺失）');
          else if (生成变 === null) 待.push('变量「' + n + '」是否由当前玩法在导出前生成，导出计划尚未载入，无法静态核对；待确认后再应用。');
          else 红.push('本卡缺少变量「' + n + '」：变量表与当前玩法导出计划都没有它，应用后这一块读不到值。修复入口：第四步「剧情与开场」→ 变量 → 新建变量 ' + n + '；或改用不带该依赖的模板。');
        });
      }
    }
    if (需规.length) {
      if (!卡规) 待.push('正则规则尚未载入，无法核对 ' + 需规.join('、') + '；重开工程后再确认。');
      else 需规.forEach(function (n) {
        if (!n || 卡规.indexOf(n) >= 0) return;
        if (自动规.indexOf(n) >= 0) 行.push('正则 ' + n + ' 由套装装载接口在应用时自动补齐（前端装载包已声明，不算缺失）');
        else 红.push('本卡缺少正则「' + n + '」：正则页没有同名规则，应用后这一块匹配不到。修复入口：正则页补同名规则；或改用不带该依赖的模板。');
      });
    }
    if (需词.length) {
      if (!卡条) 待.push('设定库尚未载入，无法核对 ' + 需词.join('、') + '；重开工程后再确认。');
      else {
        var 生成条目 = 玩 ? 导出生成条目名们() : [];
        需词.forEach(function (n) {
          if (!n) return;
          if (卡条.indexOf(n) >= 0) { 行.push('设定词条「' + n + '」已在设定库声明'); return }
          if (面板词[n]) { 行.push('设定词条「' + n + '」由自带面板装载时写入应用项格式（自动生成，不算缺失）'); return }
          if (生成条目 && 生成条目.indexOf(n) >= 0) { 行.push('设定词条「' + n + '」由战斗进卡在导出前生成（当前玩法导出计划已声明，不算缺失）'); return }
          if (生成条目 === null) { 待.push('设定词条「' + n + '」是否由当前玩法在导出前生成，导出计划尚未载入，无法静态核对；待确认。'); return }
          红.push('本卡缺少设定词条「' + n + '」：设定库与当前玩法导出计划都没有它，应用后这套模板读不到对应资料。修复入口：第二步「人物与世界」→ 设定库 → 新建同名条目；或改用不带该依赖的模板。');
        });
      }
    }
    return { 可应用: 红.length === 0, 红: 红, 待试玩: 待, 行: 行 };
  }
  var gal整档选中 = '';
  function 画gal整套区() {
    var V = 界面模板选择模块();
    var 列 = gal整档列();
    if (!列.length) return '';
    var 当前 = gal整档当前ID();
    var 选 = gal整档选中;
    if (!选 || !gal整档找(列, 选)) 选 = 当前 || (列[0] && 整文(列[0].id)) || '';
    gal整档选中 = 选;
    var 选模板 = gal整档找(列, 选), 适配 = gal整档适配(选模板);
    var 已应用 = !!选模板 && !!当前 && 当前 === 选;
    if (V && typeof V.整套HTML === 'function') {
      return '<div data-tpl-whole-kind="gal">' + V.整套HTML({
        模板: 列, 当前: 选, 已应用: 已应用, 适配: 适配, 模式话: 'Galgame · ' + 玩法中文(),
        标题: '整套前端页', 应用话: '应用整套前端页', 状态话: '',
        不保存导入: true,
        简版说明: '保存 / 导入整套前端页请到「美化 → 前端 → 套装预览」；这里只负责选用并应用到当前卡，避免和第二套入口打架。'
      }) + '</div>';
    }
    return '<div data-tpl-whole-kind="gal" class="tpl-card">' +
      '<div class="tpl-h"><b>整套前端页</b><span class="mk3-state ' + (已应用 ? 'ok' : 'warn') + '">' + (已应用 ? '已应用' : '待应用') + '</span></div>' +
      '<label>整套前端页 <select class="bp-sel" data-tpl-whole-choice>' + 普通整档选项HTML(列, 选) + '</select></label>' +
      '<div class="bp-actions"><button type="button" class="bp-btn bp-btn-p" data-tpl-whole-apply' + (适配.可应用 ? '' : ' disabled') + '>应用整套前端页</button></div>' +
      '<div data-tpl-whole-adapt>' + 普通整档适配HTML(适配) + '</div></div>';
  }
  function gal整套应用(t) {
    var k = 套件();
    if (!k || typeof k.装载前端页 !== 'function') return Promise.resolve({ ok: false, 话: 'GAL套件 未加载或缺少装载接口，应用不了整套模板' });
    if (!t) return Promise.resolve({ ok: false, 话: '请选择整套前端页' });
    /* 提交前重验：按钮生成时的适配结果可能已经过期（变量 / 设定库 / 模式刚被别处改过）。 */
    var 适配 = gal整档适配(t);
    if (!适配 || 适配.可应用 !== true) {
      return Promise.resolve({ ok: false, 待试玩: (适配 && 适配.待试玩) || [],
        话: '整套前端页还有未满足的依赖，未应用：' + (((适配 && 适配.红) || []).join('；') || '未知原因') });
    }
    /* 走既有的整套应用接口：它会接变量 / 正则 / 媒体 / 格式词条，并把自带面板装进当前卡。 */
    var 记 = null;
    try { 记 = k.装载前端页(t.id) }
    catch (e) { return Promise.resolve({ ok: false, 话: '应用失败：' + ((e && e.message) || e) }) }
    if (!记 || 记.好 !== true) {
      return Promise.resolve({ ok: false, 话: '模板没有应用到卡：' + ((记 && (记.错 || (记.跳过 || []).join('；'))) || '套装接口未确认') });
    }
    var 尾 = '';
    try {
      var 件 = (记.变量 || []).length + (记.正则 || []).length + (记.媒体 || []).length + (记.词条 || []).length;
      if (件) 尾 = '；接上接口 ' + 件 + ' 项';
    } catch (e2) {}
    if (t.内置) return Promise.resolve({ ok: true, 话: '已应用内置前端页' + 尾 });
    /* 随卡：把这份整套前端页也写进 CARDINFO.模板制作，换机 / 换工程后仍能选回来。 */
    var 依 = (t.依赖 && typeof t.依赖 === 'object' && !是数组(t.依赖)) ? 深(t.依赖) : {};
    依.格式 = 'galgame'; 依.整套 = 'galgame'; 依.前端页 = true;
    return Promise.resolve(写模板持久(t.id, t.参数 || {}, {
      名: t.名, 页面: t.页面 || null, 依赖: 依, 面板: t.面板 || [], 来源: '前端页'
    }, 捕获来源())).then(function (r) {
      if (!r || r.ok !== true) {
        return { ok: true, 随卡: false, 话: '已应用整套前端页「' + (t.名 || t.id) + '」到当前卡' + 尾 +
          '；但随卡保存没有完成：' + ((r && (r.错 || r.话)) || '保存接口未确认') };
      }
      return { ok: true, 随卡: true, 话: '已应用整套前端页「' + (t.名 || t.id) + '」并随卡保存' + 尾 };
    }, function (e3) {
      return { ok: true, 随卡: false, 话: '已应用整套前端页「' + (t.名 || t.id) + '」到当前卡' + 尾 +
        '；但随卡保存失败：' + ((e3 && e3.message) || e3) };
    });
  }

  function 状态栏字段们(区) {
    try { return (区 && 是数组(区.状态栏字段)) ? 区.状态栏字段 : [] } catch (e) { return [] }
  }
  function 普通记话(话, 错) {
    界面.普通提示 = String(话 == null ? '' : 话);
    界面.普通错 = !!错;
  }
  /* 持久化是异步的：不改整页 DOM（会把粘贴的导入文本和已选文件清掉），
     只原地更新提示条和普通模板库那几个控件的禁用态。 */
  function 更新普通提示DOM(根) {
    var 盒 = null;
    if (根) 盒 = 模板根查(根, '[data-tpl-norm-say]');
    else { try { 盒 = document.querySelector('[data-tpl-norm-say]') } catch (e) {} }
    if (!盒) return false;
    var 话 = 界面.普通提示;
    if (!话) { 盒.hidden = true; 盒.innerHTML = ''; return true }
    盒.hidden = false;
    盒.innerHTML = '<div class="mk3-issue ' + (界面.普通错 ? 'bad' : 'ok') + '">' +
      (界面.普通错 ? '✗ ' : '✓ ') + 逃(话) + '</div>';
    return true;
  }
  function 普通置忙(忙, 根) {
    界面.普通忙 = !!忙;
    try {
      var 钮们 = 根 ? 模板根查们(根, '[data-tplmake="普通保存"],[data-tplmake="普通导出"],[data-tplmake="普通使用"],[data-tplmake="普通应用"],[data-tplmake="导入"][data-id="normal-say"]') : document.querySelectorAll('[data-tplmake="普通保存"],[data-tplmake="普通导出"],[data-tplmake="普通使用"],[data-tplmake="普通应用"],[data-tplmake="导入"][data-id="normal-say"]');
      for (var i = 0; i < 钮们.length; i++) {
        var 钮 = 钮们[i];
        钮.disabled = !!忙;
        if (钮.getAttribute('data-tplmake') === '普通保存') {
          if (忙) 钮.setAttribute('aria-busy', 'true');
          else 钮.removeAttribute('aria-busy');
          钮.textContent = 忙 ? '保存中…' : '💾 存入模板库';
        }
      }
      var 参控 = 根 ? 模板根查们(根, '[data-tplmake="普通参"],[data-tplmake="普通多选"]') : document.querySelectorAll('[data-tplmake="普通参"],[data-tplmake="普通多选"]');
      for (var j = 0; j < 参控.length; j++) 参控[j].disabled = !!忙;
      var 名框 = 根 ? 模板根查(根, '[data-tplmake="普通名"]') : document.querySelector('[data-tplmake="普通名"]');
      if (名框) 名框.disabled = !!忙;
      var 文框 = 根 ? 模板根查(根, '[data-tplmake="importtext"][data-id="normal-say"]') : document.querySelector('[data-tplmake="importtext"][data-id="normal-say"]');
      if (文框) 文框.disabled = !!忙;
      var 文件 = 根 ? 模板根查(根, '[data-tplmake="file"][data-id="normal-say"]') : document.querySelector('[data-tplmake="file"][data-id="normal-say"]');
      if (文件) 文件.disabled = !!忙;
    } catch (e) {}
  }
  /* ---------------- 普通卡模板库：存入 / 导出 / 导入 / 应用 ----------------
     作者级模板库只存「正文与状态栏」参数，跨工程可见；保存 / 导入不改卡。
     卡内 CARDINFO.模板制作.模板们['normal-say'] 只在「应用到当前卡」时写，
     作品真源始终是 CARDINFO.制作区，快照不复制它。
     导入先整份校验（格式 / 版本 / 模式 / id / 每个参数的类型·范围·枚举），
     有一项不合格就整份拒绝 —— 不靠「改参数合法」把坏值归一后冒充合法。 */
  function 普通功能可用() {
    if (是g卡()) return { ok: false, 话: '这是 galgame 卡，普通卡模板只在普通卡上使用' };
    if (是宝可梦模式()) return { ok: false, 话: '宝可梦卡使用独立前端，不能套用普通卡模板' };
    return { ok: true };
  }
  function 普通字段表() {
    var 区 = 制作区模块();
    /* 无原型表：字段键只来自 状态栏字段，避免 toString / constructor 这类
       继承来的属性冒充「已知键」通过未知键检查。 */
    var 表 = Object.create(null);
    var 定义 = 区 && typeof 区.找模板 === 'function' ? 区.找模板('normal-say') : null;
    var 字段们 = 定义 && Array.isArray(定义.字段) ? 定义.字段 : [];
    字段们.forEach(function (f) { if (f && f.键) 表[f.键] = f });
    return 表;
  }
  function 普通单值校验(f, v) {
    var 类 = String(f.类型 || '');
    if (类 === '开关') {
      if (typeof v !== 'boolean') return { ok: false, 错: '类型不对（应为 true / false）' };
      return { ok: true };
    }
    if (类 === '数') {
      if (typeof v !== 'number' || !isFinite(v)) return { ok: false, 错: '类型不对（应为数字）' };
      var 底 = Number(f.最小), 上 = Number(f.最大);
      if (isFinite(底) && v < 底) return { ok: false, 错: '超出范围 ' + 底 + '..' + (isFinite(上) ? 上 : '∞') + '（实际 ' + v + '）' };
      if (isFinite(上) && v > 上) return { ok: false, 错: '超出范围 ' + (isFinite(底) ? 底 : '-∞') + '..' + 上 + '（实际 ' + v + '）' };
      return { ok: true };
    }
    if (类 === '选') {
      var 值们 = 数组(f.选项).map(function (o) { return (o && typeof o === 'object') ? o.值 : o });
      var 数型 = 值们.length > 0 && 值们.every(function (x) { return typeof x === 'number' });
      if (数型) {
        if (typeof v !== 'number' || 值们.indexOf(v) < 0) return { ok: false, 错: '不在可选值里（' + 值们.join(' / ') + '）' };
      } else if (typeof v !== 'string' || 值们.map(String).indexOf(v) < 0) {
        return { ok: false, 错: '不在可选值里（' + 值们.join(' / ') + '）' };
      }
      return { ok: true };
    }
    if (类 === '多选') {
      if (!是数组(v)) return { ok: false, 错: '类型不对（应为数组）' };
      if (f.键 === '公开变量') {
        /* 动态作者变量名按安全标识校验，不用会过期的静态选项白名单。 */
        for (var d = 0; d < v.length; d++) {
          var 变量名 = typeof v[d] === 'string' ? v[d].trim() : '';
          if (!变量名 || 变量名 === '__proto__' || 变量名 === 'constructor' || 变量名 === 'prototype') {
            return { ok: false, 错: '公开变量名须为 trim 后非空的安全字符串' };
          }
        }
        return { ok: true };
      }
      var 可 = 数组(f.选项).map(function (o) { return String((o && typeof o === 'object') ? o.值 : o) });
      for (var i = 0; i < v.length; i++) {
        if (typeof v[i] !== 'string' || 可.indexOf(v[i]) < 0) return { ok: false, 错: '含不认识的值「' + v[i] + '」' };
      }
      return { ok: true };
    }
    return { ok: false, 错: '字段类型「' + 类 + '」暂不支持校验' };
  }
  function 普通参数校验(参) {
    var 表 = 普通字段表();
    var 键们 = Object.keys(表);
    if (!键们.length) return { ok: false, 错: '「制作区」没有状态栏字段定义，无法校验参数' };
    if (!参 || typeof 参 !== 'object' || 是数组(参)) return { ok: false, 错: '参数必须是对象' };
    var 给 = Object.keys(参);
    for (var i = 0; i < 给.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(表, 给[i])) return { ok: false, 错: '参数里有不认识的键「' + 给[i] + '」' };
    }
    var 副本 = 深(参);
    for (var j = 0; j < 键们.length; j++) {
      var f = 表[键们[j]];
      /* 只给新增的动态白名单字段做历史模板兼容，其余缺项仍报错。 */
      if (f.键 === '公开变量' && !Object.prototype.hasOwnProperty.call(副本, f.键)) 副本[f.键] = [];
      if (!Object.prototype.hasOwnProperty.call(副本, f.键)) return { ok: false, 错: '缺少参数「' + (f.标签 || f.键) + '」' };
      var 判 = 普通单值校验(f, 副本[f.键]);
      if (!判.ok) return { ok: false, 错: '参数「' + (f.标签 || f.键) + '」' + 判.错 };
    }
    return { ok: true, 参数: 副本 };
  }
  function 普通快照参数(原) {
    var 参 = 深(原);
    if (Object.prototype.hasOwnProperty.call(参, '字速')) {
      var 区 = 制作区模块();
      if (参.默认字速 === undefined && 区 && typeof 区.补参数 === 'function') {
        参.默认字速 = 区.补参数('normal-say', { 字速: 参.字速 }).默认字速;
      }
      delete 参.字速;
    }
    var 判 = 普通参数校验(参);
    return 判.ok ? 判.参数 : 参;
  }
  function 读普通快照() {
    var 列 = 普通整档可选(), d = 读全部();
    var 选中id = 普通选择明确 ? 整文(普通整档选中) : '';
    var 选项id = 选中id || 普通整档当前ID(列);
    var id = 选项id.indexOf(普通快照前缀) === 0 ? 选项id.slice(普通快照前缀.length) : '';
    if (!id && !选项id && !d.普通已应用) id = 'normal-say';
    if (!id || !Object.prototype.hasOwnProperty.call(d.模板们, id)) return null;
    var t = d.模板们[id];
    if (!t || typeof t !== 'object' || !t.参数 || typeof t.参数 !== 'object' || 是数组(t.参数)) return null;
    return {
      参数: 普通快照参数(t.参数),
      依赖: (t.依赖 && typeof t.依赖 === 'object' && !是数组(t.依赖)) ? 深(t.依赖) : {},
      id: id, 名: 整文(t.名) || id,
      来源: String(t.来源 || ''), 更新于: String(t.更新于 || '')
    };
  }
  /* ============================================================
     普通模板库的持久化只走这一条，不再借道写全部。
     ------------------------------------------------------------
     · saveCard 收候选对象 —— 调用那一刻就做快照，不会把等待期间
       别的入口对 CARDINFO 的改动顺带提交；
     · 必须等真实结果：离线时 saveCard 会 resolve({ ok:true, local:true })，
       那不是落盘，不能算成功；
     · 失败时只在「当前卡还是这张、模板还是本次候选」时回滚，
       不盖掉别处刚写进来的新值；
     · 工程切走就不回滚、也不写当前卡，旧工程的结果留给原工程核对。
     ============================================================ */
  var 普通持久化中 = false;
  function 写普通快照(参, 来源, 选项) {
    选项 = (选项 && typeof 选项 === 'object') ? 选项 : {};
    var 模板id = 整文(选项.id) || 'normal-say';
    if (普通持久化中) return Promise.resolve({ ok: false, busy: true, 话: '上一次模板保存 / 导入还没完成，请稍候再试' });
    if ((typeof 设卡类型忙 !== 'undefined' && 设卡类型忙 === true) || (制作区模块() && typeof 制作区模块().保存中 === 'function' && 制作区模块().保存中())) return Promise.resolve({ ok: false, busy: true, 话: '正在保存或切换模式，请稍候' });
    if (typeof STORE === 'undefined' || !STORE || !STORE.live) {
      return Promise.resolve({ ok: false, unavailable: true, 话: '本地服务未连接，模板没有落盘；原模板 / 导入内容保持不变' });
    }
    if (typeof STORE.saveCard !== 'function') {
      return Promise.resolve({ ok: false, 话: '保存接口没加载，模板没有写入；原模板 / 导入内容保持不变' });
    }
    var 原STORE = STORE;
    var ci = CARDINFO读();
    if (!ci) return Promise.resolve({ ok: false, 话: '卡还没加载，模板没有写入；原模板 / 导入内容保持不变' });
    var d = 读全部();
    var 旧 = (d.模板们[模板id] && typeof d.模板们[模板id] === 'object') ? d.模板们[模板id] : {};
    d.普通已应用 = 模板id;
    if (!选项.只记应用) {
      d.模板们[模板id] = {
        名: 整文(选项.名) || 整文(旧.名) || 模板id,
        参数: 深(参),
        页面: 旧.页面 || null,
        依赖: (选项.依赖 && typeof 选项.依赖 === 'object') ? 深(选项.依赖) : ((旧.依赖 && typeof 旧.依赖 === 'object') ? 深(旧.依赖) : {}),
        来源: 来源 || 旧.来源 || '作者',
        更新于: new Date().toISOString()
      };
      if (是数组(d.顺序) && d.顺序.indexOf(模板id) < 0) d.顺序.push(模板id);
    }
    var 原 = ci[数据键];
    var 候选签名 = '';
    var 候选卡 = null;
    try {
      候选签名 = JSON.stringify(d);
      候选卡 = 深(ci);
      候选卡[数据键] = 深(d);
    } catch (e) {
      return Promise.resolve({ ok: false, 话: '复制当前卡数据失败，模板没有写入：' + ((e && e.message) || e) });
    }
    var 原工程 = STORE.project, 原库 = STORE.vault;
    /* 先放进当前卡，失败时再按条件撤回 —— 保存期间读模板的界面能看到本次候选。 */
    ci[数据键] = d;
    普通持久化中 = true;
    var 保存;
    try { 保存 = STORE.saveCard(候选卡) }
    catch (e) { 保存 = Promise.reject(e) }
    function 撤回(原因) {
      var 可回滚 = false;
      try {
        var 现在 = CARDINFO读();
        可回滚 = (typeof STORE !== 'undefined' && STORE && STORE === 原STORE && STORE.project === 原工程 && STORE.vault === 原库 &&
          现在 === ci && ci[数据键] === d && !!候选签名 && JSON.stringify(ci[数据键]) === 候选签名);
        if (可回滚) {
          if (原 === undefined) { try { delete ci[数据键] } catch (e0) {} }
          else ci[数据键] = 原;
        }
      } catch (e1) { 可回滚 = false }
      return {
        ok: false, 回滚: 可回滚,
        话: 可回滚
          ? ('保存失败，已撤回这次模板改动，原模板 / 导入内容还在：' + 原因)
          : ('保存失败；模板期间又被改过，未自动回滚，请核对：' + 原因)
      };
    }
    function 仍当前() {
      try {
        return typeof STORE !== 'undefined' && !!STORE && STORE === 原STORE &&
          STORE.project === 原工程 && STORE.vault === 原库 && CARDINFO读() === ci;
      } catch (e) { return false }
    }
    return Promise.resolve(保存).then(function (r) {
      /* 先核对上下文再处理结果：工程 / 卡 / STORE 任一变了，这次结果就属于旧卡，
         既不回滚当前卡，也不把它当成当前卡的保存结果。 */
      if (!仍当前()) {
        return { ok: false, moved: true, 话: '工程已切换；本次保存结果没有写入当前工程，请在原工程核对模板' };
      }
      if (r && r.local === true) return 撤回('本地服务离线，模板只留在本页，没有落盘');
      if (!r || r.ok !== true) return 撤回('服务端未确认保存');
      return { ok: true, 话: '模板已保存到卡' };
    }, function (e) {
      var 原因 = (e && e.message) || String(e == null ? '未知原因' : e);
      if (!仍当前()) {
        return { ok: false, moved: true, 话: '工程已切换；本次保存失败，结果没有写入当前工程，请在原工程核对模板：' + 原因 };
      }
      return 撤回(原因);
    }).finally(function () {
      普通持久化中 = false;
    });
  }
  function 普通参数摘要(参) {
    if (!参 || typeof 参 !== 'object') return '';
    var 段 = [];
    if (参.状态栏 !== undefined) 段.push('状态栏 ' + (参.状态栏 ? '开' : '关'));
    if (参.状态栏头像 !== undefined) 段.push('头像 ' + (参.状态栏头像 ? '开' : '关'));
    if (参.名字样式 !== undefined) 段.push('名字 ' + 参.名字样式);
    if (参.背景 !== undefined) 段.push('背景 ' + (参.背景 ? '开' : '关'));
    if (参.音频 !== undefined) 段.push('音频 ' + (参.音频 ? '开' : '关'));
    if (参.默认字速 !== undefined) 段.push('字速 ' + 参.默认字速);
    return 段.join(' · ');
  }
  function 普通默认模板名() {
    var 手 = 整文(界面.普通模板名);
    if (手) return 手;
    var 选 = 普通整档找(普通整档可选(), 普通整档选中);
    if (选 && 选.内置 !== true) {
      var 选名 = 整文(选.名);
      if (选名 && 选名 !== 整文(选.id) && 选名 !== 'normal-say') return 选名;
    }
    var 固 = 作者库列().filter(function (x) { return x && x.id === 'normal-say' })[0];
    var 固名 = 固 ? 整文(固.名) : '';
    if (固名 && 固名 !== 'normal-say') return 固名;
    return '普通卡模板';
  }
  function 保存普通模板(名) {
    同步普通选择所属卡();
    var 可用 = 普通功能可用();
    if (!可用.ok) return Promise.resolve(可用);
    var 区 = 制作区模块();
    if (!区) return Promise.resolve({ ok: false, 话: '「制作区」模块没加载，保存不了普通卡模板' });
    var s = null;
    try { s = 区.状态() } catch (e) {}
    s = s || { 模板: '', 参数: {} };
    var 参 = null;
    if (s.模板 === 'normal-say' && s.参数 && typeof s.参数 === 'object') {
      try { 参 = (typeof 区.补参数 === 'function') ? 区.补参数('normal-say', s.参数) : 深(s.参数) } catch (e2) { 参 = 深(s.参数) }
    } else {
      try { 参 = (typeof 区.默认参数 === 'function') ? 区.默认参数('normal-say') : null } catch (e3) { 参 = null }
    }
    if (!参) return Promise.resolve({ ok: false, 话: '拿不到普通卡参数，保存失败' });
    var 判 = 普通参数校验(参);
    if (!判.ok) return Promise.resolve({ ok: false, 话: '当前参数不合法，未保存：' + 判.错 });
    var 名2 = 整文(名) || 普通默认模板名();
    if (!名2) return Promise.resolve({ ok: false, 话: '请填写模板名称' });
    /* 只写作者级库（跨工程），不写当前卡、不写固定槽。
       以操作开始时的稳定 id / 版本为准：更新本人已选条目；
       改名不会动别的同名条目；重名 / 别处先改过都明确报冲突，不静默覆盖。 */
    var 依 = { 格式: 'normal', 前端模板: 'normal-say' };
    var 项 = { 名: 名2, 参数: 判.参数, 依赖: 依, 来源: '作者库', 作用域: '状态栏参数' };
    var 选项 = { 更新已选: false };
    var 选中ID = 整文(普通整档选中);
    var 原项 = 选中ID ? 作者库原始项(选中ID) : null;
    if (原项) {
      项.id = 选中ID;
      选项.更新已选 = true;
      选项.期望版本 = 库项版本(原项);
    }
    return 作者库写入(项, 选项).then(function (lr) {
      if (!lr || lr.ok !== true) return Object.assign({}, lr || {}, { ok: false, 话: (lr && lr.话) || '保存失败' });
      var id = 整文(lr.条目 && lr.条目.id);
      普通整档选中 = id;
      普通选择明确 = true;
      界面.普通模板名 = 名2;
      return { ok: true, id: id, 名: 名2, 话: '已存入作者模板库「' + 名2 + '」（跨工程可见）；当前卡未改，点「应用到当前卡」才写卡' };
    });
  }
  function 导出普通数据() {
    var 可用 = 普通功能可用();
    if (!可用.ok) return null;
    /* 导出当前选中 / 卡内快照 / 当前编辑参数，任一可用即可；
       不再要求「先写进卡」才有东西可导。 */
    var 列 = 普通整档可选();
    var 选 = 普通整档找(列, 普通选择明确 ? 普通整档选中 : 普通整档当前ID(列));
    var 快 = 读普通快照();
    var 参 = null, 依 = null, 名 = '普通卡模板';
    if (选 && 选.内置 !== true && 选.参数) {
      参 = 深(选.参数); 名 = 整文(选.名) || 名;
      依 = (选.依赖 && typeof 选.依赖 === 'object' && !是数组(选.依赖)) ? 深(选.依赖) : {};
    } else if (选 && 选.内置 === true) {
      参 = 普通整档默认参();
      名 = 整文(选.名) || 名;
      依 = { 格式: 'normal', 前端模板: 'normal-say' };
    } else if (快) {
      参 = 深(快.参数);
      依 = (快.依赖 && typeof 快.依赖 === 'object' && !是数组(快.依赖)) ? 深(快.依赖) : {};
      名 = 快.名 || 名;
    } else {
      var 区 = 制作区模块(), s = null;
      try { s = 区 ? 区.状态() : null } catch (e) {}
      if (s && s.参数 && typeof s.参数 === 'object') 参 = 深(s.参数);
      else { try { 参 = (区 && typeof 区.默认参数 === 'function') ? 区.默认参数('normal-say') : null } catch (e2) { 参 = null } }
      名 = 普通默认模板名();
      依 = { 格式: 'normal', 前端模板: 'normal-say' };
    }
    if (!参 || !依) return null;
    var 判 = 普通参数校验(参);
    if (!判.ok) return null;
    /* 依赖必须随正式导出走：否则导入到新工程只剩参数，整套模板的格式 / 前端模板归属丢失。 */
    if (!整文(依.格式)) 依.格式 = 'normal';
    if (!整文(依.前端模板)) 依.前端模板 = 'normal-say';
    return {
      格式: 'eleckoi.tpl-make', 版本: 1, 模式: 'normal', id: 'normal-say',
      名: 名 || '普通卡模板',
      参数: 判.参数,
      依赖: 依,
      更新时间: new Date().toISOString()
    };
  }
  function 导出普通模板() {
    var 可用 = 普通功能可用();
    if (!可用.ok) { 普通记话(可用.话, true); 说(界面.普通提示); return false }
    var o = 导出普通数据();
    if (!o) { 普通记话('还没有可导出的普通卡模板 —— 先在下方「存入模板库」保存，或在已存模板下拉里选一个', true); 说(界面.普通提示); return false }
    var 好 = 下载('模板-普通卡-正常输出.json', JSON.stringify(o, null, 2));
    普通记话(好 ? '已导出普通卡模板 JSON' : '导出失败（这个环境不能下载）', !好);
    说(界面.普通提示);
    return 好;
  }
  function 交付模板列表() {
    var pk = 宝可梦模板模块();
    if (pk && typeof pk.生效 === 'function' && pk.生效()) {
      return (typeof pk.有快照 === 'function' && pk.有快照()) ? [{ id: 'pokemon-journey-battle', 名称: '宝可梦 · 旅途与对战' }] : [];
    }
    if (是宝可梦模式()) return [];
    if (是g卡()) {
      var 结果 = [], 们 = 定义们();
      for (var i = 0; i < 们.length; i++) {
        var 定 = 们[i], 数 = null;
        try { 数 = 导出数据(定.id) } catch (e) { 数 = null }
        /* 和下面的「面板整包」区分：这里只出五块模板参数（eleckoi.tpl-make），
           不含页面 HTML/CSS/JS；面板整包是 .gal面板.json，走套装导入。 */
        if (数) 结果.push({ id: 定.id, 名称: '五块模板：' + 定.名 });
      }
      var 面板源们 = [];
      try {
        if (typeof GAL套件 !== 'undefined' && GAL套件 && typeof GAL套件.面板们 === 'function') {
          面板源们 = GAL套件.面板们() || [];
        }
      } catch (e) { 面板源们 = []; }
      if (是数组(面板源们)) {
        for (var j = 0; j < 面板源们.length; j++) {
          var 面板源 = 面板源们[j];
          if (!面板源 || 面板源.id == null) continue;
          var 面板id = String(面板源.id);
          if (!面板id || !面板id.trim()) continue;
          var 面板名 = String(面板源.名 == null ? '' : 面板源.名);
          结果.push({ id: 'gal-panel:' + 面板id, 名称: '面板整包：' + (面板名 || 面板id) });
        }
      }
      return 结果;
    }
    var o = 导出普通数据();
    if (!o) return [];
    return [{ id: 'normal-say', 名称: o.名 || 'normal-say' }];
  }
  async function 交付模板(id) {
    id = String(id == null ? '' : id);
    var 们 = 交付模板列表(), 在 = false;
    for (var i = 0; i < 们.length; i++) if (String(们[i].id) === id) { 在 = true; break }
    if (!在) return false;
    if (id === 'pokemon-journey-battle') {
      var pk = 宝可梦模板模块();
      return !!(pk && typeof pk.导出模板 === 'function' && (await pk.导出模板()));
    }
    if (id === 'normal-say') return !!导出普通模板();
    if (id.indexOf('gal-panel:') === 0) {
      var 面板id = id.slice('gal-panel:'.length);
      var 套 = null;
      try { 套 = (typeof GAL套件 !== 'undefined' && GAL套件) ? GAL套件 : null } catch (e) {}
      if (!套 || typeof 套.导出单面板 !== 'function') return false;
      /* HUD / 场景 / 选项块生成页面要数值生成物。真实第六步预览通常会先载入，
         但页面刚就绪就点导出时也可能还没载入；这里等一次，不让按钮「没反应」。 */
      try {
        var 面板 = typeof 套.找面板 === 'function' ? 套.找面板(面板id) : null;
        var 类 = 面板 ? String(面板.类型 || '') : '';
        var 要数 = !!类 && 类 !== 'custom' && 类 !== 'frontpage';
        var 已有 = typeof 套.数 === 'function' ? !!套.数() : true;
        if (要数 && !已有 && typeof 套.载入 === 'function') {
          await new Promise(function (完成) {
            var 完了 = false;
            var 计 = setTimeout(function () { if (完了) return; 完了 = true; 完成() }, 5000);
            try {
              套.载入(function () { if (完了) return; 完了 = true; clearTimeout(计); 完成() });
            } catch (e) {
              if (完了) return; 完了 = true; clearTimeout(计); 完成();
            }
          });
        }
      } catch (e) {}
      try { return !!套.导出单面板(面板id) } catch (e) {}
      return false;
    }
    return !!(await 导出模板(id));
  }
  function 导入普通数据(o) {
    function 拒绝(错) { return Promise.resolve({ ok: false, 错: 错 }) }
    var 可用 = 普通功能可用();
    if (!可用.ok) return 拒绝(可用.话);
    if (!o || typeof o !== 'object' || 是数组(o)) return 拒绝('模板 JSON 是空的');
    if (String(o.格式 || '') !== 'eleckoi.tpl-make') return 拒绝('格式不对：应为 eleckoi.tpl-make（实际「' + String(o.格式 || '') + '」）');
    if (o.版本 !== 1) return 拒绝('版本不对：只支持 1（实际「' + String(o.版本) + '」）');
    if (String(o.模式 || '') !== 'normal') return 拒绝('模式不对：普通卡模板必须是 normal（实际「' + String(o.模式 || '') + '」）');
    if (String(o.id || '') !== 'normal-say') return 拒绝('模板文件种类不对：这不是普通卡模板');
    if (!o.参数 || typeof o.参数 !== 'object' || 是数组(o.参数)) return 拒绝('缺少 参数 对象');
    if (o.依赖 != null && (typeof o.依赖 !== 'object' || 是数组(o.依赖))) return 拒绝('依赖格式不对：应为对象');
    var 判 = 普通参数校验(o.参数);
    if (!判.ok) return 拒绝(判.错);
    var 名 = 整文(o.名) || 整文(o.名称) || '导入模板';
    if (作者库列().some(function (x) { return 整文(x.名) === 名 })) {
      return 拒绝('作者模板库里已有同名模板「' + 名 + '」；没有覆盖，请先改名再导入。');
    }
    var 依 = (o.依赖 && typeof o.依赖 === 'object') ? 深(o.依赖) : {};
    if (!整文(依.格式)) 依.格式 = 'normal';
    if (!整文(依.前端模板)) 依.前端模板 = 'normal-say';
    /* 只进作者级库（跨工程），不改当前卡，也不写固定槽位。 */
    return 作者库写入({ 名: 名, 参数: 判.参数, 依赖: 依, 来源: '导入', 作用域: '状态栏参数' }, { 拒绝同名: true }).then(function (r) {
      if (!r || r.ok !== true) return Object.assign({}, r || {}, { ok: false, 错: (r && r.话) || '写模板库失败' });
      var id = 整文(r.条目 && r.条目.id);
      普通整档选中 = id;
      普通选择明确 = true;
      界面.普通模板名 = 名;
      return { ok: true, id: id, 名: 名, 话: '已导入到作者模板库「' + 名 + '」；当前卡未改，点「应用到当前卡」才写卡' };
    });
  }
  function 使用普通模板() {
    var 可用 = 普通功能可用();
    if (!可用.ok) return { ok: false, 话: 可用.话 };
    var 快 = 读普通快照();
    if (!快) return { ok: false, 话: '当前卡内还没有已存快照 —— 在已存模板下拉里选一个，点「应用到当前卡」' };
    var 判 = 普通参数校验(快.参数);
    if (!判.ok) return { ok: false, 话: '已存模板参数不合法，未应用：' + 判.错 };
    var 区 = 制作区模块();
    if (!区) return { ok: false, 话: '「制作区」模块没加载，使用不了普通卡模板' };
    if (typeof 区.应用模板 !== 'function') return { ok: false, 话: '「制作区」缺少应用模板接口，未应用普通卡模板' };
    var s = null;
    try { s = 区.状态() } catch (e) {}
    s = s || { 模板: '', 参数: {} };
    /* 直接交给制作区共用保存锁：应用模板内部自行选模板（同模板保留参数）、
       等配置和格式写完；这里不再手工 选模板 / 套用确定，也不额外等待。 */
    return 区.应用模板('normal-say', { 参数: 判.参数, 来源模板: s.模板 || '' });
  }
  function 普通改参(键, 值) {
    var 可用 = 普通功能可用();
    if (!可用.ok) return Promise.resolve(可用);
    var 区 = 制作区模块();
    if (!区) return Promise.resolve({ ok: false, 话: '「制作区」模块没加载，改不了状态栏参数' });
    if (typeof 区.修改模板参数 !== 'function') return Promise.resolve({ ok: false, 话: '「制作区」缺少修改模板参数接口，改不了状态栏参数' });
    /* 交给制作区共用保存动作：它自己会先选 normal-say（并核对成功）再改参数，
       不再在锁外 确保普通模板 / 直接改参数。 */
    return 区.修改模板参数('normal-say', 键, 值);
  }
  function 普通应用() {
    var 可用 = 普通功能可用();
    if (!可用.ok) return { ok: false, 话: 可用.话 };
    var 区 = 制作区模块();
    if (!区) return { ok: false, 话: '「制作区」模块没加载，应用不了状态栏参数' };
    if (typeof 区.应用模板 !== 'function') return { ok: false, 话: '「制作区」缺少应用模板接口，未应用状态栏参数' };
    /* 不先调 确保普通模板（那会绕过共用保存锁）；应用模板自己会选模板并保留参数。 */
    return Promise.resolve(区.应用模板('normal-say')).then(function (r) {
      if (r && r.ok === false) return r;
      /* 应用是唯一写随卡快照的动作；保存 / 导入只进作者库。 */
      var s = null;
      try { s = 区.状态() } catch (e) {}
      var 参 = (s && s.参数 && typeof s.参数 === 'object') ? s.参数 : null;
      if (!参) { try { 参 = (typeof 区.默认参数 === 'function') ? 区.默认参数('normal-say') : null } catch (e2) { 参 = null } }
      if (!参) return Object.assign({ ok: true }, r || {}, { 话: ((r && r.话) || '已应用到当前卡') + '；随卡快照没有写入：拿不到当前参数' });
      var 判 = 普通参数校验(参);
      if (!判.ok) return Object.assign({ ok: true }, r || {}, { 话: ((r && r.话) || '已应用到当前卡') + '；随卡快照没有写入：' + 判.错 });
      var 名 = 整文(界面.普通模板名) || 普通默认模板名();
      return 写普通快照(判.参数, '应用', { id: 'normal-say', 名: 名, 依赖: { 格式: 'normal', 前端模板: 'normal-say' } }).then(function (sr) {
        var 话 = (r && r.话) || '已应用到当前卡';
        if (!sr || sr.ok !== true) return Object.assign({ ok: true }, r || {}, { 话: 话 + '；随卡快照没有保存：' + ((sr && (sr.话 || sr.错)) || '保存接口未确认') });
        return Object.assign({ ok: true }, r || {}, { 话: 话 + '；已写入随卡快照' });
      }, function (e3) {
        return Object.assign({ ok: true }, r || {}, { 话: ((r && r.话) || '已应用到当前卡') + '；随卡快照保存失败：' + ((e3 && e3.message) || e3) });
      });
    });
  }
  function 执行普通应用任务(用已存, 动作, 根) {
    if (界面.普通忙) return;
    var 任务根 = 根 || null;
    var 查任务 = function (选择器) {
      if (任务根) return 模板根查(任务根, 选择器);
      try { return document.querySelector(选择器) } catch (e) { return null }
    };
    var ci = CARDINFO读();
    var 有库 = (typeof STORE !== 'undefined' && STORE);
    var project = 有库 ? STORE.project : undefined;
    var vault = 有库 ? STORE.vault : undefined;
    function 仍当前() {
      try {
        return CARDINFO读() === ci && !!有库 &&
          typeof STORE !== 'undefined' && STORE === 有库 &&
          STORE.project === project && STORE.vault === vault &&
          !!普通功能可用().ok;
      } catch (e) { return false }
    }
    var 旧导入 = null, 旧文件 = null;
    var 能查DOM = !!任务根 || (typeof document !== 'undefined' && document && document.querySelector);
    try {
      if (能查DOM) {
        旧导入 = 查任务('[data-tplmake="importtext"][data-id="normal-say"]');
        旧文件 = 查任务('[data-tplmake="file"][data-id="normal-say"]');
      }
    } catch (e) { 能查DOM = false }
    普通置忙(true, 任务根);
    普通记话('正在保存状态栏配置…', false);
    更新普通提示DOM(任务根);
    return Promise.resolve().then(function () {
      if (!仍当前()) return { ok: false, moved: true };
      try {
        return (typeof 动作 === 'function') ? 动作() : (用已存 ? 使用普通模板() : 普通应用());
      } finally {
        if (能查DOM && 仍当前()) {
          try {
            var 新导入 = 查任务('[data-tplmake="importtext"][data-id="normal-say"]');
            var 新文件 = 查任务('[data-tplmake="file"][data-id="normal-say"]');
            if (旧导入 && !旧导入.isConnected && 新导入 && 新导入.parentNode) {
              新导入.parentNode.replaceChild(旧导入, 新导入);
            }
            if (旧文件 && !旧文件.isConnected && 新文件 && 新文件.parentNode) {
              新文件.parentNode.replaceChild(旧文件, 新文件);
            }
          } catch (e) {}
        }
      }
    }).then(function (果) {
      if (仍当前()) {
        普通记话((果 && 果.话) || (果 && 果.ok ? '状态栏配置已保存。' : '应用失败'), !(果 && 果.ok));
        说(界面.普通提示);
      }
      return 果;
    }).catch(function (e) {
      if (!仍当前()) return { ok: false, moved: true };
      var 话 = '应用出错：' + ((e && e.message) || e);
      普通记话(话, true);
      说(界面.普通提示);
      return { ok: false, 话: 话 };
    }).finally(function () {
      界面.普通忙 = false;
      if (仍当前()) {
        普通置忙(false, 任务根);
        更新普通提示DOM(任务根);
      }
    });
  }
  /* 普通模板库的 UI 任务入口（保存 / 粘贴导入 / 文件导入共用）：
     · 先捕获 STORE 对象、project、vault、CARDINFO 和当前普通模式，动作里可随时核对；
     · 任务结束只有原上下文才更新提示 / 重画，旧任务不会给新卡恢复文本；
     · 成功重画时把原来的导入文本框和 file input 真实节点搬回去，不赋 files；
     · 失败只局部更新提示条；finally 无条件释放 busy。 */
  function 执行普通库任务(动作, 根) {
    if (界面.普通忙) return Promise.resolve({ ok: false, busy: true });
    var 任务根 = 根 || null;
    var 查任务 = function (选择器) {
      if (任务根) return 模板根查(任务根, 选择器);
      try { return document.querySelector(选择器) } catch (e) { return null }
    };
    var ci = CARDINFO读();
    var 有库 = (typeof STORE !== 'undefined' && STORE);
    var project = 有库 ? STORE.project : undefined;
    var vault = 有库 ? STORE.vault : undefined;
    function 仍当前() {
      try {
        return CARDINFO读() === ci && !!有库 &&
          typeof STORE !== 'undefined' && STORE === 有库 &&
          STORE.project === project && STORE.vault === vault &&
          !!普通功能可用().ok;
      } catch (e) { return false }
    }
    var 旧导入 = null, 旧文件 = null;
    var 能查DOM = !!任务根 || (typeof document !== 'undefined' && document && document.querySelector);
    try {
      if (能查DOM) {
        旧导入 = 查任务('[data-tplmake="importtext"][data-id="normal-say"]');
        旧文件 = 查任务('[data-tplmake="file"][data-id="normal-say"]');
      }
    } catch (e) { 能查DOM = false }
    普通记话('', false);
    普通置忙(true, 任务根);
    更新普通提示DOM(任务根);
    return Promise.resolve().then(function () {
      if (!仍当前()) return { ok: false, moved: true };
      return (typeof 动作 === 'function') ? 动作(仍当前) : { ok: false, 话: '没有可执行的模板库动作' };
    }).then(function (果) {
      if (仍当前()) {
        var 好 = !!(果 && 果.ok === true && !果.local);
        普通记话((果 && (果.话 || 果.错)) || (好 ? '操作完成' : '操作失败'), !好);
        if (好) {
          /* 成功：重画模板库，再把原来的导入控件节点搬回去（不碰 files，节点本身还在）。 */
          模板重画(任务根);
          try {
            var 新导入 = 能查DOM ? 查任务('[data-tplmake="importtext"][data-id="normal-say"]') : null;
            var 新文件 = 能查DOM ? 查任务('[data-tplmake="file"][data-id="normal-say"]') : null;
            if (旧导入 && !旧导入.isConnected && 新导入 && 新导入.parentNode) 新导入.parentNode.replaceChild(旧导入, 新导入);
            if (旧文件 && !旧文件.isConnected && 新文件 && 新文件.parentNode) 新文件.parentNode.replaceChild(旧文件, 新文件);
          } catch (e) {}
        } else {
          /* 失败只局部提示，不重画整页，旧任务不给新卡恢复文本。 */
          更新普通提示DOM(任务根);
        }
      }
      return 果;
    }, function (e) {
      if (!仍当前()) return { ok: false, moved: true };
      var 话 = '操作出错：' + ((e && e.message) || e);
      普通记话(话, true);
      更新普通提示DOM(任务根);
      return { ok: false, 话: 话 };
    }).finally(function () {
      /* busy 必须可靠释放（哪怕已经换卡）；提示只留给原上下文。 */
      普通置忙(false, 任务根);
      if (仍当前()) 更新普通提示DOM(任务根);
    });
  }
  function 画普通字段(f, 值) {
    var 键 = 逃(f.键), 标 = 逃(f.标签 || f.键);
    var 头 = '<span class="mk3-fl">' + 标 + '</span>' + 问号(f.说明 || '', 'field-' + 键);
    var 类 = String(f.类型 || '');
    if (类 === '开关') {
      var 开 = (值 === undefined || 值 === null) ? !!f.默认 : !!值;
      return '<label class="mk3-fld">' + 头 + '<select class="apf-in" data-tplmake="普通参" data-k="' + 键 + '" data-类型="开关"' + (界面.普通忙 ? ' disabled' : '') + '>' +
        '<option value="true"' + (开 ? ' selected' : '') + '>开启</option>' +
        '<option value="false"' + (!开 ? ' selected' : '') + '>关闭</option></select></label>';
    }
    if (类 === '选') {
      var 选值 = (值 === undefined || 值 === null) ? f.默认 : 值;
      return '<label class="mk3-fld">' + 头 + '<select class="apf-in" data-tplmake="普通参" data-k="' + 键 + '" data-类型="选"' + (界面.普通忙 ? ' disabled' : '') + '>' +
        数组(f.选项).map(function (o) {
          return '<option value="' + 逃(o) + '"' + (String(o) === String(选值) ? ' selected' : '') + '>' + 逃(o) + '</option>';
        }).join('') + '</select></label>';
    }
    if (类 === '多选') {
      var 有 = 数组((值 === undefined || 值 === null) ? f.默认 : 值).map(function (x) { return String(x) });
      var 多选项 = 数组(f.选项), 空提示 = '';
      if (f.键 === '公开变量') {
        /* 作者变量是动态来源；保留当前已选值，避免旧模板重画后静默丢项。 */
        var 见过 = Object.create(null);
        多选项 = [];
        (整档卡变量名们() || []).concat(有).forEach(function (x) {
          if (typeof x !== 'string') return;
          var 名 = x.trim(), 标识 = '$' + 名;
          if (!名 || 名 === '__proto__' || 名 === 'prototype' || 名 === 'constructor' || 见过[标识]) return;
          见过[标识] = true;
          多选项.push(名);
        });
        if (!多选项.length) 空提示 = '<span class="tpl-note">还没有可选变量，请先从「剧情与开场 → 变量」建立变量。</span>';
      }
      return '<div class="mk3-fld mk3-ms"><span class="mk3-mshead">' + 头 + '</span><span class="mk3-msopts">' +
        多选项.map(function (o) {
          var 值2 = String((o && typeof o === 'object') ? o.值 : o);
          var 标2 = String((o && typeof o === 'object') ? (o.标签 || o.值) : o);
          return '<label class="mk3-ms1" title="' + 逃((o && o.说明) || '') + '">' +
            '<input type="checkbox" data-tplmake="普通多选" data-k="' + 键 + '" data-值="' + 逃(值2) + '"' + (有.indexOf(值2) >= 0 ? ' checked' : '') + (界面.普通忙 ? ' disabled' : '') + '>' +
            逃(标2) + '</label>';
        }).join('') + 空提示 + '</span></div>';
    }
    var 数v = (值 === undefined || 值 === null) ? f.默认 : 值;
    return '<label class="mk3-fld">' + 头 + '<input class="apf-in" type="number" data-tplmake="普通参" data-k="' + 键 + '" data-类型="数" value="' + 逃(数v) + '"' +
      (f.最小 != null ? ' min="' + 逃(f.最小) + '"' : '') + (f.最大 != null ? ' max="' + 逃(f.最大) + '"' : '') + (界面.普通忙 ? ' disabled' : '') + '></label>';
  }
  function 普通预览HTML(参) {
    var 开 = 参 || {};
    var 名 = '角色甲';
    try {
      var 区 = 制作区模块();
      var 人 = (区 && typeof 区.预览角色们 === 'function') ? 区.预览角色们(typeof 区.清单 === 'function' ? 区.清单() : null) : [];
      if (人 && 人.length) 名 = String(人[0]);
    } catch (e) {}
    var 显栏 = 开.状态栏 !== false;
    var 显头 = 开.状态栏头像 !== false;
    var 显背景 = 开.背景 !== false;
    var 显声 = 开.音频 !== false;
    var 样式 = String(开.名字样式 || '徽章');
    var 名Style = 样式 === '下划线' ? 'border-bottom:2px solid #b7793f;padding:1px 2px;font-weight:700;color:#6b3f1d'
      : (样式 === '纯文字' ? 'font-weight:700;color:#6b3f1d'
        : 'display:inline-block;padding:2px 10px;border-radius:999px;background:#f3d7b5;color:#6b3f1d;font-weight:700');
    var 头像 = 显头 ? '<span data-norm-avatar="1" title="当前说话人头像" style="display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:#e8c9a8;color:#6b3f1d;font-weight:700;flex:0 0 auto">' + 逃(名.slice(0, 1)) + '</span>' : '';
    var 状态 = 显栏 ? '<div data-norm-status="1" style="display:flex;align-items:center;gap:8px;margin-top:8px;padding-top:6px;border-top:1px dashed #e2cbb5">' +
      头像 + '<span data-norm-name="1" data-norm-name-style="' + 逃(样式) + '" style="' + 名Style + '">' + 逃(名) + '</span>' +
      '<span style="font-size:12px;color:#8a6a50">体力 12 · 好感 3</span>' +
      (显声 ? '<span data-norm-audio="1" title="音频开关：开" style="margin-left:auto;color:#b7793f">♪ 音频</span>' : '') +
      '</div>' : '';
    var 壳 = 显背景
      ? 'background:linear-gradient(135deg,#fff8ee,#f9e5ce);border:1px solid #e7c9a8'
      : 'background:#fff;border:1px solid #e5e5e5';
    function 消息(文) {
      return '<div data-norm-msg="1" style="padding:10px 12px;margin:8px 0;border-radius:10px;background:rgba(255,255,255,.62)">' +
        '<div data-norm-body="1" style="line-height:1.7;color:#3f332b;white-space:pre-wrap">' + 文 + '</div>' + 状态 + '</div>';
    }
    return '<div data-tpl-norm-pv="1" data-norm-bg="' + (显背景 ? 1 : 0) + '" data-norm-audio="' + (显声 ? 1 : 0) + '" style="' + 壳 + ';padding:10px;border-radius:12px">' +
      '<div style="font-size:12px;color:#8a6a50;margin:0 0 4px">正文与状态栏</div>' +
      消息('……雨下大了，她把手里的伞往你这边偏了偏。') +
      消息('“走吧。”她把伞柄塞进你手里，自己退后半步。') + '</div>';
  }
  /* 模板库：只存参数快照，不复制 CARDINFO.制作区 这份作品真源。
     制作区没就绪时也要给出入口（导入 / 导出仍可用），避免整块看起来是空白。 */
  function 画普通库区() {
    var h = '<div class="tpl-lab" style="margin-top:10px">📚 普通卡模板库（作者级 · 跨工程）</div>';
    var 快照 = 普通整档列();
    if (快照.length) {
      h += '<div class="tpl-note" data-tpl-norm-snap="1">当前玩法卡内快照：共 ' + 快照.length + ' 条 · ' +
        快照.slice(0, 3).map(function (x) { return 逃(x.名 || x.id); }).join('、') +
        (快照.length > 3 ? ' …' : '') + '</div>';
    } else {
      h += '<div class="tpl-note" data-tpl-norm-snap="1">当前玩法还没有正文与状态栏的卡内快照。</div>';
    }
    h += '<div class="tpl-note" data-tpl-norm-lib="1">作者模板库：' + 作者库列表().length + ' 条' +
      (作者库就绪 ? '' : '（读取中…）') + ' · 只存「正文与状态栏」参数。</div>';
    h += '<div class="tpl-acts">' +
      '<input class="tpl-in" style="flex:1 1 12em" data-tplmake="普通名" value="' + 逃(普通默认模板名()) + '" placeholder="模板名称（更新已选条目；重名需改名或选中它确认）"' + (界面.普通忙 ? ' disabled' : '') + '>' +
      '<button class="rbtn tiny" data-tplmake="普通保存" title="只写作者模板库（跨工程可见）；当前卡不变。更新下拉里选中的那一条；改名不会动别的同名模板，重名会被拦下。点「应用到当前卡」才写卡"' +
        (界面.普通忙 ? ' disabled aria-busy="true"' : '') + '>' + (界面.普通忙 ? '保存中…' : '💾 存入模板库') + '</button>' +
      '<button class="rbtn tiny ghost" data-tplmake="普通导出" title="把当前选中 / 卡内快照 / 当前参数导出为 JSON 文件"' +
        (界面.普通忙 ? ' disabled' : '') + '>⤓ 导出模板</button></div>';
    h += '<div class="tpl-acts">' +
      '<input type="file" accept="application/json,.json" data-tplmake="file" data-id="normal-say"' + (界面.普通忙 ? ' disabled' : '') + '>' +
      '<input class="tpl-in" style="flex:1 1 14em" data-tplmake="importtext" data-id="normal-say" placeholder="或者把普通卡模板 JSON 粘在这里"' + (界面.普通忙 ? ' disabled' : '') + '>' +
      '<button class="rbtn tiny ghost" data-tplmake="导入" data-id="normal-say"' + (界面.普通忙 ? ' disabled' : '') + '>导入到模板库</button></div>';
    h += '<div class="tpl-note">' + 问号('【用途】把当前普通卡参数存入作者模板库（跨工程可见），或从 JSON 导入模板；这两个动作都不改当前卡。' +
      '【玩家看到什么】没有直接变化；只有点「应用到当前卡」写卡后，玩家才会看到新参数。' +
      '【填写方式与依赖】模板名自由填写；「存入」只更新你操作开始时选中的那一条，不按名字猜或改指别的模板；同名会提示改名或先选中确认，别的窗口先改过会提示刷新重选。导入会先整份校验格式 / 版本 / 模板种类 / 参数类型·范围·枚举，有一项不合格就整份拒绝；宝可梦卡保持独立前端，不能套用普通卡模板。', 'normal-lib') + '</div>';
    return h;
  }
  function 画普通卡区() {
    var 区 = 制作区模块();
    var 头 = '<div class="tpl-head"><h2>🧩 模板制作</h2><span class="tpl-note">普通卡 · 正文与状态栏</span>' +
      问号('【用途】编辑普通卡「正文＋状态栏」这一套模板参数；真源是当前作品的「制作区」参数，和「界面与素材」里的制作区同一份。' +
        '【玩家看到什么】玩家打开卡时看到的正文框、头像、名字样式、背景 / CG、状态栏和音频，按这里保存的参数显示。' +
        '【填写方式与依赖】开关和固定项用下拉；颜色、字号、间距、文字可自由填写。素材 / 背景 / 音频依赖「界面与素材 → 素材库」里已绑定的代号；需要复用这套参数时用下方「存入模板库」（只写作者库），只有「应用到当前卡」才写卡并重算素材计划、留下随卡快照。', 'normal-head') + '</div>';
    if (!区) {
      return 头 + '<div class="tpl-card" data-tpl-normal="1">' +
        '<div class="tpl-h"><b>🖼 正文与状态栏</b><span class="mk3-state warn">制作区未就绪</span></div>' +
        '<div class="tpl-sub">「制作区」模块没加载，状态栏字段暂时改不了。</div>' +
        '<div class="tpl-note">模板库仍可使用；要编辑状态栏字段，先回到「界面与素材」。</div>' +
        画普通库区() + '</div>';
    }
    var 字段们 = 状态栏字段们(区);
    var t = 普通模板();
    var s = null;
    try { s = 区.状态() } catch (e) {}
    s = s || { 模板: '', 参数: {}, 确定: false, 提示: [] };
    var 用当前 = !!(t && s.模板 === t.id);
    var 参 = {};
    if (用当前) {
      参 = (s.参数 && typeof s.参数 === 'object') ? s.参数 : {};
    } else {
      try { 参 = (typeof 区.默认参数 === 'function') ? (区.默认参数('normal-say') || {}) : {} } catch (e0) { 参 = {} }
    }
    var 已确定 = !!(用当前 && s.确定);
    var 状态标 = 已确定 ? '已应用到当前卡' : (用当前 ? '已选普通卡模板 · 未应用' : '未选普通卡模板（点应用时自动选用）');
    var h = 头 + '<div class="tpl-card" data-tpl-normal="1">';
    h += '<div class="tpl-h"><b>🖼 正文与状态栏</b><span class="mk3-state ' + (已确定 ? 'ok' : 'warn') + '" data-tpl-norm-state="1">' + 逃(状态标) + '</span></div>';
    h += '<div class="tpl-sub">正文＋状态栏：开关、头像、名字样式、背景 / CG、音频。' +
      问号('【用途】这块只改普通卡的正文与状态栏外观；普通卡不做这五块面板（Galgame 的设置菜单 / CG 图鉴库 / 状态栏 / 选项块 / 场景切换）。' +
        '【玩家看到什么】玩家看到的正文框、头像、名字样式、背景 / CG 与状态栏。' +
        '【填写方式与依赖】开关和固定项用下拉；颜色、字号、间距、文字可自由填写；状态栏参数写进当前作品的「制作区」，和「美化 → 制作区」同一份，由普通卡前端读取。', 'normal-card') + '</div>';
    h += '<div class="tpl-note">模板：<b>正文与状态栏</b>' +
      (t ? '' : '（应用时自动选用）') + '</div>';
    if (!字段们.length) {
      h += '<div class="tpl-note">「制作区」没有状态栏字段，暂时改不了；模板库仍可使用。</div>';
    } else {
      h += '<div class="mk3-params" data-tpl-norm-params="1">' + 字段们.map(function (f) { return 画普通字段(f, 参[f.键]) }).join('') + '</div>';
    }
    if (用当前 && 是数组(s.提示) && s.提示.length) {
      h += '<div class="mk3-issues" data-tpl-norm-warn="1">' + s.提示.map(function (x) {
        return '<div class="mk3-issue warn">! ' + 逃(x) + '</div>';
      }).join('') + '</div>';
    }
    var 能预览 = typeof 普通预览HTML === 'function';
    h += '<div class="mk3-acts"><button class="run-btn" data-tplmake="普通应用" title="把当前状态栏参数应用到当前卡、重算素材计划并写入随卡快照（和「界面与素材」里的制作区同一动作）"' + (界面.普通忙 || !字段们.length ? ' disabled' : '') + '>✓ 应用到当前卡（当前参数）</button>' +
      (能预览 && 字段们.length ? '<button class="rbtn tiny ghost" data-tplmake="普通预览" title="按当前状态栏参数预览正文、头像、名字样式和状态栏；改参数会立刻重画">' +
        (界面.普通预览 ? '▲ 收起正文与状态栏预览' : '▶ 预览正文与状态栏') + '</button>' : '') +
      '</div>';
    if (能预览 && 界面.普通预览 && 字段们.length) {
      try {
        h += '<div data-tpl-norm-pv-wrap="1">' + 普通预览HTML(参) + '</div>';
      } catch (ePv) {
        h += '<div class="tpl-note">正文与状态栏预览没画出来：' + 逃((ePv && ePv.message) || ePv) + '</div>';
      }
    }
    h += '<div class="mk3-issues" data-tpl-norm-say="1"' + (界面.普通提示 ? '' : ' hidden') + '>' +
      (界面.普通提示
        ? ('<div class="mk3-issue ' + (界面.普通错 ? 'bad' : 'ok') + '">' + (界面.普通错 ? '✗ ' : '✓ ') + 逃(界面.普通提示) + '</div>')
        : '') + '</div>';
    h += 画普通整套区();
    h += 画普通库区();
    h += '</div>';
    return h;
  }
  function 画宝可梦区() {
    var 玩法 = 战斗玩法() || '宝可梦';
    var 头 = '<div class="tpl-head"><h2>🧩 模板制作</h2><span class="tpl-note">宝可梦 · 独立模式</span>' +
      问号('【用途】说明宝可梦卡为什么不能在本页编辑。' +
        '【玩家看到什么】玩家仍看到「模板库」里的「宝可梦·旅途与对战」独立前端，不受本页影响。' +
        '【填写方式与依赖】模板由战斗模组 / 宝可梦前端维护，本页只读显示当前模式；普通卡（非宝可梦）进入本页才有状态栏编辑、模板库与「应用到当前卡」。', 'pokemon-head') + '</div>';
    return 头 + '<div class="tpl-card" data-tpl-pokemon="1">' +
      '<div class="tpl-h"><b>宝可梦卡使用独立前端</b><span class="tpl-badge">' + 逃(玩法) + '</span></div>' +
      '<div class="tpl-note">本页不改这张卡的战斗、队伍或状态栏，也不能套用普通卡模板。' +
      问号('这张卡启用了宝可梦战斗模组（CARDINFO.战斗模组.模式 = ' + 玩法 + '）。它的战斗、队伍和前端由战斗模组 / 宝可梦前端维护；本页不改动这些数据，也不会把普通卡的状态栏参数写进它。', 'pokemon-body') + '</div>' +
      '</div>';
  }

  /* 纯函数：整页 HTML（测试直接比字符串，不碰 DOM） */
  function 画页面HTML内容() {
    if (!是g卡()) {
      if (是宝可梦模式()) return 画宝可梦区();
      return 画普通卡区();
    }
    var 头 = '<div class="tpl-head"><h2>🧩 模板制作</h2>' +
      '<span class="tpl-note">五块面板 · 参数只存模板，装载后写进卡</span>' +
      问号('【用途】编辑 Galgame 五块面板模板：设置菜单 / CG 图鉴库 / 状态栏 / 选项块 / 场景切换；参数只存模板，装载后才写进卡。' +
        '【玩家看到什么】玩家在 Galgame 主界面看到的面板外观、层级与遮罩，按装载后的模板显示。' +
        '【填写方式与依赖】固定项用下拉；字号 / 位置 / 层级 / 遮罩 / 配色可自由填写；素材、BGM / 音效和变量 / 正则依赖素材库与变量页已有项，缺项在装载时补齐或按提示去建。整套前端页和五块面板不是同一层。', 'gal-head') + '</div>';
    var 序们 = 顺序();
    var h = 头 + 画gal整套区();
    h += '<div class="tpl-note">上方是「整套前端页」；下面五块面板模板只改单块面板，两者分开维护，互不覆盖。' +
      问号('【用途】选择整套前端页并应用到当前卡；整套前端页来自「美化 → 前端 → 套装预览」的现有模板库，保存 / 导入也在那里。' +
        '【玩家看到什么】应用后玩家看到整套页面；五块面板模板只改单块外观，不会覆盖整套页面。' +
        '【填写方式与依赖】整套模板从固定下拉选，不自由填写；应用前会核对本卡格式、页面契约、变量 / 正则 / 设定库依赖，缺项会列出并阻止应用。', 'gal-whole') + '</div>';
    h += 画层级表();
    h += '<div class="tpl-grid2">' + 序们.map(function (id, i) { return 画卡片(id, i) }).join('') + '</div>';
    h += 画AI区();
    h += '<div class="tpl-note">拖动排序；「装载」写进卡，「卸载」只撤卡里的那份。' +
      问号('【用途】调整五块面板卡片的顺序、装载或卸载单块模板。' +
        '【玩家看到什么】顺序影响「美化 → 套装预览」的排列；「装载」后玩家在主界面看到这块面板，「卸载」后不再显示。' +
        '【填写方式与依赖】顺序可拖动，不自由填写；「装载」会写进卡（应用页 + 格式词条 + 缺的变量 / 正则），「卸载」只从卡里撤掉，模板参数仍保留。', 'gal-order') + '</div>';
    return h;
  }
  /* 抽屉里再包一层操作根，模块事件只在这层里查控件 / 重画。 */
  function 画页面HTML(选项) {
    var h = 画页面HTML内容();
    if (选项 && 选项.抽屉) return '<div class="tpl-drawer-scope" data-tpl-drawer="1">' + h + '</div>';
    return h;
  }
  function renderTplMake() {
    var 盒 = null;
    try { 盒 = document.getElementById('tplmake') } catch (e) {}
    if (!盒) return;
    盒.innerHTML = 画页面HTML();
    /* 作者级库异步读盘：先画内置 + 卡内快照，读完再补上跨工程那部分。 */
    if (!作者库就绪 && !作者库加载中) {
      载作者库().then(function () {
        try { if (!是g卡() && !是宝可梦模式()) renderTplMake() } catch (e) {}
      });
    }
  }

  /* ---------------- 事件 ---------------- */
  function 改参(id, 路径, 值, 根) {
    var t = 读模板(id), 参 = 深(t.参数);
    var 段 = String(路径 || '').split('.');
    var 指 = 参;
    for (var i = 0; i < 段.length - 1; i++) {
      if (!指[段[i]] || typeof 指[段[i]] !== 'object') 指[段[i]] = {};
      指 = 指[段[i]];
    }
    指[段[段.length - 1]] = 值;
    写模板(id, 参);
    模板重画(根);
  }
  /* 「插入素材」那块的开合状态（2026-10-25）：
     它是个 <details>，重画后 default 是关着的 → 作者每次点里面的按钮都会「折叠一下」。
     这里记住状态，重画时按它恢复。 */
  var 插素开 = false;

  function 读值(el) {
    if (!el) return '';
    if (el.type === 'checkbox') return !!el.checked;
    var v = String(el.value == null ? '' : el.value);
    if (el.type === 'number' || el.type === 'range') { var n = Number(v); return isFinite(n) ? n : v }
    return v;
  }
  /* 记住开合（toggle 事件不冒泡，只能用捕获阶段） */
  try {
    document.addEventListener('toggle', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute || !t.getAttribute('data-tpl-ins')) return;
      插素开 = !!t.open;
    }, true);
  } catch (e) {}

  try {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var 整套钮 = t.closest('[data-tpl-whole-apply],[data-tpl-whole-save],[data-tpl-whole-import]');
      if (整套钮) {
        var 套盒 = 整套钮.closest('[data-tpl-whole]');
        var 套根 = 模板操作根(整套钮);
        var 类盒 = 整套钮.closest('[data-tpl-whole-kind]');
        var kind = 类盒 ? String(类盒.getAttribute('data-tpl-whole-kind') || '') : (是g卡() ? 'gal' : 'normal');
        if (整套钮.hasAttribute('data-tpl-whole-apply')) {
          if (kind === 'gal') {
            var g列 = gal整档列(), g选 = gal整档选中 || gal整档当前ID();
            var g项 = gal整档找(g列, g选);
            if (!g项) { 说('请选择整套前端页'); return }
            Promise.resolve(gal整套应用(g项)).then(function (gr) {
              说((gr && gr.话) || (gr && gr.ok ? '已应用' : '应用失败'));
              模板重画(套根);
            }, function (e) {
              说('应用失败：' + ((e && e.message) || e));
              模板重画(套根);
            });
            return;
          }
          var n列 = 普通整档可选(), n选 = 普通整档选中 || 普通整档当前ID(n列);
          var n项 = 普通整档找(n列, n选);
          if (!n项) { 说('请选择整套前端模板'); return }
          执行普通库任务(function () { return 普通整档应用(n项) }, 套根).then(function (r) {
            说((r && (r.话 || r.错)) || (r && r.ok ? '已应用整套模板' : '应用失败'));
          }, function (e) { 说('应用失败：' + ((e && e.message) || e)) });
          return;
        }
        if (整套钮.hasAttribute('data-tpl-whole-save')) {
          var 名框 = 套盒 ? 套盒.querySelector('[data-tpl-whole-name]') : null;
          var 名 = 名框 ? String(名框.value || '') : '';
          执行普通库任务(function () { return 普通整档保存(名) }, 套根).then(function (r) {
            说((r && (r.话 || r.错)) || (r && r.ok ? '已保存整套模板' : '保存失败'));
          }, function (e) { 说('保存失败：' + ((e && e.message) || e)) });
          return;
        }
        if (整套钮.hasAttribute('data-tpl-whole-import')) {
          var 文框 = 套盒 ? 套盒.querySelector('[data-tpl-whole-text]') : null;
          var 文 = 文框 ? String(文框.value || '') : '';
          if (!文.trim()) { 说('先选文件，或把整套模板 JSON 粘进输入框'); return }
          var o = null;
          try { o = JSON.parse(文) } catch (e1) { 说('不是合法 JSON：' + ((e1 && e1.message) || e1)); return }
          执行普通库任务(function () { return 普通整档导入数据(o) }, 套根).then(function (r) {
            说((r && (r.话 || r.错)) || (r && r.ok ? '已导入整套模板' : '导入失败'));
          }, function (e) { 说('导入失败：' + ((e && e.message) || e)) });
          return;
        }
        return;
      }
      var 钮 = t.closest('[data-tplmake]');
      if (!钮) return;
      var 操作根 = 模板操作根(钮);
      var 动 = String(钮.getAttribute('data-tplmake') || '');
      var id = String(钮.getAttribute('data-id') || '');
      if (动 === 'fold') {
        var 块 = String(钮.getAttribute('data-块') || '');
        界面.展开[id + '|' + 块] = !界面.展开[id + '|' + 块];
        模板重画(操作根);
        return;
      }
      if (动 === '装载') { 装载(id, 操作根); return }
      if (动 === '卸载') { 卸载(id, 操作根); return }
      if (动 === '导出') { 导出模板(id); return }
      if (动 === '刷新') { 模板重画(操作根); return }
      /* 五块模板「接口声明」里的按钮写的是 data-tplmake="import"，
         普通卡模板按钮写的是 data-tplmake="导入" —— 两个都要走同一条导入。
         只认中文会让「导入这段 JSON」看得见、点不动（2026-11-20 定点复验）。 */
      if (动 === '导入' || 动 === 'import') {
        var 框 = 模板根查(操作根, '[data-tplmake="importtext"][data-id="' + id + '"]');
        var 文 = 框 ? String(框.value || '') : '';
        if (!文.trim()) {
          var 空话 = '先选文件，或把模板 JSON 粘进输入框';
          if (id === 'normal-say') { 普通记话(空话, true); 更新普通提示DOM(操作根); }
          说(空话);
          return;
        }
        if (id === 'normal-say') {
          执行普通库任务(function () {
            var o = null;
            try { o = JSON.parse(文) }
            catch (e1) { return { ok: false, 错: '不是合法 JSON：' + ((e1 && e1.message) || e1) } }
            return 导入普通数据(o);
          }, 操作根);
          return;
        }
        var 导结果;
        try { 导结果 = 导入数据(文, id) }
        catch (e1) { 导结果 = Promise.resolve({ ok: false, 错: (e1 && e1.message) || e1 }) }
        Promise.resolve(导结果).then(function (果) {
          var 导话 = (果 && 果.ok) ? (果.话 || '导入成功') : ('导入失败：' + ((果 && (果.错 || 果.话)) || '未知原因'));
          说(导话);
          模板重画(操作根);
        }, function (e) {
          var 话 = '导入失败：' + ((e && e.message) || e);
          说(话);
          模板重画(操作根);
        });
        return;
      }
      if (动 === '补接口') { 补接口(id, 操作根); return }
      if (动 === 'cg导入') { CG导入(id, 操作根); return }
      if (动 === 'cg跳') { CG跳节点(钮.getAttribute('data-节点')); return }
      if (动 === 'cg变量') { CG建解锁变量(钮.getAttribute('data-名')); return }
      if (动 === 'cg改名') {
        var 旧 = '', 新 = '';
        try {
          旧 = String((模板根查(操作根, '[data-tplmake="cg改名旧"]') || {}).value || '');
          新 = String((模板根查(操作根, '[data-tplmake="cg改名新"]') || {}).value || '');
        } catch (e) {}
        var r = CG改名(旧, 新, 操作根);
        说(r.ok ? ('改名同步完成（导图 ' + r.改节点 + ' 个节点）') : ('改名失败：' + r.错));
        return;
      }
      if (动 === 'library-slot') {
        开模板内置素材选择器(id, String(钮.getAttribute('data-用途') || ''), 操作根);
        return;
      }
      if (动 === '试听') { 试听(String(钮.getAttribute('data-文件') || '')); return }
      if (动 === '普通预览') {
        界面.普通预览 = !界面.普通预览;
        模板重画(操作根);
        return;
      }
      if (动 === '普通应用') { 执行普通应用任务(false, undefined, 操作根); return }
      if (动 === '普通保存') {
        var 普名框 = 模板根查(操作根, '[data-tplmake="普通名"]');
        var 普名 = 普名框 ? String(普名框.value || '') : '';
        界面.普通模板名 = 普名;
        执行普通库任务(function () { return 保存普通模板(普名); }, 操作根);
        return;
      }
      if (动 === '普通导出') {
        if (界面.普通忙) return;
        导出普通模板();
        模板重画(操作根);
        return;
      }
      if (动 === '普通使用') { 执行普通应用任务(true, undefined, 操作根); return }
    });
    document.addEventListener('input', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-tplmake') === '普通名') 界面.普通模板名 = String(t.value || '');
    });
    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var 操作根 = 模板操作根(t);
      if (t.hasAttribute && t.hasAttribute('data-tpl-whole-choice')) {
        var 类盒 = t.closest ? t.closest('[data-tpl-whole-kind]') : null;
        var kind = 类盒 ? String(类盒.getAttribute('data-tpl-whole-kind') || '') : (是g卡() ? 'gal' : 'normal');
        if (kind === 'gal') gal整档选中 = String(t.value || '');
        else { 普通整档选中 = String(t.value || ''); 普通选择明确 = !!普通整档选中; 界面.普通模板名 = ''; }
        模板重画(操作根);
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-tpl-whole-file')) {
        var f = t.files && t.files[0];
        if (!f) return;
        var 类盒2 = t.closest ? t.closest('[data-tpl-whole-kind]') : null;
        var kind2 = 类盒2 ? String(类盒2.getAttribute('data-tpl-whole-kind') || '') : (是g卡() ? 'gal' : 'normal');
        if (kind2 !== 'normal') { 说('整套前端页的导入请到「美化 → 前端」'); return }
        var 读器 = new FileReader();
        读器.onload = function () {
          var o = null;
          try { o = JSON.parse(String(读器.result || '')) }
          catch (e1) { 说('不是合法 JSON：' + ((e1 && e1.message) || e1)); return }
          执行普通库任务(function () { return 普通整档导入数据(o) }, 操作根).then(function (r) {
            说((r && (r.话 || r.错)) || (r && r.ok ? '已导入整套模板' : '导入失败'));
          }, function (e) { 说('导入失败：' + ((e && e.message) || e)) });
        };
        读器.onerror = function () { 说('读不了这个文件') };
        try { 读器.readAsText(f) } catch (e) { 说('读不了这个文件：' + ((e && e.message) || e)) }
        return;
      }
      var 动 = String(t.getAttribute('data-tplmake') || '');
      if (动 === '普通参') {
        var 普键 = String(t.getAttribute('data-k') || '');
        var 普类 = String(t.getAttribute('data-类型') || '');
        var 普值 = (普类 === '开关') ? (String(t.value) === 'true') : 读值(t);
        执行普通应用任务(false, function () { return 普通改参(普键, 普值); }, 操作根);
        return;
      }
      if (动 === '普通多选') {
        var 普区 = 制作区模块();
        if (!普区) {
          普通记话('「制作区」模块没加载，改不了状态栏参数', true);
          说(界面.普通提示);
          模板重画(操作根);
          return;
        }
        var 普键2 = String(t.getAttribute('data-k') || '');
        var 普项 = String(t.getAttribute('data-值') || '');
        /* 读现有状态的参数（不是 normal-say 就用 normal-say 的默认参数）来算数组；
           不再 确保普通模板 或直接改参数/重画 —— 统一交给共用保存动作。 */
        var 普s = null;
        try { 普s = 普区.状态() } catch (e0) {}
        普s = 普s || { 模板: '', 参数: {} };
        var 普基 = (普s.模板 === 'normal-say' && 普s.参数 && typeof 普s.参数 === 'object')
          ? 普s.参数
          : ((typeof 普区.默认参数 === 'function') ? 普区.默认参数('normal-say') : {});
        var 普列 = 数组(普基 ? 普基[普键2] : null).map(function (x) { return String(x) });
        if (t.checked) { if (普列.indexOf(普项) < 0) 普列.push(普项) }
        else 普列 = 普列.filter(function (x) { return x !== 普项 });
        执行普通应用任务(false, function () { return 普通改参(普键2, 普列); }, 操作根);
        return;
      }
      if (动 === 'file') {
        var id2 = String(t.getAttribute('data-id') || '');
        var f = t.files && t.files[0];
        if (!f) return;
        if (id2 === 'normal-say') {
          执行普通库任务(function (仍当前) {
            return new Promise(function (完成) {
              var 读器 = new FileReader();
              读器.onload = function () {
                /* 读文件是异步的：真正导入前再核对一次，换工程就只返回 moved，不写新卡。 */
                if (!仍当前()) { 完成({ ok: false, moved: true }); return; }
                var o = null;
                try { o = JSON.parse(String(读器.result || '')) }
                catch (e1) { 完成({ ok: false, 错: '不是合法 JSON：' + ((e1 && e1.message) || e1) }); return; }
                var 导文件;
                try { 导文件 = 导入普通数据(o) }
                catch (e2) { 完成({ ok: false, 错: (e2 && e2.message) || e2 }); return; }
                Promise.resolve(导文件).then(完成, function (e3) {
                  完成({ ok: false, 错: (e3 && e3.message) || e3 });
                });
              };
              读器.onerror = function () { 完成({ ok: false, 错: '读不了这个文件' }); };
              读器.onabort = function () { 完成({ ok: false, 错: '读文件被取消' }); };
              try { 读器.readAsText(f) }
              catch (e4) { 完成({ ok: false, 错: '读不了这个文件：' + ((e4 && e4.message) || e4) }); }
            });
          }, 操作根);
          return;
        }
        try {
          var rd = new FileReader();
          rd.onload = function () {
            var 导文件;
            try { 导文件 = 导入数据(String(rd.result || ''), id2) }
            catch (e1) { 导文件 = Promise.resolve({ ok: false, 错: (e1 && e1.message) || e1 }) }
            Promise.resolve(导文件).then(function (果) {
              var 导话2 = (果 && 果.ok) ? (果.话 || '导入成功') : ('导入失败：' + ((果 && (果.错 || 果.话)) || '未知原因'));
              说(导话2);
              模板重画(操作根);
            }, function (e) {
              var 话 = '导入失败：' + ((e && e.message) || e);
              说(话);
              模板重画(操作根);
            });
          };
          rd.onerror = function () {
            说('读不了这个文件');
            模板重画(操作根);
          };
          rd.readAsText(f);
        } catch (e) {
          说('读不了这个文件：' + ((e && e.message) || e));
          模板重画(操作根);
        }
        return;
      }
      if (动 === 'param') { 改参(String(t.getAttribute('data-id') || ''), String(t.getAttribute('data-k') || ''), 读值(t), 操作根); return }
      if (动 === 'mat') {
        var id3 = String(t.getAttribute('data-id') || '');
        var 用途 = String(t.getAttribute('data-用途') || '');
        var 值3 = String(t.value || '');
        模板素材保存(id3, 用途, 值3, 操作根, 值3 ? ('已绑定「' + 用途 + '」素材：' + 值3) : ('已解除「' + 用途 + '」素材绑定'));
        return;
      }
      if (动 === 'bgm') {
        var id4 = String(t.getAttribute('data-id') || '');
        var t4 = 读模板(id4), 参4 = 深(t4.参数);
        参4.BGM = String(t.value || '');
        写模板(id4, 参4);
        模板重画(操作根);
        return;
      }
      if (动 === '层级') { 改参(String(t.getAttribute('data-id') || ''), '层级', 读值(t), 操作根); return }
    });
    /* 拖动排序：卡片拖动 → 存进 模板制作.顺序 + 套装库.顺序 */
    document.addEventListener('dragstart', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-tplmake="dragcard"]') : null;
      if (!t) return;
      界面.拖 = String(t.getAttribute('data-id') || '');
    });
    document.addEventListener('dragover', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-tpl-card]') : null;
      if (!t || !界面.拖) return;
      if (ev.preventDefault) ev.preventDefault();
    });
    document.addEventListener('drop', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-tpl-card]') : null;
      if (!t || !界面.拖) return;
      if (ev.preventDefault) ev.preventDefault();
      var 到 = String(t.getAttribute('data-tpl-card') || '');
      var 起 = 界面.拖; 界面.拖 = '';
      if (!到 || 到 === 起) return;
      var 序们 = 顺序().filter(function (x) { return x !== 起 });
      var at = 序们.indexOf(到);
      序们.splice(at < 0 ? 序们.length : at, 0, 起);
      设顺序(序们);
      说('已调整顺序（套装预览同序）');
      模板重画(模板操作根(t));
    });
  } catch (e) {}

  /* ---------------- 出口 ---------------- */
  var API = {
    数据键: 数据键, 定义们: 定义们, 定义: 定义, 默认参: 默认参,
    读全部: 读全部, 读模板: 读模板, 写模板: 写模板, 写模板持久: 写模板持久, 同步套装库: 同步套装库,
    顺序: 顺序, 设顺序: 设顺序, 层级表: 层级表,
    装载: 装载, 卸载: 卸载,     导出数据: 导出数据, 导入数据: 导入数据, 导出模板: 导出模板,
    替换素材码: 替换素材码, 替换参数素材码: 替换参数素材码, 模板引用码们: 模板引用码们,
    参指纹: 参指纹, 装了吗: 装了吗, 改过没装吗: 改过没装吗, 改过未装的们: 改过未装的们,
    写指纹: 写指纹, 刷新待应用: 刷新待应用,
    已绑定们: 已绑定们, 素材候选: 素材候选, 可选BGM们: 可选BGM们, 试听: 试听,
    接口们: 接口们, 补接口: 补接口,
    导图CG们: 导图CG们, CG导入: CG导入, CG跳节点: CG跳节点, CG改名: CG改名, CG建解锁变量: CG建解锁变量,
    预览页: 预览页, 预览文档: 预览文档, renderTplMake: renderTplMake, 画页面HTML: 画页面HTML,
    普通模板: 普通模板, 画普通卡区: 画普通卡区, 画宝可梦区: 画宝可梦区, 普通应用: 普通应用,
    普通改参: 普通改参, 普通参数校验: 普通参数校验, 读普通快照: 读普通快照,
    普通整档列: 普通整档列, 普通整档可选: 普通整档可选, 普通整档适配: 普通整档适配,
     普通整档保存: 普通整档保存, 普通整档导入数据: 普通整档导入数据, 普通整档应用: 普通整档应用,
     作者库列: 作者库列, 载作者库: 载作者库, 作者库写入: 作者库写入,
     作者库原始项: 作者库原始项,
     作者库项版本: function (id) { var x = 作者库原始项(id); return x ? 库项版本(x) : ''; },
     作者库就绪: function () { return 作者库就绪; },
    导出生成静态名们: 导出生成静态名们, 导出生成变量名们: 导出生成变量名们, 导出生成条目名们: 导出生成条目名们,
    确认覆盖固定模板: 确认覆盖固定模板,
    画普通整套区: 画普通整套区,
    gal整档列: gal整档列, gal整档适配: gal整档适配, gal整套应用: gal整套应用, 画gal整套区: 画gal整套区,
    保存普通模板: 保存普通模板, 导出普通数据: 导出普通数据, 导出普通模板: 导出普通模板,
    交付模板列表: 交付模板列表, 交付模板: 交付模板,
    导入普通数据: 导入普通数据, 使用普通模板: 使用普通模板,
    普通保存中: function () { return 普通持久化中; },
    是GAL卡: 是g卡,
    界面: 界面
  };
  try { if (typeof window !== 'undefined') window.模板制作 = API } catch (e) {}
  try { window.renderTplMake = renderTplMake } catch (e) {}
})();
