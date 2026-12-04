/* 个体招式使用账：模式/开关由本场快照决定，威力与使用事实各只有一个入口。 */
(function(根){
  'use strict';
  function 熟练倍(次数,开,每级=.02){
    if(!开)return 1;
    if(!Number.isInteger(次数)||!Number.isFinite(次数))次数=0;
    else 次数=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,次数));
    if(!Number.isFinite(每级))每级=.02;
    每级=Math.min(.2,Math.max(0,每级));
    return 1+Math.min(.2,Math.floor(次数/10)*每级);
  }
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function 键(v){if(typeof v!=='string'||!v||v!==v.trim()||['__proto__','prototype','constructor'].includes(v))throw Error('熟练度缺少有效稳定身份');return v;}
  function 开启(态){return !!(态&&态.选项&&态.选项.模式==='pokemon'&&态.选项.mod配置&&态.选项.mod配置.开启&&态.选项.mod配置.开启.mod_move_mastery===true);}
  function 账(原){const out={};if(原==null)return out;if(typeof 原!=='object'||Array.isArray(原))throw Error('招式熟练账格式错误');Object.keys(原).forEach(k=>{键(k);if(!Number.isSafeInteger(原[k])||原[k]<0)throw Error('招式熟练次数必须是非负安全整数');out[k]=原[k];});return out;}
  function 校验个体(d){
    键(d&&d.个体ID);账(d.招式熟练账);
    const ids={},names={};(d.招式||[]).forEach(m=>{
      if(!m||m.内置||m.id==='mv_struggle')return;
      const id=键(m.原招ID||m.id),name=String(m.原招||m.原招名||m.名||'');
      if(own(names,name)&&names[name]!==id)throw Error('熟练度原招重名存在歧义，请使用唯一招式身份');names[name]=id;
      const identity=JSON.stringify([name,m.元素,m.类型]),temp=!!m.原招ID;
      if(temp&&!(m.衍生||[]).some(x=>x==='Z招式'||x==='极巨招式'))throw Error('熟练度原招ID只用于明确临时招式');
      function sorted(v){if(Array.isArray(v))return v.map(sorted);if(v&&typeof v==='object'){const o={};Object.keys(v).sort().forEach(k=>o[k]=sorted(v[k]));return o;}return v;}
      const signature=JSON.stringify(sorted(m));
      const seen=own(ids,id)?ids[id]:null;
      if(seen&&seen.identity!==identity)throw Error('熟练度招式ID冲突');
      if(!temp&&seen&&seen.baseSignature!=null&&seen.baseSignature!==signature)throw Error('熟练度招式ID冲突');
      ids[id]={identity,baseSignature:temp?(seen&&seen.baseSignature):signature};
    });
  }
  function 校验(态,盒){
    if(!开启(态))return;
    const ids={};['我方队','敌方队'].forEach(k=>(态[k]||[]).forEach(d=>{校验个体(d);const id=键(d.个体ID);if(own(ids,id))throw Error('熟练度个体ID冲突');ids[id]=true;}));
    (盒||[]).forEach(d=>{校验个体(d);const id=键(d.个体ID);if(own(ids,id))throw Error('熟练度队盒个体ID冲突');ids[id]=true;});
  }
  function 记录(态,侧,招,PP前,PP后,事){
    if(!开启(态)||!(PP前>PP后)||!招||招.内置||事.挣扎)return;
    const u=态[侧],d=u&&u.档,id=键(d&&d.个体ID),move=键(招.原招ID||招.id),book=账(d.招式熟练账),before=own(book,move)?book[move]:0;
    事.熟练使用={个体ID:id,招式ID:move,使用前:before,PP前:PP前,PP后:PP后};
    book[move]=Math.min(Number.MAX_SAFE_INTEGER,before+1);d.招式熟练账=book;
    const roster=态[侧==='我'?'我方队':'敌方队']||[],target=roster.filter(x=>x&&x.个体ID===id);
    if(target.length!==1)throw Error('熟练度个体不在唯一战队位置');target[0].招式熟练账=账(book);
  }
  function 改招(态,招,事,变化){
    if(!开启(态)||!事.熟练使用||!招||招.内置||事.挣扎||!['物理','特殊'].includes(招.类型)||!(Number(招.威力)>0))return 招;
    if(变化&&(变化.固定!=null||变化.必杀))return 招;
    const excluded=['固定伤害','固定伤害值','真实伤害','真伤','反击','一击必杀'];
    if((招.效果||[]).some(e=>excluded.includes(String(e&&e.类型||''))))return 招;
    const config=态.选项.mod配置,p=config.参数&&config.参数.mod_move_mastery,ratio=熟练倍(事.熟练使用.使用前,true,p&&p.每级);
    return ratio===1?招:Object.assign({},招,{威力:Number(招.威力)*ratio});
  }
  根.宝可梦熟练={熟练倍:熟练倍,开启:开启,账:账,校验:校验,记录:记录,改招:改招};
  if(typeof module!=='undefined'&&module.exports)module.exports=根.宝可梦熟练;
})(typeof window!=='undefined'?window:globalThis);
