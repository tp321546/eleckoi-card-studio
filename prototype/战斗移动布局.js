/* Kimi 1126eac462e34e9e 原稿，Sol负责模块封装与实际父页验收补修。 */
(function (根) {
  'use strict';
  function 安装(root, options) {
    'use strict';
    const 根 = root && root.nodeType === 9 ? root.documentElement : root;
    const 有类 = 方法 => !!(根.classList && typeof 根.classList[方法] === 'function');
    if (!根 || !根.querySelector || !根.classList) {
      return { 刷新: function () {}, 销毁: function () {} };
    }
    const 旧实例 = 根.__btMobileLayoutV1;
    if (旧实例 && 旧实例.刷新 && 旧实例.销毁) return 旧实例;
  
    options = options || {};
    const 直显 = options.directMoves === true;
    const 文档 = 根.ownerDocument;
    const 窗口 = 文档.defaultView || (typeof window !== 'undefined' ? window : null);
    // 桌面四行操作区至少216px；低于800px时使用完整紧凑坞，避免33%行轨裁掉发送框。
    const 短高 = Math.max(480, Math.min(800, Number(options.shortHeight) || 799));
    const 底坞高 = Math.max(140, Math.min(200, Number(options.dockHeight) || 140));
    const 监听表 = [];
    let 已销毁 = false;
    let 编辑中 = false;
    let 抽屉开 = false;
    let 组成中 = false;
    let 最近发送 = 0;
    let 节流计时 = 0;
    let 焦点计时 = 0;
    let 上次高 = -1;
    let 上次顶 = -1;
  let 编辑曾压缩 = false;
  let 焦点禁开 = false;
  let 编辑前焦点 = null;
  let 编辑滚动 = [];
  let 滚动计时 = 0;
  
    function 查(选择器) {
      if (根.matches && 根.matches(选择器)) return 根;
      return 根.querySelector(选择器);
    }
    function 监听(目标, 名称, 处理, 选项) {
      if (!目标 || !目标.addEventListener) return;
      目标.addEventListener(名称, 处理, 选项);
      监听表.push([目标, 名称, 处理, 选项]);
    }
    function 延时(函数, 毫秒) {
      if (窗口 && 窗口.setTimeout) return 窗口.setTimeout(函数, 毫秒);
      return setTimeout(函数, 毫秒);
    }
    function 清延时(编号) {
      if (!编号) return;
      if (窗口 && 窗口.clearTimeout) 窗口.clearTimeout(编号);
      else clearTimeout(编号);
    }
    function 是紧凑() {
      const 视口 = 窗口 && 窗口.visualViewport;
      const 宽 = 窗口 && 窗口.innerWidth ? 窗口.innerWidth : 1024;
      const 高 = 视口 && 视口.height ? 视口.height : (窗口 && 窗口.innerHeight ? 窗口.innerHeight : 800);
      return 宽 <= 600 || 高 <= 短高;
    }
    function 同源外层() {
      const 表 = [];
      let 子窗口 = 窗口;
      while (子窗口 && 表.length < 8) {
        try {
          const 父窗口 = 子窗口.parent;
          const 框 = 子窗口.frameElement;
          if (!父窗口 || 父窗口 === 子窗口 || !框 || !父窗口.document) break;
          表.push({ 父窗口: 父窗口, 框: 框 });
          子窗口 = 父窗口;
        } catch (e) { break; }
      }
      return 表;
    }
    function 外底遮挡() {
      let 底 = 0;
      同源外层().forEach(function (层) {
        const 视口 = 层.父窗口.visualViewport;
        const 视高 = 视口 && Number(视口.height) || Number(层.父窗口.innerHeight) || 0;
        const 顶 = 视口 && Number(视口.offsetTop) || 0;
        if (视高 <= 0) return;
        const 矩形 = 层.框.getBoundingClientRect();
        底 = Math.max(底, 矩形.bottom - 顶 - 视高);
      });
      return Math.max(0, Math.round(底));
    }
    /* 紧凑排版不等于需要焦点上移。桌面即使窗口较矮，也不能点击输入框就
       把整卡顶走；只有窄屏或本层、同源外层 visualViewport 证实压缩了 80px 以上才允许。 */
    function 允许焦点上移() {
      const 视口 = 窗口 && 窗口.visualViewport;
      const 宽 = 窗口 && Number(窗口.innerWidth) || 1024;
      const 内高 = 窗口 && Number(窗口.innerHeight) || 800;
      const 视高 = 视口 && Number(视口.height) || 内高;
      return 宽 <= 760 || 内高 - 视高 > 80 || 外底遮挡() > 80;
    }
  
    const 样式 = 文档.createElement('style');
    样式.setAttribute('data-bt-mobile-layout', '');
    样式.textContent = `
  .bt-ml-editbar,.bt-ml-drawer-toggle{display:none}
  @media (max-width:600px),(max-height:${短高}px){
  #bt-shell.bt-ml-on.bt-shell:not([data-pk-opening]),.bt-ml-on .bt-shell:not([data-pk-opening]){position:relative;isolation:isolate;display:grid;grid-template-rows:minmax(0,1fr) auto!important;min-height:0}
  .bt-ml-on .bt-chat{min-height:0;overflow:auto}
  .bt-ml-on .bt-wrap{position:relative;min-height:${底坞高}px;min-width:0;overflow:visible}
  .bt-ml-on .bt-v2-head{flex-wrap:wrap;gap:6px;max-height:96px;max-width:100%;overflow:auto}
  .bt-ml-on .bt-top,.bt-ml-on .bt-v2-summary,.bt-ml-on .bt-v2-menu{flex-wrap:wrap;gap:4px;max-width:100%}
  .bt-ml-on .bt-v2-menu{max-height:64px;overflow:auto}
  .bt-ml-on .bt-v2-menu button,.bt-ml-on .bt-v2-summary>*{min-height:32px}
  .bt-ml-on .bt-side-me,.bt-ml-on .bt-side-foe,.bt-ml-on #bt-me,.bt-ml-on #bt-foe{min-height:44px}
  .bt-ml-on #bt-me,.bt-ml-on #bt-foe{display:flex;align-items:center}
  .bt-ml-on #bt-me-gif,.bt-ml-on #bt-foe-gif{max-height:44px}
  .bt-ml-on .bt-v2-bottom{box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;min-height:${底坞高}px;padding:6px 8px calc(6px + env(safe-area-inset-bottom,0px));overflow:visible;background:var(--sk-bg1,#fffaf3);color:var(--sk-tx,#342d29);border-top:1px solid var(--sk-bd,#dfd2c4)}
  .bt-ml-on .bt-ml-drawer-toggle{display:inline-flex;align-items:center;justify-content:center;align-self:flex-start;box-sizing:border-box;min-width:88px;min-height:32px;padding:4px 18px;border:1px solid var(--sk-bd,#dfd2c4);border-radius:12px;background:var(--sk-bg1,#fffaf3);color:var(--sk-tx,#342d29)}
  .bt-ml-on .bt-v2-selection{box-sizing:border-box;min-height:24px;max-height:24px;overflow:auto;line-height:24px}
  .bt-ml-on #bt-say-row{box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;min-height:44px}
  .bt-ml-on #bt-say{box-sizing:border-box;flex:1 1 auto;min-width:0;width:100%;height:44px;min-height:44px}
  .bt-ml-on button[data-bt-say]{box-sizing:border-box;flex:0 0 auto;min-width:64px;min-height:44px}
  .bt-ml-on .bt-v2-mid{position:absolute;left:8px;right:8px;bottom:calc(${底坞高}px + 8px);box-sizing:border-box;display:block;min-height:120px;max-height:min(52vh,360px);padding:10px;overflow:auto;visibility:hidden;opacity:0;pointer-events:none;transform:translateY(8px);border:1px solid var(--sk-bd,#dfd2c4);border-radius:16px;background:var(--sk-bg1,#fffaf3);color:var(--sk-tx,#342d29);box-shadow:0 8px 24px rgb(0 0 0/.16)}
  .bt-ml-on.bt-ml-drawer .bt-v2-mid{visibility:visible;opacity:1;pointer-events:auto;transform:translateY(0)}
  .bt-ml-on .bt-moves{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .bt-ml-on .bt-mv{box-sizing:border-box;min-width:0;min-height:44px}
  .bt-ml-on .bt-v2-mechanics{display:block;min-height:0}
  }
  .bt-ml-on.bt-ml-editing #bt-say-row{position:fixed;top:auto;bottom:calc(var(--bt-ml-view-bottom,0px) + max(8px,env(safe-area-inset-bottom,0px)));left:max(8px,env(safe-area-inset-left,0px));right:max(8px,env(safe-area-inset-right,0px));z-index:30;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;width:auto;min-height:44px;max-height:calc(var(--bt-ml-view-height,100vh) - 16px);padding:8px;overflow:auto;border:1px solid var(--sk-bd,#dfd2c4);border-radius:16px;background:var(--sk-bg1,#fffaf3);color:var(--sk-tx,#342d29);box-shadow:0 8px 24px rgb(0 0 0/.18)}
  .bt-ml-on.bt-ml-editing .bt-v2-head>:is(#bt-warn,#bt-say-hint){visibility:hidden;opacity:0;pointer-events:none}
  .bt-ml-on.bt-ml-editing .bt-v2-head{max-height:44px;overflow:hidden}
  .bt-ml-on.bt-ml-editing :is(.bt-side-me,.bt-side-foe,#bt-me,#bt-foe){min-height:28px;height:28px;max-height:28px}
  .bt-ml-on.bt-ml-editing #bt-me-gif,.bt-ml-on.bt-ml-editing #bt-foe-gif{display:none;max-height:28px}
  .bt-ml-on.bt-ml-editing .bt-wrap,.bt-ml-on.bt-ml-editing .bt-v2-bottom{min-height:0}
  .bt-ml-on.bt-ml-editing .bt-v2-bottom{padding-top:0;padding-bottom:0}
`;
  
  // 原固定布局的高specificity网格需同源覆写，避免140px坞被五行布局扩成318px。
  样式.textContent += `
@media (max-width:600px),(max-height:${短高}px){
#bt-shell.bt-shell.bt-ml-on .bt-wrap,#bt-shell.bt-shell.bt-ml-on.bt-live .bt-wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:44px 24px 68px;gap:4px 6px;padding:6px;height:156px;min-height:156px;max-height:156px;overflow:visible}
#bt-shell.bt-shell.bt-ml-on .bt-wrap .bt-side-me{grid-column:1;grid-row:1;align-self:stretch}
#bt-shell.bt-shell.bt-ml-on .bt-wrap .bt-side-foe{grid-column:2;grid-row:1;align-self:stretch;flex-direction:row}
#bt-shell.bt-shell.bt-ml-on .bt-side{min-height:44px;max-height:44px;overflow:hidden;gap:3px}
#bt-shell.bt-shell.bt-ml-on .bt-side .bt-card{flex:1 1 0;width:0;height:44px;padding:3px 5px}
#bt-shell.bt-shell.bt-ml-on :is(#bt-me,#bt-foe){display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:16px 4px 14px;align-content:center;gap:1px;min-height:44px;max-height:44px}
#bt-shell.bt-shell.bt-ml-on :is(#bt-me,#bt-foe) .bt-name{grid-column:1;grid-row:1;margin:0;font-size:11px;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bt-shell.bt-shell.bt-ml-on :is(#bt-me,#bt-foe) .bt-hp{grid-column:2;grid-row:1;margin:0;font-size:9px;line-height:16px;gap:3px}
#bt-shell.bt-shell.bt-ml-on :is(#bt-me,#bt-foe) .bt-bar{grid-column:1/-1;grid-row:2;width:100%;height:4px;margin:0}
#bt-shell.bt-shell.bt-ml-on :is(#bt-me,#bt-foe) .bt-card-meta{grid-column:1/-1;grid-row:3;display:flex;flex-wrap:nowrap;align-items:center;gap:2px;margin:0;min-height:0;height:14px;max-height:14px;overflow:hidden}
#bt-shell.bt-shell.bt-ml-on .bt-card-meta :is(.bt-type-tag,.bt-bond-tag){font-size:10px;line-height:12px;padding:0 3px;margin:0;flex:0 0 auto}
#bt-shell.bt-shell.bt-ml-on .bt-card-meta .bt-bond-tag{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
#bt-shell.bt-shell.bt-ml-on :is(#bt-me,#bt-foe) :is(.bt-tags,.bt-buffs){grid-column:1/-1;max-height:0;overflow:hidden}
#bt-shell.bt-shell.bt-ml-on .bt-wrap>.bt-v2-head{z-index:20;grid-column:1/-1;grid-row:2;display:grid;grid-template-columns:minmax(0,1fr) auto;min-height:24px;max-height:24px;overflow:visible;gap:3px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-head .bt-top{grid-row:1;min-height:24px;max-height:24px;flex-wrap:nowrap;gap:3px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-head .bt-v2-menu{grid-row:1;max-height:24px;overflow:visible}
#bt-shell.bt-shell.bt-ml-on .bt-v2-menu>summary{padding:2px 5px;font-size:10px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-summary,#bt-shell.bt-shell.bt-ml-on .bt-v2-summary .bt-wallet{font-size:10px;gap:2px;flex-wrap:nowrap}
#bt-shell.bt-shell.bt-ml-on .bt-v2-summary>*{min-height:22px}
#bt-shell.bt-shell.bt-ml-on .bt-top .bt-avatar{display:none}
#bt-shell.bt-shell.bt-ml-on .bt-v2-head>:is(#bt-warn,#bt-say-hint){position:fixed;left:14px;right:14px;top:auto;bottom:168px;grid-row:auto!important;grid-column:auto!important;max-height:42px;overflow:auto;z-index:4;padding:2px 5px!important;background:var(--sk-bg1,#fffaf3);border-radius:6px;font-size:11px!important}
#bt-shell.bt-shell.bt-ml-on .bt-wrap>.bt-v2-bottom{grid-column:1/-1;grid-row:3;display:grid;grid-template-columns:52px minmax(0,1fr);grid-template-rows:20px 44px;gap:4px;padding:0;min-height:68px;height:68px;border:0;overflow:visible}
#bt-shell.bt-shell.bt-ml-on .bt-ml-drawer-toggle{grid-column:1;grid-row:1/span 2;align-self:stretch;min-width:44px;min-height:68px;padding:0 5px;font-size:11px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-selection{grid-column:2;grid-row:1;min-height:20px;max-height:20px;line-height:20px;overflow:hidden}
#bt-shell.bt-shell.bt-ml-on .bt-v2-selection #bt-pick{padding:0 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-selection #bt-pg{display:none}
#bt-shell.bt-shell.bt-ml-on .bt-v2-bottom #bt-say-row{grid-column:2;grid-row:2;width:100%;min-height:44px;height:44px;gap:5px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-bottom #bt-say{min-height:44px!important;height:44px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-bottom [data-bt-say]{min-height:44px}
#bt-shell.bt-shell.bt-ml-on .bt-wrap>.bt-v2-mid{position:absolute;grid-column:auto;grid-row:auto;left:6px;right:6px;bottom:calc(100% + 6px);z-index:15;display:flex;flex-direction:column;min-height:0;max-height:calc(100dvh - 178px);padding:8px;overflow:auto}
#bt-shell.bt-shell.bt-ml-on.bt-ml-drawer .bt-wrap>.bt-v2-mid{padding-bottom:48px}
#bt-shell.bt-shell.bt-ml-on:has(#bt-warn:not(:empty)) #bt-say-hint{display:none}
#bt-shell.bt-shell.bt-ml-on.bt-ml-editing .bt-v2-head>:is(#bt-warn,#bt-say-hint){bottom:8px;max-height:36px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-mid .bt-moves{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px}
#bt-shell.bt-shell.bt-ml-on .bt-v2-mid .bt-mv{min-height:40px!important;padding:4px 6px}
#bt-shell.bt-shell.bt-ml-on.bt-ml-editing .bt-v2-mid .bt-mv{min-height:36px!important;padding:3px 6px;pointer-events:auto}
#bt-shell.bt-shell.bt-ml-on .bt-v2-mechanics{display:flex;overflow-x:auto;flex-wrap:nowrap}
#bt-shell.bt-shell.bt-ml-on.bt-ml-editing .bt-v2-bottom #bt-say-row{height:auto;min-height:0;width:auto!important;max-width:calc(100vw - 16px);box-sizing:border-box}
}`;
  // 日常没有战斗选择列，输入沿用原节点并占完整可用宽度。
  样式.textContent += `
.bt-shell:not(.bt-live) .bt-v2-bottom{grid-template-columns:minmax(0,1fr)}
.bt-shell:not(.bt-live) .bt-v2-bottom #bt-say-row{grid-column:1/-1;min-width:0;width:100%}
`;
  // Kimi换人按钮视觉：保留既有真实按钮/事件，仅消费当前主题变量。
  样式.textContent += `
/* 主栏「换人」样式候选：只改按钮本身，不改舞台、面板或正文布局。 */
.bt-shell .bt-side-me > button.bt-btn.bt-team-short[data-info-team] {
  flex: 0 0 auto;
  align-self: center;
  min-width: 64px;
  min-height: 40px;
  padding: 8px 14px;
  border: 1px solid color-mix(in srgb, var(--sk-ac) 62%, var(--sk-bd));
  border-radius: 12px;
  background: color-mix(in srgb, var(--sk-ac) 10%, var(--sk-bg1));
  color: var(--sk-tx);
  font-weight: 650;
  line-height: 1.2;
  white-space: nowrap;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--sk-ac) 8%, transparent);
}

.bt-shell .bt-side-me > button.bt-btn.bt-team-short[data-info-team]:not(:disabled):hover {
  border-color: var(--sk-ac);
  background: color-mix(in srgb, var(--sk-ac) 16%, var(--sk-bg1));
}

.bt-shell .bt-side-me > button.bt-btn.bt-team-short[data-info-team]:focus-visible {
  outline: 2px solid var(--sk-ac);
  outline-offset: 2px;
}

/* 对齐移动布局的 44px 舞台行；固定触控尺寸，不增加面板高度。 */
@media (max-width: 600px), (max-height: ${短高}px) {
  .bt-shell .bt-side-me > button.bt-btn.bt-team-short[data-info-team] {
    flex: 0 0 44px;
    width: 44px;
    min-width: 44px;
    height: 44px;
    min-height: 44px;
    padding: 0;
    border-radius: 12px;
    font-size: 12px;
    line-height: 1;
  }
}
`;
  if (直显) 样式.textContent += "#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]{display:flex!important;flex-direction:column!important;gap:12px;align-items:stretch;min-height:0}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-chat-frame{order:0;flex:1 1 auto;min-width:0;min-height:0;border:1px solid var(--sk-bd);border-radius:14px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-wrap{order:1;display:flex!important;flex-direction:column!important;flex:0 1 auto;height:auto!important;max-height:none!important;grid-template-rows:none!important;min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:12px;border:1px solid var(--sk-bd);border-radius:14px;background:var(--sk-bg1);color:var(--sk-tx)}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mid{position:static!important;inset:auto!important;display:grid;gap:10px;height:auto!important;max-height:none!important;min-height:0;overflow:visible;visibility:visible!important;opacity:1!important;pointer-events:auto!important;transform:none!important}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-moves{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;height:auto!important;max-height:none!important;overflow:visible!important;visibility:visible!important}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-mv{display:flex!important;align-items:center;justify-content:center;min-width:0;min-height:44px;padding:8px;border:1px solid var(--sk-bd);border-radius:12px;background:var(--sk-bg1);color:var(--sk-tx);white-space:normal}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mechanics{position:static!important;min-width:0}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-battle-actions{position:static!important;display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-battle-actions button{flex:1 1 120px;min-height:44px;border-radius:12px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-bottom{position:static!important;display:flex!important;flex-direction:column!important;grid-template-columns:none!important;grid-template-rows:none!important;gap:8px;margin-top:10px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-selection{position:static!important;grid-column:auto!important;grid-row:auto!important;min-width:0}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-ml-editing) #bt-say-row{position:static!important;inset:auto!important;grid-column:auto!important;grid-row:auto!important;display:flex!important;align-items:stretch;gap:8px;min-width:0}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-say-row :is(input,textarea){flex:1 1 auto;min-width:0;min-height:44px;border-radius:12px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-say-row button{flex:0 0 auto;min-width:64px;min-height:44px;border-radius:12px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-selection button{min-height:44px;border-radius:12px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] :is(.bt-ml-drawer-toggle,.bt-drawer-toggle,.bt-v2-drawer-toggle,.bt-v2-drawer-btn,#bt-drawer-toggle,#bt-moves-toggle,#bt-v2-toggle){display:none!important}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live) .bt-v2-mid:not(.bt-story-active),#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live) .bt-v2-mechanics{display:none!important}\n@media (max-width:720px){\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-wrap{padding:10px}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mid{height:auto!important;min-height:0;max-height:none!important}\n#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-moves{grid-template-columns:repeat(2,minmax(0,1fr))}\n}\n";
  if (直显) 样式.textContent += "\n/* 状态卡恢复正常宽度和独立行；仅宝可梦招式直显。 */\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena .bt-side{display:flex!important;flex-direction:row!important;align-items:center!important;flex:0 0 auto!important;width:100%;min-width:0;min-height:64px!important;height:auto!important;max-height:none!important;overflow:visible!important}\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena :is(#bt-me,#bt-foe){display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;grid-template-rows:auto 6px auto!important;gap:4px!important;flex:1 1 0!important;width:auto!important;min-width:0;min-height:64px!important;height:auto!important;max-height:none!important;overflow:visible!important;padding:5px 7px!important}\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena .bt-name{grid-area:1/1/2/2!important;flex:none!important;min-width:0!important;margin:0!important;white-space:nowrap;overflow:visible!important;font-size:12px!important;line-height:18px!important}\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena .bt-hp{grid-area:1/2/2/3!important;flex:none!important;min-width:0!important;margin:0!important;white-space:nowrap;font-size:11px!important;line-height:18px!important}\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena .bt-bar{grid-area:2/1/3/-1!important;flex:none!important;width:100%!important;height:6px!important;margin:0!important}\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena .bt-card-meta{grid-area:3/1/4/-1!important;height:auto!important;max-height:none!important;min-width:0;overflow:visible!important;flex-wrap:wrap!important;margin:0!important}\n#bt-shell#bt-shell[data-bt-direct-moves] #bt-arena :is(#bt-me-gif,#bt-foe-gif){width:64px!important;height:64px!important;max-height:64px!important;flex:0 0 64px!important;object-fit:contain!important}\n";
  if (直显) 样式.textContent += "\n#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-mechanics :is(button,select){min-height:44px!important;min-width:44px!important}\n";
  if (直显) 样式.textContent += "/* 在 direct.css 后加载；只覆盖紧凑直显，保留全屏与编辑浮层。 */\n@media (max-width:600px),(max-height:799px){\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] {gap:2px!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-wrap{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:none!important;flex:0 0 auto!important;gap:1px!important;padding:2px 6px!important;overflow:visible!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mid{display:contents!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-head{grid-row:1;min-height:20px!important;max-height:24px!important;overflow:visible!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-moves{grid-row:2;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:4px!important;margin:0!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-mv{height:44px!important;min-height:44px!important;padding:3px 5px!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mechanics{grid-row:3;gap:2px 4px!important;min-height:0!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mechanics>.bt-row{gap:2px 4px!important;margin:0!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-battle-actions{grid-row:4;display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:4px!important;margin:0!important;padding:0!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-battle-actions .bt-battle-action{min-width:0!important;min-height:44px!important;padding:4px!important;white-space:nowrap}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-battle-actions-note{grid-column:1/-1;padding:0 2px!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-bottom{grid-row:5;gap:2px!important;margin:0!important;min-height:0!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-selection{height:20px!important;min-height:20px!important;max-height:20px!important;line-height:20px!important;overflow:auto!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-ml-editing) #bt-say-row{width:100%!important;height:44px!important;min-height:44px!important;gap:4px!important;flex-wrap:nowrap!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-ml-editing) #bt-say-row :is(input,textarea){height:44px!important;min-height:44px!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-ml-editing) #bt-say-row button{min-height:44px!important}\n}\n@media (min-width:601px) and (max-height:799px){\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-wrap{grid-template-columns:minmax(0,1fr) minmax(320px,38%)!important;gap:4px 8px!important;padding:4px 8px!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] :is(.bt-v2-head,.bt-moves,.bt-v2-bottom){grid-column:1/-1!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-bottom{grid-row:4!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-v2-mechanics{grid-column:1!important;grid-row:3!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] #bt-battle-actions{grid-column:2!important;grid-row:3!important}\n}\n@media (max-width:600px){\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-moves{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:3px!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-chat-frame>#bt-arena .bt-side{flex:1 1 0!important;min-width:0!important}\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves] .bt-chat-frame>#bt-arena :is(#bt-me,#bt-foe){flex:1 1 auto!important;width:auto!important;min-width:0!important}\n}\n\n#bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live) .bt-v2-mid:not(.bt-story-active){display:none!important}\n\n@media(max-width:600px),(max-height:799px){\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-chat-frame{grid-template-rows:minmax(0,1fr)!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-view-bar{position:absolute!important;top:0;left:0;right:0;z-index:6}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]{gap:0!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-wrap{padding:0 4px!important;gap:1px!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-bottom{display:contents!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-selection{height:44px!important;min-height:44px!important;max-height:none!important;overflow:visible!important;width:100%;align-self:center;justify-content:center}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-selection #bt-pick{white-space:normal!important;overflow:visible!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] #bt-battle-actions{gap:1px!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-ml-editing) #bt-say-row{margin:0!important}\n}\n@media(max-width:600px){\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-wrap{grid-template-columns:minmax(0,3fr) minmax(0,2fr)!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] :is(.bt-v2-head,.bt-moves,#bt-battle-actions,#bt-say-row){grid-column:1/-1!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-mechanics{grid-column:1!important;grid-row:3!important;overflow:visible!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-selection{grid-column:2!important;grid-row:3!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] #bt-say-row{grid-row:5!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-moves{gap:2px!important}\n}\n@media(min-width:601px) and (max-height:799px){\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-selection{grid-column:1!important;grid-row:4!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] #bt-say-row{grid-column:2!important;grid-row:4!important}\n}\n@media(max-width:600px),(max-height:799px){\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] #bt-chat{grid-row:1!important;grid-column:1!important;height:100%!important;min-height:0!important}\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-wrap{border:0!important}\n}\r\n@media(max-width:600px){\n#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-wrap{grid-template-columns:minmax(0,1fr) 100px!important}\n}\r\n";
  if (直显) 样式.textContent += "@media(max-width:600px),(max-height:799px){#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-selection #bt-pick[data-action-state=\"ready\"]{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:2px!important;height:44px!important;min-height:44px!important;padding:0!important;border:0!important;white-space:normal!important}#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] #bt-pick .bt-cancel{flex:0 0 44px!important;min-width:44px!important;min-height:44px!important;margin:0!important;padding:0!important}}";
  if (直显) 样式.textContent += "@media (max-width:600px),(max-height:799px){\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live):has(#bt-recover-ready:not([hidden])) .bt-wrap>.bt-v2-head{\n    grid-column:1/-1;\n    grid-row:1;\n  }\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live):has(#bt-recover-ready:not([hidden])) #bt-recover-ready{\n    grid-column:1/-1;\n    grid-row:2;\n    display:flex;\n    flex-wrap:wrap;\n    align-items:center;\n    gap:4px;\n    min-width:0;\n    white-space:normal;\n  }\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live):has(#bt-recover-ready:not([hidden])) #bt-recover-ready>span{\n    flex:1 1 0;\n    min-width:0;\n    white-space:normal;\n    overflow-wrap:anywhere;\n  }\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live):has(#bt-recover-ready:not([hidden])) #bt-recover-ready [data-recover-remove]{\n    flex:0 0 auto;\n    min-width:44px;\n    min-height:44px;\n  }\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves]:not(.bt-live):has(#bt-recover-ready:not([hidden])) #bt-say-row{\n    grid-column:1/-1;\n    grid-row:3;\n    min-width:0;\n    width:100%;\n  }\n}\n";
  if (直显) 样式.textContent += "/* 宽屏直显：操作区按内容占位，阅读区只消费剩余高度。 */\n@media (min-width: 601px) and (min-height: 800px) {\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live > .bt-chat-frame {\n    flex: 1 1 0 !important;\n    min-height: 0 !important;\n  }\n\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live > .bt-chat-frame .bt-chat {\n    min-height: 0;\n    overflow-y: auto;\n  }\n\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live > .bt-wrap {\n    flex: 0 0 auto !important;\n    height: auto !important;\n    min-height: max-content !important;\n    max-height: none !important;\n  }\n\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live > .bt-wrap > *,\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-bottom > * {\n    flex-shrink: 0 !important;\n  }\n\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-mid,\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-bottom {\n    height: auto !important;\n    min-height: max-content !important;\n    max-height: none !important;\n  }\n\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-moves {\n    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;\n  }\n\n  #bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-mechanics {\n    grid-column: 1 / -1;\n    min-height: max-content;\n  }\n}\n";
  if (直显) 样式.textContent += "/* 仅极短视口的直显战斗：阅读区在自身边界内滚动，不覆盖操作区。 */\n@media (max-height: 420px) {\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves].bt-live > .bt-chat-frame {\n    min-height: 0 !important;\n    overflow-x: hidden !important;\n    overflow-y: auto !important;\n    overscroll-behavior: contain;\n  }\n\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves].bt-live > .bt-chat-frame > .bt-chat,\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves].bt-live > .bt-chat-frame #bt-arena {\n    min-height: 0 !important;\n    overflow-y: auto !important;\n    overscroll-behavior: contain;\n  }\n\n  #bt-shell#bt-shell.bt-shell.bt-ml-on[data-bt-direct-moves].bt-live > .bt-chat-frame #bt-arena {\n    max-height: 100% !important;\n  }\n}\n";
  // 宝可梦直显操作区按内容排版，反馈必须占位，不能沿用旧抽屉的悬浮坐标。
  if (直显) 样式.textContent += `
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-wrap>.bt-v2-head{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;height:auto!important;min-height:24px!important;max-height:none!important;gap:2px 4px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves] .bt-v2-head>:is(#bt-warn,#bt-say-hint){position:static!important;inset:auto!important;grid-column:1/-1!important;grid-row:auto!important;min-width:0;max-height:42px;overflow:auto;white-space:normal;overflow-wrap:anywhere;margin:0!important}
`;
  样式.textContent += `
/* 日常剧情：主选项紧凑同宽，跨行建议不撑高主选项 */
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:start}
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest)>button{min-width:0;height:auto;align-self:start;margin:0;padding:8px 10px;border:1px solid var(--sk-bd);border-radius:8px;background:var(--sk-bg2);color:var(--sk-tx);line-height:1.45;white-space:normal;cursor:pointer;transition:border-color .15s,transform .15s}
#bt-shell #bt-moves.bt-moves>.bt-ai-suggest{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;min-width:0;padding:8px;border:1px dashed var(--sk-bd);border-radius:8px;color:var(--sk-tx2);line-height:1.5;white-space:normal}
#bt-shell #bt-moves.bt-moves>.bt-ai-suggest>.bt-hint{grid-column:1/-1;min-width:0;margin:0 0 2px;font-size:12px;font-weight:600;line-height:1.4;white-space:normal}
#bt-shell #bt-moves.bt-moves>.bt-ai-suggest>*{min-width:0;white-space:normal;line-height:1.45}
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest)>.bt-mv b,#bt-shell #bt-moves.bt-moves>.bt-ai-suggest .bt-mv b{display:block;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;word-break:break-word;line-height:1.45}
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest)>button:hover{border-color:var(--sk-ac);transform:translateY(-1px)}
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest)>button:active{transform:none}
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest) button:focus-visible,:is(#bt-info,.bt-info) #bt-pokemon-nav button:focus-visible{outline:2px solid var(--sk-ac);outline-offset:2px}
#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest) button:is(.active,.selected,.is-active,.bt-active,[aria-selected="true"],[aria-pressed="true"]),:is(#bt-info,.bt-info) #bt-pokemon-nav button:is(.active,.selected,.is-active,.bt-active,[aria-selected="true"],[aria-pressed="true"]){border-width:2px;font-weight:700;text-decoration:underline;text-underline-offset:3px}
/* 宝可梦菜单：四组层次分明，控件统一 */
:is(#bt-info,.bt-info) #bt-pokemon-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}
:is(#bt-info,.bt-info) #bt-pokemon-nav>section.bt-menu-group{min-width:0;padding:10px;border:1px solid var(--sk-bd);border-radius:10px;background:var(--sk-bg2)}
:is(#bt-info,.bt-info) #bt-pokemon-nav h3{margin:0 0 8px;padding-bottom:6px;border-bottom:1px solid var(--sk-bd);color:var(--sk-ac);font-size:13px;letter-spacing:.06em}
:is(#bt-info,.bt-info) #bt-pokemon-nav .bt-menu-items{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px}
:is(#bt-info,.bt-info) #bt-pokemon-nav button{width:100%;min-width:0;min-height:44px;height:auto;margin:0;padding:8px;border:1px solid var(--sk-bd);border-radius:7px;background:transparent;color:var(--sk-tx);font:inherit;line-height:1.45;white-space:normal;box-shadow:none!important;cursor:pointer;transition:border-color .15s,color .15s,transform .15s}
:is(#bt-info,.bt-info) #bt-pokemon-nav button:hover{border-color:var(--sk-ac);color:var(--sk-ac);transform:translateY(-1px)}
:is(#bt-info,.bt-info) #bt-pokemon-nav button:active{transform:none}
#bt-shell #bt-moves.bt-moves button[hidden],:is(#bt-info,.bt-info) #bt-pokemon-nav button[hidden]{display:none!important}
@media(max-width:600px){#bt-shell #bt-moves.bt-moves:has(>.bt-ai-suggest),#bt-shell #bt-moves.bt-moves>.bt-ai-suggest,:is(#bt-info,.bt-info) #bt-pokemon-nav{grid-template-columns:1fr}}
`;
(文档.head || 根).appendChild(样式);
  // 宝可梦日常没有战斗舞台预留区：顶栏参与排版，输入使用整行。
  // 保留编辑态的键盘避让规则；不改变默认（修仙/通用）分支。
  if (直显) 样式.textContent += `
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live){display:grid!important;grid-template-rows:minmax(0,1fr) auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live)>.bt-chat-frame{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto minmax(0,1fr)!important;min-height:0!important;overflow:hidden!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) .bt-view-bar{position:static!important;grid-column:1!important;grid-row:1!important;min-width:0}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-post-battle{grid-column:1!important;grid-row:2!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-chat{grid-column:1!important;grid-row:3!important;height:auto!important;min-height:0!important;overflow:auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live)>.bt-wrap{display:flex!important;flex-direction:column!important;height:auto!important;min-height:0!important;max-height:none!important;gap:4px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) .bt-v2-bottom{display:contents!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live)>.bt-wrap>.bt-v2-head{order:-1!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live):not(.bt-ml-editing) #bt-say-row{display:flex!important;flex-wrap:wrap!important;grid-column:1/-1!important;grid-row:auto!important;width:100%!important;height:auto!important;min-height:44px!important;max-height:none!important;margin:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live):not(.bt-ml-editing) #bt-say{flex:1 1 0!important;width:0!important;min-width:0!important;height:44px!important;min-height:44px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live):not(.bt-ml-editing) [data-bt-say]{flex:0 0 auto!important;min-height:44px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live)>.bt-wrap>.bt-v2-mid{display:block!important;order:10!important;width:100%!important;margin-top:4px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live)>.bt-wrap>.bt-v2-mid[hidden]{display:none!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-moves:has(>.bt-opt){display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:8px!important;width:100%!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-moves>.bt-opt{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:8px!important;height:auto!important;min-height:44px!important;padding:8px 12px!important;text-align:left!important;white-space:normal!important;line-height:1.4!important;border:1px solid var(--sk-bd)!important;border-radius:12px!important;background:var(--sk-bg2,var(--sk-bg1))!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-moves>.bt-opt u{text-decoration:none!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-moves>.bt-opt .bt-no{flex:0 0 22px!important;width:22px!important;height:22px!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;border-radius:999px!important;background:var(--sk-ac)!important;color:#fff!important;font-style:normal!important;font-size:12px!important;font-weight:700!important}
@media(max-width:600px){#bt-shell#bt-shell#bt-shell[data-bt-direct-moves]:not(.bt-live) #bt-moves:has(>.bt-opt){grid-template-columns:minmax(0,1fr)!important;gap:6px!important}}
`;
    // 宝可梦直显：状态随内容排布，取消固定34vh占位；其他玩法不套用。
    if (直显) 样式.textContent += `
#bt-info .bt-pokemon-nav{overflow:visible!important;white-space:normal!important}
#bt-info .bt-menu-group{min-width:0;margin:0;padding:0}
#bt-info .bt-menu-group h3{font-size:13px;margin:0 0 6px;color:var(--sk-tx)}
#bt-info .bt-menu-items{display:flex;flex-wrap:wrap;gap:6px;min-width:0;align-items:flex-start}
#bt-info .bt-menu-items button{min-height:40px;white-space:normal;max-width:100%;min-width:0;overflow-wrap:anywhere}
#bt-info .bt-menu-items #bt-set{flex:0 0 100%;box-sizing:border-box}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-name-status{display:inline-flex!important;flex-wrap:wrap!important;max-height:none!important;height:auto!important;overflow:visible!important;vertical-align:middle}
@media(min-width:601px) and (min-height:421px){
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-card-meta{flex-wrap:nowrap!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-card-meta .bt-bond-tag{flex:1 1 0px!important;min-width:0!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-name-status{gap:2px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-name-status .bt-buff{min-height:18px!important;height:18px!important;padding:0 3px!important;font-size:12px!important;line-height:16px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-name-status .bt-buff img{height:12px!important;max-width:16px!important;margin-inline-end:2px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live{display:grid!important;grid-template-rows:minmax(0,1fr) auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live>.bt-chat-frame{display:grid!important;grid-template-rows:28px auto minmax(0,1fr)!important;grid-template-columns:minmax(0,1fr)!important;min-height:0!important;overflow:hidden!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-view-bar{position:static!important;grid-row:1!important;grid-column:1!important;min-height:0!important;height:28px!important;padding:0 6px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>#bt-arena{position:static!important;grid-row:2!important;grid-column:1!important;height:auto!important;min-height:0!important;max-height:none!important;padding:0 4px!important;margin:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>#bt-arena{display:flex!important;flex-direction:row!important;gap:12px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side{flex:1 1 0!important;width:0!important;min-height:0!important;margin:0!important;gap:4px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side-me{order:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side-foe{order:1!important;flex-direction:row!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-foe .bt-bar{transform:scaleX(-1)}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live :is(#bt-me,#bt-foe){min-height:0!important;height:auto!important;padding:2px 6px!important;margin:0!important;gap:2px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live :is(#bt-me-gif,#bt-foe-gif){width:44px!important;height:44px!important;min-width:44px!important;object-fit:contain!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-name{font-size:12px!important;line-height:16px!important;margin:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>#bt-chat{position:static!important;grid-row:3!important;grid-column:1!important;padding-top:6px!important;height:auto!important;min-height:0!important;overflow:auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live>.bt-wrap{height:auto!important;min-height:0!important;max-height:none!important;gap:3px!important;padding:3px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live>.bt-wrap{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(320px,38%)!important;grid-template-rows:auto auto auto auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-mid,#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-bottom{display:contents!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-head{grid-column:1!important;grid-row:1!important;min-height:32px!important;max-height:none!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-menu>summary{min-height:32px!important;padding:3px 7px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-moves{grid-column:1/-1!important;grid-row:2!important;margin:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-mechanics{grid-column:1!important;grid-row:3!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-battle-actions{grid-column:2!important;grid-row:3!important;margin:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-battle-actions-note{display:none!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-selection{grid-column:2!important;grid-row:1!important;min-height:20px!important;height:auto!important;justify-content:flex-start!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live:not(.bt-ml-editing) #bt-say-row{display:flex!important;grid-column:1/-1!important;grid-row:4!important;width:100%!important;max-width:none!important;margin:0!important;gap:6px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live:not(.bt-ml-editing) #bt-say{flex:1 1 0!important;width:0!important;max-width:none!important;min-width:0!important;min-height:44px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live:not(.bt-ml-editing) [data-bt-say]{flex:0 0 auto!important;min-height:44px!important}
}
@media(min-width:1600px){
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-chat{padding-inline:max(16px,calc((100% - 1200px)/2))!important}
}
`;
    // 全尺寸共用战斗舞台：常态最高为视口 1/8；有战斗状态时随内容自然增高。
    if (直显) 样式.textContent += `
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr) auto!important;min-width:0;max-width:100%;overflow-x:hidden!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live>.bt-chat-frame{grid-row:1;display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto minmax(0,1fr)!important;min-width:0;min-height:0;max-width:100%;overflow-x:hidden!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live>.bt-wrap{grid-row:2;min-width:0;max-width:100%}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>.bt-view-bar{position:static!important;grid-column:1!important;grid-row:1!important;min-width:0;max-width:100%}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>#bt-arena{position:static!important;inset:auto!important;z-index:auto!important;display:flex!important;flex-direction:row!important;align-items:stretch!important;grid-column:1!important;grid-row:2!important;box-sizing:border-box;width:100%;min-width:0;max-width:100%;height:auto!important;min-height:0!important;max-height:12.5vh!important;max-height:12.5dvh!important;padding:0 4px!important;margin:0!important;gap:6px!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>#bt-arena:has(.bt-buff){max-height:none!important;overflow:visible!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side{display:flex!important;flex-direction:row!important;align-items:center!important;flex:1 1 0!important;width:0!important;min-width:0;max-width:100%;min-height:0!important;height:auto!important;max-height:none!important;margin:0!important;gap:4px!important;overflow:visible!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side-me{order:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side-foe{order:1!important;flex-direction:row!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena :is(#bt-me,#bt-foe){display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;grid-template-rows:auto 6px auto!important;align-content:start;flex:1 1 0!important;width:0!important;min-width:0;max-width:100%;min-height:0!important;height:auto!important;max-height:none!important;padding:2px 5px!important;margin:0!important;gap:2px 4px!important;overflow:visible!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-name{grid-area:1/1/2/2!important;min-width:0;max-width:100%;margin:0!important;font-size:12px!important;line-height:16px!important;white-space:nowrap;overflow:hidden!important;text-overflow:ellipsis}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-hp{grid-area:1/2/2/3!important;min-width:0;max-width:100%;margin:0!important;font-size:10px!important;line-height:16px!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-bar{grid-area:2/1/3/-1!important;width:100%!important;height:6px!important;margin:0!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-card-meta{grid-area:3/1/4/-1!important;display:flex;flex-wrap:wrap!important;align-items:flex-start;align-content:flex-start;gap:2px;min-width:0;width:100%;max-width:100%;height:auto!important;max-height:none!important;margin:0!important;overflow:visible!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena :is(.bt-tags,.bt-buffs){display:flex!important;flex-wrap:wrap!important;align-items:flex-start;align-content:flex-start;gap:2px!important;min-width:0;max-width:100%;height:auto!important;min-height:0;max-height:none!important;margin:0!important;overflow:visible!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-name-status{flex:1 1 100%!important;width:100%!important;white-space:normal;overflow-wrap:anywhere}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-name-status .bt-buff{min-width:0;max-width:100%;height:auto!important;min-height:20px!important;padding:2px 4px!important;white-space:normal;overflow-wrap:anywhere;line-height:16px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-name-status .bt-buff img{flex:0 0 auto;max-width:16px!important;height:12px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena :is(#bt-me-gif,#bt-foe-gif){width:44px!important;height:44px!important;min-width:44px!important;max-width:44px!important;max-height:44px!important;flex:0 0 44px!important;object-fit:contain!important;pointer-events:auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-chat-frame>#bt-chat{position:static!important;grid-column:1!important;grid-row:3!important;box-sizing:border-box;width:100%;max-width:100%;height:auto!important;min-height:0!important;padding-top:6px!important;overflow-x:hidden!important;overflow-y:auto!important}
`;
    if (直显) 样式.textContent += `
@media(max-width:600px){
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-side-me{position:static!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-team-short{position:absolute!important;top:0;right:84px;z-index:7;min-width:44px!important;width:44px!important;height:44px!important;min-height:44px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-moves{grid-template-columns:repeat(4,minmax(0,1fr))!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-mv{font-size:12px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-mv{gap:2px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-mv b{font-size:11px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-mv em{font-size:9px!important;padding:0 2px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-wrap{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:1px!important}
#bt-shell#bt-shell#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-wrap>.bt-v2-head{grid-column:1/-1!important;grid-row:1!important;align-self:center;min-width:0;width:100%}
#bt-shell[data-bt-direct-moves].bt-live .bt-v2-head>.bt-top{flex-wrap:wrap;max-height:none;gap:4px}
#bt-shell[data-bt-direct-moves].bt-live .bt-v2-head :is(#bt-turn,#bt-last-turn,.bt-wallet,.bt-badges){flex-shrink:0;white-space:nowrap}
#bt-shell[data-bt-direct-moves].bt-live .bt-v2-summary{flex:0 0 auto;max-width:100%;flex-wrap:wrap;gap:4px}
#bt-shell[data-bt-direct-moves].bt-live .bt-v2-head #bt-last-turn{padding:3px 9px}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-selection{grid-column:1/-1!important;grid-row:2!important;height:auto!important;min-height:20px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-moves{grid-row:3!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-mechanics{grid-column:1/4!important;grid-row:4!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-battle-actions{grid-column:4/7!important;grid-row:4!important;gap:1px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-battle-actions button{font-size:11px!important;white-space:normal!important;padding:2px!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-battle-actions-note{display:none!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-say-row{grid-column:1/-1!important;grid-row:5!important}
}
@media(max-width:350px){
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live .bt-v2-mechanics{grid-column:1/-1!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-battle-actions{grid-column:1/-1!important;grid-row:5!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-say-row{grid-row:6!important}
}
@media(min-width:601px){
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-name-status{flex:0 1 auto!important;width:auto!important}
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live #bt-arena .bt-name-status .bt-buff{min-height:18px!important;padding:0 3px!important}
}
/* 直显战斗的真实输入行始终参与操作区排版；聚焦/硬件键盘态也不得悬浮盖住招式。 */
@media(max-width:600px),(max-height:799px){
#bt-shell#bt-shell#bt-shell[data-bt-direct-moves].bt-live.bt-ml-editing #bt-say-row{position:static!important;inset:auto!important;box-sizing:border-box;width:100%!important;max-width:none!important;min-height:44px!important;max-height:none!important}
}
`;
    if (有类('add')) 根.classList.add('bt-ml-on');
  
    const 对话行 = 查('#bt-say-row');
    const 输入 = 查('#bt-say');
    const 发送 = 查('button[data-bt-say]');
    const 底部 = 查('.bt-v2-bottom');
    const 中部 = 查('.bt-v2-mid');
    let 编辑栏 = null;
    let 完成 = null;
    let 抽屉按钮 = null;
  
    function 刷新() {
      if (已销毁) return;
      const 视口 = 窗口 && 窗口.visualViewport;
      const 内高 = 窗口 && Number(窗口.innerHeight) || 800;
      const 视高 = 视口 && Number(视口.height) || 内高;
      const 偏移顶 = 视口 && Number(视口.offsetTop) || 0;
      const 本底 = Math.max(0, Math.round(内高 - 偏移顶 - 视高));
      const 外底 = 外底遮挡();
      /* 本层与同源外层取最大遮挡；同一键盘在两层都上报时不重复补偿。 */
      const 底 = Math.max(本底, 外底);
      const 高 = Math.max(80, Math.floor(Math.min(内高, 视高, 内高 - 偏移顶 - 底)));
      const 底值 = 底 + 'px';
      if (根.style.getPropertyValue('--bt-ml-view-bottom') !== 底值) 根.style.setProperty('--bt-ml-view-bottom', 底值);
      if (上次高 < 0 || Math.abs(高 - 上次高) >= 4) {
        根.style.setProperty('--bt-ml-view-height', 高 + 'px');
        上次高 = 高;
      }
      if (高 > 80 && (底 > 0 || (视口 && 内高 - 视高 > 4))) 根.style.setProperty('--bt-pk-open-height', 高 + 'px');
      else 根.style.removeProperty('--bt-pk-open-height');
      if (直显) {
        const 开局中 = 根.hasAttribute('data-pk-opening');
        根.toggleAttribute('data-bt-direct-moves', !开局中);
        if (开局中) {
          关闭编辑(false);
          return;
        }
      }
      if (!是紧凑() && 抽屉开) 设置抽屉(false);
      /* v11：战斗结束就收起招式抽屉，别让上一场的面板留在日常界面。 */
      if ((!有类('contains') || !根.classList.contains('bt-live')) && 抽屉开) 设置抽屉(false);
      if (抽屉按钮) 抽屉按钮.hidden = !(有类('contains') && 根.classList.contains('bt-live'));
      const 压缩 = 内高 - 视高 > 80 || 外底 > 80;
      if (编辑中 && 压缩) 编辑曾压缩 = true;
      if (!允许焦点上移()) {
        if (编辑中) 关闭编辑(false);
      } else if (编辑中 && 编辑曾压缩 && !压缩) {
        /* 安卓收起键盘后可能仍保留输入焦点；本次焦点周期内不要立即重开。 */
        焦点禁开 = true;
        关闭编辑(false);
      } else if (!编辑中 && 输入 && 文档.activeElement === 输入 && (!焦点禁开 || 压缩)) {
        焦点禁开 = false;
        打开编辑(null);
      }
    }
    function 排队刷新() {
      if (已销毁 || 节流计时) return;
      节流计时 = 延时(function () { 节流计时 = 0; 刷新(); }, 16);
    }
    function 打开编辑(此前焦点) {
      if (已销毁 || 编辑中 || !允许焦点上移()) return;
      编辑前焦点 = 此前焦点 && 此前焦点 !== 输入 ? 此前焦点 : null;
      编辑中 = true;
      编辑曾压缩 = false;
      设置抽屉(false);
      if (有类('add')) 根.classList.add('bt-ml-editing');
      /* 保留原输入焦点和浏览器自身IME行为，不滚动输入框、iframe或父窗口。 */
      刷新();
    }
    function 关闭编辑(松开焦点) {
      if (!编辑中) return;
      编辑中 = false;
      编辑曾压缩 = false;
      清延时(滚动计时); 滚动计时 = 0;
      if (有类('remove')) 根.classList.remove('bt-ml-editing');
      if (松开焦点) {
        if (输入 && 文档.activeElement === 输入) 输入.blur();
        if (编辑前焦点 && 编辑前焦点.isConnected && 编辑前焦点.focus) {
          try { 编辑前焦点.focus({ preventScroll: true }); } catch (e) { 编辑前焦点.focus(); }
        }
      }
      编辑滚动 = [];
      编辑前焦点 = null;
    }
    function 设置抽屉(打开) {
      抽屉开 = !!打开;
      if (有类('toggle')) 根.classList.toggle('bt-ml-drawer', 抽屉开);
      if (抽屉按钮) 抽屉按钮.setAttribute('aria-expanded', 抽屉开 ? 'true' : 'false');
    }
    function 切换抽屉() { 设置抽屉(!抽屉开); }
    function 聚焦(事件) {
      if (事件.target !== 输入) return;
      焦点禁开 = false;
      打开编辑(事件.relatedTarget);
    }
    function 复查失焦() {
      焦点计时 = 0;
      if (已销毁 || !编辑中) return;
      const 等待 = 350 - (Date.now() - 最近发送);
      if (等待 > 0) {
        焦点计时 = 延时(复查失焦, 等待);
        return;
      }
      const 当前 = 文档.activeElement;
      if (!当前 || !对话行.contains(当前)) 关闭编辑(false);
    }
    function 失焦(事件) {
      if (!编辑中 || (事件.relatedTarget && 对话行.contains(事件.relatedTarget))) return;
      清延时(焦点计时);
      焦点计时 = 延时(复查失焦, 0);
    }
    function 标记发送() { 最近发送 = Date.now(); }
    function 完成点击() { 关闭编辑(true); }
    function 组成开始() { 组成中 = true; }
    function 组成结束() { 组成中 = false; }
    function 组合回车(事件) {
      if ((事件.key === 'Enter' || 事件.keyCode === 13) && (事件.isComposing || 组成中 || 事件.keyCode === 229)) {
        事件.stopPropagation();
      }
    }
  
    if (对话行 && 输入) {
      监听(对话行, 'keydown', 组合回车);
      监听(输入, 'compositionstart', 组成开始);
      监听(输入, 'compositionend', 组成结束);
      监听(根, 'focusin', 聚焦);
      监听(根, 'focusout', 失焦);
      if (发送) {
        监听(发送, 'pointerdown', 标记发送);
        监听(发送, 'mousedown', 标记发送);
        监听(发送, 'click', 标记发送);
      }
    }
    if (底部 && 中部 && !直显) {
      抽屉按钮 = 文档.createElement('button');
      抽屉按钮.type = 'button';
      抽屉按钮.className = 'bt-ml-drawer-toggle';
      抽屉按钮.textContent = '招式';
      抽屉按钮.setAttribute('aria-expanded', 'false');
      抽屉按钮.hidden = !(有类('contains') && 根.classList.contains('bt-live'));
      if (中部.id) 抽屉按钮.setAttribute('aria-controls', 中部.id);
      底部.insertBefore(抽屉按钮, 底部.firstChild);
      监听(抽屉按钮, 'click', 切换抽屉);
    }
    if (窗口) 监听(窗口, 'resize', 排队刷新);
    同源外层().forEach(function (层) {
      监听(层.父窗口, 'resize', 排队刷新);
      const 外视口 = 层.父窗口.visualViewport;
      if (外视口) {
        监听(外视口, 'resize', 排队刷新);
        监听(外视口, 'scroll', 排队刷新);
      }
    });
    const 视口 = 窗口 && 窗口.visualViewport;
    if (视口) {
      监听(视口, 'resize', 排队刷新);
      监听(视口, 'scroll', 排队刷新);
    }
  
    function 销毁() {
      if (已销毁) return;
      if (编辑中) 关闭编辑(true);
      已销毁 = true;
      监听表.forEach(function (项) { 项[0].removeEventListener(项[1], 项[2], 项[3]); });
      监听表.length = 0;
      清延时(节流计时);
      清延时(焦点计时);
      清延时(滚动计时);
      if (有类('remove')) 根.classList.remove('bt-ml-on', 'bt-ml-editing', 'bt-ml-drawer');
      if (直显) 根.removeAttribute('data-bt-direct-moves');
      根.style.removeProperty('--bt-ml-view-top');
      根.style.removeProperty('--bt-ml-view-bottom');
      根.style.removeProperty('--bt-ml-view-height');
      if (编辑栏 && 编辑栏.parentNode) 编辑栏.parentNode.removeChild(编辑栏);
      if (抽屉按钮 && 抽屉按钮.parentNode) 抽屉按钮.parentNode.removeChild(抽屉按钮);
      if (样式.parentNode) 样式.parentNode.removeChild(样式);
      if (根.__btMobileLayoutV1 === 实例) delete 根.__btMobileLayoutV1;
    }
    /* v11（RH-10）：动作栏的「招式」按钮走这几个口子开合抽屉，
       不再依赖底部那颗重复的「招式」按钮；节点与 aria 仍由 设置抽屉 维护。 */
    function 打开招式() { if (已销毁) return false; 设置抽屉(true); return true; }
    function 关闭招式() { if (已销毁) return false; 设置抽屉(false); return true; }
    function 招式开() { return !!抽屉开; }
    const 实例 = { 刷新: 刷新, 销毁: 销毁, 打开招式: 打开招式, 关闭招式: 关闭招式, 招式开: 招式开 };
    根.__btMobileLayoutV1 = 实例;
    刷新();
    return 实例;
  }
  const 接口 = { 安装: 安装 };
  if (根) 根.战斗移动布局 = 接口;
  if (typeof module !== 'undefined' && module.exports) module.exports = 接口;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
