/* PC导图AI任务唯一入口：选择不执行、不重画画布；执行先出建议，采纳才写。 */
var 导图任务接线 = (function () {
  var 当前 = 'generate';

  function 取STORY() {
    try { return (typeof STORY !== 'undefined') ? STORY : null; } catch (e) { return null; }
  }
  function 文本(值) { return 值 == null ? '' : String(值); }
  function 节点们() {
    var s = 取STORY();
    return (s && s.图 && Array.isArray(s.图.节点)) ? s.图.节点 : [];
  }
  function 连线们() {
    var s = 取STORY();
    return (s && s.图 && Array.isArray(s.图.连线)) ? s.图.连线 : [];
  }
  function 找节点(id) {
    if (id == null || id === '') return null;
    var ns = 节点们();
    for (var i = 0; i < ns.length; i++) if (ns[i] && String(ns[i].id) === String(id)) return ns[i];
    return null;
  }
  function 找连线(id) {
    if (id == null || id === '') return null;
    var ls = 连线们();
    for (var i = 0; i < ls.length; i++) if (ls[i] && String(ls[i].id) === String(id)) return ls[i];
    return null;
  }
  function 段信息(id) {
    var s = 取STORY(), 轴 = (s && s.图 && Array.isArray(s.图.时间轴)) ? s.图.时间轴 : [];
    for (var i = 0; i < 轴.length; i++) {
      if (轴[i] && String(轴[i].id) === String(id)) return { 段: 轴[i], 序: i + 1 };
    }
    return null;
  }
  function 上下文快照() {
    var s = 取STORY(), 选中 = s ? 文本(s.选中) : '';
    var n = 找节点(选中), l = !n ? 找连线(选中) : null;
    var 文 = '当前：全图（未选中事件）', 事件 = '', 段 = '';
    if (n) {
      文 = '当前：事件「' + 文本(n.标题 || n.id) + '」';
      事件 = 文本(n.标题 || n.id);
      var 段id = (n.时间 && typeof n.时间 === 'object') ? n.时间.段 : '';
      var 段o = 段id ? 段信息(段id) : null;
      if (段o) {
        段 = 文本(段o.段.名);
        文 += ' · 第 ' + 段o.序 + ' 段「' + (段 || '未命名') + '」';
      }
    } else if (l) {
      var a = 找节点(l.从), b = 找节点(l.到);
      事件 = '连线 ' + 文本(a && a.标题 || l.从) + ' → ' + 文本(b && b.标题 || l.到);
      文 = '当前：' + 事件;
    }
    return { 文本: 文, 选中: 选中, 事件: 事件, 段: 段 };
  }
  function 绑定快照() {
    try { return (typeof 导图生成当前绑定 === 'function') ? 导图生成当前绑定() : null; } catch (e) { return null; }
  }
  function 同绑定(a, b) {
    try { return (typeof 导图生成同绑定 === 'function') && 导图生成同绑定(a, b); } catch (e) { return false; }
  }
  function 捕捉上下文(任务) {
    var s = 取STORY();
    return {
      任务: 文本(任务),
      绑定: 绑定快照(),
      选中: s ? 文本(s.选中) : '',
      时间: Date.now()
    };
  }
  function 上下文可写(上下文) {
    if (!上下文) return '';
    var 现 = 绑定快照();
    if (!上下文.绑定 || !现 || !同绑定(上下文.绑定, 现)) return '工程或导图已变化，请重新生成后再采纳。';
    var s = 取STORY(), 选 = s ? 文本(s.选中) : '';
    if (文本(上下文.选中) !== 选) return '选中项已变，请重新生成后再采纳。';
    return '';
  }
  function 当前忙() {
    var s = 取STORY();
    return !!(s && (s.生成中 || s.重生中 || s.增量中 || s.检查中 || s.排轴中 || s.AI修复中));
  }
  function 本任务忙() {
    var s = 取STORY();
    if (!s) return false;
    if (当前 === 'generate' || 当前 === 'reroll') return !!(s.生成中 || s.重生中);
    if (当前 === 'append') return !!s.增量中;
    if (当前 === 'axis') return !!s.排轴中;
    if (当前 === 'fix') return !!s.AI修复中;
    if (当前 === 'check') return !!s.检查中;
    return false;
  }
  function 提示(文) {
    var s = 取STORY();
    if (s) s.提示 = 文;
    if (typeof renderStorymap === 'function') renderStorymap();
    else 刷新();
  }
  function 汇总建议(源) {
    var 行 = Array.isArray(源.行) ? 源.行 : [];
    var 待 = 行.filter(function (x) { return x && !x.已应用; });
    var 选中 = 待.filter(function (x) { return !!x.选; });
    var 全 = 待.length > 0 && 选中.length === 待.length;
    var 半 = 选中.length > 0 && !全;
    return {
      状态: 源.只读 ? 'readonly' : (行.length ? 'ready' : 'none'),
      标题: 源.标题 || 'AI 建议',
      来源: 源.来源 || '',
      说明: 源.说明 || '',
      提示: 源.提示 || '',
      行: 行,
      只读: !!源.只读,
      可采纳: !!源.可采纳 && 选中.length > 0 && !源.只读 && !源.忙,
      采纳禁用: 源.采纳禁用 || (源.忙 ? 'AI 正在处理，请稍候。' : ''),
      可放弃: !!源.可放弃 && !源.只读,
      待数: 待.length,
      选数: 选中.length,
      全选: 全,
      半选: 半,
      草上下文: 源.草上下文 || null
    };
  }
  function 生成建议() {
    if (typeof 取导图生成草稿 !== 'function') return null;
    var 草 = 取导图生成草稿();
    if (!草 || !Array.isArray(草.项) || !草.项.length) {
      if (本任务忙()) return { 状态: 'busy', 标题: '导图建议', 来源: '生成', 说明: 'AI 正在生成建议，还没有写入导图。' };
      return null;
    }
    var 行 = 草.项.map(function (x) {
      if (!x) return null;
      var 释 = 文本(x.说明);
      if (!释 && x.重写) 释 = '重写已有节点';
      if (!释 && x.变量应登记 && !x.变量已登记) 释 = '采纳后登记变量';
      if (!释 && x.正文应绑 && !x.正文已落盘) 释 = '采纳后绑定正文';
      return {
        id: x.id, 类: x.类别, 名称: x.名称,
        说明: 释, 原因: x.原因,
        选: !!x.选, 已应用: !!x.已应用
      };
    }).filter(Boolean);
    return 汇总建议({
      标题: '导图建议', 来源: '生成',
      说明: '下面是建议，还没有写入导图。',
      行: 行, 草上下文: 草.上下文,
      可采纳: true, 可放弃: true, 忙: 本任务忙()
    });
  }
  function 排轴建议() {
    if (typeof 取排轴草稿 !== 'function') return null;
    var 草 = 取排轴草稿();
    if (!草 || !Array.isArray(草.行) || !草.行.length) {
      if (本任务忙()) return { 状态: 'busy', 标题: '排轴建议', 来源: '整理时间轴', 说明: 'AI 正在整理时间轴，还没有写入导图。' };
      return null;
    }
    var 行 = 草.行.map(function (x) {
      if (!x) return null;
      return {
        id: x.id,
        类: x.类 === '段' ? '时间段' : '事件',
        名称: x.名称,
        说明: x.说明,
        原因: x.原因,
        选: !!x.选,
        已应用: !!x.已应用
      };
    }).filter(Boolean);
    return 汇总建议({
      标题: '排轴建议', 来源: 文本(草.来源) || '整理时间轴',
      说明: '先出分段与事件归属；还没有写入导图。',
      行: 行, 草上下文: 草.上下文,
      可采纳: true, 可放弃: true, 忙: !!草.忙
    });
  }
  function 修复建议() {
    if (typeof 取体检修复草稿 !== 'function') return null;
    var 草 = 取体检修复草稿();
    var 行源 = (草 && Array.isArray(草.行)) ? 草.行 : [];
    var 行 = 行源.map(function (x) {
      if (!x) return null;
      return {
        id: x.id, 类: x.类, 名称: x.名称,
        说明: x.说明, 原因: x.原因,
        选: !!x.选, 已应用: !!x.已应用
      };
    }).filter(Boolean);
    if (!行.length) {
      if (本任务忙()) return { 状态: 'busy', 标题: '修复建议', 来源: '按体检', 说明: 'AI 正在生成修复建议，还没有写入导图。' };
      if (草 && 草.原文) {
        return {
          状态: 'readonly', 标题: '修复建议', 来源: '按体检',
          说明: 'AI 原文已保留供人工复核；没有可自动写入的建议。',
          行: [], 只读: true, 提示: '仅查看，不写入导图。'
        };
      }
      return null;
    }
    return 汇总建议({
      标题: '修复建议', 来源: '按体检',
      说明: '下面是建议，还没有写入导图。',
      行: 行, 草上下文: 草.上下文,
      可采纳: true, 可放弃: true, 忙: !!(取STORY() && 取STORY().AI修复中)
    });
  }
  function 增量建议() {
    if (typeof 取增量草稿 !== 'function') return null;
    var 草 = 取增量草稿();
    if (!草 || !Array.isArray(草.行) || !草.行.length) {
      if (本任务忙()) return { 状态: 'busy', 标题: '追加建议', 来源: '追加新事件', 说明: 'AI 正在生成追加建议，还没有写入导图。' };
      return null;
    }
    var 行 = 草.行.map(function (x) {
      if (!x) return null;
      return {
        id: x.id, 类: x.类, 名称: x.名称,
        说明: x.说明, 原因: x.原因,
        选: !!x.选, 已应用: !!x.已应用
      };
    }).filter(Boolean);
    return 汇总建议({
      标题: '追加建议', 来源: '追加新事件',
      说明: '下面是新增建议；采纳后只加不改，现有节点与连线不动。',
      行: 行, 草上下文: 草.上下文,
      可采纳: true, 可放弃: true, 忙: !!草.忙
    });
  }
  function 检查建议() {
    var s = 取STORY();
    if (s && s.检查中) return { 状态: 'busy', 标题: '剧情疑点', 来源: '检查剧情逻辑', 说明: 'AI 正在检查，还没有写入导图。' };
    if (!s || !s.检查完成) return null;
    var 问 = Array.isArray(s.问题) ? s.问题 : [];
    var 行 = 问.map(function (x, i) {
      if (!x) return null;
      return {
        id: 'q' + i, 类: 文本(x.级别) || '疑',
        名称: 文本(x.对象) || '（未指对象）',
        说明: 文本(x.说明), 原因: '',
        选: false, 已应用: true
      };
    }).filter(Boolean);
    return {
      状态: 'readonly', 标题: '剧情疑点', 来源: '检查剧情逻辑',
      说明: 'AI 只列疑点，不自动判错，也不写导图。',
      行: 行, 只读: true,
      提示: 行.length ? ('共 ' + 行.length + ' 条疑点；仅查看，不写入导图。') : 'AI 看完了：没挑出毛病。'
    };
  }
  function 缺失建议() {
    var s = 取STORY();
    var 文 = 文本(s && s.导图缺失提示词);
    if (!文) return null;
    if (s.导图缺失绑定 && !同绑定(s.导图缺失绑定, 绑定快照())) return null;
    return {
      状态: 'readonly', 标题: '补写词条提示', 来源: '生成补写词条提示',
      说明: '提示词已生成，还没有写入导图。复制后自行补入，或再回到这个事件。',
      行: [], 只读: true,
      提示: '仅查看，不写入导图。'
    };
  }
  function 当前建议() {
    try {
      if (当前 === 'generate' || 当前 === 'reroll') return 生成建议();
      if (当前 === 'append') return 增量建议();
      if (当前 === 'axis') return 排轴建议();
      if (当前 === 'fix') return 修复建议();
      if (当前 === 'check') return 检查建议();
      if (当前 === 'missing') return 缺失建议();
    } catch (e) {}
    return null;
  }
  function 配置() {
    var 前 = 导图生成前提(), 节点 = 节点们();
    var 未锁 = 节点.filter(function (n) { return !STORY.锁 || !STORY.锁[n.id]; }).length;
    var 缺 = 缺词条节点().length;
    var 忙 = 当前忙();
    var 选中id = String(STORY.选中 || '');
    var 范围 = '整卡';
    if (节点.length) { try { 范围 = 当前体检范围() || '整卡'; } catch (e) { 范围 = '整卡'; } }
    var 只读 = !节点.length || 范围 === '整卡' || (范围 === '节点' && !选中id);
    var 问题数 = 只读 ? 0 : ((取范围体检(false) || {}).清单 || []).length;
    var 上下文 = 上下文快照();
    var 建议 = 当前建议();
    if (建议 && 建议.草上下文) {
      var 警 = 上下文可写(建议.草上下文);
      if (警) {
        上下文.警告 = 警;
        建议.可采纳 = false;
        建议.采纳禁用 = 警;
        建议.提示 = 警;
      }
    }
    return {当前: 当前, 忙: 忙, 忙文: 'AI任务处理中…', 上下文: 上下文, 建议: 建议, 选项: [
      {值:'generate', 名称:'按设定生成导图（先出建议）', 说明:前.能 ? '生成时间轴、事件与连线，保留已有内容；先出建议，采纳后才写入。会使用AI额度。' : '暂不可用：'+前.差.join('；'), 禁用:!前.能},
      {值:'append', 名称:'追加新事件（先出建议）', 说明:'选择接续位置后只添加新事件，保留已有内容；先出建议，采纳后才写入。会使用AI额度。'},
      {值:'reroll', 名称:'重写未锁定部分', 说明:'重新生成未锁定的事件与连线；锁定内容保留，先出建议，采纳后才写入。会使用AI额度。', 禁用:!未锁},
      {值:'axis', 名称:'整理时间轴（保留绝对锚定）', 说明:'按事件安排时间，保留绝对锚定的时间位置；先出建议，采纳后才写入。会使用AI额度。', 禁用:!节点.length},
      {值:'check', 名称:'检查剧情逻辑（只报疑点）', 说明:'列出剧情疑点供你判断，不自动判错，也不写入导图。会使用AI额度。', 禁用:!节点.length},
      {值:'missing', 名称:'生成补写词条提示', 说明:'为缺少词条的节点生成提示词，复制给AI后再补入内容；不写入导图。', 禁用:!缺},
      {值:'fix', 名称:'按体检给出修复建议', 说明:!节点.length ? '暂无导图，无法按体检给出修复建议。' : (范围 === '整卡' ? '整卡体检为只读查看；请切换到全图或选中单个节点后发起修复。' : (范围 === '节点' && !选中id ? '节点体检需先选中单个节点，选中后可发起修复。' : '依据' + (范围 === '全图' ? '全图' : '当前节点') + '的 ' + 问题数 + ' 项体检问题给出修复建议；先出建议，采纳后才写入。会使用AI额度。')), 禁用:只读 || !问题数}
    ]};
  }
  function HTML() { return 导图任务选择.HTML(配置()); }
  function 刷新() {
    var 盒 = document.querySelector('[data-story-task-slot]');
    if (!盒) return;
    盒.innerHTML = HTML();
  }
  function 让选择可见(选择) {
    if (!选择) return;
    try { 选择.focus({preventScroll:true}); } catch (e) { try { 选择.focus(); } catch (e2) {} }
    try {
      var r = 选择.getBoundingClientRect ? 选择.getBoundingClientRect() : null;
      var 视高 = window.innerHeight || document.documentElement.clientHeight || 0;
      var 视宽 = window.innerWidth || document.documentElement.clientWidth || 0;
      var 已露出 = !!(r && r.top >= 0 && r.left >= 0 && r.bottom <= 视高 && r.right <= 视宽);
      if (!已露出 && 选择.scrollIntoView) 选择.scrollIntoView({block:'center', inline:'nearest'});
    } catch (e3) {
      try { if (选择.scrollIntoView) 选择.scrollIntoView(); } catch (e4) {}
    }
  }
  function 执行() {
    var 配 = 配置(), 选 = 配.选项.filter(function (x) { return x.值 === 当前; })[0];
    if (配.忙 || !选 || 选.禁用) return false;
    var 操作 = {generate:导图一键生成, append:开增量框, reroll:摇一次,
      axis:导图AI排轴, check:导图AI检查, missing:让AI补缺词条, fix:体检AI修};
    try {
      if (当前 === 'append') {
        STORY.导图AI建议任务 = 'append';
        if (typeof 开增量框 === 'function') 开增量框();
      } else if (操作[当前]) 操作[当前]();
    } catch (e) {
      提示('执行失败：' + ((e && e.message) || e));
      return false;
    }
    刷新();
    return true;
  }
  function 设置当前(值) {
    if (!值) return false;
    当前 = String(值);
    刷新();
    return true;
  }
  function 预选修复() {
    当前 = 'fix';
    刷新();
    var 选择 = document.getElementById('story-task-select');
    if (选择) 让选择可见(选择);
    return true;
  }
  function 切换行(id, 选) {
    if (当前 === 'generate' || 当前 === 'reroll') {
      if (typeof 选导图生成行 === 'function') { 选导图生成行(id, !!选); return true; }
    } else if (当前 === 'axis') {
      if (typeof 选择排轴行 === 'function') { 选择排轴行(id, !!选); 刷新(); return true; }
    } else if (当前 === 'fix') {
      if (typeof 选择体检修复行 === 'function') { 选择体检修复行(id, !!选); 刷新(); return true; }
    } else if (当前 === 'append') {
      if (typeof 选择增量行 === 'function') { 选择增量行(id, !!选); 刷新(); return true; }
    }
    return false;
  }
  function 全选(选) {
    if (当前 === 'generate' || 当前 === 'reroll') {
      if (typeof 全选导图生成行 === 'function') { 全选导图生成行(!!选); return true; }
    } else if (当前 === 'axis') {
      if (typeof 全选排轴行 === 'function') { 全选排轴行(!!选); 刷新(); return true; }
    } else if (当前 === 'fix') {
      if (typeof 全选体检修复行 === 'function') { 全选体检修复行(!!选); 刷新(); return true; }
    } else if (当前 === 'append') {
      if (typeof 全选增量行 === 'function') { 全选增量行(!!选); 刷新(); return true; }
    }
    return false;
  }
  function 放弃() {
    var 成 = false;
    try {
      if (当前 === 'generate' || 当前 === 'reroll') 成 = (typeof 放弃导图生成草稿 === 'function') ? 放弃导图生成草稿() : false;
      else if (当前 === 'axis') 成 = (typeof 放弃排轴草稿 === 'function') ? 放弃排轴草稿() : false;
      else if (当前 === 'fix') 成 = (typeof 放弃体检修复草稿 === 'function') ? 放弃体检修复草稿() : false;
      else if (当前 === 'append') 成 = (typeof 放弃增量草稿 === 'function') ? 放弃增量草稿() : false;
    } catch (e) { 成 = false; }
    if (typeof renderStorymap === 'function') renderStorymap(); else 刷新();
    return 成;
  }
  async function 采纳() {
    var 建 = 当前建议();
    if (!建 || 建.只读) return false;
    var 因 = 上下文可写(建.草上下文);
    if (因) { 提示(因); return false; }
    var 果 = null;
    try {
      if (当前 === 'generate' || 当前 === 'reroll') {
        if (typeof 应用导图生成所选 === 'function') 果 = await 应用导图生成所选();
      } else if (当前 === 'axis') {
        if (typeof 应用排轴所选 === 'function') 果 = await 应用排轴所选();
      } else if (当前 === 'fix') {
        if (typeof 应用体检修复所选 === 'function') 果 = await 应用体检修复所选();
      } else if (当前 === 'append') {
        if (typeof 应用增量所选 === 'function') 果 = await 应用增量所选();
      }
    } catch (e) {
      提示('采纳失败：' + ((e && e.message) || e));
      return false;
    }
    if (typeof renderStorymap === 'function') renderStorymap(); else 刷新();
    return !!(果 && 果.ok !== false);
  }
  document.addEventListener('change', function (e) {
    if (!e.target || e.target.id !== 'story-task-select') return;
    var 配 = 配置(), 值 = e.target.value;
    if (配.忙 || !配.选项.some(function (x) { return x.值 === 值 && !x.禁用; })) { 刷新(); return; }
    当前 = 值; 刷新();
    var 选择 = document.getElementById('story-task-select');
    if (选择) 让选择可见(选择);
  });
  document.addEventListener('click', function (e) {
    var 按钮 = e.target.closest && e.target.closest('[data-story-task-run]');
    if (!按钮 || 按钮.disabled) return;
    // 使用当前DOM选择值，包含无效旧选项自动回退后的显示值。
    var 选择 = document.getElementById('story-task-select');
    if (选择) 当前 = 选择.value;
    执行();
  });
  document.addEventListener('change', function (e) {
    var t = e.target, 动作 = t && t.getAttribute ? t.getAttribute('data-story-sug') : '';
    if (动作 === 'toggle') {
      切换行(t.getAttribute('data-story-sug-id'), !!t.checked);
    } else if (动作 === 'all') {
      全选(!!t.checked);
    }
  });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-story-sug]') : null;
    if (!b || b.disabled) return;
    var 动作 = b.getAttribute('data-story-sug');
    if (动作 === 'apply') {
      e.preventDefault();
      采纳();
    } else if (动作 === 'drop') {
      e.preventDefault();
      放弃();
    }
  });
  return {HTML:HTML, 配置:配置, 执行:执行, 预选修复:预选修复, 设置当前:设置当前,
    刷新:刷新, 采纳:采纳, 放弃:放弃, 切换行:切换行, 全选:全选,
    捕捉上下文:捕捉上下文, 上下文可写:上下文可写};
})();

function 导图建议捕捉上下文(任务) {
  try { return 导图任务接线.捕捉上下文(任务); } catch (e) { return null; }
}
function 导图建议上下文可写(上下文) {
  try { return 导图任务接线.上下文可写(上下文); } catch (e) { return ''; }
}
