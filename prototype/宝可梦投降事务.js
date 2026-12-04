/* T172 第一阶段：受信 AI 投降意图的纯事务核验。只生成终局候选，不写变量、不结算奖励。 */
(function (根) {
  'use strict';
  const 版本 = 1;
  const 文 = x => typeof x === 'string' ? x.normalize('NFC').trim() : '';
  const 整数 = x => Number.isSafeInteger(x);
  const 复制 = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const 拒 = 因 => ({ 好: false, 因 });
  const 稳定ID = x => /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(文(x));
  const 正回合 = x => 整数(x) && x >= 0;
  const 训练家身份 = x => x && x.野生 === false && x.训练家 === true &&
    (x.身份 == null || x.身份.训练家 === true);
  const 对象 = x => x && typeof x === 'object' && !Array.isArray(x);
  const 数值生命 = x => Number.isFinite(Number(x)) && Number(x) >= 0;

  function 读上下文(c) {
    if (!对象(c)) return 拒('缺少战斗上下文');
    const 模式 = c.模式 == null ? c.包模式 : c.模式;
    if (模式 != null && 文(模式) !== 'pokemon') return 拒('投降事务只接受宝可梦战斗');
    const 战斗ID = 文(c.战斗ID), 会话ID = 文(c.会话ID);
    const 我 = c.我 && (c.我.档 || c.我), 敌 = c.对手 || c.敌;
    if (!战斗ID || !会话ID || !正回合(c.回合)) return 拒('战斗ID、会话ID或回合无效');
    if (!我 || !稳定ID(我.个体ID)) return 拒('己方宝可梦缺少稳定个体ID');
    if (!敌 || !稳定ID(敌.个体ID)) return 拒('对手缺少稳定个体ID');
    if (我.个体ID === 敌.个体ID) return 拒('己方与对手个体ID不能相同');
    if (!训练家身份(敌)) return 拒(敌.野生 === true ? '野生对手不能投降结算' : '未确认对手为训练家');
    if (!数值生命(敌.当前生命) || !数值生命(敌.最大生命) || Number(敌.最大生命) <= 0 ||
      Number(敌.当前生命) > Number(敌.最大生命)) return 拒('对手生命事实无效');
    if (!数值生命(我.当前生命) || !数值生命(我.最大生命) || Number(我.最大生命) <= 0 ||
      Number(我.当前生命) > Number(我.最大生命)) return 拒('己方生命事实无效');
    const 基线 = 文(c.基线ID || c.基线 || c.状态基线);
    if (!基线) return 拒('缺少战斗状态基线');
    return { 好: true, 战斗ID, 会话ID, 回合: c.回合, 基线ID: 基线, 我: 复制(我), 对手: 复制(敌),
      经验参数: 复制(c.分享参数 || c.经验参数 || null) };
  }

  function 读意图(i) {
    if (!对象(i)) return 拒('缺少受信投降意图');
    const 类型 = 文(i.类型 || i.意图);
    if (类型 !== '投降') return 拒('AI 意图不是投降');
    for (const k of ['战斗ID', '会话ID', '个体ID', '对手ID', '操作ID', '基线ID'])
      if (!文(i[k]) || !稳定ID(i[k])) return 拒('投降意图缺少合法' + k);
    if (!正回合(i.回合)) return 拒('投降意图回合无效');
    return { 好: true, 意图: { 类型, 战斗ID: 文(i.战斗ID), 会话ID: 文(i.会话ID),
      个体ID: 文(i.个体ID), 对手ID: 文(i.对手ID), 操作ID: 文(i.操作ID),
      基线ID: 文(i.基线ID), 回合: i.回合, 原话: typeof i.原话 === 'string' ? i.原话 : '' } };
  }

  function 验证(意图, 上下文) {
    const i = 读意图(意图), c = 读上下文(上下文);
    if (!i.好) return i;
    if (!c.好) return c;
    const x = i.意图, s = c;
    if (x.战斗ID !== s.战斗ID || x.会话ID !== s.会话ID) return 拒('投降意图不属于当前战斗会话');
    if (x.回合 !== s.回合) return 拒('投降意图回合已变化');
    if (x.基线ID !== s.基线ID) return 拒('战斗状态基线已变化');
    if (x.个体ID !== s.我.个体ID) return 拒('投降意图己方对象已变化');
    if (x.对手ID !== s.对手.个体ID) return 拒('投降意图对手对象已变化');
    return { 好: true, 意图: x, 状态: s };
  }

  function 已处理(操作ID, 记录) {
    if (!Array.isArray(记录)) return false;
    return 记录.some(x => 文(x) === 操作ID || x && 文(x.操作ID) === 操作ID);
  }

  function 生成(意图, 上下文, 记录) {
    const v = 验证(意图, 上下文);
    if (!v.好) return v;
    if (已处理(v.意图.操作ID, 记录)) return { 好: true, 重复: true, 操作ID: v.意图.操作ID };
    const s = v.状态, x = v.意图;
    return {
      好: true, 重复: false, 版本, 操作ID: x.操作ID, 类型: '投降',
      终局: true, 结果档: '投降', 战斗ID: s.战斗ID, 会话ID: s.会话ID,
      回合: s.回合, 基线ID: s.基线ID, 己方个体ID: s.我.个体ID, 对手ID: s.对手.个体ID,
      伤害: 0, HP补丁: {}, 经验基数: s.经验参数, 奖励: null, 金钱: null,
      事实: { 对手身份: '训练家', 对手生命: s.对手.当前生命, 己方生命: s.我.当前生命, 原话: x.原话 }
    };
  }

  根.宝可梦投降事务 = Object.freeze({
    版本, 验证, 准备: 验证, 生成, 候选: 生成,
    已处理: (操作ID, 记录) => 已处理(文(操作ID), 记录)
  });
})(typeof window !== 'undefined' ? window : globalThis);
