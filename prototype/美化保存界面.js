/* 美化保存工具条：只生成 HTML，保存动作与范围切换由主控接线。 */
var 美化保存界面 = (function () {
  'use strict';

  var 转义表 = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  var 默认提示 = '当前页面效果：生成并保存当前页面效果；工程配套数据：保存素材、变量及已有配置。';

  function 文本(值) {
    return 值 == null ? '' : String(值);
  }

  function 转义(值) {
    return 文本(值).replace(/[&<>"']/g, function (字) {
      return 转义表[字];
    });
  }

  function HTML(o) {
    o = o && typeof o === 'object' ? o : {};

    var 有当前应用 = !!o.有当前应用;
    var 范围 = o.范围 === 'project' ? 'project' : 'current';
    if (!有当前应用) 范围 = 'project';
    var 忙 = !!o.忙;
    var 当前名称 = 文本(o.当前名称).trim();
    var 提示 = typeof o.提示 === 'string' && o.提示 ? o.提示 : 默认提示;
    var h = [];

    h.push('<section class="appearance-save" aria-label="保存界面设置" aria-busy="' + (忙 ? 'true' : 'false') + '">');
    h.push('<div class="appearance-save__bar">');
    h.push('<strong class="appearance-save__title">保存界面设置</strong>');
    if (有当前应用 && 当前名称) {
      h.push('<span class="appearance-save__current" title="当前页面：' + 转义(当前名称) + '">' +
        '<span class="appearance-save__current-label">当前页面：</span>' +
        '<span class="appearance-save__current-name">' + 转义(当前名称) + '</span></span>');
    }
    h.push('<label class="appearance-save__scope" for="appearance-save-scope">' +
      '<span class="appearance-save__scope-label">保存范围</span>' +
      '<select class="appearance-save__select" id="appearance-save-scope"' + (忙 ? ' disabled' : '') + '>' +
      '<option value="current"' + (有当前应用 ? '' : ' disabled') + (范围 === 'current' ? ' selected' : '') + '>当前页面效果</option>' +
      '<option value="project"' + (范围 === 'project' ? ' selected' : '') + '>工程配套数据</option>' +
      '</select></label>');
    h.push('<button class="appearance-save__run" id="appearance-save-run" type="button"' +
      (忙 || o.读取受阻 ? ' disabled' : '') + '>' + (忙 ? '保存中…' : (范围 === 'current' ? '应用当前效果' : '保存配套数据')) + '</button>');
    if (o.读取受阻) h.push('<button id="appearance-apps-retry" type="button" class="appearance-save__run"' +
      (o.重读中 ? ' disabled' : '') + '>' + (o.重读中 ? '正在读取…' : '重新读取效果') + '</button>');
    h.push('</div>');
    h.push('<p class="appearance-save__hint" id="appearance-save-status" role="status" aria-live="polite" aria-atomic="true">' +
      转义(提示) + '</p>');
    h.push('</section>');

    return h.join('\n');
  }

  return {HTML: HTML};
}());
