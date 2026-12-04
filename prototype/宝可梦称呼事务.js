/* 昵称事务。只接收程序登记与本次用户原话，保存完整核对后才发布。 */
(function (root) {
  'use strict';
  const 键='宝可梦_称呼账';
  const copy=x=>JSON.parse(JSON.stringify(x));
  const own=(x,k)=>Object.hasOwn(x,k);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const fail=因=>({好:false,因});
  const token=/^y_[0-9a-f]{16}$/;
  const resources=[键,'队伍_档','盒子_档','战斗_态','战斗_回合草稿','宝可梦_行动索引','宝可梦_学习账','宝可梦_学习书账','宝可梦_中心恢复','剧情_所在'];
  const 中心核字段=['队伍_档','盒子_档','战斗_态','战斗_回合草稿','宝可梦_中心恢复','剧情_所在'];
  const 称呼核字段=['队伍_档','盒子_档','战斗_态','战斗_回合草稿'];
  const 发送核字段=[...称呼核字段,'宝可梦_学习账','宝可梦_学习书账'];
  const 发送基线=v=>({版本:1,值:copy(Object.fromEntries(发送核字段.filter(k=>own(v,k)).map(k=>[k,v[k]])))});

  function 读取(text){
    if(text==='')return {版本:1,账:null,待:null};
    const b=typeof text==='string'?JSON.parse(text):null;
    if(!b || b.版本!==1 || !own(b,'账') || !own(b,'待'))throw Error('称呼档格式不完整');
    if(b.待 && (!token.test(b.待.令牌) || typeof b.待.会话ID!=='string' || typeof b.待.原话!=='string' ||
       !Array.isArray(b.待.基线消息) || (b.待.方式==='自由'? !Array.isArray(b.待.登记):
         typeof b.待.目标证据!=='string' || !b.待.目标 || !own(b.待,'新值'))))throw Error('称呼待核对记录不完整');
    return b;
  }

  function 新会话消息(all,p){
    const base=new Set(p.基线消息);
    return all.filter(x=>x.conversationId===p.会话ID && !base.has(String(x.id)));
  }
  function 训练轮消息(fresh){
    const 先=fresh.findIndex(x=>x.role==='user');
    const 后=先<0?-1:fresh.findIndex((x,i)=>i>先 && x.role==='user');
    return 后<0?fresh:fresh.slice(0,后);
  }
  function 合法训练回复(p,a){
    if(!a?.id || a.role!=='assistant' || a.status!=='complete' || typeof a.content!=='string' || !a.content.includes('@@L '+p.令牌+' '))return false;
    const r=root.输出协议.解析(a.content);
    const 信号=r.学习[0];
    return !r.协议问题.length && 信号?.令牌===p.令牌 && root.宝可梦训练事务?.解析原招(信号.原招ID)===信号.原招ID;
  }
  function 待训练回复(p,cv,all){
    if(p?.方式!=='自由' || !p.训练 || p.会话ID!==cv)return null;
    const a=训练轮消息(新会话消息(all,p)).at(-1);
    return 合法训练回复(p,a)?String(a.id):null;
  }
  function 合法中心回复(p,a){
    if(!a?.id || a.role!=='assistant' || a.status!=='complete' || typeof a.content!=='string')return false;
    const r=root.输出协议.解析(a.content);
    return !r.协议问题.length && r.中心.length===1 && r.中心[0].令牌===p.令牌;
  }
  function 待中心回复(p,cv,all){
    if(p?.方式!=='自由' || !p.中心 || p.会话ID!==cv)return null;
    const a=训练轮消息(新会话消息(all,p)).at(-1);
    return 合法中心回复(p,a)?String(a.id):null;
  }
  function 合法用书回复(p,a){
    if(!a?.id || a.role!=='assistant' || a.status!=='complete' || typeof a.content!=='string' || !a.content.includes('@@W '+p.令牌+' '))return false;
    const r=root.输出协议.解析(a.content), v=r.用书[0];
    return !r.协议问题.length && v?.令牌===p.令牌 && p.用书.书ID们.includes(v.书ID);
  }
  function 待用书回复(p,cv,all){
    if(p?.方式!=='自由' || !p.用书?.可用 || p.会话ID!==cv)return null;
    const a=训练轮消息(新会话消息(all,p)).at(-1);
    return 合法用书回复(p,a)?String(a.id):null;
  }

  const 命名不明确=/不要|不许|别给|是否|能不能|可不可以|要不|如果|接着|然后|同时|再用|并用/;
  const 命名动作=/使用|施放|发动|出招|换上|极巨化|太晶化|\bmega\b|(?:并|再|顺便|随后)(?:用|打|攻|换|投|出招)/i;
  function 口语称呼(t){
    // 只接受明确呼名、第一人称命名和结束语气词，后续日常话须另起分句。
    const m=/^(?:(?:哈哈|嘿嘿)[，,]\s*)?([\p{L}\p{M}\p{N}]{1,60})[，,]\s*我还是叫你\s*([\p{L}\p{M}\p{N}]{1,24})吧(.*)$/u.exec(t);
    if(!m || /[?？\r\n；;"'“”「」『』]/.test(t) || 命名不明确.test(t) || 命名动作.test(t))return null;
    const [,对象,新值,其余]=m;
    if(/或|和|跟|与|及|吧|还是|又叫|也叫|再叫|不对|不是|不叫|不想|不如|别叫|算了/.test(新值))return null;
    if(!其余)return {好:true,对象,新值,正式:false};
    const 尾句=其余
      .replace(/^[，,]\s*这个名字(?:更|很|挺|比较)?适合你(?=[。！!]|$)/,'');
    if(尾句 && (!/^[。！!]/.test(尾句) || !尾句.slice(1).split(/[。！!]/).every(句=>
      /^(?:走[，,]\s*)?(?:我们)?(?:去|来|先)?(?:摘|采|捡|找|看看|逛|走走|吃|喝|休息)[\p{L}\p{M}\p{N}\s]*$/u.test(句.trim())
    )))return null;
    if(/起名|改名|昵称|叫你|叫它|叫他|换人|换下|下场|上场|投掷|攻击|对战|招式/.test(尾句))return null;
    return {好:true,对象,新值,正式:false};
  }

  function 识别文字(text){
    const t=String(text||'').trim().replace(/[。！!]$/,'');
    if(t==='取消本次命名')return {取消:true};
    const 口语=口语称呼(t);
    if(口语)return 口语;
    if(!/给.{1,60}(?:起名叫|改名(?:叫|为))|把.{1,60}的(?:正式)?昵称改(?:成|为)|清除.{1,60}的(?:正式)?昵称|以后(?:就)?叫你/.test(t)){
      return /(?:^|[，,])\s*我还是叫你/.test(t) ? fail('请明确单一命名与后续行动。原话已保留。') : null;
    }
    if(/[?？\r\n；;]/.test(t) || 命名不明确.test(t))return fail('请明确命名意图。原话已保留，未执行命名或其它动作。');
    const set=/^(?:给([^，,。；;]+?)(?:起名叫|改名叫|改名为)|把([^，,。；;]+?)的(正式昵称|昵称)改(?:成|为))\s*(.+)$/.exec(t);
    const direct=/^(?:那)?以后(?:就)?叫你\s*(.+?)(?:了)?$/.exec(t);
    const address=/^([^，,。；;]+)[，,]\s*(?:那)?以后(?:就)?叫你\s*(.+?)(?:了)?$/.exec(t);
    const clear=/^清除([^，,。；;]+?)的(正式昵称|昵称)$/.exec(t);
    if(clear)return {好:true,对象:clear[1].trim(),新值:null,正式:clear[2]==='正式昵称'};
    if(!set && !direct && !address)return fail('请使用明确的单一命名指令。原话已保留，未执行命名或其它动作。');
    let value=(set?set[4]:direct?direct[1]:address[2]).trim();
    const quoted=/^(?:"([^"]*)"|“([^”]*)”|「([^」]*)」|『([^』]*)』)$/.exec(value);
    if(quoted)value=quoted.slice(1).find(x=>x!==undefined);
    else if(/[，,。；;！!、"'“”「」『』]/.test(value) || 命名动作.test(value))return fail('原话同时含其它内容或名字边界不清。原话已保留，未执行命名或其它动作。');
    return {好:true,对象:(set?set[1]||set[2]:direct?'你':address[1]).trim(),新值:value,正式:!!(set&&set[3]==='正式昵称')};
  }

  function 名单(v,预填,遭遇,卡域){
    const array=(text,fallback)=>{const list=text?JSON.parse(text):copy(fallback);if(!Array.isArray(list))throw Error('正式队盒格式不完整');return list;};
    const 队=array(v.队伍_档,预填||[]), 盒=array(v.盒子_档,[]);
    const raw=v.战斗_态?JSON.parse(v.战斗_态):null;
    const s=raw && raw.我 && raw.敌 && !raw.结束?raw:null;
    const list=[];
    for(const [处,items] of [['队伍',队],['盒子',盒]])for(const [位,档] of items.entries()){
      if(!档 || typeof 档.个体ID!=='string' || !档.个体ID)continue;
      list.push({处,位,目标:{域:'己方',个体ID:档.个体ID},永久:true,档});
    }
    const e=s && s.程序遭遇;
    const matched=e && e.战斗ID===s.战斗ID && Array.isArray(遭遇)?遭遇.filter(x=>x.id===e.id && x.地区===e.地区):[];
    const 登=matched.length===1?matched[0]:null;
    if(登 && Array.isArray(登.敌方队)){
      const rows=Array.isArray(s.敌方队)?s.敌方队:[];
      rows.forEach((档,位)=>{
        if(!档?.个体ID || 登.敌方队.filter(d=>d.个体ID===档.个体ID).length!==1)return;
        list.push({处:'对手',位,目标:{域:'外部',主人ID:登.id,个体ID:档.个体ID},永久:true,档});
      });
    }
    return {队,盒,s,list,ctx:{卡域,登记:list.map(({处,位,...entry})=>entry)}};
  }

  function 选择(m,b,r,指向){
    let list=m.list;
    let label=r.对象;
    const seat=/^(队伍|盒子|对手)第([1-9][0-9]?)只$/.exec(label);
    if(seat){
      list=list.filter(x=>x.处===seat[1] && x.位===Number(seat[2])-1);
    }else if(label==='当前伙伴' || label==='上场伙伴'){
      list=list.filter(x=>x.处==='队伍' && m.s && m.s.我方队?.[m.s.我队号||0]?.个体ID===x.目标.个体ID);
    }else if(label==='当前对手' || label==='对手'){
      list=list.filter(x=>x.处==='对手' && m.s.敌方队?.[m.s.敌队号||0]?.个体ID===x.目标.个体ID);
    }else if(label==='你'){
      if(指向)list=list.filter(x=>same(x.目标,指向));
      else if(m.s)return fail('请指明对话对象，例如当前伙伴、当前对手或具体名字。');
    }else{
      const match=/^(己方|对手|盒子)\s+(.+)$/.exec(label);
      if(match){
        list=list.filter(x=>match[1]==='己方'?x.目标.域==='己方':x.处===match[1]);
        label=match[2];
      }
      const allowed={卡域:m.ctx.卡域,登记:list.map(({处,位,...entry})=>entry)};
      const result=root.宝可梦称呼.解析称呼(b.账,allowed,label);
      list=list.filter(x=>result.目标们.some(t=>same(t,x.目标)));
    }
    if(list.length!==1)return fail(list.length?'有多个同名个体，请指定昵称或位置，例如「队伍第2只」。':'未找到唯一的永久登记个体，请核对目标。');
    const subject=list[0], 外部=subject.目标.域==='外部';
    if(外部 && r.正式)return fail('未获得外部主人修改正式昵称的授权。可以记录你对该个体的称呼。');
    return {好:true,subject,字段:外部?'玩家称呼':'正式昵称'};
  }

  function 证据(m,b,subject){
    const p=root.宝可梦称呼.投影昵称(b.账,m.ctx,subject.目标);
    return JSON.stringify([m.s?.战斗ID||null,m.s?.我队号??null,m.s?.敌队号??null,subject.处,subject.位,subject.目标,subject.档.名,subject.档.原名,p.正式昵称,p.玩家称呼]);
  }
  function 自由名单(m,b,指向){
    const id=/^[\p{L}\p{N}][\p{L}\p{M}\p{N}_.:-]{0,95}$/u;
    return m.list.filter(x=>id.test(x.目标.个体ID) && !/^(?:battle-enemy-|wild-)/i.test(x.目标.个体ID) &&
      m.list.filter(y=>y.目标.个体ID===x.目标.个体ID).length===1).map(x=>{
      const p=root.宝可梦称呼.投影昵称(b.账,m.ctx,x.目标);
      return {目标:x.目标,位置:x.处+'第'+(x.位+1)+'只',物种:x.档.名,昵称:p.正式昵称,玩家称呼:p.玩家称呼,
        别名:[x.档.原名,...(Array.isArray(x.档.别名)?x.档.别名:[])].filter(n=>typeof n==='string' && n!==x.档.名),
        当前:x.处==='队伍' && m.s?.我方队?.[m.s.我队号||0]?.个体ID===x.目标.个体ID ||
          x.处==='对手' && m.s?.敌方队?.[m.s.敌队号||0]?.个体ID===x.目标.个体ID,
        资料所指:same(x.目标,指向),证据:证据(m,b,x)};
    });
  }
  function 名字段(entry,正式,玩家){
    entry.昵称=正式;
    if(玩家!==undefined)entry.玩家称呼=玩家;
  }
  function 场中投影(s,目标,正式,玩家){
    if(!s)return false;
    const ownSide=目标.域==='己方', side=ownSide?'我':'敌';
    const roster=s[ownSide?'我方队':'敌方队']||[];
    const row=roster.filter(x=>x?.个体ID===目标.个体ID);
    if(row.length>1)throw Error('战斗态出现重复个体身份');
    let 改=false;
    if(row.length){
      名字段(row[0],正式,玩家);改=true;
      const a=s[side], seat=roster[s[side+'队号']||0];
      if(a?.档 && seat?.个体ID===目标.个体ID){
        if(a.档.个体ID && a.档.个体ID!==目标.个体ID)throw Error('现役个体与队列不一致');
        名字段(a.档,正式,玩家);
      }
    }
    if(ownSide)for(const d of s.盒子||[])if(d?.个体ID===目标.个体ID){名字段(d,正式);改=true;}
    return 改;
  }
  function 重逢(v,live,遭遇,卡域){
    if(!live?.程序遭遇 || !v[键])return;
    const b=读取(v[键]);
    if(!b.账)return;
    const m=名单({...v,战斗_态:JSON.stringify({
      我:{名:live.我?.名},敌:{名:live.敌?.名},我方队:live.我方队,敌方队:live.敌方队,我队号:live.我队号,敌队号:live.敌队号,
      战斗ID:live.战斗ID,程序遭遇:live.程序遭遇,
    })},[],遭遇,卡域);
    for(const row of m.list)if(row.目标.域==='外部' && b.账.外部称呼.some(x=>same(x.目标,row.目标))){
      const p=root.宝可梦称呼.投影昵称(b.账,m.ctx,row.目标);
      场中投影(live,row.目标,p.正式昵称,p.玩家称呼);
    }
  }

  function 创建(D){
    let busy=false,未确认=null;
    const match=(a,b,keys)=>keys.every(k=>same(a[k],b[k]));
    const context=v=>名单(v,D.预填(),D.遭遇(),D.卡域());
    function required(v){
      if(!own(v,键))throw Error('当前卡缺少称呼账声明，请重新导出配套卡和前端');
      return 读取(v[键]);
    }
    async function publish(cv,v,patch,提示){
      if(await D.会话()!==cv)throw Error('会话改变，未提交旧命名');
      const now=await D.读();
      if(!match(now,patch,Object.keys(patch))){
        if(!match(now,v,resources))throw Error('队盒、战斗或称呼档已改变，请重新核对');
        if(await D.会话()!==cv)throw Error('会话改变，未提交旧命名');
        try{await D.写(patch);}catch(e){
          /* 写后回读自己失败 = 结果未确认，必须停在待核对；不能拿第二次读回冒充已保存。 */
          if(e && e.读回未确认)throw e;
          const reread=await D.读();
          if(await D.会话()!==cv || !match(reread,patch,Object.keys(patch)))throw e;
        }
      }
      const saved=await D.读();
      if(await D.会话()!==cv || !match(saved,patch,Object.keys(patch)))throw Error('保存尚未完整确认');
      await D.发布(saved,patch,提示,cv);
    }
    async function 核对中(cv,预期回复,类型){
      if(未确认){
        const q=未确认;
        if(q.cv!==cv)return {有待:true,因:'旧命名不属于当前会话'};
        await publish(cv,q.v,q.patch,q.tip);
        未确认=null;
        return {好:true,有待:false,已保存:true,消息ID:q.消息ID};
      }
      const v=await D.读();
      if(!own(v,键))return {有待:false};
      const b=读取(v[键]), p=b.待;
      if(!p)return {有待:false};
      const 自由=p.方式==='自由';
      const 训练=类型==='L', 用书=类型==='W', 中心=类型==='A', 战外=训练||用书||中心;
      if(自由 && !预期回复)return {有待:false};
      if(训练 && (!自由 || !p.训练 || !D.训练候选))return fail('没有本轮战外训练登记');
      if(用书 && (!自由 || !p.用书?.可用 || !D.用书候选))return fail('没有本轮战外学习书登记');
      if(中心 && (!自由 || !p.中心 || !D.中心候选))return fail('没有本轮中心服务登记');
      if(cv!==p.会话ID)return {有待:true,因:'旧命名不属于当前会话'};
      if(D.有战斗草稿() || v.战斗_回合草稿)return {有待:true,因:'有回合候选，命名尚未执行'};
      const active=await D.生成();
      if(!active || active.active!==false || active.conversationId!==cv)return {有待:true};
      const all=await D.消息(), newer=新会话消息(all,p);
      const fresh=战外?训练轮消息(newer):newer;
      const users=fresh.filter(x=>x.role==='user');
      let replies=fresh.filter(x=>x.role==='assistant' && x.status==='complete');
      // 宿主可能同时保留原回复和重生回复。非法原招没有占用原用户轮。
      if(训练 && replies.length>1 && 合法训练回复(p,fresh.at(-1)))replies=replies.filter(a=>合法训练回复(p,a));
      if(用书 && replies.length>1 && 合法用书回复(p,fresh.at(-1)))replies=replies.filter(a=>合法用书回复(p,a));
      if(中心 && replies.length>1 && 合法中心回复(p,fresh.at(-1)))replies=replies.filter(a=>合法中心回复(p,a));
      if(users.length!==1 || replies.length!==1 || fresh.at(-1)!==replies[0])return {有待:true};
      const u=users[0], a=replies[0];
      if(u.content!==p.原话 || fresh.indexOf(u)>fresh.indexOf(a))return fail('回复与本次用户消息不匹配');
      if(自由 && String(a.id)!==String(预期回复))return {有待:false};
      const 轮次=战外?await D.轮次(cv,u,a):null;
      if(战外?!轮次:!await D.关联(cv,u,a,all))return fail('回复与本次用户消息的宿主轮次不匹配');
      const r=root.输出协议.解析(a.content);
      if(自由 && !战外 && !r.称呼.length && !r.协议问题.some(x=>x.码==='Y'))return {有待:false};
      let before,after;
      try{
        if(中心){
          // 当前宿主用户消息可能没有原生历史变量。中心使用发送前已保存的程序基线，
          // 完整回复仍必须携带同一待核登记的原生快照，不以当前状态补历史。
          if(p.中心.基线版本!==1 || !p.中心.发送基线 || typeof p.中心.发送基线!=='object' || Array.isArray(p.中心.发送基线))return fail('缺少中心发送基线，未保存');
          before={...copy(p.中心.发送基线),[键]:v[键]};
          after=await D.快照(a.id);
        }else{
          // 用户消息无原生历史；发送登记与基线同写，完整助手历史仍必须证明该登记。
          const 基线=p.发送基线;
          if(基线?.版本!==1 || !基线.值 || typeof 基线.值!=='object' || Array.isArray(基线.值))return fail('缺少本次发送基线，未保存');
          before={...copy(基线.值),[键]:v[键]};
          after=await D.快照(a.id);
        }
      }
      catch(e){if(!战外)throw e;return {有待:true,因:'本次战外操作历史快照暂不可用'};}
      if(before?.[键]!==v[键] || after?.[键]!==v[键])return {有待:true,因:战外?'缺少本次战外操作快照，未保存':'缺少本次称呼快照，未保存'};
      if(战外){
        const signals=中心?r.中心:用书?r.用书:r.学习;
        const signal=!r.协议问题.length && !/\[宝可梦状态栏\]/.test(a.content) && signals.length===1 && signals[0];
        if(!signal || signal.令牌!==p.令牌){
          if(训练)return fail('训练进度未增加。AI 的训练回执无效，请在宿主重新生成本条回复。');
          return fail('缺少本轮合法完整'+类型+'，未保存');
        }
        const 核字段=中心?中心核字段:['队伍_档','盒子_档','战斗_态','战斗_回合草稿',用书?'宝可梦_学习书账':'宝可梦_学习账'];
        // 到达中心可在本轮合法更新剧情地点；回复快照与当前地点仍须一致。
        const 前字段=中心?核字段.filter(k=>k!=='剧情_所在'):核字段;
        if(!match(before,v,前字段) || !match(after,v,核字段))return fail(中心?'中心治疗对象或回复后档案已改变，未恢复':'训练对象或档案已改变，未计进度');
        if(中心){
          const proof={会话ID:cv,用户消息ID:String(u.id),回复消息ID:String(a.id),轮次};
          const result=D.中心候选(v,context(v),signal,proof,p.中心);
          if(!result.好)return result;
          if(result.重复)return {有待:false,消息ID:String(a.id)};
          const patch={...result.补,[键]:JSON.stringify({...b,待:null})};
          未确认={cv,v,patch:D.索引(patch,v),tip:result.话,消息ID:String(a.id)};
          return 核对中(cv);
        }
        const m=context(v), 记录=p.登记.filter(x=>x.目标?.域==='己方' && x.目标.个体ID===signal.个体ID);
        const 候=m.list.filter(x=>x.目标.域==='己方' && x.目标.个体ID===signal.个体ID);
        if(记录.length!==1 || 候.length!==1 || 证据(m,b,候[0])!==记录[0].证据)return fail('没有核实的唯一己方训练对象');
        const proof={会话ID:cv,用户消息ID:String(u.id),回复消息ID:String(a.id),轮次};
        const result=用书?D.用书候选(v,m,候[0],signal,proof,p.用书):D.训练候选(v,m,候[0],signal,proof,p.训练);
        if(!result.好)return result;
        if(result.重复)return {有待:false,消息ID:String(a.id)};
        const patch={...result.补,[键]:JSON.stringify({...b,待:null})};
        未确认={cv,v,patch:D.索引(patch,v),tip:result.话,消息ID:String(a.id)};
        return 核对中(cv);
      }
      if(!match(before,v,称呼核字段) || !match(after,v,称呼核字段))return fail('称呼对象或回复后档案已改变，未保存');
      const signal=r.协议问题.length===0 && !/\[宝可梦状态栏\]/.test(a.content) && r.称呼.length===1 && r.称呼[0];
      if(!signal || signal.令牌!==p.令牌 || (自由?!signal.个体ID:signal.个体ID || signal.新值!==p.新值)){
        return {有待:!自由,因:'AI未给出有效的本次称呼信号，未保存；可在宿主重新生成回复。'};
      }
      const 用户消息ID=String(u.id), 消息ID=String(a.id);
      if(自由 && signal.个体ID==='+')return {合队:{会话ID:cv,用户消息ID,令牌:p.令牌,新值:signal.新值},消息ID,入:r.入,离:r.离};
      const 记录=自由?p.登记.filter(x=>x.目标?.个体ID===signal.个体ID):[{目标:p.目标,证据:p.目标证据}];
      const m=context(v), 命中=记录.length===1?m.list.filter(x=>same(x.目标,记录[0].目标)):[];
      const subject=命中.length===1?命中[0]:null;
      if(!subject || 证据(m,b,subject)!==记录[0].证据)return {有待:!自由,因:'未核对到本次唯一登记个体，昵称未保存。'};
      const 目标=subject.目标, 字段=目标.域==='外部'?'玩家称呼':'正式昵称';
      if(!自由 && p.字段!==字段)return {有待:true,因:'本次命名权限已改变，昵称未保存。'};
      const result=root.宝可梦称呼.变更昵称(b.账,m.ctx,{会话ID:cv,用户消息ID,目标,字段,新值:signal.新值});
      if(!result.需写)return {有待:false,消息ID};
      const patch={[键]:JSON.stringify({版本:1,账:result.账,待:null})};
      if(result.队盒补丁){
        const name=result.队盒补丁.昵称;
        subject.档.昵称=name;
        const k=subject.处==='队伍'?'队伍_档':'盒子_档';
        patch[k]=JSON.stringify(k==='队伍_档'?m.队:m.盒);
        if(场中投影(m.s,目标,name))patch.战斗_态=JSON.stringify(m.s);
      }else if(result.有变化 && 目标.域==='外部'){
        const view=root.宝可梦称呼.投影昵称(result.账,m.ctx,目标);
        if(场中投影(m.s,目标,view.正式昵称,view.玩家称呼))patch.战斗_态=JSON.stringify(m.s);
      }
      const 新值=result.账.操作.at(-1).请求.新值;
      const tip=新值===null?'已清除所选个体的'+字段+'。':'已保存所选个体的'+字段+'「'+新值+'」。';
      未确认={cv,v,patch:D.索引(patch,v),tip,消息ID};
      return 核对中(cv);
    }
    async function exclusive(fn){
      if(busy)return fail('正在核对称呼，请稍候');
      busy=true;
      try{return await fn();}catch(e){return fail(e.message);}
      finally{busy=false;}
    }
    async function 开始(raw,cmd,指向){
      return exclusive(async()=>{
        const cv=await D.会话(), v=await D.读(), b=required(v);
        if(b.待 && b.待.方式!=='自由')return fail('已有一条命名待核对，请等待或输入「取消本次命名」');
        if(D.有战斗草稿() || v.战斗_回合草稿)return fail('请先完成待确认战斗。原话已保留，未执行命名或行动。');
        const m=context(v),选=选择(m,b,cmd,指向);
        if(!选.好)return 选;
        const 令牌='y_'+root.输出协议.尝试确认串(JSON.stringify([cv,raw,D.新序号()]));
        // 走正式账本验证名称及权限，预检候选永远不提交。
        const checked=root.宝可梦称呼.变更昵称(b.账,m.ctx,{会话ID:cv,用户消息ID:'prepare:'+令牌,目标:选.subject.目标,字段:选.字段,新值:cmd.新值});
        const value=checked.账.操作.at(-1).请求.新值;
        const ids=(await D.消息()).filter(x=>x.conversationId===cv).map(x=>String(x.id));
        const p={会话ID:cv,原话:raw,令牌,目标:选.subject.目标,字段:选.字段,新值:value,基线消息:ids,目标证据:证据(m,b,选.subject),发送基线:发送基线(v)};
        await publish(cv,v,{[键]:JSON.stringify({...b,待:p})},null);
        let receipt;
        try{receipt=await D.发送(cv,raw);}catch{ return {好:true,有待:true,因:'命名发送待核对，请勿重复发送'}; }
        if(receipt?.accepted===false){
          const now=await D.读();
          if(读取(now[键]).待?.令牌===p.令牌)await publish(cv,now,{[键]:JSON.stringify(b)},null);
          return fail('宿主未接受命名，原话已保留');
        }
        try{const result=await 核对中(cv);return {好:true,...result,有待:!result.已保存};}
        catch(e){return {好:true,有待:true,因:'本次命名保存待核对：'+e.message};}
      });
    }
    function 准备自由(cv,原话,指向,书操作ID){return exclusive(async()=>{
      if(未确认)return fail('上次称呼写回仍待核对');
      let v=await D.读();
      if(!own(v,键) || D.有战斗草稿() || v.战斗_回合草稿)return {好:true};
      let b=required(v);
      const 会话消息=(await D.消息()).filter(x=>x.conversationId===cv);
      // 页面收到完整回复后即可再发。先核对可能还没轮询消费的上一条训练。
      const 上次中心=待中心回复(b.待,cv,会话消息);
      if(上次中心){
        const 上次=await 核对中(cv,上次中心,'A');
        if(!上次.已保存)return fail(上次.因||'上次中心治疗仍待核对');
        v=await D.读();b=required(v);
      }
      const 上次训练=待训练回复(b.待,cv,会话消息);
      const 上次用书=待用书回复(b.待,cv,会话消息);
      if(上次训练 || 上次用书){
        const 上次=上次训练?await 核对中(cv,上次训练,'L'):await 核对中(cv,上次用书,'W');
        if(上次.有待)return fail(上次.因||'上次训练仍待核对');
        v=await D.读(); b=required(v);
        if(D.有战斗草稿() || v.战斗_回合草稿)return {好:true};
      }
      const 令牌='y_'+root.输出协议.尝试确认串(JSON.stringify([cv,原话,D.新序号()]));
      const 基线消息=会话消息.map(x=>String(x.id));
      const m=context(v), 待={方式:'自由',会话ID:cv,原话,令牌,基线消息,登记:自由名单(m,b,指向)};
      const 中心=D.中心准备?.(v,m,原话);if(中心)待.中心={...中心,基线版本:1,发送基线:copy(Object.fromEntries(中心核字段.filter(k=>own(v,k)).map(k=>[k,v[k]])))};
      let 训练, 学习问题;
      try{训练=D.训练准备?.(v,m,待.登记,原话,令牌,cv);}catch(e){学习问题=e.message;}
      if(训练)待.训练=训练.待;
      let 书;
      try{书=D.用书准备?.(v,m,原话,令牌,cv,书操作ID,基线消息);}catch(e){学习问题=e.message;}
      if(书操作ID && !书?.已登记发送)return fail(学习问题||'学习书待发送记录未保存');
      if(书)待.用书=书.待;
      // 训练/用书准备会登记账本，基线必须对应同一提交后的实际发送状态。
      待.发送基线=发送基线({...v,...训练?.patch,...书?.补});
      await publish(cv,v,{...训练?.patch,...书?.补,[键]:JSON.stringify({...b,待})},null);
      return {好:true,令牌,学习问题,书发送已登记:书?.已登记发送===true};
    });}
    function 作废自由(cv,令牌){return exclusive(async()=>{
      const v=await D.读(), b=required(v), p=b.待;
      if(p?.方式==='自由' && p.令牌===令牌 && p.会话ID===cv){
        const 训练补=p.训练?D.训练作废?.(v,令牌):null;
        const 书补=p.用书?D.用书作废?.(v,令牌,true):null;
        await publish(cv,v,{...训练补,...书补,[键]:JSON.stringify({...b,待:null})},null);
      }
      return {好:true};
    });}
    function 核对(预期回复,类型){return exclusive(async()=>核对中(await D.会话(),预期回复,类型));}
    function 取消(){return exclusive(async()=>{
      const cv=await D.会话();
      if(未确认)return fail('称呼写回待核对，请先核对保存结果。');
      const v=await D.读(),b=required(v);
      if(!b.待 || b.待.会话ID!==cv)return fail('没有可取消的本次命名');
      const 训练补=b.待.训练?D.训练作废?.(v,b.待.令牌):null;
      const 书补=b.待.用书?D.用书作废?.(v,b.待.令牌):null;
      await publish(cv,v,{...训练补,...书补,[键]:JSON.stringify({...b,待:null})},'已取消命名，原战斗状态未改变。');
      return {好:true};
    });}
    return {开始,准备自由,作废自由,核对,取消,忙:()=>busy,有待确认:cv=>!!未确认 && 未确认.cv===cv,清除确认:()=>{未确认=null;}};
  }
  function 并入新成员(v,补,环境,信号,新增){
    const b=读取(v[键]);
    if(!b.待 || b.待.方式!=='自由' || b.待.令牌!==信号.令牌 || b.待.会话ID!==信号.会话ID ||
      新增.length!==1 || !新增[0]?.个体ID || 信号.新值===null)throw Error('同一回复没有唯一可命名的新伙伴');
    const m=名单({...v,...补},环境.预填,环境.遭遇,环境.卡域);
    const 目标={域:'己方',个体ID:新增[0].个体ID};
    const result=root.宝可梦称呼.变更昵称(b.账,m.ctx,{会话ID:信号.会话ID,用户消息ID:信号.用户消息ID,目标,字段:'正式昵称',新值:信号.新值});
    if(!result.需写)throw Error('本次入队命名已经处理');
    const 新值=result.账.操作.at(-1).请求.新值;
    新增[0].昵称=新值;
    return {账:JSON.stringify({版本:1,账:result.账,待:null}),昵称:新值};
  }
  function 拆复合(text){
    const raw=String(text||'').trim();
    if(口语称呼(raw.replace(/[。！!]$/,'')))return null;
    const scan=raw.replace(/"[^"]*"|“[^”]*”|「[^」]*」|『[^』]*』/g,x=>' '.repeat(x.length));
    for(const m of scan.matchAll(/[，,；;]|(?:然后|接着|随后)|(?:并|再)(?=使用|用|施放|发动)/g)){
      const name=识别文字(raw.slice(0,m.index));
      if(!name?.好)continue;
      const action=raw.slice(m.index+m[0].length).trim().replace(/^(?:然后|接着|随后|再|并)\s*/,'');
      if(action)return 识别文字(action)?{歧义:true}:{命名:name,动作原话:action};
    }
    return null;
  }
  function 拟复合(v,环境,会话ID,原话,指向){
    const cmd=拆复合(原话);
    if(!cmd)return null;
    if(cmd.歧义)return fail('本句有多项命名，原话和行动已保留，未执行。');
    const b=读取(v[键]);
    if(b.待 && b.待.方式!=='自由')return fail('已有独立命名待核对，尚未执行任何动作。');
    const m=名单(v,环境.预填,环境.遭遇,环境.卡域);
    if(!m.s)return fail('没有正在进行的战斗，原命名和行动已保留。');
    const q=选择(m,b,cmd.命名,指向);
    if(!q.好)return q;
    const 目标=q.subject.目标, 新值=cmd.命名.新值;
    const 本地候选ID='name-action:'+root.输出协议.尝试确认串(JSON.stringify([会话ID,m.s.战斗ID,m.s.回合,目标,原话]));
    const req={会话ID,本地候选ID,目标,字段:q.字段,新值};
    const check=root.宝可梦称呼.变更昵称(b.账,m.ctx,req);
    if(!check.需写)throw Error('这一复合命名已经完成');
    const canonical=check.账.操作.at(-1).请求;
    return {好:true,计划:{请求:canonical,证据:证据(m,b,q.subject),战斗ID:m.s.战斗ID,回合:m.s.回合},动作原话:cmd.动作原话};
  }
  function 并入复合(原值,补丁,环境,计划){
    const b=读取(原值[键]), m0=名单(原值,环境.预填,环境.遭遇,环境.卡域);
    const req=计划.请求, subject=m0.list.find(x=>same(x.目标,req.目标));
    if((b.待 && b.待.方式!=='自由') || !subject || m0.s?.战斗ID!==计划.战斗ID || m0.s?.回合!==计划.回合 || 证据(m0,b,subject)!==计划.证据)throw Error('本次命名目标已变化，行动候选未提交');
    const result=root.宝可梦称呼.变更昵称(b.账,m0.ctx,req);
    if(!result.需写)throw Error('本次命名已经正式提交');
    const patch={...补丁,[键]:JSON.stringify({版本:1,账:result.账,待:null})};
    const s=JSON.parse(patch.战斗_态);
    if(result.队盒补丁){
      const name=result.队盒补丁.昵称;
      const k=subject.处==='队伍'?'队伍_档':'盒子_档';
      const formal=patch[k]||原值[k];
      const list=formal?JSON.parse(formal):copy(subject.处==='队伍'?m0.队:m0.盒);
      const hit=list.filter(d=>d?.个体ID===req.目标.个体ID);
      if(hit.length!==1)throw Error('候选中命名对象不唯一');
      hit[0].昵称=name;
      patch[k]=JSON.stringify(list);
      场中投影(s,req.目标,name);
    }else if(result.有变化 && req.目标.域==='外部'){
      const view=root.宝可梦称呼.投影昵称(result.账,m0.ctx,req.目标);
      场中投影(s,req.目标,view.正式昵称,view.玩家称呼);
    }
    patch.战斗_态=JSON.stringify(s);
    return {补:patch,事实:{个体ID:req.目标.个体ID,物种:subject.档.名,字段:req.字段,新值:req.新值,改变:result.有变化}};
  }
  root.宝可梦称呼事务=Object.freeze({键,读取,识别文字,创建,重逢,拆复合,拟复合,并入复合,并入新成员,待训练回复,待用书回复,待中心回复});
})(typeof window!=='undefined'?window:globalThis);
