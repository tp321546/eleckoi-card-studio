var 导图任务选择 = {
  HTML: function (配置) {
    配置 = 配置 || {};

    function 文本(值) {
      return 值 == null ? '' : String(值);
    }

    function 转义(值) {
      return 文本(值).replace(/[&<>"']/g, function (字) {
        return {
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;'
        }[字];
      });
    }

    var 原选项 = Array.isArray(配置.选项) ? 配置.选项 : [];
    var 选项 = [];
    var 可用数 = 0;
    var 当前值 = 文本(配置.当前);
    var 选中 = -1;
    var i;

    for (i = 0; i < 原选项.length; i++) {
      var 项 = 原选项[i] || {};
      var 禁用 = !!项.禁用;
      选项.push({
        值: 文本(项.值),
        名称: 文本(项.名称),
        说明: 文本(项.说明),
        禁用: 禁用
      });
      if (!禁用) 可用数++;
    }

    /* 当前值命中时保留选择，即使该项禁用；只有未命中才回退。 */
    for (i = 0; i < 选项.length; i++) {
      if (选项[i].值 === 当前值) {
        选中 = i;
        break;
      }
    }
    if (选中 < 0) {
      for (i = 0; i < 选项.length; i++) {
        if (!选项[i].禁用) {
          选中 = i;
          break;
        }
      }
    }
    /* 全部禁用时仍保留第一项，便于原生 select 展示实际状态。 */
    if (选中 < 0 && 选项.length) 选中 = 0;

    var 忙 = !!配置.忙;
    var 选择禁用 = 忙 || 可用数 === 0;
    var 执行禁用 = 选择禁用 || (选中 >= 0 && 选项[选中].禁用);
    var 说明 = 忙 ? 配置.忙文 : (选中 >= 0 ? 选项[选中].说明 : '');
    var 选项HTML = [];

    for (i = 0; i < 选项.length; i++) {
      选项HTML.push(
        '<option value="' + 转义(选项[i].值) + '"' +
        (i === 选中 ? ' selected' : '') +
        (选项[i].禁用 ? ' disabled' : '') + '>' +
        转义(选项[i].名称) + '</option>'
      );
    }

    var 上下文 = 配置.上下文 || null;
    var 上下文HTML = '';
    if (上下文) {
      var 上文 = 文本(上下文.文本);
      var 警 = 文本(上下文.警告);
      上下文HTML = '<div class="story-task-picker__ctx' + (警 ? ' is-warn' : '') + '">' +
        '<span class="story-task-picker__ctxt">' + 转义(上文) + '</span>' +
        (警 ? '<span class="story-task-picker__ctxwarn">' + 转义(警) + '</span>' : '') +
        '</div>';
    }

    function 画建议(建) {
      if (!建 || !建.状态 || 建.状态 === 'none') return '';
      var 源 = 文本(建.来源);
      var 标 = 文本(建.标题) || 'AI 建议';
      var 出 = [];
      出.push('<div class="story-task-picker__sug' + (建.状态 === 'busy' ? ' is-busy' : '') + '" aria-live="polite">');
      出.push('<div class="story-task-picker__sughead"><b>' + 转义(标) + '</b>' +
        (源 ? '<span class="story-task-picker__sugsr">来源：' + 转义(源) + '</span>' : '') + '</div>');
      if (建.状态 === 'busy') {
        出.push('<div class="story-task-picker__sugn">' + 转义(建.说明 || 'AI 正在生成建议，还没有写入导图。') + '</div>');
        出.push('</div>');
        return 出.join('');
      }
      var 行 = Array.isArray(建.行) ? 建.行 : [];
      var 只读 = !!建.只读;
      if (建.说明) 出.push('<div class="story-task-picker__sugn">' + 转义(建.说明) + '</div>');
      if (行.length) {
        出.push('<div class="story-task-picker__suglist">');
        行.forEach(function (行项, k) {
          if (!行项) return;
          var 已 = !!行项.已应用;
          var 选 = !!行项.选;
          var 类 = 文本(行项.类);
          var 名 = 文本(行项.名称) || '（未命名）';
          var 释 = 文本(行项.说明);
          var 因 = 文本(行项.原因);
          出.push('<label class="story-task-picker__sugrow" style="cursor:' + (只读 || 已 ? 'default' : 'pointer') + '">');
          if (!只读) {
            出.push('<input type="checkbox" data-story-sug="toggle" data-story-sug-id="' + 转义(行项.id == null ? String(k) : 行项.id) + '"' +
              (选 && !已 ? ' checked' : '') + (已 ? ' disabled' : '') + ' style="flex:0 0 auto;margin-top:3px">');
          }
          出.push('<span class="story-task-picker__sugmain">');
          出.push((类 ? '<span class="story-task-picker__sugcls">[' + 转义(类) + ']</span> ' : '') + '<b>' + 转义(名) + '</b>');
          if (已) 出.push(' <span class="story-task-picker__sugdone">已写入</span>');
          if (释) 出.push('<span class="story-task-picker__sugwhy">' + 转义(释) + '</span>');
          if (因) 出.push('<span class="story-task-picker__sugwhy">' + 转义(因) + '</span>');
          出.push('</span></label>');
        });
        出.push('</div>');
      }
      if (!行.length && 建.提示) {
        出.push('<div class="story-task-picker__sugn">' + 转义(建.提示) + '</div>');
      }
      if (只读) {
        出.push('<div class="story-task-picker__sugacts"><span class="story-task-picker__sughint">仅查看，不写入导图。</span></div>');
        出.push('</div>');
        return 出.join('');
      }
      var 待 = Number(建.待数) || 0;
      var 选数 = Number(建.选数) || 0;
      出.push('<div class="story-task-picker__sugacts">');
      出.push('<label class="story-task-picker__sugall" style="cursor:' + (待 ? 'pointer' : 'default') + '">' +
        '<input type="checkbox" data-story-sug="all"' + (建.全选 ? ' checked' : '') + (待 ? '' : ' disabled') +
        (建.半选 ? ' data-story-sug-mixed="1"' : '') + ' style="flex:0 0 auto"><span>全选</span></label>');
      出.push('<button type="button" class="story-task-picker__sugapply" data-story-sug="apply"' +
        (建.可采纳 && !忙 ? '' : ' disabled') +
        (建.采纳禁用 ? ' title="' + 转义(建.采纳禁用) + '"' : '') + '>采纳选中项并写入</button>');
      if (建.可放弃) {
        出.push('<button type="button" class="story-task-picker__sugdrop" data-story-sug="drop">放弃建议</button>');
      }
      出.push('</div>');
      if (建.提示) 出.push('<div class="story-task-picker__sughint">' + 转义(建.提示) + '</div>');
      出.push('<div class="story-task-picker__sughint">AI 不会替你切换页面或选中项。</div>');
      出.push('</div>');
      return 出.join('');
    }

    var 建议HTML = 画建议(配置.建议);

    return '<div class="story-task-picker' + (忙 ? ' is-busy' : '') + '" aria-busy="' + (忙 ? 'true' : 'false') + '">' +
      上下文HTML +
      '<div class="story-task-picker__row">' +
      '<label class="story-task-picker__label" for="story-task-select">AI辅助</label>' +
      '<select class="story-task-picker__select" id="story-task-select"' + (选择禁用 ? ' disabled' : '') + '>' +
      选项HTML.join('') +
      '</select>' +
      '<button class="story-task-picker__run" type="button" data-story-task-run="1"' + (执行禁用 ? ' disabled' : '') + '>执行</button>' +
      '</div>' +
      '<div class="story-task-picker__note" aria-live="polite">' + 转义(说明) + '</div>' +
      建议HTML +
      '</div>';
  }
};
