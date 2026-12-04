/* ============================================================
   词条命名.js · 唯一真源（2026-10-20 · 统一接口二期）
   ------------------------------------------------------------
   只管「名字 / 前缀 / 解析」，**不碰存取**（存取走 词条接口.js）——
   职位：任何要拼「关系阶段·<角色>·每轮注入」「<角色>·关系阶段表现」
   「<角色>·详细人设」「CG_<名>」「玩家·<名>」「解锁_CG_<名>」…的地方，
   都从这里生成；反过来，看到一个标题要认它是什么，也调 解析()。
   规矩：别处不许再手写这些命名模板 —— 改口径只改这一个文件。
   ============================================================ */
(function (根) {
  'use strict';
  var 版本 = 1;
  var 分隔 = '·';
  function 文(x) { return String(x == null ? '' : x).trim() }
  function 冻(x) { if (Array.isArray(x)) { x = x.slice(); Object.freeze(x); return x } if (x && typeof x === 'object') { var o = {}; Object.keys(x).forEach(function (k) { o[k] = 冻(x[k]) }); Object.freeze(o); return o } return x }
  function 取(参数, 键) { if (参数 && typeof 参数 === 'object') return 文(参数[键]); return 文(参数) }

  /* ---------- 生成 ---------- */
  function 关系阶段每轮注入(角色) { var r = 取(角色, '角色'); return r ? '关系阶段' + 分隔 + r + 分隔 + '每轮注入' : '' }
  function 关系阶段表现(角色) { var r = 取(角色, '角色'); return r ? r + 分隔 + '关系阶段表现' : '' }
  function 详细人设(角色) { var r = 取(角色, '角色'); return r ? r + 分隔 + '详细人设' : '' }
  function 关系快照(角色) { var r = 取(角色, '角色'); return r ? r + 分隔 + '关系快照' : '' }
  function 玩家(名) { var n = 取(名, '名'); return n ? '玩家' + 分隔 + n : '' }
  function CG(名) { var n = 取(名, '名'); return n ? 'CG_' + n : '' }
  function CG解锁变量(名) { var n = 取(名, '名'); return n ? '解锁_CG_' + n : '' }
  function 旧CG解锁变量(名) { var n = 取(名, '名'); return n ? '旗_cg_' + n : '' }
  function 关系变量(角色) { var r = 取(角色, '角色'); return r ? '关系_' + r : '' }
  function 好感变量(角色) { var r = 取(角色, '角色'); return r ? '好感度_' + r : '' }
  function 日常档变量(npc) { var n = 取(npc, '角色'); return n ? '日常_' + n + '_档' : '' }
  function 旗(角色, 事件) { var r = 文(角色), e = 文(事件); return (r && e) ? '旗_' + r + '_' + e : (e ? '旗_' + e : '') }
  function 次数(事件) { var e = 取(事件, '事件'); return e ? '次数_' + e : '' }
  function 变量后果(角色, 事件) { return 旗(角色, 事件) }

  var 生成器 = {
    '关系阶段每轮注入': 关系阶段每轮注入, '关系阶段表现': 关系阶段表现, '详细人设': 详细人设, '关系快照': 关系快照,
    '玩家': 玩家, 'CG': CG, 'CG解锁变量': CG解锁变量, '旧CG解锁变量': 旧CG解锁变量,
    '关系变量': 关系变量, '好感变量': 好感变量, '日常档变量': 日常档变量, '旗': 旗, '次数': 次数, '变量后果': 变量后果
  };
  function 生成(种类, 参数) {
    var f = 生成器[文(种类)];
    if (!f) throw new Error('词条命名：未知种类「' + 种类 + '」');
    /* **两个形参的词形要按名字取参**（`旗` / `变量后果`）。
       直接把参数对象丢进去，第一个形参就是 `[object Object]`、第二个是 undefined，
       `旗` 那句 `(r && e)` 于是为假 → **返回空串**，而调用方拿到 "" 只会「不建这个变量」，
       一句错都不报。（2026-10-29 门禁 `_devcheck/词条命名.mjs` 抓到的：
       `生成('旗', {角色:'阿棠',事件:'告白'})` 从来造不出变量。）
       其余词形只有一个名字参（角色 或 名），继续原样传 —— `取()` 认字符串也认对象。 */
    if (f.length >= 2 && 参数 && typeof 参数 === 'object') return f(文(参数.角色), 文(参数.事件));
    return f(参数);
  }

  /* ---------- 解析（顺序很重要：带前缀的先匹配，别被 CG_ 抢走） ---------- */
  function 切(s, 前) { return s.indexOf(前) === 0 ? 文(s.slice(前.length)) : null }
  var 解析器 = [
    { 种类: 'CG解锁变量', 前缀: '解锁_CG_', 解: function (s) { var x = 切(s, '解锁_CG_'); return x ? { 名: x } : null } },
    { 种类: '旧CG解锁变量', 前缀: '旗_cg_', 解: function (s) { var x = 切(s, '旗_cg_'); return x ? { 名: x } : null } },
    { 种类: 'CG', 前缀: 'CG_', 解: function (s) { var x = 切(s, 'CG_'); return x ? { 名: x } : null } },
    { 种类: '关系阶段每轮注入', 前缀: '关系阶段' + 分隔, 解: function (s) {
        var a = s.split(分隔);
        if (a.length === 3 && a[0] === '关系阶段' && a[2] === '每轮注入' && a[1]) return { 角色: a[1] };
        return null;
      } },
    { 种类: '关系阶段表现', 前缀: '', 解: function (s) { var a = s.split(分隔); return (a.length === 2 && a[1] === '关系阶段表现' && a[0]) ? { 角色: a[0] } : null } },
    { 种类: '详细人设', 前缀: '', 解: function (s) { var a = s.split(分隔); return (a.length === 2 && a[1] === '详细人设' && a[0]) ? { 角色: a[0] } : null } },
    { 种类: '关系快照', 前缀: '', 解: function (s) { var a = s.split(分隔); return (a.length === 2 && a[1] === '关系快照' && a[0]) ? { 角色: a[0] } : null } },
    { 种类: '玩家', 前缀: '玩家' + 分隔, 解: function (s) { var x = 切(s, '玩家' + 分隔); return x ? { 名: x } : null } },
    { 种类: '好感变量', 前缀: '好感度_', 解: function (s) { var x = 切(s, '好感度_'); return x ? { 角色: x } : null } },
    { 种类: '关系变量', 前缀: '关系_', 解: function (s) { var x = 切(s, '关系_'); return x ? { 角色: x } : null } },
    { 种类: '日常档变量', 前缀: '日常_', 后缀: '_档', 解: function (s) {
        var x = 切(s, '日常_'); if (!x || x.slice(-2) !== '_档') return null;
        return { 角色: x.slice(0, -2) };
      } },
    { 种类: '次数', 前缀: '次数_', 解: function (s) { var x = 切(s, '次数_'); return x ? { 事件: x } : null } },
    { 种类: '旗', 前缀: '旗_', 解: function (s) {
        var x = 切(s, '旗_'); if (!x) return null;
        var i = x.indexOf('_');
        return i > 0 ? { 角色: x.slice(0, i), 事件: x.slice(i + 1) } : { 角色: '', 事件: x };
      } }
  ];
  function 解析(标题) {
    var s = 文(标题);
    if (!s) return null;
    for (var i = 0; i < 解析器.length; i++) {
      var p = 解析器[i];
      var 有前缀 = !p.前缀 || s.indexOf(p.前缀) === 0;
      if (!有前缀) continue;
      if (p.后缀 && s.slice(-p.后缀.length) !== p.后缀) continue;
      var r = p.解(s);
      if (r) { r.种类 = p.种类; return r }
    }
    return null;
  }
  function 匹配(标题, 种类) { var r = 解析(标题); return !!r && r.种类 === 文(种类) }
  /* 前缀（解析/扫描用）：关系阶段每轮注入 的前缀是「关系阶段·」，其余见 前缀表 */
  function 前缀(种类) {
    var k = 文(种类);
    var p = { '关系阶段每轮注入': '关系阶段' + 分隔, '关系阶段表现': 分隔 + '关系阶段表现', '详细人设': 分隔 + '详细人设', '关系快照': 分隔 + '关系快照',
      '玩家': '玩家' + 分隔, 'CG': 'CG_', 'CG解锁变量': '解锁_CG_', '旧CG解锁变量': '旗_cg_', '好感变量': '好感度_', '关系变量': '关系_',
      '日常档变量': '日常_', '旗': '旗_', '次数': '次数_' };
    return p[k] || '';
  }
  function 前缀们() { return 冻(Object.keys(生成器).map(function (k) { return 前缀(k) }).filter(Boolean)); }
  function 种类们() { return 冻(Object.keys(生成器)); }

  function 规范文本() {
    return [
      '## 词条命名口径（唯一真源：prototype/词条命名.js；存取仍走 词条接口.js）',
      '',
      '- 关系阶段·<角色>·每轮注入（只读提示词快照，每轮注入）',
      '- <角色>·关系阶段表现（六档表现的机器可读快照）',
      '- <角色>·详细人设（人物词条正文）',
      '- 玩家·<名>（主角词条）',
      '- CG_<名>（CG 词条）、解锁_CG_<名>（布尔解锁变量，旧名 旗_cg_<名> 兼容）',
      '- 关系_<角色> / 好感度_<角色> / 日常_<角色>_档（变量名）',
      '- 旗_<角色>_<事件> / 次数_<事件>（置位旗标与重复计数变量）'
    ].join('\n');
  }

  var API = {
    版本: 版本, 分隔: 分隔, 种类们: 种类们, 生成: 生成, 解析: 解析, 匹配: 匹配, 前缀: 前缀, 前缀们: 前缀们,
    关系阶段每轮注入: 关系阶段每轮注入, 关系阶段表现: 关系阶段表现, 详细人设: 详细人设, 关系快照: 关系快照,
    玩家: 玩家, CG: CG, CG解锁变量: CG解锁变量, 旧CG解锁变量: 旧CG解锁变量,
    关系变量: 关系变量, 好感变量: 好感变量, 日常档变量: 日常档变量, 旗: 旗, 次数: 次数, 变量后果: 变量后果,
    规范文本: 规范文本, 冻: 冻
  };
  根.词条命名 = API;
  if (typeof module !== 'undefined' && module.exports) { try { module.exports = API } catch (e) {} }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
