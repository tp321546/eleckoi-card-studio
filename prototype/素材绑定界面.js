/* 素材绑定表单：只生成 HTML；选项片段由主控转义后传入，交互仍由主控接管。 */
var 素材绑定界面 = (function () {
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

  function 类别选项(选项, 当前类别) {
    if (!Array.isArray(选项)) return '';
    return 选项.map(function (项) {
      项 = 项 || {};
      var 值 = 文本(项.值);
      return '<option value="' + 转义(值) + '"' + (值 === 当前类别 ? ' selected' : '') + '>' +
        转义(项.名称) + '</option>';
    }).join('');
  }

  function 来源选项(当前来源) {
    var 选项 = [
      {值: 'upload', 名称: '上传文件'},
      {值: 'library', 名称: '从素材库选择'},
      {值: 'link', 名称: '填写链接或路径'}
    ];
    return 选项.map(function (项) {
      return '<option value="' + 项.值 + '"' + (项.值 === 当前来源 ? ' selected' : '') + '>' +
        项.名称 + '</option>';
    }).join('');
  }

  function 字段(标题, 控件ID, 控件HTML, 提示HTML, 额外类) {
    return '<div class="gal-asset-bind__field' + (额外类 ? ' ' + 额外类 : '') + '">' +
      '<label class="gal-asset-bind__label" for="' + 控件ID + '">' + 转义(标题) + '</label>' +
      控件HTML + (提示HTML || '') + '</div>';
  }

  function HTML(o) {
    o = o && typeof o === 'object' ? o : {};

    var 类别 = 文本(o.类别);
    var 是立绘 = 类别 === '立绘';
    var 来源值 = 文本(o.来源);
    var 来源 = ['upload', 'library', 'link'].indexOf(来源值) >= 0 ? 来源值 : 'upload';
    var 可写文件 = 来源 === 'link';
    var 文件 = 文本(o.文件);
    var 名称 = 文本(o.名称);
    var AI说明 = 文本(o.AI说明);
    var 冻结原因 = 文本(o.冻结原因).trim();
    var 已绑定 = !!o.已绑定;
    var 控件类 = 'gal-ins-field gal-asset-bind__control';
    var h = [];

    h.push('<section class="gal-asset-bind" aria-label="添加素材">');
    h.push('<div class="gal-asset-bind__head">' +
      '<strong class="gal-asset-bind__title">添加素材</strong>' +
      '<span class="gal-asset-bind__timing">素材入库 ≠ 已设置播放时机。</span></div>');
    h.push('<div class="gal-asset-bind__grid">');

    h.push(字段('素材类别', 'gal-ins-类',
      '<select class="' + 控件类 + '" id="gal-ins-类">' +
      类别选项(o.类别选项, 类别) + '</select>'));

    h.push(字段(是立绘 ? '绑定人物' : (类别 === '背景' || 类别 === 'BGM' ? '用途或绑定对象' : '绑定对象'), 'gal-ins-绑定',
      '<select class="' + 控件类 + '" id="gal-ins-绑定">' +
      文本(o.绑定选项HTML) + '</select>'));

    if (是立绘) {
      if (o.可配置套装) {
        h.push(字段('服装套装', 'gal-ins-套装',
          '<input class="' + 控件类 + '" id="gal-ins-套装" list="gal-ins-套装备选" maxlength="24" value="' +
          转义(o.套装) + '" placeholder="默认立绘（校服）">' +
          '<datalist id="gal-ins-套装备选">' + 类别选项(o.套装备选, '') + '</datalist>',
          '<small class="gal-asset-bind__hint">可选现有套装，或填写日常装·春季等款名。</small>'));
      }
      h.push(字段('表情', 'gal-ins-表情',
        '<select class="' + 控件类 + '" id="gal-ins-表情">' +
        文本(o.表情选项HTML) + '</select>'));
    }

    var 来源控件 = '<select class="' + 控件类 + '" id="gal-ins-source">' +
      来源选项(来源) + '</select>';
    if (来源 === 'upload') {
      来源控件 += '<div class="gal-asset-bind__source-action">' +
        '<button class="gal-asset-bind__button gal-asset-bind__button--secondary" ' +
        'id="gal-ins-pick" type="button">选择文件上传</button></div>';
    } else if (来源 === 'library') {
      来源控件 += '<div class="gal-asset-bind__source-action">' +
        '<button class="gal-asset-bind__button gal-asset-bind__button--secondary" ' +
        'id="gal-ins-picklib" type="button">选择库中素材</button></div>';
    }
    h.push(字段('素材来源', 'gal-ins-source', 来源控件, '', 'gal-asset-bind__field--source'));

    var 文件控件 = '<input class="' + 控件类 + ' gal-asset-bind__input" id="gal-ins-文件" ' +
      'type="text" value="' + 转义(文件) + '" autocomplete="off" spellcheck="false" ' +
      'placeholder="' + (可写文件 ? '填写链接或路径' : '选择素材后显示文件路径') + '"' +
      (文件 ? ' title="' + 转义(文件) + '"' : '') +
      (可写文件 ? '' : ' readonly aria-readonly="true"') + '>';
    h.push(字段('文件或链接', 'gal-ins-文件', 文件控件, '', 'gal-asset-bind__field--file'));

    var 名称控件 = '<input class="' + 控件类 + ' gal-asset-bind__input" id="gal-ins-名" ' +
      'type="text" value="' + 转义(名称) + '" autocomplete="off" placeholder="可自定义素材名称" ' +
      'aria-describedby="gal-ins-name-hint">';
    h.push(字段('素材名称', 'gal-ins-名', 名称控件,
      '<small class="gal-asset-bind__hint" id="gal-ins-name-hint">留空自动命名。</small>'));

    h.push('</div>');
    if (是立绘 && o.可配置套装) {
      h.push('<div class="gal-asset-bind__hint" id="gal-ins-立绘覆盖" role="status">' + 转义(o.立绘覆盖) + '</div>');
      if (o.批量可用) {
        h.push('<div class="gal-asset-bind__source-action">' +
          '<button class="gal-asset-bind__button gal-asset-bind__button--secondary" id="gal-ins-batch-upload" type="button">批量上传并绑定</button>' +
          '<button class="gal-asset-bind__button gal-asset-bind__button--secondary" id="gal-ins-batch-library" type="button">从本卡图库批量绑定</button></div>' +
          '<small class="gal-asset-bind__hint">本批使用所选人物和套装。文件名末尾写表情，如「林晴-微笑.png」。</small>');
      }
    }

    h.push('<details class="gal-asset-bind__more">' +
      '<summary class="gal-asset-bind__summary">素材说明（可选）</summary>' +
      '<div class="gal-asset-bind__more-body">' +
      '<button class="gal-asset-bind__button gal-asset-bind__button--secondary gal-asset-bind__ai" ' +
      'id="gal-ins-ai" type="button">AI补写素材说明</button>');
    if (AI说明.trim()) {
      h.push('<div class="gal-asset-bind__ai-note">' +
        '<div class="gal-asset-bind__ai-head"><strong>AI说明</strong>' +
        '<button class="gal-asset-bind__button gal-asset-bind__button--secondary gal-asset-bind__clear" ' +
        'type="button" data-gal-ins-aiclr="1">清除</button></div>' +
        '<p class="gal-asset-bind__ai-text">' + 转义(AI说明) + '</p></div>');
    }
    h.push('</div></details>');

    if (冻结原因) {
      h.push('<p class="gal-asset-bind__freeze" id="gal-ins-freeze">' +
        '<strong>暂不能保存：</strong>' + 转义(冻结原因) + '</p>');
    }
    h.push('<div class="gal-asset-bind__footer">' +
      '<button class="gal-asset-bind__button gal-asset-bind__button--primary" id="gal-ins-add" type="button"' +
      (冻结原因 ? ' disabled aria-disabled="true" aria-describedby="gal-ins-freeze" title="' +
        转义(冻结原因) + '"' : '') + '>' +
      (已绑定 ? '保存并绑定' : '保存素材') + '</button></div>');
    h.push('</section>');

    return h.join('\n');
  }

  return {HTML: HTML};
}());
