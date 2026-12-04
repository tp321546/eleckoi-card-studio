/* ============================================================
   vars-detect.js · 「从卡里认出变量」
   ------------------------------------------------------------
   用户：「做一个认出变量的按钮并且让功能成功实现」
        「不是要和卡对应，而是和酒馆的那套变量系统对应，
          不要说换了一张卡就不行了。」

   认的是**酒馆变量系统的那几种标准来源**（换个卡也在同样的地方）：
     tavern_helper.variables / [InitVar] / registerMvuSchema /
     [Mvu_update] 更新规则 / 开场白里的 <initvar>
   逻辑照 ElecKoi 自己的 mvuImport.ts 搬的，在 engine.js 里（mv* 那一族）。
   上面几种都没有时，才回退到「读文本状态栏块」。

   **只认不写。** 认出来先列给你看，勾了才写进变量表。
   （这个项目里删错过一次作者自己加的变量，所以这条守得死。）
   ============================================================ */

var DETECT = {
  读过: false,      /* 问过服务端了吗 */
  有来源: false,    /* 这张卡带不带酒馆变量系统 */
  果: null,         /* 认出变量() 的返回值 */
  选: {},           /* 组名 → 勾没勾 */
  忙: false,
  错: ''
};

/* 认一遍。**异步** —— 要问服务端拿那张卡存的变量来源。 */
function 认变量开始() {
  if (DETECT.忙) return;
  DETECT.忙 = true;
  DETECT.错 = '';
  render();
  fetch('/api/tavern-mvu', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      DETECT.有来源 = !!(d && d.有);
      var 果 = 认出变量({
        酒馆变量: (d && d.源) || {},
        条目们: CARD.entries.map(function (e) { return { title: e.title, body: e.body || '' } }),
        开场们: (OPENINGS.items || []).map(function (o) { return { content: o.content || '' } })
      });
      DETECT.果 = 果;
      DETECT.读过 = true;
      DETECT.忙 = false;
      /* **默认勾上「有初始值」的那些。**
         只有说明、没找到真值的组（作者在别处写的模板）默认不勾 ——
         它们的默认值全是空，写进去只会给 AI 一堆空变量。 */
      DETECT.选 = {};
      (果.组 || []).forEach(function (g) {
        if (g.把握 === '有初始值') DETECT.选[g.名] = true;
      });
      render();
    })
    .catch(function (e) {
      DETECT.忙 = false;
      DETECT.读过 = true;
      DETECT.错 = e.message;
      render();
    });
}

function 认变量关掉() {
  DETECT.果 = null;
  DETECT.读过 = false;
  DETECT.错 = '';
  render();
}

/* 勾了几个、一共几个变量 */
function 认变量选中统计() {
  if (!DETECT.果) return { 组数: 0, 变量数: 0 };
  var 组数 = 0, 变量数 = 0;
  (DETECT.果.组 || []).forEach(function (g) {
    if (!DETECT.选[g.名]) return;
    组数 += 1;
    g.项.forEach(function (x) { 变量数 += x.子 ? x.子.length : 1 });
  });
  return { 组数: 组数, 变量数: 变量数 };
}

/* 把认出来的并进变量表。**追加，不覆盖** —— 已经有的同名不重复建。 */
/* 把认出来的并进变量表。

   **要能重复点。** 用户：「我点了一次自动加载变量后，又重新认，
   然后又点一次加载，会导致重复吗？」

   会 —— 而且一开始真会（实测 120 → 240 → 360）。
   根子是两个去重表的**键格式不一样**：
     一边按「名字路径」拼（父名/子名），一边按「id」拼，
     两边的键永远对不上，于是每次都当真新的加一遍。

   现在统一成「父的**最终 id** + 名字」这一把尺子，
   而且**组和变量的键都用它** —— 认多少次都只加新的。
   ============================================================ */
function 认变量写入() {
  var 选 = Object.keys(DETECT.选).filter(function (k) { return DETECT.选[k] });
  if (!选.length) { window.alert('一组都没勾'); return }
  var 配 = 变量提议转配置(DETECT.果, 选);

  /* ============================================================
     **根上的变量要跟着「（最外层）」那一组走。**（2026-10-30 补的真 bug）
     ------------------------------------------------------------
     `变量提议转配置` 那边把 objectId 为空的变量**一律留下** ——
     它们「没归到任何组」，本来就不该被组过滤掉，所以它那么写是有道理的。

     但界面上这组是有名字的：「（最外层）」。
     于是**只勾了「队伍」、没勾「（最外层）」，根上的「版本」照样被写进去**。
     实测：只勾一组，变量表里多出一条没人勾的 —— 正是「只认不写、勾了才写」
     最怕的那种坏法，而且不报错。

     这里按勾选再筛一遍：根变量只有「（最外层）」也被勾上时才留。
     （带 objectId 的变量由 `变量提议转配置` 按组筛，不用管。）
     ============================================================ */
  if (选.indexOf('（最外层）') < 0) {
    var 根名 = {};
    ((DETECT.果 && DETECT.果.组) || []).forEach(function (g) {
      if (g.名 !== '（最外层）') return;
      (g.项 || []).forEach(function (x) { if (!x.子) 根名[x.名] = true });
    });
    if (Object.keys(根名).length) {
      配.variables = (配.variables || []).filter(function (v) { return v.objectId || !根名[v.title] });
    }
  }

  if (!配.objects.length && !配.variables.length) { window.alert('没造出东西'); return }

  /* **id 要重发。** 认出来那套 id 是临时的（'vo-1' / 'v-7'），
     直接用会和卡里已有的撞 —— 撞了之后两条变量指着同一个对象，
     删一个另一个也跟着变。 */
  var 前缀 = 'vd' + Date.now().toString(36);
  var 映射 = {};
  (配.objects || []).forEach(function (o, i) { 映射[o.id] = 前缀 + 'o' + i });

  /* ---- 卡里已经有什么 ---- */
  var 已有组 = {};    /* '父最终id\u0000组名' → 组 id */
  (VARS.objects || []).forEach(function (o) {
    已有组[(o.parentId || '') + '\u0000' + o.name] = o.id;
  });
  var 已有变量 = {};  /* '对象id\u0000标题' → true */
  (VARS.variables || []).forEach(function (v) {
    已有变量[(v.objectId || '') + '\u0000' + v.title] = true;
  });

  var 加组 = 0, 加变量 = 0, 跳过组 = 0, 跳过变量 = 0;
  /* 先建组 —— 变量要挂在它们身上。
     **父要先于子处理**（提议里就是这么排的），
     不然子的键会拿不到父的最终 id。 */
  var 组id表 = {};    /* 新 id → 最终 id（可能是复用的老 id） */
  (配.objects || []).forEach(function (o) {
    var 新id = 映射[o.id];
    /* **父要用「最终 id」，不是新 id。** 父被复用时它就是老的那个。 */
    var 父最终 = o.parentId ? (组id表[映射[o.parentId]] || 映射[o.parentId] || '') : '';
    var 键 = 父最终 + '\u0000' + o.name;
    if (已有组[键]) { 组id表[新id] = 已有组[键]; 跳过组++; return }
    VARS.objects.push({
      id: 新id, name: o.name, parentId: 父最终, enabled: true,
      description: o.description || '', updateRule: o.updateRule || '',
      dynamicKey: !!o.dynamicKey, order: (VARS.objects || []).length,
      treeViewOrder: (VARS.objects || []).length, createdAt: '', updatedAt: ''
    });
    组id表[新id] = 新id;
    已有组[键] = 新id;
    加组 += 1;
  });
  (配.variables || []).forEach(function (v) {
    var 落 = v.objectId ? (组id表[映射[v.objectId]] || 映射[v.objectId] || '') : '';
    var 键 = 落 + '\u0000' + v.title;
    if (已有变量[键]) { 跳过变量++; return }
    VARS.variables.unshift({
      id: 'v' + 前缀 + (++加变量), title: v.title, objectId: 落, enabled: true,
      type: v.type || 'text',
      defaultValue: String(v.defaultValue == null ? '' : v.defaultValue),
      description: v.description || '', updateRule: v.updateRule || '',
      /* **默认「按需」，不是「必读」。**
         一张卡认出来可能有上百个变量，全设成「每轮必读」的话，
         AI 每次列变量都要拿回上百条 —— 那是白烧额度。
         ElecKoi 自己导 MVU 卡用的也是 on_demand。
         要哪几条每轮都在，在下面一张张改（或者用「全选必读」那个按钮）。 */
      readMode: v.readMode && v.readMode !== 'required' ? v.readMode : 'on_demand',
      order: 0, treeViewOrder: 0,
      writers: [], gates: [], conds: [],
      icon: v.icon || '📝', kind: v.kind || 'detected',
      fromEntry: '', updateRuleManual: false
    });
    已有变量[键] = true;
  });
  /* 作者自己写了 schema 的就留着（高级用法）；空的时候引擎会照变量表生成 */
  if (!VARS.schemaCode && 配.schemaCode) VARS.schemaCode = 配.schemaCode;

  vSaveVars();
  DETECT.果 = null;
  DETECT.读过 = false;
  DETECT.选 = {};
  render();
  if (typeof 说一句 === 'function') {
    var 话 = '加了 ' + 加组 + ' 个组、' + 加变量 + ' 个变量';
    /* **跳过的要报出来。** 不然连点两次看着「什么都没发生」，
       会以为是坏了。 */
    if (跳过组 || 跳过变量) 话 += '（' + (跳过组 + 跳过变量) + ' 个已经有的跳过了，没重复加）';
    说一句(话);
  }
}

/* 面板。没认过就只有一个按钮。 */
function 认变量面板() {
  var h = '';
  h += '<div class="vsec vdetect"><div class="vsec-h">从这张卡里认出变量' +
    '<span>认的是酒馆变量系统那几种标准来源 —— 换个卡也一样认</span></div>';

  if (DETECT.忙) {
    h += '<div class="pnote">在读这张卡……大卡要几秒。</div></div>';
    return h;
  }
  if (DETECT.错) {
    h += '<div class="vdet-err">读不成：' + esc(DETECT.错) + '</div>' +
      '<button class="run-btn ghost" data-vdet-close="1">关掉</button></div>';
    return h;
  }

  if (!DETECT.果) {
    h += '<div class="vdet-head">' +
      '<button class="run-btn" data-vdet-go="1">认一遍看看</button>' +
      '<span class="pnote" style="margin:0">只认不写 —— 认出来先列给你看，勾了才写进变量表。</span>' +
      '</div>' +
      '<div class="pnote" style="margin-top:8px">会按这个顺序找：' +
      '<b>tavern_helper.variables</b> → <b>[InitVar] 条目</b> → ' +
      '<b>registerMvuSchema</b> → <b>[Mvu_update] 更新规则</b> → ' +
      '<b>开场白里的 &lt;initvar&gt;</b>。' +
      '<br>都没有的话，才去读开场白里那种 <code>[组] 键: 值 [/组]</code> 的文本块' +
      '（那类卡很多，但它不算标准，认出来会标上）。</div>';
    h += '</div>';
    return h;
  }

  /* ---- 认出来了 ---- */
  var 果 = DETECT.果;
  var 选 = 认变量选中统计();
  h += '<div class="vdet-head">' +
    '<span class="vdet-where">' + esc(果.路子) + '</span>' +
    (果.标准 ? '<b class="vdet-tag ok">标准来源</b>' : '<b class="vdet-tag warn">兜底认法</b>') +
    '<span class="vdet-n">认出 ' + 果.统计.组数 + ' 组 · ' + 果.统计.变量数 + ' 个变量</span>' +
    '<span style="margin-left:auto"></span>' +
    '<button class="run-btn" data-vdet-write="1"' + (选.变量数 ? '' : ' disabled') + '>' +
    (选.变量数 ? '写进变量表（' + 选.组数 + ' 组 · ' + 选.变量数 + ' 个）' : '一组都没勾') + '</button>' +
    '<button class="run-btn ghost" data-vdet-close="1">不要了</button>' +
    '<button class="run-btn ghost" data-vdet-go="1" title="重认一遍（比如刚改了开场白）">重认</button>' +
    /* **没初始值的那几组也得能加进去。**
       用户：「大部分都是默认 0，然后通过正则等让玩家自己输入，
              然后给 ai 发送输入的信息，让 ai 自动回复，产生变量。」
       对 —— 那些值确实是**玩着玩着长出来的**，开头是空的。
       所以不是「不能要」，是「默认不替你要」。给一个一键勾上。 */
    /* **括号不能少。** `cond ? 'A' : '' + 'B'` 里 `+` 比 `?:` 先算 ——
       条件为真时只会出 'A'，「全不勾」就没了（写错过一次）。 */
    ((DETECT.果.组 || []).some(function (g) { return g.把握 !== '有初始值' })
      ? '<button class="run-btn ghost" data-vdet-all="1" title="那些认不出初始值的组也一起写进去 —— 初始值会是空的，靠玩的时候慢慢长出来">连没初始值的也勾上</button>'
      : '') +
    '<button class="run-btn ghost" data-vdet-none="1" title="一个都不勾">全不勾</button>' +
    '</div>';

  if (!果.标准) {
    h += '<div class="vdet-warn">这张卡里没有酒馆变量系统的那几种来源 —— ' +
      '认的是<b>开场白 / 条目正文里的文本块</b>。' +
      '<br>那种写法没有类型、也没有结构，所以这里是<b>猜</b>出来的：' +
      '默认值取自开场白那一段，类型按值的长相推。写完请到下面过一眼。</div>';
  }

  /* 组列表 */
  h += '<div class="vdet-list">';
  (果.组 || []).forEach(function (g) {
    var 勾 = !!DETECT.选[g.名];
    var n = 0;
    g.项.forEach(function (x) { n += x.子 ? x.子.length : 1 });
    var 有真值 = g.把握 === '有初始值';
    /* **为什么勾 / 为什么不勾，直接写出来。**
       用户：「哪些没有自动勾选上的是什么意思？比如那个 bag，
              为什么没有用自动勾选？」
       光写「没初始值」太抽象 —— 得说清「值是空的，写进去 AI 只会看到一堆空壳」。 */
    var 理由 = 有真值
      ? (g.映射 ? '作者的开场白里有真值，而且是「一个名字一套」的结构' : '作者的开场白里有真值，直接拿来当初始值')
      : '作者只在说明里列了字段名，没给真值 —— 认不出初始值，勾了也是空变量';
    h += '<label class="vdet-row' + (有真值 ? '' : ' dim') + '"' +
      ' title="' + esc(理由) + '">';
    h += '<input type="checkbox" data-vdet-pick="' + esc(g.名) + '"' + (勾 ? ' checked' : '') + '>';
    h += '<b class="vdet-name">' + esc(g.名) + '</b>';
    h += '<span class="vdet-n2">' + n + ' 个</span>';
    if (g.映射) h += '<b class="vdet-tag">按名字索引</b>';
    /* 能认出来的标绿、认不出初始值的标灰 —— 两个颜色比一句解释快 */
    h += '<b class="vdet-tag ' + (有真值 ? 'ok' : 'dim') + '">' +
      (有真值 ? '有初始值' : '没初始值') + '</b>';
    h += '<span class="vdet-src">' + esc(String(g.来源 || '')) + '</span>';
    h += '<span class="vdet-preview">' + g.项.slice(0, 4).map(function (x) {
      if (x.子) return esc(x.名 + '（' + x.子.length + '）');
      return esc(x.名 + '=' + String(x.默认 == null ? '' : x.默认).slice(0, 12));
    }).join('　') + (g.项.length > 4 ? '　…' : '') + '</span>';
    h += '</label>';
  });
  h += '</div>';
  h += '<div class="pnote" style="margin-top:8px">' +
    '写进去的时候：<b>已经有的同名不重复建</b>；名字、类型、初始值都能在下面接着改。' +
    (果.标准 ? '' : '<br>「没初始值」的那几组默认不勾 —— 它们只在作者的说明里出现过，写进去是一堆空变量。') +
    '</div>';
  h += '</div>';
  return h;
}