/* PC统一保存入口。应用效果与保存既有配置是两个明确范围，共用结果核验。 */
var 美化保存范围 = 'current';
var 美化保存中 = null;
var 美化保存提示 = '';
var 美化重读中 = null;

function 美化保存控件HTML() {
  var item = (APPS.items || [])[APPS_选];
  if (!item) 美化保存范围 = 'project';
  return '<section data-appearance-save="1">' + 美化保存界面.HTML({ 范围: 美化保存范围, 有当前应用: !!item,
    当前名称: item ? item.标题 : '', 忙: !!美化保存中, 读取受阻: !!(STORE.应用读失败 || 美化重读中),
    重读中: !!美化重读中, 提示: STORE.应用读失败 ? '页面效果尚未读回。' + STORE.应用读失败 : 美化保存提示 }) + '</section>';
}

function 美化保存刷新() {
  var node = document.querySelector('[data-appearance-save]');
  if (!node) return;
  var 焦点 = node.contains(document.activeElement) ? document.activeElement.id : '';
  node.outerHTML = 美化保存控件HTML();
  var 新焦点 = 焦点 && document.getElementById(焦点);
  if (新焦点 && !新焦点.disabled) 新焦点.focus({ preventScroll: true });
}

function 美化效果均已应用() {
  return (APPS.items || []).every(function (item) {
    if (!item) return true;
    var 规则 = REGEX_RULES.find(function (r) { return r && (r.fromApp === item.id || r.id === 'ap-' + item.id); });
    if (!规则) return false;
    try {
      var 预期 = app出规则(item);
      return Object.keys(预期).every(function (k) { return JSON.stringify(预期[k]) === JSON.stringify(规则[k]); });
    } catch (e) { return false; }
  });
}

function 美化保存执行(范围, 索引) {
  if (STORE.应用读失败 || 美化重读中) return Promise.resolve(false);
  if (美化保存中) return 美化保存中;
  if (范围 !== 'current' && 范围 !== 'project') return Promise.resolve(false);
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 原应用 = JSON.stringify(APPS), 原正则 = JSON.stringify(REGEX_RULES);
  var 待办 = typeof 待应用 !== 'undefined' ? 待应用.取('apps') : null;
  var 同工程 = function () { return STORE.project === 工程 && STORE.vault === 仓; };
  美化保存提示 = '正在保存，请稍候。';
  // 延迟到微任务，保证首个调用先登记in-flight，再允许下一次点击。
  美化保存中 = Promise.resolve().then(async function () {
    if (!STORE.live) throw new Error('尚未连接工程服务，未保存到工程。');
    if (!同工程()) throw new Error('工程已变化，请重新保存。');
    if (范围 === 'project' && typeof 制作区 !== 'undefined' && 制作区.冻结原因) {
      var 冻因 = 制作区.冻结原因();
      if (冻因) throw new Error(冻因);
    }
    if (范围 === 'current' && !app导出(索引, true, true)) throw new Error('当前页面效果未生成，请检查模板与参数。');
    原应用 = JSON.stringify(APPS); 原正则 = JSON.stringify(REGEX_RULES);
    var 报 = await 一键落库(范围 === 'current' ? ['应用项', '正则'] : null);
    if (!同工程()) return false;
    美化保存提示 = 报.ok ? '已保存：' + 报.写了.join('、') :
      '部分内容未保存：' + 报.没写成.join('；') + (报.写了.length ? '。已保存：' + 报.写了.join('、') : '');
    if (报.ok && 范围 === 'current' && JSON.stringify(APPS) === 原应用 && JSON.stringify(REGEX_RULES) === 原正则 && 美化效果均已应用()) {
      var 现 = typeof 待应用 !== 'undefined' ? 待应用.取('apps') : null;
      if (待办 && 现 && 现.时间 === 待办.时间 && 现.应用 === 待办.应用) 待应用.清('apps');
    }
    return 报.ok;
  }).catch(function (e) {
    if (同工程()) 美化保存提示 = '未完成保存：' + String(e.message || e);
    return false;
  }).finally(function () {
    美化保存中 = null;
    if (同工程()) { 美化落库话 = 美化保存提示; 美化保存刷新(); }
  });
  美化保存刷新();
  return 美化保存中;
}

document.addEventListener('change', function (e) {
  if (e.target.id !== 'appearance-save-scope') return;
  if (美化保存中) { e.target.value = 美化保存范围; return; }
  if (e.target.value === 'current' || e.target.value === 'project') {
    美化保存范围 = e.target.value; 美化保存提示 = ''; 美化保存刷新();
  }
});
document.addEventListener('click', function (e) {
  if (e.target.closest('#appearance-apps-retry')) {
    if (美化重读中 || !STORE.应用读失败) return;
    var 工程 = STORE.project, 仓 = STORE.vault;
    美化保存提示 = '正在读取页面效果。';
    美化重读中 = STORE.loadApps();
    美化保存刷新();
    美化重读中.then(function (r) {
      美化重读中 = null;
      if (STORE.project !== 工程 || STORE.vault !== 仓 || r.stale) return;
      if (r.ok) 美化保存提示 = '效果已读回，请核对后再保存。';
      var 回焦 = document.activeElement === document.body || document.activeElement?.id === 'appearance-apps-retry';
      if (r.ok) renderApps(); else 美化保存刷新();
      if (回焦) document.getElementById(r.ok ? 'appearance-save-run' : 'appearance-apps-retry')?.focus({preventScroll:true});
    });
    return;
  }
  if (e.target.closest('#appearance-save-run')) 美化保存执行(美化保存范围, APPS_选);
});
