/* ============================================================
   素材选择器.js · 共用素材选取器（T25 总表 4.5 / 5.5）
   ------------------------------------------------------------
   事件视频、卡封面 / 主图等「可复用素材入口」共用这一套操作：
     · 从工程素材里选：卡内媒体 manifest（单件 ≤20 MiB，代号冻结）
     · 导入新文件：视频走进 Ele 角色素材原片通道（≤96 MiB，asset://UUID）；
       封面图片走工程 media + 裁剪（与左栏主图同一条上传链）
     · 各槽位只列合法类型：视频槽拒图片，封面槽拒视频
     · 绑定只写调用方自己的引用字段；解绑只移除引用，不删素材
     · 删除素材只在素材库管理区；这里不提供删除
   两条通道互斥：一条引用要么是 manifest 代号，要么是 asset:// UUID，
   要么（封面）是工程内图片路径，不会同时写两种。
   库归属原样保留：只按当前卡的适用范围过滤，不静默改条目的「适用」。
   ============================================================ */
(function (根) {
  'use strict';

  var 卡内上限 = 20 * 1024 * 1024;
  var 原片上限 = 96 * 1024 * 1024;
  var 图扩展 = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'svg'];
  var 视扩展 = ['mp4', 'webm'];
  var 罩ID = '素材选择器-罩';
  var 会话 = null;
  var 原生列 = null, 原生读中 = false, 原生错 = '', 原生工程 = '';

  function 文(x) { return String(x === null || x === undefined ? '' : x).trim() }
  function 数组(x) { return Array.isArray(x) ? x : [] }
  function 逃(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : (c === '"' ? '&quot;' : '&#39;')));
    });
  }
  function 问号(s) { return (typeof 问 === 'function') ? 问(s) : '' }
  function 文档() { try { return 根.document || null } catch (e) { return null } }

  function API() { try { return 根.媒体清单 || null } catch (e) { return null } }
  function 清单() { try { return (根.媒体库 && 根.媒体库.清单) ? 根.媒体库.清单 : null } catch (e) { return null } }
  function 规范(清) {
    var a = API();
    try { return (a && typeof a.规范清单 === 'function') ? a.规范清单(清) : 清 } catch (e) { return 清 }
  }
  function 卡型() {
    try { if (typeof 根.是GAL卡 === 'function') return 根.是GAL卡() ? 'galgame' : 'normal' } catch (e) {}
    return 'normal';
  }
  function 范围() {
    var a = API();
    if (!a || typeof a.素材范围 !== 'function') return 卡型();
    try { return a.素材范围(卡型(), 根.CARDINFO && 根.CARDINFO.战斗模组) } catch (e) { return 卡型() }
  }
  function 适用(条) {
    var a = API();
    if (!a || typeof a.媒体适合当前卡 !== 'function') return true;
    try { return a.媒体适合当前卡(条, 范围()) } catch (e) { return true }
  }
  function 类别项(键) {
    var a = API();
    if (!a) return null;
    var 列 = 数组(a.类别表), 要 = 文(键);
    for (var i = 0; i < 列.length; i++) if (列[i] && 文(列[i].键) === 要) return 列[i];
    return null;
  }
  function 扩展(文件) {
    var s = 文(文件).split('?')[0].split('#')[0].toLowerCase();
    var m = /\.([a-z0-9]{1,5})$/.exec(s);
    return m ? m[1] : '';
  }
  function 是图(条) {
    var c = 类别项(条 && 条.类别);
    if (c && c.图) return true;
    return 图扩展.indexOf(扩展(条 && 条.文件)) >= 0;
  }
  function 是视(条) {
    var c = 类别项(条 && 条.类别);
    if (c && c.视频) return true;
    return 视扩展.indexOf(扩展(条 && 条.文件)) >= 0;
  }
  function 已绑(条) { return !!(条 && Array.isArray(条.关联) && 条.关联.length) }
  function 码(条) { return 文(条 && 条.code) }
  function 条名(条) { return 文(条 && (条.名称 || 条.用途)) || 码(条) }
  function 大小(n) {
    n = Number(n) || 0;
    if (!n) return '';
    if (n >= 1048576) return (Math.round(n / 1048576 * 10) / 10) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  function 原片id(引用) {
    var m = /^asset:\/\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(文(引用));
    return m ? m[1].toLowerCase() : '';
  }
  function 原片格式(x) {
    var s = 文(x).toLowerCase();
    if (/webm/.test(s)) return 'webm';
    if (/mp4/.test(s)) return 'mp4';
    return '';
  }
  function 槽名(槽) { return 槽 === '图片' ? '图片' : '视频' }

  /* ---------- 卡内媒体候选（manifest） ---------- */
  function 卡内候选(槽) {
    var 清 = 规范(清单());
    if (!清 || !Array.isArray(清.条目)) return [];
    return 清.条目.filter(function (条) {
      if (!条 || !适用(条)) return false;
      if (槽 === '视频') return 是视(条) && !是图(条) && 已绑(条);
      /* 封面要随 PNG 一起带走，只收工程内本地图片；外链不会写进卡里 */
      if (槽 === '图片') return 是图(条) && !是视(条) && 文(条.类型) !== 'link';
      return false;
    });
  }
  function 卡内未绑视频() {
    var 清 = 规范(清单());
    if (!清 || !Array.isArray(清.条目)) return 0;
    return 清.条目.filter(function (条) {
      return 条 && 适用(条) && 是视(条) && !是图(条) && !已绑(条);
    }).length;
  }

  /* ---------- 角色库原片（96 MiB 通道） ---------- */
  function 原生候选() { return 数组(原生列).slice() }
  function 读原生(重来) {
    if (!重来 && (原生列 !== null || 原生读中)) return Promise.resolve(原生候选());
    if (typeof fetch !== 'function') return Promise.resolve([]);
    try { if (!(根.STORE && 根.STORE.live)) { 原生列 = []; return Promise.resolve([]) } } catch (e) {}
    try { 原生工程 = 根.STORE && 根.STORE.project || '' } catch (e) { 原生工程 = '' }
    原生读中 = true; 原生错 = '';
    return Promise.resolve().then(function () { return fetch('/api/asset-videos', { cache: 'no-store' }) })
      .then(function (r) { return r.json() })
      .then(function (数据) {
        if (!数据 || !数据.ok || !Array.isArray(数据.items)) throw new Error((数据 && 数据.error) || '角色素材库不可用');
        原生列 = 数据.items.map(function (it) {
          var id = 原片id('asset://' + 文(it && it.id));
          return { 引用: id ? ('asset://' + id) : '', 名: 文(it && it.name), 体积: Number(it && it.size) || 0,
            格式: 原片格式(it && it.mimeType) || 'mp4' };
        }).filter(function (x) { return !!x.引用 });
        return 原生列;
      })
      .catch(function (e) { 原生列 = []; 原生错 = String((e && e.message) || e); return 原生列 })
      .then(function (列) { 原生读中 = false; if (会话) 画罩(); return 列 });
  }

  /* ---------- 类型 / 体积校验（纯函数，供运行时和定点测试） ---------- */
  function 校验(槽, sel) {
    槽 = 槽名(槽);
    if (!sel) return { ok: false, 错误: '没有选择素材' };
    var 大 = Number(sel.体积) || 0;
    if (槽 === '视频') {
      if (sel.渠道 === '角色库') {
        if (!原片id(sel.引用)) return { ok: false, 错误: '角色库原片引用不完整' };
        if (!原片格式(sel.格式)) return { ok: false, 错误: '角色库原片格式不认识（只收 MP4 / WebM）' };
        if (大 > 原片上限) return { ok: false, 错误: '角色库原片超过 96 MiB' };
        return { ok: true, 错误: '' };
      }
      if (sel.渠道 === '卡内') {
        var 条 = sel.条 || null;
        if (!条) return { ok: false, 错误: '媒体库里没有这条素材' };
        if (!是视(条) || 是图(条)) return { ok: false, 错误: '视频槽不接受图片素材' };
        if (!已绑(条)) return { ok: false, 错误: '这条视频还没绑定词条，导出不会带上；请先去素材库绑定' };
        if ((Number(条.体积) || 0) > 卡内上限) return { ok: false, 错误: '卡内视频超过 20 MiB 上限' };
        return { ok: true, 错误: '' };
      }
      return { ok: false, 错误: '视频槽只接受卡内视频或角色库原片' };
    }
    if (sel.渠道 === '角色库') return { ok: false, 错误: '封面槽不接受角色库视频' };
    if (sel.渠道 === '卡内') {
      var 条2 = sel.条 || null;
      if (!条2) return { ok: false, 错误: '媒体库里没有这条素材' };
      if (!是图(条2) || 是视(条2)) return { ok: false, 错误: '封面槽不接受视频素材' };
      if (文(条2.类型) === 'link') return { ok: false, 错误: '封面要工程内本地图片 —— 外链不会写进 PNG' };
      if ((Number(条2.体积) || 0) > 卡内上限) return { ok: false, 错误: '卡内图片超过 20 MiB 上限' };
      return { ok: true, 错误: '' };
    }
    if (sel.渠道 === '工程文件') {
      if (!文(sel.文件)) return { ok: false, 错误: '没有拿到工程图片路径' };
      if (视扩展.indexOf(扩展(sel.文件)) >= 0) return { ok: false, 错误: '封面槽不接受视频文件' };
      if (大 > 原片上限) return { ok: false, 错误: '图片超过 96 MiB 上限' };
      return { ok: true, 错误: '' };
    }
    return { ok: false, 错误: '不认识的素材来源' };
  }

  function 列(槽) {
    槽 = 槽名(槽);
    return { 槽: 槽, 卡内: 卡内候选(槽), 角色库: 槽 === '视频' ? 原生候选() : [] };
  }

  /* ---------- 选择 / 解绑 ---------- */
  function 执行选(sel) {
    if (!会话) return false;
    var 配置 = 会话.配置 || {};
    if (会话.槽 === '视频' && 配置.仅角色库 === true && sel?.渠道 !== '角色库') {
      设状态('这个位置请从角色素材库选择视频原片。', true);
      return false;
    }
    var 判 = 校验(会话.槽, sel);
    if (!判.ok) { 设状态(判.错误, true); return false }
    try {
      if (typeof 配置.on选 === 'function') 配置.on选(sel);
    } catch (e) {
      设状态('写回引用失败：' + ((e && e.message) || e), true);
      return false;
    }
    关闭();
    return true;
  }
  function 执行解绑() {
    if (!会话) return false;
    var 配置 = 会话.配置 || {};
    try { if (typeof 配置.on解绑 === 'function') 配置.on解绑(); } catch (e) {
      设状态('解绑失败：' + ((e && e.message) || e), true);
      return false;
    }
    关闭();
    return true;
  }

  /* ---------- 导入：角色库原片（≤96 MiB） ---------- */
  function 导入原片(input) {
    var f = input && input.files && input.files[0];
    if (!f) return Promise.resolve(false);
    input.value = '';
    var mime = /\.webm$/i.test(f.name) ? 'video/webm' : (/\.mp4$/i.test(f.name) ? 'video/mp4' : '');
    if (!mime) { 设状态('请选择 MP4 或 WebM 视频', true); return Promise.resolve(false) }
    if (f.size > 原片上限) { 设状态('请选择 96 MiB 以内的视频', true); return Promise.resolve(false) }
    var 工程 = '';
    try { 工程 = 根.STORE && 根.STORE.project || ''; } catch (e) {}
    if (!工程) { 设状态('工作台还没连上工程', true); return Promise.resolve(false) }
    设状态('正在导入 ' + f.name + '…');
    return new Promise(function (好, 坏) {
      var reader = new FileReader();
      reader.onerror = function () { 坏(reader.error || new Error('读不到文件')) };
      reader.onload = function () { 好(String(reader.result).replace(/^data:[^,]+,/, 'data:' + mime + ';base64,')) };
      reader.readAsDataURL(f);
    }).then(function (dataUrl) {
      return fetch('/api/asset-videos', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project: 工程, name: f.name, dataUrl: dataUrl }) })
        .then(function (r) { return r.json() })
        .then(function (数据) {
          if (!数据 || !数据.ok) throw new Error((数据 && 数据.error) || '视频导入失败');
          var it = 数据.item || {};
          var id = 原片id('asset://' + 文(it.id));
          if (!id) throw new Error('导入回执缺少视频编号');
          if (!原生列) 原生列 = [];
          var 项 = { 引用: 'asset://' + id, 名: 文(it.name) || f.name, 体积: Number(it.size) || f.size,
            格式: 原片格式(it.mimeType) || 原片格式(mime) || 'mp4' };
          if (!原生列.some(function (x) { return 原片id(x.引用) === id })) 原生列.push(项);
          try { 原生工程 = 根.STORE && 根.STORE.project || 原生工程 } catch (e) {}
          try { if (根.节点视频 && typeof 根.节点视频.读原生 === 'function') 根.节点视频.读原生(true) } catch (e) {}
          return 执行选({ 渠道: '角色库', 引用: 项.引用, 格式: 项.格式, 名: 项.名, 体积: 项.体积 });
        });
    }).catch(function (e) { 设状态('导入失败：' + ((e && e.message) || e), true); return false });
  }

  /* ---------- 导入：封面图片（工程 media + 裁剪） ---------- */
  function 导入图片(input) {
    var f = input && input.files && input.files[0];
    if (!f) return Promise.resolve(false);
    input.value = '';
    var 是图文件 = /^image\//i.test(String(f.type || '')) || 图扩展.indexOf(扩展(f.name)) >= 0;
    if (!是图文件) { 设状态('请选择图片文件', true); return Promise.resolve(false) }
    if (视扩展.indexOf(扩展(f.name)) >= 0) { 设状态('封面不接受视频文件', true); return Promise.resolve(false) }
    if (f.size > 原片上限) { 设状态('请选择 96 MiB 以内的图片', true); return Promise.resolve(false) }
    if (typeof 根.STORE === 'undefined' || !根.STORE) { 设状态('这个环境不能上传文件', true); return Promise.resolve(false) }
    设状态('正在导入图片…');
    var 步;
    if (typeof 根.openCropFlow === 'function' && typeof 根.STORE.uploadDataUrl === 'function') {
      步 = Promise.resolve().then(function () { return 根.openCropFlow(f) }).then(function (r) {
        if (!r) return null;
        return Promise.all([根.STORE.uploadDataUrl(r.portrait, 'cover'), 根.STORE.uploadDataUrl(r.shared, 'avatar')])
          .then(function (ds) { return { 文件: ds[0].path, 头像: ds[1].path, 体积: Number(ds[0].bytes) || 0, 名: f.name } });
      });
    } else {
      步 = 根.STORE.uploadMedia(f, String(f.name || '封面').replace(/\.[a-z0-9]+$/i, '')).then(function (d) {
        return { 文件: d.path, 体积: Number(d.bytes) || f.size, 名: f.name };
      });
    }
    return 步.then(function (果) {
      if (!果) { 设状态('已取消导入'); return false }
      return 执行选({ 渠道: '工程文件', 文件: 果.文件, 头像: 果.头像, 体积: 果.体积, 名: 果.名 });
    }).catch(function (e) { 设状态('导入失败：' + ((e && e.message) || e), true); return false });
  }

  /* ---------- 界面 ---------- */
  function 罩() { var d = 文档(); return d ? d.getElementById(罩ID) : null }
  function 设状态(话, 坏) {
    var 罩0 = 罩();
    var el = 罩0 ? 罩0.querySelector('[data-素材状态]') : null;
    if (el) { el.textContent = 话 || ''; el.style.color = 坏 ? '#8f2a20' : '#6b5b45' }
  }
  function 关闭() {
    var 罩0 = 罩();
    if (罩0 && 罩0.parentNode) 罩0.parentNode.removeChild(罩0);
    会话 = null;
  }
  function 有当前() {
    if (!会话) return false;
    var 配置 = 会话.配置 || {};
    if (配置.有当前 !== undefined) return !!配置.有当前;
    var c = 配置.当前 || {};
    return !!(文(c.码) || 文(c.引用) || 文(c.文件));
  }
  function 当前命中(渠道, 值, 文件) {
    if (!会话) return false;
    var c = (会话.配置 && 会话.配置.当前) || {};
    if (渠道 === '卡内') {
      if (文(c.码) && 文(c.码).toUpperCase() === 文(值).toUpperCase()) return true;
      return !!文(c.文件) && !!文(文件) && 文(c.文件) === 文(文件);
    }
    if (渠道 === '角色库') return !!文(c.引用) && 文(c.引用).toLowerCase() === 文(值).toLowerCase();
    if (渠道 === '工程文件') return !!文(c.文件) && 文(c.文件) === 文(值);
    return false;
  }
  function 当前描述() {
    var c = (会话 && 会话.配置 && 会话.配置.当前) || null;
    if (!c) return '';
    if (文(c.引用)) return '角色库原片 · ' + (文(c.名) || 文(c.引用));
    if (文(c.码)) return '卡内素材 · ' + 文(c.码) + (文(c.名) ? (' · ' + 文(c.名)) : '');
    if (文(c.文件)) return '工程图片 · ' + 文(c.文件);
    return '';
  }
  function 行HTML(o) {
    var 当前 = !!o.当前;
    return '<button type="button" class="素材选择器-行" data-素材选="' + 逃(o.键) + '"' +
      (o.禁用 ? ' disabled aria-disabled="true"' : '') +
      ' style="display:flex;gap:8px;align-items:center;width:100%;text-align:left;margin:4px 0;padding:8px 10px;' +
      'border:1px solid ' + (当前 ? '#b5541c' : '#e4dacb') + ';border-radius:11px;background:' +
      (当前 ? '#fff3e8' : (o.禁用 ? '#f5f1ea' : '#fffdf8')) + ';cursor:' + (o.禁用 ? 'not-allowed' : 'pointer') + ';' +
      'font:inherit;color:#4a4034;opacity:' + (o.禁用 ? '0.7' : '1') + '">' +
      (o.缩略 ? '<span style="flex:none;width:40px;height:40px;border-radius:8px;overflow:hidden;background:#eee;display:grid;place-items:center">' + o.缩略 + '</span>' : '') +
      '<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">' +
      '<b style="font-size:13px;color:#4a4034;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + 逃(o.标题 || '') + '</b>' +
      '<span style="font-size:11px;color:#8a7a66;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + 逃(o.副标 || '') + '</span>' +
      '</span>' +
      (当前 ? '<em style="flex:none;font-style:normal;font-size:11px;color:#b5541c;border:1px solid #e0b48c;border-radius:999px;padding:1px 7px">当前</em>' : '') +
      '</button>';
  }
  function 缩略图(条) {
    if (!条 || !是图(条)) return '';
    var 址 = '';
    try { 址 = (typeof mediaSrc === 'function') ? mediaSrc(条.文件) : 条.文件; } catch (e) { 址 = 条.文件 }
    if (!址) return '';
    return '<img src="' + 逃(址) + '" alt="" style="width:100%;height:100%;object-fit:cover" onerror="this.style.display=\'none\'">';
  }
  function 画罩() {
    var d = 文档();
    if (!d) return;
    var 旧 = 罩();
    if (旧) 旧.remove();
    if (!会话) return;
    var 槽 = 会话.槽, 配置 = 会话.配置 || {};
    var 仅角色库 = 槽 === '视频' && 配置.仅角色库 === true;
    var 原 = 槽 === '视频' ? 原生候选() : [];
    var h = [];
    h.push('<div id="' + 罩ID + '" role="dialog" aria-modal="true" aria-label="' + 逃(配置.标题 || ('选择' + 槽 + '素材')) + '" ' +
      'style="position:fixed;inset:0;z-index:2147483000;background:rgba(40,30,20,.42);display:flex;align-items:center;justify-content:center;padding:18px">');
    h.push('<div style="width:min(680px,96vw);max-height:min(86vh,860px);overflow:auto;background:#fffaf2;border:1px solid #e4dacb;' +
      'border-radius:16px;box-shadow:0 18px 50px rgba(60,40,20,.28);padding:16px 18px;color:#4a4034">');
    h.push('<div style="display:flex;align-items:flex-start;gap:10px">' +
      '<div style="flex:1;min-width:0"><h3 style="margin:0 0 2px;font-size:16px">' + 逃(配置.标题 || ('选择' + 槽 + '素材')) + '</h3>' +
      '<div style="font-size:11px;color:#8a7a66;line-height:1.6">' +
      '这里只改调用方的引用字段；解绑只移引用，不删素材。删除素材请到素材库管理区。' + 问号(
        '同一套选取器：事件视频、卡封面 / 主图等入口都从这里选。' +
        '卡内媒体 manifest 单件 ≤20 MiB；角色库原片走 Ele 角色素材通道，单件 ≤96 MiB，导出时按 id 只带一份。' +
        '每个槽位只列合法类型：视频槽拒图片，封面槽拒视频。两条通道互斥，不会同时写代号和原片引用；' +
        '库归属（适用组合）原样保留，选取器不改它。') + '</div></div>' +
      '<button type="button" data-素材关="1" aria-label="关闭" style="flex:none;width:30px;height:30px;border-radius:8px;border:1px solid #e4dacb;background:#fff;cursor:pointer">×</button></div>');
    h.push('<div data-素材状态 role="status" style="min-height:18px;margin:8px 0;font-size:12px;color:#6b5b45">' + 逃(会话.状态 || '') + '</div>');
    var 当前话 = 当前描述();
    h.push('<div style="font-size:12px;color:#6b5b45;margin:0 0 10px;padding:7px 9px;border:1px dashed #e4dacb;border-radius:9px">' +
      '当前：' + (当前话 ? '“' + 逃(当前话) + '”' : '未绑定') + '</div>');

    /* 卡内媒体 */
    if (!仅角色库) {
      var 列0 = 卡内候选(槽);
      h.push('<div style="font-size:13px;font-weight:600;margin:10px 0 4px">卡内素材（manifest · ≤20 MiB）</div>');
      if (!清单()) {
        h.push('<div style="font-size:12px;color:#8a7a66;padding:6px 2px">卡内素材库还没读出来' +
          (会话.读错 ? '：' + 逃(会话.读错) : '，稍等一下或去素材库点「重新读」') + '。</div>');
      } else if (!列0.length) {
        h.push('<div style="font-size:12px;color:#8a7a66;padding:6px 2px">' +
          (槽 === '视频' ? '还没有可用的卡内视频（视频要先在素材库绑定词条才会随卡导出）。' : '还没有可用的卡内图片。') + '</div>');
      } else {
        for (var i = 0; i < 列0.length; i++) {
          var 条 = 列0[i];
          h.push(行HTML({
            键: '卡内:' + 码(条),
            标题: 码(条) + ' · ' + 条名(条),
            副标: 文(条.类别) + (条.体积 ? ' · ' + 大小(条.体积) : '') + ' · ' + (已绑(条) ? '已绑定' : '未绑定'),
            当前: 当前命中('卡内', 码(条), 条.文件),
            缩略: 缩略图(条)
          }));
        }
      }
      if (槽 === '视频' && 卡内未绑视频()) {
        h.push('<div style="font-size:11px;color:#b9770e;padding:2px">还有 ' + 卡内未绑视频() + ' 条卡内视频没绑定词条 —— 去素材库绑定后才会出现在这里，导出也才会带上。</div>');
      }
    }

    /* 角色库原片 */
    if (槽 === '视频') {
      h.push('<div style="font-size:13px;font-weight:600;margin:14px 0 4px">角色库原片（Ele 素材 · ≤96 MiB · 导出单份）</div>');
      if (原生读中 && !原.length) {
        h.push('<div style="font-size:12px;color:#8a7a66;padding:6px 2px">正在读取角色库视频…</div>');
      } else if (原生错) {
        h.push('<div style="font-size:12px;color:#8f2a20;padding:6px 2px">角色库视频没读到：' + 逃(原生错) + '</div>');
      } else if (!原.length) {
        h.push('<div style="font-size:12px;color:#8a7a66;padding:6px 2px">当前工程的角色库里还没有视频。</div>');
      } else {
        for (var j = 0; j < 原.length; j++) {
          var it = 原[j];
          h.push(行HTML({
            键: '角色库:' + it.引用,
            标题: it.名 || '角色库视频',
            副标: '原片 · ' + (it.体积 ? 大小(it.体积) : '') + ' · ' + (it.格式 || 'mp4'),
            当前: 当前命中('角色库', it.引用)
          }));
        }
      }
      h.push('<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">' +
        '<label style="font-size:12px;color:#4a4034;padding:7px 11px;border:1px solid #d9c8b2;border-radius:9px;background:#fff;cursor:pointer">' +
        '导入原片到角色库（≤96 MiB）<input type="file" accept="video/mp4,video/webm,.mp4,.webm" data-素材导入="原片" style="position:absolute;left:-9999px;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none"></label>' +
        '<span style="font-size:11px;color:#8a7a66">同一原片多个入口共用，导出按 id 只带一份。</span></div>');
    } else {
      h.push('<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px">' +
        '<label style="font-size:12px;color:#4a4034;padding:7px 11px;border:1px solid #d9c8b2;border-radius:9px;background:#fff;cursor:pointer">' +
        '导入新图片到工程（≤96 MiB）<input type="file" accept="image/*" data-素材导入="图片" style="position:absolute;left:-9999px;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none"></label>' +
        '<span style="font-size:11px;color:#8a7a66">导入后会走封面 / 主图的裁剪，和左栏主图同一条上传链。</span></div>');
    }

    h.push('<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px;padding-top:10px;border-top:1px solid #efe4d6">');
    if (有当前()) h.push('<button type="button" data-素材解绑="1" style="padding:8px 14px;border-radius:9px;border:1px solid #e3b1ab;background:#fff;color:#8f2a20;cursor:pointer">解绑（只移除引用）</button>');
    h.push('<button type="button" data-素材关="1" style="padding:8px 16px;border-radius:9px;border:1px solid #e4dacb;background:#fff;cursor:pointer">取消</button>');
    h.push('</div>');
    h.push('</div></div>');

    var 壳 = d.createElement('div');
    壳.innerHTML = h.join('');
    var 根节点 = 壳.firstChild;
    d.body.appendChild(根节点);
    根节点.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-素材关]')) { 关闭(); return }
      if (t.closest('[data-素材解绑]')) { 执行解绑(); return }
      var 行 = t.closest('[data-素材选]');
      if (行) {
        var 键 = 行.getAttribute('data-素材选') || '';
        if (键.indexOf('卡内:') === 0) {
          var 要码 = 键.slice(3).toUpperCase();
          var 清 = 规范(清单());
          var 条 = null;
          if (清 && Array.isArray(清.条目)) {
            for (var k = 0; k < 清.条目.length; k++) if (清.条目[k] && 文(清.条目[k].code).toUpperCase() === 要码) { 条 = 清.条目[k]; break }
          }
          if (!条) { 设状态('媒体库里已经找不到这条素材了', true); return }
          执行选({ 渠道: '卡内', 条: 条, 码: 码(条), 文件: 条.文件, 名: 条名(条), 类别: 条.类别, 体积: Number(条.体积) || 0 });
          return;
        }
        if (键.indexOf('角色库:') === 0) {
          var 引 = 键.slice(4);
          var 项 = null;
          for (var m = 0; m < 原.length; m++) if (文(原[m].引用).toLowerCase() === 引.toLowerCase()) { 项 = 原[m]; break }
          if (!项) { 设状态('角色库里已经找不到这段原片了', true); return }
          执行选({ 渠道: '角色库', 引用: 项.引用, 格式: 项.格式, 名: 项.名, 体积: 项.体积 });
          return;
        }
      }
    });
    根节点.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var 类 = t.getAttribute('data-素材导入');
      if (类 === '原片') { 导入原片(t); return }
      if (类 === '图片') { 导入图片(t); return }
    });
  }

  /* ---------- 打开 ---------- */
  function 打开(配置) {
    配置 = 配置 || {};
    关闭();
    会话 = {
      配置: 配置,
      槽: 配置.槽 === '图片' ? '图片' : '视频',
      读错: '',
      状态: ''
    };
    /* manifest 没读出来就先读一次；读不到保持提示，不无限重试 */
    if (!(会话.槽 === '视频' && 配置.仅角色库 === true) && !清单() && typeof 根.媒体库读 === 'function') {
      try {
        根.媒体库读(function () {
          if (!会话) return;
          var r = 根.媒体库 && 根.媒体库.读错;
          会话.读错 = r ? String(r) : '';
          画罩();
        });
      } catch (e) { 会话.读错 = String((e && e.message) || e) }
    }
    画罩();
    if (会话 && 会话.槽 === '视频') {
      var 工程 = '';
      try { 工程 = 根.STORE && 根.STORE.project || '' } catch (e) {}
      读原生(!!工程 && 原生工程 !== 工程);
    }
    return true;
  }

  var PUBLIC = {
    打开: 打开, 关闭: 关闭, 列: 列, 校验: 校验,
    卡内候选: 卡内候选, 原生候选: 原生候选, 读原生: 读原生,
    是图: 是图, 是视: 是视, 原片id: 原片id, 原片格式: 原片格式,
    卡内上限: 卡内上限, 原片上限: 原片上限
  };
  根.素材选择器 = PUBLIC;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
