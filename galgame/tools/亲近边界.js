(function (根) {
  'use strict';
  const 默认阶段 = { 牵手: '交好', 拥抱: '信任', 亲吻: '知心' };
  const 后果默认 = { 故意无视好感: -15, 故意无视厌恶: 20, 意外影响好感: -3, 意外影响厌恶: 2 };
  const 列 = x => Array.isArray(x) ? x : [];
  const 文 = x => typeof x === 'string' ? x.trim() : '';
  const 限 = (x, 小, 大, 缺) => typeof x === 'number' && Number.isFinite(x) ? Math.max(小, Math.min(大, x)) : 缺;

  function 明确未成年(对象) {
    const 说明 = String(对象?.人设?.年龄设定 ?? 对象?.年龄设定 ?? '').trim();
    if (/^\d{1,3}$/.test(说明)) return Number(说明) < 18;
    return Array.from(说明.matchAll(/(?<!\d)(\d{1,3})(?:\s*[-–—~～至]\s*(\d{1,3}))?\s*岁/gu))
      .some(([, 起, 止]) => Number(起) < 18 || (止 !== undefined && Number(止) < 18));
  }
  function 作者成年(对象) {
    return 对象?.亲密边界?.成年 === true && !明确未成年(对象);
  }
  function 布尔条件(原, 变量们) {
    if (原 == null || 原 === '') return null;
    const 变量 = 文(typeof 原 === 'string' ? 原 : 原.变量);
    if (!变量们.has(变量)) return false;
    return { 变量, 值: typeof 原 === 'string' || 原.值 !== false };
  }
  function 参与人(节点) {
    return 列(节点?.人物).map(x => 文(x?.角色 || x?.名 || x)).filter(Boolean);
  }
  function 编译(关系, 图, 定义, 变量, 阶段表, 心防) {
    const 原 = 关系?.亲密边界, 情境 = 列(原?.情境);
    const 声明节点 = [...new Set(情境.flatMap(x => [x?.节点, ...列(x?.后果).map(y => y?.节点)]).filter(x => typeof x === 'string' && x))];
    const 结果 = { 声明节点, 事件: {}, 启用: 原?.启用 === true && 原?.主角成年 === true &&
      !明确未成年(关系?.主角) && 关系?.心墙压档 !== false };
    if (!结果.启用) return 结果;
    const 节点表 = new Map(列(图?.节点).map(n => [n.id, n]));
    const 变量表 = new Map(列(变量).map(v => [v.名, v.值类型 || v.类型]));
    const 布尔们 = new Set([...变量表].filter(([, 类型]) => 类型 === 'boolean').map(([名]) => 名));
    const 成人 = new Map();
    for (const [键, r] of Object.entries(关系.角色 || {})) {
      if (!作者成年(r) || 变量表.get('好感度_' + 键) !== 'number' || 变量表.get('心墙_' + 键) !== 'number') continue;
      成人.set(键, 键);
      if (r.显示名) 成人.set(r.显示名, 键);
    }
    const 档名 = 阶段表.map(r => r.名);
    const 可绑事件 = (id, 位置) => {
      const n = 节点表.get(id);
      return !!n?.场景 && n.场景 === 位置.场景 && n.id !== 位置.id && !!定义?.[id] &&
        n.重复?.可 !== true && !Object.hasOwn(结果.事件, id);
    };
    const h = 原.后果 || {};
    const 后果值 = {
      故意无视好感: 限(h.故意无视好感, -100, -10, 后果默认.故意无视好感),
      故意无视厌恶: 限(h.故意无视厌恶, 10, 100, 后果默认.故意无视厌恶),
      意外影响好感: 限(h.意外影响好感, -9, 0, 后果默认.意外影响好感),
      意外影响厌恶: 限(h.意外影响厌恶, 0, 9, 后果默认.意外影响厌恶)
    };
    for (const x of 情境) {
      const 现场 = 节点表.get(x?.所在), 事项 = 文(x?.动作);
      const 轮值 = 列(x?.参与人).length ? 列(x.参与人) : [x?.角色];
      const 角色们 = [...new Set(轮值.map(名 => 成人.get(名)))];
      if (!现场?.场景 || !Object.hasOwn(默认阶段, 事项) || !角色们.length || 角色们.includes(undefined) ||
          !角色们.every(名 => 参与人(现场).some(p => 成人.get(p) === 名))) continue;
      const 人 = 角色们.map(名 => {
        const 配置 = 关系.角色[名].亲密边界;
        const 最低 = 配置.最低阶段?.[事项] || 原.最低阶段?.[事项] || 默认阶段[事项];
        return { 名, 最低, 禁止: !档名.includes(最低) || !列(配置.允许动作).includes(事项) || 配置.偏好?.[事项] === '回避' };
      });
      const 表达 = 布尔条件(x.表达条件, 布尔们), 压力 = 布尔条件(x.压力条件, 布尔们), 适宜 = 布尔条件(x.适宜条件, 布尔们);
      if ([表达, 压力, 适宜].includes(false)) continue;
      if (!人.some(r => r.禁止) && 可绑事件(x.节点, 现场)) {
        const 事件参与 = 参与人(节点表.get(x.节点)).map(p => 成人.get(p));
        if (事件参与.length && 事件参与.every(名 => 角色们.includes(名)) && 角色们.every(名 => 事件参与.includes(名))) {
          结果.事件[x.节点] = { 类型: '亲近', 所在: 现场.id, 人, 表达, 压力, 适宜 };
        }
      }
      for (const 后果 of 列(x.后果)) {
        const 类型 = 后果?.类型;
        if (!['故意无视', '意外影响'].includes(类型) || !可绑事件(后果.节点, 现场)) continue;
        const 对象 = 成人.get(后果.角色) || (角色们.length === 1 ? 角色们[0] : null);
        const 后果人 = 参与人(节点表.get(后果.节点)).map(p => 成人.get(p));
        if (!对象 || !角色们.includes(对象) || !后果人.includes(对象) || 后果人.includes(undefined)) continue;
        const 拒绝节点 = 节点表.get(后果.拒绝事件);
        if (类型 === '故意无视' && (!定义[后果.拒绝事件] || 后果.拒绝事件 === 后果.节点 ||
            拒绝节点?.场景 !== 现场.场景 || !参与人(拒绝节点).some(p => 成人.get(p) === 对象))) continue;
        const 减轻 = 类型 === '意外影响' && 后果.立即停止 === true ? 0.5 : 1;
        结果.事件[后果.节点] = { 类型, 所在: 现场.id, 对象,
          拒绝编号: 类型 === '故意无视' ? 图.事件信号编号表?.[后果.拒绝事件] : null,
          好感: Math.trunc(后果值[类型 + '好感'] * 减轻), 厌恶: Math.trunc(后果值[类型 + '厌恶'] * 减轻) };
      }
    }
    return { ...结果, 阶段: 阶段表, 心防 };
  }

  function 有效阶段(好感, 心墙, 表, 心防) {
    if (!Number.isFinite(好感) || !Number.isFinite(心墙)) return -1;
    let 当前 = -1;
    const 地板 = 表.findIndex(r => r.名 === 心防.地板);
    for (let i = 0; i < 表.length && 好感 >= 表[i].起; i++) {
      if (i <= 地板 || 心墙 <= 心防.上限[表[i].名]) 当前 = i;
    }
    return 当前;
  }
  function 满足(条件, 态) {
    if (!条件) return true;
    const 值 = 态[条件.变量];
    return typeof 值 === 'boolean' && 值 === 条件.值;
  }
  function 事件可行(规则, 节点, 源, 态, 事件账) {
    const 项 = 规则?.事件?.[节点];
    if (!项) return !规则?.声明节点?.includes(节点);
    if (项.所在 !== 源 && 节点 !== 源 && 事件账.活动?.来源 !== 项.所在) return false;
    if (项.类型 === '故意无视') return !!项.拒绝编号 && Object.hasOwn(事件账.完成, 项.拒绝编号);
    if (项.类型 === '意外影响') return true;
    return 满足(项.表达, 态) && 满足(项.适宜, 态) &&
      (!项.压力 || 满足({ ...项.压力, 值: !项.压力.值 }, 态)) &&
      项.人.every(({ 名, 最低 }) => !事件账.边界后果?.拉开?.includes(名) &&
        有效阶段(态['好感度_' + 名], 态['心墙_' + 名], 规则.阶段, 规则.心防) >= 规则.阶段.findIndex(r => r.名 === 最低));
  }
  根.Gal亲近边界 = Object.freeze({ 编译, 事件可行 });
})(typeof window !== 'undefined' ? window : globalThis);
