import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import parser from "../vendor/babel-parser/index.cjs";
import {图适配} from '../galgame前端项目/tools/图适配.mjs';
import {普通同行变量名,普通同行变量ID,同行声明归本程序,可声明普通同行} from '../lib-player-profile.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const clone=v=>JSON.parse(JSON.stringify(v)),hash=s=>createHash('sha256').update(s).digest('hex');
const sandbox={};sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(root,'prototype/普通剧情桥.js'),'utf8'),sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'prototype/engine.js'),'utf8'),sandbox);
const bridge=sandbox.普通剧情桥;
export const 正式发放消息前缀=bridge.发放消息前缀;
export const 战斗映射结果=bridge.战斗映射结果;
const 发放提示根=bridge.发放提示根;
/* T29 纯普通：模型可见提示与变量声明复用真实判据和剧情语义，
   不另写第二套名单 / 堆叠 / 战斗判断。 */
vm.runInContext(fs.readFileSync(path.join(root,'prototype/战斗模组判据.js'),'utf8'),sandbox,{filename:'战斗模组判据.js'});
vm.runInContext(fs.readFileSync(path.join(root,'prototype/剧情事件.js'),'utf8'),sandbox,{filename:'剧情事件.js'});
const 战斗判据=sandbox.战斗模组判据, 剧情语义=sandbox.剧情事件;
let 剧情所有权;
function 取剧情所有权(){
 if(剧情所有权===undefined){
  vm.runInContext(fs.readFileSync(path.join(root,'prototype/数据装配.js'),'utf8'),sandbox);
  const [禁止模型写入]=sandbox.数据装配.程序变量规则().split('AI 只按');
  剧情所有权=禁止模型写入+'由前端在玩家选择后保存，演出以已保存的剧情事实为准。';
 }
 return 剧情所有权;
}
export function 运行源码(g,card,短程同行){
 bridge.校验(g);
 const 源JSON=值=>JSON.stringify(值).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
 return [
  'window.__普通剧情凭据声明=true;window.__普通剧情凭据身份='+源JSON(普通剧情凭据身份(card))+';',
  'window.__普通剧情图='+源JSON(g)+';',
  短程同行?.length ? 'window.__普通短程同行 = '+源JSON(短程同行)+';' : '',
  fs.readFileSync(path.join(root,'galgame前端项目/页面/引擎.js'),'utf8'),
  'window.__普通剧情条件=window.引擎;',
  fs.readFileSync(path.join(root,'prototype/普通剧情桥.js'),'utf8'),
 ].filter(Boolean).join('\n').replace(/<\/script/gi,'<\\/script');
}
const fail=t=>{throw Error('普通剧情配置：'+t);};
export function 读取作者原图(file){if(!fs.existsSync(file))return null;let raw;try{raw=JSON.parse(fs.readFileSync(file,'utf8'));}catch{fail('作者storymap JSON损坏');}return raw;}
export function 读取作者剧情图(file){return 取配置(读取作者原图(file));}
/* ============================================================
   普通卡节点战斗配置（2026-11-25）
   ------------------------------------------------------------
   作者只写最小字段，运行时由普通剧情桥调用正式战斗页开战/结算。
   有登记引用时阵容/等级/特性只取登记数据；非空旧字段明确拒绝，空占位兼容。
   这里只做规整与静态校验，不建立战斗态、不算胜负、不碰 GIH。
   ============================================================ */
const 战斗允许字段=['启用','必触发','敌人','等级','特性','上场','敌队','对手登记ID','训练家ID','结果变量','结果映射','关闭变量','关闭结果','兼容AI开战'];
const 战斗保留变量=new Set(['当前节点','剧情_所在','剧情_选项提交凭据','剧情_战斗绑定','剧情_战斗回执',发放提示根]);
const 战斗变量名=名=>typeof 名==='string'&&/^[^\s/<>]{1,160}$/.test(名)&&名.trim()===名;
const 战斗对象=x=>x&&typeof x==='object'&&!Array.isArray(x);
const 战斗安全ID=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x)&&['__proto__','prototype','constructor'].indexOf(x)<0;
function 战斗文本(x,位置,允许空=false){if(typeof x!=='string'||x.length>500||(!允许空&&!x.trim()))fail(位置+'必须是不超过 500 字的普通文本');return x.trim();}
function 规整战斗配置(原,节点){
 if(原==null)return null;
 const 标题=节点&&节点.标题?节点.标题:节点&&节点.id?节点.id:'节点';
 if(!战斗对象(原))fail('「'+标题+'」的战斗配置必须是对象');
 const 未知=Object.keys(原).filter(k=>!战斗允许字段.includes(k));
 if(未知.length)fail('「'+标题+'」的战斗配置有未知字段：'+未知.join('、'));
 if(typeof 原.启用!=='boolean')fail('「'+标题+'」的战斗配置必须显式写 启用:true/false');
 if(原.启用===false)return {启用:false};
 if(原.对手登记ID!=null&&!战斗安全ID(原.对手登记ID))fail('「'+标题+'」的战斗对手登记ID无效');
 if(原.训练家ID!=null&&!战斗安全ID(原.训练家ID))fail('「'+标题+'」的战斗训练家ID无效');
 const 有登记引用=!!(原.对手登记ID||原.训练家ID);
 if(有登记引用&&原.敌队!=null)fail('「'+标题+'」有对手登记ID/训练家ID时不要再写敌队，阵容由登记数据提供');
 const 敌人们=原.敌人==null||原.敌人===''?[]:(Array.isArray(原.敌人)?原.敌人:[原.敌人]);
 if(!有登记引用&&!敌人们.length)fail('「'+标题+'」的战斗敌人必须是 1～80 字的名字');
 if(敌人们.length&&敌人们.some(x=>typeof x!=='string'||!x.trim()||x.length>80))fail('「'+标题+'」的战斗敌人必须是 1～80 字的名字');
 const 等级们=原.等级==null||原.等级===''?[]:(Array.isArray(原.等级)?原.等级:[原.等级]);
 if(等级们.some(x=>!Number.isFinite(Number(x))||Number(x)<1||Number(x)>9999||!Number.isInteger(Number(x))))fail('「'+标题+'」的战斗等级必须是 1～9999 的整数');
 if(敌人们.length&&等级们.length>1&&敌人们.length!==等级们.length)fail('「'+标题+'」的战斗等级数组必须与敌人数量一致');
 const 特性=原.特性==null||原.特性===''?'':战斗文本(原.特性,'「'+标题+'」的战斗特性');
 /* 登记引用决定整队；非空旧字段会被忽略，明确拒绝，空占位仍兼容。 */
 if(有登记引用){
   const 冲突=[];
   if(敌人们.length)冲突.push('敌人');
   if(等级们.length)冲突.push('等级');
   if(特性)冲突.push('特性');
   if(冲突.length)fail('「'+标题+'」有对手登记ID/训练家ID时，'+冲突.join('、')+'不会生效；请删除这些字段，阵容/等级/特性以登记数据为准');
 }
 if(原.敌队!=null){
   if(!Array.isArray(原.敌队)||!原.敌队.length)fail('「'+标题+'」的战斗敌队必须是非空数组');
   for(const x of 原.敌队){
     if(!战斗对象(x)||Object.keys(x).some(k=>!['名','等级','特性','特性槽','野生'].includes(k)))fail('「'+标题+'」的战斗敌队条目无效');
     战斗文本(x.名,'「'+标题+'」的战斗敌队名字');
     if(x.等级!=null&&(!Number.isFinite(Number(x.等级))||Number(x.等级)<1||Number(x.等级)>9999||!Number.isInteger(Number(x.等级))))fail('「'+标题+'」的战斗敌队等级无效');
     if(x.特性!=null)战斗文本(x.特性,'「'+标题+'」的战斗敌队特性',true);
     if(x.特性槽!=null&&(!Number.isInteger(Number(x.特性槽))||Number(x.特性槽)<0))fail('「'+标题+'」的战斗敌队特性槽无效');
     if(x.野生!=null&&typeof x.野生!=='boolean')fail('「'+标题+'」的战斗敌队野生标记无效');
   }
 }
 const 结果变量=原.结果变量==null||原.结果变量===''?('战斗_'+String(节点&&节点.id||'节点').replace(/[^A-Za-z0-9_-]/g,'_')+'_结果'):原.结果变量;
 if(!战斗变量名(结果变量))fail('「'+标题+'」的战斗结果变量名无效');
 if(战斗保留变量.has(结果变量))fail('「'+标题+'」的战斗结果变量不能使用剧情程序保留名');
 if(节点&&String(节点.类型||'').includes('支线')&&结果变量==='战斗_结果')fail('「'+标题+'」是支线战斗，必须使用独立结果变量；不能共用主线 战斗_结果');
 let 结果映射=null;
 if(原.结果映射!=null){
   if(!战斗对象(原.结果映射))fail('「'+标题+'」的战斗结果映射必须是对象');
   结果映射={};
    for(const [k,v] of Object.entries(原.结果映射)){
      if(!k.trim()||k.length>80)fail('「'+标题+'」的战斗结果映射键必须是 1～80 字文本');
      if(typeof v!=='string'||!v.trim()||v.length>80)fail('「'+标题+'」的战斗结果映射值必须是 1～80 字文本');
      结果映射[k]=v.trim();
    }
 }
 let 关闭变量=null;
 if(原.关闭变量!=null&&原.关闭变量!==''){
   关闭变量=原.关闭变量;
   if(!战斗变量名(关闭变量))fail('「'+标题+'」的战斗关闭变量名无效');
   if(战斗保留变量.has(关闭变量))fail('「'+标题+'」的战斗关闭变量不能使用剧情程序保留名');
   if(关闭变量===结果变量)fail('「'+标题+'」的战斗关闭变量不能与结果变量同名');
 }
 let 关闭结果=['胜','败','退'];
 if(原.关闭结果!=null){
   const 列=Array.isArray(原.关闭结果)?原.关闭结果:[原.关闭结果];
   if(!列.length||列.some(x=>typeof x!=='string'||!x.trim()||x.length>80))fail('「'+标题+'」的战斗关闭结果必须是文本数组');
   关闭结果=[...new Set(列.map(x=>x.trim()))];
 }
  return {
    启用:true,
    必触发:原.必触发!==false,
    ...(敌人们.length?{敌人:敌人们.map(x=>x.trim())}:{}),
    ...(等级们.length?{等级:等级们.length===1?Number(等级们[0]):等级们.map(Number)}:{}),
     ...(特性?{特性}:{}),
    ...(原.上场!=null&&原.上场!==''?{上场:战斗文本(原.上场,'「'+标题+'」的战斗上场')}:{}),
    ...(原.敌队!=null?{敌队:clone(原.敌队)}:{}),
    ...(原.对手登记ID?{对手登记ID:原.对手登记ID}:{}),
    ...(原.训练家ID?{训练家ID:原.训练家ID}:{}),
    结果变量,
   ...(结果映射&&Object.keys(结果映射).length?{结果映射}:{}),
   ...(关闭变量?{关闭变量}:{}),
   关闭结果,
   兼容AI开战:原.兼容AI开战!==false
 };
}
function 战斗节点(g){
 const 出=[];
 for(const n of Array.isArray(g?.节点)?g.节点:[]){
   if(!n)continue;
   const 战斗=规整战斗配置(n.战斗,n);
   if(战斗&&战斗.启用!==false)出.push({节点:n,战斗});
 }
 return 出;
}
function 节点宝可梦交接(原, 节点ID, 标题) {
 const J=原?.宝可梦加入,G=原?.宝可梦奖励,档=['低','较低','中','较高','顶级'];
 const 对象=x=>x && typeof x==='object'&&!Array.isArray(x);
 const 等级=x=>x===undefined||档.includes(x);
 if(J!==undefined&&(!对象(J)||Object.keys(J).some(k=>!['种类','候选','完成节点','IV档','EV档'].includes(k))||!['领取','赠予','收服'].includes(J.种类)||
   J.候选!==undefined&&(!Array.isArray(J.候选)||J.候选.some(v=>typeof v!=='string'||!v.trim())||new Set(J.候选).size!==J.候选.length)||
   J.完成节点!==undefined&&(typeof J.完成节点!=='string'||J.完成节点===原.id||!节点ID.has(J.完成节点))||
   !等级(J.IV档)||!等级(J.EV档)))fail('「'+标题+'」的宝可梦交接设置无法导出，请检查五档、候选和完成节点');
 if(G!==undefined&&(!对象(G)||Object.keys(G).some(k=>!['物品','数量'].includes(k))||typeof G.物品!=='string'||!G.物品.trim()||
   !Number.isSafeInteger(G.数量)||G.数量<1))fail('「'+标题+'」的宝可梦指定物品或数量无效');
 return {...(J?{宝可梦加入:clone(J)}:{}),...(G?{宝可梦奖励:clone(G)}:{})};
}
function 节点宝可梦提示(n) {
 const J=n.宝可梦加入,G=n.宝可梦奖励,行=[];
 if(J)行.push('【本场景的伙伴交接】类型：'+J.种类+'。按实际剧情确认完成后发伙伴回执。'+
   (J.候选?.length?'候选仅限 '+J.候选.join('、')+'。':'')+
   (J.IV档?'新个体的个体值按「'+J.IV档+'」生成。':'')+(J.EV档?'新个体的努力值按「'+J.EV档+'」生成。':''));
 if(G)行.push('【本场景的物品交接】实际交到玩家手里才报物品回执。登记物品 ID '+G.物品+'，数量 '+G.数量+'。');
 return 行.join('\n');
}
export function 取配置(raw){
 if(!raw||raw.普通剧情桥==null)return null;
 if(typeof raw.普通剧情桥!=='object'||typeof raw.普通剧情桥.启用!=='boolean')fail('普通剧情桥需显式布尔启用配置');
 if(!raw.普通剧情桥.启用)return null;
 if(raw.模式==='galgame')return null;
 if(raw.模式!=='normal')fail('本阶段仅支持普通模式');
 if(!Array.isArray(raw.节点)||!Array.isArray(raw.连线))fail('作者导图必须包含节点和连线');
 for(const n of raw.节点||[]){if(n.关系影响!=null&&(!Array.isArray(n.关系影响)||n.关系影响.length))fail('本片段不支持关系数值影响');if(n.变量触发?.length)fail('本片段不支持额外变量触发动作');}
 const 选择线=raw.连线.filter(l=>!(l && !l.选项 && l.事件ID===l.从 && l.状态==='已完成'));
 for(const l of 选择线){
  if(l.ejs手写 || !l.条件们?.length && (l.条件!=null || l.ejs || l.判断类型 && !['无','无条件'].includes(l.判断类型)))fail('原始条件必须使用已支持的结构化条件们，不接受未知判据');
  if(l.错过型 || l.闪回 || l.穿越 || l.门==='与' || l.不满足 && l.不满足!=='隐藏')fail('玩家剧情选择暂只支持一次性分支，未满足的选项隐藏');
  if(l.条件们!=null&&(!Array.isArray(l.条件们)||l.条件们.some(c=>!c||typeof c.变量!=='string'||!c.变量.trim()||!['>=','<=','>','<','=','==','!=','≥','≤','≠'].includes(c.比较)||!['string','number','boolean'].includes(typeof c.值))))fail('原始连线条件无效，不能静默归一');
  if(l.结果!=null&&(typeof l.结果!=='object'||Array.isArray(l.结果)||Object.keys(l.结果).some(k=>!['状态','修仙发放','短程同行'].includes(k))||(l.结果.状态!=null&&l.结果.状态!=='已完成')))fail('连线结果只允许已完成状态、修仙发放和短程同行');
  if(l.变更&&Object.keys(l.变更).length)fail('本片段不允许数值或奖励变更');
  if(l.结果?.变更&&Object.keys(l.结果.变更).length)fail('本片段不允许结果变更');
 }
 /* `节点.战斗` 由本工具自己搬运：galgame 的 图适配 不认这个字段，
    这里先摘掉再适配，避免为了一个普通卡字段去改 galgame 工程。 */
 /* 一键素材库中的未接路线事件仍留作者图与设定集。已补场景和事实后可进入正式图。 */
 const 未接路线 = new Set(raw.普通剧情桥.一键资料节点 || []);
 const 适配节点=raw.节点.filter(n=>!(未接路线.has(n.id) && n.设定库独立事件===true &&
   !n.场景 && !n.进行时 && !n.战斗 && n.id!==raw.起点 && !选择线.some(l=>l.从===n.id||l.到===n.id))).map(n=>{
   if(!战斗对象(n))return n;
   const {战斗,...余}=n;
   return 余;
 });
 const g=图适配({...raw,节点:适配节点,连线:选择线.map(({恢复条件,布尔赋值,...l})=>{
   if(l.结果?.修仙发放===undefined&&l.结果?.短程同行===undefined)return l;
   const {修仙发放,短程同行,...结果}=l.结果;
   return {...l,结果};
 })},{模式:'normal'}),start=g.节点.find(n=>n.id===g.起点);
 function 条件字段(c){
  if(!c || c.类型==='无')return null;
  const {说明,ejs,不满足,错过型,...结构}=c;
  return 结构;
 }
 const 原节点=new Map(raw.节点.map(n=>[n.id,n])),原连线=new Map(选择线.map(l=>[l.id,l]));
 const 原节点ID=new Set(原节点.keys());
 const 条件读路径=Array.isArray(raw.普通剧情桥.条件读路径)&&raw.普通剧情桥.条件读路径.length?clone(raw.普通剧情桥.条件读路径):null;
  const config={版本:1,起点:g.起点,状态变量:'事件_'+(start?.标题||'')+'_状态',节点:g.节点.map(n=>{
    const 原=原节点.get(n.id),音乐=原?.普通配乐,战斗=规整战斗配置(原?.战斗,n);
    return {id:n.id,标题:n.标题,场景:n.场景,事实:n.进行时,门槛:n.门槛?.类型==='无'?null:n.门槛,
      ...(typeof n.因==='string' && n.因.trim()?{因:n.因}:{}),
      ...(音乐===undefined?{}:{音乐}),
      /* 事件视频：普通卡总页按真实节点 id 播，不扫正文关键词。 */
      ...(原?.视频演出?{视频演出:clone(原.视频演出)}:{}),
      ...(战斗?{战斗}:{}),
      ...节点宝可梦交接(原,原节点ID,n.标题)};
  }),连线:g.连线.map((l,i)=>{
   const 原=原连线.get(l.id) ?? 选择线[i];
   return {id:l.id,从:l.从,到:l.到,选项:l.选项,条件:条件字段(l.条件) ?? 原?.恢复条件 ?? null,
     ...(原?.结果?.修仙发放===undefined?{}:{修仙发放:clone(原.结果.修仙发放)}),
     ...(原?.结果?.短程同行===undefined?{}:{短程同行:clone(原.结果.短程同行)}),
     ...(原?.布尔赋值===undefined?{}:{布尔赋值:clone(原.布尔赋值)})};
 })};
 if(g.事件信号编号表)config.事件信号编号表=g.事件信号编号表;
 if(Number.isSafeInteger(g.事件信号序号))config.事件信号序号=g.事件信号序号;
 if(条件读路径)config.条件读路径=条件读路径;bridge.校验(config);return clone(config);
}
export function 变量定义(g, 开场起点){
 bridge.校验(g);
 const 起点 = 开场起点 || g.起点, 节点 = g.节点.find(n=>n.id===起点);
 if(!节点)fail('开场起始节点不存在：'+起点);
 const 状态 = 开场起点 && !g.连线.some(l=>l.从===起点) ? '已完成' : '进行中';
 const 出=[{名:'当前节点',初值:起点},{名:g.状态变量,初值:状态},{名:'剧情_所在',初值:节点.场景},{名:'剧情_选项提交凭据',初值:''}];
 if(g.连线.some(l=>l.修仙发放?.length))出.push({名:发放提示根,初值:''});
 const 战斗们=战斗节点(g);
 if(战斗们.length){
   const 加=(名,初值,类型)=>{
     if(出.some(x=>x.名===名))return;
     出.push({名,初值,...(类型?{类型}:{})});
   };
   加('剧情_战斗绑定','');
   加('剧情_战斗回执','');
   for(const {战斗} of 战斗们){
     加(战斗.结果变量,'');
     if(战斗.关闭变量)加(战斗.关闭变量,false,'boolean');
   }
 }
 if(g.连线.some(l=>l.短程同行)){
   if(出.some(x=>x.名===普通同行变量名))fail('短程同行账不可作为战斗结果或关闭变量');
   出.push({名:普通同行变量名,初值:''});
 }
 return 出;
}
function 宝可梦开场起点(card,openings){
 const 模组=card?.战斗模组,出=new Map();
 if(模组?.启用===false || !['pokemon','宝可梦'].includes(模组?.模式))return 出;
 for(const 开场 of openings?.openingMessages||[]){
  const 起点=模组.宝可梦开场?.[开场.id]?.起始节点;
  if(!起点)continue;
  if(!开场.variableVersionId)fail('指定起始节点的开场没有独立变量版本：'+开场.id);
  if(出.has(开场.variableVersionId)&&出.get(开场.variableVersionId)!==起点)fail('不同起始节点共用变量版本：'+开场.variableVersionId);
  出.set(开场.variableVersionId,起点);
 }
 return 出;
}
function 普通剧情可达集合(g){
 const 节点们=Array.isArray(g?.节点)?g.节点:[],连线=Array.isArray(g?.连线)?g.连线:[],节点ID=new Set(节点们.map(n=>n.id)),出边=new Map(),可达=new Set();
 if(!节点ID.has(g?.起点))return 可达;
 for(const l of 连线){
  if(!节点ID.has(l.从)||!节点ID.has(l.到))continue;
  if(!出边.has(l.从))出边.set(l.从,[]);
  出边.get(l.从).push(l);
 }
 可达.add(g.起点);
 const 队列=[g.起点];
 while(队列.length){
  const id=队列.shift();
  for(const l of 出边.get(id)||[])if(!可达.has(l.到)){可达.add(l.到);队列.push(l.到);}
 }
 return 可达;
}
function 是普通剧情旧单次图(g){
 const 节点们=Array.isArray(g?.节点)?g.节点:[],连线=Array.isArray(g?.连线)?g.连线:[];
 return 节点们.length===3&&连线.length===2&&连线.every(l=>l.从===g?.起点&&l.到!==g?.起点)&&new Set(连线.map(l=>l.到)).size===2;
}
function 普通剧情节点布尔路径(g,n,可达=普通剧情可达集合(g)){
 const 连线=Array.isArray(g?.连线)?g.连线:[],已见=new Set(),路径们=[];
 for(const l of 连线){
  if(!可达.has(l.从)||!可达.has(l.到)||l.到!==n.id)continue;
  const 路径=l?.布尔赋值?.路径;
  if(!Array.isArray(路径)||!路径.length)continue;
  const 键=JSON.stringify(路径);
  if(已见.has(键))continue;
  已见.add(键);路径们.push(路径);
 }
 return 路径们;
}
function 普通剧情战斗提示(n,交代开战权限){
 const b=n&&n.战斗;if(!b||b.启用===false)return '';
 const 权限=交代开战权限&&b.兼容AI开战===false?' 本节点只由程序开战。根据玩家所选动作先提交可见剧情正文，勿输出 @@K 或预写战果。':'';
 if(b.对手登记ID||b.训练家ID){
   const 引=[b.对手登记ID?'登记遭遇 '+b.对手登记ID:'',b.训练家ID?'训练家 '+b.训练家ID:''].filter(Boolean).join('，');
   return '【本节点战斗】作者预置（非 AI 确认）：'+引+'；阵容由程序按登记 ID 读取，不在节点复制；只认程序写入「'+b.结果变量+'」的胜/败/退，正文不改判。'+权限;
 }
 const 敌=Array.isArray(b.敌人)?b.敌人.join('、'):String(b.敌人||'');
 const 级=Array.isArray(b.等级)?b.等级.join('、'):b.等级;
 return '【本节点战斗】'+敌+(级!=null?'（等级 '+级+'）':'')+'；只认程序写入「'+b.结果变量+'」的胜/败/退，正文不改判。'+权限;
}
function 普通剧情多步事实正文(g,交代开战权限,含正式场景){
 const 有交接=g.节点.some(n=>n.宝可梦加入||n.宝可梦奖励);
 const q=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/%/g,'\\u0025').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029'),
  rootNode=g.节点.find(n=>n.id===g.起点);
 if(!rootNode)fail('起点节点不存在');
 const 可达=普通剧情可达集合(g),连线=Array.isArray(g?.连线)?g.连线:[],出边节点=new Set(连线.map(l=>l.从)),节点们=[rootNode,...g.节点.filter(n=>n.id!==g.起点&&可达.has(n.id))],
  lines=['<% var n=String(getvar("当前节点")||""),s=String(getvar('+q(g.状态变量)+')||""),p=String(getvar("剧情_所在")||""); %>'];
 for(let i=0;i<节点们.length;i++){
  const n=节点们[i],是根=n.id===g.起点,
   状态条件=出边节点.has(n.id)?(是根?'(s==="未发生"||s==="进行中")':'(s==="进行中")'):'(s==="已完成")';
  lines.push('<% '+(i?'} else if ':'if ')+'(n==='+q(n.id)+' && '+状态条件+' && p==='+q(n.场景)+'){ %>');
  if(含正式场景&&n.场景&&n.战斗?.兼容AI开战===false&&n.战斗.启用!==false){
   lines.push('<%= '+q('【当前正式场景】'+n.场景+'。若使用【场景】标签，请逐字写「'+n.场景+'」。')+' %>');
  }
  lines.push('<%= '+q(n.事实)+' %>');
  const 小说明=节点宝可梦提示(n);
  if(小说明)lines.push('<%= '+q(小说明)+' %>');
  const 战说明=普通剧情战斗提示(n,交代开战权限);
  if(战说明)lines.push('<%= '+q(战说明)+' %>');
  for(const 路径 of 普通剧情节点布尔路径(g,n,可达))lines.push('<% { let v=variables; for(const k of '+q(路径)+'){ if(v==null || !Object.prototype.hasOwnProperty.call(v,k)){ v=undefined; break; } v=v[k]; } if(typeof v==="boolean"){ %><%= '+q(路径.join(" / "))+' %>：<%= v?"是":"否" %><% } } %>');
 }
 lines.push('<% } else { %>','当前没有已确认的剧情选择事实，停笔等待程序核对。','<% } %>');
 lines.push(有交接?'以已保存事实为起点。只有本轮实际完成的伙伴或物品交接才按宝可梦格式声明，由程序入账。日常演出默认1500～2000中文字；程序事实不拼成玩家发言。':'只演已保存事实，不补造另一分支，不发放或计算奖励。日常演出默认1500～2000中文字；程序事实不拼成玩家发言。');return lines.join('\n');
}
export function 事实正文(g,交代开战权限=true,含正式场景=true){
 // JSON字符串遵循总页安全JSON的<与行分隔符转义，并转义%避免EJS正则把数据当闭合标签。
 // 作者正文只作为数据插值，不拼成模板代码；引号、换行、%>和</script>均可原样呈现。
 bridge.校验(g);
 if(!是普通剧情旧单次图(g)||g.节点.some(n=>n.宝可梦加入||n.宝可梦奖励))return 普通剧情多步事实正文(g,交代开战权限,含正式场景);
 const q=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/%/g,'\\u0025').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029'),rootNode=g.节点.find(n=>n.id===g.起点);
 const lines=['<% var n=String(getvar("当前节点")||""),s=String(getvar('+q(g.状态变量)+')||""),p=String(getvar("剧情_所在")||""); %>'];
 lines.push('<% if(n==='+q(g.起点)+' && (s==="未发生"||s==="进行中") && p==='+q(rootNode.场景)+'){ %>');
 lines.push('<%= '+q(rootNode.事实+' 尚未选择任何分支，不得代替玩家选择。')+' %>');
 for(const n of g.节点.filter(n=>n.id!==g.起点)){lines.push('<% } else if(n==='+q(n.id)+' && s==="已完成" && p==='+q(n.场景)+'){ %>','<%= '+q(n.事实)+' %>');const b=g.连线.find(l=>l.到===n.id)?.布尔赋值?.路径;if(b)lines.push('<% { let v=variables; for(const k of '+q(b)+'){ if(v==null || !Object.prototype.hasOwnProperty.call(v,k)){ v=undefined; break; } v=v[k]; } if(typeof v==="boolean"){ %><%= '+q(b.join(" / "))+' %>：<%= v?"是":"否" %><% } } %>');}
 lines.push('<% } else { %>','当前没有已确认的剧情选择事实，停笔等待程序核对。','<% } %>');
 lines.push('只演已保存事实，不补造另一分支，不发放或计算奖励。日常演出默认1500～2000中文字；程序事实不拼成玩家发言。');return lines.join('\n');
}
const 事实正文匹配=(内容,g)=>内容===事实正文(g)||内容===事实正文(g,false)||
 // 既有双件的事实词条未输出正式战斗场景，仍须能回编。
 内容===事实正文(g,true,false)||内容===事实正文(g,false,false);
const factId='program-story-choice-facts',pointerId='program-story-choice-pointer';
export const 剧情图文件='studio-storymap.json';
const 派生变量ID=名=>'program-story-'+hash(名).slice(0,12);
const 受管词条=e=>[factId,pointerId].includes(e?.id);
const 布尔原规则字段='__普通剧情布尔变量原规则';
const 自属性=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const 绑定布尔ID=g=>new Set((g?.连线||[]).map(l=>l?.布尔赋值?.变量ID).filter(id=>typeof id==='string'));
function 读布尔原规则(a){
 const raw=a?.[布尔原规则字段];
 if(raw===undefined)return new Map();
 if(!Array.isArray(raw))fail('布尔变量原规则元数据无效');
 const out=new Map();
 for(const r of raw){
  if(!r||typeof r.id!=='string'||typeof r.有!=='boolean'||(r.有&&!自属性(r,'值')))fail('布尔变量原规则元数据无效');
  if(out.has(r.id))fail('布尔变量原规则元数据重复');
  out.set(r.id,r.有?{有:true,值:r.值}:{有:false});
 }
 return out;
}
export function 存布尔原规则(a,map){
 if(map.size)a[布尔原规则字段]=[...map].map(([id,r])=>r.有?{id,有:true,值:r.值}:{id,有:false});
 else delete a[布尔原规则字段];
}
const 布尔原规则项=v=>自属性(v,'update_rule')?{有:true,值:v.update_rule}:{有:false};
export function 发行布尔原规则(card){
 if(typeof card?.variable_config!=='string')return new Map();
 let config;try{config=JSON.parse(card.variable_config);}catch{return new Map();}
 return 读布尔原规则(active(config));
}
function 文本文件(file){return Buffer.from(file.content,'base64').toString('utf8');}
export function 前端剧情图(项目){
 if(!项目?.files?.some(f=>f.path==='index.html'))return null;
 for(const file of 项目.files){
  if(!/^eleckoi-script-\d+\.js$/.test(file.path))continue;
  const text=文本文件(file);
  if(!text.includes('根.普通剧情桥=') || !text.includes('window.__普通剧情条件'))continue;
  const line=text.match(/^window\.__普通剧情图\s*=\s*(\{[^\r\n]*\});\r?$/m);
  if(line){const g=JSON.parse(line[1]);bridge.校验(g);return g;}
 }
 return null;
}
export function 限定普通事件事实(剧情, 编号节点) {
 if (!剧情 || !Array.isArray(编号节点) || !编号节点.length) return 剧情;
 const 受控 = new Set(编号节点);
 return { ...剧情, 节点: 剧情.节点.map(n => 受控.has(n.id)
   ? { ...n, 事实: n.场景 ? ('你现在位于' + n.场景 + '。') : '故事仍在继续。' }
   : n) };
}
export function 恢复发行剧情图(card){
 const 规范比较符=(k,x)=>x?.比较==='=='&&(x.类型==='变量比较'||'变量' in x&&'值' in x)?{...x,比较:'='}:x;
 const files=card?.frontends;
 const projects=files?.projects||[];
 const candidates=[projects.find(p=>p.id===files.selectedProjectId),projects.find(p=>p.id==='studio-frontend')].filter(Boolean);
 if(!candidates.length)return null;
 // 只有同时具备工具生成的前端与对应事实条目的卡才是编辑来源。
 const library=JSON.parse(card.setting_library);
 const fact=active(library).entries?.find(e=>e.id===factId);
 if(!fact)return null;
 let project,g;
 for(const candidate of candidates){
  const candidateGraph=前端剧情图(candidate);
  if(candidateGraph && 事实正文匹配(fact.content,candidateGraph)){project=candidate;g=candidateGraph;break;}
 }
 if(!project)return null;
 const file=project.files.find(f=>f.path===剧情图文件);
 const metadata=file?JSON.parse(文本文件(file)):null;
 if(file && (metadata?.format!=='eleckoi-card-studio/player-choices-v1' || !metadata.图?.普通剧情桥?.启用))fail('发行包的作者导图格式无效');
 const 图=metadata?.图 || {模式:'normal',起点:g.起点,普通剧情桥:{启用:true,...(Array.isArray(g.条件读路径)&&g.条件读路径.length?{条件读路径:clone(g.条件读路径)}:{})},时间轴:[],
   ...(g.事件信号编号表?{事件信号编号表:clone(g.事件信号编号表)}:{}),
   ...(Number.isSafeInteger(g.事件信号序号)?{事件信号序号:g.事件信号序号}:{}),
   节点:g.节点.map(n=>({id:n.id,标题:n.标题,场景:n.场景,进行时:n.事实,类型:'主干',门槛:n.门槛,...(n.因?{因:n.因}:{}),...(n.音乐?{普通配乐:n.音乐}:{}),...(n.视频演出?{视频演出:clone(n.视频演出)}:{}),...(n.战斗?{战斗:clone(n.战斗)}:{}),...(n.宝可梦加入?{宝可梦加入:clone(n.宝可梦加入)}:{}),...(n.宝可梦奖励?{宝可梦奖励:clone(n.宝可梦奖励)}:{})})),
  连线:g.连线.map(l=>({id:l.id,从:l.从,到:l.到,选项:l.选项,结果:{状态:'已完成',...(l.修仙发放===undefined?{}:{修仙发放:clone(l.修仙发放)}),
   ...(l.短程同行===undefined?{}:{短程同行:clone(l.短程同行)})},
   ...(l.条件?.类型==='变量比较'?{条件们:[{变量:l.条件.变量,比较:l.条件.比较,值:l.条件.值}]}:l.条件?{恢复条件:l.条件}:{}),
   ...(l.布尔赋值===undefined?{}:{布尔赋值:clone(l.布尔赋值)})}))};
 const 作者图 = 限定普通事件事实(取配置(图), metadata?.事件控制节点);
 // 旧包的作者图可含「因」，玩家投影当时没有这个字段。
 const 带起因=g.节点.some(n=>Object.hasOwn(n,'因'));
 const 比较图=带起因?作者图:{...作者图,节点:作者图.节点.map(({因,...n})=>n)};
 if(JSON.stringify(比较图,规范比较符)!==JSON.stringify(g,规范比较符))fail('发行包的作者导图与玩家前端不一致');
 const 布尔原规则=file&&metadata&&自属性(metadata,布尔原规则字段)?读布尔原规则(metadata):发行布尔原规则(card);
 return {图,g,project,生成开场:metadata?.生成开场,原开场启用:metadata?.原开场启用,布尔原规则,schema恢复:active(JSON.parse(card.variable_config)).__普通剧情布尔声明恢复};
}
export function 还原剧情工程数据(d,恢复){
 const {g,生成开场,原开场启用,布尔原规则}=恢复;
 const 所有权=取剧情所有权(),绑定=绑定布尔ID(g);
 for(const v of d.variables.variables||[]){const r=布尔原规则?.get(v.id);if(!r||!绑定.has(v.id))continue;const 字段=['updateRule','update_rule'].find(k=>自属性(v,k)&&v[k]===所有权);if(!字段)continue;if(r.有){v[字段]=r.值;if(typeof r.值==='string')v.updateRuleManual=true;}else delete v[字段];}
 const owned=new Set(变量定义(g).map(v=>v.名));
 const generated=new Set(d.variables.variables.filter(v=>owned.has(v.title) && v.id===派生变量ID(v.title)).map(v=>v.title));
 d.variables.variables=d.variables.variables.filter(v=>!owned.has(v.title) || v.id!==派生变量ID(v.title));
 const removed=new Set([...generated].filter(k=>!d.variables.variables.some(v=>v.title===k && !v.objectId)));
 const base=d.variables.schemaCode?.match(/^const Schema = \(\(\)=>\{\r?\nconst __storyOriginalSchema([\s\S]+?)\r?\nreturn __storyOriginalSchema\.extend\(\{([^\r\n]*)\}\);\r?\n\}\)\(\);$/);
 const genFields=变量定义(g).filter(v=>removed.has(v.名)).map(v=>JSON.stringify(v.名)+':z.string().default('+JSON.stringify(v.初值)+')').join(',');
 const schema恢复=恢复?.schema恢复;
 const 兼容恢复=schema恢复&&typeof schema恢复==='object'&&!Array.isArray(schema恢复)&&typeof schema恢复.原文==='string'&&typeof schema恢复.发行hash==='string';
 if(兼容恢复){
   if(hash(d.variables.schemaCode)===schema恢复.发行hash)d.variables.schemaCode=schema恢复.原文;
 }else if(base&&genFields===base[2]){
   d.variables.schemaCode='const Schema'+base[1];
 }
 const init=JSON.parse(d.variables.initialStateJson || '{}');
 for(const k of removed)delete init[k];
 d.variables.initialStateJson=JSON.stringify(init);
 d.library.entries=d.library.entries.filter(e=>!受管词条(e));
 const start=g.节点.find(n=>n.id===g.起点);
 if(d.characterOpenings){
  const selected=d.characterOpenings.openingMessages.find(m=>m.id===d.characterOpenings.defaultOpeningMessageId);
  if(selected && selected.content===start.事实 && (selected.id===生成开场 || 生成开场===undefined && selected.id==='opening-default' && selected.title==='默认开场')){
   selected.content='';
   d.characterOpenings.enabled=原开场启用 ?? d.characterOpenings.openingMessages.some(m=>m.content.trim());
  }
 }
}
export function 原生条目(g){return[
 {id:factId,title:'剧情·已保存选择事实',body:事实正文(g),flags:['ondemand','public'],content:{mode:'ejs',role:'standard'},hint:'开演前读取当前已保存的节点、场景与选择事实；缺事实等待程序。'},
 {id:pointerId,title:'剧情·选择事实读取提示',body:'开演前主动读取按需EJS「剧情·已保存选择事实」，仅演程序已保存的所选分支；尚未选择时停在选择处，不自行完成或发奖。',flags:['always','public'],content:{mode:'plain_text',role:'standard'}}
 ].map((e,i)=>{const input=Object.assign({board:'concept',sub:'rule',enabled:true},e),p=sandbox.projectEntryCore(input);return{id:e.id,title:e.title,kind:'normal',icon_id:'',group_id:'',content:e.body,opening_messages:[],default_opening_message_id:'',enabled:true,
  agent_selection_hint:p.agentSelectionHint||e.hint||'',agent_read_strategy:p.readStrategy,dynamic_mode:p.dynamicMode,content_mode:p.contentMode,trigger_mode:p.triggerMode,keywords:p.keywords||[],condition_keywords:[],keyword_condition:'none',keyword_scan_depth:1,keyword_recursion_depth:0,
  position:p.position||'',prompt_position_id:'',insert_role:sandbox.roleOf(input),order:i+1,view_order:i+1,group_view_order:i+1,tree_view_order:i+1};});}

/* ============================================================
   T29 纯普通：把作者已开启的可入队名单 / 可交付物品送进模型可见设定
   ------------------------------------------------------------
   00162 的 `剧情事件.可入队` / `物品绑定.表` 只进了页面 CARDINFO，
   模型回复前看不到名单和 @@J / @@G 协议。这里只把作者显式启用、
   非实际战斗、非宝可梦的纯普通配置编成一条 always 普通设定。
   名单 / 条件 / 堆叠语义直接复用 prototype/剧情事件.js；战斗判断
   复用 prototype/战斗模组判据.js；变量声明交给已有的
   补Galgame图变量声明。没有配置、已关闭、战斗卡、宝可梦卡一律不加。
   ============================================================ */
const 剧情对象 = x => !!x && typeof x === 'object' && !Array.isArray(x)
const 剧情文本 = x => x == null ? '' : String(x).trim()
const 剧情提示ID = 't29-story-event-protocol'
const 剧情提示标题 = '剧情·收服与获赠'
const 剧情提示提示 = 'T29 纯普通协议｜每轮必读：本卡作者已启用的可入队名单、可交付物品与 @@J / @@G 信号规则。'

function 取纯普通剧情配置(card) {
  if (!剧情对象(card) || !战斗判据 || typeof 战斗判据.有战斗模组 !== 'function') return null
  const 模组模式 = 剧情文本(card.战斗模组 && card.战斗模组.模式).toLowerCase()
  if (模组模式 === 'pokemon' || 模组模式 === '宝可梦') return null
  if (战斗判据.有战斗模组(card)) return null
  const 配 = 剧情对象(card.剧情事件) ? card.剧情事件 : null
  if (!配 || 配.启用 === false) return null
  const 配模式 = 剧情文本(配.包id || 配.模式).toLowerCase()
  if (配模式 === 'pokemon' || 配模式 === '宝可梦') return null
  return 配
}

function 剧情名单(card, 配) {
  if (!剧情语义 || typeof 剧情语义.清单摘要 !== 'function') return { 条们: [], 受管: false }
  const 受管 = 剧情语义.受管收服({ 卡: card }) === true
  const 有显式名单 = 配 && (配.可入队 !== undefined || 配.入队 !== undefined)
  /* 没有显式名单时不回落到条目级 可入队：那一类仍由 engine 的
     条目级注入负责，本单不把两套配置混成一条。 */
  if (!有显式名单) return { 条们: [], 受管 }
  const 摘要 = 剧情语义.清单摘要({ 卡: card })
  const 出 = [], 见 = new Set()
  for (const 条 of (摘要 && 摘要.条们) || []) {
    const 名 = 剧情文本(条 && 条.名)
    const k = 名 && typeof 剧情语义.归一 === 'function' ? 剧情语义.归一(名) : 名
    if (!名 || !k || 见.has(k)) continue
    见.add(k)
    出.push({ 名, 条件: 剧情文本(条.条件) })
  }
  return { 条们: 出, 受管 }
}

function 剧情物品(card) {
  const 绑 = card && card.物品绑定
  if (!剧情对象(绑) || !Array.isArray(绑.表)) return []
  const 出 = [], 见 = new Set()
  for (const r of 绑.表) {
    if (!剧情对象(r) || r.启用 === false) continue
    const 词条 = 剧情文本(r.词条)
    if (!词条) continue
    const k = 剧情语义 && typeof 剧情语义.归一 === 'function' ? 剧情语义.归一(词条) : 词条
    if (k && 见.has(k)) continue
    if (k) 见.add(k)
    出.push({
      词条,
      类: 剧情文本(r.类),
      堆叠: !!(剧情语义 && typeof 剧情语义.是堆叠 === 'function' &&
        剧情语义.是堆叠(r, { 词条 }, { 卡: card }))
    })
  }
  return 出
}

function 剧情安全文本(x, 上限 = 80) {
  return 剧情文本(x).replace(/[\r\n]+/g, ' ').replace(/@@/g, '@ @').slice(0, 上限)
}

function 剧情提示正文(配, 名单, 物品) {
  const 行 = ['【剧情收服与物品获赠 · 本卡作者配置】', '',
    '程序只认独立成行的 @@J / @@G 信号；正文里出现人名、物品名或“给你 / 跟我走”等词都不会触发入账。']
  const 受管 = 名单.受管 || 配.接管队伍 === true || 配.受管收服 === true
  if (受管 || 名单.条们.length) {
    行.push('', '【真实自愿同行】')
    if (名单.条们.length) {
      const 例名 = 剧情安全文本(名单.条们[0].名)
      const 有附件 = 名单.条们.some(x => x.条件 && x.条件 !== '无条件')
      行.push('- 可入队名单（只认这些名字）：' + 名单.条们.map(x => {
        const 条件 = x.条件 && x.条件 !== '无条件' ? '（' + 剧情安全文本(x.条件) + '）' : ''
        return 剧情安全文本(x.名) + 条件
      }).join('；'))
      行.push('- 只有明确答应、并且已经和玩家一起上路（不是口头承诺、不是“以后”、不是条件交换）才写：@@J ' + 例名 + '@@')
      行.push('- 拒绝、犹豫、条件答应、推测、玩家单方面要求、尚未同行：都算尚未发生，不要写 @@J。')
      if (有附件) 行.push('- 名单带条件的，只有条件已经满足且同行已经发生才写；条件没满足或不确定就不要写。')
      行.push('- 离队只在本人已经明确离开且已经发生时写：@@J -' + 例名 + '@@；不确定就不写。')
    } else {
      行.push('- 本卡作者没有准许任何人入队：不要写任何 @@J。')
    }
  }
  if (物品.length) {
    行.push('', '【真实交付】')
    const 例物 = 剧情安全文本(物品[0].词条)
    行.push('- 可交付物品（只认这些词条）：' + 物品.map(x => {
      const 类 = x.类 ? 剧情安全文本(x.类) : '物品'
      return 剧情安全文本(x.词条) + '（' + 类 + (x.堆叠 ? '，可堆叠' : '，唯一件') + '）'
    }).join('、'))
    行.push('- 物品是否交付独立判断：不要求对方先入队，也不因为入队开关关闭就不记录。')
    行.push('- 只有对方已经明确把东西交给玩家、并且交付已经完成，才写：@@G 物品=' + 例物 + (物品[0].堆叠 ? ' 数=1' : '') + '@@')
    行.push('- 拒绝给、只是答应以后给、条件交换尚未完成、玩家自己拿/抢但未实际得手、推测：都算尚未发生，不要写 @@G。')
    行.push('- 可堆叠物品可写 数=正整数；唯一件 / 装备不要写多件。')
    行.push('- 失去物品只在已经交出去 / 被拿走且已经发生时写：@@G 物品=-' + 例物 + '@@；不确定就不写。')
  } else if (受管 || 名单.条们.length) {
    行.push('', '【真实交付】', '- 本卡作者没有登记可交付物品：不要写任何 @@G。')
  }
  行.push('', '【硬规矩】',
    '- 玩家可以自由输入、自由尝试；名单只约束信号，不替玩家做选择，也不阻止玩家提出请求。',
    '- 只认上面列出的名字 / 词条；名单外的一律不写。',
    '- 先真实发生，再在回复末尾另起一行写信号；不要把信号写进对白、叙述或给玩家看的正文。',
    '- 多条信号各自独立成行；没有真实发生就一条也不写。')
  return 行.join('\n')
}

export function 剧情事件提示条目(card) {
  const 配 = 取纯普通剧情配置(card)
  if (!配) return null
  const 名单 = 剧情名单(card, 配)
  const 物品 = 剧情物品(card)
  if (!名单.受管 && !名单.条们.length && !物品.length) return null
  return {
    id: 剧情提示ID,
    title: 剧情提示标题,
    body: 剧情提示正文(配, 名单, 物品),
    board: 'concept', sub: 'rule', flags: ['always'],
    content: { mode: 'plain_text', role: 'standard' },
    hint: 剧情提示提示,
    hintUse: true, enabled: true
  }
}

const 剧情队伍声明 = {
  名: '队伍_名们', 类型: 'string', 初值: '', id: 'story-event-party',
  说明: '剧情入队名单（逗号分隔）；程序按 @@J 维护，AI 不得直接写入'
}

export function 剧情事件变量声明(card) {
  const 配 = 取纯普通剧情配置(card)
  if (!配) {
    const 模组 = card?.战斗模组
    const 模式 = 剧情文本(战斗判据?.世界战斗模式(模组) ?? 模组?.模式).toLowerCase()
    const 接管 = 剧情对象(card?.剧情事件) ? card.剧情事件 : 模组?.剧情事件
    // 兼容战斗的操作账与战斗队伍已有声明，只有显式接管的剧情人名名单从此补齐。
    return ['generic', 'cultivation', '通用', '修仙'].includes(模式) &&
      战斗判据.有战斗模组(card) && 剧情对象(接管) && 接管.启用 !== false &&
      (接管.接管队伍 === true || 接管.受管收服 === true)
      ? [{ ...剧情队伍声明 }] : []
  }
  const 名单 = 剧情名单(card, 配)
  const 物品 = 剧情物品(card)
  const 出 = [{
    名: '剧情事件_操作账', 类型: 'string', 初值: '', id: 'story-event-ledger',
    说明: '剧情收服与物品获赠的事件操作账 JSON；程序维护，同一消息重放不重复入账'
  }]
  if (名单.受管 || 名单.条们.length || 配.接管队伍 === true || 配.受管收服 === true) {
    出.push({ ...剧情队伍声明 })
  }
  if (物品.some(x => !x.堆叠)) 出.push({
    名: '战利_档', 类型: 'string', 初值: '', id: 'story-event-loot',
    说明: '剧情唯一件 / 装备的获得与失去（JSON）；程序按 @@G 物品= 维护，AI 不得直接写入'
  })
  if (物品.some(x => x.堆叠)) 出.push({
    名: '战斗_背包', 类型: 'string', 初值: '', id: 'story-event-bag',
    说明: '剧情可堆叠物品的数量（JSON）；程序按 @@G 物品= 维护，AI 不得直接写入'
  })
  return 出
}

function extendSchema(schema,defs){
 const 类型=v=>v.类型==='boolean'?'boolean':'string';
 const fields=defs.map(v=>JSON.stringify(v.名)+':z.'+类型(v)+'().default('+JSON.stringify(v.初值)+')').join(',');
 if(!schema?.trim())return'const Schema = z.object({'+fields+'});';
 const root=staticSchemaRoot(schema);
 if(!root){
   if(defs.length)fail('自定义schema无法安全扩展，请先在原生变量配置声明三个剧情字段');
   return schema;
 }
 const add=defs.filter(v=>!root.fields.has(v.名));
 if(!add.length)return schema;
 const body=add.map(v=>JSON.stringify(v.名)+':z.'+类型(v)+'().default('+JSON.stringify(v.初值)+')').join(',');
 return schema.slice(0,root.start)+body+(root.fields.size?',':'')+schema.slice(root.start);
}
function staticObjectShape(node) {
  if (!node || node.type !== "CallExpression" || node.optional) return null;
  const callee = node.callee;
  const isZ = name => callee && !callee.optional && callee.type === "MemberExpression" && !callee.computed &&
    callee.object && callee.object.type === "Identifier" && callee.object.name === "z" &&
    callee.property && callee.property.type === "Identifier" && callee.property.name === name;
  if (["string", "number", "boolean", "array"].some(isZ)) return false;
  if (!isZ("object") || node.arguments.length !== 1) return null;
  const obj = node.arguments[0];
  if (!obj || obj.type !== "ObjectExpression") return null;
  const fields = new Map();
  for (const p of obj.properties) {
    const plain = p && (p.type === "ObjectProperty" ||
      (p.type === "Property" && p.kind === "init"));
    if (!plain || !p.value || p.computed || p.method) return null;
    const k = p.key;
    const key = k && (k.type === "Identifier" ? k.name :
      ((k.type === "Literal" || /Literal$/.test(k.type)) ? String(k.value) : null));
    if (key == null || fields.has(key)) return null;
    fields.set(key, p.value);
  }
  return { start: obj.start + 1, fields };
}
function staticSchemaRoot(source) {
  let ast;
  try { ast = parser.parse(source, { sourceType: "module" }); } catch { return null; }
  const program = ast && (ast.program || ast);
  const body = program && program.body;
  if (!body || body.length !== 1) return null;
  if (program.directives && program.directives.length) return null;
  const d = body[0];
  if (d.type !== "VariableDeclaration" || d.kind !== "const" ||
      d.declarations.length !== 1) return null;
  const x = d.declarations[0];
  if (!x.id || x.id.type !== "Identifier" || x.id.name !== "Schema" || !x.init) return null;
  let init = x.init;
  while (init?.type === "CallExpression" && init.callee?.type === "MemberExpression" &&
         ["transform", "refine", "superRefine"].includes(init.callee.property?.name)) init = init.callee.object;
  const shape = staticObjectShape(init);
  return shape && typeof shape === "object" ? shape : null;
}

function choiceSchemaTree(g, version) {
  const root = new Map();

  for (const edge of g.连线 || []) {
    const binding = edge?.布尔赋值;
    if (!binding) continue;
    const path = binding.路径;

    let node = root;
    for (let i = 0; i < path.length; i++) {
      const k = path[i]; let child = node.get(k);
      if (i === path.length - 1) { if (child !== undefined && (child instanceof Map || child.变量ID !== binding.变量ID)) fail(`路径「${path.join(".")}」布尔值冲突`); node.set(k, binding); }
      else if (child instanceof Map) node = child;
      else if (child === undefined) { node.set(k, child = new Map()); node = child; }
      else fail(`路径「${path.join(".")}」与已有布尔叶冲突`);
    }
  }
  for (const binding of g.条件读路径 || []) {
    const path = binding.路径;
    let node = root;
    for (let i = 0; i < path.length; i++) {
      const k = path[i]; let child = node.get(k);
      if (i === path.length - 1) {
        if (child !== undefined && (child instanceof Map || child.变量ID !== binding.变量ID)) fail(`路径「${path.join(".")}」条件读取冲突`);
        if (child === undefined) node.set(k, { ...binding, 条件读取: true });
      }
      else if (child instanceof Map) node = child;
      else if (child === undefined) { node.set(k, child = new Map()); node = child; }
      else fail(`路径「${path.join(".")}」与已有条件字段冲突`);
    }
  }
  return root;
}

function expandStaticChoiceSchema(source, g, version) {
  const tree = choiceSchemaTree(g, version);
  if (!tree || !tree.size) return source;
  const unresolved = prefix => {
    const hit = ((g && g.连线) || []).find(edge => {
      const path = edge && edge.布尔赋值 && edge.布尔赋值.路径;
      return Array.isArray(path) && path.length > 0 && path.length >= prefix.length &&
        prefix.every((part, i) => path[i] === part);
    });
    if (!hit) return;
    const path = hit.布尔赋值.路径;
    const where = prefix.length ? '字段 ' + JSON.stringify(prefix) : '根对象';
    fail(`现有 schema ${where}无法静态确认为对象，不能应用 choice 配置；版本「${version.name || ''}」连线「${hit.选项 || ''}」(${hit.id == null ? '' : hit.id}) 的布尔赋值会写入 ${JSON.stringify(path)}，请将对应 schema 改成可静态识别的 z.object({...})，或移除该布尔赋值。`);
  };
  const shape = staticSchemaRoot(source);
  if (!shape) {
    if (source && source.trim()) unresolved([]);
    return source;
  }
  const adds = new Map();
  const valueOf = n => n && (n.type === 'ObjectProperty' || n.type === 'Property') ? n.value : n;
  const leaf = binding => {
    let value = version.initial_state;
    for (const k of binding.路径) value = value?.[k];
    if (binding.条件读取) {
      const variable = version.variables.find(v => v.id === binding.变量ID);
      const type = variable?.type;
      if (!['boolean', 'number', 'string'].includes(type)) throw new Error(`条件读取变量「${binding.键}」的类型 ${type ?? '未知'} 暂不支持`);
      const normalize = raw => {
        if (type === 'boolean') {
          if (raw === true || raw === 'true') return true;
          if (raw === false || raw === 'false') return false;
        } else if (type === 'number') {
          if ((typeof raw === 'number' || typeof raw === 'string') && raw !== '' && String(raw).trim() !== '') {
            const number = Number(raw);
            if (Number.isFinite(number)) return number;
          }
        } else if (typeof raw === 'string') return raw;
        throw new Error(`条件读取变量「${binding.键}」的 ${type} 初值/缺省值含义不明`);
      };
      value = normalize(value === undefined ? variable.default_value : value);
      return `z.${type}().default(${JSON.stringify(value)})`;
    }
    if (typeof value !== 'boolean') {
      const fallback = version.variables.find(v => v.id === binding.变量ID)?.default_value;
      if (fallback === true || fallback === 'true') value = true;
      else if (fallback === false || fallback === 'false') value = false;
      else throw new Error('请先去变量页填写该变量的初值');
    }
    return `z.boolean().default(${value})`;
  };
  const render = m => `z.object({${[...m].map(([k, v]) => `${JSON.stringify(k)}:${v instanceof Map ? render(v) : leaf(v)}`).join(',')}}).passthrough()`;
  const add = (s, k, v) => {
    const e = adds.get(s.start) || { shape: s, fields: [] };
    e.fields.push(`${JSON.stringify(k)}:${v instanceof Map ? render(v) : leaf(v)}`);
    adds.set(s.start, e);
  };
  const conflict = n => {
    n = valueOf(n);
    const c = n && n.type === 'CallExpression' ? n.callee : null;
    const p = c && c.type === 'MemberExpression' && !c.computed && c.object && c.object.type === 'Identifier' &&
      c.object.name === 'z' && c.property && (c.property.name || c.property.value);
    return ['string', 'number', 'array', 'object'].includes(p);
  };
  const visit = (s, m, path) => {
    for (const [k, v] of m) {
      const f = s.fields.get(k);
      if (!(v instanceof Map)) {
        if (!s.fields.has(k)) add(s, k, v);
        else if (!v.条件读取 && conflict(f)) fail(`字段 "${k}" 的 choice 配置与「第三步的变量设置」中的「是/否」选项冲突，请检查并保持一致。`);
      } else if (!s.fields.has(k)) add(s, k, v);
      else {
        const child = staticObjectShape(valueOf(f));
        if (child) visit(child, v, [...path, k]);
        else if (child === false) fail(`字段 "${k}" 不能分组：它不是对象，无法应用 choice 配置；请检查是否把分组操作应用到了非对象字段。`);
        else if (child === null) unresolved([...path, k]);
      }
    }
  };
  visit(shape, tree, []);
  let out = source;
  for (const { shape: s, fields } of [...adds.values()].sort((a, b) => b.shape.start - a.shape.start))
    out = out.slice(0, s.start) + fields.join(',') + (s.fields.size ? ',' : '') + out.slice(s.start);
  return out;
}
function active(config){if(config.versions?.length){const v=config.versions.find(x=>x.id===config.active_version_id);if(!v)fail('活动原生版本不存在');return v;}return config;}
function 绑定路径查询(vars, objects, 状态变量, 写 = true) {
  const 对象索引 = new Map(), 变量索引 = new Map(), 名称计数 = new Map();
  const 记录唯一 = (映射, id, 值) => { if (id != null) 映射.set(id, 映射.has(id) ? null : 值); };
  const 计数 = (容器, 名称) => {
    if (typeof 名称 !== "string" || !名称.trim()) return;
    const 键 = JSON.stringify([容器, 名称]);
    名称计数.set(键, (名称计数.get(键) || 0) + 1);
  };
  for (const 对象 of objects) {
    if (!对象) continue;
    记录唯一(对象索引, 对象.id, 对象);
    if (对象.enabled !== false) 计数(对象.parent_id || "", 对象.name || 对象.title || 对象.id);
  }
  for (const 变量 of vars) {
    if (!变量) continue;
    记录唯一(变量索引, 变量.id, 变量);
    if (变量.enabled !== false) 计数(变量.object_id || "", 变量.title);
  }
  return function (id) {
    const 变量 = 变量索引.get(id);
    if (typeof id !== "string" || !id.trim() || !变量) fail("这条连线绑定的布尔变量已不存在或存在重复；请回到「玩家剧情选择」重新选择变量。");
    if (变量.enabled === false || (写 && 变量.type !== 'boolean')) fail(写 ? '这条连线绑定的变量「' + 变量.title + '」已被禁用或已不是布尔类型；请回到「玩家剧情选择」重新选择变量。' : '条件读取绑定的变量「' + 变量.title + '」已被禁用。');
    let 当前 = 变量;
    const 路径 = [], 已访问 = new Set();
    while (当前) {
      if (当前 !== 变量) {
        if (当前.enabled === false) fail("上级分组已失效、已被禁用或已关闭");
        if (已访问.has(当前.id)) fail("上级关系出现了循环");
        已访问.add(当前.id);
      }
      const 容器 = 当前 === 变量 ? (变量.object_id || "") : (当前.parent_id || "");
      const 名称 = 当前 === 变量 ? 变量.title : (当前.name || 当前.title || 当前.id);
      if (typeof 名称 !== "string" || !名称.trim() || ["__proto__", "prototype", "constructor"].includes(名称)) fail("绑定路径包含非法或空段");
      if ((名称计数.get(JSON.stringify([容器, 名称])) || 0) > 1) fail("同一容器内存在同名变量或同名分组");
      路径.unshift(名称);
      if (!容器) break;
      const 上级 = 对象索引.get(容器);
      if (!上级) fail("上级分组不存在或存在重复");
      当前 = 上级;
    }
    const 根 = 路径[0];
    if (写 && (根 === '当前节点' || 根 === '剧情_所在' || 根 === '剧情_选项提交凭据' || 根 === 发放提示根 || (typeof 状态变量 === 'string' && 根 === 状态变量)))
      fail('绑定路径根段不能是当前节点、剧情_所在、剧情_选项提交凭据或状态变量');
    return 路径;
  };
}

function 条件读取_异常(e) {
  if (e && typeof e.message === 'string' && e.message) return e.message;
  if (typeof e === 'string' && e) return e;
  return '未知异常';
}

function 条件读取_含键(c, 键) {
  if (!c || typeof c !== 'object') return false;
  if (c.类型 === '变量比较') return c.变量 === 键;
  if (c.类型 === '事件状态') return '事件_' + c.事件 + '_状态' === 键;
  if (c.类型 === '是否解锁') return c.项 === 键;
  if (c.类型 === '组合') return 条件读取_含键(c.甲, 键) || 条件读取_含键(c.乙, 键);
  return false;
}

function 条件读取_标题(o) {
  if (!o || typeof o !== 'object') return '';
  if (o.标题 != null && o.标题 !== '') return String(o.标题);
  return o.id != null ? String(o.id) : '';
}

function 条件读取_连线位置(g, l) {
  const 选项 = l && l.选项 != null && l.选项 !== '' ? String(l.选项) : '';
  const 目标 = l && l.到;
  const 节点 = 目标 != null && 目标 !== '' ? (Array.isArray(g?.节点) ? g.节点 : []).find(n => n && n.id === 目标) : null;
  const 目标标题 = 节点 ? 条件读取_标题(节点) : (目标 != null && 目标 !== '' ? String(目标) : '');
  return '连线' + (选项 ? '「' + 选项 + '」' : '') + (目标标题 ? '→「' + 目标标题 + '」' : '');
}

function 条件读取_位置(g, 键) {
  const 位置 = [];
  for (const n of Array.isArray(g?.节点) ? g.节点 : []) {
    if (!条件读取_含键(n?.门槛, 键)) continue;
    const 标题 = 条件读取_标题(n);
    位置.push('节点' + (标题 ? '「' + 标题 + '」' : ''));
  }
  for (const l of Array.isArray(g?.连线) ? g.连线 : []) {
    if (条件读取_含键(l?.条件, 键)) 位置.push(条件读取_连线位置(g, l));
  }
  return [...new Set(位置.filter(Boolean))];
}

function 记录条件读取提示(修复提示, g, 键, e) {
  if (!Array.isArray(修复提示)) return false;
  const 位置 = 条件读取_位置(g, 键);
  if (!位置.length) return false;
  const 提示 = '条件读取「' + 键 + '」无法解析（' + 位置.join('；') + '）：' + 条件读取_异常(e);
  if (!修复提示.includes(提示)) 修复提示.push(提示);
  return true;
}

function 记录布尔赋值提示(修复提示, g, l, 键, e) {
  if (!Array.isArray(修复提示)) return false;
  const 位置 = 条件读取_连线位置(g, l);
  const 名 = 键 != null && 键 !== '' ? String(键) : '';
  const 提示 = '选中后要改变的变量' + (名 ? '「' + 名 + '」' : '') + '无法解析（' + 位置 + '）：' + 条件读取_异常(e);
  if (!修复提示.includes(提示)) 修复提示.push(提示);
  return true;
}

function 重算条件读路径(g, vars, objects, 原图, 修复提示) {
  const 可修复 = Array.isArray(修复提示);
  const 记录或抛条件读取 = (e, 键) => {
    if (可修复) {
      记录条件读取提示(修复提示, g, 键, e);
      return;
    }
    const 提示 = [];
    if (!记录条件读取提示(提示, g, 键, e)) throw e;
    const 建议 = '请回到「玩家剧情选择」重新选择变量。';
    const 文本 = 提示[0];
    const 已有建议 = 文本.includes('请回到「玩家剧情选择」');
    fail(已有建议 ? 文本 : (文本.endsWith('。') ? 文本.slice(0, -1) : 文本) + '；' + 建议);
  };
  const 查询 = 绑定路径查询(vars, objects, g?.状态变量, false);
  const 旧映射 = new Map();
  for (const x of Array.isArray(g?.条件读路径) ? g.条件读路径 : []) {
    if (!x || typeof x.键 !== 'string' || !x.键.trim() || typeof x.变量ID !== 'string' || !x.变量ID.trim()) fail('条件读取路径映射不完整；请重新选择条件变量。');
    if (旧映射.has(x.键)) fail('条件读取变量键重复；请重新选择条件变量。');
    旧映射.set(x.键, x);
  }
  const 程序根 = 迁移程序根冲突(g, 原图, vars, 旧映射, 查询, 修复提示), 键们 = bridge.读取键(g).filter(k => !程序根.has(k));
  const 结果 = new Map(), 新映射 = [];
  const 旧键路径 = (键) => {
    const 根 = vars.filter(v => v && (v.object_id || '') === '' && v.title === 键);
    if (根.length > 1) fail('条件读取变量根字段同名：' + 键);
    if (根.length === 1) {
      const 路径 = 查询(根[0].id);
      if (路径.length !== 1 || 路径[0] !== 键) fail('条件读取变量根字段路径不唯一：' + 键);
      return { 变量ID: 根[0].id, 路径 };
    }
    const 匹配 = [];
    for (const v of vars) {
      if (!v) continue;
      let 路径;
      try { 路径 = 查询(v.id); } catch { continue; }
      if (路径.join('/') === 键) 匹配.push({ 变量ID: v.id, 路径 });
    }
    if (匹配.length !== 1) fail(匹配.length ? '条件读取变量的历史分组路径不唯一：' + 键 : '条件读取变量不存在或已失效：' + 键);
    return 匹配[0];
  };
  for (const 键 of 键们) {
    const m = 旧映射.get(键);
    let r, 原样 = false;
    if (m) {
      try {
        r = { 变量ID: m.变量ID, 路径: 查询(m.变量ID) };
      } catch (e) {
        记录或抛条件读取(e, 键);
        r = m;
        原样 = true;
      }
    } else {
      try {
        r = 旧键路径(键);
      } catch (e) {
        记录或抛条件读取(e, 键);
        continue;
      }
    }
    结果.set(键, r);
    新映射.push(原样 ? r : { 键, 变量ID: r.变量ID, 路径: r.路径 });
  }
  if (新映射.length) g.条件读路径 = 新映射;
  else delete g.条件读路径;
  if (原图 && typeof 原图 === 'object' && 原图.普通剧情桥 && typeof 原图.普通剧情桥 === 'object' && !Array.isArray(原图.普通剧情桥)) {
    if (新映射.length) 原图.普通剧情桥.条件读路径 = clone(新映射);
    else delete 原图.普通剧情桥.条件读路径;
  }
  return 结果;
}

function 迁移程序根冲突(g, 原图, vars, 旧映射, 查询, 修复提示) {
  const 程序根 = new Set(变量定义(g).map(v => v.名));
  if (![...程序根].some(k => 旧映射.has(k))) return 程序根;
  const 占用 = new Set([...旧映射.keys(), ...程序根, ...bridge.读取键(g)]);
  if (Array.isArray(vars)) for (const v of vars) if (v && typeof v.title === 'string') 占用.add(v.title);
  const 表 = new Map();
  const 同步 = 键 => 表.get(键) || 键;
  const 别名 = 键 => {
    if (typeof 键 !== 'string' || !程序根.has(键) || !旧映射.has(键)) return 键;
    if (表.has(键)) return 表.get(键);
    const m = 旧映射.get(键);
    let p;
    try { p = 查询(m.变量ID); }
    catch (e) {
      if (!Array.isArray(修复提示)) throw e;
      const 基 = 键 + '〔待重绑 ' + m.变量ID + '〕';
      let 名 = 基, n = 1;
      while (占用.has(名)) {
        名 = 基 + '#' + (++n);
      }
      占用.add(名);
      旧映射.set(名, { ...m, 键: 名 });
      表.set(键, 名);
      return 名;
    }
    if(p.length===1&&p[0]===键)return 键;
    const 基 = (Array.isArray(p) ? p.filter(x => typeof x === 'string' && x).join('/') : (typeof p === 'string' ? p : '')) || 键;
    let 名 = 基;
    if (占用.has(名)) {
      const 底 = 基 + '#' + m.变量ID;
      let n = 1;
      do {
        名 = 底 + (n === 1 ? '' : '#' + n);
        n++;
      } while (占用.has(名));
    }
    占用.add(名);
    旧映射.set(名, { 键: 名, 变量ID: m.变量ID });
    表.set(键, 名);
    return 名;
  };
  const 换=(c,只同步=false)=>{
  const f=只同步?同步:别名;
  if(Array.isArray(c))return c.forEach(x=>换(x,只同步));
  if(!c||typeof c!=="object")return;
  if(c.类型==="组合"){换(c.甲,只同步);换(c.乙,只同步);return;}
  if(c.类型==="事件状态")return;
  if(c.条件们)换(c.条件们,只同步);
  if(c.恢复条件)换(c.恢复条件,只同步);
  if((c.类型==="变量比较"||(c.类型===undefined&&c.比较!==undefined))&&typeof c.变量==="string"){c.变量=f(c.变量);return;}
  if(c.类型==="是否解锁"&&typeof c.项==="string"){c.项=f(c.项);return;}
};
  const 换涉 = (x, 只同步 = false) => {
    const 转 = 只同步 ? 同步 : 别名;
    if (typeof x === 'string') return 转(x);
    if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) x[i] = 换涉(x[i], 只同步); return x; }
    if (x && typeof x === 'object') {
      if (typeof x.变量 === 'string') x.变量 = 转(x.变量);
      if (typeof x.键 === 'string') x.键 = 转(x.键);
    }
    return x;
  };
  const 连线 = Array.isArray(g?.连线) ? g.连线 : [];
  const 节点 = Array.isArray(g?.节点) ? g.节点 : [];
  const 原连线 = Array.isArray(原图?.连线) ? 原图.连线 : [];
  const 原节点 = Array.isArray(原图?.节点) ? 原图.节点 : [];
  const 连ByID = new Map(), 节ByID = new Map();
  for (const x of 原连线) if (x && x.id != null) 连ByID.set(x.id, x);
  for (const x of 原节点) if (x && x.id != null) 节ByID.set(x.id, x);
  for (const e of 连线) if (e) 换(e.条件);
  for (const n of 节点) if (n && n.id !== g.起点) 换(n.门槛);
  for (let i = 0; i < 连线.length; i++) {
    const e = 连线[i];
    if (!e) continue;
    换涉(e.涉及变量, true);
    const o = e.id != null ? (连ByID.get(e.id) || (原连线[i] && 原连线[i].id == null ? 原连线[i] : null)) : 原连线[i];
    if (o) {
      换(o.条件们, true);
      换(o.恢复条件, true);
      换涉(o.涉及变量, true);
    }
  }
  for (let i = 0; i < 节点.length; i++) {
    const n = 节点[i];
    if (!n || n.id === g.起点) continue;
    const o = n.id != null ? (节ByID.get(n.id) || (原节点[i] && 原节点[i].id == null ? 原节点[i] : null)) : 原节点[i];
    if (o && o.id !== g.起点) 换(o.门槛, true);
  }
  return 程序根;
}

function 校验布尔赋值(g, vars, objects, 重算, 修复提示) {
  const 可修复 = Array.isArray(修复提示);
  const resolve = 绑定路径查询(vars, objects, g.状态变量);
  for (const x of g.连线) {
    const b = x?.布尔赋值;
    if (b === undefined) continue;
    if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.变量ID !== 'string' || !b.变量ID.trim() || typeof b.值 !== 'boolean') {
      const 原因 = '这条连线的布尔变量绑定数据不完整或格式异常；请回到「玩家剧情选择」重新选择变量。';
      if (!可修复) fail(原因);
      记录布尔赋值提示(修复提示, g, x, typeof b?.变量ID === 'string' ? b.变量ID : '', 原因);
      continue;
    }
    let path;
    try { path = resolve(b.变量ID); }
    catch (e) {
      if (!可修复) throw e;
      记录布尔赋值提示(修复提示, g, x, b.变量ID, e);
      continue;
    }
    if (重算) b.路径 = path;
    else if (!Array.isArray(b.路径) || b.路径.length !== path.length || b.路径.some((s, i) => s !== path[i])) fail('这条连线绑定的变量路径已变化；请回到「玩家剧情选择」重新选择变量。');
  }
}

export function 列出普通剧情选择变量(variable_config, 状态变量) {
  const config = JSON.parse(variable_config);
  const a = active(config);
  const vars = a.variables || config.variables || [];
  const objects = a.objects || config.objects || [];
  const resolve = 绑定路径查询(vars, objects, 状态变量);
  const out = [];
  for (const v of vars) {
    if (!v || v.type !== "boolean" || v.enabled === false) continue;
    try {
      out.push({变量ID: v.id, 路径: resolve(v.id)});
    } catch {}
  }
  return out;
}
export function 重算布尔赋值路径(g,card,原图,修复提示){
 if (修复提示 !== undefined && !Array.isArray(修复提示)) fail('修复提示必须是数组。');
 const 连线=g?.连线;
 if(!Array.isArray(连线))return g;
 const 绑定=连线.filter(l=>l?.布尔赋值!==undefined);
 const 有映射=Array.isArray(g?.条件读路径)&&g.条件读路径.length;
 if(!绑定.length&&!有映射&&bridge.读取键(g).length===3&&是普通剧情旧单次图(g))return g;
 let config;try{config=JSON.parse(card.variable_config);}catch{fail('没有正式variable_config');}
 if (连线.some(l=>l?.短程同行) && !可声明普通同行(config,true)) fail('同名短程同行账声明冲突');
 const a=active(config),vars=a.variables||config.variables||[],objects=a.objects||config.objects||[];
 if(绑定.length) 校验布尔赋值({...g,连线:绑定},vars,objects,true,修复提示);
 重算条件读路径(g,vars,objects,原图,修复提示);
 if(!绑定.length)return g;
 const 原连线=原图?.连线||[],按ID=new Map(原连线.filter(l=>l&&l.id!=null).map(l=>[l.id,l]));
 for(let i=0;i<连线.length;i++){
  const b=连线[i]?.布尔赋值;
  if(typeof b?.变量ID!=='string')continue;
  const o=按ID.get(连线[i].id)||原连线[i];
  if(o?.布尔赋值&&typeof o.布尔赋值==='object'&&!Array.isArray(o.布尔赋值)&&o.布尔赋值.变量ID===b.变量ID&&Array.isArray(b.路径))o.布尔赋值.路径=b.路径.slice();
 }
 return g;
}
const 剧情凭据名='剧情_选项提交凭据';
export function 普通剧情凭据身份(card) {
  const 身份={id:派生变量ID(剧情凭据名),updateRule:取剧情所有权()};
  if(card?.character_openings){
    const versions=JSON.parse(card.variable_config).versions || [];
    const openingMessages=JSON.parse(card.character_openings)?.openingMessages || [];
    身份.开场版本名=openingMessages.flatMap(({id,variableVersionId})=>{
      const 名称=versions.find(版本=>版本.id===variableVersionId)?.name;
      return 名称&&versions.filter(版本=>版本.name===名称).length===1?[[id,名称]]:[];
    });
  }
  return 身份;
}
export function 校验原生声明(card,g){
 bridge.校验(g);let config;try{config=JSON.parse(card.variable_config);}catch{fail('没有正式variable_config');}
 let openings;try{openings=JSON.parse(card.character_openings||'null');}catch{fail('character_openings不是正式JSON');}
 const 版本们=剧情相关版本(config,openings),凭据=普通剧情凭据身份(),所有权=凭据.updateRule,绑定=绑定布尔ID(g);
 const 开场起点=宝可梦开场起点(card,openings);
 const defs=变量定义(g);
 if(!defs.some(d=>d.名===剧情凭据名))fail('剧情图未声明剧情_选项提交凭据');
 const 已有路径=new Map((Array.isArray(g?.条件读路径)?g.条件读路径:[]).map(x=>[x?.键,x]));
 for(const 版本 of 版本们){
  const vars=版本.variables??(版本===版本们[0]?config.variables:[])??[],objects=版本.objects??(版本===版本们[0]?config.objects:[])??[],schema=版本.schema_code??(版本===版本们[0]?config.schema_code:"")??"";
  校验布尔赋值(g,vars,objects);
  for(const id of 绑定){const v=vars.find(v=>v.id===id);if(!v||v.update_rule!==所有权)fail('布尔变量缺少程序写入保护：'+(v?.title??id));}
  for(const d of defs){
   const 凭据字段=d.名===剧情凭据名;
   const 同行字段=d.名===普通同行变量名, 发放字段=d.名===发放提示根;
   const 候选=凭据字段?vars.filter(v=>v.id===凭据.id||(!v.object_id&&v.title===剧情凭据名)):
     发放字段?vars.filter(v=>v.id===派生变量ID(发放提示根)||(!v.object_id&&v.title===发放提示根)):
     同行字段?vars.filter(v=>v.title===d.名):[vars.find(v=>v.title===d.名&&!v.object_id&&v.enabled!==false)];
   if(凭据字段&&候选.length!==1)fail('剧情选项提交凭据的同名根或同ID必须唯一');
   const v=候选[0];
    if(同行字段&&(候选.length!==1||!同行声明归本程序(v)||objects.some(o=>o.id===v.id)||
       vars.some(x=>x!==v&&x.id===v.id)||v.default_value!==''))fail('短程同行账缺少唯一有效的程序声明');
    if(!v||v.type!==(d.类型||'string'))fail('原生变量未声明'+(d.类型||'string')+'字段：'+d.名);
   if(发放字段&&(候选.length!==1||v.id!==派生变量ID(发放提示根)||v.title!==发放提示根||v.object_id||v.enabled!==true||v.default_value!==''||objects.some(o=>o.id===v.id)))fail('路线发放回执缺少唯一有效的程序声明');
   if(v.update_rule!==所有权)fail('剧情字段缺少程序写入保护：'+d.名);
   if(!schema.includes(JSON.stringify(d.名)))fail('schema未声明：'+d.名);
   if(凭据字段){
    if(v.id!==凭据.id||v.title!==剧情凭据名||v.object_id)fail('剧情选项提交凭据的稳定ID不合法');
    if(objects.some(o=>o.id===凭据.id))fail('剧情选项提交凭据的ID被分组占用');
    if(v.enabled!==true)fail('剧情选项提交凭据必须启用');
    if(v.default_value!=='')fail('剧情选项提交凭据默认值必须为空');
   }
  }
  const 校验图=clone(g);
const 初态=版本.initial_state??版本;
  const 起点=开场起点.get(版本.id);
  for(const d of 起点 ? 变量定义(g,起点) : defs){const 有=!!初态&&Object.prototype.hasOwnProperty.call(初态,d.名);if(!有||初态[d.名]!==d.初值)throw new Error(`变量版本「${版本.名??版本.名称??版本.id??"未知版本"}」的字段「${d.名}」初值应为「${d.初值}」，实际为「${有?初态[d.名]:"缺少该字段"}」`);};
  const 条件路径=重算条件读路径(校验图,vars,objects);
  for(const [键,旧] of 已有路径){const 新=条件路径.get(键);if(旧&&Array.isArray(旧.路径)&&新&&Array.isArray(新.路径)&&JSON.stringify(新.路径)!==JSON.stringify(旧.路径))fail('版本“'+(版本.name||版本.title||版本.id||'当前版本')+'”的条件读取路径与共用剧情不一致：'+键+'（应为'+新.路径.join('/')+'，g中为'+旧.路径.join('/')+'）');}
  for(const k of bridge.读取键(校验图))if(!条件路径.has(k)&&!vars.some(v=>v.title===k&&!v.object_id&&v.enabled!==false))fail('条件读取未声明变量：'+k);
 }
 const lib=JSON.parse(card.setting_library),libActive=active(lib),facts=(libActive.entries||[]).find(x=>x.id===factId);
 if(!facts||!事实正文匹配(facts.content,g)||facts.content_mode!=='ejs'||facts.agent_read_strategy!=='normal'||facts.trigger_mode!=='agent_tool')fail('正式事实EJS与作者图不一致');return true;
}
function 剧情相关版本(config,openings){
 if(!config.versions?.length)return [config];
 const out=[],已见=new Set();
 const add=(id,不存在消息)=>{
  if(已见.has(id))return;
  const v=config.versions.find(x=>x.id===id);
  if(!v)fail(不存在消息);
  已见.add(id);out.push(v);
 };
 add(config.active_version_id,'活动原生版本不存在');
 for(const m of Array.isArray(openings?.openingMessages)?openings.openingMessages:[])if(m?.variableVersionId)add(m.variableVersionId,'开场绑定的变量版本不存在：'+m.variableVersionId);
 return out;
}
export function 装配普通剧情变量版(a,g,顶层={},历史=null,开场起点){
 const defs=变量定义(g,开场起点);
 const vars=a.variables||顶层.variables||[],missing=[];
 for(const 保留名 of [剧情凭据名,发放提示根].filter(名=>defs.some(d=>d.名===名))){
  const 保留ID=派生变量ID(保留名);
  if(vars.some(v=>!v.object_id&&v.title===保留名&&v.id!==保留ID))throw new Error(`变量名冲突：「${保留名}」已被其他根变量使用`);
  if(vars.some(v=>v.id===保留ID&&(v.object_id||(!v.object_id&&v.title!==保留名))))throw new Error(`变量名冲突：「${保留名}」已被其他变量使用`);
 }
 for(const d of defs){
   if(d.名===普通同行变量名 && !可声明普通同行({variables:vars,schema_code:a.schema_code||顶层.schema_code,
     initial_state:a.initial_state||顶层.initial_state},true))fail('同名短程同行账声明冲突');
   const old=vars.find(v=>v.title===d.名&&!v.object_id);
   if(old){if(old.type!==(d.类型||'string')||old.enabled===false)fail('现有剧情变量类型冲突：'+d.名);}
   else missing.push(d);
 }
 const now=new Date().toISOString(),所有权=取剧情所有权();
 const 绑定=绑定布尔ID(g),原规则=读布尔原规则(a);
 for(const [id,r] of [...原规则])if(!绑定.has(id)){
   const v=vars.find(x=>x.id===id);
   if(v?.update_rule===所有权){
     if(r.有)v.update_rule=r.值;
     else delete v.update_rule;
   }
   原规则.delete(id);
 }
 for(const v of vars)if(绑定.has(v.id)&&v.update_rule!==所有权)原规则.set(v.id,布尔原规则项(v));
 const 根初值=new Map(defs.map(d=>[d.名,d.初值]));
 const declared=vars.map(v=>(根初值.has(v.title)&&!v.object_id)?{...v,default_value:根初值.get(v.title),update_rule:所有权}:绑定.has(v.id)?{...v,update_rule:所有权}:v);
 const 历史变量=Array.isArray(历史?.variables)?历史.variables:[];
 a.variables=declared.concat(missing.map((d,i)=>{
   let id=d.名===普通同行变量名?普通同行变量ID:派生变量ID(d.名);
   if(d.名===普通同行变量名){
     const 占用=new Set([...vars,...(a.objects||顶层.objects||[])].map(x=>x.id));
     while(占用.has(id))id+='-new';
   }
   const 旧=历史变量.find(v=>v.id===id&&v.title===d.名&&!v.object_id);
    return {id,title:d.名,object_id:'',enabled:true,type:d.类型||'string',default_value:d.初值,read_mode:[剧情凭据名,普通同行变量名,发放提示根].includes(d.名)?'on_demand':'required',description:'普通剧情桥程序权威字段；模型不自行更新',update_rule:所有权,order:vars.length+i+1,created_at:旧?.created_at||now,updated_at:旧?.updated_at||now};
 }));
 存布尔原规则(a,原规则);
 const existingSchema=a.schema_code||顶层.schema_code||'';
 const clean=expandStaticChoiceSchema(existingSchema,g,{name:a.name||a.id,variables:vars,initial_state:a.initial_state||顶层.initial_state||{}});
 const final=(missing.length||staticSchemaRoot(clean))?extendSchema(clean,defs):clean;
 a.schema_code=final;
 const 原恢复=a.__普通剧情布尔声明恢复;
 const 原文=原恢复?.发行hash===hash(existingSchema)?(原恢复?.原文??existingSchema):existingSchema;
 if(final!==existingSchema)a.__普通剧情布尔声明恢复={...(原恢复||{}),原文,发行hash:hash(final)};
 a.initial_state=Object.assign({},a.initial_state||顶层.initial_state||{});for(const d of defs)a.initial_state[d.名]=d.初值;
}

export function 准备普通剧情卡(card,g){
 if(!g)return card;bridge.校验(g);重算布尔赋值路径(g,card);const result=clone(card),config=JSON.parse(result.variable_config);

 const openings=JSON.parse(result.character_openings || 'null');
 const 版本们=剧情相关版本(config,openings),活动=版本们[0];
 const 开场起点=宝可梦开场起点(result,openings);
 for(const a of 版本们){
  const 顶层=a===活动?config:{};
  装配普通剧情变量版(a,g,顶层,null,开场起点.get(a.id));
  if (a === 活动 && a !== config && config && Object.prototype.hasOwnProperty.call(config, 布尔原规则字段)) {
    delete config[布尔原规则字段];
  }
 }
 config.variables=活动.variables;config.schema_code=活动.schema_code;config.initial_state=活动.initial_state;
 result.variable_config=JSON.stringify(config);
 // ElecKoi 通过有正文的开场应用绑定的变量版本。空工程也必须能进入起点。
 if(openings){
  const list=openings.openingMessages || [];
  const selected=list.find(m=>m.id===openings.defaultOpeningMessageId);
  if(selected && !selected.content.trim()){
   const start=g.节点.find(n=>n.id===g.起点);
   openings.openingMessages=list.map(m=>m===selected?{...m,content:start.事实,variableVersionId:m.variableVersionId||config.active_version_id}:m);
   openings.enabled=true;
  }
  openings.openingMessages=openings.openingMessages.map(m=>m.content?.trim() && !m.variableVersionId?{...m,variableVersionId:config.active_version_id}:m);
  result.character_openings=JSON.stringify(openings);
 }
 const lib=JSON.parse(result.setting_library);if(lib.versions?.length>1)fail('本阶段尚未接多设定库版本的剧情选择');const la=active(lib);
 la.entries=(la.entries||[]).filter(e=>![factId,pointerId].includes(e.id)).concat(原生条目(g));result.setting_library=JSON.stringify(lib);
 校验原生声明(result,g);return result;
}
