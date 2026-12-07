/* 普通剧情图选择：共享控制器。条件只调用现有故事图引擎，保存/发送复用动作提交。 */
(function (根) {
  'use strict';
  const clone = v => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const 凭据根 = '剧情_选项提交凭据';
  const 战斗绑定根 = '剧情_战斗绑定';
  const 战斗回执根 = '剧情_战斗回执';
  const 发放回执根 = '修仙_奖励操作账';
  const 发放提示根 = '剧情_路线发放回执';
  // 复用历史、导出和编辑重生成已识别的程序前缀；原话仍是消息末段。
  function 发放消息前缀(票) {
    return '〔存档前情〕以下是此前剧情的存档前情，只作为续写依据，不是玩家台词，也不要复述这段说明。\n' +
      '【本轮路线票】'+票+'\n【程序状态】变量/节点等只以存档快照为准，页面已读回；不要根据前情改写程序状态。\n\n';
  }
  const 短程同行根 = '_普通剧情同行覆盖';
  const 发放变量 = { 材料:'材料_库存', 功法书:'战斗_背包', 灵石:'灵石_账' };
  const fail = t => { throw Error('普通剧情桥：' + t); };
  const 战斗对象 = x => x && typeof x === 'object' && !Array.isArray(x);
  const 战斗字段们 = ['启用','必触发','敌人','等级','特性','上场','敌队','对手登记ID','训练家ID','结果变量','结果映射','关闭变量','关闭结果','兼容AI开战'];
  const 战斗保留名 = new Set(['当前节点','剧情_所在',凭据根,战斗绑定根,战斗回执根,发放提示根]);
  function 校验战斗变量名(名, name) {
    if (typeof 名 !== 'string' || !名.trim() || 名.trim() !== 名 || 名.length > 160 || /[\s/<>]/.test(名)) fail(name + '的战斗变量名无效');
  }
  function 战斗安全ID(x) {
    return typeof x === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(x) &&
      ['__proto__','prototype','constructor'].indexOf(x) < 0;
  }
  function 校验战斗(b, name) {
    if (b == null) return;
    if (!战斗对象(b)) fail(name + '的战斗配置必须是对象');
    if (Object.keys(b).some(k => !战斗字段们.includes(k))) fail(name + '的战斗配置含未知字段');
    if (typeof b.启用 !== 'boolean') fail(name + '的战斗配置必须显式写启用');
    if (b.启用 === false) return;
    if (b.对手登记ID != null && !战斗安全ID(b.对手登记ID)) fail(name + '的战斗对手登记ID无效');
    if (b.训练家ID != null && !战斗安全ID(b.训练家ID)) fail(name + '的战斗训练家ID无效');
    const 有登记引用 = !!(b.对手登记ID || b.训练家ID);
    if (有登记引用 && b.敌队 != null) fail(name + '：有对手登记ID/训练家ID时不要再写敌队，阵容由登记数据提供');
    const 敌人们 = b.敌人 == null || b.敌人 === '' ? [] : (Array.isArray(b.敌人) ? b.敌人 : [b.敌人]);
    if (!有登记引用 && !敌人们.length) fail(name + '的战斗敌人必须是 1 到 80 字的名字');
    if (敌人们.length && 敌人们.some(x => typeof x !== 'string' || !x.trim() || x.length > 80)) fail(name + '的战斗敌人必须是 1 到 80 字的名字');
    const 等级们 = b.等级 == null || b.等级 === '' ? [] : (Array.isArray(b.等级) ? b.等级 : [b.等级]);
    if (等级们.some(x => !Number.isFinite(Number(x)) || Number(x) < 1 || Number(x) > 9999 || !Number.isInteger(Number(x)))) fail(name + '的战斗等级无效');
    if (敌人们.length && 等级们.length > 1 && 等级们.length !== 敌人们.length) fail(name + '的战斗等级数量与敌人不一致');
    /* 登记引用决定整队；非空旧字段会被忽略，明确拒绝，空占位仍兼容。 */
    if (有登记引用) {
      const 冲突 = [];
      if (敌人们.length) 冲突.push('敌人');
      if (等级们.length) 冲突.push('等级');
      if (b.特性 != null && b.特性 !== '') 冲突.push('特性');
      if (冲突.length) fail(name + '：有对手登记ID/训练家ID时，' + 冲突.join('、') + '不会生效；请删除这些字段，阵容/等级/特性以登记数据为准');
    }
    if (b.敌队 != null) {
      if (!Array.isArray(b.敌队) || !b.敌队.length) fail(name + '的战斗敌队必须是非空数组');
      b.敌队.forEach(x => {
        if (!战斗对象(x) || Object.keys(x).some(k => !['名','等级','特性','特性槽','野生'].includes(k))) fail(name + '的战斗敌队条目无效');
        if (typeof x.名 !== 'string' || !x.名.trim() || x.名.length > 80) fail(name + '的战斗敌队名字无效');
        if (x.等级 != null && (!Number.isFinite(Number(x.等级)) || Number(x.等级) < 1 || Number(x.等级) > 9999 || !Number.isInteger(Number(x.等级)))) fail(name + '的战斗敌队等级无效');
        if (x.特性 != null && (typeof x.特性 !== 'string' || x.特性.length > 500)) fail(name + '的战斗敌队特性无效');
        if (x.特性槽 != null && (!Number.isInteger(Number(x.特性槽)) || Number(x.特性槽) < 0)) fail(name + '的战斗敌队特性槽无效');
        if (x.野生 != null && typeof x.野生 !== 'boolean') fail(name + '的战斗敌队野生标记无效');
      });
    }
    if (b.结果变量 != null) {
      校验战斗变量名(b.结果变量, name);
      if (战斗保留名.has(b.结果变量)) fail(name + '的战斗结果变量使用了剧情保留名');
    }
    if (b.结果映射 != null) {
      if (!战斗对象(b.结果映射)) fail(name + '的战斗结果映射必须是对象');
      Object.entries(b.结果映射).forEach(([k, v]) => {
        if (!k.trim() || k.length > 80) fail(name + '的战斗结果映射键无效');
        if (typeof v !== 'string' || !v.trim() || v.length > 80) fail(name + '的战斗结果映射值无效');
      });
    }
    if (b.关闭变量 != null && b.关闭变量 !== '') {
      校验战斗变量名(b.关闭变量, name);
      if (战斗保留名.has(b.关闭变量)) fail(name + '的战斗关闭变量使用了剧情保留名');
      if (b.关闭变量 === b.结果变量) fail(name + '的战斗关闭变量不能与结果变量同名');
    }
    if (b.关闭结果 != null) {
      const 列 = Array.isArray(b.关闭结果) ? b.关闭结果 : [b.关闭结果];
      if (!列.length || 列.some(x => typeof x !== 'string' || !x.trim() || x.length > 80)) fail(name + '的战斗关闭结果无效');
    }
    if (b.兼容AI开战 != null && typeof b.兼容AI开战 !== 'boolean') fail(name + '的战斗兼容AI开战必须是布尔值');
    if (b.必触发 != null && typeof b.必触发 !== 'boolean') fail(name + '的战斗必触发必须是布尔值');
  }
  function 战斗配置(n) {
    const b = n && n.战斗;
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.启用 === false) return null;
    const 结果变量 = typeof b.结果变量 === 'string' && b.结果变量.trim() ? b.结果变量.trim() : ('战斗_' + n.id + '_结果');
    return Object.assign({}, b, { 结果变量: 结果变量, 必触发: b.必触发 !== false, 兼容AI开战: b.兼容AI开战 !== false });
  }
  function 图战斗变量们(g) {
    const 出 = [];
    (g && g.节点 || []).forEach(n => {
      const b = 战斗配置(n);
      if (!b) return;
      if (!出.includes(b.结果变量)) 出.push(b.结果变量);
      if (b.关闭变量 && !出.includes(b.关闭变量)) 出.push(b.关闭变量);
    });
    return 出;
  }
  function 战斗规范结果(raw) {
    const t = String(raw || '').trim();
    if (!t) return '';
    if (t === '我方胜' || t === '胜利' || t === '击杀') return '胜';
    if (t === '撤退' || t === '回合上限' || t === '打不完' || t === '我方认输' || t === '撑满回合' || t === '野生对手已脱离战斗' || t === '完成撤离' || t === '带伤撤离') return '退';
    if (t === '同归于尽' || t === '我方败' || t === '被杀' || t === '我方落败' || t === '行动失败' || t === '未分胜负') return '败';
    if (t.indexOf('胜') >= 0 && t.indexOf('败') < 0) return '胜';
    if (t.indexOf('败') >= 0 || t.indexOf('杀') >= 0) return '败';
    if (t.indexOf('退') >= 0 || t.indexOf('认输') >= 0 || t.indexOf('回合上限') >= 0) return '退';
    return '平';
  }
  function 战斗映射结果(b, raw) {
    const 规范 = 战斗规范结果(raw);
    const 映射 = b && b.结果映射 && typeof b.结果映射 === 'object' ? b.结果映射 : null;
    if (映射) {
      if (typeof 映射[raw] === 'string' && 映射[raw].trim()) return 映射[raw].trim();
      if (typeof 映射[规范] === 'string' && 映射[规范].trim()) return 映射[规范].trim();
      if (typeof 映射.默认 === 'string' && 映射.默认.trim()) return 映射.默认.trim();
    }
    return b && b.结果变量 === '战斗_结果' ? raw : 规范;
  }
  function 新凭据(edgeId) {
    const c = 根.crypto;
    if (c && typeof c.randomUUID === 'function') return edgeId + ':' + c.randomUUID();
    if (!c || typeof c.getRandomValues !== 'function') fail('浏览器不支持安全随机数');
    const b = new Uint8Array(16);
    c.getRandomValues(b);
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return edgeId + ':' + h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function text(v, name) { if (typeof v !== 'string' || !v.trim() || v.length > 500) fail(name + '必须是 1 到 500 字的普通文本'); return v; }
  function 校验布尔路径(p) {
    if (!Array.isArray(p) || !p.length || p.some(s => typeof s !== 'string' || !s || ['__proto__','prototype','constructor'].includes(s))) fail('绑定变量路径无效');
    return p;
  }
  function 校验布尔赋值(b, name) {
    if (b == null) return;
    if (!b || typeof b !== 'object' || Array.isArray(b) ||
        Object.keys(b).some(k => !['变量ID','路径','值'].includes(k)) ||
        typeof b.值 !== 'boolean') fail(name + '的布尔赋值无效');
    if (b.变量ID !== undefined && (typeof b.变量ID !== 'string' || !b.变量ID.trim())) fail(name + '的变量ID无效');
    if (b.路径 !== undefined) 校验布尔路径(b.路径);
    if (b.变量ID === undefined && b.路径 === undefined) fail(name + '的布尔赋值缺少变量ID或路径');
  }
  function 校验修仙发放(rows, name) {
    if (rows === undefined) return;
    if (!Array.isArray(rows) || !rows.length || rows.length > 20) fail(name+'的修仙发放须登记 1 到 20 项');
    const seen = new Set();
    for (const x of rows) {
      if (!战斗对象(x) || Object.keys(x).some(k=>!['类','名','数','关联物件'].includes(k)) || !Object.hasOwn(发放变量,x.类) ||
          typeof x.名!=='string' || x.名!==x.名.trim() || !x.名 || x.名.length>80 ||
          /[<>\r\n]/u.test(x.名) || ['__proto__','prototype','constructor'].includes(x.名) ||
          !Number.isSafeInteger(x.数) || x.数<1 || x.数>9999) fail(name+'的修仙发放条目无效');
      if (x.类==='灵石' && !['下品灵石','中品灵石','上品灵石','极品灵石'].includes(x.名))
        fail(name+'的灵石发放须登记正式品级');
      if (x.关联物件!==undefined && (x.类!=='灵石' || typeof x.关联物件!=='string' ||
          !x.关联物件.trim() || x.关联物件.length>80 || /[<>\r\n]/u.test(x.关联物件)))
        fail(name+'的灵石发放关联物件无效');
      const key=x.类+':'+x.名.normalize('NFKC');
      if(seen.has(key))fail(name+'的修仙发放有重复项');
      seen.add(key);
    }
  }
  function 修仙发放读取键(g) {
    const rows=g.连线.flatMap(l=>l.修仙发放||[]);
    return rows.length?[发放回执根,发放提示根,...new Set(rows.map(x=>发放变量[x.类]))]:[];
  }
  function 同行读取键(g) {
    return g.连线.some(l=>l.短程同行)?[短程同行根]:[];
  }
  function 路线同行补丁(edge,v,marker) {
    const 操作=edge.短程同行;
    if(!操作)return {};
    const 现场=根.__普通短程同行?.find(行=>行[0]===edge.从 && 行[1]===v.剧情_所在);
    const 人=现场?.[2]?.find(项=>项[0]===操作.人物ID);
    if(!人)fail('短程同行的公开人物不在正式路线的当前场景');
    if(typeof v[短程同行根]!=='string')fail('短程同行账未正式声明');
    let 账;
    try{账=v[短程同行根].trim()?JSON.parse(v[短程同行根]):{版本:1,末序:-1,同行:[]};}
    catch(e){fail('短程同行账格式无效');}
    if(账?.版本!==1 || !Array.isArray(账.同行) || !Number.isSafeInteger(账.末序) ||
       账.短程!==undefined && (!Array.isArray(账.短程) || 账.短程.some(x=>!x?.ID ||
         !['同行','暂离','门外','待命'].includes(x.状态))))fail('短程同行账格式无效');
    const 现=账.短程||[], 旧=现.find(x=>x.ID===人[0]);
    if(操作.动作==='结束'){
      return 旧?{[短程同行根]:JSON.stringify({...账,短程:现.filter(x=>x.ID!==人[0])})}:{};
    }
    if(旧?.状态==='同行')return {};
    const 同伴={...旧,ID:人[0],姓名:人[1],状态:'同行',地点:'',路线票:marker};
    return {[短程同行根]:JSON.stringify({...账,短程:旧?现.map(x=>x.ID===人[0]?同伴:x):[...现,同伴]})};
  }
  function 读发放账(v, 是否数组, 名) {
    if (typeof v!=='string') fail(名+'尚未登记');
    if (!v.trim()) return 是否数组?[]:{};
    const 已读=JSON.parse(v);
    if (是否数组?!Array.isArray(已读):!战斗对象(已读)) fail(名+'格式无效');
    return 已读;
  }
  function 修仙发放补丁(edge, v, 票, 原话) {
    if (!edge.修仙发放) return {};
    const 模组=根.CARDINFO?.战斗模组;
    const 判=根.战斗包?.判能力?.({模式:模组?.模式,包:模组?.包覆盖||模组?.世界?.定义||根.战斗包?.当前?.()});
    if (模组?.启用===false || 判?.模式!=='cultivation') fail('当前玩法没有修仙发放权限');
    const 回执=读发放账(v[发放回执根],false,发放回执根);
    const 领取ID='剧情连线:'+edge.id, 补={}, 增量=[];
    const 可提示=typeof v[发放提示根]==='string';
    const 记提示=已领=>{ if(可提示)补[发放提示根]=JSON.stringify({票,原话,已领,增量}); };
    const 记增量=(项,实数)=>{
      if(可提示&&Number.isSafeInteger(实数)&&实数>0)增量.push({类:项.类,名:项.名,数:实数});
    };
    if (Object.hasOwn(回执,领取ID)) {
      if(回执[领取ID]===true)记提示(true);
      return 补;
    }
    const 材料项=edge.修仙发放.filter(x=>x.类==='材料'), 灵石项=edge.修仙发放.filter(x=>x.类==='灵石');
    const 书项=edge.修仙发放.filter(x=>x.类==='功法书');
    if (材料项.length || 灵石项.length) {
      if (!根.掉落判定?.入账 || 材料项.length && (!判.可用('材料') || !根.材料?.写) ||
          灵石项.length && (!判.可用('灵石') || !根.灵石?.写)) fail('当前规则账暂时无法收取这份报酬');
      const 得=根.掉落判定.入账({具名:材料项,灵石:灵石项},{
        ...(材料项.length?{材料库:读发放账(v[发放变量.材料],false,发放变量.材料)}:{}),
        ...(灵石项.length?{灵石账:读发放账(v[发放变量.灵石],false,发放变量.灵石)}:{})
      });
      if (得.空 || 得.未认.length) fail('本次有报酬无法按正式目录入账');
      if (材料项.length) {
        补[发放变量.材料]=根.材料.写(得.材料库);
        if(可提示)for(const 项 of 材料项){
          const 名='特殊.'+项.名;
          记增量(项,根.材料.取(补[发放变量.材料],名)-根.材料.取(v[发放变量.材料],名));
        }
      }
      if (灵石项.length) {
        补[发放变量.灵石]=根.灵石.写(得.灵石账);
        if(可提示)for(const 项 of 灵石项)
          记增量(项,根.灵石.取(补[发放变量.灵石],项.名)-根.灵石.取(v[发放变量.灵石],项.名));
      }
    }
    if (书项.length) {
      if (!判.可用('功法') || !判.可用('修为') || !根.功法?.查唯一书 || !根.剧情事件?.背包加) fail('当前玩法无法收取这份功法书');
      let 背包=读发放账(v[发放变量.功法书],true,发放变量.功法书);
      const 物品=模组.物品绑定?.表||[];
      for (const x of 书项) {
        if (!根.功法.查唯一书(模组.功法书,x.名) || 物品.some(r=>根.剧情事件.归一(r?.词条)===根.剧情事件.归一(x.名)))
          fail('功法书「'+x.名+'」须有唯一正式书目');
        const 对应=行=>行&&(!行.类||行.类==='功法书')&&根.剧情事件.归一(行.名||行.词条)===根.剧情事件.归一(x.名);
        const 原行=可提示?背包.find(对应):null;
        背包=根.剧情事件.背包加(背包,x.名,'功法书',x.数);
        if(可提示){
          const 旧数=Number(原行?.数??原行?.份数??0);
          const 正数=Number.isFinite(旧数)?Math.max(0,Math.round(旧数)):0;
          记增量(x,背包.find(对应)?.数-正数);
        }
      }
      补[发放变量.功法书]=JSON.stringify(背包);
    }
    补[发放回执根]=JSON.stringify({...回执,[领取ID]:true});
    记提示(false);
    return 补;
  }
  function condition(c, depth) {
    if (c == null) return;
    if (!c || typeof c !== 'object' || Array.isArray(c) || (depth || 0) > 4) fail('条件结构无效');
    const keys = Object.keys(c), allowed = { 无: ['类型'], 变量比较: ['类型','变量','比较','值'], 事件状态: ['类型','事件','事件ID','状态'], 是否解锁: ['类型','项'], 组合: ['类型','关系','甲','乙'] }[c.类型];
    if (!allowed || keys.some(k => !allowed.includes(k))) fail('未知条件或字段');
    if (c.类型 === '无') return;
    if (c.类型 === '变量比较' && (typeof c.变量 !== 'string' || !['>=','<=','>','<','=','==','!='].includes(c.比较) || !['string','number','boolean'].includes(typeof c.值))) fail('变量比较无效');
    if (c.类型 === '事件状态') {
      const 有ID = Object.prototype.hasOwnProperty.call(c, '事件ID');
      if (有ID ? typeof c.事件ID !== 'string' || !c.事件ID.trim() || c.状态 !== '已完成'
        : typeof c.事件 !== 'string' || !['未发生','进行中','已完成','已失败'].includes(c.状态)) fail('事件条件无效');
    }
    if (c.类型 === '是否解锁' && typeof c.项 !== 'string') fail('解锁条件无效');
    if (c.类型 === '组合') { if (!['且','或'].includes(c.关系) || !c.甲 || !c.乙) fail('组合条件不完整'); condition(c.甲,(depth||0)+1); condition(c.乙,(depth||0)+1); }
  }
  function 校验(g) {
    if (!g || g.版本 !== 1 || !Array.isArray(g.节点) || !g.节点.length || !Array.isArray(g.连线) || !g.连线.length) fail('剧情图结构无效');
    const ids = new Set();
    g.节点.forEach(n => {
      if(!n || typeof n !== 'object' || Array.isArray(n))fail('节点结构无效');
      text(n.id,'节点ID'); if(!/^[A-Za-z0-9_-]{1,80}$/.test(n.id))fail('节点稳定ID无效');
      text(n.标题,'节点标题'); text(n.场景,'场景'); text(n.事实,'事实');
      if(ids.has(n.id))fail('节点ID重复'); ids.add(n.id); condition(n.门槛);
      校验战斗(n.战斗,'「'+n.标题+'」');
      if (n.音乐 !== undefined && (!n.音乐 || typeof n.音乐 !== 'object' || Array.isArray(n.音乐) ||
          Object.entries(n.音乐).some(([k,v]) => !['bgm','ambient'].includes(k) || v !== false && !(typeof v === 'string' && /^#A\d+$/.test(v))))) {
        fail('「'+n.标题+'」的场景音乐设置无效');
      }
    });
    const start = g.节点.find(n=>n.id===g.起点); if(!start)fail('起点不存在');
    if(start.标题.includes('/'))fail('起点标题含变量路径分隔符，请把该字面文本放入节点正文');
    if (!start.门槛 || start.门槛.类型 !== '变量比较' || start.门槛.变量 !== '剧情_所在' || !['=','=='].includes(start.门槛.比较) || start.门槛.值 !== start.场景) fail('进入条件必须精确匹配起点场景');
    if(g.状态变量 !== '事件_'+start.标题+'_状态')fail('事件状态变量不匹配');
    g.节点.forEach(n=>{
      const b=战斗配置(n);if(!b)return;
      if(b.结果变量===g.状态变量)fail('「'+n.标题+'」的战斗结果变量不能是剧情状态变量');
      if(b.关闭变量===g.状态变量)fail('「'+n.标题+'」的战斗关闭变量不能是剧情状态变量');
      if(String(n.类型||'').includes('支线')&&b.结果变量==='战斗_结果')fail('「'+n.标题+'」是支线战斗，必须使用独立结果变量');
    });
    const lines=new Set();
    g.连线.forEach((l,索引)=>{
      const 位置='第'+(索引+1)+'条连线'+(l&&typeof l.id==='string'?'（ID「'+l.id+'」）':'');
      if(!l || typeof l !== 'object' || Array.isArray(l))fail(位置+'结构无效');
      text(l.id,'连线ID');text(l.选项,'选项');condition(l.条件);
      if(lines.has(l.id)||!ids.has(l.从)||!ids.has(l.到))fail(位置+'坏连线');
      校验布尔赋值(l.布尔赋值,'「'+l.选项+'」');
      校验修仙发放(l.修仙发放,'「'+l.选项+'」');
      if(l.修仙发放 && l.布尔赋值)fail(位置+'的修仙发放与布尔赋值须分开登记');
      if(l.短程同行!==undefined){
        const 操作=l.短程同行;
        if(!战斗对象(操作)||Object.keys(操作).some(k=>!['人物ID','动作'].includes(k))||
           !战斗安全ID(操作.人物ID)||!['开始','结束'].includes(操作.动作))fail(位置+'的短程同行结果无效');
        if(l.修仙发放||l.布尔赋值||战斗配置(g.节点.find(n=>n.id===l.到)))
          fail(位置+'的短程同行须登记独立普通场景路线');
      }
      if(l.布尔赋值 && ['当前节点','剧情_所在',g.状态变量,凭据根,发放提示根].includes(l.布尔赋值.路径 ? l.布尔赋值.路径[0] : l.布尔赋值.变量ID))fail(位置+'「'+l.选项+'」的绑定变量不得写入剧情保留变量');
      if(l.从===l.到){
        const 自环节点=g.节点.find(n=>n.id===l.从);
        fail(位置+'「'+l.选项+'」从节点「'+(自环节点?自环节点.标题:l.从)+'」（'+l.从+'）直接回到自身，形成自环。请删除这条自环；如需往返，请拆成经过另一节点的两条连线（例如 '+l.从+'→B、B→'+l.从+'）');
      }
      lines.add(l.id);
    });
    return g;
  }
  function 读取键(g) {
    校验(g);
    const out=new Set(['当前节点',g.状态变量,'剧情_所在']);
    function add(c){if(!c)return;if(c.类型==='变量比较')out.add(c.变量);if(c.类型==='事件状态'&&!c.事件ID)out.add('事件_'+c.事件+'_状态');if(c.类型==='是否解锁')out.add(c.项);if(c.类型==='组合'){add(c.甲);add(c.乙);}}
    g.节点.forEach(n=>add(n.门槛));g.连线.forEach(l=>add(l.条件));
    [...修仙发放读取键(g),...同行读取键(g)].forEach(k=>out.add(k));return [...out];
  }
  /* 状态() 是普通页和战斗页共同绑定的玩家出口：这里只把内部诊断收口成
     可操作提示，原诊断仍留在 错误诊断 / 发送错误 和闭包 error 里。
     保存、开战、结算、重试的分支判断都不读文案，只看原有状态。 */
  const 玩家错误规则 = [
    [/缺少本会话开战证据/, '战斗暂时没有开始：战斗页还停在上一场。请先关闭战斗页再试；若刚选过选项，它已经保存，不用重复点，也可以直接输入“继续”继续剧情。'],
    [/战斗未能开始：战斗页缺少战斗ID/, '战斗暂时没有开始：战斗页没有准备好。请先关闭战斗页再试；若刚选过选项，它已经保存，不用重复点。'],
    [/战斗未能开始：正式战斗页未打开/, '战斗页没有打开。请打开战斗页后再试；若刚选过选项，它已经保存，不用重复点。'],
    [/战斗未能开始：战斗页正忙/, '战斗页正忙。请稍后再试；若刚选过选项，它已经保存，不用重复点。'],
    [/战斗未能开始：请先在战斗页选择首发/, '请先在战斗页选择首发；若刚选过选项，它已经保存，不用重复点。'],
    [/战斗未能开始：战斗页已有结束的战斗/, '战斗页还有上一场没有结算。请先完成结算或关闭战斗页；若刚选过选项，它已经保存，不用重复点。'],
    [/战斗未能开始：上一选择尚未确认/, '上一步还在确认。请稍候，不用重复点击；确认后会自动继续。'],
    [/战斗未能开始/, '战斗暂时没有开始。请先关闭战斗页再试；如果还不行，请把这条提示发给作者。若刚选过选项，它已经保存，不用重复点；也可以直接输入“继续”继续剧情。'],
    [/战斗结果未写回/, '战斗结束了，但结果暂时没有写回剧情。请刷新后再看；已经保存的选择不会丢。'],
    [/宿主明确未接收/, '选择已保存，但这次消息没有发出，不用重复点击。直接输入“继续”即可继续；旧选择不会影响下一轮。'],
    [/宿主未返回完整接收凭据|消息是否送达待核对/, '选择已保存，不用重复点击。可以直接输入“继续”接手；旧回包不会改剧情。'],
    [/选择已保存/, '选择已保存，不用重复点击。可以直接输入“继续”接手；旧回包不会改剧情。'],
    [/收尾未确认/, '选择已保存，正在确认结果。请稍候，不用重复点击；也可以直接输入“继续”接手。'],
    [/^(?:旧选择未写入|旧选择未完成)/, '上一次选择没有写入，已经恢复原进度；直接输入“继续”即可。'],
    [/新输入已接管/, '已经有新的输入接手，旧回包不会改剧情；继续输入即可。'],
    [/当前场景或进度不满足剧情进入条件/, '当前进度还不能进入这段剧情。请先完成当前场景，或回到剧情入口再试。'],
    [/存档冲突/, '存档已经被其它操作更新。请刷新后再选；这次选择不会覆盖新进度。'],
    [/保存结果未确认/, '选择可能已经保存，但结果没有确认。请刷新核对；不用重复点击。'],
    [/读取.*超时|无法读取存档/, '剧情读取暂时失败。请刷新后再试；已经保存的选择不会丢。'],
    [/事务已失效|未知或过期选项|当前节点或进入条件不允许选择/, '这个选项已经失效。请刷新后再选；不会重复保存。'],
    [/本轮已被新输入接管/, '已经有新的输入接手。旧选择不会写入；继续输入即可。'],
    [/本轮保存仍在进行|剧情操作忙/, '上一次操作还在进行。请稍候，不用重复点击。'],
    [/接续未完成/, '上一次选择还在接续。请稍候，或直接输入“继续”。'],
    [/未配置原生变量|未配置剧情写入|目标节点不存在/, '这张卡的剧情配置不完整，请联系作者。'],
    [/会话改变/, '对话已经切换。请刷新后再试；旧选择不会写进新对话。'],
    [/普通剧情桥：/, '剧情操作暂时没有完成。请刷新或重试；已经保存的选择不会重复。']
  ];
  function 玩家错误(诊断){
    const 文 = String(诊断 == null ? '' : 诊断);
    if (!文) return '';
    for (const [规则, 提示] of 玩家错误规则) if (规则.test(文)) return 提示;
    return 文;
  }
  function 创建(o) {
    const graph=clone(校验(o.图)), engine=o.条件引擎;
    if(!engine || typeof engine.求值!=='function'||typeof engine.出边!=='function'||!o.动作提交?.创建)fail('共享引擎或动作提交未加载');
    graph.连线.forEach(l=>{if(l.布尔赋值)校验布尔路径(l.布尔赋值.路径);});
    let view=null,viewSession='',pending=null,error='',inFlight=null,战斗启动中=null,待战=null,待战启动中=null;
    let 接管中=null, 接管代=0, 停止代=0, 令牌代=0, 最近宿主快照=null, 最近宿主原始=null, 最近新输入文本='';
    /* 宿主读取/停止调用的本地上界。只解除桥自己的等待，不把超时冒充成宿主成功。 */
    const 宿主读取毫秒=5000, 停止调用毫秒=8000, 停止本地毫秒=9000;
    /* 本页刚开战、绑定尚未落盘时的短期证据；只在本会话内生效，不替代持久绑定。 */
    const 本桥战果=new Map();
    const 图战斗变量=图战斗变量们(graph);
    const writeKeys=[...new Set(['当前节点',graph.状态变量,'剧情_所在',凭据根,战斗绑定根,战斗回执根,...图战斗变量,...修仙发放读取键(graph),...同行读取键(graph)])];
    const readKeys=[...new Set([...读取键(graph),...图战斗变量,战斗绑定根,战斗回执根])];
    const 条件读键=new Set((graph.条件读路径||[]).map(x=>x.键));
    const 节点表=new Map(graph.节点.map(n=>[n.id,n])),边表=new Map(graph.连线.map(l=>[l.id,l])),出边表=new Map(graph.节点.map(n=>[n.id,[]]));
    graph.连线.forEach(l=>出边表.get(l.从).push(l));
    const 旧版一次性图=graph.节点.length===3&&graph.连线.length===2&&graph.连线.every(l=>l.从===graph.起点&&l.到!==graph.起点)&&new Set(graph.连线.map(l=>l.到)).size===2;
    function 原叶(t,p){
      for(const k of p){if(t==null||typeof t!=='object'||!Object.prototype.hasOwnProperty.call(t,k))fail('绑定变量不存在');t=t[k];}
      if(typeof t!=='boolean')fail('绑定变量不是布尔值');return t;
    }
    function 取布尔绑定(l){
      const b=l&&l.布尔赋值;if(b==null)return null;
      const p=校验布尔路径(b.路径);
      if(writeKeys.includes(p[0])||p[0]===凭据根||typeof b.值!=='boolean')fail('绑定变量路径无效');
      return {路径:p.slice(),值:b.值};
    }
    function 设路径(t,p,值){
      let q=t;
      for(let i=0;i<p.length;i++){
        const k=p[i];
        if(i===p.length-1){q[k]=值;continue;}
        if(q[k]===null||typeof q[k]!=='object'||Array.isArray(q[k]))q[k]={};
        q=q[k];
      }
    }
    /* 从原树读一条叶路径；不把“父节点缺失/类型变了”当成值存在。 */
    function 读叶(t,p){
      let q=t;
      for(const k of p){
        if(q===null||typeof q!=='object'||!Object.prototype.hasOwnProperty.call(q,k))return{有:false,值:undefined};
        q=q[k];
      }
      return{有:true,值:q};
    }
    /* 事务实际写入的叶路径。多段布尔路径只记最末叶，避免把顶层的中间对象当成整值回滚。 */
    function 推导写入叶(t){
      if(t&&Array.isArray(t.写入叶)&&t.写入叶.length)return t.写入叶;
      const 出=[];
      Object.keys(t&&t.patch||{}).forEach(k=>{
        if(t&&t.path&&t.path.length>1&&k===t.path[0])return;
        出.push({路径:[k],值:t.patch[k],有前:Object.prototype.hasOwnProperty.call(t.before||{},k),前值:(t.before||{})[k]});
      });
      if(t&&t.path&&t.path.length>1)出.push({路径:t.path.slice(),值:t.值,有前:true,前值:t.leaf});
      return 出;
    }
    function 取凭据(v){const 对象=!!v&&typeof v==='object'&&!Array.isArray(v),有=对象&&Object.prototype.hasOwnProperty.call(v,凭据根);if(对象&&!有&&根.__普通剧情凭据声明===true)return undefined;const m=有?v[凭据根]:undefined;if(typeof m!=='string')fail('剧情选项提交凭据未声明');return m;}
    /* 正式适配的 o.读 是拍平对象，多段路径必须用 o.读原树 逐叶核对。 */
    function 目标已落(v,t,原树){
      if(!v||typeof v!=='object')return false;
      const 叶们=推导写入叶(t);
      if(叶们.some(x=>x.路径.length>1)&&!原树)return false;
      return 叶们.every(x=>{
        if(x.路径.length===1)return same(v[x.路径[0]],x.值);
        const 叶=读叶(原树,x.路径);
        return 叶.有&&same(叶.值,x.值);
      })&&取凭据(v)===t.marker;
    }
    function 取当前(v){const n=节点表.get(v.当前节点);return n&&v.剧情_所在===n.场景?n:null;}
    function 禁止AI开战(session){return !!view&&String(session)===String(viewSession)&&战斗配置(取当前(view))?.兼容AI开战===false;}
    /* 本次动作的本地令牌。它不冒充宿主回执，只用来让旧异步回包失去写权限。 */
    function 新令牌(事务,阶段){
      return {id:'剧情动作:'+String(事务&&事务.id||'')+':'+(++令牌代),代:令牌代,阶段:阶段||'已保存',有效:true,
        已确认:false,生成:null,回执:null,记录:null};
    }
    function 令牌有效(事务){return !!(事务&&事务.令牌&&事务.令牌.有效===true);}
    function 作废令牌(事务,阶段){
      if(!事务)return;
      if(事务.令牌)事务.令牌.有效=false;
      if(事务.发送)事务.发送.有效=false;
      if(阶段&&事务.令牌)事务.令牌.阶段=阶段;
    }
    function 请求文本(r){return String(r&&(r.原话!=null?r.原话:r.文本)||'');}
    /* 宿主接口可以慢，但不能让桥的接续任务无限悬挂。
       超时只解除本地等待；不把超时当成宿主成功，也不伪造任何回执。 */
    function 带超时(工作,毫秒,话){
      const 限=Number(毫秒);
      if(!Number.isFinite(限)||限<=0)return Promise.resolve(工作);
      let 计=null;
      const 计时=new Promise((_,拒)=>{计=setTimeout(()=>{const e=Error(话||'宿主接口超时');e.超时=true;拒(e);},限);});
      return Promise.race([Promise.resolve(工作),计时]).finally(()=>{if(计)clearTimeout(计);});
    }
    /* 只读取正式宿主公共接口；拿不到就返回 null，不补造 active/generationId。
       传入期望会话时只取该会话；生成状态必须带同一 conversationId 才算本会话证据。 */
    async function 取宿主快照(期望会话){
      let 生成=null,消息=null,记录=null;
      try{if(typeof o.宿主状态==='function')生成=await 带超时(o.宿主状态(),宿主读取毫秒,'宿主生成状态读取超时');}catch(e){生成=null;}
      try{
        if(typeof o.宿主消息==='function'){
          const r=await 带超时(o.宿主消息(),宿主读取毫秒,'宿主消息读取超时');
          消息=Array.isArray(r)?r:(r&&(r.items||r.messages));
        }
      }catch(e){消息=null;}
      try{if(typeof o.本轮发送记录==='function')记录=o.本轮发送记录();}catch(e){}
      const 会话=String(期望会话!=null?期望会话:(viewSession||(pending&&pending.session)||''));
      const 全=Array.isArray(消息)?消息:[];
      const 同=全.filter(m=>m&&String(m.conversationId||'')===会话);
      const 条=(m,i,role)=>({id:String(m.id||''),status:String(m.status||''),role,
        sequence:m.sequence===null||m.sequence===undefined||m.sequence===''?null:
          (Number.isFinite(Number(m.sequence))?Number(m.sequence):null),turnId:String(m.turnId||''),
        generationId:String(m.generationId||''),runId:String(m.runId||''),
        内容:String(m.content==null?'':m.content),序:i});
      const 用户=同.filter(m=>m.role==='user').map(m=>条(m,全.indexOf(m),'user'));
      const 助手=同.filter(m=>m.role==='assistant').map(m=>条(m,全.indexOf(m),'assistant'));
      const 生成同会话=!!(生成&&String(生成.conversationId||'')===会话);
      const 有流式=助手.some(m=>m.status==='streaming');
      const 快照={生成:生成||null,同会话新消息:{用户,助手},原始:同,会话,生成同会话,有流式,
        动作令牌:pending&&pending.令牌?String(pending.令牌.id||''):'',
        生成令牌:String(生成&&生成.generationId||记录&&记录.generationId||''),
        runId:String(生成&&生成.runId||记录&&记录.runId||''),
        turn:Number.isFinite(Number(生成&&生成.turn))?Number(生成.turn):null,
        messageId:String(生成&&生成.messageId||记录&&记录.messageId||''),记录:记录||null};
      if(会话===String(viewSession||(pending&&pending.session)||'')){最近宿主快照=快照;最近宿主原始=同;}
      return 快照;
    }
    function 对外宿主(){
      if(!最近宿主快照)return null;
      const h=最近宿主快照;
      return {生成:h.生成&&clone(h.生成),同会话新消息:clone(h.同会话新消息),动作令牌:h.动作令牌,
        生成令牌:h.生成令牌,runId:h.runId,turn:h.turn,messageId:h.messageId};
    }
    /* 同会话新用户消息 + 回执/generation 身份一起判断；只有唯一证据才算送达。
       发送日常原话可能把“待发前情”拼在原话前面；这里只接受原话本身或以它结尾。 */
    function 原话匹配(内容,原话){const c=String(内容||''),t=String(原话||'');return !!t&&(c===t||c.endsWith('\n\n'+t)||c.endsWith('\n'+t));}
    /* 原协议完成确认：复用中央输出协议；没有协议模块时只接受明确的 N 收尾。 */
    function 原协议确认(内容){
      const s=String(内容||'').trim(),P=根.输出协议;
      if(P&&typeof P.结果收尾==='function'){
        try{if(P.结果收尾(s)===true)return true;}catch(e){}
        /* 普通剧情桥没有 C/r 尝试令牌；16 位 N 同样是原协议收尾，只要求正文完整且无诊断。 */
        const m=/@@N\s+确认=[0-9a-f]{16}@@$/.exec(s);
        if(m&&s.slice(0,m.index).trim()){
          if(typeof P.协议诊断!=='function')return true;
          try{return P.协议诊断(s).length===0;}catch(e){return false;}
        }
        return false;
      }
      const m=/@@N(?:\s+确认=[0-9a-f]{16})?@@$/.exec(s);
      return !!m&&s.slice(0,m.index).trim().length>0;
    }
    function 原协议诊断(内容){
      const P=根.输出协议;
      if(P&&typeof P.协议诊断==='function'){
        try{return P.协议诊断(String(内容||'')).length;}catch(e){return 1;}
      }
      return 0;
    }
    function 正文存在(内容){
      const s=String(内容||''),P=根.输出协议;
      if(P&&typeof P.剥声明==='function'){
        try{return !!String(P.剥声明(s)||'').replace(/<[^>\r\n]*>/g,'').trim();}catch(e){}
      }
      return !!s.replace(/@@[\s\S]*?@@/g,'').replace(/<[^>\r\n]*>/g,'').trim();
    }
    /* 已送达只表示宿主收到；已确认必须同时有本次可归属的完整 assistant(status=complete)，
       且原协议有收尾时该收尾必须通过。仅 user、accepted、partial、cancelled/error 都不算完成。
       不拿开场/别会话/同文本另一动作/旧 stats：会话、基线、原话、消息 ID、turnId 一起限定。 */
    async function 核对送达(事务,监督,快照){
      const 会话=String(事务&&事务.session||'');
      const h=快照?.会话===会话?快照:await 取宿主快照(会话);
      监督=监督||(事务&&事务.发送)||null;
      const 记录=(h&&h.记录)||(监督&&监督.记录)||null;
      const 令牌=(监督&&监督.令牌)||事务.令牌||{};
      const 原话=String(事务&&事务.choice&&事务.choice.文本||'');
      const 基线=Array.isArray(事务&&事务.基线消息)?事务.基线消息.map(String):[];
      const 基线可用=!!(事务&&事务.基线可用);
      const 列=Array.isArray(h&&h.原始)?h.原始:[];
      const 用户列=(h&&h.同会话新消息&&h.同会话新消息.用户)||[];
      const 助手列=(h&&h.同会话新消息&&h.同会话新消息.助手)||[];
      const 候选=用户列.filter(m=>m&&!基线.includes(m.id)&&原话匹配(m.内容,原话));
      let 用户=null;
      const 票=String((记录&&记录.messageId)||(监督&&监督.回执&&监督.回执.messageId)||(令牌.回执&&令牌.回执.messageId)||'');
      if(票){const 命=候选.filter(m=>m.id===票);if(命.length===1)用户=命[0];}
      if(!用户&&候选.length===1&&(基线.length||基线可用))用户=候选[0];
      if(!用户&&候选.length>1&&令牌.生成){
        const 命=候选.filter(m=>{
          const gid=String(令牌.生成.generationId||'').trim(),mid=String(m.generationId||'').trim();
          if(!gid||!mid||gid!==mid)return false;
          const rid=String(令牌.生成.runId||'').trim(),mrid=String(m.runId||'').trim();
          return !rid||!mrid||rid===mrid;
        });
        if(命.length===1)用户=命[0];
      }
      const 记录可认=!!(记录&&记录.messageId&&String(记录.原话||'')===原话&&String(记录.conversationId||'')===会话&&
        !基线.includes(String(记录.messageId))&&候选.some(m=>m.id===String(记录.messageId)));
      const 回执=(监督&&监督.回执)||(记录可认?{accepted:true,conversationId:记录.conversationId,runId:记录.runId,
        messageId:记录.messageId,generationId:记录.generationId}:null);
      const 已送达=!!用户||!!(回执&&回执.accepted===true);
      const g=h&&h.生成;
      const 生成同会话=!!(h&&h.生成同会话);
      let 生成匹配=!!(g&&生成同会话&&g.active===true&&令牌.生成&&生成字段匹配(令牌.生成,g));
      let 后用户=false,助手=null,完成状态='',完成消息='';
      if(用户){
        后用户=用户列.some(m=>m.序>用户.序);
        const 下一用户序=用户列.filter(m=>m.序>用户.序).reduce((a,m)=>Math.min(a,m.序),Infinity);
        const 本回=助手列.filter(m=>m.序>用户.序&&m.序<下一用户序&&
          (!用户.turnId||!m.turnId||String(m.turnId)===String(用户.turnId)));
        助手=本回.length?本回[本回.length-1]:null;
        /* 只把本次发送后持续观察到的活跃生成记为观察中；generationId 可能稍后
           才出现。已观察到结束/终态后，旧事务不得再绑定后来同 runId 的新生成。 */
        if(事务&&生成同会话&&!后用户){
          const 有身份=!!String(g&&g.generationId||'').trim();
          if(g&&g.active===true){
            if(!有身份){if(!事务.生成已结束)事务.生成观察中=true;}
            else if(生成匹配)事务.生成观察中=true;
          }else if(g&&g.active===false&&
            (事务.生成观察中||!!String(令牌.生成&&令牌.生成.generationId||'').trim())){
            事务.生成已结束=true;事务.生成观察中=false;
          }
        }
        /* 绑定令牌必须有本次观察的真实 generationId；缺身份时只等，不写
           runId 占位。已观察到本次生成结束或回合终态后，不再认领新生成。 */
        if(!令牌.生成&&事务&&生成同会话&&g&&g.active===true&&!后用户&&!事务.生成已结束){
          const 身份=生成身份(g,会话);
          if(身份){
            令牌.生成={conversationId:身份.conversationId,generationId:身份.generationId,runId:身份.runId,
              turn:Number.isFinite(Number(g.turn))?Number(g.turn):null};
            生成匹配=生成字段匹配(令牌.生成,g);
            事务.生成观察中=true;
          }
        }
      }
      if(助手){
        完成消息=助手.id;
        if(助手.status==='complete'){
          /* 已登记节点的开战权由战斗页单独限制。完整正文夹带有效 K 时，
             仍可结束剧情选择，待战只使用节点原有配置。空正文和损坏协议仍不确认。 */
          if(!正文存在(助手.内容)||(!原协议确认(助手.内容)&&原协议诊断(助手.内容)>0))完成状态='未收尾';
          else 完成状态='完整';
        }
        else if(['cancelled','error'].includes(助手.status))完成状态=助手.status;
        else if(助手.status==='streaming')完成状态='生成中';
        else 完成状态=助手.status?'未完成':'状态未知';
        if(事务&&['complete','cancelled','error'].includes(助手.status)){
          事务.生成已结束=true;事务.生成观察中=false;
        }
      }else if(用户)完成状态='无助手回合';
      const 已确认=完成状态==='完整';
      const 可归属=!!(用户||生成匹配);
      const 本事务活跃=!!(g&&生成同会话&&g.active===true&&
        (生成匹配||(!令牌.生成&&用户&&!后用户&&事务&&事务.生成观察中&&!事务.生成已结束)));
      const 他事务活跃=!!(g&&生成同会话&&g.active===true&&可归属&&!本事务活跃);
      const 归属未知=!!(g&&生成同会话&&g.active===true&&!可归属);
      /* 生成身份匹配到本事务且此刻 active，才是“本事务生成确实开始过”的证据；
         仅同会话 user 消息或 accepted 回执只证明已送达，不能证明生成已结束。 */
      if(生成匹配&&事务)事务.已见生成=true;
      const 发=监督||(事务&&事务.发送)||null;
      const 发送已结算=!!(发&&发.底层已结算);
      if(发送已结算&&事务)事务.发送已结算=true;
      return {快照:h,列,用户,助手,后用户,回执,已送达,已确认,完成状态,完成消息,生成:g,
        生成同会话,生成匹配,本事务活跃,他事务活跃,归属未知,有流式:!!(h&&h.有流式),会话,原话,基线,
        发送已结算,已见生成:!!(事务&&事务.已见生成)};
    }
    /* 持久绑定兼容旧值：节点|待战 / 节点|战斗ID；新值第三段是可审计的开战证据 JSON。 */
    function 编战斗绑定(节点,ID,证据){
      const 头=String(节点||'')+'|'+String(ID||'');
      if(!证据)return 头;
      return 头+'|'+JSON.stringify(证据);
    }
    function 分战斗绑定(raw){
      const s=String(raw||''),i=s.indexOf('|');
      if(i<0)return{节点:s,ID:'',证据:null};
      const j=s.indexOf('|',i+1);
      const 节点=s.slice(0,i), ID=j<0?s.slice(i+1):s.slice(i+1,j);
      let 证据=null;
      if(j>=0){
        try{const x=JSON.parse(s.slice(j+1));if(x&&typeof x==='object'&&!Array.isArray(x))证据=x;}catch(e){}
      }
      return{节点,ID,证据};
    }
    let 待选择的伤势=null;
    const 未明伤势目标='这次回复有无法对应到唯一参战者的战前伤势';
    function 记待选择的伤势(核对,会话,消息){
      待选择的伤势=消息?{会话,凭据:核对.凭据,消息}:null;
    }
    function 战前助手原文(P,m){
      const 正文=P?.宿主正文(m.content);
      return 正文?P.剥声明(正文):'';
    }
    async function 最近战前来源(消息,session){
      const P=根.输出协议;
      const 是公开消息=m=>m?.conversationId===session&&['user','assistant'].includes(m.role);
      const 同会话=消息.filter(是公开消息);
      const 助手=同会话.filter(m=>m.role==='assistant'&&m.status==='complete').sort((a,b)=>a.sequence-b.sequence);
      let 正式=[],页=null;
      try { 正式=await o.核实历史角色?.(session,助手.slice(-4)) || []; } catch(e) {}
      const 此前=正式.filter(m=>m.id&&Number.isSafeInteger(m.sequence))
        .map(m=>({序:m.sequence,正文:战前助手原文(P,m)}))
        .filter(x=>x.正文&&x.正文.length<=3200);
      try { 页=await o.宿主历史页?.(); } catch(e) {}
      const 同页=Array.isArray(页?.items)&&页.items.filter(是公开消息);
      const 投影完整=助手.length===此前.length&&助手.every(m=>此前.some(x=>x.序===m.sequence));
      const 证完整=!!(页?.hasMore===false&&同页&&投影完整&&同页.length===同会话.length&&
        同会话.every(m=>同页.some(x=>x.id===m.id&&x.sequence===m.sequence&&x.content===m.content)));
      return { 此前, 证完整 };
    }
    async function 核对待战伤势(待,session){
      const 等待={因:'正在核对这次开战前的正式回复'};
      const P=根.输出协议,h=await 取宿主快照(session);
      if(!P||h.生成?.active!==false||!h.生成同会话||h.有流式)return 等待;
      const 用户=h.原始.filter(m=>m.role==='user'&&m.sequence>待.末序);
      if(用户.length!==1||用户[0].status!=='complete'||!原话匹配(用户[0].content,待.原话))return 等待;
      const u=用户[0],a=h.原始.filter(m=>m.role==='assistant'&&m.sequence>u.sequence).at(-1);
      if(!u.id||!a?.id||a.status!=='complete'||!正文存在(a.content))return 等待;
      const 失败={因:'这次回复没有给出可以确认的战前伤势',消息:String(a.id)};
      // 角色回执缺少关联时，仍可由玩家按已保存的原地图选择进入。该分支没有写入伤势的资格。
      if(u.turnId&&a.turnId&&u.turnId!==a.turnId)return 失败;
      try { if(!await o.原生同轮?.(session,u,a))return 失败; } catch(e) { return 失败; }
      const 正式正文=P.宿主正文(a.content);
      if(!正式正文||原协议诊断(正式正文)>0)return 失败;
      const 声明们=P.取声明(正式正文),伤=声明们.filter(d=>d.类型==='前');
      const 行们=正式正文.split(/\r?\n/).map(行=>行.trim()).filter(Boolean);
      if(!伤.length){
        if(声明们.length===1&&P.结果收尾?.(正式正文)===true&&await o.存在已记战前伤?.(session,待.凭据)){
          return {消息:String(a.id),登记:[],采用已记:true};
        }
        const 短票=P.尝试确认串?.(待.凭据);
        if(!短票||待.证完整!==true||待.无伤确认!==短票||声明们.length!==1||
          行们.at(-1)!=='@@N 确认='+短票+'@@'||P.结果收尾?.(正式正文,短票)!==true)return 失败;
        return {消息:String(a.id),登记:[]};
      }
      const 尾行=行们.slice(-伤.length);
      if(声明们.length!==伤.length||new Set(尾行).size!==尾行.length||!伤.every(项=>尾行.includes(项.原文)))return 失败;
      const 引文们=伤.map(x=>String(x.属性.因||'')).filter(x=>x.length>=6&&x.length<=160);
      const 此前=h.原始.filter(m=>m.role==='assistant'&&m.status==='complete'&&m.id&&Number.isSafeInteger(m.sequence)&&m.sequence<u.sequence)
        .filter(m=>{const 文=战前助手原文(P,m);return 引文们.some(x=>文.includes(x));});
      let 原证=[];try { 原证=(await o.核实历史角色?.(session,此前) || []).sort((左,右)=>左.sequence-右.sequence); } catch(e) {}
      const 已报=new Set(),登记=[],档们=new Set(['轻伤','半血','重伤','濒死']);
      for(const 项 of 伤){
        const d=项.属性,名=String(d.目标||''),引用=String(d.因||''),血=d.血;
        if(!名||d.认输||d.态||d.状态||d.增||d.层||(!血&&!d.剧情)||(血&&!档们.has(血)))return 失败;
        const 原=引用.length>=6&&引用.length<=160&&原证.find(m=>战前助手原文(P,m).includes(引用));
        if(!原?.id)return 失败;
        const 唯一源=JSON.stringify([名,原.id,引用]);
        if(已报.has(唯一源))continue;
        已报.add(唯一源);登记.push({目标:名,血,剧情:d.剧情,因:引用,原消息:String(原.id)});
      }
      return {消息:String(a.id),登记};
    }
    function 待核对的开战伤势(v){
      const 绑=分战斗绑定(v?.[战斗绑定根]);
      return 绑.ID==='待战'&&绑.证据?.战前核对===true?绑.证据:null;
    }
    function 记本桥战果(id,证据){
      if(!id)return;
      本桥战果.set(String(id),Object.assign({},证据));
      if(本桥战果.size>8)本桥战果.delete(本桥战果.keys().next().value);
    }
    function 清本桥战果(id){本桥战果.delete(String(id||''));}
    /* 当前页这场战斗能不能算到节点 n 头上。程序开战消息自带节点 ID；
       但节点 ID 相同不等于本会话开的战：新开战必须在剧情绑定里留下
       会话/开战消息/动作凭据/事务证据，旧绑定（节点|战斗ID）只作为老档兼容。
       AI @@K 不带节点 ID，只能靠已持久化的开战消息/绑定/兼容开关作证据，
       不能拿“页里有任意一场战斗”当凭据。 */
    function 页战归属(v,n,session){
      const 页=战斗页(),态=页&&页.态,id=String(态&&态.战斗ID||'');
      if(!id)return{归:false,因:'战斗页没有可认领的战斗',硬:false};
      const 消息=String(态.开战消息||''),前缀='剧情战斗:';
      const 程序前缀=消息.indexOf(前缀)===0,程序节点=程序前缀?消息.slice(前缀.length).split(':')[0]:'';
      if(程序前缀&&!程序节点)return{归:false,因:'战斗页程序开战消息无效',硬:true};
      const 绑=分战斗绑定(v&&v[战斗绑定根]);
      const 本桥=本桥战果.get(id);
      if(绑.节点&&绑.节点!==n.id)return{归:false,因:'剧情战斗绑定属于其他节点',硬:true};
      if(绑.ID&&绑.ID!=='待战'&&绑.ID!==id)return{归:false,因:'剧情已绑定另一场战斗',硬:true};
      /* 正式战斗页开战后会清掉页.待遇；但只要它还在，就先核对同一开战消息的会话。
         这一步必须在“程序节点相同”之前，不能拿节点名绕过会话。 */
      const 待遇=页.待遇;
      if(消息&&待遇&&String(待遇.消息||'')===消息&&待遇.会话!=null&&String(待遇.会话)!==String(session))
        return{归:false,因:'战斗页开战会话已变化',硬:true};
      if(本桥&&String(本桥.战斗ID||id)!==id)return{归:false,因:'本桥开战记录与战斗页ID不一致',硬:true};
      if(本桥&&String(本桥.会话||'')!==String(session))return{归:false,因:'战斗页这场战斗属于其他会话',硬:true};
      if(程序节点&&程序节点!==n.id)return{归:false,因:'战斗页是其他剧情节点的程序战斗',硬:false};
      if(绑.节点===n.id&&绑.ID===id){
        const 证=绑.证据;
        if(!证)return{归:true,旧绑定:true};
        if(String(证.战斗ID||'')!==id)return{归:false,因:'战斗绑定证据的战斗ID不一致',硬:true};
        if(String(证.节点||n.id)!==n.id)return{归:false,因:'战斗绑定证据的节点不一致',硬:true};
        if(String(证.会话||'')!==String(session))return{归:false,因:'战斗绑定属于其他会话',硬:true};
        if(证.确认!==true)return{归:false,因:'战斗绑定未确认开战',硬:true};
        if(证.消息&&消息&&String(证.消息)!==消息)return{归:false,因:'战斗绑定与开战消息不一致',硬:true};
        if(证.凭据&&String(v&&v[凭据根]||'')!==String(证.凭据))return{归:false,因:'战斗绑定的事务凭据已变化',硬:true};
        return{归:true,证据:证};
      }
      if(本桥&&本桥.节点===n.id&&(!消息||!本桥.消息||本桥.消息===消息)&&本桥.确认===true&&
         (!本桥.凭据||String(v&&v[凭据根]||'')===String(本桥.凭据)))
        return{归:true,本桥:true,证据:本桥};
      if(程序节点===n.id)return{归:false,因:'战斗页缺少本会话开战绑定，不能按节点名认领',硬:false,缺证:true};
      const 战=战斗配置(n);
      if(!战||战.兼容AI开战!==true)return{归:false,因:'战斗页不是本节点的程序战斗',硬:false};
      if(!消息)return{归:false,因:'战斗页缺少开战消息凭据',硬:false};
      return{归:true};
    }
    function 目标状态(n){return 出边表.get(n.id).length?'进行中':'已完成';}
    function 目标可入(v,n){
      if(旧版一次性图)return engine.求值(n.门槛,v,条件读键,graph).过===true;
      const w=n.id===graph.起点?clone(v):v;
      if(w!==v)w.剧情_所在=n.场景;
      return engine.求值(n.门槛,w,条件读键,graph).过===true;
    }
    function complete(v){const n=取当前(v);return !!n&&出边表.get(n.id).length===0&&v[graph.状态变量]==='已完成';}
    function 进行中(v){
      const n=取当前(v);if(!n||出边表.get(n.id).length===0)return false;
      const s=v[graph.状态变量];
      if(n.id!==graph.起点)return s==='进行中';
      return ['未发生','进行中'].includes(s)&&engine.求值(n.门槛,v,条件读键,graph).过===true;
    }
    function choices(v){
      if(!进行中(v))return[];
      const source=取当前(v),out=[],seen=new Set();
      engine.出边(graph,source.id,v,条件读键).forEach(x=>{
        if(!x||!x.可选)return;
        const edge=边表.get(x.连线&&x.连线.id),target=节点表.get(x.到);
        if(!edge||!target||edge.从!==source.id||edge.到!==target.id||seen.has(edge.id))return;
        if(!目标可入(v,target))return;
        seen.add(edge.id);out.push({id:edge.id,到:target.id,文本:edge.选项,起点:source.id});
      });
      return out;
    }
    function 找路线(文本, 可选){
      const 归一 = t => String(t || '').normalize('NFKC').trim().replace(/[。.!！]$/, '').trim();
      const 文=归一(文本);
      if(!文)return null;
      const 齐=可选.filter(x=>归一(x.文本)===文);
      if(齐.length)return 齐.length===1?齐[0]:null;
      const 去=/^(?:前往|去往|到达|去|到)\s*(.+)$/.exec(文);
      if(!去)return null;
      const 地=可选.filter(x=>归一(节点表.get(x.到)?.标题)===去[1]);
      return 地.length===1?地[0]:null;
    }
    function 自由路线(文本){return view?找路线(文本,choices(view)):null;}
    async function 走路线(路线, 原话){
      const 当下=状态(), 会话=当下.会话;
      if(!会话 || !当下.可操作 || 当下.错误 || !当下.选项.some(x=>x.id===路线?.id && x.起点===路线.起点 && x.到===路线.到))
        return {好:false,因:'路线已变化，请重新选择'};
      let 生=null;
      try{生=await o.宿主状态?.();}catch(e){}
      if(!生 || 生.conversationId!==会话 || 生.active!==false || await o.会话()!==会话)
        return {好:false,因:'请等当前回复完成后再走这条路线'};
      return await 提交({...路线,原话:原话||路线.文本});
    }
    async function read(session){if(await o.会话()!==session)fail('会话改变');const v=await o.读();if(!v||typeof v!=='object'||Array.isArray(v))fail('无法读取存档');if(await o.会话()!==session)fail('会话改变');return v;}
    function 战斗页(){try{return 根.__战斗页&&根.__战斗页.页||null}catch(e){return null}}
    function 战斗模式(页){try{return String(页&&页.包id||根.CARDINFO&&根.CARDINFO.战斗模组&&根.CARDINFO.战斗模组.模式||'')}catch(e){return ''}}
    function 查敌名(名,是宝可梦){
      if(!是宝可梦)return true;
      try{if(根.宝可梦数据&&typeof 根.宝可梦数据.查图鉴==='function'&&根.宝可梦数据.查图鉴(名))return true}catch(e){}
      try{
        if(根.语义&&typeof 根.语义.词条们==='function'){
          const 库=根.语义.词条们()||[];
          if(库.some(e=>String(e&&(e.标题||e.title)||'').trim()===String(名).trim()))return true;
        }
      }catch(e){}
      try{
        if(根.NPC档案&&typeof 根.NPC档案.参战==='function'){
          const r=根.NPC档案.参战(名,{玩家等级:0,档案:null});
          if(r&&Array.isArray(r.队)&&r.队.length)return true;
        }
      }catch(e){}
      return false;
    }
    function 战斗对手环境(页,战){
      const 模组=(根.CARDINFO&&根.CARDINFO.战斗模组)||{};
      const 账=(页&&页.账)||{};
      const 表=(根.__战斗页&&typeof 根.__战斗页.登记遭遇表==='function')
        ? 根.__战斗页.登记遭遇表()
        : (Array.isArray(模组.程序遭遇)?模组.程序遭遇:[]);
      const 摊=(根.__战斗页&&typeof 根.__战斗页.摊队==='function') ? 根.__战斗页.摊队 : null;
      return {
        登记遭遇表:表,
        训练家档案:Array.isArray(模组.训练家档案)?模组.训练家档案:[],
        摊队:摊,
        查图鉴:function(n){try{return 根.宝可梦数据&&根.宝可梦数据.查图鉴(n)}catch(e){return null}},
        查训:function(n){try{return !!(摊&&摊(n))}catch(e){return false}},
        默认敌等级:Number(战&&战.配置&&战.配置.等级)||0,
        我方等级:Number(页&&页.我级)||0,
        模式:战斗模式(页),
        解敌队:(根.输出协议&&根.输出协议.解敌队)||null,
        遇敌:null,
        训练家_档:账&&账['训练家_档'],
        训练家队伍_档:账&&账['训练家队伍_档'],
        来源:'剧情节点'
      };
    }
    function 规整解析阵容(队){
      return (Array.isArray(队)?队:[]).map(function(x){
        const 只={名:String(x&&x.名||'').trim(),等级:Number(x&&x.等级)||0};
        if(x&&x.原名)只.原名=String(x.原名);
        if(x&&x.个体ID)只.个体ID=String(x.个体ID);
        if(x&&x.特性)只.特性=String(x.特性);
        if(x&&x.特性槽!=null)只.特性槽=Number(x.特性槽);
        if(x&&Array.isArray(x.招式)&&x.招式.length)只.招式=x.招式.slice();
        if(x&&Array.isArray(x.机制)&&x.机制.length)只.机制=x.机制.slice();
        if(x&&x.持物)只.持物=String(x.持物);
        if(x&&x.野生!=null)只.野生=x.野生===true;
        return 只;
      }).filter(function(x){return x.名});
    }
    function 建战斗敌(战,页){
      const 配置=战&&战.配置||{};
      if(配置.对手登记ID||配置.训练家ID){
        const 解器=根.对手解析;
        if(!解器||typeof 解器.解析!=='function')fail('对手解析模块未加载，无法按登记ID取整队');
        const 环境=战斗对手环境(页,战);
        const 解=解器.解析({
          来源:'剧情节点',
          遭遇ID:配置.对手登记ID||'',
          训练家ID:配置.训练家ID||'',
          敌:配置.对手登记ID||'',
          所在:页&&页.账&&页.账['剧情_所在']||''
        },环境);
        if(!解||!解.好)fail('剧情战斗对手解析失败：'+String(解&&解.因||'未返回结果'));
        if(配置.对手登记ID&&配置.训练家ID&&解.登记遭遇){
          const 登训=String(解.登记遭遇.训练家&&解.登记遭遇.训练家.id||'');
          if(登训&&登训!==String(配置.训练家ID))fail('剧情战斗的对手登记ID与训练家ID不一致');
        }
        const 队=规整解析阵容(解.对手&&解.对手.阵容);
        if(!队.length)fail('剧情战斗对手解析没有返回可用阵容');
        let 入=null;
        if(解.登记遭遇){
          /* 剧情桥本身就是入口：登记行没有自己的剧情按钮是合法的（入.有=false）。
             这里只执行配置完整性校验；赛事/道馆奖励身份缺失或不唯一是黄字，不拦普通战斗。 */
           const 开赛=根.开赛入口;
           if(!开赛||typeof 开赛.入口!=='function'||typeof 开赛.校验行!=='function'||typeof 开赛.不开赛状态!=='function')
             fail('登记对手开赛入口模块未加载或不完整，无法校验剧情战斗');
           const 模组=(根.CARDINFO&&根.CARDINFO.战斗模组)||{};
           const 选项={奖励配置:模组.奖励配置||null,训练家档案:环境.训练家档案,程序遭遇:环境.登记遭遇表};
           try{入=开赛.入口(解.登记遭遇,选项);}catch(e){fail('剧情战斗登记对手入口读取失败：'+String(e&&e.message||e));}
           if(!入||typeof 入!=='object'||Array.isArray(入))fail('剧情战斗登记对手入口没有返回有效结果');
           const 不开=开赛.不开赛状态(解.登记遭遇);
           if(不开&&不开.关闭===true)fail(不开.因||'该登记已设为不开赛');
           let 检;
          try{检=开赛.校验行(解.登记遭遇,选项);}catch(e){fail('剧情战斗登记对手配置校验异常：'+String(e&&e.message||e));}
          if(!检||typeof 检!=='object'||Array.isArray(检)||检.好!==true)fail('剧情战斗登记对手配置不合法：'+String(检&&检.红&&检.红[0]&&检.红[0].话||'入口校验未通过'));
        }
        return {队:队,解析:解,登记遭遇:解.登记遭遇||null,入口:入};
      }
      const 是宝可梦=战斗模式(页)==='pokemon';
      // 预填模板已经按作者的世界和专属招式编译。节点只覆盖明确指定的字段。
      const 取作者敌=名=>是宝可梦?null:根.__战斗页?.作者敌档?.(名);
      if(Array.isArray(配置.敌队)&&配置.敌队.length){
        const 队=配置.敌队.map(x=>{
          const 名=String(x.名||'').trim();
          const 只=取作者敌(名)||{名,等级:10};
          if(x.等级!=null)只.等级=Number(x.等级)||10;
          if(x.特性)只.特性=String(x.特性);
          if(x.特性槽!=null)只.特性槽=Number(x.特性槽);
          if(x.野生!=null)只.野生=x.野生===true;
          return 只;
        }).filter(x=>x.名);
        return {队:队,解析:null,登记遭遇:null,入口:null};
      }
      const 名们=Array.isArray(配置.敌人)?配置.敌人:[配置.敌人];
      const 级们=配置.等级==null||配置.等级===''?[]:(Array.isArray(配置.等级)?配置.等级:[配置.等级]);
      const 建一=(名,级)=>{
        const 档=取作者敌(名);
        if(档){
          if(级)档.等级=级;
          if(配置.特性)档.特性=配置.特性;
          return [档];
        }
        if(!根.数据装配||typeof 根.数据装配.建敌编队!=='function')fail('战斗编队模块未加载');
        const 编=根.数据装配.建敌编队({敌们:[{名, ...(配置.特性?{特性:配置.特性}:{})}], ...(级?{等级:级}:{}), 查词条:n=>查敌名(n,是宝可梦), 栏位:typeof 根.数据装配.队伍栏位上限==='function'?根.数据装配.队伍栏位上限():5, 模式:是宝可梦?'pokemon':''});
        return Array.isArray(编)?编:[];
      };
      const 出=[];
      if(名们.length>1&&级们.length===名们.length)名们.forEach((名,i)=>出.push(...建一(String(名).trim(),Number(级们[i]))));
      else 名们.forEach(名=>出.push(...建一(String(名).trim(),级们.length?Number(级们[0]):0)));
      if(!出.length)fail('战斗编队没有建出敌人');
      return {队:出,解析:null,登记遭遇:null,入口:null};
    }
    function 本地结束话(态){
      const 终=String(态&&态.结束||'');if(!终)return '';
      if(终==='我方认输'||(态&&态.终因==='玩家主动认输'))return '我方认输';
      const 明=String(态&&态.结果||'');if(明&&明!=='结束')return 明;
      if(态&&态.选项&&态.选项.模式==='pokemon'&&终==='被杀')return '我方落败';
      if(终==='撤退'&&态.野生已逃离===true)return '野生对手已脱离战斗';
      if(终==='击杀')return '我方胜';
      if(终==='同归于尽')return '同归于尽';
      if(终.indexOf('我')>=0)return '我方败';
      if(终==='打不完')return '回合上限';
      return 终;
    }
    function 战斗结束话(态){
      try{if(根.战斗页&&typeof 根.战斗页.结束话==='function')return 根.战斗页.结束话(态)}catch(e){}
      return 本地结束话(态);
    }
    function 选首发位(队,上场){
      if(!Array.isArray(队)||!队.length)return -1;
      const 名=typeof 上场==='string'?上场.trim():'';
      if(名){const i=队.findIndex(x=>x&&String(x.名||'')===名);if(i>=0)return i;}
      return 队.findIndex(x=>x&&!x.倒下&&!(x.当前生命!=null&&Number(x.当前生命)<=0));
    }
    async function 写战斗补丁(patch,session,期望){
      if(typeof o.写!=='function')fail('未配置剧情写入');
      if(await o.会话()!==session)fail('会话改变');
      const 前=await read(session);
      /* 期望值是做归属判断时的同一快照；任一目标键在此期间被改过就拒绝覆盖。 */
      if(期望&&!Object.keys(patch).every(k=>same(前[k],期望[k])))fail('战斗变量已被其它写入方改变');
      await o.写(clone(patch),{会话:session,原值:前});
      if(await o.会话()!==session)fail('会话改变');
      const 后=await read(session);
      if(!Object.keys(patch).every(k=>same(后[k],patch[k])))fail('战斗变量未读回');
      view=clone(后);viewSession=session;o.发布?.(clone(view));
    }
    /* 页里已有本会话战斗、但绑定还没写时，用已核对的证据补写；旧绑定/无证据不补造。 */
    async function 同步开战绑定(v,战,态,session,证据){
      if(!证据||!态||!态.战斗ID)return;
      const 绑定=编战斗绑定(战.节点.id,态.战斗ID,证据);
      if(String(v[战斗绑定根]||'')!==绑定)await 写战斗补丁({[战斗绑定根]:绑定},session,v);
    }
    async function 启动战斗(战,session){
      if(!战||!战.节点||!战.配置)return{好:false,因:''};
      if(pending)return{好:false,因:'上一选择尚未确认，不能启动战斗'};
      const 页=战斗页();if(!页||!根.__战斗页||typeof 根.__战斗页.开战!=='function')return{好:false,因:'正式战斗页未打开'};
      if(页.态&&!页.态.结束){
        let v;try{v=await read(session);}catch(e){return{好:false,因:String(e&&e.message||e)};}
        const 归=页战归属(v,战.节点,session);
        if(归.归){await 同步开战绑定(v,战,页.态,session,归.证据);return{好:true,已开战:true,战斗ID:String(页.态.战斗ID||'')};}
        return{好:false,因:归.因};
      }
      if(页.开战忙||页.开战待存)return{好:false,因:'战斗页正忙'};
      if(页.待遇&&!String(页.待遇.消息||'').startsWith('剧情战斗:'))return{好:false,因:'战斗页有未处理的AI开战信号'};
      if(战斗启动中)return 战斗启动中;
      const work=(async()=>{
        const 建=建战斗敌(战,页),敌=建.队,入=建.入口||null,登=建.登记遭遇||null;
        const 消息='剧情战斗:'+战.节点.id+':'+Date.now().toString(36)+Math.random().toString(36).slice(2);
        let v;try{v=await read(session);}catch(e){return{好:false,因:String(e&&e.message||e)};}
        const n=取当前(v);if(!n||n.id!==战.节点.id)return{好:false,因:'当前剧情节点已变化'};
        if(战.凭据!=null&&String(v[凭据根]||'')!==String(战.凭据))return{好:false,因:'剧情选项凭据已变化'};
        const 绑=分战斗绑定(v[战斗绑定根]);
        if(绑.节点&&绑.节点!==战.节点.id)return{好:false,因:'剧情已绑定其他节点战斗'};
        if(String(v[战.配置.结果变量]||'')!=='')return{好:false,因:'该剧情战斗已有结果'};
        if(页.态&&!页.态.结束){
          const 归=页战归属(v,战.节点,session);
          if(归.归){await 同步开战绑定(v,战,页.态,session,归.证据);return{好:true,已开战:true,战斗ID:String(页.态.战斗ID||'')};}
          return{好:false,因:归.因};
        }
        if(页.态&&页.态.结束){
          const 归=页战归属(v,战.节点,session);
          if(归.归){
            const 绑=分战斗绑定(v[战斗绑定根]);
            if(绑.ID!=='待战'||战.凭据==null)return{好:false,因:'战斗页已有结束的战斗，请先结算'};
          }else if(归.硬)return{好:false,因:归.因};
          else{
            const 绑=分战斗绑定(v[战斗绑定根]);
            /* 本事务刚写入的新待战允许覆盖同页旧结束战；没有待战凭据的旧档仍按归属拒绝。 */
            if(绑.ID!=='待战'||战.凭据==null||String(v[战.配置.结果变量]||'')!=='')return{好:false,因:归.因};
          }
        }
        const 核对=待核对的开战伤势(v);
        let 开战伤势=null;
        if(核对){
          if(核对.凭据!==String(v[凭据根]||''))return{好:false,因:'开战前的伤势核对与当前选择不一致'};
          开战伤势=await 核对待战伤势(核对,session);
          const 玩家继续=!!待选择的伤势&&待选择的伤势.会话===session&&待选择的伤势.凭据===核对.凭据&&
            待选择的伤势.消息===开战伤势.消息&&战.按现状的消息===开战伤势.消息;
          if(玩家继续){
            开战伤势={消息:开战伤势.消息,登记:[],按现状:true};
          }else{
            let 因=开战伤势.因;
            if(开战伤势.登记?.length&&o.取入场伤势目标&&o.核对入场伤势目标){
              const 映射=await o.取入场伤势目标(战.节点.id,敌);
              if(开战伤势.登记.some(d=>!o.核对入场伤势目标(映射,核对.目标表,d.目标)))因=未明伤势目标;
            }
            if(因){
              记待选择的伤势(核对,session,开战伤势.消息);
              return{好:false,因};
            }
            开战伤势.目标表=核对.目标表;
          }
          const 现=await read(session);
          if(String(await o.会话())!==session||现[战斗绑定根]!==v[战斗绑定根]||现[凭据根]!==v[凭据根]||页.态&&!页.态.结束)
            return{好:false,因:'开战前剧情或会话已变化'};
        }
        const 是宝可梦=战斗模式(页)==='pokemon';
        if(是宝可梦){
          const 队=Array.isArray(页.队伍)&&页.队伍.length?页.队伍:null;
          const 位=选首发位(队,战.配置.上场);
          if(队&&位>=0){
            页.首发位=位;
            页.首发确认={位,名:队[位].名,个体ID:队[位].个体ID,快照:JSON.stringify(队[位]),来源消息:消息,来源会话:String(session)};
          }
        }
        页.请求遭遇=登?{id:登.id,地区:登.地区,战斗ID:'battle-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),快照:JSON.stringify(登)}:null;
        页.开战诊断=null;页.待敌=敌;
        页.待遇={消息,敌,会话:String(session),来源:'剧情节点',作者预置:true,AI确认:false,剧情节点:战.节点.id,
          ...(开战伤势?{开战伤势}:{}),
          ...(登?{登记ID:登.id,遭遇ID:登.id,地区:登.地区,名称:String(登.名||''),训练家ID:String(登.训练家&&登.训练家.id||入&&入.训练家ID||''),训练家名:String(登.训练家&&登.训练家.名||入&&入.训练家名||'')}:{}),
          ...(入?{开赛:入.开赛||null,渠道:入.类型||'',赛事ID:入.赛事ID||'',赛事身份:入.赛事身份||'',身份来源:入.身份来源||'',可一次性奖励:入.可一次性奖励===true,按钮ID:入.剧情按钮ID||''}:{})};
        const 好=await 根.__战斗页.开战();
        const 态=页.态;
        if(好===false||!态||!态.战斗ID){
          if(页.选首发||页.首发确认)return{好:false,因:'请先在战斗页选择首发'};
          const 目标待核=核对&&开战伤势?.消息&&页.待遇?.拒绝的伤势消息===开战伤势.消息;
          页.待遇=null;页.待敌=null;页.请求遭遇=null;
          if(目标待核){
            记待选择的伤势(核对,session,开战伤势.消息);
            return{好:false,因:未明伤势目标};
          }
          return{好:false,因:'正式战斗没有开起来'};
        }
        const 证据={节点:战.节点.id,战斗ID:String(态.战斗ID),会话:String(session),
          事务:String(战.事务||'载入'),消息,凭据:String(战.凭据||''),确认:true};
        const 绑定=编战斗绑定(战.节点.id,态.战斗ID,证据);
        /* 先留内存证据，再落绑定：落盘失败时同一页仍能凭本会话证据补写/结算。 */
        记本桥战果(态.战斗ID,证据);
        await 写战斗补丁({[战斗绑定根]:绑定},session,v);
        if(开战伤势){待选择的伤势=null;error='';}
        return{好:true,战斗ID:String(态.战斗ID),绑定};
      })();
      战斗启动中=work;
      try{return await work;}finally{if(战斗启动中===work)战斗启动中=null;}
    }
    /* 动作提交的「完成」发生在它释放“忙”之前；真正的释放点是本桥 提交() 在
       await 事务之后继续执行的位置。这里只记下这次已提交节点的待战凭据，
       不在忙窗口里调用 开战()，也不轮询/重试。 */
    function 记待战(事务){
      待战=null;
      const 战=事务&&事务.战斗,节点=战&&战.节点,配置=战&&战.配置;
      if(!节点||!配置||配置.必触发===false)return;
      待战={
        会话:String(事务.session||''),
        事务:String(事务.id||''),
        节点,
        配置,
        凭据:String(事务.marker||''),
        绑定:节点.id+'|待战'
      };
    }
    function 待战吻合(v,t){
      if(!v||!t)return false;
      const n=取当前(v),绑=分战斗绑定(v[战斗绑定根]);
      return !!n&&n.id===t.节点.id&&
        String(v[凭据根]||'')===t.凭据&&
        (!绑.节点||绑.节点===t.节点.id)&&
        (绑.ID==='待战'||!绑.ID)&&
        String(v[t.配置.结果变量]||'')==='';
    }
    async function 启动待战(){
      const t=待战;
      if(!t||inFlight)return null;
      if(待战启动中)return 待战启动中;
      const work=(async()=>{
        let 已尝试=false;
        try{
          if(待战!==t)return null;
          if(String(await o.会话())!==t.会话){待战=null;return null;}
          const 事=tx.状态();if(事.忙||事.待)return null;
          const v=await read(t.会话);
          if(待战!==t)return null;
          if(!待战吻合(v,t)){待战=null;return null;}
          const 再=tx.状态();if(再.忙||再.待)return null;
          待战=null;已尝试=true;
          const r=await 启动战斗({节点:t.节点,配置:t.配置,凭据:t.凭据,事务:t.事务},t.会话);
          if(r&&r.好)return r;
          const 因=String(r&&r.因||'');
          if(因==='会话改变')return r;
          if(因&&因!=='正式战斗页未打开'&&因!=='战斗页正忙'){error='战斗未能开始：'+因;o.变化?.();}
          return r;
        }catch(e){
          const 因=String(e&&e.message||e);
          if(因!=='会话改变'){error='战斗未能开始：'+因;o.变化?.();}
          return 已尝试?{好:false,因}:null;
        }
      })();
      待战启动中=work;
      try{return await work;}finally{if(待战启动中===work)待战启动中=null;}
    }
    async function 结算战斗(session){
      /* 结算顺序：先确认没有待确认动作，再确认没有开战在途，最后才按归属写战果。
         只要 pending 还在，就不绕过它去结算页里的战斗。 */
      if(pending)return false;
      if(战斗启动中||待战启动中)return false;
      const 事=tx.状态();if(事.忙||事.待)return false;
      const 页=战斗页(),态=页&&页.态;
      if(!态||!态.结束)return false;
      const 战斗ID=String(态.战斗ID||'');if(!战斗ID)return false;
      const v=await read(session),n=取当前(v);if(!n)return false;
      const 战=战斗配置(n);if(!战)return false;
      if(String(v[战斗回执根]||'').startsWith(战斗ID+'|'))return false;
      const 归属=页战归属(v,n,session);
      if(!归属.归)return false;
      if(待战&&待战吻合(v,待战))return false;
      const raw=战斗结束话(态);if(!raw)return false;
      const 结果=战斗映射结果(战,raw),patch={};
      patch[战.结果变量]=结果;
      patch[战斗回执根]=战斗ID+'|'+结果;
      const 绑=分战斗绑定(v[战斗绑定根]);
      const 本桥=本桥战果.get(战斗ID);
      const 证据=绑.证据||本桥||{节点:n.id,战斗ID,会话:String(session),事务:'旧档',
        消息:String(态.开战消息||''),凭据:'',确认:true};
      /* 战果与开战证据同笔写回；老档节点|战斗ID 在这里补成带会话/事务的绑定。 */
      patch[战斗绑定根]=编战斗绑定(n.id,战斗ID,证据);
      if(战.关闭变量){
        const 列=Array.isArray(战.关闭结果)?战.关闭结果:['胜','败','退'];
        if(列.includes(结果)||列.includes(战斗规范结果(raw))||列.includes(raw))patch[战.关闭变量]=true;
      }
      await 写战斗补丁(patch,session,v);
      清本桥战果(战斗ID);
      return true;
    }
    async function 绑定或启动(session,选项){
      /* 未确认动作或另有开战在途时，不认领、不补绑定、不开战。 */
      if(pending||inFlight)return;
      if(战斗启动中||待战启动中)return;
      const 事0=tx.状态();if(事0.忙||事0.待)return;
      const 页=战斗页();if(!页)return;
      const v=await read(session),n=取当前(v);if(!n)return;
      const 战=战斗配置(n);if(!战)return;
      const 态=页.态;
      if(!态){
        const 绑定=分战斗绑定(v[战斗绑定根]);
        if(绑定.节点===n.id&&绑定.ID&&绑定.ID!=='待战'){
          let 原;try{原=JSON.parse(v.战斗_态||'null');}catch(e){}
          if(原&&String(原.战斗ID||'')===绑定.ID){
            if(页.恢复失败){error='本场战斗暂时无法续读，原战斗存档仍保留。';o.变化?.();}
            return;
          }
        }
      }
      if(态&&!态.结束){
        const id=String(态.战斗ID||'');
        if(!id){error='战斗未能开始：战斗页缺少战斗ID';o.变化?.();return;}
        const 归属=页战归属(v,n,session);
        if(!归属.归){error='战斗未能开始：'+归属.因;o.变化?.();return;}
        const 期望=归属.证据?编战斗绑定(n.id,id,归属.证据):n.id+'|'+id;
        if(String(v[战斗绑定根]||'')!==期望&&!战斗启动中)await 写战斗补丁({[战斗绑定根]:期望},session,v);
        return;
      }
      if(态&&态.结束){
        if(await 结算战斗(session))return;
        const 归属=页战归属(v,n,session);
        if(!归属.归&&归属.硬){error='战斗未能开始：'+归属.因;o.变化?.();return;}
        /* 只有节点名相同、没有本会话开战证据的旧结束战：不自动结算，也不静默重开。
           失败试炼等显式新路由带 选项.新待战，可以按新动作覆盖旧页战。 */
        if(!归属.归&&归属.缺证&&!(选项&&选项.新待战)){error='战斗页已有旧结束战，但缺少本会话开战证据，未自动结算或重开';o.变化?.();return;}
        if(归属.归){
          const id=String(态.战斗ID||''),回执=String(v[战斗回执根]||''),绑=分战斗绑定(v[战斗绑定根]);
          if(id&&回执.startsWith(id+'|'))return;
          if(id&&绑.节点===n.id&&绑.ID===id)return;
        }
      }
      if(!战.必触发)return;
      if(String(v[战.结果变量]||'')!=='')return;
      const 凭据=Object.prototype.hasOwnProperty.call(v,凭据根)?String(v[凭据根]||''):null;
      const r=await 启动战斗(Object.assign({节点:n,配置:战,事务:'载入'},凭据==null?{}:{凭据}),session);
      if(!r.好&&r.因&&r.因!=='正式战斗页未打开'){error='战斗未能开始：'+r.因;o.变化?.();}
    }
    async function 按当前状态开战(){
      const 待=待选择的伤势,事务=tx.状态();
      if(!待||pending||inFlight||事务.忙||事务.待)return false;
      const 会话=await o.会话(),v=await read(会话),n=取当前(v),配置=战斗配置(n);
      if(会话!==待.会话||待!==待选择的伤势||!配置?.必触发||待核对的开战伤势(v)?.凭据!==待.凭据)return false;
      const r=await 启动战斗({节点:n,配置,凭据:待.凭据,事务:'玩家按当前状态',按现状的消息:待.消息},会话);
      if(!r.好&&r.因)error='战斗未能开始：'+r.因;
      o.变化?.();return !!r.好;
    }
    let 发送监督=null, 发送代=0;
    function 发送字段(){return pending&&pending.发送?pending.发送:null;}
    function 保留新输入(t){const 文=String(t||'').trim();if(文)最近新输入文本=文;try{o.保留输入?.(文);}catch(e){}}
    function 睡(毫秒){return new Promise(r=>setTimeout(r,毫秒));}
    /* 本动作完成才清 pending/记待战/开战；仅宿主已收不算。 */
    async function 保留完成(事务,核,因,地图回执){
      if(!事务||pending!==事务)return{好:false,就绪:false,因:'本轮已被其它回调收尾，未保留'};
      if(!核?.已确认||!核.完成消息||核.有流式||(核.生成同会话&&核.生成?.active===true)||
         (typeof o.正文已显示==='function'&&!o.正文已显示(核.完成消息)))
        return{好:false,就绪:false,等待宿主:true,因:'本轮剧情正文仍在等待显示'};
      事务.已确认=true;事务.送达=!!(核&&核.已送达);事务.等待宿主=false;事务.完成待核对=false;
      if(事务.令牌){事务.令牌.已确认=true;事务.令牌.阶段='已确认';}
      if(pending===事务)pending=null;
      try{tx.清除?.();}catch(e){}
      if(地图回执)o.地图动作已完成?.(地图回执);
      error='';o.变化?.();
      记待战(事务);
      if(!inFlight){
        for(let i=0;i<40&&(tx.状态().忙||tx.状态().待);i++)await 睡(50);
        try{await 启动待战();}catch(e){}
      }
      return{好:true,就绪:true,已保留已确认:true,已确认:true,因:因||''};
    }
    async function 收尾完成(事务,核,地图回执){
      if(!pending||pending!==事务||!令牌有效(事务))return false;
      if(!核){try{核=await 核对送达(事务,事务.发送||null);}catch(e){核=null;}}
      if(!核||!核.已确认)return false;
      return (await 保留完成(事务,核,'',地图回执)).好===true;
    }
    /* 发送回执可能先超时。只用本动作的正式同轮正文收尾，不从空闲状态推断投递。 */
    async function 收尾待回执(事务,快照){
      if(!事务.已存||事务.明确未发送||!事务.基线可用||!令牌有效(事务)||接管中||
         !快照?.生成同会话||快照.生成.active!==false||快照.有流式)return false;
      const 核=await 核对送达(事务,事务.发送,快照),u=核.用户,a=核.助手;
      if(!核.已确认||核.后用户||!u?.id||u.status!=='complete'||!a?.id||事务.基线消息.includes(a.id)||
         !Number.isSafeInteger(u.sequence)||!Number.isSafeInteger(a.sequence)||u.sequence>=a.sequence||
         (事务.基线末序!==null&&u.sequence<=事务.基线末序))return false;
      if(!u.turnId||!a.turnId){
        if(typeof o.原生同轮!=='function')return false;
        const 原用户=核.列.find(m=>m.id===u.id),原助手=核.列.find(m=>m.id===a.id);
        if(!await 带超时(o.原生同轮(事务.session,原用户,原助手),宿主读取毫秒,'正式轮次核对超时'))return false;
      }
      const v=await 带超时(read(事务.session),宿主读取毫秒,'收尾读取存档超时');
      if(事务.明确未发送||接管中||!动作节点已落地(事务,v))return false;
      const g=await o.宿主状态?.();
      if(g?.conversationId!==事务.session||g.active!==false||await o.会话()!==事务.session)return false;
      const 动作=事务.发送?.地图动作;
      const 地图回执=动作?{动作,会话:事务.session,原话:核.原话,玩家ID:u.id,正文ID:a.id}:null;
      return await 收尾完成(事务,核,地图回执);
    }
    async function 收尾已送达(监督){
      for(let i=0;i<24;i++){
        if(!pending||pending.发送!==监督||!令牌有效(pending))return;
        const 事务=pending;
        let 核=null;try{核=await 核对送达(事务,监督);}catch(e){核=null;}
        if(核&&核.已确认){
          if(await 收尾完成(事务,核))return;
          事务.等待宿主=true;if(i<20){await 睡(250);continue;}return;
        }
        if(核&&核.有流式){事务.等待宿主=true;if(i<20){await 睡(250);continue;}return;}
        if(核&&核.生成&&核.快照&&核.快照.生成同会话&&核.快照.生成.active===true){事务.等待宿主=true;if(i<20){await 睡(250);continue;}return;}
        /* 生成已结束且没有完整可归属回合：只有拿到“本次发送已结算 / 本事务生成
           已见并结束”的证据才撤销本事务自己的修改；仅 active=false 不放行。
           至少经历 8 次核对（约 2 秒），避免 chat.send 已受理但生成尚未挂起的空窗。 */
        const 释放=可安全释放(事务,核,null,监督);
        if(i>=8&&释放.可){
          try{await 自动回滚(事务,事务.session);}catch(e){}
          return;
        }
        if(!释放.可)事务.等待宿主=true;
        if(i>=20)return;
        await 睡(250);
      }
    }
    function 发送回执对象(r,记录,会话,原话){
      if(r&&typeof r==='object'){
        if(r.accepted===true)return {accepted:true,conversationId:r.conversationId,runId:r.runId,messageId:r.messageId,generationId:r.generationId};
        if(r.accepted===false)return null;
      }
      if(记录&&记录.messageId&&String(记录.原话||'')===String(原话||'')&&String(记录.conversationId||'')===String(会话)){
        return {accepted:true,conversationId:记录.conversationId,runId:记录.runId,messageId:记录.messageId,generationId:记录.generationId};
      }
      return null;
    }
    async function 开始发送(t,session){
      const 事务=pending;
      if(!事务||事务.session!==session||事务.choice.文本!==t)fail('事务已失效，请刷新核对');
      if(!令牌有效(事务))fail('本轮已被新输入接管，旧发送不再写入');
      if(事务.发送&&事务.发送.在途)fail('上一次发送仍在等待宿主返回；新输入会由笔路接管');
      const 发放=Object.hasOwn(事务.patch,发放回执根);
      const 发放前缀=Object.hasOwn(事务.patch,发放提示根)?发放消息前缀(事务.marker):'';
      const 地图动作=Object.freeze({边:事务.choice.id,目标:事务.choice.到,凭据:事务.marker,发放,发放前缀});
      const 监督={代:++发送代,文本:t,会话:session,地图动作,在途:true,已结算:false,送达:false,明确未发送:false,
        错误:'',任务:null,令牌:事务.令牌,记录:null,回执:null,送达时间:Date.now(),
        底层已结算:false,底层结果:null,底层错误:null};
      事务.发送=监督;事务.发送不确定=false;事务.明确未发送=false;事务.确认未送达=false;事务.令牌.阶段='发送中';
      const 工=Promise.resolve().then(()=>o.发送(t,session,地图动作));
      监督.任务=工;
      /* 不在发送前把“当前活跃生成”预绑到本事务：那可能是上一动作尚未结束的流。
         本事务的生成身份只在本动作的用户消息出现后由 核对送达 绑定，或由本次发送
         回执带回；否则旧流会被误当成本动作已起流，接管/停止会作用到上一动作。 */
      工.then(async function(r){
        /* 先记录宿主发送 Promise 已结算；即使本事务已被接管、令牌已失效，
           这个证据仍然属于本次旧动作，供安全释放使用。 */
        监督.底层已结算=true;监督.底层结果=r;
        if(!pending||pending!==事务||pending.发送!==监督||!令牌有效(事务))return;
        监督.在途=false;监督.已结算=true;事务.发送已结算=true;
        let 记录=null;try{if(typeof o.本轮发送记录==='function')记录=o.本轮发送记录();}catch(e){}
        监督.记录=记录;
        const 回执=发送回执对象(r,记录,session,t);
        if(r===false){
          监督.送达=false;监督.明确未发送=true;监督.错误='宿主明确未接收本轮消息';
          事务.发送不确定=true;事务.明确未发送=true;事务.令牌.阶段='明确未发送';
          error='选择已保存；宿主明确未接收本轮消息。新输入仍可直接发送，旧选择不会阻止下一轮。';
          o.变化?.();return;
        }
        if(!回执&&r!==true){
          监督.送达=false;监督.明确未发送=false;监督.错误='宿主未返回完整接收凭据';
          事务.发送不确定=true;事务.明确未发送=false;事务.令牌.阶段='发送在途';
          error='选择已保存；宿主未返回完整接收凭据。新输入可直接接管，旧回包不会写节点。';
          o.变化?.();return;
        }
        /* 这里只记宿主已收；整轮完成必须等可归属的 complete assistant + 原协议收尾。 */
        监督.送达=true;监督.送达时间=Date.now();监督.明确未发送=false;监督.回执=回执;
        事务.送达=true;事务.发送不确定=false;事务.明确未发送=false;事务.等待宿主=true;事务.令牌.阶段='已送达';
        if(回执){
          事务.令牌.回执=回执;
          const 回执生成=String(回执.generationId||'').trim();
          const 回执会话=String(回执.conversationId||'');
          if(回执生成&&回执会话===String(session)){
            const 回执run=String(回执.runId||'').trim();
            const 旧生成=事务.令牌.生成;
            const 旧gid=String(旧生成&&旧生成.generationId||'').trim();
            const 旧rid=String(旧生成&&旧生成.runId||'').trim();
            if(!旧gid){
              if(!(旧rid&&回执run&&旧rid!==回执run)){
                事务.令牌.生成={conversationId:回执会话,generationId:回执生成,runId:回执run||旧rid,
                  turn:旧生成&&Number.isFinite(Number(旧生成.turn))?Number(旧生成.turn):null};
                事务.生成观察中=true;
              }
            }else if(旧gid===回执生成&&!旧rid&&回执run){
              事务.令牌.生成.runId=回执run;
            }
          }
        }
        Promise.resolve().then(()=>收尾已送达(监督)).catch(function(e){if(pending===事务&&pending.发送===监督){事务.发送不确定=true;error='宿主已返回但收尾未确认：'+String(e&&e.message||e);o.变化?.();}});
       },function(e){
         /* 20 秒限时和限时后的网络异常只结束本地等待，原始 chat.send 仍可能
            受理或稍后回包；只有页面明确“未发出”才没有底层待结算。
            不能把 e.超时 冒充成原生发送终局，否则同会话 idle 就会提前回滚。 */
         const 明确未发送=!!(e&&e.未发送===true&&!e.超时);
         监督.底层已结算=明确未发送;监督.底层错误=e;
         if(!pending||pending!==事务||pending.发送!==监督||!令牌有效(事务))return;
         监督.在途=false;监督.已结算=true;事务.发送已结算=明确未发送;监督.送达=false;
         监督.明确未发送=明确未发送;
         监督.错误=String(e&&e.message||e);
         事务.发送不确定=true;事务.明确未发送=明确未发送;
         事务.令牌.阶段=明确未发送?'明确未发送':'发送在途';
         error=明确未发送?'选择已保存；宿主明确未接收本轮消息。新输入仍可直接发送。':'选择已保存；消息是否送达待核对。新输入会自动接管，不需要查看历史。';
         o.变化?.();
       });
      return await 工;
    }
    async function 自动回滚(事务,session,选项){
      if(!pending||pending!==事务)return{好:false,因:'本轮已被其它回调收尾，未回滚'};
      if(!事务.已存&&!(选项&&选项.未存))return{好:false,因:'本轮尚未保存，无需回滚'};
      if(事务.已确认||事务.令牌&&事务.令牌.已确认)return{好:false,已确认:true,因:'本轮已由宿主确认，保留'};
      if(事务.保存中)return{好:false,等待:true,因:'保存仍在进行，未回滚'};
      作废令牌(事务,'已回滚');
      const 会话=String(session||事务.session||'');
      if(!会话)return{好:false,因:'会话未知，未回滚'};
      const v=await 带超时(read(会话),宿主读取毫秒,'回滚读取存档超时');
      if(pending!==事务)return{好:false,因:'本轮已被其它回调收尾，未回滚'};
      const 关键=['当前节点',graph.状态变量,'剧情_所在',凭据根];
      const 关键落=关键.every(k=>same(v[k],事务.patch[k]))&&String(v[凭据根]||'')===String(事务.marker||'');
      const 关键前=关键.every(k=>same(v[k],事务.before[k]))&&String(v[凭据根]||'')===String(事务.before[凭据根]||'');
      if(!关键落&&!关键前&&!(选项&&选项.未存))return{好:false,因:'关键存档已被其它写入方改变，未覆盖'};
      /* 只还原本事务确实写进去的每条叶路径；从未写过的叶不碰，被其它写入方改过的叶拒绝覆盖。
         多段布尔路径不能按顶层 patch 键比较：正式 o.读 是拍平的，必须回到 o.读原树 逐叶核对。 */
      const 叶们=推导写入叶(事务);
      const 有多段=叶们.some(x=>x.路径.length>1);
      let raw=null;
      if(有多段){
        if(typeof o.读原树!=='function')return{好:false,因:'未配置原生变量原树读取，无法核对多段路径回滚'};
        raw=await 带超时(o.读原树(),宿主读取毫秒,'回滚读取原树超时');
      }
      const 补={},冲突=[],还原=[];
      let 补有嵌套=false;
      for(const x of 叶们){
        const p=x.路径;
        const 现=p.length===1?{有:Object.prototype.hasOwnProperty.call(v,p[0]),值:v[p[0]]}:读叶(raw,p);
        if(现.有&&same(现.值,x.值)){
          if(x.有前){
            if(!same(x.前值,x.值)){
              if(p.length===1)补[p[0]]=clone(x.前值);
              else{设路径(补,p,clone(x.前值));补有嵌套=true;}
              还原.push({路径:p,值:x.前值});
            }
          }else{
            if(p.length===1)补[p[0]]='';
            else{设路径(补,p,'');补有嵌套=true;}
            还原.push({路径:p,值:''});
          }
        }else if(现.有?same(现.值,x.前值):!x.有前){
          /* 已是原值，或本事务从未写入这条叶。 */
        }else{
          冲突.push(p.join('.'));
        }
      }
      if(冲突.length)return{好:false,因:'本事务写入的叶路径已被其它写入方改变，未覆盖：'+冲突.join('、')};
      if(!还原.length){
        事务.已回滚=true;事务.等待宿主=false;
        pending=null;error='旧选择未写入；新输入继续';view=clone(v);viewSession=会话;try{tx.清除?.();}catch(e){}o.发布?.(clone(view));o.变化?.();
        return{好:true,已回滚:true,未写:true};
      }
      try{
        if(补有嵌套){
          if(typeof o.合并原树!=='function')return{好:false,因:'未配置原生变量合并，无法回滚多段路径'};
          await o.合并原树(clone(补));
        }else{
          await o.写(clone(补),{会话,原值:v});
        }
      }catch(e){return{好:false,因:'回滚保存未确认：'+String(e&&e.message||e)};}
      if(pending!==事务)return{好:false,因:'本轮已被其它回调收尾，未回滚'};
      if(await 带超时(o.会话(),宿主读取毫秒,'回滚会话读取超时')!==会话)fail('会话改变');
      const after=await 带超时(read(会话),宿主读取毫秒,'回滚读回存档超时');
      const afterRaw=补有嵌套?await 带超时(o.读原树(),宿主读取毫秒,'回滚读取原树超时'):null;
      const 一致=还原.every(x=>{
        if(x.路径.length===1)return same(after[x.路径[0]],x.值);
        const 叶=读叶(afterRaw,x.路径);
        return 叶.有&&same(叶.值,x.值);
      });
      if(!一致)return{好:false,因:'回滚未读回一致，保留新输入等待重试'};
      if(pending!==事务)return{好:false,因:'本轮已被其它回调收尾，未回滚'};
      pending=null;error='旧选择未完成，已回滚本次自己的修改；新输入继续';view=clone(after);viewSession=会话;try{tx.清除?.();}catch(e){}o.发布?.(clone(view));o.变化?.();
      return{好:true,阶段:'已回滚',已回滚:true};
    }
    /* runId 是整场原生 Session，重复生成与连续回合共用，不能单独作为身份。
       只有 active===true、同会话且两边都有真实 generationId 并相等，才算同一
       次观察；两边都有 runId 时还必须不冲突。messageId 不冒充生成身份。 */
    function 生成身份(g,会话){
      if(!g||typeof g!=='object'||g.active!==true)return null;
      const 会=String(g.conversationId||'');
      if(!会||(会话!=null&&会!==String(会话)))return null;
      const generationId=String(g.generationId||'').trim();
      if(!generationId)return null;
      const runId=String(g.runId||'').trim();
      return{conversationId:会,generationId,runId};
    }
    function 生成字段匹配(a,b){
      if(!a||!b)return false;
      const ag=String(a.generationId||'').trim(),bg=String(b.generationId||'').trim();
      if(!ag||!bg||ag!==bg)return false;
      const ac=String(a.conversationId||''),bc=String(b.conversationId||'');
      if(ac&&bc&&ac!==bc)return false;
      const ar=String(a.runId||'').trim(),br=String(b.runId||'').trim();
      if(ar&&br&&ar!==br)return false;
      return true;
    }
    function 同生成身份(a,b){
      if(!a||!b)return false;
      if(String(a.conversationId||'')!==String(b.conversationId||''))return false;
      return 生成字段匹配(a,b);
    }
    /* 页面必须明确回报 目标匹配:true、目标活跃:true，并回显含真实 generationId
       的停止身份；只有 已停止:true 或仅 runId 相同不增加归属证据。 */
    function 停止确证命中(停,身份){
      if(!停||停.好!==true||停.已停止!==true||停.目标匹配!==true||停.目标活跃!==true)return false;
      if(!身份||!停.停止身份)return false;
      if(!String(身份.generationId||'').trim()||!String(停.停止身份.generationId||'').trim())return false;
      if(停.会话&&String(停.会话)!==String(身份.conversationId))return false;
      return 同生成身份(停.停止身份,身份);
    }
    /* 宿主已把本轮原消息置为终态：真实 AuthorMessageStatus 只有
       complete/streaming/error/cancelled（没有 failed），complete 但协议未收尾也
       属于不能再当作成功、又不必再等的终局。只有同时满足以下条件才认：
       - 用户消息受当前事务约束（明确发送记录、基线外唯一同话、或带本事务生成身份）；
       - 同一非空原生 turnId，助手是本轮最后一条有效助手；
       - 顺序明确，用户之后没有插入其它用户，助手之后到下一用户之间没有别的助手；
       - 本会话已 idle 且无流式回复由 可安全释放 的统一前置条件保证。
       此证据只用于走现有回滚/保留新输入路径，不调用停止，也不结算为成功。 */
    function 本轮原消息终态(事务,核,监督){
      if(!事务||!核||!核.会话)return{可:false,因:'缺少本轮事务或宿主会话'};
      if(String(事务.session||'')!==String(核.会话))return{可:false,因:'本轮事务与会话不一致'};
      const g=核.生成;
      if(!g||String(g.conversationId||'')!==String(核.会话)||g.active!==false)
        return{可:false,因:'宿主本会话尚未 idle'};
      if(核.有流式)return{可:false,因:'宿主仍标记回复生成中'};
      const 用户=核.用户,助手=核.助手;
      if(!用户||用户.role!=='user'||!String(用户.id||''))return{可:false,因:'缺少本轮正式用户原消息'};
      if(!助手||助手.role!=='assistant'||!String(助手.id||''))return{可:false,因:'缺少本轮原生助手原消息'};
      const 原话=String(核.原话||'');
      if(!原话||!原话匹配(用户.内容,原话))return{可:false,因:'本轮用户消息与原话不一致'};
      const 基线=Array.isArray(核.基线)?核.基线.map(String):[];
      if(基线.includes(String(用户.id))||基线.includes(String(助手.id)))
        return{可:false,因:'本轮原消息落在发送基线内'};
      const 快照=核.快照||{},消息组=快照.同会话新消息||{};
      const 用户列=Array.isArray(消息组.用户)?消息组.用户:[];
      const 助手列=Array.isArray(消息组.助手)?消息组.助手:[];
      const 记录=快照.记录||(监督&&监督.记录)||(事务.发送&&事务.发送.记录)||null;
      const 候选=用户列.filter(m=>m&&!基线.includes(String(m.id))&&原话匹配(m.内容,原话));
      const 唯一用户=候选.length===1&&String(候选[0].id)===String(用户.id);
      const 记录认=!!(记录&&String(记录.messageId||'')===String(用户.id)&&
        String(记录.原话||'')===原话&&String(记录.conversationId||'')===String(核.会话));
      const 令牌生成=事务.令牌&&事务.令牌.生成||null;
      const 生成认=!!(令牌生成&&String(用户.generationId||'').trim()&&
        String(用户.generationId).trim()===String(令牌生成.generationId||'').trim()&&
        (!String(令牌生成.runId||'').trim()||!String(用户.runId||'').trim()||
          String(用户.runId).trim()===String(令牌生成.runId).trim()));
      const 基线认=!!(唯一用户&&(事务.基线可用||基线.length));
      /* 只靠基线认用户时，本次发送应只留下唯一一条基线外用户消息；出现
         后续用户就不再拿其中任何一条当本轮终态证据。记录/生成身份已明确
         指向本条用户消息时不受此限。 */
      if(基线认&&事务.基线可用){
        const 新用户=用户列.filter(m=>m&&!基线.includes(String(m.id)));
        if(新用户.length!==1||String(新用户[0].id)!==String(用户.id))
          return{可:false,因:'基线外用户消息不唯一'};
      }
      /* 仅同文本或 accepted 回执不算；用户消息必须能落回当前事务。 */
      if(!(记录认||生成认||基线认))
        return{可:false,因:'本轮用户消息无法唯一归属当前事务'};
      const 用户轮=String(用户.turnId||'').trim(),助手轮=String(助手.turnId||'').trim();
      if(!用户轮||!助手轮)return{可:false,因:'缺少非空原生 turnId'};
      if(用户轮!==助手轮)return{可:false,因:'本轮用户与助手 turnId 不一致'};
      const 状态=String(助手.status||'');
      const 终态=状态==='cancelled'||状态==='error'||(状态==='complete'&&核.完成状态==='未收尾');
      if(!终态)return{可:false,因:'本轮最后助手不是宿主终态（'+(状态||'无状态')+'）'};
      const 用户序=Number(用户.序),助手序=Number(助手.序);
      if(!Number.isFinite(用户序)||!Number.isFinite(助手序)||助手序<=用户序)
        return{可:false,因:'本轮用户/助手原生顺序不明确'};
      const 用户序号=Number.isFinite(用户.sequence)?用户.sequence:NaN;
      const 助手序号=Number.isFinite(助手.sequence)?助手.sequence:NaN;
      /* 原生 sequence 是回合位置：用户与其助手回复可以相等；只拒绝助手跑到
         用户之前，真正的先后以 messages.list 的原生顺序（序）为准。 */
      if(Number.isFinite(用户序号)&&Number.isFinite(助手序号)&&助手序号<用户序号)
        return{可:false,因:'本轮用户/助手 sequence 顺序颠倒'};
      const 下一用户=用户列.filter(m=>m&&Number(m.序)>用户序)
        .sort((a,b)=>Number(a.序)-Number(b.序))[0]||null;
      const 下一用户序=下一用户?Number(下一用户.序):Infinity;
      const 下一用户序号=下一用户&&Number.isFinite(下一用户.sequence)?下一用户.sequence:NaN;
      if(助手序>=下一用户序)return{可:false,因:'本轮助手落在后续用户之后'};
      if(下一用户&&Number.isFinite(助手序号)&&Number.isFinite(下一用户序号)&&助手序号>=下一用户序号)
        return{可:false,因:'本轮助手 sequence 不在下一用户之前'};
      const 后续同轮助手=助手列.some(m=>{
        const 序=Number(m&&m.序);
        return Number.isFinite(序)&&序>助手序&&序<下一用户序;
      });
      if(后续同轮助手)return{可:false,因:'本轮助手不是最后一条有效助手'};
      return{可:true,终态:核.完成状态||状态,消息:String(助手.id)};
    }
    /* 同会话 active=false 只能说明“此刻没有活跃生成”，不能证明一次还没开始的
       chat.send 已经结束。自动回滚/放行必须满足以下任一原生证据：
        1) 本次宿主发送 Promise 已原生结算，或本票明确未发出（本地限时/受理未知不算）；
        2) 确实观察到本事务生成身份 active（已见生成），随后同会话 active=false；
        3) 停止调用确证命中传入身份且停前 active（目标匹配/目标活跃），旧钩子仅
           “已停止:true”不算；
        4) 宿主已把本轮原消息明确置为终态，且满足 本轮原消息终态 的全部约束。
       仅 user/accepted/已送达/单纯 idle 不算完成，也不自动回滚。 */
    function 可安全释放(事务,核,停,监督,停止身份){
      if(!核||!核.会话)return{可:false,因:'无法读取宿主归属'};
      if(核.已确认)return{可:true,类:'完成'};
      if(核.有流式)return{可:false,因:'宿主仍标记本轮回复生成中'};
      if(核.他事务活跃)return{可:false,因:'当前会话的生成不属于本次动作'};
      if(核.归属未知)return{可:false,因:'无法证明当前生成属于本次动作'};
      const g=核.生成,会话=String(核.会话||'');
      const 生成同会话=!!(g&&String(g.conversationId||'')===会话);
      if(!生成同会话||g.active!==false)return{可:false,因:'宿主仍有本会话生成'};
      /* 本桥从未开始发送（例如保存后还没进入发送），没有旧 chat.send 可等。 */
      if(事务&&!事务.发送&&!事务.发送已结算)return{可:true,类:'从未开始发送'};
      const 发=监督||(事务&&事务.发送)||null;
      if((发&&发.底层已结算)||(事务&&事务.发送已结算))return{可:true,类:'发送已结算'};
      if((事务&&事务.已见生成)||核.已见生成)return{可:true,类:'生成已见并结束'};
      if(停止确证命中(停,停止身份))return{可:true,类:'停止命中本事务生成'};
      const 终态=本轮原消息终态(事务,核,监督);
      if(终态.可)return{可:true,类:'宿主已置本轮原消息终态',终态:终态.终态,消息:终态.消息};
      return{可:false,因:'同会话 active=false 不能证明本次发送已结束'+(终态.因?'；'+终态.因:'')};
    }
    /* 仅表示“同会话此刻无活跃生成/流式回复”，不证明本次 chat.send 已结束；
       自动回滚/放行统一走 可安全释放(...)，不得单独用本函数。 */
    function 停止确认(停,核){
      /* 没有同会话快照就没有停止结论；绝不拿单独的好:true/已停止:true 放行。 */
      if(!核||!核.会话)return false;
      const g=核.生成,会话=String(核.会话||'');
      const 生成同会话=!!(g&&String(g.conversationId||'')===会话);
      const 本会话空闲=!!(生成同会话&&g.active===false);
      if(核&&核.有流式)return false;
      if(本会话空闲)return true;
      /* 明确停止回执也必须落在同会话 active:false 的快照上；
         不在同一会话的停止回执、只有好:true、核为空一律不认。 */
      if(停&&停.好===true&&停.已停止===true)
        return !!(生成同会话&&g.active===false);
      return false;
    }
    /* 刚停止/刚结束时消息列表可能还没发布完整 assistant；给宿主一个短窗口再判回滚。 */
    async function 等完成(事务,核,毫秒){
      let 当前=核;
      const 截止=Date.now()+Math.max(0,Number(毫秒)||600);
      while(Date.now()<截止){
        if(当前&&当前.已确认)return 当前;
        if(当前&&(当前.有流式||当前.他事务活跃||当前.归属未知))return 当前;
        await 睡(150);
        try{当前=await 核对送达(事务,null);}catch(e){当前=null;}
      }
      return 当前;
    }
    async function 接管已保存(事务,文本,冻结){
      if(!事务||!事务.已存)return{好:true,就绪:true};
      if(事务.已确认)return{好:true,就绪:true,已保留已确认:true,因:'上一次选择已由宿主确认，保留'};
      if(接管中&&接管中.事务===事务){
        if(冻结)return{好:false,就绪:false,因:'当前剧情正在执行另一项接续操作'};
        return await 接管中.任务;
      }
      const task=(async()=>{
        保留新输入(文本);
        let session=null;
        try{session=await 带超时(o.会话(),宿主读取毫秒,'会话读取超时');}
        catch(e){return{好:false,就绪:false,等待宿主:true,因:'会话读取超时；新输入已保留'};}
        if(session!==事务.session)return{好:false,因:'会话已改变，新输入未发送'};
        /* 前核必须证明“当前活跃生成属于本事务”，或证明同会话已经空闲。
           核为空、他事务活跃、归属未知、只有别会话状态：一律不取消、不回滚。 */
        let 前核=null;try{前核=await 核对送达(事务,null);}catch(e){前核=null;}
        if(冻结&&(pending!==事务||事务.令牌?.id!==冻结.动作令牌||
           !前核?.本事务活跃||!前核.生成同会话||
           !同生成身份(冻结.停止身份,生成身份(前核.生成,session)))){
          return{好:false,就绪:false,未停止:true,未回滚:true,因:'动作或生成身份已改变，未停止任何生成'};
        }
        if(前核&&前核.已确认)return await 保留完成(事务,前核,'上一次选择已完成，保留；新输入继续');
        if(!前核||前核.他事务活跃||前核.归属未知){
          事务.等待宿主=true;
          return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,
            因:!前核?'无法读取宿主归属；未取消任何生成':(前核.他事务活跃?'当前会话的生成不属于本次动作；未取消':'无法证明当前生成属于本次动作；未取消')};
        }
        if(pending!==事务)return{好:false,就绪:false,因:'本轮已被其它回调收尾，未取消'};
        const 本事务活跃=!!(前核.本事务活跃&&前核.生成同会话);
        const 本会话空闲=!!(前核.生成&&前核.生成同会话&&前核.生成.active===false);
        if(!本事务活跃&&!本会话空闲){
          事务.等待宿主=true;
          return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,
            因:'没有本事务生成或同会话空闲证据；未取消任何生成'};
        }
        const 停止身份=本事务活跃?生成身份(前核.生成,session):null;
        if(冻结&&(事务.停止已发||事务.停止超时||typeof o.取消当前生成!=='function')){
          return{好:false,就绪:false,未停止:true,未回滚:true,因:'本次停止已经发出或当前入口不能严格停止'};
        }
        /* 要调用页面停止接口时，必须带上本次观察已核实的同会话 generationId；
           只有 runId 不够。没有可靠身份就不发无目标停止，保留旧事务等待自然
           结束或本次观察出现真实 generationId。 */
        if(本事务活跃&&!事务.停止已发&&!事务.停止超时&&
           typeof o.取消当前生成==='function'&&!停止身份){
          事务.等待宿主=true;
          return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,未停止:true,
            因:'本事务活跃但缺少可对照的生成身份；未发送停止，等待宿主身份或自然结束'};
        }
        if(!冻结){
          事务.被接管=true;作废令牌(事务,'被接管');
          try{tx.中断发送?.();}catch(e){}
        }
        const 控=Object.assign({},事务,{会话:session,请求:{id:事务.choice.id,到:事务.choice.到,起点:事务.choice.起点,
          原话:事务.choice.文本},演出:事务.choice.文本});
        if(停止身份)控.停止身份=Object.assign({},停止身份);
        let 停=null;
        if(本事务活跃){
          if(事务.停止超时){
            事务.等待宿主=true;
            return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,未重发停止:true,
              因:'停止调用已本地超时；不再重发停止，等待宿主真实空闲'};
          }
          if(事务.停止已发){
            /* 同一事务只发一次停止；之后只观察宿主快照，不重复调用可能误停新生成的接口。 */
          }else if(typeof o.取消当前生成==='function'){
            if(pending!==事务)return{好:false,就绪:false,因:'本轮已被其它回调收尾，未取消'};
            事务.停止已发=true;
            const 停票={代:++停止代,事务,会话:session,停止身份:停止身份?Object.assign({},停止身份):null,截止:Date.now()+停止本地毫秒};
            事务.停止票=停票;
            try{停=await 带超时(o.取消当前生成(控,停止调用毫秒),停止本地毫秒,'停止生成本地超时');}
            catch(e){停={好:false,超时:!!(e&&e.超时),因:String(e&&e.message||e)};}
            if(事务.停止票!==停票||pending!==事务)
              return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,因:'事务已变化，停止结果不再写入'};
            if(停&&停.超时){
              事务.停止超时=true;事务.等待宿主=true;
              return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,未重发停止:true,
                因:'停止调用本地超时；不再重发停止，等待宿主真实空闲'};
            }
            let 后会话=null;
            try{后会话=await 带超时(o.会话(),宿主读取毫秒,'停止后会话读取超时');}catch(e){后会话=null;}
            if(后会话===null||String(后会话)!==String(session))
              return{好:false,就绪:false,等待宿主:true,未回滚:true,因:'会话已改变或读取超时，停止结果不再写入'};
            /* 只有页面确认停的是传入的同一生成身份且停前 active，才记“已见生成”；
               旧钩子只回 已停止:true 不增加归属证据。 */
            const 命中=停止确证命中(停,停止身份);
            if(冻结&&!命中){
              return{好:false,就绪:false,未回滚:true,因:停?.因||'宿主未确认停止所选生成'};
            }
            if(命中)事务.已见生成=true;
            if(冻结){
              if(pending!==事务||事务.令牌?.id!==冻结.动作令牌)
                return{好:false,就绪:false,未回滚:true,因:'动作身份已改变，停止结果不写入旧事务'};
              事务.被接管=true;作废令牌(事务,'被接管');
              try{tx.中断发送?.();}catch(e){}
            }
          }
        }
        let 核=null;
        try{核=await 核对送达(事务,null);}catch(e){核=null;}
        if(!核){
          事务.等待宿主=true;
          return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,未回滚:true,
            因:'停止后无法读取宿主归属；未回滚、未再停止'};
        }
        if(pending!==事务)return{好:false,就绪:false,因:'本轮已被其它回调收尾，未回滚'};
        if(核.已确认)return await 保留完成(事务,核,'上一次选择已完成，保留；新输入继续');
        if(核.已送达&&!核.助手)核=await 等完成(事务,核,600);
        if(核.已确认)return await 保留完成(事务,核,'上一次选择已完成，保留；新输入继续');
        if(pending!==事务)return{好:false,就绪:false,因:'本轮已被其它回调收尾，未回滚'};
        const 现身份=核.生成?生成身份(核.生成,session):null;
        if(停止身份&&现身份&&!同生成身份(现身份,停止身份)&&核.生成&&核.生成同会话&&核.生成.active===true){
          事务.等待宿主=true;
          return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,未回滚:true,
            因:'停止后会话内生成已更换；不回滚、不再停止'};
        }
        const 释放=可安全释放(事务,核,停,null,停止身份);
        if(!释放.可){
          事务.等待宿主=true;
          if(核.有流式)return{好:false,就绪:false,等待宿主:true,因:'宿主仍标记本轮回复生成中；新输入已保留'};
          if(核.他事务活跃)return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,因:'当前会话的生成不属于本次动作；未取消'};
          if(核.归属未知)return{好:false,就绪:false,等待宿主:true,未取消其它生成:true,因:'停止后仍无法证明当前生成属于本次动作；未取消'};
          if(核.生成&&核.生成同会话&&核.生成.active===true)return{好:false,就绪:false,等待宿主:true,因:'宿主仍在结束上一次生成；新输入已保留'};
          return{好:false,就绪:false,等待宿主:true,未回滚:true,
            因:释放.因+'；新输入已保留，宿主证据齐全后自动续发'};
        }
        事务.等待宿主=false;
        let 滚=null;
        try{滚=await 自动回滚(事务,session);}catch(e){滚={好:false,因:String(e&&e.message||e)};}
        if(滚.好)return{好:true,就绪:true,已回滚:true,
          ...(冻结?{已停止:true,目标匹配:true,目标活跃:true,会话:session,停止身份}:{}),
          因:'旧选择未完成，已回滚本事务自己的修改；新输入继续'};
        事务.等待宿主=true;
        return{好:false,就绪:false,等待宿主:true,因:String(滚.因||'旧选择回滚未确认；新输入已保留')};
      })();
      接管中={事务,任务:task};
      try{return await task;}finally{if(接管中&&接管中.任务===task)接管中=null;}
    }
    async function 等待保存(事务,毫秒){
      const 截止=Date.now()+Math.max(500,Number(毫秒)||8000);
      while(Date.now()<截止){
        if(pending!==事务)return true;
        if(事务.已存)return true;
        if(!事务.保存中&&!tx.状态().忙)return true;
        await 睡(50);
      }
      return !!事务.已存;
    }
    async function 让路(文本,冻结){
      const 文=String(文本||'').trim();
      if(冻结&&(!pending?.已存||pending.令牌?.id!==冻结.动作令牌||pending.session!==冻结.停止身份.conversationId)){
        return{好:false,就绪:false,未停止:true,未回滚:true,因:'动作令牌已变化，未停止或回滚'};
      }
      保留新输入(文);
      if(!pending)return{好:true,就绪:true};
      let 待=pending;
      if(!待.已存){
        await 等待保存(待,8000);
        if(!pending)return{好:true,就绪:true};
        if(pending!==待)待=pending;
        if(!待.已存){
          if(待.保存中||tx.状态().忙)return{好:false,就绪:false,保存中:true,因:'上一次选择仍在保存，未放行新输入'};
          作废令牌(待,'未保存改选');
          let 滚=null;try{滚=await 自动回滚(待,待.session,{未存:true});}catch(e){滚={好:false,因:String(e&&e.message||e)};}
          if(滚&&滚.好)return{好:true,就绪:true,已回滚:true,因:'未保存的本次半写已回滚；新输入继续'};
          return{好:false,就绪:false,等待宿主:true,因:String(滚&&滚.因||'未保存部分写入未回滚；新输入已保留')};
        }
      }
      const 旧事务=待,旧文本=旧事务.choice.文本,旧会话=旧事务.session;
      let r=await 接管已保存(待,文,冻结);
      for(let i=0;!冻结&&i<3&&r&&r.等待宿主&&pending;i++){
        await new Promise(解=>setTimeout(解,300));
        if(!pending)break;
        r=await 接管已保存(pending,文);
      }
      if(r&&(r.已回滚||r.已保留已确认||r.已确认)){try{tx.清除?.()}catch(e){}}
      if(r&&r.已保留已确认){
        for(let i=0;i<40&&tx.状态().忙;i++)await 睡(50);
        try{await 启动待战();}catch(e){}
      }
      if(r&&typeof r==='object'){r.旧文本=旧文本;r.旧会话=旧会话;}
      return r;
    }
    async function 重发已保存(){
      if(!pending||!pending.已存)return{好:false,因:'没有已保存待发送的选择'};
      if(pending.已确认)return{好:true,阶段:'已确认',已确认:true,因:'本轮已由宿主确认，保留'};
      const 让=await 让路(pending.choice.文本);if(让.等待宿主)return 让;
      return await 提交({id:pending.choice.id,到:pending.choice.到,起点:pending.choice.起点,原话:pending.choice.文本});
    }
    async function 回滚已保存(){
      if(!pending||!pending.已存)return{好:false,因:'没有可回滚的已保存选择'};
      return await 接管已保存(pending,'');
    }
    const tx=o.动作提交.创建({
      会话:o.会话,
      核对停止:async x=>{
        return typeof o.核对停止==='function'?await o.核对停止(x):{停止:false,因:'未配置停止核对'};
      },
      取消当前生成:async(x,毫秒)=>{
        return typeof o.取消当前生成==='function'?await o.取消当前生成(x,毫秒):{好:false,因:'未配置取消生成'};
      },
      清理取消:async x=>{
        const 事=x&&x.结果&&x.结果.事务||pending;
        if(事&&事.已存&&!事.被接管&&!事.已确认&&!(事.明确未发送||事.确认未送达))
          return{好:false,因:'本轮已保存且未确认未送达，不写取消标记'};
        return typeof o.清理取消==='function'?await o.清理取消(x):{好:true,跳过:'未配置清理'};
      },
      接管:async(本,请求)=>{
        const 事=本&&本.结果&&本.结果.事务||pending;
        if(!事||!事.已存)return{好:true,就绪:true,无需接管:true};
        if(!pending||pending!==事)return{好:true,就绪:true,已回滚:true,因:'旧事务已由上一轮接续清理'};
        return await 接管已保存(事,请求文本(请求));
      },
      发送超时毫秒:o.发送超时毫秒,
      结算:async request=>{
        const session=await o.会话(),v=await read(session);
        if(session!==viewSession)fail('会话改变，请刷新核对剧情');
        if(!view||!readKeys.every(k=>same(v[k],view[k]))||取凭据(v)!==取凭据(view))fail('存档已变化，请刷新核对');
        if(!进行中(v))fail('当前节点或进入条件不允许选择');
        if(!request||typeof request!=='object')fail('未知或过期选项');
        const source=取当前(v);if(!source)fail('当前节点或场景不允许选择');
        const 路线们=choices(v),edge=边表.get(request.id),候=路线们.find(x=>x.id===request.id&&x.到===request.到&&request.起点===source.id);
        if(!edge||edge.从!==source.id||edge.到!==request.到||!候)fail('未知或过期选项');
        const 原话=请求文本(request);
        const choice=原话===候.文本||找路线(原话,路线们)?.id===候.id?{...候,文本:原话}:候;
        const target=节点表.get(choice.到);if(!target)fail('目标节点不存在');
        const marker=新凭据(edge.id),bind=取布尔绑定(edge),战斗=战斗配置(target),patch={'当前节点':target.id,[graph.状态变量]:目标状态(target),'剧情_所在':target.场景,[凭据根]:marker};let path,值,leaf;
        if(战斗){patch[战斗.结果变量]='';patch[战斗绑定根]=target.id+'|待战';patch[战斗回执根]='';}
        Object.assign(patch,修仙发放补丁(edge,v,marker,choice.文本));
        Object.assign(patch,路线同行补丁(edge,v,marker));
        if(bind){if(typeof o.读原树!=='function'||typeof o.合并原树!=='function')fail('未配置原生变量合并');path=bind.路径;值=bind.值;leaf=原叶(await o.读原树(),path);设路径(patch,path,值);}
        /* 空数组也算一次有效基线快照（新会话第一条动作）；接口失败才标记不可用。 */
        const 核对开战伤势=战斗?.必触发&&战斗.兼容AI开战===false&&o.开战伤势核对?.();
        let 基线消息=[],基线可用=false,基线末序=null,战前历史={此前:[],证完整:false};
        try{if(typeof o.宿主消息==='function'){
          const 列=await o.宿主消息(),全=Array.isArray(列)?列:(列&&(列.items||列.messages));
          if(Array.isArray(全)){
            基线可用=true;基线消息=全.map(m=>String(m&&m.id||'')).filter(Boolean);
            for(const m of 全)if(m?.conversationId===session&&Number.isSafeInteger(m.sequence)&&
               (基线末序===null||m.sequence>基线末序))基线末序=m.sequence;
            if(核对开战伤势)战前历史=await 最近战前来源(全,session);
          }
        }}catch(e){}
        if(核对开战伤势){
          if(!基线可用)fail('暂时读不到正式会话消息，请稍后重选这条路线以核对战前伤势');
          let 目标表=[];
          const 页=战斗页();
          if(页&&o.取入场伤势目标)try{
            const 敌=建战斗敌({节点:target,配置:战斗},{...页,账:{...页.账,当前节点:target.id,剧情_所在:target.场景}}).队;
            目标表=(await o.取入场伤势目标(target.id,敌)).目标们;
          }catch(e){}
          if(await o.会话()!==session)fail('会话改变，请刷新核对剧情');
          patch[战斗绑定根]=编战斗绑定(target.id,'待战',{战前核对:true,凭据:marker,原话:choice.文本,末序:基线末序??-1,目标表,
            无伤确认:战前历史.证完整?根.输出协议?.尝试确认串?.(marker)||'':'',...战前历史});
        }
        /* 记录本事务实际写入的叶路径；多段路径只记最末叶，回滚时逐叶比对。 */
        const 写入叶=[];
        Object.keys(patch).forEach(k=>{
          if(bind&&path&&path.length>1&&k===path[0])return;
          写入叶.push({路径:[k],值:patch[k],有前:Object.prototype.hasOwnProperty.call(v,k),前值:v[k]});
        });
        if(bind&&path&&path.length>1)写入叶.push({路径:path.slice(),值,有前:true,前值:leaf});
        pending={id:'act:'+marker,session,before:clone(v),快照:clone(v),patch,choice,request:clone(request),requested:false,path,值,leaf,写入叶,marker,
          基线消息,基线可用,基线末序,已存:false,已确认:false,被接管:false,停止已发:false,停止超时:false,停止票:null,
          生成观察中:false,生成已结束:false,
          发送:null,发送不确定:false,明确未发送:false,确认未送达:false,
          战斗:战斗?{节点:target,配置:战斗}:null};
        pending.令牌=新令牌(pending,'判断');
        return{好:true,事务:pending};
      },
      保存:async result=>{
        const t=result.事务,keys=readKeys;
        if(!t||!令牌有效(t)||t.被接管)fail('本轮已被新输入接管，旧保存不写入');
        if(t.保存中)fail('本轮保存仍在进行');
        t.保存中=true;
        try{
          const v=await read(t.session);
          if(!令牌有效(t)||t.被接管)fail('本轮已被新输入接管，旧保存不写入');
          const raw=t.path?await o.读原树():null;
          const 已落=(x,树)=>目标已落(x,t,t.path?(树||raw):null),未变=keys.every(k=>same(v[k],t.before[k]))&&取凭据(v)===取凭据(t.before);
          if(t.path){
            const leaf=原叶(raw,t.path);
            if(!已落(v)||leaf!==t.值){
              if(!未变||leaf!==t.leaf)fail('存档冲突，禁止覆盖');
              t.requested=true;
              try {
                const ack=await o.合并原树(clone(t.patch));
                if(ack===false||ack?.ok===false||ack?.success===false)throw Error('保存结果未确认');
                const after=await read(t.session),r=await o.读原树();
                if(!已落(after,r)||原叶(r,t.path)!==t.值)throw Error('保存结果未确认');
              }
              catch(e){const after=await read(t.session),r=await o.读原树();if(!已落(after,r)||原叶(r,t.path)!==t.值)throw e;}
            }
            if(await o.会话()!==t.session)fail('会话改变');
            if(!令牌有效(t)||t.被接管)fail('本轮已被新输入接管，旧保存不写入');
            t.已存=true;if(t.令牌)t.令牌.阶段='已保存';
            view=await read(t.session);error='';o.发布?.(clone(view));return;
          }
          if(!已落(v)){
            if(!未变)fail('存档冲突，禁止覆盖');
            t.requested=true;
            try {
                const 同行=!!边表.get(t.choice.id)?.短程同行;
                const 有发放提示=Object.hasOwn(t.patch,发放提示根);
                const 核对补写=Object.hasOwn(t.patch,发放回执根)||有发放提示||同行;
                const ack=await o.写(clone(t.patch),核对补写?{会话:t.session,原值:v,核对键:['当前节点','剧情_所在',凭据根,
                  ...(有发放提示?[发放回执根]:[]),...(同行?[短程同行根]:[])]}:undefined);
              if(ack===false||ack?.ok===false||ack?.success===false)throw Error('保存结果未确认');
              const after=await read(t.session);if(!已落(after))throw Error('保存结果未确认');
            }
            catch(e){const after=await read(t.session);if(!已落(after))throw e;}
          }
          if(await o.会话()!==t.session)fail('会话改变');
          if(!令牌有效(t)||t.被接管)fail('本轮已被新输入接管，旧保存不写入');
          t.已存=true;if(t.令牌)t.令牌.阶段='已保存';
          view=Object.assign({},t.before,t.patch);error='';o.发布?.(clone(view));
        }finally{t.保存中=false;}
      },
      准备:r=>r.事务.choice.文本,
      发送:async(t,session)=>{
        if(!pending||pending.session!==session||pending.choice.文本!==t)fail('事务已失效，请刷新核对');
        if(!令牌有效(pending))fail('本轮已被新输入接管，旧发送不再写入');
        if(await o.会话()!==session)fail('会话改变');
        const v=await read(session);
        const raw=pending.path?await o.读原树():null;
        if(!目标已落(v,pending,raw)||(pending.path&&原叶(raw,pending.path)!==pending.值))fail('存档已变化，请刷新核对');
        if(await o.会话()!==session)fail('会话改变');
        return await 开始发送(t,session);
      },
      完成:async(结果)=>{
        const 事务=结果&&结果.事务||pending;
        if(!pending||(事务&&pending!==事务))return;
        if(!令牌有效(事务))return;
        let 核=null;try{核=await 核对送达(事务,事务.发送||null);}catch(e){核=null;}
        if(核&&核.已确认&&await 收尾完成(事务,核))return;
        事务.完成待核对=true;
        if(核&&核.有流式)事务.等待宿主=true;
        else if(核&&核.生成&&核.快照&&核.快照.生成同会话&&核.快照.生成.active===true)事务.等待宿主=true;
        else 事务.等待宿主=!!(核&&核.已送达);
      }
    });
    async function 刷新(){
      let 快照=null;try{快照=await 取宿主快照();}catch(e){}
      if(pending&&!pending.已存&&!pending.保存中&&!tx.状态().忙){
        try{await 自动回滚(pending,pending.session,{未存:true});}catch(e){try{tx.清除?.()}catch(_){};pending=null;}
      }
      const 监督=发送字段();
      if(监督&&!tx.状态().忙){
        if(监督.送达)await 收尾已送达(监督);
        else try{await 收尾待回执(pending,快照);}catch(e){}
      }
      if(tx.状态().忙||tx.状态().待)return 状态();
      try{
        const session=await o.会话();view=clone(await read(session));viewSession=session;
        try{if(!pending&&await 结算战斗(session))view=clone(await read(session));}catch(e){error='战斗结果未写回：'+String(e&&e.message||e);}
        if(!pending){
          if(!complete(view)&&!进行中(view))error=error||'当前场景或进度不满足剧情进入条件';else if(!error)error='';
        }
        if(!pending&&!complete(view)&&进行中(view)){
          try{
            const 试=待战?await 启动待战():null;
            if(!试)await 绑定或启动(session);
          }catch(e){error='战斗未能开始：'+String(e&&e.message||e);}
        }
      }catch(e){view=null;error=String(e.message||e);}o.变化?.();return 状态();
    }
    const 可锁=typeof 根.navigator?.locks?.request==='function'&&typeof 根.location?.origin==='string'&&根.location.origin!=='null';
    async function 提交(request){
      const 文本=请求文本(request);
      if(文本)保留新输入(文本);
      if(inFlight)return{好:false,阶段:'忙',因:'剧情操作忙',多窗不保证:!可锁};
      if(pending&&!pending.已确认){
        let 让=null;try{让=await 让路(文本);}catch(e){让={好:false,就绪:false,因:String(e&&e.message||e)};}
        if(让&&让.等待宿主)return{好:false,阶段:'等待宿主',已保存:true,新输入已保留:true,就绪:false,因:让.因};
        if(让&&让.就绪===false)return{好:false,阶段:'接续',已保存:!!(pending&&pending.已存),新输入已保留:true,因:让.因||'接续未完成'};
      }
      if(!pending){try{tx.清除?.();}catch(e){}}
      const work=(async()=>{
        if(!可锁)return tx.提交(request);
        const session=await o.会话();
        return 根.navigator.locks.request('普通剧情选项:' + session, async()=>{
          if(await o.会话()!==session)fail('会话改变');
          return tx.提交(request);
        });
      })();
      const 票={任务:work,类型:'提交'};inFlight=票;
      try{
        const r=await work;
        if(!r)return{好:false,因:'动作提交没有返回'};
        if(!r.好){
          if(pending&&pending.已存){
            if(r.阶段==='已保存未发送'||r.明确未发送){pending.发送不确定=true;pending.明确未发送=true;error=r.因||'选择已保存；宿主明确未接收。新输入仍可直接发送。';}
            else if(r.阶段==='已被接管'||r.被接管){error=r.因||'新输入已接管；旧回包不再写入。';}
            else if(r.阶段==='发送待核对'||r.阶段==='已保存待核对'||r.已保存){pending.发送不确定=true;error=r.因||'选择已保存；新输入可直接接管，不需要查看历史。';}
            else error=r.因||'请核对剧情选择';
          }else error=r.因||'请核对剧情选择';
          if(!可锁)r.多窗不保证=true;
          o.变化?.();
          return r;
        }
        if(!可锁)r.多窗不保证=true;
        o.变化?.();
        return r;
      }
      finally{
        if(inFlight===票){
          inFlight=null;o.变化?.();
          if(!pending&&待战)await 启动待战();
        }
      }
    }
    async function 停止(选项){
      let 冻结=null;
      if(选项!==undefined){
        const 身份=选项?.停止身份;
        if(!身份||typeof 身份.conversationId!=='string'||!身份.conversationId.trim()||
           typeof 身份.generationId!=='string'||!身份.generationId.trim()||
           typeof 选项.动作令牌!=='string'||!选项.动作令牌.trim()||!pending){
          return{好:false,未停止:true,未回滚:true,因:'缺少可核对的动作令牌或生成身份'};
        }
        冻结={停止身份:{conversationId:身份.conversationId,generationId:身份.generationId,runId:身份.runId||''},
          动作令牌:选项.动作令牌};
      }
      if(pending){
        let 让=null;try{让=await 让路(最近新输入文本||'',冻结);}catch(e){让={好:false,因:String(e&&e.message||e)};}
        o.变化?.();
        return 让;
      }
      try{const r=await tx.停止();o.变化?.();return r;}
      catch(e){return{好:false,因:String(e&&e.message||e)};}
    }
async function 路由到节点(nodeId, attemptId) {
  if(inFlight)return{好:false,因:'剧情操作忙'};
  if(pending)return{好:false,因:'有已保存待核对的选择，不能路由失败节点'};
  const session=await o.会话(),target=节点表.get(nodeId);
  if(!target)return{好:false,因:'失败剧情节点不存在'};
  const marker='试炼失败:'+String(attemptId||nodeId),战=战斗配置(target);
  async function 做(){
    if(await o.会话()!==session)fail('会话改变');
    const before=await read(session);
    if(取凭据(before)===marker && before['当前节点']===nodeId){view=clone(before);viewSession=session;o.发布?.(clone(view));if(战)Promise.resolve().then(()=>绑定或启动(session,{新待战:true}).catch(e=>{error='战斗未能开始：'+String(e&&e.message||e);o.变化?.()}));return{好:true,重复:true,到:nodeId};}
    const patch={'当前节点':nodeId,[graph.状态变量]:目标状态(target),'剧情_所在':target.场景,[凭据根]:marker};
    if(战){patch[战.结果变量]='';patch[战斗绑定根]=target.id+'|待战';patch[战斗回执根]='';}
    if(await o.会话()!==session)fail('会话改变');
    await o.写(clone(patch), { 会话: session, 原值: before });
    if(await o.会话()!==session)fail('会话改变');
    const after=await read(session);
    if(after['当前节点']!==nodeId || after[graph.状态变量]!==patch[graph.状态变量] || after['剧情_所在']!==target.场景 || 取凭据(after)!==marker)fail('失败剧情路由未读回');
    view=clone(after);viewSession=session;o.发布?.(clone(view));
    if(战)Promise.resolve().then(()=>绑定或启动(session,{新待战:true}).catch(e=>{error='战斗未能开始：'+String(e&&e.message||e);o.变化?.()}));
    return{好:true,到:nodeId};
  }
  const work=(async()=>{
    if(可锁)return 根.navigator.locks.request('普通剧情失败路由:'+session, async()=>{ if(await o.会话()!==session)fail('会话改变'); return await 做(); });
    return await 做();
  })();
  const 票={任务:work,类型:'路由'};inFlight=票;
  try{return await work;}catch(e){return{好:false,因:String(e&&e.message||e)};}finally{if(inFlight===票)inFlight=null;o.变化?.();}
}
    /* 节点写入先于发送；收尾必须等待宿主的完整正文及页面显示。 */
    function 动作节点已落地(事务,v){
      if(!事务||事务.已存!==true||!事务.choice||!v||typeof v!=='object'||String(viewSession)!==String(事务.session))return false;
      if(String(v.当前节点||'')!==String(事务.choice.到||''))return false;
      try{return String(v[凭据根]||'')===String(事务.marker||'');}catch(e){return false;}
    }
    function 状态(){
      const s=tx.状态(),监督=发送字段(),已完成=!pending&&!!view&&complete(view);
      const 已保存=!!(pending&&pending.已存),发送在途=!!(监督&&监督.在途),明确未发送=!!(pending&&pending.明确未发送),发送不确定=!!(pending&&pending.发送不确定);
      const 已确认=!!(pending&&(pending.已确认||pending.令牌&&pending.令牌.已确认));
      const 落地=!!(pending&&动作节点已落地(pending,view));
      const 待=!!s.待||!!pending;
      const 宿主=最近宿主快照;
      const 正在生成=!!(宿主&&宿主.会话===String(viewSession||'')&&
        (宿主.有流式||(宿主.生成同会话&&宿主.生成?.active===true)));
      const 回合锁定=!!inFlight||!!s.忙||!!s.排队||待||正在生成;
      let 可选=[];
      if(!回合锁定&&view){try{可选=choices(view);}catch(e){}}
      return{忙:!!s.忙,待,回合锁定,排队:!!s.排队,可输入:true,可操作:!回合锁定,停止中:!!s.停止中,错误:玩家错误(error),错误诊断:error,已完成,变量:view&&clone(view),
      开战伤势待选择:!回合锁定&&!!待选择的伤势&&待选择的伤势.会话===viewSession&&待核对的开战伤势(view)?.凭据===待选择的伤势.凭据,
      会话:viewSession,音乐节点:view&&(已完成||进行中(view))?view.当前节点:'',
      选项:可选,
      请求:pending?{id:pending.choice.id,到:pending.choice.到,起点:pending.choice.起点,文本:pending.choice.文本}:(s.待?.请求&&clone(s.待.请求)),
      已保存,发送在途,发送不确定,明确未发送,已确认,
      已送达:!!(pending&&(pending.送达||监督&&监督.送达)),
      发送错误:监督?String(监督.错误||''):'',
      发送已结算:!!(监督&&监督.底层已结算),
      保存中:!!(pending&&pending.保存中),
      完成待核对:!!(pending&&pending.完成待核对),
      动作令牌:pending&&pending.令牌?String(pending.令牌.id||''):'',
      生成令牌:String(最近宿主快照&&最近宿主快照.生成令牌||''),
      runId:String(最近宿主快照&&最近宿主快照.runId||''),
      turn:最近宿主快照?最近宿主快照.turn:null,
      旧回包作废:!!(pending&&pending.被接管),
      宿主:对外宿主(),
      接续:{进行中:!!接管中,等待宿主:!!(pending&&(pending.等待宿主||pending.保存中)),保存中:!!(pending&&pending.保存中),新输入已保留:!!最近新输入文本,
        已回滚:!!(pending&&pending.已回滚),已保留已确认:已确认,原因:玩家错误(error),诊断:error},
      可重试发送:已保存&&!已确认&&(明确未发送||!!(pending&&pending.确认未送达)),
      可回滚:已保存&&!已确认&&!落地,
      可恢复文本:pending?pending.choice.文本:(error?最近新输入文本:'')};
    }
    async function 重试(){
      if(pending&&!pending.已存){
        const 让=await 让路(pending.choice.文本);
        if(!让||!让.就绪)return{好:false,阶段:让&&让.保存中?'保存中':'保存未确认',因:(让&&让.因)||'保存未确认，请重新选择'};
        if(!pending)return{好:false,阶段:'保存未确认',因:'保存未确认，请重新选择'};
      }
      if(pending){
        const 让=await 让路(pending.choice.文本);
        if(让&&让.等待宿主)return{好:false,阶段:'等待宿主',已保存:true,新输入已保留:true,因:让.因};
        if(让&&让.已保留已确认)return{好:true,阶段:'已确认',因:让.因};
      }
      const r=tx.状态().待?.请求||(pending&&{id:pending.choice.id,到:pending.choice.到,起点:pending.choice.起点,原话:pending.choice.文本});
      return r?提交(clone(r)):Promise.resolve({好:false,因:'没有待提交选择'});
    }
    function 解析地点移动信号(原文){
      const 行们=String(原文||'').split(/\r?\n/);
      for(let i=行们.length-1;i>=0;i--){
        const 行=行们[i].trim();
        if(!行||行==='</FINAL>')continue;
        const m=/^(?:\[\[GO:([^\]\r\n]{1,80})\]\]|@@M\s+([^@\r\n]{1,80})@@)$/i.exec(行);
        if(m){const 目=String(m[1]||m[2]||'').trim();if(目)return 目;}
        if(!/^(?:@@[A-Z][^@\r\n]*@@|\[(?:\[)?EV[+-]\d+(?:\])?\])$/i.test(行))break;
      }
      return '';
    }
    function 找目标地点节点(v, 地点文){
      if(!进行中(v))return null;
      const 归一=t=>String(t||'').normalize('NFKC').trim().replace(/[。.!！]$/,'').trim();
      const 目=归一(地点文);
      if(!目)return null;
      const source=取当前(v);
      if(!source)return null;
      const 匹配节点=(n, edge)=>{
        if(!n)return false;
        const 候=[n.标题, n.场景, n.id, edge&&edge.选项].map(归一).filter(Boolean);
        return 候.includes(目) || (目.length>=2 && 候.some(h=>h.endsWith('·'+目)||h.endsWith('· '+目)||h.startsWith(目+'·')));
      };
      // 1) 优先匹配当前节点的一跳可达合法出边（含全部门槛与条件校验）
      const 一跳=choices(v).filter(c=>{
        const target=节点表.get(c.到), edge=边表.get(c.id);
        return target && edge && !edge.修仙发放 && !edge.短程同行 && 匹配节点(target, edge);
      });
      if(一跳.length===1){
        const edge=边表.get(一跳[0].id), target=节点表.get(一跳[0].到);
        if(edge && target && target.id!==source.id)return {target, edge};
      }
      // 2) 若跨多跳前往已连通的开放地点节点，仅沿已解锁合法边做 BFS，绝不绕过锁定剧情门槛
      const 队列=[source.id], 已访=new Set([source.id]), 命中=[];
      while(队列.length){
        const 现=队列.shift();
        for(const x of engine.出边(graph, 现, v, 条件读键)){
          if(!x||!x.可选)continue;
          const edge=边表.get(x.连线&&x.连线.id), target=节点表.get(x.到);
          if(!edge||!target||edge.修仙发放||edge.短程同行||已访.has(target.id))continue;
          if(!目标可入(v, target))continue;
          已访.add(target.id);
          if(target.id!==source.id && 匹配节点(target, edge) && !战斗配置(target)) 命中.push({target, edge});
          if(!战斗配置(target)) 队列.push(target.id);
        }
      }
      if(命中.length===1)return 命中[0];
      const 精确=命中.filter(m=>归一(m.target.标题)===目||归一(m.target.场景)===目||归一(m.target.id)===目);
      return 精确.length===1?精确[0]:null;
    }
    /* 从已完成的当前助手回合接收稳定事件号或自然对话地点移动信号（@@GO 地点名@@）。
       实际路由只使用已校验的预设图边与连通地点，绝不凭空编造地点或绕过门槛。 */
    async function 应用完成信号(){
      const 信号图=根.__普通事件信号图,信号引擎=根.__普通事件引擎;
      const 可事件=!!(信号图?.事件信号编号表&&typeof 信号引擎?.解析事件信号==='function');
      if(inFlight||pending)return{好:false,因:'剧情回合尚未结束'};
      const session=await o.会话();
      async function 执行(){
        const h=await 取宿主快照(session);
        const a=h.同会话新消息.助手.at(-1),u=h.同会话新消息.用户.at(-1);
        if(!a||!u||a.序<=u.序||a.status!=='complete')return{好:true};
        const sig=可事件?信号引擎.解析事件信号(a.内容):null;
        const 移动文=!sig?.开始?解析地点移动信号(a.内容):'';
        if(!sig?.开始 && !移动文)return{好:true};
        if(h.有流式||h.生成?.active===true)return{好:false,因:'剧情回合仍在生成'};
        if(!a.id||!u.id||u.status!=='complete'||!正文存在(a.内容)||
          (原协议诊断(a.内容)>0&&!原协议确认(a.内容)))return{好:true};
        if(a.turnId&&u.turnId){if(a.turnId!==u.turnId)return{好:true};}
        else {
          if(!h.生成同会话 || h.生成.active!==false || typeof o.原生同轮!=='function')return{好:true};
          const 原用户=h.原始.find(m=>m.id===u.id),原助手=h.原始.find(m=>m.id===a.id);
          let 已核=false;
          try{已核=await 带超时(o.原生同轮(session,原用户,原助手),宿主读取毫秒,'正式轮次核对超时');}catch(e){}
          if(!已核)return{好:true};
        }
        if(typeof o.正文已显示==='function'&&!o.正文已显示(a.id))return{好:false,因:'等待当前剧情正文显示'};
        const v=await read(session);
        let edge=null, target=null, marker='';
        if(sig?.开始){
          const targetId=Object.keys(信号图.事件信号定义||{}).find(id=>信号图.事件信号编号表[id]===sig.编号);
          if(!targetId)return{好:true};
          const 路径=choices(v).filter(choice=>choice.到===targetId);
          if(路径.length!==1)return{好:true};
          edge=边表.get(路径[0].id); target=节点表.get(targetId); marker=edge.id+':EV:'+a.id;
          if(edge.修仙发放||edge.短程同行)return{好:true};
          if(取凭据(v)===marker||String(v[凭据根]||'').endsWith(':EV:'+a.id))return{好:true};
        } else {
          const 去=找目标地点节点(v, 移动文);
          if(!去)return{好:true};
          edge=去.edge; target=去.target; marker=edge.id+':GO:'+a.id;
          if(取凭据(v)===marker||String(v[凭据根]||'').endsWith(':GO:'+a.id))return{好:true};
        }
        const patch={'当前节点':target.id,[graph.状态变量]:目标状态(target),'剧情_所在':target.场景,[凭据根]:marker};
        const 战斗=战斗配置(target),bind=取布尔绑定(edge);
        if(战斗){patch[战斗.结果变量]='';patch[战斗绑定根]=target.id+'|待战';patch[战斗回执根]='';}
        if(bind)设路径(patch,bind.路径,bind.值);
        if(await o.会话()!==session)fail('会话改变');
        const last=await 取宿主快照(session);
        const 后助=last.同会话新消息.助手.at(-1),后用=last.同会话新消息.用户.at(-1);
        if(last.有流式||last.生成?.active===true||后助?.id!==a.id||后助.内容!==a.内容||后助.status!=='complete'||
            后用?.id!==u.id||后用.内容!==u.内容||后用.status!=='complete')return{好:false,因:'剧情回合已变化'};
        const old=await read(session);
        if(!readKeys.every(k=>same(v[k],old[k]))||取凭据(v)!==取凭据(old))return{好:false,因:'剧情进度已更新'};
        if(bind&&bind.路径.length>1){
          if(typeof o.合并原树!=='function'||typeof o.读原树!=='function')fail('未配置剧情变量写入');
          await o.合并原树(clone(patch));
        }else await o.写(clone(patch),{会话:session,原值:old});
        const after=await read(session);
        if(after.当前节点!==target.id||取凭据(after)!==marker)fail('剧情进度未确认保存');
        if(bind&&bind.路径.length>1&&原叶(await o.读原树(),bind.路径)!==bind.值)fail('剧情变量未确认保存');
        view=clone(after);viewSession=session;error='';o.发布?.(clone(view));
        if(战斗)记待战({id:marker,session,marker,战斗:{节点:target,配置:战斗}});
        return{好:true,到:target.id};
      }
      if(inFlight||pending)return{好:false,因:'剧情回合尚未结束'};
      const 工作=可锁?根.navigator.locks.request('普通剧情选项:'+session,执行):执行();
      const 票={任务:工作,类型:'事件信号'};inFlight=票;
      try{return await 工作;}
      catch(e){error='剧情进度未能确认，请稍后重试';return{好:false,因:String(e&&e.message||e)};}
      finally{if(inFlight===票){inFlight=null;o.变化?.();if(待战)void 启动待战().catch(function(){});}}
    }
    async function 核对宿主生成(){await 取宿主快照(viewSession);}
    function 本地写涉及读键(session,补){
      return !!view && !!session && session===viewSession && !inFlight && !pending &&
        readKeys.some(k=>Object.hasOwn(补,k));
    }
    function 同步本地已写(session,前,补){
      if(!前 || !本地写涉及读键(session,补))return;
      const 已知={};
      for(const k of readKeys){
        if(Object.hasOwn(补,k) && same(view[k],前[k]))已知[k]=补[k];
      }
      // 只沿已核实的本地写更新相关快照。其它键仍由正式选择的并发核对处理。
      Object.assign(view,clone(已知));
    }
    return{刷新,核对宿主生成,提交,停止,状态,路由到节点,让路,重试,重试发送:重发已保存,回滚:回滚已保存,应用完成信号,自由路线,走路线,禁止AI开战,待核对的开战伤势,按当前状态开战,本地写涉及读键,同步本地已写};
  }
  function 路线HTML(状态, 展开, 逃, 样式=''){
    if(!状态?.可操作 || 状态.错误 || !状态.选项.length)return '';
    const 位置=String(状态.变量?.剧情_所在||'').trim();
    return '<details data-story-routes'+(展开?' open':'')+'><summary>'+(位置?逃(位置)+' · ':'')+'可去地点</summary>'+
      状态.选项.map(x=>'<button type="button"'+(样式?' class="'+样式+'"':'')+' data-story-route="'+逃(x.id)+'">'+逃(x.文本)+'</button>').join('')+'</details>';
  }
  function 解析地点移动信号公开(原文){
    const 行们=String(原文||'').split(/\r?\n/);
    for(let i=行们.length-1;i>=0;i--){
      const 行=行们[i].trim();
      if(!行||行==='</FINAL>')continue;
      const m=/^(?:\[\[GO:([^\]\r\n]{1,80})\]\]|@@M\s+([^@\r\n]{1,80})@@)$/i.exec(行);
      if(m){const 目=String(m[1]||m[2]||'').trim();if(目)return 目;}
      if(!/^(?:@@[A-Z][^@\r\n]*@@|\[(?:\[)?EV[+-]\d+(?:\])?\])$/i.test(行))break;
    }
    return '';
  }
  根.普通剧情桥={校验,读取键,创建,路线HTML,解析地点移动信号:解析地点移动信号公开,发放消息前缀,发放提示根,战斗映射结果};
})(typeof window!=='undefined'?window:globalThis);
