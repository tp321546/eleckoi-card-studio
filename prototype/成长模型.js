/* 成长模型.js · 等级/经验/属性/境界/敌人分布/难度 的唯一真源（2026-10-20 §17/§18） */
(function () {
  var 默认常量 = {
    每级点: 3, 曲线指数: 1.10, 曲线幂: 1.6,
    强度系数: { 普通: 0.6, 精英: 0.8, 首领: 1.05 },
    难度预设: {
      轻松: { 敌人属性: 0.8, 经验: 1.2, 每级点: 1.2, 掉落: 1.2, 碾压层差: 1, 失败处理: '剧情救场' },
      普通: { 敌人属性: 1.0, 经验: 1.0, 每级点: 1.0, 掉落: 1.0, 碾压层差: 2, 失败处理: '损失资源/轻伤' },
      困难: { 敌人属性: 1.25, 经验: 0.85, 每级点: 0.9, 掉落: 0.8, 碾压层差: 3, 失败处理: '败北分支' },
      硬核: { 敌人属性: 1.5, 经验: 0.7, 每级点: 0.8, 掉落: 0.6, 碾压层差: 4, 失败处理: '永久损失/删档风险' }
    }
  };
  function 夹(x, a, b) { x = Number(x); if (!isFinite(x)) x = a; return Math.min(b, Math.max(a, x)) }
  function 取难度(难度) {
    var k = String(难度 || '普通');
    var p = 默认常量.难度预设[k] || 默认常量.难度预设['普通'];
    return { 名: k, 系数: p, 自定义: k === '自定义' };
  }
  function 等级经验(选项) {
    var o = 选项 || {};
    var L = Math.round(夹(o.上限 == null ? 60 : o.上限, 2, 99));
    var E = Math.max(1, Number(o.总经验 == null ? 1000000 : o.总经验) || 1000000);
    var 曲线 = String(o.曲线 || '指数');
    var q = Number(o.参数 && o.参数.q != null ? o.参数.q : (o.q != null ? o.q : 默认常量.曲线指数));
    var p = Number(o.参数 && o.参数.p != null ? o.参数.p : (o.p != null ? o.p : 默认常量.曲线幂));
    if (!isFinite(q) || q <= 1) q = 默认常量.曲线指数;
    if (!isFinite(p) || p <= 0) p = 默认常量.曲线幂;
    var 权 = [], 合 = 0, i;
    for (i = 1; i <= L - 1; i++) {
      var w = 曲线 === '线性' ? i : (曲线 === '幂律' ? Math.pow(i, p) : Math.pow(q, i - 1));
      权.push(w); 合 += w;
    }
    var 级 = [], 累 = 0;
    权.forEach(function (w) { var v = Math.round(E * w / 合); 级.push(v); 累 += v });
    var 差 = E - 累;
    if (级.length) 级[级.length - 1] += 差;
    var 累计 = [], 总 = 0;
    级.forEach(function (v) { 总 += v; 累计.push(总) });
    return { 上限: L, 每级点: Math.round(夹(o.每级点 == null ? 默认常量.每级点 : o.每级点, 1, 20)), 曲线: 曲线, 参数: { q: q, p: p },
      每级经验: 级, 累计: 累计, 总经验: 总, 误差: E ? Math.abs(总 - E) / E * 100 : 0 };
  }
  function 属性成长(选项) {
    var o = 选项 || {};
    var 难度 = 取难度(o.难度);
    var 级 = Math.max(1, Math.round(Number(o.等级 == null ? 1 : o.等级) || 1));
    var 每级 = Number(o.每级点 == null ? 默认常量.每级点 : o.每级点) * 难度.系数.每级点;
    var 加成 = Number(o.每点加成 == null ? 1 : o.每点加成);
    var 基准 = Number(o.初始 == null ? 10 : o.初始) + (级 - 1) * (o.每级点 == null ? 默认常量.每级点 : o.每级点) * 加成;
    var 实际 = Number(o.初始 == null ? 10 : o.初始) + (级 - 1) * 每级 * 加成;
    return { 等级: 级, 基准值: Math.round(基准), 实际值: Math.round(实际), 累计点: (级 - 1) * Math.round(每级), 难度: 难度.名 };
  }
  function 境界映射(选项) {
    var o = 选项 || {};
    var L = Math.round(夹(o.上限 == null ? 60 : o.上限, 2, 99));
    var 大 = Math.max(1, Math.round(Number(o.大境数 == null ? 9 : o.大境数) || 9));
    var 小 = Math.max(1, Math.round(Number(o.小境数 == null ? 4 : o.小境数) || 4));
    /* 层数不能多过级数 —— 一层至少一级 */
    var 层数 = Math.min(大 * 小, L);
    /* **按比例均分，不是固定跨度。**
       原来用 跨 = ceil((L-1)/层数)：60 级 36 层 → 跨=2，走到第 30 层就到 60 了，
       后 6 层直接 break 掉，层数对不上（9 大境 × 4 小境 = 36 层，实际只出 30 层）。
       现在起点按 i*L/层数 均匀铺开，最后一层收到 L 上。 */
    var 出 = [];
    for (var i = 0; i < 层数; i++) {
      var 起 = 1 + Math.floor(i * L / 层数);
      var 止 = (i + 1 < 层数) ? (Math.floor((i + 1) * L / 层数)) : L;
      if (止 < 起) 止 = 起;
      出.push({ 层: i + 1, 大境: Math.floor(i / 小) + 1, 小境: (i % 小) + 1, 起: 起, 止: 止 });
    }
    return 出;
  }
  function 敌人分布(选项) {
    var o = 选项 || {};
    var 层数 = Math.max(1, Math.round(Number(o.层数 == null ? 36 : o.层数) || 36));
    var 中位 = Math.max(1, Number(o.玩家中位 == null ? 100 : o.玩家中位) || 100);
    var 难度 = 取难度(o.难度);
    var 倍 = Number(o.强度系数 && o.强度系数.普通 != null ? o.强度系数.普通 : 默认常量.强度系数.普通);
    function 一套(k, 名称) {
      return { 类型: 名称, 生命: Math.round(中位 * k * 4), 攻击: Math.round(中位 * k), 防御: Math.round(中位 * k * 0.8), 闪避: Math.round(中位 * k * 0.1) };
    }
    var 基准 = [一套(倍, '普通'), 一套(默认常量.强度系数.精英, '精英'), 一套(默认常量.强度系数.首领, '首领')];
    var 实际 = 基准.map(function (x) { return { 类型: x.类型, 生命: Math.round(x.生命 * 难度.系数.敌人属性), 攻击: Math.round(x.攻击 * 难度.系数.敌人属性), 防御: Math.round(x.防御 * 难度.系数.敌人属性), 闪避: Math.round(x.闪避 * 难度.系数.敌人属性) } });
    return { 层数: 层数, 玩家中位: 中位, 强度系数: 倍, 难度: 难度.名, 基准: 基准, 实际: 实际 };
  }
  function 导出(选项) {
    var 等 = 等级经验(选项 || {}), 抗 = 敌人分布(选项 || {});
    return { 等级上限: 等.上限, 每级点: 等.每级点, 总经验: 等.总经验, 曲线: { 类型: 等.曲线, 参数: 等.参数 }, 每级经验: 等.每级经验, 敌人: 抗 };
  }
  function 校验(选项) {
    var o = 选项 || {}, 等 = 等级经验(o), 问题 = [];
    if (等.误差 > 0.5) 问题.push({ 级别: '红', 码: '总经验误差', 话: 'Σ每级经验 与 总经验误差 ' + 等.误差.toFixed(2) + '%（>0.5%）' });
    for (var i = 1; i < 等.每级经验.length; i++) if (等.每级经验[i] <= 0 || 等.每级经验[i] < 等.每级经验[i - 1]) { 问题.push({ 级别: '红', 码: '非单调', 话: '经验曲线非单调/出现 0（第 ' + (i + 1) + ' 级）' }); break }
    /* **看原始输入，不看夹取后的值。**
       等级经验() 会把 上限 夹进 2~99，所以 等.上限 永远查不出越界 ——
       作者填 120，界面照跑、校验一条不报（假绿）。 */
    var 原上限 = Number(o.上限 == null ? 60 : o.上限);
    if (!isFinite(原上限) || 原上限 > 99 || 原上限 < 2) 问题.push({ 级别: '黄', 码: '上限越界', 话: '等级上限应在 2~99（现在填的是 ' + (isFinite(原上限) ? 原上限 : String(o.上限)) + '）' });
    if (等.每级点 > 10) 问题.push({ 级别: '黄', 码: '每级点', 话: '每级自由点 >10（建议 ≤5）' });
    var 困 = 取难度(o.难度);
    if ((o.强度系数 && o.强度系数.普通 > 1.2) || (!o.强度系数 && 默认常量.强度系数.普通 > 1.2)) 问题.push({ 级别: '黄', 码: '普通过强', 话: '普通敌人强度 k >1.2（过强）' });
    return 问题;
  }
  var API = { 默认常量: 默认常量, 取难度: 取难度, 等级经验: 等级经验, 属性成长: 属性成长, 境界映射: 境界映射, 敌人分布: 敌人分布, 导出: 导出, 校验: 校验 };
  try { if (typeof window !== 'undefined') window.成长模型 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
