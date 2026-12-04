/* 回合静态输入的纯快照。依赖指纹用于发现变化，不是安全签名；不保存运行中的队伍或随机源。 */
(function (根) {
  'use strict';
  var own = Function.call.bind(Object.prototype.hasOwnProperty);
  var 动态 = ['环境', '我方队', '敌方队', '随机数'];
  var 引用 = Object.keys({包: 1, 规则包: 1});
  var 函数源码 = Function.call.bind(Function.prototype.toString);
  var 乘32 = Math.imul;
  function 错(话) { throw new TypeError('战斗输入快照：' + 话); }
  function 放(对象, 键, 值) {
    Object.defineProperty(对象, 键, { value: 值, enumerable: true, configurable: true, writable: true });
  }
  function 普通对象(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
    var p = Object.getPrototypeOf(x);
    if (p === null) return true;
    var d = Object.getOwnPropertyDescriptor(p, 'constructor');
    return Object.getPrototypeOf(p) === null && !!d && own(d, 'value') &&
      typeof d.value === 'function' && 函数源码(d.value) === 'function Object() { [native code] }';
  }
  function 字段(x, 路径, 数组) {
    if (Object.getOwnPropertySymbols(x).length) 错(路径 + ' 不支持Symbol字段');
    var ds = Object.getOwnPropertyDescriptors(x), keys = Object.keys(ds);
    keys.forEach(function (k) {
      var d = ds[k];
      if (!own(d, 'value')) 错(路径 + '.' + k + ' 不允许访问器');
      if (数组 && k === 'length') return;
      if (!d.enumerable) 错(路径 + '.' + k + ' 不支持隐藏字段');
    });
    return ds;
  }
  /* 使用带类型的稳定表示；对象键排序，数组保持次序，函数用真实源码。
     同时复制JSON数据，禁止JSON.stringify会悄悄丢弃的值。 */
  function 检查(x, 可函数, 路径, 栈, 不复制) {
    var t = typeof x;
    if (x === null) return { 值: null, 文: 'null', 函数: false };
    if (t === 'string' || t === 'boolean') return { 值: x, 文: JSON.stringify(x), 函数: false };
    if (t === 'number') {
      if (!Number.isFinite(x)) 错(路径 + ' 不支持非有限数');
      return { 值: x, 文: Object.is(x, -0) ? '["number","-0"]' : JSON.stringify(x), 函数: false };
    }
    if (t === 'function') {
      if (!可函数) 错(路径 + ' 不允许函数');
      // 函数自身的可配置数据也不能静默忽略。标准自有元数据由源码代表。
      var fd = Object.getOwnPropertyDescriptors(x);
      if (Object.getOwnPropertySymbols(x).length) 错(路径 + ' 函数不支持Symbol字段');
      Object.keys(fd).forEach(function (k) {
        if (!own(fd[k], 'value')) 错(路径 + ' 函数不允许访问器 ' + k);
        if (!['length', 'name', 'arguments', 'caller', 'prototype'].includes(k)) 错(路径 + ' 函数有额外字段 ' + k);
      });
      return { 值: null, 文: '["function",' + JSON.stringify(函数源码(x)) + ']', 函数: true };
    }
    if (t !== 'object') 错(路径 + ' 不支持 ' + t);
    if (栈.has(x)) 错(路径 + ' 存在循环引用');
    var arr = Array.isArray(x);
    if (!arr && !普通对象(x)) 错(路径 + ' 只允许普通对象或数组');
    栈.add(x);
    try {
      var ds = 字段(x, 路径, arr), keys = Object.keys(ds), out = 不复制 ? null : arr ? [] : {}, parts = [], 有函数 = false;
      if (arr) {
        var len = ds.length.value;
        if (keys.length !== len + 1) 错(路径 + ' 不支持稀疏数组或额外数组字段');
        for (var i = 0; i < len; i++) {
          if (!own(ds, String(i))) 错(路径 + ' 不支持稀疏数组');
          var a = 检查(ds[String(i)].value, 可函数, 路径 + '[' + i + ']', 栈, 不复制);
          if (!不复制) out.push(a.值); parts.push(a.文); 有函数 = 有函数 || a.函数;
        }
        return { 值: out, 文: '["array",[' + parts.join(',') + ']]', 函数: 有函数 };
      }
      keys.sort().forEach(function (k) {
        var a = 检查(ds[k].value, 可函数, 路径 + '.' + k, 栈, 不复制);
        if (!不复制) 放(out, k, a.值); parts.push('[' + JSON.stringify(k) + ',' + a.文 + ']'); 有函数 = 有函数 || a.函数;
      });
      return { 值: out, 文: '["object",[' + parts.join(',') + ']]', 函数: 有函数 };
    } finally { 栈.delete(x); }
  }
  /* 与检查().文逐字符相同的v1编码，直接进入哈希；不拼接整包文本或复制依赖。 */
  function 流式指纹(x, 路径) {
    var a = 2166136261, b = 3335557771, len = 0, 有函数 = false, 栈 = new Set(), 缓冲 = '';
    function 哈希块(文) {
      for (var i = 0; i < 文.length; i++) {
        var c = 文.charCodeAt(i);
        a = 乘32(a ^ c, 16777619) >>> 0;
        b = 乘32(b ^ c, 2246822519) >>> 0;
      }
    }
    function 刷() { if (缓冲) { 哈希块(缓冲); 缓冲 = ''; } }
    function 写(文) {
      len += 文.length;
      // 最多8Ki UTF-16单元的小缓冲；大标量直接扫描，不拼成整个依赖的稳定字符串。
      if (文.length >= 8192) { 刷(); 哈希块(文); return; }
      if (缓冲.length + 文.length > 8192) 刷();
      缓冲 += 文;
    }
    function 走(v, p) {
      var t = typeof v;
      if (v === null) { 写('null'); return; }
      if (t === 'string' || t === 'boolean') { 写(JSON.stringify(v)); return; }
      if (t === 'number') {
        if (!Number.isFinite(v)) 错(p + ' 不支持非有限数');
        写(Object.is(v, -0) ? '["number","-0"]' : JSON.stringify(v)); return;
      }
      if (t === 'function') {
        // 沿用原函数校验，不读取访问器或丢弃额外函数字段。
        var f = 检查(v, true, p, 栈, true);
        有函数 = true; 写(f.文); return;
      }
      if (t !== 'object') 错(p + ' 不支持 ' + t);
      if (栈.has(v)) 错(p + ' 存在循环引用');
      var arr = Array.isArray(v);
      if (!arr && !普通对象(v)) 错(p + ' 只允许普通对象或数组');
      栈.add(v);
      try {
        var ds = 字段(v, p, arr), keys = Object.keys(ds);
        if (arr) {
          var n = ds.length.value;
          if (keys.length !== n + 1) 错(p + ' 不支持稀疏数组或额外数组字段');
          写('["array",[');
          for (var i = 0; i < n; i++) {
            if (!own(ds, String(i))) 错(p + ' 不支持稀疏数组');
            if (i) 写(','); 走(ds[String(i)].value, p + '[' + i + ']');
          }
          写(']]'); return;
        }
        keys.sort(); 写('["object",[');
        keys.forEach(function (k, i) {
          if (i) 写(','); 写('['); 写(JSON.stringify(k)); 写(',');
          走(ds[k].value, p + '.' + k); 写(']');
        });
        写(']]');
      } finally { 栈.delete(v); }
    }
    走(x, 路径);
    刷();
    return { 指纹: { hash1: a, hash2: b, 长度: len }, 函数: 有函数 };
  }
  function 对象字段(x, 路径) {
    if (!普通对象(x)) 错(路径 + ' 必须是普通对象');
    return 字段(x, 路径, false);
  }
  function 建立(options) {
    var ds = 对象字段(options, 'options'), 值 = {}, 依赖 = {}, 省略 = [];
    Object.keys(ds).sort().forEach(function (k) {
      if (动态.includes(k)) { 省略.push(k); return; }
      var a = 流式指纹(ds[k].value, 'options.' + k);
      if (引用.includes(k) || a.函数) 放(依赖, k, a.指纹);
      else 放(值, k, 检查(ds[k].value, false, 'options.' + k, new Set()).值);
    });
    return { version: 1, 值: 值, 依赖: 依赖, 省略: 省略 };
  }
  function 还原(snapshot, currentReferenceOptions) {
    var sd = 对象字段(snapshot, 'snapshot');
    if (Object.keys(sd).sort().join('|') !== ['version', '依赖', '值', '省略'].sort().join('|') || sd.version.value !== 1) 错('快照版本或字段无效');
    var vd = 对象字段(sd.值.value, 'snapshot.值'), dd = 对象字段(sd.依赖.value, 'snapshot.依赖');
    var omitted = 检查(sd.省略.value, false, 'snapshot.省略', new Set()).值;
    if (!Array.isArray(omitted) || omitted.some(function (k) { return !动态.includes(k); }) || new Set(omitted).size !== omitted.length) 错('省略字段无效');
    var seen = new Set(omitted), out = {};
    Object.keys(vd).forEach(function (k) {
      if (seen.has(k) || 动态.includes(k) || 引用.includes(k)) 错('快照字段冲突 ' + k);
      seen.add(k); 放(out, k, 检查(vd[k].value, false, 'snapshot.值.' + k, new Set()).值);
    });
    var cd = 对象字段(currentReferenceOptions, 'currentReferenceOptions');
    Object.keys(dd).forEach(function (k) {
      if (seen.has(k) || 动态.includes(k)) 错('快照字段冲突 ' + k);
      seen.add(k);
      var fp = 对象字段(dd[k].value, 'snapshot.依赖.' + k);
      if (Object.keys(fp).sort().join('|') !== ['hash1', 'hash2', '长度'].sort().join('|')) 错('依赖指纹字段无效 ' + k);
      ['hash1', 'hash2'].forEach(function (n) { if (!Number.isInteger(fp[n].value) || fp[n].value < 0 || fp[n].value > 4294967295) 错('依赖指纹无效 ' + k); });
      if (!Number.isSafeInteger(fp.长度.value) || fp.长度.value < 0) 错('依赖长度无效 ' + k);
      if (!own(cd, k)) 错('缺少引用依赖 ' + k);
      var actual = 流式指纹(cd[k].value, 'currentReferenceOptions.' + k).指纹;
      if (actual.hash1 !== fp.hash1.value || actual.hash2 !== fp.hash2.value || actual.长度 !== fp.长度.value) 错('引用依赖已变化 ' + k);
      放(out, k, cd[k].value);
    });
    omitted.forEach(function (k) { if (own(cd, k)) 放(out, k, cd[k].value); });
    return out;
  }
  var API = { 建立: 建立, 还原: 还原 };
  根.战斗输入快照 = API;
  if (typeof module === 'object' && module && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
