(function (root) {
  'use strict';
  function 普通(o) {
    if (!o || typeof o !== 'object') throw new TypeError('须普通数据对象');
    const p = Object.getPrototypeOf(o), d = p && Object.getOwnPropertyDescriptor(p, 'constructor');
    if (!p || Object.getPrototypeOf(p) !== null || !d || !('value' in d) || typeof d.value !== 'function' || Function.prototype.toString.call(d.value) !== Function.prototype.toString.call(Object)) throw new TypeError('须普通数据对象');
    for (const k of Reflect.ownKeys(o)) {
      const own = Object.getOwnPropertyDescriptor(o, k);
      if (typeof k !== 'string' || !own.enumerable || !('value' in own)) throw new TypeError('拒绝隐藏字段或访问器');
    }
  }
  function 字段(o, keys) {
    普通(o);
    const actual = Object.keys(o);
    if (actual.length !== keys.length || keys.some(k => !Object.hasOwn(o,k)) || actual.some(k => !keys.includes(k))) throw new TypeError('字段必须明确且无未知项');
  }
  function 身份(id) {
    if (typeof id !== 'string' || !id || id.trim() !== id || /[\u0000-\u001f\u007f]/.test(id)) throw new TypeError('缺少稳定个体ID');
    return id;
  }
  function 规范(r) {
    字段(r, ['个体ID','亲密','初值来源']);
    const id = 身份(r.个体ID), source = r.初值来源;
    普通(source);
    let origin;
    if (source.种类 === '作者配置') {
      字段(source,['种类','配置ID']); 身份(source.配置ID); 值合法(r.亲密);
      origin = Object.freeze({种类:'作者配置',配置ID:source.配置ID});
    } else if (source.种类 === '待录') {
      字段(source,['种类']);
      if (r.亲密 !== null) throw new TypeError('待录须显式null');
      origin = Object.freeze({种类:'待录'});
    } else throw new TypeError('无已确认初值来源');
    return Object.freeze({个体ID:id,亲密:r.亲密,初值来源:origin});
  }
  function 取值(records, id) {
    身份(id);
    if (!Array.isArray(records)) throw new TypeError('须个体记录数组');
    const index = new Map();
    for (let i=0;i<records.length;i++) {
      const d = Object.getOwnPropertyDescriptor(records,String(i));
      if (!d || !('value' in d)) throw new TypeError('拒绝稀疏数组或访问器');
      const r = 规范(d.value);
      if (index.has(r.个体ID)) throw new TypeError('重复个体ID');
      index.set(r.个体ID,r);
    }
    if (!index.has(id)) throw new TypeError('个体未登记');
    const value = index.get(id).亲密;
    if (value === null) throw new TypeError('初值待录');
    return value;
  }
  function 值合法(v){if(typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=255)return v;throw new TypeError()}// END
  function 变更(old,delta){
 const r=规范(old),前=r.亲密;
 if(前===null)throw Error("待录");
 if(typeof delta!=="number"||!Number.isSafeInteger(delta))throw Error("delta");
 let 后;
 if(delta>0)后=delta>255-前?255:前+delta;
 else 后=delta<-前?0:前+delta;
 const 记录=规范({...r,亲密:后});
 return Object.freeze({记录,前,后,变化:后!==前});
}
// END B
  function 资格结果(v){值合法(v);const y=v>=200;return Object.freeze({解锁:y,主动:Object.freeze(y?['bond:dodge','bond:endure']:[]),被动:Object.freeze(y?['bond:revive']:[])})}
// END

  function 资格(record, options) {
    字段(options,['模式','mod_bond']);
    if (!['pokemon','generic','cultivation'].includes(options.模式) || typeof options.mod_bond !== 'boolean') throw new TypeError('须明确模式和boolean开关');
    // 关闭或非PK时不触碰record，不能靠预置数据激活额外神技。
    if (options.模式 !== 'pokemon' || !options.mod_bond) return 资格结果(0);
    const r=规范(record);
    if (r.亲密 === null) throw new TypeError('初值待录');
    return 资格结果(r.亲密);
  }
  function 威力(record, moveID, options) {
    字段(options,['模式']);
    if (options.模式 !== 'pokemon') throw new TypeError('仅pokemon采用亲密威力');
    if (!['mv_return','mv_frustration'].includes(moveID)) throw new TypeError('非亲密度招式ID');
    const r=规范(record);
    if (r.亲密 === null) throw new TypeError('初值待录');
    return Math.max(1,Math.min(102,Math.floor((moveID === 'mv_return' ? r.亲密 : 255-r.亲密)/2.5)));
  }
  // 阶段是表现口径；边界是各档起点，不影响成长、威力或神技资格。
  const 阶段表 = Object.freeze([
    {到:0, 名:'陌生', 话:'它还不怎么认你'},
    {到:50, 名:'习惯', 话:'它认得你的声音'},
    {到:100, 名:'亲近', 话:'它愿意为你多跑两步'},
    {到:150, 名:'信任', 话:'它会回头确认你在不在'},
    {到:200, 名:'依赖', 话:'它把你当成自己人'},
    {到:255, 名:'一心', 话:'它眼里只有你'}
  ].map(Object.freeze));
  // 生成的 EJS 沙箱传入同一张阶段表，不访问浏览器全局。
  function 阶段(值, 表 = 阶段表) {
    if (!Number.isInteger(值) || 值 < 0 || 值 > 255) return null;
    for (let i = 表.length - 1; i >= 0; i--) {
      if (值 >= 表[i].到) return 表[i];
    }
    return null;
  }
  function 规范预设(preset) {
    字段(preset,['值','配置ID']);
    身份(preset.配置ID);值合法(preset.值);
    return Object.freeze({值:preset.值,配置ID:preset.配置ID});
  }
  root.亲密度 = Object.freeze({规范,取值,变更,资格,威力,规范预设,阶段,阶段表});
})(window);

