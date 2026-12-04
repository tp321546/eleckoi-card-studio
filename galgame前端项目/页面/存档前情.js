/* ============================================================
   存档前情.js · 真实 AI 前情摘要 + 读回对接（纯卡侧）
   ------------------------------------------------------------
   它解决的三件事：
     ① 把「整段历史」压成一份能带进下一段剧情的 AI 前情摘要
     ② 增量整理：老摘要 + 新消息 → 新摘要；**原文和未整理尾部一直留着**
     ③ 换机读档：把前情塞进起始剧情请求，但**不显示成玩家台词**；
        变量/节点等程序状态只认存档快照，前情只讲叙事，不改程序状态

   历史从哪来（按优先级）：
     · 整段历史 → 记录.js（window.记录.读，键带角色维度，跨对话框）
     · 换机后本机没有记录 → 退回存档快照里的 对话.已读屏（原文仍在），
       并明确标记「不是 AI 摘要」，不伪造。
   模型从哪来（只影响玩家主动点「AI 摘要」；自动续读不用模型）：
     · 优先核对真实宿主 app.getCapabilities() 公布的无消息摘要方法，
       经 api.call 调用；不向会话发送任何可见消息。
     · 兼容层若已实现 window.generateRaw / generate / generateRawLike，也可用。
     · 都没有：不编造摘要、不发假消息，面板就地说明，继续用存档原文。

   状态存在 localStorage（和 记录.js 一样嘴严）：
     { 版本, 摘要, 已整理条数, 原文:[{角色,文}], 尾部:[{角色,文}], 更新于, AI }
     · 原文 = 已并入摘要的那段（保留，便于复核 / 换机）
     · 尾部 = 还没整理的最近几条（原样带进请求）
   ============================================================ */
window.存档前情 = (function () {
  var 版本 = 1;
  var 前缀 = 'gal前情:';
  var 探针键 = 前缀 + '探针';
  var 标记 = '〔存档前情〕';
  var 默认尾部条数 = 16;
  var 默认最小批 = 6;
  var 默认摘要字数 = 600;
  var 单条上限 = 1200;
  var 新段总上限 = 12000;

  var 可用缓存 = null, 原因缓存 = '';

  function 取根() {
    try { return typeof window !== 'undefined' ? window : this; } catch (e) { return {}; }
  }
  function 文(x) { return String(x == null ? '' : x); }
  function 夹(v, 低, 高) { v = Number(v); if (!isFinite(v)) v = 低; return Math.max(低, Math.min(高, v)); }
  function 截(s, n) { s = 文(s); return s.length > n ? s.slice(0, n) + '…' : s; }

  /* ---------------- 本机存储（与 记录.js 同一套做法） ---------------- */
  function 探针() {
    if (可用缓存 !== null) return 可用缓存;
    try {
      localStorage.setItem(探针键, '1');
      if (localStorage.getItem(探针键) !== '1') throw new Error('读回不一致');
      localStorage.removeItem(探针键);
      可用缓存 = true; 原因缓存 = '';
    } catch (e) {
      可用缓存 = false; 原因缓存 = '浏览器存储不可用（' + ((e && e.message) || e) + '）';
    }
    return 可用缓存;
  }
  function 状态键(角色, 会话) {
    return 前缀 + '态:' + encodeURIComponent(文(角色 || '?')) + ':' + encodeURIComponent(文(会话 || '当前'));
  }
  function 空态() {
    return { 版本: 版本, 摘要: '', 已整理条数: 0, 原文: [], 尾部: [], 更新于: 0, AI: false };
  }
  function 读态(键) {
    if (!探针()) return 空态();
    try {
      var o = JSON.parse(localStorage.getItem(键) || 'null');
      if (!o || o.版本 !== 版本) return 空态();
      return {
        版本: 版本,
        摘要: 文(o.摘要),
        已整理条数: Math.max(0, Math.floor(Number(o.已整理条数) || 0)),
        原文: Array.isArray(o.原文) ? o.原文 : [],
        尾部: Array.isArray(o.尾部) ? o.尾部 : [],
        更新于: Number(o.更新于) || 0,
        AI: !!o.AI
      };
    } catch (e) { return 空态(); }
  }
  function 写态(键, 态) {
    if (!探针()) return false;
    try {
      localStorage.setItem(键, JSON.stringify({
        版本: 版本, 摘要: 文(态.摘要), 已整理条数: 态.已整理条数 || 0,
        原文: 态.原文 || [], 尾部: 态.尾部 || [], 更新于: Number(态.更新于) || Date.now(), AI: !!态.AI
      }));
      return true;
    } catch (e) { 原因缓存 = '前情状态存不下（' + ((e && e.message) || e) + '）'; return false; }
  }

  /* ---------------- 模型可用性（不猜，只看实际接口） ---------------- */
  var 宿主接口 = null;
  var 宿主摘要能力 = null;   /* {已确认, 方法, 形态, 原因} */
  var 宿主探测中 = null;

  function 认宿主(api) {
    宿主接口 = api || null;
    宿主摘要能力 = null;
    宿主探测中 = null;
  }
  function 取宿主接口() {
    var 根 = 取根();
    return 宿主接口 || 根.api || 根.ElecKoiApi || null;
  }
  function 取生成函数() {
    var 根 = 取根();
    var 列 = [根.generateRaw, 根.generate, 根.generateRawLike];
    for (var i = 0; i < 列.length; i++) if (typeof 列[i] === 'function') return 列[i];
    return null;
  }
  /* 只认宿主在能力清单里明确公布的无消息摘要 / 生成方法。
     chat.send 一类会往会话里加消息的接口永远不算摘要能力。 */
  function 探测宿主摘要能力() {
    if (宿主摘要能力) return Promise.resolve(宿主摘要能力);
    if (宿主探测中) return 宿主探测中;
    var 接 = 取宿主接口();
    if (!接 || !接.app || typeof 接.app.getCapabilities !== 'function' || typeof 接.call !== 'function') {
      宿主摘要能力 = { 已确认: false, 方法: '', 原因: '当前页面没有提供可核对的无消息摘要能力' };
      return Promise.resolve(宿主摘要能力);
    }
    宿主探测中 = Promise.resolve().then(function () {
      return 接.app.getCapabilities();
    }).then(function (表) {
      var 列 = Array.isArray(表) ? 表 : [];
      var 命中 = null, 生成方法 = '';
      for (var i = 0; i < 列.length; i++) {
        var 项 = 列[i] || {};
        var 名 = 文(项.method).trim();
        if (!名) continue;
        var 段 = 名.split('.');
        var 空间 = 文(段[0]).toLowerCase();
        var 动作 = 文(段[段.length - 1]).toLowerCase();
        if (空间 !== 'chat' && 空间 !== 'assistant' && 空间 !== 'llm') continue;
        if (!/^(summarize|generatesummary|generate|generatetext)$/.test(动作)) continue;
        var 形态 = /summar/i.test(动作) ? 'summarize' : 'generate';
        if (!命中) 命中 = { 方法: 名, 形态: 形态 };
        if (!生成方法 && 形态 === 'generate') 生成方法 = 名;
        if (命中 && 生成方法) break;
      }
      宿主摘要能力 = 命中
        ? { 已确认: true, 方法: 命中.方法, 形态: 命中.形态, 生成方法: 生成方法, 原因: '' }
        : { 已确认: true, 方法: '', 原因: '当前版本的能力清单里没有无消息摘要接口' };
      return 宿主摘要能力;
    }, function () {
      return { 已确认: false, 方法: '', 原因: '读取宿主摘要能力失败，请重试' };
    }).then(function (r) { 宿主探测中 = null; return r; });
    return 宿主探测中;
  }
  function 可用() { return !!取生成函数() || !!(宿主摘要能力 && 宿主摘要能力.方法); }
  function 不可用原因() {
    if (可用()) return '';
    return '当前版本没有提供「无消息生成摘要」的接口；不影响读档续演，仍会按存档原文继续。';
  }
  /* 玩家主动点「生成 AI 前情」时才调用：先核对宿主能力，再决定是否调用模型。 */
  function 检查可用() {
    if (取生成函数()) return Promise.resolve({ 可用: true, 方式: '卡内兼容接口' });
    return 探测宿主摘要能力().then(function (能) {
      if (能 && 能.方法) return { 可用: true, 方式: '宿主无消息摘要', 方法: 能.方法, 形态: 能.形态 };
      return { 可用: false, 原因: (能 && 能.原因) || 不可用原因() };
    }, function () {
      return { 可用: false, 原因: '读取宿主摘要能力失败，请重试' };
    });
  }
  function 调宿主模型(提示, 选项, 能) {
    var 接 = 取宿主接口();
    if (!接 || typeof 接.call !== 'function' || !能 || !能.方法) {
      return Promise.reject(new Error(不可用原因()));
    }
    var o = 选项 || {};
    var 温度 = (typeof o.temperature === 'number') ? o.temperature : 0.3;
    var 参 = (能.形态 === 'summarize')
      ? { text: 提示.用户, system: 提示.系统, maxTokens: 900, temperature: 温度 }
      : { prompt: 提示.用户, system: 提示.系统, maxTokens: 900, temperature: 温度 };
    return Promise.resolve().then(function () { return 接.call(能.方法, 参); }).then(function (出) {
      var 文2 = (typeof 出 === 'string') ? 出 : (出 && typeof 出.content === 'string' ? 出.content : (出 && typeof 出.text === 'string' ? 出.text : ''));
      文2 = 文2.trim();
      if (!文2) throw new Error('模型返回了空摘要');
      return 文2;
    });
  }
  function 状态() {
    var 根 = 取根();
    return {
      版本: 版本,
      可用: 可用(),
      原因: 不可用原因(),
      摘要能力: 宿主摘要能力,
      标记: 标记,
      记录可用: !!(根.记录 && typeof 根.记录.状态 === 'function' && 根.记录.状态().可用),
      存储可用: 探针(),
      存储原因: 原因缓存
    };
  }

  /* ---------------- 历史来源 ---------------- */
  function 规整条(m) {
    return { 角色: (m && m.角色 === 'user') ? 'user' : 'ai', 文: 文(m && m.文) };
  }
  /* 记录.js：该角色所有对话框按「旧→新、当前最后」拼成一条时间线 */
  function 记录历史(角色, 会话) {
    var 根 = 取根();
    if (!根.记录 || typeof 根.记录.读 !== 'function') return [];
    var 段们 = [];
    try { 段们 = 根.记录.读(角色, 会话) || []; } catch (e) { 段们 = []; }
    var 排 = [];
    for (var i = 0; i < 段们.length; i++) {
      排.push({ 存于: Number(段们[i].存于) || 0, 是当前: !!段们[i].是当前, 条们: 段们[i].条们 || [] });
    }
    排.sort(function (a, b) {
      if (a.是当前 !== b.是当前) return a.是当前 ? 1 : -1;
      return a.存于 - b.存于;
    });
    var 出 = [];
    for (var j = 0; j < 排.length; j++) {
      for (var k = 0; k < 排[j].条们.length; k++) 出.push(规整条(排[j].条们[k]));
    }
    return 出;
  }
  /* 存档快照：对话.已读屏 里的正文（换机时本机没有记录，只能靠这个） */
  function 存档历史(档) {
    var 屏们 = (档 && 档.对话 && Array.isArray(档.对话.已读屏)) ? 档.对话.已读屏 : [];
    var 根 = 取根();
    var 出 = [];
    for (var i = 0; i < 屏们.length; i++) {
      var 正文 = 文(屏们[i] && 屏们[i].正文);
      if (!正文.trim()) continue;
      /* 存档里的正文可能带程序声明（@@…@@）：先剥掉再当叙事读，免得把令牌写进前情 */
      var 净 = 正文;
      try { if (根.输出协议 && typeof 根.输出协议.剥声明 === 'function') 净 = 根.输出协议.剥声明(正文); } catch (e) { 净 = 正文; }
      var 行们 = [];
      try { if (根.引擎 && typeof 根.引擎.解析台词 === 'function') 行们 = 根.引擎.解析台词(净) || []; } catch (e) { 行们 = []; }
      if (行们.length) {
        for (var j = 0; j < 行们.length; j++) {
          var 行 = 行们[j] || {};
          if (行.种 === '元' || 行.种 === '选项') continue;
          var 话 = 文(行.文).trim();
          if (!话) continue;
          出.push({ 角色: 'ai', 文: (行.who ? 行.who + '：' : '') + 话 });
        }
      } else {
        出.push({ 角色: 'ai', 文: 净 });
      }
    }
    return 出;
  }
  function 取整段历史(角色, 会话, 档) {
    var 记 = 记录历史(角色, 会话);
    if (记.length) return { 条们: 记, 来源: '记录' };
    var 快 = 存档历史(档);
    if (快.length) return { 条们: 快, 来源: '存档' };
    return { 条们: [], 来源: 记.length ? '记录' : (档 ? '存档' : '无') };
  }
  function 消息行(m) {
    var 角 = (m && m.角色 === 'user') ? '玩家' : '剧情';
    return 角 + '：' + 截(m && m.文, 单条上限);
  }

  /* ---------------- 提示词（按 generateRaw 实际吃的结构） ---------------- */
  function 拼整理提示(旧摘要, 新段, 字数) {
    var 头 = '你是 galgame 存档的剧情档案员。你只根据给定历史写「前情摘要」：' +
      '不续写、不扮演角色、不编造没出现的事实，也不推断或改写数值、变量、节点等程序状态。' +
      '用简体中文、第三人称、短段落，尽量保留：人物关系变化、关键事件、承诺与伏笔、当前处境。' +
      '只输出摘要正文。';
    var 体 = [];
    if (旧摘要) {
      体.push('（旧摘要，需要与新消息合并）');
      体.push(截(旧摘要, 字数 * 2));
      体.push('');
    }
    体.push('（需要并入摘要的历史消息）');
    for (var i = 0; i < 新段.length; i++) 体.push(消息行(新段[i]));
    体.push('');
    体.push('请输出一份更新后的前情摘要，控制在 ' + 字数 + ' 字以内。');
    return { 系统: 头, 用户: 体.join('\n') };
  }
  function 调模型(提示, 选项) {
    var 根 = 取根();
    var 生 = 取生成函数();
    if (!生) {
      var 能 = 宿主摘要能力;
      if (能 && 能.方法) return 调宿主模型(提示, 选项, 能);
      return Promise.reject(new Error(不可用原因()));
    }
    var o = 选项 || {};
    var ca = {
      model: 文(o.model),
      temperature: (typeof o.temperature === 'number') ? o.temperature : 0.3,
      max_tokens: (typeof o.max_tokens === 'number') ? o.max_tokens : 900
    };
    var 参 = {
      should_silence: true,
      max_chat_history: 0,
      custom_api: ca,
      ordered_prompts: [
        { role: 'system', content: 提示.系统 },
        { role: 'user', content: 提示.用户 }
      ]
    };
    return Promise.resolve().then(function () { return 生.call(根, 参); }).then(function (出) {
      var 文2 = (typeof 出 === 'string') ? 出 : (出 && typeof 出.content === 'string' ? 出.content : '');
      文2 = 文2.trim();
      if (!文2) throw new Error('模型返回了空摘要');
      return 文2;
    });
  }

  /* ---------------- 增量整理 ---------------- */
  function 整理(角色, 会话, 选项) {
    var o = 选项 || {};
    var 源 = o.条们 ? { 条们: (o.条们 || []).map(规整条), 来源: o.来源 || '指定' } : 取整段历史(角色, 会话, o.档);
    var 条们 = 源.条们;
    var 键 = o.键 || 状态键(角色, 会话);
    var 态 = 读态(键);
    var 尾部数 = Math.round(夹(o.尾部条数 || 默认尾部条数, 2, 60));
    var 最小批 = Math.round(夹(o.最小批 || 默认最小批, 1, 200));
    var 字数 = Math.round(夹(o.摘要字数 || 默认摘要字数, 120, 2000));

    if (态.已整理条数 > 条们.length) 态 = 空态();   /* 换机/切档后条数变短：从头来 */

    var 可整理到 = Math.max(0, 条们.length - 尾部数);
    var 新段 = 条们.slice(态.已整理条数, 可整理到);
    var 出 = {
      摘要: 态.摘要,
      已整理条数: 态.已整理条数,
      原文: 态.原文,
      尾部: 条们.slice(态.已整理条数),
      全部原文: 条们,
      来源: 源.来源,
      模型: false,
      原因: '',
      AI: 态.AI,
      /* 明确状态：调用方不能只看 摘要 是否非空来判断本次生成/保存是否成功。
         摘要 可能是上次留下的；写态 也可能失败。 */
      生成状态: '未开始',
      生成成功: false,
      生成失败: false,
      失败类: '',
      回退状态: 态.摘要 ? '沿用上次摘要' : '原文回退',
      摘要状态: 态.摘要 ? '沿用上次摘要' : '原文回退',
      原文回退: !态.摘要,
      保存状态: '未保存',
      保存成功: false,
      保存原因: ''
    };
    function 记写态(新态) {
      var 好 = 写态(键, 新态);
      出.保存成功 = !!好;
      出.保存状态 = 好 ? '保存成功' : '保存失败';
      出.保存原因 = 好 ? '' : (原因缓存 || '本机存储写入失败');
      return 好;
    }

    /* 没有可用模型：先核对宿主有没有公布无消息摘要能力；仍没有就不伪造摘要，
       只把尾部原文记下来，交给调用方按快照兜底。 */
    if (!可用()) {
      return 检查可用().then(function (能) {
        if (能 && 能.可用) return 整理(角色, 会话, 选项);
        出.生成状态 = '未调用模型';
        出.失败类 = '模型未配置';
        出.原因 = (能 && 能.原因) || 不可用原因();
        记写态(Object.assign({}, 态, { 尾部: 出.尾部, 更新于: Date.now() }));
        return 出;
      });
    }

    if (!新段.length) {
      if (!态.摘要) 出.原因 = '还没有足够的历史可整理（未整理尾部会原样带进请求）';
      else 出.原因 = '没有新增历史，沿用上次摘要';
      出.生成状态 = '无需整理';
      记写态(Object.assign({}, 态, { 尾部: 出.尾部, 更新于: Date.now() }));
      出.模型 = true; 出.AI = !!态.摘要;
      return Promise.resolve(出);
    }
    if (态.摘要 && 新段.length < 最小批) {
      出.生成状态 = '未达整理批';
      出.回退状态 = '沿用上次摘要';
      出.摘要状态 = '沿用上次摘要';
      出.原文回退 = false;
      出.原因 = '新增 ' + 新段.length + ' 条，未到最小整理批（' + 最小批 + ' 条），沿用上次摘要';
      记写态(Object.assign({}, 态, { 尾部: 出.尾部, 更新于: Date.now() }));
      出.模型 = true; 出.AI = true;
      return Promise.resolve(出);
    }

    /* 新段太长：只送最近一段给模型（原文仍完整保留在 全部原文 里） */
    var 送段 = 新段;
    var 总 = 0;
    for (var i = 0; i < 送段.length; i++) 总 += 文(送段[i].文).length;
    if (总 > 新段总上限) {
      var 尾 = [];
      for (var j = 送段.length - 1, 计 = 0; j >= 0; j--) {
        var 长 = 文(送段[j].文).length;
        if (计 + 长 > 新段总上限 && 尾.length) break;
        尾.unshift(送段[j]); 计 += 长;
      }
      送段 = 尾;
    }

    var 提示 = 拼整理提示(态.摘要, 送段, 字数);
    return 调模型(提示, o).then(function (新摘要) {
      var 新态 = {
        版本: 版本, 摘要: 新摘要, 已整理条数: 可整理到,
        原文: 条们.slice(0, 可整理到), 尾部: 条们.slice(可整理到),
        更新于: Date.now(), AI: true
      };
      记写态(新态);
      出.摘要 = 新摘要; 出.已整理条数 = 可整理到;
      出.原文 = 新态.原文; 出.尾部 = 新态.尾部;
      出.模型 = true; 出.AI = true; 出.原因 = '';
      出.生成状态 = '生成成功'; 出.生成成功 = true; 出.生成失败 = false; 出.失败类 = '';
      出.回退状态 = ''; 出.摘要状态 = '本次生成'; 出.原文回退 = false;
      return 出;
    }, function (e) {
      出.模型 = false;
      出.原因 = (e && e.message) || 文(e);
      出.生成状态 = '生成失败'; 出.生成成功 = false; 出.生成失败 = true; 出.失败类 = '模型调用失败';
      出.回退状态 = 出.摘要 ? '沿用上次摘要' : '原文回退';
      出.摘要状态 = 出.摘要 ? '沿用上次摘要' : '原文回退';
      出.原文回退 = !出.摘要;
      记写态(Object.assign({}, 态, { 尾部: 出.尾部, 更新于: Date.now() }));
      return 出;
    });
  }

  /* ---------------- 换机读档：起始剧情请求里的前情 ---------------- */
  function 从存档要点(档) {
    var 要 = [];
    var 根 = 取根();
    var 概 = null;
    try { if (根.引擎 && typeof 根.引擎.存档摘要 === 'function') 概 = 根.引擎.存档摘要(档); } catch (e) { 概 = null; }
    if (概) {
      要.push('时间：' + 文(概.时间文案));
      要.push('位置：' + 文(概.节点标题 || '剧情继续') +
        '（第 ' + ((Number(概.位置) || 0) + 1) + '/' + (Number(概.屏数) || 0) + ' 屏）');
      if (概.姓名) 要.push('主角：' + 文(概.姓名));
    }
    var 变 = (档 && 档.变量) || {};
    var 键们 = Object.keys(变), 显 = [];
    for (var i = 0; i < 键们.length && 显.length < 8; i++) {
      var k = 键们[i], v = 变[k];
      if (k === '战斗_态' || k === '战斗_结果' || k === '当前节点' || /^(?:_|旗_|事件_|线索_|次数_|进阶_|解锁_|好感度_|心墙_|关系_|story_day$|战斗_)/.test(k)) continue;
      if (v == null || typeof v === 'object') continue;
      var s = 文(v);
      if (!s || s.length > 120) continue;
      显.push(k + '=' + s);
    }
    if (显.length) 要.push('进度：' + 显.join(' · '));
    var 屏们 = (档 && 档.对话 && Array.isArray(档.对话.已读屏)) ? 档.对话.已读屏 : [];
    var 起 = Math.max(0, 屏们.length - 4);
    for (var j = 起; j < 屏们.length; j++) {
      var 句 = 存档历史({ 对话: { 已读屏: [屏们[j]] } });
      if (句.length) 要.push('前情原文：' + 截(句.map(function (x) { return x.文; }).join(' ').replace(/\s+/g, ' ').trim(), 160));
    }
    return 要;
  }
  function 拼起始文本(结果, 档) {
    var 段 = [];
    段.push(标记 + '以下是此前剧情的存档前情，只作为续写依据，不是玩家台词，也不要复述这段说明。');
    if (结果 && 结果.摘要) {
      段.push('【前情摘要】');
      段.push(结果.摘要);
    } else {
      段.push('【前情摘要】');
      段.push('（AI 摘要暂不可用；以下按存档原文整理）');
      var 要 = 从存档要点(档);
      for (var i = 0; i < 要.length; i++) 段.push('· ' + 要[i]);
    }
    if (结果 && Array.isArray(结果.尾部) && 结果.尾部.length) {
      段.push('【最近原文】');
      var 尾 = 结果.尾部.slice(-8);
      for (var j = 0; j < 尾.length; j++) 段.push(消息行(尾[j]));
    }
    段.push('【程序状态】变量/节点等只以存档快照为准，页面已读回；不要根据前情改写程序状态。');
    return 段.join('\n');
  }
  /* 换机读档后的起始剧情请求：返回可直接发送的前情文本（永不 reject） */
  function 起始请求(档, 角色, 会话, 选项) {
    var o = Object.assign({}, 选项 || {});
    o.档 = 档;
    return 整理(角色, 会话, o).then(function (结果) {
      return 拼起始文本(结果, 档);
    }, function (e) {
      return 拼起始文本({ 摘要: '', 尾部: [], 原因: (e && e.message) || 文(e) }, 档);
    });
  }

  /* ---------------- 存档面板里的「生成 AI 前情」 ---------------- */
  function 逃(s) {
    return 文(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function 挂前情盒(盒, 档, 位名, 身份) {
    if (!盒 || !档) return;
    var 老 = 盒.querySelector('[data-ai-recap="1"]');
    if (老) 老.parentNode.removeChild(老);
    盒.__前情档 = 档;
    盒.__前情位 = 位名 || '';
    盒.__前情身份 = 身份 || null;
    var 块 = document.createElement('div');
    块.className = 'recapblock';
    块.setAttribute('data-ai-recap', '1');
    块.innerHTML = '<div class="recaptitle">AI 前情摘要</div>' +
      '<div class="saverecap-note" data-ai-recap-note="1" style="color:#a9a9c0;font-size:11.5px;line-height:1.55;margin-top:4px">' +
      '点「生成 AI 前情」时才会核对当前版本是否支持无消息摘要；不支持就用存档原文继续，原文和未整理尾部始终保留。' +
      '</div>' +
      '<div data-ai-recap-out="1" style="margin-top:6px;color:#e8e6f0;font-size:12.5px;line-height:1.6;white-space:pre-wrap"></div>' +
      '<div style="margin-top:8px"><button data-ai-recap-act="gen"' +
      ' style="padding:6px 12px;border:1px solid #4a4a58;border-radius:8px;background:transparent;color:#e8e6f0;font:inherit;font-size:12.5px;cursor:pointer">生成 AI 前情</button></div>';
    盒.appendChild(块);
    if (!盒.__前情监听) {
      盒.__前情监听 = true;
      盒.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        if (t.getAttribute('data-ai-recap-act') !== 'gen' || t.disabled) return;
        var 当 = 盒.__前情档, 位 = 盒.__前情位, 身 = 盒.__前情身份;
        if (!当) return;
        var 输 = 盒.querySelector('[data-ai-recap-out="1"]');
        var 说 = 盒.querySelector('[data-ai-recap-note="1"]');
        var 角色 = 身 && 身.角色 ? 身.角色 : '存档';
        var 会话 = (身 && 身.会话 ? 身.会话 : '快照') + '@' + (当.时间 || '');
        t.disabled = true;
        if (说) 说.textContent = '正在核对 AI 摘要能力…';
        if (输) 输.textContent = '';
        检查可用().then(function (能) {
          if (!能 || !能.可用) {
            t.disabled = false;
            if (说) 说.textContent = (能 && 能.原因) || 不可用原因();
            if (输) 输.textContent = '已保留存档原文；读档续演不会因为不能生成摘要而中断。';
            return;
          }
          if (说) 说.textContent = '正在整理…';
          return 整理(角色, 会话, { 档: 当, 键: 状态键(角色, 会话) }).then(function (r) {
            t.disabled = false;
            r = r || {};
            var 本次成功 = r.生成成功 === true;
            var 失败类 = 文(r.失败类);
            var 本次失败 = r.生成失败 === true || 失败类 === '模型调用失败';
            var 摘要状态 = 文(r.摘要状态 || r.回退状态);
            var 原文回退 = r.原文回退 === true || 摘要状态 === '原文回退';
            var 沿用上次 = !本次成功 && !!r.摘要 && (摘要状态 === '沿用上次摘要' || 本次失败 || 失败类 === '模型未配置' || r.生成状态 === '无需整理' || r.生成状态 === '未达整理批');
            if (说) {
              var 状 = [];
              if (本次成功) 状.push('本次生成：成功');
              else if (本次失败) 状.push('本次生成：失败（' + (失败类 || '模型调用失败') + '）');
              else if (失败类 === '模型未配置') 状.push('本次生成：未调用模型（模型未配置）');
              else if (r.生成状态) 状.push('本次生成：' + r.生成状态 + '（未确认生成新摘要）');
              else 状.push('本次生成：旧结果未提供状态，不能仅凭现有摘要认定已生成');
              if (r.原因 && !本次成功) 状.push('原因：' + r.原因);
              if (r.摘要) {
                if (本次成功) 状.push('摘要：本次生成');
                else if (沿用上次) 状.push('摘要：沿用上次（不是本次生成）');
                else 状.push('摘要：显示已有内容，生成时间未标明');
              } else if (原文回退 || 本次失败 || 失败类 === '模型未配置') 状.push('摘要：无，按原文回退');
              if (r.保存状态 === '保存失败' || r.保存成功 === false) 状.push('保存：失败（' + (文(r.保存原因) || '原因未提供') + '）');
              else if (r.保存状态 === '保存成功' || r.保存成功 === true) 状.push('保存：成功');
              else 状.push('保存：旧结果未提供状态，不能确认已保存');
              if (r.摘要) 状.push('来源：' + 文(r.来源 || '未标明') + ' · 已整理 ' + (Number(r.已整理条数) || 0) + ' 条 · 尾部原文 ' + (r.尾部 || []).length + ' 条');
              说.textContent = 状.join(' · ');
            }
            if (输) {
              var 行 = [];
              if (r.摘要) {
                行.push(本次成功 ? '（本次生成的 AI 前情摘要）' : (沿用上次 ? '（沿用上次摘要，不是本次新生成）' : '（现有摘要，旧结果未标明是否本次生成）'));
                行.push(r.摘要);
              }
              var 要 = 从存档要点(当);
              if (要.length) { 行.push(''); 行.push(原文回退 || !r.摘要 ? '（原文备份：存档原文要点）' : '（存档原文要点）'); for (var i = 0; i < 要.length; i++) 行.push('· ' + 要[i]); }
              if ((r.尾部 || []).length) {
                行.push(''); 行.push(原文回退 || !r.摘要 ? '（原文备份：未整理尾部，原文保留）' : '（未整理尾部，原文保留）');
                var 尾 = r.尾部.slice(-6);
                for (var j = 0; j < 尾.length; j++) 行.push(消息行(尾[j]));
              }
              输.textContent = 行.join('\n') || (r.原因 || '没有可显示的内容');
            }
          });
        }).catch(function () {
          t.disabled = false;
          if (说) 说.textContent = '本次 AI 摘要请求失败，请重试。';
          if (输) 输.textContent = '已保留存档原文；读档续演不会因为不能生成摘要而中断。';
        });
      });
    }
  }

  return {
    版本: 版本, 标记: 标记,
    可用: 可用, 不可用原因: 不可用原因, 状态: 状态,
    认宿主: 认宿主, 检查可用: 检查可用,
    无消息生成: async function (提示) {
      const 选项 = { max_tokens: 180 };
      if (取生成函数()) return 调模型(提示, 选项);
      const 能力 = await 探测宿主摘要能力();
      return 能力.生成方法 ? 调宿主模型(提示, 选项, { 方法: 能力.生成方法, 形态: 'generate' }) : '';
    },
    取整段历史: 取整段历史, 从存档要点: 从存档要点,
    整理: 整理, 起始请求: 起始请求, 拼起始文本: 拼起始文本,
    挂前情盒: 挂前情盒, 状态键: 状态键,
    默认尾部条数: 默认尾部条数, 默认最小批: 默认最小批, 默认摘要字数: 默认摘要字数
  };
})();
