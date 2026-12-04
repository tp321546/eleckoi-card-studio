/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项；迁入 prototype/体检注册表.js 前守卫测试放行。 */
/* ============================================================
   节点视频.js · 导图「事件视频」（2026-11-23）
   ------------------------------------------------------------
   作者在第四步「剧情与开场 → 剧情导图」选中真实事件，就地选一段素材库视频。
   触发由前端按**真实节点 id** 判定：AI 把剧情推进到这个事件（【界面】里的 节点
   或剧情桥的当前节点）才播，不扫正文关键词，避免「提到视频名就误触」。

    数据只存节点自己的 n.视频演出：
     { 名, 码, 引用, 格式, 时机:'进入节点'|'首轮玩家发言后', 自动:true, 声音:false, 铺满:true, 一次性:true, 说明, 用途?:'片头', 片头设置?:{...} }
     用途 是可选的片头语义；空值不写键，旧节点保持原样。
     片头设置 仅 用途='片头' 时写入：{入场, 渐变毫秒, 手机适配, 跳过, 片尾}，缺省各取首项。
     新选片头默认「首轮玩家发言后」；普通视频与旧节点缺时机时按「进入节点」，合法自选时机在重选/重存时保留。
     码 = 卡内媒体 manifest 的代号（≤20MB 老通道）；引用 = Ele 角色素材原片
    （asset://UUID，≤96MB），导出时按同一 id 只带一份进前端 assets/op/。
     Galgame 可另设 桌面原片:{引用, 格式}；缺省时两端使用默认片源。
    随导图进 storymap.json / graph.json 的节点字段；导出链原样透传。
    普通卡、galgame、战斗包共用这条数据；播放器各自在自己的前端里实现：
      · galgame：galgame前端项目/页面/index.html 的 放节点视频演出()
      · 普通卡总页：frontend/总页/节点视频.js
      · 自动战斗页（宝可梦/修仙/通用）：同用 frontend/总页/节点视频.js；
        战斗进行中不弹，战后剧情刷新到当前节点再播
      · 首胜 OP 仍是宝可梦独立配置，只在剧情导图右栏作为「首次战斗胜利」事件预设备用
    ============================================================ */
(function (根) {
  'use strict';

  function 文(x) { return String(x == null ? '' : x).trim() }
  function 对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x) }
  function 逃(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : (c === '"' ? '&quot;' : '&#39;')));
    });
  }
  function 问号(s) { return (typeof 问 === 'function') ? 问(s) : '' }

  function 素() { try { return (根 && 根.演出素材) ? 根.演出素材 : null } catch (e) { return null } }
  function 清() { var S = 素(); try { return S && S.清单 ? S.清单() : null } catch (e) { return null } }

  /** asset://UUID 的 UUID 部分（不合法返回空） */
  var 原片引用形 = /^asset:\/\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
  function 原片id(引用) {
    var m = 原片引用形.exec(文(引用));
    return m ? m[1].toLowerCase() : '';
  }
  function 原片格式(x) {
    var s = 文(x).toLowerCase();
    if (/webm/.test(s)) return 'webm';
    if (/mp4/.test(s)) return 'mp4';
    return '';
  }
  function 规整桌面原片(原片) {
    var id = 原片id(原片?.引用);
    return id ? { 引用: 'asset://' + id, 格式: 原片格式(原片.格式 || 原片.mime || 原片.mimeType) || 'mp4' } : null;
  }
  var 片头入场项 = ['柔白渐入', '淡入', '直接显示'];
  var 片头手机适配项 = ['铺满', '完整显示'];
  var 片头跳过项 = ['连点两次', '禁止跳过', '单点跳过'];
  var 片头片尾项 = ['点击进入', '自动进入'];
  var 视频时机项 = ['进入节点', '首轮玩家发言后'];
  function 首选(值, 项) { return 项.indexOf(值) >= 0 ? 值 : 项[0] }
  function 规整片头设置(s) {
    s = 对象(s) ? s : {};
    var 毫秒 = Number(s.渐变毫秒);
    if (文(s.渐变毫秒) === '' || !isFinite(毫秒) || 毫秒 < 0) 毫秒 = 500;
    return {
      入场: 首选(s.入场, 片头入场项),
      渐变毫秒: Math.round(毫秒),
      手机适配: 首选(s.手机适配, 片头手机适配项),
      跳过: 首选(s.跳过, 片头跳过项),
      片尾: 首选(s.片尾, 片头片尾项)
    };
  }
  function 规整(v) {
    if (!对象(v)) return null;
    var 名 = 文(v.名), 码 = 文(v.码).toUpperCase();
    var 引用 = 原片id(v.引用) ? ('asset://' + 原片id(v.引用)) : '';
    var 格式 = 引用 ? (原片格式(v.格式 || v.mime || v.mimeType) || 'mp4') : 原片格式(v.格式 || v.mime);
    if (引用) 码 = '';
    if (!名 && !码 && !引用) return null;
    var 用途 = 文(v.用途);
    var 出 = {
      名: 名,
      码: 码,
      引用: 引用,
      格式: 格式,
      /* 旧卡没有新时机字段时仍按原来的「进入节点」播放；新选片头由写()给默认值。
         合法自选的 时机 原样保留，避免替换素材/重存时把作者选择重置。 */
      时机: 视频时机项.indexOf(v.时机) >= 0 ? v.时机 : '进入节点',
      自动: v.自动 !== false,
      声音: v.声音 === true,
      铺满: v.铺满 !== false,
      一次性: v.一次性 !== false,
      说明: 文(v.说明)
    };
    /* 可选的片头语义与细项：本地回填、再保存、导出规整时都原样保留有效字段。
       规范键是 片头设置；旧片段可能写成 片头，读入时兼容，写出时统一为 片头设置。 */
    if (用途) 出.用途 = 用途;
    if (用途 === '片头') 出.片头设置 = 规整片头设置(v.片头设置 || v.片头);
    var 桌面 = 规整桌面原片(v.桌面原片);
    if (桌面) 出.桌面原片 = 桌面;
    return 出;
  }
  function 有(n) { return !!规整(n && n.视频演出) }
  function 显示名(n) {
    var v = 规整(n && n.视频演出);
    if (!v) return '';
    var 位置 = v.时机 === '首轮玩家发言后' ? '首轮玩家发言后' : '进入事件时';
    return (v.名 || v.码 || (v.引用 ? '角色库视频' : '')) + ' · ' +
      (v.用途 === '片头' ? '片头 · ' : '') + 位置 + (v.自动 ? '自动播' : '点击播') + (v.一次性 ? '（一次）' : '（每次进入）');
  }

  /** 当前事件下可选的「已绑定视频」——复用演出素材的候选/校验，不另写一套媒体口径 */
  function 候选() {
    var S = 素();
    if (!S || typeof S.候选 !== 'function') return [];
    try { return S.候选(清(), '视频') || [] } catch (e) { return [] }
  }
  function 找条(码) {
    var 要 = 文(码).toUpperCase();
    if (!要) return null;
    var 列 = 候选();
    for (var i = 0; i < 列.length; i++) if (String(列[i] && 列[i].code || '').toUpperCase() === 要) return 列[i];
    return null;
  }
  function 条名(条) { var S = 素(); try { return S && typeof S.取值 === 'function' ? S.取值(条) : (条 && 条.名称 || '') } catch (e) { return 条 && 条.名称 || '' } }

  /* ============================================================
     原生原片候选（Ele 角色素材库，96 MiB 通道）
     ------------------------------------------------------------
     不动卡内媒体 manifest（20MB/200MB 原样）；这里只读 /api/asset-videos，
     列出当前工程角色库里的 MP4/WebM。选中后节点只存 引用 + 格式，不存文件名 /
     本机路径。素材已存在就直接复用，不重复导入。
     ============================================================ */
  var 原生列 = null, 原生读取 = null;
  function 工程身份() {
    return JSON.stringify([根.STORE?.project, 根.STORE?.vault]);
  }
  function 原生候选() {
    return 原生读取?.工程 === 工程身份() && Array.isArray(原生列) ? 原生列.slice() : [];
  }
  function 找原生(引用) {
    var 要 = 原片id(引用);
    if (!要) return null;
    var 列 = 原生候选();
    for (var i = 0; i < 列.length; i++) if (原片id(列[i] && 列[i].引用) === 要) return 列[i];
    return null;
  }
  function 读原生(重来) {
    if (typeof fetch !== 'function') return;
    try { if (!(根.STORE && 根.STORE.live)) return; } catch (e) { return }
    var 工程 = 工程身份();
    if (!重来 && 原生读取?.工程 === 工程) return;
    var 本次 = { 工程: 工程 };
    原生读取 = 本次;
    原生列 = null;
    Promise.resolve().then(function () { return fetch('/api/asset-videos', { cache: 'no-store' }) })
      .then(function (r) { return r.json() })
      .then(function (数据) {
        if (!数据 || !数据.ok || !Array.isArray(数据.items)) throw new Error((数据 && 数据.error) || '角色素材库不可用');
        if (原生读取 !== 本次 || 工程身份() !== 工程) return;
        原生列 = 数据.items.map(function (it) {
          var id = 原片id('asset://' + 文(it && it.id));
          return { 引用: id ? ('asset://' + id) : '', 名: 文(it && it.name), 体积: Number(it && it.size) || 0,
            格式: 原片格式(it && it.mimeType) || 'mp4' };
        }).filter(function (x) { return !!x.引用 });
      })
      .catch(function () { /* 列表未取得时不能判定原片不存在。 */ })
      .then(function () { if (原生读取 === 本次 && 工程身份() === 工程) 重画(); });
  }

  function 当前() {
    try {
      if (typeof STORY === 'undefined' || !STORY || !STORY.选中 || !STORY.图) return null;
      var 列 = STORY.图.节点 || [];
      for (var i = 0; i < 列.length; i++) if (列[i] && 列[i].id === STORY.选中) return 列[i];
    } catch (e) {}
    return null;
  }
  function 板块(n) {
    try { if (typeof 节点板块 === 'function') return String(节点板块(n) || ''); } catch (e) {}
    return '';
  }
  function 支持桌面原片() { return 根.STORY?.图?.模式 === 'galgame' }
  function 存() { try { if (typeof 存导图 === 'function') 存导图() } catch (e) {} }
  function 重画() { try { if (typeof renderStorymap === 'function') renderStorymap() } catch (e) {} }

  function 预览(v, 标题) {
    标题 = 标题 || '预览原片';
    if (v.引用) {
      var id = 原片id(v.引用);
      if (!id) return '';
      var 址 = '';
      try {
        if (根.STORE && 根.STORE.project != null && 根.STORE.vault != null) {
          址 = '/api/role-assets?project=' + encodeURIComponent(根.STORE.project) +
            '&vault=' + encodeURIComponent(根.STORE.vault) + '&preview=' + id;
        }
      } catch (e) {}
      if (!址) return '<span class="dim" style="font-size:var(--fs-xs)">角色库原片 · 导出时带入</span>';
      return '<a class="run-btn ghost" href="' + 逃(址) + '" target="_blank" rel="noopener" title="在浏览器里打开角色库原片核对">' + 逃(标题) + '</a>';
    }
    var 条 = 找条(v.码);
    if (!条) return '';
    var S = 素(), p = S && typeof S.预览 === 'function' ? S.预览(条) : null;
    if (!p || !p.源) return '';
    var 地址 = (typeof mediaSrc === 'function') ? mediaSrc(p.源) : p.源;
    return '<video class="st-nv-preview" aria-label="' + 逃(标题) + '" src="' + 逃(地址) + '" controls preload="metadata" playsinline ' +
      'style="height:64px;max-width:20em;border-radius:10px;border:1px solid var(--line);vertical-align:middle"></video>';
  }

  function 兆(bytes) {
    var n = Number(bytes) || 0;
    if (!n) return '';
    return (n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1) + ' MB';
  }
  function 空演出() { return { 名: '', 码: '', 引用: '', 格式: '', 时机: '进入节点', 自动: true, 声音: false, 铺满: true, 一次性: true, 说明: '' } }

  function 视频用途行(v, n) {
    v = 对象(v) ? v : {};
    var 是片头 = v.用途 === '片头';
    var 时机 = 视频时机项.indexOf(v.时机) >= 0 ? v.时机 : (是片头 ? '首轮玩家发言后' : '进入节点');
    var 设置 = 规整片头设置(v.片头设置 || v.片头);
    var 选项 = function (键, 项, 当前) {
      return '<select data-nvi="' + 逃(键) + '">' + 项.map(function (x) {
        return '<option value="' + 逃(x) + '"' + (x === 当前 ? ' selected' : '') + '>' + 逃(x) + '</option>';
      }).join('') + '</select>';
    };
    var 标题 = 逃((n && (n.标题 || n.id)) || '这个事件');
    var h = '<div class="st-kv"><span>视频用途</span><b><select data-nvi="用途">' +
      '<option value=""' + (!是片头 ? ' selected' : '') + '>普通视频</option>' +
      '<option value="片头"' + (是片头 ? ' selected' : '') + '>片头 OP</option>' +
      '</select></b></div>';
    h += '<div class="st-kv"><span>时机</span><b>' + 选项('时机', 视频时机项, 时机) + '</b></div>';
    h += '<div data-nv-op' + (是片头 ? '' : ' hidden') + '>' +
      '<div class="st-li" style="border:1px solid var(--line);border-radius:10px;padding:8px">' +
        '<div class="st-help"><b>位置：</b>' + (时机 === '进入节点'
          ? '进入导图当前选中的「' + 标题 + '」时。'
          : '首轮玩家发言之后。') +
          (时机 === '进入节点'
            ? '节点可在导图任意选择；若这里绑定的是开场节点，就在开局处播放。'
            : '要改为节点播放，选「进入节点」后在导图中选目标节点即可；绑定开场节点即开局处播放。') +
        '</div>' +
        '<div class="st-li"><b>片头设置</b> <span class="dim" style="font-size:var(--fs-xs)">仅片头使用，下列默认均为首项</span></div>' +
        '<div class="st-kv"><span>入场</span><b>' + 选项('片头.入场', 片头入场项, 设置.入场) + ' <span class="dim" style="font-size:var(--fs-xs)">默认 柔白渐入</span></b></div>' +
        '<div class="st-kv"><span>渐变毫秒</span><b><input class="st-in" type="number" min="0" step="50" data-nvi="片头.渐变毫秒" value="' + 设置.渐变毫秒 + '" style="width:7em"> <span class="dim" style="font-size:var(--fs-xs)">默认 500</span></b></div>' +
        '<div class="st-kv"><span>手机适配</span><b>' + 选项('片头.手机适配', 片头手机适配项, 设置.手机适配) + ' <span class="dim" style="font-size:var(--fs-xs)">默认 铺满</span></b></div>' +
        '<div class="st-kv"><span>跳过方式</span><b>' + 选项('片头.跳过', 片头跳过项, 设置.跳过) + ' <span class="dim" style="font-size:var(--fs-xs)">默认 连点两次</span></b></div>' +
        '<div class="st-kv"><span>片尾进入</span><b>' + 选项('片头.片尾', 片头片尾项, 设置.片尾) + ' <span class="dim" style="font-size:var(--fs-xs)">默认 点击进入</span></b></div>' +
      '</div></div>' +
      '<div class="st-help">普通视频默认进入节点播放；新片头默认在首轮玩家发言后播放，也可自行选择时机。</div>';
    return h;
  }

  function 当前选择(v) {
    if (!v) return null;
    if (v.引用) {
      var 原 = 找原生(v.引用);
      return { 渠道: '角色库', 引用: v.引用, 格式: v.格式 || (原 && 原.格式) || 'mp4',
        名: (原 && 原.名) || v.名 || '角色库视频', 体积: 原 ? 原.体积 : 0 };
    }
    if (v.码) {
      var 条 = 找条(v.码);
      return { 渠道: '卡内', 码: v.码, 文件: 条 ? 条.文件 : '', 名: v.名 || (条 ? 条名(条) : v.码),
        类别: 条 ? 条.类别 : '视频', 体积: 条 ? (Number(条.体积) || 0) : 0, 条: 条 };
    }
    return null;
  }
  /* 事件视频统一走共用素材选取器：卡内 manifest（≤20MB，需已绑定）或角色库原片（≤96MB）。
     选取器只把结果交回这里写 n.视频演出；解绑只清引用，不删素材。 */
  function 打开选视频(n, 桌面) {
    var v = 规整(n.视频演出);
    if (桌面 && (!支持桌面原片() || !v)) return;
    v = v || 空演出();
    var 现 = 当前选择(桌面 ? v.桌面原片 : v);
    var 工程 = 工程身份();
    function 确认归属() {
      if (工程身份() !== 工程 || 当前() !== n) throw new Error('当前工程或节点已切换，请重新打开选择器。');
    }
    if (typeof 素材选择器 === 'undefined' || !素材选择器 || typeof 素材选择器.打开 !== 'function') {
      try { if (typeof 说一句 === 'function') 说一句('素材选取器没加载 —— 刷新工作台再试'); } catch (e) {}
      return;
    }
    素材选择器.打开({
      标题: 桌面 ? '事件视频 · 选择桌面原片' : '事件视频 · 选择素材',
      槽: '视频',
      当前: 现,
      有当前: 桌面 ? !!v.桌面原片 : !!(v.码 || v.引用 || v.名),
      仅角色库: 桌面 === true,
      on选: function (sel) {
        确认归属();
        var 新 = 规整(n.视频演出) || 空演出();
        if (桌面) {
          var 原片 = sel.渠道 === '角色库' && 规整桌面原片(sel);
          if (!原片) throw new Error('请选择有效的角色库视频原片。');
          新.桌面原片 = 原片;
        } else if (sel.渠道 === '角色库') {
          新.引用 = String(sel.引用 || ''); 新.格式 = sel.格式 || 'mp4'; 新.码 = ''; 新.名 = sel.名 || 新.名 || '';
        } else {
          var 码0 = String(sel.码 || '').toUpperCase();
          var 条 = 找条(码0);
          新.码 = 条 ? String(条.code || '').toUpperCase() : 码0;
          新.引用 = ''; 新.格式 = '';
          新.名 = sel.名 || (条 ? 条名(条) : '');
        }
        /* 更换素材只换来源，不重置作者已选的片头时机和演出设置。 */
        n.视频演出 = (新.码 || 新.引用 || 新.名) ? 新 : null;
        存(); 重画();
        if (sel.渠道 === '角色库') 读原生(true);
      },
      on解绑: function () { 确认归属(); 解绑(n, 桌面); }
    });
  }
  function 解绑(n, 桌面) {
    if (桌面) {
      var v = 规整(n.视频演出);
      if (!v) return;
      delete v.桌面原片;
      n.视频演出 = v;
    } else n.视频演出 = null;
    存(); 重画();
  }
  function 桌面原片栏(v) {
    var 原片 = v?.桌面原片;
    var 已选 = 当前选择(原片);
    return '<div class="st-kv"><span>桌面原片</span><b style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
      (已选
        ? '<span>' + 逃(已选.名) + '</span>' + 预览(原片, '预览桌面原片')
        : '<span class="dim">桌面沿用默认片源</span>') +
      '</b></div><div class="st-acts">' +
      '<button type="button" class="run-btn ghost" data-nva="选择桌面原片">' + (已选 ? '更换桌面原片…' : '选择桌面原片…') + '</button>' +
      (已选 ? '<button type="button" class="run-btn ghost" data-nva="解绑桌面原片">恢复使用默认片源</button>' : '') +
      '</div>';
  }
  function 画(n) {
    if (!n) return '';
    var 板 = 板块(n);
    if (板 === '概念' || 板 === '人物' || 板 === '实体') return '';
    读原生();
    var v = 规整(n.视频演出) || null;
    var 分端 = 支持桌面原片();
    var 名 = v ? (v.名 || v.码 || (v.引用 ? '角色库视频' : '')) : '';
    var 通道 = v ? (v.引用 ? '角色库原片（≤96MB · 导出单份）' : (v.码 ? '卡内素材（manifest · ≤20MB）' : '未绑定素材代号')) : '';
    var 勾 = function (键, 标, 说明) {
      return '<label class="st-li" style="display:inline-flex;gap:6px;align-items:center">' +
        '<input type="checkbox" data-nvi="' + 键 + '"' + (v && v[键] ? ' checked' : '') + '> ' + 逃(标) +
        (说明 ? '<span class="dim" style="font-size:var(--fs-xs)">（' + 逃(说明) + '）</span>' : '') + '</label>';
    };
    return '<div class="st-card st2-props st-node-video" data-node-video="1">' +
      '<div class="st-card-h">事件视频 · 按用途与时机播放' +
      问号('选一段卡内素材或角色库原片；只有剧情真正推进到这个事件（节点 id 命中）才播，不扫正文关键词。' +
        '普通视频默认进入节点时播放；片头 OP 默认首轮玩家发言后，并可设置入场、渐变、手机适配、跳过与片尾。' +
        (分端 ? '默认片源供手机播放。可另选桌面原片，以完整比例播放。' : '') +
        '角色库原片走 Ele 角色素材通道（单件 ≤96MB），同一原片多个节点共用；导出时按 id 只带一份进 PNG，' +
        '不进 20MB 卡内媒体清单。自动静音开始；移动端不强制全屏、禁用原生全屏按钮；播放结束自动收起；' +
        '默认一次性，刷新/重进同一事件不重播。选取器和封面 / 其它可复用素材入口是同一套；解绑只移除这里的引用，不删素材。') +
      '</div>' +
      '<div class="st-kv"><span>' + (分端 ? '默认片源' : '当前视频') + '</span><b style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        (v
          ? '<span style="font-size:var(--fs-mid)">' + 逃(名) + '</span>' +
            '<span class="dim" style="font-size:var(--fs-xs)">' + 逃(通道) + '</span>' + 预览(v, 分端 ? '预览默认片源' : '')
          : '<span class="dim">未绑定</span>') +
      '</b></div>' +
      '<div class="st-acts">' +
        '<button class="run-btn ghost" data-nva="选择视频">' + (分端
          ? (v ? '更换默认片源…' : '选择默认片源…') : (v ? '更换视频…' : '选择视频…')) + '</button>' +
        (v ? '<button class="run-btn ghost" data-nva="解绑视频">' +
          (v.桌面原片 ? '移除事件视频的两端绑定' : '解绑（只移除引用）') + '</button>' : '') +
      '</div>' +
      (分端 && v ? 桌面原片栏(v) : '') +
      '<div class="st-li dim">播放位置：<b>' + (v && v.时机 === '首轮玩家发言后'
        ? '首轮玩家发言后'
        : '进入「' + 逃(n.标题 || n.id || '这个事件') + '」时') + '</b>（程序按节点判定，不看关键词）。素材要在库里删除，请去「素材库」管理区；这里不删素材。</div>' +
      '<div class="st-li" style="display:flex;gap:12px;flex-wrap:wrap">' +
        勾('自动', '自动开始') + 勾('声音', '带声音') + 勾('铺满', '铺满屏幕') + 勾('一次性', '只播一次') +
      '</div>' +
      '<div class="st-kv"><span>说明</span><b><input class="st-in" data-nvi="说明" value="' + 逃(v ? v.说明 : '') + '" placeholder="例：开场 OP / 回忆闪回" style="width:100%;min-width:12em"></b></div>' +
      (v ? 视频用途行(v, n) : '') +
      '</div>';
  }

  function 写(n, 键, 值) {
    if (!n) return false;
    var v = 规整(n.视频演出) || 空演出();
    键 = String(键 || '');
    if (键 === '码') {
      var 裸 = 文(值);
      var id = 原片id(裸);
      if (id) {
        var 原 = 找原生('asset://' + id);
        v.引用 = 'asset://' + id;
        v.格式 = (原 && 原.格式) || 'mp4';
        v.码 = '';
        v.名 = (原 && 原.名) || v.名 || '';
      } else {
        var 码 = 裸.toUpperCase();
        var 条 = 找条(码);
        v.码 = 条 ? String(条.code || '').toUpperCase() : 码;
        v.引用 = '';
        v.格式 = '';
        v.名 = 条 ? 条名(条) : '';
      }
    } else if (键 === '自动' || 键 === '声音' || 键 === '铺满' || 键 === '一次性') {
      v[键] = !!值;
    } else if (键 === '用途') {
      if (值 === '片头') {
        if (v.用途 !== '片头') v.时机 = '首轮玩家发言后';
        v.用途 = '片头';
        v.片头设置 = 规整片头设置(v.片头设置 || v.片头);
      } else {
        if (v.用途 === '片头') v.时机 = '进入节点';
        delete v.用途;
        delete v.片头设置;
      }
      delete v.片头;
    } else if (键 === '时机') {
      if (视频时机项.indexOf(值) < 0) return false;
      v.时机 = 值;
    } else if (键.indexOf('片头.') === 0 || 键.indexOf('片头设置.') === 0) {
      if (v.用途 !== '片头') return false;
      var 子键 = 键.indexOf('片头.') === 0 ? 键.slice('片头.'.length) : 键.slice('片头设置.'.length);
      if (['入场', '渐变毫秒', '手机适配', '跳过', '片尾'].indexOf(子键) < 0) return false;
      var 设置 = 规整片头设置(v.片头设置 || v.片头);
      设置[子键] = 值;
      v.片头设置 = 规整片头设置(设置);
      delete v.片头;
    } else if (键 === '说明') {
      v.说明 = 文(值);
    } else return false;
    n.视频演出 = (v.码 || v.引用 || v.名) ? v : null;
    return true;
  }

  /* 就地导入原片：走 Ele 角色素材 96MiB 通道（与首胜 OP 同一个 /api/asset-videos），
     成功后就地写进当前节点的 引用，不碰卡内媒体 manifest。 */
  function 导入原片(input) {
    var file = input && input.files && input.files[0];
    if (!file) return Promise.resolve(false);
    var 状态 = '';
    try { 状态 = input.closest('[data-node-video]')?.querySelector('[data-nvi-native-status]') || null; } catch (e) {}
    var 报 = function (话) { if (状态) 状态.textContent = 话 || ''; };
    var mime = /\.webm$/i.test(file.name) ? 'video/webm' : (/\.mp4$/i.test(file.name) ? 'video/mp4' : '');
    if (!mime) { 报('请选择 MP4 或 WebM'); input.value = ''; return Promise.resolve(false); }
    if (file.size > 96 * 1024 * 1024) { 报('请选择 96 MiB 以内的视频'); input.value = ''; return Promise.resolve(false); }
    input.disabled = true; 报('正在导入 ' + file.name + '…');
    var 项目 = '';
    try { 项目 = 根.STORE && 根.STORE.project || ''; } catch (e) {}
    return new Promise(function (好, 坏) {
      var reader = new FileReader();
      reader.onerror = function () { 坏(reader.error || new Error('读不到文件')) };
      reader.onload = function () { 好(String(reader.result).replace(/^data:[^,]+,/, 'data:' + mime + ';base64,')) };
      reader.readAsDataURL(file);
    }).then(function (dataUrl) {
      if (!项目) throw new Error('工作台还没连上工程');
      return fetch('/api/asset-videos', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project: 项目, name: file.name, dataUrl: dataUrl }) })
        .then(function (r) { return r.json() })
        .then(function (数据) {
          if (!数据 || !数据.ok) throw new Error((数据 && 数据.error) || '视频导入失败');
          var it = 数据.item || {};
          var id = 原片id('asset://' + 文(it.id));
          if (!id) throw new Error('导入回执缺少视频编号');
          var 引用 = 'asset://' + id;
          var n = 当前();
          if (!n) throw new Error('请先在导图里选中一个节点');
          var v = 规整(n.视频演出) || 空演出();
          v.引用 = 引用; v.格式 = 原片格式(it.mimeType) || 原片格式(mime) || 'mp4';
          v.码 = ''; v.名 = 文(it.name) || file.name;
          /* 导入只换来源，不重置作者已选的片头时机和演出设置。 */
          n.视频演出 = v;
          存(); 重画();
          读原生(true);
          报('已导入并选中：' + v.名);
          return true;
        });
    }).catch(function (e) { 报('导入失败：' + ((e && e.message) || e)); return false })
      .then(function (果) { input.disabled = false; input.value = ''; return 果 });
  }

  function 点(命, el, n) {
    if (命 === '选择视频') { 打开选视频(n); return true; }
    if (命 === '选择桌面原片') { 打开选视频(n, true); return true; }
    if (命 === '解绑视频' || 命 === '解绑桌面原片') { 解绑(n, 命 === '解绑桌面原片'); return true; }
    return false;
  }

  /* 首次战斗胜利：不是独立「首胜 OP」表单，而是剧情事件面板里的预设。
     渲染/保存仍复用 战斗模组页 的同一份首胜配置与素材库，不另造播放器。 */
  function 首胜预设画() {
    try {
      var V = 根.战斗模组页;
      return V && typeof V.宝可梦首胜预设HTML === 'function' ? V.宝可梦首胜预设HTML() : '';
    } catch (e) { return '' }
  }
  function 首胜预设挂接() {
    try {
      var V = 根.战斗模组页;
      if (!V || typeof V.挂接宝可梦首胜预设 !== 'function') return;
      var 区 = document.querySelector('#story .st-side') || document.querySelector('.st2-sidewrap .st-side');
      if (区) V.挂接宝可梦首胜预设(区);
    } catch (e) {}
  }

  function 体检项(图, 媒清) {
    var 出 = [];
    if (!图 || !Array.isArray(图.节点)) return 出;
    /* 媒体库还没读出来 → 一条都不报（和 演出素材.体检 同一判据，别把「还没读」当「全没登记」） */
    if (媒清 === null || 媒清 === undefined) return 出;
    var S = 素();
    (图.节点 || []).forEach(function (n) {
      if (!n) return;
      var 原 = n.视频演出;
      if (原 == null) return;
      var v = 规整(原);
      var 头 = '节点「' + 文(n.标题 || n.id) + '」的事件视频';
      if (!v) { 出.push({ 级别: '黄', 来源: '节点视频', 节点: n.id, 话: 头 + '是空的 —— 选一段视频或删掉' }); return }
      var 有原片清单 = 原生读取?.工程 === 工程身份() && 原生列 !== null;
      if (原.桌面原片 != null && (!v.桌面原片 || (有原片清单 && !找原生(v.桌面原片.引用)))) {
        出.push({ 级别: '黄', 来源: '节点视频', 节点: n.id, 话: 头 + '的桌面原片无效或不在当前工程 —— 重新选择或恢复使用默认片源' });
      }
      if (v.引用) {
        /* 原生原片：只校验引用形状；角色库列表读到后，列表里没有就提醒重选一次。 */
        if (!原片id(v.引用)) { 出.push({ 级别: '黄', 来源: '节点视频', 节点: n.id, 话: 头 + '的原片引用不完整 —— 从下拉里重选一次' }); return }
        if (有原片清单 && !找原生(v.引用)) 出.push({ 级别: '黄', 来源: '节点视频', 节点: n.id, 话: 头 + '引用的角色库原片已经不在当前工程 —— 重新导入或换一段' });
        return;
      }
      if (!v.码) { 出.push({ 级别: '黄', 来源: '节点视频', 节点: n.id, 话: 头 + '只写了名字「' + v.名 + '」，没有素材代号 —— 从下拉里重选一次' }); return }
      if (!S || typeof S.校验 !== 'function') return;
      var 判 = S.校验('视频', 媒清, v.码);
      if (!判 || !判.ok) 出.push({ 级别: '红', 来源: '节点视频', 节点: n.id, 话: 头 + '：' + ((判 && 判.错误) || '素材校验失败') });
    });
    return 出;
  }

  function 前端数据(图) {
    if (!图 || !Array.isArray(图.节点)) return [];
    return 图.节点.filter(function (n) { return n && 对象(n) }).map(function (n) {
      return { id: n.id, 标题: n.标题 || '', 视频演出: 规整(n.视频演出) };
    }).filter(function (x) { return !!x.视频演出 });
  }

  var API = { 规整: 规整, 有: 有, 显示名: 显示名, 候选: 候选, 原生候选: 原生候选, 画: 画, 写: 写, 点: 点,
    体检项: 体检项, 前端数据: 前端数据, 原片id: 原片id, 原片格式: 原片格式, 读原生: 读原生,
    首胜预设画: 首胜预设画, 首胜预设挂接: 首胜预设挂接 };
  try { if (typeof window !== 'undefined') window.节点视频 = API } catch (e) {}

  /* 事件：只在有选中真实节点时写；写完存导图并重画（与变量演出同一节奏） */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('change', function (ev) {
      var 文件 = ev.target && ev.target.closest ? ev.target.closest('[data-nvi-native-file]') : null;
      if (文件) { if (当前()) { try { ev.stopPropagation() } catch (e) {} 导入原片(文件); } return; }
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-nvi]') : null;
      if (!t) return;
      var n = 当前();
      if (!n) return;
      var 键 = t.getAttribute('data-nvi');
      var 值 = t.type === 'checkbox' ? !!t.checked : t.value;
      if (写(n, 键, 值)) { try { ev.stopPropagation() } catch (e) {} 存(); 重画(); }
    }, true);
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-nva]') : null;
      if (!t) return;
      var n = 当前();
      if (!n) return;
      if (点(t.getAttribute('data-nva'), t, n)) { try { ev.preventDefault(); ev.stopPropagation() } catch (e) {} }
    }, true);
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
