/* ============================================================
   ele-import.mjs · 通过 CDP 把 ElecKoi 格式的卡导进去
   ------------------------------------------------------------
   做法（不开系统文件对话框）：
     ① Page.setInterceptFileChooserDialog —— 让「点选文件」不再弹原生框
     ② 在界面上点「导入角色」→ 选来源 → 这时 input.click() 被截住
     ③ DOM.setFileInputFiles 直接把文件塞给那个 hidden input
     ④ 等预览出来 → 点「导入」

   这样窗口最小化着也能做，不用去抢前台。
   ============================================================ */
import fs from "node:fs";

const 卡们 = process.argv.slice(2);
if (!卡们.length) { console.log("用法：node ele-import.mjs 卡.json [卡2.json ...]"); process.exit(1) }

const 口 = 9222;
const j = await (await fetch(`http://127.0.0.1:${口}/json/list`)).json();
const 页 = j.filter((x) => x.type === "page")[0];
const ws = new WebSocket(页.webSocketDebuggerUrl);
let 号 = 0;
const 等 = new Map();
const 事件 = [];
ws.onmessage = (ev) => {
  let x; try { x = JSON.parse(String(ev.data)) } catch { return }
  if (x.id && 等.has(x.id)) { 等.get(x.id)(x); 等.delete(x.id); return }
  if (x.method) 事件.push(x.method);
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error("CDP 连不上")), 8000) });
const 发 = (m, p = {}) => new Promise((res) => {
  const id = ++号;
  等.set(id, res);
  ws.send(JSON.stringify({ id, method: m, params: p }));
  setTimeout(() => { if (等.has(id)) { 等.delete(id); res({ 超时: true }) } }, 60000);
});
const 跑 = async (e) => {
  const r = await 发("Runtime.evaluate", { returnByValue: true, expression: e, awaitPromise: true });
  if (r.exceptionDetails) return "!! " + String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300);
  return r.result?.result?.value;
};
const 睡 = (ms) => new Promise((r) => setTimeout(r, ms));

await 发("Runtime.enable");
await 发("Page.enable");
await 发("DOM.enable");
/* ① 截住文件选择 */
await 发("Page.setInterceptFileChooserDialog", { enabled: true });

const 报 = [];

/* ⓪ 确保站在「角色卡管理器」那一页 —— 不然按钮不在，
      脚本会去点别的（实测：跳进对话里了，导入白跑） */
const 到位 = await 跑(`(function(){
  /* 已经在管理器？ */
  if (document.querySelector('.character-manager-groups')) return '已经在管理器';
  /* 先切到角色列表 */
  var 轨 = null;
  Array.from(document.querySelectorAll('.rail-nav-button')).forEach(function(x){
    if ((x.getAttribute('title')||'').indexOf('角色列表') >= 0) 轨 = x;
  });
  if (轨) 轨.click();
  return '点了角色列表';
})()`);
报.push("到位：" + 到位);
await 睡(1800);
const 进 = await 跑(`(function(){
  if (document.querySelector('.character-manager-groups')) return '已在管理器';
  var b = document.querySelector('.character-manager-entry');
  if (!b) return 'X 找不到「角色卡管理器」入口（在：' + (document.body.innerText||'').replace(/\\s+/g,' ').slice(0,80) + '）';
  b.click();
  return 'OK 进了管理器';
})()`);
报.push("进管理器：" + 进);
await 睡(1800);

/* ① 先清场 —— 上一轮可能留了个对话框开着 */
await 跑(`(function(){
  var o = document.querySelector('.character-import-overlay');
  if (!o) return '无残留';
  var b = Array.from(o.querySelectorAll('button')).filter(function(x){ return (x.innerText||'').trim() === '取消' || x.getAttribute('aria-label') === '关闭' })[0];
  if (b) { b.click(); return '关了' }
  return '有对话框但没找到关闭钮';
})()`);
await 睡(700);

/* ② 打开导入对话框 */
let 开 = await 跑(`(function(){
  var b = null;
  Array.from(document.querySelectorAll('button')).forEach(function(x){
    if ((x.innerText||'').trim() === '导入角色') b = x;
  });
  if (!b) return 'X 找不到「导入角色」按钮';
  b.click();
  return 'OK';
})()`);
报.push("打开对话框：" + 开);
await 睡(1200);

/* ③ 选来源（本项目角色卡 = 第一个） */
let 源 = await 跑(`(function(){
  var 列 = document.querySelectorAll('.character-import-source-list button');
  if (!列.length) {
    /* 已经在预览态了（上一轮留下的）—— 不算错 */
    return '已在预览态（跳过选来源）';
  }
  var 名 = Array.from(列).map(function(b){ return (b.innerText||'').replace(/\\s+/g,' ').trim().slice(0,20) });
  列[0].click();
  return 'OK 选了：' + 名[0] + '（共 ' + 列.length + ' 个：' + 名.join(' / ') + '）';
})()`);
报.push("选来源：" + 源);
await 睡(1000);

/* ④ 把文件塞进那个 hidden input */
const 文档 = await 发("DOM.getDocument", { depth: 1 });
const 根 = 文档.result?.root?.nodeId;
const 找 = await 发("DOM.querySelector", { nodeId: 根, selector: "input[type=file]" });
const 节 = 找.result?.nodeId;
if (!节) { 报.push("X 找不到 input[type=file]"); console.log(报.join("\n")); process.exit(1) }
const 绝对 = 卡们.map((p) => p.replace(/\\/g, "\\"));
const 塞 = await 发("DOM.setFileInputFiles", { nodeId: 节, files: 卡们 });
报.push("塞文件：" + (塞.error ? "X " + JSON.stringify(塞.error).slice(0, 160) : "OK " + 卡们.length + " 个"));
await 睡(2500);

/* ⑤ 看预览 */
let 预 = await 跑(`(function(){
  var 项 = document.querySelectorAll('.character-import-preview-item');
  var 文 = (document.body.innerText||'').replace(/\\s+/g,' ');
  return JSON.stringify({
    标题: (document.querySelector('#character-import-title')||{}).innerText || '',
    预览数: 项.length,
    预览: Array.from(项).map(function(e){ return { 文: (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,80), 是错: e.className.indexOf('is-error') >= 0 } }),
    导入钮: (function(){ var b = Array.from(document.querySelectorAll('button')).filter(function(x){ return (x.innerText||'').indexOf('导入') === 0 && x.className === 'primary' })[0]; return b ? b.innerText : null })(),
    错: (document.querySelector('.character-import-error')||{}).innerText || '',
    忙: !!document.querySelector('.character-import-busy'),
  }, null, 1);
})()`);
报.push("预览：" + 预);

/* ⑥ 点「导入」 */
const 有错 = (预 || "").indexOf('"是错": true') >= 0;
if (有错) {
  报.push("★ 有卡不可导 —— 不点了");
} else {
  const 点 = await 跑(`(function(){
    var b = Array.from(document.querySelectorAll('button')).filter(function(x){ return x.className === 'primary' && (x.innerText||'').indexOf('导入') === 0 })[0];
    if (!b) return 'X 没有导入钮';
    if (b.disabled) return 'X 导入钮是灰的';
    b.click();
    return 'OK 点了「' + b.innerText + '」';
  })()`);
  报.push("点导入：" + 点);
  await 睡(4000);

  /* ⑦ 看结果 */
  const 果 = await 跑(`(function(){
    var 文 = (document.body.innerText||'').replace(/\\s+/g,' ');
    return JSON.stringify({
      对话框还在: !!document.querySelector('.character-import-overlay'),
      错: (document.querySelector('.character-import-error')||{}).innerText || '',
      角色数: (文.match(/全部角色\\s*(\\d+)/)||[])[1] || null,
      卡片: Array.from(document.querySelectorAll('.character-contact-row')).map(function(e){return (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,24)}),
      文: 文.slice(0, 200),
    }, null, 1);
  })()`);
  报.push("结果：" + 果);
}

console.log(报.join("\n"));
ws.close();
