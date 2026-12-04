/* ============================================================
   日常HUD.js · galgame 状态栏的**脚本正文**（B36 · 2026-10-26）
   ------------------------------------------------------------
   为什么单独拎出来：这段脚本原来直接长在 `galgame套件.js` 里，是**内嵌正则**的一部分。
   于是它只有一条通道（导卡即用），而「总页」这条通道拿不到它 ——
   因为 root 前端接管聊天内容区后，宿主的正则 replace 不执行，内嵌 HUD 不会出现。

   现在：**同一份源码，两个出口**
     · `galgame套件.HUD页()` 把它拼进内嵌 HTML（导卡即用）
     · 总页/模板可以 `日常HUD.源码()` 拿到同一份，自己挂到 DOM 上
   门禁 `_devcheck/日常HUD.mjs` 钉的是一件事：**两个出口的字节完全一样**，
   并且用同一份变量快照跑出来的**条宽/阶段名一致**。

   改这段脚本请只改这里 —— 改回 套件 里就等于又分叉了。

   ------------------------------------------------------------
   **魅力不在这段脚本里**（Q68 · 2026-10-30）：
     这一段是 **galgame** 的状态栏，`修好感` 补正用的是「契合度」
     （`日常_<角色>_系数` = 印象倍率 × 标签匹配），和魅力（普通卡的
     「好感获得系数」0.8 + 魅力 × 0.004）是**两回事**。
     galgame 卡上魅力恒 1，所以这段脚本**一个字节都不该读它** ——
     谁想在这里加一句「再乘魅力系数」，就是让 galgame 偷偷用魅力（队列明禁）。
     真源在 `好感.好感获得`（只乘获得、损失不乘），门禁 `好感系数` 钉着。
   ============================================================ */
(function () {
  'use strict';
  var 根 = typeof window !== 'undefined' ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);

  /* 逐行照抄（保持单引号 + 换行原样）：任何"顺手重排"都会让内嵌版和模块版
     产生一个字节的差，而那种差在浏览器里表现为**某个选择器突然不生效**。 */
  var 行们 = [
      '/* 状态栏：好感度 / 心墙只读来画条；**唯一会写的是「补地板」**（心墙低于地板时拉回）。 */',
      '__角__',
      '__常__',
      'function 拍平(o, 前) {',
      '  const 果 = [];',
      '  for (const k of Object.keys(o || {})) {',
      '    const v = o[k], 路 = 前 ? 前 + "/" + k : k;',
      '    if (v && typeof v === "object" && !Array.isArray(v)) 果.push(...拍平(v, 路));',
      '    else 果.push([路, v, k]);',
      '  }',
      '  return 果;',
      '}',
      'function 是数(v) {',
      '  if (typeof v === "number") return v;',
      '  if (typeof v === "string" && /^-?\\d+(\\.\\d+)?$/.test(v.trim())) return Number(v);',
      '  return null;',
      '}',
      'function 阶段名(v) {',
      '  const 表 = (常 && 常.阶段) || [];',
      '  if (v == null || !表.length) return "—";',
      '  for (const s of 表) if (v >= s.起 && v <= s.止) return String(s.名 || "—");',
      '  return "—";',
      '}',
      '/* 找变量：先按「好感度_<角色>」点名，点不到就认第一个 好感度_ 开头的 */',
      'function 找(行, 头) {',
      '  const 中 = 行.filter((r) => String(r[2] || "").indexOf(头) === 0);',
      '  if (!中.length) return null;',
      '  if (角) { const 一 = 中.filter((r) => r[2] === 头 + 角)[0]; if (一) return 一; }',
      '  return 中[0];',
      '}',
      '/* ============================================================',
      '   心墙地板（2026-10-21）',
      '   ------------------------------------------------------------',
      '   数据：数值常量.地板（四段，按「好感度起」降序）。',
      '   意思：「好感不够，心墙就降不下去」—— 这不是新设计，',
      '   是《galgame制作·总纲》T-04 早就写好的，只是以前**没有任何代码执行它**',
      '   （`grep 地板` 在工作室里 0 命中）。',
      '',
      '   为什么放在 HUD：EJS 只能读变量；唯一能写变量的是前端页',
      '   （`api.variables.merge`）。HUD 每轮都会被 events 触发一次，',
      '   正好是「每轮检查一次地板」的落点。',
      '',
      '   为什么只拉不压：地板是**下限**。心墙只会被事件往下扣，',
      '   所以这里只做「低于地板就拉回」，绝不下压 —— 下压是事件的事。',
      '   ============================================================ */',
      'async function 补地板(行) {',
      '  const 表 = 常 && 常.地板;',
      '  if (Array.isArray(表) === false || 表.length === 0) return;',
      '  const 应写 = {};',
      '  let 有 = false;',
      '  for (const r of 行) {',
      '    const 名 = String(r[2] || "");',
      '    if (名.indexOf("好感度_") !== 0) continue;',
      '    const 谁 = 名.slice(4);',
      '    const 好 = 是数(r[1]);',
      '    if (好 == null) continue;',
      '    const 墙 = 行.filter((x) => String(x[2] || "") === "心墙_" + 谁)[0];',
      '    if (!墙) continue;',
      '    const 值 = 是数(墙[1]);',
      '    if (值 == null) continue;',
      '    let 底 = null;',
      '    for (const g of 表) {',
      '      if (typeof g.好感度起 === "number" && 好 >= g.好感度起) { 底 = g.值; break }',
      '    }',
      '    if (底 == null || 值 >= 底) continue;',
      '    墙[1] = 底;                       /* 就地改，这一帧的条就用新值 */',
      '    应写["心墙_" + 谁] = 底;',
      '    有 = true;',
      '  }',
      '  if (有 === false) return;',
      '  try {',
      '    if (api.variables && typeof api.variables.merge === "function") await api.variables.merge(应写);',
      '  } catch (e) { /* 接口不在 / 写失败：静默跳过，下一轮再试。不假装成功。 */ }',
      '}',
      '/* ============================================================',
      '   契合度：好感增长的乘区（2026-10-21）',
      '   ------------------------------------------------------------',
      '   数据来源：日常印象那套算出来的 `日常_<角色>_系数`',
      '     = 印象倍率（1 / 1.1 / 1.25 / 1.5 / 1.8）× 标签匹配系数',
      '   《galgame制作·总纲》里的公式是：',
      '     本轮增量 = 强度 × 阶段倍率 × 契合度',
      '   这个变量以前**只写不读** —— 算出来躺在卡里，没人拿它算过任何东西。',
      '',
      '   为什么用「补差」而不是「让事件乘」：',
      '     事件写的是确定句（好感度_林玥 +2），ElecKoi 的后果解析不支持乘法；',
      '     而前端页（这里）是唯一能写变量的地方。所以：',
      '       事件照旧写 +2  →  这里发现好感变了  →  按系数补到 2×系数',
      '',
      '   三条边界：',
      '     · 没有 `日常_<角色>_系数` = 日常印象没启用 = **不补**（老卡零影响）',
      '     · 系数正好 1.0 = 不补（省一次写）',
      '     · **只补正增长**：契合度高的人，被伤一次也不该更疼 —— 负增长原样保留',
      '   ============================================================ */',
      'const 上次好 = {};',
      'async function 修好感(行) {',
      '  const 应写 = {};',
      '  let 有 = false;',
      '  for (const r of 行) {',
      '    const 名 = String(r[2] || "");',
      '    if (名.indexOf("好感度_") !== 0) continue;',
      '    const 谁 = 名.slice(4);',
      '    const 好 = 是数(r[1]);',
      '    if (好 == null) continue;',
      '    const 盒 = 行.filter((x) => String(x[2] || "") === "日常_" + 谁 + "_系数")[0];',
      '    if (!盒) continue;                       /* 日常印象没启用 → 不补 */',
      '    const 倍 = 是数(盒[1]);',
      '    if (倍 == null || Math.abs(倍 - 1) < 0.01) continue;',
      '    const 前 = 上次好[谁];',
      '    if (前 == null) { 上次好[谁] = 好; continue }   /* 第一帧只记，不补 */',
      '    const 增 = 好 - 前;',
      '    上次好[谁] = 好;',
      '    if (Math.abs(增) < 0.01) continue;',
      '    if (增 < 0) continue;                    /* 负增长不放大 */',
      '    const 补 = 增 * (倍 - 1);',
      '    if (Math.abs(补) < 0.01) continue;',
      '    const 新 = Math.round((好 + 补) * 100) / 100;',
      '    r[1] = 新;',
      '    上次好[谁] = 新;                          /* 下次比较要拿补正后的值 */',
      '    应写[名] = 新;',
      '    有 = true;',
      '  }',
      '  if (有 === false) return;',
      '  try {',
      '    if (api.variables && typeof api.variables.merge === "function") await api.variables.merge(应写);',
      '  } catch (e) { /* 接口不在 / 写失败：静默跳过，下一轮再试 */ }',
      '}',
      '/* ============================================================',
      '   数值门槛：好感撞到上限时，要「发生过那个档的事件」才继续涨',
      '   ------------------------------------------------------------',
      '   数据：数值常量.门槛 = [{上限:50,需:"中"},{上限:80,需:"大"}]',
      '   《galgame制作·总纲》的原话：',
      '     「门槛的作用不是拖时间，是把『分够了』和『关系到了』分开」',
      '',
      '   怎么知道「发生过」：读 `里程碑_<角色>`（0 无 / 1 中 / 2 大 / 3 里程碑）。',
      '   那一格由事件自己写 —— 程序在运行时看不到导图，认不出哪个事件算中/大。',
      '',
      '   **没有 `里程碑_` 变量 = 门槛不生效**（老卡零影响，好感照旧一路涨）。',
      '   这一点和心墙、契合度是同一个规矩：不建变量就当没启用。',
      '   ============================================================ */',
      'function 需级(s) {',
      '  if (s === "里程碑") return 3;',
      '  if (s === "大") return 2;',
      '  if (s === "中") return 1;',
      '  return 0;',
      '}',
      'async function 封顶(行) {',
      '  const 表 = (常 && Array.isArray(常.门槛)) ? 常.门槛.slice().sort((a, b) => (a.上限 || 0) - (b.上限 || 0)) : [];',
      '  if (表.length === 0) return;',
      '  const 应写 = {};',
      '  let 有 = false;',
      '  for (const r of 行) {',
      '    const 名 = String(r[2] || "");',
      '    if (名.indexOf("好感度_") !== 0) continue;',
      '    const 谁 = 名.slice(4);',
      '    const 好 = 是数(r[1]);',
      '    if (好 == null) continue;',
      '    const 里 = 行.filter((x) => String(x[2] || "") === "里程碑_" + 谁)[0];',
      '    if (!里) continue;                       /* 没这条变量 → 门槛没启用 */',
      '    const 级 = 是数(里[1]);',
      '    if (级 == null) continue;',
      '    for (const g of 表) {',
      '      const 限 = 是数(g.上限);',
      '      if (限 == null) continue;',
      '      if (好 > 限 && 级 < 需级(String(g.需 || ""))) {',
      '        const 溢 = 好 - 限;',
      '        r[1] = 限;                            /* 就地改，这一帧显示的就是封顶后的值 */',
      '        应写[名] = 限;',
      '        /* 过溢：撞墙多出来的好感不白费，×2 转成扣心墙（总纲 §过溢）。',
      '           不转的话，玩家会遇到「送再多好感也不涨、心墙也不动」——',
      '           那等于告诉他别再做这件事了。 */',
      '        const 墙盒 = 行.filter((x) => String(x[2] || "") === "心墙_" + 谁)[0];',
      '        if (墙盒 && 溢 > 0) {',
      '          const 旧墙 = 是数(墙盒[1]);',
      '          if (旧墙 != null) {',
      '            const 新墙 = Math.max(0, Math.round((旧墙 - 溢 * 2) * 100) / 100);',
      '            墙盒[1] = 新墙;',
      '            应写["心墙_" + 谁] = 新墙;',
      '          }',
      '        }',
      '        有 = true;',
      '        break;',
      '      }',
      '    }',
      '  }',
      '  if (有 === false) return;',
      '  try {',
      '    if (api.variables && typeof api.variables.merge === "function") await api.variables.merge(应写);',
      '  } catch (e) { /* 接口不在 / 写失败：静默跳过 */ }',
      '}',
      'async function 画() {',
      '  let st = {};',
      '  try { st = await api.variables.getState(); } catch (e) {}',
      '  const 行 = 拍平(st, "");',
      '  /* 先按契合度补正好感，再按门槛封顶，最后用地板兜心墙。',
      '     地板是按好感分段的，必须拿「补正 + 封顶」之后的好感去查。 */',
      '  if (!Object.hasOwn(st, "*Gal关系结算")) {',
      '    await 修好感(行);',
      '    await 封顶(行);',
      '    await 补地板(行);',
      '  }',
      '  const 轴 = 找(行, "好感度_"), 墙 = 找(行, "心墙_");',
      '  const 日 = 行.filter((r) => r[2] === "story_day")[0] || null;',
      '  const 轴值 = 轴 ? 是数(轴[1]) : null, 墙值 = 墙 ? 是数(墙[1]) : null;',
      '  const 名 = document.getElementById("gh-name");',
      '  if (名) 名.textContent = 轴 ? String(轴[2]).replace(/^好感度_/, "") : (角 || "状态");',
      '  const 域A = 常 && 常.轴域, 域W = 常 && 常.墙域;',
      '  const 轴百 = (轴值 == null || !域A) ? 0 : Math.max(0, Math.min(100, Math.round((轴值 - 域A.下限) / (域A.上限 - 域A.下限) * 100)));',
      '  const 墙百 = (墙值 == null || !域W || !域W.上限) ? 0 : Math.max(0, Math.min(100, Math.round(墙值 / 域W.上限 * 100)));',
      '  const ea = document.getElementById("gh-axis-i"); if (ea) ea.style.width = 轴百 + "%";',
      '  const wa = document.getElementById("gh-wall-i"); if (wa) wa.style.width = 墙百 + "%";',
      '  const 阶 = document.getElementById("gh-stage");',
      '  if (阶) {',
      '    const 新名 = 阶段名(轴值);',
      '    const 旧名 = 阶.getAttribute("data-阶段") || "";',
      '    if (旧名 && 旧名 !== "—" && 新名 && 新名 !== "—" && 旧名 !== 新名) {',
      '      /* 跨档：阶段名闪一下（阶段升级提示）；没有「可选演出」接口，这里只做界面提示 */',
      '      阶.className = "gh-stage on up";',
      '      setTimeout(() => { 阶.className = "gh-stage on"; }, 1100);',
      '    } else {',
      '      阶.className = (轴值 != null && 新名 !== "—") ? "gh-stage on" : "gh-stage";',
      '    }',
      '    阶.textContent = 新名;',
      '    阶.setAttribute("data-阶段", 新名);',
      '  }',
      '  /* 玩家侧关系面板：只显示每个角色现在在哪个阶段（不露任何数值） */',
      '  const 关板 = document.getElementById("gh-rel");',
      '  if (关板) {',
      '    const 项们 = 行.filter((r) => String(r[2] || "").indexOf("好感度_") === 0);',
      '    关板.innerHTML = "";',
      '    if (项们.length > 1) {',
      '      项们.forEach((r) => {',
      '        const 人 = String(r[2]).replace(/^好感度_/, "");',
      '        const 盒2 = document.createElement("span"); 盒2.className = "gh-rel-i";',
      '        const nb = document.createElement("b"); nb.textContent = 人;',
      '        const ni = document.createElement("i"); ni.textContent = 阶段名(是数(r[1]));',
      '        盒2.appendChild(nb); 盒2.appendChild(ni); 关板.appendChild(盒2);',
      '      });',
      '    }',
      '  }',
      '  /* 具体分数只在悬停时浮出（《数值系统·总规范》⑨） */',
      '  const 轴行 = document.getElementById("gh-axis"); if (轴行) 轴行.setAttribute("title", 轴值 == null ? "" : ("好感度 " + 轴值));',
      '  const 墙行 = document.getElementById("gh-wall"); if (墙行) 墙行.setAttribute("title", 墙值 == null ? "" : ("心墙 " + 墙值));',
      '  const 日盒 = document.getElementById("gh-day"), 日n = document.getElementById("gh-day-n");',
      '  const d = 日 ? 是数(日[1]) : null;',
      '  if (日n) 日n.textContent = d == null ? "—" : String(d);',
      '  if (日盒) 日盒.setAttribute("title", d == null ? "卡里还没有 story_day 这个变量" : ("story_day = " + d));',
      '}',
      '/* ============================================================',
      '   **无条件先清掉烤进去的示例值。**',
      '   ------------------------------------------------------------',
      '   那两个宽度是「工作室 / 静态预览」用的示例值（取自生成物）。真卡里',
      '   必须是玩家自己的值，所以第一件事就是清空，再让 画() 去填。',
      '   **不能塞在条件里。** 宿主没给原生接口（只给兼容层），或者这段',
      '   脚本自己报错时，示例宽度会留在场上 —— 那是一个假的数字，',
      '   比显示「—」糟得多。',
      '   ============================================================ */',
      'function 清示例() {',
      '  const ea = document.getElementById("gh-axis-i"); if (ea) ea.style.width = "0%";',
      '  const wa = document.getElementById("gh-wall-i"); if (wa) wa.style.width = "0%";',
      '  const 阶 = document.getElementById("gh-stage"); if (阶) 阶.textContent = "—";',
      '  const 日n = document.getElementById("gh-day-n"); if (日n) 日n.textContent = "—";',
      '}',
      '清示例();',
      '画();',
      'api.events.on("messages.changed", 画);',
      'api.events.on("agent.run.finished", 画);'
  ];

  /* 与 `galgame套件.内嵌()` **同一个实现**：JSON 序列化 + 转义 <（防提前闭合 script）。
     两处必须一致 —— 不一致的表现是「角色名带尖括号时页面白屏」。 */
  function 内嵌(x) { return JSON.stringify(x == null ? null : x).replace(/</g, '\\u003c') }

  /**
   * 整段脚本。`选项 = { 角, 常 }`：
   *   角 = 角色名；常 = 数值常量（轴域/阶段/墙域/地板/门槛）
   * 这两样是**生成期插值**（原数组里那两行就是 `内嵌(角)` / `内嵌(常)`），
   * 所以源码必须带参数 —— 内嵌版与总页版传同一份，出来的字节才一样。
   */
  function 源码(选项) {
    var o = 选项 || {};
    var 填 = {
      '__角__': 'const 角 = ' + 内嵌(o.角 == null ? '' : o.角) + ';',
      '__常__': 'const 常 = ' + 内嵌(o.常 == null ? null : o.常) + ';'
    };
    return 行们.map(function (行) { return 填[行] || 行 }).join(String.fromCharCode(10));
  }

  /**
   * 自检：把生成的脚本当 JS 编译一遍（不执行）。
   * 为什么需要：这段脚本是**字符串**，语法错了不会在 Node 里报，
   * 而是到了玩家浏览器里「整块不生效」—— 表现是状态栏一片灰。
   */
  function 自检() {
    var 错 = [];
    try { new Function(源码({ 角: '测试', 常: {} })) }
    catch (e) { 错.push('脚本语法错：' + ((e && e.message) || e)) }
    if (行们.length < 100) 错.push('行数异常（' + 行们.length + ' 行）');
    return 错;
  }

  var API = { 源码: 源码, 自检: 自检, 转义: 内嵌, 行们: 行们 };
  try { if (根) 根.日常HUD = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})();
