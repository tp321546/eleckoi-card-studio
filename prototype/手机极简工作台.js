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
      return window.innerWidth <= 820 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
    } catch (e) {
      return window.innerWidth <= 820;
    }
  }

  var state = {
    tab: 'make', /* 'make' | 'edit' */
    models: [],
    selectedModel: null,
    hostOk: false,
    hostError: '',
    /* tab 1: 一键制卡 */
    input: '',
    worldMode: 'auto',
    cardType: 'auto',
    tier: 'standard',
    enableCouncil: true,
    builtinScenePack: '',
    job: null,
    stepsMeta: [],
    jobRunning: false,
    importNameMake: '',
    importingMake: false,
    /* tab 2: 诊断改卡 */
    characters: [],
    canReadback: false,
    canImportNew: false,
    bridgeError: '',
    selectedCharId: '',
    loadedProject: null,
    loadingChar: false,
    diagnosis: null,
    diagnosing: false,
    chatMessages: [],
    chatInput: '',
    chatBusy: false,
    undoAvailable: false,
    importNameEdit: '',
    importingEdit: false,
    toast: '',
  };

  var pollTimer = null;
  var toastTimer = null;

  function showToast(msg, durationMs) {
    state.toast = String(msg || '');
    render();
    if (toastTimer) clearTimeout(toastTimer);
    var ms = typeof durationMs === 'number' ? durationMs : (state.toast.length > 20 || /失败|错误|无效|异常|超过|上限|不符合/.test(state.toast) ? 5500 : 3200);
    toastTimer = setTimeout(function () { state.toast = ''; render(); }, ms);
  }

  function api(url, method, body) {
    var opt = { method: method || 'GET', headers: { 'content-type': 'application/json' }, cache: 'no-store' };
    if (body !== undefined) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: '服务返回异常（HTTP ' + r.status + '）' }; });
    }).catch(function () {
      return { ok: false, error: '连接工作台失败，请确认 ElecKoi 在前台并刷新重试' };
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadModels(showFeedback) {
    return api('/api/mobile/models', 'GET').then(function (d) {
      if (!d || !d.ok) {
        if (showFeedback) showToast((d && d.error) || '刷新模型失败，请稍后重试');
        return;
      }
      state.models = d.models || [];
      state.selectedModel = d.selected || null;
      state.hostOk = !!d.hostOk;
      state.hostError = d.hostError || '';
      render();
      if (showFeedback) {
        var ch = (state.selectedModel && state.selectedModel.channel === 'host') ? 'DSH 宿主' : '兼容直连';
        showToast('已同步 ' + state.models.length + ' 个模型（' + ch + '）');
      }
    });
  }

  function selectModel(provider, model, thinking) {
    var payload = { provider: provider, model: model };
    if (thinking !== undefined) {
      payload.thinking = thinking;
      payload.reasoningEffort = thinking;
    }
    return api('/api/mobile/models/select', 'POST', payload).then(function (d) {
      if (d && d.ok) {
        state.models = d.models || state.models;
        state.selectedModel = d.selected || state.selectedModel;
        render();
      } else {
        showToast((d && d.error) || '切换模型或思考等级失败，请刷新重试');
      }
    });
  }

  function loadJob() {
    return api('/api/mobile/world-job', 'GET').then(function (d) {
      if (!d || !d.ok) return;
      state.job = d.job || null;
      state.stepsMeta = d.stepsMeta || [];
      state.jobRunning = !!d.running || (d.job && d.job.status === 'running');
      if (d.job && d.job.resultProject && !state.importNameMake) {
        state.importNameMake = d.job.resultProject.workName || '';
      }
      render();
      if (state.jobRunning) startPolling();
      else stopPolling();
    }).catch(function () {});
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      api('/api/mobile/world-job', 'GET').then(function (d) {
        if (!d || !d.ok) return;
        state.job = d.job || null;
        state.stepsMeta = d.stepsMeta || state.stepsMeta;
        state.jobRunning = !!d.running || (d.job && d.job.status === 'running');
        if (d.job && d.job.resultProject && !state.importNameMake) {
          state.importNameMake = d.job.resultProject.workName || '';
        }
        render();
        if (!state.jobRunning) stopPolling();
      }).catch(function () {});
    }, 1800);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function loadCharacters() {
    return api('/api/mobile/characters', 'GET').then(function (d) {
      if (!d || !d.ok) return;
      state.characters = d.items || [];
      state.canReadback = !!d.canReadback;
      state.canImportNew = !!d.canImportNew;
      state.bridgeError = d.bridgeError || '';
      if (!state.selectedCharId && state.characters.length) {
        state.selectedCharId = state.characters[0].id;
      }
      render();
    }).catch(function () {});
  }

  function onStartMake() {
    var txt = (state.input || '').trim();
    if (txt.length < 6) { showToast('请先粘贴文章，或写下至少 6 字的想法与思路'); return; }
    state.importNameMake = '';
    api('/api/mobile/world-job/start', 'POST', {
      input: txt,
      worldMode: state.worldMode,
      cardType: state.cardType,
      tier: state.tier,
      enableCouncil: state.enableCouncil,
      builtinScenePack: state.builtinScenePack,
    }).then(function (d) {
      if (!d || !d.ok) { showToast((d && d.error) || '启动制卡失败'); return; }
      state.job = d.job;
      state.jobRunning = true;
      render();
      startPolling();
    });
  }

  function onRetryStep() {
    api('/api/mobile/world-job/retry', 'POST', {}).then(function (d) {
      if (!d || !d.ok) { showToast((d && d.error) || '重试失败'); return; }
      state.job = d.job;
      state.jobRunning = true;
      render();
      startPolling();
    });
  }

  function onResetJob() {
    api('/api/mobile/world-job/reset', 'POST', {}).then(function (d) {
      stopPolling();
      state.job = (d && d.job) || null;
      state.jobRunning = false;
      state.importNameMake = '';
      render();
      showToast('已重置，可以重新开始一键制卡');
    });
  }

  function onImportNew(fromTab) {
    var name = fromTab === 'make' ? state.importNameMake : state.importNameEdit;
    if (fromTab === 'make') state.importingMake = true;
    else state.importingEdit = true;
    render();
    api('/api/mobile/characters/import-new', 'POST', { customName: name }).then(function (d) {
      if (fromTab === 'make') state.importingMake = false;
      else state.importingEdit = false;
      if (!d || !d.ok) {
        showToast((d && d.error) || '导入失败');
        render();
        return;
      }
      showToast('已新建导入角色「' + d.name + '」（原卡未受任何修改）');
      loadCharacters();
      loadJob();
      render();
    });
  }

  function onLoadCharacter() {
    if (state.loadingChar || state.diagnosing) return;
    if (!state.selectedCharId) { showToast('请先选择一张 ElecKoi 角色卡'); return; }
    state.loadingChar = true;
    state.diagnosing = false;
    state.diagnosis = null;
    state.chatMessages = [];
    render();
    api('/api/mobile/characters/load', 'POST', { characterId: state.selectedCharId }).then(function (d) {
      state.loadingChar = false;
      if (!d || !d.ok) {
        state.diagnosing = false;
        showToast((d && d.error) || '读取角色卡失败');
        render();
        return;
      }
      state.loadedProject = d;
      state.importNameEdit = (d.sourceName || '角色卡') + '（改）';
      state.chatMessages = [{
        role: 'ai',
        text: '已把「' + d.sourceName + '」拉入独立安全副本工程（原卡丝毫未动）。正在为你做程序硬体检 + AI 深度诊断…'
      }];
      render();
      return runDiagnosis(true);
    });
  }

  function runDiagnosis(useAI) {
    state.diagnosing = true;
    render();
    return api('/api/mobile/characters/diagnose', 'POST', { useAI: useAI !== false }).then(function (d) {
      state.diagnosing = false;
      if (!d || !d.ok) {
        showToast((d && d.error) || '诊断失败');
        render();
        return;
      }
      state.diagnosis = d.diagnosis;
      if (d.aiError) showToast(d.aiError);
      render();
    });
  }

  function onSendChatEdit(customInstruction) {
    var text = String(customInstruction != null ? customInstruction : state.chatInput || '').trim();
    if (!text) { showToast('请输入你的修改要求'); return; }
    if (customInstruction == null) state.chatInput = '';
    state.chatMessages.push({ role: 'user', text: text });
    state.chatBusy = true;
    render();
    api('/api/mobile/characters/chat-edit', 'POST', { instruction: text }).then(function (d) {
      state.chatBusy = false;
      if (!d || !d.ok) {
        state.chatMessages.push({ role: 'ai', text: '❌ 修改未完成：' + ((d && d.error) || '请重试') });
        render();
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
      render();
    });
  }

  function onUndoEdit() {
    api('/api/mobile/characters/undo', 'POST', {}).then(function (d) {
      if (!d || !d.ok) { showToast((d && d.error) || '无法撤销'); return; }
      state.undoAvailable = false;
      state.chatMessages.push({ role: 'ai', text: '↩ 已撤销上一轮修改，恢复到修改前快照。' });
      showToast('已撤销上一轮修改');
      render();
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
        return '<button type="button" class="' + cls + '" data-think="' + esc(lv.id) + '"' + titleAttr + '>' + esc(lv.label) + '</button>';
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
        '<select id="ms-think-select" class="ms-select ms-think-select">' + thinkSelectOpts + '</select>' +
      '</div>';
    }

    return '<section class="ms-card ms-model-bar">' +
      '<div class="ms-card-title"><span>🤖 ElecKoi 模型与思考</span>' + pill + '</div>' +
      '<div class="ms-model-row">' +
        '<select id="ms-model-select" class="ms-select">' +
          (opts || '<option value="">请先去 ElecKoi 底部「模型」页配置模型</option>') +
        '</select>' +
        '<button type="button" id="ms-model-refresh" class="ms-btn-ghost">刷新</button>' +
      '</div>' +
      thinkControlHtml +
    '</section>';
  }

  function renderMakeTab() {
    var job = state.job;
    var hasActiveJob = !!(job && job.status && job.status !== 'idle');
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
      { id: 'plain', t: '纯剧情' },
    ].map(function (x) {
      return '<button type="button" class="ms-pill' + (state.cardType === x.id ? ' active' : '') + '" data-ct="' + x.id + '">' + x.t + '</button>';
    }).join('');

    var inputCard = '<section class="ms-card">' +
      '<div class="ms-card-title"><span>✨ 一键制卡</span><span class="ms-safe-badge">绝不覆盖已有角色</span></div>' +
      '<textarea id="ms-story-input" class="ms-textarea" placeholder="把文章、设定大纲粘贴到这里，或者随手写几句你的世界观、角色、招式想法与思路…">' + esc(state.input) + '</textarea>' +
      '<div class="ms-opt-label">世界构筑方式</div>' +
      '<div class="ms-pills">' + wmPills + '</div>' +
      '<div class="ms-opt-label">世界内容体量（职业 / 招式 / 功法 / 装备 / 道具 / 特殊规则）</div>' +
      '<div class="ms-pills">' + tierPills + '</div>' +
      '<div class="ms-opt-label">卡型偏好</div>' +
      '<div class="ms-pills">' + ctPills + '</div>' +
      ((state.cardType === 'galgame' || state.cardType === 'auto')
        ? '<div class="ms-opt-label">高自由度内置四季自由场景包（按需地点 0 常驻膨胀 · PC 完整版自动挂载实图）</div>' +
          '<select id="ms-scene-pack-sel" class="ms-select" style="margin-bottom:8px">' +
            '<option value=""' + (!state.builtinScenePack ? ' selected' : '') + '>不自动挂载（仅用故事自带地点）</option>' +
            '<option value="campus_town_seasons"' + (state.builtinScenePack === 'campus_town_seasons' ? ' selected' : '') + '>🌿 完整校园·城镇·四季晴雨雪自由场景包（全部通用地点）</option>' +
            '<option value="campus"' + (state.builtinScenePack === 'campus' ? ' selected' : '') + '>🏫 校园日常与社团运动全套</option>' +
            '<option value="town"' + (state.builtinScenePack === 'town' ? ' selected' : '') + '>🏙️ 城镇商业与约会全套</option>' +
            '<option value="nature_seasons"' + (state.builtinScenePack === 'nature_seasons' ? ' selected' : '') + '>🌸 四季晴雨雪自然风景全套</option>' +
          '</select>'
        : '') +
      '<label class="ms-check-row"><input type="checkbox" id="ms-council-chk"' + (state.enableCouncil ? ' checked' : '') + '><span>开启四角色世界评审会独立交叉质检（推荐）</span></label>' +
      '<button type="button" id="ms-start-make" class="ms-btn-primary"' + (state.jobRunning ? ' disabled' : '') + '>' +
        (state.jobRunning ? '⏳ 正在分步生成世界中…' : '✨ 开始一键制卡') +
      '</button>' +
    '</section>';

    if (!hasActiveJob) return inputCard;

    var doneCount = (job.completedSteps || []).length;
    var pct = Math.round((doneCount / stepsMeta.length) * 100);
    var stepHtml = stepsMeta.map(function (meta) {
      var st = (job.steps && job.steps[meta.id]) || { status: 'pending' };
      var icon = st.status === 'done' ? '✅' : (st.status === 'running' ? '⏳' : (st.status === 'error' ? '❌' : '⚪'));
      return '<div class="ms-step ' + esc(st.status) + '">' +
        '<div class="ms-step-icon">' + icon + '</div>' +
        '<div class="ms-step-body">' +
          '<div class="ms-step-title">' + meta.序号 + '. ' + esc(meta.标题) + '</div>' +
          '<div class="ms-step-desc">' + esc(meta.说明) + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    var errHtml = '';
    if (job.status === 'error' && job.error) {
      errHtml = '<div class="ms-error-box">' +
        '<div><strong>❌ 卡在第 ' + esc(job.error.序号 || '?') + ' 步（' + esc(job.error.标题 || job.error.stepId) + '）· ' + esc(job.error.category || '执行出错') + '</strong></div>' +
        '<div style="margin-top:4px">' + esc(job.error.message || '') + '</div>' +
        (job.error.hint ? '<div style="margin-top:4px;color:#7f1d1d">💡 建议：' + esc(job.error.hint) + '</div>' : '') +
        '<div class="ms-btn-row">' +
          '<button type="button" id="ms-retry-step" class="ms-btn-secondary">🔄 重试当前步骤</button>' +
          '<button type="button" id="ms-reset-job" class="ms-btn-danger">🗑️ 全部重来</button>' +
        '</div>' +
      '</div>';
    }

    var notesHtml = '';
    if (job.councilNotes && job.councilNotes.length) {
      notesHtml = '<details class="ms-council-box" open><summary style="font-weight:700;cursor:pointer">🗣️ 多 AI 角色协作纪要（' + job.councilNotes.length + ' 条）</summary>' +
        job.councilNotes.map(function (n) {
          return '<div class="ms-council-item"><strong>' + esc(n.标题) + '：</strong>' + esc(n.摘要) + '</div>';
        }).join('') +
      '</details>';
    }

    var doneHtml = '';
    if (job.status === 'done' && job.resultProject) {
      var rp = job.resultProject;
      var st = rp.stats || {};
      doneHtml = '<section class="ms-card" style="border-color:#c7d2fe;background:#fafbff">' +
        '<div class="ms-card-title"><span>🎉 成卡已就绪：' + esc(rp.workName) + '</span><span class="ms-status-pill ok">' + (rp.mode === 'create_new_world' ? '全新世界' : '世界扩展') + '</span></div>' +
        '<div class="ms-stats">' +
          '<span class="ms-stat">职业 ' + (st.职业 || 0) + '</span>' +
          '<span class="ms-stat">招式 ' + (st.招式 || 0) + '（特殊规则 ' + (st.特殊规则招式 || 0) + '）</span>' +
          '<span class="ms-stat">功法 ' + (st.功法 || 0) + '</span>' +
          '<span class="ms-stat">装备 ' + (st.装备 || 0) + '</span>' +
          '<span class="ms-stat">道具 ' + (st.道具 || 0) + '</span>' +
          '<span class="ms-stat">人物 ' + (st.人物 || 0) + '</span>' +
        '</div>' +
        (rp.tokenAudit && rp.tokenAudit.摘要胶囊
          ? '<div style="margin:4px 0 8px;padding:7px 10px;border-radius:9px;background:#f1f5f9;color:#334155;font-size:12px;line-height:1.45">' +
              '<div>' + esc(rp.tokenAudit.摘要胶囊) + '</div>' +
              (Array.isArray(rp.tokenAudit.提醒) && rp.tokenAudit.提醒.length
                ? '<div style="margin-top:4px;color:#64748b">' + rp.tokenAudit.提醒.map(function (t) { return '· ' + esc(t); }).join('<br>') + '</div>'
                : '') +
            '</div>'
          : '') +
        '<div class="ms-opt-label">导入到手机 ElecKoi 的新角色名（新建，不覆盖原卡）</div>' +
        '<input id="ms-import-name-make" class="ms-input" value="' + esc(state.importNameMake || rp.workName) + '">' +
        '<button type="button" id="ms-import-new-make" class="ms-btn-primary"' + (state.importingMake ? ' disabled' : '') + '>' +
          (state.importingMake ? '⏳ 正在导入 ElecKoi…' : '📥 一键导入到 ElecKoi 角色') +
        '</button>' +
        (job.importedCharacter ? '<div style="margin-top:8px;font-size:12px;color:#3b52d9;font-weight:600">✅ 已成功导入为新角色：「' + esc(job.importedCharacter.name) + '」</div>' : '') +
        '<div class="ms-btn-row">' +
          '<button type="button" id="ms-goto-edit-after-make" class="ms-btn-secondary">💬 用 AI 继续微调</button>' +
          '<button type="button" id="ms-reset-job-done" class="ms-btn-secondary">✨ 再做一张新卡</button>' +
        '</div>' +
      '</section>';
    }

    var progressCard = '<section class="ms-card">' +
      '<div class="ms-card-title"><span>📊 制卡进度（' + doneCount + ' / ' + stepsMeta.length + ' 步）</span><span>' + pct + '%</span></div>' +
      '<div class="ms-progress-track"><div class="ms-progress-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="ms-steps">' + stepHtml + '</div>' +
      errHtml +
      notesHtml +
      (job.status === 'running' ? '<div style="margin-top:8px;text-align:right"><button type="button" id="ms-reset-job-run" class="ms-btn-ghost">停止并重来</button></div>' : '') +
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
            (item.fixPrompt ? '<button type="button" class="ms-fix-btn" data-fix="' + esc(item.fixPrompt) + '">✨ 让 AI 修</button>' : '') +
          '</div>' +
          '<div class="ms-diag-item-detail">' + esc(item.detail) + '</div>' +
        '</div>';
      }).join('');
  }

  function renderEditTab() {
    var charOpts = state.characters.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (state.selectedCharId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');

    var pickerCard = '<section class="ms-card">' +
      '<div class="ms-card-title"><span>📚 读取 ElecKoi 现有角色卡</span><span class="ms-safe-badge">绝不覆盖原卡</span></div>' +
      '<div class="ms-model-row">' +
        '<select id="ms-char-select" class="ms-select">' +
          (charOpts || '<option value="">' + esc(state.bridgeError || '暂无已导入角色卡') + '</option>') +
        '</select>' +
        '<button type="button" id="ms-char-refresh" class="ms-btn-ghost">刷新</button>' +
      '</div>' +
      '<button type="button" id="ms-char-load" class="ms-btn-primary"' + (!state.characters.length || state.loadingChar || state.diagnosing ? ' disabled' : '') + '>' +
        (state.loadingChar ? '⏳ 正在从 ElecKoi 读取角色卡（大卡约需数秒）…' : (state.diagnosing ? '⏳ 正在做硬体检与 AI 诊断…' : '🩺 读取此卡并生成 AI 诊断方框')) +
      '</button>' +
    '</section>';

    var diagHtml = '';
    if (state.diagnosis) {
      var dg = state.diagnosis;
      diagHtml = '<section class="ms-diag-box">' +
        '<div class="ms-card-title"><span>🩺 AI 辅助诊断方框 · ' + esc(dg.worldType || '角色卡') + '</span>' +
          '<button type="button" id="ms-rediag" class="ms-btn-ghost"' + (state.diagnosing ? ' disabled' : '') + '>重新诊断</button>' +
        '</div>' +
        '<div class="ms-diag-summary">' + esc(dg.summary || '') + '</div>' +
        renderDiagGroup('🔴 必须修复', dg.critical, 'critical') +
        renderDiagGroup('🟡 建议优化', dg.warnings, 'warn') +
        renderDiagGroup('💡 世界与招式扩展建议', dg.enhancements, 'enhance') +
      '</section>';
    }

    var chatHtml = '';
    if (state.loadedProject || state.diagnosis || state.chatMessages.length) {
      var logHtml = state.chatMessages.map(function (m) {
        return '<div class="ms-msg ' + (m.role === 'user' ? 'user' : 'ai') + '">' + esc(m.text) + '</div>';
      }).join('');
      chatHtml = '<section class="ms-card">' +
        '<div class="ms-card-title"><span>💬 全程 AI 对话改卡</span>' +
          (state.undoAvailable ? '<button type="button" id="ms-undo-edit" class="ms-btn-ghost">↩ 撤销上一轮</button>' : '') +
        '</div>' +
        '<div class="ms-chat-log" id="ms-chat-log">' + logHtml + '</div>' +
        '<textarea id="ms-chat-input" class="ms-textarea" style="min-height:84px" placeholder="直接说你想怎么改：例如「把开场白改得更有代入感」「新增 4 个特殊规则招式和 3 件装备」「加一位傲娇剑修队友」…">' + esc(state.chatInput) + '</textarea>' +
        '<button type="button" id="ms-chat-send" class="ms-btn-primary"' + (state.chatBusy ? ' disabled' : '') + '>' +
          (state.chatBusy ? '⏳ AI 正在修改卡片…' : '✨ 发送给 AI 修改') +
        '</button>' +
      '</section>' +
      '<section class="ms-card" style="border-color:#c7d2fe;background:#fafbff">' +
        '<div class="ms-card-title"><span>📥 安全保存回 ElecKoi</span><span class="ms-safe-badge">另存为新角色 · 不覆盖原卡</span></div>' +
        '<input id="ms-import-name-edit" class="ms-input" value="' + esc(state.importNameEdit) + '" placeholder="输入新角色名称">' +
        '<button type="button" id="ms-import-new-edit" class="ms-btn-primary"' + (state.importingEdit ? ' disabled' : '') + '>' +
          (state.importingEdit ? '⏳ 正在另存为新角色…' : '📥 另存为新角色导入 ElecKoi（不覆盖原卡）') +
        '</button>' +
      '</section>';
    }

    return pickerCard + diagHtml + chatHtml;
  }

  function ensureShell() {
    var shell = document.getElementById('mobile-simple-shell');
    if (!shell) {
      shell = document.createElement('div');
      shell.id = 'mobile-simple-shell';
      document.body.appendChild(shell);
    }
    var reenter = document.getElementById('ms-reenter-btn');
    if (!reenter) {
      reenter = document.createElement('button');
      reenter.id = 'ms-reenter-btn';
      reenter.type = 'button';
      reenter.textContent = '📱 回到手机极简版';
      reenter.addEventListener('click', function () {
        try {
          sessionStorage.removeItem('ms_force_desktop');
          sessionStorage.setItem('ms_force_mobile', '1');
        } catch (e) {}
        document.body.setAttribute('data-mobile-simple', '1');
        render();
      });
      document.body.appendChild(reenter);
    }
    return shell;
  }

  function render() {
    if (document.body.getAttribute('data-mobile-simple') !== '1') return;
    var shell = ensureShell();
    var verEl = document.getElementById('brand-ver');
    var verText = (verEl && verEl.textContent) ? verEl.textContent.trim() : '';

    shell.innerHTML =
      '<header class="ms-header">' +
        '<div class="ms-header-top">' +
          '<div class="ms-brand"><span class="ms-logo">卡</span><span>写卡工作台</span>' + (verText ? '<span class="ms-ver">' + esc(verText) + '</span>' : '') + '</div>' +
          '<button type="button" id="ms-to-desktop" class="ms-btn-ghost">完整工作台</button>' +
        '</div>' +
        '<nav class="ms-tabs" role="tablist">' +
          '<button type="button" class="ms-tab' + (state.tab === 'make' ? ' active' : '') + '" data-tab="make">✨ 一键制卡</button>' +
          '<button type="button" class="ms-tab' + (state.tab === 'edit' ? ' active' : '') + '" data-tab="edit">🩺 诊断改卡</button>' +
        '</nav>' +
      '</header>' +
      '<main class="ms-main">' +
        renderModelBar() +
        (state.tab === 'make' ? renderMakeTab() : renderEditTab()) +
      '</main>' +
      (state.toast ? '<div class="ms-toast">' + esc(state.toast) + '</div>' : '');

    bindEvents(shell);
  }

  function bindEvents(shell) {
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
        state.tab = btn.getAttribute('data-tab') || 'make';
        render();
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
    var chk = shell.querySelector('#ms-council-chk');
    if (chk) chk.addEventListener('change', function () { state.enableCouncil = !!chk.checked; });
    var spSel = shell.querySelector('#ms-scene-pack-sel');
    if (spSel) spSel.addEventListener('change', function () { state.builtinScenePack = spSel.value || ''; });

    var startBtn = shell.querySelector('#ms-start-make');
    if (startBtn) startBtn.addEventListener('click', onStartMake);
    var retryBtn = shell.querySelector('#ms-retry-step');
    if (retryBtn) retryBtn.addEventListener('click', onRetryStep);
    ['#ms-reset-job', '#ms-reset-job-done', '#ms-reset-job-run'].forEach(function (id) {
      var el = shell.querySelector(id);
      if (el) el.addEventListener('click', onResetJob);
    });
    var nameMake = shell.querySelector('#ms-import-name-make');
    if (nameMake) nameMake.addEventListener('input', function () { state.importNameMake = nameMake.value; });
    var impMake = shell.querySelector('#ms-import-new-make');
    if (impMake) impMake.addEventListener('click', function () { onImportNew('make'); });
    var gotoEdit = shell.querySelector('#ms-goto-edit-after-make');
    if (gotoEdit) gotoEdit.addEventListener('click', function () {
      state.tab = 'edit';
      state.loadedProject = { sourceName: state.importNameMake || '新建世界卡' };
      state.importNameEdit = (state.importNameMake || '新建世界卡') + '（改）';
      state.chatMessages = [{ role: 'ai', text: '已载入刚做好的世界卡，直接告诉我你想增加什么招式、装备、队友或修改哪里。' }];
      render();
      runDiagnosis(true);
    });

    /* Tab 2 events */
    var cSel = shell.querySelector('#ms-char-select');
    if (cSel) cSel.addEventListener('change', function () { state.selectedCharId = cSel.value; });
    var cRef = shell.querySelector('#ms-char-refresh');
    if (cRef) cRef.addEventListener('click', function () { loadCharacters(); showToast('已刷新手机角色列表'); });
    var cLoad = shell.querySelector('#ms-char-load');
    if (cLoad) cLoad.addEventListener('click', onLoadCharacter);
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
    if (impEdit) impEdit.addEventListener('click', function () { onImportNew('edit'); });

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
