/* 宝可梦称呼只生成数据候选。正式存档与演出由调用方确认。 */
(function (root) {
  'use strict';
  const fields=['正式昵称','玩家称呼'];
  const idPattern=/^[\p{L}\p{N}][\p{L}\p{M}\p{N}_.:-]{0,95}$/u;
  const temporary=/^(?:battle-enemy-|wild-)/i;
  const invalidName=/[\p{Cc}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ud800-\udfff@%<>=/]/u;
  const own=(x,k)=>Object.hasOwn(x,k);
  const clone=x=>JSON.parse(JSON.stringify(x));

  function reject(reason){throw new Error('昵称账：'+reason);}
  function object(x,allowed,required=allowed){
    if(!x || typeof x!=='object' || Array.isArray(x) ||
      Object.keys(x).some(k=>!allowed.includes(k)) || required.some(k=>!own(x,k)))reject('字段不符合合同');
  }
  function id(x){
    if(typeof x!=='string' || x.trim()!==x || !idPattern.test(x))reject('需要稳定标识');
    return x;
  }
  function name(value){
    if(value===null)return null;
    if(typeof value!=='string' || invalidName.test(value))reject('昵称包含非法字符或格式');
    const normalized=value.normalize('NFC').trim();
    if(!normalized || [...normalized].length>24)reject('昵称须有1至24个字符，清除请用null');
    return normalized;
  }
  function target(value){
    object(value,['域','个体ID','主人ID'],['域','个体ID']);
    const 个体ID=id(value.个体ID);
    if(temporary.test(个体ID))reject('临时个体不能写永久昵称');
    if(value.域==='己方' && !own(value,'主人ID'))return {域:'己方',个体ID};
    if(value.域==='外部' && own(value,'主人ID'))return {域:'外部',主人ID:id(value.主人ID),个体ID};
    reject('个体所属身份错误');
  }
  const key=t=>JSON.stringify(t);
  function scope(input){
    const 卡域=id(input?.卡域);
    if(!Array.isArray(input.登记))reject('缺少正式个体登记');
    const subjects=new Map();
    for(const entry of input.登记){
      object(entry,['目标','永久','档','允许改正式昵称'],['目标','永久','档']);
      const t=target(entry.目标), k=key(t);
      if(entry.永久!==true || !entry.档 || entry.档.个体ID!==t.个体ID)reject('登记对象与永久个体ID不符');
      if(subjects.has(k))reject('同一永久个体登记重复');
      subjects.set(k,{目标:t,档:entry.档,允许改正式昵称:entry.允许改正式昵称===true});
    }
    return {卡域,subjects};
  }
  function registered(ctx,t){
    const subject=ctx.subjects.get(key(t));
    if(!subject)reject('目标不在本卡的正式登记范围');
    return subject;
  }
  function field(t,value){
    if(!fields.includes(value) || t.域==='己方' && value!=='正式昵称')reject('昵称字段与权限域不符');
    return value;
  }
  function request(r){
    object(r,['会话ID','用户消息ID','本地候选ID','目标','字段','新值'],['会话ID','目标','字段','新值']);
    if(own(r,'用户消息ID')===own(r,'本地候选ID'))reject('须指定一种操作身份');
    const 目标=target(r.目标), k=own(r,'用户消息ID')?'用户消息ID':'本地候选ID';
    const op=id(r[k]);
    if(k==='本地候选ID' && !/^name-action:[0-9a-f]{16}$/.test(op))reject('本地候选身份格式不符');
    return {会话ID:id(r.会话ID),[k]:op,目标,字段:field(目标,r.字段),新值:name(r.新值)};
  }
  const operationKey=r=>JSON.stringify([r.会话ID,own(r,'用户消息ID')?'用户消息ID':'本地候选ID',r.用户消息ID??r.本地候选ID]);
  function book(raw,卡域){
    if(raw===null || raw===undefined || raw==='')return {版本:1,卡域,外部称呼:[],操作:[]};
    let b;
    try{b=typeof raw==='string'?JSON.parse(raw):raw;}catch{reject('存档JSON无法读取');}
    object(b,['版本','卡域','外部称呼','操作']);
    if(b.版本!==1 || b.卡域!==卡域 || !Array.isArray(b.外部称呼) || !Array.isArray(b.操作))reject('存档版本、卡域或字段不符');
    const targets=new Set(),operations=new Set();
    const 外部称呼=b.外部称呼.map(row=>{
      object(row,['目标',...fields],['目标']);
      const 目标=target(row.目标),k=key(目标);
      if(目标.域!=='外部' || targets.has(k) || fields.every(f=>!own(row,f)))reject('外部昵称记录异常');
      targets.add(k);
      const r={目标};
      for(const f of fields)if(own(row,f))r[f]=name(row[f]);
      return r;
    });
    const 操作=b.操作.map(row=>{
      object(row,['请求','旧值']);
      const r=request(row.请求),k=operationKey(r);
      if(operations.has(k))reject('昵称操作ID重复');
      operations.add(k);
      return {请求:r,旧值:name(row.旧值)};
    });
    return {版本:1,卡域,外部称呼,操作};
  }
  function externalRow(b,t){
    return b.外部称呼.find(row=>key(row.目标)===key(t));
  }
  function names(b,s){
    const row=s.目标.域==='外部'?externalRow(b,s.目标):null;
    return {
      正式昵称:row && own(row,'正式昵称')?row.正式昵称:name(s.档.昵称??null),
      玩家称呼:row?.玩家称呼??null,
    };
  }

  function 变更昵称(旧账,上下文,输入){
    const ctx=scope(上下文), b=book(旧账,ctx.卡域), r=request(输入);
    const subject=registered(ctx,r.目标);
    const existing=b.操作.find(row=>operationKey(row.请求)===operationKey(r));
    if(existing){
      if(key(existing.请求)!==key(r))reject('同一请求已经用于其他命名');
      return {账:b,重复:true,需写:false,有变化:false,队盒补丁:null};
    }
    if(r.目标.域==='外部' && r.字段==='正式昵称' && !subject.允许改正式昵称)reject('没有外部主人命名授权');
    const old=names(b,subject)[r.字段], 有变化=old!==r.新值;
    let 队盒补丁=null;
    if(有变化 && r.目标.域==='己方')队盒补丁={个体ID:r.目标.个体ID,昵称:r.新值};
    if(有变化 && r.目标.域==='外部'){
      let row=externalRow(b,r.目标);
      if(!row){row={目标:r.目标};b.外部称呼.push(row);}
      row[r.字段]=r.新值;
    }
    // 即使是相同称呼，第一次操作也要保留幂等凭据，迟到重放不能覆盖后续命名。
    b.操作.push({请求:r,旧值:old});
    return {账:b,重复:false,需写:true,有变化,队盒补丁};
  }

  function 投影昵称(旧账,上下文,对象){
    const ctx=scope(上下文), b=book(旧账,ctx.卡域), s=registered(ctx,target(对象));
    const 当前=names(b,s), 档=clone(s.档);
    if(当前.正式昵称===null)delete 档.昵称;
    else 档.昵称=当前.正式昵称;
    if(当前.玩家称呼===null)delete 档.玩家称呼;
    else 档.玩家称呼=当前.玩家称呼;
    return {档,...当前};
  }

  function 解析称呼(旧账,上下文,文字){
    const ctx=scope(上下文), b=book(旧账,ctx.卡域), match=x=>typeof x==='string'?x.normalize('NFC').trim():'';
    const 词=match(文字), 目标们=[];
    if(词)for(const s of ctx.subjects.values()){
      const 当前=names(b,s);
      const aliases=Array.isArray(s.档.别名)?s.档.别名:[];
      if([s.档.名,s.档.原名,当前.正式昵称,当前.玩家称呼,...aliases].some(x=>match(x)===词))目标们.push(s.目标);
    }
    return {状态:目标们.length===1?'唯一':目标们.length>1?'歧义':'未找到',目标们};
  }

  root.宝可梦称呼 = Object.freeze({变更昵称,投影昵称,解析称呼,规范昵称:name});
})(typeof window!=='undefined'?window:globalThis);
