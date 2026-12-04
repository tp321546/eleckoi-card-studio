/* 普通卡总页 · 事件视频（2026-11-23）
 * 导图实际节点的 n.视频演出 由剧情桥的「当前节点」驱动，只认节点 id，不扫正文关键词。
 * 自动静音开始 → ended 收起；移动端不强制全屏、禁用原生全屏；一次性默认开。
 * 战斗进行中（window.__普通战斗进行中）不弹，避免抢战斗输入；战斗结束由战斗页
 * 在战后剧情刷新到当前节点后再调用更新。
 * 视频表由 tools/出总页.mjs 注入 window.__普通视频表（{码:{类别:'视频',名称,src}}）。
 * 一次性防重键 = 作品标识 + 当前玩家会话 + 节点 id + 视频名，避免同名节点跨卡串。
 */
(function (根) {
  'use strict';

  const 已播 = {}, 开场已播 = {};
  /* 一次性防重按「作品标识 + 当前玩家会话 + 节点 + 视频」：
     只用卡名会让同名节点跨卡串；只用节点 id 会让换玩家进度后不再播。 */
  function 作品键() {
    try {
      const 身份 = 根.__ElecKoiCardIdentity;
      const id = 身份 && (身份.作品id || 身份.作品ID);
      if (id) return String(id);
    } catch (e) {}
    try {
      const 卡 = 根.CARDINFO || {};
      const 标 = 卡.作品标识;
      const id = 标 && (标.作品id || 标.作品ID);
      if (id) return String(id);
      return String(卡.name || 卡.名称 || '');
    } catch (e) { return '' }
  }
  const 键 = (节点, 名, ctx) => {
    const 会 = [String(ctx?.conversationId || ''), String(ctx?.branchId || '')].join('|');
    return 'normal-node-video:' + 作品键() + '|' + 会 + '|' + String(节点?.id || '') + '|' + String(名 || '');
  };

  function 地址(条) {
    if (!条) return '';
    try { return 根.制作素材显示.地址(条.src) } catch (e) { return '' }
  }
  /* 角色库原片（asset://UUID）：导出时按同一 id 单份写进前端 assets/op/<id>.<mp4|webm>。
     这里只拼相对便携路径，不碰本机路径、不在界面上显示 UUID。 */
  function 原片路(v) {
    const 引 = String(v?.引用 || '').trim();
    let m = /^asset:\/\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(引);
    /* 0.3.5 宿主会把角色作用域前端里的 asset://UUID 改写成
       /eleckoi/character-assets/<角色id>/<UUID>，图里拿到的是改写后的地址。
       PNG 仍按同一 id 带了一份 assets/op/<UUID>.<mp4|webm>，这里还原成那条便携路径。 */
    if (!m) m = /^\/eleckoi\/character-assets\/[^/]+\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:[?#].*)?$/i.exec(引);
    if (!m) return '';
    const 格式 = /webm/i.test(String(v?.格式 || v?.mime || '')) ? 'webm' : 'mp4';
    return 'assets/op/' + m[1].toLowerCase() + '.' + 格式;
  }
  function 找表(表, v) {
    if (!表) return null;
    const 名 = String(v?.名 || '').trim();
    const 码 = String(v?.码 || '').toUpperCase();
    const 引 = String(v?.引用 || '').toLowerCase();
    for (const [k, 条] of Object.entries(表)) {
      if (!条 || 条.类别 !== '视频') continue;
      if ((码 && k.toUpperCase() === 码) || (引 && String(条.引用 || '').toLowerCase() === 引) ||
          (名 && String(条.名称 || '') === 名)) return { 码: k, 条 };
    }
    return null;
  }
  function 收() {
    const 旧 = document.getElementById('normal-node-video');
    if (旧) 旧.remove();
  }
  function 播放(节点, 表, ctx, 开局继续) {
    if (根.__普通战斗进行中 === true) return false;
    const v = 节点 && 节点.视频演出;
    if (!v || typeof v !== 'object') return false;
    const 原生 = 原片路(v);
    const 名 = String(v.名 || '').trim() || (原生 ? '角色库视频' : '');
    if (!名 && !原生) return false;
    const k = 键(节点, 名 || v.引用, ctx);
    if (开场已播[k] || v.一次性 !== false && (已播[k] || (() => { try { return localStorage.getItem(k) === '1' } catch (e) { return false } })())) return false;
    const 命 = 找表(表, v);
    const 路 = 原生 || 地址(命 && 命.条);
    if (!路) { 收(); return false }
    收();
    const 盒 = document.createElement('div');
    盒.id = 'normal-node-video';
    盒.setAttribute('role', 'dialog');
    盒.setAttribute('aria-label', '事件视频：' + 名);
    const 窄 = typeof matchMedia === 'function' && matchMedia('(max-width: 720px), (pointer: coarse)').matches;
    盒.style.cssText = 'position:fixed;inset:0;z-index:2147482800;background:' + (窄 ? 'rgba(0,0,0,.72)' : '#000') + ';display:flex;align-items:center;justify-content:center;';
    const 媒 = document.createElement('video');
    媒.autoplay = true; 媒.controls = false; 媒.loop = false; 媒.playsInline = true;
    媒.setAttribute('playsinline', ''); 媒.setAttribute('controlslist', 'nofullscreen noremoteplayback');
    媒.disablePictureInPicture = true; 媒.disableRemotePlayback = true;
    媒.muted = v.声音 !== true;
    媒.style.cssText = 窄
      ? 'width:min(92vw,720px);height:auto;max-height:72vh;object-fit:contain;background:#000;'
      : 'width:100vw;height:100vh;object-fit:' + (v.铺满 === false ? 'contain' : 'cover') + ';background:#000;';
    const 关 = document.createElement('button');
    关.type = 'button'; 关.textContent = '关闭视频';
    关.style.cssText = 'position:fixed;right:18px;top:18px;z-index:3;padding:8px 14px;border-radius:8px;background:#fff;color:#111;border:0;cursor:pointer;';
    const 播 = document.createElement('button');
    播.type = 'button'; 播.textContent = '播放视频'; 播.hidden = true;
    播.style.cssText = 'position:absolute;z-index:3;padding:10px 16px;border-radius:8px;border:0;cursor:pointer;';
    let 已关 = false;
    function 清(玩家继续) {
      if (已关) return; 已关 = true;
      try { 媒.removeEventListener('ended', 清); 媒.pause(); 媒.removeAttribute('src'); 媒.load() } catch (e) {}
      if (盒.parentNode) 盒.parentNode.removeChild(盒);
      if (玩家继续 === true && 开局继续) 开局继续();
    }
    关.addEventListener('click', () => 清(true));
    媒.addEventListener('ended', () => {
      if (开局继续) {
        盒.addEventListener('click', () => 清(true), { once: true });
        关.textContent = '进入游戏';
      } else 清();
    });
    媒.addEventListener('error', () => { 播.hidden = true; 关.textContent = '关闭视频（加载失败）' });
    function 开始播() {
      try {
        const p = 媒.play();
        if (p && p.catch) p.catch(() => { if (!已关 && !媒.error && 媒.paused) 播.hidden = false });
      } catch (e) { 播.hidden = false }
    }
    媒.addEventListener('playing', () => { 播.hidden = true });
    媒.addEventListener('pause', () => { if (!已关 && !媒.error && !媒.ended) 播.hidden = false });
    媒.addEventListener('click', () => { if (媒.paused) 开始播() });
    播.addEventListener('click', 开始播);
    媒.setAttribute('src', 路);
    盒.append(媒, 播, 关);
    (document.fullscreenElement || document.body).appendChild(盒);
    已播[k] = true;
    if (开局继续) 开场已播[k] = true;
    try { localStorage.setItem(k, '1') } catch (e) {}
    if (v.自动 !== false) 开始播(); else 播.hidden = false;
    return true;
  }

  function 创建(表) {
    let 会话 = null, 节点 = null;
    function 清空(ctx) { 会话 = ctx; 节点 = null; }
    function 更新(ctx, 状态) {
      /* 战斗进行中不弹事件视频，避免盖住战斗输入；战斗结束后用当前节点再播。 */
      if (根.__普通战斗进行中 === true) return;
      if (ctx !== 会话) 清空(ctx);
      const 图 = 根.__普通剧情图;
      const 新 = 图 && 状态?.会话 === ctx?.conversationId ? String(状态.音乐节点 || '') : '';
      if (!图 || !新) { 节点 = 新; return }
      if (新 === 节点) return;
      节点 = 新;
      const n = (图.节点 || []).find(x => x && x.id === 新);
      if (n) 播放(n, 表 || 根.__普通视频表, ctx);
    }
    return { 更新, 清空 };
  }

  根.普通节点视频 = Object.freeze({ 创建, 播放 });
})(window);
