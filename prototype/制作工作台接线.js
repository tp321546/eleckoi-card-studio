/* 主步骤由用户点击或上一/下一步切换；步内标题只打开本步编辑器。 */
var 制作工作台接线 = (function () {
  'use strict';
  var 导航 = null, 界面 = null;
  var 名称 = {
    project: '作品配置', author: '人物与世界设定', battle: '战斗规则', trpg: '🎲 跑团板块', daily: '日常与好感度',
    vars: '变量', code: '动态条目', regex: '正则', scripts: '脚本库', world: '自定义规则包',
    openings: '开场白', story: '剧情导图', timeline: '时间线',
    apps: '界面与素材', tplmake: '模板制作', preview: '作品预览', eleckoi: '设定库检查',
    guide: '教程', make: 'AI辅助', notes: '制作记录', appearance: '工作台外观'
  };
  var 默认 = {create: 'project', setting: 'author', rules: 'battle', story: 'openings', appearance: 'apps', delivery: 'preview'};
  var 记忆 = {};
  var 上次编辑 = null;
  var 返回键前缀 = 'eleckoi.return-step.v1:';
  function 当前模式() {
    var 模组 = typeof CARDINFO !== 'undefined' && CARDINFO.战斗模组;
    var 玩法 = 模组 && 模组.启用 !== false && 模组.模式 ? 模组.模式 : 'none';
    if (模组 && 模组.启用 !== false && 模组.包 != null) {
      var 包类型 = typeof 模组.包;
      var 包ID = (包类型 === 'string' || 包类型 === 'number') ? String(模组.包).trim() : '';
      var 包覆盖 = 模组.包覆盖;
      var 覆盖有效 = 包覆盖 && typeof 包覆盖 === 'object' &&
        Object.prototype.toString.call(包覆盖) === '[object Object]';
      // 与后端玩法键同一内置判据：自定义包可继承基类模式，只排除内置 id 与空覆盖。
      var 内置包ID = ['none', 'generic', 'generic_default', 'cultivation', 'xiuxian_five_elements',
        'battle-pack.cultivation.json', 'pokemon', 'pokemon-official', 'battle-pack.pokemon.json',
        'magic', 'battle-pack.magic.json'];
      var 模式键 = String(玩法).trim();
      var 内置 = 玩法 === 'pokemon' || 包ID === 模式键 || 内置包ID.indexOf(包ID) !== -1 ||
        /^battle-pack\.[^.\\/]+\.json$/i.test(包ID);
      if (包ID && 覆盖有效 && Object.keys(包覆盖).length > 0 && !内置) 玩法 = 'custom:' + 包ID;
    }
    var 呈现 = 玩法 === 'pokemon' ? 'pokemon' :
      (typeof STORY !== 'undefined' && STORY.图 && STORY.图.模式 === 'galgame' ? 'galgame' : 'normal');
    return {呈现: 呈现, 玩法: 玩法};
  }
  function 默认编辑器(步骤) {
    if (步骤 !== 'rules') return 默认[步骤];
    var 模式 = 当前模式();
    if (typeof 跑团判据 !== 'undefined' && 跑团判据 && typeof CARDINFO !== 'undefined' && 跑团判据.有跑团模组(CARDINFO)) {
      return 'trpg';
    }
    return 模式.玩法 !== 'none' ? 'battle' : (模式.呈现 === 'galgame' ? 'daily' : 'vars');
  }
  function 文本说明(html) {
    var 片段 = document.createElement('template');
    片段.innerHTML = String(html || '').replace(/<br\s*\/?\s*>/gi, '\n');
    return 片段.content.textContent || '';
  }
  function 技术参考(主题) {
    var 行 = [];
    function 加(值) { if (值) 行.push(文本说明(值)); }
    加(主题.plain); 加(主题.why);
    if (主题.demo) 行.push(String(主题.demo.注 || '') + '\n' + String(主题.demo.a || '') + ' → ' + String(主题.demo.b || ''));
    if (主题.tech) {
      加(主题.tech.one);
      (主题.tech.rows || []).forEach(function (项) { 加(项[0] + '：' + 项[1]); });
    }
    (主题.steps || []).forEach(function (项, i) { 加((i + 1) + '. ' + 项.h + '\n' + (项.d || '')); });
    加(主题.result);
    (主题.advanced || []).forEach(function (项) {
      加(项.h);
      if (项.code) 行.push(String(项.code)); // 示例代码逐字保留，最终由小窗 textContent 显示。
      加(项.d);
    });
    (主题.keys || []).forEach(加);
    return {名称: '技术参考 · ' + 主题.title, 说明: 行.join('\n\n')};
  }
  // 设定范例接线P7：只在设定页/作者页提供本步范例操作。
  function 页标签() {
    if (typeof STATE === "undefined" || !STATE) return "";
    var 页 = STATE.mode;
    return 页 != null ? String(页) : "";
  }
  function 条目标签() {
    if (typeof STATE === "undefined" || !STATE || STATE.selected == null) return "";
    return String(STATE.selected);
  }
  function 库标签() {
    return typeof STORE !== "undefined" && STORE && STORE.vault != null ? String(STORE.vault) : "";
  }
  function 正文输入() { return document.querySelector("#editor #f-body"); }
  function 正文可编辑(输入) {
    return !!输入 && 输入.isConnected !== false && !输入.disabled && !输入.readOnly && typeof 输入.value === "string";
  }
  function 范例类别(模式) {
    var 字 = String((模式 && 模式.玩法) || "") + " " + String((模式 && 模式.呈现) || "");
    if (/pokemon|宝可梦/i.test(字)) return "pokemon";
    if (/xiu|xian|修仙|修真|仙侠|cultivat/i.test(字)) return "xiuxian";
    return 模式 && 模式.呈现 === "galgame" ? "galgame" : "normal";
  }
  function 范例文本(模式) {
    return {
      normal: "旧书店藏在城南梧桐巷的拐角，木门被雨水泡得发胀。店主姓沈，总把受潮的书摊在窗边晾着。",
      galgame: "雨点敲着玻璃。她推门进来，发梢还挂着水珠，却先把怀里的书护在胸前：“……还有人在吗？”",
      xiuxian: "青石观隐在半山雾里，檐角悬着一枚生锈的铜铃。守观人闭眼扫地，扫帚离地三寸，落叶却自行分到两边。",
      pokemon: "雨棚下的长椅上放着一只湿透的背包，旁边的精灵球还在轻轻晃动。远处草丛传来短促的鸣叫，像在提醒来客别靠得太近。"
    }[范例类别(模式)];
  }

  function 制作步骤标签() {
    try {
      if (typeof 取得 !== "function") return "";
      var 源 = 取得();
      var 状 = 源 && typeof 源.读取 === "function" ? 源.读取() : null;
      return 状 && 状.步骤 != null ? String(状.步骤) : "";
    } catch (_) {
      return "";
    }
  }

  function 建立文字范例(设置) {
    function 取当前目标() {
      try { return 设置.取目标(); } catch (_) { return null; }
    }
    var 初始目标 = 取当前目标();
    var 输入 = 初始目标 && 初始目标.输入;
    if (!正文可编辑(输入)) return null;

    var 快照 = {
      工程: 身份(),
      vault: 库标签(),
      步骤: 制作步骤标签(),
      页面: 页标签(),
      选中: 设置.复核选中 ? 条目标签() : null,
      目标: 初始目标,
      输入: 输入,
      原文: 输入.value
    };
    var 提示 = 设置.提示;

    function 公共核对() {
      if (身份() !== 快照.工程) return 提示.工程;
      if (库标签() !== 快照.vault) return 提示.vault;
      if (设置.复核选中 && 条目标签() !== 快照.选中) return 提示.选中;
      if (页标签() !== 快照.页面) return 提示.页面;
      if (设置.核对步骤 && 制作步骤标签() !== 快照.步骤) return 提示.步骤;
      return "";
    }

    function 核对当前目标() {
      var 错误 = 公共核对();
      if (错误) return {error: 错误};
      var 当前目标 = 取当前目标();
      if (!当前目标 || !当前目标.输入) return {error: 提示.目标};
      if (设置.核对目标) {
        var 专属错误 = 设置.核对目标(快照.目标, 当前目标);
        if (专属错误) return {error: 专属错误};
      }
      var 当前输入 = 当前目标.输入;
      if (!正文可编辑(当前输入)) return {error: 提示.失效};
      if (当前输入.value !== 快照.原文) return {error: 提示.旧值};
      return {输入: 当前输入, 目标: 当前目标};
    }

    return {
      原值: 快照.原文,
      范例: 设置.范例,
      字段: 设置.字段,
      定位: function () {
        var 当前 = 核对当前目标();
        if (当前.error) return false;
        var 输入 = 当前.输入;
        try { 输入.scrollIntoView({block: "center", inline: "nearest"}); } catch (_) { /* 无滚动能力时直接聚焦。 */ }
        try { 输入.focus({preventScroll: true}); }
        catch (_) { try { 输入.focus(); } catch (_) { /* 聚焦失败时不改页面。 */ } }
        return true;
      },
      填入: function (允许替换) {
        var 当前 = 核对当前目标();
        if (当前.error) return {ok: false, error: 当前.error};
        if (快照.原文 && !允许替换) return {ok: false, error: 提示.替换};
        var 输入 = 当前.输入;
        try {
          输入.value = 设置.范例;
          输入.dispatchEvent(new Event("input", {bubbles: true}));
        } catch (_) {
          return {ok: false, error: 提示.写入};
        }
        return {ok: true};
      }
    };
  }

  function 建立设定范例(步骤, 模式) {
    if (步骤 !== "setting" || 页标签() !== "author" || !条目标签()) return null;
    if (!正文可编辑(正文输入())) return null;
    return 建立文字范例({
      取目标: function () {
        var 输入 = 正文输入();
        return 输入 ? {输入: 输入, 词条: 条目标签()} : null;
      },
      复核选中: true,
      核对步骤: true,
      核对目标: function (旧目标, 新目标) {
        if (!旧目标 || !新目标 || 旧目标.词条 !== 新目标.词条) return "已选词条已变化，请重新打开本步教程。";
        return "";
      },
      字段: "正文",
      范例: 范例文本(模式),
      提示: {
        工程: "工程已切换，请重新打开本步教程。",
        vault: "设定库已切换，请重新打开本步教程。",
        选中: "已选词条已变化，请重新打开本步教程。",
        页面: "当前页面已变化，请重新打开本步教程。",
        步骤: "制作步骤已变化，请重新打开本步教程。",
        目标: "正文编辑器已失效，请重新打开本步教程。",
        失效: "正文编辑器已失效，请重新打开本步教程。",
        旧值: "正文已被修改，请重新打开本步教程。",
        替换: "正文已有内容；请先勾选替换，再填入范例。",
        写入: "无法写入正文；目标可能已失效，请重试。"
      }
    });
  }

  function 默认开场正文目标() {
    try {
      if (typeof OPENINGS === "undefined" || !OPENINGS || !OPENINGS.已载入 || !Array.isArray(OPENINGS.items)) return null;
      var 默认ID = OPENINGS.defaultId;
      if (默认ID == null) return null;

      var 索引 = -1;
      for (var i = 0; i < OPENINGS.items.length; i++) {
        var 项 = OPENINGS.items[i];
        if (项 && 项.id === 默认ID) {
          if (索引 !== -1) return null;
          索引 = i;
        }
      }
      if (索引 < 0) return null;

      var 输入 = document.querySelector('#openings textarea[data-op-body="' + 索引 + '"]');
      if (!正文可编辑(输入)) return null;

      return {id: 默认ID, 索引: 索引, 输入: 输入, 标题: (function () { var 项 = OPENINGS.items[索引]; var 标题 = 项 && (typeof 项.title === "string" && 项.title.trim() ? 项.title : (typeof 项.标题 === "string" && 项.标题.trim() ? 项.标题 : "")); return 标题 || "未命名"; })()};
    } catch (_) {
      return null;
    }
  }

  function 建立开场范例(步骤, 模式) {
    if (步骤 !== "story" || 页标签() !== "openings") return null;
    if (制作步骤标签() !== "story") return null;
    var 初始目标 = 默认开场正文目标();
    if (!初始目标) return null;

    var 提示 = {
      工程: "工程已切换，请重新打开本步教程。",
      vault: "内容库已切换，请重新打开本步教程。",
      选中: "已选内容已变化，请重新打开本步教程。",
      页面: "当前页面已变化，请重新打开本步教程。",
      步骤: "当前制作步骤已变化，请重新打开本步教程。",
      目标: "默认开场或对应开场正文已变化，请重新打开本步教程。",
      失效: "默认开场正文编辑器已失效，请重新打开本步教程。",
      旧值: "默认开场正文已被修改，请重新打开本步教程。",
      替换: "默认开场正文已有内容；请先勾选替换，再填入范例。",
      写入: "无法写入默认开场正文；目标可能已失效，请重试。"
    };

    return 建立文字范例({
      取目标: 默认开场正文目标,
      复核选中: false,
      核对步骤: true,
      核对目标: function (旧目标, 新目标) {
        if (!旧目标 || !新目标) return 提示.目标;
        if (旧目标.id !== 新目标.id) return "默认开场已切换，请重新打开本步教程。";
        if (旧目标.索引 !== 新目标.索引) return "默认开场列表已重新排序，请重新打开本步教程。";
        return "";
      },
      字段: "默认开场 · " + 初始目标.标题 + " / 开场正文",
      范例: 范例文本(模式),
      提示: 提示
    });
  }

  function 建立步骤范例(步骤, 模式) {
    if (步骤 === "setting") return 建立设定范例(步骤, 模式);
    if (步骤 === "story") return 建立开场范例(步骤, 模式);
    return null;
  }

  function 打开教程(主题ID) {
    var 模式 = 当前模式();
    模式.步骤 = 取得().读取().步骤;
    var 内容 = 制作教程.取(模式);
    // 教程进度实况：只读当前工程已载入事实
    function 教程步骤实况(模式) {
        if (typeof STORE === 'undefined' || !STORE || !STORE.live || !STORE.project || !STORE.vault || !模式) {
            return '待载入';
        }

                function 模式显示(值) {
            var 原文 = 值 == null ? '' : String(值).trim();
            var 表 = { normal: '普通', galgame: 'Galgame', pokemon: '宝可梦', none: '无战斗', xiuxian: '修仙', xianxia: '修仙', cultivation: '修仙' };
            if (原文.indexOf('custom:') === 0) {
              var 配置 = 当前模式();
              if (配置.玩法 !== 原文) return '自定义玩法';
              var 模组 = typeof CARDINFO !== 'undefined' && CARDINFO.战斗模组;
              var 包覆盖 = 模组 && 模组.包覆盖;
              if (包覆盖 && typeof 包覆盖 === 'object' &&
                  Object.prototype.toString.call(包覆盖) === '[object Object]') {
                  var 清单 = 包覆盖.清单 && typeof 包覆盖.清单 === 'object' ? 包覆盖.清单 :
                      (包覆盖.manifest && typeof 包覆盖.manifest === 'object' ? 包覆盖.manifest : 包覆盖);
                  var 名 = 清单 && 清单.玩法名;
                  if ((名 == null || String(名).trim() === '') && 包覆盖.玩法名 != null) 名 = 包覆盖.玩法名;
                  if (名 != null && String(名).trim()) return String(名).trim();
              }
              return '自定义玩法';
          }
          return Object.prototype.hasOwnProperty.call(表, 原文) ? 表[原文] : 原文;
        }
        var 步骤 = 模式.步骤;

        if (步骤 === 'create') {
            var 建卡呈现 = 模式.呈现 == null ? '' : String(模式.呈现).trim();
            var 建卡玩法 = 模式.玩法 == null ? '' : String(模式.玩法).trim();
            if (!建卡呈现 || !建卡玩法) return '待载入';
            return '建卡：当前呈现 ' + 模式显示(建卡呈现) + '；当前玩法 ' + 模式显示(建卡玩法) + '。';
        }

        if (步骤 === 'setting') {
            if (typeof CARD === 'undefined' || !CARD || !Array.isArray(CARD.entries)) return '待载入';
            var 正文词条 = 0;
            CARD.entries.forEach(function (项) {
                if (项 && typeof 项.body === 'string' && 项.body.trim()) 正文词条++;
            });
            return '设定：有正文的词条 ' + 正文词条 + ' 条。';
        }

        if (步骤 === 'rules') {
            if (typeof STORE === 'undefined' || !STORE || typeof STORE.currentAuthorVars !== 'function') return '待载入';
            var 规则玩法 = 模式.玩法 == null ? '' : String(模式.玩法).trim();
            if (!规则玩法) return '待载入';
            var 当前卡变量表 = STORE.currentAuthorVars();
            if (当前卡变量表 == null) return '待载入';
            var 规则变量数 = Array.isArray(当前卡变量表) ? 当前卡变量表.length : Object.keys(当前卡变量表).length;
            return '规则：当前玩法「' + 模式显示(规则玩法) + '」已配置变量 ' + 规则变量数 + ' 条（整卡变量；无战斗时也适用）。';
        }

        if (步骤 === 'story') {
            if (typeof OPENINGS === 'undefined' || !OPENINGS || !OPENINGS.已载入 || !Array.isArray(OPENINGS.items)) return '待载入';
            var 正文开场 = 0;
            OPENINGS.items.forEach(function (项) {
                if (项 && typeof 项.content === 'string' && 项.content.trim()) 正文开场++;
            });
            return '故事：有正文的开场 ' + 正文开场 + ' 条。';
        }

        if (步骤 === 'appearance') {
            if (typeof 媒体库 === 'undefined' || !媒体库 || !媒体库.清单 || !Array.isArray(媒体库.清单.条目)) return '待载入';
            var 素材总数 = 媒体库.清单.条目.length;
            var 已绑定素材 = 0;
            媒体库.清单.条目.forEach(function (项) {
                if (项 && Array.isArray(项.关联) && 项.关联.length > 0) 已绑定素材++;
            });
            return '外观：素材 ' + 素材总数 + ' 个，已绑定 ' + 已绑定素材 + ' 个。';
        }

        if (步骤 === 'delivery') {
            if (typeof 交付选择 === 'undefined' || !交付选择 || typeof 交付选择.教程交付状态 !== 'function') return '待载入';
            return 交付选择.教程交付状态();
        }

        return '待载入';
    }
    内容.进度 = 教程步骤实况(模式);
    if (typeof TUTORIALS !== 'undefined') {
      var Galgame专属 = {persona: true, vevent: true, 'daily-tags': true, autoplay: true};
      TUTORIALS.filter(function (项) {
        if (主题ID) return 项.id === 主题ID;
        var 属 = 制作流程.归属(项.page);
        return 属 && 属.步骤 === 模式.步骤;
      }).forEach(function (项) {
        var 参考 = 技术参考(项);
        if (模式.呈现 !== 'galgame' && Galgame专属[项.id]) {
          参考.名称 = 'Galgame 专属 · ' + 参考.名称;
          参考.说明 = '这一节只适用于 Galgame 卡；普通卡可以跳过。\n\n' + 参考.说明;
        }
        内容.术语.push(参考);
        if (主题ID === 项.id) 内容.展开术语 = 参考.名称;
      });
    }
    var 范例操作 = 建立步骤范例(模式.步骤, 模式);
    if (范例操作) 内容.范例操作 = 范例操作;
    本步教程界面.打开(内容);
    return true;
  }
  /* ============================================================
     T25 1.4 / 5.7 / G.4 · 顶栏库抽屉与唯一试玩入口
     ------------------------------------------------------------
     抽屉只复用既有页面已提供的 HTML 与读写接口，不另造模板库 / 素材库：
       · 模板库 = 模板制作.画页面HTML()（作者级跨工程库 + 卡内快照）
       · 素材库 = 素材库面板HTML()（媒体库 manifest 的展示与管理）
     打开与关闭只动工作台里的抽屉，不切步骤、不重画主编辑器，
     所以当前步骤、选中条目、草稿与焦点都留在原处。
     ============================================================ */
  function 抽屉逃(值) {
    return String(值 == null ? '' : 值)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function 抽屉提示(话) {
    return '<p class="maker-workbench-drawer-empty">' + 抽屉逃(话) + '</p>';
  }
  function 取模板抽屉内容(刷新) {
    try {
      if (typeof 模板制作 === 'undefined' || !模板制作 || typeof 模板制作.画页面HTML !== 'function') {
        return 抽屉提示('模板制作页还没载入；模板库暂时读不到。可先打开「界面与素材 → 模板制作」再回来。');
      }
      if (typeof 模板制作.作者库就绪 === 'function' && !模板制作.作者库就绪() &&
          typeof 模板制作.载作者库 === 'function') {
        try {
          var 载入 = 模板制作.载作者库();
          if (载入 && typeof 载入.then === 'function') {
            载入.then(function () {
              try { if (typeof 刷新 === 'function') 刷新(); } catch (e) {}
            }, function () {});
          }
        } catch (e0) {}
      }
      return 模板制作.画页面HTML({ 抽屉: true });
    } catch (e) {
      return 抽屉提示('模板库内容没载入：' + ((e && e.message) || e));
    }
  }
  function 取素材抽屉内容() {
    try {
      if (typeof 素材库面板HTML !== 'function') {
        return 抽屉提示('素材库模块还没载入；文件上传仍在「界面与素材 → 媒体库」。');
      }
      return 素材库面板HTML({ 抽屉: true });
    } catch (e) {
      return 抽屉提示('素材库内容没载入：' + ((e && e.message) || e));
    }
  }
  function 可试玩() {
    try {
      return !!(typeof STORE !== 'undefined' && STORE && STORE.live === true && typeof 切页 === 'function');
    } catch (e) { return false; }
  }
  function 打开试玩() {
    if (typeof 切页 !== 'function') {
      if (typeof 说一句 === 'function') 说一句('试玩入口还没载入。');
      return;
    }
    if (typeof STATE !== 'undefined' && STATE && STATE.mode === 'preview') return;
    切页('preview');
  }
  function 顶栏抽屉入口们() {
    return [
      {id: 'templates', 名称: '模板库', 标题: '模板库（作者级 · 跨工程；应用前不写卡）', 内容: 取模板抽屉内容},
      {id: 'assets', 名称: '素材库', 标题: '素材库（当前工程；上传仍在「界面与素材 → 媒体库」）', 内容: 取素材抽屉内容}
    ];
  }

  function 身份() { return String(STORE.project || '离线工作区'); }
  function 取得() {
    if (!导航 || 导航.读取().工程 !== 身份()) {
      导航 = 制作流程导航.创建({工程: 身份(), 编辑器: STATE.mode, 步骤: STATE.制作步骤});
      记忆 = {};
    }
    return 导航;
  }
  function 编辑器适用(id) {
    var 模式 = 当前模式();
    if (id === 'battle') return 模式.玩法 !== 'none';
    if (id === 'trpg') return 模式.呈现 === 'normal';
    return true;
  }
  function 恢复编辑器(id) {
    return 编辑器适用(id) ? id : 默认编辑器('rules');
  }
  function 步骤入口(步骤) {
    var 上次 = 记忆[步骤];
    return 上次 && 编辑器适用(上次) ? 上次 : 默认编辑器(步骤);
  }
  function 编辑器们(步骤) {
    return Object.keys(名称).filter(function (id) {
      var 属 = 制作流程.归属(id);
      return 属 && 属.步骤 === 步骤 && 编辑器适用(id);
    }).map(function (id) { return {id: id, 名称: id === 'daily' ? (当前模式().呈现 === 'galgame' ? '日常与好感度' : '人物好感') : 名称[id]}; });
  }
  function 移动(方向) {
    var 当前 = 取得().读取();
    var 步骤 = 制作流程.相邻(当前.步骤, 方向);
    if (步骤) 切页(步骤入口(步骤), undefined, 方向);
  }
  function 点击步骤(id) {
    var 当前 = 取得().读取();
    if (!制作流程.步骤().some(function (项) { return 项.id === id; })) return;
    var 编辑器 = 步骤入口(id);
    if (编辑器 !== 当前.编辑器) 切页(编辑器, undefined, {点击步骤:id});
  }
  function 返回键() {
    try {
      var 工程 = 身份();
      return 工程 && 工程 !== '离线工作区' ? 返回键前缀 + encodeURIComponent(工程.replace(/\\/g, '/')) : '';
    } catch (_) { return ''; }
  }
  function 记住返回(步骤, 编辑器) {
    if (!步骤 || 步骤 === 'delivery') return;
    var 工程 = 身份();
    if (上次编辑 && 上次编辑.工程 === 工程 && 上次编辑.步骤 === 步骤 && 上次编辑.编辑器 === 编辑器) return;
    上次编辑 = {工程: 工程, 步骤: 步骤, 编辑器: 编辑器};
    var 键 = 返回键();
    if (!键) return;
    try { localStorage.setItem(键, JSON.stringify({步骤: 步骤, 编辑器: 编辑器})); } catch (_) {}
  }
  function 读回返回() {
    if (上次编辑 && 上次编辑.工程 === 身份()) return 上次编辑;
    var 键 = 返回键();
    if (!键) return null;
    var 原 = null;
    try { 原 = JSON.parse(localStorage.getItem(键) || 'null'); } catch (_) { return null; }
    if (!原 || typeof 原.步骤 !== 'string' || typeof 原.编辑器 !== 'string' || 原.步骤 === 'delivery') return null;
    var 属 = 制作流程.归属(原.编辑器);
    if (!属 || 属.种类 !== '步骤' || 属.步骤 !== 原.步骤) return null;
    return {工程: 身份(), 步骤: 原.步骤, 编辑器: 原.编辑器};
  }
  function 返回目标() {
    var 源 = 读回返回();
    var 当前 = 取得().读取();
    var 步骤 = 源 ? 源.步骤 : (制作流程.相邻(当前.步骤, -1) || 'appearance');
    var 编辑器 = 源 ? 源.编辑器 : 步骤入口(步骤);
    var 步骤们 = 制作流程.步骤();
    for (var i = 0; i < 步骤们.length; i++) {
      if (步骤们[i].id === 步骤) {
        return {工程: 身份(), 步骤: 步骤, 编辑器: 编辑器, 序号: i + 1, 名称: 步骤们[i].名称};
      }
    }
    return null;
  }
  function 返回编辑() {
    var 目标 = 返回目标();
    if (!目标 || 目标.步骤 === 'delivery' || 目标.工程 !== 身份()) return false;
    var 当前 = 取得().读取();
    if (目标.工程 !== 当前.工程) return false;
    var 编辑器 = 目标.编辑器;
    var 属 = 制作流程.归属(编辑器);
    if (!属 || 属.种类 !== '步骤' || 属.步骤 !== 目标.步骤 || !编辑器适用(编辑器)) {
      编辑器 = 步骤入口(目标.步骤);
    }
    if (编辑器 === 当前.编辑器) return true;
    切页(编辑器, undefined, {点击步骤: 目标.步骤});
    return true;
  }
  function 更新() {
    var 根 = document.getElementById('maker-workbench-root');
    if (!根) return;
    var 当前 = 取得().读取();
    STATE.制作步骤 = 当前.步骤;
    var 属 = 制作流程.归属(当前.编辑器);
    if (属 && 属.种类 === '步骤') {
      记忆[当前.步骤] = 当前.编辑器;
      if (当前.步骤 !== 'delivery') 记住返回(当前.步骤, 当前.编辑器);
    }
    var 配置 = {
      步骤: 制作流程.步骤(), 当前: 当前.步骤,
      编辑器们: 编辑器们(当前.步骤), 编辑器: 步骤入口(当前.步骤),
      上一步: function () { 移动(-1); }, 下一步: function () { 移动(1); },
      选择步骤: 点击步骤,
      选择编辑器: function (id) { 切页(id); },
      辅助入口们: ['guide', 'make', 'notes', 'appearance'].map(function (id) {
        return {
          id: id,
          名称: 名称[id],
          标题: id === 'guide' ? '本步教程：1-2-3 操作、完成标志和当前模式例子' : ''
        };
      }),
      打开辅助: function (id) { 切页(id); },
      试玩: 可试玩() ? {
        名称: '试玩',
        标题: '打开试玩与交付（文件导出与一键导入 ElecKoi 仍在那里）',
        打开: 打开试玩
      } : null,
      抽屉入口们: 顶栏抽屉入口们(),
      组合: 组合可切换() ? {
        名称: 当前组合名(),
        标题: '当前作品组合：' + 当前组合名() + '（点击更换卡型与玩法）',
        打开: 打开组合切换
      } : null
    };
    // 辅助内容不能假装仍选中主编辑器，否则用户重选同一项不触发 change，无法返回。
    if (属 && 属.种类 === '辅助') {
      配置.编辑器们.unshift({id: 当前.编辑器, 名称: 名称[当前.编辑器] + '（辅助）'});
      配置.编辑器 = 当前.编辑器;
    }
    if (!界面) 界面 = 制作流程工作台.挂载(根, 配置);
    else 界面.更新(配置);
    if (STATE.mode === 'project') 画作品();
  }
  /* 作者可见的名字：有卡名用卡名；没有卡名时用工程显示名；
     拿到的只是目录时只取最后一段，绝不把完整盘符路径摆到界面上。 */
  function 可见工程名(值) {
    var s = String(值 == null ? '' : 值).trim().replace(/[\\/]+$/, '');
    if (!s) return '';
    if (/^[A-Za-z]:$/.test(s)) return '';
    var m = /[\\/]([^\\/]+)$/.exec(s);
    return m ? m[1] : s;
  }
  function 作品显示名() {
    var 卡名 = '';
    try { 卡名 = CARDINFO && typeof CARDINFO.name === 'string' ? CARDINFO.name.trim() : ''; } catch (e) {}
    if (卡名) {
      /* 卡名可能是从别处带来的完整路径。标题只显示真实作品名；
         内部打开工程路径仍由 STORE.project 保留，不改数据。 */
      var 卡名可见 = 可见工程名(卡名);
      if (卡名可见) return 卡名可见;
    }
    var 工程名 = '';
    try { 工程名 = (typeof 现在工程名 === 'function') ? String(现在工程名()) : ''; } catch (e) {}
    if (!工程名) {
      try { 工程名 = (typeof PROJ !== 'undefined' && PROJ && PROJ.现在的) ? String(PROJ.现在的) : ''; } catch (e) {}
    }
    工程名 = 可见工程名(工程名);
    if (工程名) return 工程名;
    try { return 可见工程名(STORE && STORE.project) || '未命名作品'; } catch (e) { return '未命名作品'; }
  }
  function 呈现显示名(值) {
    if (值 === 'pokemon') return '宝可梦（独立战斗）';
    if (值 === 'galgame') return 'Galgame';
    return '普通卡';
  }
  function 玩法显示名(值, 组合) {
    if (组合 && 组合.玩法名) return 组合.玩法名;
    if (值 === 'none') return '无战斗';
    if (值 === 'pokemon') return '宝可梦';
    if (值 === 'cultivation') return '修仙';
    if (typeof 值 === 'string' && 值.indexOf('custom:') === 0) return '自定义玩法';
    return 值 ? String(值) : '无战斗';
  }
  function 画作品() {
    var 根 = document.getElementById('project');
    if (!根) return;
    // 这里只回显当前作品；修改和新建仍使用已有的数据接口。
    var 配置 = 当前模式();
    var 组合 = 配置 && 作品组合.全部().filter(function (项) { return 项.呈现 === 配置.呈现 && 项.玩法 === 配置.玩法; })[0];
    var 显示名 = 作品显示名();
    根.replaceChildren();
    var 面板 = document.createElement('section');
    面板.className = 'maker-current-project';
    面板.setAttribute('aria-label', '当前作品');

    var 名称区 = document.createElement('div');
    名称区.className = 'maker-current-project-identity';
    var 标签 = document.createElement('p');
    标签.className = 'maker-current-project-label';
    标签.textContent = '当前作品';
    var 标题 = document.createElement('h2');
    标题.className = 'maker-current-project-name';
    标题.textContent = 显示名;
    名称区.appendChild(标签);
    名称区.appendChild(标题);

    var 信息区 = document.createElement('dl');
    信息区.className = 'maker-current-project-meta';
    if (组合) 信息区.title = 组合.名称;
    function 信息项(键, 值, 类名) {
      var 项 = document.createElement('div');
      项.className = 'maker-current-project-meta-item' + (类名 ? ' ' + 类名 : '');
      var 键节点 = document.createElement('dt');
      键节点.textContent = 键;
      var 值节点 = document.createElement('dd');
      值节点.textContent = 值;
      项.appendChild(键节点);
      项.appendChild(值节点);
      return 项;
    }
    信息区.appendChild(信息项('卡型', 呈现显示名(配置 && 配置.呈现), 'maker-current-project-type'));
    信息区.appendChild(信息项('玩法', 玩法显示名(配置 && 配置.玩法, 组合), 'maker-current-project-gameplay'));

    var 操作区 = document.createElement('div');
    操作区.className = 'maker-current-project-actions';
    var 继续 = document.createElement('button');
    继续.type = 'button';
    继续.className = 'run-btn maker-current-project-continue';
    继续.textContent = '继续制作';
    继续.setAttribute('aria-label', '继续制作《' + 显示名 + '》');
    继续.addEventListener('click', function () { 移动(1); });
    var 导入 = document.createElement('button');
    导入.type = 'button';
    导入.className = 'run-btn ghost';
    导入.textContent = '导入工程包、角色卡或世界书';
    导入.setAttribute('data-wb-import', '1');

    面板.appendChild(名称区);
    面板.appendChild(信息区);
    面板.appendChild(操作区);
    操作区.appendChild(继续);
    操作区.appendChild(导入);
    根.appendChild(面板);
  }
  /* ============================================================
     T25 G.3 · 已创建作品的「当前组合」入口
     ------------------------------------------------------------
     固定用 `作品组合.全部()` 这一份组合目录（和首次创建同一个下拉），
     不另造格式 / 玩法两套并行配置器。
     保存时复用两条已通过路径：
       · 卡型：`设卡类型`（B-04a）
       · 玩法：`战斗模组页.切玩法`（B-04b 的内置换包路径）
     动作只在当前步骤上打开一张对话框；保存 / 取消都回到原步骤。
     ============================================================ */
  var 组合切换视图 = null;
  var 组合切换遮 = null;
  var 组合切换中 = false;

  function 组合目录() {
    try { return (typeof 作品组合 !== 'undefined' && 作品组合 && typeof 作品组合.全部 === 'function') ? 作品组合.全部() : []; }
    catch (e) { return []; }
  }

  function 当前组合项() {
    var 配置 = 当前模式();
    var 表 = 组合目录();
    for (var i = 0; i < 表.length; i += 1) {
      if (表[i] && 表[i].呈现 === 配置.呈现 && 表[i].玩法 === 配置.玩法) return 表[i];
    }
    return null;
  }

  function 当前组合名() {
    var 项 = 当前组合项();
    if (项 && 项.名称) return 项.名称;
    var 配置 = 当前模式();
    return 呈现显示名(配置.呈现) + '＋' + 玩法显示名(配置.玩法, null);
  }

  function 组合可切换() {
    try {
      return !!(typeof CARDINFO !== 'undefined' && CARDINFO &&
        typeof STORE !== 'undefined' && STORE && STORE.live === true);
    } catch (e) { return false; }
  }

  function 关闭组合切换() {
    if (!组合切换中) return;
    组合切换中 = false;
    try { if (组合切换视图 && typeof 组合切换视图.销毁 === 'function') 组合切换视图.销毁(); } catch (e) {}
    组合切换视图 = null;
    try {
      if (组合切换遮 && 组合切换遮.parentNode) 组合切换遮.parentNode.removeChild(组合切换遮);
    } catch (e2) {}
    组合切换遮 = null;
  }

  async function 应用组合切换(载荷) {
    var 目标 = 载荷 && 载荷.作品配置;
    if (!目标 || typeof 目标 !== 'object') throw new Error('没有选择作品组合');
    var 来源project = 载荷 && 载荷.来源工程;
    var 来源vault = 载荷 && 载荷.来源库;
    if (!来源project || !来源vault) throw new Error('缺少作品组合来源');
    var 响应;
    try {
      响应 = await fetch('/api/project-composition', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(载荷)
      });
    } catch (e) {
      throw new Error('作品组合保存失败：' + ((e && e.message) || '网络连接失败'));
    }
    var d = null;
    try { d = await 响应.json(); } catch (e2) {}
    if (!响应.ok || !d || d.ok !== true) {
      throw new Error((d && (d.error || d.原因 || d.原ID)) || '作品组合保存失败');
    }
    关闭组合切换();
    function 仍是载荷来源() {
      return typeof STORE !== 'undefined' && STORE &&
        STORE.project === 来源project && STORE.vault === 来源vault;
    }
    try {
      if (!仍是载荷来源()) return { ok: true, refreshed: false };
      var 提醒列表 = [];
      var 提醒组 = [d.提醒, d.衍生提醒];
      for (var i = 0; i < 提醒组.length; i++) {
        var 提醒项组 = Array.isArray(提醒组[i]) ? 提醒组[i] : [提醒组[i]];
        for (var j = 0; j < 提醒项组.length; j++) {
          var 提醒文字 = 提醒项组[j];
          if (typeof 提醒文字 === 'string' && 提醒文字.trim()) 提醒列表.push(提醒文字);
        }
      }
      if (提醒列表.length && typeof alert === 'function') alert(提醒列表.join('\n'));
      if (!仍是载荷来源()) return { ok: true, refreshed: false };
      window.location.reload();
      return { ok: true, refreshed: true };
    } catch (e3) {
      var 提示 = '组合已保存，当前页面未刷新，请重新打开作品';
      if (typeof 说一句 === 'function') 说一句(提示);
      else if (typeof alert === 'function') alert(提示);
      return { ok: true, refreshed: false };
    }
  }

  function 打开组合切换() {
    if (组合切换中) return;
    if (!组合可切换()) {
      if (typeof 说一句 === 'function') 说一句('还没有打开的作品，先新建或打开一个工程。');
      return;
    }
    if (typeof 创建作品界面 === 'undefined' || !创建作品界面 || typeof 创建作品界面.挂载 !== 'function') {
      if (typeof 说一句 === 'function') 说一句('作品组合切换界面还没载入。');
      return;
    }
    var 配置 = 当前模式();
    var 遮 = document.createElement('div');
    遮.className = 'maker-combo-mask';
    遮.setAttribute('data-maker-combo-mask', '1');
    var 盒 = document.createElement('section');
    盒.className = 'maker-combo-dialog';
    盒.setAttribute('role', 'dialog');
    盒.setAttribute('aria-modal', 'true');
    盒.setAttribute('aria-labelledby', 'maker-combo-title');
    var 头 = document.createElement('div');
    头.className = 'maker-combo-head';
    var 题 = document.createElement('h2');
    题.id = 'maker-combo-title';
    题.tabIndex = -1;
    题.textContent = '更换作品组合';
    var 关 = document.createElement('button');
    关.type = 'button';
    关.className = 'maker-combo-close';
    关.textContent = '×';
    关.title = '关闭，不改作品组合';
    关.setAttribute('aria-label', '关闭，不改作品组合');
    关.addEventListener('click', 关闭组合切换, false);
    头.appendChild(题);
    头.appendChild(关);
    var 说明 = document.createElement('p');
    说明.className = 'maker-combo-note';
    说明.textContent = '当前：' + 当前组合名() + '。卡型、玩法和界面模板一起保存；保存后仍在当前步骤，取消不改任何数据。';
    var 表单盒 = document.createElement('div');
    表单盒.className = 'maker-combo-form';
    盒.appendChild(头);
    盒.appendChild(说明);
    盒.appendChild(表单盒);
    遮.appendChild(盒);
    document.body.appendChild(遮);
    组合切换中 = true;
    组合切换遮 = 遮;
    组合切换视图 = 创建作品界面.挂载(表单盒, {
      模式: '切换',
      当前: { 呈现: 配置.呈现, 玩法: 配置.玩法, 模板: (STORE.创建配置 || {}).模板 || (配置.玩法 === 'pokemon' ? 'pokemon-journey-battle' : 配置.玩法 === 'Gal' ? ((CARDINFO?.制作区?.模板 === 'gal-say-multi' || CARDINFO?.输出窗口模式 === '追加') ? 'gal-say-multi' : 'gal-say-single') : 'normal-say') },
      提交: 应用组合切换,
      取消: 关闭组合切换
    });
    遮.addEventListener('mousedown', function (ev) { if (ev.target === 遮) 关闭组合切换(); }, false);
    遮.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); 关闭组合切换(); }
    }, false);
    try { 题.focus(); } catch (e4) {}
  }

  return Object.freeze({取得: 取得, 更新: 更新, 打开教程: 打开教程, 编辑器适用: 编辑器适用, 恢复编辑器: 恢复编辑器, 返回目标: 返回目标, 返回编辑: 返回编辑, 打开组合切换: 打开组合切换, 关闭组合切换: 关闭组合切换, 当前组合名: 当前组合名});
}());
