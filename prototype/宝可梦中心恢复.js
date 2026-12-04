/* 中心服务的纯计算层。资格、会话、完整回复与保存由调用事务核对。 */
(function(root){
  'use strict';
  const copy=x=>JSON.parse(JSON.stringify(x));
  const id=x=>typeof x==='string' && x.trim()===x && x.length>0 && x.length<=128;
  const object=x=>x && typeof x==='object' && !Array.isArray(x);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const normal=new Set(['中毒','剧毒','灼伤','灼烧','麻痹','睡眠','冰冻','冰封']);
  function 计算(o){
    try{
      if(!o || o.模式!=='pokemon' || o.战外!==true)throw Error('中心恢复仅用于宝可梦战外');
      if(!Array.isArray(o.队伍) || !o.队伍.length || o.队伍.length>6 || o.队伍.some(u=>!object(u)||!id(u.个体ID)) || new Set(o.队伍.map(u=>u.个体ID)).size!==o.队伍.length)throw Error('队伍个体身份不完整或重复');
      const ids=o.目标ID们;
      if(!Array.isArray(ids)||!ids.length||ids.length>6||ids.some(x=>!id(x)||!o.队伍.some(u=>u.个体ID===x))||new Set(ids).size!==ids.length||!id(o.操作ID))throw Error('中心恢复对象或操作ID无效');
      const b=o.账==null?{版本:1,记录:[]}:o.账;
      if(!object(b)||b.版本!==1||!Array.isArray(b.记录)||b.记录.length>64||b.记录.some(r=>!object(r)||!id(r.操作ID)||!Array.isArray(r.目标ID们)||!r.目标ID们.length||r.目标ID们.some(x=>!id(x))||new Set(r.目标ID们).size!==r.目标ID们.length)||new Set(b.记录.map(r=>r.操作ID)).size!==b.记录.length)throw Error('中心恢复账无法核对');
      const old=b.记录.find(r=>r.操作ID===o.操作ID);
      if(old){if(!same([...old.目标ID们].sort(),[...ids].sort()))throw Error('同一操作不能更换对象');return {好:true,重复:true,队伍:copy(o.队伍),账:copy(b),事实:[]};}
      const team=copy(o.队伍),facts=[];
      for(const u of team){
        if(!ids.includes(u.个体ID))continue;
        const max=u.最大生命??o.上限?.[u.个体ID],hp=u.当前生命??max;
        if(!Number.isInteger(max)||max<1||!Number.isInteger(hp)||hp<0||hp>max)throw Error('伙伴生命无法核对');
        const removed=[],pp=[];
        if(Object.hasOwn(u,'状态')){
          if(!Array.isArray(u.状态)||u.状态.some(x=>typeof x!=='string'&&!object(x)))throw Error('伙伴状态无法核对');
          u.状态=u.状态.filter(x=>{
            const raw=String(typeof x==='string'?x:x.状态??x.名??'');
            const table=o.状态表 || root.状态?.表?.() || {};
            const def=root.状态?.找?table[root.状态.找(table,raw)]:null;
            const name=String(def?.名 || raw).replace(/^st_/,'');
            if(normal.has(name)&&x?.可解!==false&&def?.可解!==false){removed.push(copy(x));return false;}return true;
          });
        }
        if(Object.hasOwn(u,'招式PP')){
          if(!object(u.招式PP))throw Error('伙伴PP无法核对');
          for(const [name,p] of Object.entries(u.招式PP)){
            if(!object(p)||!Number.isInteger(p.最大)||p.最大<1||!Number.isInteger(p.当前)||p.当前<0||p.当前>p.最大)throw Error('伙伴PP无法核对');
            pp.push({招式:name,前:p.当前,后:p.最大});p.当前=p.最大;
          }
        }
        u.当前生命=max;u.最大生命=max;u.倒下=false;
        facts.push({目标ID:u.个体ID,名:u.昵称||u.名||u.个体ID,前:hp,后:max,解除状态:removed,回复PP:pp});
      }
      return {好:true,队伍:team,账:{版本:1,记录:copy(b.记录).slice(-63).concat({操作ID:o.操作ID,目标ID们:ids.slice()})},事实:facts};
    }catch(e){return {好:false,因:e.message};}
  }
  const 键='宝可梦_中心恢复';
  function 准备(v,m,原话){
    if(m.s || v.战斗_回合草稿 || !Object.hasOwn(v,键) || !m.队?.length)return null;
    const place=String(v.剧情_所在||'');
    if(!/宝可梦中心|精灵中心|乔伊/.test(原话) && !(/宝可梦中心|精灵中心/.test(place)&&/治疗|恢复|接回/.test(原话)))return null;
    return {版本:1,队伍证据:JSON.stringify(m.队),地点:place,登记:m.队.map(u=>({个体ID:u.个体ID,名:u.昵称||u.名}))};
  }
  function 候选(v,m,signal,proof,p,上限){
    if(!p || p.版本!==1 || m.s || v.战斗_回合草稿 || signal.服务!=='center' ||
      !Object.hasOwn(v,键) || p.队伍证据!==JSON.stringify(m.队))return {好:false,因:'中心治疗基线或服务登记已改变'};
    const ids=signal.个体ID==='team'?p.登记.map(x=>x.个体ID):[signal.个体ID];
    if(ids.some(id=>!p.登记.some(x=>x.个体ID===id)))return {好:false,因:'不是本次中心登记的队员'};
    let ledger;try{ledger=v[键]?JSON.parse(v[键]):null;}catch(e){return {好:false,因:'中心恢复账无法读取'};}
    const operation='center-'+root.输出协议.尝试确认串(JSON.stringify([proof.会话ID,proof.用户消息ID,proof.轮次]));
    const r=计算({模式:'pokemon',战外:true,队伍:m.队,目标ID们:ids,操作ID:operation,账:ledger,上限});
    if(!r.好 || r.重复)return r;
    r.账.最近事实={会话ID:proof.会话ID,回复消息ID:proof.回复消息ID,事实:r.事实};
    return {好:true,补:{队伍_档:JSON.stringify(r.队伍),[键]:JSON.stringify(r.账)},话:'中心治疗已保存：'+r.事实.map(x=>x.名).join('、')+'的体力与招式次数已恢复。'};
  }
  root.宝可梦中心恢复=Object.freeze({键,计算,准备,候选});
})(typeof window!=='undefined'?window:globalThis);
