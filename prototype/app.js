/* ============================================================
   app.js  ·  三栏工作台 + 试一下
   ============================================================ */

var STATE = { selected: 'I7', mode: 'author', perspective: 'narrator', ui: 'simple', explainAll: false,
  /* 每轮注意力的黄 / 红提醒开不开 —— 作者自己关的，记在 localStorage（见 store.js 的 PREF_STATE） */
  预算告诫: true,
  /* （原来这里有个 varsMode —— 变量页自己那套简单/详细。删了：
     顶部那个「界面密度」就是模式开关，一个就够。见 variables.js。） */
  explainOne: {},
  /* 新手教程里要展开哪一节（从别的页面点「去看教程」过来时设它） */
  guideOpen: '' };

var CTX = {
  turn: CARD.turn,
  storyTime: CARD.storyTime,
  scene: CARD.scene,
  inDegree: function (short) {
    var n = 0;
    CARD.entries.forEach(function (e) {
      (e.links || []).forEach(function (l) { if (l.to === short) n++; });
    });
    return n;
  }
};

/* ---------------- 基础工具 ---------------- */
/* ============================================================
   **byShort 要 O(1)，不能每次线性扫全表。**
   ------------------------------------------------------------
   用户：「条目多了还是会很卡。有些卡会出现 2000 个条目，
          我们的目标是至少 2000 条目时不会把电脑卡死，网页卡死。」

   量出来：2000 条时「ElecKoi 预览」那一页 **13 秒**。
   而同样那 2.4 MB HTML，**离屏解析只要 57 ms** ——
   慢的不是 DOM，是**拼字符串**。

   根子在这里：byShort 是线性扫，而全仓有 **53 处**调它，
   其中 jlink() 每渲染一条就调一次 ——
   2000 条 × 2000 次比较 = **400 万次**，就是那十几秒。

   **失效判断有三道，一道都不能省：**
     ① 数组换了（重新拉卡）= 引用不同
     ② 条数变了（新建 / 删掉）
     ③ **第一条的编号变了**（重排编号会把一整批 short 换掉）
   再加一道兜底：**查不到就重建一次再查**。

   为什么兜底那条能兜住「改编号」：编号改了，新编号必定查不到 →
   触发重建 → 拿到新的。唯一兜不住的是「两条互换编号」，
   而那只有重排会做，第 ③ 道能看见（第一条通常会跟着变）。
   ============================================================ */
var __短表 = null, __短表数组 = null, __短表长 = -1, __短表首 = null;

function 重建短表() {
  var m = Object.create(null);
  var arr = CARD.entries || [];
  for (var i = 0; i < arr.length; i++) {
    var s = arr[i] && arr[i].short;
    if (s) m[s] = arr[i];
  }
  __短表 = m;
  __短表数组 = arr;
  __短表长 = arr.length;
  __短表首 = arr.length ? arr[0].short : null;
}

/* 外面改了编号 / 换了条目之后可以主动喊一声。不喊也不会错（兜底重建会救）。 */
function 清短表() { __短表 = null; }

function byShort(s) {
  if (s == null || s === '') return null;
  var arr = CARD.entries || [];
  if (__短表 === null || __短表数组 !== arr || __短表长 !== arr.length ||
      __短表首 !== (arr.length ? arr[0].short : null)) {
    重建短表();
  }
  var 中 = __短表[s];
  if (中 !== undefined) return 中;
  /* 查不到 —— 可能刚改过编号。重建一次再看。 */
  重建短表();
  return __短表[s] === undefined ? null : __短表[s];
}
function esc(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
/* ============================================================
   统一的"回到制卡页改这一条"
   所有列条目的地方一律用它 —— 别再手写 data-goto，那样一定会漏
   ============================================================ */
/* ============================================================
   **导出前先问一句：这张卡 ElecKoi 收得下吗。**
   ------------------------------------------------------------
   用户：「尽量扩大导入的限制，要和 ele 匹配」

   导入的上限对齐了（96 MB），但反过来也有个坑：
   **本机导出成功、拖进 ElecKoi 才被拒。**
   而 ElecKoi 拒的时候只说一句「角色卡不能超过 96 MB」，
   不说到底哪里超 —— 卡里的图？还是设定太多？

   这里在下载之前问一次 `/api/card-size`，超了就把话说清楚，
   让作者自己决定还要不要导。**不拦着他** ——
   他要发给人、拿去改、或者只是留个底，都是正当的。
   ============================================================ */
/* ============================================================
   **下载一个导出接口 —— 而且要说出来成没成。**
   ------------------------------------------------------------
   用户报的：「导出 png 时，没反应。」

   老写法就一句：

     window.location.href = '/api/export?format=png'

   **整件事甩给了浏览器，页面上一个字都不说。** 浏览器那边要是
   把这次下载拦了、取消了、或者弹了个保存框没人理 ——
   作者看到的就是「点了没反应」，而且**没有任何线索**能往下查。

   （实测过：同一台机器上，火狐正常下载，Edge 那条是
     「0 字节 / 已中断 / 连保存路径都没生成」—— 而页面上两边的
     表现一模一样，都是「没反应」。）

   现在：自己把字节取回来，再让浏览器存。这样**每一步都知道成没成**：
     取不到 → 把 HTTP 状态和地址摆出来（可以直接点那个地址自己存）
     取到了 → 说一句「导出好了：文件名（多少 KB）· 看浏览器的下载栏」

   取回来会占内存（卡最大 96 MB）—— 桌面浏览器没问题。
   换来的是「出问题的时候有话说」。
   ============================================================ */
function 中转下载(路, 说明) {
  var 导出路径 = String(路).split('?')[0];
  if ((导出路径 === '/api/export' || 导出路径 === '/api/export-three' || 导出路径 === '/api/bundle') &&
      typeof opOpeningDeliveryBlockReason === 'function') {
    var 开场交付阻断 = opOpeningDeliveryBlockReason(导出路径 === '/api/bundle' ? 'backup' : false);
    if (开场交付阻断) { 说一句(开场交付阻断); return false; }
  }
  说一句((说明 || '正在导出') + '…');
  fetch(路, { cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) return r.json().catch(function () { return null; }).then(function (result) {
        throw new Error(result?.error || '服务端说 HTTP ' + r.status);
      });
      /* 文件名从 content-disposition 里抠 —— 服务端已经算好了
         （撞名、超长都处理过），这边别再自己拼一个。 */
      var cd = r.headers.get('content-disposition') || '';
      var m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
      var 名 = 'card';
      try { 名 = m ? decodeURIComponent(m[1]) : ((/filename="([^"]+)"/i.exec(cd) || [])[1] || 'card') } catch (e) {}
      /* 作者提示和文件字节来自同一次成功响应；提示坏了也不能拖垮下载。 */
      var 提示 = { 列表: [], 总数: 0, 省略: 0, 截断: false, 读取失败: false };
      var 提示头 = r.headers.get('x-eleckoi-export-warnings');
      if (提示头 !== null) {
        提示.截断 = /^(?:true|1)$/i.test((r.headers.get('x-eleckoi-export-warnings-truncated') || '').trim());
        var 提示总数 = Number(r.headers.get('x-eleckoi-export-warnings-count'));
        if (isFinite(提示总数) && 提示总数 >= 0) 提示.总数 = Math.floor(提示总数);
        try {
          if ((r.headers.get('x-eleckoi-export-warnings-format') || '').trim().toLowerCase() !== 'base64-json') {
            throw new Error('作者提示格式不是 base64-json');
          }
          var 提示字节串 = atob(提示头);
          var 提示字节 = new Uint8Array(提示字节串.length);
          for (var 提示位 = 0; 提示位 < 提示字节串.length; 提示位++) 提示字节[提示位] = 提示字节串.charCodeAt(提示位);
          var 提示解码 = JSON.parse(new TextDecoder('utf-8').decode(提示字节));
          if (!Array.isArray(提示解码) || 提示解码.some(function (x) { return typeof x !== 'string' })) {
            throw new Error('作者提示不是字符串数组');
          }
          提示.列表 = 提示解码;
          提示.省略 = Math.max(0, 提示.总数 - 提示.列表.length);
        } catch (e提示) {
          提示.读取失败 = true;
        }
      }
      return r.blob().then(function (b) { return { 名: 名, 据: b, 提示: 提示 } });
    })
    .then(function (x) {
      var u = URL.createObjectURL(x.据);
      var a = document.createElement('a');
      a.href = u; a.download = x.名;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a) } catch (e) {}
        try { URL.revokeObjectURL(u) } catch (e) {}
      }, 5000);
      var kb = Math.max(1, Math.round(x.据.size / 1024));
      var 成功话 = '导出好了：' + x.名 + '（' + kb + ' KB）· 没弹保存框就去浏览器的下载栏看看';
      var 作者提示 = x.提示 || { 列表: [], 省略: 0, 截断: false, 读取失败: false };
      if (作者提示.列表.length) {
        /* 提示只作为纯文本交给 alert，不把服务端字符串插进页面 HTML。 */
        var 提示话 = [成功话, '', '导出成功，但作者还需处理这些词条提示：'];
        作者提示.列表.forEach(function (话, 序) { 提示话.push((序 + 1) + '. ' + 话); });
        if (作者提示.省略 > 0) 提示话.push('另有 ' + 作者提示.省略 + ' 条提示省略未显示。');
        else if (作者提示.截断) 提示话.push('服务端提示列表已截断，可能还有提示未显示。');
        window.alert(提示话.join(NL));
      } else {
        说一句(成功话);
        if (作者提示.读取失败) window.alert(成功话 + NL + NL + '文件已保存；作者提示未能读取（响应头格式异常），不影响本次下载。');
      }
    })
    .catch(function (e) {
      /* **出问题必须把地址给出来。** 浏览器把下载拦了的时候，
         作者拿这个地址在新标签里打开还能存下来 —— 比干瞪眼强。 */
      window.alert('导出没成：' + ((e && e.message) || e) + NL + NL +
        '可以直接打开这个地址自己存：' + NL + 路 + NL + NL +
        '（要是浏览器拦了下载，看它的下载栏 / 站点权限里有没有「阻止」）');
    });
}

function 导出前查体积(然后) {
  /* 查不动就别挡着导出 —— 这只是个提醒，不是门禁。 */
  fetch('/api/card-size').then(function (r) { return r.json(); }).then(function (d) {
    if (!d || !d.ok || !d.超了 || !d.超了.length) { 然后(); return; }
    var mb = function (n) { return (n / 1024 / 1024).toFixed(1) + ' MB'; };
    var 话 = ['这张卡比 ElecKoi 收得下的要大。', '',
      '　现在：' + mb(d.卡) + '（卡里的素材 ' + mb(d.素材) + '）',
      '　ElecKoi 的上限：卡 96 MB、素材 48 MB', ''];
    d.超了.forEach(function (x) { 话.push('· ' + x); });
    话.push('', '拖进 ElecKoi 会被拒收。还是导吗？',
      '（导出来还是能用的 —— 发给别人、留着备份都行。）');
    if (!window.confirm(话.join('\n'))) return;
    /* **体积过了，再问一句辅助任务。**
       两件事都在导出前问，但分开问 —— 合成一个框的话，
       作者会以为「点了确定就是同意超体积」，其实是两回事。 */
    导出前提醒辅助任务(然后);
  }).catch(function () { 然后(); });
}

/* ============================================================
   **出卡前的硬闸（2026-11-02）**
   ------------------------------------------------------------
   实测（三角色模拟制卡 A09）：一个只有 2 条空概念、0 人物、0 事件的卡，
   点「导出交付包」直接产出 207KB 的空卡包 —— **一个检查都没有**，
   作者走完一遍也不知道自己做出了什么。所以出卡前先判一次。

   阻断（导出去也是空壳，不许导）：
     · 一条设定都没有
     · 有设定，但正文全是空的（AI 那边读不到任何东西）
     · 战斗里配了队伍，可是没有任何战斗包（模式 / 包 / 包覆盖都空）
   提醒（能导，但先问一句）：
     · 出卡自检的问题 —— 谁没立绘 / 缺哪些表情 / 哪个 CG 没绑
     · 格式体检的黄条 —— 两套 HUD / 两节打架 / 顺序
   判定不了（门禁沙箱里没有 CARD、页面还没加载完）就**放行** ——
   不许因为「查不了」把导出这条路堵死（_devcheck/出卡口 那条门禁就靠这个）。
   ============================================================ */
function 出卡体检() {
  var 出 = { 能判: false, 阻断: [], 提醒: [] };
  var 条们 = null;
  try { if (typeof CARD !== 'undefined' && CARD && Array.isArray(CARD.entries)) 条们 = CARD.entries } catch (e) {}
  if (!条们) return 出;
  出.能判 = true;
  /* 关掉的条目不进卡（导出写 enabled:false，ElecKoi 不注入）—— 别拿它凑数 */
  var 活 = 条们.filter(function (e) { return e && e.enabled !== false });
  var 字 = function (e) { return String((e && e.body) || '').replace(/\s/g, '') };
  if (!活.length) {
    出.阻断.push('卡里一条设定都还没有。先去「制卡」页写一条，或者点上面的「一键制卡」贴一段故事，让它生成草稿。');
  } else if (!活.filter(function (e) { return 字(e) }).length) {
    出.阻断.push('卡里有 ' + 活.length + ' 条设定，但正文都还是空的 —— AI 那边读不到任何内容。' +
      '去「制卡」页把正文写上，或者用「一键制卡」生成草稿。');
  }
  /* 战斗：配了队伍 / 对手，却没有任何战斗包 —— 打起来是空的。
     判据取自 卡schema.js「战斗模组」：模式决定世界观与规则，包 = 显式指定，
     包覆盖 = 整包 JSON。三个都空 = 这张卡没有战斗包。 */
  try {
    var 模 = (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.战斗模组 &&
      typeof CARDINFO.战斗模组 === 'object') ? CARDINFO.战斗模组 : null;
    if (模) {
      var 有兵 = ((模.队伍 || []).length + (模.敌 || []).length) > 0;
      var 有包 = !!(String(模.模式 || '').trim() || String(模.包 || '').trim() || 模.包覆盖);
      if (有兵 && !有包) {
        出.阻断.push('战斗那边已经配了队伍，但战斗包还没建（没有模式、也没有包）。' +
          '去「战斗模组」页点「新建战斗包」；这张卡不想带战斗的话，把队伍清空就行。');
      }
    }
  } catch (e) {}
  /* 提醒：出卡自检（只读扫描）+ 格式体检的黄条。两块都是「出卡之前看一眼」那类。 */
  try {
    var 检 = (typeof 出卡自检 !== 'undefined') ? 出卡自检 : null;
    if (检 && typeof 检.扫描 === 'function') {
      var 扫 = 检.扫描() || {};
      (扫.问题 || []).forEach(function (x) { if (x && x.说) 出.提醒.push(String(x.说)) });
    }
  } catch (e) {}
  try {
    if (typeof 格式体检列 === 'function') {
      var 列 = 格式体检列() || [];
      列.forEach(function (x) { if (x && x.话) 出.提醒.push(String(x.话)) });
    }
  } catch (e) {}
  /* 体检注册表里的「台词与格式」那道 —— 注册了却没人调，那一项就等于不存在，
     作者永远看不到（说明书教尖括号 say 就是这类静默失效）。这里只并这一类：
     关系阶段 / 导图自查 在各自页面已有体检面板，而且它们的检查要读导图全局态，
     出卡这一下不该再算一遍。 */
  try {
    if (typeof 体检注册表 !== 'undefined' && 体检注册表 && typeof 体检注册表.跑 === 'function') {
      /* 整张卡给过去（条目正文之外还有卡级的提示词字段，注册表那侧一起扫）；
         取不到 CARD 就只给条目，别让它因为少一个键就什么都不查。 */
      var 卡文本 = { entries: 条们 };
      try { if (typeof CARD !== 'undefined' && CARD && typeof CARD === 'object') 卡文本 = CARD } catch (e卡) {}
      var 表果 = 体检注册表.跑(卡文本, { 分类: '台词与格式' }) || {};
      (表果.问题们 || []).forEach(function (p) {
        var 话 = String((p && p.话) || '');
        if (话 && 出.提醒.indexOf(话) < 0) 出.提醒.push(话);
      });
    }
  } catch (e) {}
  return 出;
}

/* ============================================================
   **出卡前把关**：三个出口（制卡页 / 整张卡预览）都先过这里。
     阻断 → 说清缺什么、去哪儿补，不导
     提醒 → 问一次「还有 N 条提醒，仍要导出吗」，点头才导
     全绿 → 直接导
   ============================================================ */
/* ============================================================
   交付专用的草稿闸（2026-11-23 交叉审核）
   ------------------------------------------------------------
   切页仍走 待应用.拦：选「去应用」留在本页，不改变普通切页行为。
   交付不同 —— 作者点的是「导出 / 出卡」，选「去应用」的意思是
   **先写进卡里再继续这次交付**，而且必须等保存成功才继续，
   失败就停在原页、草稿和登记都留着。这里只借用同一张三选一，
   不另造弹窗，也不碰 待应用.拦 的切页语义。

   · 去应用 → 全部旧类别写进正文 + 等落盘成功 → 继续原交付（恰一次）
   · 先留着 → 继续原交付，但明确只导出已保存版本，草稿不进卡
   · 丢弃   → 丢掉这些草稿再继续
   · Esc / 点遮罩 → 停在本页，不交付
   ============================================================ */
function 交付前处理草稿(然后) {
  var 一次 = false;
  var 继续一次 = function () { if (一次) return; 一次 = true; 然后(); };
  var 提 = function (t) { try { if (typeof 说一句 === 'function') 说一句(t) } catch (e) {} };
  var 列 = [];
  try {
    Object.keys(FP表单草稿).forEach(function (k) {
      var c = FP表单草稿[k];
      if (!c || !c.脏) return;
      if (typeof byShort === 'function' && !byShort(k)) return;
      列.push(k);
    });
  } catch (e) {}
  if (!列.length) { 继续一次(); return }
  if (typeof 待应用 === 'undefined' || !待应用 || typeof 待应用.问 !== 'function') {
    提('表单还有没应用的改动 —— 先点「应用表单到正文」再导出，免得导出的卡缺内容');
    return;
  }
  var 题 = '导出前还有 ' + 列.length + ' 条表单没应用';
  var 说 = '点「去应用」＝先写进卡里并等保存成功，再继续这次导出 / 出卡；' +
    '点「先留着，继续走」＝直接导出，但这次只包含已保存的版本，这些表单改动不会进卡（草稿仍留着）；' +
    '点「丢弃改动」＝不要这些表单改动再导出；Esc / 点遮罩＝取消，停在本页、不导出。';
  待应用.问(题, 说).then(function (选) {
    if (选 === '去应用') {
      应用草稿们并等落盘(列).then(function (成) {
        if (!成) {
          提('没能全部写进卡里 —— 表单改动还留着，导出先停下，可以再试一次');
          同步待应用登记();
          return;
        }
        同步待应用登记();
        继续一次();
      });
      return;
    }
    if (选 === '丢弃') {
      丢弃草稿组(列);
      同步待应用登记();
      继续一次();
      return;
    }
    if (选 === '继续') {
      /* 只导出已保存版本：草稿和登记原样留着，导出完切页 / 关页仍会提醒 */
      同步待应用登记();
      继续一次();
      return;
    }
    /* '留'（Esc / 点遮罩）：不动草稿，也不导出 */
  });
}

function 出卡前把关(然后) {
  var 继续 = function () { 出卡前把关检查(然后) };
  /* 交付也算「离开这一页」：表单草稿还没应用就先走同一套三选一，
     免得导出去的卡少了作者刚在表单里填的内容。
     注意：这里不能用 待应用.拦 —— 它的「去应用」只应用、不继续交付。 */
  try {
    if (typeof 有脏表单草稿 === 'function' && 有脏表单草稿()) {
      交付前处理草稿(继续);
      return;
    }
  } catch (e) {}
  继续();
}
function 出卡前把关检查(然后) {
  var 查 = 出卡体检();
  if (!查.能判) { 然后(); return }
  if (查.阻断.length) {
    var 话 = 查.阻断.map(function (x, i) { return (i + 1) + '. ' + x }).join(String.fromCharCode(10) + String.fromCharCode(10));
    弹告知({
      标题: '这张卡还导不出去',
      说明: '还差这些：' + String.fromCharCode(10) + String.fromCharCode(10) + 话 +
        String.fromCharCode(10) + String.fromCharCode(10) +
        '补齐了回来再点一次导出就行 —— 现在导出去也只是一个空壳卡包。',
      确定: '知道了'
    });
    return;
  }
  if (查.提醒.length) {
    var 提 = 查.提醒.slice(0, 5).map(function (x) { return '· ' + x }).join(String.fromCharCode(10));
    /* 这句只说「前 5 条之外还有」。原来写「都在「美化 → 出卡前自检」里」——
       台词写法（体检注册表那几条）只在出卡这一下报，美化页里看不到，
       指过去会让作者找半天。 */
    var 多 = 查.提醒.length > 5
      ? String.fromCharCode(10) + '……还有 ' + (查.提醒.length - 5) + ' 条没展开；' +
        '「美化 → 出卡前自检」里能看到的那些，去那儿逐条处理。'
      : '';
    确认删除({
      标题: '还有 ' + 查.提醒.length + ' 条提醒',
      说明: '卡能导，但导出前扫了一遍，有几处可以先看一眼：' +
        String.fromCharCode(10) + String.fromCharCode(10) + 提 + 多,
      取消: '先去补',
      确定: '仍然导出'
    }).then(function (行) { if (行) 然后() });
    return;
  }
  然后();
}

function jlink(short, label) {
  if (!short) return esc(label || '');
  var k = byShort(short);
  if (!k) return esc(label == null ? short : label);
  return '<button class="jlink" data-goto="' + esc(short) + '" title="回到制卡页改「' + esc(k.title) + '」">' +
    esc(label == null ? k.title : label) + '</button>';
}

/* ============================================================
   往模板正文里插一段 —— 插到**光标处**
   ------------------------------------------------------------
   用户：「他和变量之间的关系要在程序上有联系⋯⋯我写一个变量，
          然后在 ejs 界面要能出现这个变量，我就可以用来通过这个
          变量，输出一些东西。」

   **不整页重绘**：重绘会把 textarea 换掉，刚插进去的光标就没了。
   直接改 value + 存，再手动摆好光标。

   带默认值那种片段，光标停在 `{ defaults: ` 后面 —— 那里正好该填东西。
   ============================================================ */
/* ============================================================
   「说一句」—— 插完 / 插失败都说一声
   ------------------------------------------------------------
   用户：「为什么有时候点能在上面出代码，有时候没反应。」

   **「没反应」有一半是看不见。** 插入点是光标处；光标没落在
   文本框里时它是 0，也就是插在**最上面** —— 而文本框能滚，
   你正看着下面那一截，就以为什么都没发生。

   所以：插完滚到那儿 + 说一声。
   ============================================================ */
/* ============================================================
   **别用 window.prompt —— ElecKoi 里它直接抛错。**
   ------------------------------------------------------------
   实测（在 ElecKoi 窗口里调用的原话）：
     prompt() is not supported.
   Electron 只实现了 alert / confirm，**prompt 没有**。
   而「新建工程」第一句就是 window.prompt(...) —— 于是点下去
   什么都不发生：抛错、事件断在那儿、连个提示都没有
   （用户报的「工程界面，怎么点新建无效」就是它；
     另外「复制给玩家」「看给 AI 的设定正文」两处也一样哑了）。

   所以自己做两个：
     弹输入(选)  → Promise<字符串|null>   要一个名字 / 一行字
     弹文本(选)  → 把一段长文摊开给人看、全选复制、关掉
   都支持：点遮罩 = 取消，Esc = 取消，Enter = 确定（多行用 Ctrl+Enter）。
   ============================================================ */
function 弹对话框(选) {
  return new Promise(function (完) {
    var 遮 = document.createElement('div');
    遮.className = 'dlg-mask';
    var 盒 = document.createElement('div');
    盒.className = 'dlg-box';
    var h = '<div class="dlg-h">' + esc(选.标题 || '') + '</div>';
    h += '<div class="dlg-b">';
    if (选.说明) h += '<div class="dlg-note">' + esc(选.说明) + '</div>';
    if (选.多行) h += '<textarea class="dlg-ta" id="dlg-in" spellcheck="false" readonly>' + esc(选.值 || '') + '</textarea>';
    else h += '<input class="dlg-in" id="dlg-in" value="' + esc(选.值 || '') + '" placeholder="' + esc(选.占位 || '') + '">';
    h += '</div><div class="dlg-f">';
    if (选.多行) h += '<button class="run-btn ghost" id="dlg-copy">全选</button>';
    h += '<button class="run-btn" id="dlg-ok">' + esc(选.确定 || '好') + '</button>';
    h += '<button class="run-btn ghost" id="dlg-no">取消</button></div>';
    盒.innerHTML = h;
    遮.appendChild(盒);
    document.body.appendChild(遮);
    var 输入 = 盒.querySelector('#dlg-in');
    输入.focus();
    if (!选.多行) 输入.select();
    function 收(值) {
      try { document.body.removeChild(遮) } catch (e) {}
      完(值);
    }
    盒.querySelector('#dlg-ok').addEventListener('click', function () { 收(选.多行 ? 选.值 : 输入.value) });
    盒.querySelector('#dlg-no').addEventListener('click', function () { 收(null) });
    var 拷 = 盒.querySelector('#dlg-copy');
    if (拷) 拷.addEventListener('click', function () { 输入.focus(); 输入.select() });
    遮.addEventListener('mousedown', function (ev) { if (ev.target === 遮) 收(null) });
    遮.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); 收(null) }
      if (ev.key === 'Enter' && (!选.多行 || ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault(); 收(选.多行 ? 选.值 : 输入.value);
      }
    });
  });
}
function 弹输入(选) {
  选 = 选 || {};
  return 弹对话框(选).then(function (v) { return v == null ? null : String(v) });
}
function 弹文本(选) {
  选 = 选 || {};
  选.多行 = true;
  return 弹对话框(选);
}

/* ============================================================
   **一个对话框管住所有「点下去东西就没了」的按钮（2026-11-02）**
   ------------------------------------------------------------
   原来同一个产品里三套标准：
     · 清空当前工程数据 —— 自绘确认 + 先自动备份（对的那一套）
     · 一键制卡「清空」  —— 一句话都不问，210 字的故事当场变 0 字
     · 删掉一条设定      —— window.confirm（Electron 里样式不统一，还阻塞）
   所以收成一个函数，这三处都调它。两条规矩：

     ① **必须说清会没掉什么** —— 写得出数字就写数字（「210 字的故事」
        「3 条草稿」），只说「你确定吗」等于没问。
     ② **能撤就写怎么撤**（「去『工程备份』还原」）；不能撤也必须说出来。

   选：{ 标题, 说明(会没掉什么), 可撤(怎么撤), 确定, 取消,
         选项:[{值, 标签, 说明}] }   —— 有选项时额外画单选（清空范围用的）。
   返回 Promise<值|null>：取消 = null；没有选项时确定回 'ok'。
   ============================================================ */
function 确认删除(选) {
  选 = 选 || {};
  return new Promise(function (完) {
    var 项 = 选.选项 || [];
    var 遮 = document.createElement('div');
    遮.className = 'dlg-mask';
    var 盒 = document.createElement('div');
    盒.className = 'dlg-box' + (项.length ? ' dlg-pick-box' : '');
    var h = '<div class="dlg-h">' + esc(选.标题 || '确认一下') + '</div>';
    h += '<div class="dlg-b">';
    if (选.说明) h += '<div class="dlg-note">' + esc(选.说明) + '</div>';
    if (选.可撤) h += '<div class="dlg-note">' + esc(选.可撤) + '</div>';
    if (项.length) {
      h += '<div class="dlg-pick">';
      for (var i = 0; i < 项.length; i++) {
        h += '<label class="dlg-opt" for="dlg-scope-' + i + '">' +
          '<input type="radio" name="dlg-scope" id="dlg-scope-' + i + '" value="' + esc(项[i].值 || '') + '">' +
          '<b>' + esc(项[i].标签 || 项[i].值 || '') + '</b></label>';
        if (项[i].说明) h += '<div class="dlg-optnote" id="dlg-note-' + i + '">' + esc(项[i].说明) + '</div>';
      }
      h += '</div>';
    }
    h += '</div><div class="dlg-f">' +
      '<button class="run-btn ghost" id="dlg-clear-no">' + esc(选.取消 || '取消') + '</button>' +
      '<button class="run-btn" id="dlg-clear-ok">' + esc(选.确定 || '删除') + '</button></div>';
    盒.innerHTML = h;
    遮.appendChild(盒);
    document.body.appendChild(遮);
    var 选们 = 盒.querySelectorAll('input[name="dlg-scope"]');
    /* **默认第一个（推荐项）用 .checked 显式设** ——
       只写 HTML 的 checked 属性时，测试桩读不到 .checked。 */
    if (选们.length) 选们[0].checked = true;
    function 选中值() {
      for (var k = 0; k < 选们.length; k++) if (选们[k].checked) return String(选们[k].value || '');
      return 选们.length ? String(选们[0].value || '') : '';
    }
    function 收(值) {
      try { document.body.removeChild(遮) } catch (e) {}
      try { if (遮.remove) 遮.remove() } catch (e) {}
      完(值);
    }
    盒.querySelector('#dlg-clear-ok').addEventListener('click', function () {
      收(选们.length ? 选中值() : 'ok');
    });
    盒.querySelector('#dlg-clear-no').addEventListener('click', function () { 收(null) });
    遮.addEventListener('mousedown', function (ev) { if (ev.target === 遮) 收(null) });
    遮.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); 收(null) } });
    try {
      var 先 = 选们.length ? 选们[0] : 盒.querySelector('#dlg-clear-no');
      if (先 && 先.focus) 先.focus();
    } catch (e) {}
  });
}

/* ============================================================
   **只报信、不给选择**（导出被拦时用：缺什么、去哪儿补）。
   一个「知道了」，点遮罩 / Esc 也能关 —— 不能把作者关在框里。
   ============================================================ */
function 弹告知(选) {
  选 = 选 || {};
  return new Promise(function (完) {
    var 遮 = document.createElement('div');
    遮.className = 'dlg-mask';
    var 盒 = document.createElement('div');
    盒.className = 'dlg-box';
    var h = '<div class="dlg-h">' + esc(选.标题 || '') + '</div>';
    h += '<div class="dlg-b">';
    if (选.说明) h += '<div class="dlg-note">' + esc(选.说明) + '</div>';
    h += '</div><div class="dlg-f">' +
      '<button class="run-btn" id="dlg-ok">' + esc(选.确定 || '知道了') + '</button></div>';
    盒.innerHTML = h;
    遮.appendChild(盒);
    document.body.appendChild(遮);
    function 收() {
      try { document.body.removeChild(遮) } catch (e) {}
      try { if (遮.remove) 遮.remove() } catch (e) {}
      完(true);
    }
    盒.querySelector('#dlg-ok').addEventListener('click', 收);
    遮.addEventListener('mousedown', function (ev) { if (ev.target === 遮) 收() });
    遮.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.key === 'Enter') { ev.preventDefault(); 收() }
    });
    try { var 钮 = 盒.querySelector('#dlg-ok'); if (钮 && 钮.focus) 钮.focus() } catch (e) {}
  });
}

/* ============================================================
   **清空之后把页面上的数据重读一遍（不整页刷新）。**
   ------------------------------------------------------------
   只清词条时变量/正则/素材/卡信息都没动，整页 reload 会把刚接回来的
   「一键制卡」故事/草稿又冲掉；所以按启动时那条链重读。
   读不到就退回 reload —— 绝不允许「清完了界面还显示旧词条」。
   ============================================================ */
function 清空后重读工程() {
  var 退回 = function () {
    try { location.reload() } catch (e) { try { render() } catch (e2) {} }
  };
  if (typeof STORE === 'undefined' || !STORE || typeof STORE.boot !== 'function') {
    退回();
    return Promise.resolve(null);
  }
  return STORE.boot().catch(function () { return null }).then(function () {
    var 任务 = [];
    ['loadCard', 'loadRegex', 'loadLib', 'loadOpenings', 'loadVars', 'loadApps'].forEach(function (名) {
      if (typeof STORE[名] !== 'function') return;
      try { 任务.push(Promise.resolve(STORE[名]()).catch(function () { return null })) } catch (e) {}
    });
    return Promise.all(任务);
  }).then(function () {
    if (typeof CARD !== 'undefined' && typeof STATE !== 'undefined' && typeof byShort === 'function') {
      if (!byShort(STATE.selected)) STATE.selected = CARD.entries.length ? CARD.entries[0].short : '';
    }
    try { if (typeof render === 'function') render() } catch (e) {}
  }).catch(function () { 退回() });
}

function 说一句(文本) {
  try {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = String(文本 == null ? '' : 文本);
    el.className = 'toast on';
    if (说一句.计时) clearTimeout(说一句.计时);
    说一句.计时 = setTimeout(function () { el.className = 'toast'; }, 2200);
  } catch (e) {}
}

function 插入模板片段(片段, 起, 止) {
  var ta = document.getElementById('code-body');
  var ce = byShort(CODE_SEL);
  if (!ta || !ce || !片段) return false;
  if (typeof 起 !== 'number') 起 = (typeof ta.selectionStart === 'number') ? ta.selectionStart : ta.value.length;
  if (typeof 止 !== 'number') 止 = 起;
  ta.value = ta.value.slice(0, 起) + 片段 + ta.value.slice(止);
  var 落 = 起 + 片段.length;
  var 默 = 片段.indexOf('{ defaults: ');
  if (默 >= 0) 落 = 起 + 默 + '{ defaults: '.length;
  存模板(ce, ta.value);
  return 落;
}

/* 插完之后重绘，并把光标摆回去 —— 不摆回去焦点就丢了，接着打字打不进 */
function 插完聚焦(落) {
  render();
  var ta2 = document.getElementById('code-body');
  if (!ta2) return;
  try { ta2.focus(); if (ta2.setSelectionRange) ta2.setSelectionRange(落, 落) } catch (e) {}
  /* **把插入点滚到眼前。** 插在最上面、而你正看着下面那种，
     不滚的话看着就是「没反应」。 */
  try {
    var 全 = Math.max(1, ta2.value.length);
    var 比例 = Math.min(1, Math.max(0, 落 / 全));
    ta2.scrollTop = Math.max(0, 比例 * ta2.scrollHeight - ta2.clientHeight / 2);
  } catch (e) {}
}

function vSaveVars() { if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars(); }

/* ============================================================
   存模板正文 —— 模板页专用
   ------------------------------------------------------------
   **别用 mutateText()**：它改的是 `STATE.selected` 那条，
   而模板页用的是 `CODE_SEL`。在模板页调它，会**改到制卡页当前
   选中那一条**上去 —— 静默改错条目，最难查。

   **必须在顶层。** 我第一版把它写在 click 处理器里面，
   而插入位置那个下拉是在 change 处理器里的 —— 两个不同的作用域，
   那边一调就 ReferenceError。
   ============================================================ */
/* ============================================================
   **顺序不能反：先记账，再改值。**
   ------------------------------------------------------------
   STORE.touch 是**当场**读条目当前值当「改之前」存进撤销栈的。
   原来这里先写 `ent.body = 文` 再 touch ——
   于是栈里存的「改之前」记的是**改完之后**的值，
   撤销等于原地踏步（点撤销没反应）。

   这一处和下面那个 mutateText 都是这个毛病，
   只有主体编辑器那条路走的是 mutate()（它自己先算 before，是对的）。
   结果是：**在正文框里打字、插模板片段，撤销都是坏的** ——
   而正文恰恰是最常用的那个框。

   时间线那处当年发现并修过（见 timelineSetWhen 的注释），
   但那会儿只改了那一处，没回头看这两个。
   ============================================================ */
function 存模板(ent, 文) {
  if (!ent) return;
  var 新 = (文 === undefined) ? ent.body : 文;
  try { STORE.touch(ent.short, { body: 新 }) } catch (e) {}
  ent.body = 新;
}

function jumpTo(short) {
  if (!byShort(short)) return false;
  if (STATE.mode !== 'author' && typeof 设定就地编辑 !== 'undefined') {
    return 设定就地编辑.打开(short);
  }
  切页('author', function () { STATE.selected = short; });
  return true;
}

/* ============================================================
   **这个字符串是不是一个页面名？**
   ------------------------------------------------------------
   页面身份来自制作流程中的编辑器登记，不能依赖导航按钮是否存在。
   六步工作流会合并旧按钮；移除按钮不能使仍有编辑能力的面板失效。
   author 是基础编辑区，其余独立面板由 applyMode 的面板表控制显示。
   ============================================================ */
function 已知页面(名) {
  return 制作流程.归属(名) !== null;
}

/* ============================================================
   **切页之前先问一句「有没有东西没应用」。**（2026-10-17）
   ------------------------------------------------------------
   用户报的：「美化里面，你添加正则了，还要自己点一下更新到卡里，
             许多人不清楚……需要在制卡者离开这个页面时给出提示。」

   机制在 prototype/待应用.js（登记表 + 自绘三选一 + beforeunload）。
   这里只做一件事：**所有换页的地方都走这个函数**，别各处自己
   `STATE.mode = X; render()` —— 那样迟早漏一条路（以前「去这一页」
   点了没反应，就是这么坏的）。

   **没有待应用时是同步放行的**：不弹、不延迟、一个像素都不变
   （tests/60-guide.js 里「点一下就该换页」那几条断言全靠这一点）。
   待应用.js 没加载时也照旧直接切 —— 测试桩、单独开一个页面都能跑。
   ============================================================ */
var 切页版本 = 0;
var 手动新增在途 = false;
async function 手动新增条目(板块, 细分) {
  if (手动新增在途) return;
  var 编辑区 = document.getElementById('editor');
  var 原来停用 = 编辑区 && 编辑区.inert;
  var 工程 = STORE.project, 库 = STORE.vault;
  手动新增在途 = true;
  if (编辑区) 编辑区.inert = true;
  try {
    await STORE.create(板块, 细分, 板块 === 'event' ? { flags: ['ondemand', 'public'] } : undefined);
  } catch (e) {
    if (STORE.project === 工程 && STORE.vault === 库) 说一句('新增条目失败：' + (e.message || e));
  } finally {
    if (编辑区) 编辑区.inert = 原来停用;
    手动新增在途 = false;
  }
}
function 切页(目标, 之后, 顺序方向) {
  if (!已知页面(目标)) return false;
  if (目标 === 'guide' && typeof 制作工作台接线 !== 'undefined' && document.getElementById('maker-workbench-root')) {
    return 制作工作台接线.打开教程();
  }
  if (typeof 设定就地编辑 !== 'undefined' && 设定就地编辑.活动()) {
    说一句('请先返回上一处，再继续当前制作步骤');
    return false;
  }
  if (目标 === STATE.mode) return false;
  var 流程 = null, 票 = null;
  if (typeof 制作工作台接线 !== 'undefined' && document.getElementById('maker-workbench-root')) {
    if (!制作工作台接线.编辑器适用(目标)) return false;
    流程 = 制作工作台接线.取得();
    票 = 流程.准备(目标, 顺序方向);
    if (!票) {
      var 属 = 制作流程.归属(目标);
      var 步 = 制作流程.步骤().filter(function (项) { return 属 && 项.id === 属.步骤; })[0];
      说一句(步 ? '这项功能在「' + 步.名称 + '」，可点上方步骤进入' : '请先完成当前编辑');
      return false;
    }
  }
  var 来源 = STATE.mode;
  var 版本 = 切页版本;
  var 工程 = typeof STORE !== 'undefined' && STORE ? STORE.project : '';
  var 已走 = false;
  var 走 = function () {
    if (已走) return;
    已走 = true;
    // 离开确认可能晚于换工程或另一次切换，旧回调不能覆盖新的位置。
    var 当前工程 = typeof STORE !== 'undefined' && STORE ? STORE.project : '';
    if (版本 !== 切页版本 || STATE.mode !== 来源 || 工程 !== 当前工程) return;
    if (流程 && !流程.提交(票)) return;
    切页版本 += 1;
    STATE.mode = 目标;
    try { if (location.hash !== '#' + 目标) location.hash = '#' + 目标 } catch (e) {}
    if (typeof 之后 === 'function') 之后();
    render();
  };
  if (typeof 待应用 === 'undefined' || !待应用 || typeof 待应用.拦 !== 'function') { 走(); return }
  var 拦主编辑器 = function () { if (待应用.拦(来源, 走)) 走(); };
  if (来源 !== 'apps' || 待应用.拦('apps-op', 拦主编辑器)) 拦主编辑器();
}

/* ============================================================
   覆盖式面板：开一个，先把别的关掉
   ------------------------------------------------------------
   辅助任务 / 回收站 / 批量归类 / 换工程 / 工程备份 —— 这五块都是
   **盖在页面上的**（不占标签栏，也不改 STATE.mode）。原来各自只开关
   自己那一个，于是先开「回收站」再开「批量归类」，两块就叠在一起。
   开之前统一走这里，把自己那块的名字传进来。

   **有自己关闭函数的面板就走它的** —— 它还顺手清内部状态（开着 / 选中项 /
   缓存）；没装那个模块时退回到只把元素藏起来。
   ============================================================ */
function 关其他面板(留) {
  function 藏(名) {
    var el = document.getElementById(名);
    if (el && String(el.className).indexOf('hidden') < 0) el.className = 'params hidden';
  }
  if (留 !== 'auxpanel') { if (typeof aux关 === 'function') aux关(); else 藏('auxpanel') }
  if (留 !== 'trashpanel') { if (typeof 关回收站 === 'function') 关回收站(); else 藏('trashpanel') }
  if (留 !== 'sortpanel') { if (typeof closeSort === 'function') closeSort(); else 藏('sortpanel') }
  if (留 !== 'projpanel') { if (typeof 关工程面板 === 'function') 关工程面板(); else 藏('projpanel') }
  if (留 !== 'backuppanel') { if (typeof 关工程备份 === 'function') 关工程备份(); else 藏('backuppanel') }
}

/* ============================================================
   新手引导：「这一格可以空着」
   ------------------------------------------------------------
   简单模式下，把**不填也能跑**的东西标出来。
   新手最容易犯的错是以为每一格都得填满 —— 于是卡在某一格上，
   或者硬填些没用的东西，反而把卡弄乱。

   **只在简单模式显示。** 详细/专家模式的人是知道自己在干什么的，
   满屏的「可不用」只是噪声。
   ============================================================ */
function opt() {
  if (STATE.ui !== 'simple') return '';
  return '<i class="opt-tag" title="这一格可以空着，不影响卡能不能跑">可不用</i>';
}

function star(v) { return starOf(v); }
/* estTokens 删了 —— 只服务已删的预览页和设定库表。 */
/* 包装：把界面全局喂给引擎的 currentSIn */
function currentS(entry) { return currentSIn(entry, RUNTIME, CTX); }

function inEdges(short) {
  var out = [];
  CARD.entries.forEach(function (e) {
    (e.links || []).forEach(function (l) { if (l.to === short) out.push({ from: e.short, type: l.type, weight: l.weight }); });
  });
  return out;
}

function warningsFor(entry) {
  var w = [];
  var aliases = (entry.aliases || []).concat([entry.title]);
  CARD.entries.forEach(function (other) {
    if (other.short === entry.short) return;
    var otherNames = (other.aliases || []).concat([other.title]);
    aliases.forEach(function (a) {
      if (otherNames.indexOf(a) >= 0) w.push('别名「' + a + '」与 ' + other.short + ' ' + other.title + ' 重复，命中会打架');
    });
  });
  /* **这条警告删了。** 原来写的是「还没有任何关系，永远进不了图传播」——
   「图传播」是工作室自己的算法，运行时没有（卡里没有关系字段）。
   拿一个不存在的东西当警告，只会让人白花时间去连线。 */
  if (!entry.body) w.push('没有正文，最高只能到「只提一句」');
  if (entry.visibility === 'restricted') w.push('受限条目，不会出现在名单里，也不给所有角色看');
  return w;
}

/* ---------------- 左栏：结构树 ---------------- */
function matchesQuery(e, q) {
  if (STATE.onlyCode && contentModeOf(e) !== 'ejs') return false;
  if (!q) return true;
  var hay = [e.title, e.short, e.digest, e.body, (e.aliases || []).join(' ')].join(' ').toLowerCase();
  return hay.indexOf(q.toLowerCase()) >= 0;
}

/* ============================================================
   板块折叠状态（记忆）
   ------------------------------------------------------------
   key 带上卡名 —— 两张卡各自记各自的。
   不带的话，在 A 卡把「事件」折上，切到 B 卡它也折着，很怪。
   ============================================================ */
var 折叠记忆 = null;
function 读折叠记忆() {
  if (折叠记忆) return 折叠记忆;
  折叠记忆 = {};
  try {
    var s = localStorage.getItem('eleckoi.fold.' + (CARD.name || 'untitled'));
    if (s) 折叠记忆 = JSON.parse(s) || {};
  } catch (e) {}
  return 折叠记忆;
}
function 板块折着的(bk) { return 读折叠记忆()[bk] === true; }
function 记板块折叠(bk, 折) {
  var m = 读折叠记忆();
  if (折) m[bk] = true; else delete m[bk];
  try { localStorage.setItem('eleckoi.fold.' + (CARD.name || 'untitled'), JSON.stringify(m)) } catch (e) {}
}

/* ============================================================
   **顶上一个「新增条目」—— 直接摆出来，不用先猜。**
   ------------------------------------------------------------
   用户：「制卡界面需要在上面比较显眼的地方放个新增设定库条目的按钮」

   原来只有每个板块标题右边那个小小的「+」：
     · 它长在 <summary> 里，得先**展开**那个板块才看得到
     · 一个 18px 的方块，看不出是「新建」
     · 而且它只认板块 —— 建出来一律落在**该板块的第一子板块**
       （想建个「地点」，得先建出来再挪过去）

   现在这个是全宽的实心按钮，摆在卡片信息下面第一眼的位置；
   点开是**三个板块各自的子板块**，点哪个建哪个，一步到位。
   ============================================================ */
/* ============================================================
   **这个工作台开的是哪个工程。**
   ------------------------------------------------------------
   破坏性接口（清空）现在要求请求里**说清你要动的是哪一张** ——
   服务端对不上就拒绝，一个字节都不动。所以这里得把名字带上。

   名字来自 `/api/state`（projects.js 取过一次，存在 PROJ.现在的）。
   **拿不到就返回空字符串** —— 服务端那边会拒绝。
   宁可什么都不做，也不许猜一个名字去清别人的卡。
   ============================================================ */
function 现在工程名() {
  /* ① `STORE.project` 是 /api/state 给的完整路径，最后一段就是工程名。
        这个是**启动时**就拿到的（STORE.boot），比 PROJ 那条路早。 */
  try {
    var p = String((typeof STORE !== 'undefined' && STORE && STORE.project) || '').replace(/[\\/]+$/, '')
    var m = /[\\/]([^\\/]+)$/.exec(p)
    if (m && m[1]) return m[1]
    if (p && p.indexOf('/') < 0 && p.indexOf(String.fromCharCode(92)) < 0) return p
  } catch (e) {}
  /* ② 退到 projects.js 那份（它是另发一次 /api/state 取回来的） */
  if (typeof PROJ !== 'undefined' && PROJ && PROJ.现在的) return String(PROJ.现在的)
  return ''
}

var 新增开着 = false;
function 新增条目栏() {
  var h = '<div class="addbar">';
  h += '<button class="add-entry' + (新增开着 ? ' on' : '') + '" id="add-entry"' +
    ' title="新建一条设定。点开选它属于哪一类 —— 人物、地点、规矩、主线……">' +
    '＋ 新增条目</button>';
  if (新增开着) {
    h += '<div class="add-pick" id="add-pick">';
    ['entity', 'event', 'concept'].forEach(function (bk) {
      var b = BOARDS[bk];
      h += '<div class="add-grp">';
      h += '<div class="add-grp-h" style="color:' + b.color + '">' + b.label + '</div>';
      h += '<div class="add-subs">';
      Object.keys(b.subs).forEach(function (sk) {
        h += '<button class="add-sub" data-add="' + bk + '/' + sk + '"' +
          ' title="' + esc(b.subs[sk].what || b.subs[sk].label) + '">' +
          '＋ ' + esc(b.subs[sk].label) + '</button>';
      });
      h += '</div></div>';
    });
    h += '</div>';
  }
  h += '</div>';
  return h;
}

/* ============================================================
   **B41-2 · 建完人物，下一步就是给 TA 传立绘。**
   ------------------------------------------------------------
   用户：「人物建好了，下一步要传立绘 —— 可我不知道在哪个页、
          点哪个按钮，只能一个个试。」

   这张卡长在**设定库条目列表**顶上（刚建完人物、正看着列表的地方），
   一句话说清：建好人物只是「这人是谁」，要在剧情里出现还得有立绘。

   **取哪个人**（三级退让，宁可不出也不出一个点了没用的按钮）：
     ① 现在选中的那条，得是 entity / person_*
     ② 否则列表里第一条 entity / person_*
     ③ 都没有 → 返回 null，这张卡不画（不出一个点了没用的按钮）

   用在什么地方：左栏设定库列表，每次重画都重新算。
   怎么改：改文案就改这里；改「点了去干嘛」改下面那个点击处理。
   改了影响什么：只是多一张卡，不动条目数据 —— 不点它，卡和以前一模一样。
   ============================================================ */
function 立绘接引人() {
  var 人 = null;
  try {
    var 选中 = byShort(STATE.selected);
    if (选中 && 选中.board === 'entity' && String(选中.sub || '').indexOf('person_') === 0) 人 = 选中;
    if (!人 && CARD && CARD.entries) {
      for (var i = 0; i < CARD.entries.length; i++) {
        var e = CARD.entries[i];
        if (e && e.board === 'entity' && String(e.sub || '').indexOf('person_') === 0) { 人 = e; break }
      }
    }
  } catch (e) {}
  return (人 && 人.title) ? 人 : null;
}
function 立绘接引条() {
  var 人 = 立绘接引人();
  if (!人) return '';
  var 名 = esc(人.title);
  return '<div class="lipic-guide" style="background:linear-gradient(180deg,#efe9ff,#fbf9ff);' +
    'border:1px solid #5b3fd0;border-radius:12px;padding:12px 14px;margin:0 0 12px">' +
    '<b style="display:block;font-size:var(--fs);color:#3a2a7a;margin-bottom:4px">下一步：给「' + 名 + '」传立绘</b>' +
    '<div style="font-size:var(--fs-mid);color:var(--tx-2);line-height:1.9">' +
    '建好人物只是「这人是谁」；要在剧情里出现，还需要<strong>立绘</strong>（每个表情一张图）。</div>' +
    '<div style="font-size:var(--fs-xs);color:var(--tx-4);line-height:1.7;margin-top:4px">' +
    '点了会跳到「美化 → 插入素材」，并<strong>自动选好「立绘」和这个人物</strong> —— 到那儿只要挑表情、传图就行。</div>' +
    '<button class="rbtn" data-go-lipic="1" style="margin-top:8px" title="点了会跳到「美化 → 插入素材」：类别自动落在「立绘」、人物自动选中「' + 名 + '」；到那儿只选表情、传图。">去传立绘</button>' +
    '</div>';
}

function renderTree() {
  var q = STATE.query || '';
  var shown = 0;
  var html = cardHeader();
  /* 摆在卡片信息**下面第一行** —— 「这是哪张卡」讲完之后，
     紧接着就是「往里加东西」，顺序和作者的动作顺序一致。 */
  html += 新增条目栏();
  /* B41-2：刚建完人物、眼睛还在这一栏 —— 下一步的手就摆在这儿。 */
  html += 立绘接引条();
  /* **批量词条归类**：用户要它「做大一些、放上面一些、尽量显眼」——
     所以从下面那排小工具里挪到卡名下面、新增条目上面，并给它主按钮样式。 */
  html += '<div class="sortbar">' +
    '<button class="tfbtn tfbtn-main" id="open-sort"' +
    ' title="一次把一批条目挪到别的板块 / 子板块去。导进来的卡常常全挤在一个子板块里 —— 这个是给你归类的。">' +
    '⇄ 批量词条归类' + (_挤 ? '<b>' + _挤 + '</b>' : '') + '</button>' +
    (CARD.entries.some(可AI整理事件) ? '<button class="tfbtn" data-event-tidy="">AI 批量整理事件</button>' : '') +
    '</div>';
  var codeCount = CARD.entries.filter(function (e) { return contentModeOf(e) === 'ejs'; }).length;
  /* **「只看模板」按下去会横着长一截。**
     原来展开时旁边多插一个 .tfhint（"跨板块看所有 EJS 条目"），
     工具条是两个控件并排 —— 挤不下就换行，于是出现一条竖着的怪东西。
     现在：提示挪进 title（鼠标悬停能看），按钮本身宽度固定。 */
  /* ============================================================
     **批量归类入口（和「只看模板」并排）。**
     ------------------------------------------------------------
     用户：「有什么办法能快速手动让制作者切换卡的模块，
            而不是进去一个一个点着改」

     它俩是同一类工具：**换个角度把全部条目摊开看**，而不是一条条点进去。
     所以不做成第 12 个页签（那排标签已经够长了），做成左栏里的一个开关。

     平时不显眼；只有当**一大半条目挤在同一个格子里**时，
     右边才挂个数字 —— 那正是「导进来的卡还没归过类」的样子。
     ============================================================ */
  var _挤 = (function () {
    var m = {};
    CARD.entries.forEach(function (e) { var k = e.board + '/' + e.sub; m[k] = (m[k] || 0) + 1 });
    var 数 = 0;
    Object.keys(m).forEach(function (k) { if (m[k] > 数) 数 = m[k] });
    return (数 >= 10 && 数 >= CARD.entries.length * 0.6) ? 数 : 0;
  })();
  html += '<div class="treefilter">' +
    /* **玩法下拉条删了。** 那个模式引用的工具根本不存在 ——
       留着只会让人以为它能用。 */
    '</div>';
  html += reslotPanel();
  ['entity', 'event', 'concept'].forEach(function (bk) {
    var b = BOARDS[bk];
    var list = CARD.entries.filter(function (e) { return e.board === bk && matchesQuery(e, q); });
    /* ============================================================
       三大模块 = 可折叠的 details
       ------------------------------------------------------------
       用户：「左边的三大模块，要能有单独的折叠功能，以防止以后遇到
              很多条目，这样能折叠起来。」

       用原生 <details> —— 键盘可达、手风琴行为都对，不用自己管状态。

       **折叠状态记在 localStorage 里**（key 带卡名）：
       条目一多就会经常折着看，刷新一次全展开很烦；
       不带卡名的话，在 A 卡折上「事件」，切到 B 卡它也折着。

       **默认展开** —— 空着的时候折起来，用户会以为坏了。
       ============================================================ */
    var 折着 = 板块折着的(bk);
    html += '<details class="board-group board-' + bk + '"' + (折着 ? '' : ' open') +
      ' data-board-fold="' + bk + '">';
    /* 板块头就是 summary —— 点它折叠。 */
    html += '<summary class="board-head" style="color:var(--bd-' + bk + ')">' +
      '<i class="fold-caret" aria-hidden="true"></i>' +
      '<span class="dot" style="background:var(--bd-' + bk + ')"></span>' + b.label +
      '<span class="count">' + list.length + '</span>' +
      /* ============================================================
         「+ 新建」放在 summary **里面**
         ------------------------------------------------------------
         **我一开始以为不能放** —— 怕点它会连带折叠面板。所以先做成
         单独一行挂在 details 里（很难看，用户说「丑陋多余」），
         后来又改成绝对定位钉在角上（要写死一个 magic number）。

         实测推翻了那个假设（Chromium，也就是 ElecKoi 跑的引擎）：
           点 summary 本身      → 折叠  ✓
           点 summary 里的文字  → 折叠  ✓
           点 summary 里的按钮  → **不折叠**

         所以放进 summary 是安全的，而且**天然对齐** ——
         和那行字同一个 flex 行，字体变了也不会错位。
         （绝对定位那版要写死 top: 13px，字号一改就歪。）
         ============================================================ */
      /* ============================================================
         **板块级：统一开 / 统一关。**
         ------------------------------------------------------------
         用户：「还要加上统一开统一关的按钮。」

         按钮放在 summary **里面** —— 实测（Chromium）点 summary 里的
         按钮不会连带折叠，那个「+ 新建」就是这么放的。

         数字标的是「这个板块里现在关着几条」。全开着的时候不显示，
         免得每行都挂个 0。两边都点不动时按钮自己禁用（disabled）。
         ============================================================ */
      (function () {
        var 板条 = CARD.entries.filter(function (x) { return x.board === bk });
        var 关数 = 板条.filter(function (x) { return x.enabled === false }).length;
        return '<span class="bsw">' +
          (关数 ? '<em>' + 关数 + ' 关</em>' : '') +
          '<button class="bsw-b" data-board-sw="on" data-board="' + bk + '"' +
          (关数 ? '' : ' disabled') + ' title="把这个板块里关着的全打开">全开</button>' +
          '<button class="bsw-b" data-board-sw="off" data-board="' + bk + '"' +
          (关数 === 板条.length ? ' disabled' : '') + ' title="把这个板块里的全关掉（不进卡，但文件还在）">全关</button>' +
          '</span>';
      })() +
      '<button class="new-btn board-new" data-new="' + bk + '" title="新建一条">+</button>' +
      '</summary>';
    /* ============================================================
       **这里原来残留着三行旧代码**（上次把它改成 details 时漏删的）：
            '<span class="dot"...></span>' + b.label;   ← 悬空的一行
         html += '<span class="count">'...              ← 第二个数字
         html += '<button class="new-btn"...>+</button></div>';  ← 第二个十字

       那三行造成两个现象：
         ① 数量数字和「+」各出现两次（用户：「左下也有一个」）
         ② **末尾那个 `</div>` 把结构弄坏了** —— 它不属于任何
            开始标签，于是后面两个板块被浏览器当成嵌在第一个
            details 里面。折叠「实体」就把「事件」「概念」一起折了。

       （这就是用户报的「最上面实体折叠时，怎么把下面两个也折叠了」。）
       ============================================================ */
    Object.keys(b.subs).forEach(function (sk) {
      var items = list.filter(function (e) { return e.sub === sk; });
      if (!items.length) return;
      shown += items.length;
      /* ============================================================
         细项分组头
         ------------------------------------------------------------
         用户：「还要加一个不同细项的分支图标 ⋯⋯ 并且排列也要分隔开。」

         **原来根本没有这一行。** CSS 里早就写着 .sub-head 的样式，
         但 app.js 从来没渲染过它 —— 所以「人物 · 主要/在场」和
         「物品 · 关键」在树里是一串连着的，看不出分界。
         现在每个有内容的细项顶上挂一行小标题（图标 + 名字 + 条数）。
         ============================================================ */
      var 细 = b.subs[sk] || {};
      html += '<div class="sub-head"><i class="sub-ico">' + (细.icon || '·') + '</i>' +
        '<span>' + esc(细.label || sk) + '</span>' +
        '<em>' + items.length + '</em></div>';
      /* ============================================================
         排序 + 标记：换成**真的那一根轴**
         ------------------------------------------------------------
         原来这里是：
           · 按 importance 排序
           · 一个圆点显示 P 值算出来的档位（"现在：完整讲"）
           · 一个星星显示重要度
         ——三样都建立在工作室那套模型上，而那个模型运行时不存在
         （卡里没有 importance、没有档位）。

         换成真的一根轴：**触发方式**。它进卡（trigger_mode），
         而且正是"AI 会不会看到它"的答案。
         ============================================================ */
      var 触发Of = function (x) {
        var f = x.flags || [];
        return f.indexOf('always') >= 0 ? 'always'
          : (f.indexOf('ondemand') >= 0 ? 'ondemand' : 'keyword');
      };
      var 序 = { always: 0, keyword: 1, ondemand: 2 };
      items.slice().sort(function (a, c) {
        var d = 序[触发Of(a)] - 序[触发Of(c)];
        if (d) return d;
        return String(a.short).localeCompare(String(c.short));
      }).forEach(function (e) {
        var 触 = 触发Of(e);
        var 标 = {
          always: ['常', '每轮都在 AI 眼前（提示词常驻）'],
          keyword: ['词', '说到它的名字或别名才拿出来'],
          ondemand: ['选读', '= ElecKoi 的「选读 · Agent 读取」：平时不出场，AI 主动去翻才拿到']
        }[触];
        var 关着2 = e.enabled === false;
        html += '<div class="tree-item' + (STATE.selected === e.short ? ' active' : '') +
          (关着2 ? ' off' : '') + '" data-short="' + e.short + '">';
        html += '<span class="trig ' + 触 + '" title="' + 标[1] + '">' + 标[0] + '</span>';
        /* 细项图标（引擎那张 SUB_ICONS 表）。
           和「词/常」那个徽章是两个维度：左边说的是「AI 什么时候看得到」，
           这个说的是「这是什么东西」。排版上要分开一点。 */
        html += '<span class="sub-ico" title="' + esc((b.subs[e.sub] || {}).label || '') + '">' +
          ((b.subs[e.sub] || {}).icon || '·') + '</span>';
        html += '<span class="tt">' + esc(e.title) + '</span>';
        /* ============================================================
           **这条是战斗包写进来的**（2026-10-28 · 清单 B1-2）
           ------------------------------------------------------------
           作者：「战斗 mod 包的东西都要打标记的，不会忘记了吧？」
           标记字段一直在（`mod: '战'`，`战标记` 门禁钉着），但界面上
           **一个字都看不见** —— 作者只能靠记性分「哪些是我写的、
           哪些是装战斗包时塞进来的」。卸载战斗包时更明显：
           条目忽然少了一批，他无法预判会少哪批。

           只做**左栏列表**的角标，不进标题、不进正文：
           标题进 AI 必读清单（每轮都念），正文进上下文 ——
           两处都不该出现内部记号。
           ============================================================ */
        if (String(e.mod == null ? '' : e.mod).trim() === '战') {
          html += '<span class="modz" title="战斗包写进来的（装战斗包时生成；卸载时会一起撤掉）">战</span>';
        }
        html += '<span class="handle">' + e.short + '</span>';
        /* 没填别名的「关键词触发」条目 —— 只有玩家说全名才会出现。
           那是真会出问题的一类，在列表上标出来。 */
        if (触 === 'keyword' && !(e.aliases || []).length) {
          html += '<span class="nowarn" title="没填别名 —— 玩家得说全「' + esc(e.title) + '」才会出现">没别名</span>';
        }
        /* 「这条是哪来的」—— 导进来的标出来。
           和「没别名」同一排、同一个做法。悬停看完整说明。 */
        if (e.from && e.from.src) {
          html += '<span class="frommark" title="' + esc(来源说明(e.from)) + '">' +
            esc(e.from.src) + '</span>';
        }
        /* 悬停才出现的两个小按钮 —— 常显的话整个列表会糊成一片。
           **删除放到列表里**是因为它本来就是"对列表的一个操作"，
           放在编辑器顶部既远又危险（拉滚动条时容易碰到）。 */
        html += '<span class="item-ops">' +
          '<button class="op-lock' + (e.locked ? ' on' : '') + '" data-lock="' + e.short + '" ' +
          'title="' + (e.locked ? '已经锁上了，点一下解锁' : '锁上，防止误删') + '">' + (e.locked ? '🔒' : '🔓') + '</button>' +
          (e.locked ? '' : '<button class="op-del" data-del="' + e.short + '" title="删掉这一条">✕</button>') +
          '</span>';
        /* ============================================================
           **开关图标 —— 永远显示，不能只在悬停时出现。**
           ------------------------------------------------------------
           锁和删是「偶尔做一次」的动作，藏起来让列表干净。
           但开关是**状态**：悬停才显示的话，不扫过去就不知道哪几条关着。

           放在 item-ops **后面**：那两个按钮是 display:none → 悬停才出现，
           排在开关前面的话，一悬停开关就被推着走。放最后就钉在右边不动。

           样子是「左右横移的滑块」—— 这是用户点名要的那种图标。
           ============================================================ */
        html += '<button class="ent-sw' + (关着2 ? '' : ' on') + '" data-enabled="' + e.short + '"' +
          ' aria-pressed="' + (关着2 ? 'false' : 'true') + '"' +
          ' title="' + (关着2
            ? '已关：不进卡。点一下打开'
            : '已开：会进卡。点一下关掉（文件还在你的工程里，随时能开回来）') + '">' +
          '<i aria-hidden="true"></i></button>';
        html += '</div>';
      });
    });
    /* **要关 details，不是关 div。**
       这个外层原来是 <div class="board-group">，我把它改成了 <details>，
       却把这里的 `</div>` 忘了改 —— 于是 details 从来没闭合，
       后面两个板块被浏览器当成嵌在第一个里面。
       **折叠「实体」就把「事件」「概念」一起折了。** */
    html += '</details>';
  });
  /* ============================================================
     群聊说明放最下面
     ------------------------------------------------------------
     它原来是第三块（工具条下面），**挡在条目列表前面** ——
     而条目列表才是这一栏的主角。一条"这个功能做不了"的说明
     占据最好的位置，本末倒置。

     挪到列表最后：想看的能翻到，不想看的不会撞见。
     收起状态下只剩一行小字，不占地方。
     ============================================================ */
  html += groupChatNote();

  if (q || STATE.onlyCode) {
    html = '<div class="tree-search">' +
      (q ? '搜索「' + esc(q) + '」' : '') + (STATE.onlyCode ? '只看模板条目' : '') +
      ' 找到 <b>' + shown + '</b> 条' +
      '<button id="search-clear">清空</button></div>' + html;
    if (!shown) html += '<div class="empty">没有匹配的条目</div>';
  }
  document.getElementById('tree').innerHTML = html;
  同步作者资料();
}

/* ---------------- 说明气泡 ---------------- */
/* ============================================================
   那个「?」
   ------------------------------------------------------------
   改过两次，现在是这样：

   **完整说明塞进悬停提示，默认不展开。**
   原来是点一下展开一个方框 —— 方框会把页面撑得很长，
   十几条说明同时展开的话，编辑器厚得没法看。

   但**还能钉住**：点一下那个 ? 就把方框固定在那儿（长说明读起来比
   悬停舒服，鼠标一动就没了）。再点一下收起来。
   ============================================================ */
function exp(key) {
  var e = EXPLAIN[key];
  if (!e) return '';
  var on = STATE.explainAll || STATE.explainOne[key];
  /* 悬停提示里是**完整**的说明（标题 + 正文），不是只有标题 ——
     不然用户还是得点开才能看到内容。 */
  var 提示 = e.t + (e.d ? '\n\n' + e.d : '');
  var h = '<button class="qmark' + (on ? ' on' : '') + '" data-exp="' + key + '"' +
    ' title="' + esc(提示) + '" aria-label="' + esc(e.t) + '">?</button>';
  if (on) h += '<div class="expbox" data-exp-box="' + esc(key) + '" tabindex="-1"><b>' + esc(e.t) + '</b>' + esc(e.d) + '</div>';
  return h;
}

/* ============================================================
   角落里的「?」—— 说明统一收进这里
   ------------------------------------------------------------
   用户的要求：「所有黄色的说明全都变成问号藏在相应角落」。

   以前界面上到处是暖黄色的方框（--bg-note）：变量页开头一块 350px、
   正则页 173px、设定库四五块、每条规则下面还有一条小黄条。
   一屏里好几块，把真正要操作的东西挤没了 —— 而且黄色和
   「警告」是同一个色系，看久了分不清哪个才是要处理的。

   现在统一成两个东西：

     ?          一个淡色的小圆点，待在它说明的那一块的**右上角**
     悬停       看全文（不用点）
     点一下     钉住（长说明鼠标一动就没了，钉住才读得完）

   **默认全部收起来**（STATE.explainAll 改成 false）——
   顶栏那个「说明」开关一按可以全展开，不用一个个点。
   ============================================================ */
function 剥标签(h) {
  return String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

/* 角落的「?」+ 展开后的说明框（正文可以是 HTML） */
/* ============================================================
   qtip · 角落那个「?」
   ------------------------------------------------------------
   第 4 个参数 教程节 —— 传了就在说明框底部加一个「去看教程」。

   用户：「在相应的页面进行链接，当有人点相应页面的问号时，
          提示教程并跳转到教程。」

   **链接只在框展开时出现**（跟说明正文一起）——
   不然每个「?」旁边都挂一个按钮，界面会很吵。
   ============================================================ */
function qtip(键, 标题, 正文, 教程节) {
  if (!标题 && !正文) return '';
  var k = 't:' + 键;
  var on = STATE.explainAll || STATE.explainOne[k];
  var 提示 = 剥标签(标题) + (正文 ? '\n\n' + 剥标签(正文) : '');
  var h = '<button class="qmark cor' + (on ? ' on' : '') + '" data-exp="' + esc(k) +
    '" title="' + esc(提示) + '" aria-label="说明">?</button>';
  if (on) {
    h += '<div class="expbox corbox" data-exp-box="' + esc(k) + '" tabindex="-1">' +
      (标题 ? '<b>' + 标题 + '</b>' : '') + (正文 || '');
    if (教程节 && typeof 找教程 === 'function' && 找教程(教程节)) {
      h += '<button class="tut-link" data-tut="' + esc(教程节) + '">' +
        '去新手教程看「' + esc(找教程(教程节).title.split('：')[0]) + '」的完整例子 →</button>';
    }
    h += '</div>';
  }
  return h;
}

/* ============================================================
   徽章：按「到底进不进卡」分，不按「改不改注意力」
   ------------------------------------------------------------
   原来这里写的是「直接改注意力 / 间接影响 / 只改内容」——
   把工作室那套档位算法当成了运行时的真事。

   但查证之后：**卡里没有重要程度、没有地板、没有档位**。
   运行时只认 trigger_mode / position / keywords /
   agent_selection_hint / variable_config 这几样。

   所以标签改成按"进不进卡"分 —— 那是能验证的，
   而且作者真正需要知道的就是这个。
   ============================================================ */
var ATT = {
  real:  { label: '写进卡',    why: '这一项会真的进卡 —— ElecKoi 直接认，不靠插件' },
  sim:   { label: '工作室推演', why: '只在工作室这一侧算，写不进卡 —— 运行时看不到' },
  /* 兼容旧用法：high/mid/low 都映射到实情 */
  high:  { label: '写进卡',    why: '这一项会真的进卡' },
  mid:   { label: '写进卡',    why: '这一项会真的进卡' },
  low:   { label: '只改文字',  why: '正文内容进卡；它决定"看到什么"，不决定"想不想起来"' }
};

function att(level) {
  var a = ATT[level];
  if (!a) return '';
  return '<span class="att-badge att-' + level + '" title="' + esc(a.why) + '">' + a.label + '</span>';
}

/* ============================================================
   注意力板块：把"会影响 AI 想起来的东西"整合成一块
   ------------------------------------------------------------
   原来这几样散在三个 tagbar 里（归属 / 重要程度+触发方式 / 图例），
   加起来七百多像素高，而且**彼此看不出是一组**：
   用户改完重要程度，不知道它和下面那个"触发方式"是同一类东西。

   现在合成一个框，四行，每行一个标签 + 一排按钮：
     一键预设 · 重要程度 · 触发方式 · 归属
   底下给一句**结论** —— "所以这条现在会怎么被处理"。
   那是最有用的一句，原来藏得到处都是。

   **不缩略**：每个选项都直接摆着，只是归到一个框里。
   ============================================================ */
/* ============================================================
   只渲染指定的 flag 组，每组一行「左标签 + 右按钮」
   ------------------------------------------------------------
   flagEditor 是**整体**渲染的（三组一起），但注意力板块只要
   触发方式 + 谁能看这两组 ——「其它属性」自己写着「不影响触发」，
   放进「注意力」这个框里会自相矛盾。
   所以这里按组挑着渲染，样式和 att-row 对齐。
   ============================================================ */
function attFlags(e, 要的组) {
  var n = normalizeFlags(e.flags);
  var h = '';
  /* 冲突提示要留着 —— 两个触发方式同时选中时它必须看得见 */
  if (n.conflict) {
    h += '<div class="box-critical conflict-box">这条的触发方式同时选了 <b>' +
      n.conflictList.join('、') + '</b>。数据里只应该有一个 —— 现在实际生效的是 <b>' +
      n.trigger + '</b>，其它的会被静默忽略（包括别名）。' +
      '<button class="fix-btn" id="fix-flags">按当前生效的修好</button></div>';
  }
  FLAG_GROUPS.filter(function (g) { return 要的组.indexOf(g.id) >= 0 }).forEach(function (g) {
    h += '<div class="att-row att-flagrow">' +
      '<span class="att-lab">' + g.label + '<em>' + g.note + '</em></span>' +
      '<div class="att-body">';
    g.items.forEach(function (it) {
      var on = g.id === 'traits' ? (n.traits.indexOf(it.id) >= 0) : (n[g.id === 'trigger' ? 'trigger' : 'visibility'] === it.id);
      var attr = g.id === 'traits' ? 'data-flag="' + it.id + '"' : 'data-flag-set="' + it.id + '"';
      h += '<button class="flagchip tone-' + it.tone + (on ? ' on' : '') + '" ' + attr + '>' +
        '<b>' + it.label + '</b>' +
        /* 兜一层：万一以后加标记又忘了写 ele，也不该在界面上漏出 undefined。
           触发方式改用作者能看懂的三档名，不露内部开关词「两个都不选」。 */
        '<span class="fc-ele">ElecKoi：' + (g.id === 'trigger'
          ? ({ always: '常驻', keyword: '关键词触发', ondemand: '按需' }[it.id] || it.label)
          : (it.ele || '（无对应字段）')) + '</span>' +
        '<span class="fc-desc">' + it.desc + '</span>' +
        '</button>';
    });
    h += '</div></div>';
  });
  return h;
}

/* ============================================================
   注意力板块
   ------------------------------------------------------------
   **改过一次方向。** 原来这里标着「直接改注意力」，摆着
   一键预设 / 重要程度 / 触发方式 / 谁能看 / 归属 五样。

   但查证之后发现：**只有两项真的写进卡**。

     ✓ 触发方式 → trigger_mode        ElecKoi 直接认
     ✓ 插入位置 → position            ElecKoi 直接认
     ✗ 重要程度 → 只进 params.json    运行时看不到
     ✗ 谁能看   → ElecKoi 没这个字段  本来靠插件过滤，插件也写不进去
     ✗ 关系     → 同上
     ✗ 场景锚点 → 同上

   证据：8 个在插件加载期间写出的会话桥，**一个 source_short 都没有** ——
   说明插件写的投影根本没到运行时。而卡基线的字段全集里，
   没有任何"权重 / 档位 / 优先级"类的东西。

   所以这一块**只留真能用那两项**，其余收进下面的「实验模式」灰框，
   代码留着，等 ElecKoi 开放字段再接回来。
   ============================================================ */
/* 注意力面板删了 —— 触发方式已经挪到简单模式第 2 步。 */

/* ============================================================
   实验模式：写不进卡的那些
   ------------------------------------------------------------
   **灰着，点不动。** 但代码留着 —— 等 ElecKoi 开放字段，
   把 disabled 去掉就能用。

   为什么灰着而不是删掉：
     ① 这些设定对**作者理清思路**仍然有价值（"这条到底多重要"）
     ② 删了的话，等 ElecKoi 开放时得重写
     ③ 摆在这儿本身是信息 —— 让人知道工作室打算做什么
   ============================================================ */
/* 实验模式框删了 —— 里面每个控件都是「写不进卡」的：一键预设 / 重要程度 / 地板半衰期 / 谁能看 / 场景锚点 / 局部变量 / 关系编辑器。 */

/* ============================================================
   图例：这个界面上哪些东西真的进卡
   ------------------------------------------------------------
   原来写的是「哪些东西会影响 AI 的注意力」，分三级：
   直接改注意力 / 间接影响 / 只改内容。

   **那个分法是错的。** 它假定工作室算出来的档位会传给运行时 ——
   但查证下来：卡里没有重要程度、没有地板、没有档位，
   运行时只认那五六样字段。

   所以图例改成按「进不进卡」分 —— 这是能验证的，
   而且作者真正要知道的就是这个。
   ============================================================ */
/* 图例删了 —— 它解释的那套徽章体系（真的 / 推演）已经不存在了。 */

/* normalizeFlags / packFlags 搬到 engine.js 了 —— 制作器和插件共用一份 */

/* 这条在 ElecKoi 设定库里会是什么样（一句话版） */
/* ============================================================
   **「这条是从哪儿来的」—— 说给用户听的那句话。**
   ------------------------------------------------------------
   服务端导入时会写 `_from`（`ElecKoi 卡` / `世界书` / `一键制卡`…），
   接口里读成 `e.from = { src, ver, at }`。

   用户的原话是**「分不清哪些是导进来的」** ——
   那张卡 680 条里 338 条是重复导入的，他没法一眼看出一张卡里
   哪些是自己写的、哪些是机器塞进去的。

   老数据只有个来源名（没有版本和时间），所以那两段是**有才加**。
   ============================================================ */
function 来源说明(f) {
  if (!f || !f.src) return '';
  var s = '来自 ' + f.src;
  if (f.ver) s += '（用 ' + f.ver + ' 导进来的）';
  if (f.at) {
    var d = new Date(f.at);
    if (!isNaN(d.getTime())) {
      var p = function (n) { return (n < 10 ? '0' : '') + n };
      s += '　' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
        ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
  }
  return s;
}

/* 顶部那句「在 ElecKoi 里会变成什么」。
   触发方式用下拉里同一套协议名（常驻 / 关键词触发 / 按需），
   不再写 ElecKoi 内部的「两个都不选 / 提示词常驻」——小白看不懂。
   简单档的触发方式就在下面第 2 步的下拉里，这里不重复念一遍。 */
function eleLine(e, 简) {
  var pos = positionOf(e);
  var 触发 = '';
  if (!简) {
    var f = e.flags || [];
    var t = f.indexOf('always') >= 0 ? '常驻'
      : (f.indexOf('ondemand') >= 0 ? '按需' : '关键词触发');
    触发 = '触发 <b>' + t + '</b>　·　';
  }
  return '<div class="box-plain ele-line">在 ElecKoi 里：' + 触发 + '插入 <b>' +
    eleLabel(ELE_POSITIONS, pos) + '</b></div>';
}

/* ---------------- 简单模式：编辑器 ---------------- */
/* ============================================================
   简单模式：**只剩三块**
   ------------------------------------------------------------
   原来这一页有八块（叫什么 / 是什么 / 多重要 / 什么时候 /
   关键词 / 关系 / 状态 / 素材），每一块都是带底色的卡片，
   一屏塞不下，新手一进来就懵。

   现在：
     1 · 它叫什么        两行输入
     2 · 它是什么        四个又大又宽的下拉条
     3 · 什么话能提到它   关键词（**最有杀伤力的一格**，留着）
     ▸ 补充              全部折叠，都能空着

   **为什么用下拉条**：四个选择原来占掉大半屏 ——
   三个板块按钮（每个两行字）、一排细分、五个星级、三个触发方式。
   改成下拉条之后，四行就装完，而且**每个选项自带说明**，
   信息一点没少，只是收起来了。

   详细 / 专家模式**不动** —— 那两个模式是给想细调的人用的。
   ============================================================ */

/* 板块的说明 —— 用老那三个大按钮上的那句（比 BOARDS.hint 更像人话） */
/* **白话 + 正式类名都要有。**
   白话是给新手看的（"谁"比"实体"好懂），
   正式类名是给作者对上 ElecKoi 界面用的 —— 那边写的是「实体 / 事件 / 概念」。
   只留一个的话，新手看得懂但和 ElecKoi 对不上。 */
var BOARD_DESC = {
  entity:  '谁（实体）　·　人 / 组织 / 地方 / 东西',
  event:   '什么事（事件）　·　发生过或正在发生的事',
  concept: '什么规矩（概念）　·　体系 / 风俗 / 秘密'
};
/* ============================================================
   **触发方式：专业名词 + 白话，两个都写**（2026-10-24 用户）
   ------------------------------------------------------------
   用户：「这个有解释，也要有专业名词（比如第一个要写上：关键词触发，
          第二个是常驻，第三个是什么意思？也是关键词吗?）」

   答案：第三个**不是**关键词触发。它的专业名叫「按需（ondemand）——
   只有 AI 自己想起来去检索才拿得到」，连关键词都不看。
   所以三档并列写成「专业名 · 白话 · 一句取舍」，
   读屏 / 下拉 / 说明三处用的是同一份词，不各写一套。
   ============================================================ */
/* **「按需」就是 ElecKoi 的「选读」**（2026-10-24 用户问：
   「ele 的设定库触发里面只有必读、选读、关键词触发，按需到底是什么？」
   —— 用户说的是对的，所以我们把三档与 ElecKoi 的三个开关一一对上：
     常驻 = 必读(always) · 关键词触发 = 关键词(keyword) · 按需 = 选读(ondemand，Agent 读取)。 */
var USAGE_LABEL = { always: '常驻（= 必读）', keyword: '关键词触发', ondemand: '按需（= 选读 · Agent 读取）' };
var USAGE_DESC = {
  always: '专业名词<b>常驻</b>：每一轮都塞在 AI 眼前。' +
    '<b>只给「少了它整张卡就不对」的东西用</b> —— 用多了会挤掉正文（提示词有预算）。',
  keyword: '专业名词<b>关键词触发</b>：玩家说到它、或者剧情碰到它，才拿出来。' +
    '<b>绝大多数东西用这个</b> —— 不占常驻预算，也不会漏。',
  ondemand: '专业名词<b>按需（ondemand）</b>—— 在 ElecKoi 里叫「<b>选读 · Agent 读取</b>」，' +
    '就是设定库触发的那三个开关里的第三个（必读 / 关键词 / <b>选读</b>）。' +
    '平时完全不出现，<b>连关键词都不看</b>；只有这张卡跑在「能调用工具」的 Agent 里、' +
    'AI 主动来查才拿得到。<b>普通对话里它永远不会出现</b> —— 所以别把「少了它就不对」的东西放这儿。' +
    '它<b>不是关键词触发</b>，别和上一档混。'
};

/* 又大又宽的下拉条。选项文字里带着解释 —— 收起来了但不藏起来。 */
function wideSelect(id, 当前, 选项, 标签, 尾注) {
  /* 选项标签保持简短；完整选中项仅保留在 title 中作补充，不再重复渲染一行。 */
  var 选中 = 选项.filter(function (o) { return String(o[0]) === String(当前) })[0];
  var 全 = 选中 ? String(选中[1]) : '';
  var h = '<label class="wsel">';
  h += '<span class="wsel-lab">' + 标签 + '</span>';
  h += '<select class="wsel-in" id="' + id + '" data-wsel="' + id + '" title="' + esc(标签 + '：' + 全) + '">';
  选项.forEach(function (o) {
    h += '<option value="' + esc(o[0]) + '"' +
      (String(当前) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
  });
  h += '</select>';

  if (尾注) h += '<span class="wsel-note">' + 尾注 + '</span>';
  h += '</label>';
  return h;
}

/* ============================================================
   **B44 · 按大类填内容 + 实时只读「格式预览」**
   ------------------------------------------------------------
   用户原话：
     「填写那些制卡界面的方框时，自动设置好格式，自动设置好要填写的内容……
       最终拼凑成一个完整的格式，并显示在小白填写框的下面（这个显示框无法更改）。
       也算教会了小白什么是格式。」

   三件事的分工（别搅在一起）：
     · 有哪几类 / 每类哪些框 / 怎么拼 / 预览长什么样 —— 全在 `格式预览.js`
       （那里才是唯一真源，`_devcheck/格式预览.mjs` 钉着它）
     · `app.js` 只管两件：**画在哪**、**边打字边把结果写回条目**
     · 写回走 `mutateText`（700ms 防抖、进撤销栈），**不整页重画** ——
       整页重画会让正在打的字丢掉焦点（变量页那个下拉就栽过）

   用在什么地方：简单模式第 2 步（它是什么）下面 —— 选完板块/细分，
     紧接着就是「这一类该怎么填」。
   怎么改：换字段去 `格式预览.js` 的类别表；换位置改 `renderSimpleEditor`
     里那一句插入。
   改了影响什么：只写 `body`（名字框另外写 `title`），
     板 / 子 / 别名 / 关键词 / 其它属性一个字都不动。
   ============================================================ */
function 格式预览卡型() {
  try { return (typeof 是GAL卡 === 'function' && 是GAL卡()) ? 'galgame' : '一般' } catch (e) { return '一般' }
}
function 有格式预览() {
  return typeof 格式预览 !== 'undefined' && 格式预览 && typeof 格式预览.面板HTML === 'function';
}
/* ============================================================
   **A7（2026-10-26 作者）：「性格与标签」的词表从哪来 / 新词写到哪**
   ------------------------------------------------------------
   作者原话：「能随机改的随机改，不能的要收窄啊。变成下拉条，并提示在哪里可以改」。

   面板只负责「显示 chip + 下拉」，词表**不归它定**。这里做两件小事：
     `人物标签库()` —— 把本卡的词表交给面板当选项；
     `人物标签加()` —— 面板点「＋ 新建标签」时，把新词写回那张表并存盘。

   词表用 `关系阶段.读数据().日常.标签库`：**校验人物词条 认的就是那一份**
   （没建过库时它还带默认词，所以下拉一打开就有得选）。关系阶段没装 /
   抛错时才退回 `人物词条规范.标签库()`（读卡原样），不另造第三个来源。
   ============================================================ */
function 人物标签库() {
  try {
    if (typeof 关系阶段 !== 'undefined' && 关系阶段 && typeof 关系阶段.读数据 === 'function') {
      var d = 关系阶段.读数据();
      if (d && d.日常 && Array.isArray(d.日常.标签库)) return d.日常.标签库.slice();
    }
  } catch (e) {}
  try { if (typeof 人物词条规范 !== 'undefined' && 人物词条规范) return 人物词条规范.标签库() } catch (e) {}
  return [];
}
/* 「＋ 新建标签」的落点。
   **卡里还没这块时，先把现在显示的那一份铺进去**：直接建一个空库
   等于把默认词一起清掉，作者会发现下拉里突然少掉二十几个能选的词。 */
function 人物标签加(词) {
  var 库 = 人物标签库();
  var ci = null;
  try { ci = (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO : null } catch (e) {}
  var 键 = '关系阶段表现';
  try { if (typeof 关系阶段 !== 'undefined' && 关系阶段 && 关系阶段.数据键) 键 = String(关系阶段.数据键) } catch (e) {}
  var 卡 = null;
  if (ci) {
    if (!ci[键] || typeof ci[键] !== 'object') ci[键] = {};
    卡 = ci[键];
    if (!卡.日常 || typeof 卡.日常 !== 'object') 卡.日常 = {};
    if (!Array.isArray(卡.日常.标签库)) 卡.日常.标签库 = 库.slice();
  }
  /* 写库这件事**只有 格式预览.加标签到库 一处**（它也管「不重复、清分隔符」） */
  var 新库 = (卡 && 有格式预览()) ? 格式预览.加标签到库(卡, 词) : 库;
  if (ci) { try { if (typeof STORE !== 'undefined' && STORE.saveCard) STORE.saveCard() } catch (e) {} }
  return 新库;
}
/* 交给 `格式预览` 的那点上下文：卡型（有没有演法）+ 子类（物品分战斗类/生活类）+
   动过（作者在这一条的面板上打过字没有，见下面 A2 那段）。
   **只有这三样**，别的它一概不知道 —— 它不该去猜条目上还有什么。 */
/* ============================================================
   **A2（2026-10-26 作者实测）：面板记一个「动过」标记**
   ------------------------------------------------------------
   作者：「外形，来历，谁在用，都有什么用？怎么下面最终显示没体现？」
   —— 预览那块字由 格式预览.面板HTML 画，它拿不到「作者刚打过字」这件事，
   于是老正文不合格式时永远显示旧原文，作者改框看不到变化。

   这个标记**不放条目上**：条目是要落盘 / 导出 / 对比的，
   多一个字段迟早从别的地方漏出来。放在这张表里，随页面活着就够了。
   清掉的两个时机（见下面两处）：换选中条目、手写正文 —— 都是「那一份已经定了」。
   ============================================================ */
var FP动过 = {};
/* ============================================================
   T25 2.1 · 「表单填写 / 详细正文」两个页签共用同一条目
   ------------------------------------------------------------
   · FP页签：每个条目记住作者上次停在哪一页（只影响显示，不写正文）
   · FP表单草稿：表单里改过、还没点「应用表单到正文」的那份
     —— 只放在内存里，不碰 e.body；重新渲染时按 short 恢复
   ============================================================ */
var FP页签 = {};
var FP表单草稿 = {};
/* T25 2.1 补丁：公共标题（#f-title）与表单姓名（人物 / 物品 / 事件 / 概念
   那一格）改的是同一个 title。谁后改谁优先 —— 这个递增序号用来判先后，
   免得「先改标题、再点应用表单」时把新标题回滚成表单里的旧名字。 */
var FP题序 = 0;
function 格式预览选项(e) {
  var 短 = String((e && e.short) || '');
  var 草 = FP表单草稿[短];
  var 红 = '';
  try { if (有格式预览()) 红 = 格式预览.大类Of(e.board, e.sub) } catch (err) {}
  /* 草稿只按「大类」判适用：同大类换细分（人物 主要 ↔ 次要、物品 关键 ↔ 普通）
     格式是同一套，旧草稿必须继续有效；换了**大类**才需要先问作者怎么处理。 */
  var 可用 = !!(草 && 草.脏 && 草.大类 === 红);
  return {
    卡型: 格式预览卡型(),
    子: String((e && e.sub) || ''),
    /* 有草稿 = 作者确实动过表单。这样换条目回来 / 整页重画后，
       「这段是照表单拼的」这条预览说明仍然准确，不会退回老正文。 */
    动过: !!可用,
    /* 草稿只覆盖表单里看得见的那几格；没动过的格仍从正文反填 */
    字段: 可用 ? 草.字段 : undefined,
    改过字段: 可用 ? 草.改过字段 : undefined,
    /* A7：「性格与标签」的下拉选项 = 本卡标签库（唯一真源见 人物标签库） */
    标签库: 人物标签库()
  };
}
/* ============================================================
   T25 2.1 · 表单改动只进草稿，点「应用表单到正文」才写 e.body
   ------------------------------------------------------------
   原来这里打一个字就直接 mutateText；现在先把它拆成两半：
     · 应用格式预览：只收框 + 刷只读预览，正文一个字节都不动
     · 应用表单到正文：作者明确点了按钮，才用合并正文写回
   合并仍走 格式预览.合并正文 —— 格式认不出的手写 / 导入行原样留在末尾。
   ============================================================ */
function 读格式字段与正文(盒, e, 改过字段) {
  var 大类 = 格式预览.大类Of(e.board, e.sub);
  var 字段 = 格式预览.收框(盒);
  /* **没画出来的格不能当空**（2026-10-31 · 作者：「随便动一个东西，系统自动添加的全清空了」）
     ------------------------------------------------------------
     有些格在这一档卡型下不显示（演法只在 galgame、变量后果只在 galgame…），
     可老正文里真有那一行。原来只拿 DOM 里那几个框去拼 → 那些行当场被抹掉，
     而且作者根本看不到是哪一行没了（那个框本来就没画出来）。
     先用「解析(旧正文)」打底，再用框里的值覆盖 —— 框里清了是空串，照样覆盖。 */
  var 选项 = 格式预览选项(e);
  var 旧解 = 格式预览.解析(大类, String(e.body == null ? '' : e.body), 选项);
  Object.keys(旧解).forEach(function (k) { if (字段[k] == null) 字段[k] = 旧解[k] });
  /* 写回仍用「合并正文」：格式认不出来的行（AI 生成的 / 手写的 / 导入的）原样接在末尾，
     不许一改一格就把它们清掉。原文本来就合格式时，它与 拼() 一字不差。 */
  if (改过字段) 选项.改过字段 = 改过字段;
  var 正文 = (typeof 格式预览.合并正文 === 'function')
    ? 格式预览.合并正文(大类, 字段, e.body, 选项)
    : 格式预览.拼(大类, 字段, 选项);
  return { 大类: 大类, 字段: 字段, 正文: 正文 };
}
/* 框里改一个字 → 只更新表单草稿和只读预览；不写正文、不整页重画 */
function 应用格式预览(盒, 改动键) {
  var e = byShort(STATE.selected);
  if (!e || !有格式预览() || !盒) return;
  var 大类 = 格式预览.大类Of(e.board, e.sub);
  if (!大类) return;
  var 短 = String(e.short || '');
  /* A2：动过任意一格 → 预览必须显示「将要写进卡的那段」，不再是旧原文 */
  FP动过[短] = true;
  var 旧草 = FP表单草稿[短];
  var 改过字段;
  if (大类 === '事件' || (大类 === '人物' && 格式预览卡型() !== 'galgame')) {
    改过字段 = (旧草 && 旧草.改过字段 || []).slice();
    if (改动键 && 改过字段.indexOf(改动键) === -1) 改过字段.push(改动键);
  }
  var 包 = 读格式字段与正文(盒, e, 改过字段);
  var 名键 = 格式预览.名键 && 格式预览.名键[大类];
  var 新名 = 名键 ? String(包.字段[名键] == null ? '' : 包.字段[名键]).trim() : '';
  /* 第一次建草稿时，表单姓名框里原本是公共标题；拿它当基线，
     这样「第一次就改名字」也能被认出来。 */
  var 旧字段 = (旧草 && 旧草.字段) ? 旧草.字段 : null;
  var 旧名 = 名键 ? String((旧字段 && 旧字段[名键] != null) ? 旧字段[名键] : e.title).trim() : '';
  var 名序 = 旧草 ? (旧草.名序 || 0) : 0;
  if (名键 && 新名 !== 旧名) 名序 = ++FP题序;
  FP表单草稿[短] = {
    字段: 包.字段, 正文: 包.正文, 脏: true, 大类: 大类, 子: String(e.sub || ''),
    改过字段: 改过字段,
    名序: 名序, 题序: 旧草 ? (旧草.题序 || 0) : 0,
    题值: 旧草 ? 旧草.题值 : String(e.title || ''),
    手写问过: 旧草 ? !!旧草.手写问过 : false,
    /* 三选一还开着时改表单，不能让重建草稿把「等待选择」丢掉 ——
       丢了的话 blur 的 change 会绕过冲突直接把字写进正文。 */
    等待选择: 旧草 ? !!旧草.等待选择 : false
  };
  格式预览.刷预览(盒, 包.正文);
  刷新格式应用条(e);
  同步待应用登记();
}
/* 作者明确点「应用表单到正文」才把草稿合并进 e.body */
function 应用表单到正文(盒) {
  var e = byShort(STATE.selected);
  if (!e || !有格式预览() || !盒) return;
  var 大类 = 格式预览.大类Of(e.board, e.sub);
  if (!大类) return;
  var 短 = String(e.short || '');
  var 草 = FP表单草稿[短];
  var 名键 = 格式预览.名键[大类];
  /* 公共标题比表单姓名后改（题序更新）→ 先把名字框按公共标题同步回来，
     这样拼进正文的名字和最终 title 不会一个旧一个新。 */
  if (名键 && 草 && (草.题序 || 0) >= (草.名序 || 0)) {
    var 名框 = 盒.querySelector ? 盒.querySelector('[data-fp="' + 名键 + '"]') : null;
    if (名框 && 名框.tagName !== 'SELECT' && !(名框.getAttribute && 名框.getAttribute('data-fp-chips') != null)) {
      名框.value = String(e.title || '');
    }
  }
  var 包 = 读格式字段与正文(盒, e);
  var 补 = { body: 包.正文 };
  var 名 = String(包.字段[名键] == null ? '' : 包.字段[名键]).trim();
  /* 只有「表单姓名比公共标题后改」时才用表单的名字；否则保留公共标题 ——
     公共标题是随手就落盘的，应用表单不能把它回滚成旧名字。 */
  if (名 && 草 && (草.名序 || 0) > (草.题序 || 0)) 补.title = 名;
  else if (名 && !String(e.title || '').trim()) 补.title = 名;
  mutateText(补);
  /* 应用后正文与表单一致，草稿清掉；手写 / 导入行已经在 包.正文 里 */
  delete FP动过[短];
  delete FP表单草稿[短];
  /* 第 1 步那两个框装的是同一份东西 —— 一起跟上，不然一处新一处旧 */
  var fb = document.getElementById('f-body');
  if (fb) fb.value = 包.正文;
  var ft = document.getElementById('f-title');
  if (ft && 补.title != null) ft.value = 补.title;
  /* 左栏那份名单也照新名字重画（只重画树，不动编辑器，焦点还在框里） */
  if (补.title != null) { try { renderTree() } catch (err) {} }
  格式预览.刷预览(盒, 包.正文);
  刷新格式应用条(e);
  同步待应用登记();
  try { if (typeof 说一句 === 'function') 说一句('已把表单应用到正文'); } catch (err) {}
}
/* 表单的「应用」按钮 / 正文页签提示：只看草稿脏不脏 */
function 刷新格式应用条(e) {
  var 短 = String((e && e.short) || '');
  var 草 = FP表单草稿[短];
  var 脏 = !!(草 && 草.脏);
  var 钮 = document.getElementById('fp-apply');
  if (钮) 钮.disabled = !脏;
  var 注 = document.getElementById('fp-apply-note');
  if (注) 注.textContent = 脏
    ? '表单有还没应用的改动；点「应用表单到正文」才写进正文。'
    : '表单改动只在这里预览；点「应用表单到正文」才写进正文。';
  var 警 = document.getElementById('fp-body-warn');
  if (警) 警.hidden = !脏;
}
/* 只切显示：不写正文、不 render、不换 hash、不滚动 */
function 套用页签UI(e, 页) {
  var 编 = document.getElementById('editor');
  if (!编 || !编.querySelectorAll) return;
  var 钮们 = 编.querySelectorAll('[data-fp-tab]');
  for (var i = 0; i < 钮们.length; i++) {
    var on = String(钮们[i].getAttribute('data-fp-tab')) === 页;
    if (钮们[i].classList) { if (on) 钮们[i].classList.add('on'); else 钮们[i].classList.remove('on') }
    if (钮们[i].setAttribute) 钮们[i].setAttribute('aria-selected', on ? 'true' : 'false');
  }
  var 面们 = 编.querySelectorAll('[data-fp-pane]');
  for (var j = 0; j < 面们.length; j++) {
    面们[j].hidden = String(面们[j].getAttribute('data-fp-pane')) !== 页;
  }
}
function 切格式页签(e, 名) {
  if (!e) return;
  var 短 = String(e.short || '');
  var 页 = (名 === 'body') ? 'body' : 'form';
  FP页签[短] = 页;
  套用页签UI(e, 页);
  刷新格式应用条(e);
}
/* 整页重画之后：把草稿的预览、当前页签、应用按钮状态按内存恢复回来 */
function 刷新表单草稿UI(e) {
  if (!e) return;
  var 短 = String(e.short || '');
  var 盒 = document.getElementById('fp-wrap');
  var 草 = FP表单草稿[短];
  var 红 = '';
  try { if (有格式预览()) 红 = 格式预览.大类Of(e.board, e.sub) } catch (err) {}
  /* 同大类换细分（人物 主要 ↔ 次要）格式一样，草稿继续有效，只把子类跟上；
     **不再在这里静默 delete**：换了真正的大类，交给换类那一下的
     应用 / 保留 / 放弃三选一处理，页面切走也由 待应用 拦。 */
  var 可用 = !!(草 && 草.脏 && 草.大类 === 红);
  if (草 && 可用) 草.子 = String(e.sub || '');
  if (盒 && 可用) {
    try {
      if (有格式预览()) 格式预览.刷预览(盒, 红 === '事件' ? 草稿正文(草, e.body) : 草.正文);
    } catch (err) {}
  }
  套用页签UI(e, FP页签[短] === 'body' ? 'body' : 'form');
  刷新格式应用条(e);
  同步待应用登记();
}
/* ============================================================
   T25 2.1 补丁 · 表单草稿不再静默丢失（2026-11-23）
   ------------------------------------------------------------
   DS/GLM 审出的实际丢失：草稿只在内存里，切页 / 交付 / 关页面、
   换子类或大类、在手写正文里打第一个字、换条目 / 删条目时都可能
   静默作废。这里把草稿接进既有 待应用 机制，并给页内操作一个
   明确的应用 / 保留 / 放弃三选一（Esc / 点遮罩 = 取消，保持原编辑）。
   **不新增常驻按钮**：入口仍是「应用表单到正文」。
   ============================================================ */
function 表单草稿脏(短) {
  var 草 = FP表单草稿[String(短 == null ? '' : 短)];
  return !!(草 && 草.脏);
}
function 有脏表单草稿() {
  var 有 = false;
  Object.keys(FP表单草稿).forEach(function (k) {
    var c = FP表单草稿[k];
    if (!c || !c.脏) return;
    /* 条目已经被删掉 / 换工程的草稿不算“还等着作者应用” */
    if (typeof byShort === 'function' && !byShort(k)) return;
    有 = true;
  });
  return 有;
}
/* 字段 → 正文：仍只走 格式预览.合并正文，手写 / 导入行原样留在末尾。 */
function 草稿正文(草, 原正文) {
  if (!草) return String(原正文 == null ? '' : 原正文);
  var 选 = { 卡型: 格式预览卡型(), 子: String(草.子 || ''), 改过字段: 草.改过字段 };
  try {
    return (typeof 格式预览.合并正文 === 'function')
      ? 格式预览.合并正文(草.大类, 草.字段 || {}, 原正文, 选)
      : 格式预览.拼(草.大类, 草.字段 || {}, 选);
  } catch (e) { return String(原正文 == null ? '' : 原正文); }
}
/* 把一份草稿写进它自己的条目（不要求它是当前选中项）。
   标题只在「表单姓名比公共标题后改」时才跟着改 —— 否则会把作者
   刚在公共标题里写的新名字回滚掉。 */
function 应用单份草稿(短, 草, 原正文) {
  var e = byShort(短);
  if (!e || !草) return false;
  var 原 = (原正文 == null) ? String(e.body == null ? '' : e.body) : String(原正文);
  var 正文 = 草稿正文(草, 原);
  var 补 = { body: 正文 };
  var 名键 = (格式预览.名键 && 格式预览.名键[草.大类]) || '';
  var 名 = 名键 ? String((草.字段 && 草.字段[名键]) == null ? '' : 草.字段[名键]).trim() : '';
  if (名 && (草.名序 || 0) > (草.题序 || 0)) 补.title = 名;
  if (String(补.body) === 原 && (补.title == null || 补.title === e.title)) return true;
  try { STORE.touch(e.short, 补) } catch (err) { return false; }
  Object.keys(补).forEach(function (k) { e[k] = 补[k]; });
  return true;
}
/* 当前选中条目的框 / 正文 / 预览按 e 重新对齐（不动左栏树） */
function 对齐当前草稿UI() {
  try {
    var e = byShort(STATE.selected);
    if (!e) return;
    var fb = document.getElementById('f-body');
    if (fb) fb.value = String(e.body == null ? '' : e.body);
    var 盒 = document.getElementById('fp-wrap');
    if (盒 && 有格式预览()) 格式预览.刷预览(盒, e.body);
    刷新格式应用条(e);
  } catch (err) {}
}
/* 页内已经决定「应用 / 丢弃」之后调用。短 = 哪一条；原正文只在
   手写冲突时传（那时 e.body 还是改之前的值）。 */
function 落定草稿选择(选, 短, 原正文) {
  var s = String(短 == null ? STATE.selected : 短);
  var 草 = FP表单草稿[s];
  var e = byShort(s);
  if (选 === 'apply') {
    var 成 = true;
    if (草 && e) 成 = 应用单份草稿(s, 草, 原正文);
    /* 写失败：草稿和「待应用」登记都留着，别静默当成功 */
    if (!成) {
      try { if (typeof 说一句 === 'function') 说一句('没能写进卡里 —— 表单改动还留着，可以再试一次'); } catch (e3) {}
      同步待应用登记();
      return 选;
    }
    try { delete FP表单草稿[s] } catch (e0) {}
    try { delete FP动过[s] } catch (e1) {}
    try { STORE.flushAll() } catch (e4) {}
    if (String((byShort(STATE.selected) || {}).short || '') === s) {
      对齐当前草稿UI();
      try { 重绘格式面板() } catch (e2) {}
    }
  } else if (选 === 'drop') {
    try { delete FP表单草稿[s] } catch (e5) {}
    try { delete FP动过[s] } catch (e6) {}
    if (String((byShort(STATE.selected) || {}).short || '') === s) {
      对齐当前草稿UI();
      try { 重绘格式面板() } catch (e7) {}
    }
  }
  同步待应用登记();
  return 选;
}
/* 把**所有**脏草稿写回各自的条目：切页 / 关页 / 交付前「去应用」走这里。 */
function 应用所有表单草稿() {
  var 成 = true;
  Object.keys(FP表单草稿).forEach(function (短) {
    var 草 = FP表单草稿[短];
    if (!草 || !草.脏) { delete FP表单草稿[短]; return; }
    if (!byShort(短)) { delete FP表单草稿[短]; return; }  /* 条目已经不在了 */
    if (!应用单份草稿(短, 草)) 成 = false;
    else delete FP表单草稿[短];
  });
  try { delete FP动过[String(STATE.selected || '')] } catch (e0) {}
  try { STORE.flushAll() } catch (e1) {}
  对齐当前草稿UI();
  try { 重绘格式面板() } catch (e2) {}
  同步待应用登记();
  return 成;
}
/* 作者选「丢弃改动」：草稿真的丢掉，并把屏幕上的框按卡里正文反填回来 */
function 放弃所有表单草稿() {
  Object.keys(FP表单草稿).forEach(function (k) { delete FP表单草稿[k] });
  Object.keys(FP动过).forEach(function (k) { delete FP动过[k] });
  对齐当前草稿UI();
  try { 重绘格式面板() } catch (e1) {}
  同步待应用登记();
}
/* ============================================================
   T25 2.1 · 换大类时别的条目也还脏着（2026-11-23）
   ------------------------------------------------------------
   原来换板块只保护当前 short，reslot 成功后整页 reload ——
   别的条目那份只在内存里的草稿就一起没了，还会被 beforeunload 拦。
   这里先把它们摆到同一张三选一里处理，再原地换类（不再 reload）。
   写失败 / 取消都停在原处，草稿和登记都不动。
   ============================================================ */
function 其它脏表单草稿(排除短) {
  var 排 = String(排除短 == null ? '' : 排除短);
  var 列 = [];
  Object.keys(FP表单草稿).forEach(function (k) {
    var c = FP表单草稿[k];
    if (!c || !c.脏 || k === 排) return;
    if (typeof byShort === 'function' && !byShort(k)) return;
    列.push(k);
  });
  return 列;
}
function 丢弃草稿组(短们) {
  (短们 || []).forEach(function (k) {
    try { delete FP表单草稿[k] } catch (e0) {}
    try { delete FP动过[k] } catch (e1) {}
  });
  try { 同步待应用登记() } catch (e2) {}
}
/* touch 是 700ms 防抖，flushAll 只是把请求发出去 —— 不等到落盘就换类，
   写失败会被当成成功、草稿已经被删掉。 */
function 等保存结束(最多毫秒) {
  var 限 = Number(最多毫秒) || 15000;
  var 起 = Date.now();
  var 原已出错 = false;
  try { 原已出错 = !!(typeof STORE !== 'undefined' && STORE && STORE.status === 'error'); } catch (e0) {}
  return new Promise(function (完) {
    var 看 = function () {
      var 忙 = false, 出错 = false;
      try {
        if (typeof STORE !== 'undefined' && STORE) {
          忙 = (STORE.保存请求数 || 0) > 0;
          出错 = STORE.status === 'error';
        }
      } catch (e1) { 出错 = true }
      if (!忙) { 完(!出错 || 原已出错); return }
      if (Date.now() - 起 >= 限) { 完(false); return }
      setTimeout(看, 50);
    };
    看();
  });
}
/* 把指定几条草稿写进各自正文；任何一条失败都返回 false，草稿原样留着。 */
function 应用草稿们并等落盘(短们) {
  var 成 = true;
  (短们 || []).forEach(function (k) {
    var 草 = FP表单草稿[k];
    var e = byShort(k);
    if (!草 || !草.脏) { try { delete FP表单草稿[k] } catch (e0) {}; return }
    if (!e) { try { delete FP表单草稿[k] } catch (e1) {}; return }
    var 单成 = false;
    try { 单成 = 应用单份草稿(k, 草); } catch (e2) { 单成 = false }
    if (!单成) { 成 = false; return }
    try { delete FP表单草稿[k] } catch (e3) {}
    try { delete FP动过[k] } catch (e4) {}
  });
  try { STORE.flushAll() } catch (e5) { 成 = false }
  return 等保存结束().then(function (落盘成) { return 成 && 落盘成 });
}
/* 换大类前，别的条目还脏着：沿用同一张三选一，不另造弹窗。 */
function 问多份草稿(短们) {
  var 列 = 短们 || [];
  if (!列.length) return Promise.resolve('keep');
  if (typeof 待应用 === 'undefined' || !待应用 || typeof 待应用.问 !== 'function') return Promise.resolve('keep');
  var 题 = '还有 ' + 列.length + ' 条设定有没应用的表单改动';
  var 说 = '换大类会重画编辑区。点「去应用」＝先把这 ' + 列.length +
    ' 条表单写进各自的正文再换；点「先留着，继续走」＝草稿留在内存里，换完仍在；' +
    '点「丢弃改动」＝这些草稿不要了再换；Esc / 点遮罩＝取消，保持原编辑。';
  return 待应用.问(题, 说).then(function (选) {
    if (选 === '去应用') return 'apply';
    if (选 === '丢弃') return 'drop';
    if (选 === '继续') return 'keep';
    return 'cancel';
  });
}
/* 换板块会换 short：把按 short 存的内存态搬到新键上。
   走到这里时当前草稿应已先落盘；万一还有，换键保留，不静默删。 */
function 迁移条目短键(旧短, 新短) {
  var 旧 = String(旧短 == null ? '' : 旧短);
  var 新 = String(新短 == null ? '' : 新短);
  if (!旧 || !新 || 旧 === 新) return;
  if (Object.prototype.hasOwnProperty.call(FP页签, 旧)) { FP页签[新] = FP页签[旧]; delete FP页签[旧] }
  if (Object.prototype.hasOwnProperty.call(FP动过, 旧)) { FP动过[新] = FP动过[旧]; delete FP动过[旧] }
  var 草 = FP表单草稿[旧];
  if (草) { FP表单草稿[新] = 草; delete FP表单草稿[旧] }
}
/* 草稿脏不脏 → 登记 / 清掉「制卡」页的待应用。这样切页、关页、
   交付前都会走同一套三选一，不另造轮子。 */
function 同步待应用登记() {
  try {
    if (typeof 待应用 === 'undefined' || !待应用) return;
    /* 正弹着三选一时别覆盖登记，否则「去应用」回调会找不到自己那一条 */
    if (typeof 待应用.当前窗 === 'function' && 待应用.当前窗()) return;
    if (!有脏表单草稿()) { 待应用.清('author'); return; }
    var 短 = '';
    Object.keys(FP表单草稿).some(function (k) {
      var c = FP表单草稿[k];
      if (c && c.脏 && byShort(k)) { 短 = k; return true; }
      return false;
    });
    var e = 短 ? byShort(短) : null;
    var 名 = e ? String(e.title || '') : '';
    待应用.记('author',
      '「' + (名 || '这条设定') + '」的表单还有没应用到正文的改动；切页 / 导出 / 关页前请先应用（「应用表单到正文」或弹窗里的「去应用」），否则这次不会写进卡 / 不会进导出',
      应用所有表单草稿,
      放弃所有表单草稿);
  } catch (e) {}
}
/* 页内冲突（换类 / 手写 / 删条目）用的三选一。返回
   'apply' | 'keep' | 'drop' | 'cancel'。没有脏草稿时直接 'keep'；
   Esc / 点遮罩 = 'cancel'：保持原编辑，什么都不改。 */
function 问表单草稿(标题, 说明, 短) {
  var s = String(短 == null ? STATE.selected : 短);
  if (!表单草稿脏(s)) return Promise.resolve('keep');
  if (typeof 待应用 === 'undefined' || !待应用 || typeof 待应用.问 !== 'function') return Promise.resolve('keep');
  return 待应用.问(标题, 说明).then(function (选) {
    if (选 === '去应用') return 'apply';
    if (选 === '继续') return 'keep';
    if (选 === '丢弃') return 'drop';
    return 'cancel';
  });
}
/* 换真正的大类之前：先把选择摆清楚。
   cancel = 保持原编辑；apply = 留在本类先应用；drop = 丢弃再换；
   keep = 先把旧格式的表单写进正文（内容不丢），再换类。 */
function 换类前处理草稿(短, 继续, 旧大类, 新大类) {
  var s = String(短 == null ? STATE.selected : 短);
  if (!表单草稿脏(s)) { 继续(); return false; }
  var 题 = '换类会改变格式：' + (旧大类 || '原来那一类') + ' → ' + (新大类 || '新的一类');
  var 说 = '表单里还有没应用的改动。点「去应用」＝先留在本类把表单写进正文（不换类）；' +
    '点「先留着，继续走」＝先把这份表单按「' + (旧大类 || '旧格式') + '」写进正文，再换类（内容不丢）；' +
    '点「丢弃改动」＝不要这份表单草稿再换；Esc / 点遮罩＝取消，保持原编辑。';
  问表单草稿(题, 说, s).then(function (选) {
    if (选 === 'cancel') {
      /* 下拉 / 按钮已经显示成新类了，但没换 —— 重画把它退回 e 里的真值 */
      try { render() } catch (e0) {}
      return;
    }
    if (选 === 'apply') {
      应用草稿们并等落盘([s]).then(function (成) {
        if (!成) {
          try { if (typeof 说一句 === 'function') 说一句('没能写进卡里 —— 表单改动还留着，换类先停下，可以再试一次'); } catch (err) {}
          同步待应用登记();
        }
        try { render() } catch (e1) {}
      });
      return;
    }
    if (选 === 'drop') { 落定草稿选择('drop', s); 继续(); return; }
    应用草稿们并等落盘([s]).then(function (成) {
      if (!成) {
        try { if (typeof 说一句 === 'function') 说一句('没能写进卡里 —— 表单改动还留着，换类先停下，可以再试一次'); } catch (err) {}
        同步待应用登记();
        try { render() } catch (e2) {}
        return;
      }
      继续();
    });
  });
  return true;
}
/* 选子类：同大类直接换（草稿继续有效）；跨大类先走 换类前处理草稿。 */
function 选子类(e, wantSub) {
  if (!e) return;
  var 旧大类 = 有格式预览() ? 格式预览.大类Of(e.board, e.sub) : '';
  var 新大类 = 有格式预览() ? 格式预览.大类Of(e.board, wantSub) : '';
  var 做 = function () {
    if (wantSub === 'code' && contentModeOf(e) !== 'ejs') {
      mutate({ sub: 'code', content: { mode: 'ejs', role: ejsRoleOf(e) } });
    } else mutate({ sub: wantSub });
  };
  if (旧大类 && 新大类 && 旧大类 !== 新大类) 换类前处理草稿(e.short, 做, 旧大类, 新大类);
  else 做();
}
/* 公共标题改了：把表单姓名框同步成同一个值，并按新名字重算草稿正文。
   不这么做的话，下一次表单改动会把旧名字读回草稿，应用时回滚新标题。 */
function 题名改了(e, 新题) {
  var 值 = String(新题 == null ? '' : 新题);
  mutateText({ title: 值 });
  try { renderTree() } catch (err) {}
  try { renderDerived() } catch (err) {}
  if (!e) return;
  var 短 = String(e.short || '');
  var 大类 = 有格式预览() ? 格式预览.大类Of(e.board, e.sub) : '';
  var 名键 = (大类 && 格式预览.名键) ? 格式预览.名键[大类] : '';
  var 盒 = document.getElementById('fp-wrap');
  if (盒 && 名键) {
    var 名框 = 盒.querySelector ? 盒.querySelector('[data-fp="' + 名键 + '"]') : null;
    if (名框 && 名框.tagName !== 'SELECT' && !(名框.getAttribute && 名框.getAttribute('data-fp-chips') != null)) {
      名框.value = 值;
    }
  }
  var 草 = FP表单草稿[短];
  if (草 && 草.脏 && 大类 && 草.大类 === 大类) {
    草.题序 = ++FP题序;
    草.题值 = 值;
    if (名键) {
      草.字段[名键] = 值;
      草.正文 = 草稿正文(草, e.body);
      if (盒 && 有格式预览()) 格式预览.刷预览(盒, 草.正文);
    }
    刷新格式应用条(e);
  }
  同步待应用登记();
}
document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  var 视 = t.closest('[data-fp-view]');
  if (视) {
    ev.preventDefault();
    var e1 = byShort(STATE.selected);
    if (e1) 切格式页签(e1, 视.getAttribute('data-fp-view'));
    return;
  }
  var 签 = t.closest('[data-fp-tab]');
  if (签) {
    ev.preventDefault();
    var e2 = byShort(STATE.selected);
    if (e2) 切格式页签(e2, 签.getAttribute('data-fp-tab'));
    return;
  }
  var 应 = t.closest('[data-fp-apply]');
  if (应) {
    ev.preventDefault();
    var 盒 = document.getElementById('fp-wrap');
    if (盒) 应用表单到正文(盒);
  }
});
/* ============================================================
   **A1（2026-10-26 作者实测）：换大类 = 内容不能丢 + 必须当面提醒**
   ------------------------------------------------------------
   作者原话：
     「这里怎么选了没效果？就整个页面刷新了一下，又恢复到人物？」
     「已经做好的卡各个内容要保存，不能上面一切切换就自动消失了」
     「你在这个大类做好了格式，切换到其他大类，格式肯定会发生冲突的，必须提醒」

   三个真原因，缺一个还是「一换就没了」：
     ① **打字是 700ms 防抖落盘的**（STORE.touch，store.js:134）。
        点下拉那一瞬间，最后一格的字可能还压在 pending 里 —— 直接 reload 就真没了。
        所以先 收框 → 拼 → touch，再 STORE.flushAll() 把它立刻发出去。
     ② **reslot 会把编号 I/E/C 换掉**，而 reload 保持原 hash ——
        hash 里还是旧编号 → byShort 找不到 → 落回第一条（多半是人物）。
        这就是「又恢复到人物」。所以 reload 前把 hash 换成新编号。
     ③ 换了大类格式就换了（人物五块 / 概念一段）。程序**不替作者转换**，
        只把原文原样留在 body 里 —— 这件事必须当面说清，并给一条退路（改回）。
        提醒先塞进 sessionStorage，reload 之后靠它把横幅画回来。
   ============================================================ */
var 切类提醒缓存 = null;
function 记类提醒(x) {
  try { sessionStorage.setItem('eleckoi.fp.switch', JSON.stringify(x)); return } catch (e) {}
  try { localStorage.setItem('eleckoi.fp.switch', JSON.stringify(x)) } catch (e2) {}
}
function 读类提醒() {
  var s = '';
  try { s = sessionStorage.getItem('eleckoi.fp.switch') || ''; if (s) sessionStorage.removeItem('eleckoi.fp.switch') } catch (e) {}
  if (!s) { try { s = localStorage.getItem('eleckoi.fp.switch') || ''; if (s) localStorage.removeItem('eleckoi.fp.switch') } catch (e) {} }
  if (!s) return null;
  try { var x = JSON.parse(s); return (x && x.新大类) ? x : null } catch (e) { return null }
}
function 取类提醒() {
  if (!切类提醒缓存) 切类提醒缓存 = 读类提醒();
  return 切类提醒缓存;
}
/* 关掉提醒 / 按「改回」时清干净：**连存储一起清** ——
   只清内存的话，万一那条还没被画出来（比如刚 reload 就点了别的），
   它下次还会从 sessionStorage 里冒出来，指着一条已经改回去的条目。 */
function 清类提醒() {
  切类提醒缓存 = null;
  try { sessionStorage.removeItem('eleckoi.fp.switch') } catch (e) {}
  try { localStorage.removeItem('eleckoi.fp.switch') } catch (e) {}
}
/* 横幅只画在「刚被切过去的那一条」上 —— 去看别的条目，它自己就不挡路了 */
function 切类提醒条(e) {
  var x = 取类提醒();
  if (!x || !有格式预览() || typeof 格式预览.换类提醒HTML !== 'function') return '';
  if (x.短 && e && String(e.short) !== String(x.短)) return '';
  try { return 格式预览.换类提醒HTML(x) } catch (err) { return '' }
}
/**
 * 换板块（= 换大类）。第四位 不提醒 给「改回」用 —— 作者自己按的退路，
 * 没必要再反着弹一条「格式换了」。
 * 第五位 已处理草稿 / 第六位 已处理其它：当前条目和别的条目的草稿各处理一轮，
 * 避免递归时重复弹窗。
 */
function 换板块(e, 新板, 新子, 不提醒, 已处理草稿, 已处理其它) {
  if (!e || !新板 || !BOARDS[新板]) return;
  var 旧板 = String(e.board || ''), 旧子 = String(e.sub || '');
  var 子 = 新子 && BOARDS[新板].subs[新子] ? 新子 : Object.keys(BOARDS[新板].subs)[0];
  var 旧大类 = 有格式预览() ? 格式预览.大类Of(旧板, 旧子) : '';
  var 新大类 = 有格式预览() ? 格式预览.大类Of(新板, 子) : '';
  var 短 = String(e.short || '');

  /* 真正发 reslot + 原地换类。放在闭包里，便于先把草稿三选一处理完。 */
  var 继续换 = function () {
    /* 兜底：走到这里当前条目还有脏草稿（同大类 / 改回等路径），
       先按旧类写进正文并等落盘；失败就停，绝不让它跟着换类消失。 */
    if (表单草稿脏(短)) {
      应用草稿们并等落盘([短]).then(function (成) {
        if (!成) {
          try { if (typeof 说一句 === 'function') 说一句('没能写进卡里 —— 表单改动还留着，换类先停下，可以再试一次'); } catch (err) {}
          同步待应用登记();
          try { render() } catch (err2) {}
          return;
        }
        换板块(e, 新板, 新子, 不提醒, true, 已处理其它);
      });
      return;
    }
    /* ① 切之前先把手上面板里**现在**的字收进条目（含还没到 700ms 的那一下） */
    if (旧大类 && 旧大类 !== '事件') {
      var 盒 = document.getElementById('fp-wrap');
      if (盒) {
        try {
          var 字段 = 格式预览.收框(盒);
          /* **换大类这一步也不许把正文清掉**（2026-10-31 · 同一个根因）：
             上面那段注释一直写着「只把原文原样留在 body 里」，可这里原来调的是
             `拼()` —— 一换大类，正文里格式认不出的行（AI 生成的 / 手写的 / 导入的）
             就全没了。现在和「改一个字」那条路用同一个出口 `合并正文`：
             格式认得的按框重写，认不出来的原样接在末尾。 */
          var 旧文 = String(e.body == null ? '' : e.body);
          var 旧解 = 格式预览.解析(旧大类, 旧文);
          Object.keys(旧解).forEach(function (k) { if (字段[k] == null) 字段[k] = 旧解[k] });
          var 旧选 = { 卡型: 格式预览卡型(), 子: 旧子 };
          var 补 = { body: (typeof 格式预览.合并正文 === 'function')
            ? 格式预览.合并正文(旧大类, 字段, 旧文, 旧选)
            : 格式预览.拼(旧大类, 字段, 旧选) };
          var 名键 = 格式预览.名键[旧大类];
          var 名 = String(字段[名键] == null ? '' : 字段[名键]).trim();
          if (名) 补.title = 名;
          mutateText(补);
        } catch (err) {}
      }
    }
    try { STORE.flushAll() } catch (err) {}

    var 新大类 = 有格式预览() ? 格式预览.大类Of(新板, 子) : '';
    var 要提醒 = !不提醒 && !!旧大类 && !!新大类 && 旧大类 !== 新大类;

    fetch('/api/reslot', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ moves: [{ short: e.short, board: 新板, sub: 子 }] })
    }).then(function (r) { return r.json() }).then(function (d) {
      var 成 = d && d.done && d.done[0];
      /* 写失败：不 reload、不改本地条目，草稿原样留着，作者可以重试 */
      if (!成 || !成.short) {
        try { if (typeof 说一句 === 'function') 说一句('换板块失败，条目没有改；正文和草稿都还在，看看服务端日志再试') } catch (err) {}
        try { render() } catch (err2) {}
        return;
      }
      var 新短 = String(成.short || e.short);
      /* 当前条目还有草稿（兜底路径）→ 换键保留，不静默删。 */
      迁移条目短键(短, 新短);
      e.board = 新板; e.sub = 子; e.short = 新短;
      if (成.title != null) e.title = 成.title;
      try { 清短表() } catch (err) {}
      if (String(STATE.selected || '') === 短) STATE.selected = 新短;
      if (要提醒) {
        var 提醒 = {
          旧大类: 旧大类, 新大类: 新大类, 旧板: 旧板, 旧子: 旧子,
          有正文: !!String(e.body || '').trim(), 短: 新短
        };
        /* 不再靠 reload 画横幅：内存里直接给这一轮用，同时存一份给真刷新。 */
        切类提醒缓存 = 提醒;
        记类提醒(提醒);
      }
      try {
        if (typeof 说一句 === 'function') {
          说一句('换成「' + (BOARD_DESC[新板] || 新板) + '」了' +
            (新短 !== 短 ? ('　编号改成 ' + 新短) : '') +
            (要提醒 ? ' —— 格式变了，编辑区顶上写着说明' : ''));
        }
      } catch (err) {}
      /* ② hash 跟着新编号走 —— 否则刷新回来还指旧编号，落回第一条 */
      try { location.hash = '#author/simple/' + 新短 } catch (err) {}
      /* ③ **不再整页 reload**：原地更新这一条并重画。
         reload 会把其他条目还没应用的草稿冲掉，也容易触发 beforeunload。 */
      try { render() } catch (err) {}
      try { 同步待应用登记() } catch (err) {}
    }).catch(function () {
      try { if (typeof 说一句 === 'function') 说一句('换板块失败，条目没有改；正文和草稿都还在，看看服务端日志再试') } catch (err) {}
      try { render() } catch (err2) {}
    });
  };

  /* 有没应用的草稿又是换真正的大类 → 先问应用 / 保留 / 放弃，别静默写或丢。
     「改回」那条退路（不提醒）不弹；处理过一轮后（已处理草稿）也不再弹。 */
  if (!已处理草稿 && 表单草稿脏(短)) {
    if (不提醒) {
      应用草稿们并等落盘([短]).then(function (成) {
        if (!成) {
          try { if (typeof 说一句 === 'function') 说一句('没能写进卡里 —— 表单改动还留着，换类先停下，可以再试一次'); } catch (err) {}
          同步待应用登记();
          try { render() } catch (err2) {}
          return;
        }
        继续换();
      });
      return;
    }
    if (旧大类 !== 新大类) {
      换类前处理草稿(短, function () { 换板块(e, 新板, 新子, 不提醒, true, 已处理其它) }, 旧大类, 新大类);
      return;
    }
  }
  /* 别的条目还有没应用的表单草稿：同一张三选一处理完再换。
     「先留着」也安全 —— 现在不整页 reload，草稿留在内存里不会丢。 */
  if (!已处理其它 && !不提醒) {
    var 其它 = 其它脏表单草稿(短);
    if (其它.length) {
      var 其它回调 = function () { 换板块(e, 新板, 新子, 不提醒, 已处理草稿, true) };
      问多份草稿(其它).then(function (选) {
        if (选 === 'cancel') {
          try { render() } catch (err) {}
          return;
        }
        if (选 === 'drop') { 丢弃草稿组(其它); 其它回调(); return; }
        if (选 === 'apply') {
          应用草稿们并等落盘(其它).then(function (成) {
            if (!成) {
              try { if (typeof 说一句 === 'function') 说一句('这些表单没能全写进卡里，换类先停下；草稿还在，可以再试一次'); } catch (err) {}
              同步待应用登记();
              try { render() } catch (err2) {}
              return;
            }
            其它回调();
          });
          return;
        }
        其它回调();
      });
      return;
    }
  }
  继续换();
}

/* 手写「详细正文」之后，把下面的框和预览按新正文反填一遍 */
function 重绘格式面板() {
  if (!有格式预览()) return;
  var 盒 = document.getElementById('fp-wrap');
  var e = byShort(STATE.selected);
  if (!盒 || !e) return;
  try { 盒.innerHTML = 格式预览.面板HTML(e, 格式预览选项(e)) } catch (err) {}
}

function renderSimpleEditor(e, d) {
  var f = e.flags || [];
  var usage = f.indexOf('always') >= 0 ? 'always' : (f.indexOf('ondemand') >= 0 ? 'ondemand' : 'keyword');
  var h = editorToolbar(e);
  h += eleLine(e, true);
  /* A1：刚换过大类的提醒（reload 之后靠 sessionStorage 画回来） */
  h += 切类提醒条(e);

  /* ---------- 1 · 它叫什么、说什么 ---------- */
  h += '<div class="sstep"><div class="sstep-title">1 · 它叫什么、说什么？' + exp('title') + '</div>';
  /* **「不自动加格式」的说明收进正文旁边的 qtip**（2026-10-24 用户）：
     「这个界面要说明没有自动设置格式，需要制作者手动添加格式。」
     这个编辑器只保存正文原文 —— 和「新建角色」正好相反（那边格式是程序写的），
     不说清就会出现「我照别人的卡填了，怎么 AI 读不懂」。 */
  h += '<label class="fld fld-wide"><span>名字</span>' +
    '<input id="f-title" value="' + esc(e.title) + '" placeholder="玩家会怎么称呼它"></label>';
  h += '<div id="f-hint-inline"' + (usage === 'ondemand' ? '' : ' hidden') + '>';
  var 是按需 = (e.flags || []).indexOf('ondemand') >= 0;
  var 没写提示 = !String(e.hint || '').trim();
  h += '<label class="fld fld-wide' + (是按需 && 没写提示 ? ' fld-need' : '') + '">' +
    '<span>什么时候该读它' +
    (是按需 && 没写提示
      ? '<i class="need-tag" title="按需条目需要这句提示；可先存草稿，稍后再写">必填 · 可存草稿</i>'
      : '') +
    '<em>按需条目专用 —— AI 靠这一句决定要不要翻开</em></span>' +
    '<textarea id="f-hint" rows="2" placeholder="例：玩家准备从北门离城时读这条。">' +
    esc(e.hint || '') + '</textarea></label>';
  h += '<label class="fld fld-check"><input type="checkbox" id="f-hintuse"' +
    (e.hintUse === false ? '' : ' checked') + '><span>在卡中使用这段提示' +
    '<em>取消后导出留空；你写的内容会留在草稿里，重新勾选即可恢复</em></span></label>';
  h += '</div>';
  /* ============================================================
     **A4（2026-10-26 作者）：那个「一句话介绍」框撤了。**
     ------------------------------------------------------------
     作者：「还有个一句话介绍的框，这个有用吗？我觉得和正文功能重复了吧？
            要不删掉？尽量简洁。」

     确实重复：导出那行一直是 `content: String(e.body || e.digest || '')`
     （见本文件 :2426）—— 正文一填，摘要就再也不进卡。

     **只是不显示，数据一个字都不删。** 老卡里的 digest 还留在条目上：
     导出兜底、左栏搜索（:557）、详细模式的「一句话摘要」都照旧能用。
     真把字段删了，作者以前写的那句就永久没了 —— 而它并不占地方。
     ============================================================ */
  h += '</div>';

  /* ---------- 2 · 它是什么 ----------
     **重要程度那一栏删了。** 它不进卡（导出字段里没有 importance），
     只喂工作室自己那套推演 —— 而推演运行时不算数。
     留着只会让人以为"调高一点 AI 就更容易想起来"。 */
  /* 选项文字保留完整解释（有测试钉着「每个下拉选项自带说明」）；
     长字被浏览器裁掉的问题由 wideSelect 下面的「现在选的是…」和 title 兜底。 */
  var 板块选项 = ['entity', 'event', 'concept'].map(function (bk) {
    return [bk, BOARD_DESC[bk]];
  });
  var 细分选项 = Object.keys(BOARDS[e.board].subs).map(function (sk) {
    return [sk, BOARDS[e.board].subs[sk].label];
  });
  var 触发选项 = [
    ['keyword', '关键词触发 · 提到才想起来 · 绝大多数东西用这个'],
    ['always', '常驻 · 总是会想起来 · 每一轮都在 AI 眼前（占提示词预算）'],
    ['ondemand', '按需（= 选读 · Agent 读取）· 平时不出现，AI 主动来查才拿到']
  ];

  h += '<div class="sstep"><div class="sstep-title">2 · 它是什么？' + exp('board') + '</div>';
  h += wideSelect('w-board', e.board, 板块选项, '板块',
    '决定它在 ElecKoi 里插在提示词的哪一格');
  h += wideSelect('w-sub', e.sub, 细分选项, '细分');
  h += wideSelect('w-usage', usage, 触发选项, '什么时候该想起它（触发方式）',
    e.board === 'event' ? '三段完整的事件默认按需。如果选关键词触发，请至少填一个词。命中只提醒 AI 检查条件，不会开始事件。' : '');
  h += '<div class="wsel-read">' +
    '<b>' + esc(USAGE_LABEL[usage]) + '</b>：' + esc(USAGE_DESC[usage]) +
    '</div>';
  h += '</div>';

  /* ============================================================
     B44 · 「按这一类的格式填」+ 下面那块只读预览
     ------------------------------------------------------------
     摆在第 2 步之后：板块/细分刚选完，紧接着回答「那这一类该怎么填」。
     大类（人物/物品/事件/概念）由 **board + sub 推出来**，不再多一个下拉 ——
     同一个东西选两次，迟早出现「板块说人物、框是物品」。
     组织 / 地点 / 种族 / 氛围没有统一格式 → `面板HTML` 返回空串，这块不出现。
     ============================================================ */
  var 格式面板 = '';
  if (有格式预览()) {
    try { 格式面板 = 格式预览.面板HTML(e, 格式预览选项(e)); } catch (err) { 格式面板 = ''; }
  }
  var 短 = String(e.short || '');
  var 草脏 = !!(FP表单草稿[短] && FP表单草稿[短].脏);
  var 当前页 = (FP页签[短] === 'body') ? 'body' : 'form';
  var 表单显 = 当前页 === 'form';
  var 正文显 = 当前页 === 'body';
  /* ============================================================
     **T25 2.1 · 同一条目，两个页签（2026-11-23）**
     ------------------------------------------------------------
     标题 / 板块 / 触发方式 / 关键词仍在上下的公共区，两边共用同一个 e；
     页签只分开「结构化表单」和「最终正文」两块：
       · 切换页签只换显示，不写 e.body、不 render、不跳页
       · 表单改动先只进内存草稿，点「应用表单到正文」才用 合并正文 写回
       · 组织 / 地点这类没有统一格式的条目，面板HTML 返回空串 → 不出页签，
         保留原来的单一正文框
     ============================================================ */
  var 表单块 = '';
  if (格式面板) {
    /* 表单页的 fp-wrap 必须在源码里排在下面的 f-body 之前（A3 顺序门禁按源码比） */
    表单块 = '<div class="fp-pane" data-fp-pane="form"' + (表单显 ? '' : ' hidden') + '>' +
      '<div class="fp-wrap" id="fp-wrap">' + 格式面板 + '</div>' +
      '<div class="fp-apply-bar">' +
      '<button type="button" class="fp-apply" id="fp-apply" data-fp-apply="1"' + (草脏 ? '' : ' disabled') + '>应用表单到正文</button>' +
      '<button type="button" class="fp-apply-view" data-fp-view="body">查看原文</button>' +
      '<span class="fp-apply-note" id="fp-apply-note">' + (草脏
        ? '表单有还没应用的改动；点「应用表单到正文」才写进正文。'
        : '表单改动只在这里预览；点「应用表单到正文」才写进正文。') + '</span>' +
      '</div></div>';
  }

  /* ============================================================
     **A3（2026-10-26 作者）：方框 → 预览 → 最后才是「详细正文」**
     ------------------------------------------------------------
     作者：「上面有个以前的详细正文框可以直接修改，这个是不是做到下面去，
            先让小白按照方框填写，最后才是自由修改。」

     原来它在第 1 步、紧贴着名字 —— 小白一进来先看到一个原始大文本框，
     会以为"这就是要我写的地方"，于是整块跳过上面那些格式框。
     现在顺序改成：结构化方框（格式预览）→ 只读预览 → 手写正文（兜底）。

     它仍然是**真正进卡的那份正文**（导出优先用 e.body），所以：
       · 不标「可不用」
       · 那句关系写死（不跟着打字变）：「改了会以这里为准」
     ============================================================ */
  var 正文块 = '<div class="fp-hand" id="fp-hand" style="position:relative">' +
    '<div class="fp-hand-h"><b>详细正文（手写，会以这里为准）</b>' + att('real') +
    qtip('fp-body', '正文怎么写',
      '上面按方框填完会自动写好，<b>一般不用碰</b>；结构填不下时再在这里直接改，<b>改了会以这里为准</b>。' +
      '<br>这里只保存原文：标题、分类、【】和九项小节要按顶部「格式规范」手写；' +
      '人物 / 物品 / 事件 / 概念的填写框，以及「日常模组 → 二、人物与关系 → ＋新建角色」会自动生成格式。' +
      '<br>改动自动保存。') + '</div>' +
    '<textarea id="f-body" class="fp-hand-ta" rows="8" aria-label="正文，改动自动保存" placeholder="直接写正文；改动会自动保存">' +
    esc(e.body) + '</textarea></div>';

  if (格式面板) {
    h += '<div class="fp-tabs" role="tablist" aria-label="同一条目的两种编辑方式">' +
      '<button type="button" class="fp-tab' + (表单显 ? ' on' : '') + '" data-fp-tab="form" role="tab" aria-selected="' + (表单显 ? 'true' : 'false') + '">表单填写</button>' +
      '<button type="button" class="fp-tab' + (正文显 ? ' on' : '') + '" data-fp-tab="body" role="tab" aria-selected="' + (正文显 ? 'true' : 'false') + '">详细正文</button>' +
      '<span class="fp-tab-note">两处写的是同一条目；切换页签不会改写正文。</span></div>';
    h += 表单块;
    h += '<div class="fp-pane" data-fp-pane="body"' + (正文显 ? '' : ' hidden') + '>' +
      '<div class="fp-body-warn" id="fp-body-warn"' + (草脏 ? '' : ' hidden') + '>表单里还有未应用的改动；这里显示的是卡里现在的正文，切到这里不会自动合并。</div>' +
      正文块 + '</div>';
  } else {
    h += 正文块;
  }

  /* ---------- 3 · 什么话能提到它 ---------- */
  h += '<div class="sstep"><div class="sstep-title">3 · 什么话能提到它？' + exp('keywords') + '</div>';
  /* 这句併进第三步标题那个「?」（exp('keywords')）—— 讲的是同一件事。 */

  h += keywordEditor(e);
  h += '</div>';

  /* ---------- 补充：全部折叠 ----------
     **「关系」整块删了。** 连线本身写不进卡（卡里没有关系字段），
     关系图也拿掉了 —— 那连线的唯一用处就没了。
     想做「提到 A 就想起 B」，直接在第三步的别名里填 A 的标题。 */
  var 补充项 = [];
  if ((e.media || []).length) 补充项.push('素材 ' + (e.media || []).length);

  var 补充摘要 = 补充项.length ? '已经填了：' + 补充项.join(' · ') : '都还空着';

  h += '<details class="fold"><summary>补充　<span class="fold-sub">' + esc(补充摘要) + '</span></summary>';
  h += '<div class="fold-body">';
  h += '<div class="fold-note">下面这些<b>全都能空着</b> —— 上面三条填完就能做出能玩的卡，' +
    '想细调的时候再回来。</div>';

  /* **「详细正文」已经不在这一块里了**（2026-10-26 A3）：它在第 2 步下面、
     格式预览的后面 —— 先按方框填，最后才是手写。这里留一行说明，免得以后
     有人照着「正文应该收在折叠区」的老记忆又把它搬回来。 */

  /* ============================================================
     **这一栏没有「可不用」这个说法 —— 原来标错了。**
     ------------------------------------------------------------
     原来这里挂的是 opt()（那个「可不用」的小标签），可同一个东西
     在体检那边报的是：

       「4 条设成了「很少用到」但没写「什么时候该读它」
         —— AI 只看到标题，没理由翻开它」

     **一边说可不用、一边报问题**，作者当然不知道该听谁的。
     （用户看到的 4 条正是 AI 一键制卡生成的。）

     真相：**按需条目（flags 里有 ondemand）这一栏是必填。**
     AI 翻设定库时拿到的是「路径 + 标题 + 这一句」，不返回正文 ——
     不写，AI 就只剩一个标题可看，没有任何理由去读它。

     EJS 条目尤其致命：说明书 2.3 规定「写 EJS 的一律用 ondemand」，
     所以不写这一句 = AI 永远不去读 = **那段代码永远不会跑**。

     不是按需的条目（总是会想起来 / 提到才想起来）确实用不上它 ——
     那种情况**不挂任何标记**，而不是挂个「可不用」误导人。
     ============================================================ */


  h += '<div class="fold-sec" style="position:relative">和变量的关系' + opt() + att('real') +
    qtip('fp-vars', '和变量的关系',
      '<b>变量 = 会变的数</b>（血量、好感度、门锁没锁那种）。' +
      '它和上面的「关键词」管的是完全不同的两件事：<b>关键词决定 AI 什么时候想起这条设定</b>，' +
      '这里决定<b>这条设定会改动什么数</b>。' +
      '<br>这两样都真的进卡 —— 变量的名字、初值、谁改它，AI 每轮都看得到。' +
      '<br>还没建过变量的话，去「变量」页加一个再回来。') + '</div>';
  h += statePanel(e);

  h += '<div class="fold-sec">图片和音频' + opt() + '</div>';
  h += mediaEditor(e);

  /* ============================================================
     「和谁有关系」整块删了
     ------------------------------------------------------------
     **连线写不进卡**（卡里没有关系字段），关系图也撤了 ——
     那这个编辑器就只剩「把一条关系翻译成卡里认的写法」那一个下拉条。
     而那个翻译本身，直接写就行了：

       想「提到对方就想起这条」→ 在第三步的别名里填对方的名字
       想「这条依赖某个变量」  → 在「和变量的关系」里加一条

     两个都更直接，也不用先连一条线再翻译。所以整块撤掉。
     （函数 写进卡 / 卡里已有 / linkEditor 一并删除。）
     ============================================================ */

  h += codePanel(e);
  h += '</div></details>';

  return h;
}

/* ---------------- 简单模式：右栏 ---------------- */
/* ============================================================
   AI 什么时候能看见它 —— 真实机制
   ------------------------------------------------------------
   **依据是 ElecKoi 给 AI 的三个工具自己的说明**（逐字抄的，
   那是唯一能读到的权威文档）：

     eleckoi_glob_setting_files
       「按 Glob 查找当前对话可读取的虚拟设定文件……
         返回完整路径、标题和作者注释，不返回正文。
         搜索结果的 required_entries 是本回合必读清单
         （固定必读及关键词、EJS 条件触发项），不受 pattern 影响。
         若非空，回复用户前必须调用 eleckoi_read_setting_files
         把本轮尚未读取的 path 一次传入 paths」

     eleckoi_read_setting_files
       「固定必读正文已在本轮缓存设定区，读取仅返回编号与标题；
         本轮须读和选读条目返回正文」

   所以真实的只有三条路：
     ① 常驻（always）      正文每轮都在「缓存设定区」，AI 一开始就看着它
     ② 关键词（keyword）   命中了就进 required_entries —— **AI 必须读它**
     ③ 按需（ondemand）    AI 自己 glob/grep 找；它在结果里看到的是
                            路径 + 标题 + **作者注释**（=「什么时候该读它」）

/* ============================================================
   aiAccessPanel —— **整块删了**
   ------------------------------------------------------------
   用户：「右边的那个 AI 什么时候能看见他，没有必要了，完全可以把
          多出来的空间往右移动，这样左边可以做的宽一些。」

   它讲的是「这条会不会被 AI 看到」，而那件事**在编辑器的触发方式那一栏
   已经说过了**（简单模式第 2 步那个大下拉、详细模式的触发框），
   而且那边是**可改的**、这边只是把结论再念一遍。

   删掉之后右栏只剩「要看一眼的」（真有问题时才出现），
   于是多出来的宽度全部还给左边 —— 左栏从 268 加宽到 360。
   ============================================================ */


function renderSimpleDerived(e, d) {
  /* **这两行删了** —— 它们算 P 和档位，而算出来的东西一个都不显示，
     也不进卡。纯浪费计算。（P 值本身运行时不存在。） */
  var h = '';
  /* ============================================================
     P 值那两块删了
     ------------------------------------------------------------
     原来这里是「这条现在会怎么样 / P = 0.24」和「以后会怎么变 /
     大约 44 轮没人提到就沉下去」。那是**工作室自己的模型**：
     "分数高就往上升档、久了往下沉"。

     但 ElecKoi 没有动态档位 —— 触发方式是作者一次定死的。
     实测：卡里只有 trigger_mode / position / keywords /
     agent_selection_hint 那几样，没有任何"权重/档位"字段。
     那条衰减曲线画的是一个不存在的机制。

     换成真实机制 —— 依据见 aiAccessPanel 顶上那段。
     ============================================================ */
  /* aiAccessPanel 那面板整块删了 —— 见它原来的位置（用户说没必要）。 */
  /* ============================================================
     「和谁有关系」那块删了
     ------------------------------------------------------------
     它和左边编辑器里的关系面板、还有「关系图」页说的是同一件事。
     摆在最右边的窄栏里只有三四行，看不清全局 ——
     真要理关系，去关系图（那边能一眼看出谁是枢纽、谁没接上）。
     ============================================================ */
  /* 没问题就不显示 —— 空着说一句「没有发现问题」是噪声 */
  var ws = warningsFor(e);
  if (ws.length) {
    h += '<div class="dsec"><div class="dtitle">要看一眼的</div>';
    ws.forEach(function (w) { h += '<div class="warnrow">' + esc(w) + '</div>'; });
    h += '</div>';
  }
  /* **别忘 return。** 这个函数是当字符串用的
     （`derived.innerHTML = renderSimpleDerived(...)`）——
     漏了 return 的话整个右栏会渲染成空白，而且不报错。 */
  return h;
}
function clone(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }

function mutate(patch, opts) {
  var e = byShort(STATE.selected);
  if (!e) return;
  opts = opts || {};
  var before = {};
  Object.keys(patch).forEach(function (k) { before[k] = clone(e[k]); });
  Object.keys(patch).forEach(function (k) { e[k] = patch[k]; });
  if (opts.text) STORE.touch(e.short, patch);
  else { STORE.push({ kind: 'update', short: e.short, before: before }); STORE.save(e.short, patch); }
  if (!opts.quiet) render();
}

/* ============================================================
   改**指定的**那一条，不是「当前选中的那条」
   ------------------------------------------------------------
   mutate() 永远作用于 STATE.selected。界面上有些控件是「列表里的某一行」
   —— 比如动态条目页的关联传播，一屏几十行，每行有自己的开关。
   那种地方必须用这个。

   **这里真出过 bug。** 关联传播的按钮属于 A，我调的是 mutate()，
   于是改的永远是「当前选中那条」—— 用户点了半天没反应（改错了行，
   而且改完还会刷新，看起来像点了没用）。
   ============================================================ */
function mutateEntry(short, patch, opts) {
  var e = byShort(short);
  if (!e) return false;
  opts = opts || {};
  var before = {};
  Object.keys(patch).forEach(function (k) { before[k] = clone(e[k]); });
  Object.keys(patch).forEach(function (k) { e[k] = patch[k]; });
  if (opts.text) STORE.touch(short, patch);
  else { STORE.push({ kind: 'update', short: short, before: before }); STORE.save(short, patch); }
  if (!opts.quiet) render();
  return true;
}

/* 同上：**先记账，再改值** —— 反了的话撤销等于没做。 */
function mutateText(patch) {
  var e = byShort(STATE.selected);
  if (!e) return;
  try { STORE.touch(e.short, patch) } catch (err) {}
  Object.keys(patch).forEach(function (k) { e[k] = patch[k]; });
}

/* ---------------- 保存状态 ---------------- */
function renderStatus() {
  var el = document.getElementById('save-status');
  if (!el) return;
  var map = {
    saved:   ['已保存', '#14532d', '#86efac'],
    saving:  ['保存中…', '#1e3a8a', '#93c5fd'],
    error:   ['保存出错', '#7f1d1d', '#fca5a5'],
    offline: ['未连接服务', '#3f2d0a', '#f5c451']
  };
  var m = map[STORE.status] || map.offline;
  /* **导图（storymap.json）的保存也要算进来** —— 否则导图在存/失败了，
     顶栏还挂着「已保存」（用户 2026-10-18：「怎么一直已保存」）。 */
  try {
    if (typeof STORY !== 'undefined' && STORY) {
      if (STORY.存失败) m = map.error;
      else if (STORY.存待 || STORY.存中) { if (STORE.status === 'saved') m = map.saving; }
    }
  } catch (e0) {}
  /* ============================================================
     **说明一律进 title，不许再往流里放东西。**
     ------------------------------------------------------------
     原来这里会在状态条右边再塞一段 `<span class="status-extra">`：
     正常时是完整 vault 路径（`C:\Users\...\tidewatch\vault`），
     出错时是错误原文。

     问题是它在**正常文档流里** —— 「保存中…」那一瞬间它从无到有，
     宽度 56px → 414px，把整个 .tools 往左推，
     **撤销按钮被推走 357px**，保存完再推回来。
     每存一次闪一次，而且闪在顶栏上，非常明显。

     实测数据（无头浏览器量的）：
       undo.left  1091 → 734 → 1091     ← 就这么跳

     现在：说明进 chip 的 title（悬停看得到），布局一个像素都不动。
     ============================================================ */
  var 说明 = STORE.status === 'offline'
    ? '改动只在内存里，刷新就没了。想真正落盘请用 server.mjs 启动。'
    : (STORE.status === 'error' ? String(STORE.msg || '') : '');
  var 导图保存操作 = '';
  try {
    if (typeof STORY !== 'undefined' && STORY && !STORY.存中) {
      if (STORY.存失败) {
        导图保存操作 = '<button type="button" data-st="save-now" title="导图保存失败，点击重试写盘">重试保存</button>';
      } else if (STORY.存待) {
        导图保存操作 = '<button type="button" data-st="save-now" title="导图改动尚未写盘，点击立即保存">立即保存</button>';
      }
    }
  } catch (e1) {}
  el.innerHTML = '<span class="chip-status" style="background:' + m[1] + ';color:' + m[2] + '"' +
    (说明 ? ' title="' + esc(说明) + '"' : '') + '>' + m[0] + '</span>' +
    (导图保存操作 ? ' ' + 导图保存操作 : '');
  el.title = 说明;
  var ub = document.getElementById('undo-btn');
  if (ub) {
    ub.disabled = !STORE.canUndo();
    ub.textContent = '撤销' + (STORE.canUndo() ? ' (' + STORE.undo.length + ')' : '');
  }
}

/* ---------------- 编辑器顶部工具条 ---------------- */
function editorToolbar(e) {
  var h = '<div class="ed-toolbar">';
  var subBad = subIssue(e);
  if (subBad) {
    /* 原来写的是「现在按兜底参数在算（不出场、很快掉）」——
       那说的是工作室那套衰减模型，运行时不存在。
       真的后果只有一个：插入位置回落到默认的那个。 */
    h += '<div class="subwarn">⚠ ' + esc(subBad) +
      '　先随便挑一个改回来 —— 插入位置会回落到默认那一格。' +
      '（细分只在工作室里用来归类，卡里没有这个字段。）</div>';
  }
  h += '<span class="ed-id"><b>' + e.short + '</b>' + esc(e.title) + '</span>';
  if (e.file) h += '<span class="ed-file" title="这一条在磁盘上的位置">' + esc(e.file) + '</span>';
  /* 从哪儿来的 —— 手写的没有这一截（那时候它就是'你的'） */
  if (e.from && e.from.src) {
    h += '<span class="ed-from" title="' + esc(来源说明(e.from)) + '">来自 ' + esc(e.from.src) + '</span>';
  }
  /* 删除按钮**移到左侧列表**了（那里是它的"家"）。
     这里留一个锁的状态提示 —— 不然后果看不见：
     锁上的条目，列表里的 ✕ 是不出现的。 */
  if (e.locked) h += '<span class="locked-note" title="在左边列表里点那个锁可以解开">🔒 已锁</span>';
  if (可AI整理事件(e)) h += '<button class="rbtn tiny" data-event-tidy="' + esc(e.short) + '">AI 整理此事件</button>';
  h += '</div>';
  var want = { entity: 'I', event: 'E', concept: 'C' }[e.board];
  if (want && e.short && e.short[0] !== want) {
    h += '<div class="moved-note">这条的编号是 <b>' + e.short + '</b>，但你现在把它放在「' + BOARDS[e.board].label +
      '」里。编号是创建时定死的、永不改动，所以这种情况是正常的。' +
      '<br><b>移动板块只改变一件事：</b>它插在提示词的哪一格 —— ' +
      '概念进「系统指令」（当规矩），事件进「插入点 1」，实体进「插入点 3」。</div>';
  }
  return h;
}

/* ---------------- 触发 / 可见性 / 属性的分组编辑器 ---------------- */
function flagEditor(e) {
  var n = normalizeFlags(e.flags);
  var h = '';
  if (n.conflict) {
    h += '<div class="box-critical conflict-box">这条的触发方式同时选了 <b>' +
      n.conflictList.map(function (f) { return f; }).join('、') + '</b>。' +
      '数据里只应该有一个 —— 现在实际生效的是 <b>' + n.trigger + '</b>，其它的会被静默忽略（包括别名）。' +
      '<button class="fix-btn" id="fix-flags">按当前生效的修好</button></div>';
  }
  FLAG_GROUPS.forEach(function (g) {
    h += '<div class="flaggroup"><div class="fg-head"><b>' + g.label + '</b>' +
      '<span class="fg-mode">' + (g.mode === 'single' ? '选一个' : '可多选') + '</span>' +
      '<span class="fg-note">' + g.note + '</span></div>';
    h += '<div class="flagrow">';
    g.items.forEach(function (it) {
      var on = g.id === 'trigger' ? (n.trigger === it.id)
        : (g.id === 'visibility' ? (n.visibility === it.id) : n.traits.indexOf(it.id) >= 0);
      h += '<button class="flag-item c-' + (it.tone || 'dim') + (on ? ' on' : '') + (g.mode === 'single' ? ' single' : '') + '" ' +
        (g.mode === 'single' ? 'data-flag-set="' + it.id + '"' : 'data-flag="' + it.id + '"') + '>' +
        '<span class="flag-mark"></span><b>' + it.label + '</b>' +
        (it.ele ? '<span class="flag-ele">' + it.ele + '</span>' : '') +
        '<span class="flag-desc">' + it.desc + '</span>' +
        (it.soon ? '<span class="flag-soon">⚠ ' + it.soon + '</span>' : '') + '</button>';
    });
    h += '</div></div>';
  });
  return h;
}

/* ---------------- 触发关键词：到底是「或」还是「与」 ----------------
   ElecKoi 的结构（取自它自己的兼容层）：
     keywords           → keys            命中任意一个就触发（或）
     conditionKeywords  → keys_secondary  配合 keywordCondition 做与 / 非
     keywordCondition   → logic           and_any | and_all | not_any          */

/* ============================================================
   附加条件 —— 这是「按条件决定读不读」的真实机制
   ------------------------------------------------------------
   查证过（ElecKoi 的兼容层里就是这么映射的）：
     keywords           → keys            命中任意一个就触发（或）
     conditionKeywords  → keys_secondary  配合 keywordCondition 做与 / 非
     keywordCondition   → logic           and_any | and_all | not_any

   **「全部都要」那一档最有用** —— 它是唯一能做出「精确分支」的模式：
   「只有 A 和 B 同时出现才读这条」。这是卡里现成的能力，
   不需要 subagent 那一层（详见 doc/多agent调研.md）。

   所以每一档下面要写清楚「什么时候用它」—— 光写规则没人看得懂。
   ============================================================ */
var COND_MODES = [
  { id: 'none', label: '不用附加条件', elec: 'none',
    desc: '命中任意一个触发关键词就够了',
    use: '绝大多数条目用这个' },
  { id: 'any', label: '附加关键词任意一个', elec: 'any',
    desc: '主关键词命中，且附加词里至少中一个',
    use: '想放宽一点。例：主词「灯塔」，附加词「塔 / 灯楼 / 白鲸礁」—— 玩家说哪个都算' },
  { id: 'all', label: '附加关键词全部都要', elec: 'all',
    desc: '主关键词命中，且附加词全部出现',
    use: '<b>要精确分支就用这个。</b>例：主词「契约」，附加词「血月」—— 只有同时说到这两样，那条真相设定才出场；只提「契约」不算' },
  { id: 'not_any', label: '附加关键词都不能出现', elec: 'not_any',
    desc: '主关键词命中，且附加词一个都不出现',
    use: '<b>防误触发。</b>例：主词「钥匙」，附加词「铜」—— 玩家说「钥匙」但没提「铜」，就不算这条' }
];

/* 关键词诊断搬到 engine.js 了 —— 界面和审卡脚本共用一份 */
function keywordIssues(e) { return keywordIssuesCore(e, CARD.entries); }

/* 不是「关键词触发」模式时，关键词根本不生效 —— 界面上要说清楚，不能装作能用 */
function keywordInactive(e, n) {
  var isAlways = n.trigger === 'always';
  var aliases = e.aliases || [];
  var h = '<div class="kwpanel off">';
  h += '<div class="kw-head">触发关键词' + att('real') + '</div>';
  h += '<div class="kw-off">这条现在是「<b>' + (isAlways ? '常驻' : '按需查询') + '</b>」，' +
    (isAlways
      ? '每一轮都会直接进提示词 —— <b>不需要关键词</b>。'
      : '只有 AI 主动去翻才拿到 —— <b>关键词不会自动触发它</b>。') +
    '<br>关键词只在「关键词触发」模式下起作用。' +
    (aliases.length ? '你现在填的会先存着，切回去就自动生效。' : '') +
    '<button class="kw-switch" id="kw-switch">切到「关键词触发」</button></div>';
  if (aliases.length) {
    h += '<div class="kwedit off">';
    h += '<span class="kw-chip fixed">' + esc(e.title) + '<i>标题 · 自动</i></span>';
    aliases.forEach(function (a, i) {
      h += '<span class="kw-chip">' + esc(a) +
        '<button class="kw-del" data-kw-del="' + i + '" title="删掉">×</button></span>';
    });
    h += '</div>';
    h += '<div class="kw-issue warn" style="margin-top:10px">这 ' + aliases.length + ' 个关键词现在<b>不生效</b>。删掉、或者切到「关键词触发」都行。</div>';
  }
  h += '</div>';
  return h;
}

/* ============================================================
   **剧情下拉 / 档位下拉**（B52-5 · 2026-10-26）
   ------------------------------------------------------------
   用户口径：「能给下拉条选的，就选；必须作者自己填的才给输入框，
   而且格式还要帮他设置好，他只需要填基础的东西。比如 @@ 这些符号程序自动填。」

   所以这里两件事都不让作者碰：
     · 剧情 —— 选项是他自己在导图里起的标题（「雨夜」），程序在后面拼 `旗_`
     · 档位 —— 固定五档，程序拼成「关系_林玥 到了心动」这种 AI 读得懂的话
   他只需要「认得出自己起的名字」和「点一下」。

   空态：一个剧情节点都没建的时候，不许给一个空白下拉 ——
   小白会盯着空白框发呆，然后关掉这一页。给一句话告诉他去哪儿建。
   ============================================================ */
/* ============================================================
   **把三个问题的点选翻成条件**（B52-5 · 2026-10-26）
   ------------------------------------------------------------
   用户口径：「格式还要帮他设置好，他只需要填基础的东西就行。
   比如 @@ 这些符号程序自动帮助填写。」

   所以翻译在这里做，作者永远看不到前缀：
     选「雨夜」         → 旗_雨夜
     选「心动」         → 关系_林玥 到了「心动」
     选「一开始就在」   → 空串（没有条件）

   为什么 `关系_林玥 到了「心动」` 写成人话而不是 `关系_林玥 = 心动`：
   这一串是**拼进 AI 上下文的**（engine 那段「出场条件：…」），
   人话 AI 读得懂，等号反而要它自己翻译一遍。
   ============================================================ */
function 读三问() {
  var 勾 = function (id) { var el = document.getElementById(id); return !!(el && el.checked) };
  var 值 = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : '' };
  var e0 = byShort(STATE.selected);
  /* 名字从标题剥：`人物·林玥` → 林玥。`@@J` 要的是名字，不是整条标题 */
  var 名 = String((e0 && e0.title) || '').split(/[·・]/).pop().trim();
  var 登场 = 勾('fa-1') ? '剧情后' : '一开始';
  var 入队 = 勾('fj-1') ? '好感' : (勾('fj-2') ? '剧情' : '不能');
  var 离队 = 勾('fq-1') ? '剧情' : '不会';
  var 剧A = 值('fa-pick'), 档 = 值('fj-pick'), 剧J = 值('fj-story'), 剧Q = 值('fq-story');
  return {
    登场选: 登场, 出场景: 剧A,
    出场: (登场 === '剧情后' && 剧A) ? ('旗_' + 剧A) : '',
    入队选: 入队, 入队档: 档, 入队剧情: 剧J,
    可入队: 入队 === '好感'
      ? ((名 && 档) ? ('关系_' + 名 + ' 到了「' + 档 + '」') : '')
      : (入队 === '剧情' ? (剧J ? ('旗_' + 剧J) : '') : ''),
    离队选: 离队, 离队剧情: 剧Q,
    离队: (离队 === '剧情' && 剧Q) ? ('旗_' + 剧Q) : ''
  };
}

/* 有没有剧情可以选（B52-5）：没有的时候不能只给一个空白下拉 ——
   小白会盯着空白框发呆，然后关掉这一页。给一句话 + 一个能点的按钮。 */
function 没有剧情() {
  try {
    var 图 = (typeof STORY !== 'undefined' && STORY && STORY.图) ? STORY.图 : null;
    return !(图 && Array.isArray(图.节点) && 图.节点.length);
  } catch (e) { return false }
}

/* ============================================================
   **把出场条件同步成一条门禁**（B52-5 · 2026-10-26）
   ------------------------------------------------------------
   为什么要有这个按钮：
   三问里选的东西只是**写进人设正文后面**（engine 那段软提示），
   一次写死，之后条件成不成立 AI 都不再看到新的一行。
   要让「还没到出场时候」每轮都生效，得有一条**独立条目** ——
   它里面是 EJS，条件不满足时每轮渲染一句「她还没登场」。

   用户对小白的要求：「格式还要帮他设置好，他只需要填基础的东西」。
   所以 EJS 一个字都不让他写，这个按钮替他生成。
   ============================================================ */
function 同步出场门禁() {
  var 题 = '角色出场门禁（自动生成 · 别手改）';
  var C = (typeof 词条接口 !== 'undefined') ? 词条接口 : null;
  if (!C || typeof C.出场门禁EJS !== 'function') { 说一句('没加载词条接口'); return }
  if (typeof CARD === 'undefined' || !CARD || !Array.isArray(CARD.entries)) { 说一句('卡还没载入'); return }
  var 文 = C.出场门禁EJS(CARD.entries);
  if (!文) { 说一句('还没有人设「要到某段剧情之后」——先把登场条件选上，再来点这个'); return }
  var 有 = CARD.entries.filter(function (e) { return e && e.title === 题 })[0] || null;
  if (有) {
    if (String(有.body || '') === 文) { 说一句('已经是最新的了'); return }
    try { if (typeof STORE !== 'undefined' && STORE.save) STORE.save(有.short, { body: 文 }) } catch (e) {}
    有.body = 文;
    说一句('更新好了 —— 条件没满足的人，AI 每轮都会被告知「还没登场」');
    return;
  }
  if (typeof STORE === 'undefined' || !STORE.create) { 说一句('存不了（离线）'); return }
  STORE.create('concept', 'code', {
    title: 题,
    digest: '谁还没到出场的时候（自动生成，别手改）',
    body: 文,
    flags: ['always', 'public'],
    importance: 5,
    aliases: []
  }, true).then(function () { 说一句('写进卡了：以后条件没满足的角色，AI 每轮都会看到「还没登场」') })
    .catch(function (e) { 说一句('写失败：' + ((e && e.message) || e)) });
}

function 剧情下拉(选中) {
  var 图 = (typeof STORY !== 'undefined' && STORY && STORY.图) ? STORY.图 : null;
  var 节 = (图 && Array.isArray(图.节点)) ? 图.节点 : [];
  var 名们 = [];
  节.forEach(function (n) {
    var t = String((n && n.标题) || '').trim();
    if (t && 名们.indexOf(t) < 0) 名们.push(t);
  });
  if (!名们.length) return '<option value="">还没有剧情 —— 先去「思维导图」画一个</option>';
  return 名们.map(function (n) {
    return '<option value="' + esc(n) + '"' + (n === 选中 ? ' selected' : '') + '>' + esc(n) + '</option>';
  }).join('');
}

/* 档位下拉：固定五档。**不给数字** —— 小白不知道「好感 60」对应什么感觉，
   但「心动」他一看就懂。数字由程序翻译。 */
function 档下拉(选中) {
  return ['无感', '顺眼', '心动', '倾心', '执念'].map(function (n) {
    return '<option value="' + esc(n) + '"' + (n === 选中 ? ' selected' : '') + '>' + esc(n) + '</option>';
  }).join('');
}

function keywordEditor(e) {
  var n0 = normalizeFlags(e.flags);
  if (n0.trigger !== 'keyword') return keywordInactive(e, n0);
  var aliases = e.aliases || [];
  var r = keywordIssues(e);
  /* ============================================================
     **条件读进来先过一遍 normalize。**
     ------------------------------------------------------------
     以前是 `e.cond || {…}` —— 送来什么就用什么。
     而老文件里 `cond.keywords` 可能是个逗号字符串（见 开发方针 附七），
     下面 `(cond.keywords || []).join(' / ')` 当场就炸：

       (intermediate value).join is not a function

     **用引擎那份 `condOf`，别在这儿另写一套** —— 界面和插件必须
     对同一个条件给出同一个判断。
     ============================================================ */
  var cond = (typeof condOf === 'function') ? condOf(e) : { mode: 'none', keywords: [] };
  /* 三个问题的当前选择：优先读作者点过的；老卡只有条件串时按有值反推，
     这样上一轮填过 `旗_雨夜` 的人打开还是「要到某段剧情之后」。 */
  var 登场选 = String(e.登场选 || '') || (String(e.出场 || '') ? '剧情后' : '一开始');
  var 入队选 = String(e.入队选 || '') || (String(e.可入队 || '') ? '好感' : '不能');
  var 离队选 = String(e.离队选 || '') || (String(e.离队 || '') ? '剧情' : '不会');

  /* 三问里的代词按词条的「性别」走（2026-10-26 作者报）
     ------------------------------------------------------------
     性别本来就有：写在人设块里（<人物 名字="X" 性别="女">），解析也会带出来。
     以前界面一律叫「她」—— 作者选了男也被叫「她」。
     现在按性别给「他 / 她」，认不出就用「TA」**不猜**。 */
  var 代词0 = 'TA';
  try {
    if (typeof 人物词条规范 !== 'undefined' && 人物词条规范 && typeof 人物词条规范.代词 === 'function') {
      var 性0 = '';
      try { 性0 = (人物词条规范.解析人物词条(String(e.body || '')) || {}).性别 || '' } catch (e1) { 性0 = '' }
      代词0 = 人物词条规范.代词(性0);
    }
  } catch (e2) { 代词0 = 'TA' }
  var h = '<div class="kwpanel">';
  h += '<div class="kw-head">触发关键词' + att('real') +
    '<em>＝ ElecKoi 的「触发关键词」。想加几个就加几个，命中<b>任意一个</b>' + opt() + '就触发。</em></div>';

  h += '<div class="kwedit">';
  h += '<span class="kw-chip fixed" title="标题会自动算一个关键词，不能删">' + esc(e.title) + '<i>标题 · 自动</i></span>';
  aliases.forEach(function (a, i) {
    h += '<span class="kw-chip">' + esc(a) +
      '<button class="kw-del" data-kw-del="' + i + '" title="删掉这个关键词">×</button></span>';
  });
  h += '<input id="kw-input" class="kw-input" placeholder="' +
    (aliases.length ? '再加一个…（回车）' : '输入玩家可能怎么叫它，按回车添加') + '">';
  h += '<button class="kw-add" id="kw-add">＋ 添加</button>';
  h += '</div>';

  h += '<details class="kw-help"><summary>批量粘贴说明</summary>可用 / 、 , ；分隔多个关键词，粘贴后会自动拆分。</details>';

  if (r.issues.length) {
    h += '<div class="kw-issues">';
    r.issues.forEach(function (i) { h += '<div class="kw-issue ' + i.level + '">「' + esc(i.word) + '」' + i.msg + (i.suggest ? '<button class="kw-fix" data-kw-fix="' + esc(i.suggest) + '">＋ 把它也加上</button>' : '') + '</div>'; });
    h += '</div>';
  }


  if (STATE.ui === 'full') {
    h += '<div class="cond-box"><div class="cond-title">附加条件（对应 ElecKoi 的「匹配规则」）</div>';
    h += '<div class="cond-row">';
    COND_MODES.forEach(function (m) {
      h += '<button class="cond-item' + (cond.mode === m.id ? ' on' : '') + '" data-cond="' + m.id + '">' +
        '<b>' + m.label + '</b><span>ElecKoi：' + (m.elec || '（无）') + '</span>' +
        '<span class="cond-desc">' + m.desc + '</span>' +
        (m.use ? '<span class="cond-use">' + m.use + '</span>' : '') +
        '</button>';
    });
    h += '</div>';
    if (cond.mode !== 'none') {
      h += '<label class="fld" style="margin-top:12px"><span>附加关键词<em>用 / 分开</em></span>' +
        '<input id="f-cond" value="' + esc((cond.keywords || []).join(' / ')) + '" placeholder="例如：第一个词 / 第二个词"></label>';
    }
    h += '</div>';
    /* ============================================================
       **入队条件**（B52-5 · 2026-10-26）
       ------------------------------------------------------------
       作者口径：「设定库『可入队』字段（条件：好感 / 事件旗标 / 物品）」。
       存的是**条件表达式**而不是布尔 —— 一张卡里每个人入队条件不同，
       同一个人在不同剧情线里也可能改。

       只在详细档显示：这是高级设定，简单档一上来就摆一个「条件表达式」，
       小白只会填错然后不再碰（P1/P2/P3：简单档给结论，详细档给手脚）。
       留空 = 不参与入队判定（老卡一个字节不动）。
       ============================================================ */
  }
  /* ============================================================
     **三个问题挪到简单档**（2026-10-26）
     ------------------------------------------------------------
     它们原来写在 `if (STATE.ui === 'full')` 里面。用户对小白的要求：
     「注意力不是很集中，很容易忽略一些小按钮」—— 让他去翻档位才能找到
     这个设置，等于这个功能不存在。所以挪出来：**两个档位都显示**。
     ============================================================ */
  h += '<div class="cond-box" style="margin-top:12px">' +
      /* ============================================================
         **三个问题，全点选**（B52-5 · 2026-10-26 按小白口径重做）
         ------------------------------------------------------------
         上一版这里两个输入框，placeholder 写 `好感度_林玥>=60`。
         小白的边界（用户原话）：只会点点点、不会写格式、不知道 EJS。
         让他填条件表达式 = 让他写代码；而且写错**不报错** ——
         条件永远不成立，他会以为「我明明设了，怎么没用」。

         所以改成三个问题，每个两三个选项，默认全是「不用管」。
         变量名和条件由程序拼，作者一个字都不用看见。
         选项后面那句都在回答「选了会怎样」。
         ============================================================ */
      '<div class="cond-title">' + 代词0 + '什么时候登场</div>' +
      '<details class="cond-help"><summary>出场条件说明</summary>没到所选剧情前，角色不会出场；被提及不等于出场。</details>' +
      '<label class="fld" style="cursor:pointer"><input type="radio" name="fa" id="fa-0"' + (登场选 === '一开始' ? ' checked' : '') + '><span>一开始就在</span><em>大多数角色都是这个</em></label>' +
      '<label class="fld" style="cursor:pointer"><input type="radio" name="fa" id="fa-1"' + (登场选 !== '一开始' ? ' checked' : '') + '><span>要到某段剧情之后</span><em>提前提到也不会出场</em></label>' +
      '<label class="fld"><span>哪段剧情</span><select id="fa-pick">' + 剧情下拉(String(e.出场景 || '')) + '</select></label>' +
      '<div class="cond-title" style="margin-top:12px">' + 代词0 + '什么时候愿意入队</div>' +
      '<details class="cond-help"><summary>入队条件说明</summary>未满足入队条件时，可以一起行动，但不会成为队友。</details>' +
      '<label class="fld" style="cursor:pointer"><input type="radio" name="fj" id="fj-0"' + (入队选 === '不能' ? ' checked' : '') + '><span>暂时不能入队</span></label>' +
      /* ============================================================
         **「好感」只在这张卡真有关系链时才给**（2026-10-26 作者报）
         ------------------------------------------------------------
         好感档（无感/顺眼/心动/倾心/执念）来自 `关系阶段.js` —— 那是 galgame 那套。
         修仙 / 武侠 / 普通卡没有这条链，选了这个条件**永远不会成立**，
         而界面当时照样给选，作者会以为「我明明设了，怎么没用」。
         所以：不是 galgame 就不给这个选项，并说明为什么。
         ============================================================ */
      ((function () {
        var g = false;
        try { g = (typeof 是GAL卡 === 'function') && 是GAL卡() } catch (err) { g = false }
        return g;
      })()
        ? '<label class="fld" style="cursor:pointer"><input type="radio" name="fj" id="fj-1"' +
            (入队选 === '好感' ? ' checked' : '') + '><span>关系到了某个程度</span>' +
            '<em>到了就会主动提</em></label>' +
          '<label class="fld"><span>哪个程度</span><select id="fj-pick">' +
            档下拉(String(e.入队档 || '')) + '</select></label>'
        : '<div class="kw-tip">这张卡没有关系/好感系统（不是 galgame），' +
          '所以入队只能用「剧情」当条件 —— 想要好感那一套，去开 galgame 模式。</div>') +
      '<label class="fld" style="cursor:pointer"><input type="radio" name="fj" id="fj-2"' + (入队选 === '剧情' ? ' checked' : '') + '><span>做完了一条支线</span><em>剧情到那一步才算</em></label>' +
      '<label class="fld"><span>哪段支线</span><select id="fj-story">' + 剧情下拉(String(e.入队剧情 || '')) + '</select></label>' +
      '<div class="cond-title" style="margin-top:12px">' + 代词0 + '什么时候会离队</div>' +
      '<div class="kw-tip">大多数角色选「不会离队」就行。</div>' +
      '<label class="fld" style="cursor:pointer"><input type="radio" name="fq" id="fq-0"' + (离队选 === '不会' ? ' checked' : '') + '><span>不会离队</span></label>' +
      '<label class="fld" style="cursor:pointer"><input type="radio" name="fq" id="fq-1"' + (离队选 === '剧情' ? ' checked' : '') + '><span>某段剧情之后离开</span><em>到那一步就会走</em></label>' +
      '<label class="fld"><span>哪段剧情</span><select id="fq-story">' + 剧情下拉(String(e.离队剧情 || '')) + '</select></label>' +
      /* 空态：只给一句「还没有剧情」是让人卡死。给一个能点的按钮，一步到那儿。 */
      (没有剧情() ? '<div class="kw-tip" style="margin-top:8px">还没有剧情可以选。先 ' +
        '<button class="kw-fix" data-go-story="1">去画一段 →</button>' +
        ' 回来这里就能选了（下拉里是你画的剧情名字）。</div>' : '') +
      /* 这三问只是**写进人设**，真正挡住 AI 的是下面这条独立门禁。
         不点它也不影响玩，只是「还没到出场时候」的那句提醒不会生效 ——
         所以按钮文案要说清「点了会怎样」，不是「同步」这种词。 */
      '<div class="kw-tip" style="margin-top:8px">' +
      '<button class="kw-fix" data-sync-gate="1">把这几个条件写进卡</button>' +
      ' —— 点一下，AI 每轮都会看到「谁还没到出场的时候」。改了条件要再点一次。</div>' +
      '</div>';
  h += '</div>';
  return h;
}

/* 加一个 / 一批关键词 */
function addKeywords(raw) {
  var e = byShort(STATE.selected);
  if (!e || !raw || !raw.trim()) return;
  var parts = raw.split(/[\/、,，;；]/).map(function (s) { return s.trim(); }).filter(Boolean);
  var cur = (e.aliases || []).slice();
  var dup = 0;
  parts.forEach(function (p) {
    if (p === e.title || cur.indexOf(p) >= 0) { dup++; return; }
    cur.push(p);
  });
  if (!parts.length || dup === parts.length) {
    var inp0 = document.getElementById('kw-input');
    if (inp0) { inp0.value = ''; inp0.placeholder = '这个已经有了'; setTimeout(function () { var i2 = document.getElementById('kw-input'); if (i2) i2.placeholder = '再加一个…（回车）'; }, 1400); }
    return;
  }
  mutate({ aliases: cur });
  var inp = document.getElementById('kw-input');
  if (inp) inp.focus();
}

/* keywordPanel 删了 —— 只服务已删的实验模式框。 */

/* ---------------- 和状态的关系 ----------------
   读写是硬的（确定地改一个值），关联是软的（想起来时顺带带一点）。
   两回事，所以不画在同一个地方。 */
function govar(v) {
  return '<button class="jlink govar" data-govar="' + esc(v.title) + '" data-variable-id="' + esc(v.id || '') + '" title="编辑这个变量">' + esc(v.title) + '</button>';
}

var 引用变量编辑 = null;
function 返回引用来源() {
  var 处 = 引用变量编辑;
  引用变量编辑 = null;
  if (!处 || !处.根.isConnected) return;
  var 条 = byShort(处.条目);
  if (!条) { render(); return; }
  var 容器 = document.createElement('div');
  容器.innerHTML = statePanel(条);
  var 新根 = 容器.querySelector('.statepanel');
  处.根.replaceWith(新根);
  var 同变量引用 = Array.from(新根.querySelectorAll('[data-variable-id]')).filter(el => el.dataset.variableId === 处.id);
  var 来源 = 同变量引用[处.次序] || 同变量引用[0];
  if (来源) 来源.focus({preventScroll:true});
}

function 重画引用变量() {
  var 处 = 引用变量编辑;
  if (!处) return false;
  if (!处.根.isConnected || 处.工程 !== STORE.project || 处.模式 !== STATE.mode || 处.选择 !== STATE.selected) {
    引用变量编辑 = null;
    return false;
  }
  var i = VARS.variables.findIndex(v => v.id === 处.id);
  if (i < 0) { 返回引用来源(); return true; }
  处.根.innerHTML = '<button type="button" class="rbtn" data-variable-back>返回上一处</button>' + 单变量编辑HTML(VARS.variables[i], i, true);
  return true;
}
function stateLinksOf(e) {
  var writes = [], gates = [];
  (typeof VARS === 'undefined' ? [] : VARS.variables).forEach(function (v) {
    (v.writers || []).forEach(function (w) { if (w.short === e.short) writes.push({ v: v, w: w }); });
    (v.gates || []).forEach(function (g) { if (g.short === e.short) gates.push({ v: v, g: g }); });
  });
  return { writes: writes, gates: gates };
}

/* 被哪些代码 getwi 读 —— 改标题之前得先看这个 */
function codePanel(e) {
  var a = codeAll();
  var refs = [];
  a.controllers.forEach(function (c) {
    if (c.short === e.short) return;
    if (c.dynamic) { refs.push({ short: c.short, title: c.title, dynamic: true }); return; }
    if (c.targets.indexOf(e.title) >= 0) refs.push({ short: c.short, title: c.title });
  });
  var self = a.byShort[e.short];
  var isCode = self && (self.isController || self.declared);
  if (!refs.length && !isCode) return '';
  var h = '<div class="codepanel" data-code-parent="' + esc(e.short) + '">';
  h += '<div class="cp-head">模板关系' +
    '<em>动态条目是唯一会「按标题读别的设定」的东西 —— 和「关联」不是一回事</em></div>';
  if (isCode) {
    h += '<div class="cp-row"><b>' + (self.isController ? '这段模板' : '这条设定') + '</b>' +
      '<span class="cp-tag">' + (self.isController ? '动态控制器' : '引用设定') + '</span>' +
      '<button class="jlink govar" data-goto-code="' + esc(e.short) + '">编辑正文</button></div>';
  }
  if (refs.length) {
    h += '<div class="cp-row"><b>被读</b><span class="cp-note">' + refs.length + ' 段模板用 getwi 读它</span>';
    refs.forEach(function (r) {
      h += '<button class="jlink govar" data-goto-code="' + esc(r.short) + '">' + esc(r.title) + '</button>';
      if (r.dynamic) h += '<em class="cp-dyn">（动态引用）</em>';
    });
    h += '<span class="cp-hint">改标题之前先看这里 —— 标题一改，上面这些 getwi 就找不到它了</span></div>';
  } else if (isCode && self.isController) {
    h += '<div class="cp-row"><b>它读谁</b><span class="cp-note">' +
      (self.reads.length ? self.reads.map(function (x) { return esc(x.title); }).join('、') : '没读任何别的设定') + '</span></div>';
  }
  h += '</div>';
  return h;
}

function statePanel(e) {
  var s = stateLinksOf(e);
  var h = '<div class="statepanel" data-state-entry="' + esc(e.short) + '">';
  /* **内标题删了** —— 外面那个 fold-sec 就叫「和变量的关系」，
     再说一遍是重复；「写进卡」那个徽章也挪到外面去了。 */
  if (!s.writes.length && !s.gates.length) {
    h += '<div class="sp-empty">这一条和任何变量都没关系。' +
      '如果它会改变什么（比如「拿到钥匙 → 门锁设为已开」），' +
      '或者它的出现依赖什么，去「变量」页在对应变量下面加一条。</div>';
  } else {
    if (s.writes.length) {
      h += '<div class="sp-row"><b>它会改</b>' + opt() + '';
      s.writes.forEach(function (x) {
        h += '<span class="sp-chip">' + govar(x.v) + ' ' + esc(opLabel(x.w.op)) + ' ' + esc(x.w.value) +
          (x.w.when ? '<i>' + esc(x.w.when) + '</i>' : '') + '</span>';
      });
      h += '</div>';
    }
    if (s.gates.length) {
      h += '<div class="sp-row"><b>它被卡</b>';
      s.gates.forEach(function (x) {
        h += '<span class="sp-chip gate">' + govar(x.v) + ' ' + esc(x.g.cond) + '</span>';
      });
      h += '</div>';
    }
  }
  /* 那两条「为什么要有变量」收进角落 —— 同一页上第三、四遍讲同一件事了。
     （补充区上面那块 fold-note 已经讲过一遍。） */
  h = qtip('state-why', '变量能防住什么',
    '这些是<b>硬的</b>：写进去就是一个确定的值，AI 每轮都能看到。<br><br>' +
    '它能防住一类最常见的出错 —— 故事前半段门是锁的，后半段 AI 忘了，' +
    '写成门开着。有了变量它每次都会去查当前值。', 'vars') + h;
  h += '</div>';
  return h;
}

/* ============================================================
   关系 → 卡里能生效的写法
   ------------------------------------------------------------
   「关系」本身写不进卡（卡里没有关系字段）。但卡里有三样机制
   能做到差不多的事，而且都在真正运行：

     ① 变量 ·「谁改它」→ update_rule
        「铜钥匙」让 门的锁 设为 false
        这是最像「关联」的一样 —— 导出成 update_rule 字符串，
        AI 读到变量时能看见「哪条改它」。你那张卡已经在用了。

     ② 别名 → keywords
        把对方的标题放进这条的别名 —— 谁提到对方，这条也被想起来。
        （literalHit 拿 标题+别名 去匹配玩家输入和 AI 回复，两边都算。）

     ③ 附加条件 → condition_keywords / keyword_condition
        这条先命中自己的触发关键词，而且对方也得在场，才真的拿出来。

   下面这个函数去卡里**找**：这条关系是不是已经用其中一种写下去了。
   找得到就显示出来，找不到就说明它现在只画在图上。
   ============================================================ */
/* 关联写法 / tagChip 删了 —— 只服务已删的关系编辑器。 */
/* 写进卡() 删了 —— 只服务关系编辑器。 */

/* alert 里要显式换行 —— 模板里的换行到 alert 里会挤成一行 */
var NL = String.fromCharCode(10);
/* ============================================================
   卡里已有的关联 —— 反向的：卡 → 关系编辑器
   ------------------------------------------------------------
   这是用户那个问题反过来的一面。
   他问的是「关系能不能写进卡」；但实际卡里本来就有一些关联，
   而它们**没画在关系图上**，所以在工作室里看不见。

   最典型的：变量页的「谁改它」。
     门的锁 ←「铜钥匙」让 门的锁 设为 false
   这是实打实的一条「铜钥匙 和 门的锁 有关联」——
   它进了卡的 update_rule，AI 真的能看见；
   但关系图上看不到这条线，作者得同时维护两个地方。

   所以这里把它们捞出来，显示成关系，并且能一键画到图上。
   ============================================================ */
/* 卡里已有() 删了 —— 只服务关系编辑器。 */


/* ============================================================
   关系编辑器
   ------------------------------------------------------------
   **查证过：连线写不进卡。** 卡里没有关系字段（导出字段全集里
   没有任何 link/relation），运行时也不会"顺着连线把邻居带上来" ——
   那个图传播是**工作室这一侧**的算法。

   但它是留着的，因为有两件真事：
     ① 喂给「关系图」和右栏的「和谁有关系」——
        你能一眼看出整张卡的结构：谁是枢纽、谁还没接上
     ② 当笔记 —— "这把钥匙是开那扇门的"，过阵子回来还看得懂

   所以顶上把话说清楚，别再写"会被带上来"那种不成立的话。
   ============================================================ */
/* 关系编辑器删了 —— 连线写不进卡，那些函数也一并没有了。 */


/* ============================================================
   一句话说清「这一档在 ElecKoi 那边会发生什么」
   ------------------------------------------------------------
   **依据是 ElecKoi 给 AI 的三个工具自己的说明**（逐字抄的，
   那是唯一能读到的权威文档）：

     eleckoi_glob_setting_files
       「固定必读正文已在本轮缓存设定区……搜索结果里的
         required_entries 是本回合必读清单，不受 pattern 影响」
     eleckoi_read_setting_files
       「固定必读正文已在本轮缓存设定区，读取仅返回编号与标题；
         本轮须读和选读条目返回正文」

   所以真实的只有三条路，而且没有"分数高了会升档"那回事 ——
   触发方式是作者一次定死的。
   ============================================================ */
function trigWhy(e) {
  var f = e.flags || [];
  var 触 = f.indexOf('always') >= 0 ? 'always' : (f.indexOf('ondemand') >= 0 ? 'ondemand' : 'keyword');
  var 有别名 = (e.aliases || []).length;

  if (触 === 'always') {
    var 长 = String(e.body || e.digest || '').length;
    return '<b>常驻</b>：每一轮开场 AI 都会先看到这段内容，不用等谁提起，也不会漏。' +
      '<br><span class="tw-warn">代价是它<b>每轮都占篇幅</b>：现在 ' + 长 + ' 字。' +
      '只把真的每轮都该在场的设定放这里，常驻的多了会互相挤。</span>';
  }
  if (触 === 'ondemand') {
    return '<b>按需</b>：平时不出现，AI 觉得该用时才自己回来查这条。' +
      '要让它查得到，得在「什么时候该读它」里写清触发场景。' +
      (String(e.hint || '').trim()
        ? '<br><span class="tw-ok">你已经写了「什么时候该读它」—— 那就是 AI 判断要不要翻开的唯一线索。</span>'
        : '<br><span class="tw-warn">你<b>还没写</b>「什么时候该读它」。AI 只看到标题，' +
          '不知道什么时候该翻 —— 去「补充」里补一句。</span>');
  }
  return '<b>关键词触发</b>：玩家的话或剧情里出现了下面的词，这条才会被交给 AI 阅读。' +
    '想让它在更多场合出现，就把常见叫法补进关键词或别名。' +
    (有别名
      ? '<br><span class="tw-ok">你填了 ' + 有别名 + ' 个别名，命中面比只有标题宽。</span>'
      : '<br><span class="tw-warn">你<b>没填别名</b> —— 玩家得一字不差说出「' + esc(e.title) +
        '」才会命中。这是新手最常漏、后果最直接的一项。</span>');
}

function renderEditor() {
  var e = byShort(STATE.selected);
  if (!e) { document.getElementById('editor').innerHTML = '<div class="empty">左边选一条</div>'; return; }
  if (STATE.ui === 'simple') {
    document.getElementById('editor').innerHTML = renderSimpleEditor(e, deriveParams(e, CTX));
    try { 刷新表单草稿UI(e) } catch (err) {}
    return;
  }
  var d = deriveParams(e, CTX);
  var b = BOARDS[e.board];
  var h = editorToolbar(e);
  h += eleLine(e);
  /* A1：刚换过大类的提醒（两种模式都在最上面，位置一致） */
  h += 切类提醒条(e);
  /* 图例放最上面 —— 它解释"哪些是真的、哪些是推演"，
     下面的徽章要靠它才看得懂。
     （改结构时它掉过一次：函数还在，但没人调用 —— 界面上就没了。） */
  /* **图例 / 注意力面板 / 实验模式三块全删了。**
     ------------------------------------------------------------
     · attLegend   —— 解释「哪些徽章是真的、哪些是推演」。
                      徽章体系本身已经删了，它没有东西可解释。
     · attentionPanel —— 显示触发方式和归属。触发方式已经挪到
                      简单模式第 2 步那个大下拉条上了，这里重复。
     · experimentBox  —— 一排灰着的控件，全是「写不进卡」的东西：
                      一键预设 / 重要程度 / 地板 / 半衰期 / 谁能看 /
                      场景锚点 / 局部变量 / 关系编辑器。用户要求删干净。
     ============================================================ */
  /* ============================================================
     触发方式 —— 详细模式里也必须有
     ------------------------------------------------------------
     **它原来是挂在「注意力面板」里的，我删那个面板时一起删掉了。**
     测试当场抓到：三条触发方式在制卡页全都选不到（选出来是 null）。

     这一栏是整个界面里最重要的一个控件 —— 它进卡（trigger_mode），
     而且直接决定 AI 会不会看到这条。不能只留在简单模式。

     徽章去了，说明留着：每一档下面写清楚 ElecKoi 那边会发生什么。
     ============================================================ */
  h += '<div class="trigbox"><div class="trigbox-h">什么时候该想起它' +
    '<em>这一栏进卡（trigger_mode）—— 是「AI 会不会看到这条」的答案</em></div>';
  h += attFlags(e, ['trigger']);
  h += '<div class="trigbox-why">' + trigWhy(e) + '</div></div>';

  /* ============================================================
     详细模式 = 一叠分段卡，和简单模式同一套外观
     ------------------------------------------------------------
     用户的要求：「简单模式的这个 ui 就很舒服，分界明显 ⋯⋯ 详细也按照一样的 ui 去改。」

     **原来长什么样**：这一块是 2181px 的平铺 —— 标题、摘要、关键词、变量、
     素材、其它属性全堆在一个 .fields 里，中间只有一条 14px 的缝隙。
     分不出「这一段在讲名字」还是「这一段在讲关键词」。

     **现在**：每段一张卡（蜜桃底 + 焦糖标题条），和简单模式第 1/2/3 步
     用的是同一组变量（--bg-step / --step-line）—— 所以两边看起来是一套。

     **顺序也重排了**：名字 → 内容 → 关键词 → 给 AI 的提示 → 变量 → 素材 → 其它。
     （原顺序是历史堆出来的：摘要夹在关键词和提示中间，「其它属性」还跑在最前面。）

     **里面那些字段一行都没动** —— 只搬了位置、外面套了层卡。
     所以 #f-title / #f-body / #f-hintuse 这些 id 和事件绑定全都照旧。
     ============================================================ */
  h += '<div class="fields">';

  /* ── 它叫什么 ──────────────────────────────────────────── */
  h += '<div class="esec"><div class="esec-h">词条名' + (typeof 问 === 'function' ? 问('标题 · 编号 · 状态') : '') + exp('title') + '</div><div class="esec-b">';
    h += '<label class="fld"><span>标题' + att('low') + '</span><input id="f-title" value="' + esc(e.title) + '"></label>';
    h += '<div id="f-hint-inline"' + ((e.flags || []).indexOf('ondemand') >= 0 ? '' : ' hidden') + '>';
    h += '<label class="fld"><span>什么时候该读它' + exp('hint') + att('real') +
      '<em>→ 按需条目专用。AI 靠这一句决定要不要翻开；空着就等于没线索</em></span>' +
      '<textarea id="f-hint" rows="2" placeholder="例：玩家提到某个人、某个地方的时候读它；写到某个场景的时候也该读">' +
      esc(e.hint || '') + '</textarea></label>';
    h += '<label class="fld fld-check"><input type="checkbox" id="f-hintuse"' +
      (e.hintUse === false ? '' : ' checked') + '><span>在卡中使用这段提示' +
      '<em>取消后导出留空；你写的内容会留在草稿里，重新勾选即可恢复</em></span></label>';
    h += '</div>';
      /* **板块（模块）**：和简单模式同一个控件（wideSelect 的 w-board），
         就放标题下面 —— 改它 = 换板块，编号前缀（I/E/C）跟着变。 */
      h += wideSelect('w-board', e.board, ['entity', 'event', 'concept'].map(function (bk) { return [bk, BOARD_DESC[bk]] }), '板块',
        '换板块 = 换它在 ElecKoi 提示词里插的那一格；编号前缀（I / E / C）也跟着变');
    h += '<div class="fld-inline"><span class="handle-badge">' + e.short + '</span><span class="hint">创建时分配的词条 id · <b>随板块变</b>（改上面那个板块，I/E/C 会跟着改）</span>';
    if (e.status) h += '<button class="status-badge ' + e.status + '" id="status-toggle" title="点一下切换">' +
      (e.status === 'open' ? '进行中 → 点这里改成已完成' : '已完成 → 点这里改回进行中') + '</button>';
    h += '</div>';
  h += '</div></div>';

  /* ── 写什么内容 ────────────────────────────────────────── */
  h += '<div class="esec"><div class="esec-h">写什么内容' + (typeof 问 === 'function' ? 问('没填正文时，进卡的就是摘要那一行') : '') + exp('body') + '</div><div class="esec-b">';
  h += '<label class="fld"><span>一句话摘要' + att('low') + '<em>→ 没填正文时，进卡的就是这一行</em>' + exp('digest') + '</span><textarea id="f-digest" rows="2">' + esc(e.digest) + '</textarea></label>';
    h += '<label class="fld fld-wide"><span>正文' + att('real') + '<em>改动自动保存 · 插在 ' + eleLabel(ELE_POSITIONS, (e.inject && e.inject.position) || BOARD_POSITION[e.board] || 'insert_point_3') + '</em></span><textarea id="f-body" rows="10" aria-label="正文，改动自动保存">' + esc(e.body) + '</textarea></label>';
  h += '</div></div>';

  /* ── 什么话能提到它 ────────────────────────────────────── */
  h += '<div class="esec"><div class="esec-h">什么话能提到它' + (typeof 问 === 'function' ? 问('只有触发方式选「关键词」时用得上') : '') + exp('keywords') + '</div><div class="esec-b">';
    h += keywordEditor(e);
  h += '</div></div>';

  /* ── 和变量的关系 ──────────────────────────────────────── */
  h += '<div class="esec"><div class="esec-h">和变量的关系<em>谁改它 · 它卡谁</em>' + '</div><div class="esec-b">';
    h += statePanel(e);
    h += codePanel(e);
  h += '</div></div>';

  /* ── 图片和音频 ────────────────────────────────────────── */
  h += '<div class="esec"><div class="esec-h">图片和音频<em>玩家能看到的图 · 能听到的声音</em>' + '</div><div class="esec-b">';
    h += mediaEditor(e);
  h += '</div></div>';

  /* ── 其它属性 ──────────────────────────────────────────── */
  h += '<div class="esec"><div class="esec-h">其它属性<em>不影响触发，只是给插件和界面看的标记</em>' + '</div><div class="esec-b">';
    h += attFlags(e, ['traits']);
  h += '</div></div>';

  if (STATE.ui === 'full') {
    h += '<details class="advanced" open><summary>专家区</summary><div class="adv-body">';
    h += '<div class="kv"><b>内容类型</b><div class="ctseg">';
    CONTENT_MODES.forEach(function (m) {
      h += '<button class="ctbtn' + (contentModeOf(e) === m.id ? ' on' : '') + '" data-ct="' + m.id + '">' + m.label + '</button>';
    });
    h += '</div><span class="poshint">' + esc(eleLabel(CONTENT_MODES, contentModeOf(e))) + '</span>' +
      '<em class="kv-note">' + (contentModeOf(e) === 'ejs'
        ? '正文当成<b>模板</b>，ElecKoi 每轮把它跑一遍再给 AI —— 能读变量、能算数。写错语法这一条就不出现。'
        : '正文就是一段死文字，原样给 AI。<b>绝大多数设定用这个。</b>') +
      '<br><b>角色</b>在下面一格 —— 和内容类型是两件事：' +
      '纯文本也可以是<b>引用设定</b>（给控制器 getwi 读的数据）。</em></div>';
    /* ============================================================
       **角色这一格对纯文本条目也要开。**
       ------------------------------------------------------------
       用户报的 17 条爆红，根子就在这儿：原来这一格只在
       「内容类型 = EJS 模板」时才画出来。
       而「引用设定」通常是**纯文本**（它就是一段给人读的数据，
       本来就不该是模板）—— 于是作者根本没有地方把角色改成引用设定，
       只能看着那 17 条红着。
       ============================================================ */
    {
      h += '<div class="kv"><b>角色</b><div class="ctseg">';
      EJS_ROLES.forEach(function (m) {
        h += '<button class="ctbtn' + (ejsRoleOf(e) === m.id ? ' on' : '') + '" data-cr="' + m.id + '">' + m.label + '</button>';
      });
      h += '</div><span class="poshint">' + esc((EJS_ROLES.filter(function (m) { return m.id === ejsRoleOf(e); })[0] || {}).desc || '') + '</span></div>';
    }
    h += '<div class="kv"><b>插入位置</b><select class="possel" id="f-pos">';
    ELE_POSITIONS.forEach(function (o) {
      h += '<option value="' + o.value + '"' + (positionOf(e) === o.value ? ' selected' : '') + '>' + o.label + '</option>';
    });
    h += '</select>';
    if (e.inject && e.inject.position) {
      h += '<button class="posclear" id="f-pos-clear" title="改回按板块默认">改回默认</button>';
    }
    h += '<span class="poshint">板块默认：' + esc(defaultposition_label(e)) + '</span>' +
      '<em class="kv-note">把它塞进 AI 提示词的<b>哪一格</b>。' +
      '「系统指令」在最前面（AI 把它当规矩），「设定插入点 1–5」排在对话区里（当成随剧情带出的信息）。' +
      '五个插入点的先后顺序是 1 → 5。<b>拿不准就别动，用板块默认的那个。</b></em></div>';
    /* ============================================================
         visibility.class / scene_anchor.locations / vars
       那是数据里的键，做卡的人看不懂，也不知道能拿它干什么。
       全部换成白话 + 一句「它管什么」。
       ============================================================ */
    h += '<div class="kv"><b>以什么身份注入</b><span>' + roleOf(e) +
      '　<span class="soon-tag">' + (roleOf(e) === 'system' ? '当成规矩' : '当成对话') + '</span></span>' +
      '<em class="kv-note"><b>它跟着上面的「插入位置」走</b> —— 插在系统指令区就是规矩，' +
      '插在插入点里就是对话。想改它，改插入位置。（这一格显示的是结论，不是设置项。）</em></div>';
    h += '</div></details>';
  } else {
    h += '<details class="advanced"><summary>高级设置</summary><div class="adv-body">把模式切到「专家」可以看全部字段和公式</div></details>';
  }

  document.getElementById('editor').innerHTML = h;
}

function defaultposition_label(e) {
  return eleLabel(ELE_POSITIONS, BOARD_POSITION[e.board] || 'insert_point_3');
}

/* defaultPosition 删了 —— 只在旧的位置说明里用过。 */

/* ---------------- 右栏：后果 ---------------- */
/* ============================================================
   衰减曲线删了
   ------------------------------------------------------------
   它画的是「之后再过多少轮，这条还剩多少存在感」——
   那个曲线是工作室自己算的，运行时不存在（卡里没有 P、没有地板、
   没有半衰期）。而且它早就没人调用了 —— 白留一段死代码。
   ============================================================ */

/* dropRow / riseRow 删了 —— 只服务已删的衰减曲线。 */



/* ============================================================
   右栏（详细模式）
   ------------------------------------------------------------
   只剩两块：
     · AI 什么时候能看见它 —— 真实机制，见 aiAccessPanel
     · 要看一眼的 —— 只在真有问题时出现

   删掉的：
     · P 值 + 衰减曲线（那套「分数高升档、久了往下沉」的模型
       ElecKoi 里不存在 —— 触发方式是作者一次定死的）
     · 「和谁有关系」—— 和编辑器里的关系面板、还有关系图页
       说的是同一件事，摆在最窄的栏里看不清全局
     · 「没有发现问题」那行 —— 空着说一句是噪声
   ============================================================ */
function renderDerived() {
  var e = byShort(STATE.selected);
  var 箱 = document.getElementById('derived');
  if (!箱) return;
  if (!e) { 箱.innerHTML = ''; 收右栏(true); return; }
  if (STATE.ui === 'simple') {
    箱.innerHTML = renderSimpleDerived(e, deriveParams(e, CTX));
    /* 简单模式的右栏现在也只剩警告了 —— 空了就收掉。 */
    收右栏(!String(箱.innerHTML || '').trim());
    return;
  }
  /* ============================================================
     右栏现在只有「要看一眼的」（真有问题时才出现）
     ------------------------------------------------------------
     用户：「右边的那个 AI 什么时候能看见他没有必要了，完全可以把
            多出来的空间往右移动，这样左边可以做的宽一些。」

     所以：**右栏空了就整条收掉**，空间给左栏和中间。
     用 workspace 上的一个 class 控制（CSS 里改 grid 的列宽）。
     ============================================================ */
  var h = '';
  var ws = warningsFor(e);
  if (ws.length) {
    h += '<div class="dsec"><div class="dtitle">要看一眼的</div>';
    ws.forEach(function (w) { h += '<div class="warnrow">' + esc(w) + '</div>'; });
    h += '</div>';
  }
  箱.innerHTML = h;
  收右栏(!h);
}

/* 右栏空了就把整列收掉，把宽度还给左栏和中间。 */
function 收右栏(空) {
  var w = document.querySelector('.workspace');
  if (w && w.classList) w.classList.toggle('no-derived', !!空);
}


/* ---------------- 试一下 ---------------- */
/* condPass / condLabel 搬到 engine.js 了 */

/* literalHit 搬到 engine.js 了 */

/* 只是把界面全局喂给引擎 —— 真正的逻辑在 engine.js，插件用的是同一份 */
function simulate(text, perspective) {
  return simulateCore(CARD.entries, text, perspective, CTX, RUNTIME);
}


/* ============================================================
   试一下 · 最终做成的卡长什么样
   ------------------------------------------------------------
   这一页原来是「算这一轮会翻出什么」（P 值推演）。
   用户要求改成：**看最终做出来的卡实际显示成什么样** ——
   封面、开场白、状态栏、正则。

   「翻出什么」那部分没丢 —— 它挪到「设定库」页了，
   那一页本来就是讲 AI 看到什么。这一页改讲**玩家看到什么**。

   ③ 是真的在跑 EJS。这一页就是为了验它 ——「灯塔状态栏」那条
   内容类型标错的时候，代码从来没执行过，AI 是照着开场白抄的数值。
   ============================================================ */

/* ============================================================
   一个**忠实**的 EJS 渲染器（照 ElecKoi 的 compileEjs 写的）
   ------------------------------------------------------------
   **原来这个跟 ElecKoi 差了三处，其中一处正好把真 bug 藏起来了。**

   ① 只给了 getwi，别的助手函数一个没有
        → 模板里写 getvar 就报「getvar is not defined」
        而 getvar 才是读变量的正确写法（getwi 读的是别的设定正文）。

   ② <%= %> 会转义 HTML
        → ElecKoi 的 toText 就是 String(value)，**不转义**。
        模板里想输出一段 HTML，这边会显示成 &lt;div&gt;…

   ③ getwi 是同步的
        → ElecKoi 里它是 async，忘了写 await 会渲染出 [object Promise]。
        而这里直接给值 —— **所以 C3 那个 bug 一直没被这一页发现。**
        （2026-10-10 修：那张卡的 C3 原来就是没写 await，实机是坏的。）

   现在三处都对齐了：用 AsyncFunction（await 才有效）、助手函数按源码给全、
   <%= %> 不转义。写错了这边就能看出来，不用等实机。
   ============================================================ */

/* 变量现在是多少：有运行时值就用它，否则用作者写的初始值 */
function 变量现值(v) {
  var rt = (typeof RUNTIME !== 'undefined' && RUNTIME && RUNTIME.vars) || {};
  if (Object.prototype.hasOwnProperty.call(rt, v.title)) return rt[v.title];
  var d = String(v.defaultValue == null ? '' : v.defaultValue);
  if (v.type === 'number') return d === '' ? 0 : parseFloat(d);
  if (v.type === 'boolean') return d === 'true' || d === '是';
  return d;
}

/* 整棵变量状态 —— EJS 里的 variables / stat_data / getvar 都从这儿取。
   形状和 ElecKoi 的 state 一样：{ 变量名: 值 }。 */
/* ============================================================
   **叫「变量状态」不叫「变量树」。**
   ------------------------------------------------------------
   引擎里已经有一个 `变量树(VARS, init)` —— 它负责把作者写的
   默认值按类型转好（数字转数字、列表转数组），导出初始状态用的就是它。

   我第一版也叫「变量树」，而 app.js 在 engine.js 之后加载，
   于是**把引擎那个覆盖掉了**：导出初始状态时调到的是我这个
   （只认一个参数、返回运行时值），列表型变量就不再转成数组了。

   跨文件的同名覆盖很难查 —— 现在专门有一条测试盯着这件事。
   ============================================================ */
function 变量状态() {
  var o = {};
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    o[v.title] = 变量现值(v);
  });
  return o;
}


/* getwi 取什么：先找变量，再找条目正文（标题或路径都能认） */
function 取引用(标题) {
  var t = String(标题 == null ? '' : 标题);
  var v = (VARS.variables || []).filter(function (x) { return x.title === t })[0];
  if (v) return 变量现值(v);
  var e = CARD.entries.filter(function (x) { return x.title === t })[0];
  if (e) return String(e.body || e.digest || '');
  return undefined;
}


/* ============================================================
   工作室的渲染入口 —— **真正的实现在引擎里**（`渲染EJS`）
   ------------------------------------------------------------
   引擎那份是**纯的**（碰不到 VARS / CARD / DOM），所以变量状态
   和「取别的条目正文」在这儿现拼好递进去。

   这样一来**工作室和插件跑的是同一套规则** —— 插件每轮要把
   「常驻的 EJS」算成纯文本，用的就是这个函数。
   ============================================================ */
async function 真跑EJS(源) {
  /* **把「设定库」页那句话当成唯一的用户消息。**
     matchChatMessages 原来是恒 false 的桩 —— 于是「玩家提到」这类
     条件在预览里永远不成立，框里永远是空的。作者只会以为坏了。
     现在用作者自己写的那句话去算，预览就是真的。 */
  var 话 = String((typeof STATE !== 'undefined' && STATE.previewText) || '');
  var 消息 = 话 ? [{ role: 'user', content: 话 }] : [];
  return await 渲染EJS(源, 变量状态(), 取引用, {
    matchChatMessages: 造消息匹配(消息),
    lastUserMessage: 话,
    lastMessageId: 消息.length
  });
}

/* ============================================================
   同步的门面：跑一次，结果存起来
   ------------------------------------------------------------
   因为 getwi 是 async 的（忠实于 ElecKoi），整个渲染就成了异步的。
   而这一页是同步拼字符串的 —— 所以：
     第一次问 → 启动异步渲染，先返回「正在跑」
     微任务跑完 → 存进缓存，重绘一次

   **不会闪。** 数据都是本地的，微任务在浏览器绘制之前就跑完了。
   ============================================================ */
var EJS缓存 = {}, EJS在跑 = {};

function 跑EJS(正文) {
  var s = String(正文 || '');
  if (s.indexOf('<%') < 0) return { ok: true, 文本: s, 用了EJS: false };
  /* **缓存键要带上「设定库」页那句话。**
     不带的话，作者改了那句台词、回来一看预览还是旧的 ——
     而预览里显示的正是那句话算出来的结果，说不通。 */
  var 键 = s + '\u0000' + String((typeof STATE !== 'undefined' && STATE.previewText) || '');
  if (Object.prototype.hasOwnProperty.call(EJS缓存, 键)) return EJS缓存[键];
  if (!EJS在跑[键]) {
    EJS在跑[键] = true;
    真跑EJS(s).then(function (文本) {
      EJS缓存[键] = { ok: true, 文本: 文本, 错: '', 用了EJS: true };
      delete EJS在跑[键];
      if (Object.keys(EJS缓存).length > 40) EJS缓存 = {};
      if (STATE.mode === 'preview') { try { renderPreview() } catch (e) {} }
      else if (STATE.mode === 'regex') { try { renderRegex() } catch (e) {} }
    }, function (err) {
      EJS缓存[键] = { ok: false, 文本: s, 错: String((err && err.message) || err), 用了EJS: true };
      delete EJS在跑[键];
      if (STATE.mode === 'preview') { try { renderPreview() } catch (e) {} }
      else if (STATE.mode === 'regex') { try { renderRegex() } catch (e) {} }
    });
  }
  return { ok: true, 文本: '', 错: '', 用了EJS: true, 正在跑: true };
}

/* 把正则规则应用到一段文本上 —— 字段名和 ElecKoi 的一一对应 */
function 过正则(文本, 目标) {
  var 步 = [];
  var 结 = String(文本 || '');
  (REGEX_RULES || []).forEach(function (r) {
    if (目标 && (r.targets || []).length && (r.targets || []).indexOf(目标) < 0) return;
    var 前 = 结;
    try {
        /* **必须走 编译正则。** 酒馆导进来的查找式是 `/…/s` 这种字面量，
           直接 new RegExp(那串) 会去匹配字面量的斜杠 —— 永远不命中。 */
        var re = 编译正则(r.pattern, r.flags);
        if (!re) throw new Error('查找式写错了');
      结 = 结.replace(re, r.replacement);
    } catch (err) { 步.push({ 名: r.name, 错: String(err.message) }); return }
    if (结 !== 前) 步.push({ 名: r.name, 命中: true });
  });
  return { 文本: 结, 步: 步 };
}

/* ============================================================
   找那条「会每轮渲染的状态栏」
   ------------------------------------------------------------
   **不能只看 content.mode。** 卡里现在就有两种标错的：

     I3 铜钥匙      mode=ejs 但正文里一个 <% 都没有
                    → 声明成控制器，实际是段普通文字
     C3 灯塔状态栏  mode=plain_text 但正文里全是 <%%>
                    → **ElecKoi 不会执行它**（就是这个 bug 让状态栏
                      从来没算出过数值，AI 是照着开场白抄的）

   所以：**正文里有 <% 的优先。** 一条都没有，才回退到声明的那个 ——
   而且要把它标出来（下面会显示警告）。
   ============================================================ */
function 控制器条目() {
  var 候选 = CARD.entries.filter(function (e) {
    return ejsRoleOf(e) !== 'ejs_reference';
  });
  var 真的 = 候选.filter(function (e) { return String(e.body || '').indexOf('<%') >= 0 });
  if (真的.length) return 真的[0];
  return 候选.filter(function (e) {
    return contentModeOf(e) === 'ejs';
  })[0];
}

/* ============================================================
   **样文从哪儿来。**
   ------------------------------------------------------------
   用户：「试一下里面……状态栏，正则，开场白等渲染出来的效果为什么没显示？」

   查出来一条：**样文原来是写死的** —— 只认「状态栏/思考/低语」几个名字。
   宝可梦那张卡 7 条正则里 4 条是 HTML 渲染型（洛托姆手机 / 论坛 /
   状态栏 / status_profile），名字对不上，页面上大半写着
   「（这条规则还没有例子）」—— **渲染效果一眼都看不到。**

   现在：先拿 `从正则造样文()` 推一段（下面那个函数），
   推得出**而且真能匹配**就用它；推不出才退回老例子。
   ============================================================ */
/* 「试一下」里现在看第几段开场。点标题换。（不要塞进 STATE —— 它不参与存盘） */
var 试开场第几段 = 0;


function 样例文本(r) {
  /* **先按正则自己造一段。** 造出来的必定能匹配 ——
     写死的例子只认几个名字，别的规则一律「还没有例子」。 */
  var 造 = 从正则造样文(r);
  if (造) {
    /* 造出来了，但还得**真的能匹配**才算数（正则里可能有我不认的写法） */
    try {
      var 试 = 编译正则(r.pattern, r.flags);
      if (试 && 试.test(造)) return 造;
    } catch (e) {}
  }
  /* 造不出来 —— 退回老例子（那几条是手上这几张卡常见的） */
  var 名 = String(r.name || '');
  if (/状态栏|状态/.test(名)) return '【状态】数值 2.5　｜　百分比 40%　｜　开关 false【/状态】';
  if (/思考|思维|thinking/i.test(名)) return '<thinking>先想想要不要答应</thinking>\n（正文）';
  /* 允许 ** ：这是**样例正文**，喂给正则测试框的 —— 它就是要模拟 markdown 让正则去转，
     不是给作者看的一句话。 */
  if (/低语|强调|斜体|粗体/.test(名)) return '他低声说：**别回头。**';
  return '（这条规则还没有例子）';
}

function 去正则斜杠(p) {
  var m = /^\/([\s\S]*)\/[a-z]*$/.exec(String(p));
  return m ? m[1] : String(p);
}

/* 顶层的 | 切成几支 —— 括号里的不算（那是个组，不是择一） */
function 择一分支(s) {
  var 出 = [], 深 = 0, 段 = '';
  for (var i = 0; i < s.length; i++) {
    var c = s[i];
    if (c === '\\') { 段 += c + (s[i + 1] || ''); i++; continue }
    if (c === '[') { var j = s.indexOf(']', i); 段 += s.slice(i, j + 1); i = j; continue }
    if (c === '(') 深++;
    if (c === ')') 深--;
    if (c === '|' && !深) { 出.push(段); 段 = ''; continue }
    段 += c;
  }
  出.push(段);
  return 出;
}

function 集里挑(集, 反) {
  if (/\\s/.test(集) && /\\S/.test(集)) return '示例内容';
  if (/\\d/.test(集) || /0-9/.test(集)) return '1';
  if (/\\w/.test(集) || /a-zA-Z/.test(集)) return 'a';
  var 候选 = [];
  for (var k = 0; k < 集.length; k++) {
    var c = 集[k];
    if (c === '\\' || '^]-'.indexOf(c) >= 0) continue;
    候选.push(c);
  }
  if (反) return 候选.indexOf('x') < 0 ? 'x' : 'y';
  return 候选[0] || 'x';
}

function 造样文(pattern, 组表, 深度) {
  组表 = 组表 || {};
  深度 = 深度 || 0;
  if (深度 > 6) return '';
  var p = 深度 ? pattern : 去正则斜杠(pattern);
  var 出 = [], 内容表 = [], i = 0, 组号 = 0;
  var 撤上 = function () { if (出.length) { 出.pop(); 内容表.pop() } };
  var 加 = function (s, 是内容) { 出.push(s); 内容表.push(!!是内容) };
  while (i < p.length) {
    var c = p[i];
    var 二 = p.slice(i, i + 2);
    /* ---- 量词。**懒惰版 `*?` 两个字符是一件事** ——
       当成两个量词会把前面那个字也撤掉（实测把 `>` 吃没了）。 */
    /* ============================================================
       **量词：内容留着，字面量才撤掉。**
       ------------------------------------------------------------
       `[\s\S]*?` 里那一段**是正文** —— 撤掉的话样文就成了
       `[宝可梦状态栏_始][宝可梦状态栏_末]`，正则照样匹配，
       但渲染出来是个空壳，作者什么都看不出来。

       而 `(?:\s*<status_profile…>)*` 这种**整组重复**要撤干净，
       不然样文里会多出一段不该有的标签。

       所以记住每个片段「是不是内容」。
       ============================================================ */
    if (二 === '*?' || 二 === '+?') { if (二[0] === '*' && !内容表[内容表.length - 1]) 撤上(); i += 2; continue }
    if (c === '?' && p[i + 1] === '?') { if (!内容表[内容表.length - 1]) 撤上(); i += 2; continue }
    if (c === '*' || c === '?') { if (!内容表[内容表.length - 1]) 撤上(); i++; continue }
    if (c === '+') { i++; continue }
    if (c === '{') { var j2 = p.indexOf('}', i); i = j2 < 0 ? i + 1 : j2 + 1; continue }
    /* ---- 转义 ---- */
    if (c === '\\') {
      var n = p[i + 1];
      i += 2;
      if (n >= '1' && n <= '9') { 加(组表[n] || '内容'); continue }
      if (n === 'd') { 加('1'); continue }
      if (n === 'w') { 加('a'); continue }
      if (n === 's') { 加(' '); continue }
      if (n === 'S') { 加('x'); continue }
      if (n === 'b' || n === 'B') { continue }
      if (n === 'n') { 加('\n'); continue }
      if (n === 't') { 加('\t'); continue }
      if (n === 'u') { i += 4; 加('字'); continue }
      if (n === 'x') { i += 2; 加('字'); continue }
      加(n); continue;
    }
    /* ---- 分组 ---- */
    if (c === '(') {
      var 深 = 1, j = i + 1;
      while (j < p.length && 深) {
        if (p[j] === '\\') { j += 2; continue }
        if (p[j] === '(') 深++; else if (p[j] === ')') 深--;
        j++;
      }
      var 里 = p.slice(i + 1, j - 1);
      i = j;
      if (/^\?[=!]/.test(里)) continue;             /* 前瞻：不产字符 */
      var 是捕获 = true;
      if (/^\?:/.test(里)) { 里 = 里.slice(3); 是捕获 = false }
      else if (/^\?<[^>]*>/.test(里)) { 里 = 里.replace(/^\?<[^>]*>/, ''); 是捕获 = false }
      /* **择一取第一支。** 别的支是作者写的备选写法，挑一个当例子就行。 */
      var 支 = 择一分支(里);
      var 值 = 造样文(支[0], 组表, 深度 + 1);
      if (是捕获) 组表[++组号] = 值;
      加(值, 值.length > 2 && /[\u4e00-\u9fa5]/.test(值));
      continue;
    }
    /* ---- 字符组 ---- */
    if (c === '[') {
      var j3 = p.indexOf(']', i + 1);
      if (j3 < 0) { 加(c); i++; continue }
      var 集 = p.slice(i + 1, j3);
      i = j3 + 1;
      var 反 = 集[0] === '^';
      if (反) 集 = 集.slice(1);
      加(集里挑(集, 反), /\\[sS]|\\[dD]|\\[wW]/.test(集));
      continue;
    }
    if (c === '.') { 加(深度 ? '内容' : '这是 AI 写的一段话', true); i++; continue }
    if (c === '^' || c === '$') { i++; continue }
    加(c);
    i++;
  }
  return 出.join('');
}

/* 给一条规则配一段样文。**先用卡里真有的文本**，造不出来再按正则推。 */
function 从正则造样文(r) {
  var 样 = '';
  try { 样 = 造样文(r.pattern) } catch (e) { 样 = '' }
  return 样;
}


/* ============================================================
   **别人卡里的 HTML，不许直接进我们这个页面。**
   ------------------------------------------------------------
   用户：「道渊这张卡，一切到试一下，就直接导致网页乱了」

   查出来是这样：道渊那 21 条正则里，**8 条的替换内容是一整段
   HTML + <style>** —— 最长的那条（MVU状态栏）有 657 KB，
   里面写着 `<html>` `<body>` `:root{}` `body{}` `position:fixed`、
   还有 `@import url(https://fonts.googleapis.com/…)`。

   而「试一下」为了让作者看到「玩家看到的样子」，
   把这坨东西**直接 innerHTML 进工作台的页面**：

     h += '<div class="cvrender">' + 果文 + '</div>'

   `<style>` 一旦进主文档就是**全局生效**的：
     · `:root{--bg-dark:#050406;…}` 把工作台自己的 CSS 变量顶掉
     · `body{margin:0;padding:10px 0}` 改整个页面的布局
     · `position:fixed` + 高 z-index 的元素浮在所有东西上面
   于是整个工作台就花了 —— 而作者什么都没做错。

   **这是我们的问题，不是卡的。** 那张卡在 ElecKoi 里是对的：
   那边整篇对话就是状态栏，全局样式正是它要的效果。
   搬到我们的界面里才变成污染。

   ---- 修法 ----
   把渲染结果关进 **iframe**（`srcdoc`）—— 一个独立的文档：
     · <style> 只在它自己里面生效，碰不到工作台
     · position:fixed 相对的是那个框，不是整个窗口
     · `@import` 也在它自己里面去加载
     · `sandbox` 不带 allow-scripts → 里面的 <script> 不执行
   ============================================================ */
const 沙笼底样式 = [
  'html,body{margin:0;padding:0;background:transparent}',
  'body{padding:10px 12px;font:13px/1.6 system-ui,"Microsoft YaHei",sans-serif;color:#dbe4ef}',
  'img{max-width:100%}',
  'a{color:#7fb2ff}',
  'table{border-collapse:collapse;max-width:100%}'
].join(String.fromCharCode(10)) + '\n'

/* 让它在那个框里看着和工作台是一套（字体、底色）。
   自带完整文档结构的（那些真的写了 <html> 的）就塞进它的 head。 */
function 包成文档(html) {
  var s = String(html == null ? '' : html)
  var 底 = '<style>' + 沙笼底样式 + '</style>'
  if (/<html[\s>]/i.test(s)) {
    if (/<head[^>]*>/i.test(s)) return s.replace(/<head([^>]*)>/i, '<head$1>' + 底)
    return 底 + s
  }
  return '<!DOCTYPE html><html><head><meta charset="utf-8">' + 底 +
    '</head><body>' + s + '</body></html>'
}

/* srcdoc 是**属性**，所以整段要按属性转义 —— esc() 正好把 & < > " ' 都转了。 */
/* 一块渲染结果 + 一句「它多大」。
   有些替换内容是真的大（道渊那条 657 KB）—— 提前说一句，
   不然作者看着这页卡几秒会以为坏了。 */
function 试一块(html, 标) {
  var n = String(html == null ? '' : html).length
  var 说 = n > 40000 ? '<div class="pnote" style="margin:6px 0">这一块 ' +
    Math.round(n / 1024) + ' KB，渲染要等一下。</div>' : ''
  return 说 + 沙笼(html, 标)
}

function 沙笼(html, 标) {
  /* **不要 scrolling="no"。** 高度是靠量 scrollHeight 自适应的 ——
     万一量不准（字体加载完变高、量的时候还没渲染完），
     写死 no 会把下面那段**直接藏掉**，作者看不到还以为卡坏了。
     留成默认：量准了没滚动条，量不准还能滚。 */
  return '<iframe class="cvframe" sandbox="allow-same-origin"' +
    ' title="' + esc(标 || '渲染结果') + '"' +
    ' srcdoc="' + esc(包成文档(html)) + '"></iframe>'
}

/* ============================================================
   **框子高度跟着内容走。**
   ------------------------------------------------------------
   iframe 默认 150px 高，里面几百 KB 的面板会被截掉 ——
   作者看到一半，以为卡坏了。渲染完量一次，load 之后再量一次
   （里面的图 / @import 字体加载完高度会变）。

   桩环境里没有 contentDocument，try 包住就行。
   ============================================================ */
function 框好高度() {
  var 们
  try { 们 = document.querySelectorAll('iframe.cvframe') } catch (e) { return }
  for (var i = 0; i < 们.length; i++) {
    (function (f) {
      var 量 = function () {
        try {
          var d = f.contentDocument
          if (!d || !d.documentElement) return
          var 高 = d.documentElement.scrollHeight || (d.body && d.body.scrollHeight) || 0
          if (!高) return
          f.style.height = Math.max(48, Math.min(2600, 高 + 8)) + 'px'
        } catch (e) {}
      }
      try { f.addEventListener('load', 量) } catch (e) {}
      量()
    })(们[i])
  }
}

/* 版本号：从 /api/state 拿（唯一来源是 package.json）。
   没拿到就不显示 —— 别写死一个，那又会变成「两处各说一个数」。 */
function 填版本(状态) {
  try {
    const el = document.getElementById('brand-ver')
    if (!el) return
    const v = (状态 && 状态.版本) || ''
    /* ============================================================
       **把「页面戳」也摆出来。**
       ------------------------------------------------------------
       用户报过「Ctrl+F5 没效果」—— 而排查的时候最想知道的就是：
       **他手上那份到底是新的还是旧的。**
       摆出来之后一眼就看得出来（也能直接念给我听）。

       戳就是服务端那个页面戳；自己那份的戳能从 script 的 ?v= 读出来。
       两个不一样时标红 —— 那就是「你手上这份旧了」。
       （正常情况下 index.html 末尾那段脚本会自己刷掉，看不到红的。）
       ============================================================ */
    const 我的 = (function () {
      const ss = document.getElementsByTagName('script')
      for (let i = 0; i < ss.length; i++) {
        const m = /\?v=(.+)$/.exec(ss[i].getAttribute('src') || '')
        if (m) return m[1]
      }
      return ''
    })()
    const 服务端 = (状态 && 状态.戳) || ''
    if (!v) { el.textContent = ''; return }
    el.textContent = 'v' + v + (我的 ? ' · ' + 我的 : '')
    el.title = '页面戳 ' + (我的 || '?') + (服务端 && 服务端 !== 我的 ? '（服务端已经是 ' + 服务端 + ' —— 手上这份旧了，刷新一下）' : '（最新）')
    el.style.color = (服务端 && 我的 && 服务端 !== 我的) ? 'var(--warn-c, #c0392b)' : ''
  } catch (e) {}
}

/* ============================================================
   **所有「更多」类下拉：选完自动收起（2026-10-18 用户反馈）**
   ------------------------------------------------------------
   用户原话：「这个下拉条，不应该是选择后，自动缩回吗？怎么会一直出现。
   第二个图的下拉条也一样。检查所有下拉条，是否都有这个问题。」
   原因：这些下拉是原生的 <details><summary>，浏览器只会「再点标题」才收 ——
   点里面的按钮执行完动作，它自己不会收，于是一直挂在页面上。
   做法：全局一个委托（收在 app.js 末尾加载，所有页都吃得到）：
     · 点 summary 本身 → 交给浏览器（开合）；
     · 点 details 里的 <button>/<a>（=动作）→ 动作照跑，然后把这个 details 收起；
     · 点页面别处 → 把所有「更多」型下拉收起（标题带 more / 文字是更多 / details 类含 drop）。
   ============================================================ */
function 收所有下拉(除) {
  var 们 = [];
  try { 们 = document.querySelectorAll('details[open]') } catch (e) { 们 = [] }
  for (var i = 0; i < (们 || []).length; i++) {
    var d = 们[i];
    if (!d || d === 除) continue;
    var 是下拉 = false;
    try {
      if (d.className && /(^|[\s_-])(drop|more)/i.test(String(d.className))) 是下拉 = true;
      var s = d.querySelector ? d.querySelector('summary') : null;
      if (!是下拉 && s) {
        var 字 = String(s.className || '') + ' ' + String(s.textContent || '');
        if (/more|[下]拉|更多/.test(字)) 是下拉 = true;
      }
    } catch (e) {}
    if (是下拉) { try { d.open = false } catch (e) {} }
  }
}
/**
 * 这个 `<details>` 是「下拉小菜单」还是「一整段」？
 *
 * **必须分清**（2026-10-31 · 作者实测：「点一下用推荐，再点取消，又折叠了」）：
 * 下面那个全局 click 监听会「在 details 里点了按钮 → 把这个 details 收起来」——
 * 本意是「点完菜单项把下拉收掉」，可它**无差别命中了大段折叠**（`.bp-sec`）：
 * 作者在「基础属性」里点「用推荐」，0ms 后那一段自己合上了，他还以为是自己点错了。
 * 所以收起只对**下拉**生效：类名带 drop / more，或者标题写着「更多 / 下拉」。
 * 大段（`.bp-sec` / `.bp-sec-in`）一个都不收 —— 那是正在填的表。
 */
function 是下拉类(d) {
  try {
    if (!d || !d.className) return false;
    var 类 = String(d.className);
    if (/(^|[\s_-])(drop|more)/i.test(类)) return true;
    if (/(^|\s)bp-sec(-in)?(\s|$)/.test(类)) return false;   /* 大段：永远不收 */
    var s = d.querySelector ? d.querySelector('summary') : null;
    if (s) {
      var 字 = String(s.className || '') + ' ' + String(s.textContent || '');
      if (/more|[下]拉|更多/.test(字)) return true;
    }
  } catch (e) {}
  return false;
}


try {
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    if (t.closest('summary')) return;   /* 点标题 = 开合，交给浏览器 */
    var 钮 = t.closest('button') || t.closest('a');
    var 在details = t.closest('details');
    if (在details && 钮) {
      /* 动作先照常跑（别的监听器），这里兜后收起来 —— **只收下拉，不收大段**（见 `是下拉类`） */
      if (是下拉类(在details)) {
      /* 动作先照常跑（别的监听器），这里兜后收起来 */
        setTimeout(function () { try { 在details.open = false } catch (e) {} }, 0);
      }
      return;
    }
    if (!在details) setTimeout(function () { 收所有下拉(null) }, 0);
  }, false);
} catch (e) {}

/* ============================================================
   每轮上下文预算面板（设定库 / 卡片展示 共用这一份）
   ------------------------------------------------------------
   用户要的是：设定库头顶那块「每轮 token 消耗 / 读取估算」
   在卡片展示页顶部也有一份，数字随卡实时更新，样式沿用暖色卡片。

   **只写一个渲染函数**：两页都调它，计算全在 engine.js 的
   上下文预算报表() 里。复制一份算法迟早会漂开 —— 这个项目里
   漂开过很多次（见 LESSONS.md）。

   这张卡**只提醒、不拦**：超了只画黄 / 红，不给任何按钮加
   disabled，也不挡保存 / 导出。作者要发卡、要备份都照样能走。
   ============================================================ */
function 画上下文预算卡片() {
  var 开 = !(typeof STATE !== 'undefined' && STATE && STATE.预算告诫 === false)
  var rows = null
  try {
    if (typeof simulate === 'function') rows = simulate(STATE.previewText || '', STATE.perspective || 'narrator')
  } catch (e) { rows = null }
  var 报表 = 上下文预算报表(typeof CARD !== 'undefined' ? CARD.entries : [], { rows: rows })
  var 告 = 上下文告诫(报表)
  var 级 = 告.级 || 'ok'
  var 窗口K = Math.round(报表.窗口 / 1000)
  var 千分 = function (n) { return Number(n || 0).toLocaleString() }
  var 百分比 = Number(报表.占窗口百分比 || 0)
  var 级话 = { red: '偏重（红）', yellow: '偏多（黄）', ok: '建议范围内' }[级] || '建议范围内'

  /* 关掉提醒之后，连黄 / 红边框也收起来 —— 只剩数字，不拿颜色催人。 */
  var h = '<div class="pcard budget' +
    (开 && 级 === 'red' ? ' warn-red' : (开 && 级 === 'yellow' ? ' warn-yellow' : '')) + '"' +
    ' data-budget-panel="1"' +
    ' data-budget-tokens="' + 报表.每轮token + '"' +
    ' data-budget-pct="' + 百分比.toFixed(2) + '"' +
    ' data-budget-always="' + 报表.常驻.条数 + '"' +
    ' data-budget-hits="' + (报表.实际 ? 报表.实际.条数 : '') + '"' +
    ' data-budget-level="' + 级 + '"' +
    ' data-budget-muted="' + (开 ? '0' : '1') + '"' +
    ' data-budget-block="0">';

  h += '<div class="pcard-title budget-title">每轮注意力 · 上下文预算' +
    '<span class="pcard-sub">按 ' + 窗口K + 'K 模型窗口估 · 随卡实时重算</span>' +
    qtip('budget-about', '这些数字是怎么算的',
      '<b>每轮常驻：</b>标了「提示词常驻」的条目，正文每轮都进缓存设定区，' +
      '还要在必读清单里占一行。这两份都算进来。<br><br>' +
      '<b>关键词命中上限：</b>关键词条目平时不出现，命中一条才注入一条正文。' +
      '这里按「最多命中 ' + 每轮命中建议上限 + ' 条」估，取正文最长的 ' + 每轮命中建议上限 + ' 条 —— ' +
      '这是最坏情况，不是把全部关键词都算成每轮都付。' +
      '「本轮实际命中」按「设定库」页那句测试台词算（没写就只算常驻）。<br><br>' +
      '<b>按需：</b>不命中就不占上下文，只有 AI 主动来翻时才花 token。<br><br>' +
      '<b>EJS：</b>模板每轮会跑；但「引用设定」只是给 getwi 读的数据，不直接注入，' +
      '所以单列出来、不算进每轮。<br><br>' +
      '<b>窗口：</b>按 ' + 窗口K + 'K token 估。建议线 8,000~12,000 对应它的 5~10%。' +
      '这只是估算，不拦保存 / 导出。') +
    (开 ? '<button class="rbtn tiny ghost budget-mute" data-budget-mute="1"' +
      ' title="关掉黄 / 红提醒（数字照算，随时能再打开）。不会影响保存 / 导出。">不再提示</button>' : '') +
    '</div>';

  h += '<div class="budget-stats">';
  h += '<div class="budget-stat"><b>' + 报表.常驻.条数 + '</b><span>每轮常驻</span>' +
    '<em>' + 千分(报表.常驻.字符) + ' 字 · ≈' + 千分(报表.常驻.token) + ' token</em></div>';
  h += '<div class="budget-stat"><b>' + 报表.关键词.条数 + '</b><span>关键词条目</span>' +
    '<em>命中上限 ≈' + 千分(报表.关键词.上限token) + ' token（最多 ' + 报表.关键词.命中上限条数 + ' 条）</em>' +
    '<em>' + (报表.实际 ? ('本轮实际命中 ' + 报表.实际.条数 + ' 条') : '本轮实际命中按测试句算') + '</em></div>';
  h += '<div class="budget-stat"><b>' + 报表.按需.条数 + '</b><span>按需条目</span>' +
    '<em>共 ' + 千分(报表.按需.字符) + ' 字 · 不命中不占</em></div>';
  h += '<div class="budget-stat"><b>' + 报表.EJS.条数 + '</b><span>EJS 条数</span>' +
    '<em>控制器 ' + 报表.EJS.控制器 + ' 条 · 引用 ' + 报表.EJS.引用 + ' 条</em></div>';
  h += '<div class="budget-stat total"><b>≈' + 千分(报表.每轮token) + '</b><span>合计每轮</span>' +
    '<em>占模型窗口 ' + 百分比.toFixed(1) + '%</em></div>';
  h += '</div>';

  if (开) {
    h += '<div class="budget-advice ' + 级 + '" data-budget-advice="1">';
    h += '<div class="budget-advice-h"><b>' + 级话 + '</b>' +
      '<span>常驻条目每轮都占用上下文，越多越容易让模型忘事；' +
      '建议把大部分设成 <b>keyword</b> / <b>ondemand</b>。</span></div>';
    h += '<ul>';
    告.项.forEach(function (x) {
      h += '<li class="' + x.级 + '">' + esc(x.题) + (x.话 ? ' —— ' + esc(x.话) : '') + '</li>';
    });
    h += '</ul>';
    h += '<div class="budget-limits">建议上限：常驻 ≤ ' + 常驻建议上限 + ' 条 · ' +
      '每轮实际命中 ≤ ' + 每轮命中建议上限 + ' 条 · ' +
      '每轮注入 ≤ ' + 千分(每轮TOKEN建议低) + '~' + 千分(每轮TOKEN建议高) +
      ' token（模型窗口的 5~10%）· <b>只提醒，不拦保存 / 导出</b></div>';
    h += '</div>';
  } else {
    h += '<div class="budget-muted" data-budget-muted="1">' +
      '<span>每轮注意力提醒已关 —— 数字照算，只是不再显示黄 / 红提醒。</span>' +
      '<button class="rbtn tiny ghost" data-budget-mute="0">恢复提醒</button></div>';
  }

  h += '</div>';
  return h;
}

/* 「不再提示 / 恢复提醒」—— 偏好走和主题 / 页面状态同一套 localStorage
   （store.js 的 prefsSnapshot：STATE.预算告诫 在 PREF_STATE 里）。
   **不改卡、不写工程** —— 它只是「你怎么看」。 */
try {
  document.addEventListener('click', function (ev) {
    var t = ev && ev.target
    var b = t && t.closest ? t.closest('[data-budget-mute]') : null
    if (!b) return
    var 关 = b.getAttribute('data-budget-mute') === '1'
    if (typeof STATE !== 'undefined' && STATE) STATE.预算告诫 = !关
    try { if (typeof prefsSave === 'function') prefsSave() } catch (e) {}
    try { if (typeof render === 'function') render() } catch (e) {}
  })
} catch (e) {}

function renderPreview() {
  if (STATE.mode !== 'preview') return;
  var el = document.getElementById('preview');
  if (!el) return;
  var h = '';

  /* 口二（2026-10-26）：整张卡预览页也要能出卡。
     和制卡页左栏那颗（#ch-export）同一个实现 —— 点下去转调 GAL套件.导出交付包，
     **不在这里另写一套下载逻辑**：一套逻辑两处入口才是两个口。 */
  h += '<div class="phead"><h2>试玩与交付</h2>' +
    '<span class="pcard-sub">先看卡封面，再选交付方式：导出图片卡发给玩家，或一键导入 ElecKoi 自己试玩。</span></div>';

  /* 交付页先放封面与下载入口。上下文预算的完整说明保留在此。 */
  h += '<details class="maker-delivery-budget"' + (el.querySelector('.maker-delivery-budget')?.open ? ' open' : '') +
    '><summary>查看每轮上下文预算</summary>' + 画上下文预算卡片() + '</details>';

  /* ============================================================
     外面套一张大卡
     ------------------------------------------------------------
     用户：「试一下里面，哪些分块的区域，最好用一个大的类似于卡的方框
     全部包裹。」

     原来这一页的四个板块就是四段标题加内容，浮在背景上 ——
     看着零散。现在外面一张大卡把它们全部框住，每个板块自己
     变成里面的一张子卡（标题条用和别处一样的 --bg-step / --step-line，
     所以整站看起来是一套）。
     ============================================================ */
  h += '<div class="trywrap">';

  /* ---------- ① 封面 ---------- */
  h += '<div class="cvsec"><div class="cvsec-h">① 卡封面<span>玩家在 ElecKoi 角色列表里看到的封面和名字 · 点封面图可更换</span></div>';
  h += '<div class="cvcard">';
  var 头像 = CARDINFO.portrait || '';
  /* ============================================================
     头像要能点着换
     ------------------------------------------------------------
     用户：「试一下的页面，封面头像没办法点击更换图片。」
     —— 它原来就只是一张展示图，没有 id 也没有事件。
     现在和左栏那个一样：点一下 → 选图 → 调整 → 换掉。
     ============================================================ */
  h += '<div class="cvpic' + (头像 ? '' : ' none') + '" id="cv-pick" ' +
    'title="点一下换卡的主图　·　和左栏那个是同一张">' + (头像
    ? '<img src="' + esc(头像) + '" alt="头像" onerror="this.style.display=\'none\';this.parentNode.classList.add(\'none\')">'
    : '') + '</div>';
  h += '<div class="cvmeta">';
  h += '<div class="cvname">' + esc(CARDINFO.name || CARD.name || '（没写卡名）') + '</div>';
  h += '<div class="cvsub">' + (CARDINFO.note
    ? esc(CARDINFO.note)
    : '<span class="cvmiss">没写一句话简介 —— 玩家在列表里只看得到名字</span>') + '</div>';
  h += '<div class="cvrow"><span>设定 ' + CARD.entries.length + ' 条</span>' +
    '<span>开场白 ' + (OPENINGS.items || []).length + ' 段</span>' +
    '<span>变量 ' + (VARS.variables || []).length + ' 个</span>' +
    '<span>正则 ' + (REGEX_RULES || []).length + ' 条</span></div>';
  if (CARDINFO.image_prompt) {
    h += '<div class="cvprompt"><b>立绘提示词</b>' + esc(CARDINFO.image_prompt) + '</div>';
  }
  h += '</div></div>';
  h += '</div>';
  h += 交付选择.画();

  /* ---------- ② 开场白 ---------- */
  /* ============================================================
     **开场白要能一条条看。**
     ------------------------------------------------------------
     用户：「试一下里面……开场白等渲染出来的效果为什么没显示？」
     「开场白怎么切换？」

     原来是 `(OPENINGS.items || [])[0]` —— **只显示第一段**。
     卡里 10 段开场，另外 9 段在这页上一个字都看不到。

     现在：上面一排按钮，点哪段看哪段。
     ============================================================ */
  var 段们 = (OPENINGS.items || []);
  var 选段 = Math.max(0, Math.min(Number(试开场第几段) || 0, 段们.length - 1));
  var 开场 = 段们[选段];
  h += '<div class="cvsec"><div class="cvsec-h">② 开场白<span>玩家点开始之后看到的第一段 · 一共 ' + 段们.length + ' 段，点标题换</span></div>';
  if (段们.length > 1) {
    /* ============================================================
       **开场白那一排按钮，原来一条样式都没有。**
       ------------------------------------------------------------
       用户：「试一下里面的开场白下面，默认开场，备用开场等的那几个栏，
              的 ui 设计优化一下，太丑了。」

       查下来是 CSS 里根本没有 .cvopick / .cvchip ——
       用的是浏览器默认的灰按钮，十个挤成一坨还会换行。

       现在做成一条**能横滑的卡片**：序号 + 标题 + 字数，
       当前看的那个高亮，默认那条挂个角标（两个不是一回事 ——
       你可能正看着第 7 段，但默认还是第 1 段）。
       ============================================================ */
    h += '<div class="cvopick">' + 段们.map(function (o, k) {
      var 题 = String(o.title || '').trim() || ('第 ' + (k + 1) + ' 段');
      var 是默认 = (OPENINGS.defaultId && o.id === OPENINGS.defaultId) || (!OPENINGS.defaultId && k === 0);
      var 字 = String(o.content || '').length;
      return '<button class="cvchip' + (k === 选段 ? ' on' : '') + (是默认 ? ' def' : '') +
        '" data-cvopen="' + k + '"' +
        ' title="' + esc(题) + (是默认 ? '（默认）' : '') + '　' + 字 + ' 字">' +
        '<b class="cvchip-n">' + (k + 1) + '</b>' +
        '<span class="cvchip-t">' + esc(题.slice(0, 16)) + '</span>' +
        (是默认 ? '<i class="cvchip-d">默认</i>' : '') +
        '<em class="cvchip-c">' + 字 + ' 字</em></button>';
    }).join('') + '</div>';
  }
  if (!开场) {
    h += '<div class="cvmiss">还没有开场白 —— 玩家进去会看到一句空的。去「开场白」页写一段。</div>';
  } else {
    h += '<div class="cvchat"><div class="cvbubble">' +
      esc(开场.content || '（这段是空的）').replace(/\n/g, '<br>') + '</div></div>';
    h += '<div class="cvnote">这一段会原样塞进第一轮。里面<b>写死的数值</b>AI 会照着抄 —— ' +
      '能算的就别写死，交给状态栏。</div>';
  }
  h += '</div>';

  /* ============================================================
     ③ 最终效果（galgame）：单舞台合成，只读
     ------------------------------------------------------------
     用户：「卡片展示页改用最终做成的卡的样子 —— 四件套别各占一块，
     按前端页那套百分比坐标叠到同一个 16:9 舞台上。」

     做法：**直接复用美化页那套渲染器**（GAL套件.画最终效果）——
     同一份舞台、同一份百分比坐标（导出前端页的 assets/布局.json 也用这套），
     面板内容由 GAL套件.画预览们() 用假变量只读灌进 iframe。

     只读怎么保证：编辑件（标题条 = 拖拽把手 / 右下角缩放手柄 / 舞台高度拉条 /
     UI 缩放 / 重置布局）全部 display:none —— 不可见 = 点不到也不会 tab 到；
     galgame套件 的 document 级拖拽/点击监听只认这些元素的属性，所以这里
     拖不动、点不动、不写套装库（真机验收会逐条验）。

     普通卡（是GAL卡() 为假）**整节不出现**；下面 ④状态栏 / ⑤正则 仍是逐块检查，一字不动。
     ============================================================ */
  /* 小节编号往后顺延：galgame 多了「③ 最终效果」，普通卡不加（仍是 ③状态栏 / ④正则） */
  var 编号们 = ['①', '②', '③', '④', '⑤', '⑥'];
  var 下个号 = 2;   /* 编号们 的下标：③ = 2 */
  var 画了合成舞台 = false;
  if (typeof 是GAL卡 === 'function' && 是GAL卡() &&
      typeof GAL套件 !== 'undefined' && GAL套件 && typeof GAL套件.画最终效果 === 'function') {
    var 已套们 = [];
    try {
      已套们 = (GAL套件.面板们 ? GAL套件.面板们() : []).filter(function (p) {
        try { return GAL套件.已套用(p) && p.类型 !== 'frontpage' } catch (e) { return false }
      });
    } catch (e) { 已套们 = []; }
    h += '<div class="cvsec" data-cv-final="1"><div class="cvsec-h">' + 编号们[下个号] + ' 最终效果<b class="cvfinal-ro" title="这一块只读：布局去美化页调">只读预览</b>' +
      '<span>HUD / 选择 / 场景 / 立绘 / 对话框按前端页那套百分比坐标叠在同一个 16:9 舞台上 —— 玩家在卡里看到的样子</span></div>';
    /* HUD 的条 / 阶段名要从生成物 prototype/数值常量.json 算 —— 预览页可能没先去过美化页，
       这里补一次只读载入；读到了回来自动重画这一页（读不到就保持提示，不自动重试）。 */
    var 数值好了 = true;
    try {
      if (GAL套件.数 && !GAL套件.数()) {
        数值好了 = false;
        if (GAL套件.载入) GAL套件.载入(function () { try { if (STATE.mode === 'preview') renderPreview() } catch (e) {} });
      }
    } catch (e) { 数值好了 = true; }
    if (!已套们.length) {
      h += '<div class="cvmiss">这张卡还没套用任何 galgame 面板。去「美化 → galgame 套装 → 一键套用」把状态栏 / 选择 / 场景套进卡，这里就会合成玩家看到的样子（对话框与立绘是玩家侧固定两块，套用任意一块面板后也会一起出现在舞台上）。</div>';
    } else if (!数值好了) {
      h += '<div class="cvmiss">正在读数值生成物（prototype/数值常量.json）—— HUD 的条与阶段名要用它，读出来这块会自动出现。</div>';
    } else {
      var 舞台HTML = '', 舞台错 = '';
      try { 舞台HTML = String(GAL套件.画最终效果(已套们) || '') } catch (e) { 舞台错 = String((e && e.message) || e) }
      if (舞台HTML) {
        h += '<div class="cvfinal" data-cvfinal="1">' + 舞台HTML + '</div>';
        画了合成舞台 = true;
      } else {
        h += '<div class="cvbad">合成舞台这次没画出来' + (舞台错 ? '（' + esc(舞台错) + '）' : '') +
          ' —— 去「美化 → galgame 套装」的「最终效果」看看那块能不能画。</div>';
      }
    }
    h += '<div class="cvfinal-h">只读预览 · 去「美化 → galgame 套装 → 最终效果」调整布局与 UI 缩放；这里的坐标和导出前端页用的是同一套百分比。</div>';
    h += '</div>';
    下个号++;
  }

  /* ---------- ④ 状态栏 ---------- */
  h += '<div class="cvsec"><div class="cvsec-h">' + 编号们[下个号] + ' 状态栏<span>真的跑一遍 EJS，再过一遍正则 —— 这才是玩家看到的</span></div>';
  下个号++;
  var 控 = 控制器条目();
  if (!控) {
    /* ============================================================
       **没有 EJS 控制器 ≠ 没有状态栏。**
       ------------------------------------------------------------
       用户：「状态栏……渲染出来的效果为什么没显示？」

       这一节原来只认一种机制：**EJS 控制器**。而这界面上还有另一种，
       而且更常见 —— **纯文本条目 + 一条把它渲染成 HTML 的正则**：

         正文里写  [宝可梦状态栏_始] … [宝可梦状态栏_末]
         一条正则把这段换成一整个 HTML 状态栏

       宝可梦那张卡就是这条路的（7 条正则里 4 条是 HTML 渲染型），
       于是整节只有一句「没有动态控制器」—— **看着像什么都没做**。

       现在：没 EJS 就去找那条正则，拿它的样文真跑一遍给人看。
       ============================================================ */
    /* **看替换内容，不看名字。**
       原来按名字匹 /状态|status|坛|手机|dex/ —— 而「去除变量更新」
       的查找式里有 `status_description`，名字里也有「状态」，
       于是它被当成了状态栏，渲染出来当然是空的。

       真正要的是**把一小段标记换成一整块 HTML** 的那种 ——
       替换内容长，才可能是块面板。 */
    var 渲染条 = (REGEX_RULES || []).filter(function (r) {
      var 换 = String(r.replacement == null ? '' : r.replacement);
      /* 空替换 = 删除型（拿去隐藏东西的），不是渲染型 */
      return 换.length > 400 && /<html|<!DOCTYPE|<div|<style/i.test(换);
    }).sort(function (a, b) {
      return String(b.replacement || '').length - String(a.replacement || '').length;
    })[0];
    if (渲染条) {
      var 样文 = 样例文本(渲染条);
      var re2 = 编译正则(渲染条.pattern, 渲染条.flags);
      var 果文 = 样文, 坏没 = '';
      /* 同上：编译不出来要说 —— `replace(null,...)` 不抛错，
         而是拿字符串 "null" 去找，静默不变。 */
      if (!re2) 坏没 = '这条正则编译不出来 —— 括号、方括号或转义没配对，或者写法这个环境不认'
      else try { 果文 = 样文.replace(re2, 渲染条.replacement) } catch (e) { 坏没 = String(e.message) }
      h += '<div class="cvstep"><b>这张卡的状态栏不走 EJS，走「正文 + 正则」</b>' +
        '<div class="pnote" style="margin:6px 0">条目正文里写一段标记，' +
        '下面这条正则把那段标记换成整个 HTML 面板。</div>' +
        '<div class="cvrule-h" style="margin-top:8px">' + esc(渲染条.name) +
        '<span class="cvrule-t">' + esc(String(渲染条.pattern || '').slice(0, 60)) + '</span></div></div>';
      h += '<div class="cvstep"><b>1 · AI 写的</b><pre class="cvpre">' + esc(样文) + '</pre></div>';
      if (坏没) h += '<div class="cvbad">正则跑不起来：' + esc(坏没) + '</div>';
      else h += '<div class="cvstep"><b>2 · 玩家看到的</b>' + 试一块(果文, 渲染条.name) + '</div>';
      if (果文 === 样文) {
        h += '<div class="cvbad"><b>⚠ 这条正则没命中。</b>查找式和样文对不上 —— ' +
          '玩家那边同样不会渲染，只会看到一串方括号标记。</div>';
      }
    } else {
      h += '<div class="cvmiss">没有动态控制器，也没有能渲染面板的正则。' +
        '想要「每轮显示一个状态栏」，两条路选一条：' +
        '<br>· 建一条内容类型是「动态控制器」的条目，正文里写 &lt;% %&gt; 读变量；' +
        '<br>· 或者正文里写一段标记，再加一条正则把它渲染成 HTML。</div>';
    }
    /* ---- 有 EJS 控制器：老那条路 ---- */
  } else {
    var 跑 = 跑EJS(控.body || '');
    h += '<div class="cvstep"><b>1 · 控制器的正文</b><pre class="cvpre">' + esc(控.body || '') + '</pre></div>';
    if (!跑.用了EJS) {
      h += '<div class="cvbad">这条正文里<b>没有 &lt;% %&gt; 标记</b>，但它的内容类型被标成了「动态控制器」。' +
        '<br>ElecKoi 把标记当渲染开关 —— 没有标记就是一段普通文字，<b>不会每轮重算</b>。' +
        '<br>如果你本来就想让它每轮都在，把内容类型改成「纯文本」、触发方式设成「每轮都在 AI 眼前」；' +
        '如果你想要一个状态栏，就在正文里写 &lt;% %&gt; 读变量。</div>';
    } else if (!跑.ok) {
      h += '<div class="cvbad">跑不起来：<b>' + esc(跑.错) + '</b></div>';
    } else if (跑.正在跑) {
      /* 第一次问的时候还没跑完（getwi 是 async 的）——
         数据都是本地的，微任务跑完会自己重绘，看不到这一步。 */
      h += '<div class="cvstep"><b>2 · 跑出来是这样</b><pre class="cvpre">（正在渲染…）</pre></div>';
    } else {
      h += '<div class="cvstep"><b>2 · 跑出来是这样</b><pre class="cvpre">' + esc(跑.文本) + '</pre></div>';
      var 过 = 过正则(跑.文本, 'AiOutput');
      var 中 = 过.步.filter(function (x) { return x.命中 });
      h += '<div class="cvstep"><b>3 · 过完正则</b>' +
        (中.length ? '（命中：' + 中.map(function (x) { return esc(x.名) }).join('、') + '）'
                   : '<span class="cvmiss">没有正则命中它 —— 玩家会看到上面那段原文</span>') +
        '<pre class="cvpre">' + esc(过.文本) + '</pre></div>';
      h += '<div class="cvstep"><b>4 · 玩家看到的</b>' + 沙笼(过.文本, '过完正则之后') + '</div>';
    }
    /* ============================================================
       **卡里现在就出过这个 bug，而且是真影响玩家的那个。**
       ------------------------------------------------------------
       「灯塔状态栏」的正文里写着 <%%> 读潮位/灯油/门的锁，
       但它的内容类型是「纯文本」。ElecKoi 把 <%%> 当渲染开关 ——
       不是 EJS 就当一段普通文字，**代码从来没执行过**。

       玩家的实际感受：状态栏里的数字一直是开场白里写死的 2.5，
       潮位变了它也不会动。作者只会觉得「怎么不生效」。

       这一块是唯一能当场看见它的地方，所以警告要写足。
       ============================================================ */
    if (String(控.body || '').indexOf('<%') >= 0 && contentModeOf(控) !== 'ejs') {
      h += '<div class="cvbad"><b>⚠ 这条不会被执行。</b>' +
        '它的正文里有 &lt;% %&gt;，但内容类型是「' +
        esc(({ plain_text: '纯文本', ejs: 'EJS' })[contentModeOf(控)] || contentModeOf(控)) +
        '」——ElecKoi 把 &lt;% %&gt; 当渲染开关，不是 EJS 就只是一段普通文字。' +
        '<br>结果：<b>下面 2 那一栏的数字是假的</b>，玩家看到的永远是你写死的那个初始值。' +
        '<br>修法：去「动态条目」页点<b>「按模板自动修正角色」</b>，它会照正文把类型改对。</div>';
    }
  }
  h += '</div>';

  /* ---------- ⑤ 正则 ---------- */
  h += '<div class="cvsec"><div class="cvsec-h">' + 编号们[下个号] + ' 正则<span>每条规则拿一段样文过一遍 —— 看进什么、出什么</span></div>';
  if (!(REGEX_RULES || []).length) {
    h += '<div class="cvmiss">还没有正则规则。去「正则」页看看预设。</div>';
  } else {
    REGEX_RULES.forEach(function (r) {
      var 样 = 样例文本(r);
      var 出 = 样, 错 = '';
      /* ============================================================
         **编译不出来要报出来，别拿永不匹配的正则兜底。**
         ------------------------------------------------------------
         原来写的是 `编译正则(...) || /(?!)/` —— 兜底那个正则永远不匹配，
         于是这一条显示的就是**原文**，跟「正则没命中」长得一模一样。
         作者看到的是「我的正则该生效啊」，其实那条压根编译不出来。

         （我是改「试一下」的注入问题时撞见的：自己写了个 `(?s).+`
           当夹具，这个环境不支持那个内联修饰符 → 编译返回 null →
           界面上却是「没命中」。全程没有一个字提示。）
         ============================================================ */
      var 正 = 编译正则(r.pattern, r.flags);
      if (!正) {
        错 = '这条正则编译不出来 —— 括号、方括号或转义没配对，或者用了这个环境不认的写法（比如 (?s)）';
      } else {
        try { 出 = 样.replace(正, r.replacement == null ? '' : r.replacement) }
        catch (err) { 错 = String(err.message) }
      }
      h += '<div class="cvrule"><div class="cvrule-h">' + esc(r.name) +
        '<span class="cvrule-t">作用于 ' + esc(((r.targets || []).join(' / ')) || '未指定') + '</span></div>';
      if (错) { h += '<div class="cvbad">正则写错了：' + esc(错) + '</div></div>'; return }
      h += '<div class="cvrule-body"><div class="cvsampl"><b>AI 写的</b><pre>' + esc(样) + '</pre></div>' +
        '<div class="cvarrow">→</div>' +
        '<div class="cvsampl out"><b>玩家看到的</b>' + 沙笼(出, r.name) + '</div></div>';
      h += '</div>';
    });
  }
  h += '</div>';

  h += '</div>';   /* 关掉 trywrap */

  h += '<section data-delivery-checks="1" aria-label="交付前检查"><h3>交付前检查</h3>';
  try { if (typeof 玩家侧 !== 'undefined') h += 玩家侧.画分区(); }
  catch (e) { h += '<p class="cvbad">配置概览暂不可用：' + esc(e.message || e) + '</p>'; }
  try { if (typeof 出卡自检 !== 'undefined') h += 出卡自检.HTML(); }
  catch (e) { h += '<p class="cvbad">素材检查暂不可用：' + esc(e.message || e) + '</p>'; }
  try { if (typeof 格式体检HTML === 'function') h += 格式体检HTML(); }
  catch (e) { h += '<p class="cvbad">格式检查暂不可用：' + esc(e.message || e) + '</p>'; }
  h += '</section>';
  el.innerHTML = h;
  交付选择.同步宿主(true);
  /* 合成舞台里的 iframe 是「最终效果」那套渲染器生成的 —— 用它的只读灌法
     （假变量）把每块面板画进去。同一次还会刷美化页残留的 iframe（无害）。 */
  if (画了合成舞台) {
    try { if (GAL套件 && typeof GAL套件.画预览们 === 'function') GAL套件.画预览们() } catch (e) {}
  }
  /* 渲染完把每个沙笼的高度量一遍（里面的图 / 字体加载完还会再量一次）。 */
  框好高度();
}


/* ============================================================
   参数页删了
   ------------------------------------------------------------
   这一页全部是「拖滑块改数字」—— 而那些数字（地板、半衰期、
   四档阈值、抢注意力权重）**在卡里一个都不存在**。
   它们只喂工作室自己那套 P 值推演，运行时不算数。

   原来我把 70 行滑块封成灰的、写了一整页解释为什么用不了。
   用户后来的要求是「没用了的东西全都删掉」——
   那就删干净，不留一层灰壳。

   真正决定 AI 行为的那几样（触发 / 关键词 / 别名 / 读取策略）
   都在制卡页上，一条一条跟着条目走。
   ============================================================ */

/* ============================================================
   流程页 · 新手教程
   ------------------------------------------------------------
   用户的要求：「新手教程也要重新更改，变得更加简单明了。」

   这一页原来很挤：八步（其中两步是假的）+ 三条铁律，
   正文 992 字，一屏根本看不完。

   现在这样分：

     ① 三步            主内容，每步三句
     ② 三步走完就能玩了   加分项，四项，一行一个
     ③ 最容易犯的三个错      只留真的会出事的

   **不再重复：** 别名那条既在步骤里、又在铁律里，删掉铁律里的。
   ============================================================ */
function renderGuide() {
  if (STATE.mode !== 'guide') return;
  var steps = workflowSteps();
  var done = steps.filter(function (s) { return s.done; }).length;

  /* ============================================================
     **步数从 guide.js 算，不许写死。**
     ------------------------------------------------------------
     教程原来是五步、页头写死「五步做出一张能玩的卡」；2026-10-17 改成
     三步（贴故事 → 勾 galgame → 生成 → 导出）。页头要是还写五步，
     页面自己就自相矛盾了 —— 而且没有任何东西会发现。
     现在步数词、目标分钟全取自 guide.js：改教程只改那一处。
     （tests/20-graph.js 与 tests/60-guide.js 都盯着这条。）
     ============================================================ */
  var 步词 = (typeof 步数词 === 'function') ? 步数词() : (steps.length + '步');
  var 目标分 = (typeof 教程目标分钟 === 'function') ? 教程目标分钟() : 0;
  var h = '<div class="phead">新手教程' +
    '<span class="pcard-sub">' + 步词 + '做出一张能玩的卡' +
    (目标分 ? '（目标 ' + 目标分 + ' 分钟）' : '') +
    '　·　做完会自动打勾（' + done + ' / ' + steps.length + '）</span></div>';

  /* 跳过 / 已跳过 —— 常驻入口就在这一条里（guide.js 的 教程跳过条）。
     跳过了也留入口：顶栏「新手教程」，加这条上的「重新看一遍」。 */
  if (typeof 教程跳过条 === 'function') h += 教程跳过条();

  /* ---------- 三步 ---------- */
  /* 每步的「一个提醒」收进那一格的右上角 ——
     它有用，但不是每次都要读。留在正文里四段加起来 92px。 */
  steps.forEach(function (s) {
    h += '<div class="wstep' + (s.done ? ' done' : '') + '">' +
      qtip('step-' + s.n, '这一步要注意', s.tip) +
      '<div class="wmark">' + (s.done ? '✓' : s.n) + '</div><div class="wbody">';
    h += '<div class="wtitle">' + s.title + '<span class="wsub">' + s.sub + '</span></div>';
    if (!s.done && s.todo) h += '<div class="wtodo">' + s.todo + '</div>';
    h += '<div class="wdetail">' + s.detail + '</div>';
    h += '</div></div>';
  });

/* ============================================================
   加分项 —— **要排在「想再深入一点」前面**
   ------------------------------------------------------------
   用户：「五步走完，卡就能玩了，这个板块要放在想再深入一点的
          板块前面。」

   它原来在整页最底下（五节教程之后）—— 可它讲的是「五步之后还能
   做什么」，正是「想再深入一点」的入口。放教程后面，顺序就倒过来了。

   形式：**一行一个的清单，不用方框。**
   原来四条各是一个 .iron 方框，加起来 484px —— 比上面全部五步加起来
   还高，教程的重点被结尾盖住了。清单一眼扫得完，
   而且「什么情况 → 去哪儿」的结构更清楚。
   ============================================================ */
  h += '<div class="pcard" style="margin-top:16px;margin-bottom:22px"><div class="pcard-title">' + 步词 + '走完，卡就能玩了' +
    '<span class="pcard-sub">下面这些是加分项，不做也行</span></div>';
  h += '<ul class="gnext">';
  h += '<li><span class="gcase">有东西会变（血量、好感度、门锁没锁）</span>' +
    '<span class="garrow">→</span><span class="gwhere" data-gopage="vars" title="点一下去「变量」页" style="cursor:pointer">「变量」页</span>' +
    '<span class="gwhy">AI 每轮都知道它现在是多少，就不会前后矛盾</span></li>';
  h += '<li><span class="gcase">想改玩家看到的排版（比如把状态栏变成一个框）</span>' +
    '<span class="garrow">→</span><span class="gwhere" data-gopage="regex" title="点一下去「正则」页" style="cursor:pointer">「正则」页</span>' +
    '<span class="gwhy">只管显示，不影响 AI 怎么理解内容</span></li>';
  h += '<li><span class="gcase">玩家进来看到的第一段</span>' +
    '<span class="garrow">→</span><span class="gwhere" data-gopage="openings" title="点一下去「开场白」页" style="cursor:pointer">「开场白」页</span>' +
    '<span class="gwhy">可以写几段，让玩家选从哪儿开始</span></li>';
  h += '<li><span class="gcase">给条目配图或配音</span>' +
    '<span class="garrow">→</span><span class="gwhere" data-gopage="author" title="点一下去制卡页" style="cursor:pointer">制卡页的「补充」</span>' +
    '<span class="gwhy">被完整讲出来的时候，图会一起给 AI 看</span></li>';
  h += '</ul>';
  h += '</div>';
  /* ============================================================
   深入教程：变量 / 代码 / 正则（折叠式）
   ------------------------------------------------------------
   用户：「新手教程除了最基本的做卡，关于变量，关于代码，关于正则，
          都要做成折叠式的教程放在里面。」

   折叠是必须的：三节全展开有几千字，会把上面真正的「三步」淹掉。
   默认全折着，想看哪节点哪节。

   **从别的页面点「去看教程」过来时，那一节会被自动展开并且滚过去**
   （STATE.guideOpen，见 guide.js 的 跳到教程）。
   ============================================================ */
h += '<div class="tut-head">想再深入一点<span>点开看 —— 每一步都拿这张卡自己的东西当例子</span></div>';
TUTORIALS.forEach(function (t) {
  var 开 = STATE.guideOpen === t.id;
  h += '<details class="tut" id="tut-' + t.id + '"' + (开 ? ' open' : '') + '>' +
    '<summary><i class="fold-caret" aria-hidden="true"></i>' +
    '<b>' + t.icon + '　' + esc(t.title) + '</b>' +
    '<em>' + esc(t.sub) + '</em>' +
    '<span class="tut-go" data-goto="' + t.page + '">去这一页 →</span></summary>';
  h += '<div class="tut-body">';
  /* ============================================================
     **先说人话。**
     ------------------------------------------------------------
     用户：「在进行新手教程时，要以最直白的话去表达，不要一上来就说
            一堆正确但不好理解的话⋯⋯然后，再进行详细正规的说明和举例。」

     所以顺序改成：
       ① 大白话（这一块）+ 一个真例子   ← 一进来就看得懂
       ② 为什么要它
       ③ 它到底是什么（专业描述）
       ④ 详细步骤 → 结果 → 要点
     ============================================================ */
  if (t.plain) {
    h += '<div class="tut-plain"><b>一句话说清</b><p>' + t.plain + '</p>';
    if (t.demo) {
      h += '<div class="tut-demo"><i>' + esc(t.demo.注) + '</i>' +
        '<code>' + esc(t.demo.a) + '</code>' +
        '<u>→</u>' +
        '<code>' + esc(t.demo.b) + '</code></div>';
    }
    h += '</div>';
  }
  h += '<p class="tut-why">' + t.why + '</p>';
  /* ============================================================
     它到底是什么（专业性描述）
     ------------------------------------------------------------
     用户：「这些比较困难的东西，各个教程里面也要说明其真正的作用，
            也就是要有专业性的描述，然后再详细解释并举例。」

     所以顺序是：为什么要有它 → **它到底是什么**（载体/字段/机制）→
     详细步骤 → 做完看到什么 → 几个要紧的点。

     **里面的字段名和工具名都是对着 ElecKoi 源码核过的**，
     不是泛泛而谈。放在这一块里就是给想搞明白机制的人看的。
     ============================================================ */
  if (t.tech) {
    h += '<div class="tut-tech"><b>它到底是什么' +
      '<span>写给想搞明白机制的人　·　字段名和工具名都对着 ElecKoi 源码核过</span></b>';
    h += '<p class="tut-tech-one">' + t.tech.one + '</p>';
    h += '<div class="tut-tech-rows">';
    (t.tech.rows || []).forEach(function (r) {
      h += '<div class="tut-tech-row"><b>' + esc(r[0]) + '</b><div>' + r[1] + '</div></div>';
    });
    h += '</div></div>';
  }
  h += '<div class="tut-ex"><div class="tut-ex-h">例子：' + esc(t.title.split('：')[0]) + ' 就用这张卡</div>';
  (t.steps || []).forEach(function (s, i) {
    h += '<div class="tut-step"><span class="tut-n">' + (i + 1) + '</span>' +
      '<div class="tut-sb"><b>' + s.h + '</b>' + (s.d ? '<div class="tut-sd">' + s.d + '</div>' : '') + '</div></div>';
  });
  h += '</div>';
  if (t.result) h += '<div class="tut-res"><b>做完会看到什么</b>' + t.result + '</div>';
  /* ============================================================
     进阶：还能拿它干什么
     ------------------------------------------------------------
     用户：「代码的作用不应该只有那么点，还有什么作用也写出来，
            可以作为提高。」

     每条都是**对着 ElecKoi 源码验证过能跑的**（compileEjs 那段），
     不是推测。所以这里敢写「可以这么用」。
     ============================================================ */
  if ((t.advanced || []).length) {
    h += '<div class="tut-adv"><b>还能这么用<span>下面每一条都对着 ElecKoi 的源码验证过</span></b>';
    t.advanced.forEach(function (x) {
      h += '<div class="tut-advrow">' +
        '<div class="tut-advh">' + x.h + '</div>' +
        '<pre class="tut-pre">' + x.code + '</pre>' +
        (x.d ? '<div class="tut-advd">' + x.d + '</div>' : '') +
        '</div>';
    });
    h += '</div>';
  }
  if ((t.keys || []).length) {
    h += '<div class="tut-keys"><b>几个要紧的点</b><ul>';
    t.keys.forEach(function (k) { h += '<li>' + k + '</li>' });
    h += '</ul></div>';
  }
  h += '</div></details>';
});


  /* ---------- 三个错 ---------- */
  h += '<div class="pcard"><div class="pcard-title">最容易犯的三个错' +
    '<span class="pcard-sub">犯了哪一个，卡都会悄悄失效</span></div>';
  /* 三条各压到一两句 —— 上面三步才是主内容，这里只当备忘录 */
  h += '<div class="iron"><b>一 · 每段都要自己站得住</b>' +
    '每条正文会被<em>单独抽出来</em>塞给 AI。不能写「如前所述」——AI 看不到「上面」。</div>';
  h += '<div class="iron"><b>二 · 「很少用到」的条目，要写「什么时候该读它」</b>' +
    '不然 AI 翻设定库时只看得到一张标题清单，<em>没有理由翻开这条</em>。</div>';
  h += '<div class="iron"><b>三 · 别把什么都设成「每轮都在 AI 眼前」</b>' +
    '常驻正文每轮都占位置，多了会互相挤。只留真的每轮都该在场的。</div>';
  h += '</div>';

  document.getElementById('guide').innerHTML = h;
}


/* ============================================================
   **量一下「面板该从哪儿开始」。**
   ------------------------------------------------------------
   用户：「什么鬼，怎么动态条目，变量里面的简单模式和详细模式都不见了」

   那一排（简单/详细）在 52~114。面板原来从 52 开始 —— 压住它。
   修法不是调 z-index（那只能决定谁倒霉），是**让面板从它下面开始**。

   高度量出来存进 --top-h。为什么不写死：
     · 字号有「小/中/大」三档
     · 还有 --scale（窄窗口会缩）
     · 窗口窄到 1100px 以下，那排的说明文字会藏起来，高度就变了
   所以每次换页量一次，窗口变尺寸也量一次。

   **量不到就什么都不设** —— CSS 里的兜底是 52px，和以前一样。
   宁可回到旧样子，也别把面板顶到屏幕外。
   ============================================================ */
function 量面板顶() {
  try {
    var 排 = document.querySelector('.uirow');
    var 头 = document.querySelector('.topbar') || document.querySelector('header');
    var 底 = 头 ? 头.getBoundingClientRect().bottom : 52;
    if (排 && !排.classList.contains('hidden')) {
      底 = Math.max(底, 排.getBoundingClientRect().bottom);
    }
    if (!(底 > 0)) 底 = 52;
    var 根 = document.documentElement;
    if (根 && 根.style && 根.style.setProperty) {
      根.style.setProperty('--top-h', Math.round(底) + 'px');
    }
    盯住那排();   /* 第一次跑的时候把观察器挂上 */
  } catch (e) { /* 沙箱里没有这些 —— 别为了量个高度把整页搞崩 */ }
}

/* ============================================================
   **窗口变了、字号变了、那排自己被撑高了 —— 都要重量。**
   ------------------------------------------------------------
   两个坑，都踩过：

   ① **ResizeObserver 默认盯「内容盒」，而这里的高度差在 padding 上。**
      `.uirow` 的上下内边距是 `calc(10px * var(--scale))` ——
      字号换一档，变的是 padding，**内容盒一点没动**。
      于是观察器一次都不响，面板还从旧位置开始，又盖住开关。
      实测：把那排从 62 撑到 120，--top-h 还是 114。
      必须显式要 `box: 'border-box'`。

   ② 观察器**第一次跑的时候挂上**，不在模块加载那一刻挂。
      脚本虽然放在 </body> 前，但「那一刻 DOM 在不在」这件事
      不该由这里假设 —— 挂不上就永远不响，而且不报错。
   ============================================================ */
var _排观测 = null;
function 盯住那排() {
  try {
    if (_排观测 || typeof ResizeObserver !== 'function') return;
    var 排 = document.querySelector('.uirow');
    var 头 = document.querySelector('.topbar') || document.querySelector('header');
    if (!排 && !头) return;
    /* **回调挪到下一个任务再跑**（2026-10-31 · 作者在 ElecKoi 里看到一整屏「脚本错误」）
       ------------------------------------------------------------
       `量面板顶` 里写 `--top-h`，那是**改布局**的；浏览器在派发尺寸变化这一刻
       看到「回调又引起了尺寸变化」，判成无限循环，抛
         ResizeObserver loop completed with undelivered notifications
       这条本身是良性告警，但 ElecKoi 的引导脚本把 window 上任何 error 都 report 给父窗口，
       父窗口一收到就把整个 iframe 换成错误框 —— 于是看起来像卡坏了。
       挪出去之后这一轮就看不到因果，告警不出现；语义不变（回调本来是异步派发的）。
       现成的先例：`tavern-compat.js` 里给卡内那个包装器就是这么修的。 */
    _排观测 = new ResizeObserver(function (条, 观) {
      setTimeout(function () { try { 量面板顶(条, 观) } catch (e) {} }, 0);
    });
    if (排) _排观测.observe(排, { box: 'border-box' });
    // 素材库和模板库打开时，顶栏本身会长高。
    if (头 && 头 !== 排) _排观测.observe(头, { box: 'border-box' });
  } catch (e) {}
}
try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', 量面板顶) } catch (e) {}
/* 展开 / 收起「更多页面」会改变顶栏高度 —— .uirow 自己不变大，ResizeObserver 不会响，
   所以点开关时主动重量一次，面板起点才不会压在那一排上（或留一条空档）。 */
try {
  (function () {
    var 开关 = document.getElementById('more-strip-cb');
    if (开关 && 开关.addEventListener) 开关.addEventListener('change', 量面板顶);
  })();
} catch (e) {}
/* ============================================================
   **哪些页显示「界面密度」开关 —— 名单只写这一处。**
   ------------------------------------------------------------
   判据：**这开关在这一页干不干得了事**（两档渲染结果真的不同）。
   制卡 / 变量 / 动态条目 / 正则 —— 全站就这四页做了两套画法。

   **提成顶层变量是有原因的**：以前它写成一行死条件，正则页做了两档
   却忘了往那行里加 —— 作者在正则页根本切不到详细。
   而这里原本的注释写着「测试里有一条在盯着这件事」，那条测试**并不存在**。

   现在它放在顶层，tests/00-all.js 那条用例能直接读它，
   拿「两档渲染到底一不一样」来核对这份名单。
   **加新的两档页时，这里加一个名字就行。**
   ============================================================ */
var 密度开关的页 = ["author", "vars", "code", "regex"];

/* ============================================================
   **「工作室有哪几页」的唯一真源（2026-10-22 夜）**
   ------------------------------------------------------------
   以前这个表写在 `applyMode()` 里面，只有它能看见；
   另一个函数 `已知页面()` 却去看 `.mode-btn` 按钮 —— **两个真源**。

   后果就是这次用户报的那个 bug：把「造世界」按钮从标签栏拿掉
   （它现在挂在「战斗模组 → 当前规则包 → 新建战斗包」下面），
   `已知页面('world')` 立刻变成 false —— 切页/hash 全失效，
   而且不报错。

   现在：面板表只管独立容器的显示；编辑器身份和步骤归属登记在制作流程.js。
   新增编辑器须登记归属，并在这里与 index.html 配好容器；不能靠按钮注册身份。
   ============================================================ */
var 面板表 = [
   ['project', 'params'],
   ['preview', 'preview'],
   ['guide', 'params'],
   ['eleckoi', 'params'],
   ['regex', 'params'],
   ['openings', 'params'],
   ['vars', 'params'],
   ['make', 'params'],
   ['code', 'params'],
   ['scripts', 'params'],
   ['timeline', 'params'],
   ['story', 'params'],
   ['notes', 'params'],
   ['appearance', 'params'],
   ['tplmake', 'params'],
   ['world', 'params'],
   ['battle', 'params'],
   ['trpg', 'params'],
   ['daily', 'params'],
   ['apps', 'params']
];


/* ============================================================
   **为什么每页加 mode 守卫**（2026-10-22 夜）
   ------------------------------------------------------------
   `造世界页.进入()` 曾在里面偷偷 `classList.remove('hidden')`，
   而 render 结尾无条件调它 —— 于是「点哪个标签都变成造世界」。
   那条已经修了（进入只画不显影，显隐归 applyMode）。

   顺带发现另外两页也有个更轻的毛病：它们**每次全局 render 都重画**。
   后果很实际：作者在战斗模组页填到一半，去点顶上的「保存」，
   `#battle.innerHTML` 被整块换掉 —— 光标没了，没失焦的那格输入也回滚了。
   而且它俩一个 48KB、一个 80KB，每次 render 白拼两遍。

   规矩：**显隐归 applyMode，画不画归 STATE.mode。**
   切页时 `切页()` 先改 mode 再 render，所以进来那一次一定会画。
   ============================================================ */
function applyMode() {
  var m = STATE.mode;
  if (typeof 制作工作台接线 !== 'undefined') 制作工作台接线.更新();
  /* 判空 —— 真的查询会返回 null（桩以前永远造一个假元素，把这个漏掉了） */
  var ws = document.querySelector('.workspace');
  if (ws) ws.style.display = (m === 'author') ? '' : 'none';
  /* 表驱动 —— 加页面只要往这里加一行，不会再出现"标签亮了但面板没显示" */
  /* ============================================================
     **一个标签 = 一个面板，一个都不能漏。**
     ------------------------------------------------------------
     用户：「什么鬼，怎么动态条目，变量里面的简单模式和详细模式都不见了」
     （那条是上面「面板从哪开始」的问题，修在 styles.css。）

     但顺手查出**另一个更久的 bug**：

       标签栏有「制作记录」，可它的面板 #notes **不在下面这张表里** ——
       于是点下去 STATE.mode 变成 notes、别的面板都藏了、
       而 #notes 一直是 hidden。**整页空白**，什么都不显示，也不报错。

     （作者最早问过「那个制作记录真的有效吗？」—— 那次只补了回收站，
       这条漏了。测试也没抓到：那条测试的名单是**写死的六个名字**，
       没有 notes。现在改成从标签栏现取。）

     **顺带删了两个死条目：**`params` 和 `graph` 在 index.html 里
     根本没有对应的元素 —— 留着只会让人以为有这么两页。
     （测试里现在有一条盯着：表里的每一行都必须能在 index.html 里找到元素。）
     ============================================================ */
  面板表.forEach(function (p) {
    var el = document.getElementById(p[0]);
    if (el) el.className = p[1] + (m === p[0] ? '' : ' hidden');
  });
  /* ============================================================
     界面密度那条 —— **只在它真管用的页显示**
     ------------------------------------------------------------
     用户先说：「把所有标签页里面的详细简单模式都取消，只保留制卡和
               变量这两个真正有用的地方的详细简单模式。」
     后来又说：「动态条目界面看不到切换模式的。」

     **两句话不矛盾 —— 判据一直是同一个：这开关在这一页干不干得了事。**
     当时实测（每页两种模式各渲染一次、比对整页 HTML）：
       制卡   6082 → 8558   真的不一样
       变量  30478 → 24593  真的不一样
       动态条目 3620 → 15867  真的不一样   ← 后来给它做了简单模式
       其余 7 页 —— 两种模式**逐字节相同**

     所以现在三页都显示它：制卡 / 变量 / 动态条目。
     剩下那七页（教程、设定库、正则、开场白、试一下、时间线、外观）
     切了什么都不变 —— 摆着只会让人以为切了有用。

     **这里的判据要跟着实测走**，不能写成「就这三页」；
     以后哪一页真的做了两套画法，把它加进来就行。
     （测试里有一条在盯着这件事：凡是两档渲染结果不同的页，必须显示开关。）

     **状态留着**（STATE.ui 是全局的）：在别处切不了，但切回这三页时，
     上次选的那档还在。
     ============================================================ */
  var 密度 = document.querySelector('.uirow');
   /* 哪些页显示它 —— **判据是「这开关在这一页干不干得了事」**： 制卡 / 变量 / 动态条目 / 正则。正则页是后加的（两档真的不一样）。 */
  /* ============================================================
     **哪些页显示「界面密度」—— 名单只写这一处。**
     ------------------------------------------------------------
     判据：**这开关在这一页干不干得了事**（两档渲染结果真的不同）。
     制卡 / 变量 / 动态条目 / 正则 —— 全站就这四页做了两套画法。

     **提成变量是有原因的**：以前它写成一行死条件，正则页加了两档
     却忘了往这行里加 —— 作者在正则页根本切不到详细。
     而 app.js 的注释还写着「测试里有一条在盯着这件事」，
     那条测试**并不存在**。现在它是变量，测试能直接读它。

     加新的两档页时：**往这里加一个名字，同时给 tests 里那条用例
     补一页** —— 它会拿「两档渲染到底一不一样」来核对这个名单。
     ============================================================ */
  var 密度 = document.querySelector('.uirow');
  if (密度) 密度.classList.toggle('hidden', 密度开关的页.indexOf(m) < 0);
  /* **那一排刚显/刚藏，高度就变了 —— 立刻重量一次。**
     不重量的话：从「设定库」（那排藏着的，面板从 52 开始）切到
     「变量」（那排显出来），面板还从 52 开始，又把它压住了。 */
  量面板顶();
  /* 顶栏那个「工程」按钮上的卡名 */
  try { if (typeof 刷工程按钮 === 'function') 刷工程按钮() } catch (e) {}
}

/* ============================================================
   出错兜底：一块坏了不影响别的块，而且要把错说出来
   —— 白屏 + 控制台安静，是最糟的失败方式
   ============================================================ */
var RENDER_ERRORS = [];
var GLOBAL_ERRORS = [];
/* ============================================================
   「用户手动关掉了错误框」
   ------------------------------------------------------------
   用户的原话：「提示出错后，要能把网页下面的这个错误框关掉的 ×，
   还要有能重新显示的按钮。」

   所以关掉不等于清空 —— 错误还在，只是不挡着看。
   关掉之后右下角留一个小圆角标签写着还有几处，
   点它就重新展开。（**不给 × 的话，那个框会一直压着半屏内容**，
   而它上面写的偏偏是「页面其他部分还能用」—— 自相矛盾。）
   ============================================================ */
var ERR_HIDDEN = false;

function errBrief(err) {
  var msg = (err && err.message) ? err.message : String(err);
  var st = (err && err.stack) ? String(err.stack) : '';
  var line = '';
  var m = /app\.js:(\d+)|eleckoi\.js:(\d+)|guide\.js:(\d+)|params\.js:(\d+)|theme\.js:(\d+)/.exec(st);
  if (m) line = '（第 ' + (m[1] || m[2] || m[3] || m[4] || m[5]) + ' 行附近）';
  var frames = st.split('\n').slice(0, 5).map(function (s) { return s.trim(); }).filter(Boolean).join('\n');
  return { msg: msg + line, stack: frames };
}

function safe(label, elId, fn) {
  try { fn(); return true; }
  catch (err) {
    var b = errBrief(err);
    RENDER_ERRORS.push({ label: label, msg: b.msg, stack: b.stack });
    /* **有新错误就自动弹出来。** 一直藏着的话，作者会以为好了。 */
    ERR_HIDDEN = false;
    try {
      var el = document.getElementById(elId);
      if (el) el.innerHTML = '<div class="render-error"><b>「' + esc(label) + '」渲染失败</b>' +
        esc(b.msg) + '<span>页面其他部分照常能用。改回去或者点顶上的「重试」。</span></div>';
    } catch (e2) {}
    if (typeof console !== 'undefined') console.error('[' + label + ']', err);
    return false;
  }
}

function showErrors() {
  var el = document.getElementById('errbar');
  if (!el) return;
  var all = RENDER_ERRORS.concat(GLOBAL_ERRORS);
  var 小标签 = document.getElementById('err-fab');
  if (!all.length) {
    el.className = 'errbar hidden'; el.innerHTML = '';
    document.body.classList.remove('has-errors');
    document.body.style.removeProperty('--errbar-h');
    if (小标签) 小标签.className = 'err-fab hidden';
    return;
  }
  /* 用户按了 × —— 不收框，但把高度让回去，只在右下角留个标签 */
  if (ERR_HIDDEN) {
    el.className = 'errbar hidden'; el.innerHTML = '';
    document.body.classList.remove('has-errors');
    document.body.style.removeProperty('--errbar-h');
    if (小标签) {
      小标签.className = 'err-fab';
      小标签.innerHTML = '⚠ ' + all.length + ' 处错误';
      小标签.title = '点一下重新展开（' + all.slice(0, 3).map(function (e) { return e.label }).join('、') + '…）';
    }
    return;
  }
  if (小标签) 小标签.className = 'err-fab hidden';
  var h = '<div class="errbar-in"><b>⚠ 有 ' + all.length + ' 处出错了</b>' +
    '<span>页面其他部分还能用，不用刷新</span>' +
    '<button id="err-retry">重试</button><button id="err-copy">复制错误</button>' +
    '<button id="err-close" title="先收起来（错误还在，右下角有个标签可以再打开）">×</button></div>';
  h += '<div class="errbar-list">';
  all.slice(0, 6).forEach(function (e) {
    h += '<div class="errbar-item"><b>' + esc(e.label) + '</b>' + esc(e.msg) +
      (e.stack ? '<pre>' + esc(e.stack) + '</pre>' : '') + '</div>';
  });
  if (all.length > 6) h += '<div class="errbar-item">…还有 ' + (all.length - 6) + ' 处</div>';
  h += '</div>';
  el.className = 'errbar on';
  el.textContent = '';
  el.innerHTML = h;
  document.body.classList.add('has-errors');
  /* 量一下实际高度，给下面的面板留出空间 —— 不然会把内容盖住 */
  try {
    var hh = Math.min(el.offsetHeight || 0, Math.round(window.innerHeight * 0.42));
    document.body.style.setProperty('--errbar-h', (hh + 16) + 'px');
  } catch (e2) { document.body.style.setProperty('--errbar-h', '160px'); }
}

/* ---------- 焦点和光标 ----------
   和滚动位置同一个根因：render() 重建整个 DOM，
   正在输入的那个框会被换成新元素 —— 焦点没了、光标回到开头。
   （真出过：一个参数输入框，打到一半光标就跑了。）

   怎么认出"同一个"输入框：优先 id，其次把所有 data-* 属性拼成一个选择器。
   这个项目的交互元素基本都带 data-*，够用。 */
function focusKey(el) {
  if (!el) return '';
  try {
    if (el.id) return '#' + el.id;
    var attrs = [];
    for (var i = 0; i < el.attributes.length; i++) {
      var at = el.attributes[i];
      if (!/^data-/.test(at.name)) continue;
      attrs.push('[' + at.name + '="' + String(at.value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]');
    }
    if (attrs.length) return el.tagName.toLowerCase() + attrs.join('');
  } catch (e) {}
  return '';
}

function captureFocus() {
  try {
    var el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    var key = focusKey(el);
    if (!key) return null;
    var info = { key: key };
    /* 只有输入类才有 selectionStart —— 读不到就算了 */
    if (typeof el.selectionStart === 'number') {
      info.start = el.selectionStart;
      info.end = el.selectionEnd;
      info.dir = el.selectionDirection;
    }
    if (el.scrollTop) info.sTop = el.scrollTop;
    return info;
  } catch (e) { return null }
}

function restoreFocus(info) {
  if (!info) return;
  try {
    var el = document.querySelector(info.key);
    if (!el || typeof el.focus !== 'function') return;
    /* **抢焦点，但不许抢滚动**（2026-10-31 · Q117）
       `el.focus()` 默认会把元素滚进视野。重画之后页面高度刚变，
       这一滚就把作者送到别的地方 —— 他说的「窗口乱动到了其他地方」有一半是这个。
       滚回哪里由 render 末尾那句 put() 说了算；这里只把光标放回去。 */
    try { el.focus({ preventScroll: true }); } catch (eFocus) { el.focus(); }
    /* **只在值没被改过的时候恢复光标** —— 如果新内容里这个框的值变了，
       强设旧位置反而会跳到奇怪的地方。 */
    if (info.start != null && typeof el.setSelectionRange === 'function') {
      try { el.setSelectionRange(info.start, info.end, info.dir || undefined) } catch (e) {}
    }
    if (info.sTop) el.scrollTop = info.sTop;
  } catch (e) {}
}

/* 帮助按钮的显式焦点目标。render() 会重建 DOM，不能依赖点击时
   的 activeElement 自动恢复；由这里在重画后的下一帧接管。
   保留到短窗口结束，父容器后续重绘时只在焦点仍属于帮助/body 时恢复，
   用户主动点到别的控件则放弃，避免无条件抢焦点。 */
var HELP_FOCUS = null;
function focusHelpTarget() {
  var info = HELP_FOCUS;
  if (!info || !info.key) return;
  if (info.until && Date.now() > info.until) { HELP_FOCUS = null; return; }
  var 活 = document.activeElement;
  var 仍属帮助 = !活 || 活 === document.body || 活 === document.documentElement ||
    (活.getAttribute && (活.getAttribute('data-exp') === info.key || 活.getAttribute('data-exp-box') === info.key));
  if (!仍属帮助) { HELP_FOCUS = null; return; }
  var 目标 = null, i;
  var 盒们 = document.querySelectorAll('[data-exp-box]');
  if (info.mode === 'box') {
    for (i = 0; i < 盒们.length; i++) {
      if (盒们[i].getAttribute('data-exp-box') === info.key && 盒们[i].getClientRects().length) { 目标 = 盒们[i]; break; }
    }
    if (!目标) for (i = 0; i < 盒们.length; i++) if (盒们[i].getAttribute('data-exp-box') === info.key) { 目标 = 盒们[i]; break; }
  }
  if (!目标) {
    var 钮们 = document.querySelectorAll('[data-exp]');
    for (i = 0; i < 钮们.length; i++) {
      if (钮们[i].getAttribute('data-exp') === info.key && 钮们[i].getClientRects().length) { 目标 = 钮们[i]; break; }
    }
    if (!目标) for (i = 0; i < 钮们.length; i++) if (钮们[i].getAttribute('data-exp') === info.key) { 目标 = 钮们[i]; break; }
  }
  if (!目标 || typeof 目标.focus !== 'function') return;
  try { 目标.focus({ preventScroll: true }); } catch (e) { try { 目标.focus(); } catch (e2) {} }
}

/* ============================================================
   批量归类
   ------------------------------------------------------------
   从 Tavern 导进来的东西全落在「概念 / 规则」，几十条一条条拖不现实。

   **默认一条都不勾** —— 分类器实测 3 对 1 错，猜错比不猜麻烦。
   作者看过「为什么这么猜」再勾。界面上把理由写在每条后面。
   ============================================================ */
var RESLOT = { loaded: false, items: [], picked: {}, busy: false };

function reslotLoad() {
  RESLOT.busy = true;
  fetch('/api/reslot').then(function (r) { return r.json() }).then(function (d) {
    RESLOT.busy = false; RESLOT.loaded = true; RESLOT.items = d.items || [];
    RESLOT.picked = {};
    render();
  }).catch(function (e) { RESLOT.busy = false; RESLOT.loaded = true; RESLOT.items = []; render() });
}

/* ============================================================
   批量归类前的草稿闸（2026-11-23 交叉审核）
   ------------------------------------------------------------
   批量归类走 /api/reslot：跨板块会重发编号（I→E / C），成功后整页
   loadCard 重读。两条旧风险必须挡住：
     · 草稿按旧 short 存着 —— 编号一变就成孤儿，重读后静默丢失；
     · 草稿记的是旧大类 —— 归到新类别后再应用，会按旧格式混写正文。
   所以复用换类保护：任何脏草稿先按**旧类别**写进各自正文并等落盘，
   或明确丢弃，或取消；绝不让它带着旧编号 / 旧类别穿过归类。
   与切页不同，这里不提供「留内存里等归类后还在」的假承诺（重读会丢）。
   ============================================================ */
function 批量归类前处理草稿(然后) {
  var 提 = function (t) { try { if (typeof 说一句 === 'function') 说一句(t) } catch (e) {} };
  var 列 = [];
  try {
    Object.keys(FP表单草稿).forEach(function (k) {
      var c = FP表单草稿[k];
      if (!c || !c.脏) return;
      if (typeof byShort === 'function' && !byShort(k)) return;
      列.push(k);
    });
  } catch (e) {}
  if (!列.length) { 然后(); return }
  if (typeof 待应用 === 'undefined' || !待应用 || typeof 待应用.问 !== 'function') {
    提('表单还有没应用的改动 —— 先应用 / 丢弃再批量归类，免得按旧类别或旧编号写错');
    return;
  }
  var 题 = '批量归类前还有 ' + 列.length + ' 条表单没应用';
  var 说 = '归类会改条目编号和类别，内存里的表单草稿若带到归类后，可能按旧类别写错、或跟着旧编号丢失。' +
    '点「去应用」＝先按旧类别写进各自正文并等保存成功，这次不归类（可再点一次）；' +
    '点「先留着，继续走」＝先按旧类别写进各自正文并等保存成功，再继续归类（内容不丢）；' +
    '点「丢弃改动」＝不要这些表单草稿再归类；Esc / 点遮罩＝取消，不归类。';
  待应用.问(题, 说).then(function (选) {
    var 先写回 = function (继续) {
      应用草稿们并等落盘(列).then(function (成) {
        if (!成) {
          提('没能全部写进卡里 —— 表单改动还留着，归类先停下，可以再试一次');
          同步待应用登记();
          return;
        }
        同步待应用登记();
        继续();
      });
    };
    if (选 === '去应用') {
      /* 与换类保护的「去应用」一致：先应用，停在原处不归类 */
      先写回(function () { try { render() } catch (e0) {} });
      return;
    }
    if (选 === '丢弃') { 丢弃草稿组(列); 然后(); return }
    if (选 === '继续') { 先写回(然后); return }
    /* '留'（Esc / 点遮罩）：不归类，草稿和登记都不动 */
  });
}

function reslotApply() {
  var moves = [];
  RESLOT.items.forEach(function (x, i) {
    if (!RESLOT.picked[i]) return;
    var p = x.to.split('/');
    moves.push({ short: x.short, board: p[0], sub: p[1] });
  });
  if (!moves.length) { window.alert('一条都没勾。'); return }
  批量归类前处理草稿(function () {
    RESLOT.busy = true;
    STORE.post('/api/reslot', { moves: moves }).then(function (d) {
      RESLOT.busy = false;
      var bad = (d.bad || []).length;
      RESLOT.items = RESLOT.items.filter(function (x) {
        return !moves.some(function (m) { return m.short === x.short });
      });
      RESLOT.picked = {};
      STORE.loadCard().then(function () {
        render();
        if (bad) window.alert('有 ' + bad + ' 条没成功：' + (d.bad || []).join('；'));
      });
    }).catch(function (e) { RESLOT.busy = false; window.alert('没成功：' + (e.message || e)); render() });
  });
}

function reslotPanel() {
  if (!RESLOT.loaded) {
    return '<div class="box-plain anno">导进来的条目如果都堆在一起，这里可以一次挪一批。' +
      '<button class="run-btn ghost" id="rs-go">看看哪些该挪</button></div>';
  }
  if (!RESLOT.items.length) {
    return '<div class="box-plain anno">没有需要挪的 —— 每条都在该在的地方。' +
      '<button class="run-btn ghost" id="rs-go">重查</button></div>';
  }
  var h = '<div class="box-notice"><b>有 ' + RESLOT.items.length + ' 条像是放错了地方</b>' +
    '<div class="pcard-sub"><b>默认一条都没勾。</b>看过右边的理由再勾 —— 猜错的比不猜麻烦。' +
    '一次最多挪 ' + RESLOT.items.length + ' 条，正文不会被改。</div><div class="rs-list">';
  RESLOT.items.forEach(function (x, i) {
    h += '<label class="rs-row' + (RESLOT.picked[i] ? ' on' : '') + '">' +
      '<input type="checkbox" data-rs-pick="' + i + '"' + (RESLOT.picked[i] ? ' checked' : '') + '>' +
      '<span class="rs-t">' + esc(x.title) + '</span>' +
      '<span class="rs-now">' + esc(x.nowLabel || x.now) + '</span>' +
      '<span class="rs-arrow">→</span>' +
      '<span class="rs-to">' + esc(x.toLabel || x.to) + '</span>' +
      '<span class="rs-why">' + esc(x.why) + '（' + String(x.len) + 'B）</span></label>';
  });
  h += '</div><div class="rs-act"><button class="run-btn" id="rs-apply"' +
    (RESLOT.busy ? ' disabled' : '') + '>应用勾选的</button>' +
    '<button class="run-btn ghost" id="rs-go">重查</button></div></div>';
  return h;
}

/* ============================================================
   群聊说明（主页面）
   ------------------------------------------------------------
   ElecKoi 0.3.7 已支持一张卡多角色群聊；制卡器暂缓接入。
   这里只保留说明，需要时可在 ElecKoi 自带的角色编辑器里设置。
   ============================================================ */
var GCNOTE_KEY = 'eleckoi.gcnote.closed';

function groupChatNote() {
  var closed = false;
  try { closed = localStorage.getItem(GCNOTE_KEY) === '1' } catch (e) {}
  if (closed) {
    /* **收起态就是这一行。** 点 × 折起来、点它再展开 ——
       两边都要有 data-gc，不然主点击处理器匹配不到就直接 return 了
       （它开头是 closest('[data-short],[data-board],…')）。
       这正是「× 点了没反应」的原因。 */
    return '<div class="gcnote-bar"><span>群聊（制卡器暂缓接入）</span>' +
      '<button class="run-btn ghost" data-gc="open">展开看说明</button></div>';
  }
  return '<div class="gcnote">' +
    '<div class="gcnote-head"><b>群聊（制卡器暂缓接入）</b>' +
    '<button class="gcnote-x" data-gc="close" title="收起（以后想看再点下面那行展开）">×</button></div>' +
    '<div class="gcnote-body">' +
    '<p>ElecKoi 0.3.7 已支持多角色群聊。需要时可在 ElecKoi 自带的角色编辑器里设置登场角色和分段开场。</p>' +
    '</div></div>';
}


/* ============================================================
   **会滚动的容器 —— 重渲染时要保住它们的位置。**
   ------------------------------------------------------------
   一条一条对着 styles.css 里 `overflow-y: auto/scroll` 抄的：
     .col 左栏　.preview 试一下　.params 各种面板　.errbar 错误框
     .errbar-list　.rs-list　.ico-box　.sc-code　.vdet-list　.vdup-list　.cvopick
   （window 另算，见上面。）

   **CSS 里加了新的滚动容器、这里忘了加** ——
   tests/40-scale.js 里那条会把 styles.css 翻一遍，红给你看。
   ============================================================ */
var 滚动容器选择器 = '.col, .preview, .params, .errbar, .errbar-list, .rs-list, .ico-box, .sc-code, .vdet-list, .vdup-list, .cvopick, .st-side, .st-prompt, .st-canvas, .st-dlg-box, .rs-box, .st-skel-list, .st-modal-b, .dlg-b,.st2-legendwrap,.st2-sidewrap,.kz-tablewrap,.bp-preview,.wd-mtx,.aptpl-side,.wd-more-b';


/* ============================================================
   滚轮接力：内层到顶/底就带动外层（用户 2026-10-19）
   ------------------------------------------------------------
   体检小框、右栏、弹窗这些内部滚动区，滚到底/到顶后继续滚，
   原来会被「吃」掉（页面不动，看着像卡住）。这里统一接力：
     · 内层还能滚 → 不动它（原样交给浏览器）；
     · 内层到顶/底 → 自己滚最近的外层滚动容器，外层也到头 → 滚页面。
   ============================================================ */
try {
  document.addEventListener('wheel', function (ev) {
    try {
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;   /* 缩放/横向滚动交给各自处理 */
      var el = ev.target;
      var 视 = function (x) { try { return window.getComputedStyle(x) } catch (e) { return null } };
      while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
        var cs = 视(el);
        var oy = cs ? cs.overflowY : '';
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          var 下 = ev.deltaY > 0;
          var 内层还能 = 下 ? (el.scrollTop + el.clientHeight < el.scrollHeight - 1) : (el.scrollTop > 0);
          if (内层还能) return;                    /* 内层自己滚 */
          ev.preventDefault();
          var p = el.parentNode;
          while (p && p.nodeType === 1 && p !== document.documentElement) {
            var cs2 = 视(p);
            var oy2 = cs2 ? cs2.overflowY : '';
            if ((oy2 === 'auto' || oy2 === 'scroll') && p.scrollHeight > p.clientHeight + 1) {
              var 前 = p.scrollTop;
              p.scrollTop = 前 + ev.deltaY;
              if (p.scrollTop !== 前) return;      /* 外层滚动了 */
            }
            p = p.parentNode;
          }
          if (window.scrollBy) window.scrollBy(0, ev.deltaY);
          return;
        }
        el = el.parentNode;
      }
    } catch (eC) {}
  }, { passive: false, capture: true });
} catch (e0) {}

/* ============================================================
   **段说明：四行**（Q122 · 2026-10-31）
   ------------------------------------------------------------
   作者原话：「这里要说明是干什么的，通过一个例子让制卡者明白，其他地方也一样。
             你从小白的角度……想想哪些地方会完全看不明白或者有误解。」

   造世界 / 战斗模组各有自己的一份（那段要跟着段画），
   而**正则 / 变量 / 设定库 / 日常**这四页是整页一件事，用这一个就够。
   四行固定是：
     这一步在定什么 / 不填会怎样 / 去哪改 / 举个例子

   第四行为什么非要有：前三行说的是「规矩」，小白看完仍然不知道
   「那我到底该填什么」。例子必须是**一张具体的卡**（哪张卡、填了什么、
   填完会发生什么），不许写「比如某个东西」—— 那等于没写。

   样式和 `wd-3l` 那块一致（同一个类名，视觉上不分家）。
   ============================================================ */
function 段说明块(定什么, 不填, 去哪, 例子) {
  function 一行(序, 标, 话) {
    return '<p class="bp-hint" data-l="' + 序 + '" style="margin:0 0 2px">' +
      '<b>' + 标 + '：</b>' + esc(话) + '</p>';
  }
  return '<div class="wd-3l" data-wd-3l="1" data-wd-4l="1" style="margin:4px 0 10px;padding-left:8px;' +
    'border-left:3px solid var(--line,#ddd)">' +
    一行(1, '这一步在定什么', 定什么) +
    一行(2, '不填会怎样', 不填) +
    一行(3, '去哪改', 去哪) +
    一行(4, '举个例子', 例子) +
    '</div>';
}

function render() {
  if (重画引用变量()) return;
  if (typeof 设定就地编辑 !== 'undefined' && 设定就地编辑.重画()) return;
  /* 卡名跟着数据走，别让它停在示例卡那个默认值上。 */
  if (typeof 同步卡名 === 'function') 同步卡名();
  RENDER_ERRORS = [];
  /* 每次点击都会整块重渲染 —— 不保住滚动位置的话，点一下就跳回顶部 */
  /* ============================================================
     **只查那几个滚动容器，别 querySelectorAll('*')。**
     ------------------------------------------------------------
     用户：「有些卡会出现 2000 个条目……网页卡死，至少要能动。」

     原来这里是 `document.querySelectorAll('*')` —— 把**整个文档**
     每个元素都摸一遍。2000 条时「ElecKoi 预览」那页有 8 万个节点，
     于是**每次点击**都要走 8 万次，还逐个读 scrollTop（那是强制排版的读）。

     真正会滚动的容器就那么几个 —— 表在下面，和 styles.css 里
     写 `overflow-y: auto/scroll` 的那几条一一对应。
     **改了 CSS 忘了改那张表**的话，tests/40-scale.js 里那条会红。
     ============================================================ */
  var scrollers = [];
  try {
    document.querySelectorAll(滚动容器选择器).forEach(function (el) {
      if (el.scrollTop > 0 || el.scrollLeft > 0) scrollers.push([el, el.scrollTop, el.scrollLeft]);
    });
    scrollers.push([window, window.scrollY || 0, window.scrollX || 0]);
  } catch (e) {}
  var focused = captureFocus();
  applyMode();
  safe('顶栏', 'ui-switch', function () {
    var t = document.getElementById('explain-toggle');
    if (t) t.classList.toggle('on', STATE.explainAll);
    /* 撤销钮每次重画都刷新（原来只在保存状态变化时刷 —— 别的页面/操作后它永远灰着、也没条数） */
    var ub2 = document.getElementById('undo-btn');
    if (ub2) {
      ub2.disabled = !STORE.canUndo();
      ub2.textContent = '撤销' + (STORE.canUndo() ? ' (' + STORE.undo.length + ')' : '');
    }
    document.querySelectorAll('#ui-switch button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-ui') === STATE.ui);
    });
  });
  safe('左栏结构树', 'tree', renderTree);
  safe('条目编辑器', 'editor', renderEditor);
  safe('右栏', 'derived', renderDerived);
  safe('试一下', 'preview', renderPreview);
  safe('新手教程', 'guide', renderGuide);
  safe('设定库页', 'eleckoi', renderEleckoi);
  safe('外观页', 'appearance', renderAppearance);
  uiHintNow();
  safe('正则页', 'regex', renderRegex);
  safe('开场白页', 'openings', renderOpenings);
  safe('状态页', 'vars', renderVars);
  safe('一键制卡页', 'make', renderMakeCard);
  safe('动态条目页', 'code', renderCode);
  if (typeof 脚本库页 !== 'undefined') safe('脚本库页', 'scripts', 脚本库页.画);
  /* 进这一页时读一次 —— 免得每次 render 都发请求。 */
  /* 回收站读一次 —— 卡头上那个「N 件」要用。
     （只问一次：没删过东西的话每次 render 都发请求是浪费。） */
  if (!TRASH.读过了 && !TRASH.读中) 读回收站(false);

  if (STATE.mode === 'notes' && !NOTES.已问过 && !NOTES.读中) 载入制作记录();
  safe('制作记录页', 'notes', renderNotes);
  safe('应用页', 'apps', renderApps);
  safe('模板制作页', 'tplmake', function () { if (typeof renderTplMake === 'function') renderTplMake(); });
  /* 战斗模组页：整页由 战斗模组页.js 画。**所有状态都在 CONFIG**，
     所以整块重画是幂等的 —— 页内改一个参数不会把别的输入冲掉。 */
  if (STATE.mode === 'battle') {
    safe('战斗模组页', 'battle', function () {
      if (typeof 战斗模组页 !== 'undefined' && 战斗模组页 && typeof 战斗模组页.进入 === 'function') 战斗模组页.进入('battle');
    });
  }
  if (STATE.mode === 'trpg') {
    safe('跑团板块页', 'trpg', function () {
      if (typeof 跑团模组页 !== 'undefined' && 跑团模组页 && typeof 跑团模组页.进入 === 'function') 跑团模组页.进入('trpg');
    });
  }
  /* 日常模组页（2026-10-21 夜）：galgame 专用，和战斗模组平行。
     状态全在 `CARDINFO.关系阶段表现`（关系阶段的读/写卡数据），所以整块重画幂等。 */
  if (STATE.mode === 'daily') {
    safe('日常模组页', 'daily', function () {
      if (typeof 日常模组页 !== 'undefined' && 日常模组页 && typeof 日常模组页.进入 === 'function') 日常模组页.进入('daily');
    });
  }
  /* **关系图撤了**（入口和脚本都删了）。
     连线的代码还在 prototype/graph.js，想恢复就三行：
       index.html 里加回标签 / 容器 / 脚本，然后这里加回 safe(...)。 */
  safe('时间线', 'timeline', renderTimeline);
  /* 思维导图（事件图）：横向分层 + 事件锁定。见 规划/20-思维导图与事件锁定.md */
  safe('思维导图页', 'story', renderStorymap);
  safe('保存状态', 'save-status', renderStatus);
  showErrors();
  prefsSave();
  /* ============================================================
     Q125（2026-10-31）：常驻右侧的「AI 制卡百科问答」
     ------------------------------------------------------------
     作者：「不应该单独做在右边空白区域，并且始终都在屏幕右边不移动吗？
            就像个制卡助手一样，能自动回答制卡者的所有问题。」

     放在 render 的最后：它只是个浮层，不参与这一页的排版；
     挂过就直接返回（切页不会再建一个）。挂不上也不能让整页白 —— 吞掉异常。
     ============================================================ */
  try {
    if (typeof 百科助手 !== 'undefined' && 百科助手 && typeof 百科助手.挂 === 'function') 百科助手.挂();
  } catch (eBk) {}
  /* **先恢复折叠，再恢复滚动**（2026-10-31 · Q117，作者报了两次的 bug）
     ------------------------------------------------------------
     折叠状态存在 `<details open>` 上，`innerHTML` 一重建就丢 ——
     不先恢复它，页面高度和 render 之前不一样，下面那句 `put()` 写回去的
     scrollTop 就落在错的地方（作者说的「窗口乱动到了其他地方」）。
     先折叠后滚动，高度定了再定位，两边都对。
     主路径是这一句（同步、紧跟重画），`折叠记忆.js` 里的 MutationObserver 只当兜底。 */
  try { if (typeof window.__恢复折叠 === 'function') window.__恢复折叠(); } catch (eF) {}
  /* **下一帧再恢复**。同步赋值会被丢掉 ——
     innerHTML 刚设完，浏览器还没重新布局，这时把 scrollTop 写回去等于没写。
     这是"重绘后滚动跳回顶部"最常见的原因。 */
  try {
    var put = function () {
      scrollers.forEach(function (p) {
        try {
          if (p[0] === window) window.scrollTo(p[2] || 0, p[1] || 0);
          else { p[0].scrollTop = p[1] || 0; p[0].scrollLeft = p[2] || 0; }
        } catch (e) {}
      });
    };
    var put2 = function () { put(); restoreFocus(focused); focusHelpTarget(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(put2);
    else setTimeout(put2, 0);
  } catch (e) {}

  /* ============================================================
     **入口接引（B41-1）** —— 制卡页顶部「今天做哪种卡？+ 做卡四步」。
     ------------------------------------------------------------
     作者走查：「这些按钮和地点，明显吗？在一起吗？小白怎么寻找？」
     一块都在这儿：三条路 → 那条路的几步 → 每步一个「去做」→ 三句话原则。
     逻辑全在 prototype/入口接引.js（只读卡数据，不写盘）；这一行只借位置。
     别的页它会自己收起来（那儿不需要「做卡顺序」）。

     **为什么放在滚动恢复之后**：上面那条 `scrollTop` 断言
     （tests/20-graph.js）只看 render 开头 4000 个字符里有没有
     `requestAnimationFrame`。插在卷首会把它挤出窗口 —— 红的是判据窗口，
     不是代码坏了（造世界那段踩过同一个坑，见下面那段注释）。
     ============================================================ */
  safe('首页接引', '首页接引', function () {
    if (!document.getElementById('maker-workbench-root') && typeof 入口接引 !== 'undefined' && 入口接引 && typeof 入口接引.画 === 'function') 入口接引.画();
  });

  /* ============================================================
     造世界页（2026-10-22 晚）
     ------------------------------------------------------------
     **为什么放在 render 的最后一行**：一上来那个 `scrollTop` 断言
     （`tests/20-graph.js`）只看 render 开头 4000 个字符里有没有
     `requestAnimationFrame`。我一开始把它插在中间，多占十几行，
     滚动恢复那段就被挤出窗口 —— 红的是判据窗口，不是代码坏了。

     我不去改那个窗口（那是掩盖），而是**让这里不再影响偏移**：
     路由分发放最后，前面所有代码的位置一个字符都不动。
     以后再加页也请往这里加。
     ============================================================ */
  /* ============================================================
     **只在当前就是这一页时才画。**（2026-10-22 夜，用户报「点哪个标签都是造世界」）
     ------------------------------------------------------------
     以前这里是**无条件**调用。`造世界页.进入()` 当时还多写了一句
     `盒.classList.remove('hidden')` —— applyMode 刚把 `#world` 藏好，
     结尾又被它摘掉，于是不管在哪一页，#world 都显示。

     两头都改了：这一页只在 `STATE.mode === 'world'` 时渲染；
     `进入()` 不再碰可见性（显隐只有 applyMode 一个地方）。
     **新加页照这个写：`if (STATE.mode === 'x') safe(...)`。**
     ============================================================ */
  if (STATE.mode === 'world') {
    safe('造世界页', 'world', function () {
      if (typeof 造世界页 !== 'undefined' && 造世界页 && typeof 造世界页.进入 === 'function') 造世界页.进入('world');
    });
  }
}

/* ---------------- 事件 ---------------- */
/* ============================================================
   板块折叠：记下来
   ------------------------------------------------------------
   用 details 的 toggle 事件，**capture 阶段** ——
   toggle 不冒泡（规范就这么定的），不加 capture 收不到。

   为什么不用 click：summary 里的点击被上面那个委托拦掉一部分
   （它的选择器里有一堆 data-*），再加一条判断容易和它们打架。
   toggle 是「状态真的变了」才发，语义正好。
   ============================================================ */
document.addEventListener('toggle', function (ev) {
  var d = ev.target;
  if (!d || !d.getAttribute) return;
  /* `data-fold` 是「设定库 · 逐条对照」那块 —— 和板块折叠共用一套记忆
     （都按卡名存），所以接在同一行里。 */
  var bk = d.getAttribute('data-board-fold') || d.getAttribute('data-fold');
  if (!bk) {
    /* 手写变量那块：记住展开没展开 —— 不然一重绘就折回去了 */
    if (d.id === 'vhand') VARS.handOpen = !!d.open;
    return;
  }
  记板块折叠(bk, !d.open);
}, true);

document.addEventListener('click', function (ev) {
  /* ============================================================
     群聊说明：收起 / 展开
     ------------------------------------------------------------
     用户：「右上角的×点了无效，要么就不要那个x，要么做成折叠，要么真有效。」

     **原来根本没接事件。** 两个按钮只写了 id，没写 data-*，
     而下面那句 closest('[data-short],[data-board],…') 匹配不到就
     直接 return —— 所以点了跟没点一样。

     现在做成**折叠**（本来样式里就有收起态 .gcnote-bar，
     只是从来没触发过）：点 × 收成一行，点那行再展开。
     选择记在 localStorage —— 是「你怎么看」，不是「卡是什么」。

     **放在 closest 前面：** 这两个按钮不带 data-* 属性，
     放后面的话会被那句 return 拦掉。
     ============================================================ */
  var gc = ev.target.closest ? ev.target.closest('[data-gc]') : null;
  if (gc) {
    try {
      localStorage.setItem(GCNOTE_KEY, gc.getAttribute('data-gc') === 'close' ? '1' : '');
    } catch (e) {}
    render();
    return;
  }

  /* ============================================================
     **B41-2 · 「去传立绘」**
     ------------------------------------------------------------
     顺序不能反：**先**把插入素材的三个下拉预选好，**再**切页 ——
     切页里 render() 一跑就照这三个值画下拉；
     反过来先切页再赋值，作者看到的还是上一次的类别。
     （预选函数在 apps.js，挂 window.预选插入素材；没加载到就只切页。）

     滚到插入素材那块：切页是「先 之后() 再 render()」，
     所以只能用 setTimeout 等一拍，渲染完再 scrollIntoView。
     ============================================================ */
  var 接引钮 = ev.target.closest ? ev.target.closest('[data-go-lipic]') : null;
  if (接引钮) {
    var 接引人 = 立绘接引人();
    if (!接引人) {
      if (typeof 说一句 === 'function') 说一句('还没有人物条目 —— 先在左边「＋ 新增条目」建一条「人物」，再回来点这个。');
      return;
    }
    try {
      if (typeof window.预选插入素材 === 'function') {
        window.预选插入素材({ 类: '立绘', 绑定: 接引人.title, 表情: '' });
      }
    } catch (e) {}
    切页('apps', function () {
        setTimeout(function () {
          try {
            var 锚点 = document.getElementById('ins-anchor');
            if (锚点 && 锚点.scrollIntoView) 锚点.scrollIntoView({ block: 'start', behavior: 'smooth' });
          } catch (e) {}
        }, 80);
    });
    return;
  }

  var el = ev.target.closest ? ev.target.closest('[data-short],[data-preset],[data-board],[data-sub],[data-imp],[data-flag],[data-flag-set],[data-cond],[data-del],[data-lock],[data-enabled],[data-board-sw]') : null;
  if (!el) return;

  /* ============================================================
     **每条的开 / 关。**
     ------------------------------------------------------------
     用户：「制卡界面，左边三大模块里面的各个词条，每一个都要有能直接开关
            的功能，用一个开关图标。还要加上统一开统一关的按钮。」

     和「设定库」页那个开关**是同一个字段**（`enabled`）：
     关掉的条目导出时写 `enabled: false`，ElecKoi 不注入它 ——
     但它还在工程里，文件没删，随时能开回来。

     **必须排在 data-short 前面**（和锁/删同一个道理）：按钮在
     `.tree-item[data-short]` 里面，先命中 data-short 的话，
     点开关会变成「选中这一条」。

     走 `mutateEntry` 而不是 `mutate` —— 后者永远作用在
     STATE.selected 上，点 A 的开关会把 B 关掉。
     ============================================================ */
  if (el.hasAttribute('data-enabled')) {
    var swS = el.getAttribute('data-enabled');
    var swE = byShort(swS);
    if (swE) mutateEntry(swS, { enabled: swE.enabled === false }, {});
    return;
  }
  /* 板块级「统一开 / 统一关」*/
  if (el.hasAttribute('data-board-sw')) {
    var 全开2 = el.getAttribute('data-board-sw') === 'on';
    var 板2 = el.getAttribute('data-board');
    var 要改2 = CARD.entries.filter(function (x) {
      return x.board === 板2 && ((x.enabled === false) === 全开2);
    });
    if (!要改2.length) return;
    /* **先问一句。** 一次改几十条和点一下不是一回事。 */
    if (!window.confirm('把「' + ((BOARDS[板2] || {}).label || 板2) + '」里 ' + 要改2.length + ' 条设定' +
        (全开2 ? '全部打开' : '全部关掉') + '？\n\n' +
        (全开2 ? '打开之后它们又会进卡。' : '关掉之后它们不进卡 —— 但文件还在，随时能开回来。') +
        '\n\n（按一次撤销就能全退回来）')) return;
    /* 记成**一条** batch —— 撤销栈只留 60 条，推 N 条普通 update 的话前面的会被挤掉 */
    STORE.push({ kind: 'batch', items: 要改2.map(function (x) {
      return { short: x.short, before: { enabled: x.enabled !== false } };
    }) });
    要改2.forEach(function (x) {
      x.enabled = 全开2;
      try { STORE.save(x.short, { enabled: 全开2 }) } catch (err) {}
    });
    render();
    if (typeof 说一句 === 'function') 说一句((全开2 ? '全部打开了：' : '全部关掉了：') + 要改2.length + ' 条');
    return;
  }

  /* ============================================================
     A1 横幅上那两颗按钮
     ------------------------------------------------------------
     「知道了」只关提醒，一个字节都不动；「改回X」按原来的板块 / 细分切回去，
     正文原样带回去（换板块那条路会先把面板里的字收干净）。
     ============================================================ */
  if (el.hasAttribute && el.hasAttribute('data-fp-note-close')) {
    清类提醒();
    render();
    return;
  }
  if (el.hasAttribute && el.hasAttribute('data-fp-back')) {
    var 回 = byShort(STATE.selected);
    var 回板 = el.getAttribute('data-back-board');
    var 回子 = el.getAttribute('data-back-sub');
    /* 作者自己按的退路 —— 别再反着弹一条「格式换了」 */
    清类提醒();
    if (回 && 回板) 换板块(回, 回板, 回子, true);
    return;
  }
  if (el.hasAttribute('data-short')) {
    /* **换条目就要把「动过」交掉**：那条正文已经写进条目了，
       再算「动过」的话，回来时预览会拿字段去盖它刚手写的原文。
       草稿按 short 留着（换回来还在），只把待应用登记的文案跟上。 */
    try { delete FP动过[String(STATE.selected || '')] } catch (e) {}
    STATE.selected = el.getAttribute('data-short');
    try { delete FP动过[String(STATE.selected || '')] } catch (e) {}
    同步待应用登记();
    render();
    return;
  }
  /* **这两个必须排在 data-short 前面。**
     列表项本身带 data-short，锁/删按钮在它里面 ——
     先命中 data-short 的话，点 ✕ 会变成"选中这一条"，删除永远不触发。 */
  if (el.hasAttribute('data-lock')) {
    var lk = byShort(el.getAttribute('data-lock'));
    if (lk) {
      var 现在锁 = !lk.locked;
      if (现在锁 && !window.confirm('锁上「' + lk.title + '」？\n\n锁上之后列表里就不出现 ✕ 了，要删得先解锁。')) return;
      /* **不能走 mutate()。** 它改的是 STATE.selected，
         而列表里点的那条不一定是选中的那条 ——
         结果会是"点了 A 的锁，B 被锁上"。 */
      var 改前 = lk.locked;
      lk.locked = 现在锁;
      STORE.push({ kind: 'update', short: lk.short, before: { locked: 改前 } });
      STORE.save(lk.short, { locked: 现在锁 });
      render();
    }
    return;
  }
  if (el.hasAttribute('data-del')) {
    var de2 = byShort(el.getAttribute('data-del'));
    if (de2 && !de2.locked) {
      var 删草 = FP表单草稿[String(de2.short || '')];
      确认删除({
        标题: '删掉这条设定？',
        说明: '会从这张卡里删掉「' + de2.title + '」' +
          (String(de2.body || '').trim() ? '（正文 ' + String(de2.body).replace(/\s/g, '').length + ' 字）' : '（它本来就没有正文）') +
          (删草 && 删草.脏 ? '。它的表单里还有没应用的改动，删掉会一起丢掉' : '') +
          '。卡里其它设定一条都不动。',
        可撤: '删掉之后可以从「回收站」把它捞回来。',
        确定: '删掉',
        取消: '留着'
      }).then(function (行) {
        if (!行) return;
        try { delete FP表单草稿[String(de2.short || '')] } catch (e0) {}
        try { delete FP动过[String(de2.short || '')] } catch (e1) {}
        同步待应用登记();
        STORE.remove(de2.short);
      });
    }
    return;
  }


  var e = byShort(STATE.selected);
  if (!e) return;

  if (el.hasAttribute('data-preset')) {
    var p = null;
    PRESETS.forEach(function (x) { if (x.id === el.getAttribute('data-preset')) p = x; });
    if (p) {
      var np = normalizeFlags(p.flags);
      var patch = { importance: p.importance, flags: packFlags(np), visibility: np.visibility };
      if (p.board) { patch.board = p.board; patch.sub = p.sub; }
      if (p.flags.indexOf('progress') >= 0 && !e.status) patch.status = 'open';
      mutate(patch);
    }
    return;
  }
  if (el.hasAttribute('data-board')) {
    var nb = el.getAttribute('data-board');
    var 新子 = Object.keys(BOARDS[nb].subs)[0];
    var 旧大类 = 有格式预览() ? 格式预览.大类Of(e.board, e.sub) : '';
    var 新大类 = 有格式预览() ? 格式预览.大类Of(nb, 新子) : '';
    var 做 = function () { mutate({ board: nb, sub: 新子 }); };
    if (旧大类 && 新大类 && 旧大类 !== 新大类) 换类前处理草稿(e.short, 做, 旧大类, 新大类);
    else 做();
    return;
  }
  if (el.hasAttribute('data-sub')) {
    /* 同大类换细分保留草稿；跨大类先问「应用 / 保留 / 放弃」 */
    选子类(e, el.getAttribute('data-sub'));
    return;
  }
  if (el.hasAttribute('data-imp')) { mutate({ importance: parseInt(el.getAttribute('data-imp'), 10) }); return; }
  if (el.hasAttribute('data-flag-set')) {
    var n0 = normalizeFlags(e.flags);
    var v = el.getAttribute('data-flag-set');
    if (TRIGGER_FLAGS.indexOf(v) >= 0) n0.trigger = v; else n0.visibility = v;
    mutate({ flags: packFlags(n0), visibility: n0.visibility });
    return;
  }
  if (el.hasAttribute('data-cond')) {
    var cd0 = (typeof condOf === 'function') ? condOf(e) : { mode: 'none', keywords: [] };
    cd0.mode = el.getAttribute('data-cond');
    mutate({ cond: cd0 });
    return;
  }
  if (el.hasAttribute('data-flag')) {
    var n1 = normalizeFlags(e.flags);
    var f = el.getAttribute('data-flag');
    var i = n1.traits.indexOf(f);
    if (i >= 0) n1.traits.splice(i, 1); else n1.traits.push(f);
    var fp = { flags: packFlags(n1) };
    if (f === 'progress') {
      if (n1.traits.indexOf('progress') >= 0) { if (!e.status) fp.status = 'open'; }
      else fp.status = null;
    }
    mutate(fp);
    return;
  }
});

document.addEventListener('change', function (ev) {
  var id = ev.target.id;
  var e = byShort(STATE.selected);
  if (!e) return;
  if (id === 'f-title') { 题名改了(e, ev.target.value); render(); }
  if (id === 'f-hintuse') mutate({ hintUse: ev.target.checked });
  if (id === 'f-digest') { e.digest = ev.target.value; }
  if (id === 'f-body') {
    /* 手写冲突的三选一还开着时，别让 blur 的 change 抢先把字写进 e.body，
       否则会绕过「应用 / 保留 / 放弃」，变成静默写入。 */
    var 待选草 = FP表单草稿[String(e.short || '')];
    if (待选草 && 待选草.等待选择) return;
    e.body = ev.target.value;
  }

  /* ============================================================
     简单模式的四个下拉条
     ------------------------------------------------------------
     **和上面那几个按钮走同一套改法** —— 只是入口从"点按钮"
     换成了"选下拉"。两条路都在（详细模式还用按钮），
     所以逻辑必须一致，不然同一个选项在两种模式下结果不一样。
     ============================================================ */
    if (id === 'w-board') {
      /* ============================================================
         **换板块要走 reslot**（用户：「改了它（板块），前面的 i 或者 e 或者 c 也要跟着变」）
         ------------------------------------------------------------
         reslot 会：① 换板块 ② 按新板块重新发号（I/E/C）③ 把文件挪到新板块目录。
         一整套流程（先收框、再切、再提醒、最后换 hash 刷新）现在在 换板块() 里，
         这里只把「选中了哪一类」交出去 —— 不要在这儿另抄一遍。
         ============================================================ */
      换板块(e, ev.target.value, '');
      return;
    }
  if (id === 'w-sub') {
    /* 同大类换细分继续保留草稿；跨大类要先问「应用 / 保留 / 放弃」 */
    选子类(e, ev.target.value);
    return;
  }
  if (id === 'w-imp') { mutate({ importance: parseInt(ev.target.value, 10) }); return; }
  if (id === 'w-usage') {
    var nu = normalizeFlags(e.flags);
    nu.trigger = ev.target.value;
    mutate({ flags: packFlags(nu), visibility: nu.visibility });
    return;
  }
});

/* ============================================================
   **下拉条用 change，不是 input。**
   ------------------------------------------------------------
   select 的 `input` 事件在旧浏览器上不一定发；change 才是它的事件。
   而且这里一做就是「整套换掉 + 建设定库条目」，不能每动一下就触发。
   ============================================================ */
document.addEventListener('change', function (ev) {
  /* 开场结构化变量：布尔用固定下拉；高级框失焦后同步上方的结构化表单。 */
  var opVarSelect = ev.target.closest && ev.target.closest('select[data-op-var-value]');
  if (opVarSelect) {
    var opSelectPos = opVarSelect.getAttribute('data-op-var-value').split(':');
    if (setOpeningVarValue(parseInt(opSelectPos[0], 10), parseInt(opSelectPos[1], 10), opVarSelect.value)) {
      STORE.saveOpenings();
      syncOpeningVarsEditor(parseInt(opSelectPos[0], 10));
    }
    return;
  }
  var opAdvanced = ev.target.closest && ev.target.closest('textarea[data-op-vars]');
  if (opAdvanced) {
    /* 失焦只补记草稿和状态；不解析、不写 o.vars、不保存。 */
    var opAdvancedIndex = parseInt(opAdvanced.getAttribute('data-op-vars'), 10);
    opVarsSetDraft(opAdvancedIndex, opAdvanced.value);
    opVarsRefreshStatus(opAdvancedIndex);
    return;
  }
  var s = ev.target.closest && ev.target.closest('[data-r-style]');
  if (!s) return;
  套样式(parseInt(s.getAttribute('data-r-style'), 10), s.value);
});

/* ============================================================
   **变量改名：不级联引用，但必须说一句**（走查 Y4 · 2026-10-26）
   ------------------------------------------------------------
   改名字只换掉变量自己那一格 —— 引用它的地方（正则 / 动态条目代码 /
   词条正文里的 {{变量}}）**一动不动，而且不报错**：
   EJS 里 getvar 拿到空、正则替换不到、注入里那句静默消失。

   **不做自动改名**：正文里同名的普通词也会被一起换掉，作者没法核对。
   只提醒：改动落定（change / 失焦）时数一遍，列出前 5 处。

   为什么要一条 focusin：`input` 事件里 title 已经被写掉了（逐字存），
   那时候再去比对新旧已经是同一个名字。所以进输入框先把原名记下来。
   ============================================================ */
var 变量改名前 = { 位: -1, 名: '' };
try {
  document.addEventListener('focusin', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    var 位 = t.getAttribute('data-vv-title');
    if (位 == null) return;
    var i = parseInt(位, 10);
    var v = (typeof VARS !== 'undefined' && VARS && Array.isArray(VARS.variables)) ? VARS.variables[i] : null;
    变量改名前 = { 位: i, 名: v ? String(v.title || '') : '' };
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute || t.getAttribute('data-vv-title') == null) return;
    var 旧名 = String(变量改名前.名 || '').trim();
    var 新名 = String(t.value || '').trim();
    if (!旧名 || !新名 || 旧名 === 新名) return;
    if (typeof 变量接口 === 'undefined' || !变量接口 || typeof 变量接口.改名提醒 !== 'function') return;
    var 话 = '';
    try { 话 = 变量接口.改名提醒(旧名, 新名, (typeof CARD !== 'undefined' ? CARD : null)) } catch (e) { return }
    /* 没被引用就别出声 —— 大多数改名是干净的。
       有引用就用自绘长文框（toast 只有 2.2 秒，五行字根本读不完）。 */
    if (!话) return;
    if (typeof 弹文本 === 'function') {
      弹文本({ 标题: '改名了，但还有地方用着旧名字', 值: 话, 确定: '知道了' });
    } else if (typeof 说一句 === 'function') 说一句(话);
  });
} catch (e) {}

document.addEventListener('input', function (ev) {
  var id = ev.target.id;
  var e = byShort(STATE.selected);
  if (ev.target.hasAttribute && ev.target.hasAttribute('data-pvta')) { STATE.previewText = ev.target.value; return; }
  /* ============================================================
     **简单模式的两个输入：改完只刷新预览，不整页重绘。**
     ------------------------------------------------------------
     重绘会把光标顶掉 —— 打字打到一半就断了。
     （变量页那个读法下拉当年就是这么栽的。）
     ============================================================ */
  if (ev.target.id === 'sc-say') {
    /* **空串也要存。** 只有存成字符串，生成时才分得清
       「作者清空了」和「作者没动过」（见 造场景代码 里那段）。 */
    CODE_场景参.话 = ev.target.value;
    刷新场景预览();
    return;
  }
  if (ev.target.id === 'sc-val') { CODE_场景参.值 = ev.target.value; 刷新场景预览(); return; }
  if (ev.target.hasAttribute && ev.target.hasAttribute('data-code-entry')) {
    var 输入框 = ev.target;
    var 条 = byShort(输入框.getAttribute('data-code-entry'));
    if (!条 || String(条.id || '') !== 输入框.getAttribute('data-code-owner')) return;
    var 主正文 = STATE.selected === 条.short ? document.getElementById('f-body') : null;
    var 同步主正文 = 主正文 && 主正文.value === 条.body;
    存模板(条, 输入框.value);
    if (同步主正文) 主正文.value = 条.body;
    return;
  }
  /* 状态 / 变量：文字类改完就存，不整页重绘（否则打字被吃掉） */
  if (typeof VARS !== 'undefined') {
  /* 条件方框那三个输入框：改完立刻重算规则（但**不重绘** ——
     重绘会把光标顶掉，正在打字的时候特别难受）。 */
  var vc = ev.target && ev.target.getAttribute ? ev.target : null;
  if (vc) {
    var 键 = null, 位 = null;
    ['data-vcond-when', 'data-vcond-op', 'data-vcond-val'].forEach(function (k) {
      if (vc.hasAttribute && vc.hasAttribute(k)) { 键 = k; 位 = vc.getAttribute(k) }
    });
    if (键) {
      var 段 = String(位).split(':');
      var vIdx = parseInt(段[0], 10), cIdx = parseInt(段[1], 10);
      var vv = VARS.variables[vIdx];
      if (vv && vv.conds && vv.conds[cIdx]) {
        var 字段 = 键 === 'data-vcond-when' ? 'when' : (键 === 'data-vcond-op' ? 'op' : 'value');
        vv.conds[cIdx][字段] = ev.target.value;
        重整规则(vIdx);
        vSaveVars();
        /* 只更新那段预览，不整页重绘 */
        var pre = document.querySelectorAll('.vc2-pre')[vIdx];
        if (pre && !vv.updateRuleManual) pre.textContent = vv.updateRule || '';
      }
      return;
    }
  }

    var va = ['data-vo-name','data-vo-desc','data-vv-title','data-vv-def','data-vv-desc','data-vv-rule','data-vv-min','data-vv-max','data-vv-lowmode','data-vv-lowexpr',
              'data-vw-val','data-vw-when','data-vg-cond'].filter(function (a) {
      return ev.target.hasAttribute && ev.target.hasAttribute(a);
    })[0];
    if (va) {
      var raw = ev.target.getAttribute(va);
      if (va.indexOf('data-vo-') === 0) {
        var oo = VARS.objects[parseInt(raw, 10)];
        if (oo) { if (va === 'data-vo-name') oo.name = ev.target.value; else oo.description = ev.target.value; vSaveVars(); }
      } else if (va === 'data-vv-rule') {
        var vr = VARS.variables[parseInt(raw, 10)];
        if (vr) { vr.updateRule = ev.target.value; vr.updateRuleManual = true; vSaveVars(); }
      } else {
        var p2 = String(raw).split(':');
        var it = VARS.variables[parseInt(p2[0], 10)];
        var k2 = parseInt(p2[1], 10);
        if (it) {
          if (va === 'data-vv-title') it.title = ev.target.value;
          else if (va === 'data-vv-def') {
            if (ev.target.tagName === 'SELECT') return;
            it.defaultValue = ev.target.value;
          }
          else if (va === 'data-vv-desc') it.description = ev.target.value;
          /* 上下限四件套（2026-10-16）：空串 = 不设，一律存成 undefined 而不是 ''，
             免得导出时把空串当成 0。改「下限策略」要重画一次（那个表达式框按它显示/隐藏）。 */
          else if (va === 'data-vv-min') { var mn = String(ev.target.value || '').trim(); it.最小 = mn === '' || !isFinite(Number(mn)) ? undefined : Number(mn); }
          else if (va === 'data-vv-max') { var mx = String(ev.target.value || '').trim(); it.最大 = mx === '' || !isFinite(Number(mx)) ? undefined : Number(mx); }
          else if (va === 'data-vv-lowmode') { it.下限策略 = ev.target.value; vSaveVars(); render(); return; }
          else if (va === 'data-vv-lowexpr') it.下限表达式 = ev.target.value;
          else if (va === 'data-vw-val' && it.writers[k2]) it.writers[k2].value = ev.target.value;
          else if (va === 'data-vw-when' && it.writers[k2]) it.writers[k2].when = ev.target.value;
          else if (va === 'data-vg-cond' && it.gates[k2]) it.gates[k2].cond = ev.target.value;
          vSaveVars();
        }
      }
      return;
    }
  }
  /* 开场结构化变量：保留数字 / 数组的真实类型，只同步高级框；短暂停输入后保存，不整页重绘。 */
  var opVarInput = ev.target.closest && ev.target.closest('[data-op-var-value], [data-op-var-item]');
  if (opVarInput) {
    if (opVarInput.tagName === 'SELECT') return;
    var opValueKey = opVarInput.hasAttribute('data-op-var-item') ? 'data-op-var-item' : 'data-op-var-value';
    var opValuePos = opVarInput.getAttribute(opValueKey).split(':').map(function (x) { return parseInt(x, 10); });
    var opValueOK = opValueKey === 'data-op-var-item'
      ? setOpeningVarArrayItem(opValuePos[0], opValuePos[1], opValuePos[2], opVarInput.value)
      : setOpeningVarValue(opValuePos[0], opValuePos[1], opVarInput.value);
    if (opValueOK) {
      opVarInput.removeAttribute('aria-invalid');
      STORE.scheduleOpeningsSave();
      syncOpeningVarsEditor(opValuePos[0]);
    } else if (opVarInput.type === 'number') {
      opVarInput.setAttribute('aria-invalid', 'true');
    }
    return;
  }
  /* 开场白高级变量：输入只进草稿，不写 o.vars、不保存。 */
  var opVarsInput = ev.target.closest && ev.target.closest('textarea[data-op-vars]');
  if (opVarsInput) {
    var opVarsIndex = parseInt(opVarsInput.getAttribute('data-op-vars'), 10);
    if (opVarsSetDraft(opVarsIndex, opVarsInput.value)) opVarsRefreshStatus(opVarsIndex);
    return;
  }
  /* 开场白：短暂停输入后保存，不整页重绘（否则打字被吃掉） */
  var opAttr = ['data-op-title', 'data-op-body'].filter(function (a) {
    return ev.target.hasAttribute && ev.target.hasAttribute(a);
  })[0];
  if (opAttr) {
    var opIdx = parseInt(ev.target.getAttribute(opAttr), 10);
    var opIt = OPENINGS.items[opIdx];
    if (opIt) {
      if (opAttr === 'data-op-title') opIt.title = ev.target.value;
      else opIt.content = ev.target.value;
      STORE.scheduleOpeningsSave();
    }
    return;
  }
  if (!e) return;
  if (id === 'f-digest') mutateText({ digest: ev.target.value });
  if (id === 'f-hint') mutateText({ hint: ev.target.value });
  /* 手写「详细正文」= 绕过框直接改正文 —— 下面那块的框和预览要按新正文反填，
     否则作者会看到「正文改了、预览没动」，以为预览坏了。 */
  if (id === 'f-body') {
    var 手短 = String(e.short || '');
    var 手草 = FP表单草稿[手短];
    var 手值 = ev.target.value;
    var 手写提交 = function (值) {
      mutateText({ body: 值 });
      /* ============================================================
         **R6-c：在设定库直改「输出格式规定」＝手写**（2026-10-26）
         ------------------------------------------------------------
         这是 R6 本来的病：作者在设定库把这条正文改了，编辑器只写 body、
         不留任何「我改过」的痕迹，下次任何一条正则变动，同步就用自动版
         把他改的顶掉 —— 一句错都不报。

         两条保守：
           · **只在标题命中 `格式条目名` 时打标**：别的条目（人设、物品…）
             不该因为改一次正文就被当成「格式手写」，那会把整个格式同步关掉。
           · **判定为空时不动旧手写**：空有两种来源 ——「作者改回了自动版」
             和「基准拿不到」，这里分不开。宁可继续接管（保持旧手写），
             也不静默解除 —— 解除了的话作者会以为自己的改动生效了。
         ============================================================ */
      try {
        if (e && typeof 格式条目名 !== 'undefined' && e.title === 格式条目名 &&
            typeof 判定格式手写 === 'function') {
          var 判R6c = 判定格式手写(值);
          if (判R6c) REGEX_格式手写 = 判R6c;
        }
      } catch (err3) {}
      重绘格式面板();
      刷新格式应用条(e);
    };
    /* 手写 = 以这里为准 → 面板那份「动过」标记作废。
       不作废的话，重绘出来的预览还是拼出来的那段，把作者手写的盖在下面 ——
       他会以为「我写的不算」。 */
    try { delete FP动过[手短] } catch (err) {}
    /* 表单里还有没应用的改动，作者第一次手写正文 → 先问一句：
       不许静默作废草稿，也不许把草稿静默写进去。 */
    if (手草 && 手草.脏 && !手草.手写问过) {
      手草.手写问过 = true;
      手草.等待选择 = true;
      var 手旧 = String(e.body == null ? '' : e.body);
      问表单草稿('手写正文和未应用的表单改动',
        '你在「表单填写」里改了「' + (手草.大类 || '这条') + '」，还没点「应用表单到正文」。' +
        '现在手写正文：点「去应用」＝先把表单合并进正文（保留这段手写）；' +
        '点「先留着，继续走」＝保留表单草稿，先按手写保存；' +
        '点「丢弃改动」＝不要表单草稿，只留手写；Esc / 点遮罩＝取消，正文回到改之前。',
        手短).then(function (选) {
          /* 用当前那份草稿：弹窗期间若又改过表单，草稿对象会被重建，
             别把「等待选择」清在一个已经作废的旧对象上。 */
          var 现草 = FP表单草稿[手短];
          if (选 === 'cancel') {
            var 回填 = document.getElementById('f-body');
            if (回填) 回填.value = 手旧;
            /* 取消 = 冲突没解决。下次再手写必须重新确认，
               不能靠第一次的「问过」静默把字写进去。 */
            if (现草) { 现草.等待选择 = false; 现草.手写问过 = false; }
            同步待应用登记();
            return;
          }
          if (现草) 现草.等待选择 = false;
          if (选 === 'apply') { 落定草稿选择('apply', 手短, 手值); return; }
          if (选 === 'drop') {
            try { delete FP表单草稿[手短] } catch (e0) {}
            try { delete FP动过[手短] } catch (e1) {}
          }
          手写提交(手值);
          同步待应用登记();
        });
      return;
    }
    /* 没有草稿（或作者已选过「保留」）：照旧以手写为准；脏草稿保留 */
    try { if (!手草 || !手草.脏) delete FP表单草稿[手短] } catch (err4) {}
    手写提交(手值);
  }
  if (id === 'f-title') { 题名改了(e, ev.target.value); }
  /* ============================================================
     **三个问题：点一下就翻成条件**（B52-5 · 2026-10-26）
     ------------------------------------------------------------
     radio 和 select 的 id 全是 `fa-` / `fj-` / `fq-` 开头，统一走一个入口：
     读当前勾选 → 翻译成条件串 → 存进去。
     作者点的是「心动」，卡里存的是 `关系_林玥 到了「心动」`，他永远看不见。

     为什么不在这儿重画：重画会把焦点和展开状态抖一下，
     而这三个问题的结果**不影响当前面板的任何显示**（没有条件框了）。
     ============================================================ */
  if (/^(fa|fj|fq)-/.test(id)) { mutateText(读三问()); return }
  if (id === 'f-cond') { var cd = (typeof condOf === 'function') ? condOf(e) : { mode: 'none', keywords: [] }; cd.keywords = ev.target.value.split('/').map(function (s) { return s.trim(); }).filter(Boolean); mutateText({ cond: cd }); }
});

document.addEventListener('keydown', function (ev) {
  if (ev.target.id === 'kw-input' && ev.key === 'Enter') { ev.preventDefault(); addKeywords(ev.target.value); return; }
  if (ev.target.id === 'kw-input' && ev.key === 'Backspace' && !ev.target.value) {
    var kb = byShort(STATE.selected);
    if (kb && (kb.aliases || []).length) { ev.preventDefault(); var arr = kb.aliases.slice(); arr.pop(); mutate({ aliases: arr }); }
    return;
  }
  if (ev.target.hasAttribute && ev.target.hasAttribute('data-pvta') && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    STATE.previewText = ev.target.value;
    var self = ev.target;
    render();
    if (self && self.focus) { try { self.focus(); } catch (e) {} }
  }
});

document.getElementById('pv-close') && document.getElementById('pv-close').addEventListener('click', function () {});

document.addEventListener('click', function (ev) {
  /* 两个页面各有一个输入框，绝不能 getElementById —— 那会拿到文档里靠前的那个（可能是隐藏的） */
  var runEl = ev.target.closest ? ev.target.closest('[data-rerun]') : null;
  if (runEl) {
    var box = runEl.closest ? runEl.closest('.pv-input') : null;
    var ta = (box && box.querySelector) ? box.querySelector('textarea') : null;
    if (ta) STATE.previewText = ta.value;
    render();
    return;
  }
  if (ev.target.id === 'pv-close') { 切页('author'); return; }
  /* 「去调参数」按钮删了 —— 参数页没了，调参那套也是假的。 */
  if (ev.target.id === 'ovr-reset') { mutate({ ovr: {} }); return; }
  var 事件整理钮 = ev.target.closest && ev.target.closest('[data-event-tidy]');
  if (事件整理钮) { 开事件AI整理(事件整理钮.getAttribute('data-event-tidy')); return; }
  if (ev.target.id === 'undo-btn') { if (STORE.undoLast()) render(); return; }
  var 返回正文 = ev.target.closest && ev.target.closest('[data-code-back]');
  if (返回正文) {
    var 原面板 = 返回正文.closest('.codepanel');
    var 来源条 = byShort(原面板.dataset.codeParent);
    var 源编号 = 返回正文.parentElement.querySelector('[data-code-entry]').dataset.codeEntry;
    var 新面板 = document.createElement('template');
    新面板.innerHTML = 来源条 ? codePanel(来源条) : '';
    var 触发 = Array.from(新面板.content.querySelectorAll('[data-goto-code]')).find(el => el.dataset.gotoCode === 源编号);
    原面板.replaceWith(新面板.content);
    (触发 || document.getElementById('f-title'))?.focus({preventScroll:true});
    return;
  }
  var gcEl = ev.target.closest && ev.target.closest('[data-goto-code]');
  if (gcEl) {
    var 面板 = gcEl.closest('.codepanel');
    var 模板 = byShort(gcEl.dataset.gotoCode);
    if (!面板 || !模板) return;
    面板.innerHTML = '<button type="button" class="rbtn" data-code-back>返回上一处</button>' +
      '<strong>' + esc(模板.title) + '</strong>' + 模板正文输入框(模板, false);
    面板.querySelector('textarea').focus({preventScroll:true});
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-variable-back]')) {
    返回引用来源();
    return;
  }
  var gvEl = ev.target.closest ? ev.target.closest('[data-govar]') : null;
  if (gvEl) {
    var 根 = gvEl.closest('.statepanel');
    if (!根 || !根.dataset) return;
    var id = gvEl.getAttribute('data-variable-id');
    if (!id || !VARS.variables.some(v => v.id === id)) { 说一句('这个变量已不存在'); return; }
    var 次序 = Array.from(根.querySelectorAll('[data-variable-id]')).filter(el => el.dataset.variableId === id).indexOf(gvEl);
    引用变量编辑 = {根:根, id:id, 次序:次序, 条目:根.dataset.stateEntry, 选择:STATE.selected, 模式:STATE.mode, 工程:STORE.project};
    重画引用变量();
    根.querySelector('[data-vv-title]').focus();
    return;
  }
  /* ============================================================
     从页面的「?」跳到新手教程那一节
     ------------------------------------------------------------
     用户：「在相应的页面进行链接，当有人点相应页面的问号时，
            提示教程并跳转到教程。」
     ============================================================ */

  /* ============================================================
     教程页「加分项」那四条：点一下就跳到那一页
     ------------------------------------------------------------
     `data-gopage` 只做一件事：换页（走 `切页()`，和顶栏标签同一个路子）。
     **不要拿 `data-goto` 顶替** —— 那个是「在制卡页里选中某个条目」，
     套上去会跳到某条条目的编辑框，不是那一页。
     ============================================================ */
  var gpEl = ev.target.closest ? ev.target.closest('[data-gopage]') : null;
  if (gpEl) { 切页(gpEl.getAttribute('data-gopage')); return; }

  /* 「试一下」里换一段开场白看。**只动看哪一段，不动卡里的东西。** */
  var 换段 = ev.target.closest ? ev.target.closest('[data-cvopen]') : null;
  if (换段) { 试开场第几段 = Number(换段.getAttribute('data-cvopen')) || 0; renderPreview(); return; }
  /* ============================================================
     **口二：整张卡预览页出卡（2026-10-26）**
     ------------------------------------------------------------
     转调 GAL套件.导出交付包 —— 和制卡页那颗是同一份实现（判据 / 文案 / 地址
     都只有那一处），别在这儿另写中转下载。离线 / 没下载器 / 服务端报错
     都由它自己说清楚。
     ============================================================ */
  var 出卡们 = ev.target.closest ? ev.target.closest('[data-pv-deliver]') : null;
  if (出卡们) {
    try {
      if (typeof GAL套件 === 'undefined' || !GAL套件 || typeof GAL套件.导出交付包 !== 'function') {
        说一句('这个版本没有出卡入口（GAL套件 没加载）—— 刷新一下页面再试');
      } else GAL套件.导出交付包();
    } catch (ePV) { 说一句('出卡出错：' + ((ePV && ePV.message) || ePV)) }
    return;
  }
  /* ============================================================
     教程：跳过 / 重新看一遍
     ------------------------------------------------------------
     状态存本机（localStorage['guide.skip']），**不入卡** ——
     「你怎么看」不进工程。跳过去直接落到「一键制卡」；
     回来时还是这一页 —— 顶栏那个第二级「新手教程」一直都在。
     ============================================================ */
  var gsk = ev.target.closest
    ? (ev.target.closest('[data-guide-skip]') || ev.target.closest('[data-guide-back]'))
    : null;
  if (gsk) {
    var 跳过 = gsk.hasAttribute('data-guide-skip');
    if (typeof 记跳过教程 === 'function') 记跳过教程(跳过);
    切页(跳过 ? 'make' : 'guide');
    return;
  }
  var 教程 = ev.target.closest ? ev.target.closest('[data-tut]') : null;
  if (教程) { 跳到教程(教程.getAttribute('data-tut')); return; }
  /* ============================================================
     **「去这一页 →」原来点了没反应。**
     ------------------------------------------------------------
     教程每节（和每一步）的 data-goto 传的是**页面名**
     （make / apps / vars / code …），而这里一律当条目 short 交给
     jumpTo() —— byShort 拿不到就 return false，什么都不发生，
     而且不报错。现在先认页面名（以标签栏上的 mode-btn 为准，
     那是「工作室有哪些页」的唯一真源），认不出再当条目 short。
     ============================================================ */
  var goEl = ev.target.closest ? ev.target.closest('[data-goto]') : null;
  if (goEl) {
    var 去哪 = goEl.getAttribute('data-goto');
    if (已知页面(去哪)) {
      切页(去哪);
      return;
    }
    jumpTo(去哪);
    return;
  }
  /* 收起 / 重新展开错误框 */
  if (ev.target.id === 'err-close') { ERR_HIDDEN = true; showErrors(); return; }
  if (ev.target.id === 'err-fab') { ERR_HIDDEN = false; showErrors(); return; }

  if (ev.target.id === 'err-retry') {
    GLOBAL_ERRORS = [];
    render();
    return;
  }
  if (ev.target.id === 'err-copy') {
    var bar = document.getElementById('errbar');
    var txt = bar ? bar.innerText : '';
    var done = function () { var b2 = document.getElementById('err-copy'); if (b2) b2.textContent = '已复制'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, done);
    else { var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e3) {} ta.remove(); done(); }
    return;
  }
  /* ---------------- 开场白 ---------------- */
  /* ---------------- 关系图（入口已撤，代码留在 prototype/graph.js） ---------------- */
  var gto = ev.target.closest ? ev.target.closest('[data-goto]') : null;
  if (gto) { jumpTo(gto.getAttribute('data-goto')); return; }
  var gnEl = ev.target.closest ? ev.target.closest('[data-gnode]') : null;
  if (gnEl) { GRAPH.sel = GRAPH.sel === gnEl.getAttribute('data-gnode') ? '' : gnEl.getAttribute('data-gnode'); render(); return; }
  var gf = ev.target.closest ? ev.target.closest('[data-gfold]') : null;
  if (gf) { var fb = gf.getAttribute('data-gfold'); GRAPH.fold[fb] = !GRAPH.fold[fb]; render(); return; }

  /* 守卫：不许把东西全关掉 —— 全关了什么也看不了 */
  function keepIfAny(nextMod, nextSub) {
    var any = CARD.entries.some(function (e) {
      if (nextMod[e.board] === false) return false;
      return nextSub[e.board + '/' + e.sub] !== false;
    });
    if (any) { GRAPH.mod = nextMod; GRAPH.sub = nextSub; }
    render(); return;
  }

  var gs2 = ev.target.closest ? ev.target.closest('[data-gsub]') : null;
  if (gs2) {
    var k = gs2.getAttribute('data-gsub');
    var ns = Object.assign({}, GRAPH.sub);
    ns[k] = GRAPH.sub[k] === false;
    return keepIfAny(GRAPH.mod, ns);
  }

  var gmBtn = ev.target.closest ? ev.target.closest('[data-gmod]') : null;
  if (gmBtn) {
    var b = gmBtn.getAttribute('data-gmod');
    var nm = Object.assign({}, GRAPH.mod);
    nm[b] = GRAPH.mod[b] === false;
    /* 重新打开板块时，把它下面的子板块开关一并清掉，不然看不到东西 */
    var ns2 = Object.assign({}, GRAPH.sub);
    if (nm[b] !== false) Object.keys(ns2).forEach(function (kk) { if (kk.indexOf(b + '/') === 0) delete ns2[kk] });
    return keepIfAny(nm, ns2);
  }

  if (ev.target.closest && ev.target.closest('#gr-allmod')) {
    GRAPH.mod = { entity: true, event: true, concept: true }; GRAPH.sub = {}; render(); return;
  }

  if (ev.target.closest && ev.target.closest('#gr-reset, #gr-reset2, #gr-reset3')) { GRAPH.pos = {}; render(); return; }
  var gsel = ev.target.closest ? ev.target.closest('[data-gsel]') : null;
  if (gsel) { GRAPH.sel = gsel.getAttribute('data-gsel'); render(); return; }
  if (ev.target.closest && ev.target.closest('#gnode-act')) {
    if (GRAPH.sel) jumpTo(GRAPH.sel);
    return;
  }
  if (ev.target.closest && ev.target.closest('#gr-unsel')) { GRAPH.sel = ''; render(); return; }
  if (ev.target.closest && ev.target.closest('#gr-zin')) { GRAPH.view.k = Math.min(4, GRAPH.view.k * 1.25); render(); return; }
  if (ev.target.closest && ev.target.closest('#gr-zout')) { GRAPH.view.k = Math.max(0.35, GRAPH.view.k / 1.25); render(); return; }
  if (ev.target.closest && ev.target.closest('#gr-zfit')) { GRAPH.view = { k: 1, x: 0, y: 0 }; render(); return; }
  if (ev.target.closest && ev.target.closest('#gr-code')) { GRAPH.showCode = !GRAPH.showCode; render(); return; }
  if (ev.target.closest && ev.target.closest('#gr-vars')) { GRAPH.showVars = !GRAPH.showVars; render(); return; }

  /* ---------------- 代码 / EJS ---------------- */
  var csel = ev.target.closest ? ev.target.closest('[data-code-sel]') : null;
  if (csel) { CODE_SEL = csel.getAttribute('data-code-sel'); render(); return; }

  /* ============================================================
     变量 → 条件 → 条目：从变量直接建一条动态条目
     ------------------------------------------------------------
     用户：「变量→条件→条目，这在变量建立的时候就要有这些选择。」
     ============================================================ */
  if (ev.target.closest && ev.target.closest('[data-vmk]')) {
    var vmk = ev.target.closest('[data-vmk]').getAttribute('data-vmk').split(':');
    var vv0 = VARS.variables[parseInt(vmk[0], 10)];
    if (vv0 && vmk[1] === '剧情') {
      切页('story', function () {
        说一句('已到第四步：点剧情连线上的「改这条线」设置显示条件；没有选项先点「玩家剧情选择」。');
      }, 1);
    } else if (vv0) {
      从变量建条目(vv0, vmk[1]);
    }
    return;
  }

  /* ============================================================
     **新建控制器面板：展开 / 换方式 / 挑变量 / 建**
     ------------------------------------------------------------
     用户：「控制器那一栏，怎么只能看到灯塔状态，也要有其他变量或者
            模块选择啊？」

     原来只有一个按钮，点了直接建一条空白模板 —— 想在模板里用某个变量，
     得自己跑回变量页把名字抄过来。

     现在点了先展开：**要哪种 → 用哪个变量 → 建**。变量就列在那儿，
     点一下它把第一段代码替你写好（状态栏那种 / 条件出现那种）。
     ============================================================ */
  /* ============================================================
     **简单模式：选场景 / 换东西 / 换判断 / 一键建好**
     ------------------------------------------------------------
     用户：「简单模式里面要一键配置各种功能⋯⋯都要有相应的代码
            出现在旁边的文本框里，给作者展示这些都是要注入卡中的。」

     除了「一键建好」之外，改任何一个选择都只需要重画 ——
     作者在右边实时看到「它会变成卡里的什么」。
     ============================================================ */
  var sc跳 = ev.target.closest ? ev.target.closest('[data-scjump]') : null;
  if (sc跳) {
    /* 详细模式里点场景卡：切到简单模式，并把这一张选好 */
    CODE_场景 = sc跳.getAttribute('data-scjump');
    CODE_场景参 = {};
    STATE.ui = 'simple';
    render();
    说一句('切到简单模式了 —— 这一张已经选好');
    return;
  }

  var sc卡 = ev.target.closest ? ev.target.closest('[data-sc]') : null;
  if (sc卡) {
    CODE_场景 = sc卡.getAttribute('data-sc');
    /* 换场景时把参数清掉 —— 上个场景挑的变量对不上新的那张卡 */
    CODE_场景参 = {};
    render();
    return;
  }
  var sc名 = ev.target.closest ? ev.target.closest('[data-scname]') : null;
  if (sc名) {
    /* ============================================================
       **点中的那个再点一下 = 取消。**
       ------------------------------------------------------------
       用户：「文字里有某个词这一条，怎么点了右上的变量，不能取消？」

       原来选中之后没有任何办法退回去 —— 只能换一个，不能一个都不选。
       比较时要连类别一起比：同名可以有两个（变量一个、设定一个）。
       ============================================================ */
    var 点名的 = sc名.getAttribute('data-scname');
    var 点类 = sc名.getAttribute('data-scclass') || '';
    var 已选中 = (CODE_场景参.名 === 点名的) &&
      ((CODE_场景参.类 || '') === 点类 || (!CODE_场景参.类 && 点类 === '变量'));
    if (已选中) {
      CODE_场景参.名 = '';
      CODE_场景参.类 = '';
      CODE_场景参.变量ID = '';
      说一句('取消掉了');
    }
    else {
      CODE_场景参.名 = 点名的;
      /* 同名可以有两个（变量 + 设定），所以类别一起记 ——
          只记名字的话查找会认错那一个。 */
      CODE_场景参.类 = 点类;
      CODE_场景参.变量ID = sc名.getAttribute('data-scvar-id') || '';
    }
    /* **这两个不能少。** 我按行替换那段的时候把它们一起删掉了 ——
       表现是「点了有反应（参变了），但界面纹丝不动」。 */
    render();
    return;
  }
  var sc名2 = ev.target.closest ? ev.target.closest('[data-scname2]') : null;
  if (sc名2) {
    var 二点的 = sc名2.getAttribute('data-scname2');
    if (CODE_场景参.二名 === 二点的) { CODE_场景参.二名 = ''; CODE_场景参.二类 = ''; 说一句('取消掉了'); }
    else {
      CODE_场景参.二名 = 二点的;
      CODE_场景参.二类 = sc名2.getAttribute('data-scclass2') || '';
    }
    render();
    return;
  }

  /* 类型配不上时，一键换到合适的那张卡 */
  var sc换 = ev.target.closest ? ev.target.closest('[data-scswitch]') : null;
  if (sc换) {
    var 去 = 找场景(sc换.getAttribute('data-scswitch'));
    CODE_场景 = sc换.getAttribute('data-scswitch');
    CODE_场景参 = {};
    render();
    说一句(去 ? ('换成「' + 去.n + '」了 —— 它能用这个变量') : '换过去了');
    return;
  }

  /* ============================================================
     **「+ 新建变量」和「+ 新建一条引用设定」。**
     ------------------------------------------------------------
     用户：「那些变量怎么是固定个数？不能自行添加吗？」
                 「哪一条设定里面的条目，又是从哪里新建的？」

     两个都是对的：选择器只列已有的，**没告诉你缺的该怎么加**。
     变量页其实有「加一个变量」（#vv-add），只是这儿没有路过去。
     ============================================================ */
  var 新变量键 = ev.target.closest ? ev.target.closest('[data-scmkvar]') : null;
  if (新变量键) {
    var 新变量行 = 新变量键.closest('.sc-newrow');
    var 新变量根 = 新变量键.closest('#editor, #code') || 新变量行;
    if (!新变量根 || !VARS || !VARS.objects || !STORE || !STORE.project ||
        !STORE.vault || !STATE || !CARD || !CODE_场景 || !CODE_场景参) return;
    var 原项目 = STORE.project, 原仓库 = STORE.vault;
    var 原模式 = STATE.mode, 原选中 = STATE.selected;
    var 原卡 = CARD, 原场景 = CODE_场景, 原参 = CODE_场景参;
    var 新变量仍有效 = function () {
      return !!STORE && STORE.project === 原项目 && STORE.vault === 原仓库 &&
        !!STATE && STATE.mode === 原模式 && STATE.selected === 原选中 &&
        CARD === 原卡 && CODE_场景 === 原场景 && CODE_场景参 === 原参 &&
        新变量根 !== document.body && 新变量根.isConnected;
    };
    if (!新变量仍有效()) return;
    变量就地表单.打开(新变量根, {
      rows: [{ title: '', objectId: '', type: 'number', defaultValue: 0, description: '' }],
      groups: VARS.objects,
      isCurrent: 新变量仍有效,
      save: createAuthorVariables,
      onSaved: function (回执) {
        if (!新变量仍有效()) return;
        var 项 = 回执 && Array.isArray(回执.items) ? 回执.items[0] : null;
        var 新id = 项 && 项.id != null ? 项.id : null;
        var v = null;
        if (新id != null) {
          (VARS.variables || []).some(function (x) {
            if (x && String(x.id) === String(新id)) { v = x; return true; }
            return false;
          });
        }
        if (!v) {
          alert('变量已创建，但未找到对应变量，请刷新后重试。');
          return;
        }
        CODE_场景参.名 = authorVariablePath(v.title, v.objectId, VARS.objects);
        CODE_场景参.类 = '变量';
        CODE_场景参.变量ID = v.id;
        render();
      },
      onCancel: function () {}
    });
    return;
  }

  if (ev.target.closest && ev.target.closest('[data-scmkref]')) {
    var 建引 = STORE.create('concept', 'code', {
      id: '', short: '', title: '新设定', board: 'concept', sub: 'code', importance: 5,
      visibility: 'public', status: null, aliases: [], digest: '给控制器读的一段数据',
      /* 正文就是「被搬过去的那段字」本身。写个占位，作者进去改。 */
      body: '（这里写要被搬过去的那段字。它就是数据本身，可以只是一句话或者一个数字。）',
      flags: ['ondemand', 'public'], links: [], media: [], ovr: {},
      cond: { mode: 'none', keywords: [] },
      /* 保留旧叫法的「引用设定」角色只是为了不注入、省上下文；
         0.3.5 起普通设定也能被 getwi 按标题/完整路径读。 */
      content: { mode: 'ejs', role: 'ejs_reference' }, scene_anchor: { locations: [], carriers: [] }
    });
    var 收 = function (e) {
      if (!e) return;
      /* 建完跳去写正文 —— 「引用设定」的正文就是要搬过去的东西，
         不写的话它搬过去是空的。 */
      jumpTo(e.short);
      说一句('建好了 —— 下面那个「正文」框里写它要搬过去的内容');
    };
    if (建引 && 建引.then) 建引.then(收); else 收(建引);
    return;
  }

  var sc判 = ev.target.closest ? ev.target.closest('[data-scjudge]') : null;
  if (sc判) {
    CODE_场景参.判 = sc判.getAttribute('data-scjudge');
    render();
    return;
  }
  /* ============================================================
     **「改回默认那句」。**
     ------------------------------------------------------------
     把「作者动过这个框」的痕迹抹掉，生成时就又落回默认话。

     **它得待在 click 监听器里。** 我第一版塞进了上面那个 input 监听器 ——
     按钮发的是 click，永远不会走到那儿：点了没反应，
     重画之后框里还是空的。
     ============================================================ */
  if (ev.target.closest && ev.target.closest('#sc-sayreset')) {
    delete CODE_场景参.话;
    render();
    说一句('改回默认那句了 —— 框里又变回它自带的那句');
    return;
  }

  if (ev.target.closest && ev.target.closest('#sc-copy')) {
    var 码块 = document.getElementById('sc-code');
    var 文 = 码块 ? String(码块.textContent || '') : '';
    if (!文) { 说一句('还没生成代码'); return; }
    /* **两条路都试。** navigator.clipboard 在 http 下可能没有
       （它是安全上下文才给的），所以留一条 textarea 的老路。 */
    var 成了 = function () { 说一句('代码复制好了') };
    var 没成 = function () {
      try {
        var 临时 = document.createElement('textarea');
        临时.value = 文;
        document.body.appendChild(临时);
        临时.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(临时);
        说一句(ok ? '代码复制好了' : '没复制成 —— 手动选中那段代码吧');
      } catch (e) { 说一句('没复制成 —— 手动选中那段代码吧') }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(文).then(成了, 没成) } catch (e) { 没成() }
    } else 没成();
    return;
  }

  if (ev.target.closest && ev.target.closest('#sc-build')) {
    var 建场景 = 一键建场景();
    if (建场景) 说一句('建好了 —— 正文在下面，接着改就行');
    return;
  }

  if (ev.target.closest && ev.target.closest('[data-cnew]')) {
    CODE_NEW = !CODE_NEW;
    render();
    return;
  }
  var cn主 = ev.target.closest ? ev.target.closest('[data-cnew主]') : null;
  if (cn主) {
    CODE_NEW主 = cn主.getAttribute('data-cnew主');
    render();
    return;
  }
  var cn式 = ev.target.closest ? ev.target.closest('[data-cnew式]') : null;
  if (cn式) {
    CODE_NEW式 = cn式.getAttribute('data-cnew式');
    render();
    return;
  }
  var cnv = ev.target.closest ? ev.target.closest('[data-cnewvar]') : null;
  if (cnv) {
    var 挑的 = cnv.getAttribute('data-cnewvar');
    建控制器('变量', CODE_NEW式, 挑的);
    说一句('建了一条 —— 围绕变量「' + 挑的 + '」，' + CODE_NEW式);
    return;
  }
  var cne = ev.target.closest ? ev.target.closest('[data-cnewent]') : null;
  if (cne) {
    var 挑条 = cne.getAttribute('data-cnewent');
    建控制器('设定', CODE_NEW式, 挑条);
    说一句('建了一条 —— 围绕设定「' + 挑条 + '」，' + CODE_NEW式);
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-cnewblank]')) {
    建控制器('', '', '');
    说一句('建了一条空白控制器');
    return;
  }

  if (ev.target.closest && ev.target.closest('#code-new')) {
    /* ============================================================
       **默认模板原来写的是 `variables.get("血量")` —— 那是错的。**

       `variables` 就是那份变量对象本身，没有 .get 方法 ——
       那行会直接抛 `variables.get is not a function`，
       **每新建一个控制器，一跑就炸。**

       读变量该用 `getvar(名字, { defaults: … })`（同步，直接拿到值）。
       我把 ElecKoi 的渲染器抄下来跑过，确认这个写法是对的。
       ============================================================ */
    var neBody = ['<%',
      '  /* 这里写每轮都要算一遍的东西。读变量用 getvar。 */',
      '  var 血量 = getvar("血量", { defaults: 100 });',
      '%>',
      '【状态】血量 <%= 血量 %>【/状态】'].join(String.fromCharCode(10));
    STORE.create('concept', 'code', {
      id: '', short: '', title: '新控制器', board: 'concept', sub: 'code', importance: 5,
      visibility: 'public', status: null, aliases: [], digest: '每轮算出来的东西',
      /* ============================================================
         **默认必须是「按需查询」（ondemand），不能是 keyword。**
         ------------------------------------------------------------
         原来是 `['keyword', 'public']` —— 而 EJS 条目的关键词
         在导出时会被**清空**（projectEntryCore：`isEjs ? [] : …`），
         于是 keyword 这条路永远匹配不上，
         运行时那句 `.filter(readStrategy !== 'keyword' || 命中)`
         把它**整条滤掉** —— 新建的控制器永远不渲染。

         （和「常驻」那个坑是同一个病根：EJS 只有「按需查询」是对的。）
         ============================================================ */
      body: neBody, flags: ['ondemand', 'public'], links: [], media: [], ovr: {},
      cond: { mode: 'none', keywords: [] },
      content: { mode: 'ejs', role: 'standard' }, scene_anchor: { locations: [], carriers: [] }
    });
    return;
  }

  /* 关联传播深度：0 = 关，1-3 = 往下带几层。
     **要用 mutateEntry 指名道姓** —— 用 mutate() 会改「当前选中那条」，
     而这张表里每一行都是别的条目。（这个 bug 真发生过：点了没反应。） */
  /* 开场白：统一拉大拉小输入框 */
  var opsz = ev.target.closest ? ev.target.closest('[data-op-size]') : null;
  if (opsz) {
    OP_SIZE.id = opsz.getAttribute('data-op-size');
    try { localStorage.setItem('eleckoi.opRows', OP_SIZE.id) } catch (e) {}
    render();
    return;
  }

  var rl = ev.target.closest ? ev.target.closest('[data-relay]') : null;
  if (rl) {
    var 值 = String(rl.getAttribute('data-relay')).split(':');
    var 深 = Math.max(0, Math.min(3, parseInt(值[1], 10) || 0));
    mutateEntry(值[0], { recursionDepth: 深 });
    return;
  }

  if (ev.target.closest && ev.target.closest('#code-fix')) {
    var fixList = codeAutoFix();
    if (!fixList.length) { 说一句('没有了 —— 内容类型都和正文对得上'); return; }
    var f0 = fixList[0];
    STATE.selected = f0.e.short;
    mutate({ content: { mode: f0.mode, role: f0.role } });
    /* **改完要说一声。** 原来一声不响，作者只看到清单里少了一个，
       不知道刚才那一下改了什么、还剩几条。 */
    说一句('「' + f0.e.title + '」改成 ' + (f0.mode === 'ejs' ? '会跑的模板（EJS）' : '普通设定') +
      (fixList.length > 1 ? '　—— 还有 ' + (fixList.length - 1) + ' 条' : '　—— 这是最后一条'));
    return;
  }

  /* ---------------- 状态 / 变量 ---------------- */
  function vIdx(s) { var a = String(s).split(':'); return [parseInt(a[0], 10), a[1] === undefined ? -1 : parseInt(a[1], 10)]; }
  function vSave() { STORE.saveVars(); }
  function vItem(i) { return VARS.variables[i]; }
  function vDel(arr, i) { var a = (arr || []).slice(); a.splice(i, 1); return a; }

  /* ============================================================
     加一个对象 / 加一个变量
     ------------------------------------------------------------
     **点了确实加了，但看起来像没反应。** 原因是位置：
     按钮在那一区的标题旁边，新条目加在列表**末尾** ——
     对象/变量一多，新行就落在视野之外，屏幕上什么都没动。

     实测确认过：内存和服务器都真的加上了（对象 1→2，变量 5→6），
     纯粹是"没有反馈"。所以这里加三件事：
       ① 滚到新条目（放进视野中间）
       ② 闪一下（告诉眼睛"是它"）
       ③ 光标落到名字框里（接下来本来就要打字）
     ============================================================ */
  if (ev.target.closest && ev.target.closest('#vo-add')) {
    VARS.objects.push(newVarObject());
    vSave(); render();
    亮出新加的行('.vobjrow');
    return;
  }
  if (ev.target.closest && ev.target.closest('#vv-add')) {
    /* **加到最上面。** 和简单模式一致 —— 用户要的就是「加完看得见」。
       加在末尾的话变量一多就要往下翻。 */
    VARS.variables.unshift(newVarItem());
    vSave(); render();
    /* **索引是 0。** 上面改成了 unshift（加到最上面），
       再按 length-1 找就找到最后一个旧变量去了。 */
    亮出新加的行('#vcard-0');
    return;
  }

  /* ============================================================
     变量页：简单模式那些控件
     ============================================================ */
  /* （那个自造的「模式」开关删了 —— 用顶部那个「界面密度」，见 variables.js。） */
  /* ============================================================
     钉 / 取消钉：把模板放进或拿掉上面那排「常用」
     ------------------------------------------------------------
     **必须排在 data-vtpl 前面。** 星是长在按钮里面的，
     先命中 data-vtpl 的话，点星会变成「加一个变量」。

     钉只影响上不上那一排，**下面下拉里照样是全的**。
     ============================================================ */
  /* 「从卡里认出变量」那一段。**每个动作只做一件事**，做完就 return。 */
  /* 「让 AI 看看变量名」那一段 */
  if (ev.target.closest && ev.target.closest('[data-vai-go]')) { AI改名开始(); return; }
  if (ev.target.closest && ev.target.closest('[data-vai-apply]')) { AI改名应用(); return; }
  if (ev.target.closest && ev.target.closest('[data-vai-close]')) { AI改名关掉(); return; }
  if (ev.target.closest && ev.target.closest('[data-vai-undo]')) { AI改名改回去(); return; }
  if (ev.target.closest && ev.target.closest('[data-vai-none]')) {
    Object.keys(VAIRENAME.勾).forEach(function (k) { VAIRENAME.勾[k] = false });
    render(); return;
  }
  /* **只翻状态，不整页重绘**（重绘会把勾选框换掉、滚动跳走）。 */
  var vaiPick = ev.target.closest ? ev.target.closest('[data-vai-pick]') : null;
  if (vaiPick) {
    VAIRENAME.勾[vaiPick.getAttribute('data-vai-pick')] = !!vaiPick.checked;
    var 计 = (VAIRENAME.建议 || []).filter(function (s) { return VAIRENAME.勾[s.id] }).length;
    var b2 = document.querySelector('[data-vai-apply]');
    if (b2) { b2.disabled = !计; b2.textContent = 计 ? '改这 ' + 计 + ' 个' : '一条都没勾'; }
    return;
  }
  var vaiRef = ev.target.closest ? ev.target.closest('[data-vai-ref]') : null;
  if (vaiRef) { VAIRENAME.改引用 = !!vaiRef.checked; return; }

  /* 「连没初始值的也勾上」/「全不勾」*/
  /* 一键制卡那几个按钮 */
  /* 动态条目的 AI 辅助 */
  /* ============================================================
     **设定库页：每条的开 / 关。**
     ------------------------------------------------------------
     用户：「设定库怎么设定每个词条的关闭和打开，这上面没按钮。
            还需要一键全关和一键全开。」

     **按钮在 <summary> 里** —— 不拦的话点它会连带展开/收起那一行。
     `preventDefault()` 正好挡住 details 的默认动作（就是那个切换）。
     顺带 stopPropagation：别让冒泡把事件带给别的处理器。
     ============================================================ */
  var 开钮 = ev.target.closest ? ev.target.closest('[data-eke-toggle]') : null;
  if (开钮) {
    ev.preventDefault();
    ev.stopPropagation();
    var 短 = 开钮.getAttribute('data-eke-toggle');
    var 条 = byShort(短);
    if (条) mutateEntry(短, { enabled: 条.enabled === false }, {});
    return;
  }
  var 全钮 = ev.target.closest ? ev.target.closest('[data-eke-all]') : null;
  if (全钮) {
    ev.preventDefault();
    ev.stopPropagation();
    var 全开 = 全钮.getAttribute('data-eke-all') === 'on';
    /* **要动手的那几条。**
       全开 → 挑出现在关着的（enabled === false）；
       全关 → 挑出现在开着的（enabled !== false）。
       原来这里写的是 `{ enabled: !全开 }` —— **反了**，
       点「全部打开」会变成全部关掉。（写完就对一下方向。） */
    var 要改 = CARD.entries.filter(function (x) { return (x.enabled === false) === 全开 });
    if (!要改.length) return;
    if (!window.confirm('把 ' + 要改.length + ' 条设定' + (全开 ? '全部打开' : '全部关掉') + '？' + '\n\n' +
        (全开 ? '打开之后它们又会进卡。' : '关掉之后它们不进卡 —— 但文件还在，随时能开回来。') +
        '\n\n（按一次撤销就能全退回来）')) return;
    /* ============================================================
       **记成一条撤销记录，不是 N 条。**
       ------------------------------------------------------------
       撤销栈只留 60 条 —— 200 条的话前面的直接被挤掉，退不回去；
       而且那样得按 200 次撤销才退得干净。
       ============================================================ */
    var 明细 = 要改.map(function (x) {
      /* **记的是「原来那个值」，不是「原来关不关」。**
         写错成 `x.enabled === false` 的话：条目本来是开着的 → 记下 false
         → 撤销时又把它设成 false → **关掉的退不回来。**（真写错过一次） */
      return { short: x.short, before: { enabled: x.enabled !== false } };
    });
    STORE.push({ kind: 'batch', items: 明细 });
    /* 值改在内存里，再逐条落盘 —— **每条都 render() 的话 200 条要重画 200 次** */
    要改.forEach(function (x) {
      x.enabled = 全开;
      try { STORE.save(x.short, { enabled: 全开 }) } catch (e) {}
    });
    render();
    if (typeof 说一句 === 'function') 说一句((全开 ? '全部打开了：' : '全部关掉了：') + 要改.length + ' 条');
    return;
  }

  if (ev.target.closest && ev.target.closest('[data-cai-go]')) { 让AI看动态条目(); return; }
  if (ev.target.closest && ev.target.closest('[data-cai-build]')) { 建AI动态条目(); return; }
  if (ev.target.closest && ev.target.closest('[data-cai-close]')) { 关掉AI动态(); return; }
  if (ev.target.closest && ev.target.closest('[data-cai-none]')) {
    Object.keys(CODEAI.勾).forEach(function (kk) { CODEAI.勾[kk] = false });
    render(); return;
  }
  var caiPick = ev.target.closest ? ev.target.closest('[data-cai-pick]') : null;
  if (caiPick) {
    CODEAI.勾[caiPick.getAttribute('data-cai-pick')] = !!caiPick.checked;
    var 计2 = (CODEAI.建议 || []).filter(function (s) { return CODEAI.勾[s.标题] }).length;
    var b3 = document.querySelector('[data-cai-build]');
    if (b3) { b3.disabled = !计2; b3.textContent = 计2 ? '建这 ' + 计2 + ' 条' : '一条都没勾'; }
    return;
  }

  /* 「挑状态栏 / 马上试玩 / 去应用页」那三个按钮随那一块一起去掉了（2026-10-16）。 */
  if (ev.target.closest && ev.target.closest('[data-make-go]')) { 一键制卡开始(); return; }
  if (ev.target.closest && ev.target.closest('[data-make-write]')) { 一键制卡写(); return; }
  /* 已写入之后：只补新增 / 变更的那几条（增量，不是整份重写） */
  if (ev.target.closest && ev.target.closest('[data-make-writeadd]')) { 一键制卡写增量(); return; }
  /* 已写入之后：整份再写一遍（老行为，先确认后果） */
  if (ev.target.closest && ev.target.closest('[data-make-rewrite]')) { 一键制卡重写全部(); return; }
  if (ev.target.closest && ev.target.closest('[data-make-drop]')) { 一键制卡不要了(); return; }
  if (ev.target.closest && ev.target.closest('[data-make-back]')) { 一键制卡不要了(); return; }
  /* **结果页上的两个按钮。**
     「切过去看」= **在本标签页里换过去** —— 用户明确要求过：
     「不要跳到微软浏览器，就留在火狐的」。所以这里不调服务端去开浏览器，
     就一句 location.href。 */
  var mkGoto = ev.target.closest ? ev.target.closest('[data-make-goto]') : null;
  if (mkGoto) {
    var mk名 = mkGoto.getAttribute('data-make-goto');
    if (mk名 && typeof 开这个工程 === 'function') 开这个工程(mk名);
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-make-again]')) {
    MAKE.写好了 = null; MAKE.已写指纹 = null; MAKE.信息 = ''; MAKE.故事 = ''; MAKE.错 = '';
    render();
    return;
  }
  /* 输入框旁边那个「清空」和词条页那个「清空」是同一件事：
     **都要把服务端那份也清掉**，不然切走再回来故事又冒出来了。 */
  /* ============================================================
     **两颗粒「清空」现在走同一条路：一键制卡清空()。**
     ------------------------------------------------------------
     原来这里先把输入框抹成 0 字、再去问服务端 —— 中间一旦要确认，
     作者点「取消」时故事已经在屏幕上没了（用户实测：210 字 → 0 字，
     连个问都没有）。所以**确认放到 一键制卡清空() 里面**，
     确认通过了才清；这里一个字都不提前抹。
     ============================================================ */
  if (ev.target.closest && ev.target.closest('[data-make-clear]')) {
    if (typeof 一键制卡清空 === 'function') 一键制卡清空();
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-make-wipe]')) {
    if (typeof 一键制卡清空 === 'function') 一键制卡清空();
    return;
  }
  /* **♻ 重做**：只重做勾选的条目（没勾的原样保留；勾 = 要重做）。
     它是独立按钮，不在 <label data-make-pick> 里面，所以先判它、再判勾选框。 */
  if (ev.target.closest && ev.target.closest('[data-make-redo]')) { 一键制卡重做勾选的(); return; }

  /* **勾选框只翻状态。** 重画会把别的勾选框也重建，滚动位置也丢。 */
  var mkPick = ev.target.closest ? ev.target.closest('[data-make-pick]') : null;
  if (mkPick) {
    return;
  }
  var mkW = ev.target.closest ? ev.target.closest('[data-make-where]') : null;
  if (mkW) { MAKE.到哪 = mkW.getAttribute('data-make-where'); return; }

  if (ev.target.closest && ev.target.closest('[data-vdet-all]')) {
    ((DETECT.果 && DETECT.果.组) || []).forEach(function (g) { DETECT.选[g.名] = true });
    render(); return;
  }
  if (ev.target.closest && ev.target.closest('[data-vdet-none]')) {
    DETECT.选 = {};
    render(); return;
  }
  if (ev.target.closest && ev.target.closest('[data-vdet-go]')) { 认变量开始(); return; }
  if (ev.target.closest && ev.target.closest('[data-vdet-write]')) { 认变量写入(); return; }
  if (ev.target.closest && ev.target.closest('[data-vdet-close]')) { 认变量关掉(); return; }
  var vdetPick = ev.target.closest ? ev.target.closest('[data-vdet-pick]') : null;
  if (vdetPick) {
    /* **只翻状态，不整页重绘。** 重绘会把勾选框换掉，
       刚点的那一下看着像没反应（而且滚动会跳回顶上）。 */
    DETECT.选[vdetPick.getAttribute('data-vdet-pick')] = !!vdetPick.checked;
    var 钮 = document.querySelector('[data-vdet-write]');
    var 计 = 认变量选中统计();
    if (钮) {
      钮.disabled = !计.变量数;
      钮.textContent = 计.变量数 ? ('写进变量表（' + 计.组数 + ' 组 · ' + 计.变量数 + ' 个）') : '一组都没勾';
    }
    return;
  }

  var vpin = ev.target.closest ? ev.target.closest('[data-vpin]') : null;
  if (vpin) { 换钉(vpin.getAttribute('data-vpin')); render(); return; }
  /* 从模板加一个变量 */
  var vtpl = ev.target.closest ? ev.target.closest('[data-vtpl]') : null;
  if (vtpl) { 加模板变量(vtpl.getAttribute('data-vtpl')); return; }
  /* 从制卡页的词条建变量 */
  var vpick = ev.target.closest ? ev.target.closest('[data-vpick]') : null;
  if (vpick) {
    var psh = vpick.getAttribute('data-vpick');
    /* 已经建过的**不重复建** —— 但也不是什么都不做：
       提示一下它在哪，省得用户以为没反应。 */
    var 已有 = VARS.variables.filter(function (x) { return x.fromEntry === psh })[0];
    if (已有) {
      var 位 = VARS.variables.indexOf(已有);
      var 卡 = document.querySelectorAll('.vcard2')[位];
      if (卡 && 卡.scrollIntoView) 卡.scrollIntoView({ block: 'center' });
      return;
    }
    从词条建变量(psh);
    return;
  }
  /* 换图标 */
  var vico = ev.target.closest ? ev.target.closest('[data-vicon]') : null;
  if (vico) { 换图标(parseInt(vico.getAttribute('data-vicon'), 10)); return; }
  /* 条件方框：加一条 / 删一条 */
  var vca = ev.target.closest ? ev.target.closest('[data-vcond-add]') : null;
  if (vca) {
    var vi = parseInt(vca.getAttribute('data-vcond-add'), 10);
    if (VARS.variables[vi]) {
      if (!VARS.variables[vi].conds) VARS.variables[vi].conds = [];
      VARS.variables[vi].conds.push({ when: '', op: 'set', value: '' });
      重整规则(vi); vSaveVars(); render();
    }
    return;
  }
  var vcd = ev.target.closest ? ev.target.closest('[data-vcond-del]') : null;
  if (vcd) {
    var 段 = String(vcd.getAttribute('data-vcond-del')).split(':');
    var vi2 = parseInt(段[0], 10), ci2 = parseInt(段[1], 10);
    var vv2 = VARS.variables[vi2];
    if (vv2 && vv2.conds) { vv2.conds.splice(ci2, 1); 重整规则(vi2); vSaveVars(); render(); }
    return;
  }
  /* 规则：改成手写 / 改回自动 */
  var vrm = ev.target.closest ? ev.target.closest('[data-vv-rulemanual]') : null;
  if (vrm) {
    var vi3 = parseInt(vrm.getAttribute('data-vv-rulemanual'), 10);
    var vv3 = VARS.variables[vi3];
    if (vv3) {
      vv3.updateRule = genRuleFromConds(vv3);   /* 把当前生成的接过去，不丢内容 */
      vv3.updateRuleManual = true;
      vSaveVars(); render();
    }
    return;
  }
  var vra = ev.target.closest ? ev.target.closest('[data-vv-ruleauto]') : null;
  if (vra) {
    var vi4 = parseInt(vra.getAttribute('data-vv-ruleauto'), 10);
    if (VARS.variables[vi4] && !VARS.variables[vi4].conds) {
      /* **改回自动之前要有条件方框。**
         没有的话「自动生成」只会吐一句废话，还不如留着用户写的。 */
      window.alert('这个变量还没有条件方框 —— 先加一条「什么时候它会变」，' + NL +
        '自动生成才有东西可写。' + NL + NL + '（也可以就这么留着手写。）');
      return;
    }
    if (VARS.variables[vi4]) { VARS.variables[vi4].updateRuleManual = false; 重整规则(vi4); vSaveVars(); render(); }
    return;
  }

  var voDel = ev.target.closest ? ev.target.closest('[data-vo-del]') : null;
  if (voDel) {
    var oi = parseInt(voDel.getAttribute('data-vo-del'), 10);
    var gone = VARS.objects[oi];
    var 删对象 = function () {
      VARS.objects = VARS.objects.filter(function (_, k) { return k !== oi; });
      if (gone) {
        VARS.objects.forEach(function (o) { if (o.parentId === gone.id) o.parentId = ''; });
        VARS.variables.forEach(function (v) { if (v.objectId === gone.id) v.objectId = ''; });
      }
      vSave(); render();
    };
    if (gone) {
      var 影响 = (typeof 对象子树变量 === 'function') ? 对象子树变量(gone) : [];
      var 盘 = (typeof 变量引用盘点 === 'function') ? 变量引用盘点(影响) : { 条目: [], 开场: [] };
      if (盘.条目.length || 盘.开场.length) {
        var 话 = [];
        if (盘.条目.length) 话.push('有 ' + 盘.条目.length + ' 条设定正文按原路径引用它下面的变量');
        if (盘.开场.length) 话.push('有 ' + 盘.开场.length + ' 段开场白按原路径设了初始值');
        确认删除({
          标题: '删掉对象「' + (gone.name || gone.title || gone.id) + '」？',
          说明: '对象删掉后，挂在它下面的 ' + 影响.length + ' 个变量会退回上一层，引用路径跟着变。' +
            (话.length ? '现在' + 话.join('，') + ' —— 删完这些地方会读不到值。' : ''),
          可撤: '变量本身不会丢，但这一页没有撤销；删错了要手动把对象和变量的位置调回来。',
          确定: '删掉',
          取消: '留着'
        }).then(function (行) { if (行) 删对象(); });
        return;
      }
    }
    删对象(); return;
  }
  var vvDel = ev.target.closest ? ev.target.closest('[data-vv-del]') : null;
  if (vvDel) {
    var di = parseInt(vvDel.getAttribute('data-vv-del'), 10);
    var 删的 = VARS.variables[di];
    var 删变量 = function () {
      VARS.variables = VARS.variables.filter(function (_, k) { return k !== di; });
      vSave(); render();
    };
    if (删的) {
      var 盘2 = (typeof 变量引用盘点 === 'function') ? 变量引用盘点([删的]) : { 条目: [], 开场: [] };
      if (盘2.条目.length || 盘2.开场.length) {
        var 话2 = [];
        if (盘2.条目.length) {
          var 名们 = 盘2.条目.map(function (x) { return x.title; });
          话2.push('有 ' + 盘2.条目.length + ' 条设定正文引用它（' + 名们.slice(0, 3).join('、') + (名们.length > 3 ? '…' : '') + '）');
        }
        if (盘2.开场.length) {
          var 开们 = 盘2.开场.map(function (x) { return x.title; });
          话2.push('有 ' + 盘2.开场.length + ' 段开场白设了它的初始值（' + 开们.slice(0, 3).join('、') + (开们.length > 3 ? '…' : '') + '）');
        }
        确认删除({
          标题: '删掉变量「' + (删的.title || '（没名字）') + '」？',
          说明: 话2.join('；') + '。删完这些地方会读不到它（getvar 得到 undefined，正文可能整条渲染成空）。',
          可撤: '这一页没有撤销；要恢复得重新建同名变量，再补条件和初值。',
          确定: '删掉',
          取消: '留着'
        }).then(function (行) { if (行) 删变量(); });
        return;
      }
    }
    删变量(); return;
  }
  var vvOn = ev.target.closest ? ev.target.closest('[data-vv-on]') : null;
  if (vvOn) {
    var oni = parseInt(vvOn.getAttribute('data-vv-on'), 10);
    if (vItem(oni)) { VARS.variables[oni].enabled = VARS.variables[oni].enabled === false; vSave(); render(); }
    return;
  }
  /* ============================================================
     **「谁改它 / 它卡谁」开合要记住。**
     ------------------------------------------------------------
     用户：「打开折叠后，点加一条或者说不管点什么，都会直接折叠回去了，
           删除也是。」

     这一页是整页重绘 —— 重绘出来的新 <details> 没有 open，于是又合上。
     所以这里记一下。**不调 render()**：让浏览器自己开合，
     我们只把「点完会变成什么样」记下来。
     ============================================================ */
  var vad = ev.target.closest ? ev.target.closest('[data-vadv]') : null;
  if (vad && (ev.target.closest ? ev.target.closest('summary') : null)) {
    /* 原生 toggle 在这次点击**之后**才发生，所以记的是取反那个值 */
    VADV_OPEN[vad.getAttribute('data-vadv')] = !vad.open;
    return;
  }

  /* ============================================================
     **制作记录页上那三个「去看这一条 / 去变量页 / 去正则页」。**
     ------------------------------------------------------------
     这一页是给人**核对和调整**用的 —— 看到「我猜的：阈值 60 是我定的」，
     下一步就是跳过去改。看完就走不动的话，这一页只是个通知。
     ============================================================ */
  var ngo = ev.target.closest ? ev.target.closest('[data-ngo]') : null;
  if (ngo) {
    if (jumpTo(ngo.getAttribute('data-ngo'))) 说一句('跳过去了 —— 就是这一条');
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-ngo-vars]')) {
    切页('vars');
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-ngo-regex]')) {
    切页('regex');
    return;
  }

  var vwAdd = ev.target.closest ? ev.target.closest('[data-vw-add]') : null;
  if (vwAdd) {
    var wi = parseInt(vwAdd.getAttribute('data-vw-add'), 10);
    if (vItem(wi)) {
      VARS.variables[wi].writers = (VARS.variables[wi].writers || []).concat([{ short: '', op: 'set', value: '', when: '' }]);
      vSave(); render();
      /* 新加的那一行在**那张变量卡里面**还靠后 —— 卡片一长就看不见了 */
      亮出新加的行('#vcard-' + wi + ' .vwhen');
    }
    return;
  }
  var vwDel = ev.target.closest ? ev.target.closest('[data-vw-del]') : null;
  if (vwDel) {
    var wd = vIdx(vwDel.getAttribute('data-vw-del'));
    if (vItem(wd[0])) { VARS.variables[wd[0]].writers = vDel(VARS.variables[wd[0]].writers, wd[1]); vSave(); render(); }
    return;
  }
  var vgAdd = ev.target.closest ? ev.target.closest('[data-vg-add]') : null;
  if (vgAdd) {
    var gi = parseInt(vgAdd.getAttribute('data-vg-add'), 10);
    if (vItem(gi)) {
      VARS.variables[gi].gates = (VARS.variables[gi].gates || []).concat([{ short: '', cond: '' }]);
      vSave(); render();
      亮出新加的行('#vcard-' + gi + ' .vwhen');
    }
    return;
  }
  var vgDel = ev.target.closest ? ev.target.closest('[data-vg-del]') : null;
  if (vgDel) {
    var gd = vIdx(vgDel.getAttribute('data-vg-del'));
    if (vItem(gd[0])) { VARS.variables[gd[0]].gates = vDel(VARS.variables[gd[0]].gates, gd[1]); vSave(); render(); }
    return;
  }
  var vAuto = ev.target.closest ? ev.target.closest('[data-vv-ruleauto]') : null;
  if (vAuto) {
    var ai2 = parseInt(vAuto.getAttribute('data-vv-ruleauto'), 10);
    if (vItem(ai2)) { VARS.variables[ai2].updateRuleManual = false; vSave(); render(); }
    return;
  }

  /* 开场结构化变量：来源切换与列表增删只刷新这一张表单，不切页。 */
  var opVarMode = ev.target.closest ? ev.target.closest('[data-op-var-mode]') : null;
  if (opVarMode) {
    var opModePos = opVarMode.getAttribute('data-op-var-mode').split(':');
    var opModeOpening = parseInt(opModePos[0], 10);
    if (setOpeningVarMode(opModeOpening, parseInt(opModePos[1], 10), opModePos[2])) {
      STORE.saveOpenings();
      refreshOpeningVarForm(opModeOpening);
      syncOpeningVarsEditor(opModeOpening);
    }
    return;
  }
  var opVarAdd = ev.target.closest ? ev.target.closest('[data-op-var-add]') : null;
  if (opVarAdd) {
    var opAddPos = opVarAdd.getAttribute('data-op-var-add').split(':');
    var opAddOpening = parseInt(opAddPos[0], 10);
    if (addOpeningVarArrayItem(opAddOpening, parseInt(opAddPos[1], 10))) {
      STORE.saveOpenings();
      refreshOpeningVarForm(opAddOpening);
      syncOpeningVarsEditor(opAddOpening);
    }
    return;
  }
  var opVarDel = ev.target.closest ? ev.target.closest('[data-op-var-del]') : null;
  if (opVarDel) {
    var opDelPos = opVarDel.getAttribute('data-op-var-del').split(':');
    var opDelOpening = parseInt(opDelPos[0], 10);
    if (removeOpeningVarArrayItem(opDelOpening, parseInt(opDelPos[1], 10), parseInt(opDelPos[2], 10))) {
      STORE.saveOpenings();
      refreshOpeningVarForm(opDelOpening);
      syncOpeningVarsEditor(opDelOpening);
    }
    return;
  }

  /* 变量显示项：补一条 / 移除一条。只是这张表单的显示，不存作品，也不动全局 VARS。 */
  var opFieldAdd = ev.target.closest ? ev.target.closest('[data-op-field-add]') : null;
  if (opFieldAdd) {
    var opFieldOpening = parseInt(opFieldAdd.getAttribute('data-op-field-add'), 10);
    /* 选的是同一个开场里那个「加哪条变量」的下拉。找不到、没选、不是有限索引就不动。 */
    var opFieldSelect = null;
    var opFieldScope = opFieldAdd.parentElement;
    while (opFieldScope && !opFieldSelect) {
      opFieldSelect = opFieldScope.querySelector('select[data-op-field-select]');
      opFieldScope = opFieldScope.parentElement;
    }
    var opFieldRaw = opFieldSelect ? String(opFieldSelect.value || '').trim() : '';
    var opFieldVar = opFieldRaw === '' ? NaN : parseInt(opFieldRaw, 10);
    if (opFieldSelect && opFieldRaw !== '' && isFinite(opFieldVar)) {
      if (addOpeningVarField(opFieldOpening, opFieldVar)) {
        refreshOpeningVarForm(opFieldOpening);
        syncOpeningVarsEditor(opFieldOpening);
      }
    } else {
      opVarsShowMessage(opFieldOpening, '先在下拉里选一条变量，再添加显示项。', true);
    }
    return;
  }
  var opFieldRemove = ev.target.closest ? ev.target.closest('[data-op-field-remove]') : null;
  if (opFieldRemove) {
    if (opFieldRemove.disabled) return;
    var opFieldRmPos = opFieldRemove.getAttribute('data-op-field-remove').split(':');
    var opFieldRmOpening = parseInt(opFieldRmPos[0], 10);
    var opFieldRmVar = parseInt(opFieldRmPos[1], 10);
    if (removeOpeningVarFieldDisplay(opFieldRmOpening, opFieldRmVar)) {
      refreshOpeningVarForm(opFieldRmOpening);
      syncOpeningVarsEditor(opFieldRmOpening);
    } else {
      opVarsShowMessage(opFieldRmOpening, '先点这项的「使用作品默认」，再移除输入框；不会删除变量库里的变量。', true);
    }
    return;
  }

  /* 高级变量：应用 / 恢复。应用必须先过校验，并等保存确认后才算成功。 */
  var opVarsApply = ev.target.closest ? ev.target.closest('[data-op-vars-apply]') : null;
  if (opVarsApply) {
    if (opVarsApply.disabled) return;
    var opApplyIndex = parseInt(opVarsApply.getAttribute('data-op-vars-apply'), 10);
    /* 以框里的当前内容为准（万一 input 没触发，也不至于应用旧草稿）。 */
    var opApplyTextarea = document.querySelector('textarea[data-op-vars="' + opApplyIndex + '"]');
    if (opApplyTextarea) opVarsSetDraft(opApplyIndex, opApplyTextarea.value);
    /* 先禁用挡重复提交，再启动应用 —— 应用会同步写入「保存中」标记，
       随后原地刷新状态，按钮保持禁用、文字变「保存中…」。 */
    opVarsApply.disabled = true;
    opVarsApply.setAttribute('aria-busy', 'true');
    var opApplyPromise = applyOpeningVarsDraft(opApplyIndex);
    opVarsRefreshStatus(opApplyIndex);
    opVarsShowMessage(opApplyIndex, '正在保存…', false);
    var opApply收尾 = function (res) {
      var opApplyOpening = OPENINGS.items[opApplyIndex];
      if (res && res.ok) {
        refreshOpeningVarForm(opApplyIndex);
        syncOpeningVarsEditor(opApplyIndex);
        /* 保存期间作者可能又改了框里的草稿 —— 那一份还没应用，得说清楚。 */
        opVarsShowMessage(opApplyIndex,
          opVarsDraft(OPENINGS.items[opApplyIndex]) ? '已应用；框里还有新的改动未应用。' : '已应用。', false);
        return;
      }
      opVarsRefreshStatus(opApplyIndex);
      if (res && res.busy) {
        opVarsShowMessage(opApplyIndex, '正在保存，请稍等。', false);
      } else {
        opVarsShowMessage(opApplyIndex, '没应用：' + ((res && res.error) || '未知原因'), true);
      }
      /* 状态区找不到（页面已切走）时不会重建；把还挂在页面上的旧按钮按真实状态放开，
         让作者能重试。陈旧草稿保持禁用，仍由状态文案指导先「恢复」。 */
      var opApplyNow = document.querySelector('[data-op-vars-apply="' + opApplyIndex + '"]');
      if (opApplyNow && opApplyNow === opVarsApply) {
        var opApplyBusy = opVarsApplying(opApplyOpening);
        opApplyNow.disabled = opApplyBusy || opVarsDraftState(opApplyOpening) === 'stale';
        if (opApplyBusy) opApplyNow.setAttribute('aria-busy', 'true');
        else opApplyNow.removeAttribute('aria-busy');
      }
    };
    opApplyPromise.then(opApply收尾, function (err) {
      opApply收尾({ ok: false, error: (err && err.message) || String(err == null ? '未知原因' : err) });
    });
    return;
  }
  var opVarsRestore = ev.target.closest ? ev.target.closest('[data-op-vars-restore]') : null;
  if (opVarsRestore) {
    var opRestoreIndex = parseInt(opVarsRestore.getAttribute('data-op-vars-restore'), 10);
    restoreOpeningVarsDraft(opRestoreIndex);
    opVarsShowMessage(opRestoreIndex, '已恢复成已保存的值。', false);
    return;
  }

  if (ev.target.closest && ev.target.closest('#op-add')) {
    OPENINGS.items.push(newOpening('开场 ' + (OPENINGS.items.length + 1)));
    if (!OPENINGS.defaultId) OPENINGS.defaultId = OPENINGS.items[0].id;
    STORE.saveOpenings(); render();
    /* 新开场加在列表末尾 —— 不滚过去的话看起来像没反应 */
    亮出新加的行('.opcard');
    return;
  }
  var opDel = ev.target.closest ? ev.target.closest('[data-op-del]') : null;
  if (opDel) {
    var oi = parseInt(opDel.getAttribute('data-op-del'), 10);
    var gone = OPENINGS.items[oi];
    OPENINGS.items = OPENINGS.items.filter(function (_, k) { return k !== oi; });
    if (gone && OPENINGS.defaultId === gone.id) OPENINGS.defaultId = (OPENINGS.items[0] || {}).id || '';
    STORE.saveOpenings(); render();
    return;
  }
  var opDef = ev.target.closest ? ev.target.closest('[data-op-def]') : null;
  if (opDef) {
    var od = OPENINGS.items[parseInt(opDef.getAttribute('data-op-def'), 10)];
    if (od) { OPENINGS.defaultId = od.id; STORE.saveOpenings(); render(); }
    return;
  }
  if (ev.target.closest && ev.target.closest('#op-test')) {
    切页('preview');
    return;
  }
  var ctEl = ev.target.closest ? ev.target.closest('[data-ct]') : null;
  if (ctEl) {
    var cte = byShort(STATE.selected);
    if (cte) mutate({ content: { mode: ctEl.getAttribute('data-ct'), role: ejsRoleOf(cte) } });
    return;
  }
  var crEl = ev.target.closest ? ev.target.closest('[data-cr]') : null;
  if (crEl) {
    var cre = byShort(STATE.selected);
    /* **别顺手把内容类型改成 EJS。** 那是两回事 ——
       引用设定多半就是纯文本，点一下角色就把它变成模板，
       等于给作者偷偷改了正文类型（而且他会以为是别的地方坏的）。 */
    if (cre) mutate({ content: { mode: contentModeOf(cre), role: crEl.getAttribute('data-cr') } });
    return;
  }
  /* ============================================================
     **设定库页的「导入世界书 / 设定库」按钮。**
     ------------------------------------------------------------
     用户：「就在制卡界面和设定库界面都要有这个入口。」
     **复用制卡页那个文件输入**（#ch-import-file）—— 它俩走的是
     同一套导入代码；各写一份的话，解析规则会慢慢分叉。
     文件输入的 change 处理在 media.js，认得出是卡还是世界书。
     ============================================================ */
  if (ev.target.closest && ev.target.closest('[data-wb-import]')) {
    var wbf = document.getElementById('ch-import-file');
    if (wbf) wbf.click();
    else window.alert('找不到文件选择器 —— 页面没加载完？刷新一下再试。');
    return;
  }
  if (ev.target.closest && ev.target.closest('#ch-export-png')) {
    if (!STORE.live) { window.alert('离线模式导不了 —— 导出要服务端生成'); return; }
    var PNG工程 = STORE.project, PNG仓 = STORE.vault;
    if (!PNG工程 || !PNG仓) { window.alert('导出没成：工程身份还没加载，请等页面载入完成后重试'); return; }
    /* 正常 PNG 路径始终带工程+仓身份；布局只有作者真实保存过才随请求发送。 */
    var PNG导出路 = '/api/export?format=png&expectedProject=' + encodeURIComponent(PNG工程) +
      '&expectedVault=' + encodeURIComponent(PNG仓);
    try {
      if (typeof GAL套件 !== 'undefined' && GAL套件 && typeof GAL套件.布局参数 === 'function') {
        var PNG布局参 = GAL套件.布局参数();
        if (PNG布局参) PNG导出路 += '&布局=' + PNG布局参;
      }
    } catch (e) {
      window.alert('导出没成：' + ((e && e.message) || e) + '。本次 PNG 导出已中止');
      return;
    }
    导出前查体积(function () { 中转下载(PNG导出路, '正在导出图片卡'); });
    return;
  }
  if (ev.target.closest && ev.target.closest('#ch-export-native-zip')) {
    if (!STORE.live) { window.alert('离线模式导不了 —— 导出要服务端生成'); return; }
    中转下载('/api/export?format=zip', '正在导出 ElecKoi 角色卡 ZIP');
    return;
  }
  /* ============================================================
     **存一份工作数据。**
     ------------------------------------------------------------
     用户：「然后拆解出来的卡的各个数据在哪？是否也应该在制卡界面
           搞一个导出导入还没做完的卡的数据按钮」

     直接下载 zip —— 服务端现打包，每按一次都是当下这份。
     ============================================================ */
  /* ============================================================
     **只拿一块 —— 设定库 / 正则。**
     ------------------------------------------------------------
     ⚠ **必须走「中转下载」，不许 `location.href = '/api/…'`。**

     我第一版就是那么写的，`startup-selftest` 当场红了 ——
     那条测试存在的原因正是「老写法点了没反应、页面上一个字都不说」：

       老写法 window.location.href = '/api/export?…'
         → 整件事甩给浏览器，浏览器拦了 / 弹了保存框 / 取消了，
           作者看到的都是「没反应」，而且没有任何线索能往下查。

     `中转下载` 会 fetch 回来自己存，**成没成都会说一句**，
     失败时还会把地址给出来（自己贴到地址栏还能存）。
     ============================================================ */
  if (ev.target.closest && ev.target.closest('#ch-part-settings')) {
    if (!STORE.live) { window.alert('离线模式导不了 —— 打包要服务端做'); return; }
    中转下载('/api/export-part?part=settings', '正在打包设定库 + 变量（含 EJS）');
    return;
  }
  if (ev.target.closest && ev.target.closest('#ch-part-regex')) {
    if (!STORE.live) { window.alert('离线模式导不了 —— 打包要服务端做'); return; }
    中转下载('/api/export-part?part=regex', '正在打包正则');
    return;
  }
  if (ev.target.closest && ev.target.closest('#ch-bundle-save')) {
    if (!STORE.live) { window.alert('离线模式存不了 —— 打包要服务端做'); return; }
    中转下载('/api/bundle', '正在打包完整工程数据');
    return;
  }
  /* ============================================================
     **一键清空 —— 三道保险。**
     ------------------------------------------------------------
     用户：「还需要有个一键清空目前界面上所有数据的按钮，
           但这个按下去要出提示，是否清空当前数据。」

     这个项目上真出过事：我把作者自己加的「铜币」变量当成测试残留删了。
     所以这里不是「弹个框问一下」就完事 ——

       ① 先问服务端**具体会没掉什么**（几条设定、几个变量、卡名…）
          把真数字摆出来，作者才知道自己在放弃什么
       ② 确认框里写明「会先自动备份」和备份在哪
       ③ 服务端那边还要一个确认令牌 —— 手滑 POST 不会生效

     **不许用「你确定吗？」这种空话** —— 它不提供任何判断依据。
     ============================================================ */
  if (ev.target.closest && ev.target.closest('#ch-clear')) {
    if (!STORE.live) { window.alert('离线模式清不了 —— 要服务端做'); return; }
    /* ============================================================
       **清空有两个范围（2026-10-18 用户要的）。**
       ------------------------------------------------------------
       '只清词条' = 只清 vault/entries —— 变量 / 正则 / 素材 / 卡信息 /
                    总目录 / 制作记录 / 一键制卡 全部留着；
       '全部'     = 原来的行为：8 类全清。

       预演**两种各问一次**（只读，什么都不会动）—— 对话框里把两种范围
       各自会没掉什么、保留什么摆出来，作者才知道自己在选什么。
       范围语义只在服务端定义一份，页面不自己算「哪些算词条」。
       ============================================================ */
    var 工程名 = 现在工程名();
    var 预演 = function (范围) {
      return fetch('/api/clear', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 工程: 工程名, 范围: 范围 }) })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) throw new Error((d && d.error) || '未知原因');
          return d;
        });
    };
    /* 清单说人话：设定 16 条、变量 8 个……（卡信息 / 总目录 / 制作记录只报名字） */
    var 没掉话 = function (d) {
      var s = d.统计 || {};
      var 数 = { '设定': s.设定, '素材': s.素材, '变量': s.变量, '开场白': s.开场白, '正则': s.正则 };
      var 单位 = { '设定': ' 条', '素材': ' 个', '变量': ' 个', '开场白': ' 段', '正则': ' 条' };
      var 出 = (d.会没掉的 || []).map(function (x) {
        if (Object.prototype.hasOwnProperty.call(数, x.名) && 数[x.名]) return x.名 + ' ' + 数[x.名] + 单位[x.名];
        return x.名;
      });
      return 出.length ? 出.join('、') : '（本来就没有）';
    };
    /* **保留清单全部由服务端按范围算** —— 页面不许自己往里补「一键制卡」：
       选「清全部」时它正被清掉，补上去就是骗人。 */
    var 留着话 = function (d) {
      return (d.会留着的 || []).join('、');
    };
    Promise.all([预演('只清词条'), 预演('全部')]).then(function (两) {
      var 只 = 两[0], 全 = 两[1];
      var 卡名 = (只.统计 || {}).卡名 || (全.统计 || {}).卡名 || '这张卡';
      return 确认删除({
        标题: '清空「' + 卡名 + '」',
        说明: '先选清空范围。动手之前会先把整个工程备份一份，想反悔能整个拷回来。',
        确定: '清空',
        选项: [
          {
            值: '只清词条',
            标签: '只清词条（推荐）',
            说明: '变量 / 正则 / 素材 / 卡信息 / 开场白 / 总目录 / 制作记录' + String.fromCharCode(10) +
              '一键制卡的故事和草稿全部保留，一点不动。' + String.fromCharCode(10) +
              '会没掉：' + 没掉话(只)
          },
          {
            值: '全部',
            标签: '清全部',
            说明: '连一键制卡的故事 / 草稿一起清掉，无法恢复（动手前有整份备份）。' + String.fromCharCode(10) +
              '会没掉：' + 没掉话(全)
          }
        ]
      }).then(function (范围) {
        if (!范围) return null;
        return fetch('/api/clear', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ 确认: true, 工程: 工程名, 范围: 范围 }) })
          .then(function (r) { return r.json(); })
          .then(function (c) {
            if (!c || !c.ok) throw new Error((c && c.error) || '未知原因');
            /* **提示里要写清保留了什么** —— 只说「清空了」，
               作者会以为变量 / 正则 / 一键制卡也一起没了。 */
            var 段 = [];
            段.push('清空了（范围：' + (c.范围 || 范围) + '）。');
            if (范围 === '只清词条') 段.push('词条清掉了；' + 留着话(c) + ' 都还在。');
            else 段.push('留着的：' + 留着话(c) + '。');
            /* **一键制卡是被保留还是被清，单独一句说清** ——
               混在「留着哪些」里，作者看不出它到底动没动。 */
            if (c.一键制卡 === '已清') 段.push('一键制卡也清掉了：故事 / 草稿 / 进度都没了（存档先备份过）。');
            else 段.push('一键制卡一点没动：故事 / 草稿 / 进度都还在。');
            段.push('');
            /* **备份目录名要说出来** —— 只写「已备份」等于没说。
               服务端的 c.提示 里已经带了「备份在哪个目录」和
               「一键制卡的数据保留着」，直接用它；页面里再拼一遍会重复两段。 */
            段.push(c.提示 || ('原来那张整个备份在 projects/' + (c.工程 || '当前工程') + '/' + c.备份 +
              ' —— 想反悔就把它里面的东西拷回来。'));
            window.alert(段.join(String.fromCharCode(10)));
            /* ============================================================
               **一键制卡：保留就接回来，清掉就连页面上的那份一起清。**
               ------------------------------------------------------------
               '只清词条'：服务端一个字节都没动 → GET 接回来（故事/草稿/进度还在）；
               '全部'    ：服务端已经删档 + 复位 → 页面这份也必须清掉；
                            否则服务器空了、屏幕还挂着旧故事，看着像没清。
               ============================================================ */
            var 同步 = null;
            if (c.一键制卡 === '已清') {
              同步 = (typeof 一键制卡本地复位 === 'function') ? 一键制卡本地复位() : null;
            } else {
              同步 = (typeof 一键制卡同步 === 'function') ? 一键制卡同步() : null;
            }
            return Promise.resolve(同步).catch(function () { return null })
              .then(function () { return 清空后重读工程() })
              .then(function () {
                try { if (typeof renderMakeCard === 'function') renderMakeCard() } catch (e) {}
              });
          });
      });
    }).catch(function (e) {
      window.alert('清空没做成：' + (e && e.message ? e.message : e));
    });
    return;
  }
  if (ev.target.id === 'f-pos-clear') {
    var ce = byShort(STATE.selected);
    if (ce) mutate({ inject: null });
    return;
  }
  if (ev.target.closest && ev.target.closest('#tf-code')) {
    STATE.onlyCode = !STATE.onlyCode;
    render();
    return;
  }
  if (ev.target.id === 'status-toggle') {
    var se = byShort(STATE.selected);
    if (!se) return;
    mutate({ status: se.status === 'open' ? 'resolved' : 'open' });
    return;
  }
  if (ev.target.id === 'search-clear') { STATE.query = ''; STATE.onlyCode = false; var si = document.getElementById('search'); if (si) si.value = ''; render(); return; }
  if (ev.target.id === 'kw-switch') {
    var ks = byShort(STATE.selected);
    if (!ks) return;
    var kn = normalizeFlags(ks.flags);
    kn.trigger = 'keyword';
    mutate({ flags: packFlags(kn), visibility: kn.visibility });
    return;
  }
  /* ---------------- 正则页 ---------------- */
  function rIdx(el, attr) { return parseInt(el.getAttribute(attr), 10); }
  function rFetch(i) { return REGEX_RULES[i]; }
  function rPatch(i, patch) { if (!REGEX_RULES[i]) return; 正则改动前(); REGEX_RULES[i] = Object.assign({}, REGEX_RULES[i], patch); STORE.saveRegex(); renderRegex(); }
  function rPush(rule) {
  正则改动前();
  /* **先按卡里现成的把占位分一份。**
     ------------------------------------------------------------
     不分的后果：示例里那串 `{变量1}` 原样进卡，AI 真会照着抄。

     （第一版只在「样式下拉条」那条路上分了，**从库里点「用」进来的没分** ——
       那条路是另一个入口。两条路都得走这一步。） */
  /* **「一个变量一行」也要按卡里展开。**
     ------------------------------------------------------------
     ⚠ 这里踩过**两次同一个坑**：两条入口，只改了一条。
       · 第一次：`自动分占位` 只加在「样式下拉条」那条路上，
         「从库里点用进来」的没分 —— 后来补上了（下面那句注释还在）。
       · 第二次（这一版）：`按卡展开变量行` 又只加在 `套样式` 里，
         于是从库里点「用」进来的多变量面板**一行都没有**
         （真机测出来的：卡里 3 个变量，排了 0 行；手点一下「重排」才对）。
     **加这种「每条规则都要过一遍」的步骤时，两个入口一起改。** */
  if (typeof 按卡展开变量行 === 'function') 按卡展开变量行(rule);
  if (typeof 自动分占位 === 'function') 自动分占位(rule);
  REGEX_RULES = REGEX_RULES.concat([rule]);
  STORE.saveRegex(); renderRegex();
}

  var rEl;
  if ((rEl = ev.target.closest && ev.target.closest('[data-lib-use]'))) {
    var lu = useFromLib(parseInt(rEl.getAttribute('data-lib-use'), 10));
    if (lu) rPush(lu);
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-lib-copy]'))) {
    var lp2 = REGEX_LIB[parseInt(rEl.getAttribute('data-lib-copy'), 10)];
    if (!lp2) return;
    var txt = libShareText(lp2);
    var old = rEl.textContent;
    var mark = function () { rEl.textContent = '已复制'; setTimeout(function () { rEl.textContent = old; }, 1200); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(mark, mark);
    else { try { var ta2 = document.createElement('textarea'); ta2.value = txt; document.body.appendChild(ta2); ta2.select(); document.execCommand('copy'); ta2.remove(); } catch (e) {} mark(); }
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-lib-del]'))) {
    var ld = parseInt(rEl.getAttribute('data-lib-del'), 10);
    var 要删 = REGEX_LIB[ld];
    if (!要删) return;
    /* 内置的问一句 —— 它删了不心疼，但作者可能不知道能捞回来 */
    if (要删.builtin !== false && !window.confirm('「' + 要删.name + '」是内置规则。删掉之后可以用「恢复内置」捞回来。删吗？')) return;
    REGEX_LIB = REGEX_LIB.filter(function (_, k) { return k !== ld; });
    STORE.saveLib(); renderRegex(); return;
  }
  if (rEl = ev.target.closest && ev.target.closest('[data-lib-restore]')) {
    /* **恢复内置 = 补回缺的那些**，不是整个覆盖 ——
       否则会把作者自己存的规则一起冲掉。 */
    var 有 = {};
    REGEX_LIB.forEach(function (p) { 有[p.id] = 1; });
    REGEX_PRESET_SEED.forEach(function (p) { if (!有[p.id]) REGEX_LIB = REGEX_LIB.concat([p]); });
    STORE.saveLib(); renderRegex(); return;
  }
  /* ============================================================
     **样式下拉条 / 一键改替换 / 补格式条目。**
     ------------------------------------------------------------
     用户的要求：
       「正则产生的状态栏，能可视化并且给作者选择……通过下拉条选择式样。
         用来替换的可以搞个预设……也可以让作者再每个正则的下面修改，
         给个方框，自己输入要替换的，一键修改这个正则。」
     ============================================================ */
  /* ============================================================
     **试一下面板：勾变量 / 勾词条 / 自动写一段 / 让 AI 真回。**
     ------------------------------------------------------------
     用户的流程（原话）：
       「需要先让作者自己选择设定需要回复哪些变量，哪些词条内容，
         然后输出到方框内，显示出来，然后再选择正则」
     ============================================================ */
  var 勾变 = ev.target.closest ? ev.target.closest('[data-r-pick-var]') : null;
  if (勾变) {
    var 名 = 勾变.getAttribute('data-r-pick-var');
    if (REGEX_TEST.变量[名]) delete REGEX_TEST.变量[名];
    else REGEX_TEST.变量[名] = true;
    renderRegex();
    return;
  }
  var 勾条 = ev.target.closest ? ev.target.closest('[data-r-pick-ent]') : null;
  if (勾条) {
    var 号 = 勾条.getAttribute('data-r-pick-ent');
    if (REGEX_TEST.词条[号]) delete REGEX_TEST.词条[号];
    else REGEX_TEST.词条[号] = true;
    renderRegex();
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-r-assemble]')) {
    REGEX_TEST.input = 自动写一段();
    REGEX_TEST.错 = '';
    REGEX_TEST.说明 = '拼好了 —— 下面是按你勾的东西拼出来的，可以直接改。';
    renderRegex();
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-r-clean]')) {
    REGEX_TEST.input = '';
    REGEX_TEST.变量 = {};
    REGEX_TEST.词条 = {};
    REGEX_TEST.错 = '';
    REGEX_TEST.说明 = '';
    renderRegex();
    return;
  }
  /* ---- 让 AI 真的回一次 ---- */
  if (ev.target.closest && ev.target.closest('[data-r-rehearse]')) {
    if (REGEX_TEST.在问) return;
    REGEX_TEST.在问 = true;
    REGEX_TEST.错 = '';
    REGEX_TEST.说明 = '正在问模型……';
    renderRegex();
    /* ============================================================
       **把卡的上下文一起送过去。**
       ------------------------------------------------------------
       不送的话模型不知道这张卡是什么，回出来的东西和真跑起来差很远，
       拿它调正则就没意义了（那还不如用「自动写一段」）。

       送什么：常驻条目（每轮都在的那些）+ 勾中的词条。
       上限掐一下 —— 卡大起来能到十万字，一次排练不该发那么多。
       ============================================================ */
    var 常 = [];
    try {
      常 = CARD.entries.filter(function (e) { return (e.flags || []).indexOf('always') >= 0 });
    } catch (e) {}
    var 勾的条 = [];
    try {
      勾的条 = CARD.entries.filter(function (e) { return REGEX_TEST.词条[e.short] });
    } catch (e) {}
    var 系统 = 常.concat(勾的条).map(function (e) {
      return '【' + e.title + '】' + NL + String(e.body || e.digest || '');
    }).join(NL + NL).slice(0, 20000);
    var 玩家说 = '（玩家开口了，用一两段回复，按这张卡的输出格式来）';
    fetch('/api/ai/rehearse', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 系统: 系统, 玩家说: 玩家说 })
    })
      .then(function (r) { return r.json() })
      .then(function (d) {
        REGEX_TEST.在问 = false;
        if (!d.ok) { REGEX_TEST.错 = AI失败说明(d, '没能问到模型'); renderRegex(); return }
        REGEX_TEST.input = String(d.文 || '');
        REGEX_TEST.说明 = '这是模型真的回的一段' + (d.用量 ? '（' + d.用量 + ' token）' : '') +
          ' —— 看看它写的和你正则里等的东西对得上吗。对不上就调正则，或者把那段「格式规定」写得更死。';
        renderRegex();
      })
      .catch(function (e2) {
        REGEX_TEST.在问 = false;
        REGEX_TEST.错 = AI失败说明(e2, '问不动');
        renderRegex();
      });
    return;
  }
  /* ============================================================
     **总的正则：保存全部 / 从卡里重读。**
     ------------------------------------------------------------
     用户：「总的正则和设定库的框要能随时让作者自己改，
           而且改完还要有保存，能随时读取。」

     底下那块和每张卡片读的是**同一份数据**（REGEX_RULES），
     所以「保存」就是把它写回内存 + 落盘；
     「从卡里重读」就是把磁盘那份重新拉一遍（丢掉没保存的改动）。
     ============================================================ */
  if (ev.target.closest && ev.target.closest('[data-r-full-save]')) {
    var 改了几 = 0;
    REGEX_RULES.forEach(function (r, i) {
      var pEl = document.querySelector('[data-r-full-pat="' + i + '"]');
      var rEl2 = document.querySelector('[data-r-full-rep="' + i + '"]');
      if (pEl && pEl.value !== r.pattern) { r.pattern = pEl.value; 改了几++ }
      if (rEl2) {
        /* 框里是**模板**，进内存要套上样式壳（幂等） */
        var 新换 = 打包(rEl2.value);
        if (新换 !== r.replacement) { r.replacement = 新换; 改了几++ }
      }
    });
    if (!改了几) { if (typeof 说一句 === 'function') 说一句('没有改动 —— 跟卡里那份一样'); return; }
    正则改动前();
    STORE.saveRegex().then(function (x) {
      if (x && x.ok === false) return;   /* 护栏已经说过话了 */
      renderRegex();
      if (typeof 说一句 === 'function') 说一句('存好了（改了 ' + 改了几 + ' 处）—— 右边「试一下」能看见效果');
    });
    return;
  }
  if (ev.target.closest && ev.target.closest('[data-r-full-load]')) {
    if (typeof STORE.loadRegex !== 'function') return;
    STORE.loadRegex().then(function () {
      renderRegex();
      /* 规则换了，设定库那条也得跟着。这条路不走 saveRegex，
         而钩子挂在 saveRegex 上 —— 所以单独叫一次。 */
      if (typeof 安排同步格式 === 'function') 安排同步格式();
      if (typeof 说一句 === 'function') 说一句('从卡里读回来了 —— 没保存的改动丢掉了');
    });
    return;
  }
  /* 设定库框：读回来（把没保存的改动丢掉，回到卡里那份） */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-fmt-read]'))) {
    renderRegex();
    if (typeof 说一句 === 'function') 说一句('从卡里读回来了 —— 这一节没保存的改动丢掉了');
    return;
  }

  /* ============================================================
     **占位：把示例里的「别的卡的东西」换成你卡里的。**
     ------------------------------------------------------------
     用户点出来的：示例写着【状态】卯时 · 药庐 · 疲惫【/状态】——
     药庐明明不是这张卡的。现在示例里只有正则骨架 + 占位。
     ============================================================ */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-slot]'))) {
    var sp = String(rEl.getAttribute('data-r-slot')).split('|');
    var si = parseInt(sp[0], 10), 槽 = sp[1], k = parseInt(sp[2], 10);
    var r0 = REGEX_RULES[si];
    var 单 = (槽.indexOf('{变量') === 0) ? 卡里变量() : 卡里词条();
    var x = 单[k];
    if (r0 && x) {
      正则改动前();
      r0.占位 = r0.占位 || {};
      r0.占位[槽] = x.title;
      STORE.saveRegex();
      /* 那条设定要跟着更新 —— 回调里再重画（create 会顺手 render 一下） */
      同步格式条目(function () { renderRegex() });
      if (typeof 说一句 === 'function') 说一句('「' + 槽 + '」换成「' + x.title + '」了 —— 设定库那条也跟着更新');
    }
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-slot-auto]'))) {
    var ai2 = parseInt(rEl.getAttribute('data-r-slot-auto'), 10);
    if (REGEX_RULES[ai2]) {
      正则改动前();
      自动分占位(REGEX_RULES[ai2]);
      STORE.saveRegex();
      同步格式条目(function () { renderRegex() });
      if (typeof 说一句 === 'function') 说一句('按卡里现成的填了一遍 —— 填得不对就在上面重挑');
    }
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-slot-clear]'))) {
    var ci2 = parseInt(rEl.getAttribute('data-r-slot-clear'), 10);
    if (REGEX_RULES[ci2]) {
      正则改动前();
      REGEX_RULES[ci2].占位 = {};
      STORE.saveRegex();
      renderRegex();
    }
    return;
  }
  /* 往状态栏里插一行变量 */
  /* ============================================================
     **「按卡里的变量重排这几行」。**
     ------------------------------------------------------------
     「一个变量一行」那块是按卡里变量自动展开的 ——
     作者后来加了变量，得有办法让它跟上。
     ============================================================ */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-vars-re]'))) {
    var vi2 = parseInt(rEl.getAttribute('data-r-vars-re'), 10);
    var vr = REGEX_RULES[vi2];
    if (!vr) return;
    var 几 = (typeof 卡里变量 === 'function') ? 卡里变量().length : 0;
    if (!几) { if (typeof 说一句 === 'function') 说一句('卡里还没有变量 —— 先去「变量」那页建一个'); return; }
    正则改动前();
    var 改过 = 按卡展开变量行(vr);
    STORE.saveRegex();
    renderRegex();
    if (typeof 说一句 === 'function') {
      说一句(改过 ? ('重排好了 —— ' + 几 + ' 个变量，' + 几 + ' 行') : '这条里没有「一个变量一行」那块');
    }
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-var]'))) {
    var vp = rEl.getAttribute('data-r-var').split(':');
    插变量(parseInt(vp[0], 10), parseInt(vp[1], 10));
    return;
  }
  /* 正则体检 → 跑一遍自测（真跑替换，看会不会被贪心通配吃光） */
  if ((rEl = ev.target.closest && ev.target.closest('[data-rx-selftest]'))) {
    if (typeof 跑正则自测 === 'function') 跑正则自测();
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-apply]'))) {
    改替换(parseInt(rEl.getAttribute('data-r-apply'), 10));
    return;
  }
  /* 格式规定的正文：写进 / 更新设定库 */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-fmt-save]'))) {
    var si = parseInt(rEl.getAttribute('data-r-fmt-save'), 10);
    var r0 = REGEX_RULES[si];
    if (r0) {
      var 框 = document.querySelector('[data-r-fmt="' + si + '"]');
      存格式(r0, 框 ? 框.value : '', function (e, 话) {
        renderRegex();
        if (typeof 说一句 === 'function') 说一句(e ? ('设定库里的「' + e.title + '」写好了') : ('没写成：' + 话));
      });
    }
    return;
  }

  /* ============================================================
     **整条「输出格式规定」：保存 / 改回自动 / 重读。**
     ------------------------------------------------------------
     用户：「就是两个对话框，一个是设定库关于格式词条的，一个是正则的。
           都可以手动输入代码进行修改。」

     保存 = **整条接管**：把框里的字原样写进设定库那条，并记在正则文件的
     `格式手写` 字段里 —— 之后正则怎么变都不再覆盖它。
     和「自动拼出来的一样」则不记接管（等于没改，别把自动模式锁死）。
     ============================================================ */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-fmtall-save]'))) {
    var 大框 = document.querySelector('[data-r-fmtall-ta]');
    if (!大框) return;
    var 正文 = 大框.value;
    var 自动 = (typeof 拼格式正文自动 === 'function') ? 拼格式正文自动() : '';
    REGEX_格式手写 = (正文.trim() === String(自动).trim()) ? '' : 正文;
    正则改动前();
    /* 先落盘（格式手写 是正则文件的一部分），再同步设定库那条。 */
    STORE.saveRegex().then(function (x) {
      if (x && x.ok === false) return;   /* 护栏已经说过话了 */
      同步格式条目(function (e, 话) {
        renderRegex();
        if (typeof 说一句 === 'function') 说一句(e
          ? ('设定库里的「' + e.title + '」写好了' + (REGEX_格式手写 ? '（整条接管，正则再变也不动它）' : ''))
          : ('没写成：' + 话));
      });
    });
    return;
  }
  /* ============================================================
     **一键把顺序排好。**
     ------------------------------------------------------------
     判据和说法都在 regex.js 的 正则冲突 / 排好正则顺序 里。
     这里只负责按一下、存一次、重画。
     ============================================================ */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-tidy]'))) {
    if (typeof 排好正则顺序 !== 'function') return;
    if (!排好正则顺序()) { if (typeof 说一句 === 'function') 说一句('顺序本来就是对的'); return; }
    STORE.saveRegex().then(function (x) {
      if (x && x.ok === false) return;
      renderRegex();
      if (typeof 说一句 === 'function') 说一句('排好了：挖块的 → 全部去标签 → 出方块的');
    });
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-fmtall-auto]'))) {
    REGEX_格式手写 = '';
    正则改动前();
    STORE.saveRegex().then(function (x) {
      if (x && x.ok === false) return;
      同步格式条目(function (e, 话) {
        renderRegex();
        if (typeof 说一句 === 'function') 说一句('改回自动拼接了 —— 以后正则一变，这条就跟着变');
      });
    });
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-fmtall-load]'))) {
    /* 从卡里重读：丢掉没保存的改动，回到磁盘那份 */
    var 那条 = 找那一条格式();
    if (!那条) return;
    /* ============================================================
       **「重读」不能顺手把作者手写的那份冲掉**（R6 · 2026-10-26）
       ------------------------------------------------------------
       这里原来是：
         REGEX_格式手写 = '';            ← 手写标记直接清空
         同步格式条目(...);               ← 立刻用**自动版**覆盖整条
       于是作者点一下「从卡里重读」，他从设定库手改的那份就没了，还没有确认框。
       按钮叫「重读」，干的是「丢掉你的修改」—— 这是那个年代少见的
       **点一下就把东西弄丢、界面却什么都没说**的按钮。

       现在：卡里那份如果和自动版不一样（说明作者改过），
       就把它**当成手写**收下 —— 「重读」才是重读。
       ============================================================ */
    /* ============================================================
       **「重读」不能顺手把作者手写的那份冲掉**（R6 · 2026-10-26）
       ------------------------------------------------------------
       这里原先是 `REGEX_格式手写 = ''` 然后立刻同步 —— 于是作者点一下
       「从卡里重读」，他从设定库手改的那份就没了，还没有确认框。

       判定全部交给 `判定格式手写()`（regex.js）：它用**全自动**做基准
       （自动 + 演出 + 人物），干净卡判等、真手改才采纳、还顺手剥掉尾节。
       写在这一页的那一版用过 `拼格式正文自动()` 比 —— **恒不等**，
       任何卡点一次就被判成手写，自动同步从此锁死。别再走回去。
       ============================================================ */
    var 手写份 = '';
    try { 手写份 = (typeof 判定格式手写 === 'function') ? 判定格式手写(那条.body) : '' } catch (e) { 手写份 = '' }
    REGEX_格式手写 = 手写份;
    同步格式条目(function () { renderRegex(); });
    return;
  }
  /* 去设定库看这一条 —— 用和关系图同一个跳法 */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-fmt-goto]'))) {
    var 题 = rEl.getAttribute('data-r-fmt-goto');
    var 哪条 = null;
    if (typeof CARD !== 'undefined' && CARD.entries) {
      CARD.entries.forEach(function (e) { if (e.title === 题) 哪条 = e });
    }
    if (哪条) {
      STATE.selected = 哪条.short;
      切页('author', function () { try { location.hash = '#author/simple/' + STATE.selected } catch (e2) {} });
    } else if (typeof 说一句 === 'function') 说一句('设定库里还没有这一条 —— 先点「写进设定库」');
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-mkfmt]'))) {
    var fi = parseInt(rEl.getAttribute('data-r-mkfmt'), 10);
    if (REGEX_RULES[fi]) 建格式条目(REGEX_RULES[fi], function (e, 话) {
      renderRegex();
      if (typeof 说一句 === 'function') 说一句(e ? ('设定库里补了「' + e.title + '」') : ('补不上：' + 话));
    });
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-save]'))) {
    saveToLib(parseInt(rEl.getAttribute('data-r-save'), 10));
    rEl.textContent = '已存进库';
    setTimeout(function () { rEl.textContent = '存进库'; }, 1400);
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('#r-new'))) {
    rPush(newRule());
    亮出新加的行('.rcard');
    return;
  }
  /* 挪一位 —— 正则按顺序跑，位置会改结果 */
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-mv]'))) {
    var mv = rEl.getAttribute('data-r-mv').split(':');
    正则改动前();
    if (挪规则(parseInt(mv[0], 10), parseInt(mv[1], 10))) {
      STORE.saveRegex();
      renderRegex();
    } else {
      /* 挪不动（已经在头/尾）—— 把刚记的那一笔撤掉，不然撤销栈里多一条假的 */
      STORE.undo.pop();
    }
    return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-del]'))) {
    var di = rIdx(rEl, 'data-r-del');
    /* 删规则要记一笔（撤销能退回来），而且**这是唯一允许把规则删到空的路径** ——
       传 true 是「服务端那道护栏，我知道，是我自己要清空」。
       别的地方一律不传，那道护栏就还是有效的。 */
    正则改动前();
    REGEX_RULES = REGEX_RULES.filter(function (_, k) { return k !== di; });
    STORE.saveRegex(true); renderRegex(); return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-on]'))) {
    var oi = rIdx(rEl, 'data-r-on');
    rPatch(oi, { enabled: REGEX_RULES[oi].enabled === false }); return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-tg]'))) {
    var parts = rEl.getAttribute('data-r-tg').split(':');
    var ti = parseInt(parts[0], 10), tid = parts[1];
    var cur = (REGEX_RULES[ti].targets || []).slice();
    var at = cur.indexOf(tid);
    if (at >= 0) cur.splice(at, 1); else cur.push(tid);
    rPatch(ti, { targets: cur }); return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-f]'))) {
    var fp = rEl.getAttribute('data-r-f').split(':');
    var fi = parseInt(fp[0], 10), fk = fp[1];
    var pf = {}; pf[fk] = !REGEX_RULES[fi][fk];
    rPatch(fi, pf); return;
  }
  if ((rEl = ev.target.closest && ev.target.closest('[data-r-test]'))) {
    REGEX_TEST.target = rEl.getAttribute('data-r-test'); renderRegex(); return;
  }

  /* ============================================================
     关系那些处理器删了
     ------------------------------------------------------------
     原来这里有四块：换方向（data-lk-dir）、连上（#lk-add）、
     「去看看」（data-lk-found）、删连线（data-lk-del）。
     关系编辑器整个撤了，它们都不会再被触发 —— 留着就是死代码，
     而且别人读到这里会以为界面上还有那个功能。
     ============================================================ */

  if (ev.target.closest && ev.target.closest('#kw-add')) { addKeywords((document.getElementById('kw-input') || {}).value); return; }
  /* 「标题比玩家会说的长」那一键补 —— 就加在删关键词旁边，逻辑对称 */
  /* 「去画一段」：剧情页是 `story`（和别处的入口一致，别猜名字） */
  /* 同步出场门禁：三问的第三个出口（前两个是「存进人设」和「去画剧情」） */
  var 门按 = ev.target.closest ? ev.target.closest('[data-sync-gate]') : null;
  if (门按) { ev.preventDefault(); 同步出场门禁(); return }
  var 剧按 = ev.target.closest ? ev.target.closest('[data-go-story]') : null;
  if (剧按) { ev.preventDefault(); if (typeof 切页 === 'function') 切页('story'); return }
  var kfEl = ev.target.closest ? ev.target.closest('[data-kw-fix]') : null;
  if (kfEl) {
    var addWord = kfEl.getAttribute('data-kw-fix');
    var tgt = byShort(STATE.selected);
    if (tgt && addWord) {
      var cur = (tgt.aliases || []).slice();
      if (cur.indexOf(addWord) < 0) mutate({ aliases: cur.concat([addWord]) });
    }
    return;
  }
  var kdEl = ev.target.closest ? ev.target.closest('[data-kw-del]') : null;
  if (kdEl) {
    var kd = byShort(STATE.selected);
    if (!kd) return;
    var ka = (kd.aliases || []).slice();
    ka.splice(parseInt(kdEl.getAttribute('data-kw-del'), 10), 1);
    mutate({ aliases: ka });
    return;
  }
  if (ev.target.id === 'cfg-reset') { resetConfig(); STORE.saveParams(); render(); return; }
  if (ev.target.id === 'fix-flags') {
    var nfz = normalizeFlags(byShort(STATE.selected).flags);
    mutate({ flags: packFlags(nfz), visibility: nfz.visibility });
    return;
  }
  if (ev.target.id === 'del-btn') {
    var de = byShort(STATE.selected);
    if (!de) return;
    确认删除({
      标题: '删掉这条设定？',
      说明: '会从这张卡里删掉「' + de.title + '」' +
        (String(de.body || '').trim() ? '（正文 ' + String(de.body).replace(/\s/g, '').length + ' 字）' : '（它本来就没有正文）') +
        '。卡里其它设定一条都不动。',
      可撤: '删掉之后可以从「回收站」把它捞回来，也能用撤销。',
      确定: '删掉',
      取消: '留着'
    }).then(function (行) { if (行) STORE.remove(de.short) });
    return;
  }
  /* ---- 时间线 ---- */
  /* [打开] 要真的跳过去。只设 STATE.selected 的话页面不变，
     看起来「点了没反应」（真发生过 —— 作者问「那个打开是干什么的」）。 */
  var tlo = ev.target.closest ? ev.target.closest('[data-tl-open]') : null;
  if (tlo) {
    jumpTo(tlo.getAttribute('data-tl-open'));
    return;
  }
  /* 导图时间段 ↔ 时间线页 的统一入口（用户：两边不能各说各话） */
  var tls = ev.target.closest ? ev.target.closest('[data-tl-sync-diagram]') : null;
  if (tls) {
    try { 按导图统一写回(); } catch (e) { if (typeof 说一句 === 'function') 说一句('统一失败：' + ((e && e.message) || e)) }
    return;
  }
  var tlg = ev.target.closest ? ev.target.closest('[data-tl-go-diagram]') : null;
  if (tlg) {
    切页('story');
    return;
  }
  /* 上下挪顺序 */
  var tlm = ev.target.closest ? ev.target.closest('[data-tl-mv]') : null;
  if (tlm) {
    var tlseq = timelineMove(tlm.getAttribute('data-tl-mv'), parseInt(tlm.getAttribute('data-tl-dir'), 10));
    if (tlseq.length) timelineApply(tlseq);
    return;
  }
  /* 点建议里的时间词 → 直接填上「什么时候」 */
  var tlf = ev.target.closest ? ev.target.closest('[data-tl-fill]') : null;
  if (tlf) {
    timelineSetWhen(tlf.getAttribute('data-tl-fill'), tlf.getAttribute('data-tl-val'));
    /* **要提示一下"这是你自己点的"。**
       只是建议，不是自动填的 —— 不说清楚的话，
       作者会以为系统自己乱改了条目。 */
    try {
      var 条 = byShort(tlf.getAttribute('data-tl-fill'));
      window.alert('已填上：「' + tlf.getAttribute('data-tl-val') + '」' + NL + NL +
        '填进了「' + ((条 || {}).title || '') + '」的「什么时候」。' + NL + NL +
        '这只是从正文里找到的一个说法 —— 要改就直接点它改。');
    } catch (e) {}
    return;
  }

  /* 点时间标记 → 变成输入框 */
  var tle = ev.target.closest ? ev.target.closest('[data-tl-edit]') : null;
  if (tle) {
    TL.editing = tle.getAttribute('data-tl-edit');
    render();
    /* 展开之后把光标放进输入框 —— 不然作者还得再点一下 */
    var tlbox = document.querySelector('[data-tl-in]');
    if (tlbox && tlbox.focus) { try { tlbox.focus() } catch (e) {} }
    return;
  }
  if (ev.target.closest && ev.target.closest('#rs-go')) { reslotLoad(); return; }
  if (ev.target.closest && ev.target.closest('#rs-apply')) { reslotApply(); return; }
  if (ev.target.closest && ev.target.closest('#epull-go')) { epullLoad(); return; }
  var ept = ev.target.closest ? ev.target.closest('[data-epull-take]') : null;
  if (ept) {
    var it = EPULL.items[parseInt(ept.getAttribute('data-epull-take'), 10)];
    if (!it) return;
    STORE.post('/api/eleckoi-take', { title: it.title, content: it.content, trigger: it.trigger, agentReadStrategy: it.agentReadStrategy, digest: it.digest, hint: (it.hint == null ? '' : it.hint) })
      .then(function () { epullLoad(); STORE.loadCard().then(function () { render() }); })
      .catch(function (err) { window.alert('拉不进来：' + (err.message || err)); });
    return;
  }
  if (ev.target.closest && ev.target.closest('#cst-reset')) {
    APPEAR.custom = Object.assign({}, CUSTOM_DEFAULT);
    saveAppearance(); applyAppearance(); renderAppearance();
    return;
  }

  /* ============================================================
     玩法那两块处理删了（启用 / 关掉）。
     ------------------------------------------------------------
     **为什么删掉整个模式：** 它要 AI「每轮去维护设定库」，
     但 AI 手上只有九个工具，原来的正文让它调的是三个不存在的
     （create_setting_file / edit_setting_file / make_setting_directory）。
     照着做也做不到 —— 实测五轮零创建。
     工具名后来改对了，但**这条路从没跑通过**，留着只会误导。
     要那种效果，自己建一条常驻条目写清楚动作就行。
     ============================================================ */
  /* 顶上那个大按钮：开 / 关挑选面板 */
  if (ev.target.closest && ev.target.closest('#add-entry')) {
    新增开着 = !新增开着;
    renderTree();
    /* **重画之后把焦点落回按钮。** 不落的话焦点掉到 body 上，
       键盘用户按一次 Tab 会回到页面最开头。 */
    var 钮 = document.getElementById('add-entry');
    if (钮 && 钮.focus) 钮.focus();
    return;
  }
  /* 挑了一个子板块 —— 直接建在那儿，不用建完再挪 */
  var 挑 = ev.target.closest ? ev.target.closest('[data-add]') : null;
  if (挑) {
    var 哪 = String(挑.getAttribute('data-add')).split('/');
    新增开着 = false;
    手动新增条目(哪[0], 哪[1]);
    return;
  }
  var newEl = ev.target.closest ? ev.target.closest('[data-new]') : null;
  if (newEl) {
    var nb2 = newEl.getAttribute('data-new');
    手动新增条目(nb2, Object.keys(BOARDS[nb2].subs)[0]);
    return;
  }
});


/* 参数页：拖动时只改数值，松手才整体重绘，否则拖到一半会掉 */
document.getElementById('search').addEventListener('input', function (ev) {
  STATE.query = ev.target.value.trim();
  renderTree();
});

document.addEventListener('input', function (ev) {
  var t = 命中按钮(ev.target);
  /* ============================================================
     B44：按大类填的那几个框 —— 边打边拼，预览立刻跟上
     ------------------------------------------------------------
     只改「预览那块字」+ 条目本身（走 mutateText 的 700ms 防抖），
     **一次 render() 都不调**。整页重画会把正在打字的输入框换掉，
     光标当场跳走（变量页那个下拉就是这么栽的）。
     ============================================================ */
  var fp键 = t.getAttribute && t.getAttribute('data-fp');
  if (fp键) {
    var fp盒 = t.closest ? t.closest('[data-fp-card]') : null;
    if (fp盒) { 应用格式预览(fp盒, fp键); return; }
  }
  /* ============================================================
     手写变量：**只重画预览，不重画整页**
     ------------------------------------------------------------
     整页重画会让 textarea 失焦 —— 打字打到一半就断了。
     变量页那个读法下拉就是这么栽的（当时是点击事件把下拉销毁了）。
     ============================================================ */
  if (t.id === 'vhand-ta') { 刷新手写预览(); return; }
  if (t.id === 'r-input') { REGEX_TEST.input = t.value; rPreviewOnly(); return; }
  var rp = t.getAttribute && t.getAttribute('data-r-pat');
  if (t.hasAttribute && t.hasAttribute('data-r-pat')) { REGEX_RULES[parseInt(rp, 10)].pattern = t.value; STORE.saveRegex(); rPreviewOnly(); return; }
  var rr = t.getAttribute && t.getAttribute('data-r-rep');
  if (t.hasAttribute && t.hasAttribute('data-r-rep')) {
    /* **方框里是没套壳的干净模板，进内存时要套回去。**
       不套的话预览立刻变成一个没样式的光板 div ——
       作者会以为「我改坏了」。 */
    REGEX_RULES[parseInt(rr, 10)].replacement = 打包(t.value);
    /* **这里只更新预览，不存盘。**
       存盘交给下面那个「按这段改」按钮 —— 边打字边 POST 是白费，
       而且半截的模板存进去，中途刷新页面就留下一条坏规则。 */
    rPreviewOnly();
    /* **没落盘 = 离开这一页会白改** → 记一笔（切页时会被拦一下）。
       清掉的地方在 regex.js：saveRegex 存住之后 / 从卡里重读之后。 */
    if (typeof 正则待应用 === 'function') 正则待应用('「正则」页有改动还没保存 —— 点这一行的「按这段改」才进卡里');
    return;
  }
  /* ============================================================
     详细模式那两个大框（查找 / 替换）**只在点「保存全部」时才读** ——
     这是故意的（半截的模板存进去会留下坏规则，见上面那段）。
     所以这里也要记一笔：不点「保存全部」就切走 = 白改。
     ============================================================ */
  if (t.hasAttribute && (t.hasAttribute('data-r-full-pat') || t.hasAttribute('data-r-full-rep'))) {
    if (typeof 正则待应用 === 'function') 正则待应用('「正则」页的两个大框改了 —— 点「保存全部」才进卡里');
    return;
  }
  var rn = t.getAttribute && t.getAttribute('data-r-name');
  if (t.hasAttribute && t.hasAttribute('data-r-name')) { REGEX_RULES[parseInt(rn, 10)].name = t.value; STORE.saveRegex(); return; }
  /* ============================================================
     一键制卡：那个大文本框**不能重画**。
     ------------------------------------------------------------
     它是 textarea —— 整页重画 = 光标跳回开头、字全选上、
     手机上键盘直接收起。所以这里只更新数据和一个字数，
     一个 render() 都不调。
     （变量页那个读法下拉就是这么栽的。）
     ============================================================ */
  if (t.hasAttribute && t.hasAttribute('data-make-src')) {
    MAKE.故事 = t.value;
    var 数 = document.getElementById('mk-count');
    if (数) 数.textContent = 一键制卡字数() + ' 字';
    return;
  }
  /* 卡名和简介同理 —— 改一个字就重画的话光标会跳 */
  if (t.hasAttribute && t.hasAttribute('data-make-name')) { MAKE.草稿.卡名 = t.value; return; }
  if (t.hasAttribute && t.hasAttribute('data-make-note')) { MAKE.草稿.一句话简介 = t.value; return; }

  /* **关系权重滑条的处理删了** —— 关系编辑器撤了。 */
  /* **调参那两块删了**（data-cfg 滑块 / ovr-floor 寿命倍率）。
     参数页没了，那些数字也进不了卡。 */
});

document.addEventListener('change', function (ev) {
  var t = 命中按钮(ev.target);
  /* 手写变量：整批用什么读法。**不重绘** —— 只换预览那一块，
     不然下拉刚选完就被销毁，看着像没选上。 */
  /* 插入位置那个下拉条 —— change 事件（select 用 click 接不到变化） */
  if (t.id === 'c-inj-pos') {
    var cep = byShort(CODE_SEL);
    if (cep) {
      mutateEntry(cep.short, {inject: Object.assign({role:''}, cep.inject, {position:t.value})});
    }
    return;
  }

  if (t.id === 'vhand-read') {
    VARS.handRead = t.value;
    try { if (typeof localStorage !== 'undefined') localStorage.setItem('eleckoi.handread', t.value) } catch (e) {}
    var 框 = document.getElementById('vhand-prev');
    if (框) 框.innerHTML = 手写预览HTML(读手写文本(), VARS.handRead);
    return;
  }
  /* **「把关系写进卡」那个下拉条的处理删了** —— 关系编辑器撤了。 */
  if (t.id === 'pv-persp') { STATE.perspective = t.value; render(); return; }
});


/* 说明气泡 / 模式切换 / 用法选择 */
document.addEventListener('click', function (ev) {
  var t = 命中按钮(ev.target);

  /* ============================================================
     手写变量：确认加入设定库 / 清空
     ------------------------------------------------------------
     用户：「能直接让作者在里面亲自写变量。并能确定加入设定库。」

     **重名的跳过，不覆盖。** 覆盖会悄悄改掉卡里已有的东西 ——
     那种「我什么都没动，它怎么变了」最难查。跳过并在预览里说清楚，
     想改那条就自己去上面那个字段改。

     **有问题的行留在框里**，让作者接着改；加成功的那些清掉。
     ============================================================ */
  if (t.id === 'vhand-add') {
    var 排 = 解析手写变量(读手写文本());
    var 加 = 0, 首个 = -1, 剩 = [];
    排.forEach(function (x) {
      if (x.问题) { 剩.push(x.原文); return }
      if (VARS.variables.some(function (v) { return v.title === x.名字 })) return;
      var nv = newVarItem();
      nv.title = x.名字;
      nv.type = x.类型;
      nv.defaultValue = x.初值;
      nv.description = x.说明;
      nv.readMode = (VARS.handRead === 'required') ? 'required' : 'on_demand';
      nv.order = VARS.variables.length;
      if (首个 < 0) 首个 = VARS.variables.length;
      VARS.variables.push(nv);
      加++;
    });
    VARS.handMsg = 加 ? ('加好了 ' + 加 + ' 个' + (剩.length ? '，还有 ' + 剩.length + ' 行有毛病，留在框里了' : ''))
                   : (排.length ? '一个都没加 —— 看下面的预览' : '上面还空着');
    存手写文本(剩.join(String.fromCharCode(10)));
    /* ============================================================
       **必须用 vSaveVars()，不能用 vSave()。**
       ------------------------------------------------------------
       vSave() 是上面那个变量点击处理器里的**局部函数** ——
       我这个处理器在另一个作用域里，调它直接 ReferenceError：
       变量加进内存了、但**一个字节都没落盘**。

       我第一版就是 vSave()，测试时发现卡里没动静、文件时间没变。
       vSaveVars() 才是全局那个（app.js 第 50 行）。

       而且它抛的时候是**静悄悄的** —— 上面几行已经改完 VARS 了，
       看起来像「加成功了」，其实没存。所以这里多一层保险。
       ============================================================ */
    if (加) {
      try { vSaveVars() } catch (e) { VARS.handMsg = '加进去了，但没存住：' + ((e && e.message) || e) }
    }
    render();
    if (加 && 首个 >= 0) 亮出新加的行('#vcard-' + 首个);
    return;
  }
  if (t.id === 'vhand-clear') {
    存手写文本('');
    VARS.handMsg = '';
    render();
    return;
  }


  /* ============================================================
     模板里的变量面板：点名字 → 插到光标处
     ------------------------------------------------------------
     用户：「他和变量之间的关系要在程序上有联系⋯⋯我写一个变量，
            然后在 ejs 界面要能出现这个变量，我就可以用来通过这个
            变量，输出一些东西。」

     **插到光标处**，不是追加到末尾 —— 作者多半是写一半想引个变量，
     追加到末尾还得自己剪回去。

     **不整页重绘。** 重绘会把 textarea 换掉，刚插进去的光标就没了。
     直接改 value + 手动存，再摆好光标。
     ============================================================ */
  /* ============================================================
     注入面板：触发方式 / 插入位置
     ------------------------------------------------------------
     **改的是这一条自己的字段**（flags / inject.position），
     和制卡页那两个控件是同一份数据 —— 两边看到的永远一致。

     为什么在模板页也要有：**EJS 条目选错触发方式等于白写**
     （选「常驻」它根本不会被渲染），得让人在这儿就能改。
     ============================================================ */
  /* 同上：按钮里包着 <b>/<span>/<i>，点在字上就碰不到 data-ctrig。 */
  var ctrigBtn = t.closest ? t.closest('[data-ctrig]') : null;
  if (ctrigBtn) {
    var ce = byShort(CODE_SEL);
    var 想 = ctrigBtn.getAttribute('data-ctrig');
    if (ce) {
      /* 三个触发标记互斥 —— 先把三个都摘掉再加新的 */
      var 留 = (ce.flags || []).filter(function (x) {
        return x !== 'always' && x !== 'keyword' && x !== 'ondemand';
      });
      /* 「关键词触发」在工作室里是靠**什么都不加**表达的 */
      if (想 === 'always' || 想 === 'ondemand') 留.push(想);
      mutateEntry(ce.short, {flags:留});
      var 名 = (CODE_TRIGGERS.filter(function (x) { return x.id === 想 })[0] || {}).label || 想;
      说一句('触发方式改成「' + 名 + '」了');
    }
    return;
  }

  /* 用法模板：点一下把整段插到光标处 */
  /* ============================================================
     **一定要用 closest，不能直接读 ev.target。**
     ------------------------------------------------------------
     用户：「为什么有时候点能在上面出代码，有时候没反应。」

     按钮长这样：
       <button data-ctpl="0"><b>状态栏</b><i>变量变人话，摆给 AI 抄</i></button>
     点在**文字**上时 ev.target 是里面的 <b> 或 <i> —— 它们没有
     data-ctpl，于是「没反应」。点在按钮的留白上才碰得到。

     这个毛病我已经犯过三次了（群聊那个 ×、变量那排按钮）——
     凡是「一个按钮里包着元素」的地方，都得 closest。
     ============================================================ */
  var ctplBtn = ev.target.closest ? ev.target.closest('[data-ctpl]') : null;
  if (ctplBtn) {
    var 第几 = parseInt(ctplBtn.getAttribute('data-ctpl'), 10);
    var 落 = 插入模板片段(模板片段(第几));
    if (落 !== false) {
      插完聚焦(落);
      说一句('插入了「' + (CODE_TEMPLATES[第几] ? CODE_TEMPLATES[第几].n : '') + '」模板');
    } else {
      说一句('没能插入 —— 先在左边选一条动态条目');
    }
    return;
  }

  var cvarMode = t.closest ? t.closest('[data-cvar-mode]') : null;
  if (cvarMode) {
    CODE_VAR_MODE = cvarMode.getAttribute('data-cvar-mode');
    render();
    return;
  }
  var cvarBtn = t.closest ? t.closest('[data-cvar]') : null;
  if (cvarBtn) {
    var 名 = cvarBtn.getAttribute('data-cvar');
    var v0 = (VARS.variables || []).filter(function (x) { return x.title === 名 })[0];
    var ta = document.getElementById('code-body');
    var ce = byShort(CODE_SEL);
    var 片段 = v0 ? 变量片段(v0, CODE_VAR_MODE) : '';
    var 落 = 插入模板片段(片段);
    if (落 !== false) 插完聚焦(落);
    else 说一句('没能插入 —— 先在左边选一条动态条目');
    return;
  }
  if (t.id === 'to-full') { 切页('author', function () { STATE.ui = 'full'; }); return; }
  if (t.id === 'explain-toggle') { STATE.explainAll = !STATE.explainAll; render(); return; }
  if (t.getAttribute && t.getAttribute('data-ui')) { STATE.ui = t.getAttribute('data-ui'); render(); return; }
  if (t.getAttribute && t.getAttribute('data-exp')) {
    /* ============================================================
       **在 <summary> 里点「?」不能连带把那一块折了。**
       ------------------------------------------------------------
       「对照表」的标题现在是 <summary>，而那枚「?」正好在里面。
       不拦的话点「?」= 点标题 = 折叠 —— 想看一眼说明，整张表收起来了。
       （和设定库那个每条的开/关按钮同一个坑。）
       ============================================================ */
    if (t.closest && t.closest('summary') && ev.preventDefault) ev.preventDefault();
    var k = t.getAttribute('data-exp');
    var 开 = !STATE.explainOne[k];
    STATE.explainOne[k] = 开;
    HELP_FOCUS = { key: k, mode: 开 ? 'box' : 'button', until: Date.now() + 2500 };
    render();
    setTimeout(focusHelpTarget, 100);
    setTimeout(focusHelpTarget, 400);
    setTimeout(focusHelpTarget, 900);
    return;
  }
  /* 注意：要点 closest，不能直接看 ev.target —— 按钮里有 <b> 和 <span>，
     点到文字上时 ev.target 是那个子元素，身上没有 data-usage */
  var uEl = t.closest ? t.closest('[data-usage]') : null;
  if (uEl) {
    var en = byShort(STATE.selected);
    if (!en) return;
    var nu = normalizeFlags(en.flags);
    nu.trigger = uEl.getAttribute('data-usage');
    mutate({ flags: packFlags(nu), visibility: nu.visibility });
  }
});

document.addEventListener('keydown', function (ev) {
  if ((ev.key !== 'Escape' && ev.key !== 'Esc') || ev.defaultPrevented) return;
  if (STATE.explainAll) return;
  var 盒 = null, 盒们 = document.querySelectorAll('[data-exp-box]'), i;
  for (i = 0; i < 盒们.length; i++) if (盒们[i].getClientRects().length) { 盒 = 盒们[i]; break; }
  if (!盒) return;
  var k = 盒.getAttribute('data-exp-box');
  if (!k || !STATE.explainOne[k]) return;
  ev.preventDefault();
  STATE.explainOne[k] = false;
  HELP_FOCUS = { key: k, mode: 'button', until: Date.now() + 2500 };
  render();
  setTimeout(focusHelpTarget, 100);
  setTimeout(focusHelpTarget, 400);
  setTimeout(focusHelpTarget, 900);
});

/* 支持 #params/full 这种组合深链 */
var 启动打开教程 = false;
location.hash.replace(/^#/, '').split('/').forEach(function (part) {
  /* 刷新恢复与编辑器识别共用登记，不再维护第二份容易漏项的名单。
     这是旧页面的恢复入口；六步控制器接入时须按工程恢复位置约束它。 */
  if (part === 'guide' && typeof 制作工作台接线 !== 'undefined' && document.getElementById('maker-workbench-root')) {
    启动打开教程 = true;
  } else if (已知页面(part)) STATE.mode = part;
  /* **专家已经和详细合并了。**
   原来三档：简单（三块+折叠）/ 详细（全展开）/ 专家（再露出代码面板）。
   但详细和专家的差别只有一块代码面板 —— 多加一档不值得，
   反而让人纠结"我该选哪个"。现在两档，专家那部分归到详细里。
   **老的深链 expert 仍然认**，落到详细（不然收藏的链接会失效）。 */
  if (part === 'expert') STATE.ui = 'full';
  else if (['simple', 'full'].indexOf(part) >= 0) STATE.ui = part;
  if (/^[IEC][0-9]+$/.test(part)) STATE.selected = part;
});

window.addEventListener('error', function (ev) {
  var b = errBrief(ev.error || ev.message);
  GLOBAL_ERRORS.push({ label: '脚本错误', msg: b.msg, stack: b.stack });
  showErrors();
});

window.addEventListener('unhandledrejection', function (ev) {
  var b = errBrief(ev.reason);
  GLOBAL_ERRORS.push({ label: '异步错误（被 Promise 吞掉的那种）', msg: b.msg, stack: b.stack });
  showErrors();
});

/* 下拉条：**只在选完之后**（change）才重绘。
   以前挂在 click 上 —— 用户点一下想展开，render() 就把 <select> 换掉了，
   浏览器的下拉跟着关掉，看起来像"点一下就消失"。
   （元素被替换 = 交互被打断，这是重绘型 UI 的经典坑。） */
/* ============================================================
   界面密度那一条右边的小字 —— **跟着页和档一起换**
   ------------------------------------------------------------
   两件事都要顾：
     ① 说清「这一档会看到什么」—— 不写清楚的话，用户切来切去
        也不知道差别在哪。
     ② **同一页的两句必须等长** —— 不等长的话整行重新居中，
        按钮会横移。（原来 208px ↔ 172px，横移 18px。）
   宽度也写死在 CSS 里，双保险。

   三页各说各的：
     制卡   —— 三块常用的 vs 每个字段
     变量   —— 点模板用方框 vs 类型/默认值/规则那些原始字段
     动态条目 —— 挑效果看代码 vs 控制器清单+注入面板那些
   （同一页两句都是 8 个字，见上面第 ② 条。）
   ============================================================ */
var UI_HINT = {
  author: { simple: '只显示常用的三块', full: '把每个字段都摊开' },
  vars:   { simple: '只显示常用的三块', full: '把每个字段都摊开' },
  regex:  { simple: '挑一条、填填空、看效果', full: '把正则原文和格式规定摊开' },
  code:   { simple: '只挑效果，看代码', full: '把字段和清单摊开' },
};
/* ============================================================
   **「简单 / 详细」旁边那个 ? 说的是真话**（走查 Y3 · 2026-10-26）
   ------------------------------------------------------------
   原来它的 title 是「只显示常用的三块（人 / 事 / 规矩）。要加别的板块，
   去「设定位」那一页开。」——两处都不对：

     ① **全工程没有「设定位」这一页**（`切页()` 的目标里没有它），
        作者照着找，只会以为是自己没找到；
     ② 简单 / 详细 换的也不是「板块」（三块一直在），
        而是**编辑区露出几个字段**（内容类型 / 角色 / 插入位置 / 其它属性
        只在详细里）。

   现在不指路了：点一下在下面**原地展开**一段完整说明，再点收起。
   ============================================================ */
var UI_HINT_NOTE = '简单 / 详细 换的是「这一页露出多少东西」：简单只留最常用的几格（名字 / 一句话 / 正文），' +
  '格式按板块帮你拼好；详细把 内容类型 / 角色 / 插入位置 / 其它属性 这些字段全摊开。' +
  '改的只是「显示多少」，不动卡里已经写好的内容 —— 随时切，不用重填。';

function uiHintNow() {
  var el = document.getElementById('uirow-hint');
  if (!el) return;
  var 表 = UI_HINT[STATE.mode] || UI_HINT.author;
  el.textContent = 表[STATE.ui] || '';
  /* 说明直接挂在 title 上，点开也是同一句 —— 不另写一份，免得两处说岔 */
  el.title = UI_HINT_NOTE;
}
try {
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || t.id !== 'uirow-hint') return;
    var 盒 = document.getElementById('uirow-note');
    if (!盒) return;
    var 开着 = (盒.hidden === false);
    盒.textContent = UI_HINT_NOTE;
    盒.hidden = 开着;
  });
} catch (e) {}

/* ============================================================
   新加的条目要“被看见”：滚过去 + 闪一下 + 光标落进去
   ------------------------------------------------------------
   没有这一步的话，点了按钮屏幕上没变化 —— 用户只会以为坏了。
   （实测过：内存和服务器都真的加上了，纯粹是“没反馈”。）

   **传进来的选择器不要带那个“最后一个同类”的伪类。**
   它是按 **tagName** 算的，不是按 class —— 卡片都是 div，
   旁边还有别的 div，于是经常选不中（正则页就踩了这个坑）。
   这里直接取“所有匹配里的最后一个”，语义明确，不看 DOM 细节。

   滚动不用平滑动画：那要几百毫秒，期间用户还是“看不到变化”，
   等于反馈延迟了。
   ============================================================ */
function 亮出新加的行(sel) {
  var 全 = [];
  try { 全 = document.querySelectorAll(sel) } catch (e) { return }
  var el = 全[全.length - 1];
  if (!el) return;
  try { el.scrollIntoView({ block: 'center' }) } catch (e) { try { el.scrollIntoView() } catch (e2) {} }
  el.classList.add('flash');
  setTimeout(function () { try { el.classList.remove('flash') } catch (e) {} }, 1500);
  /* 光标落到名字框 —— 用户加一条本来就是要给它起名 */
  var inp = el.querySelector ? el.querySelector('input, select, textarea') : null;
  if (inp) { try { inp.focus(); if (inp.select) inp.select() } catch (e) {} }
}

/* ============================================================
   **标签栏不能拖动 —— 顺序写死在 index.html 里。**
   ------------------------------------------------------------
   这里原来有个「拖动排序」：mousedown 记下从哪来、mousemove 算落点、
   mouseup 落地，顺序存 localStorage。**整个删了。**

   用户：「标签页按照这样的顺序固定好，不要随便移动了」。

   而且它本来就误伤过：落点用的是「插入位置」语义，所以点标签的
   **右半边**算出来是 `to = from + 1`，一次普通点击鼠标抖一两像素就
   把它往右挪了一位。当时的补丁是加 5px 阈值 —— 那是在给一个
   本来就不该有的功能打补丁。

   现在顺序只认 index.html 里那几行，没有任何代码去动它。
   ============================================================ */

document.addEventListener('change', function (ev) {
  // 下拉选定时保存，保留现有 DOM 和焦点。
  var vvSel = ev.target;
  if (vvSel?.tagName === 'SELECT' && (vvSel.hasAttribute('data-vv-read') || vvSel.hasAttribute('data-vv-def'))) {
    var 读法 = vvSel.hasAttribute('data-vv-read');
    var 变量 = VARS.variables[Number(vvSel.getAttribute(读法 ? 'data-vv-read' : 'data-vv-def'))];
    if (!变量) return;
    if (读法) {
      if (!VAR_READ.some(function (m) { return m.id === vvSel.value; })) return;
      变量.readMode = vvSel.value;
    } else {
      /* 固定选项：只接受候选列表里的值。按变量类型转换后再判断，
         数字型空串不算值；命中才走「候选表」落盘，成功之前不动 VARS。 */
      var cs = 变量.固定选项;
      if (Array.isArray(cs) && (变量.type === 'number' || 变量.type === 'string')) {
        var 原值 = 变量.defaultValue;
        var 原文 = vvSel.value;
        var 转值 = 变量.type === 'number' ? Number(原文) : String(原文);
        if (原文.trim() === '' || (typeof 转值 === 'number' && !isFinite(转值)) || cs.indexOf(转值) < 0) {
          vvSel.value = 原值;
          return;
        }
        var 变量index = Number(vvSel.getAttribute('data-vv-def'));
        var 变量id = 变量.id;
        var 原工程 = STORE.project, 原库 = STORE.vault;
        var stillCurrent = function () {
          return vvSel.isConnected &&
            STORE.project === 原工程 && STORE.vault === 原库 &&
            VARS.variables[变量index] && VARS.variables[变量index].id === 变量id;
        };
        var needsReload = false;
        var candidate;
        try { candidate = JSON.parse(JSON.stringify(VARS)); } catch (e) { vvSel.value = 原值; return; }
        candidate.variables[变量index].defaultValue = String(转值);
        vvSel.disabled = true;
        vvSel.setCustomValidity('');
        STORE.saveVarsCandidate(candidate).then(function (r) {
          if (!stillCurrent()) return;
          if (r && (r.saved || r.conflict)) needsReload = true;
          if (!r || r.ok !== true) {
            if (!(r && (r.saved || r.conflict))) vvSel.value = 原值;
            vvSel.setCustomValidity((r && r.error) || '保存失败');
            vvSel.disabled = false;
            try { vvSel.reportValidity(); } catch (e) {}
            return;
          }
          vvSel.setCustomValidity('');
        }).catch(function (e) {
          if (!stillCurrent()) return;
          vvSel.value = 原值;
          vvSel.setCustomValidity((e && e.message) || String(e) || '保存失败');
          vvSel.disabled = false;
          try { vvSel.reportValidity(); } catch (e2) {}
        }).then(function () {
          if (!stillCurrent()) return;
          vvSel.disabled = needsReload;
        });
        return;
      }
      if (变量.type !== 'boolean' || !['true', 'false'].includes(vvSel.value)) return;
      变量.defaultValue = vvSel.value;
    }
    vSaveVars();
    return;
  }
  /* 时间线的时间标记：**失焦或回车才存**，输入过程中不重绘 */
  var tli = ev.target && ev.target.closest ? ev.target.closest('[data-tl-in]') : null;
  if (tli) { timelineSetWhen(tli.getAttribute('data-tl-in'), tli.value.trim()); return; }
  /* 归类勾选框：**只改样式，不整页重绘** —— 重绘会把勾选框换掉、滚动跳走 */
  var rsp = ev.target && ev.target.closest ? ev.target.closest('[data-rs-pick]') : null;
  if (rsp) {
    var ri = parseInt(rsp.getAttribute('data-rs-pick'), 10);
    RESLOT.picked[ri] = rsp.checked;
    if (rsp.parentNode) rsp.parentNode.classList.toggle('on', rsp.checked);
    return;
  }
  /* 自定义配色：**只存值 + 重上色，不整页重绘** ——
     重绘会把 input[type=color] 换掉，正在拖的取色器就断了。
     （和下拉条、参数输入框是同一个坑。） */
  var cin = ev.target && ev.target.closest ? ev.target.closest('[data-cst]') : null;
  if (cin) {
    APPEAR.custom[cin.getAttribute('data-cst')] = cin.value;
    saveAppearance();
    applyAppearance();
    renderAppearance();
    return;
  }
  /* **玩法那两块删了**（下拉条 + 参数输入框的处理）。 */
});

var 制作启动完成 = false;
/* 启动失败也要说话，不能白屏 */
STORE.boot().then(function () {
  var 载入 = [STORE.loadCard(), STORE.loadRegex(), STORE.loadLib(), STORE.loadOpenings(), STORE.loadVars(), STORE.loadApps()];
  if (STORE.live && typeof 载入导图 === 'function') {
    载入.push(载入导图(false).then(function (结果) {
      if (!结果 || !结果.ok) throw new Error((结果 && 结果.error) || '读取作品模式失败');
    }));
  }
  return Promise.all(载入);
}).then(function () {
  prefsLoad();
  /* 上次改名留下的快照（如果有）—— 让「改回去」按钮出现 */
  if (typeof AI改名捡回快照 === 'function') AI改名捡回快照();
  prefsFixSelection();
  制作启动完成 = true;
  render();
  if (启动打开教程) {
    启动打开教程 = false;
    制作工作台接线.打开教程();
  }
}).catch(function (err) {
  var b = errBrief(err);
  GLOBAL_ERRORS.push({ label: '启动失败', msg: b.msg, stack: b.stack });
  try { 制作启动完成 = true; render(); } catch (e2) {}
  showErrors();
});

/* ============================================================
   **这个服务跑的是不是旧代码？（2026-10-16）**
   ------------------------------------------------------------
   用户报过三次「改了没用」，每次原因都一样：**进程没重启**。
   服务是几小时前起的，跑的是改动前的代码 —— 而界面上看不出来。
   （最近一次：AI 一直报 400 MissingSessionID，其实是因为那个进程
     还是加 x-opencode-session 头之前的版本。）

   所以启动后问一句 /api/stale：它拿「启动时指纹」和「盘上现在指纹」比。
   不一样就在右上角版本号旁边标红，点一下告诉你怎么重启。
   ============================================================ */
(function 查代码过期() {
  var 查 = function () {
    fetch('/api/stale', { cache: 'no-store' }).then(function (r) { return r.json() }).then(function (d) {
      var el = document.getElementById('brand-ver')
      if (!el || !d) return
      if (d.过期) {
        el.textContent = el.textContent + ' ⚠ 旧代码'
        el.title = '这个服务是旧代码跑起来的（启动时 ' + d.启动时 + ' → 现在是 ' + d.现在 + '）。'
          + '关掉这个制卡器窗口重新打开（或者跑 重启制卡器.cmd）就更新了。'
        el.style.color = 'var(--warn-c, #c0392b)'
        el.style.cursor = 'help'
      }
    }).catch(function () { })
  }
  /* 页面起来后再问，别和首屏抢。
     **定时器要判存在** —— 测试沙箱里没有 setInterval，直接用会把 app.js 整个加载搞挂
     （实测：报 setInterval is not defined，然后 550 条全崩）。 */
  if (typeof setTimeout === 'function') setTimeout(查, 1200)
  if (typeof setInterval === 'function') setInterval(查, 60000)
})()

/* ============================================================
   **界面上不要写解释文字，写成问号**（用户 2026-10-16 定的规矩）
   ------------------------------------------------------------
   用户原话：「这一段解释没必要，真要放，也隐藏起来，做成问号，
   所有的解释都一样。其他页面都要如此。」

   所以：界面上只留标题/按钮，说明一律收进一个 `?` 里（鼠标停上去才显示）。
   写新界面时用 问('说明')，别再往页面上堆句子。
   ============================================================ */
function 问(说明) {
  return '<span class="q" title="' + String(说明 || '').replace(/"/g, '') + '">?</span>';
}

/* ============================================================
   **五步流程条**（2026-10-16）
   ------------------------------------------------------------
   点哪一步就切到那个板块；当前在哪一步高亮。
   思维导图标「可选」—— 用户说它只是可视化的事件脉络操作中心，
   变量/词条/EJS 的汇总控制台，不做也能出卡。
   ============================================================ */
/* ============================================================
   **galgame 大开关（三处共用：一键制卡 / 美化 / 思维导图）**
   用户：「勾选做成开关，与美化、思维导图联动；三处都要很明显的图标，颜色鲜艳。」
   真源只有一个：STORY.图.模式（存 storymap.json）。三处开关都调 设卡类型()。
   ============================================================ */
function 是GAL卡() {
  try { return !!(typeof STORY !== 'undefined' && STORY.图 && STORY.图.模式 === 'galgame') } catch (e) { return false }
}
function galgame开关HTML(位置) {
  var 开 = 是GAL卡();
  return '<button class="gal-switch' + (开 ? ' on' : '') + '" data-gal-switch="1" title="' + esc((开 ? '当前是 galgame 卡' : '当前是普通卡') + '：点一下切换整张卡的类型（三处联动；不是 galgame 就是普通卡，普通卡没有好感度与第二格式词条）') + '">' +
    '<span class="gal-ico">🎮</span><b>galgame</b><i>' + (开 ? '开' : '关') + '</i>' +
    '<em>' + (开 ? '好感度系统 · 数值与难度 · 第二个格式词条' : '普通卡：基础格式 · 无好感度 · 单个格式词条') + '</em></button>';
}
try {
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-gal-switch]') : null;
    if (!b) return;
    if (ev.preventDefault) ev.preventDefault();
    if (typeof 设卡类型 === 'function') 设卡类型(!是GAL卡());
    else if (typeof 说一句 === 'function') 说一句('导图页还没载入，等它载入再切');
  });
} catch (e) {}

/* ============================================================
   **AI 提示词统一样板：变量 / 条件 / EJS 格式规范**（用户 2026-10-18：
   「各个地方的 AI 提示都要修改，包括 galgame、一键制卡、思维导图一键修复、美化，变量和 EJS 格式都要统一」）
   ------------------------------------------------------------
   所有 AI 提示词生成处都拼这一段，别各写一套；改规范只改这里。
   ============================================================ */
function AI格式规范() {
  return [
    '【变量与条件格式（必须严格遵守，违反的条目会被体检打回）】',
    '1. 变量命名：一次性旗标 旗_<人物>_<事件键>（布尔，初值 false）；好感/数值 好感度_<人物>（数值，初值 0，必须给上下限）；次数 次数_<事件键>（数值，初值 0，必须给上限）；状态 状态_<对象>（枚举，初值取第一项）。名字只允许中文/字母/数字/下划线，禁止空格与标点。',
    '2. 事件门槛/连线条件只允许结构化三元组：变量 + 比较符 + 字面量。布尔只允许 = true / = false；数值只允许 ≥ > = ≤ < ≠；枚举只允许 = 取值。',
    '3. EJS 只允许这种形式：getvar("变量名") 比较符 字面量；多个条件用 && 连接、每个原子加括号。例：(getvar("好感度_阿棠") >= 60) && (getvar("旗_地球号_起航") == true)。禁止裸变量名、函数调用、||、! 等自由表达式。',
    '4. 变量必须先登记后引用；给出新变量时必须同时写：名称 / 类型（布尔|数值|枚举）/ 初值 / 上下限（数值必填）/ 一句话说明。',
    '5. 多条线指向同一事件默认是「或门」（任一到即可）；需要「与门」时写明是哪两条入边、合并后的条件（A 且 B），并提示作者确认合并。',
    '6. 每条连线必须判断「错过型」：一次性/错过就再也回不来的分支写 错过型:true（并在理由里说明为什么错过就没了）；可反复触发的写 错过型:false。事件级的「可错过性」同理：必发生 / 错过型 二选一，别留空。',
    '7a. 媒体只允许输出代号 #<类型字母><数字>（CG=P / 立绘=L / 背景=B / 音频=A / 视频=V）；不要输出文件路径、HTML、播放器。程序会按代号生成 mdc-<代号小写> / mstop-<代号小写> 正则，AI 不要自己编规则 id。',
    '7b. 固定标题词条只有这两类：`输出格式规定` / `输出格式规定（新窗口）`（普通卡只第一条）；台词只用 【say 角色 心情】台词【/say】。',
    '7. 可重复事件必须写清重复性：计数变量 次数_<事件键> + 上限 + 停止条件（或幂等旗标 旗_<人物>_<事件键>）；一次性事件必须写幂等旗标，缺了会反复结算。',
  ].join('\n');
}

/* ============================================================
   右下角滚动助手（用户 2026-10-18：所有页面滚动时出现上下箭头，点一下到顶/到底）
   —— 任何可滚动容器滚动时出现，停下 1.2s 淡出；↑ 回顶、↓ 到底。
   ============================================================ */
try {
  (function () {
    var 钮 = document.getElementById('to-top-btn');
    if (!钮 && document.body) {
      钮 = document.createElement('div');
      钮.id = 'to-top-btn';
      钮.className = 'to-top-btn';
      钮.innerHTML = '<button type="button" data-to-top="1" title="回到顶部">↑</button>' +
        '<button type="button" data-to-bottom="1" title="到最底部">↓</button>';
      document.body.appendChild(钮);
    }
    if (!钮 || 钮.__绑过) return;
    钮.__绑过 = true;
    var 最近 = null, 藏表 = null;
    var 目标 = function () {
      if (最近 && 最近.scrollHeight > 最近.clientHeight + 8 && 最近 !== document.body && 最近 !== document.documentElement) return 最近;
      return document.scrollingElement || document.documentElement;
    };
    var 刷新 = function () {
      var t = 目标();
      var 有滚动 = t && t.scrollHeight > t.clientHeight + 40;
      var 偏了 = t && (t.scrollTop > 40);
      钮.classList[有滚动 ? 'add' : 'remove']('has-scroll');
      钮.classList[偏了 ? 'add' : 'remove']('on');
      if (藏表) clearTimeout(藏表);
      藏表 = setTimeout(function () { 钮.classList.remove('on'); }, 1600);
    };
    document.addEventListener('scroll', function (ev) { 最近 = ev.target; 刷新(); }, true);
    document.addEventListener('click', function (ev) {
      var t = ev.target; if (!t || !t.closest) return;
      var 上 = t.closest('[data-to-top]'), 下 = t.closest('[data-to-bottom]');
      if (!上 && !下) return;
      ev.preventDefault();
      var 盒 = 目标(); if (!盒) return;
      try { 盒.scrollTo({ top: 上 ? 0 : 盒.scrollHeight, behavior: 'smooth' }) }
      catch (e) { 盒.scrollTop = 上 ? 0 : 盒.scrollHeight; }
      钮.classList.remove('on');
    });
    setTimeout(刷新, 800);
  })();
} catch (e) {}

/* ============================================================
   **作者选项：启用框与候选行只做界面反馈，不碰真值**
   ------------------------------------------------------------
   委派在 document 的 change 上，只认 [data-vopt-form] 里面那两样：
     data-vopt-enabled（勾选框）—— 可见性跟着它走：勾上才显示
       行输入框和「默认值」下拉所在的 label，取消勾就藏起来；
     data-vopt-lines（多行输入）—— 按换行拆开、只用 trim 判空，
        每行原文保留；用 createElement('option') 逐个重建默认下拉
        （value 与 textContent 都写这一行原文）。旧值按变量类型匹配：
        number 走非空有限 Number，string 走原文严格相等；命中就选
        中那条原行，没命中回到「请选择」。
   这里**不写 VARS、不保存**，只改 DOM；落盘仍走原有那条路。
   guard 用 window.VOPT_CHANGE_BOUND，重复加载不会绑第二遍。
   ============================================================ */
function bindAuthorOptionsChange() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.VOPT_CHANGE_BOUND) return;
  window.VOPT_CHANGE_BOUND = true;

  /* 默认值下拉只认专用属性；没有就返回 null，不再退回第一个 select */
  function 默认下拉(form) {
    if (!form) return null;
    return form.querySelector('select[data-vopt-default]');
  }

  /* 勾选框决定「行输入框」和「默认值 label」显不显示 */
  function 同步可见(form, 开) {
    if (!form) return;
    /* 行输入框外层有 label（初始 hidden）；只显隐 textarea 会被外层挡住，
       所以 textarea 和它最近的 label 一起同步 */
    var 框 = form.querySelector('textarea[data-vopt-lines]');
    if (框) {
      框.hidden = !开;
      框.style.display = 开 ? '' : 'none';
      var 框标 = 框.closest ? 框.closest('label') : null;
      if (框标) {
        框标.hidden = !开;
        框标.style.display = 开 ? '' : 'none';
      }
    }
    var 选 = 默认下拉(form);
    var 标 = 选 && 选.closest ? 选.closest('label') : null;
    if (标) {
      标.hidden = !开;
      标.style.display = 开 ? '' : 'none';
    }
  }

  /* 行变化时重建候选：空行只判 trim，行原文保留；旧值按变量类型匹配 */
  function 重建默认(form) {
    var 选 = 默认下拉(form);
    if (!选) return;
    var 框 = form.querySelector('textarea');
    var 旧 = String(选.value == null ? '' : 选.value);
    var 项 = [];
    var 原 = 框 ? String(框.value == null ? '' : 框.value).split(/\r?\n/) : [];
    for (var i = 0; i < 原.length; i++) {
      if (原[i].trim()) 项.push(原[i]);
    }
    var 变量 = (typeof VARS !== 'undefined' && VARS && VARS.variables)
      ? VARS.variables[Number(form.dataset.voptForm)] : null;
    var 类型 = 变量 ? 变量.type : '';
    while (选.firstChild) 选.removeChild(选.firstChild);
    var 占 = document.createElement('option');
    占.value = '';
    占.textContent = '请选择';
    选.appendChild(占);
    var 命中 = null;
    for (var j = 0; j < 项.length; j++) {
      var o = document.createElement('option');
      o.value = 项[j];
      o.textContent = 项[j];
      选.appendChild(o);
      if (命中 === null) {
        if (类型 === 'number') {
          if (旧 !== '' && isFinite(Number(旧)) && isFinite(Number(项[j]))
            && Number(项[j]) === Number(旧)) 命中 = 项[j];
        } else if (项[j] === 旧) {
          命中 = 项[j];
        }
      }
    }
    选.value = 命中 === null ? '' : 命中;
  }

  document.addEventListener('change', function (ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    var form = t.closest('[data-vopt-form]');
    if (!form) return;
    if (t.hasAttribute && t.hasAttribute('data-vopt-enabled') && t.type === 'checkbox') {
      同步可见(form, !!t.checked);
      return;
    }
    if (t.hasAttribute && t.hasAttribute('data-vopt-lines')) {
      重建默认(form);
      return;
    }
  });
}

try { bindAuthorOptionsChange(); } catch (e) {}
