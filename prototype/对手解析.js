/* ============================================================
   对手解析.js · PK23-BATTLE P0/P1（2026-11-26）
   ------------------------------------------------------------
   职责：只读地把「AI 的 @@K / 作者预置请求」解析成统一对手 DTO。
   不做：不解析 @@K 文本、不建战斗态、不结算、不写变量、不写卡。

   唯一真源边界：
     · 登记遭遇仍由 `宝可梦奖励.解析遭遇` 校验 ID / 地区 / 快照；
     · 训练家档案 / 运行态整队仍由 `战斗页.摊队` / `NPC档案.卡档队` 摊开；
     · 本模块只做「按哪个键找、找到几条、是否唯一」的调度，不另写一套摊队。
     · 同一来源出现多条候选时一律拒绝，不取第一条。

   优先级（2026-11-26 已审核）：
     1. 登记遭遇精确 ID（含已保存的旅行请求）
      2. 训练家 ID：
         a. 程序遭遇.训练家.id / 程序遭遇.开赛.训练家ID 整队（旧写法 `@@K 敌=物种 敌训标识=ID` 的主路径）
         b. 卡内训练家档案 / 运行态训练家档案里的 id
         c. 训练家_档 的人物 id → 训练家队伍_档 的整队
     3. 登记遭遇精确名（唯一，且不是首发物种名）
     4. 训练家名 / 别名（唯一）
     5. 原著人物（沿用旧摊队）
     6. 图鉴物种（程序生成）
     7. 内联 `敌队`（合法性仍由 P2 闸门负责；本步只搬运）
     8. 遇敌表 `遇`
     9. 都失败 → 拒绝，并给出可执行原因

   旧名字路径不改：没有 ID 时仍可 `敌=<训练家名>`；有 ID 但 ID 未命中时，
   调用方可显式回落到旧名字路径（`解析K` 返回 `可回落:true`），并留日志。
   ============================================================ */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d); }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]'; }
  function 安全ID(x) {
    return typeof x === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(x) &&
      ['__proto__', 'prototype', 'constructor'].indexOf(x) < 0;
  }
  function 深(x) {
    if (x == null) return null;
    try { return JSON.parse(JSON.stringify(x)); } catch (e) { return null; }
  }
  /* 登记身份只有开赛子对象时也仍是同一训练家；行级 ID 优先，冲突由作者合同拦截。 */
  function 遭遇训练家ID(e) {
    return e && (文(e.训练家 && e.训练家.id) || 文(e.开赛 && e.开赛.训练家ID));
  }
  function 档案训练家ID(a) {
    if (!a) return '';
    var ids = [文(a.id), 文(a.训练家 && a.训练家.id)].filter(function (id) { return 安全ID(id); });
    return ids[0] || '';
  }
  function 档案训练家名(a) {
    return a && (文(a.名) || 文(a.训练家 && a.训练家.名));
  }
  function 档案别名们(a) {
    if (!a) return [];
    return (是数组(a.别名) ? a.别名 : []).concat(a.训练家 && 是数组(a.训练家.别名) ? a.训练家.别名 : []).map(文);
  }
  function 读JSON(x) {
    if (x == null || x === '') return null;
    if (typeof x === 'object') return x;
    try { return JSON.parse(String(x)); } catch (e) { return null; }
  }
  function 问题(码, 话, 级别) {
    return { 码: 文(码) || '问题', 话: 文(话), 级别: 级别 || '红' };
  }
  function 拒绝(因, 码, 问题们, 附加) {
    var 出 = {
      好: false,
      因: 文(因) || '对手解析未接受',
      来源: '',
      遭遇ID: '',
      训练家ID: '',
      对手: null,
      登记遭遇: null,
      训练家来源: null,
      我方首发: { 个体ID: '' },
      场景: { 地区: '', 所在: '', 时候: '' },
      规则: { 赛制: '单打', 队伍上限: 6 },
      问题: 问题们 || [问题(码 || '拒绝', 因)],
      备注: []
    };
    if (附加 && typeof 附加 === 'object') Object.assign(出, 附加);
    return 出;
  }

  function 规整个体(x) {
    if (!x) return null;
    var 名 = 文(x.名 || x.物种 || x.图鉴);
    if (!名) return null;
    var 只 = {
      个体ID: 文(x.个体ID),
      名: 名,
      原名: 文(x.原名),
      等级: 数(x.等级, 0),
      特性: 文(x.特性 && typeof x.特性 === 'object' ? x.特性.名 : x.特性),
      特性槽: 数(x.特性槽, 0),
      招式: (是数组(x.招式) ? x.招式 : []).map(function (m) {
        return 文(m && m.名 ? m.名 : m);
      }).filter(Boolean).slice(0, 4),
      持物: 文(x.持物),
      机制: (是数组(x.机制) ? x.机制 : (x.机制 ? [x.机制] : [])).map(文).filter(Boolean)
    };
    if (x.野生 === true) 只.野生 = true;
    return 只;
  }

  function 规整阵容(队) {
    return (是数组(队) ? 队 : []).map(规整个体).filter(Boolean);
  }

  function 解析环境(环境) {
    var E = 环境 || {};
    return {
      表: 是数组(E.登记遭遇表) ? E.登记遭遇表 : (是数组(E.遭遇表) ? E.遭遇表 : []),
      解析遭遇: typeof E.解析遭遇 === 'function' ? E.解析遭遇 : null,
      请求遭遇: E.请求遭遇 || null,
      原话: 文(E.原话),
      所在: 文(E.所在),
      训练家档案: 是数组(E.训练家档案) ? E.训练家档案 : [],
      摊队: typeof E.摊队 === 'function' ? E.摊队 : null,
      队伍从档案: typeof E.队伍从档案 === 'function' ? E.队伍从档案 : null,
      查图鉴: typeof E.查图鉴 === 'function' ? E.查图鉴 : null,
      查训: typeof E.查训 === 'function' ? E.查训 : null,
      遇敌: typeof E.遇敌 === 'function' ? E.遇敌 : null,
      解敌队: typeof E.解敌队 === 'function' ? E.解敌队 : null,
      默认敌等级: 数(E.默认敌等级, 0),
      我方等级: 数(E.我方等级, 0),
      模式: 文(E.模式) || 'pokemon',
      来源: 文(E.来源),
      训练家_档: E.训练家_档 || null,
      训练家队伍_档: E.训练家队伍_档 || null,
      /* P2（2026-11-26）：未登记/内联阵容的合法性闸门。
         不传时自动用 window.对手合法性；两者都没有则只记「未加载」。 */
      校验阵容: typeof E.校验阵容 === 'function' ? E.校验阵容 : null,
      对手合法性: E.对手合法性 || null,
      配招选项: E.配招选项 || null,
      野生: E.野生 === true
    };
  }

  /* P2：调用唯一合法性实现；失败不改写阵容。 */
  function 调校验(队, E, 来源, 野生) {
    var V = (E && E.校验阵容) || (E && E.对手合法性 && E.对手合法性.校验队伍) || null;
    if (!V) {
      var G = 根.对手合法性;
      V = (G && typeof G.校验队伍 === 'function') ? G.校验队伍 : null;
    }
    if (!V) return { 好: true, 未加载: true, 问题: [], 警告: [] };
    var 野 = (野生 == null) ? !!(E && E.野生 === true) : !!野生;
    try {
      /* 不把 `E.查图鉴` 直接递给合法性模块：调用方常传的是
         `认得敌` 这种「有没有」的布尔判断，不是图鉴条目。
         合法性模块统一走 window.宝可梦数据.查图鉴，避免把 true 当图鉴用。 */
      return V(队, {
        模式: E && E.模式,
        野生: 野,
        配招选项: (E && E.配招选项) || null,
        来源: 来源
      }) || { 好: true };
    } catch (e) {
      return {
        好: false,
        问题: [问题('LINEUP_VALIDATOR', '阵容校验失败：' + String(e && e.message || e))]
      };
    }
  }
  function 检话(检) {
    return ((检 && 检.问题) || []).map(function (q) { return 文(q && q.话); })
      .filter(Boolean).join('；') || '未给出原因';
  }

  function 来源标记(出, E) {
    if (!出 || !出.好) return 出;
    if (E && E.来源) 出.来源 = E.来源;
    出.来源明确 = !!(E && E.来源);
    return 出;
  }

  function 基础结果(来源, 名称, 阵容来源, 队, 附加) {
    var 出 = {
      好: true,
      因: '',
      来源: 来源,
      来源明确: false,
      遭遇ID: '',
      训练家ID: '',
      对手: {
        类型: '训练家',
        名称: 文(名称),
        阵容来源: 阵容来源,
        阵容: 规整阵容(队)
      },
      登记遭遇: null,
      训练家来源: null,
      我方首发: { 个体ID: '' },
      场景: { 地区: '', 所在: '', 时候: '' },
      规则: { 赛制: '单打', 队伍上限: 6 },
      问题: [],
      备注: []
    };
    if (附加 && typeof 附加 === 'object') {
      Object.keys(附加).forEach(function (k) {
        if (k === '对手' && 附加[k] && typeof 附加[k] === 'object') Object.assign(出.对手, 附加[k]);
        else 出[k] = 附加[k];
      });
    }
    return 出;
  }

  function 按遭遇ID(表, id) {
    var 键 = 文(id), 中 = (是数组(表) ? 表 : []).filter(function (e) { return e && 文(e.id) === 键; });
    if (中.length === 1) return { 好: true, 遭遇: 中[0] };
    if (中.length > 1) {
      return {
        好: false, 歧义: true,
        因: '程序遭遇ID「' + 键 + '」有 ' + 中.length + ' 条，无法确认整队',
        候选: 中.map(function (e) { return 文(e.id) })
      };
    }
    return { 好: false, 未命中: true };
  }

  function 按训练家ID找遭遇(表, id) {
    var 键 = 文(id), 中 = (是数组(表) ? 表 : []).filter(function (e) {
      return e && 遭遇训练家ID(e) === 键;
    });
    if (中.length === 1) return { 好: true, 遭遇: 中[0] };
    if (中.length > 1) {
      return {
        好: false, 歧义: true,
        因: '训练家ID「' + 键 + '」在 ' + 中.length + ' 个程序遭遇中重复，无法确认整队',
        候选: 中.map(function (e) { return 文(e.id) })
      };
    }
    return { 好: false, 未命中: true };
  }

  function 按训练家ID找档案源(id, E) {
    var 键 = 文(id), 中 = E.训练家档案.filter(function (a) {
      return a && (文(a.id) === 键 || (a.训练家 && 文(a.训练家.id) === 键));
    });
    if (中.length !== 1) return null;
    var 档 = 中[0], 训 = 档.训练家 || {}, 名 = 文(档.名 || 训.名);
    if (!名) return null;
    var 阶 = Number(训.等级 == null ? 档.等级 : 训.等级);
    var 源 = {
      id: 键,
      名: 名,
      分类: '作者',
      来源键: 文(训.来源键 || 档.来源键) || 'trainer-profile:' + 键,
      等级: Number.isInteger(阶) && 阶 >= 1 && 阶 <= 8 ? 阶 : 1,
      能力: 是数组(训.能力) ? 训.能力.slice() : (是数组(档.能力) ? 档.能力.slice() : [])
    };
    var 别名 = 档案别名们(档).filter(function (x) { return x && x !== 名; });
    if (别名.length) 源.别名 = Array.from(new Set(别名));
    if (文(档.职业)) 源.职业 = 文(档.职业);
    return 源;
  }

  function 从遭遇(e, 训练家ID, E, 备注) {
    var 队 = 规整阵容(e && e.敌方队);
    if (!队.length) {
      return 拒绝('程序遭遇「' + 文(e && e.id) + '」没有可用的敌方队', 'ENCOUNTER_TEAM_EMPTY');
    }
    var 出 = 基础结果('登记遭遇', e.名, '登记遭遇', 队, {
      遭遇ID: 文(e.id),
      训练家ID: 文(训练家ID) || 遭遇训练家ID(e),
      登记遭遇: 深(e),
      训练家来源: e.训练家 ? 深(e.训练家) : 按训练家ID找档案源(遭遇训练家ID(e), E),
      对手: {
        类型: e.野生 === true ? '野生' : '训练家',
        名称: e.名,
        阵容来源: '登记遭遇',
        阵容: 队
      },
      场景: { 地区: 文(e.地区), 所在: E.所在, 时候: '' }
    });
    出.问题 = [];
    if (备注) 出.备注.push(备注);
    return 来源标记(出, E);
  }

  function 从训练家(名称, 训练家ID, 队, 训练家来源, E, 备注) {
    var 规 = 规整阵容(队);
    if (!规.length) {
      return 拒绝('训练家「' + 文(名称) + '」没有可用的整队', 'TRAINER_TEAM_EMPTY');
    }
    var 出 = 基础结果('登记训练家', 名称, '登记训练家', 规, {
      训练家ID: 文(训练家ID),
      训练家来源: 深(训练家来源),
      对手: {
        类型: '训练家',
        名称: 名称,
        阵容来源: '登记训练家',
        阵容: 规
      }
    });
    出.问题 = [];
    if (备注) 出.备注.push(备注);
    return 来源标记(出, E);
  }

  function 按训练家ID找档案(id, E) {
    var 键 = 文(id), 中 = E.训练家档案.filter(function (a) {
      return a && (文(a.id) === 键 || (a.训练家 && 文(a.训练家.id) === 键));
    });
    if (中.length > 1) {
      return {
        好: false, 歧义: true,
        因: '训练家档案里 ID「' + 键 + '」有 ' + 中.length + ' 条，无法确认整队',
        候选: 中.map(function (a) { return 文(a.名) })
      };
    }
    if (中.length !== 1) return { 好: false, 未命中: true };
    var 档 = 中[0], 名 = 档案训练家名(档);
    var 队 = null;
    if (E.队伍从档案) {
      try {
        var r = E.队伍从档案(档);
        队 = (r && 是数组(r.队)) ? r.队 : (是数组(r) ? r : null);
      } catch (e) { 队 = null; }
    }
    if (!队 || !队.length) 队 = E.摊队 ? E.摊队(名) : null;
    if (!队 || !队.length) {
      return { 好: false, 未命中: true, 因: '训练家档案「' + 名 + '」没有可摊开的整队' };
    }
    return {
      好: true,
      来源: '登记训练家',
      训练家ID: 键,
      名称: 名,
      队: 队,
      训练家: 档,
      备注: '按训练家档案 ID 取整队'
    };
  }

  function 按训练家ID找运行态(id, E) {
    var 键 = 文(id);
    var 档 = 读JSON(E.训练家_档);
    if (!档 || !是数组(档.人物)) return { 好: false, 未命中: true };
    var 人 = 档.人物.filter(function (p) {
      return p && p.训练家 && 文(p.训练家.id) === 键;
    });
    if (人.length > 1) {
      return {
        好: false, 歧义: true,
        因: '训练家_档里 ID「' + 键 + '」有 ' + 人.length + ' 条人物，无法确认整队',
        候选: 人.map(function (p) { return 文(p.名) })
      };
    }
    if (人.length !== 1) return { 好: false, 未命中: true };
    var 名 = 文(人[0].名);
    var 队伍账 = 读JSON(E.训练家队伍_档);
    var 队条 = null;
    if (队伍账 && typeof 队伍账 === 'object') {
      Object.keys(队伍账).forEach(function (k) {
        var v = 队伍账[k];
        if (队条) return;
        if (v && (文(v.id) === 键 || (名 && 文(v.名) === 名))) 队条 = v;
      });
    }
    if (!队条 || !是数组(队条.队伍) || !队条.队伍.length) {
      return { 好: false, 未命中: true, 因: '训练家_档有「' + 名 + '」，但训练家队伍_档没有整队' };
    }
    return {
      好: true,
      来源: '登记训练家',
      训练家ID: 键,
      名称: 名,
      队: 队条.队伍,
      训练家: 人[0].训练家,
      备注: '按训练家_档的人物 ID 取训练家队伍_档 整队'
    };
  }

  function 按训练家ID(标识, E) {
    var 键 = 文(标识);
    if (!键) return { 好: false, 未命中: true };
    var 遭遇 = 按训练家ID找遭遇(E.表, 键);
    if (遭遇.好) return 从遭遇(遭遇.遭遇, 键, E, '按程序遭遇训练家 ID（行级或开赛）取整队');
    if (遭遇.歧义) return 拒绝(遭遇.因, 'TRAINER_ID_AMBIGUOUS', [问题('TRAINER_ID_AMBIGUOUS', 遭遇.因)]);
    var 档案 = 按训练家ID找档案(键, E);
    if (档案.好) return 从训练家(档案.名称, 键, 档案.队, 档案.训练家, E, 档案.备注);
    if (档案.歧义) return 拒绝(档案.因, 'TRAINER_ID_AMBIGUOUS', [问题('TRAINER_ID_AMBIGUOUS', 档案.因)]);
    var 运行 = 按训练家ID找运行态(键, E);
    if (运行.好) return 从训练家(运行.名称, 键, 运行.队, 运行.训练家, E, 运行.备注);
    if (运行.歧义) return 拒绝(运行.因, 'TRAINER_ID_AMBIGUOUS', [问题('TRAINER_ID_AMBIGUOUS', 运行.因)]);
    return { 好: false, 未命中: true, 因: '训练家ID「' + 键 + '」没有找到唯一整队' };
  }

  function 按训练家名(名, E) {
    var 键 = 文(名);
    if (!键) return { 好: false, 未命中: true };
    var 中 = E.训练家档案.filter(function (a) {
      if (!a) return false;
      if (档案训练家名(a) === 键) return true;
      return 档案别名们(a).indexOf(键) >= 0;
    });
    if (中.length > 1) {
      return {
        好: false, 歧义: true,
        因: '训练家「' + 键 + '」有 ' + 中.length + ' 条同名/同别名档案，无法确认整队',
        候选: 中.map(function (a) { return 文(a.名) })
      };
    }
    if (中.length === 1) {
      /* 名字只是线索，身份仍须由唯一档案的稳定 ID 精确落到登记遭遇。
         普通未绑定档案或同名无关档案不会因此被当成同一个人。 */
      var 登记ID = 档案训练家ID(中[0]);
      if (安全ID(登记ID)) {
        var 登记遇 = 按训练家ID找遭遇(E.表, 登记ID);
        if (登记遇.好) return 从遭遇(登记遇.遭遇, 登记ID, E, '按唯一训练家名/别名证明到登记 ID 取整队');
        if (登记遇.歧义) return 登记遇;
      }
      var 队 = E.摊队 ? E.摊队(键) : null;
      if (队 && 队.length) return 从训练家(键, 登记ID, 队, 中[0], E, '按训练家名/别名取整队');
    }
    /* 没有档案命中时保留旧行为：`摊队` 还能摊原著人物 / 运行态。 */
    var 旧队 = E.摊队 ? E.摊队(键) : null;
    if (旧队 && 旧队.length) {
      var 出 = 从训练家(键, '', 旧队, null, E, '按名字摊队（旧行为）');
      if (出.好) 出.来源 = '原著人物';
      return 出;
    }
    return { 好: false, 未命中: true };
  }

  function 按遭遇名(名, E) {
    var 键 = 文(名);
    if (!键) return { 好: false, 未命中: true };
    var 中 = E.表.filter(function (e) { return e && 文(e.名) === 键; });
    if (中.length > 1) {
      return {
        好: false, 歧义: true,
        因: '登记遭遇「' + 键 + '」有 ' + 中.length + ' 条同名，无法确认整队',
        候选: 中.map(function (e) { return 文(e.id) })
      };
    }
    if (中.length !== 1) return { 好: false, 未命中: true };
    /* 和旧行为一致：遭遇名恰好也是首发物种名时，不抢物种流。 */
    var 首 = 中[0].敌方队 && 中[0].敌方队[0];
    if (首 && (文(首.名) === 键 || 文(首.原名) === 键)) return { 好: false, 未命中: true };
    return { 好: true, 遭遇: 中[0] };
  }

  function 从物种(名, K, E) {
    var 键 = 文(名);
    if (!键) return { 好: false, 未命中: true };
    var 有 = false;
    try { 有 = !!(E.查图鉴 && E.查图鉴(键)); } catch (e) { 有 = false; }
    if (!有) return { 好: false, 未命中: true };
    var 级 = 数(K.等级, 0) || 数(E.默认敌等级, 0) || 50;
    var 野生 = 文(K.敌训) === '野生';
    var 出 = 基础结果('自由AI', 键, '程序生成', [{ 名: 键, 等级: 级, 野生: 野生 }], {
      对手: {
        类型: 野生 ? '野生' : '训练家',
        名称: 键,
        阵容来源: '程序生成',
        阵容: [{ 名: 键, 等级: 级, 野生: 野生 }]
      }
    });
    /* P2：程序生成的单只/多只也过闸门；红字拒绝，黄字留问题，不改输入。 */
    var 检 = 调校验(出.对手.阵容, E, '程序生成', 野生);
    if (检 && !检.好) return 拒绝('程序生成阵容不合法：' + 检话(检), 'LINEUP_ILLEGAL', 检.问题, { 问题: 检.问题 });
    if (检 && 检.警告 && 检.警告.length) 出.问题 = (出.问题 || []).concat(检.警告);
    return 来源标记(出, E);
  }

  function 解内联(值, E) {
    if (是数组(值)) return 值;
    if (值 && typeof 值 === 'object' && 是数组(值.队)) return 值.队;
    if (E.解敌队) {
      var r = E.解敌队(文(值));
      if (r && r.好 && 是数组(r.队)) return r.队;
    }
    return null;
  }

  function 从内联(K, E) {
    var 队 = 解内联(K.敌队, E);
    if (!队 || !队.length) return { 好: false, 未命中: true };
    var 名 = 文(K.敌) || '未登记训练家';
    var 规 = 规整阵容(队);
    var 出 = 基础结果('自由AI', 名, '内联', 规, {
      训练家ID: 文(K.敌训标识),
      对手: {
        类型: '训练家',
        名称: 名,
        阵容来源: '内联',
        阵容: 规
      }
    });
    /* P2：AI 自创敌队逐只过合法性闸门；失败明确拒绝，不自动换物种/补招/改等级。 */
    var 检 = 调校验(规, E, '内联', false);
    if (检 && !检.好) return 拒绝('内联敌队不合法：' + 检话(检), 'LINEUP_ILLEGAL', 检.问题, { 问题: 检.问题 });
    if (检 && 检.警告 && 检.警告.length) 出.问题 = (出.问题 || []).concat(检.警告);
    return 来源标记(出, E);
  }

  function 从遇敌(地形, E) {
    var 抽 = null;
    try { 抽 = E.遇敌 ? E.遇敌(文(地形)) : null; } catch (e) { 抽 = null; }
    if (!抽 || !抽.length) return { 好: false, 未命中: true };
    var 规 = 规整阵容(抽).map(function (x) { x.野生 = true; return x; });
    var 出 = 基础结果('自由AI', 地形, '程序生成', 规, {
      对手: { 类型: '野生', 名称: 地形, 阵容来源: '程序生成', 阵容: 规 }
    });
    /* P2 边界：遇敌表是作者数据，运行时只按抽出的结果建场；
       不在开战消息里重新校验/改写作者物种、等级或招式。 */
    return 来源标记(出, E);
  }

  /* ------------------------------------------------------------------
     全量解析：给未来 P2/P4 的统一入口。P0 只读，不建场。
     ------------------------------------------------------------------ */
  function 解析(请求, 环境) {
    var K = 请求 || {};
    var E = 解析环境(环境);
    if (文(K.来源)) E.来源 = 文(K.来源);
    var 遭遇ID = 文(K.遭遇ID);
    var 训练家ID = 文(K.训练家ID || K.敌训标识);
    var 敌 = 文(K.敌);
    var 问题们 = [];

    /* 1. 已保存的旅行请求：沿用解析遭遇的 ID/地区/快照校验。 */
    if (E.请求遭遇 && E.解析遭遇) {
      var 请求判 = null;
      try {
        请求判 = E.解析遭遇({ 表: E.表, 请求: E.请求遭遇, 原话: E.原话, 开战: K, 所在: E.所在 });
      } catch (e) { 请求判 = null; }
      if (请求判 && !请求判.好) return 拒绝(请求判.因 || '登记遭遇请求未接受', 'ENCOUNTER_REQUEST');
      if (请求判 && 请求判.登记) return 从遭遇(请求判.登记, 训练家ID, E, '沿用旅行请求的登记遭遇');
    }

    /* 2. 显式遭遇 ID / `敌=<异常ID>`。 */
    if (遭遇ID) {
      var 按ID = 按遭遇ID(E.表, 遭遇ID);
      if (按ID.好) return 从遭遇(按ID.遭遇, 训练家ID, E, '按程序遭遇 ID 取整队');
      if (按ID.歧义) return 拒绝(按ID.因, 'ENCOUNTER_ID_AMBIGUOUS', [问题('ENCOUNTER_ID_AMBIGUOUS', 按ID.因)]);
      return 拒绝('登记遭遇 ID「' + 遭遇ID + '」不存在', 'ENCOUNTER_ID_MISSING');
    }
    if (敌) {
      var 敌按ID = 按遭遇ID(E.表, 敌);
      if (敌按ID.好) return 从遭遇(敌按ID.遭遇, 训练家ID, E, '按程序遭遇 ID 取整队');
      if (敌按ID.歧义) return 拒绝(敌按ID.因, 'ENCOUNTER_ID_AMBIGUOUS', [问题('ENCOUNTER_ID_AMBIGUOUS', 敌按ID.因)]);
    }

    /* 3. 训练家 ID 优先于名字（旧写法 `敌=物种 敌训标识=ID` 的主路径）。 */
    if (训练家ID) {
      var 按ID解 = 按训练家ID(训练家ID, E);
      if (按ID解.好) {
        按ID解.我方首发 = { 个体ID: 文(K.上场) };
        按ID解.场景.所在 = 文(K.所在) || E.所在;
        按ID解.场景.时候 = 文(K.时候);
        if (K.赛制) 按ID解.规则.赛制 = 文(K.赛制);
        return 来源标记(按ID解, E);
      }
      if (按ID解.歧义) return 按ID解;
      if (!敌) return 拒绝(按ID解.因, 'TRAINER_ID_UNRESOLVED', [问题('TRAINER_ID_UNRESOLVED', 按ID解.因)]);
      问题们.push(问题('TRAINER_ID_UNRESOLVED', 按ID解.因 + '；按名字旧路径继续', '黄'));
    }

    /* 4. 登记遭遇精确名。 */
    if (敌) {
      var 名解 = 按遭遇名(敌, E);
      if (名解.好) {
        var 名出 = 从遭遇(名解.遭遇, 训练家ID, E, '按登记遭遇名取整队');
        名出.问题 = 问题们.concat(名出.问题 || []);
        return 名出;
      }
      if (名解.歧义) return 拒绝(名解.因, 'ENCOUNTER_NAME_AMBIGUOUS', [问题('ENCOUNTER_NAME_AMBIGUOUS', 名解.因)]);
    }

    /* 旧 `敌训=姓名` 只在没有显式 ID 时按唯一登记名解析；野生与新 NPC 仍走原路径。 */
    var 敌训名 = 文(K.敌训);
    if (!训练家ID && 敌训名 && 敌训名 !== '野生') {
      var 敌训解 = 按训练家名(敌训名, E);
      if (敌训解.好) {
        敌训解.我方首发 = { 个体ID: 文(K.上场) };
        敌训解.场景.所在 = 文(K.所在) || E.所在;
        敌训解.场景.时候 = 文(K.时候);
        if (K.赛制) 敌训解.规则.赛制 = 文(K.赛制);
        敌训解.问题 = 问题们.concat(敌训解.问题 || []);
        return 来源标记(敌训解, E);
      }
      if (敌训解.歧义) return 拒绝(敌训解.因, 'TRAINER_NAME_AMBIGUOUS', [问题('TRAINER_NAME_AMBIGUOUS', 敌训解.因)]);
    }

    /* 5. 训练家名 / 别名（唯一才取）。 */
    if (敌) {
      var 训解 = 按训练家名(敌, E);
      if (训解.好) {
        训解.问题 = 问题们.concat(训解.问题 || []);
        return 训解;
      }
      if (训解.歧义) return 拒绝(训解.因, 'TRAINER_NAME_AMBIGUOUS', [问题('TRAINER_NAME_AMBIGUOUS', 训解.因)]);
    }

    /* 6. 图鉴物种（程序生成）。 */
    if (敌) {
      var 物种解 = 从物种(敌, K, E);
      if (物种解.好) {
        物种解.问题 = 问题们.concat(物种解.问题 || []);
        return 物种解;
      }
    }

    /* 7. 内联 `敌队`。P2 合法性闸门不在本步。 */
    if (K.敌队) {
      var 内联解 = 从内联(K, E);
      if (内联解.好) {
        内联解.问题 = 问题们.concat(内联解.问题 || []);
        return 内联解;
      }
    }

    /* 8. 遇敌表。 */
    if (K.遇) {
      var 遇解 = 从遇敌(K.遇, E);
      if (遇解.好) {
        遇解.问题 = 问题们.concat(遇解.问题 || []);
        return 遇解;
      }
      return 拒绝('「' + 文(K.遇) + '」这里没有配遇敌表', 'ENCOUNTER_TABLE_MISSING', 问题们);
    }

    return 拒绝('没有可解析的对手：需要登记遭遇 ID、训练家 ID、训练家名、物种、敌队或遇敌地形', 'NO_OPPONENT', 问题们);
  }

  /* ------------------------------------------------------------------
     P0/P1 接线入口：只处理带 `敌训标识` 的旧写法。
     返回 null = 没有 ID，调用方完全走旧路径。
     返回 `可回落:true` = ID 没命中唯一整队，调用方可以按名字旧路径继续。
     返回 `好:true` = 调用方用 `对手.阵容` 替换建队输入。
     ------------------------------------------------------------------ */
  function 解析K(K, 环境) {
    var E = 解析环境(环境);
    if (文(K && K.来源)) E.来源 = 文(K && K.来源);
    var 标识 = 文(K && (K.敌训标识 || K.训练家ID));
    if (!标识) return null;
    var 解 = 按训练家ID(标识, E);
    if (解.好) {
      解.我方首发 = { 个体ID: 文(K.上场) };
      解.场景.所在 = 文(K.所在) || E.所在;
      解.场景.时候 = 文(K.时候);
      if (K.赛制) 解.规则.赛制 = 文(K.赛制);
      解.来源 = '自由AI';
      return 来源标记(解, E);
    }
    if (解.歧义) return 解;
    if (!文(K.敌)) {
      return 拒绝('训练家ID「' + 标识 + '」没有找到唯一整队，且 K 没有给出敌名', 'TRAINER_ID_UNRESOLVED');
    }
    /* 仅当 `敌` 本身能唯一落到训练家/登记遭遇名时才允许回落。
       `敌=物种` 不降级成单只野生 —— 那会把「按 ID 的整队」偷偷换成另一场战斗。 */
    var 名解 = 按训练家名(K.敌, E);
    if (名解.好) {
      return {
        好: false,
        可回落: true,
        未命中: true,
        因: '训练家ID「' + 标识 + '」没有找到唯一整队；按旧训练家名字路径继续',
        问题: [问题('TRAINER_ID_UNRESOLVED', '训练家ID「' + 标识 + '」没有找到唯一整队', '黄')]
      };
    }
    if (名解.歧义) return 名解;
    var 遭名 = 按遭遇名(K.敌, E);
    if (遭名.好) {
      return {
        好: false,
        可回落: true,
        未命中: true,
        因: '训练家ID「' + 标识 + '」没有找到唯一整队；按旧登记遭遇名字路径继续',
        问题: [问题('TRAINER_ID_UNRESOLVED', '训练家ID「' + 标识 + '」没有找到唯一整队', '黄')]
      };
    }
    if (遭名.歧义) return 拒绝(遭名.因, 'ENCOUNTER_NAME_AMBIGUOUS', [问题('ENCOUNTER_NAME_AMBIGUOUS', 遭名.因)]);
    return 拒绝('训练家ID「' + 标识 + '」没有找到唯一整队；敌=「' + 文(K.敌) + '」不是可回落的训练家/登记遭遇名，不能按物种降级', 'TRAINER_ID_UNRESOLVED');
  }

  function 阵营(解) {
    if (!解 || !解.好 || !解.对手 || !是数组(解.对手.阵容)) return [];
    return 解.对手.阵容.map(function (x) {
      var 只 = Object.assign({}, x);
      只.已解析 = true;
      return 只;
    });
  }

  var API = {
    版本: 1,
    解析: 解析,
    解析K: 解析K,
    按训练家ID: 按训练家ID,
    按训练家名: 按训练家名,
    按训练家ID找遭遇: 按训练家ID找遭遇,
    按遭遇ID: 按遭遇ID,
    阵营: 阵营,
    /* 给接线方复用的纯函数；不额外持有状态。 */
    规整阵容: 规整阵容,
    读JSON: 读JSON,
    安全ID: 安全ID
  };

  if (根) 根.对手解析 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
