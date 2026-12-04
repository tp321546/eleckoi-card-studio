/* 场景音频作者面板 · 官方 K3 回执源码落盘
 * 来源：_tmp/G17场景图包与作者入口-20261128/K3作者场景音频面板回执.json
 *       （k3-scene-audio-editor.js / source 原样）
 * 入口：window.编辑场景音频配置(config, onSave, options)
 * 接入：prototype/自动背景面板.js 的「场景与天气」面板按钮；保存仍走 STORE.saveCard。
 * 本文件只新增，不改现有自动背景配置与玩家页。
 */
(function () {
  'use strict';

  var TARGETS = ['地点', '天气', '节点', 'CG'];
  var ACTIONS = ['保持', '停止', '切换'];
  var TRACKS = ['ambient', 'bgm'];
  var activeDialog = null;
  var dialogSequence = 0;

  function toText(value) {
    return value == null ? '' : String(value);
  }

  function element(tagName, className, textContent) {
    var node = document.createElement(tagName);
    if (className) node.className = className;
    if (textContent != null) node.textContent = textContent;
    return node;
  }

  function actionButton(label, className, onClick) {
    var button = element('button', className || 'k3-audio-button', label);
    button.type = 'button';
    if (onClick) button.addEventListener('click', onClick);
    return button;
  }

  function normalizeEntries(list) {
    if (!Array.isArray(list)) return [];
    var result = [];
    var seen = Object.create(null);

    list.forEach(function (item) {
      var value;
      var label;
      if (item && typeof item === 'object') {
        if (item.value != null) value = item.value;
        else if (item.值 != null) value = item.值;
        else if (item.素材 != null) value = item.素材;
        else if (item.id != null) value = item.id;
        else if (item.代号 != null) value = item.代号;
        label = item.label != null ? item.label :
          (item.标签 != null ? item.标签 : item.名称);
      } else {
        value = item;
      }

      value = toText(value).trim();
      if (!value || seen[value]) return;
      seen[value] = true;
      label = toText(label == null ? value : label);
      result.push({
        value: value,
        label: label === value ? value : label + ' — ' + value
      });
    });
    return result;
  }

  function normalizeConfig(config) {
    if (config == null) config = {};
    if (typeof config !== 'object' || Array.isArray(config)) {
      throw new TypeError('config 必须是作品场景音频配置对象。');
    }

    var sourceRules = Array.isArray(config.规则) ? config.规则 : [];
    return {
      启用: config.启用 !== false,
      规则: sourceRules.map(function (sourceRule) {
        var rule = sourceRule && typeof sourceRule === 'object' ? sourceRule : {};
        var sourceMain = rule.主曲 && typeof rule.主曲 === 'object' ? rule.主曲 : {};
        var action = ACTIONS.indexOf(sourceMain.动作) >= 0 ? sourceMain.动作 : '保持';
        var sourceLayers = Array.isArray(rule.音层) ? rule.音层 : [];

        return {
          目标: TARGETS.indexOf(rule.目标) >= 0 ? rule.目标 : '地点',
          值: toText(rule.值),
          主曲: {
            动作: action,
            素材: toText(sourceMain.素材)
          },
          音层: sourceLayers.map(function (sourceLayer) {
            var layer = sourceLayer && typeof sourceLayer === 'object' ? sourceLayer : {};
            return {
              轨道: TRACKS.indexOf(layer.轨道) >= 0 ? layer.轨道 : 'ambient',
              素材: toText(layer.素材),
              音量: layer.音量 == null ? 80 : layer.音量,
              循环: typeof layer.循环 === 'boolean' ? layer.循环 : true
            };
          })
        };
      })
    };
  }

  function fixedSelect(items, current) {
    var select = element('select', 'k3-audio-control');
    items.forEach(function (item) {
      var option = element('option', '', item.label);
      option.value = item.value;
      select.appendChild(option);
    });
    select.value = current;
    return select;
  }

  function presetSelect(entries, current, placeholder) {
    var select = element('select', 'k3-audio-control');
    var emptyOption = element('option', '', placeholder || '请选择');
    var seen = Object.create(null);
    current = toText(current);
    emptyOption.value = '';
    select.required = true;
    select.appendChild(emptyOption);

    entries.forEach(function (entry) {
      if (seen[entry.value]) return;
      seen[entry.value] = true;
      var option = element('option', '', entry.label);
      option.value = entry.value;
      select.appendChild(option);
    });

    if (current && !seen[current]) {
      var customOption = element('option', '', '当前自定义：' + current);
      customOption.value = current;
      select.appendChild(customOption);
    }
    select.value = current;
    return select;
  }

  function field(labelText, control, hint) {
    var label = element('label', 'k3-audio-field');
    label.appendChild(element('span', 'k3-audio-label', labelText));
    label.appendChild(control);
    if (hint) label.appendChild(element('small', 'k3-audio-hint', hint));
    return label;
  }

  function buildOutput(draft) {
    var seenRules = Object.create(null);

    draft.规则.forEach(function (rule, ruleIndex) {
      var number = ruleIndex + 1;
      var value = toText(rule.值).trim();
      if (TARGETS.indexOf(rule.目标) < 0) {
        throw new Error('第 ' + number + ' 条规则的目标无效。');
      }
      if (!value) {
        throw new Error('第 ' + number + ' 条规则尚未填写目标值。');
      }

      var key = JSON.stringify([rule.目标, value]);
      if (seenRules[key]) {
        throw new Error('存在重复规则：' + rule.目标 + '“' + value + '”。同一目标和值只能配置一次。');
      }
      seenRules[key] = true;

      if (ACTIONS.indexOf(rule.主曲.动作) < 0) {
        throw new Error('第 ' + number + ' 条规则的主曲处理动作无效。');
      }
      if (rule.主曲.动作 === '切换' && !toText(rule.主曲.素材).trim()) {
        throw new Error('第 ' + number + ' 条规则选择“切换”后，必须选择主曲素材。');
      }

      rule.音层.forEach(function (layer, layerIndex) {
        var layerNumber = layerIndex + 1;
        var volume = Number(layer.音量);
        if (TRACKS.indexOf(layer.轨道) < 0) {
          throw new Error('第 ' + number + ' 条规则的第 ' + layerNumber + ' 个音层轨道无效。');
        }
        if (!toText(layer.素材).trim()) {
          throw new Error('第 ' + number + ' 条规则的第 ' + layerNumber + ' 个音层尚未选择素材。');
        }
        if (layer.音量 === '' || layer.音量 == null || !isFinite(volume) || volume < 0 || volume > 100) {
          throw new Error('第 ' + number + ' 条规则的第 ' + layerNumber + ' 个音层音量必须为 0 到 100。');
        }
      });
    });

    return {
      启用: Boolean(draft.启用),
      规则: draft.规则.map(function (rule) {
        var main = { 动作: rule.主曲.动作 };
        if (rule.主曲.动作 === '切换') {
          main.素材 = toText(rule.主曲.素材).trim();
        }
        return {
          目标: rule.目标,
          值: toText(rule.值).trim(),
          主曲: main,
          音层: rule.音层.map(function (layer) {
            return {
              轨道: layer.轨道,
              素材: toText(layer.素材).trim(),
              音量: Number(layer.音量),
              循环: Boolean(layer.循环)
            };
          })
        };
      })
    };
  }

  function buildDialog(draft, presets, onSave) {
    var dialog = element('dialog', 'k3-audio-dialog');
    var titleId = 'k3-audio-title-' + (++dialogSequence);
    var saving = false;
    dialog.setAttribute('aria-labelledby', titleId);

    var style = element('style');
    style.textContent = [
      '.k3-audio-dialog{width:min(980px,calc(100vw - 24px));max-width:980px;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);padding:0;border:0;border-radius:14px;background:#f7f8fc;color:#202434;box-shadow:0 22px 70px rgba(15,23,42,.35);overflow:hidden}',
      '.k3-audio-dialog[open]{display:flex;flex-direction:column}',
      '.k3-audio-dialog::backdrop{background:rgba(15,23,42,.58)}',
      '.k3-audio-dialog *{box-sizing:border-box}',
      '.k3-audio-header{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid #dde1ec;background:#fff}',
      '.k3-audio-header h2{flex:1;margin:0;font-size:20px;line-height:1.35}',
      '.k3-audio-body{min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:16px 20px 22px}',
      '.k3-audio-footer{display:flex;justify-content:flex-end;gap:10px;padding:12px 20px;border-top:1px solid #dde1ec;background:#fff}',
      '.k3-audio-intro{margin:0 0 14px;color:#596176;font-size:14px;line-height:1.6}',
      '.k3-audio-editor{min-width:0;margin:0;padding:0;border:0}',
      '.k3-audio-enable{display:flex;align-items:center;gap:9px;margin-bottom:14px;font-weight:700}',
      '.k3-audio-enable input,.k3-audio-loop input{width:20px;height:20px;margin:0}',
      '.k3-audio-rule{margin:0 0 14px;padding:14px;border:1px solid #d8ddea;border-radius:12px;background:#fff}',
      '.k3-audio-rule-head,.k3-audio-layer-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}',
      '.k3-audio-rule-head h3,.k3-audio-layer-head h4{flex:1;margin:0;font-size:16px}',
      '.k3-audio-layer-head h4{font-size:14px}',
      '.k3-audio-grid{display:grid;grid-template-columns:minmax(130px,.65fr) minmax(220px,1.35fr);gap:12px}',
      '.k3-audio-layer-grid{display:grid;grid-template-columns:minmax(130px,.7fr) minmax(190px,1.3fr) minmax(110px,.55fr) auto;gap:12px;align-items:start}',
      '.k3-audio-field{display:flex;min-width:0;flex-direction:column;gap:6px;font-size:13px}',
      '.k3-audio-label{font-weight:650;color:#3c4355}',
      '.k3-audio-control{width:100%;min-width:0;min-height:40px;padding:8px 10px;border:1px solid #bfc6d6;border-radius:8px;background:#fff;color:#202434;font:inherit}',
      '.k3-audio-control:focus{outline:3px solid rgba(79,70,229,.2);border-color:#4f46e5}',
      '.k3-audio-main{margin:14px 0 0;padding:12px;border:1px solid #e0e3ed;border-radius:10px;background:#f8f9fd}',
      '.k3-audio-main legend{padding:0 5px;font-weight:750}',
      '.k3-audio-note{margin:9px 0 0;color:#626b80;font-size:12px;line-height:1.55}',
      '.k3-audio-subhead{display:flex;align-items:center;gap:10px;margin:16px 0 10px}',
      '.k3-audio-subhead h4{flex:1;margin:0;font-size:15px}',
      '.k3-audio-layer{margin-bottom:10px;padding:12px;border:1px solid #dfe3ed;border-radius:10px;background:#fafbfe}',
      '.k3-audio-loop{display:flex;align-items:center;gap:7px;min-height:40px;margin-top:25px;white-space:nowrap;font-size:13px;font-weight:650}',
      '.k3-audio-button{min-height:38px;padding:8px 13px;border:1px solid #bdc5d5;border-radius:8px;background:#fff;color:#27304a;font:inherit;font-weight:650;cursor:pointer}',
      '.k3-audio-button:hover{background:#f0f2f8}',
      '.k3-audio-button:disabled{cursor:wait;opacity:.6}',
      '.k3-audio-primary{border-color:#4f46e5;background:#4f46e5;color:#fff}',
      '.k3-audio-primary:hover{background:#4338ca}',
      '.k3-audio-danger{border-color:#e3b5b5;color:#a32323}',
      '.k3-audio-small{min-height:32px;padding:5px 9px;font-size:12px}',
      '.k3-audio-layer-actions{display:flex;flex-wrap:wrap;gap:8px}',
      '.k3-audio-empty{padding:18px;border:1px dashed #c3c9d8;border-radius:10px;color:#687187;text-align:center}',
      '.k3-audio-error{margin:14px 0 0;padding:12px;border-radius:8px;background:#fff0f0;color:#9c2020;white-space:pre-wrap;line-height:1.5}',
      '@media(max-width:640px){.k3-audio-dialog{width:calc(100vw - 12px);max-height:calc(100vh - 12px);max-height:calc(100dvh - 12px);border-radius:10px}.k3-audio-header{padding:13px 14px}.k3-audio-header h2{font-size:18px}.k3-audio-body{padding:12px 12px 18px}.k3-audio-footer{padding:10px 12px}.k3-audio-footer .k3-audio-button{flex:1;min-height:44px}.k3-audio-grid,.k3-audio-layer-grid{grid-template-columns:1fr}.k3-audio-rule{padding:11px}.k3-audio-loop{margin-top:0}.k3-audio-control{min-height:44px}.k3-audio-rule-head,.k3-audio-layer-head{align-items:flex-start}}'
    ].join('');

    var header = element('header', 'k3-audio-header');
    var title = element('h2', '', '场景音频规则');
    title.id = titleId;
    var closeButton = actionButton('关闭', 'k3-audio-button k3-audio-small', function () {
      if (!saving) dialog.close('cancel');
    });
    closeButton.setAttribute('aria-label', '取消并关闭场景音频规则编辑');
    header.appendChild(title);
    header.appendChild(closeButton);

    var body = element('div', 'k3-audio-body');
    body.appendChild(element('p', 'k3-audio-intro', '规则按“目标 + 值”匹配场景。主曲可保持、停止或切换；每条规则可添加多个环境音层和音乐音层。取消或按 Esc 不会写回原配置。'));

    var editor = element('fieldset', 'k3-audio-editor');
    var enableLabel = element('label', 'k3-audio-enable');
    var enableInput = element('input');
    enableInput.type = 'checkbox';
    enableInput.checked = draft.启用;
    enableInput.addEventListener('change', function () {
      draft.启用 = enableInput.checked;
    });
    enableLabel.appendChild(enableInput);
    enableLabel.appendChild(element('span', '', '启用作品场景音频'));
    editor.appendChild(enableLabel);

    var rulesHost = element('div', 'k3-audio-rules');
    editor.appendChild(rulesHost);

    function addLayer(rule, track) {
      rule.音层.push({
        轨道: track,
        素材: '',
        音量: track === 'ambient' ? 60 : 80,
        循环: true
      });
      renderRules();
    }

    function renderLayer(rule, layer, ruleIndex, layerIndex) {
      var card = element('section', 'k3-audio-layer');
      var head = element('div', 'k3-audio-layer-head');
      head.appendChild(element('h4', '', '音层 ' + (layerIndex + 1) + ' · ' + (layer.轨道 === 'ambient' ? '环境' : '音乐')));
      head.appendChild(actionButton('删除音层', 'k3-audio-button k3-audio-small k3-audio-danger', function () {
        rule.音层.splice(layerIndex, 1);
        renderRules();
      }));
      card.appendChild(head);

      var trackSelect = fixedSelect([
        { value: 'ambient', label: 'ambient（环境）' },
        { value: 'bgm', label: 'bgm（音乐）' }
      ], layer.轨道);
      trackSelect.addEventListener('change', function () {
        layer.轨道 = trackSelect.value;
        layer.素材 = '';
        renderRules();
      });

      var assetSelect = presetSelect(presets[layer.轨道], layer.素材, '请选择 ' + layer.轨道 + ' 素材');
      assetSelect.addEventListener('change', function () {
        layer.素材 = assetSelect.value;
      });

      var volumeInput = element('input', 'k3-audio-control');
      volumeInput.type = 'number';
      volumeInput.min = '0';
      volumeInput.max = '100';
      volumeInput.step = '1';
      volumeInput.required = true;
      volumeInput.value = toText(layer.音量);
      volumeInput.addEventListener('input', function () {
        layer.音量 = volumeInput.value === '' ? '' : Number(volumeInput.value);
      });

      var loopLabel = element('label', 'k3-audio-loop');
      var loopInput = element('input');
      loopInput.type = 'checkbox';
      loopInput.checked = layer.循环;
      loopInput.addEventListener('change', function () {
        layer.循环 = loopInput.checked;
      });
      loopLabel.appendChild(loopInput);
      loopLabel.appendChild(element('span', '', '循环播放'));

      var grid = element('div', 'k3-audio-layer-grid');
      grid.appendChild(field('轨道', trackSelect));
      grid.appendChild(field('素材', assetSelect, '使用对应轨道预设；已有自定义素材会保留。'));
      grid.appendChild(field('音量（0–100）', volumeInput));
      grid.appendChild(loopLabel);
      card.appendChild(grid);
      return card;
    }

    function renderRule(rule, ruleIndex) {
      var card = element('section', 'k3-audio-rule');
      var head = element('div', 'k3-audio-rule-head');
      head.appendChild(element('h3', '', '规则 ' + (ruleIndex + 1)));
      head.appendChild(actionButton('删除规则', 'k3-audio-button k3-audio-small k3-audio-danger', function () {
        draft.规则.splice(ruleIndex, 1);
        renderRules();
      }));
      card.appendChild(head);

      var targetSelect = fixedSelect(TARGETS.map(function (target) {
        return { value: target, label: target };
      }), rule.目标);
      targetSelect.required = true;
      targetSelect.addEventListener('change', function () {
        rule.目标 = targetSelect.value;
        rule.值 = '';
        renderRules();
      });

      var valueSelect = presetSelect(presets[rule.目标], rule.值, '请选择' + rule.目标 + '值');
      valueSelect.addEventListener('change', function () {
        rule.值 = valueSelect.value;
      });

      var targetGrid = element('div', 'k3-audio-grid');
      targetGrid.appendChild(field('匹配目标', targetSelect));
      targetGrid.appendChild(field('目标值', valueSelect, '同一目标与目标值不可重复；已有自定义值会保留。'));
      card.appendChild(targetGrid);

      var mainSet = element('fieldset', 'k3-audio-main');
      mainSet.appendChild(element('legend', '', '主曲处理'));
      var actionSelect = fixedSelect([
        { value: '保持', label: '保持 — 不改变当前主曲' },
        { value: '停止', label: '停止 — 停止当前主曲' },
        { value: '切换', label: '切换 — 播放指定主曲素材' }
      ], rule.主曲.动作);
      actionSelect.addEventListener('change', function () {
        rule.主曲.动作 = actionSelect.value;
        renderRules();
      });

      var mainGrid = element('div', 'k3-audio-grid');
      mainGrid.appendChild(field('处理动作', actionSelect));
      if (rule.主曲.动作 === '切换') {
        var mainAsset = presetSelect(presets.bgm, rule.主曲.素材, '请选择主曲 bgm 素材');
        mainAsset.addEventListener('change', function () {
          rule.主曲.素材 = mainAsset.value;
        });
        mainGrid.appendChild(field('切换素材', mainAsset, '从 options.bgm 预设中选择；已有自定义素材会保留。'));
      }
      mainSet.appendChild(mainGrid);
      mainSet.appendChild(element('p', 'k3-audio-note', rule.主曲.动作 === '保持' ? '保持：命中规则后不改变当前主曲。' : rule.主曲.动作 === '停止' ? '停止：命中规则后停止当前主曲，不需要素材。' : '切换：保存时输出主曲.素材；保持和停止不会输出素材字段。'));
      card.appendChild(mainSet);

      var layerHead = element('div', 'k3-audio-subhead');
      layerHead.appendChild(element('h4', '', '叠加音层（可添加多个）'));
      card.appendChild(layerHead);

      if (!rule.音层.length) {
        card.appendChild(element('div', 'k3-audio-empty', '当前没有音层，可添加环境音层或音乐音层。'));
      } else {
        rule.音层.forEach(function (layer, layerIndex) {
          card.appendChild(renderLayer(rule, layer, ruleIndex, layerIndex));
        });
      }

      var layerActions = element('div', 'k3-audio-layer-actions');
      layerActions.appendChild(actionButton('＋ 环境音层', 'k3-audio-button', function () {
        addLayer(rule, 'ambient');
      }));
      layerActions.appendChild(actionButton('＋ 音乐音层', 'k3-audio-button', function () {
        addLayer(rule, 'bgm');
      }));
      card.appendChild(layerActions);
      return card;
    }

    function renderRules() {
      rulesHost.textContent = '';
      if (!draft.规则.length) {
        rulesHost.appendChild(element('div', 'k3-audio-empty', '尚未配置规则。可只保存“启用”状态，或添加第一条规则。'));
      }
      draft.规则.forEach(function (rule, index) {
        rulesHost.appendChild(renderRule(rule, index));
      });
    }

    editor.appendChild(actionButton('＋ 添加场景音频规则', 'k3-audio-button', function () {
      draft.规则.push({
        目标: '地点',
        值: '',
        主曲: { 动作: '保持', 素材: '' },
        音层: []
      });
      renderRules();
    }));
    body.appendChild(editor);

    var errorBox = element('div', 'k3-audio-error');
    errorBox.hidden = true;
    errorBox.tabIndex = -1;
    errorBox.setAttribute('role', 'alert');
    errorBox.setAttribute('aria-live', 'assertive');
    body.appendChild(errorBox);

    var footer = element('footer', 'k3-audio-footer');
    var cancelButton = actionButton('取消', 'k3-audio-button', function () {
      if (!saving) dialog.close('cancel');
    });
    var saveButton = actionButton('保存音频规则', 'k3-audio-button k3-audio-primary');
    footer.appendChild(cancelButton);
    footer.appendChild(saveButton);

    function showError(message) {
      errorBox.textContent = message;
      errorBox.hidden = false;
      errorBox.focus();
    }

    saveButton.addEventListener('click', async function () {
      if (saving) return;
      errorBox.hidden = true;
      errorBox.textContent = '';

      var invalidControl = dialog.querySelector('input:invalid,select:invalid,textarea:invalid');
      if (invalidControl) {
        invalidControl.reportValidity();
        return;
      }

      var output;
      try {
        output = buildOutput(draft);
      } catch (error) {
        showError(error && error.message ? error.message : String(error));
        return;
      }

      saving = true;
      editor.disabled = true;
      saveButton.disabled = true;
      cancelButton.disabled = true;
      closeButton.disabled = true;
      saveButton.textContent = '保存中…';

      try {
        await Promise.resolve(onSave(output));
        if (dialog.open) dialog.close('saved');
      } catch (error) {
        showError('保存失败：' + (error && error.message ? error.message : String(error)) + '。草稿仍保留，可修正后重试或取消。');
      } finally {
        saving = false;
        editor.disabled = false;
        saveButton.disabled = false;
        cancelButton.disabled = false;
        closeButton.disabled = false;
        saveButton.textContent = '保存音频规则';
      }
    });

    dialog.addEventListener('cancel', function (event) {
      if (saving) event.preventDefault();
    });
    dialog.addEventListener('close', function () {
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    });

    dialog.appendChild(style);
    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    renderRules();
    return dialog;
  }

  window.编辑场景音频配置 = function (config, onSave, options) {
    if (typeof onSave !== 'function') {
      throw new TypeError('onSave 必须是函数；它负责一次性持久化完整场景音频配置。');
    }
    options = options && typeof options === 'object' ? options : {};
    var draft = normalizeConfig(config);
    var presets = {
      地点: normalizeEntries(options.地点),
      天气: normalizeEntries(options.天气),
      节点: normalizeEntries(options.节点),
      CG: normalizeEntries(options.CG),
      ambient: normalizeEntries(options.ambient),
      bgm: normalizeEntries(options.bgm)
    };

    if (activeDialog) {
      if (activeDialog.open) activeDialog.close('replaced');
      else activeDialog.remove();
    }

    var dialog = buildDialog(draft, presets, onSave);
    activeDialog = dialog;
    document.body.appendChild(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return dialog;
  };
})();
