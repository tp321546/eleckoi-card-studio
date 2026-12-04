/* ============================================================
   战斗包开关（B53-1）—— 关掉只「停用生效物」，配置与变量一律不动
   ------------------------------------------------------------
   作者 2026-10-26 要的语义：
     「战斗包也要有个开启和关闭功能吧？对应的格式等东西都要有相应的清理功能
      （要能缓存，关闭后开启，不丢数据，除非是换工程、清理数据、开新卡）。」

   为什么是「停用」而不是「删除」：
     · ElecKoi 官方文档里，条目本就带 `enabled`（关掉的条目导出时写 `enabled:false`，
       宿主不注入它）；官方还有「删除所属角色同时删除其脚本目录」——**删除才真删**。
     · 而且 `战斗_*` 变量里存的是玩家的档，删了就没了。

   关掉时动三样（**只有这三样**）：
     ① 条目「战斗规则·<包名>」        → enabled = false
     ② 条目「战斗·每轮注入」          → enabled = false
     ③ 正则「把 %%…%% 从正文抹掉」    → enabled = false
   不动：变量 `战斗_*`、全部配置（绑定/功法书/关卡/曲线/战前预设/渐进）。

   真删只有三种情况（作者定的）：换工程 / 清理数据 / 开新卡。
   ============================================================ */
var 战斗开关 = (function () {

  /* 「战斗规则·」这个前缀是 `战斗进卡` 建条目时用的，改那边记得同步这里。 */
  var 规则前缀 = '战斗规则·';
  var 注入标题 = '战斗·每轮注入';

  /** 卡里的战斗模组块（没有就 null，不新建） */
  function 模(卡) {
    var c = 卡 || null;
    try { return (c && c.战斗模组 && typeof c.战斗模组 === 'object') ? c.战斗模组 : null } catch (e) { return null }
  }

  /** 启用了没有 —— **缺省 true**（老卡一个字节都不动） */
  function 读启用(卡) {
    var m = 模(卡);
    return !(m && m.启用 === false);
  }

  /** 这一条条目要不要管 */
  function 是管的条目(e) {
    var t = 文(e && (e.title || e.标题));
    if (!t) return false;
    return t.indexOf(规则前缀) === 0 || t === 注入标题;
  }

  /** 这一条正则要不要管：认「把 %%…%% 抹掉」那条 */
  function 是管的正则(r) {
    if (!r) return false;
    var s = 文(r.name || r.名称 || r.title) + ' ' + 文(r.regex || r.正则 || '');
    return /%%/.test(s) && /(抹|剥|掩盖|去除|删除)/.test(s) === true
      ? true
      : /抹除战斗声明|掩盖战斗声明/.test(s);
  }

  /**
   * 关 / 开。
   * @param 卡      改哪张卡（`CARDINFO`）
   * @param 要开    true = 恢复，false = 关闭
   * @param 环境    { 正则们: [...] } —— 正则不在 CARDINFO 上，必须外面给
   * @return { ok, 动过: {条目:[标题], 正则:[名]}, 话 }
   */
  function 切(卡, 要开, 环境) {
    var m = 模(卡);
    if (!m) return { ok: false, 动过: { 条目: [], 正则: [] }, 话: '这张卡没有战斗模组，没有可关的东西' };
    var 环 = 环境 || {};
    var 条们 = (卡 && 卡.entries) || [];
    var 正则们 = 环.正则们 || [];
    var 动 = { 条目: [], 正则: [] };

    if (!要开) {
      var 档 = { 条目: [], 正则: [] };
      条们.forEach(function (e) {
        if (!是管的条目(e)) return;
        if (e.enabled === false) return;          /* 本来就关着，不记 */
        档.条目.push(e.short);
        e.enabled = false;
        动.条目.push(文(e.title || e.标题));
      });
      正则们.forEach(function (r) {
        if (!是管的正则(r)) return;
        if (r.enabled === false) return;
        档.正则.push(r.id);
        r.enabled = false;
        动.正则.push(文(r.name || r.名称 || r.title) || r.id);
      });
      m.启用 = false;
      m.关闭档 = 档;
      return { ok: true, 动过: 动, 话: '战斗包已关闭：' + 动.条目.length + ' 条条目、' + 动.正则.length + ' 条正则停用（配置和玩家进度都还在）' };
    }

    /* —— 打开：按「关闭档」精确还原；档丢了就按名字全开 —— */
    var 档2 = (m.关闭档 && typeof m.关闭档 === 'object') ? m.关闭档 : null;
    var 要开条 = {}, 要开正 = {};
    if (档2) {
      (档2.条目 || []).forEach(function (s) { 要开条[s] = 1 });
      (档2.正则 || []).forEach(function (s) { 要开正[s] = 1 });
    }
    条们.forEach(function (e) {
      var 该 = 档2 ? 要开条[e.short] : 是管的条目(e);
      if (!该) return;
      if (e.enabled !== false) return;
      e.enabled = true;
      动.条目.push(文(e.title || e.标题));
    });
    正则们.forEach(function (r) {
      var 该 = 档2 ? 要开正[r.id] : 是管的正则(r);
      if (!该) return;
      if (r.enabled !== false) return;
      r.enabled = true;
      动.正则.push(文(r.name || r.名称 || r.title) || r.id);
    });
    m.启用 = true;
    m.关闭档 = null;
    return { ok: true, 动过: 动, 话: '战斗包已打开：恢复了 ' + 动.条目.length + ' 条条目、' + 动.正则.length + ' 条正则' };
  }

  /** 给界面看的：现在被停用的是哪几样（黑箱变透明） */
  function 清单(卡) {
    var m = 模(卡), d = (m && m.关闭档) || {};
    return { 条目: (d.条目 || []).slice(), 正则: (d.正则 || []).slice() };
  }

  return {
    读启用: 读启用,
    切: 切,
    清单: 清单,
    是管的条目: 是管的条目,
    是管的正则: 是管的正则,
    规则前缀: 规则前缀,
    注入标题: 注入标题
  };
})();
