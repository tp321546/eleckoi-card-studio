/* 只借用单条设定编辑器；原步骤的 DOM、输入和滚动留在返回栈中。 */
var 设定就地编辑 = (function () {
  'use strict';
  var 当前 = null;
  function 工程() { return typeof STORE !== 'undefined' ? STORE.project : ''; }
  function 仓() { return typeof STORE !== 'undefined' ? STORE.vault : null; }
  function 收起子节点(el) {
    var frag = el.ownerDocument.createDocumentFragment();
    while (el.firstChild) frag.appendChild(el.firstChild);
    return frag;
  }
  function 聚焦(el) {
    if (!el || !el.isConnected || typeof el.focus !== 'function') return;
    try { el.focus({preventScroll: true}); } catch (e) { el.focus(); }
  }
  function 有效(根) {
    return !!当前 && 当前.工程 === 工程() && 当前.仓 === 仓() &&
      当前.模式 === STATE.mode && 当前.根 && 当前.根.isConnected &&
      (!根 || 当前.根 === 根) &&
      document.getElementById(当前.模式) === 当前.根;
  }
  function 标题() {
    if (!当前) return;
    var 条 = byShort(STATE.selected);
    当前.标题.textContent = '编辑设定 · ' + (条 ? 条.title : '该设定已删除');
  }
  function 只有我们(根, 头, 编辑器) {
    var 数 = 0;
    for (var n = 根.firstChild; n; n = n.nextSibling) {
      if (n !== 头 && n !== 编辑器) return false;
      数++;
    }
    return 数 === 2;
  }
  function 清理(恢复选择) {
    var 旧 = 当前;
    if (!旧) return false;
    当前 = null;
    if (旧.观察) 旧.观察.disconnect();

    var 根 = 旧.根, 编辑器 = 旧.编辑器, 头 = 旧.头, 锚 = 旧.锚;
    var 编辑器在根 = !!(根 && 编辑器 && 编辑器.parentNode === 根);
    var 我们在根 = !!(编辑器在根 && 头 && 头.parentNode === 根);
    var 现编辑器 = document.getElementById('editor');
    var 编辑器归我们 = 编辑器在根 ||
      !!(编辑器 && !编辑器.isConnected && (!现编辑器 || 现编辑器 === 编辑器));
    var 能放回 = !!(编辑器归我们 && 旧.父 && 锚 && 锚.parentNode === 旧.父);
    var 完整 = 我们在根 && 能放回 && 只有我们(根, 头, 编辑器);

    if (编辑器归我们) {
      if (能放回) {
        旧.父.insertBefore(编辑器, 锚);
        旧.父.removeChild(锚);
      } else if (编辑器.parentNode === 根) {
        根.removeChild(编辑器);
      }
      收起子节点(编辑器);
      if (恢复选择) 编辑器.appendChild(旧.原编辑内容);
    }
    if (头 && 头.parentNode === 根) 根.removeChild(头);
    if (锚 && 锚.parentNode) 锚.parentNode.removeChild(锚);

    if (完整 && 恢复选择) {
      收起子节点(根);
      根.appendChild(旧.原内容);
      根.scrollTop = 旧.滚动;
      根.scrollLeft = 旧.横向;
      STATE.selected = 旧.原选择;
      聚焦(旧.原焦点);
    }
    return 完整;
  }
  function 重画() {
    if (!有效()) { 清理(false); return false; }
    var 焦点 = typeof captureFocus === 'function' ? captureFocus() : null;
    var 滚动 = 当前.根.scrollTop;
    renderEditor();
    标题();
    if (typeof renderStatus === 'function') renderStatus();
    if (typeof restoreFocus === 'function') restoreFocus(焦点);
    当前.根.scrollTop = 滚动;
    return true;
  }
  function 返回() {
    var 旧 = 当前;
    if (!旧 || !有效()) {
      if (旧) 清理(false);
      return false;
    }
    var active = document.activeElement;
    if (active && 旧.编辑器.contains(active) && typeof active.blur === 'function') active.blur();
    if (当前 !== 旧) return false;
    if (!有效()) { 清理(false); return false; }

    if (旧.栈.length) {
      var 父 = 旧.栈.pop();
      收起子节点(旧.编辑器);
      旧.编辑器.appendChild(父.内容);
      STATE.selected = 父.选择;
      标题();
      旧.根.scrollTop = 父.滚动;
      聚焦(父.焦点);
      if (typeof renderStatus === 'function') renderStatus();
      return true;
    }

    var 时间线 = 旧.模式 === 'timeline' && 旧.根;
    var 完整 = 清理(true);
    if (完整 && 时间线 && 时间线.isConnected && STATE.mode === 'timeline') {
      刷新返回的时间线(时间线);
    }
    if (typeof renderStatus === 'function') renderStatus();
    return 完整;
  }
  function 打开(short) {
    if (!byShort(short)) return false;
    if (当前 && !有效()) 清理(false);
    if (当前) {
      if (STATE.selected === short) return true;
      var 原焦点 = document.activeElement;
      当前.栈.push({选择: STATE.selected, 内容: 收起子节点(当前.编辑器),
        滚动: 当前.根.scrollTop, 焦点: 原焦点});
    } else {
      if (STATE.mode === 'author') return false;
      var 根 = document.getElementById(STATE.mode);
      var 编辑器 = document.getElementById('editor');
      if (!根 || !编辑器 || !编辑器.parentNode || 根.contains(编辑器)) return false;
      var 锚 = document.createComment('设定编辑器原位置');
      编辑器.parentNode.insertBefore(锚, 编辑器);
      当前 = {工程: 工程(), 仓: 仓(), 模式: STATE.mode, 根: 根, 编辑器: 编辑器, 锚: 锚,
        父: 编辑器.parentNode, 原选择: STATE.selected, 原焦点: document.activeElement,
        滚动: 根.scrollTop, 横向: 根.scrollLeft, 栈: []};
      当前.原编辑内容 = 收起子节点(编辑器);
      当前.原内容 = 收起子节点(根);

      var 头 = document.createElement('div');
      头.className = 'phead';
      var 退 = document.createElement('button');
      退.type = 'button';
      退.className = 'rbtn';
      退.style.minHeight = '44px';
      退.textContent = '返回上一处';
      退.addEventListener('click', 返回);
      当前.标题 = document.createElement('span');
      头.appendChild(退);
      头.appendChild(当前.标题);
      当前.头 = 头;
      根.appendChild(头);
      根.appendChild(编辑器);

      // 异步任务可能重画来源面板；只有同一作用域才恢复我们的编辑节点。
      if (typeof MutationObserver !== 'undefined') {
        var 本 = 当前;
        var 观察 = new MutationObserver(function () {
          if (当前 !== 本) return;
          if (!有效(根)) { 清理(false); return; }
          var 新内容 = null;
          for (var n = 根.firstChild; n; ) {
            var 下一个 = n.nextSibling;
            if (n !== 当前.头 && n !== 编辑器) {
              if (!新内容) 新内容 = 根.ownerDocument.createDocumentFragment();
              新内容.appendChild(n);
            }
            n = 下一个;
          }
          if (新内容) 当前.原内容 = 新内容;
          if (根.firstChild !== 当前.头 || 当前.头.nextSibling !== 编辑器 ||
              编辑器.nextSibling) {
            根.appendChild(当前.头);
            根.appendChild(编辑器);
          }
        });
        当前.观察 = 观察;
        观察.observe(根, {childList: true});
      }
    }
    STATE.selected = short;
    当前.根.scrollTop = 0;
    重画();
    return true;
  }
  return Object.freeze({打开: 打开, 返回: 返回, 重画: 重画,
    活动: function () { return 有效(); },
    原选择: function () { return 有效() ? 当前.原选择 : null; }});
}());
