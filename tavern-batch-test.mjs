#!/usr/bin/env node
/* ============================================================
   一张酒馆卡 → ElecKoi：**基础转换**逐项对账
   ------------------------------------------------------------
   用法：node tavern-batch-test.mjs "卡的路径.png" [端口]

   这不是「挑几张特别的试试」，是把**最基础的每一件**都数一遍：
     世界书条数 / 开场白段数 / 正则条数 / 角色卡那些字段 / 封面图
     → 导进来对不对 → 导出去还在不在 → 能不能再导回来

   输出 JSON，好逐张攒着横向比。
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const 卡路径 = process.argv[2];
const 口 = Number(process.argv[3] || 7500);
const R = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const 睡 = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 读原卡（PNG 里的 chara / ccv3） ---------- */
function png读文本(buf) {
  const out = {};
  let i = 8;
  while (i + 8 <= buf.length) {
    const 长 = buf.readUInt32BE(i);
    const 型 = buf.toString("latin1", i + 4, i + 8);
    const 体 = buf.subarray(i + 8, i + 8 + 长);
    if (型 === "tEXt") { const z = 体.indexOf(0); if (z >= 0) out[体.toString("latin1", 0, z)] = 体.toString("latin1", z + 1) }
    else if (型 === "iTXt") {
      const z = 体.indexOf(0);
      if (z >= 0) { const 关 = 体[z + 1]; const z2 = 体.indexOf(0, z + 3);
        if (z2 >= 0) { const 文2 = 体.subarray(z2 + 1); out[体.toString("latin1", 0, z)] = 关 ? zlib.inflateSync(文2).toString("utf8") : 文2.toString("utf8") } }
    }
    i += 12 + 长;
    if (型 === "IEND") break;
  }
  return out;
}
import zlib from "node:zlib";

const 原 = (() => {
  const t = png读文本(fs.readFileSync(卡路径));
  const j = JSON.parse(Buffer.from((t["ccv3"] || t["chara"] || "").trim(), "base64").toString("utf8"));
  const d = j.data || {};
  const e = d.extensions || {};
  return {
    名: String(d.name || ""),
    世界书: (d.character_book?.entries || []).length,
    禁用: (d.character_book?.entries || []).filter((x) => x.enabled === false).length,
    空正文: (d.character_book?.entries || []).filter((x) => !String(x.content || "").trim()).length,
    开场: 1 + (d.alternate_greetings || []).length,
    正则: (e.regex_scripts || e.piupiu_regex?.scripts || []).length,
    六字段: ["description", "personality", "scenario", "mes_example", "system_prompt", "post_history_instructions"]
      .filter((k) => String(d[k] || "").trim()).length,
    有源: fs.existsSync(卡路径),
  };
})();

/* ---------- 建临时工程 ---------- */
const 试 = "__单卡测__";
const 目 = path.join(R, "projects", 试);
try { fs.rmSync(目, { recursive: true, force: true }) } catch {}
for (const d of ["vault", "media", "runtime"]) fs.mkdirSync(path.join(目, d), { recursive: true });
fs.writeFileSync(path.join(目, "vault", "card.json"), "{}", "utf8");

const 服 = spawn(process.execPath, ["server.mjs", "--no-open", "--project", 试],
  { cwd: R, env: { ...process.env, PORT: String(口) }, stdio: "ignore", windowsHide: true });

const 果 = { 卡: path.basename(卡路径), 原, 错: [] };
try {
  let 通 = false;
  for (let k = 0; k < 40; k++) { await 睡(500); try { 通 = (await fetch(`http://127.0.0.1:${口}/api/state`, { signal: AbortSignal.timeout(2000) })).ok; if (通) break } catch {} }
  if (!通) { 果.错.push("服务没起来"); throw new Error("服务没起来"); }

  /* ① 导入 */
  const t0 = Date.now();
  const r = await fetch(`http://127.0.0.1:${口}/api/tavern`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ fileName: path.basename(卡路径), png: fs.readFileSync(卡路径).toString("base64"), commit: true }),
    signal: AbortSignal.timeout(280000),
  });
  const 导 = await r.json();
  果.导入用时s = Number(((Date.now() - t0) / 1000).toFixed(1));
  果.导入 = { ok: 导.ok, 条目: 导.written, 开场: 导.openings, 正则: 导.rules, 主图: 导.主图 || "" };
  if (!导.ok) { 果.错.push("导入失败：" + 导.error); throw new Error("导入失败"); }

  /* ② 盘上对账 */
  await 睡(1200);
  const 条目录 = path.join(目, "vault", "entries");
  let 条目文件 = 0;
  const 走 = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) 走(p); else if (f.endsWith(".md")) 条目文件 += 1 } };
  if (fs.existsSync(条目录)) 走(条目录);
  果.条目文件 = 条目文件;

  const rp = path.join(目, "vault", "regex.json");
  const 规 = fs.existsSync(rp) ? (JSON.parse(fs.readFileSync(rp, "utf8")).rules || []) : [];
  果.正则盘上 = 规.length;
  /* placement 翻译对不对 —— 拿原卡的 placement 反推该是什么 */
  果.目标分布 = {};
  规.forEach((x) => (x.targets || []).forEach((t) => { 果.目标分布[t] = (果.目标分布[t] || 0) + 1 }));

  const op = path.join(目, "vault", "openings.json");
  if (fs.existsSync(op)) 果.开场盘上 = (JSON.parse(fs.readFileSync(op, "utf8")).items || []).length;

  /* 封面图 */
  const md = path.join(目, "media");
  果.素材数 = fs.existsSync(md) ? fs.readdirSync(md).length : 0;

  /* ③ 导出 */
  const t1 = Date.now();
  const 出 = await (await fetch(`http://127.0.0.1:${口}/api/export?format=json&download=1`, { signal: AbortSignal.timeout(280000) })).text();
  果.导出用时s = Number(((Date.now() - t1) / 1000).toFixed(1));
  果.导出KB = Math.round(出.length / 1024);
  const 卡 = JSON.parse(出);

  /* ④ 导出结果对账 */
  const lib = JSON.parse(卡.setting_library || "{}");
  const 出条目 = (((lib.versions || [])[0] || {}).entries || []);
  果.导出条目 = 出条目.length;
  果.导出正则 = (卡.regex_rules || []).length;
  果.导出开场 = 出条目.filter((e) => e.kind === "opening").length;
  果.导出角色 = !!卡.character;

  /* ⑤ **往返**：把导出的卡再导回来。
        **走 /api/import 不是 /api/tavern** —— 前端就是这么分的
        （media.js：明显是本工具的卡 → 试本工具；否则 → 试酒馆）。
        我第一版拿 /api/tavern 调，回了个 ok:false，那是**我调错接口**。 */
  try {
    const r2 = await fetch(`http://127.0.0.1:${口}/api/import`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ card: 卡, commit: false }),
      signal: AbortSignal.timeout(280000),
    });
    const 导2 = await r2.json();
    /* **字段名是 summary + entries** —— 我第一版读的 library.entries 根本不存在，
       于是「往返掉了条目」是**我自己的假警报**。 */
    if (导2.ok) {
      const s = 导2.summary || {};
      const 条 = 导2.entries || [];
      果.回环 = { ok: true, 条目: 条.length, 摘要条目: s.entries, 摘要开场: s.openings, 摘要正则: s.rules,
        摘要变量: s.variables, 摘要素材: s.assets, 卡名: s.character };
    } else 果.回环 = { ok: false, 错: String(导2.error || "").slice(0, 90) };
  } catch (e) { 果.回环 = { ok: false, 错: String(e.message).slice(0, 90) } }

  /* ⑥ 变量源 */
  const mv = path.join(目, "vault", ".tavern-mvu.json");
  果.有变量源 = fs.existsSync(mv);
  if (果.有变量源) {
    const 源 = JSON.parse(fs.readFileSync(mv, "utf8"));
    果.变量源 = { 显式: !!源.显式变量, initVar: !!源.initVar, schema: String(源.schema原文 || "").length,
      更新规则: String(源.更新规则原文 || "").length, 开场内联: (源.开场内联 || []).length };
  }

  /* ---------- 对账 ---------- */
  /* ============================================================
     **该进来的 = 世界书 − 禁用（+ 角色卡字段变成的那几条）。**
     ------------------------------------------------------------
     我第一版还减了「空正文」，于是每张有空白条目的卡都报「少了 N 条」。
     实测对完才发现：**空正文的条目是会进来的** ——
     道渊 356−38=318，进来 319（多的一条是「角色描述」）✓。
     也就是说「空正文」不该从预期里扣掉。
     （留个记录：空白条目进不进来是个可以商量的事，
      但**现在这样做和预期一致**，不是 bug。）
     ============================================================ */
  果.该进 = 原.世界书 - 原.禁用;
  /* 进来多少 = 该进的 + 「角色卡字段」那几条（0~6 条），所以给一段余地。 */
  if (导.written < 果.该进) {
    果.错.push(`条目少了：世界书 ${原.世界书} 条里，${原.禁用} 条是禁用的，该进 ${果.该进} 条，只写进来 ${导.written} 条`);
  }
  if (导.written > 果.该进 + 8) {
    果.错.push(`条目多出来了：该进 ${果.该进} 条，实际 ${导.written} 条（多 ${导.written - 果.该进} 条）`);
  }
  if (导.rules !== 原.正则) 果.错.push(`正则数不对：原卡 ${原.正则} 条，导进来 ${导.rules} 条`);
  if (果.开场盘上 !== undefined && 果.开场盘上 < 原.开场) 果.错.push(`开场白少了：原卡 ${原.开场} 段，只进来 ${果.开场盘上} 段`);
  if (果.素材数 === 0) 果.错.push("封面图没存下来（media 目录是空的）");
  if (果.导出正则 !== 果.正则盘上) 果.错.push(`导出的正则数对不上：盘上 ${果.正则盘上}，导出 ${果.导出正则}`);
  if (果.回环 && 果.回环.ok) {
    /* 往返该把条目原样读回来。**注意开头的数**：导出条目是设定库里的条数，
       回环读的是解码出来的条数 —— 两边该一样。 */
    /* ============================================================
       **导出条的构成：普通条目 + 「开场白条目」那一条。**
       ------------------------------------------------------------
       开场白在设定库里是**一条 kind='opening' 的条目**，
       里面装着 N 段开场白（opening_messages）。
       /api/import 回的时候把开场白**单列**了（summary.openings 是**段数**，
       entries 列表里只有普通条目）—— 所以：

         回环条目 == 导出条目 − (导出开场段数 > 0 ? 1 : 0)

       我第一版直接拿两个数比，于是每张卡都报「往返掉了 1 条」。
       **假的。** 差的那一条就是开场白那条自己。
       ============================================================ */
    const 出条 = 果.导出条目, 回条 = 果.回环.条目;
    const 开场条 = 果.导出开场 > 0 ? 1 : 0;
    if (回条 !== 出条 - 开场条) {
      果.错.push(`往返条目对不上：导出 ${出条} 条（含开场白 ${开场条} 条），回环该是 ${出条 - 开场条} 条，实际 ${回条} 条`);
    }
    if (果.回环.摘要条目 !== 回条) 果.错.push(`回环摘要和 entries 对不上：摘要 ${果.回环.摘要条目}，列表 ${回条}`);
    if (果.导出开场 > 0 && 果.回环.摘要开场 !== 果.导入.开场) {
      果.错.push(`往返开场白段数变了：导入时 ${j.导入.开场} 段，回环 ${果.回环.摘要开场} 段`);
    }
  } else if (果.回环) 果.错.push("往返失败：" + (果.回环.错 || "?"));
  if (!果.导出角色) 果.错.push("导出的卡里没有 character");
} catch (e) {
  if (!果.错.length) 果.错.push(String(e && e.message).slice(0, 160));
} finally {
  try { 服.kill() } catch {}
  await 睡(700);
  try { fs.rmSync(目, { recursive: true, force: true }) } catch {}
}

console.log(JSON.stringify(果));
