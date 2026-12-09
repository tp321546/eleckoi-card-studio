/* ============================================================
   跑团模组页.js · 独立「🎲 跑团板块」作者工坊（与战斗模组严格互斥）
   ------------------------------------------------------------
   四层渐进架构：
     · 互斥守卫条：已启用战斗模组时禁止双开，一键引导去关闭战斗模组
     · Layer 1：4 套基础框架卡片（套用规则+示例故事 / 仅规则骨架 / 清空示例）
     · Layer 2：7 张零代码增量表（100% ELE-023 下拉联动 + AI 补丁导入器）
     · Layer 3：折叠高级底层积木工坊（改骰子/比较器/干涉/派生DAG/孤儿重映射）
     · 实时 6 项 0-Token 门禁条 + 真随机模拟掷骰与零数字契约预览
   ============================================================ */
(function (根) {
  'use strict';

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d); }
  function 整数(x, d) { return Math.round(数(x, d)); }
  function 是数组(x) { return Array.isArray(x); }
  function 是对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function 问(说明) {
    try { return (typeof 根.问 === 'function') ? 根.问(说明) : ''; } catch (e) { return ''; }
  }
  function 模(名) { return 根 && 根[名] ? 根[名] : null; }

  var 本地状态 = {
    脏: false,
    选场景: 0,
    AI补丁文本: '',
    AI补丁预览: null,
    AI补丁错: '',
    模拟预设索引: 0,
    模拟场景索引: 0,
    模拟热点索引: 0,
    模拟结果: null
  };

  function 战斗冲突() {
    var B = 模('战斗模组判据');
    var card = (根.CARDINFO && 是对象(根.CARDINFO)) ? 根.CARDINFO : null;
    return !!(B && typeof B.有战斗模组 === 'function' && card && B.有战斗模组(card));
  }

  function 读设置() {
    var card = (根.CARDINFO && 是对象(根.CARDINFO)) ? 根.CARDINFO : {};
    if (card.跑团模组 && 是对象(card.跑团模组)) return 深(card.跑团模组);
    var lib = 模('跑团规则库');
    var base = lib ? lib.取框架('coc7e', { 含示例: true }) : { 启用: false, 版本: 1, 格式: 'eleckoi.trpg-pack', 框架: 'coc7e' };
    base.启用 = false;
    return base;
  }

  function 写设置(pack, o) {
    var opts = o || {};
    if (!根.CARDINFO || !是对象(根.CARDINFO)) 根.CARDINFO = {};
    根.CARDINFO.跑团模组 = 深(pack);
    本地状态.脏 = true;
    try {
      if (根.待应用 && typeof 根.待应用.记 === 'function') {
        根.待应用.记('trpg', '「跑团板块」已修改，点击「应用到卡里」写入变量、EJS与正则', 应用到卡);
      }
    } catch (e) {}
    if (!opts.不保存卡 && 根.STORE && 根.STORE.live && typeof 根.STORE.saveCard === 'function') {
      try { 根.STORE.saveCard(); } catch (e2) {}
    }
    if (!opts.不重画) 刷新当前页();
  }

  function 刷新当前页() {
    var box = typeof document !== 'undefined' ? document.getElementById('trpg') : null;
    if (box) 进入(box);
  }

  function 下拉选项(列, 当前, 空话) {
    var cur = 文(当前);
    var out = [];
    if (空话 != null) out.push('<option value=""' + (cur ? '' : ' selected') + '>' + esc(空话) + '</option>');
    var seen = {};
    if (cur && !(列 || []).some(function (x) { return (typeof x === 'string' ? x : x.id) === cur; })) {
      out.push('<option value="' + esc(cur) + '" selected>' + esc(cur) + '（已缺失）</option>');
      seen[cur] = 1;
    }
    (列 || []).forEach(function (x) {
      var id = typeof x === 'string' ? x : 文(x && x.id);
      var name = typeof x === 'string' ? x : (文(x && (x.name || x.title || x.label)) || id);
      if (!id || seen[id]) return;
      seen[id] = 1;
      out.push('<option value="' + esc(id) + '"' + (id === cur ? ' selected' : '') + '>' + esc(name) + '</option>');
    });
    if (!out.length) out.push('<option value="">（当前为空）</option>');
    return out.join('');
  }

  /* ---------------- 孤儿引用重映射弹窗 ---------------- */
  function 查孤儿(pack) {
    var K = 模('跑团内核');
    return K ? K.查孤儿引用(pack) : [];
  }

  function 映射孤儿(pack, mapping) {
    var K = 模('跑团内核');
    return K ? K.重映射引用(pack, mapping) : { pack: pack, changed: 0 };
  }

  function 候选列表(pack, kind) {
    var map = {
      attr: pack.属性,
      derived: pack.派生,
      resource: pack.资源,
      skill: pack.技能,
      item: pack.道具,
      tag: pack.标签,
      scene: pack.场景,
      clue: pack.线索,
      threat: pack.威胁,
      clock: pack.时钟,
      deck: pack.牌堆,
      ability: pack.特技,
      npc: pack.人物,
      ending: pack.结局
    };
    return map[kind] || [];
  }

  function 弹孤儿重映射窗(newPack, orphans, onApply) {
    if (!orphans || !orphans.length || typeof document === 'undefined' || !document.body) {
      onApply(newPack);
      return;
    }
    var unique = [];
    var seen = {};
    orphans.forEach(function (o) {
      var k = o.kind + ':' + o.id;
      if (!seen[k]) { seen[k] = 1; unique.push(o); }
    });
    var mask = document.createElement('div');
    mask.className = 'dlg-mask';
    var rows = unique.map(function (o) {
      var cands = 候选列表(newPack, o.kind);
      return '<div class="trpg-row" style="margin:6px 0">' +
        '<span class="trpg-tag">' + esc(o.kind + ':' + o.id) + '</span>' +
        '<span>→ 改为</span>' +
        '<select class="trpg-sel" data-orphan-map="' + esc(o.kind + ':' + o.id) + '">' +
        下拉选项(cands, '', '— 保持悬空待手改 —') +
        '</select></div>';
    }).join('');
    mask.innerHTML = '<div class="dlg-box">' +
      '<div class="dlg-h">发现 ' + orphans.length + ' 处孤儿引用（自动重映射器）</div>' +
      '<div class="dlg-b"><p class="trpg-note">切换规则骨架或删除字段后，以下已有剧情/热点仍引用旧名字。选好新目标后一次自动批量替换：</p>' + rows + '</div>' +
      '<div class="dlg-f">' +
      '<button type="button" class="run-btn" data-om-ok="1">自动重映射并应用</button>' +
      '<button type="button" class="run-btn ghost" data-om-cancel="1">直接保留原引用</button>' +
      '</div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      if (e.target.closest('[data-om-ok]')) {
        var mapping = {};
        Array.prototype.forEach.call(mask.querySelectorAll('[data-orphan-map]'), function (sel) {
          if (sel.value) mapping[sel.getAttribute('data-orphan-map')] = sel.value;
        });
        var res = 映射孤儿(newPack, mapping);
        mask.remove();
        onApply(res.pack);
      } else if (e.target.closest('[data-om-cancel]')) {
        mask.remove();
        onApply(newPack);
      }
    });
  }

  /* ---------------- 业务动作 ---------------- */
  function 套用框架(frameworkId, 含示例) {
    if (战斗冲突()) return { ok: false, 错: '当前卡已启用战斗模组，请先在战斗规则页关闭后再启用跑团板块' };
    var lib = 模('跑团规则库');
    if (!lib) return { ok: false, 错: '跑团规则库未加载' };
    var cur = 读设置();
    var next = lib.取框架(frameworkId, { 含示例: 含示例 !== false });
    if (含示例 === false && cur && (cur.场景 && cur.场景.length || cur.线索 && cur.线索.length)) {
      next.场景 = 深(cur.场景 || []);
      next.线索 = 深(cur.线索 || []);
      next.威胁 = 深(cur.威胁 || []);
      next.时钟 = 深(cur.时钟 || []);
      next.牌堆 = 深(cur.牌堆 || []);
      next.开场白 = cur.开场白 || '';
    }
    next.启用 = true;
    var orphans = 查孤儿(next);
    if (orphans.length && typeof document !== 'undefined') {
      弹孤儿重映射窗(next, orphans, function (fixed) { 写设置(fixed); });
      return { ok: true, pendingRemap: true };
    }
    写设置(next);
    return { ok: true, pack: next };
  }

  function 清空示例() {
    var lib = 模('跑团规则库');
    if (!lib) return;
    var cur = 读设置();
    var cleaned = lib.清空示例故事(cur);
    cleaned.启用 = cur.启用 !== false;
    写设置(cleaned);
  }

  function 校验当前(pack入) {
    var K = 模('跑团内核');
    if (!K) return { ok: false, issues: [{ level: 'red', gate: 0, msg: '跑团内核未加载' }], redCount: 1, yellowCount: 0 };
    var p = pack入 || 读设置();
    var entries = (根.CARD && 根.CARD.entries) || [];
    return K.校验全部(p, entries);
  }

  function 应用AI补丁(jsonText) {
    var lib = 模('跑团规则库');
    var K = 模('跑团内核');
    if (!lib || !K) return { ok: false, 错: '缺少跑团内核或规则库' };
    var obj;
    try { obj = JSON.parse(String(jsonText || '')); }
    catch (e) { return { ok: false, 错: 'JSON 解析失败：' + e.message }; }
    var out = lib.应用增量补丁(读设置(), obj);
    out.pack.启用 = true;
    var check = K.校验全部(out.pack, (根.CARD && 根.CARD.entries) || []);
    return { ok: true, pack: out.pack, added: out.added, check: check };
  }

  async function 应用到卡() {
    if (战斗冲突()) {
      if (typeof 根.说一句 === 'function') 根.说一句('请先关闭战斗模组再应用跑团板块');
      return false;
    }
    var J = 模('跑团进卡');
    var K = 模('跑团内核');
    if (!J || !K) return false;
    var pack = 读设置();
    pack.启用 = true;
    var norm = K.规范化别名(pack);
    pack = norm.pack;
    var preCheck = K.校验全部(pack, (根.CARD && 根.CARD.entries) || [], { strictExport: false });
    if (!preCheck.ok) {
      if (typeof 根.说一句 === 'function') 根.说一句('跑团板块还有 ' + preCheck.redCount + ' 项红错未修，请先处理门禁红灯再应用');
      刷新当前页();
      return false;
    }
    写设置(pack, { 不重画: true, 不保存卡: true });

    var activeSceneTitles = Object.create(null);
    (pack.场景 || []).forEach(function (sc) {
      if (sc && 文(sc.name)) activeSceneTitles['跑团公开场景·' + 文(sc.name)] = true;
    });
    var activeNpcTitles = Object.create(null);
    (pack.人物 || []).forEach(function (npc) {
      if (npc && 文(npc.name)) activeNpcTitles['跑团公开人物·' + 文(npc.name)] = true;
    });

    var deps = {
      含公开场景词条: true,
      upsertVar: function (v) {
        if (typeof 根.VARS === 'undefined' || !根.VARS) return;
        根.VARS.variables = 根.VARS.variables || [];
        var hit = 根.VARS.variables.filter(function (x) { return x && x.title === v.title; })[0];
        if (hit) {
          hit.type = 'string';
          hit.readMode = 'on_demand';
          hit.enabled = true;
          hit.updateRule = v.updateRule;
          hit.updateRuleManual = true;
        } else {
          根.VARS.variables.push({
            id: v.id, title: v.title, objectId: '', enabled: true, type: 'string',
            defaultValue: '', description: v.说明, updateRule: v.updateRule, updateRuleManual: true,
            readMode: 'on_demand', order: 根.VARS.variables.length + 1, conds: []
          });
        }
      },
      saveVars: function () {
        return (根.STORE && typeof 根.STORE.saveVars === 'function') ? 根.STORE.saveVars() : Promise.resolve();
      },
      upsertEntry: async function (en) {
        if (typeof 根.CARD === 'undefined' || !根.CARD || !根.STORE) return;
        var hit = (根.CARD.entries || []).filter(function (x) { return x && x.title === en.title; })[0];
        var payload = {
          title: en.title,
          board: en.board,
          sub: en.sub,
          flags: en.flags || ['public'],
          content: en.content || { mode: 'plain_text', role: 'standard' },
          hint: en.hint || '',
          hintUse: en.hintUse !== false,
          aliases: en.aliases || [],
          importance: en.importance != null ? en.importance : 3,
          body: en.body || ''
        };
        if (hit) {
          Object.assign(hit, payload);
          if (typeof 根.STORE.save === 'function') {
            await 根.STORE.save(hit.short, payload);
          }
        } else if (typeof 根.STORE.create === 'function') {
          await 根.STORE.create(en.board, en.sub, payload, false, null, true);
        }
      },
      upsertRegex: function (r) {
        if (typeof 根.REGEX_RULES === 'undefined') return;
        var hit = 根.REGEX_RULES.filter(function (x) { return x && (x.id === r.id || x.name === r.name); })[0];
        if (hit) Object.assign(hit, r);
        else 根.REGEX_RULES.push(深(r));
      },
      saveRegex: function () {
        return (根.STORE && typeof 根.STORE.saveRegex === 'function') ? 根.STORE.saveRegex(true) : Promise.resolve();
      },
      saveCard: function () {
        return (根.STORE && typeof 根.STORE.saveCard === 'function') ? 根.STORE.saveCard() : Promise.resolve();
      }
    };

    await J.落地(pack, deps);

    /* 清理已改名或删掉场景/人物遗留的旧公开词条 */
    if (根.CARD && 是数组(根.CARD.entries) && 根.STORE && typeof 根.STORE.remove === 'function') {
      var stale = 根.CARD.entries.filter(function (en) {
        if (!en || typeof en.title !== 'string') return false;
        if (en.title.indexOf('跑团公开场景·') === 0 && !activeSceneTitles[en.title]) return true;
        if (en.title.indexOf('跑团公开人物·') === 0 && !activeNpcTitles[en.title]) return true;
        return false;
      });
      for (var si = 0; si < stale.length; si++) {
        try { await 根.STORE.remove(stale[si].short); } catch (e) {}
      }
    }

    /* 若工程当前开场白全为空且跑团配置有开场白，自动填入默认开场（绝不覆盖作者手写开场） */
    if (文(pack.开场白) && 根.OPENINGS && 是数组(根.OPENINGS.items)) {
      var hasAnyOpen = 根.OPENINGS.items.some(function (x) { return x && 文(x.content); });
      if (!hasAnyOpen) {
        if (!根.OPENINGS.items.length) 根.OPENINGS.items.push({ id: 'opening-default', title: '默认开场', content: '' });
        根.OPENINGS.items[0].content = pack.开场白;
        if (根.STORE && typeof 根.STORE.saveOpenings === 'function') {
          try { await 根.STORE.saveOpenings(); } catch (e) {}
        }
      }
    }

    本地状态.脏 = false;
    try { if (根.待应用 && typeof 根.待应用.清 === 'function') 根.待应用.清('trpg'); } catch (e) {}
    if (typeof 根.说一句 === 'function') 根.说一句('跑团板块已写入变量、常驻演法、按需契约 EJS 与协议剥离正则');
    刷新当前页();
    return true;
  }

  function 门禁条HTML(check) {
    var html = '<div class="trpg-gates">' +
      '<span class="trpg-gate ' + (check.ok ? 'ok' : 'bad') + '">' + (check.ok ? '✓ 6 项 0-Token 门禁全绿' : ('✗ ' + check.redCount + ' 项红错待修')) + '</span>' +
      (check.yellowCount ? '<span class="trpg-pill">⚠ ' + check.yellowCount + ' 项黄灯提醒</span>' : '') +
      '<span class="trpg-pill">峰值存档 ' + check.ckptBytes + ' / 1500 B</span>' +
      (check.aliasChanges && check.aliasChanges.length ? '<span class="trpg-pill">别名自动归一 ' + check.aliasChanges.length + ' 处</span>' : '') +
      '</div>';
    if (check.issues && check.issues.length) {
      html += '<ul class="trpg-issue-list">' + check.issues.map(function (it) {
        return '<li class="' + esc(it.level) + '">[' + it.gate + '号门禁] ' + esc(it.msg) + '</li>';
      }).join('') + '</ul>';
    }
    return html;
  }

  function 局部刷门禁条(el, pack) {
    if (!el) return;
    var box = el.querySelector('#trpg-gates-bar');
    if (box) box.innerHTML = 门禁条HTML(校验当前(pack));
  }

  /* ---------------- 界面渲染 ---------------- */
  function 渲染(el) {
    if (!el) return;
    var p = 读设置();
    var conflict = 战斗冲突();
    var lib = 模('跑团规则库');
    var check = 校验当前(p);
    var frameworks = lib ? lib.列表() : [];
    var isSimple = (typeof 根.STATE !== 'undefined' && 根.STATE.ui === 'simple');

    var h = '<div class="trpg-wrap">';
    h += '<div class="trpg-head">' +
      '<div><h2 class="trpg-title">🎲 跑团板块（TRPG 零代码工坊）</h2>' +
      '<p class="trpg-sub">规则逻辑由引擎硬结算，AI 只负责依零数字契约演出；所有线索真相物理不进设定库。</p></div>' +
      '<div class="trpg-head-act">' +
      '<label class="trpg-switch"><input type="checkbox" id="trpg-enable"' + (p.启用 ? ' checked' : '') + (conflict ? ' disabled' : '') + '> 启用跑团板块</label>' +
      '<button type="button" class="run-btn" id="trpg-apply-card"' + (conflict ? ' disabled' : '') + '>✦ 应用到卡里' + (本地状态.脏 ? ' *' : '') + '</button>' +
      '</div></div>';

    if (conflict) {
      h += '<div class="trpg-banner bad">⚠ <b>互斥提示</b>：当前作品已启用「⚔ 战斗模组」。同一张卡不能同时启用战斗模组与跑团板块；若要做跑团卡，请先去「战斗规则」关闭战斗模组。<div style="margin-top:8px"><button type="button" class="run-btn ghost" data-trpg-goto-battle="1">前往关闭战斗模组</button></div></div>';
    }

    /* 6 项 0-Token 门禁状态条 */
    h += '<div id="trpg-gates-bar">' + 门禁条HTML(check) + '</div>';

    /* Layer 1：4 套基础框架卡片 */
    h += '<section class="trpg-sec"><div class="trpg-sec-h"><h3>一、挑选基础跑团框架（零代码起步）' + 问('选好即可直接出卡开玩；也可只取规则骨架自己写故事，绝不出错。') + '</h3>' +
      '<button type="button" class="run-btn ghost" id="trpg-clear-story"' + (conflict ? ' disabled' : '') + '>🧹 清空示例故事（只留规则骨架）</button></div>' +
      '<div class="trpg-fw-grid">';
    frameworks.forEach(function (fw) {
      var on = p.框架 === fw.id;
      h += '<article class="trpg-fw-card' + (on ? ' on' : '') + '">' +
        '<h4>' + esc(fw.name) + (on ? ' <span class="trpg-badge">当前</span>' : '') + '</h4>' +
        '<p>' + esc(fw.desc) + '</p>' +
        '<div class="trpg-row">' +
        '<button type="button" class="run-btn" data-trpg-fw="' + esc(fw.id) + '" data-demo="1"' + (conflict ? ' disabled' : '') + '>套用规则＋示例故事</button>' +
        '<button type="button" class="run-btn ghost" data-trpg-fw="' + esc(fw.id) + '" data-demo="0"' + (conflict ? ' disabled' : '') + '>仅套用规则骨架</button>' +
        '</div></article>';
    });
    h += '</div></section>';

    /* Layer 2：零代码增量表单（简单/详细均可用，详细展示全 7 表） */
    h += '<section class="trpg-sec"><div class="trpg-sec-h"><h3>二、零代码自由扩充内容（表驱动 · 全下拉防拼错）' + 问('新增的技能、道具、状态、场景热点、三层线索和时钟全部用下拉选择，不手写一行 JS。') + '</h3></div>';

    /* 2.0 作品名称、题材外观、自由度与开场白 */
    var themesList = (lib && typeof lib.主题列表 === 'function') ? lib.主题列表() : [];
    var hintModeVal = (p.自由度 && p.自由度.hintMode) || 'fold';
    var grantModeVal = (p.规则 && p.规则.dynamicGrantMode) || 'open';
    h += '<div class="trpg-card">' +
      '<div class="trpg-field-grid">' +
      '<label><span>跑团作品标题</span><input type="text" class="trpg-inp" data-trpg-root="名称" value="' + esc(p.名称 || '') + '"></label>' +
      '<label><span>建角方式</span><select class="trpg-sel" data-trpg-jc="mode">' +
      下拉选项([{ id: 'preset', name: '预设角色秒开团' }, { id: 'point_buy', name: '玩家点购自建' }, { id: 'roll', name: '真随机掷属性' }], (p.建角 && p.建角.mode) || 'preset') +
      '</select></label>' +
      '<label><span>视觉题材皮肤</span><select class="trpg-sel" data-trpg-root="主题">' +
      下拉选项(themesList, p.主题 || '', '按框架自动匹配') +
      '</select></label>' +
      '<label><span>行动灵感（@@O）默认策略</span><select class="trpg-sel" data-trpg-free="hintMode">' +
      下拉选项([{ id: 'fold', name: '默认折叠（自由输入优先）' }, { id: 'hide', name: '彻底隐藏（纯自由跑团）' }, { id: 'show', name: '直接展开（新手引导）' }], hintModeVal) +
      '</select></label>' +
      '<label><span>AI 动态成长与剧情变量</span><select class="trpg-sel" data-trpg-rule="dynamicGrantMode">' +
      下拉选项([{ id: 'open', name: '开放（因果门禁 + 奇遇试炼）' }, { id: 'disabled', name: '关闭（仅允许静态配表项）' }], grantModeVal) +
      '</select></label></div>' +
      '<label class="trpg-block-label"><span>开场背景导语（玩家开局第一眼看到的引子）</span><textarea class="trpg-ta" rows="2" data-trpg-root="开场白">' + esc(p.开场白 || '') + '</textarea></label>' +
      '</div>';

    /* 2.1 场景与热点表 */
    var scenes = p.场景 || [];
    if (本地状态.选场景 >= scenes.length) 本地状态.选场景 = 0;
    var curSc = scenes[本地状态.选场景] || null;
    h += '<details class="trpg-fold" open><summary>🗺 场景与热点（共 ' + scenes.length + ' 幕）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-row">' +
      '<select class="trpg-sel" id="trpg-sc-pick">' + scenes.map(function (s, idx) {
        return '<option value="' + idx + '"' + (idx === 本地状态.选场景 ? ' selected' : '') + '>' + esc(s.name || s.id) + '</option>';
      }).join('') + '</select>' +
      '<button type="button" class="run-btn ghost" id="trpg-add-scene">＋ 新增场景</button>' +
      (scenes.length > 1 ? '<button type="button" class="run-btn ghost" id="trpg-del-scene">删除当前场景</button>' : '') +
      '</div>';
    if (curSc) {
      h += '<div class="trpg-field-grid" style="margin-top:8px">' +
        '<label><span>场景名</span><input type="text" class="trpg-inp" data-trpg-sc="name" value="' + esc(curSc.name || '') + '"></label>' +
        '<label><span>在场 NPC 外在征兆（禁写真相）</span><input type="text" class="trpg-inp" data-trpg-sc="npc_tell" value="' + esc(curSc.npc_tell || '') + '"></label>' +
        '<label><span>关联多开场 ID（留空为默认起点）</span><input type="text" class="trpg-inp" data-trpg-sc="opening_id" value="' + esc(curSc.opening_id || '') + '" placeholder="可选：open_id"></label>' +
        '<label class="trpg-chk" style="flex-direction:row;align-items:center;margin-top:18px"><input type="checkbox" data-trpg-sc-bool="safe_rest"' + (curSc.safe_rest !== false ? ' checked' : '') + '> 允许就地安全休整（清误导线索）</label>' +
        '</div>' +
        '<label class="trpg-block-label"><span>场景环境氛围</span><input type="text" class="trpg-inp" data-trpg-sc="atmo" value="' + esc(curSc.atmo || '') + '"></label>' +
        '<div class="trpg-subhead"><span>本场景交互热点</span><button type="button" class="run-btn ghost" id="trpg-add-hz">＋ 新增热点</button></div>';
      (curSc.hotzones || []).forEach(function (hz, hi) {
        var firstClue = (hz.outcomes && hz.outcomes.success && hz.outcomes.success[0] && hz.outcomes.success[0].op === 'unlock_clue') ? hz.outcomes.success[0].target : (hz.core_clue || '');
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="label" value="' + esc(hz.label || '') + '" placeholder="热点按钮文字">' +
          '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="skill">' + 下拉选项(p.技能, hz.skill, '选绑定技能') + '</select>' +
          (p.规则 && p.规则.comparator === 'lte_target'
            ? '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="difficulty">' + 下拉选项([{ id: 'regular', name: '常规难度' }, { id: 'hard', name: '困难(1/2)' }, { id: 'extreme', name: '极难(1/5)' }], hz.difficulty || 'regular') + '</select>'
            : '<input type="number" class="trpg-num" data-trpg-hz="' + hi + '" data-k="dc" value="' + esc(hz.dc != null ? hz.dc : 12) + '" title="判定难度 DC">') +
          '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="clue">' + 下拉选项(p.线索, firstClue, '不绑线索') + '</select>' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="when" value="' + esc(hz.when || '') + '" placeholder="条件如 flag:key" title="可选显示条件">' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="locked_hint" value="' + esc(hz.locked_hint || '') + '" placeholder="受阻提示" title="条件未满足时的锁定提示">' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="blind"' + (hz.blind ? ' checked' : '') + '> 暗骰</label>' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="once"' + (hz.once ? ' checked' : '') + '> 一次性</label>' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="impossible"' + (hz.impossible ? ' checked' : '') + '> 禁硬闯</label>' +
          '<button type="button" class="run-btn ghost" data-trpg-del-hz="' + hi + '">删</button>' +
          '</div>';
      });
    }
    h += '</div></details>';

    /* 2.2 三层真相线索板（物理不进设定库） */
    h += '<details class="trpg-fold" open><summary>🔍 VeilClue 线索板（共 ' + (p.线索 || []).length + ' 条 · <span class="trpg-badge">仅进前端防剧透</span>）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-row"><button type="button" class="run-btn ghost" id="trpg-add-clue">＋ 新增线索</button></div>';
    (p.线索 || []).forEach(function (cl, ci) {
      h += '<div class="trpg-card" style="margin-top:8px">' +
        '<div class="trpg-row">' +
        '<input type="text" class="trpg-inp" data-trpg-clue="' + ci + '" data-k="title" value="' + esc(cl.title || '') + '" placeholder="线索标题">' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-clue="' + ci + '" data-k="core_clue"' + (cl.core_clue ? ' checked' : '') + '> Gumshoe核心线索（失败仍推）</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-clue="' + ci + '">删除</button>' +
        '</div>' +
        '<div class="trpg-field-grid" style="margin-top:6px">' +
        '<label><span>表层观察（失败/普通获得）</span><textarea class="trpg-ta" rows="2" data-trpg-clue="' + ci + '" data-k="surface">' + esc(cl.surface || '') + '</textarea></label>' +
        '<label><span>幕后真相（严禁写进设定库）</span><textarea class="trpg-ta" rows="2" data-trpg-clue="' + ci + '" data-k="truth">' + esc(cl.truth || '') + '</textarea></label>' +
        '<label><span>大失败假线索（误导层）</span><textarea class="trpg-ta" rows="2" data-trpg-clue="' + ci + '" data-k="polluted">' + esc(cl.polluted || '') + '</textarea></label>' +
        '</div></div>';
    });
    h += '</div></details>';

    /* 2.3 技能、预设角色、道具、标签、威胁/时钟/牌堆 */
    h += '<details class="trpg-fold"><summary>🧰 技能、预设角色、道具、标签与遭遇（共 ' + (p.技能 || []).length + ' 技能 · ' + (p.威胁 || []).length + ' 威胁）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-subhead"><span>技能列表</span><button type="button" class="run-btn ghost" id="trpg-add-skill">＋ 新增技能</button></div>';
    (p.技能 || []).forEach(function (sk, si) {
      h += '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-skill="' + si + '" data-k="name" value="' + esc(sk.name || '') + '" placeholder="技能名">' +
        '<select class="trpg-sel" data-trpg-skill="' + si + '" data-k="attr">' + 下拉选项(p.属性, sk.attr, '选主属性') + '</select>' +
        '<input type="number" class="trpg-num" data-trpg-skill="' + si + '" data-k="base" value="' + esc(sk.base != null ? sk.base : 0) + '" title="基础值/加值">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-skill="' + si + '">删</button></div>';
    });
    h += '<div class="trpg-subhead" style="margin-top:10px"><span>道具、遗物被动与消耗品</span><button type="button" class="run-btn ghost" id="trpg-add-item">＋ 新增道具</button></div>';
    (p.道具 || []).forEach(function (it, ii) {
      h += '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-item="' + ii + '" data-k="name" value="' + esc(it.name || '') + '" placeholder="道具名">' +
        '<select class="trpg-sel" data-trpg-item="' + ii + '" data-k="consume_mode">' + 下拉选项([{ id: 'charges', name: '次数消耗' }, { id: 'usage_die', name: 'Usage Die 耗竭骰' }, { id: 'infinite', name: '无限常备/遗物' }], it.consume_mode || 'charges') + '</select>' +
        '<select class="trpg-sel" data-trpg-item="' + ii + '" data-k="passive_tag">' + 下拉选项(p.标签, it.passive_tag || '', '无常驻被动标签') + '</select>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-item="' + ii + '" data-k="start_owned"' + (it.start_owned !== false ? ' checked' : '') + '> 开局持有</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-item="' + ii + '">删</button></div>';
    });
    h += '<div class="trpg-subhead" style="margin-top:10px"><span>主动特技与法术（共 ' + (p.特技 || []).length + ' 项）</span><button type="button" class="run-btn ghost" id="trpg-add-ability">＋ 新增特技</button></div>';
    (p.特技 || []).forEach(function (ab, abi) {
      h += '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-ability="' + abi + '" data-k="name" value="' + esc(ab.name || '') + '" placeholder="特技名称">' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="kind">' + 下拉选项([{ id: 'boost', name: '检定蓄势(boost)' }, { id: 'direct', name: '直接施放(direct)' }, { id: 'combat', name: '遭遇战技(combat)' }], ab.kind || 'boost') + '</select>' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="skill">' + 下拉选项(p.技能, ab.skill || '', '不限技能') + '</select>' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="cost_res">' + 下拉选项(p.资源, ab.cost_res || '', '无消耗') + '</select>' +
        '<input type="number" class="trpg-num" data-trpg-ability="' + abi + '" data-k="cost_val" value="' + esc(ab.cost_val != null ? ab.cost_val : 1) + '" min="0" max="20" title="消耗值">' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-ability="' + abi + '" data-k="once_encounter"' + (ab.once_encounter ? ' checked' : '') + '> 每战限次</label>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-ability="' + abi + '" data-k="unlocked_by_default"' + (ab.unlocked_by_default ? ' checked' : '') + '> 初始解锁</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-ability="' + abi + '">删</button></div>';
    });
    if (!isSimple) {
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>在场人物与同行队友（共 ' + (p.人物 || []).length + ' 位）</span><button type="button" class="run-btn ghost" id="trpg-add-npc">＋ 新增人物</button></div>';
      (p.人物 || []).forEach(function (npc, ni) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="name" value="' + esc(npc.name || '') + '" placeholder="姓名">' +
          '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="role" value="' + esc(npc.role || '') + '" placeholder="身份/定位">' +
          '<select class="trpg-sel" data-trpg-npc="' + ni + '" data-k="assist_skill">' + 下拉选项(p.技能, npc.assist_skill || '', '协同技能') + '</select>' +
          '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="public_appearance" value="' + esc(npc.public_appearance || '') + '" placeholder="公开外貌/言行">' +
          '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="assist_text" value="' + esc(npc.assist_text || '') + '" placeholder="入队协同台词">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-npc="' + ni + '">删</button></div>';
      });
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>状态标签与光环（零数字）</span><button type="button" class="run-btn ghost" id="trpg-add-tag">＋ 新增标签</button></div>';
      (p.标签 || []).forEach(function (tg, ti) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-tag="' + ti + '" data-k="name" value="' + esc(tg.name || '') + '" placeholder="标签名">' +
          '<input type="text" class="trpg-inp" data-trpg-tag="' + ti + '" data-k="aura_text" value="' + esc(tg.aura_text || '') + '" placeholder="定性光环文案（禁数字）">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-tag="' + ti + '">删</button></div>';
      });
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>倒计时时钟</span><button type="button" class="run-btn ghost" id="trpg-add-clock">＋ 新增时钟</button></div>';
      (p.时钟 || []).forEach(function (ck, ci2) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-clock="' + ci2 + '" data-k="name" value="' + esc(ck.name || '') + '" placeholder="时钟名">' +
          '<input type="number" class="trpg-num" data-trpg-clock="' + ci2 + '" data-k="segments" value="' + esc(ck.segments || 4) + '" min="2" max="12">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-clock="' + ci2 + '">删</button></div>';
      });
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>属性与资源表</span><div class="trpg-row"><button type="button" class="run-btn ghost" id="trpg-add-attr">＋ 新增属性</button><button type="button" class="run-btn ghost" id="trpg-add-res">＋ 新增资源</button></div></div>';
      (p.属性 || []).forEach(function (at, ai) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-attr="' + ai + '" data-k="name" value="' + esc(at.name || '') + '" placeholder="属性名">' +
          '<input type="number" class="trpg-num" data-trpg-attr="' + ai + '" data-k="init" value="' + esc(at.init != null ? at.init : 10) + '" title="初值">' +
          '<input type="number" class="trpg-num" data-trpg-attr="' + ai + '" data-k="min" value="' + esc(at.min != null ? at.min : 0) + '" title="下限">' +
          '<input type="number" class="trpg-num" data-trpg-attr="' + ai + '" data-k="max" value="' + esc(at.max != null ? at.max : 100) + '" title="上限">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-attr="' + ai + '">删</button></div>';
      });
      (p.资源 || []).forEach(function (rs, ri) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-res="' + ri + '" data-k="name" value="' + esc(rs.name || '') + '" placeholder="资源名">' +
          '<input type="number" class="trpg-num" data-trpg-res="' + ri + '" data-k="init" value="' + esc(rs.init != null ? rs.init : 10) + '" title="初值">' +
          '<input type="number" class="trpg-num" data-trpg-res="' + ri + '" data-k="max" value="' + esc(rs.max != null ? rs.max : 10) + '" title="上限">' +
          '<input type="number" class="trpg-num" data-trpg-res="' + ri + '" data-k="shock_gte" value="' + esc(rs.shock_gte != null ? rs.shock_gte : '') + '" placeholder="剧变阈" title="单次损耗达此值触发休克/因果">' +
          '<select class="trpg-sel" data-trpg-res="' + ri + '" data-k="direction">' + 下拉选项([{ id: 'down_is_bad', name: '扣减不利(HP/SAN)' }, { id: 'up_is_bad', name: '累加不利(压力)' }], rs.direction || 'down_is_bad') + '</select>' +
          '<button type="button" class="run-btn ghost" data-trpg-del-res="' + ri + '">删</button></div>';
      });
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>遭遇威胁与预告意图（共 ' + (p.威胁 || []).length + ' 项）</span><button type="button" class="run-btn ghost" id="trpg-add-threat">＋ 新增威胁</button></div>';
      (p.威胁 || []).forEach(function (th, thi) {
        var firstTele = (th.intents && th.intents[0] && th.intents[0].telegraph) || '';
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-threat="' + thi + '" data-k="name" value="' + esc(th.name || '') + '" placeholder="威胁名">' +
          '<input type="number" class="trpg-num" data-trpg-threat="' + thi + '" data-k="hp_tiers" value="' + esc(th.hp_tiers || 3) + '" min="1" max="10" title="抗击档数">' +
          '<select class="trpg-sel" data-trpg-threat="' + thi + '" data-k="resist_skill">' + 下拉选项(p.技能, th.resist_skill, '选应对技能') + '</select>' +
          '<select class="trpg-sel" data-trpg-threat="' + thi + '" data-k="weakness_tag">' + 下拉选项(p.标签, th.weakness_tag || '', '无忌惮弱点') + '</select>' +
          '<input type="text" class="trpg-inp" data-trpg-threat="' + thi + '" data-k="telegraph" value="' + esc(firstTele) + '" placeholder="首条预告征兆（禁数字）">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-threat="' + thi + '">删</button></div>';
      });
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>命运结局档案（共 ' + (p.结局 || []).length + ' 条）</span><button type="button" class="run-btn ghost" id="trpg-add-ending">＋ 新增结局</button></div>';
      (p.结局 || []).forEach(function (ed, edi) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-ending="' + edi + '" data-k="title" value="' + esc(ed.title || '') + '" placeholder="结局标题">' +
          '<select class="trpg-sel" data-trpg-ending="' + edi + '" data-k="type">' + 下拉选项([{ id: 'triumph', name: '凯旋大捷' }, { id: 'neutral', name: '余韵收束' }, { id: 'ruin', name: '沉沦折戟' }], ed.type || 'triumph') + '</select>' +
          '<input type="text" class="trpg-inp" data-trpg-ending="' + edi + '" data-k="when" value="' + esc(ed.when || '') + '" placeholder="触发条件(如 flag:case_solved)">' +
          '<input type="text" class="trpg-inp" data-trpg-ending="' + edi + '" data-k="summary" value="' + esc(ed.summary || '') + '" placeholder="结局结语">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-ending="' + edi + '">删</button></div>';
      });
      h += '<div class="trpg-subhead" style="margin-top:10px"><span>预设开团角色（共 ' + ((p.建角 && p.建角.presets) || []).length + ' 位）</span><button type="button" class="run-btn ghost" id="trpg-add-preset">＋ 新增预设</button></div>';
      ((p.建角 && p.建角.presets) || []).forEach(function (pr, pri) {
        h += '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="name" value="' + esc(pr.name || '') + '" placeholder="角色名">' +
          '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="role" value="' + esc(pr.role || '') + '" placeholder="身份/职业">' +
          '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="init_tags_str" value="' + esc((pr.init_tags || []).join(',')) + '" placeholder="初始特质ID(逗号分隔)">' +
          '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="init_abilities_str" value="' + esc((pr.init_abilities || []).join(',')) + '" placeholder="初始特技ID(逗号分隔)">' +
          '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="bio" value="' + esc(pr.bio || '') + '" placeholder="人物简述">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-preset="' + pri + '">删</button></div>';
      });
    }
    h += '</div></details>';

    /* 2.4 AI 增量补丁导入器 */
    h += '<details class="trpg-fold"><summary>✨ 导入 AI 生成的跑团增量补丁（JSON · 零代码批量加场景/线索/特技/人物）</summary><div class="trpg-fold-b">' +
      '<p class="trpg-note">让大模型按 <code>?doc=trpg-guide</code> 生成 <code>{ addSkills, addAbilities, addClues, addScenes, addNpcs, addEndings, addThreats, addClocks }</code> 补丁贴入下方，本地 0-Token 校验通过后再确认并入。</p>' +
      '<textarea class="trpg-ta" rows="4" id="trpg-ai-patch-text" placeholder=\'{"addClues":[{"id":"cl_new","title":"...","core_clue":true,"surface":"...","truth":"...","polluted":"..."}]}\'>' + esc(本地状态.AI补丁文本) + '</textarea>' +
      '<div class="trpg-row" style="margin-top:6px"><button type="button" class="run-btn" id="trpg-ai-patch-check"' + (conflict ? ' disabled' : '') + '>校验增量补丁</button>' +
      (本地状态.AI补丁预览 ? '<button type="button" class="run-btn" id="trpg-ai-patch-apply"' + (conflict ? ' disabled' : '') + '>✅ 确认并入跑团配置</button>' : '') + '</div>' +
      (本地状态.AI补丁错 ? '<div class="trpg-banner bad">' + esc(本地状态.AI补丁错) + '</div>' : '') +
      (本地状态.AI补丁预览 ? '<div class="trpg-banner ok">校验完成：可新增 技能 ' + 本地状态.AI补丁预览.added.skills + ' / 线索 ' + 本地状态.AI补丁预览.added.clues + ' / 场景 ' + 本地状态.AI补丁预览.added.scenes + ' / 威胁 ' + 本地状态.AI补丁预览.added.threats + '（门禁 ' + (本地状态.AI补丁预览.check.ok ? '全绿' : 本地状态.AI补丁预览.check.redCount + '红') + '）</div>' : '') +
      '</div></details></section>';

    /* Layer 3：折叠高级底层积木工坊 */
    var r = p.规则 || {};
    var iv = r.intervention || {};
    h += '<details class="trpg-l3"><summary>三、高级底层积木工坊（折叠 · 改底层骰子/比较器/干涉开关仍零代码）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-field-grid">' +
      '<label><span>骰子内核模式</span><select class="trpg-sel" data-trpg-rule="dice_mode">' +
      下拉选项([
        { id: 'd100_tier', name: 'd100 百面奖惩骰 (CoC)' },
        { id: 'ndm_sum', name: 'NdM 求和/优势/Fudge (D&D/PbtA/Fate)' },
        { id: 'pool_count', name: '骰池数成功 (Shadowrun/VtM)' },
        { id: 'pool_highest', name: '骰池取最高点 (BitD)' },
        { id: 'vs_challenge_dice', name: '对抗双挑战骰 (Ironsworn)' },
        { id: 'usage_die', name: 'Usage Die 降档消耗骰' }
      ], r.dice_mode || 'd100_tier') + '</select></label>' +
      '<label><span>结果比较器</span><select class="trpg-sel" data-trpg-rule="comparator">' +
      下拉选项([
        { id: 'lte_target', name: '低于目标值阶梯 (CoC 1/5·1/2·1)' },
        { id: 'gte_dc', name: '大于等于 DC (+±10暴击)' },
        { id: 'band', name: '区间档位表 (PbtA / BitD)' },
        { id: 'opposed', name: '双方对抗骰' }
      ], r.comparator || 'lte_target') + '</select></label>' +
      '</div>' +
      '<div class="trpg-field-grid" style="margin-top:8px">' +
      '<label><span>掷骰颗数（如 2d6 / 4dF 填 2 / 4）</span><input type="number" class="trpg-num" min="1" max="20" data-trpg-rule="count" value="' + esc(r.count != null ? r.count : 1) + '"></label>' +
      '<label><span>骰面数（d20/d10/d6）</span><input type="number" class="trpg-num" min="2" max="100" data-trpg-rule="sides" value="' + esc(r.sides != null ? r.sides : (r.dice_mode === 'd100_tier' ? 100 : 20)) + '"></label>' +
      '<label><span>暴击/失手差值（PF2e ±10）</span><input type="number" class="trpg-num" min="0" max="50" data-trpg-rule="crit_margin" value="' + esc(r.crit_margin != null ? r.crit_margin : 0) + '"></label>' +
      '<label><span>骰池命中阈值（如 ≥5）</span><input type="number" class="trpg-num" min="1" max="20" data-trpg-rule="hit_gte" value="' + esc(r.hit_gte != null ? r.hit_gte : 5) + '"></label>' +
      '<label><span>危机/饥渴骰颗数</span><input type="number" class="trpg-num" min="0" max="10" data-trpg-rule="danger_dice" value="' + esc(r.danger_dice != null ? r.danger_dice : 0) + '"></label>' +
      '<label class="trpg-chk" style="align-self:end"><input type="checkbox" data-trpg-rule="fudge"' + (r.fudge ? ' checked' : '') + '> 命运骰 (Fate 4dF)</label>' +
      '</div>' +
      '<div class="trpg-row" style="margin-top:8px">' +
      '<label class="trpg-chk"><input type="checkbox" data-trpg-rule="enable_position_effect"' + (r.enable_position_effect ? ' checked' : '') + '> 启用立场/效果(BitD)</label>' +
      '<label class="trpg-chk"><input type="checkbox" data-trpg-rule="enable_encounter"' + (r.enable_encounter ? ' checked' : '') + '> 启用敌方预告遭遇</label>' +
      '<label class="trpg-chk"><input type="checkbox" data-trpg-iv="spend_to_boost"' + (iv.spend_to_boost ? ' checked' : '') + '> 干涉：花资源补过</label>' +
      '<label class="trpg-chk"><input type="checkbox" data-trpg-iv="push_reroll"' + (iv.push_reroll ? ' checked' : '') + '> 干涉：孤注一掷重掷</label>' +
      '<label class="trpg-chk"><input type="checkbox" data-trpg-iv="spend_to_shift_tier"' + (iv.spend_to_shift_tier ? ' checked' : '') + '> 干涉：筹码升档</label>' +
      '<label class="trpg-chk"><input type="checkbox" data-trpg-iv="flashback_setup"' + (iv.flashback_setup ? ' checked' : '') + '> 干涉：压力闪回</label>' +
      '</div></div></details>';

    /* 内置真随机模拟掷骰与零数字契约预览台 */
    h += '<section class="trpg-sec"><div class="trpg-sec-h"><h3>四、真随机模拟掷骰与零数字契约预览' + 问('直接用真正的 CSPRNG 跑一次检定，核对掷骰明细与喂给 AI 的 6 条零数字契约。') + '</h3></div>' +
      '<div class="trpg-row">' +
      '<select class="trpg-sel" id="trpg-sim-preset">' + ((p.建角 && p.建角.presets) || []).map(function (pr, idx) {
        return '<option value="' + idx + '"' + (idx === 本地状态.模拟预设索引 ? ' selected' : '') + '>预设：' + esc(pr.name) + '</option>';
      }).join('') + '</select>' +
      '<select class="trpg-sel" id="trpg-sim-hz">' + (curSc && curSc.hotzones ? curSc.hotzones : []).map(function (hz, idx) {
        return '<option value="' + idx + '"' + (idx === 本地状态.模拟热点索引 ? ' selected' : '') + '>热点：' + esc(hz.label) + '</option>';
      }).join('') + '</select>' +
      '<button type="button" class="run-btn" id="trpg-sim-roll">🎲 真随机掷一次</button></div>';
    if (本地状态.模拟结果) {
      var sr = 本地状态.模拟结果;
      h += '<div class="trpg-card" style="margin-top:8px">' +
        '<div><b>前端真随机结果</b>：掷骰 <code>' + esc(JSON.stringify(sr.roll)) + '</code> → 档位 <b>' + esc(sr.res.degreeLabel) + '</b></div>' +
        '<div style="margin-top:6px"><b>喂给 AI 的 6 条零数字契约（无任何数字）</b>：</div>' +
        '<pre class="trpg-pre">' + esc(JSON.stringify(sr.contract, null, 2)) + '</pre></div>';
    }
    h += '</section></div>';

    el.innerHTML = h;
  }

  function 安全写入并查孤儿(pack) {
    var orphans = 查孤儿(pack);
    if (orphans.length && typeof document !== 'undefined') {
      弹孤儿重映射窗(pack, orphans, function (fixed) { 写设置(fixed); });
      return;
    }
    写设置(pack);
  }

  function 绑定(el) {
    if (!el || el.__trpgBound) return;
    el.__trpgBound = true;

    el.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var b;

      if (t.closest('#trpg-apply-card')) { 应用到卡(); return; }
      if (t.closest('[data-trpg-goto-battle]')) {
        if (typeof 根.切页 === 'function') 根.切页('battle');
        return;
      }
      if ((b = t.closest('[data-trpg-fw]'))) {
        套用框架(b.getAttribute('data-trpg-fw'), b.getAttribute('data-demo') === '1');
        return;
      }
      if (t.closest('#trpg-clear-story')) { 清空示例(); return; }

      var p = 读设置();
      if (t.closest('#trpg-add-scene')) {
        p.场景 = p.场景 || [];
        var sid = 'sc_' + Date.now().toString(36);
        p.场景.push({ id: sid, name: '新场景', atmo: '补充场景氛围', npc_tell: '', exits: [], hotzones: [] });
        本地状态.选场景 = p.场景.length - 1;
        写设置(p);
        return;
      }
      if (t.closest('#trpg-del-scene')) {
        if ((p.场景 || []).length > 1) {
          p.场景.splice(本地状态.选场景, 1);
          本地状态.选场景 = 0;
          安全写入并查孤儿(p);
        }
        return;
      }
      if (t.closest('#trpg-add-hz')) {
        var sc = (p.场景 || [])[本地状态.选场景];
        if (sc) {
          sc.hotzones = sc.hotzones || [];
          var sk0 = (p.技能 && p.技能[0] && p.技能[0].id) || '';
          sc.hotzones.push({ id: 'hz_' + Date.now().toString(36), label: '新交互热点', skill: sk0, difficulty: 'regular', dc: 12, outcomes: {} });
          写设置(p);
        }
        return;
      }
      if ((b = t.closest('[data-trpg-del-hz]'))) {
        var idx = Number(b.getAttribute('data-trpg-del-hz'));
        var sc2 = (p.场景 || [])[本地状态.选场景];
        if (sc2 && sc2.hotzones) { sc2.hotzones.splice(idx, 1); 写设置(p); }
        return;
      }
      if (t.closest('#trpg-add-clue')) {
        p.线索 = p.线索 || [];
        p.线索.push({ id: 'cl_' + Date.now().toString(36), title: '新线索', core_clue: false, surface: '表层观察', truth: '幕后真相', polluted: '误导假象' });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-clue]'))) {
        p.线索.splice(Number(b.getAttribute('data-trpg-del-clue')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-skill')) {
        p.技能 = p.技能 || [];
        var a0 = (p.属性 && p.属性[0] && p.属性[0].id) || '';
        p.技能.push({ id: 'sk_' + Date.now().toString(36), name: '新技能', attr: a0, base: 40, aliases: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-skill]'))) {
        p.技能.splice(Number(b.getAttribute('data-trpg-del-skill')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-item')) {
        p.道具 = p.道具 || [];
        p.道具.push({ id: 'it_' + Date.now().toString(36), name: '新道具', consume_mode: 'charges', init_charges: 2, desc: '', effects: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-item]'))) {
        p.道具.splice(Number(b.getAttribute('data-trpg-del-item')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-ability')) {
        p.特技 = p.特技 || [];
        var skFirstAb = (p.技能 && p.技能[0] && p.技能[0].id) || '';
        var resFirstAb = (p.资源 && p.资源[0] && p.资源[0].id) || '';
        p.特技.push({ id: 'ab_' + Date.now().toString(36), name: '新特技', kind: 'boost', skill: skFirstAb, cost_res: resFirstAb, cost_val: 1, flat_mod: 10, desc: '主动发力稳住当前局势。', effects: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-ability]'))) {
        p.特技.splice(Number(b.getAttribute('data-trpg-del-ability')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-npc')) {
        p.人物 = p.人物 || [];
        var skFirstNp = (p.技能 && p.技能[0] && p.技能[0].id) || '';
        p.人物.push({ id: 'npc_' + Date.now().toString(36), name: '新在场人物', role: '街坊/旅人', public_appearance: '描述外貌举止与脾气特征', voice_and_manner: '', known_gossip: '', assist_skill: skFirstNp, assist_text: '从旁出手替你稳住局面', assist_effects: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-npc]'))) {
        p.人物.splice(Number(b.getAttribute('data-trpg-del-npc')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-ending')) {
        p.结局 = p.结局 || [];
        p.结局.push({ id: 'end_' + Date.now().toString(36), title: '新命运终局', type: 'triumph', when: '', summary: '在此写下命运收束的结局纪要。' });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-ending]'))) {
        p.结局.splice(Number(b.getAttribute('data-trpg-del-ending')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-tag')) {
        p.标签 = p.标签 || [];
        p.标签.push({ id: 'tg_' + Date.now().toString(36), name: '新状态', exclusiveGroup: '', priority: 1, duration: 2, when: '', mod: {}, aura_text: '状态略有变化' });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-tag]'))) {
        p.标签.splice(Number(b.getAttribute('data-trpg-del-tag')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-clock')) {
        p.时钟 = p.时钟 || [];
        p.时钟.push({ id: 'clk_' + Date.now().toString(36), name: '新倒计时时钟', segments: 4, on_full: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-clock]'))) {
        p.时钟.splice(Number(b.getAttribute('data-trpg-del-clock')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-attr')) {
        p.属性 = p.属性 || [];
        p.属性.push({ id: 'at_' + Date.now().toString(36), name: '新属性', init: 50, min: 10, max: 90, aliases: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-attr]'))) {
        p.属性.splice(Number(b.getAttribute('data-trpg-del-attr')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-res')) {
        p.资源 = p.资源 || [];
        p.资源.push({ id: 'res_' + Date.now().toString(36), name: '新资源', init: 10, min: 0, max: 10, direction: 'down_is_bad', aliases: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-res]'))) {
        p.资源.splice(Number(b.getAttribute('data-trpg-del-res')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-threat')) {
        p.威胁 = p.威胁 || [];
        var skFirst = (p.技能 && p.技能[0] && p.技能[0].id) || '';
        p.威胁.push({ id: 'th_' + Date.now().toString(36), name: '新威胁', hp_tiers: 3, resist_skill: skFirst, intents: [{ telegraph: '压低身形准备发难', effects: [] }] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-threat]'))) {
        p.威胁.splice(Number(b.getAttribute('data-trpg-del-threat')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-preset')) {
        p.建角 = p.建角 || { mode: 'preset', presets: [] };
        p.建角.presets = p.建角.presets || [];
        var defAttrs = {}, defSkills = {};
        (p.属性 || []).forEach(function (a) { defAttrs[a.id] = 数(a.init, 10); });
        (p.技能 || []).forEach(function (s) { defSkills[s.id] = 数(s.base, 0); });
        p.建角.presets.push({ id: 'pc_' + Date.now().toString(36), name: '新调查员', role: '旅人', bio: '写一句角色背景与性格。', attrs: defAttrs, skills: defSkills });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-preset]'))) {
        if (p.建角 && p.建角.presets) { p.建角.presets.splice(Number(b.getAttribute('data-trpg-del-preset')), 1); 写设置(p); }
        return;
      }

      if (t.closest('#trpg-ai-patch-check')) {
        if (战斗冲突()) return;
        var box = el.querySelector('#trpg-ai-patch-text');
        本地状态.AI补丁文本 = box ? box.value : '';
        var r = 应用AI补丁(本地状态.AI补丁文本);
        if (!r.ok) { 本地状态.AI补丁错 = r.错; 本地状态.AI补丁预览 = null; }
        else { 本地状态.AI补丁错 = ''; 本地状态.AI补丁预览 = r; }
        渲染(el);
        return;
      }
      if (t.closest('#trpg-ai-patch-apply') && 本地状态.AI补丁预览) {
        if (战斗冲突()) return;
        写设置(本地状态.AI补丁预览.pack);
        本地状态.AI补丁预览 = null;
        本地状态.AI补丁文本 = '';
        return;
      }
      if (t.closest('#trpg-sim-roll')) {
        var K = 模('跑团内核');
        if (!K) return;
        var sc3 = (p.场景 || [])[本地状态.选场景] || (p.场景 || [])[0];
        var hz3 = (sc3 && sc3.hotzones && sc3.hotzones[本地状态.模拟热点索引]) || { label: '自由检定', skill: (p.技能 && p.技能[0] && p.技能[0].id) || '', dc: 12 };
        var pr3 = (p.建角 && p.建角.presets && p.建角.presets[本地状态.模拟预设索引]) || { name: '试玩角色', role: '', attrs: {}, skills: {} };
        var simState = { pc: { id: pr3.id || 'sim', name: pr3.name || '试玩角色', role: pr3.role || '' }, scene: sc3 ? sc3.id : '', attrs: pr3.attrs || {}, skills: pr3.skills || {}, resources: {}, tags: [] };
        (p.资源 || []).forEach(function (resDef) { simState.resources[resDef.id] = { cur: resDef.init, max: resDef.max }; });
        var built = K.构造检定(simState, p, hz3.skill, hz3, {});
        var roll = K.掷骰(built.spec, built.opts);
        var res = K.判定(roll, built.targetSpec, p.规则, p.规则 && p.规则.degree_labels);
        var contract = K.生成契约(simState, p, { resolution: res, hints: [] }, hz3.label);
        本地状态.模拟结果 = { roll: roll, res: res, contract: contract };
        渲染(el);
      }
    });

    el.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'trpg-sc-pick') { 本地状态.选场景 = Number(t.value) || 0; 本地状态.模拟热点索引 = 0; 渲染(el); return; }
      if (t.id === 'trpg-sim-preset') { 本地状态.模拟预设索引 = Number(t.value) || 0; return; }
      if (t.id === 'trpg-sim-hz') { 本地状态.模拟热点索引 = Number(t.value) || 0; return; }

      var p = 读设置();
      if (t.id === 'trpg-enable') {
        if (t.checked && 战斗冲突()) { t.checked = false; return; }
        p.启用 = !!t.checked;
        写设置(p);
        return;
      }
      if (t.hasAttribute('data-trpg-root')) {
        p[t.getAttribute('data-trpg-root')] = t.value;
        写设置(p, { 不重画: true });
        局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-jc')) {
        p.建角 = p.建角 || {};
        p.建角[t.getAttribute('data-trpg-jc')] = t.value;
        写设置(p, { 不重画: true });
        局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-free')) {
        p.自由度 = p.自由度 || {};
        p.自由度[t.getAttribute('data-trpg-free')] = t.value;
        写设置(p, { 不重画: true });
        局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-sc')) {
        var sc = (p.场景 || [])[本地状态.选场景];
        if (sc) { sc[t.getAttribute('data-trpg-sc')] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-sc-bool')) {
        var scB = (p.场景 || [])[本地状态.选场景];
        if (scB) { scB[t.getAttribute('data-trpg-sc-bool')] = !!t.checked; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-hz')) {
        var hi = Number(t.getAttribute('data-trpg-hz'));
        var k = t.getAttribute('data-k');
        var sc2 = (p.场景 || [])[本地状态.选场景];
        var hz = sc2 && sc2.hotzones && sc2.hotzones[hi];
        if (!hz) return;
        if (k === 'blind' || k === 'impossible' || k === 'once') hz[k] = !!t.checked;
        else if (k === 'dc') hz.dc = Number(t.value) || 10;
        else if (k === 'clue') {
          hz.outcomes = hz.outcomes || {};
          var prevSuc = (hz.outcomes.success || []).filter(function (ef) { return !(ef && ef.op === 'unlock_clue'); });
          var prevPar = (hz.outcomes.partial || []).filter(function (ef) { return !(ef && ef.op === 'unlock_clue'); });
          var prevFail = (hz.outcomes.failure || []).filter(function (ef) { return !(ef && ef.op === 'unlock_clue'); });
          if (t.value) {
            hz.outcomes.success = [{ op: 'unlock_clue', target: t.value, tier: 'truth' }].concat(prevSuc);
            var clDef = (p.线索 || []).filter(function (c) { return c && c.id === t.value; })[0];
            if (clDef && clDef.core_clue) {
              hz.core_clue = t.value;
              hz.outcomes.partial = [{ op: 'unlock_clue', target: t.value, tier: 'surface' }].concat(prevPar);
              hz.outcomes.failure = [{ op: 'unlock_clue', target: t.value, tier: 'surface' }].concat(prevFail);
            } else {
              delete hz.core_clue;
              if (prevPar.length) hz.outcomes.partial = prevPar; else delete hz.outcomes.partial;
              if (prevFail.length) hz.outcomes.failure = prevFail; else delete hz.outcomes.failure;
            }
          } else {
            if (prevSuc.length) hz.outcomes.success = prevSuc; else delete hz.outcomes.success;
            if (prevPar.length) hz.outcomes.partial = prevPar; else delete hz.outcomes.partial;
            if (prevFail.length) hz.outcomes.failure = prevFail; else delete hz.outcomes.failure;
            delete hz.core_clue;
          }
        } else hz[k] = t.value;
        写设置(p, { 不重画: true });
        局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-clue')) {
        var ci = Number(t.getAttribute('data-trpg-clue'));
        var ck = t.getAttribute('data-k');
        var cl = p.线索 && p.线索[ci];
        if (cl) {
          cl[ck] = ck === 'core_clue' ? !!t.checked : t.value;
          /* 若勾选为核心线索且已有热点在 success 解锁它，自动补全 failure 保底防死锁 Gate 4 */
          if (ck === 'core_clue' && cl.core_clue) {
            (p.场景 || []).forEach(function (scItem) {
              (scItem && scItem.hotzones || []).forEach(function (hItem) {
                if (!hItem || !hItem.outcomes) return;
                var unlocks = (hItem.outcomes.success || []).some(function (ef) { return ef && ef.op === 'unlock_clue' && ef.target === cl.id; });
                if (unlocks) {
                  var hasFail = ['partial', 'failure', 'crit_failure'].some(function (dg) {
                    return (hItem.outcomes[dg] || []).some(function (ef) { return ef && ef.op === 'unlock_clue' && ef.target === cl.id; });
                  });
                  if (!hasFail) {
                    hItem.core_clue = cl.id;
                    hItem.outcomes.failure = [{ op: 'unlock_clue', target: cl.id, tier: 'surface' }].concat(hItem.outcomes.failure || []);
                  }
                }
              });
            });
          }
          写设置(p, { 不重画: true });
          局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-skill')) {
        var si = Number(t.getAttribute('data-trpg-skill'));
        var sk = t.getAttribute('data-k');
        if (p.技能 && p.技能[si]) {
          p.技能[si][sk] = sk === 'base' ? Number(t.value) || 0 : t.value;
          写设置(p, { 不重画: true });
          局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-item')) {
        var ii = Number(t.getAttribute('data-trpg-item'));
        var ik = t.getAttribute('data-k');
        if (p.道具 && p.道具[ii]) {
          p.道具[ii][ik] = ik === 'start_owned' ? !!t.checked : t.value;
          写设置(p, { 不重画: true });
          局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-ability')) {
        var abi = Number(t.getAttribute('data-trpg-ability'));
        var abk = t.getAttribute('data-k');
        if (p.特技 && p.特技[abi]) {
          p.特技[abi][abk] = (abk === 'once_encounter' || abk === 'unlocked_by_default') ? !!t.checked : (abk === 'cost_val' ? (Number(t.value) || 0) : t.value);
          写设置(p, { 不重画: true });
          局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-npc')) {
        var ni = Number(t.getAttribute('data-trpg-npc'));
        var nk = t.getAttribute('data-k');
        if (p.人物 && p.人物[ni]) { p.人物[ni][nk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-ending')) {
        var edi = Number(t.getAttribute('data-trpg-ending'));
        var edk = t.getAttribute('data-k');
        if (p.结局 && p.结局[edi]) { p.结局[edi][edk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-tag')) {
        var ti = Number(t.getAttribute('data-trpg-tag'));
        var tk = t.getAttribute('data-k');
        if (p.标签 && p.标签[ti]) { p.标签[ti][tk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-clock')) {
        var ci2 = Number(t.getAttribute('data-trpg-clock'));
        var ckk = t.getAttribute('data-k');
        if (p.时钟 && p.时钟[ci2]) { p.时钟[ci2][ckk] = ckk === 'segments' ? Number(t.value) || 4 : t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-attr')) {
        var ai = Number(t.getAttribute('data-trpg-attr'));
        var ak = t.getAttribute('data-k');
        if (p.属性 && p.属性[ai]) { p.属性[ai][ak] = ak === 'name' ? t.value : (Number(t.value) || 0); 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-res')) {
        var ri = Number(t.getAttribute('data-trpg-res'));
        var rrk = t.getAttribute('data-k');
        if (p.资源 && p.资源[ri]) {
          if (rrk === 'shock_gte') {
            var sv = Number(t.value);
            if (sv > 0) p.资源[ri].shock_gte = sv;
            else delete p.资源[ri].shock_gte;
          } else {
            p.资源[ri][rrk] = (rrk === 'name' || rrk === 'direction') ? t.value : (Number(t.value) || 0);
          }
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-threat')) {
        var thi = Number(t.getAttribute('data-trpg-threat'));
        var thk = t.getAttribute('data-k');
        var thItem = p.威胁 && p.威胁[thi];
        if (thItem) {
          if (thk === 'hp_tiers') thItem.hp_tiers = Math.max(1, Number(t.value) || 3);
          else if (thk === 'telegraph') {
            thItem.intents = thItem.intents && thItem.intents.length ? thItem.intents : [{ telegraph: '', effects: [] }];
            thItem.intents[0].telegraph = t.value;
          } else thItem[thk] = t.value;
          写设置(p, { 不重画: true });
          局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-preset')) {
        var pri = Number(t.getAttribute('data-trpg-preset'));
        var prk = t.getAttribute('data-k');
        if (p.建角 && p.建角.presets && p.建角.presets[pri]) {
          if (prk === 'init_tags_str') p.建角.presets[pri].init_tags = String(t.value || '').split(/[,，]/).map(文).filter(Boolean);
          else if (prk === 'init_abilities_str') p.建角.presets[pri].init_abilities = String(t.value || '').split(/[,，]/).map(文).filter(Boolean);
          else p.建角.presets[pri][prk] = t.value;
          写设置(p, { 不重画: true });
          局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-rule')) {
        p.规则 = p.规则 || {};
        var rk = t.getAttribute('data-trpg-rule');
        p.规则[rk] = (t.type === 'checkbox') ? !!t.checked : (t.type === 'number' ? Number(t.value) || 0 : t.value);
        写设置(p);
        return;
      }
      if (t.hasAttribute('data-trpg-iv')) {
        p.规则 = p.规则 || {};
        p.规则.intervention = p.规则.intervention || {};
        p.规则.intervention[t.getAttribute('data-trpg-iv')] = !!t.checked;
        写设置(p, { 不重画: true });
        局部刷门禁条(el, p);
      }
    });
  }

  function 进入(id) {
    var el = typeof id === 'string' ? (typeof document !== 'undefined' ? document.getElementById(id) : null) : id;
    if (!el) return;
    渲染(el);
    绑定(el);
  }

  var API = {
    进入: 进入,
    渲染: 渲染,
    绑定: 绑定,
    读设置: 读设置,
    写设置: 写设置,
    套用框架: 套用框架,
    清空示例: 清空示例,
    应用AI补丁: 应用AI补丁,
    校验当前: 校验当前,
    应用到卡: 应用到卡,
    查孤儿: 查孤儿,
    映射孤儿: 映射孤儿
  };

  try { if (根) 根.跑团模组页 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
