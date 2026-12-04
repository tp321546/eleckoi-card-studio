/* 六步制作流程导航：桌面与手机各自展示；鼠标点选和键盘方向键/回车都能切换，切换提交仍由父控制器处理。 */
var 制作流程界面 = (function () {
  'use strict';

  var 拥有 = Object.prototype.hasOwnProperty;
  var 实例计数 = 0;

  function 有(对象, 键) {
    return 拥有.call(对象, 键);
  }

  function 空操作() { }

  function 规范步骤(值) {
    if (!Array.isArray(值) || !值.length) {
      throw new TypeError('制作流程界面：步骤必须是非空数组');
    }
    var 结果 = [];
    var 已见 = Object.create(null);
    for (var i = 0; i < 值.length; i += 1) {
      var 项 = 值[i];
      if (!项 || typeof 项.id !== 'string' || !项.id) {
        throw new TypeError('制作流程界面：每步都需要非空字符串 id');
      }
      if (已见[项.id]) {
        throw new TypeError('制作流程界面：步骤 id 不能重复');
      }
      已见[项.id] = true;
      结果.push({
        id: 项.id,
        名称: 项.名称 === undefined || 项.名称 === null ? '' : String(项.名称)
      });
    }
    return 结果;
  }

  function 规范当前(值) {
    if (typeof 值 !== 'string' || !值) {
      throw new TypeError('制作流程界面：当前必须是步骤 id');
    }
    return 值;
  }

  function 规范回调(值) {
    if (valueIsMissing(值)) return 空操作;
    if (typeof 值 !== 'function') {
      throw new TypeError('制作流程界面：选择步骤必须是函数');
    }
    return 值;
  }

  function valueIsMissing(值) {
    return 值 === undefined || 值 === null;
  }

  function 当前位置(配置) {
    for (var i = 0; i < 配置.步骤.length; i += 1) {
      if (配置.步骤[i].id === 配置.当前) return i;
    }
    throw new Error('制作流程界面：当前不在步骤列表中');
  }

  function 合并配置(原配置, 选项) {
    if (!选项 || typeof 选项 !== 'object' || Array.isArray(选项)) {
      throw new TypeError('制作流程界面：options 必须是对象');
    }
    var 新配置 = {
      步骤: 有(选项, '步骤') ? 规范步骤(选项.步骤) : 原配置.步骤,
      当前: 有(选项, '当前') ? 规范当前(选项.当前) : 原配置.当前,
      忙碌: 有(选项, '忙碌') ? !!选项.忙碌 : 原配置.忙碌,
      选择步骤: 有(选项, '选择步骤') ? 规范回调(选项.选择步骤) : 原配置.选择步骤
    };
    当前位置(新配置);
    return 新配置;
  }

  function 节点(文档, 标签, 类名, 文字) {
    var 元素 = 文档.createElement(标签);
    元素.className = 类名;
    if (文字 !== undefined) 元素.textContent = 文字;
    return 元素;
  }

  function 挂载(root, options) {
    if (!root || root.nodeType !== 1 || !root.ownerDocument) {
      throw new TypeError('制作流程界面：root 必须是元素');
    }

    var 文档 = root.ownerDocument;
    var 配置 = 合并配置({
      步骤: [],
      当前: '',
      忙碌: false,
      选择步骤: 空操作
    }, options);
    var 已销毁 = false;
    var 操作中 = false;
    var 手机步骤id = 'maker-flow-mobile-steps-' + String(实例计数 += 1);
    var 键盘焦点 = false;
    var 待恢复焦点 = '';
    var 取消待恢复 = null;

    var 容器 = 节点(文档, 'nav', 'maker-flow');
    容器.setAttribute('aria-label', '制作流程');

    var 桌面视图 = 节点(文档, 'div', 'maker-flow-desktop');
    var 桌面列表 = 节点(文档, 'ol', 'maker-flow-steps');
    桌面列表.setAttribute('aria-label', '制作步骤');
    桌面视图.appendChild(桌面列表);

    var 手机视图 = 节点(文档, 'div', 'maker-flow-mobile');
    var 手机摘要 = 节点(文档, 'div', 'maker-flow-mobile-summary');
    var 手机当前区 = 节点(文档, 'div', 'maker-flow-mobile-current');
    手机当前区.appendChild(节点(文档, 'span', 'maker-flow-mobile-label', '当前步骤'));
    var 手机当前名称 = 节点(文档, 'strong', 'maker-flow-mobile-name');
    手机当前区.appendChild(手机当前名称);
    var 手机进度 = 节点(文档, 'span', 'maker-flow-mobile-progress');

    var 手机列表 = 节点(文档, 'ol', 'maker-flow-mobile-steps');
    手机列表.id = 手机步骤id;
    手机列表.setAttribute('aria-label', '制作步骤，可横向滑动');
    手机摘要.appendChild(手机当前区);
    手机摘要.appendChild(手机进度);
    手机视图.appendChild(手机摘要);
    手机视图.appendChild(手机列表);

    容器.appendChild(桌面视图);
    容器.appendChild(手机视图);
    root.appendChild(容器);

    function 画步骤(列表) {
      while (列表.firstChild) 列表.removeChild(列表.firstChild);
      var 当前索引 = 当前位置(配置);
      for (var i = 0; i < 配置.步骤.length; i += 1) {
        var 项 = 配置.步骤[i];
        var 状态类 = i === 当前索引 ? ' maker-flow-current' : (i < 当前索引 ? ' maker-flow-past' : ' maker-flow-later');
        var 行 = 节点(文档, 'li', 'maker-flow-step' + 状态类);
        行.setAttribute('data-step-id', 项.id);
        var 序号 = 节点(文档, 'span', 'maker-flow-number', String(i + 1));
        序号.setAttribute('aria-hidden', 'true');
        var 内容 = 节点(文档, 'button', 'maker-flow-step-button');
        内容.type = 'button';
        内容.setAttribute('data-go-step', 项.id);
        if (i === 当前索引) 内容.setAttribute('aria-current', 'step');
        行.appendChild(内容);
        内容.appendChild(序号);
        内容.appendChild(节点(文档, 'span', 'maker-flow-name', 项.名称));
        列表.appendChild(行);
      }
    }

    function 同步操作() {
      var 当前索引 = 当前位置(配置);
      var 禁用 = 配置.忙碌 || 操作中;
      Array.prototype.forEach.call(桌面列表.querySelectorAll('button'), function (按钮) { 按钮.disabled = 禁用; });
      Array.prototype.forEach.call(手机列表.querySelectorAll('button'), function (按钮) { 按钮.disabled = 禁用; });
      手机当前名称.textContent = 配置.步骤[当前索引].名称;
      手机进度.textContent = String(当前索引 + 1) + '/' + String(配置.步骤.length);
      手机进度.setAttribute('aria-label', '第 ' + String(当前索引 + 1) + ' 步，共 ' + String(配置.步骤.length) + ' 步');
      容器.setAttribute('aria-busy', 禁用 ? 'true' : 'false');
    }

    /* 手机步骤条只做视觉居中，不改变当前步骤，也不滚动整页。 */
    function 居中当前() {
      if (已销毁 || !手机列表.getClientRects().length) return;
      if (手机列表.scrollWidth <= 手机列表.clientWidth) return;
      var 当前按钮 = 手机列表.querySelector('.maker-flow-current [data-go-step]');
      if (!当前按钮 || !当前按钮.getClientRects().length) return;
      var 条 = 当前按钮.getBoundingClientRect();
      var 表 = 手机列表.getBoundingClientRect();
      var 目标 = 手机列表.scrollLeft + (条.left - 表.left) - (表.width - 条.width) / 2;
      手机列表.scrollLeft = Math.max(0, Math.min(目标, 手机列表.scrollWidth - 手机列表.clientWidth));
    }

    function 步骤按钮们(列表) {
      return Array.prototype.slice.call(列表.querySelectorAll('[data-go-step]'));
    }

    function 可聚焦按钮们(列表) {
      return 步骤按钮们(列表).filter(function (按钮) { return !按钮.disabled; });
    }

    function 找到步骤按钮(id) {
      var 候选 = [桌面列表, 手机列表];
      for (var i = 0; i < 候选.length; i += 1) {
        var 按钮们 = 步骤按钮们(候选[i]);
        for (var j = 0; j < 按钮们.length; j += 1) {
          if (按钮们[j].getAttribute('data-go-step') === id && 按钮们[j].getClientRects().length) return 按钮们[j];
        }
      }
      return null;
    }

    function 键移动(ev) {
      if (已销毁 || 配置.忙碌 || 操作中) return;
      var 键 = ev.key;
      if (键 !== 'ArrowLeft' && 键 !== 'ArrowRight' && 键 !== 'ArrowUp' && 键 !== 'ArrowDown' && 键 !== 'Home' && 键 !== 'End') return;
      var 按钮们 = 可聚焦按钮们(ev.currentTarget);
      if (!按钮们.length) return;
      var 当前 = 按钮们.indexOf(文档.activeElement);
      if (当前 < 0) return;
      var 目标 = 当前;
      if (键 === 'ArrowRight' || 键 === 'ArrowDown') 目标 = Math.min(当前 + 1, 按钮们.length - 1);
      else if (键 === 'ArrowLeft' || 键 === 'ArrowUp') 目标 = Math.max(当前 - 1, 0);
      else if (键 === 'Home') 目标 = 0;
      else if (键 === 'End') 目标 = 按钮们.length - 1;
      ev.preventDefault();
      if (目标 !== 当前) 按钮们[目标].focus();
    }

    function 键按下(ev) {
      var 键 = ev.key;
      if (键 === 'Tab' || 键 === 'Enter' || 键 === ' ' || 键 === 'Spacebar' || 键 === 'Home' || 键 === 'End' ||
          键 === 'ArrowLeft' || 键 === 'ArrowRight' || 键 === 'ArrowUp' || 键 === 'ArrowDown') 键盘焦点 = true;
      键移动(ev);
    }

    function 指针按下() { 键盘焦点 = false; }

    function 清除待恢复() {
      待恢复焦点 = '';
      if (!取消待恢复) return;
      文档.removeEventListener('pointerdown', 取消待恢复, true);
      文档.removeEventListener('focusin', 取消待恢复, true);
      取消待恢复 = null;
    }

    function 登记待恢复(id) {
      待恢复焦点 = id;
      if (取消待恢复) return;
      取消待恢复 = function (ev) {
        if (ev.type === 'focusin' && ev.target && 容器.contains(ev.target)) return;
        清除待恢复();
      };
      文档.addEventListener('pointerdown', 取消待恢复, true);
      文档.addEventListener('focusin', 取消待恢复, true);
    }

    function 画() {
      画步骤(桌面列表);
      画步骤(手机列表);
      同步操作();
      if (typeof 文档.defaultView.requestAnimationFrame === 'function') {
        文档.defaultView.requestAnimationFrame(居中当前);
      } else {
        居中当前();
      }
    }

    function 点击桌面步骤(ev) {
      var 按钮 = ev.target.closest && ev.target.closest('[data-go-step]');
      if (已销毁 || 配置.忙碌 || 操作中 || !按钮 || 按钮.disabled) return;
      配置.选择步骤(按钮.getAttribute('data-go-step'));
    }

    桌面列表.addEventListener('click', 点击桌面步骤, false);
    手机列表.addEventListener('click', 点击桌面步骤, false);
    桌面列表.addEventListener('keydown', 键按下, false);
    手机列表.addEventListener('keydown', 键按下, false);
    容器.addEventListener('pointerdown', 指针按下, false);
    文档.defaultView.addEventListener('resize', 居中当前, false);
    画();

    return {
      更新: function (新选项) {
        if (已销毁) return;
        var 活动 = 文档.activeElement;
        var 焦点id = 键盘焦点 && 活动 && 容器.contains(活动) &&
          活动.getAttribute ? 活动.getAttribute('data-go-step') : '';
        var 旧当前 = 配置.当前;
        配置 = 合并配置(配置, 新选项);
        var 禁用 = 配置.忙碌 || 操作中;
        画();
        if (禁用) {
          if (焦点id) 登记待恢复(焦点id);
          return;
        }
        var 目标id = 配置.当前 !== 旧当前 ? 配置.当前 : (待恢复焦点 || 焦点id);
        清除待恢复();
        if (目标id) {
          var 按钮 = 找到步骤按钮(目标id);
          if (按钮 && !按钮.disabled) 按钮.focus();
        }
      },
      销毁: function () {
        if (已销毁) return;
        已销毁 = true;
        清除待恢复();
        桌面列表.removeEventListener('click', 点击桌面步骤, false);
        手机列表.removeEventListener('click', 点击桌面步骤, false);
        桌面列表.removeEventListener('keydown', 键按下, false);
        手机列表.removeEventListener('keydown', 键按下, false);
        容器.removeEventListener('pointerdown', 指针按下, false);
        文档.defaultView.removeEventListener('resize', 居中当前, false);
        if (容器.parentNode) 容器.parentNode.removeChild(容器);
      }
    };
  }

  return Object.freeze({
    挂载: 挂载
  });
}());
