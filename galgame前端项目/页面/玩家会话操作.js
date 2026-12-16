(function() {
  'use strict'; /* 通用宿主会话操作适配器（纯 SDK，非 UI）。可改历史支持：布尔；过滤函数(消息,上下文)=>boolean；{允许修改历史,过滤消息,允许消息id}。若宿主消息列表可能混入内部消息，请传过滤消息或允许消息id；本适配器不猜测私有内部标记。
     G01 编辑模式：编辑/编辑指定第三参显式传 { 正文: true } 或 { 展示: true }；
     不传时只兼容可无歧义判别的旧展示调用，歧义输入失败关闭、不写入。 */
  function 本地错误(消息) {
    var 错误 = new Error(消息);
    错误.name = '玩家会话操作错误';
    错误.玩家会话操作 = true;
    return 错误;
  };

  function 有中文(文本) {
    var 文字 = String(文本 || '');
    for (var i = 0; i < 文字.length; i += 1) {
      var 码 = 文字.charCodeAt(i);
      if (码 >= 0x3400 && 码 <= 0x9fff) {
        return true;
      }
    }
    return false;
  };
  async function 调用宿主(动作, 执行) {
    try {
      return await 执行();
    } catch (错误) {
      if (错误 && 错误.玩家会话操作) {
        throw 错误;
      }
      var 原因 = 错误 && 错误.message ? String(错误.message) : '';
      var 新错误 = 本地错误(原因 && 有中文(原因) ? 原因 : 动作 + '失败' + (原因 ? '：' + 原因 : ''));
      新错误.cause = 错误;
      throw 新错误;
    }
  };

  function 首个属性(对象, 键列表) {
    if (!对象 || typeof 对象 !== 'object') {
      return undefined;
    }
    for (var i = 0; i < 键列表.length; i += 1) {
      var 键 = 键列表[i];
      if (Object.prototype.hasOwnProperty.call(对象, 键)) {
        return 对象[键];
      }
    }
    return undefined;
  };

  function 取会话id(对象) {
    if (!对象 || typeof 对象 !== 'object') {
      return '';
    }
    var 候选 = [对象.id, 对象.conversationId, 对象.conversation_id, 对象.chatId, 对象.会话id];
    for (var i = 0; i < 候选.length; i += 1) {
      var 值 = 候选[i];
      if (typeof 值 === 'string' && 值) {
        return 值;
      }
      if (typeof 值 === 'number' && isFinite(值)) {
        return String(值);
      }
    }
    return '';
  };

  function 取消息id(消息) {
    if (!消息 || typeof 消息 !== 'object') {
      return '';
    }
    var 候选 = [消息.id, 消息.messageId, 消息.message_id];
    for (var i = 0; i < 候选.length; i += 1) {
      var 值 = 候选[i];
      if (typeof 值 === 'string' && 值) {
        return 值;
      }
      if (typeof 值 === 'number' && isFinite(值)) {
        return String(值);
      }
    }
    return '';
  };

  function 取消息角色(消息) {
    if (!消息 || typeof 消息 !== 'object') {
      return '';
    }
    var 角 = 消息.role || 消息.author || 消息.sender || 消息.角色 || 消息.from || (消息.isUser ? 'user' : 'assistant');
    return String(角 || '').toLowerCase();
  };

  function 取角色id(对象) {
    if (!对象 || typeof 对象 !== 'object') {
      return '';
    }
    var 候选 = [对象.characterId, 对象.character_id, 对象.角色id, 对象.角色ID];
    for (var i = 0; i < 候选.length; i += 1) {
      var 值 = 候选[i];
      if (typeof 值 === 'string' && 值) {
        return 值;
      }
      if (typeof 值 === 'number' && isFinite(值)) {
        return String(值);
      }
    }
    return '';
  };

  function 取字段文本(对象, 键列表) {
    return 取文本(首个属性(对象, 键列表));
  };

  function 整理会话摘要(项) {
    if (!项 || typeof 项 !== 'object') {
      return null;
    }
    var id = 取会话id(项);
    if (!id) {
      return null;
    }
    return {
      id: id,
      标题: 取字段文本(项, ['title', '名称', '标题']),
      预览: 取字段文本(项, ['preview', '摘要', '预览']),
      角色id: 取角色id(项),
      创建时间: 取字段文本(项, ['createdAt', 'created_at', '创建时间']),
      更新时间: 取字段文本(项, ['updatedAt', 'updated_at', '更新时间'])
    };
  };

  function 从会话结果取列表(结果) {
    if (Array.isArray(结果)) {
      return 结果;
    }
    if (结果 && Array.isArray(结果.items)) {
      return 结果.items;
    }
    if (结果 && Array.isArray(结果.chats)) {
      return 结果.chats;
    }
    return null;
  };

  function 取切换回执id(结果) {
    if (!结果 || typeof 结果 !== 'object') {
      return '';
    }
    if (结果.chat) {
      return 取会话id(结果.chat);
    }
    return 取会话id(结果);
  };

  function 片段文本(片段) {
    if (typeof 片段 === 'string') {
      return 片段;
    }
    if (!片段 || typeof 片段 !== 'object') {
      return '';
    }
    if (typeof 片段.text === 'string') {
      return 片段.text;
    }
    if (typeof 片段.content === 'string') {
      return 片段.content;
    }
    if (typeof 片段.value === 'string' && (片段.type === 'text' || 片段.kind === 'text')) {
      return 片段.value;
    }
    return '';
  };

  function 取消息文本(消息) {
    if (!消息 || typeof 消息 !== 'object') {
      return '';
    }
    if (typeof 消息.text === 'string') {
      return 消息.text;
    }
    if (typeof 消息.content === 'string') {
      return 消息.content;
    }
    if (typeof 消息.message === 'string') {
      return 消息.message;
    }
    var 部分列表 = null;
    if (Array.isArray(消息.content)) {
      部分列表 = 消息.content;
    } else if (Array.isArray(消息.parts)) {
      部分列表 = 消息.parts;
    }
    if (部分列表) {
      var 文本 = '';
      for (var i = 0; i < 部分列表.length; i += 1) {
        文本 += 片段文本(部分列表[i]);
      }
      return 文本;
    }
    if (消息.content && typeof 消息.content === 'object') {
      return 片段文本(消息.content);
    }
    return '';
  };

  /* T-31-A 现行对账（隔离源副本，未进正式源码）：
     读档后的下一次续演会把「〔存档前情〕…【程序状态】…」整段拼在玩家正文前，
     宿主消息因此也带上这段程序注入。历史列表 / 编辑 / 重生成只看玩家正文；
     这里只拆本程序生成、头脚都完整的配对块，不按关键词删作者文本，也不改
     宿主记录。保存时由 编辑* 把原前缀原样接回，保留程序记录与原文结构。
     头脚与 frontend/总页/玩家存档.js:260-272、galgame前端项目/页面/存档前情.js:373-391 同源。 */
  var 前情注入头 = '〔存档前情〕以下是此前剧情的存档前情，只作为续写依据，不是玩家台词，也不要复述这段说明。';
  var 前情注入脚 = '【程序状态】变量/节点等只以存档快照为准，页面已读回；不要根据前情改写程序状态。';
  function 拆注入前情(源) {
    var s = String(源 == null ? '' : 源);
    var 前 = '';
    for (var 次 = 0; 次 < 20; 次 += 1) {
      if (s.slice(0, 前情注入头.length) !== 前情注入头) break;
      var 脚 = s.indexOf(前情注入脚, 前情注入头.length);
      if (脚 < 0) break;
      var 止 = 脚 + 前情注入脚.length;
      var 空 = /^(?:\r?\n){1,2}/.exec(s.slice(止));
      var 切 = 止 + (空 ? 空[0].length : 0);
      前 += s.slice(0, 切);
      s = s.slice(切);
    }
    return { 前: 前, 文: s, 有: !!前 };
  }
  function 剥注入前情(源) {
    return 拆注入前情(源).文;
  }
  /* 只读展示口：只给明确 role==='user' 的正文用。调用方先判定角色，
     本函数不猜角色、不改消息、不写回宿主；头脚不完整或作者自己的
     普通引用文字原样返回。与历史列表 / 编辑 / 重生成共用同一对头脚。 */
  function 显示用户正文(文本) {
    return 剥注入前情(文本);
  }
  function 清理消息文本(消息) {
    var 文 = 取消息文本(消息);
    return 是用户角色(取角色(消息)) ? 剥注入前情(文) : 文;
  }
  function 合回注入前情(消息, 新文) {
    if (!是用户角色(取角色(消息))) return 新文;
    var 拆 = 拆注入前情(取消息文本(消息));
    if (!拆.有) return 新文;
    if (typeof 新文 === 'string' && 新文.slice(0, 前情注入头.length) === 前情注入头) return 新文;
    return 拆.前 + 新文;
  }
  /* G01：0.3.7 的展示投影与编辑正文来自不同层，不能按首部同名冒号猜。
     正式来源是 Session 轨迹的 assistant/tool 节点：
       assistant 节点保留原始 <角色名>…</角色名> 文本与原始事件序号；
       tool 节点保留 eleckoi-roleplay-reply 的 meta.speakers。
     宿主 settledChatReply 对 toolBacked 单块使用 roleplay-output 标记序号，
     对 fallback 使用原始 assistant 事件序号；因此：
       - 公开 sequence 恰好等于原始 assistant seq => fallback，content 就是正文；
       - sequence 大于原始 assistant seq 且存在唯一单说话人单块选择 => 投影，
         展示文本 = 角色名 + '：' + 正文，正文只从展示文本剥离这一个前缀；
       - 其余形状无法证明，拒绝写入，不按姓名全局删除。
     这样旧消息保持原样，玩家正文里故意写的同名冒号前缀也不会被多剥。 */
  function 取轨迹节点(轨迹) {
    var 快照 = 轨迹 && 轨迹.snapshot;
    return 快照 && Array.isArray(快照.events) ? 快照.events : null;
  }
  /* 轨迹节点在 0.3.7 是 ConversationNode：assistant / tool-result 直接是顶层
     kind 与 seq；兼容少数包装形状，但不从公开消息字段猜。 */
  function 读助手节点(节点) {
    if (!节点) return null;
    var 源 = 节点.kind === 'assistant' ? 节点
      : (节点.data && 节点.data.kind === 'assistant' ? 节点.data : null);
    if (!源 || !Number.isSafeInteger(源.seq) || !Number.isSafeInteger(源.turn) ||
        !Number.isSafeInteger(源.step)) return null;
    return {
      seq: 源.seq,
      turn: 源.turn,
      step: 源.step,
      blocks: Array.isArray(源.blocks) ? 源.blocks : [],
      interrupted: 源.interrupted === true
    };
  }
  function 读工具回执(节点) {
    if (!节点) return null;
    var 源 = 节点.kind === 'tool-result' ? 节点
      : (节点.data && 节点.data.kind === 'tool' ? 节点.data.root : null);
    if (!源 || 源.kind !== 'tool-result' || 源.isError) return null;
    var 元 = 源.meta;
    if (!元 || typeof 元 !== 'object' || 元.source !== 'eleckoi-roleplay-reply') return null;
    var 列 = Array.isArray(元.speakers) ? 元.speakers : (元.speaker ? [元.speaker] : []);
    var 名 = [];
    for (var i = 0; i < 列.length; i += 1) {
      var 值 = 取文本(列[i] && 列[i].speakerName);
      if (值 && 名.indexOf(值) < 0) 名.push(值);
    }
    if (!名.length) return null;
    return { seq: Number(源.seq), 名: 名, 调用id: 取文本(源.callId) };
  }
  function 合并同说话人块(块列) {
    var 出 = [];
    for (var i = 0; i < 块列.length; i += 1) {
      var 块 = 块列[i];
      if (!块 || !块.text.trim()) continue;
      if (出.length && 出[出.length - 1].speakerName === 块.speakerName) {
        出[出.length - 1].text = 出[出.length - 1].text
          ? 出[出.length - 1].text + '\n\n' + 块.text : 块.text;
      } else {
        出.push({ speakerName: 块.speakerName, text: 块.text });
      }
    }
    return 出;
  }
  function 解析角色扮演原始块(原始, 名, 调用id) {
    var 原文 = String(原始 == null ? '' : 原始);
    var 块列 = [];
    var 找到 = false;
    var 位 = 0;
    while (位 < 原文.length) {
      var 起 = 原文.indexOf('<', 位);
      if (起 < 0) break;
      位 = 起 + 1;
      var 开头 = '<' + 名 + '>';
      if (原文.slice(起, 起 + 开头.length) !== 开头) continue;
      找到 = true;
      var 结尾 = '</' + 名 + '>';
      var 身起 = 起 + 开头.length;
      var 收 = 原文.indexOf(结尾, 身起);
      if (收 < 0) {
        块列.push({ speakerName: 名, text: 原文.slice(身起) });
        break;
      }
      var 身 = 原文.slice(身起, 收);
      if (身.trim()) 块列.push({ speakerName: 名, text: 身 });
      位 = 收 + 结尾.length;
    }
    if (!找到) 块列.push({ speakerName: 名, text: 原文 });
    var 合并 = 合并同说话人块(块列);
    return { 块: 合并, 调用id: 调用id };
  }
  function 取助手轨迹文本(助手) {
    var 块 = 助手 && Array.isArray(助手.blocks) ? 助手.blocks : [];
    var 文 = '';
    for (var i = 0; i < 块.length; i += 1) {
      if (块[i] && 块[i].kind === 'text' && typeof 块[i].text === 'string') 文 += 块[i].text;
    }
    return 文;
  }
  function 有角色扮演过程(消息) {
    var 过程 = Array.isArray(消息 && 消息.process) ? 消息.process : [];
    for (var i = 0; i < 过程.length; i += 1) {
      if (过程[i] && 取文本(过程[i].toolName) === 'eleckoi_roleplay_reply') return true;
    }
    return false;
  }
  function 取角色扮演投影(消息, 节点列) {
    if (!消息 || !是助手角色(取角色(消息))) return { 状态: '非角色扮演' };
    if (!有角色扮演过程(消息)) return { 状态: '非角色扮演' };
    if (!Array.isArray(节点列)) {
      return { 状态: '来源不可用', 原因: '宿主未提供原始会话轨迹，无法区分展示前缀与编辑正文，未保存' };
    }
    var 公开序 = Number(消息.sequence);
    if (!Number.isSafeInteger(公开序)) {
      return { 状态: '来源不可用', 原因: '消息缺少正式事件序号，不能区分展示前缀与编辑正文，未保存' };
    }
    var 助手们 = [];
    for (var j = 0; j < 节点列.length; j += 1) {
      var 助手 = 读助手节点(节点列[j]);
      if (助手) 助手们.push(助手);
    }
    /* fallback：公开序号就是原始 assistant 事件序号，content 就是正文。 */
    for (var k = 0; k < 助手们.length; k += 1) {
      if (助手们[k].seq !== 公开序 || 助手们[k].interrupted) continue;
      return { 状态: '非投影' };
    }
    /* toolBacked：公开序号是 roleplay-output 标记序号，应大于原始 assistant 序号。 */
    var 候选 = null;
    for (var m = 0; m < 助手们.length; m += 1) {
      var 项 = 助手们[m];
      if (项.seq >= 公开序 || 项.interrupted) continue;
      if (!候选 || 项.seq > 候选.seq) 候选 = 项;
    }
    if (!候选) {
      return { 状态: '来源不可用', 原因: '找不到投影前的原始助手消息，无法区分展示前缀与编辑正文，未保存' };
    }
    var 回执 = null;
    for (var n = 0; n < 节点列.length; n += 1) {
      var 单 = 读工具回执(节点列[n]);
      if (!单 || !Number.isSafeInteger(单.seq) || 单.seq >= 候选.seq) continue;
      if (!回执 || 单.seq > 回执.seq) 回执 = 单;
    }
    if (!回执 || 回执.名.length !== 1) {
      return { 状态: '来源不可用', 原因: '角色扮演选择不是唯一单说话人，不能确认单块投影，未保存' };
    }
    var 名 = 回执.名[0];
    var 解析 = 解析角色扮演原始块(取助手轨迹文本(候选), 名, 回执.调用id);
    if (解析.块.length !== 1) {
      return { 状态: '来源不可用', 原因: '角色扮演原始消息不是单一投影块，未保存' };
    }
    var 当前 = 取消息文本(消息);
    var 前缀 = 名 + '：';
    if (当前.slice(0, 前缀.length) !== 前缀) {
      return { 状态: '来源不可用', 原因: '投影消息正文没有唯一说话人前缀，未保存' };
    }
    return { 状态: '投影', 前缀: 前缀, 正文: 当前.slice(前缀.length), 显示: 当前 };
  }
  function 取编辑正文判定(消息, 节点列) {
    var 投影 = 取角色扮演投影(消息, 节点列);
    if (投影.状态 === '投影') {
      return { 可用: true, 正文: 投影.正文, 前缀: 投影.前缀, 投影: true };
    }
    if (投影.状态 === '非投影' || 投影.状态 === '非角色扮演') {
      return { 可用: true, 正文: 取消息文本(消息), 前缀: '', 投影: false };
    }
    return {
      可用: false,
      正文: 取消息文本(消息),
      前缀: '',
      投影: false,
      原因: 投影.原因 || '无法从原始会话轨迹确认编辑正文，未保存'
    };
  }
  function 改消息文本副本(消息, 内容) {
    var 副本 = {};
    if (消息 && typeof 消息 === 'object') {
      for (var 键 in 消息) {
        if (Object.prototype.hasOwnProperty.call(消息, 键)) 副本[键] = 消息[键];
      }
    }
    副本.content = 内容;
    if (typeof 内容 === 'string' && 消息 && typeof 消息.text === 'string') 副本.text = 内容;
    return 副本;
  }
  function 过滤用消息(消息) {
    if (!是用户角色(取角色(消息))) return 消息;
    var 原文 = 取消息文本(消息);
    var 净 = 剥注入前情(原文);
    if (净 === 原文) return 消息;
    return 改消息文本副本(消息, 净);
  }

  function 取角色(消息) {
    if (!消息 || typeof 消息 !== 'object') {
      return '';
    }
    var 角色 = 消息.role;
    if ((角色 === undefined || 角色 === null || 角色 === '') && 消息.author) {
      if (typeof 消息.author === 'string') {
        角色 = 消息.author;
      } else if (typeof 消息.author === 'object') {
        角色 = 消息.author.role;
      }
    }
    if (角色 === undefined || 角色 === null) {
      return '';
    }
    return String(角色).toLowerCase();
  };

  function 是用户角色(角色) {
    return 角色 === 'user' || 角色 === 'human' || 角色 === '用户';
  };

  function 是助手角色(角色) {
    return 角色 === 'assistant' || 角色 === 'ai' || 角色 === '助手';
  };

  function 建立id集合(值) {
    if (值 === undefined || 值 === null) {
      return null;
    }
    var 列表 = null;
    if (typeof Set !== 'undefined' && 值 instanceof Set) {
      列表 = [];
      值.forEach(function(项) {
        列表.push(项);
      });
    } else if (Array.isArray(值)) {
      列表 = 值;
    } else if (typeof 值 === 'string' || typeof 值 === 'number') {
      列表 = [值];
    } else if (typeof 值 === 'object') {
      var 候选 = 首个属性(值, ['ids', 'items', 'id', '消息id', '允许消息id']);
      if (Array.isArray(候选)) {
        列表 = 候选;
      } else if (typeof 候选 === 'string' || typeof 候选 === 'number') {
        列表 = [候选];
      }
    }
    if (!列表) {
      return null;
    }
    var 集合 = new Set();
    for (var i = 0; i < 列表.length; i += 1) {
      var 项 = 列表[i];
      if (项 === undefined || 项 === null) {
        continue;
      }
      var id = String(项);
      if (id) {
        集合.add(id);
      }
    }
    return 集合;
  };

  function 解析可改历史(原值) {
    var 设置 = {
      允许修改历史: false,
      过滤消息: null,
      允许消息ids: null
    };
    if (原值 === true) {
      设置.允许修改历史 = true;
      return 设置;
    }
    if (原值 === false || 原值 === undefined || 原值 === null) {
      return 设置;
    }
    if (typeof 原值 === 'function') {
      设置.允许修改历史 = true;
      设置.过滤消息 = 原值;
      return 设置;
    }
    if (Array.isArray(原值) || (typeof Set !== 'undefined' && 原值 instanceof Set)) {
      设置.允许修改历史 = true;
      设置.允许消息ids = 建立id集合(原值);
      return 设置;
    }
    if (typeof 原值 !== 'object') {
      return 设置;
    }
    var 明确 = 首个属性(原值, ['允许修改历史', '可改历史', '允许历史修改', '可编辑历史', '允许编辑', '允许', 'allowHistory', 'canEditHistory']);
    if (typeof 明确 === 'boolean') {
      设置.允许修改历史 = 明确;
    } else if (typeof 明确 === 'function') {
      设置.允许修改历史 = true;
      设置.过滤消息 = 明确;
    }
    var 过滤候选 = 首个属性(原值, ['过滤消息', '消息过滤', '消息过滤器', '过滤', '允许消息', '允许操作消息', '是否允许消息', '判定消息', '消息判定', '消息证据', '证据', 'filterMessage', 'messageFilter', 'filter', 'allowMessage', 'canOperateMessage', 'evidence']);
    if (typeof 过滤候选 === 'function') {
      设置.过滤消息 = 过滤候选;
      if (明确 === undefined) {
        设置.允许修改历史 = true;
      }
    }
    var 证据候选 = 首个属性(原值, ['允许消息id', '允许消息ID', '允许ids', '允许ID', '可操作消息id', 'allowedMessageIds', 'allowedIds', 'messageIds', '允许消息证据', '消息证据', '证据', 'evidence']);
    var 证据集合 = 建立id集合(证据候选);
    if (证据集合) {
      设置.允许消息ids = 证据集合;
      if (明确 === undefined && !设置.过滤消息) {
        设置.允许修改历史 = true;
      }
    }
    if (明确 === undefined && (设置.过滤消息 || 设置.允许消息ids)) {
      设置.允许修改历史 = true;
    }
    return 设置;
  };
  async function 判断消息允许(消息, 设置, 上下文) {
    var id = 取消息id(消息);
    if (设置.允许消息ids) {
      if (!id || !设置.允许消息ids.has(id)) {
        return false;
      }
    }
    if (设置.过滤消息) {
      var 结果;
      try {
        结果 = await 设置.过滤消息(过滤用消息(消息), 上下文);
      } catch (错误) {
        var 原因 = 错误 && 错误.message ? String(错误.message) : '';
        throw 本地错误('消息过滤器执行失败' + (原因 ? '：' + 原因 : ''));
      }
      if (结果 && typeof 结果 === 'object') {
        if (Object.prototype.hasOwnProperty.call(结果, '允许')) {
          结果 = 结果.允许;
        } else if (Object.prototype.hasOwnProperty.call(结果, 'allow')) {
          结果 = 结果.allow;
        } else if (Object.prototype.hasOwnProperty.call(结果, '可操作')) {
          结果 = 结果.可操作;
        } else if (Object.prototype.hasOwnProperty.call(结果, 'ok')) {
          结果 = 结果.ok;
        }
      }
      return !!结果;
    }
    if (设置.允许消息ids) {
      return true;
    }
    var 角色 = 取角色(消息);
    return 是用户角色(角色) || 是助手角色(角色);
  };

  function 取文本(值) {
    if (typeof 值 === 'string') {
      return 值;
    }
    if (typeof 值 === 'number' && isFinite(值)) {
      return String(值);
    }
    return '';
  };

  function 从消息结果取列表(结果) {
    if (Array.isArray(结果)) {
      return 结果;
    }
    if (结果 && Array.isArray(结果.items)) {
      return 结果.items;
    }
    if (结果 && Array.isArray(结果.messages)) {
      return 结果.messages;
    }
    return null;
  };

  function 取出消息摘要(消息, 编辑文本, 编辑正文模式, 编辑正文原因) {
    var 出 = {
      id: 取消息id(消息),
      text: 清理消息文本(消息),
      编辑文本: typeof 编辑文本 === 'string' ? 编辑文本 : 清理消息文本(消息),
      编辑正文模式: 编辑正文模式 === '源正文' ? '源正文' : '展示兼容'
    };
    if (编辑正文原因) 出.编辑正文原因 = String(编辑正文原因);
    return 出;
  };

  function 取思考档位(模型, 请求) {
    var 模型id = 模型 && 模型.id ? String(模型.id) : '';
    var 请求值 = undefined;
    if (请求 !== undefined && 请求 !== null && 请求 !== '') {
      if (typeof 请求 !== 'string') {
        throw 本地错误('reasoningEffort 必须是字符串');
      }
      请求值 = 请求;
    }
    var 档位表 = 模型 ? 模型.reasoningEfforts : undefined;
    var 支持 = null;
    if (档位表 === false) {
      支持 = [];
    } else if (档位表 && typeof 档位表 === 'object' && !Array.isArray(档位表)) {
      支持 = [];
      for (var 键 in 档位表) {
        if (Object.prototype.hasOwnProperty.call(档位表, 键) && 键) {
          支持.push(键);
        }
      }
    }
    if (支持 !== null) {
      if (支持.length === 0) {
        if (请求值 !== undefined) {
          throw 本地错误('模型“' + 模型id + '”不支持思考档位“' + 请求值 + '”');
        }
        return undefined;
      }
      if (请求值 !== undefined) {
        if (支持.indexOf(请求值) < 0) {
          throw 本地错误('模型“' + 模型id + '”不支持思考档位“' + 请求值 + '”；可用档位：' + 支持.join('、'));
        }
        return 请求值;
      }
      var 默认 = 模型 && typeof 模型.reasoningEffort === 'string' ? 模型.reasoningEffort : '';
      if (默认 && 支持.indexOf(默认) >= 0) {
        return 默认;
      }
      return undefined;
    }
    if (请求值 !== undefined) {
      throw 本地错误('模型目录未标注模型“' + 模型id + '”支持的思考档位，不能选择“' + 请求值 + '”');
    }
    return undefined;
  };

  function 取得接口(api) {
    if (!api || (typeof api !== 'object' && typeof api !== 'function')) {
      throw 本地错误('创建玩家会话操作失败：未传入宿主接口');
    }
    var 聊天 = api.chat || api.会话 || api.聊天;
    var 消息接口 = api.messages || api.消息;
    if (!聊天 || (typeof 聊天 !== 'object' && typeof 聊天 !== 'function')) {
      throw 本地错误('创建玩家会话操作失败：缺少 chat 接口');
    }
    if (!消息接口 || (typeof 消息接口 !== 'object' && typeof 消息接口 !== 'function')) {
      throw 本地错误('创建玩家会话操作失败：缺少 messages 接口');
    }
    var 必要聊天 = ['current', 'getGenerationState', 'getModels', 'selectModel', 'stopGeneration'];
    for (var i = 0; i < 必要聊天.length; i += 1) {
      var 聊天方法 = 必要聊天[i];
      if (typeof 聊天[聊天方法] !== 'function') {
        throw 本地错误('宿主接口缺少 chat.' + 聊天方法 + '()');
      }
    }
    var 必要消息 = ['setContent', 'editAndRegenerate', 'regenerate'];
    for (var j = 0; j < 必要消息.length; j += 1) {
      var 消息方法 = 必要消息[j];
      if (typeof 消息接口[消息方法] !== 'function') {
        throw 本地错误('宿主接口缺少 messages.' + 消息方法 + '()');
      }
    }
    if (typeof 消息接口.list !== 'function' && typeof 消息接口.getPage !== 'function') {
      throw 本地错误('宿主接口缺少 messages.list() 或 messages.getPage()');
    }
    return {
      聊天: 聊天,
      消息接口: 消息接口
    };
  };

  function 是只读工具名(工具名) {
    return ['eleckoi_glob_setting_files', 'eleckoi_grep_setting_files', 'eleckoi_read_setting_files',
      'eleckoi_glob_variables', 'eleckoi_grep_variables', 'eleckoi_read_variables',
      'read', 'read_image', 'eleckoi_roleplay_reply'].includes(取文本(工具名));
  }

  /* 该入口只重生正式空回复。宿主的 raw assistant/reasoning 不进入卡片消息流。 */
  function 创建普通正文重试(api, 更新, 可操作) {
    if (!api?.events?.on || !api.context?.current || !api.messages?.getPage || !api.chat?.getGenerationState) return null;
    let 待结束, 已结束, 可重试, 核对代 = 0, 在重试 = false, 运行中;
    const 待核对 = () => 已结束 || 待结束;
    const 同运行 = (a, b) => a?.conversationId === b?.conversationId && a?.runId === b?.runId &&
      a?.generationId === b?.generationId && a?.turn === b?.turn;
    const 同消息 = (a, b) => a && b && a.id === b.id && a.sequence === b.sequence && a.content === b.content &&
      a.status === b.status && a.createdAt === b.createdAt && a.conversationId === b.conversationId;
    const 同上下文 = (a, b) => a?.conversationId === b?.conversationId && a?.characterId === b?.characterId;
    const 是真实消息 = (m, ctx) => m?.conversationId === ctx.conversationId && m.id && m.id !== 'opening' &&
      m.status === 'complete' && Number.isSafeInteger(m.sequence) && typeof m.content === 'string';

    function 有正文(消息) {
      const 协议 = window.输出协议;
      let 文 = 协议?.剥声明 ? 协议.剥声明(消息.content) : 消息.content;
      if (协议?.抹除正则) 文 = 文.replace(new RegExp(协议.抹除正则(), 'g'), '');
      文 = window.卡回复偏好?.过滤玩家代言(文, 消息.variableState?.玩家代言档位) ?? 文;
      return 文.trim() || 消息.attachments?.length;
    }

    async function 读末(终) {
      const 上 = await api.context.current();
      if (上?.conversationId !== 终.conversationId || !上.characterId) return null;
      const 前 = await api.chat.getGenerationState();
      if (前?.conversationId !== 终.conversationId || 前.active !== false) return null;
      const 页 = await api.messages.getPage();
      const 后 = await api.chat.getGenerationState();
      if (后?.conversationId !== 终.conversationId || 后.active !== false ||
          !同上下文(上, await api.context.current()) || !Array.isArray(页?.items)) return null;
      const 末 = 页.items.at(-1), 用户 = 页.items.findLast(m => m?.role === 'user');
      if (!是真实消息(用户, 上) || !显示用户正文(用户.content).trim() || 用户.attachments?.length || !是真实消息(末, 上)) return null;
      if (末.role === 'assistant') {
        if (有正文(末) || 末.sequence <= 用户.sequence || !同消息(末, 终.message)) return null;
      } else if (!同消息(末, 用户) || 终.message) return null;
      /* 旧正式行只有控制内容时，剧情桥可能已结算。留提示，旧行不从卡内重生。 */
      return { 上, 用户, 末, 有旧控制: 末.role === 'assistant' && !!末.content.trim() };
    }

    async function 核对原轮(终, 用户) {
      if (typeof api.chat.getAgentTrajectory !== 'function') return false;
      const 轨迹 = await api.chat.getAgentTrajectory(), 快 = 轨迹?.snapshot;
      if (轨迹?.conversationId !== 终.conversationId || 轨迹.runtimeSessionId !== 终.runId ||
          !Array.isArray(快?.events) || !Array.isArray(快.requests) || 快.partial || 快.runningTools?.length || typeof 快.locations?.get !== 'function') return false;
      const 原 = 快.events.findLast(n => (n.kind === 'user' || n.kind === 'steering') && n.source?.kind === 'user');
      const 原位置 = 快.locations.get(原?.seq);
      if (!原 || 原.seq !== 用户.sequence || (原.messageId && 原.messageId !== 用户.id) ||
          (原.content || []).filter(b => b.type === 'text').map(b => b.text).join('') !== 用户.content ||
          (原位置?.turn !== 终.turn && !同消息(终.继续输入, 用户))) return false;
      const 最后 = 快.requests.filter(r => r.turn === 终.turn && r.purpose === 'assistant').sort((a, b) => a.startSeq - b.startSeq).at(-1);
      const 助手 = 快.events.filter(n => n.kind === 'assistant' && n.turn === 终.turn);
      const 最后助手 = 助手.find(n => n.seq === 最后?.resultSeq);
      if (最后?.status !== 'complete' || !最后助手 || 最后助手.seq <= 原.seq) return false;
      if (!助手.every(n => !n.interrupted && Array.isArray(n.blocks))) return false;
      const 结果位置 = 快.locations.get(最后助手.seq);
      if (结果位置 && (结果位置.turn !== 终.turn || 结果位置.turnStatus !== 'closed')) return false;
      if (终.轨迹补证 || !结果位置) {
        // 0.3.13 的未投影推理返回可能缺少结果位置和 finished，仍须证明原玩家消息所在轮已关闭。
        if (原位置?.turn !== 终.turn || 原位置.turnStatus !== 'closed' || 终.message ||
            !最后助手.blocks.length || !最后助手.blocks.every(b => b.kind === 'reasoning') ||
            快.events.some(n => n.turn === 终.turn && (n.kind === 'turn-error' || n.kind === 'turn-max-tokens'))) return false;
      }
      const 工具 = 快.events.filter(n => n.kind === 'tool-result' && 快.locations.get(n.seq)?.turn === 终.turn);
      /* 正文工具已尝试时，正式消息可能还在投影；当前入口等待投影，不重生这次提交。 */
      const 可重试工具 = 名 => 名 !== 'eleckoi_roleplay_reply' && 是只读工具名(名);
      return 工具.every(n => 可重试工具(n.call?.name)) && 助手.every(n =>
        n.blocks.every(b => b.kind === 'reasoning' || b.kind === 'text' && (终.message || !b.text.trim()) ||
          b.kind === 'tool-call' && 可重试工具(b.name)));
    }

    async function 证实(终) {
      if (!终 || !可操作()) return null;
      const 原 = await 读末(终);
      if (!原 || !await 核对原轮(终, 原.用户)) return null;
      const 后 = await 读末(终);
      return 后 && 同上下文(原.上, 后.上) && 同消息(原.用户, 后.用户) && 同消息(原.末, 后.末) ? 后 : null;
    }

    async function 刷新() {
      const 终 = 待核对(), 代 = ++核对代;
      if (!终 || 在重试 || !可操作()) { 更新(在重试 ? '运行' : ''); return; }
      let 票;
      try { 票 = await 证实(终); } catch (_) {}
      if (代 !== 核对代 || 终 !== 待核对() || 在重试) return;
      可重试 = null;
      if (!票 || !可操作()) { 更新(''); return; }
      const 方法 = 票.末.role === 'assistant' ? 'regenerate' : 'editAndRegenerate';
      let 支持 = false;
      try {
        const 能力 = await api.app?.getCapabilities?.();
        支持 = !票.有旧控制 && typeof api.messages[方法] === 'function' && Array.isArray(能力) &&
          能力.some(x => x?.method === 'messages.' + 方法);
      } catch (_) {}
      if (代 !== 核对代 || 终 !== 待核对() || 在重试) return;
      if (支持) 可重试 = { ...票, 终, 方法 };
      更新(支持 ? '可重试' : '宿主重试', 票.用户);
    }

    async function 重试() {
      const 票 = 可重试;
      if (!票 || 在重试 || !可操作()) return;
      在重试 = true; 可重试 = null;
      更新('运行');
      let 显示 = '';
      try {
        const 现 = await 证实(票.终);
        if (!现 || 现.有旧控制 || 票.终 !== 待核对() || !可操作() || !同上下文(票.上, 现.上) ||
            !同消息(票.用户, 现.用户) || !同消息(票.末, 现.末)) return;
        /* 直接调用宿主。普通剧情桥和战斗发送/结算入口均不重放原动作。 */
        已结束 = 待结束 = null;
        运行中 = { 继续输入: 现.用户, 会话: 票.终.conversationId, runId: 票.终.runId };
        const 回执 = 票.方法 === 'regenerate' ? await api.messages.regenerate(现.末.id)
          : await api.messages.editAndRegenerate(现.用户.id, 现.用户.content);
        if (回执?.accepted !== true || 回执.conversationId !== 运行中.会话 || 回执.runId !== 运行中.runId) {
          显示 = '宿主重试';
        }
      } catch (_) { 显示 = '宿主重试'; }
      finally {
        在重试 = false; 运行中 = null;
        更新(显示);
        if (已结束) void 刷新();
      }
    }

    function 清除() { 待结束 = 已结束 = 可重试 = null; 核对代++; if (!在重试) 更新(''); }
    const 有标识 = e => e?.conversationId && e.runId && e.generationId && Number.isSafeInteger(e.turn);
    try {
      api.events.on('agent.state.changed', e => {
        if (e?.state === 'starting') {
          清除();
          if (有标识(e)) 待结束 = { ...e, 轨迹补证: true };
        }
        if (e?.state === 'idle') void 刷新();
      });
      api.events.on('agent.run.finished', e => {
        if (!有标识(e) || 待结束 && !同运行(待结束, e)) return;
        if (e.reason !== 'completed') { 清除(); return; }
        if (同运行(已结束, e)) return;
        const 继续输入 = 在重试 && 运行中?.会话 === e.conversationId && 运行中.runId === e.runId ? 运行中.继续输入 : null;
        待结束 = null;
        已结束 = { ...e, 继续输入 }; void 刷新();
      });
      for (const 名 of ['agent.run.cancelled', 'agent.run.failed']) api.events.on(名, 清除);
      api.events.on('messages.changed', () => { if (已结束) void 刷新(); });
    } catch (_) { return null; }
    return { 重试, 刷新: 末 => {
      if (可重试 && 同消息(可重试.用户, 末)) 更新('可重试', 可重试.用户);
      else if (待结束) return 刷新();
    } };
  }

  function 创建适配器(api, 可改历史) {
    var 接口 = 取得接口(api);
    var 聊天 = 接口.聊天;
    var 消息接口 = 接口.消息接口;
    var 设置 = 解析可改历史(可改历史);
    var 舞台回溯 = 可改历史 && typeof 可改历史.准备舞台回溯 === 'function' ? 可改历史.准备舞台回溯 : null;
    var 绑定会话id = '';
    var 绑定角色id = '';
    var 普通基线票 = null;
    var 已确认普通基线 = null;

    function 更新会话绑定(会话id, 角色id) {
      if (绑定会话id !== 会话id) {
        普通基线票 = null;
        已确认普通基线 = null;
      }
      绑定会话id = 会话id;
      绑定角色id = 角色id;
    };

    function 校验绑定(会话id) {
      if (!绑定会话id) {
        绑定会话id = 会话id;
        return;
      }
      if (绑定会话id !== 会话id) {
        throw 本地错误('会话已切换，请重新获取状态后再操作');
      }
    };
    async function 读取当前会话() {
      var 会话 = await 调用宿主('读取当前会话', function() {
        return 聊天.current();
      });
      if (!会话) {
        throw 本地错误('当前没有可用会话');
      }
      var id = 取会话id(会话);
      if (!id) {
        throw 本地错误('当前会话缺少 id，无法安全操作');
      }
      return {
        会话: 会话,
        会话id: id
      };
    };
    async function 读取消息列表() {
      var 结果 = null;
      if (typeof 消息接口.list === 'function') {
        结果 = await 调用宿主('读取当前会话消息', function() {
          return 消息接口.list();
        });
      }
      var 列表 = 从消息结果取列表(结果);
      if (!列表 && typeof 消息接口.getPage === 'function') {
        结果 = await 调用宿主('读取当前会话消息', function() {
          return 消息接口.getPage();
        });
        列表 = 从消息结果取列表(结果);
      }
      if (!Array.isArray(列表)) {
        throw 本地错误('宿主返回的消息列表格式不正确');
      }
      return 列表;
    };
    async function 读取生成状态() {
      return await 调用宿主('读取生成状态', function() {
        return 聊天.getGenerationState();
      });
    };
    async function 读取当前生成状态(会话id) {
      var 状态 = await 读取生成状态();
      if (!状态 || 取文本(状态.conversationId) !== 会话id) {
        throw 本地错误('无法确认当前会话的生成状态');
      }
      return 状态;
    };
    async function 读取角色扮演轨迹() {
      if (typeof 聊天.getAgentTrajectory !== 'function') {
        throw 本地错误('宿主未提供 chat.getAgentTrajectory()，无法区分展示前缀与编辑正文，未保存');
      }
      var 轨迹 = await 调用宿主('读取原始会话轨迹', function() {
        return 聊天.getAgentTrajectory();
      });
      var 节点 = 取轨迹节点(轨迹);
      if (!节点) {
        throw 本地错误('宿主原始会话轨迹格式不正确，无法区分展示前缀与编辑正文，未保存');
      }
      return 节点;
    };
    async function 建立编辑正文读取器(消息列) {
      var 列 = Array.isArray(消息列) ? 消息列 : [];
      var 需要 = false;
      for (var i = 0; i < 列.length; i += 1) {
        if (列[i] && 是助手角色(取角色(列[i])) && 有角色扮演过程(列[i])) {
          需要 = true;
          break;
        }
      }
      var 节点 = null;
      var 读取错误 = null;
      if (需要) {
        try {
          节点 = await 读取角色扮演轨迹();
        } catch (错误) {
          读取错误 = 错误;
        }
      }
      return function(消息) {
        var 原 = 清理消息文本(消息);
        if (!消息 || !是助手角色(取角色(消息)) || !有角色扮演过程(消息)) {
          return { 可用: true, 正文: 原, 模式: '源正文', 原因: '' };
        }
        if (读取错误) {
          return {
            可用: false,
            正文: 原,
            模式: '展示兼容',
            原因: 读取错误 && 读取错误.message ? String(读取错误.message) : '无法读取原始会话轨迹'
          };
        }
        var 判定 = 取编辑正文判定(消息, 节点);
        return {
          可用: 判定.可用,
          正文: 判定.正文,
          模式: 判定.可用 ? '源正文' : '展示兼容',
          原因: 判定.原因 || (判定.可用 ? '' : '无法从原始会话轨迹确认编辑正文')
        };
      };
    }
    async function 读取稳定快照(选项) {
      选项 = 选项 || {};
      var 第一次 = await 读取当前会话();
      var 消息 = null;
      var 生成状态 = null;
      if (选项.读消息) {
        消息 = await 读取消息列表();
      }
      if (选项.读生成) {
        生成状态 = await 读取生成状态();
      }
      var 第二次 = await 读取当前会话();
      if (第二次.会话id !== 第一次.会话id) {
        throw 本地错误('会话在读取过程中已切换，请重试');
      }
      if (生成状态) {
        var 状态会话id = 取会话id(生成状态);
        if (状态会话id && 状态会话id !== 第二次.会话id) {
          throw 本地错误('生成状态不属于当前会话，请重试');
        }
      }
      return {
        会话: 第二次.会话,
        会话id: 第二次.会话id,
        消息: 消息,
        生成状态: 生成状态
      };
    };
    async function 确认同一会话(期望id) {
      var 当前 = await 读取当前会话();
      if (当前.会话id !== 期望id) {
        throw 本地错误('会话已切换，请重新获取状态后再操作');
      }
    };
    function 是原生对象字典(值) {
      if (!值 || typeof 值 !== 'object' || Array.isArray(值)) return false;
      var 原型 = Object.getPrototypeOf(值);
      if (原型 === null || 原型 === Object.prototype) return true;
      return Object.getPrototypeOf(原型) === null && typeof 原型.constructor === 'function' &&
        原型.constructor.name === 'Object';
    }

    async function 开始普通基线(会话id) {
      var 票 = { token: {}, 会话id: 会话id };
      普通基线票 = 票; 已确认普通基线 = null;
      var 快照 = null;
      try { 校验绑定(票.会话id); await 确认同一会话(票.会话id); 快照 = await api.variables.getState(); await 确认同一会话(票.会话id); } catch (错误) {}
      if (普通基线票 !== 票 || !是原生对象字典(快照) ||
          !Object.keys(快照).length) {
        if (普通基线票 === 票) 普通基线票 = null;
        return null;
      }
      票.前态 = JSON.parse(JSON.stringify(快照));
      return 票.token;
    }
    function 确认普通基线(token, 结果) {
      var 票 = 普通基线票;
      if (!票 || 票.token !== token || !结果 || 结果.accepted !== true ||
          typeof 结果.runId !== 'string' || !结果.runId ||
          typeof 结果.messageId !== 'string' || !结果.messageId ||
          !票.前态 || typeof 票.前态 !== 'object' || Array.isArray(票.前态) || !Object.keys(票.前态).length ||
          结果.conversationId !== 票.会话id || 绑定会话id !== 票.会话id) return false;
      普通基线票 = null;
      已确认普通基线 = { 会话id: 票.会话id, 用户messageId: 结果.messageId, 前态: 票.前态 };
      return true;
    }

    /* 普通消息终态核对只读证据：
       · 读取普通消息基线(会话id) 只读当前会话 messages 列表，返回冻结的原生消息 id 基线；
         读失败或会话不符回 null，空会话回显式空基线。不写宿主、不改消息、不碰变量。
       · 核对普通消息终态(会话id, 基线, 实发文本, 用户消息id) 先用既有会话检查和原生
         messages 列表，再只认基线外的唯一正文用户，或明确的回执用户 id 且内容等于实发
         文本；随后在同会话、同非空 turnId、列表顺序位于该用户之后且下一用户之前的助手
         中取最后一条。状态必须是 complete/cancelled/error；complete 必须带正文，
         cancelled/error 可以一字未出，但仍须满足同会话、基线外唯一用户、同一非空 turnId、
         最后同回合助手等证据；流式、缺状态、complete 无正文、多用户歧义只回失败证据。
         不依赖 runId，不要求 @@N，不自行放行或发送。
       返回证据：成功 {好:true,完成:true,终态:true,会话id,匹配依据,用户消息id,
       助手消息id,助手状态,用户,助手,证据}；证据.助手有正文 按实际正文是否非空返回；
       失败 {好:false,完成:false,终态:false,会话id,因}。 */
    function 普通消息终态失败(会话id, 原因, 附加) {
      var 结果 = {
        好: false,
        完成: false,
        终态: false,
        会话id: 取文本(会话id),
        因: 原因
      };
      if (附加 && typeof 附加 === 'object') {
        for (var 键 in 附加) {
          if (Object.prototype.hasOwnProperty.call(附加, 键)) {
            结果[键] = 附加[键];
          }
        }
      }
      return 结果;
    };

    function 解析普通消息基线集合(基线) {
      if (基线 === undefined || 基线 === null) {
        return null;
      }
      var 列表 = null;
      if (Array.isArray(基线)) {
        列表 = 基线;
      } else if (typeof Set !== 'undefined' && 基线 instanceof Set) {
        列表 = [];
        基线.forEach(function(项) { 列表.push(项); });
      } else if (typeof 基线 === 'string' || typeof 基线 === 'number') {
        列表 = [基线];
      } else if (typeof 基线 === 'object') {
        var 候选 = 首个属性(基线, ['消息ids', '消息id列表', 'ids', 'items', '基线消息', '基线']);
        if (Array.isArray(候选)) {
          列表 = 候选;
        } else if (typeof Set !== 'undefined' && 候选 instanceof Set) {
          列表 = [];
          候选.forEach(function(项) { 列表.push(项); });
        } else if (typeof 候选 === 'string' || typeof 候选 === 'number') {
          列表 = [候选];
        } else if (基线.空 === true) {
          列表 = [];
        }
      }
      if (!列表) {
        return null;
      }
      var 集合 = new Set();
      for (var i = 0; i < 列表.length; i += 1) {
        var 项 = 列表[i];
        var id = '';
        if (项 && typeof 项 === 'object') {
          id = 取消息id(项);
        } else if (typeof 项 === 'string' || typeof 项 === 'number') {
          id = 取文本(项).trim();
        }
        if (!id) {
          return null;
        }
        集合.add(id);
      }
      return 集合;
    };

    function 取普通基线会话id(基线) {
      if (!基线 || typeof 基线 !== 'object') {
        return '';
      }
      return 取文本(首个属性(基线, ['会话id', 'conversationId', 'conversation_id', 'chatId'])).trim();
    };

    function 普通消息正文匹配(消息, 实发文本) {
      return !!消息 && typeof 消息 === 'object' && 取消息文本(消息) === 实发文本;
    };

    function 取普通助手状态(消息) {
      if (!消息 || typeof 消息 !== 'object') {
        return '';
      }
      return 取文本(消息.status).trim().toLowerCase();
    };

    function 是普通助手终态(状态) {
      return 状态 === 'complete' || 状态 === 'cancelled' || 状态 === 'error';
    };

    async function 读取普通消息基线(会话id) {
      try {
        var 期望id = 取文本(会话id).trim();
        if (!期望id) {
          return null;
        }
        var 快照 = await 读取稳定快照({ 读消息: true });
        if (!快照 || 快照.会话id !== 期望id) {
          return null;
        }
        var 列表 = Array.isArray(快照.消息) ? 快照.消息 : [];
        var ids = [];
        var 已见 = Object.create(null);
        for (var i = 0; i < 列表.length; i += 1) {
          var 消息 = 列表[i];
          if (!是同一会话消息(消息, 期望id)) {
            continue;
          }
          var id = 取消息id(消息);
          if (!id || 已见[id]) {
            continue;
          }
          已见[id] = true;
          ids.push(id);
        }
        var 只读ids = Object.freeze(ids.slice());
        var 基线 = ids.slice();
        try {
          Object.defineProperty(基线, '会话id', { value: 快照.会话id, enumerable: false });
          Object.defineProperty(基线, '空', { value: ids.length === 0, enumerable: false });
          Object.defineProperty(基线, '只读', { value: true, enumerable: false });
          Object.defineProperty(基线, 'ids', { value: 只读ids, enumerable: false });
          Object.defineProperty(基线, '消息ids', { value: 只读ids, enumerable: false });
        } catch (定义失败) {}
        return Object.freeze(基线);
      } catch (错误) {
        return null;
      }
    };

    async function 核对普通消息终态(会话id, 基线, 实发文本, 用户消息id) {
      var 期望id = 取文本(会话id).trim();
      function 失败(原因, 附加) {
        return 普通消息终态失败(期望id, 原因, 附加);
      }
      try {
        if (!期望id) {
          return 失败('会话 id 必须是非空字符串');
        }
        if (typeof 实发文本 !== 'string' || 实发文本 === '') {
          return 失败('实发文本必须是非空字符串');
        }
        var 回执id = '';
        if (用户消息id !== undefined && 用户消息id !== null) {
          if (typeof 用户消息id !== 'string' && typeof 用户消息id !== 'number') {
            return 失败('用户消息 id 必须是字符串');
          }
          回执id = String(用户消息id).trim();
        }
        var 基线集合 = 解析普通消息基线集合(基线);
        if (!基线集合) {
          return 失败('普通消息基线无效');
        }
        var 基会话id = 取普通基线会话id(基线);
        if (基会话id && 基会话id !== 期望id) {
          return 失败('普通消息基线不属于指定会话');
        }
        var 快照 = await 读取稳定快照({ 读消息: true, 读生成: true });
        if (!快照 || 快照.会话id !== 期望id) {
          var 快照会话id = 快照 ? 取文本(快照.会话id).trim() : '';
          return 普通消息终态失败(快照会话id || 期望id, '会话已切换，不能核对普通消息终态',
            快照会话id && 快照会话id !== 期望id ? { 期望会话id: 期望id } : null);
        }
        var 实际会话id = 快照.会话id;
        var 列表 = Array.isArray(快照.消息) ? 快照.消息 : [];
        var 基线外ids = Object.create(null);
        var 基线外数 = 0;
        for (var i = 0; i < 列表.length; i += 1) {
          var 单id = 取消息id(列表[i]);
          if (单id && 是同一会话消息(列表[i], 期望id) && !基线集合.has(单id) && !基线外ids[单id]) {
            基线外ids[单id] = true;
            基线外数 += 1;
          }
        }
        var 用户条目 = null;
        var 匹配依据 = '';
        var 回执未命中 = false;
        if (回执id) {
          var 回执命中 = [];
          for (var j = 0; j < 列表.length; j += 1) {
            if (取消息id(列表[j]) === 回执id && 是同一会话消息(列表[j], 期望id)) {
              回执命中.push({ 消息: 列表[j], 位: j });
            }
          }
          if (回执命中.length === 0) {
            回执未命中 = true;
          } else {
            if (回执命中.length > 1) {
              return 失败('回执用户消息在列表中重复，无法唯一确认', { 用户消息id: 回执id, 基线外消息数: 基线外数 });
            }
            if (基线集合.has(回执id)) {
              return 失败('回执用户消息属于发送前基线，不是本次发送', { 用户消息id: 回执id, 基线外消息数: 基线外数 });
            }
            if (!是用户角色(取角色(回执命中[0].消息))) {
              return 失败('回执消息不是用户消息', { 用户消息id: 回执id, 基线外消息数: 基线外数 });
            }
            if (!普通消息正文匹配(回执命中[0].消息, 实发文本)) {
              return 失败('回执用户消息内容与实发文本不一致', { 用户消息id: 回执id, 基线外消息数: 基线外数 });
            }
            用户条目 = 回执命中[0];
            匹配依据 = '回执用户消息id';
          }
        }
        if (!用户条目) {
          var 正文命中 = [];
          for (var k = 0; k < 列表.length; k += 1) {
            var 候选用户 = 列表[k];
            if (!候选用户 || !是同一会话消息(候选用户, 期望id) || !是用户角色(取角色(候选用户))) {
              continue;
            }
            var 候选id = 取消息id(候选用户);
            if (!候选id || 基线集合.has(候选id)) {
              continue;
            }
            if (!普通消息正文匹配(候选用户, 实发文本)) {
              continue;
            }
            正文命中.push({ 消息: 候选用户, 位: k });
          }
          if (正文命中.length === 0) {
            return 失败(回执未命中 ? '回执用户消息不在当前列表，且基线外没有内容等于实发文本的用户消息' : '基线外没有内容等于实发文本的用户消息', { 用户消息id: 回执id || null, 基线外消息数: 基线外数 });
          }
          if (正文命中.length > 1) {
            return 失败('基线外有多条内容等于实发文本的用户消息，无法唯一确认', { 用户消息id: 回执id || null, 基线外消息数: 基线外数 });
          }
          用户条目 = 正文命中[0];
          匹配依据 = 回执未命中 ? '基线外唯一用户正文（回执未命中）' : '基线外唯一用户正文';
        }
        var 用户消息 = 用户条目.消息;
        var 用户id = 取消息id(用户消息);
        var 用户位 = 用户条目.位;
        var 用户回合 = 取文本(用户消息.turnId).trim();
        if (!用户回合) {
          return 失败('用户消息缺少非空 turnId，不能核对助手终态', { 用户消息id: 用户id, 基线外消息数: 基线外数 });
        }
        var 下一用户位 = 列表.length;
        for (var n = 用户位 + 1; n < 列表.length; n += 1) {
          var 后续 = 列表[n];
          if (后续 && 是同一会话消息(后续, 期望id) && 是用户角色(取角色(后续))) {
            下一用户位 = n;
            break;
          }
        }
        var 助手候选 = [];
        var 助手已见 = Object.create(null);
        for (var p = 用户位 + 1; p < 下一用户位; p += 1) {
          var 当前助手 = 列表[p];
          if (!当前助手 || !是同一会话消息(当前助手, 期望id) || !是助手角色(取角色(当前助手))) {
            continue;
          }
          var 助手回合 = 取文本(当前助手.turnId).trim();
          if (!助手回合 || 助手回合 !== 用户回合) {
            continue;
          }
          var 候选助手id = 取消息id(当前助手);
          if (!候选助手id) {
            return 失败('同回合助手消息缺少消息 id，不能作为唯一证据', { 用户消息id: 用户id, 用户turnId: 用户回合, 基线外消息数: 基线外数 });
          }
          if (助手已见[候选助手id]) {
            return 失败('同回合助手消息 id 重复，无法唯一确认', { 用户消息id: 用户id, 用户turnId: 用户回合, 助手消息id: 候选助手id, 基线外消息数: 基线外数 });
          }
          助手已见[候选助手id] = true;
          助手候选.push({ 消息: 当前助手, 位: p });
        }
        if (助手候选.length === 0) {
          return 失败('用户之后、下一用户之前没有同 turnId 的助手消息', { 用户消息id: 用户id, 用户turnId: 用户回合, 基线外消息数: 基线外数 });
        }
        var 最后助手 = 助手候选[助手候选.length - 1];
        var 助手消息 = 最后助手.消息;
        var 助手id = 取消息id(助手消息);
        var 助手状态 = 取普通助手状态(助手消息);
        var 助手正文 = 取消息文本(助手消息);
        var 助手有正文 = !!(助手正文 && 助手正文.trim());
        var 附加证据 = {
          用户消息id: 用户id,
          用户turnId: 用户回合,
          助手消息id: 助手id,
          助手状态: 助手状态,
          助手有正文: 助手有正文,
          基线外消息数: 基线外数
        };
        if (!是普通助手终态(助手状态)) {
          return 失败(助手状态 ? '最后一条同回合助手尚未到终态（' + 助手状态 + '），拒绝流式或未完成回复' : '最后一条同回合助手缺少终态状态，拒绝未完成或流式回复', 附加证据);
        }
        if (助手状态 === 'complete' && !助手有正文) {
          return 失败('最后一条同回合助手状态 complete 但没有正文，不能作为普通聊天终态证据', 附加证据);
        }
        var 生成状态 = 快照.生成状态;
        var 生成中 = 是生成中(生成状态);
        if (生成中) {
          var 生成回合 = 取文本(生成状态 && 生成状态.turnId).trim();
          var 生成消息id = 取文本(生成状态 && (生成状态.messageId || 生成状态.message_id)).trim();
          var 同回合生成 = (生成回合 && 生成回合 === 用户回合) ||
             (生成消息id && (生成消息id === 用户id || 生成消息id === 助手id));
          if (同回合生成 || (!生成回合 && !生成消息id && 最后助手.位 === 列表.length - 1)) {
            return 失败('当前会话仍在生成该回合，拒绝流式回复', 附加证据);
          }
        }
        await 确认同一会话(期望id);
        return {
          好: true,
          完成: true,
          终态: true,
          会话id: 实际会话id,
          匹配依据: 匹配依据,
          用户消息id: 用户id,
          助手消息id: 助手id,
          助手状态: 助手状态,
          用户: {
            id: 用户id,
            角色: 取角色(用户消息),
            turnId: 用户回合,
            内容: 取消息文本(用户消息),
            正文: 清理消息文本(用户消息),
            位置: 用户位
          },
          助手: {
            id: 助手id,
            角色: 取角色(助手消息),
            turnId: 用户回合,
            status: 助手状态,
            内容: 助手正文,
            正文: 助手正文,
            位置: 最后助手.位
          },
          证据: {
            基线消息数: 基线集合.size,
            基线会话id: 基会话id || 实际会话id,
            基线外消息数: 基线外数,
            匹配依据: 匹配依据,
            用户消息id: 用户id,
            用户turnId: 用户回合,
            助手消息id: 助手id,
            助手状态: 助手状态,
            助手有正文: 助手有正文,
            生成中: false,
            用户之后下一用户位置: 下一用户位 < 列表.length ? 下一用户位 : null
          }
        };
      } catch (错误) {
        var 原因 = 错误 && 错误.message ? String(错误.message) : '';
        return 失败(原因 || '核对普通消息终态失败');
      }
    };

    function 查找消息(列表, id) {
      if (!Array.isArray(列表)) {
        return null;
      }
      for (var i = 0; i < 列表.length; i += 1) {
        if (取消息id(列表[i]) === id) {
          return 列表[i];
        }
      }
      return null;
    };

    function 是生成中(状态) {
      return !!(状态 && 状态.active === true);
    };

    function 建立上下文(操作, 会话, 会话id, 生成中, 消息列表) {
      return {
        操作: 操作,
        会话: 会话,
        会话id: 会话id,
        生成中: !!生成中,
        消息列表: 消息列表
      };
    };
    async function 状态(期望会话id) {
      var 快照 = await 读取稳定快照({
        读消息: true,
        读生成: true
      });
      if (期望会话id && 快照.会话id !== 期望会话id) {
        throw 本地错误('当前页面尚未绑定到目标会话');
      }
      var 角色id = 取角色id(快照.会话);
      /* 原生菜单可在同一个角色页面切换选中的会话。只有读状态可以
         按宿主快照重新绑定；原会话的消息 id 和发送基线不能带过去。 */
      if (绑定会话id && 快照.会话id !== 绑定会话id &&
          (!绑定角色id || !角色id || 绑定角色id !== 角色id)) {
        校验绑定(快照.会话id);
      }
      var 生成中 = 是生成中(快照.生成状态);
      var 列表 = Array.isArray(快照.消息) ? 快照.消息 : [];
      var 上下文 = 建立上下文('状态', 快照.会话, 快照.会话id, 生成中, 列表);
      var 最新用户 = null;
      var 最新助手 = null;
      var 末尾 = 列表.length > 0 ? 列表[列表.length - 1] : null;
      /* 可写边界只认宿主当前加载消息列表的最后一项。这里读的是未经调用方
         过滤的原始顺序；调用方仍须核对 id、角色、会话、能力与生成状态。
         分页最后一项、最新可编辑、各角色最新、正文或时间比较都不能替代。 */
      var 末尾消息 = null;
      if (末尾) {
        var 末尾id = 取消息id(末尾);
        var 末尾角色 = 取角色(末尾);
        var 末尾状态 = 取文本(末尾.status).trim().toLowerCase();
        var 末尾是用户 = 是用户角色(末尾角色);
        var 末尾是助手 = 是助手角色(末尾角色);
        if (末尾id && 末尾id !== 'opening' && 是同一会话消息(末尾, 快照.会话id) &&
            (末尾是用户 || 末尾是助手)) {
          末尾消息 = {
            id: 末尾id,
            会话id: 快照.会话id,
            稳定键: String(快照.会话id) + '\u0000' + 末尾id,
            角色: 末尾是用户 ? 'user' : 'assistant',
            状态: 末尾状态,
            序号: Number.isSafeInteger(末尾.sequence) && 末尾.sequence >= 0 ? 末尾.sequence : null,
            原生事件序: Number.isSafeInteger(末尾.sessionEventSeq) && 末尾.sessionEventSeq >= 0 ? 末尾.sessionEventSeq : null,
            可写: 末尾状态 === 'complete' && 是普通纯文本消息(末尾) &&
              !是纯注入空文(末尾) && !!取消息文本(末尾).trim()
          };
        }
      }
      if (末尾 && 是助手角色(取角色(末尾)) &&
          (await 是合格重放助手(列表, 末尾, 快照.会话id, 设置, 上下文)) &&
          (await 判断消息及内容允许(末尾, 设置, 上下文))) {
        最新助手 = 末尾;
      }
      var 用户候选 = null;
      if (末尾 && 是用户角色(取角色(末尾)) && 是合格末尾用户(列表, 末尾, 快照.会话id)) {
        用户候选 = 末尾;
      } else if (列表.length >= 2) {
        var 前一消息 = 列表[列表.length - 2];
        if (是用户角色(取角色(前一消息)) && 是合格末尾用户(列表, 前一消息, 快照.会话id)) {
          用户候选 = 前一消息;
        }
      }
      if (用户候选 && await 判断消息及内容允许(用户候选, 设置, 上下文)) {
        var 用户索引 = 找消息索引(列表, 取消息id(用户候选), 快照.会话id);
        if (用户索引 === 列表.length - 2) {
          var 用户后继 = 列表[用户索引 + 1];
          if (await 判断消息允许(用户后继, 设置, 上下文)) {
            最新用户 = 用户候选;
          }
        } else {
          最新用户 = 用户候选;
        }
      }
      var 读编辑正文 = await 建立编辑正文读取器([最新用户, 最新助手]);
      var 用户编辑 = 最新用户 ? 读编辑正文(最新用户) : null;
      var 助手编辑 = 最新助手 ? 读编辑正文(最新助手) : null;
      await 确认同一会话(快照.会话id);
      更新会话绑定(快照.会话id, 角色id);
      return {
        会话: 快照.会话,
        会话id: 快照.会话id,
        用户消息: 最新用户 ? Object.assign(取出消息摘要(最新用户, 用户编辑.正文, 用户编辑.模式, 用户编辑.原因), { canRegenerate: !!最新助手 && 最新用户 === 列表[列表.length - 2] }) : null,
        助手消息: 最新助手 ? 取出消息摘要(最新助手, 助手编辑.正文, 助手编辑.模式, 助手编辑.原因) : null,
        末尾消息: 末尾消息,
        生成中: 生成中
      };
    };
    async function 消息页(游标) {
      var 开始 = await 读取当前会话();
      校验绑定(开始.会话id);
      var 结果 = null;
      if (游标 === undefined || 游标 === null || 游标 === '') {
        if (typeof 消息接口.getPage === 'function') {
          结果 = await 调用宿主('读取消息页', function() {
            return 消息接口.getPage();
          });
        } else {
          var 首批 = await 读取消息列表();
          结果 = { items: 首批, hasMore: false, beforeSequence: null };
        }
      } else {
        if (typeof 消息接口.pageOlder !== 'function') {
          throw 本地错误('宿主接口缺少 messages.pageOlder()，不能继续向前分页');
        }
        结果 = await 调用宿主('读取更早消息', function() {
          return 消息接口.pageOlder(游标);
        });
      }
      await 确认同一会话(开始.会话id);
      var 源 = 从消息结果取列表(结果);
      if (!Array.isArray(源)) {
        throw 本地错误('宿主返回的消息页格式不正确');
      }
      var 正常 = [];
      var 读编辑正文 = await 建立编辑正文读取器(源);
      var 页上下文 = 建立上下文('消息页', 开始.会话, 开始.会话id, false, 源);
      for (var i = 0; i < 源.length; i += 1) {
        var 单 = 源[i];
        var id = 取消息id(单);
        if (!id || !是同一会话消息(单, 开始.会话id)) {
          continue;
        }
        var 角色 = 取角色(单);
        if (!是用户角色(角色) && !是助手角色(角色)) {
          continue;
        }
        var 序号 = 单 && 单.sequence;
        var 允许 = false;
        try {
          允许 = await 判断消息允许(单, 设置, 页上下文);
        } catch (过滤错误) {
          允许 = false;
        }
        var 文本 = 清理消息文本(单);
        var 编辑 = 读编辑正文(单);
        var 行 = {
          id: id,
          角色: 是用户角色(角色) ? 'user' : 'assistant',
          序号: Number.isSafeInteger(序号) && 序号 >= 0 ? 序号 : null,
          文本: 文本,
          编辑文本: 编辑.正文,
          编辑正文模式: 编辑.模式,
          可编辑: 是普通纯文本消息(单) && 允许 && !是纯注入空文(单),
          可原生回溯: 是原生回溯消息(单) && await 判断消息允许(单, 设置, { ...页上下文, 操作: '原生历史回溯' }),
          /* 00016：角色卡 iframe 没有受支持的 fork 通道；不再给出可分支
             资格，避免 UI 画出点了必然失败的入口。原版宿主消息菜单保留。 */
          可分支: false
        };
        if (编辑.原因) 行.编辑正文原因 = 编辑.原因;
        正常.push(行);
      }
      正常.sort(function(左, 右) {
        if (左.序号 == null || 右.序号 == null) return 0;
        return 左.序号 - 右.序号;
      });
      return {
        会话id: 开始.会话id,
        items: 正常,
        beforeSequence: 结果 && 结果.beforeSequence != null ? 结果.beforeSequence : null,
        hasMore: !!(结果 && 结果.hasMore)
      };
    };
    async function 模型目录() {
      return await 调用宿主('读取模型目录', function() {
        return 聊天.getModels();
      });
    };
    async function 选择模型(configId, model, reasoningEffort) {
      if (typeof configId !== 'string' || configId === '') {
        throw 本地错误('configId 必须是非空字符串');
      }
      if (typeof model !== 'string' || model === '') {
        throw 本地错误('model 必须是非空字符串');
      }
      var 开始 = await 读取当前会话();
      校验绑定(开始.会话id);
      var 目录 = await 调用宿主('读取模型目录', function() {
        return 聊天.getModels();
      });
      if (!目录 || !Array.isArray(目录.items)) {
        throw 本地错误('宿主返回的模型目录格式不正确');
      }
      var 配置 = null;
      for (var i = 0; i < 目录.items.length; i += 1) {
        var 项 = 目录.items[i];
        if (项 && 项.configId === configId) {
          配置 = 项;
          break;
        }
      }
      if (!配置) {
        throw 本地错误('模型目录中没有配置“' + configId + '”');
      }
      if (配置.enabled === false) {
        throw 本地错误('配置“' + configId + '”已停用');
      }
      var 模型列表 = Array.isArray(配置.models) ? 配置.models : [];
      var 模型项 = null;
      for (var j = 0; j < 模型列表.length; j += 1) {
        var 候选模型 = 模型列表[j];
        if (候选模型 && 候选模型.id === model) {
          模型项 = 候选模型;
          break;
        }
      }
      if (!模型项) {
        throw 本地错误('配置“' + configId + '”中没有模型“' + model + '”');
      }
      if (模型项.enabled === false) {
        throw 本地错误('模型“' + model + '”已停用');
      }
      var 档位 = 取思考档位(模型项, reasoningEffort);
      var 选项 = {
        configId: configId,
        model: model
      };
      if (档位 !== undefined) {
        选项.reasoningEffort = 档位;
      }
      await 确认同一会话(开始.会话id);
      await 调用宿主('选择模型', function() {
        return 聊天.selectModel(选项);
      });
      var 回读 = await 调用宿主('回读模型目录', function() {
        return 聊天.getModels();
      });
      var 当前 = 回读 && 回读.current ? 回读.current : null;
      if (!当前) {
        throw 本地错误('选择模型后未能回读到当前模型');
      }
      if (取文本(当前.configId) !== configId || 取文本(当前.model) !== model) {
        throw 本地错误('模型选择未生效：回读结果与请求不一致');
      }
      if (档位 !== undefined && 取文本(当前.reasoningEffort) !== 档位) {
        throw 本地错误('思考档位未生效：回读结果为“' + 取文本(当前.reasoningEffort) + '”');
      }
      await 确认同一会话(开始.会话id);
      var 已应用 = {
        configId: 当前.configId,
        model: 当前.model
      };
      if (当前.reasoningEffort !== undefined && 当前.reasoningEffort !== null) {
        已应用.reasoningEffort = 当前.reasoningEffort;
      }
      return 已应用;
    };
    async function 停止指定会话(会话id) {
      await 确认同一会话(会话id);
      var 结果 = await 调用宿主('停止生成', function() {
        return 聊天.stopGeneration();
      });
      await 确认同一会话(会话id);
      return 结果;
    };
    async function 停止() {
      var 当前 = await 读取当前会话();
      校验绑定(当前.会话id);
      var 结果 = await 停止指定会话(当前.会话id);
      var 已停止 = !!(结果 && 结果.cancelled);
      return {
        cancelled: 已停止,
        已停止: 已停止
      };
    };

    /* 生成身份只认原生 getGenerationState()：同会话、active===true、真实非空
       generationId；runId 是整场 Session，只在两边都有时用于排除冲突。
       不从 runId、messageId、序号或旧回执猜 generationId。 */
    function 解析停止身份(控) {
      if (!控 || typeof 控 !== 'object' || Array.isArray(控)) {
        return { 因: '停止身份缺少对象，未发送停止' };
      }
      var 源 = 控.停止身份;
      if (!源 || typeof 源 !== 'object' || Array.isArray(源)) {
        return { 因: '停止身份缺少对象，未发送停止' };
      }
      var conversationId = 取文本(源.conversationId);
      if (!conversationId) {
        return { 因: '停止身份缺少会话，未发送停止' };
      }
      var generationId = 取文本(源.generationId).trim();
      if (!generationId) {
        return { 因: '停止身份缺少真实 generationId，未发送停止' };
      }
      return {
        身份: {
          conversationId: conversationId,
          generationId: generationId,
          runId: 取文本(源.runId).trim()
        }
      };
    };
    function 原生生成身份(状态, 会话id) {
      if (!状态 || typeof 状态 !== 'object' || 状态.active !== true) {
        return null;
      }
      if (取文本(状态.conversationId) !== 会话id) {
        return null;
      }
      var generationId = 取文本(状态.generationId).trim();
      if (!generationId) {
        return null;
      }
      return {
        conversationId: 会话id,
        generationId: generationId,
        runId: 取文本(状态.runId).trim()
      };
    };
    function 同一生成身份(左, 右) {
      if (!左 || !右) {
        return false;
      }
      var 左会 = 取文本(左.conversationId), 右会 = 取文本(右.conversationId);
      var 左生 = 取文本(左.generationId).trim(), 右生 = 取文本(右.generationId).trim();
      if (!左会 || !右会 || 左会 !== 右会 || !左生 || !右生 || 左生 !== 右生) {
        return false;
      }
      var 左运 = 取文本(左.runId).trim(), 右运 = 取文本(右.runId).trim();
      return !(左运 && 右运 && 左运 !== 右运);
    };

    /*
      取消当前生成的公开接口：
        · 取消当前生成(毫秒) / 取消当前生成()  // 兼容旧人工取消，不声明目标归属
        · 取消当前生成(控, 毫秒)                // 控.停止身份 = {conversationId, generationId, runId?}
      严格路径只接受 控.停止身份 的原生字段；缺少对象、会话、非空 generationId，
      或停止身份与当前绑定/生成状态不符，一律不调用 native stop，直接回未停止。
      严格路径前后对照活跃身份，并要求 native stopGeneration() 回 cancelled===true
      且随后同会话 idle，才回 已停止:true 与目标回执。
    */
    async function 取消当前生成(控, 毫秒) {
      var 严格 = !!控 && typeof 控 === 'object';
      if (!严格 && 控 !== undefined && 控 !== null && typeof 控 !== 'number') {
        return { 好: false, 已停止: false, 因: '取消当前生成只接受数字毫秒或停止身份，未发送停止' };
      }
      var 目标身份 = null;
      if (严格) {
        var 解析 = 解析停止身份(控);
        if (!解析.身份) {
          return { 好: false, 已停止: false, 因: 解析.因 };
        }
        目标身份 = 解析.身份;
      }
      var 当前 = await 读取当前会话();
      if (严格 && 绑定会话id && 绑定会话id !== 当前.会话id) {
        return { 好: false, 已停止: false, 因: '会话已切换，未停止其它会话' };
      }
      if (目标身份 && 目标身份.conversationId !== 当前.会话id) {
        return { 好: false, 已停止: false, 因: '停止身份不属于当前会话，未发送停止' };
      }
      校验绑定(当前.会话id);
      var 状态 = await 读取当前生成状态(当前.会话id);
      if (状态.active === false) {
        return 严格 ? { 好: true, 已停止: false, cancelled: false } : { 好: true, 已停止: false };
      }
      var 停止前身份 = null;
      if (目标身份) {
        var 快照身份 = 原生生成身份(状态, 当前.会话id);
        if (!同一生成身份(目标身份, 快照身份)) {
          return { 好: false, 已停止: false, 因: '生成身份与当前观察不一致，未发送停止' };
        }
      }
      if (typeof 聊天.stopGeneration !== 'function') {
        throw 本地错误('宿主接口缺少 chat.stopGeneration()');
      }
      if (目标身份) {
        /* native stop 没有目标参数；最后一步紧贴调用再核对会话与生成身份。 */
        await 确认同一会话(当前.会话id);
        状态 = await 读取当前生成状态(当前.会话id);
        if (状态.active === false) {
          return { 好: true, 已停止: false, cancelled: false };
        }
        停止前身份 = 原生生成身份(状态, 当前.会话id);
        if (!停止前身份) {
          return { 好: false, 已停止: false, 因: '缺少真实生成身份，未发送停止' };
        }
        if (!同一生成身份(目标身份, 停止前身份)) {
          return { 好: false, 已停止: false, 因: '生成身份已更换，未发送停止' };
        }
      }
      var 回执 = await 调用宿主('停止生成', function () { return 聊天.stopGeneration(); });
      if (严格 && !(回执 && 回执.cancelled === true)) {
        return { 好: true, 已停止: false, cancelled: false, 会话: 当前.会话id, 因: '宿主未确认取消' };
      }
      var 身份缺失过 = false;
      var 等待毫秒 = 严格 ? 毫秒 : 控;
      var 限 = Math.max(1000, Number(等待毫秒) || 8000), 截止 = Date.now() + 限;
      while (Date.now() < 截止) {
        await new Promise(function (r) { setTimeout(r, 120); });
        await 确认同一会话(当前.会话id);
        状态 = await 读取生成状态();
        if (!状态 || 取文本(状态.conversationId) !== 当前.会话id) {
          continue;
        }
        if (状态.active === false) {
          if (!严格) {
            return { 好: true, 已停止: true };
          }
          if (!停止前身份 || 身份缺失过) {
            return { 好: true, 已停止: false, cancelled: true, 会话: 当前.会话id, 因: 身份缺失过 ? '等待期间身份缺失，未确认停止归属' : '目标身份缺失，未确认停止归属' };
          }
          return {
            好: true,
            已停止: true,
            cancelled: true,
            会话: 当前.会话id,
            目标匹配: true,
            目标活跃: true,
            停止身份: {
              conversationId: 停止前身份.conversationId,
              generationId: 停止前身份.generationId,
              runId: 停止前身份.runId
            }
          };
        }
        if (严格) {
          var 等待身份 = 原生生成身份(状态, 当前.会话id);
          if (!等待身份) {
            身份缺失过 = true;
          } else if (!同一生成身份(停止前身份, 等待身份)) {
            return { 好: false, 已停止: false, cancelled: true, 会话: 当前.会话id, 因: '等待期间生成身份已更换，未确认停止本目标' };
          }
        }
      }
      throw 本地错误('停止生成超时');
    }

    async function 清理取消(x) {
      var 当前 = await 读取当前会话();
      var 会话id = 取文本(x && x.会话) || 当前.会话id;
      if (会话id !== 当前.会话id) throw 本地错误('会话已改变，取消标记未写入');
      var 列 = await 读取消息列表();
      var r = (x && x.r) || x || {};
      var 基 = Array.isArray(r.基线) ? r.基线.map(取文本) : [];
      var 原话 = 取文本(r.原话 || (x && x.原话) || (x && x.请求 && x.请求.原话));
      var 票 = 取文本(r.回执 && r.回执.messageId);
      var 用户 = null;
      if (票) {
        var 命中 = 列.filter(function (m) { return m && 取消息id(m) === 票 && 取消息角色(m) === 'user' && 是同一会话消息(m, 会话id); });
        if (命中.length === 1) 用户 = 命中[0];
      }
      if (!用户 && 原话) {
        var 候选 = 列.filter(function (m) { return m && 取消息角色(m) === 'user' && 是同一会话消息(m, 会话id) && !基.includes(取消息id(m)) && 取消息文本(m) === 原话; });
        if (候选.length === 1) 用户 = 候选[0];
      }
      if (!用户) return 原话 ? { 好: false, 因: '找不到本次尝试的用户消息，未标记其它记录' } : { 好: true, 跳过: '无用户消息' };
      var 位 = 列.indexOf(用户), 序 = Number(用户.sequence), 后 = 列.filter(function (m) { if (!m || 取消息角色(m) !== 'user' || !是同一会话消息(m, 会话id) || 基.includes(取消息id(m))) return false; var n = Number(m.sequence); return Number.isFinite(序) && Number.isFinite(n) ? n > 序 : 列.indexOf(m) > 位; });
      var 下一序 = 后.length ? Math.min.apply(null, 后.map(function (m) { var n = Number(m.sequence); return Number.isFinite(n) ? n : Infinity; })) : Infinity;
      var 下一用户位 = 后.length ? Math.min.apply(null, 后.map(function (m) { return 列.indexOf(m); })) : 列.length;
      var 回合 = 取文本(用户.turnId);
      var 助手 = 列.filter(function (m) { if (!m || 取消息角色(m) !== 'assistant' || !是同一会话消息(m, 会话id) || 基.includes(取消息id(m))) return false; var i = 列.indexOf(m); if (i <= 位) return false; var n = Number(m.sequence); if (Number.isFinite(序) && Number.isFinite(n) && Number.isFinite(下一序)) return n < 下一序; return i < 下一用户位; });
      if (回合) 助手 = 助手.filter(function (m) { return !m.turnId || 取文本(m.turnId) === 回合; });
      /* 停止不是撤销：此模式只核对并回传身份，不写任何消息，避免旧清理追到新重试。 */
      if (x && x.不改用户正文 === true) {
        await 确认同一会话(会话id);
        return { 好: true, 用户: 取消息id(用户), 助手: 助手.map(取消息id), 只读: true };
      }
      if (助手.some(function (m) { return 取文本(m.status) === 'complete'; })) return { 好: true, 跳过: '完整回复保留' };
      var 标 = (typeof window !== 'undefined' && window.动作提交 && window.动作提交.取消标记) || '〔本轮已取消，未计入正式存档〕';
      var 标助 = '〔本轮输出已取消，未计入正式存档〕';
      async function 写(m, t) {
        if (!m || 取消息文本(m) === t) return;
        await 调用宿主('标记取消消息', function () { return 消息接口.setContent(取消息id(m), t); });
        await 确认同一会话(会话id);
      }
      /* 显式撤销等默认调用保持原语义；停止模式已在上方只读返回。 */
      await 写(用户, 标);
      for (var i = 0; i < 助手.length; i += 1) await 写(助手[i], 标助);
      await 确认同一会话(会话id);
      return { 好: true, 用户: 取消息id(用户), 助手: 助手.map(取消息id) };
    }

    async function 会话能力() {
      var 出 = {
        已确认: false, 可读历史: false, 可读更早: false, 可编辑: false,
        可重生成: false, 可编辑并重生成: false, 可列会话: false, 可打开会话: false,
        可分支: false, 可原生回溯: false
      };
      if (!api.app || typeof api.app.getCapabilities !== 'function') return 出;
      try {
        var 表 = await 调用宿主('读取会话能力', function () { return api.app.getCapabilities(); });
        if (!Array.isArray(表)) return 出;
        var 明确 = new Set(表.filter(Boolean).map(function (项) { return 项.method; }));
        function 支持(命名空间, 接口对象, 方法) {
          return typeof 接口对象[方法] === 'function' && 明确.has(命名空间 + '.' + 方法);
        }
        出.已确认 = true;
        出.可读历史 = 支持('messages', 消息接口, 'getPage') || 支持('messages', 消息接口, 'list');
        出.可读更早 = 出.可读历史 && 支持('messages', 消息接口, 'pageOlder');
        出.可编辑 = 设置.允许修改历史 && 支持('messages', 消息接口, 'setContent');
        出.可重生成 = 设置.允许修改历史 && 支持('messages', 消息接口, 'regenerate');
        出.可编辑并重生成 = 设置.允许修改历史 && 支持('messages', 消息接口, 'editAndRegenerate');
        出.可原生回溯 = !!舞台回溯 && 出.可读历史 &&
          支持('variables', api.variables || {}, 'getState') && (出.可重生成 || 出.可编辑并重生成);
        出.可列会话 = 支持('chat', 聊天, 'list');
        出.可打开会话 = 支持('chat', 聊天, 'open');
      } catch (错误) {}
      return 出;
    };

    async function 会话列表() {
      if (typeof 聊天.list !== 'function') {
        throw 本地错误('宿主接口缺少 chat.list()，不能读取会话历史');
      }
      var 当前 = await 读取当前会话();
      var 结果 = await 调用宿主('读取会话列表', function() {
        return 聊天.list.call(聊天);
      });
      var 源列表 = 从会话结果取列表(结果);
      if (!源列表) {
        throw 本地错误('宿主返回的会话列表格式不正确');
      }
      var 当前角色 = 取角色id(当前.会话);
      var 列表 = [];
      var 已见 = Object.create(null);
      for (var i = 0; i < 源列表.length; i += 1) {
        var 摘要 = 整理会话摘要(源列表[i]);
        if (!摘要 || 已见[摘要.id]) {
          continue;
        }
        已见[摘要.id] = true;
        if (当前角色 && 摘要.角色id && 摘要.角色id !== 当前角色) {
          continue;
        }
        列表.push(摘要);
      }
      var 当前摘要 = 整理会话摘要(当前.会话);
      if (当前摘要 && !已见[当前摘要.id]) {
        列表.unshift(当前摘要);
      }
      return {
        items: 列表,
        currentId: 当前.会话id
      };
    };
    async function 打开会话(id) {
      if (typeof id !== 'string' || id.trim() === '') {
        throw 本地错误('会话 id 必须是非空字符串');
      }
      if (typeof 聊天.open !== 'function') {
        throw 本地错误('宿主接口缺少 chat.open()，不能切换会话');
      }
      var 开始 = await 读取当前会话();
      if (开始.会话id === id) {
        return {
          chat: 整理会话摘要(开始.会话)
        };
      }
      var 已开 = await 调用宿主('切换会话', function() {
        return 聊天.open.call(聊天, id);
      });
      var 到 = 取切换回执id(已开);
      if (到 && 到 !== id) {
        throw 本地错误('宿主切换回执与目标会话不一致');
      }
      var 源角色id = 取角色id(开始.会话);
      var 回执会话 = 已开 && (已开.chat || 已开);
      var 回执角色id = 取角色id(回执会话);
      if (到 === id && 源角色id && 回执角色id) {
        if (回执角色id !== 源角色id) {
          throw 本地错误('宿主切换回执与当前角色不一致');
        }
        // 官方 chat.open 已核对目标；原页面可能已关闭，回读由目标页面负责。
        更新会话绑定(id, 回执角色id);
        return { chat: 整理会话摘要(回执会话) };
      }
      var 读回 = await 读取当前会话();
      var 读回角色id = 取角色id(读回.会话);
      if (读回.会话id !== id || (源角色id && 读回角色id !== 源角色id)) {
        throw 本地错误('会话切换后回读不一致，未确认切换成功');
      }
      更新会话绑定(id, 读回角色id);
      return { chat: 整理会话摘要(读回.会话) };
    };
    /*
      T-31-A 分支入口已按 00016 安全整改：角色卡 iframe 没有受支持的
      原生 fork 通道，插件也不再把宿主写能力暴露成任意正文可调的 HTTP
      接口。这里只保留失败关闭的能力查询/调用形状；不请求分支桥，
      不拼 atSeq，不创建本地截断。
    */
    async function 分支能力() {
      return {
        可用: false,
        原因: '角色卡页面没有受支持的分支通道；请使用宿主原生消息菜单，或由受信插件服务在明确上下文调用。'
      };
    };
    async function 分支(id, 选项) {
      if (typeof id !== 'string' || id.trim() === '') {
        throw 本地错误('消息 id 必须是非空字符串');
      }
      if (选项 !== undefined && 选项 !== null && typeof 选项 !== 'object') {
        throw 本地错误('选项必须是对象');
      }
      throw 本地错误('角色卡页面不能直接创建分支；请使用宿主原生消息菜单，或由受信插件服务在明确上下文调用');
    };
    async function 新建会话(选项) {
      if (typeof 聊天.create !== 'function') {
        throw 本地错误('宿主接口缺少 chat.create()，不能新建会话');
      }
      var 开始 = await 读取当前会话();
      var 标题 = '';
      if (选项 && typeof 选项 === 'object') {
        标题 = 取字段文本(选项, ['title', '标题']);
      }
      var 参数 = {};
      if (标题) {
        参数.title = 标题;
      }
      var 答复 = await 调用宿主('新建会话', function() {
        return 聊天.create.call(聊天, 参数);
      });
      var 新摘要 = 答复 && 答复.chat ? 答复.chat : 答复;
      var 新id = 取会话id(新摘要);
      if (!新id) {
        throw 本地错误('宿主未返回新会话 id，不能确认新建结果');
      }
      if (新id === 开始.会话id) {
        throw 本地错误('宿主返回的新会话与当前会话相同，原对话未变');
      }
      var 当前读 = await 读取当前会话();
      if (当前读.会话id !== 新id) {
        if (typeof 聊天.open !== 'function') {
          throw 本地错误('新会话已创建、原对话已保留，但宿主不支持切换；请手动打开新会话');
        }
        var 已开 = await 调用宿主('打开新会话', function() {
          return 聊天.open.call(聊天, 新id);
        });
        var 到 = 取切换回执id(已开);
        if (到 && 到 !== 新id) {
          throw 本地错误('新会话已创建、原对话已保留，但切换回执与目标会话不一致');
        }
      }
      var 读回 = await 读取当前会话();
      if (读回.会话id !== 新id) {
        throw 本地错误('新会话已创建、原对话已保留，但回读未确认切换');
      }
      更新会话绑定(新id, 取角色id(读回.会话));
      return {
        chat: 整理会话摘要(读回.会话) || { id: 新id, 标题: 标题 }
      };
    };
    async function 删除会话(id) {
      if (typeof id !== 'string' || id.trim() === '') {
        throw 本地错误('会话 id 必须是非空字符串');
      }
      if (typeof 聊天.delete !== 'function') {
        throw 本地错误('宿主接口缺少 chat.delete()，不能删除会话历史');
      }
      var 当前 = await 读取当前会话();
      if (当前.会话id === id) {
        throw 本地错误('不能删除当前会话；请先显式切换到其他会话后再删除');
      }
      if (typeof 聊天.list === 'function') {
        var 列表结果 = await 会话列表();
        var 存在 = false;
        for (var i = 0; i < 列表结果.items.length; i += 1) {
          if (列表结果.items[i].id === id) {
            存在 = true;
            break;
          }
        }
        if (!存在) {
          throw 本地错误('该会话不属于当前角色或已不存在，未执行删除');
        }
      }
      await 确认同一会话(当前.会话id);
      var 结果 = await 调用宿主('删除会话', function() {
        return 聊天.delete.call(聊天, id);
      });
      var 删除id = (typeof 结果 === 'string' || typeof 结果 === 'number')
        ? 取文本(结果)
        : 取文本(首个属性(结果, ['deletedId', 'deleted_id', '删除id', 'id']));
      if (!删除id) {
        throw 本地错误('宿主删除回执缺少会话 id，未确认删除成功');
      }
      if (删除id !== id) {
        throw 本地错误('宿主删除回执与目标会话不一致');
      }
      await 确认同一会话(当前.会话id);
      return { deletedId: id };
    };

    function 有非空数组(值) {
      return Array.isArray(值) && 值.length > 0;
    };

    function 有对象键(值) {
      return !!值 && typeof 值 === 'object' && !Array.isArray(值) && Object.keys(值).length > 0;
    };

    function 是完成消息(消息) {
      return !!消息 && 消息.status === 'complete';
    };

    function 是写入工具名(工具名) {
      var 名 = 取文本(工具名);
      return !!名 && !是只读工具名(名);
    };

    function 是安全过程项(项) {
      if (!项 || typeof 项 !== 'object') {
        return false;
      }
      var 工具名 = 取文本(项.toolName);
      var 类 = 取文本(项.kind);
      if (类 === 'tool') {
        return !!工具名 && 是只读工具名(工具名);
      }
      /* 0.3.7 的 process 是整回合投影；reasoning 不是工具调用。 */
      if (类 === 'reasoning') {
        return !工具名 || 工具名 === 'reasoning';
      }
      if (类 === 'narrative') {
        return !工具名 || 工具名 === 'assistant_narrative';
      }
      if (类 === 'compaction') {
        return !工具名 || 工具名 === 'compaction';
      }
      return false;
    };

    function 是安全过程(过程) {
      if (过程 === undefined || 过程 === null) {
        return true;
      }
      if (!Array.isArray(过程)) {
        return false;
      }
      for (var i = 0; i < 过程.length; i += 1) {
        if (!是安全过程项(过程[i])) {
          return false;
        }
      }
      return true;
    };

    function 状态快照值(值) {
      if (值 === undefined || 值 === null) {
        return null;
      }
      if (typeof 值 !== 'object') {
        return 值;
      }
      if (Array.isArray(值)) {
        var 数组 = [];
        for (var i = 0; i < 值.length; i += 1) {
          数组.push(状态快照值(值[i]));
        }
        return 数组;
      }
      var 键列表 = Object.keys(值).sort();
      var 对象 = {};
      for (var j = 0; j < 键列表.length; j += 1) {
        对象[键列表[j]] = 状态快照值(值[键列表[j]]);
      }
      return 对象;
    };

    function 状态快照相同(左, 右) {
      if (!左 || !右 || typeof 左 !== 'object' || typeof 右 !== 'object' ||
          Array.isArray(左) || Array.isArray(右) || !Object.keys(左).length || !Object.keys(右).length) return false;
      try {
        return JSON.stringify(状态快照值(左)) === JSON.stringify(状态快照值(右));
      } catch (错误) {
        return false;
      }
    };

    function 是普通纯文本消息(消息) {
      if (!消息 || typeof 消息 !== 'object' || !是完成消息(消息)) {
        return false;
      }
      if (typeof 消息.content !== 'string') {
        return false;
      }
      if (有非空数组(消息.attachments)) {
        return false;
      }
      if (!是安全过程(消息.process)) {
        return false;
      }
      if (有非空数组(消息.openingOptions)) {
        return false;
      }
      if (typeof 消息.selectedOpeningId === 'string' && 消息.selectedOpeningId) {
        return false;
      }
      return true;
    };

    function 是原生回溯消息(消息) {
      if (!舞台回溯 || !消息 || 取消息id(消息) === 'opening' || !取文本(消息.turnId).trim() ||
          !Number.isSafeInteger(消息.sequence) || !是完成消息(消息) ||
          typeof 消息.content !== 'string' || !消息.content.trim() ||
          有非空数组(消息.attachments) || 有非空数组(消息.openingOptions)) return false;
      return 是助手角色(取角色(消息)) ||
        (是用户角色(取角色(消息)) && !是纯注入空文(消息));
    }

    function 是纯注入空文(消息) {
      if (!是用户角色(取角色(消息)) || 有非空数组(消息 && 消息.attachments)) {
        return false;
      }
      var 拆 = 拆注入前情(取消息文本(消息));
      return 拆.有 && !拆.文.trim();
    };

    function 复制消息内容副本(消息, 内容) {
      var 副本 = {};
      if (消息 && typeof 消息 === 'object') {
        for (var 键 in 消息) {
          if (Object.prototype.hasOwnProperty.call(消息, 键)) {
            副本[键] = 消息[键];
          }
        }
      }
      副本.content = 内容;
      if (typeof 内容 === 'string' && 消息 && typeof 消息.text === 'string') 副本.text = 内容;
      return 副本;
    };
    async function 判断内容允许(消息, 设置, 上下文, 内容) {
      var 检 = (typeof 内容 === 'string' && 是用户角色(取角色(消息))) ? 剥注入前情(内容) : 内容;
      return await 判断消息允许(复制消息内容副本(消息, 检), 设置, 上下文);
    };
    async function 判断消息及内容允许(消息, 设置, 上下文) {
      if (!(await 判断消息允许(消息, 设置, 上下文))) {
        return false;
      }
      return await 判断内容允许(消息, 设置, 上下文, 消息.content);
    };
    async function 校验内容允许(消息, 设置, 上下文, 原文, 新文, 操作) {
      if (!(await 判断内容允许(消息, 设置, 上下文, 原文))) {
        throw 本地错误('原文未通过调用方过滤，不能' + 操作);
      }
      if (新文 !== undefined && !(await 判断内容允许(消息, 设置, 上下文, 新文))) {
        throw 本地错误('新内容未通过调用方过滤，不能' + 操作);
      }
    };

    function 是同一会话消息(消息, 会话id) {
      if (!消息 || typeof 消息 !== 'object') {
        return false;
      }
      if (消息.conversationId === undefined || 消息.conversationId === null) {
        return true;
      }
      return 会话id !== undefined && 会话id !== null && String(消息.conversationId) === String(会话id);
    };

    function 找消息索引(列表, id, 会话id) {
      if (!Array.isArray(列表)) {
        return -1;
      }
      for (var i = 0; i < 列表.length; i += 1) {
        var 消息 = 列表[i];
        if (取消息id(消息) === id && (会话id === undefined || 是同一会话消息(消息, 会话id))) {
          return i;
        }
      }
      return -1;
    };

    function 查找会话消息(列表, id, 会话id) {
      var 索引 = 找消息索引(列表, id, 会话id);
      return 索引 >= 0 ? 列表[索引] : null;
    };

    function 是合格末尾助手(列表, 消息, 会话id) {
      var 索引 = 找消息索引(列表, 取消息id(消息), 会话id);
      if (索引 < 0 || 索引 !== 列表.length - 1) {
        return false;
      }
      if (!是助手角色(取角色(消息)) || !是普通纯文本消息(消息)) {
        return false;
      }
      if (索引 > 0) {
        var 前消息 = 列表[索引 - 1], 前态 = 前消息.variableState, 后态 = 消息.variableState;
        if (!状态快照相同(前态, 后态)) {
          var 前缺失 = 前态 == null || (是原生对象字典(前态) && !Object.keys(前态).length);
          if (!前缺失 || !是原生对象字典(后态) ||
              !Object.keys(后态).length || !已确认普通基线 || 已确认普通基线.会话id !== 会话id ||
              已确认普通基线.用户messageId !== 取消息id(前消息) ||
              !状态快照相同(已确认普通基线.前态, 后态)) return false;
        }
      }
      return true;
    };

    function 是合格末尾用户(列表, 消息, 会话id) {
      var 索引 = 找消息索引(列表, 取消息id(消息), 会话id);
      if (索引 < 0 || !是用户角色(取角色(消息)) || !是普通纯文本消息(消息)) {
        return false;
      }
      if (索引 === 列表.length - 1) {
        return true;
      }
      if (索引 !== 列表.length - 2) {
        return false;
      }
      return 是合格末尾助手(列表, 列表[索引 + 1], 会话id);
    };

    async function 是合格重放助手(列表, 消息, 会话id, 设置, 上下文) {
      var 索引 = 找消息索引(列表, 取消息id(消息), 会话id);
      if (索引 <= 0 || !是合格末尾助手(列表, 消息, 会话id)) {
        return false;
      }
      var 用户 = 列表[索引 - 1];
      if (!是合格末尾用户(列表, 用户, 会话id)) {
        return false;
      }
      return await 判断消息及内容允许(用户, 设置, 上下文);
    };
    async function 取得目标消息(id, 操作, 允许生成中, 期望角色, 位置规则) {
      if (typeof id !== 'string' || id.trim() === '') {
        throw 本地错误('消息 id 必须是非空字符串');
      }
      var 快照 = await 读取稳定快照({
        读消息: true,
        读生成: true
      });
      校验绑定(快照.会话id);
      if (!设置.允许修改历史) {
        throw 本地错误('未开启可改历史，不能编辑或重生成消息');
      }
      var 生成中 = 是生成中(快照.生成状态);
      if (!允许生成中 && 生成中) {
        throw 本地错误('当前正在生成，请先停止生成后再' + 操作);
      }
      var 列表 = Array.isArray(快照.消息) ? 快照.消息 : [];
      var 消息 = 查找会话消息(列表, id, 快照.会话id);
      if (!消息) {
        throw 本地错误('消息不属于当前会话或已经失效，不能操作');
      }
      var 角色 = 取角色(消息);
      if (期望角色 === 'user' && !是用户角色(角色)) {
        throw 本地错误('只能编辑并重生成普通用户消息');
      }
      if (期望角色 === 'assistant' && !是助手角色(角色)) {
        throw 本地错误('只能重生成普通助手消息');
      }
      if (!是普通纯文本消息(消息)) {
        throw 本地错误('仅允许操作无附件、无写入变量工具、无开场白且已完成的纯文本消息');
      }
      if (位置规则 === 'userTail' && (列表.length < 1 || 取消息id(消息) !== 取消息id(列表[列表.length - 1]) ||
          !是合格末尾用户(列表, 消息, 快照.会话id))) {
        throw 本地错误('只能编辑并重生成当前会话最后一条用户消息');
      }
      if (位置规则 === 'assistantTail' && !是合格末尾助手(列表, 消息, 快照.会话id)) {
        throw 本地错误('只能重生成最新且无后续内容的合格末尾助手消息');
      }
      if (位置规则 === 'editableTail') {
        var 可编辑 = false;
        if (是用户角色(角色)) {
          可编辑 = 取消息id(消息) === 取消息id(列表[列表.length - 1]) &&
            是合格末尾用户(列表, 消息, 快照.会话id);
        }
        if (是助手角色(角色)) {
          可编辑 = 是合格末尾助手(列表, 消息, 快照.会话id);
        }
        if (!可编辑) {
          throw 本地错误('只能编辑最新且无后续危险内容的合格用户或助手消息');
        }
      }
      var 上下文 = 建立上下文(操作, 快照.会话, 快照.会话id, 生成中, 列表);
      if ((位置规则 === 'assistantTail' || (位置规则 === 'editableTail' && 是助手角色(角色))) &&
          !(await 是合格重放助手(列表, 消息, 快照.会话id, 设置, 上下文))) {
        throw 本地错误('末尾助手的前置用户必须存在、属于当前会话、为可改纯文本且通过调用方过滤');
      }
      var 允许 = await 判断消息允许(消息, 设置, 上下文);
      if (!允许) {
        if (设置.过滤消息 || 设置.允许消息ids) {
          throw 本地错误('该消息未被调用方允许，不能操作');
        }
        throw 本地错误('仅允许操作当前会话中的用户或助手消息；若宿主含内部消息，请传入过滤消息');
      }
      var 需要检查后继 = 位置规则 === 'userTail' || (位置规则 === 'editableTail' && 是用户角色(角色));
      if (需要检查后继) {
        var 目标索引 = 找消息索引(列表, id, 快照.会话id);
        if (目标索引 >= 0 && 目标索引 === 列表.length - 2) {
          var 后继消息 = 列表[目标索引 + 1];
          var 后继允许 = await 判断消息允许(后继消息, 设置, 上下文);
          if (!后继允许) {
            if (设置.过滤消息 || 设置.允许消息ids) {
              throw 本地错误('用户消息的唯一后继助手未被调用方允许，不能截断');
            }
            throw 本地错误('用户消息的唯一后继助手不合格，不能截断');
          }
        }
      }
      return {
        会话id: 快照.会话id,
        目标id: id,
        消息: 消息,
        生成中: 生成中,
        上下文: 上下文
      };
    };
    async function 读取目标消息(id, 会话id) {
      if (typeof 消息接口.get === 'function') {
        var 单条 = null;
        try {
          单条 = await 调用宿主('读取消息', function() {
            return 消息接口.get(id);
          });
        } catch (忽略) {
          单条 = null;
        }
        if (单条) {
          if (!是同一会话消息(单条, 会话id)) {
            throw 本地错误('消息不属于当前会话，不能操作');
          }
          return 单条;
        }
      }
      var 列表 = await 读取消息列表();
      var 命中 = 查找会话消息(列表, id, 会话id);
      if (命中) {
        return 命中;
      }
      if (typeof 消息接口.getPage === 'function' && typeof 消息接口.pageOlder === 'function') {
        var 页 = await 调用宿主('读取消息页', function() {
          return 消息接口.getPage();
        });
        var 圈 = 0;
        var 重试 = 0;
        while (页 && 圈 < 60) {
          圈 += 1;
          var 页列表 = 从消息结果取列表(页);
          命中 = 查找会话消息(页列表, id, 会话id);
          if (命中) {
            return 命中;
          }
          if (!页.hasMore || 页.beforeSequence == null) {
            break;
          }
          var 游标 = 页.beforeSequence;
          try {
            页 = await 调用宿主('读取更早消息', function() {
              return 消息接口.pageOlder(游标);
            });
          } catch (错误) {
            var 说明 = String((错误 && 错误.message) || '') + String((错误 && 错误.name) || '');
            if (重试 < 1 && (说明.indexOf('STALE') >= 0 || 说明.indexOf('游标') >= 0)) {
              重试 += 1;
              页 = await 调用宿主('读取消息页', function() {
                return 消息接口.getPage();
              });
              continue;
            }
            throw 错误;
          }
        }
      }
      throw 本地错误('找不到该消息；若它尚未加载，请先在历史列表向前分页，本页不会自动改选相邻消息');
    };

    async function 取得任意目标消息(id, 操作, 期望角色) {
      if (typeof id !== 'string' || id.trim() === '') {
        throw 本地错误('消息 id 必须是非空字符串');
      }
      var 快照 = await 读取稳定快照({
        读消息: true,
        读生成: true
      });
      校验绑定(快照.会话id);
      if (!设置.允许修改历史) {
        throw 本地错误('未开启可改历史，不能编辑或重生成消息');
      }
      var 生成中 = 是生成中(快照.生成状态);
      if (生成中) {
        throw 本地错误('当前正在生成，请先停止生成后再' + 操作);
      }
      var 列表 = Array.isArray(快照.消息) ? 快照.消息 : [];
      var 消息 = 查找会话消息(列表, id, 快照.会话id);
      if (!消息) {
        消息 = await 读取目标消息(id, 快照.会话id);
      }
      /* 历史写只认当前会话原始消息列表的最后一项；目标在更早页、缺失
         或列表已变化时失败关闭。调用方仍须复核 id、角色、会话与生成中。 */
      var 索引 = 找消息索引(列表, 取消息id(消息), 快照.会话id);
      if (索引 < 0 || 索引 !== 列表.length - 1) {
        throw 本地错误('只能操作当前会话最后一条稳定消息；有后续的历史消息请使用宿主原生“从此处分支”');
      }
      if (取消息id(消息) === 'opening') {
        throw 本地错误('开场白不是普通消息事件，不能在这里编辑或重生成');
      }
      var 角色 = 取角色(消息);
      if (期望角色 === 'user' && !是用户角色(角色)) {
        throw 本地错误('只能编辑并重生成普通用户消息');
      }
      if (期望角色 === 'assistant' && !是助手角色(角色)) {
        throw 本地错误('只能重生成普通助手消息');
      }
      if (!是普通纯文本消息(消息) || 是纯注入空文(消息) || !取消息文本(消息).trim()) {
        throw 本地错误('仅允许操作无附件、无写入变量工具、无开场白、非纯注入且正文非空的已完成纯文本消息');
      }
      var 上下文 = 建立上下文(操作, 快照.会话, 快照.会话id, 生成中, 快照.消息);
      var 允许 = await 判断消息允许(消息, 设置, 上下文);
      if (!允许) {
        if (设置.过滤消息 || 设置.允许消息ids) {
          throw 本地错误('该消息未被调用方允许，不能操作');
        }
        throw 本地错误('仅允许操作当前会话中的用户或助手消息；若宿主含内部消息，请传入过滤消息');
      }
      return {
        会话id: 快照.会话id,
        目标id: id,
        消息: 消息,
        生成中: 生成中,
        上下文: 上下文
      };
    };

    async function 取得保存正文(消息, 传入文, 选项) {
      if (typeof 传入文 !== 'string') {
        throw 本地错误('消息内容 text 必须是字符串');
      }
      var 合回 = 合回注入前情(消息, 传入文);
      if (!是助手角色(取角色(消息)) || !有角色扮演过程(消息)) {
        return 合回;
      }
      var 节点 = await 读取角色扮演轨迹();
      var 判定 = 取编辑正文判定(消息, 节点);
      if (!判定.可用) {
        throw 本地错误(判定.原因 || '无法从原始会话轨迹确认角色扮演编辑正文，未保存');
      }
      /* G01 编辑模式契约：
         · { 正文: true }：调用方已按原始轨迹分离出源正文，原样写回，不再裁前缀；
         · { 展示: true }（或 { 正文: false }）：调用方交来的是宿主展示文本，
           只在原始投影已证明且文本确实以唯一展示前缀开头时去掉这一个前缀；
         · 不传模式：保留旧展示调用，但只处理可无歧义判别的情形。
           文本等于当前展示文本时按展示保存（去一个前缀）；
           文本等于当前源正文时按正文保存（原样）；
           两者都不等且又带展示前缀时，无法排除作者源正文本来以同名冒号开头，
           必须失败关闭、零写，并返回可恢复的显式模式提示。 */
      var 正文模式 = !!(选项 && 选项.正文 === true);
      var 展示模式 = !正文模式 && !!(选项 && (选项.展示 === true || 选项.正文 === false));
      if (正文模式) {
        return 合回;
      }
      if (判定.投影 && 合回.slice(0, 判定.前缀.length) === 判定.前缀) {
        if (展示模式 || 合回 === 判定.前缀 + 判定.正文) {
          return 合回.slice(判定.前缀.length);
        }
        if (合回 === 判定.正文) {
          return 合回;
        }
        var 模式错误 = 本地错误('无法判别编辑文本是展示文本还是源正文：它既不是当前展示文本，也不是当前源正文，却以展示前缀“' + 判定.前缀 + '”开头。原消息未改写；请显式传 { 正文: true } 保存源正文，或 { 展示: true } 保存展示文本。');
        模式错误.code = 'G01_EDIT_MODE_AMBIGUOUS';
        模式错误.可恢复 = true;
        模式错误.未写入 = true;
        throw 模式错误;
      }
      return 合回;
    }
    async function 编辑指定(id, text, 选项) {
      if (typeof text !== 'string') {
        throw 本地错误('消息内容 text 必须是字符串');
      }
      var 目标 = await 取得任意目标消息(id, '编辑指定', null);
      await 确认同一会话(目标.会话id);
      var 最终 = await 取得任意目标消息(id, '编辑指定', null);
      await 确认同一会话(最终.会话id);
      var 完整文 = await 取得保存正文(最终.消息, text, 选项);
      await 校验内容允许(最终.消息, 设置, 最终.上下文, 最终.消息.content, 完整文, '编辑指定');
      await 确认同一会话(最终.会话id);
      var 结果 = await 调用宿主('编辑消息内容', function() {
        return 消息接口.setContent(最终.目标id, 完整文);
      });
      await 确认同一会话(最终.会话id);
      return 结果;
    };

    function 历史消息指纹(消息) {
      return JSON.stringify([取消息id(消息), 取角色(消息), 消息?.sequence, 消息?.turnId, 消息?.content]);
    }

    function 校验回溯确认(快照, 确认) {
      校验绑定(快照.会话id);
      var 尾 = 快照.消息.at(-1);
      if (确认.会话id !== 快照.会话id || !尾 || 取消息id(尾) !== 确认.末条 ||
          (确认.原文 !== undefined && 历史消息指纹(尾) !== 确认.原文)) {
        throw 本地错误('历史或会话已变化，请重新确认后再操作');
      }
      if (是生成中(快照.生成状态)) throw 本地错误('当前正在生成，未执行历史回溯');
      return 尾;
    }

    async function 原生历史回溯(id, text, 确认) {
      var 能力 = await 会话能力();
      var 编辑中 = text !== undefined;
      if (!确认 || 确认.允许 !== true || !能力.可原生回溯 ||
          !(编辑中 ? 能力.可编辑并重生成 : 能力.可重生成)) {
        throw 本地错误('旧档或当前宿主缺少经确认的历史回溯能力，原会话保留');
      }
      if (编辑中 && (typeof text !== 'string' || !text.trim())) throw 本地错误('请输入新的玩家正文');
      var 快照 = await 读取稳定快照({ 读消息: true, 读生成: true });
      var 尾 = 校验回溯确认(快照, 确认);
      var 列表 = 快照.消息;
      var 目标们 = 列表.filter(function (单) { return 取消息id(单) === id; });
      var 目标 = 目标们.length === 1 ? 目标们[0] : null;
      if (!是原生回溯消息(目标) || 取角色(目标) !== (编辑中 ? 'user' : 'assistant')) {
        throw 本地错误('历史消息缺少正式编号、轮次或可操作正文，原会话保留');
      }
      var 输入们 = 列表.filter(function (单) { return 取角色(单) === 'user' && 单.turnId === 目标.turnId; });
      var 输入 = 输入们.length === 1 ? 输入们[0] : null;
      var 上屏 = 输入 && 列表[列表.indexOf(输入) - 1];
      if (!是原生回溯消息(输入) || !是原生回溯消息(上屏) ||
          取角色(上屏) !== 'assistant' || 上屏.turnId === 输入.turnId ||
          上屏.sequence >= 输入.sequence || 输入.sequence > 目标.sequence || !上屏.variableState ||
          !是同一会话消息(上屏, 快照.会话id) || !是同一会话消息(输入, 快照.会话id)) {
        throw 本地错误('缺少该轮之前的正式历史变量。请先加载更早的消息；旧档无前态时原会话保留');
      }
      var 前态 = await 调用宿主('读取历史前态', function () {
        return api.variables.getState({ messageId: 取消息id(上屏) });
      }).catch(function () { throw 本地错误('宿主未提供这条历史的准确变量前态，未改写会话'); });
      if (!前态 || Array.isArray(前态) || typeof 前态 !== 'object' ||
          JSON.stringify(前态) !== JSON.stringify(上屏.variableState)) {
        throw 本地错误('历史前态与目标消息不一致，未改写会话');
      }
      var 上下文 = 建立上下文('原生历史回溯', 快照.会话, 快照.会话id, false, 列表);
      var 完整文 = 编辑中 ? 合回注入前情(目标, text) : undefined;
      await 校验内容允许(目标, 设置, 上下文, 目标.content, 完整文, '原生历史回溯');
      var 摆回 = await 舞台回溯(上屏, 快照.会话id);
      var 原文 = 历史消息指纹(尾);
      var 目标原文 = 历史消息指纹(目标);
      var 最新 = await 读取稳定快照({ 读消息: true, 读生成: true });
      校验回溯确认(最新, { ...确认, 原文: 原文 });
      if (最新.消息.filter(function (单) { return 取消息id(单) === id && 历史消息指纹(单) === 目标原文; }).length !== 1) {
        throw 本地错误('所选消息已变化，请重新确认');
      }
      await 确认同一会话(快照.会话id);
      var 撤回舞台 = 摆回();
      try {
        var 结果 = await 调用宿主('从历史重生成', function () {
          return 编辑中 ? 消息接口.editAndRegenerate(id, 完整文) : 消息接口.regenerate(id);
        });
        await 确认同一会话(快照.会话id);
        if (!结果 || 结果.accepted !== true || 结果.conversationId !== 快照.会话id || !结果.messageId) {
          throw 本地错误('宿主尚未确认历史重生成结果，请查看当前对话');
        }
        return 结果;
      } catch (错误) {
        var 现 = await 读取稳定快照({ 读消息: true, 读生成: true }).catch(function () { return null; });
        if (现?.会话id === 快照.会话id && !是生成中(现.生成状态) &&
            现.消息.map(历史消息指纹).join('\n') === 列表.map(历史消息指纹).join('\n')) 撤回舞台();
        throw 错误;
      }
    }

    async function 重生成指定(id, 确认) {
      return 确认 ? 原生历史回溯(id, undefined, 确认) : 重生成(id);
    };

    async function 编辑并重生成指定(id, text, 确认) {
      if (确认) return 原生历史回溯(id, text, 确认);
      if (typeof text !== 'string') {
        throw 本地错误('消息内容 text 必须是字符串');
      }
      var 目标 = await 取得任意目标消息(id, '编辑并重生成指定', 'user');
      await 确认同一会话(目标.会话id);
      var 最终 = await 取得任意目标消息(id, '编辑并重生成指定', 'user');
      await 确认同一会话(最终.会话id);
      var 完整文 = 合回注入前情(最终.消息, text);
      await 校验内容允许(最终.消息, 设置, 最终.上下文, 最终.消息.content, 完整文, '编辑并重生成指定');
      await 确认同一会话(最终.会话id);
      var 结果 = await 调用宿主('编辑并重生成消息', function() {
        return 消息接口.editAndRegenerate(最终.目标id, 完整文);
      });
      await 确认同一会话(最终.会话id);
      return 结果;
    };

    async function 编辑(id, text, 选项) {
      if (typeof text !== 'string') {
        throw 本地错误('消息内容 text 必须是字符串');
      }
      var 目标 = await 取得目标消息(id, '编辑', false, null, 'editableTail');
      await 确认同一会话(目标.会话id);
      var 最终 = await 取得目标消息(id, '编辑', false, null, 'editableTail');
      await 确认同一会话(最终.会话id);
      var 完整文 = await 取得保存正文(最终.消息, text, 选项);
      await 校验内容允许(最终.消息, 设置, 最终.上下文, 最终.消息.content, 完整文, '编辑');
      await 确认同一会话(最终.会话id);
      var 结果 = await 调用宿主('编辑消息内容', function() {
        return 消息接口.setContent(最终.目标id, 完整文);
      });
      await 确认同一会话(最终.会话id);
      return 结果;
    };
    async function 重生成(id) {
      var 目标 = await 取得目标消息(id, '重生成', false, 'assistant', 'assistantTail');
      await 确认同一会话(目标.会话id);
      var 最终 = await 取得目标消息(id, '重生成', false, 'assistant', 'assistantTail');
      await 确认同一会话(最终.会话id);
      await 校验内容允许(最终.消息, 设置, 最终.上下文, 最终.消息.content, undefined, '重生成');
      await 确认同一会话(最终.会话id);
      var 结果 = await 调用宿主('重生成消息', function() {
        return 消息接口.regenerate(最终.目标id);
      });
      await 确认同一会话(最终.会话id);
      if (结果 === false || (结果 && 结果.accepted === false)) throw 本地错误('宿主未接受本次重生成');
      if (结果 && 结果.conversationId && 结果.conversationId !== 最终.会话id) {
        throw 本地错误('重生成回执属于其他会话');
      }
      return 结果;
    };
    async function 编辑并重生成(id, text) {
      if (typeof text !== 'string') {
        throw 本地错误('消息内容 text 必须是字符串');
      }
      var 目标 = await 取得目标消息(id, '编辑并重生成', false, 'user', 'userTail');
      await 确认同一会话(目标.会话id);
      var 最终 = await 取得目标消息(id, '编辑并重生成', false, 'user', 'userTail');
      await 确认同一会话(最终.会话id);
      var 完整文 = 合回注入前情(最终.消息, text);
      await 校验内容允许(最终.消息, 设置, 最终.上下文, 最终.消息.content, 完整文, '编辑并重生成');
      await 确认同一会话(最终.会话id);
      var 结果 = await 调用宿主('编辑并重生成消息', function() {
        return 消息接口.editAndRegenerate(最终.目标id, 完整文);
      });
      await 确认同一会话(最终.会话id);
      return 结果;
    };
    return {
      状态: 状态,
      模型目录: 模型目录,
      选择模型: 选择模型,
       编辑: 编辑,
       重生成: 重生成,
       编辑并重生成: 编辑并重生成,
       消息页: 消息页,
       编辑指定: 编辑指定,
       重生成指定: 重生成指定,
       编辑并重生成指定: 编辑并重生成指定,
       会话能力: 会话能力,
       会话列表: 会话列表,
       打开会话: 打开会话,
       分支能力: 分支能力,
       分支: 分支,
       从消息分支: 分支,
       新建会话: 新建会话,
      删除会话: 删除会话,
      记录普通发送前: 开始普通基线,
      确认普通发送: 确认普通基线,
      读取普通消息基线: 读取普通消息基线,
      核对普通消息终态: 核对普通消息终态,
      停止: 停止,
      取消当前生成: 取消当前生成,
      清理取消: 清理取消
    };
  };
  function 原生工具正文序号(m,s,位置){
    // 宿主可采用产品消息 ID 或 DSH 节点键，同轮归属由下方的工具调用佐证。
    if(m.role!=='assistant' || m.status!=='complete' || typeof m.id!=='string' || !m.id || !m.conversationId ||
      !Number.isSafeInteger(m.sequence) || !位置 || 位置.turnStatus!=='closed' || !Number.isSafeInteger(位置.turn) ||
      !Array.isArray(m.process))return null;
    var 工具='eleckoi_roleplay_reply';
    var 记录=m.process.filter(function(p){return p.kind==='tool' && p.toolName===工具 && p.status==='complete';});
    if(!记录.length || new Set(记录.map(function(p){return p.id;})).size!==记录.length)return null;
    var 段落=[],前序=0,尾序=null;
    for(var p of 记录){
      if(typeof p.id!=='string' || !p.id || typeof p.arguments!=='string')return null;
      var 调用=s.events.filter(function(e){return e.kind==='assistant' && e.turn===位置.turn && !e.interrupted &&
        (e.blocks || []).some(function(b){return b.kind==='tool-call' && b.name===工具 && b.callId===p.id && b.argsRaw===p.arguments;});});
      var 成果=s.events.filter(function(e){
        if(e.kind!=='tool-result' || e.callId!==p.id || e.isError!==false || e.meta?.source!=='eleckoi-roleplay-reply')return false;
        if(e.call==null)return e.name===工具;
        return e.call.name===工具 && e.call.argsRaw===p.arguments && (e.name==null || e.name==='' || e.name===工具);
      });
      if(调用.length!==1 || 成果.length!==1 || 前序>=调用[0].seq || 调用[0].seq>=成果[0].seq || 成果[0].seq>=m.sequence ||
        !s.requests.some(function(r){return r.purpose==='assistant' && r.turn===位置.turn && r.resultSeq===调用[0].seq && r.status==='complete';}))return null;
      var 参;
      try{参=JSON.parse(p.arguments);}catch(e){return null;}
      var Meta=成果[0].meta,发言者=Array.isArray(Meta.speakers)?Meta.speakers:[Meta.speaker];
      for(var 人 of 发言者){
        if(typeof 人?.speakerName!=='string')continue;
        var 文=参?.[typeof 人.field==='string'?人.field:人.speakerName];
        if(typeof 文!=='string' || !文.trim())continue;
        var 前=段落[段落.length-1],同人=前 && (前.id && 人.speakerId?前.id===人.speakerId:前.名===人.speakerName);
        if(同人)前.文+='\n\n'+文;
        else 段落.push({名:人.speakerName,id:人.speakerId,文:文});
      }
      前序=成果[0].seq;尾序=调用[0].seq;
    }
    // 原生正式消息用发布事件编号；轨迹用完成工具调用编号。两边持有同一工具 ID 与原始正文。
    return 段落.length && 段落.map(function(p){return p.名+'：'+p.文;}).join('\n\n')===m.content?尾序:null;
  }
  function 原生直接正文序号(m, s, 玩家位置) {
    const 位置 = s.locations?.get?.(m.sequence);
    const 轮 = 玩家位置?.turn;
    if (玩家位置?.turnStatus !== 'closed' || !Number.isSafeInteger(轮) ||
        位置 && (位置.turn !== 轮 || 位置.turnStatus !== 'closed')) return null;
    if (s.events.some(e => e.turn === 轮 && (e.kind === 'turn-error' || e.kind === 'turn-max-tokens'))) return null;
    const 请求 = s.requests.filter(r => r.turn === 轮 && r.purpose === 'assistant').sort((a, b) => a.startSeq - b.startSeq).at(-1);
    if (请求?.status !== 'complete' || 请求.resultSeq !== m.sequence) return null;
    const 结果 = s.events.filter(e => e.kind === 'assistant' && e.seq === m.sequence && e.turn === 轮 && !e.interrupted);
    if (结果.length !== 1 || (结果[0].messageId && 结果[0].messageId !== m.id)) return null;
    const 段 = 结果[0].blocks;
    if (!Array.isArray(段) || 段.some(b => !['text', 'reasoning'].includes(b.kind))) return null;
    const 原文 = 段.filter(b => b.kind === 'text').map(b => b.text).join('');
    return 原文.trim() && 原文 === m.content ? m.sequence : null;
  }

  async function 正式原生同轮(api, 会话, 用户, 助手, 允许直接正文 = false) {
    if (!用户?.id || !助手?.id || 用户.role !== 'user' || 助手.role !== 'assistant' ||
        用户.status !== 'complete' || 助手.status !== 'complete' ||
        用户.conversationId !== 会话 || 助手.conversationId !== 会话 ||
        !Number.isSafeInteger(用户.sequence) || !Number.isSafeInteger(助手.sequence) || 用户.sequence >= 助手.sequence ||
        typeof api?.chat?.getAgentTrajectory !== 'function') return false;
    const 轨迹 = await api.chat.getAgentTrajectory(), s = 轨迹?.snapshot;
    if (轨迹?.conversationId !== 会话 || !轨迹.runtimeSessionId || !Array.isArray(s?.events) || !Array.isArray(s.requests)) return false;
    const 输入 = s.events.filter(e => e.kind === 'user' || e.kind === 'steering');
    const 位置 = s.locations?.get?.(用户.sequence);
    const 原用户 = 输入.filter(e => e.seq === 用户.sequence && (!e.messageId || e.messageId === 用户.id));
    if (原用户.length !== 1 || 输入.some(e => e.seq > 用户.sequence)) return false;
    if (原生工具正文序号(助手, s, 位置) != null) return true;
    return 允许直接正文 && !s.partial && !s.runningTools?.length && 原用户[0].source?.kind === 'user' &&
      (原用户[0].content || []).filter(b => b.type === 'text').map(b => b.text).join('') === 用户.content &&
      原生直接正文序号(助手, s, 位置) != null;
  }

  var 已有导出 = window.玩家会话操作;
  var 导出 = {};
  if (已有导出 && typeof 已有导出 === 'object') {
    for (var 键 in 已有导出) {
      if (Object.prototype.hasOwnProperty.call(已有导出, 键)) {
        导出[键] = 已有导出[键];
      }
    }
  }
  导出.创建 = 创建适配器;
  导出.创建普通正文重试 = 创建普通正文重试;
  导出.显示用户正文 = 显示用户正文;
  导出.原生工具正文序号 = 原生工具正文序号;
  导出.正式原生同轮 = 正式原生同轮;
  window.玩家会话操作 = 导出;
})();

(function () {
  "use strict";
  const instances = new WeakMap();
  const imageTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
  const fail = (message) => { throw new Error(message); };
  const readData = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === "string" ? reader.result : "", comma = url.indexOf(",");
      if (comma < 0 || comma === url.length - 1) reject(new Error("图片数据无效")); else resolve(url.slice(comma + 1));
    };
    reader.onerror = () => reject(reader.error || new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
  const currentId = async (api) => {
    const chat = await api.chat.current(), id = chat && chat.id;
    if (typeof id !== "string" || !id.trim()) fail("当前会话未绑定");
    return id;
  };
  const checkModel = (directory) => {
    const current = directory && directory.current;
    if (!current || !current.configId || !current.model) fail("当前模型未绑定");
    const group = Array.isArray(directory.items) && directory.items.find((x) => x && x.configId === current.configId);
    const model = group && Array.isArray(group.models) && group.models.find((x) => x && x.id === current.model);
    if (!model) fail("未找到当前模型"); const modes = model.inputModalities;
    if (model.supportsImageInput === false || (Array.isArray(modes) && !modes.includes("image"))) fail("当前模型不支持图片");
  };
  function 创建(api) {
    if (!api || (typeof api !== "object" && typeof api !== "function")) fail("SDK 实例无效");
    const old = instances.get(api);
    if (old) return old;
    if (!api.chat || typeof api.chat.current !== "function") fail("SDK 缺少 chat.current");
    const state = { conversationId: "", entries: [], nextKey: 0, tail: Promise.resolve(), tickets: new WeakMap(), invalid: false };
    const assertActive = () => { if (state.invalid) fail("附件已失效"); };
    const adopt = (id) => {
      assertActive();
      if (state.conversationId !== id) { state.conversationId = id; state.entries = []; }
      return id;
    };
    const begin = async () => { assertActive(); const id = await currentId(api); assertActive(); return adopt(id); };
    const verify = async (id) => {
      const next = await currentId(api);
      assertActive();
      if (next !== id) { adopt(next); fail("会话已变更"); }
    };
    const queue = (task) => {
      const run = state.tail.then(() => { assertActive(); return task(); }).then((value) => { assertActive(); return value; });
      state.tail = run.catch(() => {});
      return run;
    };
    const attachment = {
      列表() { return state.invalid ? [] : state.entries.map((entry) => entry.name); },
      预览(index) {
        if (state.invalid || !Number.isInteger(index) || index < 0 || index >= state.entries.length) return "";
        const entry = state.entries[index];
        return `data:${entry.type};base64,${entry.data}`;
      },
      移除(index) {
        if (Number.isInteger(index) && index >= 0 && index < state.entries.length) state.entries.splice(index, 1);
      },
      选择(files) {
        return queue(async () => {
          if (files == null) fail("未选择图片");
          const chosen = Array.from(files), id = await begin();
          for (const file of chosen) {
            if (!(file instanceof File)) fail("仅支持内存 File");
            if (!imageTypes.has(file.type)) fail("仅支持 png/jpeg/webp/gif");
          }
          const data = await Promise.all(chosen.map((file) => readData(file)));
          await verify(id);
          state.entries.push(...chosen.map((file, index) => ({ key: ++state.nextKey, name: file.name, type: file.type, data: data[index] })));
        });
      },
      准备() {
        return queue(async () => {
          const id = await begin(), ticket = { conversationId: id };
          if (!state.entries.length) { await verify(id); state.tickets.set(ticket, { keys: [] }); return ticket; }
          if (!api.chat || typeof api.chat.getModels !== "function") fail("SDK 缺少 chat.getModels");
          const directory = await api.chat.getModels();
          await verify(id);
          checkModel(directory);
          assertActive();
          const picked = state.entries.slice();
          if (picked.length) {
            ticket.options = { attachments: picked.map((entry) => ({ type: "image", mimeType: entry.type, data: entry.data, name: entry.name })) };
          }
          state.tickets.set(ticket, { keys: picked.map((entry) => entry.key) });
          return ticket;
        });
      },
      接收(ticket) {
        if (state.invalid) return;
        const info = ticket && state.tickets.get(ticket);
        if (!info) return; state.tickets.delete(ticket);
        const keys = new Set(info.keys);
        state.entries = state.entries.filter((entry) => !keys.has(entry.key));
      },
      同步失效() {
        state.invalid = true;
        state.entries.length = 0;
        state.tickets = new WeakMap();
        if (instances.get(api) === attachment) instances.delete(api);
      },
      销毁() {
        attachment.同步失效();
      },
    };
    instances.set(api, attachment);
    return attachment;
  }
  window.玩家图片附件 = { 创建 };
})();

/* 普通、战斗和 Gal 玩家页面共用的回复偏好与明确代言协议。 */
(function (根) {
  'use strict'
  const 代言档位 = Object.freeze(['高强度吐槽', '正常说话', '少量说话', '禁止代言'])
  /* 官方 K3 控件的原生 value 是 high/normal/low/off；持久值始终用中文档位。
     控件只在自己的 onChange 边界转一次，接口这里再兜一次，绝不把英文值写进变量。 */
  const 代言控件值 = Object.freeze({
    high: 代言档位[0], normal: 代言档位[1], low: 代言档位[2], off: 代言档位[3],
  })
  function 控件值转代言档位(value, fallback = 代言档位[3]) {
    if (代言档位.includes(value)) return value
    return 代言控件值[String(value)] ?? fallback
  }
  function 代言档位转控件值(value, fallback = 'off') {
    const 档 = 控件值转代言档位(value, null)
    return Object.keys(代言控件值).find(key => 代言控件值[key] === 档) || fallback
  }
  const 字数键 = '回复字数范围'
  const 原生字数键 = ['工作室_玩家本局回复最少字数', '工作室_玩家本局回复最多字数']
  const 旧晴窗字数键 = ['晴窗_本局回复最少字数', '晴窗_本局回复最多字数']
  const 代言键 = '玩家代言档位'
  const 代言标签 = /<\s*say\b([^>]*)>([^<]*)<\s*\/\s*say\s*>/gi
  const 玩家角色 = /(?:^|\s)who\s*=\s*(?:"__eleckoi_player__"|'__eleckoi_player__'|__eleckoi_player__)(?=\s|$)/i
  function 首个玩家代言(text) {
    for (const tag of String(text ?? '').matchAll(/<\s*say\b([^>]*)>/gi)) {
      if (玩家角色.test(tag[1])) return tag.index
    }
    return -1
  }
  function 待定代言之前(text) {
    const index = 首个玩家代言(text)
    return index < 0 ? text : text.slice(0, index)
  }
  function 过滤玩家代言(text, level) {
    if (控件值转代言档位(level, null) !== '禁止代言') return text
    return String(text ?? '').replace(代言标签, (whole, attrs) => 玩家角色.test(attrs) ? '' : whole)
  }
  function 显示玩家代言(text) {
    return String(text ?? '').replace(代言标签, (whole, attrs, body) => {
      if (!玩家角色.test(attrs)) return whole
      const name = /(?:^|\s)player-name\s*=\s*"([^"<>]{1,80})"/i.exec(attrs)?.[1] || '玩家'
      return name + '：' + body.trim()
    })
  }

  async function 取偏好绑定(api) {
    const context = await api?.context?.current()
    if (!context?.conversationId || !context.characterId) throw new Error('当前页面没有已绑定的玩家会话')
    return { conversationId: context.conversationId, characterId: context.characterId }
  }

  async function 检查偏好绑定(api, scope) {
    const current = await 取偏好绑定(api)
    if (current.conversationId !== scope.conversationId || current.characterId !== scope.characterId) {
      throw new Error('会话已切换，请重新打开设置')
    }
  }

  function 字数上下限(最少, 最多) {
    function 正字数(值) { return Number.isSafeInteger(值) && 值 > 0 ? 值 : null }
    const 下限 = 正字数(最少), 上限 = 正字数(最多)
    return 下限 === null && 上限 === null ? null : { 最少: 下限, 最多: 上限 }
  }

  function 会话偏好缓存键(conversationId) {
    return conversationId ? ('eleckoi.reply_pref.' + String(conversationId)) : ''
  }
  function 记会话偏好缓存(conversationId, patch) {
    const k = 会话偏好缓存键(conversationId)
    if (!k) return
    try {
      const 旧 = JSON.parse(根.sessionStorage?.getItem(k) || '{}') || {}
      根.sessionStorage?.setItem(k, JSON.stringify(Object.assign(旧, patch)))
    } catch {}
  }
  function 读会话偏好缓存(conversationId) {
    const k = 会话偏好缓存键(conversationId)
    if (!k) return null
    try {
      const 值 = JSON.parse(根.sessionStorage?.getItem(k) || 'null')
      return 值 && typeof 值 === 'object' ? 值 : null
    } catch { return null }
  }

  async function 读写回复偏好(api, patch = {}) {
    const scope = await 取偏好绑定(api)
    const hasRange = Object.hasOwn(patch, 字数键)
    const hasLevel = Object.hasOwn(patch, 代言键)
    if (hasRange && hasLevel) throw new Error('请分别保存回复字数与玩家代言设置')
    const 档位 = hasLevel ? 控件值转代言档位(patch[代言键], null) : undefined
    if (hasLevel && !代言档位.includes(档位)) throw new Error('请选择有效的玩家代言档位')
    let state = null
    if (typeof api.variables?.getState === 'function') {
      try { state = await api.variables.getState() } catch {}
    }
    let 本局字数键 = null
    if (typeof api.variables?.merge === 'function') {
      const 当前键 = [原生字数键, 旧晴窗字数键].find(keys => state && keys.every(key => Object.hasOwn(state, key)))
      let 声明键 = null
      if (!当前键 && typeof api.variables.getConfig === 'function' && typeof 根.引擎?.变量桥 === 'function') {
        try {
          const 声明 = 根.引擎.变量桥(await api.variables.getConfig(), state)
          声明键 = 原生字数键.every(key => 声明.名表[key]?.类型 === 'number' &&
            声明.名表[key].路.length === 1) ? 原生字数键 : null
        } catch {}
      }
      本局字数键 = 当前键 || 声明键
    }
    const 提交字数 = hasRange ? 字数上下限(patch[字数键]?.最少, patch[字数键]?.最多) : null
    if (提交字数?.最少 != null && 提交字数.最多 != null && 提交字数.最少 > 提交字数.最多)
      throw new Error('最少字数不能大于最多字数')
    if (本局字数键 === 原生字数键) {
      let 作者字数 = null, 作者档位 = null
      if (typeof api.settingLibrary?.current === 'function') {
        try {
          const library = await api.settingLibrary.current()
          const carrier = library?.entries?.find(entry => {
            if (!entry || entry.enabled !== false) return false
            const m = String(entry.content || '').match(/^<%# ([^\r\n]*?) %>/)
            if (!m) return false
            try { return JSON.parse(m[1])?.format === 'studio-reply-preferences-v1' } catch { return false }
          })
          const data = JSON.parse(carrier?.content?.match(/^<%# ([^\r\n]*?) %>/)?.[1] || '{}')
          const range = data[字数键]
          作者字数 = 字数上下限(range?.最少, range?.最多)
          作者档位 = 控件值转代言档位(data[代言键], null)
        } catch {}
      }
      await 检查偏好绑定(api, scope)
      if (hasRange || hasLevel) {
        const values = hasRange ? {
          [原生字数键[0]]: 提交字数?.最少 ?? 0,
          [原生字数键[1]]: 提交字数?.最多 ?? 0,
        } : { [代言键]: 档位 }
        state = await api.variables.merge(values)
        await 检查偏好绑定(api, scope)
        记会话偏好缓存(scope.conversationId, values)
      }
      const 本局范围 = 字数上下限(state?.[原生字数键[0]], state?.[原生字数键[1]])
      const 本局档位 = 控件值转代言档位(state?.[代言键], null)
      return {
        作者: { [字数键]: 作者字数, [代言键]: 作者档位 },
        玩家: { [字数键]: 本局范围, [代言键]: 本局档位 },
        生效: { [字数键]: 本局范围 ?? 作者字数, [代言键]: 本局档位 ?? 作者档位 ?? '禁止代言' },
        能力: { 字数: true, 代言: true },
      }
    }
    if (hasLevel && !代言档位.includes(控件值转代言档位(state?.[代言键], null))) {
      throw new Error('这张卡当前会话未接通玩家代言设置')
    }
    await 检查偏好绑定(api, scope)
    let settings = { 作者: null, 玩家: { [字数键]: null } }
    let rangeError
    try {
      const 提交 = hasLevel ? { ...patch, [代言键]: 档位 } : patch
      const response = await 根.fetch('/dsh-card-studio/reply-preferences', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...scope, ...提交 }),
      })
      settings = await response.json()
      if (!response.ok || !settings.玩家) throw new Error(settings.error || '回复字数服务不可用')
    } catch (error) {
      if ((hasRange && !本局字数键) || hasLevel) throw error
      rangeError = '当前页面无法连接回复字数服务'
      settings = { 作者: null, 玩家: { [字数键]: null } }
    }
    // 保存时只改本局偏好。本轮原生候选及历史快照由请求装配冻结。
    await 检查偏好绑定(api, scope)
    if (hasRange && 本局字数键) {
      const 字数补丁 = {
        [本局字数键[0]]: 提交字数?.最少 ?? 0,
        [本局字数键[1]]: 提交字数?.最多 ?? 0,
      }
      await api.variables.merge(字数补丁)
      await 检查偏好绑定(api, scope)
      记会话偏好缓存(scope.conversationId, 字数补丁)
    }
    if (hasLevel && 档位) 记会话偏好缓存(scope.conversationId, { [代言键]: 档位 })
    const 本局范围 = 本局字数键 ? (hasRange ? 提交字数 : 字数上下限(state?.[本局字数键[0]], state?.[本局字数键[1]])) : null
    const author = settings.作者 ?? {}
    const player = settings.玩家
    const 作者字数 = author[字数键] ?? (本局字数键 === 旧晴窗字数键 ? { 最少: 400, 最多: 650 } : null)
    const 玩家字数 = 本局范围 ?? player[字数键] ?? null
    const 本局档 = 控件值转代言档位(state?.[代言键], null)
    return {
      作者: { [字数键]: 作者字数, [代言键]: author[代言键] ?? null },
      玩家: { [字数键]: 玩家字数, [代言键]: player[代言键] ?? 本局档 ?? null },
      生效: { [字数键]: 玩家字数 ?? 作者字数,
        [代言键]: player[代言键] ?? 本局档 ?? author[代言键] ?? '禁止代言' },
      能力: { 字数: !!本局字数键 || !rangeError, 代言: !rangeError && !!settings.作者 && 代言档位.includes(本局档) },
    }
  }

  根.卡回复偏好 = Object.freeze({
    读取: api => 读写回复偏好(api),
    保存: (api, patch) => 读写回复偏好(api, patch),
    读会话缓存: 读会话偏好缓存,
    代言档位, 代言控件值, 从控件值: 控件值转代言档位, 到控件值: 代言档位转控件值,
    有玩家代言: text => 首个玩家代言(text) >= 0, 待定代言之前, 过滤玩家代言, 显示玩家代言,
  })

})(window)
