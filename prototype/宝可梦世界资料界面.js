(function (根) {
  'use strict';

  var 说明 = '选择要写入卡中的公共背景；资料按关键词进入卡，不决定遭遇或奖励。同名版本互斥，切换前请先取消当前版本。';
  var 类别顺序 = ['地区', '赛事', '组织', '人物', '地点', '传说线索'];

  function 转义(值) {
    var 对照 = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return String(值 == null ? '' : 值).replace(/[&<>"']/g, function (字) {
      return 对照[字];
    });
  }

  function 是数组(值) {
    return Object.prototype.toString.call(值) === '[object Array]';
  }

  function 包含(数组, 值) {
    for (var i = 0; i < 数组.length; i += 1) {
      if (数组[i] === 值) return true;
    }
    return false;
  }

  function 建组(项们) {
    var 组们 = [];
    var i;
    for (i = 0; i < 类别顺序.length; i += 1) {
      组们.push({ 名: 类别顺序[i], 项们: [] });
    }
    for (i = 0; i < 项们.length; i += 1) {
      var 项 = 项们[i] || {};
      var 类别 = 项.类别 ? String(项.类别) : '其他';
      var 组 = null;
      for (var j = 0; j < 组们.length; j += 1) {
        if (组们[j].名 === 类别) { 组 = 组们[j]; break; }
      }
      if (!组) {
        组 = { 名: 类别, 项们: [] };
        组们.push(组);
      }
      组.项们.push(项);
    }
    return 组们;
  }

  function 已选数(项们, 选中们) {
    var 数 = 0;
    for (var i = 0; i < 项们.length; i += 1) {
      if (项们[i] && 包含(选中们, 项们[i].id)) 数 += 1;
    }
    return 数;
  }

  function 同组其他已选(项, 项们, 选中们) {
    if (!项.互斥组) return null;
    for (var i = 0; i < 项们.length; i += 1) {
      var 候选 = 项们[i] || {};
      if (候选.id !== 项.id && 候选.互斥组 === 项.互斥组 && 包含(选中们, 候选.id)) return 候选;
    }
    return null;
  }

  function 互斥冲突(项们, 选中们) {
    var 组们 = [];
    for (var i = 0; i < 项们.length; i += 1) {
      var 项 = 项们[i] || {};
      if (!项.互斥组 || !包含(选中们, 项.id)) continue;
      var 组 = null;
      for (var j = 0; j < 组们.length; j += 1) {
        if (组们[j].组名 === 项.互斥组) { 组 = 组们[j]; break; }
      }
      if (!组) {
        组 = { 组名: 项.互斥组, 项们: [] };
        组们.push(组);
      }
      var 重复 = false;
      for (var k = 0; k < 组.项们.length; k += 1) {
        if (组.项们[k].id === 项.id) { 重复 = true; break; }
      }
      if (!重复) 组.项们.push(项);
    }
    var 冲突们 = [];
    for (var n = 0; n < 组们.length; n += 1) {
      if (组们[n].项们.length > 1) 冲突们.push(组们[n]);
    }
    return 冲突们;
  }

  function 界面(目录, 已选IDs) {
    var 项们 = 是数组(目录) ? 目录 : [];
    var 选中们 = 是数组(已选IDs) ? 已选IDs : [];
    var 组们 = 建组(项们);
    var 冲突们 = 互斥冲突(项们, 选中们);
    var h = '<div class="pko-world">';
    h += '<div class="pko-world-head"><h3 class="pko-world-heading">世界资料</h3>' +
      '<span class="pko-world-count">已选 ' + 已选数(项们, 选中们) + ' 项</span>' +
      '<span class="pko-world-help" tabindex="0" title="' + 转义(说明) +
      '" aria-label="' + 转义(说明) + '">?</span></div>';

    for (var c = 0; c < 冲突们.length; c += 1) {
      var 名称们 = [];
      for (var n = 0; n < 冲突们[c].项们.length; n += 1) {
        var 冲突项 = 冲突们[c].项们[n];
        名称们.push(冲突项.名 || 冲突项.id || '未命名资料');
      }
      h += '<div class="pko-world-conflict" role="alert">互斥版本同时已选：' +
        转义(名称们.join('、')) + '。请取消其中一个。</div>';
    }

    for (var g = 0; g < 组们.length; g += 1) {
      var 组 = 组们[g];
      if (!组.项们.length) continue;
      var 组已选数 = 已选数(组.项们, 选中们);
      h += '<details class="pko-world-group"' + (组.名 === '地区' || 组已选数 > 0 ? ' open' : '') + '>' +
        '<summary class="pko-world-summary"><span class="pko-world-group-name">' + 转义(组.名) + '</span>' +
        '<span class="pko-world-group-count">' + (组已选数 ? '已选 ' + 组已选数 : 组.项们.length + ' 项') + '</span>' +
        '<span class="pko-world-chevron" aria-hidden="true">⌄</span></summary>' +
        '<div class="pko-world-list">';

      for (var i = 0; i < 组.项们.length; i += 1) {
        var 项 = 组.项们[i] || {};
        var 已选 = 包含(选中们, 项.id);
        var 占用 = 已选 ? null : 同组其他已选(项, 项们, 选中们);
        var 禁用说明 = 占用 ? '先取消已选的「' + String(占用.名 || 占用.id || '当前版本') + '」' : '';
        var 名 = 项.名 || 项.id || '未命名资料';
        var 来源标记 = '';
        if (项.来源序号 != null && 项.来源序号 !== '') 来源标记 = '来源 ' + String(项.来源序号);
        else if (项.来源) 来源标记 = String(项.来源);
        h += '<button type="button" class="pko-world-option' + (占用 ? ' pko-world-locked' : '') +
          '" data-pko-act="资料" data-v="' + 转义(项.id) + '" aria-pressed="' + (已选 ? 'true' : 'false') + '"' +
          (占用 ? ' disabled aria-disabled="true" title="' + 转义(禁用说明) + '"' : '') + '>' +
          '<span class="pko-world-copy"><span class="pko-world-name">' + 转义(名) + '</span>';
        if (项.标题) h += '<span class="pko-world-subtitle">' + 转义(项.标题) + '</span>';
        if (来源标记 || 项.版本提示) {
          h += '<span class="pko-world-meta">';
          if (来源标记) {
            h += '<span class="pko-world-tag" title="' + 转义(项.来源 ? '来源：' + String(项.来源) : 来源标记) + '">' +
              转义(来源标记) + '</span>';
          }
          if (项.版本提示) h += '<span class="pko-world-tag pko-world-version">' + 转义(项.版本提示) + '</span>';
          h += '</span>';
        }
        if (占用) h += '<span class="pko-world-reason">' + 转义(禁用说明) + '</span>';
        h += '</span><span class="pko-world-mark" aria-hidden="true">✓</span></button>';
      }
      h += '</div></details>';
    }

    h += '</div>';
    return h;
  }

  var 样式表 = [
    '.pko-world{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding:12px;',
    'border:1px solid var(--pko-bd,#ded2c2);border-radius:16px;background:var(--pko-bg2,#f8f2e8);',
    'color:var(--pko-tx,#4f453b);font-size:13px;line-height:1.5}',
    '.pko-world *{box-sizing:border-box}',
    '.pko-world .pko-world-head{display:flex;align-items:center;gap:8px;min-width:0;margin-bottom:10px}',
    '.pko-world .pko-world-heading{flex:1;min-width:0;margin:0;font-size:16px;font-weight:700;line-height:1.4}',
    '.pko-world .pko-world-count,.pko-world .pko-world-group-count{display:inline-flex;align-items:center;',
    'justify-content:center;flex:0 0 auto;min-height:24px;padding:2px 9px;border:1px solid var(--pko-bd,#ded2c2);',
    'border-radius:999px;background:var(--pko-bg,#fffaf2);color:var(--pko-tx2,#827364);',
    'font-size:11px;font-weight:600;line-height:1.35;white-space:nowrap}',
    '.pko-world .pko-world-help{display:inline-flex;align-items:center;justify-content:center;flex:0 0 44px;',
    'width:44px;height:44px;margin:-10px 0;border:1px solid var(--pko-bd,#d8c9b7);border-radius:50%;',
    'background:var(--pko-bg,#fffaf2);color:var(--pko-tx2,#827364);font-size:13px;font-weight:700;cursor:help}',
    '.pko-world .pko-world-conflict{margin:0 0 8px;padding:9px 11px;border:1px solid var(--pko-accent,#a77f60);',
    'border-radius:12px;background:var(--pko-hd,#f4eadc);color:var(--pko-tx,#4f453b);',
    'font-size:12px;overflow-wrap:anywhere}',
    '.pko-world .pko-world-group{min-width:0;margin:8px 0 0;border:1px solid var(--pko-bd,#ded2c2);',
    'border-radius:13px;background:var(--pko-bg,#fffaf2)}',
    '.pko-world .pko-world-summary{display:flex;align-items:center;gap:8px;min-width:0;min-height:44px;',
    'padding:8px 11px;border-radius:12px;cursor:pointer;list-style:none;user-select:none}',
    '.pko-world .pko-world-summary::-webkit-details-marker{display:none}',
    '.pko-world .pko-world-summary:hover{background:var(--pko-hd,#f4eadc)}',
    '.pko-world .pko-world-group[open] .pko-world-summary{border-bottom:1px solid var(--pko-bd,#ded2c2);',
    'border-radius:12px 12px 0 0;background:var(--pko-bg,#fffaf2)}',
    '.pko-world .pko-world-group-name{flex:1;min-width:0;font-size:14px;font-weight:700;overflow-wrap:anywhere}',
    '.pko-world .pko-world-chevron{flex:0 0 20px;width:20px;text-align:center;color:var(--pko-tx2,#827364);',
    'font-size:18px;line-height:1;transition:transform .15s}',
    '.pko-world .pko-world-group[open] .pko-world-chevron{transform:rotate(180deg)}',
    '.pko-world .pko-world-list{display:flex;flex-wrap:wrap;gap:8px;min-width:0;padding:9px;',
    'border-radius:0 0 12px 12px;background:var(--pko-bg2,#f8f2e8)}',
    '.pko-world .pko-world-option{display:flex;align-items:center;gap:10px;flex:1 1 230px;min-width:0;max-width:100%;',
    'min-height:68px;margin:0;padding:10px 11px;border:1px solid var(--pko-bd,#ded2c2);border-radius:12px;',
    'background:var(--pko-bg,#fffaf2);color:var(--pko-tx,#4f453b);font:inherit;text-align:left;cursor:pointer;',
    'transition:border-color .15s,background-color .15s,box-shadow .15s}',
    '.pko-world .pko-world-option:not(:disabled):hover{border-color:var(--pko-accent,#a77f60);',
    'background:var(--pko-hd,#f4eadc)}',
    '.pko-world .pko-world-option:focus,.pko-world .pko-world-summary:focus,.pko-world .pko-world-help:focus{',
    'outline:2px solid var(--pko-accent,#a77f60);outline-offset:2px}',
    '.pko-world .pko-world-option[aria-pressed="true"]{border-color:var(--pko-accent,#a77f60);',
    'background:var(--pko-hd,#f1e5d6);box-shadow:inset 3px 0 0 var(--pko-accent,#a77f60)}',
    '.pko-world .pko-world-option:disabled{opacity:1;cursor:not-allowed;background:var(--pko-bg2,#f8f2e8);',
    'color:var(--pko-tx2,#827364);border-style:dashed}',
    '.pko-world .pko-world-copy{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}',
    '.pko-world .pko-world-name{font-size:14px;font-weight:700;color:var(--pko-tx,#4f453b);overflow-wrap:anywhere}',
    '.pko-world .pko-world-subtitle{font-size:12px;color:var(--pko-tx2,#827364);overflow-wrap:anywhere}',
    '.pko-world .pko-world-meta{display:flex;flex-wrap:wrap;gap:4px;min-width:0;margin-top:2px}',
    '.pko-world .pko-world-tag{display:inline-flex;align-items:center;max-width:100%;min-height:22px;padding:2px 7px;',
    'border:1px solid var(--pko-bd,#ded2c2);border-radius:999px;background:var(--pko-bg2,#f8f2e8);',
    'color:var(--pko-tx2,#827364);font-size:11px;line-height:1.35;overflow-wrap:anywhere}',
    '.pko-world .pko-world-version{background:var(--pko-bg,#fffaf2)}',
    '.pko-world .pko-world-reason{font-size:11px;line-height:1.45;color:var(--pko-tx2,#827364);overflow-wrap:anywhere}',
    '.pko-world .pko-world-mark{display:inline-flex;align-items:center;justify-content:center;flex:0 0 24px;',
    'width:24px;height:24px;border:1px solid transparent;border-radius:50%;color:transparent;font-size:13px;font-weight:700}',
    '.pko-world .pko-world-option[aria-pressed="true"] .pko-world-mark{',
    'border-color:var(--pko-accent,#a77f60);background:var(--pko-bg2,#faf3e9);color:var(--pko-accent,#a77f60)}',
    '.pko-world .pko-world-locked .pko-world-mark{border-color:var(--pko-bd,#ded2c2)}',
    '@media(max-width:360px){.pko-world{padding:10px}.pko-world .pko-world-option{flex-basis:100%;padding:10px}',
    '.pko-world .pko-world-list{padding:8px}.pko-world .pko-world-head{gap:6px}}',
    '@media(prefers-reduced-motion:reduce){.pko-world .pko-world-option,.pko-world .pko-world-chevron{transition:none}}'
  ].join('');

  function 样式() {
    return 样式表;
  }

  根.宝可梦世界资料界面 = {
    界面: 界面,
    样式: 样式
  };
}(typeof window !== 'undefined' ? window :
  (typeof globalThis !== 'undefined' ? globalThis : this)));
