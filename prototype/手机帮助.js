/* 手机端把现有的「?」说明改成可点按的底部说明卡；桌面仍走悬停。 */
var 手机帮助 = (function () {
  'use strict';

  var 面板 = null;
  var 文字 = null;
  var 关闭键 = null;
  var 已启动 = false;

  function 适用() {
    try {
      return window.matchMedia('(max-width: 720px), (pointer: coarse)').matches;
    } catch (_) {
      return false;
    }
  }

  function 建面板() {
    if (面板) return 面板;
    面板 = document.createElement('section');
    面板.className = 'author-q-sheet';
    面板.hidden = true;
    面板.setAttribute('role', 'dialog');
    面板.setAttribute('aria-label', '说明');
    面板.setAttribute('aria-modal', 'false');
    文字 = document.createElement('p');
    文字.className = 'author-q-sheet-text';
    关闭键 = document.createElement('button');
    关闭键.type = 'button';
    关闭键.className = 'author-q-sheet-close';
    关闭键.textContent = '知道了';
    关闭键.addEventListener('click', function (ev) {
      ev.preventDefault();
      隐藏();
      关闭键.focus();
    }, false);
    面板.appendChild(文字);
    面板.appendChild(关闭键);
    document.body.appendChild(面板);
    return 面板;
  }

  function 显示(内容) {
    建面板();
    文字.textContent = String(内容 || '').trim();
    if (!文字.textContent) return;
    面板.hidden = false;
    try { 关闭键.focus({preventScroll: true}); } catch (_) { try { 关闭键.focus(); } catch (_2) {} }
  }

  function 隐藏() {
    if (面板) 面板.hidden = true;
  }

  function 点到问号(ev) {
    if (!适用()) return;
    var 目标 = ev.target && ev.target.closest ? ev.target.closest('.q[title]') : null;
    if (!目标) return;
    var 说明 = 目标.getAttribute('title');
    if (!说明 || !说明.trim()) return;
    ev.preventDefault();
    ev.stopPropagation();
    显示(说明);
  }

  function 点别处(ev) {
    if (!面板 || 面板.hidden) return;
    if (面板.contains(ev.target)) return;
    var 问号 = ev.target && ev.target.closest ? ev.target.closest('.q[title]') : null;
    if (问号) return;
    隐藏();
  }

  function 按键(ev) {
    if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
    if (!面板 || 面板.hidden) return;
    ev.preventDefault();
    隐藏();
  }

  function 启动() {
    if (已启动) return;
    已启动 = true;
    document.addEventListener('click', 点到问号, true);
    document.addEventListener('pointerdown', 点别处, true);
    document.addEventListener('keydown', 按键, false);
  }

  启动();

  return Object.freeze({
    显示: 显示,
    隐藏: 隐藏
  });
}());
