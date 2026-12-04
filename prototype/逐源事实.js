/* 纯模块原始来源 _diag/T114-逐源记录草稿/来源事实.mjs sha256 96c7033bbcee1e6cc38c6a523e234a8a4eedc29d742ca23b38df0ae924080c5e；仅剥ESM导出后原函数内联 */
(function(根){
const fields=new Set(['actionID','sourceID','targetID','sourceKind','sourceKey','sequence','hpBefore','hpAfter','maxHP','substituteAbsorbed','shieldAbsorbed','reasonCodes','ko','hit']);
const kinds=new Set(['move','move-additional','status','weather','recoil','reflection','held-item','ability','true-damage','environment']);
  function fail(message){throw new TypeError(message)}
  function dataObject(x){if(!x||typeof x!=='object'||Array.isArray(x))fail('record须数据对象');const p=Object.getPrototypeOf(x);if(p!==Object.prototype&&p!==null)fail('record须普通数据对象');for(const k of Reflect.ownKeys(x)){const d=Object.getOwnPropertyDescriptor(x,k);if(typeof k!=='string'||!fields.has(k)||!d.enumerable||!('value'in d))fail('未知字段或非数据字段');}}
  function id(x,k){if(typeof x!=='string'||!x.trim()||x.trim()!==x||/[\u0000-\u001f\u007f]/.test(x))fail(k+'须非空标识');return x}
  function integer(x,k,min=0){if(!Number.isFinite(x)||!Number.isInteger(x)||x<min)fail(k+'须有限非负整数');return x}
/** 只记录调用方已完成的实际扣血，不推断公式、原因、比例或随机数。 */
  function 规范来源(record){dataObject(record);const out={};for(const k of ['actionID','sourceID','targetID','sourceKey'])out[k]=id(record[k],k);if(!kinds.has(record.sourceKind))fail('非法sourceKind');out.sourceKind=record.sourceKind;out.sequence=integer(record.sequence,'sequence');out.hpBefore=integer(record.hpBefore,'hpBefore');out.hpAfter=integer(record.hpAfter,'hpAfter');out.maxHP=integer(record.maxHP,'maxHP',1);if(out.hpAfter>out.hpBefore||out.hpBefore>out.maxHP)fail('HP顺序非法或包含回复');out.substituteAbsorbed=integer(record.substituteAbsorbed===undefined?0:record.substituteAbsorbed,'substituteAbsorbed');out.shieldAbsorbed=integer(record.shieldAbsorbed===undefined?0:record.shieldAbsorbed,'shieldAbsorbed');const codes=record.reasonCodes===undefined?[]:record.reasonCodes;if(!Array.isArray(codes)||codes.some(x=>typeof x!=='string'))fail('reasonCodes须字符串数组');out.reasonCodes=codes.slice();if(typeof record.ko!=='boolean'||record.ko!==(out.hpAfter===0))fail('ko必须吻合实际HP');out.ko=record.ko;if(!['hit','miss','immune','protected'].includes(record.hit))fail('非法hit');out.hit=record.hit;out.actualHPDamage=out.hpBefore-out.hpAfter;if(out.hit!=='hit'&&out.actualHPDamage!==0)fail('未中/免疫/保护不得扣本体');return out;}
  function sameSource(a,b){return ['actionID','sourceKind','sourceKey','sourceID','targetID'].every(k=>a[k]===b[k]);}
/** 返回按sequence排列的来源组。records保留全部原段；不跨缺号、HP断裂及两击间的演出断点拼接。 */
  function 汇集本轮(records,断点){if(!Array.isArray(records))fail('records须数组');const sorted=records.map(规范来源).sort((a,b)=>a.sequence-b.sequence);for(let i=1;i<sorted.length;i++)if(sorted[i].sequence===sorted[i-1].sequence)fail('本轮sequence冲突');const groups=[];for(const r of sorted){const g=groups[groups.length-1],last=g?.records[g.records.length-1];if(g&&!断点?.has(r.sequence)&&sameSource(last,r)&&r.sequence===last.sequence+1&&last.hpAfter===r.hpBefore&&last.maxHP===r.maxHP){g.records.push(r);g.段数++;g.hpAfter=r.hpAfter;g.actualHPDamage+=r.actualHPDamage;g.substituteAbsorbed+=r.substituteAbsorbed;g.shieldAbsorbed+=r.shieldAbsorbed;g.ko=r.ko;g.endSequence=r.sequence;}else groups.push({actionID:r.actionID,sourceID:r.sourceID,targetID:r.targetID,sourceKind:r.sourceKind,sourceKey:r.sourceKey,sequence:r.sequence,endSequence:r.sequence,hpBefore:r.hpBefore,hpAfter:r.hpAfter,maxHP:r.maxHP,actualHPDamage:r.actualHPDamage,substituteAbsorbed:r.substituteAbsorbed,shieldAbsorbed:r.shieldAbsorbed,ko:r.ko,段数:1,records:[r]});}return groups;}

  function 个体(u){return u && u.档 && u.档.个体ID || u && u.个体ID || '';}
  function 记(态,事,源,目,kind,key,before,extra){
  if(!态 || !态.选项 || 态.选项.模式!=='pokemon' || !目)return;
  extra=extra || {};var sid=typeof 源==='string'?源:个体(源),tid=个体(目);
  if(before===0 && 目.当前生命===0 && !(extra.substituteAbsorbed>0) && !(extra.shieldAbsorbed>0))return;
  if(!sid || !tid){(态.来源记录诊断 || (态.来源记录诊断=[])).push({sourceKind:kind,sourceKey:key,reason:'missing-stable-individual-id'});return;}
  var r={actionID:事 && 事.来源动作ID || String(态.战斗ID)+':'+态.回合+':tail',sourceID:sid,targetID:tid,sourceKind:kind,sourceKey:key,sequence:(态.来源序号 || 0),hpBefore:before,hpAfter:目.当前生命,maxHP:目.最大生命,substituteAbsorbed:extra.substituteAbsorbed || 0,shieldAbsorbed:extra.shieldAbsorbed || 0,reasonCodes:extra.reasonCodes || [],ko:目.当前生命===0,hit:extra.hit || 'hit'};
  try{var valid=规范来源(r);态.来源序号=r.sequence+1;(态.本轮伤害来源 || (态.本轮伤害来源=[])).push(valid);if(事)(事.伤害来源 || (事.伤害来源=[])).push(valid);return valid;}catch(e){(态.来源记录诊断 || (态.来源记录诊断=[])).push({sourceKind:kind,sourceKey:key,reason:e.message});}
}
  function 修补保命(态,目){if(!态 || !态.选项 || 态.选项.模式!=='pokemon')return;var id=个体(目),a=态.本轮伤害来源 || [];for(var i=a.length-1;i>=0;i--){var r=a[i];if(r.targetID===id && r.hpBefore>0 && r.hpAfter===0 && 目.当前生命===1){r.hpAfter=1;r.actualHPDamage=r.hpBefore-1;r.ko=false;r.reasonCodes=r.reasonCodes.concat(['survival-adjustment']);return;}}}
  function 汇集记录(a,断点){return 汇集本轮(a.map(function(x){var r=Object.assign({},x);delete r.actualHPDamage;return r;}),断点);}
  function 结果(r){if(!r || !r.态 || !r.态.选项 || r.态.选项.模式!=='pokemon')return r;var errors=r.态.来源记录诊断 || [];r.事实有效=errors.length===0;if(errors.length){r.不可提交=true;r.拒绝='伤害来源事实校验失败，本候选不得提交';r.事实错误=errors.map(function(x){return Object.assign({},x);});}return r;}
根.逐源事实={规范来源:规范来源,汇集本轮:汇集记录,记:记,修补保命:修补保命,结果:结果};
if(typeof module!=='undefined' && module.exports)module.exports=根.逐源事实;
})(typeof window!=='undefined'?window:globalThis);
