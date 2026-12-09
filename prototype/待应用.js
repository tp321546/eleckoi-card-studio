/* ============================================================
   待应用.js · 「改了没应用」的统一定记处（2026-10-17）
   ------------------------------------------------------------
   用户原话：「美化里面，你添加正则了，还要自己点一下更新到卡里，
             许多人不清楚，所以如果没点，但是改变了正则，
             需要在制卡者离开这个页面时给出提示。」

   工作室里的页面其实分两类：

   **① 自动保存** —— 改一个字就落盘，切走不会丢，**不该弹任何东西**：
     制卡（条目）/ 设定库   mutate() / mutateText() → STORE.save / STORE.touch
     变量                  vSaveVars() → STORE.saveVars
     开场白                改完就存 → STORE.saveOpenings
     动态条目（EJS 页）     正文框改完自动存（页面上就写着「改完自动存」）
     思维导图 / 素材       存导图(400ms 合并) / mutate + STORE.saveCard
     制作记录              只读页，根本没有可改的东西
     外观                  偏好存 localStorage / /api/prefs，不进卡

   **② 手动应用** —— 改动只在内存或只在输入框里，不点那颗按钮就白改：
     美化（应用页）  改参数 / 换模板 / 手写代码 → 要点「✦ 更新到卡里」
     正则           详细模式「查找 / 替换」两个大框 → 要点「保存全部」
                    （简单模式的替换框 → 要点那一行的「按这段改」）
     一键制卡       AI 出的草稿 → 要点「写下来」

   第 ② 类，在自己的「改动处」调一次就行：

     待应用.记('apps', '「美化」的改动还没写进卡里（要点「更新到卡里」）', 去应用)

   应用成功之后再调一次 待应用.清('apps')。
   **一套机制，别每页各写一套。**

   app.js 里所有「切页」的地方都走 切页()，它调 待应用.拦()：
     没有待应用  → 同步放行（不弹、不延迟，老行为一字不差）
     有待应用    → 拦住，弹自绘三选一：
                     [去应用] 留在这一页、现在就写进卡里（写完提示消失）
                     [先留着，继续走] 不拦你，改动还在
                     [丢弃改动] 这份改动不要了，切走
   Esc / 点遮罩 = 先留着（改不动你，页也不切）—— 最安全的那个。

   **为什么必须自绘**：Electron 里 `window.prompt` 直接抛
   「prompt() is not supported.」，confirm 又只有两个按钮、
   说不清「去应用 / 先留着 / 丢弃」三件事（见 LESSONS E-052）。
   样式沿用项目已有的 .dlg-* 那一套（弹输入 / 弹文本用的就是它），
   **不新增 CSS**。

   另外挂一层 window.beforeunload：关标签页 / 关应用时兜一下。
   ============================================================ */
(function (全) {
  'use strict';

  /* 页名 → 界面上那个标签怎么写。只为把话说得让人认得出是哪一页。 */
  var 页名表 = {
    guide: '新手教程', make: '一键制卡', author: '制卡', story: '思维导图',
    apps: '美化', preview: '卡片展示', openings: '开场白', eleckoi: '设定库',
    vars: '变量', code: '动态条目', regex: '正则', timeline: '时间线',
    notes: '制作记录', appearance: '外观', media: '素材', trpg: '跑团板块'
  };

  var 表 = {};          /* 页名 → { 页, 话, 应用, 时间 }（同一页重复记 = 覆盖） */
  var 当前窗 = null;    /* 正在问的那张自绘对话框（防叠第二个） */
  var 挂过关页 = false;
  var 关页拦过 = 0;     /* 测试用：beforeunload 真拦了几次 */

  function 键(页) { return String(页 == null ? '' : 页) }
  function 一条(页) { return 表[键(页)] || null }
  function 转义(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function 说(文本) { if (typeof 说一句 === 'function') 说一句(文本) }

  /* ============================================================
     自绘三选一
     ------------------------------------------------------------
     按钮上的 data-wq 就是返回值：apply / keep / drop。
     监听直接挂在按钮上（不走 document 委托）—— 这样测试桩里
     点它也真的能收到，真机上也一样。
     ============================================================ */
  function 弹三选一(选) {
    return new Promise(function (完) {
      var 遮 = document.createElement('div');
      遮.className = 'dlg-mask';
      遮.innerHTML =
        '<div class="dlg-box">' +
          '<div class="dlg-h">' + 转义(选.标题) + '</div>' +
          '<div class="dlg-b"><div class="dlg-note">' + 转义(选.说明) + '</div></div>' +
          '<div class="dlg-f">' +
            '<button class="run-btn" data-wq="apply">去应用</button>' +
            '<button class="run-btn ghost" data-wq="keep">先留着，继续走</button>' +
            '<button class="run-btn ghost" data-wq="drop">丢弃改动</button>' +
          '</div>' +
        '</div>';
      try { if (document.body) document.body.appendChild(遮) } catch (e) {}
      当前窗 = 遮;
      var 收 = function (值) {
        if (当前窗 === 遮) 当前窗 = null;
        try { if (遮.parentNode && 遮.parentNode.removeChild) 遮.parentNode.removeChild(遮) } catch (e) {}
        try { if (遮.remove) 遮.remove() } catch (e) {}
        完(值);
      };
      var 按 = 遮.querySelectorAll('[data-wq]');
      var 名字 = { apply: '去应用', keep: '继续', drop: '丢弃' };
      for (var i = 0; i < 按.length; i++) {
        (function (b) {
          b.addEventListener('click', function () { 收(名字[b.getAttribute('data-wq')] || '留') });
        })(按[i]);
      }
      /* Esc / 点遮罩 = 先留着（但先不切页）。焦点给第一个按钮，
         真浏览器里 keydown 才会从焦点元素冒到这张遮罩上。 */
      遮.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); 收('留') }
      });
      遮.addEventListener('mousedown', function (ev) { if (ev.target === 遮) 收('留') });
      if (按[0] && 按[0].focus) { try { 按[0].focus() } catch (e) {} }
    });
  }

  /* ============================================================
     跑「应用」那个回调
     ------------------------------------------------------------
     回调返回 false（或者 Promise 给了 false）= 没应用成 →
     **别清登记**，改动还留着，作者还能再点一次。
     其它情况（含 undefined / Promise<undefined>）= 成了 → 清掉。
     ============================================================ */
  function 跑应用(条) {
    var 出;
    try { 出 = 条.应用 ? 条.应用() : null }
    catch (e) { 说('没能写进卡里：' + ((e && e.message) || e)); return }
    var 收 = function (果) {
      if (果 === false) { 说('没能写进卡里 —— 改动还留着，你还能再试一次'); return }
      if (一条(条.页) === 条) { delete 表[条.页]; }
      说('已经写进卡里了');
    };
    if (出 && typeof 出.then === 'function') {
      出.then(收, function (e) { 说('没能写进卡里：' + ((e && e.message) || e)) });
    } else 收(出);
  }

  var 待应用 = {
    /* 登记（同一页重复记 = 覆盖）。返回存下来的那一条。 */
    记: function (页, 话, 应用, 放弃) {
      var k = 键(页);
      if (!k) return null;
      var 条 = {
        页: k,
        话: String(话 == null ? '' : 话),
        应用: (typeof 应用 === 'function') ? 应用 : null,
        /* T25 2.1：选「丢弃改动」时除了清登记，还要让登记方把草稿真的丢掉。
           没有这个回调时保持老行为（只清登记），不影响美化 / 正则 / 一键制卡。 */
        放弃: (typeof 放弃 === 'function') ? 放弃 : null,
        时间: Date.now()
      };
      表[k] = 条;
      return 条;
    },
    /* 已经应用了 / 决定丢弃了 */
    清: function (页) { delete 表[键(页)] },
    有: function (页) { return !!一条(页) },
    取: function (页) {
      var 条 = 一条(页);
      return 条 ? { 页: 条.页, 话: 条.话, 应用: 条.应用, 时间: 条.时间 } : null;
    },
    /* 副本 —— 外面改它不会影响登记表 */
    全部: function () {
      var 出 = [];
      Object.keys(表).forEach(function (k) {
        var 条 = 表[k];
        if (条) 出.push({ 页: 条.页, 话: 条.话, 应用: 条.应用, 时间: 条.时间 });
      });
      return 出;
    },
    数量: function () { return 待应用.全部().length },
    清空: function () { 表 = {} },
    页名: function (页) { return 页名表[键(页)] || 键(页) },
    当前窗: function () { return 当前窗 },
    关页拦过: function () { return 关页拦过 },

    /* ============================================================
       T25 2.1：把同一张自绘三选一借给页内操作（换子类 / 换大类 /
       手写正文 / 删条目前的冲突提示）。返回值和 拦() 里那套一致：
       去应用 / 继续 / 丢弃 / 留（Esc / 点遮罩 = 留）。
       没有别的原因，只为「一套机制，别每页各写一套」。
       ============================================================ */
    问: function (标题, 说明) {
      if (当前窗) return Promise.resolve('留');
      return 弹三选一({
        标题: 标题 || '还有改动没应用',
        说明: 说明 || '点「去应用」＝现在就写进卡里；点「先留着，继续走」＝不拦你；点「丢弃改动」＝这份改动不要了。'
      });
    },

    /* ============================================================
       拦一下：离开 页 之前，还有没有没应用的东西
       ------------------------------------------------------------
       返回 true  = 现在就可以走（没有待应用）—— **同步**返回，
                    所以老代码和测试里的「点一下就该换页」不受影响；
       返回 false = 先别走：正弹着三选一。用户选「先留着，继续走」
                    时会调用你传进来的 继续()（那时候才真的换页）。
       ============================================================ */
    拦: function (页, 继续) {
      var 条 = 一条(页);
      if (!条) return true;
       /* 一键制卡（页='make'）不再拦：草稿已服务端持久化，切页丢不了（用户 2026-10-18） */
       if (String(条.页) === 'make') return true;
      if (当前窗) return false;   /* 已经在问 → 别叠第二个 */
      var 走 = (typeof 继续 === 'function') ? 继续 : function () {};
      var 全部 = 待应用.全部();
      var 题 = 条.话 || ('「' + 待应用.页名(条.页) + '」还有改动没写进卡里');
      var 说  = '点「去应用」＝ 留在这一页、现在就写进卡里；点「先留着，继续走」＝ 不拦你，改动还在；点「丢弃改动」＝ 这份改动不要了。';
      if (全部.length > 1) {
        说 = '还有 ' + 全部.length + ' 处没写进卡里：' + '\n' +
          全部.map(function (x) { return '· ' + (x.话 || 待应用.页名(x.页)) }).join('\n') + '\n' + 说;
      }
      弹三选一({ 标题: 题, 说明: 说 }).then(function (选) {
        if (选 === '去应用') { 跑应用(条); return }   /* 留在原页 */
        if (选 === '丢弃') {
          /* 有 放弃 回调就先让它把草稿 / 内存态真的丢掉，再清登记、再走 */
          try { if (typeof 条.放弃 === 'function') 条.放弃(); } catch (e) {}
          待应用.清(条.页); 走(); return;
        }
        if (选 === '继续') { 走(); return }
        /* '留'（Esc / 点遮罩）：什么都不做 —— 改动还在，页也没切 */
      });
      return false;
    },

    /* ============================================================
       关页 / 关应用时兜一层
       ------------------------------------------------------------
       beforeunload 只在「有待应用」时拦；拦过的次数记着，
       测试能直接问（真机上浏览器自己会弹它那句「确定要离开吗」）。
       ============================================================ */
    挂关页守卫: function () {
      if (挂过关页) return false;
      if (!全 || typeof 全.addEventListener !== 'function') return false;
      挂过关页 = true;
      try {
         全.addEventListener('beforeunload', function (ev) {
           /* **一键制卡不再拦关页。**（用户 2026-10-18：点右上角 X 没反应）
              草稿已由服务端持久化，拦关页只会让应用关不掉；make 以外的整页改动仍保留提醒。 */
           var 全们 = 待应用.全部();
           if (!全们.length) return;
           var 要紧 = 全们.filter(function (x) { return String(x.页) !== 'make' });
           if (!要紧.length) return;
           关页拦过++;
           if (ev && ev.preventDefault) ev.preventDefault();
           if (ev) ev.returnValue = '还有改动没写进卡里 —— 离开就没了。要留住就先回那一页点一下应用。';
           return ev && ev.returnValue;
         });
      } catch (e) { return false }
      return true;
    }
  };

  全.待应用 = 待应用;
  待应用.挂关页守卫();

  /* CommonJS 也放一份 —— 万一有人拿 node 直接跑这个文件做检查 */
  if (typeof module !== 'undefined' && module.exports) module.exports = 待应用;
})(typeof window !== 'undefined' ? window : this);
