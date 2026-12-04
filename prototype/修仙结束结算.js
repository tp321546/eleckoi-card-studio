/* 修仙结束结算：只定义修仙的终局与奖励门，不读取宝可梦字段。 */
(function (根) {
  'use strict';
  function 文(v) { return v == null ? '' : String(v).trim(); }
  var 默认奖励 = { 击杀: '完整', 投降: '按配置', 撤退: '无', 败北: '无', 未分胜负: '无', 环境终止: '无' };
  function 类型(态) {
    var s = 态 || {}, raw = 文(s.结束 || s.终局 || s.结束原因);
    if (s.待处置 && !s.已处置) return '';
    if (raw) {
      if (raw === '环境终止' || raw === '达成条件') return '环境终止';
      if (raw === '投降' || (raw === '放走' && s.敌方投降 === true)) return '投降';
      if (raw === '撤退' || raw === '放走') return '撤退';
      if (raw === '败北' || raw === '被杀') return '败北';
      if (['未分胜负', '撑满回合', '打不完', '同归于尽'].includes(raw)) return '未分胜负';
      if (['击杀', '完胜', '险胜', '惨胜'].includes(raw)) return '击杀';
      return '';
    }
    if (s.环境终止 === true || (s.环境 && s.环境.终止 === true)) return '环境终止';
    if (s.撤退 === true || s.我方撤退 === true) return '撤退';
    if (s.敌方投降 === true || s.对手投降 === true) return '投降';
    if (s.我 && s.敌 && Number(s.我.当前生命) <= 0 && Number(s.敌.当前生命) <= 0) return '未分胜负';
    if (s.我方败北 === true || (s.我 && Number(s.我.当前生命) <= 0)) return '败北';
    if (s.敌方击破 === true || (s.敌 && Number(s.敌.当前生命) <= 0)) return '击杀';
    return '';
  }
  function 判定(态, 规则) {
    var t = 类型(态);
    if (!t) return { 已结束: false, 类型: '', 奖励模式: '无', 可结算: false, 写入域: '修仙' };
    var r = 规则 && 规则.奖励;
    var mode = (r && Object.hasOwn(r, t) ? r[t] : 默认奖励[t]) || '无';
    return { 已结束: true, 类型: t, 奖励模式: mode, 可结算: mode === '完整', 写入域: '修仙', 战斗ID: 文(态 && 态.战斗ID) };
  }
  function 操作ID(态, p) { return 文((p && p.操作ID) || (态 && 态.战斗ID ? 文(态.战斗ID) + ':修仙终局:' + 类型(态) : '')); }
  根.修仙结束结算 = { 默认奖励: 默认奖励, 类型: 类型, 判定: 判定, 操作ID: 操作ID };
})(typeof window !== 'undefined' ? window : globalThis);
