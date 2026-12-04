/* ============================================================
   backups.js · 工程备份（备份列表 / 预览清单 / 还原）
   ------------------------------------------------------------
   用户 2026-10-18：「给工作室加工程备份 / 还原入口，让作者能看到
   右上角『已保存』到底存到哪、以及从哪里读回历史备份。」

   背景（磁盘上一直是这样的，只是没有入口）：
     · 「已保存」写的都是工程里的数据 —— 条目在 vault/entries/，
       卡信息 / 变量 / 开场白 / 正则库也都在 vault 下；
     · 写卡 / 清空 / 写整卡之前，工作台会把**整个工程**拷一份到
       projects/<工程>/.backup-<时间戳>/（同级整份拷贝）；
     · 在那之前，作者只能去翻文件夹 —— 这一页就是那个入口。

   两件事分开做：
     预览清单 —— 只问「会覆盖什么」，一个字节都不写；
     还  原   —— 先整份备份当前数据，再覆盖成选中的那份。
   2026-10-30 补第三件：**删除**（作者截图：「你这保存怎么没有删除按键？」）——
   删的是「旧版本」这一份目录，工程里现在的数据一个字都不碰。
   ============================================================ */

var BACKUP = {
  读中: false,
  读过了: false,
  错: '',
  信息: null,      /* GET /api/backups 的整份回答（工程 / 路径 / 份数） */
  列表: [],        /* 每份备份：{ 目录名, 时间, 词条数, 有storymap, 体积MB, 可还原 } */
  预览: {},        /* 目录名 → 预演结果（点过「预览清单」才有） */
  忙: false,       /* 还原进行中 —— 按钮要挡住，别点两次 */
  提示: ''         /* 还原完留一句（比 toast 活得久） */
};

/* ============================================================
   ① 读列表
   ============================================================ */
function 读备份列表(再画) {
  if (BACKUP.读中) return;
  BACKUP.读中 = true;
  fetch('/api/backups', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      BACKUP.读中 = false;
      if (!d || !d.ok) {
        BACKUP.错 = String((d && d.error) || '服务端没回话');
        BACKUP.读过了 = true;
        if (再画 !== false) 画工程备份();
        return;
      }
      BACKUP.错 = '';
      BACKUP.读过了 = true;
      BACKUP.信息 = d;
      BACKUP.列表 = d.备份 || [];
      if (再画 !== false) 画工程备份();
    })
    .catch(function (e) {
      BACKUP.读中 = false;
      BACKUP.读过了 = true;
      BACKUP.错 = '连不上工作台（' + String((e && e.message) || e) + '）';
      if (再画 !== false) 画工程备份();
    });
}

/* ============================================================
   ② 开关面板
   ============================================================ */
function 开工程备份() {
  关其他面板('backuppanel');
  var el = document.getElementById('backuppanel');
  if (el) el.className = 'params';
  画工程备份();
  读备份列表();
}
function 关工程备份() {
  var el = document.getElementById('backuppanel');
  if (el) el.className = 'params hidden';
}

/* ============================================================
   ③ 画：路径 + 列表
   ============================================================ */
function 备份路径行(名, 路) {
  return '<div class="pnote" style="padding:4px 0"><b>' + esc(名) + '</b>：' +
    '<span style="font-family:ui-monospace,Consolas,monospace;word-break:break-all">' +
    esc(路) + '</span></div>';
}

function 备份预览块(预) {
  var h = '<div class="pnote" style="margin:0 0 10px 0;border-left:3px solid var(--accent,#e0713a);border-radius:6px">';
  if (!预 || !预.ok) {
    h += '这份备份读不出清单：' + esc((预 && 预.error) || '不知道为啥') + ' —— 先别还原它。';
    return h + '</div>';
  }
  h += '<b>如果还原这一份：</b><br>';
  h += '现在 vault 里的 <b>' + (预.会覆盖.词条数 || 0) + '</b> 条词条、' +
    (预.会覆盖.文件数 || 0) + ' 个文件' +
    (预.会覆盖.有storymap ? '、一份导图' : '、没有导图') + '会被换掉。<br>';
  h += '换成这份备份的 <b>' + (预.备份里有.词条数 || 0) + '</b> 条词条' +
    (预.备份里有.有storymap ? '、一份导图' : '、没有导图') +
    (预.备份里有.有card ? '、卡信息' : '、没有卡信息（会保留现在的卡名）') + '。<br>';
  h += '会保留：' + esc((预.会保留 || []).join('、')) + '。<br>';
  h += '<b>点「还原」时：会先用当前数据再备份一份（.backup-&lt;新时间戳&gt;），然后覆盖成这份备份。</b>';
  return h + '</div>';
}

function 画工程备份() {
  var el = document.getElementById('backuppanel');
  if (!el) return;
  var 信 = BACKUP.信息 || {};
  var 路径展开 = el.querySelector('#studio-backup-location')?.open;
  var 保存按钮 = '<button class="run-btn" data-backup-now="1"' + (BACKUP.忙 ? ' disabled' : '') +
    '>' + (BACKUP.忙 ? '处理中…' : '现在存一份') + '</button>';
  var h = '';

  h += '<div class="phead"><h2>工程备份</h2>' +
    '<button class="run-btn ghost" id="ch-bundle-save" style="margin-left:auto">下载工程备份</button>' +
    '<button class="run-btn ghost" id="backup-refresh">刷新</button>' +
    '<button class="run-btn ghost" id="backup-close">关闭</button></div>';

  if (BACKUP.提示) {
    h += '<p class="pnote studio-backup-status" role="status">' + esc(BACKUP.提示) + '</p>';
  }
  if (!BACKUP.读过了) {
    h += '<div class="pcard studio-backup-row"><p role="status">正在读取备份…</p>' + 保存按钮 + '</div>';
  } else if (BACKUP.错) {
    h += '<div class="pcard studio-backup-row"><p role="status">读不到备份列表：' + esc(BACKUP.错) +
      '</p>' + 保存按钮 + '</div>';
  } else if (!BACKUP.列表.length) {
    h += '<section class="pcard studio-backup-empty"><h3>还没有工程备份</h3>' +
      '<p>保存当前工程，可随时从这份备份还原。</p>' + 保存按钮 + '</section>';
  } else {
    h += '<section class="pcard"><div class="studio-backup-row"><h3>备份（' +
      BACKUP.列表.length + ' 份）</h3>' + 保存按钮 + '</div>';
    h += '<div class="tr-list">';
    BACKUP.列表.forEach(function (x) {
      var 名 = String(x.目录名 || '');
      h += '<div class="tr-row" style="align-items:flex-start">';
      h += '<div class="tr-main">';
      h += '<b>' + esc(x.时间 || 名) + '</b>';
      h += '<span class="tr-meta">' + (x.词条数 || 0) + ' 条词条　·　' +
        (x.有storymap ? '有导图' : '没有导图') + '　·　' +
        (typeof x.体积MB === 'number' ? x.体积MB : 0) + ' MB</span>';
      h += '<span class="tr-meta" style="font-family:ui-monospace,Consolas,monospace;opacity:.75">' +
        esc(名) + '</span>';
      h += '</div>';
      h += '<div class="tr-act">';
      if (x.可还原) {
        h += '<button class="run-btn ghost" data-backup-preview="' + esc(名) + '"' +
          (BACKUP.忙 ? ' disabled' : '') + '>预览清单</button>';
        h += '<button class="run-btn" data-backup-restore="' + esc(名) + '"' +
          (BACKUP.忙 ? ' disabled' : '') +
          ' title="先用当前数据再备份一份，然后覆盖成这份备份">还原</button>';
        /* **删除**（2026-10-30 · 作者截图：「你这保存怎么没有删除按键？」）
           ------------------------------------------------------------
           和「还原」**不是一样重**：还原是主（实心橙），删除是次要（无底、灰字），
           两颗粒子并排放成同一种颜色，手一滑点错就是不可逆。
           删之前要二次确认，删完要说一句「已删除 10:56 那份」—— 不许静默。 */
        h += '<button class="run-btn ghost" data-backup-delete="' + esc(名) + '"' +
          (BACKUP.忙 ? ' disabled' : '') +
          ' style="background:transparent;border-color:transparent;color:var(--tx-4,#8a8f98);padding:4px 8px"' +
          ' title="删掉这一份备份。删了就找不回来；但工程本身不受影响 —— 现在卡里的数据一个字都不动。">删除</button>';
      } else {
        h += '<span class="tr-meta">目录名不是工作室的格式，不能还原</span>';
      }
      h += '</div></div>';
      if (BACKUP.预览[名]) h += 备份预览块(BACKUP.预览[名]);
    });
    h += '</div></section>';
  }

  h += '<details class="studio-inline-disclosure" id="studio-backup-location"' + (路径展开 ? ' open' : '') + '>' +
    '<summary>查看备份位置</summary><div class="studio-inline-disclosure__body">' +
    '<p>变量、设定和开场白等工程数据保存在 vault。写卡和清空前会自动备份。</p>';
  if (信.工程目录) {
    h += 备份路径行('工程', 信.工程目录);
    h += 备份路径行('vault', 信.vault || (信.工程目录 + '/vault'));
  }
  h += 备份路径行('备份', 信.工程目录 ? 信.工程目录 + '/.backup-<时间戳>/' : '.backup-<时间戳>/') +
    '</div></details>';
  el.innerHTML = h;
}

/* ============================================================
   ③.5 现在存一份（2026-10-27）
   ------------------------------------------------------------
   只读拷贝整个工程到 `.backup-<时间戳>`，**不改任何数据**。
   和「写卡前自动备份」走同一个服务端接口（`/api/backup`），
   所以存出来的东西格式、还原方式完全一样 —— 不是第二套。
   ============================================================ */
function 现在存一份() {
  if (BACKUP.忙) return;
  BACKUP.忙 = true; BACKUP.提示 = ''; 画工程备份();
  fetch('/api/backup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      BACKUP.忙 = false;
      BACKUP.提示 = (d && d.ok)
        ? ('已存一份：' + String(d.备份 || '') + ' —— 想回到这一份，在下面点「还原」')
        : ('存不了：' + ((d && d.error) || '服务端没回话'));
      BACKUP.读过了 = false;
      读备份列表();
    })
    .catch(function (e) {
      BACKUP.忙 = false;
      BACKUP.提示 = '存不了：' + String((e && e.message) || e);
      画工程备份();
    });
}

/* ============================================================
   ④ 预览清单（只读） / 还原（先备份再覆盖）
   ============================================================ */
function 预览这份备份(名) {
  fetch('/api/restore-backup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 目录名: 名 })
  }).then(function (r) { return r.json() }).then(function (d) {
    BACKUP.预览[名] = d || { ok: false, error: '服务端没回话' };
    画工程备份();
  }).catch(function (e) {
    BACKUP.预览[名] = { ok: false, error: String((e && e.message) || e) };
    画工程备份();
  });
}

function 备份操作确认(标题, 说明, 确认文案) {
  if (document.getElementById('studio-backup-confirm')) return Promise.resolve(false);
  var 框 = document.createElement('dialog');
  框.id = 'studio-backup-confirm';
  框.className = 'studio-surface studio-surface--danger';
  框.setAttribute('aria-labelledby', 'studio-backup-confirm-title');
  框.setAttribute('aria-describedby', 'studio-backup-confirm-message');
  框.innerHTML = '<form method="dialog" class="studio-surface__frame">' +
    '<header class="studio-surface__head"><h2 class="studio-surface__title" id="studio-backup-confirm-title"></h2></header>' +
    '<div class="studio-surface__body"><p class="studio-surface__summary" id="studio-backup-confirm-message"></p></div>' +
    '<footer class="studio-surface__actions"><button type="submit" value="cancel" class="studio-control" autofocus>取消</button>' +
    '<button type="submit" value="confirm" class="studio-control studio-control--danger"></button></footer></form>';
  框.querySelector('h2').textContent = 标题;
  框.querySelector('p').textContent = 说明;
  框.querySelector('button[value="confirm"]').textContent = 确认文案;
  return new Promise(function (完成) {
    框.addEventListener('close', function () {
      完成(框.returnValue === 'confirm');
      框.remove();
    }, { once: true });
    document.body.appendChild(框);
    try {
      框.showModal();
    } catch (错误) {
      框.remove();
      完成(window.confirm(说明));
    }
  });
}

function 还原这份备份(名) {
  if (BACKUP.忙) return;
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 项 = null;
  BACKUP.列表.forEach(function (x) { if (String(x.目录名) === String(名)) 项 = x; });
  var 走 = async function (预) {
    if (BACKUP.忙 || STORE.project !== 工程 || STORE.vault !== 仓) return;
    /* ============================================================
       **二次确认的文案必须写清「先备份再覆盖」。**
       ------------------------------------------------------------
       这是不可逆的一步 —— 作者点下去之前要知道两件事：
         ① 当前数据会先被备份一份（不是直接消失）；
         ② 然后才被这份备份覆盖。
       少写哪一句，点的人都只能靠猜。
       ============================================================ */
    var 话 = '还原成「' + ((项 && 项.时间) || 名) + '」这份备份？' + String.fromCharCode(10) + String.fromCharCode(10) +
      '会先用当前数据再备份一份（.backup-<新时间戳>），然后覆盖成本备份。';
    if (预 && 预.ok) {
      话 += String.fromCharCode(10) +
        '现在的 ' + (预.会覆盖.词条数 || 0) + ' 条词条，会被这份备份的 ' +
        (预.备份里有.词条数 || 0) + ' 条换掉。';
    }
    话 += String.fromCharCode(10) + '回收站、素材、一键制卡存档不动。' +
      String.fromCharCode(10) + String.fromCharCode(10) +
      '还原前那一份会留在列表里 —— 反悔就再还原它。';
    if (!await 备份操作确认('还原工程备份', 话, '还原备份')) return;
    if (BACKUP.忙 || STORE.project !== 工程 || STORE.vault !== 仓) return;
    BACKUP.忙 = true;
    BACKUP.提示 = '';
    画工程备份();
    fetch('/api/restore-backup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 目录名: 名, 确认: true })
    }).then(function (r) { return r.json() }).then(function (d) {
      BACKUP.忙 = false;
      if (!d || !d.ok) {
        BACKUP.提示 = '';
        画工程备份();
        window.alert('没还原成：' + String((d && d.error) || '不知道为啥'));
        return;
      }
      /* 还原完要**说清还原前的备份叫什么** —— 那是作者唯一的退路 */
      BACKUP.提示 = '已还原成「' + ((项 && 项.时间) || 名) + '」那份。还原前的数据整份备份在 ' +
        (d.还原前备份 || '(没回名字)') + ' —— 反悔就在上面还原它。';
      BACKUP.预览 = {};
      BACKUP.读过了 = false;
      if (typeof 说一句 === 'function') 说一句('已还原 · 还原前的备份：' + (d.还原前备份 || ''));
      读备份列表();
      /* **重读整个工程** —— 界面上的条目/变量/导图都得换成还原后的那份。
         走「清空之后重读」那条现成的链（不整页刷新，撤销栈也不丢）。 */
      if (typeof 清空后重读工程 === 'function') {
        try { 清空后重读工程(); } catch (e) { 画工程备份(); }
      } else {
        画工程备份();
      }
    }).catch(function (e) {
      BACKUP.忙 = false;
      画工程备份();
      window.alert('没还原成：' + String((e && e.message) || e));
    });
  };
  var 有预 = BACKUP.预览[名];
  if (有预 && 有预.ok) { 走(有预); return; }
  /* 没预览过就先预演一次 —— 确认框里那几个数字要是真的 */
  fetch('/api/restore-backup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 目录名: 名 })
  }).then(function (r) { return r.json() }).then(function (d) {
    BACKUP.预览[名] = d || { ok: false, error: '服务端没回话' };
    走(d);
  }).catch(function (e) { 走(null); });
}

/* ============================================================
   ④.5 删掉一份备份（2026-10-30 · 作者截图指出只有「恢复」）
   ------------------------------------------------------------
   三句话必须在**点之前**说清：
     · 删了就没了 —— 这一步没有撤销；
     · 工程本身不受影响 —— 现在卡里的数据一个字都不动，
       少的是「还能退回的那个旧版本」；
     · 不替你留底 —— 删到只剩零份也照删（不由程序替作者决定留几份）。
   删完要说一句「已删除 10:56 那份」：静默删除比删除本身更可怕 ——
   作者会以为是列表自己刷新掉的，然后反复点。

   为什么先预演一次：确认框里得写着**这一份**的真数字
   （时间 + 词条数 + 体积）。只弹「确定吗」，作者没法确认自己点的是
   不是刚才想删的那一行 —— 而这一下不可逆。
   ============================================================ */
function 删除这份备份(名) {
  if (BACKUP.忙) return;
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 项 = null;
  BACKUP.列表.forEach(function (x) { if (String(x.目录名) === String(名)) 项 = x });
  var 回车 = String.fromCharCode(10);

  /* —— 第一步：只预演，一个字节都不删 —— */
  fetch('/api/delete-backup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 目录名: 名 })
  }).then(function (r) { return r.json() }).then(async function (预) {
    if (!预 || !预.ok) {
      window.alert('删不了：' + String((预 && 预.error) || '服务端没回话'));
      return;
    }
    var 时间 = String(预.时间 || (项 && 项.时间) || 名);
    var 条数 = Number(预.词条数);
    if (!isFinite(条数)) 条数 = Number((项 && 项.词条数) || 0);
    var 体积 = (typeof 预.体积MB === 'number') ? 预.体积MB : Number((项 && 项.体积MB) || 0);

    var 话 = '删掉「' + 时间 + '」这份备份？' + 回车 +
      '（' + 条数 + ' 个词条 · ' + 体积 + ' MB · ' + 名 + '）' + 回车 + 回车 +
      '这一步没有撤销 —— 删掉就找不回来了。' + 回车 +
      '但工程本身不受影响：现在卡里的数据一个字都不动，只是少了一份旧版本可退回。';
    if (BACKUP.忙 || STORE.project !== 工程 || STORE.vault !== 仓) return;
    if (!await 备份操作确认('删除工程备份', 话, '删除备份')) return;
    if (BACKUP.忙 || STORE.project !== 工程 || STORE.vault !== 仓) return;

    /* —— 第二步：确认了才真删 —— */
    BACKUP.忙 = true;
    BACKUP.提示 = '';
    画工程备份();
    fetch('/api/delete-backup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 目录名: 名, 确认: true })
    }).then(function (r) { return r.json() }).then(function (d) {
      BACKUP.忙 = false;
      if (!d || !d.ok) {
        BACKUP.提示 = '';
        画工程备份();
        window.alert('没删成：' + String((d && d.error) || '不知道为啥') + '（备份还在，可以再试）');
        return;
      }
      BACKUP.提示 = '已删除 ' + 时间 + ' 那份（' + 条数 + ' 个词条）。' +
        '工程本身没动 —— 现在卡里的数据一个字都没变。';
      delete BACKUP.预览[名];
      BACKUP.读过了 = false;
      if (typeof 说一句 === 'function') 说一句('已删除备份 · ' + 时间 + '（' + 条数 + ' 个词条）');
      读备份列表();
    }).catch(function (e) {
      BACKUP.忙 = false;
      BACKUP.提示 = '';
      画工程备份();
      window.alert('没删成：' + String((e && e.message) || e) + '（备份还在，可以再试）');
    });
  }).catch(function (e) {
    window.alert('删不了：' + String((e && e.message) || e));
  });
}

/* ============================================================
   ⑤ 事件
   ------------------------------------------------------------
   **面板是覆盖式的**（和回收站/工程面板同一种）：点到页签就关掉，
   不然它会一直盖着新页面，作者会以为点不动了。
   ============================================================ */
document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  if (t.closest('[data-mode]')) { 关工程备份(); return; }
  if (t.closest('#backup-open') || t.closest('#save-status')) { 开工程备份(); return; }
  if (t.closest('#backup-close')) { 关工程备份(); return; }
  if (t.closest('#backup-refresh')) {
    BACKUP.读过了 = false;
    BACKUP.错 = '';
    读备份列表();
    return;
  }
  var 存 = t.closest('[data-backup-now]');
  if (存) { 现在存一份(); return; }
  var 预 = t.closest('[data-backup-preview]');
  if (预) { 预览这份备份(预.getAttribute('data-backup-preview')); return; }
  var 还 = t.closest('[data-backup-restore]');
  if (还) { 还原这份备份(还.getAttribute('data-backup-restore')); return; }
  var 删 = t.closest('[data-backup-delete]');
  if (删) { 删除这份备份(删.getAttribute('data-backup-delete')); return; }
});

document.addEventListener('keydown', function (ev) {
  if (ev && ev.key === 'Escape') 关工程备份();
});
