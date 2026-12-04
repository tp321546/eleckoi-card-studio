/* 页面模板入口：只生成 HTML，动态内容统一转义，交互仍由主控接管。 */
var 页面模板界面 = (function () {
  'use strict';

  var 转义表 = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };

  function 文本(值) {
    return 值 == null ? '' : String(值);
  }

  function 转义(值) {
    return 文本(值).replace(/[&<>"']/g, function (字) {
      return 转义表[字];
    });
  }

  function 规范模板(项) {
    项 = 项 || {};
    return {
      id: 文本(项.id),
      名: 文本(项.名),
      说明: 文本(项.说明),
      分组: 文本(项.分组),
      已建数: 项.已建数 == null ? '0' : 文本(项.已建数)
    };
  }

  function 规范批量组(项) {
    项 = 项 || {};
    return {
      id: 文本(项.id),
      名: 文本(项.名),
      已建: 项.已建 == null ? '0' : 文本(项.已建),
      总数: 项.总数 == null ? '0' : 文本(项.总数)
    };
  }

  function 取当前(列表, 选中值) {
    for (var i = 0; i < 列表.length; i += 1) {
      if (列表[i].id === 选中值) return 列表[i];
    }
    return 列表.length ? 列表[0] : null;
  }

  function 模板选项(模板, 当前) {
    var 分组列表 = [];

    模板.forEach(function (项) {
      var 组名 = 项.分组.trim() || '未分组';
      var 组 = null;
      for (var i = 0; i < 分组列表.length; i += 1) {
        if (分组列表[i].名 === 组名) {
          组 = 分组列表[i];
          break;
        }
      }
      if (!组) {
        组 = {名: 组名, 模板: []};
        分组列表.push(组);
      }
      组.模板.push(项);
    });

    return 分组列表.map(function (组) {
      var 选项 = 组.模板.map(function (项) {
        return '<option value="' + 转义(项.id) + '"' + (项 === 当前 ? ' selected' : '') + '>' +
          转义(项.名) + '</option>';
      }).join('');
      return '<optgroup label="' + 转义(组.名) + '">' + 选项 + '</optgroup>';
    }).join('');
  }

  function 批量组选项(批量组, 当前) {
    return 批量组.map(function (项) {
      return '<option value="' + 转义(项.id) + '"' + (项 === 当前 ? ' selected' : '') + '>' +
        转义(项.名) + '（' + 转义(项.已建) + '/' + 转义(项.总数) + '）</option>';
    }).join('');
  }

  function HTML(o) {
    o = o && typeof o === 'object' ? o : {};

    var 模板 = (Array.isArray(o.模板) ? o.模板 : []).map(规范模板);
    var 批量组 = (Array.isArray(o.批量组) ? o.批量组 : []).map(规范批量组);
    var 当前模板 = 取当前(模板, 文本(o.选中));
    var 当前批量组 = 取当前(批量组, 文本(o.批量选中));
    var 批量动作 = o.批量动作 === 'remove' ? 'remove' : 'install';
    var h = [];

    h.push('<section id="ap-start" class="page-template" data-ap-startbox="1" data-ap-addbox="1">');
    h.push('<h2 class="page-template__title">添加页面效果</h2>');
    h.push('<div class="page-template__main">' +
      '<select class="page-template__select page-template__template-select" ' +
      'id="page-template-select" aria-label="页面模板" aria-describedby="page-template-summary">' +
      模板选项(模板, 当前模板) + '</select>' +
      '<button class="page-template__button page-template__button--primary" ' +
      'id="page-template-preview" type="button"' + (当前模板 ? '' : ' disabled') + '>预览并添加</button></div>');

    h.push('<div class="page-template__meta" id="page-template-summary" aria-live="polite">' +
      '<span class="page-template__description">' +
      转义(当前模板 ? 当前模板.说明 : '') + '</span>' +
      '<span class="page-template__count">已建 ' +
      转义(当前模板 ? 当前模板.已建数 : '0') + ' 页</span></div>');

    h.push('<div class="page-template__tools">' +
      '<button class="page-template__button page-template__button--secondary" ' +
      'data-b38-uploadjson="1" type="button">导入页面模板</button>' +
      '<button class="page-template__button page-template__button--secondary" ' +
      'data-ap-ai="1" type="button">查找或生成正则</button>');
    if (o.是GAL) {
      h.push('<button class="page-template__button page-template__button--secondary" ' +
        'data-ap-pack="gal" type="button">预览推荐组合</button>');
    }
    h.push('<input class="page-template__file" data-b38-jsonfile="1" ' +
      'type="file" accept=".json,application/json" hidden></div>');

    h.push('<div class="page-template__batch">' +
      '<label class="page-template__batch-label" for="page-template-group">批量管理</label>' +
      '<select class="page-template__select page-template__group-select" id="page-template-group">' +
      批量组选项(批量组, 当前批量组) + '</select>' +
      '<select class="page-template__select page-template__action-select" ' +
      'id="page-template-action" aria-label="批量操作">' +
      '<option value="install"' + (批量动作 === 'install' ? ' selected' : '') + '>添加缺少页面</option>' +
      '<option value="remove"' + (批量动作 === 'remove' ? ' selected' : '') + '>卸载组内页面</option>' +
      '</select>' +
      '<button class="page-template__button page-template__button--secondary page-template__batch-run" ' +
      'id="page-template-batch" type="button">执行批量操作</button>');
    if (o.可撤销) {
      h.push('<button class="page-template__button page-template__button--secondary page-template__undo" ' +
        'data-b38-undo="1" type="button">撤销卸载</button>');
    }
    h.push('</div>');
    h.push('</section>');

    return h.join('\n');
  }

  return {HTML: HTML};
}());
