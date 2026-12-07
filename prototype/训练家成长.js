(function (root) {
  'use strict';
  const 境界表 = ['新手', '初级', '中级', '高级', '资深', '专业', '天王级', '冠军级'];
  const 属性 = ['攻击', '防御', '特攻', '特防', '速度'];
  const 能力表 = { aura: ['波导', '防御', '特防'], psychic: ['超能', '特攻', '特防'], viridian: ['常磐', '攻击', '特攻'] };
  function 普通(o) {
    if (!o || typeof o !== 'object') throw new TypeError('必须是普通对象');
    const p = Object.getPrototypeOf(o);
    const ctor = p && Object.getOwnPropertyDescriptor(p, 'constructor');
    if (!p || Object.getPrototypeOf(p) !== null || !ctor || !('value' in ctor) || typeof ctor.value !== 'function' || Function.prototype.toString.call(ctor.value) !== Function.prototype.toString.call(Object) || Object.prototype.toString.call(o) !== '[object Object]') throw new TypeError('必须是普通对象');
    for (const k of Reflect.ownKeys(o)) {
      const d = Object.getOwnPropertyDescriptor(o, k);
      if (typeof k !== 'string' || !d.enumerable || !('value' in d)) throw new TypeError('只接受可枚举数据字段');
    }
  }
  function 字段(o, keys) {
    普通(o);
    if (Object.keys(o).some(k => !keys.includes(k))) throw new TypeError('未知字段');
  }
  const 能力中文映射 = { 波导: 'aura', 超能: 'psychic', 常磐: 'viridian' };
  function 规范(r) {
    字段(r, ['id', '等级', '能力', '境界']);
    if (typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(r.id)) throw new TypeError('非法稳定ID');
    if (typeof r.等级 !== 'number' || !Number.isInteger(r.等级) || r.等级 < 1 || r.等级 > 8) throw new RangeError('等级须为1..8整数');
    if (!Array.isArray(r.能力)) throw new TypeError('能力须为数组');
    const 能力 = [];
    for (let i = 0; i < r.能力.length; i++) {
      const d = Object.getOwnPropertyDescriptor(r.能力, String(i));
      const raw = d && ('value' in d) && typeof d.value === 'string' ? d.value.trim() : '';
      const cid = Object.hasOwn(能力中文映射, raw) ? 能力中文映射[raw] : raw;
      if (!cid || !Object.hasOwn(能力表, cid)) throw new TypeError('未知能力');
      if (!能力.includes(cid)) 能力.push(cid);
    }
    if (r.境界 !== undefined && r.境界 !== 境界表[r.等级 - 1]) throw new TypeError('境界与等级不符');
    return Object.freeze({ id: r.id, 等级: r.等级, 能力: Object.freeze(能力), 境界: 境界表[r.等级 - 1] });
  }
  function 规范规则(r) {
    if (r === undefined) {
      r = { 等级差每阶百分比: 10, 能力加成: {} };
      for (const id of Object.keys(能力表)) r.能力加成[id] = Object.fromEntries(属性.map(k => [k, 能力表[id].slice(1).includes(k) ? 1 : 0]));
    }
    字段(r, ['等级差每阶百分比', '能力加成']);
    function 整数(n, max) { if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > max) throw new RangeError('成长规则须为范围内整数'); return n; }
    const 比例 = 整数(r.等级差每阶百分比, 100), 加成 = {};
    字段(r.能力加成, Object.keys(能力表));
    for (const id of Object.keys(能力表)) {
      字段(r.能力加成[id], 属性);
      加成[id] = Object.freeze(Object.fromEntries(属性.map(k => [k, 整数(r.能力加成[id][k], 6)])));
    }
    return Object.freeze({ 等级差每阶百分比: 比例, 能力加成: Object.freeze(加成) });
  }
  function 升级(old, claim) {
    const a = 规范(old), b = 规范(claim);
    if (a.id !== b.id) throw new TypeError('训练家ID不一致');
    if (b.等级 < a.等级) throw new RangeError('禁止降级');
    const 记录 = 规范({ id: a.id, 等级: b.等级, 能力: [...a.能力, ...b.能力] });
    const 变化 = 记录.等级 !== a.等级 || 记录.能力.length !== a.能力.length;
    return Object.freeze({ 记录, 变化 });
  }
  function 对战投影(input) {
    字段(input, ['我方', '敌方', '等级开启', '能力开启', '成长规则']);
    const 规则 = 规范规则(input.成长规则);
    if (typeof input.等级开启 !== 'boolean' || typeof input.能力开启 !== 'boolean') throw new TypeError('开关必须明确');
    const 我方 = input.我方 === null ? null : 规范(input.我方), 敌方 = input.敌方 === null ? null : 规范(input.敌方);
    function 侧(a, b) {
      const 五维倍 = input.等级开启 && a && b ? (100 + Math.max(0, a.等级 - b.等级) * 规则.等级差每阶百分比) / 100 : 1;
      const 基础等级 = Object.fromEntries(属性.map(k => [k, 0]));
      if (input.能力开启 && a) for (const id of a.能力) for (const k of 属性) 基础等级[k] += 规则.能力加成[id][k];
      const 能力贡献 = [];
      if (input.能力开启 && a) for (const id of a.能力) for (const stat of 属性) if (规则.能力加成[id][stat]) 能力贡献.push(Object.freeze({ id, name: 能力表[id][0], stat, baseContribution: 规则.能力加成[id][stat] }));
      return Object.freeze({ 训练家: a, 五维倍, 基础等级: Object.freeze(基础等级), 能力贡献: Object.freeze(能力贡献) });
    }
    return Object.freeze({ 我方: 侧(我方, 敌方), 敌方: 侧(敌方, 我方), 等级开启: input.等级开启, 能力开启: input.能力开启, 成长规则: 规则 });
  }
  function 五维(基准, 倍) {
    普通(基准);
    if (typeof 倍 !== 'number' || !Number.isFinite(倍) || 倍 < 1 || 倍 > 8) throw new RangeError('非法五维倍');
    const out = { ...基准 };
    for (const k of 属性) {
      if (typeof 基准[k] !== 'number' || !Number.isFinite(基准[k]) || 基准[k] < 0) throw new TypeError('五维必须是有限非负数');
      out[k] = Math.floor(基准[k] * 倍);
      if (!Number.isFinite(out[k])) throw new RangeError('五维溢出');
    }
    return Object.freeze(out);
  }
  function 上下文(snapshot) {
    // 只采纳原始训练家快照与显式开关，重建事实，拒绝信任调用者的派生倍率。
    字段(snapshot, ['我方', '敌方', '等级开启', '能力开启', '成长规则']);
    const p = 对战投影({ 我方: snapshot.我方.训练家, 敌方: snapshot.敌方.训练家, 等级开启: snapshot.等级开启, 能力开启: snapshot.能力开启, 成长规则: snapshot.成长规则 });
    const 句子 = [p.等级开启 ? '训练家等级加成已开启。' : '训练家等级加成已关闭，双方非HP五维倍率均为1。', p.能力开启 ? '训练家能力加成已开启。' : '训练家能力加成已关闭，能力基础贡献均为零。'];
    for (const side of ['我方', '敌方']) {
      const s = p[side];
      if (s.训练家 === null) { 句子.push(side + '为野生或无训练家，非HP五维倍率为1，无训练家能力贡献。'); continue; }
      const 名 = s.训练家.能力.map(id => 能力表[id][0]).join('、') || '无';
      句子.push(side + '训练家境界为' + s.训练家.境界 + '，能力为' + 名 + '；非HP五维倍率为' + s.五维倍 + '。');
      if (p.能力开启) 句子.push(side + '能力基础贡献：' + 属性.map(k => k + '+' + s.基础等级[k]).join('、') + '；与临时能力等级合并后限于负六至正六，实际生效按本次结果。');
    }
    const 差 = p.我方.训练家 && p.敌方.训练家 ? p.我方.训练家.等级 - p.敌方.训练家.等级 : 0;
    if (Math.abs(差) >= 3) 句子.push(差 > 0 ? '我方训练家境界明显高于敌方，敌方明显低于我方。' : '敌方训练家境界明显高于我方，我方明显低于敌方。');
    return Object.freeze({ 句子: Object.freeze(句子) });
  }
  function 演出(快照,身份) {
    if(!快照 || (!快照.等级开启 && !快照.能力开启))return Object.freeze([]);
    const p=对战投影(快照),话=[];
    for(const k of ['我方','敌方']){
      const side=p[k],r=side.训练家,n=身份&&身份[k];
      if(!r){话.push(k+'为野生，没有训练家指挥或训练家加成。');continue;}
      const who=n&&n.id===r.id&&typeof n.名==='string'?n.名:k+'训练家';
      话.push(k+'训练家'+(who===k?'':who)+'的境界为'+r.境界+'。');
      if(p.能力开启)话.push(r.能力.length?'其已登记能力：'+r.能力.map(id=>能力表[id][0]).join('、')+'。':'没有已登记能力加成。');
    }
    if(p.我方.训练家&&p.敌方.训练家){const diff=p.我方.训练家.等级-p.敌方.训练家.等级;if(Math.abs(diff)>=3)话.push((diff>0?'我方训练家境界明显高于敌方':'敌方训练家境界明显高于我方')+(p.等级开启?(diff>0?'；本场我方非生命能力获得等级差优势。':'；本场敌方非生命能力获得等级差优势。'):'；本场等级差加成已关闭。'));}
    话.push('以上仅为本场固定训练家条件；是否命中、实际影响和伤势只按本次已保存结果，不据境界或情绪另算战果。');return Object.freeze(话);
  }
  function 境界们() { return Object.freeze(境界表.slice()); }
  function 能力们() { return Object.freeze(Object.keys(能力表).map(function(id){return Object.freeze({id:id,名:能力表[id][0]});})); }
  root.训练家成长 = Object.freeze({ 规范, 规范规则, 升级, 对战投影, 五维, 上下文, 演出, 境界们, 能力们 });
})(window);
