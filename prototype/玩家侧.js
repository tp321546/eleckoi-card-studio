/* ============================================================
   玩家侧 · 一张卡「玩家能看到什么 / 能改什么 / 哪一项是假的」
   ------------------------------------------------------------
   作者 2026-10-25 的原话：
   「制卡者在这里如何知道玩家能看到什么？玩家能修改什么？
     关键是要清晰，要能让不动代码的制卡者也能轻松做到调整。」

   所以这一块**先给结论，不给表**：
     ✅ 配置了 3 项：名字、性别、难度
     ✅ 已配置 2 个页面：开场填写、状态栏
     ⚠️ 有 1 项用途待确认：难度（能选，但开战不读它）

   **判据只认三条**（不给作者看第四件事）：
     ① 这一项在不在某个前端页的「要填什么」里
     ② 玩家填了它，写进哪个变量
     ③ 那个变量，引擎里有没有人读

   术语一律不出现：不说"变量/契约/读取点"，说"能填的一项 / 改了会不会变"。

   跑门禁：node _devcheck/玩家侧.mjs
   ============================================================ */
(function () {
  'use strict';
  var 根 = typeof window !== 'undefined' ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);

  /* ============================================================
     **谁在读这个变量**（唯一一张"读点表"）
     ------------------------------------------------------------
     为什么写死一张表而不是去搜源码：
       页面里没有源码可搜；而"哪个模块读哪批变量"本来就是稳定的约定
       （`对照表 §三` 那份前缀表就是它）。表错了会被门禁和作者同时发现。
       `算:true` = 会影响战斗数值；`算:false` = 只进注入给 AI 演。
     ============================================================ */
  var 读点表 = [
    /* 2026-10-26 补 `功法 / 物品`：它们在开战时进 `队[0].功法们` 与战利档（背包），
       是**会算进数值**的那一批。留在下面那条「只进注入」里的话，
       美化页会告诉作者「玩家选了没用」—— 而那正是这批格子原来真正的毛病。 */
    { 匹配: /^主角_(名|性别|境界|灵根|属性点|天赋|难度|功法|物品)$/, 读: '主角自建（开战时盖到「我」身上）', 算: true },
    { 匹配: /^主角_/, 读: '关系阶段 / 日常（只进注入，AI 演）', 算: false },
    { 匹配: /^好感度_/, 读: '好感', 算: true },
    { 匹配: /^灵石_/, 读: '灵石', 算: true },
    { 匹配: /^材料_/, 读: '材料', 算: true },
    { 匹配: /^丹药_/, 读: '丹药', 算: true },
    { 匹配: /^修为_/, 读: '修为', 算: true },
    { 匹配: /^进阶_/, 读: '进阶', 算: true },
    { 匹配: /^战斗_/, 读: '战斗页（注入给 AI 看）', 算: false },
    { 匹配: /^功法_/, 读: '功法', 算: true },
    { 匹配: /^日常_/, 读: '日常模组（只进注入）', 算: false },
    { 匹配: /^关系_/, 读: '关系阶段（只进注入）', 算: false },
    { 匹配: /^掉落_/, 读: '战斗页 / 注入', 算: false }
  ];

  /** 这个变量有没有人读 → { 读:'模块名', 算:bool } ；没人读 → { 读:'', 算:false } */
  function 谁读(名) {
    var s = String(名 == null ? '' : 名).trim();
    if (!s) return { 读: '', 算: false };
    for (var i = 0; i < 读点表.length; i++) {
      if (读点表[i].匹配.test(s)) return { 读: 读点表[i].读, 算: !!读点表[i].算 };
    }
    return { 读: '', 算: false };
  }

  /** 一行「要填什么」→ 结构；不是变量行就返回 null */
  function 解行(行) {
    var 段 = String(行 == null ? '' : 行).split('|').map(function (x) { return String(x).trim() });
    if (段.length < 2 || !段[0]) return null;
    var 路 = 段[0];
    return { 路: 路, 名: 段[1] || 路, 型: 段[2] || '文本', 默: 段[3] !== undefined ? 段[3] : '' };
  }

  /* ============================================================
     **扫一张卡的页面**：哪些页、每页让玩家填哪几项
     ------------------------------------------------------------
     `页们` 的形状就是工作台的 `APPS.items`：`{ 模板:'setup-single', 参数:{ 项目:[…] } }`
     `模板表` 是 `APP_模板`：用它找出**哪些字段是"选变量"的**
     （只有那些字段里写的才是变量行，别的字段是标题/按钮文字，不该误判）。
     ============================================================ */
  function 扫页(页们, 模板表) {
    var 模板字典 = {};
    (Array.isArray(模板表) ? 模板表 : []).forEach(function (t) { if (t && t.id) 模板字典[t.id] = t });
    var 页清单 = [], 项们 = [];

    (Array.isArray(页们) ? 页们 : []).forEach(function (it) {
      if (!it) return;
      var t = 模板字典[it.模板] || null;
      var 名 = (t && t.名) || String(it.模板 || '未命名页面');
      var 参 = it.参数 || {};
      var 本页项 = [];

      /* 哪些字段算"玩家要填的" */
      var 字段们 = (t && Array.isArray(t.字段)) ? t.字段.filter(function (f) { return f && f.选变量 }) : [];
      if (!字段们.length) {
        /* 模板没声明（或老数据）：退化处理 —— 扫所有字符串值里像变量行的 */
        字段们 = Object.keys(参).map(function (k) { return { 键: k } });
      }
      字段们.forEach(function (f) {
        var v = 参[f.键];
        var 行们 = Array.isArray(v) ? v : String(v == null ? '' : v).split('\n');
        行们.forEach(function (行) {
          var 项 = 解行(行);
          if (!项) return;
          /* 至少要有个下划线或点，才像"变量路径"（避免把"男"这种词当变量） */
          if (!/[_.]/.test(项.路)) return;
          var 谁 = 谁读(项.路);
          项.页 = 名;
          项.读 = 谁.读;
          项.算 = 谁.算;
          本页项.push(项);
          项们.push(项);
        });
      });

      页清单.push({ 名: 名, 模板: String(it.模板 || ''), 项数: 本页项.length, 项们: 本页项 });
    });

    return { 能改: 项们, 页面们: 页清单 };
  }

  /** 汇总：能改 / 会看到 / 对不上（对不上 = 玩家能填，但没人读它） */
  function 汇总(输入) {
    var o = 输入 || {};
    var 扫 = 扫页(o.页们 || o.APPS || [], o.模板表 || []);
    var 对不上 = 扫.能改.filter(function (x) { return !x.读 });
    return {
      能改: 扫.能改,
      页面们: 扫.页面们,
      对不上: 对不上,
      算数项: 扫.能改.filter(function (x) { return x.算 }),
      演出项: 扫.能改.filter(function (x) { return x.读 && !x.算 }),
      /** 一句话结论（给界面直接用） */
      一句: 扫.页面们.length
        ? ('配置了 ' + 扫.能改.length + ' 项，已配置 ' + 扫.页面们.length + ' 个页面' +
          (对不上.length ? ('，其中 ' + 对不上.length + ' 项用途待确认') : '，已识别变量用途'))
        : '尚未配置附加页面效果'
    };
  }

  /** 从浏览器全局里取（画分区用；Node 里没有就返回空） */
  function 取卡() {
    var 页们 = [], 模板表 = [];
    try { 页们 = (根.APPS && Array.isArray(根.APPS.items)) ? 根.APPS.items : [] } catch (e) {}
    try { 模板表 = Array.isArray(根.APP_模板) ? 根.APP_模板 : [] } catch (e) {}
    return { 页们: 页们, 模板表: 模板表 };
  }

  function esc(x) {
    return String(x == null ? '' : x)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ============================================================
     **画分区** —— 美化页顶部那一块
     ============================================================ */
  function 画分区() {
    var 卡 = 取卡();
    var 结 = 汇总(卡);
    var h = [];
    h.push('<div class="pcard" data-playerside="1">');
    h.push('<div class="pcard-title">页面与变量概览' +
      '<span class="pcard-sub">按当前配置静态核对，不代替实际试玩</span></div>');

    if (!结.页面们.length) {
      h.push('<div class="rnote" style="border-left:4px solid var(--warn-tx,#e0a03d)">' +
        '<b>尚未配置附加页面效果</b>' +
        '需要开场填写等页面时，按「上一步」返回「界面与素材」添加。' +
        '</div>');
      h.push('</div>');
      return h.join('');
    }

    /* ① 三句话结论 —— 只给结论，不给表 */
    h.push('<div style="display:flex;flex-direction:column;gap:4px;margin:8px 0 10px">');
    h.push('<div>✅ <b>配置了 ' + 结.能改.length + ' 项</b>：' +
      esc(结.能改.map(function (x) { return x.名 }).join('、')) + '</div>');
    h.push('<div>✅ <b>已配置 ' + 结.页面们.length + ' 个页面</b>：' +
      esc(结.页面们.map(function (x) { return x.名 }).join('、')) + '</div>');
    if (结.对不上.length) {
      h.push('<div style="color:var(--warn-tx,#e0a03d)">⚠️ <b>有 ' + 结.对不上.length + ' 项用途待确认</b>：' +
        esc(结.对不上.map(function (x) { return x.名 + '（' + x.页 + '）' }).join('、')) +
        ' —— 尚未从当前规则中识别到用途，需要试玩确认。</div>');
    } else {
      h.push('<div>✅ <b>已识别配置项的变量用途，实际效果请试玩确认</b></div>');
    }
    h.push('</div>');

    /* ② 明细：每项一行，说清"填了会怎样" */
    h.push('<div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-bottom:6px">');
    结.能改.forEach(function (x) {
      var 词 = x.算 ? '识别为数值用途' : (x.读 ? '识别为演出用途' : '用途待确认');
      var 色 = x.算 ? 'var(--ok-tx,#2e8b57)' : (x.读 ? 'var(--mut,#888)' : 'var(--warn-tx,#e0a03d)');
      h.push('<span style="color:' + 色 + '">· ' + esc(x.名) +
        ' <span style="opacity:.75">（' + esc(x.页) + ' · ' + 词 + '）</span></span>');
    });
    h.push('</div>');

    h.push('<p class="pcard-sub">需调整页面字段时，按「上一步」返回「界面与素材」，选择对应页面并修改参数。</p>');
    h.push('</div>');
    return h.join('');
  }

  var API = {
    读点表: 读点表.map(function (x) { return String(x.匹配) }),
    谁读: 谁读, 解行: 解行, 扫页: 扫页, 汇总: 汇总, 画分区: 画分区
  };
  try { if (根) 根.玩家侧 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})();
