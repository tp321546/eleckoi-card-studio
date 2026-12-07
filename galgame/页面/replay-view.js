/*
 * ElecKoi read-only replay view.
 * Load as a classic script, then use window.ElecKoiReplayView.create(options).
 * This file only owns DOM presentation. It does not read or write game state,
 * variables, saves, models, or storage, and it does not resolve media URLs.
 */
(function (root) {
  'use strict';

  var instanceNumber = 0;

  function makeElement(tagName, className, text) {
    var node = document.createElement(tagName);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function asText(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') {
      if (value.text !== null && value.text !== undefined) return String(value.text);
      if (value.name !== null && value.name !== undefined) return String(value.name);
      return '';
    }
    return String(value);
  }

  function mediaSource(media) {
    if (typeof media === 'string') return media;
    if (media && typeof media === 'object' && media.src !== null && media.src !== undefined) {
      return String(media.src);
    }
    return '';
  }

  function mediaAlt(media, fallback) {
    if (media && typeof media === 'object' && media.alt !== null && media.alt !== undefined) {
      return String(media.alt);
    }
    return fallback || '';
  }

  function setImage(image, media, fallbackAlt) {
    var src = mediaSource(media);
    if (!src) {
      image.hidden = true;
      image.removeAttribute('src');
      image.alt = '';
      return;
    }
    /* The caller supplies an existing, already-safe media reference. */
    image.src = src;
    image.alt = mediaAlt(media, fallbackAlt);
    image.hidden = false;
  }

  function focusElement(element) {
    if (!element || !element.isConnected || typeof element.focus !== 'function') return;
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      element.focus();
    }
  }

  function clampIndex(value, length) {
    var number = Number(value);
    if (!Number.isFinite(number)) number = 0;
    number = Math.floor(number);
    if (length <= 0) return 0;
    return Math.max(0, Math.min(number, length - 1));
  }

  function create(options) {
    if (!root.document) {
      throw new Error('ElecKoiReplayView requires a browser DOM.');
    }

    var defaults = options || {};
    var id = 'ek-replay-view-' + (++instanceNumber);
    var state = {
      open: false,
      lines: [],
      index: 0,
      returnFocus: null,
      previousBodyOverflow: '',
      onClose: null,
      onLineChange: null,
      onSpeakLine: null
    };

    var overlay = makeElement('section', 'ek-replay-view');
    overlay.id = id;
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', id + '-title');

    var panel = makeElement('div', 'ek-replay-view__panel');
    panel.tabIndex = -1;

    var header = makeElement('header', 'ek-replay-view__header');
    var headingGroup = makeElement('div', 'ek-replay-view__heading');
    var title = makeElement('h2', 'ek-replay-view__title', '剧情回看');
    title.id = id + '-title';
    var progress = makeElement('div', 'ek-replay-view__progress');
    progress.setAttribute('aria-live', 'polite');
    headingGroup.appendChild(title);
    headingGroup.appendChild(progress);

    var closeButton = makeElement('button', 'ek-replay-view__button ek-replay-view__exit', '退出回看');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', '退出剧情回看');
    header.appendChild(headingGroup);
    header.appendChild(closeButton);

    var stage = makeElement('div', 'ek-replay-view__stage');
    stage.setAttribute('aria-label', '当时舞台快照');
    var background = makeElement('img', 'ek-replay-view__background');
    background.alt = '';
    background.decoding = 'async';
    background.draggable = false;
    background.hidden = true;

    var portraits = makeElement('div', 'ek-replay-view__portraits');
    portraits.setAttribute('aria-label', '当时立绘');

    var cg = makeElement('img', 'ek-replay-view__cg');
    cg.decoding = 'async';
    cg.draggable = false;
    cg.hidden = true;

    stage.appendChild(background);
    stage.appendChild(portraits);
    stage.appendChild(cg);

    var transcript = makeElement('article', 'ek-replay-view__transcript');
    transcript.setAttribute('aria-live', 'polite');
    transcript.setAttribute('aria-atomic', 'true');

    var metadata = makeElement('div', 'ek-replay-view__metadata');
    var character = makeElement('div', 'ek-replay-view__character');
    var mood = makeElement('div', 'ek-replay-view__mood');
    var voiceButton = makeElement('button', 'ek-replay-view__button ek-replay-view__voice', '🔊 重播本句');
    voiceButton.type = 'button';
    voiceButton.hidden = true;
    voiceButton.setAttribute('aria-label', '播放或重新合成当前回看句语音');
    metadata.appendChild(character);
    metadata.appendChild(mood);
    metadata.appendChild(voiceButton);

    var text = makeElement('p', 'ek-replay-view__text');
    text.id = id + '-text';
    transcript.setAttribute('aria-describedby', text.id);
    transcript.appendChild(metadata);
    transcript.appendChild(text);

    var choicesSection = makeElement('section', 'ek-replay-view__choices');
    var choicesTitle = makeElement('h3', 'ek-replay-view__choices-title', '当时的选择');
    var choicesList = makeElement('ul', 'ek-replay-view__choices-list');
    choicesSection.appendChild(choicesTitle);
    choicesSection.appendChild(choicesList);

    var footer = makeElement('footer', 'ek-replay-view__footer');
    var readOnlyNote = makeElement('span', 'ek-replay-view__readonly', '只读回看，不会更改剧情、变量或存档');
    var navGroup = makeElement('div', 'ek-replay-view__nav');
    var prevButton = makeElement('button', 'ek-replay-view__button ek-replay-view__prev', '上一句');
    prevButton.type = 'button';
    prevButton.setAttribute('aria-label', '返回上一句记录');
    var nextButton = makeElement('button', 'ek-replay-view__button ek-replay-view__next', '下一句');
    nextButton.type = 'button';
    navGroup.appendChild(prevButton);
    navGroup.appendChild(nextButton);
    footer.appendChild(readOnlyNote);
    footer.appendChild(navGroup);

    panel.appendChild(header);
    panel.appendChild(stage);
    panel.appendChild(transcript);
    panel.appendChild(choicesSection);
    panel.appendChild(footer);
    overlay.appendChild(panel);

    var style = makeElement('style');
    style.textContent = [
      '.ek-replay-view{box-sizing:border-box;position:fixed;inset:0;z-index:var(--replay-z-index,10000);display:flex;align-items:center;justify-content:center;padding:clamp(8px,2vw,24px);background:var(--replay-backdrop,rgba(0,0,0,.72));color:inherit;font:inherit;line-height:inherit}',
      '.ek-replay-view[hidden]{display:none}',
      '.ek-replay-view *,.ek-replay-view *::before,.ek-replay-view *::after{box-sizing:border-box}',
      '.ek-replay-view__panel{display:flex;flex-direction:column;width:min(100%,var(--replay-width,1100px));max-height:100%;overflow:hidden;border:1px solid var(--replay-border,var(--border-color,rgba(255,255,255,.22)));border-radius:var(--replay-radius,12px);background:var(--replay-panel-bg,var(--panel-bg,rgba(20,20,28,.96)));color:var(--replay-color,var(--text-color,#fff));box-shadow:var(--replay-shadow,0 18px 60px rgba(0,0,0,.4));outline:none}',
      '.ek-replay-view__header,.ek-replay-view__footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;flex:0 0 auto}',
      '.ek-replay-view__header{border-bottom:1px solid var(--replay-border,var(--border-color,rgba(255,255,255,.16)))}',
      '.ek-replay-view__footer{border-top:1px solid var(--replay-border,var(--border-color,rgba(255,255,255,.16)))}',
      '.ek-replay-view__heading{min-width:0}',
      '.ek-replay-view__title{margin:0;font:inherit;font-size:var(--replay-title-size,1.15em);font-weight:700}',
      '.ek-replay-view__progress{margin-top:3px;font-size:.85em;opacity:.75}',
      '.ek-replay-view__button{appearance:none;-webkit-appearance:none;flex:0 0 auto;padding:.55em 1em;border:1px solid var(--replay-button-border,var(--border-color,currentColor));border-radius:var(--replay-button-radius,7px);background:var(--replay-button-bg,var(--button-bg,transparent));color:inherit;font:inherit;line-height:1.3;cursor:pointer}',
      '.ek-replay-view__button:hover{background:var(--replay-button-hover-bg,var(--button-hover-bg,rgba(255,255,255,.1)))}',
      '.ek-replay-view__button:focus-visible,.ek-replay-view__panel:focus-visible{outline:2px solid var(--replay-focus,var(--focus-color,currentColor));outline-offset:3px}',
      '.ek-replay-view__button:disabled{cursor:default;opacity:.5}',
      '.ek-replay-view__stage{position:relative;isolation:isolate;flex:0 0 auto;height:var(--replay-stage-height,min(46vh,480px));min-height:180px;overflow:hidden;background:var(--replay-stage-bg,rgba(0,0,0,.5))}',
      '.ek-replay-view__background,.ek-replay-view__cg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;user-select:none}',
      '.ek-replay-view__background{z-index:-1;object-fit:cover}',
      '.ek-replay-view__cg{z-index:3;object-fit:contain}',
      '.ek-replay-view__background[hidden],.ek-replay-view__cg[hidden],.ek-replay-view__portrait[hidden]{display:none}',
      '.ek-replay-view__portraits{position:absolute;z-index:2;inset:0;display:flex;align-items:flex-end;justify-content:center;gap:2%;padding:3% 3% 0;pointer-events:none}',
      '.ek-replay-view__portrait{display:block;max-width:45%;max-height:100%;width:auto;height:auto;object-fit:contain;object-position:bottom;user-select:none}',
      '.ek-replay-view__transcript{flex:0 0 auto;padding:16px;overflow-y:auto;min-height:96px}',
      '.ek-replay-view__metadata{display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:8px;font-weight:700}',
      '.ek-replay-view__metadata:empty{display:none}',
      '.ek-replay-view__character:empty,.ek-replay-view__mood:empty{display:none}',
      '.ek-replay-view__mood{font-weight:400;opacity:.8}',
      '.ek-replay-view__voice{padding:.22em .7em;font-size:.82em;font-weight:600;border-radius:999px}',
      '.ek-replay-view__voice[hidden]{display:none}',
      '.ek-replay-view__text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}',
      '.ek-replay-view__choices{flex:0 1 auto;min-height:0;overflow-y:auto;padding:0 16px 12px}',
      '.ek-replay-view__choices[hidden]{display:none}',
      '.ek-replay-view__choices-title{margin:0 0 7px;font:inherit;font-size:.9em;opacity:.75}',
      '.ek-replay-view__choices-list{display:grid;gap:6px;margin:0;padding:0;list-style:none}',
      '.ek-replay-view__choice{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:8px 10px;border:1px solid var(--replay-border,var(--border-color,rgba(255,255,255,.16)));border-radius:6px;opacity:.8}',
      '.ek-replay-view__choice[data-selected="true"]{opacity:1;border-color:var(--replay-selected,var(--accent-color,currentColor))}',
      '.ek-replay-view__choice-text{white-space:pre-wrap;overflow-wrap:anywhere}',
      '.ek-replay-view__selected{flex:0 0 auto;font-size:.82em;color:var(--replay-selected,var(--accent-color,inherit))}',
      '.ek-replay-view__readonly{font-size:.8em;opacity:.65}',
      '.ek-replay-view__nav{display:flex;align-items:center;gap:8px;flex:0 0 auto}',
      '@media(max-width:600px){.ek-replay-view{padding:0}.ek-replay-view__panel{width:100%;height:100%;max-height:none;border-radius:0}.ek-replay-view__stage{height:38vh;min-height:150px}.ek-replay-view__header,.ek-replay-view__footer{padding:10px 12px}.ek-replay-view__readonly{max-width:55%}.ek-replay-view__choice{align-items:flex-start;flex-direction:column;gap:4px}}',
      '@media(prefers-reduced-motion:reduce){.ek-replay-view *{scroll-behavior:auto!important;transition:none!important;animation:none!important}}'
    ].join('\n');

    function renderChoices(line) {
      choicesList.textContent = '';
      var choices = Array.isArray(line.choices) ? line.choices : [];
      choicesSection.hidden = choices.length === 0;
      var selectedChoice = line.selectedChoice;

      choices.forEach(function (choice, index) {
        var choiceText = asText(choice);
        var selected = Boolean(choice && typeof choice === 'object' && choice.selected === true);
        if (typeof selectedChoice === 'number') selected = selected || selectedChoice === index;
        if (typeof selectedChoice === 'string') {
          selected = selected || selectedChoice === choiceText ||
            Boolean(choice && typeof choice === 'object' && selectedChoice === String(choice.id));
        }

        var item = makeElement('li', 'ek-replay-view__choice');
        item.dataset.selected = selected ? 'true' : 'false';
        item.appendChild(makeElement('span', 'ek-replay-view__choice-text', choiceText));
        if (selected) item.appendChild(makeElement('span', 'ek-replay-view__selected', '✓ 当时选择'));
        choicesList.appendChild(item);
      });
    }

    function renderPortraits(line, characterName) {
      portraits.textContent = '';
      var sources = line.portraits;
      if (!Array.isArray(sources)) sources = sources ? [sources] : [];
      sources.forEach(function (media, index) {
        if (!mediaSource(media)) return;
        var image = makeElement('img', 'ek-replay-view__portrait');
        image.decoding = 'async';
        image.draggable = false;
        var fallbackAlt = characterName ? characterName + '立绘' : '立绘 ' + (index + 1);
        setImage(image, media, fallbackAlt);
        portraits.appendChild(image);
      });
      portraits.hidden = sources.length === 0;
    }

    function render() {
      var length = state.lines.length;
      var line = length ? state.lines[state.index] || {} : {};
      var characterName = asText(line.character);
      var moodText = asText(line.mood);

      progress.textContent = length ? (state.index + 1) + ' / ' + length : '0 / 0';
      character.textContent = characterName;
      mood.textContent = moodText ? '心情：' + moodText : '';
      text.textContent = length ? asText(line.text) : '没有可回看的记录。';
      setImage(background, line.background, '');
      setImage(cg, line.cg, '当时 CG');
      renderPortraits(line, characterName);
      renderChoices(line);
      voiceButton.hidden = !(typeof state.onSpeakLine === 'function' && length > 0 && asText(line.text) && line.speakable !== false);

      prevButton.disabled = length === 0 || state.index <= 0;
      nextButton.disabled = length === 0;
      nextButton.textContent = length && state.index === length - 1 ? '结束回看' : '下一句';
      nextButton.setAttribute('aria-label', length && state.index === length - 1 ? '结束并退出回看' : '显示下一句记录');
      transcript.scrollTop = 0;
      choicesSection.scrollTop = 0;
      if (state.open && typeof state.onLineChange === 'function' && length > 0) {
        try { state.onLineChange(line, state.index, state.lines); } catch (eLine) {}
      }
    }

    function restoreFocus() {
      var target = state.returnFocus;
      state.returnFocus = null;
      focusElement(target);
    }

    function close(reason) {
      if (!state.open) return;
      state.open = false;
      overlay.hidden = true;
      document.body.style.overflow = state.previousBodyOverflow;
      var callback = state.onClose;
      var detail = { reason: reason || 'exit', index: state.index };
      state.onClose = null;
      state.onLineChange = null;
      state.onSpeakLine = null;
      state.lines = [];
      restoreFocus();
      if (typeof callback === 'function') callback(detail);
    }

    function open(openOptions) {
      if (state.open) return;
      var config = Object.assign({}, defaults, openOptions || {});
      var mount = config.mount || document.body;
      if (!mount || typeof mount.appendChild !== 'function') {
        throw new Error('ElecKoiReplayView: mount must be a DOM element.');
      }

      if (style.parentNode !== mount) mount.appendChild(style);
      if (overlay.parentNode !== mount) mount.appendChild(overlay);

      state.lines = Array.isArray(config.lines) ? config.lines.slice() : [];
      state.index = clampIndex(config.startIndex, state.lines.length);
      state.onClose = typeof config.onClose === 'function' ? config.onClose : null;
      state.onLineChange = typeof config.onLineChange === 'function' ? config.onLineChange : null;
      state.onSpeakLine = typeof config.onSpeakLine === 'function' ? config.onSpeakLine : null;
      state.returnFocus = config.returnFocus || document.activeElement;
      state.previousBodyOverflow = document.body.style.overflow;
      state.open = true;

      title.textContent = config.title === undefined ? '剧情回看' : asText(config.title);
      render();
      overlay.hidden = false;
      document.body.style.overflow = 'hidden';

      if (config.initialFocus === 'close') focusElement(closeButton);
      else if (config.initialFocus === 'dialog') focusElement(panel);
      else if (!nextButton.disabled) focusElement(nextButton);
      else focusElement(closeButton);
    }

    function trapFocus(event) {
      if (event.key !== 'Tab') return;
      var focusable = Array.prototype.slice.call(panel.querySelectorAll(
        'button:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])'
      )).filter(function (element) {
        return !element.hidden && element.getAttribute('aria-hidden') !== 'true';
      });
      if (!focusable.length) {
        event.preventDefault();
        focusElement(panel);
        return;
      }
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        focusElement(last);
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        focusElement(first);
      }
    }

    voiceButton.addEventListener('click', function () {
      if (!state.open || !state.lines.length || typeof state.onSpeakLine !== 'function') return;
      var cur = state.lines[state.index] || {};
      try { state.onSpeakLine(cur, state.index, state.lines); } catch (eSpeak) {}
    });

    closeButton.addEventListener('click', function () {
      close('exit');
    });

    prevButton.addEventListener('click', function () {
      if (!state.open || !state.lines.length || state.index <= 0) return;
      state.index -= 1;
      render();
    });

    nextButton.addEventListener('click', function () {
      if (!state.open || !state.lines.length) return;
      if (state.index >= state.lines.length - 1) {
        close('finished');
        return;
      }
      state.index += 1;
      render();
    });

    overlay.addEventListener('keydown', function (event) {
      if (!state.open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close('escape');
        return;
      }
      if (event.key === 'ArrowLeft' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        if (state.index > 0) {
          event.preventDefault();
          state.index -= 1;
          render();
        }
        return;
      }
      if (event.key === 'ArrowRight' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        if (state.index >= state.lines.length - 1) close('finished');
        else { state.index += 1; render(); }
        return;
      }
      trapFocus(event);
    });

    function destroy() {
      close('destroy');
      overlay.remove();
      style.remove();
    }

    return Object.freeze({
      open: open,
      close: close,
      destroy: destroy,
      isOpen: function () { return state.open; },
      getIndex: function () { return state.index; }
    });
  }

  var api = Object.freeze({ create: create, version: '1.0.0' });
  root.ElecKoiReplayView = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
