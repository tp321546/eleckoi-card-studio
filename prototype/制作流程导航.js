/* 切页确认前只准备票据；真正离开后才提交，过期确认不能改动新位置。 */
var 制作流程导航 = (function () {
  'use strict';
  function 可去(当前步骤, 归属, 方向) {
    if (!归属) return false;
    if (归属.种类 === '辅助') return 方向 === undefined;
    if (归属.种类 !== '步骤') return false;
    if (方向 && typeof 方向 === 'object') return 方向.点击步骤 === 归属.步骤;
    if (归属.步骤 === 当前步骤) return 方向 === undefined;
    return (方向 === 1 || 方向 === -1) && 制作流程.相邻(当前步骤, 方向) === 归属.步骤;
  }
  function 验证(选项) {
    if (!选项 || typeof 选项.工程 !== 'string' || !选项.工程.trim()) throw new TypeError('缺少工程身份');
    var 归属 = 制作流程.归属(选项.编辑器);
    if (!归属) throw new TypeError('未知编辑器');
    var 步骤 = 归属.步骤 || 选项.步骤 || 'setting';
    if (!制作流程.步骤().some(function (项) { return 项.id === 步骤; })) throw new TypeError('未知制作步骤');
    return {工程: 选项.工程, 步骤: 步骤, 编辑器: 选项.编辑器};
  }
  function 创建(选项) {
    var 状态 = 验证(选项);
    var 版本 = 0;
    var 票们 = new WeakSet();
    return Object.freeze({
      读取: function () { return {工程: 状态.工程, 步骤: 状态.步骤, 编辑器: 状态.编辑器, 版本: 版本}; },
      准备: function (目标, 方向) {
        var 归属 = 制作流程.归属(目标);
        if (!可去(状态.步骤, 归属, 方向) || 目标 === 状态.编辑器) return null;
        var 票 = Object.freeze({工程: 状态.工程, 版本: 版本, 步骤: 归属.步骤 || 状态.步骤, 编辑器: 目标});
        票们.add(票);
        return 票;
      },
      提交: function (票) {
        if (!票 || !票们.has(票)) return false;
        票们.delete(票);
        if (票.版本 !== 版本 || 票.工程 !== 状态.工程) return false;
        状态 = {工程: 票.工程, 步骤: 票.步骤, 编辑器: 票.编辑器};
        版本 += 1;
        return true;
      },
      复位: function (下一份) {
        var 已验证 = 验证(下一份);
        状态 = 已验证;
        版本 += 1;
        票们 = new WeakSet();
      }
    });
  }
  return Object.freeze({创建: 创建});
}());
