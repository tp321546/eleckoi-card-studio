/* 复用Kimi普通k3.1-pro任务908005e2c40f4f03组件；真实配置/保存由战斗模组页负责。 */
(function (根) {
  'use strict';

  var 境界 = ['新手', '初级', '中级', '高级', '资深', '专业', '天王级', '冠军级'];
  var 能力序 = ['aura', 'psychic', 'viridian'];
  var 属性序 = ['攻击', '防御', '特攻', '特防', '速度'];
  var 能力信息 = {
    aura: { 名: '波导' },
    psychic: { 名: '超能' },
    viridian: { 名: '常磐' }
  };
  var 实例序 = 0;

  function 文本(值) {
    try {
      return String(值);
    } catch (错误) {
      return '未识别值';
    }
  }

  function 转义(值) {
    return 文本(值).replace(/[&<>"']/g, function (字) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[字];
    });
  }

  function 自有(对象, 键) {
    return Object.prototype.hasOwnProperty.call(对象, 键) && 对象[键] !== undefined;
  }

  function 规范成长规则(值) {
    if (!根.训练家成长 || typeof 根.训练家成长.规范规则 !== 'function') {
      throw new Error('训练家成长规则模块尚未就绪');
    }
    return 根.训练家成长.规范规则(值);
  }

  function 取模型(model) {
    var 源 = model && typeof model === 'object' && !Array.isArray(model) ? model : {};
    return {
      等级: 自有(源, '等级') ? 源.等级 : 1,
      能力: 自有(源, '能力') ? 源.能力 : [],
      等级开启: 自有(源, '等级开启') ? 源.等级开启 : true,
      能力开启: 自有(源, '能力开启') ? 源.能力开启 : true,
      官方赛事NPC默认八阶: 自有(源, '官方赛事NPC默认八阶') ? 源.官方赛事NPC默认八阶 : true,
      成长规则: 规范成长规则(自有(源, '成长规则') ? 源.成长规则 : undefined)
    };
  }

  function 合法等级(值) {
    return typeof 值 === 'number' && isFinite(值) && Math.floor(值) === 值 && 值 >= 1 && 值 <= 8;
  }

  function 已知能力(值) {
    return typeof 值 === 'string' && 能力序.indexOf(值) !== -1;
  }

  function 问号(标签, 内容) {
    return '<details class="t110-help">' +
      '<summary aria-label="' + 转义(标签) + '">?</summary>' +
      '<div class="t110-help-body">' + 转义(内容) + '</div>' +
      '</details>';
  }

  function 开关控件(键, 标题, 值, 名称) {
    if (typeof 值 === 'boolean') {
      return '<label class="t110-switch">' +
        '<input type="checkbox" name="' + 名称 + '" data-t110-switch="' + 键 + '" aria-label="' + 转义(标题) + '"' + (值 ? ' checked' : '') + '>' +
        '<span class="t110-switch-track" aria-hidden="true"><span></span></span>' +
        '<span class="t110-switch-word">启用</span>' +
        '</label>';
    }
    return '<select class="t110-select t110-switch-raw" data-t110-switch="' + 键 + '" aria-label="' + 转义(标题) + '，需校正">' +
      '<option value="' + 转义(值) + '" data-t110-raw selected>未识别值 · ' + 转义(值) + '</option>' +
      '<option value="true" data-t110-boolean>开启</option>' +
      '<option value="false" data-t110-boolean>关闭</option>' +
      '</select>';
  }

  function 开关行(键, 标题, 值, 名称, 说明) {
    return '<div class="t110-setting">' +
      '<div class="t110-setting-name"><span>' + 转义(标题) + '</span>' + 问号('了解' + 标题, 说明) + '</div>' +
      开关控件(键, 标题, 值, 名称) +
      '</div>';
  }

  function 等级选项(当前) {
    var html = '';
    if (!合法等级(当前)) {
      html += '<option value="' + 转义(当前) + '" data-t110-raw selected>未识别等级 · ' + 转义(当前) + '（需校正）</option>';
    }
    for (var i = 1; i <= 8; i += 1) {
      html += '<option value="' + i + '"' + (当前 === i ? ' selected' : '') + '>' + i + ' 阶 · ' + 境界[i - 1] + '</option>';
    }
    return html;
  }

  function 能力说明(id, 规则) {
    var 加成 = 规则.能力加成[id];
    var 项目 = 属性序.filter(function (属性) { return 加成[属性] > 0; }).map(function (属性) {
      return 属性 + ' +' + 加成[属性];
    });
    return 项目.length ? '基础等级：' + 项目.join(' · ') : '当前规则无基础等级加成';
  }

  function 加成选项(当前) {
    var html = '';
    for (var i = 0; i <= 6; i += 1) {
      html += '<option value="' + i + '"' + (当前 === i ? ' selected' : '') + '>' + i + '</option>';
    }
    return html;
  }

  function 成长规则卡(规则, 前缀) {
    var html = '<section class="t110-card t110-rules" aria-labelledby="' + 前缀 + '-rules">' +
      '<div class="t110-card-head"><h3 id="' + 前缀 + '-rules">成长规则</h3>' +
      问号('了解成长规则', '等级差每阶百分比须为 0～100 的整数：仅等级高方按正等级差获得非 HP 五维加成。各能力对五项基础等级的贡献须为 0～6 的整数，0 表示无贡献；多种能力的贡献相加。关闭对应开关只会停用加成，不会停用或清空这里的编辑。') + '</div>' +
      '<label class="t110-rule-rate"><span>等级高方每阶加成</span>' +
      '<span class="t110-rule-rate-control"><input type="number" inputmode="numeric" min="0" max="100" step="1" required data-t110-rule-rate aria-label="等级差每阶百分比" value="' + 转义(规则.等级差每阶百分比) + '"><span aria-hidden="true">%</span></span></label>' +
      '<div class="t110-rule-abilities">';
    能力序.forEach(function (id) {
      html += '<fieldset class="t110-rule-ability"><legend>' + 转义(能力信息[id].名) + '</legend>' +
        '<div class="t110-rule-stats">';
      属性序.forEach(function (属性) {
        html += '<label class="t110-rule-stat"><span>' + 转义(属性) + '</span>' +
          '<select class="t110-select t110-rule-select" data-t110-rule-ability="' + id + '" data-t110-rule-stat="' + 转义(属性) + '" aria-label="' + 转义(能力信息[id].名 + 属性 + '基础等级加成') + '">' +
          加成选项(规则.能力加成[id][属性]) + '</select></label>';
      });
      html += '</div></fieldset>';
    });
    return html + '</div></section>';
  }

  function 能力卡(能力, 名, 提示, 类型, 名称, 已选, 原始) {
    var 描述标记 = 已知能力(能力) ? ' data-t110-ability-description="' + 转义(能力) + '"' : '';
    return '<label class="t110-choice' + (原始 ? ' t110-choice-invalid' : '') + '">' +
      '<input type="' + 类型 + '" name="' + 名称 + '" value="' + 转义(能力) + '" data-t110-ability' + (原始 ? ' data-t110-raw' : '') + (已选 ? ' checked' : '') + '>' +
      '<span class="t110-choice-body"><strong>' + 转义(名) + '</strong><small' + 描述标记 + '>' + 转义(提示) + '</small></span>' +
      '</label>';
  }

  function 简单能力(能力, 名称, 禁用, 规则) {
    var 数组 = Array.isArray(能力) ? 能力 : [];
    var html = '<div class="t110-ability-grid">';
    html += 能力卡('', '无', '不选择出生能力', 'radio', 名称, 数组.length === 0, false);
    能力序.forEach(function (id) {
      var 信息 = 能力信息[id];
      html += 能力卡(id, 信息.名, 能力说明(id, 规则), 'radio', 名称, 数组.length === 1 && 数组[0] === id, false);
    });
    if (Array.isArray(能力)) {
      能力.forEach(function (id) {
        if (!已知能力(id)) {
          html += 能力卡(id, '未识别能力', 文本(id) + ' · 需校正', 'radio', 名称, 数组.length === 1 && 数组[0] === id, true);
        }
      });
    }
    html += '</div>';
    if (禁用) {
      html = html.replace(/<input /g, '<input disabled ');
    }
    return html;
  }

  function 高级能力(能力, 名称, 禁用, 规则) {
    var 数组 = Array.isArray(能力) ? 能力 : [];
    var html = '<p class="t110-panel-note">可组合选择；不勾选即为无。</p><div class="t110-ability-grid">';
    能力序.forEach(function (id) {
      var 信息 = 能力信息[id];
      html += 能力卡(id, 信息.名, 能力说明(id, 规则), 'checkbox', 名称, 数组.indexOf(id) !== -1, false);
    });
    if (Array.isArray(能力)) {
      能力.forEach(function (id, 索引) {
        if (!已知能力(id)) {
          html += 能力卡(id, '未识别能力', 文本(id) + ' · 需校正', 'checkbox', 名称, 数组.indexOf(id) === 索引, true);
        }
      });
    }
    html += '</div>';
    if (禁用) {
      html = html.replace(/<input /g, '<input disabled ');
    }
    return html;
  }

  function 非数组能力(值) {
    var html = '<label class="t110-raw-ability"><span>出生能力需校正</span>' +
      '<select class="t110-select" data-t110-abilities-raw>' +
      '<option value="' + 转义(值) + '" data-t110-raw selected>保留未识别值 · ' + 转义(值) + '</option>' +
      '<option value="" data-t110-empty>改为无</option>';
    能力序.forEach(function (id) {
      html += '<option value="' + id + '" data-t110-single>改为' + 能力信息[id].名 + '</option>';
    });
    return html + '</select></label>';
  }

  function 界面(model) {
    var 值 = 取模型(model);
    var 前缀 = 't110-' + (实例序 += 1);
    var 能力异常 = !Array.isArray(值.能力) || 值.能力.some(function (id) { return !已知能力(id); });
    var 非法 = !合法等级(值.等级) || 能力异常 ||
      typeof 值.等级开启 !== 'boolean' || typeof 值.能力开启 !== 'boolean' ||
      typeof 值.官方赛事NPC默认八阶 !== 'boolean';
    var 高级 = !Array.isArray(值.能力) || 值.能力.length > 1 || 能力异常;
    var 档位 = 高级 ? 'advanced' : 'simple';
    var 境界名 = 合法等级(值.等级) ? 境界[值.等级 - 1] : '待校正';
    var html = '<section class="t110-trainer" data-t110-mode="' + 档位 + '" aria-label="训练家作者配置">';

    html += '<header class="t110-header"><div><p class="t110-eyebrow">训练家 · 作者配置</p>' +
      '<h2>成长规则与开局默认值</h2></div><span class="t110-pill">作品配置</span></header>' +
      '<p class="t110-flow">设置成长规则、玩家与官方赛事 NPC 的开局默认值。</p>';

    html += '<div class="t110-mode" role="group" aria-label="配置档位">' +
      '<button type="button" data-t110-mode-button="simple" aria-pressed="' + (!高级) + '"><strong>简单</strong><span>无或一种</span></button>' +
      '<button type="button" data-t110-mode-button="advanced" aria-pressed="' + 高级 + '"><strong>高级</strong><span>能力多选与 NPC</span></button>' +
      '</div>';

    if (非法) {
      html += '<div class="t110-invalid" role="alert">配置含未识别值，已保留供校正；本页不会自动改成有效配置。</div>';
    }

    html += '<section class="t110-card" aria-labelledby="' + 前缀 + '-switches">' +
      '<h3 id="' + 前缀 + '-switches">成长开关</h3>' +
      开关行('等级开启', '等级差加成', 值.等级开启, 前缀 + '-level-enabled',
        '开启时，等级高方的非 HP 五维获得正差加成，低方不扣属性；关闭后不再产生这部分加成。等级与境界称呼仍保留，作者规则也继续保留并可编辑。') +
      开关行('能力开启', '常驻能力加成', 值.能力开启, 前缀 + '-ability-enabled',
        '关闭后，训练家常驻能力不参与战斗加成；已选能力和作者规则仍保留并可编辑。此开关不改变 Mega 手环等机制资格。') +
      '</section>';

    html += 成长规则卡(值.成长规则, 前缀);

    html += '<div class="t110-defaults-head"><h3 id="' + 前缀 + '-defaults">开局默认值</h3>' +
      问号('了解开局默认值', '这里的玩家等级和出生能力是建立新游戏玩家记录时采用的默认值，不是玩家在对话中临时修改自己的数值。官方赛事 NPC 默认值也只处理未单独指定等级的 NPC。实际战斗使用开战时保存的作品规则快照。') + '</div>';

    html += '<section class="t110-card" aria-labelledby="' + 前缀 + '-level">' +
      '<div class="t110-card-head"><h3 id="' + 前缀 + '-level">玩家开局等级</h3>' +
      '<span class="t110-realm" data-t110-realm>' + 转义(境界名) + '</span></div>' +
      '<label class="t110-field"><span>玩家默认等级</span>' +
      '<select class="t110-select" data-t110-level>' + 等级选项(值.等级) + '</select></label>' +
      '</section>';

    html += '<section class="t110-card" aria-labelledby="' + 前缀 + '-birth">' +
      '<div class="t110-card-head"><h3 id="' + 前缀 + '-birth">玩家开局出生能力</h3>' +
      问号('了解出生能力选择', '简单档只选无或一种；高级档可组合选择。这里设置玩家开局默认值，以后仍可通过训练获得新能力。') + '</div>';

    if (Array.isArray(值.能力)) {
      html += '<div data-t110-simple-panel data-t110-panel="simple"' + (高级 ? ' hidden' : '') + '>' +
        简单能力(值.能力, 前缀 + '-birth-simple', 高级, 值.成长规则) + '</div>' +
        '<div data-t110-advanced-panel data-t110-panel="advanced"' + (高级 ? '' : ' hidden') + '>' +
        高级能力(值.能力, 前缀 + '-birth-advanced', !高级, 值.成长规则) + '</div>';
    } else {
      html += 非数组能力(值.能力);
    }
    html += '</section>';

    html += '<section class="t110-card" data-t110-advanced-panel aria-labelledby="' + 前缀 + '-npc"' + (高级 ? '' : ' hidden') + '>' +
      '<h3 id="' + 前缀 + '-npc">官方赛事 NPC 开局默认值</h3>' +
      开关行('官方赛事NPC默认八阶', '未单独指定时使用八阶', 值.官方赛事NPC默认八阶, 前缀 + '-npc-default',
        '开启时，官方赛事 NPC 在未单独指定等级时按八阶（冠军）处理；这是作者设置的开局默认值，不改动玩家等级，也不覆盖 NPC 的单独配置。') +
      '</section>';

    html += '<footer class="t110-footer"><span>成长规则与开局默认值保存到当前作品。</span>' +
      '<span>Mega 手环等资格保留，不在本页修改。</span></footer>' +
      '<p class="t110-status" data-t110-status role="status" aria-live="polite"></p>' +
      '</section>';
    return html;
  }

  function 根节点(container) {
    if (!container) return null;
    if (container.classList && container.classList.contains('t110-trainer')) return container;
    return container.querySelector ? container.querySelector('.t110-trainer') : null;
  }

  function 读开关(根, 键) {
    var 控件 = 根.querySelector('[data-t110-switch="' + 键 + '"]');
    if (!控件) throw new Error('训练家界面缺少开关：' + 键);
    if (控件.type === 'checkbox') return 控件.checked;
    var 选项 = 控件.options[控件.selectedIndex];
    if (选项 && 选项.hasAttribute('data-t110-boolean')) return 选项.value === 'true';
    return 选项 ? 选项.value : '';
  }

  function 读能力(根, 档位) {
    var 原始 = 根.querySelector('[data-t110-abilities-raw]');
    if (原始) {
      var 原始选项 = 原始.options[原始.selectedIndex];
      if (!原始选项 || 原始选项.hasAttribute('data-t110-raw')) return 原始选项 ? 原始选项.value : '';
      if (原始选项.hasAttribute('data-t110-empty')) return [];
      return [原始选项.value];
    }
    var 面板 = 根.querySelector('[data-t110-panel="' + 档位 + '"]');
    if (!面板) throw new Error('训练家界面缺少出生能力面板');
    var 已选 = 面板.querySelectorAll('[data-t110-ability]:checked');
    var 结果 = [];
    for (var i = 0; i < 已选.length; i += 1) {
      if (档位 === 'simple' && 已选[i].value === '') return [];
      结果.push(已选[i].value);
    }
    return 结果;
  }

  function 读规则整数(控件, 名称) {
    if (控件.value === '') throw new Error('成长规则的' + 名称 + '不能为空');
    return Number(控件.value);
  }

  function 读成长规则(组件根) {
    var 比例控件 = 组件根.querySelector('[data-t110-rule-rate]');
    if (!比例控件) throw new Error('训练家界面缺少等级差每阶百分比');
    var 规则 = {
      等级差每阶百分比: 读规则整数(比例控件, '等级差每阶百分比'),
      能力加成: {}
    };
    能力序.forEach(function (id) {
      var 加成 = {};
      属性序.forEach(function (属性) {
        var 名称 = 能力信息[id].名 + 属性 + '基础等级加成';
        var 控件 = 组件根.querySelector('[data-t110-rule-ability="' + id + '"][data-t110-rule-stat="' + 属性 + '"]');
        if (!控件) throw new Error('训练家界面缺少' + 名称);
        加成[属性] = 读规则整数(控件, 名称);
      });
      规则.能力加成[id] = 加成;
    });
    return 规范成长规则(规则);
  }

  function 读取(container) {
    var 根 = 根节点(container);
    if (!根) throw new Error('读取训练家界面时需要组件根节点或其容器');
    var 档位 = 根.getAttribute('data-t110-mode') === 'advanced' ? 'advanced' : 'simple';
    var 等级控件 = 根.querySelector('[data-t110-level]');
    if (!等级控件) throw new Error('训练家界面缺少等级选择');
    var 等级选项 = 等级控件.options[等级控件.selectedIndex];
    var 等级 = 等级选项 && !等级选项.hasAttribute('data-t110-raw') ? Number(等级选项.value) : (等级选项 ? 等级选项.value : '');
    return {
      等级: 等级,
      能力: 读能力(根, 档位),
      等级开启: 读开关(根, '等级开启'),
      能力开启: 读开关(根, '能力开启'),
      官方赛事NPC默认八阶: 读开关(根, '官方赛事NPC默认八阶'),
      成长规则: 读成长规则(根)
    };
  }

  function 样式() {
    return [
      '.t110-trainer{--t110-bg:#f6efe5;--t110-card:#fffaf4;--t110-raised:#ffffff;--t110-ink:#40362f;--t110-muted:#786a60;--t110-line:#e4d4c2;--t110-accent:#925d3b;--t110-accent-soft:#f1dfcd;--t110-focus:#70452d;width:100%;max-width:46rem;min-width:0;padding:1.25rem;border:1px solid var(--t110-line);border-radius:1.25rem;background:var(--t110-bg);color:var(--t110-ink);font-family:var(--font,system-ui),"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif;font-size:.875rem;line-height:1.55;box-sizing:border-box}',
      '.t110-trainer *{box-sizing:border-box}',
      '.t110-trainer label{height:auto;min-width:0;white-space:normal}',
      '.t110-trainer [hidden]{display:none!important}',
      '.t110-trainer button,.t110-trainer input,.t110-trainer select{font:inherit}',
      '.t110-trainer button,.t110-trainer select,.t110-trainer summary{touch-action:manipulation}',
      '.t110-trainer .t110-header{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem}',
      '.t110-trainer .t110-eyebrow{margin:0 0 .2rem;color:var(--t110-accent);font-size:.72rem;font-weight:700;letter-spacing:.08em}',
      '.t110-trainer h2,.t110-trainer h3,.t110-trainer p{margin-top:0}',
      '.t110-trainer h2{margin-bottom:0;font-size:1.3rem;line-height:1.3}',
      '.t110-trainer h3{margin-bottom:0;font-size:.96rem}',
      '.t110-trainer .t110-pill{flex:0 0 auto;padding:.28rem .7rem;border:1px solid #ddc5ab;border-radius:999px;background:var(--t110-accent-soft);color:#74472e;font-size:.75rem;font-weight:700}',
      '.t110-trainer .t110-flow{margin:.55rem 0 1rem;color:var(--t110-muted);font-size:.82rem}',
      '.t110-trainer .t110-mode{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem;margin-bottom:1rem;padding:.3rem;border:1px solid var(--t110-line);border-radius:1rem;background:#eadfd2}',
      '.t110-trainer .t110-mode button{min-width:0;min-height:3.2rem;padding:.55rem .7rem;border:1px solid transparent;border-radius:.78rem;background:transparent;color:var(--t110-muted);cursor:pointer;transition:background .16s,border-color .16s,color .16s}',
      '.t110-trainer .t110-mode button strong,.t110-trainer .t110-mode button span{display:block}',
      '.t110-trainer .t110-mode button span{font-size:.72rem;font-weight:400}',
      '.t110-trainer .t110-mode button[aria-pressed="true"]{border-color:#ddc9b6;background:var(--t110-raised);color:var(--t110-accent);box-shadow:0 .15rem .55rem rgba(91,63,42,.08)}',
      '.t110-trainer .t110-invalid{margin-bottom:1rem;padding:.7rem .85rem;border:1px solid #cda99b;border-radius:.85rem;background:#fbefea;color:#774a3e}',
      '.t110-trainer .t110-card{position:relative;min-width:0;margin-top:.75rem;padding:1rem;border:1px solid var(--t110-line);border-radius:1rem;background:var(--t110-card);box-shadow:0 .2rem .8rem rgba(96,67,43,.045)}',
      '.t110-trainer .t110-card-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;margin-bottom:.8rem}',
      '.t110-trainer .t110-rules{border-color:#d9bd9f;background:linear-gradient(145deg,#fffaf4,#fbf1e5)}',
      '.t110-trainer .t110-rule-rate{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.7rem .8rem;border:1px solid var(--t110-line);border-radius:.85rem;background:var(--t110-raised);font-weight:650}',
      '.t110-trainer .t110-rule-rate-control{display:inline-flex;align-items:center;gap:.4rem;color:var(--t110-accent);font-weight:750}',
      '.t110-trainer .t110-rule-rate input{width:6rem;min-height:2.75rem;padding:.55rem .65rem;border:1px solid #d6c2ae;border-radius:.75rem;background:#fff;color:var(--t110-ink);text-align:right}',
      '.t110-trainer .t110-rule-abilities{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.65rem;margin-top:.75rem}',
      '.t110-trainer .t110-rule-ability{min-width:0;margin:0;padding:.65rem;border:1px solid var(--t110-line);border-radius:.85rem;background:rgba(255,255,255,.72)}',
      '.t110-trainer .t110-rule-ability legend{padding:0 .35rem;color:var(--t110-accent);font-weight:750}',
      '.t110-trainer .t110-rule-stats{display:grid;gap:.45rem}',
      '.t110-trainer .t110-rule-stat{display:grid;grid-template-columns:minmax(0,1fr) minmax(3.6rem,4.2rem);align-items:center;gap:.4rem;color:var(--t110-muted);font-size:.78rem}',
      '.t110-trainer .t110-rule-select{min-height:2.5rem;padding:.4rem .45rem}',
      '.t110-trainer .t110-defaults-head{display:flex;align-items:center;gap:.45rem;margin:1.1rem .1rem 0}',
      '.t110-trainer .t110-setting{display:flex;align-items:center;justify-content:space-between;gap:.75rem;min-width:0;padding:.65rem 0}',
      '.t110-trainer .t110-setting+.t110-setting{border-top:1px dashed var(--t110-line)}',
      '.t110-trainer .t110-setting-name{display:flex;align-items:center;gap:.4rem;min-width:0;font-weight:650}',
      '.t110-trainer .t110-help{position:relative;flex:0 0 auto;margin-left:auto}',
      '.t110-trainer .t110-help summary{display:grid;place-items:center;width:1.5rem;height:1.5rem;border:1px solid #d7c3b0;border-radius:50%;background:#f6ebdf;color:var(--t110-accent);cursor:pointer;font-size:.75rem;font-weight:800;list-style:none;user-select:none}',
      '.t110-trainer .t110-help summary::-webkit-details-marker{display:none}',
      '.t110-trainer .t110-help:not([open]) .t110-help-body{display:none}',
      '.t110-trainer .t110-help-body{position:absolute;z-index:20;top:calc(100% + .45rem);right:0;width:min(18rem,calc(100vw - 3rem));padding:.75rem .85rem;border:1px solid var(--t110-line);border-radius:.8rem;background:var(--t110-raised);box-shadow:0 .55rem 1.4rem rgba(73,49,31,.14);color:var(--t110-ink);font-size:.78rem;font-weight:400;line-height:1.65}',
      '.t110-trainer .t110-switch{display:inline-flex;align-items:center;gap:.45rem;flex:0 0 auto;min-height:2.75rem;cursor:pointer}',
      '.t110-trainer .t110-switch input{position:absolute;width:1px;height:1px;margin:0;opacity:0}',
      '.t110-trainer .t110-switch-track{display:flex;align-items:center;width:2.65rem;height:1.5rem;padding:.18rem;border:1px solid #cdbba8;border-radius:999px;background:#ddd1c4;transition:background .16s,border-color .16s}',
      '.t110-trainer .t110-switch-track span{display:block;width:1.05rem;height:1.05rem;border-radius:50%;background:#fff;box-shadow:0 .08rem .25rem rgba(60,40,25,.18);transition:transform .16s}',
      '.t110-trainer .t110-switch input:checked+.t110-switch-track{border-color:var(--t110-accent);background:var(--t110-accent)}',
      '.t110-trainer .t110-switch input:checked+.t110-switch-track span{transform:translateX(1.08rem)}',
      '.t110-trainer .t110-switch input:focus-visible+.t110-switch-track{outline:3px solid rgba(112,69,45,.28);outline-offset:3px}',
      '.t110-trainer .t110-switch-word{color:var(--t110-muted);font-size:.76rem}',
      '.t110-trainer .t110-realm{padding:.2rem .65rem;border-radius:999px;background:var(--t110-accent-soft);color:#74472e;font-size:.76rem;font-weight:700}',
      '.t110-trainer .t110-field{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:.75rem;color:var(--t110-muted)}',
      '.t110-trainer .t110-select{width:100%;min-width:0;min-height:2.75rem;padding:.55rem .7rem;border:1px solid #d6c2ae;border-radius:.75rem;background:var(--t110-raised);color:var(--t110-ink)}',
      '.t110-trainer .t110-switch-raw{max-width:12rem}',
      '.t110-trainer .t110-panel-note{margin:0 0 .65rem;color:var(--t110-muted);font-size:.78rem}',
      '.t110-trainer .t110-ability-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.6rem}',
      '.t110-trainer .t110-choice{position:relative;min-width:0;cursor:pointer}',
      '.t110-trainer .t110-choice input{position:absolute;width:1px;height:1px;margin:0;opacity:0}',
      '.t110-trainer .t110-choice-body{display:flex;flex-direction:column;justify-content:center;min-height:4.5rem;padding:.7rem .8rem;border:1px solid var(--t110-line);border-radius:.85rem;background:var(--t110-raised);transition:border-color .16s,background .16s}',
      '.t110-trainer .t110-choice-body strong{font-size:.9rem}',
      '.t110-trainer .t110-choice-body small{margin-top:.15rem;color:var(--t110-muted);font-size:.72rem;overflow-wrap:anywhere}',
      '.t110-trainer .t110-choice input:checked+.t110-choice-body{border-color:var(--t110-accent);background:var(--t110-accent-soft);box-shadow:inset 0 0 0 1px var(--t110-accent)}',
      '.t110-trainer .t110-choice input:focus-visible+.t110-choice-body{outline:3px solid rgba(112,69,45,.28);outline-offset:2px}',
      '.t110-trainer .t110-choice-invalid .t110-choice-body{border-style:dashed}',
      '.t110-trainer .t110-raw-ability{display:grid;gap:.45rem;color:var(--t110-muted)}',
      '.t110-trainer .t110-footer{display:flex;flex-wrap:wrap;gap:.4rem 1rem;margin-top:1rem;color:var(--t110-muted);font-size:.75rem}',
      '.t110-trainer .t110-status{min-height:1.35em;margin:.55rem 0 0;color:var(--t110-accent);font-size:.78rem}',
      '[data-bp-trainer] .t110-save-primary{display:flex;align-items:center;justify-content:center;width:100%;max-width:46rem;min-height:3.35rem;margin:1rem 0 0;padding:.8rem 1.25rem;border:1px solid #70452d;border-radius:1rem;background:linear-gradient(135deg,#a46b43,#835033);color:#fffaf4;box-shadow:0 .3rem .9rem rgba(96,67,43,.2);box-sizing:border-box;font:inherit;font-size:1rem;font-weight:800;letter-spacing:.02em;cursor:pointer;touch-action:manipulation;transition:background .16s,box-shadow .16s,transform .16s}',
      '[data-bp-trainer] .t110-save-primary:not(:disabled):hover{background:linear-gradient(135deg,#925d3b,#70452d);box-shadow:0 .4rem 1.05rem rgba(96,67,43,.25);transform:translateY(-1px)}',
      '[data-bp-trainer] .t110-save-primary:focus-visible{outline:3px solid rgba(112,69,45,.32);outline-offset:3px}',
      '[data-bp-trainer] .t110-save-primary:disabled{opacity:.62;cursor:wait;transform:none}',
      '.t110-trainer button:focus-visible,.t110-trainer select:focus-visible,.t110-trainer summary:focus-visible,.t110-trainer .t110-rule-rate input:focus-visible{outline:3px solid rgba(112,69,45,.28);outline-offset:3px}',
      '@media(max-width:680px){.t110-trainer .t110-rule-abilities{grid-template-columns:1fr}.t110-trainer .t110-rule-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media(max-width:480px){.t110-trainer{padding:1rem;border-radius:1rem}.t110-trainer .t110-header{align-items:flex-start}.t110-trainer .t110-pill{padding:.22rem .55rem;font-size:.7rem}.t110-trainer .t110-card{padding:.85rem}.t110-trainer .t110-setting{align-items:flex-start}.t110-trainer .t110-field{grid-template-columns:1fr;gap:.4rem}.t110-trainer .t110-help{position:static}.t110-trainer .t110-help-body{left:.6rem;right:.6rem;top:auto;width:auto;margin-top:.45rem}}',
      '@media(max-width:350px){.t110-trainer .t110-ability-grid,.t110-trainer .t110-rule-stats{grid-template-columns:1fr}.t110-trainer .t110-mode button{padding-inline:.4rem}.t110-trainer .t110-setting,.t110-trainer .t110-rule-rate{flex-wrap:wrap}}',
      '@media(prefers-reduced-motion:reduce){.t110-trainer .t110-mode button,.t110-trainer .t110-switch-track,.t110-trainer .t110-switch-track span,.t110-trainer .t110-choice-body,[data-bp-trainer] .t110-save-primary{transition:none}}'
    ].join('');
  }

  function 状态(根, 话) { var p = 根 && 根.querySelector('[data-t110-status]'); if (p) p.textContent = 话; }
  function 切档(根, 档位) {
    if (!根 || ['simple', 'advanced'].indexOf(档位) < 0) return false;
    var 当前 = 读取(根);
    if (!Array.isArray(当前.能力) || (档位 === 'simple' && 当前.能力.length > 1)) {
      状态(根, '简单档只选无或一种，请先在高级档减少选择。'); return false;
    }
    var 目标 = 根.querySelector('[data-t110-panel="' + 档位 + '"]');
    if (目标) 目标.querySelectorAll('[data-t110-ability]').forEach(function (控件) {
      控件.checked = 档位 === 'simple' && !当前.能力.length ? 控件.value === '' : 当前.能力.indexOf(控件.value) >= 0;
    });
    根.setAttribute('data-t110-mode', 档位);
    根.querySelectorAll('[data-t110-mode-button]').forEach(function (钮) { 钮.setAttribute('aria-pressed', String(钮.getAttribute('data-t110-mode-button') === 档位)); });
    根.querySelectorAll('[data-t110-simple-panel],[data-t110-advanced-panel]').forEach(function (面板) {
      var 高 = 面板.hasAttribute('data-t110-advanced-panel');
      面板.hidden = 高 ? 档位 !== 'advanced' : 档位 !== 'simple';
      面板.querySelectorAll('input,select').forEach(function (控件) { 控件.disabled = 面板.hidden; });
    });
    状态(根, 档位 === 'advanced' ? '高级档可组合选择能力。' : '简单档选无或一种。'); return true;
  }
  function 更新境界(根) {
    var 选 = 根.querySelector('[data-t110-level]'), 徽 = 根.querySelector('[data-t110-realm]');
    if (选 && 徽) { var 项 = 选.options[选.selectedIndex]; 徽.textContent = 项 && !项.hasAttribute('data-t110-raw') ? (境界[Number(项.value) - 1] || '待校正') : '待校正'; }
  }
  根.训练家界面 = {
    界面: 界面,
    样式: 样式,
    读取: 读取, 切档: 切档, 更新境界: 更新境界, 状态: 状态
  };
}(typeof window !== 'undefined' ? window : globalThis));
