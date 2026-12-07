(function () {
  'use strict';

  var activeDialog = null;
  var dialogSequence = 0;
  var hasOwn = Object.prototype.hasOwnProperty;

  // 配置按草稿深拷贝；保存前不改动 STORE 中的对象。
  function cloneConfig(value, seen) {
    if (value === null || typeof value !== 'object') return value;
    if (!seen) seen = new Map();
    if (seen.has(value)) return seen.get(value);

    var copy = Array.isArray(value) ? [] : {};
    seen.set(value, copy);
    Object.keys(value).forEach(function (key) {
      copy[key] = cloneConfig(value[key], seen);
    });
    return copy;
  }

  function element(tag, text) {
    var node = document.createElement(tag);
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  function field(labelText, control, helpText) {
    var wrapper = element('div');
    wrapper.style.marginTop = '14px';
    var label = element('label', labelText);
    label.style.display = 'block';
    label.style.fontWeight = '600';
    label.style.marginBottom = '6px';
    label.htmlFor = control.id;
    control.style.boxSizing = 'border-box';
    control.style.width = '100%';
    control.style.font = 'inherit';
    control.style.padding = '7px 9px';
    wrapper.appendChild(label);
    wrapper.appendChild(control);
    if (helpText) {
      var help = element('p', helpText);
      help.style.margin = '5px 0 0';
      help.style.color = '#555';
      help.style.fontSize = '13px';
      wrapper.appendChild(help);
    }
    return wrapper;
  }

  function appendSceneCheckbox(container, caption, initial, change) {
    var label = element('label');
    label.style.display = 'block';
    label.style.margin = '8px 0';
    var input = element('input');
    input.type = 'checkbox';
    input.checked = initial;
    input.style.marginRight = '7px';
    input.addEventListener('change', function () { change(input.checked); });
    label.append(input, document.createTextNode(caption));
    container.appendChild(label);
    return input;
  }

  var sceneEnvironmentSequence = 0;
  function renderSceneEnvironment(container, target, variant) {
    var api = window.自动背景配置;
    if (!api || !api.立绘照明方案) return;
    var id = 'scene-environment-' + (++sceneEnvironmentSequence) + '-';
    var details = element('details');
    details.style.flexBasis = '100%';
    var summary = element('summary', variant ? '变体照明与环境' : '地点照明与环境');
    summary.style.cursor = 'pointer';
    details.appendChild(summary);

    var scheme = element('select');
    scheme.id = id + 'scheme';
    var placeholder = element('option', variant ? '沿用地点照明' : '未指定');
    placeholder.value = '';
    scheme.appendChild(placeholder);
    Object.keys(api.立绘照明方案).forEach(function (value) {
      var option = element('option', value);
      option.value = value;
      scheme.appendChild(option);
    });
    scheme.value = api.规范立绘照明(target.立绘照明)?.方案 || '';
    details.appendChild(field(variant ? '立绘照明方案' : '夜间与暗场的默认照明', scheme));

    var multiplier = element('input');
    multiplier.id = id + 'multiplier';
    multiplier.type = 'number';
    multiplier.step = 'any';
    details.appendChild(field('环境亮度倍率', multiplier));
    function renderMultiplier() {
      var choice = api.立绘照明方案[scheme.value];
      multiplier.disabled = !choice || scheme.value === '原色';
      multiplier.min = choice ? String(choice.最小) : '';
      multiplier.max = choice ? String(choice.最大) : '';
      multiplier.placeholder = choice ? choice.默认.toFixed(2) : '';
      multiplier.value = target.立绘照明?.倍率 ?? '';
      multiplier.title = choice ? '留空使用方案默认 ' + choice.默认.toFixed(2) : '';
    }
    scheme.addEventListener('change', function () {
      if (scheme.value) target.立绘照明 = { 方案: scheme.value };
      else delete target.立绘照明;
      renderMultiplier();
    });
    multiplier.addEventListener('change', function () {
      target.立绘照明 = api.规范立绘照明({ 方案: scheme.value, 倍率: multiplier.value });
      renderMultiplier();
    });
    renderMultiplier();

    var labels = element('input');
    labels.id = id + 'tags';
    labels.type = 'text';
    labels.value = 列值(target.环境标签).join('、');
    labels.addEventListener('input', function () {
      var values = 去重值(labels.value.split(/[、,，]/).map(文值));
      if (values.length) target.环境标签 = values;
      else delete target.环境标签;
    });
    details.appendChild(field('环境标签（以顿号分隔）', labels));
    appendSceneCheckbox(details, '标为暗场', target.暗场 === true, function (checked) {
      if (checked) target.暗场 = true;
      else delete target.暗场;
    });
    if (variant) {
      var fallback = appendSceneCheckbox(details, '允许本图补同季同天气的黄昏', target.允许日落补黄昏 === true, function (checked) {
        if (checked) target.允许日落补黄昏 = true;
        else delete target.允许日落补黄昏;
      });
      function updateFallback() {
        var times = 列值(target.时段);
        var sunset = times.length === 1 && times[0] === '日落';
        fallback.disabled = !sunset || !规范季节值(target.季节);
        fallback.parentElement.style.display = sunset ? 'block' : 'none';
        fallback.parentElement.title = fallback.disabled ? '先为日落图指定季节' : '';
        if (fallback.disabled) {
          fallback.checked = false;
          delete target.允许日落补黄昏;
        }
      }
      updateFallback();
      container.addEventListener('change', updateFallback);
    } else if (target.大类地点) {
      appendSceneCheckbox(details, '允许继承大地点的照明', target.继承父地点照明 === true, function (checked) {
        if (checked) target.继承父地点照明 = true;
        else delete target.继承父地点照明;
      });
      appendSceneCheckbox(details, '允许继承大地点的环境标签', target.继承父地点环境标签 === true, function (checked) {
        if (checked) target.继承父地点环境标签 = true;
        else delete target.继承父地点环境标签;
      });
    }
    container.appendChild(details);
  }

  var locationMatchFieldsSequence = 0;

  function locationMatchValue(value) {
    return value === '精确匹配' || value === '常用名与别名匹配' ? value : '';
  }

  function makeLocationMatchFields() {
    var root = document.createElement('div');
    root.className = 'location-match-fields';

    var idPrefix = 'location-match-fields-' + (++locationMatchFieldsSequence);
    var descriptionId = idPrefix + '-description';

    function createField(labelText, selectId, options) {
      var fieldNode = document.createElement('div');
      fieldNode.className = 'location-match-field';

      var label = document.createElement('label');
      label.htmlFor = selectId;
      label.textContent = labelText;

      var select = document.createElement('select');
      select.id = selectId;
      select.setAttribute('aria-describedby', descriptionId);

      options.forEach(function (optionPair) {
        var option = document.createElement('option');
        option.value = optionPair[0];
        option.textContent = optionPair[1];
        select.appendChild(option);
      });

      fieldNode.append(label, select);
      return { field: fieldNode, select: select };
    }

    var card = createField('全卡地点匹配方式', idPrefix + '-card-mode', [
      ['常用名与别名匹配', '常用名与别名匹配'],
      ['精确匹配', '精确匹配']
    ]);
    var cardMode = card.select;
    cardMode.value = '常用名与别名匹配';

    var location = createField('当前地点匹配方式', idPrefix + '-location-mode', [
      ['', '继承全卡设置'],
      ['常用名与别名匹配', '常用名与别名匹配'],
      ['精确匹配', '精确匹配']
    ]);
    var locationMode = location.select;
    locationMode.value = '';

    var description = document.createElement('p');
    description.id = descriptionId;
    description.className = 'location-match-description';
    description.textContent = '常用名与别名匹配会认登记名和作者填写的常用叫法；精确匹配仅按登记名。';

    root.append(card.field, location.field, description);
    return { element: root, cardMode: cardMode, locationMode: locationMode };
  }

  function materialText(material) {
    if (material === undefined) return '（未设置）';
    if (typeof material === 'string') return material;
    try {
      return JSON.stringify(material, null, 2);
    } catch (error) {
      return String(material);
    }
  }

  function existingCode(material) {
    if (!material || typeof material !== 'object' || Array.isArray(material)) return null;
    if (!hasOwn.call(material, '代号')) return null;
    if (material.代号 === undefined || material.代号 === null) return null;
    var code = String(material.代号);
    return code.trim() ? code : null;
  }

  function collectLocations(cfg) {
    var records = [];
    var container = cfg.地点;

    function add(location, key) {
      if (!location || typeof location !== 'object' || Array.isArray(location)) return;
      var code = existingCode(location.默认素材);
      var name = location.名称 === undefined || location.名称 === null ? '' : String(location.名称);
      var aliases = displayAliases(location.别名);
      records.push({
        location: location,
        key: key,
        hasCode: code !== null,
        initialCode: code || '',
        initialMaterial: materialText(location.默认素材),
        draft: {
          name: name,
          initialName: name,
          aliases: aliases,
          initialAliases: aliases,
          code: code || ''
        }
      });
    }

    if (Array.isArray(container)) {
      container.forEach(function (location, index) { add(location, index); });
    } else if (container && typeof container === 'object') {
      Object.keys(container).forEach(function (key) { add(container[key], key); });
    }
    return records;
  }

  function recordName(record) {
    var location = record.location;
    var name = record.draft.name.trim();
    if (name) return name;
    if (location.id !== undefined && location.id !== null) return String(location.id);
    return '未命名地点（' + String(record.key) + '）';
  }

  function parseAliases(text) {
    return text.split(/[\r\n,，]/).map(function (alias) {
      return alias.trim();
    }).filter(function (alias) {
      return alias.length > 0;
    });
  }

  function displayAliases(value) {
    return (Array.isArray(value) ? value : parseAliases(String(value ?? ''))).join('\n');
  }

  /* ============================================================
     内置场景一键全加入（只处理草稿与既有导入 API）
     ------------------------------------------------------------
     · 分组只按内置目录的真实条目，不造不存在的图；
     · 图片写入仍走 STORE.保存作者素材（/api/author-media），
       已导入过的由服务端按“作者素材来源”复用；
     · 规则只补缺，同条件已有作者规则一律不动；
     · 别名只补不冲突项，技术名、文件名、裸天气词不写入。
     ============================================================ */
  var 内置时段表 = ['清晨', '日出', '白天', '正午', '日落', '黄昏', '夜晚', '深夜', '黎明'];
  var 内置时段归并 = {
    晨: '清晨', 早上: '清晨', 早晨: '清晨', 上午: '白天', 下午: '白天', 午后: '白天',
    中午: '正午', 傍晚: '黄昏', 夕阳: '黄昏', 晚上: '夜晚', 夜里: '夜晚',
    凌晨: '深夜', 黎明前: '深夜'
  };
  var 内置通用别名 = {
    晴: true, 雨: true, 雪: true, 晴天: true, 雨天: true, 雪天: true,
    白天: true, 日落: true, 黄昏: true, 夜晚: true, 室内: true, 室外: true,
    默认: true, 不限: true, 基础: true, 空: true, 人多: true
  };

  function 文值(value) {
    return value === undefined || value === null ? '' : String(value).trim();
  }

  function 列值(value) {
    return Array.isArray(value) ? value : [];
  }

  function 去重值(values) {
    var seen = Object.create(null), out = [];
    values.forEach(function (value) {
      if (value && !seen['$' + value]) {
        seen['$' + value] = true;
        out.push(value);
      }
    });
    return out;
  }

  function 规范时段值(value) {
    var text = 文值(value);
    if (!text) return '';
    var api = window.自动背景配置;
    var got = api && typeof api.规范时段 === 'function' ? api.规范时段(text) : text;
    if (内置时段归并[got]) got = 内置时段归并[got];
    return got;
  }

  function 规范天气值(value) {
    var text = 文值(value);
    if (!text) return '';
    var api = window.自动背景配置;
    var got = api && typeof api.规范天气 === 'function' ? api.规范天气(text) : text;
    return got === '基础' ? '' : got;
  }

  function 规范季节值(value) {
    var text = 文值(value);
    return /^[春夏秋冬]$/.test(text) ? text : '';
  }

  function 归一键值(value) {
    return 文值(value).normalize('NFKC')
      .replace(/[\s\u3000]+/g, '')
      .replace(/[·・•‧∙⋅/／\\|｜_—–\-~～]+/g, '·')
      .replace(/^·+|·+$/g, '')
      .toLowerCase();
  }

  function 条目时段(条) {
    var list = [];
    var 条件 = 条 && 条.条件 && typeof 条.条件 === 'object' ? 条.条件 : {};
    if (Array.isArray(条件.时段)) list = list.concat(条件.时段);
    if (条 && 条.时段 !== undefined) list = list.concat(Array.isArray(条.时段) ? 条.时段 : [条.时段]);
    if (list.some(function (value) { return 文值(value) === '不限'; })) return [];
    var out = [];
    list.forEach(function (value) {
      var time = 规范时段值(value);
      if (time && time !== '不限' && 内置时段表.indexOf(time) >= 0) out.push(time);
    });
    if (!out.length) {
      var name = 文值(条 && 条.名称);
      内置时段表.forEach(function (time) {
        if (name.indexOf(time) >= 0) out.push(time);
      });
    }
    return 去重值(out);
  }

  function 条目天气(条) {
    var list = [];
    var 条件 = 条 && 条.条件 && typeof 条.条件 === 'object' ? 条.条件 : {};
    if (条 && 条.天气 !== undefined) list = list.concat(Array.isArray(条.天气) ? 条.天气 : [条.天气]);
    if (Array.isArray(条件.天气)) list = list.concat(条件.天气);
    var out = [];
    list.forEach(function (value) {
      var weather = 规范天气值(value);
      if (weather && weather !== '不限') out.push(weather);
    });
    return 去重值(out);
  }

  function 条目季节(条) {
    var list = [];
    var 条件 = 条 && 条.条件 && typeof 条.条件 === 'object' ? 条.条件 : {};
    if (条 && 条.季节 !== undefined) list = list.concat(Array.isArray(条.季节) ? 条.季节 : [条.季节]);
    if (Array.isArray(条件.季节)) list = list.concat(条件.季节);
    for (var i = 0; i < list.length; i++) {
      var season = 规范季节值(list[i]);
      if (season) return season;
    }
    return '';
  }

  function 条目是默认(条) {
    return !!条 && (条.默认 === true || 文值(条.槽) === 'default' || 文值(条.槽) === 'sunny');
  }

  function 补内置场景环境(目标, 条, 地点模式) {
    var 只用地点默认 = 地点模式 === '整组' && 条目时段(条).length > 0;
    var 照明 = (地点模式 && 条.地点默认照明) || (!只用地点默认 && 条.立绘照明);
    var 添加 = {};
    if (!目标.立绘照明 && 照明) 添加.立绘照明 = cloneConfig(照明);
    if (!hasOwn.call(目标, '暗场') && 条.暗场 === true && !只用地点默认) 添加.暗场 = true;
    if (!hasOwn.call(目标, '环境标签') && 列值(条.环境标签).length) 添加.环境标签 = 条.环境标签.slice();
    Object.assign(目标, 添加);
    return Object.keys(添加).length > 0;
  }

  function 条目可用(条) {
    return !!条 && 条.类别 === '背景' && 文值(条.id) && (文值(条.名称) || 文值(条.场景));
  }

  function 分组内置背景(素材) {
    var groups = [], index = Object.create(null);
    列值(素材).forEach(function (条) {
      if (!条目可用(条)) return;
      var key = 文值(条.地点ID) || ('scene:' + 文值(条.场景 || 条.名称));
      var group = index['$' + key];
      if (!group) {
        group = {
          key: key,
          场景: 文值(条.场景) || 文值(条.名称).split('·')[0],
          地点ID: 文值(条.地点ID),
          室内: false,
          条目: [],
          别名: []
        };
        index['$' + key] = group;
        groups.push(group);
      }
      group.条目.push(条);
      if (条.室内 === true) group.室内 = true;
      列值(条.别名).forEach(function (alias) {
        var text = 文值(alias);
        if (text && group.别名.indexOf(text) < 0) group.别名.push(text);
      });
    });
    groups.sort(function (a, b) {
      return a.场景 < b.场景 ? -1 : a.场景 > b.场景 ? 1 : 0;
    });
    return groups;
  }

  function 规则条件(rule) {
    var times = 去重值(列值(rule && rule.时段).map(规范时段值).filter(function (x) {
      return x && x !== '不限';
    })).sort();
    var weather = 去重值(列值(rule && rule.天气).map(规范天气值).filter(function (x) {
      return x && x !== '不限';
    })).sort();
    var season = 规范季节值(rule && rule.季节);
    return { 时段键: times.join('|'), 天气: weather, 季节: season };
  }

  function 规则条件键(rule) {
    var 条件 = 规则条件(rule);
    return 条件.时段键 + '#' + 条件.天气.join('|') + '#' + 条件.季节;
  }

  function 覆盖规则条件(已有, 候选) {
    if (已有.时段键 !== 候选.时段键 || 已有.季节 !== 候选.季节) return false;
    if (!候选.天气.length) return !已有.天气.length;
    return 候选.天气.every(function (天气) { return 已有.天气.indexOf(天气) >= 0; });
  }

  function 规则代号(rule) {
    var material = rule && rule.素材;
    return material && typeof material === 'object' && !Array.isArray(material)
      ? 文值(material.代号) : '';
  }

  function 地点容器(cfg) {
    if (Array.isArray(cfg.地点)) return cfg.地点;
    if (cfg.地点 && typeof cfg.地点 === 'object') return cfg.地点;
    cfg.地点 = [];
    return cfg.地点;
  }

  function 地点列表(cfg) {
    var container = 地点容器(cfg);
    if (Array.isArray(container)) return container;
    return Object.keys(container).map(function (key) { return container[key]; });
  }

  function 地点已用id(cfg) {
    var used = Object.create(null), container = 地点容器(cfg);
    Object.keys(container).forEach(function (key) { used['$' + key] = true; });
    地点列表(cfg).forEach(function (location) {
      if (location && location.id !== undefined && location.id !== null) used['$' + String(location.id)] = true;
    });
    return used;
  }

  function 加地点(cfg, location) {
    var container = 地点容器(cfg);
    if (Array.isArray(container)) container.push(location);
    else container[location.id] = location;
  }

  function 找目标地点(cfg, group) {
    var names = [group.场景];
    列值(group.别名).forEach(function (alias) { names.push(alias); });
    列值(group.条目).forEach(function (item) { names.push(item.名称); });
    var nameKeys = Object.create(null);
    names.forEach(function (name) {
      var key = 归一键值(name);
      if (key) nameKeys['$' + key] = true;
    });
    var byId = null, exact = [];
    地点列表(cfg).forEach(function (location) {
      if (!location || typeof location !== 'object') return;
      if (group.地点ID && String(location.id) === group.地点ID) byId = location;
      var words = [location.名称].concat(列值(location.别名));
      var hit = words.some(function (word) {
        var key = 归一键值(word);
        return !!key && !!nameKeys['$' + key];
      });
      if (hit) exact.push(location);
    });
    if (byId) return byId;
    if (/^loc_g17_(ordinary|sakura)_path_/.test(group.地点ID)) return null;
    if (exact.length === 1) return exact[0];
    var named = exact.filter(function (location) {
      return 归一键值(location.名称) === 归一键值(group.场景);
    });
    return named.length === 1 ? named[0] : null;
  }

  function 新地点id(cfg, group) {
    var used = 地点已用id(cfg), base = 文值(group.地点ID);
    if (!base || base === '__proto__' || base === 'prototype' || base === 'constructor' ||
        !/^[A-Za-z0-9._\u3400-\u9fff-]+$/.test(base)) {
      base = 'loc_' + 文值(group.场景).replace(/[^A-Za-z0-9_\u3400-\u9fff-]+/g, '_').replace(/^_+|_+$/g, '');
      if (!base || base === 'loc_') base = 'loc_builtin';
    }
    var id = base, sequence = 2;
    while (used['$' + id] || id === '__proto__' || id === 'prototype' || id === 'constructor') {
      id = base + '_' + sequence++;
    }
    return id;
  }

  function 别名冲突(location, word, cfg, extraKeys) {
    var key = 归一键值(word);
    if (!key) return true;
    if (extraKeys && extraKeys['$' + key]) return true;
    var locations = 地点列表(cfg);
    for (var i = 0; i < locations.length; i++) {
      var other = locations[i];
      if (!other || other === location) continue;
      var words = [other.名称].concat(列值(other.别名));
      for (var j = 0; j < words.length; j++) {
        if (归一键值(words[j]) === key) return true;
      }
    }
    return false;
  }

  function 并入内置地点(cfg, group, imported, options) {
    options = options && typeof options === 'object' ? options : {};
    var result = {
      location: null,
      新建地点: false,
      默认素材: false,
      新增规则: 0,
      跳过规则: 0,
      新增别名: 0,
      跳过别名: 0,
      新增别名列表: [],
      接受室外天气: false,
      室内天气跳过: 0
    };
    var usable = [];
    列值(imported).forEach(function (record) {
      if (!record || !record.条目 || !文值(record.code)) return;
      if (!条目可用(record.条目)) return;
      usable.push({ 条: record.条目, code: 文值(record.code) });
    });
    if (!usable.length) return result;

    var location = 找目标地点(cfg, group);
    if (!location) {
      location = {
        id: 新地点id(cfg, group),
        名称: group.场景 || '内置地点',
        别名: [],
        禁用: false,
        自动: true,
        默认素材: null,
        规则: []
      };
      if (group.室内 === true) location.室内 = true;
      加地点(cfg, location);
      result.新建地点 = true;
    }
    result.location = location;
    if (typeof location.室内 !== 'boolean') location.室内 = group.室内 === true;
    if (!Array.isArray(location.规则)) location.规则 = [];

    var extraKeys = Object.create(null);
    列值(options.占用别名).forEach(function (word) {
      var key = 归一键值(word);
      if (key) extraKeys['$' + key] = true;
    });

    var specialIndoorCount = group.室内 === true ? usable.filter(function (record) {
      return !条目是默认(record.条) && 条目天气(record.条).length > 0;
    }).length : 0;
    if (specialIndoorCount && location.接受室外天气 !== true) {
      if (location.接受室外天气 === false) {
        result.室内天气跳过 = specialIndoorCount;
      } else {
        location.接受室外天气 = true;
        result.接受室外天气 = true;
      }
    }

    var defaultCandidate = usable.filter(function (record) {
      return 条目是默认(record.条);
    })[0] || usable[0];
    if (options.保护默认素材 !== true && !location.默认素材 && defaultCandidate) {
      location.默认素材 = { 代号: defaultCandidate.code };
      result.默认素材 = true;
    }
    if (options.保护默认素材 !== true && defaultCandidate && existingCode(location.默认素材) === defaultCandidate.code) {
      补内置场景环境(location, defaultCandidate.条, '整组');
    } else if (!location.立绘照明 && defaultCandidate?.条.地点默认照明) {
      location.立绘照明 = cloneConfig(defaultCandidate.条.地点默认照明);
    }

    function 原规则ID(条) {
      return 'rule_' + String(location.id || 'builtin').replace(/[^A-Za-z0-9_\u3400-\u9fff-]+/g, '_') +
        '_' + String(条.槽 || 'variant').replace(/[^A-Za-z0-9_\u3400-\u9fff-]+/g, '_');
    }
    usable.forEach(function (record) {
      var times = 条目时段(record.条);
      if (times.length !== 1 || times[0] !== '日落') return;
      var previousId = 原规则ID(record.条);
      var conditions = { 时段: ['黄昏'], 天气: 条目天气(record.条), 季节: 条目季节(record.条) };
      // 只修正曾由旧整组入口折叠的同一内置素材绑定。
      var previous = location.规则.find(function (rule) {
        return rule?.id === previousId && 规则代号(rule) === record.code && 规则条件键(rule) === 规则条件键(conditions);
      });
      if (previous) previous.时段 = times;
    });

    var usedConditions = [], usedCodes = Object.create(null), usedIds = Object.create(null);
    列值(cfg.规则).forEach(function (rule) {
      if (rule && rule.id !== undefined && rule.id !== null) usedIds['$' + String(rule.id)] = true;
    });
    列值(cfg.绑定).forEach(function (binding) {
      if (binding && binding.id !== undefined && binding.id !== null) usedIds['$' + String(binding.id)] = true;
    });
    location.规则.forEach(function (rule) {
      if (!rule || typeof rule !== 'object') return;
      usedConditions.push(规则条件(rule));
      var code = 规则代号(rule);
      if (code) usedCodes['$' + code] = true;
      if (rule.id !== undefined && rule.id !== null) usedIds['$' + String(rule.id)] = true;
    });

    var ruleRecords = usable.flatMap(function (record) {
      var extra = 列值(record.条.绑定?.附加规则).filter(function (rule) {
        return rule && 规范季节值(rule.季节) && 列值(rule.时段).length &&
          列值(rule.天气).length && /^[A-Za-z0-9_\u3400-\u9fff-]{1,80}$/.test(文值(rule.规则id));
      });
      // 显式增加精确槽，同一图片仍只导入一次，也继续保留原通用规则。
      var times = 条目时段(record.条);
      var original = record.条.保留无时段天气 === true && times.length === 1 && times[0] === '黄昏'
        ? [Object.assign({}, record, { 时段: [] }), Object.assign({}, record, { 时段: times, 黄昏规则: true })]
        : [record];
      return original.concat(extra.map(function (rule) {
        var 条 = Object.assign({}, record.条, {
          默认: false, 槽: rule.规则id, 时段: rule.时段, 天气: rule.天气, 季节: rule.季节,
          条件: { 时段: rule.时段, 天气: rule.天气, 季节: [rule.季节] },
          绑定: { 规则id: rule.规则id, 规则优先级: rule.规则优先级 }
        });
        if (rule.立绘照明) 条.立绘照明 = rule.立绘照明;
        return { 条: 条, code: record.code };
      }));
    });
    ruleRecords.forEach(function (record) {
      var times = record.时段 || 条目时段(record.条);
      var weather = 条目天气(record.条);
      var season = 条目季节(record.条);
      var isDefault = 条目是默认(record.条);
      if (group.室内 === true && isDefault && !times.length) return;
      if (group.室内 === true && weather.length && location.接受室外天气 !== true) return;
      if (isDefault && !times.length && !weather.length && !season) return;
      var conditions = { 时段键: times.slice().sort().join('|'), 天气: weather, 季节: season };
      if (usedConditions.some(function (current) { return 覆盖规则条件(current, conditions); })) {
        var exactKey = 规则条件键({ 时段: times, 天气: weather, 季节: season });
        var previous = location.规则.find(function (rule) {
          return 规则代号(rule) === record.code && 规则条件键(rule) === exactKey;
        });
        if (previous) 补内置场景环境(previous, record.条);
        result.跳过规则++;
        return;
      }
      if (usedCodes['$' + record.code] && !times.length && !weather.length && !season) {
        result.跳过规则++;
        return;
      }
      var directoryId = 文值(record.条.绑定?.规则id);
      var baseId = directoryId !== 'default' && /^[A-Za-z0-9_\u3400-\u9fff-]{1,80}$/.test(directoryId)
        ? directoryId : 原规则ID(record.条);
      if (record.黄昏规则) baseId += '_dusk';
      var id = baseId, sequence = 2;
      while (usedIds['$' + id]) id = baseId + '_' + sequence++;
      var rule = {
        id: id,
        时段: times,
        天气: weather,
        条件: null,
        素材: { 代号: record.code },
        优先级: Number.isFinite(record.条.绑定?.规则优先级) ? record.条.绑定.规则优先级 : (times.length ? 10 : 0),
        锁定: null,
        回退: null,
        取景: '默认',
        返回地点: ''
      };
      if (season) rule.季节 = season;
      if (record.条.允许日落补黄昏 === true && times.length === 1 && times[0] === '日落' && season) rule.允许日落补黄昏 = true;
      补内置场景环境(rule, record.条);
      usedIds['$' + id] = true;
      usedConditions.push(conditions);
      usedCodes['$' + record.code] = true;
      location.规则.push(rule);
      result.新增规则++;
    });

    if (!Array.isArray(location.别名)) location.别名 = [];
    var existingKeys = Object.create(null);
    location.别名.forEach(function (word) {
      var key = 归一键值(word);
      if (key) existingKeys['$' + key] = true;
    });
    列值(options.现有别名).forEach(function (word) {
      var key = 归一键值(word);
      if (key) existingKeys['$' + key] = true;
    });
    var candidates = [group.场景];
    group.条目.forEach(function (item) {
      candidates.push(item.名称);
      列值(item.别名).forEach(function (alias) { candidates.push(alias); });
    });
    去重值(candidates).forEach(function (word) {
      word = 文值(word);
      if (!word || 内置通用别名[word] || /^#/.test(word) ||
          /\.(png|jpe?g|webp|gif)$/i.test(word) || /^[A-Za-z0-9_-]+$/.test(word)) return;
      var key = 归一键值(word);
      if (!key || key === 归一键值(location.名称)) return;
      if (existingKeys['$' + key]) {
        result.跳过别名++;
        return;
      }
      if (别名冲突(location, word, cfg, extraKeys)) {
        result.跳过别名++;
        return;
      }
      existingKeys['$' + key] = true;
      location.别名.push(word);
      result.新增别名列表.push(word);
      result.新增别名++;
    });
    return result;
  }

  window.场景一键加入工具 = {
    分组内置背景: 分组内置背景,
    并入内置地点: 并入内置地点,
    规则条件键: 规则条件键
  };

  function previewText(value) {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) return value.map(previewText).filter(Boolean).join('、');
    if (typeof value === 'object') {
      if (value.话 !== undefined && value.话 !== value) {
        var problemText = previewText(value.话);
        if (problemText) {
          var problemLevel = value.级别 === undefined || value.级别 === value ? '' : previewText(value.级别);
          return (problemLevel ? problemLevel + '：' : '') + problemText;
        }
      }
      var keys = ['名称', '地点', '地点ID', '代号', '地址', 'code', 'url', 'id'];
      for (var i = 0; i < keys.length; i++) {
        if (value[keys[i]] !== undefined && value[keys[i]] !== value) {
          var text = previewText(value[keys[i]]);
          if (text) return text;
        }
      }
      try { return JSON.stringify(value); } catch (error) { return String(value); }
    }
    return String(value);
  }

  function previewMaterial(decision) {
    if (!decision || typeof decision !== 'object') return null;
    var text = '';
    var keys = ['代号', '名称'];
    for (var i = 0; i < keys.length; i++) {
      text = previewText(decision[keys[i]]);
      if (text) break;
    }
    if (!text) {
      var fallbackKeys = ['背景素材', '素材', '图片'];
      for (var j = 0; j < fallbackKeys.length; j++) {
        text = previewText(decision[fallbackKeys[j]]);
        if (text) break;
      }
    }
    var address = decision.地址 === undefined || decision.地址 === null ? '' : String(decision.地址).trim();
    if (!text) text = address;
    if (!text && !address) return null;
    return { text: text, address: address };
  }

  function appendPreviewLine(parent, label, value) {
    var text = previewText(value);
    if (!text) return;
    var line = element('p');
    var strong = element('strong', label + '：');
    line.appendChild(strong);
    line.appendChild(document.createTextNode(text));
    parent.appendChild(line);
  }

  function appendPreviewBranches(parent, title, branches, formatBranch) {
    if (!Array.isArray(branches) || !branches.length) return;
    var box = element('div', title + '（' + branches.length + ' 项）');
    box.className = 'gal-scene-preview__branches';
    var list = element('ul');
    branches.forEach(function (branch) {
      var text = typeof formatBranch === 'function' ? formatBranch(branch) : previewText(branch);
      if (!text) return;
      var item = element('li', text);
      list.appendChild(item);
    });
    if (!list.childNodes.length) return;
    box.appendChild(list);
    parent.appendChild(box);
  }

  function formatTieBranch(branch) {
    if (!branch || typeof branch !== 'object' || Array.isArray(branch)) return previewText(branch);
    var parts = [];
    if (branch.类型 !== undefined) parts.push('类型：' + previewText(branch.类型));
    if (branch.总数 !== undefined) parts.push('总数：' + previewText(branch.总数));
    if (branch.序号 !== undefined) parts.push('序号：' + previewText(branch.序号));
    return parts.length ? parts.join(' · ') : previewText(branch);
  }

  function formatImageMatchCandidate(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return previewText(candidate);
    var parts = [];
    if (candidate.代号) parts.push('代号：' + previewText(candidate.代号));
    if (candidate.地址) parts.push('地址：' + previewText(candidate.地址));
    if (candidate.规则ID) parts.push('规则：' + previewText(candidate.规则ID));
    return parts.length ? parts.join(' · ') : previewText(candidate);
  }

  function renderPreviewResult(resultBox, response) {
    resultBox.textContent = '';
    resultBox.classList.add('gal-scene-preview__result--filled');
    var title = element('h4', '预览结果（只读，未保存）');
    resultBox.appendChild(title);
    var meta = [];
    if (response.节点 !== undefined && response.节点 !== null) meta.push('节点：' + previewText(response.节点));
    if (response.决策次数 !== undefined) meta.push('决策次数：' + previewText(response.决策次数));
    if (meta.length) {
      var metaLine = element('p', meta.join(' · '));
      metaLine.className = 'gal-scene-preview__muted';
      resultBox.appendChild(metaLine);
    }

    var problems = response.配置问题;
    if (problems && (!Array.isArray(problems) || problems.length)) {
      var problemBox = element('div');
      problemBox.className = 'gal-scene-preview__problem';
      appendPreviewLine(problemBox, '配置问题', problems);
      resultBox.appendChild(problemBox);
    }

    if (response.截断) {
      var truncated = element('p', '部分结果：分支较多，只展开前 64 次，不能据此确定最终使用哪张图。');
      truncated.className = 'gal-scene-preview__notice';
      resultBox.appendChild(truncated);
    }

    var candidates = Array.isArray(response.候选) ? response.候选 : [];
    if (!candidates.length) {
      var empty = element('p', '无匹配：没有返回候选。请检查地点叫法、规则与默认背景；旧图处理方式以实际决策为准。');
      empty.className = 'gal-scene-preview__notice';
      resultBox.appendChild(empty);
      return;
    }

    if (candidates.length > 1) {
      var tied = element('p', '并列：以下 ' + candidates.length + ' 个结果会进入抽选，并非已经固定选用其中一张。');
      tied.className = 'gal-scene-preview__notice';
      resultBox.appendChild(tied);
    }

    candidates.forEach(function (candidate, index) {
      candidate = candidate && typeof candidate === 'object' ? candidate : {};
      var decision = candidate.决策 && typeof candidate.决策 === 'object' ? candidate.决策 : {};
      var locationMatch = candidate.地点匹配 && typeof candidate.地点匹配 === 'object' ? candidate.地点匹配 : null;
      var imageMatch = candidate.选图匹配 && typeof candidate.选图匹配 === 'object' ? candidate.选图匹配 : null;
      var card = element('article');
      card.className = 'gal-scene-preview__candidate';
      var placeName = decision.名称 || decision.地点 || (locationMatch && locationMatch.层级) || decision.地点ID;
      var heading = candidates.length > 1 ? '并列 ' + (index + 1) : '候选结果';
      if (placeName) heading += '：' + previewText(placeName);
      card.appendChild(element('h5', heading));

      var way = previewText(decision.方式);
      var material = previewMaterial(decision);
      var noMatch = !material && !way;
      if (way.indexOf('借') >= 0) {
        appendPreviewLine(card, '借图', way + (material ? '，使用 ' + material.text : ''));
      } else if (material) {
        appendPreviewLine(card, candidates.length > 1 ? '候选图片' : '命中图片', material.text + (way ? '（' + way + '）' : ''));
      } else if (way) {
        appendPreviewLine(card, '结果', way + '；没有新命中图片');
      } else if (noMatch) {
        appendPreviewLine(card, '无匹配', '没有命中图片');
      }
      if (material && material.address) {
        var image = element('img');
        image.className = 'gal-scene-preview__image';
        image.src = material.address;
        image.alt = '试匹配背景：' + material.text;
        image.loading = 'lazy';
        card.appendChild(image);
      }
      var locationDetails = [];
      if (decision.地点ID !== undefined && decision.地点ID !== null && decision.地点ID !== '') locationDetails.push('ID：' + previewText(decision.地点ID));
      var locationName = previewText(decision.地点);
      if (locationName) locationDetails.push('名称：' + locationName);
      appendPreviewLine(card, '地点', locationDetails.join('，'));
      appendPreviewLine(card, '规则', decision.规则ID);
      var lighting = decision.立绘照明;
      if (lighting && Number.isFinite(lighting.倍率)) {
        appendPreviewLine(card, '立绘照明', lighting.方案 + ' · ' + lighting.倍率.toFixed(2) + '（' + lighting.来源 + '）');
        var portrait = 列值(window.媒体库?.清单?.条目).find(function (entry) {
          return entry?.类别 === '立绘' && /^media\//.test(entry.文件 || '');
        });
        if (portrait && typeof window.mediaSrc === 'function') {
          var sample = element('img');
          sample.src = window.mediaSrc(portrait.文件);
          sample.alt = '照明预览：' + (portrait.名称 || portrait.code);
          sample.loading = 'lazy';
          sample.style.cssText = 'display:block;max-width:120px;max-height:150px;object-fit:contain;margin:6px 0';
          sample.style.filter = 'brightness(' + lighting.倍率 + ')';
          card.appendChild(sample);
        }
      }
      appendPreviewLine(card, '环境标签', decision.环境标签);
      appendPreviewLine(card, '原因', decision.原因);
      appendPreviewLine(card, '问题', decision.问题);

      if (locationMatch) {
        appendPreviewLine(card, '地点匹配', locationMatch.层级);
        appendPreviewBranches(card, '该档地点候选', locationMatch.候选);
      }

      appendPreviewBranches(card, '并列（实际进入抽选）', candidate.并列, formatTieBranch);

      if (imageMatch) {
        var scoreParts = [];
        if (imageMatch.匹配分数 !== undefined) scoreParts.push('匹配分数 ' + previewText(imageMatch.匹配分数));
        if (imageMatch.分数 !== undefined) scoreParts.push('匹配分数 ' + previewText(imageMatch.分数));
        if (imageMatch.作者优先级 !== undefined) scoreParts.push('作者优先级 ' + previewText(imageMatch.作者优先级));
        if (imageMatch.维持当前 !== undefined) scoreParts.push(imageMatch.维持当前 ? '维持当前图' : '不维持当前图');
        if (scoreParts.length) appendPreviewLine(card, '选图匹配', scoreParts.join(' · '));
        appendPreviewBranches(card, '去重候选', imageMatch.候选, formatImageMatchCandidate);
      }
      resultBox.appendChild(card);
    });
  }

  function previewConfigSnapshot(cfg, records) {
    var copy = cloneConfig(cfg);
    var copiedRecords = collectLocations(copy);
    records.forEach(function (record, index) {
      var copied = copiedRecords[index];
      if (!copied) return;
      var location = copied.location;
      var code = record.draft.code.trim();
      location.名称 = record.draft.name;
      location.别名 = parseAliases(record.draft.aliases);
      if (code || record.hasCode) {
        if (location.默认素材 && typeof location.默认素材 === 'object' && !Array.isArray(location.默认素材)) {
          location.默认素材.代号 = code;
        } else {
          location.默认素材 = { 代号: code };
        }
      }
    });
    return copy;
  }

  function buildPreviewSection(store, cfg, projectAtOpen, vaultAtOpen, nodeId, records, syncCurrentDraft, applyRuleDefaults) {
    var section = element('section');
    section.className = 'gal-scene-preview';
    section.setAttribute('aria-labelledby', 'scene-preview-title-' + dialogSequence);
    var headingRow = element('div');
    headingRow.className = 'gal-scene-preview__head';
    var heading = element('h3', '试匹配');
    heading.id = 'scene-preview-title-' + dialogSequence;
    headingRow.appendChild(heading);
    var runButton = element('button', '试匹配');
    runButton.type = 'button';
    runButton.className = 'gal-scene-preview__run';
    headingRow.appendChild(runButton);
    section.appendChild(headingRow);
    var intro = element('p', '用当前卡、导图和面板里的未保存配置试算；不会保存试填内容，也不会改动玩家状态。打开面板时不会自动请求。');
    intro.className = 'gal-scene-preview__muted';
    section.appendChild(intro);

    var grid = element('div');
    grid.className = 'gal-scene-preview__grid';
    section.appendChild(grid);
    var locationInput = element('input');
    locationInput.type = 'text';
    locationInput.id = 'scene-preview-location-' + dialogSequence;
    locationInput.autocomplete = 'off';
    locationInput.placeholder = '例如：小雨中的音乐教室';
    var locationList = element('datalist');
    locationList.id = 'scene-preview-locations-' + dialogSequence;
    records.forEach(function (record) {
      var values = [record.draft.name].concat(parseAliases(record.draft.aliases));
      values.forEach(function (value) {
        if (!value) return;
        var option = element('option');
        option.value = value;
        locationList.appendChild(option);
      });
    });
    locationInput.setAttribute('list', locationList.id);
    section.appendChild(locationList);
    grid.appendChild(field('地点（可直接试常用叫法）', locationInput));

    function makeSelect(label, id, values) {
      var select = element('select');
      select.id = id;
      var emptyOption = element('option', '（不指定）');
      emptyOption.value = '';
      select.appendChild(emptyOption);
      var seen = Object.create(null);
      values.forEach(function (value) {
        var text = previewText(value).trim();
        if (!text || text === '基础' || seen['$' + text]) return;
        seen['$' + text] = true;
        var option = element('option', text);
        option.value = text;
        select.appendChild(option);
      });
      grid.appendChild(field(label, select));
      return select;
    }

    var configuredWeather = window.自动背景配置 && Array.isArray(window.自动背景配置.天气表)
      ? window.自动背景配置.天气表 : [];
    var weatherSelect = makeSelect('天气（可选）', 'scene-preview-weather-' + dialogSequence,
      configuredWeather.concat(['晴', '阴', '小雨', '大雨', '雪', '雾']));
    var seasonSelect = makeSelect('季节（可选）', 'scene-preview-season-' + dialogSequence, ['春', '夏', '秋', '冬']);
    var periodSelect = makeSelect('时段（可选）', 'scene-preview-period-' + dialogSequence,
      window.自动背景配置?.时段表 || 内置时段表);
    var hasPreview = false;
    var neutralPreview = appendSceneCheckbox(grid, '预览原色', false, function () {
      if (hasPreview) runPreview();
    });

    var nodeOptions = [];
    if (window.STORY && window.STORY.图 && Array.isArray(window.STORY.图.节点)) nodeOptions = window.STORY.图.节点;
    var nodeSelect = element('select');
    nodeSelect.id = 'scene-preview-node-' + dialogSequence;
    var startOption = element('option', '导图起点（默认）');
    startOption.value = '';
    nodeSelect.appendChild(startOption);
    nodeOptions.forEach(function (node) {
      if (!node || node.id === undefined || node.id === null || !String(node.id).trim()) return;
      var option = element('option');
      option.value = String(node.id);
      option.textContent = previewText(node.标题 || node.名称 || node.id) + '（' + String(node.id) + '）';
      nodeSelect.appendChild(option);
    });
    if (nodeId !== undefined && nodeId !== null && nodeId !== '') {
      var wanted = String(nodeId);
      var found = Array.prototype.some.call(nodeSelect.options, function (option) { return option.value === wanted; });
      if (!found) {
        var currentOption = element('option', '当前节点（' + wanted + '）');
        currentOption.value = wanted;
        nodeSelect.appendChild(currentOption);
      }
      nodeSelect.value = wanted;
    }
    grid.appendChild(field('节点基线', nodeSelect, '默认读取正式保存导图的起点；也可选择当前导图节点。'));

    var resultBox = element('div', '填写条件后点击「试匹配」。结果只在这里显示，不会写入地点、卡配置或玩家变量。');
    resultBox.className = 'gal-scene-preview__result';
    resultBox.setAttribute('role', 'status');
    resultBox.setAttribute('aria-live', 'polite');
    section.appendChild(resultBox);
    var previewing = false;

    async function runPreview() {
      if (previewing) return;
      resultBox.classList.remove('gal-scene-preview__result--error');
      if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
        resultBox.textContent = '试匹配失败：工程或仓已切换，请关闭面板后重新打开。';
        resultBox.classList.add('gal-scene-preview__result--error');
        return;
      }
      if (typeof store.预览自动背景 !== 'function') {
        resultBox.textContent = '试匹配不可用：STORE.预览自动背景 尚未加载。';
        resultBox.classList.add('gal-scene-preview__result--error');
        return;
      }
      syncCurrentDraft();
      var happened = {};
      var location = locationInput.value.trim();
      if (location) happened.地点 = location;
      if (weatherSelect.value) happened.天气 = weatherSelect.value;
      if (seasonSelect.value) happened.季节 = seasonSelect.value;
      if (periodSelect.value) happened.时段 = periodSelect.value;
      previewing = true;
      runButton.disabled = true;
      neutralPreview.disabled = true;
      runButton.textContent = '匹配中…';
      resultBox.classList.remove('gal-scene-preview__result--filled');
      resultBox.textContent = '正在按未保存配置试算，不会保存或改动游玩状态…';
      try {
        await applyRuleDefaults();
        var options = { 配置: previewConfigSnapshot(cfg, records), 已发生: happened };
        if (nodeSelect.value) options.节点 = nodeSelect.value;
        if (neutralPreview.checked) options.预览原色 = true;
        var response = await Promise.resolve(store.预览自动背景(options));
        if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
          throw new Error('工程或仓已切换，本次结果已丢弃。');
        }
        if (!response || typeof response !== 'object') throw new Error('预览接口没有返回有效结果。');
        if (response.ok === false) throw new Error(previewText(response.配置问题 || response.错误 || response.message) || '预览失败。');
        renderPreviewResult(resultBox, response);
        hasPreview = true;
      } catch (error) {
        resultBox.textContent = '试匹配失败：' + (error && error.message ? error.message : String(error));
        resultBox.classList.add('gal-scene-preview__result--error');
      } finally {
        previewing = false;
        runButton.disabled = false;
        neutralPreview.disabled = false;
        runButton.textContent = '试匹配';
      }
    }
    runButton.addEventListener('click', runPreview);
    return section;
  }

  function buildDialog(store, cfg, projectAtOpen, vaultAtOpen, nodeId) {
    var records = collectLocations(cfg);
    var currentRecord = null;
    var saving = false;
    var prefix = 'scene-weather-' + (++dialogSequence) + '-';

    var dialog = element('dialog');
    dialog.setAttribute('aria-labelledby', prefix + 'title');
    dialog.style.boxSizing = 'border-box';
    dialog.style.width = 'min(720px, calc(100vw - 32px))';
    dialog.style.maxWidth = '720px';
    dialog.style.maxHeight = '86vh';
    dialog.style.overflow = 'auto';
    dialog.style.padding = '0';
    dialog.style.color = '#222';

    var content = element('div');
    content.style.padding = '20px';
    dialog.appendChild(content);

    var title = element('h2', '场景与天气');
    title.id = prefix + 'title';
    title.style.margin = '0 0 8px';
    content.appendChild(title);

    var enabledBox = element('div');
    enabledBox.style.margin = '0 0 12px';
    var enabledLabel = element('label');
    enabledLabel.htmlFor = prefix + 'enabled';
    var enabledInput = element('input');
    enabledInput.id = prefix + 'enabled';
    enabledInput.type = 'checkbox';
    enabledInput.checked = cfg.启用 === true;
    enabledInput.style.marginRight = '7px';
    enabledInput.addEventListener('change', function () {
      cfg.启用 = enabledInput.checked;
    });
    enabledLabel.appendChild(enabledInput);
    enabledLabel.appendChild(document.createTextNode('启用自动换景'));
    enabledBox.appendChild(enabledLabel);
    content.appendChild(enabledBox);
    appendSceneCheckbox(content, '关闭立绘场景照明（整卡）', cfg.关闭立绘场景照明 === true, function (checked) {
      if (checked) cfg.关闭立绘场景照明 = true;
      else delete cfg.关闭立绘场景照明;
    });

    var strictBox = element('div');
    strictBox.style.margin = '0 0 12px';
    var strictLabel = element('label');
    strictLabel.htmlFor = prefix + 'strict-location';
    var strictInput = element('input');
    strictInput.id = prefix + 'strict-location';
    strictInput.type = 'checkbox';
    strictInput.checked = cfg.仅确认地点 === true;
    strictInput.style.marginRight = '7px';
    strictInput.addEventListener('change', function () {
      if (strictInput.checked) cfg.仅确认地点 = true;
      else delete cfg.仅确认地点;
    });
    strictLabel.appendChild(strictInput);
    strictLabel.appendChild(document.createTextNode('严格换景：只承认已确认的地点与季节'));
    strictBox.appendChild(strictLabel);
    var strictHelp = element('p', '旧工程保持原值；新工程首次添加地点时自动开启。开启后同节点没有已确认地点就保持当前地点。');
    strictHelp.style.margin = '5px 0 0';
    strictHelp.style.color = '#555';
    strictHelp.style.fontSize = '13px';
    strictBox.appendChild(strictHelp);
    content.appendChild(strictBox);

    var context = element('p');
    context.textContent = nodeId === undefined || nodeId === null || nodeId === ''
      ? '编辑已登记地点的名称、别名、默认背景代号、时段和天气背景；节点规则与节点绑定不在此面板修改。'
      : '当前节点：' + String(nodeId) + '。这儿可以选择本节点进入时的地点、时段、天气与锁定，普通素材中心入口仍只显示地点及规则。';
    context.style.margin = '0 0 14px';
    context.style.color = '#555';
    content.appendChild(context);

    var errorBox = element('p');
    errorBox.setAttribute('role', 'alert');
    errorBox.hidden = true;
    errorBox.style.whiteSpace = 'pre-wrap';
    errorBox.style.color = '#a40000';
    errorBox.style.background = '#fff0f0';
    errorBox.style.padding = '9px';
    errorBox.style.border = '1px solid #d99';
    content.appendChild(errorBox);

    var locationSelect = element('select');
    locationSelect.id = prefix + 'location';
    locationSelect.size = Math.max(2, Math.min(8, records.length));
    locationSelect.style.marginBottom = '4px';
    records.forEach(function (record, index) {
      var option = element('option');
      option.value = String(index);
      var id = record.location.id;
      option.textContent = recordName(record) + (id !== undefined && id !== null ? '（' + String(id) + '）' : '');
      locationSelect.appendChild(option);
    });
    if (!records.length) {
      var emptyOption = element('option', '（暂无已登记地点）');
      emptyOption.disabled = true;
      emptyOption.selected = true;
      locationSelect.appendChild(emptyOption);
      locationSelect.disabled = true;
    }
    var locationField = field('已登记地点', locationSelect, '选择地点后再编辑；切换地点不会丢失尚未保存的草稿。');
    content.appendChild(locationField);

    var idInput = element('input');
    idInput.id = prefix + 'id';
    idInput.type = 'text';
    idInput.readOnly = true;
    idInput.style.background = '#f4f4f4';
    content.appendChild(field('地点 ID（不可编辑）', idInput));

    var nameInput = element('input');
    nameInput.id = prefix + 'name';
    nameInput.type = 'text';
    nameInput.autocomplete = 'off';
    content.appendChild(field('地点名字', nameInput));

    var aliasInput = element('textarea');
    aliasInput.id = prefix + 'aliases';
    aliasInput.rows = 3;
    aliasInput.autocomplete = 'off';
    aliasInput.placeholder = '音乐教室\n琴房\n音教';
    aliasInput.style.resize = 'vertical';
    content.appendChild(field('地点别名／常用叫法', aliasInput,
      '每行输入一个，逗号分隔也可以。选择“常用名与别名匹配”时使用这些叫法。'));
    var parentInput = element('select');
    parentInput.id = prefix + 'parent-location';
    content.appendChild(field('所属大地点', parentInput,
      '留空为独立大地点；具体地点选择所属大地点。先认大地点名称/别名，再认同类前缀；未知前缀用大地点整组背景。短地名建议2–8字，登记长专名照原名。'));
    var locationEnvironment = element('section');
    locationEnvironment.style.marginTop = '14px';
    content.appendChild(locationEnvironment);
    function renderLocationEnvironment(record) {
      locationEnvironment.textContent = '';
      if (record) renderSceneEnvironment(locationEnvironment, record.location, false);
    }
    parentInput.addEventListener('change', function () {
      if (!currentRecord) return;
      if (parentInput.value) currentRecord.location.大类地点 = parentInput.value;
      else {
        delete currentRecord.location.大类地点;
        delete currentRecord.location.继承父地点照明;
        delete currentRecord.location.继承父地点环境标签;
      }
      renderLocationEnvironment(currentRecord);
    });
    function renderParent(record) {
      parentInput.textContent = '';
      var empty = element('option', '（独立大地点）');
      empty.value = ''; parentInput.appendChild(empty);
      var hasChildren = record && records.some(function (r) { return r.location.大类地点 === record.location.id; });
      records.forEach(function (r) {
        if (!record || hasChildren || r === record || r.location.大类地点 || !r.location.id) return;
        var option = element('option', recordName(r));
        option.value = r.location.id; parentInput.appendChild(option);
      });
      var parent = record && record.location.大类地点 || '';
      if (parent && !Array.from(parentInput.options).some(function (o) { return o.value === parent; })) {
        var invalid = element('option', '需修正的大地点：' + parent);
        invalid.value = parent; invalid.disabled = true; parentInput.appendChild(invalid);
      }
      parentInput.value = parent;
      parentInput.disabled = !record;
    }
    var aliasConflictBox = element('div');
    aliasConflictBox.hidden = true;
    aliasConflictBox.setAttribute('role', 'status');
    aliasConflictBox.style.whiteSpace = 'pre-line';
    aliasConflictBox.style.color = '#9a3412';
    aliasConflictBox.style.marginTop = '6px';
    content.appendChild(aliasConflictBox);
    refreshAliasConflicts();
    var fuzzyOnlyNote = element('p', '地点使用“常用名与别名匹配”时生效；精确匹配只认登记名。');
    fuzzyOnlyNote.className = 'gal-scene-fuzzy-note';
    content.appendChild(fuzzyOnlyNote);

    var locationMatchFields = makeLocationMatchFields();
    locationMatchFields.element.style.marginTop = '14px';
    locationMatchFields.cardMode.value = locationMatchValue(cfg.地点匹配默认) || '常用名与别名匹配';
    locationMatchFields.cardMode.addEventListener('change', function () {
      cfg.地点匹配默认 = locationMatchFields.cardMode.value;
    });
    locationMatchFields.locationMode.addEventListener('change', function () {
      if (!currentRecord) return;
      var match = locationMatchFields.locationMode.value;
      if (match) currentRecord.location.匹配 = match;
      else delete currentRecord.location.匹配;
    });
    content.appendChild(locationMatchFields.element);

    var addLocationButton = element('button', '＋ 添加地点');
    addLocationButton.type = 'button';
    addLocationButton.style.font = 'inherit';
    addLocationButton.style.padding = '6px 12px';
    addLocationButton.style.marginTop = '8px';
    addLocationButton.title = '填写地点名、地点 ID 并从素材库选择默认背景。';
    locationField.appendChild(addLocationButton);

    var addLocationBox = element('section');
    addLocationBox.hidden = true;
    addLocationBox.style.marginTop = '14px';
    addLocationBox.style.padding = '14px';
    addLocationBox.style.border = '1px solid #bbb';
    addLocationBox.style.borderRadius = '4px';
    addLocationBox.style.background = '#f8f8f8';
    var addLocationTitle = element('h3', '添加地点');
    addLocationTitle.style.margin = '0 0 4px';
    addLocationBox.appendChild(addLocationTitle);
    var addLocationIntro = element('p', '新地点保存到当前草稿，点击面板底部“保存”后正式写入。ID 只在这里创建，之后改名仍保留此 ID。');
    addLocationIntro.style.margin = '0';
    addLocationIntro.style.color = '#555';
    addLocationIntro.style.fontSize = '13px';
    addLocationBox.appendChild(addLocationIntro);
    var newNameInput = element('input');
    newNameInput.id = prefix + 'new-name';
    newNameInput.type = 'text';
    newNameInput.autocomplete = 'off';
    addLocationBox.appendChild(field('自定义地点名', newNameInput));
    var newIdInput = element('input');
    newIdInput.id = prefix + 'new-id';
    newIdInput.type = 'text';
    newIdInput.autocomplete = 'off';
    newIdInput.placeholder = '例如：my-room';
    addLocationBox.appendChild(field('新地点 ID（稳定标识）', newIdInput, '请使用字母、数字、点、下划线、短横线或中文；不可用纯数字。留空则自动生成。'));
    var mediaItems = window.媒体库 && window.媒体库.清单 && Array.isArray(window.媒体库.清单.条目)
      ? window.媒体库.清单.条目
      : [];
    var newBackgroundSelect = element('select');
    newBackgroundSelect.id = prefix + 'new-background';
    var backgroundChoices = mediaItems.filter(function (item) {
      return item && item.类别 === '背景' && item.code !== undefined && item.code !== null && String(item.code).trim();
    });
    backgroundChoices.forEach(function (item) {
      var option = element('option');
      option.value = String(item.code);
      option.textContent = (item.名称 === undefined || item.名称 === null ? '' : String(item.名称)) + '（' + String(item.code) + '）';
      newBackgroundSelect.appendChild(option);
    });
    if (!backgroundChoices.length) {
      var noBackgroundOption = element('option', '（素材库暂无可用背景）');
      noBackgroundOption.value = '';
      newBackgroundSelect.appendChild(noBackgroundOption);
    }
    addLocationBox.appendChild(field('选择素材库背景', newBackgroundSelect, '保存为“默认素材：{ 代号 }”；既有内置素材选择入口保留在下方。'));
    var addLocationActions = element('div');
    addLocationActions.style.display = 'flex';
    addLocationActions.style.gap = '8px';
    addLocationActions.style.marginTop = '12px';
    var confirmAddLocationButton = element('button', '加入编辑列表');
    confirmAddLocationButton.type = 'button';
    confirmAddLocationButton.style.font = 'inherit';
    confirmAddLocationButton.style.padding = '6px 12px';
    var dismissAddLocationButton = element('button', '取消添加');
    dismissAddLocationButton.type = 'button';
    dismissAddLocationButton.style.font = 'inherit';
    dismissAddLocationButton.style.padding = '6px 12px';
    addLocationActions.appendChild(confirmAddLocationButton);
    addLocationActions.appendChild(dismissAddLocationButton);
    addLocationBox.appendChild(addLocationActions);
    locationField.insertAdjacentElement('afterend', addLocationBox);

    /* 内置场景一键全加入：导入既有实图，补缺规则与无冲突别名；保存仍走面板底部。 */
    var builtinJoinBox = element('section');
    builtinJoinBox.style.marginTop = '14px';
    builtinJoinBox.style.padding = '14px';
    builtinJoinBox.style.border = '1px solid #bbb';
    builtinJoinBox.style.borderRadius = '4px';
    builtinJoinBox.style.background = '#f8f8f8';
    var builtinJoinTitle = element('h3', '内置场景一键全加入');
    builtinJoinTitle.style.margin = '0 0 4px';
    builtinJoinBox.appendChild(builtinJoinTitle);
    var builtinJoinIntro = element('p', '选一个内置地点，导入它现有的全部实图，补上缺的时段/天气规则和无冲突别名。不会覆盖已填的默认图、别名与规则；已加入的不会重复。');
    builtinJoinIntro.style.margin = '0';
    builtinJoinIntro.style.color = '#555';
    builtinJoinIntro.style.fontSize = '13px';
    builtinJoinBox.appendChild(builtinJoinIntro);
    var builtinGroupSelect = element('select');
    builtinGroupSelect.style.boxSizing = 'border-box';
    builtinGroupSelect.style.width = '100%';
    builtinGroupSelect.style.font = 'inherit';
    builtinGroupSelect.style.padding = '7px 9px';
    builtinGroupSelect.style.marginTop = '10px';
    builtinGroupSelect.disabled = true;
    var builtinGroupEmpty = element('option', '先读取内置场景');
    builtinGroupEmpty.value = '';
    builtinGroupSelect.appendChild(builtinGroupEmpty);
    builtinJoinBox.appendChild(builtinGroupSelect);
    var builtinJoinActions = element('div');
    builtinJoinActions.style.display = 'flex';
    builtinJoinActions.style.gap = '8px';
    builtinJoinActions.style.marginTop = '10px';
    var builtinJoinLoadButton = element('button', '读取内置场景…');
    builtinJoinLoadButton.type = 'button';
    builtinJoinLoadButton.style.font = 'inherit';
    builtinJoinLoadButton.style.padding = '6px 12px';
    var builtinJoinButton = element('button', '一键全加入');
    builtinJoinButton.type = 'button';
    builtinJoinButton.style.font = 'inherit';
    builtinJoinButton.style.padding = '6px 12px';
    builtinJoinButton.disabled = true;
    builtinJoinActions.appendChild(builtinJoinLoadButton);
    builtinJoinActions.appendChild(builtinJoinButton);
    builtinJoinBox.appendChild(builtinJoinActions);
    var builtinJoinStatus = element('p', '');
    builtinJoinStatus.style.margin = '8px 0 0';
    builtinJoinStatus.style.whiteSpace = 'pre-wrap';
    builtinJoinStatus.style.color = '#555';
    builtinJoinStatus.style.fontSize = '13px';
    builtinJoinBox.appendChild(builtinJoinStatus);

    /* 一键挂载高自由度内置四季晴雨雪自由场景包（自动避开已有同名地点、零跨地点别名冲突、按需地点 0 常驻膨胀） */
    var seasonalPackBox = element('div');
    seasonalPackBox.style.marginTop = '12px';
    seasonalPackBox.style.paddingTop = '10px';
    seasonalPackBox.style.borderTop = '1px dashed #ccc';
    var seasonalPackTitle = element('div', '🌿 一键挂载高自由度内置四季场景包（按需地点 · 0 常驻膨胀）');
    seasonalPackTitle.style.fontWeight = '600';
    seasonalPackTitle.style.fontSize = '13px';
    seasonalPackBox.appendChild(seasonalPackTitle);
    var seasonalPackRow = element('div');
    seasonalPackRow.style.display = 'flex';
    seasonalPackRow.style.flexWrap = 'wrap';
    seasonalPackRow.style.gap = '8px';
    seasonalPackRow.style.alignItems = 'center';
    seasonalPackRow.style.marginTop = '8px';
    var seasonalPackSelect = element('select');
    seasonalPackSelect.style.font = 'inherit';
    seasonalPackSelect.style.padding = '6px 8px';
    seasonalPackSelect.style.flex = '1 1 220px';
    [
      ['campus_urban_compact', '现代校园·都市日常精简包（推荐 · 防荒野工业虚胖）'],
      ['campus_town_seasons', '完整校园·城镇·四季自由场景包（全部通用地点）'],
      ['campus', '校园日常与社团运动全套'],
      ['town', '城镇商业与约会全套'],
      ['nature_seasons', '四季晴雨雪自然风景全套']
    ].forEach(function (pair) {
      var o = element('option', pair[1]);
      o.value = pair[0];
      seasonalPackSelect.appendChild(o);
    });
    var seasonalRainLabel = element('label');
    seasonalRainLabel.style.fontSize = '13px';
    seasonalRainLabel.style.display = 'inline-flex';
    seasonalRainLabel.style.alignItems = 'center';
    seasonalRainLabel.style.gap = '4px';
    var seasonalRainCheck = element('input');
    seasonalRainCheck.type = 'checkbox';
    seasonalRainCheck.checked = true;
    seasonalRainLabel.append(seasonalRainCheck, document.createTextNode('顺手补雨天环境音'));
    var seasonalMountButton = element('button', '一键挂载场景包');
    seasonalMountButton.type = 'button';
    seasonalMountButton.style.font = 'inherit';
    seasonalMountButton.style.padding = '6px 12px';
    seasonalPackRow.append(seasonalPackSelect, seasonalRainLabel, seasonalMountButton);
    seasonalPackBox.appendChild(seasonalPackRow);
    var seasonalPackStatus = element('p', '');
    seasonalPackStatus.style.margin = '6px 0 0';
    seasonalPackStatus.style.whiteSpace = 'pre-wrap';
    seasonalPackStatus.style.color = '#555';
    seasonalPackStatus.style.fontSize = '13px';
    seasonalPackBox.appendChild(seasonalPackStatus);
    builtinJoinBox.appendChild(seasonalPackBox);

    seasonalMountButton.addEventListener('click', async function () {
      if (saving || builtinJoining || !checkBuiltinJoinContext()) return;
      if (typeof store.一键挂载内置场景包 !== 'function') {
        seasonalPackStatus.textContent = '当前工作台版本尚未加载 STORE.一键挂载内置场景包。';
        return;
      }
      builtinJoining = true;
      seasonalMountButton.disabled = true;
      builtinJoinButton.disabled = true;
      builtinJoinLoadButton.disabled = true;
      seasonalPackStatus.textContent = '正在一键挂载内置四季自由场景包（自动避开已有地点并校验别名防撞）…';
      try {
        var r = await store.一键挂载内置场景包({
          预设: seasonalPackSelect.value || 'campus_town_seasons',
          附雨天环境音: seasonalRainCheck.checked
        });
        seasonalPackStatus.textContent = r.说明 || ('已挂载 ' + (r.新增地点数 || 0) + ' 处内置场景。请重新打开本面板查看最新地点列表。');
        if (r.新增地点数 > 0 && typeof window.打开自动背景设置 === 'function') {
          builtinJoining = false;
          dialog.close('mounted');
          setTimeout(function () { try { window.打开自动背景设置(); } catch (e) {} }, 60);
          return;
        }
      } catch (err) {
        seasonalPackStatus.textContent = '一键挂载失败：' + (err && err.message ? err.message : String(err));
      } finally {
        builtinJoining = false;
        seasonalMountButton.disabled = false;
        builtinJoinButton.disabled = !builtinGroups.length;
        builtinJoinLoadButton.disabled = false;
      }
    });
    content.appendChild(builtinJoinBox);

    var builtinGroups = [];
    var builtinCatalog, builtinCatalogRequest;
    var pendingRuleDefaults = new Map();
    function readBuiltinCatalog(refresh) {
      if (!refresh && builtinCatalog) return Promise.resolve(builtinCatalog);
      if (!builtinCatalogRequest) {
        builtinCatalogRequest = Promise.resolve().then(function () { return store.读取内置素材(); }).then(function (items) {
          builtinCatalog = 列值(items);
          return builtinCatalog;
        }).finally(function () { builtinCatalogRequest = null; });
      }
      return builtinCatalogRequest;
    }

    async function applyRuleDefaults() {
      if (!pendingRuleDefaults.size) return;
      var catalog = await readBuiltinCatalog(false);
      if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
        throw new Error('工程或仓已切换，未读取内置场景默认设置。');
      }
      pendingRuleDefaults.forEach(function (binding, rule) {
        pendingRuleDefaults.delete(rule);
        if (规则代号(rule).toUpperCase() !== binding.code || !列值(binding.record.location.规则).includes(rule)) return;
        var items = catalog.filter(function (item) {
          return 条目可用(item) && binding.sources.includes('builtin:' + item.id) &&
            (!binding.hash || !item.sha256 || binding.hash === item.sha256);
        });
        if (items.length > 1) {
          var key = 规则条件键(rule);
          items = items.filter(function (item) {
            return 规则条件键({ 时段: 条目时段(item), 天气: 条目天气(item), 季节: 条目季节(item) }) === key;
          });
        }
        if (items.length === 1 && 补内置场景环境(rule, items[0]) && binding.record === currentRecord && dialog.open) {
          binding.refresh();
        }
      });
    }

    function recordRuleMaterial(rule, code, refresh) {
      pendingRuleDefaults.delete(rule);
      code = 文值(code).toUpperCase();
      var entry = 列值(window.媒体库?.清单?.条目).find(function (item) {
        return item?.类别 === '背景' && item.code === code;
      });
      var sources = 列值(entry?.作者素材来源).filter(function (id) { return typeof id === 'string' && /^builtin:[a-z0-9_-]+$/.test(id); });
      if (!currentRecord || !sources.length) return;
      pendingRuleDefaults.set(rule, { code: code, sources: sources, hash: entry.哈希, record: currentRecord, refresh: refresh });
      applyRuleDefaults().catch(function (error) {
        if (dialog.open) showError('读取内置场景默认设置失败：' + (error.message || error));
      });
    }
    var builtinLoading = false;
    var builtinJoining = false;

    function backgroundEntriesNow() {
      var manifest = window.媒体库 && window.媒体库.清单;
      return manifest && Array.isArray(manifest.条目) ? manifest.条目 : [];
    }

    function refreshMediaChoices() {
      var entries = backgroundEntriesNow();
      if (!entries.length) return;
      mediaItems = entries;
      var oldBackground = newBackgroundSelect.value;
      newBackgroundSelect.textContent = '';
      var choices = entries.filter(function (item) {
        return item && item.类别 === '背景' && item.code !== undefined && item.code !== null && String(item.code).trim();
      });
      choices.forEach(function (item) {
        var option = element('option');
        option.value = String(item.code);
        option.textContent = (item.名称 === undefined || item.名称 === null ? '' : String(item.名称)) + '（' + String(item.code) + '）';
        newBackgroundSelect.appendChild(option);
      });
      if (!choices.length) {
        var noBackground = element('option', '（素材库暂无可用背景）');
        noBackground.value = '';
        newBackgroundSelect.appendChild(noBackground);
      } else if (oldBackground && choices.some(function (item) { return String(item.code) === oldBackground; })) {
        newBackgroundSelect.value = oldBackground;
      }
      if (backgroundCodes) {
        backgroundCodes.textContent = '';
        var seen = Object.create(null);
        entries.forEach(function (item) {
          if (!item || item.类别 !== '背景' || item.code === undefined || item.code === null) return;
          var code = String(item.code);
          if (!code.trim() || seen['$' + code]) return;
          seen['$' + code] = true;
          var option = element('option');
          var name = item.名称 === undefined || item.名称 === null ? '' : String(item.名称);
          option.value = code;
          option.label = name;
          option.textContent = name;
          backgroundCodes.appendChild(option);
        });
      }
    }

    function builtinRecord(location) {
      var code = existingCode(location.默认素材);
      var name = location.名称 === undefined || location.名称 === null ? '' : String(location.名称);
      var aliases = displayAliases(location.别名);
      return {
        location: location,
        key: location.id !== undefined && location.id !== null ? location.id : records.length,
        hasCode: code !== null,
        initialCode: code || '',
        initialMaterial: materialText(location.默认素材),
        draft: {
          name: name,
          initialName: name,
          aliases: aliases,
          initialAliases: aliases,
          code: code || ''
        }
      };
    }

    function recordForLocation(location) {
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].location === location) return records[i];
      }
      return null;
    }

    function syncBuiltinRecord(record, addedAliases, defaultMaterial) {
      if (!record) return;
      if (!record.draft) return;
      if (addedAliases && addedAliases.length) {
        var aliases = parseAliases(record.draft.aliases || '');
        addedAliases.forEach(function (alias) {
          if (aliases.indexOf(alias) < 0) aliases.push(alias);
        });
        record.draft.aliases = aliases.join('\n');
      }
      var code = defaultMaterial && defaultMaterial.代号 !== undefined && defaultMaterial.代号 !== null
        ? String(defaultMaterial.代号).trim() : '';
      if (code && !record.hasCode) {
        record.hasCode = true;
        record.initialCode = code;
        record.draft.code = code;
        record.initialMaterial = materialText(defaultMaterial);
      }
    }

    function appendBuiltinRecordOption(record) {
      var option = element('option');
      option.value = String(records.indexOf(record));
      var id = record.location && record.location.id;
      option.textContent = recordName(record) + (id !== undefined && id !== null ? '（' + String(id) + '）' : '');
      if (locationSelect.options.length === 1 && locationSelect.options[0].disabled) locationSelect.textContent = '';
      locationSelect.appendChild(option);
      locationSelect.disabled = false;
      locationSelect.size = Math.max(2, Math.min(8, records.length));
      return option;
    }

    function renderBuiltinGroups() {
      builtinGroupSelect.textContent = '';
      if (!builtinGroups.length) {
        var empty = element('option', '内置目录暂无可加入的背景');
        empty.value = '';
        builtinGroupSelect.appendChild(empty);
        builtinGroupSelect.disabled = true;
        builtinJoinButton.disabled = true;
        return;
      }
      builtinGroups.forEach(function (group, index) {
        var option = element('option');
        option.value = String(index);
        option.textContent = (group.场景 || group.地点ID || '未命名地点') + '（' + group.条目.length + ' 张 · ' + (group.室内 ? '室内' : '室外') + '）';
        builtinGroupSelect.appendChild(option);
      });
      builtinGroupSelect.disabled = false;
      builtinJoinButton.disabled = false;
    }

    async function loadBuiltinGroups() {
      if (builtinLoading || builtinJoining) return;
      if (typeof store.读取内置素材 !== 'function') {
        builtinJoinStatus.textContent = '读取内置场景不可用：STORE.读取内置素材 尚未加载。';
        return;
      }
      builtinLoading = true;
      builtinJoinLoadButton.disabled = true;
      builtinJoinButton.disabled = true;
      builtinJoinStatus.textContent = '正在读取内置场景…';
      try {
        var items = await readBuiltinCatalog(true);
        if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
          throw new Error('工程或仓已切换，请关闭面板后重新打开。');
        }
        builtinGroups = window.场景一键加入工具.分组内置背景(items);
        renderBuiltinGroups();
        builtinJoinStatus.textContent = builtinGroups.length
          ? '已读取 ' + builtinGroups.length + ' 个内置地点。选一个再点“一键全加入”。'
          : '内置目录没有可加入的背景。';
      } catch (error) {
        builtinJoinStatus.textContent = '读取内置场景失败：' + (error && error.message ? error.message : String(error));
      } finally {
        builtinLoading = false;
        builtinJoinLoadButton.disabled = false;
        builtinJoinLoadButton.textContent = '刷新内置场景…';
        if (builtinGroups.length) builtinJoinButton.disabled = false;
      }
    }

    function checkBuiltinJoinContext() {
      if (activeDialog !== dialog || !dialog.open || !dialog.isConnected) return false;
      if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
        builtinJoinStatus.textContent = '工程或仓已切换，已停止导入，未加入地点与规则。已发出的素材请求仍可能写入原工程。请关闭面板后重新打开。';
        return false;
      }
      return true;
    }

    async function joinBuiltinGroup() {
      if (saving || builtinJoining || builtinLoading || !checkBuiltinJoinContext()) return;
      var group = builtinGroups[Number(builtinGroupSelect.value)];
      if (!group) {
        builtinJoinStatus.textContent = '请先读取并选择一个内置地点。';
        return;
      }
      if (typeof store.保存作者素材 !== 'function') {
        builtinJoinStatus.textContent = '导入实图不可用：STORE.保存作者素材 尚未加载。';
        return;
      }
      syncCurrentDraft();
      builtinJoining = true;
      builtinJoinButton.disabled = true;
      builtinJoinLoadButton.disabled = true;
      var imported = [], failed = [];
      try {
        for (var i = 0; i < group.条目.length; i++) {
          if (!checkBuiltinJoinContext()) return;
          var item = group.条目[i];
          builtinJoinStatus.textContent = '正在导入实图 ' + (i + 1) + '/' + group.条目.length + '：' + (item.名称 || item.id);
          try {
            var saved = await Promise.resolve(store.保存作者素材({
              内置ID: item.id,
              类别: '背景',
              名称: item.名称,
              整组背景: true
            }));
            if (!saved || saved.ok !== true || !saved.条目 || !saved.条目.code) {
              throw new Error((saved && saved.错误 && saved.错误.join && saved.错误.join('；')) || '没有返回可用代号');
            }
            imported.push({ 条目: item, code: String(saved.条目.code) });
          } catch (error) {
            failed.push((item.名称 || item.id) + '：' + (error && error.message ? error.message : String(error)));
          }
          if (!checkBuiltinJoinContext()) return;
        }
        if (!imported.length) {
          builtinJoinStatus.textContent = '没有导入任何实图，未改动地点与规则。\n' + failed.join('\n');
          return;
        }
        var occupied = [];
        records.forEach(function (record) {
          occupied.push(record.draft.name);
          parseAliases(record.draft.aliases).forEach(function (alias) { occupied.push(alias); });
        });
        var pendingRecord = recordForLocation(找目标地点(cfg, group));
        var result = window.场景一键加入工具.并入内置地点(cfg, group, imported, {
          占用别名: occupied,
          保护默认素材: !!(pendingRecord && pendingRecord.draft.code.trim() && pendingRecord.draft.code.trim() !== pendingRecord.initialCode)
        });
        var targetRecord = recordForLocation(result.location);
        if (!targetRecord) {
          targetRecord = builtinRecord(result.location);
          records.push(targetRecord);
        }
        syncBuiltinRecord(targetRecord, result.新增别名列表, result.默认素材 ? result.location.默认素材 : null);
        var targetIndex = records.indexOf(targetRecord);
        if (targetIndex >= locationSelect.options.length ||
            (locationSelect.options.length === 1 && locationSelect.options[0].disabled)) {
          appendBuiltinRecordOption(targetRecord);
        }
        locationSelect.value = String(targetIndex);
        refreshMediaChoices();
        if (currentRecord === targetRecord) {
          aliasInput.value = targetRecord.draft.aliases;
          codeInput.value = targetRecord.draft.code;
        }
        renderRecord(targetRecord);
        var lines = [];
        lines.push('已导入实图 ' + imported.length + ' 张；新增规则 ' + result.新增规则 + ' 条，跳过已有规则 ' + result.跳过规则 + ' 条；新增别名 ' + result.新增别名 + ' 个，跳过冲突或已有别名 ' + result.跳过别名 + ' 个。');
        lines.push(result.默认素材 ? '已补默认图。' : '默认图保留作者原设置。');
        if (result.新建地点) lines.push('已新建地点“' + (result.location.名称 || result.location.id) + '”。');
        if (result.接受室外天气) lines.push('该内置地点含室内天气特例，已勾选“室内也接受天气特例”；不需要时请先删除对应规则，再取消勾选。');
        if (result.室内天气跳过) lines.push('有 ' + result.室内天气跳过 + ' 张室内天气特例因“室内也接受天气特例”未勾选而未加入。');
        lines.push('请检查后点底部“保存”写进卡；未保存前不会改变玩家。');
        if (failed.length) lines.push('未导入（不写规则）：\n' + failed.slice(0, 10).join('\n') + (failed.length > 10 ? '\n…另有 ' + (failed.length - 10) + ' 条失败' : ''));
        builtinJoinStatus.textContent = lines.join('\n');
      } catch (error) {
        builtinJoinStatus.textContent = '一键全加入失败：' + (error && error.message ? error.message : String(error));
      } finally {
        builtinJoining = false;
        builtinJoinButton.disabled = !builtinGroups.length;
        builtinJoinLoadButton.disabled = false;
      }
    }

    builtinJoinLoadButton.addEventListener('click', function () { loadBuiltinGroups(); });
    builtinJoinButton.addEventListener('click', function () { joinBuiltinGroup(); });
    builtinGroupSelect.addEventListener('change', function () {
      if (builtinJoining) return;
      builtinJoinStatus.textContent = '';
    });

    var codeInput = element('input');
    codeInput.id = prefix + 'code';
    codeInput.type = 'text';
    codeInput.autocomplete = 'off';
    codeInput.placeholder = '例如：#B1';
    var backgroundCodes = element('datalist');
    backgroundCodes.id = prefix + 'bgcodes';
    var seenBackgroundCodes = Object.create(null);
    mediaItems.filter(function (item) {
      if (!item || item.类别 !== '背景' || item.code === undefined || item.code === null) return false;
      var code = String(item.code);
      if (!code.trim() || seenBackgroundCodes[code]) return false;
      seenBackgroundCodes[code] = true;
      return true;
    }).forEach(function (item) {
      var name = item.名称 === undefined || item.名称 === null ? '' : String(item.名称);
      var option = element('option');
      option.value = String(item.code);
      option.label = name;
      option.textContent = name;
      backgroundCodes.appendChild(option);
    });
    codeInput.setAttribute('list', backgroundCodes.id);
    dialog.dataset.backgroundCodes = backgroundCodes.id;
    dialog.appendChild(backgroundCodes);
    var codeField = field('默认背景代号', codeInput);
    var codeHelp = element('p');
    codeHelp.style.margin = '5px 0 0';
    codeHelp.style.color = '#555';
    codeHelp.style.fontSize = '13px';
    codeField.appendChild(codeHelp);
    content.appendChild(codeField);
    var builtinPickerBox = element('div');
    builtinPickerBox.style.marginTop = '8px';
    var builtinPickerButton = element('button', '从内置素材选择…');
    builtinPickerButton.type = 'button';
    builtinPickerButton.title = '从内置素材库选择并保存到本工程素材库；保存后填入当前地点的默认背景代号。';
    builtinPickerButton.style.font = 'inherit';
    builtinPickerButton.style.padding = '6px 12px';
    var builtinPickerMount = element('div');
    builtinPickerMount.style.marginTop = '8px';
    var builtinPicker = null;
    builtinPickerButton.addEventListener('click', function () {
      if (!currentRecord) { showError('请先选择一个地点。'); return; }
      if (typeof window.创建内置素材选择器 !== 'function') {
        showError('内置素材选择器还没加载，请刷新工作台后重试。');
        return;
      }
      if (!builtinPicker) {
        builtinPicker = window.创建内置素材选择器(builtinPickerMount, {
          store: store,
          use: 'background',
          getValue: function () { return { code: currentRecord ? currentRecord.draft.code : '' }; },
          onBind: function (条, 用途, 选中内置) {
            if (!currentRecord) return;
            if (!条 || !条.code) { showError('素材保存后没有返回代号，未绑定。'); return; }
            currentRecord.draft.code = String(条.code);
            codeInput.value = currentRecord.draft.code;
            if (选中内置) {
              补内置场景环境(currentRecord.location, 选中内置, '单张');
              renderLocationEnvironment(currentRecord);
            }
            showError('');
          }
        });
        builtinPicker.trigger.style.display = 'none';
      }
      builtinPicker.setValue({ code: currentRecord.draft.code });
      builtinPicker.open();
    });
    builtinPickerBox.appendChild(builtinPickerButton);
    builtinPickerBox.appendChild(builtinPickerMount);
    codeField.appendChild(builtinPickerBox);
    dialog.addEventListener('close', function () {
      if (builtinPicker) { builtinPicker.destroy(); builtinPicker = null; }
    });


    var oldMaterialBox = element('div');
    oldMaterialBox.style.marginTop = '12px';
    var oldMaterialLabel = element('label', '现有默认素材（非代号）');
    oldMaterialLabel.htmlFor = prefix + 'old-material';
    oldMaterialLabel.style.display = 'block';
    oldMaterialLabel.style.fontWeight = '600';
    oldMaterialLabel.style.marginBottom = '6px';
    var oldMaterial = element('textarea');
    oldMaterial.id = prefix + 'old-material';
    oldMaterial.rows = 4;
    oldMaterial.readOnly = true;
    oldMaterial.style.boxSizing = 'border-box';
    oldMaterial.style.width = '100%';
    oldMaterial.style.resize = 'vertical';
    oldMaterial.style.font = '13px monospace';
    oldMaterial.style.padding = '7px 9px';
    oldMaterialBox.appendChild(oldMaterialLabel);
    oldMaterialBox.appendChild(oldMaterial);
    var oldMaterialHelp = element('p', '代号留空时，此素材及其引用会原样保留。');
    oldMaterialHelp.style.margin = '5px 0 0';
    oldMaterialHelp.style.color = '#555';
    oldMaterialHelp.style.fontSize = '13px';
    oldMaterialBox.appendChild(oldMaterialHelp);
    content.appendChild(oldMaterialBox);

    if (nodeId !== undefined && nodeId !== null && nodeId !== '' && typeof window.绘制节点背景绑定 === 'function') {
      var nodeBackgroundBox = element('section');
      var nodeBackgroundTitle = element('h3');
      nodeBackgroundTitle.textContent = '本节点的进入背景';
      nodeBackgroundBox.appendChild(nodeBackgroundTitle);
      content.appendChild(nodeBackgroundBox);
      window.绘制节点背景绑定(nodeBackgroundBox, cfg, nodeId);
    }

    var weatherRulesBox = element('section');
    content.appendChild(weatherRulesBox);

    var locationAutoBox = element('div');
    locationAutoBox.style.marginTop = '14px';
    var locationAutoLabel = element('label');
    locationAutoLabel.htmlFor = prefix + 'location-auto';
    var locationAutoInput = element('input');
    locationAutoInput.id = prefix + 'location-auto';
    locationAutoInput.type = 'checkbox';
    locationAutoInput.style.marginRight = '7px';
    locationAutoLabel.appendChild(locationAutoInput);
    locationAutoLabel.appendChild(document.createTextNode('允许剧情自动切到这个地点'));
    locationAutoBox.appendChild(locationAutoLabel);
    content.appendChild(locationAutoBox);

    var locationEnabledBox = element('div');
    locationEnabledBox.style.marginTop = '8px';
    var locationEnabledLabel = element('label');
    locationEnabledLabel.htmlFor = prefix + 'location-enabled';
    var locationEnabledInput = element('input');
    locationEnabledInput.id = prefix + 'location-enabled';
    locationEnabledInput.type = 'checkbox';
    locationEnabledInput.style.marginRight = '7px';
    locationEnabledLabel.appendChild(locationEnabledInput);
    locationEnabledLabel.appendChild(document.createTextNode('启用此地点'));
    locationEnabledBox.appendChild(locationEnabledLabel);
    content.appendChild(locationEnabledBox);

    var indoorWeatherBox = element('div');
    indoorWeatherBox.style.marginTop = '8px';
    var indoorWeatherLabel = element('label');
    indoorWeatherLabel.htmlFor = prefix + 'indoor-weather';
    var indoorWeatherInput = element('input');
    indoorWeatherInput.id = prefix + 'indoor-weather';
    indoorWeatherInput.type = 'checkbox';
    indoorWeatherInput.style.marginRight = '7px';
    indoorWeatherLabel.appendChild(indoorWeatherInput);
    indoorWeatherLabel.appendChild(document.createTextNode('室内也接受天气特例（如雨夜）'));
    indoorWeatherLabel.title = '一般室内不随天气换图；只有作者确实绑了雨夜等室内特例时才需要勾选。';
    indoorWeatherBox.appendChild(indoorWeatherLabel);
    content.appendChild(indoorWeatherBox);

    var buttons = element('div');
    buttons.style.display = 'flex';
    buttons.style.justifyContent = 'flex-end';
    buttons.style.gap = '10px';
    buttons.style.marginTop = '22px';
    var cancelButton = element('button', '取消');
    cancelButton.type = 'button';
    cancelButton.style.font = 'inherit';
    cancelButton.style.padding = '7px 18px';
    var saveButton = element('button', '保存');
    saveButton.type = 'button';
    saveButton.style.font = 'inherit';
    saveButton.style.padding = '7px 18px';
    buttons.appendChild(cancelButton);
    buttons.appendChild(saveButton);
    content.appendChild(buildPreviewSection(store, cfg, projectAtOpen, vaultAtOpen, nodeId, records, syncCurrentDraft, applyRuleDefaults));
    content.appendChild(buttons);

    function showError(error) {
      errorBox.hidden = false;
      errorBox.textContent = error && error.message ? error.message : String(error);
    }

    function refreshAliasConflicts() {
      if (!aliasConflictBox) return;
      aliasConflictBox.hidden = true;
      aliasConflictBox.textContent = '';
      if (!currentRecord) return;

      var words = [currentRecord.draft.name.trim()]
        .concat(parseAliases(currentRecord.draft.aliases))
        .filter(function (word, index, all) {
          return word && all.indexOf(word) === index;
        });
      var lines = [];

      words.forEach(function (word) {
        var others = [];
        records.forEach(function (other) {
          if (other === currentRecord) return;
          var otherWords = [other.draft.name.trim()]
            .concat(parseAliases(other.draft.aliases));
          if (otherWords.indexOf(word) < 0) return;

          var location = other.location;
          var id = location.id !== undefined && location.id !== null
            ? location.id : other.key;
          others.push('“' + recordName(other) + '”（ID：' + String(id) + '）');
        });
        if (others.length) {
          lines.push('“' + word + '”也用于' + others.join('、') + '。');
        }
      });

      if (!lines.length) return;
      aliasConflictBox.textContent =
        '重名提示（不影响保存）：\n' + lines.join('\n');
      aliasConflictBox.hidden = false;
    }

    function syncCurrentDraft() {
      if (!currentRecord) return;
      currentRecord.draft.name = nameInput.value;
      currentRecord.draft.aliases = aliasInput.value;
      currentRecord.draft.code = codeInput.value;
      refreshAliasConflicts();
    }

    function renderRecord(record) {
      syncCurrentDraft();
      currentRecord = record;
      renderParent(record);
      renderLocationEnvironment(record);
      refreshAliasConflicts();
      weatherRulesBox.textContent = '';
      if (record && typeof window.绘制天气背景规则 === 'function') {
        window.绘制天气背景规则(weatherRulesBox, record.location, renderSceneEnvironment, recordRuleMaterial);
      }
      var enabled = Boolean(record);
      nameInput.disabled = !enabled;
      aliasInput.disabled = !enabled;
      codeInput.disabled = !enabled;
      builtinPickerButton.disabled = !enabled;
      locationAutoBox.hidden = !enabled;
      locationEnabledBox.hidden = !enabled;
      indoorWeatherBox.hidden = !enabled;
      locationAutoInput.disabled = !enabled;
      locationEnabledInput.disabled = !enabled;
      indoorWeatherInput.disabled = !enabled;
      locationMatchFields.locationMode.disabled = !enabled;
      saveButton.disabled = saving;
      errorBox.hidden = true;
      errorBox.textContent = '';

      if (!record) {
        idInput.value = '';
        nameInput.value = '';
        aliasInput.value = '';
        codeInput.value = '';
        locationAutoInput.checked = false;
        locationEnabledInput.checked = false;
        indoorWeatherInput.checked = false;
        locationMatchFields.locationMode.value = '';
        oldMaterialBox.hidden = true;
        codeHelp.textContent = '';
        return;
      }

      var location = record.location;
      var id = location.id !== undefined && location.id !== null ? location.id : record.key;
      idInput.value = String(id);
      nameInput.value = record.draft.name;
      aliasInput.value = record.draft.aliases;
      codeInput.value = record.draft.code;
      locationMatchFields.locationMode.value = locationMatchValue(location.匹配);
      locationAutoInput.checked = location.自动 === true;
      locationEnabledInput.checked = !location.禁用;
      indoorWeatherInput.checked = location.接受室外天气 === true;
      locationAutoInput.onchange = function () {
        record.location.自动 = locationAutoInput.checked;
      };
      locationEnabledInput.onchange = function () {
        record.location.禁用 = !locationEnabledInput.checked;
      };
      indoorWeatherInput.onchange = function () {
        if (indoorWeatherInput.checked) record.location.接受室外天气 = true;
        else delete record.location.接受室外天气;
      };
      oldMaterialBox.hidden = record.hasCode;
      oldMaterial.value = record.initialMaterial;
      codeHelp.textContent = record.hasCode
        ? '保存时才会写入。默认素材上的其他字段及旧素材引用保持不变。'
        : '当前默认素材不是代号。留空会原样保留；只有明确填写新代号才会替换。';
    }

    locationSelect.addEventListener('change', function () {
      var index = Number(locationSelect.value);
      renderRecord(records[index] || null);
    });
    nameInput.addEventListener('input', syncCurrentDraft);
    aliasInput.addEventListener('input', syncCurrentDraft);
    codeInput.addEventListener('input', syncCurrentDraft);

    addLocationButton.addEventListener('click', function () {
      addLocationBox.hidden = false;
      errorBox.hidden = true;
      errorBox.textContent = '';
      newNameInput.focus();
    });

    dismissAddLocationButton.addEventListener('click', function () {
      addLocationBox.hidden = true;
      errorBox.hidden = true;
      errorBox.textContent = '';
      addLocationButton.focus();
    });

    confirmAddLocationButton.addEventListener('click', function () {
      var name = newNameInput.value.trim();
      var code = newBackgroundSelect.value.trim();
      var requestedId = newIdInput.value.trim();
      if (!name) {
        showError('请填写自定义地点名。');
        newNameInput.focus();
        return;
      }
      if (!code) {
        showError('请从素材库选择一个默认背景。');
        newBackgroundSelect.focus();
        return;
      }

      function dangerousId(value) {
        return value === '__proto__' || value === 'prototype' || value === 'constructor';
      }

      var usedIds = Object.create(null);
      function rememberId(value) {
        if (value === undefined || value === null) return;
        var text = String(value).trim();
        if (text) usedIds['$' + text] = true;
      }

      var container = cfg.地点;
      if (Array.isArray(container)) {
        container.forEach(function (location) {
          if (location && typeof location === 'object') rememberId(location.id);
        });
      } else if (container && typeof container === 'object') {
        Object.keys(container).forEach(function (key) {
          rememberId(key);
          var location = container[key];
          if (location && typeof location === 'object') rememberId(location.id);
        });
      }

      var id = requestedId;
      if (id) {
        if (dangerousId(id) || !/^[A-Za-z0-9._㐀-鿿-]+$/.test(id) || /^\d+$/.test(id)) {
          showError('地点 ID 只能使用字母、数字、点、下划线、短横线或中文，不能是纯数字或危险属性名。');
          newIdInput.focus();
          return;
        }
        if (usedIds['$' + id]) {
          showError('地点 ID“' + id + '”已被现有地点 ID 或键使用，请更换或留空自动生成。');
          newIdInput.focus();
          return;
        }
      } else {
        var sequence = 1;
        do {
          id = 'location-' + sequence++;
        } while (dangerousId(id) || usedIds['$' + id]);
      }

      var firstLocation = records.length === 0;
      var location = { id: id, 名称: name, 默认素材: { 代号: code }, 自动: true };
      if (Array.isArray(container)) {
        container.push(location);
      } else if (container && typeof container === 'object') {
        container[id] = location;
      } else {
        cfg.地点 = [location];
      }
      if (firstLocation) {
        cfg.仅确认地点 = true;
        strictInput.checked = true;
      }

      var newRecord = null;
      collectLocations(cfg).forEach(function (record) {
        if (record.location === location) newRecord = record;
      });
      if (!newRecord) {
        showError('新地点未能加入编辑列表，请重试。');
        return;
      }

      syncCurrentDraft();
      records.push(newRecord);
      if (firstLocation) locationSelect.textContent = '';
      var option = element('option');
      option.value = String(records.length - 1);
      option.textContent = recordName(newRecord) + '（' + id + '）';
      locationSelect.appendChild(option);
      locationSelect.disabled = false;
      locationSelect.size = Math.max(2, Math.min(8, records.length));
      locationSelect.value = option.value;
      addLocationBox.hidden = true;
      newNameInput.value = '';
      newIdInput.value = '';
      renderRecord(newRecord);
    });

    cancelButton.addEventListener('click', function () {
      if (!saving && !builtinJoining) dialog.close('cancel');
    });

    dialog.addEventListener('cancel', function (event) {
      if (saving) { event.preventDefault(); return; }
      if (!builtinJoining) return;
      event.preventDefault();
      showError('正在导入内置实图，请等导入完成后再关闭。');
    });

    saveButton.addEventListener('click', async function () {
      if (saving) return;
      if (builtinJoining) {
        showError('正在导入内置实图，请等导入完成后再保存。');
        return;
      }
      var invalidControl = dialog.querySelector('input:invalid,select:invalid,textarea:invalid');
      if (invalidControl) {
        invalidControl.reportValidity();
        return;
      }
      syncCurrentDraft();
      errorBox.hidden = true;
      errorBox.textContent = '';

      try {
        if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
          throw new Error('工程或 vault 已切换，未保存。请关闭面板，并在当前工程中重新打开后编辑。');
        }
        if (typeof store.保存自动背景 !== 'function') {
          throw new Error('STORE.保存自动背景 不可用，草稿仍保留在面板中。');
        }
        saving = true;
        saveButton.disabled = true;
        cancelButton.disabled = true;
        saveButton.textContent = '保存中…';
        await applyRuleDefaults();
        if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
          throw new Error('工程或 vault 已切换，未保存。请关闭面板，并在当前工程中重新打开后编辑。');
        }

        // 先完整校验，再写入草稿配置，避免校验错误造成部分地点被提交。
        records.forEach(function (record) {
          var parent = record.location.大类地点;
          if (!parent) return;
          var root = records.find(function (r) { return r.location.id === parent; });
          if (!root || root === record || root.location.大类地点) {
            throw new Error('地点“' + recordName(record) + '”须选择独立大地点，不能自指、循环或多层归属。');
          }
        });
        records.forEach(function (record) {
          if (record.hasCode && !record.draft.code.trim()) {
            throw new Error('地点“' + recordName(record) + '”的默认背景代号不能为空；请恢复代号或输入新代号。');
          }
        });

        records.forEach(function (record) {
          var location = record.location;
          var draft = record.draft;
          var code = draft.code.trim();

          if (draft.name !== draft.initialName) location.名称 = draft.name;
          if (draft.aliases !== draft.initialAliases) location.别名 = parseAliases(draft.aliases);

          if (record.hasCode) {
            if (code !== record.initialCode) {
              if (location.默认素材 && typeof location.默认素材 === 'object' && !Array.isArray(location.默认素材)) {
                location.默认素材.代号 = code;
              } else {
                location.默认素材 = { 代号: code };
              }
            }
          } else if (code) {
            // 非代号素材只有在这里、作者明确填写代号后才变更。
            if (location.默认素材 && typeof location.默认素材 === 'object' && !Array.isArray(location.默认素材)) {
              location.默认素材.代号 = code;
            } else {
              location.默认素材 = { 代号: code };
            }
          }
        });

        await Promise.resolve(store.保存自动背景(cfg));
        dialog.close('saved');
      } catch (error) {
        showError('保存失败：' + (error && error.message ? error.message : String(error)) + '\n编辑内容已保留，可修正后重试或取消。');
      } finally {
        saving = false;
        saveButton.textContent = '保存';
        saveButton.disabled = false;
        cancelButton.disabled = false;
      }
    });

    dialog.addEventListener('close', function () {
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    });

    renderRecord(records[0] || null);
    return dialog;
  }

  function openWithResult(store, result, projectAtOpen, vaultAtOpen, nodeId) {
    if (window.STORE !== store || store.project !== projectAtOpen || store.vault !== vaultAtOpen) {
      throw new Error('工程或 vault 已切换，未保存。请关闭面板，并在当前工程中重新打开后编辑。');
    }
    if (!result || !result.配置 || typeof result.配置 !== 'object') {
      throw new Error('STORE.读取自动背景 未返回有效的“配置”。');
    }
    if (activeDialog && activeDialog.isConnected) activeDialog.close('replaced');

    var draftConfig = cloneConfig(result.配置);
    var dialog = buildDialog(store, draftConfig, projectAtOpen, vaultAtOpen, nodeId);
    activeDialog = dialog;
    document.body.appendChild(dialog);
    dialog.showModal();
    return dialog;
  }

  // 仅暴露入口，不在加载脚本时启动 UI。
  window.打开场景与天气 = function (节点id) {
    var store = window.STORE;
    if (!store || typeof store.读取自动背景 !== 'function') {
      throw new Error('STORE.读取自动背景 不可用，无法打开场景与天气面板。');
    }

    var projectAtOpen = store.project;
    var vaultAtOpen = store.vault;
    var result = store.读取自动背景({ 吸收现有: false });
    if (result && typeof result.then === 'function') {
      return result.then(function (resolved) {
        return openWithResult(store, resolved, projectAtOpen, vaultAtOpen, 节点id);
      });
    }
    return openWithResult(store, result, projectAtOpen, vaultAtOpen, 节点id);
  };
})();
/* 场景音频入口：挂在既有「场景与天气」面板标题下方；不改面板原有保存链。 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  var 原打开 = window.打开场景与天气;
  if (typeof 原打开 !== 'function') return;

  function 文本(x) { return x == null ? '' : String(x); }

  function 加音频入口(dialog) {
    if (!dialog || !dialog.querySelector || dialog.querySelector('[data-scene-audio-entry]')) return;
    var 标题 = dialog.querySelector('h2');
    if (!标题) return;
    var 条 = document.createElement('div');
    条.setAttribute('data-scene-audio-entry', '1');
    条.style.margin = '0 0 12px';
    var 按钮 = document.createElement('button');
    按钮.type = 'button';
    按钮.textContent = '场景音频规则…';
    按钮.title = '按地点、天气、节点、CG 设置主曲与叠加音层；保存后随卡导出。';
    按钮.style.font = 'inherit';
    按钮.style.padding = '6px 12px';
    按钮.addEventListener('click', function () { 打开编辑器(); });
    条.appendChild(按钮);
    var 说明 = document.createElement('span');
    说明.textContent = ' 地点 / 天气 / 节点 / CG → 主曲与叠加音层';
    说明.style.marginLeft = '8px';
    说明.style.color = '#555';
    说明.style.fontSize = '13px';
    条.appendChild(说明);
    标题.insertAdjacentElement('afterend', 条);
  }

  function 打开编辑器() {
    var store = window.STORE;
    var 卡 = window.CARDINFO;
    if (!store || typeof store.saveCard !== 'function') { alert('保存卡信息不可用，无法保存场景音频。'); return; }
    if (!卡 || typeof 卡 !== 'object') { alert('当前没有可编辑的卡信息。'); return; }
    if (typeof window.编辑场景音频配置 !== 'function') { alert('场景音频面板还没加载，请刷新工作台后重试。'); return; }
    var 工程 = store.project, 仓 = store.vault;
    var 地点源 = 卡.自动背景 && Array.isArray(卡.自动背景.地点) ? 卡.自动背景.地点 : [];
    var 地点 = [], 地点见 = Object.create(null);
    地点源.forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      var id = 文本(p.id).trim();
      if (!id || 地点见[id]) return;
      地点见[id] = true;
      地点.push({ value: id, label: 文本(p.名称) || id });
    });
    var 天气 = window.自动背景配置 && Array.isArray(window.自动背景配置.天气表)
      ? window.自动背景配置.天气表.filter(function (x) { return x && x !== '基础'; }) : [];
    var 节点 = [];
    if (window.STORY && window.STORY.图 && Array.isArray(window.STORY.图.节点)) {
      window.STORY.图.节点.forEach(function (n) {
        var id = n && 文本(n.id).trim();
        if (id) 节点.push({ value: id, label: 文本(n.标题 || n.名称 || id) });
      });
    }
    var 媒体 = window.媒体库 && window.媒体库.清单 && Array.isArray(window.媒体库.清单.条目)
      ? window.媒体库.清单.条目 : [];
    function 媒体表(类别) {
      var 见 = Object.create(null), 出 = [];
      媒体.forEach(function (item) {
        if (!item || item.类别 !== 类别 || item.code === undefined || item.code === null) return;
        var code = 文本(item.code).trim();
        if (!code || 见[code]) return;
        见[code] = true;
        出.push({ value: code, label: 文本(item.名称) || code });
      });
      return 出;
    }
    window.编辑场景音频配置(卡.场景音频 || {}, function (输出) {
      if (window.STORE !== store || store.project !== 工程 || store.vault !== 仓) {
        throw new Error('作者工程已切换，请重新打开场景设置。');
      }
      if (window.CARDINFO !== 卡) throw new Error('卡信息已切换，请重新打开场景设置。');
      var 候选 = JSON.parse(JSON.stringify(卡));
      候选.场景音频 = 输出;
      return Promise.resolve(store.saveCard(候选, { 原文修订: true })).then(function (回执) {
        if (window.STORE === store && store.project === 工程 && store.vault === 仓 && window.CARDINFO === 卡) {
          卡.场景音频 = 输出;
        }
        return 回执;
      });
    }, {
      地点: 地点,
      天气: 天气,
      节点: 节点,
      CG: 媒体表('CG'),
      ambient: 媒体表('环境音'),
      bgm: 媒体表('BGM')
    });
  }

  window.打开场景与天气 = function () {
    var 结果 = 原打开.apply(this, arguments);
    if (结果 && typeof 结果.then === 'function') {
      return 结果.then(function (对话框) { 加音频入口(对话框); return 对话框; });
    }
    加音频入口(结果);
    return 结果;
  };
})();
