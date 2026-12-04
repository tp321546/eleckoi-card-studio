/* ============================================================
   make.js · 一键制卡
   ------------------------------------------------------------
   用户：「ai 能不能通过一段故事文字文本创造一张卡？
          也就是之前一直说的一键制卡，尽量出变量和 ejs
          （在制卡的合理范围内，不能让所有词条都变成必读），
          当然也会备份工程数据，让作者好改。」

   流程照抄「认变量」那一套（那里作者已经熟了）：
     ① 只生成，不碰盘 —— 列出来给你看
     ② 一条条能勾，卡名也能改
     ③ 你点了「写下来」才落盘，而且**先整份备份**

   写去哪两条路：
     · 新工程 —— 一个字节都不会碰到你现在开的那张卡（推荐）
     · 当前工程 —— 动手之前整份备份，走「还原」能退回来
   ============================================================ */

var MAKE = {
  故事: '',        /* 粘进来的原文 */
  在问: false,
  草稿: null,      /* 拿回来的那张卡 */
  被削: [],        /* 服务端砍掉的那些（要说给作者听） */
  统计: null,
  勾: {},          /* 临时号 → 勾没勾 */
  到哪: '新工程',
  错: '',
  信息: '',
  忙: '',          /* 正在写盘 */
  /* ============================================================
     **写完之后的「结果页」。**
     ------------------------------------------------------------
     用户报的：「输出文字了，然后点做成一张卡，会突然弹跳，回复到空白。」

     原来写完是这样收尾的：

       MAKE.草稿 = null; MAKE.故事 = '';   render()

     ——**把作者粘的故事和刚看过的草稿全抹掉、整页退回一个空输入框。**
     他刚点完「写下来」，看到的就是「页面变空白了」，
     完全不知道成没成、写到哪去了。（再加上那时还会另开一个浏览器
     窗口，合起来就是「突然弹跳、回复到空白」。）

     现在：写成了就**留在页面上说清楚**（写进哪个工程、几条设定、
     变量、开场白），故事也留着 —— 再点「再做一张」才清。
     ============================================================ */
  /* **勾选只有一个用途：标「这一条要重做」（用户 2026-10-18 最新口径）：**
       ☑ 勾选 = 要重做 / 修改这一条 —— 重做时重新生成并替换它。
       ☐ 未勾选 = 保留原样 —— 重做时一个字都不动；默认全部不勾选。
     写卡不看勾选（写全部条目）；一切判断仍以 MAKE.勾 为准。 */
  重做轮: 0,
  重做中: null,      /* 正在等这一轮重做结果 { 勾们, 旧条, 轮, 清完勾, 名单 } */
  重做清勾: false,   /* 「重做这一条」是一次性的：完成后恢复全不勾 */
  增量: { 条数: 3, 类型: '里程碑', 人物: '', 章节: '', 要求: '' },
  增量中: null,      /* 正在等这一轮增量结果 */
  增量信息: '',
  增量红: '',
  增量轮: 0,
  写好了: null,    /* { 名, 是新, 话, 条数, 变量, 开场 } */
  /* ============================================================
      **写进卡里那一刻的草稿指纹**（2026-10-18：已写入后还能增量写入）
     ------------------------------------------------------------
     用户报的：点「写下来」成功后页面只给「清空这页」；
     之后补的 EJS / 条目（草稿新增或修改）就再也写不进卡了。
     写成功时记下这一份，之后逐条比 —— 变了的才走增量接口。
     ============================================================ */
  已写指纹: null,
  /* ============================================================
     **这次到底按没按 galgame 跑（2026-10-17 用户报的那次事故）**
     ------------------------------------------------------------
     勾了 galgame，产出的词条却是普通卡格式 —— 事后翻 .make-card-job.json
     才发现服务端记的是 galgame=false。**而页面上一个能对账的地方都没有。**
     现在这四个字段让这件事看得见：
       这次galgame    点「做成一张卡」时当场记下的勾选值（真正发出去的那份）
       galgame来源    这个值是从勾选框读的，还是工程模式兜底的
       服务端galgame  服务端 job 里记的那份（回显/轮询拿回来）
       检查           服务端逐条格式校验 { 红, 黄, 逐条:[…] } + 检查轮=哪一次跑出来的
     ============================================================ */
  这次galgame: null,
  galgame来源: '',
  服务端galgame: null,
  检查: null,
  检查轮: 0,
  /* 分批生成：服务端每做完一批就报一句（'第 2/4 批：事件'），页面照着显示 */
  进度: '',
  分批: null,
  /* ============================================================
     **目标条数 / 超目标提醒（2026-10-18）**
     ------------------------------------------------------------
     服务端按故事长度算好的 { 事件, 人物, 概念, 地点, 组织, 物品, 总数 }；
     页面画「目标条数：事件 10~16（主线 6~8 / 支线 4~8）/ …（按 N 字故事）」。
     合并后超目标时服务端只回一句提醒（MAKE.提醒）—— 不删条目。
     ============================================================ */
  目标: null,
  提醒: '',
  /* ============================================================
     **密度设置（2026-10-18 晚：范围目标表）**
     ------------------------------------------------------------
     四个三档下拉：事件主线 / 事件支线 / 人物主要 / 人物次要。
     改了立刻 POST 到 /api/ai/make-card-settings 落进 .make-card-job.json；
     刷新 / 换工程回来后 GET 会带回同一份，所以这里要能恢复。
     ============================================================ */
  密度设置: { 事件主线: '中', 事件支线: '中', 人物主要: '中', 人物次要: '中' },
  密度设置同步过: false,
  /* 阶段 0：故事大纲（人物 / 概念 / 事件名单）；全失败时对象里带「回退原因」 */
  大纲: null,
  /* ============================================================
     **批次清单（2026-10-18）：服务端每完成一批就落盘。**
     ------------------------------------------------------------
     断掉之后这里显示「已完成 N 批，成果已保存，可继续」；
     作者勾哪批就只跑哪批 —— 已完成的一批都不重跑。
     批次勾: 序号 → 勾没勾（默认全勾，已完成的显示但不再跑）
     ============================================================ */
  批次计划: null,
  批次勾: {},
  草稿轮: 0,        /* 服务端这一份草稿是哪一次跑出来的（续跑完成后靠它合并新条目） */
  /* 长卡 / 常驻过多的提示（服务端算好的：只提醒，不拦） */
  长卡: null
};

function 一键制卡字数() {
  return String(MAKE.故事 || '').replace(/\s/g, '').length;
}

/* ============================================================
   **目标条数表的前端兜底（2026-10-18 晚：范围版）**
   ------------------------------------------------------------
   正常走服务端 GET 回来的 MAKE.目标（唯一口径）。这里只在页面还没
   拿到服务端那份时兜底显示，公式与 server.mjs 的 目标条数表 一致：
     事件主线按「每 800 / 1000 / 1500 字一件」算范围，支线 = 主线 × 倍率；
     人物主要按「每 1.5 / 2.5 / 4 万字一个」算范围，次要 = 主要 × 倍率；
     概念 ceil(3+1.0*sqrt(W)) ~ ceil(6+3.0*sqrt(W))，夹 [10,200]；
     地点 / 组织 / 物品 = round(人物 / 3 / 6 / 4)；
     不足 1 万字不启用限制，只给一份宽松建议范围。
   ============================================================ */
var 制卡密度档 = ['高', '中', '低'];
function 制卡密度默认() {
  return { 事件主线: '中', 事件支线: '中', 人物主要: '中', 人物次要: '中' };
}
function 制卡密度规范(设) {
  var s = (设 && typeof 设 === 'object') ? 设 : {};
  var 取 = function (k, 别名) {
    var v = s[k] !== undefined ? s[k] : s[别名];
    return 制卡密度档.indexOf(String(v || '')) >= 0 ? String(v) : '中';
  };
  return {
    事件主线: 取('事件主线', '主线密度'), 事件支线: 取('事件支线', '支线密度'),
    人物主要: 取('人物主要', '主要人物密度'), 人物次要: 取('人物次要', '次要人物密度')
  };
}
function 制卡密度() {
  MAKE.密度设置 = 制卡密度规范(MAKE.密度设置);
  return MAKE.密度设置;
}
function 制卡夹数(n, 小, 大) {
  var x = Number(n);
  return Math.max(小, Math.min(大, isFinite(x) ? x : 小));
}
function 制卡成范围(点, 小, 大) {
  var p = Math.max(0, Number(点) || 0);
  var a = Math.max(Number(小) || 0, Math.round(p * 0.8));
  var b = Math.max(a, Math.round(p * 1.2));
  if (大 != null) { var c = Math.max(0, Number(大) || 0); a = Math.min(a, c); b = Math.min(b, c); }
  if (b < a) b = a;
  return { 最小: a, 最大: b };
}
function 取制卡范围(v) {
  if (v && typeof v === 'object') {
    var a = Math.max(0, Math.round(Number(v.最小) || 0));
    return { 最小: a, 最大: Math.max(a, Math.round(Number(v.最大) || 0)) };
  }
  var n = Math.max(0, Math.round(Number(v) || 0));
  return { 最小: n, 最大: n };
}
function 制卡范围加(a, b) {
  var x = 取制卡范围(a), y = 取制卡范围(b);
  return { 最小: x.最小 + y.最小, 最大: x.最大 + y.最大 };
}
function 制卡范围话(r) { var x = 取制卡范围(r); return x.最小 + '~' + x.最大; }
function 制卡乘范围(r, 倍) {
  var x = 取制卡范围(r), k = Math.max(0, Number(倍) || 0);
  var a = Math.round(x.最小 * k), b = Math.round(x.最大 * k);
  return { 最小: a, 最大: Math.max(a, b) };
}
function 制卡短故事建议() {
  return {
    主线事件: { 最小: 6, 最大: 8 }, 支线事件: { 最小: 4, 最大: 8 }, 事件: { 最小: 10, 最大: 16 },
    主要人物: { 最小: 4, 最大: 6 }, 次要人物: { 最小: 8, 最大: 14 }, 人物: { 最小: 12, 最大: 20 },
    概念: { 最小: 6, 最大: 11 }, 地点: { 最小: 4, 最大: 7 },
    组织: { 最小: 2, 最大: 3 }, 物品: { 最小: 3, 最大: 5 }, 总数: { 最小: 37, 最大: 62 }
  };
}
function 算制卡目标条数(字, galgame, 设置) {
  var S = Math.max(0, Math.round(Number(字) || 0));
  var 密 = 制卡密度规范(设置);
  var 宽 = S < 10000;
  var 浮 = (galgame === true && S < 200000) ? 1.3 : 1;  /* 20 万字以上以硬护栏为准 */
  var 表;
  if (宽) {
    表 = 制卡短故事建议();
  } else {
    var W = S / 10000;
    var 主线 = 制卡成范围(S / ({ 高: 800, 中: 1000, 低: 1500 })[密.事件主线], 1);
    var 支线 = 制卡乘范围(主线, ({ 高: 1.2, 中: 1.5, 低: 2.0 })[密.事件支线]);
    var 事件 = 制卡范围加(主线, 支线);
    var 主要 = 制卡成范围(Math.max(1, S / ({ 高: 15000, 中: 25000, 低: 40000 })[密.人物主要]), 1);
    var 次要 = 制卡乘范围(主要, ({ 高: 2.5, 中: 2.0, 低: 1.5 })[密.人物次要]);
    var 人物 = 制卡范围加(主要, 次要);
    /* 公式照算；封顶 [10,200] 只管上限（太小抬到 10、太大压到 200）。 */
    var 概念 = {
      最小: Math.ceil(3 + 1.0 * Math.sqrt(W)),
      最大: 制卡夹数(Math.ceil(6 + 3.0 * Math.sqrt(W)), 10, 200)
    };
    if (概念.最大 < 概念.最小) 概念.最大 = 概念.最小;
    var 地点 = { 最小: Math.max(1, Math.round(人物.最小 / 3)), 最大: Math.max(1, Math.round(人物.最大 / 3)) };
    var 组织 = { 最小: Math.max(0, Math.round(人物.最小 / 6)), 最大: Math.max(0, Math.round(人物.最大 / 6)) };
    var 物品 = { 最小: Math.max(0, Math.round(人物.最小 / 4)), 最大: Math.max(0, Math.round(人物.最大 / 4)) };
    if (S >= 200000) {
      /* 事件总量压进 100~250：按密度点估值的比例缩，三档仍能拉开差别。 */
      var 基准 = Math.max(1, 事件.最大);
      var 缩 = 基准 > 250 ? 250 / 基准 : 1;
      事件 = {
        最小: 制卡夹数(Math.round(事件.最小 * 缩), 100, 250),
        最大: 制卡夹数(Math.round(事件.最大 * 缩), 100, 250)
      };
      if (事件.最大 < 事件.最小) 事件.最大 = 事件.最小;
      var 比 = ({ 高: 1.2, 中: 1.5, 低: 2.0 })[密.事件支线];
      var 主小 = Math.max(1, Math.round(事件.最小 / (1 + 比)));
      var 主大 = Math.max(主小, Math.round(事件.最大 / (1 + 比)));
      主线 = { 最小: 主小, 最大: 主大 };
      支线 = { 最小: Math.max(0, 事件.最小 - 主小), 最大: Math.max(0, 事件.最大 - 主大) };
      if (支线.最大 < 支线.最小) 支线.最大 = 支线.最小;
      var p小 = 人物.最小, p大 = 人物.最大;
      if (p大 + Math.round(p大 / 6) > 200) {
        var 系数 = 200 / (p大 + Math.round(p大 / 6));
        p大 = Math.max(1, Math.floor(p大 * 系数));
        p小 = Math.min(p小, p大);
      }
      if (p小 + Math.round(p小 / 6) < 10) p小 = Math.min(p大, 9);
      人物 = { 最小: Math.max(0, p小), 最大: Math.max(p小, p大) };
      var 主比 = (主要.最小 + 次要.最小) > 0 ? 主要.最小 / (主要.最小 + 次要.最小) : 1;
      var 主小2 = Math.max(1, Math.round(人物.最小 * 主比));
      var 主大2 = Math.max(主小2, Math.round(人物.最大 * 主比));
      主要 = { 最小: 主小2, 最大: 主大2 };
      次要 = { 最小: Math.max(0, 人物.最小 - 主小2), 最大: Math.max(0, 人物.最大 - 主大2) };
      if (次要.最大 < 次要.最小) 次要.最大 = 次要.最小;
      地点 = {
        最小: 制卡夹数(Math.max(1, Math.round(人物.最小 / 3)), 10, 60),
        最大: 制卡夹数(Math.max(1, Math.round(人物.最大 / 3)), 10, 60)
      };
      if (地点.最大 < 地点.最小) 地点.最大 = 地点.最小;
      组织 = { 最小: Math.max(0, Math.round(人物.最小 / 6)), 最大: Math.max(0, Math.round(人物.最大 / 6)) };
      if (组织.最大 < 组织.最小) 组织.最大 = 组织.最小;
      物品 = {
        最小: 制卡夹数(Math.max(0, Math.round(人物.最小 / 4)), 10, 40),
        最大: 制卡夹数(Math.max(1, Math.round(人物.最大 / 4)), 10, 40)
      };
      if (物品.最大 < 物品.最小) 物品.最大 = 物品.最小;
      概念.最大 = Math.min(200, Math.max(概念.最大, 10));
      if (概念.最小 > 概念.最大) 概念.最小 = 概念.最大;
    }
    if (S >= 1000000) {
      var 其余最小 = 人物.最小 + 地点.最小 + 组织.最小 + 物品.最小 + 概念.最小;
      var 其余最大 = 人物.最大 + 地点.最大 + 组织.最大 + 物品.最大 + 概念.最大;
      var e小 = Math.max(100, 500 - 其余最小, Math.ceil(其余最小 * 1.5), 事件.最小);
      var e大 = Math.max(e小, Math.ceil(其余最大 * 1.5), 事件.最大);
      if (其余最大 + e大 > 1100) e大 = Math.max(e小, 1100 - 其余最大);
      事件 = { 最小: e小, 最大: e大 };
      var 比2 = ({ 高: 1.2, 中: 1.5, 低: 2.0 })[密.事件支线];
      var m小 = Math.max(1, Math.round(事件.最小 / (1 + 比2)));
      var m大 = Math.max(m小, Math.round(事件.最大 / (1 + 比2)));
      主线 = { 最小: m小, 最大: m大 };
      支线 = { 最小: Math.max(0, 事件.最小 - m小), 最大: Math.max(0, 事件.最大 - m大) };
      if (支线.最大 < 支线.最小) 支线.最大 = 支线.最小;
    }
    表 = {
      主线事件: 主线, 支线事件: 支线, 主线: 主线, 支线: 支线, 事件: 事件,
      主要人物: 主要, 次要人物: 次要, 主要: 主要, 次要: 次要, 人物: 人物,
      概念: 概念, 地点: 地点, 组织: 组织, 物品: 物品,
      总数: 制卡范围加(制卡范围加(制卡范围加(制卡范围加(制卡范围加(事件, 人物), 概念), 地点), 组织), 物品)
    };
  }
  var t = { 字数: S, galgame: galgame === true, 宽: 宽, 宽松: 宽, 设置: 密 };
  Object.keys(表).forEach(function (k) {
    var r = 取制卡范围(表[k]);
    t[k] = 浮 === 1 ? r : { 最小: Math.round(r.最小 * 浮), 最大: Math.round(r.最大 * 浮) };
  });
  t.主线 = t.主线事件; t.支线 = t.支线事件;
  t.主要 = t.主要人物; t.次要 = t.次要人物;
  t.上限 = {
    事件: t.事件.最大, 人物: t.人物.最大, 概念: t.概念.最大, 地点: t.地点.最大,
    组织: t.组织.最大, 物品: t.物品.最大, 总数: t.总数.最大
  };
  return t;
}
function 取制卡目标() {
  var t = MAKE.目标;
  if (t && typeof t === 'object' && t.事件 && typeof t.事件 === 'object' && t.事件.最小 !== undefined) return t;
  var 字 = 一键制卡字数();
  if (!字) return null;
  return 算制卡目标条数(字, 制卡用哪档(), 制卡密度());
}
/* 草稿页 / 进行中都要能一眼看到目标；组织 / 物品放在后半句，别把主句挤长。 */
function 目标条数提示HTML() {
  var t = 取制卡目标();
  if (!t) return '';
  var 字 = Number(t.字数) || 一键制卡字数();
  /* 主句照任务书的示例：事件分主线 / 支线，人物只给总数；主 / 次要放到后半句。 */
  var 话 = '目标条数：事件 ' + 制卡范围话(t.事件) +
    '（主线 ' + 制卡范围话(t.主线事件) + ' / 支线 ' + 制卡范围话(t.支线事件) + '）' +
    ' / 人物 ' + 制卡范围话(t.人物) +
    ' / 概念 ' + 制卡范围话(t.概念) + ' / 地点 ' + 制卡范围话(t.地点) +
    '（按 ' + 字 + ' 字故事）';
  var 后 = '主要 ' + 制卡范围话(t.主要人物) + ' / 次要 ' + 制卡范围话(t.次要人物) +
    ' · 组织 ' + 制卡范围话(t.组织) + ' / 物品 ' + 制卡范围话(t.物品) + '（作者手填）' +
    ' · 合计 ' + 制卡范围话(t.总数) + ' 条';
  var 宽 = !!(t.宽松 || 字 < 10000);
  return '<div class="pnote" data-make-target="1" style="margin-top:6px">' + esc(话) +
    (宽 ? '<b class="mk-loose" data-make-target-loose="1">短故事不启用限制（建议范围）</b>' : '') +
    '<span class="vdet-src" style="margin-left:8px">' + esc(后) + '</span></div>';
}
/* ============================================================
   **密度设置小卡（2026-10-18 晚）**
   ------------------------------------------------------------
   只有 1 万字以上的故事才显示；短故事整张卡隐藏，只留一句
   「短故事不启用限制」。四个下拉：事件主线 / 事件支线 / 人物主要 / 人物次要；
   概念不设密度档，只把公式估算范围画出来。
   ============================================================ */
function 密度下拉HTML(键, 名, 说明) {
  var 密 = 制卡密度();
  var 选 = 制卡密度档.map(function (v) {
    return '<option value="' + v + '"' + (密[键] === v ? ' selected' : '') + '>' + v + '</option>';
  }).join('');
  return '<label class="mk-density-row"><span class="mk-density-name">' + esc(名) + '</span>' +
    '<select class="mkinput mk-density-sel" data-make-density="' + 键 + '">' + 选 + '</select>' +
    '<span class="mk-density-tip">' + esc(说明) + '</span></label>';
}
function 密度设置内容HTML() {
  var 字 = 一键制卡字数();
  if (字 < 10000) {
    return '<div class="pnote" data-make-density-short="1">短故事不启用限制' +
      (字 ? '（现在 ' + 字 + ' 字；1 万字以上才会出现密度设置）' : '（粘上 1 万字以上的故事后可以调密度）') + '</div>';
  }
  var t = 算制卡目标条数(字, 制卡用哪档(), 制卡密度());
  return '<div class="vsec mk-density" data-make-density-card="1">' +
    '<div class="vsec-h">密度设置<span>只有 1 万字以上的故事才启用；改了立刻存进这一轮任务</span></div>' +
    密度下拉HTML('事件主线', '事件主线', '每 800（高）/ 1000（中）/ 1500（低）字一个事件') +
    密度下拉HTML('事件支线', '事件支线', '支线 = 主线 × 1.2（高）/ 1.5（中）/ 2.0（低）') +
    密度下拉HTML('人物主要', '人物主要', '每 1.5 万（高）/ 2.5 万（中）/ 4 万（低）字一个主要人物') +
    密度下拉HTML('人物次要', '人物次要', '次要 = 主要 × 2.5（高）/ 2.0（中）/ 1.5（低）') +
    '<div class="pnote" data-make-density-concept="1">概念不设密度档：按公式估算 <b>' +
      制卡范围话(t.概念) + '</b> 条（√ 增长，封顶 10~200）</div>' +
    '</div>';
}
/* 下拉改了立刻 POST 落盘（.make-card-job.json）；刷新页面 GET 回来还能恢复。 */
function 存密度设置() {
  var 密 = 制卡密度();
  MAKE.密度设置同步过 = true;
  if (MAKE.密度存时) { clearTimeout(MAKE.密度存时); MAKE.密度存时 = null; }
  MAKE.密度存时 = setTimeout(function () {
    MAKE.密度存时 = null;
    try {
      fetch('/api/ai/make-card-settings', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 密度设置: 密 })
      }).then(function (r) { return r.json() }).then(function (d) {
        if (d && d.ok && d.密度设置) MAKE.密度设置 = 制卡密度规范(d.密度设置);
      }).catch(function () {});
    } catch (e0) {}
  }, 250);
}
/* 合并后总量超目标上限 ×1.2：服务端只提醒、不删；这里原样画出来。 */
function 目标超限提醒HTML() {
  if (!MAKE.提醒) return '';
  return '<div class="vdet-warn" data-make-overtarget="1"><b>总条目超目标（一条都没删）</b><br>' +
    esc(String(MAKE.提醒)) + '</div>';
}
/* 每批削峰：批次清单里逐批写，草稿页再汇总一句「本批超量被削 N 条」。 */
function 削峰提示HTML() {
  var 计划 = MAKE.批次计划 || [];
  var 有 = 计划.filter(function (b) { return Number(b && b.削掉) > 0; });
  var 总 = 有.reduce(function (s, b) { return s + Number(b.削掉); }, 0);
  if (!总) return '';
  var 行 = 有.map(function (b) {
    return '第 ' + (Number(b.序号) || '?') + ' 批：本批削掉 ' + Number(b.削掉) + ' 条（超过上限）';
  }).join('；');
  return '<div class="vdet-warn" data-make-batch-cut-summary="1"><b>本批超量被削 ' + 总 +
    ' 条（超过上限）</b><br><span style="opacity:.85">' + esc(行) + '</span></div>';
}

/* ============================================================
   **阶段 0 的「故事大纲」提示条（2026-10-18）**
   ------------------------------------------------------------
   长文分板块之前会先抽一张全篇名单（人物 / 概念 / 事件）：
     · 抽成了 → 报名单规模，作者一眼能看出漏没漏人；
     · 全失败 → 报回退原因（回退成每批带整篇原文的老路），不许静默。
   短故事不走两阶段，这里一直是空的。
   ============================================================ */
function 大纲提示HTML() {
  var d = MAKE.大纲;
  if (!d || typeof d !== 'object') return '';
  if (d.回退原因) {
    return '<div class="pnote" data-make-outline-fallback="1" style="margin-top:8px">' +
      '大纲没抽成，已经回退到原来的分板块生成（每批带整篇原文）：<b>' + esc(d.回退原因) + '</b></div>';
  }
  var 人 = (d.人物 || []).length, 概 = (d.概念 || []).length, 事 = (d.事件 || []).length;
  if (!人 && !概 && !事 && !d.段数) return '';
  var 话 = '故事大纲：' + (d.段数 ? d.段数 + ' 段 · ' : '') +
    '人物 ' + 人 + ' · 概念 ' + 概 + ' · 事件 ' + 事;
  if (d.失败段 && d.失败段.length) {
    话 += '（有 ' + d.失败段.length + ' 段没抽成：第 ' +
      d.失败段.map(function (f) { return f.段; }).join('、') + ' 段 —— 名单可能不全）';
  }
  return '<div class="pnote" data-make-outline="1" style="margin-top:8px">' + esc(话) + '</div>';
}

/* ============================================================
   **批次清单（2026-10-18）**
   ------------------------------------------------------------
   长文一键制卡会拆成好几批（人物 / 概念 / 事件×N / 变量）。
   服务端每完成一批就落盘，所以断掉之后这一块能说出：
     「已完成 N 批，成果已保存，可继续」；
   作者勾哪批就只跑哪批 —— **已完成的批一个都不会重跑**。
   ============================================================ */
function 批次状态徽标(态) {
  if (态 === '已完成') return '<b class="vdet-tag ok" data-make-batch-state="已完成">已完成</b>';
  if (态 === '失败') return '<b class="mk-bad r" data-make-batch-state="失败">失败</b>';
  if (态 === '跳过') return '<b class="vdet-tag" data-make-batch-state="跳过">跳过</b>';
  return '<b class="vdet-src" data-make-batch-state="待跑">待跑</b>';
}
/* 默认勾选：待跑 / 失败 默认勾；已完成、跳过 默认不勾（想补跑跳过的，自己勾上）。
   作者手动改过的勾保留 —— 轮询重画不能把他的选择冲掉。 */
function 批次勾选默认(计划) {
  if (!Array.isArray(计划)) return {};
  MAKE.批次勾 = MAKE.批次勾 || {};
  var 见 = {};
  计划.forEach(function (b) {
    var 号 = String(b.序号);
    见[号] = true;
    if (MAKE.批次勾[号] === undefined) MAKE.批次勾[号] = (b.状态 !== '已完成' && b.状态 !== '跳过');
  });
  Object.keys(MAKE.批次勾).forEach(function (k) { if (!见[k]) delete MAKE.批次勾[k] });
  return MAKE.批次勾;
}
function 批次摘要() {
  var 计划 = MAKE.批次计划 || [];
  var 格 = { 批数: 计划.length, 已完成: 0, 剩余: 0, 跳过: 0, 失败: 0 };
  计划.forEach(function (b) {
    if (b.状态 === '已完成') 格.已完成++;
    else {
      格.剩余++;
      if (b.状态 === '跳过') 格.跳过++;
      else if (b.状态 === '失败') 格.失败++;
    }
  });
  return 格;
}
/* 这次点「开始/继续」要发哪些序号：没完成的 ∩ 勾上的。 */
function 批次只跑列表() {
  var 计划 = MAKE.批次计划 || [];
  var 出 = [];
  计划.forEach(function (b) {
    if (b.状态 === '已完成') return;
    if (MAKE.批次勾[String(b.序号)]) 出.push(Number(b.序号));
  });
  return 出;
}
/* ============================================================
   **还要多久**（2026-10-23 夜）
   ------------------------------------------------------------
   用户报：「1w 字花了超长时间」，又说「之前一共只花了 160 多秒」。
   一半是批数真的变多了（密度全中 = 66 条目标 = 19 批），
   另一半是**页面只写「第 5/19 批」，作者不知道还要等多久**，干等着会以为卡死。

   估法：已跑秒 / 已跑批数 × 剩余批数。粗，但足够让人心里有数。
   第 1 批还没跑完时不估（除数是 0，估出来是 0 分钟，反而误导）。
   ============================================================ */
function 秒话(n) {
  n = Math.max(0, Math.round(Number(n) || 0));
  if (n < 60) return n + ' 秒';
  var m = Math.floor(n / 60), s2 = n % 60;
  return m + ' 分' + (s2 ? (' ' + s2 + ' 秒') : '');
}
function 剩余时间话() {
  var b = MAKE.分批;
  if (!b || !b.批数) return '';
  var 已跑 = Number(MAKE.已跑秒) || 0;
  var 当前 = Number(b.当前) || 0;
  if (!已跑) return '';
  if (当前 < 1 || 当前 >= b.批数) return '　·　已跑 <b>' + 秒话(已跑) + '</b>';
  var 每批 = 已跑 / 当前;
  var 剩 = Math.round(每批 * (b.批数 - 当前));
  return '　·　已跑 <b>' + 秒话(已跑) + '</b>，预计还要 <b>' + 秒话(剩) + '</b>' +
    '（共 ' + b.批数 + ' 批，每批约 ' + 秒话(每批) + '）';
}

function 批次清单HTML(运行中) {
  var 计划 = MAKE.批次计划;
  if (!Array.isArray(计划) || !计划.length) return '';
  批次勾选默认(计划);
  var 摘 = 批次摘要();
  var 勾了 = 批次只跑列表();
  var h = '<div class="vsec mk-batches" data-make-batches="1">';
  h += '<div class="vsec-h">批次清单<span>每批做完就存盘；勾哪批跑哪批，已完成的不重跑</span></div>';
  /* **中断后最要紧的一句话。** */
  if (!运行中 && 摘.已完成 && 摘.剩余) {
    h += '<div class="pnote ok-line" data-make-batches-resume="1">已完成 ' + 摘.已完成 +
      ' 批，成果已保存，可继续。还剩 ' + 摘.剩余 + ' 批' +
      (摘.跳过 ? '（其中 ' + 摘.跳过 + ' 批跳过）' : '') + '。</div>';
  }
  h += '<div class="vdet-list">';
  计划.forEach(function (b) {
    var 号 = String(b.序号);
    var 勾 = !!MAKE.批次勾[号] && b.状态 !== '已完成';
    h += '<label class="vdet-row mk-batch" data-make-batch="' + 号 + '">';
    /* 跑的时候不让改勾（这次发出去的 batch 列表已经定了）—— 等停下/跑完再勾。 */
    h += '<input type="checkbox" data-make-batchpick="' + 号 + '"' + (勾 ? ' checked' : '') +
      (b.状态 === '已完成' || 运行中 ? ' disabled' : '') + '>';
    h += '<b class="vdet-name">' + 号 + '. ' + esc(b.名 || '') + '</b>';
    h += '<span class="vdet-src">' + esc(b.类 || '') + '</span>';
    /* 本批目标：改成范围（老计划没有范围就退回单点数，显示 X~X）。 */
    var 批小 = Number(b.目标最小);
    var 批大 = Number(b.目标最大);
    if (!isFinite(批小) || !isFinite(批大) || (!批小 && !批大)) {
      批小 = Number(b.条数估计) || Number(b.目标条数) || 0;
      批大 = 批小;
    }
    if (批大 < 批小) 批大 = 批小;
    h += '<span class="vdet-n2" data-make-batch-target="' + 号 + '">目标 ' + 批小 + '~' + 批大 + ' 条</span>';
    if (Number(b.上限) > 0) h += '<span class="vdet-src">最多 ' + Number(b.上限) + ' 条</span>';
    h += '<span class="vdet-src">已有 ' + (Number(b.已有条数) || 0) + ' 条</span>';
    h += 批次状态徽标(b.状态 || '待跑');
    if (Number(b.削掉) > 0) {
      h += '<span class="vdet-err" data-make-batch-cut="' + 号 + '">本批削掉 ' +
        Number(b.削掉) + ' 条（超过上限）</span>';
    }
    if (b.错) {
      var 批错 = b.错详情 ? AI失败说明(b.错详情, b.错, { 带指路: false }) : String(b.错).slice(0, 120);
      h += '<span class="vai-why">' + esc(String(批错).slice(0, 300)) + '</span>';
    }
    h += '</label>';
  });
  h += '</div>';
  h += '<div class="vdet-head" style="margin-top:10px">';
  h += '<span class="vdet-n">已勾 ' + 勾了.length + ' 批（已完成的不会再跑）</span>';
  h += '<span style="margin-left:auto"></span>';
  if (运行中) {
    h += '<button class="run-btn ghost" data-make-batch-stop="1">⏹ 停一下（做完这批就停）</button>';
  } else {
    h += '<button class="run-btn" data-make-batch-run="1"' + (勾了.length ? '' : ' disabled') + '>开始/继续（已勾选的批）</button>';
  }
  h += '</div>';
  h += '<div class="pnote" style="margin-top:6px">只跑勾选的批；已经完成的批<b>一个都不会重跑</b> —— 断掉也不会白做。</div>';
  h += '</div>';
  return h;
}
/* 长卡 / 常驻过多：服务端算好，这里只画；**只是提醒，不拦作者继续**。 */
function 长卡提示HTML() {
  var d = MAKE.长卡;
  if (!d || !Array.isArray(d.警告) || !d.警告.length) return '';
  var 红 = d.级别 === '红';
  var h = '<div class="vsec" data-make-bigcard="1"' + (红 ? ' style="border-color:rgba(190,90,70,.45)"' : '') + '>';
  h += '<div class="vsec-h">' + (红 ? '极端大卡 —— 强烈建议拆卡' : '大卡提醒') +
    '<span>只是提醒，不拦你 —— 想继续就继续</span></div>';
  d.警告.forEach(function (w) {
    h += '<div class="pnote" data-make-bigcard-item="' + esc(w.码) + '" style="margin-top:6px">' +
      (w.级别 === '红' ? '<b class="vdet-err">' + esc(w.码) + '</b>：' : '<b>' + esc(w.码) + '</b>：') +
      esc(w.话) + '</div>';
  });
  h += '</div>';
  return h;
}

/* ============================================================
   **制卡格式：徽标 / 体检条 / 复检（2026-10-17）**
   ------------------------------------------------------------
   三件事：① 说清「这次按什么跑的」 ② 跟服务端记的不一样就红条 + 一键重做
   ③ 把服务端的逐条格式校验画出来（体检条 + 每条徽标 + 重做这一条）。
   校验逻辑**只在 server.mjs 一份** —— 这里只画，不重算。
   样式自带 style 注入（styles.css 归别人改，不碰它）。
   ============================================================ */
function 制卡样式() {
  return [
    '.mk-badge{display:inline-block;padding:2px 9px;border-radius:10px;font-size:12px;margin-right:8px;',
    'border:1px solid var(--line,#3a3a46);color:var(--tx,#e3e3ec);background:var(--bg-soft,rgba(255,255,255,.04))}',
    '.mk-badge.on{border-color:#3f9d63;color:#7fd8a0}',
    '.mk-badge.off{opacity:.72}',
    '.mk-bad{display:inline-block;padding:1px 7px;border-radius:9px;font-size:11px;margin-left:6px}',
    '.mk-bad.r{background:var(--bad-bg,rgba(220,80,80,.16));color:#ff9a9a;border:1px solid rgba(220,80,80,.45)}',
    '.mk-bad.y{background:var(--warn-bg,rgba(220,180,60,.16));color:#ffd479;border:1px solid rgba(220,180,60,.4)}',
    '.mk-health{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;padding:8px 10px;',
    'border:1px solid var(--line,#3a3a46);border-radius:8px;background:var(--bg-soft,rgba(255,255,255,.03))}',
    '.mk-redbar{margin:8px 0;padding:9px 11px;border:1px solid rgba(220,80,80,.5);border-radius:8px;',
    'background:var(--bad-bg,rgba(220,80,80,.12));color:#ffbdbd;font-size:13px}',
    '.mk-redbar .run-btn{margin-left:8px}',
    '.mk-redo1{margin-left:6px;font-size:11px;padding:1px 7px}',
    /* AI 健康条（P0）：绿=可用、红=原因、黄=建议 */
    '.aih{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 0 10px;padding:7px 10px;',
    'border:1px solid var(--line,#3a3a46);border-radius:10px;background:var(--bg-soft,rgba(255,255,255,.03));font-size:12.5px}',
    '.aih-dot{width:8px;height:8px;border-radius:50%;background:#8a8a96;flex:0 0 auto}',
    '.aih-dot.ok{background:#3f9d63;box-shadow:0 0 0 3px rgba(63,157,99,.16)}',
    '.aih-dot.bad{background:#d05050;box-shadow:0 0 0 3px rgba(208,80,80,.16)}',
    '.aih-ok-t{color:#7fd8a0}',
    '.aih-bad-t{color:#ff9a9a}',
    '.aih-warn-t{color:#ffd479}',
    '.aih-dim{opacity:.75}',
    '.aih-btn{margin-left:auto;font-size:11.5px;padding:2px 9px}',
    '.aih-list{flex-basis:100%;margin-top:2px;padding-top:6px;border-top:1px dashed rgba(255,255,255,.12);',
    'font-size:11.5px;line-height:1.65;opacity:.92}',
    /* 密度设置小卡：柔和圆角 + 轻背景，四个下拉一行一个 */
    '.mk-density{margin-top:10px;padding:10px 12px;border:1px solid var(--line,#3a3a46);border-radius:12px;',
    'background:var(--bg-soft,rgba(255,255,255,.03))}',
    '.mk-density-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:7px 0}',
    '.mk-density-name{min-width:64px;font-weight:600}',
    '.mk-density-sel{width:80px;padding:3px 6px}',
    '.mk-density-tip{font-size:11.5px;opacity:.72}',
    '.mk-loose{margin-left:8px;padding:1px 7px;border-radius:9px;font-size:11px;',
    'color:#ffd479;border:1px solid rgba(220,180,60,.4);background:rgba(220,180,60,.12)}'
  ].join('\n');
}
var 制卡样式注入过 = false;
function 注入制卡样式() {
  if (制卡样式注入过) return;
  if (typeof document === 'undefined' || !document.createElement) return;
  var 头 = document.head || document.documentElement || document.body;
  if (!头 || typeof 头.appendChild !== 'function') return;
  try {
    var s = document.createElement('style');
    s.id = 'mk-style';
    s.textContent = 制卡样式();
    头.appendChild(s);
    制卡样式注入过 = true;
  } catch (e) {}
}
/* ============================================================
   **AI 现在能不能用 —— 页头那条小状态条（P0）**
   ------------------------------------------------------------
   用户报的：429 / 401 / 没配置时界面只说「AI 修复失败」，
   看不出是额度、钥匙还是网络。

   · 进这一页只问一次（AI健康.已问）；每次重绘不再发请求；
   · 手动刷新的按钮叫「AI 状态」，点它才重问，并摊开每家的探活明细；
   · 绿 = 可用，红 = 原因，黄 = 建议。
   ============================================================ */
var AI健康 = { 已问: false, 在问: false, 资料: null, 问错: '', 展开: false }
function AI健康选项() {
  return { 在问: AI健康.在问, 问错: AI健康.问错, 展开: AI健康.展开 }
}
/* 纯渲染：给一份 /api/ai/health 的结果，出状态条内层 HTML */
function AI健康条HTML(资, 选) {
  var 选们 = 选 || {}
  var h = ''
  if (选们.在问) {
    h += '<span class="aih-dot"></span><b>AI：</b><span class="aih-dim">检查中…</span>'
  } else if (!资) {
    h += '<span class="aih-dot"></span><b>AI：</b><span class="aih-dim">还没查</span>'
  } else if (资.ok) {
    h += '<span class="aih-dot ok"></span><b>AI：</b>' +
      '<span class="aih-ok-t">' + (资.已指定 && !资.已探活 ? '已选定' : '可用') + '（' + esc(资.提供方 || '') +
      (资.模型 ? ' / ' + esc(资.模型) : '') + '）</span>'
  } else {
    /* 服务端现在会给结构化的 错误 = { code, 类别, message, hint, where, raw }；
       老格式（只有 原因 / 建议）也继续认 —— 两种都说清「为啥 + 怎么修 + 去哪配」。 */
    var 判 = (资.错误 && typeof 资.错误 === 'object') ? 资.错误 : (资.message ? 资 : null)
    var 类 = 判 ? String(判.类别 || '') : ''
    var 因 = 判 ? String(判.message || 判.error || '') : String(资.原因 || '')
    var 修 = 判 ? String(判.hint || '') : String(资.建议 || '')
    var 去 = 判 ? String(判.where || '') : ''
    var 原 = 判 ? String(判.raw || '') : ''
    h += '<span class="aih-dot bad"></span><b>AI：</b>' +
      '<span class="aih-bad-t">不可用 —— ' + (类 ? '【' + esc(类) + '】' : '') + esc(因 || '原因不明') + '</span>'
    if (原 && 原 !== 因) h += '<span class="aih-warn-t">原始错误：' + esc(原.slice(0, 160)) + '</span>'
    if (修) h += '<span class="aih-warn-t">' + (判 ? '怎么修：' : '建议：') + esc(修) + '</span>'
    if (去) h += '<span class="aih-warn-t">去哪里：' + esc(去) + '</span>'
  }
  h += '<button class="run-btn ghost aih-btn" data-ai-health-refresh="1" title="重新检查所选配置；自动选择时检查可用的提供方">AI 状态</button>'
  if (选们.问错 && !选们.在问) {
    h += '<span class="aih-warn-t">' + esc(AI失败说明({ error: 选们.问错 }, '问不到工作台服务端',
      { 带指路: false })) + '</span>'
  }
  if (选们.展开 && 资 && (资.探活结果 || []).length) {
    h += '<div class="aih-list">'
    if (资.钥匙尾号) h += '<div class="aih-dim">钥匙尾号 ' + esc(资.钥匙尾号) + '</div>'
    var 探们 = 资.探活结果 || []
    探们.forEach(function (x) {
      h += '<div>' + (x.通 ? '<span class="aih-ok-t">✓</span>' : '<span class="aih-bad-t">✗</span>') +
        ' ' + esc(x.名 || '') + ' · ' + esc(x.地址域名 || '') +
        (x.模型 ? ' · ' + esc(x.模型) : '') +
        (!x.通 && x.错 ? '<span class="aih-warn-t">：' + esc(String(x.错).slice(0, 160)) + '</span>' : '') +
        (!x.通 && x.类别 ? '<div class="aih-dim">【' + esc(x.类别) + '】' +
          (x.hint ? '怎么修：' + esc(x.hint) : '') +
          (x.where ? ' ｜ 去哪里：' + esc(x.where) : '') + '</div>' : '') +
        '</div>'
    })
    h += '</div>'
  } else if (选们.展开 && !资 && !选们.在问) {
    h += '<div class="aih-list aih-dim">还没有健康数据 —— 点「AI 状态」查一次</div>'
  }
  return h
}
function AI健康条重画() {
  var 盒 = document.getElementById('ai-health')
  if (!盒) return
  盒.innerHTML = AI健康条HTML(AI健康.资料, AI健康选项())
}
function AI健康问(强制) {
  if (AI健康.在问) return Promise.resolve(AI健康.资料)
  AI健康.在问 = true
  AI健康条重画()
  return fetch('/api/ai/health?oneClick=1' + (强制 ? '&refresh=1' : ''), { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      AI健康.在问 = false
      if (d && typeof d.ok === 'boolean') { AI健康.资料 = d; AI健康.问错 = '' }
      else { AI健康.资料 = null; AI健康.问错 = '服务端没返回健康数据' }
      AI健康条重画()
      return AI健康.资料
    })
    .catch(function (e) {
      AI健康.在问 = false
      AI健康.问错 = String((e && e.message) || e || '')
      AI健康条重画()
      return null
    })
}
/* 进页一次：已经问过就不问了（重绘、轮询都不会再发请求） */
function AI健康进页() {
  if (AI健康.已问) return
  AI健康.已问 = true
  try { AI健康问(false) } catch (e) {}
}
/* ============================================================
   **AI 不可用的统一说法（P25 task-16）**
   ------------------------------------------------------------
   用户要求：每一处都要说清「原因类别 + 原始错误摘要 + 修复建议 + 去哪里配」，
   不能只显示「失败 / 空」。

   服务端已经把结构化错误放在 { code, 类别, message, hint, where, raw } 里；
   这一份只负责**统一渲染**。前端自己碰到的（fetch 断了、工作台重启、
   返回不是 JSON）没有服务端结构，就在这里按同一套类别兜底分类。
   ============================================================ */
function AI前端分类(原) {
  var s = String(原 || '')
  if (/Failed to fetch|NetworkError|load failed|fetch failed|Network request failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(s)) {
    return { code: 'AI_NETWORK', 类别: '网络不通', hint: '检查工作台是否还在运行（终端 / 插件里那个窗口），再点「AI 状态」；网络恢复后重试', where: '工作台服务端 / 本机网络' }
  }
  if (/timeout|timed out|超时|AbortError|aborted/i.test(s)) {
    return { code: 'AI_TIMEOUT', 类别: '超时', hint: '重试一次；长内容改成分批再试；一直超时就换提供方', where: '工作台「AI」页（换提供方 / 重试）' }
  }
  if (/Unexpected token|Unexpected end of JSON|not valid JSON|JSON Parse|is not valid JSON/i.test(s)) {
    return { code: 'AI_BAD_JSON', 类别: '工作台响应异常', hint: '工作台可能刚重启或这个接口 404 —— 刷新页面再试；还不行看工作台终端', where: '工作台服务端' }
  }
  if (/\b401\b|\b403\b|unauthorized|forbidden|invalid.{0,20}(api.?key|token)/i.test(s)) {
    return { code: 'AI_AUTH', 类别: '钥匙无效', hint: '去 ElecKoi 的模型设置换一把钥匙，或在制卡器「AI」页手填一份', where: 'ElecKoi → 模型设置 / 工作台「AI」页' }
  }
  if (/\b429\b|rate.?limit|quota|额度|usage.?limit/i.test(s)) {
    return { code: 'AI_RATE_LIMIT', 类别: '额度不足（限流）', hint: '换提供方 / 换钥匙，或等额度重置；期间可用提示词模式', where: 'ElecKoi → 模型设置 / 提供方控制台' }
  }
  if (/Model is unavailable|model_not_found|模型不存在|模型名/i.test(s)) {
    return { code: 'AI_MODEL', 类别: '模型名无效', hint: '去 ElecKoi 模型设置换一个模型，或在工程根目录放 ai-model.txt 写死模型名', where: 'ElecKoi → 模型设置 / 工程根目录 ai-model.txt' }
  }
  if (/审核|moderation|content.?filter|content.?policy/i.test(s)) {
    return { code: 'AI_MODERATION', 类别: '内容审核拒绝', hint: '改写被拦的那段（删掉敏感描写 / 换说法）再试', where: '不用改配置：改提示词或故事内容后再试' }
  }
  if (/返回空|空内容|没返回内容|没交回内容|都没给|空数组/i.test(s)) {
    return { code: 'AI_EMPTY', 类别: '返回空', hint: '再试一次；经常为空就换模型，或把这次要的内容拆小', where: 'ElecKoi → 模型设置（换模型）/ 工作台重试' }
  }
  return { code: 'AI_UNKNOWN', 类别: '', hint: '', where: '' }
}
/* 一份错（服务端结构化 / Error / 字符串）→ 界面统一那一行。
   选项.带指路=false 时不追加「点 AI 状态看详情」（写卡之类的非 AI 错用）。 */
function AI失败说明(错, 兜底, 选项) {
  var 选 = 选项 || {}
  var 判 = (错 && typeof 错 === 'object') ? 错 : null
  /* 也认「外壳 + 错误」两层的形状（/api/ai/health）：字段都在 错误 里。 */
  if (判 && 判.错误 && typeof 判.错误 === 'object' && !判.message && !判.hint) 判 = 判.错误
  var 类别 = 判 ? String(判.类别 || '').trim() : ''
  var 人话 = 判 ? String(判.message || 判.error || 判.原因 || '').trim() : String(错 || '').trim()
  var 原 = 判 ? String(判.raw || 判.原话 || '').trim() : ''
  var 建议 = 判 ? String(判.hint || 判.建议 || '').trim() : ''
  var 去哪 = 判 ? String(判.where || 判.去哪 || '').trim() : ''
  if (!人话) 人话 = String(错 || '').trim()
  if (!人话) 人话 = 兜底 || '不知道为啥'
  /* 没有服务端结构：按同一套类别兜底（fetch 断了 / 超时 / 返回不是 JSON）。 */
  if (!类别 && !建议 && !去哪) {
    var 前 = AI前端分类(原 || 人话)
    if (前.类别) { 类别 = 前.类别; 建议 = 前.hint; 去哪 = 前.where }
  }
  var 段 = []
  段.push((类别 ? '【' + 类别 + '】' : '') + 人话)
  if (原 && 原 !== 人话) 段.push('原始错误：' + 原.slice(0, 180))
  if (建议) 段.push('怎么修：' + 建议)
  if (去哪) 段.push('去哪里：' + 去哪)
  if (选 && 选.带指路 === false) return 段.join(' ｜ ')
  段.push('（点「AI 状态」看详情）')
  return 段.join(' ｜ ')
}
/* 旧名字：一键制卡里的调用都还叫它；行为已换成上面的统一渲染。 */
function AI错话(错, 兜底) {
  return AI失败说明(错, 兜底)
}
function galgame勾选框() {
  return (typeof document !== 'undefined' && document.querySelector) ? document.querySelector('[data-make-galgame]') : null;
}
/* 这次按什么跑：发出去的那份 > 服务端记的 > 当前勾选（三级兜底） */
function 制卡用哪档() {
  if (MAKE.这次galgame !== null && MAKE.这次galgame !== undefined) return !!MAKE.这次galgame;
  if (MAKE.服务端galgame !== null && MAKE.服务端galgame !== undefined) return !!MAKE.服务端galgame;
  return 按galgame做();
}
function galgame徽标话() { return 制卡用哪档() ? '按 galgame 做 ✓' : '普通卡'; }
function galgame徽标类() { return 制卡用哪档() ? 'mk-badge on' : 'mk-badge off'; }
/* 请求里的勾选 vs 服务端 job 里记的 —— 不一样就是那次事故的样子 */
function galgame对不上() {
  if (MAKE.这次galgame === null || MAKE.这次galgame === undefined) return false;
  if (MAKE.服务端galgame === null || MAKE.服务端galgame === undefined) return false;
  return !!MAKE.这次galgame !== !!MAKE.服务端galgame;
}
function 检查条() { return MAKE.检查 || null; }
function 该拦() { var c = 检查条(); return !!(c && Number(c.红) > 0); }
/* 逐条校验：按临时号找，找不到按标题找（重做之后临时号会变） */
function 条目检查(条) {
  var c = 检查条();
  if (!c || !Array.isArray(c.逐条) || !条) return null;
  var 号 = String(条.临时号 || '');
  if (号) for (var i = 0; i < c.逐条.length; i++) if (String(c.逐条[i].临时号 || '') === 号) return c.逐条[i];
  var 题 = String(条.标题 || '').trim();
  for (var k = 0; k < c.逐条.length; k++) if (String(c.逐条[k].标题 || '').trim() === 题) return c.逐条[k];
  return null;
}
function 条目徽标话(检) {
  if (!检) return '';
  var 缺 = (检.缺 || [])[0] || '';
  return (检.级别 === '红' ? '红 ' : '黄 ') + 缺 + '（' + (检.字数 || 0) + ' 字）';
}
/* 合并过的草稿（重做勾选的 / 重做这一条）拿去服务端复检一次 */
function 制卡复检() {
  if (!MAKE.草稿) return Promise.resolve(null);
  return fetch('/api/ai/make-card-check', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 草稿: MAKE.草稿, galgame: 制卡用哪档() })
  }).then(function (r) { return r.json() }).then(function (d) {
    if (d && d.ok && d.检查) { MAKE.检查 = d.检查; }
    if (d && d.ok && d.长卡) { MAKE.长卡 = d.长卡; }
    if (d && d.ok) renderMakeCard();
    return d;
  }).catch(function () { return null });
}

/* ============================================================
   **一键制卡：页面只负责「发起」和「显示」，任务本身在服务端。**
   ------------------------------------------------------------
   用户报的：「如果生成文字中，切换到 ele 其他界面，生成就会直接中断消失，
             切换到其他工程也一样。」
   原因很直接：面板一切走，这个网页就重来了（换工程更是换了一个工作台进程），
   而草稿只存在页面里，自然全没。
   现在：发起 → 服务端跑 → 页面每 2 秒问一次；切回来（或刷新、或换工程再换回来）
   只要 GET 一次，就把**故事、草稿、错**都接回来。
   ============================================================ */
/* ============================================================
   **旧存档兼容：以前的「锁 / 勾」都丢掉，默认全不勾。**
   ------------------------------------------------------------
   老版本的 .make-card-job.json / 前端草稿里可能带 锁 或 勾 字段。
   那时的「勾」是「保留」的意思；现在勾 = **要重做** —— 语义正好相反，
   绝不能照搬，否则老存档一打开就把所有条目标成「要重做」。
   读的时候只做一件事：把这些旧字段丢掉（默认全不勾 = 全保留），
   **绝不报错、绝不再把它们写回去**。 */
function 清掉旧锁字段(d) {
  if (!d || typeof d !== 'object') return d;
  var 条们 = (d.草稿 && Array.isArray(d.草稿.条目)) ? d.草稿.条目 : [];
  条们.forEach(function (e) {
    if (!e || typeof e !== 'object') return;
    delete e.锁;
    delete e.勾;
  });
  delete d.锁;
  delete d.勾;
  return d;
}
/* ============================================================
   **补齐（变量 / 开场白 / EJS）合并时：现有条目绝不被覆盖。**
   ------------------------------------------------------------
   **与勾选无关**（勾选只用来选「重做哪几条」；补齐的已定 = 全部现有条目）。
   服务端保证「已有条目一条不改」，这里再兜一层：
   回来的草稿里凡是标题对得上的，**整条换回页面旧的那份**；
   旧草稿里还有、回来的草稿里没有的，也原样补回去 —— 现有条目一条都不许丢。 */
function 保住已有条目(新草稿) {
  if (!新草稿 || typeof 新草稿 !== 'object' || !MAKE.草稿) return 新草稿;
  var 旧条 = MAKE.草稿.条目 || [];
  var 新条 = Array.isArray(新草稿.条目) ? 新草稿.条目.slice() : [];
  var 旧表 = {};
  旧条.forEach(function (e) {
    if (!e) return;
    var 题 = String(e.标题 || '').trim();
    if (题 && !旧表[题]) 旧表[题] = e;
  });
  var 用过 = {};
  新草稿.条目 = 新条.map(function (e) {
    var 题 = String((e && e.标题) || '').trim();
    if (题 && 旧表[题]) { 用过[题] = true; return 旧表[题] }
    return e;
  });
  旧条.forEach(function (e) {
    if (!e) return;
    var 题 = String(e.标题 || '').trim();
    if (!题 || 用过[题]) return;
    用过[题] = true;
    新草稿.条目.push(e);
  });
  return 新草稿;
}
/* 把服务端那份草稿铺到页面上（勾默认全不开 = 全部保留）—— 一次生成完和分批失败留下部分都走这里。 */
function 采纳服务端草稿(d) {
  清掉旧锁字段(d);
  MAKE.草稿 = d.草稿;
  MAKE.被削 = d.被削 || [];
  if (d.目标 && typeof d.目标 === 'object') MAKE.目标 = d.目标;
  if (typeof d.提醒 === 'string') MAKE.提醒 = d.提醒;
  MAKE.统计 = d.统计 || null;
  MAKE.检查 = d.检查 || MAKE.检查;
  MAKE.检查轮 = d.完成了 || MAKE.检查轮;
  MAKE.草稿轮 = d.完成了 || 0;
  MAKE.重做轮 = 0; MAKE.重做中 = null; MAKE.重做清勾 = false; MAKE.勾 = {};
  /* **默认全部不勾选**（勾 = 要重做；不勾 = 保留原样）。
     旧存档里的 勾 是「保留」的意思，语义相反，清掉旧锁字段时已经删了 —— 这里一律 false。 */
  (d.草稿.条目 || []).forEach(function (e) {
    if (!e || typeof e !== 'object') return;
    delete e.勾;
    MAKE.勾[e.临时号] = false;
  });
  var 句 = '做出 ' + (d.草稿.条目 || []).length + ' 条设定、' +
    (d.草稿.变量 || []).length + ' 个变量、' + (d.草稿.开场白 || []).length + ' 段开场';
  if (d.花了秒) 句 += '　' + d.花了秒 + ' 秒' + (d.用量 ? '　' + d.用量 + ' token' : '');
  MAKE.信息 = 句;
  /* ============================================================
     **加载完立刻按「当前判据」重算一次检查**（2026-10-23 夜）
     ------------------------------------------------------------
     服务端 job 里存的 `检查` 是**上一次算的结论**。
     判据改了（比如「生死不知」不再算特殊事件）之后，
     页面照旧显示那 6 条红 —— 用户会以为「改了没用」，
     再点十次重做也没用，因为红根本不是 AI 写错。

     重算走 `/api/ai/make-card-check`：纯本地计算，不调 AI，几十毫秒。
     算完 `renderMakeCard()` 会把红数刷成新的。
     ============================================================ */
  if (MAKE.草稿 && (MAKE.草稿.条目 || []).length) {
    try { 制卡复检(); } catch (e) {}
  }
}
/* ============================================================
   **续跑跑完之后：把服务端新做出来的那些条目并进页面。**
   ------------------------------------------------------------
   原来只在「页面还没有草稿」时采纳服务端那份（防轮询冲掉勾选）。
   续跑不是那样：中断时页面**已经有**半份草稿，新做的批在服务端草稿里，
   不合并的话作者会以为「继续跑了，但怎么还是这几条」。
   合并只**新增**：按标题去重；现有条目 / 本地改过的正文一个字不动。
   ============================================================ */
/* 服务端那份是不是比页面多（条目 / 变量 / 开场白任一多）。 */
function 草稿比页面多(d) {
  if (!d || !d.草稿 || !MAKE.草稿) return false;
  var 服 = d.草稿, 页 = MAKE.草稿;
  if ((服.条目 || []).length > (页.条目 || []).length) return true;
  if ((服.变量 || []).length > (页.变量 || []).length) return true;
  if ((服.开场白 || []).length > (页.开场白 || []).length) return true;
  return false;
}
function 合并服务端草稿(d) {
  if (!d || !d.草稿) return;
  清掉旧锁字段(d);
  if (!MAKE.草稿) { 采纳服务端草稿(d); MAKE.信息 = '续跑完成：' + (MAKE.信息 || ''); return }
  var 见过 = {};
  (MAKE.草稿.条目 || []).forEach(function (e) { 见过[String(e.标题 || '').trim()] = true });
  var 新加 = [];
  (d.草稿.条目 || []).forEach(function (e) {
    var 题 = String(e && e.标题 || '').trim();
    if (!题 || 见过[题]) return;
    见过[题] = true;
    新加.push(e);
  });
  if (新加.length) {
    MAKE.草稿.条目 = (MAKE.草稿.条目 || []).concat(新加);
    /* 新条目也**不勾**：勾 = 要重做，刚补出来的不需要重做。 */
    新加.forEach(function (e) {
      if (e && typeof e === 'object') delete e.勾;
      MAKE.勾[e.临时号] = false;
    });
  }
  /* 变量 / 开场白是整批的：服务端那份是合并后的全集，直接换过来最稳。 */
  MAKE.草稿.变量 = (d.草稿.变量 || []).slice();
  MAKE.草稿.开场白 = (d.草稿.开场白 || []).slice();
  MAKE.被削 = d.被削 || MAKE.被削;
  if (d.目标 && typeof d.目标 === 'object') MAKE.目标 = d.目标;
  if (typeof d.提醒 === 'string') MAKE.提醒 = d.提醒;
  MAKE.统计 = d.统计 || MAKE.统计;
  MAKE.检查 = d.检查 || MAKE.检查;
  MAKE.草稿轮 = d.完成了 || MAKE.草稿轮;
  MAKE.信息 = '续跑又补上 ' + 新加.length + ' 条 —— 现在共 ' + (MAKE.草稿.条目 || []).length + ' 条设定';
}
function 一键制卡同步() {
  return fetch('/api/ai/make-card', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      if (!d || !d.ok) return null;
      if (typeof d.故事 === 'string' && d.故事) MAKE.故事 = d.故事;
      /* 服务端 job 里记的勾选 —— 界面对账用（不一样就红条） */
      if (typeof d.galgame === 'boolean') MAKE.服务端galgame = d.galgame;
      /* 服务端的格式校验：只在「新一次跑完」时采纳，免得把本地合并后的复检结果盖回去 */
      if (d.检查 && d.完成了 && d.完成了 !== MAKE.检查轮) { MAKE.检查 = d.检查; MAKE.检查轮 = d.完成了; }
      /* 分批进度：跑的时候每批都更新；跑完/失败后不再显示 */
      if (typeof d.进度 === 'string') MAKE.进度 = d.进度;
      if (d.分批 && typeof d.分批 === 'object') MAKE.分批 = d.分批;
      if (typeof d.已跑秒 === 'number') MAKE.已跑秒 = d.已跑秒;
      /* 阶段 0 的故事大纲：抽成了才有；全失败时对象里带 回退原因 */
      if (d.大纲 && typeof d.大纲 === 'object') MAKE.大纲 = d.大纲;
      else if (d.大纲 === null) MAKE.大纲 = null;
      /* 目标条数表（范围）/ 合并后超目标提醒（服务端算的唯一口径） */
      if (d.目标 && typeof d.目标 === 'object') MAKE.目标 = d.目标;
      if (typeof d.提醒 === 'string') MAKE.提醒 = d.提醒;
      /* 密度设置：只采纳第一次（作者刚改过的那份不要被慢到的轮询盖回去） */
      if (!MAKE.密度设置同步过 && d.密度设置 && typeof d.密度设置 === 'object') {
        MAKE.密度设置 = 制卡密度规范(d.密度设置);
        MAKE.密度设置同步过 = true;
      }
      /* 批次清单：每批的状态 / 目标范围 / 已有条数（勾选默认不动作者改过的） */
      if (Array.isArray(d.批次计划)) { MAKE.批次计划 = d.批次计划; 批次勾选默认(d.批次计划); }
      else if (d.批次计划 === null) { MAKE.批次计划 = null; MAKE.批次勾 = {}; }
      if (d.长卡 && typeof d.长卡 === 'object') MAKE.长卡 = d.长卡;
      else if (d.长卡 === null) MAKE.长卡 = null;
      if (d.状态 === 'running') {
          if (!MAKE.在问) {
            MAKE.在问 = true;
            /* 从服务端接回「正在跑」状态时也要开计时器 —— 否则面板一直「已等 0 秒」（用户 2026-10-18） */
            try { if (typeof AI忙开 === 'function') AI忙开(); } catch (e0) {}
          }
          MAKE.错 = '';
        }
      else {
        MAKE.在问 = false;
        if (d.状态 === 'error') {
          MAKE.错 = AI错话(d.错详情 || d.错, '不知道为啥')
          /* **失败了也把已经做出来的那部分接回来。** 分批生成中途某批失败时，
             服务端会把前面几批的草稿留着 —— 页面没接住的话，作者会以为整轮白跑了。 */
          if (d.草稿 && !MAKE.草稿) { 采纳服务端草稿(d); MAKE.信息 = '失败前已经做出来的部分：' + (MAKE.信息 || '') }
          else if (d.草稿 && !MAKE.增量中 && 草稿比页面多(d)) {
            /* 续跑中途又失败：服务端比页面多出来的那几批要接回来，不然像白跑了 */
            合并服务端草稿(d);
            MAKE.信息 = '失败前已经做出来的部分：' + (MAKE.信息 || '');
          }
        }
        else if (d.状态 === 'done' && d.草稿) {
          MAKE.错 = '';
          /* **只在还没拿过这一份时铺开** —— 否则每两秒一次轮询会把勾选冲掉。
             续跑是例外：页面已经有半份草稿，服务端那份更大就要把新批并进来。 */
          if (!MAKE.草稿) 采纳服务端草稿(d);
          else if (MAKE.增量中) 合并增量(d.草稿.条目 || []);
          else if (草稿比页面多(d) || (d.完成了 && d.完成了 !== MAKE.草稿轮)) 合并服务端草稿(d);
        }
      }
      renderMakeCard();
      return d;
    })
    .catch(function () { return null });
}
/* 生成期间每 2 秒问一次；跑完自己停 */
function 一键制卡盯住() {
  if (MAKE.轮询) return;
  MAKE.轮询 = setInterval(function () {
    一键制卡同步().then(function (d) {
      if (d && d.状态 !== 'running') { clearInterval(MAKE.轮询); MAKE.轮询 = null; AI忙清计时(); 停信息计时(); }
    });
  }, 2000);
}
/* 「已经 N 秒」原来是服务端/一次性字符串，冻结不动（用户 2026-10-18）。
   改成前端按本地时间实时刷新 —— 只要还在跑，每秒重画一次。 */
function 启动信息计时(源) {
  MAKE.信息源 = String(源 || MAKE.信息 || '');
  MAKE.信息时刻 = Date.now();
  if (MAKE.信息计时) return;
  MAKE.信息计时 = setInterval(function () {
    if (!MAKE.信息时刻) return;
    var 秒 = Math.max(0, Math.round((Date.now() - MAKE.信息时刻) / 1000));
    MAKE.信息 = MAKE.信息源 + '（已等 ' + 秒 + ' 秒，结果会自动接回来）';
    try { renderMakeCard(); } catch (e) {}
  }, 1000);
}
function 停信息计时() {
  if (MAKE.信息计时) { clearInterval(MAKE.信息计时); MAKE.信息计时 = null; }
  MAKE.信息时刻 = null;
}
function 一键制卡开始() {
  if (MAKE.在问) return;
  var 字 = 一键制卡字数();
  if (字 < 200) { window.alert('故事太短了（' + 字 + ' 字）—— 至少给几百字，不然挖不出东西'); return }
  if (字 > 60000) { window.alert('故事太长了（' + 字 + ' 字）—— 先截到六万字以内'); return }
  /* **把勾选当场记下来**（用户报的那次：勾了 galgame、服务端却是 false，
     而页面上没有任何地方能看出这件事）。发出去的就是这一份，回来跟它比。 */
  var 勾选框 = galgame勾选框();
  MAKE.这次galgame = 勾选框 ? !!勾选框.checked : 是galgame卡();
  MAKE.galgame来源 = 勾选框 ? '从勾选框读的' : '工程模式兜底（这一页上没有勾选框）';
  MAKE.服务端galgame = null;
  MAKE.在问 = true;
  AI忙开();
  MAKE.错 = '';
  MAKE.信息 = '';
  MAKE.进度 = ''; MAKE.分批 = null; MAKE.大纲 = null;
  MAKE.重做中 = null; MAKE.重做清勾 = false;
  MAKE.批次计划 = null; MAKE.批次勾 = {}; MAKE.长卡 = null; MAKE.草稿轮 = 0;
  MAKE.目标 = null; MAKE.提醒 = '';
  render();
  /* **发出去就立刻开始轮询** —— 别等这个 fetch 回来。
     它要等 AI 跑完（一两分钟），而这段时间里作者很可能切走：
     页面一没，这个 fetch 就断了，但服务端还在跑 ——
     轮询才是「结果接得回来」的关键。
     fetch 自己断了也不要紧：结果在服务端，回来一次 GET 就有。 */
  一键制卡盯住();
  /* ============================================================
     **只发一条 POST。**（2026-10-17 用户报的「已等 0 秒一直不动」）
     ------------------------------------------------------------
     原来这里**连着发了两条**：第一条带 galgame 标记，第二条不带。
     服务端同时只跑一个任务 → 第二条撞 409「上一次还在跑」，
     而 409 落进下面那个 !ok 分支：它把 AI忙清计时() 调了 ——
     计时器当场被掐死，屏幕上就一直停着「已等 0 秒」。
     现在：一条 POST（带 galgame 标记）+ 409 单独处理（继续等，不停表、不当错）。
     ============================================================ */
  fetch('/api/ai/make-card', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 故事: MAKE.故事, galgame: MAKE.这次galgame, 密度设置: 制卡密度() })
  })
    .then(function (r) { return r.json().then(function (d) { return { 码: r.status, 数据: d } }) })
    .then(function (x) {
      var d = (x && x.数据) || {};
      /* 服务端收到的是哪一份 —— 回显带回来的（不一致就出红条） */
      if (typeof d.galgame === 'boolean') MAKE.服务端galgame = d.galgame;
      if (d.ok) { 一键制卡同步(); return; }
      /* 409 = 上一次还在跑：**继续等**（轮询已经开着），别停表、别报成错 */
      if ((x && x.码 === 409) || /上一次还在跑/.test(String(d.error || ''))) {
        MAKE.在问 = true;
        启动信息计时('上一次还在跑 —— 等它跑完');
        MAKE.信息 = MAKE.信息源 + '（已等 0 秒，结果会自动接回来）';
        renderMakeCard();
        return;
      }
      MAKE.在问 = false; AI忙清计时(); MAKE.错 = AI错话(d.错详情 || d, '不知道为啥'); renderMakeCard();
    })
    .catch(function () { 一键制卡同步() });   /* 断了不算失败 —— 去看服务端那份 */
}
/* ============================================================
   **开始/继续（已勾选的批）—— 断点续跑（2026-10-18）**
   ------------------------------------------------------------
   只发「还没完成 ∩ 勾上的」那些序号：body = { 继续: true, 只跑: [...] }。
   服务端按批次清单跳过已完成的批 —— 这里勾错了也不会把做完的重做一遍。
   ============================================================ */
function 一键制卡继续() {
  if (MAKE.在问) { window.alert('还在跑，等它跑完再继续'); return }
  var 计划 = MAKE.批次计划 || [];
  if (!计划.length) { window.alert('还没有批次清单 —— 先做成一张卡'); return }
  var 只跑 = 批次只跑列表();
  if (!只跑.length) {
    window.alert('一批都没勾 —— 至少勾一批再继续（已经完成的批不会重跑）');
    return;
  }
  批次勾选默认(计划);
  var 摘 = 批次摘要();
  MAKE.在问 = true;
  AI忙开();
  MAKE.错 = '';
  MAKE.信息 = '';
  MAKE.补类型中 = null;
  MAKE.进度 = '继续：只跑勾选的 ' + 只跑.length + ' 批（已完成的 ' + 摘.已完成 + ' 批不重跑）';
  render();
  /* **发出去就立刻轮询** —— 结果在服务端，页面关掉/切走也能接回来。 */
  一键制卡盯住();
  fetch('/api/ai/make-card', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 继续: true, 只跑: 只跑 })
  })
    .then(function (r) { return r.json().then(function (d) { return { 码: r.status, 数据: d } }) })
    .then(function (x) {
      var d = (x && x.数据) || {};
      if (d.ok) { 一键制卡同步(); return }
      if ((x && x.码 === 409) || /上一次还在跑/.test(String(d.error || ''))) {
        MAKE.在问 = true;
        启动信息计时('上一次还在跑 —— 等它跑完');
        MAKE.信息 = MAKE.信息源 + '（已等 0 秒，结果会自动接回来）';
        renderMakeCard();
        return;
      }
      MAKE.在问 = false; AI忙清计时();
      MAKE.错 = AI错话(d.错详情 || d, '继续失败');
      MAKE.进度 = '';
      renderMakeCard();
    })
    .catch(function () { 一键制卡同步() });   /* 断了不算失败 —— 去看服务端那份 */
}
/* 「停一下」：服务端在两批之间收工，当前这批会做完并落盘。 */
function 一键制卡停一下() {
  fetch('/api/ai/make-card-stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      if (d && d.ok) {
        MAKE.信息 = d.话 || '已收到 —— 当前这批做完就停';
        renderMakeCard();
      }
    })
    .catch(function () {});
}
/* ============================================================
   **只清页面上的那份一键制卡状态（服务端那边已经清过了）。**
   ------------------------------------------------------------
   两条路共用：
     · 一键制卡清空()          —— 先 POST /api/ai/make-card-clear；
     · 「清空工程数据」选清全部 —— 服务端删了存档、复位了内存，
       页面这份不清就会「服务器空了、屏幕还挂着旧故事」，看着像没清。
   ============================================================ */
function 一键制卡本地复位() {
  MAKE.故事 = ''; MAKE.草稿 = null; MAKE.被削 = []; MAKE.统计 = null;
  MAKE.错 = ''; MAKE.信息 = ''; MAKE.勾 = {}; MAKE.写好了 = null; MAKE.已写指纹 = null; MAKE.重做轮 = 0;
  MAKE.重做中 = null; MAKE.重做清勾 = false;
  MAKE.进度 = ''; MAKE.分批 = null; MAKE.大纲 = null;
  MAKE.批次计划 = null; MAKE.批次勾 = {}; MAKE.长卡 = null; MAKE.草稿轮 = 0;
  MAKE.目标 = null; MAKE.提醒 = '';
  制卡清待应用();   /* 草稿都没了，别再说「还没写进卡里」 */
  renderMakeCard();
}
/* ============================================================
   清空：**只有作者自己点才清**（生成完不再自动抹掉）
   ------------------------------------------------------------
   用户实测（三角色模拟制卡 A08 / C13）：粘了 210 字，点「清空」→
   故事当场变「0 字」，**一句问都没有**。而旁边的「清空当前工程数据」
   既有自绘确认、又先自动备份 —— 同一件事两套标准。

   所以这里也走 确认删除()：一次说清会没掉什么（字数 / 草稿条数）、
   想找回该去哪儿。**不许用 window.confirm** —— 原生框会阻塞，
   而且和全站自绘对话框样子不一样（审计里点过名）。
   ============================================================ */
function 一键制卡清空() {
  if (MAKE.在问) {
    if (typeof 说一句 === 'function') 说一句('还在生成，等它跑完再清 —— 故事和结果都还留着');
    return;
  }
  var 字 = (typeof 一键制卡字数 === 'function') ? 一键制卡字数() : 0;
  var 条 = (MAKE.草稿 && MAKE.草稿.条目) ? MAKE.草稿.条目.length : 0;
  var 会没 = [];
  if (字) 会没.push('现在这 ' + 字 + ' 字的故事');
  if (条) 会没.push('已经生成、还没写进卡的 ' + 条 + ' 条草稿');
  function 真清() {
    fetch('/api/ai/make-card-clear', { method: 'POST' })
      .then(function () { 一键制卡本地复位() })
      .catch(function (e) {
        if (typeof 说一句 === 'function') 说一句('没清掉：' + ((e && e.message) || e) + ' —— 再点一次试试');
      });
  }
  /* 本来就没东西可清（或者对话框没装上）：不打扰，直接清 ——
     服务端那份也必须清，不然切走再回来看见旧故事又冒出来。 */
  if (!会没.length || typeof 确认删除 !== 'function') { 真清(); return }
  var 说明 = '会清掉：' + 会没.join('、') + '。';
  if (MAKE.写好了) {
    说明 += String.fromCharCode(10) + String.fromCharCode(10) +
      '已经写进卡里的那些不受影响 —— 它们在卡里，不在这页。';
  }
  确认删除({
    标题: '清空这一页？',
    说明: 说明,
    可撤: '清完想找回，只能去「工程备份」还原上一次。',
    确定: '清空',
    取消: '不清'
  }).then(function (行) { if (行) 真清() });
}

function 一键制卡不要了() {
  MAKE.写好了 = null;
  MAKE.已写指纹 = null;
  MAKE.草稿 = null;
  MAKE.被削 = [];
  MAKE.统计 = null;
  MAKE.勾 = {};
  MAKE.重做中 = null; MAKE.重做清勾 = false;
  MAKE.错 = '';
  MAKE.信息 = '';
  MAKE.目标 = null;
  MAKE.提醒 = '';
  制卡清待应用();
  render();
}

/* 写盘。**写全部条目**（勾选只用来选「重做哪几条」，不参与写卡）；
   变量和开场白是整批的（它们不好一条条拆）。 */
function 一键制卡写() {
  if (MAKE.忙 || !MAKE.草稿) return Promise.resolve(false);
  var 条 = (MAKE.草稿.条目 || []).slice();
  if (!条.length && !(MAKE.草稿.变量 || []).length && !(MAKE.草稿.开场白 || []).length) {
    window.alert('一条都没有 —— 那就没东西可写了');
    return Promise.resolve(false);
    return;
  }
  /* **有红就先问一次。**（格式校验查出硬伤的条目写进卡里多半不按设计的样子工作） */
  if (该拦()) {
    var 红条 = (检查条().逐条 || []).filter(function (x) { return x.级别 === '红' });
    var 红话 = '格式检查有 ' + 红条.length + ' 条红：' + NL +
      红条.slice(0, 6).map(function (x) { return '· ' + x.标题 + '：' + ((x.缺 || [])[0] || '') }).join(NL) +
      (红条.length > 6 ? NL + '……还有 ' + (红条.length - 6) + ' 条' : '') + NL + NL +
      '这些条目缺块 / 缺时间标记 / 缺序号 —— 写进卡里多半不会按设计的样子工作。' + NL + '还是要写吗？';
    if (!window.confirm(红话)) return Promise.resolve(false);
  }
  /* ============================================================
     **先问清楚写去哪，默认「加到本工程」。**
     ------------------------------------------------------------
     用户的规矩（2026-10-16）：
       · 「写下来，不要切换工程，直接在这个工程生成」
       · 「并提示是否要将这些词条加入本工程」
     所以不再默默新建一个工程 —— 点「写下来」先弹这一下，
     三个选项写得明明白白：加本工程（先备份）/ 新建一个（本卡不动）/ 取消。
     ============================================================ */
  return 问写到哪(条.length).then(function (哪) {   /* 返回 Promise：给 待应用 判「到底写成没成」 */
    if (!哪) return false;   /* 作者取消 = 没写成 → 待应用 那边不清登记 */
    MAKE.到哪 = 哪;
    MAKE.忙 = '写';
    render();
    var 草稿 = JSON.parse(JSON.stringify(MAKE.草稿));
    草稿.条目 = 条;
    return fetch('/api/ai/make-card-write', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 草稿: 草稿, 到哪: MAKE.到哪 })
    })
      .then(function (r) { return r.json() })
      .then(function (d) {
        MAKE.忙 = '';
        if (!d.ok) { MAKE.错 = AI失败说明(d, '写不成', { 带指路: false }); render(); return false }
        MAKE.写好了 = {
          名: d.工程, 是新: !!d.新工程, 话: d.话,
          条数: 条.length,
          变量: (草稿.变量 || []).length,
          开场: (草稿.开场白 || []).length
        };
        /* **记下写进卡里那一份的指纹。**
           之后作者补的 EJS / 条目、改过的正文，靠它跟「已写入」比出来，
           点「写入新增/变更」只写变的那几条（不再重复添加整份草稿）。 */
        MAKE.已写指纹 = 制卡写卡指纹(草稿);
        /* **草稿和文章都留着。**
           用户的规矩：「保留一键制卡界面的这些词条，不要主动清空，除非玩家自己点」
           「还要让 ai 写完这些词条后，保留文章……可以放给后面的使用，
             比如生成思维导图，可以结合已经生成的词条和这篇原始文章再生成」。
           清空只有一条路：界面上那个「清空」按钮（一键制卡清空）。 */
        /* 写成功了 —— 上一次「某批没成」的旧错不该继续压在结果上面 */
        MAKE.错 = ''; MAKE.进度 = ''; MAKE.分批 = null; MAKE.大纲 = null;
        MAKE.信息 = d.话;
        /* **写进卡里了 → 清掉「待应用」那一笔**（P3；草稿仍留在页面上，由作者点「清空」才丢） */
        制卡清待应用();
        /* **写成了要当场重画 + 重读工程。**
           原来 render / 重读写在 return 后面（永远跑不到）：作者点「加到本工程」
           只看到对话框消失、条目数还是 0 —— 以为没写进去（2026-10-18 真机）。
           当前工程必须把词条 / 变量 / 开场白重新读一遍；STORE.loadCard 只管卡名，不够。 */
        if (typeof render === 'function') render();
        if (typeof 说一句 === 'function') 说一句(d.话);
        if (!d.新工程 && typeof 清空后重读工程 === 'function') {
          try { 清空后重读工程() } catch (e) {}
        }
        return true;
      })
      .catch(function (e) { MAKE.忙 = ''; MAKE.错 = AI失败说明(e, '写不成', { 带指路: false }); render(); return false });
  });
}

/* ============================================================
   **已写入之后的「增量写入」**（2026-10-18）
   ------------------------------------------------------------
   用户报的：点「写下来」成功之后，页面只给「清空这页」；
   后来补的 EJS / 条目（草稿新增或修改）就再也写不进卡了
   —— 再点一次「写下来」是把整份草稿重复添加一遍。

   这条路只写「跟已写指纹不一样」的那几条：
     POST /api/ai/make-card-write { 草稿, 到哪: '当前工程', 增量: true }
   服务端按标题合并：存在更新、不存在新增、一条也不删。
   成功后把已写指纹换成这一份，提示「已写入 N 条新增/变更，其它未动」。
   ============================================================ */
function 一键制卡写增量() {
  if (MAKE.忙 || !MAKE.草稿) return Promise.resolve(false);
  var 差 = 制卡待增量();
  if (!差.变了) {
    MAKE.信息 = '草稿和写进卡里的一样 —— 没有新增/变更';
    renderMakeCard();
    return Promise.resolve(false);
  }
  /* 写进新工程的那张卡不在「当前工程」里 —— 增量只会写进当前开着的工程，先说清楚 */
  if (MAKE.写好了 && MAKE.写好了.是新) {
    if (!window.confirm('这张卡是写进新工程「' + (MAKE.写好了.名 || '') + '」的。' + NL + NL +
      '增量写入只会写进当前开着的这个工程，不是那个新工程。' + NL +
      '要补到新工程：先点「切过去看」切过去，再写。' + NL + NL +
      '还是要写进当前工程吗？')) return Promise.resolve(false);
  }
  /* 和整份写卡一样：格式检查有红就先问一次（红色的条目写进卡里多半不按设计工作） */
  if (该拦()) {
    var 红条 = (检查条().逐条 || []).filter(function (x) { return x.级别 === '红' });
    if (!window.confirm('格式检查有 ' + 红条.length + ' 条红。' + NL + NL +
      '只写新增/变更的那 ' + 差.条目 + ' 条，其它词条一个字不动。还是要写吗？')) return Promise.resolve(false);
  }
  MAKE.忙 = '写';
  renderMakeCard();
  var 草稿 = JSON.parse(JSON.stringify(MAKE.草稿));
  return fetch('/api/ai/make-card-write', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 草稿: 草稿, 到哪: '当前工程', 增量: true })
  })
    .then(function (r) { return r.json() })
    .then(function (d) {
      MAKE.忙 = '';
      if (!d.ok) { MAKE.错 = AI失败说明(d, '写不成', { 带指路: false }); renderMakeCard(); return false }
      var 加 = Number(d.新增) || 0;
      var 改 = Number(d.更新) || 0;
      var n = 加 + 改;
      /* 写成功了 —— 已写指纹换成这一份（下次再比就是拿它比） */
      MAKE.已写指纹 = 制卡写卡指纹(草稿);
      MAKE.写好了 = {
        名: d.工程 || (MAKE.写好了 && MAKE.写好了.名) || '',
        是新: false,
        话: '已写入 ' + n + ' 条新增/变更，其它未动',
        条数: (草稿.条目 || []).length,
        变量: (草稿.变量 || []).length,
        开场: (草稿.开场白 || []).length
      };
      MAKE.错 = ''; MAKE.进度 = ''; MAKE.分批 = null; MAKE.大纲 = null;
      MAKE.信息 = MAKE.写好了.话;
      制卡清待应用();
      if (typeof render === 'function') render();
      if (typeof 说一句 === 'function') 说一句(MAKE.写好了.话);
      if (typeof 清空后重读工程 === 'function') {
        try { 清空后重读工程() } catch (e) {}
      }
      return true;
    })
    .catch(function (e) { MAKE.忙 = ''; MAKE.错 = AI失败说明(e, '写不成', { 带指路: false }); renderMakeCard(); return false });
}
/* 「重新全部写入」= 老行为：整份草稿再写一遍。
   **先说清后果**：撞名的会加「（新）」后缀，卡里会多一份 —— 这不是增量。 */
function 一键制卡重写全部() {
  if (MAKE.忙) return Promise.resolve(false);
  if (!window.confirm('重新全部写入 = 把草稿里每一条再写一遍。' + NL + NL +
    '已经写进卡里的同名条目会加「（新）」后缀 —— 卡里会多出一份。' + NL +
    '只是想补后来新增 / 修改的那几条，用「写入新增/变更」。' + NL + NL +
    '还是要全部重写吗？')) return Promise.resolve(false);
  return 一键制卡写();
}

/* 「写去哪」那一下的对话框：三个动作，说清楚后果 */
function 问写到哪(条数) {
  return new Promise(function (完) {
    var 遮 = document.createElement('div');
    遮.className = 'dlg-mask';
    var 盒 = document.createElement('div');
    盒.className = 'dlg-box';
    盒.innerHTML =
      '<div class="dlg-h">这 ' + 条数 + ' 条写进哪里？</div>' +
      '<div class="dlg-b"><div class="dlg-note">' +
      '「加到本工程」＝ 写进你现在开着的这张卡（动手前会**整份备份**，随时能还原）。' + NL +
      '「新建一个工程」＝ 另开一张卡，现在这张**一个字节都不动**。' + NL + NL +
      '写完之后，这一页的词条和故事**都留着** —— 想清掉点「清空」。' +
      '</div></div>' +
      '<div class="dlg-f">' +
      '<button class="run-btn" id="dlg-here">加到本工程</button>' +
      '<button class="run-btn ghost" id="dlg-new">新建一个工程</button>' +
      '<button class="run-btn ghost" id="dlg-no">取消</button>' +
      '</div>';
    遮.appendChild(盒);
    document.body.appendChild(遮);
    function 收(v) { try { document.body.removeChild(遮) } catch (e) {} 完(v) }
    盒.querySelector('#dlg-here').addEventListener('click', function () { 收('当前工程') });
    盒.querySelector('#dlg-new').addEventListener('click', function () { 收('新工程') });
    盒.querySelector('#dlg-no').addEventListener('click', function () { 收(null) });
    遮.addEventListener('mousedown', function (ev) { if (ev.target === 遮) 收(null) });
  });
}

/* ============================================================
   画这一页。
   ------------------------------------------------------------
   **那个大文本框不能每次输入都重画。** 它是 textarea，
   重画 = 光标跳走、字全选上、手机键盘收起。
   所以输入事件只更新 MAKE.故事 和旁边那个字数，不调 render()。
   ============================================================ */

/* ============================================================
   **「改了没应用」的登记（P3 · prototype/待应用.js）**
   ------------------------------------------------------------
   一键制卡的草稿只在内存里（MAKE.草稿）—— 不点「写下来」就切页 / 关页面，
   那份 AI 产出直接没了。所以：草稿一出现就登记一笔，写进卡里才清。

   **按指纹登记**（只看草稿内容）：同一个状态不重复登记（否则每两秒一次的
   轮询、每次重绘都会再记一遍）。勾选只是「重做选择」，不算新的一笔。
   「去应用」按 待应用 的约定走：回调返回 Promise，写成功才清、取消或失败留着。
   ============================================================ */
function 制卡草稿指纹() {
  if (!MAKE.草稿) return '';
  var 条们 = MAKE.草稿.条目 || [];
  var 出 = [];
  for (var i = 0; i < 条们.length; i++) {
    /* 临时号 + 内容指纹：重做换了正文也要算「新的一笔」，
       而勾来勾去不改变要写进卡里的东西，不该重复登记。 */
    出.push(String(条们[i].临时号) + 条目指纹(条们[i]));
  }
  return 出.join(',');
}
function 制卡盯待应用() {
  if (typeof 待应用 === 'undefined' || !待应用) return;
  if (!MAKE.草稿) { MAKE.待应用指纹 = ''; return; }
  var 指纹 = 制卡草稿指纹();
  if (指纹 === MAKE.待应用指纹) return;
  MAKE.待应用指纹 = 指纹;
  if (typeof 待应用 !== 'undefined' && 待应用) 待应用.记('make', '「一键制卡」的草稿还没写进卡里（要点「写下来」）', 一键制卡写);
}
function 制卡清待应用() {
  if (typeof 待应用 !== 'undefined' && 待应用) 待应用.清('make');
  /* 记成「当前这个状态已经写过了」—— 同样的草稿不该马上又冒出来 */
  MAKE.待应用指纹 = 制卡草稿指纹();
}

// 宝可梦作者入口：同一生成源，导入独立新工程；结果不确定时复用原请求快照核对。
var 宝可梦制卡态 = {入口:'story',模式:'新手',保存:null,结果:null};
function 宝可梦作者忙() {
  var p = window.宝可梦开局;
  var s = p && p.状态 ? p.状态() : {};
  return !!(s.保存中 || s.保存待核对);
}
function 宝可梦保存结果HTML() {
  var r=宝可梦制卡态.结果;
  if (!r || r.ok!==true) return '';
  return '<div class="vsec"><b>已保存到新工程：'+esc(r.工程)+'</b> '+
    '<button class="run-btn" data-make-goto="'+esc(r.工程)+'">打开工程</button></div>';
}
function 宝可梦刷新保存结果() {
  var e=document.getElementById('pkm-save-result');
  if(e)e.innerHTML=宝可梦保存结果HTML();
}
function 宝可梦保存新工程(卡) {
  var current=宝可梦制卡态.保存;
  if(current && current.卡!==卡 && current.不确定) return Promise.resolve({ok:false,结果不确定:true,因:'上次保存尚待核对，请先核对保存结果。'});
  if(!current || current.卡!==卡) {
    try {
      var id='pokemon_'+(window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));
      var body={card:window.宝可梦卡.导出工程卡(卡),commit:true,到哪:'新工程',来源文件:'制卡器·宝可梦开局',创作请求ID:id};
      current={卡:卡,id:id,正文:JSON.stringify(body),不确定:false,结果:null};
      宝可梦制卡态.保存=current;宝可梦制卡态.结果=null;宝可梦刷新保存结果();
    } catch(e) { return Promise.resolve({ok:false,因:'卡未通过保存检查：'+((e && e.message)||e)}); }
  }
  if(current.结果)return Promise.resolve(current.结果);
  function 未知(why) { current.不确定=true;return {ok:false,结果不确定:true,因:why||'保存结果尚未确认，请核对保存结果。'}; }
  function 接收(d) {
    if(d && d.ok===true && d.committed===true && d.新工程===true && d.工程 && d.创作请求ID===current.id) {
      current.不确定=false;current.结果=Object.assign({},d,{因:'已保存到新工程「'+d.工程+'」'});
      宝可梦制卡态.结果=current.结果;宝可梦刷新保存结果();return current.结果;
    }
    if(d && d.ok===false && !d.结果不确定) {
      current.不确定=false;宝可梦制卡态.保存=null;
      return {ok:false,因:d.因||d.error||'保存未完成，草稿已保留。'};
    }
    return 未知(d && (d.因||d.error));
  }
  function 发出() {
    return fetch('/api/import',{method:'POST',headers:{'content-type':'application/json'},body:current.正文})
      .then(function(r){return r.json()}).then(接收);
  }
  var job;
  if(current.不确定) {
    job=fetch('/api/import-request?id='+encodeURIComponent(current.id),{cache:'no-store'})
      .then(function(r){return r.json()}).then(function(q){
        if(q && q.ok && q.state==='complete')return 接收(q.result);
        if(q && q.ok && q.state==='missing')return 发出();
        if(q && q.ok && q.state==='failed')return 未知('原保存异常，可能已有部分工程文件，请先核对已登记工程。');
        return 未知('上次保存仍待核对，未重复创建工程。');
      });
  } else job=发出();
  return job.catch(function(){return 未知('连接中断，保存结果尚未确认。请核对保存结果。')});
}
function 宝可梦作者区域(el,h) {
  var C=window.宝可梦开局;
  if(!C || typeof C.挂载!=='function') {el.innerHTML=h+'<div class="vsec">宝可梦开局组件未加载，请重新加载制卡器。</div>';return;}
  var style=document.getElementById('pkm-author-style');
  if(!style){style=document.createElement('style');style.id='pkm-author-style';document.head.appendChild(style);}
  style.textContent=C.样式();
  h+='<div class="vsec"><div class="vdet-head">'+
    '<button class="run-btn'+(宝可梦制卡态.模式==='新手'?'':' ghost')+'" data-pkm-mode="新手">新手开局</button>'+
    '<button class="run-btn'+(宝可梦制卡态.模式==='冠军'?'':' ghost')+'" data-pkm-mode="冠军">冠军决战</button>'+
    '<span class="q" tabindex="0" title="生成后保存为独立新工程；从该工程分别导出卡和前端。">?</span></div><div id="pkm-author-start"></div></div><div id="pkm-save-result">'+宝可梦保存结果HTML()+'</div>';
  el.innerHTML=h;
  C.挂载(document.getElementById('pkm-author-start'),{模式:宝可梦制卡态.模式,保存:宝可梦保存新工程});
}

/* 故事任务与工程作用域一一对应；数组 JSON 不依赖分隔符，工程名 / 库名再特殊也不会撞标识。 */
function 故事制卡工程标识() {
  var 库 = (typeof STORE !== 'undefined' && STORE) ? STORE.vault : '';
  var 工程 = (typeof STORE !== 'undefined' && STORE) ? STORE.project : '';
  return JSON.stringify([String(库 == null ? '' : 库), String(工程 == null ? '' : 工程)]);
}
function 故事制卡卸载入口() {
  if (typeof 故事任务卸载 === 'function') 故事任务卸载();
}
/* 同根重绘只换表单 DOM：根上的委托和该工程的请求都保留，由挂载函数按工程标识接管。
   本文件不接管入口表单的提交 / 轮询，那些全由已交付的故事任务函数负责。 */
function 故事制卡渲染完成(el, h) {
  el.innerHTML = h;
  if (宝可梦制卡态.入口 === 'story' && typeof 故事任务挂载 === 'function') {
    故事任务挂载(el, 故事制卡工程标识());
  } else {
    故事制卡卸载入口();
  }
}

function renderMakeCard() {
  var el = document.getElementById('make');
  if (!el) { 故事制卡卸载入口(); return; }
  if (STATE.mode !== 'make') { 故事制卡卸载入口(); el.classList.add('hidden'); return }
  el.classList.remove('hidden');
  注入制卡样式();
  制卡盯待应用();   /* 草稿在内存里就登记一笔（指纹没变就不重复记） */
  var h = '';

  h += '<div class="phead"><b>一键制卡</b></div>';
  h += '<details data-ai-workflow-guide style="margin:8px 0 12px;padding:10px 14px;border:1px solid var(--line,#d8d3c8);border-radius:10px;background:var(--card,rgba(255,255,255,.04));font-size:12.5px;line-height:1.65">' +
    '<summary style="cursor:pointer;font-weight:600">通用制卡标准流程（AI 制卡必读 · 点此展开 / 查详版接口）</summary>' +
    '<div style="margin-top:8px;color:var(--tx-2,#555)">' +
    '<div><b>1. 开工确认单（4 项定调）</b>：卡型与玩家身份、启用/暂缓模块、素材策略（场景 BGM 一律纯器乐禁人声，本机 YuE2 须挂 <code>yue2-instrumental-kto</code> LoRA）、战斗规则与首战双方。</div>' +
    '<div><b>2. 十步通用流程</b>：登记作品 → 拆原文 → 确定玩家与新局建角（修仙内置模板 <code>xiuxian-creation-page</code> / <code>/api/card/cultivation-opening</code>）→ 建人物（关键词含常驻地名防按需查找落空）→ 铺世界与四层 AI 注意力分散（常驻极精简、&gt;12 NPC 合流单条动态 EJS <code>普通好感·在场态度</code>、装备/功法/招式/商铺进前端程序数据）→ 定变量 → 排可玩事件与导图连线 → 控当轮投放（EJS 走 <code>concept/code/ondemand</code>，<code>#B*</code> 关联自动切全屏底图）→ 写第一屏开场 → 体检清红并同批导出玩家 PNG + 可编辑工程 ZIP。</div>' +
    '<div><b>3. 默认三选一与详版入口</b>：非宝可梦卡默认每轮 AI 主动三选一（<code>@@O 行动一｜行动二｜行动三@@</code>，不锁死主线、常留自由输入）。AI 与脚本可直接读取 <a href="/api/ai/workflow-guide?format=md" target="_blank" rel="noopener">/api/ai/workflow-guide</a> 与 <a href="/api/接口速查" target="_blank" rel="noopener">/api/接口速查</a>，或查随包 <code>分卡型制卡流程.md</code> / <code>开放世界制卡流程.md</code> / <code>战斗模组分步制作流程.md</code> / <code>前端美化制作流程.md</code>。</div>' +
    '</div></details>';
  h += '<div class="vdet-head maker-story-entry" role="group" aria-label="制卡入口">' +
    '<button class="run-btn ghost" aria-pressed="' + (宝可梦制卡态.入口 === 'story') + '" data-pkm-entry="story">故事制卡</button>' +
    '<button class="run-btn ghost" aria-pressed="' + (宝可梦制卡态.入口 === 'pokemon') + '" data-pkm-entry="pokemon">宝可梦开局</button></div>';
  if (宝可梦制卡态.入口 === 'story') {
    h += '<form data-story-card-form aria-label="从故事制卡">' +
      '<label for="story-card-story">文章原文</label>' +
      '<textarea id="story-card-story" name="story" rows="8" required maxlength="60000" placeholder="粘贴文章（最长 60000 字）"></textarea>' +
      '<div class="maker-story-options"><label for="story-card-mode">玩法</label>' +
      '<select id="story-card-mode" name="mode" required>' +
      '<option value="auto">请AI推荐</option>' +
      '<option value="normal">普通</option>' +
      '<option value="galgame">AI Galgame</option>' +
      '<option value="pokemon">宝可梦</option>' +
      '<option value="cultivation">修仙</option>' +
      '<option value="generic">通用战斗</option>' +
      '</select></div>' +
      '<div data-story-plan aria-live="polite"></div>' +
      '<label data-story-builtin hidden><input type="checkbox" name="useBuiltin" checked> 匹配内置场景、立绘、配乐与条件演出</label>' +
      '<label data-story-defer hidden><input type="checkbox" name="deferOptional" checked> 暂缓未匹配的可选素材，用已有素材出卡</label>' +
      '<label data-story-character-packs hidden><input type="checkbox" name="useCharacterPacks"> 导出前由我挑选人物素材包</label>' +
      '<label data-story-design hidden><input type="checkbox" name="designBattle"> 允许 AI 根据原文交战事实和已登记规则补充首战与人物战斗档</label>' +
      '<label data-story-craft-design hidden><input type="checkbox" name="designCraft"> 按本作规则为原文缺失的制作参数拟案（保留原文明确数值）</label>' +
      '<label data-story-route-design hidden><input type="checkbox" name="designRoutes"> 可拟补原文留空的地点通路（单列作者授权来源）</label>' +
      '<div data-story-roster hidden></div>' +
      '<label data-story-advancement hidden>已有作者破境补充（JSON，可选） <input type="file" name="authorAdvancement" accept=".json,application/json"></label>' +
      '<fieldset data-story-first-battle hidden disabled><legend>首战角色（选填）</legend>' +
      '<label>玩家 <input type="text" name="firstBattlePlayer" maxlength="40" placeholder="本作人物姓名"></label>' +
      '<label>对手 <input type="text" name="firstBattleOpponent" maxlength="245" placeholder="本作人物或生物姓名，多位用顿号分开"></label>' +
      '</fieldset>' +
      '<fieldset data-story-npc-fallback hidden disabled><legend>人物档缺项时的候补模型（可选）</legend>' +
      '<label>ElecKoi Provider ID <input type="text" name="npcFallbackProvider"></label>' +
      '<label>已登记模型名 <input type="text" name="npcFallbackModel"></label></fieldset>' +
      '<label data-story-character-tags hidden><input type="checkbox" name="useCharacterTags" disabled> 沿用当前作品的人物标签库</label>' +
      '<button type="submit" class="run-btn">开始制卡</button>' +
      '</form>';
  }
  if(宝可梦制卡态.入口==='pokemon'){故事制卡卸载入口();宝可梦作者区域(el,h);return;}
  /* AI 能不能用，放在页头 —— 每次进页问一次，重绘不再问（P0） */
  AI健康进页();
  h += '<div class="aih" id="ai-health" data-ai-health="1">' +
    AI健康条HTML(AI健康.资料, AI健康选项()) + '</div>';

  /* ============================================================
     **「先挑一个状态栏」整块去掉了**（用户 2026-10-16：
       「那个先挑一个状态栏没意义，直接整个去掉」）。
     状态栏现在走「美化」那页，不在这儿插一条。
     ============================================================ */
  /* **每次进这一页先跟服务端对一次。**
     切界面 / 换工程 / 刷新之后页面是被重建的 —— 靠这一问把
     故事、草稿、错接回来（任务本来就在服务端跑着）。一次就够。 */
  if (!MAKE.同步过) {
    MAKE.同步过 = true;
    setTimeout(function () { 一键制卡同步() }, 0);
  }

  /* ============================================================
     **写成了 —— 留在页面上说清楚。**
     ------------------------------------------------------------
     用户报的：「点做成一张卡，会突然弹跳，回复到空白。」
     写完就退回空输入框，作者不知道成没成、写到哪去了。
     这一页就是替他说清楚，并且给下一步。
     ============================================================ */
  /* 写好了、而且**没有草稿**（比如刚清过）—— 才用整页说这件事 */
  if (MAKE.写好了 && !MAKE.草稿) {
    var w = MAKE.写好了;
    h += '<div class="vsec maker-draft-state" data-make-ui-state="saved" role="status"><div class="vsec-h">已写入工程</div>';
    h += '<div class="pnote" style="font-size:var(--fs-mid)">' + esc(w.话 || '') + '</div>';
    h += '<div class="vdet-list" style="margin-top:8px">';
    h += '<div class="vai-row"><b class="vai-new">' + esc(w.名 || '') + '</b>' +
      '<span class="vdet-src">' + (w.是新 ? '新工程' : '当前工程') + '</span></div>';
    h += '<div class="vai-row"><b class="vai-new">' + w.条数 + ' 条设定</b>' +
      '<span class="vdet-src">' + w.变量 + ' 个变量 · ' + w.开场 + ' 段开场</span></div>';
    h += '</div>';
    if (w.是新) h += '<div class="pnote" style="margin-top:8px">你现在开着的这张卡<b>一个字节都没动</b>。</div>';
    h += '</div>';
    h += '<div class="vdet-head" style="margin-top:10px">' +
      '<button class="run-btn" data-make-goto="' + esc(w.名 || '') + '"' + (w.是新 ? '' : ' disabled') + '>' +
      (w.是新 ? '切过去看' : '已经加进来了') + '</button>' +
      '<button class="run-btn ghost" data-make-again="1">再做一张</button>' +
      '</div>';
    h += '<div class="pnote" style="margin-top:8px">「切过去看」是<b>在这个标签页里</b>换过去 —— 不另开浏览器。</div>';
    故事制卡渲染完成(el, h);
    return;
  }

  /* ============================================================
     **出错时不许落回空白输入框。**
     ------------------------------------------------------------
     下面这条分支原来只判「没草稿 && 没在问」—— 而请求失败时正好是
     草稿=null、在问=false，于是**先**命中它、直接 return，
     真正管出错的那一段（在它后面）永远轮不到。

     作者看到的就是：点「做成一张卡」→ 转两秒 → 页面自己退回空白，
     一个字的提示都没有（用户原话：「过了两三秒，就自动回退，什么反应都没有」）。
     真正的错（中继要 x-opencode-session，缺了 400）就是这么被吞掉的。

     现在把「有错」也排除掉，让错误那一段真的能显示出来。
     ============================================================ */
  /* ---- 没生成过的时候：就一个输入框 ---- */
  if (!MAKE.草稿 && !MAKE.在问 && !MAKE.错) {
    if (MAKE.信息) h += '<div class="vsec"><b class="ok-line">' + esc(MAKE.信息) + '</b></div>';
    h += '<div class="vsec">';
    h += '<div class="vsec-h"><label for="mk-draft-source">生成草稿</label><span>生成后可逐条检查再写入工程</span></div>';
    h += '<textarea id="mk-draft-source" class="mksrc" data-make-src="1" spellcheck="false"' +
      ' placeholder="把故事粘在这里……">' + esc(MAKE.故事) + '</textarea>';
    /* 密度设置：1 万字以上才出现；短故事这里只有一句「短故事不启用限制」。 */
    h += '<div id="mk-density">' + 密度设置内容HTML() + '</div>';
    h += '<div class="vdet-head" style="margin-top:10px">' +
      '<span class="vdet-n" id="mk-count">' + 一键制卡字数() + ' 字</span>' +
      '<span style="margin-left:auto"></span>' +
    '<label style="display:none"><input type="checkbox" data-make-galgame="1"' + (是GAL卡() ? ' checked' : '') + '></label>' +
      (typeof galgame开关HTML === 'function' ? galgame开关HTML('make') : '') +
    
      '<button class="run-btn" data-make-go="1">生成草稿</button>' +
      '<button class="run-btn ghost" data-make-clear="1">清空</button>' +
      '</div>';
    h += '<div class="pnote" style="margin-top:8px">' +
      '走 <b>ElecKoi 自带的那套 DSH</b> —— 不用另配 key。' +
      '<br>它会照着这张工具自己的说明书做：<b>默认一切照旧</b>，只挖变量、只做该做的分支，' +
      '动态条目<b>有个甜区</b>（小卡 1~2 条、中卡 2~4 条、大卡 3~6 条），' +
      '<b>每轮必读的最多 3 条</b>（多了会把上下文吃光）。' +
      '<br>做完<b>只给你看，不写盘</b> —— 你点头了才写。' +
      '</div>';
    h += '</div>';
    故事制卡渲染完成(el, h);
    return;
  }

  /* ---- 正在问 ---- */
  if (MAKE.在问) {
    /* 分批生成时服务端会报「第 2/4 批：事件」—— 放在转圈面板下面，一眼能看出卡在哪一批。 */
    var 分批话 = MAKE.补类型中
      ? ('只补' + MAKE.补类型中 + '，已定的条目一个字不动 —— 别关页面。')
      : ((MAKE.进度 && MAKE.分批 && MAKE.分批.批数)
        ? (MAKE.分批.大纲
          ? ('两阶段生成：先抽故事大纲（第 0 批，一段一次小调用），再分板块写（人物 / 地点·组织 / 概念 / 事件 / 变量，共 ' + MAKE.分批.批数 + ' 批）—— 别关页面。')
          : MAKE.分批.补缺
          ? ('一次生成缺了部分内容（事件 / 概念 / 变量 / 开场白），正在分批补齐（共 ' + MAKE.分批.批数 + ' 批）—— 别关页面。')
          : ('分板块生成（人物 / 地点·组织 / 概念 / 事件 / 变量，共 ' + MAKE.分批.批数 + ' 批），每批做完自动合并 —— 别关页面。'))
        : ('在读你这段故事（' + 一键制卡字数() + ' 字）。一般十几秒到一分钟 —— 别关页面。'));
    h += '<div class="vsec maker-draft-state" data-make-ui-state="running" role="status">' + AI忙面板('AI 正在生成草稿', 分批话)
      + (MAKE.进度 ? '<div class="pnote" data-make-progress="1" style="margin-top:8px">' +
        '进度：<b>' + esc(MAKE.进度) + '</b>' + 剩余时间话() + '</div>' : '') + 大纲提示HTML() + 目标条数提示HTML() + '</div>';
    /* **跑到第几批了** —— 每批一行、状态徽标、本批目标范围 / 已有条数；跑的时候可以点「停一下」。 */
    h += 批次清单HTML(true);
    h += 削峰提示HTML();
    /* **把你那段故事留在屏幕上。**
       原来这里只画一个转圈面板 —— 作者刚粘的故事从眼前消失，
       看着像「被清空了」（用户报的就是这个）。只读展示，不给他改，
       免得一边等一边改、结果和改的内容对不上。 */
    if (MAKE.故事) {
      h += '<div class="vsec"><div class="vsec-h">你给的故事' +
        '<span>正在读它 —— 这一份只是给你看着，改的话等它跑完</span></div>' +
        '<div class="mkpre"><div>' + esc(String(MAKE.故事).slice(0, 1500)) +
        (String(MAKE.故事).length > 1500 ? '…' : '') + '</div></div></div>';
    }
    故事制卡渲染完成(el, h);
    return;
  }

  /* ---- 出错了 ---- */
  if (MAKE.错) {
    h += '<div class="vsec maker-draft-state" data-make-ui-state="error"><div class="vdet-err" role="alert">' + esc(MAKE.错) + '</div>';
    if (!MAKE.草稿) {
      /* 故事还在（MAKE.故事 没清）—— 所以能直接再试一次，不用重粘。
         已经有草稿的那种错（分批中途失败）不给「再试一次」：那会从头重生成，把已做的丢掉。 */
      h += '<div class="vdet-head" style="margin-top:10px">' +
        '<button class="run-btn" data-make-go="1">再试一次</button>' +
        '<button class="run-btn ghost" data-make-back="1">回去改改故事</button></div>';
    } else {
      h += '<div class="pnote" style="margin-top:8px">下面是失败前已经生成的那部分 —— 已经留着，可以直接写下来（写卡写全部条目）。</div>';
    }
    h += '</div>';
    /* **中断之后最要紧的一块在这里**：已完成 N 批、还剩哪几批、勾完点「开始/继续」。
       没有草稿也要画 —— 否则作者只看到一个错误，不知道成果还在。 */
    h += 批次清单HTML(false);
    /* 有部分草稿就往下画（别把作者已经做出来的东西藏起来） */
    if (!MAKE.草稿) { 故事制卡渲染完成(el, h); return; }
  }

  /* ---- 草稿 ---- */
  var 有草稿待写 = !MAKE.写好了 || 制卡待增量().变了;
  h += '<div class="vsec maker-draft-state" data-make-ui-state="' + (有草稿待写 ? 'draft' : 'saved') + '" role="status"><b>' +
    (有草稿待写 ? '草稿待写入' : '已写入工程') + '</b></div>';
  /* 写完之后的提示 —— **只当一条横幅**（草稿留着，所以不占整页） */
  if (MAKE.写好了) {
    h += '<div class="vsec"><b class="ok-line">' + esc(MAKE.写好了.话 || '') + '</b>' +
      '<div class="pnote" style="margin-top:6px">' + MAKE.写好了.条数 + ' 条 · ' +
      (MAKE.写好了.是新 ? '新建的工程' : '加到当前工程了') +
      '　—— 下面的词条和上面的故事都留着，想重来就点⛶「清空」。</div></div>';
  }
  /* 阶段 0：大纲抽成了报名单规模；全失败报回退原因 —— 跑完也留着，别让作者只看到半张卡 */
  var 纲条 = 大纲提示HTML();
  if (纲条) h += '<div class="vsec" style="padding:8px 10px">' + 纲条 + '</div>';
  /* ---- 目标条数 / 超目标提醒 / 每批削峰：草稿页一直留着（断点续跑后也看得到） ---- */
  h += 目标条数提示HTML();
  /* 草稿页也留着密度设置：改完点「重做勾选的」就按新密度重算。 */
  h += 密度设置内容HTML();
  h += 目标超限提醒HTML();
  h += 削峰提示HTML();
  /* ---- 这次按什么跑的（徽标）+ 对不上就红条 ---- */
  h += '<div class="vsec" style="padding:8px 10px">';
  h += '<span class="' + galgame徽标类() + '" data-make-galgame-badge="1">' + esc(galgame徽标话()) + '</span>';
  h += '<span class="vdet-src">发给服务端的勾选：' + (制卡用哪档() ? 'true' : 'false') +
    (MAKE.galgame来源 ? '（' + esc(MAKE.galgame来源) + '）' : '') +
    (MAKE.服务端galgame === null || MAKE.服务端galgame === undefined ? '　服务端还没回话' : '　服务端记的：' + (MAKE.服务端galgame ? 'true' : 'false')) + '</span>';
  h += '</div>';
  if (galgame对不上()) {
    h += '<div class="mk-redbar" data-make-galgame-mismatch="1"><b>这次没按 galgame 跑</b> —— ' +
      '你勾的是 ' + (MAKE.这次galgame ? 'galgame' : '普通卡') + '，服务端记的是 ' + (MAKE.服务端galgame ? 'galgame' : '普通卡') +
      '，所以产出的是普通卡格式（' + (typeof 人物词条规范 !== 'undefined' ? (typeof 提示词片段 !== 'undefined' ? 提示词片段.格式规定('普通卡').split(String.fromCharCode(10))[1] : '人物词条按统一格式') : '人物词条按统一格式') + '；没有好感度_/心墙_）。' +
      '<button class="run-btn" data-make-galgame-redo="1">按 galgame 重做</button></div>';
  }
  /* ---- 格式体检条（服务端逐条查过：缺块 / 字数 / 时间标记 / 序号） ---- */
  var 检 = 检查条();
  h += '<div class="mk-health" data-make-health="1"><b>格式检查：' +
    (检 ? (Number(检.红) + ' 红 ' + Number(检.黄) + ' 黄') : '还没查') + '</b>';
  if (检) {
    h += '<span class="vdet-src">逐条对《词条内部清单》</span>';
    if (Number(检.红) > 0) h += '<span class="vdet-err">红 ' + Number(检.红) + ' 条 —— 写进卡之前会再问你一次</span>';
    else if (Number(检.黄) > 0) h += '<span class="vdet-src">黄的只是建议（字数偏少之类），不拦</span>';
    else h += '<span class="vdet-src">逐条都合格</span>';
  }
  h += '</div>';

  /* 长卡 / 常驻过多：服务端算好的，画出来提醒 —— **不拦作者继续** */
  h += 长卡提示HTML();
  /* 有跳过的批 / 失败又没重跑的批：跑完之后也留着这个入口，作者随时能补跑。
     有削峰的批也要把清单留出来，让作者看到「本批削掉 N 条」。 */
  if (!MAKE.错 && MAKE.批次计划 &&
      (批次摘要().剩余 || MAKE.批次计划.some(function (b) { return Number(b && b.削掉) > 0 }))) {
    h += 批次清单HTML(false);
  }

  var d = MAKE.草稿;
  var 勾了 = (d.条目 || []).filter(function (e) { return MAKE.勾[e.临时号] }).length;
  h += '<div class="vdet-head">' +
    '<span class="vdet-n">' + esc(MAKE.信息 || '') + '</span>' +
    '<span style="margin-left:auto"></span>' +
    '<button class="run-btn ghost" data-make-back="1">换个故事重来</button>' +
    '</div>';

  /* **削掉的那些必须说出来。** 不然作者对着自己没写过的东西会懵，
     也永远不知道模型本来想塞 8 条必读。 */
  if (MAKE.被削.length) {
    h += '<div class="vdet-warn"><b>它写超了，下面这些替你削掉了：</b><br>' +
      MAKE.被削.map(function (x) { return esc(x) }).join('<br>') +
      '<br><span style="opacity:.8">削掉不等于删掉 —— 正文都还在，只是出场档位和类型改了。</span></div>';
  }

  /* 卡名 / 简介 —— 可以改 */
  h += '<div class="vsec">';
  h += '<div class="vsec-h">这张卡<span>卡名和简介现在就能改</span></div>';
  h += '<div class="mkrow"><label>卡名</label>' +
    '<input class="mkinput" data-make-name="1" value="' + esc(d.卡名 || '') + '"></div>';
  h += '<div class="mkrow"><label>一句话</label>' +
    '<input class="mkinput" data-make-note="1" value="' + esc(d.一句话简介 || '') + '"></div>';
  h += '</div>';

  /* 条目 */
  var 条目总数 = (d.条目 || []).length;
  var 全勾 = 条目总数 > 0 && 勾了 === 条目总数;
  h += '<div class="vsec"><div class="vsec-h">设定（' + 条目总数 + ' 条）' +
    '<span><label><input type="checkbox" data-make-pick-header="1"' + (全勾 ? ' checked' : '') + '> 全选重做</label>　☑ 勾选 = 要重做这一条　☐ 不勾 = 保留原样（默认不勾） —— 已勾 <b data-make-checked="1">' + 勾了 + '</b> 条</span></div>';
    /* **概念/世界观缺失提醒**（用户 2026-10-18：普通卡生成出来一条概念都没有） */
    var 概念数 = (d.条目 || []).filter(function (e) { return e && e.板块 === 'concept' }).length;
    if (!概念数 && (d.条目 || []).length) {
      h += '<div class="mk-redbar" data-make-noconcept="1"><b>这张卡一条「概念」都没有</b> —— 世界观、规则、地点、组织、历史全缺；故事只有情节没有世界，之后 AI 也读不到任何世界设定。' +
        '<button class="run-btn" data-make-fixconcept="1" title="让 AI 补 3 条概念（世界观/规则/地点/组织），已定的条目一个字不动">＋ 补概念 / 世界观</button></div>';
    }
    /* **变量 / 开场白 / EJS 缺失提醒**（用户 2026-10-18） */
    var 变量数 = (d.变量 || []).length;
    var 开场数 = (d.开场白 || []).length;
    var EJS数 = (d.条目 || []).filter(function (e) { return e && e.内容类型 === 'ejs' }).length;
    var 缺三 = [];
    if (!变量数) 缺三.push('变量');
    if (!开场数) 缺三.push('开场白');
    if (!EJS数) 缺三.push('EJS');
    if ((d.条目 || []).length && 缺三.length) {
      h += '<div class="mk-redbar" data-make-missing="1"><b>这张卡还缺：' + 缺三.join('、') + '</b> —— ' +
        '写之前建议先补。每次只补这一样：拿「已定词条 + 整篇故事」重新生成，已有条目一个字不动。' +
        (!变量数 ? '<button class="run-btn mk-fill" data-make-filltype="变量">＋ 补变量</button>' : '') +
        (!开场数 ? '<button class="run-btn mk-fill" data-make-filltype="开场白">＋ 补开场白</button>' : '') +
        (!EJS数 ? '<button class="run-btn mk-fill" data-make-filltype="EJS">＋ 补 EJS' + (变量数 ? '' : '（连同变量）') + '</button>' : '') +
        '</div>';
    }
    h += '<button class="run-btn" data-make-redo="1"' +
      (MAKE.在问 || !勾了 ? ' disabled' : '') +
      ' title="' + (勾了 ? '只重做勾选的条目（一份请求、只重写这几条）：其它条目一个字都不动。可以反复点。' : '先勾选要重做的条目（默认不勾选）') + '">' +
      (MAKE.在问 ? '重做中…' : ('♻ 重做勾选的（<span data-make-redocount="1">' + 勾了 + '</span> 条）')) + '</button>';
  h += 增量面板HTML();
  if (!(d.条目 || []).length) h += '<div class="pnote">一条都没生成 —— 这段故事可能太短，或者全是对话没设定。</div>';
  h += '<div class="vdet-list">';
  (d.条目 || []).forEach(function (e) {
    var 勾 = !!MAKE.勾[e.临时号];
    h += '<label class="vdet-row">';
    h += '<input type="checkbox" data-make-pick="' + esc(e.临时号) + '"' + (勾 ? ' checked' : '') + '>';
    h += '<b class="vdet-name">' + esc(e.标题) + '</b>';
    h += '<span class="vdet-n2">' + esc(e.临时号) + '</span>';
    h += '<span class="vdet-src">' + esc(e.板块 + '/' + e.子板块) + '</span>';
    if (e.内容类型 === 'ejs') h += '<b class="vdet-tag ok">分支 EJS</b>';
    if (e.出场 === 'always') h += '<b class="vdet-tag">每轮必读</b>';
    if (e.为什么) h += '<span class="vai-why">' + esc(e.为什么) + '</span>';
    /* 逐条格式徽标（缺块 / 字数不足）+ 只重做这一条 */
    var 检这条 = 条目检查(e);
    if (检这条 && 检这条.级别 !== '绿') h += '<b class="mk-bad ' + (检这条.级别 === '红' ? 'r' : 'y') + '" data-make-badge="' + esc(e.临时号) + '">' + esc(条目徽标话(检这条)) + '</b>';
    h += '<button type="button" class="run-btn ghost mk-redo1" data-make-redoone="' + esc(e.临时号) + '" title="只重做这一条：只勾它、发一份「定向重做」请求，其它条目一个字都不动；完成后恢复全不勾">重做这一条</button>';
    h += '</label>';
  });
  h += '</div></div>';

  /* 变量 */
  h += '<div class="vsec"><div class="vsec-h">变量（' + (d.变量 || []).length + ' 个）' +
    '<span>整批写进去 —— 写完之后在「变量」那页能一条条改</span></div>';
  if (!(d.变量 || []).length) h += '<div class="pnote">没挖到变量 —— 这段故事里没有反复变的东西，那就老实当纯设定卡。</div>';
  h += '<div class="vdet-list">';
  (d.变量 || []).forEach(function (v) {
    h += '<div class="vai-row">';
    h += '<b class="vai-new">' + esc(v.名字) + '</b>';
    h += '<span class="vdet-n2">' + esc(v.类型) + '</span>';
    h += '<span class="vai-old">' + esc(String(v.默认值)) + '</span>';
    if (v.组) h += '<span class="vdet-src">' + esc(v.组) + '</span>';
    if (v.读法 === 'required') h += '<b class="vdet-tag">每轮必读</b>';
    if (v.说明) h += '<span class="vai-why">' + esc(v.说明) + '</span>';
    h += '</div>';
  });
  h += '</div></div>';

  /* 开场白 */
  h += '<div class="vsec"><div class="vsec-h">开场白（' + (d.开场白 || []).length + ' 段）</div>';
  if (!(d.开场白 || []).length) h += '<div class="pnote">没生成开场白 —— 写完之后自己去「开场白」那页补一段。</div>';
  (d.开场白 || []).forEach(function (o) {
    h += '<div class="mkpre"><b>' + esc(o.标题) + '</b><div>' + esc(String(o.正文).slice(0, 600)) +
      (String(o.正文).length > 600 ? '…' : '') + '</div></div>';
  });
  h += '</div>';

  /* 写去哪 + 落盘 */
  h += '<div class="vsec maker-draft-write"><div class="vsec-h">写入工程</div>';
  if (MAKE.写好了) {
    /* ============================================================
       **已经写进卡里了 —— 但草稿后来还可能补 / 改。**
       ------------------------------------------------------------
       用户报的：写成功之后这里只给「清空这页」，后来补的 EJS / 条目
       就再也写不进卡了。现在按「已写指纹」比一遍：
         · 没变化      → 只显示「已写入」+ 清空
         · 有新增/修改 → 「写入新增/变更（N 条）」+「重新全部写入」+ 清空
       ============================================================ */
    var 已写差 = 制卡待增量();
    h += '<div class="mkpre" data-make-written="1"><b>已写入</b>：' + (MAKE.写好了.条数 || 0) + ' 条设定 · ' + (MAKE.写好了.变量 || 0) + ' 个变量 · ' + (MAKE.写好了.开场 || 0) + ' 段开场' +
      (MAKE.写好了.是新 ? '（新工程）' : '（当前工程）') + '。下面的草稿只是给你回看；' +
      (已写差.变了
        ? '后来补 / 改的那些，点「写入新增/变更」补进卡里 —— <b>只写变的那几条，卡里其它词条一个字不动</b>。'
        : '草稿和写进卡里的一样，<b>没有新增 / 变更</b>。') + '</div>';
    if (已写差.变了) {
      h += '<div class="pnote" data-make-changed="1" style="margin-top:6px">草稿跟已写入的不一样：' +
        '条目 <b>' + 已写差.条目 + '</b> 条' +
        (已写差.变量 ? ' · 变量 ' + 已写差.变量 + ' 个' : '') +
        (已写差.开场白 ? ' · 开场白 ' + 已写差.开场白 + ' 段' : '') +
        (已写差.删了 ? '（另有 ' + 已写差.删了 + ' 条在草稿里删掉了 —— 增量写入不会删卡里的）' : '') +
        (MAKE.写好了.是新 ? '　<b>注意：这张卡写在新工程里，增量只写当前开着的这个工程。</b>' : '') +
        '。走增量就只动这些。</div>';
      h += '<div class="vdet-head" style="margin-top:10px">' +
        '<button class="run-btn" data-make-writeadd="1"' + (MAKE.忙 ? ' disabled' : '') +
        ' title="只写草稿里新增 / 修改过的那几条：按标题合并，已经有的更新、没有的新增，一条也不删">' +
        (MAKE.忙 ? '正在写……' : ('写入新增/变更（' + 已写差.条目 + ' 条）')) + '</button>' +
        '<button class="run-btn ghost" data-make-rewrite="1"' + (MAKE.忙 ? ' disabled' : '') +
        ' title="老行为：整份草稿再写一遍（撞名的会加「（新）」后缀，卡里会多一份）">重新全部写入</button>' +
        '<button class="run-btn ghost" data-make-wipe="1">清空这页（故事/草稿一起清）</button>' +
        '</div>';
    } else {
      h += '<div class="vdet-head" style="margin-top:10px">' +
        '<button class="run-btn ghost" data-make-wipe="1">清空这页（故事/草稿一起清）</button>' +
        '</div>';
    }
  } else {
  h += '<label class="mkrow"><input type="radio" name="mk-where" data-make-where="新工程"' +
    (MAKE.到哪 === '新工程' ? ' checked' : '') + '> <b>新建一个工程</b>' +
    '<span>你现在开着的这张卡一个字节都不会动 —— 推荐</span></label>';
  h += '<label class="mkrow"><input type="radio" name="mk-where" data-make-where="当前工程"' +
    (MAKE.到哪 === '当前工程' ? ' checked' : '') + '> <b>加到当前工程里</b>' +
    '<span>动手之前会<b>整份备份</b>（和「清空」同一个机制），要退就点「还原」</span></label>';
  h += '<div class="vdet-head" style="margin-top:10px">' +
    '<button class="run-btn" data-make-write="1"' + (MAKE.忙 ? ' disabled' : '') + '>' +
    (MAKE.忙 ? '正在写入…' : '确认写入') + '</button>' +
    '<button class="run-btn ghost" data-make-drop="1">不要了</button>' +
    '<button class="run-btn ghost" data-make-wipe="1" title="清掉这一页：故事、词条、错误全清（服务端那份也一起清）">清空</button>' +
    '</div>';
  h += '<div class="pnote" style="margin-top:8px">写完还会留一份<b>制作记录</b>' +
    '（哪条是我猜的、为什么这么做）—— 在「制作记录」那页能看，照着改就行。</div>';
  }
  h += '</div>';

  故事制卡渲染完成(el, h);
  一键制卡刷新表头勾选();
}


/* ============================================================
   **重做勾选的 = 定向重做**（用户 2026-10-18 最新口径：☑ 勾选 = 要重做）
   ------------------------------------------------------------
   只发一份请求：POST /api/ai/make-card-redo { 标题们: [...] }。
   服务端拿草稿 + 故事，**只让 AI 重写这几条**，回来按标题替换；
   不再把整段故事重发、也不再触发整轮分批（那正是「全部重做」的来源）。

   合并这里再做一遍（服务端已经合过）：按标题只替换目标条目：
     · 临时号沿用旧的 → 勾选状态 / 页面位置都不跳；
     · 其它条目**一个对象都不换**（不重排、不刷新、不覆盖）；
     · 模型多交的非目标条目一律不并进来。
   完成提示固定是「重做 N 条，其它未动」。
   可以反复点 —— 每点一次算一轮。
   ============================================================ */
function 一键制卡清空勾选() {
  var 条们 = (MAKE.草稿 && MAKE.草稿.条目) || [];
  MAKE.勾 = MAKE.勾 || {};
  for (var i = 0; i < 条们.length; i++) MAKE.勾[条们[i].临时号] = false;
}
function 重做失败(错) {
  var 中 = MAKE.重做中 || {};
  MAKE.重做中 = null;
  MAKE.在问 = false; AI忙清计时(); 停信息计时();
  MAKE.进度 = ''; MAKE.分批 = null; MAKE.大纲 = null;
  MAKE.错 = AI错话((错 && 错.错详情) || 错, '重做失败');
  if (中.清完勾) 一键制卡清空勾选();
  renderMakeCard();
}
/* 把服务端回来的新版本并回页面：**按标题只替换目标条目**。
   服务端已经合过一次；这里再做一遍，保证「其它条目一个对象都不换」
   （临时号 / 勾选 / 顺序全按旧的来，模型多交的条目一律不并进来）。 */
function 合并重做结果(d) {
  var 中 = MAKE.重做中;
  if (!中) return;
  MAKE.重做中 = null;
  MAKE.在问 = false; AI忙清计时(); 停信息计时();
  if (!MAKE.草稿) {
    MAKE.错 = '重做跑完了，但这一页的草稿已经被清空了';
    renderMakeCard();
    return;
  }
  var 目标 = 中.名单 || [];
  var 目标表 = {};
  目标.forEach(function (t) { var k = String(t || '').trim(); if (k) 目标表[k] = true; });
  var 新条们 = (d && d.草稿 && d.草稿.条目) || [];
  var 新表 = {};
  新条们.forEach(function (e) {
    var 题 = String((e && e.标题) || '').trim();
    if (!题 || !目标表[题] || 新表[题]) return;
    新表[题] = e;
  });
  var 用 = [], 换了 = 0, 没换到 = 0;
  (MAKE.草稿.条目 || []).forEach(function (e) {
    var 题 = String((e && e.标题) || '').trim();
    if (!目标表[题]) { 用.push(e); return; }        /* 没勾的：原对象直接留着 */
    var 新 = 新表[题];
    if (!新) { 用.push(e); 没换到++; return; }      /* 没拿到新结果：旧版保住 */
    var 件 = {};
    for (var k in 新) if (Object.prototype.hasOwnProperty.call(新, k)) 件[k] = 新[k];
    件.临时号 = e.临时号;   /* 临时号不变：勾选 / 页面位置都跟着它 */
    用.push(件); 换了++;
  });
  MAKE.草稿.条目 = 用;
  MAKE.重做轮 = 中.轮;
  MAKE.草稿轮 = d.完成了 || MAKE.草稿轮;
  MAKE.检查 = d.检查 || MAKE.检查;
  MAKE.统计 = d.统计 || MAKE.统计;
  if (d.目标 && typeof d.目标 === 'object') MAKE.目标 = d.目标;
  if (typeof d.提醒 === 'string') MAKE.提醒 = d.提醒;
  var 话 = '重做 ' + 换了 + ' 条，其它未动';
  if (没换到) 话 += '（' + 没换到 + ' 条没拿到新结果，先留着）';
  MAKE.信息 = 话;
  if (中.清完勾) 一键制卡清空勾选();   /* 「重做这一条」是一次性的：做完恢复全不勾 */
  /* 合并之后的条目服务端没见过 → 拿新的这一份回去复检（校验只在服务端一份） */
  制卡复检();
  renderMakeCard();
}
function 一键制卡重做勾选的() {
  if (MAKE.在问 || !MAKE.草稿) return false;
  /* 快照一份勾选：重做跑着的时候作者再点勾选框，不能改变这一轮要重做谁。 */
  var 勾们 = {};
  var 勾表现 = MAKE.勾 || {};
  Object.keys(勾表现).forEach(function (k) { 勾们[k] = !!勾表现[k] });
  var 旧条 = MAKE.草稿.条目 || [];
  var 名单 = [], 见过 = {};
  旧条.forEach(function (e) {
    if (!勾们[e.临时号]) return;
    var 题 = String(e.标题 || '').trim();
    if (!题 || 见过[题]) return;
    见过[题] = true; 名单.push(题);
  });
  if (!名单.length) { window.alert('先勾选要重做的条目（默认不勾选）'); return false }
  var 清完勾 = MAKE.重做清勾 === true;
  MAKE.重做清勾 = false;
  MAKE.重做中 = { 勾们: 勾们, 旧条: 旧条.slice(), 轮: (MAKE.重做轮 || 0) + 1, 清完勾: 清完勾, 名单: 名单 };
  MAKE.在问 = true; AI忙开(); MAKE.错 = '';
  /* 「重做这一条」自己已经写好一句更具体的（只重做「X」这一条），别盖掉它 */
  if (!清完勾) MAKE.信息 = '只重做勾选的 ' + 名单.length + ' 条，其它条目一个字都不动…';
  render();
  /* **一份请求只重做这几条** —— 不再把整段故事发一次、也不再跑整轮分批。
     参数钉死：body 只有 { 标题们: [...] }；故事 / galgame 全在服务端 job 里。 */
  fetch('/api/ai/make-card-redo', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 标题们: 名单 })
  })
    .then(function (r) { return r.json() })
    .then(function (d) {
      if (!d || !d.ok) { 重做失败(d || { error: '重做没拿到结果' }); return }
      合并重做结果(d);
    })
    .catch(function (e) { 重做失败(e) });
  return true;
}


/* galgame 卡判定 + 勾选读取（勾选框在输入页「做成一张卡」旁边） */
function 是galgame卡() {
  return !!(typeof STORY !== 'undefined' && STORY.图 && STORY.图.模式 === 'galgame');
}
function 按galgame做() {
  var el = document.querySelector('[data-make-galgame]');
  return el ? !!el.checked : 是galgame卡();
}

/* ============================================================
   **「按 galgame 重做」：那次事故的补救按钮。**
   ------------------------------------------------------------
   记下勾选 → 清掉旧草稿（不清的话轮询不会铺开新结果）→ 从头跑一次。
   故事留着，不用重粘。
   ============================================================ */
function 一键制卡按galgame重做() {
  if (MAKE.在问) { window.alert('还在生成，等它跑完再点'); return }
  if (!MAKE.故事 || 一键制卡字数() < 200) { window.alert('故事不在了（或者太短）—— 重新粘一次再点'); return }
  MAKE.这次galgame = true;
  MAKE.galgame来源 = '按 galgame 重做（按钮）';
  MAKE.服务端galgame = null;
  MAKE.草稿 = null; MAKE.检查 = null; MAKE.检查轮 = 0;
  MAKE.被削 = []; MAKE.统计 = null; MAKE.勾 = {};
  MAKE.重做中 = null; MAKE.重做清勾 = false;
  MAKE.错 = ''; MAKE.信息 = '按 galgame 再做一遍 —— 上一次服务端记的是普通卡';
  一键制卡开始();
}
/* 只重做这一条：只勾它（其余全不勾）→ 发同一份「定向重做」请求（只重写这一条）；
   其它条目一个字都不动，完成后恢复全不勾。 */
function 一键制卡重做这一条(号) {
  if (MAKE.在问 || !MAKE.草稿) return;
  var 号串 = String(号 || '');
  var 条目们 = MAKE.草稿.条目 || [];
  var 目标 = 条目们.filter(function (e) { return String(e.临时号) === 号串 })[0];
  if (!目标) { window.alert('找不到这一条'); return }
  var 旧勾 = MAKE.勾, 旧信息 = MAKE.信息, 旧清 = MAKE.重做清勾;
  MAKE.勾 = {};
  for (var i = 0; i < 条目们.length; i++) MAKE.勾[条目们[i].临时号] = String(条目们[i].临时号) === 号串;
  MAKE.重做清勾 = true;
  MAKE.信息 = '只重做「' + 目标.标题 + '」这一条，其余 ' + (条目们.length - 1) + ' 条保留原样';
  if (!一键制卡重做勾选的()) {
    MAKE.勾 = 旧勾; MAKE.信息 = 旧信息; MAKE.重做清勾 = 旧清;
  }
}

/* ============================================================
   **增量扩充：只加新的，已定的一字不动（用户要的）**
   ------------------------------------------------------------
   用户原话：「一键制卡和 AI 生成导图这里，制作者想增加更多事件，但又不想变更整体 ——
   是否该加一个按钮，在勾选保留各个事件后，按作者填写的数据与类型，
   增加新的、合理的、格式正确的词条？」
   这一路**只加不改**：
     ① 提交前把「已定条目」（= 全部现有条目；与勾选无关）连同指纹记下来；
     ② 请求里带上它们的全文 + 「只许新增，一个字的改写都不许」；
     ③ 回来后**先逐条比 sha256**：已定条目被改了一个字节 → 红，整批不合并；
     ④ 新条目按标题去重，贴上作者挑的类型；序号 / 时间标记与现有衔接（撞号直接拦）；
     ⑤ 格式仍走服务端那一份 查制卡格式()（制卡复检 /api/ai/make-card-check），
        有红就**撤销这次合并** —— 判据只有那一份，这里不另写。
   ============================================================ */
var 增量类型们 = ['里程碑', '错过型', '日常', '支线', '结局', '可重复的练级', '概念/世界观', '规则', '地点', '组织', '人物', '变量', '开场白', 'EJS'];
/* **下拉里给人看的名字**（值不变 —— 值会原样进提示词，改了就换语义）。
   「里程碑」就是主线上的关键事件；「错过型 / 可重复的练级」对应卡里的
   「可错过性 / 重复性 + 次数_」两个字段，所以不叫「主线 / 关键事件」这种笼统词。 */
var 增量类型显示 = {
  '里程碑': '主线关键事件（里程碑）',
  '错过型': '可错过事件（过期不候）',
  '日常': '日常事件（生活场景）',
  '支线': '支线事件',
  '结局': '结局事件（条件式，不写死）',
  '可重复的练级': '可重复事件（练级 / 刷次数）',
  '概念/世界观': '概念 / 世界观',
  '规则': '世界规则',
  '地点': '地点',
  '组织': '组织',
  '人物': '人物',
  '变量': '变量（只补变量，不碰条目）',
  '开场白': '开场白（只补开场白）',
  'EJS': 'EJS + 变量（结合已有词条和整篇故事）'
};
/* ---------- sha256（纯 JS 一份） ----------
   浏览器里没有现成的摘要；Node 的 crypto 在页面里又用不了。
   「已定条目一个字节都不许变」这条保证就压在这上面，所以自带一份、并用已知向量钉住。 */
function 右转(x, n) { return (x >>> n) | (x << (32 - n)) }
function 串转utf8(s) {
  var 出 = [], i, c;
  s = String(s == null ? '' : s);
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c < 0x80) 出.push(c);
    else if (c < 0x800) { 出.push(0xc0 | (c >> 6), 0x80 | (c & 63)) }
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) {
      var cp = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(i + 1) - 0xdc00);
      出.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      i++;
    } else { 出.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)) }
  }
  return 出;
}
var SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];
function sha256文本(文) {
  var 字节 = 串转utf8(文), 位长 = 字节.length * 8, w = new Array(64);
  var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  字节.push(0x80);
  while (字节.length % 64 !== 56) 字节.push(0);
  var 高 = Math.floor(位长 / 4294967296), 低 = 位长 >>> 0;
  字节.push((高 >>> 24) & 255, (高 >>> 16) & 255, (高 >>> 8) & 255, 高 & 255,
    (低 >>> 24) & 255, (低 >>> 16) & 255, (低 >>> 8) & 255, 低 & 255);
  for (var i = 0; i < 字节.length; i += 64) {
    var t;
    for (t = 0; t < 16; t++) w[t] = (字节[i + t * 4] << 24) | (字节[i + t * 4 + 1] << 16) | (字节[i + t * 4 + 2] << 8) | 字节[i + t * 4 + 3];
    for (t = 16; t < 64; t++) {
      var s0 = 右转(w[t - 15], 7) ^ 右转(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      var s1 = 右转(w[t - 2], 17) ^ 右转(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (t = 0; t < 64; t++) {
      var S1 = 右转(e, 6) ^ 右转(e, 11) ^ 右转(e, 25);
      var ch = (e & f) ^ ((~e) & g);
      var t1 = (h + S1 + ch + SHA_K[t] + w[t]) | 0;
      var S0 = 右转(a, 2) ^ 右转(a, 13) ^ 右转(a, 22);
      var maj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8) }).join('');
}
/* 一条条目的指纹：只认「内容」那几个字段 —— 临时号/勾选不算内容 */
function 条目指纹(e) {
  return sha256文本(JSON.stringify({
    标题: String((e && e.标题) || ''), 板块: String((e && e.板块) || ''), 子板块: String((e && e.子板块) || ''),
    出场: String((e && e.出场) || ''), 内容类型: String((e && e.内容类型) || ''), 正文: String((e && e.正文) || '')
  }));
}
/* ============================================================
   **写进卡里那一刻的指纹**（2026-10-18：已写入后还能增量写入）
   ------------------------------------------------------------
   用户报的：点「写下来」成功后页面只给「清空这页」；
   之后补的 EJS / 条目（草稿新增或修改）就再也写不进卡了。

   写成功时把这份草稿的指纹记下来（MAKE.已写指纹），之后逐条比：
     · 标题在已写指纹里、指纹也一样 → 这一条没变
     · 标题不在 / 指纹不一样       → 这一条是新增或修改
   变量 / 开场白各记一份（按名字 / 标题）。

   指纹只认会写进卡的内容：临时号、勾选都不算。
   ============================================================ */
function 写卡条目指纹(e) {
  return sha256文本(JSON.stringify({
    标题: String((e && e.标题) || '').trim(),
    板块: String((e && e.板块) || ''), 子板块: String((e && e.子板块) || ''),
    重要度: (e && e.重要度 == null) ? '' : String(e.重要度),
    别名: (e && e.别名) || [],
    摘要: String((e && e.摘要) || ''),
    出场: String((e && e.出场) || ''),
    内容类型: String((e && e.内容类型) || ''),
    EJS角色: String((e && e.EJS角色) || ''),
    关键词: (e && e.关键词) || [],
    读它: String((e && (e.什么时候该读它 || e.selection_hint)) || ''),
    正文: String((e && e.正文) || '')
  }));
}
function 写卡变量指纹(v) {
  return sha256文本(JSON.stringify({
    名字: String((v && v.名字) || ''), 组: String((v && v.组) || ''),
    类型: String((v && v.类型) || ''),
    默认值: String((v && v.默认值 == null) ? '' : v.默认值),
    说明: String((v && v.说明) || ''),
    什么时候改: String((v && v.什么时候改) || ''),
    读法: String((v && v.读法) || '')
  }));
}
function 写卡开场指纹(o) {
  return sha256文本(JSON.stringify({
    标题: String((o && o.标题) || ''), 正文: String((o && o.正文) || '')
  }));
}
function 制卡写卡指纹(草稿) {
  var d = 草稿 || {};
  var 出 = { 条目: {}, 变量: {}, 开场白: {}, 总: '' };
  var 总 = [];
  (d.条目 || []).forEach(function (e) {
    var 题 = String((e && e.标题) || '').trim();
    if (!题) return;
    var 指 = 写卡条目指纹(e);
    出.条目[题] = 指;
    总.push('E:' + 题 + ':' + 指);
  });
  (d.变量 || []).forEach(function (v) {
    var 名 = String((v && v.名字) || '').trim();
    if (!名) return;
    var 指 = 写卡变量指纹(v);
    出.变量[名] = 指;
    总.push('V:' + 名 + ':' + 指);
  });
  (d.开场白 || []).forEach(function (o) {
    var 题 = String((o && o.标题) || '').trim();
    if (!题) return;
    var 指 = 写卡开场指纹(o);
    出.开场白[题] = 指;
    总.push('O:' + 题 + ':' + 指);
  });
  出.总 = 总.sort().join(String.fromCharCode(10));
  return 出;
}
/* 「已写入之后草稿又变了多少」—— 面板按它决定显不显示增量按钮、N 是几。
   条目数按题目算（新增 + 正文/字段变化的）；变量/开场白各算一份。
   删掉的（草稿里没了、卡里还在）单独记一笔 —— 增量接口不删东西。 */
function 制卡待增量() {
  var 空 = { 条目: 0, 变量: 0, 开场白: 0, 删了: 0, 变了: false };
  var 已 = MAKE.已写指纹;
  if (!已 || !MAKE.草稿) return 空;
  var 现 = 制卡写卡指纹(MAKE.草稿);
  var 条 = 0, 变 = 0, 开 = 0;
  (MAKE.草稿.条目 || []).forEach(function (e) {
    var 题 = String((e && e.标题) || '').trim();
    if (!题) return;
    if (!已.条目 || 已.条目[题] !== 写卡条目指纹(e)) 条++;
  });
  (MAKE.草稿.变量 || []).forEach(function (v) {
    var 名 = String((v && v.名字) || '').trim();
    if (!名) return;
    if (!已.变量 || 已.变量[名] !== 写卡变量指纹(v)) 变++;
  });
  (MAKE.草稿.开场白 || []).forEach(function (o) {
    var 题 = String((o && o.标题) || '').trim();
    if (!题) return;
    if (!已.开场白 || 已.开场白[题] !== 写卡开场指纹(o)) 开++;
  });
  var 删了 = 0;
  var 数删 = function (旧表, 新表) {
    Object.keys(旧表 || {}).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(新表 || {}, k)) 删了++;
    });
  };
  数删(已.条目, 现.条目);
  数删(已.变量, 现.变量);
  数删(已.开场白, 现.开场白);
  return { 条目: 条, 变量: 变, 开场白: 开, 删了: 删了, 变了: (条 + 变 + 开 + 删了) > 0 };
}

function 增量基线拿() {
  /* **已定 = 全部现有条目**（与勾选无关 —— 勾选只用来选「重做哪几条」）。 */
  var 条们 = (MAKE.草稿 && MAKE.草稿.条目) || [];
  return 条们.map(function (e) { return { 标题: String(e.标题 || '').trim(), 指纹: 条目指纹(e), 条: e } });
}
function 增量表单读() {
  var 取 = function (属) { var el = document.querySelector('[' + 属 + ']'); return el ? String(el.value || '') : '' };
  var n = Number(取('data-make-addn')) || 3;
  if (n < 1) n = 1;
  if (n > 10) n = 10;
  var 类 = 取('data-make-addtype') || 增量类型们[0];
  if (增量类型们.indexOf(类) < 0) 类 = 增量类型们[0];
  return { 条数: n, 类型: 类, 人物: 取('data-make-addwho').trim(), 章节: 取('data-make-addch').trim(), 要求: 取('data-make-addask').trim() };
}
/* 序号撞号 = 红（导图那边「序号重复」也是红）；时间标记缺了 = 黄 */
function 检查序号时间(新的, 已有) {
  var 红 = [], 黄 = [], 号表 = {}, 有事件时间 = 0;
  已有.forEach(function (e) {
    var m = /^(.)/.exec(String(e.标题 || ''));
    if (m && '①②③④⑤⑥⑦⑧⑨⑩'.indexOf(m[1]) >= 0) 号表[m[1]] = String(e.标题);
    if (String(e.板块 || '') === 'event' && /【时间[:：]/.test(String(e.正文 || ''))) 有事件时间++;
  });
  新的.forEach(function (e) {
    var 题 = String(e.标题 || '');
    var m = /^(.)/.exec(题);
    if (m && '①②③④⑤⑥⑦⑧⑨⑩'.indexOf(m[1]) >= 0 && 号表[m[1]]) 红.push('序号 ' + m[1] + ' 和已有的「' + 号表[m[1]] + '」撞了');
    if (有事件时间 && String(e.板块 || '') === 'event' && !/【时间[:：]/.test(String(e.正文 || ''))) 黄.push('「' + 题 + '」正文第一行没有【时间：…】');
  });
  return { 红: 红, 黄: 黄 };
}
function 一键制卡本份勾选状态() {
  var 条们 = (typeof MAKE !== 'undefined' && MAKE.草稿 && MAKE.草稿.条目) || [];
  var 临时号们 = [];
  var 见过 = Object.create(null);
  for (var i = 0; i < 条们.length; i++) {
    var e = 条们[i];
    if (!e) continue;
    var 号 = String(e.临时号);
    if (见过[号]) continue;
    见过[号] = true;
    临时号们.push(号);
  }
  var 勾表 = (typeof MAKE !== 'undefined' && MAKE.勾) || {};
  var 选中 = 0;
  for (var j = 0; j < 临时号们.length; j++) {
    if (勾表[临时号们[j]]) 选中++;
  }
  return { 临时号们: 临时号们, 选中: 选中, 总数: 临时号们.length };
}
function 一键制卡刷新表头勾选() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  var 状态 = 一键制卡本份勾选状态();
  var 全选 = 状态.总数 > 0 && 状态.选中 === 状态.总数;
  var 半选 = 状态.总数 > 0 && 状态.选中 > 0 && 状态.选中 < 状态.总数;
  var 头们 = document.querySelectorAll('input[data-make-pick-header]');
  for (var i = 0; i < 头们.length; i++) {
    头们[i].checked = 全选;
    头们[i].indeterminate = 半选;
  }
  var 计们 = document.querySelectorAll('[data-make-checked="1"]');
  for (var j = 0; j < 计们.length; j++) {
    计们[j].textContent = String(状态.选中);
  }
  var 勾表 = (typeof MAKE !== 'undefined' && MAKE.勾) || {};
  var 行们 = document.querySelectorAll('input[data-make-pick]');
  for (var k = 0; k < 行们.length; k++) {
    行们[k].checked = !!勾表[行们[k].getAttribute('data-make-pick')];
  }
}
function 一键制卡点表头勾选() {
  if (typeof MAKE === 'undefined') return;
  var 状态 = 一键制卡本份勾选状态();
  var 全选 = 状态.总数 > 0 && 状态.选中 === 状态.总数;
  MAKE.勾 = {};
  if (!全选) {
    for (var i = 0; i < 状态.临时号们.length; i++) {
      MAKE.勾[状态.临时号们[i]] = true;
    }
  }
  if (typeof renderMakeCard === 'function') renderMakeCard();
  else 一键制卡刷新表头勾选();
}
function 增量面板HTML() {
  if (!MAKE.草稿) return '';
  if (!MAKE.增量) MAKE.增量 = { 条数: 3, 类型: 增量类型们[0], 人物: '', 章节: '', 要求: '' };
  var 设 = MAKE.增量;
  var 条数 = (MAKE.草稿.条目 || []).length;
  var h = '<div class="vsec" data-make-addbox="1"><div class="vsec-h">＋ 再加几条（只加新的，已定的一字不动）' +
    (typeof 问 === 'function' ? 问('这一路是纯增量：把已定条目整份喂给模型，只许新增。回来先逐条比 sha256 —— 已定条目变一个字节就整批作废；新条目按标题去重、序号与时间标记跟现有衔接，格式仍走服务端那份校验（有红会撤销这次合并）。' + NL + NL + '增量要把全卡喂进去，token 比第一次贵；先加 3 条看效果，别一次加太多。') : '') +
    '<span class="vdet-src">已定：' + 条数 + ' 条（重做只影响勾选项）</span>' +
    '</div>';
  if (String(设.类型 || '').indexOf('EJS') >= 0) {
    /* EJS 做几条由变量与事件决定，不让作者填数字（用户 2026-10-18） */
    h += '<div class="mkrow"><label>要几条</label><span class="pnote">由变量与事件决定 —— AI 该做几条就做几条，不用你定</span></div>';
  } else {
  h += '<div class="mkrow"><label>要几条</label>' +
    '<input class="mkinput" type="number" min="1" max="10" style="width:70px" data-make-addn="1" value="' + Number(设.条数 || 3) + '"></div>';
  }
  var 事件型 = 增量类型们.slice(0, 6)
  var 设定型 = 增量类型们.slice(6, 11)
  var 补齐型 = 增量类型们.slice(11)
  var 选项 = function (x) {
    return '<option value="' + esc(x) + '"' + (设.类型 === x ? ' selected' : '') + '>' + esc(增量类型显示[x] || x) + '</option>'
  }
  h += '<div class="mkrow"><label>类型</label><select class="mkinput" data-make-addtype="1">' +
    '<optgroup label="事件">' + 事件型.map(选项).join('') + '</optgroup>' +
    '<optgroup label="设定">' + 设定型.map(选项).join('') + '</optgroup>' +
    '<optgroup label="补齐">' + 补齐型.map(选项).join('') + '</optgroup>' +
    '</select>' +
    (typeof 问 === 'function' ? 问('事件类：里程碑＝主线上的关键节点（一次性，要旗标）；错过型＝过期不候（写清什么条件下再也遇不到）；日常＝低风险生活场景；支线＝可选剧情；结局＝条件式收束，不写死结局；可重复的练级＝能反复刷（要次数_变量和上限）。设定类：概念/世界观、规则、地点、组织、人物。补齐类：变量＝只补变量；开场白＝只补开场白；EJS＝结合已有词条 + 整篇故事补 EJS 和它需要的变量。补齐不动已有条目。') : '') +
    '</div>';
  h += '<div class="mkrow"><label>涉及人物</label><input class="mkinput" data-make-addwho="1" placeholder="留空 = 让 AI 定" value="' + esc(设.人物 || '') + '"></div>';
  h += '<div class="mkrow"><label>落在哪</label><input class="mkinput" data-make-addch="1" placeholder="第几章 / 哪段时间，留空 = 让 AI 定" value="' + esc(设.章节 || '') + '"></div>';
  h += '<div class="mkrow"><label>额外要求</label><input class="mkinput" data-make-addask="1" placeholder="一句话（留空也行）" value="' + esc(设.要求 || '') + '"></div>';
  h += '<div class="vdet-head" style="margin-top:8px">' +
    '<button class="run-btn mk-addbig" data-make-add="1"' + (MAKE.在问 ? ' disabled' : '') + '>' + (MAKE.在问 ? '忙着…' : '＋ 再加几条') + '</button>' +
      '<button class="run-btn ghost" data-make-checkbad="1" title="只勾选带问题的条目（红/黄），其余保留原样">⚠ 仅选有问题</button>' +
    (MAKE.增量信息 ? '<span class="vdet-src">' + esc(MAKE.增量信息) + '</span>' : '') +
    '</div>';
  if (MAKE.增量红) h += '<div class="vdet-err" data-make-addred="1">' + esc(MAKE.增量红) + '</div>';
  h += '</div>';
  return h;
}
function 一键制卡再加几条() {
  if (MAKE.在问) { window.alert('还在生成，等它跑完再点'); return }
  if (!MAKE.草稿) return;
  var 表 = 增量表单读();
  /* 补齐类不走「增量条目」那条路：只补变量 / 开场白 / EJS，已有条目不动。 */
  if (表.类型 === '变量' || 表.类型 === '开场白' || 表.类型 === 'EJS') { 一键制卡补类型(表.类型); return }
  var 基线 = 增量基线拿();
  if (!基线.length) { window.alert('现在一条都没有 —— 先做一张卡再来加'); return }
  MAKE.增量 = 表;
  MAKE.增量红 = ''; MAKE.增量信息 = '';
  MAKE.增量中 = { 基线: 基线, 类型: 表.类型, 条数: 表.条数, 轮: (Number(MAKE.增量轮) || 0) + 1 };
  MAKE.在问 = true; MAKE.错 = ''; MAKE.进度 = ''; MAKE.分批 = null; MAKE.大纲 = null; AI忙开(); render();
  一键制卡盯住();
  fetch('/api/ai/make-card', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      故事: MAKE.故事, galgame: 制卡用哪档(),
      增量: 表, 已有: 基线.map(function (x) { return x.条 }), 只加不改: true
    })
  }).then(function (r) { return r.json().then(function (d) { return { 码: r.status, 数据: d } }) })
    .then(function (x) {
      var d = (x && x.数据) || {};
      if (d.ok) { 一键制卡同步(); return }
      if ((x && x.码 === 409) || /上一次还在跑/.test(String(d.error || ''))) {
        MAKE.在问 = true; 启动信息计时('上一次还在跑 —— 等它跑完'); MAKE.信息 = MAKE.信息源 + '（已等 0 秒，结果会自动接回来）'; renderMakeCard(); return;
      }
       MAKE.增量中 = null; MAKE.在问 = false; AI忙清计时(); MAKE.错 = AI错话(d.错详情 || d, '加不了'); renderMakeCard();
    })
    .catch(function () { 一键制卡同步() });
}
/* ============================================================
   **后来补：变量 / 开场白 / EJS**（2026-10-18）
   ------------------------------------------------------------
   用户：「变量、开场白、EJS 没生成，能不能后来补？」
   能 —— 后端拿「已定词条 + 整篇故事」只补这一样；这里只负责发起和接回。
   已有条目一条不改：服务端合并时按标题 / 组+名字去重。
   ============================================================ */
function 一键制卡补类型(类) {
  if (MAKE.在问) { window.alert('还在生成，等它跑完再补'); return }
  if (!MAKE.草稿 || !(MAKE.草稿.条目 || []).length) { window.alert('先做成一张卡，有草稿条目后再补'); return }
  MAKE.补类型中 = 类
  MAKE.在问 = true; MAKE.错 = ''; MAKE.进度 = '只补' + 类 + '…'; MAKE.分批 = null
  AI忙开(); renderMakeCard()
  fetch('/api/ai/make-card-fill', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 类型: 类 })
  }).then(function (r) { return r.json().then(function (d) { return { 码: r.status, 数据: d } }) })
    .then(function (x) {
      var d = (x && x.数据) || {}
      MAKE.在问 = false; MAKE.补类型中 = null; AI忙清计时()
      if (!d.ok) { MAKE.错 = AI错话(d.错详情 || d, '补' + 类 + '失败'); MAKE.进度 = ''; renderMakeCard(); return }
      MAKE.草稿 = 保住已有条目(d.草稿)
      MAKE.检查 = d.检查 || MAKE.检查
      MAKE.统计 = d.统计 || MAKE.统计
      MAKE.进度 = ''; MAKE.分批 = null
      var 新 = d.新增 || {}
      var 话 = []
      if (新.条目) 话.push(新.条目 + ' 条 EJS')
      if (新.变量) 话.push(新.变量 + ' 个变量')
      if (新.开场白) 话.push(新.开场白 + ' 段开场白')
      MAKE.信息 = '补了 ' + (话.length ? 话.join('、') : '0 条') + '（已有条目一个字没动）'
      /* 补出来的新条目**不勾**（勾 = 要重做）；已有条目的勾选状态原样不动。 */
      MAKE.勾 = MAKE.勾 || {}
      renderMakeCard()
    })
    .catch(function (e) {
      MAKE.在问 = false; MAKE.补类型中 = null; AI忙清计时()
      MAKE.错 = AI错话(e, '补' + 类 + '失败'); MAKE.进度 = ''
      renderMakeCard()
    })
}
function 合并增量(新条目们) {
  var 中 = MAKE.增量中;
  if (!中) return null;
  MAKE.增量中 = null;
  var 基线表 = {};
  (中.基线 || []).forEach(function (x) { 基线表[x.标题] = x });
  var 已有 = (MAKE.草稿 && MAKE.草稿.条目) || [];
  var 变了 = [];
  (新条目们 || []).forEach(function (x) {
    var 题 = String(x.标题 || '').trim();
    if (基线表[题] && 条目指纹(x) !== 基线表[题].指纹) 变了.push(题);
  });
  if (变了.length) {
    MAKE.增量红 = '模型改动了已定的条目（' + 变了.slice(0, 5).join('、') + '）—— 按「只加不改」，这次一条都没合并。';
    MAKE.在问 = false; AI忙清计时(); renderMakeCard();
    return { 合并: 0, 拦: '改了已定条目' };
  }
  var 见过 = {};
  已有.forEach(function (e) { 见过[String(e.标题 || '').trim()] = true });
  var 新的 = [];
  (新条目们 || []).forEach(function (x) {
    var 题 = String(x.标题 || '').trim();
    if (!题 || 见过[题]) return;
    见过[题] = true;
    x.增量类型 = 中.类型;
    x.临时号 = 'J' + 中.轮 + '-' + 新的.length;
    新的.push(x);
  });
  if (!新的.length) {
    MAKE.增量红 = '这一轮没有新条目（模型给的标题都跟已有的重了）—— 没合并。';
    MAKE.在问 = false; AI忙清计时(); renderMakeCard();
    return { 合并: 0, 拦: '没有新条目' };
  }
  var 检 = 检查序号时间(新的, 已有);
  if (检.红.length) {
    MAKE.增量红 = '新条目和现有对不上，没合并：' + 检.红.slice(0, 3).join('；');
    MAKE.在问 = false; AI忙清计时(); renderMakeCard();
    return { 合并: 0, 拦: 检.红.join('；') };
  }
  var 合并前 = JSON.parse(JSON.stringify(MAKE.草稿.条目 || []));
  /* 新条目**不勾**（勾 = 要重做）；写卡不受影响，照样写全部。 */
  新的.forEach(function (e) { MAKE.勾[e.临时号] = false });
  MAKE.草稿.条目 = 已有.concat(新的);
  MAKE.增量轮 = 中.轮;
  MAKE.信息 = '加了 ' + 新的.length + ' 条（' + 中.类型 + '）—— 已定的 ' + (中.基线 || []).length + ' 条逐条比过 sha256，一字未动';
  MAKE.增量信息 = MAKE.信息 + (检.黄.length ? ('；' + 检.黄.length + ' 条提醒') : '');
  MAKE.在问 = false; AI忙清计时();
  制卡复检().then(function (d) {
    if (该拦()) {
      if (MAKE.草稿) MAKE.草稿.条目 = 合并前;   /* 页可能已经被清掉 —— 别在这里崩 */
      新的.forEach(function (e) { delete MAKE.勾[e.临时号] });
      MAKE.增量红 = '服务端格式检查有红 —— 这次合并已经撤销（已定条目原样保留）。原因见上面的体检条。';
      MAKE.增量信息 = '';
    }
    renderMakeCard();
  });
  renderMakeCard();
  return { 合并: 新的.length, 黄: 检.黄, 新的: 新的 };
}


/* 勾选一变：只刷新「已勾 N 条」和「重做勾选的（N 条）」，**不整页重绘**
   —— 重绘会丢滚动位置和焦点，作者刚点的那个勾选框也会被换掉。 */
function 刷新制卡勾选计数() {
  if (typeof document === 'undefined' || !document.querySelector) return;
  var 条们 = (MAKE.草稿 && MAKE.草稿.条目) || [];
  var 勾了 = 0;
  for (var i = 0; i < 条们.length; i++) if (MAKE.勾[条们[i].临时号]) 勾了++;
  var 标 = document.querySelector('[data-make-checked]');
  if (标) 标.textContent = String(勾了);
  var 数 = document.querySelector('[data-make-redocount]');
  if (数) 数.textContent = String(勾了);
  var 钮 = document.querySelector('[data-make-redo]');
  if (钮) {
    钮.disabled = !!MAKE.在问 || !勾了;
    钮.title = 勾了
      ? '只重做勾选的条目（一份请求、只重写这几条）：其它条目一个字都不动。可以反复点。'
      : '先勾选要重做的条目（默认不勾选）';
  }
}

/* ============================================================
   **新按钮的点击在这里接。**
   ------------------------------------------------------------
   data-make-* 那些原来都挂在 app.js（那个文件不归这一轮改），
   所以这两颗新按钮由本文件自己挂一个委托监听 —— 只认自己这两个属性。
   ============================================================ */
if (typeof document !== 'undefined' && document.addEventListener) {
  /* 类型一换就重画：EJS 要让「要几条」消失、其它类型要让它回来（用户 2026-10-18） */
  /* 批次勾选框：只改 MAKE.批次勾 + 重画（重画会把「已勾 N 批」和按钮状态一起刷新）。
     **不能只靠 DOM** —— 一键制卡继续() 读的是 MAKE.批次勾。 */
  document.addEventListener('change', function (ev) {
    var t2 = ev && ev.target;
    if (!t2 || !t2.getAttribute) return;
    /* 条目勾选框：**必须真的写进 MAKE.勾** —— 勾 = 要重做，重做只认它（不能只看 DOM）。 */
    var 勾号 = t2.getAttribute('data-make-pick');
    if (勾号 != null) {
      MAKE.勾 = MAKE.勾 || {};
      MAKE.勾[String(勾号)] = !!t2.checked;
      刷新制卡勾选计数();
      return;
    }
    var 批号 = t2.getAttribute('data-make-batchpick');
    if (批号 != null) {
      MAKE.批次勾 = MAKE.批次勾 || {};
      MAKE.批次勾[String(批号)] = !!t2.checked;
      try { renderMakeCard() } catch (e0) {}
      return;
    }
    /* 密度设置：改了立刻记 MAKE + 落盘（.make-card-job.json），再重画把概念估算刷新 */
    var 密键 = t2.getAttribute('data-make-density');
    if (密键 != null) {
      var 密 = 制卡密度();
      var 值 = String(t2.value || '');
      if (制卡密度档.indexOf(值) >= 0 && Object.prototype.hasOwnProperty.call(密, 密键)) 密[密键] = 值;
      存密度设置();
      try { if (typeof renderMakeCard === 'function') renderMakeCard(); } catch (e0) {}
      return;
    }
    if (t2.getAttribute('data-make-addtype') == null) return;
    try {
      if (typeof MAKE === 'undefined') return;
      MAKE.增量 = MAKE.增量 || {};
      MAKE.增量.类型 = String(t2.value || '');
      if (typeof renderMakeCard === 'function') renderMakeCard();
    } catch (e0) {}
  });
  /* 故事框输入：只刷新字数与密度小卡，**不重画整页**（光标不能跳，见 app.js 那段注释）。 */
  document.addEventListener('input', function (ev) {
    var t3 = ev && ev.target;
    if (!t3 || !t3.getAttribute || t3.getAttribute('data-make-src') == null) return;
    try {
      MAKE.故事 = t3.value;
      var 数 = document.getElementById('mk-count');
      if (数) 数.textContent = 一键制卡字数() + ' 字';
      var 盒 = document.getElementById('mk-density');
      if (盒) 盒.innerHTML = 密度设置内容HTML();
    } catch (e0) {}
  });
  document.addEventListener('click', function (ev) {
    var pkm=ev.target && ev.target.closest ? ev.target.closest('[data-pkm-entry],[data-pkm-mode]') : null;
    if(pkm){
      if(宝可梦作者忙())return;
      var entry=pkm.getAttribute('data-pkm-entry'), mode=pkm.getAttribute('data-pkm-mode');
      if(entry==='story'||entry==='pokemon')宝可梦制卡态.入口=entry;
      if(mode==='新手'||mode==='冠军')宝可梦制卡态.模式=mode;
      renderMakeCard();return;
    }
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    /* 设定条目表：新表头原生 checkbox 与旧动态行 checkbox 共用 MAKE.勾。 */
    var 制卡行勾 = t.closest('input[data-make-pick]');
    if (制卡行勾 && !制卡行勾.hasAttribute('data-make-pick-header')) {
      if (typeof MAKE !== 'undefined') {
        MAKE.勾 = MAKE.勾 || {};
        var 制卡行号 = 制卡行勾.getAttribute('data-make-pick');
        if (制卡行勾.checked) MAKE.勾[制卡行号] = true;
        else delete MAKE.勾[制卡行号];
        一键制卡刷新表头勾选();
      }
    }
    var 制卡表头 = t.closest('input[data-make-pick-header]');
    if (制卡表头) {
      if (ev && ev.preventDefault) ev.preventDefault();
      一键制卡点表头勾选();
      return;
    }
    /* AI 状态条：点「AI 状态」手动重问 + 摊开明细；进本页时允许重问一次 */
    var 刷健康 = t.closest('[data-ai-health-refresh]');
    if (刷健康) { AI健康.展开 = true; AI健康问(true); return }
    if (t.closest('[data-mode="make"]') || t.closest('[data-flow="make"]')) { AI健康.已问 = false; return }
    var 批跑 = t.closest('[data-make-batch-run]');
    if (批跑) { 一键制卡继续(); return }
    var 批停 = t.closest('[data-make-batch-stop]');
    if (批停) { 一键制卡停一下(); return }
    var 重做 = t.closest('[data-make-galgame-redo]');
    if (重做) { 一键制卡按galgame重做(); return }
    var 一条 = t.closest('[data-make-redoone]');
    if (一条) { 一键制卡重做这一条(一条.getAttribute('data-make-redoone')); return }
    /* 全选 / 全不选 / 仅选有问题 —— 都是在选「重做集合」，不参与写卡。 */
    var 全选 = t.closest('[data-make-checkall]');
    if (全选) {
      var 条们 = (typeof MAKE !== 'undefined' && MAKE.草稿 && MAKE.草稿.条目) || [];
      MAKE.勾 = MAKE.勾 || {}; 条们.forEach(function (e) { MAKE.勾[e.临时号] = true });
      if (typeof renderMakeCard === 'function') renderMakeCard();
      return;
    }
    var 仅坏 = t.closest('[data-make-checkbad]');
    if (仅坏) {
      var 条们3 = (typeof MAKE !== 'undefined' && MAKE.草稿 && MAKE.草稿.条目) || [];
      MAKE.勾 = MAKE.勾 || {};
      条们3.forEach(function (e) {
        var 检 = null;
        try { if (typeof 条目检查 === 'function') 检 = 条目检查(e); } catch (e0) {}
        MAKE.勾[e.临时号] = !!(检 && 检.级别 && 检.级别 !== '绿');
      });
      if (typeof renderMakeCard === 'function') renderMakeCard();
      return;
    }
    var 全不选 = t.closest('[data-make-checknone]');
    if (全不选) {
      一键制卡清空勾选();
      if (typeof renderMakeCard === 'function') renderMakeCard();
      return;
    }
    var 加 = t.closest('[data-make-add]');
    if (加) { 一键制卡再加几条(); return }
    var 补概 = t.closest('[data-make-fixconcept]');
    if (补概) {
      if (typeof MAKE === 'undefined' || !MAKE.草稿) return;
      MAKE.增量 = Object.assign({}, MAKE.增量 || {}, { 条数: 3, 类型: '概念/世界观', 要求: '世界观/规则/地点/组织/历史各至少 1 条，互相自洽' });
      renderMakeCard();
      setTimeout(function () { try { 一键制卡再加几条() } catch (e0) {} }, 60);
      return;
    }
    var 补类 = t.closest('[data-make-filltype]');
    if (补类) {
      var 类 = 补类.getAttribute('data-make-filltype');
      if (类) 一键制卡补类型(类);
      return;
    }
  });
}


/* ===== 原样并入独立函数文件：故事任务交互.js（SHA256 76A518C68D0161B2B11838CF83A0CFFF622CD4BD866EBB8BDA56A92B3F46D201 / 20480 字节；全文仅此一份） ===== */
/* 在 renderMakeCard() 重绘后调用 故事任务挂载(el, 工程标识)；进度与下载 DOM 由 故事任务进度 负责。 */
async function 一键作者破境文件(file) {
  if (!file) return undefined;
  const author = JSON.parse(await file.text());
  if (author?.来源 !== '作者补充' || typeof author.目标境界 !== 'string' || !author.目标境界.trim()) {
    throw Error('请使用写明「来源：作者补充」和「目标境界」的正式配置。');
  }
  return author;
}

function 一键作者候补配置(provider, model) {
  const 提供方 = provider?.trim() || '', 模型 = model?.trim() || '';
  if (Boolean(提供方) !== Boolean(模型)) throw Error('请同时填写已在 ElecKoi 保存的 Provider ID 和模型名。');
  return 提供方 ? { 提供方, 模型 } : undefined;
}

function 一键人物覆盖控件(parent, 已确认) {
  const doc = parent.ownerDocument;
  const append = (to, tag, text) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    to.appendChild(node);
    return node;
  };
  const fields = append(parent, 'fieldset');
  append(fields, 'legend', '本作人物覆盖（可选）');
  const optIn = append(fields, 'label');
  const enabled = append(optIn, 'input');
  enabled.type = 'checkbox';
  optIn.append(' 确认人物覆盖目标');
  const body = append(fields, 'div');
  const counts = [['至少', '总人数下限'], ['男至少', '男性下限'], ['女至少', '女性下限']].map(([key, label]) => {
    const input = append(append(body, 'label', label + ' '), 'input');
    input.type = 'number';
    input.min = '0';
    input.step = '1';
    return [key, input];
  });
  const names = append(append(body, 'label', '确认的实名（每行姓名，可附「，男」或「，女」） '), 'textarea');
  names.rows = 3;
  names.maxLength = 26000;
  const fillLabel = append(body, 'label');
  const fill = append(fillLabel, 'input');
  fill.type = 'checkbox';
  fillLabel.append(' 允许按原文证据补齐，无需手录完整名单');
  const 同步 = () => {
    body.hidden = !enabled.checked;
    for (const [, input] of counts) input.disabled = body.hidden;
    names.disabled = fill.disabled = body.hidden;
  };
  const 还原 = value => {
    enabled.checked = !!value;
    for (const [key, input] of counts) input.value = value?.[key] || '';
    names.value = (value?.名单 || []).map(x => [x.名, x.性别].filter(Boolean).join('，')).join('\n');
    fill.checked = value?.按原文补齐 === true;
    同步();
  };
  const 读 = () => enabled.checked ? {
    ...Object.fromEntries(counts.map(([key, input]) => [key, Number(input.value)])),
    名单: names.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(x => {
      const parts = x.split(/[，,]/).map(y => y.trim());
      return { 名: parts[0], 性别: parts.slice(1).join('，') };
    }),
    按原文补齐: fill.checked
  } : undefined;
  enabled.addEventListener('change', 同步);
  还原(已确认);
  return { fields, 读, 还原 };
}

(function () {
  'use strict';

  var API = '/api/ai/one-click-card';
  var 配置表 = {
    normal: { 呈现: 'normal', 玩法: 'none', 模板: 'normal-say' },
    galgame: { 呈现: 'galgame', 玩法: 'none', 模板: 'gal-say-single' },
    pokemon:  { 呈现: 'pokemon', 玩法: 'pokemon', 模板: 'pokemon-journey-battle' },
    cultivation: { 呈现: 'normal', 玩法: 'cultivation', 模板: 'normal-say' },
    generic: { 呈现: 'normal', 玩法: 'generic', 模板: 'normal-say' }
  };
  var 会话表 = Object.create(null);
  var 活动 = null;

  function 字符串(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  function 存储读(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function 存储写(key, value) {
    try { window.localStorage.setItem(key, value); } catch (_) { /* 内存分区仍然有效 */ }
  }

  function 存储删(key) {
    try { window.localStorage.removeItem(key); } catch (_) { /* 无存储权限时忽略 */ }
  }

  function 解析存储(raw) {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  function 工程键(工程标识) {
    var 来源 = '';
    try { 来源 = window.location.origin + window.location.pathname; } catch (_) { 来源 = '同源作者工作室'; }
    return 来源 + '|' + (工程标识 === undefined || 工程标识 === null || 工程标识 === '' ? '默认工程' : 字符串(工程标识));
  }

  function 存储前缀(key) {
    return 'ElecKoi.story-task.' + encodeURIComponent(key);
  }

  function 取会话(key) {
    if (会话表[key]) return 会话表[key];
    var prefix = 存储前缀(key);
    var draft = 解析存储(存储读(prefix + '.draft'));
    var task = 解析存储(存储读(prefix + '.task'));
    if (draft && typeof draft === 'object') {
      draft = {
        story: 字符串(draft.story),
        mode: 配置表[draft.mode] || draft.mode === 'auto' ? 字符串(draft.mode) : 'auto',
        preference: 字符串(draft.preference),
        recommendation: 字符串(draft.recommendation),
        useBuiltin: draft.useBuiltin !== false,
        deferOptional: draft.deferOptional !== false,
        designBattle: draft.designBattle === true,
        designCraft: draft.designCraft === true,
        designRoutes: draft.designRoutes === true,
        roster: draft.roster,
        firstBattlePlayer: 字符串(draft.firstBattlePlayer),
        firstBattleOpponent: 字符串(draft.firstBattleOpponent),
        npcFallbackProvider: 字符串(draft.npcFallbackProvider),
        npcFallbackModel: 字符串(draft.npcFallbackModel),
        useCharacterPacks: draft.useCharacterPacks === true,
        useCharacterTags: draft.useCharacterTags === true
      };
    } else draft = null;
    var id = task && typeof task === 'object' ? 字符串(task.id) : '';
    会话表[key] = {
      key: key,
      prefix: prefix,
      draft: draft,
      recommendation: draft?.recommendation || '',
      currentId: id,
      submittedFingerprint: task && typeof task === 'object' ? 字符串(task.fingerprint) : '',
      record: null,
      request: null,
      posting: null,
      timer: null,
      epoch: 0,
      needsRecovery: true,
      localNote: '',
      localError: ''
    };
    return 会话表[key];
  }

  function 草稿指纹(draft) {
    var 资料 = [draft.story, draft.mode, draft.preference];
    if (draft.mode === 'galgame') 资料.push('素材', draft.useBuiltin, draft.deferOptional);
    if (draft.designBattle) {
      资料.push('补充战斗设计');
      if (draft.firstBattlePlayer || draft.firstBattleOpponent) 资料.push(draft.firstBattlePlayer, draft.firstBattleOpponent);
      if (draft.npcFallbackProvider || draft.npcFallbackModel) 资料.push('人物候补', draft.npcFallbackProvider, draft.npcFallbackModel);
    }
    if (draft.designCraft) 资料.push('拟定制作参数');
    if (draft.designRoutes) 资料.push('拟补剧情通路');
    if (draft.roster) 资料.push('人物覆盖', draft.roster);
    if (draft.useCharacterPacks) 资料.push(true);
    if (draft.useCharacterTags) 资料.push('沿用当前人物标签库');
    if (draft.authorAdvancement) 资料.push('作者破境补充', draft.authorAdvancement);
    return JSON.stringify(资料);
  }

  function 保存草稿(session) {
    if (!session.draft) return;
    存储写(session.prefix + '.draft', JSON.stringify({ ...session.draft, recommendation: session.recommendation }));
  }

  function 保存任务(session) {
    if (!session.currentId) return;
    存储写(session.prefix + '.task', JSON.stringify({
      id: session.currentId,
      fingerprint: session.submittedFingerprint
    }));
  }

  function 清除任务存储(session) {
    存储删(session.prefix + '.task');
  }

  function 可选人物标签库(mode) {
    if (mode === 'galgame' || mode === 'pokemon' || typeof 人物词条规范 === 'undefined') return false;
    var 卡 = typeof CARDINFO === 'undefined' ? null : CARDINFO;
    if (/^(gal-|pokemon-)/.test(String(卡?.制作区?.模板 || '')) || 卡?.战斗模组?.模式 === 'pokemon') return false;
    return 人物词条规范.标签库().length > 0;
  }

  function 读表单(form) {
    var story = form.elements.namedItem('story');
    var mode = form.elements.namedItem('mode');
    var preference = form.elements.namedItem('preference') || form.elements.namedItem('玩法偏好');
    var selected = mode ? 字符串(mode.value) : 'auto';
    if (selected !== 'auto' && !配置表[selected]) selected = 'auto';
    return {
      story: story ? 字符串(story.value) : '',
      mode: selected,
      preference: preference ? 字符串(preference.value) : '',
      useBuiltin: form.elements.namedItem('useBuiltin')?.checked === true,
      deferOptional: form.elements.namedItem('deferOptional')?.checked === true,
      designBattle: ['generic', 'cultivation'].includes(selected) && form.elements.namedItem('designBattle')?.checked === true,
      designCraft: selected === 'cultivation' && form.elements.namedItem('designCraft')?.checked === true,
      designRoutes: ['generic', 'cultivation'].includes(selected) && form.elements.namedItem('designRoutes')?.checked === true,
      roster: ['generic', 'cultivation'].includes(selected) ? form.人物覆盖控件?.读() : undefined,
      firstBattlePlayer: 字符串(form.elements.namedItem('firstBattlePlayer')?.value).trim(),
      firstBattleOpponent: 字符串(form.elements.namedItem('firstBattleOpponent')?.value).trim(),
      npcFallbackProvider: 字符串(form.elements.namedItem('npcFallbackProvider')?.value).trim(),
      npcFallbackModel: 字符串(form.elements.namedItem('npcFallbackModel')?.value).trim(),
      useCharacterPacks: (selected === 'auto' || selected === 'galgame') && form.elements.namedItem('useCharacterPacks')?.checked === true,
      useCharacterTags: 可选人物标签库(selected) && form.elements.namedItem('useCharacterTags')?.checked === true
    };
  }

  function 恢复表单(form, session) {
    if (session.draft) {
      var story = form.elements.namedItem('story');
      var mode = form.elements.namedItem('mode');
      var preference = form.elements.namedItem('preference') || form.elements.namedItem('玩法偏好');
      if (story) story.value = session.draft.story;
      if (mode) mode.value = session.draft.mode;
      if (preference) preference.value = session.draft.preference;
      for (var key of ['useBuiltin', 'deferOptional', 'designBattle', 'designCraft', 'designRoutes']) {
        var option = form.elements.namedItem(key);
        if (option) option.checked = session.draft[key] === true;
      }
      for (var key of ['firstBattlePlayer', 'firstBattleOpponent', 'npcFallbackProvider', 'npcFallbackModel']) {
        var choice = form.elements.namedItem(key);
        if (choice) choice.value = session.draft[key];
      }
      form.人物覆盖控件?.还原(session.draft.roster);
      var 素材包 = form.elements.namedItem('useCharacterPacks');
      if (素材包) 素材包.checked = session.draft.useCharacterPacks === true;
      var 标签库 = form.elements.namedItem('useCharacterTags');
      if (标签库) 标签库.checked = session.draft.useCharacterTags === true;
    } else {
      session.draft = 读表单(form);
    }
    if (session.currentId && !session.submittedFingerprint) {
      session.submittedFingerprint = 草稿指纹(session.draft);
      保存任务(session);
    }
  }

  function 是活动会话(session) {
    return !!活动 && 活动.session === session;
  }

  function 请求未失效(session, request) {
    return request.owner === session && session.request === request &&
      session.epoch === request.epoch && !request.cancelled;
  }

  function 请求有效(session, request) {
    return 是活动会话(session) && 请求未失效(session, request);
  }

  function 回收请求(session) {
    session.epoch += 1;
    if (session.timer !== null) {
      window.clearTimeout(session.timer);
      session.timer = null;
    }
    if (session.request) {
      session.request.cancelled = true;
      try { session.request.controller.abort(); } catch (_) { /* 已结束的请求无需处理 */ }
    }
    session.request = null;
    session.posting = null;
  }

  /* 离页 / 切工程只收 GET 和显示层轮询；POST 保留原工程 owner、request 与 posting。
     后台回复仍写回自己的工程分区，是否重画和启动轮询由 请求有效() 另行决定。 */
  function 回收显示层(session) {
    if (session.timer !== null) {
      window.clearTimeout(session.timer);
      session.timer = null;
    }
    var request = session.request;
    if (request && request.kind === 'get') {
      session.epoch += 1;
      request.cancelled = true;
      try { request.controller.abort(); } catch (_) { /* 已结束的请求无需处理 */ }
      释放请求(session, request);
    }
  }

  function 反馈节点(el, form) {
    var feedback = el.querySelector('[data-story-task-feedback]');
    if (!feedback) {
      feedback = document.createElement('div');
      feedback.setAttribute('data-story-task-feedback', '');
      form.parentNode.insertBefore(feedback, form.nextSibling);
    }
    var note = feedback.querySelector('[data-story-task-note]');
    if (!note) {
      note = document.createElement('p');
      note.setAttribute('data-story-task-note', '');
      note.setAttribute('aria-live', 'polite');
      feedback.appendChild(note);
    }
    var view = feedback.querySelector('[data-story-task-progress]');
    if (!view) {
      view = document.createElement('div');
      view.setAttribute('data-story-task-progress', '');
      feedback.appendChild(view);
    }
    return { feedback: feedback, note: note, view: view };
  }

  function 更新提示(nodes, session) {
    var reading = session.request?.kind === 'get';
    var message = session.localError || session.localNote || (reading && !session.record ? '正在读取任务…' : '');
    var role = session.localError ? 'alert' : 'status';
    if (nodes.note.getAttribute('role') !== role) nodes.note.setAttribute('role', role);
    if (nodes.note.textContent !== message) nodes.note.textContent = message;
    nodes.note.hidden = !message;
    nodes.view.setAttribute('aria-busy', reading || !!session.posting ? 'true' : 'false');
  }

  function 同步提交按钮(form, session) {
    var 素材包 = form.querySelector('[data-story-character-packs]');
    var 玩法 = form.elements.namedItem('mode')?.value;
    if (素材包) 素材包.hidden = 玩法 !== 'galgame';
    var 工艺 = form.querySelector('[data-story-craft-design]');
    if (工艺) 工艺.hidden = 玩法 !== 'cultivation';
    var 破境 = form.querySelector('[data-story-advancement]');
    if (破境) 破境.hidden = 玩法 !== 'cultivation';
    var 普通战斗 = ['generic', 'cultivation'].includes(玩法);
    var roster = form.querySelector('[data-story-roster]');
    if (roster) {
      roster.hidden = !普通战斗;
      form.人物覆盖控件.fields.disabled = !普通战斗;
    }
    var 路线 = form.querySelector('[data-story-route-design]');
    if (路线) 路线.hidden = !普通战斗;
    for (var field of ['builtin', 'defer', 'design']) {
      var label = form.querySelector('[data-story-' + field + ']');
      if (label) label.hidden = field === 'design' ? !['generic', 'cultivation'].includes(玩法) : 玩法 !== 'galgame';
    }
    for (var name of ['first-battle', 'npc-fallback']) {
      var 区 = form.querySelector('[data-story-' + name + ']');
      if (!区) continue;
      区.hidden = !普通战斗 || !form.elements.namedItem('designBattle')?.checked;
      区.disabled = 区.hidden;
    }
    var plans = {
      auto: '先由 AI 阅读原文并推荐玩法。确认方案后才会创建新作品。',
      normal: '普通剧情 · 人物与世界、事件关系、变量、开场和对话。',
      galgame: 'Galgame · 人物与关系、剧情节点、舞台、场景和演出。',
      cultivation: '普通剧情＋修仙 · 核对首战、人物档、物品、功法及原文涉及的教习、试炼、配方和商货。',
      generic: '普通剧情＋通用战斗 · 按本作规则核对首战、人物战斗档与物品装备。',
      pokemon: '专用旅程 · 按专用规则核对训练家、物种和初始队伍。'
    };
    var plan = form.querySelector('[data-story-plan]');
    if (plan) plan.textContent = (session.recommendation ? session.recommendation + ' ' : '') + plans[玩法] +
      (玩法 === 'auto' ? '' : ' 将建立独立工程，检查后导出玩家 PNG 和作者 ZIP。');
    var 标签库 = form.querySelector('[data-story-character-tags]');
    if (标签库) {
      标签库.hidden = !可选人物标签库(玩法);
      form.elements.namedItem('useCharacterTags').disabled = 标签库.hidden;
    }
    var button = form.querySelector('button[type="submit"]');
    if (!button) return;
    var busy = !!session.posting;
    button.disabled = busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (!button.hasAttribute('data-story-task-label')) {
      button.setAttribute('data-story-task-label', button.textContent || '开始制卡');
    }
    button.textContent = busy ? (session.posting.kind === 'recommend' ? '正在推荐…' : '提交中…') :
      (玩法 === 'auto' ? '推荐制作方案' : '确认并开始制卡');
  }

  function 重绘反馈() {
    if (!活动) return;
    var el = 活动.root;
    var session = 活动.session;
    var form = el.querySelector('form[data-story-card-form]');
    if (!form) return;
    同步提交按钮(form, session);
    var nodes = 反馈节点(el, form);
    更新提示(nodes, session);
    var 记录键 = session.record ? JSON.stringify(session.record) : '';
    if (nodes.view.故事记录键 === 记录键) return;
    nodes.view.故事记录键 = 记录键;
    if (session.record && typeof window.故事任务进度 === 'function') {
      window.故事任务进度(nodes.view, session.record, {
        人物包草稿: session.人物包草稿?.id === session.record.id ? session.人物包草稿.值 : null,
        保存人物包草稿: function (值) { session.人物包草稿 = { id: session.record.id, 值: 值 }; },
        resume: function (_, 人物素材选择) {
          if (是活动会话(session)) 继续任务(session, 人物素材选择);
        },
        pauseRoster: async function (id) {
          if (!是活动会话(session) || session.currentId !== id) return;
          const result = await 读响应(await fetch(API, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ id, 暂停人物覆盖: true })
          }));
          if (!result.ok || !result.data?.已请求暂停) throw Error(result.data?.error || '暂停结果未知，请刷新原任务。');
          if (是活动会话(session) && session.currentId === id) await 读取任务(session);
        },
        refresh: function () {
          if (是活动会话(session)) 读取任务(session);
        },
        quality: async function (id) {
          if (!是活动会话(session) || session.currentId !== id) throw Error('请从本一键任务读取检查报告。');
          const result = await 读响应(await fetch(API + '?' + new URLSearchParams({ id, 检查质量:'1' })));
          if (!result.ok || !result.data?.报告) throw Error(result.data?.error || '读取检查报告失败。');
          return result.data.报告;
        }
      });
    } else nodes.view.replaceChildren();
  }

  function 记录属于(record, id) {
    return !!record && (record.id === undefined || record.id === null || 字符串(record.id) === 字符串(id));
  }

  function 有效记录(record) {
    return !!record && typeof record === 'object' && !Array.isArray(record);
  }

  async function 读响应(response) {
    var text = await response.text();
    var data = null;
    if (text) {
      try { data = JSON.parse(text); }
      catch (_) {
        if (response.ok) throw new Error('服务返回了无法读取的响应');
      }
    }
    if (data !== null && !有效记录(data)) {
      if (response.ok) throw new Error('服务返回格式不正确');
      data = null;
    }
    return { ok: response.ok, status: response.status, data: data };
  }

  function 新请求(session, kind, id) {
    var request = {
      owner: session,
      kind: kind,
      id: id,
      epoch: session.epoch,
      controller: new AbortController(),
      cancelled: false
    };
    session.request = request;
    if (kind !== 'get') session.posting = request;
    return request;
  }

  function 释放请求(session, request) {
    if (session.request === request) session.request = null;
    if (session.posting === request) session.posting = null;
  }

  function 安排轮询(session, delay) {
    if (!是活动会话(session) || !session.currentId || !session.record || session.record.执行中 !== true) return;
    if (session.timer !== null) window.clearTimeout(session.timer);
    session.timer = window.setTimeout(function () {
      session.timer = null;
      if (是活动会话(session)) 读取任务(session);
    }, delay || 1800);
  }

  async function 读取任务(session) {
    if (!是活动会话(session) || !session.currentId) return;
    if (session.timer !== null) {
      window.clearTimeout(session.timer);
      session.timer = null;
    }
    if (session.request) return;
    var id = session.currentId;
    var request = 新请求(session, 'get', id);
    重绘反馈();
    var poll = false;
    var retry = false;
    try {
      var query = new URLSearchParams({ id: id });
      var response = await fetch(API + '?' + query.toString(), {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: request.controller.signal
      });
      var result = await 读响应(response);
      if (!请求有效(session, request) || session.currentId !== id) return;
      if (!记录属于(result.data, id)) return;
      if (result.data) session.record = result.data;
      session.localError = result.ok ? '' : '读取任务失败（HTTP ' + result.status + '）。';
      session.localNote = '';
      poll = result.ok && !!result.data && result.data.ok !== false && result.data.执行中 === true;
    } catch (error) {
      if (!请求有效(session, request) || error.name === 'AbortError') return;
      session.localError = '网络读取失败，尚未取得新的服务端记录；稍后可手动刷新。';
      retry = !!(session.record && session.record.执行中 === true);
    } finally {
      var stillActive = 是活动会话(session) && session.epoch === request.epoch;
      释放请求(session, request);
      if (stillActive) {
        重绘反馈();
        if (poll) 安排轮询(session, 1800);
        else if (retry) 安排轮询(session, 4500);
      }
    }
  }

  function 开工参数(draft) {
    var body = { 故事: draft.story };
    if (draft.mode === 'galgame') {
      body.使用内置素材 = draft.useBuiltin;
      body.保留现有素材 = draft.deferOptional;
    }
    if (['generic', 'cultivation'].includes(draft.mode)) {
      body.允许补充战斗设计 = draft.designBattle;
      body.允许拟补剧情通路 = draft.designRoutes;
      if (draft.roster) body.人物覆盖 = draft.roster;
      if (draft.designBattle && (draft.firstBattlePlayer || draft.firstBattleOpponent)) {
        body.首战确认 = { 玩家: draft.firstBattlePlayer, 对手: draft.firstBattleOpponent };
      }
      if (draft.designBattle && draft.npcFallback) body.人物补缺模型 = draft.npcFallback;
    }
    if (draft.mode === 'cultivation' && draft.designCraft) body.允许拟定制作参数 = true;
    if (draft.mode === 'cultivation' && draft.authorAdvancement) body.作者破境补充 = draft.authorAdvancement;
    if (draft.useCharacterPacks) body.选用人物素材包 = true;
    if (draft.useCharacterTags) body.沿用当前人物标签库 = true;
    if (draft.preference.trim()) body.玩法偏好 = draft.preference;
    if (draft.mode === 'auto') body.让AI推荐 = true;
    else body.作品配置 = {
      呈现: 配置表[draft.mode].呈现,
      玩法: 配置表[draft.mode].玩法,
      模板: 配置表[draft.mode].模板
    };
    return body;
  }

  async function 提交开工(session, draft, fingerprint) {
    var request = 新请求(session, 'start', null);
    session.record = null;
    session.localError = '';
    session.localNote = '正在提交，请勿重复开工。';
    重绘反馈();
    var accepted = false;
    try {
      var response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(开工参数(draft)),
        signal: request.controller.signal
      });
      var result = await 读响应(response);
      if (!请求未失效(session, request)) return;
      var record = result.data;
      if (record && record.id !== undefined && record.id !== null && 字符串(record.id)) {
        session.currentId = 字符串(record.id);
        session.submittedFingerprint = fingerprint;
        session.record = record;
        保存任务(session);
        session.localError = '';
        session.localNote = '';
        accepted = true;
      } else {
        session.record = record;
        if (!result.ok) session.localError = record?.error || '开工请求失败（HTTP ' + result.status + '）。';
        else if (record && record.ok === false) session.localError = '服务未接受本次开工，请按服务提示调整输入。';
        else if (record && record.状态 === '选择玩法') {
          session.localNote = '请明确选择玩法后再次提交，或选择“请AI推荐”；原输入已保留。';
          session.localError = '';
        } else {
          session.localError = '服务未返回任务 ID，本次不会自动重试。';
          session.localNote = '';
        }
      }
    } catch (error) {
      if (!请求未失效(session, request) || error.name === 'AbortError') return;
      session.localError = '网络中断，无法确认是否已受理；为避免重复任务，未自动重新提交。请确认服务状态后再手动操作。';
      session.localNote = '';
    } finally {
      var stillActive = 是活动会话(session) && session.epoch === request.epoch;
      释放请求(session, request);
      if (stillActive) {
        重绘反馈();
        if (accepted && session.record && session.record.执行中 === true) 安排轮询(session, 1200);
      }
    }
  }

  async function 推荐方案(session, draft) {
    var request = 新请求(session, 'recommend', null);
    session.localError = session.localNote = '';
    重绘反馈();
    try {
      var response = await fetch(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 仅推荐: true, 故事: draft.story, 玩法偏好: draft.preference }),
        signal: request.controller.signal
      });
      var result = await 读响应(response);
      if (!请求有效(session, request)) return;
      var form = 活动.root.querySelector('form[data-story-card-form]');
      if (!form || 草稿指纹(读表单(form)) !== 草稿指纹(draft)) return;
      var config = result.data?.配置;
      var mode = Object.keys(配置表).find(function (name) {
        var item = 配置表[name];
        return config && ['玩法', '模板', '呈现'].every(function (key) { return item[key] === config[key]; });
      });
      if (!result.ok || !mode) throw Error(result.data?.error || '推荐未完成，可手动选择玩法。');
      form.elements.namedItem('mode').value = mode;
      session.recommendation = result.data.推荐理由;
      session.draft = 读表单(form);
      保存草稿(session);
    } catch (error) {
      if (请求有效(session, request) && error.name !== 'AbortError') session.localError = error.message;
    } finally {
      var active = 请求有效(session, request);
      释放请求(session, request);
      if (active) { 重绘反馈(); 安排轮询(session); }
    }
  }

  async function 处理提交(form) {
    if (!活动) return;
    var session = 活动.session;
    if (session.posting) return;
    var draft = 读表单(form);
    if (session.recommendation && (draft.story !== session.draft.story || draft.preference !== session.draft.preference)) {
      session.recommendation = '';
      form.elements.namedItem('mode').value = 'auto';
      draft = 读表单(form);
    }
    session.draft = draft;
    保存草稿(session);
    if (!draft.story.trim()) {
      session.localError = '请填写故事或短构想后再开始。';
      session.localNote = '';
      重绘反馈();
      return;
    }
    if (draft.story.length > 60000) {
      session.localError = '故事最长 60000 字，请缩短后再提交。';
      session.localNote = '';
      重绘反馈();
      return;
    }
    if (draft.mode === 'auto') {
      回收请求(session);
      推荐方案(session, draft);
      return;
    }
    try {
      if (draft.designBattle) draft.npcFallback = 一键作者候补配置(draft.npcFallbackProvider, draft.npcFallbackModel);
    } catch (error) {
      session.localError = error.message;
      session.localNote = '';
      重绘反馈();
      return;
    }
    var 基础指纹 = 草稿指纹(draft);
    var file = draft.mode === 'cultivation' && form.elements.namedItem('authorAdvancement')?.files?.[0];
    if (file) {
      回收请求(session);
      var reading = 新请求(session, 'author-file', session.currentId);
      重绘反馈();
      try {
        var author = await 一键作者破境文件(file);
        if (!请求有效(session, reading) || 草稿指纹(读表单(form)) !== 基础指纹 ||
            form.elements.namedItem('authorAdvancement')?.files?.[0] !== file) return;
        draft.authorAdvancement = author;
      } catch (error) {
        if (请求有效(session, reading)) {
          session.localError = '未载入作者破境补充：' + error.message;
          session.localNote = '';
        }
        return;
      } finally {
        释放请求(session, reading);
        if (是活动会话(session)) {
          重绘反馈();
          if (session.record?.执行中 === true) 安排轮询(session);
        }
      }
    }
    var fingerprint = 草稿指纹(draft);
    var 已提交 = 解析存储(session.submittedFingerprint);
    var 用原文件 = !file && Array.isArray(已提交) && 已提交.at(-2) === '作者破境补充' &&
      JSON.stringify(已提交.slice(0, -2)) === 基础指纹;
    if (session.currentId && (session.submittedFingerprint === fingerprint || 用原文件)) {
      session.localError = '';
      session.localNote = '该输入已有任务，只读取原任务，不会重复开工。';
      重绘反馈();
      读取任务(session);
      return;
    }
    回收请求(session);
    if (session.currentId) {
      session.currentId = '';
      session.submittedFingerprint = '';
      清除任务存储(session);
    }
    提交开工(session, draft, fingerprint);
  }

  async function 继续任务(session, 人物素材选择) {
    if (!是活动会话(session) || !session.currentId || session.posting || !session.record) return;
    if (session.record.执行中 === true || (session.record.状态 === '已完成' && !人物素材选择?.人物覆盖 && !人物素材选择?.打开人物素材选择 && 人物素材选择?.保留现有素材 !== false)) return;
    回收请求(session);
    var id = session.currentId;
    var request = 新请求(session, 'resume', id);
    var accepted = false;
    session.localError = '';
    session.localNote = 人物素材选择?.补全当前作品 ? '正在提交本作品的补全请求。' : '正在提交继续请求。';
    重绘反馈();
    try {
      var response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ 继续: true, id: id, ...人物素材选择 }),
        signal: request.controller.signal
      });
      var result = await 读响应(response);
      if (!请求未失效(session, request) || session.currentId !== id) return;
      if (!result.ok || result.data?.ok === false) {
        session.localError = result.data?.error || '继续请求失败（HTTP ' + result.status + '）。';
        session.localNote = '';
        return;
      }
      if (!记录属于(result.data, id)) return;
      if (result.data) session.record = { ...session.record, ...result.data };
      session.localError = '';
      session.localNote = '';
      accepted = result.ok && !!result.data && result.data.ok !== false;
    } catch (error) {
      if (!请求未失效(session, request) || error.name === 'AbortError') return;
      session.localError = '继续请求结果未知，未自动重发；请先刷新读取当前任务。';
      session.localNote = '';
    } finally {
      var stillActive = 是活动会话(session) && session.epoch === request.epoch;
      释放请求(session, request);
      if (stillActive) {
        重绘反馈();
        if (accepted && session.record && session.record.执行中 === true) 安排轮询(session, 1200);
      }
    }
  }

  function 故事任务挂载(el, 工程标识) {
    if (!el || !el.querySelector) { 故事任务卸载(); return; }
    var form = el.querySelector('form[data-story-card-form]');
    if (!form) { 故事任务卸载(); return; }
    var roster = form.querySelector('[data-story-roster]');
    if (roster && !form.人物覆盖控件) form.人物覆盖控件 = 一键人物覆盖控件(roster);
    var key = 工程键(工程标识);
    if (活动 && (活动.root !== el || 活动.key !== key)) 故事任务卸载();
    var session = 取会话(key);
    if (!活动) {
      活动 = { root: el, key: key, session: session };
      活动.submit = function (event) {
        var target = event.target;
        var submitted = target && target.closest ? target.closest('form[data-story-card-form]') : null;
        if (!submitted || !el.contains(submitted)) return;
        event.preventDefault();
        if (是活动会话(session)) 处理提交(submitted);
      };
      活动.input = function (event) {
        var target = event.target;
        var owner = target && target.closest ? target.closest('form[data-story-card-form]') : null;
        if (!owner || !el.contains(owner) || !是活动会话(session)) return;
        if (target.name === 'story' || target.name === 'mode') {
          if (session.posting?.kind === 'recommend') { 回收请求(session); 安排轮询(session); }
          if (target.name === 'story' && session.recommendation) owner.elements.namedItem('mode').value = 'auto';
          session.recommendation = '';
          if (target.name === 'mode') {
            owner.elements.namedItem('designBattle').checked = false;
            owner.elements.namedItem('designCraft').checked = false;
            owner.elements.namedItem('designRoutes').checked = false;
            owner.elements.namedItem('authorAdvancement').value = '';
          }
        }
        session.draft = 读表单(owner);
        保存草稿(session);
        同步提交按钮(owner, session);
        if (session.localError) {
          session.localError = '';
          更新提示(反馈节点(el, owner), session);
        }
      };
      活动.focus = function () { if (是活动会话(session)) 读取任务(session); };
      活动.visibility = function () {
        if (document.visibilityState === 'visible' && 是活动会话(session)) 读取任务(session);
      };
      活动.pagehide = function () { 故事任务卸载(); };
      el.addEventListener('submit', 活动.submit);
      el.addEventListener('input', 活动.input);
      el.addEventListener('change', 活动.input);
      window.addEventListener('focus', 活动.focus);
      window.addEventListener('pagehide', 活动.pagehide);
      document.addEventListener('visibilitychange', 活动.visibility);
    }
    恢复表单(form, session);
    if (session.currentId && !session.record) session.localNote = '正在只读恢复已保存的任务。';
    重绘反馈();
    if (session.currentId && session.needsRecovery) {
      session.needsRecovery = false;
      读取任务(session);
    } else if (session.currentId && !session.request && session.timer === null && session.record && session.record.执行中 === true) {
      安排轮询(session, 1800);
    }
  }

  // 离页或切工程时调用：回收显示层轮询和事件；已发开工、草稿与任务 ID 均留在原工程分区。
  function 故事任务卸载() {
    if (!活动) return;
    var old = 活动;
    活动 = null;
    var form = old.root.querySelector('form[data-story-card-form]');
    if (form) {
      old.session.draft = 读表单(form);
      保存草稿(old.session);
    }
    old.root.removeEventListener('submit', old.submit);
    old.root.removeEventListener('input', old.input);
    old.root.removeEventListener('change', old.input);
    window.removeEventListener('focus', old.focus);
    window.removeEventListener('pagehide', old.pagehide);
    document.removeEventListener('visibilitychange', old.visibility);
    回收显示层(old.session);
    old.session.needsRecovery = true;
  }

  window.故事任务挂载 = 故事任务挂载;
  window.故事任务卸载 = 故事任务卸载;
})();


/* ===== 故事任务进度 ===== */
function 故事任务进度(root, record, actions) {
  'use strict';
  if (!root) return;
  actions = actions || {};
  const doc = root.ownerDocument || document;
  const node = (tag, text, className) => {
    const item = doc.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = String(text);
    return item;
  };
  const add = (parent, tag, text, className) => {
    const item = node(tag, text, className);
    parent.appendChild(item);
    return item;
  };
  const text = (value, pretty) => typeof value === 'object'
    ? JSON.stringify(value, null, pretty ? 2 : 0)
    : String(value);
  const empty = value => value === undefined || value === null || value === ''
    || (Array.isArray(value) && !value.length);
  const line = (parent, label, value) => {
    if (empty(value)) return;
    const row = add(parent, 'p');
    add(row, 'strong', label + '：');
    row.appendChild(doc.createTextNode(typeof value === 'boolean' ? (value ? '是' : '否') : text(value)));
  };
  const block = (parent, label, value, className) => {
    if (empty(value)) return;
    const section = add(parent, 'section', undefined, className);
    add(section, 'h4', label);
    add(section, 'pre', text(value, true));
  };
  const list = (parent, label, value, className) => {
    if (empty(value)) return;
    const section = add(parent, 'section', undefined, className);
    add(section, 'h4', label);
    const items = add(section, 'ul', undefined, 'story-task-list');
    (Array.isArray(value) ? value : [value]).forEach(item => {
      add(items, 'li', text(item));
    });
  };
  const previouslyFocused = root.contains(doc.activeElement) && doc.activeElement.dataset.storyAction;
  const detailWasOpen = root.querySelector('.story-task-details')?.open === true;
  root.replaceChildren();
  const view = add(root, 'section', undefined, 'story-task-progress');
  add(view, 'h3', '故事任务进度');
  if (!record || typeof record !== 'object') {
    add(view, 'p', '尚无故事任务记录。');
    return;
  }
  const summary = add(view, 'section', undefined, 'story-task-summary');
  const tone = record.执行中 ? 'running' : record.状态 === '已完成' ? 'complete' : !empty(record.错误) ? 'error' : 'paused';
  summary.dataset.storyTaskState = tone;
  const phase = add(summary, 'p', record.状态 || '已收到任务记录', 'story-task-phase');
  phase.setAttribute('role', 'status');
  if (record.执行中 && record.正在处理) line(summary, '正在处理', String(record.正在处理).split(':')[0]);
  line(summary, '工程', record.工程);
  if (record.模型选择) line(summary, '选定模型', [record.模型选择.提供方, record.模型选择.模型].filter(Boolean).join(' / '));
  line(summary, '推荐理由', record.推荐理由);
  if (record.首战确认) {
    const { 玩家, 对手 } = record.首战确认;
    line(summary, '已提交的首战选择', [玩家 && '玩家 ' + 玩家, 对手 && '对手 ' + (Array.isArray(对手) ? 对手.join('、') : 对手)].filter(Boolean).join(' · '));
  }
  if (record.允许拟定制作参数 === true) line(summary, '作者授权', '可按本作规则拟定原文未给出的制作参数');
  if (record.允许拟补剧情通路 === true) line(summary, '作者授权', '可拟补原文留空的地点通路');
  if (record.作者破境补充) line(summary, '作者破境补充', [record.作者破境补充.目标境界, record.作者破境补充.路径].filter(Boolean).join(' · '));
  if (record.人物补缺模型) line(summary, '人物补缺模型', [record.人物补缺模型.提供方, record.人物补缺模型.模型].join(' / '));
  list(view, '失败', record.错误, 'story-task-error');
  const exportErrors = record.导出错误;
  if (!exportErrors || typeof exportErrors !== 'object' || Object.keys(exportErrors).length) {
    list(view, '导出失败', exportErrors, 'story-task-error');
  }
  list(view, '缺项', record.缺项, 'story-task-missing');
  if (record.状态 === '已导出候选，交付未完成' && record.文件?.some(x => x.文件 === '玩家候选.png')) {
    line(summary, '玩家卡', '可试玩候选，仍有待作者核对的项目');
  }
  const 原文实体 = record.原文实体;
  if (原文实体) {
    line(summary, '原文实体', '已在工程读回 ' + (原文实体.正式?.length || 0) + ' 个');
    list(view, '原文实体待核对', 原文实体.待作者确认?.map(x => [x.名, x.说明].filter(Boolean).join(' · ')), 'story-task-missing');
  }
  const 人物覆盖 = record.人物覆盖检查;
  if (人物覆盖) {
    const { 人数, 男, 女, 性别待核 } = 人物覆盖.实际;
    line(summary, '实际人物覆盖', 人数 + ' 人，男 ' + 男 + '、女 ' + 女 + '、性别待核 ' + 性别待核);
    const 明细 = 人物覆盖.原文明细;
    if (明细) {
      line(summary, '原文明细登记', 明细.已登记 + '／' + 明细.原文实名 + ' 人，男 ' + 明细.男 + '、女 ' + 明细.女 +
        (Number.isInteger(明细.原文含明细) ? '；已存原文设定文字 ' + 明细.已存文字明细 + '／' + 明细.原文含明细 + ' 人' : ''));
      if (明细.程序绑定说明) line(summary, '原文明细与程序绑定边界', 明细.程序绑定说明);
    }
    list(view, '原文明细取证', 人物覆盖.原文明细来源);
    list(view, '人物覆盖待核对', 人物覆盖.待核对?.map(x => [x.名, x.说明].join(' · ')), 'story-task-missing');
    list(view, '人物覆盖写入待核对', 人物覆盖.写入待确认?.map(x => [x.名, x.说明].join(' · ')), 'story-task-missing');
    list(view, '本轮原文候补', 人物覆盖.原文候补);
  }
  const 人物扫描 = record.人物覆盖扫描;
  if (人物扫描) {
    line(summary, '原文人物续批', [人物扫描.状态,
      Number.isInteger(人物扫描.总段) ? '已查 ' + 人物扫描.已查 + '／' + 人物扫描.总段 + ' 段' : '',
      人物扫描.当前段 ? '正在查第 ' + 人物扫描.当前段 + ' 段' : '',
      Number.isFinite(人物扫描.用时毫秒) ? '本次已用 ' + Math.round(人物扫描.用时毫秒 / 1000) + ' 秒' : ''].filter(Boolean).join(' · '));
    if (人物扫描.说明) line(summary, '原文人物续批说明', 人物扫描.说明);
  }
  const 开放路线 = record.交付检查?.路径?.开放路线;
  if (开放路线) {
    line(summary, '地图路线', 开放路线.完成 ? '核心路线已通过工作台校验' : '核心路线待核对');
    list(view, '地图路线缺项', (开放路线.缺项 || []).map(x => typeof x === 'string' ? x :
      [x.地点 || x.节点 || x.项目, x.说明].filter(Boolean).join(' · ')), 'story-task-missing');
  }
  const battle = record.交付检查?.战斗;
  if (battle) {
    const 来源记录 = record.设计依据 || [];
    list(view, 'AI 补充设计记录（原文依据）', 来源记录.filter(x => x.来源 === 'AI补充战斗设计').map(x =>
      [x.项目, x.阵营, x.人物, x.出处].filter(Boolean).join(' · ')));
    list(view, '作者首战确认', 来源记录.filter(x => x.来源 === '作者首战确认').map(x =>
      [x.阵营 === '队伍' ? '玩家' : '对手', ...x.人物].join(' · ')));
    const steps = battle.战斗阶段 || [];
    if (steps.length) {
      const stages = steps.map(step => step.名称 + (step.缺项.length ? '待确认 ' + step.缺项.length + ' 项' : '已核对'));
      line(summary, '战斗资料', stages.join(' · '));
    }
    const issues = (battle.缺项 || []).map(item => typeof item === 'string' ? item :
      [item.项目, item.说明 || item.原因, item.出处].filter(Boolean).join(' · '));
    list(view, '战斗资料待核对', [...new Set(issues)], 'story-task-missing');
    list(view, '人物资料待核对', steps.flatMap(step => (step.待作者确认 || []).map(item => typeof item === 'string' ? item :
      [item.人物 || item.名 || item.项目, item.说明 || item.原因].filter(Boolean).join(' · '))), 'story-task-missing');
    list(view, '制作参数待核对', battle.经济?.缺项?.map(x => [x.项目, x.说明, x.出处].filter(Boolean).join(' · ')), 'story-task-missing');
    list(view, '按作者授权拟定的制作参数', battle.经济?.依据?.filter(x => x.作者默认).map(x =>
      [x.名 || x.项目, ...Object.entries(x.作者默认).map(([key, value]) => key + ' ' + value), x.出处].filter(Boolean).join(' · ')));
  }
  const material = record.交付检查 && record.交付检查.素材;
  if (material?.素材模式) line(summary, '素材模式', material.素材模式);
  list(view, '素材缺项', material && material.缺项, 'story-task-missing');
  list(view, 'Gal 演出待核对', material?.Gal演出?.未覆盖?.map(项 =>
    [项.需求?.title || 项.需求?.名称 || 项.需求?.角色, 项.原因].filter(Boolean).join(' · ')), 'story-task-missing');
  list(view, '作者暂缓的自动素材建议', material?.作者暂缓?.map(项 => 项.名称 || [项.角色, 项.表情].filter(Boolean).join(' ')));
  const 待选人物 = record.状态 === '选择人物素材' && !record.执行中 && record.人物素材候选;
  const controls = add(view, 'div', undefined, 'story-task-actions');
  let hasPrimary = false;
  const action = (key, label, preferPrimary = false) => {
    const primary = preferPrimary && !hasPrimary;
    if (primary) hasPrimary = true;
    const button = add(controls, 'button', label, primary ? 'run-btn' : 'run-btn ghost');
    button.type = 'button';
    button.dataset.storyAction = key;
    return button;
  };
  if (record.id && record.执行中 && 人物扫描?.状态 === '进行中' && typeof actions.pauseRoster === 'function') {
    const pause = action('pause-roster', '暂停人物覆盖续批');
    pause.addEventListener('click', async () => {
      pause.disabled = true;
      try { await actions.pauseRoster(record.id); }
      catch (error) { add(view, 'p', error.message, 'story-task-missing'); pause.disabled = false; }
    });
  }
  if (record.id && !record.执行中 && (record.交付检查 || ['已暂停', '待重试'].includes(人物扫描?.状态)) && record.配置?.呈现 === 'normal' &&
      ['generic', 'cultivation'].includes(record.配置.玩法) && typeof actions.resume === 'function') {
    const roster = 一键人物覆盖控件(controls, record.人物覆盖);
    const confirm = action('roster', '确认并核对人物覆盖');
    confirm.addEventListener('click', () => {
      const 设置 = roster.读();
      if (!设置) {
        roster.fields.querySelector('input').focus();
        return;
      }
      if ([...roster.fields.querySelectorAll('input')].some(input => !input.reportValidity())) return;
      actions.resume(record.id, { 补全当前作品: true, 人物覆盖: 设置 });
    });
  }
  if (待选人物 && typeof actions.resume === 'function') {
    const 字段 = add(view, 'fieldset');
    view.insertBefore(字段, controls);
    add(字段, 'legend', '选择人物素材');
    if (!待选人物.人物.length || !待选人物.包.length) add(字段, 'p', '当前没有可配对的人物素材。可直接继续制卡。');
    const 下拉们 = 待选人物.包.length ? 待选人物.人物.map(人 => {
      const 行 = add(字段, 'p');
      const 标签 = add(行, 'label', 人.title + '（' + 人.short + '） ');
      const 下拉 = add(标签, 'select');
      下拉.className = 'apf-in';
      add(下拉, 'option', '保留普通素材流程').value = '';
      待选人物.包.forEach(包 => {
        add(下拉, 'option', 包.名称 + ' · ' + (包.作品 || 包.来源) + ' · ' + 包.张数 + ' 张').value = 包.id;
      });
      下拉.value = actions.人物包草稿?.find(项 => 项.人物ID === 人.id)?.包ID || '';
      return { 人物ID: 人.id, 下拉 };
    }) : [];
    const 确认 = action('apply-packs', '继续制卡', true);
    const 读选择 = () => 下拉们.filter(项 => 项.下拉.value).map(项 => ({ 人物ID: 项.人物ID, 包ID: 项.下拉.value }));
    const 更新 = () => {
      const 值 = 读选择();
      actions.保存人物包草稿?.(值);
      确认.textContent = 值.length ? '绑定素材并继续制卡' : '跳过人物素材并继续';
    };
    下拉们.forEach(项 => 项.下拉.addEventListener('change', 更新));
    更新();
    确认.addEventListener('click', () => actions.resume(record.id, { 人物素材选择: 读选择() }));
  }
  if (record.id && !record.执行中 && !待选人物 && record.状态 !== '已完成' && typeof actions.resume === 'function') {
    if (record.交付检查 && record.配置?.呈现 === 'normal' && ['generic', 'cultivation'].includes(record.配置.玩法)) {
      let craft, advancement, providerField, modelField;
      const inputError = add(controls, 'p');
      inputError.setAttribute('role', 'alert');
      inputError.hidden = true;
      const routeLabel = add(controls, 'label');
      const route = add(routeLabel, 'input');
      route.type = 'checkbox';
      route.checked = record.允许拟补剧情通路 === true;
      routeLabel.append(' 可拟补原文留空的地点通路（单列作者授权来源）');
      if (record.配置.玩法 === 'cultivation') {
        const label = add(controls, 'label');
        craft = add(label, 'input');
        craft.type = 'checkbox';
        craft.checked = record.允许拟定制作参数 === true;
        label.append(' 按本作规则为原文缺失的制作参数拟案（保留原文明确数值）');
        const fileLabel = add(controls, 'label', '另载作者破境补充（JSON，可选） ');
        advancement = add(fileLabel, 'input');
        advancement.type = 'file';
        advancement.accept = '.json,application/json';
      }
      if (record.人物补缺模型 || record.交付检查.战斗?.缺项?.some(x => x.项目 === '大世界人物战斗档')) {
        const models = add(controls, 'fieldset');
        add(models, 'legend', '未完成人物档的候补模型（可选）');
        providerField = add(add(models, 'label', 'ElecKoi Provider ID '), 'input');
        providerField.name = 'npcFallbackProvider';
        providerField.value = record.人物补缺模型?.提供方 || '';
        modelField = add(add(models, 'label', '已登记模型名 '), 'input');
        modelField.name = 'npcFallbackModel';
        modelField.value = record.人物补缺模型?.模型 || '';
      }
      const supplement = action('supplement', '补全并继续', true);
      supplement.title = '沿原文补齐本工程缺项，保留已保存的作者内容和历史导出';
      supplement.addEventListener('click', async () => {
        let author, 候补;
        inputError.hidden = true;
        try {
          候补 = 一键作者候补配置(providerField?.value, modelField?.value);
        } catch (error) {
          inputError.textContent = error.message;
          inputError.hidden = false;
          return;
        }
        const file = advancement?.files?.[0];
        if (file) {
          supplement.disabled = true;
          try {
            author = await 一键作者破境文件(file);
          } catch (error) {
            inputError.textContent = '未载入作者破境补充：' + error.message;
            inputError.hidden = false;
            supplement.disabled = false;
            return;
          }
        }
        actions.resume(record.id, { 补全当前作品: true, 允许拟补剧情通路: route.checked, ...(craft ? { 允许拟定制作参数: craft.checked } : {}),
          ...(author ? { 作者破境补充: author } : {}), ...(候补 ? { 人物补缺模型: 候补 } : {}) });
      });
    }
    const resume = action('resume', '继续未完成任务', true);
    resume.addEventListener('click', () => actions.resume(record.id));
    // 旧任务只保存了原因，仍可按原任务 ID 请求服务端重新核验舞台引用。
    const 旧缺项 = material?.缺项?.length === 1 && !material.已绑定?.length ? material.缺项[0] : null;
    const 旧默认舞台缺项 = 旧缺项 && Object.keys(旧缺项).length === 1 &&
      旧缺项.原因 === '尚无舞台素材绑定。请绑定素材，或勾选「暂缓未匹配的可选素材，用已有素材出卡」后继续。';
    if (record.配置?.呈现 === 'galgame' && record.状态 !== '选择人物素材' && !record.保留现有素材 &&
        (material?.可暂缓默认舞台 === true || 旧默认舞台缺项 ||
          material?.缺项?.some(项 => 项?.需新图 === true || 项?.原因 === '待补音频'))) {
      const currentOnly = action('use-material', '使用现有素材，暂缓自动补作');
      currentOnly.title = '保留已绑定素材和明确引用的素材要求';
      currentOnly.addEventListener('click', () => actions.resume(record.id, { 保留现有素材: true }));
    }
  }
  if (record.id && !record.执行中 && !待选人物 && record.人物素材可选 && typeof actions.resume === 'function') {
    const picker = action('choose-packs', '选择人物素材包');
    picker.addEventListener('click', () => actions.resume(record.id, { 打开人物素材选择: true }));
  }
  if (record.id && !record.执行中 && !待选人物 && record.保留现有素材 && typeof actions.resume === 'function') {
    const restore = action('restore-material', '恢复自动补作');
    restore.addEventListener('click', () => actions.resume(record.id, { 保留现有素材: false }));
  }
  if (typeof actions.refresh === 'function') {
    const refresh = action('refresh', '刷新进度');
    refresh.addEventListener('click', () => actions.refresh(record.id));
  }
  if (record.id && record.工程 && !record.执行中 && typeof actions.quality === 'function') {
    const check = action('quality', '查看检查报告');
    const report = add(view, 'section', undefined, 'story-task-quality');
    check.addEventListener('click', async () => {
      check.disabled = true;
      report.replaceChildren();
      try {
        const result = await actions.quality(record.id);
        add(report, 'h4', '交付检查报告');
        line(report, '静态检查', result.静态结论);
        line(report, '真实试玩', result.实机结论);
        list(report, '作者核对项', (result.检查项 || []).map(x => [x.编号, x.结论, x.理由, x.入口].filter(Boolean).join(' · ')));
        const coverage = result.检查项?.find(x => x.编号 === '人物覆盖')?.依据;
        if (coverage) {
          const { 人数, 男, 女, 性别待核 } = coverage.实际;
          line(report, '当前工程的人物覆盖', 人数 + ' 人，男 ' + 男 + '、女 ' + 女 + '、性别待核 ' + 性别待核);
          if (coverage.正式.length) {
            const details = add(report, 'details');
            add(details, 'summary', '已核对的人物词条');
            list(details, '当前工程读回', coverage.正式.map(x =>
              [x.名, x.性别 || '性别待核', x.身份来源, x.词条ID].join(' · ')));
          }
        }
      } catch (error) {
        add(report, 'p', error.message, 'story-task-error');
      } finally { check.disabled = false; }
    });
  }
  if (record.工程) {
    const open = action('open', '继续编辑这个工程', record.状态 === '已完成');
    open.setAttribute('data-make-goto', String(record.工程));
  }
  const allowed = new Set(['玩家候选.png', '可编辑工程.zip']);
  const downloads = (parent, files, batch) => {
    if (!record.id) return 0;
    const names = (Array.isArray(files) ? files : []).map(file => typeof file === 'string' ? file : file && file.文件)
      .filter(name => allowed.has(name));
    let count = 0;
    [...new Set(names)].forEach(name => {
      const query = new URLSearchParams({ id: String(record.id), 文件: name });
      if (batch !== undefined && batch !== null && batch !== '') query.set('批次', String(batch));
      const link = add(parent, 'a', name, 'story-task-download');
      link.href = '/api/ai/one-click-card?' + query.toString();
      link.setAttribute('download', name);
      count += 1;
    });
    return count;
  };
  const current = add(view, 'section', undefined, 'story-task-current-downloads');
  add(current, 'h4', '当前批次下载');
  line(current, '导出批次', record.导出批次);
  if (!downloads(current, record.文件, record.导出批次)) current.remove();
  const history = (Array.isArray(record.历史导出) ? record.历史导出 : [record.历史导出]).filter(item => item
    && item.批次 !== undefined && item.批次 !== null && item.批次 !== '');
  if (history.length) add(view, 'h4', '历史导出');
  history.forEach(item => {
    const group = add(view, 'section', undefined, 'story-task-history');
    add(group, 'h5', '历史候选 · 批次 ' + String(item.批次));
    line(group, '源版本', item.源版本);
    downloads(group, item.文件, item.批次);
  });
  const details = add(view, 'details', undefined, 'story-task-details');
  details.open = detailWasOpen;
  add(details, 'summary', '任务编号、配置与原始详细检查');
  line(details, '任务 ID', record.id);
  line(details, '执行中', record.执行中);
  block(details, '配置', record.配置);
  block(details, '检查', record.检查);
  block(details, '补齐结果', record.补齐结果);
  block(details, '素材状态', record.素材状态);
  block(details, '交付检查', record.交付检查);
  if (previouslyFocused) {
    const active = Array.from(controls.children).find(item => item.dataset.storyAction === previouslyFocused);
    if (active) active.focus({ preventScroll: true });
  }
}
