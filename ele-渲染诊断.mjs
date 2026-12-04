#!/usr/bin/env node
/* ============================================================
   ele-渲染诊断.mjs · 照 ElecKoi 的算法复刻，看真卡被判成什么
   ------------------------------------------------------------
   **这是为了让「为什么没渲染」变成可复现的实验**，不是猜。

   源码依据（都在 app.asar 里，逐行抄的）：
     product-shared/src/foundation/richMessage.ts
     product-shared/src/foundation/regex/RegexRuleProcessor.ts
     dsh-product-data/src/domain/conversations/MessageDisplayProjector.ts

   跑法：node ele-渲染诊断.mjs <卡.json> [第几段开场白]
   ============================================================ */
import fs from "node:fs";

/* ---------- 从 richMessage.ts 抄的 ---------- */
const explicitRichMarker = /<!--\s*eleckoi\s*:\s*rich\s*-->/i;
const richReplacementStartMarker = "<!-- eleckoi:rich-replacement:start -->";
const richReplacementEndMarker = "<!-- eleckoi:rich-replacement:end -->";
const richReplacementStart = /<!--\s*eleckoi\s*:\s*rich-replacement\s*:\s*start\s*-->/i;
const htmlDocumentMarker = /(?:<!doctype\s+html\b|<(?:html|head|body)(?:\s|>))/is;
const htmlDocumentClose = /<\/(?:body|html)\s*>/is;
const scriptOrStyleBlock = /<(script|style)(?:\s[^>]*)?>.*?<\/\1\s*>/is;
const pairedInteractiveElement = /<(div|section|article|main|header|footer|nav|aside|table|form|button|details|dialog|canvas)[^>]*>[\s\S]*?<\/\1\s*>/is;
const styledElement = /<(?:a|abbr|address|article|aside|b|blockquote|body|button|canvas|caption|code|custom-style|dd|details|dfn|dialog|div|dl|dt|em|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|i|iframe|img|input|ins|kbd|label|legend|li|main|mark|meter|nav|ol|optgroup|option|output|p|picture|pre|progress|q|ruby|s|samp|section|select|small|source|span|strong|style|sub|summary|sup|table|tbody|td|textarea|tfoot|th|thead|time|tr|u|ul|var|video)(?:\s[^>]*)?>/is;

function maskMarkdownFencedCode(source) {
  let output = "", fenceCharacter = "", fenceLength = 0, lineStart = 0;
  while (lineStart < source.length) {
    const newlineIndex = source.indexOf("\n", lineStart);
    const lineEnd = newlineIndex < 0 ? source.length : newlineIndex;
    const line = source.slice(lineStart, lineEnd);
    let prefixLength = 0;
    while (prefixLength < line.length && prefixLength < 3 && /[ \t]/.test(line[prefixLength] ?? "")) prefixLength += 1;
    const candidate = line.slice(prefixLength);
    const marker = candidate[0] ?? "";
    const markerLength = marker === "`" || marker === "~" ? candidate.match(new RegExp("^\\" + marker + "+"))?.[0].length ?? 0 : 0;
    if (!fenceCharacter && markerLength >= 3) { fenceCharacter = marker; fenceLength = markerLength; output += " ".repeat(line.length) }
    else if (fenceCharacter && marker === fenceCharacter && markerLength >= fenceLength && !candidate.slice(markerLength).trim()) { fenceCharacter = ""; fenceLength = 0; output += " ".repeat(line.length) }
    else output += fenceCharacter ? " ".repeat(line.length) : line;
    if (newlineIndex >= 0) { output += "\n"; lineStart = newlineIndex + 1 } else lineStart = source.length;
  }
  return output;
}
function detectRawRichMessageKind(source) {
  if (!source.includes("<") || !source.includes(">")) return null;
  const candidate = source.trim();
  if (!candidate) return null;
  if (htmlDocumentMarker.test(candidate)) return "full-document";
  if (explicitRichMarker.test(candidate) || scriptOrStyleBlock.test(candidate) || pairedInteractiveElement.test(candidate) || styledElement.test(candidate)) return "fragment";
  return null;
}
function singleOuterMarkdownFenceContent(source) {
  const trimmed = source.trim();
  const firstLineEnd = trimmed.indexOf("\n");
  if (firstLineEnd < 0) return null;
  const opening = trimmed.slice(0, firstLineEnd).trimStart();
  const marker = opening[0];
  if (marker !== "`" && marker !== "~") return null;
  const markerLength = opening.match(new RegExp("^\\" + marker + "+"))?.[0].length ?? 0;
  if (markerLength < 3) return null;
  const lastLineStart = trimmed.lastIndexOf("\n") + 1;
  if (lastLineStart <= firstLineEnd) return null;
  const closing = trimmed.slice(lastLineStart).trim();
  const closingLength = closing.match(new RegExp("^\\" + marker + "+"))?.[0].length ?? 0;
  if (closingLength < markerLength || closing.slice(closingLength).trim()) return null;
  return trimmed.slice(firstLineEnd + 1, lastLineStart).trim();
}
function decorateRichDisplayReplacement(replacement) {
  if (richReplacementStart.test(replacement)) return replacement;
  const fenced = singleOuterMarkdownFenceContent(replacement);
  const richSource = fenced && detectRawRichMessageKind(fenced) ? fenced
    : detectRichMessageDocument(replacement) ? replacement : null;
  if (!richSource) return replacement;
  return "\n" + richReplacementStartMarker + "\n" + richSource + "\n" + richReplacementEndMarker + "\n";
}
function detectRichMessageDocument(source) {
  if (!source.includes("<") || !source.includes(">")) return null;
  const candidate = maskMarkdownFencedCode(source).trim();
  if (!candidate) return null;
  if (explicitRichMarker.test(candidate)) return { source, kind: "fragment" };
  if (htmlDocumentMarker.test(candidate)) return { source, kind: "full-document" };
  if (scriptOrStyleBlock.test(candidate) || pairedInteractiveElement.test(candidate) || styledElement.test(candidate)) return { source, kind: "fragment" };
  return null;
}
function detectFrontendFencedPresentation(source, streaming) {
  const parts = []; let cursor = 0, scan = 0, partIndex = 0, found = false;
  while (scan < source.length) {
    const openingLineFeed = source.indexOf("\n", scan);
    const openingLineEnd = openingLineFeed < 0 ? source.length : openingLineFeed;
    const openingLine = source.slice(scan, openingLineEnd).replace(/\r$/, "");
    const opening = /^(?: {0,3})(`{3,}|~{3,})[^\r\n]*$/.exec(openingLine);
    if (!opening) { scan = openingLineFeed < 0 ? source.length : openingLineFeed + 1; continue }
    const openingMarker = opening[1], marker = openingMarker[0], markerLength = openingMarker.length;
    const contentStart = openingLineFeed < 0 ? source.length : openingLineFeed + 1;
    let closingStart = -1, closingEnd = -1, lineStart = contentStart;
    while (lineStart < source.length) {
      const lineFeed = source.indexOf("\n", lineStart);
      const lineEnd = lineFeed < 0 ? source.length : lineFeed;
      const line = source.slice(lineStart, lineEnd).replace(/\r$/, "");
      const closing = /^(?: {0,3})(`+|~+)[ \t]*$/.exec(line);
      const closingMarker = closing?.[1];
      if (closingMarker?.[0] === marker && closingMarker.length >= markerLength) { closingStart = lineStart; closingEnd = lineFeed < 0 ? source.length : lineFeed + 1; break }
      lineStart = lineFeed < 0 ? source.length : lineFeed + 1;
    }
    if (closingStart < 0) break;
    const fencedSource = source.slice(contentStart, closingStart).trim();
    const isCompleteFrontend = detectRawRichMessageKind(fencedSource) === "full-document" && (!streaming || htmlDocumentClose.test(fencedSource));
    if (isCompleteFrontend) {
      parts.push({ kind: "rich", doc: fencedSource });
      cursor = closingEnd; found = true;
    }
    scan = closingEnd;
  }
  return found ? parts : null;
}
function detectMarkedPresentation(source) {
  const startPattern = /<!--\s*eleckoi\s*:\s*rich-replacement\s*:\s*start\s*-->/gi;
  const endPattern = /<!--\s*eleckoi\s*:\s*rich-replacement\s*:\s*end\s*-->/gi;
  let cursor = 0, found = false; const parts = [];
  while (cursor < source.length) {
    startPattern.lastIndex = cursor;
    const start = startPattern.exec(source);
    if (!start) break;
    const contentStart = startPattern.lastIndex;
    endPattern.lastIndex = contentStart;
    const end = endPattern.exec(source);
    if (!end) return null;
    found = true;
    const richSource = source.slice(contentStart, end.index).trim();
    parts.push({ kind: "rich", doc: richSource, marked: true });
    cursor = endPattern.lastIndex;
  }
  return found ? parts : null;
}
function detectPresentation(source, streaming) {
  const marked = detectMarkedPresentation(source);
  if (marked) return { 路: "① 标记", parts: marked };
  const fenced = detectFrontendFencedPresentation(source, streaming);
  if (fenced) return { 路: "② 围栏", parts: fenced };
  return { 路: "③ 都没有", parts: null };
}

/* ---------- 从 RegexRuleProcessor.ts 抄的 ---------- */
function parsePattern(pattern) {
  const t = String(pattern).trim();
  if (t.length >= 3 && t.startsWith("/")) {
    const closing = t.lastIndexOf("/");
    if (closing > 0) return { body: t.slice(1, closing), flags: t.slice(closing + 1) };
  }
  return { body: t, flags: "" };
}
function compile(rule) {
  const p = parsePattern(rule.pattern);
  const 认 = new Set(["d","g","i","m","s","u","v","y"]);
  const flags = [...p.flags].filter((f) => 认.has(f)).join("");
  return new RegExp(p.body, flags);
}
function 取替换(match, source, trimStrings) {
  const trim = (v) => (trimStrings || []).reduce((r, t) => (t ? r.split(t).join("") : r), v);
  return source.replace(/\$\$|\$&|\$<([^>]+)>|\$(\d+)|\{\{match\}\}/gi, (token, gn, gi) => {
    if (token === "$$") return "$";
    if (token === "$&" || token.toLowerCase() === "{{match}}") return trim(match[0]);
    if (gn !== undefined) return trim(match.groups?.[gn] ?? "");
    return trim(match[Number(gi)] ?? "");
  });
}
function transform(text, rules, target, depth) {
  const 活 = rules.filter((r) => r.enabled !== false && String(r.pattern || "").trim() && (r.targets || []).includes(target)
    && (depth === undefined || ((r.minDepth == null || r.minDepth < 0 || depth >= r.minDepth) && (r.maxDepth == null || r.maxDepth < 0 || depth <= r.maxDepth))));
  const 护 = [];
  for (const rule of 活) {
    const re = compile(rule);
    const 全 = re.global;
    let out = "", cursor = 0, matched = false;
    if (全) {
      for (let m = re.exec(text); m; m = re.exec(text)) {
        matched = true;
        const 替0 = 取替换(m, String(rule.replacement ?? ""), rule.trimStrings);
        const 装 = decorateRichDisplayReplacement(替0);
        const 用 = 装 !== 替0 ? (() => { const i = 护.push(装) - 1; return "\uE000eleckoi-regex:" + i + ":\uE001" })() : 装;
        out += text.slice(cursor, m.index) + 用;
        cursor = m.index + m[0].length;
        if (m[0].length === 0) re.lastIndex += 1;
      }
      if (matched) text = out + text.slice(cursor);
    } else {
      const m = re.exec(text);
      if (m) {
        const 替0 = 取替换(m, String(rule.replacement ?? ""), rule.trimStrings);
        const 装 = decorateRichDisplayReplacement(替0);
        const 用 = 装 !== 替0 ? (() => { const i = 护.push(装) - 1; return "\uE000eleckoi-regex:" + i + ":\uE001" })() : 装;
        text = text.slice(0, m.index) + 用 + text.slice(m.index + m[0].length);
      }
    }
  }
  if (护.length) text = text.replace(/\uE000eleckoi-regex:(\d+):\uE001/g, (t, i) => 护[Number(i)] ?? t);
  return text;
}

/* ---------- 跑 ---------- */
const 卡路 = process.argv[2];
const 第几段 = Number(process.argv[3] || 0);
const j = JSON.parse(fs.readFileSync(卡路, "utf8"));
const 规 = j.regex_rules || [];

const lib = JSON.parse(j.setting_library || "{}");
const 条 = (((lib.versions || [])[0] || {}).entries || []);
const 开 = 条.filter((e) => e.kind === "opening")[0];
const 段 = (开 && 开.opening_messages) || [];
const 原文 = String((段[第几段] || 段[0] || {}).content || "");

console.log("卡：" + 卡路);
console.log("开场白第 " + 第几段 + " 段（" + 原文.length + " 字）");
console.log("正则 " + 规.length + " 条");
console.log("");
console.log("═══ 原文头 6 行 ═══");
原文.split("\n").slice(0, 6).forEach((l, i) => console.log("  " + (i + 1) + "| " + l.slice(0, 100)));

console.log("");
console.log("═══ 逐条正则：它的替换本身「能被认出来」吗 ═══");
for (const r of 规) {
  const 替 = String(r.replacement || "");
  const 装 = decorateRichDisplayReplacement(替);
  const 认 = 装 !== 替;
  const 围栏 = (替.match(/^`{3,}/m) ? 1 : 0) + ((替.match(/^`{3,}[ \t]*$/m) ? 1 : 0));
  console.log("  " + String(r.name).slice(0, 24).padEnd(26) +
    "替换 " + String(替.length).padStart(6) + " 字　" +
    (认 ? "★ 认出来了（会被保护）" : "· 没认出来（原样留在文本里）") +
    "　围栏行 " + ((替.match(/^`{3,}.*$/gm) || []).length));
}

console.log("");
console.log("═══ 走一遍 display 管线（AiOutput）═══");
const 变后 = transform(原文, 规, "AiOutput", undefined);
console.log("  变换后 " + 变后.length + " 字");
const 首 = 变后.slice(0, 90).replace(/\n/g, " ⏎ ");
const 尾 = 变后.slice(-90).replace(/\n/g, " ⏎ ");
console.log("  头：" + 首);
console.log("  尾：" + 尾);
console.log("");
console.log("  有没有围栏开：" + /^`{3,}/m.test(变后));
console.log("  有没有围栏闭：" + /^`{3,}[ \t]*$/m.test(变后));
console.log("  有没有 rich 标记：" + 变后.includes("eleckoi:rich-replacement"));

/* 顺手把变换后的原文落盘 —— 拿去用真解析器验结构 */
try {
  const 出位 = process.argv.indexOf("--写出");
  if (出位 > 0 && process.argv[出位 + 1]) {
    fs.writeFileSync(process.argv[出位 + 1], 变后, "utf8");
    console.log("");
    console.log("写出变换结果：" + process.argv[出位 + 1] + "（" + 变后.length + " 字）");
  }
} catch (e) { console.log("写不出来：" + e.message) }

console.log("");
console.log("═══ ElecKoi 会把它判成什么 ═══");
for (const 流式 of [false, true]) {
  const 果 = detectPresentation(变后, 流式);
  console.log("  " + (流式 ? "（流式中）" : "（已完成）") + " → " + 果.路 + (果.parts ? "，富消息 " + 果.parts.length + " 块" : "，**当普通 markdown 显示**"));
  if (果.parts) console.log("       文档 " + 果.parts[0].doc.length + " 字，头：" + 果.parts[0].doc.slice(0, 60).replace(/\n/g, " "));
}
