/* ============================================================
   素材词条.js · 绑定素材 → 自动生成卡内「素材词条」（task-18 · 2026-10-18）
   ------------------------------------------------------------
   设计：P25-素材立绘联动设计-20261018.md
     §二.2  插入素材（绑定区）= 记关联 + 生成卡内素材词条
     §二十  连接就必须自动生成词条（不允许只画线）

   它跟 媒体清单.js 一样是**纯数据层**：不读盘、不写盘、不碰 DOM。
   落盘只有两条路（写回一律走它们，别自己拼 markdown）：
     · 新建 → STORE.create('concept', 子板, 种子)   → POST /api/create
     · 已有 → mutateEntry(short, patch, {quiet:true}) → POST /api/update

   板块 / 子板：设计定的是 concept/media。**media 目前不在允许表里**
   （BOARDS.concept.subs 只有 secret/theme/rule/power/culture/code，
   服务端 合法子板块 也是同一份），所以按设计回退到 concept/code。
   这里不写死结论 —— 每次都问 BOARDS；哪天真加了 concept/media，
   不改这个文件就会自动落过去。

   一条素材词条长这样（正文统一四行，体检按它验）：
     【素材】#L1 · 立绘/人物
     【文件】media/mvabc123-阿棠.png
     【用法】人物「阿棠」· 表情「平静」；说话人 = 阿棠、心情 = 平静时切到这张
     【触发】【say 阿棠 平静】 或正文写 #L1；策略：每次出现

   绑定 = 复制冻结（设计 §一 最后一条）：
     · 生成时把代号 / 文件 / 用法 / 触发**抄一份**进卡；
     · 之后改名、换文件、换链接都不回头改这张卡（这个文件里没有任何
       "跟着媒体库同步"的代码路径 —— 只有再次绑定才会刷新）；
     · 解绑只删 manifest 的「关联」，**不删**素材词条（要删请作者手动删）。

   写作口径（和 支线库.js 的自动依赖管道一致）：
     · 已有同标题 → 更新那一条，不新建；
     · 重复绑定 → 内容一样就什么都不写（幂等）；
     · 写完做一次体检：关键词 / 四行格式 / 引用代号存在。
   ============================================================ */
(function (根) {
  'use strict';

  var 版本 = 1;
  var 板 = 'concept';
  var 首选子板 = 'media';   /* 设计要的子板；不在允许表就回退 */
  var 兜底子板 = 'code';

  /* BOARDS 没加载时的兜底（和服务端 合法子板块、engine.js 的 BOARDS 同一份）。
     正常运行时永远有 BOARDS —— 兜底只为「单文件跑测试」这类场景。 */
  var 兜底子板表 = {
    entity: ['person_main', 'person_minor', 'org', 'place', 'item_key', 'item_plain', 'creature', 'ambient'],
    event: ['main', 'side', 'history', 'done'],
    concept: ['secret', 'theme', 'rule', 'power', 'culture', 'code']
  };
  var 四行 = [
    { 标: '【素材】', 键: '素材', 话: '素材 / 代号' },
    { 标: '【文件】', 键: '文件', 话: '文件路径或链接' },
    { 标: '【用法】', 键: '用法', 话: '用法' },
    { 标: '【触发】', 键: '触发', 话: '怎么触发' }
  ];
  /* 两段都捕获：只有一个捕获组时 replace 回调的第二个参数是「偏移量」，
     会把 #L1 读成 #L14 这种假代号（踩过）。 */
  var 代号式 = /#([A-Z])([1-9][0-9]{0,3})/g;

  function 文(x) { return String(x === null || x === undefined ? '' : x).trim() }
  function 数组(x) { return Array.isArray(x) ? x : [] }
  function 是对象(x) { return !!x && typeof x === 'object' }

  /* ---------- 允许板 / 子板（真源 = engine.js 的 BOARDS） ---------- */
  function 子板表(board) {
    var B = null;
    try { B = (typeof BOARDS !== 'undefined') ? BOARDS : null } catch (e) { B = null }
    if (B && B[board] && 是对象(B[board].subs)) return Object.keys(B[board].subs);
    return 兜底子板表[board] || [];
  }
  function 允许子板(board, sub) { return 子板表(board).indexOf(文(sub)) >= 0 }
  function 目标位置() {
    return { 板: 板, 子: 允许子板(板, 首选子板) ? 首选子板 : 兜底子板 };
  }

  function 清单API() {
    try { return (根 && 根.媒体清单) ? 根.媒体清单 : null } catch (e) { return null }
  }
  function 查媒体(清单, 码) {
    var api = 清单API();
    if (!api || !清单 || !文(码)) return null;
    try { return api.查媒体(清单, 码) } catch (e) { return null }
  }

  /* ---------- 用途名（标题 / 关键词都用它） ---------- */
  function 用途名(条) {
    if (!条) return '';
    var 名 = 文(条.用途);
    if (名) return 名;
    var api = 清单API();
    if (api && typeof api.规范用途 === 'function') {
      try { var n = 文(api.规范用途(条)); if (n) return n } catch (e) {}
    }
    return 文(条.名称);
  }
  function 轨道名(条) {
    var 轨 = 文(条 && 条.轨道);
    if (轨 === 'character') return '人物';
    if (轨 === 'image') return '图片';
    if (轨 === 'video') return '视频';
    if (轨 === 'bgm' || 轨 === 'amb' || 轨 === 'sfx' || 轨 === 'voice') return '音频';
    var 类 = 文(条 && 条.类别);
    if (类 === '立绘') return '人物';
    if (类 === '视频') return '视频';
    if (类 === 'BGM' || 类 === '环境音' || 类 === '音效' || 类 === '语音') return '音频';
    return '图片';
  }
  function 是立绘(条) { return 文(条 && 条.类别) === '立绘' }
  function 角色名(条) { return 文(条 && 条.角色) || 文(数组(条 && 条.关联)[0]) }
  function 表情名(条) { return 文(条 && 条.表情) || '平静' }
  function 策略(条) {
    try { return 文(条 && 条.触发 && 条.触发.模式) } catch (e) { return '' }
  }

  /* ---------- 正文四行 ---------- */
  function 用法行(条) {
    if (是立绘(条)) {
      var 角 = 角色名(条), 情 = 表情名(条);
      return '人物「' + (角 || '（没填角色）') + '」· 表情「' + 情 + '」；说话人 = ' + (角 || '…') + '、心情 = ' + 情 + ' 时切到这张';
    }
    var 关 = 数组(条 && 条.关联);
    var 头 = 关.length ? ('绑定词条「' + 关.join('、') + '」') : '还没绑定词条';
    var 尾 = 文(条 && 条.类型) === 'link' ? '网络链接（玩家那边要联网才加载）' : '文件型（导出时打包进前端 media）';
    return 头 + '；' + 尾;
  }
  function 触发行(条) {
    var 码 = 文(条 && 条.code) || '（代号）';
    var 模 = 策略(条);
    var 尾 = 模 ? '；策略：' + 模 : '';
    if (是立绘(条)) {
      var 角 = 角色名(条) || '…', 情 = 表情名(条);
      return '【say ' + 角 + ' ' + 情 + '】 或正文写 ' + 码 + 尾;
    }
    return '正文写 ' + 码 + 尾;
  }
  function 正文(条) {
    var 码 = 文(条 && 条.code) || '（未分配代号）';
    var 类 = 文(条 && 条.类别) || '素材';
    return [
      '【素材】' + 码 + ' · ' + 类 + '/' + 轨道名(条),
      '【文件】' + (文(条 && 条.文件) || '（没填文件）'),
      '【用法】' + 用法行(条),
      '【触发】' + 触发行(条)
    ].join(String.fromCharCode(10));
  }
  function 解析正文(t) {
    var 行 = String(t === null || t === undefined ? '' : t).split(/\r?\n/);
    var 出 = { 素材: '', 文件: '', 用法: '', 触发: '', 序: {}, 多余: [] };
    for (var i = 0; i < 行.length; i++) {
      var s = 文(行[i]);
      if (!s) continue;
      var 中 = false;
      for (var j = 0; j < 四行.length; j++) {
        var f = 四行[j];
        if (s.indexOf(f.标) !== 0) continue;
        中 = true;
        if (!出[f.键]) { 出[f.键] = 文(s.slice(f.标.length)); 出.序[f.键] = i; }
        break;
      }
      if (!中) 出.多余.push(s);
    }
    return 出;
  }
  function 代号们(t) {
    var 出 = [], 见 = {};
    String(t === null || t === undefined ? '' : t).replace(代号式, function (m, 字, 数) {
      var 码 = '#' + 字 + Number(数);
      if (!见[码]) { 见[码] = true; 出.push(码) }
      return m;
    });
    return 出;
  }
  function 摘要(条) {
    var 码 = 文(条 && 条.code) || '（未分配）';
    var 名 = 用途名(条) || 文(条 && 条.名称) || '素材';
    return '素材快照 ' + 码 + ' · ' + (文(条 && 条.类别) || '素材') + '「' + 名 + '」→ ' + (文(条 && 条.文件) || '（没填文件）') +
      '（绑定那一刻复制进卡，之后改媒体库不影响它）';
  }

  /* ---------- 体检 ---------- */
  function 体检(条, 清单) {
    var 错 = [], 警 = [];
    if (!条) return { ok: false, 错误: ['没有素材词条可查'], 警告: [] };
    if (文(条.board) !== 板) 错.push('板块该是 ' + 板 + '，现在是「' + (文(条.board) || '（空）') + '」');
    if (!允许子板(板, 条.sub)) 错.push('子板「' + (文(条.sub) || '（空）') + '」不在允许表里（' + 子板表(板).join(' / ') + '）');
    var 题 = 文(条.title);
    if (!题) 错.push('没有标题（标题该是用途名）');
    var 关 = 数组(条.aliases).map(文).filter(Boolean);
    if (!关.length) 错.push('没有关键词 —— 这条素材永远不会被想起');
    else {
      if (题 && 关.indexOf(题) < 0) 错.push('关键词里没有用途名「' + 题 + '」');
      if (关.length > 1) 警.push('关键词不唯一（' + 关.length + ' 个）—— 素材词条的触发词只该是用途名');
    }
    var 解 = 解析正文(条.body);
    var 已标记 = 来源代号(条);
    var 上 = -1;
    for (var i = 0; i < 四行.length && !已标记; i++) {
      var f = 四行[i];
      if (!解[f.键]) 错.push('正文缺 ' + f.标 + ' 或那一行是空的（该写' + f.话 + '）');
      else {
        var 位 = 解.序[f.键];
        if (上 >= 0 && 位 < 上) 错.push('正文四行的顺序不对：' + f.标 + ' 跑到了前面那行之前');
        上 = 位;
      }
    }
    if (解.素材 && !/#[A-Z][1-9][0-9]{0,3}/.test(解.素材)) 错.push('【素材】那一行没有代号（该是 #字母数字）');
    var 码们 = 已标记 ? [已标记] : 代号们(条.body);
    if (!码们.length) 错.push('正文里找不到任何代号');
    else {
      for (var k = 0; k < 码们.length; k++) {
        if (!查媒体(清单, 码们[k])) 错.push('引用的代号 ' + 码们[k] + ' 不在媒体库里（复制冻结后也不该指向不存在的东西）');
      }
    }
    return { ok: !错.length, 错误: 错, 警告: 警 };
  }

  /* ---------- 期望值 / 找同标题 / 差异 ---------- */
  function 生成指纹(词条) {
    var 文本 = JSON.stringify([词条.title, 词条.aliases, 词条.body]);
    var 值 = 2166136261;
    for (var i = 0; i < 文本.length; i++) 值 = Math.imul(值 ^ 文本.charCodeAt(i), 16777619);
    return (值 >>> 0).toString(16);
  }
  function 有生成指纹(词条) {
    return 文(词条.digest).endsWith('【素材自动生成:' + 生成指纹(词条) + '】');
  }

  function 来源代号(词条) {
    var 来自 = 词条 && 词条.from;
    return 来自 && 来自.src === 'studio-material-clue' && /^#[A-Z][1-9][0-9]{0,3}$/.test(来自.code) ? 来自.code : '';
  }

  function 投影正文(词条) {
    var 完整 = String(词条.body || 词条.digest || '');
    var 已标记 = 来源代号(词条);
    var 解 = 解析正文(词条.body);
    var 码 = 代号们(解.素材)[0];
    var 旧模板 = 码 && 解.文件 && 解.用法 && 解.触发 && !解.多余.length &&
      完整.trim().split(/\r?\n/).length === 4 &&
      文(词条.digest).startsWith('素材快照 ' + 码 + ' · ') &&
      文(词条.digest).endsWith('（绑定那一刻复制进卡，之后改媒体库不影响它）') &&
      (/^(?:绑定词条「.+」|还没绑定词条)；(?:文件型（导出时打包进前端 media）|网络链接（玩家那边要联网才加载）)$/.test(解.用法) ||
        /^人物「.+」· 表情「.+」；说话人 = .+、心情 = .+ 时切到这张$/.test(解.用法)) &&
      (解.触发 === '正文写 ' + 码 || 解.触发.startsWith('正文写 ' + 码 + '；策略：') ||
        (解.触发.startsWith('【say ') && 解.触发.includes('】 或正文写 ' + 码)));
    if (!旧模板 && !有生成指纹(词条)) {
      if (!已标记) return 完整;
      var 文案 = 完整.split(/\r?\n/).filter(function (行) { return !文(行).startsWith('【文件】'); }).join('\n').trim();
      return [文案 || 文(词条.title), 已标记].join(' ').trim();
    }
    var 标题 = (文(词条.title) + ' ' + (码 || 已标记)).trim();
    var 立绘 = 解.用法.match(/^人物「(.+)」· 表情「(.+)」；/);
    return 立绘 ? 标题 + '。' + 立绘[1] + '，表情：' + 立绘[2] + '。' : 标题;
  }

  function 期望(条, 位) {
    var 题 = 用途名(条) || 文(条 && 条.code) || '素材';
    var 要 = {
      board: 位.板, sub: 位.子, title: 题,
      aliases: [题],
      body: 正文(条),
      digest: 摘要(条),
      flags: ['keyword', 'public'],
      importance: 4,
      visibility: 'public',
      content: { mode: 'plain_text', role: 'standard' }
    };
    要.digest += '【素材自动生成:' + 生成指纹(要) + '】';
    return 要;
  }
  /* 「这条是不是一条素材词条」：正文四行齐、而且【素材】那行就是这个代号。
     **按代号找之前必须先过这一关** —— 事件正文里也会写 #P1，
     不设这道闸就会把作者的事件词条当成素材词条、用模板把它的正文盖掉。 */
  function 是素材词条(e, 码) {
    if (!e) return false;
    var 标记代号 = 来源代号(e);
    if (标记代号) return !码 || 标记代号 === 码;
    var 解 = 解析正文(e.body);
    if (!解.素材 || !解.文件 || !解.用法 || !解.触发) return false;
    if (码 && 代号们(解.素材).indexOf(码) < 0) return false;
    return true;
  }
  /* 找「已经有的那一条」：先认主代号，再谈标题。
     主代号优先取条目自带的主代号（旧版可能只写在 code/代号 上）；没有才取【素材】
     行里的第一个代号。正文别处（尤其举例）出现的代号不算身份。
     有当前代号时，先在所有素材词条里按主代号精确匹配；同板同题只用来给多个候选
     消歧。没有精确候选，才允许旧版无代号素材按同标题兜底。普通同名设定、同名
     异码素材一律不碰；多个候选分不出高下时宁可新建，也不覆盖。 */
  function 找(条目们, 题, 码) {
    题 = 文(题); 码 = 文(码);
    var 列 = 数组(条目们);
    function 同题(x) { return !!题 && 文(x && x.title) === 题 }
    function 同板(x) { return 文(x && x.board) === 板 }
    function 主代号(x) {
      if (!x) return '';
      var 直 = 来源代号(x) || 文(x.code) || 文(x.代号);
      if (直) {
        var 直码 = 代号们(直.charAt(0) === '#' ? 直 : '#' + 直)[0];
        if (直码) return 文(直码);
      }
      var 解 = 解析正文(x.body);
      var 码们 = 代号们(解 && 解.素材);
      return 码们.length ? 文(码们[0]) : '';
    }
    function 选(目标码, 必须同题) {
      var 选中 = null, 最高 = -1, 有 = false, 歧义 = false;
      for (var i = 0; i < 列.length; i++) {
        var x = 列[i];
        if (!x || !是素材词条(x, '')) continue;
        if (必须同题 && !同题(x)) continue;
        if (目标码 !== null && 主代号(x) !== 目标码) continue;
        有 = true;
        var 分 = (同板(x) ? 2 : 0) + (同题(x) ? 1 : 0);
        if (分 > 最高) { 选中 = x; 最高 = 分; 歧义 = false; }
        else if (分 === 最高) { 歧义 = true; }
      }
      return { 有: 有, 条: (选中 && !歧义) ? 选中 : null };
    }
    if (码) {
      var 精 = 选(码, false);
      if (精.条) return 精.条;
      if (精.有) return null;       /* 同主代号有歧义：不猜 */
      var 旧 = 选('', true);        /* 旧版没有主代号：只认唯一同题素材 */
      return 旧.条 || null;
    }
    var 无码 = 选('', true);
    return 无码.条 || null;
  }
  function 变更(旧, 要) {
    var 补 = {};
    for (var k in 要) {
      if (!Object.prototype.hasOwnProperty.call(要, k)) continue;
      var a = 旧 ? 旧[k] : undefined, b = 要[k];
      var 同 = (是对象(b) || Array.isArray(b)) ? (JSON.stringify(a === undefined ? null : a) === JSON.stringify(b)) : (a === b);
      if (!同) 补[k] = b;
    }
    return 补;
  }

  /* ---------- 生成（唯一的写入口） ---------- */
  function 结果(成, 动作, 条, 错, 诊) {
    return { ok: !!成, 动作: 动作 || '', 条: 条 || null, 板: 条 ? 条.board : '', 子: 条 ? 条.sub : '', 错误: 错 || [], 体检: 诊 || null };
  }
  function 生成(条, 选项) {
    选项 = 选项 || {};
    var 清 = 选项.清单 || (function () {
      try { return (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.清单 : null } catch (e) { return null }
    })();
    if (!条 || !文(条.code)) return Promise.resolve(结果(false, '', null, ['这条素材还没有代号：先在媒体库登记好再绑定']));
    var api = 清单API();
    if (!api) return Promise.resolve(结果(false, '', null, ['媒体清单.js 没加载（查不了代号）']));
    if (!清) return Promise.resolve(结果(false, '', null, ['媒体库还没读出来（先点「重新读」再绑定）']));
    if (!查媒体(清, 条.code)) return Promise.resolve(结果(false, '', null, ['媒体库清单里没有 ' + 文(条.code) + ' —— 先登记进媒体库再绑定']));
    var 题 = 用途名(条);
    if (!文(题)) return Promise.resolve(结果(false, '', null, ['这条素材没有用途名（类别 / 名称不全）']));
    var 卡 = null;
    try { 卡 = (typeof CARD !== 'undefined') ? CARD : null } catch (e) { 卡 = null }
    if (!卡 || !Array.isArray(卡.entries)) return Promise.resolve(结果(false, '', null, ['没连上卡（CARD 没挂）—— 进工作台页面再绑定']));

    var 位 = 目标位置();
    var 要 = 期望(条, 位);
    var 现 = 找(卡.entries, 题, 文(条.code));
    if (现) {
      if (!有生成指纹(现)) {
        var 保留 = 结果(true, '无变化', 现);
        保留.保留原词条 = true;
        return Promise.resolve(保留);
      }
      var 补 = 变更(现, { title: 要.title, aliases: 要.aliases, body: 要.body, digest: 要.digest });
      if (!Object.keys(补).length) {
        return Promise.resolve(结果(true, '无变化', 现, [], 体检(现, 清)));
      }
      if (typeof STORE === 'undefined' || !STORE) return Promise.resolve(结果(false, '更新', 现, ['STORE 没挂 —— 进工作台页面再更新']));
      var 待 = STORE.pending && STORE.pending[现.short];
      if (待) {
        var 撞 = Object.keys(补).filter(function (k) { return Object.prototype.hasOwnProperty.call(待, k) });
        if (撞.length) return Promise.resolve(结果(false, '更新', 现, ['这条素材词条有未保存的编辑（' + 撞.join('、') + '）—— 请稍候，先保留当前填表，保存或撤销后再更新']));
      }
      if (!STORE.live) return Promise.resolve(结果(false, '更新', 现, ['当前是本地预览，没有可确认的服务端回执，未更新']));
      if (typeof STORE.post !== 'function') return Promise.resolve(结果(false, '更新', 现, ['STORE.post 没挂 —— 进工作台页面再更新']));
      var 工程 = STORE.project;
      var 仓 = STORE.vault;
      if (!文(工程) || !文(仓) || !文(现.id) || !文(现.short)) return Promise.resolve(结果(false, '更新', 现, ['更新素材词条缺工程 / 仓 / 词条身份，没发请求']));
      var 基 = {};
      Object.keys(补).forEach(function (k) { 基[k] = clone(现[k]) });
      var 未确认 = function (话) { return 结果(false, '更新', 现, [话]) };
      var 请求;
      try {
        请求 = STORE.post('/api/update', { project: 工程, vault: 仓, short: 现.short, entryId: 现.id, basePatch: 基, patch: 补 });
      } catch (e) {
        return Promise.resolve(未确认('不能确认保存（' + ((e && e.message) || e) + '）；manifest可能已入库、未确认绑定，可重试'));
      }
      return Promise.resolve(请求).then(function (回) {
        if (!回 || 回.ok !== true) return 未确认('服务端没有确认保存，未更新本地素材词条；manifest未确认入库、绑定未确认，可重试');
        if (!文(回.project) || !文(回.vault) || !文(回.id) || !文(回.short)) return 未确认('保存回执缺工程 / 仓 / 词条身份，不能确认；manifest已入库、未确认绑定，可重试');
        if (回.project !== 工程 || 回.vault !== 仓 || 文(回.id) !== 文(现.id) || 文(回.short) !== 文(现.short)) return 未确认('保存回执不是当前工程 / 仓 / 词条，不能确认；manifest已入库、未确认绑定，可重试');
        if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓) return 未确认('保存回执回来时已切工程 / 仓或本地预览，不能确认；manifest已入库、未确认绑定，可重试');
        if (typeof CARD === 'undefined' || CARD !== 卡 || !Array.isArray(卡.entries) || 卡.entries.indexOf(现) < 0) return 未确认('保存回执回来时副本来源已不是这条词条，不能确认；manifest已入库、未确认绑定，可重试');
        var 待再 = STORE.pending && STORE.pending[现.short];
        var 撞再 = 待再 ? Object.keys(补).filter(function (k) { return Object.prototype.hasOwnProperty.call(待再, k) }) : [];
        var 改 = Object.keys(补).filter(function (k) {
          try { return JSON.stringify(现[k]) !== JSON.stringify(基[k]) } catch (e) { return true }
        });
        if (撞再.length || 改.length) return 未确认('保存回执回来时同字段已被编辑（' + (撞再.length ? 撞再 : 改).join('、') + '），不能覆盖；manifest已入库、未确认绑定，可重试');
        var 前值 = {};
        Object.keys(补).forEach(function (k) { 前值[k] = 基[k] });
        try { STORE.push({ kind: 'update', short: 现.short, before: 前值 }) } catch (e) {
          return 未确认('服务端已保存，但本地记录失败（' + ((e && e.message) || e) + '）；manifest已入库、未确认绑定，可重试');
        }
        Object.keys(补).forEach(function (k) { 现[k] = 补[k] });
        var 诊 = 体检(现, 清);
        return 结果(诊.ok, '更新', 现, 诊.ok ? [] : 诊.错误, 诊);
      }).catch(function (e) {
        return 未确认('没收到保存回执，不能确认；manifest可能已入库、未确认绑定，可重试：' + ((e && e.message) || e));
      });
    }

    if (typeof STORE === 'undefined' || !STORE || typeof STORE.create !== 'function') {
      return Promise.resolve(结果(false, '建', null, ['STORE.create 没挂 —— 进工作台页面再绑定']));
    }
    var 种子 = { title: 要.title, aliases: 要.aliases, body: 要.body, digest: 要.digest, flags: 要.flags, importance: 要.importance, visibility: 要.visibility, content: 要.content };
    var 稳定键 = 条 && typeof 条.code === 'string' && 条.code ? '素材:' + 条.code : null;
    var p;
    try { p = STORE.create(位.板, 位.子, 种子, false, 稳定键) } catch (e) {
      return Promise.resolve(结果(false, '建', null, ['建素材词条失败：' + ((e && e.message) || e)]));
    }
    return Promise.resolve(p).then(function (e) {
      if (!e) return 结果(false, '建', null, ['建素材词条没返回条目']);
      var 诊2 = 体检(e, 清);
      return 结果(诊2.ok, '建', e, 诊2.ok ? [] : 诊2.错误, 诊2);
    }).catch(function (err) {
      return 结果(false, '建', null, ['建素材词条失败：' + ((err && err.message) || err)]);
    });
  }

  /* ---------- 对外 ---------- */
  根.素材词条 = {
    版本: 版本, 板: 板, 首选子板: 首选子板, 兜底子板: 兜底子板,
    四行: 四行.map(function (f) { return f.标 }),
    子板表: 子板表, 允许子板: 允许子板, 目标位置: 目标位置,
    用途名: 用途名, 轨道名: 轨道名, 用法行: 用法行, 触发行: 触发行, 是素材词条: 是素材词条,
    正文: 正文, 解析正文: 解析正文, 代号们: 代号们, 摘要: 摘要,
    投影正文: 投影正文, 期望: 期望, 找: 找, 变更: 变更, 体检: 体检, 生成: 生成
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
