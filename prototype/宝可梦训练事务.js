/* 战外训练只产生候选，宿主消息与写回确认由自由对话事务负责。 */
(function (根) {
  'use strict';
  const 键='宝可梦_学习账', 版本=1;
  const own=(x,k)=>Object.hasOwn(x,k);
  const copy=x=>JSON.parse(JSON.stringify(x));
  const 字=x=>typeof x==='string'?x.normalize('NFC').trim().toLowerCase():'';
  const 单行=x=>String(x||'').replace(/[\r\n@%<>\u2028\u2029]/g,' ').trim();
  const 招式ID=/^mv_[a-z0-9]{1,78}$/;
  const 拒=因=>({好:false,因});
  let 缓存;

  function 目录(){
    const D=根.宝可梦数据, 学习=根.宝可梦学习;
    if(!D || !学习)throw Error('缺少宝可梦学习资格目录');
    if(缓存?.列===D.招式 && 缓存.图鉴===D.图鉴)return 缓存;
    const 招=new Map(), 名=new Map();
    for(const x of D.招式||[]){
      if(!x?.id || 学习.评估(null,x.id).原招ID!==x.id)continue;
      招.set(x.id,x);
      for(const n of new Set([x.名,x.原名,...(Array.isArray(x.别名)?x.别名:[])].map(字).filter(Boolean))){
        if(!名.has(n))名.set(n,[]);
        名.get(n).push(x.id);
      }
    }
    缓存={列:D.招式,图鉴:D.图鉴,招,名};
    return 缓存;
  }
  function 解析原招(x){
    const d=目录();
    if(typeof x==='string'){
      if(d.招.has(x))return x;
      const ids=d.名.get(字(x));
      return ids?.length===1?ids[0]:null;
    }
    if(!x || x.原招ID || x.原招 || x.原招名 || x.临时复制 || x.复制PP键 || x.内置 || x.防御)return null;
    return x.id?(d.招.has(x.id)?x.id:null):解析原招(x.名);
  }
  function 物种ID(档){
    const xs=目录().图鉴||[];
    const ID=档.图鉴?.id || 档.物种ID, 原名=字(档.原名);
    const hit=xs.filter(x=>ID?x.id===ID:原名?字(x.原名)===原名:字(x.名)===字(档.名));
    if(hit.length!==1 || (原名 && 字(hit[0].原名)!==原名))return null;
    if(字(档.名) && 字(档.名)!==字(hit[0].名)){
      const 名录=根.宝可梦数据.查图鉴(档.名);
      if(名录 && 名录.id!==hit[0].id)return null;
    }
    return hit[0].id;
  }
  function 个体学习(档){
    const b=档.学习??{版本,备用原招ID:[],进度:{}};
    if(b.版本!==版本 || !Array.isArray(b.备用原招ID) || b.备用原招ID.some(x=>typeof x!=='string' || !招式ID.test(x)) ||
       !b.进度 || typeof b.进度!=='object' || Array.isArray(b.进度) || Object.keys(b.进度).some(id=>!招式ID.test(id)))throw Error('伙伴学习存档格式异常');
    const 已上场=(Array.isArray(档.招式)?档.招式:[]).map(解析原招).filter(Boolean);
    return {版本,备用原招ID:[...new Set(b.备用原招ID.concat(已上场))],进度:copy(b.进度)};
  }
  function 读取(text){
    const b=text===''?{版本,回执:[],最近:null}:JSON.parse(text);
    if(!b || b.版本!==版本 || !Array.isArray(b.回执) || !own(b,'最近'))throw Error('训练账格式异常');
    return b;
  }
  function 进度要求(p){
    const 要求=p && 根.宝可梦学习.训练要求(p.总次数,p.已用书);
    if(!要求 || p.规则版本!==版本 || typeof p.越种!=='boolean' || typeof p.已用书!=='boolean' || !Number.isSafeInteger(p.已练) || p.已练<(p.已用书?0:1) || p.已练>要求)
      throw Error('训练冻结进度格式异常');
    return 要求;
  }
  function 评估个体(档,id,越种学习,学习){
    const 旧=学习.进度[id], 评估=根.宝可梦学习.评估(物种ID(档),id,{越种学习});
    if(学习.备用原招ID.includes(id))return {可训练:false,原因:'该招已经学会'};
    if(旧?.越种 && !越种学习)return {可训练:false,原因:'越种学习未开启'};
    if(!评估.可训练)return 评估;
    return {...评估,所需次数:旧?进度要求(旧):评估.所需次数,已练:旧?.已练??0};
  }
  function 练习体感(结果){
    if(结果.可训练)return 结果.越种?'或许能学，但需要很长时间':'';
    if(结果.原因==='越种学习未开启')return '完全抓不住这个动作的要领';
    if(结果.原因==='该招已经学会')return '已经熟悉这个动作';
    return '眼下还看不出能不能掌握';
  }
  function 训练投影(档,越种学习){
    const 学习=个体学习(档), d=目录();
    const 已会=学习.备用原招ID.filter(id=>d.招.has(id)).map(id=>({id,名:d.招.get(id).名}));
    const 进度=Object.entries(学习.进度).filter(([id])=>!学习.备用原招ID.includes(id)).map(([id,p])=>({
      id,名:d.招.get(id)?.名||id,已练:p.已练,所需次数:进度要求(p),暂停:p.越种 && !越种学习
    }));
    return {已会,进度};
  }
  function 入池(档,原招ID){
    if(!目录().招.has(原招ID))throw Error('领悟招式缺少唯一的原招ID');
    const 学习=个体学习(档);
    if(!学习.备用原招ID.includes(原招ID))学习.备用原招ID.push(原招ID);
    return {...档,学习};
  }
  function 配置槽(档,id,位){
    const 学习=个体学习(档), d=目录(), 招=d.招.get(id);
    const 上限=根.单位档案.宝可梦招槽上限('我');
    const 槽=(Array.isArray(档.招式)?档.招式:[]).slice(0,上限);
    if(!Number.isInteger(位) || 位 < -1 || 位>=槽.length)return 拒('请选择合法的招式槽');
    if(id===null && 槽.length<=1)return 拒('至少保留一个上场招式');
    if(id!==null && (!招 || !学习.备用原招ID.includes(id)))return 拒('招式未在已会备用池');
    const 旧位=id===null?-1:槽.findIndex(x=>解析原招(x)===id);
    if(位===-1 && (!招 || 槽.length>=上限 || 旧位!==-1))return 拒('无法添加该招式，请选择现有槽位');
    if(旧位===位 && 旧位>=0)return 拒('该招式已在此槽位');
    const 旧招=位<0?null:槽[位], 招式PP={...(档.招式PP||{})};
    if(id===null)槽.splice(位,1);
    else if(位===-1)槽.push(copy(招));
    else if(旧位>=0){槽[位]=槽[旧位];槽[旧位]=旧招;}
    else 槽[位]=copy(招);
    const pp键=x=>typeof x==='string'?d.招.get(解析原招(x))?.名||x:x?.原招名||x?.名;
    const 旧PP键=pp键(旧招);
    if(旧PP键 && !槽.some(x=>pp键(x)===旧PP键))delete 招式PP[旧PP键];
    if(招 && !own(招式PP,招.名) && Number(招.PP)>0)招式PP[招.名]={当前:招.PP,最大:招.PP};
    return {好:true,档:{...档,学习,招式:槽,招式PP},演出:招?'已配置「'+招.名+'」。':'已卸下招式，仍保存在备用池。'};
  }

  function 准备(v,名单,登记,原话,令牌,越种学习,会话ID){
    if(!own(v,键) || 名单.s || v.战斗_回合草稿)return null;
    const b=读取(v[键]), text=字(原话), d=目录();
    const 注册=登记.filter(x=>x.目标.域==='己方');
    const 档们=new Map(名单.list.filter(x=>x.目标.域==='己方').map(x=>[x.目标.个体ID,x.档]));
    const 最近=b.回执.findLast(x=>x.会话ID===会话ID && 档们.has(x.个体ID) && d.招.has(x.原招ID) && (x.类型==='进度' || x.类型==='学会'));
    const 名中=注册.filter(x=>[x.物种,x.昵称,x.位置,x.目标.个体ID].concat(x.别名||[]).some(n=>字(n) && text.includes(字(n))));
    const 命招=[];
    for(const [名,ids] of d.名)if(名.length>=2 && text.includes(名))命招.push({名,ids});
    命招.sort((a,b)=>b.名.length-a.名.length);
    const 承接=/再(?:来|练|试)(?:一)?(?:次|遍|轮|回)|接着|继续|重来|刚才|方才|照旧|上(?:一)?(?:招|次|遍|轮)/.test(text);
    const 确指再来一次=/[「『《“"']再来一次[」』》”"']|(?:名为|叫作|招式|学习|训练|掌握|把)\s*再来一次|再来一次(?:这|一)(?:个)?招/.test(text);
    const 提及=[...new Set(命招.flatMap(x=>x.ids))].filter(id=>id!=='mv_encore' || !承接 || 确指再来一次).slice(0,3);
    for(const m of text.matchAll(/\bmv_[a-z0-9]{1,78}\b/g))if(d.招.has(m[0]) && !提及.includes(m[0]))提及.unshift(m[0]);
    const 专注=注册.filter(x=>x.资料所指);
    const 进行中=学习=>Object.keys(学习?.进度||{}).filter(id=>!学习.备用原招ID?.includes(id));
    const 有进度=注册.filter(x=>进行中(档们.get(x.目标.个体ID)?.学习).length);
    const 最近对象=注册.find(x=>x.目标.个体ID===最近?.个体ID);
    const 涉训=!!(提及.length || 专注.length || (承接 && (最近对象 || 有进度.length)) || /练|学|掌握|琢磨|演练/.test(text));
    const 优先=[...new Set([最近对象,...有进度,...注册].filter(Boolean))];
    const 对象=!涉训?[]:名中.length?优先.filter(x=>名中.includes(x)):专注.length?专注:优先;
    const 参考=[];
    let 单一回执;
    for(const x of 对象.slice(0,2)){
      const 档=档们.get(x.目标.个体ID);
      if(!档)continue;
      const 学习=个体学习(档);
      const 续练=[...(x===最近对象?[最近.原招ID]:[]),...进行中(学习)];
      const ids=提及.length?提及:[...new Set(续练)];
      const 招们=ids.slice(0,3-参考.reduce((n,r)=>n+r.招们.length,0)).map(id=>{
        const r=评估个体(档,id,越种学习,学习);
        if(对象.length===1 && ids.length===1 && r.可训练){
          const 回执='@@L '+令牌+' '+档.个体ID+' '+id+'@@';
          if(!根.输出协议.协议诊断('练习完成。\n'+回执).length)单一回执=回执;
        }
        const 体感=练习体感(r), 进度=r.可训练?r.已练+'/'+r.所需次数:'';
        return [d.招.get(id)?.名||id,id,[进度,体感].filter(Boolean).join('，')];
      });
      参考.push({个体ID:档.个体ID,名:单行(x.昵称||x.物种),位置:x.位置,招们});
    }
    const 待={版本,越种学习,参考}, patch={};
    if(单一回执)待.单一回执=单一回执;
    if(b.最近 && !b.最近.反馈令牌){
      待.反馈=b.最近.演出||b.最近.话;
      b.最近.反馈令牌=令牌;
      patch[键]=JSON.stringify(b);
    }
    return {待,patch};
  }
  function 作废(v,令牌){
    if(!own(v,键))return {};
    const b=读取(v[键]);
    if(b.最近?.反馈令牌!==令牌)return {};
    b.最近.反馈令牌=null;
    return {[键]:JSON.stringify(b)};
  }
  function 候选(v,名单,subject,signal,证明,待,越种学习){
    if(!own(v,键) || !待 || 待.版本!==版本 || 待.越种学习!==越种学习 || 名单.s || v.战斗_回合草稿)
      return 拒('只在本次登记的战外训练中记录进度');
    if(!subject || subject.目标.域!=='己方' || !证明.轮次)return 拒('没有核实的己方训练对象或宿主轮次');
    const {会话ID,用户消息ID,回复消息ID,轮次}=证明, {个体ID,原招ID}=signal;
    const 招=目录().招.get(原招ID);
    if(!招)return 拒('本次训练信号没有可登记的原招');
    const b=读取(v[键]);
    if(b.回执.some(r=>r.会话ID===会话ID && r.个体ID===个体ID && (r.用户消息ID===用户消息ID || r.轮次===轮次)))
      return {好:true,重复:true};
    const 档=subject.档, 学习=个体学习(档);
    const 结果=评估个体(档,原招ID,越种学习,学习);
    const 名=单行(档.昵称||档.名), 招名=单行(招.名);
    let 话=名+'的「'+招名+'」未计进度。'+(结果.原因||'资料待核')+'。';
    let 演出=名+'试「'+招名+'」时，'+练习体感(结果)+'。';
    let 类型='受阻';
    const patch={};
    if(结果.可训练){
      const 项=学习.进度[原招ID] || {规则版本:版本,物种ID:物种ID(档),资格:结果.资格,越种:结果.越种,总次数:结果.总次数,已用书:false,已练:0};
      项.已练+=1;
      学习.进度[原招ID]=项;
      const 要求=进度要求(项), 毕业=根.宝可梦学习.已学会(项.已练,项.总次数,项.已用书);
      if(毕业)学习.备用原招ID.push(原招ID);
      类型=毕业?'学会':'进度';
      话=毕业?名+'已学会「'+招名+'」，已加入备用池。':名+'的「'+招名+'」有效练习一次（'+项.已练+'/'+要求+'）。';
      演出=毕业?名+'已学会「'+招名+'」，已能做完整个动作。':话;
      const 队中=subject.处==='队伍', 列=(队中?名单.队:名单.盒).slice();
      列[subject.位]={...档,学习};
      patch[队中?'队伍_档':'盒子_档']=JSON.stringify(列);
    }
    b.回执.push({会话ID,用户消息ID,回复消息ID,轮次,个体ID,原招ID,类型});
    b.最近={话,演出,反馈令牌:null};
    patch[键]=JSON.stringify(b);
    return {好:true,补:patch,话};
  }
  根.宝可梦训练事务=Object.freeze({键,读取,解析原招,入池,配置槽,训练投影,准备,作废,候选});
})(typeof window!=='undefined'?window:globalThis);
