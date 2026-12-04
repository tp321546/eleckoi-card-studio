/* ============================================================
   造世界 · 事件层（Q89 · 2026-10-30）
   ------------------------------------------------------------
   从 `造世界页.js` 搬出来的**事件写回**：一个 click 委托 + 一个 change 委托，
   以及那些「只经上下文读写、不碰 DOM」的动作分支。

   搬出去的理由和前两步一样：`造世界页.js` 一个文件只能一个人改，
   所有要动这一页的条目都在排队等文件锁。数据层（Q87）与段渲染（Q88）
   搬走之后，最大的两块就是 `绑事件()`（约 560 行）与 `动作()`（883 行）。

   **依赖只有一个上下文对象**（主文件装配、这里只用不造）：
     · 读() / 写(义) / 重画() / 提示(话,类)  —— 页面闭包
     · 动作(动, 钮)                          —— **页面自己的门面**（`造世界页.动作`）：
                                               click 一律交给它，页面剩下那半张动作表
                                               才不会因为搬走而变成死按钮
     · 选值(钮, 选择器)                     —— 「按钮同一行里那个下拉」，
                                               主文件用 parentNode.querySelector 实现
     · 克制模板()                            —— 页面上那个预设下拉的暂存值（一个字符串）
     · 变更(t)                              —— change 里**还留在页面**的那些分支
   除此之外只依赖 `造世界数据` 的出口（`数模()`）、`模('xxx')` 和
   `根.CARDINFO / 根.CARD / 根.confirm / 根.STORE / 根.存模板`（都是读卡状态）。

   **这一份不许碰 DOM**：没有 document / querySelector / innerHTML，
   也没有 addEventListener 之外的浏览器 API。一出现就说明「它其实不是事件，
   是渲染或打补丁」—— 那种留在页面里（`编译并保存` 要 `钮.closest(...).querySelector`
   读那格 JSON，`跑成长` 要 document.querySelector 找验算盒子，都留原地）。

   ---- 搬了什么 / 留了什么（判据钉住的也算「不能搬」）----
   搬走（动作分支 29 个）：用模板 / 加删功法属性 / 加删品阶 / 装备库四件 /
     天赋库五件（绑天赋进卡 留页面）/ 属性条件加删 / 用默认 / 加删属性 /
     加删派生源 / 资质条三件 / 加删状态 / 存世界 / 切世界 / 存进卡
   搬走（change 分支 15 个）：pr 优先级 / ac 属性条件 / lib 天赋库一格 /
     st 状态一格 / at 属性改名 / dv 派生三格 / ln 演出台词 / fxr 效果数值范围 /
     zz 资质条 / cx-cy 克制矩阵一格 / ctmode 填法 / mod 扩展模块 / sx 功法属性 /
     cz 怎么变强 / fd 分段
   留下（写明原因）：
     · 演法四件 —— 读写页面里那份 `演态`（搬走就是两处演法状态）
     · 效果库表单（fx条件加删 / fx存删导入清空 / fx-type / fx-c / fx-p / fx-名）
       —— 读写页面里那份暂存 `fx新`，和渲染用同一个对象
     · 切模块 / 加删天赋 —— 要用页面里的 `模块开着()` / `天赋大类们()`
       （两个都还被 `渲染()` 用着，搬走就是两份口径）
     · 装状态 —— 读页面里的 `状态源选` 暂存，且要 document.querySelector 兜底
     · 生成 / 重新生成 —— 读页面里的 `向导` 答案
     · 绑天赋进卡 —— 本身干净，但 `_devcheck/造世界页.mjs` 拿**源码**验
       `L.绑进卡(id, 代)` / `根.存模板(条, 新)`，判据不许改 → 留原地
     · 加元素 / 删元素 —— 干净，但 `_devcheck/系带效果.mjs` 拿源码验
       `delete 义7.系效果[删7]`；同理 `术语.mjs` 验 `el`（元素改名）与 `tm`（术语）
       两条 change 分支的源码 → 留原地
     · 新建删功法条 / `tcl` 一格 —— `_devcheck/功法库.mjs` 拿源码验
     · 加删分段 —— `_devcheck/境界分段.mjs` 拿源码验 `'加分段'` / `'删分段'`
     · `gl` 装备库一格 —— `_devcheck/造世界页.mjs` 拿源码验 `glk = t.getAttribute(...)`
     · 世界库下拉（world-sel）—— 同一条门禁验 `动作('切世界'` 紧跟其后
     · 效果全用 / fxw / xfx —— `效果融世界` / `系带效果` 拿源码验
     · 导出 / 导入 —— navigator.clipboard / 根.prompt
     · 编译并保存 / 跑成长 —— 直接取 DOM

   ---- 两段「认了才做」的写法为什么长这样 ----
   `动作()` 和 `接变更()` 都不是「做完了返回 true」，而是**先判这句要不要接**
   （`认动作(动)` / `认变更(t)`），接了才把原体逐字跑一遍。
   这样搬过来的分支体里那些 `return;` / `return 提示(...)` 一个字都不用改 ——
   改 `return` 的返回值最容易在「提前 return 的那条路」上漏一个 `true`，
   而那种漏法是静默的：按钮点下去只走一半。

   取用：`window.造世界事件.绑(容器, 上下文)` / `.动作(动, 钮, 上下文)`。
   `造世界页` 的对外 API 名字一个都没变（`动作` 仍是它导出的那个）。
   ============================================================ */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window : (typeof global !== 'undefined' ? global : this);

  function 模(名) { return 根[名] || null }
  /** 数据层的取用口（和主文件同名同义）：优先级判定 / 克制格 / 属性条件都从它来 */
  function 数模() { return 根.造世界数据 || null }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 是对象(x) { return !!x && typeof x === 'object' && !是数组(x) }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)) } catch (e) { return x } }
  /* 属性名列表：主文件里还有一处在用（术语段下面那句），所以两边各留一份 ——
     和数据层顶部那几个小工具同一条理由：改主文件那几百处调用，风险远大于重复这三行。 */
  function 属性名们(义) {
    return (是数组(义 && 义.属性们) ? 义.属性们 : [])
      .map(function (x) { return 文(x && x.名) }).filter(Boolean);
  }
  /** 拿到定义里的那一条（缺的补进 `义.派生们`），返回**那个对象本身** */
  function 派生拿(义, 键) {
    if (!是数组(义.派生们)) 义.派生们 = [];
    var 命 = null;
    义.派生们.forEach(function (x) { if (x && 文(x.键) === 键) 命 = x });
    if (!命) { 命 = { 键: 键, 名: 键, 从: [] }; 义.派生们.push(命) }
    if (!是数组(命.从)) 命.从 = [];
    if (!文(命.名)) 命.名 = 键;
    return 命;
  }
  /** 模板 id → 世界定义（反编译现成的包）。取不到返回 null，不抛。 */
  function 取模板(id) {
    var D = 模('宝可梦数据'), Z = 模('自由包');
    if (!D || typeof D.包按名 !== 'function' || !Z || typeof Z.反编译 !== 'function') return null;
    var 包 = null;
    try { 包 = D.包按名(id) } catch (e) { 包 = null }
    if (!包) return null;
    try { return Z.反编译(包) } catch (e) { return null }
  }

  /* ============================================================
     一、change：这里接哪些格子
     ------------------------------------------------------------
     `认变更()` 列的必须是「下面真的有分支」的那几格 —— 多列一个，
     那一格就变成点了没反应（原体的 if 对不上，静默走完）；
     少列一个，它就落到页面的 `变更余下()` 里，那边的 if 也不认，
     同样是静默。两边是**同一份属性名的两个半张表**，改一边必须改另一边。
     ============================================================ */
  function 认变更(t) {
    if (!t || !t.getAttribute) return false;
    if (t.getAttribute('data-wd-pr')) return true;
    if (t.getAttribute('data-wd-ac')) return true;
    if (t.getAttribute('data-wd-lib')) return true;
    if (t.getAttribute('data-wd-st')) return true;
    if (t.getAttribute('data-wd-at')) return true;
    if (t.getAttribute('data-wd-dv')) return true;
    if (t.getAttribute('data-wd-ln')) return true;
    if (t.getAttribute('data-wd-fxr')) return true;
    if (t.getAttribute('data-wd-zz')) return true;
    var cx = t.getAttribute('data-wd-cx');
    if (cx != null && cx !== '') return true;
    if (t.getAttribute('data-wd-ctmode')) return true;
    if (t.getAttribute('data-wd-mod')) return true;
    if (t.getAttribute('data-wd-sx')) return true;
    if (t.getAttribute('data-wd-cz')) return true;
    if (t.getAttribute('data-wd-fd')) return true;
    /* Q72：AI 造装备的勾选框与「几件 / 要求」两格。
       勾选框走 change 比 click 可靠（键盘 / 程序改 checked 都算），文本框也是 change。 */
    if (认装备AI(t)) return true;
    /* Q73：AI 改造台的三格（类下拉 / 改哪一条 / 要改什么）。同样是 change 可靠：
       文本框是**失焦才发** —— 点「问」之前那一下失焦已经把它送进来了。 */
    if (认改造台(t)) return true;
    return false;
  }

  /* ============================================================
     **Q72：AI 造装备那一块**（2026-10-31）
     ------------------------------------------------------------
     这一层**只转发**：状态、提示词、候选规整、写库全在 `造世界装备AI.js`，
     页面里连一个实现都没有（页面只留两个状态转发函数给段层读）。
     按 `data-gearai` / `data-gearai-pick` 认元素，**不按 class 认**
     （面板的样式类名随时会改，属性才是契约）。
     ============================================================ */
  function 认装备AI(t) {
    if (!t || !t.getAttribute) return false;
    if (t.getAttribute('data-gearai-pick')) return true;
    var g = t.getAttribute('data-gearai');
    return g === '几件' || g === '要求';
  }

  function 找装备AI(容器, t) {
    while (t && t !== 容器 && !(t.getAttribute &&
      (t.getAttribute('data-gearai') || t.getAttribute('data-gearai-pick')))) t = t.parentNode;
    return (t && t !== 容器) ? t : null;
  }

  /** 交给模块；模块没载上要**说出来**（静默 return 就是「点了没反应」） */
  function 交给装备AI(上下文, 容器, 钮, 值) {
    var G = 模('造世界装备AI');
    if (!G || typeof G.处理 !== 'function') {
      提示(上下文, '「造世界装备AI」模块没载上（index.html 缺 造世界-装备AI.js 那行）—— 造不了', 'bad');
      return;
    }
    try { G.处理(容器, 钮, 值, 上下文) } catch (e) {
      提示(上下文, '出错：' + ((e && e.message) || e), 'bad');
    }
  }

  /* ============================================================
     **Q73：AI 改造台那一块**（2026-10-31）
     ------------------------------------------------------------
     和 Q72 同一个规矩：这一层**只转发**。状态、提示词、补丁校验、人话 diff
     全在 `造世界-改造台.js` / `改造台.js`，页面里一个实现都没有。
     按 `data-gt` 认元素，**不按 class 认**（面板的样式类名随时会改，
     属性才是契约）。面板里那颗「问」和「确认」没有 `data-wd-do`，
     所以 click 必须先看它 —— 否则会一路往上找到容器，什么都不发生。
     ============================================================ */
  function 认改造台(t) {
    if (!t || !t.getAttribute) return false;
    var g = t.getAttribute('data-gt');
    return g === '选类' || g === '条目' || g === '需求';
  }

  function 找改造台(容器, t) {
    while (t && t !== 容器 && !(t.getAttribute && t.getAttribute('data-gt'))) t = t.parentNode;
    return (t && t !== 容器) ? t : null;
  }

  /** 交给模块；模块没载上要**说出来**（静默 return 就是「点了没反应」） */
  function 交给改造台(上下文, 容器, 钮, 值) {
    var G = 模('造世界改造台');
    if (!G || typeof G.处理 !== 'function') {
      提示(上下文, '「造世界改造台」模块没载上（index.html 缺 造世界-改造台.js 那行）—— 改造不了', 'bad');
      return;
    }
    try { G.处理(容器, 钮, 值, 上下文) } catch (e) {
      提示(上下文, '出错：' + ((e && e.message) || e), 'bad');
    }
  }

  /**
   * 接了才跑。**下面这一整段是从 `造世界页.绑事件().onChange` 里逐字搬过来的**，
   * 只有三处不一样：`读()` / `写()` / `重画()` / `提示()` 变成上面的局部别名
   * （指向上下文），以及 `var 义C` 这类 `var` 名保持不变。
   */
  function 做变更(上下文, t) {
    var 读 = 上下文.读, 写 = 上下文.写, 重画 = 上下文.重画, 提示 = 上下文.提示;

    /* 属性判定（Q61 · 2026-10-30）：优先级 / 条件行（左 / 条 / 符 / 值 / 低 / 高 / 连）。
       **每一格都重画** —— 同一张卡上的「现在：…」和下面那几行红黄都跟着变；
       不重画的话，作者改完回头看还是「还没写条件」，会以为没改上。 */
    if (t.getAttribute('data-wd-pr')) {
      var 义P0 = 读();
      if (!义P0) return;
      var 名P0 = 文(t.getAttribute('data-n'));
      if (!名P0) return;
      var nP0 = Number(t.value);
      if (!(nP0 >= 1 && nP0 <= 9) || nP0 !== Math.round(nP0)) {
        重画();
        return 提示('优先级只认 1~9 的整数（数大的优先）', 'bad');
      }
      var dP0 = 数模().判定存(义P0);
      dP0.优先级[名P0] = nP0;
      写(义P0);
      重画();
      return;
    }
    if (t.getAttribute('data-wd-ac')) {
      var 义Q0 = 读();
      if (!义Q0) return;
      var 名Q0 = 文(t.getAttribute('data-n'));
      if (!名Q0) return;
      var 错Q0 = 数模().改属性条件(义Q0, 名Q0, t.getAttribute('data-wd-ac'), 数(t.getAttribute('data-i'), -1), t.value);
      写(义Q0);
      重画();
      if (错Q0) 提示(错Q0, 'bad');
      return;
    }
    /* 天赋库的八格（2026-10-28 · B2-5）：改一格就整条存回去。
       **存不进去要当场回滚**（提示 + 重画）——
       否则界面上显示「攻击转化」，库里还是「防御转化」，
       下一次绑进卡写出来的效果和作者看到的不是一回事。 */
    var libk = t.getAttribute('data-wd-lib');
    if (libk) {
      var Lc = 模('天赋库');
      var idc = 文(t.getAttribute('data-id'));
      if (!Lc || !idc) return;
      var 旧c = Lc.取(idc);
      if (!旧c) return 提示('库里找不到这一条（可能刚被删了）', 'bad');
      /* 数值必须是数：传字符串进去，绑进卡算出来的加成会变 NaN */
      旧c[libk] = (libk === '数值') ? 数(t.value, 0) : String(t.value == null ? '' : t.value).trim();
      var 果c = Lc.存条(旧c);
      if (!果c || !果c.好) {
        提示((果c && 果c.话) || '这一格没存进去', 'bad');
        return 重画();
      }
      return;   /* 存进去了就**不重画**：作者可能还在别的格里打字，重画会丢焦点 */
    }
    /* 改状态（B52-8）：和招式同一套「失焦才写」的规矩 */
    var stk = t.getAttribute('data-wd-st');
    if (stk) {
      var 义6 = 读();
      if (!义6 || !Array.isArray(义6.状态们)) return;
      var i6 = Number(t.getAttribute('data-i'));
      if (!isFinite(i6) || !义6.状态们[i6]) return;
      var st6 = 义6.状态们[i6];
      if (stk === '名') st6.名 = String(t.value == null ? '' : t.value).trim();
      else if (stk === '类型') st6.类型 = (t.value === '正面' ? '正面' : '负面');
      else if (stk === '每回合') {
        var p6 = 数(t.value, 0);
        st6.每回合 = p6 > 0 ? { 比例: Math.min(0.5, p6 / 100) } : {};
      } else if (stk === '可叠') st6.可叠 = !!t.checked;
      写(义6);
      /* 改名要重画：招式那个「效果」下拉的选项就是这个表 ——
         不重画，作者会看到旧名字，以为没改成。 */
      if (stk === '名') 重画();
      return;
    }

    /* ============================================================
       **属性改名**（Q55）
       ------------------------------------------------------------
       级联只有一处：`术语.改('属性.N')` —— 派生 / 转化 / 资质条 / 职业转化表
       都靠它跟着改（这份级联写在 术语.js 里，页面不再扫第二遍）。

       这里多做三件它不管的事：
         · 空名不受理 —— 空名字会让派生那一格指向「」，也进不了注入；
         · 重名不受理 —— 两条同名属性会让 `校验` 报红，而作者看不出该删哪条；
         · 先把术语表那一格对齐成属性表里的名字 —— 手改过 JSON 的卡会漂，
           漂着的时候 `术语.改` 会拿旧名字去换，结果一条都换不到。
       ============================================================ */
    var atk = t.getAttribute('data-wd-at');
    if (atk) {
      var 义N = 读();
      if (!义N || !是数组(义N.属性们)) return;
      var iN = Number(atk);
      if (!isFinite(iN) || !义N.属性们[iN]) return;
      var 旧N = 文(义N.属性们[iN].名);
      var 新N = String(t.value == null ? '' : t.value).trim();
      if (!新N || 新N === 旧N) return;
      if (属性名们(义N).indexOf(新N) >= 0) {
        return 提示('已经有一个叫「' + 新N + '」的属性了 —— 两条同名的会让校验报红', 'bad');
      }
      var Tn = 模('术语');
      if (!Tn || typeof Tn.改 !== 'function') {
        return 提示('「术语」模块没载上（index.html 缺 术语.js）—— 属性改名要靠它连带改派生和天赋点', 'bad');
      }
      if (!是对象(义N.术语)) 义N.术语 = {};
      义N.术语['属性.' + (iN + 1)] = 旧N;
      var 结N = Tn.改(义N, '属性.' + (iN + 1), 新N);
      写(义N);
      提示('「' + 旧N + '」改成「' + 新N + '」，同步了 ' +
        ((结N && 结N.改了 && 结N.改了.length) || 0) + ' 处（派生 / 天赋点都跟着改了）', 'ok');
      重画();
      return;
    }

    /* 派生的三格（Q55）：显示名 / 来源属性 / 系数。
       **改完重画**：派生行下面的体检结论、「八」顶上那句汇总都跟着变，
       不重画作者看到的还是改之前那份。 */
    var dvk = t.getAttribute('data-wd-dv');
    if (dvk) {
      var 义D2 = 读();
      if (!义D2) return;
      var 键D = 文(t.getAttribute('data-k'));
      var 位D = Number(t.getAttribute('data-s'));
      if (!键D) return;
      var 命D = 派生拿(义D2, 键D);
      if (dvk === '名') {
        var 名D = String(t.value == null ? '' : t.value).trim();
        if (!名D) return;   /* 空名字不写：下拉和注入里会出现一行「（）」 */
        命D.名 = 名D;
      } else if (dvk === '属性') {
        if (!isFinite(位D) || !命D.从[位D]) {
          return 提示('这一行还没有来源 —— 点「＋ 再加一条来源」再挑属性', 'bad');
        }
        var 属D = String(t.value == null ? '' : t.value).trim();
        if (!属D) return;
        命D.从[位D].属性 = 属D;
      } else if (dvk === '系数') {
        if (!isFinite(位D) || !命D.从[位D]) {
          return 提示('这一行还没有来源 —— 点「＋ 再加一条来源」再填系数', 'bad');
        }
        var 系D = Number(t.value);
        if (!isFinite(系D)) return;
        命D.从[位D].系数 = 系D;
      } else return;
      写(义D2);
      重画();
      return;
    }

    /* 演出台词（Q74 · 2026-10-30）：一句给 AI 的话。写 / 清空都走
       `术语.设台词` —— 空串 = 把这句删掉（键都不留），所以「没配过」和
       「配了又清空」在磁盘上是同一份，老世界不会被这次编辑多改两个字节。
       **不校验、不拦保存**：红只在上面那句提示里出现（含数字 / 带 <%），
       作者想先存着继续做卡就走。 */
    var lnk = t.getAttribute('data-wd-ln');
    if (lnk) {
      var 义L = 读();
      if (!义L) return;
      var TL = 模('术语');
      if (!TL || typeof TL.设台词 !== 'function') {
        return 提示('「术语」模块没载上 —— 台词存不进去', 'bad');
      }
      var 句L = String(t.value == null ? '' : t.value).trim();
      var rL = TL.设台词(义L, lnk, 句L);
      if (!rL || rL.好 === false) return 提示((rL && rL.话) || '这句没写进去', 'bad');
      写(义L);
      重画();
      var 红L = (TL.台词校验(义L) || []).filter(function (x) { return x.级别 === '红' });
      if (红L.length) return 提示(红L[0].话, 'bad');
      return 提示(rL.话 || '记下了', 'good');
    }

    /* 效果数值的范围与步长（Q71）：留空 = 不限（键直接删掉，别留 0/0 ——
       0/0 会被 `效果实例库.校验条目` 判成「没配」还好，但界面上会显示成 0~0，
       作者会以为「现在所有效果都被判红了」。 */
    var fxr = t.getAttribute('data-wd-fxr');
    if (fxr) {
      var 义R = 读();
      if (!义R) return;
      var qR = (义R.效果数值 && typeof 义R.效果数值 === 'object') ? 义R.效果数值 : {};
      var 空R = String(t.value == null ? '' : t.value).trim() === '';
      if (空R) delete qR[fxr]; else qR[fxr] = Number(t.value);
      if (Object.keys(qR).length) 义R.效果数值 = qR; else delete 义R.效果数值;
      写(义R);
      return 重画();
    }

    var zzk = t.getAttribute('data-wd-zz');
    if (zzk) {
      var 义Z = 读();
      if (!义Z) return;
      if (zzk === '名') {
        义Z.资质名 = String(t.value == null ? '' : t.value).trim();
        写(义Z);
        return 重画();   /* 抬头变了要重画（板块说明跟着变） */
      }
      if (zzk === '点小' || zzk === '点大') {
        /* 点数范围（Q71）：作者填什么就存什么，**不在这里夹** ——
           夹法是「大 ≤ 小 就退回 0~100」，写在 `资质.点数范围` 一处，
           这一页再写一份就是两套口径（作者会看到界面 50~40、程序按 0~100 算）。 */
        var q0 = (义Z.属性点 && typeof 义Z.属性点 === 'object') ? 义Z.属性点 : {};
        q0[zzk === '点小' ? '小' : '大'] = Number(t.value);
        义Z.属性点 = q0;
        写(义Z);
        return 重画();
      }
      if (zzk === '条') {
        var iZ = Number(t.getAttribute('data-i'));
        var 条Z = Array.isArray(义Z.资质条们) ? 义Z.资质条们.slice() : [];
        if (!isFinite(iZ) || 条Z[iZ] === undefined) return;
        var 新Z = String(t.value == null ? '' : t.value).trim();
        if (!新Z) return;
        条Z[iZ] = 新Z;
        义Z.资质条们 = 条Z;
        写(义Z);
        return;   /* 打字不重画 */
      }
    }

    /* **克制矩阵的一格**（Q58 · 2026-10-29）：行 = 攻，列 = 受。
       值的政策只在 `克制表.设` 里判一次（夹上下限 / 对角线锁）、
       简单填法顺手写反方向、改完重画（反方向那一格也变了，不重画看到的是旧值）。 */
    var cxB = t.getAttribute('data-wd-cx');
    if (cxB != null && cxB !== '') {
      var 义B = 读();
      if (!义B) return;
      var 元B = (是数组(义B.元素们) ? 义B.元素们 : []).map(文);
      var iB = 数(cxB, -1), jB = 数(t.getAttribute('data-wd-cy'), -1);
      if (!isFinite(iB) || !isFinite(jB) || !元B[iB] || !元B[jB]) return;
      var 改B = 数模().格子写(义B, 元B[iB], 元B[jB], t.value);
      if (!改B.好) { 重画(); return 提示(改B.话, 'bad') }
      写(义B);
      重画();
      return 提示(元B[iB] + ' 打 ' + 元B[jB] + ' = ×' + 改B.值, 'ok');
    }

    /* **「自己打自己也能改」那个勾**（2026-10-31 · 作者：「这里自身打自身也要能改啊」）
       ------------------------------------------------------------
       只写一个字段 `义.对角线规则` —— 「能不能写」的政策仍然只在
       `克制表.对角线规则()` 里判，这一层不复制第二份。
       收回「自由」时，把对角线上不是 1 的格子改回 1：否则数据里留着一个
       界面上看不见的倍率（勾没了、格子灰着写着 1，实际算的是 1.5）—— 那是最坑的一种。 */
    if (t.getAttribute('data-wd-ctdiag')) {
      var 义G = 读();
      if (!义G) return;
      义G.对角线规则 = t.checked ? '自由' : '必须为1';
      var 收G = 0;
      if (!t.checked && 是数组(义G.克制们)) {
        义G.克制们.forEach(function (r) {
          if (r && 文(r.攻) === 文(r.受) && 数(r.倍, 1) !== 1) { r.倍 = 1; 收G++; }
        });
      }
      写(义G);
      重画();
      return 提示(t.checked ? '现在自己打自己也能填了（对角线那一列变成输入框）'
        : ('自己打自己固定 ×1' + (收G ? ('（把 ' + 收G + ' 格不是 1 的改回 1 了）') : '')), 'ok');
    }

    /* 填法（简单 / 复杂）：只写一个字段，**不重算任何倍率** ——
       换填法不该把作者已经填好的表改一遍。 */
    if (t.getAttribute('data-wd-ctmode')) {
      var 义M5 = 读();
      if (!义M5) return;
      义M5.克制模式 = (文(t.value) === '复杂') ? '复杂' : '简单';
      写(义M5);
      重画();
      return;
    }

    var modk = t.getAttribute('data-wd-mod');
    if (modk) {
      var 义C = 读();
      if (!义C) return;
      if (!是对象(义C.模块)) 义C.模块 = {};
      义C.模块[modk] = !!t.checked;
      写(义C);
      重画();
      return;
    }

    /* 改功法属性名（2026-10-27）：不重画（会丢焦点）。允许空串 ——
       空着的那一行编译时会被过滤掉，但作者还没输完时不该被强行删行。 */
    if (t.getAttribute('data-wd-sx')) {
      var 义S = 读();
      if (!义S) return;
      var 属S = 是数组(义S.功法属性们) ? 义S.功法属性们.slice() : [];
      var iS = Number(t.getAttribute('data-i'));
      if (!isFinite(iS) || iS < 0 || iS >= 属S.length) return;
      属S[iS] = 文(t.value);
      义S.功法属性们 = 属S;
      写(义S);
      return;
    }

    /* 怎么变强（Q71）：等级下限 / 上限 / 每级点数 / 方式 —— 改完**规范化再存**，
       这样「下限写到上限之上」会被夹回来，夹法只有 `自由包.规范` 一处，
       这一页不再算第二份（两处迟早分叉，然后作者看到界面和真跑的不一样）。 */
    var czk = t.getAttribute('data-wd-cz');
    if (czk) {
      var 义Cz0 = 读();
      if (!义Cz0) return;
      var Zc = 模('自由包');
      义Cz0.成长 = (义Cz0.成长 && typeof 义Cz0.成长 === 'object') ? 义Cz0.成长 : {};
      义Cz0.成长[czk] = (czk === '方式') ? 文(t.value) : 数(t.value, 0);
      写(Zc && Zc.规范 ? Zc.规范(义Cz0) : 义Cz0);
      重画();
      return;
    }
    /* 分段（Q71）：这一段的叫法 / 几层。层数改了顶上那个「段」标跟着变。 */
    var fdk = t.getAttribute('data-wd-fd');
    if (fdk) {
      var 义F = 读();
      if (!义F || !义F.成长 || !是数组(义F.成长.段们)) return;
      var 行F = 义F.成长.段们[Number(t.getAttribute('data-i'))];
      if (!行F) return;
      if (fdk === '层') 行F.层 = Math.max(1, Math.round(数(t.value, 1)));
      else 行F.名 = 文(t.value);
      var Zf = 模('自由包');
      写(Zf && Zf.规范 ? Zf.规范(义F) : 义F);
      重画();
      return;
    }

    /* Q72：AI 造装备的两格（勾选框 / 「几件」「要求」）—— 值原样递过去，
       这一层不判它是什么（判在里面就是第二份口径）。 */
    if (认装备AI(t)) {
      交给装备AI(上下文, 已绑, t, (t.type === 'checkbox') ? !!t.checked : 文(t.value));
      return;
    }
    /* Q73：AI 改造台那三格（类下拉 / 改哪一条 / 要改什么）—— 同一个规矩：值原样递过去。 */
    if (认改造台(t)) {
      交给改造台(上下文, 已绑, t, (t.type === 'checkbox') ? !!t.checked : 文(t.value));
      return;
    }
  }

  /** change 委托的入口：这里认的接走，不认的交回页面（`上下文.变更`） */
  function 接变更(上下文, t) {
    if (!认变更(t)) return false;
    做变更(上下文, t);
    return true;
  }

  /* ============================================================
     二、click：一个委托包全部（整页重画也不会丢）
     ============================================================ */
  var 已绑 = null;
  var 当前 = null;

  function 绑(容器, 上下文) {
    if (!容器 || typeof 容器.addEventListener !== 'function') return;
    /* 每次进 `渲染()` 都会调一次；上下文对象是新的，所以先换上再判「同一个容器」——
       不换的话，重画之后的 handler 还捏着上一轮那个对象（现在里面装的是同一批函数，
       但这是巧合，不是约定）。 */
    当前 = 上下文 || 当前 || {};
    if (已绑 === 容器) return;
    if (已绑 && 已绑.__wdOff) 已绑.__wdOff();
    已绑 = 容器;

    function onClick(e) {
      var t = e.target;
      /* ============================================================
         **点下拉框不是"按按钮"**（2026-10-31 · 作者实测两轮才说清）
         ------------------------------------------------------------
         作者原话：「点一下不一直按着的话就会自动消失，然后按着鼠标、
         往下移动到『功法』上面，就不会消失了。」

         原因就在下面几行：`找改造台()` 从 `target` 往上找 `[data-gt]`，
         而改造面板里那个「改造对象」是 **`<select data-gt="选类">`** ——
         它也被认成"按钮"，于是 click 里调了一次 `处理()` →
         **面板重画 → 原生下拉弹层当场被销毁**。

         为什么"按住鼠标就不消失"：`click` 是 `mouseup` 才触发的。
         按住不放时 click 还没来，弹层活着；一松手 click 到了，弹层没了。

         `select` 的值变化该由 `onChange` 管（下面那段），click 不该插手。
         同理 `option`（某些浏览器 target 会是它）。
         ============================================================ */
      if (t && (t.tagName === 'SELECT' || t.tagName === 'OPTION')) return;
      /* Q72：AI 造装备那几颗按钮（`data-gearai`，它们没有 `data-wd-do`）—— 先看它，
         认出来直接交给模块；认不出再按老路子找 `data-wd-do`。 */
      var gAI = 找装备AI(容器, t);
      if (gAI) return 交给装备AI(当前 || {}, 容器, gAI, null);
      /* Q73：AI 改造台那几颗按钮（`data-gt`，同样没有 `data-wd-do`）—— 就在它旁边。 */
      var gGT = 找改造台(容器, t);
      if (gGT) return 交给改造台(当前 || {}, 容器, gGT, null);
      while (t && t !== 容器 && !(t.getAttribute && t.getAttribute('data-wd-do'))) t = t.parentNode;
      if (!t || t === 容器) return;
      var 动 = t.getAttribute('data-wd-do');
      var 上 = 当前 || {};
      /* **必须交给页面的 `动作`**：它是这一页所有按钮的唯一入口（`接口登记` 里
         写的就是这句），也是兜底「不认识的动作」的地方。
         这里直接调自己的 `动作()` 会把页面那半张表（生成 / 切换模块 / 装状态 /
         编译并保存 / 导出导入 …）全部挡掉 —— 点下去什么都不发生，一句错都没有。
         （第一版就是这么写的，冒烟才抓到：正是「静默失效」那种坏。） */
      if (typeof 上.动作 !== 'function') {
        return 提示(上, '「造世界事件」没拿到页面的 `动作` —— 这一页的按钮点了没反应（装配漏了）', 'bad');
      }
      try { 上.动作(动, t) } catch (err) { 提示(上, '出错：' + (err && err.message || err), 'bad') }
    }
    function onChange(e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var 上 = 当前 || {};
      try {
        if (接变更(上, t)) return;
      } catch (err) {
        提示(上, '出错：' + (err && err.message || err), 'bad');
        return;
      }
      /* 页面自己那几格（暂存 / 演法 / 效果库表单 / 改一格 …） */
      if (typeof 上.变更 === 'function') { try { 上.变更(t) } catch (err) { 提示(上, '出错：' + (err && err.message || err), 'bad') } }
    }
    容器.addEventListener('click', onClick);
    容器.addEventListener('change', onChange);
    容器.__wdOff = function () {
      容器.removeEventListener('click', onClick);
      容器.removeEventListener('change', onChange);
    };
  }

  function 提示(上下文, 话, 类) {
    var f = 上下文 && 上下文.提示;
    if (typeof f === 'function') return f(话, 类);
    try { console.log('[造世界] ' + 话) } catch (e) {}
  }

  /* ============================================================
     三、动作：这里接哪些 `data-wd-do`
     ------------------------------------------------------------
     和 `认变更` 同一个规矩：这张表就是「事件层接手的动作清单」，
     改一边必须改另一边（多列 = 点了没反应，少列 = 落到页面里报「不认识的动作」）。
     ============================================================ */
  var 认的动作 = ['用模板', '加功法属性', '删功法属性', '加品阶', '删品阶',
    '新建装备条', '删装备条', '挂装备效果', '卸装备效果',
    '新建天赋条', '删天赋条', '挂天赋效果', '卸天赋效果', '标天赋可用',
    '属性条件加', '属性条件删', '用默认',
    '加属性', '删属性', '加派生源', '删派生源',
    '加资质条', '删资质条', '铺资质条',
    '加状态', '删状态',
    '按模板新建',
    '存世界', '切世界', '存进卡'];
  function 认动作(动) { return 认的动作.indexOf(动) >= 0 }

  /* ============================================================
     **模板起点 / 宝可梦走内置包**（Q76 · 2026-11-20 搬进事件层）
     ------------------------------------------------------------
     `按模板新建` 只经上下文读写、不碰 DOM，和别的动作一样搬到这里（页面留行数给门禁）。
     「宝可梦」不能像修仙 / 都市 / 通用那样反编译成自造世界 —— 那份定义导出时必被拒
     （B3 已记录：`翻译` 补出的「转化」与内置包的「种族值 / 个体成长」冲突，对角线也被
     固定成「必须为1」）。宝可梦的真实入口是模式 / 内置包，所以 `data-wd-inner` 走
     `按模板用内置`：只做只读预览，点「确定」后把现有世界存进世界库，再走既有模式入口。
     ============================================================ */
  function 库条(要) {
    var M = (根.CARDINFO && 根.CARDINFO.战斗模组) || {};
    var 列 = 是数组(M.世界库) ? M.世界库 : [];
    for (var i = 0; i < 列.length; i++) if (列[i] && 文(列[i].id) === 文(要)) return 列[i];
    return null;
  }
  function 落卡() {
    try { if (根.STORE && typeof 根.STORE.saveCard === 'function') 根.STORE.saveCard() } catch (e) {}
  }
  function 按模板新建(钮, 上下文) {
    var 读 = 上下文.读, 写 = 上下文.写, 重画 = 上下文.重画, 提示 = 上下文.提示;
    var 要 = 文(钮 && 钮.getAttribute && 钮.getAttribute('data-tpl'));
    var 内置 = 文(钮 && 钮.getAttribute && 钮.getAttribute('data-wd-inner'));
    if (内置) return 按模板用内置(要, 内置, 上下文);
    var 档 = 模('造世界段');
    if (!档 || typeof 档.按模板建 !== 'function') return 提示('「造世界段」模块没载上 —— 建不了', 'bad');
    var 新 = 档.按模板建(要);
    if (!新) return 提示('取不到「' + (要 || '这个') + '」模板 —— 战斗包数据没载上（换个包、或者刷新页面）', 'bad');
    var 旧 = 读();
    /* 已经有世界才问：小白第一次点模板不该被一句 confirm 拦住 */
    if (旧 && 根.confirm &&
      !根.confirm('用「' + 要 + '」模板新建一个世界？\n\n' +
        '现在这份会被整份换掉（它已经存过的话，在世界库里还能换回来）。继续？')) {
      return 提示('没建 —— 你点了取消，现在这份一个字节都没动', 'bad');
    }
    var 基 = 'world_' + Math.random().toString(36).slice(2, 6), 编号 = 基, n = 1;
    var 占 = function (x) { return !!((旧 && 文(旧.id) === x) || 库条(x)) };
    while (占(编号)) { n++; 编号 = 基 + n }
    新.id = 编号;
    写(新);
    重画();
    提示('已按「' + 要 + '」建好 —— 改个名字和两三个数就能去做卡（每一项都还能改）', 'ok');
  }

  function 按模板用内置(名, 玩法, 上下文) {
    var 读 = 上下文.读, 重画 = 上下文.重画, 提示 = 上下文.提示;
    var M = 模('模式选择'), P = 模('战斗模组页'), S = 模('造世界数据');
    if (!M || typeof M.选 !== 'function' || !P || typeof P.换包重置 !== 'function') {
      return 提示('内置玩法入口没载上（「模式选择」/「战斗模组页」缺一块）—— 没切，世界没动', 'bad');
    }
    var 模名 = (typeof M.取 === 'function' && M.取(玩法)) ? M.取(玩法).名 : (名 || 玩法);
    var 预 = null;
    try { var 档 = 模('造世界段'); if (档 && typeof 档.按模板建 === 'function') 预 = 档.按模板建(名) } catch (e) { 预 = null }
    var 概 = '预览（只读，不写进卡）：' +
      (预 ? ((预.元素们 || []).length + ' 系 / ' + (预.克制们 || []).length + ' 条克制 / ' +
        ((预.品阶 || []).length || 0) + ' 档品阶') : '内置包数据');
    if (typeof 根.confirm !== 'function') {
      return 提示('这个环境没有确认框 —— 为免误改，没切；请到「战斗模组 → 玩法」选内置「' + 模名 + '」', 'bad');
    }
    if (!根.confirm('「' + (名 || 模名) + '」正式做卡走「内置包」，不从造世界编译（自造世界会导出失败）。\n\n' +
      '· ' + 概 + '\n' +
      '· 现有世界不删：点「确定」后先存成世界库里的独立「草稿」条，再切到内置「' + 模名 + '」玩法。\n\n' +
      '点「确定」= 切到内置玩法（现有世界留在世界库，随时能换回来）\n' +
      '点「取消」= 什么也不改，只看了这份预览')) {
      return 提示('没切 —— 当前世界一个字节都没动；宝可梦正式做卡可从「战斗模组 → 玩法」用内置包', '');
    }

    /* 1) 先把现在正在编辑 / 已生效的世界存成独立库条 —— 不碰同 id 的原件 */
    var 现 = 读();
    try {
      if (现 && S && typeof S.存草稿进库 === 'function') {
        var 已存 = 库条(文(现.id));
        var 同存 = !!(已存 && 是对象(已存.定义) && JSON.stringify(已存.定义) === JSON.stringify(现));
        if (!同存) S.存草稿进库(现);
      }
    } catch (e) {}
    /* 当前卡上那份已保存的世界也要确认在库里（`写()` 每次都 upsert，这里只兜底） */
    try {
      var 模组 = 根.CARDINFO && 根.CARDINFO.战斗模组;
      var 活 = 模组 && 模组.世界 && (模组.世界.定义 || 模组.世界);
      if (是对象(活) && 文(活.id) && !库条(活.id) && S && typeof S.存草稿进库 === 'function') S.存草稿进库(活);
    } catch (e) {}

    /* 2) 摘掉当前世界（原件 / 库条都留着），再清掉隔离草稿 —— 导出现在才会读内置包 */
    if (根.CARDINFO && 根.CARDINFO.战斗模组) {
      try { delete 根.CARDINFO.战斗模组.世界 } catch (e) { 根.CARDINFO.战斗模组.世界 = null }
    }
    if (S && typeof S.清草稿 === 'function') S.清草稿();

    /* 3) 走既有模式入口：选玩法 → 换包重置 → 写设置 → 保存 */
    var 选 = M.选(玩法);
    if (!选 || !选.成了) return 提示((选 && 选.话) || ('没有这个内置玩法：' + 玩法), 'bad');
    var 设 = (typeof P.读设置 === 'function') ? P.读设置() : null;
    if (!设 || typeof P.写设置 !== 'function') {
      落卡();
      return 提示('战斗模组设置读不到 —— 世界已存进库里，但玩法没切；请到「战斗模组 → 玩法」手动选「' + 模名 + '」', 'bad');
    }
    P.换包重置(设, 玩法);
    P.写设置(设);
    if (typeof P.保存 === 'function') P.保存();
    落卡();   /* 摘掉世界这一步也要落盘 —— `写设置` 判定「没变」时不会替我们写 */
    重画();
    return 提示('已切到内置「' + 模名 + '」玩法；当前世界已留在世界库（独立草稿条），正式导出走内置包', 'ok');
  }

  /**
   * 接了才跑。**下面这一整段是从 `造世界页.动作()` 里逐字搬过来的**，
   * 只有三处不一样：`读()` / `写()` / `重画()` / `提示()` 变成局部别名，
   * 以及两处 `钮.parentNode.querySelector(...)` 换成 `上下文.选值(钮, 选择器)`
   * （DOM 的用法留在页面，这里只说「要按钮同一行里那个下拉」）。
   */
  function 做动作(动, 钮, 上下文) {
    var 读 = 上下文.读, 写 = 上下文.写, 重画 = 上下文.重画, 提示 = 上下文.提示;

    /* 模板起点（Q76）：`data-wd-inner` 的「宝可梦」不建自造世界，走内置包。 */
    if (动 === '按模板新建') return 按模板新建(钮, 上下文);

    /* 用模板（B52-13）
       ------------------------------------------------------------
       取不到就**说清**，不抛：模板块没载上时按钮还在，点一下不该炸页面。
       要覆盖时先问一句 —— 和「重新生成」同一个道理，整份换掉是不可逆的。 */
    if (动 === '用模板') {
      var idT = 钮 && 钮.getAttribute ? 钮.getAttribute('data-tpl') : '';
      var 新定 = 取模板(idT);
      if (!新定) return 提示('取不到「' + (idT || '这个') + '」模板 —— 战斗包数据没载上（换个包或者刷新页面）', 'bad');
      var 旧T = 读();
      if (旧T && 根.confirm && !根.confirm('会把现在这个世界整份换成「' + idT + '」模板（你手改过的会被覆盖）。继续？')) return;
      写(新定);
      重画();
      提示('已换成「' + idT + '」模板 —— 接着改名字、属性、数值就行', 'ok');
      return;
    }

    /* 加 / 删功法属性（2026-10-27）
       ------------------------------------------------------------
       **第一次点「加」= 把内置九字抄进来再改**，不是给一个空数组让他从零敲九个字 ——
       那是把一张已经有答案的题重新出给作者。
       删到 0 是允许的（0 项 = 回到内置九字），和品阶「最少留一档」不一样：
       品阶删到 0 是坏掉（算不出倍率），属性删到 0 只是回到默认。 */
    if (动 === '加功法属性' || 动 === '删功法属性') {
      var 义A = 读();
      if (!义A) return;
      var 属A = 是数组(义A.功法属性们) ? 义A.功法属性们.slice() : [];
      if (动 === '加功法属性') {
        var GA = 模('功法');
        if (!属A.length) 属A = (GA && 是数组(GA.属性表) && GA.属性表.length) ? GA.属性表.slice() : ['金', '木', '水', '火', '土', '阴', '阳', '风', '雷'];
        else 属A.push('新属性');
      } else {
        var iA = Number(钮 && 钮.getAttribute('data-i'));
        if (!isFinite(iA) || iA < 0 || iA >= 属A.length) return;
        属A.splice(iA, 1);
      }
      义A.功法属性们 = 属A;
      写(义A);
      重画();
      return;
    }

    /* 加品阶 / 删品阶（2026-10-27）
       ------------------------------------------------------------
       **删到最后一档要拦住并给话**：0 档 = 所有道具都算不出倍率。
       和「删元素」是同一类事 —— 作者以为自己在精简，实际把地基挖了，
       而界面上看不出坏在哪儿（做卡那边只会安静地按 ×1 算）。 */
    if (动 === '加品阶' || 动 === '删品阶') {
      var 义R = 读();
      if (!义R) return;
      var 阶R = 是数组(义R.品阶) ? 义R.品阶.slice() : [];
      if (动 === '加品阶') {
        var 末R = 阶R[阶R.length - 1];
        /* 默认比上一档高 0.25：新加的一档不该跟上一档一样强，
           也不该默认成 0（那是「这一档没用」）。第一档从 ×1 起。 */
        阶R.push({ 名: '新档' + (阶R.length + 1), 倍: 末R ? Math.round((数(末R.倍, 1) + 0.25) * 100) / 100 : 1 });
      } else {
        var iR = Number(钮 && 钮.getAttribute('data-i'));
        if (!isFinite(iR) || iR < 0 || iR >= 阶R.length) return;
        if (阶R.length <= 1) return 提示('至少要留一档 —— 0 档的话所有道具都算不出倍率', 'bad');
        var 旧R = 文(阶R[iR] && 阶R[iR].名) || ('第 ' + (iR + 1) + ' 档');
        if (根.confirm && !根.confirm('要删掉品阶「' + 旧R + '」吗？\n已经按这一档做的东西会失去品质名；这一页没有撤销。')) {
          return 提示('没删 —— 品阶「' + 旧R + '」还在', 'ok');
        }
        阶R.splice(iR, 1);
      }
      义R.品阶 = 阶R;
      写(义R);
      重画();
      return;
    }

    /* ---------- 装备库（2026-10-29 · 清单 B-1） ----------
       建 / 删 / 挂效果 / 卸效果。失败一律说出来 —— 这一屏最坏的坏法是
       「点了没反应」，作者以为存上了，回头发现库里什么都没有。 */
    if (动 === '新建装备条' || 动 === '删装备条' || 动 === '挂装备效果' || 动 === '卸装备效果') {
      var Kg = 模('装备库');
      if (!Kg) return 提示('装备库模块没载上（index.html 缺 装备库.js）', 'bad');
      var idg = 钮 ? 文(钮.getAttribute('data-id')) : '';
      if (动 === '新建装备条') {
        var 库g = Kg.内存();
        var 名g = '新装备' + ((Kg.全部(库g) || []).length + 1);
        var 新g = Kg.存条目(库g, { 名: 名g, 细分: '防具', 特点: '', 效果们: [], 专属们: [], 说明: '' });
        Kg.存(新g);
        return 重画();
      }
      if (动 === '删装备条') {
        var 条g = (Kg.全部(Kg.内存()) || []).filter(function (x) { return x.id === idg })[0];
        if (!条g) return 提示('库里找不到这一件（可能刚被删了）', 'bad');
        Kg.存(Kg.删(Kg.内存(), 条g.名));
        return 重画();
      }
      if (动 === '挂装备效果') {
        /* 下拉在按钮同一行 —— 让页面用 parentNode 找，别靠全局 id（一页好几件，id 会撞） */
        var 选g = 上下文.选值 ? 上下文.选值(钮, '[data-wd-gearpick="' + idg + '"]') : null;
        var 效g = 选g ? 文(选g.value) : '';
        if (!效g) return 提示('先在下拉里挑一条效果，再点「挂上」', 'bad');
        var 条g2 = (Kg.全部(Kg.内存()) || []).filter(function (x) { return x.id === idg })[0];
        if (!条g2) return 提示('库里找不到这一件（可能刚被删了）', 'bad');
        if ((条g2.效果们 || []).some(function (e) { return 文(e.名) === 效g })) {
          return 提示('「' + 效g + '」已经挂上了', 'bad');
        }
        /* **存下 `类` 和 `值`**（2026-10-31 · 五档）：
           类 = 效果实例的机制类型（`增伤` / `暴击`…），决定用哪一组五档台词；
           值 = 作者刚填的那个数，决定落在第几档。
           `类` 必须在这儿补 —— 下拉的 value 只是名字，靠名字回查不到机制。 */
        var 类g = '';
        var Fxg = 模('效果实例库');
        if (Fxg && typeof Fxg.全部 === 'function') {
          var 条fx = (Fxg.全部() || []).filter(function (x) { return 文(x.名) === 效g })[0];
          if (条fx) 类g = 文(条fx.类);
        }
        var 数g = 上下文.选值 ? 上下文.选值(钮, '[data-wd-gearffnum="' + idg + '"]') : null;
        var 值g = (数g && 文(数g.value) !== '' && isFinite(Number(数g.value))) ? Number(数g.value) : null;
        条g2.效果们 = (条g2.效果们 || []).concat([{ 名: 效g, 类: 类g, 值: 值g, 覆盖: null }]);
        Kg.存(Kg.存条目(Kg.内存(), 条g2));
        return 重画();
      }
      if (动 === '卸装备效果') {
        var 效h = 钮 ? 文(钮.getAttribute('data-eid')) : '';
        if (!idg || !效h) return;
        var 条g3 = (Kg.全部(Kg.内存()) || []).filter(function (x) { return x.id === idg })[0];
        if (!条g3) return 提示('库里找不到这一件（可能刚被删了）', 'bad');
        条g3.效果们 = (条g3.效果们 || []).filter(function (e) { return 文(e.名) !== 效h });
        Kg.存(Kg.存条目(Kg.内存(), 条g3));
        return 重画();
      }
    }

    /* ---------- 天赋库（2026-10-28 · 清单 B2-5） ----------
       六个动作里的五个：建 / 删 / 挂效果 / 卸效果 / 标可用。
       （「绑进这张卡」留在页面 —— 门禁拿源码验那两行，而且它要 根.CARD 与 存模板。）
       **失败一律说出来**（提示 + bad）：这一屏最坏的坏法是「点了没反应」——
       作者以为存上了，回头发现库里什么都没有。 */
    if (动 === '新建天赋条' || 动 === '删天赋条' || 动 === '挂天赋效果' ||
        动 === '卸天赋效果' || 动 === '标天赋可用') {
      var Lf = 模('天赋库');
      if (!Lf) return 提示('天赋库模块没载上（index.html 缺 天赋库.js）', 'bad');
      var idf = 钮 ? 文(钮.getAttribute('data-id')) : '';

      if (动 === '新建天赋条') {
        /* 默认值不是空的：给第一个大类 + 它第一个小类 + 0.1 ——
           **小类必须和大类配对**，不然 `存条` 会以「小类与大类不匹配」拦下来
           （这是好事：手打「减伤型」那种错当场就能看见）。 */
        var 首f = 天赋大类们()[0] || '';
        var 小f = 天赋小类们(首f)[0] || '';
        var 名f = '新天赋' + ((Lf.全部() || []).length + 1);
        var 存f = Lf.存条({ 名: 名f, 大类: 首f, 小类: 小f, 目标: '', 数值: 0.1, 条件: '', 时机: '', 说明: '' });
        if (!存f.好) return 提示(存f.话 || '存不进去', 'bad');
        return 重画();
      }
      if (动 === '删天赋条') {
        if (!idf) return;
        var 删f = Lf.删(idf);
        if (删f && 删f.好 === false) return 提示(删f.话, 'bad');
        return 重画();
      }
      if (动 === '挂天赋效果') {
        /* 下拉在按钮的同一行里 —— 让页面用 parentNode 找它，别靠全局 id
           （一页可能有好几条天赋，id 会撞）。 */
        var 选f = 上下文.选值 ? 上下文.选值(钮, '[data-wd-eff-pick="' + idf + '"]') : null;
        var 效f = 选f ? 文(选f.value) : '';
        if (!效f) return 提示('先在下拉里挑一条效果，再点「挂上」', 'bad');
        /* **数值框**（2026-10-31 · Q120）：留空 = 用效果库里那份；
           填了就把 `{数值覆盖}` 交给 `天赋库.挂效果` —— 它按这条效果类型的
           参数定义（小 / 大）校验，越界会把原话还回来（这里只负责转达，不另判一遍）。 */
        var 数框f = 上下文.选值 ? 上下文.选值(钮, '[data-wd-effnum="' + idf + '"]') : null;
        var 数f = 数框f ? 文(数框f.value) : '';
        /* 只有**真的是个数**才当覆盖传下去：<input type=number> 里乱打会变成空串，
           而这条路径要是把空串/杂字传进去，`校验覆盖` 会把「挂上」整个拒掉 ——
           作者只是没填数值，不该挂不上。 */
        var 有数f = (数f !== '' && isFinite(Number(数f)));
        var 挂f = Lf.挂效果(idf, 效f, 有数f ? { 数值覆盖: Number(数f) } : {});
        if (!挂f.好) return 提示(挂f.话 || '挂不上', 'bad');
        return 重画();
      }
      if (动 === '卸天赋效果') {
        var eidf = 钮 ? 文(钮.getAttribute('data-eid')) : '';
        if (!idf || !eidf) return;
        var 卸f = Lf.卸效果(idf, eidf);
        if (卸f && 卸f.好 === false) return 提示(卸f.话, 'bad');
        return 重画();
      }
      if (动 === '标天赋可用') {
        var 绑f = Lf.绑定(idf);
        if (!绑f.好) return 提示(绑f.话 || '绑不了', 'bad');
        return 提示(绑f.话 || '已标记可用', 'ok');
      }
    }

    /* ---------- 属性判定：加一行 / 删一行（Q61 · 2026-10-30） ----------
       只动 `义.属性判定.条件[系名]`，**不进任何库**：条件是这个世界的一部分。
       一行都没有时**把那个键删掉**（不写空对象）—— 空对象会让
       「作者写了条件吗」这个判断在别处变成 true，而 `属性有()` 说没有。 */
    if (动 === '属性条件加' || 动 === '属性条件删') {
      var Kp0 = 模('条件判定');
      if (!Kp0 || typeof Kp0.属性新行 !== 'function') return 提示('「条件判定」模块没载上 —— 条件填不了', 'bad');
      var 义P1 = 读();
      if (!义P1) return 提示('先有世界才能写属性条件', 'bad');
      var 名P1 = 文(钮 && 钮.getAttribute && 钮.getAttribute('data-n'));
      if (!名P1) return 提示('这张属性卡没写名字（页面拼错了）', 'bad');
      var dP1 = 数模().判定存(义P1);
      var 式P1 = 是对象(dP1.条件[名P1]) ? dP1.条件[名P1] : { 连: '且', 行们: [] };
      if (!是数组(式P1.行们)) 式P1.行们 = [];
      if (动 === '属性条件加') {
        if (式P1.行们.length >= 8) return 提示('最多 8 行 —— 再多就说明这一条属性想装太多人了', 'bad');
        式P1.行们.push(Kp0.属性新行());
        dP1.条件[名P1] = 式P1;
      } else {
        var iQ1 = 数(钮 && 钮.getAttribute && 钮.getAttribute('data-i'), -1);
        if (iQ1 < 0 || !式P1.行们[iQ1]) return 提示('这一行已经不在了', 'bad');
        式P1.行们.splice(iQ1, 1);
        if (!式P1.行们.length) delete dP1.条件[名P1];
        else dP1.条件[名P1] = 式P1;
      }
      写(义P1);
      重画();
      return;
    }

    /* ---------- 「用默认」：按 `克制表` 的预设填一遍（Q58） ----------
       预设只有一份，在 `克制表.js` 里 —— 这一页连一个字都不抄（抄了就是第二张克制表）。
       填之前问一句：**已经填过表的人**按一下就被覆盖，是不可逆的。 */
    if (动 === '用默认') {
      var 义P = 读();
      if (!义P) return 提示('先有世界才能填克制表', 'bad');
      /* 预设名的三个来源：按钮自己的 `data-tpl` → 页面上那个预设下拉的暂存
         （`克制模板选` 那份状态留在页面，这里只问它要一次）→ 最常用的五行相克 */
      var 名P = 文(钮 && 钮.getAttribute ? 钮.getAttribute('data-tpl') : '');
      if (!名P) 名P = 文(typeof 上下文.克制模板 === 'function' ? 上下文.克制模板() : '') || '五行相克';
      var 有P = 是数组(义P.克制们) ? 义P.克制们.length : 0;
      if (有P && 根.confirm && !根.confirm('现在已经有 ' + 有P + ' 条克制关系，按「' + 名P +
        '」填一遍会把倍率覆盖掉（系名不动）。继续？')) {
        return 提示('没动 —— 还是原来这张表', 'ok');
      }
      var 果P = 数模().用默认克制(义P, 名P);
      if (!果P.好) return 提示(果P.话, 'bad');
      写(义P);
      重画();
      return 提示(果P.话, 'ok');
    }

    /* ---------- 面板属性：加 / 删（Q55 · 2026-10-29） ----------
       作者：「为什么不能给主角或者说世界增加更多属性？我不是说要做进去吗？」

       加一条要给全默认值（和「加招 / 加状态」同一个道理）：小白点一下得立刻
       看见一行东西，再去改名；空表单会让他不知道该填什么。

       **删是一条都不许静默的**：先 `属性引用()` 列清单（哪几条派生在用、
       哪条资质条跟着、术语键怎么挪），`confirm` 过了才动三处。删错了没有撤销 ——
       这一整页都没有撤销，所以宁可多问一句。 */
    if (动 === '加属性' || 动 === '删属性') {
      var 义W = 读();
      if (!义W) return 提示('先有世界才能改属性表', 'bad');
      if (!是数组(义W.属性们)) 义W.属性们 = [];
      var 表W = 义W.属性们;

      if (动 === '加属性') {
        var 有W = 属性名们(义W), 序W = 表W.length + 1;
        while (有W.indexOf('新属性' + 序W) >= 0) 序W++;
        var 新W = '新属性' + 序W;
        表W.push({ 名: 新W, 组: '核心', 初值: 10, 最小: 1, 最大: 9999, 说明: '' });
        /* 资质条跟着多一行（「每个属性一条」才是它本来的意思）。
           两种情况**不补**：修仙包（`资质名` 写「灵根」）—— 那边五条五行归
           `灵根.js`，这里补了就是两套条名打架。

           作者还没配过条时**先把现有属性补齐再追加**：`资质.条名们` 的兜底
           是把 `属性们` 当字符串读（`map(文)`），而属性在这份定义里是对象 ——
           直接落进兜底会得到一串「[object Object]」。补齐这一步只在按「加」的时候
           发生一次，之后条就是作者自己的了（可以删、可以改名）。 */
        if (文(义W.资质名) !== '灵根') {
          if (!是数组(义W.资质条们)) 义W.资质条们 = [];
          if (!义W.资质条们.length) {
            义W.资质条们 = 属性名们(义W).filter(function (n) { return n !== 新W });
          }
          义W.资质条们 = 义W.资质条们.concat([新W]);
        }
        /* 术语：新增的属性自动补一个 `属性.N` 键（`术语.自动` 只补缺、不覆盖） */
        var Ta = 模('术语');
        if (Ta && typeof Ta.自动 === 'function') Ta.自动(义W);
        写(义W);
        重画();
        return 提示('加了一条「' + 新W + '」—— 名字随你改；「八、编译结果」的派生下拉里已经能选到它', 'ok');
      }

      var iW = 数(钮 && 钮.getAttribute ? 钮.getAttribute('data-i') : -1, -1);
      if (!isFinite(iW) || iW < 0 || !表W[iW]) return 提示('这一条已经不在了', 'bad');
      if (表W.length <= 1) {
        return 提示('属性最少要留一条 —— 一条都没有的话，面板和派生都不知道该看什么', 'bad');
      }
      var 单W = 数模().属性引用(义W, iW, ((根.CARDINFO && 根.CARDINFO.战斗模组) || {}).队伍);
      if (!单W) return;
      if (根.confirm && !根.confirm(单W.话 + '\n\n确认删掉「' + 单W.名 + '」？')) {
        return 提示('没删 —— 属性「' + 单W.名 + '」还在', 'ok');
      }
      var 旧W = 单W.名;
      表W.splice(iW, 1);
      /* 派生里指向它的来源摘掉：留着就是一条「引用了不存在的属性」的硬红，
         而作者在界面上找不到那一行（下拉里已经没有这个名字了）。 */
      数模().派生键们().forEach(function (键) {
        var 命 = null;
        (是数组(义W.派生们) ? 义W.派生们 : []).forEach(function (x) {
          if (x && 文(x.键) === 键) 命 = x;
        });
        if (!命 || !是数组(命.从)) return;
        命.从 = 命.从.filter(function (s) { return 文(s && s.属性) !== 旧W });
      });
      /* 资质条：同名的那一条一起清（属性都没了，那条点数永远加不上去） */
      if (是数组(义W.资质条们)) {
        义W.资质条们 = 义W.资质条们.filter(function (x) { return 文(x) !== 旧W });
      }
      /* 术语：`属性.N` 是**序号**键，删一条必须重排 —— 不重排就空一个号，
         `术语.体检` 会一直报黄，而作者不知道那个黄是怎么来的。 */
      if (是对象(义W.术语)) {
        Object.keys(义W.术语).forEach(function (k) {
          if (/^属性\.[0-9]+$/.test(k)) delete 义W.术语[k];
        });
      }
      var Td = 模('术语');
      if (Td && typeof Td.自动 === 'function') Td.自动(义W);
      写(义W);
      重画();
      return 提示('已删掉「' + 旧W + '」—— 派生里的来源和天赋点里那一条也一起清了', 'ok');
    }

    /* ---------- 派生来源：加一条 / 摘一条（Q55） ----------
       一条派生可以由多个属性供（`从:[{属性,系数}]`，数据层早就支持）。
       最后一条来源**不许摘** —— 摘了这条派生永远是 0，校验只报黄，
       作者会以为「这个数怎么一直是零」。要换来源就先加一条再删旧的。 */
    if (动 === '加派生源' || 动 === '删派生源') {
      var 义V = 读();
      if (!义V) return;
      var 键V = 文(钮 && 钮.getAttribute ? 钮.getAttribute('data-k') : '');
      if (!键V) return;
      var 命V = 派生拿(义V, 键V);
      if (动 === '加派生源') {
        var 首V = 属性名们(义V)[0];
        if (!首V) return 提示('属性表是空的 —— 先在「基础属性」里加一条', 'bad');
        命V.从.push({ 属性: 首V, 系数: 1 });
      } else {
        var 位V = 数(钮 && 钮.getAttribute ? 钮.getAttribute('data-s') : -1, -1);
        if (!isFinite(位V) || 位V < 0 || !命V.从[位V]) return 提示('这一条来源已经不在了', 'bad');
        if (命V.从.length <= 1) {
          return 提示('这是它唯一的来源 —— 摘了它永远是 0。先加一条新的，再摘这条', 'bad');
        }
        命V.从.splice(位V, 1);
      }
      写(义V);
      重画();
      return;
    }

    /* ---------- 资质条（2026-10-29 · B-9） ----------
       作者：「打造世界的时候可以新增和缩减，最低一条」。
       所以删到只剩一条时**拦住并说清楚**（静默变成零条会让注入/面板全空）。 */
    if (动 === '加资质条' || 动 === '删资质条' || 动 === '铺资质条') {
      var 义Z2 = 读();
      if (!义Z2) return;
      var 条Z2 = Array.isArray(义Z2.资质条们) ? 义Z2.资质条们.slice() : [];
      if (动 === '加资质条') {
        var 基 = 条Z2.length ? 条Z2[条Z2.length - 1] : '资质';
        条Z2.push('新' + 基 + (条Z2.length + 1));
      } else if (动 === '删资质条') {
        var iZ2 = Number(钮 && 钮.getAttribute('data-i'));
        if (!isFinite(iZ2) || iZ2 < 0 || iZ2 >= 条Z2.length) return;
        if (条Z2.length <= 1) return 提示('天赋点最少要留一条 —— 全删光就没人能带资质了', 'bad');
        条Z2.splice(iZ2, 1);
      } else {
        var 元Z = Array.isArray(义Z2.元素们) ? 义Z2.元素们 : [];
        if (!元Z.length) return 提示('元素表还是空的 —— 先在「元素」里加几个', 'bad');
        if (条Z2.length && 根.confirm && !根.confirm('按元素表铺开会覆盖现在的 ' + 条Z2.length +
          ' 条天赋点（改成系名）。继续？')) {
          return 提示('没动 —— 天赋点还是原来那几条', 'ok');
        }
        条Z2 = 元Z.slice();
      }
      义Z2.资质条们 = 条Z2;
      写(义Z2);
      重画();
      return;
    }

    /* 加状态 / 删状态（B52-8）
       ------------------------------------------------------------
       新状态的默认值是「负面 / 每回合掉 5% / 不可叠」—— 也就是中毒。
       为什么给默认值：小白点一下要能立刻看见一行东西出来，再去改名；
       空表单会让他不知道该填什么。而 5% 是最常见的一档（三疾里的中毒就是 5%）。 */
    if (动 === '加状态' || 动 === '删状态') {
      var 义5 = 读();
      if (!义5) return;
      var 态5 = Array.isArray(义5.状态们) ? 义5.状态们.slice() : [];
      if (动 === '加状态') {
        态5.push({ 名: '新状态' + (态5.length + 1), 类型: '负面', 每回合: { 比例: 0.05 }, 可叠: false, 层上限: 5 });
      } else {
        var i5 = Number(钮 && 钮.getAttribute('data-i'));
        if (!isFinite(i5) || i5 < 0 || i5 >= 态5.length) return;
        var 旧5 = 文(态5[i5] && 态5[i5].名) || ('第 ' + (i5 + 1) + ' 种');
        if (根.confirm && !根.confirm('要删掉状态「' + 旧5 + '」吗？\n招式里已经绑了它的话，那一条效果会空着。')) {
          return 提示('没删 —— 状态「' + 旧5 + '」还在', 'ok');
        }
        态5.splice(i5, 1);
      }
      义5.状态们 = 态5;
      写(义5);
      重画();
      return;
    }

    if (动 === '存世界' || 动 === '存进卡') {
      var 义S = 读();
      if (!义S) return 提示('还没有世界可存 —— 先创建或选一套世界。', 'bad');
      var 写盘 = 写(义S, { 应用: true });
      if (写盘 === false) return;
      var 卡S = 根.CARDINFO;
      if (!写盘 || typeof 写盘.then !== 'function') {
        if (typeof 上下文.记已存 === 'function') 上下文.记已存(义S);
        return 提示('当前页已应用这套世界。离线环境请导出工程保存。', 'warn');
      }
      return 写盘.then(function (回执) {
        if (!回执 || 回执.ok !== true) throw new Error('工作台未确认写入');
        if (卡S !== 根.CARDINFO) return;
        if (typeof 上下文.记已存 === 'function') 上下文.记已存(义S);
        var dS = new Date();
        var 时S = ('0' + dS.getHours()).slice(-2) + ':' + ('0' + dS.getMinutes()).slice(-2);
        if (typeof 上下文.刷存条 === 'function') 上下文.刷存条(时S);
        提示(动 === '存进卡' ? '已存进卡' : '已保存（卡 + 世界库）：' + 时S, 'ok');
      }).catch(function (错) {
        if (卡S === 根.CARDINFO) 提示('写入工程失败：' + 文(错 && 错.message), 'bad');
      });
    }
    if (动 === '切世界') {
      var 要 = 文(钮 && 钮.value);
      if (!要) return;
      var MM2 = (根.CARDINFO && 根.CARDINFO.战斗模组) || {};
      var 库2 = Array.isArray(MM2.世界库) ? MM2.世界库 : [];
      var 目标 = null;
      for (var k2 = 0; k2 < 库2.length; k2++) if (库2[k2] && 文(库2[k2].id) === 要) { 目标 = 库2[k2]; break }
      if (!目标) { 提示('世界库里没有「' + 要 + '」。', 'bad'); return }
      var 界切 = (上下文 && typeof 上下文.检查世界 === 'function')
        ? 上下文.检查世界(深(目标.定义)) : { 好: true };
      if (!界切.好) return 提示(界切.话, 'bad');
      var 现 = 读();
      if (现 && 根.confirm) {
        if (!根.confirm('切到「' + (文(目标.名) || 要) + '」？')) return;
      }
      if (上下文 && typeof 上下文.清草稿 === 'function') 上下文.清草稿();
      根.CARDINFO.战斗模组.世界 = { 版本: 1, 定义: 深(目标.定义), 改于: Number(目标.改于) || Date.now() };
      try { if (根.STORE && typeof 根.STORE.saveCard === 'function') 根.STORE.saveCard() } catch (e) {}
      if (上下文 && typeof 上下文.记已存 === 'function') 上下文.记已存();
      提示('已切到「' + (文(目标.名) || 要) + '」', 'ok');
      重画();
      return;
    }
  }

  /** 动作入口：认的接走，不认的返回 false 让页面自己接着分派 */
  function 动作(动, 钮, 上下文) {
    if (!认动作(动)) return false;
    if (!上下文 || typeof 上下文.读 !== 'function') return false;
    做动作(动, 钮, 上下文);
    return true;
  }

  /* ============================================================
     四、两个查表用的小件
     ------------------------------------------------------------
     `天赋大类们` / `天赋小类们` 是**查表**，不是规矩：一个读
     `天赋总表.大类们`，一个读 `常量.天赋分类表[大类].小类`。
     页面里那份还在（渲染的天赋下拉也在用），这里照抄同一份查表、只给
     「新建天赋条」取默认值 —— 两边读的是同一张表，没有第二处判断，
     所以不会像「两套夹界」那样慢慢漂开。
     ============================================================ */
  function 天赋大类们() {
    var T = 模('天赋总表');
    return (T && T.大类们) || [];
  }
  function 天赋小类们(大类) {
    var C = 模('常量');
    var 分 = (C && C.天赋分类表) ? C.天赋分类表[大类] : null;
    return (分 && 分.小类) || [];
  }

  var API = {
    /* 装事件：click + change 两个委托（change 不认的交回 `上下文.变更`） */
    绑: 绑,
    /* 动作分派：认的返回 true（做完了），不认的返回 false（页面接着分派） */
    动作: 动作,
    /* 下面两个是「这一层接不接」的问句，给门禁用 ——
       为什么不藏在里面：**「两份写盘路径」是这一步最贵的错**（同一个按钮
       页面和事件层各写一遍，谁也不报错，两边慢慢写岔）。门禁靠它们验
       「页面里剩下的分支，事件层一个都不认」—— 反过来查一遍才算接上。 */
    认动作: 认动作,
    认变更: 认变更
  };

  try { if (根) 根.造世界事件 = API } catch (e) {}
  if (typeof module !== 'undefined' && module && module.exports) module.exports = API;
})();
