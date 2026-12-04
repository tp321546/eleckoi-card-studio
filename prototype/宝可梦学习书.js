/* 宝可梦战外学习书。目录和候选逻辑不调用 SDK，由页面核对与保存。 */
(function (根) {
  'use strict';

  const 键 = '宝可梦_学习书账';
  const 版本 = 1;
  const 库存上限 = 9999;
  const 钱包上限 = 99999999;
  const 保留键 = new Set(['__proto__', 'constructor', 'prototype']);
  const own = (对象, k) => Object.hasOwn(对象, k);
  const 复制 = 值 => JSON.parse(JSON.stringify(值));
  const 对象 = 值 => {
    if (!值 || typeof 值 !== 'object' || Array.isArray(值)) return false;
    const p = Object.getPrototypeOf(值);
    return p === null || Object.getPrototypeOf(p) === null;
  };
  const ID = 值 => typeof 值 === 'string' && /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_.:-]{0,95}$/u.test(值) && !保留键.has(值);
  const 原招ID = 值 => typeof 值 === 'string' && /^mv_[a-z0-9]+$/.test(值);
  const 数量 = (值, 最小, 最大) => Number.isSafeInteger(值) && 值 >= 最小 && 值 <= 最大;
  const 正文 = 值 => typeof 值 === 'string' && 值.length > 0 && 值.length <= 100 &&
    值 === 值.trim() && !/[\u0000-\u001f\u007f@<>\u2028\u2029]/u.test(值);
  const 地点键 = 值 => typeof 值==='string'?值.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
  const nonce = 值 => typeof 值==='string' && /^y_[0-9a-f]{16}$/.test(值);
  const 必须 = (条件, 因) => { if (!条件) throw Error(因); };

  function 登记(配置) {
    必须(对象(配置) && 配置.版本 === 版本 && Array.isArray(配置.书) && Array.isArray(配置.店), '学习书配置格式异常');
    const 书 = new Map(), 店 = new Map(), 招 = new Set(), 地点们=new Set();
    for (const 项 of 配置.书) {
      必须(对象(项) && ID(项.id) && 原招ID(项.原招ID) && !书.has(项.id) && !招.has(项.原招ID) &&
        根.宝可梦学习.评估(null, 项.原招ID).原招ID === 项.原招ID, '学习书重复或绑定了无效原招');
      书.set(项.id, 项.原招ID);
      招.add(项.原招ID);
    }
    for (const 项 of 配置.店) {
      必须(对象(项) && ID(项.id) && 正文(项.名) && 正文(项.地区) && 正文(项.地点) && !店.has(项.id) &&
        Array.isArray(项.货架), '学习书店登记异常');
      const 位置=地点键(项.地点);
      必须(!地点们.has(位置),'多个学习书店使用了同一正式地点');
      地点们.add(位置);
      const 货架 = new Map();
      for (const 货 of 项.货架) {
        必须(对象(货) && 书.has(货.书ID) && !货架.has(货.书ID) &&
          数量(货.售价, 1, 钱包上限), '学习书货架或售价异常');
        货架.set(货.书ID, 货.售价);
      }
      店.set(项.id, { 名: 项.名, 地区: 项.地区, 地点: 位置, 货架 });
    }
    return { 书, 店 };
  }

  function 核库存(库存, 书) {
    必须(对象(库存) && Object.entries(库存).every(([id, n]) => 书.has(id) &&
      数量(n, 0, 库存上限)), '学习书库存异常');
  }

  function 核回执(回执) {
    必须(对象(回执) && ID(回执.书ID) && ID(回执.会话) && 原招ID(回执.原招ID) &&
      回执.数量 === 1, '学习书回执异常');
    const 固定键 = ['种类', '书ID', '会话', '原招ID', '数量'];
    const 附加键 = 回执.种类 === '购买' ? ['店ID', '扣款'] : ['个体ID', '已练', '所需次数', '学会'];
    必须(Object.keys(回执).length === 固定键.length + 附加键.length &&
      固定键.concat(附加键).every(k => own(回执, k)), '学习书回执字段异常');
    if (回执.种类 === '购买') {
      必须(ID(回执.店ID) && 数量(回执.扣款, 1, 钱包上限), '学习书购买回执异常');
    } else {
      必须(回执.种类 === '使用' && ID(回执.个体ID) &&
        数量(回执.已练, 0, 50) && 数量(回执.所需次数, 1, 49) &&
        typeof 回执.学会 === 'boolean' && 回执.学会 === (回执.已练 >= 回执.所需次数), '学习书使用回执异常');
    }
  }

  function 初始账(配置) {
    const { 书 } = 登记(配置);
    const 库存 = own(配置, '初始库存') ? 配置.初始库存 : {};
    核库存(库存, 书);
    return { 版本, 库存: 复制(库存), 回执: {}, 最近: null };
  }

  function 配置(value) {
    const c=value??{版本,书:[],店:[]};
    初始账(c);
    return 复制(c);
  }

  function 玉虹预设() {
    const 货=[['05','roar',1000],['15','hyperbeam',7500],['28','dig',2000],
      ['31','brickbreak',3000],['43','secretpower',3000],['45','attract',3000]];
    return 配置({
      版本,书:货.map(([号,招])=>({id:'frlg-tm'+号,原招ID:'mv_'+招})),
      店:[{id:'frlg-celadon-dept-2f',名:'玉虹百货二楼',地区:'关都·玉虹市',地点:'玉虹百货二楼',
        货架:货.map(([号,,售价])=>({书ID:'frlg-tm'+号,售价}))}]
    });
  }

  function 读取(书账, 书) {
    const 账 = typeof 书账 === 'string' ? JSON.parse(书账) : 书账;
    必须(对象(账) && 账.版本 === 版本 && 对象(账.回执) && own(账, '最近'), '缺少有效的正式学习书账');
    核库存(账.库存, 书);
    for (const [id, 回执] of Object.entries(账.回执)) {
      必须(ID(id), '学习书操作ID异常');
      核回执(回执);
    }
    if (账.最近 !== null) {
      必须(对象(账.最近) && ID(账.最近.操作ID) && own(账.回执, 账.最近.操作ID), '最近学习书事实没有正式回执');
      const 最近回执 = 账.回执[账.最近.操作ID];
      必须(Object.keys(账.最近).length === Object.keys(最近回执).length + 1 &&
        Object.keys(最近回执).every(k => Object.is(最近回执[k], 账.最近[k])), '最近学习书事实和回执不一致');
    }
    if (账.反馈 != null) {
      const f=账.反馈;
      必须(对象(f) && Array.isArray(f.操作) && f.操作.length>=1 && f.操作.length<=12 &&
        new Set(f.操作).size===f.操作.length && f.操作.every(id=>ID(id)&&own(账.回执,id)) &&
        (f.令牌===null || /^y_[0-9a-f]{16}$/.test(f.令牌)), '学习书演出回执异常');
    }
    if(账.待发送!=null){
      const x=账.待发送;
      必须(对象(x) && ID(x.操作ID) && own(账.回执,x.操作ID) && 账.回执[x.操作ID].会话===x.会话 &&
        typeof x.原话==='string' && x.原话.trim() && (x.状态==='待发送' ||
          (x.状态==='待核对' && nonce(x.令牌) && Array.isArray(x.基线消息) &&
            x.基线消息.every(id=>typeof id==='string' && id))), '学习书待发送记录异常');
    }
    return 复制(账);
  }

  function 基线(o) {
    必须(对象(o) && o.模式 === 'pokemon' && o.战外 === true && ID(o.会话) &&
      ID(o.操作ID) && ID(o.书ID), '学习书须由已确认的宝可梦战外操作使用');
    const 配置 = 登记(o.配置);
    const 原招ID = 配置.书.get(o.书ID);
    必须(原招ID, '学习书未登记');
    return { ...配置, 原招ID, 账: 读取(o.书账, 配置.书) };
  }

  function 查重(账, 操作ID, 意图) {
    if (!own(账.回执, 操作ID)) return null;
    const 已 = 账.回执[操作ID];
    必须(Object.entries(意图).every(([k, v]) => 已[k] === v), '操作ID已用于不同的学习书事务');
    return { 好: true, 重复: true, 事实: { 操作ID, ...已 }, 补: {} };
  }

  function 出账(账, 操作ID, 回执, 补) {
    核回执(回执);
    账.回执[操作ID] = 回执;
    账.最近 = { 操作ID, ...回执 };
    账.反馈 = { 操作:[操作ID], 令牌:null };
    return { 好: true, 书账: 账, 事实: 账.最近, 补: { [键]: JSON.stringify(账), ...补 } };
  }

  function 拟购买(o) {
    try {
      const { 店, 原招ID, 账 } = 基线(o);
      const 商店=店.get(o.店ID);
      必须(商店 && 地点键(o.正式地点)===商店.地点, '当前地点没有确认这间学习书店');
      const 售价 = 商店.货架.get(o.书ID);
      必须(售价 !== undefined, '该店没有登记这本书');
      const 意图 = { 种类: '购买', 会话: o.会话, 书ID: o.书ID, 原招ID, 店ID: o.店ID };
      必须(数量(o.金钱, 0, 钱包上限), '正式余额非法');
      const 旧 = 查重(账, o.操作ID, 意图);
      if (旧) return 旧;
      必须(o.金钱 >= 售价, '正式余额不足');
      const 当前 = 账.库存[o.书ID] ?? 0;
      必须(当前 < 库存上限, '学习书库存已满');
      账.库存[o.书ID] = 当前 + 1;
      const 新金钱 = o.金钱 - 售价;
      return { ...出账(账, o.操作ID, { ...意图, 数量: 1, 扣款: 售价 }, { 训练家_金钱: 新金钱 }), 新金钱 };
    } catch (e) {
      return { 好: false, 因: e.message };
    }
  }

  function 找个体(名单, 个体ID) {
    必须(对象(名单) && ID(个体ID) && Array.isArray(名单.队伍) && Array.isArray(名单.盒子), '缺少正式己方名单');
    const hits = [];
    for (const 处 of ['队伍', '盒子']) {
      for (const [位, 档] of 名单[处].entries()) {
        必须(对象(档) && ID(档.个体ID), '己方名单个体档异常');
        if (档.个体ID === 个体ID) hits.push({ 处, 位, 档 });
      }
    }
    必须(hits.length === 1, '无法唯一定位己方永久个体');
    return hits[0];
  }

  function 物种ID(档) {
    const 图 = 根.宝可梦数据?.图鉴;
    const 显式 = 档.图鉴?.id || 档.物种ID;
    必须(Array.isArray(图) && (!档.图鉴?.id || !档.物种ID || 档.图鉴.id === 档.物种ID), '伙伴物种形态冲突');
    const 取 = 图.filter(x => 显式 ? x.id === 显式 : 档.原名 ? x.原名 === 档.原名 : x.名 === 档.名);
    必须(取.length === 1 && (!档.原名 || 档.原名 === 取[0].原名), '无法核对伙伴物种形态');
    return 取[0].id;
  }

  function 拟用书(o) {
    try {
      const { 原招ID, 账 } = 基线(o);
      const 目标 = 找个体(o.名单, o.个体ID);
      const 意图 = { 种类: '使用', 会话: o.会话, 书ID: o.书ID, 原招ID, 个体ID: o.个体ID };
      const 旧 = 查重(账, o.操作ID, 意图);
      if (旧) return 旧;
      必须((账.库存[o.书ID] ?? 0) > 0, '正式库存没有这本学习书');
      const 档 = 复制(目标.档);
      const 训练 = 根.宝可梦训练事务;
      const 学习 = 档.学习 ?? { 版本, 备用原招ID: [], 进度: {} };
      必须(对象(学习) && 学习.版本 === 版本 && Array.isArray(学习.备用原招ID) &&
        学习.备用原招ID.every(原招ID校验) && 对象(学习.进度) &&
        Object.keys(学习.进度).every(原招ID校验) && Array.isArray(档.招式), '伙伴学习档格式异常');
      必须(!学习.备用原招ID.includes(原招ID) &&
        !档.招式.some(x => 训练.解析原招(x) === 原招ID), '伙伴已经学会这招');
      const 旧进度 = 学习.进度[原招ID];
      if (own(学习.进度, 原招ID)) {
        必须(对象(旧进度) && 旧进度.规则版本 === 版本 && typeof 旧进度.物种ID === 'string' && /^pk_[a-z0-9]+$/.test(旧进度.物种ID) &&
          typeof 旧进度.越种 === 'boolean' && 旧进度.资格 === (旧进度.越种 ? '不在直表' : '可学') &&
          typeof 旧进度.已用书 === 'boolean' && 数量(旧进度.总次数, 3, 50) &&
          数量(旧进度.已练, 旧进度.已用书 ? 0 : 1, 旧进度.总次数 - Number(旧进度.已用书) - 1), '冻结训练进度异常');
        必须(!旧进度.已用书, '这个体的这招已经使用过学习书');
      }
      const 物种 = 物种ID(档);
      const 越种学习 = o.越种学习 === true;
      必须(!(旧进度?.越种 && !越种学习), '越种学习未开启');
      const 资格 = 根.宝可梦学习.评估(物种, 原招ID, { 越种学习 });
      必须(资格.可训练, 资格.原因 || '学习资格待核');
      const 进度 = { ...(旧进度 || {
        规则版本: 版本, 物种ID: 物种, 资格: 资格.资格, 越种: 资格.越种, 总次数: 资格.总次数, 已练: 0
      }), 已用书: true };
      const 所需次数 = 根.宝可梦学习.训练要求(进度.总次数, true);
      const 学会 = 根.宝可梦学习.已学会(进度.已练, 进度.总次数, true);
      学习.进度[原招ID] = 进度;
      档.学习 = 学习;
      const 个体 = 学会 ? 训练.入池(档, 原招ID) : 档;
      const 列 = o.名单[目标.处].slice();
      列[目标.位] = 个体;
      账.库存[o.书ID]--;
      return {
        ...出账(账, o.操作ID, { ...意图, 数量: 1, 已练: 进度.已练, 所需次数, 学会 },
          { [目标.处 === '队伍' ? '队伍_档' : '盒子_档']: JSON.stringify(列) }),
        个体
      };
    } catch (e) {
      return { 好: false, 因: e.message };
    }
  }

  function 原招ID校验(id) {
    return 原招ID(id) && 根.宝可梦学习.评估(null, id).原招ID === id;
  }
  function 投影(c,book,地点) {
    const {书,店}=登记(c), 账=读取(book,书);
    const 名=id=>根.宝可梦数据.招式.find(x=>x.id===id)?.名||id;
    const 书目=[...书].map(([id,原招ID])=>({id,原招ID,名:名(原招ID),数量:账.库存[id]??0}));
    const 店铺=[...店].filter(([,s])=>s.地点===地点键(地点)).map(([id,s])=>({
      id,名:s.名,货架:[...s.货架].map(([书ID,售价])=>({...书目.find(x=>x.id===书ID),售价}))
    }));
    return {书目,店铺,最近:账.最近};
  }
  function 批次(o) {
    const 操作=o.操作, 事实=[], 补={};
    if(!Array.isArray(操作) || !操作.length || 操作.length>12)return {好:false,因:'请准备一至十二项学习书操作'};
    let 书账=o.书账, 金钱=o.金钱, 名单=o.名单;
    for(const 项 of 操作){
      if(!项 || (项.种类!=='购买' && 项.种类!=='使用'))return {好:false,因:'未登记的学习书操作'};
      const 参数={...o,书账,金钱,名单,操作ID:项.操作ID,书ID:项.书ID};
      const r=项.种类==='购买'?拟购买({...参数,店ID:项.店ID}):拟用书({...参数,个体ID:项.个体ID});
      if(!r.好)return r;
      if(r.重复)continue;
      事实.push(r.事实);
      Object.assign(补,r.补);
      书账=r.书账;
      if(own(r.补,'训练家_金钱'))金钱=r.新金钱;
      名单={队伍:own(r.补,'队伍_档')?JSON.parse(r.补.队伍_档):名单.队伍,盒子:own(r.补,'盒子_档')?JSON.parse(r.补.盒子_档):名单.盒子};
    }
    if(!事实.length)return {好:true,重复:true,补,名单,事实};
    书账.反馈={操作:事实.map(x=>x.操作ID),令牌:null};
    if(o.演出原话!=null){
      if(书账.待发送)return {好:false,因:'请先核对上一笔已保存的学习书发送'};
      书账.待发送={操作ID:事实[0].操作ID,会话:o.会话,原话:o.演出原话,状态:'待发送'};
    }
    补[键]=JSON.stringify(书账);
    return {好:true,补,名单,事实};
  }
  function 演出(c,事实,名单){
    const {店}=登记(c);
    const 安全=值=>String(值||'').replace(/[\r\n@<>%\u2028\u2029]/g,' ');
    return 事实.map(f=>{
      const 招=安全(根.宝可梦数据.招式.find(x=>x.id===f.原招ID)?.名||f.原招ID);
      if(f.种类==='购买')return '已在'+安全(店.get(f.店ID)?.名)+'买下「'+招+'」学习书。';
      const a=[...名单.队伍,...名单.盒子].find(x=>x.个体ID===f.个体ID);
      const 名=安全(a?.昵称||a?.名||'伙伴');
      return 名+'已研读「'+招+'」的学习书。'+(f.学会?'它已经掌握这招。':'它还未学会这招，只能在战外实际练习。');
    });
  }
  function 准备(o){
    const {书}=登记(o.配置), b=读取(o.书账,书);
    if(b.待发送 && !o.发送操作ID)return null;
    const 库存=投影(o.配置,b,o.地点).书目.filter(x=>x.数量>0);
    const 参考=库存.sort((a,b)=>Number(o.原话.includes(b.名))-Number(o.原话.includes(a.名))).slice(0,3);
    const 待={版本,可用:库存.length>0,书ID们:库存.map(x=>x.id),参考,其余:库存.length>参考.length}, 补={};
    if(b.反馈 && !b.反馈.令牌){
      const 事实=b.反馈.操作.map(id=>b.回执[id]).filter(x=>x.会话===o.会话);
      if(事实.length){
        待.反馈=演出(o.配置,事实,o.名单);
        b.反馈.令牌=o.令牌;补[键]=JSON.stringify(b);
      }
    }
    if(o.发送操作ID){
      const x=b.待发送;
      必须(x?.操作ID===o.发送操作ID && x.会话===o.会话 && x.原话===o.原话 && x.状态==='待发送','待发送的学习书原话已改变');
      b.待发送={...x,状态:'待核对',令牌:o.令牌,基线消息:o.基线消息};
      待.可用=false;待.参考=[];
      补[键]=JSON.stringify(b);
    }
    return 待.可用||待.反馈||o.发送操作ID?{待,补,已登记发送:!!o.发送操作ID}:null;
  }
  function 返还反馈(c,raw,令牌,明确拒发){
    const {书}=登记(c), b=读取(raw,书);
    const x=b.待发送;
    if(x?.令牌===令牌 && !明确拒发)return {};
    let 变化=false;
    if(b.反馈?.令牌===令牌){b.反馈.令牌=null;变化=true;}
    if(x?.令牌===令牌){
      b.待发送={操作ID:x.操作ID,会话:x.会话,原话:x.原话,状态:'待发送'};
      变化=true;
    }
    return 变化?{[键]:JSON.stringify(b)}:{};
  }
  function 读取待发送(c,raw){return 读取(raw,登记(c).书).待发送??null;}
  function 确认送达(c,raw,本){
    const b=读取(raw,登记(c).书);
    必须(本?.状态==='待核对' && JSON.stringify(b.待发送)===JSON.stringify(本),'学习书待发送记录已改变');
    b.待发送=null;
    return {[键]:JSON.stringify(b)};
  }
  根.宝可梦学习书 = Object.freeze({ 键, 库存上限, 钱包上限, 配置, 玉虹预设, 初始账, 投影, 拟用书, 拟购买, 批次, 演出, 准备, 返还反馈, 读取待发送, 确认送达 });
})(typeof window !== 'undefined' ? window : globalThis);
