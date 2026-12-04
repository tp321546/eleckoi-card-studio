/* 剧情补交账。只保存上一轮纯叙事漏写回执的来源与幂等令牌，由下一轮正常生成补交。 */
(function (root) {
  'use strict';
  const 键 = '宝可梦_剧情补交';
  const 令牌形 = /^j_[0-9a-f]{16}$/;
  const own = (x, k) => Object.prototype.hasOwnProperty.call(x, k);
  const 空 = () => ({ 版本: 1, 待: null });

  function 读取(text) {
    if (text == null || text === '') return 空();
    let b;
    try { b = typeof text === 'string' ? JSON.parse(text) : text; }
    catch (e) { throw Error('剧情补交档不是合法 JSON'); }
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.版本 !== 1 || !own(b, '待'))
      throw Error('剧情补交档格式不完整');
    const p = b.待;
    if (p != null) {
      if (!p || typeof p !== 'object' || Array.isArray(p) ||
          !令牌形.test(p.令牌) || typeof p.会话ID !== 'string' || !p.会话ID ||
          typeof p.原消息ID !== 'string' || !p.原消息ID ||
          typeof p.原用户消息ID !== 'string' ||
          typeof p.原节点 !== 'string' || typeof p.节点证据 !== 'string' ||
          typeof p.原摘要 !== 'string' || !p.原摘要)
        throw Error('剧情补交待核对记录不完整');
    }
    return { 版本: 1, 待: p || null };
  }

  function 令牌(会话ID, 原消息ID) {
    if (typeof 会话ID !== 'string' || !会话ID || typeof 原消息ID !== 'string' || !原消息ID)
      throw Error('缺少补交来源会话或消息');
    return 'j_' + root.输出协议.尝试确认串(JSON.stringify([会话ID, 原消息ID]));
  }

  function 摘要(文本) {
    return root.输出协议.尝试确认串(String(文本 == null ? '' : 文本).trim());
  }

  function 登记(text, 信息) {
    读取(text);
    const p = {
      令牌: 信息.令牌,
      会话ID: 信息.会话ID,
      原消息ID: 信息.原消息ID,
      原用户消息ID: String(信息.原用户消息ID || ''),
      原节点: String(信息.原节点 || ''),
      节点证据: String(信息.节点证据 || ''),
      原摘要: 信息.原摘要 || 摘要(信息.原文本),
      创建时间: Number(信息.创建时间) || Date.now()
    };
    if (!令牌形.test(p.令牌) || !p.会话ID || !p.原消息ID || !p.原摘要)
      throw Error('剧情补交登记不完整');
    return JSON.stringify({ 版本: 1, 待: p });
  }

  function 清除(text) {
    读取(text);
    return JSON.stringify(空());
  }

  function 匹配(text, 会话ID, 令牌值) {
    const p = 读取(text).待;
    return !!(p && p.会话ID === 会话ID && p.令牌 === 令牌值);
  }

  function 拆分(声明们) {
    const 出 = { 令牌: '', J: [], G: [], N: [], 异常: '' };
    for (const x of (Array.isArray(声明们) ? 声明们 : [])) {
      const a = (x && x.属性) || {};
      const t = typeof a.补 === 'string' ? a.补 : '';
      if (!t) continue;
      if (!令牌形.test(t)) { 出.异常 = '补交令牌格式不正确'; return 出; }
      if (出.令牌 && 出.令牌 !== t) { 出.异常 = '一次补交只能使用同一令牌'; return 出; }
      出.令牌 = t;
      if (x.类型 === '队') {
        if (a.离) { 出.异常 = '补交不能同时移除队伍成员'; return 出; }
        出.J.push(x);
      } else if (x.类型 === '得') {
        出.G.push(x);
      } else if (x.类型 === '无') {
        出.N.push(x);
      } else {
        出.异常 = '补交只接受 J、G 或无变化回执';
        return 出;
      }
    }
    if (出.令牌 && ((出.N.length && (出.J.length || 出.G.length)) || 出.N.length > 1))
      出.异常 = '补交回执互相矛盾';
    return 出;
  }

  function 去掉声明(文本, 声明们) {
    let t = String(文本 == null ? '' : 文本);
    for (const x of (Array.isArray(声明们) ? 声明们 : [])) {
      const 原文 = x && x.原文;
      if (typeof 原文 !== 'string' || !原文) continue;
      t = t.split(原文).join('');
    }
    return t;
  }

  root.宝可梦剧情补交 = Object.freeze({ 键, 读取, 令牌, 摘要, 登记, 清除, 匹配, 拆分, 去掉声明 });
})(typeof window !== 'undefined' ? window : globalThis);
