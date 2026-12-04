(function (根) {
  'use strict';

  const 草稿们 = new WeakMap();
  const 安全 = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  const 样式 = `
    [data-pkgym-grid] { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin:8px 0; }
    [data-pkgym] label { display:grid; gap:4px; min-width:0; }
    [data-pkgym] :is(input,select) { width:100%; min-width:0; box-sizing:border-box; }
    [data-pkgym] fieldset { min-width:0; margin:8px 0; border:1px solid var(--line); border-radius:8px; }
    [data-pkgym] p { overflow-wrap:anywhere; }
    [data-pkgym-preview] { margin:8px 0; padding:6px 8px; border:1px solid var(--line); border-radius:8px; }
    [data-pkgym-preview] > summary { cursor:pointer; }
    [data-pkgym-preview] [data-pkgym-preview-badges] { width:auto; min-width:5em; }
    @media(max-width:480px) {
      [data-pkgym-grid] { grid-template-columns:minmax(0,1fr); }
      [data-pkgym] :is(input,select,button) { min-height:44px; }
    }`;

  function 读取(卡) {
    const 模组 = 卡?.战斗模组 || {};
    const 配置 = 根.宝可梦奖励.配置(模组.奖励配置, 根.宝可梦数据.馈赠?.神兽);
    const 登记 = new Map(配置.遭遇表.map(e => [e.id, e]));
    const 道具 = new Map(配置.道具表.map(t => [t.id, t]));
    for (const t of 根.宝可梦奖励.配置().道具表) {
      if (!道具.has(t.id)) 道具.set(t.id, t);
    }
    const 馈赠 = new Set((模组.馈赠登记 || []).map(e => e.id));
    const 候选 = (模组.程序遭遇 || []).filter(e => {
      if (e.野生 !== false || 馈赠.has(e.id) || e.来源神兽原名 || e.主神兽) return false;
      const 奖 = 登记.get(e.id);
      return !奖 || (奖.类型 === '道馆' && 奖.地区 === e.地区);
    });
    return {配置, 登记, 道具, 候选};
  }

  function 载入(当前, id) {
    const 遭遇 = 当前.候选.find(e => e.id === id);
    const 奖励 = 遭遇 ? 当前.登记.get(id) : undefined;
    return {遭遇, 奖励, 指纹:JSON.stringify([遭遇?.id, 遭遇?.名, 遭遇?.地区, 奖励])};
  }

  function 选场(草, 当前, id) {
    const {遭遇, 奖励, 指纹} = 载入(当前, id);
    草.id = 遭遇?.id || '';
    草.指纹 = 指纹;
    草.奖励 = {
      金钱:奖励?.金钱 ?? 0,
      徽章:奖励?.徽章 === undefined ? 0 : Math.min(1, Math.max(0, Math.floor(Number(奖励.徽章) || 0))),
      徽章名:奖励?.徽章名 ?? '',
      关键奖励:structuredClone(奖励?.关键奖励 || [])
    };
    草.改 = false;
  }

  function 取草稿(卡, 工程) {
    const 当前 = 读取(卡);
    let 草 = 草稿们.get(卡);
    if (!草 || 草.工程 !== 工程) {
      草 = {工程, 忙:false, 话:'', 预览徽章:0};
      选场(草, 当前, '');
      草稿们.set(卡, 草);
    } else if (!草.改 && !草.忙) {
      选场(草, 当前, 草.id);
    }
    return {草, 当前};
  }

  function 目录(当前, 地区) {
    return [...当前.道具.values()].filter(t => t.地区 === 地区 && !t.id.startsWith('gift_') && t.mod !== 'mod_legend_gift');
  }

  function 下拉(标签, 键, 候选, 值, 可搜) {
    return '<label>' + 标签 + '<select class="bp-sel" data-pkgym-field="' + 键 + '"' +
      (可搜 ? ' data-reward-selectable' : '') + '>' +
      候选.map(([id, 名]) => '<option value="' + 安全(id) + '"' + (String(id) === String(值) ? ' selected' : '') +
        '>' + 安全(名) + '</option>').join('') + '</select></label>';
  }

  function 道具下拉(标签, 键, 候选, 值) {
    const 共享 = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.选物;
    return '<label>' + 标签 + '<select class="bp-sel" data-pkgym-field="' + 键 + '" data-reward-selectable>' +
      (共享 && typeof 共享.选项 === 'function'
        ? 共享.选项(候选, 值, { 空话: '选择同地区关键道具', 保留无效值: true, 无效尾: '（不可用）' })
        : [['', '选择同地区关键道具'], ...候选].map(([id, 名]) =>
          '<option value="' + 安全(id) + '"' + (String(id) === String(值) ? ' selected' : '') + '>' + 安全(名) + '</option>').join('')) +
      '</select></label>';
  }

  function 数字(标签, 键, 值, 最小, 最大, 步长) {
    return '<label>' + 标签 + '<input class="bp-num" type="number" data-pkgym-field="' + 键 + '" value="' +
      安全(值) + '" min="' + 最小 + '" max="' + 最大 + '" step="' + 步长 + '"></label>';
  }

  function 按钮(键, 名, 禁用 = false) {
    return '<button type="button" class="bp-btn" data-pkgym-act="' + 键 + '"' +
      (禁用 ? ' disabled' : '') + '>' + 名 + '</button>';
  }

  function 规则预览(遭遇, 徽章数) {
    let 规则, 队, 问题, 未加载;
    try {
      if (typeof 根.开赛入口?.道馆预览 === 'function') {
        ({规则, 队, 问题, 未加载} = 根.开赛入口.道馆预览(遭遇, 徽章数) || {});
      } else {
        if (typeof 根.道馆战?.规则 !== 'function' || typeof 根.道馆战?.校验 !== 'function') {
          return '<p class="bp-hint">预览未就绪：缺少道馆战规则或校验接口。</p>';
        }
        规则 = 根.道馆战.规则(徽章数);
        队 = Array.isArray(遭遇.敌方队) ? 遭遇.敌方队 : [];
        问题 = 根.道馆战.校验(队, 规则);
      }
    } catch (error) {
      return '<p class="bp-hint" role="alert">预览未就绪：' + 安全(error.message || error) + '</p>';
    }
    if (未加载) {
      const 细节 = 未加载 === true ? '' : '：' + (Array.isArray(未加载) ? 未加载.join('、') : 未加载);
      return '<p class="bp-hint">预览未就绪，道馆数据尚未加载' + 安全(细节) + '。</p>';
    }
    if (!规则) return '<p class="bp-hint">预览未就绪：接口未返回道馆规则。</p>';
    let html = '<p class="bp-hint">馆主等级：' + 安全(规则.馆主等级 ?? '—') +
      ' · 馆主数量：' + 安全(规则.馆主数量 ?? '—') + ' · 玩家可带：' + 安全(规则.玩家可带 ?? '—') + '</p>';
    if (Array.isArray(队) && 队.length) {
      html += '<p class="bp-hint">预览队伍</p><ol>' + 队.map(员 => {
        if (员 && typeof 员 === 'object') {
          const 名 = 员.名 ?? 员.名称 ?? 员.id ?? '未命名宝可梦';
          const 等级 = 员.等级 ?? 员.级别;
          return '<li>' + 安全(名) + (等级 === undefined ? '' : ' · Lv.' + 安全(等级)) + '</li>';
        }
        return '<li>' + 安全(员) + '</li>';
      }).join('') + '</ol>';
    }
    const 列表 = Array.isArray(问题) ? 问题 : [];
    html += 列表.length ? '<ul>' + 列表.map(题 => '<li>' +
      (题 && typeof 题 === 'object' ? 安全(题.级别 || '提示') + '：' + 安全(题.话) : 安全(题)) + '</li>').join('') + '</ul>'
      : '<p class="bp-hint">校验：未发现问题。</p>';
    return html;
  }

  function 预览区域(草, 遭遇) {
    const 徽章数 = Math.min(7, Math.max(0, Math.floor(Number(草.预览徽章) || 0)));
    return '<details data-pkgym-preview><summary>按徽章预览队伍</summary>' +
      '<label>已获徽章（0–7）<select class="bp-sel" data-pkgym-preview-badges>' +
      Array.from({length:8}, (_, n) => '<option value="' + n + '"' + (n === 徽章数 ? ' selected' : '') + '>' + n + ' 枚</option>').join('') +
      '</select></label><div data-pkgym-preview-result aria-live="polite">' + 规则预览(遭遇, 徽章数) +
      '</div><p class="bp-hint">只读预览，不改变首通奖励。</p></details>';
  }

  function 内容(草, 当前) {
    const 场 = 载入(当前, 草.id);
    const 遭遇 = 场.遭遇;
    const 候选 = 当前.候选.map(e => [e.id, e.名 + ' · ' + e.地区]);
    if (草.id && !遭遇) 候选.push([草.id, 草.id + '（已变更）']);
    const 选择 = 下拉('训练家遭遇', '遭遇', [['','选择已保存的训练家遭遇'], ...候选], 草.id, true);
    if (!遭遇) {
      return 选择 + (草.改 ? 按钮('reset', '放弃修改') : !候选.length
        ? '<p class="bp-hint">请先在「遭遇设置」添加并保存一项训练家遭遇。</p>' : '');
    }
    const {金钱, 徽章, 徽章名, 关键奖励} = 草.奖励;
    const 道具 = 目录(当前, 遭遇.地区).map(t => [t.id, t.名 || t.id]);
    const 奖励行 = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.奖励行;
    return 选择 + '<p class="bp-hint">来源：非野生训练家遭遇 · 发生条件：同地区道馆首通 · 结算：金钱/徽章/关键道具按单件概率 · 道馆编号 ' +
      安全(场.奖励?.道馆ID ?? 遭遇.id) + ' · ' + 安全(遭遇.地区) + ' <span class="bp-tag">道馆首通</span></p><div data-pkgym-grid>' +
      数字('首通金钱', '金钱', 金钱, 0, Number.MAX_SAFE_INTEGER, 1) +
      下拉('徽章奖励', '徽章', [[0,'不发徽章'],[1,'发放 1 枚']], 徽章) +
      '<label>徽章名称（可选）<input type="text" class="bp-txt" data-pkgym-field="徽章名" value="' +
      安全(徽章名) + '"></label></div>' + 预览区域(草, 遭遇) + 关键奖励.map((row, i) => {
      const 百分比 = row.百分比 ?? Number((row.概率 * 100).toPrecision(15));
      if (奖励行 && typeof 奖励行.行 === 'function') {
        return 奖励行.行({
          行包: 'fieldset', 行属性名: 'data-pkgym-row', 行号: i,
          图例: '关键道具', 内包: 'div', 内属性名: 'data-pkgym-grid', 内属性值: true,
          键属性: 'data-pkgym-field',
          道具键: '道具ID', 数量键: '数量', 概率键: '百分比',
          候选: 道具, 道具值: row.道具ID,
          选项配置: { 空话: '选择同地区关键道具', 保留无效值: true, 无效尾: '（不可用）' },
          数量: row.数量, 百分比,
          道具标签: '道具', 数量标签: '数量', 概率标签: '发放概率（%）',
          删除标签: '移除此奖励', 删除属性名: 'data-pkgym-act', 删除键: 'remove'
        });
      }
      return '<fieldset data-pkgym-row="' + i + '"><legend>关键道具</legend><div data-pkgym-grid>' +
        道具下拉('道具', '道具ID', 道具, row.道具ID) + 数字('数量', '数量', row.数量, 1, 99, 1) +
        数字('发放概率（%）', '百分比', 百分比, 0, 100, 'any') +
        '</div>' + 按钮('remove', '移除此奖励') + '</fieldset>';
    }).join('') + '<div class="bp-actions">' + 按钮('add', '添加关键道具', !道具.length) +
      按钮('save', '保存首通奖励') + 按钮('reset', '放弃修改') + '</div>';
  }

  function 编译(当前, 草) {
    const {遭遇, 奖励, 指纹} = 载入(当前, 草.id);
    if (!遭遇 || 指纹 !== 草.指纹) throw Error('该遭遇或奖励已变更，请放弃修改后重新编辑。');
    const 整数 = (value, min, max) => value !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
    const {金钱, 徽章, 徽章名, 关键奖励} = 草.奖励;
    if (!整数(金钱, 0, Number.MAX_SAFE_INTEGER)) throw Error('首通金钱应为非负整数。');
    if (!整数(徽章, 0, 1)) throw Error('请选择是否发放一枚徽章。');
    const 可用道具 = new Set(目录(当前, 遭遇.地区).map(t => t.id));
    const 奖励行 = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.奖励行;
    const 奖品 = 关键奖励.map((row, j) => {
      const 定位 = '关键道具第 ' + (j + 1) + ' 项' + (row.道具ID ? '（' + row.道具ID + '）' : '') + '：';
      if (!可用道具.has(row.道具ID)) throw Error(定位 + '请选择有效的同地区关键道具。');
      if (奖励行 && typeof 奖励行.读 === 'function') {
        return 奖励行.读(row, { 前缀: 定位, 错误: '道具数量须为 1 到 99 的整数，概率须为 0 到 100%。' });
      }
      const {百分比, ...其他} = row;
      const 概率 = 百分比 === undefined ? 其他.概率 : Number(百分比) / 100;
      if (!整数(其他.数量, 1, 99) || 百分比 === '' || !Number.isFinite(概率) || 概率 < 0 || 概率 > 1) {
        throw Error(定位 + '道具数量须为 1 到 99 的整数，概率须为 0 到 100%。');
      }
      return {...其他, 数量:Number(其他.数量), 概率};
    });
    if (!奖励 && !Number(金钱) && !Number(徽章) && !奖品.length) throw Error('请先设置一项首通奖励。');
    const 新奖励 = {...奖励, id:遭遇.id, 地区:遭遇.地区, 类型:'道馆', 道馆ID:奖励?.道馆ID ?? 遭遇.id,
      名:奖励?.名 ?? 遭遇.名, 金钱:Number(金钱), 徽章:Number(徽章), 关键奖励:奖品};
    if (!奖励 && 当前.配置.遭遇表.some(e => e.类型 === '道馆' && e.地区 === 遭遇.地区 && e.道馆ID === 新奖励.道馆ID)) {
      throw Error('该编号已用于同地区的另一个道馆。');
    }
    const 名 = String(徽章名).trim();
    if (名) 新奖励.徽章名 = 名;
    else delete 新奖励.徽章名;
    const 配置 = 当前.配置;
    const 已登记 = new Set(配置.道具表.map(t => t.id));
    for (const {道具ID} of 奖品) {
      if (已登记.has(道具ID)) continue;
      配置.道具表.push(当前.道具.get(道具ID));
      已登记.add(道具ID);
    }
    配置.遭遇表 = 奖励 ? 配置.遭遇表.map(e => e === 奖励 ? 新奖励 : e) : [...配置.遭遇表, 新奖励];
    return 根.宝可梦奖励.配置(配置, 根.宝可梦数据.馈赠?.神兽);
  }

  function 作者段(卡, 工程) {
    try {
      const {草, 当前} = 取草稿(卡, 工程);
      return '<details class="bp-sec bp-sec-in" data-pkgym><summary class="bp-sec-h">道馆首通奖励</summary>' +
        '<div class="bp-sec-b"><style>' + 样式 + '</style>' +
        '<div class="bp-actions"><label>搜索遭遇 / 道具<input type="search" class="bp-txt" data-reward-search placeholder="输入名称或地区筛选"></label></div>' +
        '<div data-pkgym-list>' + 内容(草, 当前) +
        '</div><p class="bp-hint" data-pkgym-status role="status" aria-live="polite">' + 安全(草.话) + '</p></div></details>';
    } catch (error) {
      return '<p role="alert">道馆首通奖励：' + 安全(error.message) + '</p>';
    }
  }

  function 挂接(容器, 选项) {
    const 区 = 容器.querySelector('[data-pkgym]');
    if (!区) return;
    const 卡 = 选项.取卡(), 工程 = 选项.取工程();
    let {草, 当前} = 取草稿(卡, 工程);
    const list = 区.querySelector('[data-pkgym-list]');
    const status = 区.querySelector('[data-pkgym-status]');
    const 同卡 = () => 选项.取卡() === 卡 && 选项.取工程() === 工程;
    const 可改 = () => !草.忙 && 同卡() && 选项.可编辑();
    const 状态 = 话 => {草.话 = status.textContent = 话;};
    function 应用筛选() {
      const G = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.选物;
      const 词 = (区.querySelector('[data-reward-search]') || {}).value || '';
      if (G && typeof G.筛选 === 'function') G.筛选(区, 词);
    }
    const 重画 = () => {list.innerHTML = 内容(草, 当前); 应用筛选();};
    const 标记修改 = () => {草.改 = true; 状态('尚未保存');};

    区.addEventListener('pokemon-author-saved', () => {
      if (!区.isConnected || !同卡() || 草.忙 || 草.改) return;
      ({草, 当前} = 取草稿(卡, 工程));
      重画();
    });
    function 改字段(e) {
      const t = e.target;
      if (t.hasAttribute && t.hasAttribute('data-reward-search')) {
        if (e.type === 'input') 应用筛选();
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-pkgym-preview-badges')) {
        if (e.type !== 'change') return;
        草.预览徽章 = Math.min(7, Math.max(0, Math.floor(Number(t.value) || 0)));
        const 结果 = t.closest('[data-pkgym-preview]')?.querySelector('[data-pkgym-preview-result]');
        const 遭遇 = 载入(当前, 草.id).遭遇;
        if (结果 && 遭遇) 结果.innerHTML = 规则预览(遭遇, 草.预览徽章);
        return;
      }
      const 键 = t.dataset.pkgymField;
      if (!键 || !可改() || (e.type === 'input' && t.tagName === 'SELECT')) return;
      if (键 === '遭遇') {
        if (草.改) {
          t.value = 草.id;
          状态('请先保存或放弃当前修改。');
          return;
        }
        当前 = 读取(卡);
        选场(草, 当前, t.value);
        重画();
        list.querySelector('[data-pkgym-field="遭遇"]').focus();
        状态('');
        return;
      }
      const 行 = t.closest('[data-pkgym-row]');
      const 对象 = 行 ? 草.奖励.关键奖励[Number(行.dataset.pkgymRow)] : 草.奖励;
      对象[键] = t.value;
      标记修改();
    }
    区.addEventListener('input', 改字段);
    区.addEventListener('change', 改字段);
    区.addEventListener('click', async e => {
      const b = e.target.closest('[data-pkgym-act]');
      if (!b || b.disabled || !可改()) return;
      const 奖品 = 草.奖励.关键奖励;
      switch (b.dataset.pkgymAct) {
        case 'add':
          奖品.push({道具ID:'', 数量:1, 百分比:100});
          标记修改();
          重画();
          list.querySelector('[data-pkgym-row="' + (奖品.length - 1) + '"] select')?.focus();
          return;
        case 'remove':
          奖品.splice(Number(b.closest('[data-pkgym-row]').dataset.pkgymRow), 1);
          标记修改();
          重画();
          list.querySelector('[data-pkgym-act="add"]')?.focus();
          return;
        case 'reset':
          当前 = 读取(卡);
          选场(草, 当前, 草.id);
          重画();
          list.querySelector('[data-pkgym-field="遭遇"]').focus();
          状态('已载入已保存的奖励设置。');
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
      const 控件 = [...区.querySelectorAll('input,select,button')].filter(t => !t.disabled);
      控件.forEach(t => {t.disabled = true;});
      状态('正在保存…');
      try {
        当前 = 读取(卡);
        await 选项.保存({奖励配置:编译(当前, 草)});
        if (!同卡()) return;
        当前 = 读取(卡);
        选场(草, 当前, 草.id);
        重画();
        list.querySelector('[data-pkgym-act="save"]')?.focus();
        状态('已保存，随当前卡导出。');
      } catch (error) {
        if (同卡()) 状态('尚未保存：' + error.message);
      } finally {
        草.忙 = false;
        控件.forEach(t => {t.disabled = false;});
      }
    });
  }

  根.宝可梦道馆奖励界面 = {作者段, 挂接};
})(typeof window === 'undefined' ? globalThis : window);
