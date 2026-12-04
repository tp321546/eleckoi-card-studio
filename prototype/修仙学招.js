(function (根) {
  'use strict';
  const 键 = '修仙_已学招式';
  const 文 = x => typeof x === 'string' ? x.trim() : '';
  const 对象 = x => x && typeof x === 'object' && !Array.isArray(x);
  const 有 = (x, k) => Object.prototype.hasOwnProperty.call(x || {}, k);
  const 模式修仙 = x => x === 'cultivation' || x === '修仙';
  const 失败 = x => { throw new Error('修仙学招：' + x); };

  function 书目(原, 上下) {
    if (原 == null) return null;
    if (!模式修仙(上下.模式) || 上下.普通 !== true) 失败('本目录只在普通叙事 × 修仙中可用');
    if (!对象(原) || 原.版本 !== 1 || !文(原.世界ID) || !文(原.主角) || !Array.isArray(原.教习) || !原.教习.length) {
      失败('目录需有版本、世界、主角和明确的教习条目');
    }
    const 世界 = 上下.世界;
    if (!世界 || 世界.id !== 原.世界ID || !文(上下.作品ID)) 失败('世界或作品身份无法核对');
    const 段表 = Array.isArray(世界.成长?.段们) ? 世界.成长.段们.map(x => 文(x?.名)) : [];
    const 世界招 = Array.isArray(世界.技能们) ? 世界.技能们 : [];
    const 主角 = (上下.队伍 || []).filter(u => 文(u?.名) === 原.主角);
    if (主角.length !== 1) 失败('学习对象应对应一个本作正式主角');
    const 开局招 = new Set((主角[0].招式 || []).map(x => 文(x?.名 ?? x)));
    const 已见 = new Set();
    const 条目 = 原.教习.map(row => {
      const { 招式, 节点, 导师ID, 导师, 前置, 示范 } = row || {};
      if (![招式, 节点, 导师ID, 导师, 示范].every(x => 文(x) === x && !!x)) 失败('教习必须明确招式、节点、导师和练习内容');
      if (已见.has(招式) || 开局招.has(招式)) 失败('重复教习或开局已配：' + 招式);
      已见.add(招式);
      const 可学招 = 世界招.filter(s => s?.名 === 招式);
      if (可学招.length !== 1) 失败('招式须来自当前世界唯一已登记的招式：' + 招式);
      const 场合 = (上下.节点 || []).find(n => n?.id === 节点);
      if (!场合 || !文(场合.场景) || 场合.战斗) 失败('找不到可到场的非战斗节点：' + 节点);
      if (上下.校作者) {
        const 人 = (上下.人物 || []).find(x => x?.id === 导师ID);
        if (!人 || 人.title !== 导师 || !Array.isArray(场合.人物) || !场合.人物.includes(导师)) {
          失败('导师身份与实际导图场合不匹配：' + 导师);
        }
      }
      if (前置 != null && (文(前置) !== 前置 || !前置 || !(上下.布尔 || []).includes(前置))) {
        失败('前置须引用本作已声明的普通剧情布尔事实：' + 招式);
      }
      const 原招 = 可学招[0];
      const 瞬移 = (原招.效果们 || []).some(e => e?.类型 === '瞬移');
      const 要境 = [文(原招.最小境), 文(row.最低境界)];
      if (瞬移) {
        if (!文(世界.瞬移?.起步)) 失败('瞬移招式缺世界学习起步境界：' + 招式);
        要境.push(世界.瞬移.起步);
      }
      const 境序 = 要境.filter(Boolean).map(x => {
        if (段表.indexOf(x) < 0) 失败('教习境界未在世界登记：' + x);
        return 段表.indexOf(x);
      });
      const 阶 = 境序.length ? Math.max(...境序) : null;
      const 编译招 = 上下.规则招;
      let 规则ID;
      if (Array.isArray(编译招)) {
        const 命中 = 编译招.filter(s => s?.名 === 招式 && 文(s.id));
        if (命中.length !== 1) 失败('当前战斗规则没有对应的正式招式：' + 招式);
        规则ID = 命中[0].id;
      }
      return { 招式, 节点, 场景: 场合.场景, 导师ID, 导师, 前置: 前置 || null, 示范,
        需段: 阶, 境名: 阶 == null ? '' : 段表[阶], ...(规则ID ? { 规则ID } : {}) };
    });
    return { 版本: 1, 作品ID: 上下.作品ID, 世界ID: 原.世界ID, 主角: 原.主角, 教习: 条目 };
  }

  function 读账(配置, 值) {
    if (值 == null || 值 === '') return [];
    let 账;
    try { 账 = typeof 值 === 'string' ? JSON.parse(值) : null; } catch (_) { 失败('已学存档格式错误'); }
    if (!对象(账) || 账.版本 !== 1 || 账.作品ID !== 配置.作品ID || 账.世界ID !== 配置.世界ID ||
        账.主角 !== 配置.主角 || !Array.isArray(账.已学)) 失败('该已学账不属于当前作品、世界和主角');
    const 已见 = new Set();
    for (const r of 账.已学) {
      if (!文(r?.招式) || !文(r?.导师ID) || !文(r?.节点) || !文(r?.规则ID) || !文(r?.确认号) || 已见.has(r.招式)) {
        失败('已学凭据不全或重复');
      }
      已见.add(r.招式);
    }
    return 账.已学;
  }

  function 正式可学(配置, 行, 上下) {
    const 认主角 = Boolean(配置 && 上下 && (上下.主角 === 配置.主角 || (上下.原主角 === 配置.主角 && 文(上下.主角))));
    if (!配置 || !行 || 上下.模式 !== 'cultivation' || 上下.在战 !== false || !认主角) return '当前没有可学招式的正式修仙主角';
    const 账 = 上下.账;
    if (账?.当前节点 !== 行.节点 || 账?.剧情_所在 !== 行.场景) return '请先到导师实际授课地点';
    if (行.前置 && 账[行.前置] !== true) return '该教习的剧情条件尚未完成';
    const 原段 = 有(账, '进阶_段') ? 账.进阶_段 : 0;
    const 段 = typeof 原段 === 'number' || (typeof 原段 === 'string' && /^\d+$/.test(原段)) ? Number(原段) : NaN;
    if (行.需段 != null && (!Number.isSafeInteger(段) || 段 < 行.需段)) return '达到' + 行.境名 + '后才可学习';
    return '';
  }

  function 候选(配置, 上下) {
    if (!配置 || 上下.模式 !== 'cultivation' || 上下.在战 !== false) return [];
    const 账 = 上下.账;
    const 已学 = new Set(读账(配置, 账?.[键]).map(r => r.招式));
    return 配置.教习.filter(r => r.节点 === 账?.当前节点 && r.场景 === 账?.剧情_所在).map(r => ({
      ...r, 已学: 已学.has(r.招式), 原因: 正式可学(配置, r, 上下)
    }));
  }

  function 确认(配置, 请求, 上下) {
    if (!配置 || !对象(请求) || 请求.玩家确认 !== true || !文(请求.确认号)) 失败('需要玩家实际确认本次教习');
    const 行 = 配置.教习.find(r => r.招式 === 请求.招式 && r.导师ID === 请求.导师ID && r.节点 === 请求.节点);
    const 拒 = 正式可学(配置, 行, 上下);
    if (拒) 失败(拒);
    if (!文(行.规则ID)) 失败('无正式招式键');
    const 旧 = 读账(配置, 上下.账[键]);
    const 曾学 = 旧.find(r => r.招式 === 行.招式);
    if (曾学) return { 已学: true, 凭据: 曾学 };
    const 凭据 = { 招式: 行.招式, 导师ID: 行.导师ID, 节点: 行.节点, 规则ID: 行.规则ID, 确认号: 请求.确认号 };
    const { 版本, 作品ID, 世界ID, 主角 } = 配置;
    return { 已学: false, 凭据, 新账: JSON.stringify({ 版本, 作品ID, 世界ID, 主角, 已学: [...旧, 凭据] }) };
  }

  function 供战(配置, 账, 队, 包) {
    if (!配置 || !账?.[键]) return 队;
    const 已学 = 读账(配置, 账[键]);
    if (!已学.length) return 队;
    let 主 = 队.filter(u => u?.名 === 配置.主角);
    if (!主.length && 文(账?.主角_名)) 主 = 队.filter(u => u?.名 === 文(账.主角_名));
    if (主.length !== 1) 失败('进入战斗前无法定位已学招式的主角');
    const 已授 = new Map(配置.教习.map(r => [r.招式, r]));
    const 初始 = Array.isArray(主[0].招式) ? 主[0].招式 : [];
    const 名们 = new Set(初始.map(m => 文(m?.名 ?? m)));
    const 合 = 初始.slice();
    for (const 凭据 of 已学) {
      const 行 = 已授.get(凭据.招式);
      if (!行?.规则ID || 名们.has(行.招式)) continue;
      const 招 = typeof 包?.查技能 === 'function' ? 包.查技能(行.规则ID) :
        (包?.技能 || 包?.原?.技能 || []).find(x => x?.id === 行.规则ID);
      if (招?.名 !== 行.招式 || 招.id !== 行.规则ID) 失败('已学招式与本场规则不符：' + 行.招式);
      名们.add(行.招式);
      合.push(JSON.parse(JSON.stringify(招)));
    }
    return 队.map(u => u === 主[0] ? { ...u, 招式: 合 } : u);
  }

  根.修仙学招 = { 键, 书目, 读账, 候选, 确认, 供战 };
})(typeof window === 'undefined' ? globalThis : window);
