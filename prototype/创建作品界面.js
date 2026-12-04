/* 创建作品表单：组合目录与合法性判断均来自 作品组合。 */
var 创建作品界面 = (function () {
  'use strict';

  var 模板文案 = {
    'normal-say': '普通卡 · 正文与状态栏',
    'gal-say-single': 'Galgame · 单窗口',
    'gal-say-multi': 'Galgame · 多窗口',
    'pokemon-journey-battle': '宝可梦专用 · 旅途与对战'
  };

  function 元素(标签, 类名, 文本) {
    var 节点 = document.createElement(标签);
    if (类名) 节点.className = 类名;
    if (typeof 文本 === 'string') 节点.textContent = 文本;
    return 节点;
  }

  function 字段(标题, 控件) {
    控件.setAttribute('aria-label', 标题);
    var 包裹 = 元素('label', 'maker-create__field');
    包裹.appendChild(元素('span', 'maker-create__label', 标题));
    包裹.appendChild(控件);
    return 包裹;
  }

  function 下拉(名称) {
    var 控件 = 元素('select', 'maker-create__select');
    控件.name = 名称;
    控件.required = true;
    return 控件;
  }

  function 填充下拉(控件, 值列表, 文案, 当前值, 待选文案) {
    while (控件.firstChild) 控件.removeChild(控件.firstChild);

    var 待选 = 元素('option', '', 待选文案);
    待选.value = '';
    待选.disabled = true;
    控件.appendChild(待选);

    值列表.forEach(function (值) {
      var 选项 = 元素('option', '', 文案[值] || 值);
      选项.value = 值;
      控件.appendChild(选项);
    });

    控件.value = 值列表.indexOf(当前值) >= 0 ? 当前值 : '';
  }

  function 简短原因(错误, 前缀) {
    var 文本 = '';
    if (typeof 错误 === 'string') 文本 = 错误;
    else if (错误 && typeof 错误.message === 'string') 文本 = 错误.message;
    else if (错误 && typeof 错误.错误 === 'string') 文本 = 错误.错误;
    文本 = 文本.replace(/\s+/g, ' ').trim() || '操作未完成，请稍后重试';
    if (文本.length > 72) 文本 = 文本.slice(0, 71) + '…';
    return (前缀 || '创建失败') + '：' + 文本;
  }

  function 挂载(root, 选项) {
    if (!root || typeof root.appendChild !== 'function') {
      throw new Error('创建作品界面需要有效的挂载节点');
    }
    选项 = 选项 || {};
    if (typeof 选项.提交 !== 'function') {
      throw new Error('创建作品界面需要提交回调');
    }

    var 来源工程, 来源库, 目录=[];
    var 目录就绪=false;
    var 切换模式 = 选项.模式 === '切换';
    var 忙碌 = false;
    var 已销毁 = false;

    var 表单 = 元素('form', 'maker-create');
    表单.noValidate = true;
    表单.setAttribute('autocomplete', 'off');

    var 字段区 = 元素('div', 'maker-create__fields');
    var 名称 = 元素('input', 'maker-create__input');
    名称.type = 'text';
    名称.name = '作品名称';
    名称.required = true;
    名称.placeholder = '请输入作品名称';

    var 呈现选择 = 下拉('呈现方式');
    var 组合 = 下拉('战斗模组');
    var 玩法字段 = 字段('战斗模组', 组合);
    var 模板 = 下拉('界面模板');
    var 模板字段 = 字段('界面模板', 模板);

    if (!切换模式) {
      字段区.appendChild(字段('作品名称', 名称));
      字段区.firstChild.classList.add('maker-create__name-field');
    }
    字段区.appendChild(字段('呈现方式', 呈现选择));
    字段区.appendChild(玩法字段);
    字段区.appendChild(模板字段);
    表单.appendChild(字段区);
    var 组合提示 = 元素('p', 'create-work-hint');
    表单.appendChild(组合提示);
    var 顺序提示 = 元素('p', 'create-work-hint create-work-order');
    表单.appendChild(顺序提示);

    var 消息 = 元素('p', 'maker-create__message');
    消息.setAttribute('aria-live', 'polite');
    消息.setAttribute('aria-atomic', 'true');
    表单.appendChild(消息);

    var 操作区 = 元素('div', 'maker-create__actions');
    var 提交按钮 = 元素('button', 'maker-create__button maker-create__button--primary', 切换模式 ? '保存组合' : '创建作品');
    提交按钮.type = 'submit';
    var 取消按钮 = 元素('button', 'maker-create__button maker-create__button--secondary', '取消');
    取消按钮.type = 'button';
    操作区.appendChild(提交按钮);
    操作区.appendChild(取消按钮);
    表单.appendChild(操作区);

    function 设置消息(文本, 类型) {
      消息.textContent = 文本 || '';
      if (类型) 消息.setAttribute('data-kind', 类型);
      else 消息.removeAttribute('data-kind');
    }

    function 清除错误() {
      if (消息.getAttribute('data-kind') === 'error') 设置消息('');
    }

    function 当前组合() {
      if (组合.value === '') return null;
      var i = Number(组合.value);
      return Number.isInteger(i) && i >= 0 && i < 目录.length ? 目录[i] : null;
    }

    function 当前组合索引() {
      var 当前 = 选项.当前;
      if (!当前 || typeof 当前 !== 'object') return '';
      for (var i = 0; i < 目录.length; i += 1) {
        var 项 = 目录[i];
        if (项.呈现 === 当前.呈现 && 项.玩法 === 当前.玩法) return String(i);
      }
      return '';
    }

    function 填充组合选项() {
      var 呈现值列表 = [];
      var 已见呈现 = {};
      目录.forEach(function (项) {
        if (!已见呈现[项.呈现]) {
          已见呈现[项.呈现] = true;
          呈现值列表.push(项.呈现);
        }
      });
      var 呈现文案 = {normal: '普通聊天', galgame: 'Galgame', pokemon: '宝可梦专用'};
      var 当前呈现 = 切换模式 && 选项.当前 ? 选项.当前.呈现 : '';
      填充下拉(呈现选择, 呈现值列表, 呈现文案, 当前呈现, '请选择呈现方式');
      填充玩法();
    }

    function 填充玩法() {
      while (组合.firstChild) 组合.removeChild(组合.firstChild);
      var 待选 = 元素('option', '', '请选择战斗模组');
      待选.value = '';
      待选.disabled = true;
      组合.appendChild(待选);
      var 匹配数 = 0;
      var 最后索引 = '';
      目录.forEach(function (项, i) {
        if (项.呈现 !== 呈现选择.value) return;
        var 选项 = 元素('option', '', 项.玩法名 || 项.名称);
        选项.value = String(i);
        选项.title = '规则包：' + (项.包ID || '') + ' | 版本：' + (项.包版本 || '') + ' | 来源：' + (项.包来源 || '');
        组合.appendChild(选项);
        匹配数 += 1;
        最后索引 = String(i);
      });
      if (切换模式) {
        var 预选 = 当前组合索引();
        var 有效预选 = 预选 !== '' && 目录[Number(预选)].呈现 === 呈现选择.value;
        组合.value = 有效预选 ? 预选 : '';
      } else {
        组合.value = '';
      }
      if (呈现选择.value === 'pokemon' && 匹配数 === 1) {
        组合.value = 最后索引;
        玩法字段.hidden = true;
      } else {
        玩法字段.hidden = false;
      }
    }

    function 更新组合提示() {
      清除错误();
      var 项 = 当前组合();
      if (切换模式 && !项 && 选项.当前 && 呈现选择.value === 选项.当前.呈现 && 当前组合索引() === '' && String(选项.当前.玩法 || '').startsWith('custom:')) {
        设置消息('原规则包 ' + 选项.当前.玩法.slice(7) + ' 当前不可用，请选择替代规则包。', 'error');
      }
      if (切换模式) {
        顺序提示.textContent = '';
        顺序提示.hidden = true;
        组合提示.textContent = 项
          ? '将切到「' + 项.名称 + '」：一起保存卡型、玩法和界面模板，保留其他模式数据。'
          : '请选择要切换到的作品组合。';
        return;
      }
      if (!项) {
        组合提示.textContent = '请选择作品类型。';
        顺序提示.textContent = '';
        顺序提示.hidden = true;
        return;
      }
      组合提示.textContent = 项.模板.length === 1
        ? 项.名称 + ' · 自动使用 ' + (模板文案[项.模板[0]] || 项.模板[0]) + ' 界面。'
        : 项.名称 + ' · 请选择界面模板。';
      更新顺序提示();
    }

    function 更新顺序提示() {
      if (切换模式) {
        顺序提示.textContent = '';
        顺序提示.hidden = true;
        return;
      }
      var 项 = 当前组合();
      if (!项 || 项.玩法 !== 'none') {
        顺序提示.textContent = '';
        顺序提示.hidden = true;
        return;
      }
      var 有自定义 = 目录.some(function (项) { return 是自定义玩法(项.玩法); });
      if (有自定义) {
        顺序提示.hidden = false;
        顺序提示.textContent = '当前作品已有自定义战斗包；可直接选择带「＋…」的作品类型。';
        return;
      }
      顺序提示.hidden = false;
      顺序提示.textContent = '需要自定义战斗包：先在第三步「规则与玩法 → 战斗规则」的「新建战斗包」里建好世界，再从「工程」新建作品时会出现「普通卡＋… / Galgame＋…」组合。';
    }

    function 设置忙碌(值) {
      忙碌 = 值;
      [名称, 呈现选择, 组合, 模板, 取消按钮].forEach(function (控件) { 控件.disabled = 值; });
      提交按钮.disabled = 值;
      提交按钮.textContent = 值 ? (切换模式 ? '正在保存…' : '正在创建…') : (切换模式 ? '保存组合' : '创建作品');
      表单.setAttribute('aria-busy', 值 ? 'true' : 'false');
    }

    function 填充模板选项(当前值) {
      var 项 = 当前组合();
      var 值列表 = 项 ? 项.模板 : [];
      if (值列表.indexOf(当前值) < 0) 当前值 = 值列表.length ? 值列表[0] : '';
      填充下拉(模板, 值列表, 模板文案, 当前值, '请选择界面模板');
      模板字段.hidden = !项 || 值列表.length <= 1;
    }

    function 组合变化() {
      填充模板选项('');
      更新组合提示();
    }

    function 模板变化() {
      更新组合提示();
    }

    function 名称输入() {
      清除错误();
    }

    function 来源已切换() {
      try {
        return STORE.project !== 来源工程 || STORE.vault !== 来源库;
      } catch (错误) {
        return true;
      }
    }

    function 是自定义玩法(值) {
      return typeof 值 === 'string' && 值.indexOf('custom:') === 0;
    }

    function 名称问题(名) {
      if (!名) return '请输入作品名称';
      if (名.length > 64) return '作品名称请控制在 64 个字以内';
      if (/[\\/:*?"<>|\x00-\x1f]/.test(名)) return '作品名称不能包含 \\ / : * ? " < > | 这些字符';
      if (名.charAt(0) === '.') return '作品名称不能以点开头';
      if (/[. ]$/.test(名)) return '作品名称不能以点或空格结尾';
      if (/\s\s/.test(名)) return '作品名称里不要连续空格';
      return '';
    }

    function 处理提交(事件) {
      事件.preventDefault();
      if (忙碌 || 已销毁) return;

      var 名字 = '';
      if (!切换模式) {
        名字 = 名称.value.trim();
        var 名字错 = 名称问题(名字);
        if (名字错) {
          设置消息(名字错, 'error');
          名称.focus();
          return;
        }
      }
      var 项 = 当前组合();
      if (!项) {
        设置消息('请选择作品类型', 'error');
        组合.focus();
        return;
      }
      var 模板值 = 项.模板.indexOf(模板.value) >= 0 ? 模板.value : 项.模板[0];
      var 配置 = {呈现: 项.呈现, 玩法: 项.玩法, 模板: 模板值};
      var 校验结果 = { ok: 目录就绪 && !!项 && Array.isArray(项.模板) && 项.模板.includes(模板值) };
      if (!校验结果.ok) 校验结果.错误 = '请选择有效的作品类型';
      if (!校验结果.ok) {
        设置消息(校验结果.错误 || '请选择有效的作品类型', 'error');
        组合.focus();
        return;
      }
      if (来源已切换()) {
        设置消息(切换模式 ? '工程或库已切换，请重新打开组合切换' : '工程或库已切换，请重开新建表单', 'error');
        return;
      }

      var payload = 切换模式
        ? { 作品配置: {呈现: 配置.呈现, 玩法: 配置.玩法, 模板: 配置.模板} }
        : {
            名字: 名字,
            作品配置: {呈现: 配置.呈现, 玩法: 配置.玩法, 模板: 配置.模板}
          };
      payload.来源工程 = 来源工程;
      payload.来源库 = 来源库;
      设置消息('');
      设置忙碌(true);

      Promise.resolve().then(function () {
        return 选项.提交(payload);
      }).then(function () {
        if (!已销毁) 设置忙碌(false);
      }, function (错误) {
        if (已销毁) return;
        设置忙碌(false);
        设置消息(简短原因(错误, 切换模式 ? '切换失败' : '创建失败'), 'error');
      });
    }

    function 处理取消() {
      if (!忙碌 && !已销毁 && typeof 选项.取消 === 'function') 选项.取消();
    }

    提交按钮.disabled = true;
    fetch('/api/t28/catalog', { cache: 'no-store' })
      .then(function (响应) {
        if (!响应.ok) throw new Error('catalog');
        return 响应.json();
      })
      .then(function (d) {
        if (已销毁) return;
        if (!d || d.ok !== true || !Array.isArray(d.组合)) throw new Error('catalog');
        来源工程 = d.工程;
        来源库 = d.库;
        目录 = d.组合;
        目录就绪 = true;
        填充组合选项();
        更新组合提示();
        填充模板选项(选项.当前 && 选项.当前.模板 || '');
        提交按钮.disabled = false;
      })
      .catch(function () {
        if (已销毁) return;
        设置消息('无法读取可用规则包，请重新打开表单', 'error');
        提交按钮.disabled = true;
      });

    呈现选择.onchange = function () {
      填充玩法();
      组合变化();
    };
    组合.addEventListener('change', 组合变化);
    模板.addEventListener('change', 模板变化);
    名称.addEventListener('input', 名称输入);
    表单.addEventListener('submit', 处理提交);
    取消按钮.addEventListener('click', 处理取消);
    root.appendChild(表单);

    function 销毁() {
      if (已销毁) return;
      已销毁 = true;
      呈现选择.onchange = null;
      组合.removeEventListener('change', 组合变化);
      模板.removeEventListener('change', 模板变化);
      名称.removeEventListener('input', 名称输入);
      表单.removeEventListener('submit', 处理提交);
      取消按钮.removeEventListener('click', 处理取消);
      if (表单.parentNode) 表单.parentNode.removeChild(表单);
    }

    return {销毁: 销毁};
  }

  return Object.freeze({挂载: 挂载});
}());
