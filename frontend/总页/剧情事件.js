/* ============================================================
   剧情事件.js · 普通总页 / 自动战斗页的宿主适配层（T29）
   ------------------------------------------------------------
   这一层只做「读宿主 → 调 prototype/剧情事件.js → 一次 merge」。
   它不画界面、不判断规则；规则全在 prototype/剧情事件.js。

   安全边界（2026-11-26 修正）：
     · getState 失败 / 缺 API 一律中止，绝不拿 {} 当空库存去合并；
     · 消息读取失败不伪装成空历史，按宿主 getPage / list / current 合同回退；
     · 只认当前会话、role=assistant、status=complete、有宿主稳定 id 的消息；
     · 事件键只用宿主消息 id，不用正文哈希兜底；
     · 旧卡 / 重开首次运行只写启用游标，不补发历史；之后只处理序号大于
       游标的新消息；
     · 不装 MutationObserver、不按可见区域重绘或翻历史触发；只留显式扫
       入口 + 启动时一次安全恢复（遵守自动扫描配置）；
     · 同源且 navigator.locks 可用、origin 非 null 时，用稳定「作品 + 会话」
       键把读变量 → 计算 → 写前重读 → merge / 回读放进同一临界区；锁外先
       取会话，锁内再核对会话与原消息身份。没有 Web Locks 时保留原写前
       重读 / 回读，并在状态 / 结果里明确标记「多窗不保证」。
   ============================================================ */
(function (根) {
  'use strict';

  /* CARDINFO 在 head 之后才注入；配置必须每次现读，不能在脚本加载时定型。 */
  function 取配置() {
    var c = 根.CARDINFO && 根.CARDINFO.剧情事件;
    if (!c && 根.CARDINFO && 根.CARDINFO.战斗模组) c = 根.CARDINFO.战斗模组.剧情事件;
    return c && typeof c === 'object' ? c : {};
  }

  var 忙 = false;
  var 上次指纹 = '';
  var 已启动 = false;
  var 状态 = {
    启动: false,
    扫描次数: 0,
    最近补丁: [],
    最近错误: '',
    最近跳过: '',
    最近暂缓: [],
    启用边界: null,
    上次扫描时间: '',
    上次会话: '',
    回读警告: '',
    锁方式: '',
    多窗不保证: false
  };

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 是对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 有键(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k) }
  function 拍平(源, 点前, 粘前, 出) {
    if (!源 || typeof 源 !== 'object') return 出;
    Object.keys(源).forEach(function (k) {
      var v = 源[k];
      var 点键 = 点前 ? (点前 + '.' + k) : k;
      var 粘键 = 粘前 ? (粘前 + k) : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) 拍平(v, 点键, 粘键, 出);
      else {
        if (!(点键 in 出)) 出[点键] = v;
        if (!(粘键 in 出)) 出[粘键] = v;
      }
      if (!点前 && !(k in 出)) 出[k] = v;
    });
    return 出;
  }
  function 指纹(列, 会话, 接管队伍, 战斗包) {
    return 会话 + '|' + (接管队伍 ? '1' : '0') + '|' + (战斗包 ? '1' : '0') + '|' +
      列.map(function (m) {
        return 文(m.id) + ':' + 文(m.角) + ':' + 文(m.状态) + ':' +
          (Number.isFinite(m.序) ? m.序 : '') + ':' + 文(m.文).length;
      }).join('|');
  }
  function 作品标识() {
    try {
      var 身份 = 根.__ElecKoiCardIdentity;
      if (身份 && (身份.作品id || 身份.作品ID)) return 身份.作品id || 身份.作品ID;
    } catch (e0) {}
    var 卡 = 根.CARDINFO || {};
    var 标 = 卡.作品标识;
    return (标 && (标.作品id || 标.作品ID)) || 卡.name || 卡.名称 || '';
  }

  /* 与项目现有普通剧情桥同一判据：navigator.locks 可用且 origin 非 null
     才走同源 Web Locks；不在 file:// / origin null 下假装有跨窗锁。 */
  function 可取锁() {
    try {
      var 导 = 根.navigator, 址 = 根.location;
      return !!(导 && 导.locks && typeof 导.locks.request === 'function' &&
        址 && typeof 址.origin === 'string' && 址.origin !== 'null');
    } catch (e) { return false }
  }
  /* 锁键只用稳定的作品标识 + 会话，不拼凭据、URL、正文或时间。 */
  function 账本锁键(会话) {
    return '剧情事件账本:' + (文(作品标识()) || '未命名作品') + ':' + 文(会话);
  }
  function 标并发(果, 可锁) {
    if (!果 || typeof 果 !== 'object') return 果;
    if (可锁) {
      果.并发保证 = '同源Web Locks';
      果.多窗不保证 = false;
    } else {
      果.多窗不保证 = true;
      果.并发保证 = '仅单窗（写前重读/回读）';
    }
    return 果;
  }
  async function 串行账本(键, 工作) {
    if (!可取锁()) return 标并发(await 工作(), false);
    return 标并发(await 根.navigator.locks.request(键, 工作), true);
  }

  function 模式() {
    var m = 根.CARDINFO && 根.CARDINFO.战斗模组 && 根.CARDINFO.战斗模组.模式;
    if (!m && 根.__战斗包) m = 根.__战斗包.id || (根.__战斗包.原 && 根.__战斗包.原.id);
    return 文(m).toLowerCase();
  }
  function 是宝可梦() { return 模式() === 'pokemon' || 模式() === '宝可梦' }

  /* T29：有战斗页的卡由战斗页自己接 G / J；适配层只在纯普通剧情页运行。 */
  function 是战斗页() {
    try { if (根.__剧情事件战斗页 === true) return true; } catch (e) {}
    /* 注意：普通页也会挂 __战斗包 / __战斗运行时（按需内联战斗），
       不能用它们判「实际战斗页」；只认战斗页自己的标记 / API / 外壳。 */
    try { if (根.战斗页) return true; } catch (e) {}
    try { if (typeof document !== 'undefined' && document.getElementById('bt-shell')) return true; } catch (e) {}
    return false;
  }

  function 应接管队伍() {
    var 配 = 取配置();
    return 配.接管队伍 === true || 配.受管收服 === true || 根.__剧情事件接管队伍 === true;
  }

  /* 有战斗页 = 战斗页已有自己的 @@G / @@J 落账路径。适配层整段跳过；
     普通页即使有 `战斗模组.剧情事件` 配置，也没有战斗页的 G/J 入口。 */
  function 有战斗包() {
    return 是战斗页();
  }

  function 规整消息(m) {
    if (!m || typeof m !== 'object') return null;
    var c = m.content;
    if (c && typeof c === 'object') {
      c = c.text != null ? c.text : (c.body != null ? c.body : c.content);
    }
    if (c == null) c = m.text != null ? m.text : m.body;
    /* 只认宿主 AuthorMessage.id；不允许 sequence / 正文代替消息身份。 */
    return {
      id: 文(m.id),
      角: 文(m.role).toLowerCase(),
      文: 文(c),
      状态: 文(m.status).toLowerCase(),
      序: (m.sequence != null && m.sequence !== '') ? Number(m.sequence) : NaN,
      会话: 文(m.conversationId),
      轮: 文(m.turnId),
      时间: 文(m.createdAt),
      原文: typeof c === 'string' ? c : '',
      开场ID: 文(m.selectedOpeningId),
      快照: m.variableState
    };
  }

  function 解列(r) {
    if (是数组(r)) return r;
    if (是对象(r) && 是数组(r.items)) return r.items;
    if (是对象(r) && 是数组(r.messages)) return r.messages;
    return null;
  }

  /* 宿主合同：
       getPage() -> { items, hasMore, beforeSequence }（已加载消息 + 历史游标）
       list()    -> AuthorMessage[]（当前视图已加载的消息）
       current() -> AuthorMessage | null（最后一条）
     同时有 getPage / list 时取并集（同 id 以后读到的为准），避免一个接口
     只给分页窗口而漏掉另一份已加载消息。一个接口失败、另一个成功但为空时
     不当作空历史，直接失败；只有所有可用接口都成功读到空列表才算没有消息。 */
  async function 读消息(api) {
    var M = api && api.messages;
    if (!M) return { 好: false, 因: '宿主消息接口不可用' };
    var 源们 = [], 错 = [], 页 = null, 成功 = 0;
    async function 试(名, 调用, 是页) {
      try {
        var r = await 调用();
        var 列 = 名 === 'current'
          ? (r == null ? [] : (是对象(r) ? [r] : null))
          : 解列(r);
        if (!列) { 错.push(名 + ' 返回形状无效'); return; }
        成功++;
        if (是页) 页 = r;
        源们.push({ 名: 名, 列: 列 });
      } catch (e) {
        错.push(名 + '：' + 文(e && e.message || e));
      }
    }
    if (typeof M.getPage === 'function') await 试('getPage', function () { return M.getPage() }, true);
    if (typeof M.list === 'function') await 试('list', function () { return M.list() }, false);
    if (!成功 && typeof M.current === 'function') {
      await 试('current', function () { return M.current() }, false);
    }
    if (!成功) return { 好: false, 因: '读取消息失败：' + (错.join('；') || '没有可用接口') };

    var 出 = [], 位 = Object.create(null);
    源们.forEach(function (源) {
      (源.列 || []).forEach(function (m) {
        var k = 文(m && m.id);
        if (k && Object.prototype.hasOwnProperty.call(位, k)) {
          /* 后读到的接口覆盖先读到的同 id，避免用旧分页里的过期状态。 */
          出[位[k]] = m;
          return;
        }
        if (k) 位[k] = 出.length;
        出.push(m);
      });
    });
    var 列 = 出.map(规整消息).filter(Boolean);
    if (!列.length && 错.length) {
      return { 好: false, 因: '读取消息失败（部分接口异常）：' + 错.join('；') };
    }
    return {
      好: true,
      列: 列,
      来源: 源们.map(function (x) { return x.名 }).join('+'),
      hasMore: 是对象(页) && 页.hasMore === true,
      beforeSequence: 是对象(页) && Number.isSafeInteger(页.beforeSequence) ? 页.beforeSequence : null
    };
  }

  async function 读身份(api) {
    if (!api || !api.context || typeof api.context.current !== 'function') {
      return { 好: false, 因: '宿主没有 context.current' };
    }
    try {
      var c = await api.context.current();
      var 会 = 文(c && c.conversationId);
      if (!会) return { 好: false, 因: '没有有效的当前会话' };
      return { 好: true, 会话: 会, 角色: 文(c && c.characterId), 上下文: c };
    } catch (e) {
      return { 好: false, 因: '读取会话失败：' + 文(e && e.message || e) };
    }
  }
  function 同身份(a, b) {
    if (!a || !b || !a.会话 || !b.会话) return false;
    if (a.会话 !== b.会话) return false;
    /* 两边任一带角色 ID 时都必须一致；缺一边也不拿它猜。 */
    if ((a.角色 || b.角色) && a.角色 !== b.角色) return false;
    return true;
  }

  /* 严格消息筛：只接受当前会话里已完成的 assistant，且有宿主稳定 id。 */
  function 消息问题(m, 会话) {
    if (!m || !m.id) return '缺少宿主消息ID';
    if (!m.会话) return '消息缺少会话标识';
    if (m.会话 !== 会话) return '消息不属于当前会话';
    if (m.角 !== 'assistant') return '不是 assistant';
    if (m.状态 !== 'complete') return '消息尚未完成';
    if (!m.文) return '消息正文为空';
    if (/〔本轮输出已取消/.test(m.文)) return '消息已取消';
    return '';
  }

  function 同一条消息(a, b) {
    return !!a && !!b &&
      a.id === b.id && a.会话 === b.会话 && a.角 === b.角 &&
      a.状态 === b.状态 && String(a.序) === String(b.序);
  }

  /* 锁内再读一次消息，确认本次要处理的原消息仍在当前视图且身份未变；
     只核对宿主 id / 会话 / 角色 / 状态 / 序号，不用正文或时间做身份。 */
  async function 核对消息身份(api, 期望列, 会话) {
    var 新读 = await 读消息(api);
    if (!新读.好) return { 好: false, 因: 新读.因 };
    var 位 = Object.create(null);
    (新读.列 || []).forEach(function (m) { if (m && m.id) 位[m.id] = m; });
    var 期望 = 期望列 || [];
    for (var i = 0; i < 期望.length; i++) {
      var 旧 = 期望[i];
      if (!旧 || !旧.id) return { 好: false, 因: '原消息缺少宿主ID，未入账' };
      if (!旧.会话 || 旧.会话 !== 会话) return { 好: false, 因: '原消息不属于当前会话' };
      var 新 = 位[旧.id];
      if (!新) return { 好: false, 因: '原消息已不在当前视图，稍后重试', 可重试: true };
      if (!同一条消息(旧, 新)) {
        return { 好: false, 因: '原消息身份已改变，稍后重试', 可重试: true };
      }
    }
    if (!期望.length && (新读.列 || []).length) {
      return { 好: false, 因: '消息列表已变化，稍后重试', 可重试: true };
    }
    return { 好: true };
  }

  /* getState 失败 / 缺 API 必须返回失败，不能返回 {}。否则历史会被当成
     「空库存」重新结算，整本战利档 / 背包会被新补丁覆盖。 */
  async function 读变量(api) {
    if (!api || !api.variables || typeof api.variables.getState !== 'function') {
      return { 好: false, 因: '宿主没有 variables.getState' };
    }
    var 原;
    try { 原 = await api.variables.getState(); }
    catch (e) { return { 好: false, 因: '读取变量失败：' + 文(e && e.message || e) }; }
    if (!原 || typeof 原 !== 'object' || 是数组(原)) {
      return { 好: false, 因: '变量状态形状无效' };
    }
    try { return { 好: true, 值: 拍平(原, '', '', {}), 原: 原 }; }
    catch (e) { return { 好: false, 因: '变量状态无法拍平：' + 文(e && e.message || e) }; }
  }

  /* 卡没声明账本时，宿主 merge 会静默忽略；直接安全跳过，不反复尝试写入。
     getConfig 不可用时返回 null（未知），仍按原流程走并由回读兜底。 */
  async function 账本已声明(api) {
    if (!api || !api.variables || typeof api.variables.getConfig !== 'function') return null;
    try {
      var c = await api.variables.getConfig();
      if (!c || !是数组(c.variables)) return null;
      return c.variables.some(function (v) {
        if (!v) return false;
        var 名 = 文(v.title || v.id);
        return 名 === '剧情事件_操作账' && v.enabled !== false;
      });
    } catch (e) { return null }
  }

  function 队伍来源() {
    var C = 根.CARDINFO || {};
    var 模 = C.战斗模组;
    var 模队 = (模 && 是数组(模.队伍)) ? 模.队伍 : null;
    var 顶队 = 是数组(C.队伍) ? C.队伍 : null;
    if (模队 && 模队.length) return 模队;
    if (顶队 && 顶队.length) return 顶队;
    return 模队 || 顶队 || undefined;
  }

  function 造环境(变量, 会话) {
    return {
      卡: 根.CARDINFO || {},
      作品标识: 作品标识(),
      会话: 会话,
      变量: 变量,
      战利档: 变量['战利_档'],
      背包: 变量['战斗_背包'],
      灵石账: 变量['灵石_账'],
      材料库: 变量['材料_库存'],
      队伍名们: 变量['队伍_名们'],
      队伍档: 变量['队伍_档'],
      操作账: 变量['剧情事件_操作账'],
      队伍来源: 队伍来源(),
      包id: 模式(),
      义: (根.__战斗包 && (根.__战斗包.原 || 根.__战斗包)) || null,
      跳过获赠: 有战斗包(),
      允许宝可梦: false
    };
  }

  /* 多消息不能各自从同一份旧状态起算，否则后一条的补丁会盖掉前一条。
     每处理一条就把补丁回灌到「当前状态」，最后合并成一份总补丁。 */
  function 回灌(当前, 补) {
    if (!补) return;
    function 设(键, 值, 变量键) {
      if (值 === undefined) return;
      当前[键] = 值;
      if (当前.变量 && 变量键) 当前.变量[变量键] = 值;
    }
    设('战利档', 补['战利_档'], '战利_档');
    设('背包', 补['战斗_背包'], '战斗_背包');
    设('灵石账', 补['灵石_账'], '灵石_账');
    设('材料库', 补['材料_库存'], '材料_库存');
    设('队伍名们', 补['队伍_名们'], '队伍_名们');
    设('队伍_名们', 补['队伍_名们'], '队伍_名们');
    设('队伍档', 补['队伍_档'], '队伍_档');
    设('操作账', 补['剧情事件_操作账'], '剧情事件_操作账');
  }

  function 有队伍键(补) { return !!(补 && (有键(补, '队伍_名们') || 有键(补, '队伍_档'))) }
  function 去掉队伍键(补) {
    var 出 = Object.assign({}, 补);
    delete 出['队伍_名们']; delete 出['队伍_档'];
    return 出;
  }

  function 汇总(列, 环境, 接管队伍) {
    var 补丁 = {}, 行 = [], 圆场 = [], 决定 = [], 已处理 = {}, 暂缓 = [];
    var 模块 = 根.剧情事件;
    if (!模块 || typeof 模块.处理消息 !== 'function') {
      return { 补丁: 补丁, 行: 行, 圆场: 圆场, 决定: 决定, 已处理: 已处理, 暂缓: 暂缓, 跳过: true, 因: '剧情事件模块未加载' };
    }
    var 当前 = Object.assign({}, 环境);
    当前.变量 = Object.assign({}, 环境.变量 || {});
    var 最大序 = null, 最大ID = '', 阻断序 = null;
    列.forEach(function (m) {
      if (!m || !m.id) throw new Error('缺少宿主消息ID');
      var 果 = 模块.处理消息(m, Object.assign({}, 当前, {
        消息ID: m.id, 消息文本: m.文, 消息序: m.序,
        作品标识: 当前.作品标识, 会话: 当前.会话,
        接管队伍: 接管队伍, 受管收服: 接管队伍,
        跳过队伍: !接管队伍
      }));
      if (!果) throw new Error('剧情事件没有返回结果：' + m.id);
      if (果.跳过) throw new Error('剧情事件跳过：' + (果.因 || m.id));
      var 本暂缓 = 是数组(果.暂缓) ? 果.暂缓 : [];
      if (!接管队伍) {
        本暂缓 = 本暂缓.filter(function (d) { return d && d.类别 !== '队伍' && d.类别 !== '离队' });
      }
      if (本暂缓.length) {
        暂缓.push.apply(暂缓, 本暂缓);
        if (阻断序 == null && Number.isFinite(m.序)) 阻断序 = m.序;
      }
      if (!接管队伍) {
        /* 旧扫入队还在跑时，队伍交给旧路径，避免两套写同一变量。 */
        果 = Object.assign({}, 果, {
          补丁: 有队伍键(果.补丁) ? 去掉队伍键(果.补丁) : 果.补丁,
          决定: (果.决定 || []).filter(function (d) { return d.类别 !== '队伍' && d.类别 !== '离队' })
        });
        果.行 = (果.行 || []).filter(function (t) { return !/^入队：|^离队：/.test(t) });
      }
      Object.keys(果.补丁 || {}).forEach(function (k) { 补丁[k] = 果.补丁[k] });
      回灌(当前, 果.补丁);
      行.push.apply(行, 果.行 || []);
      圆场.push.apply(圆场, 果.圆场 || []);
      决定.push.apply(决定, 果.决定 || []);
      已处理[m.id] = true;
      if (阻断序 == null && Number.isFinite(m.序) && (最大序 == null || m.序 > 最大序)) {
        最大序 = m.序; 最大ID = m.id;
      }
    });
    return {
      补丁: 补丁, 行: 行, 圆场: 圆场, 决定: 决定, 已处理: 已处理,
      暂缓: 暂缓, 阻断序: 阻断序, 最大序: 最大序, 最大ID: 最大ID
    };
  }

  function 读账状态(变量值) {
    var 模块 = 根.剧情事件;
    var 值 = 变量值 && 变量值['剧情事件_操作账'];
    try {
      if (模块 && typeof 模块.读操作账状态 === 'function') {
        var 果 = 模块.读操作账状态(值);
        if (!果 || !果.好) return { 好: false, 因: (果 && 果.因) || '剧情事件_操作账格式无效' };
        return { 好: true, 账: 果.账 };
      }
      return { 好: true, 账: 模块.读操作账(值) };
    } catch (e) {
      return { 好: false, 因: '剧情事件_操作账读取失败：' + 文(e && e.message || e) };
    }
  }

  function 账事件相同(a, b) {
    var ka = Object.keys(a || {}).filter(function (k) { return k.charAt(0) !== '$' });
    var kb = Object.keys(b || {}).filter(function (k) { return k.charAt(0) !== '$' });
    if (ka.length !== kb.length) return false;
    return ka.every(function (k) {
      return Object.prototype.hasOwnProperty.call(b, k) && !!a[k] === !!b[k];
    });
  }

  function 账含键(变量值, 期望串) {
    try {
      var 模块 = 根.剧情事件;
      var 现在 = 变量值 && 变量值['剧情事件_操作账'];
      if (!现在 || !期望串) return false;
      var a = 模块.读操作账(现在);
      var b = 模块.读操作账(期望串);
      var 键们 = Object.keys(b).filter(function (k) { return k.charAt(0) !== '$' });
      if (!键们.length) return true;
      return 键们.every(function (k) {
        return Object.prototype.hasOwnProperty.call(a, k) && !!a[k] === !!b[k];
      });
    } catch (e) { return false }
  }

  function 游标相符(变量值, 期望) {
    if (!期望) return true;
    try {
      var 现 = 根.剧情事件.读游标(变量值 && 变量值['剧情事件_操作账']);
      if (!现 || 现.会话 !== 期望.会话 || 现.序 < 期望.序) return false;
      if (期望.空档 === true && 现.序 === 期望.序 && 现.空档 !== true) return false;
      return true;
    } catch (e) { return false }
  }

  function 带游标(账串, 会话, 序, 消息ID) {
    var 模块 = 根.剧情事件;
    var 账 = 模块.读操作账(账串);
    var 旧 = 模块.读游标(账);
    var 基序 = (旧 && 旧.会话 === 会话) ? 旧.序 : -1;
    var 新序 = Math.max(基序, 序);
    var 新ID = (新序 === 序 && 消息ID) ? 消息ID : ((旧 && 旧.会话 === 会话 && 旧.序 === 新序) ? 旧.消息ID : '');
    var 新空档 = (旧 && 旧.会话 === 会话 && 新序 === 旧.序) ? 旧.空档 : false;
    模块.写游标(账, { 会话: 会话, 序: 新序, 消息ID: 新ID, 时间: new Date().toISOString(), 空档: 新空档 });
    return { 账: 账, 串: 模块.写操作账(账), 游标: { 会话: 会话, 序: 新序, 消息ID: 新ID, 空档: 新空档 } };
  }

  function 暂缓因(暂缓) {
    return (暂缓 || []).map(function (x) { return x && (x.因 || x.话) }).filter(Boolean).join('；') || '依赖未就绪';
  }

  function 记成功(跳过, 补丁键, 会话) {
    状态.扫描次数++;
    状态.最近补丁 = 补丁键 || [];
    状态.最近错误 = '';
    状态.最近跳过 = 跳过 || '';
    状态.最近暂缓 = [];
    状态.回读警告 = '';
    状态.上次扫描时间 = new Date().toISOString();
    状态.上次会话 = 会话 || '';
  }

  async function 写补丁(api, 身份, 补丁, 期望游标) {
    if (!api || !api.variables || typeof api.variables.merge !== 'function') {
      return { 好: false, 因: '宿主没有 variables.merge' };
    }
    var 前 = await 读身份(api);
    if (!前.好) return { 好: false, 因: 前.因 };
    if (!同身份(身份, 前)) return { 好: false, 因: '会话已改变，未入账' };
    var 接受 = null, 抛错 = null;
    try { 接受 = await api.variables.merge(补丁); }
    catch (e) { 抛错 = e; }
    var 回 = await 读变量(api);
    if (!回.好) {
      return {
        好: false,
        因: (抛错 ? ('保存失败且回读失败：' + 文(抛错 && 抛错.message || 抛错) + '；') : '保存后回读失败：') + 回.因,
        已写入: !抛错
      };
    }
    if (!账含键(回.值, 补丁['剧情事件_操作账'])) {
      return {
        好: false,
        因: 抛错 ? ('保存失败：' + 文(抛错 && 抛错.message || 抛错)) : '保存后账本未落盘',
        可重试: true
      };
    }
    if (!游标相符(回.值, 期望游标)) {
      return { 好: false, 因: '保存后游标未落盘', 可重试: true };
    }
    var 后 = await 读身份(api);
    if (!后.好) return { 好: false, 因: 后.因, 已写入: true };
    if (!同身份(身份, 后)) return { 好: false, 因: '会话已改变，写入结果不回填', 已写入: true };
    var 警告 = '';
    if (!接受 || typeof 接受 !== 'object' || 是数组(接受)) {
      警告 = '宿主未返回接受的变量，已按回读确认';
    } else {
      var 缺 = Object.keys(补丁).filter(function (k) { return 接受[k] !== 补丁[k] });
      if (缺.length) 警告 = '回读与接受值不完全一致：' + 缺.join(',');
    }
    return { 好: true, 值: 回.值, 接受: 接受, 回读确认: true, 警告: 警告 };
  }

  /* 旧卡 / 重开：第一次运行不消费历史。游标取当前已加载消息里
     非「未完成 assistant」的最大序号；有更早历史时还要拿宿主分页游标兜底。 */
  function 基线(列, 会话, 读) {
    var 最大 = 0, 最大ID = '';
    (列 || []).forEach(function (m) {
      if (!m || m.会话 !== 会话 || !Number.isFinite(m.序)) return;
      /* 还在生成的消息不能被游标跨过去，否则完成时会被当成历史。 */
      if (m.角 === 'assistant' && m.状态 !== 'complete') return;
      if (m.序 > 最大) { 最大 = m.序; 最大ID = m.id; }
    });
    var 有未完成 = (列 || []).some(function (m) { return m && m.角 === 'assistant' && m.状态 !== 'complete' });
    if (读 && 读.hasMore === true) {
      if (!Number.isSafeInteger(读.beforeSequence)) {
        return { 好: false, 因: '历史存在但宿主没有给出分页游标，无法建立启用边界' };
      }
      if (最大 === 0) {
        /* 当前页可能只有一条正在生成的助手消息；它自己的序号不能挡自己。 */
        最大 = Math.max(0, 读.beforeSequence - 1);
      } else if (读.beforeSequence > 最大) {
        最大 = 读.beforeSequence; 最大ID = '';
      }
    }
    if (最大 === 0 && 有未完成 && (!读 || 读.来源 === 'current' || 读.hasMore !== false)) {
      return { 好: false, 因: '只能看到未完成的助手消息，无法确定历史边界' };
    }
    return { 好: true, 序: 最大, 消息ID: 最大ID };
  }

  /* 基线时把当前历史消息里已经出现过的声明键全部记成 0（已决定 / 不补发）。
     这样即使以后游标被异常回退，旧消息也不会重新发奖；新消息仍有新键。 */
  function 历史键们(列, 会话) {
    var 模块 = 根.剧情事件, P = 根.输出协议, 出 = [];
    if (!模块 || typeof 模块.事件键 !== 'function' || !P || typeof P.解析 !== 'function') return 出;
    (列 || []).forEach(function (m) {
      if (消息问题(m, 会话)) return;
      var r;
      try { r = P.解析(m.文); } catch (e) { return; }
      var 环境 = {
        作品标识: 作品标识(),
        会话: 会话,
        消息ID: m.id,
        消息文本: m.文,
        消息序: m.序
      };
      (r.得 || []).forEach(function (件, i) {
        if (!件) return;
        if (['物品', '灵石', '材料'].indexOf(文(件.类)) < 0) return;
        var k = 模块.事件键(环境, '得', i);
        if (k) 出.push(k);
      });
      (r.入 || []).forEach(function (项, i) {
        var k = 模块.事件键(环境, '入', i);
        if (k) 出.push(k);
      });
      (r.离 || []).forEach(function (名, i) {
        var k = 模块.事件键(环境, '离', i);
        if (k) 出.push(k);
      });
    });
    return 出;
  }

  async function 建启用边界(api, 身份, 列, 读, 签名) {
    var 模块 = 根.剧情事件;
    var 会话 = 身份.会话;
    var 基 = 基线(列, 会话, 读);
    if (!基.好) return { 好: false, 因: 基.因 };
    /* 写前再读一次：别的窗口可能已经建好边界，不能把它的账覆盖回更小。 */
    var 最新 = await 读变量(api);
    if (!最新.好) return { 好: false, 因: 最新.因 };
    var 最新账 = 读账状态(最新.值);
    if (!最新账.好) return { 好: false, 因: 最新账.因 };
    var 最游 = 模块.读游标(最新账.账);
    if (最游 && 最游.会话 === 会话) {
      上次指纹 = 签名;
      记成功('另一窗口已建立启用边界', [], 会话);
      return { 好: true, 跳过: '另一窗口已建立启用边界', 启用边界: 最游, 回读确认: true };
    }
    var 账 = Object.assign(Object.create(null), 最新账.账);
    历史键们(列, 会话).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(账, k)) 账[k] = 0;
    });
    var 空档 = 基.序 === 0;
    var 游 = { 会话: 会话, 序: 基.序, 消息ID: 基.消息ID, 时间: new Date().toISOString(), 空档: 空档 };
    模块.写游标(账, 游);
    var 补 = { '剧情事件_操作账': 模块.写操作账(账) };
    var 写 = await 写补丁(api, 身份, 补, 游);
    if (!写.好) {
      状态.最近错误 = 写.因 || '启用边界写入失败';
      return { 好: false, 因: 状态.最近错误 };
    }
    上次指纹 = 签名;
    记成功(列.length ? '已建立启用边界，不补发历史' : '已建立启用游标', [], 会话);
    状态.启用边界 = 游;
    return { 好: true, 跳过: 状态.最近跳过, 启用边界: 游, 写入: true, 回读确认: 写.回读确认 };
  }

  /* 账本临界区：读变量 → 计算 → 写前重读 → merge / 回读必须连续执行。
     锁外只读会话、消息和指纹；锁内先核会话，再核原消息身份，最后才拿
     最新变量重算，避免两个同源窗口互相覆盖不同事件的库存。 */
  async function 账本事务(api, 身份, 列, 读, 签名, 接管队伍) {
    var 模块 = 根.剧情事件;
    var 会话 = 身份.会话;
    var 变量 = await 读变量(api);
    if (!变量.好) return { 好: false, 因: 变量.因 };
    var 账面 = 读账状态(变量.值);
    if (!账面.好) return { 好: false, 因: 账面.因 };
    var 游标 = 模块.读游标(账面.账);
    if (!游标 || 游标.会话 !== 会话) {
      var 核边 = await 核对消息身份(api, 列, 会话);
      if (!核边.好) return 核边;
      return await 建启用边界(api, 身份, 列, 读, 签名);
    }

    var 候选 = [], 未序 = 0;
    列.forEach(function (m) {
      var 问 = 消息问题(m, 会话);
      if (问) return;
      if (!Number.isFinite(m.序)) { 未序++; return; }
      if (m.序 <= 游标.序) return;
      /* 空档启用（启动时宿主还没加载出历史）时，再用 createdAt 挡一次：
         创建时间早于启用时刻的消息仍算历史，不补发。 */
      if (游标.空档 === true) {
        var 启 = Date.parse(游标.时间), 生 = Date.parse(m.时间);
        if (!isFinite(启) || !isFinite(生) || 生 < 启) return;
      }
      候选.push(m);
    });
    if (!候选.length) {
      上次指纹 = 签名;
      记成功('没有新的完成 assistant 消息', [], 会话);
      return { 好: true, 跳过: 状态.最近跳过, 游标: 游标, 未有序号: 未序 };
    }
    候选.sort(function (a, b) { return a.序 - b.序 });

    var 果 = 汇总(候选, 造环境(变量.值, 会话), 接管队伍);
    if (果.跳过) return { 好: false, 因: 果.因 || '剧情事件跳过' };
    var 暂缓 = 是数组(果.暂缓) ? 果.暂缓.slice() : [];
    if (!Object.keys(果.补丁 || {}).length) {
      if (暂缓.length) {
        状态.最近暂缓 = 暂缓.slice();
        状态.最近错误 = '事件暂缓：' + 暂缓因(暂缓);
        return { 好: false, 因: 状态.最近错误, 暂缓: 暂缓, 可重试: true };
      }
      上次指纹 = 签名;
      记成功('没有新决定', [], 会话);
      return { 好: true, 跳过: '没有新决定', 决定: 果.决定, 游标: 游标, 未有序号: 未序 };
    }
    var 最大序 = 果.最大序 == null ? 游标.序 : Math.max(游标.序, 果.最大序);
    var 最大ID = 果.最大序 == null ? 游标.消息ID : 果.最大ID;
    var 带 = 带游标(果.补丁['剧情事件_操作账'] || 变量.值['剧情事件_操作账'], 会话, 最大序, 最大ID);
    果.补丁['剧情事件_操作账'] = 带.串;

    /* 写前重读：若另一窗口（或其他写入方）已把同一新事件记进账，
       就按最新库存重算；模块会把已记账的键当重复跳过。 */
    var 最新 = await 读变量(api);
    if (!最新.好) return { 好: false, 因: 最新.因 };
    var 最新账 = 读账状态(最新.值);
    if (!最新账.好) return { 好: false, 因: 最新账.因 };
    var 最游 = 模块.读游标(最新账.账);
    if (最游 && 最游.会话 !== 会话) return { 好: false, 因: '变量账本会话与当前会话不一致' };
    var 最账 = 最新账.账;
    var 游变了 = !游标 ? !!最游 : (!最游 || 最游.会话 !== 游标.会话 ||
      最游.序 !== 游标.序 || 最游.空档 !== 游标.空档);
    var 账变了 = !账事件相同(账面.账, 最账);
    if (账变了 || 游变了) {
      果 = 汇总(候选, 造环境(最新.值, 会话), 接管队伍);
      if (果.跳过) return { 好: false, 因: 果.因 || '剧情事件跳过' };
      暂缓 = 是数组(果.暂缓) ? 果.暂缓.slice() : [];
      if (!Object.keys(果.补丁 || {}).length) {
        if (暂缓.length) {
          状态.最近暂缓 = 暂缓.slice();
          状态.最近错误 = '事件暂缓：' + 暂缓因(暂缓);
          return { 好: false, 因: 状态.最近错误, 暂缓: 暂缓, 可重试: true };
        }
        上次指纹 = 签名;
        记成功('另一窗口已入账', [], 会话);
        return { 好: true, 跳过: '另一窗口已入账', 回读确认: true, 决定: 果.决定, 游标: 最游 };
      }
      var 基序 = 最游 && 最游.会话 === 会话 ? 最游.序 : 游标.序;
      最大序 = 果.最大序 == null ? 基序 : Math.max(基序, 果.最大序);
      最大ID = 果.最大序 == null ? (最游 && 最游.会话 === 会话 ? 最游.消息ID : 游标.消息ID) : 果.最大ID;
      带 = 带游标(果.补丁['剧情事件_操作账'] || 最新.值['剧情事件_操作账'], 会话, 最大序, 最大ID);
      果.补丁['剧情事件_操作账'] = 带.串;
    }

    /* 写前最后再核一次原消息身份：锁内也可能遇到宿主编辑 / 切换视图，
       消息身份一变就不写，下一次扫描按新列表重来。 */
    var 核候 = await 核对消息身份(api, 候选, 会话);
    if (!核候.好) return 核候;

    var 写 = await 写补丁(api, 身份, 果.补丁, 带.游标);
    if (!写.好) {
      状态.最近错误 = 写.因 || '保存失败';
      return { 好: false, 因: 状态.最近错误, 补丁: 果.补丁, 已写入: !!写.已写入 };
    }
    if (暂缓.length) {
      /* 部分事件依赖未就绪：成功的那部分照常入账，但游标不跨过暂缓消息，
         下一次扫描会重试；已记的键会自动跳过，不会重复发。 */
      记成功('部分事件暂缓，稍后重试：' + 暂缓因(暂缓), Object.keys(果.补丁), 会话);
      状态.最近暂缓 = 暂缓.slice();
    } else {
      上次指纹 = 签名;
      记成功('已入账', Object.keys(果.补丁), 会话);
    }
    状态.启用边界 = 带.游标;
    状态.回读警告 = 写.警告 || '';
    try {
      console.info('[剧情事件] 已入账', Object.keys(果.补丁).join(','), (果.行 || []).join('；'));
    } catch (e2) {}
    return {
      好: true, 补丁: 果.补丁, 行: 果.行, 圆场: 果.圆场, 决定: 果.决定,
      游标: 带.游标, 回读确认: 写.回读确认, 警告: 写.警告,
      暂缓: 暂缓, 可重试: 暂缓.length > 0
    };
  }

  async function 扫(强制) {
    if (忙) return { 好: false, 因: '扫描进行中' };
    var 可锁 = 可取锁();
    状态.锁方式 = 可锁 ? '同源Web Locks' : '仅单窗（写前重读/回读）';
    状态.多窗不保证 = !可锁;
    if (根.__普通旧剧情事件 === false) return { 好: true, 跳过: '旧剧情结算未配置' };
    if (是宝可梦()) return { 好: true, 跳过: '宝可梦模式' };
    if (是战斗页()) return { 好: true, 跳过: '战斗页由战斗页处理' };
    if (根.__剧情事件暂停 === true) return { 好: true, 跳过: '已暂停' };
    if (!根.输出协议 || typeof 根.输出协议.解析 !== 'function') return { 好: false, 因: '输出协议未加载' };
    var 模块 = 根.剧情事件;
    if (!模块 || typeof 模块.处理消息 !== 'function' || typeof 模块.读游标 !== 'function') {
      return { 好: false, 因: '剧情事件模块未加载' };
    }
    var api = 根.__剧情事件API || null;
    if (!api && 根.ElecKoiReady && typeof 根.ElecKoiReady.then === 'function') {
      try { api = await 根.ElecKoiReady } catch (e) { return { 好: false, 因: '宿主初始化失败' } }
      根.__剧情事件API = api;
    }
    if (!api) return { 好: false, 因: '宿主 API 未就绪' };
    忙 = true;
    try {
      var 身份 = await 读身份(api);
      if (!身份.好) return { 好: false, 因: 身份.因 };
      var 会话 = 身份.会话;
      var 接管队伍 = 应接管队伍();
      var 战斗包 = 有战斗包();
      var 读 = await 读消息(api);
      if (!读.好) return { 好: false, 因: 读.因 };
      var 列 = 读.列;
      /* 严格会话核验：任何一条消息带别的会话就整次中止；缺会话也不猜。 */
      var 异 = 列.filter(function (m) { return m.会话 && m.会话 !== 会话 });
      if (异.length) return { 好: false, 因: '消息列表包含其它会话的消息' };
      if (列.some(function (m) { return !m.会话 })) return { 好: false, 因: '消息缺少会话标识，无法核验' };
      var 签名 = 指纹(列, 会话, 接管队伍, 战斗包);
      if (!强制 && 签名 === 上次指纹) return { 好: true, 跳过: '没有新消息' };
      var 声明 = await 账本已声明(api);
      if (声明 === false) {
        上次指纹 = 签名;
        记成功('卡未声明剧情事件_操作账，未入账', [], 会话);
        return { 好: true, 跳过: 状态.最近跳过, 未声明: true };
      }
      var 锁键 = 账本锁键(会话);
      return await 串行账本(锁键, async function () {
        var 锁内身份 = await 读身份(api);
        if (!锁内身份.好) return { 好: false, 因: 锁内身份.因 };
        if (!同身份(身份, 锁内身份)) return { 好: false, 因: '会话已改变，未入账' };
        return await 账本事务(api, 锁内身份, 列, 读, 签名, 接管队伍);
      });
    } catch (e) {
      var 因 = 文(e && e.message || e);
      状态.最近错误 = 因;
      return { 好: false, 因: 因 };
    } finally {
      忙 = false;
    }
  }

  var 信号账键 = '_事件信号运行';
  var 信号扫描 = null;
  function 解信号账(串) {
    try {
      var 账 = JSON.parse(串 || '{}');
      return 是对象(账) ? 账 : {};
    } catch (e) { return {} }
  }

  function 空信号账() {
    return { 版本: 1, 回复数: 0, 轮次: 0, 完成: {}, 活动: null, 待续: null };
  }

  function 消息转信号输入(m) {
    return { id: m.id, role: m.角, status: m.状态, content: m.原文, conversationId: m.会话, sequence: m.序 };
  }

  function 计算信号账(列, 读, 变量, 身份, 图, 引擎) {
    var 全列 = 列.filter(function (m) { return m.id && Number.isSafeInteger(m.序) })
      .sort(function (a, b) { return a.序 - b.序 });
    var 首用户 = 全列.find(function (m) { return m.角 === 'user' });
    var 候选 = 全列.filter(function (m) {
      if (消息问题(m, 身份.会话)) return false;
      return 首用户 ? m.序 > 首用户.序 : 读.hasMore && Number.isSafeInteger(读.beforeSequence);
    });
    if (全列.length <= 1 && !读.hasMore && (!全列.length || 全列[0].角 === 'assistant' && 全列[0].状态 === 'complete') &&
        !变量.值[信号账键] && typeof 引擎.准备事件开场 === 'function') {
      var 开场ID = 全列[0]?.开场ID || 文(变量.值._事件开场ID);
      if (开场ID) {
        var 开 = 引擎.准备事件开场(图, 变量.原, 开场ID, 身份.会话);
        if (开?.补丁?.[信号账键]) return {
          好: true, 账: 开.补丁[信号账键], 开场补丁: 开.补丁, 核验: 全列.at(-1)
        };
      }
    }
    var 原账 = 解信号账(变量.值[信号账键]);
    var 旧轨迹 = Array.isArray(原账.轨迹) ? 原账.轨迹 : [];
    var 旧空分支 = Object.keys(原账).length === 1 && Array.isArray(原账.轨迹) && !旧轨迹.length;
    var 可见 = new Set(候选.map(function (m) { return m.id }));
    var 最新 = 候选.at(-1);
    var 已在分支 = !原账.消息 || 可见.has(原账.消息);
    var 基账 = 旧空分支 ? 空信号账() : 原账;
    var 轨迹 = 旧轨迹.slice();
    if (!已在分支) {
      var 锚 = 旧轨迹.findLast(function (行) { return 可见.has(行.消息) });
      if (锚) {
        基账 = 锚;
        轨迹 = 旧轨迹.slice(0, 旧轨迹.indexOf(锚) + 1);
      } else if (!读.hasMore && 读.来源 !== 'current') {
        // 这个分支没有可沿用的旧消息，仍要保留战斗提交可识别的零回复游标。
        基账 = 空信号账();
        轨迹 = [];
      } else {
        var 快照 = 全列.find(function (m) {
          return 是对象(m.快照) && 是对象(解信号账(m.快照[信号账键])) &&
            解信号账(m.快照[信号账键]).消息;
        });
        if (!快照) return { 好: false, 因: '未取得当前历史分支的已确认事件进度' };
        基账 = 解信号账(快照.快照[信号账键]);
        if (!(基账.轮次 < 快照.序 || 基账.消息 === 快照.id)) return { 好: false, 因: '分支快照和消息身份不一致' };
        轨迹 = Array.isArray(基账.轨迹) ? 基账.轨迹.slice() : [];
      }
    }
    var 处理 = 候选.filter(function (m) { return m.序 > (基账.轮次 || 0) });
    var 完成布尔 = {};
    var 终局 = null;
    for (var i = 0; i < 处理.length; i++) {
      var m = 处理[i];
      var 原状态 = m === 最新 ? 变量.原 : m.快照;
      if (!是对象(原状态)) return { 好: false, 因: '尚无较早完成消息的变量快照' };
      var 看 = Object.assign({}, 原状态, { [信号账键]: JSON.stringify(基账) });
      var 当前 = 文(拍平(看, '', '', {}).当前节点 || 图.起点);
      if (!当前) return { 好: false, 因: '未找到当前剧情节点' };
      if (!看.当前节点) 看.当前节点 = 当前;
      var 再前 = 全列[全列.indexOf(m) - 1];
      var 同轮行动 = 再前?.角 === 'user' && 再前.状态 === 'complete' && 再前.会话 === 身份.会话 &&
        !!文(再前.原文) && (!再前.轮 || !m.轮 || 再前.轮 === m.轮);
      var 果 = 引擎.事件信号回合(图, 看, 消息转信号输入(m), { 会话: 身份.会话, 当前节点: 当前,
        同轮行动: 同轮行动, 玩家序: 同轮行动 ? 再前.序 : null });
      if (!果 || typeof 果.补丁?.[信号账键] !== 'string') return { 好: false, 因: '当前回合的事件信号未确认' };
      if (m === 最新 && m === 全列.at(-1)) {
        完成布尔 = 果.完成布尔 || {};
        if (果.完成) 终局 = { 会话: 身份.会话, 事件ID: 果.完成, 消息ID: m.id };
      }
      基账 = 解信号账(果.补丁[信号账键]);
      delete 基账.轨迹;
      轨迹.push(基账);
    }
    if (!处理.length && 已在分支 && !旧空分支) return { 好: true };
    return { 好: true, 账: JSON.stringify(Object.assign({}, 基账, { 轨迹: 轨迹.slice(-160) })), 核验: 全列.at(-1), 完成布尔: 完成布尔, 终局: 终局 };
  }

  function 扫信号() {
    var 图 = 根.__普通事件信号图;
    var 引擎 = 根.__普通事件引擎;
    if (!图 || !引擎 || typeof 引擎.事件信号回合 !== 'function') return Promise.resolve({ 好: true });
    if (信号扫描) return 信号扫描;
    信号扫描 = (async function () {
      var api = 根.__剧情事件API || await 根.ElecKoiReady;
      var 身份 = await 读身份(api);
      if (!身份.好) return 身份;
      return await 串行账本(账本锁键(身份.会话), async function () {
        var 核 = await 读身份(api);
        if (!核.好 || !同身份(身份, 核)) return { 好: false, 因: '会话已改变' };
        var 读 = await 读消息(api);
        if (!读.好) return 读;
        if (读.列.some(function (m) { return m.会话 !== 身份.会话 })) return { 好: false, 因: '消息列表的会话未确认' };
        var 待验 = 读.列.filter(function (m) { return m.id && Number.isSafeInteger(m.序); })
          .sort(function (a, b) { return a.序 - b.序; }).at(-1);
        if (待验?.角 === 'assistant' && 待验.状态 === 'complete' &&
            (引擎.解析事件信号?.(待验.原文)?.开始 || 根.普通剧情桥?.解析地点移动信号?.(待验.原文)) &&
            typeof 根.__普通剧情?.应用完成信号 === 'function') {
          var 路由 = await 根.__普通剧情.应用完成信号();
          if (!路由.好) return 路由;
        }
        var 变量 = await 读变量(api);
        if (!变量.好) return 变量;
        if (!有键(变量.值, 信号账键)) return { 好: false, 因: '卡没有声明事件状态变量' };
        var 轮回接口 = 根.__修仙轮回终局;
        async function 确认轮回(变量值, 末) {
          if (变量值?.轮回_终局候选 && 末?.角 === 'assistant' && 末.状态 === 'complete' &&
              轮回接口?.正文已显示(末.id)) await 轮回接口.已显示({ 会话: 身份.会话, 消息ID: 末.id });
        }
        var 果 = 计算信号账(读.列, 读, 变量, 身份, 图, 引擎);
        if (!果.好 || !果.账) {
          if (果.好) await 确认轮回(变量.值, 待验);
          return 果;
        }
        var 复读 = await 读消息(api);
        if (!复读.好) return 复读;
        var 核验 = 复读.列.filter(function (m) { return m.id && Number.isSafeInteger(m.序) })
          .sort(function (a, b) { return a.序 - b.序 }).at(-1);
        if (果.核验 || 核验) {
          if (!同一条消息(果.核验, 核验) || 果.核验.原文 !== 核验.原文 || 果.核验.开场ID !== 核验.开场ID) {
            return { 好: false, 因: '事件所在消息分支已变化，稍后重试' };
          }
        }
        var 最新 = await 读变量(api);
        var 当下 = await 读身份(api);
        if (!最新.好 || !当下.好 || !同身份(当下, 身份) ||
            最新.值[信号账键] !== 变量.值[信号账键]) return { 好: false, 因: '事件账本已改变，稍后重试' };
        var 最终 = 计算信号账(读.列, 读, 最新, 身份, 图, 引擎);
        if (!最终.好 || !最终.账) return 最终;
        var 原补丁 = 最终.开场补丁 || { [信号账键]: 最终.账 };
        var 完成布尔 = 最终.完成布尔 || {};
        if (最终.终局 && 有键(最新.值, '轮回_终局候选') && 轮回接口?.是指定终局(最终.终局.事件ID))
          原补丁.轮回_终局候选 = JSON.stringify(最终.终局);
        var 补丁 = Object.assign({}, 原补丁, 引擎.变量补丁(完成布尔, 最新.原));
        await api.variables.merge(补丁);
        var 回读 = await 读变量(api);
        if (!回读.好 || !Object.entries(Object.assign({}, 原补丁, 完成布尔)).every(function ([k, v]) { return 回读.值[k] === v }))
          return { 好: false, 因: '事件账本未确认写入' };
        await 确认轮回(回读.值, 核验);
        return { 好: true, 写入: true };
      });
    })().catch(function (e) { return { 好: false, 因: 文(e && e.message || e) } })
      .finally(function () { 信号扫描 = null });
    return 信号扫描;
  }

  async function 准备本轮信号(会话, 实发) {
    var 图 = 根.__普通事件信号图, 引擎 = 根.__普通事件引擎;
    if (!图 || !引擎?.本轮事件提示 || !根.crypto?.randomUUID) return;
    var 扫描 = await 扫信号();
    if (!扫描.好) return;
    var api = 根.__剧情事件API || await 根.ElecKoiReady;
    var 身份 = await 读身份(api);
    if (!身份.好 || 身份.会话 !== 会话) return;
    return await 串行账本(账本锁键(会话), async function () {
      var 变量 = await 读变量(api);
      var 读 = await 读消息(api);
      if (!变量.好 || !读.好 || !同身份(身份, await 读身份(api))) return;
      var 前 = 读.列.findLast(条 => 条.角 === 'user' && 条.会话 === 会话);
      var 账 = 引擎.本轮事件提示(图, 变量.原, {
        会话: 会话, 当前节点: 文(变量.值.当前节点), 标记: 根.crypto.randomUUID(), 输入: [实发, 前?.原文]
      });
      if (账 != null && 账 !== 变量.值[信号账键]) await api.variables.merge({ [信号账键]: 账 });
    }).catch(function () { return null; });
  }

  function 启动() {
    if (已启动) return;
    if (是宝可梦() || 是战斗页()) return;
    if (取配置().自动扫描 === false || 根.__剧情事件不自动 === true) return;
    已启动 = true;
    状态.启动 = true;
    function 一次恢复() {
      if (!已启动) return;
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { if (已启动) 扫(true); }, { once: true });
      } else {
        扫(true);
      }
    }
    if (根.ElecKoiReady && typeof 根.ElecKoiReady.then === 'function') {
      根.ElecKoiReady.then(一次恢复).catch(function () {});
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', 一次恢复, { once: true });
    } else {
      一次恢复();
    }
  }

  function 停止() {
    已启动 = false;
    状态.启动 = false;
  }

  根.剧情事件页 = {
    版本: '2.0',
    扫: 扫,
    扫信号: 扫信号,
    准备本轮信号: 准备本轮信号,
    启动: 启动,
    停止: 停止,
    状态: function () {
      return Object.assign({}, 状态, {
        最近补丁: (状态.最近补丁 || []).slice(),
        最近暂缓: (状态.最近暂缓 || []).slice()
      });
    },
    应接管队伍: 应接管队伍,
    是战斗页: 是战斗页,
    是宝可梦: 是宝可梦
  };
  if (取配置().自动扫描 !== false && 根.__剧情事件不自动 !== true) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', 启动, { once: true });
    else 启动();
  }
})(window);
