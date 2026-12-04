/* ============================================================
   ele-cdp.mjs · 通过 CDP 操作 ElecKoi（不把窗口切到最顶层）
   ------------------------------------------------------------
   ElecKoi 带 --remote-debugging-port=9222 起来之后，
   就能用它做三件事：

     · 看界面（DOM / 文字）
     · **截图**（Page.captureScreenshot —— 窗口最小化也能截！）
     · 点按钮、填输入框（真的操作，不是模拟）

   为什么要走 CDP 而不是屏幕截图：
   屏幕截图得把窗口切到前台，用户明确说过「尽量不要把窗口切到最顶层」。
   CDP 截的是渲染器，窗口最小化着也能截。

   用法：node ele-cdp.mjs <表达式>     ← 跑一段 JS 并打印结果
         node ele-cdp.mjs --shot 文件.png
         node ele-cdp.mjs --dom
   ============================================================ */
import fs from "node:fs";

const 口 = 9222;

async function 连() {
  const j = await (await fetch(`http://127.0.0.1:${口}/json/list`)).json();
  const 页 = j.filter((x) => x.type === "page")[0];
  if (!页) throw new Error("没有 page 目标 —— ElecKoi 起来了但界面还没加载？");
  const ws = new WebSocket(页.webSocketDebuggerUrl);
  let 号 = 0;
  const 等 = new Map();
  ws.onmessage = (ev) => {
    let x; try { x = JSON.parse(String(ev.data)) } catch { return }
    if (x.id && 等.has(x.id)) { 等.get(x.id)(x); 等.delete(x.id) }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error("CDP 连不上")), 8000) });
  const 发 = (m, p = {}) => new Promise((res) => {
    const id = ++号;
    等.set(id, res);
    ws.send(JSON.stringify({ id, method: m, params: p }));
    setTimeout(() => { if (等.has(id)) { 等.delete(id); res({ 超时: true }) } }, 30000);
  });
  await 发("Runtime.enable");
  await 发("Page.enable");
  return { ws, 发 };
}

async function 跑(表达式) {
  const { ws, 发 } = await 连();
  const r = await 发("Runtime.evaluate", { returnByValue: true, expression: 表达式, awaitPromise: true });
  ws.close();
  if (r.exceptionDetails) {
    throw new Error(String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 500));
  }
  return r.result?.result?.value;
}

async function 截图(到) {
  const { ws, 发 } = await 连();
  const r = await 发("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  ws.close();
  if (!r.result?.data) throw new Error("截图失败：" + JSON.stringify(r).slice(0, 200));
  fs.writeFileSync(到, Buffer.from(r.result.data, "base64"));
  return fs.statSync(到).size;
}

const 参 = process.argv.slice(2);
if (参[0] === "--shot") {
  const 字节 = await 截图(参[1]);
  console.log("SHOT " + 参[1] + " " + Math.round(字节 / 1024) + "KB");
} else if (参[0] === "--dom") {
  const 文2 = await 跑(`(function(){
    function 走(el, 深) {
      if (深 > 4) return '';
      var s = '';
      for (var i = 0; i < Math.min(el.children.length, 10); i++) {
        var c = el.children[i];
        var t = (c.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 40);
        var 类 = (c.className && typeof c.className === 'string') ? '.' + c.className.split(' ').slice(0,2).join('.') : '';
        s += '  '.repeat(深) + '<' + c.tagName.toLowerCase() + (c.id ? '#'+c.id : '') + 类 + '> ' + t + '\\n';
        s += 走(c, 深+1);
      }
      return s;
    }
    return 走(document.body, 0).slice(0, 3000);
  })()`);
  console.log(String(文2));
} else if (参[0] === "--file") {
  /* 表达式写在文件里 —— 命令行转义太容易出错，中文和引号都会被吃掉。 */
  const 式 = fs.readFileSync(参[1], "utf8");
  const 果 = await 跑(式);
  console.log(typeof 果 === "string" ? 果 : JSON.stringify(果, null, 2));
} else if (参[0]) {
  console.log(JSON.stringify(await 跑(参.join(" ")), null, 2));
} else {
  console.log("用法：node ele-cdp.mjs <表达式> | --shot 文件.png | --dom");
}
