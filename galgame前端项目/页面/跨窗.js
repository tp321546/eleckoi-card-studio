(function (根) {
  'use strict';

  const 初始化请求 = '（新窗口初始化）请沿用当前剧情状态。本轮只输出【界面】{JSON}，正文留空。';

  function 初始化内容(交接) {
    return 交接.剧情 ? 初始化请求 + '\n以下是旧窗口最近的记录，供衔接剧情时参考。\n' + 交接.剧情 : 初始化请求;
  }

  function 界面块(text) {
    const raw = String(text || '').trim();
    const final = raw.match(/^<FINAL>([\s\S]*)<\/FINAL>$/u);
    const match = (final ? final[1].trim() : raw).match(/^【界面】\s*(\{[\s\S]*\})$/u);
    if (!match) throw Error('新窗口第一轮需要只输出【界面】JSON');
    let block;
    try { block = JSON.parse(match[1]); }
    catch { throw Error('新窗口的界面数据格式无效'); }
    for (const key of ['场景', 'cg', '立绘', '表情', '位置', '视频', 'bgm', 'ambient', 'sfx']) {
      if (block[key] != null && typeof block[key] !== 'string') throw Error('界面字段「' + key + '」需要素材名或文本');
    }
    for (const key of ['在场', '选项']) {
      if (block[key] != null && !(Array.isArray(block[key]) && block[key].every(item => typeof item === 'string'))) throw Error('界面字段「' + key + '」需要文本数组');
    }
    // 续窗沿用交接快照的剧情节点，初始化回复只恢复舞台表现。
    delete block.节点;
    return block;
  }

  function 创建(api, 存储) {
    const 键 = (种类, 角色, 会话) => ['eleckoi.gal.window.v1', 种类, 角色, 会话].map(encodeURIComponent).join(':');
    const 读 = key => JSON.parse(存储.getItem(key) || 'null');
    const 写 = (key, value) => 存储.setItem(key, JSON.stringify(value));
    const 转出键 = 身份 => 键('out', 身份.角色, 身份.会话);
    const 转入键 = 身份 => 键('in', 身份.角色, 身份.会话);
    const 放弃键 = 身份 => 键('void', 身份.角色, 身份.会话);
    const 交接号 = (角色, 从, 到) => ['eleckoi.gal.handoff.v1', 角色, 从, 到].map(encodeURIComponent).join(':');

    async function 取身份() {
      const ctx = await api.context.current();
      if (!ctx?.characterId || !ctx?.conversationId) throw Error('无法确认角色与当前窗口');
      return { 角色: ctx.characterId, 会话: ctx.conversationId };
    }

    async function 核对身份(原) {
      const 今 = await 取身份();
      if (今.角色 !== 原.角色 || 今.会话 !== 原.会话) throw Error('当前窗口已切换');
    }

    function 读放弃(身份) {
      const 放弃 = 读(放弃键(身份));
      if (放弃?.版本 !== 1 || typeof 放弃.到 !== 'string' || 放弃.到 !== 身份.会话) return null;
      return 放弃;
    }

    function 写放弃(身份, 来源, 指针, 原因) {
      const 放弃 = {
        版本: 1,
        角色: 身份.角色,
        从: 来源.会话,
        到: 身份.会话,
        交接编号: typeof 指针?.交接编号 === 'string' ? 指针.交接编号 : '',
        原因: String(原因 || '留在当前对话'),
        时间: new Date().toISOString()
      };
      写(放弃键(身份), 放弃);
      return 放弃;
    }

    function 取消错误(交接) {
      const 错误 = Error('这个后续窗口已在原窗口被取消');
      错误.code = 'HANDOFF_CANCELED';
      错误.取消 = 交接 || null;
      return 错误;
    }

    function 去向(身份) {
      let 指针 = 读(转出键(身份));
      if (!(指针?.版本 === 1 && typeof 指针.到 === 'string' && 指针.到 !== 身份.会话)) return null;
      const 目标 = {角色: 身份.角色, 会话: 指针.到};
      const 目标交接 = 读(转入键(目标));
      if (读放弃(目标) || 目标交接?.阶段 === '已取消' || 目标交接?.取消 === true ||
        指针.取消 === true || 指针.阶段 === '已取消') return null;
      if (!指针.交接编号) {
        try {
          const 入站 = 读(转入键(目标));
          if (入站?.版本 === 1 && 入站.角色 === 身份.角色 && 入站.从 === 身份.会话 && 入站.到 === 目标.会话 && 入站.阶段 === '待恢复') {
            核对交接指针(目标, 入站);
            指针 = 读(转出键(身份)) || 指针;
          }
        } catch {}
      }
      if (读放弃(目标) || 指针?.取消 === true || 指针?.阶段 === '已取消') return null;
      return 指针?.版本 === 1 && typeof 指针.到 === 'string' && 指针.到 !== 身份.会话 ? 指针 : null;
    }

    function 核对交接指针(身份, 交接) {
      if (!交接 || 交接.版本 !== 1 || 交接.角色 !== 身份.角色 || 交接.到 !== 身份.会话 ||
        !交接.从 || 交接.从 === 交接.到 || !['待恢复', '已恢复', '待核对'].includes(交接.阶段) ||
        (交接.交接编号 != null && typeof 交接.交接编号 !== 'string') ||
        !交接.变量 || typeof 交接.变量 !== 'object' || Array.isArray(交接.变量)) throw Error('新窗口交接记录无效');
      const 来源 = {角色:交接.角色, 会话:交接.从};
      const 来源键 = 转出键(来源);
      const 指针 = 读(来源键);
      if (!指针 || 指针.版本 !== 1 || typeof 指针.到 !== 'string' || 指针.到 !== 交接.到 ||
        (Object.hasOwn(指针, '角色') && 指针.角色 !== 交接.角色) ||
        (Object.hasOwn(指针, '从') && 指针.从 !== 交接.从)) {
        throw Error('来源窗口的交接编号或目标窗口不一致，暂不能休眠旧窗口');
      }
      const 应有编号 = 交接号(交接.角色, 交接.从, 交接.到);
      const 记录编号 = typeof 交接.交接编号 === 'string' && 交接.交接编号 ? 交接.交接编号 : '';
      const 指针编号 = typeof 指针.交接编号 === 'string' && 指针.交接编号 ? 指针.交接编号 : '';
      if ((记录编号 && 记录编号 !== 应有编号) || (指针编号 && 指针编号 !== 应有编号)) {
        throw Error('来源窗口的交接编号或目标窗口不一致，暂不能休眠旧窗口');
      }
      let 新交接 = 交接;
      let 新指针 = 指针;
      let 改交接 = false;
      let 改指针 = false;
      if (!记录编号) { 新交接 = {...交接, 交接编号:应有编号}; 改交接 = true; }
      if (!指针编号) { 新指针 = {...指针, 交接编号:应有编号}; 改指针 = true; }
      if (新交接.阶段 === '待恢复' && 新指针.休眠 === true) { 新指针 = {...新指针, 休眠:false}; 改指针 = true; }
      if (改指针) 写(来源键, 新指针);
      if (改交接) 写(转入键(身份), 新交接);
      return 新交接;
    }

    function 本窗交接(身份) {
      const 放弃 = 读放弃(身份);
      if (放弃) throw 取消错误(放弃);
      const 交接 = 读(转入键(身份));
      if (交接 == null) return null;
      if (交接.阶段 === '已取消' || 交接.取消 === true) throw 取消错误(交接);
      return 核对交接指针(身份, 交接);
    }

    async function 准备(身份, 取快照, 保存回看) {
      await 核对身份(身份);
      let 指针 = 去向(身份);
      if (指针) {
        const 目标身份 = {角色: 身份.角色, 会话: 指针.到};
        const 入站 = 读(转入键(目标身份));
        if (入站 == null || 入站.阶段 === '待恢复') {
          return {到: 指针.到, 新建: false, 交接编号: 指针.交接编号 || ''};
        }
        throw Error('后续窗口已经接管，不能重复准备');
      }
      const 前一快照 = await 取快照();
      if (!前一快照?.变量 || typeof 前一快照.变量 !== 'object' || Array.isArray(前一快照.变量)) throw Error('无法读取当前窗口的进度');
      if (await 保存回看() === false) throw Error('旧窗口的回看记录未保存，请重试。');
      await 核对身份(身份);
      /* 落回看可能翻很多页；期间剧情若又前进一步，旧快照就会让新窗口倒退。
         这里再取一次，只有前后节点与变量完全一致才创建后续会话。 */
      const 快照 = await 取快照();
      if (!快照?.变量 || typeof 快照.变量 !== 'object' || Array.isArray(快照.变量)) throw Error('无法读取当前窗口的进度');
      if (前一快照.节点 !== 快照.节点 || !相同(前一快照.变量, 快照.变量)) {
        throw Error('准备后续窗口期间剧情又有变化，本次未创建新窗口；请完成当前一轮后重试。');
      }
      await 核对身份(身份);
      const 答复 = await api.chat.create({title: 快照.标题});
      const 到 = 答复?.chat?.id || 答复?.id;
      if (typeof 到 !== 'string' || 到 === 身份.会话) throw Error('宿主未返回新的窗口编号');
      const 目标 = {角色:身份.角色, 会话:到};
      const 交接编号 = 交接号(身份.角色, 身份.会话, 到);
      const 准备于 = new Date().toISOString();
      写(转入键(目标), {...快照, 版本:1, 角色:身份.角色, 从:身份.会话, 到, 阶段:'待恢复', 交接编号, 准备于});
      指针 = {版本:1, 到, 休眠:false, 交接编号, 阶段:'待前往', 准备于};
      写(转出键(身份), 指针);
      return {到, 新建: true, 交接编号};
    }

    async function 接续(身份) {
      await 核对身份(身份);
      let 指针 = 去向(身份);
      if (!指针) throw Error('没有待前往的后续窗口，请先准备后续窗口');
      const 目标身份 = {角色: 身份.角色, 会话: 指针.到};
      let 入站 = 读(转入键(目标身份));
      if (入站 != null) {
        if (入站.角色 !== 身份.角色 || 入站.从 !== 身份.会话 || 入站.到 !== 指针.到) {
          throw Error('旧窗口的交接记录与目标窗口不一致');
        }
        核对交接指针(目标身份, 入站);
        指针 = 读(转出键(身份)) || 指针;
        入站 = 读(转入键(目标身份));
        if (!指针 || 指针.到 !== 入站?.到) throw Error('旧窗口的交接记录与目标窗口不一致');
      }
      const 应有编号 = 交接号(身份.角色, 身份.会话, 指针.到);
      const 指针编号 = typeof 指针.交接编号 === 'string' && 指针.交接编号 ? 指针.交接编号 : '';
      if (指针编号 && 指针编号 !== 应有编号) throw Error('旧窗口的交接编号与目标窗口不一致');
      if (!指针编号) {
        if (入站 == null && 指针.休眠 !== true) throw Error('旧窗口的交接编号缺失，请清理后重试');
        指针 = {...指针, 交接编号:应有编号};
        写(转出键(身份), 指针);
      }
      /* 真正前往前只允许刷新“待恢复”候选的变量快照；已恢复/待核对一律按既有接管保护。 */
      if (入站?.阶段 === '待恢复') {
        const 当前 = await api.variables.getState();
        if (当前 && typeof 当前 === 'object' && !Array.isArray(当前) && !相同(当前, 入站.变量)) {
          入站 = {...入站, 变量: 当前, 快照更新于:new Date().toISOString()};
          写(转入键(目标身份), 入站);
        }
      }
      await 核对身份(身份);
      const 已开 = await api.chat.open(指针.到);
      const 编号 = 已开?.chat?.id || 已开?.id;
      if (编号 !== 指针.到) throw Error('新窗口尚未得到宿主的后台选择，可以重试打开');
      return 编号;
    }

    async function 打开(身份, 取快照, 保存回看) {
      await 准备(身份, 取快照, 保存回看);
      return await 接续(身份);
    }

    async function 取消候选(身份, 原因) {
      /* 不调用 api.context.current：旧页可能已经 pagehide / FRAME_CLOSED，
         但“留在当前对话”必须仍能撤销本机候选。 */
      const 指针 = 读(转出键(身份));
      if (!指针 || 指针.版本 !== 1 || typeof 指针.到 !== 'string' || 指针.到 === 身份.会话) {
        return {取消: false, 原因: '没有待接管的后续窗口'};
      }
      const 目标身份 = {角色: 身份.角色, 会话: 指针.到};
      const 入站 = 读(转入键(目标身份));
      const 应有编号 = 交接号(身份.角色, 身份.会话, 指针.到);
      if (指针.交接编号 && 指针.交接编号 !== 应有编号) throw Error('旧窗口的交接编号与目标窗口不一致，暂不能撤销候选');
      if (入站 && 入站.交接编号 && 入站.交接编号 !== 应有编号) throw Error('旧窗口的交接编号与目标窗口不一致，暂不能撤销候选');
      if (入站 && (入站.版本 !== 1 || 入站.角色 !== 身份.角色 || 入站.从 !== 身份.会话 || 入站.到 !== 指针.到)) {
        throw Error('旧窗口的交接记录与目标窗口不一致，暂不能撤销候选');
      }
      if (指针.休眠 === true || 入站?.阶段 === '已恢复' || 入站?.阶段 === '待核对' || 入站?.阶段 === '已取消' || 入站?.取消 === true) {
        if (入站?.阶段 === '已取消' || 入站?.取消 === true) {
          const 放弃 = 读放弃(目标身份) || 写放弃(目标身份, 身份, 指针, 原因);
          写(转出键(身份), {
            ...指针,
            阶段: '已取消',
            取消: true,
            取消于: 放弃.时间
          });
          return {取消: true, 到: 指针.到, 交接编号: 指针.交接编号 || '', 已取消: true, 放弃};
        }
        const 错误 = Error('后续窗口已经接管，不能留在当前对话');
        错误.code = 'HANDOFF_ALREADY_ACCEPTED';
        throw 错误;
      }
      const 放弃 = 写放弃(目标身份, 身份, 指针, 原因);
      if (入站) {
        写(转入键(目标身份), {
          ...入站,
          阶段: '已取消',
          取消: true,
          取消原因: 放弃.原因,
          取消于: 放弃.时间
        });
      }
      写(转出键(身份), {
        ...指针,
        阶段: '已取消',
        取消: true,
        取消于: 放弃.时间
      });
      return {取消: true, 到: 指针.到, 交接编号: 指针.交接编号 || '', 放弃};
    }

    async function 返回原对话(身份) {
      const 放弃 = 读放弃(身份);
      if (!放弃 || typeof 放弃.从 !== 'string' || !放弃.从) throw Error('没有可返回的原对话记录');
      await 核对身份(身份);
      const 已开 = await api.chat.open(放弃.从);
      const 编号 = 已开?.chat?.id || 已开?.id;
      if (编号 !== 放弃.从) throw Error('宿主尚未确认返回原对话，可以从消息列表手动返回');
      return 编号;
    }

    function 相同(原, 候) {
      if (Object.is(原, 候)) return true;
      if (!原 || !候 || typeof 原 !== 'object' || typeof 候 !== 'object' || Array.isArray(原) !== Array.isArray(候)) return false;
      const keys = Object.keys(原);
      return keys.length === Object.keys(候).length && keys.every(key => Object.hasOwn(候, key) && 相同(原[key], 候[key]));
    }

    async function 确认来源(身份, 交接) {
      await 核对身份(身份);
      交接 = 核对交接指针(身份, 交接);
      if (交接.阶段 === '待恢复') throw Error('新窗口的进度尚未恢复，暂不能休眠旧窗口');
      const 来源 = {角色:交接.角色, 会话:交接.从};
      const 来源键 = 转出键(来源);
      let 指针 = 读(来源键);
      if (!指针 || 指针.版本 !== 1 || 指针.到 !== 交接.到 || 指针.交接编号 !== 交接.交接编号) {
        throw Error('来源窗口的交接编号或目标窗口不一致，暂不能休眠旧窗口');
      }
      await 核对身份(身份);
      指针 = 读(来源键);
      if (!指针 || 指针.版本 !== 1 || 指针.到 !== 交接.到 || 指针.交接编号 !== 交接.交接编号) {
        throw Error('来源窗口的交接编号或目标窗口不一致，暂不能休眠旧窗口');
      }
      if (指针.休眠 !== true) 写(来源键, {...指针, 休眠:true});
      return 交接;
    }

    async function 接收(身份) {
      let 交接 = 本窗交接(身份);
      if (!交接) return 交接;
      await 核对身份(身份);
      if (交接.阶段 === '待恢复') {
        const 当前 = await api.variables.getState();
        const 对应 = value => value && Object.entries(交接.变量).every(([key, val]) => Object.hasOwn(value, key) && 相同(value[key], val));
        if (!对应(当前)) {
          const 页 = await api.messages.getPage();
          if (页?.items?.some(m => m.role === 'user')) throw Error('后续窗口已经开始对话，无法覆盖现有进度');
          await 核对身份(身份);
          交接 = 核对交接指针(身份, 交接);
          await api.variables.merge(交接.变量);
          if (!对应(await api.variables.getState())) throw Error('新窗口的进度尚未保存成功');
        }
        await 核对身份(身份);
        交接 = 核对交接指针(身份, 交接);
        交接 = {...交接, 阶段:'已恢复'};
        写(转入键(身份), 交接);
      }
      await 确认来源(身份, 交接);
      return 交接;
    }

    let 重新生成初始化锁 = new Set();

    function 同编号(甲, 乙) {
      if (甲 == null || 乙 == null) return 甲 == null && 乙 == null;
      return String(甲) === String(乙);
    }

    function 初始化解析错误(原因) {
      const 错误 = 原因 instanceof Error ? 原因 : new Error(String(原因 || '初始化回复无法解析'));
      错误.code = 'GAL_INVALID_INIT_REPLY';
      return 错误;
    }

    function 同一初始化交接(甲, 乙) {
      return Boolean(甲 && 乙 && 甲.版本 === 1 && 甲.角色 === 乙.角色 && 甲.从 === 乙.从 &&
        甲.到 === 乙.到 && 甲.阶段 === '待核对' && 乙.阶段 === '待核对' &&
        同编号(甲.交接编号, 乙.交接编号) && 同编号(甲.请求编号, 乙.请求编号) &&
        同编号(甲.回复编号, 乙.回复编号));
    }

    function 记录初始化坏回复(key, 交接, 请求, 回答) {
      const 新交接 = {...交接, 阶段:'待核对'};
      if (请求?.id == null) delete 新交接.请求编号;
      else 新交接.请求编号 = 请求.id;
      if (回答?.id == null) delete 新交接.回复编号;
      else 新交接.回复编号 = 回答.id;
      if (交接.阶段 !== '待核对' || !同编号(交接.请求编号, 新交接.请求编号) ||
        !同编号(交接.回复编号, 新交接.回复编号)) 写(key, 新交接);
      return 新交接;
    }

    function 找到初始化回复(消息, 交接, 内容) {
      const 请求 = 消息.findIndex(m => m.role === 'user' && m.content === 内容 &&
        (!交接.请求编号 || m.id === 交接.请求编号));
      const 下一轮 = 消息.findIndex((m, i) => i > 请求 && m.role === 'user');
      const 回答 = 请求 < 0 ? null : 消息.slice(请求 + 1, 下一轮 < 0 ? undefined : 下一轮)
        .find(m => m.role === 'assistant' && m.status === 'complete');
      return {请求: 请求 < 0 ? null : 消息[请求], 回答};
    }

    async function 初始化(身份) {
      let 交接 = 本窗交接(身份);
      if (!交接 || 交接.阶段 === '待恢复') throw Error('新窗口的进度尚未恢复');
      await 核对身份(身份);
      const key = 转入键(身份);
      const 内容 = 初始化内容(交接);
      if (交接.阶段 === '已恢复') {
        const 页 = await api.messages.getPage();
        const 基线 = (页?.items || []).map(m => String(m.id));
        await 核对身份(身份);
        交接 = {...交接, 阶段:'待核对', 基线};
        写(key, 交接);
        const 回执 = await api.chat.send(内容);
        if (回执?.accepted === false) {
          写(key, {...交接, 阶段:'已恢复'});
          throw Error('ElecKoi 尚未接收新窗口初始化请求');
        }
        if (回执?.conversationId && 回执.conversationId !== 身份.会话) throw Error('初始化消息返回了其他窗口的回执');
        if (回执?.messageId) {
          交接 = {...交接, 请求编号:回执.messageId};
          写(key, 交接);
        }
      }
      await 核对身份(身份);
      const 页 = await api.messages.getPage();
      const 新消息 = (页?.items || []).filter(m => !交接.基线.includes(String(m.id)));
      const {请求, 回答} = 找到初始化回复(新消息, 交接, 内容);
      if (!回答) throw Error('还没有读到完整的新窗口回复，可以重新核对');
      try {
        return 界面块(回答.content);
      } catch (原因) {
        记录初始化坏回复(key, 交接, 请求, 回答);
        throw 初始化解析错误(原因);
      }
    }

    async function 重新生成初始化(身份) {
      const 锁键 = JSON.stringify([身份?.角色 ?? null, 身份?.会话 ?? null]);
      if (重新生成初始化锁.has(锁键)) throw Error('初始化回复正在重新生成，请勿重复操作');
      重新生成初始化锁.add(锁键);
      try {
        await 核对身份(身份);
        const key = 转入键(身份);
        const 交接 = 本窗交接(身份);
        if (!交接 || 交接.阶段 !== '待核对') throw Error('当前没有待核对的新窗口初始化');
        if (交接.请求编号 == null || 交接.回复编号 == null ||
          !String(交接.请求编号) || !String(交接.回复编号)) {
          return await 初始化(身份);
        }
        const 原交接 = 交接;
        const 内容 = 初始化内容(原交接);
        const 原页 = await api.messages.getPage();
        await 核对身份(身份);
        const 当前 = 本窗交接(身份);
        if (!同一初始化交接(原交接, 当前)) throw Error('交接状态已经变化，请重新核对');
        const 消息 = Array.isArray(原页?.items) ? 原页.items : [];
        const 原请求 = 消息.find(m => m?.role === 'user' && 同编号(m.id, 当前.请求编号));
        const 原回答 = 消息.find(m => m?.role === 'assistant' && m?.status === 'complete' &&
          同编号(m.id, 当前.回复编号));
        const 请求位置 = 原请求 ? 消息.indexOf(原请求) : -1;
        const 回答位置 = 原回答 ? 消息.indexOf(原回答) : -1;
        if (!原请求 || !原回答 || 原请求.content !== 内容 || 请求位置 < 0 || 回答位置 <= 请求位置 ||
          消息.slice(请求位置 + 1, 回答位置).some(m => m.role === 'user')) {
          throw Error('尚未确认原初始化回复仍是同一条完整坏回复，只能继续核对');
        }
        try {
          return 界面块(原回答.content);
        } catch {}
        const 基线 = 消息.map(m => String(m.id));
        const 发送交接 = {...当前, 阶段:'待核对', 基线};
        delete 发送交接.请求编号;
        delete 发送交接.回复编号;
        写(key, 发送交接);
        const 回执 = await api.chat.send(内容);
        if (回执?.accepted === false) {
          写(key, 当前);
          throw Error('ElecKoi 尚未接收新窗口初始化请求');
        }
        if (回执?.conversationId && 回执.conversationId !== 身份.会话) throw Error('初始化消息返回了其他窗口的回执');
        if (回执?.messageId) {
          发送交接.请求编号 = 回执.messageId;
          写(key, 发送交接);
        }
        await 核对身份(身份);
        const 页 = await api.messages.getPage();
        const 新消息 = (页?.items || []).filter(m => !基线.includes(String(m.id)));
        const {请求, 回答} = 找到初始化回复(新消息, 发送交接, 内容);
        if (!回答) throw Error('还没有读到重新生成后的完整回复，可以继续核对');
        try {
          return 界面块(回答.content);
        } catch (原因) {
          记录初始化坏回复(key, 发送交接, 请求, 回答);
          throw 初始化解析错误(原因);
        }
      } finally {
        重新生成初始化锁.delete(锁键);
      }
    }

    function 完成(身份) { 存储.removeItem(转入键(身份)); }

    function 状态(身份) {
      const 指针 = 去向(身份);
      let 交接 = null;
      try { 交接 = 本窗交接(身份); }
      catch (e) { if (e.code !== 'HANDOFF_CANCELED') throw e; }
      const 来源已休眠 = Boolean(指针 && 指针.休眠 === true);
      const 目标身份 = 指针 ? {角色:身份.角色, 会话:指针.到} : null;
      const 目标交接 = 目标身份 ? 读(转入键(目标身份)) : null;
      const 目标已取消 = Boolean(目标身份 && (读放弃(目标身份) || 目标交接?.阶段 === '已取消' || 目标交接?.取消 === true));
      const 可留在当前对话 = Boolean(指针 && 指针.休眠 !== true && !目标已取消 &&
        (!目标交接 || 目标交接.阶段 === '待恢复'));
      return {
        角色: 身份.角色,
        会话: 身份.会话,
        去向: 指针 ? {到: 指针.到, 休眠: 来源已休眠, 交接编号: 指针.交接编号, 阶段: 指针.阶段 || null} : null,
        接收: 交接 ? {从: 交接.从, 到: 交接.到, 阶段: 交接.阶段, 交接编号: 交接.交接编号, 请求编号: 交接.请求编号 || null, 回复编号: 交接.回复编号 || null} : null,
        等待目标确认: Boolean(指针 && !来源已休眠),
        来源已休眠,
        可操作: !来源已休眠,
        可留在当前对话,
        候选已取消: 目标已取消,
        交接阶段: 交接 ? 交接.阶段 : null
      };
    }

    return Object.freeze({取身份, 去向, 本窗交接, 准备, 接续, 打开, 取消候选, 返回原对话, 接收, 初始化, 重新生成初始化, 完成, 状态});
  }

  根.Galgame跨窗 = Object.freeze({创建, 界面块, 初始化请求});
})(window);
