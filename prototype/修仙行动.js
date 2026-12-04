/* 修仙行动协议：把 AI/玩家的显示名或别名归一到当前合法的正式行动。
 * 只处理修仙包传入的当前行动盘，不计算伤害、不写回状态，也不读取宝可梦数据。 */
(function (根) {
  'use strict';
  function 文(x) { return x == null ? '' : String(x).normalize('NFKC').trim(); }
  function 规范化(原文, 合法项) {
    var raw = 文(原文), 项 = Array.isArray(合法项) ? 合法项 : [];
    if (!raw) return { 好: false, 因: '修仙动作为空，请明确功法或行动' };
    var hits = 项.filter(function (x) {
      return x && !x.歧义 && (文(x.名) === raw || 文(x.动作) === raw);
    });
    var actions = Array.from(new Set(hits.map(function (x) { return 文(x.动作); }).filter(Boolean)));
    if (actions.length === 1) return { 好: true, 动作: actions[0], 原文: raw };
    if (actions.length > 1) return { 好: false, 需澄清: true, 原文: raw, 因: '修仙行动名称有歧义，请说明正式招式或功法来源' };
    return { 好: false, 原文: raw, 因: '未识别到当前修仙行动，请使用当前角色已掌握的功法或行动' };
  }
  根.修仙行动 = { 规范化: 规范化 };
  if (typeof module === 'object' && module && module.exports) module.exports = 根.修仙行动;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
