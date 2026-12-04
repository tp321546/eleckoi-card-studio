/* ============================================================
   媒体规范.js · 唯一真源（2026-10-20 · 统一接口二期）
   ------------------------------------------------------------
   把「媒体代号 / 类型 / 用途路径」收成一层：
     · 类别表：立绘 L / 背景 B / CG P / 音频 A（BGM·环境音·音效共用 A 串）/ 视频 V
     · 用途标签：走 素材登记.js（解析用途/合成用途），这里只做**代号**这一面；
       两边的类别表对不上时以 素材登记 为准（它管登记表 / 打包路径）。
     · mdc-<代号小写> / mstop-<停止码小写> 的 id 生成器（正则在 媒体清单.生成媒体规则 里拼）；
     · 从文本里抽引用（#P1 / #L2 / #A3 / #V4 / 停止码 #X0B）；
     · 规范代号 / 校验 / 是不是我们生成的规则 id。
   规矩：别处不许再手写 `mdc-` / `mstop-` / `#P` 字面模板 —— 改口径只改这一个文件。
   ============================================================ */
(function (根) {
  'use strict';
  var 版本 = 1;

  /* 类别 → 代号字母（和 媒体清单.js / 页面/index.html 同一套：CG=P 立绘=L 背景=B 音频=A 视频=V） */
  var 类别代号表 = [
    { 键: 'CG', 字母: 'P', 图: true },
    { 键: '立绘', 字母: 'L', 图: true },
    { 键: '背景', 字母: 'B', 图: true },
    { 键: 'BGM', 字母: 'A' }, { 键: '环境音', 字母: 'A' }, { 键: '音效', 字母: 'A' }, { 键: '音频', 字母: 'A' },
    { 键: '视频', 字母: 'V' },
    /* 老写法 / 模板里的叫法 */
    { 键: '封面', 字母: 'P' }, { 键: '缩略图', 字母: 'P', 图: true }, { 键: '锁定剪影', 字母: 'P', 图: true }
  ];
  var 停止字母 = ['B', 'A', 'S', 'V'];

  function 冻(x) {
    if (Array.isArray(x)) { x = x.slice(); Object.freeze(x); return x }
    if (x && typeof x === 'object') { var o = {}; Object.keys(x).forEach(function (k) { o[k] = 冻(x[k]) }); Object.freeze(o); return o }
    return x;
  }
  function 素材() { try { return (typeof 素材登记 !== 'undefined' && 素材登记) ? 素材登记 : null } catch (e) { return null } }
  function 类别表() {
    var s = 素材();
    if (s && Array.isArray(s.类别表)) return 冻(s.类别表);
    return 冻(类别代号表.map(function (c) { return { 键: c.键, 图: !!c.图, 视频: c.键 === '视频' } }));
  }
  function 类别们() { return 冻(类别表().map(function (c) { return c.键 })) }
  function 代表字母(类) {
    var k = String(类 == null ? '' : 类).trim();
    for (var i = 0; i < 类别代号表.length; i++) if (类别代号表[i].键 === k) return 类别代号表[i].字母;
    /* 也接受直接给字母 */
    return /^[BPLAV]$/i.test(k) ? k.toUpperCase() : '';
  }
  function 字母是图(字母) { return String(字母 || '').toUpperCase() === 'P' || String(字母 || '').toUpperCase() === 'L' || String(字母 || '').toUpperCase() === 'B' }

  /* ---------- 代号 ---------- */
  /* 规范代号('#p1' / 'P1') → '#P1'；不合法 → '' */
  function 规范代号(值) {
    var s = String(值 == null ? '' : 值).trim();
    if (!s) return '';
    if (s.charAt(0) !== '#') s = '#' + s;
    var m = /^#([A-Za-z])([1-9][0-9]{0,3})$/.exec(s);
    if (!m) return '';
    return '#' + m[1].toUpperCase() + String(Number(m[2]));
  }
  function 代号字母(代号) { var s = 规范代号(代号); return s ? s.charAt(1) : '' }
  function 代号数字(代号) { var s = 规范代号(代号); return s ? Number(s.slice(2)) : 0 }
  function 规范停止码(值) {
    var s = String(值 == null ? '' : 值).trim();
    if (!s) return '';
    var m = /^#X0([BASV])$/i.exec(s);
    return m ? '#X0' + m[1].toUpperCase() : '';
  }
  function 是代号(值) { return !!规范代号(值) }

  /* ---------- mdc- / mstop- 规则 id 生成器 ---------- */
  function 规则id(代号或字母) {
    var s = String(代号或字母 == null ? '' : 代号或字母).trim();
    if (!s) return '';
    var m = /^#?([A-Za-z])([1-9][0-9]{0,3})$/.exec(s);
    if (!m) return '';
    return ('mdc-' + m[1] + String(Number(m[2]))).toLowerCase();
  }
  function 停止规则id(停止码) {
    var s = 规范停止码(停止码);
    return s ? 'mstop-' + s.charAt(3).toLowerCase() : '';
  }
  function 规则id们(码们, 停们) {
    var 出 = [];
    (Array.isArray(码们) ? 码们 : []).forEach(function (c) { var id = 规则id(c); if (id && 出.indexOf(id) < 0) 出.push(id) });
    (Array.isArray(停们) ? 停们 : []).forEach(function (c) { var id = 停止规则id(c); if (id && 出.indexOf(id) < 0) 出.push(id) });
    return 冻(出);
  }
  /* 这条规则 id 是不是我们生成的（mdc- / mstop- / 老的 mdlg-） */
  function 是生成规则id(id) { return /^(?:mdc|mstop|mdlg)-/.test(String(id == null ? '' : id)) }

  /* ---------- 从文本抽引用 ---------- */
  function 提取引用(文本) {
    var s = String(文本 == null ? '' : 文本), 引 = [], 停 = [], 见 = {}, 见停 = {};
    var re = /#([A-Za-z])([1-9][0-9]{0,3})(?![0-9])/g, m;
    while ((m = re.exec(s)) !== null) {
      var c = 规范代号('#' + m[1] + m[2]);
      if (c && !见[c]) { 见[c] = 1; 引.push(c) }
    }
    var re2 = /#X0([BASV])/gi;
    while ((m = re2.exec(s)) !== null) {
      var t = '#X0' + m[1].toUpperCase();
      if (!见停[t]) { 见停[t] = 1; 停.push(t) }
    }
    return { 引用: 引, 停止: 停 };
  }

  /* ---------- 用途 / 条目（转给 素材登记；没加载时给最小实现） ---------- */
  function 解析用途(标签) {
    var s = 素材();
    if (s && typeof s.解析用途 === 'function') return s.解析用途(标签);
    var t = String(标签 == null ? '' : 标签), 表 = 类别表();
    for (var i = 0; i < 表.length; i++) {
      var c = 表[i], 前 = c.前缀 || (c.键 + '_');
      if (t.indexOf(前) !== 0) continue;
      var 余 = t.slice(前.length); if (!余) return null;
      return { 类: c.键, 存: c.存 || '', 图: !!c.图, 名: 余, 标签: 前 + 余 };
    }
    return null;
  }
  function 合成用途(项) {
    var s = 素材();
    if (s && typeof s.合成用途 === 'function') return s.合成用途(项);
    var c = 项 || {}, 表 = 类别表()[0];
    for (var i = 0; i < 类别表().length; i++) if (类别表()[i].键 === String(c.类 || c.类别 || '')) { 表 = 类别表()[i]; break }
    var 名 = String(c.名 || c.角色 || c.键 || '');
    return 名 ? (表.前缀 || (表.键 + '_')) + 名 : '';
  }
  /* 素材库条目 → 模板/素材中心统一形状（代号/名/类别/文件/用途名） */
  function 规范条目(b) {
    b = b || {};
    var 码 = 规范代号(b.代号 || b.code || b.码 || '');
    var 解 = 解析用途(b.用途 || b.用途名 || b.名称 || '');
    return 冻({
      代号: 码, 字母: 码 ? 码.charAt(1) : (解 ? 代表字母(解.类) : ''),
      名: String(b.名称 || b.name || (解 && 解.名) || ''),
      类别: String(b.类别 || b.类 || (解 && 解.类) || ''),
      文件: String(b.文件 || b.文件路径 || b.路径 || b.path || ''),
      用途名: String(b.用途名 || b.用途 || b.名称 || ''),
      已绑定: !!(b.关联 && (Array.isArray(b.关联) ? b.关联.length : String(b.关联).trim())),
      链接型: !!(b.链接 || /^(?:https?:|data:)/i.test(String(b.文件 || b.文件路径 || '')))
    });
  }
  function 校验(项) {
    项 = 项 || {};
    var 错 = [];
    if (项.代号 && !规范代号(项.代号)) 错.push('代号写法不对：' + 项.代号 + '（要 #字母+数字，如 #P1 / #L2 / #A3）');
    if (项.类别 && !代表字母(项.类别)) 错.push('未知媒体类别：' + 项.类别);
    var 码 = 规范代号(项.代号 || '');
    if (码 && 项.类别 && 代表字母(项.类别) && 代号字母(码) !== 代表字母(项.类别)) 错.push('代号字母与类别不符：' + 码 + ' vs ' + 项.类别);
    return 冻({ ok: !错.length, 错: 错 });
  }

  /* ---------- 文本（文档/提示词直接引用） ---------- */
  function 规范文本() {
    return [
      '## 媒体代号口径（唯一真源：prototype/媒体规范.js）',
      '',
      '- 代号 = # + 字母 + 数字：CG=P、立绘=L、背景=B、音频=A（BGM / 环境音 / 音效 / 语音共用 A 串）、视频=V。',
      '- 停止码：#X0B / #X0A / #X0S / #X0V（关掉对应轨道）。',
      '- 正则：正文里引用的代号 → mdc-<代号小写>（例：#P1 → mdc-p1）；停止码 → mstop-<停止码小写>（例：#X0B → mstop-b）；只为「已登记且已绑定」的代号生成。',
      '- 用途写法：' + ((素材() && 素材().写法提示) ? 素材().写法提示 : '立绘_角色_表情 / 背景_场景 / CG_键 / BGM_名 / 环境音_名 / 音效_名 / 视频_名') + '。'
    ].join('\n');
  }

  var API = {
    版本: 版本, 类别表: 类别表, 类别们: 类别们, 代表字母: 代表字母, 字母是图: 字母是图,
    规范代号: 规范代号, 是代号: 是代号, 代号字母: 代号字母, 代号数字: 代号数字, 规范停止码: 规范停止码,
    规则id: 规则id, 停止规则id: 停止规则id, 规则id们: 规则id们, 是生成规则id: 是生成规则id,
    提取引用: 提取引用, 解析用途: 解析用途, 合成用途: 合成用途, 规范条目: 规范条目, 校验: 校验,
    规范文本: 规范文本, 停止字母: 冻(停止字母), 冻: 冻
  };
  根.媒体规范 = API;
  if (typeof module !== 'undefined' && module.exports) { try { module.exports = API } catch (e) {} }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
