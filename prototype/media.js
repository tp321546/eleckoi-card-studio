/* ============================================================
   media.js · 卡的主图 + 每条设定的素材
   图片两种存法：
     本地  → 压缩后存进项目的 media/ 文件夹，卡里记相对路径
     外链  → 直接记 http(s) 地址，不下载
   ============================================================ */

var CARDINFO = { name: '', portrait: '', note: '' };

var AUDIO_CHANNELS = [
  { id: 'bgm',     label: '背景音乐' },
  { id: 'ambient', label: '环境音' },
  { id: 'voice',   label: '语音' },
  { id: 'sfx',     label: '音效' }
];

function mediaKind(url) {
  var u = String(url || '');
  if (/^data:audio\//i.test(u)) return 'audio';
  if (/\.(mp3|ogg|wav|m4a|aac|flac)(\?|#|$)/i.test(u)) return 'audio';
  if (/^data:video\//i.test(u) || /\.(mp4|webm)(\?|#|$)/i.test(u)) return 'video';
  return 'image';
}

var WHEN_MODES = [
  { id: 'off',     label: '不自动出现',       hint: '附件留在工作台，玩家界面不显示' },
  { id: 'keyword', label: '每次提到都出现',   hint: '按回复里出现的标题或别名显示' },
  { id: 'once',    label: '一条回复只插一处', hint: '每条回复第一次提到标题或别名时显示' }
];
/* ============================================================
   为什么没有「每轮都出现」
   ------------------------------------------------------------
   原来还有一个 always（每轮都配），但它**从来没被实现过** ——
   导出时和 keyword 走同一条路，效果一模一样。
   留着它等于骗人：选了以为会每轮出现，实际不会。

   为什么做不到：显示层只能按**文本**触发 —— 正则在 AI 的输出里
   找名字。一轮里 AI 没提到那个名字，就没有东西可匹配，
   插不进去。所以"只要这条在场就插"在这个机制下不可能。

   为什么也没有「整场只出现一次」：
   正则**无状态** —— 它只看这一条输出，不知道前面几轮发生过什么。
   我查过规则的结构（ElecKoi 卡里的 regexRules），字段只有
   id/name/pattern/replacement/targets/enabled/displayOnly/
   promptOnly/runOnEdit/order，没有任何"跑过一次了"的标记。
   做得到的最近一档是"一条回复里只插一处"。
   ============================================================ */

/* 存的是相对路径，显示要加前导斜杠 */
function mediaSrc(url) {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return '/' + String(url).replace(/^\/+/, '');
}

/* ============================================================
   卡名只有一个来源：CARDINFO.name（它跟着 /api/card 走）
   ------------------------------------------------------------
   **CARD.name 是 data.js 里示例卡留下的默认值「星尘物语」。**
   STORE.boot() 只替换了 CARD.entries，没管 CARD.name —— 于是：

     · 顶栏一直显示示例卡的名字（真卡是「潮汐灯塔」，显示「星尘物语」）
     · 折叠记忆的 key 变成 eleckoi.fold.星尘物语，
       **所有卡共用一份折叠状态**（在 A 卡折上「事件」，
       切到 B 卡它也折着 —— 正是当初想避免的那个毛病）

   所以：加载完卡之后把名字同步过去，界面也跟着更新。
   ============================================================ */
function 同步卡名() {
  /* ============================================================
     **无条件同步，包括空串。**
     ------------------------------------------------------------
     原来写的是 `if (CARDINFO.name) CARD.name = CARDINFO.name` ——
     空串不覆盖，于是**「清空」清不掉卡名**：清完 CARDINFO.name 是空，
     CARD.name 还留着上一张的名字，界面跟着它显示。空就是空。

     CARD.name 本身还有用（折叠记忆的 key、变量导出时的卡名），
     所以这个函数必须留着 —— 它不只管显示。

     **顶栏那个卡名删了。** 用户说「制卡器这个标题旁边，
     那个星辰物语也要删掉，那不是这个制卡器的名字」—— 说得对：
     那是示例卡的卡名，挂在工具名旁边，像是工具自己叫这个。
     现在只写到**浏览器标签页**上（「夏夜的浴衣 · Eleckoi卡制作器」），
     既找得到窗口，又不会跟工具名混淆。
     ============================================================ */
  CARD.name = CARDINFO.name || '';
  var 题 = CARD.name ? (CARD.name + ' · Eleckoi卡制作器') : 'Eleckoi卡制作器';
  if (document.title !== 题) document.title = 题;
}

/* ============================================================
   T29 二修 · 卡片修订与整卡保存
   ------------------------------------------------------------
   修订必须和“这一份 CARDINFO / 候选快照”绑在同一时点：
     · loadCard 成功读到当前工程/仓的 card.json 后，才记“已知”；
       card.json 不存在时服务端回空串 revision，空串也算已知；
     · 旧服务没有 revision、读失败、工程/仓已变 → 未知；
     · 严格保存（{ 原文修订: true }）遇到未知直接拒绝，不向服务端发；
     · 显式 expectedRevision（含空串）原样使用；不接队列前一笔保存的修订；
     · 普通 saveCard() / saveCard(候选) 不带 expectedRevision，保持旧行为。
   ============================================================ */
STORE.卡修订 = typeof STORE.卡修订 === 'string' ? STORE.卡修订 : '';
STORE.卡修订已知 = STORE.卡修订已知 === true;
STORE.卡修订工程 = typeof STORE.卡修订工程 === 'string' ? STORE.卡修订工程 : '';
STORE.卡修订仓 = typeof STORE.卡修订仓 === 'string' ? STORE.卡修订仓 : '';

var 卡载入代 = 0;        /* 成功应用一次 loadCard 就 +1：识别排队期间被新读回替换的旧快照 */
var 卡载入序号 = 0;      /* 只让最后一次 loadCard 回写 */

function 卡修订失效(工程, 仓) {
  STORE.卡修订 = '';
  STORE.卡修订已知 = false;
  STORE.卡修订工程 = 工程 || '';
  STORE.卡修订仓 = 仓 || '';
}
function 卡修订适用(工程, 仓) {
  return STORE.卡修订已知 === true &&
    typeof STORE.卡修订 === 'string' &&
    STORE.卡修订工程 === 工程 &&
    STORE.卡修订仓 === 仓;
}
function 记卡修订(d, 工程, 仓) {
  STORE.卡修订 = typeof d.revision === 'string' ? d.revision : '';
  STORE.卡修订已知 = typeof d.revision === 'string';
  STORE.卡修订工程 = 工程;
  STORE.卡修订仓 = 仓;
}
function 卡保存失败(码, 话) {
  var e = new Error(话);
  e.code = 码;
  return e;
}

STORE.loadCard = function () {
  if (!STORE.live) return Promise.resolve();
  if (作者资料.open) 读取作者资料();
  else 作者资料.loaded = false;
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 序 = ++卡载入序号;
  return fetch('/api/card', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      /* 回执回来时，本页必须仍在同一工程/仓；且只让最后一次 load 回写。 */
      if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓 || 序 !== 卡载入序号) return;
      if (!d || d.ok !== true) { 卡修订失效(工程, 仓); return; }
      if (typeof d.project === 'string' && typeof d.vault === 'string' &&
          (d.project !== 工程 || d.vault !== 仓)) {
        /* 服务端实际工程/仓已不是这份回执对应的工程，不覆盖当前 CARDINFO/修订。 */
        return;
      }
      if (d.card) { Object.assign(CARDINFO, d.card); 同步卡名(); }
      CARDINFO.note = typeof d.card?.note === 'string' ? d.card.note : '';
      if (typeof d.revision === 'string') {
        记卡修订(d, 工程, 仓);
        卡载入代++;
      } else {
        /* 旧服务没有 revision：卡片照常读，但严格保存必须拒绝。 */
        卡修订失效(工程, 仓);
      }
    })
    .catch(function () {
      if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓 || 序 !== 卡载入序号) return;
      卡修订失效(工程, 仓);
    });
};

var 卡保存队尾 = Promise.resolve();

/* ============================================================
   T29 · 整卡保存的并发保护（二修）
   ------------------------------------------------------------
   旧调用 `STORE.saveCard()` / `STORE.saveCard(候选)` 原样可用：
     · 只多带 expectedProject / expectedVault（服务端核对工程/仓）；
     · 不带 expectedRevision 时服务端仍是整卡覆盖写，不改变旧调用语义。
   严格调用 `STORE.saveCard(候选, { 原文修订: true })`：
     · 修订在调用时和快照绑定；排队期间即使 loadCard 改了全局修订，也不跟用；
     · 只有这个修订属于当前工程/仓且已成功读回时才发；未知直接拒绝；
     · 不接前一笔保存的新修订：前序若冲突，本次按自己的调用时修订 409，
       由调用方重新载入、让作者确认后重试，不能用默认覆盖替代；
     · 空串是合法修订：表示“读回时当前工程还没有 card.json”，服务端要求文件必须不存在。
   失败 Error 带 code：
     'PROJECT_CHANGED' | 'CARD_CONFLICT' | 'BAD_EXPECTED_REVISION' |
     'CARD_REVISION_UNKNOWN' | 'CARD_WRITE_FAILED'
   ============================================================ */
function 标卡保存错误(e) {
  if (e && typeof e.code === 'string' && e.code) return e;
  var 话 = String(e && e.message || '');
  if (!e || typeof e !== 'object') e = new Error(话 || '保存失败');
  e.code = /工程已切换|工程连接已变化/.test(话) ? 'PROJECT_CHANGED'
    : /卡片原文已被其他窗口修改|card\.json/.test(话) ? 'CARD_CONFLICT'
    : /expectedRevision/.test(话) ? 'BAD_EXPECTED_REVISION'
    : 'CARD_WRITE_FAILED';
  return e;
}

STORE.saveCard = function (候选, 选项) {
  if (!STORE.live) return Promise.resolve(arguments.length ? { ok: true, local: true } : { ok: true });
  // 同一次套用会连续保存数次。按调用顺序发送快照，防止旧请求后到覆盖新设置。
  var 快照, 工程 = STORE.project, 仓 = STORE.vault;
  选项 = 选项 && typeof 选项 === 'object' ? 选项 : {};
  var 有指定修订 = typeof 选项.expectedRevision === 'string';
  if (Object.prototype.hasOwnProperty.call(选项, 'expectedRevision') && !有指定修订) {
    return Promise.reject(卡保存失败('BAD_EXPECTED_REVISION', 'expectedRevision 必须是字符串（空串表示当前工程还没有 card.json）'));
  }
  var 要原文修订 = 选项.原文修订 === true || 有指定修订;
  var 指定修订 = 有指定修订 ? 选项.expectedRevision : null;
  var 调用时代 = 卡载入代;
  var 调用时修订 = null;
  if (要原文修订) {
    if (有指定修订) 调用时修订 = 指定修订;
    else if (卡修订适用(工程, 仓)) 调用时修订 = STORE.卡修订;
    else return Promise.reject(卡保存失败('CARD_REVISION_UNKNOWN',
      '当前工程尚未成功读回卡片修订，严格保存已拒绝；请先重新载入当前工程。'));
  }
  try {
    快照 = JSON.parse(JSON.stringify(arguments.length === 0 ? CARDINFO : 候选));
  } catch (e) { return Promise.reject(e); }
  var 本次 = 卡保存队尾.then(function () {
    if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓) {
      throw 卡保存失败('PROJECT_CHANGED', '工程已切换，未提交之前工程的卡片设置');
    }
    var 体 = { card: 快照, expectedProject: 工程, expectedVault: 仓 };
    if (要原文修订) {
      /* 只用调用时和快照一起捕获的修订；不读发送时的全局值，也不接前一笔保存。
         显式 expectedRevision（含空串）原样发送；未知在调用时已经拒绝。 */
      var 修订 = 调用时修订;
      if (typeof 修订 !== 'string') {
        throw 卡保存失败('CARD_REVISION_UNKNOWN', '当前工程没有可用的卡片修订，严格保存已拒绝；请先重新载入当前工程。');
      }
      体.expectedRevision = 修订; /* 空串也发：服务端要求 card.json 必须尚不存在 */
    }
    return STORE.post('/api/card', 体).then(function (d) {
      if (!d || d.ok !== true) throw 卡保存失败('CARD_WRITE_FAILED', '保存服务未明确确认成功');
      if (typeof d.project === 'string' && typeof d.vault === 'string' &&
          (d.project !== 工程 || d.vault !== 仓)) {
        throw 卡保存失败('PROJECT_CHANGED', '保存回执不属于当前工程，请返回原工程核对后重试');
      }
      /* 只在回执回来时本页仍对应原工程/仓、且没有新的读回插入时，才回写修订。 */
      if (STORE.live && STORE.project === 工程 && STORE.vault === 仓 && 调用时代 === 卡载入代) {
        if (typeof d.revision === 'string') {
          记卡修订(d, 工程, 仓);
        } else {
          卡修订失效(工程, 仓);
        }
      }
      return d;
    }, function (e) { throw 标卡保存错误(e); });
  });
  // 调用方仍收到本次失败；队列继续允许后续保存重试。
  卡保存队尾 = 本次.catch(function () {});
  return 本次;
};

var 作者资料 = { open: false, loaded: false, project: '', name: '', savedName: '', avatar: '', pendingAvatar: undefined, savedRevision: 0 };

function 作者资料面板() {
  return '<details class="author-meta" id="author-meta"' + (作者资料.open ? ' open' : '') + '>' +
    '<summary>作者资料</summary><div class="author-meta-body">' +
    '<label class="author-meta-label" for="author-meta-name">作者名称</label>' +
    '<input class="author-meta-name" id="author-meta-name" type="text" autocomplete="off" disabled>' +
    '<div class="author-meta-label" id="author-meta-avatar-label">作者头像</div>' +
    '<div class="author-meta-avatar"><div class="author-meta-preview" id="author-meta-preview"></div>' +
    '<div class="author-meta-avatar-actions"><button type="button" class="chbtn ghost" id="author-meta-pick" disabled>选择图片</button>' +
    '<input id="author-meta-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-labelledby="author-meta-avatar-label" hidden>' +
    '<button type="button" class="chbtn ghost" id="author-meta-clear" disabled>清除头像</button></div></div>' +
    '<div class="author-meta-actions"><button type="button" class="chbtn author-meta-save" id="author-meta-save" disabled>保存作者资料</button>' +
    '<button type="button" class="chbtn ghost" id="author-meta-retry" hidden>重新读取</button></div>' +
    '<div class="author-meta-status" id="author-meta-status" role="status" aria-live="polite"></div></div></details>';
}

function 同步作者资料() {
  var box = document.getElementById('author-meta');
  if (!box?.open) return;
  var state = 作者资料, get = id => box.querySelector('#author-meta-' + id);
  var locked = !state.loaded || !!state.saving;
  var avatar = state.pendingAvatar === undefined ? state.avatar : state.pendingAvatar;
  var name = get('name');
  if (name.value !== state.name) name.value = state.name;
  name.disabled = get('pick').disabled = locked;
  get('clear').disabled = locked || (!avatar && !state.reader);
  get('clear').textContent = state.reader ? '取消读取' : '清除头像';
  get('save').disabled = locked || !!state.reader || (state.name === state.savedName && state.pendingAvatar === undefined);
  get('retry').hidden = state.loaded || !!state.load;
  get('status').textContent = state.message || '';
  var preview = get('preview');
  if (preview.querySelector('img')?.getAttribute('src') !== (avatar || undefined) || !preview.childNodes.length) {
    if (avatar) {
      var img = document.createElement('img');
      img.alt = '作者头像预览';
      img.src = avatar;
      preview.replaceChildren(img);
    } else preview.textContent = '无头像';
  }
}

function 作者头像地址(url) {
  return /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/]+={0,2}$/i.test(url || '') ? url : '';
}

async function 作者资料请求(options) {
  var response = await fetch('/api/card-author', { cache: 'no-store', ...options });
  var data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || '无法读取或保存作者资料');
  return data;
}

async function 读取作者资料() {
  var state = 作者资料;
  if (!STORE.live) {
    state.message = '连接工作台后可编辑作者资料。';
    同步作者资料();
    return;
  }
  var load = new AbortController();
  var revision = state.savedRevision;
  state.load?.abort();
  state.load = load;
  state.loaded = false;
  state.message = '正在读取作者资料…';
  同步作者资料();
  try {
    var data = await 作者资料请求({ signal: load.signal });
    if (state.load !== load) return;
    var switched = data.project !== state.project;
    var clean = state.name === state.savedName && state.pendingAvatar === undefined && !state.reader && !state.saving;
    if (switched || (clean && revision === state.savedRevision)) {
      if (data.project !== state.project) {
        state.reader?.abort();
        state.reader = null;
        state.saving = null;
      }
      state.project = data.project;
      state.name = state.savedName = data.name;
      state.avatar = 作者头像地址(data.avatar);
      state.pendingAvatar = undefined;
    }
    state.loaded = true;
    state.message = '';
  } catch (error) {
    if (state.load === load) state.message = error.message;
  } finally {
    if (state.load === load) {
      state.load = null;
      同步作者资料();
    }
  }
}

async function 保存作者资料() {
  var state = 作者资料;
  if (!state.loaded || state.saving || state.reader) return;
  var form = { project: state.project, name: state.name, avatar: state.pendingAvatar };
  state.saving = form;
  state.message = '正在保存…';
  同步作者资料();
  try {
    var data = await 作者资料请求({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
    if (state.saving !== form) return;
    state.name = state.savedName = data.name;
    state.avatar = 作者头像地址(data.avatar);
    state.pendingAvatar = undefined;
    state.savedRevision++;
    state.message = '已保存作者资料。';
  } catch (error) {
    if (state.saving === form) state.message = error.message;
  } finally {
    if (state.saving === form) {
      state.saving = null;
      同步作者资料();
    }
  }
}

function 读取作者头像(input) {
  var file = input.files[0];
  input.value = '';
  var state = 作者资料;
  if (!file || !state.loaded || state.saving) return;
  var extension = /\.(png|jpe?g|gif|webp)$/i.exec(file.name)?.[1].toLowerCase();
  var mime = file.type.toLowerCase() || (extension ? 'image/' + extension.replace(/^jpe?g$/, 'jpeg') : '');
  if (file.size > 96 * 1024 * 1024 || !/^image\/(?:png|jpe?g|gif|webp)$/.test(mime)) {
    state.message = '请选择 96 MB 以内的 PNG、JPEG、GIF 或 WebP 图片。';
    同步作者资料();
    return;
  }
  state.reader?.abort();
  var reader = new FileReader();
  state.reader = reader;
  state.message = '正在读取头像…';
  同步作者资料();
  reader.addEventListener('loadend', function () {
    if (state.reader !== reader) return;
    var url = 作者头像地址(String(reader.result || '').replace(/^data:[^,]*,/, 'data:' + mime + ';base64,'));
    if (url) state.pendingAvatar = url;
    state.reader = null;
    state.message = url ? '头像已选，尚未保存。' : '读取头像失败或已取消。';
    同步作者资料();
  });
  reader.readAsDataURL(file);
}

document.addEventListener('toggle', function (event) {
  if (event.target.id !== 'author-meta' || !event.target.isConnected) return;
  作者资料.open = event.target.open;
  if (作者资料.open && !作者资料.loaded && !作者资料.load) 读取作者资料();
  else 同步作者资料();
}, true);

document.addEventListener('input', function (event) {
  if (event.target.id !== 'author-meta-name') return;
  作者资料.name = event.target.value;
  同步作者资料();
});

document.addEventListener('change', function (event) {
  if (event.target.id === 'author-meta-file') 读取作者头像(event.target);
});

document.addEventListener('click', function (event) {
  var button = event.target.closest('.author-meta button');
  if (!button || button.disabled) return;
  if (button.id === 'author-meta-pick') document.getElementById('author-meta-file')?.click();
  if (button.id === 'author-meta-clear') {
    if (作者资料.reader) 作者资料.reader.abort();
    else {
      作者资料.pendingAvatar = null;
      作者资料.message = '头像将于保存后清除。';
      同步作者资料();
    }
  }
  if (button.id === 'author-meta-save') 保存作者资料();
  if (button.id === 'author-meta-retry') 读取作者资料();
});

/* ============================================================
   **音频不许走「缩图」那条路。**
   ------------------------------------------------------------
   原来 uploadMedia 一律 Image → downscaleImage，于是选一段 mp3：
   Image 读不了音频、直接 onerror → 弹出「这张图读不出来」——
   「插入音乐」在界面上一直是传不上去的（服务端 /api/media 早就
   认得 mp3/ogg/wav/m4a，坏的只是这一层）。
   现在：音频原样读成 dataUrl 交给 /api/media，不缩、不转。
   ============================================================ */
function 是音频文件(f) {
  if (!f) return false;
  if (/^audio\//i.test(String(f.type || ''))) return true;
  return /\.(mp3|ogg|wav|m4a|aac|flac)$/i.test(String(f.name || ''));
}

/* 视频和音频一样：不许走 Image 缩图那条路（见上面那段说明）。 */
function 是视频文件(f) {
  if (!f) return false;
  if (/^video\//i.test(String(f.type || ''))) return true;
  return /\.(mp4|webm|ogv|mov|m4v|mkv)$/i.test(String(f.name || ''));
}

/* 压到最长边 2560 再传，免得把项目搞成几百兆 */
STORE.uploadMedia = function (file, nameHint, opts) {
  if (是音频文件(file) || 是视频文件(file)) {
    return new Promise(function (ok, bad) {
      var fr = new FileReader();
      fr.onload = function () { STORE.uploadDataUrl(String(fr.result), nameHint || 'audio', opts).then(ok).catch(bad); };
      fr.onerror = function () { bad(new Error('文件读取失败')); };
      fr.readAsDataURL(file);
    });
  }
  return new Promise(function (ok, bad) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var dataUrl;
        /* PNG / WebP / GIF 带透明通道：必须原样存 PNG，转 JPEG 会把透明区变成黑块
           （立绘在舞台上就是一个黑方块 —— 2026-10-19 真机抓到）。JPEG 源照旧转 JPEG。 */
        var 保留透明 = /^image\/(png|webp|gif)/i.test(String(file.type || '')) || /\.(png|webp|gif)$/i.test(String(file.name || ''));
        try { dataUrl = downscaleImage(img, 保留透明); } catch (e) { return bad(e); }
        if (!STORE.live) return ok({ ok: true, path: dataUrl, bytes: dataUrl.length });
        if (opts && opts.scope && opts.token) {
          return STORE.uploadDataUrl(dataUrl, nameHint || file.name || 'img', opts).then(ok, bad);
        }
        var 上传体 = { dataUrl: dataUrl, name: nameHint || file.name || 'img' };
        if (opts && opts.scope) 上传体.scope = opts.scope;
        if (opts && opts.token) 上传体.token = opts.token;
        fetch('/api/media', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(上传体)
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) throw new Error(d.error || '上传失败');
          ok(d);
        }).catch(bad);
      };
      img.onerror = function () { bad(new Error('这张图读不出来')); };
      img.src = fr.result;
    };
    fr.onerror = function () { bad(new Error('文件读取失败')); };
    fr.readAsDataURL(file);
  });
};

/* 已经处理好的 dataUrl 直接传（裁剪对话框用）。
   **不走 uploadMedia** —— 那个收 File 再自己缩，
   会把对话框里辛苦调好的构图又按自己的规则重缩一次。 */
STORE.uploadDataUrl = function (dataUrl, nameHint, opts) {
  if (!STORE.live) return Promise.resolve({ ok: true, path: dataUrl, bytes: dataUrl.length });
  var 上传体 = { dataUrl: dataUrl, name: nameHint || 'img' };
  if (opts && opts.scope) 上传体.scope = opts.scope;
  if (opts && opts.token) 上传体.token = opts.token;
  return STORE.post('/api/media', 上传体)
    .then(function (d) { return { ok: true, path: d.path, bytes: d.bytes }; });
};

/* ---------------- 左栏顶部：卡的身份 ---------------- */
function cardHeader() {
  /* ============================================================
     卡的身份（左栏顶部）
     ------------------------------------------------------------
     **原来三个按钮挤在头像右边那一小条里，装不下。**
     左栏 268px - 边距 28px - 头像 64px - 间隙 12px = 只剩 163px，
     要放「导出 JSON」「导出 PNG」「导入」——
     实测最右边那个溢出了容器 2px，字也被压得挤在一起。

     现在改成两行网格：
       第一行  头像 + 卡名
       第二行  三个按钮**跨到头像下面**，占满整宽（239px）

     另外那句「点左边的方块换主图 · 这就是导出成 PNG 时用的那张」
     删掉了 —— 它是**常驻说明**，占一行却只在第一次看有用。
     内容挪进头像的 title：鼠标移过去才浮出来。
     ============================================================ */
  var h = '<div class="cardhead">';
  h += '<div class="ch-img" id="ch-img-pick" title="点一下换卡的主图' +
    '　·　这张就是导出 PNG 时用的那张">';
  if (CARDINFO.portrait) h += '<img src="' + esc(mediaSrc(CARDINFO.portrait)) + '" alt="">';
  else h += '<span>换<br>主图</span>';
  h += '</div>';
  /* **不兜底到 CARD.name。** 那是「还没连上服务端时」的占位，
     拿它兜底的话，清空之后方框里还留着别的名字。 */
  h += '<input id="ch-name" class="ch-name" value="' + esc(CARDINFO.name || '') +
    '" placeholder="这张卡叫什么">';
  // textarea 的首个换行会被 HTML 解析器忽略，保留旧简介开头可能已有的换行。
  h += '<label class="ch-note-field"><span>作品简介</span>' +
    '<textarea id="ch-note" class="ch-note" rows="2">\n' + esc(CARDINFO.note) + '</textarea></label>';
  /* ============================================================
     **两排按钮，一排一个用途 —— 别看混。**
     ------------------------------------------------------------
     用户：「然后拆解出来的卡的各个数据在哪？是否也应该在制卡界面
           搞一个导出导入还没做完的卡的数据按钮」
     用户：「还需要有个一键清空目前界面上所有数据的按钮，
           但这个按下去要出提示，是否清空当前数据。」

     最容易搞混的是这两件事：

       成品卡（导出 JSON / PNG）  给 ElecKoi 用的，装进去就能玩
       工作数据（存一份 / 读一份） 整个工程，备份、换机器、搞坏了还原

     前者**做不了备份** —— 它只带走「能玩的那部分」，
     变量规则、正则、素材、制作记录全都不在里面。
     所以两排各自带一句小字，写明是给谁的。
     ============================================================ */
  /* ============================================================
     **这里原来多开了一层 chbtns，害得整个左栏塌掉。**
     ------------------------------------------------------------
     原来连着写了两句 h += '<div class="chbtns">'，而下面只关了一层：
       · 第 207 行那个 </div> 关的是**里面**那层
       · 第 225 行那个 </div> 关的是**外面**这层
       · 于是 cardhead 自己**永远闭合不上** ✗
     cardhead 是个网格（grid-template-columns: auto minmax(0,1fr)），
     闭不上就意味着后面所有东西都变成它的子项，被塞进那个 0 宽的第二列：
       实测 board-entity 只有 **2px 宽**、三个板块叠在一起、整块被顶到页面下半页；
       鼠标一悬停，行里的内容一变就把 auto 那一列撑开 ——
       用户看到的就是「事件会左右拉长」。
     删掉这多余的一层，cardhead 正常闭合，左栏就回去了。
     ============================================================ */
    /* ============================================================
       **说明全部收进问号，按钮名字说人话**（用户 2026-10-16 的清单）
       ============================================================ */
    h += '<div class="chbtns">';
    h += '<div class="chrow">' +
      '<button class="chbtn ghost" id="ch-import" data-wb-import="1" title="选择工程包、世界书或角色卡，预览后决定导入到哪个工程">导入世界书 / 卡 / 工程包</button>' +
      '<button class="chbtn danger" id="ch-clear">清空当前工程数据</button></div>';
    h += '</div>';
  /* ============================================================
     **回收站入口。**
     ------------------------------------------------------------
     用户问：「回收站在哪？」

     真话是：**它一直存在，但界面上没有入口。**
     删掉的条目会挪进 vault/.trash/ —— 可谁也看不见，等于没有。

     放在这儿是因为：**删错了人是在左栏（条目列表）找它的。**
     做成按钮而不是标签页 —— 它是个偶尔才用的地方，
     不该占一排标签的位置。
     ============================================================ */
  /* AI 回复设置只编辑 CARDINFO 里的两项配置；折叠起来不占身份区的高度。 */
  var AI回复范围 = (CARDINFO.回复字数范围 && typeof CARDINFO.回复字数范围 === 'object') ? CARDINFO.回复字数范围 : {};
  var AI最少 = AI回复范围.最少 == null ? '' : AI回复范围.最少;
  var AI最多 = AI回复范围.最多 == null ? '' : AI回复范围.最多;
  var AI代言 = CARDINFO.玩家代言档位 || (CARDINFO.允许AI代玩家发言 === true ? '正常说话' : '禁止代言');
  h += '<details class="ch-ai-settings"><summary>AI 回复设置</summary>' +
    '<div class="ch-ai-body">' +
    '<label for="ch-reply-min">回复字数范围</label>' +
    '<div class="ch-ai-range">' +
    '<input id="ch-reply-min" type="number" min="1" step="1" value="' + esc(AI最少) + '" placeholder="默认最少" title="留空使用默认最少字数">' +
    '<span>～</span>' +
    '<input id="ch-reply-max" type="number" min="1" step="1" value="' + esc(AI最多) + '" placeholder="默认最多" title="留空使用默认最多字数">' +
    '</div>' +
    '<label for="ch-player-proxy">玩家代言档位</label>' +
    '<select id="ch-player-proxy">' +
    '<option value="高强度吐槽"' + (AI代言 === '高强度吐槽' ? ' selected' : '') + '>高强度吐槽</option>' +
    '<option value="正常说话"' + (AI代言 === '正常说话' ? ' selected' : '') + '>正常说话</option>' +
    '<option value="少量说话"' + (AI代言 === '少量说话' ? ' selected' : '') + '>少量说话</option>' +
    '<option value="禁止代言"' + (AI代言 === '禁止代言' ? ' selected' : '') + '>禁止代言</option>' +
    '</select>' +
    '<div class="chrow"><button type="button" class="chbtn ghost" id="ch-ai-save">保存回复设置</button></div>' +
    '<div class="ch-ai-hint" id="ch-ai-save-msg" role="status" aria-live="polite"></div>' +
    '<div class="ch-ai-hint">上下限可只填一侧；都留空使用默认。</div>' +
    '</div></details>';
  var 回收数 = (typeof TRASH_N !== 'undefined' && TRASH_N != null) ? TRASH_N : null;
  h += '<div class="ch-trash">' +
    '<button class="chbtn ghost" id="ch-trash" title="删掉的条目会被挪进这里，随时能捞回来。清空那张卡走的不是这条路（它有自己的备份）。">' +
    '回收站' + (回收数 ? ' · ' + 回收数 + ' 件' : '') + '</button>' +
    '</div>';
  /* ============================================================
     素材中心的入口
     ------------------------------------------------------------
     素材中心那一块在词条编辑器的「补充」折叠块里，**默认是折着的** ——
     用户在卡的身份这儿点一下就展开并滚过去，不用自己去翻。
     ============================================================ */
  var 素API = (typeof 素材登记API === 'function') ? 素材登记API() : null;
  var 素数 = null;
  if (素API) { try { 素数 = 素API.计数(素API.规范登记(CARDINFO && CARDINFO.素材登记)).全部 } catch (e) {} }
  h += '<div class="ch-trash">' +
    '<button class="chbtn ghost" id="ch-assets" title="按用途绑定素材（立绘/背景/CG/BGM/环境音）—— 点了展开那一块并滚过去。选一条设定之后才看得到它。">' +
    '素材中心' + (素数 ? ' · ' + 素数 + ' 件' : '') + '</button>' +
    '</div>';
  h += '</div>';
  return h + 作者资料面板();
}

/* ---------------- 每条设定的素材 ---------------- */
function mediaEditor(e) {
  var list = e.media || [];
  /* 卡级的「素材中心」（按用途绑定，见下面那段）挂在这一块上面 ——
     它是**整张卡**的素材，不属于当前这条设定。 */
  var h = 素材中心面板();
  h += '<div class="mediapanel">';
  h += '<div class="md-head">素材' + opt() + att('low') +
    '<em>给这条设定挂图片或音频。玩家提到它、或者剧情到时，播放端会把它们放出来。</em>' +
    '<em style="color:var(--ok-tx)">音频那边 ElecKoi 的接口是<b>读写全开</b>的 —— BGM、环境音、语音、音效现在就能真做。</em></div>';

  if (list.length) {
    h += '<div class="md-list">';
    list.forEach(function (m, i) {
      var kind = mediaKind(m.url) === 'video' ? 'video' : (m.kind || mediaKind(m.url));
      h += '<div class="md-row">';
      if (kind === 'audio') {
        h += '<span class="md-thumb md-audio">♪</span>';
      } else if (kind === 'video') {
        h += '<span class="md-thumb md-audio">▶</span>';
      } else {
        h += '<span class="md-thumb"><img src="' + esc(mediaSrc(m.url)) + '" alt="" loading="lazy"></span>';
      }
      h += '<span class="md-info">';
      h += '<input class="md-cap" data-md-cap="' + i + '" value="' + esc(m.caption || '') + '" placeholder="说明（可留空）">';
      h += '<span class="md-url">' + (kind === 'audio' ? '音频　' : kind === 'video' ? '视频　' : '') + (/^https?:/i.test(m.url) ? '外部链接　' : '本地文件　') + esc(String(m.url).slice(0, 40)) + '</span>';
      h += '</span>';
      if (kind === 'audio') {
        h += '<select class="md-when" data-md-ch="' + i + '">';
        AUDIO_CHANNELS.forEach(function (c) {
          h += '<option value="' + c.id + '"' + ((m.channel || 'bgm') === c.id ? ' selected' : '') + '>' + c.label + '</option>';
        });
        h += '</select>';
        h += '<button class="rflag' + (m.loop ? ' on' : '') + '" data-md-loop="' + i + '" title="循环播放">循环</button>';
      }
      /* ============================================================
         **老卡里可能留着已经删掉的选项。**
         ------------------------------------------------------------
         这张卡的 E2 写着 `when: "always"` —— 那是早期版本的选项，
         后来发现做不到就删了（见文件头那段说明）。

         删掉之后这里出过一个**界面撒谎**的 bug：
           <select> 里没有能匹配 `always` 的 <option>，
           浏览器就默认选中第一个 —— 也就是「不自动出现」。
           作者看到「不自动出现」，以为不会插图，
           **可是导出时按「每次提到都出现」处理**（server.mjs 里写死的兜底）。

         现在：认不出来的值单独摆一个选项，把真实行为写清楚。
         **不悄悄改数据** —— 作者想清掉自己重选一个。
         ============================================================ */
      var 选值 = m.when || 'keyword';
      var 是旧值 = WHEN_MODES.every(function (w) { return w.id !== 选值; });
      h += '<select class="md-when" data-md-when="' + i + '">';
      if (是旧值) {
        h += '<option value="' + esc(选值) + '" selected>' +
          '（旧值 ' + esc(选值) + '）按「每次提到都出现」处理</option>';
      }
      WHEN_MODES.forEach(function (w) {
        h += '<option value="' + w.id + '"' + (选值 === w.id ? ' selected' : '') +
          ' title="' + esc(w.hint) + '">' + w.label + '</option>';
      });
      h += '</select>';
      h += '<button class="md-del" data-md-del="' + i + '" title="移除">×</button>';
      h += '</div>';
      /* **把当前模式的说明摆出来。** 三个选项的名字看着都懂，
         但"一条回复只插一处"和"每次提到都出现"到底差在哪，
         光看名字不敢确定。 */
      {
        /* **说明永远要显示** —— 认不出旧值时原来一个字都不显示，
           作者就完全不知道自己选的是什么。 */
        var 当 = WHEN_MODES.filter(function (w) { return w.id === 选值 })[0];
        if (当) {
          h += '<div class="md-whenhint">' + esc(当.hint) + '</div>';
        } else {
          h += '<div class="md-whenhint warn">这条选的是 <b>' + esc(选值) + '</b> —— ' +
            '这个选项已经不提供了。导出时按<b>「每次提到都出现」</b>处理。' +
            '上面随便重选一个就正常了。</div>';
        }
      }
    });
    h += '</div>';
  } else {
    h += '<div class="md-empty">这条设定还没有附件。</div>';
  }

  h += '<div class="md-add">';
  h += '<button class="md-btn" id="md-pick">＋ 选本地附件</button>';
  h += '<input type="file" id="md-file" accept="image/*,audio/*,video/mp4,video/webm" style="display:none">';
  h += '<span class="md-or">或者</span>';
  h += '<input class="md-url-in" id="md-url" placeholder="粘贴图片、音频或视频链接">';
  h += '<button class="md-btn" id="md-addurl">＋ 加上</button>';
  h += '</div>';
  h += '<div class="kw-tip">启用的本地附件随前端交付，外部链接需要联网。单个文件上限 20 MB。</div>';
  h += '</div>';
  return h;
}

/* ============================================================
   素材中心（P2）：按用途标签登记素材
   ------------------------------------------------------------
   和这一块底下的「每条设定的素材」是两件事，别混：
     每条设定的素材 = 提到这条词条时给它插图（作用在那条正文上）
     素材中心       = 按**逻辑名**绑定，页面按名字取文件：
                      立绘_角色_表情 / 背景_场景 / CG_键 /
                      BGM_名 / 环境音_名
   逻辑全在 prototype/素材登记.js（唯一真源，编译链读的是同一份），
   这里只管画与存。存进 vault/card.json 的「素材登记」字段
   （CARDINFO 一进页面就有，跟着「保存工程数据 / 清空」一起走）。
   ============================================================ */
var 素材筛 = '';        /* '' = 全部，否则是类别键 */
var 素材登记错 = '';    /* 上一次登记失败的原因（红条） */
var 素材登记正在载 = false, 素材登记等着 = [];

function 素材登记API() {
  return (typeof 素材登记 !== 'undefined' && 素材登记) ? 素材登记 : null;
}

/* 素材登记.js 是后加的脚本：不在 index.html 里也能用 —— 需要时自己拉一次。
   拉不到就照实说（面板上那句「还没载入」），不假装成功。 */
function 确保素材登记(继续) {
  if (素材登记API()) return 继续();
  if (素材登记正在载) { 素材登记等着.push(继续); return; }
  素材登记正在载 = true;
  素材登记等着.push(继续);
  try {
    var s = document.createElement('script');
    s.src = '素材登记.js' + (typeof 页面戳 === 'string' && 页面戳 ? ('?v=' + 页面戳) : '');
    s.onload = s.onerror = function () {
      素材登记正在载 = false;
      var 们 = 素材登记等着; 素材登记等着 = [];
      们.forEach(function (f) { try { f() } catch (e) {} });
    };
    (document.head || document.body || document.documentElement).appendChild(s);
  } catch (e) { 素材登记正在载 = false; 素材登记等着 = []; }
}

function 素材登记表_当前(api) {
  return api.规范登记(CARDINFO && CARDINFO.素材登记);
}

/* ============================================================
   AI Galgame 自动背景 · Kimi 真正可接的后台读写入口（不含 UI）
   ------------------------------------------------------------
   读取：STORE.读取自动背景({吸收现有:true})
     先走 STORE.loadCard / 媒体库读 / GET /api/storymap，再把现有背景记录
     推导成地点与节点绑定。没有作者配置时「启用」恒为 false，不会静默改老卡。
   保存：STORE.保存自动背景(配置)
     配置写入 CARDINFO.自动背景，走 STORE.saveCard(候选,{原文修订:true})；
     服务端确认后才回写内存。素材文件仍只认 vault/media/manifest.json。
   地点目录：STORE.读取地点预设目录()
     只读返回方案里的十四组地点模板和既有合法时段/天气/取景表，不碰工程。
   地点导入：STORE.导入地点预设(ids, {配置?: 当前配置})
     只追加作者明确选中的无图地点；同 ID、同名或同别名一律保留原地点。
     最终仍走 STORE.保存自动背景 → STORE.saveCard(原文修订)，不建素材库。
   播放器字段由编译链写进 assets/graph.json：自动背景 / 节点[].背景配置。
   ============================================================ */
var 自动背景正在载 = null;
function 自动背景配置API() {
  try { return (typeof 自动背景配置 !== 'undefined' && 自动背景配置) ? 自动背景配置 : null } catch (e) { return null }
}
function 确保自动背景配置() {
  if (自动背景配置API()) return Promise.resolve(自动背景配置API());
  if (自动背景正在载) return 自动背景正在载;
  自动背景正在载 = new Promise(function (好, 败) {
    try {
      var s = document.createElement('script');
      s.src = '自动背景配置.js' + (typeof 页面戳 === 'string' && 页面戳 ? ('?v=' + 页面戳) : '');
      s.onload = function () {
        var api = 自动背景配置API();
        if (api) 好(api); else 败(new Error('自动背景配置.js 已加载但没有挂出接口'));
      };
      s.onerror = function () { 败(new Error('自动背景配置.js 加载失败')) };
      (document.head || document.body || document.documentElement).appendChild(s);
    } catch (e) { 败(e) }
  }).then(function (api) { 自动背景正在载 = null; return api }, function (e) { 自动背景正在载 = null; throw e });
  return 自动背景正在载;
}

/* 地点预设的唯一数据源：逐字采用《AI Galgame制卡重点功能与自动背景方案》
   「地点素材目录」十四组。loc_tpl_* 只是地点 ID，不是媒体代号；模板不含图片。 */
var 地点预设组表 = [
  { id: 'campus_teaching', 名称: '校园教学区', 地点: ['校门', '林荫校道', '鞋柜与玄关', '普通教室', '走廊与楼梯', '办公室', '自习室', '图书馆', '阅览室', '理化实验室', '计算机教室', '美术教室', '音乐教室', '保健室', '食堂', '礼堂', '屋顶'] },
  { id: 'campus_clubs', 名称: '校园社团与运动', 地点: ['广播室', '录音或器材间', '活动部室', '排练室', '体育馆', '操场', '看台', '游泳池', '网球场', '弓道场', '更衣室', '校舍后巷', '文化祭摊位', '学园祭舞台'] },
  { id: 'home_daily', 名称: '住宅与日常', 地点: ['公寓外观', '门厅', '玄关', '客厅', '卧室', '书房', '厨房餐桌', '浴室', '阳台', '楼道', '庭院', '车库', '学生宿舍', '合租屋', '祖辈老宅', '院前街角'] },
  { id: 'town_street', 名称: '城镇街景', 地点: ['住宅街', '十字路口', '商店街', '步行街', '老街巷', '天桥', '河堤', '桥下', '车站前广场', '市中心广场', '夜市', '小镇主街', '海边小路', '地下通道'] },
  { id: 'commerce_food', 名称: '商业餐饮', 地点: ['商场中庭', '商场楼层', '百货店', '超市', '便利店', '书店', '唱片店', '花店', '服装店', '玩具店', '电子商城', '咖啡店', '甜品店', '餐厅', '面馆', '快餐店', '美食街', '自动售货机角'] },
  { id: 'transport', 名称: '交通与出行', 地点: ['公交站', '公交车厢', '地铁站厅', '地铁车厢', '铁路月台', '列车车厢', '郊区小站', '长途客运站', '机场候机厅', '渡轮码头', '船舱', '出租车内', '停车场', '自行车棚', '公路服务区'] },
  { id: 'park_nature', 名称: '公园与自然', 地点: ['城市公园', '儿童活动角', '长椅小径', '花园', '湖畔', '森林步道', '林间空地', '山路', '山顶观景台', '草原', '田埂', '河边', '海滩', '礁岸', '防波堤', '灯塔', '露营地'] },
  { id: 'entertainment_date', 名称: '娱乐与约会', 地点: ['游乐园入口', '旋转木马', '摩天轮下', '摩天轮轿厢', '过山车站台', '鬼屋入口', '动物园', '水族馆', '电影院', '电玩城', 'KTV', '保龄球馆', '滑冰场', '观景塔', '烟火会场'] },
  { id: 'public_services', 名称: '公共机构与生活服务', 地点: ['医院大厅', '门诊室', '病房', '药店', '社区中心', '邮局', '派出所', '消防站', '办事大厅', '体育中心', '公共图书馆', '社区活动室', '救助站', '宠物诊所'] },
  { id: 'culture_ceremony', 名称: '文化与仪式', 地点: ['博物馆', '展览馆', '画廊', '剧院前厅', '舞台侧幕', '剧场后台', '演播室', '摄影棚', '婚礼礼堂', '纪念园', '祭典参道', '神社或寺院', '庭园茶室', '礼拜堂'] },
  { id: 'work_industry', 名称: '工作与工业', 地点: ['写字楼大厅', '开放工位', '会议室', '设计工作室', '餐馆后厨', '实验室', '工厂大门', '生产车间', '控制室', '仓库', '装卸区', '维修车间', '港区', '船坞', '建筑工地', '发电站外景'] },
  { id: 'travel_away', 名称: '旅行与异地', 地点: ['酒店大堂', '旅馆客房', '温泉旅馆', '旅舍', '公路旅店', '古镇', '山村', '渔村', '牧场', '滑雪场', '度假海岛', '雪山小屋', '异国街区', '海岸观光列车'] },
  { id: 'mystery_rare', 名称: '悬疑与少见地点', 地点: ['废弃校舍', '封闭车站', '旧工厂', '停用医院', '地下仓库', '隧道', '避难所', '旧宅阁楼', '档案室', '天文台', '气象站', '山洞', '矿坑', '无人岛', '海上平台'] },
  { id: 'genre_extended', 名称: '题材扩展', 地点: ['古风集市', '客栈', '古风庭院', '宫殿', '山门', '遗迹', '幻想城镇', '城堡', '大殿', '魔法学院', '地下迷宫', '科幻都市', '飞船舱室', '空间站', '轨道月台'] }
];
var 地点预设版本 = 1;
var 地点预设来源 = '01-文档/AI Galgame制卡重点功能与自动背景方案.md#地点素材目录';
var 地点预设说明 = '地点规划模板，不附图片；导入只建立无图地点，背景仍须作者从现有媒体库另行选择或上传。';

function 地点预设文本键(x) {
  var s = String(x === null || x === undefined ? '' : x).trim();
  try { s = s.normalize('NFKC') } catch (e) {}
  return s.replace(/\s+/g, ' ').toLowerCase();
}
function 地点预设索引() {
  var 表 = [], 组 = [];
  地点预设组表.forEach(function (g, gi) {
    var 组项 = { id: g.id, 名称: g.名称, 顺序: gi + 1, 地点数: g.地点.length, 地点: [] };
    g.地点.forEach(function (名称, i) {
      var id = 'loc_tpl_' + g.id + '_' + ('0' + (i + 1)).slice(-2);
      var 项 = { id: id, 组ID: g.id, 组名称: g.名称, 组顺序: gi + 1, 顺序: i + 1,
        名称: 名称, 别名: [], 是预设: true, 有图: false, 默认素材: null };
      组项.地点.push(项);
      表.push(项);
    });
    组.push(组项);
  });
  return { 表: 表, 组: 组 };
}
function 地点预设错误(码, 话, 附) {
  var e = new Error(话);
  e.code = 码;
  if (附 && typeof 附 === 'object') Object.assign(e, 附);
  return e;
}

STORE.读取地点预设目录 = function () {
  return 确保自动背景配置().then(function (api) {
    var 影 = 地点预设索引();
    var 出 = { ok: true, 目录版本: 地点预设版本, 来源: 地点预设来源, 是模板: true,
      附带图片数: 0, 说明: 地点预设说明, 组数: 影.组.length, 总数: 影.表.length,
      组: 影.组, 地点: 影.表, 时段: api.时段表.slice(), 天气: api.天气表.slice(),
      取景: api.取景表.slice(), 回退: api.回退表.slice() };
    return JSON.parse(JSON.stringify(出));
  });
};


/* 公共作者素材库可以从任意卡型的模板编辑入口读取。选择后由具体用途保存。 */
STORE.读取作者素材分类 = async function () {
  var 回 = await fetch('/api/author-media-library', { cache: 'no-store' });
  var 数据 = await 回.json();
  if (!回.ok || !数据.ok) throw new Error((数据.错误 || []).join('；') || '无法读取作者素材分类');
  return 数据;
};

STORE.保存作者素材分类 = async function (请求, 视频文件) {
  if (!STORE.live || !STORE.project || !STORE.vault) throw new Error('请先打开作者工程');
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 元数据 = { ...请求, 工程, 仓 };
  var 头 = { 'content-type': 'application/json' };
  var 内容;
  if (视频文件 !== undefined) {
    if (请求.动作 !== '归档素材' || 请求.类别 !== '视频' || !/\.(mp4|webm)$/i.test(视频文件?.name || '') ||
        !视频文件.size || 视频文件.size > 96 * 1024 * 1024) throw new Error('请选择 96 MiB 以内的 MP4 或 WebM 视频');
    元数据.文件名 = 视频文件.name;
    头 = { 'content-type': 'application/octet-stream', 'x-eleckoi-media': encodeURIComponent(JSON.stringify(元数据)) };
    内容 = 视频文件;
  } else 内容 = JSON.stringify(元数据);
  var 回 = await fetch('/api/author-media-library', { method: 'POST', headers: 头, body: 内容 });
  var 数据 = await 回.json();
  if (!回.ok || !数据.ok) {
    var 错误 = new Error((数据.错误 || []).join('；') || '作者素材分类操作失败');
    错误.冲突 = 数据.冲突 === true;
    错误.revision = 数据.revision;
    throw 错误;
  }
  if (STORE.project !== 工程 || STORE.vault !== 仓) throw new Error('工程已切换，请回原工程查看本次结果');
  if (!数据.原片 && ['添加素材到本卡', '一键全部添加到本卡', '绑定人物素材包'].includes(请求.动作) && typeof 媒体库重新读 === 'function') await 媒体库重新读();
  return 数据;
};

/* 封面和模板装饰等现有文件入口接收选中素材的 File，读取本身没有工程写入。 */
STORE.取作者素材文件 = async function (素材) {
  var 地址 = new URL(素材.预览, location.origin);
  if (地址.origin !== location.origin ||
      !(地址.pathname.startsWith('/内置素材/') || 地址.pathname.startsWith('/%E5%86%85%E7%BD%AE%E7%B4%A0%E6%9D%90/') ||
        地址.pathname === '/api/author-media-library')) throw new Error('该素材没有可用的作者库文件');
  var 回 = await fetch(地址.href, { cache: 'no-store' });
  if (!回.ok) throw new Error('选中的作者素材文件不可用');
  var 数据 = await 回.blob();
  if (!/^(image|audio|video)\//.test(数据.type) || 数据.type === 'image/svg+xml') throw new Error('选中的素材格式不受支持');
  return new File([数据], String(素材.名称 || '素材') + '.' + String(素材.扩展 || '').replace(/[^a-z0-9]/gi, ''), { type: 数据.type });
};

STORE.读取内置素材 = async function () {
  var 响应 = await fetch('/api/author-media', { cache: 'no-store' });
  var 数据 = await 响应.json();
  if (!响应.ok || !数据.ok) throw new Error(数据.error || '内置素材目录读取失败');
  return 数据.素材;
};

STORE.保存作者素材 = async function (选项) {
  if (!STORE.live || !STORE.project || !STORE.vault) throw new Error('请先打开一个作者工程');
  var 工程 = STORE.project, 仓 = STORE.vault;
  function 同工程() { return STORE.live && STORE.project === 工程 && STORE.vault === 仓; }
  var { 内置ID, 文件, 类别, 名称, 角色, 表情, code, 整组背景 } = 选项 || {};
  var 请求 = { 工程, 仓, 内置ID, 类别, 名称, 角色, 表情, code };
  if (整组背景 === true) 请求.整组背景 = true;
  if (文件) {
    if (内置ID) throw new Error('请选择内置素材或上传文件');
    if (文件.size > 20 * 1024 * 1024) throw new Error('请选择 20 MB 以内的素材文件');
    请求.文件名 = 文件.name;
    请求.dataUrl = await new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var 数据 = String(reader.result);
        var 扩展 = String(文件.name || '').split('.').pop().toLowerCase();
        var MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
          gif: 'image/gif', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/m4a',
          aac: 'audio/aac', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm' };
        if (MIME[扩展]) {
          数据 = 数据.replace(/^data:[^;,]*/, 'data:' + MIME[扩展]);
        }
        resolve(数据);
      };
      reader.onerror = function () { reject(new Error('文件读取失败')); };
      reader.onabort = reader.onerror;
      reader.readAsDataURL(文件);
    });
  }
  if (!同工程()) throw new Error('工程已切换，请重新选择素材');
  var 响应 = await fetch('/api/author-media', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(请求)
  });
  var 数据 = await 响应.json();
  if (!响应.ok || !数据.ok) throw new Error((数据.错误 || []).join('；') || 数据.error || '素材保存失败');
  if (!同工程()) throw new Error('素材已保存在原工程，请切回原工程查看');
  if (typeof 媒体库重新读 === 'function') await 媒体库重新读();
  return 数据;
};

STORE.读取自动背景 = function (选项) {
  选项 = 选项 && typeof 选项 === 'object' ? 选项 : {};
  if (!STORE.live) return Promise.reject(new Error('尚未连接工作台工程，不能读取自动背景'));
  var 工程 = STORE.project, 仓 = STORE.vault;
  function 同工程() { return STORE.live && STORE.project === 工程 && STORE.vault === 仓 }
  return 确保自动背景配置().then(function (api) {
    return STORE.loadCard().then(function () {
      if (!同工程()) throw new Error('工程已切换，读取结果未采用');
      return typeof 媒体库读 === 'function' ? 媒体库读() : null;
    }).then(function (清单) {
      if (!同工程()) throw new Error('工程已切换，读取结果未采用');
      return fetch('/api/storymap', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null })
        .then(function (d) { return d && d.图 ? d.图 : null }, function () { return null })
        .then(function (故事图) { return { 媒体清单: 清单, 故事图: 故事图 } });
    }).then(function (读取结果) {
      if (!同工程()) throw new Error('工程已切换，读取结果未采用');
      var 素材api = (typeof 素材登记API === 'function') ? 素材登记API() : null;
      return api.读取工程({ 卡: CARDINFO, 媒体api: typeof 媒体库API === 'function' ? 媒体库API() : null,
        媒体清单: 读取结果.媒体清单, 故事图: 读取结果.故事图,
        素材api: 素材api, 素材登记: CARDINFO && CARDINFO.素材登记, 页面素材: 读取结果.故事图 && 读取结果.故事图.素材,
        卡型: 'galgame', 吸收现有: 选项.吸收现有 !== false });
    });
  });
};
STORE.预览自动背景 = async function (选项) {
  if (!STORE.live || !STORE.project || !STORE.vault) throw new Error('请先打开 Galgame 作者工程');
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 回 = await fetch('/api/auto-background-preview', {
    method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ ...选项, 工程, 仓 })
  });
  var 数据 = await 回.json();
  if (STORE.project !== 工程 || STORE.vault !== 仓) throw new Error('工程已切换，预览结果已丢弃');
  if (!回.ok || !数据.ok) throw new Error(数据.error || '自动背景预览失败');
  return 数据;
};

STORE.读取内置场景包列表 = async function () {
  var 回 = await fetch('/api/auto-background/builtin-packs', { cache: 'no-store' });
  var 数据 = await 回.json();
  if (!回.ok || !数据.ok) throw new Error(数据.error || '读取内置场景包目录失败');
  return 数据;
};

STORE.一键挂载内置场景包 = async function (选项) {
  if (!STORE.live || !STORE.project || !STORE.vault) throw new Error('请先打开作者工程');
  var 工程 = STORE.project, 仓 = STORE.vault;
  var 回 = await fetch('/api/auto-background/mount-builtin-pack', {
    method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ ...(选项 || {}), 工程, 仓 })
  });
  var 数据 = await 回.json();
  if (STORE.project !== 工程 || STORE.vault !== 仓) throw new Error('工程已切换，挂载结果未同步到当前视图');
  if (!回.ok || !数据.ok) throw new Error(数据.error || '一键挂载内置场景包失败');
  if (!数据.仅预览 && typeof STORE.loadCard === 'function') await STORE.loadCard();
  if (!数据.仅预览 && typeof 媒体库重新读 === 'function') await 媒体库重新读();
  return 数据;
};

STORE.保存自动背景 = function (配置) {
  if (!STORE.live) return Promise.reject(new Error('尚未连接工作台工程，不能保存自动背景'));
  var 工程 = STORE.project, 仓 = STORE.vault, 卡 = CARDINFO, 代 = 卡载入代;
  return 确保自动背景配置().then(function (api) {
    if (!STORE.live || STORE.project !== 工程 || STORE.vault !== 仓 || CARDINFO !== 卡 || 卡载入代 !== 代) {
      throw new Error('作者工程已切换，请重新打开场景设置。');
    }
    var 规范 = api.规范配置(配置), 校 = api.校验配置(规范);
    if (!校.ok) throw new Error('自动背景配置未保存：' + 校.错误.join('；'));
    var 候选 = JSON.parse(JSON.stringify(卡));
    候选[api.字段] = 规范;
    return STORE.saveCard(候选, { 原文修订: true }).then(function (回执) {
      if (STORE.live && STORE.project === 工程 && STORE.vault === 仓 && CARDINFO === 卡 && 卡载入代 === 代) 卡[api.字段] = 规范;
      return { ok: true, 配置: 规范, 回执: 回执 };
    });
  });
};

/* 作者明确多选后才导入；空选择、未知 ID 或全部已存在都不会写 card.json。
   第二参 {配置} 供官方 UI 传入刚读取/编辑的快照；省略时复用已确认的读取自动背景路径。 */
STORE.导入地点预设 = function (选择, 选项) {
  选项 = 选项 && typeof 选项 === 'object' ? 选项 : {};
  if (!Array.isArray(选择)) return Promise.reject(地点预设错误('LOCATION_PRESET_BAD_SELECTION', '地点预设选择必须是地点 ID 数组'));
  if (!STORE.live) return Promise.reject(new Error('尚未连接工作台工程，不能导入地点预设'));
  var 工程 = STORE.project, 仓 = STORE.vault;
  var ids = [], 重复选择 = [], 见过 = Object.create(null);
  for (var i = 0; i < 选择.length; i++) {
    var x = 选择[i], 值 = typeof x === 'string' ? x : (x && typeof x === 'object' ? x.id : null);
    if (typeof 值 !== 'string') return Promise.reject(地点预设错误('LOCATION_PRESET_BAD_SELECTION', '每个地点预设必须提供字符串 ID'));
    var id = 值.trim();
    if (!id) return Promise.reject(地点预设错误('LOCATION_PRESET_BAD_SELECTION', '地点预设 ID 不能为空'));
    if (见过[id]) { 重复选择.push(id); continue }
    见过[id] = true;
    ids.push(id);
  }
  var 影 = 地点预设索引(), 预设 = Object.create(null);
  影.表.forEach(function (p) { 预设[p.id] = p });
  var 未知 = ids.filter(function (id) { return !预设[id] });
  if (未知.length) return Promise.reject(地点预设错误('LOCATION_PRESET_UNKNOWN', '地点预设 ID 不存在：' + 未知.join('、'), { 未知: 未知 }));
  if (!ids.length) return Promise.resolve({ ok: true, 保存: false, 请求数: 0, 新增: [], 已存在: [], 重复选择: 重复选择,
    配置: null, 回执: null, 工程: 工程, 仓: 仓, 说明: 地点预设说明 });
  function 同工程() { return STORE.live && STORE.project === 工程 && STORE.vault === 仓 }
  return 确保自动背景配置().then(function (api) {
    var 有当前配置 = Object.prototype.hasOwnProperty.call(选项, '配置');
    var 读取 = 有当前配置 ? Promise.resolve({ ok: true, 配置: api.规范配置(选项.配置) })
      : STORE.读取自动背景({ 吸收现有: true });
    return 读取.then(function (读) {
      if (!同工程()) throw 地点预设错误('PROJECT_CHANGED', '工程已切换，地点预设未导入');
      if (!读 || 读.ok !== true) throw 地点预设错误('LOCATION_PRESET_READ_FAILED', '无法读取当前自动背景配置', { 问题: 读 && 读.问题 || [] });
      var cfg = api.规范配置(读.配置), id占用 = Object.create(null), 名占用 = Object.create(null);
      cfg.地点.forEach(function (p) {
        if (!id占用[p.id]) id占用[p.id] = p;
        var 键们 = [p.名称].concat(Array.isArray(p.别名) ? p.别名 : []);
        键们.forEach(function (名) {
          var 键 = 地点预设文本键(名);
          if (键 && !名占用[键]) 名占用[键] = p;
        });
      });
      var 新增 = [], 已存在 = [];
      ids.forEach(function (id) {
        var p = 预设[id], 同id = id占用[id], 同名 = 同id ? null : 名占用[地点预设文本键(p.名称)];
        if (同id || 同名) {
          var 原 = 同id || 同名;
          已存在.push({ 预设ID: p.id, 预设名称: p.名称, 组: p.组名称,
            现有ID: 原.id, 现有名称: 原.名称, 原因: 同id ? '地点 ID 已存在，保留原地点' : '同名或同别名地点已存在，保留作者地点' });
          return;
        }
        var 新 = { id: p.id, 名称: p.名称, 别名: [], 禁用: false, 自动: false, 锁定: null,
          默认时段: '', 默认素材: null, 回退: null, 取景: '默认', 规则: [] };
        cfg.地点.push(新);
        id占用[新.id] = 新;
        名占用[地点预设文本键(新.名称)] = 新;
        新增.push({ id: 新.id, 组ID: p.组ID, 组名称: p.组名称, 名称: 新.名称, 有图: false, 默认素材: null });
      });
      if (!新增.length) return { ok: true, 保存: false, 请求数: ids.length, 新增: 新增, 已存在: 已存在, 重复选择: 重复选择,
        配置: cfg, 回执: null, 工程: 工程, 仓: 仓, 说明: '没有新增地点；' + 地点预设说明 };
      var 校 = api.校验配置(cfg);
      if (!校.ok) throw new Error('自动背景配置未保存：' + 校.错误.join('；'));
      return STORE.保存自动背景(cfg).then(function (存) {
        return { ok: true, 保存: true, 请求数: ids.length, 新增数: 新增.length, 已存在数: 已存在.length,
          新增: 新增, 已存在: 已存在, 重复选择: 重复选择, 配置: 存.配置, 回执: 存.回执,
          工程: 工程, 仓: 仓, 说明: 地点预设说明 };
      });
    });
  });
};

/* 存：CARDINFO 是整份卡信息，saveCard 发的是整个对象 —— 不会把别的字段抹掉 */
function 素材登记存(登) {
  CARDINFO.素材登记 = 登;
  STORE.saveCard();
  if (typeof render === 'function') render();
}

function 素材登记入(用途, 文件, 说明) {
  var api = 素材登记API();
  if (!api) return false;
  var r = api.登记(素材登记表_当前(api), { 用途: 用途, 文件: 文件, 说明: 说明 });
  if (!r.ok) { 素材登记错 = r.error; if (typeof render === 'function') render(); return false; }
  素材登记错 = '';
  素材登记存(r.登记);
  /* 外链登记成功时把那句实话说了（不拷进 ZIP / 可能在别人的机器上加载不出来） */
  if (typeof api.校验外链 === 'function') {
    var 查 = api.校验外链(文件);
    if (查 && 查.ok && 查.提示 && typeof 说一句 === 'function') 说一句(查.提示);
  }
  return true;
}

/* ============================================================
   **登记完自动配变量（能配的先配掉，配不了的说清楚）。**
   ------------------------------------------------------------
   CG 的解锁变量 解锁_CG_<键> 是唯一能从「登记」这一步直接推出来的：
   类=CG → boolean / false / 初值关。建好了说一声；已经有了就不重复建。
   其它类别（立绘/背景/BGM/视频…）**不需要变量** —— 它们是编译进 manifest 的
   资源名，由节点/页面按名字取；要写「什么时候出现」是设定库/提示词那一步的事，
   那一步配不了的会给 AI 提示词（见 素材AI提示词()）。
   ============================================================ */
function 自动配变量(解) {
  var 出 = { 建了: [], 说明: '' };
  if (!解 || 解.类 !== 'CG') return 出;
  var 名 = '解锁_CG_' + 解.名;
  try {
    if (typeof VARS === 'undefined' || !VARS || !Array.isArray(VARS.variables)) return 出;
    var 有 = VARS.variables.filter(function (v) { return v && String(v.title) === 名 })[0];
    if (有) { 出.说明 = '解锁变量 ' + 名 + ' 已经有了（不会重复建）'; return 出 }
    if (typeof newVarItem !== 'function') { 出.说明 = '这个环境没有 newVarItem —— 解锁变量 ' + 名 + ' 要手动建'; return 出 }
    var v = newVarItem();
    v.title = 名;
    v.type = 'boolean';
    v.defaultValue = false;
    v.readMode = 'on_demand';
    v.description = 'CG 解锁：看过「' + 解.名 + '」这张 CG 就置真（由前端/事件置位）';
    v.order = VARS.variables.length;
    VARS.variables.push(v);
    if (typeof vSaveVars === 'function') vSaveVars();
    出.建了.push(名);
    出.说明 = '已自动建解锁变量 ' + 名 + '（boolean，初值 false）';
  } catch (e) { 出.说明 = '解锁变量没建成：' + ((e && e.message) || e) }
  return 出;
}

/* 配不了的那些 → 给一段能直接粘给 AI 的提示词（用户：「配置不了的，可以提示，并让 AI 执行」）。 */
function 素材AI提示词(解, 用途) {
  if (!解) return '';
  var 类 = 解.类;
  var 名 = 解.名 || 解.角色 || '';
  var 行 = [];
  行.push('【给 AI 的活：把这个素材接进卡里，不许改已有内容】');
  行.push('素材已经登记好了：' + (用途 || '') + '（' + 类 + '，' + 名 + '）。文件/链接在工程的素材登记表里，编译时自动进前端 manifest。');
  行.push('');
  行.push('请只做这两件事：');
  行.push('1）在需要用它的那条事件正文里，按《词条内部清单》的格式点名它（' + (类 === 'CG' ? 'CG 就写「CG_名」；解锁由 解锁_CG_' + 名 + ' 负责' : '写法照现有事件正文的格式') + '）。');
  行.push('2）如果它需要「什么时间/什么条件下出现」，写成确定的 EJS 或门槛句，不要写模糊描述。');
  行.push('');
  行.push('格式硬要求（普通卡与 galgame 同一套，galgame 只是更细）：');
  行.push(typeof 提示词片段 !== 'undefined' ? 提示词片段.事件三拍() : '· 事件：第一行写【时间：…】，按起因、经过、结果简明交代剧情。有变量后果时单独写。');
  行.push('· 人物：' + (typeof 人物词条规范 !== 'undefined' ? 人物词条规范.提示词片段('galgame') : '按人物词条统一格式写') + '；整条 ≥350 字。');
  行.push('· 概念（规矩/能力/文化）：写违反后果或代价；非 code 类 ≥150 字。');
  行.push('· 不许把 AI 的自我说明写进正文。');
  return 行.join(String.fromCharCode(10));
}

function 素材筛钮(键, 名, 数) {
  return '<button class="rchip' + (素材筛 === 键 ? ' on' : '') + '" data-reg-sieve="' + esc(键) + '">' +
    esc(名) + ' ' + 数 + '</button>';
}

/* 地点预设：点击入口后才读目录；名称一律走 textContent，不把目录当 HTML。 */
var 地点预设框忙 = false;
async function 打开地点预设() {
  if (地点预设框忙) return;
  地点预设框忙 = true;
  var 框 = document.createElement('dialog');
  框.className = 'studio-surface studio-surface--picker';
  框.setAttribute('aria-labelledby', 'location-preset-title');
  框.setAttribute('aria-describedby', 'location-preset-note');
  var 头 = document.createElement('header');
  头.className = 'studio-surface__head';
  var 题 = document.createElement('h2');
  题.id = 'location-preset-title';
  题.className = 'studio-surface__title';
  题.textContent = '地点预设';
  头.appendChild(题);
  var 主体 = document.createElement('div');
  主体.className = 'studio-surface__body';
  主体.setAttribute('aria-busy', 'true');
  var 提示 = document.createElement('p');
  提示.id = 'location-preset-note';
  提示.textContent = '地点模板不附图片，可在素材中心绑定自己的背景';
  var 搜索栏 = document.createElement('label');
  搜索栏.className = 'studio-field-label';
  搜索栏.textContent = '搜索地点';
  var 搜索 = document.createElement('input');
  搜索.className = 'studio-field';
  搜索.type = 'search';
  搜索.placeholder = '按地点名称或分组筛选';
  搜索.autocomplete = 'off';
  搜索.disabled = true;
  搜索栏.appendChild(搜索);
  var 空态 = document.createElement('p');
  空态.className = 'studio-location-empty';
  空态.hidden = true;
  空态.setAttribute('role', 'status');
  var 状态 = document.createElement('p');
  状态.className = 'studio-surface__status';
  状态.setAttribute('role', 'status');
  状态.setAttribute('aria-live', 'polite');
  状态.textContent = '正在读取地点预设…';
  var 清单 = document.createElement('div');
  清单.className = 'studio-location-list';
  var 操作 = document.createElement('div');
  操作.className = 'studio-surface__actions';
  var 选中数 = document.createElement('span');
  选中数.className = 'studio-location-selected';
  选中数.textContent = '已选 0 个地点';
  选中数.setAttribute('role', 'status');
  var 取消 = document.createElement('button');
  取消.type = 'button';
  取消.className = 'studio-control';
  取消.autofocus = true;
  取消.textContent = '取消';
  var 导入 = document.createElement('button');
  导入.type = 'button';
  导入.className = 'studio-control studio-control--primary';
  导入.textContent = '导入所选';
  导入.disabled = true;
  操作.append(选中数, 取消, 导入);
  主体.append(提示, 搜索栏, 空态, 清单);
  框.append(头, 主体, 状态, 操作);
  var 正在导入 = false, 已导入 = false, 原展开 = null;
  function 已选地点() {
    return Array.from(清单.querySelectorAll('input[type="checkbox"]:checked'));
  }
  function 更新选中() {
    var 数 = 已选地点().length;
    选中数.textContent = '已选 ' + 数 + ' 个地点';
    导入.disabled = !数 || 正在导入 || 已导入;
  }
  function 筛选地点() {
    var 关键词 = 搜索.value.trim().toLowerCase();
    var 分组们 = Array.from(清单.children);
    if (关键词 && !原展开) 原展开 = new Map(分组们.map(function (组) { return [组, 组.open] }));
    var 总数 = 0;
    分组们.forEach(function (组) {
      var 组命中 = 组.querySelector('summary').textContent.toLowerCase().includes(关键词);
      var 可见 = 0;
      组.querySelectorAll('label').forEach(function (行) {
        行.hidden = !组命中 && !行.textContent.toLowerCase().includes(关键词);
        if (!行.hidden) 可见++;
      });
      组.hidden = !可见;
      if (关键词) 组.open = 可见 > 0;
      else if (原展开) 组.open = 原展开.get(组) === true;
      总数 += 可见;
    });
    if (!关键词) 原展开 = null;
    空态.hidden = 总数 > 0;
    空态.textContent = 关键词 ? '没有符合搜索条件的地点。' : '没有可导入的地点。';
  }
  搜索.addEventListener('input', 筛选地点);
  清单.addEventListener('change', 更新选中);
  框.addEventListener('close', function () { 地点预设框忙 = false; 框.remove(); }, { once: true });
  框.addEventListener('cancel', function (ev) { if (正在导入) ev.preventDefault(); });
  取消.addEventListener('click', function () { if (!正在导入) 框.close('cancel'); });
  导入.addEventListener('click', async function () {
    if (正在导入 || 已导入) return;
    var ids = 已选地点().map(function (x) { return x.value; });
    if (!ids.length) { 状态.textContent = '请先勾选要导入的地点。'; return; }
    正在导入 = true;
    导入.disabled = 取消.disabled = true;
    搜索.disabled = true;
    主体.setAttribute('aria-busy', 'true');
    delete 状态.dataset.tone;
    清单.querySelectorAll('input').forEach(function (x) { x.disabled = true; });
    状态.textContent = '正在导入所选地点…';
    try {
      var 果 = await STORE.导入地点预设(ids);
      if (!框.isConnected) return;
      var 新增 = Array.isArray(果 && 果.新增) ? 果.新增.length : 0;
      var 已有 = Array.isArray(果 && 果.已存在) ? 果.已存在.length : 0;
      已导入 = true;
      状态.textContent = '导入完成：新增 ' + 新增 + ' 个，已存在 ' + 已有 + ' 个。' + (果 && 果.保存 === true ? '已保存。' : '未改动工程。');
      取消.textContent = '关闭';
    } catch (e) {
      if (!框.isConnected) return;
      状态.dataset.tone = 'error';
      状态.textContent = '导入失败：' + ((e && e.message) || e);
      搜索.disabled = false;
      清单.querySelectorAll('input').forEach(function (x) { x.disabled = false; });
    } finally {
      正在导入 = false;
      取消.disabled = false;
      主体.setAttribute('aria-busy', 'false');
      更新选中();
    }
  });
  document.body.appendChild(框);
  框.showModal();
  try {
    var 目录 = await STORE.读取地点预设目录();
    if (!框.isConnected) return;
    var 组 = 目录 && Array.isArray(目录.组) ? 目录.组 : [];
    组.forEach(function (g) {
      var 折 = document.createElement('details');
      var 组名 = document.createElement('summary');
      var 地点 = g && Array.isArray(g.地点) ? g.地点 : [];
      组名.textContent = String(g && g.名称 || '未命名分组') + '（' + 地点.length + '）';
      折.appendChild(组名);
      地点.forEach(function (p) {
        if (!p || typeof p.id !== 'string' || !p.id) return;
        var 行 = document.createElement('label');
        行.className = 'studio-choice';
        var 勾 = document.createElement('input');
        勾.type = 'checkbox';
        勾.value = p.id;
        var 名 = document.createElement('span');
        名.textContent = String(p.名称 || '');
        行.append(勾, 名);
        折.appendChild(行);
      });
      清单.appendChild(折);
    });
    状态.textContent = '共 ' + Number(目录 && 目录.总数 || 0) + ' 个地点，附带图片 ' + Number(目录 && 目录.附带图片数 || 0) + ' 张。';
    搜索.disabled = !清单.querySelector('input[type="checkbox"]');
    筛选地点();
  } catch (e) {
    if (框.isConnected) {
      状态.dataset.tone = 'error';
      状态.textContent = '读取失败：' + ((e && e.message) || e);
    }
  } finally {
    if (框.isConnected) 主体.setAttribute('aria-busy', 'false');
  }
}
document.addEventListener('click', function (ev) {
  if (ev.target.closest && ev.target.closest('#reg-location-presets')) 打开地点预设();
  if (ev.target.closest && ev.target.closest('#reg-scene-weather')) {
    Promise.resolve().then(function () {
      return window.打开场景与天气();
    }).catch(function (err) {
      alert('打开场景与天气失败：' + ((err && err.message) || err || '未知错误'));
    });
  }
});

function 素材中心面板() {
  var api = 素材登记API();
  var h = '<div class="mediapanel" id="reg-panel">';
  h += '<div class="md-head">素材中心 · 按用途绑定' +
    (typeof 问 === 'function' ? 问('给 galgame 用：按「用途名」登记，页面按名字取文件。用途写成 立绘_角色_表情 / 背景_场景 / CG_键 / BGM_名 / 环境音_名；一个用途只能有一份素材。它不属于某一条设定，是整张卡的。登记表存在工程里，导出前端 ZIP 时进 assets/。') : '') +
    '<em>立绘_角色_表情（表情省了＝平静）· 背景_场景 · CG_键 · BGM_名 · 环境音_名。一个用途只能有一份素材。</em></div>';
  if (!api) {
    h += '<div class="md-empty">素材登记.js 还没载入（它在 prototype/ 下）—— 面板要它来算用途与清单，稍等一下或刷新页面。</div>';
    h += '</div>';
    确保素材登记(function () { if (typeof render === 'function') render(); });
    return h;
  }
  h += '<div class="md-add" style="margin-bottom:10px"><button type="button" class="md-btn" id="reg-location-presets" title="地点模板不附图片，可在素材中心绑定自己的背景">地点预设</button><button type="button" class="md-btn" id="reg-scene-weather" title="更改地点及其默认背景">场景与天气</button></div>';
  var 登 = 素材登记表_当前(api);
  var 计 = api.计数(登);
  var 冲突 = api.同名冲突(登);
  var 非法 = api.非法条目(登);

  h += '<div class="rchips" style="margin-bottom:10px">';
  h += 素材筛钮('', '全部', 计.全部);
  for (var i = 0; i < api.类别表.length; i++) {
    var c = api.类别表[i];
    h += 素材筛钮(c.键, c.键, 计[c.键] || 0);
  }
  h += '</div>';

  var 列 = api.筛(登, 素材筛);
  if (列.length) {
    h += '<div class="md-list">';
    列.forEach(function (it) {
      var 解 = api.解析用途(it.用途);
      var 是图 = !!(解 && 解.图);
      var 是视频 = !!(解 && 解.视频);
      h += '<div class="md-row">';
      if (是图) h += '<span class="md-thumb"><img src="' + esc(mediaSrc(it.文件)) + '" alt="" loading="lazy"></span>';
      else h += '<span class="md-thumb md-audio">' + (是视频 ? '🎬' : '♪') + '</span>';
      h += '<span class="md-info">';
      h += '<b style="font-size:var(--fs-mid);color:var(--tx)">' + esc(it.用途) + '</b>';
      h += '<span class="md-url">' + esc((解 ? 解.类 + '　' : '') + (/^https?:/i.test(it.文件) ? '外部链接　' : '本地文件　') + it.文件) + '</span>';
      h += '</span>';
      h += '<button class="md-del" data-reg-rename="' + esc(it.用途) + '" title="改名：登记 / 变量 / 导图节点 / 词条里的引用会一起改">✎</button>';
      h += '<button class="md-del" data-reg-del="' + esc(it.用途) + '" title="注销这一条（只取消登记，不删文件）">×</button>';
      h += '</div>';
    });
    h += '</div>';
  } else {
    h += '<div class="md-empty">' + (素材筛 ? '这个类别还没登记素材。' : '还没登记任何素材 —— 下面选一张图或一段音频，起个用途名就登记上了。') + '</div>';
  }

  if (素材登记错) h += '<div class="rbad">' + esc(素材登记错) + '</div>';
  if (冲突.length) {
    h += '<div class="rbad">同名冲突 ' + 冲突.length + ' 条：' +
      esc(冲突.map(function (x) { return x.用途 + '（' + x.文件.length + ' 份）' }).join('；')) +
      ' —— 一个用途只能留一份，删掉多余的那条。</div>';
  }
  if (非法.length) {
    h += '<div class="rbad">写法不对 ' + 非法.length + ' 条：' +
      esc(非法.map(function (x) { return (x.用途 || '(空)') + '：' + x.为什么 }).join('；')) + '</div>';
  }

  h += '<div class="md-add">';
  h += '<button class="md-btn" id="reg-pick">＋ 选本地图片 / 音频 / 视频并登记</button>';
  h += '<input type="file" id="reg-file" accept="image/*,audio/*,video/*" style="display:none">';
  h += '</div>';
  /* 手填这一行：本地路径或 http(s) 链接都走这一条（链接会过 校验外链） */
  h += '<div class="md-add" style="margin-top:8px">';
  h += '<input class="md-url-in" id="reg-label" placeholder="用途名：立绘_阿棠_平静 / CG_雨夜 / 视频_开场">';
  h += '<input class="md-url-in" id="reg-path" placeholder="文件：media/xxx.png、media/op.mp4，或 https://…（网络图片 / CG / 视频）">';
  h += '<button class="md-btn" id="reg-add">＋ 登记</button>';
  h += '</div>';
  h += '<div class="kw-tip">本地图片会压到最长边 2560 再存进工程的 media 文件夹；音频 / 视频原样存。' +
    '填 <b>https://</b> 开头就是网络链接：不拷进 ZIP、靠玩家那边联网加载（可能被墙或防盗链），卡里要紧的东西建议上传本地那份。' +
    '表在 vault/card.json 里，跟着工程一起备份。</div>';
  h += '</div>';
  return h;
}

/* ============================================================
   **去素材中心（跨页跳转的唯一入口）。**
   ------------------------------------------------------------
   素材中心挂在「制卡页 → 词条编辑器 → 补充」那个默认折着的块里。
   小白不该知道它在哪 —— 所以别处（美化页入口、导图 CG 的「上传」）
   一律调这一个函数，不要各自写一套「跳过去」。

   能干三件事（都是自动化，作者不用自己找）：
     · 没选条目 → 自动选第一条（一条都没有就老实说去哪加）；
     · 切到制卡页 → 展开「补充」→ 滚到素材中心；
     · 传了 用途 → 顺手填进「用途名」输入框并聚焦（CG 上传那条路）。
   返回 true = 跳了；false = 卡里没条目，只提示了一下。
   ============================================================ */
function 去素材中心(选) {
  选 = 选 || {};
  var 列 = (typeof CARD !== 'undefined' && CARD && CARD.entries) ? CARD.entries : [];
  var 条 = null;
  if (选.条目) {
    for (var i = 0; i < 列.length; i++) if (列[i] && (列[i].short === 选.条目 || 列[i].title === 选.条目 || 列[i].id === 选.条目)) { 条 = 列[i]; break }
  }
  if (!条 && typeof STATE !== 'undefined' && STATE && STATE.selected) {
    for (var j = 0; j < 列.length; j++) if (列[j] && 列[j].short === STATE.selected) { 条 = 列[j]; break }
  }
  if (!条) 条 = 列[0] || null;
  if (!条) {
    if (typeof 说一句 === 'function') 说一句('这张卡还没有设定条目 —— 素材中心在词条编辑器的「补充」里：先到「制卡」页加一条，再回来。');
    return false;
  }
  /* 展开 + 滚到 + 预填（切页之后 DOM 才在，所以要等一拍） */
  var 就位 = function () {
    var 面板 = document.getElementById('reg-panel');
    if (!面板) {
      if (typeof 说一句 === 'function') 说一句('素材中心没显示出来 —— 找一下词条编辑器里「补充」那一折');
      return;
    }
    var 折 = 面板.closest ? 面板.closest('details') : null;
    if (折) 折.open = true;
    setTimeout(function () {
      var q = document.getElementById('reg-panel');
      if (!q) return;
      var 滚区 = document.querySelector('.col-editor');
      if (滚区 && 滚区.getBoundingClientRect) {
        var 差 = q.getBoundingClientRect().top - 滚区.getBoundingClientRect().top;
        滚区.scrollTop = 滚区.scrollTop + 差 - 24;
      } else if (q.scrollIntoView) q.scrollIntoView({ block: 'start' });
      var 框 = document.getElementById('reg-label');
      if (框 && 选.用途) {
        try {
          框.value = String(选.用途);
          if (框.focus) 框.focus();
          if (框.setSelectionRange) 框.setSelectionRange(0, 框.value.length);
        } catch (e) {}
      }
    }, 90);
  };
  var 走 = function () {
    try { if (typeof STATE !== 'undefined' && STATE) STATE.selected = 条.short } catch (e) {}
    try { location.hash = '#author/simple/' + 条.short } catch (e) {}
    if (typeof render === 'function') render();
    就位();
  };
  if (typeof 切页 === 'function' && (typeof STATE === 'undefined' || STATE.mode !== 'author')) {
    切页('author', 走);
    return true;
  }
  走();
  return true;
}
try { window.去素材中心 = 去素材中心 } catch (e) {}

document.addEventListener('click', function (ev) {
  var t = (typeof 命中按钮 === 'function') ? 命中按钮(ev.target) : ev.target;
  if (!t || !t.closest) return;

  /* 入口（制卡页词条头部 / 美化页 / 导图 CG 上传）统一走 去素材中心() */
  if (t.closest('#ch-assets')) {
    去素材中心();
    return;
  }

  var 筛 = t.closest('[data-reg-sieve]');
  if (筛) { 素材筛 = 筛.getAttribute('data-reg-sieve') || ''; 素材登记错 = ''; if (typeof render === 'function') render(); return; }

  /* 改名：一处改名，登记 / 变量 / 导图节点 / 词条引用一起改（用户点名要的「方框自己改」） */
  var 改名钮 = t.closest('[data-reg-rename]');
  if (改名钮) {
    var 旧名 = 改名钮.getAttribute('data-reg-rename') || '';
    var apiR = 素材登记API();
    if (!apiR || typeof apiR.改名级联 !== 'function') { 素材登记错 = '这批代码没有改名功能（素材登记.js 版本旧）—— 刷新页面再试'; render(); return; }
    var 执行 = function (新名) {
      新名 = String(新名 == null ? '' : 新名).trim();
      if (!新名 || 新名 === 旧名) return;
      var 登 = 素材登记表_当前(apiR);
      var 条目 = [];
      try { if (typeof CARD !== 'undefined' && CARD && CARD.entries) 条目 = CARD.entries.map(function (e) { return { 短名: e.short, 标题: e.title, 正文: e.body, 关键词: (e.cond && e.cond.keywords) || [], cond: JSON.parse(JSON.stringify(e.cond || {})) } }) } catch (e2) {}
      var 果 = apiR.改名级联({
        旧: 旧名, 新: 新名, 登记: 登,
        变量表: (typeof VARS !== 'undefined' && VARS) ? { variables: VARS.variables } : null,
        图: (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null,
        条目: 条目
      });
      if (!果 || !果.ok) { 素材登记错 = '改名没成：' + ((果 && 果.error) || '?'); render(); return }
      素材登记存(果.登记);
      try {
        if (果.变量表 && typeof VARS !== 'undefined' && VARS) { VARS.variables = 果.变量表.variables; if (typeof vSaveVars === 'function') vSaveVars() }
      } catch (e3) {}
      try {
        if (果.图 && typeof STORY !== 'undefined' && STORY) {
          STORY.图 = 果.图;
          if (typeof 存导图 === 'function') 存导图();
        }
      } catch (e4) {}
      try {
        if (Array.isArray(果.条目)) {
          果.条目.forEach(function (x) {
            if (!x || !x.短名 || typeof mutateEntry !== 'function') return;
            var 原 = 条目.filter(function (y) { return y.短名 === x.短名 })[0] || {};
            var patch = {};
            if (String(原.标题 || '') !== String(x.标题 || '')) patch.标题 = x.标题;
            if (String(原.正文 || '') !== String(x.正文 || '')) patch.body = x.正文;
            var 原词 = (原.关键词 || []).join('|'), 新词 = (Array.isArray(x.关键词) ? x.关键词 : []).join('|');
            if (原词 !== 新词) patch.cond = Object.assign({}, x.cond || {}, { keywords: Array.isArray(x.关键词) ? x.关键词 : [] });
            if (Object.keys(patch).length) mutateEntry(x.短名, patch, { quiet: true });
          });
        }
      } catch (e5) {}
      if (typeof 说一句 === 'function') 说一句('改名完成：' + 旧名 + ' → ' + 新名 + '（一起改了 ' + 果.改了.length + ' 处）');
      render();
    };
    if (typeof 弹输入 === 'function') {
      弹输入({ 标题: '给素材改名', 说明: '登记 / 变量 / 导图节点 / 词条引用会一起改。写法：' + (apiR.写法提示 || ''), 值: 旧名, 确定: '改名' }).then(执行);
    } else {
      try { 执行((typeof window !== 'undefined' && window.prompt) ? window.prompt('新名字（用途写法）：', 旧名) : null) } catch (e6) {}
    }
    return;
  }

  var 删 = t.closest('[data-reg-del]');
  if (删) {
    var api = 素材登记API();
    if (!api) return;
    var 标签 = 删.getAttribute('data-reg-del') || '';
    if (typeof window.confirm === 'function' && !window.confirm('注销「' + 标签 + '」？\n（只取消登记，文件还在工程的 media 里）')) return;
    var r = api.注销(素材登记表_当前(api), 标签);
    素材登记错 = r.ok ? '' : r.error;
    if (r.ok) 素材登记存(r.登记); else if (typeof render === 'function') render();
    return;
  }

  if (t.closest('#reg-pick')) { var f = document.getElementById('reg-file'); if (f) f.click(); return; }

  if (t.closest('#reg-add')) {
    var 名 = document.getElementById('reg-label');
    var 路 = document.getElementById('reg-path');
    var 用途 = 名 ? String(名.value || '').trim() : '';
    var 文件 = 路 ? String(路.value || '').trim() : '';
    if (!用途) { 素材登记错 = '先写用途名：' + ((素材登记API() || {}).写法提示 || '立绘_角色_表情 / 背景_场景 / CG_键 / BGM_名 / 环境音_名'); if (typeof render === 'function') render(); return; }
    if (!文件) { 素材登记错 = '还没有文件路径 —— 先用上面的按钮选一个本地文件，或者把 media/... 路径粘进来'; if (typeof render === 'function') render(); return; }
    素材登记入(用途, 文件, '');
    return;
  }
});

/* 登记的文件不在了（或路径写错）→ 缩略图会 onerror。用捕获阶段接住，
   把那格写成「缺图」—— 比一个裂图标清楚（《界面与素材改造方案》§三-6）。 */
document.addEventListener('error', function (ev) {
  var t = ev.target;
  if (!t || String(t.tagName).toUpperCase() !== 'IMG') return;
  if (!t.closest || !t.closest('#reg-panel')) return;
  t.style.display = 'none';
  var 盒 = t.parentNode;
  if (盒 && 盒.getAttribute && 盒.getAttribute('data-bad') !== '1') {
    盒.setAttribute('data-bad', '1');
    盒.innerHTML = '<span style="font-size:var(--fs-xs);color:var(--bad-tx);display:grid;place-items:center;height:100%">缺图</span>';
  }
}, true);

document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || t.id !== 'reg-file') return;
  var file = t.files && t.files[0];
  t.value = '';
  if (!file) return;
  var api = 素材登记API();
  if (!api) { 素材登记错 = '素材登记.js 还没载入，稍等一下再选'; if (typeof render === 'function') render(); return; }
  var 音频 = 是音频文件(file);
  var 视频 = 是视频文件(file);
  STORE.uploadMedia(file, String(file.name || '素材').replace(/\.[a-z0-9]+$/i, '')).then(function (d) {
    var 猜 = api.猜用途(String(file.name || ''), 音频, 视频);
    if (typeof 弹输入 !== 'function') { 素材登记入(猜, d.path, ''); return null; }
    return 弹输入({
      标题: '这件素材叫什么用途？',
      说明: '写成 ' + api.写法提示 + '。同名只能有一份 —— 已经有的话会报冲突，换个名字，或者先把旧的那条注销掉。',
      值: 猜, 占位: '立绘_阿棠_平静', 确定: '登记',
    }).then(function (标签) {
      if (标签 === null || 标签 === undefined) return null;
      var 路 = document.getElementById('reg-path');
      if (路) 路.value = d.path;
      素材登记入(String(标签).trim(), d.path, '');
      return null;
    });
  }).catch(function (err) {
    素材登记错 = '上传没成：' + ((err && err.message) || err);
    if (typeof render === 'function') render();
  });
});


/* ---------------- 事件 ---------------- */
function addMedia(item) {
  var e = byShort(STATE.selected);
  if (!e) return;
  var list = (e.media || []).slice();
  list.push(item);
  mutate({ media: list });
}

/* mediaMsg 删了 —— 没人调用。 */

document.addEventListener('click', function (ev) {
  var t = 命中按钮(ev.target);

  var aiSave = t.closest ? t.closest('#ch-ai-save') : null;
  if (aiSave) {
    var aiMsg = document.getElementById('ch-ai-save-msg');
    var ai提示 = function (s) { if (aiMsg) aiMsg.textContent = s; };
    if (aiSave.disabled) return;
    var aiMinBox = document.getElementById('ch-reply-min');
    var aiMaxBox = document.getElementById('ch-reply-max');
    var aiProxyBox = document.getElementById('ch-player-proxy');
    if (!aiMinBox || !aiMaxBox || !aiProxyBox) { ai提示('回复设置控件尚未就绪。'); return; }
    var aiMin = String(aiMinBox.value || '').trim();
    var aiMax = String(aiMaxBox.value || '').trim();
    if ((aiMin && !/^[1-9]\d*$/.test(aiMin)) || (aiMax && !/^[1-9]\d*$/.test(aiMax))) {
      ai提示('字数边界要填正整数，也可以留空。');
      return;
    }
    if (aiMin && aiMax && Number(aiMin) > Number(aiMax)) {
      ai提示('最少字数不能大于最多字数。');
      return;
    }
    if (!STORE.live) { ai提示('尚未连接工作台工程，不能保存回复设置。'); return; }
    var ai范围 = null;
    if (aiMin || aiMax) {
      ai范围 = {};
      if (aiMin) ai范围.最少 = Number(aiMin);
      if (aiMax) ai范围.最多 = Number(aiMax);
    }
    var ai代言 = aiProxyBox.value || '禁止代言';
    var 工程 = STORE.project, 仓 = STORE.vault, 卡 = CARDINFO, 代 = 卡载入代;
    var 候选;
    try { 候选 = JSON.parse(JSON.stringify(卡)); }
    catch (e) { ai提示('保存失败：' + ((e && e.message) || e)); return; }
    候选.回复字数范围 = ai范围;
    候选.玩家代言档位 = ai代言;
    aiSave.disabled = true;
    ai提示('正在保存回复设置…');
    STORE.saveCard(候选, { 原文修订: true }).then(function () {
      if (STORE.live && STORE.project === 工程 && STORE.vault === 仓 && CARDINFO === 卡 && 卡载入代 === 代) {
        卡.回复字数范围 = ai范围;
        卡.玩家代言档位 = ai代言;
      }
      if (aiSave.isConnected) { aiSave.disabled = false; ai提示('回复设置已保存。'); }
    }, function (err) {
      if (aiSave.isConnected) {
        aiSave.disabled = false;
        ai提示('保存失败：' + ((err && err.message) || err || '未知错误'));
      }
    });
    return;
  }

  var pick = t.closest ? t.closest('#md-pick') : null;
  if (pick) { var f = document.getElementById('md-file'); if (f) f.click(); return; }

  var chImg = t.closest ? t.closest('#ch-img-pick, #cv-pick') : null;
  if (chImg) {
    /* T25 4.5/5.5：卡封面 / 左栏主图与事件视频共用同一套素材选取器。
       选工程图片或导入新图（裁剪链不变）；解绑只清封面 / 头像字段，不删素材。 */
    if (typeof 素材选择器 !== 'undefined' && 素材选择器 && typeof 素材选择器.打开 === 'function') {
      var 现封 = String(CARDINFO.portrait || '');
      素材选择器.打开({
        标题: '卡封面 / 主图 · 选择图片',
        槽: '图片',
        当前: 现封 ? { 渠道: '工程文件', 文件: 现封 } : null,
        有当前: !!现封,
        on选: function (sel) {
          var p = String((sel && sel.文件) || '');
          if (!p) return;
          CARDINFO.portrait = p;
          CARDINFO.avatarCircle = String((sel && sel.头像) || p);
          STORE.saveCard();
          render();
        },
        on解绑: function () {
          CARDINFO.portrait = '';
          CARDINFO.avatarCircle = '';
          STORE.saveCard();
          render();
        }
      });
      return;
    }
    var cf = document.getElementById('ch-file'); if (cf) cf.click(); return;
  }

  var addUrl = t.closest ? t.closest('#md-addurl') : null;
  if (addUrl) {
    var inp = document.getElementById('md-url');
    var v = inp ? String(inp.value || '').trim() : '';
    if (!v) return;
    if (!/^(https?:|data:)/i.test(v)) { if (inp) { inp.value = ''; inp.placeholder = '要 http(s) 开头的链接'; } return; }
    addMedia({ url: v, caption: '', when: 'keyword', kind: mediaKind(v), channel: 'bgm', loop: false });
    return;
  }

  var del = t.closest ? t.closest('[data-md-del]') : null;
  if (del) {
    var e2 = byShort(STATE.selected);
    if (!e2) return;
    var ls = (e2.media || []).slice();
    ls.splice(parseInt(del.getAttribute('data-md-del'), 10), 1);
    mutate({ media: ls });
    return;
  }
});

document.addEventListener('change', function (ev) {
  var t = 命中按钮(ev.target);

  var lp = t.closest ? t.closest('[data-md-loop]') : null;
  if (lp) {
    var e6 = byShort(STATE.selected);
    if (!e6) return;
    var l6 = (e6.media || []).slice();
    var i6 = parseInt(lp.getAttribute('data-md-loop'), 10);
    if (l6[i6]) { l6[i6] = Object.assign({}, l6[i6], { loop: !l6[i6].loop }); mutate({ media: l6 }); }
    return;
  }
  if (t.id === 'md-file') {
    var file = t.files && t.files[0];
    t.value = '';
    if (!file) return;
    var e = byShort(STATE.selected);
    STORE.uploadMedia(file, e ? e.short : 'img').then(function (d) {
      addMedia({ url: d.path, caption: '', when: 'keyword', kind: mediaKind(d.path), channel: 'bgm', loop: false });
    }).catch(function (err) { window.alert('图片没存上：' + err.message); });
    return;
  }

  if (t.id === 'ch-import-file') {
    var pf2 = t.files && t.files[0];
    t.value = '';
    if (pf2) tavernImportFile(pf2);
    return;
  }

  if (t.id === 'ch-file') {
    var pf = t.files && t.files[0];
    t.value = '';
    if (!pf) return;
    /* ============================================================
       先让作者摆好，再上传
       ------------------------------------------------------------
       用户：「换了后几乎没啥变化，可能是图片显示的区域有问题 ⋯⋯
              要在我选择图片后弹出一个对话框，给制卡者一个图片调整的范围。」

       **根因就是这个。** 显示位只有 54×54，`object-fit: cover` 把整张图
       裁成中心那一小块 —— 换一张构图不同但中心相似的图，看着就没变。
       现在作者自己决定哪一块进画面。
       ============================================================ */
    /* ============================================================
       选图之后：**按 ElecKoi 的两档各裁一次**
       ------------------------------------------------------------
       用户：「换了后几乎没啥变化，可能是图片显示的区域有问题 ⋯⋯
              要在我选择图片后弹出一个对话框，给制卡者一个图片调整的范围。」
       后来又补：「做卡本身肯定要有能裁剪的功能。可以和 ele 保持一致。
                  统一修改，这样好统一管理。」

       **两件事一起解决了：**
        ① 显示位原来只有 54×54 且 object-fit:cover，把图裁成中心一小块
           —— 换张构图不同的图看着就没变。现在作者自己决定哪块进画面。
        ② 比例和 ElecKoi 的两档**完全对齐**（矩形 3:4 / 圆形方形 1:1），
           它拿到之后不用再居中裁一次 —— 你摆的构图就是玩家看到的。

       存成两个文件：portrait 那张给封面立绘，shared 那张给圆形+方形。
       （ElecKoi 也是这么分的：它那边「矩形头像」和「圆形与方形」
         各有一次裁剪，圆形和方形共用同一张。）
       ============================================================ */
    openCropFlow(pf).then(function (r) {
      if (!r) return null;
      return Promise.all([
        STORE.uploadDataUrl(r.portrait, 'cover'),
        STORE.uploadDataUrl(r.shared, 'avatar')
      ]).then(function (ds) { return { cover: ds[0], avatar: ds[1] }; });
    }).then(function (d) {
      if (!d) return;
      CARDINFO.portrait = d.cover.path;
      /* **多存一个圆形/方形的。** 老卡只有 portrait 一个字段，
         读不到 avatar 时会退回用 portrait —— 所以不用担心兼容。 */
      CARDINFO.avatarCircle = d.avatar.path;
      STORE.saveCard();
      render();
    }).catch(function (err) { window.alert('主图没存上：' + err.message); });
    return;
  }

  var ch = t.getAttribute && t.getAttribute('data-md-ch');
  if (t.hasAttribute && t.hasAttribute('data-md-ch')) {
    var e5 = byShort(STATE.selected);
    if (!e5) return;
    var l5 = (e5.media || []).slice();
    var i5 = parseInt(ch, 10);
    if (l5[i5]) { l5[i5] = Object.assign({}, l5[i5], { channel: t.value }); mutate({ media: l5 }); }
    return;
  }

  var w = t.getAttribute && t.getAttribute('data-md-when');
  if (w !== null && w !== undefined && t.hasAttribute && t.hasAttribute('data-md-when')) {
    var e3 = byShort(STATE.selected);
    if (!e3) return;
    var l3 = (e3.media || []).slice();
    var i3 = parseInt(w, 10);
    if (l3[i3]) { l3[i3] = Object.assign({}, l3[i3], { when: t.value }); mutate({ media: l3 }); }
    return;
  }

  var c = t.getAttribute && t.getAttribute('data-md-cap');
  if (c !== null && c !== undefined && t.hasAttribute && t.hasAttribute('data-md-cap')) {
    var e4 = byShort(STATE.selected);
    if (!e4) return;
    var l4 = (e4.media || []).slice();
    var i4 = parseInt(c, 10);
    if (l4[i4]) { l4[i4] = Object.assign({}, l4[i4], { caption: t.value }); mutate({ media: l4 }); }
    return;
  }

  /* 状态 / 变量的下拉 */
  if (typeof VARS !== 'undefined') {
    var vsel = ['data-vo-parent','data-vv-obj','data-vv-type','data-vw-short','data-vw-op','data-vg-short'].filter(function (a) {
      return t.hasAttribute && t.hasAttribute(a);
    })[0];
    if (vsel) {
      var sraw = t.getAttribute(vsel);
      if (vsel === 'data-vo-parent') {
        var po = VARS.objects[parseInt(sraw, 10)];
        if (po) { po.parentId = t.value; vSaveVars(); render(); }
      } else {
        var q = String(sraw).split(':');
        var it2 = VARS.variables[parseInt(q[0], 10)];
        var k3 = parseInt(q[1], 10);
        if (it2) {
          if (vsel === 'data-vv-obj') it2.objectId = t.value;
          else if (vsel === 'data-vv-type') {
            /* **有固定选项的变量不许直接换类型。**
               作者给变量限定了固定选项，是这张卡真在用的合法值集合；
               换类型会让那批选项失去意义，而这里静默转换或删掉它们
               都等于替作者做决定。先拦住，让作者去固定选项那边取消
               限定并保存，再回来换类型。 */
            if (it2.固定选项 !== undefined && t.value !== it2.type) {
              t.value = it2.type;
              if (typeof t.setCustomValidity === 'function') {
                t.setCustomValidity('请先在固定选项中取消限定并保存，再修改变量类型');
              }
              if (typeof t.reportValidity === 'function') t.reportValidity();
              return;
            }
            if (typeof t.setCustomValidity === 'function') t.setCustomValidity('');
            it2.type = t.value;
            /* **换了类型得把初始量也修过来。** 不修的话，一个
               「数字 40」被改成「是/否」之后值还是 40 —— 界面上
               看着没事，导出的却是坏的。 */
            if (typeof 修初值 === 'function') 修初值(it2);
          }
          else if (vsel === 'data-vw-short' && it2.writers[k3]) it2.writers[k3].short = t.value;
          else if (vsel === 'data-vw-op' && it2.writers[k3]) it2.writers[k3].op = t.value;
          else if (vsel === 'data-vg-short' && it2.gates[k3]) it2.gates[k3].short = t.value;
          vSaveVars(); render();
        }
      }
      return;
    }
  }

  if (t.id === 'f-pos') {
    var pe = byShort(STATE.selected);
    if (pe) mutate({ inject: { position: t.value } });
    return;
  }

  if (t.id === 'ch-name') {
    CARDINFO.name = t.value;
    同步卡名();
    STORE.saveCard();
  } else if (t.id === 'ch-note') {
    CARDINFO.note = t.value;
    STORE.saveCard().catch(function (e) { 说一句('作品简介未保存：' + e.message); });
  }
});


/* ============================================================
   **读一份工作数据（zip）。**
   ------------------------------------------------------------
   用户：「是否也应该在制卡界面搞一个导出导入还没做完的卡的数据按钮」

   两条路，都问清楚再走：

     新建  把包里那份放成**另一个工程**，现在这个一动不动。 ← 默认，最安全
     覆盖  换掉现在这个工程。**动手前自动整个备份。**

   为什么不直接写死一个：这两种需求是真的都存在 ——
   换机器要用「新建」，搞坏了要还原就得「覆盖」。
   让作者自己挑，但把后果说明白。
   ============================================================ */
function 发送工作台ZIP(file, 参数) {
  var query = new URLSearchParams(参数);
  return fetch('/api/bundle?' + query.toString(), {
    method: 'POST', headers: { 'content-type': 'application/zip' }, body: file
  }).then(function (r) { return r.json(); });
}

function 识别导入ZIP(file) {
  发送工作台ZIP(file, { 方式: '识别' }).then(function (d) {
    if (!d.ok) { window.alert('读不了这个 ZIP：' + d.error); return; }
    if (d.kind === 'character') {
      // 原生角色资源包仍走原角色卡导入口。可编辑工程从头到尾直接发送 File。
      if (file.size > 119 * 1024 * 1024) { window.alert('文件超过工作台角色卡上传上限 119 MiB。'); return; }
      var fr = new FileReader();
      fr.onload = function () { 试本工具({ zip: String(fr.result).replace(/^data:[^,]+,/, '') }); };
      fr.onerror = function () { window.alert('无法读取角色卡 ZIP。'); };
      fr.readAsDataURL(file);
      return;
    }
    if (d.kind !== 'workdata') { window.alert('未识别这个 ZIP 的内容。'); return; }
    var s = d.统计 || {};
    var lines = ['可编辑工程包', '来源工程：' + (d.工程 || file.name), '卡名：' + (d.卡名 || '未命名'),
      '设定 ' + s.条目 + ' 条，变量 ' + s.变量 + ' 个，开场 ' + s.开场白 + ' 段，正则 ' + s.正则 + ' 条',
      '共 ' + s.文件 + ' 个文件', '当前工程：' + (d.当前卡名 || d.当前工程)];
    selectImportTarget(lines, function (target) {
      if (target === '覆盖当前工程') {
        if (!window.confirm('要用这份工程包覆盖当前工程「' + d.当前工程 + '」吗？\n当前有 ' + d.当前设定 + ' 条设定。覆盖前会备份当前工程。')) return;
        送包(file, '覆盖', '', d.当前工程);
      } else {
        送包(file, '新建', d.卡名 || file.name.replace(/\.[^.]+$/, ''));
      }
    }, true);
  }).catch(function (e) { window.alert('读不了这个 ZIP：' + e.message); });
}

function 送包(file, 方式, 名字, 当前工程) {
  var 参数 = { 方式: 方式, 名字: 名字 };
  if (方式 === '覆盖' && 当前工程 !== undefined) 参数.当前工程 = 当前工程;
  发送工作台ZIP(file, 参数).then(function (d) {
    if (!d.ok) { window.alert('读失败：' + d.error); return; }
    var T = [];
    T.push(d.方式 === '覆盖' ? '换好了。' : '放进去了。');
    T.push('');
    if (d.方式 === '覆盖') {
      T.push('原来那份整个备份在：');
      T.push('　' + d.备份);
      T.push('');
      T.push('不对的话：把那个目录里的东西拷回原来的位置就行。');
      T.push('');
      T.push('页面会重新读一次。');
      window.alert(T.join('\n'));
      try { location.reload(); } catch (e) { render(); }
    } else {
      打开导入的工程(d.工程);
    }
  }).catch(function (e) { window.alert('写不进去：' + e.message); });
}

/* ---------------- 导入酒馆卡 ----------------
   先预演（不写），让作者看清楚要进来什么，确认了再真写。 */
/* ============================================================
   **导入一张卡。两种都认。**
   ------------------------------------------------------------
   用户报的：「怎么在用导入卡的时候，导不进去。」

   查出来两件事：
    ① **PNG 是按文本读的**（readAsText）—— 酒馆卡最常发 PNG，
       二进制读成乱码，服务端回「这不是 PNG 图片」。已修。
    ② 这个按钮**只认酒馆卡**。拿本工具导出的卡来导，
       报的是「找不到 data 字段」—— 看着就像坏了。

   现在：**文件一丢进来，工具自己认是什么卡。**
   不该让人先搞清楚自己的卡是哪一家的格式。

   认法：先按酒馆卡试；不像的话，再按本工具的卡试。
   （都是本地服务，多问一句不要钱。）
   ============================================================ */
async function tavernImportFile(file) {
  if (!file) return;
  var header;
  try { header = new Uint8Array(await file.slice(0, 8).arrayBuffer()); }
  catch (e) { window.alert('无法读取文件：' + e.message); return; }
  var isPng = [137,80,78,71,13,10,26,10].every(function (v, i) { return header[i] === v; });
  var isZip = header[0] === 80 && header[1] === 75 &&
    ((header[2] === 3 && header[3] === 4) || (header[2] === 5 && header[3] === 6));
  if (isZip) { 识别导入ZIP(file); return; }
  var limit = 119;
  if (file.size > limit * 1024 * 1024) {
    window.alert('文件超过工作台上传上限 ' + limit + ' MiB。'); return;
  }
  var fr = new FileReader();
  fr.onload = function () {
    var raw = String(fr.result);
    /* PNG 给的是 data:image/png;base64,XXX —— 剥掉前缀，服务端要裸 base64 */
    var png = raw.replace(/^data:[^,]+,/, '');
    if (isPng) {
      /* ============================================================
         **PNG 先问「是不是我们自己导出的卡」。**
         ------------------------------------------------------------
         实测（《道渊》v5.4.2.png 22.83 MB）：它里面**两个块都有** ——
         `chara`（6.59 MB，酒馆格式）和 `eleckoi-card`（15.63 MB，我们的格式）。

         原来这里先试酒馆，于是这种卡会**按酒馆卡导进来**：
           353 条设定全落成「概念 / 世界观规则」，
           板块和子板（entity/person_main 那些）、变量、条件、正则全丢，
           界面上还只报一句「353 条待归类」。
         卡本身是好的 —— 是我们挑错了入口。

         现在先试自己的；不是我们的卡再退回酒馆那条路。
         （退回去那次很便宜：`/api/import` 认不出会立刻报错，不做任何事。）
         ============================================================ */
      试本工具({ png: png }, function () { 试酒馆({ png: png }) });
      return;
    }
    var obj = null;
    try { obj = JSON.parse(raw); }
    catch (e) {
      /* **不是 JSON 就别急着报错** —— 世界书也可能是 YAML 或 .txt。
         原样丢给服务端，那边两种都试；真不行它会说清楚。 */
      试酒馆({ text: raw }, function () {
        window.alert('这个文件读不了。\n\n读不出来：既不是 JSON / YAML，也不是 PNG。\n' +
          '（酒馆世界书一般是 .json；也可能是别的东西改了后缀。）');
      });
      return;
    }
    /* 明显是本工具的卡就别绕那一圈了。
       **中文键也要认**（2026-10-23）：本工具导出的是 `格式: 'eleckoi.character-card'`，
       而这里原来只认 `format` —— 于是每次拖自己的卡都要先往酒馆那条路撞一次墙
       （服务端解码报错、再退回来），界面上还会闪一下错。
       两个键都认，一步到位。 */
    if (obj && (obj.format === 'eleckoi.character-card' || obj['格式'] === 'eleckoi.character-card')) {
      试本工具({ card: obj }); return;
    }
    试酒馆({ json: obj }, function () { 试本工具({ card: obj }) });
  };
  /* **PNG 必须按 dataURL 读。** 按文本读出来的是乱码（PNG\r\n\u001a\n…），
     上面那句 replace 也剥不掉前缀 —— 因为读成文本之后根本没有前缀。 */
  if (isPng) fr.readAsDataURL(file);
  else fr.readAsText(file);
}

/* ---------- 酒馆卡那条路 ---------- */
function 试酒馆(payload, 不像的话) {
  fetch('/api/tavern', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d.ok) { 不像的话(); return; }
      var 是世界书 = d.kind === 'worldbook';
      var lines = [是世界书 ? '这是一份世界书（设定库）。' : '这是一张酒馆角色卡。', '',
        '『' + d.name + '』', '',
        /* 世界书没有开场白那一栏 —— 别显示一个永远为 0 的行 */
        (是世界书 ? '' : '开场白 ' + d.openings + ' 条'),
        '设定 ' + d.entries + ' 条',
        (d.rules ? '正则 ' + d.rules + ' 条' : ''), ''].filter(Boolean);
      d.preview.forEach(function (p) {
        lines.push('　' + p.title + '　[' + p.flags.join(' ') + ']' +
          (p.aliases ? '　别名 ' + p.aliases + ' 个' : '') +
          (p.cond !== 'none' ? '　附加条件 ' + p.cond : '') + '　' + p.chars + ' 字');
      });
      if (d.entries > d.preview.length) lines.push('　……还有 ' + (d.entries - d.preview.length) + ' 条');
      lines.push('');
      (d.notes || []).forEach(function (n) { lines.push('注：' + n); });
      selectImportTarget(lines, function (到哪) {
        var plan = 到哪 === '新工程' ? d.newProjectPlan : d;
        function submit(skipped) {
          fetch('/api/tavern', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.assign({}, payload, { commit: true, 到哪: 到哪, mergeToken: plan.mergeToken, skipIndices: skipped })) })
            .then(function (r) { return r.json(); })
            .then(function (c) {
              if (!c.ok) { window.alert('导入失败：' + c.error); return; }
              if (c.新工程) { 新工程导完了(c); return; }
              导完了(c, c.written, c.openings, c.rules);
            })
            .catch(function (e) { window.alert('导入失败：' + e.message); });
        }
        if (plan.conflicts.length) chooseTavernConflicts(plan.conflicts, submit);
        else submit([]);
      });
    })
    .catch(function (e) { window.alert('出错：' + e.message); });
}

/* ---------- 本工具导出的卡那条路 ---------- */
function chooseTavernConflicts(conflicts, commit) {
  var dialog = document.createElement('dialog');
  dialog.className = 'studio-surface studio-surface--form';
  dialog.setAttribute('aria-labelledby', 'studio-import-conflicts-title');
  dialog.returnValue = 'cancel';

  var form = document.createElement('form');
  form.method = 'dialog';
  form.className = 'studio-surface__frame';

  var header = document.createElement('header');
  header.className = 'studio-surface__head';
  var heading = document.createElement('h2');
  heading.className = 'studio-surface__title';
  heading.id = 'studio-import-conflicts-title';
  heading.textContent = '处理导入冲突';
  header.appendChild(heading);
  var bodyPanel = document.createElement('div');
  bodyPanel.className = 'studio-surface__body studio-conflicts';
  form.append(header, bodyPanel);

  var choices = [];

  (Array.isArray(conflicts) ? conflicts : []).forEach(function (conflict, position) {
    var fieldset = document.createElement('fieldset');

    var legend = document.createElement('legend');
    legend.textContent = conflict.title || ('冲突 ' + (position + 1));
    fieldset.appendChild(legend);

    var summary = document.createElement('p');
    var body = String(conflict.body == null ? '' : conflict.body)
      .replace(/\s+/g, ' ')
      .trim();
    summary.textContent = '文件第 ' + (conflict.index + 1) + ' 条：' + body;
    fieldset.appendChild(summary);

    var keepLabel = document.createElement('label');
    var keepInput = document.createElement('input');
    keepInput.type = 'radio';
    keepInput.name = 'tavern-conflict-' + position;
    keepInput.value = 'keep';
    keepInput.checked = true;
    var keepText = document.createElement('span');
    keepText.textContent = '保留两条';
    keepLabel.appendChild(keepInput);
    keepLabel.appendChild(keepText);
    fieldset.appendChild(keepLabel);

    var skipLabel = document.createElement('label');
    var skipInput = document.createElement('input');
    skipInput.type = 'radio';
    skipInput.name = 'tavern-conflict-' + position;
    skipInput.value = 'skip';
    var skipText = document.createElement('span');
    skipText.textContent = '跳过导入这条';
    skipLabel.appendChild(skipInput);
    skipLabel.appendChild(skipText);
    fieldset.appendChild(skipLabel);

    choices.push({
      input: skipInput,
      index: conflict.index
    });

    if (conflict.existingBody) {
      var original = document.createElement('p');
      original.textContent = '工程内已有：' + conflict.existingBody;
      fieldset.insertBefore(original, summary);
    }
    bodyPanel.appendChild(fieldset);
  });

  var actions = document.createElement('div');
  actions.className = 'studio-surface__actions';

  var cancelButton = document.createElement('button');
  cancelButton.type = 'submit';
  cancelButton.className = 'studio-control';
  cancelButton.autofocus = true;
  cancelButton.value = 'cancel';
  cancelButton.textContent = '取消';
  actions.appendChild(cancelButton);

  var confirmButton = document.createElement('button');
  confirmButton.type = 'submit';
  confirmButton.className = 'studio-control studio-control--primary';
  confirmButton.value = 'confirm';
  confirmButton.textContent = '确认';
  actions.appendChild(confirmButton);

  form.appendChild(actions);
  dialog.appendChild(form);

  dialog.addEventListener('cancel', function () {
    // 保留原生 Esc 关闭行为，但不提交任何选择。
    dialog.returnValue = 'cancel';
  });

  dialog.addEventListener('close', function () {
    try {
      if (dialog.returnValue === 'confirm') {
        var skippedIndexes = choices
          .filter(function (choice) { return choice.input.checked; })
          .map(function (choice) { return choice.index; });

        commit(skippedIndexes);
      }
    } finally {
      dialog.remove();
    }
  });

  document.body.appendChild(dialog);
  dialog.showModal();
}

function selectImportTarget(lines, commit, allowOverwrite) {
  const dialog = document.createElement("dialog");
  dialog.className = "studio-surface studio-surface--picker";
  dialog.setAttribute("aria-labelledby", "studio-import-target-title");

  const header = document.createElement("header");
  header.className = "studio-surface__head";
  const title = document.createElement("h2");
  title.className = "studio-surface__title";
  title.id = "studio-import-target-title";
  title.textContent = "选择导入目标";
  header.append(title);
  const bodyPanel = document.createElement("div");
  bodyPanel.className = "studio-surface__body";

  const preview = document.createElement("textarea");
  preview.className = "studio-field";
  preview.readOnly = true;
  preview.setAttribute("aria-label", "导入文本预览");
  preview.value = Array.isArray(lines) ? lines.join("\n") : String(lines ?? "");
  preview.rows = Math.min(12, Math.max(3, preview.value.split("\n").length));
  preview.style.width = "100%";
  preview.style.resize = "vertical";

  const actions = document.createElement("div");
  actions.className = "studio-surface__actions";

  const addButton = (text, target) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "studio-control" + (target === "新工程" ? " studio-control--primary" :
      (target === "覆盖当前工程" ? " studio-control--danger" : ""));
    button.textContent = text;
    button.addEventListener("click", () => {
      dialog.close();
      if (target) commit(target);
    });
    actions.append(button);
    return button;
  };

  const createButton = addButton("新建工程", "新工程");
  addButton(allowOverwrite ? "覆盖当前工程" : "合并到当前工程", allowOverwrite ? "覆盖当前工程" : "当前工程");
  addButton("取消", null);

  bodyPanel.append(preview);
  dialog.append(header, bodyPanel, actions);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  createButton.focus();

  return dialog;
}

function 试本工具(payload, 不像的话) {
  fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d.ok) {
        /* **有退路就先退。** PNG 那条路是「先试自己的、不像再试酒馆」，
           这里直接弹框会把酒馆卡也说成「读不了」。 */
        if (不像的话 && d.非原生卡) { 不像的话(); return; }
        window.alert('这张卡读不了。' + NL + NL + d.error);
        return;
      }
      var s = d.summary || {};
      var 当前 = d.当前 || {};
      var 底 = ['这是一张 ElecKoi 角色卡。', '', '『' + s.character + '』', '',
        '卡里有：',
        '　设定　　' + s.entries + ' 条',
        '　开场白　' + s.openings + ' 条',
        '　正则　　' + s.rules + ' 条',
        '　变量　　' + s.variables + ' 个', ''];
      (d.warnings || []).forEach(function (w) { 底.push('注：' + w); });
      if (s.version === 3) {
        底.push('保留来源卡中的 ' + s.assets + ' 张头像、' + s.libraryAssets + ' 个库资产、' +
          s.libraryFolders + ' 个资产目录、' + s.frontendProjects + ' 个前端项目。');
      } else if (s.assets) {
        底.push('注：该版本卡里的 ' + s.assets + ' 个图片素材不会导进工程。');
      }

      底.push('当前工程「' + (当前.卡名 || 当前.工程 || '?') + '」有 ' + (当前.条数 || 0) + ' 条设定。');
      selectImportTarget(底, function (到哪) { 送卡(payload, 到哪); });
    })
    .catch(function (e) { window.alert('出错：' + e.message); });
}

function 送卡(payload, 到哪) {
  fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.assign({ commit: true, 到哪: 到哪 }, payload)) })
    .then(function (r) { return r.json(); })
    .then(function (c) {
      if (!c.ok) { window.alert('导入失败：' + c.error); return; }
      if (c.新工程) { 新工程导完了(c); return; }
      导完了(c, c.written, c.openings, c.rules);
    })
    .catch(function (e) { window.alert('导入失败：' + e.message); });
}

/* ============================================================
   **新建了工程 —— 得告诉人怎么过去，而且要能一键切。**
   ------------------------------------------------------------
   工作数据包那条路踩过这个坑：原来那边印一句
   「node server.mjs --project 宝可梦」让人自己敲命令行。
   导入是给别人用的，不该要求他会敲命令。
   ============================================================ */
function 新工程导完了(c) {
  var L = ['导进一个新工程了：', '', '　' + c.工程, '',
    '里面：' + c.written + ' 条设定、' + c.openings + ' 条开场白、' + c.rules + ' 条正则。',
    '你现在开着那个一个字节都没动。', ''];
  if (c.skippedConflicts) L.push('按选择跳过 ' + c.skippedConflicts + ' 条设定。');
  if (c.撞名 && c.撞名.length) {
    L.push('注：有 ' + c.撞名.length + ' 条标题撞了，自动改了名：');
    c.撞名.slice(0, 5).forEach(function (x) { L.push('　' + x); });
    if (c.撞名.length > 5) L.push('　……还有 ' + (c.撞名.length - 5) + ' 条');
    L.push('');
  }
  L.push('【确定】= 现在就切过去看（会开一个新窗口）');
  L.push('【取消】= 先留在这儿，等下在「工程」面板里点它');
  if (!window.confirm(L.join(NL))) return;
  打开导入的工程(c.工程);
}

function 打开导入的工程(工程) {
  fetch('/api/open-project', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 名字: 工程 }) })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d.ok) { window.alert('打不开：' + d.error + NL + NL + '去「工程」面板里点它就行。'); return; }
      if (d.跳过去) { try { location.href = d.跳过去; } catch (e) {} }
    })
    .catch(function (e) { window.alert('打不开：' + e.message + NL + '去「工程」面板里点它就行。'); });
}

/* ---------- 两条路共同的收尾 ---------- */
function 导完了(c, 条, 开场, 正则) {
  var 撞名 = c.撞名 || [];
  var 文案 = '导进来 ' + 条 + ' 条设定、' + 开场 + ' 条开场、' + 正则 + ' 条正则。';
  if (c.skippedConflicts) 文案 += '\n按选择跳过 ' + c.skippedConflicts + ' 条设定。';
  if (撞名.length) {
    文案 += '\n\n已自动改名\n' + 撞名.slice(0, 5).join('\n');
    if (撞名.length > 5) 文案 += '\n另有 ' + (撞名.length - 5) + ' 条。';
  }
  window.alert(文案 + '\n\n可在制卡页查看或调整分类。');
  if (STORE.reload) STORE.reload();
  location.reload();
}
