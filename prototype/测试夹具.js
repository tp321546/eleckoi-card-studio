/* ============================================================
   测试夹具.js · 唯一真源（2026-10-20 · 统一接口三期）
   ------------------------------------------------------------
   tests / Node 小工具共用的夹具（**只给测试/诊断用，不进卡、不进页面**）：
     · 假SDK(根?)        往全局装一套内存版 ElecKoiReady（变量/会话/事件/开场白/音频）
     · 假SDK文本()       同一套 SDK 的源码字符串（给 headless CDP 注入用，和测试共用一份）
     · 假响应(数据,状态)  假 fetch 的 Response
     · 假fetch(处理)      装假 fetch（处理(url, 选项) 返回数据对象或响应），返回还原函数
     · 建临时工程(选项)   内存工程夹具（卡数据/导图/媒体/变量表/条目），不写盘、不碰真工程
     · 清临时工程(工程)   清掉夹具内容（幂等）
     · 截图(选项)         headless 截图描述（浏览器/参数/脚本），交给 Node 的 CDP 工具执行
     · 规范文本()
   规矩：**新的测试文件不许再手写 window.ElecKoiReady / 假 fetch** —— 用这一份；
   旧文件过渡期注释「测试夹具-过渡期白名单」。
   ============================================================ */
(function (根) {
  'use strict';
  var 版本 = 1;
  var 缓存SDK文本 = null;

  /* ---------- 假 ElecKoiReady（自包含：toString() 直接就是可注入源码） ---------- */
  function 假SDK(根对象, 选项) {
    根对象 = 根对象 || (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
    选项 = 选项 || {};
    var 变量 = {};
    Object.keys(选项.变量 || {}).forEach(function (k) { 变量[k] = 选项.变量[k] });
    var 监听 = {};
    var 消息 = [];
    var 会话 = { id: '夹具会话', title: '夹具' };
    function 触发(名, 载) { (监听[名] || []).forEach(function (f) { try { f(载) } catch (e) {} }) }
    function 深(x) { try { return JSON.parse(JSON.stringify(x)) } catch (e) { return x } }
    var api = {
      events: { on: function (名, fn) { (监听[名] = 监听[名] || []).push(fn); return function () {} }, off: function () {}, emit: 触发 },
      context: { current: function () { return Promise.resolve(选项.上下文 || { surface: 'character-frontend', conversationId: '夹具', characterId: '夹具卡' }) } },
      variables: {
        getState: function () { return Promise.resolve(深(变量)) },
        merge: function (o) { if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { 变量[k] = o[k] }); return Promise.resolve(深(变量)) },
        setState: function (s) { 变量 = (s && typeof s === 'object') ? 深(s) : {}; return Promise.resolve(深(变量)) },
        get: function (k) { return Promise.resolve(变量[k]) },
        set: function (k, v) { 变量[k] = v; return Promise.resolve(真) }
      },
      messages: {
        list: function () { return Promise.resolve({ items: 消息.slice(-20), hasMore: false }) },
        getPage: function () { return Promise.resolve({ items: 消息.slice(-20), hasMore: false, beforeSequence: null }) },
        pageOlder: function () { return Promise.resolve({ items: [], hasMore: false, beforeSequence: null }) }
      },
      chat: {
        send: function (文本) {
          消息.push({ id: 'u' + Date.now(), role: 'user', content: String(文本 == null ? '' : 文本) });
          var 好; var p = new Promise(function (r) { 好 = r });
          setTimeout(function () { 触发('agent.run.finished', { reason: 'completed' }); 好({ ok: true }) }, 选项.回包延时 || 0);
          return p;
        },
        create: function () { return Promise.resolve({ chat: 会话 }) },
        open: function () { return Promise.resolve({ chat: 会话 }) },
        list: function () { return Promise.resolve({ items: [会话] }) }
      },
      chats: {
        create: function () { return Promise.resolve({ chat: 会话 }) },
        open: function () { return Promise.resolve({ chat: 会话 }) }
      },
      character: { current: function () { return Promise.resolve({ name: 选项.卡名 || '夹具卡' }) } },
      openings: { current: function () { return Promise.resolve({ content: 选项.开场白 || '' }) } },
      audio: { play: function () { return Promise.resolve({}) }, stop: function () { return Promise.resolve({}) }, setSettings: function () { return Promise.resolve({}) } }
    };
    var 真 = true;
    根对象.ElecKoiReady = api;
    return api;
  }

  function 假SDK文本() {
    if (缓存SDK文本) return 缓存SDK文本;
    缓存SDK文本 = '(' + 假SDK.toString() + ')(typeof window !== "undefined" ? window : globalThis);';
    return 缓存SDK文本;
  }

  /* 装/还原成对：测试里保存旧值，finally 里还原（避免污染后续测试） */
  function 存SDK(根对象) { 根对象 = 根对象 || (typeof window !== 'undefined' ? window : globalThis); return { 旧: 根对象.ElecKoiReady } }
  function 还原SDK(存根) {
    var 根对象 = (typeof window !== 'undefined' ? window : globalThis);
    if (!存根) return;
    if (存根.旧 === undefined) { try { delete 根对象.ElecKoiReady } catch (e) { 根对象.ElecKoiReady = undefined } }
    else 根对象.ElecKoiReady = 存根.旧;
  }

  /* ---------- 假响应 / 假 fetch ---------- */
  function 假响应(数据, 状态) {
    var 体 = (数据 === undefined) ? {} : 数据;
    return {
      ok: (状态 || 200) < 400, status: 状态 || 200, statusText: 'OK',
      json: function () { return Promise.resolve(体) },
      text: function () { return Promise.resolve(typeof 体 === 'string' ? 体 : JSON.stringify(体)) },
      clone: function () { return 假响应(体, 状态) }
    };
  }
  /* 处理(url, 选项) 返回：数据对象（自动包 假响应）/ 假响应 / Promise<两者>
     返回值 = 可直接赋值给 fetch 的假函数；.还原() 换回原 fetch；.记录 是调用流水。 */
  function 假fetch(处理) {
    var 根对象 = (typeof window !== 'undefined' ? window : globalThis);
    var 旧 = 根对象.fetch;
    var 记录 = [];
    function 假(址, 选项) {
      var u = String(址 && 址.url ? 址.url : 址);
      记录.push({ 址: u, 选项: 选项 || null });
      var r;
      try { r = (typeof 处理 === 'function') ? 处理(u, 选项 || {}) : 处理 } catch (e) { return Promise.reject(e) }
      return Promise.resolve(r).then(function (果) {
        if (果 && typeof 果.json === 'function' && typeof 果.ok === 'boolean') return 果;
        return 假响应(果);
      });
    }
    假.记录 = 记录;
    假.还原 = function () { 根对象.fetch = 旧; return 记录 };
    return 假;
  }

  /* ---------- 临时工程（内存夹具；不写盘、不碰真工程） ---------- */
  function 深冻(x) {
    if (Array.isArray(x)) { x = x.slice(); Object.freeze(x); return x }
    if (x && typeof x === 'object') { var o = {}; Object.keys(x).forEach(function (k) { o[k] = 深冻(x[k]) }); Object.freeze(o); return o }
    return x;
  }
  function 空卡(选项) {
    选项 = 选项 || {};
    var 名 = String(选项.卡名 || '夹具卡');
    return {
      卡名: 名, 模式: 选项.模式 || 'galgame',
      条目们: [{ title: '①夹具事件', body: '【时间：第一天】' + String.fromCharCode(10) + '夹具正文 #P1……' }],
      导图: { 起点: 'n1', 节点: [{ id: 'n1', 标题: '①夹具事件', 类型: '事件', 关联词条: ['①夹具事件'] }], 连线: [], 时间轴: [] },
      媒体: { format: 'eleckoi.media-manifest', version: 1, 条目: [], 序号: {}, 更新时间: 0 },
      变量表: { variables: [{ title: '好感度_夹具', type: 'number', value: 0 }] },
      素材登记: { format: 'eleckoi.asset-registry', version: 1, 条目: [] }
    };
  }
  function 建临时工程(选项) {
    选项 = 选项 || {};
    var 数据 = 空卡(选项);
    var 工程 = {
      名: String(选项.工程名 || ('夹具-' + Date.now().toString(36))), 内存: true,
      卡: 数据.卡名, 模式: 数据.模式,
      卡数据: 数据, 条目们: 数据.条目们, 导图: 数据.导图, 媒体: 数据.媒体, 变量表: 数据.变量表, 素材登记: 数据.素材登记,
      清理次数: 0,
      清: function () { return 清临时工程(工程) }
    };
    return 工程;
  }
  function 清临时工程(工程) {
    if (!工程 || typeof 工程 !== 'object') return { ok: false, 话: '没有工程可清' };
    工程.清理次数 = (工程.清理次数 || 0) + 1;
    try { if (Array.isArray(工程.条目们)) 工程.条目们.length = 0 } catch (e) {}
    try { if (工程.导图) {  } } catch (e) {}
    try { if (工程.导图) { 工程.导图.节点 = []; 工程.导图.连线 = []; 工程.导图.时间轴 = [] } } catch (e) {}
    try { if (工程.媒体) 工程.媒体.条目 = [] } catch (e) {}
    try { if (工程.变量表) 工程.变量表.variables = [] } catch (e) {}
    return { ok: true, 话: '已清临时工程（第 ' + 工程.清理次数 + ' 次，幂等）' };
  }

  /* ---------- headless 截图描述（Node 侧 CDP 工具照它执行） ---------- */
  function 截图(选项) {
    选项 = 选项 || {};
    var 址 = String(选项.址 || 'http://127.0.0.1:7317/');
    var 存 = String(选项.存 || 'shot.png');
    var 宽 = Number(选项.宽 || 1400), 高 = Number(选项.高 || 900);
    var 参数 = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=' + 宽 + ',' + 高, '--remote-debugging-port=' + Number(选项.口 || 9400), '--user-data-dir=<TEMP>/夹具-<pid>'];
    var 步 = 选项.步 || '页面加载后截图';
    return {
      方式: 'CDP', 址: 址, 存: 存, 浏览器: 选项.浏览器 || 'Edge（msedge.exe）', 参数: 参数,
      步骤: ['起浏览器（参数见上）', 'Page.enable', 'Runtime.enable', 'Page.navigate 到 ' + 址, '等 ' + Number(选项.等 || 1500) + 'ms', 步, 'Page.captureScreenshot 写到 ' + 存, '关浏览器'],
      脚本: 截图脚本(选项)
    };
  }
  function 截图脚本(选项) {
    选项 = 选项 || {};
    return '(async () => { /* 夹具：headless 截图（由 Node 的 CDP 工具执行） */' + String.fromCharCode(10) + '  // 目标：' + String(选项.址 || 'http://127.0.0.1:7317/') + ' → ' + String(选项.存 || 'shot.png') + String.fromCharCode(10) + '})();';
  }

  function 规范文本() {
    return ['## 测试夹具（唯一真源：prototype/测试夹具.js）', '',
      '- 假SDK(根?) / 假SDK文本()：内存版 ElecKoiReady（变量/会话/事件/开场白/音频），CDP 注入用同一份源码。',
      '- 假响应(数据,状态) / 假fetch(处理)：假 fetch；处理返回数据对象或响应，返回还原函数（带 .记录）。',
      '- 建临时工程(选项)：内存工程夹具（卡数据/导图/媒体/变量表/条目），不写盘；清临时工程(工程) 幂等。',
      '- 截图(选项)：headless/CDP 截图描述（浏览器/参数/步骤/脚本），交 Node 工具执行。'].join(String.fromCharCode(10));
  }

  var API = { 版本: 版本, 存SDK: 存SDK, 还原SDK: 还原SDK, 假SDK: 假SDK, 假SDK文本: 假SDK文本, 假响应: 假响应, 假fetch: 假fetch, 建临时工程: 建临时工程, 清临时工程: 清临时工程, 截图: 截图, 截图脚本: 截图脚本, 规范文本: 规范文本, 深冻: 深冻 };
  根.测试夹具 = API;
  if (typeof module !== 'undefined' && module.exports) { try { module.exports = API } catch (e) {} }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
