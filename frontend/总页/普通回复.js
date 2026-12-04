(function (根) {
  'use strict';

  const 特殊行 = /^\s*【(?:界面|屏|场景|地点|在场|出场|发言人)】|【(?:say\s|narrate】|choice】)|<\s*(?:say|narrate|choice)\b/im;
  const 试听轨 = {bgm:'BGM', ambient:'环境音', sfx:'音效', voice:'语音'};

  function 安(s) {
    return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  }

  function 恢复宿主旁白(显示稿, 原稿) {
    if (typeof 显示稿 !== 'string' || typeof 原稿 !== 'string' ||
        !显示稿.includes('<!-- eleckoi:rich-replacement:start -->') || !原稿.includes('【narrate')) return 显示稿;
    // 普通前端自行解析旁白。只还原宿主对本条原稿生成的标准旁白片段，其它显示替换照旧。
    const 原旁白 = new Set(Array.from(原稿.matchAll(/【narrate\s*】([\s\S]*?)【\/\s*narrate\s*】/g), 命中 => 命中[1]));
    if (!原旁白.size) return 显示稿;
    return 显示稿.replace(/<!-- eleckoi:rich-replacement:start -->\r?\n<div class="dlg-narr">([\s\S]*?)<\/div>\r?\n<!-- eleckoi:rich-replacement:end -->/g,
      (片段, 内文) => 原旁白.has(内文) ? '【narrate】' + 内文 + '【/narrate】' : 片段);
  }

  function 创建(状态栏, 媒体, 附件规则, 场景声 = [], 节点场景 = {}, 节点背景 = {}) {
    const 公开变量 = new Set(Array.isArray(状态栏?.公开变量) ? 状态栏.公开变量 : []);
    const 公开初值 = 状态栏?.公开初值 && typeof 状态栏.公开初值 === 'object' && !Array.isArray(状态栏.公开初值)
      ? 状态栏.公开初值 : {};
    let 宿主快照 = Object.create(null);
    let 宿主会话 = '';
    const 描述 = Object.entries(媒体 || {});
    const 场景表 = 节点场景 && typeof 节点场景 === 'object' && !Array.isArray(节点场景) ? 节点场景 : {};
    const 背景表 = 节点背景 && typeof 节点背景 === 'object' && !Array.isArray(节点背景) ? 节点背景 : {};
    const 关联表 = Object.create(null);
    for (const [码, 条] of 描述) {
      if (!条 || 条.类别 !== '背景' || !Array.isArray(条.关联)) continue;
      for (const 键 of 条.关联) if (typeof 键 === 'string' && 键 && !关联表[键]) 关联表[键] = 码;
    }
    const 代号 = (类别, 名称) => 描述.find(([,条]) => 条.类别 === 类别 && 条.名称 === 名称)?.[0];
    const 隐藏素材 = new Set(场景声.concat(描述.filter(([,条]) => (!状态栏.音频 && 条.类型 === 'audio') ||
      (!状态栏.背景 && 条.类别 === '背景')).map(([码]) => 码)));
    const 显示素材 = 根.制作素材显示.创建(媒体, 隐藏素材, 附件规则, true);

    function 规范码(码) {
      return typeof 码 === 'string' ? 码.normalize('NFKC').replace(/\s+/g, '').toUpperCase() : '';
    }
    function 绑定码(节点, 场景) {
      const 键 = [节点, 场景].filter(x => typeof x === 'string' && x);
      for (const k of 键) {
        const 显式 = Object.prototype.hasOwnProperty.call(背景表, k) ? 背景表[k] : '';
        const 码 = 规范码(显式) || 规范码(关联表[k]);
        if (码 && 描述.some(([现码, 条]) => 现码 === 码 && 条.类别 === '背景')) return 码;
      }
      return '';
    }
    function 文内已有背景(text) {
      if (!状态栏.背景) return false;
      const 文 = String(text);
      return 描述.some(([码, 条]) => 条.类别 === '背景' && 文.includes(码));
    }
    function 背景码(情境, 显式场景) {
      if (!状态栏.背景) return '';
      const 显 = 显式场景 ? 代号('背景', 显式场景) : '';
      if (显) return 显;
      const 上下 = 情境 && typeof 情境 === 'object' && !Array.isArray(情境) ? 情境 : null;
      const 节点 = 上下 && typeof 上下.节点 === 'string' ? 上下.节点.trim() : '';
      const 场景 = 上下 && typeof 上下.场景 === 'string' ? 上下.场景.trim() : '';
      return 绑定码(节点, 场景) || (场景 ? 代号('背景', 场景) : '');
    }

    function 可读(源, 名) {
      return !!源 && typeof 源 === 'object' && !Array.isArray(源) &&
        Object.prototype.hasOwnProperty.call(源, 名);
    }

    /* 只暂存作者公开字段的玩家真值；消息自己的快照仍优先，false/0 都是真值。
       这里不写宿主变量，也不把内部变量带进页脚。
       第二参数是这份快照所属会话：调用端在 api.variables.getState 前后读同一次
       会话，只有两次一致才喂进来。换会话时调用端要立刻用 设宿主快照({}) 失效。 */
    function 设宿主快照(快照, 会话) {
      const 下 = Object.create(null);
      for (const 名 of 公开变量) {
        if (typeof 名 !== 'string' || 名 === '__proto__' || 名 === 'prototype' || 名 === 'constructor') continue;
        if (可读(快照, 名)) 下[名] = 快照[名];
      }
      宿主快照 = 下;
      宿主会话 = typeof 会话 === 'string' ? 会话.trim() : '';
      return 宿主快照;
    }

    /* 三个位置分开：初次开场 / 当前最后一条 / 历史消息。
       列表就是调用端实际渲染的业务消息列，位是这条消息在列里的下标。
       选项.有更早 = 这一页不是整段会话的开头；只有确实从头开始且仅一条，
       才把这条当「初次开场」，防止长会话只读一页时把当前消息误当开场。 */
    function 上下文(列, 位, 会话, 选项) {
      const 数 = Array.isArray(列) ? 列.length : 0;
      const 是末 = 数 > 0 && 位 === 数 - 1;
      const 是初 = 数 === 1 && 位 === 0 && !(选项 && 选项.有更早 === true);
      const 消息 = 数 > 0 ? 列[位] : null;
      const 快照 = 消息 && typeof 消息 === 'object' ? (消息.快照 || 消息.variableState) : null;
      const 快照节点 = 快照 && typeof 快照 === 'object' && !Array.isArray(快照) && typeof 快照.当前节点 === 'string'
        ? 快照.当前节点.trim() : '';
      const 活节点 = 选项 && typeof 选项.当前节点 === 'string' ? 选项.当前节点.trim() : '';
      const 节点 = 是末 && 活节点 ? 活节点 : 快照节点;
      const 场景 = 节点 && Object.prototype.hasOwnProperty.call(场景表, 节点) && typeof 场景表[节点] === 'string'
        ? 场景表[节点].trim() : '';
      return {
        阶段: 是初 ? '开场' : (是末 ? '当前' : '历史'),
        会话: typeof 会话 === 'string' ? 会话.trim() : '',
        节点, 场景
      };
    }

    function 变量行(快照, 情境) {
      const 消息快照 = 快照 && typeof 快照 === 'object' && !Array.isArray(快照) ? 快照 : null;
      const 上下 = 情境 && typeof 情境 === 'object' && !Array.isArray(情境) ? 情境 : null;
      /* 老调用方没有上下文时保持原行为：当前消息可借宿主，缺值可回退作者初值。
         新调用方必须传上下文，历史消息才不会被当前宿主值或初值污染。 */
      const 阶段 = 上下 && (上下.阶段 === '开场' || 上下.阶段 === '当前' || 上下.阶段 === '历史')
        ? 上下.阶段 : '开场';
      const 上下文会话 = 上下 && typeof 上下.会话 === 'string' ? 上下.会话.trim() : '';
      const 会话一致 = !上下 || !上下文会话 || !宿主会话 || 上下文会话 === 宿主会话;
      const 可借宿主 = 阶段 !== '历史' && 会话一致;
      const 可用初值 = 阶段 === '开场';
      return [...公开变量].filter(名 => typeof 名 === 'string' &&
        名 !== '__proto__' && 名 !== 'prototype' && 名 !== 'constructor').map(名 => {
          if (可读(消息快照, 名)) return {名, 值:消息快照[名]};
          if (可借宿主 && 可读(宿主快照, 名)) return {名, 值:宿主快照[名]};
          if (可用初值) {
            if (可读(公开初值, 名)) return {名, 值:公开初值[名]};
          }
          return null;
        }).filter(Boolean).filter(({值}) => typeof 值 === 'boolean' || typeof 值 === 'number' ||
          (typeof 值 === 'string' && 值.trim() && !/^\s*[\[{]/.test(值)));
    }

    function 状态(说话人, 心情, 快照, 情境) {
      if (!状态栏.开) return '';
      const 值们 = 变量行(快照, 情境);
      if (!说话人 && !值们.length) return '';
      let 角色 = '';
      if (说话人) {
        const 头像们 = 状态栏.头像 ? 描述.filter(([,条]) => 条.类别 === '立绘' && 条.角色 === 说话人) : [];
        const 选中 = 头像们.find(([,条]) => 条.表情 === 心情) || 头像们.find(([,条]) => 条.表情 === '平静') || 头像们[0];
        const 路 = 选中 && 根.制作素材显示.地址(选中[1].src);
        const 头像 = !状态栏.头像 ? '' : (路 ? '<img class="normal-reply-avatar" data-story-media="' + 安(选中[0]) + '" src="' + 安(路) + '" alt="">' :
          '<span class="normal-reply-avatar" aria-hidden="true">' + 安(Array.from(说话人)[0]) + '</span>');
        角色 = 头像 + '<b data-name-style="' + 安(状态栏.名字样式) + '">' + 安(说话人) + '</b>';
      }
      return '<footer class="normal-reply-state" aria-label="本条回复状态">' + 角色 +
        值们.map(({名, 值}) => '<span class="normal-reply-value"><span>' + 安(名) + '</span> ' + 安(值) + '</span>').join('') + '</footer>';
    }

    function 剥角色前缀(text, 发言者) {
      if (typeof text !== 'string') return text;
      const 名 = typeof 发言者 === 'string' ? 发言者.trim() : '';
      if (!名) return text;
      const 名式 = 名.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const 命中 = new RegExp('^\\s*' + 名式 + '\\s*[：:]\\s*').exec(text);
      if (!命中) return text;
      const 余 = text.slice(命中[0].length);
      const 记 = 特殊行.exec(余);
      return 记 && !余.slice(0, 记.index).trim() ? 余 : text;
    }

    function 同步舞台背景(码) {
      if (!状态栏.背景 || !码) return;
      const 条 = 媒体 && 媒体[码];
      if (!条 || 条.类别 !== '背景' || !条.src) return;
      const 路 = 根.制作素材显示?.地址 ? 根.制作素材显示.地址(条.src) : 条.src;
      if (!路) return;
      try {
        const 顶 = document.documentElement;
        if (!顶) return;
        const 现 = 顶.getAttribute('data-scene-bg-code') || '';
        if (现 === 码) return;
        const cssVal = 'url("' + String(路).replace(/\\/g, '/').replace(/"/g, '\\"') + '")';
        顶.setAttribute('data-scene-bg-code', 码);
        顶.style.setProperty('--elc-theme-bg', cssVal);
        顶.style.setProperty('--author-scene-image', cssVal);
      } catch (e) {}
    }

    function 画(text, 快照, 发言者, 换行, 原稿 = text, 情境) {
      const 显示稿 = 恢复宿主旁白(text, 原稿);
      const 解析稿 = 剥角色前缀(显示稿, 发言者);
      const 可切幕 = !情境 || 情境.阶段 === '开场' || 情境.阶段 === '当前';
      if (!特殊行.test(解析稿)) {
        const 自动 = 文内已有背景(显示稿) ? '' : 背景码(情境, '');
        if (可切幕 && 自动) 同步舞台背景(自动);
        return 显示素材(显示稿, 换行) + (自动 ? 显示素材(自动) : '') +
          显示素材.附件(可见正文(原稿, 发言者)) + 状态(发言者, '', 快照, 情境);
      }
      const 块 = 根.引擎.解析块(解析稿);
      const 行们 = 根.引擎.解析台词(块.正文);
      const 说话 = 行们.filter(x => x.种 === 'say' && x.who).at(-1);
      const 界面 = 块.界面 || {};
      const 场景 = 界面.场景 || 行们.filter(x => x.种 === '元' && x.键 === '场景').at(-1)?.文;
      const 文 = 台词正文(行们);
      const 显式背景 = 场景 ? (代号('背景', 场景) || 绑定码('', 场景)) : '';
      const 背景 = 显式背景 || (文内已有背景(文) ? '' : 背景码(情境, ''));
      if (可切幕 && 背景) 同步舞台背景(背景);
      const 追加 = [背景, 代号('CG', 界面.cg || 界面.CG), 代号('视频', 界面.视频)];
      if (状态栏.音频) for (const [键, 类别] of Object.entries(试听轨)) 追加.push(代号(类别, 界面[键]));
      const 尾 = [...new Set(追加.filter(码 => 码 && !文.includes(码)))].map(码 => 显示素材(码)).join('');
      const 附件 = 显示素材.附件(原稿 === text ? 文 : 可见正文(原稿, 发言者));
      return 显示素材(文, 换行) + 尾 + 附件 + 状态(说话?.who || 发言者, 说话?.mood || '', 快照, 情境);
    }

    function 可见正文(text, 发言者) {
      const 稿 = 剥角色前缀(text, 发言者);
      if (!特殊行.test(稿)) return text;
      return 台词正文(根.引擎.解析台词(根.引擎.解析块(稿).正文));
    }

    function 台词正文(行们) {
      return 行们.filter(x => x.种 !== '元' && x.种 !== '选项')
        .map(x => x.种 === 'say' && x.who ? x.who + '：' + x.文 : x.文).join('\n');
    }

    function 选项(text) {
      return 根.引擎.解析回复候选(text);
    }
    return {画, 变量行, 选项, 设宿主快照, 上下文, 背景码, 同步舞台背景};
  }

  根.制作普通回复 = Object.freeze({创建});
})(window);
