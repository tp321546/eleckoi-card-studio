/* ============================================================
   养成值.js · 个体值 / 努力值 / 六维 / 等级上限 / 携带上限
   ------------------------------------------------------------
   用户 2026-10-20 定的四条（都不是「额外设定」，是原版就该有的东西）：

   ① **个体值要算**：毕竟属性就是这么来的。
      AI 不提个体值 → 保持原样（前端记着的那个值）
      AI 说了「个体加多少」 → 就在原值上再加（程序记录，不可回滚）
      野生的 → 生成一个随机值
   ② **努力值随等级长**（这是简化，不算额外内容）：
      总量按等级平均攒，**朝性格方向加满**，剩下的平均分给其余属性；
      没有特定方向的性格（勤奋那类）→ 六项平均。
   ③ **100 级封顶是作者开关**：NPC 严格 ≤100；**只有主角的宝可梦能突破**，
      突破后经验和属性照公式走（公式不认上限，它只认等级）。
   ④ **战斗相关携带物只能 1 件**（含规则类）—— 给主角的便利，不进设定库。

   六维公式就是官方 gen5 那一套（HP 多 +10+L，其余 +5 再乘性格）。
   它一直是「宝可梦包的伤害公式缺的那块」，现在补上了纯计算部分。
   ============================================================ */
(function () {
  'use strict';

  var 六项 = ['生命', '攻击', '防御', '特攻', '特防', '速度'];
  var IV范围 = [0, 31];
  var EV单项 = 252, EV总 = 510;

  function 数(x, 默) { var n = Number(x); return isFinite(n) ? n : 默 }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 夹(v, a, b) { return v < a ? a : (v > b ? b : v) }
  function 整(v) { return Math.floor(v) }
  function 是对象(x) { return x != null && typeof x === 'object' && !Array.isArray(x) }

  /* ---------------- 个体值 ---------------- */

  /** 野生个体值：6 项各 0~31。`随机` 是 0~1 的函数，测试里传固定序列即可复现。 */
  function 野生个体值(随机) {
    var r = typeof 随机 === 'function' ? 随机 : Math.random;
    var 出 = {};
    六项.forEach(function (k) { 出[k] = 夹(Math.round(r() * 31), 0, 31) });
    return 出;
  }

  var 剧情档名 = ['低', '较低', '中', '较高', '顶级'];
  var 资质档表 = {
    普通: [10, 20, 0],
    良好: [16, 25, 0],
    优秀: [22, 29, 1],
    精英: [25, 31, 2],
    传世: [28, 31, 4],
    顶级: [24, 31, 2]
  };
  function 是合法培养档(档) {
    return 档 == null || 剧情档名.includes(档) || Object.prototype.hasOwnProperty.call(资质档表, 档);
  }
  function 剧情档内随机(档, 最大, 随机) {
    if (档 == null) return Math.floor(随机() * (最大 + 1));
    if (最大 === 31 && Object.prototype.hasOwnProperty.call(资质档表, 档) && 档 !== '顶级') {
      var 段 = 资质档表[档];
      return 段[0] + Math.floor(随机() * (段[1] - 段[0] + 1));
    }
    var 映射档 = { 普通: '中', 良好: '较高', 优秀: '较高', 精英: '顶级', 传世: '顶级' }[档] || 档;
    var 索引 = 剧情档名.indexOf(映射档);
    if (索引 < 0) throw Error('个体培养档位无效');
    var 下限 = Math.floor(索引 * 最大 / 5);
    var 上限 = Math.max(下限, Math.floor((索引 + 1) * 最大 / 5) - (索引 < 4 ? 1 : 0));
    return 下限 + Math.floor(随机() * (上限 - 下限 + 1));
  }
  function 保底满个体(iv, 至少项数, 随机) {
    var 取 = typeof 随机 === 'function' ? 随机 : Math.random;
    var 出 = Object.assign({}, iv || {});
    var 需 = 夹(Math.round(数(至少项数, 0)), 0, 6);
    if (需 <= 0) return 出;
    var 已有 = 六项.filter(function(k) { return Number(出[k]) >= 31; }).length;
    var 池 = 六项.filter(function(k) { return !(Number(出[k]) >= 31); });
    while (已有 < 需 && 池.length) {
      var idx = Math.floor(取() * 池.length) % 池.length;
      var 选中 = 池.splice(idx, 1)[0];
      出[选中] = 31;
      已有++;
    }
    return 出;
  }
  function 初始搭档个体值(随机) {
    var 取 = typeof 随机 === 'function' ? 随机 : Math.random;
    var 出 = {}, 池 = 六项.slice(), 优项 = [];
    while (优项.length < 3 && 池.length) {
      优项.push(池.splice(Math.floor(取() * 池.length) % 池.length, 1)[0]);
    }
    六项.forEach(function(k) {
      出[k] = 优项.includes(k) ? (26 + Math.floor(取() * 6)) : (18 + Math.floor(取() * 11));
    });
    return 保底满个体(出, 1, 取);
  }
  function 神兽保底个体值(源, 随机) {
    var 取 = typeof 随机 === 'function' ? 随机 : Math.random;
    var 基 = 是对象(源) ? 个体值(源) : 野生个体值(取);
    六项.forEach(function(k) { if (基[k] < 20) 基[k] = 20 + Math.floor(取() * 10); });
    return 保底满个体(基, 3, 取);
  }
  function 个体评定(源) {
    var iv = 个体值(源), 总 = 0, 满 = 0, 单项 = {};
    六项.forEach(function(k) {
      var v = iv[k]; 总 += v; if (v >= 31) 满++;
      单项[k] = v >= 31 ? '最佳(V)' : v >= 26 ? '了不起' : v >= 16 ? '相当好' : v >= 1 ? '不错' : '一般';
    });
    var 评级 = (总 >= 165 || 满 >= 4) ? '奇才传世' : (总 >= 145 || 满 >= 2) ? '潜力非凡' : 总 >= 121 ? '相当优秀' : 总 >= 91 ? '水准之上' : '中规中矩';
    return { 总和: 总, 满分: 186, 满项数: 满, 评级: 评级, 单项: 单项 };
  }
  function 剧情培养值(级, IV档, EV档, 方向, 随机) {
    var 取 = typeof 随机 === 'function' ? 随机 : Math.random;
    var 分项 = 是对象(IV档) ? IV档 : {默认: IV档};
    if (Object.keys(分项).some(function(k) {return k !== '默认' && !六项.includes(k) || !是合法培养档(分项[k]);})) throw Error('个体值只接受合法档位（普通/良好/优秀/精英/传世 或 低/较低/中/较高/顶级）');
    if (!是合法培养档(EV档)) throw Error('努力值档位无效');
    if (方向 != null && !六项.includes(方向)) throw Error('努力值训练方向无效');
    var IV={}, EV={}, 预算=Math.min(EV总, Math.round(EV总 * 级 / 100));
    六项.forEach(function(k) { IV[k] = 剧情档内随机(分项[k] ?? 分项.默认, IV范围[1], 取); });
    var 默档 = 分项.默认;
    if (默档 && 资质档表[默档] && 资质档表[默档][2] > 0 && Object.keys(分项).length === 1) {
      IV = 保底满个体(IV, 资质档表[默档][2], 取);
    }
    var 总 = 剧情档内随机(EV档, 预算, 取);
    var 项 = 六项.filter(function(k) {return k !== 方向;});
    if (方向 != null) { EV[方向] = Math.min(EV单项, 总); 总 -= EV[方向]; }
    项.forEach(function(k,i) { EV[k] = Math.floor(总 / 项.length) + (i < 总 % 项.length ? 1 : 0); });
    return {个体值:IV, 努力值:EV};
  }
  /** 读一个档案/角色身上的个体值：缺项补 0，越界夹回 —— **绝不抛错** */
  function 个体值(源) {
    var s = 是对象(源) ? 源 : {};
    var 出 = {};
    六项.forEach(function (k) { 出[k] = 夹(Math.round(数(s[k], 0)), IV范围[0], IV范围[1]) });
    return 出;
  }

  /**
   * AI 说「个体加多少」。
   * 为什么是「加」不是「设」：用户原话「ai说了个体加多少，那就再变」——
   * 它能推动数值，但不能一次性把 0 改成 31（那是凭空给，符合「变强必须有来源」的反面）。
   */
  function 加点(原, 增) {
    var a = 个体值(原), b = 是对象(增) ? 增 : {};
    var 出 = {};
    六项.forEach(function (k) { 出[k] = 夹(a[k] + Math.round(数(b[k], 0)), IV范围[0], IV范围[1]) });
    return 出;
  }

  /* ---------------- 努力值 ---------------- */

  /**
   * 努力值：**随等级自动攒**（用户定的简化）。
   *
   * 规则：
   *   可用总量 = 510 × 等级 / 100（一级一点一点攒，不是满级才有）
   *   有性格方向 → 主项吃满（上限 252），剩下的平均分给其余五项
   *   没性格方向（升=降=空）→ 六项平均
   *
   * 为什么「主项吃满」用 min(252, 可用)：1 级时总共才 5 点，不可能先塞 252。
   */
  function 努力值(等级, 性格, 选项) {
    var o = 选项 || {};
    var L = 夹(Math.round(数(等级, 1)), 1, 999);
    var 总 = Math.min(EV总, Math.round(EV总 * L / 100));
    var 单项 = Math.min(EV单项, Math.round(数(o.单项上限, EV单项)));
    var 升 = 性格 && 性格.升 && 性格.升 !== 性格.降 ? 文(性格.升) : '';

    var 出 = {};
    六项.forEach(function (k) { 出[k] = 0 });

    if (升 && 六项.indexOf(升) >= 0) {
      var 主 = Math.min(单项, 总);
      出[升] = 主;
      var 余 = 总 - 主, 其余 = 六项.filter(function (k) { return k !== 升 });
      var 均 = 整(余 / 其余.length), 零 = 余 - 均 * 其余.length;
      其余.forEach(function (k, i) { 出[k] = Math.min(单项, 均 + (i < 零 ? 1 : 0)) });
    } else {
      var 均2 = 整(总 / 六项.length), 零2 = 总 - 均2 * 六项.length;
      六项.forEach(function (k, i) { 出[k] = Math.min(单项, 均2 + (i < 零2 ? 1 : 0)) });
    }
    return 出;
  }

  /** 性格表由所属规则包显式传入；纯计算层不读取任何全局数据。 */
  function 解析性格(值, 表) {
    if (typeof 值 === 'string') return (Array.isArray(表) ? 表 : []).filter(function(p) { return 文(p && p.名) === 文(值) })[0] || null;
    return 是对象(值) ? 值 : null;
  }
  /** 装配唯一入口：只有未提供EV时使用作者既定的等级成长。 */
  function 个体成长(种族值, 等级, iv, ev, 性格, 选项) {
    var o = 选项 || {}, 性 = 解析性格(性格, o.性格表);
    var I = 个体值(iv), E = ev == null ? 努力值(等级, 性) : ev;
    return { 六维: 六维(种族值, 等级, I, E, 性, o), 性格: 性, 个体值: I, 努力值: E };
  }

  /* ---------------- 六维（官方 gen5） ---------------- */

  /**
   * 六维：官方公式，一个字符都没改。
   *   生命 = ⌊(2R + IV + ⌊EV/4⌋) × L / 100⌋ + L + 10
   *   其余 = ⌊(⌊(2R + IV + ⌊EV/4⌋) × L / 100⌋ + 5) × 性格倍⌋
   */
  function 六维(种族值, 等级, iv, ev, 性格, 选项) {
    var o = 选项 || {};
    var R = 是对象(种族值) ? 种族值 : {};
    var L = 夹(Math.round(数(等级, 1)), 1, Math.round(数(o.最高等级, 999)));
    var I = 个体值(iv), E = 是对象(ev) ? ev : {};
    var 升 = 性格 && 性格.升 ? 文(性格.升) : '';
    var 降 = 性格 && 性格.降 ? 文(性格.降) : '';
    var 倍 = 数(性格 && 性格.倍, 1.1);

    var 出 = {};
    六项.forEach(function (k) {
      var 基 = 2 * 数(R[k], 1) + I[k] + 整(数(E[k], 0) / 4);
      var 体 = 整(基 * L / 100);
      if (k === '生命') { 出[k] = 体 + L + 10; return }
      var v = 体 + 5;
      if (升 && 降 && 升 !== 降) {
        if (k === 升) v = v * 倍;
        else if (k === 降) v = v * (2 - 倍);   /* 1.1 的对面是 0.9，用 2−倍 而不是写死 0.9 */
      }
      出[k] = 整(v);
    });
    return 出;
  }

  /* 训练家只描述独立境界，不再限制宝可梦等级。 */
  var 训阶 = ['新手','初级','中级','高级','资深','专业','天王级','冠军级'];
  function 训练家表() { return 训阶.map(function(名,i){return {级:i+1,名:名};}); }
  function 训练家(级) {
    if (typeof 级 !== 'number' || !Number.isInteger(级) || 级 < 1 || 级 > 8) throw Error('训练家等级须为1..8整数');
    return {级:级,名:训阶[级-1]};
  }
  /* ---------------- 等级上限 ---------------- */

  /**
   * 等级上限。
   *   · NPC **严格 ≤ 硬顶**（默认 100）—— 这条不可配，配了就是给 NPC 开后门
   *   · 主角能不能突破 100 是**作者的开关**（默认开，因为神兽都 150 了）
   *   · 突破后公式不认上限，属性经验照常算
   */
  function 等级上限(选项) {
    var o = 选项 || {};
    var 硬顶 = 夹(Math.round(数(o.硬顶, 100)), 1, 999);
    var 可突破 = o.允许突破 !== false;
    var 突破至 = 夹(Math.round(数(o.突破至, 150)), 硬顶, 999);
    var 主角顶 = 可突破 ? Math.max(突破至, 硬顶) : 硬顶;
    return {
      硬顶: 硬顶,
      可突破: 可突破,
      突破至: 可突破 ? 突破至 : 硬顶,
      NPC上限: 硬顶,
      主角上限: 主角顶,
      说明: 可突破
        ? 'NPC 最高 ' + 硬顶 + ' 级；主角的宝可梦可突破到 ' + 突破至 + ' 级（属性与经验照公式算）'
        : '全员最高 ' + 硬顶 + ' 级（作者关掉了突破）'
    };
  }

  /** 某一方实际能用到的上限 */
  function 上限(是否主角, 选项) {
    var r = 等级上限(选项);
    return 是否主角 ? r.主角上限 : r.NPC上限;
  }

  /* ---------------- 携带上限 ---------------- */

  /**
   * 战斗相关的携带物只能 1 件（含规则类）。
   * 用户原话：「防止太混乱，其实是写给主角的一个便利」——
   * **这条不进设定库**，它和剧情无关，是纯粹的操作简化。
   */
  function 战斗相关(道具) {
    return !(道具 && 道具.非战斗 === true);
  }
  function 校验携带(道具们, 选项) {
    var o = 选项 || {};
    var 上限 = Math.max(1, Math.round(数(o.上限, 1)));
    var 列 = (道具们 || []).filter(战斗相关);
    if (列.length <= 上限) return [];
    return [{
      级别: '红', 码: '携带超限',
      话: '带了 ' + 列.length + ' 件战斗道具，上限是 ' + 上限 + ' 件（规则类也算在内）：' + 列.map(function (d) { return 文(d && d.名) || '未命名' }).join('、'),
      修: '只留一件，其余放背包'
    }];
  }

  /* ---------------- 属性加点（修仙 / 魔法 的成长） ---------------- */

  var 倾向们 = ['本命', '均衡', '保命', '抢手'];

  /**
   * 倾向 → 权重表。
   * **只给属性，不给派生**：属性点会顺着功法系数放大，派生点不会 ——
   * 把点加在「攻击」上，玩家会觉得自己白练了一层。
   */
  function 权重表(倾向, 主, 副, 选项) {
    var o = 选项 || {};
    var 主们 = (主 || []).slice(), 副们 = (副 || []).slice();
    var 全 = 主们.concat(副们);
    var 抢 = 文(o.抢手键) || (全.indexOf('身法') >= 0 ? '身法' : '敏捷');
    var 保 = 文(o.保命键) || (全.indexOf('体质') >= 0 ? '体质' : '体质');

    function 均(列, 总比) {
      var m = {};
      列.forEach(function (k) { m[k] = (m[k] || 0) + 总比 / 列.length });
      return m;
    }
    function 并(a, b) {
      var m = {}; [a, b].forEach(function (x) { Object.keys(x).forEach(function (k) { m[k] = (m[k] || 0) + x[k] }) });
      return m;
    }

    if (倾向 === '均衡') return 均(全, 1);
    if (倾向 === '保命') {
      var 余 = 全.filter(function (k) { return k !== 保 });
      return 并((function () { var m = {}; m[保] = 0.5; return m })(), 余.length ? 均(余, 0.5) : {});
    }
    if (倾向 === '抢手') {
      /* 抢手键不一定在职业属性里（比如法修没有身法），那就退回主属性 */
      var 键 = 全.indexOf(抢) >= 0 ? 抢 : (主们[0] || 全[0]);
      var 剩 = 全.filter(function (k) { return k !== 键 });
      return 并((function () { var m = {}; m[键] = 0.5; return m })(), 剩.length ? 均(剩, 0.5) : {});
    }
    /* 本命：主 70% / 副 30% */
    return 并(主们.length ? 均(主们, 0.7) : {}, 副们.length ? 均(副们, 0.3) : {});
  }

  /**
   * 累计点数（第 1 层到第 L 层一共得了多少）。
   * 用**累计取整**而不是「每层 round」：每层各自取整会丢点 ——
   * 5 点想按 70/30 分，每层 round(3.5)=4 / round(1.5)=2，十层下来多出 10 点。
   */
  function 累计点数(职业, 层, 选项) {
    var o = 选项 || {};
    var L = Math.max(0, Math.round(数(层, 0)));
    var 每层 = 数(o.每层, 5);
    var 总 = Math.round(每层 * L);
    var 权 = 权重表(文(o.倾向) || '本命', (职业 && 职业.主属性) || [], (职业 && 职业.副属性) || [], o);
    var 键们 = Object.keys(权);
    var 出 = {}, 已 = 0;
    键们.forEach(function (k, i) {
      var v = (i === 键们.length - 1) ? (总 - 已) : Math.round(总 * 权[k]);
      出[k] = v; 已 += v;
    });
    return 出;
  }

  /** 第 L 层这一层实际加了什么（累计差分） */
  function 本层加点(职业, 层, 选项) {
    var 今 = 累计点数(职业, 层, 选项), 前 = 累计点数(职业, Math.max(0, Math.round(数(层, 1)) - 1), 选项);
    var 出 = {};
    Object.keys(今).forEach(function (k) { 出[k] = 今[k] - (前[k] || 0) });
    return 出;
  }

  var API = {
    倾向们: 倾向们, 权重表: 权重表, 累计点数: 累计点数, 本层加点: 本层加点,
    六项: 六项, IV范围: IV范围, EV单项: EV单项, EV总: EV总,
    野生个体值: 野生个体值, 初始搭档个体值: 初始搭档个体值, 神兽保底个体值: 神兽保底个体值, 个体评定: 个体评定, 个体值: 个体值, 加点: 加点,
    剧情培养值: 剧情培养值, 努力值: 努力值, 六维: 六维, 解析性格: 解析性格, 个体成长: 个体成长,
    等级上限: 等级上限, 上限: 上限,
    训练家表: 训练家表, 训练家: 训练家,
    战斗相关: 战斗相关, 校验携带: 校验携带
  };
  try { if (typeof window !== 'undefined') window.养成值 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
