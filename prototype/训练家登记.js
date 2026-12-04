/* 训练家永久身份域：仅规范/冻结候选，不读SDK、不保存、不按名字首项合并。 */
(function (根) {
  'use strict';
  function 错(s) { throw new Error('训练家登记：' + s); }
  function 对象(x, keys) {
    if (!x || Object.prototype.toString.call(x) !== '[object Object]') 错('必须是普通数据对象');
    var p = Object.getPrototypeOf(x), ctor = p && Object.getOwnPropertyDescriptor(p, 'constructor');
    if (p && (Object.getPrototypeOf(p)!==null || !ctor || typeof ctor.value !== 'function' || Function.prototype.toString.call(ctor.value) !== Function.prototype.toString.call(Object))) 错('拒绝自定义原型');
    Reflect.ownKeys(x).forEach(function(k) { var d = Object.getOwnPropertyDescriptor(x,k); if (typeof k !== 'string' || !d.enumerable || !('value' in d) || keys.indexOf(k) < 0) 错('未知或非数据字段'); });
  }
  function 文本(x, name, max) { if (typeof x !== 'string' || !x || x !== x.trim() || x.length > (max || 160) || /[\u0000-\u001f\u007f]/.test(x)) 错(name + '无效'); return x; }
  function 数组(x, name) {
    if (!Array.isArray(x)) 错(name + '必须是数组');
    if (Reflect.ownKeys(x).length !== x.length+1) 错(name + '不允许稀疏或附加字段');
    var out=[];
    for (var i=0;i<x.length;i++) { var d=Object.getOwnPropertyDescriptor(x,String(i)); if (!d || !('value' in d)) 错(name+'不允许访问器');out.push(d.value); }
    return out;
  }
  function 冻(x) { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.keys(x).forEach(function(k){冻(x[k]);}); Object.freeze(x); } return x; }
  function 抄(x) { return JSON.parse(JSON.stringify(x)); }
  function 成长() { var m=根.训练家成长; if (!m || typeof m.规范 !== 'function') 错('成长模块未加载'); return m; }
  function 卡域(x) { var 域=文本(x,'卡域');if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(域))错('卡域必须是程序稳定ID');return 域; }
  function 规范配置(x) {
    对象(x,['域','玩家','官方赛事NPC默认八阶','成长规则']);
    var 域=卡域(x.域);
    var 玩家=成长().规范(x.玩家); if (玩家.id !== 'player') 错('玩家ID由程序固定为player');
    if (typeof x.官方赛事NPC默认八阶 !== 'boolean') 错('赛事默认开关必须明确');
    return 冻({域:域,玩家:玩家,官方赛事NPC默认八阶:x.官方赛事NPC默认八阶,成长规则:成长().规范规则(x.成长规则)});
  }
  function 声明(x) {
    对象(x,['名','等级','能力']);
    var 名=文本(x.名,'姓名',80); if (名==='我方') 错('我方是保留引用');
    var r=成长().规范({id:'claim',等级:x.等级,能力:x.能力});
    return {名:名,等级:r.等级,能力:r.能力.slice()};
  }
  function 解声明(x) {
    对象(x,['名','境','能力','标识']);
    var 名=文本(x.名,'声明姓名',80),境=文本(x.境,'声明境界',20),能=文本(x.能力,'声明能力',100),m=成长();
    if(typeof m.境界们!=='function'||typeof m.能力们!=='function')错('成长字典未加载');
    var level=/^[1-8]$/.test(境)?Number(境):m.境界们().indexOf(境)+1;
    if(level<1)错('境界必须是已登记的1—8阶称呼');
    var abilities=能==='无'?[]:能.split(/[,，、]/).map(function(n){var a=m.能力们().find(function(a){return a.id===n||a.名===n;});if(!a)错('出生能力未登记：'+n);return a.id;});
    var r=m.规范({id:'claim',等级:level,能力:abilities});
    var out={名:名,等级:r.等级,能力:r.能力};if(x.标识!=null){var id=文本(x.标识,'声明标识',80);if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))错('声明标识无效');out.标识=id;}return 冻(out);
  }
  function 人物(x) {
    对象(x,['名','别名','来源键','训练家','职业','首登']);
    var 名=文本(x.名,'姓名',80); if (名==='我方') 错('我方是保留引用');
    var 别名=数组(x.别名,'别名').map(function(n){return 文本(n,'别名',80);});
    if (new Set(别名).size!==别名.length || 别名.indexOf(名)>=0 || 别名.indexOf('我方')>=0) 错('别名重复或占用保留引用');
    var 来源键=数组(x.来源键,'来源键').map(function(n){return 文本(n,'来源键',500);});
    if (!来源键.length || new Set(来源键).size!==来源键.length) 错('来源键缺失或重复');
    var r=成长().规范(x.训练家); if (r.id==='player') 错('人物不能占用玩家ID');
    var 职业=x.职业===''?'':文本(x.职业,'职业',80),首登=null;
    if (x.首登!==null) { 对象(x.首登,['会话ID','消息ID','声明']); 首登={会话ID:文本(x.首登.会话ID,'首登会话'),消息ID:文本(x.首登.消息ID,'首登消息'),声明:声明(x.首登.声明)}; }
    return {名:名,别名:别名,来源键:来源键,训练家:r,职业:职业,首登:首登};
  }
  function 规范账(x, 域) {
    对象(x,['版本','域','玩家','人物']); if (x.版本!==1) 错('账版本无效');
    var realm=卡域(x.域); if (域!=null && realm!==域) 错('存档不属于当前卡域');
    var 玩家=成长().规范(x.玩家); if (玩家.id!=='player') 错('玩家ID无效');
    var 人们=数组(x.人物,'人物').map(人物), ids=new Set(['player']),sources=new Set();
    人们.forEach(function(p){if(ids.has(p.训练家.id))错('人物ID重复');ids.add(p.训练家.id);p.来源键.forEach(function(s){if(sources.has(s))错('来源实体绑定重复');sources.add(s);});});
    return 冻({版本:1,域:realm,玩家:玩家,人物:人们});
  }
  function 初始(配置) { var c=规范配置(配置); return 规范账({版本:1,域:c.域,玩家:c.玩家,人物:[]},c.域); }
  function 读(x,配置) {
    var c=规范配置(配置); if (x==='') return 初始(c);
    if (typeof x==='string') { try{x=JSON.parse(x);}catch(e){错('存档不是合法JSON');} }
    return 规范账(x,c.域);
  }
  function 写(x) { return JSON.stringify(规范账(x)); }
  function 引用(x,ref) {
    var 账=规范账(x);对象(ref,['id','名','来源键']);
    if (!Object.keys(ref).length) 错('缺少人物引用');
    var id=ref.id==null?'':文本(ref.id,'引用ID'),名=ref.名==null?'':文本(ref.名,'引用姓名',80),来源=ref.来源键==null?'':文本(ref.来源键,'引用来源',500);
    if (id==='player' || 名==='我方') {if((id&&id!=='player')||(名&&名!=='我方')||来源)错('玩家引用冲突');return 冻({id:'player',玩家:true,训练家:账.玩家,名:'我方'});}
    var all=账.人物.filter(function(p){return (!id||p.训练家.id===id)&&(!名||p.名===名||p.别名.indexOf(名)>=0)&&(!来源||p.来源键.indexOf(来源)>=0);});
    if (!all.length) 错('人物尚未登记或引用不一致'); if (all.length!==1) 错('同名人物有歧义，请先确认来源实体');
    return 冻({id:all[0].训练家.id,玩家:false,训练家:all[0].训练家,名:all[0].名});
  }
  function 更新(x,ref,claim) {
    var 账=规范账(x),r=引用(账,ref);对象(claim,['等级','能力']);
    var 升=成长().升级(r.训练家,{id:r.id,等级:claim.等级,能力:claim.能力}),next=抄(账);
    if(r.玩家)next.玩家=升.记录;else next.人物.find(function(p){return p.训练家.id===r.id;}).训练家=升.记录;
    return 冻({账:规范账(next),训练家:升.记录,变化:升.变化,首次:false});
  }
  function 首登(x,claim,ctx) {
    var 账=规范账(x),c=声明(claim);对象(ctx,['id','会话ID','消息ID']);
    var 会话ID=文本(ctx.会话ID,'来源会话'),消息ID=文本(ctx.消息ID,'来源消息'),key='message:'+会话ID+':'+消息ID;
    var old=账.人物.find(function(p){return p.来源键.indexOf(key)>=0;});
    if(old){if(!old.首登||JSON.stringify(old.首登.声明)!==JSON.stringify(c))错('同一首登消息内容冲突');return 冻({账:账,训练家:old.训练家,变化:false,首次:false});}
    // 首登按真实消息来源创建实体；同名不是同一身份的证据。
    var r=成长().规范({id:ctx.id,等级:c.等级,能力:c.能力}); if(r.id==='player'||账.人物.some(function(p){return p.训练家.id===r.id;}))错('分配ID冲突');
    var next=抄(账);next.人物.push({名:c.名,别名:[],来源键:[key],训练家:r,职业:'',首登:{会话ID:会话ID,消息ID:消息ID,声明:c}});
    return 冻({账:规范账(next),训练家:r,变化:true,首次:true});
  }
  function 登记来源(x,source,配置) {
    var 账=规范账(x),cfg=规范配置(配置); if(账.域!==cfg.域)错('来源不属于当前卡域');
    对象(source,['id','名','别名','来源键','等级','能力','职业','分类']);
    if(source.分类!=null&&['官方赛事','原著','作者'].indexOf(source.分类)<0)错('来源分类无效');
    var sourceKey=文本(source.来源键,'来源实体',500),old=账.人物.filter(function(p){return p.来源键.indexOf(sourceKey)>=0;});
    if(old.length){
      if(source.id!==old[0].训练家.id)错('来源实体不能改绑另一ID');
      var changed=抄(账),person=changed.人物.find(function(p){return p.训练家.id===source.id;}),newName=文本(source.名,'来源姓名',80);
      var aliases=数组(source.别名||[],'来源别名').map(function(n){return 文本(n,'别名',80);});
      if(newName!==person.名)aliases.push(person.名);
      person.名=newName;person.别名=Array.from(new Set(person.别名.concat(aliases))).filter(function(n){return n!==newName;});
      if(source.职业!=null)person.职业=source.职业;
      var normalized=规范账(changed);
      return 冻({账:normalized,训练家:old[0].训练家,变化:JSON.stringify(normalized)!==JSON.stringify(账),首次:false});
    }
    var level=source.等级;
    if(level==null && source.分类==='官方赛事' && cfg.官方赛事NPC默认八阶)level=8;
    var r=成长().规范({id:source.id,等级:level,能力:source.能力==null?[]:source.能力});
    var same=账.人物.find(function(p){return p.训练家.id===r.id;}),next=抄(账);
    if(same){
      if(same.名!==source.名&&same.别名.indexOf(source.名)<0)错('canonical实体名尚未显式绑定');
      next.人物.find(function(p){return p.训练家.id===r.id;}).来源键.push(sourceKey);
    }else next.人物.push({名:source.名,别名:source.别名||[],来源键:[sourceKey],训练家:r,职业:source.职业||'',首登:null});
    return 冻({账:规范账(next),训练家:same?same.训练家:r,变化:true,首次:!same});
  }
  function 消息ID(配置,ctx) {
    var src=配置.域+'|'+文本(ctx.会话ID,'来源会话')+'|'+文本(ctx.消息ID,'来源消息'),a=2166136261,b=5381;
    for(var i=0;i<src.length;i++){a=Math.imul(a^src.charCodeAt(i),16777619)>>>0;b=(Math.imul(b,33)^src.charCodeAt(i))>>>0;}
    return 'npc-'+a.toString(16)+'-'+b.toString(16);
  }
  function 准备消息(x,配置,input,ctx) {
    对象(input,['开','升级','来源','野生','等级开启','能力开启']);对象(ctx,['会话ID','消息ID']);
    if(typeof input.等级开启!=='boolean'||typeof input.能力开启!=='boolean')错('训练家开关必须明确');
    if(!input.等级开启&&!input.能力开启)return 冻({变化:false,对战:{等级开启:false,能力开启:false},身份:null});
    var cfg=规范配置(配置),账=读(x,cfg),原=写(账),升级们=数组(input.升级||[],'升级声明');
    if(升级们.length>1)错('一次只确认一项训练家登记或升级');
    function claim(d){
      var c=解声明(d);
      if(c.标识||c.名==='我方'){
        var ref={id:c.标识||'player',名:c.名};
        return 更新(账,ref,{等级:c.等级,能力:c.能力});
      }
      return 首登(账,{名:c.名,等级:c.等级,能力:c.能力},{id:消息ID(cfg,ctx),会话ID:ctx.会话ID,消息ID:ctx.消息ID});
    }
    升级们.forEach(function(d){账=claim(d).账;});
    var 开=input.开,敌=null;
    if(开){
      if(input.野生===true){if(开.敌训 && 开.敌训!=='野生' || 开.敌训标识 || 开.敌训境 || 开.敌训能)错('已登记野生遭遇不能声明训练家');}
      else if(input.来源){var rr=登记来源(账,input.来源,cfg);账=rr.账;敌=引用(账,{id:rr.训练家.id});if(开.敌训标识&&开.敌训标识!==敌.id)错('训练家来源与声明标识冲突');if(开.敌训&&开.敌训!==敌.名)错('训练家来源与声明姓名冲突');}
      else if(开.敌训==='野生'){if(input.野生===false||开.敌训标识||开.敌训境||开.敌训能)错('野生与训练家声明冲突');}
      else if(开.敌训境 || 开.敌训能){
        if(!开.敌训||!开.敌训境||!开.敌训能)错('首登必须同时有敌训/敌训境/敌训能');
        var d={名:开.敌训,境:开.敌训境,能力:开.敌训能};if(开.敌训标识)d.标识=开.敌训标识;
        var cr=claim(d);账=cr.账;敌=引用(账,{id:cr.训练家.id});
      }else if(开.敌训标识||开.敌训){var ref={};if(开.敌训标识)ref.id=开.敌训标识;if(开.敌训)ref.名=开.敌训;敌=引用(账,ref);}
      else 错('训练家身份待登记：K需明确敌训=野生，或引用/登记对方训练家');
    }
    return 冻({账:账,变化:写(账)!==原,对战:开?{我方:账.玩家,敌方:敌?敌.训练家:null,等级开启:input.等级开启,能力开启:input.能力开启,成长规则:cfg.成长规则}:null,身份:开?{我方:{id:'player',名:'我方'},敌方:敌?{id:敌.id,名:敌.名}:null}:null});
  }
  根.训练家登记=Object.freeze({规范配置:规范配置,规范账:规范账,初始:初始,读:读,写:写,引用:引用,更新:更新,首登:首登,登记来源:登记来源,解声明:解声明,准备消息:准备消息});
})(typeof window!=='undefined'?window:globalThis);
