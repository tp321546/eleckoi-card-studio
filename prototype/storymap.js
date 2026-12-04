/* ============================================================
   storymap.js · 思维导图（事件图）
   ------------------------------------------------------------
   用户要的东西（见 规划/20-思维导图与事件锁定.md）：

     「整体是一个从左往右的横向的，就像很多 galgame 里面的事件图一样，
      而且还要有事件锁定功能，通过鼠标点击，能锁定任何事件，但点一下，
      会自动锁定这件事前面一系列相关连的事件，不过可以在前面再点一下相应的
      取消锁定，也不会打乱后面和前面其他的锁定。目的是为了锁定后，
      让 ai 对其他没锁定的进行随机修改 / 重新生成，根据已有的各种词条，
      特别是事件词条，能让 ai 自主生成分支导图，能反复随机。」

   和 prototype/graph.js 的区别（那个是旧的，不用了）：
     graph.js  画「设定条目谁引用谁」—— 同心圆 + 星标，回答「谁是枢纽」
     storymap  画「剧情怎么往下走」—— 横向分层 + 判断类型上色，回答「下一幕走哪」

   锁定规则（核心）：
     点一个节点 → 锁它 + **自动把它所有上游（传递闭包）一起锁上**
     点已锁的   → 只解锁它自己，别的锁一个都不动
     锁定状态每个节点各记一位（存进 vault/storymap.json），不是推导出来的
     —— 不然「解锁中间一个、两头还锁着」这种状态存不下来
   ============================================================ */

var STORY = {
  图: null,
  载入中: false,
  有没有: false,
  坏: '',
  选中: '',
  锁: {},
  拖动: null,
  平移: null,
  视图: { k: 1, x: 0, y: 0 },
  提示: '',
  引用: '',   /* 随机重生拼出来的提示词，显示在右栏 */
  存中: false,
  存点: null
};

/* 判断类型 → 颜色（9 种，和编译产物里的表一一对应） */
var STORY_TYPE_COLOR = {
  '无条件': '#7f8ea3',
  '数值比较': '#e07a2f',
  '数值区间': '#d9a02b',
  '档位判定': '#5fc9a8',
  '布尔flag': '#6f9ed6',
  '枚举状态': '#a98be0',
  '组标签': '#e07ab0',
  '章节': '#8fb14a',
  '组合': '#e0605a'
};
var STORY_TYPE_ORDER = ['无条件', '数值比较', '数值区间', '档位判定', '布尔flag', '枚举状态', '组标签', '章节', '组合'];

var STORY_层距 = 340, STORY_行距 = 150, STORY_节点宽 = 200, STORY_节点高 = 78;

function storyColor(t) { return STORY_TYPE_COLOR[t] || '#7f8ea3'; }
function storyEsc(s) { return (typeof esc === 'function') ? esc(String(s == null ? '' : s)) : String(s == null ? '' : s) }
function storyId(前) { return 前 + '_' + Math.random().toString(36).slice(2, 7) }

function 确认替换卡内剧情() {
  var 题 = '用新导图替换卡内剧情？\n保存成功后才会启用新导图；取消则继续使用旧舞台。需要时，可从“工程备份”还原。';
  try {
    if (typeof window === 'undefined' || typeof window.confirm !== 'function') return Promise.resolve(false);
    return Promise.resolve(window.confirm(题));
  } catch (e) {
    return Promise.resolve(false);
  }
}

/* ---------- 拿数据 ---------- */
function 载入导图(再画) {
  const 身份 = 取工作台身份();
  const 工作STORY = 身份.story;
  if (!工作STORY) return Promise.resolve({ ok: false, error: '导图还没载入' });
  if (工作STORY.载入任务 && 同工作台身份(工作STORY.载入任务身份)) return 工作STORY.载入任务;
  工作STORY.载入中 = true;
  工作STORY.坏 = '';
  工作STORY.提示 = '';
  var 任务 = 工作STORY.载入任务 = fetch('/api/storymap', { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('读取作品模式失败：HTTP ' + r.status);
    return r.json();
  }).then(function (d) {
    if (!d || !d.ok || d.坏了) throw new Error((d && (d.坏了 || d.error)) || '剧情图读取失败');
    const 有卡内 = d && d.卡内剧情 !== undefined && d.卡内剧情 !== null;
    if (!有卡内 && d.有没有 && (!d.图 || typeof d.图 !== 'object')) throw new Error('剧情图内容缺失');
    if (!同工作台身份(身份)) return { ok: false, error: '工作台已切换，已丢弃旧导图回包' };
    工作STORY.载入中 = false;
    工作STORY.坏 = (d && d.坏了) || '';
    工作STORY.可重用卡内舞台 = !d.有没有 && (!!d.卡内剧情 || d.可重用卡内舞台 === true);
    if (d && d.卡内剧情 !== undefined && d.卡内剧情 !== null) {
      if (typeof d.卡内剧情 !== 'object' || Array.isArray(d.卡内剧情) ||
          typeof d.卡内剧情.标识 !== 'string' || !d.卡内剧情.标识.trim() || typeof d.卡内剧情.来源标识 !== 'string' || !d.卡内剧情.来源标识.trim() ||
          !d.卡内剧情.图 || typeof d.卡内剧情.图 !== 'object' || Array.isArray(d.卡内剧情.图))
        throw new Error('卡内剧情内容缺失');
      工作STORY.卡内剧情 = { 标识: d.卡内剧情.标识, 图: d.卡内剧情.图, 来源标识: d.卡内剧情.来源标识 };
      工作STORY.有没有 = false;
      工作STORY.图 = 空图();
      工作STORY.图.模式 = 'galgame';
    } else {
      工作STORY.卡内剧情 = null;
      工作STORY.有没有 = !!(d && d.有没有);
      工作STORY.图 = (d && d.图) ? 规整图(d.图) : 空图();
    }
工作STORY.直线 = (工作STORY.图.直线 === undefined || 工作STORY.图.直线 === null) ? true : !!工作STORY.图.直线;   /* 默认直线型：条理清楚（作者可切回曲线） */
    工作STORY.提示 = typeof d.条件提示 === 'string' ? d.条件提示 : '';
    重算锁();
    if (再画 !== false && typeof renderStorymap === 'function') renderStorymap();
    return { ok: true };
  }).catch(function (e) {
    if (!同工作台身份(身份)) return { ok: false, error: String(e && e.message || e) };
    工作STORY.载入中 = false;
    工作STORY.坏 = String(e && e.message || e);
    if (再画 !== false && typeof renderStorymap === 'function') renderStorymap();
    return { ok: false, error: 工作STORY.坏 };
  }).then(function (结果) {
    if (工作STORY.载入任务 === 任务) {
      工作STORY.载入任务 = null;
      工作STORY.载入任务身份 = null;
    }
    return 结果;
  });
  工作STORY.载入任务身份 = 身份;
  return 任务;
}

function 空图() { return { format: 'eleckoi-card-studio/storymap', version: 1, 起点: '', 时间轴: [], 节点: [], 连线: [] } }
function 图结构问题(g, 必须有节点) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return '不是剧情图对象';
  if (!Array.isArray(g.节点) || !Array.isArray(g.连线)) return '缺少「节点」或「连线」数组';
  if (必须有节点 && !g.节点.length) return '还没有事件';
  var 见 = Object.create(null);
  for (var i = 0; i < g.节点.length; i++) {
    var n = g.节点[i];
    if (!n || typeof n !== 'object' || Array.isArray(n)) return '第 ' + (i + 1) + ' 个节点不是对象';
    if (typeof n.id !== 'string' || !n.id.trim()) return '第 ' + (i + 1) + ' 个节点缺少 id';
    if (见[n.id]) return '节点 id 重复：' + n.id;
    见[n.id] = true;
  }
  for (var k = 0; k < g.连线.length; k++) {
    var e = g.连线[k];
    if (!e || typeof e !== 'object' || Array.isArray(e)) return '第 ' + (k + 1) + ' 条连线不是对象';
    if (typeof e.从 !== 'string' || !e.从 || typeof e.到 !== 'string' || !e.到) return '第 ' + (k + 1) + ' 条连线缺少从/到';
    if (!见[e.从] || !见[e.到]) return '第 ' + (k + 1) + ' 条连线指向不存在的节点';
  }
  if (g.时间轴 !== undefined && !Array.isArray(g.时间轴)) return '「时间轴」不是数组';
  if (g.起点 !== undefined && g.起点 !== null && typeof g.起点 !== 'string') return '「起点」不是字符串';
  return '';
}
function 克隆图(g) {
  try { return JSON.parse(JSON.stringify(g)); } catch (e) { return null; }
}
function 同步导图事件编号(图, 来源) {
  if (!来源 || !来源.事件信号编号表 || !Number.isSafeInteger(来源.事件信号序号)) return;
  图.事件信号编号表 = 来源.事件信号编号表;
  图.事件信号序号 = 来源.事件信号序号;
}
function 取工作台身份() {
  var s = (typeof STORE !== 'undefined') ? STORE : null;
  return {
    story: (typeof STORY !== 'undefined') ? STORY : null,
    store: s,
    有store: !!s,
    project: s ? s.project : undefined,
    vault: s ? s.vault : undefined
  };
}
function 同工作台身份(身份) {
  if (!身份 || typeof STORY === 'undefined' || STORY !== 身份.story) return false;
  var s = (typeof STORE !== 'undefined') ? STORE : null;
  if (s !== 身份.store) return false;
  if (!s) return true;
  return s.project === 身份.project && s.vault === 身份.vault;
}

function 规整图(g) {
  var 图 = {
    format: g.format || 'eleckoi-card-studio/storymap',
    version: g.version || 1,
    起点: g.起点 || '',
    节点: Array.isArray(g.节点) ? g.节点 : [],
    连线: Array.isArray(g.连线) ? g.连线 : [],
    时间轴: Array.isArray(g.时间轴) ? g.时间轴 : []
  };
  同步导图事件编号(图, g);
  图.时间轴.forEach(function (t, i) {
    if (!t.id) t.id = 'tm' + (i + 1);
    if (!t.名) t.名 = '第 ' + (i + 1) + ' 段';
  });
  图.节点.forEach(function (n) {
    if (!n.id) n.id = storyId('n');
    if (!n.标题) n.标题 = '（没标题）';
    if (!n.类型) n.类型 = '主干';
    if (!Array.isArray(n.人物)) n.人物 = [];
    if (typeof n.锁定 !== 'boolean') n.锁定 = false;
    if (!n.位置 || typeof n.位置.x !== 'number') n.位置 = null;
    if (!n.时间 || typeof n.时间 !== 'object') n.时间 = { 段: null, 锚定: '自由', 说明: '' };
    if (!n.时间.锚定) n.时间.锚定 = '自由';
    if (n.时间.段 && !图.时间轴.some(function (t) { return t.id === n.时间.段 })) n.时间.段 = null;
      /* **「任何时间都能触发」**（用户：时间那一栏一个特殊符号，越简单越好）。
         AI 写 true / '*' / 「任何」都算；这种事件不进任何时间段，单独摆一边。 */
      if (n.时间) {
        var 任 = n.时间.任意;
        n.时间.任意 = (任 === true || 任 === '∞' || 任 === '*' || 任 === '任何' || 任 === '任意' || 任 === '任何时候' || 任 === 'anytime' || 任 === 'ANY');
      }
  });
  图.连线.forEach(function (l) {
    if (!l.id) l.id = storyId('l');
    if (!l.判断类型) l.判断类型 = l.条件 ? '组合' : '无条件';
    if (!l.不满足) l.不满足 = '隐藏';
    if (!Array.isArray(l.涉及变量)) l.涉及变量 = [];
  });
  图.连线 = 图.连线.filter(function (l) {
    return 图.节点.some(function (n) { return n.id === l.从 }) && 图.节点.some(function (n) { return n.id === l.到 });
  });
  return 图;
}

/* ============================================================
   **保存导图之后的「演出素材流水线」**（P25 task-19）
   ------------------------------------------------------------
   设计 §五 / §八.1：演出引用的媒体代号 ——
     · 未登记 / 未绑定 → 报出来（体检那边是红项）；
     · 链接型 / 文件型都生成「代号 → 元素」正则并进正则页
       （复用 素材库.js 的 素材库该生成 + 素材库并正则，不另写一套）；
     · 文件型另外交给导出链进前端打包（/api/export-three 现编前端会拷进 ZIP）。
   没有演出就返回 null（干净图一个字都不动）。
   ============================================================ */
function 存图后演出流水线() {
  try {
    if (typeof 演出素材 === 'undefined' || !演出素材) return null;
    /* ============================================================
       **制作区（P25 task-20）：模板没确定 → 不生成正则。**
       ------------------------------------------------------------
       「文件型进前端、链接型进正则」都取决于模板；模板未定时生成正则 =
       按错的落点写一遍卡，之后还得整批撤。所以这里只报一句原因，
       规则一条都不动（体检那边仍然会列出未登记/未绑定）。
       ============================================================ */
    var 制冻 = '';
    try { if (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') 制冻 = 制作区.冻结原因(); } catch (e) {}
    if (制冻) return { ok: false, 冻结: true, 说明: '模板未定 —— 这次不生成正则（去美化页「制作区」选模板并套用确定）' };
    /* 格式词条也跟着落一次（导图里的演出变了 → say 协议 / 立绘映射跟着变）。
       只在真工作台写盘；同步自己是幂等的（内容没变不写）。galgame 两条、普通卡一条由 是GAL卡() 决定。 */
    if (typeof STORE !== 'undefined' && STORE && STORE.live && typeof 演出素材.同步 === 'function') {
      try { 演出素材.同步().catch(function () {}) } catch (e0) {}
    }
    if (typeof 演出素材.保存流水线 !== 'function') return null;
    return 演出素材.保存流水线({ 图: STORY.图 });
  } catch (e) { return null }
}
/* 拼在「已存盘 / 已存」后面的那一小句（没内容就空串，别在状态栏堆废话） */
function 演出话(报) {
  if (!报) return '';
  if (报.ok === false && 报.说明 === '媒体库还没读出来') return '';
  return '　·　演出素材：' + (报.说明 || '已处理');
}
/* 立即保存：不等 400ms 防抖、不带「假已存」—— 按服务端返回说话（用户遇到「显示已存但磁盘没写」） */
function 立即存导图(候选图, 选项) {
  const 旧STORY = STORY;
  const 旧STORE = (typeof STORE !== 'undefined') ? STORE : undefined;
  const 旧project = 旧STORE ? 旧STORE.project : undefined;
  const 旧vault = 旧STORE ? 旧STORE.vault : undefined;
  const 工作台 = 取工作台身份();
  const 本次图 = 候选图 || 旧STORY.图;
  if (!本次图) { if (typeof 说一句 === 'function') 说一句('还没有导图可存'); return Promise.resolve(false); }
  const 替换卡内剧情 = 选项 && 选项.替换卡内剧情;
  if (旧STORY.卡内剧情) {
    if (!替换卡内剧情 || !候选图 || 替换卡内剧情 !== 旧STORY.卡内剧情.标识) {
      if (typeof 说一句 === 'function') 说一句('卡内剧情未经确认，不能直接保存');
      return Promise.resolve(false);
    }
  } else if (替换卡内剧情) {
    if (typeof 说一句 === 'function') 说一句('卡内剧情已变化，请重新确认');
    return Promise.resolve(false);
  }
  let 期望图 = 旧STORY.图;
  const 本次序 = 旧STORY._存序 = (旧STORY._存序 || 0) + 1;
  const 有归属 = !!(旧STORE && 旧project !== undefined && 旧vault !== undefined);
  /* 发请求前记下归属；回包/异常回来时若已切工程或切图，不得改新界面。 */
  function 同工程() { return 同工作台身份(工作台); }
  function 仍当前() {
    if (!同工程()) return false;
    if (STORY.图 !== 期望图) return false;
    return true;
  }
  function 是最新() { return 旧STORY._存序 === 本次序; }
  function 回执归属对(d) {
    if (!有归属) return true;
    return !!d && d.project === 旧project && d.vault === 旧vault;
  }
  if (旧STORY.存点) { clearTimeout(旧STORY.存点); 旧STORY.存点 = null; }
  旧STORY.存待 = false; 旧STORY.存中 = true; 旧STORY.存失败 = false;
  try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
  /* 返回这个 Promise：调用方要等存完再落自己的提示（导图清理要报「清了 N 条」，
     不能被成功回调里的「已存盘」盖掉）。 */
  const 提交 = function () {
    if (!仍当前()) {
      if (同工程() && 是最新()) {
        旧STORY.存中 = false; 旧STORY.存失败 = true; 旧STORY.提示 = '存盘失败：导图已变化，请重试';
        try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
        if (typeof renderStorymap === 'function') renderStorymap();
      }
      return false;
    }
    const 载荷 = { 图: 本次图 };
    if (候选图) 载荷.核验玩家剧情选择 = true;
    if (替换卡内剧情) 载荷.替换卡内剧情 = 替换卡内剧情;
    if (有归属) { 载荷.project = 旧project; 载荷.vault = 旧vault; }
    if (选项 && Object.prototype.hasOwnProperty.call(选项, '期望图保存标识')) 载荷.期望图保存标识 = 选项.期望图保存标识;
    if (typeof 导图记普通剧情桥节点门槛 === 'function') 导图记普通剧情桥节点门槛(载荷.图);
    return 有界存图提交('/api/storymap', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(载荷) })
      .then(function (x) {
        if (!仍当前() || !是最新()) return false;
        旧STORY.存中 = false;
        旧STORY.存失败 = !x.ok || !x.d?.ok || !回执归属对(x.d);
        if (!旧STORY.存失败) {
          if (替换卡内剧情 && x.d && x.d.旧舞台备份 !== undefined) {
            旧STORY.旧舞台备份 = x.d.旧舞台备份;
          }
          if (候选图) {
            旧STORY.图 = 规整图(x.d.图 ?? 候选图);
            期望图 = 旧STORY.图;
            旧STORY.有没有 = true;
            重算锁();
          }
          同步导图事件编号(旧STORY.图, x.d);
          const 演出 = (选项 && 选项.跳过演出 === true) ? '' : 演出话(存图后演出流水线());
          旧STORY.提示 = '已存盘（' + (x.d.节点 || 0) + ' 节点 / ' + (x.d.连线 || 0) + ' 线）' + 演出;
        } else {
          旧STORY.提示 = '存盘失败：' + ((x.d && (x.d.error || x.d.错误)) ||
            (有归属 && x.d && !回执归属对(x.d) ? '服务端归属回执不符' : '服务端没接受'));
        }
        renderStorymap();
        return !旧STORY.存失败;
      })
      .catch(function (e) {
        if (!仍当前() || !是最新()) return false;
        旧STORY.存中 = false; 旧STORY.存失败 = true; 旧STORY.提示 = '存盘失败：' + ((e && e.message) || e);
        renderStorymap();
        return false;
      });
  };
  const 前 = (旧STORY._存链 && typeof 旧STORY._存链.then === 'function') ? 旧STORY._存链 : Promise.resolve();
  const 本次 = 前.catch(function () {}).then(提交);
  旧STORY._存链 = 本次.catch(function () {});
  return 本次;
}
async function 保存卡内文字改动(卡, 改动) {
  const 身份 = 取工作台身份();
  if (!同工作台身份(身份) || !STORY.卡内剧情 || STORY.卡内剧情 !== 卡 || !身份.project || !身份.vault) return false;
  const 提交 = await 有界存图提交('/api/storymap/native-edits', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 身份.project, vault: 身份.vault, 标识: 卡.标识, 来源标识: 卡.来源标识, 改动 })
  }).catch(function () { return { ok: false }; });
  if (!提交 || !提交.ok || !提交.d || 提交.d.ok !== true || !提交.d.标识) return false;
  if (!同工作台身份(身份) || !STORY.卡内剧情 || STORY.卡内剧情 !== 卡) return false;
  const 最新 = await 有界存图提交('/api/storymap', { method: 'GET', cache: 'no-store' }).catch(function () { return { ok: false }; });
  if (!最新 || !最新.ok || !最新.d || 最新.d.ok === false) return false;
  if (!同工作台身份(身份) || !STORY.卡内剧情 || STORY.卡内剧情 !== 卡) return false;
  const 卡内 = 最新.d.卡内剧情;
  if (!卡内 || 卡内.标识 !== 提交.d.标识 || 卡内.来源标识 !== 卡.来源标识) { if (typeof alert === 'function') alert('数据已变化，请重新载入'); return false; }
  STORY.卡内剧情 = 卡内;
  renderStorymap();
  return true;
}

async function 提交卡内剧情候选(候选图) {
  if (typeof STORY === 'undefined' || !STORY) return false;
  const 身份 = 取工作台身份();
  const 工作STORY = STORY;
  function 同() { return 同工作台身份(身份); }
  function 回绝(消息) {
    if (同() && 工作STORY) {
      工作STORY.提示 = 消息;
      try { if (typeof renderStorymap === 'function') renderStorymap(); } catch (e) {}
    }
    return false;
  }
  if (工作STORY._卡内提交) return 回绝('正在替换卡内剧情，请稍候');
  const 卡内 = 工作STORY.卡内剧情;
  if (!卡内 || typeof 卡内.标识 !== 'string' || !卡内.标识.trim()) return 回绝('没有可替换的卡内剧情');
  const 问题 = 图结构问题(候选图, true);
  if (问题) return 回绝('无法替换卡内剧情：' + 问题);
  const 快照 = 克隆图(候选图);
  if (!快照) return 回绝('无法替换卡内剧情：候选图无法复制');
  const 标识 = 卡内.标识;
  工作STORY._卡内提交 = true;
  try {
    const 确认 = await 确认替换卡内剧情();
    if (!同() || 工作STORY.卡内剧情 !== 卡内 || 卡内.标识 !== 标识) return false;
    if (!确认) return 回绝('已取消替换，继续沿用卡内剧情');
    const 成 = await 立即存导图(快照, { 替换卡内剧情: 标识 });
    if (!成 || !同() || 工作STORY.卡内剧情 !== 卡内 || 卡内.标识 !== 标识) return false;
    工作STORY.卡内剧情 = null;
    工作STORY.直线 = (工作STORY.图 && 工作STORY.图.直线 !== undefined && 工作STORY.图.直线 !== null) ? !!工作STORY.图.直线 : true;
    try { if (typeof renderStorymap === 'function') renderStorymap(); } catch (e) {}
    return true;
  } catch (e) {
    if (同()) {
      工作STORY.提示 = '替换卡内剧情失败：' + ((e && e.message) || e);
      try { if (typeof renderStorymap === 'function') renderStorymap(); } catch (e2) {}
    }
    return false;
  } finally {
    if (工作STORY._卡内提交 === true) 工作STORY._卡内提交 = false;
  }
}
function 有界存图提交(url, 选项) {
  const 控 = new AbortController();
  let 计时器 = null;
  const 超时 = new Promise(function (_, 拒) {
    计时器 = setTimeout(function () {
      拒(new Error('请求超时（30 秒）'));
      控.abort();
    }, 30000);
  });
  const 请求 = Promise.resolve().then(function () {
    return fetch(url, Object.assign({}, 选项 || {}, { signal: 控.signal }));
  }).then(function (r) {
    return r.json().then(function (d) { return { ok: r.ok, d: d }; });
  });
  return Promise.race([请求, 超时]).finally(function () {
    if (计时器 !== null) clearTimeout(计时器);
  });
}
function 存导图(选项) {
  const 立即确认 = !!(选项 && 选项.立即确认 === true);
  if (!STORY.图 || STORY.卡内剧情) return 立即确认 ? Promise.resolve(false) : undefined;
  const 旧STORY = STORY;
  const 旧STORE = (typeof STORE !== 'undefined') ? STORE : undefined;
  const 旧project = 旧STORE ? 旧STORE.project : undefined;
  const 旧vault = 旧STORE ? 旧STORE.vault : undefined;
  const 本次图 = 旧STORY.图;
  const 有归属 = !!(旧STORE && 旧project !== undefined && 旧vault !== undefined);
  /* 明确确认必须有原工程/库归属；无参自动保存仍沿用原来的兼容行为。 */
  if (立即确认 && !有归属) return Promise.resolve(false);
  /* 打一下攒着 —— 拖动是每帧都动，别每帧都发请求；立即确认则撤掉待发的那一笔。 */
  if (旧STORY.存点) {
    clearTimeout(旧STORY.存点);
    旧STORY.存点 = null;
  }
  const 本次序 = 旧STORY._存序 = (旧STORY._存序 || 0) + 1;
  function 同工程() {
    if (STORY !== 旧STORY) return false;
    if ((typeof STORE !== 'undefined' ? STORE : undefined) !== 旧STORE) return false;
    if (旧STORE && (旧STORE.project !== 旧project || 旧STORE.vault !== 旧vault)) return false;
    return true;
  }
  function 仍本次() {
    return 同工程() && 旧STORY.图 === 本次图 && 旧STORY._存序 === 本次序;
  }
  function 回执归属对(d) {
    if (!有归属) return true;
    return !!d && d.project === 旧project && d.vault === 旧vault;
  }
  旧STORY.存待 = true; 旧STORY.存失败 = false;
  try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
  const 开存 = function () {
    旧STORY.存待 = false;
    if (!同工程() || 旧STORY.图 !== 本次图 || 旧STORY._存序 !== 本次序) {
      return 立即确认 ? Promise.resolve(false) : undefined;
    }
    旧STORY.存中 = true;
    try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
    const 提交 = function () {
      if (!仍本次()) {
        if (同工程() && 旧STORY._存序 === 本次序 && 旧STORY.图 !== 本次图) {
          旧STORY.存中 = false; 旧STORY.存失败 = true; 旧STORY.提示 = '存失败：导图已变化，请重试';
          try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
          if (typeof renderStorymap === 'function') renderStorymap();
        }
        return false;
      }
      const 载荷 = { 图: 本次图 };
      if (有归属) { 载荷.project = 旧project; 载荷.vault = 旧vault; }
      if (typeof 导图记普通剧情桥节点门槛 === 'function') 导图记普通剧情桥节点门槛(载荷.图);
      return 有界存图提交('/api/storymap', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(载荷)
      })
        .then(function (x) {
          if (!仍本次()) return false;
          旧STORY.存中 = false;
          旧STORY.存失败 = !x.ok || !x.d || !x.d.ok || !回执归属对(x.d);
          if (!旧STORY.存失败) {
            同步导图事件编号(本次图, x.d);
            旧STORY.提示 = '已存' + 演出话(存图后演出流水线());
          }
          else 旧STORY.提示 = '存失败：' + ((x.d && (x.d.error || x.d.错误)) ||
            (有归属 && x.d && !回执归属对(x.d) ? '服务端归属回执不符' : '服务端没接受'));
          try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
          if (typeof renderStorymap === 'function') renderStorymap();
          return !旧STORY.存失败;
        })
        .catch(function (e) {
          if (!仍本次()) return false;
          旧STORY.存中 = false; 旧STORY.存失败 = true; 旧STORY.提示 = '存失败：' + (e && e.message || e);
          try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
          if (typeof renderStorymap === 'function') renderStorymap();
          return false;
        });
    };
    const 前 = (旧STORY._存链 && typeof 旧STORY._存链.then === 'function') ? 旧STORY._存链 : Promise.resolve();
    const 本次 = 前.catch(function () {}).then(提交);
    if (立即确认) {
      /* 同步异常也不能让明确确认调用方永远拿不到结果。 */
      const 确认 = 本次.catch(function (e) {
        if (仍本次()) {
          旧STORY.存中 = false; 旧STORY.存失败 = true; 旧STORY.提示 = '存失败：' + (e && e.message || e);
          try { if (typeof renderStatus === 'function') renderStatus(); } catch (e0) {}
          if (typeof renderStorymap === 'function') renderStorymap();
        }
        return false;
      });
      旧STORY._存链 = 确认.catch(function () {});
      return 确认;
    }
    旧STORY._存链 = 本次.catch(function () {});
  };
  if (立即确认) return 开存();
  旧STORY.存点 = setTimeout(function () {
    旧STORY.存点 = null;
    开存();
  }, 400);
}

/* ---------- 锁定 ---------- */
function 节点们() { return (STORY.图 && STORY.图.节点) || [] }
function 连线们() { return (STORY.图 && STORY.图.连线) || [] }
function 找节点(id) { return 节点们().filter(function (n) { return n.id === id })[0] || null }

/* 上游（所有祖先）：从它往回走，能走到的全算 */
function 上游闭包(id) {
  var 出 = {}, 队列 = [id];
  while (队列.length) {
    var 现在 = 队列.shift();
    if (出[现在]) continue;
    出[现在] = true;
    连线们().forEach(function (l) { if (l.到 === 现在 && l.从 !== 现在) 队列.push(l.从) });
  }
  return 出;
}

function 重算锁() {
  STORY.锁 = {};
  节点们().forEach(function (n) { if (n.锁定) STORY.锁[n.id] = true });
  /* 线锁 = 两头都锁 */
  连线们().forEach(function (l) {
    l.锁定 = !!(STORY.锁[l.从] && STORY.锁[l.到]);
  });
}

function 锁它(id) {
  var n = 找节点(id);
  if (!n) return;
  if (STORY.锁[id]) {
    /* 已锁 → 只解锁它自己，别的锁一个都不动 */
    n.锁定 = false;
    delete STORY.锁[id];
    STORY.提示 = '解锁「' + n.标题 + '」（上游其他锁保留）';
  } else {
    var 闭 = 上游闭包(id);
    var 数 = 0;
    Object.keys(闭).forEach(function (k) {
      var m = 找节点(k);
      if (m && !m.锁定) { m.锁定 = true; 数++ }
      STORY.锁[k] = true;
    });
    STORY.提示 = '锁定「' + n.标题 + '」—— 顺带锁了它上游 ' + Math.max(0, 数 - 1) + ' 个（一共 ' + Object.keys(闭).length + ' 个）';
  }
  重算锁();
  存导图();
  if (typeof renderStorymap === 'function') renderStorymap();
}

function 全解锁() {
  节点们().forEach(function (n) { n.锁定 = false });
  重算锁();
  STORY.提示 = '全解锁了';
  存导图();
  if (typeof renderStorymap === 'function') renderStorymap();
}

/* ---------- 分层：从左往右 ---------- */
/* 时间带的淡色底纹（相邻两段一定分得开；都很淡，不抢正文） */
var STORY_段色 = [
  /* 2026-10-17 深夜加深：用户说「时间轴颜色太淡了」—— 原来 .10 的透明度几乎看不见 */
  'rgba(102,146,214,.22)', 'rgba(214,166,74,.22)', 'rgba(96,180,138,.22)',
  'rgba(198,120,166,.22)', 'rgba(138,128,210,.22)', 'rgba(196,132,96,.22)'
];
/* 段名单行放不下就截 + …（按 13px/字估算，宽度扣掉内边距） */
/* 段数过 12 自动进「缩略模式」（用户：「段数过 12 再上缩略模式——做」）：
   段名只留前几个字，鼠标停上去看全名；可以手动切回全名。
   存 storymap.json 的 段名模式：'auto'（默认，>12 段自动缩略）/ 'full' / 'short'。 */
function 段数过载() { try { return ((STORY.图 && STORY.图.时间轴) || []).length > 12 } catch (e) { return false } }
function 段名模式() {
  var 模 = String((STORY.图 && STORY.图.段名模式) || 'auto');
  if (模 === 'full' || 模 === 'short') return 模;
  return 段数过载() ? 'short' : 'full';
}
function 段名显示(名, 序, 可用宽) {
  var 全 = String(名 || '');
  if (段名模式() === 'short') {
    var 字 = 全.replace(/\s+/g, '');
    return (字.length > 3 ? 字.slice(0, 3) + '…' : 字);
  }
  return 截段文字(全, 可用宽);
}
function 截段文字(文, 可用宽, 最小) {
  var 字 = String(文 == null ? '' : 文);
  var 数 = Math.max(Number(最小) || 2, Math.floor((Number(可用宽) - 18) / 13));
  if (字.length <= 数) return 字;
  return 字.slice(0, Math.max(1, 数 - 1)) + '…';
}
var STORY_段宽 = 340, STORY_列缝 = 10, STORY_段顶 = 66, STORY_段高 = 640, STORY_表头 = 44;
/* 段宽整体缩放（用户：「时间很多很多时不要无限排列，要能收缩，最小缩到 1/5，字放不下用省略号」）。
   存进 storymap.json 的 段缩；0.2 = 最窄（基础宽 340 → 68），键盘 [ ] 或时间轴上的按钮调。 */
function 段缩系数() {
  var v = Number(STORY.图 && STORY.图.段缩);
  /* 「自动适配」只改这一次会话的显示（STORY.自动段缩），**不写 storymap.json** ——
     用户只是打开卡看一眼，不该被改文件（测试审计会红）。手动调过的才存 图.段缩。 */
  if (!(v > 0)) v = Number(STORY.自动段缩);
  if (!(v > 0)) v = 1;
  return Math.max(0.2, Math.min(1.5, v));
}

function 段高0() { return 2200; }   /* 上下夹取的粗上限；真正的边界在渲染时按 SVG 高度再收一次 */
function 段们() { return (STORY.图 && STORY.图.时间轴) || [] }
function 段号(id) { var a = 段们(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return i; return -1 }
  /* ============================================================
     **事件名字前面的序号 = 时间顺序**（用户的设计，2026-10-16）
     ------------------------------------------------------------
     用户原话：「之所以插序号，是为了不增加 AI 的负担……放在事件的词条名字前，
     也能有个非常明确的先后关系，让制作者能一眼看出哪一个时间不明确，
     自己改名字也好改，改完就能一下自动排列。」

     支持的写法（编号在名字**前面**，越简单越好）：
       ③货舱清查   3.货舱清查   3、货舱清查   3 货舱清查   3)货舱清查   #3 货舱清查
     圈号到 ㊿（1~50）；再往上用 `51.` / `(51)` 这种阿拉伯数字。
     时间段（列）与段内事件的先后，**只看这个序号** —— 不问 AI。
     序号是写在词条名字上的（词条外侧），不进正文。
     ============================================================ */
  /* ============================================================
     **圈号表 = 唯一真源（1~50）**
     ------------------------------------------------------------
     ①–⑳（U+2460–2473）= 1–20、㉑–㉟（U+3251–325F）= 21–35、
     ㊱–㊿（U+32B1–32BF）= 36–50。

     原来只有 ①–⑳，三份拷贝（这里 / storymap-linked.js 的 体检圈号 /
     storymap-galgame.js 的 圈）。用户那张卡 26 条事件、编号排到 ㊿，
     于是导图里：同一时段排序全是 -1 → 21 条以后全排到 ① 前面；
     新增节点续号最大只数到 20 → 接着编 ㉑ 撞号。
     现在三处读同一份，`tests/25` 断言逐字一致。
     ============================================================ */
  var STORY_圈号 = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟㊱㊲㊳㊴㊵㊶㊷㊸㊹㊺㊻㊼㊽㊾㊿';
  function 拆序号(标题) {
    var s = String(标题 || '').trim();
    /* **空的要单独判**：''.indexOf('') === 0，不判的话空标题会被当成 ①。 */
    if (!s) return { 号: null, 名: '' };
    var i = STORY_圈号.indexOf(s.charAt(0));
    if (i >= 0) {
      /* ㊿ 后面还挂着一个圈号 = 「50 用完了，AI 自己往下拼」——
         读成 51 起（㊿①=51、㊿②=52）。和 server.mjs `标题序号()` 口径一致：
         认它（不认就整张卡排序乱），界面上再提醒作者改用 `51.`。 */
      if (i === STORY_圈号.length - 1) {
        var 后 = s.slice(1).replace(/^[\s\u3000]+/, '');
        var j = 后 ? STORY_圈号.indexOf(后.charAt(0)) : -1;
        if (j >= 0) return { 号: STORY_圈号.length + j + 1, 名: 后.slice(1).trim() };
      }
      return { 号: i + 1, 名: s.slice(1).trim() };
    }
    /* **数字后面必须有分隔符**（. 、 ) 或空格）—— 否则标题「2066年」会被当成序号 206。 */
      var m圈 = /^[（(\[]\s*(\d{1,3})\s*[）)\]]\s*/.exec(s);
      if (m圈 && m圈[1]) {
        var 名圈 = s.slice(m圈[0].length).trim();
        if (名圈) return { 号: Number(m圈[1]), 名: 名圈 };
      }
      var m = /^#?\s*(\d{1,3})\s*(?:[.、)．]|\s)\s*/.exec(s);
      var m2 = /^[(（\[]\s*(\d{1,3})\s*[)）\]]\s*/.exec(s);
    if (m && m[1]) {
      var 名 = s.slice(m[0].length).trim();
      /* 只有数字没名字的不算序号（比如标题就叫「2066」） */
      if (名) return { 号: Number(m[1]), 名: 名 };
    }
    return { 号: null, 名: s };
  }
  function 节点序号(n) {
    if (n && typeof n.序号 === 'number') return n.序号;
    return 拆序号(n && n.标题).号;
  }
  /* 按「这一段里最小的那个序号」排时间段；没序号的段保持原次序、排后面。
     返回 true 表示顺序真的变了（调用方要存一下就说明白）。 */
  function 排段序(图) {
    var g = 图 || (STORY && STORY.图);
    if (!g || !Array.isArray(g.时间轴) || g.时间轴.length < 2) return false;
    var 原 = g.时间轴, 最小 = {};
    原.forEach(function (t) { 最小[t.id] = null });
    (g.节点 || []).forEach(function (n) {
      var 段 = n.时间 && n.时间.段;
      if (!段 || !(段 in 最小)) return;
      var 号 = 节点序号(n);
      if (号 == null) return;
      if (最小[段] == null || 号 < 最小[段]) 最小[段] = 号;
    });
    var 带号 = [], 没号 = [];
    原.forEach(function (t, i) {
      if (最小[t.id] == null) 没号.push({ t: t, i: i, 号: 0 });
      else 带号.push({ t: t, i: i, 号: 最小[t.id] });
    });
    带号.sort(function (a, b) { return (a.号 - b.号) || (a.i - b.i) });
    var 新 = 带号.concat(没号).map(function (x) { return x.t });
    var 变了 = 新.some(function (t, i) { return t !== 原[i] });
    if (变了) g.时间轴 = 新;
    return 变了;
  }

/* ============================================================
   **禁止重叠：两个节点挨太近就自动弹开一小段**（2026-10-17 深夜，用户要求）
   ------------------------------------------------------------
   用户：「有时候两个导图生成到一块，重叠了，看不到，做个禁止重叠，
   重叠了自动弹开一小段距离的设定。」
   做法：布局算完所有坐标后跑几轮「推开」——只改显示坐标（不改存的位置），
   所以不会把自动布局变成手动钉死；一次推开 一小段（间隙 12px），
   多轮收敛为止。拖拽时也会实时弹开（布局每帧都算）。
   ============================================================ */
var STORY_节点间隙 = 16;
/* 用户 2026-10-19：**玩家自己拖过的节点不参与碰撞**（拖到哪就是哪，不被弹开）；
   自动摆的节点之间只推到「露出下层一点点边框」就停，而且是慢慢滑（每轮最多 10px），
   不再整块弹开。 */
var STORY_露出边 = 18;
function 分离重叠(坐标, 不动集) {
  var ids = Object.keys(坐标 || {});
  if (ids.length < 2) return 0;
  var 跳过 = 不动集 || {};
  var 改 = 0;
  var 留 = Math.max(10, Number(STORY_露出边) || 18);
  for (var 轮 = 0; 轮 < 14; 轮++) {
    var 有动 = false;
    for (var a = 0; a < ids.length; a++) {
      if (跳过[ids[a]]) continue;
      for (var b = a + 1; b < ids.length; b++) {
        if (跳过[ids[b]]) continue;
        var A = 坐标[ids[a]], B = 坐标[ids[b]];
        if (!A || !B) continue;
        var 宽A = Number(A.w) || STORY_节点宽, 宽B = Number(B.w) || STORY_节点宽;
        var dx = B.x - A.x, dy = B.y - A.y;
        /* 「露出来」= 两块的可见带：只要求露出 留 px，不再要求整块分开 */
        var 交x = (Math.max(宽A, 宽B) - 留) - Math.abs(dx);
        var 交y = (STORY_节点高 - 留) - Math.abs(dy);
        if (交x <= 0 || 交y <= 0) continue;
        if (交x < 交y * 1.2) {
          var 向x = dx > 0 ? 1 : (dx < 0 ? -1 : 1);
          var 推x = Math.min(交x / 2 + 1, 10);
          A.x -= 向x * 推x; B.x += 向x * 推x;
        } else {
          var 向y = dy > 0 ? 1 : (dy < 0 ? -1 : 1);
          var 推y = Math.min(交y / 2 + 1, 10);
          A.y -= 向y * 推y; B.y += 向y * 推y;
        }
        有动 = true; 改++;
      }
    }
    if (!有动) break;
  }
  ids.forEach(function (id) {
    var p = 坐标[id];
    if (!p) return;
    p.x = Math.round(Math.max(8, p.x));
    p.y = Math.round(Math.max(8, p.y));
  });
  return 改;
}
/* 事件类节点的类型名：导图里 类型 有「主干 / 分支 / 里程碑 / 结局 / 事件」多档，
   别只认「事件」两个字 —— 旧逻辑只认 `类 === '事件'`，把「里程碑 / 结局」全补成了 concept 骨架词条。 */
function 事件型类型(t) {
  return /事件|主干|分支|支线|主线|里程碑|结局|日常|章节/.test(String(t || ""))
}
/* 三大类型：节点挂的词条在哪个板块（entity/event/concept）；没挂就按类型名猜。 */
function 节点板块(n) {
  try {
    /* **节点自己的类型先说死。**
       显式标成概念 / 人物的，是「资料层」里的东西（不画在画布上）——
       这一条要在查「关联词条」之前，否则概念节点的类型会被同名事件盖掉。 */
    var 类 = String((n && n.类型) || "");
    if (类.indexOf("人物") >= 0 || 类.indexOf("实体") >= 0) return "entity";
    if (类.indexOf("概念") >= 0 || 类.indexOf("规则") >= 0) return "concept";
    /* **显式的事件类型直接算事件** —— 不用再看它挂了哪条同名概念副本。 */
    if (事件型类型(类)) return "event";

    /* ============================================================
       **节点标题优先于「关联词条」；同名的概念副本不许把事件节点藏起来。**
       ------------------------------------------------------------
       真机 2026-10-18：点完「一键修可自动修的」后导图一片空 —— 不是节点没了，
       是 AI 生成的事件节点全被判成 concept（进左栏「资料层」），画布上只剩个位数。
       原因：卡里同时有同名的事件条目与概念条目（C1 与 E6 都叫「地球灭亡消息…」，
       只差序号），而这里原来**只认 关联词条 的第一个精确匹配** ——
       它先撞上不带序号的概念副本，于是整条事件被当成资料藏了。
       现在：节点自己的标题 + 关联词条 都进候选；**先把序号去掉再比**；
       同名里只要有 event 条目就算事件（事件是画布的主体，概念副本只是设定）。
       ============================================================ */
    var 题 = "";
    if (n && Array.isArray(n.关联词条) && n.关联词条.length) {
      var t = n.关联词条[0];
      题 = String(typeof t === "string" ? t : ((t && (t.标题 || t.id)) || ""));
    }
    var 标题 = String((n && n.标题) || "");
    var 候选 = [];
    [标题, 题].forEach(function (x) { if (x && 候选.indexOf(x) < 0) 候选.push(x) });
    var 短候选 = [];
    var 拆 = (typeof 拆序号 === "function") ? 拆序号 : null;
    if (拆) 候选.forEach(function (x) { var m = 拆(x).名; if (m && 短候选.indexOf(m) < 0) 短候选.push(m) });
    var 条们 = (typeof CARD !== "undefined" && CARD.entries) ? CARD.entries : [];
    var 非事件 = "";
    for (var i = 0; i < 条们.length; i++) {
      if (!条们[i]) continue;
      var 条题 = String(条们[i].title || "");
      var 中 = 候选.indexOf(条题) >= 0;
      if (!中 && 拆 && 短候选.length) {
        var 条短 = 拆(条题).名 || 条题;
        中 = 短候选.indexOf(条短) >= 0;
      }
      if (!中) continue;
      var 板 = String(条们[i].board || "event");
      if (板 === "event") return "event";   /* 同名里有事件条目 → 这就是事件节点 */
      if (!非事件) 非事件 = 板;
    }
    if (非事件) return 非事件;
    return "event";
  } catch (e) { return "event" }
}
function 板块名(b) { return b === "entity" ? "人物" : (b === "concept" ? "概念" : "事件") }
/* ============================================================
   节点时间值：把「时间.说明」解析成可比较的数字（用户 2026-10-19：要按时间位置自动对准）
   ------------------------------------------------------------
   认这些写法（从大到小依次尝试）：
     · 明确日期  2066-01-05 / 2066/1/5        → 年*10000+月*100+日
     · 第 N 天 / 第 N 日                      → N
     · 第 N 小时 / N 小时                     → N
     · N 日 / N 天                            → N
     · 第 N 章 / 第 N 段                      → N（章优先级最低）
   解析不出来返回 null（排序时排在有时间的后面，再按序号）。
   ============================================================ */
function 节点时间值(nd) {
  try {
    var t = (nd && nd.时间) || {};
    var 文 = String(t.说明 || t.章节 || '').trim();
    if (!文) return null;
    var m = 文.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
    m = 文.match(/第\s*(\d+)\s*[天日]/);
    if (m) return Number(m[1]);
    m = 文.match(/第\s*(\d+)\s*(?:小时|时)/);
    if (m) return Number(m[1]);
    m = 文.match(/(\d+)\s*[天日]/);
    if (m) return Number(m[1]);
    m = 文.match(/(\d+)\s*(?:小时|时)/);
    if (m) return Number(m[1]);
    m = 文.match(/第\s*(\d+)\s*[章段]/);
    if (m) return Number(m[1]);
    return null;
  } catch (e) { return null }
}

function 布局() {
    /* **先按序号把时间段排一遍** —— 用户：序号在哪，事件就自然落到那一段里。 */
    排段序(STORY.图);
  var ns = 节点们(), ls = 连线们(), 段s = 段们();
  if (!ns.length) return { 宽: 900, 高: 420, 节点: {}, 段范围: {}, 段位: {}, 段高: STORY_段高, 段顶: STORY_段顶, 层数: 0 };
  var 坐标 = {}, 段范围 = {}, 段位 = {};
  /* 用户 2026-10-19：拖动中的临时坐标 —— 重画时用它覆盖，
     这样线、箭头、标签、与门都是按新位置重新算的（不会再出现「只挪节点、线断头」）。 */
  var 应用拖动中 = function (表) {
    try {
      var 拖 = STORY.拖动中;
      if (拖 && 拖.id && 表 && 表[拖.id]) {
        表[拖.id].x = Math.round(Number(拖.x) || 表[拖.id].x);
        表[拖.id].y = Math.round(Number(拖.y) || 表[拖.id].y);
      }
    } catch (e) {}
    return 表;
  };

  /* ---------- 有时间轴：横轴 = 时间，节点只能落在自己那一段里 ---------- */
  if (段s.length) {
     /* 像表格：每一列的宽度自己记（时间轴[].宽），x 按累计宽度排 */
    var 走 = 24;
    段s.forEach(function (t, i) {
      var 基础 = Math.max(180, Math.min(1200, Number(t.宽) || STORY_段宽));
      t.宽 = 基础;                       /* 存的是「基础宽」，缩放只影响显示 */
      var 宽 = Math.max(60, Math.round(基础 * 段缩系数()));
      段位[t.id] = { i: i, x: 走, w: 宽, 名: t.名 || ('第 ' + (i + 1) + ' 段'),
        色: STORY_段色[i % STORY_段色.length], 绝对: !!t.绝对, 起: t.起 || '', 止: t.止 || '' };
      走 += 宽 + STORY_列缝;
    });
    /* ============================================================
       **没排时间的事件：不做成一列、更不是「一段时间」。**
       ------------------------------------------------------------
       用户：「没有安排时间的，怎么能被限制在某个方框里？更不能做成一个单独的时间范围，
              只不过是要高亮标注而已。」
       所以现在：它们**没有列底纹、没有表头、没有位置夹取**（想拖到哪就拖到哪），
       只在节点自己身上标一条红虚线 + 「⏳ 时间未定」。
       ============================================================ */
    var 未排宽 = STORY_段宽;
    var 未排x = 走 + 24;
    /* 先按段分组，组内按「存下来的 y」或原始顺序排 */
    var 组 = {};
    ns.forEach(function (n, k) {
      var 段id = (n.时间 && n.时间.段 && 段位[n.时间.段]) ? n.时间.段 : '';
      n._段 = 段id;
      (组[段id] = 组[段id] || []).push({ n: n, k: k });
    });
    Object.keys(组).forEach(function (段id) {
      if (!段id) return;            /* 没段的不走这一套（下面单独摆） */
      var 位 = 段位[段id];
        /* **段内也按序号排**（用户：改完名字就能一下自动排列）。
           手动摆过位置的（有 位置.y）不动 —— 那是作者自己排的。 */
        var 列 = 组[段id].slice().sort(function (a, b) {
          var a手 = a.n.位置 && typeof a.n.位置.y === 'number';
          var b手 = b.n.位置 && typeof b.n.位置.y === 'number';
          if (a手 && b手) return a.n.位置.y - b.n.位置.y;
          if (a手 !== b手) return a手 ? -1 : 1;
          /* 用户 2026-10-19：都自动排的时候，**按时间位置对准**（有明确时间的先比时间），
             没时间的再按序号 —— 这样一列里的事件就是时间顺序。 */
          var a时 = (typeof 节点时间值 === 'function') ? 节点时间值(a.n) : null;
          var b时 = (typeof 节点时间值 === 'function') ? 节点时间值(b.n) : null;
          if (a时 != null && b时 != null && a时 !== b时) return a时 - b时;
          if (a时 != null && b时 == null) return -1;
          if (a时 == null && b时 != null) return 1;
          var a号 = 节点序号(a.n), b号 = 节点序号(b.n);
          if (a号 != null && b号 != null && a号 !== b号) return a号 - b号;
          if (a号 != null && b号 == null) return -1;
          if (a号 == null && b号 != null) return 1;
          return a.k - b.k;
        });
      列.forEach(function (它, i) {
        var n = 它.n;
        /* 用户 2026-10-19：「拖动导图，为什么会导致另外一个导图移动？」
           —— 自动节点的 y 以前按「排完序的第几位」算：拖走一个 → 它变成手动（排到最前）→
              后面所有节点的序号位都变了一位，整体上下串一次。
           现在：y 按**节点标题里的序号 ①②③**算（没有序号才退回排位），
              拖走/新增一个不再挤动别人的位置。 */
        var 号0 = 节点序号(n);
        var 槽 = (号0 != null && 号0 > 0) ? (号0 - 1) : i;
        var 默认x = 位.x + 28, 默认y = STORY_段顶 + 46 + 槽 * 150;
        /* 用户 2026-10-19：**手动摆过的节点不再被夹回列内**（能往右/往下无限延），
           自动摆的仍按时间列排；画布/紫框随内容长，不再卡死高度。 */
        /* 只有**作者真的拖过**（位置.手动）才算自由放置；老数据/自动摆的仍参加温和分离 */
        var 手动 = !!(n.位置 && n.位置.手动 === true);
        /* 用户 2026-10-19：**自动排布的节点必须跟着列走** ——
           列宽一变（段宽滑条/适配宽度），x 就按列重新算；
           只有作者自己拖过的（位置.手动）才用存下来的 x。
           （原来旧 x 被夹进新列 → 节点停在列的左边/外面，看着全乱。） */
        var x = (手动 && n.位置 && typeof n.位置.x === 'number') ? n.位置.x : 默认x;
        var y = (n.位置 && typeof n.位置.y === 'number') ? n.位置.y : 默认y;
        if (手动) x = Math.max(8, x);
        else x = Math.max(位.x + 10, Math.min(位.x + 位.w - STORY_节点宽 - 10, x));
        /* 往下不封顶：节点多了/拖下去就继续长（原来夹到段底，挤成一堆） */
        y = Math.max(STORY_段顶 + 30, y);
        /* 手动位只是渲染期的临时判断，**不写回节点对象** ——
           节点会随 存导图 一起序列化，写进去就成了导图里多出来的编辑器元数据。 */
        /* **节点宽度跟着列走。** 列拉窄了节点还固定 200px 的话，
           它会捅出列外压到隔壁那一列去（用户报的「被覆盖」）。 */
        var 节宽 = Math.max(140, Math.min(260, 位.w - 56));
        坐标[n.id] = { x: Math.round(x), y: Math.round(y), w: Math.round(节宽) };
        段范围[n.id] = { x1: 位.x + 10, x2: 位.x + 位.w - 节宽 - 10, y1: STORY_段顶 + 30, y2: 1e7, 手动: 手动 };
      });
    });
    /* 没排时间的：单独摆在最右边一叠，位置自由（没有段范围 = 能拖到任何地方） */
    var 未排们 = ns.filter(function (n) { return !(n.时间 && n.时间.段 && 段位[n.时间.段]) });
    未排们.forEach(function (n, i) {
      /* 没排时间的位置**自由**：作者拖到哪就记在 位置 里（默认才排成一叠） */
      var 默x = 未排x, 默y = STORY_段顶 + 46 + i * 150;
      var x = n.位置 && typeof n.位置.x === 'number' ? n.位置.x : 默x;
      var y = n.位置 && typeof n.位置.y === 'number' ? n.位置.y : 默y;
      /* 夹住：不能拖出画布（拖到边就弹回，别让它「消失」） */
      x = Math.max(8, x);
      y = Math.max(STORY_段顶 + 10, y);
      坐标[n.id] = { x: Math.round(x), y: Math.round(y), w: Math.min(STORY_节点宽, 未排宽 - 40) };
    });

    /* 表头那个「时间」自动从这一列的**事件词条**取：min(起) ~ max(止)。
       作者在时间线页填了范围，这里就自动显示 —— 不用再手填一遍。 */
    var 找条 = function (标题) {
      try {
        var a = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
        for (var i = 0; i < a.length; i++) if (a[i].title === 标题) return a[i];
      } catch (e) { }
      return null;
    };
    Object.keys(段位).forEach(function (k) {
      var 位 = 段位[k], 起 = '', 止 = '';
      ns.forEach(function (n) {
        var 段id = (n.时间 && n.时间.段 && 段位[n.时间.段]) ? n.时间.段 : '';
        if (段id !== k) return;
        var e = 找条(n.标题);
        if (!e) return;
        var a = String(e.when_from || '').trim(), b = String(e.when_to || '').trim();
        if (a && (!起 || a < 起)) 起 = a;
        if (b && (!止 || b > 止)) 止 = b;
      });
      位.起 = 起; 位.止 = 止;
    });
    /* **禁止重叠**：挨太近就弹开一小段；弹开后夹回各自时间段（别捅到隔壁列去） */
    try {
      var 夹回 = function () {
        ns.forEach(function (n) {
          var p = 坐标[n.id], 范 = 段范围[n.id];
          if (!p || !范) return;
          if (范.手动) { p.x = Math.round(Math.max(8, p.x)); p.y = Math.round(Math.max(范.y1, p.y)); return }
          p.x = Math.round(Math.max(范.x1, Math.min(范.x2, p.x)));
          p.y = Math.round(Math.max(范.y1, p.y));   /* 往下不封顶 */
        });
      };
      /* 弹开 → 夹回段内 → 再弹开：单轮会被列的边界夹回去又贴上 */
      var 不动集 = {};
    /* 用户 2026-10-19：「拖动第一幅图最下面那个导图，第一个导图自动跳下来」——
       那是自动分离在推别的节点。只要图里**有作者手动摆过的节点**，就整张不做自动分离：
       拖动只动被拖的那个，其它一个像素都不许动。 */
    var 有手动位 = false;
    ns.forEach(function (nd) { if (nd && nd.位置 && nd.位置.手动 === true) 有手动位 = true });
      ns.forEach(function (n2) { if (段范围[n2.id] && 段范围[n2.id].手动) 不动集[n2.id] = 1 });
    分离重叠(坐标, 不动集); 夹回();
      /* **补一轮「强制拉满」**：夹回列边界时两边可能又被压到刚好贴着，
         这里只朝一个方向把 B 推到 A 下方，直到留出间隙（或撞到列边界为止）。 */
      /* 用户 2026-10-19：不再「强制拉满」整块分开（那就是弹动的来源）—— 温和分离已经够露出边框 */

    分离重叠(坐标, 不动集); 夹回();
    } catch (e0) {}
    /* **列高按内容自适应**：分支多了就更高；内容矮时也撑住基准高。 */
    var 内容底 = STORY_段顶 + 120;
    Object.keys(坐标).forEach(function (id) { 内容底 = Math.max(内容底, 坐标[id].y + STORY_节点高 + 60) });
    /* **列至少灌满可视高度**：内容矮的时候也要顶到画布底 ——
       用户：「至少布满整个页面，不是到一半就没了」。 */
    var 视口高 = STORY.上次视口高 || 0;
    var 段高高 = Math.max(STORY_段高, 内容底 - STORY_段顶, Math.max(0, 视口高 - STORY_段顶 - 12));
    var 宽 = 走 + 24 + STORY_段宽 + 60;
    /* 用户 2026-10-19：有节点拖到更右边时，画布跟着变宽（不再被裁掉） */
    Object.keys(坐标).forEach(function (id) {
      var p = 坐标[id];
      if (p) 宽 = Math.max(宽, p.x + (Number(p.w) || STORY_节点宽) + 80);
    });
    /* 用户 2026-10-18：画布下面拉不长 —— 这里原来又把高度写死回 STORY_段高（640），
       把上面按视口/内容算出的 段高高 覆盖掉了。现在按「内容底 / 视口高」取大，拖到下面画布会跟着长。 */
    var 高 = Math.max(STORY_段顶 + 段高高 + 46, 视口高);
    return { 宽: 宽, 高: 高, 节点: 应用拖动中(坐标), 段范围: 段范围, 段位: 段位, 段高: 段高高, 段顶: STORY_段顶, 段数: 段s.length, 结构: { 最大X: 宽, 最大Y: 高 } };
  }

  /* ---------- 没有时间轴：退回「按层」的老排法（不逼人一上来就排时间） ---------- */
  var 入边 = {};
  ns.forEach(function (n) { 入边[n.id] = 0 });
  ls.forEach(function (l) { if (入边[l.到] !== undefined) 入边[l.到]++ });
  var 起 = STORY.图.起点;
  if (!起 || !入边.hasOwnProperty(起)) {
    var 零 = ns.filter(function (n) { return 入边[n.id] === 0 });
    起 = (零[0] || ns[0]).id;
  }
  var 层 = {};
  ns.forEach(function (n) { 层[n.id] = 0 });
  for (var 轮 = 0; 轮 < ns.length + 2; 轮++) {
    var 动过 = false;
    ls.forEach(function (l) {
      if (层[l.从] === undefined || 层[l.到] === undefined) return;
      if (l.到 === 起) return;
      if (层[l.到] < 层[l.从] + 1) { 层[l.到] = 层[l.从] + 1; 动过 = true }
    });
    if (!动过) break;
  }
  var 按层 = {};
  ns.forEach(function (n) { (按层[层[n.id]] = 按层[层[n.id]] || []).push(n) });
  var 最密 = 0;
  Object.keys(按层).forEach(function (k) { 最密 = Math.max(最密, 按层[k].length) });
  Object.keys(按层).sort(function (a, b) { return Number(a) - Number(b) }).forEach(function (k) {
    var 列 = 按层[k];
    var 起y = (最密 - 列.length) * STORY_行距 / 2;
    列.forEach(function (n, i) {
      var 默认 = { x: 40 + Number(k) * STORY_层距, y: 40 + 起y + i * STORY_行距 };
      坐标[n.id] = (n.位置 && n.位置.手动 === true && typeof n.位置.x === 'number' && typeof n.位置.y === 'number') ? { x: n.位置.x, y: n.位置.y } : 默认;   /* 非手动/坐标不全：跟着层走（防 NaN） */
    });
  });
  var 层最大值 = 0, 列最密 = 0;
  Object.keys(按层).forEach(function (k) {
    层最大值 = Math.max(层最大值, Number(k));
    列最密 = Math.max(列最密, 按层[k].length);
  });
  var 结构最大X = 40 + 层最大值 * STORY_层距 + STORY_节点宽 + 420;
  var 结构最大Y = 40 + Math.max(1, 列最密) * STORY_行距 + STORY_节点高 + 420;
  ns.forEach(function (n) {
    if (!n.位置 || typeof n.位置.x !== 'number') return;
    var x = Math.max(-120, Math.min(结构最大X, n.位置.x));
    var y = Math.max(-80, Math.min(结构最大Y, n.位置.y));
    if (x !== n.位置.x || y !== n.位置.y) n.位置 = { x: x, y: y };
    if (坐标[n.id]) 坐标[n.id] = { x: x, y: y };
  });
  /* **禁止重叠**（无时间轴那种按层排的也一样） */
  try { 分离重叠(坐标); } catch (e0) {}
  var 宽 = 320, 高 = 260;
  Object.keys(坐标).forEach(function (id) {
    宽 = Math.max(宽, 坐标[id].x + STORY_节点宽 + 60);
    高 = Math.max(高, 坐标[id].y + STORY_节点高 + 60);
  });
  return { 宽: 宽, 高: 高, 节点: 应用拖动中(坐标), 段范围: {}, 段位: {}, 层数: Object.keys(按层).length, 结构: { 最大X: 结构最大X, 最大Y: 结构最大Y } };
}

/* ---------- 画 ---------- */
function 节点类型色(t) {
  if (t === '里程碑') return '#f0c04a';
  if (t === '结局') return '#e0605a';
  if (t === '事件') return '#5fc9a8';
  return '#6f9ed6';
}

/* ============================================================
   **与门汇合 / 分叉点**（2026-10-18 收口：P25 Phase 1.1）
   ------------------------------------------------------------
   用户要的：「与门的两条入边，在目标事件前面合并成一个「⩕ 与门」的标记，
   再由一截短线进事件」；同一个出口分出几条线的地方点一个小圆。
   数据是连线对话框（storymap-linked 的 应用与门）写下的：
     线.门 = '与'、线.与门组 = 同一组 id、线.到 = 同一个目标事件。
   这里全是**纯计算**（桩环境也跑得动），DOM 只负责拼字符串。
   ============================================================ */
function 节点显示宽(p) { return Number(p && p.w) || STORY_节点宽 }

/* 同组 + 同目标、而且画布上真画得出来的入边，按组聚好。
   返回 { 线表: { 线id: 组项 }, 组们: [{ 组, 到, 线们, 点 }] }。 */
function 与门索引() {
  var 按组 = {}, 线表 = {}, 组们 = [];
  try {
    var ls = (typeof 连线们 === 'function') ? 连线们() : [];
    ls.forEach(function (l) {
      if (!l || l.门 !== '与' || !l.与门组) return;
      /* 概念/人物已经移出画布：这类线不画，也别算进与门（不然徽标指向空气） */
      if (typeof 是资料id === 'function' && (是资料id(l.从) || 是资料id(l.到))) return;
      var 组 = 按组[l.与门组] || (按组[l.与门组] = []);
      if (!组.some(function (x) { return x.id === l.id })) 组.push(l);
    });
    Object.keys(按组).forEach(function (gid) {
      var 按到 = {};
      按组[gid].forEach(function (l) { (按到[l.到] = 按到[l.到] || []).push(l) });
      Object.keys(按到).forEach(function (到) {
        var 们 = 按到[到];
        if (们.length < 2) return;      /* 搭档被删了 / 只剩一条：退回普通线，不画半个门 */
        var 组项 = { 组: gid, 到: 到, 线们: 们, 点: null };
        组们.push(组项);
        们.forEach(function (l) { 线表[l.id] = 组项 });
      });
    });
  } catch (e0) {}
  return { 线表: 线表, 组们: 组们 };
}

/* 汇合点：目标左边一小段、垂直居中。
   源节点离得近就自动缩短 —— 汇合点必须在源出口右边，不然线会倒着拐回来。 */
function 合并点(图点, b, 线们) {
  var 汇距 = 30;
  try {
    (线们 || []).forEach(function (l) {
      var a = (图点 || {})[l.从];
      if (!a) return;
      var 间 = b.x - (a.x + 节点显示宽(a));
      if (间 > 0) 汇距 = Math.min(汇距, Math.max(14, 间 - 8));
    });
  } catch (e0) {}
  return { x: Math.round(b.x - Math.max(12, 汇距)), y: Math.round(b.y + STORY_节点高 / 2) };
}

/* 把一条路的**最后一个点**挪到 (x,y)。
   直线段：换端点（直角模式下最后一段本来就是横的，换完还是横的）；
   贝塞尔段：第二个控制点跟着平移，切线方向不变 —— 汇合处不会突然折一下。 */
function 收尾到(d, x, y) {
  var s = String(d == null ? '' : d);
  var m = s.match(/([MLC])([^MLC]*)$/);
  if (!m) return s;
  var 前 = s.slice(0, m.index), 类 = m[1];
  var 数 = m[2].trim().split(/[\s,]+/).filter(function (t) { return t !== '' }).map(Number);
  var 数好 = 数.length > 0 && 数.every(function (n) { return isFinite(n) });
  if (!数好) return s;
  if (类 === 'C' && 数.length === 6) {
    var dx = x - 数[4], dy = y - 数[5];
    var 控x = Math.round((数[2] + dx) * 10) / 10, 控y = Math.round((数[3] + dy) * 10) / 10;
    return 前 + 'C' + 数[0] + ' ' + 数[1] + ', ' + 控x + ' ' + 控y + ', ' + x + ' ' + y;
  }
  if (类 === 'L' && 数.length === 2) return 前 + 'L' + x + ' ' + y;
  return s;
}

/* 路的起点（M 后面那两个数）—— 分叉点靠它找「同一个出口上分出了几条」。 */
function 起点坐标(d) {
  var m = String(d == null ? '' : d).match(/^\s*M\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/);
  return m ? { x: Math.round(Number(m[1])), y: Math.round(Number(m[2])) } : null;
}

/* 分叉点圆点画在哪：从起点沿**第一条出边**的方向往前走 距 px。
   节点右边缘中点上是连接手柄 .st-out（r=7）—— 圆点直接画在起点会盖住它；
   往前走一段既避开手柄，也还在线上（曲线模式头一段切线就是第一段控制点的方向）。 */
function 叉点位置(起点, d) {
  var 起 = { x: Number(起点 && 起点.x) || 0, y: Number(起点 && 起点.y) || 0 };
  var s = String(d == null ? '' : d);
  /* 直线段：M…L…；曲线段：M…C 第一控制点 —— 两种的头一段方向都是「起点 → 下一个点」 */
  var m = s.match(/^\s*M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*[LC]\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/);
  if (!m) return { x: Math.round(起.x), y: Math.round(起.y) };
  var dx = Number(m[3]) - Number(m[1]), dy = Number(m[4]) - Number(m[2]);
  var 长 = Math.sqrt(dx * dx + dy * dy);
  if (!(长 > 0)) return { x: Math.round(起.x), y: Math.round(起.y) };
  var 走 = 16;
  return { x: Math.round(起.x + dx / 长 * 走), y: Math.round(起.y + dy / 长 * 走) };
}

/* 分叉点：同一个起点被 2 条以上出边共用 = 这里真的分叉了；只有一条起点的没意义。 */
function 分叉点们(起点表) {
  var 数 = {}, 果 = [];
  Object.keys(起点表 || {}).forEach(function (id) {
    var p = 起点表[id];
    if (!p) return;
    var k = p.x + ',' + p.y;
    (数[k] = 数[k] || []).push(id);
  });
  Object.keys(数).forEach(function (k) {
    if (数[k].length < 2) return;
    var xy = k.split(',');
    果.push({ x: Number(xy[0]), y: Number(xy[1]), 线们: 数[k] });
  });
  return 果;
}


/* ============================================================
   ELE-005 · 导图灌满高度（纯函数 —— 烟雾测试直接调它）
   ------------------------------------------------------------
   S-03 的老病根：高度是拿**画布自己**的 clientHeight 算的，而画布高度又是
   上一帧算出来的 —— 自己喂自己。缩小一次算一次、下一次再按算出来的高度算，
   于是「以前修过又复原」。
   现在只认外部量：视口高（window.innerHeight）与缩放 k。
     返回 = max(布局基高, 视口高 ÷ k)
   缩得越小（k 越小）→ 返回值越大 → 列底 / 时间轴色带跟着往下延伸。
   ============================================================ */
function 导图灌满高(基高, 视高, k) {
  var 基 = Math.max(0, Number(基高) || 0);
  var 视 = Math.max(0, Number(视高) || 0);
  var 倍 = Math.max(0.4, Math.min(2, Number(k) || 1));
  if (!(倍 > 0)) 倍 = 1;
  return Math.max(基, 视 ? Math.ceil(视 / 倍) : 基);
}

/* ============================================================
   ELE-005 · S-02：把导图页收成「一个容器、一页」
   ------------------------------------------------------------
   作者原话：「往上拉思维导图框后，后面还有另一个界面；刷新后才突然出现。」
   查下来是三件事叠在一起：
     ① #story 里除了本帧的 .st-page 还挂着别的兄弟块（模式条 / 数值面板 /
        上一次渲染留下的块）—— 它们不在行序里，画布一撑就露在下面；
     ② #story 与 #timeline 是两个同位置的 fixed 面板（.params），谁没藏住
        就叠在另一页下层；
     ③ 拉完画布才重画，重画前看到的是旧 DOM —— 所以「刷新后才出现」。
   这里只做收口，不碰任何页面的业务逻辑：
     · #story 的直接子元素只允许本帧的 .st-page 一个：模式条 / 数值面板搬进
       页内顶栏槽（#st-page-toprow），上一帧残留的整页直接摘掉；
     · 当前页是导图时，#timeline 不许同时可见。
   返回：这一次实际搬进/摘掉的节点数（测试用）。0 = 已经是干净的单页。
   ============================================================ */
function 导图收进单页(盒) {
  var 搬 = 0;
  try {
    if (!盒) 盒 = document.getElementById('story');
    if (!盒 || !盒.children) return 0;
    var 槽 = document.getElementById('st-page-toprow');
    var 已知 = { 'st-modebar': 1, 'st-galnum': 1, 'st-galphys': 1 };
    var 见页 = false;
    var 子 = Array.prototype.slice.call(盒.children);
    for (var i = 0; i < 子.length; i++) {
      var c = 子[i];
      if (!c) continue;
      if (c === 槽) continue;
      var 是页 = !!(c.classList && c.classList.contains('st-page'));
      if (是页) {
        if (!见页) { 见页 = true; continue; }        /* 第一个是本帧的 */
        try { 盒.removeChild(c); 搬++; } catch (e1) {}
        continue;
      }
      var id = String(c.id || '');
      if (槽 && 已知[id]) {
        try { if (c.parentNode !== 槽) { 槽.appendChild(c); 搬++; } } catch (e2) {}
        continue;
      }
      /* 上一帧漏出来的行块 / 浮层（不在行序里的）：摘掉，别让它当「另一个界面」 */
      if (c.classList && (c.classList.contains('st-wrap') || c.classList.contains('st2-mid') || c.classList.contains('st2-axisrow'))) {
        try { 盒.removeChild(c); 搬++; } catch (e3) {}
      }
    }
    var 模 = '';
    try { 模 = (typeof STATE !== 'undefined' && STATE) ? String(STATE.mode || '') : '' } catch (e4) {}
    if (模 === 'story') {
      var 时 = document.getElementById('timeline');
      if (时 && String(时.className || '').indexOf('hidden') < 0) 时.className = 'params hidden';
    }
  } catch (e0) { return 搬 }
  return 搬;
}
try { if (typeof window !== 'undefined') window.导图收进单页 = 导图收进单页; } catch (eW单) {}

/* ============================================================
   ELE-005 · 时间轴跟着画布横滚（只绑一次）
   ------------------------------------------------------------
   时间轴行是独立一行、可横向滚（.st-axisscroll）。画布按 k 缩放后横滚，
   轴条按「画布 scrollLeft ÷ k」跟过去 —— 作者横向平移时，"哪一列对哪一段"
   不会突然错开。近似同步（段宽是作者自己的段缩，不是 k），偏移小于 2px 不动。
   ============================================================ */
function 绑轴窗同步() {
  try {
    var 盒 = document.getElementById('st-canvas');
    var 轴 = document.querySelector('#story .st2-axisrow .st-axisscroll');
    if (!盒 || !轴 || !盒.addEventListener || 盒.__绑轴窗) return false;
    盒.__绑轴窗 = true;
    盒.addEventListener('scroll', function () {
      try {
        var k = ((typeof 缩放倍数 === 'function') ? 缩放倍数() : 1) || 1;
        var 最 = Math.max(0, (Number(轴.scrollWidth) || 0) - (Number(轴.clientWidth) || 0));
        var 目 = Math.max(0, Math.min(最, Math.round((Number(盒.scrollLeft) || 0) / k)));
        if (Math.abs((Number(轴.scrollLeft) || 0) - 目) > 2) 轴.scrollLeft = 目;
      } catch (e1) {}
    }, { passive: true });
    return true;
  } catch (e) { return false }
}
function renderStorymap() {
  /* 用户 2026-10-19：重画/换选中节点时**不许带着页面跳** ——
     右栏内容一换高度就变，浏览器的滚动锚定会把整页往上/下顶（看成一跳）。
     这里在渲染前记下页面与右栏的滚动位置，渲染后原样恢复。 */
  var __滚存 = null;
  try {
    var __参盒 = document.querySelector('.params') || document.body;
    __滚存 = {
      winY: window.scrollY || 0, winX: window.scrollX || 0,
      参Y: __参盒 ? (__参盒.scrollTop || 0) : 0,
      侧Y: (function () { var b = document.querySelector('#story .st-side'); return b ? (b.scrollTop || 0) : 0 })()
    };
  } catch (eS0) {}
  /* ============================================================
     **拖拽期间绝不重画**（用户实测：按住节点/连线一移动，缩放就弹回 100%）
     ------------------------------------------------------------
     mousedown 只记录起点；mousemove 只改被拖元素的 transform；
     松手（mouseup）落库之后才允许重画。这里再兜一道：
     异步定时器（存盘回调 / 灌满时间轴 / 补满）也可能在拖动中触发重画。
     ============================================================ */
  if (STORY.拖动 || STORY.平移 || (typeof 导图在拉线 !== 'undefined' && 导图在拉线)) return;
  var 盒 = document.getElementById('story');
  /* 重画时清掉上一帧的「点击改这条线」浮标，别让它挂在页面上不消失。 */
  try { var 旧线提示 = document.getElementById('st-edge-tip'); if (旧线提示 && 旧线提示.parentNode) 旧线提示.parentNode.removeChild(旧线提示) } catch (eTip) {}
  if (typeof 画模式条 === 'function') 画模式条();
  if (!盒) return;
  /* ELE-005：新布局只在 #story.st-ui2 下生效 —— 提高选择器特异性，旧规则一行不动，随时能摘 */
  try { if (盒.classList) 盒.classList.add('st-ui2') } catch (eUi) {}
  if (!STORY.图) {
    if (STORY.坏) {
      盒.innerHTML = '<div class="st-wrap"><div class="st-empty">读取失败：' + esc(STORY.坏) +
        '<br><button type="button" class="rbtn" data-story-load-retry>重新读取</button></div></div>';
      盒.querySelector('[data-story-load-retry]').onclick = function () { 载入导图(true); };
      return;
    }
    盒.innerHTML = '<div class="st-wrap"><div class="st-empty">正在读导图…</div></div>';
    if (!STORY.载入中) 载入导图(true);
    return;
  }
  if (typeof 导图扫影响 === 'function') 导图扫影响();
  if (typeof 导图载入变量表 === 'function' && !STORY.变量表 && !STORY.问过变量表) { STORY.问过变量表 = true; 导图载入变量表(true); }
  /* 重画之前记住滚动位置 —— 拉列宽/锁节点都会整块重画，
     不保住的话视图每次都跳回左上角（用户会以为「一拉就乱」）。 */
  var 旧盒 = document.getElementById('st-canvas');
  var 旧滚 = 旧盒 ? { l: 旧盒.scrollLeft, t: 旧盒.scrollTop } : null;
  /* 手动拖滚动条 / 平移过之后，STORY.视图 可能比 DOM 旧 —— 以重画前的真实滚动位置为准。 */
  if (旧滚 && 旧盒.__当前视图 === STORY.视图 && 旧盒.clientWidth && 旧盒.clientHeight) {
    if (!STORY.视图 || typeof STORY.视图 !== 'object') STORY.视图 = { k: 1, x: 0, y: 0 };
    STORY.视图.x = Number(旧滚.l) || 0;
    STORY.视图.y = Number(旧滚.t) || 0;
  }
  STORY.上次视口高 = 旧盒 ? 旧盒.clientHeight : 0;
  var L = 布局();
  var 锁数 = 节点们().filter(function (n) { return STORY.锁 && STORY.锁[n.id]; }).length;
  var 总 = 节点们().length;

  var 表头y = STORY_段顶 - STORY_表头;
  /* 用户 2026-10-19：节点多时的性能优化 —— **只画视野内**（大图才开）。
     视野按「画布滚动位置 ÷ 缩放」换算成布局坐标，外扩 600px 缓冲；
     选中节点永远画；连线两端都在外面才跳过。这样几千个节点也只画几十个。 */
  var 视口 = null;
  try {
    var 节点数0 = 节点们().length;
    var 盒V0 = document.getElementById('st-canvas');
    /* 用户 2026-10-19：**只在拖动期间裁剪**！
       平时（滚动画布、平移、正常看）必须整张画 —— 否则滚动到没画过的区域就是一片空白。 */
    var 拖动中0 = !!STORY.拖动中;
    if (拖动中0 && 节点数0 > 120 && 盒V0 && 盒V0.clientWidth > 200 && 盒V0.clientHeight > 100) {
      var kV0 = 缩放倍数() || 1;
      视口 = {
        x1: (盒V0.scrollLeft || 0) / kV0 - 800,
        y1: (盒V0.scrollTop || 0) / kV0 - 800,
        x2: ((盒V0.scrollLeft || 0) + 盒V0.clientWidth) / kV0 + 800,
        y2: ((盒V0.scrollTop || 0) + 盒V0.clientHeight) / kV0 + 800
      };
    }
  } catch (eV0) { 视口 = null; }
  var 点可见 = function (p) {
    if (!视口 || !p) return true;
    var w = Number(p.w) || STORY_节点宽;
    return !(p.x + w < 视口.x1 || p.x > 视口.x2 || p.y + STORY_节点高 < 视口.y1 || p.y > 视口.y2);
  };
  var 节点可见 = function (nd) {
    if (!视口 || !nd) return true;
    if (String(STORY.选中) === String(nd.id)) return true;
    return 点可见(L.节点[nd.id]);
  };
  var 线可见 = function (l) {
    if (!视口 || !l) return true;
    return 点可见(L.节点[l.从]) || 点可见(L.节点[l.到]);
  };
  /* 安全网：算出来一个都看不见 → 说明视口算错了，直接放弃裁剪（宁可慢也不黑屏） */
  try {
    if (视口) {
      var 可见数0 = 节点们().filter(function (nd) { return !是资料节点(nd) && 节点可见(nd) }).length;
      if (可见数0 === 0) 视口 = null;
    }
  } catch (eSafe) { 视口 = null; }
  var 画带 = Object.keys(L.段位 || {}).sort(function (a, b) { return L.段位[a].i - L.段位[b].i }).map(function (k) {
    var 位 = L.段位[k];
    var 时间文 = (位.起 || 位.止) ? ((位.起 || '') + (位.止 ? (' ~ ' + 位.止) : '')) : '';
    return '<g class="st-band">' +
      /* 表头：时间写在这儿（像表格的列标题） */
      '<rect class="st-bandhead" x="' + 位.x + '" y="' + 表头y + '" width="' + 位.w + '" height="' + (STORY_表头 - 8) + '" rx="8"></rect>' +
      '<text class="st-bandname" x="' + (位.x + 10) + '" y="' + (表头y + 17) + '"><title>' + storyEsc(位.名) + '</title>' + storyEsc(段名显示(位.名, 位.i, 位.w) + (位.绝对 ? ' 📌' : '')) + '</text>' +
      (时间文 && 段名模式() !== 'short' ? '<text class="st-bandtime" x="' + (位.x + 10) + '" y="' + (表头y + 31) + '">' + storyEsc(时间文) + '</text>' : '') +
      /* 列底：整列的底色（很淡，但每列不一样） */
      '<rect class="st-bandbody" data-band="' + storyEsc(k) + '" x="' + 位.x + '" y="' + STORY_段顶 + '" width="' + 位.w + '" height="' + (L.段高 || STORY_段高) + '" fill="' + 位.色 + '"></rect>' +
      /* 右边那条：拖它改列宽 */
      '<rect class="st-wd" data-segwd="' + storyEsc(k === '' ? '' : k) + '" x="' + (位.x + 位.w - 8) + '" y="' + 表头y + '" width="16" height="' + ((L.段高 || STORY_段高) + STORY_表头 - 8) + '" rx="4">' +
        '<title>拖我改这一列的宽度</title></rect>' +
      '</g>';
  }).join('');
  /* ============================================================
     **未排时间区（task-24）**
     ------------------------------------------------------------
     早先这里只有一条红虚线 + 一句话；作者看不出「那是可以往里拖的地方」。
     现在画成一块**虚线框 + 浅底色**的区域：标题写清数量，下面一句
     「拖进左边时间段」。它**不是时间段**：没有表头色带、不限制拖动，
     节点想放哪就放哪（拖进某一段会问要不要改词条时间）。
     一个未排事件都没有时整块隐藏 —— 画布上不留空框。
     ============================================================ */
  var 未排提示 = (function () {
    var 未排们 = 节点们().filter(function (n) { return !(n.时间 && n.时间.段 && (L.段位 || {})[n.时间.段]) && !(n.时间 && n.时间.任意) });
    var 任意们 = 节点们().filter(function (n) { return !!(n.时间 && n.时间.任意) });
    var 有段 = Object.keys(L.段位 || {}).length > 0;
    var 末右 = 0;
    Object.keys(L.段位 || {}).forEach(function (k) { var p = L.段位[k]; if (p) 末右 = Math.max(末右, p.x + p.w) });
    var 区x = Math.round(有段 ? (末右 + 14) : 24);
    var 区宽 = Math.round(STORY_段宽 + 20);
    var 区y = STORY_段顶 - STORY_表头 + 4;
    var 区高 = Math.round((L.段高 || STORY_段高) + STORY_表头 - 8);
    var 任意句 = 任意们.length ? ('任何时间都能触发（' + 任意们.length + ' 个）—— 时间栏写了 ∞ 的事件，不进任何时间段') : '';
    if (未排们.length && 有段) {
      return '<g class="st-unseated">' +
        '<rect class="st-unseated-box" x="' + 区x + '" y="' + 区y + '" width="' + 区宽 + '" height="' + 区高 + '" rx="14" stroke-dasharray="8 6">' +
          '<title>这些事件没排进任何时间段。它们不是「一段时间」，拖进左边的某一列就行（拖进去会问你要不要改词条时间）。</title></rect>' +
        '<text class="st-unseated-title" x="' + (区x + 14) + '" y="' + (区y + 22) + '">未排时间（' + 未排们.length + '）</text>' +
        '<text class="st-unseated-hint" x="' + (区x + 14) + '" y="' + (区y + 39) + '">拖进左边时间段</text>' +
        (任意句 ? '<text class="st-unseated-any" x="' + (区x + 14) + '" y="' + (区y + 区高 - 12) + '">' + storyEsc(任意句) + '</text>' : '') +
        '</g>';
    }
    if (任意句) {
      return '<g class="st-unseated">' +
        '<text class="st-unseated-any" x="' + 区x + '" y="' + (STORY_段顶 - 12) + '">' + storyEsc(任意句) + '</text>' +
        '</g>';
    }
    return '';
  })();
  /* ============================================================
     **连线怎么走（2026-10-16 重写）**
     ------------------------------------------------------------
     原来只有一种走法：源的右边 → 目标的左边，而且 x 方向写死用 STORY_节点宽。
     节点宽度现在跟着列宽变（140~260）→ 端点全部错位；同列的线（上下两个事件）
     和「时间倒流」的线（往左指）更是横穿整张图。

     现在分三种：同列竖着连 / 向后从上方绕一条道 / 常规右→左贝塞尔。
     端点一律用每个节点自己的宽度。
     ============================================================ */
  var 取宽 = function (p) { return Number(p && p.w) || STORY_节点宽 };
  var 绕道号 = 0;
  function 连线路径(a, b, 线) {
    var aw = 取宽(a), bw = 取宽(b), h = STORY_节点高;
    /* **画法可切**（用户：「有个选项，直线型（只有横线和竖线，拐角都是 90 度，
       条理会变得非常明晰），曲线就是现在这样子」）。
       STORY.直线 存在图里，跟着工程走。 */
    var 直 = !!STORY.直线;
    if (Math.abs(a.x - b.x) < 6) {                       /* 同列：竖着连 */
      var sx = a.x + aw / 2, sy = a.y + (a.y <= b.y ? h : 0);
      var ex = b.x + bw / 2, ey = b.y + (a.y <= b.y ? 0 : h);
      if (直) return { d: 'M' + sx + ' ' + sy + ' L' + ex + ' ' + ey, mx: (sx + ex) / 2, my: (sy + ey) / 2, 反向: false };
      var 弯 = Math.max(26, Math.abs(ey - sy) * 0.45) * (a.y <= b.y ? 1 : -1);
      return { d: 'M' + sx + ' ' + sy + ' C' + sx + ' ' + (sy + 弯) + ', ' + ex + ' ' + (ey - 弯) + ', ' + ex + ' ' + ey,
               mx: (sx + ex) / 2, my: (sy + ey) / 2, 反向: false };
    }
    if (b.x + bw <= a.x + 6) {                            /* 向后（时间倒流）：上方绕道 —— 本来就是直角 */
      var 道 = Math.min(a.y, b.y) - 46 - (绕道号++ % 3) * 20;
      var s1 = a.x + aw / 2, e1 = b.x + bw / 2;
      return { d: 'M' + s1 + ' ' + a.y + ' L' + s1 + ' ' + 道 + ' L' + e1 + ' ' + 道 + ' L' + e1 + ' ' + b.y,
               mx: (s1 + e1) / 2, my: 道 - 10, 反向: true };
    }
    var x1 = a.x + aw, y1 = a.y + h / 2, x2 = b.x, y2 = b.y + h / 2;   /* 常规 */
    if (直) {
      /* 同源多出边：先走一段公共干线（出口往右 30px），再分叉 —— 看起来是一根线分开，不是几条散线。 */
      var 同源 = [];
      try {
        var 全边 = (typeof 连线们 === 'function') ? 连线们() : [];
        同源 = 全边.filter(function (x) {
          if (!x || x.从 !== a.id) return false;
          if (typeof 是资料id === 'function' && 是资料id(x.到)) return false;
          return true;
        });
      } catch (e0) {}
      if (同源.length > 1) {
        var 序0 = 0;
        for (var si = 0; si < 同源.length; si++) if (线 && 同源[si].id === 线.id) { 序0 = si; break; }
        /* 干线不能越过目标的左边缘（目标被虚拟成汇合点时距离会很短） */
        var 干 = Math.max(Math.round(x1 + 6), Math.min(Math.round(x1 + 30 + 序0 * 7), Math.round(x2 - 14)));
        return { d: 'M' + x1 + ' ' + y1 + ' L' + 干 + ' ' + y1 + ' L' + 干 + ' ' + y2 + ' L' + x2 + ' ' + y2,
                 mx: 干, my: (y1 + y2) / 2 - 8, 反向: false };
      }
      /* 直角走法：先横出去 → 竖着走 → 横着进。只有横线和竖线。 */
    /* **走道贴着目标**（用户：「尽量从同一个地方穿入穿出，不要七拐八拐」）：
       所有射进同一个节点的线，竖直段都落在它左边不远处 —— 看起来就是一束，
       而不是每条各走各的、互相交叉。 */
    var 中 = Math.round(Math.min(x2 - 26, Math.max(x1 + 26, (x1 + x2) / 2)));
      return { d: 'M' + x1 + ' ' + y1 + ' L' + 中 + ' ' + y1 + ' L' + 中 + ' ' + y2 + ' L' + x2 + ' ' + y2,
               mx: 中, my: (y1 + y2) / 2 - 8, 反向: false };
    }
    var dx = Math.max(44, (x2 - x1) * 0.5);
    return { d: 'M' + x1 + ' ' + y1 + ' C' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2,
             mx: (x1 + x2) / 2, my: (y1 + y2) / 2 - 8, 反向: false };
  }
  /* 与门：同组、同目标的入边在目标前汇成一个「⩕ 与门」，再由一截短线进目标。
     索引先算一遍（画线 / 画门 / 分叉点共用同一份）。 */
  var 门索引 = 与门索引();
  /* 汇合点先算好：画线 / 画门 / 标签避让共用同一个点 */
  门索引.组们.forEach(function (组) {
    var b0 = L.节点[组.到];
    if (b0) 组.点 = 合并点(L.节点, b0, 组.线们);
  });
  /* **标签层：不再塞在线组里。**
     线画在节点下层（不然会横穿节点），标签如果跟着线走也会被节点盖住 ——
     实测「调令递上去…」整条被节点盖掉，只剩中间一小截。
     现在标签统一画到节点之后，并且先避让节点 / 与门徽标 / 已放标签。 */
  var 节点框们 = [];
  节点们().forEach(function (n) {
    if (typeof 是资料节点 === 'function' && 是资料节点(n)) return;
    var p2 = L.节点[n.id];
    if (!p2) return;
    节点框们.push({ x: p2.x, y: p2.y, w: 取宽(p2), h: STORY_节点高 });
  });
  var 已占框 = [];
  门索引.组们.forEach(function (组) {
    if (!组.点) return;
    /* 与门徽标（汇合点上方的小胶囊）也算障碍 */
    已占框.push({ x: 组.点.x - 28, y: 组.点.y - 36, w: 56, h: 19 });
  });
  function 框相撞(a, b) {
    return !(a.x + a.w <= b.x + 3 || b.x + b.w <= a.x + 3 || a.y + a.h <= b.y + 3 || b.y + b.h <= a.y + 3);
  }
  function 字宽估(s0, 号) {
    s0 = String(s0 == null ? '' : s0);
    var w = 0;
    for (var i = 0; i < s0.length; i++) {
      var c = s0.charCodeAt(i);
      if (c === 0xfe0f || c === 0x200d) continue;
      w += (c >= 0x2e80) ? 号 : ((c >= 0x41 && c <= 0x5a) ? 号 * 0.68 : 号 * 0.55);
    }
    return w;
  }
  function 标签框(x, y, 宽, 高) { return { x: x - 宽 / 2, y: y - 14, w: 宽, h: 高 }; }
  function 放标签(路, 文本们, a, b, 门项) {
    var 号 = 12, 宽 = 0;
    文本们.forEach(function (t) { 宽 = Math.max(宽, 字宽估(t, 号)); });
    宽 = Math.min(760, 宽) + 14;
    var 行 = Math.max(1, 文本们.length);
    var 高 = 号 + 4 + (行 - 1) * 15;
    /* 与门的线很短，标签放中点上会盖住汇合徽标 → 统一挂到源事件上方 */
    var 基x = 门项 ? (a.x + 取宽(a) / 2) : 路.mx;
    var 基y = 门项 ? (a.y - 12) : 路.my;
    var 顶 = Math.min(a.y, b.y), 底 = Math.max(a.y + STORY_节点高, b.y + STORY_节点高);
    var 候选 = [
      { x: 基x, y: 基y },
      { x: 基x, y: 基y - 22 },
      { x: 基x, y: 基y + 32 },
      { x: 基x, y: 基y - 44 },
      { x: 基x, y: 基y + 54 },
      { x: 路.mx, y: Math.round(顶 - 8 - ((行 - 1) * 15 + 4)) },
      { x: 路.mx, y: Math.round(底 + 20) }
    ];
    var 选 = 候选[0], 最少 = 1e9;
    for (var i = 0; i < 候选.length; i++) {
      var 框 = 标签框(候选[i].x, 候选[i].y, 宽, 高);
      var 数 = 0, j;
      for (j = 0; j < 节点框们.length; j++) if (框相撞(框, 节点框们[j])) 数++;
      for (j = 0; j < 已占框.length; j++) if (框相撞(框, 已占框[j])) 数++;
      if (数 < 最少) { 最少 = 数; 选 = 候选[i]; }
      if (数 === 0) break;
    }
    已占框.push(标签框(选.x, 选.y, 宽, 高));
    return 选;
  }
  var 起点表 = {};
  var 路表 = {};
  var 标签层 = [];
  var 画线 = 连线们().map(function (l) {
    if (视口 && !线可见(l)) return '';
    var a = L.节点[l.从], b = L.节点[l.到];
    if (!a || !b) return '';
    /* 概念/人物已移出画布：连到它们的线也不画（不然箭头指向空气）。这种线体检会报黄，可一键断掉。 */
    if (typeof 是资料id === 'function' && (是资料id(l.从) || 是资料id(l.到))) return '';
    var 路 = 连线路径(a, b, l);
    var 门项 = 门索引.线表[l.id] || null;
    if (门项) {
      /* **入边一律停在汇合点。** 常规入边拿「虚拟目标」重算一遍（直角/曲线都保持原风格）；
         同列 / 往回指的本就走竖线或上方绕道，重算会变怪 —— 只把收尾那一截挪过去。 */
      var 汇 = 门项.点 || (门项.点 = 合并点(L.节点, b, 门项.线们));
      var 同列 = Math.abs(a.x - b.x) < 6, 反向线 = (b.x + 取宽(b) <= a.x + 6);
      if (同列 || 反向线) 路 = { d: 收尾到(路.d, 汇.x, 汇.y), mx: 路.mx, my: 路.my, 反向: 路.反向 };
      else 路 = 连线路径(a, { x: 汇.x, y: 汇.y - STORY_节点高 / 2, w: 1 }, l);
    }
    路表[l.id] = 路;
    var 起点 = 起点坐标(路.d);
    if (起点) 起点表[l.id] = 起点;
    var 选 = STORY.选中 === l.id, 锁 = !!l.锁定;
    var 角标 = [];
    if (l.涉及变量 && l.涉及变量.length) 角标.push('变量 ' + l.涉及变量.length);
    if (l.ejs) 角标.push('EJS');
    if (l.不满足 === '灰显') 角标.push('灰显');
    if (l.错过型) 角标.push('错过型');
    /* 汇进与门的线不再各画箭头、也不在线上重复「⩕ 与门」—— 那个标记归汇合点上的徽标 */
    var 门标 = (l.门 === '与' && !门项) ? '⩕ 与门 · ' : '';
    var 标题 = 门标 + (l.选项 || '') + (typeof 导图线尾标 === 'function' ? 导图线尾标(l) : (路.反向 ? ' ↩回到过去' : ''));
    var 次标纯 = String(l.判断类型) + (角标.length ? ' · ' + 角标.join(' · ') : '');
    var 次标混 = (typeof 导图线标注 === 'function' ? 导图线标注(l) : '');
    var 次标全 = 次标纯 + String(次标混 || '').replace(/<[^>]*>/g, '');
    var 文本们 = [标题, 次标全];
    if (锁) 文本们.push('🔒 不许改');
    var 位 = 放标签(路, 文本们, a, b, !!门项);
    /* 标签单独成层（见上面「标签层」说明）—— 只在这个组上挂 data-edge-label，悬停线时由 绑画布 点亮 */
    标签层.push('<g class="st-edge-label' + (选 ? ' on' : '') + (l.存疑 ? ' un' : '') + (l.门 === '与' ? ' andgate' : '') + '" data-edge-label="' + storyEsc(l.id) + '" data-mx="' + Math.round(路.mx) + '" data-my="' + Math.round(路.my) + '">' +
      '<text x="' + 位.x + '" y="' + 位.y + '" text-anchor="middle" class="st-elabel">' + storyEsc(标题) + '</text>' +
      '<text x="' + 位.x + '" y="' + (位.y + 15) + '" text-anchor="middle" class="st-ebadge">' + storyEsc(次标纯) + 次标混 + '</text>' +
      (锁 ? '<text x="' + 位.x + '" y="' + (位.y + 30) + '" text-anchor="middle" class="st-elock">🔒 不许改</text>' : '') +
      '</g>');
    return '<g class="st-edge' + (门项 ? ' merged' : '') + (l.门 === '与' ? ' andgate' : '') + (选 ? ' on' : '') + (锁 ? ' locked' : '') + (l.存疑 ? ' un' : '') + (路.反向 ? ' back' : '') + '" data-mx="' + Math.round(路.mx) + '" data-my="' + Math.round(路.my) + '" data-edge="' + storyEsc(l.id) + '">' +
    /* 鼠标停在线上：原生提示告诉你**这个颜色是什么意思**（说人话版）。 */
    '<title>' + storyEsc((typeof 线色说明 !== 'undefined' && 线色说明[l.判断类型]) || (l.判断类型 + '型连线')) +
      (l.选项 ? '（这条线：' + storyEsc(l.选项) + '）' : '') + '　点一下固定显示，再点取消。' + '</title>' +
      /* **命中带在下面、可见线在上面**：宽 18px 的透明线让「很难点到」消失。 */
      '<path class="st-ehit" d="' + 路.d + '" stroke="transparent" stroke-width="18" fill="none" stroke-linecap="round"></path>' +
      '<path class="st-eline" d="' + 路.d + '" stroke="' + storyColor(l.判断类型) + '" fill="none" stroke-width="' + (选 ? 3.5 : 2.2) + '"' +
      (锁 ? '' : ' stroke-dasharray="7 5"') + '></path>' +
      /* **常驻的小铅笔**：不悬停也看得出「这条线能点开改」。悬停时变亮、线加粗发光。 */
      '<g class="st-edge-pen" transform="translate(' + 位.x + ',' + (位.y - 19) + ')" aria-hidden="true">' +
        '<circle r="8.5"></circle><text y="0.5">✎</text></g>' +
      '</g>';
  }).join('');

  /* ---------- 与门徽标：两条入边 → 汇合点（小圆点 + ⩕ 与门 小徽标）→ 一截短线进目标 ---------- */
  var 画门 = 门索引.组们.map(function (组) {
    var b = L.节点[组.到];
    if (!b) return '';
    var 汇 = 组.点 || (组.点 = 合并点(L.节点, b, 组.线们));
    var 目 = 找节点(组.到) || {};
    var 说们 = 组.线们.map(function (l) {
      var t = String(l.条件说明 || l.条件 || '').trim();
      return (l.选项 ? ('「' + l.选项 + '」：') : '') + ((t && t !== '无条件') ? t : '无条件');
    });
    var 门槛说 = (目.门槛 && 目.门槛.说明) ? String(目.门槛.说明) : '';
    var 提 = '与门：这 ' + 组.线们.length + ' 条入边要同时满足才进「' + String(目.标题 || 组.到) + '」。' +
      String.fromCharCode(10) + 说们.join(String.fromCharCode(10)) +
      (门槛说 ? (String.fromCharCode(10) + '合并条件：' + 门槛说) : '') +
      String.fromCharCode(10) + '（点这里看其中一条线的条件；要改搭档就点那条线）';
    return '<g class="st-gate" data-gate="' + storyEsc(组.组) + '" data-gate-to="' + storyEsc(组.到) + '" data-gate-n="' + 组.线们.length + '" data-edge="' + storyEsc(组.线们[0].id) + '">' +
      '<title>' + storyEsc(提) + '</title>' +
      '<circle class="st-gate-hit" cx="' + 汇.x + '" cy="' + 汇.y + '" r="18"></circle>' +
      '<path class="st-gate-stub" d="M' + 汇.x + ' ' + 汇.y + ' L' + Math.round(b.x) + ' ' + 汇.y + '" marker-end="url(#st-arrow-gate)"></path>' +
      '<circle class="st-gate-dot" cx="' + 汇.x + '" cy="' + 汇.y + '" r="5"></circle>' +
      /* **小徽标放在汇合点正上方**：不压短线箭头，也不压两边的节点。
         这里不再用一条独立文字，避免它和连线标签在窄缝里叠字（截图里踩过）。 */
      '<g class="st-gate-badge" transform="translate(' + 汇.x + ',' + (汇.y - 27) + ')">' +
        '<rect x="-27" y="-9" width="54" height="18" rx="9"></rect>' +
        '<text x="0" y="4" text-anchor="middle">⩕ 与门</text>' +
      '</g>' +
      '</g>';
  }).join('');

  /* ---------- 分叉点：同一个出口分出 2 条以上线时才点一个小圆 ---------- */
  var 叉点们 = 分叉点们(起点表);
  var 画分叉 = 叉点们.map(function (点) {
    /* **小圆点沿线往前走 16px**：节点的右边缘中点是连接手柄 .st-out（r=7），
       点画在原点上会把手柄盖掉；往前走一段既压不到手柄，也还落在线上。
       方向取该出口第一条线的第一段（直线模式是横/竖线；曲线模式头一段切线也是同一方向）。 */
    var 线0 = 点.线们[0];
    var 位 = 叉点位置(点, 路表[线0] ? 路表[线0].d : '');
    return '<g class="st-fork" data-fork-n="' + 点.线们.length + '" data-fork-at="' + 位.x + ',' + 位.y + '">' +
      '<circle cx="' + 位.x + '" cy="' + 位.y + '" r="4.5"></circle>' +
      '<title>分叉点：这个事件从这个出口分出 ' + 点.线们.length + ' 条走法</title>' +
      '</g>';
  }).join('');

  var 画点 = 节点们().filter(function (n) { return !是资料节点(n) && (!视口 || 节点可见(n)); }).map(function (n) {
    var p = L.节点[n.id];
    if (!p) return '';
    var 节宽 = Number(p.w) || STORY_节点宽;
    var 窄 = 节宽 < 176;                 /* 太窄就只留标题，别硬塞三行 */
    var 能放 = Math.max(4, Math.floor((节宽 - 34) / 14));   /* 中文大概 14px 一个字 */
    var 标题 = String(n.标题 || '');
    var 标题显 = 标题.length > 能放 ? (标题.slice(0, Math.max(1, 能放 - 1)) + '…') : 标题;
    var 锁 = !!STORY.锁[n.id];
    var 选 = STORY.选中 === n.id;
    var 上 = 上游闭包(n.id);
    var 上游数 = Object.keys(上).length - 1;
    var 任意 = !!(n.时间 && n.时间.任意);
    var 没时间 = !(n.时间 && n.时间.段);
    var 板 = 节点板块(n);
    /* 形状也能一眼分辨板块（用户 2026-10-18：「事件维持方框，概念变成椭圆或其他合适的」）
       事件/人物/其它 = 方框（圆角 12）；概念 = 胶囊（两端半圆的椭圆感）。 */
    var 是概念 = /概念|concept/i.test(String(板));
    var 亮 = STORY.高亮类 && 板 === STORY.高亮类;
    /* task-25：支线节点不显示「起点区 / 上游 N」—— 它的入口是锚点，不是连线 */
    var 元2文 = 任意 ? '🕐 任何时间都能触发' : (没时间 ? '⏳ 时间未定' : storyEsc(锁 ? ('🔒 已锁' + (!窄 && 上游数 > 0 ? '（上游 ' + 上游数 + ' 个）' : '')) : (上游数 > 0 ? '上游 ' + 上游数 + ' 个' : '起点区')));
    try {
      if (typeof 是支线节点 === 'function' && 是支线节点(n)) {
        var 支数 = (typeof 支线数据 === 'function') ? 支线数据(n) : null;
        var 锚数 = (支数 && Array.isArray(支数.锚点)) ? 支数.锚点.length : 0;
        元2文 = '📌 支线 · ' + (锚数 ? ('等 ' + 锚数 + ' 个锚点解锁') : (支数 && 支数.独立 ? '独立支线' : '缺锚点'));
        if (锁) 元2文 = '🔒 已锁 · ' + 元2文;
      }
    } catch (eMeta) {}
    return '<g class="st-node st-b-' + 板 + (亮 ? ' is-hl' : '') + (锁 ? ' locked' : '') + (选 ? ' on' : '') + ((没时间 && !任意) ? ' 未排' : '') + (任意 ? ' 任意' : '') + (n.新增 ? ' 新增' : '') + ((typeof 是支线节点 === 'function' && 是支线节点(n)) ? ' st-side-line' : '') + '" data-node="' + storyEsc(n.id) + '" transform="translate(' + p.x + ',' + p.y + ')">' +
      '<rect width="' + 节宽 + '" height="' + STORY_节点高 + '" rx="' + (是概念 ? Math.round(STORY_节点高 / 2) : 12) + '"></rect>' +
      '<rect class="st-typebar" width="6" height="' + (STORY_节点高 - (是概念 ? 22 : 16)) + '" x="' + (是概念 ? 18 : 8) + '" y="' + (是概念 ? 11 : 8) + '" rx="3" fill="' + 节点类型色(n.类型) + '"></rect>' +
      '<text class="st-title" x="22" y="28">' + storyEsc(标题显) + '</text>' +
      (窄 ? '' : '<text class="st-meta" x="22" y="48">' + storyEsc((n.类型 || '') + (n.人物 && n.人物.length ? ' · ' + n.人物.length + ' 人' : '')) + '</text>') +
      '<text class="st-meta2" x="22" y="' + (窄 ? 48 : 65) + '">' + storyEsc(元2文) + '</text>' +
      /* ============================================================
         **锁在右上角，只有点它才锁/解锁**（用户：「每一个导图的锁要做到右上角，
         一个比较明显的地方，要有个锁的标志。只有明确点这个锁才能锁住或解锁，
         判定范围不要太小，而且也要制作者能看出自己鼠标放在锁上了，有个简单的动画效果，
         不然现在，我一点导图就自动解锁或锁住，都不能查看了。」）
         ------------------------------------------------------------
         所以：点节点 = **看详情**（不再锁）；锁 = 右上角那个 26px 的圆 + 里面一个锁图标，
         外面再套一个更大的透明圈，判定范围整个 40px。
         ============================================================ */
      '<g class="st-lockbtn' + (锁 ? ' on' : '') + '" data-lock="' + storyEsc(n.id) + '">' +
        '<circle class="st-lockhit" cx="' + (节宽 - 20) + '" cy="20" r="20"></circle>' +
        '<circle class="st-lockring" cx="' + (节宽 - 20) + '" cy="20" r="13"></circle>' +
        '<text class="st-lockicon" x="' + (节宽 - 20) + '" y="25" text-anchor="middle">' + (锁 ? '🔒' : '🔓') + '</text>' +
      '</g>' +
      (typeof 导图节点标注 === 'function' ? 导图节点标注(n) : '') +
      (typeof 导图节点出口 === 'function' ? 导图节点出口(n, 节宽) : '') +
      (typeof 支线节点角标 === 'function' ? 支线节点角标(n, 节宽) : '') +
      (typeof 机会点节点标记 === 'function' ? 机会点节点标记(n, 节宽) : '') +
      '</g>';
  }).join('');

  /* 与门的短接线用金色箭头（不属于任何一种判断类型，单独一支 marker）；
     普通连线的箭头另画一层（见下面 画箭头），避免被节点描边 / 体检光晕裁掉。 */
  var 箭头 = STORY_TYPE_ORDER.map(function (t) {
    return '<marker id="st-arrow-' + storyEsc(t) + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
      '<path d="M0 0 L10 5 L0 10 z" fill="' + storyColor(t) + '"></path></marker>';
  }).join('') + '<marker id="st-arrow-gate" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="#b07a1e"></path></marker>';

  /* **箭头单独一层、画在节点之后。**
     节点是后画的（线不许压节点），可箭头尖正好落在节点边界上 ——
     节点的描边和体检光晕会把箭头尖裁平。这里只画一支「透明描边 + marker」：
     线身仍在下层，箭头尖浮在节点边缘之上，不会被裁。 */
  var 画箭头 = 连线们().map(function (l) {
    if (视口 && !线可见(l)) return '';
    if (门索引.线表[l.id]) return '';           /* 汇进与门的线不各画箭头 */
    var 路 = 路表[l.id];
    if (!路) return '';
    var 选 = STORY.选中 === l.id;
    return '<path class="st-arrow" data-arrow="' + storyEsc(l.id) + '" d="' + 路.d + '" stroke="rgba(0,0,0,0)" fill="none" stroke-width="' +
      (选 ? 3.5 : 2.2) + '" stroke-linecap="round" marker-end="url(#st-arrow-' + storyEsc(l.判断类型 || '无条件') + ')"></path>';
  }).join('');

/* **每种线色是什么意思**（用户：「不同线条颜色的意义，做成鼠标移上去会显示说明，
   这个说明要明确，说人话，但也要有点专业性」）。 */
var 线色说明 = {
  '无条件': '无条件 —— 只表示先后：先发生这个，再发生那个，不做判定。**必须写选项文本或条件说明**，否则会被体检判为「空线」并清理。',
  '数值比较': '数值比较 —— 拿一个变量和数字比大小（例如 好感 ≥ 30）来决定走不走。',
  '数值区间': '数值区间 —— 变量落在某个区间里才走（例如 30 ≤ 好感 < 70）。',
  '档位判定': '档位判定 —— 变量是分档的（低 / 中 / 高），按当前档位决定。',
  '布尔flag': '布尔 flag —— 某件事发生过没有（真 / 假）来决定。',
  '枚举状态': '枚举状态 —— 变量只能取有限几种状态之一（例如 在船上 / 已下船）。',
  '组标签': '组标签 —— 给一组事件挂同一个标签，用来分组看，不参与判定。',
  '章节': '章节 —— 一段剧情之间的分节标记，不参与判定。',
  '组合': '组合 —— 两个以上条件同时成立（与 / 或）才走这条线。'
};
var 图例计数 = {};
STORY_TYPE_ORDER.forEach(function (t) {
  图例计数[t] = 连线们().filter(function (l) { return l.判断类型 === t && !(typeof 是资料端 === 'function' && 是资料端(l)); }).length;
});
var 图例用到的 = STORY_TYPE_ORDER.filter(function (t) { return 图例计数[t] > 0; });
if (!图例用到的.length) 图例用到的 = STORY_TYPE_ORDER.slice(0, 2);   /* 还没有线时给最常见的两种当示例 */
var 图例 = 图例用到的.map(function (t) {
  var n = 图例计数[t] || 0;
  return '<span class="st-leg' + (n ? '' : ' off') + '" title="' + storyEsc(线色说明[t] || t) + '">' +
    '<i style="background:' + storyColor(t) + '"></i>' + storyEsc(t) + (n ? ' ' + n : '') + '</span>';
}).join('');

  var 详 = 选中详情();
  /* task-25：选中节点时右栏追加「支线」与「机会点」两块（支线库.js 提供；没有那个文件就什么都不加） */
  try {
    if (typeof 支线右栏面板 === 'function' && STORY.选中) {
      var 选节点 = 找节点(STORY.选中);
      if (选节点) 详 = 支线右栏面板(选节点) + 详;
    }
  } catch (eSidePanel) {}
  /* task-22：选中节点时右栏再加「素材触发」面板（素材触发.js 提供；没有那个文件就什么都不加）。
     它只读、只带路：列出本节点引用到的素材代号 / 绑定状态 / 时机 / 适用卡型，
     点按钮去素材库或设定库 —— 不在这里改作者的任何内容。 */
  try {
    if (typeof 素材触发右栏面板 === 'function' && STORY.选中) {
      var 选节点2 = 找节点(STORY.选中);
      if (选节点2) 详 = 素材触发右栏面板(选节点2) + 详;
    }
  } catch (eTrigPanel) {}
  var 可重生 = 总 - 锁数;

  /* 渲染时就统计「连着概念/人物（画布已隐藏）的线」—— 体检可能是旧缓存/算不到，
     这里直接给横幅和修复按钮，保证「线断了」一定看得见、点得动（用户 2026-10-18）。 */
  var 断线们 = [];
  try {
    断线们 = 连线们().filter(function (l) { return (typeof 是资料id === 'function') && (是资料id(l.从) || 是资料id(l.到)); });
  } catch (e0) {}
  var 断线说明开着 = 盒.querySelector('.maker-graph-detached')?.open === true;
  var 模式说明开着 = 盒.querySelector('#st-page-toprow')?.open === true;
  var 悬空条 = 断线们.length ? ('<details class="maker-graph-detached"' + (断线说明开着 ? ' open' : '') +
    '><summary>' + 断线们.length + ' 条资料连线待处理</summary><p>概念与人物位于左栏资料层，连到资料的路线不会进入玩家图。</p>' +
    '<button class="rbtn tiny" data-断线修="重连" title="把 A→资料→B 接成 A→B（按时间先后，条件清空）">一键重连（按时间先后）</button>' +
    '<button class="rbtn tiny ghost" data-断线修="全断" title="直接删掉这些线">全部断开</button></details>') : '';
  /* ============================================================
     ELE-005 · 页面骨架（一个容器 + 固定行序）
     ------------------------------------------------------------
     作者反馈 S-01/S-02/S-04/S-05：
       · 时间轴看不见 / 被画布盖住 / 一拉高画布就压住它 —— 原来时间轴条和画布
         都在「中间列」里靠 sticky + z-index 抢层，画布一长就赢；
       · 上面一整排按钮把时间轴挤到看不见；
       · 拉完画布冒出「另一个界面」，刷新才对 —— 上一帧的兄弟块没清。
     现在 #story 里只有**一个**页面块（.st-page），行序写死：
       ① .st2-axisrow    时间轴（独占整行、sticky 常驻、跟着画布横滚）
       ② .st2-mid        左=说明/图例  中=画布  右=选中节点属性
       ③ .st2-toolrow    工具行（视图 / 工具 / 修复 / 更多）
       ④ .st2-healthrow  体检行（收起时只占一条总览）
     行与行之间没有绝对定位、没有负 margin —— 谁也盖不到时间轴。
     ============================================================ */
  function 卡内剧情空态内容() {
    try {
      var 卡 = STORY.卡内剧情, 图 = 卡 && 卡.图;
      if (!图) return '';
      var 有数据 = function (a) { return Array.isArray(a) && a.length > 0 };
      var 稿 = STORY.图;
      if (稿 && (有数据(稿.节点) || 有数据(稿.连线) || 有数据(稿.关系) || 有数据(稿.里程碑))) return '';
      var 节点 = 有数据(图.节点) ? 图.节点 : [];
      var 连线 = 有数据(图.连线) ? 图.连线 : [];
      var 关系 = 有数据(图.关系) ? 图.关系 : [];
      var 里程碑 = 有数据(图.里程碑) ? 图.里程碑 : [];
      var 转 = function (v) { return storyEsc(String(v == null ? '' : v)) };
      var 节点名 = function (id) {
        var 原 = id == null ? '' : String(id);
        for (var i = 0; i < 节点.length; i++) {
          var n = 节点[i];
          if (n && String(n.id == null ? '' : n.id) === 原) return n.标题 || n.id || 原 || '未命名节点';
        }
        return 原 || '未命名节点';
      };
      var 字段框 = function (集合, 索引, 字段, 条目, 多行, 提示) {
        var 值 = 条目[字段] == null ? '' : String(条目[字段]);
        var 数组 = 卡.图 && 卡.图[集合];
        var 可改 = ((集合 === '节点' && 字段 === '标题') || (集合 === '连线' && 字段 === '选项')) &&
          Array.isArray(数组) && 条目 && typeof 条目.id === 'string' && 条目.id !== '' &&
          数组.filter(function (x) { return x && x.id === 条目.id; }).length === 1 &&
          typeof 条目[字段] === 'string' && 条目[字段] !== '';
        if (!可改) return 转(值);
        var 属性 = ' data-st-card-text-field="1" data-st-collection="' + 集合 +
          '" data-st-index="' + 索引 + '" data-st-field="' + 字段 +
          '" aria-label="' + 转(提示) + '" placeholder="' + 转(提示) + '"';
        return 多行
          ? '<textarea' + 属性 + ' rows="2">' + 转(值) + '</textarea>'
          : '<input type="text"' + 属性 + ' value="' + 转(值) + '">';
      };
      var 画节点 = function (n, 显类型, 索引) {
        var 提示 = '仅节点标题与路线选项可改，其他原样保留';
        return '<div class="st-li">' + 字段框('节点', 索引, '标题', n, false, 提示) +
          (显类型 && n.类型 ? ' <span class="dim">' + 转(n.类型) + '</span>' : '') + '</div>';
      };
      var 内容 = [];
      if (节点.some(function (n) { return n && n.类型 !== '结局' })) {
        内容.push('<div class="st-sub">事件与分支</div>');
        节点.forEach(function (n, i) {
          if (n && n.类型 !== '结局') 内容.push(画节点(n, true, i));
        });
      }
      if (连线.length) {
        内容.push('<div class="st-sub">路线与选项</div>');
        连线.forEach(function (l, i) {
          if (!l) return;
          内容.push('<div class="st-li">' + 转(节点名(l.从)) + ' → ' + 转(节点名(l.到)) +
            '<br><span class="dim">选项：</span>' + 字段框('连线', i, '选项', l, false, '连线选项') + '</div>');
        });
      }
      if (关系.length) {
        内容.push('<div class="st-sub">人物关系</div>');
        关系.forEach(function (r, i) {
          if (!r) return;
          内容.push('<div class="st-li">' + (r.人物 ? '<b>' + 转(r.人物) + '</b><br>' : '') +
            '<span class="dim">关系说明：</span>' + 字段框('关系', i, '说明', r, true, '人物关系说明（可留空）') + '</div>');
        });
      }
      if (节点.some(function (n) { return n && n.类型 === '结局' })) {
        内容.push('<div class="st-sub">结局</div>');
        节点.forEach(function (n, i) {
          if (n && n.类型 === '结局') 内容.push(画节点(n, false, i));
        });
      }
      if (里程碑.length) {
        内容.push('<div class="st-sub">里程碑</div>');
        里程碑.forEach(function (m, i) {
          if (!m) return;
          var 成员 = 有数据(m.成员) ? m.成员 : [];
          内容.push('<div class="st-li"><span class="dim">组名：</span>' +
            字段框('里程碑', i, '组名', m, false, '里程碑组名（显示名，可留空）') +
            (成员.length ? '<br><span class="dim">包含：' + 成员.map(function (id) { return 转(节点名(id)) }).join('、') + '</span>' : '') + '</div>');
        });
      }
      return '<div data-st-card-text-editor="1"><b>沿用卡内剧情</b> <span tabindex="0" style="opacity:.75;cursor:help" title="本旧卡未附原始编辑稿。仅节点标题与路线选项可改，其他原样保留。修改先存于当前草稿，保存后写入。">ⓘ 编辑说明</span>' +
        '<details class="st-card"><summary>查看剧情</summary>' + 内容.join('') +
        '<div class="st-li"><button class="rbtn" type="button" data-st-card-text-save="1">保存文字改动</button> ' +
        '<span class="dim" data-st-card-text-status role="status" aria-live="polite"></span>' +
        '<br><span class="dim">仅保存以上文字；其他规则和扩展数据会原样保留。</span></div></details></div>';
    } catch (e) { return '' }
  }

  function 绑定卡内剧情文字编辑(盒) {
    if (!盒 || !盒.querySelectorAll) return;
    var 编辑器们 = 盒.querySelectorAll('[data-st-card-text-editor]');
    Array.prototype.forEach.call(编辑器们, function (编辑器) {
      var 按钮 = 编辑器.querySelector('[data-st-card-text-save]');
      var 状态 = 编辑器.querySelector('[data-st-card-text-status]');
      var 卡 = STORY.卡内剧情;
      if (!按钮 || 按钮._卡内文字已绑定) return;
      按钮._卡内文字已绑定 = true;
      按钮.onclick = function () {
        if (编辑器._卡内文字保存中) return;
        if (!卡 || STORY.卡内剧情 !== 卡) {
          if (状态) 状态.textContent = '工程已切换，请重新查看剧情后再保存。';
          return;
        }
        var 改动 = [], 控件们 = 编辑器.querySelectorAll('[data-st-card-text-field]');
        for (var i = 0; i < 控件们.length; i++) {
          var 控件 = 控件们[i];
          var 新值 = 控件.value;
          控件.setCustomValidity('');
          if (新值 === 控件.defaultValue) continue;
          if (!新值.trim()) { 控件.value = 控件.defaultValue; 控件.setCustomValidity('不能为空白，已恢复原值'); 控件.reportValidity(); 控件.focus(); return; }
          var 集合 = 控件.getAttribute('data-st-collection');
          var 字段 = 控件.getAttribute('data-st-field');
          var 索引 = Number(控件.getAttribute('data-st-index'));
          var 数组 = 卡.图 && 卡.图[集合];
          var 条目 = Array.isArray(数组) && isFinite(索引) && Math.floor(索引) === 索引 ? 数组[索引] : null;
          if (!条目) continue;
          var 项 = { 集合: 集合, id: 条目.id, 字段: 字段, 新值: 新值 };
          var 原值 = 条目[字段];
          if (原值 !== undefined) 项.原值 = 原值;
          改动.push(项);
        }
        if (!改动.length) {
          if (状态) 状态.textContent = '没有需要保存的文字改动。';
          return;
        }
        编辑器._卡内文字保存中 = true;
        按钮.disabled = true;
        if (状态) 状态.textContent = '保存中…';
        var 失败 = function () {
          if (STORY.卡内剧情 !== 卡) return;
          编辑器._卡内文字保存中 = false;
          按钮.disabled = false;
          if (状态) 状态.textContent = '保存失败，草稿已保留。';
        };
        var 结果;
        try {
          结果 = 保存卡内文字改动(卡, 改动);
        } catch (e) {
          失败();
          return;
        }
        Promise.resolve(结果).then(function (成功) {
          if (STORY.卡内剧情 !== 卡) return;
          编辑器._卡内文字保存中 = false;
          按钮.disabled = false;
          if (!成功) {
            if (状态) 状态.textContent = '保存失败，草稿已保留。';
            return;
          }
          if (状态) 状态.textContent = '已保存，正在回读刷新…';
        }, 失败);
      };
    });
  }

  var 状态串 = (function () {
    var es = 节点们(), 资 = 0;
    var 卡图 = STORY.卡内剧情 && STORY.卡内剧情.图;
    if (!es.length && 卡图 && Array.isArray(卡图.节点) && 卡图.节点.length) {
      es = 卡图.节点;
      es.forEach(function (n) { if (typeof 是资料节点 === 'function' && 是资料节点(n)) 资++ });
      var 路线 = (Array.isArray(卡图.连线) ? 卡图.连线 : []).filter(function (l) {
        return !(typeof 是资料id === 'function' && (是资料id(l.从) || 是资料id(l.到)));
      }).length;
      return '卡内剧情 · ' + (es.length - 资) + ' 个事件 · ' + 路线 + ' 条路线';
    }
    es.forEach(function (n) { if (typeof 是资料节点 === 'function' && 是资料节点(n)) 资++ });
    return (es.length - 资) + ' 个事件' + (资 ? (' · ' + 资 + ' 个资料（左栏资料层）') : '') + ' · ' +
      连线们().filter(function (l) { return !(typeof 是资料id === 'function' && (是资料id(l.从) || 是资料id(l.到))) }).length +
      ' 条线 · 锁了 ' + 锁数 + ' / 未锁 ' + 可重生;
  })();
  var 讯串 = storyEsc((STORY.生成中 && STORY.生成阶段 ? ('⏳ ' + STORY.生成阶段 + '　') : '') + (STORY.提示 || (STORY.存中 ? '存…' : '')));
  /* 拖拽提示 = 说明类文字 → 按 S-08 收进左栏，不再横在画布上方 */
  var 拖拽提示 = '<div class="st-dragtip">' +
    '<button type="button" data-st="help-open">操作与数据说明</button>' +
    ((STORY.图 && STORY.图.提示关) ? '' :
      '<span>拖事件改时间，拖空白平移。</span>' +
      '<button type="button" data-st="tip-close" title="不再显示这条简短提示">知道了</button>') +
    '</div>';
  盒.innerHTML = [
    '<div class="st-wrap st2 st-page" id="st-page">',
    /* 顶栏槽：模式条 / 数值面板收进来 —— #story 只允许这一个页面块（S-02） */
    是GAL卡()
      ? '<details class="st2-toprow maker-graph-mode" id="st-page-toprow" data-st-row="top"' + (模式说明开着 ? ' open' : '') +
        '><summary>Galgame 模式与数值</summary></details>'
      : '<div class="st2-toprow" id="st-page-toprow" data-st-row="top"></div>',
    悬空条,
    /* ① 时间轴行 —— 独占一整行（S-01 / S-04 的根因就在这：它以前不是独立行） */
    '  <section class="st-panel st2-axisrow" data-st-row="axis" aria-label="时间轴">',
    (typeof 导图时间轴条 === 'function' ? 导图时间轴条() : ''),
    (typeof 导图待确认条 === 'function' ? 导图待确认条() : ''),
    '  </section>',
    /* ② 中段：左（说明 / 图例 / 资料层） + 中（画布） + 右（选中节点属性） */
    '  <div class="st-body st2-mid" data-st-row="mid">',
    '    <aside class="st-panel st2-legendwrap">',
    拖拽提示,
    /* S-08：导图的「解释」都在这边 —— 联动变量 / AI 疑点 / 图例 / 资料层 */
    '      <div class="st2-help" data-st-help="1">' + (typeof 导图说明块 === 'function' ? 导图说明块() : '') + '</div>',
    /* task-25：左栏「支线库」（可折叠，两个 Tab：支线模板 / 机会点模板） */
    (typeof 支线库面板 === 'function' ? 支线库面板() : ''),
    '      <div class="st2-legend-t">线条图例<span>鼠标停上去看这颜色的线是什么意思</span></div>',
    '      <div class="st-legend">' + 图例 + (typeof 导图图例 === 'function' ? 导图图例() : '') + '</div>',
    /* 资料层：概念/人物不画在画布上，但左栏必须有地方体现（用户 2026-10-18）。折叠 + 点一条看详情，不参与连线/时间轴 */
    (function () {
      try {
        if (typeof 节点板块 !== 'function') return '';
        var 组 = { 人物: [], 概念: [] };
        (STORY.图 && STORY.图.节点 || []).forEach(function (n) {
          var b = String(节点板块(n));
          if (b === 'entity') 组.人物.push(n);
          else if (b === 'concept') 组.概念.push(n);
        });
        if (!组.人物.length && !组.概念.length) return '';
        var 资线 = ((STORY.图 && STORY.图.连线) || []).filter(function (l) { return (typeof 是资料端 === 'function') && 是资料端(l); });
        var h = '<div class="st2-legend-t">资料层<span>概念 / 人物是设定资料，不画在画布上；点一条看详情</span>' +
          '<button class="rbtn tiny ghost" data-迁移资料="1" title="把这些概念/人物节点变成设定库词条并挂到相关事件，然后从画布删掉（先预览再确认）">迁出画布…</button></div>';
        ['人物', '概念'].forEach(function (k) {
          if (!组[k].length) return;
          h += '<details class="st-legend" style="margin-top:6px"><summary style="cursor:pointer"><b>' + k + '</b> · ' + 组[k].length + '</summary>';
          h += 组[k].slice(0, 80).map(function (n) {
            return '<button class="rbtn tiny ghost" data-资料="' + storyEsc(n.id) + '" style="display:block;width:100%;text-align:left;margin:2px 0" title="看这条资料">' + storyEsc(n.标题 || n.id) + '</button>';
          }).join('');
          h += '</details>';
        });
        if (资线.length) h += '<div class="st-li dim" style="margin-top:6px">有 ' + 资线.length + ' 条线连着概念/人物，画布上已隐藏（编译也不生效）</div>' +
          '<button class="rbtn tiny ghost" data-断资料线="1" style="margin-top:4px">断开这 ' + 资线.length + ' 条线</button>';
        return h;
      } catch (e) { return '' }
    })(),
    '    </aside>',
    /* ============================================================
       ELE-005 · ② 画布（S-03）：高度 = max(视口, 内容)
       ------------------------------------------------------------
       不在这里写死高度，也不再让 JS 一层层量着改 —— 高度交给 CSS：
         min-height: clamp(360px, calc(100vh - 顶行 - 工具行), 2600px)
       内容（.st-stage，已经按缩放 ×k）比视口高时由内容自己撑开，所以缩小后
       画布和时间轴的列底**一直往下延伸**，不会停在半截。
       只有作者自己拉过高度（STORY.画布高来源 === '手动'）时才写死。
       ============================================================ */
    '    <div class="st-panel st2-canvaswrap"' + (((STORY.画布高来源 === '手动' || STORY.画布高来源 === 'auto') && Number(STORY.画布高) >= 360) ? ' style="height:' + Math.round(Number(STORY.画布高)) + 'px;flex:none"' : '') + ' data-st-row="canvas">',
    '    <div class="st-canvas" id="st-canvas">',
    (总 ? (function () {
      /* **按缩放分档画**（P17）：<60% 只留序号+标题；60~119% 加类型/人物数与 CG 徽标；
         ≥120% 才给缩略图与表情（缩略图由 storymap-galgame 的 导图节点标注 提供 .st-nodethumb）。
         缩放**不改 SVG 尺寸 / viewBox**：SVG 永远按原始尺寸画，外层 .st-stage 用 CSS transform 缩。 */
      var 缩 = ((typeof 缩放倍数 === 'function') ? 缩放倍数() : (Number(STORY.视图 && STORY.视图.k) || 1))
      /* **缩放交给外层 CSS transform**（2026-10-18 修版）：
         以前把缩放乘进 svg 的 width/height，重画时「灌满」又按 px 改 height + 重设 viewBox，
         内容就被拉回 100%。现在 SVG 永远原始尺寸，外面套一层 .st-stage：
         只改它的 transform: scale(k) 与 width/height（= 原始尺寸 × k，保住滚动范围）。 */
      /* 用户 2026-10-19：把这次布局与「哪些线汇进与门」缓存下来 ——
         拖动时走**增量重画**（只更新被拖节点 + 相连线/箭头/标签），见 增量重画拖动()。 */
      try {
        STORY.布局缓存 = L;
        STORY.增量信息 = { 门线: (门索引 && 门索引.线表) ? 门索引.线表 : {}, k: 缩, 节点数: 节点们().length };
      } catch (eCache) {}
      return '<div class="st-stage" id="st-stage" data-k="' + 缩 + '">' +
        '<svg id="st-svg" class="st-lod-' + 缩放档(缩) + (STORY.高亮类 ? ' st-hl-on' : '') + '" data-k="' + 缩 + '"' +
        ' width="' + L.宽 + '" height="' + L.高 + '"' +
        ' viewBox="0 0 ' + L.宽 + ' ' + L.高 + '">' +
        /* **层级**（后画的盖前面的）：底色带 → 未排提示 → 连线 → 节点 → 箭头 → 与门徽标 → 分叉点 → 连线标签。
           标签必须最后：线在节点下层，标签若跟着线走会被节点整条盖掉（截图实测）。 */
        '<defs>' + 箭头 + '</defs>' + 画带 + 未排提示 + 画线 + (typeof 支线锚点线们 === 'function' ? 支线锚点线们(STORY.图, L) : '') + 画点 +
        '<g class="st-arrows">' + 画箭头 + '</g>' + 画门 + 画分叉 +
        '<g id="st-edge-labels" class="st-edge-labels">' + 标签层.join('') + '</g>' + '</svg>' +
        '</div>'
    })()
      : '<div class="st-empty">' + (卡内剧情空态内容() || (STORY.坏 ? ('接不上 /api/storymap —— <b>工作室要重启一次</b>（这个接口是新加的）。<br><span style="opacity:.7">' + storyEsc(String(STORY.坏).slice(0, 120)) + '</span>') : '还没有剧情导图。<br><span style="opacity:.75">自由聊天可以跳过。需要安排剧情时，添加事件或导入导图；已有事件设定也可交给 AI 生成。</span>')) + '</div>'),
    '    </div>',
     '      <i class="st-canvas-grip" data-st-grip="1" title="拖我调整画布高度（上下拖动，双击复位）"></i>',
    '      </div>',
    /* 右栏：只放选中节点的属性（S-08）—— 说明/图例/联动都在左栏 */
    '    <aside class="st-panel st2-sidewrap"><div class="st-side">' + 详 + '</div></aside>',
    '  </div>',
    /* ============================================================
       ③ 工具行（S-05）：原来顶排那一横排按钮整排搬到这里，
       按 视图 / 工具 / 修复 / 更多 分组（分组在 storymap-linked.js 的 导图工具条）。
       ============================================================ */
    '  <section class="st-panel st2-toolrow" data-st-row="tools" aria-label="导图工具">',
    '  <div class="st-bar">',
    '    <div class="st-toolhead"><b>思维导图</b><span class="st-count">' + 状态串 + '</span><span class="st-msg">' + 讯串 + '</span></div>',
    (typeof 导图工具条 === 'function' ? 导图工具条() : ''),
    (!是GAL卡() && !STORY.坏 ? '<button class="rbtn" type="button" data-st="player-choices">玩家剧情选择</button>' : ''),
    '  </div>',
    '  </section>',
    /* ④ 体检行：容器最后一行 —— 展开也只占自己这一行，永远压不到时间轴 */
    '  <section class="st2-healthrow" data-st-row="health" aria-label="体检">',
    (typeof 画体检面板 === 'function' ? 画体检面板() : ''),
    '  </section>',
    '</div>'
  ].join('');
  绑定卡内剧情文字编辑(盒);
  try { if (typeof window !== 'undefined' && window.节点视频 && typeof window.节点视频.首胜预设挂接 === 'function') window.节点视频.首胜预设挂接(); } catch (eNV1) {}
  /* 模式条 / 数值面板：放进 #story 顶部，再让正文给它们让位（2026-10-18 修版）
     —— 它们若被上一次渲染冲掉，这里重建；不再用 body 级兄弟（会叠在 fixed 面板上，界面错乱）。 */
  try {
    var 保们 = ['st-modebar', 'st-galnum', 'st-galphys'];
    for (var bi = 0; bi < 保们.length; bi++) {
      var be = document.getElementById(保们[bi]);
      if (be && be.parentNode !== 盒) 盒.insertBefore(be, 盒.firstChild);
    }
    if (!document.getElementById('st-modebar') && typeof 画模式条 === 'function') 画模式条();
    if (!STORY.拖动中 && typeof 浮到面板上 === 'function') 浮到面板上(盒);   /* 拖动帧跳过（要量 DOM，慢） */
  } catch (eb0) {}

  注入样式();
  绑画布();
  try { 绑画布拉手(); } catch (eG) {}
  /* ELE-005 · S-03/S-04：时间轴跟着画布横向滚（只绑一次）+ 单一页面收口（每次渲染都收） */
  try { 绑轴窗同步(); } catch (eAx) {}
  try { 导图收进单页(盒); } catch (e单) {}
  /* 弹窗挂到 body：否则 position:fixed 会以导图小面板为参照，跑到右边看不见（用户 2026-10-19）
     —— 这段内联在这里，不依赖另一个文件是否已加载。 */
  try {
    /* **交给 挂节点弹窗() 一处做。**
       两处各写一份「把弹窗搬到 body」的循环时，谁都可能先跑：
       先跑的那个把新弹窗搬走之后，后跑的就没法再靠「还在不在 #story 里」
       认出哪些是这一帧的 —— 上一帧的于是永远删不掉，越叠越多
       （真浏览器实测：改一个字段多叠一层遮罩，点「关掉」也关不掉）。
       那个文件没加载（普通卡）时才退回老做法：搬过去就行，没有弹窗要清。 */
    if (typeof window !== 'undefined' && typeof window.挂节点弹窗 === 'function') {
      window.挂节点弹窗();
    } else {
      var 弹们 = document.querySelectorAll ? document.querySelectorAll('[data-st-modal]') : [];
      var 弹开 = false;
      for (var mi = 0; mi < 弹们.length; mi++) {
        var md = 弹们[mi];
        if (document.body && md.parentNode !== document.body && document.body.appendChild) document.body.appendChild(md);
        if (String(md.getAttribute('style') || '').indexOf('flex') >= 0) 弹开 = true;
      }
      if (弹们.length) { try { document.body.style.overflow = 弹开 ? 'hidden' : '' } catch (eLk) {} }
    }
    if (!document.__stModalEsc) {
      document.__stModalEsc = true;
      document.addEventListener('keydown', function (ev) {
        if (ev && (ev.key === 'Escape' || ev.keyCode === 27) && STORY.节点弹窗) { STORY.节点弹窗 = ''; renderStorymap() }
      });
      document.addEventListener('click', function (ev) {
        var t2 = ev.target;
        if (t2 && t2.classList && t2.classList.contains('st-modal')) { STORY.节点弹窗 = ''; renderStorymap() }
      }, true);
    }
  } catch (eM) {}
  /* ============================================================
     ELE-005 · 灌满（S-03：缩小后列底 / 时间轴必须一直往下延伸）
     ------------------------------------------------------------
     老写法量的是**画布元素自己的 clientHeight**，而画布高度又是上一帧这段
     代码刚设的 —— 高度自己喂自己：缩一次算一次、下一次再按算出来的高度算，
     于是「以前修过又复原」。现在只认外部量：window.innerHeight 与缩放 k。
       SVG 高 = 导图灌满高(布局基高, 视口高, k) = max(基高, 视口高 ÷ k)
     缩得越小 k 越小 → SVG 越高 → 列底和时间轴色带跟着长。
     画布框本身先交给 CSS（min-height: clamp(100vh - 顶/底行)）灌满视口，
    只有**内容比它更高**时才由下面的自动长高接管（平滑 220ms，不再弹两下）。
    ============================================================ */
  (function 灌满() {
    var 盒2 = document.getElementById('st-canvas'), svg2 = document.getElementById('st-svg');
    if (!盒2 || !svg2) return;
    var 基宽 = Number(svg2.getAttribute('width')) || 0;
    var 基高 = Number(svg2.getAttribute('height')) || 0;
    var k = ((typeof 缩放倍数 === 'function') ? 缩放倍数() : 1) || 1;
    var 视高 = 0;
    try { 视高 = Number(window.innerHeight) || 0 } catch (e0) {}
    var 要 = 导图灌满高(基高, 视高, k);
    if (要 > 基高) {
      var 加 = 要 - 基高;
      svg2.setAttribute('height', 要);
      svg2.setAttribute('viewBox', '0 0 ' + 基宽 + ' ' + 要);
      Array.prototype.slice.call(svg2.querySelectorAll('.st-bandbody, .st-wd')).forEach(function (r) {
        r.setAttribute('height', (Number(r.getAttribute('height')) || 0) + 加);
      });
    }
    STORY.上次视口高 = 视高 || 基高;
    /* 顶/底两行的真实高度 → CSS 变量；画布最小高 = clamp(100vh - 这两行)。
       量不到（第一帧 / 无头环境）就用 320px 的兜底，绝不用元素自己的高度。 */
    var 包 = null;
    try {
      包 = 盒2.closest ? 盒2.closest('.st2-canvaswrap') : null;
      var 顶 = document.querySelector('#story .st2-axisrow');
      var 底 = document.querySelector('#story .st2-toolrow');
      var 量 = function (el) {
        try { var r = (el && el.getBoundingClientRect) ? el.getBoundingClientRect() : null; return (r && r.height) ? r.height : 0 } catch (e) { return 0 }
      };
      var 占 = Math.round(量(顶) + 量(底) + 24);
      if (包 && 包.style && 包.style.setProperty) {
        包.style.setProperty('--st-chrome', (占 > 120 ? 占 : 320) + 'px');
        /* 自动模式：不写死高度（让 CSS 的 min-height 说了算）；手拉过 / 自动长高的保留 */
        if (STORY.画布高来源 !== '手动' && STORY.画布高来源 !== 'auto') { 包.style.height = ''; 包.style.flex = ''; }
      }
    } catch (eGrow) {}
    /* 用户 2026-10-19：拖动期间**冻结画布高度**（不许长也不许收）——
       否则每帧重画都会触发长高/收高动画，看起来就是一弹一弹；松手后再算一次。 */
    var 拖动中 = false;
    try { 拖动中 = !!(STORY.拖动 || STORY.拖动中 || STORY.平移) } catch (eDG) {}
    if (拖动中) { try { STORY.上次视口高 = 盒2.clientHeight } catch (eVH) {} return; }
    /* ============================================================
       画布框高度：内容靠近底边才平缓长高（用户 2026-10-19）
       ------------------------------------------------------------
       · 用**布局原始高（基高）**算，不用灌满后的 SVG 高（否则每渲染一次 +16px）；
       · 长：差 40px 以上才动（内容高 > 现高 + 40）；
       · 收：差 200px 以上才动（内容高 < 现高 - 200）——只收回自动长高的那部分，
         CSS 的 min-height 仍然兜底（缩小时列底 / 时间轴色带不能停在半截）；
       · 动的时候走 平滑画布高()（easeOut 220ms），不是瞬间跳。
       ============================================================ */
    try {
      var 要显示高 = Math.ceil((Number(基高) || 0) * (k || 1)) + 16;
      var 现高 = (包 && 包.clientHeight) || 0;
      var 内容高 = Math.max(360, 要显示高);
      if (包 && STORY.画布高来源 !== '手动') {
        if (内容高 > 现高 + 40) {
          平滑画布高(包, 内容高);
          STORY.画布高来源 = 'auto';
        } else if (STORY.画布高来源 === 'auto' && 内容高 < 现高 - 200) {
          包.style.height = '';
          包.style.flex = '';
          STORY.画布高 = 0;
          STORY.画布高来源 = '';
        }
      }
    } catch (eGrow2) {}
  })();
  /* 用户 2026-10-19：左右侧栏高度 = 画布高（画布拉长/自动长高时一起往下拓展；
     内容放得下就没有内部滚动条，放不下才滚）。 */
  (function 同步侧栏高() {
    if (STORY.拖动中) return;   /* 拖动帧跳过：侧栏高度松手后再对一次 */
    try {
      var 包 = document.querySelector('.st2-canvaswrap');
      if (!包) return;
      var hh = 包.clientHeight || 0;
      if (hh < 320) return;
      ['.st2-sidewrap', '.st2-legendwrap'].forEach(function (sel) {
        var el = document.querySelector(sel);
        if (!el || !el.style) return;
        el.style.maxHeight = hh + 'px';
        el.style.minHeight = Math.min(520, hh) + 'px';
      });
    } catch (eS) {}
  })();
  /* 每次重画都重新套一遍视图：外层 transform（缩放）+ 滚动位置。
     —— 以前重画会把缩放打回 100%（用户：「点一下就弹回去」），现在 k 只记在 STORY.视图. */
  用视图();
  /* 恢复渲染前的滚动位置（见函数开头的 __滚存） */
  try {
    if (__滚存) {
      var __参盒2 = document.querySelector('.params') || document.body;
      if (__参盒2 && Math.abs((__参盒2.scrollTop || 0) - __滚存.参Y) > 1) __参盒2.scrollTop = __滚存.参Y;
      var __侧 = document.querySelector('#story .st-side');
      if (__侧 && Math.abs((__侧.scrollTop || 0) - __滚存.侧Y) > 1) __侧.scrollTop = __滚存.侧Y;
      if (Math.abs((window.scrollY || 0) - __滚存.winY) > 1) window.scrollTo(__滚存.winX || 0, __滚存.winY);
    }
  } catch (eS1) {}
  /* 第一次画的时候缩一下，别让右边的节点被裁掉（用户手动滚过就不再动他的视图） */
  /* **自动适配优先**（用户采纳建议）：第一次打开、项目还没有段缩设置时，
     按画布宽度自动定一次段宽 —— 段多自动收窄，段少放宽；之后手动调过就不再自动改。 */
  if (!(STORY.图 && STORY.图.段缩) && !STORY.自动适配过 && ((STORY.图 && STORY.图.时间轴) || []).length > 1) {
    STORY.自动适配过 = true;
    setTimeout(function () {
      try {
        var 盒0 = document.getElementById('st-canvas');
        var 轴条0 = document.querySelector('.st-axisscroll');
        var 宽0 = Math.max(盒0 ? 盒0.clientWidth : 0, 轴条0 ? 轴条0.clientWidth : 0);
        if (宽0 <= 120) return;
        var 段s0 = (STORY.图 && STORY.图.时间轴) || [];
        var 总0 = 0;
        段s0.forEach(function (t) { 总0 += Math.max(180, Math.min(1200, Number(t.宽) || STORY_段宽)) + STORY_列缝 });
        STORY.自动段缩 = Math.max(0.2, Math.min(1.5, Math.round(((宽0 - 40) / 总0) * 10) / 10));
        renderStorymap();
      } catch (e) {}
    }, 40);
  }
  if (!STORY.已适应 && 总) {
    STORY.已适应 = true;
    /* **等真的布局完再缩。**
       写成 setTimeout(..., 0) 会在 canvas 还没有宽度时就算 ——
       clientWidth = 0 → k 算成负数 → 被夹到最小 0.35，图缩成一小团（截图里就是那样）。 */
    var 试着适应 = function (次) {
      var 盒 = document.getElementById('st-canvas');
      if (盒 && 盒.clientWidth > 80 && 盒.clientHeight > 80) { 用视图(); return; }
      if ((次 || 0) < 10) setTimeout(function () { 试着适应((次 || 0) + 1) }, 60);
    };
    试着适应(0);
  }
}

/* 用户 2026-10-19：**鼠标按下去的一瞬间**右栏就要切到这个节点 ——
   拖动过程中不能整页重画（会把缩放/拖动状态打回），所以只换右栏 DOM。 */
/* ============================================================
   渲染守夜（用户 2026-10-19：「段宽拖多了，整张图像卡住/消失，刷新又好了」）
   ------------------------------------------------------------
   那一刻渲染中途抛了异常（DOM 已替换 / 高度没算完）→ 画面空掉，刷新才恢复。
   这里包一层：出错时**自动重试一次**；还不行就把原因显示出来，绝不静默白屏。
   ============================================================ */
try {
  (function () {
    if (window.__渲染守夜已装) return;
    window.__渲染守夜已装 = true;
    var 原 = renderStorymap;
    var 重试中 = false;
    window.renderStorymap = renderStorymap = function () {
      try { return 原.apply(this, arguments) }
      catch (e) {
        if (!重试中) {
          重试中 = true;
          try { return 原.apply(this, arguments) }
          catch (e2) { e = e2 }
          finally { 重试中 = false }
        }
        try {
          STORY.提示 = '画布渲染出错（已保留上一版）：' + ((e && e.message) || e);
          var msg = document.querySelector('#story .st-msg');
          if (msg) msg.textContent = STORY.提示;
        } catch (e3) {}
      }
    };
  })();
} catch (eW) {}
function 刷新右栏详情() {
  try {
    var 侧 = document.querySelector('#story .st-side') || document.querySelector('.st2-sidewrap .st-side');
    if (!侧) return false;
    侧.innerHTML = 选中详情();
    try { if (typeof window !== 'undefined' && window.节点视频 && typeof window.节点视频.首胜预设挂接 === 'function') window.节点视频.首胜预设挂接(); } catch (eNV0) {}
    try { if (typeof 绑画布拉手 === 'function') 绑画布拉手() } catch (eB) {}
    return true;
  } catch (e) { return false }
}
try { if (typeof window !== 'undefined') window.刷新右栏详情 = 刷新右栏详情; } catch (eW) {}

var 导图宝可梦档位 = ['低', '较低', '中', '较高', '顶级'];

function 导图宝可梦目录() {
  var 模组 = typeof opPokemonModule === 'function' ? opPokemonModule() : null;
  var 数据 = window.宝可梦数据;
  if (!模组 || !数据 || !导图普通剧情桥对象(STORY.图)) return null;
  var 物种 = [...new Set((数据.图鉴 || []).map(g => g.名 || g.原名).filter(Boolean))];
  var 物品 = (数据.物品表?.() || []).filter(t => {
    try { return window.数据装配?.宝可梦剧情道具?.(t.id, 模组.mod)?.id === t.id; }
    catch (e) { return false; }
  });
  return {物种, 物品};
}

function 导图宝可梦交接面板(n) {
  var 目录 = 导图宝可梦目录();
  if (!目录) return '';
  var J = n.宝可梦加入 || {}, G = n.宝可梦奖励 || {};
  var 候选 = J.候选 || [], 行 = [];
  var 文 = storyEsc;
  function 下拉(标签, 字段, 选项, 当前, 空项) {
    var 键 = ' data-st-pk-node="' + 文(n.id) + '" data-st-pk-field="' + 字段 + '"';
    return '<label class="st-editrow"><span>' + 文(标签) + '</span><select class="st-edit"' + 键 + '>' +
      opPokemonOptions(选项, 当前 || '', 空项) + '</select></label>';
  }
  function 同名(列) { return 列.map(v => [v, v]); }
  var 范围 = typeof 问号 === 'function' ? 问号('自由剧情中，AI 从完整交接判断是否实得，程序随后更新队伍、盒子或背包。仅当此处有特定候选、完成节点、培养档或指定物品时才配置。五档用于生成新伙伴的个体值和努力值，已有个体沿用原数据。') : '';
  行.push('<details class="st-fact-note"' + (J.种类 || G.物品 ? ' open' : '') + '><summary>剧情交接设置' + 范围 + '</summary>');
  行.push(下拉('伙伴事件', '种类', 同名(['领取','赠予','收服']), J.种类, '沿用自由剧情'));
  if (J.种类) {
    行.push(下拉('加入候选', '添加候选', 同名(目录.物种.filter(v => !候选.includes(v))), '', '从图鉴选物种'));
    if (候选.length) {
      行.push('<div class="st-acts">' + 候选.map(v => '<button type="button" data-st-pk-node="' +
        文(n.id) + '" data-st-pk-remove="' + 文(v) + '">移除 ' + 文(v) + '</button>').join('') + '</div>');
    }
    行.push(下拉('交接后前往', '完成节点', 节点们().filter(v => v.id !== n.id).map(v => [v.id, v.标题]), J.完成节点, '停留当前节点'));
    行.push(下拉('个体值', 'IV档', 同名(导图宝可梦档位), J.IV档, '按剧情生成'));
    行.push(下拉('努力值', 'EV档', 同名(导图宝可梦档位), J.EV档, '按剧情生成'));
  }
  行.push(下拉('指定物品', '物品', 目录.物品.map(v => [v.id, v.名]), G.物品, '沿用自由剧情'));
  if (G.物品) 行.push('<label class="st-editrow"><span>数量</span><input class="st-edit" type="number" min="1" max="' +
    Number.MAX_SAFE_INTEGER + '" step="1" data-st-pk-node="' + 文(n.id) + '" data-st-pk-field="数量" value="' +
    文(G.数量 || 1) + '"></label>');
  行.push('</details>');
  return 行.join('');
}

function 导图保存宝可梦交接(t, 移除) {
  var id = t.getAttribute('data-st-pk-node'), 键 = t.getAttribute('data-st-pk-field');
  var 原 = id && id === STORY.选中 && 找节点(id);
  var 目录 = 原 && 导图宝可梦目录();
  if (!目录) return;
  var 图 = STORY.卡内剧情 ? 克隆图(STORY.图) : STORY.图;
  var n = 图?.节点.find(v => v.id === id);
  if (!n) return;
  var J = n.宝可梦加入, G = n.宝可梦奖励, v = t.value;
  if (移除 && J) J.候选 = (J.候选 || []).filter(x => x !== 移除);
  else if (键 === '种类') {
    if (!v) delete n.宝可梦加入;
    else if (['领取','赠予','收服'].includes(v)) n.宝可梦加入 = {...J, 种类:v};
    else return;
  } else if (J && 键 === '添加候选' && 目录.物种.includes(v)) {
    J.候选 = [...new Set((J.候选 || []).concat(v))];
  } else if (J && 键 === '完成节点' && (!v || v !== id && !!找节点(v))) {
    if (v) J.完成节点 = v;
    else delete J.完成节点;
  } else if (J && ['IV档','EV档'].includes(键) && (!v || 导图宝可梦档位.includes(v))) {
    if (v) J[键] = v;
    else delete J[键];
  } else if (键 === '物品') {
    if (!v) delete n.宝可梦奖励;
    else if (目录.物品.some(x => x.id === v)) n.宝可梦奖励 = {物品:v, 数量:G?.数量 || 1};
    else return;
  } else if (G && 键 === '数量') {
    if (!Number.isSafeInteger(t.valueAsNumber) || t.valueAsNumber < 1) {
      t.value = G.数量;
      return;
    }
    G.数量 = t.valueAsNumber;
  } else return;
  if (STORY.卡内剧情) { 提交卡内剧情候选(图); return; }
  存导图();
  刷新右栏详情();
}

document.addEventListener('change', function (e) {
  if (e.target?.matches?.('[data-st-pk-node][data-st-pk-field]')) 导图保存宝可梦交接(e.target);
});
document.addEventListener('click', function (e) {
  var t = e.target?.closest?.('[data-st-pk-node][data-st-pk-remove]');
  if (t) 导图保存宝可梦交接(t, t.getAttribute('data-st-pk-remove'));
});

function 选中详情() {
  var n = STORY.选中 ? 找节点(STORY.选中) : null;
  var l = STORY.选中 ? 连线们().filter(function (x) { return x.id === STORY.选中 })[0] : null;
  var 出 = [];
  if (n) {
    /* ELE-005（S-06）：右栏最上面那两颗（⚙ 数据调整 / 🎬 素材调整）原来只有图标+名字，
       作者说「意义不明」—— 这里加一行组标题 + 问号，说清它们改什么、什么时候写进卡。 */
    try {
      if (typeof 导图节点操作条 === 'function') {
        出.push('<div class="st-opgroup" data-st-opgroup="1"><div class="st-opgroup-h">这个事件改哪里' +
          (typeof 问 === 'function' ? 问('⚙ 数据调整 = 改数值与结构（属性 / 规模 / 门槛 / 可错过 / 重复 / 变量后果）；🎬 素材调整 = 改画面与声音（CG / 立绘 / 背景 / 音乐 / 演出）。两个都是弹窗，点底部「✓ 确定修改（写进卡）」才生效，关掉不写。') : '') +
          '</div>' + 导图节点操作条(n) + '</div>');
      }
    } catch (eOp) {}
    /* **这些字段直接在右栏改**（用户：「右边的详细说明要能在里面更改」）。
       标题 / 类型 / 场景 / 人物 都直接可编辑；改标题如果挂着词条会一起改（改节点标题()）。 */
    出.push('<div class="st-card"><div class="st-card-h">基本信息 · 点哪里改哪里</div>');
    出.push('<label class="st-editrow"><span>标题</span>' +
      '<input class="st-edit" data-st7="title" data-node="' + storyEsc(n.id) + '" value="' + storyEsc(n.标题 || '') + '" placeholder="事件标题（前面可带序号 ①）"></label>');
    const 事件信号编号 = STORY.图.事件信号编号表?.[n.id];
    if (Number.isSafeInteger(事件信号编号) && 事件信号编号 > 0) {
      出.push('<div class="st-li dim">开始 [[EV+' + 事件信号编号 + ']] · 结束 [[EV-' + 事件信号编号 + ']]</div>');
    }
    /* **类型选项不能「改一次就丢一个」。**
      用户报：「这里改成分支后，怎么再点，主干这个选项就消失了」——
      原来选项是写死的四种 + 当前值，一切到「分支」，「主干」就不在列表里了。
      现在：常用类型 + **全图已经出现过的类型** + 当前值，取并集，切来切去都在。 */
    var 类型常用 = ['主干', '支线', '事件', '状态', '里程碑', '分支', '结局', '循环'];
    var 图里类型 = [];
    try {
      (STORY.图.节点 || []).forEach(function (x) {
        var t = String((x && x.类型) || '');
        if (t && 图里类型.indexOf(t) < 0) 图里类型.push(t);
      });
    } catch (e0) {}
    var 类型选项 = 类型常用.concat(图里类型).concat([String(n.类型 || '事件')]).filter(function (x, i, a) { return x && a.indexOf(x) === i });
    出.push('<label class="st-editrow"><span>类型</span>' +
      '<select class="st-edit" data-st7="type" data-node="' + storyEsc(n.id) + '" title="类型只是导图里的分类标签：影响节点颜色/显示、AI 排轴与生成的判断，不改词条正文/变量/正则。">' +
      类型选项.map(function (t) {
        return '<option' + (String(n.类型 || '') === t ? ' selected' : '') + '>' + storyEsc(t) + '</option>';
      }).join('') + '</select></label>');
    /* 用户 2026-10-19：普通卡不显示「场景」——那是 galgame 的舞台概念 */
    if (!(typeof 是GAL卡 === 'function' && !是GAL卡())) {
    出.push('<label class="st-editrow"><span>场景</span>' +
      '<input class="st-edit" data-st7="scene" data-node="' + storyEsc(n.id) + '" value="' + storyEsc(n.场景 || '') + '" placeholder="场景名（素材中心里的背景_… / 或手填）"></label>');
    }
    出.push('<label class="st-editrow"><span>人物</span>' +
      '<input class="st-edit" data-st7="people" data-node="' + storyEsc(n.id) + '" value="' + storyEsc((typeof 节点人物文本 === 'function') ? 节点人物文本(n) : '') + '" placeholder="多个用「、」隔开：阿棠、老吴"></label>');
    出.push(导图宝可梦交接面板(n));
    if (n.进行时) {
      出.push('<details class="st-fact-note"><summary>给 AI 的剧情事实（不直接显示）' + (typeof 问号 === 'function' ? 问号('只作为 AI 判断剧情与演出的依据，不会原样显示给玩家；玩家看到的是选项文字和 AI 演出。') : '') + '</summary><div class="st-li dim">' + storyEsc(n.进行时) + '</div></details>');
    }
    /* 用户 2026-10-19：反复触发开关（导图通用）—— 和变量/次数/旗标联动，见问号 */
    try {
      var 重0 = n.重复 || {};
      var 可0 = !!重0.可;
      出.push('<div class="st-sub">能不能反复触发' + (typeof 问号 === 'function' ? 问号('否（一次性）= 一局只结算一次，靠幂等旗标 `旗_<人物>_<事件键>`（第一次发生置 true，之后跳过）—— 不做这个，同一件事会反复结算。' + String.fromCharCode(10) + String.fromCharCode(10) + '是（可重复）= 靠计数变量 `次数_<事件键>` + 门槛「次数 < 上限」；还能加停止条件（第 N 章后 / 某变量到某值 / 某旗标为真）。' + String.fromCharCode(10) + String.fromCharCode(10) + '这件事在编译后由「变量 + 门槛 + 旗标」共同保证：设了上限就会停，设了旗标就只发生一次。') : '') + '</div>');
      出.push('<label class="st-editrow"><span>能不能反复</span><select class="st-edit" data-st7="repeat" data-node="' + storyEsc(n.id) + '"><option value="0"' + (!可0 ? ' selected' : '') + '>否（一次性）</option><option value="1"' + (可0 ? ' selected' : '') + '>是（可重复）</option></select></label>');
      if (可0) 出.push('<label class="st-editrow"><span>次数上限</span><input class="st-edit" data-st7="repeat-max" data-node="' + storyEsc(n.id) + '" value="' + storyEsc((重0.上限 != null ? 重0.上限 : '')) + '" placeholder="留空 = 按规模自动"></label>');
    } catch (eR) {}
    /* 普通卡：本节点战斗。未配置时不创建 n.战斗，节点仍走原有流程。 */
    if (typeof 是GAL卡 === 'function' && !是GAL卡()) {
      try {
        var 战0 = n.战斗 || {};
        出.push('<details class="st-fact-note st-node-battle"><summary>本节点战斗</summary>');
        出.push('<div class="pnote">战斗结束后会保存本场结果。给支线单设结果变量，可以分别连接胜利、失败或撤退后的剧情。</div>');
        出.push('<label class="st-editrow"><span>启用</span><select class="st-edit" data-st-battle-field="启用" data-st-battle-node="' + storyEsc(n.id) + '"><option value="0"' + (!战0.启用 ? ' selected' : '') + '>否</option><option value="1"' + (战0.启用 ? ' selected' : '') + '>是</option></select></label>');
        出.push('<label class="st-editrow"><span>必触发</span><select class="st-edit" data-st-battle-extra="必触发" data-st-battle-node="' + storyEsc(n.id) + '"><option value=""' + (战0.必触发 == null ? ' selected' : '') + '>默认</option><option value="0"' + (战0.必触发 === false ? ' selected' : '') + '>否</option><option value="1"' + (战0.必触发 === true ? ' selected' : '') + '>是</option></select></label>');
        出.push(战0.敌人 == null || typeof 战0.敌人 !== 'object' || (Array.isArray(战0.敌人) && 战0.敌人.every(function (x) { return x == null || typeof x !== 'object'; })) ? '<label class="st-editrow"><span>敌人</span><textarea rows="3" class="st-edit" data-st-battle-extra="敌人" data-st-battle-node="' + storyEsc(n.id) + '" placeholder="每行一名敌人">' + storyEsc(Array.isArray(战0.敌人) ? 战0.敌人.map(function (x) { return x == null ? '' : String(x); }).join('\n') : (战0.敌人 == null ? '' : 战0.敌人)) + '</textarea></label>' : '<div class="st-editrow"><span>敌人</span><span class="pnote">' + (Array.isArray(战0.敌人) ? '已有 ' + 战0.敌人.length + ' 个敌人的配置' : '已有结构化敌人配置') + '；原值保留，不在此多行展开或拼接。</span></div>');
        出.push(Array.isArray(战0.等级) ? '<label class="st-editrow"><span>等级</span><textarea rows="3" class="st-edit" data-st-battle-extra="等级" data-st-battle-node="' + storyEsc(n.id) + '" placeholder="每行一个数字；留空 = 默认">' + storyEsc(战0.等级.map(function (x) { return x == null ? '' : String(x); }).join('\n')) + '</textarea></label>' : '<label class="st-editrow"><span>等级</span><input type="number" min="1" step="1" class="st-edit" data-st-battle-field="等级" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(战0.等级 != null ? 战0.等级 : '') + '" placeholder="留空 = 默认"></label>');
        出.push('<label class="st-editrow"><span>结果变量</span><input class="st-edit" data-st-battle-field="结果变量" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(战0.结果变量 || '') + '" placeholder="如：支线战斗结果"></label>');
        出.push('<label class="st-editrow"><span>关闭变量</span><input class="st-edit" data-st-battle-field="关闭变量" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(战0.关闭变量 || '') + '" placeholder="可选"></label>');
        出.push('<label class="st-editrow"><span>关闭结果</span><textarea rows="3" class="st-edit" data-st-battle-extra="关闭结果" data-st-battle-node="' + storyEsc(n.id) + '" placeholder="每行一个结果，如胜 / 败 / 退；留空 = 默认">' + storyEsc(Array.isArray(战0.关闭结果) ? 战0.关闭结果.map(function (x) { return x == null ? '' : String(x); }).join('\n') : (战0.关闭结果 == null ? '' : 战0.关闭结果)) + '</textarea></label>');
        var 战模0 = (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.战斗模组) || null;
        var 程序遭遇0 = Array.isArray(战模0 && 战模0.程序遭遇) ? 战模0.程序遭遇 : [];
        var 训练家登记0 = [];
        try {
          var 训练家列表0 = 战模0 && window.作者绑定合同 && typeof window.作者绑定合同.登记列表 === 'function' ? window.作者绑定合同.登记列表(战模0) : null;
          训练家登记0 = Array.isArray(训练家列表0 && 训练家列表0.登记) ? 训练家列表0.登记 : [];
        } catch (e登记) {}
        var 宝可梦模式0 = false;
        try { 宝可梦模式0 = typeof opPokemonModule === 'function' && !!opPokemonModule(); } catch (e模组) {}
        if (宝可梦模式0 || 程序遭遇0.length || 训练家登记0.length || (战0.对手登记ID != null && 战0.对手登记ID !== '') || (战0.训练家ID != null && 战0.训练家ID !== '')) {
          出.push('<div class="st-sub">使用已登记的对手</div><div class="pnote">填写登记编号即可引用整队。使用登记阵容时，请清空手填的敌人、等级、特性和敌队。</div>');
          var 非歧义训练家0 = 训练家登记0.filter(function (条) {
            return 条 && String(条.id || '').trim() && !条.歧义;
          });
          [['对手登记ID', '遭遇登记 ID', 程序遭遇0], ['训练家ID', '训练家 ID', 非歧义训练家0]].forEach(function (项) {
            var 列表id = 'st-battle-datalist-' + 项[0] + '-' + n.id;
            var 已见id = Object.create(null);
            var 候选 = 项[2].filter(function (条) {
              var id = String(条 && 条.id || '').trim();
              if (!id || 已见id[id]) return false;
              已见id[id] = true;
              return true;
            }).map(function (条) {
              var id = String(条.id).trim(), 名 = String(条.名 || '').trim();
              return '<option value="' + storyEsc(id) + '"' + (名 ? ' label="' + storyEsc(名) + '">' + storyEsc(名) + '</option>' : '></option>');
            }).join('');
            出.push('<label class="st-editrow"><span>' + 项[1] + '</span><input class="st-edit" data-st-battle-field="' + 项[0] + '" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(战0[项[0]] || '') + '" list="' + storyEsc(列表id) + '"></label><datalist id="' + storyEsc(列表id) + '">' + 候选 + '</datalist>');
          });
        }
        出.push('<details><summary>敌队与战果</summary>');
        出.push('<div class="st-sub">敌队</div>');
        var 敌队0 = Array.isArray(战0.敌队) ? 战0.敌队 : [];
        if (!Array.isArray(战0.敌队) && 战0.敌队 != null) {
          var 原敌队文本 = JSON.stringify(战0.敌队);
          出.push('<div class="st-li dim">保留原敌队数据：<code>' + storyEsc(原敌队文本 == null ? String(战0.敌队) : 原敌队文本) + '</code></div>');
        }
        敌队0.forEach(function (成员, 序号) {
          if (!成员 || typeof 成员 !== 'object' || Array.isArray(成员)) {
            var 原成员文本 = JSON.stringify(成员);
            出.push('<div class="st-li">成员 ' + (序号 + 1) + '（保留原值）：<code>' + storyEsc(原成员文本 == null ? String(成员) : 原成员文本) + '</code></div>');
          } else {
            出.push('<div class="st-sub">成员 ' + (序号 + 1) + '</div>');
            ['名', '等级', '特性', '特性槽', '野生'].forEach(function (字段) {
              if (字段 === '野生') {
                出.push('<label class="st-editrow"><span>野生</span><input type="checkbox" class="st-edit" data-st-battle-team-field="野生" data-st-battle-index="' + storyEsc(序号) + '" data-st-battle-node="' + storyEsc(n.id) + '"' + (成员.野生 ? ' checked' : '') + '></label>');
              } else {
                var 成员值 = 成员[字段];
                var 成员显示值 = 成员值 == null ? '' : (typeof 成员值 === 'object' ? JSON.stringify(成员值) : 成员值);
                出.push('<label class="st-editrow"><span>' + storyEsc(字段) + '</span><input class="st-edit" data-st-battle-team-field="' + storyEsc(字段) + '" data-st-battle-index="' + storyEsc(序号) + '" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(成员显示值) + '"></label>');
              }
            });
          }
          出.push('<div class="st-acts"><button type="button" data-st-battle-team-action="remove" data-st-battle-index="' + storyEsc(序号) + '" data-st-battle-node="' + storyEsc(n.id) + '">移除成员</button></div>');
        });
        出.push('<div class="st-acts"><button type="button" data-st-battle-team-action="add" data-st-battle-index="' + storyEsc(敌队0.length) + '" data-st-battle-node="' + storyEsc(n.id) + '">添加成员</button></div>');
        出.push('<div class="st-sub">结果映射（原始 → 自定义值）</div>');
        var 结果映射0 = 战0.结果映射 || {};
        var 结果键0 = Object.keys(战0.结果映射 || {});
        结果键0.forEach(function (原始, 序号) {
          var 作者值 = 结果映射0[原始];
          var 作者显示值 = 作者值 == null ? '' : (typeof 作者值 === 'object' ? JSON.stringify(作者值) : 作者值);
          出.push('<div class="st-sub">结果 ' + (序号 + 1) + '</div>');
          出.push('<label class="st-editrow"><span>原始</span><input class="st-edit" data-st-battle-result-field="原始" data-st-battle-index="' + storyEsc(序号) + '" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(原始) + '"></label>');
          出.push('<label class="st-editrow"><span>作者</span><input class="st-edit" data-st-battle-result-field="作者" data-st-battle-index="' + storyEsc(序号) + '" data-st-battle-node="' + storyEsc(n.id) + '" value="' + storyEsc(作者显示值) + '"></label>');
          出.push('<div class="st-acts"><button type="button" data-st-battle-result-action="remove" data-st-battle-index="' + storyEsc(序号) + '" data-st-battle-node="' + storyEsc(n.id) + '">移除结果映射</button></div>');
        });
        出.push('<div class="st-acts"><button type="button" data-st-battle-result-action="add" data-st-battle-index="' + storyEsc(结果键0.length) + '" data-st-battle-node="' + storyEsc(n.id) + '">添加结果映射</button></div>');
        出.push('</details>');
        出.push('</details>');
      } catch (eB) {}
    }
    if (n.关系影响 && n.关系影响.length) {
      出.push('<div class="st-sub">关系影响</div>');
      n.关系影响.forEach(function (r) { 出.push('<div class="st-li">' + storyEsc(r.变量 + ' ' + (r.方向 || '') + (r.幅度 != null ? r.幅度 : '') + (r.理由 ? '　' + r.理由 : '')) + '</div>') });
    }
    if (n.关联词条 && n.关联词条.length) {
      出.push('<div class="st-sub">关联词条</div>');
      n.关联词条.forEach(function (t) { 出.push('<div class="st-li">' + storyEsc(typeof t === 'string' ? t : (t.标题 || t.id || '')) + '</div>') });
    }
    var 上游 = Object.keys(上游闭包(n.id)).filter(function (k) { return k !== n.id });
    出.push('<div class="st-sub">上游（锁它会一起锁上）</div>');
    出.push(上游.length ? 上游.map(function (k) {
      var m = 找节点(k);
      return '<div class="st-li"><button class="st-linkbtn" data-st7="go" data-node="' + storyEsc(k) + '" title="点一下选中这个上游事件">' + storyEsc(m ? m.标题 : k) + '</button></div>';
    }).join('') : '<div class="st-li dim">（没有上游，是起点）</div>');
    出.push('<div class="st-acts"><button data-st="lock" data-id="' + storyEsc(n.id) + '">' + (STORY.锁[n.id] ? '解锁这个（上游保留）' : '锁定这个（含上游）') + '</button>' +
      '<button data-st="del-node" data-id="' + storyEsc(n.id) + '">删掉这个事件（连同它的线）</button></div>');
    出.push('</div>');
  } else if (l) {
    var a = 找节点(l.从), b = 找节点(l.到);
    /* **上面一块 = 事件，下面一块 = 变量**（用户 2026-10-18）。 */
    出.push('<div class="st-card st-card-line"><div class="st-card-h">① 事件 · 这条线怎么走</div>');
    出.push('<h4>' + storyEsc(l.选项 || '（没写选项）') + '</h4>');
    出.push('<div class="st-kv"><span>从</span><b>' + storyEsc(a ? a.标题 : l.从) + '</b></div>');
    出.push('<div class="st-kv"><span>到</span><b>' + storyEsc(b ? b.标题 : l.到) + '</b></div>');
    出.push('<div class="st-kv"><span>判断类型</span><b style="color:' + storyColor(l.判断类型) + '">' + storyEsc(l.判断类型) + '</b></div>');
    出.push('<div class="st-kv"><span>门关系</span><b>' + storyEsc(l.门 === '与' ? '与门（要和另一条入边共同满足）' : '或门（任一条到达即可）') + '</b></div>');
    出.push('<div class="st-kv"><span>不满足时</span><b>' + storyEsc(l.不满足 || '隐藏') + '</b></div>');
    出.push('<div class="st-kv"><span>锁定</span><b>' + (l.锁定 ? '🔒 两头都锁了，这条不许改' : '可改（有一头没锁）') + '</b></div>');
    if (l.穿越) 出.push('<div class="st-li" style="color:#7a5cd0">↩ 穿越回过去' + (l.携带 ? '（带着：' + storyEsc(l.携带) + '）' : '（全部重置）') + '</div>');
    if (l.闪回) 出.push('<div class="st-li" style="color:#5c6b7f">↩ 闪回 / 倒叙（合法）</div>');
    if (l.叙事说明) 出.push('<div class="st-sub">给 AI 的叙事说明</div><div class="st-li dim">' + storyEsc(l.叙事说明) + '</div>');
    出.push('<div class="pnote">这一块是「事件之间怎么走」。要改选项 / 判断类型 / 门关系，点下面的「✎ 改这条线」。</div>');
    出.push('</div>');
    /* 变量 / 条件：独立一块方框 */
    出.push('<div class="st-card st-card-cond"><div class="st-card-h">② 变量 · 条件怎么判定</div>');
    出.push('<div class="st-kv"><span>涉及变量</span><b>' + storyEsc((l.涉及变量 || []).join('、') || '（无）') + '</b></div>');
    if (l.条件说明) 出.push('<div class="st-sub">这条线的条件</div><div class="st-li">' + storyEsc(l.条件说明) + '</div>');
    if (l.ejs) 出.push('<div class="st-sub">EJS（编译用）</div><div class="st-li dim" style="word-break:break-all">' + storyEsc(l.ejs) + '</div>');
    if (!l.条件说明 && !l.ejs) 出.push('<div class="st-li dim">无条件 —— 这条线只看先后，不用变量。</div>');
    出.push('<div class="pnote">每条条件前面有「且 / 或」：且＝必须和其他且一起满足；或＝这一条单独满足就算过。</div>');
    出.push('</div>');
    出.push('<div class="st-acts"><button data-st="edit-edge" data-id="' + storyEsc(l.id) + '" class="st-go" style="width:100%;min-height:54px;height:auto;padding:12px 16px;line-height:1.5;font-size:15px;font-weight:800;color:#fff;background:linear-gradient(135deg,#e8890c,#c45d12);border:0;border-radius:13px;box-shadow:0 6px 18px rgba(196,93,18,.35);white-space:normal;word-break:break-word;display:flex;align-items:center;justify-content:center;text-align:center;letter-spacing:.3px">✎ 改这条线（选项 / 条件 / 变量 / 闪回穿越）</button></div>');
    出.push('<div class="st-acts" style="margin-top:6px"><button data-st="del-edge" data-id="' + storyEsc(l.id) + '" class="rbtn tiny ghost" style="height:26px;opacity:.85">删掉这条线（也可以按 Delete 键）</button></div>');
  } else {
    出.push('<h4>点一个事件看看' + (typeof 问 === 'function' ? 问('点事件 = 看它的详情（不再顺手锁定）。要锁就点节点右上角那个锁：锁上会连它的上游一起锁住；已锁的再点一下锁 = 只解锁它自己。「随机重生」只会动没锁的那部分。') : '') + '</h4>');
    出.push('<div class="st-sub">怎么起头' + (typeof 问 === 'function' ? 问('先添加一个事件或导入导图。已有事件设定时，在 AI 辅助中选择“按设定生成导图”。') : '') + '</div>');
    出.push('<div class="st-acts"><button data-st="add-node">＋ 加一个事件</button>' +
      '<button data-st="import">从 graph.json 导入（选文件）</button></div>');
  }
  if (STORY.引用) {
    出.push('<div class="st-sub">给 AI 的话（随机重生用）</div>');
    出.push('<pre class="st-prompt">' + storyEsc(STORY.引用) + '</pre>');
    出.push('<div class="st-acts"><button data-st="copy">复制这段话</button></div>');
  }
  /* ELE-005-fix2（S-08 → galgame 兼容）：右栏只放属性，但 **galgame 的
     数据/素材成果 + 两个弹窗不能丢**。拆分时只保留了 导图属性块()，
     而 storymap-galgame.js 的 GAL详情() 仍挂在 导图详情() 上 —— 这里把它
     接回来：普通卡 GAL详情() 自己返回空串，右栏还是只有属性。 */
  return 出.join('') + (typeof 导图属性块 === 'function' ? 导图属性块() : '') +
    (typeof 导图详情 === 'function' ? 导图详情() : '') +
    (typeof window !== 'undefined' && window.节点视频 && typeof window.节点视频.首胜预设画 === 'function' ? window.节点视频.首胜预设画() : '');
}

/* ---------- 交互 ---------- */
/* 离某列右边缘 8px 以内 = 按在拉条上。返回那一列的 id（'' = 未排那列，不给拉）。 */
function 命中哪条边(ev) {
  var svg = document.getElementById('st-svg');
  if (!svg) return null;
  var r = svg.getBoundingClientRect();
  var x = ev.clientX - r.left, y = ev.clientY - r.top;
  var L = 布局(), 位们 = L.段位 || {}, 找 = null;
  Object.keys(位们).forEach(function (k) {
    if (!k) return;                              /* 「未排时间」那列不让拉 */
    var 位 = 位们[k];
    if (Math.abs(x - (位.x + 位.w)) <= 8 && y > (STORY_段顶 - STORY_表头)) 找 = k;
  });
  return 找;
}

/* ============================================================
   **线的悬停提示：别让人猜「这条线能不能点」。**
   ------------------------------------------------------------
   用户 2026-10-18：线很难点到，不提前知道能点根本不会去点。
   所以：① 每条线常驻一个淡淡的 ✎（悬停变亮、线加粗发光）；
         ② 鼠标移到线上时，光标旁浮一句「✎ 点击改这条线：选项」；
         ③ 点下去还是原来的逻辑（选中 → 右栏可改）。
   ============================================================ */
function 线提示(ev, id, 显) {
  var 旧 = document.getElementById('st-edge-tip');
  if (!显) { if (旧 && 旧.parentNode) 旧.parentNode.removeChild(旧); return }
  var t = 旧;
  if (!t) {
    t = document.createElement('div');
    t.id = 'st-edge-tip';
    t.className = 'st-edge-tip';
    document.body.appendChild(t);
  }
  var 线 = null;
  try { 线 = 连线们().filter(function (x) { return x.id === id })[0] || null; } catch (e0) {}
  var 句 = '✎ 点击改这条线';
  if (线 && 线.选项) 句 += '：' + 线.选项;
  else if (线) 句 += '（选项 / 条件 / 变量）';
  t.textContent = 句;
  var x = (ev && typeof ev.clientX === 'number') ? ev.clientX + 14 : 20;
  var y = (ev && typeof ev.clientY === 'number') ? ev.clientY + 16 : 20;
  var 宽 = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200;
  var 高 = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 800;
  t.style.left = Math.max(8, Math.min(宽 - 280, x)) + 'px';
  t.style.top = Math.max(8, Math.min(高 - 46, y)) + 'px';
}
/* 标签层在节点之后单独一层：线组悬停/选中时把它点亮（不再靠 CSS 父子选择器） */
function 标签显隐(id, 显) {
  if (!id) return;
  var 层 = document.getElementById('st-edge-labels');
  if (!层 || !层.querySelectorAll) return;
  var 们 = 层.querySelectorAll('[data-edge-label]');
  for (var i = 0; i < 们.length; i++) {
    if (们[i].getAttribute('data-edge-label') !== id) continue;
    if (显) 们[i].classList.add('on');
    else if (STORY.选中 !== id) 们[i].classList.remove('on');
    return;
  }
}

function 绑画布() {
  var svg = document.getElementById('st-svg');
  if (!svg) return;
  svg.addEventListener('click', function (ev) {
    /* **点一下也要把拖拽状态清干净。** 有的宿主环境会把 mouseup 吞掉，
       只靠 mouseup/pointerup 收尾不够 —— click 是最后一道保险。 */
    if (STORY.调宽 || STORY.平移 || STORY.拖动) { 画布松手(); return; }
    /* 刚拖完画布（平移）就来的 click 不算「点空白」，别把选中清掉。 */
    if (STORY.刚平移过) return;
    /* 先看是不是按在「列宽手柄」上 —— 那个优先，别当成拖节点/拖背景 */
    /* **按几何命中手柄**：离某列右边缘 8px 以内就算按在拉条上。
       只认那个 10px 宽的 rect 太苛刻 —— 用户点偏一点就变成拖背景（他说「明明想拉伸却在移动」）。 */
    var 手 = ev.target.closest ? ev.target.closest('[data-segwd]') : null;
    var 段id = 手 ? 手.getAttribute('data-segwd') : 命中哪条边(ev);
    if (段id) {
      if (!段id) return;                      /* 「未排时间」那列不让拉 */
      var 列 = null, 列们 = 段们();
      for (var q = 0; q < 列们.length; q++) if (列们[q].id === 段id) 列 = 列们[q];
      if (!列) return;
      STORY.调宽 = { id: 段id, x0: ev.clientX, w0: Number(列.宽) || STORY_段宽, 现宽: Number(列.宽) || STORY_段宽 };
      ev.preventDefault();
      return;
    }
    var g = ev.target.closest ? ev.target.closest('[data-node]') : null;
    if (g) {
      var id = g.getAttribute('data-node');
        /* **单击 = 看详情**（不再锁 —— 用户报「一点导图就自动锁住，都不能查看了」）。锁请点右上角那个锁。 */
      if (STORY.拖动 && STORY.拖动.动过) return;
      if (STORY.刚调过宽) return;
      STORY.选中 = id;
        /* **必须重画。** 少了这一句，右边的详情面板不会刷新 ——
           作者看到的就是「点了没反应」（他报的「锁住之后点不了导图了」就是这个：
           点锁那条路有我顺手写的重画，点节点这条没有）。 */
        renderStorymap();
      return;
    }
    var e = ev.target.closest ? ev.target.closest('[data-edge]') : null;
    /* **点一下固定显示 + 高亮；再点一下取消**（用户要的）。 */
    if (e) {
      var 线id = e.getAttribute('data-edge');
      STORY.选中 = (STORY.选中 === 线id) ? '' : 线id;
      renderStorymap();
      return;
    }
    /* **点空白 = 取消固定与高亮。**
       实测：点第二条时鼠标底下常常已经不是那条线了（重渲染后层级变了），
       于是什么都没发生 —— 用户看到的就是「再点一下没反应」。 */
    if (STORY.选中) { STORY.选中 = ''; renderStorymap(); }
  });
  /* ============================================================
     **拉条自己接管 mousedown。**
     ------------------------------------------------------------
     用户：「点击左右拉的那个横条，目的明显是为了拉伸，而不是移动」。
     只在 svg 上做命中测试不够稳（层级、命中范围、宿主环境都可能出岔子），
     直接绑在拉条元素上 + stopPropagation：按到它就一定是拉伸，绝不会变成拖背景。
     ============================================================ */
  /* **每条线自己接管 click。** 线上还压着自己的文字标签，
     靠冒泡 + 一堆状态守卫太容易漏 —— 直接绑，配合那条 18px 的透明命中带，
     点哪儿都算点在线上（用户报的「很难点到」）。 */
  Array.prototype.slice.call(svg.querySelectorAll('[data-edge]')).forEach(function (线组) {
    var 线id = 线组.getAttribute('data-edge');
    线组.addEventListener('mouseenter', function (ev) { 标签显隐(线id, true); 线组.classList.add('hot'); 线提示(ev, 线id, true); });
    线组.addEventListener('mousemove', function (ev) { 线提示(ev, 线id, true); });
    线组.addEventListener('mouseleave', function () { 线组.classList.remove('hot'); 标签显隐(线id, false); 线提示(null, '', false); });
    线组.addEventListener('click', function (ev) {
      if (!线id) return;
      ev.stopPropagation();
      线提示(null, '', false);
      /* **同一条再点一次 = 取消固定与高亮**（和 svg 上那个处理器一个规矩）。 */
      STORY.选中 = (STORY.选中 === 线id) ? '' : 线id;
      renderStorymap();
    });
  });
  /* 标签层直接接管 click：线组在下面、标签在单独一层，鼠标点在文字上时
     elementFromPoint 会先命中标签，不一定冒泡到线组。作者看得到「回到原剧情」
     这几个字，就应该点它也能选中；选中后右侧详情里的「✎ 改这条线」再打开同一编辑器。 */
  Array.prototype.slice.call(svg.querySelectorAll('[data-edge-label]')).forEach(function (标签组) {
    var 线id = 标签组.getAttribute('data-edge-label');
    if (!线id) return;
    try { 标签组.style.pointerEvents = 'all'; } catch (e) {}
    标签组.addEventListener('click', function (ev) {
      ev.stopPropagation();
      STORY.选中 = 线id;
      renderStorymap();
    });
  });
  /* ============================================================
     **锁：只有点右上角那个锁才锁/解锁**（用户明确要求）
     ------------------------------------------------------------
     和线一样**直接绑**（不靠冒泡 + 状态守卫，那种最容易漏），
     并且 stopPropagation：点锁不会顺带把节点选中、也不会拖起来。
     判定范围靠那个 r=20 的透明圈（整个 40px），不小。
     悬停时加 .hot 类 —— CSS 里放大变亮，作者看得出鼠标在锁上。
     ============================================================ */
  Array.prototype.slice.call(svg.querySelectorAll('[data-lock]')).forEach(function (锁钮) {
    锁钮.addEventListener('click', function (ev) {
      var id = 锁钮.getAttribute('data-lock');
      if (!id) return;
      ev.stopPropagation();
      锁它(id);
      renderStorymap();
    });
    锁钮.addEventListener('mouseenter', function () { 锁钮.classList.add('hot') });
    锁钮.addEventListener('mouseleave', function () { 锁钮.classList.remove('hot') });
  });


  Array.prototype.slice.call(svg.querySelectorAll('[data-segwd]')).forEach(function (条) {
    条.addEventListener('mousedown', function (ev) {
      var id = 条.getAttribute('data-segwd');
      if (!id) return;
      var 列们 = 段们(), 列 = null;
      for (var i = 0; i < 列们.length; i++) if (列们[i].id === id) 列 = 列们[i];
      if (!列) return;
      ev.stopPropagation();
      ev.preventDefault();
      STORY.平移 = null; STORY.拖动 = null;
      STORY.调宽 = { id: id, x0: ev.clientX, w0: Number(列.宽) || STORY_段宽, 现宽: Number(列.宽) || STORY_段宽 };
    });
  });

  /* 拖节点 / 拖背景 */
  svg.addEventListener('mousedown', function (ev) {
    /* **连接柄优先**：按在它上面就是「拉一条线」，不是拖节点、也不是拖背景。
       （第一次我把它插进了 click 处理器 —— 拖拽根本不走 click，于是按柄变成了拖节点。） */
    var 出柄 = ev.target.closest ? ev.target.closest('[data-out]') : null;
    if (出柄 && typeof 导图按出口 === 'function') {
      if (导图按出口(ev, 出柄.getAttribute('data-out'))) { ev.preventDefault(); ev.stopPropagation(); return; }
    }
    var g = ev.target.closest ? ev.target.closest('[data-node]') : null;
    if (g) {
      var id = g.getAttribute('data-node');
      /* 按下去就选中：右栏立刻切到这个节点（用户 2026-10-19） */
      try {
        STORY.选中 = id;
        刷新右栏详情();
        Array.prototype.slice.call(svg.querySelectorAll('[data-node]')).forEach(function (gg) {
          var cls = String(gg.getAttribute('class') || '').replace(/\s*on\b/g, '');
          if (gg === g) cls += ' on';
          gg.setAttribute('class', cls);
        });
      } catch (eSel) {}
      /* 用户 2026-10-19：拖动起点必须取**屏幕上的位置**（渲染缓存），
         不能再算一次布局 —— 两次布局可能因防重叠而不同，第一下就会「弹」。 */
      var p = (STORY.布局缓存 && STORY.布局缓存.节点 && STORY.布局缓存.节点[id]) ? STORY.布局缓存.节点[id] : (布局().节点[id] || { x: 0, y: 0 });
      /* **记下拖动前的段** —— 松手时才比得出「移进去了还是移出来了」。 */
      var 旧段 = (找节点(id) || {}).时间 ? ((找节点(id) || {}).时间.段 || null) : null;
      STORY.拖动 = { id: id, x0: ev.clientX, y0: ev.clientY, px: p.x, py: p.y, 动过: false, 新x: p.x, 新y: p.y, 旧段: 旧段, 旧位置: ((找节点(id) || {}).位置 ? { x: (找节点(id) || {}).位置.x, y: (找节点(id) || {}).位置.y } : null) };
      ev.preventDefault();
      return;
    }
    var 滚动盒 = document.getElementById('st-canvas');
    STORY.平移 = { x0: ev.clientX, y0: ev.clientY,
      左0: 滚动盒 ? 滚动盒.scrollLeft : 0, 顶0: 滚动盒 ? 滚动盒.scrollTop : 0, 动过: false };
    ev.preventDefault();
  });
  /* window 上的监听只挂一次 —— 每次重画都挂一遍的话，拖一下就触发十几次（还会互相打架） */
  if (!STORY.挂过监听) {
    STORY.挂过监听 = true;
    window.addEventListener('mousemove', 画布移动);
    window.addEventListener('mouseup', 画布松手);
    /* **capture 那一遍也要挂。** 页面上别的地方只要 stopPropagation，
       冒泡那一遍就收不到 mouseup —— 状态挂住就变成「松手了还在动」。 */
    document.addEventListener('mouseup', 画布松手, true);
    /* 这三种也要收尾 —— 少一个就会「松手了还在动」 */
    window.addEventListener('pointerup', 画布松手);
    window.addEventListener('pointercancel', 画布松手);
    window.addEventListener('blur', 画布松手);
    document.addEventListener('mouseleave', 画布松手);
  }
  /* **滚轮不再缩放。** 用户要的是「右下都有滚动条、上下左右拉」——
     拦住滚轮做缩放的话，原生滚动就没了（而且那种「缩放」其实很反直觉）。
     现在**普通滚轮 = 原生滚动**（横向也能用 shift+滚轮）；
     缩放走 **Ctrl+滚轮** 或工具条那根拉条（P17）。 */
  绑缩放();
}

/* 拖动事件时，把「落点所在的时间段」那一整列点亮 —— 让人在松手前就知道会归到哪一段 */
/* 纯计算：落点 x 落在哪一段（'' = 不在任何段里） */
function 落点段(边, 新x) {
  var 中 = '';
  var 位们 = (边 && 边.段位) || {};
  Object.keys(位们).forEach(function (k) {
    var 位 = 位们[k];
    if (新x >= 位.x && 新x <= 位.x + 位.w) 中 = k;
  });
  return 中;
}
function 高亮落点(边, 新x) {
  var svg = document.getElementById('st-svg');
  if (!svg) return;
  var 中 = 落点段(边, 新x);
  Array.prototype.slice.call(svg.querySelectorAll('.st-bandbody')).forEach(function (r) {
    var 亮 = 中 && r.getAttribute('data-band') === 中;
    if (亮) r.classList.add('st-band-drop'); else r.classList.remove('st-band-drop');
  });
}
function 清落点高亮() {
  var svg = document.getElementById('st-svg');
  if (!svg) return;
  Array.prototype.slice.call(svg.querySelectorAll('.st-bandbody')).forEach(function (r) { r.classList.remove('st-band-drop') });
}
function 画布移动(ev) {
  if (typeof 导图在拉线 !== 'undefined' && 导图在拉线) {
    if (ev && ev.buttons === 0) { 导图在拉线 = null; if (typeof 清橡皮筋 === 'function') 清橡皮筋(); }
    else { if (typeof 导图拉线中 === 'function') 导图拉线中(ev); return; }
  }
  /* ============================================================
     **没按键的 mousemove = 松手事件丢了。**
     ------------------------------------------------------------
     用户报的：「鼠标一点松开都没用，整个图跟着鼠标一直动」。
     原因：mouseup 在窗口外/元素外发生时收不到，拖拽状态就一直挂着。
     所以每一帧都验一次按键 —— 没按就当场收尾。修的是根，不是补丁。
     ============================================================ */
  if (ev && ev.buttons === 0) {
    if (STORY.调宽 || STORY.拖动 || STORY.平移) 画布松手();
    return;
  }
  if (STORY.调宽) {
    var d0 = STORY.调宽;
    var 新 = Math.max(180, Math.min(1200, d0.w0 + (ev.clientX - d0.x0) / (STORY.视图.k || 1)));
    if (Math.abs(新 - d0.现宽) >= 2) {
      d0.现宽 = 新;
      var 列们 = 段们();
      for (var i = 0; i < 列们.length; i++) if (列们[i].id === d0.id) 列们[i].宽 = Math.round(新);
      renderStorymap();   /* 图不大，整张重画最省心 */
    }
    return;
  }
  if (STORY.拖动) {
    var d = STORY.拖动;
    var dx = ev.clientX - d.x0, dy = ev.clientY - d.y0;
    /* 4px 以内仍算「点一下」，超过才开始拖（用户要的点击/拖动区分）。 */
    if (!d.动过 && Math.abs(dx) + Math.abs(dy) <= 4) return;
    d.动过 = true;
    var n = 找节点(d.id);
    if (n) {
      /* **mousemove 绝不重画、也不写模型**（用户实测：一重画缩放就弹回 100%）。
         这里只算新位置，然后改这个节点自己的 transform —— 松手才落库重画。 */
      var 边 = (STORY.布局缓存 && STORY.布局缓存.节点) ? STORY.布局缓存 : 布局();   /* 用缓存：省掉每帧 O(n²) 防重叠，也不会跟屏幕位置打架 */
      var 新x = Math.round(d.px + dx / (缩放倍数() || 1));
      var 新y = Math.round(d.py + dy / (缩放倍数() || 1));
      /* 拖到哪一段 → 把那一段的列底点亮起来（用户：「甚至出相应时间轴的区域」） */
      try { 高亮落点(边, 新x); } catch (e0) {}
      var 界2 = 边.结构 || { 最大X: 4000, 最大Y: 3000 };
      d.新x = Math.max(8, Math.min(Math.max(24, (界2.最大X || 4000) - 40), 新x));
      d.新y = Math.max(STORY_段顶 + 8, 新y);
      var svg0 = document.getElementById('st-svg');
      var g0 = svg0 ? svg0.querySelector('[data-node="' + d.id + '"]') : null;
      if (g0) g0.setAttribute('transform', 'translate(' + d.新x + ',' + d.新y + ')');
      /* 用户 2026-10-19：改成**按帧整张重画**（小图很快）——
         线 / 三角形箭头 / 标签 / 与门全都按新坐标重算，不会再出现「起点脱离、箭头不动、部分线不动」。 */
      STORY.拖动中 = { id: d.id, x: d.新x, y: d.新y };
      /* 大图降频：≤60 节点每帧画，61~150 每 2 帧，>150 每 3 帧（约 60/30/20fps） */
      d.帧计 = (d.帧计 || 0) + 1;
      var 步帧 = 1;
      try { var 总节点 = 节点们().length; 步帧 = 总节点 <= 60 ? 1 : (总节点 <= 150 ? 2 : 3) } catch (eNF) {}
      if (!d.待画 && typeof requestAnimationFrame === 'function') {
        d.待画 = requestAnimationFrame(function () {
          d.待画 = 0;
          /* 用户 2026-10-19：优先**增量重画**（只动被拖节点 + 相连线/箭头/标签）；
             增量不可用时（与门线 / 没缓存）才退回整张重画（并按节点数降频）。 */
          var 快 = false;
          try { 快 = (typeof 增量重画拖动 === 'function') && 增量重画拖动() } catch (eInc) { 快 = false }
          if (!快) {
            try { renderStorymap() } catch (eRR) {}
            try { 高亮落点(布局(), d.新x) } catch (eHL) {}
          }
        });
      } else if (!d.待画) {
        var 快2 = false;
        try { 快2 = (typeof 增量重画拖动 === 'function') && 增量重画拖动() } catch (eInc2) { 快2 = false }
        if (!快2 && (d.帧计 % 步帧 === 0)) { try { renderStorymap() } catch (eR2) {} }
      }

    }
    return;
  }
  if (STORY.平移) {
    /* 拖动空白 = 平移画布。**4px 以内算点击**（别把手抖当成拖动），超过阈值才滚。
       同时把滚动位置记进 STORY.视图 —— 重画后照原样恢复（用户：拖完不能跳回去）。 */
    var dm = STORY.平移;
    var 移x = ev.clientX - dm.x0, 移y = ev.clientY - dm.y0;
    if (!dm.动过) {
      if (Math.abs(移x) + Math.abs(移y) <= 4) return;
      dm.动过 = true;
    }
    var 盒 = document.getElementById('st-canvas');
    if (盒) {
      盒.scrollLeft = Math.max(0, dm.左0 - 移x);
      盒.scrollTop = Math.max(0, dm.顶0 - 移y);
      STORY.视图.x = 盒.scrollLeft; STORY.视图.y = 盒.scrollTop;
    }
  }
}

function 画布松手() {
  try { 清落点高亮(); } catch (e0) {}
  if (typeof 导图在拉线 !== 'undefined' && 导图在拉线) {
    if (typeof 导图拉线松手 === 'function') 导图拉线松手();
    return;
  }
  if (STORY.调宽) {
    var d0 = STORY.调宽;
    STORY.调宽 = null;
    STORY.刚调过宽 = true;
    setTimeout(function () { STORY.刚调过宽 = false }, 250);
    STORY.提示 = '列宽改成 ' + Math.round(d0.现宽) + 'px 了';
    存导图();
    renderStorymap();
    return;
  }
  var 拖 = STORY.拖动;
  var 拖过 = !!(拖 && 拖.动过);
  var 平移过 = !!(STORY.平移 && STORY.平移.动过);
  if (平移过) {
    /* 拖过画布 = 平移，不是点击：紧跟着的那个 click 别把选中清掉。 */
    STORY.刚平移过 = true;
    try { setTimeout(function () { STORY.刚平移过 = false }, 250) } catch (e1) {}
    var 盒P = document.getElementById('st-canvas');
    if (盒P) { STORY.视图.x = 盒P.scrollLeft || 0; STORY.视图.y = 盒P.scrollTop || 0; }
  }
  var 旧d = 拖 ? (拖.旧段 || null) : null;
  var 旧位0 = (拖 && 拖.旧位置) ? { x: 拖.旧位置.x, y: 拖.旧位置.y } : null;   /* 取消这次移动要用（STORY.拖动 马上会被清空） */
  var 新d = 旧d;
  if (拖过 && 拖) {
    var 拖的 = 找节点(拖.id);
    if (拖的) {
      /* **松手才落库**：拖动过程中模型一个字没改，改的只是 DOM 的 transform。 */
      if (typeof 拖.新x === 'number' && typeof 拖.新y === 'number') {
        拖的.位置 = { x: 拖.新x, y: 拖.新y, 手动: true };   /* 手动标记：之后不再被碰撞推开 */
   /* 用户 2026-10-19 的目标：「拖动任何东西都不影响我现在的布局，除非我自己点位置还原」。
      做法：**第一次拖动就把当前整张布局冻结下来** —— 把每个节点屏幕上现有的坐标写进 位置；
      之后自动排布、防重叠都不再动别人；段宽/适配宽度仍会清掉 x 让列对齐（y 不动）；
      只有「↺ 位置还原」会清掉这些位置、恢复自动排布。 */
   try {
     STORY.手动排布 = true;
     var 缓 = STORY.布局缓存;
     if (缓 && 缓.节点) {
       ((STORY.图 && STORY.图.节点) || []).forEach(function (nd) {
         if (!nd || nd.id === 拖的.id) return;
         var p = 缓.节点[nd.id];
         if (!p) return;
         nd.位置 = { x: Math.round(p.x), y: Math.round(p.y), 手动: true };
       });
     }
   } catch (e冻) {}
      }
      /* **落点决定段**：x 落在哪一段里，就归哪一段；落在所有段之外 = 移出。 */
      if (拖的.时间) {
        var 位们 = 布局().段位 || {};
        var 落x = 拖的.位置 && typeof 拖的.位置.x === 'number' ? 拖的.位置.x : null;
        var 定 = null;
        Object.keys(位们).forEach(function (k) {
          var b = 位们[k];
          if (落x == null) return;
          if (落x + 12 >= b.x && 落x <= b.x + b.w) 定 = k;
        });
        if (落x != null && 定 !== 旧d) {
          拖的.时间.段 = 定;          /* null = 移出所有时间段 */
          拖的.时间.任意 = false;     /* 「任意」和段互斥 */
          新d = 定;
        }
      }
      STORY.提示 = '挪了「' + (拖的.标题 || '') + '」的位置';
      存导图();
    }
  }
  /* **先清状态再重画** —— renderStorymap 在拖动中会被直接挡掉。 */
  /* 松手：清掉拖动中的临时坐标（接下来按真实落点重画） */
  STORY.拖动中 = null;
  STORY.拖动 = null; STORY.平移 = null;
  if (拖过) {
    renderStorymap();
    /* **移进 / 移出某个时间段 → 问一句要不要改词条里的时间**（用户要的）。 */
    if (旧d !== 新d && typeof 导图问改时间 === 'function') { try { 导图问改时间(找节点(拖.id), 旧d, 新d, 旧位0) } catch (e) { } }
  }
  /* 拖完看一眼：图要是整个跑出视野了，**只滚回来、不改缩放**
     （以前这里调 适应窗口()，会顺手把缩放打回 100% —— 用户报的「松手也弹回」）。 */
  /* 用户 2026-10-19：**视角绝不跟随节点** —— 这里原来会把画布滚到被拖的节点上，
     看着就是「拉一下整个窗口跟着弹」。现在一律不动视图，只有制作者自己拖空白/滚轮才动。 */
}

/* 用户 2026-10-19：只问「这一个节点」在不在视野里（整图出界判断会把视图甩到很远的地方） */
function 节点出界(id) {
  try {
    var 盒 = document.getElementById('st-canvas'), svg = document.getElementById('st-svg');
    if (!盒 || !svg || !id) return false;
    var g = svg.querySelector('[data-node="' + id + '"]');
    if (!g) return false;
    var c = 盒.getBoundingClientRect(), r = g.getBoundingClientRect();
    return !(r.right > c.left + 20 && r.left < c.right - 20 && r.bottom > c.top + 20 && r.top < c.bottom - 20);
  } catch (e) { return false }
}
/* 图在不在视野里：所有节点的屏幕框都不和画布相交 = 出界 */
function 图出界了() {
  var 盒 = document.getElementById('st-canvas'), svg = document.getElementById('st-svg');
  if (!盒 || !svg) return false;
  var c = 盒.getBoundingClientRect();
  var gs = svg.querySelectorAll('[data-node]');
  if (!gs.length) return false;
  for (var i = 0; i < gs.length; i++) {
    var r = gs[i].getBoundingClientRect();
    if (r.right > c.left + 40 && r.left < c.right - 40 && r.bottom > c.top + 20 && r.top < c.bottom - 20) return false;
  }
  return true;
}
/* 拖完节点若跑出视野：**只滚动画布把它找回来，绝不改缩放**（适应窗口() 会重置到 100%） */
function 滚节点进视野(id) {
  var 盒 = document.getElementById('st-canvas'), svg = document.getElementById('st-svg');
  if (!盒 || !svg) return false;
  var g = svg.querySelector('[data-node="' + id + '"]');
  if (!g) return false;
  var c = 盒.getBoundingClientRect(), r = g.getBoundingClientRect();
  var dx = 0, dy = 0;
  if (r.left < c.left + 24) dx = r.left - c.left - 24;
  else if (r.right > c.right - 24) dx = r.right - c.right + 24;
  if (r.top < c.top + 24) dy = r.top - c.top - 24;
  else if (r.bottom > c.bottom - 24) dy = r.bottom - c.bottom + 24;
  if (!dx && !dy) return false;
  盒.scrollLeft = Math.max(0, (盒.scrollLeft || 0) + dx);
  盒.scrollTop = Math.max(0, (盒.scrollTop || 0) + dy);
  STORY.视图.x = 盒.scrollLeft; STORY.视图.y = 盒.scrollTop;
  return true;
}

/* ============================================================
   **资料迁出画布（预览 → 确认 → 原子改图）**（用户 2026-10-18）
   ------------------------------------------------------------
   概念/人物是设定资料，不该画在剧情主轴里。迁移做三件事：
     ① 复用/新建设定库同名词条（骨架）；② 挂到引用它的事件「关联词条」；③ 删节点与相关连线。
   先弹预览（逐条列清楚），确认后才写；执行前 JSON 快照，失败整图回滚。
   ============================================================ */
function 资料们() {
  var 图 = STORY.图 || {};
  return (图.节点 || []).filter(function (n) {
    var b = (typeof 节点板块 === 'function') ? String(节点板块(n)) : '事件';
    return b === 'concept' || b === 'entity';
  });
}
function 资料迁出预览() {
  var 图 = STORY.图 || {};
  var 资 = 资料们();
  if (!资.length) { STORY.提示 = '没有概念 / 人物节点，不用迁'; renderStorymap(); return }
  var 节点 = 图.节点 || [], 线们 = 图.连线 || [];
  var 详情 = [], 线数 = 0;
  资.forEach(function (n) {
    var 题 = String(n.标题 || n.id).trim();
    var 引 = 节点.filter(function (e) { return e.id !== n.id && Array.isArray(e.关联词条) && e.关联词条.indexOf(题) >= 0 });
    var 邻 = 线们.filter(function (l) { return l.从 === n.id || l.到 === n.id }); 线数 += 邻.length;
    var 有词条 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries.some(function (e) { return String(e.title || '') === 题 }) : false;
    详情.push('· 「' + 题 + '」' + (有词条 ? '' : '（新建骨架词条）') + ' → ' + (引.length ? '已挂 ' + 引.length + ' 个事件' : '没有事件引用（会挂到相邻事件）') + '；断 ' + 邻.length + ' 条线');
  });
  var 说明 = '会做三件事：① 变成设定库词条（已有同名就复用）；② 挂到相关事件的「关联词条」；③ 从画布删掉这些节点和 ' + 线数 + ' 条相关连线。\n执行前会自动存一份导图快照，失败整图回滚。\n\n' + 详情.join('\n');
  var 做 = function () { 资料迁出执行(资); };
  if (typeof 开时间框 === 'function') 开时间框({ 题: '把 ' + 资.length + ' 个资料节点迁出画布？', 说明: 说明, 按钮: [{ 文: '取消' }, { 文: '确认迁移', 主: true, 做: 做 }] });
  else if (typeof 弹文本 === 'function') 弹文本({ 标题: '资料迁出（预览）', 值: 说明 + '\n\n（这个环境没有确认框，未执行迁移）' });
  else { STORY.提示 = '这个环境没有对话框，未执行迁移'; renderStorymap(); }
}
function 资料迁出执行(资) {
  if (!资 || !资.length) return;
  var 图 = STORY.图;
  var 快照 = null;
  try { 快照 = JSON.parse(JSON.stringify(图)) } catch (e0) {}
  var ids = {}; 资.forEach(function (n) { ids[n.id] = 1 });
  var 题们 = 资.map(function (n) { return String(n.标题 || '').trim() });
  /* 把标题挂到引用它的事件；没人引用就挂到相邻事件 */
  (图.节点 || []).forEach(function (e) {
    if (ids[e.id]) return;
    var 邻名 = [];
    ((图.连线) || []).forEach(function (l) {
      if (l.从 === e.id && ids[l.到]) 邻名.push(String((资.filter(function (x) { return x.id === l.到 })[0] || {}).标题 || '').trim());
      if (l.到 === e.id && ids[l.从]) 邻名.push(String((资.filter(function (x) { return x.id === l.从 })[0] || {}).标题 || '').trim());
    });
    邻名.forEach(function (题) {
      if (!题) return;
      if (!Array.isArray(e.关联词条)) e.关联词条 = [];
      if (e.关联词条.indexOf(题) < 0) e.关联词条.push(题);
    });
  });
  /* 补词条（异步，一次一条；没有这个函数就只做挂接+删节点） */
  var i = 0, 成功 = 0;
  function 收尾(ok) {
    try {
      图.连线 = (图.连线 || []).filter(function (l) { return !(ids[l.从] || ids[l.到]) });
      图.节点 = (图.节点 || []).filter(function (x) { return !ids[x.id] });
      STORY.选中 = '';
      STORY.提示 = '资料迁出完成：' + (ok || 成功) + ' 个变成设定库词条，' + 资.length + ' 个节点已移出画布';
      存导图();
      renderStorymap();
    } catch (e) {
      if (快照) STORY.图 = 快照;
      STORY.提示 = '迁移失败，已回滚：' + ((e && e.message) || e);
      renderStorymap();
    }
  }
  function 下一个() {
    if (i >= 资.length) { 收尾(成功); return }
    var n = 资[i++];
    if (typeof 给节点补词条 === 'function') 给节点补词条(n, function (好) { if (好) 成功++; setTimeout(下一个, 60) });
    else setTimeout(下一个, 0);
  }
  try { 下一个() } catch (e) { if (快照) STORY.图 = 快照; STORY.提示 = '迁移失败，已回滚：' + ((e && e.message) || e); renderStorymap() }
}
/* 资料节点（概念/人物）= 不画在画布上，只进左栏「资料层」（用户 2026-10-18） */
function 是资料节点(n) {
  if (!n) return false;
  var b = (typeof 节点板块 === 'function') ? String(节点板块(n)) : '';
  if (b === 'concept' || b === 'entity' || b === '概念' || b === '人物' || b === '实体') return true;
  var t = String(n.类型 || '');
  return t === '概念' || t === '人物' || t === '实体';
}
function 是资料id(id) {
  try {
    var ns = (STORY.图 && STORY.图.节点) || [];
    for (var i = 0; i < ns.length; i++) if (ns[i] && ns[i].id === id) return 是资料节点(ns[i]);
  } catch (e) {}
  return false;
}
function 是资料端(l) {
  try {
    var ns = (STORY.图 && STORY.图.节点) || [];
    var a = ns.filter(function (x) { return x.id === l.从 })[0];
    var b = ns.filter(function (x) { return x.id === l.到 })[0];
    return 是资料节点(a) || 是资料节点(b);
  } catch (e) { return false }
}

function 重画位置(id) {
  var svg = document.getElementById('st-svg');
  if (!svg) return;
  var g = svg.querySelector('[data-node="' + id + '"]');
  if (!g) return;
  var p = 布局().节点[id];
  if (p) g.setAttribute('transform', 'translate(' + p.x + ',' + p.y + ')');
}

/* ============================================================
   **缩放（P17：导图可视化 + 滚轮缩放 + 大小拉条）**
   ------------------------------------------------------------
   分三档画，免得缩到一半字全糊、拉到最大又是一堆看不懂的小方块：
     < 60%     只留序号 + 标题（一眼看结构）
     60%~119%  加「类型 · 几个人」与 CG 徽标
     ≥ 120%    才给缩略图与表情（.st-nodethumb / .st-emo，由 galgame 扩展出）
   倍数夹在 40%~200%；**普通滚轮就是缩放**（Shift+滚轮横向滚），拖空白平移，滚动条照旧可用。
   ============================================================ */
function 缩放倍数() {
  var k = Number((STORY && STORY.视图) ? STORY.视图.k : 1);
  return Math.max(0.4, Math.min(2, isFinite(k) && k > 0 ? k : 1));
}
function 缩放档(k) {
  var n = Math.max(0.4, Math.min(2, Number(k) || 1));
  if (n < 0.6) return 'low';
  if (n < 1.2) return 'mid';
  return 'high';
}
/* 取 SVG 的**原始尺寸**（不缩放）。缩放只在外层 .st-stage 上做，SVG 本身永远是这个大小。 */
function 导图基尺寸() {
  var svg = document.getElementById('st-svg');
  if (!svg) return null;
  var vb = String(svg.getAttribute('viewBox') || '').split(/\s+/);
  var w = Number(svg.getAttribute('width')) || Number(vb[2]) || 0;
  var h = Number(svg.getAttribute('height')) || Number(vb[3]) || 0;
  if (!(w > 0) || !(h > 0)) return null;
  return { w: w, h: h };
}
/* 把缩放套到外层容器：只改 transform / transform-origin 与宽高，**绝不动 SVG 的 width/height**。 */
function 套缩放(k) {
  var 倍 = Math.max(0.4, Math.min(2, Number(k) || 1));
  var stage = document.getElementById('st-stage');
  var 基 = 导图基尺寸();
  if (stage) {
    stage.style.transformOrigin = '0 0';
    stage.style.transform = 'scale(' + 倍 + ')';
    if (基) {
      stage.style.width = Math.round(基.w * 倍) + 'px';
      stage.style.height = Math.round(基.h * 倍) + 'px';
    }
  }
  var svg = document.getElementById('st-svg');
  if (svg) {
    svg.setAttribute('data-k', String(倍));
    svg.setAttribute('class', String(svg.getAttribute('class') || '').replace(/\st-lod-(low|mid|high)/g, '') + ' st-lod-' + 缩放档(倍));
  }
  return 倍;
}
/* 设缩放：只改外层容器的 transform 与档位类，不清 DOM —— 拖动/滚动位置都保住 */
function 设缩放(倍数, 锚点) {
  var k = Math.max(0.4, Math.min(2, Number(倍数) || 1));
  k = Math.round(k * 100) / 100;
  if (!STORY.视图 || typeof STORY.视图 !== 'object') STORY.视图 = { k: 1, x: 0, y: 0 };
  var 盒 = document.getElementById('st-canvas');
  if (typeof prefsSave === 'function') prefsSave();
  if (!导图基尺寸()) { STORY.视图.k = k; return k }
  var 旧 = 缩放倍数();
  /* 锚点：以鼠标（或视口中心）为参照 —— 缩放前后指的那一点尽量不跑 */
  var 位x = (锚点 && typeof 锚点.x === 'number') ? 锚点.x : (盒 ? 盒.clientWidth / 2 : 0);
  var 位y = (锚点 && typeof 锚点.y === 'number') ? 锚点.y : (盒 ? 盒.clientHeight / 2 : 0);
  if (!isFinite(位x)) 位x = 0;
  if (!isFinite(位y)) 位y = 0;
  var 滚左 = 盒 ? (盒.scrollLeft || 0) : 0, 滚上 = 盒 ? (盒.scrollTop || 0) : 0;
  STORY.视图.k = k;
  套缩放(k);
  if (盒) {
    var 比 = 旧 > 0 ? k / 旧 : 1;
    盒.scrollLeft = Math.max(0, Math.round((滚左 + 位x) * 比 - 位x));
    盒.scrollTop = Math.max(0, Math.round((滚上 + 位y) * 比 - 位y));
    STORY.视图.x = 盒.scrollLeft; STORY.视图.y = 盒.scrollTop;
  }
  try {
    var b = document.querySelector('.st-zoomv');
    if (b) b.textContent = Math.round(k * 100) + '%';
    var s = document.querySelector('[data-st="zoom"]');
    if (s) s.value = String(Math.round(k * 100));
  } catch (e) {}
  return k;
}
function 绑缩放() {
  try {
    var 条 = document.querySelector('[data-st="zoom"]');
    if (条 && !条.__绑过) {
      条.__绑过 = true;
      条.addEventListener('input', function () { 设缩放(Number(条.value) / 100) });
    }
    var 盒 = document.getElementById('st-canvas');
    if (盒 && !盒.__绑过滚轮) {
      盒.__绑过滚轮 = true;
      盒.addEventListener('scroll', function () {
        if (!盒.isConnected || 盒.__当前视图 !== STORY.视图 || !盒.clientWidth || !盒.clientHeight) return;
        STORY.视图.x = 盒.scrollLeft;
        STORY.视图.y = 盒.scrollTop;
        if (typeof prefsSave === 'function') prefsSave();
      }, { passive: true });
      盒.addEventListener('wheel', function (ev) {
        /* **普通滚轮就是缩放**（用户 2026-10-17 晚：「这个放大和缩小，用鼠标滚轮也要能实现啊」）。
           早先试过「只让 Ctrl+滚轮缩放、普通滚轮留给原生滚动」，用户不喜欢 ——
           所以现在：滚轮 = 缩放（以指针为锚点）；
           Shift+滚轮 = 横向滚动；滚动条本身照旧能拖（右下两个滚动条不冲突）。
           触控板双指缩放的 ctrlKey 合成事件也走这一支。 */
        /* 用户 2026-10-19：拖动导图时滚轮不参与缩放 ——
           拖动中滚一下滚轮会「以指针为锚点缩放」，看起来就是整个界面乱弹/突然放大。 */
        try { if (STORY.拖动 || STORY.平移 || (document.querySelector('[data-st-grip]') || {}).__拖中) return } catch (eD) {}
        var r = 盒.getBoundingClientRect();
        if (ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
          ev.preventDefault();
          盒.scrollLeft = Math.max(0, (盒.scrollLeft || 0) + (ev.deltaY || ev.deltaX || 0));
          STORY.视图.x = 盒.scrollLeft; STORY.视图.y = 盒.scrollTop || 0;
          return;
        }
        /* 用户 2026-10-19：缩放到极限后继续滚 = **正常页面滚动**（不再被吞掉）。
           做法：先算新倍数，没变化就直接 return，不 preventDefault —— 交给浏览器滚页面。 */
        var 步 = (ev.deltaY > 0 ? -0.1 : 0.1);
        var 现 = 缩放倍数();
        var 新 = Math.max(0.4, Math.min(2, Math.round((现 + 步) * 100) / 100));
        if (Math.abs(新 - 现) < 0.001) return;   /* 到顶/到底：放行给页面滚动 */
        ev.preventDefault();
        设缩放(新, { x: ev.clientX - r.left, y: ev.clientY - r.top });
      }, { passive: false });
    }
  } catch (e) {}
}

/* 用户 2026-10-19：拖段宽**不许改变当前导图位置** —— 记一个「视口中心附近的节点 + 它在屏幕上的偏移」，
   重画后按新坐标把它放回原来的屏幕位置，视觉上内容不跳。 */
function 记视图锚点() {
  try {
    var 盒 = document.getElementById('st-canvas');
    var 缓 = STORY.布局缓存;
    if (!盒 || !盒.clientWidth || !缓 || !缓.节点) return null;
    var k = (typeof 缩放倍数 === 'function' ? 缩放倍数() : 1) || 1;
    var cx = 盒.scrollLeft + 盒.clientWidth / 2, cy = 盒.scrollTop + 盒.clientHeight / 2;
    var 最佳 = null, 最近 = 1e18;
    Object.keys(缓.节点).forEach(function (id) {
      var p = 缓.节点[id]; if (!p) return;
      var sx = p.x * k + (Number(p.w) || STORY_节点宽) * k / 2;
      var sy = p.y * k + STORY_节点高 * k / 2;
      var d = (sx - cx) * (sx - cx) + (sy - cy) * (sy - cy);
      if (d < 最近) { 最近 = d; 最佳 = { id: id, ox: sx - 盒.scrollLeft, oy: sy - 盒.scrollTop } }
    });
    return 最佳;
  } catch (e) { return null }
}
function 回视图锚点(a) {
  try {
    if (!a) return false;
    var 盒 = document.getElementById('st-canvas');
    var 缓 = STORY.布局缓存;
    if (!盒 || !缓 || !缓.节点 || !缓.节点[a.id]) return false;
    var k = (typeof 缩放倍数 === 'function' ? 缩放倍数() : 1) || 1;
    var p = 缓.节点[a.id];
    var sx = p.x * k + (Number(p.w) || STORY_节点宽) * k / 2;
    var sy = p.y * k + STORY_节点高 * k / 2;
    var 最x = Math.max(0, (盒.scrollWidth || 0) - (盒.clientWidth || 0));
    var 最y = Math.max(0, (盒.scrollHeight || 0) - (盒.clientHeight || 0));
    盒.scrollLeft = Math.max(0, Math.min(最x, sx - a.ox));
    盒.scrollTop = Math.max(0, Math.min(最y, sy - a.oy));
    STORY.视图.x = 盒.scrollLeft; STORY.视图.y = 盒.scrollTop;
    return true;
  } catch (e) { return false }
}
try { if (typeof window !== 'undefined') { window.记视图锚点 = 记视图锚点; window.回视图锚点 = 回视图锚点 } } catch (eM) {}

function 用视图() {
  var 盒 = document.getElementById('st-canvas');
  if (!盒) return;
  /* 每次重画后重新套 transform（缩放）—— 只改外层容器，SVG 尺寸始终是原始尺寸。 */
  套缩放(缩放倍数());
  /* 用户 2026-10-19：「段宽拖多了，导图连时间轴全都消失」——
     段缩一变小，内容宽/高骤减，而这里还按旧视图的 scrollLeft/Top 去滚，
     就滚到了内容外面的空白区（看起来就是全没了）。现在一律夹在可滚范围内。 */
  var 想x = Number(STORY.视图.x) || 0, 想y = Number(STORY.视图.y) || 0;
  /* 只有**真量得到尺寸**时才夹（测试/隐藏状态下 clientWidth=0，夹了会把位置清 0，破坏「重画后位置保住」） */
  var 有量 = (盒.scrollWidth || 0) > 0 && (盒.clientWidth || 0) > 0;
  if (有量) {
    盒.__当前视图 = STORY.视图;
    var 最x = Math.max(0, (盒.scrollWidth || 0) - (盒.clientWidth || 0));
    var 最y = Math.max(0, (盒.scrollHeight || 0) - (盒.clientHeight || 0));
    盒.scrollLeft = Math.max(0, Math.min(最x, 想x));
    盒.scrollTop = Math.max(0, Math.min(最y, 想y));
    STORY.视图.x = 盒.scrollLeft;
    STORY.视图.y = 盒.scrollTop;
  } else {
    盒.scrollLeft = 想x;
    盒.scrollTop = 想y;
  }
}



function 适应窗口() {
  /* 「回到全图」= 缩放回 100% + 滚回左上角（内容是原生滚动，滚动条说了算）。 */
  var 盒 = document.getElementById('st-canvas');
  if (!盒) return;
  if (缩放倍数() !== 1) 设缩放(1);
  STORY.视图.x = 0; STORY.视图.y = 0;
  盒.scrollLeft = 0; 盒.scrollTop = 0;
  STORY.提示 = '已经回正：缩放 100%，滚回左上角（下面横向、右面纵向两条滚动条）';
}

/* ---------- 给 AI 的话（随机重生）---------- */

/* ============================================================
   随机重生 · 卡型分叉与上限（用户 2026-10-19：「是否按不同模式划分？galgame 和普通卡」）
   ------------------------------------------------------------
   · galgame：结构设计师口径 —— 正文第一行【时间：段名】、变量后果（好感度/心轴）、
     幂等旗标 / 次数变量、演出与 CG 可留空后补；
   · 普通卡：不写 galgame 专属那套（立绘 / 好感度心轴 / 场景切换），
     但对话必须用 say 协议 【say 角色 心情】台词【/say】（普通卡「输出格式规定」要求）；
   · 上限（两种卡一样）：时间轴 ≤ 8 段；新增事件 ≤ 20 个（不少于 6）；连线 ≤ 30 条。
     超出的在合并前截掉，并报「已削掉什么」，不许静默。
   ============================================================ */
function 重生卡型说明() {
  var gal = true;
  try { gal = (typeof 是GAL卡 === 'function') ? !!是GAL卡() : true } catch (e) { gal = true }
  var 换行 = String.fromCharCode(10);
  if (gal) {
    return [
      '【卡型：galgame】',
      '· 事件正文第一行必须 【时间：段名】；正文 = 起因 / 经过 / 结果 三拍 + 变量后果（如 好感度_X +2、旗_X_Y = 1）+ 触发门槛；',
      typeof 事件正文规范 !== 'undefined' ? 事件正文规范.叙事说明() : '',
      '· 一次性事件写幂等旗标 旗_<人物>_<事件键>；可重复写 次数_<事件键> + 门槛「次数_X < 上限」；',
      '· 节点字段：标题 / 类型 / 场景 / 人物 / 因 / 事 / 果 / 关系影响 / 门槛 / 置位；演出与 CG 可以留空，之后在「演出 · 子图」里补。'
    ].join(换行);
  }
  return [
    '【卡型：普通卡】',
    '· 不要写 galgame 专属内容：不写立绘 / 表情 / 好感度心轴 / 场景切换标记；',
    '· 台词必须用 say 协议：【say 角色 心情】台词【/say】（普通卡的「输出格式规定」就是这么要求的）；',
    '· 事件正文第一行仍要 【时间：段名】，然后 起因 / 经过 / 结果 三拍；变量后果与触发门槛照写（没有就写「无」）；',
    typeof 事件正文规范 !== 'undefined' ? 事件正文规范.叙事说明() : '',
    '· 不需要 演出 / CG。'
  ].join(换行);
}
var 重生上限 = { 段: 8, 新增点: 20, 新增点下限: 6, 线: 30 };

function 拼重生提示词() {
  var ns = 节点们(), ls = 连线们();
  var 锁的 = ns.filter(function (n) { return STORY.锁[n.id] });
  var 没锁 = ns.filter(function (n) { return !STORY.锁[n.id] });
  var 出 = [];
  出.push('【任务】重画这张卡的剧情导图，只动「未锁定」的部分。');
  出.push('');
  出.push(重生卡型说明());
  出.push('');
  出.push('【数量上限】时间轴最多 ' + 重生上限.段 + ' 段；新增事件最多 ' + 重生上限.新增点 + ' 个（不少于 ' + 重生上限.新增点下限 + ' 个）；连线最多 ' + 重生上限.线 + ' 条。超出的会被截掉。');
  出.push('');
  出.push('## 硬约束：锁定的部分一个字都不许改（' + 锁的.length + ' 个事件）');
  锁的.forEach(function (n) {
    出.push('- ' + n.标题 + '（' + n.类型 + (n.场景 ? ' · ' + n.场景 : '') + '）');
    ls.filter(function (l) { return l.从 === n.id && STORY.锁[l.到] }).forEach(function (l) {
      var m = 找节点(l.到);
      出.push('    → ' + (l.选项 || '（无选项）') + ' ：' + (m ? m.标题 : l.到) + '（' + l.判断类型 + '）');
    });
  });
  出.push('');
  出.push('## 可以改的部分（' + 没锁.length + ' 个事件）');
  没锁.forEach(function (n) { 出.push('- ' + n.标题 + '（' + n.类型 + '）') });
  出.push('');
  出.push('## 已有的词条（从这里取材，尤其事件词条）');
  try {
    var 条 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
    var 事件 = 条.filter(function (e) { return e.board === 'event' });
    var 其他 = 条.filter(function (e) { return e.board !== 'event' });
    var 取正文 = function (e) {
      var c = e && e.content;
      if (c && typeof c === 'object') c = c.text || c.正文 || c.html || c.body || '';
      return String(c == null ? '' : c).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    };
    事件.slice(0, 40).forEach(function (e) {
      var 正 = 取正文(e);
      出.push('- [事件] ' + e.title + (正 ? '：' + 正 : ''));
    });
    其他.slice(0, 30).forEach(function (e) { 出.push('- [' + (e.board === 'entity' ? '人物' : '规矩') + '] ' + e.title) });
  } catch (e) { 出.push('（没读到词条）') }
  出.push('');
  出.push('## 输出要求');
  出.push('0. **未锁事件的标题尽量沿用现有标题** —— 改了名会被当成新事件，旧节点还留在图上。');
  出.push('1. 只输出未锁定部分的**新导图**（新增/改写的节点与连线），锁定的别重写。');
  出.push('2. 新分支必须从锁定区的出口长出去，不许接在锁定区中间。');
  出.push('3. 每个新事件写：标题 / 类型 / 场景 / 人物 / 因 / 事 / 果 / 关系影响 / 门槛。');
  出.push('4. 连线写：从 / 到 / 选项文本 / 条件（用哪个变量、什么判断类型）。');
  出.push('5. 每条分支要么能走回主干，要么明确标成结局。');
  出.push('');
  出.push('【只输出这个 JSON，不要解释、不要 markdown 围栏】');
  出.push('{"时间轴":[{"名":"…","起":"0001-01-01","止":"0001-01-02"}],"节点":[{"标题":"…","类型":"主干","场景":"…","人物":["…"],"因":"…","事":"…","果":"…","门槛":{"说明":"…","ejs":""},"关系影响":[],"置位":[],"时间":{"段":"段名","锚定":"自由","任意":false}}],"连线":[{"从":"标题","到":"标题","选项":"…","判断类型":"无条件","涉及变量":[],"条件说明":"","存疑":false}]}');
  出.push('节点数组只写未锁 / 新增的事件；锁定的事件不要重写（连线可以引用它们的标题）。');
  return 出.join('\n');
}

function 造节点(图) {
  if (!图 || typeof 图 !== 'object') 图 = 空图();
  if (!Array.isArray(图.节点)) 图.节点 = [];
  if (!Array.isArray(图.连线)) 图.连线 = [];
  var 号 = 图.节点.length + 1;
  var id = storyId('n');
  图.节点.push({ id: id, 标题: '新事件 ' + 号, 类型: '主干', 场景: '', 人物: [], 音乐: {}, cg: null,
    时间锚: {}, 门槛: {}, 关系影响: [], 关联词条: [], 锁定: false, 位置: null });
  /* 从最后一个节点接一条线过去 —— 不然新节点是孤立的，看不出走向 */
  var 末 = 图.节点.filter(function (n) { return n.id !== id }).slice(-1)[0];
  var 末非流 = (末 && typeof 节点板块 === 'function') && (function (b) { return b === 'concept' || b === 'entity' })(String(节点板块(末)));
  if (末 && !末非流) 图.连线.push({ id: storyId('l'), 从: 末.id, 到: id, 选项: '', 条件: null, 判断类型: '无条件', 涉及变量: [], ejs: null, 不满足: '隐藏', 错过型: false });
  if (!图.起点) 图.起点 = 图.节点[0].id;
  return { id: id, 末: 末 };
}

function 加节点() {
  if (STORY.卡内剧情) {
    var 身份 = 取工作台身份();
    var 候选图 = 克隆图(STORY.图 || 空图());
    if (!候选图) { STORY.提示 = '加节点失败：当前导图无法复制'; renderStorymap(); return; }
    var 候选造 = 造节点(候选图);
    var 话 = '加了一个事件' + (候选造.末 ? '，并从「' + 候选造.末.标题 + '」接了一条线' : '');
    提交卡内剧情候选(候选图).then(function (成) {
      if (!成 || !同工作台身份(身份)) return;
      身份.story.选中 = 候选造.id;
      身份.story.提示 = 话;
      if (typeof renderStorymap === 'function') renderStorymap();
    });
    return;
  }
  if (!STORY.图) STORY.图 = 空图();
  var 造 = 造节点(STORY.图);
  STORY.选中 = 造.id;
  STORY.提示 = '加了一个事件' + (造.末 ? '，并从「' + 造.末.标题 + '」接了一条线' : '');
  存导图();
  renderStorymap();
}

function 导入图(文) {
  var j = null;
  try { j = JSON.parse(文) } catch (e) { STORY.提示 = '这份 JSON 读不动：' + e.message; renderStorymap(); return false; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) { STORY.提示 = '导入失败：不是剧情图对象'; renderStorymap(); return false; }
  if (STORY.卡内剧情) {
    var 问题 = 图结构问题(j, true);
    if (问题) { STORY.提示 = '导入失败：' + 问题; renderStorymap(); return false; }
    if (!j.起点 || !j.节点.some(function (n) { return n.id === j.起点; })) { STORY.提示 = '导入失败：还没有可用起点'; renderStorymap(); return false; }
  }
  var 图 = 规整图(j);
  if (STORY.卡内剧情) {
    var 身份 = 取工作台身份();
    return 提交卡内剧情候选(图).then(function (成) {
      if (!成 || !同工作台身份(身份)) return false;
      身份.story.有没有 = true;
      身份.story.直线 = (身份.story.图.直线 === undefined || 身份.story.图.直线 === null) ? true : !!身份.story.图.直线;
      身份.story.提示 = '导入 ' + 身份.story.图.节点.length + ' 个事件 / ' + 身份.story.图.连线.length + ' 条线';
      if (typeof renderStorymap === 'function') renderStorymap();
      return true;
    });
  }
  STORY.图 = 图;
  STORY.直线 = !!STORY.图.直线;   /* 线的画法跟着工程走 */
  STORY.有没有 = true;
  重算锁();
  STORY.提示 = '导入 ' + 节点们().length + ' 个事件 / ' + 连线们().length + ' 条线';
  存导图();
  renderStorymap();
  return true;
}

async function 打开玩家剧情选择() {
  if (!STORY.图 || STORY.坏 || 是GAL卡() || document.querySelector('.st-choice-dialog')) return;
  var 原图 = STORY.图, 打开时的工作台 = STORE, 选择在线 = STORE.live, 选择工程 = STORE.project, 选择库 = STORE.vault;
  var 选择当前 = function () {
    return STORY.图 === 原图 && STORE === 打开时的工作台 && STORE.live === 选择在线 &&
      STORE.project === 选择工程 && STORE.vault === 选择库;
  };
  var 选择可信 = false;
  if (选择在线 === true && typeof 媒体库读 === 'function' && !window.演出素材?.清单()) {
    await 媒体库读();
    if (!选择当前() || 是GAL卡() || document.querySelector('.st-choice-dialog')) return;
  }
  var 节点 = 原图.节点, 线路 = 原图.连线;
  var 起点 = 节点.find(function (n) { return n.id === 原图.起点; });
  var 分支 = 线路.filter(function (l) { return l.从 === 起点?.id; });
  var 可编辑 = !节点.length || (节点.length === 3 && 线路.length === 2 && 分支.length === 2 &&
    new Set(分支.map(function (l) { return l.到; })).size === 2 &&
    分支.every(function (l) { return l.到 !== 起点.id && 节点.some(function (n) { return n.id === l.到; }); }));
  var 原配置 = 原图.普通剧情桥;
  var 启用 = 原配置?.启用 === true;
  var 弹窗 = document.createElement('dialog');
  弹窗.className = 'st-choice-dialog';
  弹窗.setAttribute('aria-labelledby', 'st-choice-title');
  function 栏(键, 标, 值, 长文) {
    var 属性 = ' name="' + 键 + '" maxlength="500" required';
    var 控件 = 长文 ? '<textarea rows="3"'+属性+'>'+storyEsc(值)+'</textarea>' : '<input'+属性+' value="'+storyEsc(值)+'">';
    return '<label class="st-choice-field"><span>' + 标 + '</span>' + 控件 + '</label>';
  }
  var 音轨 = [['bgm','背景音乐','BGM'], ['ambient','环境音','环境音']];
  var 素材 = window.演出素材;
  var 音乐候选 = Object.fromEntries(音轨.map(function ([键, , 类]) {
    return [键, 素材?.候选(素材.清单(), 类, 'normal', true) || []];
  }));
  function 选音乐(n, i) {
    return 音轨.map(function ([键, 名]) {
      var 当前 = n?.普通配乐?.[键];
      var 列 = [['', '沿用上一段'], ['stop', '停止']];
      音乐候选[键].forEach(function (条) { 列.push([条.code, 条.名称]); });
      if (typeof 当前 === 'string' && !列.some(function ([码]) { return 码 === 当前; })) {
        列.push([当前, 当前 + '（当前不可用）']);
      }
      return '<label class="st-choice-field"><span>' + 名 + '</span><select name="' + 键 + i + '">' +
        列.map(function ([码, 说明]) {
          return '<option value="' + storyEsc(码) + '"' + (码 === (当前 === false ? 'stop' : 当前 || '') ? ' selected' : '') +
            '>' + storyEsc(说明) + '</option>';
        }).join('') + '</select></label>';
    }).join('');
  }
  var 分组 = [起点, ...分支.map(function (l) { return 节点.find(function (n) { return n.id === l.到; }); })];
  弹窗.innerHTML = '<form><header class="st-choice-head"><h2 id="st-choice-title">玩家剧情选择</h2></header>' +
    '<label class="st-choice-field"><span>导出时显示给玩家</span><select name="enabled">'+
      '<option value="off"'+(!启用?' selected':'')+'>关闭</option><option value="on"'+(启用?' selected':'')+'>启用</option></select></label>' +
    (可编辑 ? '<div class="st-choice-grid"'+(!启用?' hidden':'')+'>'+['起点','分支一','分支二'].map(function (标, i) {
      var n = 分组[i], l = 分支[i-1];
      return '<fieldset><legend>'+标+'</legend>'+栏('title'+i,'事件名',n?.标题)+
        栏('scene'+i,'场景',n?.场景)+栏('fact'+i,'给 AI 的剧情事实（不直接显示）' + (typeof 问号 === 'function' ? 问号('这段只作为 AI 判断剧情与演出的依据，不会原样显示给玩家；玩家看到的是选项文字和 AI 演出。') : ''),n?.进行时,true)+选音乐(n,i)+
        (i?栏('option'+i,'玩家选项文字',l?.选项)+'<label class="st-choice-field"><span>选择后改变的变量</span><select name="choiceVar'+i+'" disabled><option value="">不改变变量</option></select></label><label class="st-choice-field" hidden><span>改成</span><select name="choiceBool'+i+'"><option value="true">是</option><option value="false">否</option></select></label>':'') + '</fieldset>';
    }).join('')+'</div>' : '<p>请在导图中设置一个起点，以及两条通往不同事件的分支。</p>') +
    '<p class="st-choice-status" role="status"></p><footer class="st-choice-actions">'+
    '<button type="button" class="rbtn ghost" data-choice-close>取消</button><button type="submit" class="rbtn">保存</button></footer></form>';
  var 表单 = 弹窗.querySelector('form'), 开关 = 表单.elements.enabled, 网格 = 弹窗.querySelector('.st-choice-grid');
  var 状态 = 弹窗.querySelector('.st-choice-status'), 保存 = 表单.querySelector('button[type="submit"]');
  if (typeof 媒体库 !== 'undefined' && 媒体库.读错) 状态.textContent = 媒体库.读错;
  function 同步开关() {
    if (!网格) return;
    网格.hidden = 开关.value !== 'on';
    网格.querySelectorAll('fieldset').forEach(function (组) { 组.disabled = 网格.hidden; });
  }
  开关.addEventListener('change', 同步开关);
  同步开关();
  表单.querySelector('[data-choice-close]').addEventListener('click', function () { 弹窗.close(); });
  弹窗.addEventListener('cancel', function (e) { if (保存.disabled) e.preventDefault(); });
  弹窗.addEventListener('close', function () { 弹窗.remove(); document.querySelector('[data-st="player-choices"]')?.focus(); });
  表单.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (保存.disabled || STORY.存中) { 状态.textContent = '正在保存导图，请稍后重试。'; return; }
    if (STORY.图 !== 原图 || 是GAL卡()) { 状态.textContent = '当前导图已切换，请重新打开设置。'; return; }
    if (!选择当前()) {
      状态.textContent = '工程或库已切换，不能保存旧工程的表。';
      return;
    }
    var 开 = 开关.value === 'on';
    if (开 && !可编辑) { 状态.textContent = '请先在导图中整理成一个起点和两个分支。'; return; }
    var 图 = structuredClone(原图);
    图.模式 = 'normal';
    图.普通剧情桥 = { ...原配置, 启用: 开 };
    if (开) {
      var 值 = function (键) { return 表单.elements.namedItem(键).value.trim(); };
      if (!图.节点.length) {
        图.节点 = [0,1,2].map(function () { return { id: storyId('n'), 类型: '主干' }; });
        图.起点 = 图.节点[0].id;
        图.连线 = 图.节点.slice(1).map(function (n) { return { id: storyId('l'), 从: 图.起点, 到: n.id }; });
      }
      var 三节点 = [图.节点.find(function (n) { return n.id === 图.起点; }),
        ...图.连线.map(function (l) { return 图.节点.find(function (n) { return n.id === l.到; }); })];
      三节点.forEach(function (n, i) {
        n.标题 = 值('title'+i); n.场景 = 值('scene'+i); n.进行时 = 值('fact'+i);
        var 配乐 = {};
        音轨.forEach(function ([键]) {
          var 选 = 值(键+i);
          if (选 === 'stop') 配乐[键] = false;
          else if (选) 配乐[键] = 选;
        });
        if (Object.keys(配乐).length) n.普通配乐 = 配乐;
        else delete n.普通配乐;
      });
      var 门槛 = 三节点[0].门槛;
      if (门槛?.类型 === '变量比较' && (门槛.变量 !== '剧情_所在' || !['=','=='].includes(门槛.比较)) ||
          门槛?.类型 && !['无','变量比较'].includes(门槛.类型)) {
        状态.textContent = '起点已有别的进入条件，请先在导图中处理。'; return;
      }
      三节点[0].门槛 = { 类型: '变量比较', 变量: '剧情_所在', 比较: '=', 值: 三节点[0].场景 };
      图.连线.forEach(function (l, i) {
        l.选项 = 值('option'+(i+1));
        if (!选择可信) return;
        const 变量框 = 表单.elements.namedItem('choiceVar' + (i + 1));
        const 值框 = 表单.elements.namedItem('choiceBool' + (i + 1));
        const 当前选项 = 变量框.selectedOptions[0];
        if (当前选项?.disabled) return;
        const id = 变量框.value, 值候选 = 值框.value === 'true', 原绑定 = l.布尔赋值;
        if (!id) {
          if (原绑定 && 原绑定.变量ID) delete l.布尔赋值;
        } else if (!原绑定 || 原绑定.变量ID !== id || 原绑定.值 !== 值候选) l.布尔赋值 = {变量ID:id, 值:值候选};
      });
    }
    保存.disabled = true;
    表单.querySelector('[data-choice-close]').disabled = true;
    状态.textContent = '正在保存…';
    if (await 立即存导图(图)) 弹窗.close();
    else { 保存.disabled = false; 表单.querySelector('[data-choice-close]').disabled = false; 状态.textContent = STORY.提示; }
  });
  document.body.appendChild(弹窗);
  弹窗.showModal();
  if (!表单.elements['choiceVar1']) return;
  for (let i = 0; i < 2; i++) {
    const v = 表单.elements['choiceVar' + (i + 1)];
    const b = 表单.elements['choiceBool' + (i + 1)];
    const o = 分支[i] && 分支[i].布尔赋值;
    v.disabled = b.disabled = true;
    b.closest('label').hidden = !o;
    b.value = o && o.值 === false ? 'false' : 'true';
    v.addEventListener('change', () => {
      b.closest('label').hidden = !v.value;
      b.disabled = !v.value || v.selectedOptions[0]?.disabled === true;
    });
    if (o) {
      v.add(new Option(o.路径?.join(" / ") || o.变量ID, o.变量ID));
      v.value = o.变量ID;
    }
  }
  if (!选择在线 || !选择工程 || !选择库) return;
  try {
    const x = await fetch('/api/variables?剧情选择=1').then(r => r.json());
    if (!x?.ok || !Array.isArray(x?.候选) || !弹窗.isConnected || !选择当前() ||
        !x.project || !x.vault || x.project !== 选择工程 || x.vault !== 选择库) {
      状态.textContent = '未能读取变量，已有设置已保留。';
      return;
    }
    for (let i = 0; i < 2; i++) {
      const v = 表单.elements['choiceVar' + (i + 1)];
      const o = 分支[i] && 分支[i].布尔赋值;
      for (const c of x.候选) {
        const z = [...v.options].find(p => p.value === c.变量ID);
        if (z) {
          z.textContent = (c.路径 || []).join(' / ') || c.变量ID;
        } else {
          v.add(new Option((c.路径 || []).join(' / ') || c.变量ID, c.变量ID));
        }
      }
      if (o && !x.候选.some(c => c.变量ID === o.变量ID)) {
        v.selectedOptions[0].textContent = (o.路径?.join(' / ') || o.变量ID) + '（当前不可用）';
        v.selectedOptions[0].disabled = true;
      }
      v.disabled = false;
      表单.elements['choiceBool' + (i + 1)].disabled = !v.value || v.selectedOptions[0]?.disabled === true;
    }
    选择可信 = true;
  } catch {
    状态.textContent = '未能读取变量，已有设置已保留。';
  }
}

/* ---------- 事件（按钮都挂这儿，走全局委托）---------- */
function 导图按钮(e) {
  if (typeof 导图按钮扩展 === 'function' && 导图按钮扩展(e)) return true;
  var b = e.target.closest ? e.target.closest('[data-st]') : null;
  if (!b) return false;
  var 命 = b.getAttribute('data-st');
  if (命 === 'player-choices') { 打开玩家剧情选择(); return true }
  if (命 === 'lock') { 锁它(b.getAttribute('data-id')); return true }
  if (命 === 'edit-edge') {
    var 编 = 连线们().filter(function (x) { return x.id === b.getAttribute('data-id') })[0];
    if (编 && typeof 打开连线对话框 === 'function') 打开连线对话框(编.从, 编.到, 编.id);
    return true;
  }
  if (命 === 'del-edge') { 删线(b.getAttribute('data-id')); return true }
  if (命 === 'del-node') { 删节点(b.getAttribute('data-id')); return true }
  if (命 === 'unlock-all') { 全解锁(); return true }
  if (命 === 'add-node') { 加节点(); return true }
  if (命 === 'fit') { 适应窗口(); return true }
  if (命 === 'reroll') { 摇一次(); return true }
  if (命 === 'copy') {
    try { navigator.clipboard.writeText(STORY.引用); STORY.提示 = '复制好了 —— 粘给 AI 就行' } catch (err) { STORY.提示 = '复制失败，手选吧' }
    renderStorymap(); return true;
  }
  if (命 === 'import') {
    var inp = document.getElementById('st-file');
    if (inp) inp.click();
    return true;
  }
  return false;
}

function 删线(id) {
  var 线们 = 连线们(), 找 = 线们.filter(function (l) { return l.id === id })[0];
  if (!找) return;
  STORY.图.连线 = 线们.filter(function (l) { return l.id !== id });
  if (STORY.选中 === id) STORY.选中 = '';
  重算锁();
  STORY.提示 = '删掉了一条线：' + (找.选项 || '（没写选项）');
  存导图();
  renderStorymap();
}

function 删节点(id, 直接) {
  var n = 找节点(id);
  if (!n) return;
  /* **二次确认**（用户：「删节点也要二次确认」）。
     对话框用自绘的 开时间框（window.confirm 在 Electron 里不弹，E-052）。 */
  if (!直接) {
    var 线数0 = 连线们().filter(function (l) { return l.从 === id || l.到 === id }).length;
    var 做删 = function () { 删节点(id, true) };
    try {
      if (typeof 开时间框 === 'function') {
        开时间框({
          题: '删掉这个事件？',
          说明: '「' + String(n.标题 || id) + '」会从导图里删掉' + (线数0 ? ('，连着的 ' + 线数0 + ' 条线也一起删') : '') + '。' +
            String.fromCharCode(10, 10) +
            '**词条不会删** —— 卡里/设定库里那条还在；要彻底删词条去「制卡」页删。' +
            String.fromCharCode(10) + '删错了可以重新「＋事件」建回来，或者用撤销（如果刚改过别的）。',
          按钮: [
            { 文: '删掉', 主: true, 做: 做删 },
            { 文: '不删', 做: function () { renderStorymap() } }
          ]
        });
        return;
      }
    } catch (e0) {}
    做删();
    return;
  }
  var 线数 = 连线们().filter(function (l) { return l.从 === id || l.到 === id }).length;
  STORY.图.节点 = 节点们().filter(function (x) { return x.id !== id });
  STORY.图.连线 = 连线们().filter(function (l) { return l.从 !== id && l.到 !== id });
  if (STORY.选中 === id) STORY.选中 = '';
  重算锁();
  STORY.提示 = '删掉了事件「' + n.标题 + '」' + (线数 ? '（连着的 ' + 线数 + ' 条线也一起没了）' : '');
  存导图();
  renderStorymap();
}

/* Delete / Backspace 删掉选中的**线**（节点不删 —— 误删代价太大，用右栏按钮） */
try {
  document.addEventListener('keydown', function (e) {
    if (!STORY.选中 || STORY.编辑器开着) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    var 是线 = 连线们().some(function (l) { return l.id === STORY.选中 });
    if (是线) { e.preventDefault(); 删线(STORY.选中); }
  });
} catch (e) { }

/* 用户 2026-10-19：「重新随机出现的新东西，设定库 / 变量 / EJS 是否都跟上了？」——
   现在重生完会**自动补齐三样**（在 storymap.js 里做，因为它在合并之后）：
     · 变量：载回变量表 → 导图登记缺失变量()（门槛/关系影响/连线涉及变量里缺的全登记）
     · 设定库：新增的 AI 事件直接建成事件词条（导图补词条，含【时间】/三拍骨架）
     · EJS：可解析的条件说明在合并时已生成 ejs；解析不出来的在这里点名报出（体检里能看到）
   补齐结果拼进提示条，不静默。 */
async function 摇一次补齐(果, 锁数, 模型) {
  var 话 = [];
  try { await 载变量表() } catch (e0) {}
  /* 补线 + 登记变量（同一个函数，第二轮就不再补） */
  try {
    var 齐 = await 导图脉络补齐(2);
    if (齐.补) 话.push('补线 ' + 齐.补 + ' 条');
    if (齐.剩孤 || 齐.剩断) 话.push('仍有 ' + (齐.剩孤 + 齐.剩断) + ' 个没接通（体检里看）');
  } catch (e1) {}
  /* 设定库：把 AI 新增的事件变成真词条 */
  var 新条 = 0;
  try {
    var 待 = 新增们().length;
    if (待 && typeof 导图补词条 === 'function') { await 导图补词条(); 新条 = 待 }
  } catch (e2) {}
  if (新条) 话.push('补词条 ' + 新条 + ' 条');
  /* 变量登记数 */
  var 缺变 = 0;
  try { 导图扫影响(); 缺变 = ((STORY.图.节点 || []).concat(STORY.图.连线 || [])).reduce(function (a, x) { return a + (((x._影响 || {}).未知 || []).length) }, 0) } catch (e3) {}
  if (缺变) 话.push('还有 ' + 缺变 + ' 个变量没登记（体检黄项，可一键登记）');
  /* EJS 缺口 */
  var 缺ejs = 0;
  try { 缺ejs = (STORY.图.连线 || []).filter(function (l) { return (l.涉及变量 || []).length && !l.ejs }).length } catch (e4) {}
  if (缺ejs) 话.push(缺ejs + ' 条线缺 EJS 条件（体检里可看，按人话写清条件即可）');
  try { 存导图() } catch (e5) {}
  STORY.提示 = '随机重生完成（' + (模型 || 'AI') + '）：改写 ' + 果.改 + ' 处、新增 ' + 果.点 + ' 个事件 / ' + 果.线 + ' 条线（锁住的 ' + 锁数 + ' 个没动）' +
    (话.length ? ('；已跟上：' + 话.join('、')) : '；设定库 / 变量 / EJS 都已跟上');
  try { 跑体检() } catch (e6) {}
  renderStorymap();
}

function 导图生成草稿待处理(草) {
  if (!草) return false;
  var 项 = Array.isArray(草.项) ? 草.项 : [];
  for (var i = 0; i < 项.length; i++) {
    var x = 项[i];
    if (!x) continue;
    if (!x.已落盘 && (x.选 || x.已应用)) return true;
    if (x.已应用 && x.变量应登记 && !x.变量已登记) return true;
    if (x.类别 === '节点' && x.已应用 && x.正文应绑 && !x.正文已落盘) return true;
  }
  return false;
}

function 导图生成稳态(v) {
  if (v === undefined) return { __undef: 1 };
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(导图生成稳态);
  var 出 = {};
  Object.keys(v).sort().forEach(function (k) {
    if (k === '_影响') return;
    出[k] = 导图生成稳态(v[k]);
  });
  return 出;
}

function 导图生成值同(a, b) {
  try { return JSON.stringify(导图生成稳态(a)) === JSON.stringify(导图生成稳态(b)); } catch (e) { return false; }
}

function 导图生成深拷(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(导图生成深拷);
  var 出 = {};
  Object.keys(v).forEach(function (k) { 出[k] = 导图生成深拷(v[k]); });
  return 出;
}

function 导图生成节点原值(n) {
  n = n || {};
  var 出 = {};
  ['标题','类型','场景','人物','因','事','要点','果','门槛','关系影响','置位','时间'].forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(n, k)) 出[k] = 导图生成深拷(n[k]);
  });
  return 出;
}

function 导图生成线原值(l) {
  l = l || {};
  var 出 = {};
  ['从','到','选项','条件','判断类型','涉及变量','条件说明','条件们','组合模式','ejs','存疑','存疑理由'].forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(l, k)) 出[k] = 导图生成深拷(l[k]);
  });
  return 出;
}

function 导图生成节点锁(n, 锁表) {
  if (!n) return false;
  if (n.锁定) return true;
  return !!(锁表 && n.id && 锁表[n.id]);
}

function 导图生成AI图快照(图, 锁表) {
  var 出 = { 节点: {}, 连线: {}, 时间段: {}, 重名节点: [], 重名连线: [], 重名时间段: [] };
  var 记重 = function (表, 重, k, v) {
    if (表[k]) { if (重.indexOf(k) < 0) 重.push(k); return; }
    表[k] = v;
  };
  (Array.isArray(图 && 图.时间轴) ? 图.时间轴 : []).forEach(function (t) {
    var 名 = String((t && t.名) || '').trim();
    if (!名) return;
    记重(出.时间段, 出.重名时间段, '$' + 名, { 名: 名, 值: 导图生成深拷(t) });
  });
  (Array.isArray(图 && 图.节点) ? 图.节点 : []).forEach(function (n) {
    var 题 = String((n && n.标题) || '').trim();
    if (!题) return;
    记重(出.节点, 出.重名节点, '$' + 题, { id: n && n.id, 标题: 题, 值: 导图生成节点原值(n), 锁: 导图生成节点锁(n, 锁表) });
  });
  var 按ID = {};
  (Array.isArray(图 && 图.节点) ? 图.节点 : []).forEach(function (n) {
    var id = String((n && n.id) || '').trim(), 题 = String((n && n.标题) || '').trim();
    if (!id || !题) return;
    if (Object.prototype.hasOwnProperty.call(按ID, id)) 按ID[id] = '';
    else 按ID[id] = 题;
  });
  (Array.isArray(图 && 图.连线) ? 图.连线 : []).forEach(function (l) {
    var 原从 = String((l && l.从) || '').trim(), 原到 = String((l && l.到) || '').trim();
    if (!原从 || !原到) return;
    var 取题 = function (v) {
      var s = String(v || '').trim();
      if (!s) return '';
      if (Object.prototype.hasOwnProperty.call(按ID, s)) return 按ID[s] || '';
      return 出.重名节点.indexOf('$' + s) < 0 && 出.节点['$' + s] ? s : '';
    };
    var 从 = 取题(原从), 到 = 取题(原到);
    if (!从 || !到) return;
    var k = 从 + '->' + 到, a = 出.节点['$' + 从], b = 出.节点['$' + 到];
    var 端重 = 出.重名节点.indexOf('$' + 从) >= 0 || 出.重名节点.indexOf('$' + 到) >= 0;
    if (端重 && 出.重名连线.indexOf(k) < 0) 出.重名连线.push(k);
    记重(出.连线, 出.重名连线, k, { 从: 原从, 到: 原到, 标题从: 从, 标题到: 到, 值: 导图生成线原值(l), 两端有: !!(a && b), 两端锁: !!(a && a.锁 || b && b.锁) });
  });
  return 出;
}

function 导图生成ID唯一题表(图) {
  var 表 = {};
  (Array.isArray(图 && 图.节点) ? 图.节点 : []).forEach(function (n) {
    var id = String((n && n.id) || '').trim(), 题 = String((n && n.标题) || '').trim();
    if (!id || !题) return;
    if (Object.prototype.hasOwnProperty.call(表, id)) 表[id] = '';
    else 表[id] = 题;
  });
  return 表;
}

function 导图生成应用实项(图, x) {
  if (!图 || !x) return null;
  var 节 = x.数据 || {}, 名, 从, 到, 键, 得 = null;
  if (x.类别 === '节点') {
    名 = String(节.标题 || x.名称 || '').trim();
    (Array.isArray(图.节点) ? 图.节点 : []).forEach(function (n) {
      if (得 || !n) return;
      if (x.目标 && String(n.id || '') === String(x.目标)) 得 = n;
      else if (!x.目标 && String(n.标题 || '').trim() === 名) 得 = n;
    });
  } else if (x.类别 === '连线') {
    从 = String(节.从 || '').trim();
    到 = String(节.到 || '').trim();
    键 = 从 + '->' + 到;
    var 按ID = 导图生成ID唯一题表(图), 目标 = x.目标 ? String(x.目标) : '', 多 = false;
    (Array.isArray(图.连线) ? 图.连线 : []).forEach(function (l) {
      if (多 || !l) return;
      var 从ID = String(l.从 || '').trim(), 到ID = String(l.到 || '').trim();
      var 从题 = 按ID[从ID], 到题 = 按ID[到ID];
      var 命中 = 目标 ? 从题 && 到题 && 从题 + '->' + 到题 === 目标 : 从题 && 到题 && 从题 + '->' + 到题 === 键;
      if (命中) {
        if (得) { 得 = null; 多 = true; }
        else 得 = l;
      }
    });
  } else if (x.类别 === '时间段') {
    名 = String(节.名 || x.名称 || '').trim();
    (Array.isArray(图.时间轴) ? 图.时间轴 : []).forEach(function (t) {
      if (得 || !t) return;
      if (String(t.名 || '').trim() === 名) 得 = t;
    });
  }
  return 得;
}

function 导图生成记应用预期(x, 图, 绑) {
  if (!x || !x.已应用) return;
  var 对象 = 导图生成应用实项(图, x);
  if (!对象) { x.应用预期 = null; return; }
  x.应用预期 = {
    工程: 绑 && 绑.工程,
    仓: 绑 && 绑.仓,
    图: 图,
    类别: x.类别,
    对象: 对象,
    值: 导图生成稳态(对象)
  };
}

function 导图生成应用预期同(x, 图, 基) {
  var e = x && x.应用预期;
  if (!e || e.图 !== 图) return false;
  if (!基 || !导图生成值同(e.工程, 基.工程) || !导图生成值同(e.仓, 基.仓)) return false;
  var 表 = e.类别 === '节点' ? (图 && 图.节点) : e.类别 === '连线' ? (图 && 图.连线) : e.类别 === '时间段' ? (图 && 图.时间轴) : null;
  var 在 = false;
  (Array.isArray(表) ? 表 : []).forEach(function (o) { if (o === e.对象) 在 = true; });
  if (!在) return false;
  return 导图生成值同(e.值, e.对象);
}

function 导图生成捕捉基线(绑) {
  var 图 = 绑 && 绑.图;
  if (!图 || typeof 图 !== 'object') return null;
  var 锁表 = null;
  try { if (typeof STORY !== 'undefined' && STORY && STORY.锁) 锁表 = STORY.锁; } catch (e) {}
  var 快 = 导图生成AI图快照(图, 锁表);
  return {
    工程: 绑.工程, 仓: 绑.仓, 图: 图,
    节点: 快.节点, 连线: 快.连线, 时间段: 快.时间段,
    重名节点: 快.重名节点, 重名连线: 快.重名连线, 重名时间段: 快.重名时间段,
    时间: Date.now()
  };
}

function 导图生成标注草稿(项, 基) {
  var 点 = (基 && 基.节点) || {}, 线 = (基 && 基.连线) || {}, 段 = (基 && 基.时间段) || {};
  (Array.isArray(项) ? 项 : []).forEach(function (x) {
    if (!x) return;
    var 节 = x.数据 || {};
    if (x.类别 === '节点') {
      var 题 = String(节.标题 || x.名称 || '').trim(), 旧 = 点['$' + 题];
      x.重写 = !!旧; x.目标 = 旧 && 旧.id ? 旧.id : '';
      x.操作 = x.重写 ? '重写' : '新增';
      x.说明 = x.重写 ? '重写未锁定节点：只覆盖 AI 给出的字段，原正文不重建' : '新增节点';
    } else if (x.类别 === '连线') {
      var 从 = String(节.从 || '').trim(), 到 = String(节.到 || '').trim(), k = 从 + '->' + 到;
      var 旧线 = 线[k], 重名点 = (基 && 基.重名节点) || [], 重名线 = (基 && 基.重名连线) || [];
      var 线歧 = 重名点.indexOf('$' + 从) >= 0 || 重名点.indexOf('$' + 到) >= 0 || 重名线.indexOf(k) >= 0;
      x.重写 = !!旧线 && !线歧; x.目标 = x.重写 ? k : '';
      x.操作 = x.重写 ? '重写' : '新增';
      x.说明 = x.重写 ? '重写既有连线条件：仅两端节点都未锁时生效' : (线歧 ? '同端多边或端点标题不唯一，拒绝改写旧线' : '新增连线');
    } else if (x.类别 === '时间段') {
      var 名 = String(节.名 || x.名称 || '').trim();
      x.操作 = 段['$' + 名] ? '复用' : '新增';
      x.说明 = x.操作 === '复用' ? '复用现有时段' : '新增时间段';
    }
  });
}

function 导图生成核对草稿(草, 图) {
  var 出 = { ok: true, 错: {}, 全局: '' };
  if (!草 || !草.基线) return 出;
  var 基 = 草.基线;
  var 用图 = 图 || 基.图;
  var 锁表 = null;
  try {
    if (typeof STORY !== 'undefined' && STORY && 用图 === 导图生成取图()) 锁表 = STORY.锁 || null;
  } catch (e0) {}
  var 现 = 导图生成AI图快照(用图, 锁表);
  var 记 = function (x, 因) {
    if (x && !x.已落盘 && !x.原因) x.原因 = 因;
    if (x && x.id && !出.错[x.id]) 出.错[x.id] = 因;
  };
  if (现.重名节点.length) 出.全局 = '当前图有重名节点：' + 现.重名节点.map(function (k) { return String(k).slice(1) }).join('、');
  else if (现.重名连线.length) 出.全局 = '当前图有重名连线：' + 现.重名连线.join('、');
  else if (现.重名时间段.length) 出.全局 = '当前图有重名时间段：' + 现.重名时间段.map(function (k) { return String(k).slice(1) }).join('、');
  if (!出.全局 && 基.重名节点 && 基.重名节点.length) 出.全局 = '基线图有重名节点，无法安全重写';
  if (!出.全局 && 基.重名连线 && 基.重名连线.length) 出.全局 = '基线图有重名连线，无法安全重写';
  var 点见 = {}, 线见 = {}, 段见 = {};
  (Array.isArray(草.项) ? 草.项 : []).forEach(function (x) {
    if (!x || x.已落盘) return;
    var 节 = x.数据 || {};
    if (x.类别 === '节点') {
      var 题 = String(节.标题 || '').trim();
      if (!题) { 记(x, '节点没有标题'); return; }
      if (点见['$' + 题]) { 记(x, '同批节点标题重复「' + 题 + '」'); 记(点见['$' + 题], '同批节点标题重复「' + 题 + '」'); }
      else 点见['$' + 题] = x;
    } else if (x.类别 === '连线') {
      var 从 = String(节.从 || '').trim(), 到 = String(节.到 || '').trim();
      if (!从 || !到) { 记(x, '连线端点为空'); return; }
      var k = 从 + '->' + 到;
      if (线见[k]) { 记(x, '同批连线重复「' + k + '」'); 记(线见[k], '同批连线重复「' + k + '」'); }
      else 线见[k] = x;
    } else if (x.类别 === '时间段') {
      var 名 = String(节.名 || '').trim();
      if (!名) { 记(x, '时间段没有名称'); return; }
      if (段见['$' + 名]) { 记(x, '同批时间段重名「' + 名 + '」'); 记(段见['$' + 名], '同批时间段重名「' + 名 + '」'); }
      else 段见['$' + 名] = x;
    }
  });
  (Array.isArray(草.项) ? 草.项 : []).forEach(function (x) {
    if (!x || x.已落盘) return;
    var 节 = x.数据 || {};
    if (x.已应用) {
      if (!导图生成应用预期同(x, 用图, 基)) 记(x, '已应用结果已被改动，不能重试保存');
      return;
    }
    if (x.类别 === '节点') {
      var 题 = String(节.标题 || '').trim();
      if (!题) return;
      var k = '$' + 题, 基项 = 基.节点 && 基.节点[k], 现项 = 现.节点[k];
      if (x.重写) {
        if (!基项) { 记(x, '基线里找不到要重写的节点'); return; }
        if (基项.锁) { 记(x, '原节点已锁，不能重写'); return; }
        if (!现项) { 记(x, '原节点已不存在'); return; }
        if (现.重名节点.indexOf(k) >= 0) { 记(x, '节点同名不唯一'); return; }
        if (现项.id !== 基项.id) { 记(x, '同名节点已更换，不能按原值重写'); return; }
        if (现项.锁) { 记(x, '节点已锁，不能重写'); return; }
        if (!导图生成值同(基项.值, 现项.值)) { 记(x, '原节点已被修改，请重新捕捉基线'); return; }
      } else {
        if (基项) { 记(x, '标题已存在，应按重写处理'); return; }
        if (现项) { 记(x, '新建节点标题与现图冲突'); return; }
      }
    } else if (x.类别 === '连线') {
      var 从 = String(节.从 || '').trim(), 到 = String(节.到 || '').trim();
      if (!从 || !到) return;
      var k2 = 从 + '->' + 到, 基线 = 基.连线 && 基.连线[k2], 现线 = 现.连线[k2];
      if (x.重写) {
        if (!基线) { 记(x, '基线里找不到要重写的连线'); return; }
        var 重名点 = (基.重名节点 || []), 重名线 = (基.重名连线 || []), 现重名线 = (现.重名连线 || []);
        if (重名点.indexOf('$' + 从) >= 0 || 重名点.indexOf('$' + 到) >= 0 || 重名线.indexOf(k2) >= 0 || 现重名线.indexOf(k2) >= 0) { 记(x, '同端多边或端点标题不唯一，无法确定要重写的旧线'); return; }
        if (基线.两端有 === false) { 记(x, '基线连线端点无法唯一识别'); return; }
        if (基线.两端锁) { 记(x, '原连线端点已锁，不能重写'); return; }
        if (!现线) { 记(x, '原连线已不存在'); return; }
        if (现线.两端有 === false) { 记(x, '连线端点无法唯一识别'); return; }
        if (现线.两端锁) { 记(x, '连线端点已锁，不能重写'); return; }
        if (!导图生成值同(基线.值, 现线.值)) { 记(x, '原连线已被修改，请重新捕捉基线'); return; }
        if (!现线) { 记(x, '原连线已不存在'); return; }
        if (现.重名连线.indexOf(k2) >= 0) { 记(x, '连线同名不唯一'); return; }
        if (基线.两端锁) { 记(x, '基线时两端有锁，不能重写连线条件'); return; }
        if (现线.两端锁) { 记(x, '两端节点没有全解锁，不能重写连线条件'); return; }
        if (!现线.两端有) { 记(x, '连线端点缺失'); return; }
        if (!导图生成值同(基线.值, 现线.值)) { 记(x, '原连线已被修改，请重新捕捉基线'); return; }
      } else {
        if (基线) { 记(x, '连线已存在，应按重写处理'); return; }
        if (现线) { 记(x, '新建连线与现图冲突'); return; }
      }
    } else if (x.类别 === '时间段') {
      var 名2 = String(节.名 || '').trim();
      if (名2 && 现.重名时间段.indexOf('$' + 名2) >= 0) 记(x, '时间段同名不唯一');
    }
  });
  出.ok = !出.全局 && Object.keys(出.错).length === 0;
  return 出;
}

function 摇一次() {
  var 起 = null;
  try { 起 = (typeof STORY !== 'undefined') ? STORY : null; } catch (e0) {}
  if (!起) return;
  var 当绑 = null;
  try { 当绑 = 导图生成当前绑定(); } catch (e1) {}
  try {
    if (起.重生中 && 起.重生绑 && !导图生成同绑定(起.重生绑, 当绑)) 起.重生中 = false;
  } catch (e2) {}
  if (起.重生中 || 起.生成中) return;
  var 锁数 = 节点们().filter(function (n) { return STORY.锁 && STORY.锁[n.id]; }).length;
  var 可重生 = 节点们().length - 锁数;
  if (!可重生) { 起.提示 = '没有未锁的事件可重生 —— 先点右上角的锁解锁几个'; renderStorymap(); return }
  var 旧草 = 导图生成当前草稿();
  if (导图生成草稿待处理(旧草)) { 起.提示 = '已有未确认的导图生成草稿：请先应用或处理掉，再重生'; renderStorymap(); return }
  var 绑 = 当绑 || 导图生成当前绑定();
  var 基 = 导图生成捕捉基线(绑);
  if (!基) { 起.提示 = '当前图不可用，不能捕捉重写基线'; renderStorymap(); return }
  var 序 = (起.重生请求 || 0) + 1;
  起.重生请求 = 序;
  起.重生绑 = 绑;
  起.引用 = 拼重生提示词();
  起.导图生成上下文 = (typeof 导图建议捕捉上下文 === 'function') ? 导图建议捕捉上下文('reroll') : null;
  起.重生中 = true;
  起.提示 = 'AI 正在重生未锁部分…（锁住的 ' + 锁数 + ' 个不会动；只出草稿，确认后才落盘）';
  renderStorymap();
  var 系统 = (function () {
    var gal = true; try { gal = (typeof 是GAL卡 === 'function') ? !!是GAL卡() : true } catch (e) { gal = true }
    return gal
      ? '你是 galgame 剧情结构设计师。只输出一个 JSON 对象，不要解释、不要 markdown 代码围栏、不要注释。'
      : '你是互动小说（普通卡）的剧情结构设计师。只输出一个 JSON 对象，不要解释、不要 markdown 围栏；对话一律用 【say 角色 心情】台词【/say】，不要写 galgame 的立绘 / 好感度那套。';
  })();
  var 提示 = 起.引用 + String.fromCharCode(10, 10) + '只输出 JSON：时间轴 / 节点 / 连线三个数组。节点只写未锁或新增的事件；已有同名且未锁的节点按部分重写，只给要改的字段；锁定的事件不要写；已有同名连线只给条件字段，且仅当两端节点都未锁时才可能被采用；不要写正文或 HTML。';
  fetch('/api/ai', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 任务: '通用', 系统: 系统, 提示: 提示, 温度: 0.9 })
  }).then(function (r) { return r.json() }).then(function (d) {
    var 本 = !!(起 && 起.重生请求 === 序);
    if (本) 起.重生中 = false;
    var 仍 = 本 && 起 === (typeof STORY !== 'undefined' ? STORY : null) && 导图生成同绑定(绑, 导图生成当前绑定());
    if (!d || !d.ok) { if (仍) { 起.提示 = AI失败说明(d, '随机重生失败'); renderStorymap(); } return }
    var 图 = 解AI图(d.文本);
    if (!图) { if (仍) { 起.提示 = '随机重生失败：AI 没按要求给 JSON —— 开头是：' + String(d.文本 || '').slice(0, 100); renderStorymap(); } return }
    var 削 = [];
    try {
      if (Array.isArray(图.时间轴) && 图.时间轴.length > 重生上限.段) { 削.push('时间轴 ' + (图.时间轴.length - 重生上限.段) + ' 段'); 图.时间轴 = 图.时间轴.slice(0, 重生上限.段) }
      if (Array.isArray(图.节点) && 图.节点.length > 重生上限.新增点) { var 多 = 图.节点.length - 重生上限.新增点; 图.节点 = 图.节点.slice(0, 重生上限.新增点); 削.push('事件 ' + 多 + ' 个') }
      if (Array.isArray(图.连线) && 图.连线.length > 重生上限.线) { var 多2 = 图.连线.length - 重生上限.线; 图.连线 = 图.连线.slice(0, 重生上限.线); 削.push('连线 ' + 多2 + ' 条') }
    } catch (eCut) {}
    var 旧 = 导图生成找草稿(绑);
    if (导图生成草稿待处理(旧)) { if (仍) { 起.提示 = '已有未确认的导图生成草稿：这次结果没有覆盖，请先处理原草稿'; renderStorymap(); } return }
    var 草 = 装导图生成草稿(图, 绑, d.模型, 基, 削);
    if (!草) { if (仍) { 起.提示 = 导图生成草稿待处理(旧) ? '已有未确认的导图生成草稿：这次结果没有覆盖，请先处理原草稿' : 'AI 没给出可保存的导图生成草稿'; renderStorymap(); } return }
    var 验 = 导图生成核对草稿(草, 基.图);
    var 错数 = 验 && 验.错 ? Object.keys(验.错).length : 0;
    if (仍) {
      var 话 = '随机重生草稿已生成（未落盘）：' + (草.项 || []).length + ' 项；确认应用后才写入';
      if (削.length) 话 += '；超上限已削：' + 削.join('、');
      if (验 && 验.全局) 话 += '；' + 验.全局;
      else if (错数) 话 += '；有 ' + 错数 + ' 项需先处理（看草稿原因）';
      起.提示 = 话;
      renderStorymap();
    }
  }).catch(function (e) {
    if (起 && 起.重生请求 === 序) 起.重生中 = false;
    var 仍 = 起 && 起.重生请求 === 序 && 起 === (typeof STORY !== 'undefined' ? STORY : null) && 导图生成同绑定(绑, 导图生成当前绑定());
    if (仍) { 起.提示 = AI失败说明(e, '随机重生失败'); renderStorymap(); }
  });
}

function 注入样式() {
  /* 样式已经搬进 styles.css 了（csscheck 要求类名在 CSS 里能查到）。
     这个函数留着当挂钩，别再往页面里塞 <style>。 */
}

/* 按钮全走全局委托 —— 不碰 app.js 里那个大 click 处理器 */
try {
  document.addEventListener('click', function (e) {
    try { 导图按钮(e) } catch (err) { }
  });
} catch (e) { }

/* 文件选择框（导入 graph.json）—— 只造一个，反复用 */
(function () {
  try {
  if (typeof document === 'undefined') return;
  if (typeof document.createElement !== 'function') return;
  if (typeof document.getElementById !== 'function') return;
  if (document.getElementById('st-file')) return;
  var i = document.createElement('input');
  i.type = 'file'; i.id = 'st-file'; i.accept = '.json,application/json';
  i.style.display = 'none';
  i.addEventListener('change', function () {
    var f = i.files && i.files[0];
    if (!f) return;
    var rd = new FileReader();
    var 读时身份 = 取工作台身份();
    rd.onload = function () {
      if (!同工作台身份(读时身份)) return;
      导入图(String(rd.result || ''));
      i.value = '';
    };
    rd.readAsText(f, 'utf-8');
  });
  if (document.body && document.body.appendChild) document.body.appendChild(i);
  } catch (e) { }
})();


/* ============================================================
   **galgame 模式开关（放导图页首）**
   ------------------------------------------------------------
   用户：「制卡器出一个专门的 galgame 模式，放在操控中心——思维导图那里，可以切换，
         正常卡就是正常。galgame 就用这套好感体系。」
   存 vault/storymap.json 的 模式 字段（服务端白名单：normal / galgame）；
   **缺字段按 normal**，老工程不迁移。
   ============================================================ */
function 画模式条() {
  var 盒 = document.getElementById('story');
  if (!盒 || !盒.parentNode) return;
  var 条 = document.getElementById('st-modebar');
  if (!条) {
    条 = document.createElement('div');
    条.id = 'st-modebar';
    条.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 12px;margin:0 0 8px;border:1px solid var(--line);border-radius:12px;background:var(--bg-soft)';
    /* **放进页面里**（用户：「数值与难度…都不随网页移动」）：
       挂在 body 上时 .params 滚动它不动；放进 #story 就会跟着内容一起滚动。 */
    /* **插到 workspace 外面**：放 #story 里会被 innerHTML 冲掉；放 workspace 里一换页/重画整块也会被清掉
       （用户报：galgame 开关点一下就消失）。挂在 workspace 的父节点上，重画导图不影响它。 */
    try {
      var 根 = 盒;
      try { if (盒.closest) 根 = 盒.closest('.workspace') || 盒; } catch (e2) {}
      if (根 && 根.parentNode) 根.parentNode.insertBefore(条, 根);
      else if (盒.parentNode) 盒.parentNode.insertBefore(条, 盒);
    } catch (e0) { try { 盒.insertBefore(条, 盒.firstChild); } catch (e1) {} }
  }
  try { document.body.classList[是GAL卡() ? 'add' : 'remove']('galgame-on') } catch (e0) {}
  var 模组 = typeof CARDINFO !== 'undefined' && CARDINFO.战斗模组;
  var 玩法 = 模组 && 模组.启用 !== false ? 模组.模式 : '';
  var 名称 = 玩法 === 'pokemon' ? '宝可梦专用' : (是GAL卡() ? 'Galgame' : '普通卡');
  if (玩法 === 'cultivation') 名称 += '＋修仙';
  条.innerHTML = '<span class="dim">当前模式</span><strong data-story-mode-summary>' + 名称 + '</strong>';

}
/* ============================================================
   **只在这一个地方改卡类型**（三处开关都调它）
   ------------------------------------------------------------
   用户发现「点了 galgame 再点正常卡，导图的数值与难度没消失」：
   原来一键制卡勾选框只改 MAKE.这次galgame，不动 STORY.图.模式。
   现在：一个真源 + 三处界面同步 + 美化模板/第二格式词条一起处理。
   ============================================================ */
/* 面板的挂载原来只在「页面初次载入就是 galgame」时才生效；
   中途切换就漏了（用户截图：切普通卡后面板不消失）。这里按当前类型强制重建/移除。 */
function 刷新数值面板() {
  try {
    var 旧们 = document.querySelectorAll ? document.querySelectorAll('#st-galnum, #st-galphys, .st-num, #st-galbadge') : [];
    for (var i = 旧们.length - 1; i >= 0; i--) { try { if (旧们[i].parentNode) 旧们[i].parentNode.removeChild(旧们[i]) } catch (e0) {} }
    if (typeof 是GAL卡 !== 'function' || !是GAL卡()) {
      if (typeof 只导图页显示 === 'function') 只导图页显示();
      return;
    }
    var 条 = document.getElementById('st-modebar');
    if (!条 || typeof GAL导图 === 'undefined' || typeof GAL导图.参数面板 !== 'function') return;
    var 板 = GAL导图.参数面板();
    if (!板) return;
    if (typeof 条.insertAdjacentHTML === 'function') 条.insertAdjacentHTML('afterend', 板);
    else if (条.parentNode) {
      var 壳 = document.createElement('div');
      壳.innerHTML = 板;
      条.parentNode.insertBefore(壳, 条.nextSibling || null);
    }
    if (typeof 浮到面板上 === 'function') 浮到面板上(document.getElementById('story'));
    if (typeof 只导图页显示 === 'function') 只导图页显示();
  } catch (e) { try { STORY.提示 = '刷新数值面板出错：' + ((e && e.message) || e) } catch (e2) {} }
}
var 设卡类型忙 = false;
async function 设卡类型(要GAL) {
  if (设卡类型忙) return { ok: false, moved: false, busy: true, 话: '正在切换卡类型，请稍候' };
  if(typeof 制作区!=='undefined'&&制作区&&typeof 制作区.保存中==='function'&&制作区.保存中())return{ok:false,busy:true,话:'正在保存模板，请稍候'};
  if(typeof 模板制作!=='undefined'&&模板制作&&typeof 模板制作.普通保存中==='function'&&模板制作.普通保存中())return{ok:false,busy:true,话:'正在保存模板库，请稍候'};
  设卡类型忙 = true;
  var 新 = !!要GAL;
  var 目标模式 = 新 ? 'galgame' : 'normal';
  var s0 = (typeof STORE !== 'undefined') ? STORE : null;
  var st0 = (typeof STORY !== 'undefined') ? STORY : null;
  var g0 = (st0 && st0.图) || null;
  var 身份 = 取工作台身份();
  var 原模式 = g0 && g0.模式;
  var 无稿可复用卡内舞台 = !!(st0 && !st0.有没有 && st0.可重用卡内舞台);
  var c0 = (typeof CARDINFO !== 'undefined') ? CARDINFO : null;
  var p0 = s0 && s0.project;
  var v0 = s0 && s0.vault;
  var 模式已设 = false;
  function 仍当前() {
    try {
      if ((typeof STORE !== 'undefined' ? STORE : null) !== s0) return false;
      if ((typeof STORY !== 'undefined' ? STORY : null) !== st0) return false;
      if ((typeof CARDINFO !== 'undefined' ? CARDINFO : null) !== c0) return false;
      if (!(st0 && st0.图 && st0.图 === g0)) return false;
      if (!(s0 && s0.project === p0 && s0.vault === v0)) return false;
      if (模式已设 && g0.模式 !== 目标模式) return false;
      return true;
    } catch (e) { return false }
  }
  try {
    if (!st0 || !g0) { if (typeof 说一句 === 'function') 说一句('导图还没载入'); return { ok: false, moved: false, 话: '导图还没载入' } }
    /* 任何模式修改之前先验证接口；失败要明示尚未切换，不能先写图 */
    if (!(s0 && s0.live)) {
      if (typeof 说一句 === 'function') 说一句('尚未切换：导图存储未就绪');
      return { ok: false, moved: false, 话: '尚未切换：导图存储未就绪' };
    }
    if (typeof 立即存导图 !== 'function') {
      if (typeof 说一句 === 'function') 说一句('尚未切换：保存导图接口不可用');
      return { ok: false, moved: false, 话: '尚未切换：保存导图接口不可用' };
    }
    if (!(typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.随卡型切换 === 'function')) {
      if (typeof 说一句 === 'function') 说一句('尚未切换：制作区切换接口不可用');
      return { ok: false, moved: false, 话: '尚未切换：制作区切换接口不可用' };
    }
    /* 切 galgame 前先提醒：普通卡词条没有时间/三拍/演法，切过去体检会大片红（用户 2026-10-18 测试踩到） */
    if (新) {
      var 缺G = 0;
      try { (CARD.entries || []).forEach(function (e) { if (e && e.board === 'event' && String(e.body || '').indexOf('【时间：') < 0) 缺G++ }) } catch (eG0) {}
      STORY.切GAL缺G = 缺G;
      /* 不用阻塞式 confirm（自检/无头环境里会卡住切换）：改成提示，随后正常切 */
      if (缺G && typeof 说一句 === 'function') 说一句('⚠ 切成 galgame 后体检会按 galgame 格式要求：有 ' + 缺G + ' 条事件缺【时间】/三拍，可能大片报红；可用「AI 修复」或「一键修正事件正文」批量升级（建议先备份工程）');
    }
    g0.模式 = 目标模式;
    模式已设 = true;
    var 存成 = 无稿可复用卡内舞台 || await 立即存导图(undefined, { 跳过演出: true });
    if (!仍当前()) return { ok: false, moved: true };
    if (存成 !== true) {
      if (typeof 说一句 === 'function') 说一句('模式可能已保存，但模板格式未完成（导图未存成）');
      return { ok: false, moved: false, 话: '模式可能已保存，但模板格式未完成' };
    }
    var 切 = await 制作区.随卡型切换(新);
    if (!仍当前()) return { ok: false, moved: true };
    if (!切 || 切.ok !== true) {
      if (无稿可复用卡内舞台) g0.模式 = 原模式;
      if (typeof 说一句 === 'function') 说一句('模式可能已保存，但模板格式未完成' + (切 && 切.话 ? '：' + 切.话 : ''));
      return { ok: false, moved: !!(切 && 切.moved === true), 话: '模式可能已保存，但模板格式未完成' };
    }
    if (无稿可复用卡内舞台) {
      var 回 = await 载入导图(false);
      if (!同工作台身份(身份)) return { ok: false, moved: true };
      if (!回 || 回.ok !== true) return { ok: false, moved: false, 话: '切换后载入剧情图失败' };
    }
    try {
      var 勾 = document.querySelector('[data-make-galgame]');
      if (勾) 勾.checked = 新;
      if (typeof MAKE !== "undefined" && MAKE) MAKE.这次galgame = 新;
    } catch (e) {}
    try {
      if (typeof STATE !== 'undefined' && STATE && STATE.mode === 'story' && typeof renderStorymap === 'function') renderStorymap();
      else if (typeof STATE !== 'undefined' && STATE && (STATE.mode === 'apps' || STATE.mode === 'make') && typeof render === 'function') render();
      else if (typeof renderStorymap === "function") renderStorymap();
    } catch (e) {}
    if (typeof 说一句 === 'function') 说一句('已保存模式和格式：' + (新 ? 'galgame 卡' : '普通卡'));
    return { ok: true, moved: false, 话: '已保存模式和格式' };
  } catch (e) {
    if (!仍当前()) return { ok: false, moved: true };
    if (无稿可复用卡内舞台) g0.模式 = 原模式;
    if (typeof 说一句 === 'function') 说一句('切卡类型失败：' + (e && e.message ? e.message : e));
    return { ok: false, moved: false, 话: '切卡类型失败' };
  } finally {
    设卡类型忙 = false;
  }
}
function 换模式(值) { return 设卡类型(值 === "galgame"); }

/* ============================================================
   **时间轴补空**（用户：「右边明明没东西，为什么不把时间轴往右做长一些」）
   ------------------------------------------------------------
   打开页面后（或渲染后）发现段落总宽 < 可见宽 → 会话内把段宽放大到正好排满；
   **只写 STORY.自动段缩（显示值），不写 storymap.json**（E-083：渲染期不许写盘）。
   作者手动调过（STORY.手动段宽）就不动他的；只放大补空，不缩小。
   ============================================================ */
function 补满时间轴() {
  try {
    if (STORY.补满过 || STORY.手动段宽) return;
    var 段s = (STORY.图 && STORY.图.时间轴) || [];
    if (段s.length < 2) return;
    var 盒 = document.getElementById("st-canvas"), 轴 = document.querySelector(".st-axisscroll");
    var 宽 = Math.max(盒 ? 盒.clientWidth : 0, 轴 ? 轴.clientWidth : 0);
    if (宽 <= 120) return;
    var 总 = 0;
    段s.forEach(function (t) { 总 += Math.max(180, Math.min(1200, Number(t.宽) || STORY_段宽)) + STORY_列缝 });
    if (总 < 60) return;
    var 填 = Math.max(0.2, Math.min(1.5, Math.round(((宽 - 40) / 总) * 10) / 10));
    if (填 > (typeof 段缩系数 === "function" ? 段缩系数() : 1) + 0.04) {
      STORY.自动段缩 = 填;
      STORY.补满过 = true;
      renderStorymap();
    } else STORY.补满过 = true;
  } catch (e) {}
}

/* 渲染后隔一拍补空 + 重画保住滚动（用户：点一下就跳回最上面） */
try {
  var 旧渲染补空 = renderStorymap;
  renderStorymap = function () {
    var 取 = function () {
      var 板 = document.querySelector('.st2-sidewrap');
      var 左 = document.querySelector('.st2-legendwrap');
      return [板 ? 板.scrollTop : 0, 左 ? 左.scrollTop : 0, window.scrollY || 0];
    };
    var 记 = 取();
    var 果 = 旧渲染补空.apply(this, arguments);
    var 还 = function () {
      try {
        var 板 = document.querySelector('.st2-sidewrap');
        var 左 = document.querySelector('.st2-legendwrap');
        if (板) 板.scrollTop = 记[0];
        if (左) 左.scrollTop = 记[1];
        window.scrollTo(0, 记[2]);
      } catch (e) {}
    };
    还();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(还);
    try { setTimeout(function () { try { if (typeof 补满时间轴 === 'function') 补满时间轴(); } catch (e) {} }, 60); } catch (e) {}
    return 果;
  };
} catch (e) {}

/* 重画后保住滚动位置（点击按钮不再跳回顶部） */
/* 「💾 立即保存」按钮（独立委托，只认自己这个属性） */
try {
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-st="save-now"]') : null;
    if (!b) return;
    if (ev.preventDefault) ev.preventDefault();
    if (typeof 立即存导图 === 'function') {
      var 图 = (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null;
      var 桥 = (图 && typeof 导图普通剧情桥对象 === 'function') ? 导图普通剧情桥对象(图) : null;
      if (桥 && 桥.启用 === true) 立即存导图(图);
      else 立即存导图();
    }
  });
} catch (e) {}


/* ============================================================
   画布高度拉手（用户 2026-10-18：这个框还是不能拉大）
   —— 左下中下方那条小把手，上下拖动改 .st2-canvaswrap 高度；
      双击复位到自动。记在 STORY.画布高。
   ============================================================ */
/* 用户 2026-10-19：画布高度变化要**平缓**（拖完导图突然长一截 / 弹两下都不行）。
   —— 内容靠近底边时，用 easeOut 在 ~220ms 内滑到目标高；左右两栏同步跟。 */
function 平滑画布高(包, 目标) {
  if (!包 || !包.style) return;
  var 起 = 包.clientHeight || 0;
  if (Math.abs(目标 - 起) < 8) return;
  STORY.画布高 = 目标;
  var 同步侧 = function (h) {
    try { ['.st2-sidewrap', '.st2-legendwrap'].forEach(function (sel) { var el = document.querySelector(sel); if (el && el.style) el.style.maxHeight = h + 'px' }) } catch (e) {}
  };
  if (typeof requestAnimationFrame !== 'function') { 包.style.height = 目标 + 'px'; 包.style.flex = 'none'; 同步侧(目标); return; }
  var t0 = Date.now(), 时 = 220;
  var 步 = function () {
    var p = Math.min(1, (Date.now() - t0) / 时);
    var e = p * (2 - p);                    /* easeOut */
    var h = Math.round(起 + (目标 - 起) * e);
    包.style.height = h + 'px';
    包.style.flex = 'none';
    同步侧(h);
    if (p < 1) requestAnimationFrame(步);
  };
  requestAnimationFrame(步);
}
try { if (typeof window !== 'undefined') window.平滑画布高 = 平滑画布高; } catch (eSH) {}

/* ============================================================
   导图拖动 · 增量重画（用户 2026-10-19「就增量重画」）
   ------------------------------------------------------------
   **为什么**：拖动时整张重画会重建几百个 SVG 节点，大图会卡；
   其实只有「被拖的节点 + 与它相连的线/箭头/标签」会变，其余图层完全不用动。

   **数据流**（以后改这里，照这三步看）：
     ① 整张渲染时（renderStorymap 的 SVG 段）把布局结果缓存到
        STORY.布局缓存（节点坐标表）+ STORY.增量信息（门线表 / 缩放 / 节点数）；
     ② 拖动每帧：画布移动 → STORY.拖动中 = { id, x, y } → 调本函数；
     ③ 本函数只做四件事：改被拖节点 transform → 重算相连线的 path →
        挪线的铅笔/标签/箭头 → 更新缓存坐标（下一帧基于最新位置）。

   **DOM 契约**（缺一个这里就更新不到，改标记时务必保留）：
     · 节点组      [data-node="<节点id>"]            —— 只改 transform
     · 连线组      [data-edge="<线id>"]              —— 里面有 st-ehit / st-eline 两条 path
                    data-mx / data-my = 上次标签中点（算位移用）
     · 铅笔        .st-edge-pen                      —— translate(mx, my-19)
     · 标签组      [data-edge-label="<线id>"]        —— transform 平移 + data-mx/my
     · 箭头        [data-arrow="<线id>"]             —— 只改 d

   **回退条件**（返回 false，调用方会退回整张重画）：
     · 没有布局缓存 / 没有 [data-st-modal] 之外的 svg / 找不到被拖节点；
     · 相连的线里**有汇进与门的**（合并点几何特殊，直接整画更稳）。

   **调试**：控制台 `STORY.拖动中`、`STORY.布局缓存`、`STORY.增量信息` 随时可看；
   想临时关掉增量：`window.增量重画拖动 = function(){ return false }`（当帧即回退整画）。
   ============================================================ */
function 增量重画拖动() {
  var 拖 = STORY.拖动中;
  if (!拖 || !拖.id) return false;
  var 缓存 = STORY.布局缓存, 信 = STORY.增量信息;
  var svg = document.getElementById('st-svg');
  if (!缓存 || !缓存.节点 || !svg) return false;
  var 旧点 = 缓存.节点[拖.id];
  if (!旧点) return false;
  var 新x = Math.round(Number(拖.x) || 旧点.x), 新y = Math.round(Number(拖.y) || 旧点.y);
  var 线们2 = [];
  try { 线们2 = 连线们().filter(function (l) { return String(l.从) === String(拖.id) || String(l.到) === String(拖.id) }) } catch (eL) { return false }
  if (信 && 信.门线) {
    for (var i = 0; i < 线们2.length; i++) if (信.门线[线们2[i].id]) return false;   /* 与门线：退回整画 */
  }
  /* ① 被拖的节点：只改 transform */
  var g = svg.querySelector('[data-node="' + 拖.id + '"]');
  if (g) g.setAttribute('transform', 'translate(' + 新x + ',' + 新y + ')');
  /* ② 临时坐标表：其余节点沿用缓存坐标（不重算布局，省掉 O(n²) 的防重叠） */
  var 表 = {};
  Object.keys(缓存.节点).forEach(function (id) { 表[id] = 缓存.节点[id] });
  表[拖.id] = { x: 新x, y: 新y, w: (Number(旧点.w) || STORY_节点宽) };
  /* ③ 相连的线：路径 / 铅笔 / 标签 / 箭头 */
  线们2.forEach(function (l) {
    var a = 表[l.从], b = 表[l.到];
    if (!a || !b) return;
    var 路 = 连线路径(a, b, l);
    var eg = svg.querySelector('[data-edge="' + l.id + '"]');
    if (eg) {
      Array.prototype.slice.call(eg.querySelectorAll('path')).forEach(function (p) { p.setAttribute('d', 路.d) });
      var 旧mx = Number(eg.getAttribute('data-mx')), 旧my = Number(eg.getAttribute('data-my'));
      var 笔 = eg.querySelector('.st-edge-pen');
      if (笔) 笔.setAttribute('transform', 'translate(' + 路.mx + ',' + (路.my - 19) + ')');
      eg.setAttribute('data-mx', String(Math.round(路.mx)));
      eg.setAttribute('data-my', String(Math.round(路.my)));
      var lg = svg.querySelector('[data-edge-label="' + l.id + '"]');
      if (lg) {
        var 移x = isFinite(旧mx) ? (路.mx - 旧mx) : 0, 移y = isFinite(旧my) ? (路.my - 旧my) : 0;
        lg.setAttribute('transform', 'translate(' + 移x + ',' + 移y + ')');
        lg.setAttribute('data-mx', String(Math.round(路.mx)));
        lg.setAttribute('data-my', String(Math.round(路.my)));
      }
    }
    var ag = svg.querySelector('[data-arrow="' + l.id + '"]');
    if (ag) ag.setAttribute('d', 路.d);
  });
  /* ④ 缓存坐标跟着走（下一帧基于最新位置；松手整画会全部重算） */
  旧点.x = 新x; 旧点.y = 新y;
  try { 高亮落点(缓存, 新x) } catch (eHL) {}
  return true;
}
try { if (typeof window !== 'undefined') window.增量重画拖动 = 增量重画拖动; } catch (eIW) {}

function 绑画布拉手() {
  try {
    var 把 = document.querySelector('[data-st-grip]');
    if (!把 || 把.__绑过) return;
    把.__绑过 = true;
    /* 用户 2026-10-19：
       · 拉高**不设上限**（原来 20000px 也会撞顶）；
       · 拖到视口边缘时**页面自动滚动**，可以一直拉；
       · 松手 / 失焦 / 指针取消都能可靠收尾（原来偶尔粘住鼠标，要再点一下才解）。 */
    /* 找真正会滚的祖先（导图页的滚动条在 .params 这类容器上，不在 window 上） */
    /* 用户 2026-10-19：边缘自动拉伸太快了 —— 定成缓速（8px/次，约 130px/s），
       触发带放宽到 90px（贴边就慢慢拉，不会一冲到底）。 */
    var 边速 = 8;
    var 找滚动父 = function (el) {
      var p = el && el.parentNode;
      while (p && p !== document.body && p !== document.documentElement) {
        try {
          var cs = window.getComputedStyle ? window.getComputedStyle(p) : null;
          var oy = cs ? cs.overflowY : '';
          if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 2) return p;
        } catch (eP) {}
        p = p.parentNode;
      }
      return null;
    };
    var 动 = function (e2) {
      var 盒 = 把.closest('.st2-canvaswrap');
      if (!盒 || !把.__拖中) return;
      var dy = e2.clientY - (把.__起Y || 0);
      var 目标 = (把.__起H || 盒.clientHeight) + dy + (把.__补偿 || 0);
      var 上次 = 把.__上次H || 0;
      if (上次 && 目标 < 上次) {
        /* 往上拖：先收回「边缘补偿」，再真的变矮 */
        var 差 = 上次 - 目标;
        var 减 = Math.min(差, 把.__补偿 || 0);
        把.__补偿 = (把.__补偿 || 0) - 减;
        目标 += 减;
      }
      var h = Math.max(360, Math.round(目标));
      if (h !== 上次) {
        盒.style.height = h + 'px';
        盒.style.flex = 'none';
        把.__上次H = h;
        try { ['.st2-sidewrap', '.st2-legendwrap'].forEach(function (sel) { var el = document.querySelector(sel); if (el && el.style) el.style.maxHeight = h + 'px' }) } catch (eS) {}
      }
      /* 指针贴到视口边缘：能滚就滚，滚不动就**继续加高**（补偿累积）——所以没有上限 */
      try {
        var 视高 = window.innerHeight || 800;
        var 滚父 = 把.__滚父 || 找滚动父(盒);
        把.__边缘 = (e2.clientY > 视高 - 90) ? 1 : ((e2.clientY < 90) ? -1 : 0);
        /* 用户 2026-10-19：拉手拖动**绝不滚动页面** ——
           原来贴边会去滚 .params/window，看着就是「视角被锁住 + 整页弹」。
           现在只加高（补偿累积），页面自然往下变长，视图一动不动。 */
        if (e2.clientY > 视高 - 90) {
          把.__补偿 = (把.__补偿 || 0) + 边速;
        } else if (e2.clientY < 90) {
          把.__补偿 = Math.max(0, (把.__补偿 || 0) - 边速);
        }
      } catch (eSc) {}
    };
    var 收尾 = function () {
      try {
        window.removeEventListener('mousemove', 动);
        window.removeEventListener('mouseup', 收尾);
        window.removeEventListener('pointerup', 收尾);
        window.removeEventListener('pointercancel', 收尾);
        window.removeEventListener('blur', 收尾);
        document.removeEventListener('mousemove', 动, true);
        document.removeEventListener('mouseup', 收尾, true);
        document.removeEventListener('mouseleave', 收尾);
      } catch (eC) {}
      try { clearInterval(把.__定时) } catch (eT3) {}
      try {
        if (把.__滚父 && 把.__滚父.style) 把.__滚父.style.overflowAnchor = 把.__旧锚 || '';
        if (document.body && document.body.style) document.body.style.overflowAnchor = 把.__旧锚B || '';
      } catch (eAnc2) {}
      把.__边缘 = 0;
      try { document.body.style.userSelect = ''; document.body.style.cursor = '' } catch (eU) {}
      if (把.__拖中) {
        把.__拖中 = false;
        var 盒S = 把.closest('.st2-canvaswrap');
        if (盒S) {
          STORY.画布高 = 盒S.clientHeight;
        STORY.画布高来源 = '手动';   /* 手拉的记住，别被自动收回 */
          try { var 盒C = document.getElementById('st-canvas'); if (盒C) STORY.上次视口高 = 盒C.clientHeight } catch (eH) {}
        }
        if (typeof renderStorymap === 'function') renderStorymap();
      }
    };
    把.addEventListener('mousedown', function (ev) {
      ev.preventDefault && ev.preventDefault();
      var 盒 = 把.closest('.st2-canvaswrap');
      if (!盒) return;
      把.__顶0 = 盒.getBoundingClientRect().top + (window.scrollY || 0);
      把.__起H = 盒.clientHeight;
      把.__起Y = ev.clientY;
      把.__补偿 = 0;
      把.__上次H = 盒.clientHeight;
      把.__滚父 = null;
      把.__拖中 = true;
      /* 关掉滚动锚定：内容变高时浏览器不许自作主张调滚动条位置 */
      try {
        var 滚父0 = 找滚动父(盒);
        把.__滚父 = 滚父0;
        if (滚父0 && 滚父0.style) { 把.__旧锚 = 滚父0.style.overflowAnchor; 滚父0.style.overflowAnchor = 'none' }
        if (document.body && document.body.style) { 把.__旧锚B = document.body.style.overflowAnchor; document.body.style.overflowAnchor = 'none' }
      } catch (eAnc) {}
      把.__边缘 = 0;
      /* 指针停在边缘不动时，mousemove 不再来 —— 用定时器继续加高，保证「一直能拉」 */
      try { clearInterval(把.__定时) } catch (eT0) {}
      把.__定时 = setInterval(function () {
        if (!把.__拖中 || !把.__边缘) return;
        var 盒2 = 把.closest('.st2-canvaswrap');
        if (!盒2) return;
        把.__补偿 = (把.__补偿 || 0) + (把.__边缘 > 0 ? 边速 : -边速);
        if ((把.__补偿 || 0) < 0) 把.__补偿 = 0;
        var h2 = Math.max(360, Math.round((把.__起H || 360) + ((把.__上次H || 360) - (把.__起H || 360)) + 边速));
        盒2.style.height = h2 + 'px';
        盒2.style.flex = 'none';
        把.__上次H = h2;
        /* 定时器里同样不滚页面（只继续加高） */
        try { ['.st2-sidewrap', '.st2-legendwrap'].forEach(function (sel) { var el = document.querySelector(sel); if (el && el.style) el.style.maxHeight = h2 + 'px' }) } catch (eT2) {}
      }, 60);
      try { document.body.style.userSelect = 'none'; document.body.style.cursor = 'ns-resize' } catch (eB) {}
      window.addEventListener('mousemove', 动);
      window.addEventListener('mouseup', 收尾);
      window.addEventListener('pointerup', 收尾);
      window.addEventListener('pointercancel', 收尾);
      window.addEventListener('blur', 收尾);
      document.addEventListener('mousemove', 动, true);
      document.addEventListener('mouseup', 收尾, true);
      document.addEventListener('mouseleave', 收尾);
    });
    把.addEventListener('dblclick', function () {
      STORY.画布高 = 0;
      STORY.画布高来源 = '';
      var 盒 = 把.closest('.st2-canvaswrap');
      if (盒) { 盒.style.height = ''; 盒.style.flex = ''; }
      try { ['.st2-sidewrap', '.st2-legendwrap'].forEach(function (sel) { var el = document.querySelector(sel); if (el && el.style) el.style.maxHeight = '' }) } catch (eD) {}
      if (typeof renderStorymap === 'function') renderStorymap();
    });
  } catch (e) {}
}
try { if (typeof window !== 'undefined') window.绑画布拉手 = 绑画布拉手; } catch (e) {}

