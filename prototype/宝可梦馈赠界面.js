/* 宝可梦馈赠界面.js · 神兽馈赠来源的纯渲染配置控件 */
(function (根) {
  'use strict';

  var 说明 = '本卡自定义奖励策略：逐条选择来源神兽、遭遇地区和等级，以百分数填写普通馈赠概率。普通/高级馈赠下拉可指定单件，默认保留全部。主神兽可另设高级馈赠。这里只登记来源，不会自动开启 Mod；要在战后实际发放，须在「宝可梦附加 Mod」同时开启「神兽馈赠」和「道具品阶」，再按本页概率结算。';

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

  function 文本(值) {
    return 值 == null ? '' : String(值);
  }

  function 找来源(目录, 原名) {
    if (!原名) return null;
    for (var i = 0; i < 目录.length; i += 1) {
      var 项 = 目录[i] || {};
      if (文本(项.原名) === 原名) return 项;
    }
    return null;
  }

  function 有地区(地区列表, 地区) {
    if (!地区) return false;
    for (var i = 0; i < 地区列表.length; i += 1) {
      if (文本(地区列表[i]) === 地区) return true;
    }
    return false;
  }

  function 概率百分数(值) {
    if (值 == null || 值 === '') return '';
    if (typeof 值 !== 'number' || !isFinite(值)) return '';
    var 百分数 = 值 * 100;
    return String(Math.round(百分数 * 10000000000) / 10000000000);
  }

  function 来源选项(目录, 当前原名, 已识别) {
    var h = '';
    if (!当前原名) {
      h += '<option value="" selected>请选择来源神兽</option>';
    } else if (!已识别) {
      h += '<option value="' + 转义(当前原名) + '" selected>未识别来源</option>';
    } else {
      h += '<option value="">请选择来源神兽</option>';
    }
    for (var i = 0; i < 目录.length; i += 1) {
      var 项 = 目录[i] || {};
      var 原名 = 文本(项.原名);
      var 名 = 文本(项.名) || 原名 || '未命名神兽';
      h += '<option value="' + 转义(原名) + '"' + (已识别 === 项 ? ' selected' : '') + '>' +
        转义(名) + '</option>';
    }
    return h;
  }

  function 地区选项(地区列表, 当前地区) {
    var 已识别 = 有地区(地区列表, 当前地区);
    var h = '';
    if (!当前地区) {
      h += '<option value="" selected>请选择地区</option>';
    } else {
      h += '<option value="">请选择地区</option>';
      if (!已识别) {
        h += '<option value="' + 转义(当前地区) + '" selected>未识别地区</option>';
      }
    }
    for (var i = 0; i < 地区列表.length; i += 1) {
      var 地区 = 文本(地区列表[i]);
      h += '<option value="' + 转义(地区) + '"' + (已识别 && 地区 === 当前地区 ? ' selected' : '') + '>' +
        转义(地区) + '</option>';
    }
    return h;
  }

  function 有字段(对象, 键) {
    return !!对象 && Object.prototype.hasOwnProperty.call(对象, 键);
  }

  function 馈赠候选(来源, 档) {
    if (!来源 || (档 === '高级' && !来源.主神兽)) return [];
    var 列表 = 是数组(来源[档]) ? 来源[档] : [];
    return 列表.filter(function (项) {
      return 项 && typeof 项.id === 'string' && 项.id !== '';
    });
  }

  function 馈赠选择(行, 字段, 候选) {
    if (!有字段(行, 字段)) return {值:'', 无效:false};
    var 值 = 行[字段];
    if (是数组(值) && 值.length === 1 && typeof 值[0] === 'string' &&
        候选.some(function (项) { return 项 && 项.id === 值[0]; })) {
      return {值:值[0], 无效:false};
    }
    /* 显式列齐本档两件与缺省全量等价，回显为默认，但不擅自改写原配置。 */
    if (是数组(值) && 候选.length > 0 && 值.length === 候选.length &&
        候选.every(function (项) {
          return 项 && typeof 项.id === 'string' && 值.filter(function (id) { return id === 项.id; }).length === 1;
        })) {
      return {值:'', 无效:false};
    }
    return {值:'', 无效:true};
  }

  /* 有效单件只预览所选；默认全量预览本档全部；无效或无候选不猜测效果。 */
  function 馈赠预览(候选, 选择) {
    if (选择.无效 || !候选.length) return '';
    var 列表 = 选择.值
      ? 候选.filter(function (项) { return 项 && 项.id === 选择.值; })
      : 候选;
    if (!列表.length) return '';
    var h = '<details class="pko-gift-effects"><summary>查看奖励效果（' + 列表.length + '件）</summary>' +
      '<ul class="pko-gift-effects-list">';
    for (var i = 0; i < 列表.length; i += 1) {
      var 项 = 列表[i] || {};
      var 说明文字 = 文本(项.说明).trim();
      h += '<li class="pko-gift-effect">' +
        '<span class="pko-gift-effect-name">' + 转义(文本(项.名) || '未命名馈赠') + '</span>' +
        '<span class="pko-gift-effect-desc">' + 转义(说明文字 || '目录尚未提供效果说明') + '</span></li>';
    }
    return h + '</ul></details>';
  }

  /* 保存前把“默认全量”归为缺省；无效旧值原样保留，交给界面提示和作者修正。 */
  function 规整馈赠默认(行, 来源目录) {
    var 来源 = 找来源(来源目录, 行 && 行.来源神兽原名);
    ['普通', '高级'].forEach(function (档) {
      var 字段 = 档 + '馈赠ID列表';
      if (!有字段(行, 字段)) return;
      var 选择 = 馈赠选择(行, 字段, 馈赠候选(来源, 档));
      if (!选择.无效 && !选择.值) delete 行[字段];
    });
  }

  function 有无效馈赠(行们, 来源目录) {
    return 行们.some(function (行) {
      var 来源 = 找来源(来源目录, 行 && 行.来源神兽原名);
      return ['普通', '高级'].some(function (档) {
        var 字段 = 档 + '馈赠ID列表';
        return 有字段(行, 字段) && 馈赠选择(行, 字段, 馈赠候选(来源, 档)).无效;
      });
    });
  }

  function 馈赠控件(行, 来源, 档, 控件前缀, 行ID) {
    var 字段 = 档 + '馈赠ID列表';
    var 候选 = 馈赠候选(来源, 档);
    var 选择 = 馈赠选择(行, 字段, 候选);
    var 控件ID = 控件前缀 + (档 === '普通' ? '-normal-gift' : '-advanced-gift');
    var 错误ID = 控件ID + '-error';
    var h = '<div class="pko-gift-field pko-gift-gift-field"><div class="pko-gift-labelline"><label for="' + 控件ID + '">' + 档 + '馈赠</label>' +
      字段帮助(档 === '普通' ? '普通档；“默认：全部馈赠”表示本档全部奖励都在候选范围内，不是一次全部发放；也可只选一件，只保留该件。' : '高级档；仅主神兽可设，并须勾选“包含高级馈赠”；“默认：全部馈赠”表示本档全部奖励都在候选范围内，不是一次全部发放。') + '</div>' +
      '<select id="' + 控件ID + '" data-pkogift-field="' + 字段 + '" data-row-id="' + 行ID + '" data-reward-selectable' +
      (选择.无效 ? ' class="pko-gift-invalid" data-pkogift-invalid="true" aria-invalid="true" aria-describedby="' + 错误ID + '"' : '') +
      (候选.length || 选择.无效 ? '' : ' disabled') + '>';
    h += '<option value=""' + (!选择.无效 && !选择.值 ? ' selected' : '') + '>默认：全部馈赠（候选范围）</option>';
    if (选择.无效) h += '<option value="__invalid__" selected disabled>当前选择无效，请重新选择</option>';
    for (var j = 0; j < 候选.length; j += 1) {
      var 项 = 候选[j] || {};
      var id = 文本(项.id);
      h += '<option value="' + 转义(id) + '"' + (选择.值 === id ? ' selected' : '') + '>' +
        转义(文本(项.名) || '未命名馈赠') + '</option>';
    }
    h += '</select>' + (选择.无效 ? '<span id="' + 错误ID +
      '" class="pko-gift-field-error" role="alert">当前选择无效，请重新选择。</span>' : '') +
      馈赠预览(候选, 选择) + '</div>';
    return h;
  }

  function 字段帮助(话) {
    return '<span class="pko-gift-field-help" tabindex="0" title="' + 转义(话) +
      '" aria-label="' + 转义(话) + '">?</span>';
  }

  var 选物 = (function () {
    function 取项(x) {
      if (是数组(x)) return {值:文本(x[0]), 名:文本(x[1]), 组:'', 说明:'', 原:x};
      x = x || {};
      return {
        值: 文本(x.值 != null ? x.值 : x.id),
        名: 文本(x.名 != null ? x.名 : (x.label != null ? x.label : '')),
        组: 文本(x.组),
        说明: 文本(x.说明),
        原: x
      };
    }
    function 选项(候选, 当前值, 配置) {
      var c = 配置 || {};
      var 当前 = 文本(当前值);
      var 空值 = c.空值 == null ? '' : 文本(c.空值);
      var 空话 = c.空话 == null ? '请选择' : 文本(c.空话);
      var 固定 = 是数组(c.固定) ? c.固定 : [];
      var 组序 = 是数组(c.组序) ? c.组序.map(文本) : null;
      var 组名 = c.组名 || null;
      var 分组 = typeof c.分组 === 'function' ? c.分组 : function (x) { return x.组; };
      var 禁用 = c.禁用 || null;
      var 列表 = (是数组(候选) ? 候选 : []).map(取项).filter(function (x) { return x.值 !== ''; });
      var 有当前 = 列表.some(function (x) { return x.值 === 当前; });
      var 固定有当前 = 固定.some(function (x) { return 取项(x).值 === 当前; });
      var h = '';
      if (c.固定首项 !== false) {
        h += '<option value="' + 转义(空值) + '"' + (!c.无效 && !当前 ? ' selected' : '') + '>' +
          转义(空话) + '</option>';
      }
      固定.forEach(function (x) {
        var p = 取项(x);
        h += '<option value="' + 转义(p.值) + '"' + (!c.无效 && p.值 === 当前 ? ' selected' : '') +
          (p.原 && p.原.禁用 ? ' disabled' : '') + '>' + 转义(p.名) + '</option>';
      });
      if (c.无效) h += '<option value="__invalid__" selected disabled>' +
        转义(c.无效话 || '当前选择无效，请重新选择') + '</option>';
      if (当前 && !有当前 && !固定有当前 && c.保留无效值) {
        h += '<option value="' + 转义(当前) + '" selected disabled>' + 转义(当前) +
          转义(c.无效尾 || '（不可用）') + '</option>';
      }
      function 项(x) {
        var 选中 = !c.无效 && x.值 === 当前;
        var 禁 = !!(禁用 && typeof 禁用.has === 'function' && 禁用.has(x.值) && !选中);
        var 说 = x.说明 ? ' title="' + 转义(x.说明) + '" data-说明="' + 转义(x.说明) + '"' : '';
        return '<option value="' + 转义(x.值) + '"' + (选中 ? ' selected' : '') +
          (禁 ? ' disabled' : '') + 说 + '>' + 转义(x.名 || c.空名 || x.值) + '</option>';
      }
      if (组序) {
        var 桶 = Object.create(null);
        列表.forEach(function (x) {
          var g = 文本(分组(x));
          if (!桶[g]) 桶[g] = [];
          桶[g].push(x);
        });
        组序.forEach(function (g) {
          if (!桶[g] || !桶[g].length) return;
          h += '<optgroup label="' + 转义(组名 && 组名[g] != null ? 组名[g] : g) + '">' +
            桶[g].map(项).join('') + '</optgroup>';
          delete 桶[g];
        });
        Object.keys(桶).forEach(function (g) {
          if (桶[g].length) h += 桶[g].map(项).join('');
        });
      } else {
        h += 列表.map(项).join('');
      }
      return h;
    }
    function 预览(候选, 当前值, 配置) {
      var c = 配置 || {};
      var 当前 = 文本(当前值);
      var 列表 = (是数组(候选) ? 候选 : []).map(取项).filter(function (x) {
        return x.值 !== '' && (!当前 || x.值 === 当前);
      });
      if (!列表.length) return '';
      var h = '<details class="' + 转义(c.类 || 'pko-gift-effects') + '"><summary>' +
        转义(c.标题 || ('查看奖励效果（' + 列表.length + '件）')) + '</summary><ul class="' +
        转义(c.列表类 || 'pko-gift-effects-list') + '">';
      列表.forEach(function (x) {
        h += '<li class="' + 转义(c.项类 || 'pko-gift-effect') + '">' +
          '<span class="' + 转义(c.名类 || 'pko-gift-effect-name') + '">' +
          转义(x.名 || '未命名馈赠') + '</span><span class="' +
          转义(c.说明类 || 'pko-gift-effect-desc') + '">' +
          转义(x.说明 || c.缺说明 || '目录尚未提供效果说明') + '</span></li>';
      });
      return h + '</ul></details>';
    }
    function 筛选(容器, 查询) {
      if (!容器 || !容器.querySelectorAll) return 0;
      var 词 = 文本(查询).toLowerCase();
      var 命中 = 0;
      var 列 = 容器.querySelectorAll('select[data-reward-selectable]');
      for (var i = 0; i < 列.length; i += 1) {
        var sel = 列[i];
        if (sel.getAttribute('data-reward-all') == null) {
          sel.setAttribute('data-reward-all', sel.innerHTML);
        }
        var 全 = sel.getAttribute('data-reward-all') || '';
        var 当前 = sel.value;
        var 盒 = sel.ownerDocument.createElement('div');
        盒.innerHTML = 全;
        var 项们 = 盒.querySelectorAll('option');
        for (var j = 0; j < 项们.length; j += 1) {
          var op = 项们[j];
          var 保 = op.value === '' || op.value === '__invalid__' || op.value === 当前;
          var 文 = (op.textContent || '') + ' ' + op.value + ' ' +
            (op.getAttribute('data-说明') || '');
          if (!保 && 文.toLowerCase().indexOf(词) < 0) op.parentNode.removeChild(op);
          else 命中 += 1;
        }
        var 组们 = 盒.querySelectorAll('optgroup');
        for (var k = 0; k < 组们.length; k += 1) {
          if (!组们[k].querySelector('option')) 组们[k].parentNode.removeChild(组们[k]);
        }
        sel.innerHTML = 盒.innerHTML;
        if (当前) {
          var 回 = sel.querySelectorAll('option');
          for (var m = 0; m < 回.length; m += 1) {
            if (回[m].value === 当前) { sel.value = 当前; break; }
          }
        }
      }
      return 命中;
    }
    function 挂搜索(容器) {
      if (!容器 || !容器.addEventListener) return;
      容器.addEventListener('input', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute || t.getAttribute('data-reward-search') == null) return;
        var 范围 = t.closest ? (t.closest('[data-reward-scope]') || 容器) : 容器;
        筛选(范围, t.value);
      });
    }
    return {选项:选项, 预览:预览, 筛选:筛选, 挂搜索:挂搜索};
  })();

  /* 共用奖励行：只负责“选道具 + 数量 + 概率 + 删除”的编辑与校验骨架。
     候选来源、资格过滤、概率语义、来源/发生条件/结算字段和保存目标仍由调用方注入。 */
  var 奖励行 = (function () {
    function 属性(名, 值) {
      if (!名 || 值 == null || 值 === '') return '';
      return 值 === true ? ' ' + 名 : ' ' + 名 + '="' + 转义(值) + '"';
    }
    function 值属性(值) {
      return ' value="' + 转义(值 == null ? '' : 值) + '"';
    }
    function 选项HTML(候选, 当前, 配置) {
      return 选物.选项(候选, 当前, 配置 || {});
    }
    function 道具框(c) {
      c = c || {};
      return '<label>' + 转义(c.标签 || '道具') +
        '<select' + 属性('class', c.类 == null ? 'bp-sel' : c.类) + 属性(c.键属性, c.键) +
        (c.可搜 === false ? '' : ' data-reward-selectable') + '>' +
        选项HTML(c.候选 || [], c.值, c.选项配置 || {}) + '</select></label>';
    }
    function 数量框(c) {
      c = c || {};
      return '<label>' + 转义(c.标签 || '数量') +
        '<input' + 属性('class', c.类 == null ? 'bp-num' : c.类) + ' type="number"' +
        属性('min', c.最小 == null ? 1 : c.最小) +
        属性('max', c.最大 == null ? 99 : c.最大) +
        属性('step', c.步长 == null ? 1 : c.步长) +
        属性(c.键属性, c.键) + 值属性(c.值) + '></label>';
    }
    function 概率框(c) {
      c = c || {};
      var 输入 = '<input' + 属性('id', c.id) + 属性('class', c.类 == null ? 'bp-num' : c.类) +
        ' type="number"' + 属性('min', c.最小 == null ? 0 : c.最小) +
        属性('max', c.最大 == null ? 100 : c.最大) +
        属性('step', c.步长 == null ? 'any' : c.步长) +
        属性(c.键属性, c.键) + (c.额外 || '') + 值属性(c.值) + '>';
      if (!c.百分号) return '<label>' + 转义(c.标签 || '概率 (%)') + 输入 + '</label>';
      return '<div' + 属性('class', c.外类) + '>' + 输入 + '<span aria-hidden="true">%</span></div>';
    }
    function 删除按钮(c) {
      c = c || {};
      return '<button type="button"' + 属性('class', c.类 == null ? 'bp-btn' : c.类) +
        属性(c.键属性, c.键) + 属性('aria-label', c.说明) + '>' + 转义(c.名 || '删除') + '</button>';
    }
    /* 行包/内包可切换 div、fieldset 等；data-* 字段名由调用方传入，不绑定某一种奖励。 */
    function 行(c) {
      c = c || {};
      var 内 = 道具框({
        标签: c.道具标签 || '道具', 类: c.道具类, 键属性: c.键属性,
        键: c.道具键 || '道具ID', 候选: c.候选, 值: c.道具值,
        选项配置: c.选项配置, 可搜: c.可搜
      }) + 数量框({
        标签: c.数量标签 || '数量', 类: c.数量类, 键属性: c.键属性,
        键: c.数量键 || '数量', 值: c.数量, 最小: c.最小数量, 最大: c.最大数量, 步长: c.数量步长
      }) + 概率框({
        标签: c.概率标签 || '概率 (%)', 类: c.概率类, 键属性: c.键属性,
        键: c.概率键 || '百分比', 值: c.百分比, 最小: c.最小概率, 最大: c.最大概率,
        步长: c.概率步长, 额外: c.概率额外, 百分号: c.百分号, 外类: c.概率外类
      });
      if (c.内包) 内 = '<' + c.内包 + 属性('class', c.内类) + 属性(c.内属性名, c.内属性值) + '>' + 内 + '</' + c.内包 + '>';
      var 删 = 删除按钮({
        类: c.删除类, 键属性: c.删除属性名, 键: c.删除键,
        说明: c.删除说明, 名: c.删除标签 || '删除'
      });
      var 包 = c.行包 || 'div';
      return '<' + 包 + 属性('class', c.行类) + 属性(c.行属性名, c.行号) + '>' +
        (c.图例 ? '<legend>' + 转义(c.图例) + '</legend>' : '') + 内 + 删 + '</' + 包 + '>';
    }
    /* 保存前把一行的数量与概率归一化；百分数入、0～1 出，字段名和错误文案由调用方指定。 */
    function 读(row, c) {
      c = c || {};
      row = row || {};
      var 数量键 = 文本(c.数量键) || '数量';
      var 概率键 = 文本(c.概率键) || '概率';
      var 百分比键 = 文本(c.百分比键) || '百分比';
      var 最小 = c.最小数量 == null ? 1 : c.最小数量;
      var 最大 = c.最大数量 == null ? 99 : c.最大数量;
      var 数量 = Number(row[数量键]);
      var 百分比 = row[百分比键];
      var 概率 = 百分比 === undefined ? Number(row[概率键]) : (百分比 === '' ? NaN : Number(百分比) / 100);
      if (!Number.isInteger(数量) || 数量 < 最小 || 数量 > 最大 ||
          !Number.isFinite(概率) || 概率 < 0 || 概率 > 1) {
        throw Error((文本(c.前缀) || '') + (文本(c.错误) ||
          ('数量应为 ' + 最小 + '～' + 最大 + ' 的整数，概率应为 0～100%。')));
      }
      var 结果 = {};
      Object.keys(row).forEach(function (k) { if (k !== 百分比键) 结果[k] = row[k]; });
      结果[数量键] = 数量;
      结果[概率键] = 概率;
      return 结果;
    }
    return {选项:选物.选项, 选项HTML:选项HTML, 道具框:道具框, 数量框:数量框, 概率框:概率框, 删除按钮:删除按钮, 行:行, 读:读};
  })();

  function 界面(目录, 地区列表, 行数组, 界面状态) {
    var 来源目录 = 是数组(目录) ? 目录 : [];
    var 地区们 = 是数组(地区列表) ? 地区列表 : [];
    var 行们 = 是数组(行数组) ? 行数组 : [];
    var 状态 = 界面状态 || {};
    var 添地区 = 文本(状态.添地区), 添来源 = 文本(状态.添来源), 地区筛选 = 文本(状态.地区筛选);
    var 来源项 = 来源目录.map(function (g) {
      var 讲 = [];
      if (文本(g && g.方向)) 讲.push(文本(g.方向));
      if (文本(g && g.主类型)) 讲.push(文本(g.主类型));
      return { 值: 文本(g && g.原名), 名: 文本(g && g.名) || 文本(g && g.原名), 主神兽: !!(g && g.主神兽), 说明: 讲.join(' · '), 原: g };
    });
    var 地区项 = 地区们.map(function (x) { return { 值: 文本(x), 名: 文本(x) }; });
    var h = '<div class="pko-gift">';

    h += '<div class="pko-gift-head">' +
      '<div class="pko-gift-titleline"><h3 class="pko-gift-heading">神兽馈赠来源</h3>' +
      '<span class="pko-gift-help" tabindex="0" title="' + 转义(说明) + '" aria-label="' +
      转义(说明) + '">?</span></div>' +
      '<div class="pko-gift-overview"><span>共 ' + 行们.length + ' 条来源</span>' +
      '<span>本卡自定义奖励策略</span></div>' +
      '<button type="button" class="pko-gift-add" data-pkogift-act="添加">添加来源</button></div>';

    h += '<div class="pko-gift-filter"><label>搜索宝可梦 / 地区<input type="search" data-reward-search placeholder="输入名称或地区筛选"></label>' +
      '<label>只看地区<select data-pkogift-filter-region data-reward-selectable>' +
      选物.选项(地区项, 地区筛选, { 空话: '全部地区' }) + '</select></label></div>';

    h += '<div class="pko-gift-quickadd"><label>按地区<select data-pkogift-add-region data-reward-selectable>' +
      选物.选项(地区项, 添地区, { 空话: '选择地区' }) + '</select></label>' +
      '<label>按宝可梦<select data-pkogift-add-source data-reward-selectable>' +
      选物.选项(来源项, 添来源, {
        空话: '选择宝可梦',
        组序: ['主神兽', '一般神兽'],
        组名: { 主神兽: '主神兽', 一般神兽: '一般神兽' },
        分组: function (x) { return x && x.原 && x.原.主神兽 ? '主神兽' : '一般神兽'; }
      }) + '</select></label>' +
      '<button type="button" class="pko-gift-add" data-pkogift-act="快速添加">按地区添加</button></div>';

    if (!行们.length) {
      h += '<div class="pko-gift-empty"><p>点击上方“添加来源”，选择神兽和奖励。</p></div>';
    }

    for (var i = 0; i < 行们.length; i += 1) {
      var 行 = 行们[i] || {};
      var 行ID = 转义(文本(行.id));
      var 来源原名 = 文本(行.来源神兽原名);
      var 来源 = 找来源(来源目录, 来源原名);
      var 地区 = 文本(行.地区);
      var 来源名 = 来源 ? (文本(来源.名) || 文本(来源.原名) || '未命名神兽') : (来源原名 || '未识别来源');
      var 主神兽 = !!(来源 && 来源.主神兽);
      var 控件前缀 = 'pko-gift-' + i;

      h += '<details class="pko-gift-card" data-pkogift-card-region="' + 转义(地区) + '"' +
        (地区筛选 && 地区筛选 !== 地区 ? ' hidden' : '') + ' open>' +
        '<summary class="pko-gift-summary"><span class="pko-gift-summary-copy">' +
        '<span class="pko-gift-summary-title">' + 转义(来源名) + '</span>' +
        '<span class="pko-gift-summary-separator" aria-hidden="true">·</span>' +
        '<span class="pko-gift-summary-region">' + 转义(地区 || '未选地区') + '</span>' +
        (主神兽 ? '<span class="pko-gift-primary">主神兽</span>'
          : 来源 ? '<span class="pko-gift-primary">一般神兽</span>'
          : '<span class="pko-gift-primary">未识别来源</span>') +
        (行.锁来源 ? '<span class="pko-gift-primary">已保存来源</span>'
          : '<span class="pko-gift-primary">新建来源</span>') +
        '</span><span class="pko-gift-chevron" aria-hidden="true">⌄</span></summary>' +
        '<div class="pko-gift-body"><div class="pko-gift-grid">';

      h += '<div class="pko-gift-field"><label for="' + 控件前缀 + '-source">来源神兽</label>' +
        '<select id="' + 控件前缀 + '-source" data-pkogift-field="来源神兽原名" data-row-id="' + 行ID + '" data-reward-selectable' + (行.锁来源 ? ' disabled' : '') + '>' +
        来源选项(来源目录, 来源原名, 来源) + '</select></div>';

      h += '<div class="pko-gift-field"><label for="' + 控件前缀 + '-region">遭遇地区</label>' +
        '<select id="' + 控件前缀 + '-region" data-pkogift-field="地区" data-row-id="' + 行ID + '" data-reward-selectable' + (行.锁来源 ? ' disabled' : '') + '>' +
        地区选项(地区们, 地区) + '</select></div>';

      h += '<div class="pko-gift-field"><div class="pko-gift-labelline"><label for="' + 控件前缀 + '-name">遭遇名称</label>' +
        字段帮助('保存后作为遭遇名称，并用于同名拦截；不是来源物种名。') + '</div>' +
        '<input id="' + 控件前缀 + '-name" type="text" value="' + 转义(文本(行.名)) +
        '" data-pkogift-field="名" data-row-id="' + 行ID + '"></div>';

      h += '<div class="pko-gift-field"><div class="pko-gift-labelline"><label for="' + 控件前缀 + '-level">神兽等级</label>' +
        字段帮助('来源神兽等级 1～150；保存后成为该遭遇敌方单位的等级。') + '</div>' +
        '<input id="' + 控件前缀 + '-level" type="number" value="' + 转义(文本(行.等级)) +
        '" data-pkogift-field="等级" data-row-id="' + 行ID + '"></div>';

      h += '<div class="pko-gift-field"><div class="pko-gift-labelline"><label for="' + 控件前缀 + '-normal">普通馈赠概率</label>' +
        字段帮助('填写 0～100 的百分数，影响玩家战后本档馈赠的机会；请先选好来源神兽和对应普通馈赠奖励。按本页说明，本卡须同时开启「神兽馈赠」和「道具品阶」才会实际发放。') + '</div>' +
        奖励行.概率框({
          id: 控件前缀 + '-normal', 类: '', 外类: 'pko-gift-percent',
          键属性: 'data-pkogift-field', 键: '普通概率',
          额外: ' data-row-id="' + 行ID + '"', 值: 概率百分数(行.普通概率), 百分号: true
        }) + '</div>';

      h += 馈赠控件(行, 来源, '普通', 控件前缀, 行ID);

      h += '</div><div class="pko-gift-advanced' + (主神兽 ? '' : ' pko-gift-advanced-note') + '">';
      if (主神兽) {
        h += '<div class="pko-gift-check"><input id="' + 控件前缀 + '-advanced" type="checkbox" value="true"' +
          (行.高级 === true ? ' checked' : '') + ' data-pkogift-field="高级" data-row-id="' + 行ID + '">' +
          '<label for="' + 控件前缀 + '-advanced">包含高级馈赠</label>' +
          字段帮助('勾选后才结算高级档；仅主神兽来源可设。') + '</div>' +
          '<div class="pko-gift-field"><div class="pko-gift-labelline"><label for="' + 控件前缀 + '-advanced-rate">高级馈赠概率</label>' +
          字段帮助('填写 0～100 的百分数，影响玩家战后本档馈赠的机会；仅主神兽来源可设，并须勾选“包含高级馈赠”。请先选好来源神兽和对应高级馈赠奖励；本卡还须同时开启「神兽馈赠」和「道具品阶」才会实际发放。') + '</div>' +
          奖励行.概率框({
            id: 控件前缀 + '-advanced-rate', 类: '', 外类: 'pko-gift-percent',
            键属性: 'data-pkogift-field', 键: '高级概率',
            额外: ' data-row-id="' + 行ID + '"', 值: 概率百分数(行.高级概率), 百分号: true
          }) + '</div>' +
          馈赠控件(行, 来源, '高级', 控件前缀, 行ID);
      } else {
        h += '<span>' + (!来源原名 ? '请选择主神兽来源后再设置高级馈赠。' :
          (!来源 ? '未识别来源，无法确认高级馈赠资格。' : '仅主神兽可设置高级馈赠。')) + '</span>';
        /* 无高级资格时不给候选；旧的高级非法值仍可选“默认”清除。 */
        if (有字段(行, '高级馈赠ID列表')) h += 馈赠控件(行, 来源, '高级', 控件前缀, 行ID);
      }
      h += '</div>' + (行.锁来源 ? '<p>已保存来源的地区与物种固定，以保留已获道具的来源。删除后不再开放该遭遇。</p>' : '') + '<div class="pko-gift-actions">' +
        '<button type="button" class="pko-gift-delete" data-pkogift-act="删除" data-row-id="' + 行ID +
        '">删除来源</button></div></div></details>';
    }

    h += '</div>';
    return h;
  }

  var 样式表 = [
    '.pko-gift{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding:12px;',
    'border:1px solid var(--pko-bd,#ded2c2);border-radius:16px;background:var(--pko-bg2,#f8f2e8);',
    'color:var(--pko-tx,#4f453b);font-size:13px;line-height:1.5}',
    '.pko-gift *{box-sizing:border-box}',
    '.pko-gift .pko-gift-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0;margin-bottom:10px}',
    '.pko-gift .pko-gift-titleline{display:flex;align-items:center;gap:5px;flex:1 1 170px;min-width:0}',
    '.pko-gift .pko-gift-heading{flex:1;min-width:0;margin:0;font-size:16px;font-weight:700;line-height:1.4}',
    '.pko-gift .pko-gift-help{display:inline-flex;align-items:center;justify-content:center;flex:0 0 44px;',
    'width:44px;height:44px;margin:-10px 0;border:1px solid var(--pko-bd,#d8c9b7);border-radius:50%;',
    'background:var(--pko-bg,#fffaf2);color:var(--pko-tx2,#827364);font-size:13px;font-weight:700;cursor:help}',
    '.pko-gift .pko-gift-overview{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:3px 8px;',
    'flex:1 1 190px;min-width:0;color:var(--pko-tx2,#827364);font-size:11px;text-align:center}',
    '.pko-gift .pko-gift-overview span{max-width:100%;overflow-wrap:anywhere}',
    '.pko-gift button,.pko-gift input,.pko-gift select{font:inherit}',
    '.pko-gift button{min-height:44px;border-radius:12px;cursor:pointer;touch-action:manipulation}',
    '.pko-gift .pko-gift-add,.pko-gift .pko-gift-empty-add{max-width:100%;min-width:96px;padding:9px 16px;',
    'border:1px solid var(--pko-accent,#a77f60);background:var(--pko-accent,#a77f60);',
    'color:var(--pko-on-accent,#fffaf2);font-weight:700;box-shadow:0 2px 6px rgba(91,67,44,.10)}',
    '.pko-gift .pko-gift-add:hover,.pko-gift .pko-gift-empty-add:hover{background:var(--pko-hd,#eadbc8);',
    'color:var(--pko-tx,#4f453b)}',
    '.pko-gift .pko-gift-filter,.pko-gift .pko-gift-quickadd{display:flex;align-items:flex-end;flex-wrap:wrap;gap:8px;min-width:0;margin:0 0 10px}',
    '.pko-gift .pko-gift-filter label,.pko-gift .pko-gift-quickadd label{display:flex;flex:1 1 150px;flex-direction:column;gap:4px;min-width:0;',
    'color:var(--pko-tx,#4f453b);font-size:12px;font-weight:600}',
    '.pko-gift .pko-gift-filter :is(input,select),.pko-gift .pko-gift-quickadd select{display:block;width:100%;max-width:100%;min-width:0;',
    'min-height:44px;padding:8px 10px;border:1px solid var(--pko-bd,#d8c9b7);border-radius:11px;background:var(--pko-bg,#fffdf8);',
    'color:var(--pko-tx,#4f453b);font:inherit;line-height:1.35}',
    '.pko-gift .pko-gift-quickadd .pko-gift-add{align-self:flex-end;flex:0 0 auto;min-width:120px}',
    '.pko-gift .pko-gift-card[hidden]{display:none}',
    '.pko-gift .pko-gift-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;',
    'min-height:168px;padding:22px 14px;border:1px dashed var(--pko-bd,#d8c9b7);border-radius:14px;',
    'background:var(--pko-bg,#fffaf2);color:var(--pko-tx2,#827364);text-align:center}',
    '.pko-gift .pko-gift-empty strong{color:var(--pko-tx,#4f453b);font-size:14px}',
    '.pko-gift .pko-gift-empty-add{min-width:160px}',
    '.pko-gift .pko-gift-card{min-width:0;margin:8px 0 0;border:1px solid var(--pko-bd,#ded2c2);',
    'border-radius:14px;background:var(--pko-bg,#fffaf2)}',
    '.pko-gift .pko-gift-summary{display:flex;align-items:center;gap:8px;min-width:0;min-height:48px;',
    'padding:8px 11px;border-radius:13px;cursor:pointer;list-style:none;user-select:none}',
    '.pko-gift .pko-gift-summary::-webkit-details-marker{display:none}',
    '.pko-gift .pko-gift-summary:hover{background:var(--pko-hd,#f4eadc)}',
    '.pko-gift .pko-gift-card[open] .pko-gift-summary{border-bottom:1px solid var(--pko-bd,#ded2c2);',
    'border-radius:13px 13px 0 0}',
    '.pko-gift .pko-gift-summary-copy{display:flex;align-items:center;flex-wrap:wrap;gap:3px 6px;flex:1;min-width:0}',
    '.pko-gift .pko-gift-summary-title{font-size:14px;font-weight:700;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-summary-separator{color:var(--pko-tx2,#827364)}',
    '.pko-gift .pko-gift-summary-region{min-width:0;color:var(--pko-tx2,#827364);font-size:12px;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-primary{display:inline-flex;align-items:center;min-height:22px;padding:1px 7px;',
    'border:1px solid var(--pko-bd,#ded2c2);border-radius:999px;background:var(--pko-bg2,#f8f2e8);',
    'color:var(--pko-tx2,#827364);font-size:11px;font-weight:600;white-space:nowrap}',
    '.pko-gift .pko-gift-chevron{flex:0 0 20px;width:20px;text-align:center;color:var(--pko-tx2,#827364);',
    'font-size:18px;line-height:1;transition:transform .15s}',
    '.pko-gift .pko-gift-card[open] .pko-gift-chevron{transform:rotate(180deg)}',
    '.pko-gift .pko-gift-body{min-width:0;padding:10px}',
    '.pko-gift .pko-gift-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;min-width:0}',
    '.pko-gift .pko-gift-field{display:flex;flex-direction:column;gap:5px;min-width:0;max-width:100%}',
    '.pko-gift .pko-gift-field>label,.pko-gift .pko-gift-labelline>label{color:var(--pko-tx,#4f453b);font-size:12px;font-weight:600}',
    '.pko-gift .pko-gift-labelline{display:flex;align-items:center;gap:5px;min-width:0;min-height:20px}',
    '.pko-gift .pko-gift-field-help{display:inline-flex;align-items:center;justify-content:center;flex:0 0 20px;',
    'width:20px;height:20px;border:1px solid var(--pko-bd,#d8c9b7);border-radius:50%;',
    'background:var(--pko-bg2,#f8f2e8);color:var(--pko-tx2,#827364);font-size:11px;font-weight:700;cursor:help}',
    '.pko-gift .pko-gift-field-error{color:var(--pko-tx2,#827364);font-size:12px;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-effects{min-width:0;margin-top:2px}',
    '.pko-gift .pko-gift-effects summary{min-width:0;padding:3px 0;color:var(--pko-tx2,#827364);',
    'font-size:12px;cursor:pointer;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-effects-list{display:flex;flex-direction:column;gap:5px;min-width:0;margin:6px 0 0;',
    'padding:0;list-style:none}',
    '.pko-gift .pko-gift-effect{min-width:0;padding:6px 8px;border:1px solid var(--pko-bd,#ded2c2);',
    'border-radius:9px;background:var(--pko-bg2,#f8f2e8);overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-effect-name{display:block;min-width:0;font-weight:600;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-effect-desc{display:block;min-width:0;margin-top:2px;color:var(--pko-tx2,#827364);',
    'font-size:12px;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-empty p{margin:0;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-field select.pko-gift-invalid{border-color:var(--pko-accent,#a77f60);background:var(--pko-hd,#f4eadc)}',
    '.pko-gift .pko-gift-field input,.pko-gift .pko-gift-field select{display:block;width:100%;max-width:100%;min-width:0;',
    'min-height:44px;margin:0;padding:8px 10px;border:1px solid var(--pko-bd,#d8c9b7);border-radius:11px;',
    'background:var(--pko-bg,#fffdf8);color:var(--pko-tx,#4f453b);line-height:1.35}',
    '.pko-gift .pko-gift-field select{cursor:pointer;text-overflow:ellipsis}',
    '.pko-gift .pko-gift-percent{display:flex;align-items:center;min-width:0;max-width:100%;gap:6px}',
    '.pko-gift .pko-gift-percent input{flex:1;min-width:0}',
    '.pko-gift .pko-gift-percent>span{display:inline-flex;align-items:center;justify-content:center;flex:0 0 30px;',
    'width:30px;min-height:44px;color:var(--pko-tx2,#827364);font-weight:700}',
    '.pko-gift .pko-gift-advanced{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:10px;',
    'min-width:0;margin-top:10px;padding:10px;border:1px solid var(--pko-bd,#e2d6c6);border-radius:12px;',
    'background:var(--pko-bg2,#f8f2e8)}',
    '.pko-gift .pko-gift-check{display:flex;align-items:center;gap:8px;min-width:0;min-height:44px}',
    '.pko-gift .pko-gift-check input{flex:0 0 22px;width:22px;height:22px;margin:0;accent-color:var(--pko-accent,#a77f60);cursor:pointer}',
    '.pko-gift .pko-gift-check label{display:flex;align-items:center;min-height:44px;min-width:0;font-weight:600;cursor:pointer;overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-advanced-note{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-height:44px;color:var(--pko-tx2,#827364);font-size:12px}',
    '.pko-gift .pko-gift-advanced-note span{overflow-wrap:anywhere}',
    '.pko-gift .pko-gift-advanced-note>.pko-gift-gift-field{flex:1 1 260px}',
    '.pko-gift .pko-gift-advanced>.pko-gift-gift-field{grid-column:1/-1}',
    '.pko-gift .pko-gift-actions{display:flex;justify-content:flex-end;min-width:0;margin-top:10px}',
    '.pko-gift .pko-gift-delete{max-width:100%;min-width:96px;padding:8px 14px;border:1px solid var(--pko-bd,#d8c9b7);',
    'background:var(--pko-bg,#fffaf2);color:var(--pko-tx2,#827364)}',
    '.pko-gift .pko-gift-delete:hover{border-color:var(--pko-accent,#a77f60);background:var(--pko-hd,#f4eadc);',
    'color:var(--pko-tx,#4f453b)}',
    '.pko-gift button:focus,.pko-gift input:focus,.pko-gift select:focus,.pko-gift summary:focus,.pko-gift .pko-gift-help:focus,.pko-gift .pko-gift-field-help:focus{',
    'outline:2px solid var(--pko-accent,#a77f60);outline-offset:2px}',
    '@media(max-width:360px){.pko-gift{padding:10px}.pko-gift .pko-gift-head{gap:6px}',
    '.pko-gift .pko-gift-titleline{flex-basis:100%}.pko-gift .pko-gift-overview{justify-content:flex-start;flex-basis:100%;text-align:left}',
    '.pko-gift .pko-gift-add{width:100%}.pko-gift .pko-gift-grid,.pko-gift .pko-gift-advanced{grid-template-columns:minmax(0,1fr)}',
    '.pko-gift .pko-gift-body{padding:8px}.pko-gift .pko-gift-advanced{padding:8px}',
    '.pko-gift .pko-gift-delete{width:100%}}',
    '@media(prefers-reduced-motion:reduce){.pko-gift .pko-gift-chevron{transition:none}}'
  ].join('');

  function 样式() {
    return 样式表;
  }

  var 草稿 = null, 卡引用 = null, 工程 = '', 序 = 0;
  function 复制(值) { return JSON.parse(JSON.stringify(值)); }
  function 取上下文(卡) {
    var 模组 = 卡 && 卡.战斗模组 || {};
    var 数据 = 根.宝可梦数据, 地区表 = 根.遇敌表;
    var 组 = 数据 && 数据.馈赠 && 数据.馈赠.神兽;
    if (!是数组(组) || !组.length || !地区表 || !是数组(地区表.地区们) || !根.宝可梦馈赠配置) throw Error('馈赠配置缺少官方目录或编译器');
    var 地区们 = 地区表.地区们.slice();
    var 已存 = 模组.馈赠登记 == null ? [] : 模组.馈赠登记;
    if (!是数组(已存) || 已存.some(function (x) { return !x || typeof x.id !== 'string'; })) throw Error('已存馈赠登记无法读取');
    var 程序遭遇 = 模组.程序遭遇 == null ? [] : 模组.程序遭遇;
    var 奖励遭遇 = 模组.奖励配置 == null ? [] : 模组.奖励配置.遭遇表;
    if (!是数组(程序遭遇) || !是数组(奖励遭遇)) throw Error('已存遭遇配置无法读取');
    var 已用 = 程序遭遇.concat(奖励遭遇);
    已用.forEach(function (x) { if (x.地区 && 地区们.indexOf(x.地区) < 0) 地区们.push(x.地区); });
    return {模组:模组, 组:组, 地区们:地区们, 已存:已存, 已用:已用};
  }

  function 取草稿(卡, 工程名, 已存) {
    if (!草稿 || 卡引用 !== 卡 || 工程 !== 工程名) {
      卡引用 = 卡;
      工程 = 工程名;
      草稿 = {行们:复制(已存), 状态:'', 忙:false, 改:false, 基准:JSON.stringify(已存), 添地区:'', 添来源:'', 地区筛选:''};
    } else if (!草稿.忙 && !草稿.改) {
      /* 干净草稿跟随已存来源刷新；有未保存改动时保留草稿，交给保存前的冲突守卫。 */
      var 最新基准 = JSON.stringify(已存);
      if (最新基准 !== 草稿.基准) {
        草稿.行们 = 复制(已存);
        草稿.基准 = 最新基准;
      }
    }
    return 草稿;
  }

  function 内容(上下文, 草) {
    var 行 = 草.行们.map(function (r) {
      return Object.assign({}, r, {锁来源:上下文.已存.some(function (x) { return x.id === r.id; })});
    });
    return 界面(上下文.组, 上下文.地区们, 行, {
      添地区: 草.添地区,
      添来源: 草.添来源,
      地区筛选: 草.地区筛选
    }) +
      '<button type="button" class="bp-btn" data-pkogift-save>保存馈赠来源</button>' +
      '<p data-pkogift-status role="status" aria-live="polite">' + 转义(草.状态) + '</p>';
  }

  function 作者段(卡, 工程名) {
    try {
      var 上下文 = 取上下文(卡), 草 = 取草稿(卡, 工程名, 上下文.已存);
      return '<div data-pkogift-panel><style>' + 样式() + '</style>' + 内容(上下文, 草) + '</div>';
    } catch (e) {
      return '<p role="alert">' + 转义(e.message) + '</p>';
    }
  }

  function 挂接(容器, 选项) {
    var 区 = 容器.querySelector('[data-pkogift-panel]');
    if (!区) return;
    var 卡 = 选项.取卡(), 工程名 = 选项.取工程();
    var 上下文 = 取上下文(卡), 草 = 取草稿(卡, 工程名, 上下文.已存);
    function 同源() { return 选项.取卡() === 卡 && 选项.取工程() === 工程名 && 选项.可编辑(); }
    function 状态(话) {
      草.状态 = 话;
      var 状 = 区.querySelector('[data-pkogift-status]');
      if (状) 状.textContent = 话;
    }
    function 应用筛选() {
      var 搜 = 区.querySelector('[data-reward-search]');
      var 词 = 搜 && 搜.value || '';
      if (选物 && typeof 选物.筛选 === 'function') 选物.筛选(区, 词);
      if (typeof 区.querySelectorAll !== 'function') return;
      var 地区 = 草.地区筛选 || '';
      var 片们 = 区.querySelectorAll('[data-pkogift-card-region]');
      for (var i = 0; i < 片们.length; i += 1) {
        var 片 = 片们[i];
        var 文 = (片.textContent || '').toLowerCase();
        片.hidden = (!!地区 && 片.getAttribute('data-pkogift-card-region') !== 地区) ||
          (!!词 && 文.indexOf(String(词).toLowerCase()) < 0);
      }
    }
    function 重画() {
      var 搜 = 区.querySelector('[data-reward-search]');
      var 词 = 搜 && 搜.value || '';
      区.innerHTML = '<style>' + 样式() + '</style>' + 内容(上下文, 草);
      var 新搜 = 区.querySelector('[data-reward-search]');
      if (新搜 && 词) 新搜.value = 词;
      应用筛选();
    }
    区.addEventListener('pokemon-author-saved', function () {
      if (!区.isConnected || !同源() || 草.忙 || 草.改) return;
      上下文 = 取上下文(卡);
      var 最新基准 = JSON.stringify(上下文.已存);
      if (最新基准 === 草.基准) return;
      草.行们 = 复制(上下文.已存);
      草.基准 = 最新基准;
      重画();
    });
    function 改字段(e) {
      if (草.忙 || !同源()) return;
      var t = e.target;
      if (t && t.getAttribute && t.hasAttribute) {
        if (t.hasAttribute('data-reward-search')) {
          if (e.type === 'input') 应用筛选();
          return;
        }
        if (t.hasAttribute('data-pkogift-filter-region')) {
          if (e.type !== 'change') return;
          草.地区筛选 = t.value;
          重画();
          return;
        }
        if (t.hasAttribute('data-pkogift-add-region')) {
          if (e.type !== 'change') return;
          草.添地区 = t.value;
          return;
        }
        if (t.hasAttribute('data-pkogift-add-source')) {
          if (e.type !== 'change') return;
          草.添来源 = t.value;
          return;
        }
      }
      var k = t && t.getAttribute && t.getAttribute('data-pkogift-field');
      var 行 = k && 草.行们.find(function (x) { return x.id === t.getAttribute('data-row-id'); });
      if (!行 || t.disabled) return;
      var 馈赠字段 = k === '普通馈赠ID列表' || k === '高级馈赠ID列表';
      /* 下拉只处理 change，避免浏览器的 input→change 连续触发把来源切换判成未切换。 */
      if ((k === '来源神兽原名' || 馈赠字段) && e.type !== 'change') return;
      var 换来源 = k === '来源神兽原名' && 行.来源神兽原名 !== t.value;
      if (k === '高级') 行.高级 = t.checked;
      else if (k === '等级') 行.等级 = t.value === '' ? null : Number(t.value);
      else if (k === '普通概率' || k === '高级概率') 行[k] = t.value === '' ? null : Number(t.value) / 100;
      else if (k === '来源神兽原名' || k === '地区' || k === '名') 行[k] = t.value;
      else if (馈赠字段) {
        if (t.value === '') delete 行[k];
        else {
          var 档 = k === '普通馈赠ID列表' ? '普通' : '高级';
          var 馈赠来源 = 找来源(上下文.组, 行.来源神兽原名);
          var 合法 = 馈赠候选(馈赠来源, 档).some(function (项) { return 项 && 项.id === t.value; });
          if (!合法) return;
          行[k] = [t.value];
        }
      } else return;
      草.改 = true;
      var 提示 = '尚未保存';
      if (换来源) {
        delete 行.普通馈赠ID列表;
        delete 行.高级馈赠ID列表;
        提示 = '尚未保存。来源已切换，两档馈赠恢复默认。';
        var 新来源 = 找来源(上下文.组, 行.来源神兽原名);
        if (新来源 && !新来源.主神兽 && 行.高级) {
          行.高级 = false;
          提示 += '高级馈赠已关闭。';
        }
      }
      状态(提示);
      if (e.type === 'change' && (k === '来源神兽原名' || k === '地区' || 馈赠字段)) 重画();
    }
    区.addEventListener('input', 改字段);
    区.addEventListener('change', 改字段);
    区.addEventListener('click', async function (e) {
      if (草.忙 || !同源() || !e.target || !e.target.closest) return;
      var 钮 = e.target.closest('[data-pkogift-act]');
      var 动作 = 钮 && 钮.getAttribute('data-pkogift-act');
      if (动作 === '添加') {
        var id;
        do { id = 'author-gift-' + Date.now().toString(36) + '-' + (++序); }
        while (上下文.已用.concat(草.行们).some(function (x) { return x.id === id; }));
        草.行们.push({id:id, 来源神兽原名:'', 地区:'', 名:'', 等级:null, 普通概率:null, 高级:false});
        草.改 = true;
      } else if (动作 === '快速添加') {
        var 地区 = 文本(草.添地区), 原名 = 文本(草.添来源);
        if (!地区 || !原名) { 状态('请先选择地区和宝可梦，再点“按地区添加”。'); return; }
        var 来源 = 找来源(上下文.组, 原名);
        if (!来源) { 状态('所选宝可梦不在官方馈赠目录里。'); return; }
        var 新ID;
        do { 新ID = 'author-gift-' + Date.now().toString(36) + '-' + (++序); }
        while (上下文.已用.concat(草.行们).some(function (x) { return x.id === 新ID; }));
        草.行们.push({id:新ID, 来源神兽原名:原名, 地区:地区, 名:'', 等级:null, 普通概率:null, 高级:false});
        草.地区筛选 = 地区;
        草.改 = true;
        状态('尚未保存。已按所选地区和宝可梦添加来源，请填写遭遇名称和等级。');
        重画();
        var 名字 = 区.querySelector('[data-row-id="' + 新ID + '"] input[data-pkogift-field="名"]');
        if (名字 && 名字.focus) 名字.focus();
        return;
      } else if (动作 === '删除') {
        草.行们 = 草.行们.filter(function (x) { return x.id !== 钮.getAttribute('data-row-id'); });
        草.改 = true;
      } else if (e.target.closest('[data-pkogift-save]')) {
        草.忙 = true;
        状态('正在保存…');
        try {
           上下文 = 取上下文(卡);
           var 最新基准 = JSON.stringify(上下文.已存);
           if (最新基准 !== 草.基准) {
             if (草.改) throw Error('馈赠来源已在其他入口变更，与当前未保存草稿冲突；草稿已保留，本次未保存。请重新打开工程后合并。');
             /* 干净草稿接受外部新增来源，避免旧草稿把新来源当成退役。 */
             草.行们 = 复制(上下文.已存);
             草.基准 = 最新基准;
           }
           草.行们.forEach(function (行) { 规整馈赠默认(行, 上下文.组); });
           var 基础 = {馈赠登记:上下文.已存, 程序遭遇:上下文.模组.程序遭遇 ?? null, 奖励配置:上下文.模组.奖励配置 ?? null};
          var 补 = 根.宝可梦馈赠配置.编译作者({模式:'pokemon', 模组:基础, 馈赠组:上下文.组, 地区们:上下文.地区们, 行们:草.行们});
          if (!补) { 状态('没有来源可保存'); return; }
          await 选项.保存(补);
          if (!同源()) return;
           上下文 = 取上下文(卡);
           草.行们 = 复制(上下文.已存);
           草.基准 = JSON.stringify(上下文.已存);
           草.改 = false;
           状态(有无效馈赠(草.行们, 上下文.组)
             ? '已保存。仍有无效馈赠选择，请修正后再保存。只影响此卡后续遭遇。'
             : '已保存。只影响此卡后续遭遇。');
           重画();
        } catch (err) {
          if (同源()) 状态('尚未确认保存：' + err.message);
        } finally { 草.忙 = false; }
        return;
      } else return;
      状态('尚未保存');
      重画();
    });
    应用筛选();
  }

  var API = {
    界面: 界面,
    样式: 样式,
    作者段: 作者段,
    挂接: 挂接,
    选物: 选物,
    奖励行: 奖励行
  };
  根.宝可梦馈赠界面 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window :
  (typeof globalThis !== 'undefined' ? globalThis : this)));
