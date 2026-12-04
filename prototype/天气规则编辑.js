(function () {
  'use strict';
  let 序号 = 0;

  function 节点(标签, 类名) {
    const 元素 = document.createElement(标签);
    if (类名) 元素.className = 类名;
    return 元素;
  }

  function 文字(父级, 内容, 类名) {
    const 元素 = 节点('span', 类名);
    元素.textContent = 内容;
    父级.appendChild(元素);
    return 元素;
  }

  function 按钮(名称, 点击) {
    const 元素 = 节点('button');
    元素.type = 'button';
    元素.textContent = 名称;
    元素.addEventListener('click', 点击);
    return 元素;
  }

  function 标签控件(名称, 控件) {
    const 标签 = 节点('label');
    文字(标签, 名称);
    标签.appendChild(控件);
    return 标签;
  }

  function 选项(值, 名称) {
    const 元素 = 节点('option');
    元素.value = 值;
    元素.textContent = 名称;
    return 元素;
  }

  function 选项值(项) {
    if (项 && typeof 项 === 'object') return String(项.值 ?? 项.名称 ?? 项.id ?? '');
    return String(项 ?? '');
  }

  function 选项名(项) {
    if (项 && typeof 项 === 'object') return String(项.名称 ?? 项.名字 ?? 项.值 ?? 项.id ?? '');
    return String(项 ?? '');
  }

  function 新id(规则) {
    let id;
    do {
      序号 += 1;
      id = '规则_' + Date.now().toString(36) + '_' + 序号.toString(36);
    } while (规则.some(function (项) { return 项 && String(项.id) === id; }));
    return id;
  }

  function 多选(表, 当前值, 保存) {
    const 选择 = 节点('select');
    选择.multiple = true;
    选择.size = 2;
    const 已加入 = [];
    const 当前 = Array.isArray(当前值) ? 当前值 : [];
    (Array.isArray(表) ? 表 : []).concat(当前).forEach(function (项) {
      const 值 = 选项值(项);
      if (已加入.indexOf(值) !== -1) return;
      已加入.push(值);
      const 选项 = 节点('option');
      选项.value = 值;
      选项.textContent = 选项名(项);
      选项.selected = 当前.some(function (旧值) { return 选项值(旧值) === 值; });
      选择.appendChild(选项);
    });
    选择.addEventListener('change', function () {
      保存(Array.from(选择.selectedOptions).map(function (选项) { return 选项.value; }));
    });
    选择.title = '可多选；未列出的旧值也会保留为选项';
    return 选择;
  }

  function 编辑行(项, 规则, 重绘, 绘制环境, 绑定素材) {
    const 行 = 节点('div', '天气规则行');
    行.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #ddd';
    const 配置 = window.自动背景配置 || {};
    行.appendChild(标签控件('时段', 多选(配置.时段表, 项.时段, function (值) { 项.时段 = 值; })));
    行.appendChild(标签控件('天气', 多选(配置.天气表, 项.天气, function (值) { 项.天气 = 值; })));

    const 季节 = 节点('select');
    const 季节选项 = [['', '不限'], ['春', '春'], ['夏', '夏'], ['秋', '秋'], ['冬', '冬']];
    季节选项.forEach(function (值) {
      const 选项 = 节点('option');
      选项.value = 值[0];
      选项.textContent = 值[1];
      季节.appendChild(选项);
    });
    const 旧季节 = 项.季节;
    const 季节值 = 旧季节 == null ? '' : String(旧季节);
    if (季节值 && 季节选项.every(function (值) { return 值[0] !== 季节值; })) {
      const 旧选项 = 节点('option');
      旧选项.value = 季节值;
      旧选项.textContent = 季节值 + '（保留的旧值）';
      季节.appendChild(旧选项);
    }
    季节.value = 季节值;
    季节.title = '不限时省略季节字段；未识别的旧值仅在主动修改后覆盖';
    季节.addEventListener('change', function () {
      if (季节.value === '') delete 项.季节;
      else 项.季节 = 季节.value;
    });
    行.appendChild(标签控件('季节', 季节));

    const 素材 = 节点('input');
    素材.type = 'text';
    素材.placeholder = '#B5';
    素材.addEventListener('focus', function () {
      const 对话框 = 素材.closest('dialog');
      if (对话框 && 对话框.dataset.backgroundCodes) {
        素材.setAttribute('list', 对话框.dataset.backgroundCodes);
      }
    });
    素材.style.width = '8em';
    const 原素材 = 项.素材;
    const 是代号对象 = 原素材 && typeof 原素材 === 'object' && !Array.isArray(原素材) && '代号' in 原素材;
    素材.value = 是代号对象 ? String(原素材.代号 ?? '') : '';
    素材.addEventListener('input', function () {
      if (项.素材 && typeof 项.素材 === 'object' && !Array.isArray(项.素材) && '代号' in 项.素材) {
        项.素材.代号 = 素材.value;
      } else {
        项.素材 = { 代号: 素材.value };
      }
    });
    素材.addEventListener('change', function () {
      if (typeof 绑定素材 === 'function') 绑定素材(项, 素材.value, 重绘);
    });
    行.appendChild(标签控件('素材代号', 素材));

    const 优先级 = 节点('input');
    优先级.type = 'number';
    优先级.step = '1';
    优先级.style.width = '6em';
    优先级.value = 项.优先级 ?? 0;
    优先级.addEventListener('input', function () {
      const 数值 = Number(优先级.value);
      项.优先级 = 优先级.value !== '' && Number.isFinite(数值) ? 数值 : 0;
    });
    行.appendChild(标签控件('优先级', 优先级));
    const 条件区 = 节点('details', '天气规则条件');
    条件区.style.cssText = 'flex:0 0 100%;margin:0;line-height:1.4';
    const 条件摘要 = 节点('summary');
    条件摘要.textContent = '生效条件';
    条件摘要.style.cursor = 'pointer';
    条件区.appendChild(条件摘要);
    const 子容器 = 节点('div', '天气规则条件内容');
    子容器.style.marginTop = '4px';
    条件区.appendChild(子容器);
    行.appendChild(条件区);
    window.绘制背景条件(子容器, 项);
    if (typeof 绘制环境 === 'function') 绘制环境(行, 项, true);
    行.appendChild(按钮('删除', function () {
      const 位置 = 规则.indexOf(项);
      if (位置 !== -1) 规则.splice(位置, 1);
      重绘();
    }));
    return 行;
  }

  function 是时段规则(项) {
    return !!(项 && typeof 项 === 'object' && Array.isArray(项.时段) && 项.时段.length === 1 &&
      (!Array.isArray(项.天气) || 项.天气.length === 0) && !项.季节);
  }

  function 素材候选() {
    const 条目们 = window.媒体库 && window.媒体库.清单 && Array.isArray(window.媒体库.清单.条目)
      ? window.媒体库.清单.条目 : [];
    const 见 = Object.create(null), 出 = [];
    条目们.forEach(function (项) {
      if (!项 || 项.类别 !== '背景' || 项.code === undefined || 项.code === null) return;
      const code = String(项.code);
      if (!code.trim() || 见[code]) return;
      见[code] = true;
      出.push({ code: code, name: 项.名称 === undefined || 项.名称 === null ? '' : String(项.名称) });
    });
    return 出;
  }

  function 画时段绑定(根, 地点草稿, 重绘, 绑定素材) {
    const 配置 = window.自动背景配置 || {};
    const 时段表 = Array.isArray(配置.时段表) && 配置.时段表.length
      ? 配置.时段表 : ['清晨', '日出', '白天', '正午', '日落', '黄昏', '夜晚', '深夜', '黎明'];
    const 规则 = Array.isArray(地点草稿.规则) ? 地点草稿.规则 : [];
    const 仅时段 = 规则.filter(是时段规则);
    const 区 = 节点('section', '时段绑定区');
    区.style.marginBottom = '14px';
    const 标题行 = 节点('div');
    标题行.style.cssText = 'display:flex;gap:10px;align-items:center;margin-bottom:4px';
    文字(标题行, '时段实图', '时段绑定标题');
    标题行.appendChild(按钮('＋ 添加时段绑定', function () {
      if (!Array.isArray(地点草稿.规则)) 地点草稿.规则 = [];
      地点草稿.规则.push({
        id: 新id(地点草稿.规则), 时段: ['白天'], 天气: [], 素材: { 代号: '' },
        优先级: 10, 锁定: null, 回退: null, 取景: '默认', 返回地点: ''
      });
      重绘();
    }));
    区.appendChild(标题行);
    const 说明 = 节点('p');
    说明.textContent = '每行只绑定时段，不写天气；白天、黄昏、夜晚可直接替换素材或删除。要加天气、季节或条件，用下方的天气背景规则。';
    说明.style.cssText = 'margin:0 0 6px;color:#555;font-size:13px';
    区.appendChild(说明);
    if (!仅时段.length) {
      const 空 = 节点('p');
      空.textContent = '暂无只按时段切换的实图。';
      空.style.cssText = 'margin:0;color:#555;font-size:13px';
      区.appendChild(空);
    }
    仅时段.forEach(function (项) {
      const 行 = 节点('div', '时段绑定行');
      行.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #ddd';
      const 时选 = 节点('select'), 当前时段 = String(项.时段[0]);
      if (时段表.indexOf(当前时段) < 0) {
        const 旧值 = 选项(当前时段, 当前时段 + '（旧值）');
        旧值.disabled = true;
        时选.appendChild(旧值);
      }
      时段表.forEach(function (值) { 时选.appendChild(选项(值, 值)); });
      时选.value = 当前时段;
      时选.addEventListener('change', function () {
        项.时段 = [时选.value];
        重绘();
      });
      const 材选 = 节点('select');
      材选.appendChild(选项('', '（未绑定）'));
      const 候选 = 素材候选();
      const 有代号字段 = !!(项.素材 && typeof 项.素材 === 'object' && !Array.isArray(项.素材) &&
        Object.prototype.hasOwnProperty.call(项.素材, '代号'));
      const 当前码 = 有代号字段 && 项.素材.代号 !== undefined && 项.素材.代号 !== null
        ? String(项.素材.代号).trim() : '';
      候选.forEach(function (项材) {
        const 文字项 = (项材.name || '未命名背景') + '（' + 项材.code + '）';
        材选.appendChild(选项(项材.code, 文字项));
      });
      const 有候选当前 = 当前码 && 候选.some(function (项材) { return 项材.code === 当前码; });
      if (当前码 && !有候选当前) {
        const 旧码 = 选项(当前码, '现有代号：' + 当前码);
        旧码.disabled = true;
        材选.appendChild(旧码);
      }
      if (!有代号字段 && 项.素材 !== undefined && 项.素材 !== null) {
        const 保留 = 选项('__keep__', '保留现有引用（未改）');
        保留.selected = true;
        材选.appendChild(保留);
      } else {
        材选.value = 当前码 || '';
      }
      材选.addEventListener('change', function () {
        if (材选.value === '__keep__') return;
        const 码 = 材选.value.trim();
        if (项.素材 && typeof 项.素材 === 'object' && !Array.isArray(项.素材)) {
          项.素材.代号 = 码;
        } else {
          项.素材 = { 代号: 码 };
        }
        if (typeof 绑定素材 === 'function') 绑定素材(项, 码, 重绘);
      });
      const 删除 = 按钮('删除', function () {
        const 位 = 规则.indexOf(项);
        if (位 !== -1) 规则.splice(位, 1);
        重绘();
      });
      行.appendChild(标签控件('时段', 时选));
      行.appendChild(标签控件('素材', 材选));
      行.appendChild(删除);
      区.appendChild(行);
    });
    根.appendChild(区);
  }

  function 绘制(容器, 地点草稿, 绘制环境, 绑定素材) {
    容器.textContent = '';
    地点草稿 = 地点草稿 && typeof 地点草稿 === 'object' ? 地点草稿 : {};
    const 根 = 节点('div', '天气规则编辑');
    const 重绘 = function () { 绘制(容器, 地点草稿, 绘制环境, 绑定素材); };
    画时段绑定(根, 地点草稿, 重绘, 绑定素材);
    const 顶部 = 节点('div', '天气规则工具栏');
    顶部.style.cssText = 'display:flex;gap:10px;align-items:center;margin-bottom:6px';
    文字(顶部, '背景变体规则', '天气规则标题');
    顶部.appendChild(按钮('＋ 添加变体', function () {
      if (!Array.isArray(地点草稿.规则)) 地点草稿.规则 = [];
      地点草稿.规则.push({ id: 新id(地点草稿.规则), 时段: [], 天气: [], 素材: { 代号: '' }, 优先级: 0 });
      重绘();
    }));
    根.appendChild(顶部);
    const 规则 = Array.isArray(地点草稿.规则) ? 地点草稿.规则 : [];
    规则.forEach(function (项) {
      if (项 && typeof 项 === 'object') 根.appendChild(编辑行(项, 规则, 重绘, 绘制环境, 绑定素材));
    });
    if (!规则.length) 文字(根, '暂无规则，请添加变体。', '天气规则空提示');
    容器.appendChild(根);
  }

  window.绘制天气背景规则 = 绘制;
})();
