/* 主步骤与就地编辑位置分开管理；不读写作者数据或 DOM。 */
var 制作流程会话 = (function () {
  'use strict';
  function 验证(选项) {
    if (!选项 || typeof 选项.工程 !== 'string' || !选项.工程.trim()) {
      throw new TypeError('缺少工程身份');
    }
    var 有步骤 = 制作流程.步骤().some(function (项) { return 项.id === 选项.步骤; });
    if (!有步骤) throw new TypeError('未知制作步骤');
    return {工程: 选项.工程, 步骤: 选项.步骤};
  }
  function 创建(选项) {
    var 初始 = 验证(选项);
    var 工程 = 初始.工程;
    var 步骤 = 初始.步骤;
    var 版本 = 0;
    var 编辑器 = null;
    var 对象ID = null;
    var 栈 = [];
    return Object.freeze({
      读取: function () {
        return {工程: 工程, 步骤: 步骤, 版本: 版本, 编辑器: 编辑器, 对象ID: 对象ID};
      },
      移动: function (方向) {
        if (栈.length) return false;
        var 下一步 = 制作流程.相邻(步骤, 方向);
        if (!下一步) return false;
        步骤 = 下一步;
        编辑器 = null;
        对象ID = null;
        版本 += 1;
        return true;
      },
      // 当前主步骤内切换编辑页不入返回栈；关联对象仍用打开/返回。
      选择编辑器: function (目标) {
        if (栈.length) return false;
        var 归属 = 制作流程.归属(目标);
        if (!归属 || 归属.种类 !== '步骤' || 归属.步骤 !== 步骤) return false;
        if (编辑器 === 目标 && 对象ID === null) return false;
        编辑器 = 目标;
        对象ID = null;
        版本 += 1;
        return true;
      },
      打开: function (目标) {
        if (!目标) return false;
        var 归属 = 制作流程.归属(目标.编辑器);
        if (!归属) return false;
        var id = 目标.对象ID === undefined ? null : 目标.对象ID;
        if (id !== null && (typeof id !== 'string' || !id.trim())) return false;
        // 跨步只能编辑指定对象，不能把另一步整页伪装成就地编辑。
        if (归属.种类 === '步骤' && 归属.步骤 !== 步骤 && id === null) return false;
        if (编辑器 === 目标.编辑器 && 对象ID === id) return false;
        栈.push([编辑器, 对象ID]);
        编辑器 = 目标.编辑器;
        对象ID = id;
        版本 += 1;
        return true;
      },
      返回: function () {
        if (栈.length === 0) return false;
        var 上层 = 栈.pop();
        编辑器 = 上层[0];
        对象ID = 上层[1];
        版本 += 1;
        return true;
      },
      复位: function (下一工程) {
        var 有效 = 验证(下一工程);
        工程 = 有效.工程;
        步骤 = 有效.步骤;
        编辑器 = null;
        对象ID = null;
        栈 = [];
        版本 += 1;
      }
    });
  }
  return Object.freeze({创建: 创建});
}());
