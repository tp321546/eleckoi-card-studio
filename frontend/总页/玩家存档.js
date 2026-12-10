/* ============================================================
   玩家存档.js · 非 Gal 总页/普通消息流的「当前卡+会话」存读档适配器
   ------------------------------------------------------------
   它只做三件事：
     ① 把当前会话的真实变量、消息、可恢复界面快照收成一份单文件；
     ② 读档时先校验格式/卡身份，再经宿主变量 API 写回并回读校验；
     ③ 整理历史复用 galgame前端项目/页面/存档前情.js，不另写摘要引擎。

   边界：
     · 不读写 Gal 的 `gal存档:` / `gal解锁:` / `gal已读:`；
     · 不调用 Gal index / 引擎，也不改它们的存档格式；
     · 只导出当前会话，不扫描其他工程、不读模型配置或凭据；
     · 宝可梦界面快照只带本机 IndexedDB 的 `pokemon-save/v2`，
       正式战斗事实仍以宿主变量 `战斗_态 / 队伍_档 / 盒子_档` 为准；
     · 宿主做不到的事（无 setState、无消息接口、无模型、无 IndexedDB）
       一律在返回值里写明限制，不伪造成功。
   ============================================================ */
(function (根) {
  'use strict';

  var 格式 = 'eleckoi.player.save';
  var 版本 = 1;
  var 快照库名 = 'pokemon-ui-snapshots';
  var 快照店名 = 'snapshots';
  var 前情待发前缀 = '玩家存档:待发前情:';
  var 前情读错 = '';

  function 文(v) { return v == null ? '' : String(v); }
  function 是对象(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function 深拷(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; }
  }
  function 同值(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }
  function 错误话(e) {
    if (!e) return '未知错误';
    return e && e.message ? String(e.message) : String(e);
  }

  function 本机读(键) {
    try { return 根.localStorage ? 根.localStorage.getItem(键) : null; } catch (e) { return null; }
  }
  function 本机存(键, 值) {
    try { if (!根.localStorage) return false; 根.localStorage.setItem(键, 值); return true; } catch (e) { return false; }
  }
  function 本机删(键) {
    try { if (!根.localStorage) return false; 根.localStorage.removeItem(键); return true; } catch (e) { return false; }
  }

  /* 待发前情按会话存本机；刷新后仍在，发送成功才清。 */
  function 待发键(会话id) {
    return 前情待发前缀 + encodeURIComponent(文(会话id) || '当前');
  }
  function 解待发(s) {
    if (!s) return null;
    try {
      var o = JSON.parse(s);
      if (!是对象(o) || !文(o.文)) return null;
      return o;
    } catch (e) { return null; }
  }
  /* 待发前情同时记作品标识、当前宿主角色 ID 与会话：同一个浏览器里
     换卡、换会话都不能串用。本机键仍按会话 ID 定位；作品标识只写进
     记录内容，用于读/清时确认是同作品+同会话。 */
  function 卡身份(卡) {
    if (!是对象(卡)) return null;
    var 角色id = 文(卡.角色id != null ? 卡.角色id : 卡.characterId);
    var 名 = 文(卡.名 != null ? 卡.名 : (卡.卡名 != null ? 卡.卡名 : 卡.name));
    var 作品id = 文(卡.作品id != null ? 卡.作品id : (卡.workId != null ? 卡.workId : ''));
    if (!角色id && !作品id) return null;
    return { 角色id: 角色id, 名: 名, 作品id: 作品id };
  }
  /* 卡导出时写进页面的 portable 作品标识：同一张卡跨宿主相同，同名异卡不同。
     只由导出/打包生成，前端不重算。 */
  function 读作品标识() {
    var o = 根.__ElecKoiCardIdentity;
    if (!是对象(o)) return null;
    var id = 文(o.作品id != null ? o.作品id : o.workId);
    if (!id) return null;
    return { 作品id: id, 来源: 文(o.来源 != null ? o.来源 : o.source) };
  }
  /* 同作品：优先作品标识；没有作品标识时退回当前宿主角色 ID。
     两边都必须有可核验身份；一边有作品标识、另一边没有时不能确认同卡，
     不放行，避免旧记录或换卡被跨卡投递。 */
  function 待发同作品(记录, 卡) {
    var 求 = 卡身份(卡);
    var 有 = 卡身份(记录 && 记录.卡);
    if (!求 || !有) return false;
    if (求.作品id || 有.作品id) {
      return !!求.作品id && !!有.作品id && 求.作品id === 有.作品id;
    }
    return !!求.角色id && !!有.角色id && 求.角色id === 有.角色id;
  }
  /* 同会话：只认完全相同的非空会话 ID，不再把「当前」或空值当通配。 */
  function 待发同会话(记录, 会话id) {
    var 记 = 文(记录 && 记录.会话);
    var 求 = 文(会话id);
    return !!记 && !!求 && 记 === 求;
  }
  function 待发匹配(记录, 会话id, 卡) {
    return !!(记录 && 待发同作品(记录, 卡) && 待发同会话(记录, 会话id));
  }
  function 置待发前情(会话id, 正文, 说明, 卡) {
    if (!文(正文)) return false;
    var 记 = { 文: 文(正文), 会话: 文(会话id), 说明: 文(说明), 时间: Date.now() };
    var 份 = 卡身份(卡);
    if (份) 记.卡 = 份;
    return 本机存(待发键(会话id), JSON.stringify(记));
  }
  function 取待发前情(会话id, 卡) {
    var o = 解待发(本机读(待发键(会话id)));
    return 待发匹配(o, 会话id, 卡) ? o : null;
  }
  function 清待发前情(会话id, 卡) {
    var 主 = 解待发(本机读(待发键(会话id)));
    if (!主) return 本机删(待发键(会话id));
    if (!待发匹配(主, 会话id, 卡)) return false;
    return 本机删(待发键(会话id));
  }

  /* 前情状态复用 存档前情.js 的键规则；不重复实现摘要引擎。 */
  function 前情状态键(P, 角色, 会话) {
    try { if (P && typeof P.状态键 === 'function') return P.状态键(角色, 会话); } catch (e) {}
    return 'gal前情:态:' + encodeURIComponent(文(角色 || '?')) + ':' + encodeURIComponent(文(会话 || '当前'));
  }
  function 读前情状态(P, 角色, 会话) {
    /* “没有摘要”和“读不到本机状态”必须分开：读失败不能当成没有前情。 */
    前情读错 = '';
    var s = null;
    try {
      if (!根.localStorage) { 前情读错 = '本机存储不可用'; return null; }
      s = 根.localStorage.getItem(前情状态键(P, 角色, 会话));
    } catch (e) {
      前情读错 = '前情状态读取失败：' + 错误话(e);
      return null;
    }
    if (!s) return null;
    try {
      var o = JSON.parse(s);
      if (!是对象(o)) { 前情读错 = '前情状态格式不正确'; return null; }
      return {
        版本: Number(o.版本) || (P && P.版本) || 1,
        摘要: 文(o.摘要),
        已整理条数: Math.max(0, Math.floor(Number(o.已整理条数) || 0)),
        原文: Array.isArray(o.原文) ? o.原文 : [],
        尾部: Array.isArray(o.尾部) ? o.尾部 : [],
        更新于: Number(o.更新于) || 0,
        AI: !!o.AI
      };
    } catch (e) {
      前情读错 = '前情状态解析失败：' + 错误话(e);
      return null;
    }
  }
  function 写前情状态(P, 角色, 会话, 态) {
    var 存 = {
      版本: (P && P.版本) || 1,
      摘要: 文(态 && 态.摘要),
      已整理条数: Math.max(0, Math.floor(Number(态 && 态.已整理条数) || 0)),
      原文: Array.isArray(态 && 态.原文) ? 态.原文 : [],
      尾部: Array.isArray(态 && 态.尾部) ? 态.尾部 : [],
      更新于: Number(态 && 态.更新于) || Date.now(),
      AI: !!(态 && 态.AI)
    };
    return 本机存(前情状态键(P, 角色, 会话), JSON.stringify(存));
  }
  function 规整前情条(对话) {
    if (!Array.isArray(对话)) return [];
    var 出 = [];
    for (var i = 0; i < 对话.length; i += 1) {
      var 角色 = 文(对话[i] && 对话[i].角色) === 'user' ? 'user' : 'ai';
      var 正文 = 文(对话[i] && 对话[i].文);
      if (角色 === 'user') 正文 = 剥注入前情(正文);
      if (!正文) continue;
      出.push({ 角色: 角色, 文: 正文 });
    }
    return 出;
  }
  function 拼前情兜底(结果) {
    var 段 = [];
    段.push('〔存档前情〕以下是此前剧情的存档前情，只作为续写依据，不是玩家台词，也不要复述这段说明。');
    段.push('【前情摘要】');
    if (结果 && 文(结果.摘要)) 段.push(文(结果.摘要));
    else 段.push('（AI 摘要暂不可用；以下按存档保存的消息原文回退）');
    var 尾 = (结果 && Array.isArray(结果.尾部)) ? 结果.尾部.slice(-8) : [];
    if (尾.length) {
      段.push('【最近原文】');
      for (var i = 0; i < 尾.length; i += 1) {
        段.push((尾[i] && 尾[i].角色 === 'user' ? '玩家：' : '剧情：') + 文(尾[i] && 尾[i].文));
      }
    }
    段.push('【程序状态】变量/节点等只以存档快照为准，页面已读回；不要根据前情改写程序状态。');
    return 段.join('\n');
  }

  /* 和总页同一套拍平口径：对象拆开，数组当叶子。
     存的是整棵树；校验时只比较存档里出现过的键。 */
  function 拍平(源, 点前, 粘前, 出) {
    if (!源 || typeof 源 !== 'object') return 出;
    Object.keys(源).forEach(function (k) {
      var v = 源[k];
      var 点键 = 点前 ? (点前 + '.' + k) : k;
      var 粘键 = 粘前 ? (粘前 + k) : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) 拍平(v, 点键, 粘键, 出);
      else {
        if (!(点键 in 出)) 出[点键] = v;
        if (!(粘键 in 出)) 出[粘键] = v;
      }
      if (!点前 && !(k in 出)) 出[k] = v;
    });
    return 出;
  }

  function 取消息列表(结果) {
    if (Array.isArray(结果)) return 结果;
    if (结果 && Array.isArray(结果.items)) return 结果.items;
    if (结果 && Array.isArray(结果.messages)) return 结果.messages;
    return null;
  }

  function 取消息文本(m) {
    if (!m || typeof m !== 'object') return '';
    if (typeof m.content === 'string') return m.content;
    if (typeof m.text === 'string') return m.text;
    if (typeof m.message === 'string') return m.message;
    if (typeof m.正文 === 'string') return m.正文;
    if (m.content && typeof m.content === 'object') {
      if (typeof m.content.text === 'string') return m.content.text;
      if (typeof m.content.content === 'string') return m.content.content;
    }
    if (Array.isArray(m.parts)) {
      var 文们 = '';
      for (var i = 0; i < m.parts.length; i += 1) {
        var p = m.parts[i];
        if (typeof p === 'string') 文们 += p;
        else if (p && typeof p.text === 'string') 文们 += p.text;
      }
      return 文们;
    }
    return '';
  }

  function 规整角色(m) {
    var r = m && (m.role || m.author || m.sender || m.角色 || m.from);
    if (r && typeof r === 'object') r = r.role;
    r = 文(r).toLowerCase();
    if (r === 'user' || r === 'human' || r === '用户') return 'user';
    if (r === 'assistant' || r === 'ai' || r === '助手' || r === 'bot' || r === 'model') return 'assistant';
    if (m && m.isUser === true) return 'user';
    if (m && m.isUser === false) return 'assistant';
    return r || 'assistant';
  }

  /* 读档后下一次续演会把〔存档前情〕整段拼在玩家正文前；宿主消息因此也
     带上了这段程序注入文本。再次「整理历史」或导出时，它不能再当玩家
     台词计入，否则每读一次档就多叠一层摘要。这里只剥本程序生成、且头尾
     都完整的注入块；同一条消息后面的真实玩家正文原样保留，头/尾不齐的
     普通文本一律不动。 */
  var 前情注入头 = '〔存档前情〕以下是此前剧情的存档前情，只作为续写依据，不是玩家台词，也不要复述这段说明。';
  var 前情注入脚 = '【程序状态】变量/节点等只以存档快照为准，页面已读回；不要根据前情改写程序状态。';
  function 剥注入前情(源) {
    var s = 文(源);
    for (var 次 = 0; 次 < 20; 次 += 1) {
      if (s.slice(0, 前情注入头.length) !== 前情注入头) break;
      var 脚 = s.indexOf(前情注入脚, 前情注入头.length);
      if (脚 < 0) break;
      s = s.slice(脚 + 前情注入脚.length);
      s = s.replace(/^(?:\r?\n){1,2}/, '');
    }
    return s;
  }

  function 规整消息(m) {
    if (!m || typeof m !== 'object') return null;
    var 角色 = 规整角色(m);
    var 文2 = 取消息文本(m);
    if (角色 === 'user') 文2 = 剥注入前情(文2);
    if (!文2) return null;
    return {
      id: 文(m.id != null ? m.id : (m.messageId != null ? m.messageId : m.message_id)),
      角色: 角色,
      文: 文2,
      状态: 文(m.status)
    };
  }

  function 去重消息(列表) {
    var 出 = [], 见 = Object.create(null);
    for (var i = 0; i < 列表.length; i += 1) {
      var m = 列表[i];
      if (!m || typeof m !== 'object') continue;
      var 键 = 文(m.id != null ? m.id : (m.messageId != null ? m.messageId : m.message_id));
      if (!键 && m.sequence != null) 键 = 'sequence:' + 文(m.sequence);
      if (键) {
        if (见[键]) continue;
        见[键] = true;
      }
      出.push(m);
    }
    var 有序列 = 出.length > 0;
    for (var j = 0; j < 出.length; j += 1) {
      if (!(出[j].sequence != null && isFinite(Number(出[j].sequence)))) { 有序列 = false; break; }
    }
    if (有序列) 出.sort(function (a, b) { return Number(a.sequence) - Number(b.sequence); });
    return 出;
  }

  function 规整消息列表(列表) {
    return 去重消息(列表).map(规整消息).filter(Boolean);
  }

  function 打开本机库() {
    return new Promise(function (resolve, reject) {
      var 库 = 根.indexedDB;
      if (!库) { reject(new Error('当前环境不能使用本机快照存储')); return; }
      var 请求;
      try { 请求 = 库.open(快照库名, 1); }
      catch (e) { reject(e); return; }
      var 完成 = false;
      function 失败(e) {
        if (完成) return;
        完成 = true;
        try { if (请求.result) 请求.result.close(); } catch (e2) {}
        reject(e || new Error('本机快照存储失败'));
      }
      请求.onblocked = function () { 失败(new Error('快照存储被其他页面占用，请关闭其他页面后重试')); };
      请求.onerror = function () { 失败(请求.error); };
      请求.onupgradeneeded = function () {
        try {
          if (!请求.result.objectStoreNames.contains(快照店名)) 请求.result.createObjectStore(快照店名);
        } catch (e) { 失败(e); }
      };
      请求.onsuccess = function () {
        if (完成) { try { 请求.result.close(); } catch (e) {} return; }
        完成 = true;
        resolve(请求.result);
      };
    });
  }

  function 快照操作(类型, 键, 值) {
    return 打开本机库().then(function (库) {
      return new Promise(function (resolve, reject) {
        var 事务, 请求, 结果;
        try {
          事务 = 库.transaction(快照店名, 类型 === 'get' ? 'readonly' : 'readwrite');
        } catch (e) { try { 库.close(); } catch (e2) {} reject(e); return; }
        var 终 = false;
        function 失败(e) {
          if (终) return;
          终 = true;
          try { 库.close(); } catch (e2) {}
          reject(e || new Error('本机快照事务失败'));
        }
        事务.onabort = function () { 失败(事务.error); };
        事务.onerror = function () { 失败(事务.error); };
        事务.oncomplete = function () {
          if (终) return;
          终 = true;
          结果 = 请求 && 请求.result;
          try { 库.close(); } catch (e) {}
          resolve(结果);
        };
        try {
          var 店 = 事务.objectStore(快照店名);
          请求 = 类型 === 'get' ? 店.get(键) : (类型 === 'delete' ? 店.delete(键) : 店.put(值, 键));
        } catch (e) { 失败(e); return; }
      });
    });
  }

  function 创建(选项) {
    var o = 选项 || {};
    var api = o.api || o.接口 || null;
    if (!api || !api.variables || typeof api.variables.getState !== 'function') {
      throw new Error('玩家存档适配器需要宿主 api.variables.getState()');
    }
    var 缓存身份 = null;

    async function 取身份(刷新) {
      if (缓存身份 && !刷新) return 缓存身份;
      var 上下 = null, 会话 = null;
      try {
        if (api.context && typeof api.context.current === 'function') {
          上下 = await api.context.current();
        }
      } catch (e) { 上下 = null; }
      try {
        if (api.chat && typeof api.chat.current === 'function') {
          会话 = await api.chat.current();
        }
      } catch (e) { 会话 = null; }
      var id = 文((上下 && 上下.conversationId) || (会话 && 会话.id));
      var 角色id = 文((上下 && 上下.characterId) || (会话 && 会话.characterId));
      var 卡名 = 文((上下 && 上下.characterName) || (会话 && (会话.characterName || 会话.title)) ||
        (根.document && 根.document.title) || '');
      var 会话标题 = 文((上下 && 上下.conversationTitle) || (会话 && 会话.title));
      var 作品 = 读作品标识();
      缓存身份 = {
        角色id: 角色id, 卡名: 卡名, 会话id: id, 会话标题: 会话标题,
        作品id: 作品 ? 作品.作品id : '', 作品来源: 作品 ? 作品.来源 : ''
      };
      return 缓存身份;
    }

    async function 读消息() {
      var 消息 = api.messages;
      if (!消息) throw new Error('宿主没有消息接口，不能导出会话');
      function 取列表(页) {
        var 列 = 取消息列表(页);
        if (!列) throw new Error('宿主返回的消息列表格式不正确');
        return 列;
      }
      if (typeof 消息.getPage === 'function') {
        var 重试 = 0;
        for (;;) {
          var 页;
          try { 页 = await 消息.getPage(); }
          catch (e) { throw new Error('读取消息第一页失败：' + 错误话(e)); }
          var 列表 = 取列表(页).slice();
          var 游标 = 页 && 页.beforeSequence;
          var 更多 = !!(页 && 页.hasMore);
          if (更多 && 游标 == null) {
            throw new Error('宿主提示还有更早消息，但没有 beforeSequence，不能取全历史');
          }
          var 圈 = 0, 游标失效 = false;
          while (更多 && 游标 != null) {
            圈 += 1;
            if (圈 > 200) {
              throw new Error('消息分页超过 200 页仍未结束（已取 ' + 列表.length + ' 条），不按完整存档导出');
            }
            if (typeof 消息.pageOlder !== 'function') {
              throw new Error('宿主提示还有更早消息，但没有 pageOlder()，不能取全历史');
            }
            var 新页;
            try { 新页 = await 消息.pageOlder(游标); }
            catch (e) {
              var 说明 = 错误话(e).toUpperCase();
              if (重试 < 1 && (说明.indexOf('STALE') >= 0 || 说明.indexOf('游标') >= 0)) {
                游标失效 = true;
                break;
              }
              throw new Error('读取更早消息失败（已取 ' + 列表.length + ' 条）：' + 错误话(e));
            }
            var 新列 = 取列表(新页);
            var 新游标 = 新页 && 新页.beforeSequence;
            var 新更多 = !!(新页 && 新页.hasMore);
            var 前进 = 新游标 != null && 文(新游标) !== 文(游标);
            if (!前进 && 新更多) {
              throw new Error('消息分页游标未前进（已取 ' + 列表.length + ' 条），不按完整存档导出');
            }
            列表 = 新列.concat(列表);
            if (!前进) { 更多 = false; break; }
            游标 = 新游标;
            更多 = 新更多;
          }
          if (游标失效) { 重试 += 1; continue; }
          return 规整消息列表(列表);
        }
      }
      var 结果 = null, 最后错 = null;
      if (typeof 消息.list === 'function') {
        try { 结果 = await 消息.list(); } catch (e) { 最后错 = e; }
      }
      if (!结果 && typeof 消息.current === 'function') {
        try { var 一 = await 消息.current(); 结果 = 一 ? [一] : []; } catch (e) { 最后错 = e; }
      }
      if (!结果) {
        if (最后错) throw new Error('读取消息失败：' + 错误话(最后错));
        throw new Error('宿主没有可用的消息列表接口，不能导出会话');
      }
      return 规整消息列表(取列表(结果));
    }

    /* 战斗页现有快照键是 `pk-ui:<CARDINFO.id || 'card'>:<对话号>`；
       总页注入的 CARDINFO 没有 id，所以真实键通常是 `pk-ui:card:<会话id>`。
       这里同时准备角色维度键，读档时两种都写，保证战斗页点「恢复本机界面」能找到。 */
    function 快照键们(身份) {
      var 会话 = 文((身份 && 身份.会话id) || 'conversation');
      var 角色 = 文((身份 && 身份.角色id) || 'card');
      var 列 = ['pk-ui:card:' + 会话, 'pk-ui:' + 角色 + ':' + 会话];
      var 出 = [];
      for (var i = 0; i < 列.length; i += 1) {
        if (列[i] && 出.indexOf(列[i]) < 0) 出.push(列[i]);
      }
      return 出;
    }

    /* 宝可梦界面快照的私有 UI 状态仍归战斗页自己维护。这里不搬它的
       `页`/队伍/面板等字段，只向它要「当前界面」的一次快照；拿不到才
       退回本机 IndexedDB 里上一次手动保存的快照。非宝可梦模式由战斗页
       自己判为不适用，不把私有 UI 或其它模式的变量带进存档。 */
    async function 抓当前界面() {
      try {
        var 战 = 根.__战斗页;
        if (!战 || typeof 战.抓取宝可梦界面快照 !== 'function') return null;
        var 结 = await 战.抓取宝可梦界面快照();
        return 结 && typeof 结 === 'object' ? 结 : null;
      } catch (e) {
        return { 好: false, 适用: true, 因: 错误话(e) };
      }
    }

    async function 读界面(身份) {
      var 出 = { 限制: [] };
      var 抓 = await 抓当前界面();
      if (抓 && 抓.好 && 抓.快照 && 抓.快照.协议 === 'pokemon-save/v2' && Number(抓.快照.版本) === 2) {
        出.宝可梦快照 = 抓.快照;
        出.键 = 文(抓.键);
        出.来源 = '当前界面';
        return 出;
      }
      if (抓 && 抓.适用 && !抓.好 && 抓.因) {
        出.限制.push('当前宝可梦界面快照抓取失败：' + 文(抓.因));
      }
      if (!根.indexedDB) {
        出.限制.push('本机 IndexedDB 不可用：宝可梦界面快照不会随档导出');
        return 出;
      }
      if (!身份.角色id && !身份.会话id) {
        出.限制.push('当前会话没有角色 ID / 会话 ID：宝可梦界面快照无法定位，未导出');
        return 出;
      }
      var 键们 = 快照键们(身份);
      for (var i = 0; i < 键们.length; i += 1) {
        try {
          var 快 = await 快照操作('get', 键们[i]);
          if (快 && 快.协议 === 'pokemon-save/v2' && Number(快.版本) === 2) {
            出.宝可梦快照 = 快;
            出.键 = 键们[i];
            出.来源 = '本机已存';
            return 出;
          }
          if (快) 出.限制.push('本机宝可梦界面快照协议不是 pokemon-save/v2，未导出');
        } catch (e) {
          出.限制.push('宝可梦界面快照读取失败：' + 错误话(e));
        }
      }
      return 出;
    }

    async function 写界面(包, 身份) {
      var 快 = 包 && 包.界面 && 包.界面.宝可梦快照;
      if (!快) return { 好: false, 跳过: '存档里没有可恢复的界面快照' };
      if (!根.indexedDB) return { 好: false, 因: '本机 IndexedDB 不可用，界面快照未写入' };
      if (快.协议 !== 'pokemon-save/v2' || Number(快.版本) !== 2) {
        return { 好: false, 因: '界面快照协议或版本不兼容' };
      }
      if (!身份.角色id && !身份.会话id) {
        return { 好: false, 因: '当前会话没有角色 ID / 会话 ID，无法写入界面快照' };
      }
      var 写 = 深拷(快) || {};
      写.卡ID = 文(身份.角色id) || 写.卡ID;
      写.会话ID = 文(身份.会话id) || 写.会话ID;
      var 键们 = 快照键们(身份), 已写 = [];
      try {
        for (var i = 0; i < 键们.length; i += 1) {
          await 快照操作('put', 键们[i], 写);
          已写.push(键们[i]);
        }
        return {
          好: true,
          键: 已写[0] || '',
          键们: 已写,
          提示: '宝可梦界面已写入本机；正式战斗仍以变量为准，需在战斗页点「恢复本机界面」应用'
        };
      } catch (e) {
        return { 好: false, 因: '界面快照写入失败：' + 错误话(e), 键们: 已写 };
      }
    }

    /* 卡身份分两层：
       · 便携作品标识（作品id）—— 同一张卡跨宿主相同，优先用它；
       · 当前宿主角色 ID —— 只在本机同一卡实例内有效。
       两边都有作品id时只认作品id；不能因为角色 ID 不同就拒绝同一张卡，
       也不能在没有作品id时仅凭卡名放行。 */
    function 校验卡(存档卡, 身份) {
      if (!是对象(存档卡)) return { 好: false, 因: '存档缺少卡身份，不能确认属于当前卡' };
      var 存档作品 = 文(存档卡.作品id);
      var 当前作品 = 文(身份.作品id);
      if (存档作品 && 当前作品) {
        if (存档作品 !== 当前作品) {
          return { 好: false, 因: '这个存档属于另一张卡（作品标识不一致）' };
        }
        return { 好: true };
      }
      var 存档角色 = 文(存档卡.角色id);
      var 当前角色 = 文(身份.角色id);
      if (存档角色 && 当前角色) {
        if (存档角色 !== 当前角色) {
          return { 好: false, 因: '这个存档属于另一张卡（角色 ID 不一致）' };
        }
        return { 好: true };
      }
      /* 作品标识或角色 ID 缺一边时不能升级成“按名字放行”。 */
      return { 好: false, 因: '存档与当前卡缺少可核验的作品或角色身份，不能确认属于同一张卡' };
    }

    async function 存档(参数) {
      var 身份 = await 取身份(true);
      if (!身份.会话id) throw new Error('当前会话缺少 ID，不能安全导出');
      var 变量 = await api.variables.getState();
      if (!是对象(变量)) throw new Error('宿主变量不是对象，不能导出');
      var 消息 = await 读消息();
      var 界面 = await 读界面(身份);
      var 限制 = ((界面 && 界面.限制) || []).slice();
      var P = 根.存档前情;
      var 前情角色 = 文(身份.角色id || 身份.卡名 || '玩家');
      var 前情会话 = 文(身份.会话id || '当前');
      var 前情态 = 读前情状态(P, 前情角色, 前情会话);
      var 前情读错话 = 前情读错; 前情读错 = '';
      var 有前情 = !!(前情态 && (前情态.摘要 || 前情态.尾部.length || 前情态.原文.length));
      var 存档卡 = { 名: 身份.卡名, 角色id: 身份.角色id };
      if (身份.作品id) {
        存档卡.作品id = 身份.作品id;
        存档卡.作品来源 = 身份.作品来源;
      }
      var 包 = {
        格式: 格式,
        格式版本: 版本,
        导出时间: Date.now(),
        卡: 存档卡,
        会话: { id: 身份.会话id, 标题: 身份.会话标题 },
        变量: 深拷(变量) || {},
        对话: 消息,
        摘要: {
          消息数: 消息.length,
          变量键数: Object.keys(变量).length,
          含宝可梦界面快照: !!(界面 && 界面.宝可梦快照),
          含前情: 有前情,
          含前情摘要: !!(前情态 && 前情态.摘要),
          含前情原文: !!(前情态 && ((前情态.尾部 || []).length || (前情态.原文 || []).length)),
          前情状态: 前情读错话 ? '读取失败' : (有前情 ? (前情态.摘要 ? (前情态.AI ? 'AI摘要' : '摘要非AI') : '原文回退') : '无'),
          前情读取失败: !!前情读错话
        }
      };
      if (有前情) 包.前情 = 前情态;
      else if (前情读错话) 限制.push(前情读错话 + '；本次存档未带本机前情，不代表当前会话没有摘要');
      else 限制.push('当前会话还没有已整理的存档前情；存档只含变量与消息原文，读档会按消息原文回退');
      if (界面 && 界面.宝可梦快照) 包.界面 = { 宝可梦快照: 界面.宝可梦快照 };
      return { 包: 包, 限制: 限制 };
    }

    function 文件名(身份, 后缀) {
      var 名 = 文((身份 && 身份.卡名) || '玩家存档').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || '玩家存档';
      var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
      return 名 + '-' + 文(后缀 || '存档') + '-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
        '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
    }

    function 下载文本(名, 文本, 类型) {
      try {
        var b = new Blob([文本], { type: 类型 || 'application/json;charset=utf-8' });
        var u = URL.createObjectURL(b), a = 根.document.createElement('a');
        a.href = u;
        a.download = 名;
        根.document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 0);
        return true;
      } catch (e) { return false; }
    }

    async function 导出文件() {
      var 存 = await 存档();
      var 身份 = await 取身份();
      var 名 = 文件名(身份, '存档');
      var 文本 = JSON.stringify(存.包, null, 2);
      var 好 = 下载文本(名, 文本, 'application/json;charset=utf-8');
      return {
        好: 好,
        文件名: 名,
        包: 存.包,
        限制: 好 ? 存.限制 : 存.限制.concat(['浏览器拦下了下载，未写出文件'])
      };
    }

    function 解析(输入) {
      var 文本 = typeof 输入 === 'string' ? 输入 : (输入 && typeof 输入.文本 === 'string' ? 输入.文本 : '');
      var o = null;
      try { o = JSON.parse(String(文本 == null ? '' : 文本).replace(/^\uFEFF/, '')); }
      catch (e) { return { 好: false, 因: '不是合法 JSON 文件' }; }
      if (!是对象(o)) return { 好: false, 因: '文件里不是存档对象' };
      if (文(o.格式) !== 格式) return { 好: false, 因: '不是本工具的非 Gal 玩家存档' };
      if (Number(o.格式版本) > 版本) return { 好: false, 因: '存档格式版本比当前页面新（' + o.格式版本 + '）' };
      if (!是对象(o.变量)) return { 好: false, 因: '存档缺少变量快照' };
      if (!是对象(o.卡)) return { 好: false, 因: '存档缺少卡身份' };
      return { 好: true, 包: o };
    }

    async function 应用(输入, 参数) {
      var p = typeof 输入 === 'string' || (输入 && typeof 输入.文本 === 'string') ? 解析(输入) : { 好: true, 包: 输入 };
      if (!p.好) return { 好: false, 原因: p.因 };
      var 包 = p.包;
      var 选项 = 参数 || {};
      var 身份 = await 取身份(true);
      var 卡 = 校验卡(包.卡, 身份);
      if (!卡.好) return { 好: false, 原因: 卡.因 };
      var 宝可梦会话 = 文(选项.宝可梦开局会话);
      if (宝可梦会话 && 宝可梦会话 !== 身份.会话id) return { 好: false, 原因: '当前会话已切换' };
      var 变量 = 深拷(包.变量);
      if (!是对象(变量)) return { 好: false, 原因: '存档变量不是对象' };
      if (宝可梦会话 && typeof 选项.准备宝可梦开场 === 'function') {
        var 原会话 = 文(包.会话 && 包.会话.id);
        var 配置 = 根.宝可梦开局配置?.校验已存(拍平(变量, '', '', {}), 原会话);
        if (配置?.好 && 配置.配置.开场ID) {
          await 选项.准备宝可梦开场(配置.配置.开场ID);
          if (变量.宝可梦_开局配置会话 === 原会话) 变量.宝可梦_开局配置会话 = 宝可梦会话;
          else if (变量.宝可梦?.开局配置会话 === 原会话) 变量.宝可梦.开局配置会话 = 宝可梦会话;
        }
        if ((await 取身份(true)).会话id !== 宝可梦会话) return { 好: false, 原因: '当前会话已切换' };
      }
      if (typeof o.宿主?.跑团读档 === 'function') {
        return o.宿主.跑团读档(身份.会话id, 变量, 读消息, function () {
          return 写入存档(包, 选项, 身份, 变量);
        });
      }
      return 写入存档(包, 选项, 身份, 变量);
    }

    async function 写入存档(包, 选项, 身份, 变量) {
      var 当前;
      try { 当前 = await api.variables.getState(); }
      catch (e) { return { 好: false, 原因: '读取当前变量失败：' + 错误话(e) }; }
      if (typeof 当前?.玩家角色说明 === 'string' && !Object.hasOwn(变量, '玩家角色说明'))
        变量.玩家角色说明 = '';
      if (typeof 当前?.玩家角色说明已确认 === 'string' && !Object.hasOwn(变量, '玩家角色说明已确认'))
        变量.玩家角色说明已确认 = '';
      var 前备 = 深拷(当前);
      var 会话未变 = async function () {
        return (await 取身份(true)).会话id === 身份.会话id;
      };
      if (!await 会话未变()) return { 好: false, 原因: '当前会话已切换' };
      var 用替换 = 选项.替换 !== false && typeof api.variables.setState === 'function';
      var 方式 = 用替换 ? 'setState' : 'merge';
      try {
        if (用替换) await api.variables.setState(变量);
        else if (typeof api.variables.merge === 'function') await api.variables.merge(变量);
        else throw new Error('宿主既没有 setState 也没有 merge');
      } catch (e) {
        var 变量回退 = '未执行';
        try {
          if (是对象(前备) && await 会话未变()) {
            if (typeof api.variables.setState === 'function') await api.variables.setState(前备);
            else if (typeof api.variables.merge === 'function') await api.variables.merge(前备);
            变量回退 = '已回滚';
          } else {
            变量回退 = '会话已切换，未回滚';
          }
        } catch (e2) { 变量回退 = '回滚失败'; }
        return {
          好: false, 原因: '写回变量失败：' + 错误话(e), 方式: 方式,
          变量写入失败: true, 变量校验失败: false, 变量回退: 变量回退
        };
      }

      var 回;
      try { 回 = await api.variables.getState(); }
      catch (e) { 回 = null; }
      if (!await 会话未变()) return { 好: false, 原因: '当前会话已切换' };
      var 缺失 = [], 不符 = [];
      if (是对象(回)) {
        var 期望 = 拍平(变量, '', '', {});
        var 实际 = 拍平(回, '', '', {});
        Object.keys(期望).forEach(function (k) {
          if (!(k in 实际)) 缺失.push(k);
          else if (!同值(实际[k], 期望[k])) 不符.push(k);
        });
      } else {
        缺失.push('（读回变量失败）');
      }
      var 好 = !缺失.length && !不符.length;

      if (!好 && 选项.回滚 !== false) {
        try {
          if (是对象(前备) && await 会话未变()) {
            if (typeof api.variables.setState === 'function') await api.variables.setState(前备);
            else if (typeof api.variables.merge === 'function') await api.variables.merge(前备);
          }
        } catch (e) {}
      }

      /* 变量校验失败：严禁继续写界面或前情。 */
      if (!好) {
        return {
          好: false,
          方式: 方式,
          已写: 0,
          校验: { 缺失: 缺失, 不符: 不符 },
          变量写入失败: false,
          变量校验失败: true,
          界面: { 好: false, 跳过: '变量校验失败，未写界面快照与前情' },
          限制: ['变量回读与存档不一致；已尝试回滚到读档前现场，未写界面快照与前情'],
          前情: { 待发: false, 原因: '变量校验失败，未准备前情', 待发原因: '变量校验失败，未准备前情' },
          原会话: 文(包.会话 && 包.会话.id),
          当前会话: 文(身份.会话id)
        };
      }

      var 界面 = await 写界面(包, 身份);
      var 限制 = [];
      var P = 根.存档前情;
      var 前情角色 = 文(身份.角色id || 身份.卡名 || '玩家');
      var 前情会话 = 文(身份.会话id || '当前');
      var 前情源 = 是对象(包.前情) ? 包.前情 : null;
      var 前情记, 前情说明, 已整理 = 0, 前情状态保存 = null;
      if (前情源) {
        var 原摘要 = 文(前情源.摘要);
        var 原尾部 = 规整前情条(前情源.尾部);
        var 原原文 = 规整前情条(前情源.原文);
        已整理 = Math.max(0, Math.floor(Number(前情源.已整理条数) || 0));
        前情记 = { 摘要: 原摘要, 尾部: 原尾部, 来源: '文件', AI: !!前情源.AI };
        if (原摘要) {
          前情说明 = '已优先采用文件中的前情：摘要 ' + 原摘要.length + ' 字，覆盖到第 ' + 已整理 +
            ' 条，尾部 ' + 原尾部.length + ' 条';
        } else {
          前情说明 = '文件前情没有 AI 摘要，已按文件尾部 ' + 原尾部.length +
            ' 条原文回退，未重新调用 AI 整理';
        }
        /* 写入当前会话前情状态；已整理条数归零，避免空会话把文件摘要当超长历史清掉。 */
        前情状态保存 = 写前情状态(P, 前情角色, 前情会话, {
          摘要: 原摘要, 已整理条数: 0, 原文: 原原文, 尾部: 原尾部,
          AI: !!前情源.AI, 更新于: Date.now()
        });
        if (!前情状态保存) 限制.push('文件前情未能写入本机摘要状态；本次待发仍可使用，但下次整理历史看不到这份摘要');
      } else {
        var 旧尾 = 规整前情条(包.对话).slice(-16);
        前情记 = { 摘要: '', 尾部: 旧尾, 来源: '消息', AI: false };
        前情说明 = '存档没有前情摘要，已按保存的消息原文回退（尾部 ' + 旧尾.length + ' 条），未重新调用 AI 整理';
      }
      var 待发文 = '';
      try {
        if (P && typeof P.拼起始文本 === 'function') 待发文 = 文(P.拼起始文本(前情记, 包));
      } catch (e) { 待发文 = ''; }
      if (!待发文) 待发文 = 拼前情兜底(前情记);
      var 待发 = 置待发前情(身份.会话id, 待发文, 前情说明, {
        角色id: 身份.角色id, 名: 身份.卡名, 作品id: 身份.作品id
      });
      if (!待发) 限制.push('前情待发写不进本机存储；刷新后不会自动带回，需重新读档');

      限制.push('宿主发送接口只发送玩家消息；前情会在下一次真实续演时作为玩家内容发出，原生记录可见，不冒充系统消息');
      限制.push('对话历史不会写回宿主；读档恢复变量、可恢复界面快照与文件前情');
      限制.push(前情说明);
      if (!用替换) {
        限制.push('宿主没有 setState，读档采用合并；存档里没有的旧键不会被删除');
      }
      if (文(包.会话 && 包.会话.id) && 文(包.会话.id) !== 文(身份.会话id)) {
        限制.push('存档原会话与当前会话不同；前情已带入当前会话，只在下次续演发送一次');
      }
      if (界面 && !界面.好 && !界面.跳过) 限制.push(界面.因 || '本机界面未恢复');
      if (界面 && 界面.提示) 限制.push(界面.提示);
      if (typeof o.宿主?.读档后刷新 === 'function') {
        try {
          await o.宿主.读档后刷新(身份.会话id);
        } catch (e) {
          限制.push('正式变量已恢复；页面同步失败，请重新打开当前会话：' + 错误话(e));
        }
      }

      return {
        好: true,
        方式: 方式,
        已写: 是对象(回) ? Object.keys(拍平(变量, '', '', {})).length : 0,
        校验: { 缺失: 缺失, 不符: 不符 },
        变量写入失败: false,
        变量校验失败: false,
        界面: 界面,
        限制: 限制,
        前情: {
          来源: 前情记.来源,
          AI: !!前情记.AI,
          摘要字数: 文(前情记.摘要).length,
          尾部条数: (前情记.尾部 || []).length,
          已整理条数: 已整理,
          待发: !!待发,
          待发原因: 待发 ? '' : '前情待发写不进本机存储；刷新后不会自动带回，需重新读档',
          状态保存: 前情源 ? !!前情状态保存 : null,
          摘要状态: 前情记.摘要 ? '文件摘要' : '原文回退',
          原文回退: !前情记.摘要
        },
        原会话: 文(包.会话 && 包.会话.id),
        当前会话: 文(身份.会话id)
      };
    }

    async function 整理历史(参数) {
      var 选项 = 参数 || {};
      if (!根.存档前情 || typeof 根.存档前情.整理 !== 'function') {
        return {
          好: false, 原因: '页面没有加载 存档前情.js，不能整理历史',
          生成状态: '整理失败', 生成成功: false, 生成失败: true, 失败类: '适配器未加载',
          回退状态: '原文回退', 摘要状态: '原文回退', 原文回退: true,
          保存状态: '未保存', 保存成功: false, 保存原因: '未执行'
        };
      }
      var 身份 = await 取身份(true);
      var 消息 = Array.isArray(选项.条们) ? 选项.条们 : await 读消息();
      var 条们 = 消息.map(function (m) {
        var 角 = 规整角色(m);
        var 正文 = 文(m && (m.文 != null ? m.文 : 取消息文本(m)));
        if (角 === 'user') 正文 = 剥注入前情(正文);
        return { 角色: 角 === 'user' ? 'user' : 'ai', 文: 正文 };
      }).filter(function (m) { return m.文; });
      var 角色 = 文(选项.角色 || 身份.角色id || 身份.卡名 || '玩家');
      var 会话 = 文(选项.会话 || 身份.会话id || '当前');
      try {
        var 结 = await 根.存档前情.整理(角色, 会话, {
          条们: 条们,
          来源: 选项.来源 || '消息',
          尾部条数: 选项.尾部条数,
          最小批: 选项.最小批,
          摘要字数: 选项.摘要字数
        });
        return {
          好: !!(结 && (结.摘要 || 结.原因)),
          摘要: 文(结 && 结.摘要),
          原因: 文(结 && 结.原因),
          来源: 文(结 && 结.来源),
          条数: 条们.length,
          尾部: (结 && 结.尾部) || [],
          模型: !!(结 && 结.模型),
          AI: !!(结 && 结.AI),
          /* 生成、保存、回退必须分开回传：摘要非空只代表“有可用文本”，
             既不代表本次生成成功，也不代表已写进本机存储。 */
          生成状态: 文(结 && 结.生成状态),
          生成成功: !!(结 && 结.生成成功),
          生成失败: !!(结 && 结.生成失败),
          失败类: 文(结 && 结.失败类),
          回退状态: 文(结 && 结.回退状态),
          摘要状态: 文(结 && 结.摘要状态),
          原文回退: !!(结 && 结.原文回退),
          保存状态: 文(结 && 结.保存状态),
          保存成功: !!(结 && 结.保存成功),
          保存原因: 文(结 && 结.保存原因)
        };
      } catch (e) {
        return {
          好: false, 原因: '整理历史失败：' + 错误话(e), 条数: 条们.length,
          生成状态: '整理失败', 生成成功: false, 生成失败: true, 失败类: '整理异常',
          保存状态: '未保存', 保存成功: false, 保存原因: ''
        };
      }
    }

    function 能力() {
      return {
        变量读: typeof api.variables.getState === 'function',
        变量写: typeof api.variables.setState === 'function'
          ? 'setState'
          : (typeof api.variables.merge === 'function' ? 'merge' : ''),
        消息读: !!(api.messages && (api.messages.getPage || api.messages.list || api.messages.current)),
        前情: !!(根.存档前情 && typeof 根.存档前情.整理 === 'function'),
        界面快照: !!根.indexedDB || !!(根.__战斗页 && typeof 根.__战斗页.抓取宝可梦界面快照 === 'function')
      };
    }

    return {
      格式: 格式,
      版本: 版本,
      能力: 能力,
      取身份: 取身份,
      存档: 存档,
      导出文件: 导出文件,
      解析: 解析,
      应用: 应用,
      整理历史: 整理历史,
      下载文本: 下载文本
    };
  }

  var 已有 = 根.玩家存档;
  var 导出 = 是对象(已有) ? 已有 : {};
  导出.格式 = 格式;
  导出.版本 = 版本;
  导出.创建 = 创建;
  导出.待发键 = 待发键;
  导出.置待发前情 = 置待发前情;
  导出.取待发前情 = 取待发前情;
  导出.清待发前情 = 清待发前情;
  导出.剥注入前情 = 剥注入前情;
  根.玩家存档 = 导出;
})(typeof window !== 'undefined' ? window : globalThis);
