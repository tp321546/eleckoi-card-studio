/* 宝可梦战外学习的资格与成本。只读取目录，不写个体、库存或会话。 */
(function (根) {
  'use strict';

  const 越种倍率 = 5;
  const 威力档 = [[40, 3], [60, 4], [80, 5], [100, 6], [120, 8], [Infinity, 10]];
  let 缓存;

  function 索引(条目) {
    const 表 = new Map();
    for (const 项 of Array.isArray(条目) ? 条目 : []) {
      if (项?.id) 表.set(项.id, 表.has(项.id) ? null : 项);
    }
    return 表;
  }

  function 目录() {
    const 数据 = 根.宝可梦数据 || {};
    const { 图鉴, 招式, 学习资格 } = 数据;
    if (!缓存 || 缓存.图鉴 !== 图鉴 || 缓存.招式 !== 招式 || 缓存.学习资格 !== 学习资格) {
      const 字典 = 学习资格?.版本 === 1 && 学习资格.字典;
      缓存 = {
        图鉴, 招式, 学习资格,
        物种表: 索引(图鉴), 招式表: 索引(招式), 已解析: new Map(),
        招位: Array.isArray(字典) && new Set(字典).size === 字典.length
          ? new Map(字典.map((id, i) => [id, i])) : null
      };
    }
    return 缓存;
  }

  function 原招(目录值, ID) {
    const 招 = 目录值.招式表.get(ID);
    if (typeof ID !== 'string' || !/^mv_[a-z0-9]+$/.test(ID) || !招 || !招.名 ||
        ID === 'mv_struggle' || /^mv_hiddenpower[a-z]+$/.test(ID) ||
        招.内置 || 招.防御 || 招.临时复制 || 招.复制PP键 || 招.原招ID || 招.原招名 || 招.原招 ||
        Array.isArray(招.衍生) && 招.衍生.some(类别 => 类别 === 'Z招式' || 类别 === '极巨招式')) return null;
    return 招;
  }

  function 解析序号(串, 长) {
    if (串 === '') return new Set();
    if (typeof 串 !== 'string') return null;
    const 位 = 串.split(',').map(s => /^(0|[1-9][0-9]*)$/.test(s) ? Number(s) : -1);
    if (位.some(n => !Number.isSafeInteger(n) || n < 0 || n >= 长)) return null;
    return new Set(位);
  }

  function 物种资格(目录值, 物种ID, 招式ID) {
    const { 学习资格, 招位, 已解析 } = 目录值;
    const 位 = 招位?.get(招式ID);
    if (位 === undefined) return '资料待核';
    if (!已解析.has(物种ID)) {
      const 表 = 学习资格.物种;
      const 行 = 表 && Object.hasOwn(表, 物种ID) ? 表[物种ID] : null;
      if (!Array.isArray(行) || 行.length !== 3 || ![0, 1].includes(行[0])) return '资料待核';
      const 可学 = 解析序号(行[1], 招位.size), 待核 = 解析序号(行[2], 招位.size);
      if (!可学 || !待核 || [...待核].some(i => 可学.has(i))) return '资料待核';
      已解析.set(物种ID, { 完整: 行[0] === 1, 可学, 待核 });
    }
    const 记录 = 已解析.get(物种ID);
    if (记录.可学.has(位)) return '可学';
    return 记录.完整 && !记录.待核.has(位) ? '不在直表' : '资料待核';
  }

  function 基础成本(招) {
    const 变化 = 根.宝可梦变化威力;
    if (!变化 || !['_必杀', '_反击', '_固定', '_威力'].every(键 => Array.isArray(变化[键]))) return null;
    // 分类沿用结算模块已经登记的公式。这里不取实战的动态威力。
    if (变化._必杀.includes(招.名)) return { 档: '必杀', 基础次数: 10 };
    if (变化._反击.includes(招.名)) return { 档: '反击', 基础次数: 8 };
    if (变化._固定.includes(招.名)) return { 档: '固定伤', 基础次数: 6 };
    if (变化._威力.includes(招.名) || ['mv_return', 'mv_frustration', 'mv_weatherball'].includes(招.id)) {
      return { 档: '可变威力', 基础次数: 6 };
    }
    if (招.类型 === '变化') return { 档: '变化', 基础次数: 5 };
    if (!['物理', '特殊'].includes(招.类型) || !Number.isFinite(招.威力) || 招.威力 <= 0) return null;
    return { 档: '基础威力', 基础次数: 威力档.find(([上限]) => 招.威力 <= 上限)[1] };
  }

  // 已用书是持久事实。这里仅算减免后的门槛，调用方负责库存与一次性事务。
  function 训练要求(总次数, 已用书 = false) {
    if (!Number.isSafeInteger(总次数) || 总次数 < 1 || typeof 已用书 !== 'boolean') return null;
    return Math.max(1, 总次数 - Number(已用书));
  }

  function 已学会(实际训练次数, 总次数, 已用书 = false) {
    const 要求 = 训练要求(总次数, 已用书);
    return 要求 !== null && Number.isSafeInteger(实际训练次数) && 实际训练次数 >= 要求;
  }

  /**
   * 兼容原资格枚举。不在直表表示查完已核来源后仍无原招资格。
   * 可训练还依赖成本与作者越种开关，未知数据不能走越种。
   * 总次数可随首次受理持久化，后续用训练要求或已学会核对冻结成本。
   */
  function 评估(物种ID, 招式ID, { 越种学习 = false, 已用书 = false } = {}) {
    const 数据 = 目录();
    const 招 = 原招(数据, 招式ID);
    const 原招ID = 招?.id || null;
    if (!招) return { 资格: '资料待核', 原招ID, 可训练: false, 原因: '无合法原招' };
    if (typeof 物种ID !== 'string' || !/^pk_[a-z0-9]+$/.test(物种ID) || !数据.物种表.get(物种ID)) {
      return { 资格: '资料待核', 原招ID, 可训练: false, 原因: '无有效物种形态' };
    }
    const 资格 = 物种资格(数据, 物种ID, 原招ID);
    if (资格 === '资料待核') return { 资格, 原招ID, 可训练: false, 原因: '跨代学习来源待核' };
    const 越种 = 资格 === '不在直表';
    if (越种 && 越种学习 !== true) return { 资格, 原招ID, 可训练: false, 原因: '越种学习未开启' };
    const 成本 = 基础成本(招);
    if (!成本) return { 资格, 原招ID, 可训练: false, 原因: '招式训练分档待核' };
    const 总次数 = 成本.基础次数 * (越种 ? 越种倍率 : 1);
    const 所需次数 = 训练要求(总次数, 已用书);
    if (所需次数 === null) return { 资格, 原招ID, 可训练: false, 原因: '用书状态非法' };
    return { 资格, 原招ID, 可训练: true, 越种, ...成本, 总次数, 所需次数 };
  }

  const API = Object.freeze({ 评估, 训练要求, 已学会 });
  根.宝可梦学习 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
