/* 制作流程工作台外壳：复用六步导航，主编辑器 DOM 由主控制器移入内容容器；本步小标题支持鼠标与键盘切换。 */
var 制作流程工作台 = (function () {
  'use strict';

  var 拥有 = Object.prototype.hasOwnProperty;
  var 实例计数 = 0;
  var 辅助名称 = Object.freeze({
    guide: '教程',
    make: 'AI辅助',
    notes: '制作记录',
    appearance: '工作台外观'
  });

  function 有(对象, 键) {
    return 拥有.call(对象, 键);
  }

  function 空操作() { }

  function 校验选项(值) {
    if (!值 || typeof 值 !== 'object' || Array.isArray(值)) {
      throw new TypeError('制作流程工作台：options 必须是对象');
    }
  }

  function 规范条目(值, 种类) {
    if (!Array.isArray(值) || !值.length) {
      throw new TypeError('制作流程工作台：' + 种类 + '必须是非空数组');
    }
    var 结果 = [];
    var 已见 = Object.create(null);
    for (var i = 0; i < 值.length; i += 1) {
      var 项 = 值[i];
      if (!项 || typeof 项.id !== 'string' || !项.id) {
        throw new TypeError('制作流程工作台：' + 种类 + '每项都需要非空字符串 id');
      }
      if (已见[项.id]) {
        throw new TypeError('制作流程工作台：' + 种类 + ' id 不能重复');
      }
      已见[项.id] = true;
      结果.push({
        id: 项.id,
        名称: 项.名称 === undefined || 项.名称 === null ? '' : String(项.名称)
      });
    }
    return 结果;
  }

  function 规范id(值, 字段) {
    if (typeof 值 !== 'string' || !值) {
      throw new TypeError('制作流程工作台：' + 字段 + '必须是 id');
    }
    return 值;
  }

  function 规范回调(值, 名称) {
    if (值 === undefined || 值 === null) return 空操作;
    if (typeof 值 !== 'function') {
      throw new TypeError('制作流程工作台：' + 名称 + '必须是函数');
    }
    return 值;
  }

  function 规范辅助入口们(值) {
    if (值 === undefined || 值 === null) return [];
    if (!Array.isArray(值)) {
      throw new TypeError('制作流程工作台：辅助入口们必须是数组');
    }
    var 结果 = [];
    var 已见 = Object.create(null);
    for (var i = 0; i < 值.length; i += 1) {
      var 项 = 值[i];
      if (!项 || typeof 项.id !== 'string' || !项.id) {
        throw new TypeError('制作流程工作台：辅助入口需要非空字符串 id');
      }
      if (!有(辅助名称, 项.id) || 已见[项.id]) continue;
      已见[项.id] = true;
      结果.push({
        id: 项.id,
        名称: 项.名称 === undefined || 项.名称 === null || 项.名称 === ''
          ? 辅助名称[项.id]
          : String(项.名称),
        标题: 项.标题 === undefined || 项.标题 === null ? '' : String(项.标题)
      });
    }
    return 结果;
  }

  function 规范试玩(值) {
    if (值 === undefined || 值 === null) return null;
    if (typeof 值 !== 'object' || Array.isArray(值)) {
      throw new TypeError('制作流程工作台：试玩必须是对象或空');
    }
    if (typeof 值.打开 !== 'function') {
      throw new TypeError('制作流程工作台：试玩.打开必须是函数');
    }
    return {
      名称: 值.名称 === undefined || 值.名称 === null || 值.名称 === '' ? '试玩' : String(值.名称),
      标题: 值.标题 === undefined || 值.标题 === null ? '' : String(值.标题),
      打开: 值.打开
    };
  }

  function 规范抽屉入口们(值) {
    if (值 === undefined || 值 === null) return [];
    if (!Array.isArray(值)) {
      throw new TypeError('制作流程工作台：抽屉入口们必须是数组');
    }
    var 结果 = [];
    var 已见 = Object.create(null);
    for (var i = 0; i < 值.length; i += 1) {
      var 项 = 值[i];
      if (!项 || typeof 项.id !== 'string' || !项.id) {
        throw new TypeError('制作流程工作台：抽屉入口需要非空字符串 id');
      }
      if (已见[项.id]) continue;
      if (typeof 项.内容 !== 'function') {
        throw new TypeError('制作流程工作台：抽屉入口 ' + 项.id + ' 需要内容函数');
      }
      已见[项.id] = true;
      结果.push({
        id: 项.id,
        名称: 项.名称 === undefined || 项.名称 === null || 项.名称 === '' ? 项.id : String(项.名称),
        标题: 项.标题 === undefined || 项.标题 === null ? '' : String(项.标题),
        内容: 项.内容
      });
    }
    return 结果;
  }

  function 规范组合(值) {
    if (值 === undefined || 值 === null) return null;
    if (typeof 值 !== 'object' || Array.isArray(值)) {
      throw new TypeError('制作流程工作台：组合必须是对象或空');
    }
    var 名称 = 值.名称 === undefined || 值.名称 === null ? '' : String(值.名称);
    if (!名称) return null;
    var 打开 = 值.打开 === undefined || 值.打开 === null ? 空操作 : 值.打开;
    if (typeof 打开 !== 'function') {
      throw new TypeError('制作流程工作台：组合.打开必须是函数');
    }
    return {
      名称: 名称,
      标题: 值.标题 === undefined || 值.标题 === null ? '' : String(值.标题),
      打开: 打开
    };
  }

  function 确认属于(条目们, id, 字段, 种类) {
    for (var i = 0; i < 条目们.length; i += 1) {
      if (条目们[i].id === id) return;
    }
    throw new Error('制作流程工作台：' + 字段 + '不在' + 种类 + '中');
  }

  function 合并配置(原配置, 选项) {
    校验选项(选项);
    var 新配置 = {
      步骤: 有(选项, '步骤') ? 规范条目(选项.步骤, '步骤') : 原配置.步骤,
      当前: 有(选项, '当前') ? 规范id(选项.当前, '当前') : 原配置.当前,
      编辑器们: 有(选项, '编辑器们') ? 规范条目(选项.编辑器们, '编辑器们') : 原配置.编辑器们,
      编辑器: 有(选项, '编辑器') ? 规范id(选项.编辑器, '编辑器') : 原配置.编辑器,
      忙碌: 有(选项, '忙碌') ? !!选项.忙碌 : (有(选项, 'disabled') ? !!选项.disabled : 原配置.忙碌),
      上一步: 有(选项, '上一步') ? 规范回调(选项.上一步, '上一步') : 原配置.上一步,
      下一步: 有(选项, '下一步') ? 规范回调(选项.下一步, '下一步') : 原配置.下一步,
      选择步骤: 有(选项, '选择步骤') ? 规范回调(选项.选择步骤, '选择步骤') : 原配置.选择步骤,
      选择编辑器: 有(选项, '选择编辑器') ? 规范回调(选项.选择编辑器, '选择编辑器') : 原配置.选择编辑器,
        辅助入口们: 有(选项, '辅助入口们') ? 规范辅助入口们(选项.辅助入口们) : 原配置.辅助入口们,
        打开辅助: 有(选项, '打开辅助') ? 规范回调(选项.打开辅助, '打开辅助') : 原配置.打开辅助,
        试玩: 有(选项, '试玩') ? 规范试玩(选项.试玩) : 原配置.试玩,
        抽屉入口们: 有(选项, '抽屉入口们') ? 规范抽屉入口们(选项.抽屉入口们) : 原配置.抽屉入口们,
        组合: 有(选项, '组合') ? 规范组合(选项.组合) : 原配置.组合
      };
    确认属于(新配置.步骤, 新配置.当前, '当前', '步骤列表');
    确认属于(新配置.编辑器们, 新配置.编辑器, '编辑器', '编辑器们');
    return 新配置;
  }

  function 节点(文档, 标签, 类名, 文字) {
    var 元素 = 文档.createElement(标签);
    元素.className = 类名;
    if (文字 !== undefined) 元素.textContent = 文字;
    return 元素;
  }

  function 相同条目(甲, 乙) {
    if (甲 === 乙) return true;
    if (!甲 || !乙 || 甲.length !== 乙.length) return false;
    for (var i = 0; i < 甲.length; i += 1) {
      if (甲[i].id !== 乙[i].id || 甲[i].名称 !== 乙[i].名称 || 甲[i].标题 !== 乙[i].标题) return false;
    }
    return true;
  }

  function 挂载(root, options) {
    if (!root || root.nodeType !== 1 || !root.ownerDocument) {
      throw new TypeError('制作流程工作台：root 必须是元素');
    }
    if (typeof 制作流程界面 === 'undefined' || !制作流程界面 || typeof 制作流程界面.挂载 !== 'function') {
      throw new Error('制作流程工作台：需要先加载制作流程界面.js');
    }

    var 配置 = 合并配置({
      步骤: [],
      当前: '',
      编辑器们: [],
      编辑器: '',
      忙碌: false,
      上一步: 空操作,
      下一步: 空操作,
      选择步骤: 空操作,
      选择编辑器: 空操作,
       辅助入口们: [],
        打开辅助: 空操作,
       试玩: null,
       抽屉入口们: [],
       组合: null
     }, options);
    var 文档 = root.ownerDocument;
    var 已销毁 = false;
    var 操作中 = false;
    var 辅助监听器 = [];
    var 已画编辑器们 = null;
    var 已画辅助入口们 = null;
    var 已画抽屉入口们 = null;
    var 已画下拉签名 = '';
    var 辅助下拉id = 'maker-workbench-auxiliary-' + String(实例计数 += 1);
    var 抽屉区id = 'maker-workbench-drawer-' + String(实例计数);
    var 抽屉标题id = 'maker-workbench-drawer-title-' + String(实例计数);
    var 键盘焦点 = false;
    var 抽屉按钮监听 = [];
    var 抽屉中 = null;
    var 抽屉令牌 = 0;

    var 容器 = 节点(文档, 'section', 'maker-workbench');
    容器.setAttribute('aria-label', '制作流程工作台');
    var 顶部 = 节点(文档, 'header', 'maker-workbench-header');
    var 导航容器 = 节点(文档, 'div', 'maker-workbench-navigation');
    var 工具行 = 节点(文档, 'div', 'maker-workbench-toolbar');
    工具行.setAttribute('role', 'group');
    工具行.setAttribute('aria-label', '当前步骤工具');

    var 组合按钮 = 节点(文档, 'button', 'maker-workbench-combo');
    组合按钮.type = 'button';
    组合按钮.hidden = true;
    组合按钮.setAttribute('data-workbench-combo', '1');

    var 编辑器区 = 节点(文档, 'div', 'maker-workbench-editor');
    var 编辑器标题们 = 节点(文档, 'nav', 'maker-workbench-editor-tabs');
    编辑器标题们.setAttribute('aria-label', '本步内容');
    编辑器区.appendChild(编辑器标题们);

    var 全局区 = 节点(文档, 'div', 'maker-workbench-actions');
    全局区.setAttribute('role', 'group');
    全局区.setAttribute('aria-label', '全局入口');
    var 试玩按钮 = 节点(文档, 'button', 'maker-workbench-action maker-workbench-play', '试玩');
    试玩按钮.type = 'button';
    试玩按钮.hidden = true;
    试玩按钮.setAttribute('data-workbench-play', '1');
    全局区.appendChild(试玩按钮);

    var 辅助区 = 节点(文档, 'div', 'maker-workbench-auxiliary');
    辅助区.setAttribute('role', 'group');
    辅助区.setAttribute('aria-label', '辅助入口');
    var 辅助下拉 = 节点(文档, 'select', 'maker-workbench-auxiliary-select');
    辅助下拉.id = 辅助下拉id;
    辅助下拉.setAttribute('aria-label', '更多入口');
    辅助下拉.setAttribute('title', '选择模板库、素材库、试玩或辅助工具');
    var 辅助占位 = 节点(文档, 'option', '', '更多');
    辅助占位.value = '';
    辅助下拉.appendChild(辅助占位);
    辅助区.appendChild(辅助下拉);
    工具行.appendChild(组合按钮);
    工具行.appendChild(编辑器区);
    工具行.appendChild(全局区);
    工具行.appendChild(辅助区);
    顶部.appendChild(导航容器);
    顶部.appendChild(工具行);

    var 抽屉区 = 节点(文档, 'section', 'maker-workbench-drawer studio-surface');
    抽屉区.id = 抽屉区id;
    抽屉区.hidden = true;
    抽屉区.setAttribute('aria-labelledby', 抽屉标题id);
    var 抽屉头 = 节点(文档, 'div', 'maker-workbench-drawer-head studio-surface__head');
    var 抽屉题 = 节点(文档, 'h3', 'maker-workbench-drawer-title studio-surface__title');
    抽屉题.id = 抽屉标题id;
    var 抽屉工具 = 节点(文档, 'div', 'maker-workbench-drawer-tools');
    var 抽屉刷新 = 节点(文档, 'button', 'maker-workbench-drawer-refresh studio-control studio-control--icon', '⟳');
    抽屉刷新.type = 'button';
    抽屉刷新.title = '重新读取这个抽屉的内容';
    抽屉刷新.setAttribute('aria-label', '重新读取这个抽屉的内容');
    var 抽屉关 = 节点(文档, 'button', 'maker-workbench-drawer-close studio-control studio-control--icon', '×');
    抽屉关.type = 'button';
    抽屉关.title = '收起抽屉（不改当前步骤与草稿）';
    抽屉关.setAttribute('aria-label', '收起抽屉（不改当前步骤与草稿）');
    抽屉工具.appendChild(抽屉刷新);
    抽屉工具.appendChild(抽屉关);
    抽屉头.appendChild(抽屉题);
    抽屉头.appendChild(抽屉工具);
    var 抽屉体 = 节点(文档, 'div', 'maker-workbench-drawer-body studio-surface__body');
    抽屉区.appendChild(抽屉头);
    抽屉区.appendChild(抽屉体);

    var 内容 = 节点(文档, 'div', 'maker-workbench-content');
    内容.setAttribute('aria-label', '当前步骤内容');
    内容.setAttribute('data-maker-workbench-content', '');
    容器.appendChild(顶部);
    容器.appendChild(抽屉区);
    容器.appendChild(内容);

    var 导航 = 制作流程界面.挂载(导航容器, {
      步骤: 配置.步骤,
      当前: 配置.当前,
      忙碌: 配置.忙碌,
      上一步: function () { 配置.上一步(); },
      下一步: function () { 配置.下一步(); },
      选择步骤: function (id) { 配置.选择步骤(id); }
    });

    function 触发辅助(id) {
      if (已销毁 || 配置.忙碌 || 操作中) return;
      确认属于(配置.辅助入口们, id, '所选辅助工具', '辅助入口们');
      操作中 = true;
      同步工具状态();
      try {
        关闭抽屉(false);
        配置.打开辅助(id);
      } finally {
        操作中 = false;
        if (!已销毁) 同步工具状态();
      }
    }

    function 点击试玩() {
      if (已销毁 || 配置.忙碌 || 操作中 || !配置.试玩) return;
      操作中 = true;
      同步工具状态();
      try {
        关闭抽屉(false);
        配置.试玩.打开();
      } finally {
        操作中 = false;
        if (!已销毁) 同步工具状态();
      }
    }

    function 清空辅助() {
      for (var i = 0; i < 辅助监听器.length; i += 1) {
        var 记录 = 辅助监听器[i];
        记录.按钮.removeEventListener('click', 记录.监听, false);
        if (记录.按钮.parentNode === 辅助区) 辅助区.removeChild(记录.按钮);
      }
      辅助监听器.length = 0;
    }

    function 找抽屉(id) {
      for (var i = 0; i < 配置.抽屉入口们.length; i += 1) {
        if (配置.抽屉入口们[i].id === id) return 配置.抽屉入口们[i];
      }
      return null;
    }

    function 清空抽屉按钮() {
      for (var i = 0; i < 抽屉按钮监听.length; i += 1) {
        var 记录 = 抽屉按钮监听[i];
        记录.按钮.removeEventListener('click', 记录.监听, false);
        if (记录.按钮.parentNode === 全局区) 全局区.removeChild(记录.按钮);
      }
      抽屉按钮监听.length = 0;
    }

    function 更新抽屉按钮状态() {
      for (var i = 0; i < 抽屉按钮监听.length; i += 1) {
        var 记录 = 抽屉按钮监听[i];
        var id = 记录.按钮.getAttribute('data-drawer-id');
        var 开 = !!(抽屉中 && 抽屉中.id === id);
        记录.按钮.setAttribute('aria-expanded', 开 ? 'true' : 'false');
        记录.按钮.setAttribute('aria-controls', 抽屉区.id);
      }
    }

    function 画试玩() {
      if (!配置.试玩) {
        试玩按钮.hidden = true;
        试玩按钮.textContent = '试玩';
        试玩按钮.removeAttribute('title');
        试玩按钮.removeAttribute('aria-label');
        return;
      }
      试玩按钮.hidden = false;
      试玩按钮.textContent = 配置.试玩.名称;
      试玩按钮.setAttribute('aria-label', (配置.试玩.标题 || '试玩') + '（不改当前步骤和草稿）');
      试玩按钮.title = 配置.试玩.标题 || '打开试玩与交付（不改当前步骤和草稿）';
    }

    function 画抽屉入口们() {
      if (!相同条目(已画抽屉入口们, 配置.抽屉入口们)) {
        清空抽屉按钮();
        配置.抽屉入口们.forEach(function (项) {
          var 按钮 = 节点(文档, 'button', 'maker-workbench-action maker-workbench-drawer-button', 项.名称);
          按钮.type = 'button';
          按钮.setAttribute('data-drawer-id', 项.id);
          if (项.标题) {
            按钮.title = 项.标题;
            按钮.setAttribute('aria-label', 项.标题);
          }
          var 监听 = function () { 打开抽屉(项.id, 按钮); };
          按钮.addEventListener('click', 监听, false);
          抽屉按钮监听.push({按钮: 按钮, 监听: 监听});
          全局区.appendChild(按钮);
        });
        已画抽屉入口们 = 配置.抽屉入口们;
      }
      更新抽屉按钮状态();
    }

    function 显示抽屉空话(话) {
      抽屉体.replaceChildren();
      var 提示 = 节点(文档, 'p', 'maker-workbench-drawer-empty', 话);
      抽屉体.appendChild(提示);
    }

    function 画抽屉内容(项, 令牌) {
      抽屉体.setAttribute('aria-busy', 'true');
      抽屉刷新.disabled = true;
      var 结果;
      try {
        结果 = 项.内容(刷新当前抽屉);
      } catch (e) {
        if (令牌 === 抽屉令牌) {
          显示抽屉空话('抽屉内容没载入：' + ((e && e.message) || e));
          抽屉体.setAttribute('aria-busy', 'false');
          抽屉刷新.disabled = 配置.忙碌 || 操作中;
        }
        return;
      }
      Promise.resolve(结果).then(function (值) {
        if (已销毁 || 令牌 !== 抽屉令牌 || !抽屉中 || 抽屉中.id !== 项.id) return;
        if (值 === undefined || 值 === null || 值 === '') {
          显示抽屉空话('这个抽屉暂时没有内容。');
        } else if (typeof 值 === 'string') {
          抽屉体.innerHTML = 值;
        } else if (值 && 值.nodeType) {
          抽屉体.replaceChildren(值);
        } else if (值 && typeof 值.html === 'string') {
          抽屉体.innerHTML = 值.html;
        } else {
          显示抽屉空话('这个抽屉暂时没有内容。');
        }
        抽屉体.setAttribute('aria-busy', 'false');
        抽屉刷新.disabled = 配置.忙碌 || 操作中;
      }, function (e) {
        if (已销毁 || 令牌 !== 抽屉令牌 || !抽屉中 || 抽屉中.id !== 项.id) return;
        显示抽屉空话('抽屉内容没载入：' + ((e && e.message) || e));
        抽屉体.setAttribute('aria-busy', 'false');
        抽屉刷新.disabled = 配置.忙碌 || 操作中;
      });
    }

    function 刷新当前抽屉() {
      if (已销毁 || !抽屉中) return;
      var 项 = 找抽屉(抽屉中.id);
      if (!项) { 关抽屉(false); return; }
      抽屉令牌 += 1;
      画抽屉内容(项, 抽屉令牌);
    }

    function 关闭抽屉(恢复焦点) {
      var 旧 = 抽屉中;
      抽屉中 = null;
      抽屉令牌 += 1;
      抽屉区.hidden = true;
      抽屉体.replaceChildren();
      抽屉体.removeAttribute('aria-busy');
      抽屉刷新.disabled = false;
      更新抽屉按钮状态();
      if (恢复焦点 !== false && 旧 && 旧.触发者 && 旧.触发者.isConnected && typeof 旧.触发者.focus === 'function') {
        try { 旧.触发者.focus(); } catch (e) {}
      }
    }

    function 打开抽屉(id, 触发者) {
      if (已销毁 || 配置.忙碌 || 操作中) return;
      var 项 = 找抽屉(id);
      if (!项) return;
      if (抽屉中 && 抽屉中.id === id) { 关闭抽屉(); return; }
      关闭抽屉(false);
      抽屉中 = {id: id, 触发者: 触发者 || null};
      抽屉令牌 += 1;
      抽屉题.textContent = 项.标题 || 项.名称;
      抽屉体.replaceChildren();
      抽屉体.setAttribute('aria-busy', 'true');
      抽屉刷新.disabled = false;
      抽屉区.hidden = false;
      更新抽屉按钮状态();
      画抽屉内容(项, 抽屉令牌);
      try { 抽屉关.focus(); } catch (e) {}
    }

    function 画编辑器() {
      if (!相同条目(已画编辑器们, 配置.编辑器们)) {
        编辑器标题们.replaceChildren();
        for (var i = 0; i < 配置.编辑器们.length; i += 1) {
          var 项 = 配置.编辑器们[i];
          var 小标题 = 节点(文档, 'button', 'maker-workbench-editor-tab', 项.名称);
          小标题.type = 'button';
          小标题.setAttribute('data-editor-id', 项.id);
          编辑器标题们.appendChild(小标题);
        }
        已画编辑器们 = 配置.编辑器们;
      }
      Array.prototype.forEach.call(编辑器标题们.children, function (小标题) {
        if (小标题.getAttribute('data-editor-id') === 配置.编辑器) 小标题.setAttribute('aria-current', 'page');
        else 小标题.removeAttribute('aria-current');
      });
    }

    function 下拉项们() {
      var 项们 = [];
      if (配置.试玩) 项们.push({值: 'action:play', 文字: 配置.试玩.名称, 标题: 配置.试玩.标题});
      配置.抽屉入口们.forEach(function (项) {
        项们.push({值: 'drawer:' + 项.id, 文字: 项.名称, 标题: 项.标题});
      });
      配置.辅助入口们.forEach(function (项) {
        项们.push({值: 项.id, 文字: 项.名称, 标题: 项.标题});
      });
      return 项们;
    }

    function 同步工具状态() {
      var 禁用 = 配置.忙碌 || 操作中;
      Array.prototype.forEach.call(编辑器标题们.children, function (小标题) { 小标题.disabled = 禁用; });
      辅助下拉.disabled = 禁用 || !下拉项们().length;
      组合按钮.disabled = 禁用;
      试玩按钮.disabled = 禁用 || !配置.试玩;
      抽屉刷新.disabled = 禁用;
      for (var i = 0; i < 辅助监听器.length; i += 1) {
        辅助监听器[i].按钮.disabled = 禁用;
      }
      for (var j = 0; j < 抽屉按钮监听.length; j += 1) {
        抽屉按钮监听[j].按钮.disabled = 禁用;
      }
    }

    function 点击组合() {
      if (已销毁 || 配置.忙碌 || 操作中 || !配置.组合) return;
      配置.组合.打开();
    }

    function 画辅助() {
      if (!相同条目(已画辅助入口们, 配置.辅助入口们)) {
        清空辅助();
        配置.辅助入口们.forEach(function (项) {
          var 按钮 = 节点(文档, 'button', 'maker-workbench-auxiliary-button', 项.名称);
          按钮.setAttribute('type', 'button');
          按钮.setAttribute('data-aux-id', 项.id);
          if (项.标题) {
            按钮.title = 项.标题;
            按钮.setAttribute('aria-label', 项.标题);
          }
          var 监听 = function () { 触发辅助(项.id); };
          按钮.addEventListener('click', 监听, false);
          辅助监听器.push({按钮: 按钮, 监听: 监听});
          辅助区.appendChild(按钮);
        });
        已画辅助入口们 = 配置.辅助入口们;
      }
      var 项们 = 下拉项们();
      var 签名 = 项们.map(function (项) { return 项.值 + '\u0000' + 项.文字 + '\u0000' + 项.标题; }).join('\u0001');
      if (签名 !== 已画下拉签名) {
        while (辅助下拉.lastChild && 辅助下拉.lastChild !== 辅助占位) {
          辅助下拉.removeChild(辅助下拉.lastChild);
        }
        项们.forEach(function (项) {
          var 选项 = 节点(文档, 'option', '', 项.文字);
          选项.value = 项.值;
          if (项.标题) 选项.title = 项.标题;
          辅助下拉.appendChild(选项);
        });
        已画下拉签名 = 签名;
      }
      辅助下拉.value = '';
      辅助区.hidden = !项们.length;
    }

    function 画组合() {
      if (!配置.组合) {
        组合按钮.hidden = true;
        组合按钮.textContent = '';
        组合按钮.removeAttribute('title');
        组合按钮.removeAttribute('aria-label');
        return;
      }
      组合按钮.hidden = false;
      组合按钮.textContent = '当前组合：' + 配置.组合.名称 + ' · 更换';
      组合按钮.setAttribute('aria-label', '当前作品组合：' + 配置.组合.名称 + '；点击更换作品组合');
      组合按钮.title = 配置.组合.标题 || ('当前作品组合：' + 配置.组合.名称 + '（点一下更换）');
    }

    function 画() {
      if (抽屉中 && !找抽屉(抽屉中.id)) 关闭抽屉(false);
      画试玩();
      画抽屉入口们();
      画编辑器();
      画辅助();
      画组合();
      同步工具状态();
      内容.setAttribute('data-step-id', 配置.当前);
    }

    function 编辑器按钮们() {
      return Array.prototype.slice.call(编辑器标题们.querySelectorAll('[data-editor-id]'));
    }

    function 找到编辑器按钮(id) {
      var 按钮们 = 编辑器按钮们();
      for (var i = 0; i < 按钮们.length; i += 1) {
        if (按钮们[i].getAttribute('data-editor-id') === id && 按钮们[i].getClientRects().length) return 按钮们[i];
      }
      return null;
    }

    function 键移动(ev) {
      if (已销毁 || 配置.忙碌 || 操作中) return;
      var 键 = ev.key;
      if (键 !== 'ArrowLeft' && 键 !== 'ArrowRight' && 键 !== 'Home' && 键 !== 'End') return;
      var 按钮们 = 编辑器按钮们().filter(function (按钮) { return !按钮.disabled; });
      if (!按钮们.length) return;
      var 当前 = 按钮们.indexOf(文档.activeElement);
      if (当前 < 0) return;
      var 目标 = 当前;
      if (键 === 'ArrowRight') 目标 = Math.min(当前 + 1, 按钮们.length - 1);
      else if (键 === 'ArrowLeft') 目标 = Math.max(当前 - 1, 0);
      else if (键 === 'Home') 目标 = 0;
      else if (键 === 'End') 目标 = 按钮们.length - 1;
      ev.preventDefault();
      if (目标 !== 当前) 按钮们[目标].focus();
    }

    function 键按下(ev) {
      if (ev.key === 'Tab' || ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar' ||
          ev.key === 'Home' || ev.key === 'End' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') 键盘焦点 = true;
      键移动(ev);
    }

    function 指针按下() { 键盘焦点 = false; }

    function 进入编辑器(id) {
      if (已销毁 || 配置.忙碌 || 操作中 || id === 配置.编辑器) return;
      确认属于(配置.编辑器们, id, '所选编辑器', '编辑器们');
      操作中 = true;
      同步工具状态();
      try {
        关闭抽屉(false);
        配置.选择编辑器(id);
      } finally {
        操作中 = false;
        if (!已销毁) 同步工具状态();
      }
    }

    function 点击编辑器(ev) {
      var 小标题 = ev.target.closest && ev.target.closest('[data-editor-id]');
      if (小标题 && !小标题.disabled) 进入编辑器(小标题.getAttribute('data-editor-id'));
    }

    function 变更辅助() {
      if (已销毁) return;
      var 值 = 辅助下拉.value;
      辅助下拉.value = '';
      if (!值) return;
      try {
        if (值.indexOf('action:') === 0) {
          if (值.slice(7) === 'play') 点击试玩();
          return;
        }
        if (值.indexOf('drawer:') === 0) {
          打开抽屉(值.slice(7), 辅助下拉);
          return;
        }
        触发辅助(值);
      } finally {
        辅助下拉.value = '';
      }
    }

    function 点击抽屉工具(ev) {
      if (ev.target === 抽屉关) { 关闭抽屉(); return; }
      if (ev.target === 抽屉刷新) { 刷新当前抽屉(); return; }
    }

    function 抽屉按键(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        关闭抽屉();
      }
    }

    编辑器标题们.addEventListener('click', 点击编辑器, false);
    编辑器标题们.addEventListener('keydown', 键按下, false);
    组合按钮.addEventListener('click', 点击组合, false);
    试玩按钮.addEventListener('click', 点击试玩, false);
    辅助下拉.addEventListener('change', 变更辅助, false);
    抽屉工具.addEventListener('click', 点击抽屉工具, false);
    抽屉区.addEventListener('keydown', 抽屉按键, false);
    容器.addEventListener('pointerdown', 指针按下, false);
    画();
    root.appendChild(容器);

    return {
      更新: function (新选项) {
        if (已销毁) return;
        var 活动 = 文档.activeElement;
        var 焦点id = 键盘焦点 && 活动 && 编辑器标题们.contains(活动) &&
          活动.getAttribute ? 活动.getAttribute('data-editor-id') : '';
        var 旧编辑器 = 配置.编辑器;
        var 旧步骤 = 配置.当前;
        配置 = 合并配置(配置, 新选项);
        if (抽屉中 && 配置.当前 !== 旧步骤) 关闭抽屉(false);
        导航.更新({步骤: 配置.步骤, 当前: 配置.当前, 忙碌: 配置.忙碌});
        画();
        if (焦点id) {
          var 按钮 = 找到编辑器按钮(配置.编辑器 !== 旧编辑器 ? 配置.编辑器 : 焦点id);
          if (按钮) 按钮.focus();
        }
      },
      内容容器: function () {
        return 内容;
      },
      销毁: function () {
        if (已销毁) return;
        已销毁 = true;
        编辑器标题们.removeEventListener('click', 点击编辑器, false);
        编辑器标题们.removeEventListener('keydown', 键按下, false);
        组合按钮.removeEventListener('click', 点击组合, false);
        试玩按钮.removeEventListener('click', 点击试玩, false);
        容器.removeEventListener('pointerdown', 指针按下, false);
        辅助下拉.removeEventListener('change', 变更辅助, false);
        抽屉工具.removeEventListener('click', 点击抽屉工具, false);
        抽屉区.removeEventListener('keydown', 抽屉按键, false);
        关闭抽屉(false);
        清空辅助();
        清空抽屉按钮();
        导航.销毁();
        if (容器.parentNode) 容器.parentNode.removeChild(容器);
      }
    };
  }

  return Object.freeze({
    挂载: 挂载
  });
}());
