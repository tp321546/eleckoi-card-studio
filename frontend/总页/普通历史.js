(function (根) {
  'use strict';

  const 批量 = 30;
  const 同会话 = (a, b) => a?.conversationId === b?.conversationId && a?.characterId === b?.characterId;

  async function 当前(api) {
    const ctx = await api.context.current();
    if (typeof ctx?.conversationId !== 'string' || !ctx.conversationId.trim()) throw new Error('消息会话无效');
    return { conversationId: ctx.conversationId, characterId: ctx.characterId };
  }

  function 核对页(页, ctx) {
    if (!Array.isArray(页?.items)) throw new Error('消息列表形状无效');
    if (页.items.some(m => m?.conversationId && m.conversationId !== ctx.conversationId)) throw new Error('消息所属会话不一致');
    return 页;
  }

  async function 读页(api, ctx) {
    const 消息 = api.messages;
    if (typeof 消息.getPage === 'function') return 核对页(await 消息.getPage(), ctx);
    const 返回 = typeof 消息.list === 'function' ? await 消息.list() : [await 消息.current()];
    const items = Array.isArray(返回) ? 返回 : 返回?.items || 返回?.messages;
    return 核对页({ items, hasMore: false, beforeSequence: null }, ctx);
  }

  function 创建(api, 容器, 消息HTML, 声音锚, 允许重试, 已确认空回) {
    const 工具 = document.createElement('div');
    工具.className = 'normal-history-tools';
    工具.innerHTML = '<button type="button" data-load-older>查看更早的消息</button>' +
      '<button type="button" data-back-latest>回到最新</button><span role="status"></span>';
    const [往前, 回末, 提示] = 工具.children;
    const 模板 = document.createElement('template');
    const 节点表 = new Map();
    const 场景音 = 根.建立普通场景音?.(声音锚);
    const 节点视频 = 根.普通节点视频?.创建?.(根.__普通视频表);
    const 恢复条 = document.createElement('div');
    const 恢复提示 = document.createElement('span');
    const 重试钮 = document.createElement('button');
    const 重试入口 = 声音锚 && 允许重试 && 根.玩家会话操作?.创建普通正文重试?.(api, 更新重试, 允许重试);
    if (重试入口) {
      恢复条.className = 'normal-history-tools';
      恢复提示.setAttribute('role', 'status');
      重试钮.type = 'button';
      重试钮.textContent = '重试这一句';
      重试钮.addEventListener('click', 重试入口.重试);
      恢复条.hidden = true;
      恢复条.append(恢复提示, 重试钮);
      声音锚.before(恢复条);
    }
    let 会话, 刷新中;
    容器.replaceChildren(工具);
    工具.hidden = true;

    function 更新重试(状态, 用户) {
      if (!状态 && document.activeElement === 重试钮) 声音锚.querySelector('textarea, input')?.focus();
      恢复条.hidden = !状态;
      重试钮.disabled = 状态 !== '可重试';
      恢复提示.textContent = 状态 === '运行' ? '正在重试这一句' : 状态 === '宿主重试'
        ? '这一轮没有可显示的正式正文。请在宿主会话中重试。' : '这一轮没有可显示的正式正文。';
      if (用户) 已确认空回?.(用户);
    }

    function 换会话(ctx) {
      if (同会话(会话?.ctx, ctx)) return 会话;
      if (会话 && 重试入口) 更新重试('');
      会话 = { ctx, 页: null, 容量: 批量, 读代: 0, 加载中: false };
      场景音?.清空(ctx);
      节点视频?.清空(ctx);
      容器.replaceChildren(工具);
      节点表.clear();
      提示.textContent = '';
      工具.hidden = true;
      return 会话;
    }

    function 还能读(页) {
      return 页?.hasMore === true && Number.isSafeInteger(页.beforeSequence) && typeof api.messages.pageOlder === 'function';
    }

    function 业务列(条们) {
      const 首 = 会话?.业务首条;
      if (!首 || 条们.some(m => m?.conversationId && m.conversationId !== 会话.ctx.conversationId)) return 条们;
      let 起 = 条们.findIndex(m => m?.id === 首.id);
      if (起 < 0 && Number.isSafeInteger(首.sequence)) {
        起 = 条们.findIndex(m => Number.isSafeInteger(m?.sequence) && m.sequence >= 首.sequence);
      }
      return 起 > 0 ? 条们.slice(起) : 条们;
    }

    function 滚动容器() {
      if (/^(auto|scroll)$/.test(getComputedStyle(容器).overflowY) && 容器.clientHeight > 0) return 容器;
      return document.scrollingElement;
    }

    /* 页脚和渲染签必须拿到同一份位置上下文：初次开场 / 当前最后一条 / 历史。
       历史消息只认自己的 variableState，不能再借当前宿主值或作者初值。 */
    function 活节点() {
      const 状态 = 根.__普通剧情?.状态?.();
      const v = 状态?.变量?.当前节点;
      if (v != null && String(v).trim()) return String(v);
      return 状态?.音乐节点 ? String(状态.音乐节点) : '';
    }

    function 消息上下文(状态, 条们, 位) {
      const 会话id = 状态?.ctx?.conversationId;
      const 有更早 = 状态?.页?.hasMore === true;
      const 回 = 根.普通回复;
      if (回 && typeof 回.上下文 === 'function') return 回.上下文(条们, 位, 会话id, { 有更早, 当前节点: 活节点() });
      return { 阶段: (位 === 条们.length - 1 && !有更早) ? '当前' : '历史', 会话: typeof 会话id === 'string' ? 会话id : '' };
    }

    function 渲染签(m, 上下) {
      return JSON.stringify([m.role || m.author || m.sender || m.角色 || m.from || m.isUser,
        m.status, m.speakerName, m.content ?? m.text ?? m.正文, m.displayContent, m.attachments,
        m.variableState?.玩家代言档位, 根.普通回复?.变量行(m.variableState, 上下), 上下?.节点, 上下?.场景]);
    }

    function 更新视图(状态, 到末, 翻页) {
      const 页 = 状态.页, 条们 = 页.items.filter(Boolean), 业务 = 业务列(条们);
      const 滚 = 滚动容器();
      const 在底部 = 滚.scrollHeight - 滚.scrollTop - 滚.clientHeight < 60;
      const 顶 = 滚 === 容器 ? 滚.getBoundingClientRect().top : 0;
      const 贴末 = 到末 || (在底部 && !翻页);
      const 锚 = 贴末 ? null :
        [...容器.children].slice(1).find(el => el.getBoundingClientRect().bottom > 顶);
      const 原位 = 锚?.getBoundingClientRect().top;
      const 保留 = new Set();
      let 下个 = 工具.nextElementSibling;
      const 起 = Math.max(0, 条们.length - 状态.容量);
      for (let i = 起; i < 条们.length; i++) {
        const m = 条们[i];
        const id = m.id || m.messageId || 'legacy-' + i;
        if (保留.has(id)) continue;
        const 位 = 业务.indexOf(m);
        const 上下 = 位 >= 0 ? 消息上下文(状态, 业务, 位) :
          { 阶段: '历史', 会话: typeof 状态?.ctx?.conversationId === 'string' ? 状态.ctx.conversationId : '' };
        let 项 = 节点表.get(id);
        const 签 = 渲染签(m, 上下);
        if (项?.签 !== 签) {
          let 显示消息 = m;
          const 清洗 = 根.玩家会话操作?.显示用户正文;
          if (m.role === 'user' && typeof 清洗 === 'function') {
            const 键 = m.content != null ? 'content' : m.text != null ? 'text' : '正文';
            const 内容 = m[键];
            const 正文 = typeof 内容 === 'string' ? 清洗(内容) : 内容;
            const 展示 = typeof m.displayContent === 'string' ? 清洗(m.displayContent) : m.displayContent;
            if (正文 !== 内容 || 展示 !== m.displayContent) {
              显示消息 = { ...m };
              if (正文 !== 内容) 显示消息[键] = 正文;
              if (展示 !== m.displayContent) 显示消息.displayContent = 展示;
            }
          }
          const html = 消息HTML(显示消息, 上下);
          if (!html) continue;
          if (项?.html === html) {
            项.签 = 签;
          } else {
            模板.innerHTML = html;
            const 节点 = 模板.content.firstElementChild;
            if (项) {
              if (项.节点 === 下个) 下个 = 节点;
              项.节点.replaceWith(节点);
            }
            项 = { 签, html, 节点 };
            节点表.set(id, 项);
          }
        }
        保留.add(id);
        if (项.节点 !== 下个) 容器.insertBefore(项.节点, 下个);
        下个 = 项.节点.nextElementSibling;
      }
      for (const [id, 项] of 节点表) if (!保留.has(id)) {
        项.节点.remove();
        节点表.delete(id);
      }
      往前.hidden = !起 && !还能读(页);
      往前.disabled = 状态.加载中;
      回末.hidden = 状态.容量 === 批量;
      回末.disabled = 状态.加载中;
      工具.hidden = 往前.hidden && 回末.hidden && !提示.textContent;
      if (贴末) 滚.scrollTop = 滚.scrollHeight;
      else if (锚?.isConnected) 滚.scrollTop += 锚.getBoundingClientRect().top - 原位;
      /* 消息节点已带宿主 id 时，由共享菜单在同一节点下挂官方 K3.1 逐条操作。 */
      if (根.玩家会话菜单 && typeof 根.玩家会话菜单.挂载逐条操作 === 'function') {
        根.玩家会话菜单.挂载逐条操作(容器);
      }
    }

    async function 读最新() {
      const ctx = await 当前(api);
      const 状态 = 换会话(ctx);
      if (状态.加载中) return null;
      const 读代 = 状态.读代;
      const 页 = await 读页(api, ctx);
      const 后 = await 当前(api);
      if (会话 !== 状态 || 状态.读代 !== 读代) return null;
      if (!同会话(ctx, 后)) { 换会话(后); return null; }
      const 首次 = !状态.页;
      if (!状态.业务首条) 状态.业务首条 = 页.items.find(m => m?.id);
      if (!首次 && 状态.容量 > 批量) {
        const 首条 = 状态.页.items.at(-状态.容量);
        const 首位 = 首条?.id ? 页.items.findIndex(m => m?.id === 首条.id) : -1;
        if (首位 >= 0) 状态.容量 = Math.max(批量 + 1, 页.items.length - 首位);
      }
      状态.页 = 页;
      const 末 = 页.items.at(-1);
      if (末?.role === 'user') void 重试入口?.刷新(末);
      更新视图(状态, 首次);
      同步声音();
      return { items: 业务列(页.items), 会话: ctx.conversationId };
    }

    function 刷新() {
      if (!刷新中) 刷新中 = 读最新().finally(() => { 刷新中 = null; });
      return 刷新中;
    }

    async function 核对会话(状态) {
      const ctx = await 当前(api);
      if (会话 !== 状态) return false;
      if (!同会话(ctx, 状态.ctx)) { 换会话(ctx); return false; }
      return true;
    }

    async function 取前一页(页, 状态) {
      try {
        return 核对页(await api.messages.pageOlder(页.beforeSequence), 状态.ctx);
      } catch (e) {
        if (!String(e?.code || e?.message).includes('STALE_HISTORY_CURSOR') || !await 核对会话(状态)) throw e;
        const 新页 = await 读页(api, 状态.ctx);
        const 首 = 页.items.find(m => m?.id);
        if (!还能读(新页) || (首 && 新页.items.findIndex(m => m?.id === 首.id) > 0)) return 新页;
        if (!await 核对会话(状态)) throw e;
        return 核对页(await api.messages.pageOlder(新页.beforeSequence), 状态.ctx);
      }
    }

    往前.addEventListener('click', async () => {
      const 状态 = 会话;
      if (!状态?.页 || 状态.加载中) return;
      状态.加载中 = true;
      状态.读代++;
      往前.disabled = 回末.disabled = true;
      提示.textContent = '';
      try {
        if (!await 核对会话(状态)) return;
        let 页 = 状态.页;
        const 初起 = Math.max(0, 页.items.length - 状态.容量);
        const 初见 = 页.items[初起]?.id;
        const 原起 = p => {
          const 位 = 初见 ? p.items.findIndex(m => m?.id === 初见) : -1;
          return 位 < 0 ? Math.max(0, p.items.length - 状态.容量) : 位;
        };
        if (初起 === 0 && 还能读(页)) {
          页 = await 读页(api, 状态.ctx);
          if (!await 核对会话(状态)) return;
          if (原起(页) === 0 && 还能读(页)) 页 = await 取前一页(页, 状态);
          if (!await 核对会话(状态)) return;
        }
        const 起 = 原起(页);
        if (起 > 0 || 状态.容量 > 批量) 状态.容量 = Math.max(批量, 页.items.length - Math.max(0, 起 - 批量));
        状态.页 = 页;
      } catch (e) {
        if (会话 === 状态) 提示.textContent = '暂时读不到更早的消息，请重试。';
      } finally {
        状态.加载中 = false;
        if (会话 === 状态) 更新视图(状态, false, true);
      }
    });

    回末.addEventListener('click', () => {
      if (!会话?.页 || 会话.加载中) return;
      会话.容量 = 批量;
      提示.textContent = '';
      更新视图(会话, true);
    });

    function 同步声音() {
      if (!会话?.页) return;
      const 状态 = 根.__普通剧情?.状态();
      场景音?.更新(会话.ctx, 业务列(会话.页.items), 状态);
      节点视频?.更新(会话.ctx, 状态);
    }

    return { 刷新, 业务列, 同步声音, 标识: () => 会话?.ctx };
  }

  根.普通消息历史 = Object.freeze({ 创建 });
})(window);
