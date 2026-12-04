/* ============================================================
   按钮提示.js · 鼠标停在任何按钮上都有说明（2026-10-24）
   ============================================================================
   用户：「把所有按钮的说明都改成鼠标放在上面，自动出现说明文字。整个插件都要改。」

   插件里有 500+ 个按钮，逐个手写 title 不可能一次干完。分两层：

     ① **主路径**：作者常用的按钮，写死 `title="…"`（说的是「点了会发生什么」，
        不是重复按钮上的字）。门禁 `_devcheck/按钮说明.mjs` 钉着
        「带 data-rs-act / data-dl-act 的按钮必须有 title」。
     ② **兜底层（本文件）**：其它按钮没写 title 时，鼠标移上去自动补一条 ——
        常用的几十个动作有一句人话，其余退回「点击：<按钮上的字>」。
        这样至少**每个按钮都有提示**，不会出现「点了不知道会发生什么」。

   为什么用 pointerover 捕获而不是启动时扫一遍：
     · 页面是随时 innerHTML 重画的，扫一遍只覆盖当时那一屏；
     · 事件委托在 document 上，重画多少次都有效。
   为什么要 native title 而不是自绘浮层：
     · 不抢点击、不遮内容、不用管层级；键盘 focus 也能出来（focusin 分支）。
   ============================================================ */
(function () {
  'use strict';
  if (typeof document === 'undefined' || !document.addEventListener) return;

  /* 常见动作 → 一句人话。键是**按钮上的文字**（去掉空白后精确匹配）。 */
  var 词 = {
    '保存': '把改动写进卡',
    '保存到卡': '把这一页的改动写进卡',
    '确定': '按现在填的内容生效',
    '取消': '不保存，关掉',
    '关闭': '关掉（没保存的改动会丢）',
    '删除': '删掉这一项（可能连带清理关联数据）',
    '删': '删掉这一项',
    '清空': '清空这一项的内容',
    '新增': '新建一条',
    '新建': '新建一条',
    '导入': '从文本 / 文件读进来',
    '导出': '导出成文本，可以复制走',
    '复制': '复制到剪贴板',
    '重试': '再试一次',
    '重新读取': '再读一次数据源',
    '试打': '用当前设置真打一场（程序算，不花 AI 调用）',
    '重算': '按当前设置重新计算一遍',
    '还原': '恢复成默认值',
    '一键还原': '把这一段恢复成默认值（你写的内容不动）',
    '一键初始化': '恢复到出厂默认值',
    '生成': '按现在的内容生成',
    'AI 生成': '让本机 AI 按现在的内容生成'
  };

  var 已补 = 0;

  function 说明给(b) {
    try {
      var 有 = b.getAttribute('title');
      if (有 && String(有).trim()) return;
      var 标 = String(b.getAttribute('aria-label') || '').trim();
      var 字 = String(b.textContent || '').replace(/\s+/g, ' ').trim();
      var 说 = 标 || 词[字] || 词[字.replace(/^[＋+＋]\s*/, '')] || '';
      if (!说) {
        if (!字) return;
        说 = '点击：' + (字.length > 24 ? (字.slice(0, 24) + '…') : 字);
      }
      b.setAttribute('title', 说);
      已补++;
    } catch (e) {}
  }

  function 找(t) {
    try {
      if (!t || !t.closest) return null;
      var b = t.closest('button, [role="button"]');
      return b || null;
    } catch (e) { return null }
  }

  document.addEventListener('pointerover', function (ev) {
    var b = 找(ev.target);
    if (b) 说明给(b);
  }, true);
  document.addEventListener('pointerdown', function (ev) {
    var b = 找(ev.target);
    if (b) 说明给(b);
  }, true);
  document.addEventListener('focusin', function (ev) {
    var b = 找(ev.target);
    if (b) 说明给(b);
  }, true);

  /* 给调试与门禁用：有多少个按钮是靠兜底补的 */
  window.按钮提示 = {
    版本: 1,
    词表: 词,
    补了多少: function () { return 已补 },
    给一个: 说明给,
    说: function (字) { return 词[String(字 || '').replace(/\s+/g, ' ').trim()] || '' }
  };
})();
