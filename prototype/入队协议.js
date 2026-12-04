/* ============================================================
   入队协议.js · `入队协议.校验 / 判定` 的薄别名（T29）
   ------------------------------------------------------------
   `输出协议.js` 的注释一直说「判断交给 入队协议.校验」，但这个文件以前
   不存在。真正的规则在 `剧情事件.js`（目录 / 条件 / 数量 / 落点 / 事件账），
   这里只做名字对齐，**不复制第二份逻辑**。

   调用方：
     · 页面预览：`入队协议.校验({名:'阿棠'}, 环境)`
     · 正式处理：`剧情事件.处理({入:[…]}, 环境)`，内部同样走 `校验入队`
   ============================================================ */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window
    : ((typeof globalThis !== 'undefined') ? globalThis : this);

  function 校验(项, 环境) {
    var M = 根 && 根.剧情事件;
    if (!M || typeof M.校验入队 !== 'function') {
      return { 好: false, 因: '剧情事件模块未加载', 话: '剧情事件模块未加载', 圆场: '程序暂时不能校验入队；写成这次先没有发生。' };
    }
    return M.校验入队(项, 环境 || {});
  }

  function 判定(项, 环境) { return 校验(项, 环境); }

  var API = { 版本: '1.0', 校验: 校验, 判定: 判定 };
  try { if (typeof window !== 'undefined') window.入队协议 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
