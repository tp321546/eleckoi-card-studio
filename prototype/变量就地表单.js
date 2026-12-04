var 变量就地表单 = (function () {
  'use strict';

  var 当前视图 = new WeakMap();
  var 序号 = 0;
  var 拥有 = Object.prototype.hasOwnProperty;

  function 节点(doc, 标签, 文本) {
    var element = doc.createElement(标签);
    if (文本 !== undefined && 文本 !== null) {
      element.appendChild(doc.createTextNode(String(文本)));
    }
    return element;
  }

  function 安全文本(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  function 是有限数字(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function 转数字(value) {
    if (是有限数字(value)) {
      return { ok: true, value: value };
    }
    if (typeof value === 'string' && value.trim() !== '') {
      var number = Number(value);
      if (是有限数字(number)) {
        return { ok: true, value: number };
      }
    }
    return { ok: false };
  }

  function 类型信息(type) {
    if (typeof type !== 'string') {
      return null;
    }
    var key = type.toLowerCase();
    if (key === 'number' || type === '数字' || type === '数值') {
      return { kind: 'number', label: '数字' };
    }
    if (key === 'string' || key === 'text' || type === '文字' || type === '文本') {
      return { kind: 'string', label: '文字' };
    }
    if (key === 'boolean' || key === 'bool' || type === '是非' || type === '布尔') {
      return { kind: 'boolean', label: '是非' };
    }
    if (key === 'array' || type === '列表' || type === '数组') {
      return { kind: 'array', label: '列表' };
    }
    return null;
  }

  function 错误原因(error, fallback) {
    if (typeof error === 'string' && error.trim()) {
      return error;
    }
    if (error && typeof error.message === 'string' && error.message.trim()) {
      return error.message;
    }
    if (error && typeof error.error === 'string' && error.error.trim()) {
      return error.error;
    }
    return fallback || '未知原因';
  }

  function 聚焦(element) {
    if (!element || typeof element.focus !== 'function') {
      return;
    }
    try {
      element.focus({ preventScroll: true });
    } catch (ignore) {
      try {
        element.focus();
      } catch (ignoreAgain) {
        // 原焦点可能已被调用方移除；不因此影响草稿恢复。
      }
    }
  }

  function 记录现场(root, doc) {
    var active = doc.activeElement;
    var focus = null;

    if (active && root.contains(active)) {
      focus = { element: active };
      try {
        if (typeof active.selectionStart === 'number' &&
            typeof active.selectionEnd === 'number') {
          focus.selectionStart = active.selectionStart;
          focus.selectionEnd = active.selectionEnd;
          focus.selectionDirection = active.selectionDirection;
        }
      } catch (ignore) {
        // 某些输入类型不支持选区。
      }
    }

    var scrolls = [];
    var element = root;
    while (element && element.nodeType === 1) {
      scrolls.push({
        element: element,
        top: element.scrollTop,
        left: element.scrollLeft
      });
      element = element.parentElement;
    }

    var win = doc.defaultView;
    return {
      nodes: Array.prototype.slice.call(root.childNodes),
      fragment: null,
      focus: focus,
      scrolls: scrolls,
      window: win ? {
        x: win.pageXOffset || 0,
        y: win.pageYOffset || 0
      } : null
    };
  }

  function 暂存原节点(root, original) {
    var doc = root.ownerDocument;
    var fragment = doc.createDocumentFragment();
    original.nodes.forEach(function (node) {
      fragment.appendChild(node);
    });
    original.fragment = fragment;
  }

  function 恢复滚动与焦点(session) {
    var original = session.original;
    if (!original) {
      return;
    }

    if (original.focus) {
      var target = original.focus.element;
      var doc = session.root.ownerDocument;
      if (target && doc.documentElement.contains(target)) {
        聚焦(target);
        if (typeof original.focus.selectionStart === 'number' &&
            typeof target.setSelectionRange === 'function') {
          try {
            target.setSelectionRange(
              original.focus.selectionStart,
              original.focus.selectionEnd,
              original.focus.selectionDirection || 'none'
            );
          } catch (ignore) {
            // 焦点恢复成功即可，选区不支持时无需继续处理。
          }
        }
      }
    }

    original.scrolls.forEach(function (item) {
      try {
        item.element.scrollTop = item.top;
        item.element.scrollLeft = item.left;
      } catch (ignore) {
        // 已脱离文档的滚动容器不再处理。
      }
    });

    var win = session.root.ownerDocument.defaultView;
    if (win && original.window && typeof win.scrollTo === 'function') {
      try {
        win.scrollTo(original.window.x, original.window.y);
      } catch (ignore) {
        // 某些嵌入环境不允许脚本滚动窗口。
      }
    }
  }

  function 结构仍属于本视图(session) {
    var root = session.root;
    var container = session.container;
    return !!(
      container &&
      container.isConnected !== false &&
      root.isConnected !== false &&
      root.contains(container) &&
      root.childNodes.length === 1 &&
      root.firstChild === container
    );
  }

  function 外部仍有效(session) {
    if (typeof session.options.isCurrent !== 'function') {
      return true;
    }
    try {
      return session.options.isCurrent() !== false;
    } catch (ignore) {
      return false;
    }
  }

  function 是当前视图(session) {
    return !!(
      session.active &&
      当前视图.get(session.root) === session &&
      结构仍属于本视图(session) &&
      外部仍有效(session)
    );
  }

  function 恢复原草稿(session) {
    if (!session.original || !结构仍属于本视图(session)) {
      return false;
    }

    var root = session.root;
    while (root.firstChild) {
      root.removeChild(root.firstChild);
    }
    root.appendChild(session.original.fragment);
    恢复滚动与焦点(session);
    session.original = null;
    return true;
  }

  function 结束并恢复(session) {
    if (!是当前视图(session)) {
      session.active = false;
      return false;
    }

    session.active = false;
    if (当前视图.get(session.root) === session) {
      当前视图.delete(session.root);
    }
    return 恢复原草稿(session);
  }

  function 替换前静默关闭(session) {
    session.active = false;
    if (当前视图.get(session.root) === session) {
      当前视图.delete(session.root);
    }
    // 新一次打开明确接管同一 root，但仍须确认没有混入父编辑器的新 DOM。
    恢复原草稿(session);
  }

  function 添加选项(doc, select, value, label, disabled) {
    var option = 节点(doc, 'option', label);
    option.value = value;
    option.disabled = !!disabled;
    select.appendChild(option);
    return option;
  }

  function 初始分组(row) {
    if (拥有.call(row, 'objectId')) {
      return row.objectId;
    }
    if (拥有.call(row, 'group')) {
      if (row.group && typeof row.group === 'object' && 'id' in row.group) {
        return row.group.id;
      }
      return row.group;
    }
    if (拥有.call(row, '分组')) {
      return row.分组;
    }
    return undefined;
  }

  function 建立分组编辑器(doc, row, groups, id) {
    var select = 节点(doc, 'select');
    select.id = id;
    var initial = 初始分组(row);
    var found = false;

    添加选项(doc, select, 'none', '无组', false);

    groups.forEach(function (group, index) {
      if (!group || typeof group !== 'object') {
        return;
      }
      var enabled = group.enabled !== false;
      var label = 安全文本(group.title) || ('分组 ' + (index + 1));
      if (!enabled) {
        label += '（已停用）';
      }
      var option = 添加选项(doc, select, 'group:' + index, label, !enabled);
      if (initial !== undefined && String(group.id) === String(initial)) {
        option.selected = true;
        found = true;
      }
    });

    if (initial !== undefined && initial !== null && initial !== '' && !found) {
      var missing = 添加选项(
        doc,
        select,
        'missing',
        '原分组不可用：' + 安全文本(initial),
        true
      );
      missing.selected = true;
    } else if (!found) {
      select.value = 'none';
    }

    return {
      control: select,
      used: groups.length > 0 || initial !== undefined,
      read: function () {
        if (select.value === 'none') {
          return { ok: true, value: null };
        }
        if (select.value.indexOf('group:') === 0) {
          var index = Number(select.value.slice(6));
          var group = groups[index];
          if (group && group.enabled !== false) {
            return { ok: true, value: group.id };
          }
          return { ok: false, error: '所选分组已停用，请改选其他分组或“无组”。' };
        }
        return { ok: false, error: '原分组不可用，请重新选择分组或“无组”。' };
      }
    };
  }

  function 读取固定选项(row, kind) {
    var present = 拥有.call(row, '固定选项') && row.固定选项 !== undefined;
    var result = {
      present: present,
      values: [],
      error: ''
    };

    if (!present) {
      return result;
    }

    var source = row.固定选项;
    if (!Array.isArray(source)) {
      result.error = '固定选项必须是数组；当前不会退回到自由输入。';
      return result;
    }
    if (source.length === 0) {
      result.error = '固定选项为空，请补充选项或移除空的固定选项设置。';
      return result;
    }
    if (kind !== 'number' && kind !== 'string') {
      result.error = '只有数字或文字变量可以使用固定选项。';
      return result;
    }

    for (var i = 0; i < source.length; i += 1) {
      if (kind === 'number') {
        var converted = 转数字(source[i]);
        if (!converted.ok) {
          result.error = '第 ' + (i + 1) + ' 个固定选项不是有效数字。';
        } else {
          result.values.push(converted.value);
        }
      } else if (typeof source[i] !== 'string') {
        result.error = '第 ' + (i + 1) + ' 个文字固定选项不是文字。';
      } else {
        result.values.push(source[i]);
      }
    }
    return result;
  }

  function 建立固定选项默认值(doc, row, kind, fixed, id) {
    var select = 节点(doc, 'select');
    select.id = id;
    select.setAttribute('aria-label', '从选项中选');
    添加选项(doc, select, 'empty', '从选项中选', false);

    var matched = false;
    var originalNumber = kind === 'number' ? 转数字(row.defaultValue) : null;

    fixed.values.forEach(function (value, index) {
      var option = 添加选项(doc, select, 'option:' + index, 安全文本(value), false);
      var same = kind === 'number'
        ? originalNumber && originalNumber.ok && originalNumber.value === value
        : typeof row.defaultValue === 'string' && row.defaultValue === value;
      if (same && !matched) {
        option.selected = true;
        matched = true;
      }
    });

    if (!matched && row.defaultValue !== undefined && row.defaultValue !== null) {
      var unmatched = 添加选项(
        doc,
        select,
        'unmatched',
        '原默认值不在固定选项中：' + 安全文本(row.defaultValue),
        true
      );
      unmatched.selected = true;
    }

    return {
      control: select,
      read: function () {
        if (select.value.indexOf('option:') === 0) {
          var index = Number(select.value.slice(7));
          if (index >= 0 && index < fixed.values.length) {
            return { ok: true, value: fixed.values[index] };
          }
        }
        if (select.value === 'unmatched') {
          return {
            ok: false,
            error: '原默认值不在固定选项中，请使用“从选项中选”重新选择。'
          };
        }
        return { ok: false, error: '请使用“从选项中选”选择默认值。' };
      }
    };
  }

  function 建立默认值编辑器(doc, row, typeInfo, fixed, id) {
    var kind = typeInfo && typeInfo.kind;

    if (fixed.present && (kind === 'number' || kind === 'string')) {
      return 建立固定选项默认值(doc, row, kind, fixed, id);
    }

    if (kind === 'number') {
      var numberInput = 节点(doc, 'input');
      numberInput.id = id;
      numberInput.type = 'text';
      numberInput.inputMode = 'decimal';
      numberInput.autocomplete = 'off';
      numberInput.value = row.defaultValue === undefined || row.defaultValue === null
        ? ''
        : 安全文本(row.defaultValue);
      return {
        control: numberInput,
        read: function () {
          var converted = 转数字(numberInput.value);
          if (!converted.ok) {
            return {
              ok: false,
              error: '请输入有效的数字默认值；空值不会自动按 0 保存。'
            };
          }
          return { ok: true, value: converted.value };
        }
      };
    }

    if (kind === 'string') {
      var textInput = 节点(doc, 'input');
      textInput.id = id;
      textInput.type = 'text';
      textInput.autocomplete = 'off';
      textInput.value = row.defaultValue === undefined || row.defaultValue === null
        ? ''
        : 安全文本(row.defaultValue);
      return {
        control: textInput,
        read: function () {
          return { ok: true, value: textInput.value };
        }
      };
    }

    if (kind === 'boolean') {
      var booleanSelect = 节点(doc, 'select');
      booleanSelect.id = id;
      添加选项(doc, booleanSelect, '', '请选择是或否', false);
      添加选项(doc, booleanSelect, 'true', '是', false);
      添加选项(doc, booleanSelect, 'false', '否', false);
      if (row.defaultValue === true || row.defaultValue === 'true') {
        booleanSelect.value = 'true';
      } else if (row.defaultValue === false || row.defaultValue === 'false') {
        booleanSelect.value = 'false';
      }
      return {
        control: booleanSelect,
        read: function () {
          if (booleanSelect.value === 'true') {
            return { ok: true, value: true };
          }
          if (booleanSelect.value === 'false') {
            return { ok: true, value: false };
          }
          return { ok: false, error: '请选择“是”或“否”，缺少值不会自动按“否”保存。' };
        }
      };
    }

    if (kind === 'array') {
      var arrayInput = 节点(doc, 'textarea');
      arrayInput.id = id;
      arrayInput.rows = 4;
      if (Array.isArray(row.defaultValue)) {
        arrayInput.value = row.defaultValue.map(function (item) {
          return item === undefined || item === null ? '' : String(item);
        }).join('\n');
      } else if (row.defaultValue !== undefined && row.defaultValue !== null) {
        // 原内容保持可见，由用户确认成每行一项，不在后台静默转换。
        arrayInput.value = 安全文本(row.defaultValue);
      }
      return {
        control: arrayInput,
        read: function () {
          var value = arrayInput.value === ''
            ? []
            : arrayInput.value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
          return { ok: true, value: value };
        }
      };
    }

    var unavailable = 节点(doc, 'span', '无法编辑：缺少或无法识别变量类型。');
    unavailable.id = id;
    return {
      control: unavailable,
      read: function () {
        return {
          ok: false,
          error: '缺少或无法识别变量类型，不能擅自按自由文字保存。'
        };
      }
    };
  }

  function 添加带标签控件(doc, parent, labelText, control) {
    var paragraph = 节点(doc, 'p');
    var label = 节点(doc, 'label');
    label.htmlFor = control.id;
    label.appendChild(doc.createTextNode(labelText + '：'));
    label.appendChild(control);
    paragraph.appendChild(label);
    parent.appendChild(paragraph);
  }

  function 建立固定选项编辑器(doc, parent, values, kind, prefix, onChange) {
    var host = 节点(doc, 'div');
    var inputs = [];
    var serial = 0;
    parent.appendChild(节点(doc, 'p', '固定选项（每行一项）：'));
    parent.appendChild(host);

    function 添加一行(value) {
      var line = 节点(doc, 'p');
      var input = 节点(doc, 'input');
      input.id = prefix + 'option-' + serial;
      serial += 1;
      input.type = 'text';
      input.autocomplete = 'off';
      if (kind === 'number') {
        input.inputMode = 'decimal';
      }
      input.value = value === undefined || value === null ? '' : 安全文本(value);
      input.setAttribute(
        'aria-label',
        (kind === 'number' ? '数字' : '文字') + '固定选项 ' + serial
      );
      input.addEventListener('change', onChange);

      var remove = 节点(doc, 'button', '移除选项');
      remove.type = 'button';
      remove.addEventListener('click', function () {
        var at = inputs.indexOf(input);
        if (at >= 0) {
          inputs.splice(at, 1);
        }
        if (line.parentNode) {
          line.parentNode.removeChild(line);
        }
        onChange();
      });
      line.appendChild(input);
      line.appendChild(remove);
      host.appendChild(line);
      inputs.push(input);
    }

    values.forEach(添加一行);

    var addParagraph = 节点(doc, 'p');
    var add = 节点(doc, 'button', '新增选项');
    add.type = 'button';
    add.addEventListener('click', function () {
      添加一行('');
      onChange();
    });
    addParagraph.appendChild(add);
    parent.appendChild(addParagraph);

    return {
      read: function () {
        return inputs.map(function (input) {
          return input.value;
        });
      }
    };
  }

  function 建立行(session, row, index) {
    var doc = session.doc;
    var source = row && typeof row === 'object' ? row : {};
    var prefix = 'variable-inline-' + session.id + '-' + index + '-';
    var fieldset = 节点(doc, 'fieldset');
    var legendText = '变量 ' + (index + 1);
    if (source.title) {
      legendText += '：' + 安全文本(source.title);
    }
    fieldset.appendChild(节点(doc, 'legend', legendText));

    var staticErrors = [];
    if (!row || typeof row !== 'object') {
      staticErrors.push('这一行缺少有效的变量资料。');
    }
    if (source.objectId === undefined) {
      staticErrors.push('缺少 objectId，不能确定保存目标。');
    }

    var titleInput = 节点(doc, 'input');
    titleInput.id = prefix + 'title';
    titleInput.type = 'text';
    titleInput.autocomplete = 'off';
    titleInput.value = 安全文本(source.title);
    titleInput.readOnly = !!source.lockedTitle;
    titleInput.required = true;
    if (titleInput.readOnly) {
      titleInput.setAttribute('aria-readonly', 'true');
    }
    添加带标签控件(doc, fieldset, titleInput.readOnly ? '名字（已锁定）' : '名字', titleInput);

    var group = 建立分组编辑器(doc, source, session.groups, prefix + 'group');
    添加带标签控件(doc, fieldset, '分组', group.control);
    if (source.lockedGroup) {
      group.control.disabled = true;
      var lockedGroup = doc.createElement('input');
      lockedGroup.type = 'hidden';
      lockedGroup.name = group.control.name;
      lockedGroup.value = group.control.value;
      fieldset.appendChild(lockedGroup);
    }

    var typeInfo = 类型信息(source.type);
    var typeSelect = 节点(doc, 'select');
    typeSelect.id = prefix + 'type';
    添加选项(doc, typeSelect, '', '请选择类型', false);
    添加选项(doc, typeSelect, 'number', '数字', false);
    添加选项(doc, typeSelect, 'string', '文字', false);
    添加选项(doc, typeSelect, 'boolean', '是非', false);
    添加选项(doc, typeSelect, 'array', '列表', false);
    typeSelect.value = typeInfo ? typeInfo.kind : '';
    添加带标签控件(doc, fieldset, '类型', typeSelect);

    var dynamic = 节点(doc, 'div');
    fieldset.appendChild(dynamic);
    var drafts = {};
    var currentKind = typeInfo ? typeInfo.kind : '';
    var currentRow = source;
    var fixed = { present: false, values: [], error: '' };
    var defaultEditor = null;
    var limited = null;
    var optionEditor = null;

    function 读取当前草稿() {
      var draft = { type: currentKind };
      if (!defaultEditor) {
        return draft;
      }

      var value = defaultEditor.read();
      if (value.ok) {
        draft.defaultValue = value.value;
      } else if (!fixed.present && defaultEditor.control &&
                 'value' in defaultEditor.control) {
        // 保留空值、坏数字等原始文字，切回时仍可由作者修正。
        draft.defaultValue = defaultEditor.control.value;
      } else if (拥有.call(currentRow, 'defaultValue')) {
        draft.defaultValue = currentRow.defaultValue;
      }

      if (limited && limited.checked) {
        draft.固定选项 = optionEditor ? optionEditor.read() : [];
      }
      return draft;
    }

    function 重画动态(kind, row) {
      currentKind = kind;
      currentRow = row && typeof row === 'object' ? row : { type: kind };
      typeInfo = 类型信息(kind);
      fixed = { present: false, values: [], error: '' };
      limited = null;
      optionEditor = null;
      while (dynamic.firstChild) {
        dynamic.removeChild(dynamic.firstChild);
      }

      if (typeInfo && (typeInfo.kind === 'number' || typeInfo.kind === 'string')) {
        var limitedParagraph = 节点(doc, 'p');
        var limitedLabel = 节点(doc, 'label');
        limited = 节点(doc, 'input');
        limited.id = prefix + 'fixed-enabled';
        limited.type = 'checkbox';
        limited.checked = 拥有.call(currentRow, '固定选项') &&
          currentRow.固定选项 !== undefined;
        limitedLabel.htmlFor = limited.id;
        limitedLabel.appendChild(limited);
        limitedLabel.appendChild(doc.createTextNode('限定可选值'));
        limitedParagraph.appendChild(limitedLabel);
        dynamic.appendChild(limitedParagraph);

        if (limited.checked) {
          var values = Array.isArray(currentRow.固定选项) ? currentRow.固定选项 : [];
          optionEditor = 建立固定选项编辑器(
            doc,
            dynamic,
            values,
            typeInfo.kind,
            prefix,
            function () {
              var draft = 读取当前草稿();
              重画动态(currentKind, draft);
            }
          );
          fixed = 读取固定选项(
            { 固定选项: optionEditor.read() },
            typeInfo.kind
          );
        }

        limited.addEventListener('change', function () {
          var draft = 读取当前草稿();
          if (limited.checked && !optionEditor) {
            draft.固定选项 = [''];
          }
          重画动态(currentKind, draft);
        });
      }

      defaultEditor = 建立默认值编辑器(
        doc,
        currentRow,
        typeInfo,
        fixed,
        prefix + 'default'
      );
      添加带标签控件(
        doc,
        dynamic,
        fixed.present
          ? '默认值（从选项中选）'
          : typeInfo && typeInfo.kind === 'array' ? '默认值（每行一项）' : '默认值',
        defaultEditor.control
      );
    }

    typeSelect.addEventListener('change', function () {
      if (currentKind) {
        drafts[currentKind] = 读取当前草稿();
      }
      var nextKind = typeSelect.value;
      重画动态(nextKind, drafts[nextKind] || { type: nextKind });
    });
    重画动态(currentKind, source);

    var description = 节点(doc, 'textarea');
    description.id = prefix + 'description';
    description.rows = 3;
    description.value = 安全文本(source.description);
    description.required = !!source.requireDescription;
    if (description.required) {
      description.setAttribute('aria-required', 'true');
    }
    添加带标签控件(
      doc,
      fieldset,
      source.requireDescription ? '备注说明（必填）' : '备注说明',
      description
    );

    var errorNode = 节点(doc, 'p');
    errorNode.id = prefix + 'error';
    errorNode.setAttribute('aria-live', 'polite');
    fieldset.appendChild(errorNode);

    return {
      source: source,
      index: index,
      fieldset: fieldset,
      titleInput: titleInput,
      group: group,
      typeInfo: typeInfo,
      fixed: fixed,
      defaultEditor: defaultEditor,
      refresh: function () {
        var draft = 读取当前草稿();
        重画动态(currentKind, draft);
        return {
          typeInfo: typeInfo,
          fixed: fixed,
          defaultEditor: defaultEditor
        };
      },
      description: description,
      errorNode: errorNode,
      staticErrors: staticErrors
    };
  }

  function 建立界面(session) {
    var doc = session.doc;
    var container = 节点(doc, 'section');
    container.tabIndex = -1;
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', '变量就地表单');
    container.setAttribute('data-variable-inline-form', session.id);

    container.appendChild(节点(
      doc,
      'h2',
      session.rows.length > 1 ? '补全缺失变量' : '变量'
    ));

    var details = 节点(doc, 'details');
    details.appendChild(节点(doc, 'summary', '填写说明'));
    details.appendChild(节点(
      doc,
      'p',
      '列表默认值每行一项；有固定选项时，请使用“从选项中选”。保存失败会保留全部输入。若提示已保存或发生冲突，请重新读取最新内容，避免重复写入。'
    ));
    container.appendChild(details);

    if (session.configurationError) {
      container.appendChild(节点(doc, 'p', session.configurationError));
    }

    var states = session.rows.map(function (row, index) {
      var state = 建立行(session, row, index);
      container.appendChild(state.fieldset);
      return state;
    });

    var status = 节点(doc, 'p');
    status.tabIndex = -1;
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    container.appendChild(status);

    var actions = 节点(doc, 'p');
    var saveButton = 节点(doc, 'button', session.rows.length > 1 ? '保存全部变量' : '保存变量');
    saveButton.type = 'button';
    saveButton.className = 'rbtn';
    var cancelButton = 节点(doc, 'button', '取消');
    cancelButton.type = 'button';
    cancelButton.className = 'rbtn';
    actions.appendChild(saveButton);
    actions.appendChild(doc.createTextNode(' '));
    actions.appendChild(cancelButton);
    container.appendChild(actions);

    saveButton.disabled = !!session.configurationError || states.length === 0;

    var ui = {
      container: container,
      states: states,
      status: status,
      saveButton: saveButton,
      cancelButton: cancelButton
    };

    saveButton.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      开始保存(session);
    });

    cancelButton.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      取消(session);
    });

    container.addEventListener('keydown', function (event) {
      if (!session.active) {
        return;
      }
      // 当前子编辑获得键盘事件时，不触发上层工作台的删除、保存等快捷键。
      event.stopPropagation();
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        if (typeof event.stopImmediatePropagation === 'function') {
          event.stopImmediatePropagation();
        }
        取消(session);
        return;
      }
      // 本视图不是 form；阻止单行输入框 Enter 触发外层 form 的隐式提交。
      if (event.key === 'Enter' &&
          event.target &&
          event.target.tagName === 'INPUT' &&
          !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
      }
    });

    container.addEventListener('keypress', function (event) {
      event.stopPropagation();
    });
    container.addEventListener('keyup', function (event) {
      event.stopPropagation();
    });

    return ui;
  }

  function 清除错误(ui) {
    ui.states.forEach(function (state) {
      state.errorNode.textContent = '';
    });
    ui.status.textContent = '';
    ui.status.setAttribute('role', 'status');
  }

  function 显示填写错误(ui, errors) {
    清除错误(ui);
    var byState = [];

    errors.forEach(function (error) {
      var state = error.state;
      if (byState.indexOf(state) === -1) {
        byState.push(state);
      }
      var old = state.errorNode.textContent;
      if (old.indexOf(error.message) === -1) {
        state.errorNode.textContent = old ? old + '；' + error.message : error.message;
      }
    });

    ui.status.textContent = '有 ' + errors.length + ' 项需要修正，尚未调用保存。全部输入均已保留。';
    ui.status.setAttribute('role', 'alert');
    if (byState.length) {
      聚焦(byState[0].titleInput);
    } else {
      聚焦(ui.status);
    }
  }

  function 收集规格(session) {
    var specs = [];
    var errors = [];

    session.ui.states.forEach(function (state) {
      var rowErrors = [];
      state.staticErrors.forEach(function (message) {
        rowErrors.push(message);
      });

      var title = state.titleInput.value;
      if (!title.trim()) {
        rowErrors.push('请输入变量名字。');
      }

      var group = state.group.read();
      if (!group.ok) {
        rowErrors.push(group.error);
      }

      var current = state.refresh();
      if (!current.typeInfo) {
        rowErrors.push('缺少或无法识别变量类型，不能退回到自由文字。');
      }
      if (current.fixed.error) {
        rowErrors.push(current.fixed.error);
      }

      var defaultValue = current.defaultEditor.read();
      if (!defaultValue.ok) {
        rowErrors.push(defaultValue.error);
      }

      var description = state.description.value;
      if (state.source.requireDescription && !description.trim()) {
        rowErrors.push('请填写备注说明。');
      }

      rowErrors.forEach(function (message) {
        errors.push({ state: state, message: message });
      });

      if (!rowErrors.length) {
        var spec = {
          title: title,
          objectId: state.source.objectId,
          type: current.typeInfo.kind,
          defaultValue: defaultValue.value,
          description: description
        };
        if (current.fixed.present) {
          spec.固定选项 = current.fixed.values.slice();
        }
        // 基础保存协议不依赖分组；只有使用分组界面时才附带所选分组。
        if (state.group.used) {
          spec.objectId = group.value;
        }
        specs.push(spec);
      }
    });

    if (errors.length) {
      显示填写错误(session.ui, errors);
      return null;
    }
    return specs;
  }

  function 标准项目(items, specs) {
    if (!Array.isArray(items) || !Array.isArray(specs) ||
        items.length !== specs.length) {
      return null;
    }

    var result = [];
    var indexes = [];
    for (var i = 0; i < items.length; i++) {
      var source = items[i];
      if (!source || typeof source !== 'object' || Array.isArray(source) ||
          typeof source.id !== 'string' || source.id.trim() === '' ||
          typeof source.index !== 'number' || !isFinite(source.index) ||
          source.index < 0 || Math.floor(source.index) !== source.index) {
        return null;
      }
      for (var j = 0; j < indexes.length; j++) {
        if (indexes[j] === source.index) {
          return null;
        }
      }
      indexes.push(source.index);
      result.push({ id: source.id, index: source.index });
    }
    return result;
  }

  function 标准回执(raw, specs) {
    var receipt = {
      ok: false,
      items: null,
      error: '保存服务未确认成功。'
    };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return receipt;
    }

    if (拥有.call(raw, 'saved')) {
      receipt.saved = raw.saved;
    }
    if (拥有.call(raw, 'conflict')) {
      receipt.conflict = raw.conflict;
    }

    var confirmed = raw.ok === true && !raw.local && raw.conflict !== true;
    if (confirmed) {
      var items = 标准项目(raw.items, specs);
      if (items !== null) {
        receipt.ok = true;
        receipt.items = items;
        delete receipt.error;
        return receipt;
      }

      receipt.saved = true;
      receipt.error = '保存服务已返回成功，但回执中的项目ID或下标缺失、无效或重复，数据可能已保存。请核对服务端内容，切勿重复提交。';
      return receipt;
    }

    receipt.error = 错误原因(raw.error,
      raw.local ? '本地结果不能作为服务端保存成功的依据，请核对后再操作。' :
        '保存服务未确认成功。');
    return receipt;
  }

  function 异常回执(error, specs) {
    var receipt = {
      ok: false,
      items: null,
      error: 错误原因(error, '保存时发生未知错误。')
    };
    if (error && error.saved === true) {
      receipt.saved = true;
    }
    if (error && error.conflict === true) {
      receipt.conflict = true;
    }
    return receipt;
  }

  function 设置保存状态(session, busy) {
    session.saving = busy;
    var ui = session.ui;
    ui.cancelButton.disabled = busy;
    ui.states.forEach(function (state) {
      state.fieldset.disabled = busy;
    });
    ui.saveButton.disabled = busy || session.terminal ||
      !!session.configurationError || ui.states.length === 0;
    ui.container.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function 显示保存失败(session, receipt) {
    var ui = session.ui;
    session.saving = false;
    设置保存状态(session, false);

    var reason = receipt.error || '未知原因';
    if (receipt.conflict) {
      session.terminal = true;
      ui.status.textContent = '保存发生冲突：' + reason +
        '。请重新读取最新内容；为避免重复写入，本表单已禁止再次保存。全部输入仍保留。';
    } else if (receipt.saved) {
      session.terminal = true;
      ui.status.textContent = '服务端提示已经保存：' + reason +
        '。请重新读取最新内容；为避免重复写入，本表单已禁止再次保存。全部输入仍保留。';
    } else {
      ui.status.textContent = '保存失败：' + reason +
        '。全部输入均已保留，可修正后重试。';
    }

    if (session.terminal) {
      ui.saveButton.disabled = true;
    }
    ui.status.setAttribute('role', 'alert');
    聚焦(ui.status);
  }

  function 开始保存(session) {
    if (!是当前视图(session) || session.saving || session.terminal) {
      return;
    }

    var specs = 收集规格(session);
    if (!specs) {
      return;
    }

    清除错误(session.ui);
    设置保存状态(session, true);
    session.ui.status.textContent = '正在保存，请不要重复操作……';
    var operation = ++session.operation;

    Promise.resolve().then(function () {
      return session.options.save(specs);
    }).then(function (raw) {
      if (operation !== session.operation || !是当前视图(session)) {
        session.active = false;
        return;
      }

      var receipt = 标准回执(raw, specs);
      if (!receipt.ok) {
        显示保存失败(session, receipt);
        return;
      }

      if (结束并恢复(session) && typeof session.options.onSaved === 'function') {
        session.options.onSaved(receipt);
      }
    }, function (error) {
      if (operation !== session.operation || !是当前视图(session)) {
        session.active = false;
        return;
      }
      显示保存失败(session, 异常回执(error, specs));
    });
  }

  function 取消(session) {
    if (session.saving) {
      return;
    }
    if (!是当前视图(session)) {
      session.active = false;
      return;
    }
    session.operation += 1;
    if (结束并恢复(session) && typeof session.options.onCancel === 'function') {
      session.options.onCancel();
    }
  }

  function 打开(root, options) {
    options = options || {};
    if (!root || root.nodeType !== 1 || typeof root.appendChild !== 'function') {
      throw new Error('变量就地表单需要有效的 root 元素。');
    }
    if (typeof options.save !== 'function') {
      throw new Error('变量就地表单缺少 save(specs)。');
    }

    var previous = 当前视图.get(root);
    if (previous) {
      替换前静默关闭(previous);
    }

    var rows;
    var configurationError = '';
    if (Array.isArray(options.rows)) {
      rows = options.rows.slice();
    } else {
      rows = [];
      configurationError = '缺少有效的 rows，未创建可保存的变量行。';
    }

    var groups;
    if (options.groups === undefined || options.groups === null) {
      groups = [];
    } else if (Array.isArray(options.groups)) {
      groups = options.groups.slice();
    } else {
      groups = [];
      configurationError = configurationError || 'groups 必须是数组，请重新读取后再编辑。';
    }

    var doc = root.ownerDocument;
    var session = {
      id: String(++序号),
      root: root,
      doc: doc,
      options: options,
      rows: rows,
      groups: groups,
      configurationError: configurationError,
      active: true,
      saving: false,
      terminal: false,
      operation: 0,
      original: 记录现场(root, doc),
      container: null,
      ui: null
    };

    var ui = 建立界面(session);
    session.container = ui.container;
    session.ui = ui;
    当前视图.set(root, session);

    try {
      暂存原节点(root, session.original);
      root.appendChild(ui.container);
    } catch (error) {
      session.active = false;
      当前视图.delete(root);
      if (session.original && session.original.fragment) {
        while (root.firstChild) {
          root.removeChild(root.firstChild);
        }
        root.appendChild(session.original.fragment);
        恢复滚动与焦点(session);
      }
      throw error;
    }

    if (ui.states.length) {
      聚焦(ui.states[0].titleInput);
    } else {
      聚焦(ui.container);
    }

    return {
      取消: function () {
        取消(session);
      },
      是否当前: function () {
        return 是当前视图(session);
      }
    };
  }

  return {
    打开: 打开
  };
})();
