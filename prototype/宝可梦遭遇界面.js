(function (根) {
  'use strict';

  const 草稿们 = new WeakMap();
  const 已挂接 = new WeakMap();
  const 文 = value => String(value ?? '');
  const 安全 = value => 文(value).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const 编号 = () => 'enc-' + globalThis.crypto.randomUUID();
  const 样式 = `
    [data-pkenc-grid] { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr)); gap:8px; }
    [data-pkenc] label { display:grid; gap:4px; min-width:0; }
    [data-pkenc] label :is(input,select) { box-sizing:border-box; width:100%; min-width:0; }
    [data-pkenc] fieldset { min-width:0; margin:8px 0; border:1px solid var(--line); border-radius:8px; }
    [data-pkenc] summary, [data-pkenc-status] { overflow-wrap:anywhere; }
    [data-pkenc] [hidden] { display:none !important; }
    :is([data-pkenc-bind-status],[data-pkenc-status])[data-level="red"] { color:var(--danger,#b42318); }
    :is([data-pkenc-bind-status],[data-pkenc-status])[data-level="yellow"] { color:var(--warning,#8a6100); }
    @media (max-width:480px) {
      [data-pkenc-grid] { grid-template-columns:minmax(0,1fr); }
      [data-pkenc] :is(input,select,button) { min-height:44px; }
    }`;

  function 读取(卡) {
    const 模组 = 卡?.战斗模组 || {};
    const 受保护 = 根.宝可梦遭遇配置.受保护(模组);
    const 道馆 = 根.宝可梦遭遇配置.可编道馆(模组);
    const 列 = Object.hasOwn(模组, '程序遭遇') ? 模组.程序遭遇 : [];
    if (!Array.isArray(列) || 列.some(item => !item || !Array.isArray(item.敌方队) ||
        item.敌方队.some(u => !u || typeof u !== 'object' || Array.isArray(u)))) {
      throw Error('无法读取已有的遭遇或敌方队伍。');
    }
    return {模组, 道馆, 列: 列.filter(item => !受保护.has(item.id) || 道馆.has(item.id))};
  }

  function 读冲突备份(工程) {
    if (!工程) return null;
    try {
      const 备 = JSON.parse(sessionStorage.getItem('eleckoi.pkenc.draft.' + 工程) || 'null');
      return 备?.工程 === 工程 && Array.isArray(备.原列) && Array.isArray(备.我的列) ? 备 : null;
    } catch { return null; }
  }
  function 留冲突备份(草) {
    const 备 = {工程:草.工程, 原列:JSON.parse(草.原文)[0], 我的列:structuredClone(草.列)};
    草.冲突备份 = 备;
    try {
      if (!草.工程) return false;
      sessionStorage.setItem('eleckoi.pkenc.draft.' + 草.工程, JSON.stringify(备));
      return true;
    } catch { return false; }
  }
  function 草稿指纹(草) {
    return JSON.stringify(草.列);
  }
  function 取草稿(卡, 工程) {
    const 当前 = 读取(卡);
    const 原文 = JSON.stringify([当前.列, [...当前.道馆]]);
    let 草 = 草稿们.get(卡);
    if (!草 || 草.工程 !== 工程 || (!草.改 && !草.忙 && 草.原文 !== 原文)) {
      const 列 = structuredClone(当前.列);
      草 = {工程, 原文, 道馆: 当前.道馆, 已保存: new WeakSet(列), 列,
        开: new Set(), 改: false, 忙: false, 话: ''};
      草稿们.set(卡, 草);
    }
    现场(草, 当前.模组);
    return 草;
  }

  function 选项(候选, 当前, 空, 禁用 = []) {
    const value = 文(当前);
    const rows = 候选.map(x => typeof x === 'string' ? [x, x] : x);
    const 已存 = value && !rows.some(([key]) => key === value)
      ? '<option value="' + 安全(value) + '" selected disabled>' + 安全(value) + '（已保存）</option>' : '';
    return '<option value="">' + 安全(空) + '</option>' + 已存 + rows.map(([key, label]) =>
      '<option value="' + 安全(key) + '"' + (key === value ? ' selected' : '') +
      (key !== value && 禁用.includes(key) ? ' disabled' : '') + '>' + 安全(label) + '</option>').join('');
  }

  function 下拉(标签, 键, 候选, 当前, 空, 禁用 = []) {
    return '<label>' + 标签 + '<select class="bp-sel" data-pkenc-field="' + 键 + '">' +
      选项(候选, 当前, 空, 禁用) + '</select></label>';
  }

  function 输入(标签, 键, 值, 属性 = '') {
    return '<label>' + 标签 + '<input class="bp-txt" data-pkenc-field="' + 键 + '" value="' +
      安全(值) + '"' + 属性 + '></label>';
  }

  function 按钮(动作, 标签, 禁用 = false) {
    return '<button type="button" class="bp-btn" data-pkenc-action="' + 动作 + '"' +
      (禁用 ? ' disabled' : '') + '>' + 标签 + '</button>';
  }

  function 机制勾(键, id, 标签, 有) {
    return '<label class="bp-hint" style="margin:0"><input type="checkbox" data-pkenc-field="' + 键 + '"' +
      (有 ? ' checked' : '') + '> ' + 标签 + '</label>';
  }

  function 招式选项(队员, 物种) {
    const 池 = 根.宝可梦遭遇配置.招式候选(物种, 队员.等级);
    const 招式 = Array.isArray(队员.招式) ? 队员.招式 : [];
    return Array.from({length: 4}, (_, k) => ({
      池, 当前: 招式[k], 禁用: 招式.filter((_, other) => k !== other)
    }));
  }

  function 敌方段(敌, i, 物种, 持物) {
    const S = 根.人物设定;
    const 自身 = 根.宝可梦数据.查图鉴(敌.原名 || 敌.名);
    const 特性 = S.特性们(自身?.原名);
    const 原持物 = 敌.携带 ?? 敌.携带道具 ?? 敌.装备 ?? 敌.持物;
    const 首件 = Array.isArray(原持物) ? 原持物[0] : 原持物;
    const 持物名 = 根.宝可梦数据.查道具(首件)?.名 ?? (typeof 首件 === 'string' ? 首件 : 首件?.名);
    return '<fieldset data-pkenc-unit="' + i + '"><legend>第 ' + (i + 1) + ' 只</legend><div data-pkenc-grid>' +
      下拉('物种', '物种', 物种, 自身?.原名 || 敌.原名 || 敌.名, '选择物种') +
      输入('等级', '等级', 敌.等级, ' type="number" min="1" max="100" step="1"') +
      下拉('特性', '特性', 特性, 敌.特性, '按物种默认') +
      下拉('持物', '携带道具', 持物, 持物名, '无') +
      机制勾('机制-gmax', 'gmax', '极巨化', Array.isArray(敌.机制) && 敌.机制.includes('gmax')) +
      机制勾('机制-tera', 'tera', '太晶化', Array.isArray(敌.机制) && 敌.机制.includes('tera')) +
      招式选项(敌, 自身).map(({池, 当前, 禁用}, k) =>
        下拉('招式 ' + (k + 1), '招式' + k, 池, 当前, '留空', 禁用)).join('') +
      '</div><div class="bp-actions">' + 按钮('remove-unit', '移除第 ' + (i + 1) + ' 只') + '</div></fieldset>';
  }

  function 训练家段(行, 已登记) {
    if (行.野生 !== false) return '';
    const 训练家 = 行.训练家;
    const 成长 = 根.训练家成长;
    return '<fieldset><legend>训练家身份</legend><div data-pkenc-grid>' +
      (已登记 ? '' : 下拉('身份来源', '身份来源', [['story','随剧情登记'],['author','作者设定']], 训练家 ? 'author' : 'story', '选择身份来源')) +
      (训练家 ? 输入('训练家姓名', '训练家姓名', 训练家.名, ' maxlength="80"') +
        下拉('训练家阶', '训练家等级', 成长.境界们().map((name, i) => [String(i + 1), name]), 训练家.等级, '选择训练家阶') +
        成长.能力们().map(a => 下拉(a.名, '训练家能力-' + a.id, [['no','无'],['yes','有']],
          训练家.能力?.includes(a.id) ? 'yes' : 'no', '选择')).join('') : '') +
      (训练家 ? '<div class="bp-hint" style="grid-column:1/-1">NPC 机制装备：仅在极巨化/太晶化的装备条件为「训练家」时生效；空着不触发。' +
        机制勾('机制装备-gmax', 'gmax', '极巨化', Array.isArray(行.机制装备) && 行.机制装备.includes('gmax')) +
        机制勾('机制装备-tera', 'tera', '太晶化', Array.isArray(行.机制装备) && 行.机制装备.includes('tera')) + '</div>' : '') +
      '</div></fieldset>';
  }

  function 合同() {
    return 根.作者绑定合同;
  }

  function 现场(草, 模组) {
    const 图 = 根.STORY?.图 || {};
    const 节点们 = Array.isArray(图.节点) ? 图.节点 : [];
    const 连线们 = Array.isArray(图.连线) ? 图.连线 : [];
    const 视图 = 合同()?.读旧?.({...模组, 模式: 'pokemon'}, {节点们, 连线们}) || {};
    草.现场 = {
      视图,
      节点们: Array.isArray(视图.节点们) ? 视图.节点们 : 节点们,
      连线们
    };
    return 草.现场;
  }

  function 标签们(候选, 标签) {
    return 候选.map(x => [x.id, 标签?.[x.id] || ((x.标题 || x.名 || x.名称 || x.id) + ' · ' + x.id)]);
  }

  function 队伍摘要(行) {
    const 队 = Array.isArray(行.敌方队) ? 行.敌方队 : [];
    const 级 = 队.map(x => Number(x?.等级)).filter(Number.isFinite);
    const 低 = Math.min(...级), 高 = Math.max(...级);
    return [文(行.名).trim() || '未命名', 队.length + '只', 级.length ?
      'Lv.' + (低 === 高 ? 低 : 低 + '–' + 高) : 'Lv.未设'].join('｜');
  }

  function 入口摘要(行, 现场) {
    if (行.开赛关闭 === true) return '已设为不开赛';
    const 节点们 = Array.isArray(现场?.节点们) ? 现场.节点们 : [];
    const 节点ID = 文(行.剧情节点).trim();
    const 节点 = 节点们.find(x => 文(x?.id) === 节点ID);
    const 开赛 = 行.开赛 && typeof 行.开赛 === 'object' ? 行.开赛 : null;
    const 类型 = 开赛类型(行) || 文(开赛?.类型).trim();
    return 文(节点?.标签).trim() || 节点ID || 类型 || 文(行.剧情按钮).trim() || '未设入口';
  }

  function 开赛类型(行) {
    if (行.开赛关闭 === true) return '关闭';
    return 行.开赛?.协议 === '@@K' ? 行.开赛.类型 || '' : '';
  }

  function 绑定段(行, i, 草) {
    const 视图 = 草.现场?.视图 || {};
    const 节点们 = 草.现场?.节点们 || [], 连线们 = 草.现场?.连线们 || [];
    const 出边 = 连线们.filter(x => x.从 === 行.剧情节点);
    const 野生 = 行.野生 === true, 比赛 = 开赛类型(行) === '比赛';
    const 登记们 = Array.isArray(视图.登记们) ? 视图.登记们 : [];
    const 登记 = 登记们.filter(x => x && !x.歧义);
    const 开赛 = 行.开赛 || {};
    const 类型 = 开赛类型(行);
    const 有绑定 = !!(文(行.剧情节点).trim() || 文(行.剧情按钮).trim() || 行.开赛 || 类型);
    const 空提示 = [
      节点们.length ? '' : 视图.节点空话 || '暂无节点',
      野生 || 登记们.length ? '' : 视图.登记空话 || '暂无登记'
    ].filter(Boolean).join(' · ');
    return '<details class="bp-sec bp-sec-in" data-pkenc-bind="1"><summary class="bp-sec-h">剧情 / 开赛 ' +
      (有绑定 ? '' : '<span class="bp-tag">未设入口</span>') + '</summary><div class="bp-sec-b"><div data-pkenc-grid>' +
      '<label>剧情节点<select class="bp-sel" data-pkenc-bind-field="剧情节点">' + 选项(节点们.map(x => [x.id, x.标签]), 行.剧情节点, '不绑节点') + '</select></label>' +
      '<label>按钮<select class="bp-sel" data-pkenc-bind-field="剧情按钮ID">' + 选项(出边.map(x => [x.id, (x.选项 || x.id) + ' · ' + x.id]), 行.剧情按钮ID, 行.剧情节点 ? '选择真实选项' : '先选节点') + '</select></label>' +
      '<label>按钮文字<input class="bp-txt" data-pkenc-bind-field="剧情按钮" maxlength="160" value="' + 安全(行.剧情按钮) + '"></label>' +
      '<label>选项 ID<input class="bp-txt" data-pkenc-bind-field="剧情选项ID" maxlength="160" placeholder="选真实连线时自动带出" value="' + 安全(行.剧情选项ID) + '"></label>' +
      '<label>开赛方式<select class="bp-sel" data-pkenc-bind-field="开赛.类型">' + 选项([['关闭', '不开赛'], ['剧情', '剧情'], ['普通', '普通'], ['比赛', '比赛'], ['道馆', '道馆']], 开赛类型(行), '自动（按登记和节点）') + '</select></label>' +
      (野生 ? '' : '<label data-pkenc-bind-trainer>训练家/馆主登记 ID<select class="bp-sel" data-pkenc-bind-field="开赛.训练家ID">' + 选项(登记.map(x => [x.id, x.标签]), 开赛.训练家ID, '选择登记') + '</select></label>') +
      (比赛 ? '<label>赛事登记 ID<input class="bp-txt" data-pkenc-bind-field="开赛.赛事ID" value="' + 安全(开赛.赛事ID) + '"></label>' +
        '<label>赛制<select class="bp-sel" data-pkenc-bind-field="开赛.赛制">' + 选项([['单打', '单打']], 开赛.赛制, '选择赛制') + '</select></label>' : '') +
      '</div><div data-pkenc-bind-empty="node"' + (节点们.length ? ' hidden' : '') + '>暂无节点 <button type="button" class="bp-btn" data-pkenc-bind-action="go-story">去建节点</button></div>' +
      (!野生 ? '<div data-pkenc-bind-empty="trainer"' + (登记们.length ? ' hidden' : '') + '>暂无登记 <button type="button" class="bp-btn" data-pkenc-bind-action="go-trainer">去登记</button></div>' : '') +
      '<div class="bp-actions"><button type="button" class="bp-btn" data-pkenc-bind-action="edit-team">编辑队伍</button>' +
      '<button type="button" class="bp-btn" data-pkenc-bind-action="clear-bind">清除绑定</button></div>' +
      '<p class="bp-hint" data-pkenc-bind-status role="status" aria-live="polite">' + 安全(空提示) + '</p></div></details>';
  }

  function 内容(草) {
    const 地区 = 根.遇敌表.地区们;
    if (!草.列.length) return '';
    const 物种 = 根.宝可梦数据.图鉴.filter(x => x.名 && x.原名).map(x => [x.原名, x.名]);
    const 持物 = 根.人物设定.道具们();
    return 草.列.map((行, i) => {
      const 类型 = 行.野生 === true ? 'wild' : 行.野生 === false ? 'trainer' : '';
      const 道馆 = 草.道馆.has(行.id);
      const 摘要 = 队伍摘要(行) + ' · ' + 入口摘要(行, 草.现场);
      return '<details class="bp-sec bp-sec-in" data-pkenc-row="' + i + '"' +
        (草.开.has(i) ? ' open' : '') + '><summary class="bp-sec-h">' +
        安全(摘要) + '</summary><div class="bp-sec-b"><div data-pkenc-grid>' +
        (道馆 ? '<p>遭遇称呼 ' + 安全(行.名) + '</p>' : 输入('遭遇称呼', '名', 行.名, ' maxlength="160"')) +
        输入('登记编号', 'id', 行.id, 草.已保存.has(行) ? ' readonly' : ' maxlength="160" placeholder="留空自动生成"') +
        (道馆 ? '<p>类型 道馆</p><p>地区 ' + 安全(行.地区) + '</p>' :
          下拉('类型', '类型', [['wild','野生'],['trainer','训练家']], 类型, '选择类型') +
          下拉('地区', '地区', 地区, 行.地区, '选择地区') +
          (行.野生 === false ? '<p class="bp-hint" data-pkenc-type-note style="grid-column:1/-1">训练家遭遇不参与普通野生掉落：若此遭遇原为野生，转为训练家后其野生掉落将停止结算（已存记录保留，可改回野生后继续使用）。</p>' : '')) +
        '</div>' + 绑定段(行, i, 草) + (道馆 ? '<p class="bp-hint">馆主身份已与首通奖励关联：' + 安全(行.训练家?.名 || 行.名) + '。可在下方编辑对手队伍。</p>' : 训练家段(行, !!行.训练家?.来源键)) + 行.敌方队.map((敌, j) => 敌方段(敌, j, 物种, 持物)).join('') +
        '<div class="bp-actions">' + 按钮('add-unit', '添加宝可梦', 行.敌方队.length >= (行.野生 === true ? 1 : 6)) +
        (道馆 ? '' : 按钮('remove-row', '移除遭遇')) + '</div></div></details>';
    }).join('');
  }

  function 冲突值(值) {
    if (值 === undefined) return '（无 / 已删除）';
    const 文本 = JSON.stringify(值, null, 2);
    return 文本 === undefined ? 文(值) : 文本;
  }

  function 冲突内容(草) {
    const 审 = 草.冲突审阅;
    if (!审) return '';
    const 选择 = 审.阶段 === '来源';
    const 已改 = 草稿指纹(草) !== 审.开始指纹;
    return '<section class="bp-sec bp-sec-in"><h3>' + (选择 ? '恢复前确认' : '冲突差异（' + 审.结果.冲突.length + ' 处）') + '</h3>' +
      '<p class="bp-hint">备份只保存在此标签页。上方所有输入和旧备份均已保留，任何选择都可以取消，应用前不会替换草稿。</p>' +
      (选择 ? '<p>当前草稿与备份时已经不同。为避免静默覆盖后来的输入，请选择比较来源。</p>' +
        '<p><strong>用当前草稿重新比较：</strong>以现在的全部输入为「我的」，与当前最新遭遇比较；不先替换草稿。</p>' +
        '<p><strong>继续恢复旧备份：</strong>比较旧备份与当前最新遭遇；仅无冲突时才会生成合并草稿，有冲突时还需逐项确认。</p>' +
        '<div class="bp-actions">' + 按钮('recalculate-draft', '用当前草稿重新比较') + 按钮('use-old-backup', '继续恢复旧备份') + 按钮('cancel-conflicts', '取消，保留当前草稿和备份') + '</div>' :
        '<p class="bp-hint">本次来源：' + (审.来源 === 'old' ? '旧备份。' : '开始比较时的当前草稿。') + ' 当前输入的指纹已在开始时保存，应用前会复查。</p>' +
        (已改 ? '<p class="bp-hint" data-level="yellow">开始比较后草稿又有编辑。若仍要用开始比较时的版本，请重新点「恢复未保存草稿」；也可以用当前草稿重新比较。</p><div class="bp-actions">' + 按钮('recalculate-draft', '用当前草稿重新比较') + 按钮('cancel-conflicts', '取消比较，保留当前草稿和备份') + '</div>' : '') +
        (审.来源 === 'old' && JSON.stringify(草.列) !== JSON.stringify(审.旧我的列) ? '<p class="bp-hint">当前草稿与旧备份源不同；继续逐项恢复会采用下方备份值，不会自动纳入后来输入。可取消并改用当前草稿重新比较。</p><div class="bp-actions">' + 按钮('recalculate-draft', '改用当前草稿重新比较') + 按钮('cancel-conflicts', '取消，保留当前草稿和备份') + '</div>' : '')) +
      (选择 ? '' :
      审.结果.冲突.map((差, k) => {
        const 当前 = 审.选择.get(k) || '';
        return '<fieldset><legend><code>' + 安全(差.id) + '</code> · 字段：' +
          安全(差.字段 === '行' ? '整条遭遇' : 差.字段) + '</legend><div data-pkenc-grid>' +
          '<div class="bp-hint" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:14em;overflow:auto"><strong>我的</strong><br>' +
          安全(冲突值(差.我的)) + '</div>' +
          '<div class="bp-hint" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:14em;overflow:auto"><strong>最新</strong><br>' +
          安全(冲突值(差.最新)) + '</div></div>' +
          '<label>采用哪边<select class="bp-sel" data-pkenc-conflict-choice="' + k + '">' +
          选项([['mine', '采用我的'], ['latest', '采用最新']], 当前, '请选择（暂不覆盖）') +
          '</select></label></fieldset>';
      }).join('') + '<div class="bp-actions">' +
      按钮('apply-conflicts', '应用所选，生成未保存草稿') + 按钮('cancel-conflicts', '取消比较，保留当前草稿和备份') + '</div></section>');
  }

  function 作者段(卡, 工程) {
    try {
      const 草 = 取草稿(卡, 工程);
      return '<details class="bp-sec bp-sec-in" data-pkenc><summary class="bp-sec-h">遭遇设置</summary>' +
        '<div class="bp-sec-b"><style>' + 样式 + '</style><div data-pkenc-list>' + 内容(草) + '</div>' +
        '<div class="bp-actions">' + 按钮('add-row', '添加遭遇') + 按钮('save', '保存遭遇') + 按钮('recover-draft', '恢复未保存草稿').replace('<button', '<button' + (草.冲突备份 || 读冲突备份(工程) ? '' : ' hidden')) + '</div>' +
        '<p class="bp-hint" data-pkenc-status role="status" aria-live="polite">' + 安全(草.话) +
        '</p><div data-pkenc-conflicts>' + 冲突内容(草) + '</div></div></details>';
    } catch (error) {
      return '<p role="alert">遭遇设置：' + 安全(error.message) + '</p>';
    }
  }

  function 新个体() {
    return {个体ID: 编号(), 名: '', 原名: '', 等级: 5, 招式: []};
  }

  function 更新个体选项(容, 敌, 键) {
    if (键 !== '物种' && 键 !== '等级' && !键.startsWith('招式')) return;
    const 物种 = 根.宝可梦数据.查图鉴(敌.原名 || 敌.名);
    if (键 === '物种') {
      const 特性框 = 容.querySelector('[data-pkenc-field="特性"]');
      特性框.innerHTML = 选项(根.人物设定.特性们(物种?.原名), 敌.特性, '按物种默认');
    }
    招式选项(敌, 物种).forEach(({池, 当前, 禁用}, k) => {
      const 招式框 = 容.querySelector('[data-pkenc-field="招式' + k + '"]');
      招式框.innerHTML = 选项(池, 当前, '留空', 禁用);
    });
  }

  function 改个体(敌, 键, 值) {
    if (键 === '物种') {
      const 条目 = 根.宝可梦数据.查图鉴(值);
      const 原名 = 条目?.原名 || '';
      if (原名 === 敌.原名) return;
      敌.原名 = 原名;
      敌.名 = 条目?.名 || '';
      敌.特性 = '';
      敌.招式 = [];
    } else if (键 === '等级') {
      敌.等级 = 值 === '' ? null : Number(值);
    } else if (键.startsWith('招式')) {
      if (!Array.isArray(敌.招式)) 敌.招式 = [];
      敌.招式[Number(键.slice(2))] = 值;
    } else if (键 === '携带道具') {
      // 手动重设时替换已有持物的各种表示，避免程序合并成两件。
      delete 敌.携带;
      delete 敌.装备;
      delete 敌.持物;
      敌.携带道具 = 值;
    } else if (键.indexOf('机制-') === 0) {
      const id = 键.slice('机制-'.length);
      const 列 = Array.isArray(敌.机制) ? 敌.机制.slice() : [];
      if (值 === 'yes') { if (!列.includes(id)) 列.push(id) }
      else { const k = 列.indexOf(id); if (k >= 0) 列.splice(k, 1) }
      if (列.length) 敌.机制 = 列; else delete 敌.机制;
    } else {
      敌[键] = 值;
    }
  }

  function 挂接(容器, 选项) {
    已挂接.get(容器)?.清理();
    已挂接.delete(容器);
    const 区 = 容器.querySelector('[data-pkenc]');
    if (!区) return;
    const 卡 = 选项.取卡(), 工程 = 选项.取工程();
    let 草 = 取草稿(卡, 工程);
    const 列 = 区.querySelector('[data-pkenc-list]');
    const 状 = 区.querySelector('[data-pkenc-status]');
    const 清理们 = [];
    const 同工程 = () => 选项.取卡() === 卡 && 选项.取工程() === 工程;
    function 监听(类型, 处理, 捕获 = false) {
      区.addEventListener(类型, 处理, 捕获);
      清理们.push(() => 区.removeEventListener(类型, 处理, 捕获));
    }
    function 状态(话, level) {
      草.话 = 状.textContent = 话;
      if (level) 状.dataset.level = level;
      else delete 状.dataset.level;
    }
    function 位置(node) {
      return {i: Number(node.closest('[data-pkenc-row]')?.dataset.pkencRow ?? -1),
        j: Number(node.closest('[data-pkenc-unit]')?.dataset.pkencUnit ?? -1)};
    }
    function 聚焦(i, j, selector) {
      const 行 = 列.querySelector('[data-pkenc-row="' + i + '"]');
      const 容 = j < 0 ? 行 : 行?.querySelector('[data-pkenc-unit="' + j + '"]');
      (容?.querySelector(selector) || 区.querySelector('[data-pkenc-action="add-row"]'))?.focus();
    }
    function 重画() {
      列.innerHTML = 内容(草);
      const 冲突区 = 区.querySelector('[data-pkenc-conflicts]');
      if (冲突区) 冲突区.innerHTML = 冲突内容(草);
    }
    function 装合并草稿(最新, 结果) {
      const 开 = [...草.开].map(i => 草.列[i]?.id).filter(Boolean);
      草.列 = structuredClone(结果.列);
      草.原文 = JSON.stringify([最新.列, [...最新.道馆]]);
      草.道馆 = 最新.道馆;
      草.已保存 = new WeakSet(草.列.filter(row => 最新.列.some(item => item.id === row.id)));
      草.开 = new Set(草.列.flatMap((row, i) => 开.includes(row.id) ? [i] : []));
      草.改 = true;
      草.来自冲突备份 = true;
      草.冲突审阅 = null;
      现场(草, 最新.模组);
      重画();
      区.open = true;
    }
    function 清冲突备份() {
      const 备 = 草.冲突备份 || 读冲突备份(工程);
      if (草.工程 && 备?.工程 === 草.工程) {
        try { sessionStorage.removeItem('eleckoi.pkenc.draft.' + 草.工程); } catch {}
      }
      草.冲突备份 = null;
      草.来自冲突备份 = false;
      草.冲突审阅 = null;
      const 钮 = 区.querySelector('[data-pkenc-action="recover-draft"]');
      if (钮) 钮.hidden = true;
    }
    function 恢复冲突草稿() {
      if (草.忙 || !同工程() || !选项.可编辑()) return;
      try {
        const 备 = 草.冲突备份 || 读冲突备份(工程);
        if (!备) throw Error('没有找到可恢复的冲突备份。');
        const 开始指纹 = 草稿指纹(草);
        const 最新 = 读取(卡);
        const 审 = {阶段: '来源', 原列: structuredClone(备.原列), 旧我的列: structuredClone(备.我的列),
          我的列: structuredClone(备.我的列), 最新, 开始指纹,
          最新指纹: JSON.stringify([最新.列, [...最新.道馆]]), 来源: 'old', 选择: new Map()};
        if (JSON.stringify(草.列) !== JSON.stringify(备.我的列)) {
          草.冲突审阅 = 审;
          重画();
          区.open = true;
          状态('当前草稿与旧备份源不同，未覆盖任何输入。请选择用当前草稿重新比较，或明确继续恢复旧备份；也可以取消。', 'yellow');
          return;
        }
        审.阶段 = '比较';
        审.结果 = 根.宝可梦遭遇配置.合并冲突草稿(审.原列, 审.我的列, 最新.列);
        if (!审.结果.冲突.length) {
          if (草稿指纹(草) !== 开始指纹) throw Error('比较期间草稿又有编辑，请重新操作；未覆盖当前输入。');
          装合并草稿(最新, 审.结果);
          状态('已恢复并合并草稿，尚未保存。请核对后按「保存遭遇」确认。', 'yellow');
        } else {
          草.冲突审阅 = 审;
          重画();
          区.open = true;
          状态('发现 ' + 审.结果.冲突.length + ' 处冲突。原备份和所有输入均保留，请在下方逐项选择采用我的还是最新。', 'yellow');
        }
      } catch (error) {
        状态('尚未恢复：' + error.message + '；原备份和输入仍保留。', 'red');
      }
    }
    function 重算当前草稿() {
      if (草.忙 || !同工程() || !选项.可编辑()) return;
      try {
        const 旧审 = 草.冲突审阅;
        if (!旧审) return;
        const 开始指纹 = 草稿指纹(草);
        const 最新 = 读取(卡);
        const 我的列 = structuredClone(草.列);
        const 结果 = 根.宝可梦遭遇配置.合并冲突草稿(旧审.原列, 我的列, 最新.列);
        if (草稿指纹(草) !== 开始指纹) throw Error('比较期间草稿又有编辑，请重新操作；未覆盖当前输入。');
        const 审 = {阶段: '比较', 原列: structuredClone(旧审.原列), 旧我的列: structuredClone(旧审.旧我的列),
          我的列, 最新, 结果, 开始指纹, 最新指纹: JSON.stringify([最新.列, [...最新.道馆]]), 来源: 'current', 选择: new Map()};
        if (!结果.冲突.length) {
          装合并草稿(最新, 结果);
          状态('已用当前草稿重新比较并生成未保存草稿，请核对后保存。', 'yellow');
        } else {
          草.冲突审阅 = 审;
          重画();
          区.open = true;
          状态('已用当前草稿重新计算，发现 ' + 结果.冲突.length + ' 处冲突；尚未覆盖当前输入。', 'yellow');
        }
      } catch (error) {
        状态('尚未重新比较：' + error.message + '；当前输入和旧备份仍保留。', 'red');
      }
    }
    function 继续旧备份() {
      if (草.忙 || !同工程() || !选项.可编辑()) return;
      try {
        const 审 = 草.冲突审阅;
        if (!审 || 审.阶段 !== '来源') return;
        const 开始指纹 = 草稿指纹(草);
        const 最新 = 读取(卡);
        const 结果 = 根.宝可梦遭遇配置.合并冲突草稿(审.原列, 审.旧我的列, 最新.列);
        if (草稿指纹(草) !== 开始指纹) throw Error('比较期间草稿又有编辑，请重新操作；未覆盖当前输入。');
        Object.assign(审, {阶段: '比较', 结果, 我的列: structuredClone(审.旧我的列), 最新, 开始指纹,
          最新指纹: JSON.stringify([最新.列, [...最新.道馆]]), 来源: 'old', 选择: new Map()});
        if (!结果.冲突.length) {
          装合并草稿(最新, 结果);
          状态('已按你的明确选择恢复旧备份并合并，尚未保存。', 'yellow');
        } else {
          重画();
          区.open = true;
          状态('继续恢复旧备份：发现 ' + 结果.冲突.length + ' 处冲突，当前输入尚未被覆盖。可逐项选择或取消。', 'yellow');
        }
      } catch (error) {
        状态('尚未恢复旧备份：' + error.message + '；当前输入和备份仍保留。', 'red');
      }
    }
    function 取消冲突比较() {
      if (!草.冲突审阅) return;
      草.冲突审阅 = null;
      重画();
      状态('已取消比较，当前草稿和此标签页中的旧备份均保留。');
    }
    function 应用冲突选择() {
      const 审 = 草.冲突审阅;
      if (!审 || 审.阶段 !== '比较' || !审.结果) return;
      if (草稿指纹(草) !== 审.开始指纹) {
        重画();
        状态('开始比较后草稿又有编辑，请用当前草稿重新比较；未覆盖当前输入。', 'yellow');
        return;
      }
      const 未完 = 审.结果.冲突.findIndex((_, k) => !审.选择.has(k));
      if (未完 >= 0) {
        状态('第 ' + (未完 + 1) + ' 处冲突尚未选择采用哪边，未覆盖草稿。', 'yellow');
        return;
      }
      try {
        const 最新 = 读取(卡);
        if (JSON.stringify([最新.列, [...最新.道馆]]) !== 审.最新指纹) {
          throw Error('最新遭遇又有变化，请重新点「恢复未保存草稿」核对；原备份和输入仍保留。');
        }
        const 我的行 = new Map(审.我的列.map(row => [row.id, row]));
        const 最新行 = new Map(最新.列.map(row => [row.id, row]));
        const 列 = structuredClone(审.结果.列);
        const 出 = new Map(列.map(row => [row.id, row]));
        for (const [k, 差] of 审.结果.冲突.entries()) {
          const 我的 = 审.选择.get(k) === 'mine';
          const 来源 = 我的 ? 我的行 : 最新行;
          if (差.字段 === '行') {
            const 行 = 来源.get(差.id);
            if (行) 出.set(差.id, structuredClone(行));
            else 出.delete(差.id);
          } else {
            const 行 = 出.get(差.id);
            if (!行) continue;
            const 源 = 来源.get(差.id);
            if (源 && Object.hasOwn(源, 差.字段)) 行[差.字段] = structuredClone(源[差.字段]);
            else delete 行[差.字段];
          }
        }
        const 序 = new Map(列.map((row, i) => [row.id, i]));
        const 采用 = [...出.values()].sort((a, b) =>
          (序.get(a.id) ?? 序.size) - (序.get(b.id) ?? 序.size));
        装合并草稿(最新, {列: 采用});
        状态('已按逐项选择生成未保存草稿，原备份仍保留。请核对后按「保存遭遇」确认。', 'yellow');
      } catch (error) {
        状态('尚未应用冲突选择：' + error.message, 'red');
      }
    }
    function 刷新干净草稿() {
      const 最新 = 取草稿(卡, 工程);
      if (最新 === 草) return;
      for (const i of 草.开) {
        const 新位 = 最新.列.findIndex(row => row.id === 草.列[i]?.id);
        if (新位 >= 0) 最新.开.add(新位);
      }
      草 = 最新;
      状态(草.话);
      重画();
    }
    function 记下冲突() {
      const 已存 = 留冲突备份(草);
      const 钮 = 区.querySelector('[data-pkenc-action="recover-draft"]');
      if (钮) 钮.hidden = false;
      return '其他入口已修改遭遇。已保留你的草稿' + (已存 ? '' : '（存储受限，仅本页保留，请勿关闭本页）') +
        '，点「恢复未保存草稿」核对差异。';
    }
    function 标记修改() {
      草.改 = true;
      状态('尚未保存');
    }
    function 绑定状态(i, 话, level) {
      const 区行 = 列.querySelector('[data-pkenc-row="' + i + '"]');
      const 状绑 = 区行?.querySelector('[data-pkenc-bind-status]');
      if (状绑) {
        状绑.textContent = 话;
        if (level) 状绑.dataset.level = level;
        else delete 状绑.dataset.level;
      }
    }
    function 绑定输入(e) {
      const t = e.target, 键 = t.dataset.pkencBindField;
      if (!键 || 草.忙 || !同工程() || !选项.可编辑()) return;
      if (e.type === 'input' && t.tagName === 'SELECT') return;
      if (e.type === 'change' && t.tagName !== 'SELECT') return;
      const {i} = 位置(t), 行 = 草.列[i];
      if (!行) return;
      const 值 = t.value;
      if (键 === '剧情节点') {
        const 边 = (草.现场?.连线们 || []).find(x => x.id === 行.剧情按钮ID);
        行.剧情节点 = 值;
        if (边 && 边.从 === 值) {
          行.剧情按钮ID = 边.id;
          行.剧情选项ID = 边.id;
          行.剧情按钮 = 边.选项 || '';
        } else {
          行.剧情按钮ID = '';
          行.剧情选项ID = '';
          行.剧情按钮 = '';
        }
        if (值 && 行.开赛关闭 !== true) {
          const 旧开赛 = 行.开赛 && typeof 行.开赛 === 'object' ? 行.开赛 : {};
          行.开赛 = {
            ...旧开赛,
            版本: 1,
            协议: '@@K',
            遭遇ID: 行.id,
            剧情节点: 值,
            类型: 草.道馆.has(行.id) ? '道馆' : (旧开赛.类型 || '剧情'),
            训练家ID: 行.野生 ? '' : (旧开赛.训练家ID || 行.训练家?.id || '')
          };
        }
      } else if (键 === '剧情按钮ID') {
        const 边 = (草.现场?.连线们 || []).find(x => x.id === 值);
        if (边 && 边.从 === 行.剧情节点) {
          行.剧情按钮ID = 边.id;
          行.剧情选项ID = 边.id;
          行.剧情按钮 = 边.选项 || '';
        } else {
          行.剧情按钮ID = '';
          行.剧情选项ID = '';
          行.剧情按钮 = '';
        }
      } else if (键.startsWith('开赛.')) {
        const 子 = 键.slice(3);
        if (子 === '类型' && 值 === '关闭') {
          行.开赛关闭 = true;
          行.开赛 = '';
        } else if (子 === '类型' && !值) {
          行.开赛关闭 = false;
          行.开赛 = '';
        } else {
          if (子 !== '类型' && 行.开赛关闭 === true) return;
          if (子 === '类型') 行.开赛关闭 = false;
          const 旧开赛 = 行.开赛 && typeof 行.开赛 === 'object' ? 行.开赛 : {};
          行.开赛 = {
            ...旧开赛,
            版本: 1,
            协议: '@@K',
            遭遇ID: 行.id,
            训练家ID: 行.野生 ? '' : (旧开赛.训练家ID || 行.训练家?.id || '')
          };
          if (子 === '类型' && 旧开赛.类型 !== 值) {
            行.开赛.赛事ID = '';
            行.开赛.赛制 = '';
          }
          行.开赛[子] = 值;
        }
      } else {
        行[键] = 值;
      }
      草.绑改 = true;
      标记修改();
      绑定状态(i, '绑定草稿已修改，尚未保存。', 'yellow');
      if (键 === '剧情节点' || 键 === '开赛.类型') {
        重画();
        聚焦(i, -1, '[data-pkenc-bind-field="' + 键 + '"]');
      }
    }
    function 加遭遇(野生) {
      if (!区.isConnected || !同工程()) return {ok: false, error: '遭遇界面已失效，请重新打开工程。'};
      if (!选项.可编辑()) return {ok: false, error: '当前不可编辑遭遇。'};
      if (草.忙) return {ok: false, error: '正在保存，请稍后再试。'};
      const 当前 = 读取(卡);
      const 原文 = JSON.stringify([当前.列, [...当前.道馆]]);
      if (原文 !== 草.原文) {
        if (草.改) {
          const error = 记下冲突();
          状态(error, 'red');
          return {ok: false, error};
        }
        刷新干净草稿();
      }
      const 位 = 草.列.length;
      草.列.push({id: 编号(), 名: '', 地区: '', 野生, 敌方队: [新个体()]});
      草.开.add(位);
      标记修改();
      重画();
      区.open = true;
      聚焦(位, -1, '[data-pkenc-field="名"]');
      return {ok: true};
    }
    已挂接.set(容器, {
      添加野生: () => 加遭遇(true),
      清理() { for (const 清理 of 清理们) 清理(); }
    });
    监听('pokemon-author-saved', () => {
      if (!区.isConnected || !同工程() || 草.忙 || 草.改) return;
      刷新干净草稿();
    });
    监听('toggle', e => {
      if (e.target.matches('[data-pkenc-row]')) {
        const i = Number(e.target.dataset.pkencRow);
        if (e.target.open) 草.开.add(i);
        else 草.开.delete(i);
      }
    }, true);
    监听('input', e => {
      const 键 = e.target.dataset.pkencField;
      if (!['名','id','训练家姓名'].includes(键) || e.target.readOnly || 草.忙 || !同工程() || !选项.可编辑()) return;
      const {i} = 位置(e.target);
      if (键 === '训练家姓名') 草.列[i].训练家.名 = e.target.value;
      else 草.列[i][键] = e.target.value;
      标记修改();
    });
    监听('input', 绑定输入);
    监听('change', e => {
      if (e.target.dataset.pkencConflictChoice !== undefined) {
        if (!草.忙 && 同工程() && 选项.可编辑() && 草.冲突审阅) {
          const k = Number(e.target.dataset.pkencConflictChoice);
          if (草.冲突审阅.结果.冲突[k]) {
            if (e.target.value === 'mine' || e.target.value === 'latest') 草.冲突审阅.选择.set(k, e.target.value);
            else 草.冲突审阅.选择.delete(k);
            状态('已记录选择，尚未覆盖草稿；选完所有差异后按「应用所选」。', 'yellow');
          }
        }
        return;
      }
      if (e.target.dataset.pkencBindField) { 绑定输入(e); return; }
      const t = e.target, 键 = t.dataset.pkencField;
      if (!键 || 草.忙 || !同工程() || !选项.可编辑()) return;
      const {i,j} = 位置(t);
      const 行 = 草.列[i];
      if (!行) return;
      const 值 = t.type === 'checkbox' ? (t.checked ? 'yes' : 'no') : t.value;
      if (键 === '类型') {
        if (t.value === 'wild' && 行.敌方队.length > 1) {
          t.value = 行.野生 === false ? 'trainer' : '';
          状态('野生遭遇只能保留一只。请先移除多余宝可梦。');
          return;
        }
        行.野生 = t.value === 'wild' ? true : t.value === 'trainer' ? false : undefined;
      } else if (键 === '身份来源') {
        if (t.value === 'author') 行.训练家 ||= {名:'', 等级:1, 能力:[]};
        else delete 行.训练家;
      } else if (键 === '训练家等级') {
        行.训练家.等级 = Number(t.value);
      } else if (键.startsWith('训练家能力-')) {
        const id = 键.slice('训练家能力-'.length);
        const 原 = 行.训练家.能力 || [];
        行.训练家.能力 = 值 === 'yes' ? [...new Set([...原, id])] : 原.filter(value => value !== id);
      } else if (键.startsWith('机制装备-') || 键.startsWith('训练家装备-')) {
        const 前缀 = 键.startsWith('机制装备-') ? '机制装备-' : '训练家装备-';
        const id = 键.slice(前缀.length);
        const 列 = Array.isArray(行.机制装备) ? 行.机制装备.slice() : [];
        if (值 === 'yes') { if (!列.includes(id)) 列.push(id) }
        else { const k = 列.indexOf(id); if (k >= 0) 列.splice(k, 1) }
        if (列.length) 行.机制装备 = 列; else delete 行.机制装备;
      } else if (j >= 0) {
        改个体(行.敌方队[j], 键, 值);
        更新个体选项(t.closest('[data-pkenc-unit]'), 行.敌方队[j], 键);
      } else if (键 !== '训练家姓名' && !t.readOnly) {
        行[键] = t.value;
      }
      标记修改();
      if (键 === '类型' || 键 === '身份来源') {
        重画();
        聚焦(i, -1, '[data-pkenc-field="' + 键 + '"]');
        return;
      }
      const 行区 = t.closest('[data-pkenc-row]');
      const 摘要 = [行.名, 行.地区, 草.道馆.has(行.id) ? '道馆' : 行.野生 === true ? '野生' : 行.野生 === false ? '训练家' : ''].filter(Boolean);
      行区.querySelector('summary').textContent = 摘要.join(' · ') || '新遭遇';
    });
    监听('click', async e => {
      const 绑钮 = e.target.closest('[data-pkenc-bind-action]');
      if (绑钮) {
        if (绑钮.disabled || 草.忙 || !同工程()) return;
        const {i} = 位置(绑钮), 行 = 草.列[i];
        const 动作 = 绑钮.dataset.pkencBindAction;
        if (动作 === 'go-story' || 动作 === 'go-trainer') {
          const 目标 = 动作 === 'go-story' ? 'story' : 'trainer';
          区.dispatchEvent(new CustomEvent('pokemon-author-navigate', {
            bubbles: true, detail: {目标, 行, 卡, 工程}
          }));
          if (目标 === 'story') {
            if (typeof 切页 === 'function') {
              切页('story');
            } else {
              状态('未找到切页函数，无法打开剧情页。');
            }
          } else {
            const 新建 = 容器.querySelector('[data-bp-tr-add]');
            if (!新建) {
              状态('未找到同页的新建训练家按钮。');
              return;
            }
            for (let 节 = 新建.parentElement; 节; 节 = 节.parentElement) {
              if (节.tagName === 'DETAILS') 节.open = true;
            }
            新建.scrollIntoView({block: 'center', behavior: 'smooth'});
            新建.focus({preventScroll: true});
          }
          return;
        }
        if (!选项.可编辑() || !行) return;
        if (动作 === 'edit-team') {
          聚焦(i, 0, '[data-pkenc-field="物种"]');
          return;
        }
        if (动作 === 'clear-bind') {
          const 期望 = {
            剧情节点: 行.剧情节点, 剧情按钮ID: 行.剧情按钮ID, 剧情按钮: 行.剧情按钮,
            剧情选项ID: 行.剧情选项ID, 开赛: 行.开赛 ? structuredClone(行.开赛) : 行.开赛
          };
          try {
            const 契 = 合同();
            if (!契?.清绑定) throw Error('正式绑定合同缺失，未清除绑定。');
            const 结果 = 契.清绑定(行, {字段: '全部', 期望});
            if (!结果?.好) {
              const 冲突 = Array.isArray(结果?.冲突)
                ? 结果.冲突.map(条目 => 文(条目?.字段).trim()).filter(Boolean) : [];
              throw Error(冲突.length
                ? '清除绑定冲突字段：' + 冲突.join('、') + '；未清除。'
                : '清除绑定失败，未清除。');
            }
            if (草.已保存.has(行)) 草.已保存.add(结果.行);
            草.列[i] = 结果.行;
            标记修改();
            重画();
            绑定状态(i, '绑定已在草稿中清除，队伍未改；尚未保存。', 'yellow');
            聚焦(i, -1, '[data-pkenc-bind-action="clear-bind"]');
          } catch (error) {
            绑定状态(i, '未清除绑定：' + error.message, 'red');
          }
        }
        return;
      }
      const b = e.target.closest('[data-pkenc-action]');
      if (!b || b.disabled || 草.忙 || !同工程() || !选项.可编辑()) return;
      const {i,j} = 位置(b), 行 = 草.列[i];
      switch (b.dataset.pkencAction) {
        case 'recalculate-draft':
          重算当前草稿();
          return;
        case 'use-old-backup':
          继续旧备份();
          return;
        case 'cancel-conflicts':
          取消冲突比较();
          return;
        case 'recover-draft':
          恢复冲突草稿();
          return;
        case 'apply-conflicts':
          应用冲突选择();
          return;
        case 'add-row':
          加遭遇(false);
          return;
        case 'remove-row':
          草.列.splice(i, 1);
          草.开 = new Set([...草.开].filter(k => k !== i).map(k => k > i ? k - 1 : k));
          标记修改();
          重画();
          聚焦(Math.min(i, 草.列.length - 1), -1, 'summary');
          return;
        case 'add-unit':
          行.敌方队.push(新个体());
          标记修改();
          重画();
          聚焦(i, 行.敌方队.length - 1, '[data-pkenc-field="物种"]');
          return;
        case 'remove-unit':
          行.敌方队.splice(j, 1);
          标记修改();
          重画();
          聚焦(i, -1, '[data-pkenc-action="add-unit"]');
          return;
        case 'save':
          break;
        default:
          return;
      }
      if (!草.改) {
        状态('没有待保存的修改');
        return;
      }
      草.忙 = true;
      const 控件 = [...区.querySelectorAll('input,select,button')].map(t => [t, t.disabled]);
      控件.forEach(([t]) => { t.disabled = true; });
      状态('正在保存…');
      try {
        const 当前 = 读取(卡);
        if (JSON.stringify([当前.列, [...当前.道馆]]) !== 草.原文) throw Error(记下冲突());
        for (const 行 of 草.列) {
          const id = 文(行.id).trim();
          行.id = id || 编号();
        }
        let 补, 黄提示 = [];
        if (合同()?.编译详情) {
          const 图 = 根.STORY?.图 || {};
          const 节点们 = Array.isArray(图.节点) ? 图.节点 : [];
          const 连线们 = Array.isArray(图.连线) ? 图.连线 : [];
          // 归一后的绑定校验由正式编译统一执行，避免原始草稿的缺派生版本/ID误阻断保存。
          const 原队伍 = new Map(当前.列.map(行 => [行.id, 行.敌方队]));
          const 允许修改队伍的道馆ID = [...草.道馆].filter(id =>
            JSON.stringify(原队伍.get(id)) !== JSON.stringify(草.列.find(行 => 行.id === id)?.敌方队));
          const 结果 = 合同().编译详情({...当前.模组, 模式: 'pokemon'}, 草.列,
            {节点们, 连线们, 允许修改队伍的道馆ID});
          if (!结果?.好) throw Error(文(结果?.因 || 结果?.详情) || '绑定编译失败，未保存。');
          补 = 结果.补;
          if (!补) throw Error('绑定编译没有返回保存补丁，未保存。');
          黄提示 = (Array.isArray(结果.详情?.问题) ? 结果.详情.问题 : [])
            .filter(问题 => 问题?.级别 === '黄' && 文(问题.话).trim());
        } else {
          throw Error('正式绑定合同缺失，不能回退旧编译以免丢失绑定字段；未保存。');
        }
        await 选项.保存(补);
        if (!同工程()) return;
        const 最新 = 读取(卡);
        草.列 = structuredClone(最新.列);
        草.道馆 = 最新.道馆;
        草.原文 = JSON.stringify([草.列, [...草.道馆]]);
        草.已保存 = new WeakSet(草.列);
        草.改 = false;
        if (草.来自冲突备份) 清冲突备份();
        现场(草, 最新.模组);
        const 提示 = 黄提示.map(问题 => {
          const 遭遇 = 文(问题.名).trim() || 文(问题.id).trim() || '未命名遭遇';
          return '黄提示：' + 遭遇 + '：' + 文(问题.话).trim();
        });
        状态(['已保存，随当前卡导出。', ...提示].join('\n'), 提示.length ? 'yellow' : undefined);
        重画();
      } catch (error) {
        if (同工程()) 状态('尚未保存：' + error.message, 'red');
      } finally {
        草.忙 = false;
        控件.forEach(([t, disabled]) => { t.disabled = disabled; });
      }
    });
  }

  function 添加野生遭遇(容器) {
    try {
      const 控 = 容器 && typeof 容器 === 'object' ? 已挂接.get(容器) : null;
      if (!控) return {ok: false, error: '遭遇界面尚未挂接。'};
      return 控.添加野生();
    } catch (error) {
      return {ok: false, error: error?.message || 文(error) || '添加野生遭遇失败。'};
    }
  }

  根.宝可梦遭遇界面 = {作者段, 挂接, 添加野生遭遇};
})(typeof window !== 'undefined' ? window : globalThis);
