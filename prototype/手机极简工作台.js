/* ============================================================
   手机极简工作台.js · 窄屏/安卓默认极简 AI 一键制卡 + 诊断改卡
   ------------------------------------------------------------
   设计原则：
     · 桌面端（>820px 且非移动 UA）零侵入，保持原有完整工作台；
     · 手机端默认进入极简首页：「一键制卡」（顶栏仅 2 页：一键制卡 / 诊断改卡）；
     · 直连手机 ElecKoi 模型 + 思考开关/强度选择；
     · 可视分步进度条 + 精准报错 + 断点重试当前步 + 全部重来；
     · 成卡一键新建导入 ElecKoi，改已有卡绝不覆盖原卡。
   ============================================================ */
(function () {
  'use strict';

  function isMobileEnv() {
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('mobile') === '1') return true;
      if (q.get('desktop') === '1') return false;
      if (sessionStorage.getItem('ms_force_desktop') === '1') return false;
      if (sessionStorage.getItem('ms_force_mobile') === '1') return true;
    } catch (e) {}
    return window.innerWidth <= 820 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
  }

  var state = {
    tab: 'make', /* 'make' | 'edit' */
    models: [],
    selectedModel: null,
    modelBusy: false,
    hostOk: false,
    hostError: '',
    /* tab 1: 一键制卡 */
    input: '',
    worldMode: 'auto',
    cardType: 'auto',
    trpgFramework: 'coc7e',
    trpgOneClickMode: 'simple',
    trpgTheme: '',
    tier: 'standard',
    enableCouncil: true,
    builtinScenePack: '',
    job: null,
    stepsMeta: [],
    jobRunning: false,
    jobPending: '',
    jobReady: false,
    jobReadError: '',
    importNameMake: '',
    /* tab 2: 诊断改卡 */
    characters: [],
    canReadback: false,
    canImportNew: false,
    bridgeError: '',
    selectedCharId: '',
    loadedProject: null,
    loadingChar: false,
    diagnosis: null,
    diagnosisError: '',
    diagnosing: false,
    chatMessages: [],
    chatInput: '',
    chatBusy: false,
    undoAvailable: false,
    undoBusy: false,
    importNameEdit: '',
    importingProject: '',
    importResults: Object.create(null),
  };

  var pollTimer = null;
  var jobRequest = 0;
  var characterRequest = 0;
  var toastTimer = null;
  var renderPending = false;
  var pointerActive = false;

  function showToast(msg, durationMs) {
    if (document.body.getAttribute('data-mobile-simple') !== '1') return;
    var toast = ensureShell().querySelector('#ms-toast');
    if (!toast) return;
    toast.textContent = String(msg || '');
    toast.hidden = !toast.textContent;
    if (toastTimer) clearTimeout(toastTimer);
    var ms = typeof durationMs === 'number' ? durationMs : (toast.textContent.length > 20 || /失败|错误|无效|异常|超过|上限|不符合/.test(toast.textContent) ? 5500 : 3200);
    toastTimer = setTimeout(function () { toast.hidden = true; toast.textContent = ''; }, ms);
  }

  function api(url, method, body) {
    var opt = { method: method || 'GET', headers: { 'content-type': 'application/json' }, cache: 'no-store' };
    if (body !== undefined) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return { ok: false, transportFailure: true, error: '服务返回异常（HTTP ' + r.status + '）' }; });
    }).catch(function () {
      return { ok: false, transportFailure: true, error: '连接工作台失败，请确认 ElecKoi 在前台并刷新重试' };
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function projectKey(project) {
    return project && project.projectName && project.projectInstance
      ? JSON.stringify([project.projectName, project.projectInstance]) : '';
  }

  function loadModels(showFeedback) {
    if (state.modelBusy) return;
    state.modelBusy = true;
    if (showFeedback) render();
    return api('/api/mobile/models', 'GET').then(function (d) {
      state.modelBusy = false;
      if (!d || !d.ok) {
        if (showFeedback) showToast((d && d.error) || '刷新模型失败，请稍后重试');
        render(true);
        return;
      }
      state.models = d.models || [];
      state.selectedModel = d.selected || null;
      state.hostOk = !!d.hostOk;
      state.hostError = d.hostError || '';
      render(true);
      if (showFeedback) {
        var ch = (state.selectedModel && state.selectedModel.channel === 'host') ? 'DSH 宿主' : '兼容直连';
        showToast('已同步 ' + state.models.length + ' 个模型（' + ch + '）');
      }
    });
  }

  function selectModel(provider, model, thinking) {
    if (state.modelBusy) return;
    state.modelBusy = true;
    render();
    var payload = { provider: provider, model: model };
    if (thinking !== undefined) {
      payload.thinking = thinking;
      payload.reasoningEffort = thinking;
    }
    return api('/api/mobile/models/select', 'POST', payload).then(function (d) {
      state.modelBusy = false;
      if (d && d.ok) {
        state.models = d.models || state.models;
        state.selectedModel = d.selected || state.selectedModel;
      } else {
        showToast((d && d.error) || '切换模型或思考等级失败，请刷新重试');
      }
      render(true);
    });
  }

  function loadJob() {
    if (state.jobPending) return;
    stopPolling();
    var request = ++jobRequest;
    return api('/api/mobile/world-job', 'GET').then(function (d) {
      if (request !== jobRequest) return;
      if (!d || !d.ok) {
        state.jobReadError = (d && d.error) || '读取制卡任务失败';
        if (state.jobRunning) startPolling();
        else if (state.tab === 'make') render(true);
        return;
      }
      state.stepsMeta = d.stepsMeta || [];
      state.jobReady = true;
      state.jobReadError = '';
      updateJob(d.job, d.running);
    });
  }

  function updateJob(job, running) {
    var previous = state.job && state.job.resultProject;
    var next = job && job.resultProject;
    if (projectKey(previous) !== projectKey(next)) {
      state.importNameMake = (next && next.workName) || '';
    }
    if (job && job.params && job.params.输入 && (!state.job || state.job.jobId !== job.jobId)) {
      state.input = job.params.输入;
      state.worldMode = job.params.世界模式 || 'auto';
      state.cardType = job.params.卡型 || 'auto';
      state.tier = job.params.档位 || 'standard';
      if (state.cardType === 'trpg') {
        state.trpgFramework = job.params.跑团框架 || 'coc7e';
        state.trpgOneClickMode = job.params.跑团一键模式 || 'simple';
        state.trpgTheme = job.params.跑团主题 || '';
        if (state.trpgOneClickMode === 'deep') state.enableCouncil = job.params.开启深度评审 !== false;
      }
    }
    state.job = job || null;
    state.jobRunning = typeof running === 'boolean' ? running : !!(job && job.status === 'running');
    if (state.tab === 'make') render(true);
    if (state.jobRunning) startPolling();
    else stopPolling();
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setTimeout(function () {
      pollTimer = null;
      loadJob();
    }, 1800);
  }

  function stopPolling() {
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  }

  function loadCharacters(showFeedback) {
    var request = ++characterRequest;
    return api('/api/mobile/characters', 'GET').then(function (d) {
      if (request !== characterRequest) return;
      if (!d || !d.ok) {
        if (showFeedback) showToast((d && d.error) || '刷新角色列表失败');
        return;
      }
      state.characters = d.items || [];
      state.canReadback = !!d.canReadback;
      state.canImportNew = !!d.canImportNew;
      state.bridgeError = d.bridgeError || '';
      if (!state.characters.some(function (item) { return item.id === state.selectedCharId; })) {
        state.selectedCharId = state.characters.length ? state.characters[0].id : '';
      }
      if (showFeedback) showToast(state.bridgeError || '已刷新角色列表');
      render(true);
    });
  }

  function changeJob(action, payload, failure) {
    if (state.jobPending || !state.jobReady || state.importingProject) return;
    state.jobPending = action;
    ++jobRequest;
    stopPolling();
    render();
    return api('/api/mobile/world-job/' + action, 'POST', payload).then(function (d) {
      state.jobPending = '';
      if (!d || !d.ok) {
        showToast((d && d.error) || failure);
        if (state.tab === 'make') render(true);
      } else {
        updateJob(d.job, d.running);
        if (action === 'reset') showToast('已重置，可以重新开始一键制卡');
      }
      return loadJob();
    });
  }

  function onStartMake() {
    if (state.jobRunning || (state.job && state.job.status !== 'idle')) return;
    var txt = (state.input || '').trim();
    if (txt.length < 6) { showToast('请先粘贴文章，或写下至少 6 字的想法与思路'); return; }
    return changeJob('start', {
      input: txt,
      worldMode: state.worldMode,
      cardType: state.cardType,
      trpgFramework: state.cardType === 'trpg' ? state.trpgFramework : '',
      trpgOneClickMode: state.cardType === 'trpg' ? state.trpgOneClickMode : '',
      trpgTheme: state.cardType === 'trpg' ? state.trpgTheme : '',
      tier: state.tier,
      enableCouncil: state.enableCouncil,
      builtinScenePack: state.cardType === 'galgame' || state.cardType === 'auto' ? state.builtinScenePack : '',
    }, '启动制卡失败');
  }

  function onRetryStep(jobId) {
    if (state.jobRunning || !state.job || state.job.jobId !== jobId || !state.job.params || !state.job.params.输入) return;
    return changeJob('retry', {}, '重试失败');
  }

  function onSkipReview(jobId) {
    if (state.jobRunning || !state.job || state.job.jobId !== jobId) return;
    return changeJob('skip-review', {}, '跳过评审失败');
  }

  function onResetJob(jobId) {
    if (!state.job || state.job.jobId !== jobId) return;
    return changeJob('reset', {}, '重置失败');
  }

  function onImportNew(fromTab, expectedProjectKey, clearPending) {
    var fromMake = fromTab === 'make';
    var result = state.job && state.job.resultProject;
    var project = fromMake ? result : state.loadedProject;
    var key = projectKey(project);
    if (!key || key !== expectedProjectKey || editBusy() || state.jobPending) return;
    if (fromMake && Array.isArray(result.contractErrors) && result.contractErrors.length) return;
    var name = fromMake ? state.importNameMake : state.importNameEdit;
    state.importingProject = key;
    render();
    var payload = { projectName: project.projectName, projectInstance: project.projectInstance, customName: name };
    if (clearPending) payload.clearPendingImport = true;
    return api('/api/mobile/characters/import-new', 'POST', payload).then(function (d) {
      state.importingProject = '';
      if (d && d.ok && projectKey(d) === key && d.status === 'verified' && d.verifiedNew === true && d.characterId) {
        state.importResults[key] = { message: '已确认新建角色「' + (d.name || d.characterId) + '」' };
        loadCharacters();
        loadJob();
      } else if (d && d.ok && projectKey(d) === key && d.status === 'cleared') {
        state.importResults[key] = { message: '已清除待确认的导入记录。' };
      } else if (d && (d.pending || d.transportFailure || d.ok || (state.importResults[key] && state.importResults[key].pending))) {
        state.importResults[key] = {
          pending: true,
          message: d.pending && d.error ? d.error : '尚未确认是否创建了新角色，请核对上次导入。',
        };
      } else {
        state.importResults[key] = { error: true, message: (d && d.error) || '导入失败' };
      }
      render(true);
    });
  }

  function editBusy() {
    return state.loadingChar || state.diagnosing || state.chatBusy || state.undoBusy || !!state.importingProject;
  }

  function setEditProject(project, message, importName) {
    state.loadedProject = project;
    state.diagnosis = null;
    state.diagnosisError = '';
    state.chatInput = '';
    state.undoAvailable = !!project.undoAvailable;
    state.importNameEdit = importName;
    state.chatMessages = [{ role: 'ai', text: message }];
  }

  function onLoadCharacter(characterId) {
    if (editBusy()) return;
    if (!characterId || !state.characters.some(function (item) { return item.id === characterId; })) {
      showToast('请先选择一张 ElecKoi 角色卡');
      return;
    }
    state.loadingChar = true;
    render();
    return api('/api/mobile/characters/load', 'POST', { characterId: characterId }).then(function (d) {
      state.loadingChar = false;
      if (!d || !d.ok || !projectKey(d)) {
        showToast((d && d.error) || '读取角色卡失败，未取得独立副本工程');
        render(true);
        return;
      }
      var name = d.sourceName || '角色卡';
      setEditProject(d, '已为「' + name + '」创建独立副本，正在诊断。', name + '（改）');
      return runDiagnosis(true);
    });
  }

  function runDiagnosis(useAI) {
    var project = state.loadedProject;
    var key = projectKey(project);
    if (!key || editBusy()) return;
    state.diagnosing = true;
    state.diagnosisError = '';
    render(true);
    return api('/api/mobile/characters/diagnose', 'POST', { projectName: project.projectName, projectInstance: project.projectInstance, useAI: useAI !== false }).then(function (d) {
      state.diagnosing = false;
      if (state.loadedProject !== project) return;
      if (!d || !d.ok || projectKey(d) !== key) {
        state.diagnosisError = (d && d.error) || '诊断失败，工作台未确认当前工程';
      } else {
        state.diagnosis = d.diagnosis;
        state.diagnosisError = d.aiError || '';
        state.undoAvailable = !!d.undoAvailable;
      }
      render(true);
    });
  }

  function onSendChatEdit(customInstruction) {
    var project = state.loadedProject;
    var key = projectKey(project);
    if (!key || editBusy()) return;
    var text = String(customInstruction != null ? customInstruction : state.chatInput || '').trim();
    if (!text) { showToast('请输入你的修改要求'); return; }
    if (customInstruction == null) state.chatInput = '';
    state.chatMessages.push({ role: 'user', text: text });
    state.chatBusy = true;
    render();
    return api('/api/mobile/characters/chat-edit', 'POST', { projectName: project.projectName, projectInstance: project.projectInstance, instruction: text }).then(function (d) {
      state.chatBusy = false;
      if (state.loadedProject !== project) return;
      if (!d || !d.ok || projectKey(d) !== key) {
        state.chatMessages.push({ role: 'ai', text: '❌ 修改未完成：' + ((d && d.error) || '请重试') });
        render(true);
        return;
      }
      var lines = [d.reply || '已完成修改。'];
      if (d.changes && d.changes.length) {
        lines.push('【本次改动】\n· ' + d.changes.join('\n· '));
      }
      if (d.validationWarnings && d.validationWarnings.length) {
        lines.push('【引擎契约拦截提醒】\n· ' + d.validationWarnings.join('\n· '));
      }
      state.chatMessages.push({ role: 'ai', text: lines.join('\n\n') });
      state.undoAvailable = !!d.undoAvailable;
      render(true);
    });
  }

  function onUndoEdit() {
    var project = state.loadedProject;
    var key = projectKey(project);
    if (!key || !state.undoAvailable || editBusy()) return;
    state.undoBusy = true;
    render();
    return api('/api/mobile/characters/undo', 'POST', { projectName: project.projectName, projectInstance: project.projectInstance }).then(function (d) {
      state.undoBusy = false;
      if (state.loadedProject !== project) return;
      if (!d || !d.ok || projectKey(d) !== key) {
        showToast((d && d.error) || '无法撤销');
      } else {
        state.undoAvailable = !!d.undoAvailable;
        state.chatMessages.push({ role: 'ai', text: '↩ 已撤销上一轮修改，恢复到修改前快照。' });
      }
      render(true);
    });
  }

  function formatEffortLabel(id, label) {
    if (label && label !== id) return label;
    var map = {
      '': '默认',
      'off': '关闭',
      'none': '关闭',
      'disabled': '关闭',
      'minimal': '极低',
      'low': '低',
      'medium': '中',
      'high': '高',
      'xhigh': '极高',
      'max': '最高',
      'enabled': '开启',
      'on': '开启',
      'auto': '自动',
    };
    var key = String(id == null ? '' : id).toLowerCase();
    return map[key] || label || id || '默认';
  }

  function renderModelBar() {
    var sel = state.selectedModel;
    var disabled = state.modelBusy ? ' disabled' : '';
    /* 按提供方分组渲染，与 DSH 原生模型选择菜单保持一致 */
    var groups = [];
    var groupMap = {};
    state.models.forEach(function (m) {
      var gKey = m.provider || 'default';
      if (!groupMap[gKey]) {
        groupMap[gKey] = { label: m.providerLabel || m.provider || '模型', items: [] };
        groups.push(groupMap[gKey]);
      }
      groupMap[gKey].items.push(m);
    });
    var opts = groups.map(function (g) {
      var inner = g.items.map(function (m) {
        var val = m.provider + '||' + m.model;
        var cur = sel && sel.provider === m.provider && sel.model === m.model;
        var hasThink = m.supportsThinking && Array.isArray(m.thinkingOptions) && m.thinkingOptions.length > 0;
        var badge = hasThink ? ' · 可调思考' : '';
        return '<option value="' + esc(val) + '"' + (cur ? ' selected' : '') + '>' + esc((m.label || m.model) + badge) + '</option>';
      }).join('');
      return '<optgroup label="' + esc(g.label) + '">' + inner + '</optgroup>';
    }).join('');

    var pill = !sel
      ? '<span class="ms-status-pill warn">● 未配置模型</span>'
      : (sel.channel === 'host'
        ? '<span class="ms-status-pill ok">● 已连 DSH 宿主</span>'
        : '<span class="ms-status-pill warn" title="' + esc(state.hostError || '当前走本地配置直连通道') + '">● 兼容直连模式</span>');

    var rawOpts = (sel && Array.isArray(sel.thinkingOptions)) ? sel.thinkingOptions : [];
    var thinkOptions = rawOpts.map(function (o) {
      if (typeof o === 'string') return { id: o, label: formatEffortLabel(o, o) };
      return { id: o.id, label: formatEffortLabel(o.id, o.label), description: o.description || '' };
    });
    var supportsThink = !!(sel && sel.supportsThinking && thinkOptions.length > 0);
    var activeThink = (sel && sel.appliedThinking !== undefined) ? String(sel.appliedThinking) : '';

    var thinkControlHtml = '';
    if (!supportsThink) {
      thinkControlHtml = '<div class="ms-think-row">' +
        '<span class="ms-think-label">思考等级</span>' +
        '<span class="ms-think-empty">当前模型在 DSH 中不提供思考等级</span>' +
      '</div>';
    } else if (thinkOptions.length <= 5) {
      var thinkBtns = thinkOptions.map(function (lv) {
        var cls = 'ms-think-btn' + (activeThink === lv.id ? ' active' : '');
        var titleAttr = lv.description ? ' title="' + esc(lv.description) + '"' : '';
        return '<button type="button" class="' + cls + '" data-think="' + esc(lv.id) + '"' + titleAttr + disabled + '>' + esc(lv.label) + '</button>';
      }).join('');
      thinkControlHtml = '<div class="ms-think-row">' +
        '<span class="ms-think-label">思考等级</span>' +
        '<div class="ms-think-group">' + thinkBtns + '</div>' +
      '</div>';
    } else {
      var thinkSelectOpts = thinkOptions.map(function (lv) {
        return '<option value="' + esc(lv.id) + '"' + (activeThink === lv.id ? ' selected' : '') + '>' + esc(lv.label) + '</option>';
      }).join('');
      thinkControlHtml = '<div class="ms-think-row">' +
        '<span class="ms-think-label">思考等级</span>' +
        '<select id="ms-think-select" class="ms-select ms-think-select"' + disabled + '>' + thinkSelectOpts + '</select>' +
      '</div>';
    }

    return '<section class="ms-card ms-model-bar">' +
      '<div class="ms-card-title"><span>🤖 ElecKoi 模型与思考</span>' + pill + '</div>' +
      '<div class="ms-model-row">' +
        '<select id="ms-model-select" class="ms-select"' + disabled + '>' +
          (opts || '<option value="">请先去 ElecKoi 底部「模型」页配置模型</option>') +
        '</select>' +
        '<button type="button" id="ms-model-refresh" class="ms-btn-ghost"' + disabled + '>刷新</button>' +
      '</div>' +
      thinkControlHtml +
    '</section>';
  }

  function renderMakeTab() {
    var job = state.job;
    var hasActiveJob = !!(job && job.status && job.status !== 'idle');
    var jobControlsBusy = !!(state.jobPending || state.importingProject);
    var jobDisabled = jobControlsBusy || state.jobRunning || !state.jobReady;
    var stepsMeta = state.stepsMeta.length ? state.stepsMeta : [
      { id: 'world_decision', 序号: 1, 标题: '判定世界构筑策略', 说明: '相似世界观扩展或全新造一个世界' },
      { id: 'world_architect', 序号: 2, 标题: '世界总架构师定骨架', 说明: '核心法则、成长、属性与元素克制' },
      { id: 'combat_designer', 序号: 3, 标题: '战斗与数值师造体系', 说明: '职业、招式、功法、装备、道具与特殊规则' },
      { id: 'narrative_writer', 序号: 4, 标题: '叙事编剧写活人开场', 说明: '队友对手、可玩事件与第一屏开场白' },
      { id: 'council_review', 序号: 5, 标题: '世界评审会交叉质检', 说明: '冲突仲裁与 40 种效果原子强校验' },
      { id: 'commit_project', 序号: 6, 标题: '写入工程并完成体检', 说明: '独立工程落盘与成品打包就绪' },
    ];

    var wmPills = [
      { id: 'auto', t: '🤖 AI 自动判断' },
      { id: 'expand_similar', t: '🧩 相似世界观扩展' },
      { id: 'create_new_world', t: '🌍 全新造一个世界' },
    ].map(function (x) {
      return '<button type="button" class="ms-pill' + (state.worldMode === x.id ? ' active' : '') + '" data-wm="' + x.id + '">' + x.t + '</button>';
    }).join('');

    var tierPills = [
      { id: 'starter', t: '轻快起步' },
      { id: 'standard', t: '标准冒险（推荐）' },
      { id: 'rich', t: '丰富大世界' },
    ].map(function (x) {
      return '<button type="button" class="ms-pill' + (state.tier === x.id ? ' active' : '') + '" data-tier="' + x.id + '">' + x.t + '</button>';
    }).join('');

    var ctPills = [
      { id: 'auto', t: '自动' },
      { id: 'generic', t: '通用战斗' },
      { id: 'cultivation', t: '修仙' },
      { id: 'galgame', t: 'Galgame' },
      { id: 'pokemon', t: '宝可梦' },
      { id: 'trpg', t: '🎲 跑团' },
      { id: 'plain', t: '纯剧情' },
    ].map(function (x) {
      return '<button type="button" class="ms-pill' + (state.cardType === x.id ? ' active' : '') + '" data-ct="' + x.id + '">' + x.t + '</button>';
    }).join('');

    var trpgFwPills = state.cardType === 'trpg'
      ? ('<div class="ms-opt-label">跑团规则框架（程序硬结算 + 零剧透线索隔离）</div><div class="ms-pills">' + [
        { id: 'coc7e', t: '🐙 调查惊悚 CoC 7e' },
        { id: 'dnd5e', t: '⚔️ 奇幻冒险 D&D 5e' },
        { id: 'bitd_horror', t: '🕯️ 规则怪谈 BitD' },
        { id: 'pbta_mystery', t: '🔍 轻叙事悬疑 PbtA' },
      ].map(function (x) {
        return '<button type="button" class="ms-pill' + (state.trpgFramework === x.id ? ' active' : '') + '" data-trpg-fw="' + x.id + '">' + x.t + '</button>';
      }).join('') + '</div><label class="ms-opt-label" for="ms-trpg-theme">玩家界面样式</label>' +
        '<select class="ms-select" id="ms-trpg-theme">' + [
          { id: '', name: '跟随规则框架' },
          { id: 'lovecraft_dossier', name: '旧港档案' },
          { id: 'arcane_parchment', name: '秘法羊皮' },
          { id: 'noir_transit', name: '暗夜雨轨' },
          { id: 'mystery_salon', name: '雾窗沙龙' },
        ].map(function (theme) { return '<option value="' + theme.id + '"' + (state.trpgTheme === theme.id ? ' selected' : '') + '>' + theme.name + '</option>'; }).join('') + '</select>' +
        '<div class="ms-opt-label">制作方式</div><div class="ms-pills">' +
        '<button type="button" class="ms-pill' + (state.trpgOneClickMode === 'simple' ? ' active' : '') + '" data-trpg-depth="simple">简单 · 复用底层</button>' +
        '<button type="button" class="ms-pill' + (state.trpgOneClickMode === 'deep' ? ' active' : '') + '" data-trpg-depth="deep">复杂 · 分块制作</button></div>' +
        (state.trpgOneClickMode === 'deep' ? '<div class="ms-note">当前选择的模型分工处理场景人物、机制和谜团，后台分别保存结果。</div>' : ''))
      : '';

    var inputCard = '<section class="ms-card">' +
      '<div class="ms-card-title"><span>✨ 一键制卡</span><span class="ms-safe-badge">绝不覆盖已有角色</span></div>' +
      '<textarea id="ms-story-input" class="ms-textarea" placeholder="把文章、设定大纲粘贴到这里，或者随手写几句你的世界观、角色、招式想法与思路…">' + esc(state.input) + '</textarea>' +
      '<div class="ms-opt-label">世界构筑方式</div>' +
      '<div class="ms-pills">' + wmPills + '</div>' +
      (state.cardType === 'trpg' && state.trpgOneClickMode === 'simple' ? '' : '<div class="ms-opt-label">' + (state.cardType === 'trpg' ? '跑团内容体量' : '世界内容体量（职业 / 招式 / 功法 / 装备 / 道具 / 特殊规则）') + '</div><div class="ms-pills">' + tierPills + '</div>') +
      '<div class="ms-opt-label">卡型偏好</div>' +
      '<div class="ms-pills">' + ctPills + '</div>' +
      trpgFwPills +
      ((state.cardType === 'galgame' || state.cardType === 'auto')
        ? '<div class="ms-opt-label">内置自由场景包（按需地点 0 常驻膨胀 · PC 完整版自动挂载实图）</div>' +
          '<select id="ms-scene-pack-sel" class="ms-select" style="margin-bottom:8px">' +
            '<option value=""' + (!state.builtinScenePack ? ' selected' : '') + '>不自动挂载（仅用故事自带地点）</option>' +
            '<option value="campus_urban_compact"' + (state.builtinScenePack === 'campus_urban_compact' ? ' selected' : '') + '>✨ 精简校园·城镇场景包（推荐·自动防膨胀且无春夏秋雪）</option>' +
            '<option value="campus_town_seasons"' + (state.builtinScenePack === 'campus_town_seasons' ? ' selected' : '') + '>🌿 完整校园·城镇·四季晴雨雪自由场景包</option>' +
            '<option value="campus"' + (state.builtinScenePack === 'campus' ? ' selected' : '') + '>🏫 校园日常与社团运动全套</option>' +
            '<option value="town"' + (state.builtinScenePack === 'town' ? ' selected' : '') + '>🏙️ 城镇商业与约会全套</option>' +
            '<option value="nature_seasons"' + (state.builtinScenePack === 'nature_seasons' ? ' selected' : '') + '>🌸 四季晴雨雪自然风景全套</option>' +
          '</select>'
        : '') +
      (state.cardType === 'trpg' && state.trpgOneClickMode === 'simple' ? '' : '<label class="ms-check-row"><input type="checkbox" id="ms-council-chk"' + (state.enableCouncil ? ' checked' : '') + '><span>' +
        (state.cardType === 'trpg' ? '请模型复审合成结果（始终先运行程序门禁）' : '开启 AI 交叉终审（推荐；非战斗卡自动 0 Token 跳过战斗数值师）') + '</span></label>') +
      (hasActiveJob ? '' : '<button type="button" id="ms-start-make" class="ms-btn-primary"' + (jobDisabled ? ' disabled' : '') + '>' +
        (state.jobPending === 'start' ? '⏳ 正在启动…' : (state.jobRunning ? '⏳ 正在结束上一个任务…' : '✨ 开始一键制卡')) +
      '</button>') +
      (state.jobReadError ? '<div class="ms-error-box">' + esc(state.jobReadError) +
        '<button type="button" id="ms-refresh-job" class="ms-btn-ghost">重新读取制卡状态</button></div>' :
        (!state.jobReady ? '<div class="ms-opt-label" role="status">正在读取制卡状态…</div>' : '')) +
    '</section>';

    if (!hasActiveJob) return inputCard;

    var doneCount = (job.completedSteps || []).length;
    var pct = Math.round((doneCount / stepsMeta.length) * 100);
    var stepHtml = stepsMeta.map(function (meta) {
      var st = (job.steps && job.steps[meta.id]) || { status: 'pending' };
      var icon = st.status === 'done' ? '✅' : (st.status === 'running' ? '⏳' : (st.status === 'error' ? '❌' : '⚪'));
      var tries = Number(st.attempts) || 0;
      var tryTag = tries >= 2 ? (' · 已尝试 ' + tries + ' 次') : '';
      return '<div class="ms-step ' + esc(st.status) + '">' +
        '<div class="ms-step-icon">' + icon + '</div>' +
        '<div class="ms-step-body">' +
          '<div class="ms-step-title">' + meta.序号 + '. ' + esc(meta.标题) + esc(tryTag) + '</div>' +
          '<div class="ms-step-desc">' + esc(meta.说明) + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    var errHtml = '';
    if ((job.status === 'error' || (job.status === 'running' && !state.jobRunning)) && !state.jobRunning) {
      var error = job.error || { message: '上次运行已中断。可从已保存的步骤继续。' };
      var stopped = !job.error || error.code === 'INTERRUPTED';
      var canSkipReview = error.stepId === 'council_review' && job.steps && job.steps.narrative_writer && job.steps.narrative_writer.status === 'done';
      var preservedCount = (job.completedSteps || []).length;
      var failStepObj = (error.stepId && job.steps && job.steps[error.stepId]) || null;
      var failTimes = Math.max(Number(failStepObj && failStepObj.failCount) || 0, Number(failStepObj && failStepObj.attempts) || 0);
      var costGuardHtml = (!stopped && failTimes >= 2)
        ? ('<div class="ms-result-detail" style="margin-top:4px;padding:6px 8px;border-radius:8px;background:#fef3c7;color:#92400e;border:1px solid #f59e0b">' +
            (canSkipReview
              ? ('💰 防烧额度提醒：评审步已连续失败 ' + failTimes + ' 次，建议直接点下方「跳过评审直接落盘（0 消耗）」，或切换顶部更稳的模型后再试。')
              : ('💰 防烧额度提醒：当前第 ' + esc(error.序号 || '') + ' 步已连续失败 ' + failTimes + ' 次，建议先切换顶部更稳的模型 / 调低思考等级，或精简需求后再点「仅重试当前步」，避免反复消耗额度。')) +
          '</div>')
        : '';
      errHtml = '<div class="ms-error-box">' +
        '<div><strong>' + (stopped ? '上次制卡暂停' : (error.code === 'CONTRACT' ? '未通过引擎契约校验' : '制卡步骤失败')) +
          (error.序号 ? ' · 第 ' + esc(error.序号) + ' 步 ' + esc(error.标题 || error.stepId) : '') + '</strong></div>' +
        '<div class="ms-result-detail">' + esc(error.message || '') + '</div>' +
        (error.hint ? '<div class="ms-result-detail">' + esc(error.hint) + '</div>' : '') +
        (preservedCount > 0 ? '<div class="ms-result-detail" style="color:#0f766e">💾 已安全锁存 ' + preservedCount + ' 步已完成成果（重试仅重跑当前失败步，绝不重写已完成的开场与人物）</div>' : '') +
        costGuardHtml +
        '<div class="ms-btn-row">' +
          '<button type="button" id="ms-retry-step" class="ms-btn-secondary"' + (jobControlsBusy ? ' disabled' : '') + '>' + (stopped ? '从断点继续' : '仅重试当前步') + '</button>' +
          (canSkipReview ? '<button type="button" id="ms-skip-review" class="ms-btn-primary"' + (jobControlsBusy ? ' disabled' : '') + '>跳过评审直接落盘（0 消耗）</button>' : '') +
          '<button type="button" id="ms-reset-job" class="ms-btn-danger"' + (jobControlsBusy ? ' disabled' : '') + '>全部重来</button>' +
        '</div>' +
      '</div>';
    }

    var notesHtml = '';
    if (job.councilNotes && job.councilNotes.length) {
      notesHtml = '<details class="ms-council-box" open><summary style="font-weight:700;cursor:pointer">' + (job.params && job.params.跑团一键模式 ? '制作记录' : '🗣️ 多 AI 角色协作纪要') + '（' + job.councilNotes.length + ' 条）</summary>' +
        job.councilNotes.map(function (n) {
          return '<div class="ms-council-item"><strong>' + esc(n.标题) + '：</strong>' + esc(n.摘要) + '</div>';
        }).join('') +
      '</details>';
    }

    var doneHtml = '';
    if (job.status === 'done' && job.resultProject) {
      var rp = job.resultProject;
      var st = rp.stats || {};
      var errors = Array.isArray(rp.contractErrors) ? rp.contractErrors : [];
      var warnings = Array.isArray(rp.contractWarnings) ? rp.contractWarnings : [];
      var key = projectKey(rp);
      var importStatus = state.importResults[key];
      var importLocked = importStatus && importStatus.pending;
      var importing = !!key && state.importingProject === key;
      doneHtml = '<section class="ms-card" style="border-color:#c7d2fe;background:#fafbff">' +
        '<div class="ms-card-title"><span>' + (errors.length ? '校验未通过：' : '🎉 成卡已就绪：') + esc(rp.workName) + '</span><span class="ms-status-pill ok">' + (rp.mode === 'create_new_world' ? '全新世界' : '世界扩展') + '</span></div>' +
        '<div class="ms-stats">' +
          (rp.isTrpg
            ? ('<span class="ms-stat">场景 ' + (st.跑团场景 || st.地点 || 0) + '</span>' +
               '<span class="ms-stat">线索 ' + (st.跑团线索 || st.事件 || 0) + '</span>' +
               '<span class="ms-stat">人物 ' + (st.跑团人物 || st.人物 || 0) + '</span>' +
               '<span class="ms-stat">道具 ' + (st.道具 || 0) + '</span>' +
               '<span class="ms-stat">商铺 ' + (st.跑团商铺 || 0) + '</span>' +
               '<span class="ms-stat">状态 ' + (st.状态 || 0) + '</span>')
            : ('<span class="ms-stat">职业 ' + (st.职业 || 0) + '</span>' +
               '<span class="ms-stat">招式 ' + (st.招式 || 0) + '（特殊规则 ' + (st.特殊规则招式 || 0) + '）</span>' +
               '<span class="ms-stat">功法 ' + (st.功法 || 0) + '</span>' +
               '<span class="ms-stat">装备 ' + (st.装备 || 0) + '</span>' +
               '<span class="ms-stat">道具 ' + (st.道具 || 0) + '</span>' +
               '<span class="ms-stat">人物 ' + (st.人物 || 0) + '</span>')) +
        '</div>' +
        (rp.deliverables ? '<div class="ms-btn-row">' +
          '<a class="ms-btn-secondary" href="/api/mobile/world-job/output?type=player&amp;jobId=' + encodeURIComponent(job.jobId) + '">下载玩家 PNG</a>' +
          '<a class="ms-btn-secondary" href="/api/mobile/world-job/output?type=author&amp;jobId=' + encodeURIComponent(job.jobId) + '">下载可编辑工程 ZIP</a></div>' : '') +
        (warnings.length ? '<div class="ms-error-box ms-result-detail"><strong>工程校验提醒</strong>\n' + esc(warnings.join('\n')) + '</div>' : '') +
        (rp.tokenAudit && rp.tokenAudit.摘要胶囊
          ? '<div style="margin:4px 0 8px;padding:7px 10px;border-radius:9px;background:#f1f5f9;color:#334155;font-size:12px;line-height:1.45">' +
              '<div>' + esc(rp.tokenAudit.摘要胶囊) + '</div>' +
              (Array.isArray(rp.tokenAudit.提醒) && rp.tokenAudit.提醒.length
                ? '<div style="margin-top:4px;color:#64748b">' + rp.tokenAudit.提醒.map(function (t) { return '· ' + esc(t); }).join('<br>') + '</div>'
                : '') +
            '</div>'
          : '') +
        (errors.length ? '<div class="ms-error-box ms-result-detail">' + esc(errors.join('\n')) + '</div>' : !key ?
          '<div class="ms-error-box ms-result-detail">本次成卡缺少可核对的工程身份。请在完整工作台打开该工程，或重新制卡。</div>' :
          '<div class="ms-opt-label">导入到 ElecKoi 的新角色名</div>' +
          '<input id="ms-import-name-make" class="ms-input" value="' + esc(state.importNameMake) + '"' + (importing || importLocked ? ' readonly' : '') + '>' +
          '<button type="button" id="ms-import-new-make" class="ms-btn-primary"' + (jobControlsBusy || editBusy() ? ' disabled' : '') + '>' +
            (importing ? '⏳ 正在核对导入…' : (importLocked ? '核对上次导入' : '📥 一键导入到 ElecKoi 角色')) +
          '</button>' + renderImportStatus(importStatus, 'ms-clear-import-make', jobControlsBusy || editBusy())) +
        (!importStatus && job.importedCharacter && job.importedCharacter.verifiedNew === true ? renderImportStatus({ message: '已确认新建角色「' + job.importedCharacter.name + '」' }) : '') +
        '<div class="ms-btn-row">' +
          '<button type="button" id="ms-goto-edit-after-make" class="ms-btn-secondary"' + (!key || editBusy() || jobControlsBusy ? ' disabled' : '') + '>💬 用 AI 继续微调</button>' +
          '<button type="button" id="ms-reset-job-done" class="ms-btn-secondary"' + (jobControlsBusy ? ' disabled' : '') + '>✨ 再做一张新卡</button>' +
        '</div>' +
      '</section>';
    }

    var progressCard = '<section class="ms-card">' +
      '<div class="ms-card-title"><span>📊 制卡进度（' + doneCount + ' / ' + stepsMeta.length + ' 步）</span><span>' + pct + '%</span></div>' +
      '<div class="ms-progress-track"><div class="ms-progress-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="ms-steps">' + stepHtml + '</div>' +
      errHtml +
      notesHtml +
      (state.jobRunning ? '<div style="margin-top:8px;text-align:right"><button type="button" id="ms-reset-job-run" class="ms-btn-ghost"' + (jobControlsBusy ? ' disabled' : '') + '>停止并重来</button></div>' : '') +
    '</section>';

    return inputCard + progressCard + doneHtml;
  }

  function renderDiagGroup(title, list, cls) {
    if (!list || !list.length) return '';
    return '<div class="ms-diag-group-title">' + title + '（' + list.length + '）</div>' +
      list.map(function (item) {
        return '<div class="ms-diag-item ' + cls + '">' +
          '<div class="ms-diag-item-head">' +
            '<div class="ms-diag-item-title">' + esc(item.title) + '</div>' +
            (item.fixPrompt ? '<button type="button" class="ms-fix-btn" data-fix="' + esc(item.fixPrompt) + '"' + (editBusy() ? ' disabled' : '') + '>✨ 让 AI 修</button>' : '') +
          '</div>' +
          '<div class="ms-diag-item-detail">' + esc(item.detail) + '</div>' +
        '</div>';
      }).join('');
  }

  function renderImportStatus(status, clearId, disabled) {
    if (!status) return '';
    return '<div class="ms-result-detail ' + (status.error || status.pending ? 'ms-error-box' : 'ms-opt-label') + '" role="status">' + esc(status.message) + '</div>' +
      (status.pending ? '<button type="button" id="' + clearId + '" class="ms-btn-ghost"' + (disabled ? ' disabled' : '') + '>已在 ElecKoi 核对，清除待确认记录</button>' : '');
  }

  function renderEditTab() {
    var busy = editBusy();
    var project = state.loadedProject;
    var key = projectKey(project);
    var charOpts = state.characters.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (state.selectedCharId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');

    var pickerCard = '<section class="ms-card">' +
      '<div class="ms-card-title"><span>📚 读取 ElecKoi 现有角色卡</span><span class="ms-safe-badge">绝不覆盖原卡</span></div>' +
      '<div class="ms-model-row">' +
        '<select id="ms-char-select" class="ms-select"' + (busy ? ' disabled' : '') + '>' +
          (charOpts || '<option value="">' + esc(state.bridgeError || '暂无已导入角色卡') + '</option>') +
        '</select>' +
        '<button type="button" id="ms-char-refresh" class="ms-btn-ghost">刷新</button>' +
      '</div>' +
      '<button type="button" id="ms-char-load" class="ms-btn-primary"' + (!state.selectedCharId || busy ? ' disabled' : '') + '>' +
        (state.loadingChar ? '⏳ 正在从 ElecKoi 读取角色卡（大卡约需数秒）…' : (state.diagnosing ? '⏳ 正在做硬体检与 AI 诊断…' : '🩺 读取此卡并生成 AI 诊断方框')) +
      '</button>' +
    '</section>';

    var diagHtml = '';
    if (key) {
      var dg = state.diagnosis || {};
      diagHtml = '<section class="ms-diag-box">' +
        '<div class="ms-card-title"><span>🩺 诊断 · ' + esc(project.sourceName || project.projectName) + '</span>' +
          '<button type="button" id="ms-rediag" class="ms-btn-ghost"' + (busy ? ' disabled' : '') + '>重新诊断</button>' +
        '</div>' +
        ((state.diagnosing || dg.summary) ? '<div class="ms-diag-summary">' + esc(state.diagnosing ? '正在诊断…' : dg.summary) + '</div>' : '') +
        (state.diagnosisError ? '<div class="ms-error-box ms-result-detail" role="status">' + esc(state.diagnosisError) + '</div>' : '') +
        renderDiagGroup('🔴 必须修复', dg.critical, 'critical') +
        renderDiagGroup('🟡 建议优化', dg.warnings, 'warn') +
        renderDiagGroup('💡 世界与招式扩展建议', dg.enhancements, 'enhance') +
      '</section>';
    }

    var chatHtml = '';
    if (key) {
      var importStatus = state.importResults[key];
      var importLocked = importStatus && importStatus.pending;
      var importing = state.importingProject === key;
      var logHtml = state.chatMessages.map(function (m) {
        return '<div class="ms-msg ' + (m.role === 'user' ? 'user' : 'ai') + '">' + esc(m.text) + '</div>';
      }).join('');
      chatHtml = '<section class="ms-card">' +
        '<div class="ms-card-title"><span>💬 全程 AI 对话改卡</span>' +
          (state.undoAvailable ? '<button type="button" id="ms-undo-edit" class="ms-btn-ghost"' + (busy ? ' disabled' : '') + '>↩ 撤销上一轮</button>' : '') +
        '</div>' +
        '<div class="ms-chat-log" id="ms-chat-log">' + logHtml + '</div>' +
        '<textarea id="ms-chat-input" class="ms-textarea" style="min-height:84px" placeholder="直接说你想怎么改：例如「把开场白改得更有代入感」「新增 4 个特殊规则招式和 3 件装备」「加一位傲娇剑修队友」…">' + esc(state.chatInput) + '</textarea>' +
        '<button type="button" id="ms-chat-send" class="ms-btn-primary"' + (busy ? ' disabled' : '') + '>' +
          (state.chatBusy ? '⏳ AI 正在修改卡片…' : '✨ 发送给 AI 修改') +
        '</button>' +
      '</section>' +
      '<section class="ms-card" style="border-color:#c7d2fe;background:#fafbff">' +
        '<div class="ms-card-title"><span>📥 安全保存回 ElecKoi</span><span class="ms-safe-badge">另存为新角色 · 不覆盖原卡</span></div>' +
        '<input id="ms-import-name-edit" class="ms-input" value="' + esc(state.importNameEdit) + '" placeholder="输入新角色名称"' + (importing || importLocked ? ' readonly' : '') + '>' +
        '<button type="button" id="ms-import-new-edit" class="ms-btn-primary"' + (busy || state.jobPending ? ' disabled' : '') + '>' +
          (importing ? '⏳ 正在核对导入…' : (importLocked ? '核对上次导入' : '📥 另存为新角色导入 ElecKoi')) +
        '</button>' +
        renderImportStatus(importStatus, 'ms-clear-import-edit', busy || !!state.jobPending) +
      '</section>';
    }

    return pickerCard + diagHtml + chatHtml;
  }

  function ensureShell() {
    var shell = document.getElementById('mobile-simple-shell');
    if (!shell) {
      shell = document.createElement('div');
      shell.id = 'mobile-simple-shell';
      function flushRender() {
        if (renderPending) setTimeout(function () {
          if (renderPending) render(true);
        }, 0);
      }
      function endPointer() {
        if (!pointerActive) return;
        pointerActive = false;
        flushRender();
      }
      shell.addEventListener('focusout', flushRender);
      shell.addEventListener('pointerdown', function () { pointerActive = true; });
      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);
      window.addEventListener('blur', endPointer);
      document.body.appendChild(shell);
    }
    var reenter = document.getElementById('ms-reenter-btn');
    if (!reenter) {
      reenter = document.createElement('button');
      reenter.id = 'ms-reenter-btn';
      reenter.type = 'button';
      reenter.textContent = '📱 回到手机极简版';
      reenter.addEventListener('click', enterSimpleMode);
      document.body.appendChild(reenter);
    }
    return shell;
  }

  function render(background) {
    if (document.body.getAttribute('data-mobile-simple') !== '1') return;
    var shell = ensureShell();
    var focused = document.activeElement;
    if (background && (pointerActive || (shell.contains(focused) && focused.matches('textarea, input, select')))) {
      renderPending = true;
      return;
    }
    renderPending = false;
    var verEl = document.getElementById('brand-ver');
    var verText = (verEl && verEl.textContent) ? verEl.textContent.trim() : '';
    var toast = shell.querySelector('#ms-toast') || document.createElement('div');
    if (!toast.id) {
      toast.id = 'ms-toast';
      toast.className = 'ms-toast';
      toast.setAttribute('role', 'status');
      toast.hidden = true;
    }

    shell.innerHTML =
      '<header class="ms-header">' +
        '<div class="ms-header-top">' +
          '<div class="ms-brand"><span class="ms-logo">卡</span><span>写卡工作台</span>' + (verText ? '<span class="ms-ver">' + esc(verText) + '</span>' : '') + '</div>' +
          '<button type="button" id="ms-to-desktop" class="ms-btn-ghost">完整工作台</button>' +
        '</div>' +
        '<nav class="ms-tabs" role="tablist">' +
          '<button type="button" role="tab" aria-selected="' + (state.tab === 'make') + '" class="ms-tab' + (state.tab === 'make' ? ' active' : '') + '" data-tab="make">✨ 一键制卡</button>' +
          '<button type="button" role="tab" aria-selected="' + (state.tab === 'edit') + '" class="ms-tab' + (state.tab === 'edit' ? ' active' : '') + '" data-tab="edit">🩺 诊断改卡</button>' +
        '</nav>' +
      '</header>' +
      '<main class="ms-main">' +
        renderModelBar() +
        (state.tab === 'make' ? renderMakeTab() : renderEditTab()) +
      '</main>';
    shell.appendChild(toast);

    bindEvents(shell);
  }

  function bindEvents(shell) {
    var jobId = state.job && state.job.jobId;
    var makeProjectKey = projectKey(state.job && state.job.resultProject);
    var editProjectKey = projectKey(state.loadedProject);
    var toDesk = shell.querySelector('#ms-to-desktop');
    if (toDesk) toDesk.addEventListener('click', function () {
      try {
        sessionStorage.setItem('ms_force_desktop', '1');
        sessionStorage.removeItem('ms_force_mobile');
      } catch (e) {}
      document.body.removeAttribute('data-mobile-simple');
    });

    shell.querySelectorAll('.ms-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.getAttribute('data-tab') || 'make';
        if (tab === state.tab) return;
        state.tab = tab;
        render();
        window.scrollTo(0, 0);
        document.body.scrollTop = 0;
        if (state.tab === 'edit' && !state.characters.length) loadCharacters();
      });
    });

    var mSel = shell.querySelector('#ms-model-select');
    if (mSel) mSel.addEventListener('change', function () {
      var parts = String(mSel.value || '').split('||');
      /* 切换模型时自动切到新模型在 DSH 中的默认思考等级，与 DSH 原生选择一致 */
      if (parts.length === 2) selectModel(parts[0], parts[1]);
    });
    var mRef = shell.querySelector('#ms-model-refresh');
    if (mRef) mRef.addEventListener('click', function () { loadModels(true); });

    shell.querySelectorAll('.ms-think-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled || !state.selectedModel) return;
        selectModel(state.selectedModel.provider, state.selectedModel.model, btn.getAttribute('data-think'));
      });
    });
    var tSel = shell.querySelector('#ms-think-select');
    if (tSel) tSel.addEventListener('change', function () {
      if (!state.selectedModel) return;
      selectModel(state.selectedModel.provider, state.selectedModel.model, tSel.value);
    });

    /* Tab 1 events */
    var storyIn = shell.querySelector('#ms-story-input');
    if (storyIn) storyIn.addEventListener('input', function () { state.input = storyIn.value; });
    shell.querySelectorAll('[data-wm]').forEach(function (b) {
      b.addEventListener('click', function () { state.worldMode = b.getAttribute('data-wm'); render(); });
    });
    shell.querySelectorAll('[data-tier]').forEach(function (b) {
      b.addEventListener('click', function () { state.tier = b.getAttribute('data-tier'); render(); });
    });
    shell.querySelectorAll('[data-ct]').forEach(function (b) {
      b.addEventListener('click', function () { state.cardType = b.getAttribute('data-ct'); render(); });
    });
    shell.querySelectorAll('[data-trpg-fw]').forEach(function (b) {
      b.addEventListener('click', function () { state.trpgFramework = b.getAttribute('data-trpg-fw') || 'coc7e'; render(); });
    });
    shell.querySelectorAll('[data-trpg-depth]').forEach(function (b) {
      b.addEventListener('click', function () { state.trpgOneClickMode = b.getAttribute('data-trpg-depth') || 'simple'; render(); });
    });
    var theme = shell.querySelector('#ms-trpg-theme');
    if (theme) theme.addEventListener('change', function () { state.trpgTheme = theme.value || ''; });
    var chk = shell.querySelector('#ms-council-chk');
    if (chk) chk.addEventListener('change', function () { state.enableCouncil = !!chk.checked; });
    var spSel = shell.querySelector('#ms-scene-pack-sel');
    if (spSel) spSel.addEventListener('change', function () { state.builtinScenePack = spSel.value || ''; });

    var startBtn = shell.querySelector('#ms-start-make');
    if (startBtn) startBtn.addEventListener('click', onStartMake);
    var refreshJob = shell.querySelector('#ms-refresh-job');
    if (refreshJob) refreshJob.addEventListener('click', loadJob);
    var retryBtn = shell.querySelector('#ms-retry-step');
    if (retryBtn) retryBtn.addEventListener('click', function () { onRetryStep(jobId); });
    var skipReviewBtn = shell.querySelector('#ms-skip-review');
    if (skipReviewBtn) skipReviewBtn.addEventListener('click', function () { onSkipReview(jobId); });
    ['#ms-reset-job', '#ms-reset-job-done', '#ms-reset-job-run'].forEach(function (id) {
      var el = shell.querySelector(id);
      if (el) el.addEventListener('click', function () { onResetJob(jobId); });
    });
    var nameMake = shell.querySelector('#ms-import-name-make');
    if (nameMake) nameMake.addEventListener('input', function () { state.importNameMake = nameMake.value; });
    var impMake = shell.querySelector('#ms-import-new-make');
    if (impMake) impMake.addEventListener('click', function () { onImportNew('make', makeProjectKey); });
    var clearImportMake = shell.querySelector('#ms-clear-import-make');
    if (clearImportMake) clearImportMake.addEventListener('click', function () { onImportNew('make', makeProjectKey, true); });
    var gotoEdit = shell.querySelector('#ms-goto-edit-after-make');
    if (gotoEdit) gotoEdit.addEventListener('click', function () {
      var result = state.job && state.job.resultProject;
      if (!makeProjectKey || projectKey(result) !== makeProjectKey || editBusy() || state.jobPending) return;
      var name = result.workName || result.projectName;
      state.tab = 'edit';
      if (projectKey(state.loadedProject) !== makeProjectKey) {
        setEditProject({ projectName: result.projectName, projectInstance: result.projectInstance, sourceName: name }, '正在编辑成卡工程「' + name + '」。', name + '（改）');
      }
      render();
      window.scrollTo(0, 0);
      document.body.scrollTop = 0;
      runDiagnosis(true);
    });

    /* Tab 2 events */
    var cSel = shell.querySelector('#ms-char-select');
    if (cSel) cSel.addEventListener('change', function () { state.selectedCharId = cSel.value; });
    var cRef = shell.querySelector('#ms-char-refresh');
    if (cRef) cRef.addEventListener('click', function () { loadCharacters(true); });
    var cLoad = shell.querySelector('#ms-char-load');
    if (cLoad && cSel) cLoad.addEventListener('click', function () { onLoadCharacter(cSel.value); });
    var reDiag = shell.querySelector('#ms-rediag');
    if (reDiag) reDiag.addEventListener('click', function () { runDiagnosis(true); });

    shell.querySelectorAll('[data-fix]').forEach(function (b) {
      b.addEventListener('click', function () { onSendChatEdit(b.getAttribute('data-fix')); });
    });

    var chatIn = shell.querySelector('#ms-chat-input');
    if (chatIn) chatIn.addEventListener('input', function () { state.chatInput = chatIn.value; });
    var chatSend = shell.querySelector('#ms-chat-send');
    if (chatSend) chatSend.addEventListener('click', function () { onSendChatEdit(null); });
    var undoBtn = shell.querySelector('#ms-undo-edit');
    if (undoBtn) undoBtn.addEventListener('click', onUndoEdit);
    var nameEdit = shell.querySelector('#ms-import-name-edit');
    if (nameEdit) nameEdit.addEventListener('input', function () { state.importNameEdit = nameEdit.value; });
    var impEdit = shell.querySelector('#ms-import-new-edit');
    if (impEdit) impEdit.addEventListener('click', function () { onImportNew('edit', editProjectKey); });
    var clearImportEdit = shell.querySelector('#ms-clear-import-edit');
    if (clearImportEdit) clearImportEdit.addEventListener('click', function () { onImportNew('edit', editProjectKey, true); });

    var logBox = shell.querySelector('#ms-chat-log');
    if (logBox) logBox.scrollTop = logBox.scrollHeight;
  }

  function enterSimpleMode() {
    try {
      sessionStorage.setItem('ms_force_mobile', '1');
      sessionStorage.removeItem('ms_force_desktop');
    } catch (e) {}
    ensureShell();
    document.body.setAttribute('data-mobile-simple', '1');
    render();
    loadModels();
    loadJob();
    loadCharacters();
  }

  function bindDesktopEntry() {
    var btn = document.getElementById('ms-enter-simple-btn');
    if (btn && !btn.getAttribute('data-ms-bound')) {
      btn.setAttribute('data-ms-bound', '1');
      btn.addEventListener('click', enterSimpleMode);
    }
  }

  function boot() {
    ensureShell();
    bindDesktopEntry();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindDesktopEntry);
    }
    if (isMobileEnv()) {
      document.body.setAttribute('data-mobile-simple', '1');
      render();
      loadModels();
      loadJob();
      loadCharacters();
      /* 手机端首次进入时若工作台刚冷启，2.5 秒后再静默兜底拉一次模型与角色 */
      setTimeout(function () {
        if (!state.models.length) loadModels();
        if (!state.characters.length) loadCharacters();
      }, 2500);
    }
  }

  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
