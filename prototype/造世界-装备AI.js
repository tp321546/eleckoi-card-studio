/* ============================================================
   造世界 · AI 造装备（Q72 · 2026-10-31）
   ------------------------------------------------------------
   作者原话（队列 Q72）：「一句话『按这个世界随机生成 5 件筑基期装备』
   → 候选列表（可勾）→ 选中入库」。

   这一层管四件**真事**，业务判断一样不做：
     ① **这个世界有什么** —— 调 `装备AI.世界清单(义, 库们)` 数白名单；
     ② **先探一眼地址** —— `GET /api/version`：这个页面到底是不是从工作室打开的（Q138）；
     ③ **问服务端** —— `POST /api/ai/random-gear`（服务端只回候选，不写盘）；
     ④ **把东西真写进卡** —— `装备AI.落地(候选们, 依赖, {勾})` 用的那 12 个依赖。

   提示词怎么写、候选怎么规整、五样怎么落、失败怎么回滚 —— 全在
   `prototype/装备AI.js` 里。这一层再判一遍就是第二份判据（改一处忘一处，
   两处慢慢漂开）。**唯一的例外是「连不上」**：那件事 `装备AI` 管不着
   （它不碰网络），而 `Failed to fetch` 一句话能把四种原因糊成一团，
   作者根本不知道该修哪儿 —— 所以 ② 和「五类人话」留在这里（Q138）。

   ---- 为什么单独一个文件（而不是留在造世界页里）----
   `造世界页.js` 有 2928 行的门禁预算（`_devcheck/世界文案.mjs:152` +
   `模块边界` 的 Q90/Q92 基线）。那笔预算存在的意思就是「新东西往模块层拆」，
   所以按 Q87~Q92 的老分工：**页面只装配，逻辑住模块**。页面里只剩
   两个转发函数（`取装备AI状态` / `设装备AI状态`），一个字节的实现都没有。

   ---- 状态只有一份 ----
   `GEARAI` 住在这里（模块级）。段层（`造世界-段.js` 的 `装备库段`）通过
   页面转发的 `取装备AI状态()` **只读**；写只经 `处理()`。
   段层自己存一份就等于两处状态，重画一次就漂开。

   ---- 事件怎么进来 ----
   `造世界-事件.js` 的两个委托（click / change）认出 `data-gearai` /
   `data-gearai-pick` 就调 `处理(容器, 钮, 值, 上下文)`。这一层**不挂监听**
   （挂第二个就是勾一下跳两次），也不从 `钮` 上读 `.checked/.value`
   （值由事件层递进来，门禁里没有真 DOM 也能喂）。
   ============================================================ */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 模(名) { return 根[名] || null }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }

  /* ============================================================
     一、状态
     ============================================================ */
  var GEARAI = null;

  /** 惰性初始化：`装备AI` 模块没载上就一直回 null（调用方照 null 处理） */
  function 取状态() {
    if (GEARAI) return GEARAI;
    var A = 模('装备AI');
    if (!A || typeof A.新状态 !== 'function') return null;
    GEARAI = A.新状态();
    return GEARAI;
  }

  function 设状态(新) { GEARAI = 新 || null; }

  /** 模块在不在 —— 要连 `落地` 一起看（只有面板没法入库） */
  function 装备AI在吗() {
    var A = 模('装备AI');
    return (A && typeof A.落地 === 'function') ? A : null;
  }

  /* ============================================================
     二、上下文（页面给的那几个出口，缺了也不许抛）
     ============================================================ */
  function 取重画(上下文, 容器) {
    if (上下文 && typeof 上下文.重画 === 'function') return 上下文.重画;
    return function () {
      var P = 模('造世界页');
      if (P && typeof P.渲染 === 'function' && 容器) P.渲染(容器);
    };
  }

  function 说(上下文, 话, 类) {
    if (上下文 && typeof 上下文.提示 === 'function') return 上下文.提示(话, 类);
  }

  function 取义(上下文) {
    if (上下文 && typeof 上下文.读 === 'function') return 上下文.读();
    var P = 模('造世界页');
    return (P && typeof P.读 === 'function') ? P.读() : null;
  }

  /* ============================================================
     三、只重画面板那一块
     ------------------------------------------------------------
     **整页重画会把勾选框和滚动位置一起重建** —— 勾一件跳回页首，作者以为点错了。
     所以有 `[data-gearai-host]` 就只换它的 innerHTML，没有才退回整页重画。
     ============================================================ */
  function 刷面板(上下文, 容器) {
    var 态 = 取状态();
    var A = 装备AI在吗();
    var 主 = null;
    var D = 根.document;
    if (D && typeof D.querySelector === 'function') {
      try { 主 = D.querySelector('[data-gearai-host="1"]'); } catch (e) { 主 = null }
    }
    if (主 && 态 && A && typeof A.面板 === 'function') {
      var h = '';
      try { h = A.面板(态) || ''; } catch (e) { h = '' }
      if (h) { 主.innerHTML = h; return }
    }
    取重画(上下文, 容器)();
  }

  /* ============================================================
     四、处理：事件层递进来的那一下
     ------------------------------------------------------------
     @param 容器 事件委托挂着的那个盒子（整页重画时要它）
     @param 钮   带 `data-gearai` / `data-gearai-pick` 的那个元素
     @param 值   checkbox 的 checked / input 的 value；不传就自己从钮上读
     @param 上下文 `{读, 重画, 提示}`（事件层那份）
     ============================================================ */
  function 处理(容器, 钮, 值, 上下文) {
    var 态 = 取状态();
    if (!态) {
      说(上下文, '「装备AI」模块没载上（index.html 缺 装备AI.js 那行）—— 造不了', 'bad');
      return;
    }
    if (!钮 || typeof 钮.getAttribute !== 'function') return;
    var 挑名 = 钮.getAttribute('data-gearai-pick');
    var 动 = 钮.getAttribute('data-gearai');

    /* 勾选框：只改状态。**不整页重画**（重画会把勾选框重建，滚动位置跳走） */
    if (挑名) {
      if (!态.勾 || typeof 态.勾 !== 'object') 态.勾 = {};
      var 开 = (值 == null) ? !!钮.checked : !!值;
      态.勾[文(挑名)] = 开;
      刷面板(上下文, 容器);
      return;
    }

    /* 「几件」「要求」两格：只改状态。**不重画**（重画会丢焦点和光标） */
    if (动 === '几件' || 动 === '要求') {
      var v = (值 == null) ? String(钮.value == null ? '' : 钮.value) : String(值);
      if (动 === '几件') {
        /* **`0` 要夹成 1，不能当「没填」回落到 5** —— `Number('0') || 5` 正是那个坑
           （作者删光重打、中途有个 0 的时候，件数会莫名其妙跳回 5）。 */
        var n = Math.floor(Number(文(v)));
        态.要几件 = isFinite(n) ? Math.max(1, Math.min(20, n)) : 5;
      } else 态.要求 = v.slice(0, 200);
      return;
    }

    if (动 === 'go') return 问(上下文, 容器);
    if (动 === 'build') return 建(上下文, 容器);
    if (动 === 'none') {
      态.候选 = []; 态.勾 = {}; 态.踢掉 = []; 态.错 = ''; 态.信息 = '';
      取重画(上下文, 容器)();
      return;
    }
    if (动 === 'close') {
      var A = 装备AI在吗();
      设状态(A ? A.新状态() : null);
      取重画(上下文, 容器)();
      return;
    }
    /* `busy` 只是面板上的状态位（不让连点），本身不做事 */
  }

  /* ============================================================
     五、连之前先问一句：这个地址上到底有没有工作室服务
     ------------------------------------------------------------
     作者原话（Q138）：「我只不过在 ele 软件对话的时候改了一下 api 模型，
     对话是正常的，你这里怎么就无法连接了？这链接还不能通用吗？」

     答案就在这个文件里：`/api/ai/random-gear` **只有 server.mjs 实现**，
     而下面用的是相对路径。所以它连的是「**这个页面是从哪儿打开的**」
     那个地址上的服务：

       · 从工作室（start.cmd / ElecKoi 的工作室入口）打开 → 通了；
       · 双击 index.html（file://）→ 那儿根本没有服务；
       · 别的端口上那份静态预览 → 那儿没有这条接口；
       · 插件里另起的一份 → 同上。

     这四种全落到同一句 `TypeError: Failed to fetch` 上 —— 作者看不出区别，
     于是以为「模型改了却没生效」。所以**先探一次**：探到了再发真请求，
     探不到就把「该修哪儿」说成他看得懂的一句。

     五类，判据按「谁该动手」分：
       ① 地址不对  —— 页面不是从工作室打开的（作者要换个入口）
       ② 版本旧了  —— 服务在，但没有这条接口（作者要重启工作室）
       ③ 没接上 AI —— 服务端说没配模型 / 缺钥匙（作者去「AI」页点一下）
       ④ 模型报错  —— 401/403/429/超时/空回复/没按格式回（看原始信息）
       ⑤ 其它      —— 原样端出去，不编

     探针用 `GET /api/version`：**无副作用**（不 mkdir、不写盘 —— 和
     `/api/state` 不一样，那条第一句就是建目录），本来就是给 checkall 判
     「这份服务是不是当前代码」用的。**不为这件事新增服务端接口。**
     ============================================================ */
  var 探针 = '/api/version';        /* GET · 无副作用 */
  var 状态端点 = '/api/ai/status';  /* GET · 只读配置（老版本可能没有，没有就只报地址） */

  /** 页面现在是从哪个地址打开的 —— 提示里必须带，不然作者不知道该看哪儿 */
  function 当前地址() {
    var L = 根.location;
    if (!L) return '（这个环境没有 location）';
    var h = 文(L.href);
    /* file:// 打开时 `origin` 是字符串 "null" —— 那不是能给作者看的地址 */
    if (/^file:/i.test(h)) return 'file://';
    var o = 文(L.origin);
    if (o && o !== 'null') return o;
    return h || '（读不出来）';
  }

  function 截(s, n) {
    s = 文(s).replace(/\s+/g, ' ');
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /** 分类错：只认那五个 `类型`（别处按它挑人话），原文一律留着 */
  function 分类错(类型, 原文, 原错, 额外) {
    var e = new Error(文(原文) || '出错了');
    e.类型 = 文(类型) || '其它';
    e.原文 = 文(原文);
    if (原错) e.原错 = 原错;
    if (额外) { for (var k in 额外) { if (额外.hasOwnProperty(k)) e[k] = 额外[k] } }
    return e;
  }

  /**
   * 探针：`GET /api/version` 通不通。
   * 通 → resolve 回包；不通 → reject 一个带 `类型` 的错：
   *   网络层挂掉（file:// / 端口没人听 / 被拦）→ ① 地址
   *   404 / 405                              → ② 版本
   *   200 但不是 JSON                        → ① 地址（别的静态服务器兜底了）
   *   别的 4xx/5xx                           → ⑤ 其它
   */
  function 探服务(f) {
    return Promise.resolve().then(function () {
      return f(探针, { method: 'GET', cache: 'no-store' });
    }).then(function (r) {
      if (!r) throw 分类错('其它', '探针没有回话');
      var 码 = Number(r.status) || 0;
      if (码 === 404 || 码 === 405) throw 分类错('版本', 'GET ' + 探针 + ' 回了 ' + 码);
      if (码 < 200 || 码 >= 300) {
        /* 410（工程被删了）这类回包自己带人话 —— 别压成一句「回了 410」 */
        var 读2 = (typeof r.json === 'function') ? r.json() : null;
        return Promise.resolve(读2).then(function (d) {
          throw 分类错('其它', 文(d && (d.message || d.error || d.原因)) || ('GET ' + 探针 + ' 回了 ' + 码));
        }, function () {
          throw 分类错('其它', 'GET ' + 探针 + ' 回了 ' + 码);
        });
      }
      var 读 = (typeof r.json === 'function') ? r.json() : null;
      return Promise.resolve(读).then(function (d) {
        if (!d || typeof d !== 'object') {
          throw 分类错('地址', 'GET ' + 探针 + ' 回了 200，但内容不是 JSON');
        }
        return d;
      }, function (e) {
        throw 分类错('地址', 'GET ' + 探针 + ' 回了 200，但内容读不出来', e);
      });
    }).catch(function (e) {
      if (e && e.类型) throw e;
      /* 网络层直接挂了 —— **这个地址上没有工作室服务**，不是「模型坏了」 */
      throw 分类错('地址', (e && e.message) || e, e);
    });
  }

  /**
   * 探针过了：再问一句「现在跟的是哪个模型」。
   * 用 `GET /api/ai/status`（只读配置、不发请求、不下发 key）。
   * 老版本没有这条就**只报地址** —— 不为此新增接口，也不瞎写模型名。
   */
  function 取身份(f) {
    var 身份 = { 模型: '', 来源: '' };
    var p;
    try { p = f(状态端点, { method: 'GET', cache: 'no-store' }); } catch (e) { return Promise.resolve(身份) }
    return Promise.resolve(p).then(function (r) {
      if (!r || !r.ok) return 身份;
      var 读 = (typeof r.json === 'function') ? r.json() : null;
      return Promise.resolve(读).then(function (d) {
        if (d && typeof d === 'object') {
          身份.模型 = 文(d.模型);
          var 哪 = 文(d.来源说明) || 文(d.来源);
          身份.来源 = (哪 === '没有') ? '' : 哪;
        }
        return 身份;
      }, function () { return 身份 });
    }, function () { return 身份 });
  }

  /**
   * 「跟的是谁」那一行。**失败时也要有** —— 作者刚在 ElecKoi 里改过模型，
   * 最想知道的就是这里跟的是不是同一份。
   * 服务端报得出模型名时，明确写清「不是同一份配置」；报不出就只报地址（别瞎说）。
   */
  function 记源(态, 身份) {
    if (!态) return;
    var 模型 = 文(身份 && 身份.模型);
    var 哪 = 文(身份 && 身份.来源);
    态.模型名 = 模型;
    态.来源 = 哪;
    态.源 = (模型 ? '模型：' + 模型 + '　' : '') +
      '地址：' + 当前地址() +
      (哪 ? '　（' + 哪 + '）' : '') +
      (模型 ? '　·　工作室这套跟 ElecKoi 对话用的不是同一份配置' : '');
  }

  /** 信息位只有一个 `pnote` —— 正文和「跟的是谁」拼成一行小字 */
  function 拼信息(态, 正文) {
    var 行 = [];
    if (文(正文)) 行.push(文(正文));
    if (文(态 && 态.源)) 行.push(文(态.源));
    return 行.join('　·　');
  }

  /**
   * 服务端 500 + `AI错误体` → 分成 ③ 和 ④。
   * **判据只认服务端那份分类（`code`）**，再拿人话兜一道 —— 在这边重猜一遍
   * 就是第二份判据，两边早晚漂开（`server.mjs:370` 那张表才是唯一口径）。
   */
  function 服务端错(码, d) {
    var 码2 = 文(d && d.code);
    var 话 = 文(d && (d.message || d.error || d.原因));
    var 原始 = 文(d && (d.raw || d.原话));
    var 类别 = 文(d && d.类别);
    /* 工程被删了（410）：这不是模型的事，服务端原话端出去 */
    if (d && d.工程没了) return 分类错('其它', 话 || '这个工程已经被删掉了');
    /* ③ 没接上：一个提供方都没配 / 找到了但凭据里没钥匙 —— 去「AI」页配一下就好 */
    if (码2 === 'AI_NO_PROVIDER' || 码2 === 'AI_NO_KEY' ||
      /还没接上 AI|没找到.{0,12}(模型配置|提供方)|没有.{0,8}模型配置|凭据里没有/i.test(话)) {
      return 分类错('没配', 话 || ('服务端回了 ' + 码), null, { 服务端话: 话 });
    }
    /* ④ 模型报错：分类不认识时也走这条 —— 至少有原始信息可看，不吞 */
    return 分类错('模型', 话 || ('服务端回了 ' + 码), null,
      { 类别: 类别, 原始: 原始, 话: 话, 服务端码: 码 });
  }

  /** 一条分类错 → 一句人话（五类各一句，绝不糊成一团） */
  function 分类话(e) {
    var 类 = 文(e && e.类型) || '其它';
    var 原文 = 文(e && e.原文);
    var 话 = '';
    if (类 === '地址') {
      if (e && e.探针过了) {
        /* 探针刚过、这一下断了：跟「入口不对」是两回事，别让人去换 start.cmd */
        话 = '连不上刚探到的那个工作室服务（它刚才还在）—— 看一眼那个黑窗口是不是关掉了，再从那儿刷一下页面。';
      } else {
        话 = '这个页面不是从工作室服务打开的（当前地址：' + 当前地址() + '）。' +
          'AI 造装备要连本地服务，请用 start.cmd 起工作室再从那儿打开，或在 ElecKoi 里用工作室入口。' +
          '直接双击 index.html 打开是不行的。';
      }
    } else if (类 === '版本') {
      话 = '这个端口上的工作室服务没有这条接口 —— 多半是旧版本，重启一下工作室。';
    } else if (类 === '没配') {
      话 = 文(e && e.服务端话) || 原文 || 'AI 还没接上';
      /* 服务端那句里常常已经带了「点自动接上」—— 再补一遍就是让人读两遍同一句 */
      if (!/自动接上/.test(话)) 话 += '　去「AI」那页点一下「自动接上」，再回来试。';
      else 话 += '　配好再回来试。';
    } else if (类 === '模型') {
      var 类别 = 文(e && e.类别);
      var 细节 = 文(e && e.话) || 原文;
      /* 类别常常就是那句话的开头（「钥匙无效 —— …」），再来一次「钥匙无效：钥匙无效」没人受得了 */
      话 = '模型那边出错了' +
        ((类别 && 细节.indexOf(类别) !== 0) ? '（' + 类别 + '）' : '') +
        '：' + 截(细节, 200);
      var 原始 = 文(e && e.原始);
      if (原始 && 原始 !== 细节) 话 += '　原始信息：' + 截(原始, 200);
    } else {
      话 = 原文 || '出错了，但没有更多信息';
    }
    /* **原始 message 不许丢**：排不出来的时候，作者要拿这一行去搜
       （`Failed to fetch` / `ECONNREFUSED` 这类，比任何翻译都管用） */
    if (原文 && 话.indexOf(原文) < 0) 话 += '　原始信息：' + 截(原文, 200);
    return 话;
  }

  /* ============================================================
     六、go：探服务 → 数白名单 → 问服务端 → 规整候选 → 默认全勾
     ============================================================ */
  function 问(上下文, 容器) {
    var 态 = 取状态();
    var A = 装备AI在吗();
    if (!A) {
      说(上下文, '「装备AI」模块没载上（index.html 缺 装备AI.js 那行）—— 造不了', 'bad');
      return;
    }
    if (态.在问) return;
    var f = (typeof 根.fetch === 'function') ? 根.fetch : null;
    if (!f || typeof A.世界清单 !== 'function' || typeof A.规整候选 !== 'function') {
      态.错 = '这个环境没有 fetch（或装备AI 模块不完整）—— 起服务（start.cmd）之后再来';
      刷面板(上下文, 容器);
      return;
    }

    var 义 = 取义(上下文);
    var 清单 = null;
    try {
      /* **白名单从这个世界里数出来，不在这儿另编一份** —— 服务端拿它当唯一口径 */
      清单 = A.世界清单(义, {
        效果库: 模('效果实例库'), 装备库: 模('装备库'),
        武器种类: 模('武器种类'), 境界压制: 模('境界压制')
      });
    } catch (e) {
      态.错 = '读这个世界有哪些东西的时候出错了：' + ((e && e.message) || e);
      刷面板(上下文, 容器);
      return;
    }

    态.在问 = true; 态.错 = ''; 态.信息 = ''; 态.踢掉 = []; 态.源 = ''; 态.模型名 = '';
    刷面板(上下文, 容器);

    /* ① 先探地址 → ② 顺手问一句「跟的是谁」 → ③ 才发真请求。
       **探不到就不发** —— 发了也只有一个 `Failed to fetch`，白等。 */
    探服务(f).then(function () {
      return 取身份(f).then(function (身份) {
        记源(态, 身份);
        return f('/api/ai/random-gear', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ 世界: 清单, 要几件: 态.要几件, 要求: 态.要求 })
        });
      });
    }).then(function (r) {
      if (!r) throw 分类错('其它', '真请求没有回话');
      var 码 = Number(r.status) || 0;
      var 读 = (typeof r.json === 'function') ? r.json() : null;
      return Promise.resolve(读).then(function (d) { return { 码: 码, 体: d }; },
        function () { return { 码: 码, 体: null } });
    }).then(function (w) {
      态.在问 = false;
      var d = (w && w.体) || null;

      /* **404/405 是「服务在、没这条接口」**（老版本），不是「连不上」 */
      if (w.码 === 404 || w.码 === 405) {
        态.错 = 分类话(分类错('版本', 'POST /api/ai/random-gear 回了 ' + w.码));
        态.信息 = 拼信息(态, '');
        刷面板(上下文, 容器);
        return;
      }
      if (!d) {
        态.错 = 分类话(分类错('其它',
          '接口回了 ' + w.码 + '，但内容不是 JSON（读不出来）—— 看工作室那个黑窗口里有没有报错'));
        态.信息 = 拼信息(态, '');
        刷面板(上下文, 容器);
        return;
      }
      if (w.码 !== 200 || d.ok === false) {
        态.错 = 分类话(服务端错(w.码, d));
        态.信息 = 拼信息(态, '');
        刷面板(上下文, 容器);
        return;
      }
      /* 服务端那两处「没按格式回」的兜底里带的是 `少了` —— 它也是错，别当成有候选。
         归 ④：**是模型没照格式回，不是服务端坏了**，所以原话要整句留着。 */
      if (d.少了) {
        态.错 = 分类话(分类错('模型', 文(d.少了), null, { 类别: '模型没按格式回' }));
        态.信息 = 拼信息(态, '换个说法再点一次；模型一次要得太多也容易回歪');
        刷面板(上下文, 容器);
        return;
      }
      var 原 = 是数组(d.候选们) ? d.候选们 : [];
      var 规 = null;
      try { 规 = A.规整候选(原, 清单, {}); } catch (e) {
        态.错 = '候选规整出错：' + ((e && e.message) || e);
        刷面板(上下文, 容器);
        return;
      }
      /* 回包里的 `模型` 是**这一次真用到的**那一个（探活可能换过一家）—— 以它为准 */
      if (文(d.模型)) 记源(态, { 模型: 文(d.模型), 来源: 态.来源 });
      态.候选 = (规 && 是数组(规.收下)) ? 规.收下 : [];
      态.踢掉 = (规 && 是数组(规.踢掉)) ? 规.踢掉 : [];
      态.勾 = {};
      态.候选.forEach(function (g) { 态.勾[文(g && g.名)] = true; });
      态.信息 = 拼信息(态, 态.候选.length
        ? ('出了 ' + 态.候选.length + ' 件，勾上要的那些再确定' +
           (态.踢掉.length ? '（另有 ' + 态.踢掉.length + ' 件不合这个世界，已经剔掉）' : ''))
        : '一件都没出 —— 换个说法，或者看看效果库是不是空的');
      刷面板(上下文, 容器);
    }).catch(function (e) {
      态.在问 = false;
      /* 探针过了还在这儿挂掉的，是**服务中途没了**，别让人去换 start.cmd */
      if (!e || !e.类型) {
        e = 分类错('地址', (e && e.message) || e, e, { 探针过了: true });
      } else if (e.类型 === '地址' && 态.源) {
        e.探针过了 = true;
      }
      态.错 = 分类话(e);
      态.信息 = 拼信息(态, '');
      刷面板(上下文, 容器);
    });
  }

  /* ============================================================
     七、build：勾了才建；建完把「建了什么 / 跳过什么 / 回滚没有」说成人话
     ============================================================ */
  function 建(上下文, 容器) {
    var 态 = 取状态();
    var A = 装备AI在吗();
    var 重画 = 取重画(上下文, 容器);
    if (!A) { 态.错 = '「装备AI」模块没载上 —— 建不了'; 刷面板(上下文, 容器); return }
    if (态.忙) return;
    /* **勾的口径必须和面板、`落地` 一样：`勾[名] !== false` 才算勾上。**
       面板拿 `{}` 表示「全勾」，`落地` 也已经改成 `!== false`；这里要是还写
       `!!勾[名]`，`{}` 就会被滤成空数组 —— 满屏勾着，点「建这 N 件」却报
       「一件都没勾」，正是「看着成功、其实一件没建」那一类最坏的失效。 */
    var 勾中 = (态.候选 || []).filter(function (g) {
      return !(态.勾 && 态.勾[文(g && g.名)] === false);
    });
    if (!勾中.length) { 态.错 = '一件都没勾 —— 先勾上要入库的'; 刷面板(上下文, 容器); return }
    var 依赖 = 造依赖();
    if (!依赖) { 态.错 = '装备库 / 设定库没载上 —— 建不进卡'; 刷面板(上下文, 容器); return }

    态.忙 = true; 态.错 = ''; 态.信息 = '正在建…';
    刷面板(上下文, 容器);
    Promise.resolve().then(function () {
      /* 第三参把「勾了哪些」再交一次：`落地` 用 `剥编号` 归一化过名字，
         比我这边按名字 filter 少一份口径。
         ------------------------------------------------------------
         `能建` 是**必须传的**：`建正则` / `建格式` 这两个依赖是 reject 占位
         （理由见它们上面的注释），不声明的话，模型只要在 `需要.正则` 里塞一条，
         整件装备就会「建到一半回滚」—— 作者看到的是一件都没建成。
         传了 `能建` 之后，那条候选在动笔之前就被拒收，`拒收们` 里带原因，
         人话能说清「这件要正则，这一版建不了」。
         **只列真接上的两样**：写多了一样，就是「声称能建、其实 reject」。 */
      return A.落地(勾中, 依赖, { 勾: 态.勾, 能建: 能建的样 });
    }).then(function (果) {
      态.忙 = false;
      态.信息 = 人话(果, 勾中.length);
      if (果 && 果.错) 态.错 = 文(果.错);
      /* 全建成了就把候选收掉：留在列表里，作者再点一次只会得到一串「已经有，跳过」 */
      if (果 && 果.ok && !果.错) { 态.候选 = []; 态.勾 = {}; }
      重画();
    }).catch(function (e) {
      态.忙 = false;
      态.错 = '建的时候出错：' + ((e && e.message) || e);
      重画();
    });
  }

  function 计数(x) {
    if (是数组(x)) return x.length;
    var n = Number(x);
    return isFinite(n) ? n : 0;
  }

  /** `落地` 的返回 → 一句人话（看不懂返回形状也不许说「成功了」） */
  function 人话(果, 件数) {
    var 行 = [];
    var 建了 = (果 && 果.建了) || {};
    var 表 = [['装备库', '装备'], ['词条', '词条'], ['变量', '变量'],
      ['EJS', 'EJS'], ['正则', '正则'], ['格式', '格式']];
    var 几 = [];
    表.forEach(function (p) {
      var n = 计数(建了[p[1]]);
      if (n) 几.push(p[0] + ' ' + n);
    });
    if (几.length) 行.push('建了 ' + (计数(建了.装备) || 件数) + ' 件：' + 几.join(' · '));
    else 行.push('一样都没建成');
    var 跳 = (果 && 是数组(果.跳过们)) ? 果.跳过们 : [];
    if (跳.length) {
      var 因们 = 跳.slice(0, 3).map(function (x) {
        if (x && typeof x === 'object') return 文(x.名) + (文(x.因) ? '（' + 文(x.因) + '）' : '');
        return 文(x);
      }).filter(Boolean);
      行.push('跳过 ' + 跳.length + ' 件没建' + (因们.length ? '：' + 因们.join('、') : ''));
    }
    if (果 && 果.回滚) 行.push('出错，前面建好的已经撤回了');
    /* 拒收：候选「要了正则 / 格式」而这一版建不了 —— 不是失败，是没动笔。
       必须说出来：不说的话，作者只知道「少了一件」，不知道为什么。 */
    var 拒 = (果 && 是数组(果.拒收们)) ? 果.拒收们 : [];
    if (拒.length) {
      var 名们 = 拒.slice(0, 3).map(function (x) {
        if (x && typeof x === 'object') return 文(x.名) + (文(x.因) ? '（' + 文(x.因) + '）' : '');
        return 文(x);
      }).filter(Boolean);
      行.push('另有 ' + 拒.length + ' 件没动笔' + (名们.length ? '：' + 名们.join('、') : ''));
    }
    return 行.join('；');
  }

  /* ============================================================
     八、真实依赖
     ------------------------------------------------------------
     `装备AI.落地` 只认这 12 个函数 + `已有`。判断全在它那边，
     这里只负责**真的写进卡 / 真的写盘**。

     **载荷字段一律宽容**（`名/标题/title`、`说明/digest`、`正文/body`）：
     两半是两个人并行写的，键名怎么拼还没定死；写死一个键名，对不上就是
     「静默建了个空条目」—— 本项目最恨的那种失效。
     （`装备AI.js` 现在的 `条目载荷/词条载荷/子载荷` 用的是 `名/说明/正文`，
     下面的宽容表全都能对上。）
     ============================================================ */
  var 装名键 = ['名', '标题', 'title', '名字', '装备名'];
  var 装说键 = ['说明', '描述', 'digest', '摘要', '为什么'];
  var 装文键 = ['正文', 'body', '内容', '模板', '文'];
  var 装值键 = ['初值', '默认值', 'defaultValue', '值'];
  var 装类键 = ['类型', 'type', '变量类型'];

  function 装取字(载, 键们) {
    if (载 == null) return '';
    if (typeof 载 !== 'object') return 文(载);
    for (var i = 0; i < 键们.length; i++) {
      var v = 载[键们[i]];
      if (v != null && 文(v) !== '') return 文(v);
    }
    return '';
  }

  function 装变量类型(载) {
    var t = 装取字(载, 装类键).toLowerCase();
    var 表 = {
      number: ['number', '数字', '数', 'num', '整数'],
      boolean: ['boolean', '布尔', '是否', '是/否', 'bool'],
      array: ['array', '列表', '数组', 'list'],
      string: ['string', '文字', '文本', '字符串', 'str']
    };
    for (var k in 表) { if (表[k].indexOf(t) >= 0) return k }
    /* 没写类型就照初值猜 —— 和「手写变量」那条路同一套口径 */
    var v = 装取字(载, 装值键);
    if (/^(是|否|true|false)$/i.test(v)) return 'boolean';
    if (v !== '' && isFinite(Number(v))) return 'number';
    return 'string';
  }

  function 装库() { return 模('装备库') }

  /** 装备库：改内存那份 → 写盘。**写盘失败要 reject**（不许假装成功） */
  function 存装备条(条目) {
    var K = 装库();
    if (!K || typeof K.存 !== 'function' || typeof K.存条目 !== 'function') {
      return Promise.reject(new Error('「装备库」模块没载上'));
    }
    return Promise.resolve(K.存(K.存条目(K.内存(), 条目))).then(function (好) {
      if (!好) throw new Error('装备库写盘失败（/api/gearlib 没通）');
      return 条目;
    });
  }

  function 删装备条(载) {
    var K = 装库();
    var 名 = 装取字(载, 装名键);
    if (!K || !名 || typeof K.删 !== 'function') return Promise.resolve();
    return Promise.resolve(K.存(K.删(K.内存(), 名))).then(function () {});
  }

  /**
   * 建设定库词条。
   * 板 / 子 = `entity` / `item_plain`：engine 里它写的就是「普通装备、杂物」
   * （`战斗模组页:3093` 那张说明也是这个口径）。**不往 concept 下塞** ——
   * 那边六个子板块（规则 / 力量体系 / 社会文化 …）没有一个装得下「一把剑」。
   */
  function 建词条(载) {
    var S = 根.STORE;
    var 名 = 装取字(载, 装名键);
    if (!S || typeof S.create !== 'function') return Promise.reject(new Error('设定库没载上（STORE）'));
    if (!名) return Promise.reject(new Error('这条词条没名字'));
    return Promise.resolve(S.create('entity', 'item_plain', {
      title: 名,
      digest: 装取字(载, 装说键).slice(0, 120),
      body: 装取字(载, 装文键),
      flags: ['keyword', 'public']
    }, true)).then(function (e) {
      return { 名: 名, short: (e && e.short) || '' };
    });
  }

  function 建变量(载) {
    var 名 = 装取字(载, 装名键);
    if (!名) return Promise.reject(new Error('这个变量没名字'));
    if (!根.VARS || !是数组(根.VARS.variables)) return Promise.reject(new Error('变量表没载上（VARS）'));
    if (typeof 根.newVarItem !== 'function') return Promise.reject(new Error('变量模块没载上（newVarItem）'));
    var nv = 根.newVarItem();
    nv.title = 名;
    nv.type = 装变量类型(载);
    nv.defaultValue = 装取字(载, 装值键) ||
      (nv.type === 'boolean' ? '否' : (nv.type === 'number' ? '0' : ''));
    nv.description = 装取字(载, 装说键);
    /* 按需读：装备带的那点计数（剩余次数之类）不该每轮都进提示词 */
    nv.readMode = 'on_demand';
    nv.order = 根.VARS.variables.length;
    根.VARS.variables.push(nv);
    var 存 = (typeof 根.vSaveVars === 'function') ? 根.vSaveVars() : null;
    return Promise.resolve(存).then(function () { return { 名: 名 } });
  }

  /** EJS 词条：板 / 子 / 档位 / 条件全照 `code-ai.js:188` 那份（写错一个字符整条就不跑） */
  function 建EJS(载) {
    var S = 根.STORE;
    var 名 = 装取字(载, 装名键);
    var 正文 = 装取字(载, 装文键);
    if (!S || typeof S.create !== 'function') return Promise.reject(new Error('设定库没载上（STORE）'));
    if (!名) return Promise.reject(new Error('这条 EJS 没名字'));
    if (!正文) return Promise.reject(new Error('「' + 名 + '」没有正文 —— 建出来也不会跑'));
    return Promise.resolve(S.create('concept', 'code', {
      title: 名,
      digest: 装取字(载, 装说键),
      body: 正文,
      /* 档位不许错（ElecKoi 硬规矩）：keyword 导出时关键词被清空、代码永远不跑；
         always 那条路根本不渲染。只有 ondemand 会跑。 */
      flags: ['ondemand', 'public'],
      content: { mode: 'ejs', role: 'standard' },
      cond: { mode: 'none', keywords: [] }
    }, true)).then(function (e) {
      return { 名: 名, short: (e && e.short) || '' };
    });
  }

  function 是EJS条(e) {
    if (!e) return false;
    return e.contentMode === 'ejs' || e.contentMode === 'ejs_reference' ||
      !!(e.content && e.content.mode === 'ejs');
  }

  /** 删卡里的条目（词条 / EJS 共用）：按名字找到那一条，走 `STORE.remove`（带撤销格） */
  function 删卡里的条目(载, 判) {
    var S = 根.STORE;
    var 卡 = 根.CARD;
    var 名 = 装取字(载, 装名键);
    if (!名 || !卡 || !是数组(卡.entries)) return Promise.resolve();
    if (!S || typeof S.remove !== 'function') return Promise.resolve();
    var 条 = null;
    for (var i = 0; i < 卡.entries.length; i++) {
      var e = 卡.entries[i];
      if (e && 文(e.title) === 名 && (!判 || 判(e))) { 条 = e; break }
    }
    if (!条) return Promise.resolve();
    try { S.remove(条.short) } catch (e2) { /* 已经不在卡里了：当删过了 */ }
    return Promise.resolve();
  }

  function 删变量(载) {
    var 名 = 装取字(载, 装名键);
    if (!名 || !根.VARS || !是数组(根.VARS.variables)) return Promise.resolve();
    根.VARS.variables = 根.VARS.variables.filter(function (v) { return 文(v && v.title) !== 名; });
    var 存 = (typeof 根.vSaveVars === 'function') ? 根.vSaveVars() : null;
    return Promise.resolve(存).then(function () {});
  }

  /* ============================================================
     **正则 / 格式：这一版没接**（宁可少建一样并说清，
     也绝不「看起来建了其实没建」）。查过的理由：
       · 正则不是一张表：要 id / name / group / pattern / replacement /
         targets / displayOnly，还要过 `按卡展开变量行` + `自动分占位`，
         最后过 `STORE.saveRegex` 的两道护栏（没读完 `/api/regex` 时它直接拒存）。
         在造世界页上凭空拼一条，多半是「进了表但永远不命中」的空规则 ——
         界面上看得见、实际一次都没生效，那是最难查的一种坏。
       · 「格式」在 ElecKoi 里是**卡里唯一一条**「输出格式规定」，由正则页同步维护。
         从一件随机装备再建一条，会和它抢同一个位置。
     所以这两样直接 reject，人话里说清「得手动去正则页建」。
     ============================================================ */
  function 建正则没接() {
    return Promise.reject(new Error('这个版本还没接上「正则」的自动创建 —— 要去正则页手动建一条'));
  }
  function 建格式没接() {
    return Promise.reject(new Error('这个版本还没接上「格式」的自动创建 —— 输出格式规定那张卡只能有一条，得在正则页改'));
  }

  /** 已有(who, 名)：**同步**返回布尔（`落地` 靠它判「库里已经有了」，判不了就当已有） */
  function 已有(who, 名) {
    var n = 文(名);
    if (!n) return false;
    try {
      if (who === '装备') {
        var K = 装库();
        if (!K || typeof K.全部 !== 'function') return false;
        return (K.全部(K.内存()) || []).some(function (x) { return 文(x && x.名) === n; });
      }
      if (who === '变量') {
        var V = 根.VARS;
        return !!(V && 是数组(V.variables) &&
          V.variables.some(function (v) { return 文(v && v.title) === n; }));
      }
      if (who === '正则') {
        var R = 根.REGEX_RULES;
        return !!(是数组(R) && R.some(function (r) { return 文(r && (r.name || r.名)) === n; }));
      }
      var 卡 = 根.CARD;
      if (!卡 || !是数组(卡.entries)) return false;
      return 卡.entries.some(function (e) { return 文(e && e.title) === n; });
    } catch (e) { return false }
  }

  /**
   * **这一版真有写入口的「需要」类** —— 只有这一份，`落地` 的 `选项.能建`
   * 和 `依赖.能建` 都用它。
   * 写多了一样就是「声称能建、其实 reject」：那会让一件嘴硬要正则的候选
   * 一路建到正则才失败、整轮回滚 —— 作者看到「一件都没建成」。
   * 哪天真把 `建正则` / `建格式` 接上了，**改这里一处**（和上面那两个依赖一起改）。
   */
  var 能建的样 = ['变量', 'EJS'];

  /** 拼依赖。装备库或设定库没载上就直接回 null（别造一个只会报错的依赖） */
  function 造依赖() {
    var K = 装库();
    if (!K || typeof K.存条目 !== 'function' || typeof K.存 !== 'function') return null;
    if (!根.STORE || typeof 根.STORE.create !== 'function') return null;
    return {
      能建: 能建的样,
      存装备条: 存装备条,
      建词条: 建词条,
      建变量: 建变量,
      建EJS: 建EJS,
      建正则: 建正则没接,
      建格式: 建格式没接,
      删装备条: 删装备条,
      删词条: function (载) { return 删卡里的条目(载, function (e) { return e.board === 'entity'; }); },
      删变量: 删变量,
      删EJS: function (载) { return 删卡里的条目(载, 是EJS条); },
      /* 前面一样都没建成时，这两个**没有可删的东西** —— 不是不肯回滚 */
      删正则: function () { return Promise.resolve() },
      删格式: function () { return Promise.resolve() },
      已有: 已有
    };
  }

  var API = {
    版本: 1,
    /* 状态：段层只读（经页面转发的 `取装备AI状态()`），写只经下面的 `处理` */
    取状态: 取状态, 设状态: 设状态,
    /* 事件层唯一的入口（click / change 都走它） */
    处理: 处理,
    /* 刷新面板那一块（不整页重画）—— 给门禁和别处复用 */
    刷面板: 刷面板,
    /* 依赖：门禁可以喂假 STORE 验「真接上了几样」 */
    造依赖: 造依赖
  };

  try { if (根) 根.造世界装备AI = API } catch (e) {}
  if (typeof module !== 'undefined' && module && module.exports) module.exports = API;
})();
