(function (win) {
  'use strict';

  if (!win || !win.document) return;
  var doc = win.document;
  var KEY = '__玩家会话菜单_UI_单例_v1__';
  if (doc[KEY]) {
    win.玩家会话菜单 = doc[KEY];
    return;
  }

  var ops = null;
  var sdk = null;
  var menuRef = null;
  var stopRef = null;
  var mounted = false;
  var destroyed = false;
  var installed = false;
  var observer = null;
  var ui = null;
  var opened = false;
  var lastFocus = null;
  var pollTimer = null;
  var hostMode = false;
  var inputRef = null;
  var lastReplyRef = null;
  var battleRef = null;
  /* K3.1 逐条操作：只认消息节点上的会话 id + 宿主消息 id，不用数组下标/最近一条。 */
  var entryOn = false;
  var historyLocateOpen = false;
  var replyActionDefs = [
    ['edit', '编辑'],
    ['regenerate', '重新生成'],
    ['branch', '从此处分支']
  ];
  var branchCopyHelp = '需要保留原线时，可在 ElecKoi 的「轨迹 → 扮演菜单 → 聊天记录」导出该记录，再从同一面板导入成独立副本。副本保留整段消息。';
  var saveAdapter = null;
  var saveHost = null;
  var saveExplicit = null;
  var saveBusy = '';
  var saveStatus = '';
  var saveError = '';
  var saveSummary = '';

  var genActive = null;
  var genLast = 0;
  var genInflight = null;
  var genInflightEpoch = 0;
  var genEpoch = 0;
  var genError = false;
  var genIdentity = null;
  var genIdentitySessionId = '';
  var genIdentityError = '';
  var stopAttempt = null;
  var genEventSdk = null;
  var genEventOffs = [];

  var stateInflight = null;
  var stateSeq = 0;
  var stateLoading = false;
  var stateError = '';
  var modelInflight = null;
  var modelSeq = 0;
  var modelLoading = false;
  var modelError = '';
  var actionBusy = '';
  var stopBusy = false;
  var liveText = '';

  var view = emptyView();
  var drafts = { user: null, assistant: null };
  var models = { items: [], current: null, loaded: false };
  var sessions = { items: [], currentId: null, loaded: false };
  var sessionInflight = null;
  var sessionSeq = 0;
  var sessionLoading = false;
  var sessionError = '';
  var sessionBusy = '';
  var deleteConfirmId = null;
  var sessionRenderKey = '';
  var sessionButtons = {};

  /* 宿主确认的会话能力；未确认、读取中或旧桥一律不允许相关提交。 */
  var sessionCapability = {
    loaded: false,
    loading: false,
    confirmed: false,
    legacy: false,
    readHistory: false,
    readOlder: false,
    edit: false,
    regenerate: false,
    editRegenerate: false,
    historyRewind: false,
    listSessions: false,
    openSession: false,
    branch: false,
    reason: '',
    seq: 0,
    inflight: null
  };

  var history = {
    items: [],
    beforeSequence: null,
    hasMore: false,
    loaded: false,
    loading: false,
    error: '',
    seq: 0
  };
  var historySelected = null;
  var historyDraft = null;
  var historyConfirm = null;
  var historyBusy = '';
  var historyRenderKey = '';
  var historyMode = 'edit';
  var branchSelectedId = null;
  var branchCapability = {
    loaded: false,
    loading: false,
    available: false,
    reason: '',
    seq: 0,
    inflight: null
  };

  function emptyView() {
    return {
      loaded: false,
      sessionId: null,
      generating: false,
      user: null,
      assistant: null,
      tail: null
    };
  }

  function sameId(a, b) {
    if (a == null || b == null) return a == b;
    return String(a) === String(b);
  }

  function errorText(err) {
    if (!err) return '未知错误';
    return err.message ? String(err.message) : String(err);
  }

  function node(tag, className, text) {
    var n = doc.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function makeButton(text, className) {
    var b = node('button', className || '', text);
    b.type = 'button';
    return b;
  }

  function removeNode(n) {
    if (n && n.parentNode) n.parentNode.removeChild(n);
  }

  function resolveContainer(ref) {
    var value = ref;
    try {
      if (typeof value === 'function') value = value();
      if (typeof value === 'string') value = doc.querySelector(value);
      if (value && value.nodeType === 1 && value.isConnected !== false) return value;
      if (ref && ref.nodeType === 1 && ref.id) {
        var replacement = doc.getElementById(ref.id);
        if (replacement) return replacement;
      }
    } catch (_) {}
    return null;
  }

  function install() {
    if (installed) return;
    installed = true;
    doc.addEventListener('visibilitychange', onVisibility, false);
    doc.addEventListener('keydown', onKeydown, false);
    win.addEventListener('pagehide', onPageHide, false);
    win.addEventListener('pageshow', onPageShow, false);
    if (!doc.documentElement) {
      doc.addEventListener('DOMContentLoaded', onDomReady, false);
    } else {
      startObserver();
    }
  }

  function onDomReady() {
    doc.removeEventListener('DOMContentLoaded', onDomReady, false);
    startObserver();
    ensureAttached();
  }

  function startObserver() {
    if (observer || destroyed || !doc.documentElement || !win.MutationObserver) return;
    observer = new win.MutationObserver(function () {
      if (mounted && !destroyed) ensureAttached();
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
  }

  function hostInBattle() {
    if (!hostMode) return false;
    /* 宿主未提供或无法读取战斗状态时，对重生成采取失败关闭策略。 */
    if (!battleRef) return true;
    try {
      return !!battleRef();
    } catch (e) {
      return true;
    }
  }

  /* ===== 官方 K3.1 逐条操作控件（机械接入，只换主题/错误落点） =====
     控件只读 replyElement.dataset 的 conversationId/messageId；两个 id
     都来自宿主消息节点，不读取数组下标、显示轮次或“上一条”。 */
  function messageIdFromNode(reply) {
    if (!reply || typeof reply.getAttribute !== 'function') return null;
    var id = reply.getAttribute('data-message-id');
    return id == null || !String(id).trim() ? null : String(id);
  }

  function conversationIdFromNode(reply) {
    if (!reply || typeof reply.getAttribute !== 'function') return null;
    var id = reply.getAttribute('data-conversation-id');
    return id == null || !String(id).trim() ? null : String(id);
  }

  function mountReplyActions(replyElement, options, invoke) {
    var actions = options && options.actions ? options.actions : {};
    var capability = options && options.capability ? options.capability : {};
    var key = JSON.stringify([
      replyElement.getAttribute('data-conversation-id'),
      replyElement.getAttribute('data-message-id')
    ]);
    var bar = null;
    var children = replyElement.children || [];
    var i;
    for (i = 0; i < children.length; i += 1) {
      if (children[i].classList && children[i].classList.contains('ai-reply-actions')) {
        bar = children[i];
        break;
      }
    }
    if (bar && bar.getAttribute('data-reply-key') !== key) {
      removeNode(bar);
      bar = null;
    }

    var visible = [];
    for (i = 0; i < replyActionDefs.length; i += 1) {
      var def = replyActionDefs[i];
      if (actions[def[0]] && capability[def[0]]) visible.push(def);
    }
    if (!visible.length) {
      removeNode(bar);
      return null;
    }

    var active = doc.activeElement;
    var activeAction = bar && bar.contains(active) ? active.getAttribute('data-action') : null;
    if (!bar) {
      bar = doc.createElement('div');
      bar.className = 'ai-reply-actions';
      bar.setAttribute('data-reply-key', key);
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', '回复操作');
      replyElement.appendChild(bar);
    }
    var current = [];
    for (i = 0; i < bar.children.length; i += 1) current.push(bar.children[i]);
    for (i = 0; i < current.length; i += 1) {
      var keep = false;
      for (var j = 0; j < visible.length; j += 1) {
        if (current[i].getAttribute('data-action') === visible[j][0]) keep = true;
      }
      if (!keep) removeNode(current[i]);
    }
    for (i = 0; i < visible.length; i += 1) {
      var id = visible[i][0];
      var label = visible[i][1];
      var button = null;
      for (var k = 0; k < bar.children.length; k += 1) {
        if (bar.children[k].getAttribute('data-action') === id) {
          button = bar.children[k];
          break;
        }
      }
      if (!button) {
        button = doc.createElement('button');
        button.type = 'button';
        button.setAttribute('data-action', id);
        button.addEventListener('click', function (event) {
          var target = event.currentTarget;
          invoke(target.getAttribute('data-action'), replyElement, target);
        }, false);
        bar.appendChild(button);
      }
      if (button.textContent !== label) button.textContent = label;
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    if (activeAction && !bar.contains(active)) {
      var restore = null;
      for (i = 0; i < bar.children.length; i += 1) {
        if (bar.children[i].getAttribute('data-action') === activeAction) restore = bar.children[i];
      }
      if (!restore && bar.firstElementChild) restore = bar.firstElementChild;
      if (restore && typeof restore.focus === 'function') {
        try { restore.focus({ preventScroll: true }); } catch (_) {}
      }
    }
    return bar;
  }

  function safeReplyAdapter(payload) {
    var conversationId = payload && payload.conversationId;
    var messageId = payload && payload.messageId;
    var action = payload && payload.action;
    if (!conversationId || !messageId) {
      liveText = '缺少会话或消息标识，请使用官方原生入口。';
      render();
      return Promise.resolve(false);
    }
    if (action === 'branch') {
      liveText = '当前无法从指定消息创建分支。' + branchCopyHelp;
      openPanel();
      render();
      return Promise.resolve(false);
    }
    if (action === 'regenerate') {
      if (!sameId(conversationId, view.sessionId) || !tailWriteTarget(messageId, 'assistant') ||
          historyDangerous() || historyBusy || !canUseSessionCapability('regenerate') ||
          (drafts.assistant && drafts.assistant.dirty) ||
          (historyDraft && historyDraft.dirty && sameId(historyDraft.id, messageId))) {
        liveText = '这条回复当前不能直接重生成，请核对会话或处理本地草稿后重试。';
        render();
        return Promise.resolve(false);
      }
      return performMessageAction('assistant', 'regenerate', messageId);
    }
    if (action !== 'edit') return Promise.resolve(false);

    openPanel();
    var boundOps = ops;
    return Promise.all([refreshState(), loadSessionCapability(false)]).then(function (results) {
      if (!results || results[0] !== true || destroyed || !ui || boundOps !== ops) return false;
      if (!sameId(conversationId, view.sessionId)) {
        liveText = '会话已切换，旧消息 id 未使用；请刷新消息后重新选择。';
        render();
        return false;
      }
      return waitHistoryIdle().then(function () {
        return loadHistory(true);
      }).then(function (ok) {
        if (!ok || destroyed || boundOps !== ops) return false;
        var item = findHistoryItem(messageId);
        if (!item) {
          history.error = '这条消息不在当前已确认的历史范围，未执行任何操作。';
          renderHistory();
          return false;
        }
        var rewind = historyRewindTarget(item, item.角色 === 'user' ? 'editRegen' : 'regenerate');
        var safeTail = tailWriteTarget(messageId, item.角色);
        if (!safeTail) {
          var guide = historyWriteBlockedText();
          if (rewind) {
            /* G01 不复用 R08：共享编辑器会开放回溯写操作，故保留当前选择，仅提供原线引导。 */
            history.error = guide;
            liveText = guide;
            render();
            renderHistory();
            return false;
          }
          /* 无 R08 回溯通道时可安全只读定位；保存和重生成仍由既有非末条保护拦截。 */
          historyMode = 'edit';
          branchSelectedId = null;
          selectHistoryMessage(messageId);
          history.error = guide;
          liveText = guide;
          render();
          renderHistory();
          return false;
        }
        /* 末条行为不变；R08 仍仅在管理面板选择并确认后回退，且明确警示替换后续。 */
        if (item.可编辑 !== true && !rewind) {
          history.error = '这条消息的正文资格不满足编辑/重生成条件，只读保留。';
          renderHistory();
          return false;
        }
        historyMode = 'edit';
        branchSelectedId = null;
        selectHistoryMessage(messageId);
        if (!historySelected || !sameId(historySelected.id, messageId)) {
          history.error = '未能把所选消息放进单一编辑器；未执行任何写操作。';
          renderHistory();
          return false;
        }
        liveText = '已定位到所选消息。' + branchCopyHelp;
        render();
        return true;
      });
    }).catch(function (err) {
      if (!destroyed) {
        liveText = '安全操作未完成：' + errorText(err) + '；未改写原会话。';
        render();
      }
      return false;
    });
  }

  function hostReplyAction(reply, action, safeAdapter, trigger) {
    /* 当前助手回复直走受校验的宿主重生成入口；编辑仍使用原编辑器。 */
    var conversationId = conversationIdFromNode(reply);
    var messageId = messageIdFromNode(reply);
    liveText = '';

    if (!conversationId || !messageId) {
      liveText = '缺少会话或消息标识，请使用官方原生入口。';
      render();
      return false;
    }
    if (isGenerating() || hostInBattle()) {
      liveText = '当前正在生成或处于战斗占用，逐条写入口已停用；完成后再试。';
      render();
      return false;
    }
    if (typeof safeAdapter !== 'function') {
      openPanel();
      liveText = '当前逐条操作不可用，请在面板中查看当前宿主已确认的操作。';
      render();
      return false;
    }

    return Promise.resolve().then(function () {
      return safeAdapter({
        conversationId: conversationId,
        messageId: messageId,
        action: action,
        trigger: trigger
      });
    }).then(function (ok) {
      if (!ok) {
        openPanel();
        if (!liveText) liveText = '安全操作未完成，请使用面板中的官方原生入口。';
        render();
      }
      return ok === true;
    }).catch(function (err) {
      liveText = errorMessage(err) || '操作失败，请使用官方原生入口。';
      render();
      return false;
    });
  }

  function isMessageActionNode(el) {
    if (!el || !el.getAttribute) return false;
    if (!messageIdFromNode(el) || !conversationIdFromNode(el)) return false;
    if (el.closest && el.closest('.wsm-panel')) return false;
    if (el.classList && (el.classList.contains('m') || el.classList.contains('bt-msg'))) return true;
    if (el.classList && (el.classList.contains('logmsg') || el.classList.contains('gal-reply-actions-host'))) return true;
    return el.hasAttribute && el.hasAttribute('data-reply-host');
  }

  function mountMessageActions(root) {
    if (!hostMode || destroyed || !root || !root.querySelectorAll) return 0;
    /* 生成中、真实战斗中，或宿主未确认可读历史时不出现逐条写入口；
       恢复空闲/能力确认后由 render 重新挂载。 */
    if (isGenerating() || hostInBattle() || !canUseSessionCapability('readHistory')) {
      removeAllReplyActionBars(root);
      return 0;
    }
    var nodes = [];
    if (root.nodeType === 1 && isMessageActionNode(root)) nodes.push(root);
    var found = root.querySelectorAll('[data-message-id]');
    for (var i = 0; i < found.length; i += 1) {
      if (isMessageActionNode(found[i])) nodes.push(found[i]);
    }
    var count = 0;
    for (var j = 0; j < nodes.length; j += 1) {
      var el = nodes[j];
      var role = String(el.getAttribute('data-role') || 'assistant');
      var status = String(el.getAttribute('data-status') || '');
      if (status !== 'complete' || el.getAttribute('data-eligible') === '0' ||
          messageIdFromNode(el) === 'opening') {
        removeReplyActionBar(el);
        continue;
      }
      var messageId = messageIdFromNode(el);
      if (!sameId(conversationIdFromNode(el), view.sessionId) ||
          !tailWriteTarget(messageId, role) || historyDangerous() || historyBusy) {
        removeReplyActionBar(el);
        continue;
      }
      var actions = {
        edit: role === 'user' || role === 'assistant',
        regenerate: role === 'assistant' && view.assistant && sameId(view.assistant.id, messageId) &&
          !!ops && typeof ops.重生成 === 'function' &&
          !(drafts.assistant && drafts.assistant.dirty) &&
          !(historyDraft && historyDraft.dirty && sameId(historyDraft.id, messageId)),
        branch: false
      };
      var capability = {
        edit: role === 'user'
          ? (canUseSessionCapability('editRegenerate') || canUseSessionCapability('edit'))
          : canUseSessionCapability('edit'),
        regenerate: canUseSessionCapability('regenerate'),
        branch: false
      };
      var bar = mountReplyActions(el, {
        actions: actions,
        capability: capability
      }, function (action, reply, trigger) {
        hostReplyAction(reply, action, safeReplyAdapter, trigger);
      });
      if (bar) count += 1;
    }
    if (ui) syncEntry();
    return count;
  }

  function removeReplyActionBar(el) {
    if (!el || !el.children) return;
    for (var i = el.children.length - 1; i >= 0; i -= 1) {
      if (el.children[i].classList && el.children[i].classList.contains('ai-reply-actions')) {
        removeNode(el.children[i]);
      }
    }
  }

  function refreshReplyActionMounts() {
    if (!hostMode || destroyed || !doc.body) return;
    mountMessageActions(doc.body);
  }

  function regenerateFromHost() {
    if (!hostMode || destroyed || !ui || actionBusy || stopBusy || sessionBusy ||
        stateLoading || isGenerating() || hostInBattle() ||
        !canUseSessionCapability('regenerate')) return;
    var reply = resolveContainer(lastReplyRef);
    if (!reply) return;
    var boundOps = ops;
    var boundReplyRef = lastReplyRef;

    function submit() {
      if (destroyed || !hostMode || ops !== boundOps ||
          lastReplyRef !== boundReplyRef || actionBusy || stopBusy || sessionBusy ||
          stateLoading || isGenerating() || hostInBattle() ||
          !canUseSessionCapability('regenerate') ||
          resolveContainer(lastReplyRef) !== reply) return;
      /* 仍由原有消息操作路径刷新会话、核对普通助手消息 id 后执行。 */
      performMessageAction('assistant', 'regenerate');
    }

    if (view.loaded) {
      submit();
    } else {
      refreshState().then(function (ok) {
        if (ok) submit();
      });
    }
  }

  function ensureAttached() {
    if (!mounted || destroyed || !doc.body) return;
    var menu = resolveContainer(menuRef);
    var stop = resolveContainer(stopRef);
    var input = hostMode ? resolveContainer(inputRef) : null;
    var reply = hostMode && !hostInBattle()
      ? resolveContainer(lastReplyRef)
      : null;

    /* 没有正式玩家页容器时不向该窗口安装任何可见 UI。 */
    if (!menu && !stop && !input && !reply) return;
    var firstBuild = !ui;
    var repaired = false;
    var replyMoved = false;
    if (firstBuild) buildUI();

    /* 修仙/通用主题复用生成器的导航容器；头栏晚出现时由现有 DOM 观察再次进入这里。 */
    if (menu && menu.id === 'player-save-nav' &&
        (doc.documentElement.getAttribute('data-electheme') === 'xiuxian' ||
         doc.documentElement.getAttribute('data-electheme') === 'generic')) {
      var generatorTop = doc.querySelector('#bt-root .bt-top');
      if (generatorTop && menu.parentNode !== generatorTop) {
        generatorTop.appendChild(menu);
        repaired = true;
      }
    }

    if (menu && ui.menuButton.parentNode !== menu) {
      menu.appendChild(ui.menuButton);
      repaired = true;
    }
    if (hostMode) {
      if (input && input.parentNode) {
        if (ui.stopButton.parentNode !== input) {
          input.appendChild(ui.stopButton);
          repaired = true;
        }
      } else {
        removeNode(ui.stopButton);
      }

      if (reply && reply.parentNode) {
        if (ui.inlineRegenerateButton.parentNode !== reply.parentNode ||
            ui.inlineRegenerateButton.previousSibling !== reply) {
          reply.parentNode.insertBefore(
            ui.inlineRegenerateButton,
            reply.nextSibling
          );
          repaired = true;
          replyMoved = true;
        }
      } else {
        removeNode(ui.inlineRegenerateButton);
      }
    } else {
      /* 未传第五参数时，停止按钮及菜单保持原挂载行为。 */
      if (stop && ui.stopButton.parentNode !== stop) {
        stop.appendChild(ui.stopButton);
        repaired = true;
      }
      removeNode(ui.inlineRegenerateButton);
    }
    if (ui.layer.parentNode !== doc.body) {
      doc.body.appendChild(ui.layer);
      repaired = true;
    }
    /* DOM 观察回调只在首次构建或挂点确实修复时更新 UI，避免自我触发循环。 */
    if (firstBuild || repaired) {
      render();
      if (hostMode && !opened && reply && (firstBuild || replyMoved)) refreshState();
    }
  }

  function buildUI() {
    if (ui) return;
    ui = {};

    var style = node('style');
    style.id = 'wsm-player-session-style';
    style.textContent = [
      '.wsm-menu-button,.wsm-stop-button{font:14px/1.4 system-ui,sans-serif;box-sizing:border-box;border:1px solid #8b949e;border-radius:6px;padding:6px 12px;cursor:pointer;background:#fff;color:#24292f}',
      '.wsm-stop-button{border-color:#c24b45;background:#d92d20;color:#fff;margin:4px}',
      '.wsm-menu-button:disabled,.wsm-stop-button:disabled{opacity:.55;cursor:not-allowed}',
      '.wsm-layer[hidden],[hidden]{display:none!important}',
      '.wsm-layer{position:fixed;z-index:2147483000;inset:0;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:rgba(0,0,0,.48);font:14px/1.5 system-ui,sans-serif;color:#1f2328;overscroll-behavior:contain}',
      '.wsm-panel{box-sizing:border-box;width:min(460px,100%);max-height:100%;min-height:0;display:flex;flex-direction:column;background:#fff;border:1px solid #d0d7de;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.28);overflow:hidden}',
      '.wsm-head{flex:none;display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid #d8dee4}',
      '.wsm-head h2{flex:1;margin:0;font-size:18px;line-height:1.4}',
      '.wsm-close{flex:none;width:34px;height:34px;border:0;border-radius:6px;background:transparent;color:inherit;font-size:24px;cursor:pointer}',
      '.wsm-body{min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:12px 16px 20px;scroll-padding-bottom:35vh}',
      '.wsm-body *{box-sizing:border-box}',
      '.wsm-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0}',
      '.wsm-meta{margin:5px 0;color:#57606a;overflow-wrap:anywhere}',
      '.wsm-live{min-height:1.5em;margin:6px 0;color:#38434f;overflow-wrap:anywhere}',
      '.wsm-error{margin:6px 0;color:#b42318;white-space:pre-wrap;overflow-wrap:anywhere}',
      '.wsm-session-card{margin:8px 0;padding:9px 10px;border:1px solid #d8dee4;border-radius:9px;background:#f8fafc}',
      '.wsm-session-card.wsm-current{border-color:#0969da;background:#eef5ff}',
      '.wsm-session-title{margin:0;font-weight:600;overflow-wrap:anywhere}',
      '.wsm-session-sub{margin:3px 0 0;color:#57606a;font-size:12px;overflow-wrap:anywhere}',
      '.wsm-session-badge{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:#0969da;color:#fff;font-size:11px;font-weight:600;vertical-align:middle}',
      '.wsm-session-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}',
      '.wsm-session-confirm{margin:8px 0 0;color:#a40e26;font-size:13px;overflow-wrap:anywhere}',
      '.wsm-session-note{margin:6px 0 0;color:#57606a;font-size:12px;overflow-wrap:anywhere}',
      '.wsm-section{margin:16px 0 0;padding-top:12px;border-top:1px solid #d8dee4}',
      '.wsm-section h3{margin:0 0 10px;font-size:16px}',
      '.wsm-field{display:block;margin:10px 0}',
      '.wsm-field>span{display:block;margin-bottom:4px;font-weight:600}',
      '.wsm-select,.wsm-textarea{width:100%;max-width:100%;border:1px solid #8b949e;border-radius:6px;background:#fff;color:#1f2328;font:14px/1.45 system-ui,sans-serif}',
      '.wsm-select{min-height:36px;padding:5px 7px}',
      '.wsm-textarea{display:block;min-height:7em;max-height:34vh;padding:8px;resize:vertical;white-space:pre-wrap;overflow:auto;tab-size:4}',
      '.wsm-textarea:disabled{background:#f6f8fa;color:#57606a}',
      '.wsm-action{border:1px solid #8b949e;border-radius:6px;padding:7px 11px;background:#f6f8fa;color:#1f2328;font:14px/1.4 system-ui,sans-serif;cursor:pointer}',
      '.wsm-primary{background:#0969da;border-color:#0969da;color:#fff}',
      '.wsm-danger{background:#fff1f0;border-color:#cf222e;color:#a40e26}',
      '.wsm-action:disabled,.wsm-select:disabled{opacity:.5;cursor:not-allowed}',
      '.wsm-menu-button:focus-visible,.wsm-stop-button:focus-visible,.wsm-layer button:focus-visible,.wsm-layer select:focus-visible,.wsm-layer textarea:focus-visible{outline:3px solid #54aeff;outline-offset:2px}',
      '.wsm-save-out{margin:8px 0 0;padding:8px 10px;border:1px solid #d8dee4;border-radius:8px;background:#f8fafc;color:#1f2328;white-space:pre-wrap;overflow-wrap:anywhere;max-height:30vh;overflow:auto;font-size:12.5px;line-height:1.55}',
      '.wsm-save-out[hidden]{display:none!important}',
      '.wsm-save-note{margin:6px 0 0;color:#57606a;font-size:12px;overflow-wrap:anywhere}',
      /* 历史消息使用独立紧凑行；会话管理仍保留原有卡片样式。 */
      '.wsm-history-list{margin:6px 0 0;border-top:1px solid var(--elc-line,#d8dee4)}',
      '.wsm-history-list:empty{display:none}',
      '.wsm-history-item{margin:0;padding:0;border:0;border-bottom:1px solid var(--elc-line,#d8dee4);border-radius:0;background:transparent}',
      '.wsm-history-item.wsm-current{background:var(--sk-bg2,var(--bg-card,#eef5ff));box-shadow:inset 3px 0 var(--sk-ac,var(--accent,#0969da))}',
      '.wsm-history-list .wsm-history-button{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:baseline;column-gap:9px;width:100%;min-height:44px;margin:0;padding:8px 9px 8px 11px;border:0;border-radius:0;background:transparent;color:var(--sk-tx,var(--tx,#1f2328));text-align:left;font:14px/1.4 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}',
      '.wsm-history-list .wsm-history-button:hover{background:var(--sk-bg2,var(--bg-card,#f0f3f6))}',
      '.wsm-history-item.wsm-current .wsm-history-button:hover{background:var(--sk-bg2,var(--bg-card,#e5efff))}',
      '.wsm-history-role{color:var(--sk-tx,var(--tx,#57606a));font-size:12px;font-weight:600;white-space:nowrap}',
      '.wsm-history-preview{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;overflow-wrap:anywhere}',
      '.wsm-history-button[aria-pressed="true"] .wsm-history-preview{color:var(--sk-ac,var(--accent,#0969da));font-weight:600}',
      '.wsm-history-list .wsm-history-button:focus-visible{position:relative;z-index:1;outline:3px solid var(--sk-ac,var(--accent,#54aeff));outline-offset:-3px}',
      '.wsm-disclosure>summary{display:flex;align-items:center;min-height:40px;margin:0;cursor:pointer;font-size:15px;font-weight:600;list-style-position:inside}',
      '.wsm-disclosure>summary::marker{color:#57606a}',
      '.wsm-disclosure[open]>summary{margin-bottom:6px}',
      '.wsm-meta:empty,.wsm-error:empty,.wsm-live:empty{display:none}',
      '.wsm-history-detail{margin-top:12px;padding:10px 12px 12px;border:1px solid #b6c8e2;border-radius:8px;background:#f8faff}',
      '.wsm-history-detail h3{margin-bottom:4px}',
      /* 官方 K3.1 逐条操作控件样式（只作用于 .ai-reply-actions）。 */
      '.ai-reply-actions{display:flex;flex-wrap:wrap;gap:.2rem;margin-top:.35rem;color:inherit;font-size:.875rem}',
      '.ai-reply-actions button{min-height:2.25rem;padding:.3rem .5rem;border:0;border-radius:.375rem;color:inherit;background:transparent;font:inherit;cursor:pointer;touch-action:manipulation}',
      '.ai-reply-actions button:hover,.ai-reply-actions button:active{background:color-mix(in srgb,currentColor 10%,transparent)}',
      '.ai-reply-actions button:focus-visible{outline:2px solid currentColor;outline-offset:2px}',
      '.gal-reply-actions-host{display:block;margin:6px 0 0;min-height:0}',
      '.gal-reply-actions-host[hidden]{display:none!important}',
      '.logmsg>.ai-reply-actions{margin:0 0 10px 12px}',
      '@media (pointer:coarse){.ai-reply-actions button{min-height:2.75rem;padding-inline:.65rem}}',
      '@media(max-width:520px){.wsm-history-list .wsm-history-button{min-height:48px;padding:8px 8px 8px 10px}.wsm-history-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal}}',
      '@media(max-width:520px){.wsm-layer{align-items:flex-end;padding-left:max(8px,env(safe-area-inset-left));padding-right:max(8px,env(safe-area-inset-right));padding-bottom:max(8px,env(safe-area-inset-bottom))}.wsm-panel{width:100%;max-height:calc(100dvh - max(16px,env(safe-area-inset-top)));border-radius:12px}.wsm-body{padding:10px 12px 18px}.wsm-select,.wsm-textarea,.wsm-action{font-size:16px}.wsm-row .wsm-action{flex:1 1 125px}.wsm-textarea{min-height:6em}}',
      'html[data-electheme="gal"] #freerow .wsm-stop-button,html[data-electheme="gal"] #bar .wsm-stop-button,html[data-electheme="gal"] #bt-say-row .wsm-stop-button,html[data-electheme="gal"] .wsm-stop-button{background:#c9566a;border-color:#c9566a;color:#fff}',
      'html[data-electheme="xiuxian"] #freerow .wsm-stop-button,html[data-electheme="xiuxian"] #bar .wsm-stop-button,html[data-electheme="xiuxian"] #bt-say-row .wsm-stop-button,html[data-electheme="xiuxian"] .wsm-stop-button{background:#b5563f;border-color:#d78578;color:#fff}',
      'html[data-electheme="generic"] #freerow .wsm-stop-button,html[data-electheme="generic"] #bar .wsm-stop-button,html[data-electheme="generic"] #bt-say-row .wsm-stop-button,html[data-electheme="generic"] .wsm-stop-button{background:#b42332;border-color:#b42332;color:#fff}',
      'html[data-electheme="pokemon"] #freerow .wsm-stop-button,html[data-electheme="pokemon"] #bar .wsm-stop-button,html[data-electheme="pokemon"] #bt-say-row .wsm-stop-button,html[data-electheme="pokemon"] .wsm-stop-button{background:#a92e35;border-color:#a92e35;color:#fff}',
      '.wsm-menu-button{min-height:36px;font-weight:600}',
      'html[data-electheme] .wsm-section{border-top-color:var(--elc-line)}',
      '@media(max-width:820px){.wsm-menu-button,.wsm-stop-button{min-height:44px;flex:0 0 auto;white-space:nowrap}.wsm-stop-button{padding:0 10px;font-size:13px}.wsm-body{scroll-padding-bottom:45dvh}}',
      /* 小屏只换入口可见文字；点击仍走原会话菜单，不新增第二个菜单。 */
      '@media(max-width:820px),(max-height:520px){.wsm-menu-button{font-size:0;min-width:52px;padding:0 10px}.wsm-menu-button::after{content:"更多";font-size:13px;font-weight:600;line-height:1;white-space:nowrap}}',
      '@media(prefers-reduced-motion:reduce){.wsm-layer *{scroll-behavior:auto!important}}'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(style);
    ui.style = style;

    ui.menuButton = makeButton('会话操作', 'wsm-menu-button');
    ui.menuButton.title = '会话操作';
    ui.menuButton.setAttribute('aria-haspopup', 'dialog');
    ui.menuButton.setAttribute('data-player-session-menu', '');
    ui.menuButton.addEventListener('click', openPanel, false);

    ui.stopButton = makeButton('停止生成', 'wsm-stop-button');
    ui.stopButton.title = '停止当前生成';
    ui.stopButton.hidden = true;
    ui.stopButton.setAttribute('data-player-session-stop', '');
    ui.stopButton.addEventListener('click', stopGeneration, false);

    ui.inlineRegenerateButton = makeButton(
      '重新生成',
      'wsm-action wsm-danger'
    );
    ui.inlineRegenerateButton.title = '重新生成上一条普通助手回复';
    ui.inlineRegenerateButton.hidden = true;
    ui.inlineRegenerateButton.setAttribute(
      'data-player-session-regenerate',
      ''
    );
    ui.inlineRegenerateButton.addEventListener(
      'click',
      regenerateFromHost,
      false
    );

    ui.layer = node('div', 'wsm-layer');
    ui.layer.hidden = true;
    var panel = node('section', 'wsm-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'wsm-native-title');
    ui.panel = panel;

    var head = node('header', 'wsm-head');
    var title = node('h2', '', '会话操作');
    title.id = 'wsm-native-title';
    ui.closeButton = makeButton('×', 'wsm-close');
    ui.closeButton.title = '关闭';
    ui.closeButton.setAttribute('aria-label', '关闭会话操作');
    ui.closeButton.addEventListener('click', function () { closePanel(true); }, false);
    head.appendChild(title);
    head.appendChild(ui.closeButton);
    panel.appendChild(head);

    var body = node('div', 'wsm-body');
    ui.body = body;
    ui.live = node('p', 'wsm-live');
    ui.live.setAttribute('role', 'status');
    ui.live.setAttribute('aria-live', 'polite');
    body.appendChild(ui.live);

    ui.sessionText = node('p', 'wsm-meta');
    body.appendChild(ui.sessionText);
    ui.generationText = node('p', 'wsm-meta');
    body.appendChild(ui.generationText);
    ui.stateError = node('p', 'wsm-error');
    body.appendChild(ui.stateError);
    ui.capabilityText = node('p', 'wsm-meta');
    ui.capabilityText.setAttribute('role', 'status');
    body.appendChild(ui.capabilityText);
    var topRow = node('div', 'wsm-row');
    ui.refreshState = makeButton('刷新消息', 'wsm-action');
    ui.refreshState.addEventListener('click', function () { refreshState(); }, false);
    topRow.appendChild(ui.refreshState);
    body.appendChild(topRow);

    var sessionSection = node('details', 'wsm-section wsm-disclosure');
    sessionSection.appendChild(node('summary', '', '会话与分支'));
    ui.sessionMeta = node('p', 'wsm-meta');
    sessionSection.appendChild(ui.sessionMeta);
    ui.sessionError = node('p', 'wsm-error');
    sessionSection.appendChild(ui.sessionError);
    var sessionRow = node('div', 'wsm-row');
    ui.newSession = makeButton('新建并切换（保留原对话）', 'wsm-action wsm-primary');
    ui.newSession.title = '新建一个同角色会话并切换过去；当前对话仍保留在历史里';
    ui.newSession.addEventListener('click', createSession, false);
    ui.refreshSessions = makeButton('刷新历史', 'wsm-action');
    ui.refreshSessions.addEventListener('click', function () { loadSessions(true); }, false);
    sessionRow.appendChild(ui.newSession);
    sessionRow.appendChild(ui.refreshSessions);
    sessionSection.appendChild(sessionRow);
    ui.sessionList = node('div', 'wsm-session-list');
    ui.sessionList.setAttribute('role', 'list');
    sessionSection.appendChild(ui.sessionList);
    sessionSection.appendChild(node(
      'p',
      'wsm-session-note',
      '删除只针对其他会话；当前会话不能删除，需先显式切换。删除不可撤销，列表会重新从宿主读取。'
    ));
    body.appendChild(sessionSection);

    var saveSection = node('details', 'wsm-section wsm-disclosure');
    ui.saveSection = saveSection;
    saveSection.appendChild(node('summary', '', '存档与恢复'));
    ui.saveMeta = node('p', 'wsm-meta');
    saveSection.appendChild(ui.saveMeta);
    ui.saveStatusText = node('p', 'wsm-meta');
    saveSection.appendChild(ui.saveStatusText);
    ui.saveErrorText = node('p', 'wsm-error');
    saveSection.appendChild(ui.saveErrorText);
    var saveRow = node('div', 'wsm-row');
    ui.saveExport = makeButton('导出当前存档', 'wsm-action wsm-primary');
    ui.saveExport.title = '导出当前卡与当前会话为单文件；不包含其他工程或模型凭据';
    ui.saveExport.addEventListener('click', exportSave, false);
    ui.saveLoad = makeButton('从文件读档', 'wsm-action');
    ui.saveLoad.title = '校验文件属于当前卡后，写入当前会话变量并回读核对';
    ui.saveLoad.addEventListener('click', function () {
      if (ui.saveFile) ui.saveFile.click();
    }, false);
    ui.saveHistory = makeButton('整理历史', 'wsm-action');
    ui.saveHistory.title = '复用存档前情，把当前会话整理成前情摘要；模型不可用时如实说明';
    ui.saveHistory.addEventListener('click', runHistory, false);
    ui.saveHistoryExport = makeButton('导出历史', 'wsm-action');
    ui.saveHistoryExport.title = '把已整理的历史文本导出为 Markdown';
    ui.saveHistoryExport.addEventListener('click', exportHistory, false);
    saveRow.appendChild(ui.saveExport);
    saveRow.appendChild(ui.saveLoad);
    saveRow.appendChild(ui.saveHistory);
    saveRow.appendChild(ui.saveHistoryExport);
    saveSection.appendChild(saveRow);
    ui.saveFile = doc.createElement('input');
    ui.saveFile.type = 'file';
    ui.saveFile.accept = '.json,application/json';
    ui.saveFile.hidden = true;
    ui.saveFile.tabIndex = -1;
    ui.saveFile.setAttribute('aria-hidden', 'true');
    ui.saveFile.addEventListener('change', function () {
      var f = ui.saveFile.files && ui.saveFile.files[0];
      ui.saveFile.value = '';
      if (f) importSave(f);
    }, false);
    saveSection.appendChild(ui.saveFile);
    ui.saveOut = node('div', 'wsm-save-out');
    ui.saveOut.hidden = true;
    saveSection.appendChild(ui.saveOut);
    saveSection.appendChild(node(
      'p',
      'wsm-save-note',
      '本地文件存读档：含卡/会话、对话消息与前情、正式变量，可跨设备。战斗页「恢复本机界面」只恢复本机选招/草稿/总结，不替代存档。'
    ));
    body.appendChild(saveSection);

    var modelSection = node('details', 'wsm-section wsm-disclosure');
    modelSection.appendChild(node('summary', '', '模型'));
    ui.modelCurrent = node('p', 'wsm-meta');
    modelSection.appendChild(ui.modelCurrent);
    ui.modelGlobalHint = node(
      'p',
      'wsm-meta',
      '模型选择是全局设置，会影响所有角色与所有会话；这里只显示宿主回读的当前生效值。'
    );
    modelSection.appendChild(ui.modelGlobalHint);
    ui.modelError = node('p', 'wsm-error');
    modelSection.appendChild(ui.modelError);

    var configField = node('label', 'wsm-field');
    configField.appendChild(node('span', '', '配置'));
    ui.configSelect = node('select', 'wsm-select');
    ui.configSelect.addEventListener('change', function () {
      fillModels();
      render();
    }, false);
    configField.appendChild(ui.configSelect);
    modelSection.appendChild(configField);

    var modelField = node('label', 'wsm-field');
    modelField.appendChild(node('span', '', '模型'));
    ui.modelSelect = node('select', 'wsm-select');
    ui.modelSelect.addEventListener('change', function () {
      fillEfforts();
      render();
    }, false);
    modelField.appendChild(ui.modelSelect);
    modelSection.appendChild(modelField);

    ui.effortField = node('label', 'wsm-field');
    ui.effortField.appendChild(node('span', '', '思考档'));
    ui.effortSelect = node('select', 'wsm-select');
    ui.effortField.appendChild(ui.effortSelect);
    modelSection.appendChild(ui.effortField);

    var modelRow = node('div', 'wsm-row');
    ui.applyModel = makeButton('应用模型', 'wsm-action wsm-primary');
    ui.applyModel.addEventListener('click', applyModel, false);
    ui.refreshModels = makeButton('刷新模型', 'wsm-action');
    ui.refreshModels.addEventListener('click', function () { loadModels(true); }, false);
    modelRow.appendChild(ui.applyModel);
    modelRow.appendChild(ui.refreshModels);
    modelSection.appendChild(modelRow);
    body.appendChild(modelSection);

    var historySection = node('section', 'wsm-section');
    historySection.appendChild(node('h3', '', '历史消息'));
    ui.historyMeta = node('p', 'wsm-meta');
    historySection.appendChild(ui.historyMeta);
    ui.historyError = node('p', 'wsm-error');
    historySection.appendChild(ui.historyError);
    var historyRow = node('div', 'wsm-row');
    ui.refreshHistory = makeButton('刷新历史', 'wsm-action');
    ui.refreshHistory.addEventListener('click', function () { loadHistory(true); }, false);
    ui.loadOlder = makeButton('加载更早消息', 'wsm-action');
    ui.loadOlder.addEventListener('click', function () { loadHistory(false); }, false);
    historyRow.appendChild(ui.refreshHistory);
    historyRow.appendChild(ui.loadOlder);
    ui.branchMode = makeButton('从消息分支', 'wsm-action');
    ui.branchMode.title = '从正式可见消息新建分支；原对话保留';
    ui.branchMode.hidden = true;
    ui.branchMode.addEventListener('click', toggleBranchMode, false);
    historyRow.appendChild(ui.branchMode);
    ui.locateHistory = makeButton('历史阅读定位', 'wsm-action');
    ui.locateHistory.title = '逐条操作已接入时，展开或收起历史列表用于定位；不改变已选目标';
    ui.locateHistory.hidden = true;
    ui.locateHistory.setAttribute('aria-pressed', 'false');
    ui.locateHistory.addEventListener('click', toggleHistoryLocate, false);
    historyRow.insertBefore(ui.locateHistory, historyRow.firstChild);
    historySection.appendChild(historyRow);
    ui.historyList = node('div', 'wsm-history-list');
    ui.historyList.setAttribute('role', 'list');
    ui.historyList.setAttribute('aria-label', '历史消息，可点按选择');
    historySection.appendChild(ui.historyList);

    ui.historyEditSection = node('section', 'wsm-section');
    ui.historyEditTitle = node('h3', '', '选中消息');
    ui.historyEditSection.appendChild(ui.historyEditTitle);
    ui.historySelectMeta = node('p', 'wsm-meta', '未选中历史消息。');
    ui.historyEditSection.appendChild(ui.historySelectMeta);
    ui.branchConfirmRow = node('div', 'wsm-row');
    ui.branchConfirm = makeButton('确认创建并打开新分支', 'wsm-action wsm-primary');
    ui.branchConfirm.addEventListener('click', runBranch, false);
    ui.branchConfirmRow.appendChild(ui.branchConfirm);
    ui.historyEditSection.appendChild(ui.branchConfirmRow);
    ui.historyField = node('label', 'wsm-field');
    ui.historyEditSection.appendChild(ui.historyField);
    var historyField = ui.historyField;
    historyField.appendChild(node('span', '', '原文（可选择、复制或编辑）'));
    ui.historyArea = node('textarea', 'wsm-textarea');
    ui.historyArea.id = 'wsm-history-text';
    ui.historyArea.setAttribute('wrap', 'soft');
    ui.historyArea.spellcheck = false;
    ui.historyArea.addEventListener('input', function () {
      if (!historyDraft) return;
      historyDraft.text = ui.historyArea.value;
      historyDraft.dirty = historyDraft.text !== historyDraft.original;
      historyDraft.external = false;
      historyConfirm = null;
      renderHistory();
    }, false);
    historyField.appendChild(ui.historyArea);
    ui.historyEditSection.appendChild(historyField);

    var historyActions = node('div', 'wsm-row');
    ui.historySave = makeButton('仅保存编辑', 'wsm-action');
    ui.historySave.addEventListener('click', function () {
      requestHistoryAction('save');
    }, false);
    ui.historyEditRegen = makeButton('编辑并重生成', 'wsm-action wsm-danger');
    ui.historyEditRegen.addEventListener('click', function () {
      requestHistoryAction('editRegen');
    }, false);
    ui.historyRegen = makeButton('重新生成', 'wsm-action wsm-danger');
    ui.historyRegen.addEventListener('click', function () {
      requestHistoryAction('regenerate');
    }, false);
    ui.historyCancel = makeButton('取消选择', 'wsm-action');
    ui.historyCancel.addEventListener('click', cancelHistorySelection, false);
    historyActions.appendChild(ui.historySave);
    historyActions.appendChild(ui.historyEditRegen);
    historyActions.appendChild(ui.historyRegen);
    historyActions.appendChild(ui.historyCancel);
    ui.historyActions = historyActions;
    ui.historyEditSection.appendChild(historyActions);

    ui.historyConfirmText = node('p', 'wsm-session-confirm');
    ui.historyConfirmText.hidden = true;
    ui.historyEditSection.appendChild(ui.historyConfirmText);
    var historyConfirmRow = node('div', 'wsm-row');
    ui.historyConfirmYes = makeButton('确认执行', 'wsm-action wsm-danger');
    ui.historyConfirmYes.addEventListener('click', runHistoryAction, false);
    ui.historyConfirmNo = makeButton('取消', 'wsm-action');
    ui.historyConfirmNo.addEventListener('click', function () {
      historyConfirm = null;
      renderHistory();
    }, false);
    historyConfirmRow.appendChild(ui.historyConfirmYes);
    historyConfirmRow.appendChild(ui.historyConfirmNo);
    ui.historyConfirmRow = historyConfirmRow;
    historyConfirmRow.hidden = true;
    ui.historyEditSection.appendChild(historyConfirmRow);
    body.appendChild(historySection);
    body.appendChild(ui.historyEditSection);

    /* K3.1 去重菜单：低频的模型/整理导出收进“更多”；存档与恢复留在原位。
       历史列表在逐条编辑器生效时默认收起，可由“历史阅读定位”展开。 */
    var moreSection = node('details', 'wsm-section wsm-disclosure');
    moreSection.appendChild(node('summary', '', '更多'));
    moreSection.appendChild(modelSection);
    historySection.querySelector('h3').textContent = '整理或导出历史';
    historySection.querySelector('.wsm-row').appendChild(ui.saveHistory);
    historySection.querySelector('.wsm-row').appendChild(ui.saveHistoryExport);
    moreSection.appendChild(historySection);
    ui.moreSection = moreSection;
    body.insertBefore(moreSection, ui.historyEditSection);

    ui.user = makeMessageSection('user', '最新用户消息', true);
    body.appendChild(ui.user.section);
    ui.assistant = makeMessageSection('assistant', '最新助手消息', false);
    body.appendChild(ui.assistant.section);
    ui.entryEditorMounted = entryEditorMounted;
    ui.entryEditorLost = entryEditorLost;
    ui.entryEditorSelected = entryEditorSelected;

    panel.appendChild(body);
    ui.layer.appendChild(panel);
    render();
  }

  function makeMessageSection(kind, title, isUser) {
    var part = {};
    part.section = node('section', 'wsm-section');
    part.section.appendChild(node('h3', '', title));
    part.meta = node('p', 'wsm-meta');
    part.section.appendChild(part.meta);

    var field = node('label', 'wsm-field');
    field.appendChild(node('span', '', '原文（可选择、复制或编辑）'));
    part.area = node('textarea', 'wsm-textarea');
    part.area.id = 'wsm-' + kind + '-text';
    part.area.setAttribute('wrap', 'soft');
    part.area.spellcheck = false;
    part.area.addEventListener('input', function () {
      var d = drafts[kind];
      if (!d) return;
      d.text = part.area.value;
      d.dirty = d.text !== d.original;
      d.external = false;
      renderMessage(kind);
    }, false);
    field.appendChild(part.area);
    part.section.appendChild(field);

    var row = node('div', 'wsm-row');
    part.save = makeButton('仅保存编辑', 'wsm-action');
    part.save.addEventListener('click', function () {
      performMessageAction(kind, 'save');
    }, false);
    row.appendChild(part.save);

    if (isUser) {
      part.regenerate = makeButton('编辑并重生成', 'wsm-action wsm-danger');
      part.regenerate.addEventListener('click', function () {
        performMessageAction('user', 'editRegenerate');
      }, false);
    } else {
      part.regenerate = makeButton('重新生成', 'wsm-action wsm-danger');
      part.regenerate.addEventListener('click', function () {
        performMessageAction('assistant', 'regenerate');
      }, false);
    }
    row.appendChild(part.regenerate);
    part.section.appendChild(row);
    return part;
  }

  function openPanel() {
    if (!mounted || !ui || destroyed || !ops || !ui.layer?.isConnected) return false;
    if (opened && !ui.layer.hidden) return true;
    lastFocus = doc.activeElement;
    opened = true;
    ui.layer.hidden = false;
    try {
      render();
      /* 两个读取分别捕获错误，模型失败不会阻断消息，反之亦然。 */
      refreshState();
      loadModels(true);
      loadSessions(true);
      loadHistory(true);
      loadBranchCapability(false);
      loadSessionCapability(false);
      pollGeneration(true);
      ui.closeButton.focus();
      return !ui.layer.hidden;
    } catch (_) {
      closePanel(false);
      return false;
    }
  }

  function closePanel(restoreFocus) {
    if (!ui) return;
    opened = false;
    ui.layer.hidden = true;
    if (restoreFocus) {
      var target = lastFocus && lastFocus.isConnected ? lastFocus : ui.menuButton;
      if (target && target.isConnected && typeof target.focus === 'function') target.focus();
    }
    lastFocus = null;
  }

  function onKeydown(ev) {
    if (!opened || !ui || destroyed) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closePanel(true);
      return;
    }
    if (ev.key !== 'Tab') return;
    var candidates = ui.panel.querySelectorAll(
      'button:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    );
    var list = [];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].getClientRects().length) list.push(candidates[i]);
    }
    if (!list.length) {
      ev.preventDefault();
      return;
    }
    var first = list[0];
    var last = list[list.length - 1];
    if (ev.shiftKey && doc.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && doc.activeElement === last) {
      ev.preventDefault();
      first.focus();
    } else if (!ui.panel.contains(doc.activeElement)) {
      ev.preventDefault();
      first.focus();
    }
  }

  function isGenerating() {
    if (genActive !== null) return genActive;
    return !!(view.loaded && view.generating);
  }

  function resetSessionCapability() {
    sessionCapability.seq += 1;
    sessionCapability.loaded = false;
    sessionCapability.loading = false;
    sessionCapability.confirmed = false;
    sessionCapability.legacy = false;
    sessionCapability.readHistory = false;
    sessionCapability.readOlder = false;
    sessionCapability.edit = false;
    sessionCapability.regenerate = false;
    sessionCapability.editRegenerate = false;
    sessionCapability.listSessions = false;
    sessionCapability.openSession = false;
    sessionCapability.branch = false;
    sessionCapability.reason = '';
    sessionCapability.inflight = null;
  }

  function canUseSessionCapability(name) {
    return !!(mounted && !destroyed && sessionCapability.loaded &&
      sessionCapability.confirmed && sessionCapability[name] === true);
  }

  function legacySessionCapability() {
    return sessionCapability.loaded && sessionCapability.legacy;
  }

  function sessionCapabilitySummary() {
    if (!sessionCapability.loaded) {
      return sessionCapability.loading
        ? '正在向宿主确认会话能力；确认前不会提交编辑或重生成。'
        : '尚未确认宿主会话能力；编辑、重生成及其他写入口保持禁用。';
    }
    if (sessionCapability.legacy) {
      return '旧版宿主桥没有“会话能力()”，本页按只读处理，不提交编辑、重生成、切换或分支。请打开宿主菜单使用这些功能；下方已有内容仍可读取和复制。';
    }
    var allowed = [];
    if (sessionCapability.readHistory) allowed.push('读历史');
    if (sessionCapability.edit) allowed.push('编辑');
    if (sessionCapability.regenerate) allowed.push('重生成');
    if (sessionCapability.editRegenerate) allowed.push('编辑并重生成');
    if (sessionCapability.listSessions) allowed.push('列会话');
    if (sessionCapability.openSession) allowed.push('打开会话');
    if (sessionCapability.branch) allowed.push('分支');
    return '宿主已确认能力：' + (allowed.length ? allowed.join('、') : '只读') + '。' +
      (sessionCapability.reason ? '宿主说明：' + sessionCapability.reason : '');
  }

  function loadSessionCapability(force) {
    if (destroyed || !mounted || !ops) return Promise.resolve(false);
    if (sessionCapability.inflight) return sessionCapability.inflight;
    if (sessionCapability.loaded && !force) {
      return Promise.resolve(sessionCapability.confirmed);
    }
    var op = ops;
    var token = ++sessionCapability.seq;
    if (typeof op.会话能力 !== 'function') {
      resetSessionCapability();
      sessionCapability.loaded = true;
      sessionCapability.legacy = true;
      render();
      return Promise.resolve(false);
    }
    sessionCapability.loaded = false;
    sessionCapability.loading = true;
    sessionCapability.confirmed = false;
    sessionCapability.legacy = false;
    sessionCapability.readHistory = false;
    sessionCapability.readOlder = false;
    sessionCapability.edit = false;
    sessionCapability.regenerate = false;
    sessionCapability.editRegenerate = false;
    sessionCapability.listSessions = false;
    sessionCapability.openSession = false;
    sessionCapability.branch = false;
    sessionCapability.reason = '';
    render();
    var p = Promise.resolve().then(function () {
      return op.会话能力.call(op);
    }).then(function (capability) {
      if (destroyed || !mounted || op !== ops || token !== sessionCapability.seq) {
        return false;
      }
      if (!capability || typeof capability !== 'object') {
        throw new Error('会话能力格式无效');
      }
      sessionCapability.loaded = true;
      sessionCapability.confirmed = capability.已确认 === true;
      sessionCapability.readHistory = capability.可读历史 === true;
      sessionCapability.readOlder = capability.可读更早 === true;
      sessionCapability.edit = capability.可编辑 === true;
      sessionCapability.regenerate = capability.可重生成 === true;
      sessionCapability.editRegenerate = capability.可编辑并重生成 === true;
      sessionCapability.historyRewind = capability.可原生回溯 === true;
      sessionCapability.listSessions = capability.可列会话 === true;
      sessionCapability.openSession = capability.可打开会话 === true;
      sessionCapability.branch = capability.可分支 === true;
      return sessionCapability.confirmed;
    }).catch(function (err) {
      if (!destroyed && mounted && op === ops && token === sessionCapability.seq) {
        sessionCapability.loaded = true;
        sessionCapability.confirmed = false;
        sessionCapability.reason = '能力读取失败：' + errorText(err) + '；本页保持只读。';
      }
      return false;
    }).then(function (ok) {
      if (op === ops && token === sessionCapability.seq) {
        sessionCapability.loading = false;
        sessionCapability.inflight = null;
        render();
        refreshReplyActionMounts();
        syncEntry();
      }
      return ok;
    });
    sessionCapability.inflight = p;
    return p;
  }

  function render() {
    if (!ui) return;
    ui.live.textContent = liveText;
    if (ui.capabilityText) ui.capabilityText.textContent = sessionCapabilitySummary();
    ui.sessionText.textContent = view.loaded
      ? '会话：' + (view.sessionId == null ? '（未提供）' : String(view.sessionId))
      : '尚未读取会话消息';
    ui.generationText.textContent = genError
      ? '生成状态暂时读取失败；不会据此伪造停止状态。'
      : (isGenerating() ? '状态：生成中' : '状态：未在生成');
    ui.stateError.textContent = stateError;
    ui.modelError.textContent = modelError;
    ui.refreshState.disabled = stateLoading || !!actionBusy || !!sessionBusy;
    ui.refreshState.textContent = stateLoading ? '读取中…' : '刷新消息';

    var stopState = stopAvailability();
    ui.stopButton.hidden = !(genActive === true && genIdentity &&
      genIdentitySessionId === currentViewSessionId());
    ui.stopButton.disabled = stopBusy || !!sessionBusy || !stopState.ok;
    ui.stopButton.textContent = stopBusy ? '停止中…' : '停止生成';

    var hostReply = hostMode && !hostInBattle()
      ? resolveContainer(lastReplyRef)
      : null;
    ui.inlineRegenerateButton.hidden = entryOn || !hostReply || isGenerating() ||
      (view.loaded && !view.assistant) || !canUseSessionCapability('regenerate');
    ui.inlineRegenerateButton.disabled = !!actionBusy || stopBusy || !!sessionBusy ||
      stateLoading || !!stateError || isGenerating() || !ops ||
      typeof ops.重生成 !== 'function' || !canUseSessionCapability('regenerate');

    renderMessage('user');
    renderMessage('assistant');
    renderModelCurrent();

    var selection = selectedModel();
    var selectionEnabled = !!(selection &&
      selection.config.enabled !== false && selection.model.enabled !== false);
    ui.applyModel.disabled = !!actionBusy || stopBusy || !!sessionBusy || modelLoading ||
      isGenerating() || !selectionEnabled || !ops || typeof ops.选择模型 !== 'function';
    ui.applyModel.textContent = actionBusy === 'model' ? '选择中…' : '应用模型';
    ui.refreshModels.disabled = modelLoading || !!actionBusy || !!sessionBusy;
    ui.refreshModels.textContent = modelLoading ? '读取中…' : '刷新模型';
    ui.configSelect.disabled = modelLoading || actionBusy === 'model';
    ui.modelSelect.disabled = modelLoading || actionBusy === 'model';
    ui.effortSelect.disabled = modelLoading || actionBusy === 'model';
    renderSessions();
    renderSave();
    renderHistory();
    refreshReplyActionMounts();
    syncEntry();
  }

  function renderMessage(kind) {
    var part = ui[kind];
    var msg = view[kind];
    var d = drafts[kind];
    var value = msg && d ? d.text : '';
    if (part.area.value !== value) part.area.value = value;
    part.area.disabled = !msg;

    if (!msg || !d) {
      part.meta.textContent = '暂无可编辑的普通消息。';
    } else if (d.external) {
      part.meta.textContent = '服务器原文已有变化；本地草稿仍保留，请核对后再操作。';
    } else if (d.dirty) {
      part.meta.textContent = '有尚未保存的本地草稿。';
    } else if (msg.编辑正文模式 !== '源正文' && msg.编辑正文原因) {
      part.meta.textContent = '无法分离展示前缀：' + msg.编辑正文原因;
    } else if (msg.编辑正文模式 === '源正文' && msg.编辑文本 !== msg.text) {
      part.meta.textContent = '角色扮演展示前缀由宿主投影；编辑框只显示正文，保存不会重复前缀。';
    } else {
      part.meta.textContent = '仅保存不会触发重生成。';
    }

    var dangerous = !!actionBusy || stopBusy || !!sessionBusy || stateLoading ||
      !!stateError || isGenerating() || !view.loaded;
    var missing = !msg || !d || !sameId(msg.id, d && d.id);
    part.save.disabled = dangerous || missing || !d || !d.dirty ||
      !canUseSessionCapability('edit') || !ops || typeof ops.编辑 !== 'function' ||
      (msg && msg.编辑正文模式 !== '源正文' && !!msg.编辑正文原因);

    if (kind === 'user') {
      part.regenerate.disabled = dangerous || missing || !msg.canRegenerate || !ops ||
        typeof ops.编辑并重生成 !== 'function' ||
        !canUseSessionCapability('editRegenerate');
    } else {
      part.regenerate.disabled = dangerous || missing || !d || d.dirty ||
        !canUseSessionCapability('regenerate') || !ops ||
        typeof ops.重生成 !== 'function';
      part.regenerate.title = d && d.dirty ? '请先仅保存编辑，或放弃草稿后再重生成' : '';
    }
  }

  function historyDangerous() {
    return !!actionBusy || stopBusy || !!sessionBusy || stateLoading ||
      !!stateError || isGenerating() || hostInBattle() || !view.loaded;
  }

  /* 历史原线保护：只认宿主当前会话原始消息列表的最后一条稳定消息。
     该字段由 ops.状态() 的末尾消息契约给出；不能用页内最后一条、
     最新可编辑、view.user/view.assistant 或正文/时间比较代替。
     缺末尾证据、目标不是整条会话最后一条、或处于生成中/缺可写证据时失败关闭。 */
  function stableMessageKey(item, sessionId) {
    if (!item || item.id == null || sessionId == null) return '';
    if (item.稳定键 != null && String(item.稳定键).trim()) {
      return String(item.稳定键);
    }
    return String(sessionId) + '\u0000' + String(item.id);
  }

  function tailWriteTarget(id, role) {
    if (id == null || !String(id).trim()) return false;
    if (!view.loaded || view.sessionId == null || !view.tail) return false;
    if (role !== 'user' && role !== 'assistant') return false;
    if (view.tail.可写 !== true) return false;
    if (view.tail.会话id == null || !sameId(view.tail.会话id, view.sessionId)) return false;
    return view.tail.id != null && sameId(view.tail.id, id) &&
      sameId(view.tail.角色, role);
  }

  function historyRewindTarget(item, action) {
    return sessionCapability.confirmed && sessionCapability.historyRewind && view.loaded &&
      view.tail && view.tail.id && item?.可原生回溯 === true &&
      ((action === 'editRegen' && item.角色 === 'user') ||
       (action === 'regenerate' && item.角色 === 'assistant'));
  }

  function historyWriteBlockedText() {
    return '这是一条历史消息，在原会话编辑或重新生成会替换后续内容。' + branchCopyHelp;
  }

  function resetHistoryState() {
    history = {
      items: [],
      beforeSequence: null,
      hasMore: false,
      loaded: false,
      loading: false,
      error: '',
      seq: history.seq + 1
    };
    historySelected = null;
    historyDraft = null;
    historyConfirm = null;
    historyBusy = '';
    historyMode = 'edit';
    branchSelectedId = null;
    historyRenderKey = '';
    entryOn = false;
    historyLocateOpen = false;
    syncEntry();
  }

  function resetBranchCapability() {
    branchCapability.seq += 1;
    branchCapability.loaded = false;
    branchCapability.loading = false;
    branchCapability.available = false;
    branchCapability.reason = '';
    branchCapability.inflight = null;
  }

  function loadBranchCapability(force) {
    if (destroyed || !ops || typeof ops.分支能力 !== 'function' ||
        typeof ops.分支 !== 'function') {
      resetBranchCapability();
      return Promise.resolve(false);
    }
    if (branchCapability.inflight) return branchCapability.inflight;
    if (branchCapability.loaded && !force) return Promise.resolve(branchCapability.available);
    var op = ops;
    var token = ++branchCapability.seq;
    branchCapability.loading = true;
    branchCapability.loaded = false;
    branchCapability.available = false;
    branchCapability.reason = '';
    renderHistory();
    var p = Promise.resolve().then(function () {
      return op.分支能力.call(op);
    }).then(function (capability) {
      if (destroyed || op !== ops || token !== branchCapability.seq) return false;
      branchCapability.loaded = true;
      branchCapability.available = !!(capability && capability.可用 === true);
      branchCapability.reason = capability && capability.原因 ? String(capability.原因) : '';
      return branchCapability.available;
    }).catch(function (err) {
      if (!destroyed && op === ops && token === branchCapability.seq) {
        branchCapability.loaded = true;
        branchCapability.available = false;
        branchCapability.reason = errorText(err);
      }
      return false;
    }).then(function (ok) {
      if (op === ops && token === branchCapability.seq) {
        branchCapability.loading = false;
        branchCapability.inflight = null;
        renderHistory();
      }
      return ok;
    });
    branchCapability.inflight = p;
    return p;
  }

  function runBranch() {
    if (historyMode !== 'branch' || historyBusy || history.loading ||
        historyDangerous() || !branchCapability.available) return;
    var item = findHistoryItem(branchSelectedId);
    if (!item || item.可分支 !== true) {
      history.error = '请先在当前列表中选中一条可分支消息。';
      renderHistory();
      return;
    }
    var op = ops;
    if (!op || typeof op.分支 !== 'function') return;
    var sessionId = view.sessionId;
    var id = item.id;
    var 条 = item.序号 == null ? '选中消息' : ('第 ' + item.序号 + ' 条消息');
    historyBusy = 'branch';
    historyConfirm = null;
    history.error = '';
    historyRenderKey = '';
    liveText = '正在从' + 条 + '创建分支…';
    render();
    renderHistory();

    Promise.resolve().then(function () {
      return refreshState();
    }).then(function (ok) {
      if (!ok || destroyed || op !== ops) throw new Error('无法确认当前会话，分支未创建');
      if (!sameId(sessionId, view.sessionId)) {
        throw new Error('会话已切换，旧消息 id 未使用；请重新选择分支位置');
      }
      /* 只提交一次；失败时保留错误，不自动重试。 */
      return op.分支.call(op, id);
    }).then(function (result) {
      if (op !== ops || destroyed) return false;
      var newId = result && result.会话id != null
        ? result.会话id
        : (result && result.新会话id != null ? result.新会话id : null);
      historyMode = 'edit';
      branchSelectedId = null;
      historySelected = null;
      historyDraft = null;
      historyConfirm = null;
      historyRenderKey = '';
      return Promise.all([loadHistory(true), refreshState()]).then(function () {
        if (op !== ops || destroyed) return;
        liveText = '已从' + 条 + '创建并打开新分支；原对话保留，新会话与历史消息已回读。' +
          (newId != null ? ('新会话 id：' + String(newId) + '。') : '');
      });
    }).catch(function (err) {
      if (op === ops && !destroyed) liveText = '创建分支失败：' + errorText(err);
      return false;
    }).then(function () {
      if (op === ops && !destroyed) {
        historyBusy = '';
        render();
        renderHistory();
      }
    });
  }

  function toggleBranchMode() {
    if (historyBusy || history.loading || historyDangerous() ||
        !branchCapability.available) return;
    historyMode = historyMode === 'branch' ? 'edit' : 'branch';
    historySelected = null;
    historyDraft = null;
    historyConfirm = null;
    branchSelectedId = null;
    history.error = '';
    historyRenderKey = '';
    if (history.loaded) loadHistory(true);
    else renderHistory();
  }

  function findHistoryItem(id) {
    for (var i = 0; i < history.items.length; i += 1) {
      if (sameId(history.items[i].id, id)) return history.items[i];
    }
    return null;
  }

  function findMessageNode(id) {
    if (id == null || !doc.body) return null;
    var nodes = doc.body.querySelectorAll('[data-message-id]');
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (el.closest && el.closest('.wsm-panel')) continue;
      if (!isMessageActionNode(el)) continue;
      if (sameId(messageIdFromNode(el), id)) return el;
    }
    return null;
  }

  function hasMountedReplyActions() {
    if (!doc.body) return false;
    var bars = doc.body.querySelectorAll('.ai-reply-actions');
    for (var i = 0; i < bars.length; i += 1) {
      if (bars[i].closest && bars[i].closest('.wsm-panel')) continue;
      if (bars[i].closest && bars[i].closest('.hide,[hidden]')) continue;
      if (bars[i].querySelector('button')) return true;
    }
    return false;
  }

  /* K3.1 去重菜单：单编辑器挂到可操作消息后，隐藏重复的最新消息区和
     常驻长列表；旧卡/旧宿主没有逐条入口时 entryOn 保持 false，原入口保留。 */
  function syncEntry() {
    if (!ui) return;
    /* Gal 设置里的入口经过真实面板接线确认后，才收起底栏重复入口。 */
    var galEntry = doc.documentElement && doc.documentElement.getAttribute('data-electheme') === 'gal';
    ui.menuButton.hidden = !!(galEntry && win.__Gal设置会话入口可用 === true && typeof exported.打开 === 'function');
    entryOn = hasMountedReplyActions();
    if (ui.user && ui.user.section) ui.user.section.hidden = entryOn;
    if (ui.assistant && ui.assistant.section) ui.assistant.section.hidden = entryOn;
    if (ui.inlineRegenerateButton) {
      if (entryOn) ui.inlineRegenerateButton.hidden = true;
    }
    if (ui.historyList) {
      ui.historyList.hidden = entryOn && !historyLocateOpen;
    }
    if (ui.locateHistory) {
      ui.locateHistory.hidden = !entryOn;
      ui.locateHistory.textContent = historyLocateOpen ? '收起历史定位' : '历史阅读定位';
      ui.locateHistory.setAttribute('aria-pressed', historyLocateOpen ? 'true' : 'false');
    }
  }

  function entryEditorMounted(target, entry) {
    entryOn = !!(target && entry && target.isConnected && target.contains(entry));
    syncEntry();
  }

  function entryEditorLost() {
    entryOn = false;
    syncEntry();
  }

  function entryEditorSelected() {
    if (!entryOn || !ui || !ui.historyArea || ui.historyArea.disabled) return;
    try { ui.historyArea.focus(); } catch (_) {}
  }

  function toggleHistoryLocate() {
    if (!entryOn) return;
    historyLocateOpen = !historyLocateOpen;
    syncEntry();
    if (historyLocateOpen && ui && ui.historyList) {
      var sel = historyMode === 'branch' ? branchSelectedId : (historySelected && historySelected.id);
      var nodes = ui.historyList.querySelectorAll('[data-message-id]');
      for (var i = 0; i < nodes.length; i += 1) {
        if (sel != null && sameId(nodes[i].getAttribute('data-message-id'), sel)) {
          try { nodes[i].scrollIntoView({ block: 'nearest' }); } catch (_) {}
          break;
        }
      }
    }
  }

  function historyPreview(text) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return s.length > 80 ? s.slice(0, 80) + '…' : s;
  }

  /* G01：有原始轨迹证明时，编辑框只放正文；展示前缀由宿主投影，保存时不再猜。 */
  function 编辑文本(item) {
    if (!item) return '';
    return typeof item.编辑文本 === 'string'
      ? item.编辑文本 : String(item.文本 == null ? '' : item.文本);
  }

  function 源正文模式(item) {
    return !!item && item.编辑正文模式 === '源正文';
  }

  function 显示原文(item) {
    return item && item.文本 != null ? String(item.文本) : '';
  }

  function mergeHistoryItems(pageItems, existing) {
    var list = Array.isArray(pageItems) ? pageItems : [];
    if (!existing || !existing.length) return list.slice();
    var 页有 = {};
    var i;
    for (i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].id != null) 页有[String(list[i].id)] = true;
    }
    var 已覆盖 = true;
    for (i = 0; i < existing.length; i += 1) {
      if (!页有[String(existing[i].id)]) {
        已覆盖 = false;
        break;
      }
    }
    if (已覆盖) return list.slice();
    /* 扩展窗口可能覆盖已加载项；同稳定 id 以当前页的新内容为准。 */
    var 合并 = list.slice();
    for (i = 0; i < existing.length; i += 1) {
      if (existing[i] && existing[i].id != null && !页有[String(existing[i].id)]) {
        合并.push(existing[i]);
      }
    }
    return 合并;
  }

  function reconcileHistorySelection() {
    if (!historySelected) {
      historyDraft = null;
      historyConfirm = null;
      return;
    }
    var item = findHistoryItem(historySelected.id);
    if (!item || !item.可编辑) {
      /* 过滤掉不可编辑消息后，不保留过期选中项、草稿或确认操作。 */
      historySelected = null;
      historyDraft = null;
      historyConfirm = null;
      return;
    }
    historySelected = {
      id: item.id,
      角色: item.角色,
      序号: item.序号,
      可编辑: item.可编辑,
      可原生回溯: item.可原生回溯,
      编辑正文模式: 源正文模式(item) ? '源正文' : '展示兼容',
      编辑正文原因: item.编辑正文原因 || ''
    };
    var text = 编辑文本(item);
    var sourceText = 显示原文(item);
    if (!historyDraft || !sameId(historyDraft.id, item.id)) {
      historyDraft = {
        id: item.id,
        original: text,
        text: text,
        displayOriginal: sourceText,
        dirty: false,
        external: false
      };
    } else if (!historyDraft.dirty) {
      historyDraft.original = text;
      historyDraft.text = text;
      historyDraft.displayOriginal = sourceText;
      historyDraft.external = false;
    } else if (historyDraft.original !== text || historyDraft.displayOriginal !== sourceText) {
      historyDraft.original = text;
      historyDraft.displayOriginal = sourceText;
      historyDraft.dirty = historyDraft.text !== text;
      historyDraft.external = historyDraft.dirty;
    }
  }

  function waitHistoryIdle() {
    if (!history.loading) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var tries = 0;
      function poll() {
        if (destroyed) return resolve(false);
        if (!history.loading) return resolve(true);
        if (tries++ > 150) return resolve(false);
        setTimeout(poll, 20);
      }
      poll();
    });
  }

  function loadHistory(reset) {
    if (destroyed || !ops) return Promise.resolve(false);
    if (!canUseSessionCapability('readHistory')) {
      history.error = legacySessionCapability()
        ? '旧版宿主桥未确认历史读取能力；请打开宿主菜单查看，本页保持只读。'
        : '宿主尚未确认可读历史，本页不会请求或伪造历史消息。';
      renderHistory();
      return Promise.resolve(false);
    }
    if (typeof ops.消息页 !== 'function') {
      history.error = '当前接口不提供历史消息分页。';
      renderHistory();
      return Promise.resolve(false);
    }
    if (history.loading) return Promise.resolve(false);
    if (!reset && !canUseSessionCapability('readOlder')) {
      history.error = '宿主未确认可读取更早消息；请使用宿主菜单，或刷新已确认的历史范围。';
      renderHistory();
      return Promise.resolve(false);
    }
    if (!reset && (!history.hasMore || history.beforeSequence == null)) {
      if (history.loaded) history.error = '已经到最早，没有更多可加载的消息。';
      renderHistory();
      return Promise.resolve(false);
    }
    var op = ops;
    var token = history.seq + 1;
    history.seq = token;
    var cursor = reset ? null : history.beforeSequence;
    var sessionAtStart = view.loaded ? view.sessionId : null;
    history.loading = true;
    if (reset) history.error = '';
    render();
    renderHistory();
    return Promise.resolve().then(function () {
      return op.消息页.call(op, cursor);
    }).then(function (page) {
      if (destroyed || token !== history.seq || op !== ops) return false;
      if (!page || !Array.isArray(page.items)) throw new Error('历史消息格式无效');
      if (sessionAtStart != null && page.会话id != null &&
          !sameId(page.会话id, sessionAtStart)) {
        throw new Error('会话已切换，已丢弃旧分页结果');
      }
      /* 编辑列表保持原有过滤；分支列表独立使用原始 rows 的可分支资格，
         因而能包含受保护剧情消息。游标与 hasMore 仍取原始分页结果。 */
      var branchPage = historyMode === 'branch';
      var eligibleItems = page.items.filter(function (item) {
        return !!(item && (branchPage ? item.可分支 === true : item.可编辑 === true));
      });
      /* 扩展窗口里明确失去当前模式资格的稳定 id 必须移除旧条目。 */
      var 不合格 = {};
      for (var i = 0; i < page.items.length; i += 1) {
        var pageItem = page.items[i];
        if (pageItem && pageItem.id != null &&
            (branchPage ? pageItem.可分支 !== true : pageItem.可编辑 !== true)) {
          不合格[String(pageItem.id)] = true;
        }
      }
      var existingItems = reset ? [] : history.items.filter(function (item) {
        return !(item && item.id != null && 不合格[String(item.id)]);
      });
      history.items = mergeHistoryItems(eligibleItems, existingItems);
      history.beforeSequence = page.beforeSequence != null ? page.beforeSequence : null;
      history.hasMore = !!page.hasMore;
      history.loaded = true;
      history.error = '';
      if (branchPage) {
        if (branchSelectedId != null && !findHistoryItem(branchSelectedId)) {
          branchSelectedId = null;
        }
      } else {
        reconcileHistorySelection();
      }
      historyRenderKey = '';
      return true;
    }).catch(function (err) {
      if (!destroyed && token === history.seq && op === ops) {
        history.error = '历史消息读取失败：' + errorText(err);
      }
      return false;
    }).then(function (ok) {
      if (token === history.seq && op === ops) {
        history.loading = false;
        render();
        renderHistory();
      }
      return ok;
    });
  }

  function selectHistoryMessage(id) {
    if (historyDangerous() || history.loading || historyBusy) return;
    if (historyMode === 'branch') {
      var branchItem = findHistoryItem(id);
      if (!branchItem || branchItem.可分支 !== true || !branchCapability.available) return;
      branchSelectedId = branchItem.id;
      history.error = '';
      historyRenderKey = '';
      renderHistory();
      syncEntry();
      if (ui && ui.branchConfirm && !ui.branchConfirm.hidden &&
          !ui.branchConfirm.disabled &&
          (!ui.branchConfirmRow || !ui.branchConfirmRow.hidden) &&
          ui.branchConfirm.getClientRects().length) {
        try { ui.branchConfirm.focus(); } catch (_) {}
      }
      return;
    }
    var item = findHistoryItem(id);
    if (!item) {
      history.error = '该消息已不在当前已加载范围，请刷新或继续向前分页。';
      renderHistory();
      return;
    }
    historySelected = {
      id: item.id,
      角色: item.角色,
      序号: item.序号,
      可编辑: item.可编辑,
      可原生回溯: item.可原生回溯,
      编辑正文模式: 源正文模式(item) ? '源正文' : '展示兼容',
      编辑正文原因: item.编辑正文原因 || ''
    };
    var text = 编辑文本(item);
    historyDraft = {
      id: item.id,
      original: text,
      text: text,
      displayOriginal: 显示原文(item),
      dirty: false,
      external: false
    };
    historyConfirm = null;
    history.error = '';
    historyRenderKey = '';
    render();
    renderHistory();
    syncEntry();
    entryEditorSelected();
    if (ui && ui.historyArea && !ui.historyArea.disabled) {
      try { ui.historyArea.focus(); } catch (_) {}
    }
  }

  function cancelHistorySelection() {
    historySelected = null;
    historyDraft = null;
    historyConfirm = null;
    historyRenderKey = '';
    entryOn = false;
    historyLocateOpen = false;
    render();
    syncEntry();
    renderHistory();
    if (ui && ui.historyList) {
      var first = ui.historyList.querySelector('button.wsm-action');
      if (first && !first.disabled) {
        try { first.focus(); } catch (_) {}
      }
    }
  }

  function requestHistoryAction(action) {
    if (historyDangerous() || history.loading || historyBusy) return;
    var capabilityName = action === 'save'
      ? 'edit'
      : (action === 'regenerate' ? 'regenerate' : 'editRegenerate');
    if (!canUseSessionCapability(capabilityName)) {
      history.error = legacySessionCapability()
        ? '旧版宿主桥未提供会话能力确认；请打开宿主菜单操作，本页不会提交。'
        : '宿主未确认这项操作能力，本页不会提交。';
      renderHistory();
      return;
    }
    var selected = historySelected;
    var draft = historyDraft;
    if (!selected || !draft || !sameId(selected.id, draft.id)) return;
    if (!selected.可编辑 && !historyRewindTarget(selected, action)) return;
    if (action === 'save' && !draft.dirty) return;
    if (action === 'save' && selected.编辑正文模式 !== '源正文' && selected.编辑正文原因) {
      history.error = '无法分离展示前缀：' + selected.编辑正文原因;
      historyConfirm = null;
      historyRenderKey = '';
      renderHistory();
      return;
    }
    var item = findHistoryItem(selected.id);
    if (!item || !sameId(item.角色, selected.角色)) {
      history.error = '目标消息身份已变化，未执行任何写操作；请重新选择。';
      historyConfirm = null;
      historyRenderKey = '';
      renderHistory();
      return;
    }
    var rewind = !tailWriteTarget(selected.id, selected.角色) && historyRewindTarget(item, action);
    if (!tailWriteTarget(selected.id, selected.角色) && !rewind) {
      history.error = historyWriteBlockedText();
      historyConfirm = null;
      historyRenderKey = '';
      renderHistory();
      return;
    }
    var 条 = selected.序号 == null ? '这条' : ('第 ' + selected.序号 + ' 条');
    var prompt;
    if (action === 'save') {
      prompt = '保存编辑会改写' + 条 + '消息的正文，不会自动重新生成它之后的消息；若后续内容依赖该条，可能出现不一致。确认保存？';
    } else if (action === 'regenerate') {
      prompt = '将从' + 条 + '剧情消息重新生成。宿主会按正式流程处理该轮及其后续，可能改变或替换后面的回复；结果以回读为准。确认重新生成？';
    } else {
      prompt = '将改写' + 条 + '玩家消息并从该处重新生成。宿主会按正式流程处理该轮及其后续，可能改变或替换后面的回复；结果以回读为准。确认编辑并重生成？';
    }
    historyConfirm = {
      action: action,
      id: selected.id,
      角色: selected.角色,
      会话id: view.sessionId,
      稳定键: stableMessageKey(item, view.sessionId),
      newText: draft.text,
      回溯: rewind ? { 允许: true, 会话id: view.sessionId, 末条: view.tail.id } : null,
      prompt: rewind ? prompt + ' ' + branchCopyHelp : prompt
    };
    historyRenderKey = '';
    renderHistory();
  }

  function runHistoryAction() {
    var task = historyConfirm;
    if (!task || historyBusy || historyDangerous()) return;
    var capabilityName = task.action === 'save'
      ? 'edit'
      : (task.action === 'regenerate' ? 'regenerate' : 'editRegenerate');
    if (!canUseSessionCapability(capabilityName)) {
      history.error = 'ElecKoi 目前未确认可执行这项历史操作，本页未作修改。' + branchCopyHelp;
      renderHistory();
      return;
    }
    var selected = historySelected;
    if (!selected || !sameId(selected.id, task.id)) return;
    var op = ops;
    if (!op) return;
    var method = task.action === 'save'
      ? '编辑指定'
      : (task.action === 'regenerate' ? '重生成指定' : '编辑并重生成指定');
    if (typeof op[method] !== 'function') return;
    var sessionId = view.sessionId;
    var id = task.id;
    var text = task.newText;
    var action = task.action;
    historyBusy = action;
    historyConfirm = null;
    historyRenderKey = '';
    liveText = '';
    render();
    renderHistory();

    Promise.resolve().then(function () {
      return refreshState();
    }).then(function (ok) {
      if (!ok || destroyed || op !== ops) throw new Error('无法确认当前会话，操作未执行');
      if (!sameId(sessionId, view.sessionId)) {
        throw new Error('会话已切换，旧消息 id 未使用；请核对最新内容');
      }
      if (isGenerating()) {
        throw new Error('当前正在生成，未执行历史写操作；请停止生成后再试。');
      }
      if (task.会话id == null || !sameId(task.会话id, view.sessionId)) {
        throw new Error('会话已切换，旧消息 id 未使用；请重新选择。');
      }
      var current = findHistoryItem(id);
      if (!current || (current.可编辑 !== true && !historyRewindTarget(current, action)) || !task.角色 ||
          !sameId(current.角色, task.角色) ||
          (current.会话id != null && !sameId(current.会话id, view.sessionId)) ||
          (task.稳定键 && stableMessageKey(current, view.sessionId) !== task.稳定键)) {
        throw new Error('目标消息身份已变化，未执行任何写操作；请重新选择。');
      }
      if ((action === 'regenerate' && task.角色 !== 'assistant') ||
          (action === 'editRegen' && task.角色 !== 'user')) {
        throw new Error('目标消息角色与操作不一致，未执行任何写操作。');
      }
      if (task.回溯 ? !historyRewindTarget(current, action) || !sameId(view.tail.id, task.回溯.末条)
                    : !tailWriteTarget(id, task.角色)) {
        history.error = historyWriteBlockedText();
        throw new Error(historyWriteBlockedText());
      }
      if (!canUseSessionCapability(capabilityName)) {
        throw new Error('刷新后，ElecKoi 未确认可执行这项历史操作，本次操作已停止。' + branchCopyHelp);
      }
      if (action === 'regenerate') return op.重生成指定.call(op, id, task.回溯);
      if (method === '编辑指定') {
        return op.编辑指定.call(op, id, text,
          selected && selected.编辑正文模式 === '源正文' ? { 正文: true } : { 展示: true });
      }
      return op[method].call(op, id, text, task.回溯);
    }).then(function () {
      if (op !== ops || destroyed) return false;
      liveText = action === 'save'
        ? '编辑操作已完成，正在回读历史消息。'
        : '重生成操作已提交，正在回读历史消息。';
      if (action === 'save' && historyDraft && historySelected &&
          sameId(historyDraft.id, id)) {
        historyDraft.original = text;
        historyDraft.text = text;
        historyDraft.dirty = false;
        historyDraft.external = false;
      }
      return Promise.all([loadHistory(true), refreshState()]);
    }).catch(function (err) {
      if (op === ops && !destroyed) liveText = '操作失败：' + errorText(err);
      return false;
    }).then(function () {
      if (op === ops && !destroyed) {
        historyBusy = '';
        render();
        renderHistory();
      }
      if (action !== 'save') pollGeneration(true);
    });
  }

  function renderHistory() {
    if (!ui || !ui.historyList) return;
    var branchMode = historyMode === 'branch' && branchCapability.available;
    if (historyMode === 'branch' && !branchMode) {
      historyMode = 'edit';
      branchSelectedId = null;
      historySelected = null;
      historyDraft = null;
      historyConfirm = null;
      historyRenderKey = '';
    }
    var dangerous = historyDangerous() || history.loading || !!historyBusy;
    var supports = !!ops && typeof ops.消息页 === 'function';
    if (ui.branchMode) {
      ui.branchMode.hidden = !branchCapability.available;
      ui.branchMode.disabled = dangerous || !branchCapability.available;
      ui.branchMode.textContent = branchMode ? '返回消息编辑' : '从消息分支';
      ui.branchMode.setAttribute('aria-pressed', branchMode ? 'true' : 'false');
    }
    if (ui.historyList) {
      ui.historyList.setAttribute(
        'aria-label',
        branchMode ? '可分支消息，可点按选择' : '历史消息，可点按选择'
      );
    }
    if (ui.historyMeta) {
      var selected = branchMode ? findHistoryItem(branchSelectedId) : historySelected;
      var 选中 = selected
        ? '；已选中' + (selected.序号 == null
          ? '一条消息'
          : ('第 ' + selected.序号 + ' 条')) +
          '（' + (selected.角色 === 'user' ? '玩家' : '剧情') + '）'
        : '；未选中消息';
      ui.historyMeta.textContent = !supports
        ? '当前接口不提供历史消息分页。'
        : (history.loading
          ? '正在读取历史消息…'
          : (history.loaded
            ? (branchMode ? '分支模式：原对话保留；已加载 ' : '已加载 ') +
              history.items.length + ' 条；' +
              (history.hasMore ? '更早消息可继续向前翻页' : '已到最早') + 选中
            : (branchMode ? '尚未读取可分支消息' : '尚未读取历史消息') + 选中));
    }
    if (ui.historyError) ui.historyError.textContent = history.error;
    if (ui.refreshHistory) {
      ui.refreshHistory.disabled = dangerous || !supports;
      ui.refreshHistory.textContent = history.loading ? '读取中…' : '刷新历史';
    }
    if (ui.loadOlder) {
      ui.loadOlder.disabled = dangerous || !supports || !history.hasMore ||
        history.beforeSequence == null;
      ui.loadOlder.textContent = history.loading && history.loaded
        ? '读取更早…'
        : '加载更早消息';
    }
    var ids = [];
    for (var i = 0; i < history.items.length; i += 1) {
      ids.push(String(history.items[i].id));
    }
    var selectedId = branchMode
      ? branchSelectedId
      : (historySelected ? historySelected.id : null);
    var key = (branchMode ? 'branch' : 'edit') + '#' +
      (dangerous ? 'danger' : 'ready') + '#' + ids.join('\u0001') + '#' +
      (selectedId == null ? '' : String(selectedId)) + '#' +
      (historyConfirm ? historyConfirm.action + ':' + historyConfirm.id : '');
    if (key !== historyRenderKey) {
      historyRenderKey = key;
      rebuildHistoryList();
    } else {
      updateHistoryButtons(dangerous);
    }
    renderHistoryEditor();
    syncEntry();
  }

  function rebuildHistoryList() {
    if (!ui || !ui.historyList) return;
    var list = ui.historyList;
    list.textContent = '';
    var branchMode = historyMode === 'branch' && branchCapability.available;
    if (ui.historyEditSection) {
      ui.historyEditSection.hidden = branchMode
        ? branchSelectedId == null
        : !historySelected;
    }
    if (!history.items.length) {
      list.appendChild(node(
        'p',
        'wsm-meta',
        history.loaded
          ? (history.hasMore
            ? '本页没有可编辑消息，可加载更早消息。含附件、未完成或带内部标记的消息不会进入编辑列表。'
            : '当前没有可编辑消息。含附件、未完成或带内部标记的消息不会进入编辑列表。')
          : '尚未读取历史消息。'
      ));
      return;
    }
    var dangerous = historyDangerous() || history.loading || !!historyBusy;
    for (var i = 0; i < history.items.length; i += 1) {
      var item = history.items[i];
      var isSel = branchMode
        ? branchSelectedId != null && sameId(branchSelectedId, item.id)
        : historySelected && sameId(historySelected.id, item.id);
      var card = node('div', 'wsm-history-item' + (isSel ? ' wsm-current' : ''));
      card.setAttribute('role', 'listitem');
      card.setAttribute('data-message-id', String(item.id));
      var label = (item.角色 === 'user' ? '玩家' : '剧情') +
        (item.序号 == null ? '' : ' · 第 ' + item.序号 + ' 条');
      var preview = (historyPreview(item.文本) || '').replace(/^<FINAL>/, '') || '（空）';
      var btn = makeButton('', 'wsm-action wsm-history-button');
      btn.appendChild(node('span', 'wsm-history-role', label));
      btn.appendChild(node('span', 'wsm-history-preview', preview));
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.title = '选择这条消息；按稳定消息 id 操作，刷新后选择不漂移';
      btn.disabled = dangerous;
      btn.addEventListener('click', (function (targetId) {
        return function () { selectHistoryMessage(targetId); };
      })(item.id), false);
      card.appendChild(btn);
      list.appendChild(card);
    }
  }

  function updateHistoryButtons(dangerous) {
    if (!ui || !ui.historyList) return;
    var btns = ui.historyList.querySelectorAll('button.wsm-action');
    for (var i = 0; i < btns.length; i += 1) btns[i].disabled = dangerous;
  }

  function renderHistoryEditor() {
    if (!ui || !ui.historyEditSection) return;
    var dangerous = historyDangerous() || history.loading || !!historyBusy;
    var branchMode = historyMode === 'branch' && branchCapability.available;
    var branchItem = branchMode ? findHistoryItem(branchSelectedId) : null;
    ui.historyEditSection.hidden = branchMode ? !branchItem : !historySelected;
    if (ui.historyEditTitle) {
      ui.historyEditTitle.textContent = branchMode ? '创建新分支' : '选中消息';
    }
    if (ui.branchConfirmRow) {
      ui.branchConfirmRow.hidden = !branchMode || !branchItem ||
        !branchCapability.available;
      ui.branchConfirm.disabled = dangerous || !branchItem ||
        !branchCapability.available || !ops || typeof ops.分支 !== 'function';
      ui.branchConfirm.textContent = historyBusy === 'branch'
        ? '创建中…'
        : '确认创建并打开新分支';
    }
    if (ui.historyField) ui.historyField.hidden = branchMode;
    if (ui.historyActions) ui.historyActions.hidden = branchMode;
    ui.historyConfirmText.hidden = true;
    ui.historyConfirmRow.hidden = true;
    if (branchMode) {
      if (ui.historyArea) {
        if (ui.historyArea.value !== '') ui.historyArea.value = '';
        ui.historyArea.disabled = true;
      }
      ui.historySave.disabled = true;
      ui.historyRegen.disabled = true;
      ui.historyEditRegen.disabled = true;
      ui.historyCancel.disabled = true;
      ui.historySelectMeta.textContent = !branchItem
        ? '未选中可分支消息。点按上方任意一条后，可确认创建并打开新分支。'
        : '将从' + (branchItem.序号 == null ? '选中消息' : ('第 ' + branchItem.序号 + ' 条消息')) +
          '创建并打开新分支；原对话保留。只提交一次，创建结果会在操作区明确显示。';
      return;
    }
    var selected = historySelected;
    var draft = historyDraft;
    var safeTail = !!selected && tailWriteTarget(selected.id, selected.角色);
    var rewindUser = historyRewindTarget(selected, 'editRegen');
    var rewindAssistant = historyRewindTarget(selected, 'regenerate');
    var text = selected && draft && sameId(selected.id, draft.id) ? draft.text : '';
    if (ui.historyArea.value !== text) ui.historyArea.value = text;
    ui.historyArea.disabled = dangerous || !selected || !draft ||
      !sameId(selected.id, draft.id) || (!selected.可编辑 && !rewindUser && !rewindAssistant);
    ui.historyArea.readOnly = !!selected && !safeTail && !rewindUser;

    if (!selected) {
      ui.historySelectMeta.textContent = '未选中历史消息。点按上方任意一条即可编辑或重新生成。';
    } else if (!findHistoryItem(selected.id)) {
      ui.historySelectMeta.textContent = '这条消息暂未显示，请加载更早消息或刷新。';
    } else if (!safeTail) {
      ui.historySelectMeta.textContent = rewindUser || rewindAssistant
        ? '确认后从所选轮回溯并重新生成，原会话的后续内容会被替换。' + branchCopyHelp
        : historyWriteBlockedText();
    } else if (selected.编辑正文模式 !== '源正文' && selected.编辑正文原因) {
      ui.historySelectMeta.textContent = '无法分离展示前缀：' + selected.编辑正文原因;
    } else if (draft && draft.external) {
      ui.historySelectMeta.textContent = '这条消息的服务器原文已变化；本地草稿仍保留，请核对后再操作。';
    } else if (draft && draft.dirty) {
      ui.historySelectMeta.textContent = '有尚未保存的本地草稿。';
    } else if (!selected.可编辑) {
      ui.historySelectMeta.textContent = '这条消息不可编辑（含附件、未完成或带内部标记）。';
    } else if (selected.编辑正文模式 === '源正文' && draft &&
               draft.displayOriginal !== draft.original) {
      ui.historySelectMeta.textContent = '角色扮演展示前缀由宿主投影；编辑框只显示正文，保存不会重复前缀。';
    } else {
      ui.historySelectMeta.textContent = '仅保存不会触发重生成；重新生成会交给宿主按正式流程处理。';
    }

    var canSave = safeTail && !!selected && !!draft && sameId(selected.id, draft.id) &&
      selected.可编辑 && draft.dirty && !!ops && typeof ops.编辑指定 === 'function' &&
      canUseSessionCapability('edit') &&
      !(selected.编辑正文模式 !== '源正文' && selected.编辑正文原因);
    var canRegen = (rewindAssistant || (safeTail && !!selected && selected.可编辑 && selected.角色 === 'assistant')) &&
      !!ops && typeof ops.重生成指定 === 'function' &&
      canUseSessionCapability('regenerate');
    var canEditRegen = (rewindUser || (safeTail && !!selected && selected.可编辑 && selected.角色 === 'user')) &&
      !!ops && typeof ops.编辑并重生成指定 === 'function' &&
      canUseSessionCapability('editRegenerate');
    ui.historySave.disabled = dangerous || !canSave;
    ui.historyRegen.disabled = dangerous || !canRegen;
    ui.historyEditRegen.disabled = dangerous || !canEditRegen;
    ui.historyCancel.disabled = dangerous || !selected;

    var showConfirm = (safeTail || !!historyConfirm?.回溯) && !!historyConfirm && !!selected &&
      sameId(historyConfirm.id, selected.id) &&
      (historyConfirm.action !== 'save' || (draft && draft.dirty));
    ui.historyConfirmText.hidden = !showConfirm;
    ui.historyConfirmRow.hidden = !showConfirm;
    if (showConfirm) {
      ui.historyConfirmText.textContent = historyConfirm.prompt;
      var confirmCapability = historyConfirm.action === 'save'
        ? 'edit'
        : (historyConfirm.action === 'regenerate' ? 'regenerate' : 'editRegenerate');
      ui.historyConfirmYes.disabled = dangerous ||
        !(safeTail || historyRewindTarget(selected, historyConfirm.action)) ||
        !canUseSessionCapability(confirmCapability) ||
        (historyConfirm.action === 'save' && selected.编辑正文模式 !== '源正文' && !!selected.编辑正文原因);
      ui.historyConfirmNo.disabled = dangerous;
    }
  }

  function resolveSaveAdapter() {
    if (saveExplicit) return saveExplicit;
    if (saveAdapter) return saveAdapter;
    if (!sdk || !win.玩家存档 || typeof win.玩家存档.创建 !== 'function') return null;
    try {
      saveAdapter = win.玩家存档.创建({ api: sdk, 宿主: saveHost || null });
      saveError = '';
    } catch (e) {
      saveAdapter = null;
      saveError = '存档适配器不可用：' + errorText(e);
    }
    return saveAdapter;
  }

  function saveCapabilityText(adapter) {
    if (!adapter) return '当前页面没有加载存档适配器，不能在这里导出或读取存档。';
    var 能 = typeof adapter.能力 === 'function' ? adapter.能力() : null;
    if (!能) return '存档适配器已加载。';
    var 项 = [];
    项.push('变量' + (能.变量写 === 'setState' ? '可替换' : (能.变量写 === 'merge' ? '可合并' : '只读')));
    项.push(能.消息读 ? '消息可读' : '消息不可读');
    项.push(能.前情 ? '前情可整理' : '前情整理不可用');
    项.push(能.界面快照 ? '本机界面随档携带（需在战斗页恢复）' : '本机界面不可用');
    return '当前能力：' + 项.join(' · ');
  }

  function renderSave() {
    if (!ui || !ui.saveSection) return;
    var adapter = resolveSaveAdapter();
    var 有脚本 = !!(win.玩家存档 && typeof win.玩家存档.创建 === 'function');
    ui.saveSection.hidden = !adapter && !有脚本;
    if (!adapter) {
      ui.saveMeta.textContent = saveError || '当前页面没有可用的存档适配器。';
      ui.saveStatusText.textContent = saveStatus;
      ui.saveErrorText.textContent = saveError;
      ui.saveExport.disabled = true;
      ui.saveLoad.disabled = true;
      ui.saveHistory.disabled = true;
      ui.saveHistoryExport.disabled = true;
      return;
    }
    var busy = !!saveBusy || isGenerating();
    ui.saveMeta.textContent = saveCapabilityText(adapter);
    ui.saveStatusText.textContent = saveStatus;
    ui.saveErrorText.textContent = saveError;
    ui.saveExport.disabled = busy;
    ui.saveLoad.disabled = busy;
    ui.saveHistory.disabled = busy;
    ui.saveHistoryExport.disabled = busy || !saveSummary;
    ui.saveExport.textContent = saveBusy === 'export' ? '导出中…' : '导出当前存档';
    ui.saveLoad.textContent = saveBusy === 'import' ? '读档中…' : '从文件读档';
    ui.saveHistory.textContent = saveBusy === 'history' ? '整理中…' : '整理历史';
    if (saveSummary) {
      ui.saveOut.textContent = saveSummary;
      ui.saveOut.hidden = false;
    } else {
      ui.saveOut.textContent = '';
      ui.saveOut.hidden = true;
    }
  }

  function exportSave() {
    var adapter = resolveSaveAdapter();
    if (!adapter || saveBusy || isGenerating()) return;
    saveBusy = 'export';
    saveError = '';
    saveStatus = '';
    saveSummary = '';
    render();
    Promise.resolve().then(function () {
      return adapter.导出文件();
    }).then(function (结果) {
      if (!结果 || 结果.好 !== true) {
        throw new Error((结果 && 结果.限制 && 结果.限制.join('；')) || '导出没有写出文件');
      }
      saveStatus = '已导出：' + 结果.文件名 +
        ((结果.限制 || []).length ? '；限制：' + 结果.限制.join('；') : '');
    }).catch(function (e) {
      saveError = '导出失败：' + errorText(e);
    }).then(function () {
      saveBusy = '';
      render();
    });
  }

  function readFileText(file) {
    if (file && typeof file.text === 'function') return file.text();
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(reader.error || new Error('读取文件失败')); };
      reader.readAsText(file, 'utf-8');
    });
  }

  function importSave(file) {
    var adapter = resolveSaveAdapter();
    if (!adapter || saveBusy || isGenerating()) return;
    saveBusy = 'import';
    saveError = '';
    saveStatus = '';
    saveSummary = '';
    render();
    readFileText(file).then(function (文本) {
      var p = adapter.解析(文本);
      if (!p || p.好 !== true) throw new Error((p && p.因) || '存档文件校验失败');
      var 包 = p.包;
      var 卡名 = (包.卡 && 包.卡.名) || '（未提供卡名）';
      var 会话 = (包.会话 && (包.会话.标题 || 包.会话.id)) || '（未提供会话）';
      var 时间 = 包.导出时间 ? new Date(Number(包.导出时间)).toLocaleString() : '（未提供时间）';
      var 话 = '读取存档？\n卡：' + 卡名 + '\n原会话：' + 会话 + '\n导出时间：' + 时间 +
        '\n\n会把变量写回当前会话，并回读核对。原会话不会自动切换。';
      if (typeof win.confirm === 'function' && !win.confirm(话)) {
        saveStatus = '已取消读档。';
        return null;
      }
      return adapter.应用(包);
    }).then(function (结果) {
      if (结果 == null) return;
      if (!结果 || 结果.好 !== true) {
        var 细 = [];
        if (结果 && 结果.校验) {
          if ((结果.校验.缺失 || []).length) 细.push('缺失 ' + 结果.校验.缺失.length + ' 键');
          if ((结果.校验.不符 || []).length) 细.push('不一致 ' + 结果.校验.不符.length + ' 键');
        }
        if (结果 && 结果.变量写入失败 === true) 细.push('变量写入失败');
        if (结果 && 结果.变量校验失败 === true) 细.push('变量校验失败');
        throw new Error(((结果 && (结果.错误 || 结果.原因 || 结果.校验说明)) || '读档后回读校验未通过') + (细.length ? '（' + 细.join('，') + '）' : ''));
      }
      var 变量异常 = [];
      saveStatus = '读档完成；变量方式：' + (结果.方式 || '未知') + '，已写 ' + (结果.已写 || 0) + ' 键。' +
        (变量异常.length ? '\n' + 变量异常.join('\n') : '') +
        ((结果.限制 || []).length ? '\n限制：' + 结果.限制.join('\n限制：') : '');
      saveSummary = '';
    }).catch(function (e) {
      saveError = '读档失败：' + errorText(e);
    }).then(function () {
      saveBusy = '';
      render();
      if (typeof refreshState === 'function') refreshState(true);
    });
  }

  function runHistory() {
    var adapter = resolveSaveAdapter();
    if (!adapter || saveBusy || isGenerating()) return;
    saveBusy = 'history';
    saveError = '';
    saveStatus = '';
    saveSummary = '';
    render();
    Promise.resolve().then(function () {
      return adapter.整理历史();
    }).then(function (结果) {
      if (!结果 || 结果.好 !== true) throw new Error((结果 && 结果.原因) || '未能整理历史');
      结果 = Object.assign({}, 结果, {
        本次生成: 结果.生成成功 === true,
        回退原文: 结果.原文回退 === true,
        沿用旧摘要: 结果.摘要状态 === '沿用上次摘要',
        保存状态: 结果.保存成功 === false && 结果.保存原因
          ? `${结果.保存状态 || '保存失败'}：${结果.保存原因}`
          : 结果.保存状态
      });
      var 行 = [];
      if (结果.摘要) {
        行.push(结果.回退原文 ? '【AI 摘要未生成，以下为原文】' :
          结果.沿用旧摘要 ? '【沿用旧摘要】' :
          结果.本次生成 ? '【本次 AI 摘要】' : '【前情摘要】');
        行.push(结果.摘要);
      } else {
        行.push(结果.回退原文 ? '【AI 摘要生成失败，已回退原文】' : '【前情摘要暂不可用】');
        行.push(结果.原因 || '没有可用的模型接口');
      }
      if (Array.isArray(结果.尾部) && 结果.尾部.length) {
        行.push('');
        行.push('【未整理尾部原文】');
        结果.尾部.slice(-8).forEach(function (m) {
          行.push((m && m.角色 === 'user' ? '玩家：' : '剧情：') + String((m && m.文) || ''));
        });
      }
      行.push('');
      行.push('（来源：' + (结果.来源 || '消息') + '；消息 ' + (结果.条数 || 0) + ' 条；' +
        (结果.本次生成 && 结果.摘要 && !结果.回退原文 ? '本次 AI 摘要已生效' :
          结果.回退原文 ? 'AI 摘要未生效，已回退原文' :
          结果.沿用旧摘要 ? '沿用旧摘要，本次未生成 AI 摘要' :
          结果.摘要 ? '已有摘要，未确认本次生成' : '未使用 AI 摘要') + '）');
      saveSummary = 行.join('\n');
      saveStatus = (结果.本次生成 ? '本次已生成 AI 摘要。' :
        结果.回退原文 ? 'AI 摘要生成失败，已回退原文。' :
        结果.沿用旧摘要 ? '本次未生成新摘要，沿用旧摘要。' :
        结果.摘要 ? '已有摘要可供查看，但未确认本次生成。' :
        '历史未能生成 AI 摘要，下方保留原文与原因。') +
        ' 保存状态：' + (结果.保存状态 || '未提供') + '。';
    }).catch(function (e) {
      saveError = '整理历史失败：' + errorText(e);
    }).then(function () {
      saveBusy = '';
      render();
    });
  }

  function exportHistory() {
    var adapter = resolveSaveAdapter();
    if (!adapter || !saveSummary || saveBusy || isGenerating()) return;
    var 名 = '历史整理-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.md';
    if (typeof adapter.下载文本 === 'function' && adapter.下载文本(名, saveSummary, 'text/markdown;charset=utf-8')) {
      saveStatus = '已导出历史：' + 名;
      saveError = '';
    } else {
      saveError = '导出历史失败：浏览器拦下了下载';
    }
    render();
  }

  function applyMessage(kind, msg) {
    if (!msg || msg.id == null) {
      view[kind] = null;
      drafts[kind] = null;
      return;
    }
    var text = typeof msg.text === 'string'
      ? msg.text
      : String(msg.text == null ? '' : msg.text);
    var text编辑 = 编辑文本(msg);
    var bodyMode = 源正文模式(msg);
    var d = drafts[kind];
    if (!d || !sameId(d.id, msg.id)) {
      d = { id: msg.id, original: text编辑, text: text编辑, displayOriginal: text, dirty: false, external: false };
      drafts[kind] = d;
    } else if (!d.dirty) {
      d.original = text编辑;
      d.text = text编辑;
      d.displayOriginal = text;
      d.external = false;
    } else if (d.original !== text编辑 || d.displayOriginal !== text) {
      d.original = text编辑;
      d.displayOriginal = text;
      d.dirty = d.text !== text编辑;
      d.external = d.dirty;
    }
    view[kind] = {
      id: msg.id,
      text: text,
      编辑文本: text编辑,
      编辑正文模式: bodyMode ? '源正文' : '展示兼容',
      编辑正文原因: msg.编辑正文原因 || '',
      canRegenerate: msg.canRegenerate
    };
  }

  function refreshState(force, expectedSessionId) {
    if (stateInflight && !force) return stateInflight;
    if (force) {
      stateSeq++;
      stateInflight = null;
    }
    if (!ops || typeof ops.状态 !== 'function' || destroyed) {
      return Promise.resolve(false);
    }
    var op = ops;
    var token = ++stateSeq;
    stateLoading = true;
    stateError = '';
    render();

    var p = Promise.resolve().then(function () {
      return op.状态.call(op, expectedSessionId);
    }).then(function (snapshot) {
      if (destroyed || token !== stateSeq || op !== ops) return false;
      if (!snapshot || typeof snapshot !== 'object') throw new Error('会话状态格式无效');
      if (expectedSessionId && !sameId(expectedSessionId, snapshot.会话id)) return false;

      var changedSession = view.loaded && !sameId(view.sessionId, snapshot.会话id);
      if (changedSession) {
        /* 会话切换后立即废弃旧 id 和旧会话草稿。 */
        view.user = null;
        view.assistant = null;
        view.tail = null;
        drafts.user = null;
        drafts.assistant = null;
        resetHistoryState();
        deleteConfirmId = null;
        sessionRenderKey = '';
        genIdentity = null;
        genIdentitySessionId = '';
        genIdentityError = '';
        genActive = null;
        genError = false;
        stopAttempt = null;
        stopBusy = false;
        genEpoch++;
      }
      sessions.currentId = snapshot.会话id;
      view.loaded = true;
      view.sessionId = snapshot.会话id;
      view.generating = !!snapshot.生成中;
      var nextTail = snapshot.末尾消息;
      view.tail = nextTail && typeof nextTail === 'object' &&
        nextTail.id != null && nextTail.会话id != null &&
        sameId(nextTail.会话id, snapshot.会话id) ? nextTail : null;
      if (genActive === null) genActive = null;
      applyMessage('user', snapshot.用户消息);
      applyMessage('assistant', snapshot.助手消息);
      stateError = '';
      if (changedSession && opened) loadHistory(true);
      return true;
    }).catch(function (err) {
      if (!destroyed && token === stateSeq && op === ops) {
        stateError = '消息读取失败：' + errorText(err) + '。危险操作已禁用。';
      }
      return false;
    }).then(function (ok) {
      if (token === stateSeq && op === ops) {
        stateLoading = false;
        stateInflight = null;
        render();
      }
      return ok;
    });
    stateInflight = p;
    return p;
  }

  function performMessageAction(kind, mode, targetId) {
    if (actionBusy || stopBusy || sessionBusy || stateLoading || stateError || isGenerating()) return Promise.resolve(false);
    var originalMessage = view[kind];
    var originalDraft = drafts[kind];
    if (!originalMessage || !originalDraft || !sameId(originalMessage.id, originalDraft.id) ||
        (targetId != null && !sameId(targetId, originalMessage.id))) return Promise.resolve(false);

    var op = ops;
    var sessionId = view.sessionId;
    var id = originalMessage.id;
    var text = originalDraft.text;
    var method = mode === 'save'
      ? '编辑'
      : (mode === 'regenerate' ? '重生成' : '编辑并重生成');
    if (!op || typeof op[method] !== 'function') return Promise.resolve(false);

    actionBusy = kind + ':' + mode;
    liveText = '';
    render();
    var didCall = false;

    return Promise.resolve().then(function () {
      /* 操作前显式拉取，避免会话已切换仍提交旧 id。 */
      return refreshState();
    }).then(function (ok) {
      if (!ok || destroyed || op !== ops) throw new Error('无法确认当前会话，操作未执行');
      var current = view[kind];
      if (!sameId(sessionId, view.sessionId) || !current || !sameId(id, current.id)) {
        throw new Error('会话或消息已切换，旧 id 未使用；请核对最新内容');
      }
      if (isGenerating()) {
        throw new Error('当前正在生成，未执行消息写操作；请停止生成后再试。');
      }
      if (!tailWriteTarget(current.id, kind)) {
        throw new Error(historyWriteBlockedText());
      }
      if (mode !== 'regenerate' && current.text !== originalMessage.text) {
        throw new Error('消息原文已变化，已拒绝覆盖最新内容；本地草稿已保留，请核对后再操作');
      }
      /* 异步核对期间进入战斗或战斗状态不可知时，绝不调用重生成。 */
      if (mode === 'regenerate') {
        if (hostMode && hostInBattle()) {
          throw new Error('当前处于战斗或状态不可确认，未执行重生成');
        }
        if ((drafts.assistant && drafts.assistant.dirty) ||
            (historyDraft && historyDraft.dirty && sameId(historyDraft.id, id))) {
          throw new Error('此回复有未保存的草稿，保留草稿并暂停重生成');
        }
      }
      didCall = true;
      if (mode === 'regenerate') return op.重生成.call(op, current.id);
      if (mode === 'editRegenerate') return op.编辑并重生成.call(op, current.id, text);
      return op.编辑.call(op, current.id, text,
        originalMessage.编辑正文模式 === '源正文' ? { 正文: true } : { 展示: true });
    }).then(function () {
      if (op !== ops || destroyed) return false;
      liveText = mode === 'save'
        ? '编辑操作已完成，正在回读消息。'
        : '重生成操作已提交，正在回读消息。';
      return refreshState().then(function (ok) {
        if (op !== ops || destroyed) return false;
        if (history.loaded) loadHistory(true);
        if (!ok && mode === 'regenerate') liveText = '重生成已提交，消息暂未回读，请等待宿主更新。';
        return true;
      });
    }).catch(function (err) {
      if (op === ops && !destroyed) liveText = '操作失败：' + errorText(err);
      return false;
    }).then(function (ok) {
      if (op === ops && !destroyed) {
        actionBusy = '';
        render();
      }
      if (didCall && mode !== 'save') pollGeneration(true);
      return ok === true;
    });
  }

  function textOf(value) {
    return value == null ? '' : String(value);
  }

  function currentViewSessionId() {
    return textOf(view.sessionId).trim();
  }

  function copyStopTarget(target) {
    if (!target) return null;
    return {
      conversationId: target.conversationId,
      generationId: target.generationId,
      runId: textOf(target.runId).trim()
    };
  }

  /* 与正式严格取消合同一致：会话和真实 generationId 必须相等；
     runId 只有两边都有真实值时才要求不冲突，缺省与 '' 等价。 */
  function sameStopTarget(left, right) {
    if (!left || !right) return false;
    if (textOf(left.conversationId).trim() !== textOf(right.conversationId).trim()) {
      return false;
    }
    var leftGeneration = textOf(left.generationId).trim();
    var rightGeneration = textOf(right.generationId).trim();
    if (!leftGeneration || !rightGeneration || leftGeneration !== rightGeneration) {
      return false;
    }
    var leftRun = textOf(left.runId).trim();
    var rightRun = textOf(right.runId).trim();
    return !(leftRun && rightRun && leftRun !== rightRun);
  }

  function stopAvailability() {
    var sessionId = currentViewSessionId();
    if (stopAttempt && (stopAttempt.sessionId !== sessionId ||
        stopAttempt.op !== ops || stopAttempt.sdk !== sdk)) {
      stopAttempt = null;
      stopBusy = false;
      liveText = '';
    }
    if (stopBusy) return { ok: false, reason: '正在停止本次生成，请稍候。' };
    if (sessionBusy) return { ok: false, reason: '会话操作进行中，暂不能停止。' };
    if (!ops || typeof ops.取消当前生成 !== 'function') {
      return { ok: false, reason: '当前 SDK 不支持严格身份停止。' };
    }
    if (!sessionId) {
      return { ok: false, reason: '当前没有可绑定停止身份的会话。' };
    }
    if (genActive !== true || !genIdentity || genIdentitySessionId !== sessionId) {
      return {
        ok: false,
        reason: genIdentityError || '停止身份缺失或绑定已过期，请等待生成状态回读。'
      };
    }
    if (textOf(genIdentity.conversationId).trim() !== sessionId) {
      return { ok: false, reason: '观察到的生成属于其他会话，停止已禁用。' };
    }
    if (!textOf(genIdentity.generationId).trim()) {
      return { ok: false, reason: '观察到的生成缺少真实 generationId，停止已禁用。' };
    }
    var route = ordinaryStoryBridgeForStop(sessionId);
    if (route && (!route.token || !route.frozen)) {
      return { ok: false, reason: '普通剧情尚未确认该动作的停止身份，请等待状态回读。' };
    }
    return { ok: true, target: copyStopTarget(genIdentity), ordinaryStory: route };
  }

  function currentStopAttempt(attempt) {
    return !!attempt && stopAttempt === attempt && !destroyed &&
      ops === attempt.op && sdk === attempt.sdk &&
      currentViewSessionId() === attempt.sessionId;
  }

  function stopReceiptMatches(receipt, target) {
    if (!receipt || receipt.好 !== true || receipt.已停止 !== true ||
        receipt.目标匹配 !== true) return false;
    if (receipt.会话 != null &&
        textOf(receipt.会话).trim() !== textOf(target.conversationId).trim()) {
      return false;
    }
    return sameStopTarget(receipt.停止身份, target);
  }

  function ordinaryStoryBridgeForStop(sessionId) {
    var bridge = win.__普通剧情;
    if (!bridge || typeof bridge.状态 !== 'function' || typeof bridge.停止 !== 'function') return null;
    try {
      var state = bridge.状态();
      if (!state || String(state.会话 || '') !== sessionId || (!state.待 && !state.忙)) return null;
      return { bridge: bridge, token: textOf(state.动作令牌).trim(),
        frozen: bridge.支持冻结停止 === true || bridge.停止.length > 0 };
    } catch (e) { return null; }
  }

  async function runOrdinaryStoryStop(attempt) {
    var route = attempt.ordinaryStory;
    var current = await attempt.sdk.chat.getGenerationState();
    if (!currentStopAttempt(attempt) || !current || current.active !== true ||
        !sameStopTarget(current, attempt.identity)) {
      return { 好: false, 因: '生成目标已变化，本次停止未提交' };
    }
    var confirmed = ordinaryStoryBridgeForStop(attempt.sessionId);
    if (!confirmed || !confirmed.frozen || confirmed.bridge !== route.bridge || confirmed.token !== route.token) {
      return { 好: false, 因: '普通剧情动作已变化，本次停止未提交' };
    }
    return await route.bridge.停止({ 停止身份: copyStopTarget(attempt.identity), 动作令牌: route.token });
  }

  function stopGeneration() {
    var availability = stopAvailability();
    if (!availability.ok) {
      liveText = availability.reason;
      render();
      return;
    }
    var attempt = {
      op: ops,
      sdk: sdk,
      sessionId: currentViewSessionId(),
      identity: copyStopTarget(availability.target),
      ordinaryStory: availability.ordinaryStory,
      message: ''
    };
    /* 点击时冻结停止身份；后续轮询不得把这次点击改绑到新一轮生成。 */
    stopAttempt = attempt;
    stopBusy = true;
    liveText = '';
    render();

    Promise.resolve().then(function () {
      if (attempt.ordinaryStory) return runOrdinaryStoryStop(attempt);
      return attempt.op.取消当前生成.call(attempt.op, {
        停止身份: copyStopTarget(attempt.identity)
      });
    }).then(function (receipt) {
      if (!currentStopAttempt(attempt)) return;
      var 确认 = attempt.ordinaryStory
        ? !!(receipt && receipt.好 === true && receipt.就绪 === true &&
          (receipt.已回滚 === true ? stopReceiptMatches(receipt, attempt.identity) : receipt.已保留已确认 === true))
        : stopReceiptMatches(receipt, attempt.identity);
      if (!确认) {
        var reason = receipt && receipt.因;
        attempt.message = '停止失败：' +
          (reason ? errorText(reason) : '停止未确认');
      } else {
        attempt.message = !attempt.ordinaryStory ? '已停止当前生成，正在回读实际状态。'
          : (receipt.已回滚 === true ? '已停止当前生成并回滚本次未确认剧情，正在回读实际状态。'
            : '本次剧情由宿主确认，正在回读实际状态。');
        /* 先清掉本次绑定；旧回执或旧轮询不得把按钮恢复成旧目标。 */
        genEpoch++;
        genIdentity = null;
        genIdentitySessionId = '';
        genIdentityError = '';
      }
      liveText = attempt.message;
      render();
    }).catch(function (err) {
      if (currentStopAttempt(attempt)) {
        attempt.message = '停止失败：' + errorText(err);
        liveText = attempt.message;
        render();
      }
    }).then(function () {
      if (!currentStopAttempt(attempt)) return;
      /* 保留原有轮询与会话回读；不以回执代替实际状态。 */
      return Promise.all([pollGeneration(true), refreshState()]).catch(function (err) {
        if (currentStopAttempt(attempt)) {
          attempt.message = '停止后状态回读失败：' + errorText(err);
        }
      });
    }).then(function () {
      if (stopAttempt !== attempt) return;
      var stillCurrent = currentStopAttempt(attempt);
      stopAttempt = null;
      stopBusy = false;
      if (stillCurrent && !destroyed && attempt.message) {
        liveText = attempt.message;
      } else if (!stillCurrent && liveText === attempt.message) {
        liveText = '';
      }
      if (!destroyed) render();
    });
  }

  function loadModels(force) {
    if (modelInflight) return modelInflight;
    if (models.loaded && !force) return Promise.resolve(true);
    if (!ops || typeof ops.模型目录 !== 'function' || destroyed) {
      modelError = '当前接口不提供模型目录。';
      render();
      return Promise.resolve(false);
    }
    var op = ops;
    var token = ++modelSeq;
    modelLoading = true;
    modelError = '';
    render();

    var p = Promise.resolve().then(function () {
      return op.模型目录.call(op);
    }).then(function (catalog) {
      if (destroyed || token !== modelSeq || op !== ops) return false;
      if (!catalog || !Array.isArray(catalog.items)) throw new Error('模型目录格式无效');
      models.items = catalog.items;
      models.current = catalog.current || null;
      models.loaded = true;
      modelError = '';
      fillConfigs();
      return true;
    }).catch(function (err) {
      if (!destroyed && token === modelSeq && op === ops) {
        modelError = '模型读取失败：' + errorText(err);
      }
      return false;
    }).then(function (ok) {
      if (token === modelSeq && op === ops) {
        modelLoading = false;
        modelInflight = null;
        render();
      }
      return ok;
    });
    modelInflight = p;
    return p;
  }

  function clearSelect(select) {
    while (select.firstChild) select.removeChild(select.firstChild);
  }

  function addOption(select, value, label, disabled) {
    var option = node('option', '', label);
    option.value = value;
    option.disabled = !!disabled;
    select.appendChild(option);
  }

  function fillConfigs() {
    if (!ui) return;
    clearSelect(ui.configSelect);
    var items = models.items || [];
    if (!items.length) {
      addOption(ui.configSelect, '', '暂无配置', true);
      clearSelect(ui.modelSelect);
      clearSelect(ui.effortSelect);
      ui.effortField.hidden = true;
      return;
    }
    var selected = -1;
    for (var i = 0; i < items.length; i++) {
      var cfg = items[i] || {};
      addOption(
        ui.configSelect,
        String(i),
        String(cfg.name || cfg.configId || ('配置 ' + (i + 1))) +
          (cfg.enabled === false ? '（停用）' : ''),
        cfg.enabled === false
      );
      if (models.current && sameId(cfg.configId, models.current.configId)) selected = i;
    }
    if (selected < 0) {
      for (var j = 0; j < items.length; j++) {
        if (items[j] && items[j].enabled !== false) {
          selected = j;
          break;
        }
      }
    }
    if (selected < 0) selected = 0;
    ui.configSelect.value = String(selected);
    fillModels();
  }

  function selectedConfig() {
    if (!ui) return null;
    var index = Number(ui.configSelect.value);
    if (!isFinite(index) || index < 0 || Math.floor(index) !== index) return null;
    return models.items[index] || null;
  }

  function fillModels() {
    clearSelect(ui.modelSelect);
    var cfg = selectedConfig();
    var list = cfg && Array.isArray(cfg.models) ? cfg.models : [];
    if (!list.length) {
      addOption(ui.modelSelect, '', '暂无模型', true);
      fillEfforts();
      return;
    }
    var selected = -1;
    var currentHere = models.current && cfg &&
      sameId(models.current.configId, cfg.configId);
    for (var i = 0; i < list.length; i++) {
      var model = list[i] || {};
      addOption(
        ui.modelSelect,
        String(i),
        String(model.name || model.id || ('模型 ' + (i + 1))) +
          (model.enabled === false ? '（停用）' : ''),
        model.enabled === false
      );
      if (currentHere && sameId(model.id, models.current.model)) selected = i;
    }
    if (selected < 0) {
      for (var j = 0; j < list.length; j++) {
        if (list[j] && list[j].enabled !== false) {
          selected = j;
          break;
        }
      }
    }
    if (selected < 0) selected = 0;
    ui.modelSelect.value = String(selected);
    fillEfforts();
  }

  function fillEfforts() {
    clearSelect(ui.effortSelect);
    var selection = selectedModel();
    var model = selection && selection.model;
    var efforts = model && model.reasoningEfforts;
    if (!efforts || typeof efforts !== 'object' || Array.isArray(efforts)) {
      ui.effortField.hidden = true;
      return;
    }
    var keys = Object.keys(efforts);
    if (!keys.length) {
      ui.effortField.hidden = true;
      return;
    }
    ui.effortField.hidden = false;
    for (var i = 0; i < keys.length; i++) addOption(ui.effortSelect, keys[i], keys[i], false);

    var currentHere = models.current && selection &&
      sameId(models.current.configId, selection.config.configId) &&
      sameId(models.current.model, model.id);
    var preferred = currentHere ? models.current.reasoningEffort : model.reasoningEffort;
    if (preferred != null && keys.indexOf(String(preferred)) >= 0) {
      ui.effortSelect.value = String(preferred);
    } else {
      ui.effortSelect.value = keys[0];
    }
  }

  function selectedModel() {
    var cfg = selectedConfig();
    if (!cfg || !Array.isArray(cfg.models)) return null;
    var index = Number(ui.modelSelect.value);
    if (!isFinite(index) || index < 0 || Math.floor(index) !== index) return null;
    var model = cfg.models[index];
    return model ? { config: cfg, model: model } : null;
  }

  function renderModelCurrent() {
    var current = models.current;
    if (!current) {
      ui.modelCurrent.textContent = models.loaded ? '当前模型：未提供' : '当前模型：尚未读取';
      return;
    }
    var configName = String(current.configId == null ? '' : current.configId);
    var modelName = String(current.model == null ? '' : current.model);
    for (var i = 0; i < models.items.length; i++) {
      var cfg = models.items[i];
      if (cfg && sameId(cfg.configId, current.configId)) {
        configName = String(cfg.name || cfg.configId);
        var list = Array.isArray(cfg.models) ? cfg.models : [];
        for (var j = 0; j < list.length; j++) {
          if (list[j] && sameId(list[j].id, current.model)) {
            modelName = String(list[j].name || list[j].id);
            break;
          }
        }
        break;
      }
    }
    ui.modelCurrent.textContent = '当前：' + configName + ' / ' + modelName +
      (current.reasoningEffort != null ? ' / 思考：' + String(current.reasoningEffort) : '');
  }

  function applyModel() {
    if (actionBusy || stopBusy || sessionBusy || modelLoading || isGenerating()) return;
    var selection = selectedModel();
    var op = ops;
    if (!selection || selection.config.enabled === false ||
        selection.model.enabled === false || !op ||
        typeof op.选择模型 !== 'function') return;
    var effort = ui.effortField.hidden ? undefined : ui.effortSelect.value;
    actionBusy = 'model';
    liveText = '';
    modelError = '';
    render();

    Promise.resolve().then(function () {
      if (effort === undefined) {
        return op.选择模型.call(op, selection.config.configId, selection.model.id);
      }
      return op.选择模型.call(op, selection.config.configId, selection.model.id, effort);
    }).then(function (readback) {
      if (destroyed || op !== ops) return;
      var current = readback && readback.current ? readback.current : readback;
      if (!current || typeof current !== 'object' ||
          current.configId == null || current.model == null) {
        throw new Error('模型选择未返回有效 current 回读');
      }
      models.current = current;
      fillConfigs();
      liveText = '模型已按实际回读更新。';
    }).catch(function (err) {
      if (!destroyed && op === ops) modelError = '模型选择失败：' + errorText(err);
    }).then(function () {
      if (!destroyed && op === ops) {
        actionBusy = '';
        render();
      }
    });
  }

  function currentSessionId() {
    return view.loaded ? view.sessionId : sessions.currentId;
  }

  function findSession(id) {
    for (var i = 0; i < sessions.items.length; i += 1) {
      if (sameId(sessions.items[i].id, id)) return sessions.items[i];
    }
    return null;
  }

  function sessionName(item) {
    if (!item) return '';
    return String(item.标题 || item.预览 || item.id || '');
  }

  function sessionDangerous() {
    return !!actionBusy || stopBusy || stateLoading || isGenerating();
  }

  function loadSessions(force) {
    if (sessionInflight && !force) return sessionInflight;
    if (force) {
      sessionSeq++;
      sessionInflight = null;
    }
    if (destroyed || !ops) {
      sessionError = '当前接口不提供同角色会话历史。';
      renderSessions();
      return Promise.resolve(false);
    }
    if (sessions.loaded && !force) return Promise.resolve(true);
    if (!canUseSessionCapability('listSessions')) {
      if (sessionCapability.loading || !sessionCapability.loaded) {
        var capabilityOps = ops;
        var cap = loadSessionCapability(false);
        return Promise.resolve(cap).then(function (ok) {
          if (destroyed || !mounted || !opened || capabilityOps !== ops) return false;
          if (!ok) {
            sessionError = sessionCapability.reason || '宿主未确认会话能力；本页保持只读。';
            renderSessions();
            return false;
          }
          return loadSessions(force);
        });
      }
      sessionError = legacySessionCapability()
        ? '旧版宿主桥未确认列会话能力；请打开宿主消息菜单查看会话，本页不会请求列表。'
        : '宿主未确认可列会话；请使用宿主消息菜单查看会话。';
      renderSessions();
      return Promise.resolve(false);
    }
    if (typeof ops.会话列表 !== 'function') {
      sessionError = '当前接口不提供同角色会话历史。';
      renderSessions();
      return Promise.resolve(false);
    }
    var op = ops;
    var token = ++sessionSeq;
    sessionLoading = true;
    sessionError = '';
    deleteConfirmId = null;
    renderSessions();

    var p = Promise.resolve().then(function () {
      return op.会话列表.call(op);
    }).then(function (result) {
      if (destroyed || token !== sessionSeq || op !== ops) return false;
      var items = null;
      if (Array.isArray(result)) items = result;
      else if (result && Array.isArray(result.items)) items = result.items;
      if (!items) throw new Error('会话历史格式无效');
      sessions.items = items;
      sessions.currentId = result && result.currentId != null
        ? result.currentId
        : (view.loaded ? view.sessionId : null);
      sessions.loaded = true;
      sessionError = '';
      sessionRenderKey = '';
      renderSessions();
      return true;
    }).catch(function (err) {
      if (!destroyed && token === sessionSeq && op === ops) {
        sessionError = '会话历史读取失败：' + errorText(err);
      }
      return false;
    }).then(function (ok) {
      if (token === sessionSeq && op === ops) {
        sessionLoading = false;
        sessionInflight = null;
        renderSessions();
      }
      return ok;
    });
    sessionInflight = p;
    return p;
  }

  function createSession() {
    if (sessionBusy || sessionDangerous()) return;
    if (!ops || typeof ops.新建会话 !== 'function') return;
    var op = ops;
    sessionBusy = 'new';
    sessionError = '';
    deleteConfirmId = null;
    liveText = '';
    render();
    renderSessions();

    Promise.resolve().then(function () {
      return op.新建会话.call(op, {});
    }).then(function (result) {
      if (destroyed || op !== ops) return false;
      var chat = result && result.chat ? result.chat : null;
      var id = chat && chat.id != null ? chat.id : null;
      if (id == null) throw new Error('宿主未确认新会话');
      view.user = null;
      view.assistant = null;
      view.tail = null;
      drafts.user = null;
      drafts.assistant = null;
      resetHistoryState();
      view.sessionId = id;
      sessions.currentId = id;
      genIdentity = null;
      genIdentitySessionId = '';
      genIdentityError = '';
      genActive = null;
      genError = false;
      stopAttempt = null;
      stopBusy = false;
      genEpoch++;
      sessions.loaded = false;
      liveText = '已新建并切换到新会话；原对话仍保留在同角色历史里。';
      return Promise.all([refreshState(true), loadSessions(true), loadHistory(true)]);
    }).catch(function (err) {
      if (op === ops && !destroyed) sessionError = '新建会话失败：' + errorText(err);
      return false;
    }).then(function () {
      if (op === ops && !destroyed) {
        sessionBusy = '';
        render();
        renderSessions();
        pollGeneration(true);
      }
    });
  }

  function openSession(id) {
    if (sessionBusy || sessionDangerous()) return;
    if (!ops || typeof ops.打开会话 !== 'function' || !canUseSessionCapability('openSession')) return;
    var target = findSession(id);
    if (!target) {
      sessionError = '该会话已不在历史列表中，未执行切换。';
      renderSessions();
      return;
    }
    if (sameId(id, currentSessionId())) return;
    var op = ops;
    sessionBusy = 'open';
    sessionError = '';
    deleteConfirmId = null;
    liveText = '';
    render();
    renderSessions();

    Promise.resolve().then(function () {
      if (destroyed || op !== ops || !canUseSessionCapability('openSession')) return;
      return op.打开会话.call(op, id);
    }).then(function (receipt) {
      if (!receipt || destroyed || op !== ops) return false;
      /* 官方 chat.open 是导航：成功回执只代表宿主已接受切换，旧页可能已经 pagehide。
         这里不再用旧 ops 做 refreshState/loadSessions，否则会把“作者页面已经关闭”
         误报成“切换会话失败”。是否真正换页由宿主壳决定，本菜单不伪造。 */
      liveText = '已请求切换到：' + sessionName(target) + '（等待宿主换页）';
      return false;
    }).catch(function (err) {
      if (op === ops && !destroyed) sessionError = '切换会话失败：' + errorText(err);
      return false;
    }).then(function () {
      if (op === ops && !destroyed) {
        sessionBusy = '';
        render();
        renderSessions();
        pollGeneration(true);
      }
    });
  }

  function requestDelete(id) {
    if (sessionBusy || sessionDangerous()) return;
    if (sameId(id, currentSessionId())) {
      sessionError = '当前会话不能删除；请先显式切换到其他会话。';
      deleteConfirmId = null;
      renderSessions();
      return;
    }
    deleteConfirmId = id;
    sessionError = '';
    renderSessions();
  }

  function cancelDelete() {
    deleteConfirmId = null;
    sessionError = '';
    renderSessions();
  }

  function confirmDelete() {
    var id = deleteConfirmId;
    if (!id || sessionBusy || sessionDangerous()) return;
    if (sameId(id, currentSessionId())) {
      deleteConfirmId = null;
      sessionError = '当前会话不能删除；请先显式切换到其他会话。';
      renderSessions();
      return;
    }
    if (!ops || typeof ops.删除会话 !== 'function') return;
    var op = ops;
    sessionBusy = 'delete';
    sessionError = '';
    liveText = '';
    render();
    renderSessions();

    Promise.resolve().then(function () {
      return op.删除会话.call(op, id);
    }).then(function () {
      if (destroyed || op !== ops) return false;
      deleteConfirmId = null;
      liveText = '已删除所选会话历史；当前会话未变。';
      return loadSessions(true);
    }).catch(function (err) {
      if (op === ops && !destroyed) sessionError = '删除会话失败：' + errorText(err);
      return false;
    }).then(function () {
      if (op === ops && !destroyed) {
        sessionBusy = '';
        deleteConfirmId = null;
        render();
        renderSessions();
      }
    });
  }

  function renderSessions() {
    if (!ui || !ui.sessionList) return;
    var dangerous = sessionDangerous() || sessionLoading || !!sessionBusy;
    var supportsList = !!ops && typeof ops.会话列表 === 'function' && canUseSessionCapability('listSessions');
    var supportsNew = !!ops && typeof ops.新建会话 === 'function';
    var current = currentSessionId();
    ui.sessionMeta.textContent = sessionLoading
      ? '正在读取同角色会话历史…'
      : (sessions.loaded
        ? '共 ' + sessions.items.length + ' 个会话；当前：' +
          (current == null ? '未读取' : String(current))
        : '尚未读取会话历史');
    ui.sessionError.textContent = sessionError;
    ui.newSession.disabled = dangerous || !supportsNew;
    ui.newSession.textContent = sessionBusy === 'new' ? '新建中…' : '新建并切换（保留原对话）';
    ui.refreshSessions.disabled = dangerous || !supportsList;
    ui.refreshSessions.textContent = sessionLoading ? '读取中…' : '刷新历史';

    var ids = [];
    for (var i = 0; i < sessions.items.length; i += 1) ids.push(String(sessions.items[i].id));
    var key = ids.join('\u0001') + '#' + (deleteConfirmId || '');
    if (key !== sessionRenderKey) {
      sessionRenderKey = key;
      rebuildSessionList();
    }
    for (var id in sessionButtons) {
      if (!Object.prototype.hasOwnProperty.call(sessionButtons, id)) continue;
      var btns = sessionButtons[id];
      var isCurrent = sameId(id, current);
      var busy = !!sessionBusy;
      if (btns.open) {
        btns.open.disabled = dangerous || isCurrent || busy ||
          !ops || typeof ops.打开会话 !== 'function' || !canUseSessionCapability('openSession');
      }
      if (btns.del) {
        btns.del.disabled = dangerous || isCurrent || busy ||
          !ops || typeof ops.删除会话 !== 'function';
      }
      if (btns.confirm) {
        btns.confirm.disabled = dangerous || busy ||
          !ops || typeof ops.删除会话 !== 'function';
      }
      if (btns.cancel) btns.cancel.disabled = dangerous;
    }
  }

  function rebuildSessionList() {
    if (!ui || !ui.sessionList) return;
    var list = ui.sessionList;
    list.textContent = '';
    sessionButtons = {};
    if (!sessions.items.length) {
      list.appendChild(node(
        'p',
        'wsm-meta',
        sessions.loaded ? '当前角色还没有可列出的历史会话。' : '尚未读取会话历史。'
      ));
      return;
    }
    var current = currentSessionId();
    for (var i = 0; i < sessions.items.length; i += 1) {
      var item = sessions.items[i];
      var id = item.id;
      var isCurrent = sameId(id, current);
      var card = node('div', 'wsm-session-card' + (isCurrent ? ' wsm-current' : ''));
      card.setAttribute('role', 'listitem');
      card.setAttribute('data-session-id', String(id));

      var title = node('p', 'wsm-session-title', sessionName(item) || '（未命名会话）');
      if (isCurrent) title.appendChild(node('span', 'wsm-session-badge', '当前'));
      card.appendChild(title);

      var subText = 'ID：' + String(id);
      if (item.更新时间) subText += ' · 更新：' + String(item.更新时间);
      else if (item.创建时间) subText += ' · 创建：' + String(item.创建时间);
      card.appendChild(node('p', 'wsm-session-sub', subText));
      if (item.预览) card.appendChild(node('p', 'wsm-session-sub', String(item.预览)));

      if (!isCurrent && deleteConfirmId !== null && sameId(deleteConfirmId, id)) {
        card.appendChild(node(
          'p',
          'wsm-session-confirm',
          '确认删除这个会话历史？该操作不可撤销；当前会话不会被删除。'
        ));
        var confirmRow = node('div', 'wsm-session-actions');
        var yes = makeButton('确认删除', 'wsm-action wsm-danger');
        yes.addEventListener('click', confirmDelete, false);
        var no = makeButton('取消', 'wsm-action');
        no.addEventListener('click', cancelDelete, false);
        confirmRow.appendChild(yes);
        confirmRow.appendChild(no);
        card.appendChild(confirmRow);
        sessionButtons[String(id)] = {
          open: null,
          del: null,
          confirm: yes,
          cancel: no
        };
      } else if (isCurrent) {
        card.appendChild(node(
          'p',
          'wsm-session-note',
          '当前会话不能删除；请先在另一会话上点「切换」，再删除旧会话。'
        ));
        sessionButtons[String(id)] = {
          open: null,
          del: null,
          confirm: null,
          cancel: null
        };
      } else {
        var actions = node('div', 'wsm-session-actions');
        var open = makeButton('切换', 'wsm-action wsm-primary');
        open.addEventListener('click', (function (targetId) {
          return function () { openSession(targetId); };
        })(id), false);
        var del = makeButton('删除', 'wsm-action wsm-danger');
        del.addEventListener('click', (function (targetId) {
          return function () { requestDelete(targetId); };
        })(id), false);
        actions.appendChild(open);
        actions.appendChild(del);
        card.appendChild(actions);
        sessionButtons[String(id)] = {
          open: open,
          del: del,
          confirm: null,
          cancel: null
        };
      }
      list.appendChild(card);
    }
  }

  function clearGenerationEvents() {
    for (var i = 0; i < genEventOffs.length; i += 1) {
      try { genEventOffs[i](); } catch (e) {}
    }
    genEventOffs = [];
    genEventSdk = null;
  }

  function bindGenerationEvents() {
    if (genEventSdk === sdk) return;
    clearGenerationEvents();
    genEventSdk = sdk;
    if (!sdk || !sdk.events || typeof sdk.events.on !== 'function') return;
    var boundSdk = sdk;
    var names = ['messages.changed', 'agent.run.finished', 'agent.run.cancelled',
      'agent.run.failed', 'agent.state.changed'];
    names.forEach(function (name) {
      try {
        var off = boundSdk.events.on(name, function () {
          if (!destroyed && mounted && sdk === boundSdk) pollGeneration(true);
        });
        if (typeof off === 'function') genEventOffs.push(off);
      } catch (e) {}
    });
  }

  function pollGeneration(force) {
    if (destroyed || (!force && doc.hidden) || !sdk || !sdk.chat ||
        typeof sdk.chat.getGenerationState !== 'function') {
      return Promise.resolve(false);
    }
    if (genInflight && genInflightEpoch === genEpoch) return genInflight;
    var now = Date.now();
    if (!force && now - genLast < 800) return Promise.resolve(false);
    genLast = now;
    var chat = sdk.chat;
    var sdkAtStart = sdk;
    var pollSessionId = currentViewSessionId();
    var epochAtStart = genEpoch;

    var p = Promise.resolve().then(function () {
      return chat.getGenerationState.call(chat);
    }).then(function (result) {
      if (destroyed || sdk !== sdkAtStart || epochAtStart !== genEpoch ||
          currentViewSessionId() !== pollSessionId) return;
      var resultSessionId = result && textOf(result.conversationId).trim();
      if (resultSessionId && resultSessionId !== pollSessionId) {
        // 宿主原生菜单也能切换会话，先回读新会话再使用其生成状态。
        if (!stateLoading && !sessionBusy) return refreshState(true, resultSessionId);
        return;
      }
      var active = result && typeof result === 'object'
        ? result.active === true
        : result === true;
      var previous = genActive;
      var nextIdentity = null;
      var nextIdentityError = '';
      if (active) {
        if (!result || typeof result !== 'object') {
          nextIdentityError = '活跃生成缺少严格停止身份，停止已禁用。';
        } else {
          var conversationId = textOf(result.conversationId).trim();
          var generationId = typeof result.generationId === 'string'
            ? result.generationId.trim()
            : '';
          if (!pollSessionId) {
            nextIdentityError = '当前会话状态尚未读取，停止身份待确认。';
          } else if (conversationId !== pollSessionId) {
            nextIdentityError = '活跃生成缺失当前会话绑定或属于其他会话，停止已禁用。';
          } else if (!generationId) {
            nextIdentityError = '活跃生成缺少真实 generationId，停止已禁用。';
          } else {
            nextIdentity = {
              conversationId: conversationId,
              generationId: generationId,
              runId: textOf(result.runId).trim()
            };
          }
        }
      }
      if (stopAttempt && (stopAttempt.sessionId !== pollSessionId ||
          (nextIdentity && !sameStopTarget(stopAttempt.identity, nextIdentity)))) {
        /* 同会话已出现新一轮；旧停止回执不再拥有当前 UI。 */
        stopAttempt = null;
        stopBusy = false;
        liveText = '';
      }
      genActive = active;
      genIdentity = nextIdentity;
      genIdentitySessionId = nextIdentity ? pollSessionId : '';
      genIdentityError = nextIdentityError;
      genError = false;
      if (view.loaded) view.generating = active;
      if (active && !pollSessionId && !stateLoading && !stateInflight) refreshState();
      render();
      if (previous === true && active === false && !sessionBusy &&
          (opened || (hostMode && !hostInBattle()))) {
        refreshState();
        if (opened && history.loaded) loadHistory(true);
      }
    }).catch(function () {
      if (!destroyed && sdk === sdkAtStart && epochAtStart === genEpoch) {
        genError = true;
        genIdentity = null;
        genIdentitySessionId = '';
        genIdentityError = '生成状态读取失败，停止身份不可用。';
        render();
      }
    }).then(function () {
      if (genInflight === p) {
        genInflight = null;
        genInflightEpoch = 0;
      }
    });
    genInflight = p;
    genInflightEpoch = genEpoch;
    return p;
  }

  function clearPoll() {
    if (pollTimer !== null) {
      win.clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function schedulePoll() {
    if (pollTimer !== null || destroyed || !mounted || doc.hidden ||
        !sdk || !sdk.chat || typeof sdk.chat.getGenerationState !== 'function') return;
    var delay = isGenerating() ? 1200 : 2500;
    pollTimer = win.setTimeout(function () {
      pollTimer = null;
      if (destroyed || !mounted || doc.hidden) return;
      ensureAttached();
      pollGeneration(false).then(schedulePoll, schedulePoll);
    }, delay);
  }

  function onVisibility() {
    if (destroyed || !mounted) return;
    if (doc.hidden) {
      clearPoll();
    } else {
      ensureAttached();
      pollGeneration(true).then(schedulePoll, schedulePoll);
    }
  }

  function onPageHide(ev) {
    clearPoll();
    if (!ev.persisted) destroy();
  }

  function onPageShow() {
    if (!destroyed && mounted && !doc.hidden) {
      ensureAttached();
      pollGeneration(true).then(schedulePoll, schedulePoll);
    }
  }

  function resetForNewOperations() {
    stateSeq++;
    modelSeq++;
    sessionSeq++;
    stateInflight = null;
    modelInflight = null;
    sessionInflight = null;
    stateLoading = false;
    modelLoading = false;
    sessionLoading = false;
    stateError = '';
    modelError = '';
    sessionError = '';
    actionBusy = '';
    sessionBusy = '';
    stopBusy = false;
    liveText = '';
    genActive = null;
    genError = false;
    genIdentity = null;
    genIdentitySessionId = '';
    genIdentityError = '';
    stopAttempt = null;
    genEpoch++;
    deleteConfirmId = null;
    sessionRenderKey = '';
    sessionButtons = {};
    view = emptyView();
    drafts = { user: null, assistant: null };
    resetHistoryState();
    resetSessionCapability();
    resetBranchCapability();
    models = { items: [], current: null, loaded: false };
    sessions = { items: [], currentId: null, loaded: false };
    saveAdapter = null;
    saveExplicit = null;
    saveBusy = '';
    saveStatus = '';
    saveError = '';
    saveSummary = '';
    closePanel(false);
  }

  function mount(nextOps, nextMenuContainer, nextStopContainer, nextApi, nextHost) {
    if (destroyed || !nextOps || typeof nextOps.状态 !== 'function') return;
    var nextSdk = nextApi || null;
    var host = nextHost && typeof nextHost === 'object' ? nextHost : null;
    var nextHostMode = !!host;
    var nextInputRef = host && typeof host.输入 === 'function'
      ? host.输入
      : null;
    var nextLastReplyRef = host && typeof host.上次回复 === 'function'
      ? host.上次回复
      : null;
    var nextBattleRef = host && typeof host.战斗中 === 'function'
      ? host.战斗中
      : null;
    var nextSave = host && host.存档 && typeof host.存档 === 'object'
      ? host.存档
      : null;
    var sameBinding = mounted && ops === nextOps && sdk === nextSdk;
    if (ops && ops !== nextOps) resetForNewOperations();
    if (sdk !== nextSdk) {
      genActive = null;
      genError = false;
      genLast = 0;
      genIdentity = null;
      genIdentitySessionId = '';
      genIdentityError = '';
      stopAttempt = null;
      stopBusy = false;
      genEpoch++;
      saveAdapter = null;
      saveStatus = '';
      saveError = '';
      saveSummary = '';
      saveBusy = '';
      clearPoll();
    }
    ops = nextOps;
    sdk = nextSdk;
    bindGenerationEvents();
    saveHost = host;
    var hadExplicitSave = !!saveExplicit;
    saveExplicit = nextSave;
    if (nextSave) saveAdapter = nextSave;
    else if (hadExplicitSave || !win.玩家存档) saveAdapter = null;
    menuRef = nextMenuContainer;
    stopRef = nextStopContainer;
    hostMode = nextHostMode;
    inputRef = nextInputRef;
    lastReplyRef = nextLastReplyRef;
    battleRef = nextBattleRef;
    mounted = true;
    install();
    ensureAttached();
    /* 逐条入口在面板未打开时也要按宿主能力挂载；只读时保持无按钮。 */
    loadSessionCapability(false);
    if (sameBinding) {
      /* 宿主节点可随原会话重绑；不强制读取生成状态，也不重放任何操作。 */
      render();
      schedulePoll();
      return;
    }
    render();
    pollGeneration(true).then(schedulePoll, schedulePoll);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    mounted = false;
    stateSeq++;
    modelSeq++;
    sessionSeq++;
    sessionInflight = null;
    sessionButtons = {};
    clearPoll();
    clearGenerationEvents();
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    doc.removeEventListener('visibilitychange', onVisibility, false);
    doc.removeEventListener('keydown', onKeydown, false);
    doc.removeEventListener('DOMContentLoaded', onDomReady, false);
    win.removeEventListener('pagehide', onPageHide, false);
    win.removeEventListener('pageshow', onPageShow, false);
    if (doc.body) {
      var bars = doc.body.querySelectorAll('.ai-reply-actions');
      for (var i = bars.length - 1; i >= 0; i -= 1) removeNode(bars[i]);
    }
    if (ui) {
      removeNode(ui.menuButton);
      removeNode(ui.stopButton);
      removeNode(ui.inlineRegenerateButton);
      removeNode(ui.layer);
      removeNode(ui.style);
    }
    ui = null;
    opened = false;
    lastFocus = null;
    entryOn = false;
    historyLocateOpen = false;
  }

  function refreshMessageEligibility(op) {
    if (destroyed || !mounted || ops !== op) return;
    function readAfterInflight() {
      if (destroyed || !mounted || ops !== op) return;
      return refreshState().then(function (ok) {
        if (!destroyed && mounted && ops === op && opened && history.loaded) {
          loadHistory(true);
        }
        return ok;
      });
    }
    if (stateInflight) {
      return Promise.resolve(stateInflight).then(readAfterInflight, readAfterInflight);
    }
    return readAfterInflight();
  }

  function removeAllReplyActionBars(root) {
    var scope = root && root.querySelectorAll ? root : doc.body;
    if (!scope) return;
    var bars = scope.querySelectorAll('.ai-reply-actions');
    for (var i = bars.length - 1; i >= 0; i -= 1) removeNode(bars[i]);
    if (scope.nodeType === 1 && scope.classList && scope.classList.contains('ai-reply-actions')) {
      removeNode(scope);
    }
  }

  var exported = {
    挂载: mount,
    打开: openPanel,
    销毁: destroy,
    刷新消息资格: refreshMessageEligibility,
    挂载逐条操作: mountMessageActions,
    移除逐条操作: removeAllReplyActionBars,
    刷新去重: syncEntry
  };
  try {
    Object.defineProperty(doc, KEY, { value: exported, configurable: false });
  } catch (_) {
    doc[KEY] = exported;
  }
  win.玩家会话菜单 = exported;
})(window);

/* 接在 玩家会话菜单.js 尾；不调用或重复挂载 玩家会话菜单。 */
(function () {
  "use strict";

  var ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
  var views = new Set();
  var viewsByContainer = new WeakMap();

  function installStyle() {
    if (document.getElementById("玩家图片入口样式")) return;
    var style = document.createElement("style");
    style.id = "玩家图片入口样式";
    style.textContent = [
      ".pimg-entry{box-sizing:border-box;position:relative;display:inline-flex;flex-wrap:wrap;",
      "align-items:center;gap:6px;width:auto;max-width:100%;margin:0;padding:0;border:0;",
      "background:transparent;color:#f2ecfa;vertical-align:middle;",
      "font:14px/1.4 system-ui,-apple-system,'Microsoft YaHei',sans-serif;color-scheme:dark}",
      ".pimg-entry *{box-sizing:border-box}",
      ".pimg-toolbar{display:inline-flex;align-items:center;flex:none}",
      "#bt-shell .pimg-entry .pimg-choose{color:var(--sk-tx);background:var(--sk-bg2);border-color:var(--sk-bd)}",
      "#bt-shell .pimg-entry .pimg-choose:hover,#bt-shell .pimg-entry .pimg-choose:focus{color:var(--sk-bg2);background:var(--sk-tx);border-color:var(--sk-tx);outline:2px solid var(--sk-tx);outline-offset:2px}",
      ".pimg-entry button{border:1px solid #75639d;border-radius:7px;background:transparent;",
      "color:#fff;font:inherit;cursor:pointer;touch-action:manipulation}",
      ".pimg-entry .pimg-choose{display:inline-flex;align-items:center;justify-content:center;",
      "width:40px;height:40px;min-height:40px;padding:0}",
      ".pimg-choose svg{display:block;width:21px;height:21px;fill:none;stroke:currentColor;",
      "stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}",
      ".pimg-entry button:hover{background:#403354;border-color:#b39ddb}",
      ".pimg-entry button:disabled{cursor:wait;opacity:.6}",
      ".pimg-entry button:focus-visible{outline:3px solid #c8b2ff;outline-offset:2px}",
      ".pimg-list{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}",
      ".pimg-item{position:relative;flex:none;width:54px;height:54px;padding:0;",
      "border:1px solid #55466f;border-radius:8px;background:#241e31}",
      ".pimg-thumb{display:block;width:100%;height:100%;border-radius:7px;object-fit:cover}",
      ".pimg-entry .pimg-remove{position:absolute;top:-7px;right:-7px;display:flex;",
      "align-items:center;justify-content:center;width:24px;height:24px;min-height:24px;",
      "padding:0;border-radius:50%;background:#302641;font-size:17px;line-height:1}",
      ".pimg-entry .pimg-remove:hover{background:#7c3f52}",
      ".pimg-error{flex:1 0 100%;width:min(320px,72vw);max-width:72vw;margin:2px 0 0;",
      "padding:6px 8px;border:1px solid #864f59;border-radius:6px;background:#2b1b25;",
      "color:#ffb4b0;font-size:12px;overflow-wrap:anywhere;white-space:normal}",
      ".pimg-entry [hidden]{display:none!important}",
      /* 小屏显示“附件”文字；仍复用原图片选择按钮与上传/移除动作。 */
      "@media(max-width:820px),(max-height:520px){.pimg-entry .pimg-choose{width:auto;min-width:52px;height:44px;padding:0 10px;gap:4px}.pimg-entry .pimg-choose::after{content:\"附件\";font-size:13px;line-height:1;white-space:nowrap}}"
    ].join("");
    (document.head || document.documentElement).appendChild(style);
  }

  function errorMessage(error) {
    return error && typeof error.message === "string" && error.message
      ? error.message
      : String(error);
  }

  function showError(state, error) {
    if (!state.error) return;
    if (error == null) {
      state.error.textContent = "";
      state.error.hidden = true;
    } else {
      state.error.textContent = errorMessage(error);
      state.error.hidden = false;
    }
  }

  function render(state) {
    var names;
    try {
      names = state.attachment.列表();
      if (!Array.isArray(names)) {
        throw new TypeError("图片附件列表必须返回文件名字符串数组。");
      }
    } catch (error) {
      state.list.textContent = "";
      state.list.hidden = true;
      showError(state, error);
      return [];
    }

    state.list.textContent = "";
    names.forEach(function (name, index) {
      var item = document.createElement("li");
      item.className = "pimg-item";

      var thumbnail = document.createElement("img");
      thumbnail.className = "pimg-thumb";
      thumbnail.alt = String(name);
      thumbnail.title = String(name);
      thumbnail.draggable = false;
      thumbnail.addEventListener("error", function () {
        if (state.list.contains(thumbnail)) {
          showError(state, new Error("无法加载图片预览：" + String(name)));
        }
      });
      if (typeof state.attachment.预览 === "function") {
        try {
          var source = state.attachment.预览(index);
          if (typeof source === "string" && source) {
            thumbnail.src = source;
          } else {
            thumbnail.alt = "暂无预览：" + String(name);
          }
        } catch (error) {
          thumbnail.alt = "预览不可用：" + String(name);
          showError(state, error);
        }
      } else {
        thumbnail.alt = "暂无预览：" + String(name);
      }

      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "pimg-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "移除图片：" + String(name));
      remove.title = "移除图片：" + String(name);
      remove.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        try {
          state.attachment.移除(index);
          showError(state, null);
          var remaining = render(state);
          var buttons = state.list.querySelectorAll(".pimg-remove");
          if (remaining.length && buttons.length) {
            buttons[Math.min(index, buttons.length - 1)].focus();
          } else {
            state.choose.focus();
          }
        } catch (error) {
          showError(state, error);
        }
      });

      item.appendChild(thumbnail);
      item.appendChild(remove);
      state.list.appendChild(item);
    });

    state.list.hidden = names.length === 0;
    if (!names.length) showError(state, null);
    return names;
  }

  function build(state) {
    /* 清理同容器内本入口的旧节点，避免重复挂载；不触碰原消息输入框。 */
    Array.prototype.slice.call(state.container.children).forEach(function (node) {
      if (node.getAttribute && node.getAttribute("data-player-image-entry") === "true") {
        node.remove();
      }
    });

    var root = document.createElement("section");
    root.className = "pimg-entry";
    root.setAttribute("data-player-image-entry", "true");
    root.setAttribute("aria-label", "图片附件");
    /* 阻止容器上常见的 active 冒泡点击代理把附件按钮当作导航项。 */
    root.addEventListener("click", function (event) {
      event.stopPropagation();
    });

    var toolbar = document.createElement("div");
    toolbar.className = "pimg-toolbar";

    var choose = document.createElement("button");
    choose.type = "button";
    choose.className = "pimg-choose";
    choose.setAttribute("aria-label", "添加图片");
    choose.title = "添加图片";
    choose.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M15 8h.01M3 16l5-5c.7-.7 1.8-.7 2.5 0L16 16"></path>' +
      '<path d="m14 14 1-1c.7-.7 1.8-.7 2.5 0L21 16"></path>' +
      '<path d="M12 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6"></path>' +
      '<path d="M19 16v6M16 19h6"></path></svg>';

    var input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPT;
    input.multiple = true;
    input.hidden = true;
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");

    var list = document.createElement("ul");
    list.className = "pimg-list";
    list.setAttribute("aria-label", "待发送图片");

    var error = document.createElement("p");
    error.className = "pimg-error";
    error.setAttribute("role", "alert");
    error.setAttribute("aria-live", "assertive");
    error.setAttribute("aria-atomic", "true");
    error.hidden = true;

    toolbar.appendChild(choose);
    root.appendChild(toolbar);
    root.appendChild(input);
    root.appendChild(list);
    root.appendChild(error);
    state.container.appendChild(root);

    state.root = root;
    state.choose = choose;
    state.input = input;
    state.list = list;
    state.error = error;

    choose.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      showError(state, null);
      input.click();
    });

    input.addEventListener("change", async function () {
      if (!input.files || !input.files.length) return;
      var token = state.selectionSeq = (state.selectionSeq || 0) + 1;
      var attachment = state.attachment;
      state.choose.disabled = true;
      state.root.setAttribute("aria-busy", "true");
      try {
        await attachment.选择(input.files);
        if (token !== state.selectionSeq) return;
        showError(state, null);
        render(state);
      } catch (exception) {
        if (token === state.selectionSeq) showError(state, exception);
      } finally {
        if (token !== state.selectionSeq) return;
        /* 允许下次再次选择同一个文件。 */
        input.value = "";
        state.choose.disabled = false;
        state.root.removeAttribute("aria-busy");
      }
    });
  }

  function ensureRoot(state) {
    if (!state.root || !state.container.contains(state.root)) {
      build(state);
    }
  }

  function 挂载(附件, 容器) {
    if (!附件 || typeof 附件.选择 !== "function" ||
        typeof 附件.移除 !== "function" || typeof 附件.列表 !== "function") {
      throw new TypeError("挂载需要有效的玩家图片附件对象。");
    }
    if (!容器 || 容器.nodeType !== 1 || typeof 容器.appendChild !== "function") {
      throw new TypeError("挂载需要有效的图片入口容器。");
    }

    installStyle();
    var state = viewsByContainer.get(容器);
    if (!state) {
      state = { container: 容器, attachment: 附件, root: null };
      viewsByContainer.set(容器, state);
      views.add(state);

      /* nav 重画清空容器时恢复入口；不使用轮询。 */
      if (typeof MutationObserver !== "undefined") {
        state.observer = new MutationObserver(function () {
          if (state.container.isConnected &&
              (!state.root || !state.container.contains(state.root))) {
            build(state);
            render(state);
          }
        });
        state.observer.observe(容器, { childList: true });
      }
    } else if (state.attachment !== 附件) {
      state.attachment = 附件;
      if (state.input) state.input.value = "";
      state.selectionSeq = (state.selectionSeq || 0) + 1;
      showError(state, null);
      state.choose.disabled = false;
      state.root.removeAttribute("aria-busy");
    }

    ensureRoot(state);
    render(state);
  }

  function 刷新() {
    /* 宿主可在发送成功、调用 附件.接收(票) 后调用此方法。 */
    views.forEach(function (state) {
      ensureRoot(state);
      render(state);
    });
  }

  window.玩家图片入口 = {
    挂载: 挂载,
    刷新: 刷新
  };
})();
