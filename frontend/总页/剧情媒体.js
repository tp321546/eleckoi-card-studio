(function (根) {
  'use strict';

  const 标记 = /<(img|audio|video)\s+data-code=(["'])(#[BLPAVC]\d+)\2[^<>]*>(?:<\/\1>)?/;
  const 场景停码 = /[#＃]\s*[XxＸｘ]\s*[0０]\s*[AaBbＡａＢｂ](?![A-Za-z0-9Ａ-Ｚａ-ｚ０-９])/g;

  function 安(s) {
    return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  }

  function 地址(s) {
    if (/^assets\/studio-media\/[blpavc]\d+\.[a-z0-9]+$/i.test(s)) return s;
    if (/^assets\/studio-media\/term-[a-f0-9]{24}\.[a-z0-9]+$/.test(s)) return s;
    /* 事件视频的角色库原片：导出时单份写进前端 assets/op/<id>.<mp4|webm>（相对路径，不含本机路径）。 */
    if (/^assets\/op\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:mp4|webm)$/i.test(s)) return s;
    try {
      const url = new URL(s);
      if (['http:', 'https:'].includes(url.protocol)) return url.href;
    } catch {}
    return '';
  }

  function 创建(条目, 隐藏 = new Set(), 附件规则 = [], 普通消息 = false) {
    const 标签 = {image:'img', audio:'audio', video:'video'};
    const 表 = new Map();
    const 规则 = [];
    for (const [码, 条] of Object.entries(条目)) {
      if (!/^(?:#[BLPAVC]\d+|term-[a-f0-9]{24})$/.test(码)) continue;
      if (typeof 条.码式 === 'string' && 条.码式) 规则.push(条.码式);
      if (隐藏.has(码)) { 表.set(码, ''); continue; }
      const 元素 = 标签[条.类型], src = 地址(条.src);
      if (!src || !Object.hasOwn(标签, 条.类型)) continue;
      const 名 = 安(条.名称);
      const 共用 = ' class="story-media" data-story-media="' + 安(码) + '" src="' + 安(src) + '"';
      if (元素 === 'img') 表.set(码, '<img' + 共用 + ' alt="' + 名 + '" loading="lazy">');
      else 表.set(码, '<' + 元素 + 共用 + ' aria-label="' + 名 + '" controls preload="' + (码.startsWith('term-') ? 'none' : 'metadata') + '"' +
        (元素 === 'audio' && 条.循环 ? ' loop' : '') +
        (元素 === 'video' ? ' playsinline controlslist="nofullscreen noremoteplayback" disablepictureinpicture' : '') + '></' + 元素 + '>');
    }
    const 代号 = new RegExp(标记.source + (规则.length ? '|(' + 规则.join('|') + ')' : ''), 'gi');
    function 显示(text, 换行) {
      if (普通消息) text = String(text).replace(场景停码, '');
      const 段落 = s => 换行 ? 安(s).replace(/\n/g, '<br>') : 安(s);
      let 输出 = '', 起 = 0;
      for (const m of String(text).matchAll(代号)) {
        const 码 = (m[3] || m[4]).normalize('NFKC').replace(/\s+/g,'').toUpperCase();
        const 素材 = 表.get(码);
        if (素材 === undefined) continue;
        输出 += 段落(text.slice(起, m.index)) + 素材;
        起 = m.index + m[0].length;
      }
      return 输出 + 段落(text.slice(起));
    }
    const 词条 = 附件规则.map(条 => ({...条, 字面: new RegExp(条.名们.map(名 =>
      名.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')}));
    显示.附件编号 = function (text, 已见 = new Set()) {
      const 命中 = [];
      for (const 条 of 词条) for (const m of String(text).matchAll(条.字面)) {
        命中.push({位置: m.index, 码: 已见.has(条.键) ? 条.每次 : [...条.每次, ...条.一次]});
        已见.add(条.键);
        if (!条.每次.length) break;
      }
      return 命中.sort((a, b) => a.位置 - b.位置).flatMap(x => x.码);
    };
    显示.附件内容 = 编号 => Array.isArray(编号)
      ? 编号.map(码 => /^term-[a-f0-9]{24}$/.test(码) ? 表.get(码) || '' : '').join('') : '';
    显示.附件 = text => 显示.附件内容(显示.附件编号(text));
    return 显示;
  }

  根.制作素材显示 = Object.freeze({创建, 地址});
})(window);
