/* 原生 DOM 素材选择器；onBind 的用途值为 background/cg/music/ambient/portrait/video。
   视频沿用媒体清单的「视频」类别与 #V 代号；这里只做数据/类型适配，视觉样式留给 K3。 */
let dialogSerial = 0;
const LABELS = Object.freeze({ background: '背景', cg: 'CG', music: '音乐', ambient: '环境音', portrait: '角色立绘', video: '视频' });
const API_CATEGORIES = Object.freeze({ background: '背景', cg: 'CG', music: 'BGM', ambient: '环境音', portrait: '立绘', video: '视频' });
const ALIASES = Object.freeze({
  background: ['背景', 'background'],
  cg: ['CG', '剧情CG', '图片CG', 'cg'],
  music: ['BGM', '音乐', 'music'],
  ambient: ['环境音', '环境声音', 'ambient', 'ambience'],
  portrait: ['角色立绘', '立绘', 'portrait', 'character'],
  video: ['视频', 'video', '视频素材', 'OP']
});
const ACCEPT = Object.freeze({ background: 'image/*', cg: 'image/*', music: 'audio/*', ambient: 'audio/*', portrait: 'image/*',
  video: 'video/mp4,video/webm,.mp4,.webm' });
const VISUAL = new Set(['background', 'cg', 'portrait']);
const VIDEO = new Set(['video']);

function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function text(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join('、');
  if (value === undefined || value === null || typeof value === 'object') return '';
  return String(value);
}

function asCurrent(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  return value ? { code: String(value) } : {};
}

function errorText(error) {
  return error && error.message ? error.message : text(error) || '未知错误';
}

function matchesUse(item, use) {
  return item && ALIASES[use].includes(text(item.类别));
}

function fileBaseName(name) {
  const value = String(name || '自定义素材');
  const dot = value.lastIndexOf('.');
  return dot > 0 ? value.slice(0, dot) : value;
}

function ensureStyle() {
  if (document.getElementById('creator-asset-picker-style')) return;
  const style = el('style');
  style.id = 'creator-asset-picker-style';
  style.textContent = `
.cap-trigger{min-height:36px;padding:7px 14px;border:1px solid #8174c9;border-radius:8px;background:#fff;color:#4c408d;cursor:pointer}
.cap-dialog{width:min(880px,calc(100vw - 24px));max-height:min(90vh,820px);padding:0;border:0;border-radius:14px;color:#27243a;background:#fff;box-shadow:0 20px 70px #17132955}
.cap-dialog::backdrop{background:#17132988}
.cap-form{display:flex;flex-direction:column;max-height:min(90vh,820px);margin:0}
.cap-head,.cap-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid #e8e5f1}
.cap-head h2{margin:0;font-size:20px}.cap-foot{justify-content:flex-end;border-top:1px solid #e8e5f1;border-bottom:0}
.cap-body{padding:16px 18px;overflow:auto}.cap-fieldset{min-width:0;margin:0;padding:0;border:0}
.cap-label{display:grid;gap:6px;margin:0 0 14px;font-weight:600}.cap-label input,.cap-label select{box-sizing:border-box;width:100%;min-height:40px;padding:8px 10px;border:1px solid #c9c4da;border-radius:8px;background:#fff;color:inherit;font:inherit}
.cap-current{margin:0 0 12px;color:#5d576e}.cap-list-title{margin:14px 0 8px;font-size:15px}
.cap-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.cap-card{display:flex;flex-direction:column;gap:6px;min-width:0;padding:10px;border:1px solid #ddd8e9;border-radius:10px;background:#fff;color:inherit;text-align:left;cursor:pointer}
.cap-card[aria-pressed=true]{border-color:#6d5cc2;outline:2px solid #6d5cc244;background:#f6f3ff}
.cap-card strong{overflow-wrap:anywhere}.cap-thumb{width:100%;height:82px;object-fit:cover;border-radius:6px;background:#efedf4}.cap-audio-icon{font-size:30px;line-height:82px;text-align:center;background:#efedf4;border-radius:6px}
.cap-tags{display:flex;flex-wrap:wrap;gap:4px}.cap-tag{padding:2px 6px;border-radius:5px;background:#efedf7;color:#585069;font-size:12px;font-weight:400}
.cap-preview{margin:16px 0;padding:12px;border-radius:10px;background:#f8f7fb}.cap-preview img{display:block;max-width:100%;max-height:230px;margin:10px auto 0;object-fit:contain}.cap-preview audio{box-sizing:border-box;width:100%;margin-top:10px}
.cap-empty,.cap-hint{color:#6d667b;font-weight:400}.cap-error{margin:0;padding:0 18px;color:#a52235;white-space:pre-wrap}
.cap-primary,.cap-secondary,.cap-close{min-height:38px;padding:8px 15px;border-radius:8px;font:inherit;cursor:pointer}.cap-primary{border:1px solid #6552b8;background:#6552b8;color:#fff}.cap-secondary,.cap-close{border:1px solid #c9c4da;background:#fff;color:inherit}.cap-close{padding:6px 12px;font-size:20px}
.cap-trigger:focus-visible,.cap-dialog button:focus-visible,.cap-dialog input:focus-visible,.cap-dialog select:focus-visible{outline:3px solid #8d7bdd;outline-offset:2px}
.cap-dialog button:disabled,.cap-dialog input:disabled,.cap-dialog select:disabled{cursor:not-allowed;opacity:.65}
@media(max-width:560px){.cap-dialog{width:100vw;max-width:none;max-height:100dvh;height:100dvh;border-radius:0}.cap-form{max-height:100dvh}.cap-list{grid-template-columns:1fr 1fr}.cap-head,.cap-body,.cap-foot{padding-left:12px;padding-right:12px}}
`;
  document.head.appendChild(style);
}

export function createAssetPicker(mount, options = {}) {
  if (!mount || typeof mount.appendChild !== 'function') throw new Error('createAssetPicker 需要挂载元素');
  const store = options.store || globalThis.STORE;
  if (!store || typeof store.读取内置素材 !== 'function' || typeof store.保存作者素材 !== 'function') {
    throw new Error('缺少 STORE.读取内置素材 或 STORE.保存作者素材');
  }
  if (typeof options.onBind !== 'function') throw new Error('必须传入 onBind(条目, 用途)');
  const initialUse = options.use || 'background';
  if (!LABELS[initialUse]) throw new Error('不支持的素材用途：' + initialUse);
  ensureStyle();

  let current = asCurrent(options.value);
  let use = initialUse;
  let items = [];
  let selected = null;
  let file = null;
  let objectUrl = null;
  let savedEntry = null;
  let backgroundSaved = false;
  let saving = false;
  let loading = false;
  let nameCanAuto = true;
  let loadSerial = 0;
  let editVersion = 0;

  const trigger = el('button', 'cap-trigger', '选素材');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'dialog');

  const dialog = el('dialog', 'cap-dialog');
  const form = el('form', 'cap-form');
  const head = el('header', 'cap-head');
  const titleId = 'cap-title-' + (++dialogSerial);
  const title = el('h2', '', '选择' + LABELS[use]);
  title.id = titleId;
  dialog.setAttribute('aria-labelledby', titleId);
  const closeButton = el('button', 'cap-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', '取消并退出');
  head.append(title, closeButton);

  const body = el('div', 'cap-body');
  const fieldset = el('fieldset', 'cap-fieldset');
  const categoryLabel = el('label', 'cap-label', '素材类别');
  const categorySelect = el('select');
  Object.keys(LABELS).forEach(key => {
    const option = el('option', '', LABELS[key]);
    option.value = key;
    categorySelect.appendChild(option);
  });
  categorySelect.disabled = options.allowCategorySwitch !== true;
  categoryLabel.appendChild(categorySelect);

  const currentText = el('p', 'cap-current');
  const listTitle = el('h3', 'cap-list-title', '内置素材');
  const list = el('div', 'cap-list');
  list.setAttribute('aria-live', 'polite');
  const preview = el('section', 'cap-preview');

  const uploadLabel = el('label', 'cap-label', '上传自己的文件（可选）');
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = ACCEPT[use];
  const uploadHint = el('span', 'cap-hint', '文件类型由素材类别自动限制，无需填写 ID 或格式。');
  uploadLabel.append(fileInput, uploadHint);

  const nameLabel = el('label', 'cap-label', '作者自定义名称');
  const nameInput = el('input');
  nameInput.type = 'text';
  nameInput.maxLength = 120;
  nameInput.autocomplete = 'off';
  nameInput.required = true;
  nameInput.placeholder = '用于作者后台识别，不改变素材标签';
  nameLabel.appendChild(nameInput);
  fieldset.append(categoryLabel, currentText, listTitle, list, preview, uploadLabel, nameLabel);
  body.appendChild(fieldset);

  const errorBox = el('p', 'cap-error');
  errorBox.setAttribute('role', 'alert');
  const foot = el('footer', 'cap-foot');
  const cancelButton = el('button', 'cap-secondary', '取消');
  cancelButton.type = 'button';
  const saveButton = el('button', 'cap-primary', '保存并绑定');
  saveButton.type = 'submit';
  foot.append(cancelButton, saveButton);
  form.append(head, body, errorBox, foot);
  dialog.appendChild(form);
  mount.appendChild(trigger);
  document.body.appendChild(dialog);

  function showError(message) {
    errorBox.textContent = message || '';
  }

  function revokeObjectUrl() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  function clearFile() {
    file = null;
    fileInput.value = '';
    revokeObjectUrl();
  }

  function invalidateSaved() {
    savedEntry = null;
    backgroundSaved = false;
  }

  function markEdit() {
    editVersion += 1;
    invalidateSaved();
  }

  function syncName() {
    const name = text(current.名称);
    nameInput.value = name;
    nameCanAuto = !name;
  }

  function autoName(value) {
    if (!nameCanAuto && nameInput.value.trim()) return;
    nameInput.value = text(value);
    nameCanAuto = true;
  }

  function tagsFor(item, tagUse) {
    const tags = [];
    const add = (label, value) => {
      const content = text(value);
      if (content) tags.push(label + '：' + content);
    };
    if (tagUse === 'background') {
      add('场景', item.场景);
      add('季节', item.季节);
      add('天气', item.天气);
    } else if (tagUse === 'cg') {
      const events = item.绑定 && Array.isArray(item.绑定.事件名称) ? item.绑定.事件名称.join('、') : '';
      add('剧情', events || item.选型 || item.用途);
    } else if (tagUse === 'portrait') {
      add('角色', item.角色);
      add('表情', item.表情);
    } else {
      add('用途', item.选型 || item.用途 || item.场景);
    }
    return tags;
  }

  function appendTags(parent, item, tagUse) {
    const values = tagsFor(item, tagUse);
    if (!values.length) return;
    const tags = el('span', 'cap-tags');
    values.forEach(value => tags.appendChild(el('span', 'cap-tag', value)));
    parent.appendChild(tags);
  }

  function renderCurrent() {
    const name = text(current.名称);
    currentText.textContent = name ? '当前配置：' + name : current.code ? '当前配置：已绑定素材' : '当前配置：未设置';
  }

  function choose(item) {
    if (saving) return;
    markEdit();
    selected = item;
    clearFile();
    autoName(item.名称);
    showError('');
    renderAll();
  }

  function renderList() {
    list.replaceChildren();
    if (loading) {
      list.appendChild(el('p', 'cap-empty', '正在读取内置素材…'));
      return;
    }
    const visible = items.filter(item => matchesUse(item, use));
    if (!visible.length) {
      list.appendChild(el('p', 'cap-empty', '此类别暂无内置素材，可上传自己的文件。'));
      return;
    }
    visible.forEach(item => {
      const active = selected && String(selected.id) === String(item.id);
      const card = el('button', 'cap-card');
      card.type = 'button';
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
      const source = text(item.预览);
      if (VISUAL.has(use) && source) {
        const image = el('img', 'cap-thumb');
        image.src = source;
        image.alt = '';
        image.loading = 'lazy';
        card.appendChild(image);
      } else if (VIDEO.has(use)) {
        card.appendChild(el('span', 'cap-audio-icon', '▶'));
      } else if (!VISUAL.has(use)) {
        card.appendChild(el('span', 'cap-audio-icon', '♪'));
      }
      card.appendChild(el('strong', '', text(item.名称) || '未命名素材'));
      appendTags(card, item, use);
      card.addEventListener('click', () => choose(item));
      list.appendChild(card);
    });
  }

  function renderPreview() {
    preview.replaceChildren();
    let info = selected;
    let source = info ? text(info.预览) : '';
    let heading = '素材预览';
    if (file) {
      info = { 名称: file.name };
      source = objectUrl;
      heading = '待上传文件';
    } else if (!info && use === initialUse && (current.code || current.名称 || current.预览)) {
      info = current;
      source = text(current.预览);
      heading = '当前素材';
    }
    preview.appendChild(el('strong', '', heading));
    if (!info) {
      preview.appendChild(el('p', 'cap-hint', '选择内置素材或上传文件后可在此查看。'));
      return;
    }
    preview.appendChild(el('div', '', text(info.名称) || '已绑定素材'));
    appendTags(preview, info, use);
    if (!source) return;
    if (VISUAL.has(use)) {
      const image = el('img');
      image.src = source;
      image.alt = text(info.名称) || LABELS[use] + '预览';
      preview.appendChild(image);
    } else if (VIDEO.has(use)) {
      const video = el('video');
      video.controls = true;
      video.preload = 'none';
      video.src = source;
      video.setAttribute('aria-label', text(info.名称) || LABELS[use] + '预览');
      preview.appendChild(video);
    } else {
      const audio = el('audio');
      audio.controls = true;
      audio.preload = 'none';
      audio.src = source;
      audio.setAttribute('aria-label', text(info.名称) || LABELS[use] + '预览');
      preview.appendChild(audio);
    }
  }

  function renderAll() {
    title.textContent = '选择' + LABELS[use];
    categorySelect.value = use;
    fileInput.accept = ACCEPT[use];
    renderCurrent();
    renderList();
    renderPreview();
  }

  function currentBuiltInId() {
    if (current.内置ID !== undefined && current.内置ID !== null) return current.内置ID;
    if (current.内置素材ID !== undefined && current.内置素材ID !== null) return current.内置素材ID;
    return current.code ? null : current.id;
  }

  function matchCurrent() {
    if (use !== initialUse) return;
    const id = currentBuiltInId();
    if (id === undefined || id === null) return;
    selected = items.find(item => matchesUse(item, use) && String(item.id) === String(id)) || null;
    if (selected && !nameInput.value) autoName(selected.名称);
  }

  function setSavingUi() {
    fieldset.disabled = saving;
    saveButton.disabled = saving;
    cancelButton.disabled = saving;
    closeButton.disabled = saving;
    saveButton.textContent = saving ? (savedEntry ? '绑定中…' : '保存中…') : savedEntry ? '重试绑定' : '保存并绑定';
  }

  function close() {
    if (saving || !dialog.open) return;
    loadSerial += 1;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    clearFile();
    if (document.contains(trigger)) trigger.focus();
  }

  async function open() {
    if (dialog.open) return;
    use = initialUse;
    items = [];
    selected = null;
    invalidateSaved();
    clearFile();
    markEdit();
    syncName();
    showError('');
    loading = true;
    saving = false;
    setSavingUi();
    renderAll();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    closeButton.focus();

    const serial = ++loadSerial;
    const nameVersion = editVersion;
    const read = typeof options.getValue === 'function'
      ? options.getValue
      : initialUse === 'background' && options.background && typeof options.background.read === 'function'
        ? options.background.read
        : null;
    const itemJob = Promise.resolve()
      .then(() => store.读取内置素材())
      .then(value => ({ value }), error => ({ error }));
    const currentJob = read
      ? Promise.resolve().then(() => read.call(options.background || options)).then(value => ({ value }), error => ({ error }))
      : Promise.resolve({});
    const results = await Promise.all([itemJob, currentJob]);
    if (serial !== loadSerial || !dialog.open) return;
    loading = false;
    const errors = [];
    if (results[0].error) errors.push('内置素材读取失败：' + errorText(results[0].error));
    else items = Array.isArray(results[0].value) ? results[0].value : [];
    if (results[1].error) errors.push('当前配置读取失败：' + errorText(results[1].error));
    else if (results[1].value !== undefined) current = asCurrent(results[1].value);
    if (nameVersion === editVersion) syncName();
    matchCurrent();
    renderAll();
    showError(errors.join('；'));
  }

  async function submit() {
    if (saving) return;
    showError('');
    const submitUse = use;
    const submitSelected = selected;
    const submitFile = file;
    const name = nameInput.value.trim();
    if (!savedEntry) {
      if (!name) {
        showError('请输入作者自定义名称。');
        nameInput.focus();
        return;
      }
      if (Boolean(submitSelected) === Boolean(submitFile)) {
        showError('请选择一个内置素材，或上传一个自己的文件。');
        return;
      }
      if (submitSelected && (submitSelected.id === undefined || submitSelected.id === null)) {
        showError('该内置素材缺少绑定标识，请联系维护者检查素材库数据。');
        return;
      }
    }

    saving = true;
    setSavingUi();
    let success = false;
    try {
      if (!savedEntry) {
        const sameUse = submitUse === initialUse;
        const base = sameUse ? current : {};
        const payload = {
          类别: API_CATEGORIES[submitUse],
          名称: name,
          角色: submitSelected && submitSelected.角色 !== undefined ? submitSelected.角色 : base.角色 || options.角色 || '',
          表情: submitSelected && submitSelected.表情 !== undefined ? submitSelected.表情 : base.表情 || options.表情 || '',
          code: base.code || submitSelected && submitSelected.code || ''
        };
        if (submitSelected) payload.内置ID = submitSelected.id;
        else payload.文件 = submitFile;
        const result = await store.保存作者素材(payload);
        if (!result || result.ok !== true || !result.条目 || !result.条目.code) {
          throw new Error('保存接口未返回带 code 的条目');
        }
        savedEntry = result.条目;
      }
      if (submitUse === 'background' && options.background && typeof options.background.save === 'function' && !backgroundSaved) {
        await options.background.save(savedEntry, current);
        backgroundSaved = true;
      }
      await options.onBind(savedEntry, submitUse, submitSelected);
      current = Object.assign({}, submitUse === initialUse ? current : {}, savedEntry, { 名称: savedEntry.名称 || name });
      success = true;
    } catch (error) {
      showError(savedEntry
        ? '素材已保存，但绑定未完成。可点击“重试绑定”，不会再次上传或保存素材。原因：' + errorText(error)
        : '保存失败：' + errorText(error));
    } finally {
      saving = false;
      setSavingUi();
    }
    if (success) close();
  }

  categorySelect.addEventListener('change', () => {
    if (saving || !LABELS[categorySelect.value]) return;
    markEdit();
    use = categorySelect.value;
    selected = null;
    clearFile();
    showError('');
    renderAll();
  });

  fileInput.addEventListener('change', () => {
    const next = fileInput.files && fileInput.files[0];
    if (!next || saving) return;
    const expected = VISUAL.has(use) ? 'image/' : (VIDEO.has(use) ? 'video/' : 'audio/');
    if (next.type && !next.type.startsWith(expected)) {
      clearFile();
      showError('所选文件不是' + (VISUAL.has(use) ? '图片' : (VIDEO.has(use) ? '视频' : '音频')) + '文件。');
      return;
    }
    markEdit();
    selected = null;
    clearFile();
    file = next;
    objectUrl = URL.createObjectURL(next);
    autoName(fileBaseName(next.name));
    showError('');
    renderAll();
  });

  nameInput.addEventListener('input', () => {
    nameCanAuto = false;
    markEdit();
  });
  closeButton.addEventListener('click', close);
  cancelButton.addEventListener('click', close);
  trigger.addEventListener('click', () => {
    open().catch(error => showError('打开素材选择器失败：' + errorText(error)));
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    submit();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  return {
    trigger,
    element: trigger,
    open,
    close,
    setValue(value) {
      current = asCurrent(value);
      if (!dialog.open) {
        syncName();
        renderAll();
      }
    },
    destroy() {
      loadSerial += 1;
      revokeObjectUrl();
      trigger.remove();
      dialog.remove();
    }
  };
}
