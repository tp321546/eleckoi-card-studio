/* 界面模板选择：只渲染主控给定的候选清单，选择与确认流程由主控接管。 */
var 界面模板选择 = (function () {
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
    项 = 项 && typeof 项 === 'object' ? 项 : {};
    return {
      id: 文本(项.id),
      名称: 文本(项.名称 || 项.名),
      说明: 文本(项.说明 || 项.一句话),
      模式: 文本(项.模式),
      来源: 文本(项.来源)
    };
  }

  function 取当前(模板, 当前) {
    if (!当前) return null;
    for (var i = 0; i < 模板.length; i += 1) {
      if (模板[i].id === 当前) return 模板[i];
    }
    return null;
  }

  function 模板选项(模板, 当前模板) {
    var 选项 = ['<option value=""' + (当前模板 ? '' : ' selected') + '>请选择模板</option>'];
    模板.forEach(function (项) {
      选项.push('<option value="' + 转义(项.id) + '"' +
        (项 === 当前模板 ? ' selected' : '') + '>' + 转义(项.名称) + '</option>');
    });
    return 选项.join('');
  }

  /* ------------------------------------------------------------
     宝可梦整套前端模板（T-23 · 2026-11-23）
     ------------------------------------------------------------
     这里只画「选择 / 提示 / 应用 / 保存 / 导入」这一块，写卡仍由
     战斗模组页负责。模板来源分三种，选项里直接标出来：
       · 内置（模板库.js 的清单）
       · 作者保存（CARDINFO.模板制作.模板们）
       · 导入（跨工程带进来的整份模板）
     单个面板预设不在这里 —— 那是「模板制作」的五块模板 / 面板整包。
     ------------------------------------------------------------ */
  function 来源标签(来源) {
    var s = 文本(来源);
    if (s === '内置') return '内置';
    if (s === '导入' || s === '上传') return '导入';
    if (s === '作者库') return '作者库';
    if (s === '作者' || s === '应用') return '作者保存';
    return s || '模板';
  }

  /** 宝可梦下拉选项；刷新时只换 <option>，保住作者正在写的名称 / 导入文本 */
  function 宝可梦选项HTML(模板, 当前) {
    模板 = Array.isArray(模板) ? 模板 : [];
    当前 = 文本(当前);
    var 选项 = ['<option value=""' + (当前 ? '' : ' selected') + '>请选择整套前端模板</option>'];
    模板.forEach(function (项) {
      项 = 项 && typeof 项 === 'object' ? 项 : {};
      var id = 文本(项.id);
      if (!id) return;
      var 名 = 文本(项.名 || 项.名称) || id;
      选项.push('<option value="' + 转义(id) + '"' + (id === 当前 ? ' selected' : '') + '>' +
        '[' + 转义(来源标签(项.来源)) + '] ' + 转义(名) + '</option>');
    });
    return 选项.join('');
  }

  function 提示行(级, 话) {
    var 标 = 级 === 'bad' ? '⛔ ' : (级 === 'warn' ? '◷ ' : '✓ ');
    return '<div class="surface-template__hint ' + 级 + '">' + 标 + 转义(话) + '</div>';
  }

  /** 适配提示：选择处就地给出；红=阻止应用，warn=待试玩确认，ok=已核对 */
  function 适配HTML(适配) {
    if (!适配 || typeof 适配 !== 'object') return '<p class="bp-hint">请选择模板后查看适配提示。</p>';
    var h = [];
    (适配.行 || []).forEach(function (x) { h.push(提示行('ok', x)); });
    (适配.待试玩 || []).forEach(function (x) { h.push(提示行('warn', x)); });
    (适配.红 || []).forEach(function (x) { h.push(提示行('bad', x)); });
    if (!h.length) h.push(提示行('warn', '尚未检查；选择不会改动作品，点「应用模板」才写入。'));
    return h.join('');
  }

  function 宝可梦HTML(o) {
    o = o && typeof o === 'object' ? o : {};
    var 模板 = Array.isArray(o.模板) ? o.模板 : [];
    var 当前 = 文本(o.当前);
    var 当前模板 = 取当前(模板, 当前);
    var 已应用 = !!o.已应用;
    var 适配 = o.适配 || null;
    var 内置数 = 模板.filter(function (x) { return x && x.内置 !== false; }).length;
    var 已存数 = 模板.length - 内置数;
    var 可应用 = !适配 || 适配.可应用 !== false;
    var 说明 = 当前模板 ? 文本(当前模板.说明 || 当前模板.一句话) : '';
    var h = [];

    h.push('<section class="surface-template" data-bp-template data-bp-pktpl="1">');
    h.push('<div class="surface-template__row">' +
      '<label class="surface-template__label" for="bp-pktpl-select">宝可梦前端模板</label>' +
      '<select class="surface-template__select" id="bp-pktpl-select" data-bp-template-choice>' +
      宝可梦选项HTML(模板, 当前) + '</select>' +
      '<span class="surface-template__status ' + (已应用 ? 'is-confirmed' : 'is-pending') + '" data-bp-pktpl-state>' +
      (已应用 ? '已应用' : '待应用') + '</span></div>');
    h.push('<div class="surface-template__meta">' +
      '<span class="surface-template__summary" data-bp-pktpl-summary>整套前端模板 · 模式：宝可梦 · 内置 ' + 内置数 + ' / 已存 ' + 已存数 + '</span>' +
      '<span class="surface-template__description" data-bp-pktpl-desc>' + 转义(说明) + '</span></div>');
    h.push('<div class="surface-template__details" data-bp-template-adapt>' + 适配HTML(适配) + '</div>');
    h.push('<div class="bp-actions">' +
      '<button type="button" class="bp-btn bp-btn-p" data-bp-template-apply' + (当前 && 可应用 ? '' : ' disabled') + '>应用模板</button>' +
      '<span class="bp-hint">选择不会改动作品；点「应用模板」才写入当前作品。</span></div>');
    h.push('<details class="surface-template__details"><summary class="surface-template__details-summary">保存 / 导入整套模板</summary>' +
      '<div class="surface-template__details-body">' +
      '<div class="bp-row"><label>模板名称 <input class="bp-txt" type="text" data-bp-pktpl-name placeholder="例如：旅途与对战·紧凑"></label>' +
      '<button type="button" class="bp-btn" data-bp-pktpl-save>💾 保存当前为具名模板</button></div>' +
      '<div class="bp-row"><input type="file" accept="application/json,.json" data-bp-pktpl-file>' +
      '<input class="bp-txt" type="text" data-bp-pktpl-text placeholder="或粘贴宝可梦整套模板 JSON">' +
      '<button type="button" class="bp-btn" data-bp-pktpl-import>⬆ 导入模板</button></div>' +
      '<p class="bp-hint">只保存 / 导入「整个前端模板」与首胜 OP；单个面板预设仍走「模板制作」。同名不会静默覆盖。</p>' +
      '</div></details>');
    h.push('<p class="bp-hint" data-bp-template-status role="status" aria-live="polite">' + 转义(o.状态话) + '</p>');
    h.push('</section>');

    return h.join('\n');
  }

  /* ------------------------------------------------------------
     普通 / Galgame / 修仙 / 通用 的整套前端模板（T-23 · 2026-11-23）
     ------------------------------------------------------------
     和宝可梦那块同一套「选择 / 提示 / 应用 / 保存 / 导入」，区别只在
     文案与数据来源：普通读 模板制作.模板们 的状态栏整套参数，Galgame
     读 套装库 › 前端模板。五块面板模板是另一层，不混进这份下拉。
     ------------------------------------------------------------ */
  function 整套选项HTML(模板, 当前) {
    模板 = Array.isArray(模板) ? 模板 : [];
    当前 = 文本(当前);
    var 选项 = ['<option value=""' + (当前 ? '' : ' selected') + '>请选择整套前端模板</option>'];
    模板.forEach(function (项) {
      项 = 项 && typeof 项 === 'object' ? 项 : {};
      var id = 文本(项.id);
      if (!id) return;
      var 名 = 文本(项.名 || 项.名称) || id;
      var 来源 = 来源标签(项.来源);
      if (文本(项.范围标签)) 来源 += '·' + 文本(项.范围标签);
      选项.push('<option value="' + 转义(id) + '"' + (id === 当前 ? ' selected' : '') + '>' +
        '[' + 转义(来源) + '] ' + 转义(名) + '</option>');
    });
    return 选项.join('');
  }

  function 整套HTML(o) {
    o = o && typeof o === 'object' ? o : {};
    var 模板 = Array.isArray(o.模板) ? o.模板 : [];
    var 当前 = 文本(o.当前);
    var 当前模板 = 取当前(模板, 当前);
    var 已应用 = !!o.已应用;
    var 适配 = o.适配 || null;
    var 内置数 = 模板.filter(function (x) { return x && x.内置 !== false; }).length;
    var 已存数 = 模板.length - 内置数;
    var 可应用 = !适配 || 适配.可应用 !== false;
    var 说明 = 当前模板 ? 文本(当前模板.说明 || 当前模板.一句话) : '';
    var 模式话 = 文本(o.模式话) || '当前卡';
    var 标题 = 文本(o.标题) || '整套前端模板';
    var h = [];

    h.push('<section class="surface-template" data-tpl-whole="1">');
    h.push('<div class="surface-template__row">' +
      '<label class="surface-template__label" for="tpl-whole-select">' + 转义(标题) + '</label>' +
      '<select class="surface-template__select" id="tpl-whole-select" data-tpl-whole-choice>' +
      整套选项HTML(模板, 当前) + '</select>' +
      '<span class="surface-template__status ' + (已应用 ? 'is-confirmed' : 'is-pending') + '" data-tpl-whole-state>' +
      (已应用 ? '已应用' : '待应用') + '</span></div>');
    h.push('<div class="surface-template__meta">' +
      '<span class="surface-template__summary" data-tpl-whole-summary>' + 转义(文本(o.摘要名) || '整套前端模板') + ' · 模式：' + 转义(模式话) + ' · 内置 ' + 内置数 + ' / 已存 ' + 已存数 + '</span>' +
      '<span class="surface-template__description" data-tpl-whole-desc>' + 转义(说明) + '</span></div>');
    h.push('<div class="surface-template__details" data-tpl-whole-adapt>' + 适配HTML(适配) + '</div>');
    h.push('<div class="bp-actions">' +
      '<button type="button" class="bp-btn bp-btn-p" data-tpl-whole-apply' + (当前 && 可应用 ? '' : ' disabled') + '>' + 转义(o.应用话 || '应用整套模板') + '</button>' +
      '<span class="bp-hint">选择不会改动作品；点应用才写入当前卡。</span></div>');
    if (!o.不保存导入) {
      h.push('<details class="surface-template__details"><summary class="surface-template__details-summary">保存 / 导入整套模板</summary>' +
        '<div class="surface-template__details-body">' +
        '<div class="bp-row"><label>模板名称 <input class="bp-txt" type="text" data-tpl-whole-name placeholder="' + 转义(o.名称例 || '例如：我的整套前端') + '"></label>' +
        '<button type="button" class="bp-btn" data-tpl-whole-save>💾 保存当前为具名模板</button></div>' +
        '<div class="bp-row"><input type="file" accept="application/json,.json" data-tpl-whole-file>' +
        '<input class="bp-txt" type="text" data-tpl-whole-text placeholder="或粘贴整套模板 JSON">' +
        '<button type="button" class="bp-btn" data-tpl-whole-import>⬆ 导入模板</button></div>' +
        '<p class="bp-hint">' + 转义(o.导入说明 || '只保存 / 导入整套前端模板；单个面板预设不在这里。同名不会静默覆盖。') + '</p>' +
        '</div></details>');
    } else if (o.简版说明) {
      h.push('<p class="bp-hint">' + 转义(o.简版说明) + '</p>');
    }
    h.push('<p class="bp-hint" data-tpl-whole-status role="status" aria-live="polite">' + 转义(o.状态话) + '</p>');
    h.push('</section>');

    return h.join('\n');
  }

  function HTML(o) {
    o = o && typeof o === 'object' ? o : {};

    var 模板 = (Array.isArray(o.模板) ? o.模板 : []).map(规范模板);
    if (文本(o.模式)) {
      模板 = 模板.filter(function (x) { return !x.模式 || x.模式 === 文本(o.模式); });
    }
    var 当前模板 = 取当前(模板, 文本(o.当前));
    var 状态类 = o.已确定 ? ' is-confirmed' : ' is-pending';
    var 状态文 = o.已确定 ? '已确认' : '待选择';
    var h = [];
    var 界面样式 = '随作品';
    var 样式名们 = ['随作品'];
    try {
      var 制作状态 = typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.状态 === 'function' ? 制作区.状态() : null;
      界面样式 = 文本(制作状态 && 制作状态.界面样式) || '随作品';
      if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.可用界面样式们 === 'function') {
        样式名们 = 制作区.可用界面样式们(
          typeof 制作区.当前卡型 === 'function' ? 制作区.当前卡型() : '');
      }
    } catch (错误) {
      界面样式 = '随作品';
    }
    if (!Array.isArray(样式名们) || !样式名们.length) 样式名们 = ['随作品'];
    /* 旧卡若存了当前卡型不支持的样式（如普通卡存了雨幕），下拉里不出现它，按「随作品」显示。 */
    if (样式名们.indexOf(界面样式) < 0) 界面样式 = '随作品';
    var 样式选项 = [];
    样式名们.forEach(function (名) {
      样式选项.push('<option value="' + 转义(名) + '"' + (名 === 界面样式 ? ' selected' : '') + '>' +
        转义(名) + '</option>');
    });

    h.push('<section class="surface-template" data-mk3-key="1">');
    h.push('<div class="surface-template__row">' +
      '<label class="surface-template__label" for="surface-template-select">界面模板</label>' +
      '<select class="surface-template__select" id="surface-template-select" ' +
      'aria-describedby="surface-template-meta">' + 模板选项(模板, 当前模板) + '</select>' +
      '<span class="surface-template__status' + 状态类 + '">' + 状态文 + '</span></div>');
    h.push('<div class="surface-template__row">' +
      '<label class="surface-template__label" for="surface-style-select">玩家界面样式</label>' +
      '<select class="surface-template__select" id="surface-style-select" onchange="制作区.设界面样式(this.value)">' +
      样式选项.join('') + '</select></div>');
    h.push('<div class="surface-template__meta" id="surface-template-meta">' +
      '<span class="surface-template__summary">模式：' + 转义(o.模式) +
      '<span class="surface-template__separator" aria-hidden="true"> · </span>窗口：' + 转义(o.窗口) +
      '</span><span class="surface-template__description">' +
      转义(当前模板 ? 当前模板.说明 : '') + '</span></div>');
    h.push('<details class="surface-template__details">' +
      '<summary class="surface-template__details-summary">格式与生成说明</summary>' +
      '<div class="surface-template__details-body">' + 文本(o.细节HTML) + '</div></details>');
    h.push('</section>');

    return h.join('\n');
  }

  return {HTML: HTML, 宝可梦HTML: 宝可梦HTML, 宝可梦选项HTML: 宝可梦选项HTML,
    整套HTML: 整套HTML, 整套选项HTML: 整套选项HTML, 适配HTML: 适配HTML};
}());
