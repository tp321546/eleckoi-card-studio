#!/usr/bin/env node
/* ============================================================
   把 ka/ 里的酒馆卡批量转成 ElecKoi 格式
   ------------------------------------------------------------
   用法：node 转成ele卡.mjs <源目录> <输出目录>

   每张卡起一个**临时工程 + 临时服务**（工作室本来就是一个工程一个服务），
   导进去 → 导出成 ElecKoi 的 eleckoi.character-card JSON → 存下来。
   跑完把临时工程删干净，不碰任何真实工程。

   为什么不用现成工程：导出接口读的是**当前工程**，
   一批里塞多张卡会互相污染（条目会撞名、变量会打架）。
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const 源 = process.argv[2];
const 出到 = process.argv[3];
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const 睡 = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(出到, { recursive: true });
const 卡们 = fs.readdirSync(源).filter((f) => /\.png$/i.test(f)).sort();
const 果 = [];

let 口 = 7700;
for (const f of 卡们) {
  口 += 1;
  const 试 = "__转换临时__" + 口;
  const 目 = path.join(HERE, "projects", 试);
  try { fs.rmSync(目, { recursive: true, force: true }) } catch (e) {}
  for (const d of ["vault", "media", "runtime"]) fs.mkdirSync(path.join(目, d), { recursive: true });
  fs.writeFileSync(path.join(目, "vault", "card.json"), "{}", "utf8");

  const 服 = spawn(process.execPath, ["server.mjs", "--no-open", "--project", 试],
    { cwd: HERE, env: { ...process.env, PORT: String(口) }, stdio: "ignore", windowsHide: true });
  const t0 = Date.now();
  const 记 = { 卡: f, 口 };
  try {
    let 通 = false;
    for (let k = 0; k < 40; k++) { await 睡(400); try { 通 = (await fetch(`http://127.0.0.1:${口}/api/state`, { signal: AbortSignal.timeout(2000) })).ok; if (通) break } catch (e) {} }
    if (!通) throw new Error("服务没起来");
    记.起服s = Number(((Date.now() - t0) / 1000).toFixed(1));

    const t1 = Date.now();
    const 导 = await (await fetch(`http://127.0.0.1:${口}/api/tavern`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fileName: f, png: fs.readFileSync(path.join(源, f)).toString("base64"), commit: true }),
      signal: AbortSignal.timeout(280000),
    })).json();
    记.导入s = Number(((Date.now() - t1) / 1000).toFixed(1));
    if (!导.ok) throw new Error("导入失败：" + 导.error);
    记.条目 = 导.written; 记.开场 = 导.openings; 记.正则 = 导.rules;

    /* ============================================================
       **把变量认出来写进 variables.json —— 这一步以前一直缺。**
       ------------------------------------------------------------
       /api/tavern 只把来源存进 vault/.tavern-mvu.json，
       而导出读的是 vault/variables.json，
       中间「认出变量」那一步只在界面上有（跑在浏览器里）。
       不补这一步，导出的卡 initial_state 永远是 {}，
       玩家进去状态栏一片 ???。

       认变量.mjs 把 engine.js 载进 Node 直接调它的 mv转换
       —— engine.js 是纯函数，零浏览器 API，能原样跑。
       ============================================================ */
    try {
      const 变 = spawnSync(process.execPath, [path.join(HERE, '认变量.mjs'), 目],
        { cwd: HERE, encoding: 'utf8', maxBuffer: 1 << 24, windowsHide: true })
      const 行 = String(变.stdout || '').trim().split('\n').filter(Boolean)
      if (行.length) 记.变量 = 行[0]
      if (变.stderr && String(变.stderr).trim()) 记.变量错 = String(变.stderr).split('\n')[0].slice(0, 100)
    } catch (e) { 记.变量错 = String(e && e.message).slice(0, 100) }

    const t2 = Date.now();
    const 文2 = await (await fetch(`http://127.0.0.1:${口}/api/export?format=json&download=1`, { signal: AbortSignal.timeout(280000) })).text();
    记.导出s = Number(((Date.now() - t2) / 1000).toFixed(1));
    const 卡 = JSON.parse(文2);
    记.format = 卡.format;
    记.KB = Math.round(文2.length / 1024);

    const 名 = path.basename(f, ".png").replace(/^PiuPiuCard_/, "") + ".json";
    const 落 = path.join(出到, 名);
    fs.writeFileSync(落, 文2, "utf8");
    记.存成 = 名;
    记.总s = Number(((Date.now() - t0) / 1000).toFixed(1));
    记.好 = true;
  } catch (e) {
    记.好 = false;
    记.错 = String(e && e.message).slice(0, 120);
  } finally {
    try { 服.kill() } catch (e) {}
    await 睡(700);
    try { fs.rmSync(目, { recursive: true, force: true }) } catch (e) {}
  }
  果.push(记);
  console.log(JSON.stringify(记));
}

console.log("---");
console.log(JSON.stringify({ 共: 卡们.length, 成: 果.filter((x) => x.好).length, 明细: 果 }));
