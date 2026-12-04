/* 导出选项保留原下载链。宿主导入走工作台的原生角色包交付接口。 */
var 交付选择 = (function () {
  'use strict';
  var 项们 = [
    {id: 'ch-export-png', 名称: '图片卡（单张图片）', 说明: 'ElecKoi 原生单张图片角色卡：角色、前端与素材都在图里，玩家只导入这一张图片卡。'},
    {id: 'ch-export-form-json', 名称: '开场表单与状态栏 JSON', 说明: '附带开场表单和状态栏模板，保留各开场的变量版本。'},
    {id: 'ch-export-ui-template-json', 名称: '界面模板 JSON', 说明: '导出当前模式下可交付的界面模板。'},
    {id: 'ch-export-gal-suite-json', 名称: 'Galgame 面板套装 JSON', 说明: '交付整套或自行勾选的面板，保留套装名、作者和说明；可下载或复制 JSON。'},
    {id: 'ch-part-settings', 名称: '设定库与变量', 说明: '只导出设定、动态条目和变量规则。'},
    {id: 'ch-part-regex', 名称: '正则', 说明: '只导出当前卡的正则和正则库。'},
    {id: 'ch-export-battle-pack', 名称: '自定义战斗包 JSON', 说明: '下载已保存或本工程草稿中的自定义战斗包。'},
    {id: 'ch-export-world-definition', 名称: '世界定义 JSON', 说明: '下载或复制世界定义。'},
    {id: 'ch-export-battle-config', 名称: '本卡战斗配置 JSON', 说明: '仅下载当前卡战斗配置。'}
  ];
  项们.forEach(Object.freeze); Object.freeze(项们);
  var 部件项们 = 项们.filter(function (值) { return 值.id !== 'ch-export-png'; });
  var 当前 = 部件项们[0] || 项们[0];
  var 方式 = 'file';
  var 宿主 = null;
  var 接口 = '/api/delivery/eleckoi';
  var 模板类型 = 'ch-export-ui-template-json';
  var 模板们 = [];
  var 模板id = '';
  var 套件类型 = 'ch-export-gal-suite-json';
  var 套件可用 = false;
  var 套件数据 = null;
  var 套件工程 = null;
  var 套件已选 = [];
  var 套件提交中 = false;
  function 逃模板(值) {
    return String(值 == null ? '' : 值).replace(/[&<>"']/g, function (字) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[字];
    });
  }
  function 套装工程() {
    return {project: STORE.project, vault: STORE.vault};
  }
  function 同工程(甲, 乙) {
    return !!甲 && !!乙 && 甲.project === 乙.project && 甲.vault === 乙.vault;
  }
  function 当前可交付(id) {
    return !!当前 && 当前.id === id && 方式 === 'file';
  }
  function 仍同交付(id, 源) {
    return 当前可交付(id) && 同工程(源, 套装工程());
  }
  var 交付源 = Object.create(null);
  function 记交付源(id) {
    if (id === 'ch-export-world-definition' || id === 'ch-export-battle-config') 交付源[id] = 套装工程();
  }
  function 取交付数据(id) {
    try {
      if (id === 'ch-export-world-definition') {
        var 数据 = typeof 造世界页 !== 'undefined' && 造世界页 && typeof 造世界页.读 === 'function' ? 造世界页.读() : null;
        return 数据 && Array.isArray(数据.属性们) ? 数据 : null;
      }
      if (id === 'ch-export-battle-config') {
        var 模组 = typeof CARDINFO !== 'undefined' && CARDINFO ? CARDINFO.战斗模组 : null;
        if (!模组 || typeof 模组 !== 'object' || Array.isArray(模组)) return null;
        return typeof 战斗模组页 !== 'undefined' && 战斗模组页 && typeof 战斗模组页.读设置 === 'function' ? 战斗模组页.读设置() : null;
      }
    } catch (e) {}
    return null;
  }
  function 交付提示(文本) {
    var 状态 = document.getElementById('delivery-file-status');
    if (状态) { 状态.textContent = 文本 || ''; 状态.hidden = !文本; }
  }
  function 下载交付文件(数据, 文件名) {
    var 文本 = typeof 数据 === 'string' ? 数据 : JSON.stringify(数据, null, 2);
    var 地址 = URL.createObjectURL(new Blob([文本], {type: 'application/json;charset=utf-8'}));
    var 链接 = document.createElement('a'); 链接.href = 地址; 链接.download = 文件名;
    document.body.appendChild(链接); 链接.click(); 链接.remove();
    setTimeout(function () { URL.revokeObjectURL(地址); }, 0);
  }
  function 套装项() {
    return 项们.filter(function (项) { return 项.id === 套件类型; })[0];
  }
  function 有面板模板() {
    var 列表 = [];
    try {
      if (typeof 模板制作 !== 'undefined' && typeof 模板制作.交付模板列表 === 'function') {
        列表 = 模板制作.交付模板列表() || [];
      }
    } catch (e) { return false; }
    return Array.isArray(列表) && 列表.some(function (项) {
      return 项 && 项.id != null && String(项.id).indexOf('gal-panel:') === 0;
    });
  }
  function 可用项们() {
    套件可用 = 有面板模板();
    return 项们.filter(function (项) {
      return 项.id !== 套件类型 || 套件可用;
    });
  }
  function 归一套装(原) {
    var 原面板 = 原 && Array.isArray(原.面板) ? 原.面板 : [];
    var 见 = Object.create(null);
    var 面板 = [];
    原面板.forEach(function (项) {
      if (!项 || 项.id == null) return;
      var id = String(项.id);
      if (见[id]) return;
      见[id] = true;
      面板.push({id: id, 名: String(项.名 == null ? id : 项.名)});
    });
    var 选见 = Object.create(null);
    var 已选 = [];
    var 原已选 = 原 && Array.isArray(原.已选) ? 原.已选 : [];
    原已选.forEach(function (值) {
      var id = String(值);
      if (见[id] && !选见[id]) {
        选见[id] = true;
        已选.push(id);
      }
    });
    var 元 = 原 && 原.元 ? 原.元 : {};
    return {
      面板: 面板,
      已选: 已选,
      元: {
        名: String(元.名 == null ? '' : 元.名),
        作者: String(元.作者 == null ? '' : 元.作者),
        说明: String(元.说明 == null ? '' : 元.说明)
      }
    };
  }
  function 读套装() {
    套件可用 = 有面板模板();
    var 工程 = 套装工程();
    var 换工程 = !套件工程 || !同工程(套件工程, 工程);
    if (!套件可用) {
      套件数据 = null;
      套件工程 = 工程;
      套件已选 = [];
      return;
    }
    if (套件数据 && !换工程) return;
    var 原 = null;
    try {
      if (typeof GAL套件 !== 'undefined' && typeof GAL套件.交付套装数据 === 'function') {
        原 = GAL套件.交付套装数据();
      }
    } catch (e) { 原 = null; }
    套件数据 = 归一套装(原);
    套件工程 = 工程;
    套件已选 = 套件数据.已选.slice();
  }
  function 刷新套装按钮(根) {
    if (当前.id !== 套件类型) return;
    var 禁用 = 套件提交中 || !套件数据 || !套件数据.面板.length || !套件已选.length;
    var 按钮 = 根.querySelector('.delivery-part-run');
    if (按钮 && 方式 === 'file') {
      按钮.disabled = 禁用;
      按钮.textContent = '下载';
    }
    var 复制 = 根.querySelector('#ch-export-gal-suite-copy');
    if (复制) 复制.disabled = 禁用;
    Array.prototype.forEach.call(根.querySelectorAll('[data-delivery-gal-meta]'), function (输入) {
      输入.disabled = 套件提交中;
    });
  }
  function 画套件(根) {
    var 区域 = 根.querySelector('#delivery-gal-suite-fields');
    if (!区域) return;
    区域.hidden = 当前.id !== 套件类型;
    if (区域.hidden) return;
    读套装();
    var 数据 = 套件数据 || 归一套装(null);
    var 名 = 根.querySelector('#delivery-gal-suite-name');
    var 作者 = 根.querySelector('#delivery-gal-suite-author');
    var 说明 = 根.querySelector('#delivery-gal-suite-description');
    if (名) 名.value = 数据.元.名;
    if (作者) 作者.value = 数据.元.作者;
    if (说明) 说明.value = 数据.元.说明;
    var 列表 = 根.querySelector('#delivery-gal-suite-panels');
    if (列表) {
      列表.textContent = '';
      数据.面板.forEach(function (项) {
        var 标签 = document.createElement('label');
        var 输入 = document.createElement('input');
        输入.type = 'checkbox';
        输入.value = 项.id;
        输入.checked = 套件已选.indexOf(项.id) !== -1;
        输入.disabled = 套件提交中;
        输入.setAttribute('data-delivery-gal-panel', '1');
        标签.appendChild(输入);
        标签.appendChild(document.createTextNode(' ' + 项.名));
        列表.appendChild(标签);
      });
    }
    var 空提示 = 根.querySelector('#delivery-gal-suite-empty');
    if (空提示) 空提示.hidden = !!数据.面板.length;
    刷新套装按钮(根);
  }
  function 套装状态(信息) {
    var 状态 = document.getElementById('delivery-file-status');
    if (状态) {
      状态.textContent = 信息;
      状态.hidden = !信息;
    }
  }
  function 同步套装选择() {
    if (当前.id !== 套件类型) return;
    var 已选 = [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-delivery-gal-panel]'), function (输入) {
      if (输入.checked) 已选.push(输入.value);
    });
    套件已选 = 已选;
    刷新套装按钮(document);
  }
  function 同步套装元() {
    if (当前.id !== 套件类型 || !套件数据 || 套件提交中) return;
    var 工程 = 套装工程();
    if (!套件工程 || !同工程(套件工程, 工程)) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-delivery-gal-meta]'), function (输入) {
      var 键 = 输入.getAttribute('data-delivery-gal-meta');
      if (键 === '名' || 键 === '作者' || 键 === '说明') 套件数据.元[键] = String(输入.value);
    });
  }
  function 重置套装并提示(信息) {
    套件数据 = null;
    读套装();
    画套件(document);
    套装状态(信息);
  }
  async function 导出套装(按钮, 复制) {
    if (当前.id !== 套件类型 || 套件提交中) return false;
    if (!有面板模板()) {
      套件可用 = false;
      套件数据 = null;
      套件已选 = [];
      套装状态('仅当前 Galgame（非宝可梦组合）可以交付面板套装。');
      return false;
    }
    var 工程 = 套装工程();
    if (!套件数据 || !套件工程 || !同工程(套件工程, 工程)) {
      重置套装并提示('工程或仓已切换，套装选择已重置；请重新核对后再交付。');
      return false;
    }
    同步套装选择();
    同步套装元();
    var 元 = {名: 套件数据.元.名, 作者: 套件数据.元.作者, 说明: 套件数据.元.说明};
    var ids = 套件已选.slice();
    if (!ids.length) {
      套装状态('请至少勾选一块面板；不会自动改成整套。');
      return false;
    }
    var 原;
    try {
      if (typeof GAL套件 === 'undefined' || typeof GAL套件.交付套装数据 !== 'function') {
        throw new Error('missing delivery data');
      }
      原 = GAL套件.交付套装数据();
    } catch (e) {
      套装状态('读不到当前面板套装，未交付。');
      return false;
    }
    if (!同工程(工程, 套装工程()) || !同工程(套件工程, 工程)) {
      重置套装并提示('工程或仓已切换，套装选择已重置；请重新核对后再交付。');
      return false;
    }
    var 最新 = 归一套装(原);
    var 有效 = Object.create(null);
    最新.面板.forEach(function (项) { 有效[项.id] = true; });
    if (!ids.every(function (id) { return 有效[id]; })) {
      最新.元 = 元;
      套件数据 = 最新;
      套件已选 = ids.filter(function (id) { return 有效[id]; });
      画套件(document);
      套装状态('面板清单已经变化，未交付；仅保留仍存在的勾选，请重新核对。');
      return false;
    }
    最新.元 = 元;
    套件数据 = 最新;
    套件提交中 = true;
    刷新套装按钮(document);
    Array.prototype.forEach.call(document.querySelectorAll('[data-delivery-gal-panel]'), function (输入) {
      输入.disabled = true;
    });
    var 成功 = false;
    try {
      成功 = (await GAL套件.交付套装(ids, 元, 复制 ? '复制' : '文件')) === true;
    } catch (e) { 成功 = false; }
    套件提交中 = false;
    var 交付后换工程 = !同工程(工程, 套装工程());
    if (交付后换工程) {
      套件数据 = null;
      套件工程 = null;
      套件已选 = [];
    }
    画套件(document);
    套装状态(交付后换工程
      ? '交付操作已结束，但工程或仓已切换；套装选择已重置。'
      : 成功 ? (复制 ? '面板套装 JSON 已复制。' : '面板套装已下载。')
        : (复制 ? '面板套装 JSON 复制失败。' : '面板套装下载失败。'));
    return 成功;
  }
  function 读模板() {
    var 列表 = [];
    try {
      if (typeof 模板制作 !== 'undefined' && typeof 模板制作.交付模板列表 === 'function') {
        列表 = 模板制作.交付模板列表() || [];
      }
    } catch (e) { 列表 = []; }
    if (!Array.isArray(列表)) 列表 = [];
    模板们 = 列表.filter(function (项) { return 项 && 项.id != null; }).map(function (项) {
      return {id: String(项.id), 名称: String(项.名称 == null ? 项.id : 项.名称)};
    });
    if (!模板们.some(function (项) { return 项.id === 模板id; })) {
      模板id = 模板们.length ? 模板们[0].id : '';
    }
  }
  function 画模板(根) {
    var 区域 = 根.querySelector('#delivery-template-fields');
    if (!区域) return;
    区域.hidden = 当前.id !== 模板类型;
    if (区域.hidden) return;
    读模板();
    var 选择器 = 根.querySelector('#delivery-template');
    if (选择器) {
      选择器.textContent = '';
      模板们.forEach(function (项) {
        var 选项 = document.createElement('option');
        选项.value = 项.id;
        选项.textContent = 项.名称;
        选项.selected = 项.id === 模板id;
        选择器.appendChild(选项);
      });
      选择器.disabled = !模板们.length;
      选择器.onchange = function () { 模板id = 选择器.value; };
    }
    var 空提示 = 根.querySelector('#delivery-template-empty');
    if (空提示) 空提示.hidden = !!模板们.length;
    var 按钮 = 根.querySelector('.delivery-part-run');
    if (按钮 && 方式 === 'file') 按钮.disabled = !模板们.length;
  }
  function 更新方式按钮() {
    var 文件 = document.querySelector('[data-delivery-method="file"]');
    if (文件) {
      文件.classList.toggle('on', 方式 === 'file');
      文件.setAttribute('aria-pressed', 方式 === 'file' ? 'true' : 'false');
    }
    var 宿主 = document.querySelector('[data-delivery-method="host"]');
    if (宿主) {
      宿主.classList.toggle('on', 方式 === 'host');
      宿主.setAttribute('aria-pressed', 方式 === 'host' ? 'true' : 'false');
    }
  }
  function 卡格式() {
    try { if (typeof opPokemonModule === 'function' && opPokemonModule()) return 'pokemon'; } catch (e) {}
    try { if (typeof 是GAL卡 === 'function' && 是GAL卡()) return 'galgame'; } catch (e) {}
    return 'normal';
  }
  function 格式名(格) {
    return 格 === 'pokemon' ? '宝可梦' : 格 === 'galgame' ? 'Galgame' : '普通卡';
  }
  function 交付制作计划() {
    try {
      if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.当前计划 === 'function') return 制作区.当前计划();
    } catch (e) {}
    return null;
  }
  function 交付条目们() {
    try { if (typeof CARD !== 'undefined' && CARD && Array.isArray(CARD.entries)) return CARD.entries; } catch (e) {}
    return [];
  }
  function 交付媒体清单() {
    try { if (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单) return 媒体库.清单; } catch (e) {}
    return null;
  }
  function 交付导图() {
    try { if (typeof STORY !== 'undefined' && STORY && STORY.图) return STORY.图; } catch (e) {}
    return null;
  }
  function 交付节点视频() {
    var 出 = { 共: 0, 问题: 0 };
    try {
      if (typeof 节点视频 !== 'undefined' && 节点视频 && typeof 节点视频.前端数据 === 'function') {
        var 列 = 节点视频.前端数据(交付导图());
        出.共 = Array.isArray(列) ? 列.length : 0;
      }
    } catch (e) {}
    try {
      if (typeof 节点视频 !== 'undefined' && 节点视频 && typeof 节点视频.体检项 === 'function') {
        var 检 = 节点视频.体检项(交付导图(), 交付媒体清单());
        出.问题 = Array.isArray(检) ? 检.length : 0;
      }
    } catch (e) {}
    return 出;
  }
  function 交付首胜OP() {
    var 模 = null;
    try { if (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.战斗模组) 模 = CARDINFO.战斗模组; } catch (e) {}
    if (!模 || typeof 模 !== 'object' || Array.isArray(模) || 模.启用 === false) return null;
    var 模式 = 模.模式 == null ? '' : String(模.模式).trim();
    if (模式 !== 'pokemon' && 模式 !== '宝可梦') return null;
    var op = 模.首胜OP;
    if (!op || typeof op !== 'object' || Array.isArray(op)) return { 配置: false };
    return { 配置: true, 启用: op.启用 === undefined ? true : !!op.启用, 地址: String(op.嵌入地址 == null ? '' : op.嵌入地址).trim() };
  }
  function 交付摘要HTML() {
    var 格 = 卡格式();
    var 计划 = 格 === 'pokemon' ? null : 交付制作计划();
    var 条目们 = 交付条目们();
    var 节点 = 格 === 'pokemon' ? { 共: 0, 问题: 0 } : 交付节点视频();
    var op = 交付首胜OP();
    var 摘要 = [];
    var 风险 = [];

    if (格 === 'pokemon') {
      var 前端模板 = '';
      try { 前端模板 = String((typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.战斗模组 && CARDINFO.战斗模组.前端模板) || ''); } catch (e) {}
      摘要.push({ 名: '模板', 值: 前端模板 ? ('宝可梦整套 · ' + 前端模板) : '宝可梦专用整套（默认）' });
    } else if (计划 && 计划.模板) {
      摘要.push({ 名: '模板', 值: String(计划.模板名 || 计划.模板) });
      if (计划.卡型 && 计划.卡型 !== 格) {
        风险.push({ 级: 'bad', 话: '模板与当前卡型不一致', 影响: '玩家导入后界面可能空白或错位', 步骤: '第5步 界面与素材 · 切回对应卡型再套模板' });
      }
    } else if (计划) {
      摘要.push({ 名: '模板', 值: '未选制作模板' });
      风险.push({ 级: 'bad', 话: '还没选制作模板', 影响: '玩家导入后没有正文或状态栏界面', 步骤: '第5步 界面与素材 · 模板制作' });
    } else {
      摘要.push({ 名: '模板', 值: '制作模板未读出' });
    }

    if (格 !== 'pokemon' && 计划 && 计划.媒体读出) {
      var 文件型 = Array.isArray(计划.前端) ? 计划.前端.length : 0;
      var 链接型 = Array.isArray(计划.正则) ? 计划.正则.length : 0;
      var 未进卡 = Array.isArray(计划.不生成) ? 计划.不生成.length : 0;
      摘要.push({ 名: '素材', 值: '文件型 ' + 文件型 + ' · 链接型 ' + 链接型 + ' · 未进卡 ' + 未进卡 });
      if (链接型) 风险.push({ 级: 'mid', 话: '有 ' + 链接型 + ' 条链接型素材不随包', 影响: '玩家离线或链接失效时头像、CG、背景空位', 步骤: '第5步 界面与素材 · 媒体库改用本机文件' });
      if (未进卡) 风险.push({ 级: 'mid', 话: '有 ' + 未进卡 + ' 条素材未进卡', 影响: '这些图片或音频不会出现在玩家侧', 步骤: '第5步 界面与素材 · 插入素材绑定触发点' });
    } else {
      var 统 = { 立绘: 0, CG: 0 };
      try {
        if (typeof 出卡自检 !== 'undefined' && 出卡自检 && typeof 出卡自检.取数据 === 'function' && typeof 出卡自检.扫描 === 'function') {
          var 数 = 出卡自检.取数据();
          var 果 = 出卡自检.扫描(数.词条们, 数.素材们, { 可查绑定: 数.可查绑定 !== false });
          if (果 && 果.统计) 统 = 果.统计;
        }
      } catch (e) {}
      摘要.push({ 名: '素材', 值: '立绘 ' + (统.立绘 || 0) + ' · CG ' + (统.CG || 0) });
    }

    if (格 === 'pokemon') {
      if (!op || !op.配置) {
        摘要.push({ 名: 'OP', 值: '首胜 OP 未配置（可选）' });
      } else if (!op.启用) {
        摘要.push({ 名: 'OP', 值: '首胜 OP 已关闭' });
      } else if (!op.地址) {
        摘要.push({ 名: 'OP', 值: '首胜 OP 已启用 · 未选地址' });
        风险.push({ 级: 'bad', 话: '首胜 OP 已启用但未选地址', 影响: '玩家首次战斗胜利后不会播放 OP', 步骤: '第4步 剧情与开场 · 事件预设「首胜」' });
      } else if (/^asset:\/\//i.test(op.地址)) {
        摘要.push({ 名: 'OP', 值: '首胜 OP 已配置 · 随包' });
      } else {
        摘要.push({ 名: 'OP', 值: '首胜 OP 已配置 · 外链' });
        风险.push({ 级: 'mid', 话: '首胜 OP 是外链，不随包', 影响: '玩家离线或链接失效时首胜看不到视频', 步骤: '第4步 剧情与开场 · 事件预设「首胜」' });
      }
    } else {
      if (节点.问题) 风险.push({ 级: 'mid', 话: '有 ' + 节点.问题 + ' 段事件视频引用待修', 影响: '进入对应节点时可能不播或黑屏', 步骤: '第4步 剧情与开场 · 导图「事件视频」' });
      摘要.push({ 名: 'OP', 值: 节点.共 ? (节点.共 + ' 段事件视频') : '无事件视频（可选）' });
    }

    var 阻断 = '';
    try { 阻断 = 保存阻断(); } catch (e) { 阻断 = ''; }
    if (阻断) 风险.push({ 级: 'bad', 话: 阻断, 影响: '玩家拿到的是上一份已保存版本，最新改动不会进卡', 步骤: '按提示回到对应步骤保存或应用' });

    var 有正文 = false, 可数 = 0;
    for (var i = 0; i < 条目们.length; i++) {
      var 条 = 条目们[i];
      if (!条 || 条.enabled === false) continue;
      可数++;
      if (String(条.body == null ? '' : 条.body).trim() || String(条.digest == null ? '' : 条.digest).trim()) { 有正文 = true; break; }
    }
    if (!有正文) {
      风险.push({ 级: 'bad', 话: 可数 ? ('有 ' + 可数 + ' 条条目但正文都为空') : '还没有可进卡的正文', 影响: '玩家导入后点开角色看不到设定或剧情内容', 步骤: '第2步 人物与世界 · 词条正文' });
    }

    var h = '<section class="ccs delivery-risk" id="delivery-risk-summary" aria-label="交付摘要与风险">';
    h += '<div class="ccs-h"><b>交付摘要 · ' + 逃模板(格式名(格)) + '</b>' +
      '<span class="ccs-sub">按当前已保存配置静态核对，不代替真实导出或试玩</span></div>';
    h += '<div style="display:flex;flex-direction:column;gap:4px;margin:8px 0 8px">';
    摘要.forEach(function (行) {
      h += '<div><b>' + 逃模板(行.名) + '：</b>' + 逃模板(行.值) + '</div>';
    });
    h += '</div>';
    if (!风险.length) {
      h += '<div class="ccs-ok">✓ 没有发现交付阻断</div>';
    } else {
      风险.forEach(function (项) {
        var 坏 = 项.级 === 'bad';
        h += '<div class="ccs-row" title="' + 逃模板(项.影响 + ' · 处理：' + 项.步骤) + '">' +
          '<span class="ccs-ico ' + (坏 ? 'bad' : 'mid') + '">' + (坏 ? '✕' : '△') + '</span>' +
          '<span class="ccs-txt">' + 逃模板(项.话) +
            '<span style="opacity:.75">　影响：' + 逃模板(项.影响) + '</span></span>' +
          '<span style="flex:none;font-size:var(--fs-xs);color:var(--mut,#888)">处理：' + 逃模板(项.步骤) + '</span>' +
          '</div>';
      });
    }
    h += '</section>';
    return h;
  }
  function 画() {
    var 可选项 = 可用项们().filter(function (项) { return 项.id !== 'ch-export-png'; });
    if (可选项.length && 可选项.indexOf(当前) === -1) 当前 = 可选项[0];
    if (当前.id === 模板类型) 读模板();
    if (当前.id === 套件类型) 读套装();
    记交付源(当前.id);
    var 宿主显示 = 方式 === 'host';
    var 内测数 = typeof opPokemonModule === 'function' && opPokemonModule() && typeof OPENINGS !== 'undefined'
      ? OPENINGS.items.filter(function (o) { return o.pokemon?.公开 === false; }).length : 0;
    return '<section class="maker-delivery-exports" aria-label="交付输出"><div class="bigrow delivery-methods" role="group" aria-label="选择交付方式">' +
      '<button type="button" class="big-choice' + (方式 === 'file' ? ' on' : '') + '" data-delivery-method="file" aria-pressed="' + (方式 === 'file' ? 'true' : 'false') + '">' +
      '<b>玩家图片卡</b></button>' +
      '<button type="button" class="big-choice' + (方式 === 'host' ? ' on' : '') + '" data-delivery-method="host" aria-pressed="' + (方式 === 'host' ? 'true' : 'false') + '">' +
      '<b>导入 ElecKoi 试玩</b></button>' +
      '</div>' +
      交付摘要HTML() +
      '<div class="delivery-controls">' +
      '<div id="delivery-file-fields"' + (宿主显示 ? ' hidden' : '') + '><button type="button" class="rsave phead-deliver" data-delivery-action id="ch-export-png">导出玩家图片卡</button>' +
      '<p class="tpl-note">输出一张 PNG，包含角色、前端和随包素材。</p>' +
      (内测数 ? '<p class="tpl-note">图片卡只包含公开开场。' + 内测数 + ' 条开场仅在本机试玩中可用。</p>' : '') +
      '</div>' +
      '<div class="delivery-host"' + (宿主显示 ? '' : ' hidden') + '><p id="delivery-host-target"></p>' +
      '<select id="delivery-host-action" aria-label="ElecKoi 交付操作" hidden>' +
      '<option value="check">查看绑定角色</option><option value="update">更新绑定的角色</option>' +
      '<option value="copy">另建试玩副本</option><option value="rebind" hidden>重新绑定并导入（新角色）</option></select>' +
      '<p id="delivery-host-status" role="status" aria-live="polite"></p>' +
      '<p id="delivery-update-preview" aria-live="polite" hidden></p>' +
      '<button type="button" class="rsave phead-deliver" data-delivery-action id="delivery-host-run" disabled>导入并配置</button> ' +
      '<button type="button" id="delivery-host-select" class="rbtn ghost" hidden>在 ElecKoi 选中角色</button> ' +
      '<button type="button" id="delivery-author-return" class="rbtn ghost" hidden>返回编辑</button></div>' +
      '<details class="delivery-part" id="delivery-part"' + (宿主显示 ? ' hidden' : '') + '>' +
      '<summary>导出部分内容（设定库、正则、变量、战斗包等）</summary>' +
      '<p class="pcard-sub">可复用的工程片段，供跨工程搬运或复用；这些不是玩家整卡，也不是工程备份。选择只改变选择，点“导出”才写出文件。</p>' +
      '<label for="delivery-kind">导出部分内容</label> ' +
      '<select id="delivery-kind">' + 可选项.map(function (项) {
        return '<option value="' + 项.id + '"' + (项 === 当前 ? ' selected' : '') + '>' + 项.名称 + '</option>';
      }).join('') + '</select><p id="delivery-description">' + 当前.说明 + '</p>' +
      '<div id="delivery-template-fields"' + (当前.id === 模板类型 ? '' : ' hidden') + '>' +
      '<label for="delivery-template">界面模板</label> ' +
      '<select id="delivery-template"' + (模板们.length ? '' : ' disabled') + '>' +
      模板们.map(function (项) {
        return '<option value="' + 逃模板(项.id) + '"' + (项.id === 模板id ? ' selected' : '') + '>' +
          逃模板(项.名称) + '</option>';
      }).join('') + '</select>' +
      '<p id="delivery-template-empty" role="status"' + (模板们.length ? ' hidden' : '') + '>当前模式没有可导出的界面模板。</p></div>' +
      '<div id="delivery-gal-suite-fields"' + (当前.id === 套件类型 ? '' : ' hidden') + '>' +
      '<p><label for="delivery-gal-suite-name">套装名</label> <input type="text" id="delivery-gal-suite-name" data-delivery-gal-meta="名" value="' + 逃模板(套件数据 ? 套件数据.元.名 : '') + '"' + (套件提交中 ? ' disabled' : '') + '></p>' +
      '<p><label for="delivery-gal-suite-author">作者</label> <input type="text" id="delivery-gal-suite-author" data-delivery-gal-meta="作者" value="' + 逃模板(套件数据 ? 套件数据.元.作者 : '') + '"' + (套件提交中 ? ' disabled' : '') + '></p>' +
      '<p><label for="delivery-gal-suite-description">说明</label> <textarea id="delivery-gal-suite-description" data-delivery-gal-meta="说明" rows="3"' + (套件提交中 ? ' disabled' : '') + '>' + 逃模板(套件数据 ? 套件数据.元.说明 : '') + '</textarea></p>' +
      '<fieldset><legend>交付面板（可只勾选部分）</legend>' +
      '<div id="delivery-gal-suite-panels">' +
      (套件数据 ? 套件数据.面板.map(function (项) {
        return '<label><input type="checkbox" data-delivery-gal-panel="1" value="' + 逃模板(项.id) + '"' +
          (套件已选.indexOf(项.id) !== -1 ? ' checked' : '') + (套件提交中 ? ' disabled' : '') + '> ' +
          逃模板(项.名) + '</label>';
      }).join('') : '') + '</div></fieldset>' +
      '<p id="delivery-gal-suite-empty" role="status"' + (套件数据 && 套件数据.面板.length ? ' hidden' : '') + '>没有可交付的 Galgame 面板。</p>' +
      '<button type="button" id="ch-export-gal-suite-copy" class="rbtn ghost"' +
      (套件提交中 || !套件数据 || !套件数据.面板.length || !套件已选.length ? ' disabled' : '') + '>复制 JSON</button></div>' +
      '<div id="delivery-battle-pack-fields"' + (当前.id === 'ch-export-battle-pack' ? '' : ' hidden') + '>' +
      '<label for="delivery-battle-pack">自定义战斗包</label> ' +
      (当前.id === 'ch-export-battle-pack' ? 战斗包选择器HTML() : '<select id="delivery-battle-pack" disabled></select> ') + '</div>' +
      '<div id="delivery-world-definition-fields"' + (当前.id === 'ch-export-world-definition' ? '' : ' hidden') + '><button type="button" id="ch-export-world-definition-copy" class="rbtn ghost">复制世界定义</button></div>' +
      '<button type="button" class="rsave delivery-part-run" data-delivery-action id="' + 当前.id + '"' +
      (当前.id === 模板类型 && !模板们.length ? ' disabled' : '') +
      (当前.id === 套件类型 && (套件提交中 || !套件数据 || !套件数据.面板.length || !套件已选.length) ? ' disabled' : '') +
      (当前.id === 'ch-export-battle-pack' && !战斗包可导出 ? ' disabled' : '') +
      '>' + (当前.id === 套件类型 ? '下载' : '导出') + '</button>' +
      '</details>' +
      '<p id="delivery-file-status" role="status" hidden></p>' +
      '</div></section>';
  }
  function 选择(id, 根) {
    var 项 = 项们.filter(function (值) { return 值.id === id; })[0];
    if (!项 || 项.id === 'ch-export-png' || (id === 套件类型 && !有面板模板())) return false;
    当前 = 项;
    记交付源(当前.id);
    var 按钮 = 根.querySelector('.delivery-part-run');
    var 说明 = 根.querySelector('#delivery-description');
    if (按钮) {
      按钮.disabled = false;
      按钮.id = 当前.id;
      按钮.textContent = 当前.id === 套件类型 ? '下载' : '导出';
    }
    if (说明) 说明.textContent = 当前.说明;
    更新方式按钮();
    画模板(根);
    画套件(根);
    var 状态 = 根.querySelector('#delivery-file-status');
    if (状态) { 状态.textContent = ''; 状态.hidden = true; }
    画战斗包(根);
    var 世界 = 根.querySelector('#delivery-world-definition-fields');
    if (世界) 世界.hidden = 方式 !== 'file' || 当前.id !== 'ch-export-world-definition';
    return true;
  }

  function 选择方式(value) {
    if (!['file', 'host'].includes(value)) return;
    var state = 取状态();
    if (state.提交中 || state.定位中) return;
    方式 = value;
    更新方式按钮();
    var 文件区 = document.getElementById('delivery-file-fields');
    var 部分区 = document.getElementById('delivery-part');
    var 宿区 = document.querySelector('.delivery-host');
    if (文件区) 文件区.hidden = value === 'host';
    if (部分区) 部分区.hidden = value === 'host';
    if (宿区) 宿区.hidden = value !== 'host';
    if (value === 'file') {
      var 状态 = document.getElementById('delivery-file-status');
      if (状态) { 状态.textContent = ''; 状态.hidden = true; }
    }
    画宿主(state);
    if (value === 'host') 同步宿主(true);
  }
  function 取状态() {
    if (!宿主 || 宿主.project !== STORE.project || 宿主.vault !== STORE.vault || 宿主.live !== STORE.live) {
      宿主 = {project: STORE.project, vault: STORE.vault, live: STORE.live, available: false, receipt: null};
    }
    return 宿主;
  }

  function 仍同工程(state) { return state === 取状态(); }
  function 返回目标() {
    try {
      if (typeof 制作工作台接线 === 'undefined' || !制作工作台接线 ||
          typeof 制作工作台接线.返回目标 !== 'function') return null;
      return 制作工作台接线.返回目标();
    } catch (e) { return null; }
  }
  function 返回编辑() {
    var state = 取状态();
    if (state.读取中 || state.提交中 || state.定位中) return false;
    var 目标 = 返回目标();
    if (!目标 || 目标.步骤 === 'delivery') {
      state.提示 = '没有可返回的编辑步骤，请用顶部步骤导航。';
      画宿主(state);
      return false;
    }
    if (目标.工程 !== state.project) {
      state.提示 = '当前工程已变化，不能返回旧工程的编辑步骤。';
      画宿主(state);
      return false;
    }
    var 成 = false;
    try {
      成 = typeof 制作工作台接线 !== 'undefined' && 制作工作台接线 &&
        typeof 制作工作台接线.返回编辑 === 'function' && 制作工作台接线.返回编辑() !== false;
    } catch (e) { 成 = false; }
    if (!成) {
      state.提示 = '暂时无法返回编辑步骤，请用顶部步骤导航。';
      画宿主(state);
    }
    return 成;
  }
  function 画宿主(state) {
    var locate = document.getElementById('delivery-host-select');
    var button = document.getElementById('delivery-host-run');
    var status = document.getElementById('delivery-host-status');
    var choice = document.getElementById('delivery-host-action');
    var preview = document.getElementById('delivery-update-preview');
    if (!仍同工程(state)) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-delivery-method]'), function (按钮) {
      按钮.disabled = !!(state.提交中 || state.定位中);
    });
    if (locate) locate.hidden = true;
    if (!button || !status || 方式 !== 'host') return;
    var 副本 = state.action === 'copy' && (state.copyAvailable || state.copy?.receipt);
    var receipt = (副本 ? state.copy?.receipt : state.receipt) || {};
    var 配置 = 副本 ? state.copy?.verification : state.verification;
    var 已有回执 = ['verified', 'committed', 'pending', 'uncertain'].indexOf(receipt.status) >= 0;
    var 旧副本已核对 = !!(副本 && receipt.status === 'verified' && state.sourceVersion &&
      state.copy?.version && state.copy.version !== state.sourceVersion);
    var 查看 = 已有回执 || state.待核对 || state.active || state.读取失败;
    var 等待宿主回执 = !副本 && receipt.status === 'pending';
    var 目录待核对 = !副本 && receipt.status === 'committed';
    var 结果未确认 = !副本 && receipt.status === 'uncertain';
    var 重连 = state.live && state.已读取 && !state.available && !查看;
    var 能更新 = !!(state.updateAvailable && state.receipt?.characterId);
    var 更新 = 能更新 && state.action === 'update';
    var 重绑 = !!state.rebindAvailable && state.action === 'rebind';
    var plan = 更新 ? state.updatePlan : null;
    if (choice) {
      choice.hidden = !(能更新 || state.copyAvailable || state.copy?.receipt || state.rebindAvailable);
      choice.querySelector('option[value="update"]').hidden = !能更新;
      choice.querySelector('option[value="copy"]').hidden = !(state.copyAvailable || state.copy?.receipt);
      choice.querySelector('option[value="rebind"]').hidden = !state.rebindAvailable;
      choice.value = 副本 ? 'copy' : 更新 ? 'update' : 重绑 ? 'rebind' : 'check';
      choice.disabled = !!(state.读取中 || state.提交中 || state.定位中);
    }
    button.textContent = state.提交中 ? (更新 ? '正在处理更新…' : '正在处理交付…') :
      (副本 ? (state.待核对 ? '核对副本结果' :
        (旧副本已核对 ? '另建试玩副本' : (已有回执 ? '核对副本结果' : '另建试玩副本'))) :
        重绑 ? '重新绑定并导入' :
        更新 ? (plan?.canApply ? '确认更新' : '预览更新') :
        (查看 ? (等待宿主回执 ? '等待宿主确认后查看' : 目录待核对 ? '核对宿主角色目录' :
          结果未确认 ? '核对导入结果' : '查看导入结果') :
          (重连 ? '重新连接 ElecKoi' : '导入并配置')));
    button.classList.toggle('ghost', !!(!更新 && !副本 && !重绑 && (查看 || 重连)));
    button.disabled = !!(state.读取中 || state.提交中 || state.定位中 || !state.live ||
      (!state.available && !查看 && !重连 && !(副本 && 已有回执)));
    var target = document.getElementById('delivery-host-target');
    if (target) target.textContent = state.available ? '已连接本机 ElecKoi' + (state.targetName ? ' · ' + state.targetName : '') : '';
    if (locate) {
      locate.hidden = !(state.selectAvailable && !旧副本已核对 && 配置?.status === 'confirmed' &&
        receipt.characterId && (副本 || state.sameSource !== false));
      locate.disabled = !!(state.读取中 || state.提交中 || state.定位中);
    }
    var 回退 = document.getElementById('delivery-author-return');
    if (回退) {
      var 回退候选 = (receipt.status === 'verified' &&
        配置?.status === 'confirmed' && receipt.characterId && !旧副本已核对) ? 返回目标() : null;
      var 回退目标 = (回退候选 && 回退候选.工程 === state.project) ? 回退候选 : null;
      回退.hidden = !回退目标;
      回退.disabled = !!(state.读取中 || state.提交中 || state.定位中 || !state.live);
      回退.textContent = 回退目标 ? ('返回第' + 回退目标.序号 + '步 · ' + 回退目标.名称) : '返回编辑';
      if (回退目标) 回退.setAttribute('data-return-step', 回退目标.步骤);
      else 回退.removeAttribute('data-return-step');
    }
    if (preview) {
      preview.hidden = !plan;
      var details = [];
      if (plan?.changes.length) details.push('将更新：' + plan.changes.join('、'));
      if (plan?.confirmed.length) details.push('已在原角色中核实：' + plan.confirmed.join('、'));
      if (plan?.preserved.length) details.push('保留宿主修改：' + plan.preserved.join('、'));
      if (plan?.conflicts.length) details.push('双方均有修改：' + plan.conflicts.join('、'));
      if (plan?.unavailable.length) details.push('此连接暂不支持更新：' + plan.unavailable.join('、'));
      if(plan?.changes?.includes('变量配置')) details.push('已有聊天仍沿用原变量版本。如需使用新版，请在原会话的变量面板「当前使用」中选择同一开场的新版。');
      if (plan?.notices?.length) details.push(...plan.notices);
      if (plan) details.unshift('绑定角色：' + state.updateRole);
      if (plan && details.length === 1) details.push('没有需要更新的配置');
      preview.textContent = details.join('。');
    }
    var 话 = '';
    if (!state.live) 话 = '请在 ElecKoi 中打开工作台后使用。';
    else if (state.定位中) 话 = '正在让 ElecKoi 选中已核对的角色。';
    else if (state.提交中) 话 = 更新 ? '正在核对工程与绑定角色。' : '正在生成或核对 ElecKoi 交付结果。';
    else if (state.读取中) 话 = '正在读取导入状态…';
    else if (state.提示) 话 = state.提示;
    else if (state.action === 'rebind' && state.rebindAvailable) 话 = '将新建角色「' + (receipt.name || receipt.characterId || '作品同名角色') + '」并绑定当前工程；原角色和玩家聊天不改。';
    else if (state.rebindAvailable) 话 = '原绑定角色已不在当前宿主目录；可选「重新绑定并导入」新建角色，原角色和玩家聊天不改。';
    else if (receipt.status === 'verified') {
      配置 = 配置 || {};
      var 角色名 = (副本 ? '试玩副本「' : '「') + (receipt.name || receipt.characterId) + '」';
      if (配置.status === 'confirmed') 话 = 角色名 + '已导入，设置已核对一致。';
      else if (配置.status === 'mismatch') 话 = 角色名 + '已导入。以下设置与作品不同：' + 配置.differences.join('、') + '。请核对后再试玩。';
      else 话 = 角色名 + '已导入，但设置尚未核对完成。请稍后重新查看。' + (配置.error || '');
      if (!副本 && state.sameSource === false) 话 += ' 当前作品在导入后有改动。';
      if (receipt.warnings && receipt.warnings.length) 话 += ' ' + receipt.warnings.join('；');
    } else if (receipt.status === 'committed') {
      话 = '宿主已接收角色编号，等待核对角色目录；核实前还没有玩家入口。' + (receipt.error || '');
    } else if (receipt.status === 'pending') {
      话 = '导入请求已发出，正在等待宿主回执；确认前还没有玩家入口。';
    } else if (state.active) 话 = '导入正在处理中。';
    else if (receipt.status === 'uncertain') {
      话 = '宿主未返回可核实的导入编号，暂不能视为导入成功；没有玩家入口。' + (receipt.error || '可重新核对导入结果。');
    } else if (已有回执) 话 = '有一次导入待核对。' + (receipt.error || '可重新查看导入结果。');
    else if (state.待核对) 话 = '导入结果尚未确认，暂不能视为导入成功；没有玩家入口。' + (receipt.error || '可重新核对导入结果。');
    else if (receipt.error) 话 = receipt.error;
    else if (副本) 话 = '用当前已保存版本建立独立的试玩角色，保留原角色绑定。';
    else if (state.available) 话 = '将当前已保存的角色卡、前端和素材导入本机 ElecKoi。';
    else 话 = '当前工作台未连接 ElecKoi 角色导入服务。';
    status.textContent = 话;
  }

  async function 请求(method, state, action, token, 参数) {
    var init = {method: method, cache: 'no-store'};
    if (method === 'POST') {
      init.headers = {'content-type': 'application/json'};
      init.body = JSON.stringify({ project: state.project, vault: state.vault, action:action, token:token, ...参数 });
    }
    var path = 接口;
    if (卡格式() === 'galgame' && typeof GAL套件 !== 'undefined' && typeof GAL套件.布局参数 === 'function') {
      try {
        var 布局 = GAL套件.布局参数();
        if (布局) {
          path += '?' + new URLSearchParams({ expectedProject: state.project, expectedVault: state.vault, 布局: 布局 });
        }
      } catch (error) {
        // 这次没有提交，显示本地布局错误而不是提示交付结果未知。
        error.serverReply = true;
        throw error;
      }
    }
    var response = await fetch(path, init);
    var data = await response.json();
    if (!response.ok || data.ok !== true) {
      var error = new Error(data.error || '无法连接工作台');
      error.serverReply = true;
      throw error;
    }
    if (data.project !== state.project || data.vault !== state.vault) throw new Error('工作台已切换工程');
    return data;
  }

  async function 同步宿主(重读) {
    var state = 取状态();
    if (!state.live || state.读取中 || state.提交中 || (state.已读取 && !重读)) { 画宿主(state); return; }
    state.读取中 = true; state.提示 = '';
    画宿主(state);
    try {
      var data = await 请求('GET', state);
      if (!仍同工程(state)) return;
      state.available = data.available === true;
      state.receipt = data.receipt;
      state.verification = data.verification;
      state.targetName = data.targetName;
      state.selectAvailable = data.selectAvailable === true;
      state.copyAvailable = data.copyAvailable === true;
      state.rebindAvailable = data.rebindAvailable === true;
      state.copy = data.copy;
      state.updateAvailable = data.updateAvailable;
      state.sameSource = data.sameSource;
      state.sourceVersion = data.version;
      state.active = data.active;
      state.读取失败 = false;
      state.待核对 = false;
      state.已读取 = true;
    } catch (error) {
      state.读取失败 = true;
      state.提示 = error.message || '无法读取导入状态';
    } finally { state.读取中 = false; 画宿主(state); }
  }

  async function 执行宿主() {
    var state = 取状态();
    if (state.提交中 || state.读取中 || state.定位中 || !state.live) return;
    if (state.action === 'update' && state.updateAvailable && state.receipt?.characterId) return 更新宿主(state);
    if (state.action === 'copy' && (state.copyAvailable || state.copy?.receipt)) return 执行副本(state);
    if (state.action === 'rebind' && state.rebindAvailable) return 执行重绑(state);
    if (state.读取失败 || state.待核对 || state.active ||
        (state.receipt && ['verified', 'committed', 'pending', 'uncertain'].indexOf(state.receipt.status) >= 0)) {
      return 同步宿主(true);
    }
    if (!state.available) return 同步宿主(true);
    state.提示 = 保存阻断();
    if (!state.提示) {
      state.提示 = '';
      state.提交中 = true;
      画宿主(state);
      try {
        var result = await 请求('POST', state);
        if (!仍同工程(state)) return;
        state.receipt = result.receipt;
        state.verification = result.verification;
        state.updateAvailable = result.updateAvailable;
        state.copyAvailable = result.copyAvailable === true;
      } catch (error) {
        state.提示 = error.serverReply ? error.message : '导入请求中断。请先查看导入结果。';
        state.待核对 = !error.serverReply;
      } finally { state.提交中 = false; }
    }
    画宿主(state);
  }
  function 保存阻断() {
    if (typeof opOpeningDeliveryBlockReason === 'function') {
      var 开场交付阻断 = opOpeningDeliveryBlockReason(true);
      if (开场交付阻断) return 开场交付阻断;
    }
    if (typeof 角色素材库页 !== 'undefined' && 角色素材库页.保存中()) return '角色素材正在保存，请稍候再交付。';
    if (typeof 脚本库页 !== 'undefined' && 脚本库页.未保存()) return '请先回到脚本库完成保存，再交付。';
    if (typeof 待应用 !== 'undefined' && 待应用.数量()) return '还有修改待应用。请回到对应步骤应用后再交付。';
    if (STORE.status === 'error' || (typeof STORY !== 'undefined' && STORY.存失败)) return '有修改保存失败。请保存成功后再交付。';
    if (STORE.保存请求数 || STORE.status === 'saving' || Object.keys(STORE.pending || {}).length ||
        (typeof STORY !== 'undefined' && (STORY.存点 || STORY.存中))) return '修改正在保存，请稍候再交付。';
    var 章缺 = (typeof 每章支线缺章节 === 'function') ? 每章支线缺章节() : null;
    if (章缺) return 章缺.话;
    return '';
  }

  async function 执行重绑(state) {
    state.提示 = 保存阻断();
    if (state.提示) { 画宿主(state); return; }
    state.提交中 = true;
    画宿主(state);
    try {
      var result = await 请求('POST', state, 'rebind');
      if (!仍同工程(state)) return;
      state.receipt = result.receipt;
      state.verification = result.verification;
      state.updateAvailable = result.updateAvailable;
      state.copyAvailable = result.copyAvailable === true;
      state.rebindAvailable = false;
      state.action = 'check';
      state.提示 = '已重新绑定并导入角色「' + (state.receipt?.name || state.receipt?.characterId || '') + '」；原角色和玩家聊天未改。';
    } catch (error) {
      state.提示 = error.serverReply ? error.message : '重新绑定请求中断。请先查看导入结果。';
      state.待核对 = !error.serverReply;
    } finally { state.提交中 = false; }
    画宿主(state);
  }

  async function 执行副本(state) {
    var version = state.copy?.version;
    if (version && state.sourceVersion && version !== state.sourceVersion &&
        state.copy?.receipt?.status === 'verified') version = null;
    if (!version && (state.待核对 || state.读取失败 || state.active || !state.available)) return 同步宿主(true);
    state.提示 = version ? '' : 保存阻断();
    if (state.提示) { 画宿主(state); return; }
    state.提交中 = true;
    state.待核对 = false;
    var 需重读 = false;
    画宿主(state);
    try {
      var result = await 请求('POST', state, version ? 'check-copy' : 'copy', undefined, {copyVersion:version});
      if (!仍同工程(state)) return;
      if (result.version && state.sourceVersion && result.version !== state.sourceVersion) {
        state.提示 = '当前工程已变化，请重新读取交付状态。';
        state.待核对 = true;
        需重读 = true;
        return;
      }
      if (result.version) state.sourceVersion = result.version;
      if (['rejected','busy'].includes(result.copy?.receipt?.status)) {
        state.copy = null;
        state.提示 = result.copy.receipt.error || '未建立试玩副本';
      } else {
        state.copy = result.copy;
        if (result.copy?.version && !state.sourceVersion) state.sourceVersion = result.copy.version;
      }
    } catch (error) {
      state.提示 = error.serverReply ? error.message : '试玩副本的回执中断，请先核对结果。';
      state.待核对 = !error.serverReply;
    } finally {
      state.提交中 = false;
      画宿主(state);
      if (需重读) 同步宿主(true);
    }
  }

  async function 选中宿主角色() {
    var state = 取状态();
    var 副本 = state.action === 'copy';
    var receipt = 副本 ? state.copy?.receipt : state.receipt;
    var 配置 = 副本 ? state.copy?.verification : state.verification;
    if (state.提交中 || state.读取中 || state.定位中 || !state.selectAvailable ||
        配置?.status !== 'confirmed' || !receipt?.characterId ||
        (副本 && state.sourceVersion && state.copy?.version !== state.sourceVersion) ||
        (!副本 && state.sameSource === false)) return;
    state.定位中 = true;
    state.提示 = '';
    画宿主(state);
    try {
      await 请求('POST', state, 'select', undefined, {target:副本 ? 'copy' : 'bound',
        characterId:receipt.characterId, copyVersion:副本 ? state.copy.version : undefined});
      if (仍同工程(state)) {
        var 回 = 返回目标();
        state.提示 = '已在 ElecKoi 选中「' + (receipt.name || receipt.characterId) + '」。' +
          (回 ? '试玩后可点「返回第' + 回.序号 + '步 · ' + 回.名称 + '」继续编辑。' : '试玩后可点顶部原步骤继续编辑。');
      }
    } catch (error) {
      state.提示 = error.serverReply ? error.message : '暂时无法在 ElecKoi 选中角色。';
    } finally { state.定位中 = false; 画宿主(state); }
  }

  async function 更新宿主(state) {
    state.提示 = 保存阻断();
    if (state.提示) { 画宿主(state); return; }
    var confirm = !!state.updatePlan?.canApply;
    state.提交中 = true;
    画宿主(state);
    try {
      var result = await 请求('POST', state, confirm ? 'apply-update' : 'preview-update', confirm ? state.updateToken : undefined);
      if (!仍同工程(state)) return;
      if (confirm) {
        state.receipt = result.receipt;
        state.verification = result.verification;
        state.sameSource = result.sameSource;
        state.updatePlan = null;
        state.action = 'check';
        state.提示 = '已更新原角色「' + state.receipt.name + '」，配置已读回核对。';
      } else {
        state.updatePlan = result.plan;
        state.updateToken = result.token;
        state.updateRole = result.role;
      }
    } catch (error) {
      state.updatePlan = null;
      state.提示 = error.serverReply ? error.message : '更新请求中断。请重新预览核对原角色。';
    } finally { state.提交中 = false; 画宿主(state); }
  }

  function 选择宿主操作(value) {
    if (!['check', 'update', 'copy', 'rebind'].includes(value)) return;
    var state = 取状态();
    state.action = value;
    state.updatePlan = null;
    state.提示 = '';
    画宿主(state);
    if (value === 'copy') 同步宿主(true);
  }
  function 阻止未保存下载(e) {
    if (方式 !== 'file') return;
    var 话 = 保存阻断();
    var 状态 = document.getElementById('delivery-file-status');
    if (状态) { 状态.hidden = !话; 状态.textContent = 话; }
    if (!话) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  async function 导出表单卡(button) {
    const project = STORE.project, vault = STORE.vault;
    const status = document.getElementById('delivery-file-status');
    button.disabled = true;
    try {
      const responses = await Promise.all(['/api/export', '/原生资产/表单页.html', '/原生资产/状态栏.html'].map(url => fetch(url)));
      if (responses.some(r => !r.ok)) throw Error('未能读取原生卡或页面模板');
      const [data, form, panel] = await Promise.all([responses[0].json(), responses[1].text(), responses[2].text()]);
      if (!data.ok || !data.card) throw Error(data.error || '原生卡导出失败');
      if (STORE.project !== project || STORE.vault !== vault) throw Error('工程已切换');
      const name = String(data.card.character?.name || '卡').trim() || '卡';
      const result = 原生导出.原生化(data.card, {名称:name, 不戳:true, 表单:form, 状态栏:panel});
      原生导出.装入玩家页(result.卡, form, panel);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(result.卡, null, 2)], {type:'application/json'}));
      link.download = name + '-原生卡.json';
      try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
      status.textContent = result.报.join('；');
    } catch (error) {
      status.textContent = '表单卡导出失败：' + error.message;
    } finally {
      status.hidden = !status.textContent;
      button.disabled = false;
    }
  }
  async function 导出界面模板(按钮) {
    var 选择器 = document.getElementById('delivery-template');
    if (选择器 && 选择器.value) 模板id = 选择器.value;
    var 原模板id = 模板id;
    画模板(document);
    var 状态 = document.getElementById('delivery-file-status');
    if (原模板id && !模板们.some(function (项) { return 项.id === 原模板id; })) {
      if (状态) {
        状态.textContent = '原选择的界面模板已不存在，请重新选择。';
        状态.hidden = false;
      }
      return false;
    }
    if (当前.id !== 模板类型 || !模板们.length) return false;
    var 成功 = false;
    按钮.disabled = true;
    try {
      成功 = typeof 模板制作 !== 'undefined' && typeof 模板制作.交付模板 === 'function' &&
        (await 模板制作.交付模板(模板id)) === true;
    } catch (e) { 成功 = false; }
    按钮.disabled = false;
    if (状态) {
      状态.textContent = 成功 ? '界面模板已导出。' : '界面模板导出失败。';
      状态.hidden = false;
    }
    return 成功;
  }
  function 战斗包来源() {
    return typeof 战斗模组页 !== 'undefined' && 战斗模组页 &&
      typeof 战斗模组页.交付战斗包列表 === 'function' &&
      typeof 战斗模组页.交付战斗包 === 'function' ? 战斗模组页 : null;
  }
  var 战斗包工程 = null;
  var 战斗包已选 = '';
  var 战斗包可导出 = false;
  function 列战斗包() {
    var 来源 = 战斗包来源();
    var 名单 = 来源 ? 来源.交付战斗包列表() : [];
    if (!Array.isArray(名单)) 名单 = [];
    var 工程 = 来源 ? 套装工程() : null;
    if (!同工程(战斗包工程, 工程)) 战斗包已选 = '';
    战斗包工程 = 工程;
    return 名单;
  }
  function 战斗包转义(值) {
    return String(值).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function 战斗包选项HTML(名单) {
    var 原选 = 战斗包已选, 有效 = false, html = '';
    名单.forEach(function (项) {
      var id = String(项.id);
      if (id === 原选) 有效 = true;
      html += '<option value="' + 战斗包转义(id) + '"' +
        (id === 原选 ? ' selected' : '') + '>' + 战斗包转义(项.名称) + '</option>';
    });
    if (原选 && !有效) {
      html = '<option value="" selected>所选战斗包已失效，请重新选择</option>' + html;
    }
    if (!名单.length) {
      战斗包已选 = '';
      html = '<option value="">无可用战斗包</option>';
    }
    战斗包可导出 = 名单.length > 0 && (!原选 || 有效);
    return html;
  }
  function 战斗包选择器HTML() {
    var 名单 = 列战斗包();
    return '<select id="delivery-battle-pack"' + (!名单.length ? ' disabled' : '') + '>' +
      战斗包选项HTML(名单) + '</select> ';
  }
  function 画战斗包(根) {
    var 选择器 = 根.querySelector('#delivery-battle-pack');
    var 区域 = 根.querySelector('#delivery-battle-pack-fields');
    var 按钮 = 根.querySelector('.delivery-part-run');
    var 可用 = 当前.id === 'ch-export-battle-pack' && 方式 === 'file';
    if (区域) 区域.hidden = !可用;
    if (!选择器) return;
    var 原选 = 选择器.value || 战斗包已选;
    战斗包已选 = 原选;
    var 名单 = 列战斗包();
    var 有效 = 名单.some(function (项) { return String(项.id) === 原选; });
    选择器.innerHTML = 战斗包选项HTML(名单);
    选择器.disabled = !名单.length;
    if (名单.length && 选择器.value) 战斗包已选 = 选择器.value;
    if (按钮 && 可用) 按钮.disabled = 选择器.disabled || !选择器.value;
    var 状态 = 根.querySelector('#delivery-file-status');
    var 提示 = '';
    if (可用 && !名单.length) 提示 = '暂无可用战斗包。';
    else if (可用 && 原选 && !有效) 提示 = '所选战斗包已失效，请重新选择。';
    if (状态 && 可用) {
      状态.textContent = 提示;
      状态.hidden = !提示;
    }
  }
  function 导出自定义战斗包() {
    var 选择器 = document.getElementById('delivery-battle-pack');
    var 状态 = document.getElementById('delivery-file-status');
    function 提示(文本) {
      if (!状态) return;
      状态.textContent = 文本;
      状态.hidden = !文本;
    }
    var 来源 = 战斗包来源();
    if (!选择器) return;
    if (!来源 || 选择器.disabled || !选择器.value) {
      提示(来源 ? '所选战斗包已失效，请重新选择。' : '暂无可用战斗包。');
      return;
    }
    if (!同工程(战斗包工程, 套装工程())) {
      提示('工程或保险库已切换，请重新选择战斗包。');
      return;
    }
    /* 只复核当前选择，不在失效时改用其他战斗包。 */
    var 名单 = 来源.交付战斗包列表() || [], 原项 = null;
    if (!Array.isArray(名单)) 名单 = [];
    for (var i = 0; i < 名单.length; i++) {
      if (String(名单[i].id) === 选择器.value) { 原项 = 名单[i]; break; }
    }
    if (!原项) {
      提示('所选战斗包已失效，请重新选择。');
      return;
    }
    var 包 = 来源.交付战斗包(原项.id);
    if (!包 || typeof 包.文本 !== 'string') {
      提示('所选战斗包已失效，请重新选择。');
      return;
    }
    提示('');
    var 地址 = URL.createObjectURL(new Blob([包.文本], {type: 'application/json;charset=utf-8'}));
    var 链接 = document.createElement('a');
    链接.href = 地址; 链接.download = 包.文件名 || '自定义战斗包.json';
    document.body.appendChild(链接); 链接.click(); 链接.remove();
    setTimeout(function () { URL.revokeObjectURL(地址); }, 0);
  }
  function 导出世界定义(复制) {
    var id = 'ch-export-world-definition';
    复制 = 复制 === true;
    if (!当前可交付(id)) { 交付提示('请选择当前交付项和方式。'); return; }
    var 阻断 = 保存阻断(); if (阻断) { 交付提示(阻断); return; }
    if (!仍同交付(id, 交付源[id])) { 交付提示('工程或保险库已切换，请重新选择世界定义。'); return; }
    var 数据 = 取交付数据(id);
    if (数据 == null || 数据 === '') { 交付提示('暂无可用的世界定义。'); return; }
    var 文本 = typeof 数据 === 'string' ? 数据 : JSON.stringify(数据, null, 2);
    if (!复制) { 下载交付文件(文本, '世界定义.json'); 交付提示(''); return; }
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') { 交付提示('无法复制世界定义，请改用下载。'); return; }
    var 源 = 套装工程();
    try {
      navigator.clipboard.writeText(文本).then(function () {
        if (仍同交付(id, 源)) 交付提示('已复制世界定义 JSON。');
      }, function () {
        if (仍同交付(id, 源)) 交付提示('复制失败，请改用下载。');
      });
    } catch (e) {
      if (仍同交付(id, 源)) 交付提示('复制失败，请改用下载。');
    }
  }
  function 导出战斗配置() {
    var id = 'ch-export-battle-config';
    if (!当前可交付(id)) { 交付提示('请选择当前交付项和方式。'); return; }
    var 阻断 = 保存阻断(); if (阻断) { 交付提示(阻断); return; }
    if (!仍同交付(id, 交付源[id])) { 交付提示('工程或保险库已切换，请重新选择战斗配置。'); return; }
    var 数据 = 取交付数据(id);
    if (数据 == null || 数据 === '') { 交付提示('暂无可用的战斗配置。'); return; }
    下载交付文件(数据, '战斗配置.json');
    交付提示('');
  }
  function 教程交付状态() {
    var state = 宿主;
    if (!state || state.project !== STORE.project || state.vault !== STORE.vault || state.live !== STORE.live) {
      return '当前工程已切换，教程交付状态尚未检查。';
    }
    if (!state.live) return 'ElecKoi 工作台尚未打开，教程交付状态尚未检查。';
    if (state.定位中) return '正在让 ElecKoi 选中角色，交付状态尚未确认写入。';
    if (state.提交中) return '教程交付正在处理，尚未确认写入。';
    if (state.读取中) return '教程交付状态正在检查，尚未确认写入。';
    if (state.读取失败) return '教程交付状态待核对：读取导入结果失败，请重新查看。';
    if (!state.已读取) return '教程交付状态尚未检查，请先在交付页读取导入结果。';
    var 副本 = state.action === 'copy' && (state.copyAvailable || state.copy?.receipt);
    var receipt = (副本 ? state.copy?.receipt : state.receipt) || {};
    var 配置 = (副本 ? state.copy?.verification : state.verification) || {};
    var 角色 = 副本 ? '独立副本' : '主角色';
    if (state.active) return 角色 + '的交付正在处理，尚未确认写入。';
    if (receipt.status === 'committed') return 角色 + '已取得角色编号，等待核对角色目录，尚未确认写入，也没有玩家入口。';
    if (receipt.status === 'pending') return 角色 + '的导入请求正在等待宿主回执，尚未确认写入，也没有玩家入口。';
    if (receipt.status === 'uncertain') {
      return 角色 + '的导入结果未取得可核实编号，暂不能视为导入成功，也没有玩家入口。' +
        (receipt.error ? ' ' + receipt.error : '');
    }
    if (receipt.status === 'rejected') return 角色 + '的交付未建立' + (receipt.error ? '：' + receipt.error : '。');
    if (state.待核对 || (receipt.status && ['verified'].indexOf(receipt.status) < 0)) {
      return 角色 + '的交付待核对，尚未确认写入。';
    }
    if (receipt.status === 'verified') {
      var 旧版 = 副本
        ? !!(state.sourceVersion && state.copy?.version && state.copy.version !== state.sourceVersion)
        : state.sameSource === false;
      var 来源一致 = 副本
        ? !!(state.sourceVersion && state.copy?.version && state.copy.version === state.sourceVersion)
        : state.sameSource === true;
      if (旧版) return 角色 + '写入的是旧版本，当前版本尚未确认写入。';
      if (!来源一致) return 角色 + '已完成导入核对，但来源未证明与当前版本一致，当前版本是否写入成功待核对。';
      if (配置.status === 'confirmed') return 角色 + '已导入，设置已核对一致。';
      if (配置.status === 'mismatch') return 角色 + '已导入。以下设置与作品不同：' + (配置.differences || []).join('、') + '。请核对后再试玩。';
      return 角色 + '已导入，但设置尚未核对完成。请稍后重新查看。' + (配置.error || '');
    }
    if (receipt.error) return 角色 + '的交付待核对，尚未确认写入。';
    if (!state.available) return 'ElecKoi 角色导入服务尚未连接，' + 角色 + '的交付状态尚未检查。';
    return 角色 + '没有可核对的写入回执，不能视为已导入。';
  }
  return Object.freeze({教程交付状态, 保存阻断, 画, 选择, 选择方式, 同步宿主, 执行宿主, 选择宿主操作, 选中宿主角色, 返回编辑, 阻止未保存下载, 导出表单卡, 导出界面模板,
    画战斗包, 导出自定义战斗包, 导出世界定义, 导出战斗配置, 导出套装, 同步套装选择, 同步套装元,
    选项: function () { return 项们.slice(); }});
}());
document.addEventListener('change', function (ev) {
  if (ev.target && ev.target.id === 'delivery-kind') 交付选择.选择(ev.target.value, document);
  if (ev.target && ev.target.id === 'delivery-battle-pack') 交付选择.画战斗包(document);
  if (ev.target && ev.target.id === 'delivery-host-action') 交付选择.选择宿主操作(ev.target.value);
  if (ev.target && ev.target.hasAttribute && ev.target.hasAttribute('data-delivery-gal-panel')) 交付选择.同步套装选择();
});
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.hasAttribute && ev.target.hasAttribute('data-delivery-gal-meta')) 交付选择.同步套装元();
});
document.addEventListener('click', function (ev) {
  const form = ev.target.closest && ev.target.closest('#ch-export-form-json');
  if (form) 交付选择.导出表单卡(form);
  const template = ev.target.closest && ev.target.closest('#ch-export-ui-template-json');
  if (template) 交付选择.导出界面模板(template);
  const battlePack = ev.target.closest && ev.target.closest('#ch-export-battle-pack');
  if (battlePack) 交付选择.导出自定义战斗包(battlePack);
  const worldDefinition = ev.target.closest && ev.target.closest('#ch-export-world-definition');
  if (worldDefinition) 交付选择.导出世界定义(false);
  const worldCopy = ev.target.closest && ev.target.closest('#ch-export-world-definition-copy');
  if (worldCopy) 交付选择.导出世界定义(true);
  const battleConfig = ev.target.closest && ev.target.closest('#ch-export-battle-config');
  if (battleConfig) 交付选择.导出战斗配置();
  const galSuite = ev.target.closest && ev.target.closest('#ch-export-gal-suite-json');
  if (galSuite) 交付选择.导出套装(galSuite, false);
  const galCopy = ev.target.closest && ev.target.closest('#ch-export-gal-suite-copy');
  if (galCopy) 交付选择.导出套装(galCopy, true);
  const deliveryMethod = ev.target.closest && ev.target.closest('[data-delivery-method]');
  if (deliveryMethod) 交付选择.选择方式(deliveryMethod.getAttribute('data-delivery-method'));
  if (ev.target.closest && ev.target.closest('#delivery-host-run')) 交付选择.执行宿主();
  if (ev.target.closest && ev.target.closest('#delivery-host-select')) 交付选择.选中宿主角色();
  if (ev.target.closest && ev.target.closest('#delivery-author-return')) 交付选择.返回编辑();
});
document.addEventListener('click', function (ev) {
  if (ev.target.closest && ev.target.closest('[data-delivery-action]')) 交付选择.阻止未保存下载(ev);
}, true);

