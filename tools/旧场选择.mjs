export const 守卫前缀 = "await globalThis.__核对旧场入口();\n";

export async function 载入战斗(当前版本, 旧配套) {
  if (载入战斗.进行中) return 载入战斗.进行中;
  const 有 = v => v != null && v !== '' && v !== false && (typeof v !== 'object' || Object.keys(v).length > 0);
  const 错 = (原因, status) => Object.assign(new Error(原因), { status });
  const 通知 = 数据 => (window.galgameBattleRecovery = 数据, window.dispatchEvent(new Event('galgame-battle-recovery')));
  const 取旧=版本=>{
    if(版本==null||版本==="")throw 错("缺少版本号，存档已保留","version-missing");
    if(!旧配套||版本!==旧配套.version||旧配套.entry!=="controller.js")throw 错("未找到与这场战斗匹配的旧程序，存档已保留","archive-missing");
    return{入口:"controller.js",目录:"cultivation/archive/70524c47/"};
  };
  const 载脚本 = async (src, 文档, 核对, 已失效, signal) => {
    const res = await fetch(new URL(src, 文档.baseURI),{mode:"same-origin",credentials:"same-origin",redirect:"error",signal});
    if (!res.ok) throw 错('战斗程序加载失败，已保留存档', 'runtime');
    const text = await res.text();
    await 核对();
    if (已失效()) return;
    const s = 文档.createElement('script');
    s.textContent = text;
    (文档.head || 文档.documentElement).appendChild(s);
    s.remove();
  };
  const 执行 = async () => {
    let api = null, cx = null, 战 = null, 守卫 = null;
    let 已关闭 = false, 已启动 = false;
    const 原窗口 = window;
    const 文档 = 原窗口.document;
    const 页面终止 = new AbortController();
    const 页面隐藏 = () => { 已关闭 = true; 页面终止.abort(); };
    const 已失效 = () => 已关闭 || 原窗口.document !== 文档;
    window.addEventListener('pagehide', 页面隐藏);
    try {
      api = await window.ElecKoiReady;
      if (已关闭) throw 错('当前会话已关闭，未载入战斗', 'context');
      cx = await api.context.current();
      if (已关闭 || !cx || cx.scope !== 'current-character' || cx.surface !== 'character-frontend' || typeof cx.characterId !== 'string' || !cx.characterId || typeof cx.conversationId !== 'string' || !cx.conversationId) throw 错('上下文缺少有效角色或会话，已停止执行', 'context');
      const 核对 = async () => {
        const now = await api.context.current();
        if (已关闭 || !now || now.scope !== 'current-character' || now.surface !== 'character-frontend' || now.characterId !== cx.characterId || now.conversationId !== cx.conversationId) {
          已关闭 = true;
          throw 错('当前会话已变化，未载入战斗', 'context');
        }
      };
      await 核对();
      const 状态 = await api.variables.getState();
      if (!状态 || typeof 状态 !== 'object' || Array.isArray(状态)) throw 错('变量状态不是有效对象，已保留存档', 'state');
      const 变量 = Object.prototype.hasOwnProperty.call(状态, 'state') ? 状态.state : 状态;
      if (!变量 || typeof 变量 !== 'object' || Array.isArray(变量)) throw 错('变量状态数据包无效，已保留存档', 'state');
      const 原值 = 变量['战斗_态'];
      if (原值 == null || 原值 === '') {
        战 = null;
      } else {
        try { 战 = typeof 原值 === 'string' ? JSON.parse(原值) : 原值; } catch { throw 错('战斗状态无法解析，已保留存档', 'state'); }
        if (!战 || typeof 战 !== 'object' || Array.isArray(战)) throw 错('战斗状态不是有效JSON对象，已保留存档', 'state');
      }
      const 待 = 战 && (有(战.待处置) || 有(战.待演出));
      const 进行 = 战 && !战.结束 && (战.我 != null || 有(战.我方队));
      const 需旧 = !!(待 || 进行);
      const 版本 = 战?.本场程序版本;
      const 包 = !需旧 ? null : ((!版本 || String(版本) !== String(当前版本)) ? 取旧(版本) : null);
      const 目录 = 包 ? 包.目录 : 'cultivation/';
      const 入口 = 包 ? 包.入口 : 'battle.js';
      const 期望 = 包 ? 版本 : 当前版本;
      await 核对();
      const 现有 = globalThis.__战斗程序版本;
      if (现有 && String(现有) !== String(期望)) throw 错('已有其他战斗程序在运行，请打开角色列表再回这段对话后重试', 'mixed');
      if (!现有) await 载脚本(`${目录}runtime.js`, 文档, 核对, 已失效, 页面终止.signal);
      if (String(globalThis.__战斗程序版本) !== String(期望)) throw 错('战斗程序版本校验失败，已保留存档', 'version');
      await 核对();
      if (包) {
        const link = [...文档.querySelectorAll('link[href]')].find(x => x.getAttribute('href') === 'cultivation/battle.css');
        if (link) link.setAttribute('href', `${包.目录}battle.css`);
      }
      await 核对();
      守卫 = async () => { 已启动 = true; await 核对(); };
      globalThis.__核对旧场入口 = 守卫;
      const 载模块 = async href => {
        try { await import(href); }
        catch (e) {
          if (e?.status || 已关闭 || 已启动) throw e;
          const u = new URL(href);
          u.hash = '__战斗重试=1';
          try { await import(u.href); }
          catch (e2) { if (e2?.status) throw e2; throw 错('战斗程序加载失败，已保留存档', 'module'); }
        }
      };
      try { await 载模块(new URL(`${目录}${入口}`, 文档.baseURI).href); }
      catch (e) { if (e?.status) throw e; throw 错('战斗程序加载失败，已保留存档', 'module'); }
      await 核对();
      const 结果 = { archived: !!包, conversationId: cx.conversationId, characterId: cx.characterId, battleId: 战?.战斗ID ?? '', reason: '' };
      通知(结果);
      return 结果;
    } catch (e) {
      const 原因 = e?.status ? (e?.message || '战斗载入失败，已保留存档') : '战斗载入失败，已保留存档';
      const 结果 = { archived: false, conversationId: cx?.conversationId ?? '', characterId: cx?.characterId ?? '', battleId: 战?.战斗ID ?? '', reason: 原因, status: e?.status ?? 'error' };
      if (!已关闭) 通知(结果);
      return 结果;
    } finally {
      window.removeEventListener('pagehide', 页面隐藏);
      if (守卫 && globalThis.__核对旧场入口 === 守卫) delete globalThis.__核对旧场入口;
    }
  };
  载入战斗.进行中 = 执行().finally(() => { 载入战斗.进行中 = null; });
  return 载入战斗.进行中;
}

