/* 宝可梦首胜演出 —— 只负责首胜 OP 的配置与一次性事件判定。
 *
 * 这不是战斗结算，也不负责判断胜负；调用方必须传入已经由程序写好的终局态。
 * 修仙包不会加载或调用这里的接口，避免把宝可梦的演出语义带进其它战斗包。
 */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window :
    ((typeof global !== 'undefined') ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return {}; } }

  function 地址类型(url) { return 根.战斗模组判据.首胜OP地址类型(url); }
  function 是B站地址(url) { return 地址类型(url) === 'bilibili'; }

  function 配置(输入) {
    var 原 = 对象(输入) ? 输入 : {};
    var op = 对象(原.首胜OP) ? 原.首胜OP : (对象(原.OP) ? 原.OP : {});
    var url = 文(op.嵌入地址 || op.embedUrl || op.url);
    var 启用 = op.启用 === true || op.开启 === true;
    var 通过 = !!地址类型(url);
    return {
      版本: 1,
      启用: !!(启用 && 通过),
      请求启用: 启用,
      嵌入地址: 通过 ? url : '',
      地址有效: 通过,
      事件前缀: 文(op.事件前缀) || 'pokemon:first-victory-op',
      自动关闭秒: Math.max(0, Math.min(3600, Number(op.自动关闭秒) || 0)),
      提前结束秒: Math.max(0, Math.min(600, Number(op.提前结束秒) || 0)),
      视频时长秒: Math.max(0, Math.min(3600, Number(op.视频时长秒) || 0)),
      屏蔽视频链接: op.屏蔽视频链接 !== false,
      说明: 文(op.说明)
    };
  }

  function 播放地址(地址) {
    var c = 配置({ 首胜OP: { 启用: true, 嵌入地址: 地址 } });
    if (!c.启用) return '';
    if (地址类型(c.嵌入地址) === 'asset') {
      return typeof 根.ElecKoiAssetUrl === 'function' ? 根.ElecKoiAssetUrl(c.嵌入地址) : c.嵌入地址;
    }
    try {
      var u = new URL(c.嵌入地址);
      if (!是B站地址(c.嵌入地址)) return u.toString();
      u.searchParams.set('danmaku', '0');
      u.searchParams.set('autoplay', '1');
      return u.toString();
    } catch (e) { return ''; }
  }

  function 便携播放地址(path, 地址) {
    if (地址类型(地址) !== 'asset') return '';
    const id = 文(地址).slice(8).toLowerCase();
    return ['assets/op/', 'assets/opening/'].some(prefix =>
      path === prefix + id + '.mp4' || path === prefix + id + '.webm') ? path : '';
  }

  function 是结束消息(输入) {
    if (typeof 输入 === 'string' && 输入.trim().startsWith('{')) {
      try { 输入 = JSON.parse(输入); } catch (e) { return false; }
    }
    var 名 = 对象(输入) ? 输入.event || 输入.eventName || 输入.type : 输入;
    return typeof 名 === 'string' && /^(?:ended|video[-_]?end(?:ed)?|media[-_]ended)$/i.test(名.trim());
  }

  function 是宝可梦胜利(态) {
    var s = 态 || {};
    if (!s || !s.选项 || s.选项.模式 !== 'pokemon') return false;
    var 终 = 文(s.结束);
    if (['击杀', '投降'].indexOf(终) < 0) return false;
    if (s.我 && Number(s.我.当前生命) <= 0) return false;
    /* 投降不要求敌方血量归零；击杀则必须有程序的倒下事实。 */
    if (终 === '击杀' && (!s.敌 || Number(s.敌.当前生命) > 0)) return false;
    return true;
  }

  function 事件(态, 输入配置, 已播) {
    var c = 配置(输入配置), s = 态 || {};
    var 会话 = 文(输入配置 && 输入配置.会话ID);
    // 首次以宿主对话为范围；没有真实身份时等待，不共用unknown桶。
    if (!会话) return { 应播: false, 事件ID: '', 配置: c, 因: '等待当前对话身份' };
    var id = JSON.stringify([c.事件前缀, 会话]);
    if (!c.启用 || !是宝可梦胜利(s)) return { 应播: false, 事件ID: id, 配置: c };
    var seen = 已播 === true || (对象(已播) && (已播[id] === true || 已播[id] === 1));
    return { 应播: !seen, 重复: seen, 事件ID: id, 地址: c.嵌入地址, 配置: c };
  }

  function 标记(已播, 事件ID) {
    var out = 对象(已播) ? 深(已播) : {};
    var id = 文(事件ID);
    if (id) out[id] = true;
    return out;
  }

  function iframe(地址, 选项) {
    var c = 配置({ 首胜OP: Object.assign({}, 选项 || {}, { 启用: true, 嵌入地址: 地址 }) });
    if (!c.启用) return '';
    if (!是B站地址(c.嵌入地址)) return '';
    var esc = function (x) { return String(x).replace(/[&<>"']/g, function (z) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z];
    }); };
    /* 这个片段本身不依赖工作台 styles.css：它会被直接插入卡内富消息。
       用 id 和行内尺寸，避免把仅存在于测试辅助片段里的 class 误报成
       工作台缺失 CSS，也保证调用方没有额外样式时仍能铺满播放区域。 */
    return '<iframe id="pk-first-victory-op" src="' + esc(播放地址(c.嵌入地址)) +
      '" title="宝可梦首场胜利 OP" allow="autoplay; fullscreen &#39;none&#39;"' +
      ' scrolling="no" frameborder="0" style="width:100vw;height:100vh;border:0"></iframe>';
  }

  var API = { 是B站地址: 是B站地址, 地址类型: 地址类型, 配置: 配置, 播放地址: 播放地址, 便携播放地址: 便携播放地址, 是结束消息: 是结束消息,
    是宝可梦胜利: 是宝可梦胜利, 事件: 事件, 标记: 标记, iframe: iframe };
  if (根) 根.宝可梦首胜演出 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
