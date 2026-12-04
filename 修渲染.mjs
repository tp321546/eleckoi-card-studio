#!/usr/bin/env node
/* ============================================================
   修卡的「重前端渲染」—— 通用修法
   ------------------------------------------------------------
   **病因（实测出来的，见 ele-渲染诊断.mjs）：**

   酒馆的重前端卡是**几条正则拼一份 HTML**：
     · 第一条把 <gal> 换成「开围栏 + 文档头」
     · 中间几条往里插片段（信息栏、对话数据…）
     · 最后一条把 </gal> 换成「文档尾 + 收围栏」

   而 ElecKoi 是**逐条**判断「这条的替换像不像完整 HTML」
   （richMessage.ts 的 decorateRichDisplayReplacement）。
   中间件单独看往往就像一段 HTML（有 <script>…</script> / <div>…</div>）
   → 被认成富消息、**打上标记并被保护**
   → 整份文档从中间被切开：前半段当代码、中间件当 iframe、后半段又当代码。

   **修法（不动 ElecKoi，只在转换时改替换文本）：**

     ① 把首尾的围栏行去掉（它俩本来就是为了让 ElecKoi 认出来）
     ② 给组里**每一条**的替换开头都加上
          <!-- eleckoi:rich-replacement:start -->
     ③ 给**最后一条**的替换结尾加上
          <!-- eleckoi:rich-replacement:end -->

   为什么每条都要加 start：decorateRichDisplayReplacement 第一句就是
     if (richReplacementStart.test(replacement)) return replacement
   —— **已经带标记的替换原样返回、不打自己的标记**。
   于是没有任何一条会被「保护」，文本原样串起来；
   而 detectMarkedPresentation 从**第一个 start 扫到第一个 end**，
   正好把整份文档圈成一块富消息。

   中间那几个 start 标记落到 HTML 里只是注释，无害。

   用法：node 修渲染.mjs <卡.json> [--写出 新卡.json]
   ============================================================ */
import fs from "node:fs";

const 起标记 = "<!-- eleckoi:rich-replacement:start -->";
const 止标记 = "<!-- eleckoi:rich-replacement:end -->";

/* 数一份文本里的围栏行：带 info string 的算「开」，光秃秃的算「闭」 */
function 数围栏(文本) {
  let 开 = 0, 闭 = 0;
  for (const m of String(文本 || "").matchAll(/^(`{3,}|~{3,})(.*)$/gm)) {
    if (String(m[2]).trim()) 开 += 1;
    else 闭 += 1;
  }
  return { 开, 闭 };
}

/* 去掉首尾那两行围栏 */
function 去首围栏(文本) {
  const 行 = String(文本).split("\n");
  const i = 行.findIndex((l) => /^(?: {0,3})(`{3,}|~{3,})\S/.test(l));
  if (i < 0) return 文本;
  /* 只在「它前面没别的内容」或者前面全是空白时才去掉 */
  if (行.slice(0, i).some((l) => l.trim())) return 文本;
  行.splice(i, 1);
  return 行.join("\n");
}
function 去尾围栏(文本) {
  const 行 = String(文本).split("\n");
  let i = -1;
  for (let k = 行.length - 1; k >= 0; k -= 1) {
    const l = 行[k];
    if (!l.trim()) continue;
    if (/^(?: {0,3})(`{3,}|~{3,})[ \t]*$/.test(l)) i = k;
    break;
  }
  if (i < 0) return 文本;
  行.splice(i, 1);
  return 行.join("\n");
}

export function 修渲染(卡) {
  const 规 = (卡 && 卡.regex_rules) || [];
  const 序 = 规.map((r, i) => ({ r, i })).sort((a, b) => (a.r.order || 0) - (b.r.order || 0));

  const 报 = { 组: 0, 改了几条: 0, 说明: [] };

  /* 找「围栏不配平」的头和尾 —— 那就是一组 */
  for (let a = 0; a < 序.length; a += 1) {
    const 甲 = 数围栏(序[a].r.replacement);
    if (!(甲.开 > 甲.闭)) continue;
    /* 从这条往后找第一个「闭多开少」的 */
    for (let b = a + 1; b < 序.length; b += 1) {
      const 乙 = 数围栏(序[b].r.replacement);
      if (!(乙.闭 > 乙.开)) continue;
      /* 找到了：[a, b] 是一组 */
      const 组 = 序.slice(a, b + 1);
      组.forEach((x, k) => {
        let 替 = String(x.r.replacement || "");
        if (k === 0) 替 = 去首围栏(替);
        if (k === 组.length - 1) 替 = 去尾围栏(替);
        /* 每条都加 start；最后一条再加 end */
        替 = 起标记 + "\n" + 替;
        if (k === 组.length - 1) 替 = 替 + "\n" + 止标记;
        x.r.replacement = 替;
        报.改了几条 += 1;
      });
      报.组 += 1;
      报.说明.push("「" + String(组[0].r.name) + "」→「" + String(组[组.length - 1].r.name) + "」共 " + 组.length + " 条");
      a = b;   /* 跳过这一组 */
      break;
    }
  }
  return 报;
}

/* ---- 命令行 ---- */
if (process.argv[1] && process.argv[1].endsWith("修渲染.mjs")) {
  const 入 = process.argv[2];
  const 出位 = process.argv.indexOf("--写出");
  const j = JSON.parse(fs.readFileSync(入, "utf8"));
  const 报 = 修渲染(j);
  console.log("组：" + 报.组 + "　改了 " + 报.改了几条 + " 条");
  报.说明.forEach((x) => console.log("  · " + x));
  if (出位 > 0 && process.argv[出位 + 1]) {
    fs.writeFileSync(process.argv[出位 + 1], JSON.stringify(j, null, 2), "utf8");
    console.log("写出：" + process.argv[出位 + 1]);
  }
}
