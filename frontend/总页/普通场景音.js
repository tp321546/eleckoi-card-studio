(function (根) {
  'use strict';

  const 类别 = { bgm: 'BGM', ambient: '环境音' };
  const 常规码 = /#\s*(?:A\s*\d+|X\s*0\s*[BA])\b/gi;
  const 半角 = s => s.normalize('NFKC');

  function 创建(锚, 描述) {
    if (!锚) return null;
    const 素材 = new Map();
    for (const [码, 条] of Object.entries(描述)) {
      const 轨 = Object.keys(类别).find(k => 类别[k] === 条.类别);
      const src = 根.制作素材显示.地址(条.src);
      if (轨 && src) 素材.set(码, { 轨, 码, src, 名称: 条.名称, 播放: 条.播放 || {} });
    }
    if (!素材.size) return null;
    const 查 = (轨, 值) => 素材.get(值)?.轨 === 轨 ? 素材.get(值) :
      [...素材.values()].find(条 => 条.轨 === 轨 && 条.名称 === 值);
    const UI = document.createElement('div');
    UI.className = 'normal-scene-audio';
    UI.innerHTML = '<button type="button"></button><span role="status"></span>';
    const [按钮, 提示] = UI.children;
    锚.before(UI);

    const 轨道 = Object.fromEntries(Object.keys(类别).map(轨 => {
      const 音 = new Audio();
      音.preload = 'none';
      return [轨, { 音, 目标: null, 请求: 0, 试播: false }];
    }));
    let 已开启 = false, 会话, 节点, 上条, 错误 = '';

    function 控件() {
      按钮.textContent = 已开启 && !错误 ? '暂停场景声音' : '开启场景声音';
      UI.hidden = !Object.values(轨道).some(x => x.目标);
      提示.textContent = 错误;
    }

    function 播放(x) {
      if (!已开启 || !x.目标 || (document.hidden && x.目标.播放.失焦暂停 !== false) ||
          !x.音.paused || x.音.ended || x.试播) return;
      if (!x.音.getAttribute('src')) x.音.src = x.目标.src;
      else if (x.音.error) x.音.load();
      const 号 = ++x.请求;
      x.试播 = true;
      x.音.play().then(() => {
        if (x.请求 !== 号) return;
        x.试播 = false;
        控件();
      }, () => {
        if (x.请求 !== 号) return;
        x.试播 = false;
        错误 = '场景声音暂时无法播放，可点击重试。';
        控件();
      });
    }

    function 暂停(x) {
      x.请求++;
      x.试播 = false;
      x.音.pause();
    }
    function 设置(轨, 条) {
      const x = 轨道[轨];
      if (x.目标?.码 === 条?.码) {
        if (条 && x.音.ended) {
          x.音.currentTime = 0;
          播放(x);
        }
        return;
      }
      暂停(x);
      x.目标 = 条 || null;
      错误 = '';
      if (x.音.hasAttribute('src')) {
        x.音.removeAttribute('src');
        x.音.load();
      }
      if (!条) return;
      x.音.loop = 条.播放.循环 !== false;
      x.音.volume = Number.isFinite(条.播放.音量) ? Math.max(0, Math.min(100, 条.播放.音量)) / 100 : 1;
      播放(x);
    }

    function 收集(text, 动作) {
      const 解 = 根.引擎.拆屏(text);
      function 用块(块) {
        for (const 轨 of Object.keys(类别)) {
          const 值 = 块?.[轨];
          if (值 === null || 值 === false) 动作[轨] = null;
          else if (typeof 值 === 'string') {
            const 条 = 查(轨, 值.trim());
            if (条) 动作[轨] = 条;
          }
        }
      }
      for (const 屏 of 解.屏们) {
        用块(屏.界面);
        for (const m of 半角(屏.正文).matchAll(常规码)) {
          const 码 = m[0].replace(/\s/g, '').toUpperCase();
          const 条 = 素材.get(码);
          if (条) 动作[条.轨] = 条;
          else if (码 === '#X0B' || 码 === '#X0A') 动作[码.endsWith('B') ? 'bgm' : 'ambient'] = null;
        }
      }
      用块(解.尾块);
    }

    function 清空(ctx) {
      会话 = ctx;
      节点 = 上条 = null;
      for (const 轨 of Object.keys(类别)) 设置(轨, null);
      控件();
    }

    function 更新(ctx, items, 状态) {
      if (ctx !== 会话) 清空(ctx);
      const 图 = 根.__普通剧情图;
      const 新节点 = 图 ? (状态?.会话 === ctx.conversationId ? 状态.音乐节点 : '') : '';
      if (图 && !新节点) {
        if (节点) {
          节点 = null;
          for (const 轨 of Object.keys(类别)) 设置(轨, null);
          控件();
        }
        return;
      }
      const 列 = items.filter(m => m?.role === 'assistant' && m.status === 'complete' && m.id && typeof m.content === 'string');
      const 动作 = {};
      const 切场 = 新节点 !== 节点;
      if (切场) {
        const 乐 = 图?.节点.find(n => n.id === 新节点)?.音乐;
        for (const [轨, 值] of Object.entries(乐 || {})) {
          const 条 = 查(轨, 值);
          if (值 === false || 条) 动作[轨] = 条 || null;
        }
      }
      const 原位 = 上条 ? 列.findIndex(m => m.id === 上条.id) : -1;
      let 新回 = 原位 >= 0 ? 列.slice(原位 + (列[原位].content === 上条.content ? 1 : 0)) : (上条 ? 列.slice(-1) : 列);
      if (图) 新回 = 新回.filter(m => m.variableState?.当前节点 === 新节点 ||
        (!切场 && m.variableState?.当前节点 == null));
      for (const m of 新回) 收集(m.content, 动作);
      节点 = 新节点;
      上条 = 列.at(-1) || 上条;
      for (const [轨, 条] of Object.entries(动作)) 设置(轨, 条);
      控件();
    }

    按钮.addEventListener('click', () => {
      已开启 = !已开启 || !!错误;
      错误 = '';
      for (const x of Object.values(轨道)) {
        if (已开启) 播放(x);
        else 暂停(x);
      }
      控件();
    });
    document.addEventListener('visibilitychange', () => {
      for (const x of Object.values(轨道)) {
        if (document.hidden && x.目标?.播放.失焦暂停 !== false) 暂停(x);
        else if (!document.hidden && !错误) 播放(x);
      }
    });
    根.addEventListener('pagehide', () => Object.values(轨道).forEach(暂停));
    控件();
    return { 更新, 清空 };
  }

  根.普通场景声 = Object.freeze({ 创建 });
})(window);
