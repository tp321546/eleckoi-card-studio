/* ============================================================
   页面预览界面.js · PC 普通卡合并预览 UI
   只负责返回 HTML；预览内容由主控生成，交互沿用 data-b38-* 契约。
   ============================================================ */
(function (根) {
  'use strict';

  var 模式表 = [
    { 键: '开关层', 名: '显示与媒体' },
    { 键: '选图改字层', 名: '名字样式' },
    { 键: '拼块层', 名: '布局试排' }
  ];
  var 拼块们 = ['头像', '名字', '好感条', '心墙条', '天数'];

  function 文(值) {
    return String(值 === null || 值 === undefined ? '' : 值);
  }

  function 转义(值) {
    return 文(值)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function 当前模式(值) {
    var 键 = 文(值);
    for (var i = 0; i < 模式表.length; i += 1) {
      if (模式表[i].键 === 键) return 模式表[i];
    }
    return 模式表[0];
  }

  function HTML(o) {
    o = o && typeof o === 'object' ? o : {};
    var 模式 = 当前模式(o.模式);
    var h = '<div class="page-preview" data-page-preview="1">' +
      '<div class="page-preview__head">' +
        '<strong class="page-preview__title">预览当前设置</strong>' +
        '<div class="page-preview__controls">' +
          '<select class="page-preview__mode" id="page-preview-mode" aria-label="预览模式">';

    模式表.forEach(function (项) {
      h += '<option value="' + 转义(项.键) + '"' + (项.键 === 模式.键 ? ' selected' : '') + '>' +
        转义(项.名) + '</option>';
    });

    h += '</select>' +
        '</div>' +
      '</div>' +
      '<p class="page-preview__note">显示与名字样式在上方界面参数中设置。</p>';

    if (模式.键 === '拼块层') {
      h += '<div class="page-preview__blocks" data-b38-blkbox="1">';
      拼块们.forEach(function (块名) {
        h += '<button class="page-preview__block" data-b38-blk="' + 转义(块名) + '" type="button">' +
          转义(块名) + '</button>';
      });
      h += '</div>' +
        '<p class="page-preview__warning">布局试排仅供预览，不会保存到卡。</p>';
    }

    h += '<div class="page-preview__body" data-b38-pvwrap="' + 转义(模式.键) + '">' +
      文(o.预览HTML) +
      '</div></div>';
    return h;
  }

  根.页面预览界面 = { HTML: HTML };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
