'use strict';
window.绘制节点背景绑定 = function (容器, cfg, 节点id) {
  if (节点id === null || 节点id === undefined || String(节点id).trim() === '') {
    容器.textContent = '';
    return;
  }
  const 来源表 = ['作者固定', '剧情事件', 'AI提议', '手动锁定'];
  const 地点表 = Array.isArray(cfg.地点) ? cfg.地点 : [];
  const 自动 = window.自动背景配置 || {};
  const 时段表 = Array.isArray(自动.时段表) ? 自动.时段表 : [];
  const 天气表 = Array.isArray(自动.天气表) ? 自动.天气表 : [];
  const 全部 = () => Array.isArray(cfg.绑定) ? cfg.绑定 : [];
  const 同节点 = () => 全部().filter(x => x && x.节点 === 节点id);
  const 编号 = x => typeof x === 'string' ? x : x && x.id;
  const 名称 = x => typeof x === 'string' ? x :
    (x && (x.名称 || x.名字 || x.id)) || '';
  let 当前 = 同节点()[0] || null;

  function 元素(标签, 文字) {
    const el = document.createElement(标签);
    if (文字 !== undefined) el.textContent = 文字;
    return el;
  }
  function 选项(select, 值, 文字) {
    const op = 元素('option', 文字);
    op.value = String(值);
    select.appendChild(op);
    return op;
  }
  function 行(文字, 控件) {
    const label = 元素('label', 文字 + '：');
    label.style.display = 'block';
    label.appendChild(控件);
    return label;
  }
  function 按钮(文字, 处理) {
    const b = 元素('button', 文字);
    b.type = 'button';
    b.onclick = 处理;
    return b;
  }
  function 填单选(select, 表, 原值, 空文字) {
    let 存在 = false;
    const 可空 = 空文字 !== undefined;
    if (可空) 选项(select, '', 空文字);
    表.forEach(x => {
      const id = 编号(x);
      if (id === undefined || id === null) return;
      if (String(id) === String(原值)) 存在 = true;
      选项(select, id, 名称(x) + '（' + id + '）');
    });
    if (!存在 && !(可空 &&
      (原值 === '' || 原值 === null || 原值 === undefined))) {
      const 旧值 = 选项(select, '', '保留当前值：' +
        (原值 === null || 原值 === undefined ? '未设置' : String(原值)));
      旧值.selected = true;
    } else {
      select.value = 存在 ? String(原值) : '';
    }
  }
  function 已锁(键) {
    const v = 当前.锁定;
    return v === true || !!(v && typeof v === 'object' &&
      !Array.isArray(v) && v[键] === true);
  }
  function 锁选(键) {
    const select = 元素('select');
    选项(select, '0', '未锁定');
    选项(select, '1', '已锁定');
    select.value = 已锁(键) ? '1' : '0';
    select.onchange = () => {
      const old = 当前.锁定;
      const locks = old && typeof old === 'object' && !Array.isArray(old) ? old :
        {地点: old === true, 时段: old === true, 天气: old === true};
      locks[键] = select.value === '1';
      当前.锁定 = locks;
    };
    return select;
  }
  function 重绘() {
    容器.textContent = '';
    const 绑定选 = 元素('select');
    同节点().forEach(b => 选项(绑定选, b.id, b.id + '／' + (b.来源 || '未标来源')));
    if (!当前) 选项(绑定选, '', '暂无绑定');
    else 绑定选.value = String(当前.id);
    绑定选.disabled = !当前;
    绑定选.onchange = () => {
      当前 = 同节点().find(b => String(b.id) === 绑定选.value) || null;
      重绘();
    };
    const 加 = 按钮('添加绑定', () => {
      const 首地点 = 地点表.length ? 编号(地点表[0]) : null;
      if (首地点 === null || 首地点 === undefined) return;
      let id, n = 0;
      do id = '背景绑定_' + Date.now().toString(36) + '_' + (++n);
      while (全部().some(b => b && b.id === id));
      当前 = {id, 节点: 节点id, 地点: 首地点,
        时段: '', 天气: [], 来源: '作者固定',
        锁定: {地点: false, 时段: false, 天气: false}};
      if (!Array.isArray(cfg.绑定)) cfg.绑定 = [];
      cfg.绑定.push(当前);
      重绘();
    });
    加.disabled = !地点表.length;
    const 删 = 按钮('删除绑定', () => {
      const i = 全部().indexOf(当前);
      if (i >= 0) cfg.绑定.splice(i, 1);
      当前 = 同节点()[0] || null;
      重绘();
    });
    删.disabled = !当前;
    容器.append(行('此节点的绑定', 绑定选), 加, 删);
    if (!当前) return;

    const 地点选 = 元素('select'), 时段选 = 元素('select'), 来源选 = 元素('select');
    填单选(地点选, 地点表, 当前.地点);
    填单选(时段选, 时段表, 当前.时段, '随剧情');
    填单选(来源选, 来源表, 当前.来源);
    地点选.onchange = () => { if (地点选.value) 当前.地点 = 地点选.value; };
    时段选.onchange = () => { 当前.时段 = 时段选.value; };
    来源选.onchange = () => { if (来源选.value) 当前.来源 = 来源选.value; };
    const 优先级初值 = 当前.优先级 === undefined || 当前.优先级 === null ? 0 : 当前.优先级;
    const 优先级控件 = 元素('input');
    优先级控件.type = 'number';
    优先级控件.min = '-999';
    优先级控件.max = '999';
    优先级控件.step = '1';
    let 上次优先级 = String(优先级初值);
    优先级控件.value = 上次优先级;
    优先级控件.onchange = () => {
      const 文本 = 优先级控件.value.trim();
      const 数值 = Number(文本);
      if (!/^-?\d+$/.test(文本) || !Number.isInteger(数值) || 数值 < -999 || 数值 > 999) {
        window.alert('优先级须为 -999 到 999 的整数');
        优先级控件.value = 上次优先级;
        return;
      }
      当前.优先级 = 数值;
      上次优先级 = String(数值);
      优先级控件.value = 上次优先级;
    };
    容器.append(行('优先级', 优先级控件));
    const 素材初值 = 当前.素材;
    const 有素材代号 = !!(素材初值 && typeof 素材初值 === 'object' &&
      !Array.isArray(素材初值) && typeof 素材初值.代号 === 'string');
    const 背景输入 = 元素('input');
    背景输入.type = 'text';
    背景输入.value = 有素材代号 ? 素材初值.代号 : '';
    背景输入.placeholder = '输入本工程现有图片代号';
    const 背景候选 = 元素('datalist');
    const 背景候选id = ('节点背景候选_' + 节点id + '_' + 当前.id).replace(/\s/g, '_');
    背景候选.id = 背景候选id;
    背景输入.setAttribute('list', 背景候选id);
    背景输入.onfocus = () => {
      背景候选.textContent = '';
      const 对话框 = 背景输入.closest('dialog');
      const 原始候选 = 对话框 && 对话框.dataset ? 对话框.dataset.backgroundCodes : '';
      if (!原始候选) return;
      let 候选 = [];
      try {
        const 解析 = JSON.parse(原始候选);
        if (Array.isArray(解析)) 候选 = 解析;
        else if (typeof 解析 === 'string') 候选 = [解析];
      } catch (_) {
        候选 = 原始候选.split(/[\s,，;；]+/);
      }
      const 已加入 = new Set();
      候选.forEach(x => {
        const 码 = typeof x === 'string' ? x.trim() :
          (x && typeof x.代号 === 'string' ? x.代号.trim() : '');
        if (!码 || 已加入.has(码)) return;
        已加入.add(码);
        const op = 元素('option');
        op.value = 码;
        背景候选.appendChild(op);
      });
    };
    let 上次背景代号 = 背景输入.value;
    背景输入.onchange = () => {
      const 码 = 背景输入.value.trim();
      if (!码) {
        背景输入.value = 上次背景代号;
        return;
      }
      当前.素材 = {代号: 码};
      上次背景代号 = 码;
      背景输入.value = 码;
    };
    const 背景行 = 行('本节点指定背景', 背景输入);
    背景行.appendChild(背景候选);
    if (素材初值 !== null && 素材初值 !== undefined && !有素材代号) {
      let 素材说明;
      if (typeof 素材初值 === 'string') 素材说明 = 素材初值;
      else {
        try { 素材说明 = JSON.stringify(素材初值); }
        catch (_) { 素材说明 = String(素材初值); }
      }
      背景行.appendChild(元素('small', '（保留其他素材引用：' + 素材说明 + '）'));
    }
    const 随地点取图 = 按钮('随地点取图', () => {
      当前.素材 = null;
      重绘();
    });
    容器.append(背景行, 随地点取图);
    const 背景条件容器 = 元素('div');
    容器.append(背景条件容器);
    if (typeof window.绘制背景条件 === 'function') {
      window.绘制背景条件(背景条件容器, 当前);
    }
    const 天气选 = 元素('select');
    天气选.multiple = true;
    const 已选天气 = Array.isArray(当前.天气) ? 当前.天气 : [];
    const 天气值 = new Set();
    天气表.forEach(x => {
      const id = 编号(x);
      if (id === null || id === undefined) return;
      天气值.add(String(id));
      const op = 选项(天气选, id, 名称(x) + '（' + id + '）');
      op.selected = 已选天气.some(v => String(v) === String(id));
    });
    已选天气.forEach(v => {
      const id = String(v);
      if (天气值.has(id)) return;
      天气值.add(id);
      const op = 选项(天气选, id, '保留当前值：' + id);
      op.selected = true;
    });
    天气选.size = Math.min(6, Math.max(3, 天气选.options.length));
    天气选.onchange = () => {
      当前.天气 = Array.from(天气选.selectedOptions).map(op => op.value);
    };
    容器.append(
      行('地点', 地点选), 行('锁定地点', 锁选('地点')),
      行('时段', 时段选), 行('锁定时段', 锁选('时段')),
      行('天气（可多选）', 天气选), 行('锁定天气', 锁选('天气')),
      行('来源', 来源选)
    );
  }
  重绘();
};
