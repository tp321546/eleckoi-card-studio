/* 本步教程小窗：仅维护自身 dialog，不读取或修改作品与页面状态。 */
var 本步教程界面 = (function () {
  'use strict';

  var 当前实例 = null;
  var 序号 = 0;

  function 元素(标签, 类名, 文本) {
    var 节点 = document.createElement(标签);
    if (类名) 节点.className = 类名;
    if (typeof 文本 === 'string') 节点.textContent = 文本;
    return 节点;
  }

  function 文本(值) {
    return typeof 值 === 'string' ? 值 : '';
  }

  function 数组(值) {
    return Array.isArray(值) ? 值 : [];
  }

  function 恢复焦点(节点) {
    if (!节点 || typeof 节点.focus !== 'function' || 节点.isConnected === false) return;
    节点.focus({preventScroll: true});
  }

  function 打开(options) {
    options = options || {};

    /* 连续打开时沿用最初焦点；旧窗稍后的 close 事件不得抢新窗焦点。 */
    var 原焦点 = 当前实例 ? 当前实例.原焦点 : document.activeElement;
    if (当前实例) 当前实例.请求关闭();

    序号 += 1;
    var 标识 = 'bstep-tutorial-' + 序号;
    var 对话框 = 元素('dialog', 'bstep-tutorial');
    对话框.setAttribute('aria-labelledby', 标识 + '-title');
    对话框.setAttribute('aria-describedby', 标识 + '-intro');

    var 头部 = 元素('header', 'bstep-tutorial__header');
    var 标题 = 元素('h2', 'bstep-tutorial__title', 文本(options.标题));
    标题.id = 标识 + '-title';
    var 简介 = 元素('p', 'bstep-tutorial__intro', 文本(options.简介));
    简介.id = 标识 + '-intro';
    var 模式 = 文本(options.模式);
    头部.appendChild(标题);
    if (模式) 头部.appendChild(元素('p', 'bstep-tutorial__mode', '本步例子：' + 模式));
    头部.appendChild(简介);

    var 内容 = 元素('div', 'bstep-tutorial__body');
    var 路径 = 文本(options.路径);
    if (路径) 内容.appendChild(元素('p', 'bstep-tutorial__status', 路径));
    var 操作 = 数组(options.操作);
    if (!操作.length) 操作 = 数组(options.步骤);
    var 步骤列表 = 元素('ol', 'bstep-tutorial__steps');
    操作.forEach(function (步骤) {
      var 项 = 元素('li', 'bstep-tutorial__step');
      if (步骤 && typeof 步骤 === 'object' && !Array.isArray(步骤)) {
        var 做法 = 文本(步骤.做法 || 步骤.内容);
        if (做法) 项.appendChild(元素('span', 'bstep-tutorial__step-text', 做法));
        var 单项完成 = 文本(步骤.完成);
        if (单项完成) 项.appendChild(元素('span', 'bstep-tutorial__step-done', '完成：' + 单项完成));
      } else {
        项.appendChild(document.createTextNode(文本(步骤)));
      }
      步骤列表.appendChild(项);
    });
    内容.appendChild(步骤列表);

    var 完成 = 文本(options.完成);
    if (完成) {
      var 完成块 = 元素('p', 'bstep-tutorial__done');
      完成块.appendChild(元素('strong', '', '完成标志：'));
      完成块.appendChild(document.createTextNode(完成));
      内容.appendChild(完成块);
    }

    var 速览 = options.速览;
    if (速览 && typeof 速览 === 'object' && !Array.isArray(速览)) {
      var 速览区 = 元素('section', 'bstep-tutorial__quick');
      var 速览列表 = 元素('dl', 'bstep-tutorial__quick-list');
      [
        ['固定项', '多用下拉'],
        ['玩家看到', '玩家会看到'],
        ['材料', '需要材料']
      ].forEach(function (字段) {
        var 值 = 文本(速览[字段[0]]);
        if (!值) return;
        var 行 = 元素('div', 'bstep-tutorial__quick-row');
        行.appendChild(元素('dt', 'bstep-tutorial__quick-key', 字段[1]));
        行.appendChild(元素('dd', 'bstep-tutorial__quick-value', 值));
        速览列表.appendChild(行);
      });
      if (速览列表.childNodes.length) {
        速览区.appendChild(速览列表);
        内容.appendChild(速览区);
      }
    }

    var 进阶列表 = 数组(options.进阶);
    if (进阶列表.length) {
      var 进阶折叠 = 元素('details', 'bstep-tutorial__term bstep-tutorial__advanced');
      进阶折叠.appendChild(元素('summary', 'bstep-tutorial__term-summary', '进阶（可选）'));
      进阶列表.forEach(function (项) {
        var 值 = 文本(项);
        if (!值) return;
        进阶折叠.appendChild(元素('p', 'bstep-tutorial__term-description', 值));
      });
      内容.appendChild(进阶折叠);
    }

    var 进度 = 文本(options.进度);
    var 课程 = options.课程;
    if (课程 && typeof 课程 === 'object' && !Array.isArray(课程)) {
      var 课程折叠 = 元素('details', 'bstep-tutorial__term bstep-tutorial__course');
      课程折叠.appendChild(元素('summary', 'bstep-tutorial__term-summary', '课程示例'));

      [
        ['名称', 课程.名称],
        ['目标', 课程.目标],
        ['例子', 课程.例子],
        ['完成表现', 课程.完成表现],
        ['卡点', 课程.卡点]
      ].forEach(function (字段) {
        var 值 = 文本(字段[1]);
        if (!值) return;
        var 行 = 元素('p', 'bstep-tutorial__term-description bstep-tutorial__course-field');
        行.appendChild(元素('strong', '', 字段[0] + '：'));
        行.appendChild(document.createTextNode(值));
        课程折叠.appendChild(行);
      });

      if (进度) {
        var 进度行 = 元素('p', 'bstep-tutorial__term-description bstep-tutorial__course-progress');
        进度行.appendChild(元素('strong', '', '进度：'));
        进度行.appendChild(document.createTextNode(进度));
        课程折叠.appendChild(进度行);
      }

      课程折叠.appendChild(元素(
        'p',
        'bstep-tutorial__term-description bstep-tutorial__course-note',
        '课程与演出仅供教程预览，不会写进作品。'
      ));

      var 演出情况 = [];
      var 情况选项 = 元素('select', 'bstep-tutorial__course-select');
      数组(options.示例演出).forEach(function (示例, 示例序号) {
        var 场景列表 = 数组(示例 && 示例.场景);
        if (!场景列表.length) return;
        var 组 = 元素('optgroup');
        组.label = 文本(示例 && 示例.名称) || '示例 ' + (示例序号 + 1);

        场景列表.forEach(function (场景, 场景序号) {
          场景 = 场景 || {};
          var 选项 = 元素('option', '', 文本(场景.选择) || '情况 ' + (场景序号 + 1));
          选项.value = String(演出情况.length);
          演出情况.push(场景);
          组.appendChild(选项);
        });
        情况选项.appendChild(组);
      });

      if (演出情况.length) {
        var 演出区 = 元素('div', 'bstep-tutorial__course-performance');
        var 情况标签 = 元素('label', 'bstep-tutorial__course-situation');
        情况标签.appendChild(document.createTextNode('选择情况：'));
        情况标签.appendChild(情况选项);
        演出区.appendChild(情况标签);

        var 预览 = 元素('div', 'bstep-tutorial__course-preview');
        预览.setAttribute('aria-live', 'polite');
        var 预览字段 = {};
        [
          ['记录', '游戏记录（示例状态）：'],
          ['注入', '告诉AI（预计注入）：'],
          ['演出', '玩家看到（示例演出）：']
        ].forEach(function (字段) {
          var 行 = 元素('p', 'bstep-tutorial__term-description bstep-tutorial__course-preview-field');
          var 值 = 元素('span', 'bstep-tutorial__course-preview-value');
          行.appendChild(元素('strong', '', 字段[1]));
          行.appendChild(值);
          预览字段[字段[0]] = 值;
          预览.appendChild(行);
        });
        演出区.appendChild(预览);

        var 更新演出 = function () {
          var 场景 = 演出情况[Number(情况选项.value)] || {};
          预览字段.记录.textContent = 文本(场景.记录);
          预览字段.注入.textContent = 文本(场景.注入);
          预览字段.演出.textContent = 文本(场景.演出);
        };
        情况选项.addEventListener('change', 更新演出);
        更新演出();
        课程折叠.appendChild(演出区);
      }

      内容.appendChild(课程折叠);
    } else if (进度) {
      内容.appendChild(元素('p', 'bstep-tutorial__status', '进度：' + 进度));
    }

    var 范例操作 = options.范例操作;
    if (范例操作 && typeof 范例操作 === 'object' && !Array.isArray(范例操作)) {
      var 操作区 = 元素('section', 'bstep-tutorial__example-action');
      var 定位按钮 = 元素('button', 'bstep-tutorial__locate', '在这里设置');
      定位按钮.type = 'button';
      操作区.appendChild(定位按钮);

      var 操作状态 = 元素('p', 'bstep-tutorial__example-status');
      操作状态.setAttribute('aria-live', 'polite');

      var 原值 = 文本(范例操作.原值);
      var 范例 = 文本(范例操作.范例);
      var 字段名 = 文本(范例操作.字段) || '（未提供字段名）';
      var 可填入 = typeof 范例操作.填入 === 'function';
      var 替换勾选 = null;
      var 填入按钮 = null;
      var 范例已填入 = false;
      var 范例填入中 = false;

      if (可填入 || 范例) {
        var 范例折叠 = 元素('details', 'bstep-tutorial__term bstep-tutorial__example');
        范例折叠.appendChild(元素('summary', 'bstep-tutorial__term-summary', '填入范例'));
        范例折叠.appendChild(元素(
          'p',
          'bstep-tutorial__term-description',
          '预览字段与新文本；已有内容默认保留。'
        ));

        var 范例字段 = 元素('p', 'bstep-tutorial__term-description bstep-tutorial__example-field');
        范例字段.appendChild(元素('strong', '', '字段：'));
        范例字段.appendChild(document.createTextNode(字段名));
        范例折叠.appendChild(范例字段);

        var 范例文本 = 元素('p', 'bstep-tutorial__term-description bstep-tutorial__example-value');
        范例文本.appendChild(元素('strong', '', '新文本：'));
        范例文本.appendChild(document.createTextNode(范例 || '（空文本）'));
        范例折叠.appendChild(范例文本);

        if (可填入) {
          if (原值) {
            var 替换行 = 元素('label', 'bstep-tutorial__example-replace');
            替换勾选 = 元素('input');
            替换勾选.type = 'checkbox';
            替换行.appendChild(替换勾选);
            替换行.appendChild(document.createTextNode('明确替换已有内容'));
            范例折叠.appendChild(替换行);
          }

          填入按钮 = 元素('button', 'bstep-tutorial__example-fill', '填入范例');
          填入按钮.type = 'button';
          填入按钮.disabled = Boolean(原值);
          范例折叠.appendChild(填入按钮);
        } else {
          范例折叠.appendChild(元素(
            'p',
            'bstep-tutorial__term-description',
            '仅预览范例，本步不提供填入。'
          ));
        }
        操作区.appendChild(范例折叠);
      }

      操作区.appendChild(操作状态);
      内容.appendChild(操作区);

      定位按钮.addEventListener('click', function () {
        if (实例.已清理 || 实例.已请求关闭) return;
        实例.请求关闭();
        if (typeof 范例操作.定位 !== 'function') return;
        try {
          范例操作.定位();
        } catch (错误) {
          /* 目标失效时只取消定位，不改主步骤。 */
        }
      });

      if (替换勾选 && 填入按钮) {
        替换勾选.addEventListener('change', function () {
          if (!范例已填入) 填入按钮.disabled = !替换勾选.checked;
        });
      }

      if (填入按钮) {
        填入按钮.addEventListener('click', function () {
          if (范例已填入 || 范例填入中 || 实例.已清理 || 实例.已请求关闭) return;

          var 允许替换 = false;
          if (原值) {
            if (!替换勾选.checked) {
              操作状态.textContent = '已有内容已保留；如需替换，请先勾选。';
              return;
            }
            if (!window.confirm('确认用范例替换“' + 字段名 + '”的已有内容吗？')) return;
            允许替换 = true;
          }

          范例填入中 = true;
          填入按钮.disabled = true;
          try {
            var 结果 = 范例操作.填入(允许替换);
            if (!结果 || 结果.ok !== true) {
              操作状态.textContent = 文本(结果 && 结果.error) || '填入失败，目标可能已失效，请重试。';
              return;
            }
            范例已填入 = true;
            操作状态.textContent = '范例已填入；是否保存由编辑器决定。';
            if (替换勾选) 替换勾选.disabled = true;
          } catch (错误) {
            操作状态.textContent = 文本(错误 && 错误.message) || '填入失败，目标可能已失效，请重试。';
          } finally {
            范例填入中 = false;
            填入按钮.disabled = 范例已填入 || (Boolean(原值) && (!替换勾选 || !替换勾选.checked));
          }
        });
      }
    }

    var 术语列表 = 数组(options.术语);
    var 展开目标 = null;
    if (术语列表.length) {
      var 术语区 = 元素('section', 'bstep-tutorial__terms');
      术语区.appendChild(元素('h3', 'bstep-tutorial__terms-title', '术语说明'));
      var 术语组 = 元素('div', 'bstep-tutorial__terms-group');

      术语列表.forEach(function (术语) {
        术语 = 术语 || {};
        var 折叠 = 元素('details', 'bstep-tutorial__term');
        if (options.展开术语 && options.展开术语 === 术语.名称) {
          折叠.open = true;
          展开目标 = 折叠;
        }
        var 摘要 = 元素('summary', 'bstep-tutorial__term-summary');
        摘要.appendChild(元素('span', 'bstep-tutorial__term-name', 文本(术语.名称)));
        折叠.appendChild(摘要);
        折叠.appendChild(元素('p', 'bstep-tutorial__term-description', 文本(术语.说明)));
        术语组.appendChild(折叠);
      });

      术语区.appendChild(术语组);
      内容.appendChild(术语区);
    }

    var 底部 = 元素('footer', 'bstep-tutorial__footer');
    var 关闭按钮 = 元素('button', 'bstep-tutorial__close', '关闭教程');
    关闭按钮.type = 'button';
    关闭按钮.setAttribute('autofocus', '');
    底部.appendChild(关闭按钮);

    对话框.appendChild(头部);
    对话框.appendChild(内容);
    对话框.appendChild(底部);

    var 实例 = {
      原焦点: 原焦点,
      已请求关闭: false,
      已清理: false,
      请求关闭: null
    };

    function 处理关闭() {
      if (实例.已清理) return;
      实例.已清理 = true;
      对话框.removeEventListener('close', 处理关闭);
      关闭按钮.removeEventListener('click', 实例.请求关闭);
      if (对话框.parentNode) 对话框.parentNode.removeChild(对话框);

      /* 只清理自己的节点；若已有新实例，不清空新实例也不恢复旧焦点。 */
      if (当前实例 === 实例) {
        当前实例 = null;
        恢复焦点(实例.原焦点);
      }
    }

    实例.请求关闭 = function () {
      if (实例.已清理 || 实例.已请求关闭) return;
      实例.已请求关闭 = true;
      if (对话框.open) 对话框.close();
      // close 事件稍后才派发；主动关闭时立即清理，连续打开不会留下旧节点。
      处理关闭();
    };

    对话框.addEventListener('close', 处理关闭);
    关闭按钮.addEventListener('click', 实例.请求关闭);
    当前实例 = 实例;
    document.body.appendChild(对话框);

    try {
      对话框.showModal();
      if (展开目标) {
        内容.scrollTop += 展开目标.getBoundingClientRect().top - 内容.getBoundingClientRect().top;
      }
    } catch (错误) {
      处理关闭();
      throw 错误;
    }

    return {关闭: 实例.请求关闭};
  }

  return {打开: 打开};
})();
