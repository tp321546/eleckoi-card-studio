/* ============================================================
   跑团判据.js · 「这张卡到底有没有启用跑团板块」及互斥守卫的唯一真源
   ------------------------------------------------------------
   判据是「真启用且真有内容」，绝不因为空壳对象就误判普通卡。
   与 战斗模组判据.js 严格互斥：同一张卡禁止同时启用战斗模组与跑团板块。
   零依赖（IIFE + window.跑团判据 + module.exports），浏览器与 Node 共用。
   ============================================================ */
(function (根) {
  'use strict';

  function 是对象(x) {
    return !!x && typeof x === 'object' && !Array.isArray(x);
  }
  function 有项(x) {
    return Array.isArray(x) && x.length > 0;
  }
  function 有字(x) {
    return String(x == null ? '' : x).trim() !== '';
  }

  function 取跑团模组(卡) {
    try {
      var c = 卡 || {};
      var m = c.跑团模组 || (c.CARDINFO && c.CARDINFO.跑团模组) || null;
      return 是对象(m) ? m : null;
    } catch (e) {
      return null;
    }
  }

  function 有跑团模组(卡) {
    var m = 取跑团模组(卡);
    if (!m || m.启用 !== true) return false;
    if (有字(m.框架)) return true;
    if (是对象(m.规则) && 有字(m.规则.dice_mode || m.规则.comparator)) return true;
    if (有项(m.场景) || 有项(m.技能) || 有项(m.线索) || 有项(m.威胁)) return true;
    if (有项(m.属性) || 有项(m.资源) || 有项(m.道具) || 有项(m.标签) || 有项(m.时钟) || 有项(m.牌堆)) return true;
    return false;
  }

  function 校验互斥(卡) {
    if (!有跑团模组(卡)) return { ok: true, 错: '' };
    var 战 = 根 && 根.战斗模组判据;
    if (战 && typeof 战.有战斗模组 === 'function' && 战.有战斗模组(卡)) {
      return {
        ok: false,
        错: '同一张卡不能同时启用「战斗模组」与「跑团板块」，请先关闭其中一项。'
      };
    }
    return { ok: true, 错: '' };
  }

  var API = {
    取跑团模组: 取跑团模组,
    有跑团模组: 有跑团模组,
    校验互斥: 校验互斥
  };

  try { if (根) 根.跑团判据 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
