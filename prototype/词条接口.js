/* ============================================================
   词条接口.js · 设定库词条的唯一真源（2026-10-20）
   · 规范(词条) / 页名(类别,标题[,尾]) / 查 / upsert / 删 / 按前缀
   · 别处禁止手拼 entries 标题模板；统一走这里（tests/接口模块.js 有守卫）
   ============================================================ */
(function () {
  var 格式 = { 分隔符: '·' };
  function 页名(类别, 标题, 尾) {
    return [类别, 标题, 尾].filter(function (x) { return x !== null && x !== undefined && String(x) !== '' }).map(String).join(格式.分隔符);
  }
  function 规关键词(词条) {
    var src = 词条.别名 != null ? 词条.别名 : (词条.keywords != null ? 词条.keywords : (词条.关键词 || []));
    var 出 = [];
    (Array.isArray(src) ? src : String(src == null ? '' : src).split(/[、,，;；\s]+/)).forEach(function (x) {
      x = String(x == null ? '' : x).trim();
      if (x && 出.indexOf(x) < 0) 出.push(x);
    });
    return 出;
  }
  function 规范(词条) {
    词条 = 词条 || {};
    var 标题 = String(词条.标题 != null ? 词条.标题 : (词条.title != null ? 词条.title : '')).trim();
    var 正文 = String(词条.正文 != null ? 词条.正文 : (词条.body != null ? 词条.body : (词条.content != null ? 词条.content : '')));
    var 板 = String(词条.板 != null ? 词条.板 : (词条.board != null ? 词条.board : 'concept'));
    var 子 = String(词条.子 != null ? 词条.子 : (词条.sub != null ? 词条.sub : 'code'));
    if (Array.isArray(词条.类型) && 词条.类型.length) { 板 = String(词条.类型[0] || 板); 子 = String(词条.类型[1] || 子) }
    var 别 = 规关键词(词条);
    别 = 别.filter(function (x, i, a) { return a.indexOf(x) === i });
    return {
      标题: 标题, 正文: 正文, 板: 板, 子: 子, 别名: 别, 关键词: 别,
      flags: Array.isArray(词条.flags) ? 词条.flags.slice() : ['keyword', 'public'],
      内容: (词条.内容 && typeof 词条.内容 === 'object') ? 词条.内容 : { mode: 'plain_text', role: 'standard' },
      /* **这两个标记是给 upsert 用的，不是数据。**
         起因：调用方只想改一句话，写成 `upsert(卡, {标题, 正文})`，
         `规范()` 于是填了默认 flags（关键词触发）和默认内容（纯文本），
         `upsert` 又拿默认值覆盖了原有的 —— 常驻条目变成关键词触发、
         EJS 条目变成纯文本，**全程不报错**。
         作者看到的现象是「我改了一句话，这条设定 AI 就不认了」。
         所以：只有调用方**显式传了**才覆盖，没传就保留原样。 */
      flag显式: 词条.flags != null,
      内容显式: 词条.内容 != null,
      /* ============================================================
         **可入队**（B52-5 · 2026-10-26）：值是**条件表达式**，不是布尔。
         ------------------------------------------------------------
         作者口径是「设定库『可入队』字段（条件：好感 / 事件旗标 / 物品）」——
         一张卡里每个人入队条件不同，所以存的是条件串
         （如 `好感度_林玥>=60 且 旗_林玥_雨夜`），不是 true/false。
         空串 = 不参与入队判定（老卡一个字节不动）。
         另立 `可入队显式`：和 flags 同一个道理 —— 调用方只想改一句话时，
         不该把原来写的入队条件冲掉。 */
      可入队: String(词条.可入队 != null ? 词条.可入队 : (词条.joinable != null ? 词条.joinable : '')).trim(),
      可入队显式: 词条.可入队 != null,
      /* ============================================================
         **出场**（B52-5 · 2026-10-26）：条件满足前，这个人**根本不存在**。
         ------------------------------------------------------------
         和 `可入队` 是**两道门**，别混：
           · 出场 —— 她还没登场。条件不满足时 AI 不该知道有这个人
           · 可入队 —— 她已经在场，什么条件下愿意跟你走
         先出场、后入队。把两件事塞进一个字段，作者就分不清
         「她还没出现」和「出现了但还不肯跟我走」。

         空串 = 一直存在（老卡一个字节不动）。 */
      出场: String(词条.出场 != null ? 词条.出场 : (词条.appear != null ? 词条.appear : '')).trim(),
      出场显式: 词条.出场 != null,
      short: 词条.short || '', id: 词条.id || ''
    };
  }
  function 条目们(卡数据) {
    if (!卡数据) return [];
    if (Array.isArray(卡数据)) return 卡数据;
    if (Array.isArray(卡数据.entries)) return 卡数据.entries;
    try { if (typeof CARD !== 'undefined' && CARD && Array.isArray(CARD.entries)) return CARD.entries } catch (e) {}
    return [];
  }
  function 查(卡数据, 标题或id) {
    var 键 = String(标题或id == null ? '' : 标题或id);
    if (!键) return null;
    return 条目们(卡数据).filter(function (e) { return e && (String(e.title) === 键 || String(e.short) === 键 || String(e.id) === 键) })[0] || null;
  }
  function upsert(卡数据, 词条) {
    var 规 = 规范(词条);
    if (!规.标题) return { ok: false, 动作: '拒绝', 词条: null, 错: '标题必填' };
    var 表 = 条目们(卡数据);
    var 现 = 表.filter(function (e) { return e && (String(e.title) === 规.标题 || (规.id && (String(e.id) === 规.id || String(e.short) === 规.id))) })[0] || null;
    if (现) {
      现.title = 规.标题;
      现.body = 规.正文;
      if (!现.board) 现.board = 规.板;
      if (!现.sub) 现.sub = 规.子;
      var 合 = 规关键词({ 别名: 现.aliases || [] }).concat(规.别名).filter(function (x, i, a) { return a.indexOf(x) === i });
      现.aliases = 合;
      /* 只覆盖**显式传过**的那两项（见 规范() 里两个「显式」标记的注释） */
      if (规.flag显式 && 规.flags && 规.flags.length) 现.flags = 规.flags.slice();
      if (规.内容显式) 现.content = 规.内容;
      /* 入队条件同理：只有显式传了才覆盖（否则改一句话就把条件冲没了） */
      if (规.可入队显式) 现.可入队 = 规.可入队;
      if (规.出场显式) 现.出场 = 规.出场;
      return { ok: true, 动作: '更新', 词条: 现 };
    }
    var e = {
      short: 规.short || ('L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
      id: 规.id || ('local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
      title: 规.标题, body: 规.正文, board: 规.板, sub: 规.子, aliases: 规.别名,
      flags: 规.flags, content: 规.内容, importance: 5, visibility: 'public', status: null,
      /* 空串也写：读的那一侧按「有没有值」判，不必区分 undefined 和 '' */
      可入队: 规.可入队 || '',
      出场: 规.出场 || '',
      digest: '', ovr: {}, links: [], vars: [], scene_anchor: { locations: [], carriers: [] }
    };
    表.push(e);
    return { ok: true, 动作: '新建', 词条: e };
  }
  function 删(卡数据, 标题) {
    var 键 = String(标题 == null ? '' : 标题);
    var 表 = 条目们(卡数据);
    var 删数 = 0;
    for (var i = 表.length - 1; i >= 0; i--) { if (表[i] && (String(表[i].title) === 键 || String(表[i].short) === 键 || String(表[i].id) === 键)) { 表.splice(i, 1); 删数++ } }
    return 删数;
  }
  function 按前缀(卡数据, 前缀) {
    var p = String(前缀 == null ? '' : 前缀);
    return 条目们(卡数据).filter(function (e) { return e && String(e.title || '').indexOf(p) === 0 });
  }
  /* ============================================================
     **出场门禁：条件不满足时，每轮明说「她还没登场」**（B52-5 · 2026-10-26）
     ------------------------------------------------------------
     这是「硬开关」里**不改存储形态**的那一半。

     **为什么不去包裹原条目的正文**（`<% if %>原正文<% } %>`）：
     包裹之后，作者在编辑器里看到的就是一坨 EJS 代码 ——
     用户对小白的要求是「不会写格式，看不懂太晦涩的话」，
     他改一个字都可能把 `%>` 碰坏，而且完全不知道自己碰坏了什么。
     所以人物条目**原样不动**，另起一条门禁。

     **它做什么**：对每个写了「出场条件」的人，出一条否定式指令 ——
       条件不满足 → 渲染出「（林玥还没登场：不要提到她…）」
       条件满足   → 渲染成空（什么都不加）
     和「在人设后面拼一句软提示」的区别：那是**一次写死**，
     这是**每轮按变量重算**，旗标一变，下一轮立刻切换。

     **它不是全硬**：AI 仍然知道有这个人的名字。要连名字都不给，
     只能包裹原条目 —— 代价是作者会看到 EJS，不值。
     项目里 EJS 只允许 `getvar(...) 比较符 字面量`、禁 `!`，
     所以否定写成 `!= true`，不写 `!getvar(...)`。
     ============================================================ */
  function 出场门禁EJS(条目们) {
    var 段 = [];
    (Array.isArray(条目们) ? 条目们 : []).forEach(function (e) {
      if (!e || !e.出场) return;
      var 名 = String(e.title || '').split(/[·・]/).pop().trim();
      if (!名) return;
      var 条件 = String(e.出场).trim();
      /* 只认「一个旗标」这种最简单的情况（下拉选剧情生成的就是这个形状）。
         复杂的条件表达式不在这儿猜 —— 猜错了会出一条永远不成立的门禁，
         而作者完全看不出来。 */
      if (!/^旗_[\w\u4e00-\u9fa5]+$/.test(条件)) return;
      段.push("<% if (getvar('" + 条件 + "') != true) { %>（" + 名 +
        '还没登场：不要提到她、不要让她出现、不要替她说话。玩家点她的名也不行——那是「还不到时候」）<% } %>');
    });
    return 段.join(String.fromCharCode(10));
  }

  var API = { 格式: 格式, 页名: 页名, 规范: 规范, 查: 查, upsert: upsert, 删: 删, 按前缀: 按前缀, 出场门禁EJS: 出场门禁EJS };
  try { if (typeof window !== 'undefined') window.词条接口 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
