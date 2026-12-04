/* ============================================================
   记录.js · 回看记录的自存与导出（纯卡侧，零插件依赖）
   ------------------------------------------------------------
   为什么要有它（技术结论已核实）：
     · 换会话会把前端页销毁重建，且 messages/variables 只认当前会话
       → 新窗口里原生一条旧消息都读不到，所以「开下一个窗口还能看到前面所有记录」
         只能靠页面自己落盘（localStorage）。
     · dsh-app://app 是全应用一个源 → 所有卡共用一块存储，键必须带角色维度，
         否则两张卡的记录会互相覆盖。
     · 配额约 5MB/源且与整个应用共用 → 每条正文要截断，条数要封顶（LRU）。
   存什么、不存什么（刻意的取舍）：
     · 存：回看用的对话正文（体验层，丢了可接受 —— 换设备/清缓存会没）
     · 不存：进度（章节/旗标/好感/心墙）—— 那些一律走 ElecKoi 原生变量，跟着卡走
   用到的接口（只有这些，全在卡侧）：localStorage、api.messages.getPage、
   api.messages.pageOlder；无任何插件接口。
   ============================================================ */
window.记录 = (function () {
  var 版本 = 1;
  var 前缀 = 'gal:';
  var 每条上限 = 4000;   /* 单条正文截断（配额只有 ~5MB，还和整个应用共用） */
  var 保留条数 = 200;    /* 每个会话最多留这么多条（LRU：超了丢最旧） */
  var 探针键 = 前缀 + '探针';

  function 键(角色, 会话) { return 前缀 + String(角色 || '?') + ':' + String(会话 || '当前'); }
  function 索引键(角色) { return 前缀 + String(角色 || '?') + ':索引'; }

  var 可用 = null, 原因 = '';
  function 探针() {
    if (可用 !== null) return 可用;
    try {
      localStorage.setItem(探针键, '1');
      if (localStorage.getItem(探针键) !== '1') throw new Error('读回不一致');
      localStorage.removeItem(探针键);
      可用 = true;
    } catch (e) { 可用 = false; 原因 = '浏览器存储不可用（' + ((e && e.message) || e) + '）'; }
    return 可用;
  }
  function 状态() { return { 可用: 探针(), 原因: 原因 }; }

  function 截(s) { s = String(s == null ? '' : s); return s.length > 每条上限 ? s.slice(0, 每条上限) + '…（已截断）' : s; }

  function 读索引(角色) {
    try {
      var a = JSON.parse(localStorage.getItem(索引键(角色)) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }

  function 写(角色, 会话, 条们, 标题) {
    if (!探针()) return false;
    var 净 = (条们 || []).map(function (m) {
      return { 角色: m.角色 === 'user' ? 'user' : 'ai', 文: 截(m.文), 序: Number(m.序) || 0 };
    });
    if (净.length > 保留条数) 净 = 净.slice(-保留条数);
    var 包 = { 版本: 版本, 标题: 标题 || '', 会话: String(会话 || '当前'), 条们: 净, 存于: Date.now() };
    try {
      localStorage.setItem(键(角色, 会话), JSON.stringify(包));
      var 索 = 读索引(角色);
      var 新 = [String(会话 || '当前')].concat(索.filter(function (x) { return x !== String(会话 || '当前'); })).slice(0, 20);
      localStorage.setItem(索引键(角色), JSON.stringify(新));
      return true;
    } catch (e) {
      原因 = '存不下了（' + ((e && e.message) || e) + '）';
      try {
        var 索2 = 读索引(角色);
        for (var i = 索2.length - 1; i >= 0; i--) localStorage.removeItem(键(角色, 索2[i]));
        localStorage.setItem(索引键(角色), JSON.stringify([String(会话 || '当前')]));
        localStorage.setItem(键(角色, 会话), JSON.stringify(包));
        原因 = '';
        return true;
      } catch (e2) { return false; }
    }
  }

  function 读(角色, 当前会话) {
    if (!探针()) return [];
    var 出 = [], 索 = 读索引(角色);
    for (var i = 0; i < 索.length; i++) {
      var o = null;
      try { o = JSON.parse(localStorage.getItem(键(角色, 索[i])) || 'null'); } catch (e) { o = null; }
      if (!o || o.版本 !== 版本 || !Array.isArray(o.条们)) continue;
      出.push({ 会话: o.会话, 标题: o.标题 || '另一个对话框', 条们: o.条们, 存于: o.存于, 是当前: o.会话 === String(当前会话 || '') });
    }
    return 出;
  }

  function 清(角色) {
    if (!探针()) return 0;
    var 删 = 0, 索 = 读索引(角色);
    for (var i = 0; i < 索.length; i++) { try { localStorage.removeItem(键(角色, 索[i])); 删++; } catch (e) { } }
    try { localStorage.removeItem(索引键(角色)); } catch (e) { }
    return 删;
  }

  function 导出(api, 报进度) {
    if (!api || !api.messages || !api.messages.getPage) return Promise.reject(new Error('这个版本没有 messages 接口'));
    var 报 = function (s) { try { 报进度 && 报进度(s); } catch (e) { } };
    报('正在读第一页……');
    return api.messages.getPage().then(function (页) {
      var 全 = (页 && 页.items) || [];
      var 游标 = 页 && 页.beforeSequence, 更多 = 页 && 页.hasMore, 圈 = 0, 重试 = 0;
      function 再() {
        if (!更多 || 游标 == null || 圈++ > 200) return Promise.resolve(全);
        报('已读 ' + 全.length + ' 条，继续往前翻……');
        return api.messages.pageOlder(游标).then(function (页2) {
          var 新 = (页2 && 页2.items) || [];
          全 = 新.length > 全.length ? 新 : 新.concat(全);
          游标 = 页2 && 页2.beforeSequence; 更多 = 页2 && 页2.hasMore;
          return 再();
        }, function (e) {
          var 文 = String((e && e.message) || e) + String((e && e.name) || '');
          if (文.indexOf('STALE') >= 0 && 重试++ < 1) {
            报('游标失效，重新读一遍……');
            return api.messages.getPage().then(function (p) { 游标 = p.beforeSequence; 更多 = true; 全 = (p && p.items) || 全; return 再(); });
          }
          return Promise.reject(e);
        });
      }
      return 再();
    }).then(function (全) {
      报('读完了，共 ' + 全.length + ' 条');
      return 全.map(function (m, i) {
        return { 序: Number(m.sequence != null ? m.sequence : i), 角色: m.role === 'user' ? 'user' : 'ai', 文: String(m.content == null ? '' : m.content), 时: m.createdAt || '' };
      }).sort(function (a, b) { return a.序 - b.序; });
    });
  }

  function 转Markdown(条们, 标题) {
    var 行 = ['# ' + (标题 || '对话记录'), '', '（导出时间：' + new Date().toLocaleString() + '，共 ' + 条们.length + ' 条）', ''];
    for (var i = 0; i < 条们.length; i++) {
      var m = 条们[i];
      行.push((m.角色 === 'user' ? '**你**：' : '**她**：') + String(m.文 || ''));
      行.push('');
    }
    return 行.join('\n');
  }

  function 下载(名, 文, 类型) {
    try {
      var b = new Blob([文], { type: 类型 || 'text/plain;charset=utf-8' });
      var u = URL.createObjectURL(b);
      var a = document.createElement('a');
      a.href = u; a.download = 名;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 0);
      return true;
    } catch (e) { return false; }
  }

  return {
    版本: 版本, 键: 键, 状态: 状态, 写: 写, 读: 读, 清: 清,
    导出: 导出, 转Markdown: 转Markdown, 下载: 下载,
    每条上限: 每条上限, 保留条数: 保留条数
  };
})();
