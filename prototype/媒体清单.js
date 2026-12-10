/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   媒体清单.js · P25 媒体库的 manifest 数据模型（P0 · 纯函数，不碰 DOM / 不碰磁盘 / 不发请求）
   ------------------------------------------------------------
   为什么有这一份（2026-10-18 用户拍板 B 方案）：
     · 媒体不进设定库；manifest 是唯一真源（工程 vault/media/manifest.json，
       导出后文件在 assets/media/ 下）；
     · 对外只认「代号」：# + 类型字母 + 序号（如 #P21；P=CG/图片），分配后**冻结**，
       改名 / 换文件 / 换链接都不动它；AI 只输出代号；
     · 代号字母（2026-10-18 task-23 定稿）：CG=P、立绘=L、背景=B、音频=A
       （BGM / 环境音 / 音效 / 语音共用 A 序列）、视频=V；旧写法 #C（CG）
       仍能解析（见下方「旧 #C 兼容盘点」），但不再新产生。
     · 真实文件 / 链接只存在 manifest 与正则里；媒体库、导图演出、编译、
       前端页面全部从这里派生（派生可随时重建，别手工双写）。

   数据形状（清单 = 本模块唯一的存储结构）：
     清单 = { format: 'eleckoi.media-manifest', version: 1, 条目: [ 条 ], 序号: {C:3,A:1}, 更新时间: 数字 }
     （序号 = 每类已用到的最大数字；删素材也不回收 —— 代号永不复用，旧消息才不会指错东西）
     条   = {
       id, code, 名称, 类别, 类型(file|link), 文件, 用途, 角色, 表情,
       原始文件名, 体积, 扩展, 哈希, 适用, 轨道, 播放, 触发, 关联[],
       效果, 状态(ok|待绑定), 说明, 创建, 更新
     }

   本文件只做 P0 数据层（P1~P5 才做正则 / UI / 播放器）：
     · schema 规范化与 JSON 往返       规范清单 / 清单JSON / 读清单
     · 校验（体积 / 类型 / URL 白名单 / 路径 sanitize / 参数范围） 校验条 / 清单校验
     · CRUD（新增 / 查 / 改 / 删，代号冻结）  新增媒体 / 查媒体 / 改媒体 / 删媒体
     · 短号生成与冲突检测              下个短号 / 短号检查
     · 哈希去重                        查重
     · 旧「素材登记」迁移（dry-run）    迁移旧登记
     · 派生重建（证明 manifest 是唯一真源） 重建派生 / 导出旧登记

   依赖：素材登记.js（用途标签解析、类别表、安全文件名、外链判定）。index.html 里它在前一行。
   注意：本文件不许出现 HTML 类名字符串（csscheck 会扫 prototype/*.js 里的静态 class 片段）。
   ============================================================ */
(function (根) {
  'use strict';

  /* ---------- 常量 ---------- */
  var 清单格式 = 'eleckoi.media-manifest';
  var 清单版本 = 1;
  var 旧格式 = 'eleckoi.asset-registry';
  var 清单路径 = 'vault/media/manifest.json';
  var 打包目录 = 'assets/media/';
  var 单文件上限 = 20 * 1024 * 1024;
  var 总量上限 = 512 * 1024 * 1024;
  var 名称最短 = 2;
  var 名称最长 = 40;
  var 默认表情 = '平静';
  var 罗马表 = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];

  /* 类别 -> 代号字母 / 轨道 / 默认适用。字母相同的类别共用一个数字序列（音频都是 A）。
     CG 的代号字母是 P；旧写法 #C 不在表里，只由 拆短号 的通用字母解析兼容。 */
  var 类别表 = [
    { 键: 'CG',     字母: 'P', 轨道: 'image',    适用: 'both',    图: true,  前缀: 'CG_' },
    { 键: '立绘',   字母: 'L', 轨道: 'character', 适用: 'galgame', 图: true,  前缀: '立绘_', 表情: true },
    { 键: '背景',   字母: 'B', 轨道: 'image',    适用: 'both',    图: true,  前缀: '背景_' },
    { 键: 'BGM',    字母: 'A', 轨道: 'bgm',      适用: 'both',    前缀: 'BGM_' },
    { 键: '环境音', 字母: 'A', 轨道: 'amb',      适用: 'both',    前缀: '环境音_' },
    { 键: '音效',   字母: 'A', 轨道: 'sfx',      适用: 'both',    前缀: '音效_' },
    { 键: '语音',   字母: 'A', 轨道: 'voice',    适用: 'galgame', 前缀: '语音_' },
    { 键: '视频',   字母: 'V', 轨道: 'video',    适用: 'both',    视频: true, 前缀: '视频_' }
  ];
  var 轨道表 = ['image', 'character', 'bgm', 'amb', 'sfx', 'voice', 'video'];
  var 适用名 = Object.freeze({
    both: '普通卡与 Galgame 共用', normal: '各普通卡玩法', galgame: '各 Galgame 玩法',
    'normal/none': '普通卡', 'normal/cultivation': '普通卡＋修仙', 'normal/generic': '普通卡＋通用',
    'galgame/none': 'Galgame', 'galgame/cultivation': 'Galgame＋修仙', 'galgame/generic': 'Galgame＋通用', 'pokemon/pokemon': '宝可梦专用'
  });
  var 适用表 = Object.freeze(Object.keys(适用名));
  var 范围表 = ['仅本次', '到下一次同轨触发', '到离开场景', '到章节结束', '手动关闭'];
  var 打断表 = ['替换同轨', '叠加', '忽略重复触发'];
  var 触发模式表 = ['仅一次', '可重复', '每章重置', '每次出现'];
  var 出场表 = ['无', '淡入', '滑入', '黑屏', '白闪', '翻页', '缩放'];
  /* 新旧两套效果名分开：旧「效果.出场」继续只认上面的历史白名单，
     新「效果.进场 / 效果.退场」才认下面这套。这样老 manifest 的效果名
     不会被新值悄悄改写，也不会因为新增了退场词而改变旧卡指纹。 */
  var CG方向效果表 = ['无', '淡入', '淡出', '滑入', '黑屏', '白闪', '翻页', '缩放', '推近', '交叉淡化'];
  var CG进场默认时长 = 550;
  var CG退场默认时长 = 420;
  var 缓动表 = ['ease', 'linear', 'ease-out'];

  /* ---------- 小工具（全部纯函数） ---------- */
  function 文(x) { return String(x === null || x === undefined ? '' : x).trim() }
  function 数(x) {
    if (x === null || x === undefined || x === '') return null;
    var n = Number(x);
    return isFinite(n) ? n : null;
  }
  function 夹(n, 底, 上) {
    n = 数(n);
    if (n === null) n = 底;
    return n < 底 ? 底 : (n > 上 ? 上 : n);
  }
  function 深(x) { return x === undefined ? null : JSON.parse(JSON.stringify(x)) }
  function 数组(x) { return Array.isArray(x) ? x : [] }
  function 找类别(键) {
    var s = 文(键);
    for (var i = 0; i < 类别表.length; i++) if (类别表[i].键 === s) return 类别表[i];
    return null;
  }
  function 类字母(键) { var c = 找类别(键); return c ? c.字母 : '' }
  function 是外链(址) {
    var s = 文(址);
    var 素A = 素();
    if (素A && 素A.是外链) return 素A.是外链(s);
    return /^https?:\/\//i.test(s);
  }
  function 素() {
    try { return (根 && 根.素材登记) || null } catch (e) { return null }
  }
  function 要素() {
    var s = 素();
    if (!s) throw new Error('媒体清单.js 需要先加载 素材登记.js（index.html 里它在前一行）');
    return s;
  }

  /* 名称：显示名 / 用途名共用的一套限制（用途名是旧登记表的逻辑名，跟着名称走） */
  function 名称合法(s) {
    s = 文(s);
    if (s.length < 名称最短 || s.length > 名称最长) return false;
    return !/[\s\\/:*?"<>|【】#]/.test(s);
  }
  function 名称清洗(s) {
    var t = 文(s).replace(/[\s\\/:*?"<>|【】#]/g, '_').replace(/_+/g, '_');
    if (t.length > 名称最长) t = t.slice(0, 名称最长);
    if (t.length < 名称最短) t = (t || '素材') + '_1';
    return t;
  }

  /* ------------------------------------------------------------
     旧 #C 兼容盘点（task-23 · 2026-10-18，只标注、不改行为）
     ------------------------------------------------------------
     ① 保留：拆短号 / 规范代号 / 提取引用 / 码形态 都是「通用字母」解析，
        #C 形式和 #P 一样合法、大写化后原样返回（#c21 → #C21），**不映射成 #P**。
        manifest 里若已有 code='#C1' 的条目，查媒体 / 生成媒体规则 / 替换照样
        工作（规则 id 是 mdc-c1）—— tests/78 钉住这条，别删。
     ② 保留：清单校验对「代号字母 ≠ 类别字母」只报黄、不改代号（冻结原则）。
        #C + 类别 CG 就会命中这条黄；作者仍可继续用旧原型。
     ③ 可下线（本次保守保留）：短号检查 里 `!(c.键 === 'CG' && 字母 === 'C')`
        是历史误写 —— 拆短号 的返回值只有 {字母,数字,码}，没有 键，
        这个豁免永远不成立；没有测试 / 作者卡依赖它。将来确认全库无 #C
        条目后，可连同这句豁免一起删。
     ④ 迁移入口（保留）：迁移旧登记 只读旧「素材登记」的用途 / 文件，
        一律按类别发新 P/L/B/A/V，不恢复旧 #C；旧卡正文里的 #C 要显示，
        前提是 manifest 里确有那条 #C 条目（由作者手改或历史数据带入）。
     ------------------------------------------------------------ */
  /* 代号：# + 类型字母 + 数字（如 #P21）。完整形式才算，正文里单写 C21 不触发。 */
  function 拆短号(code) {
    var m = /^#([A-Z])([1-9][0-9]{0,3})$/.exec(文(code).toUpperCase());
    if (!m) return null;
    return { 字母: m[1], 数字: Number(m[2]), 码: '#' + m[1] + Number(m[2]) };
  }

  /* ---------- 用途标签（兼容旧登记表：解析/合成都走素材登记.js） ---------- */
  function 解析用途(标签) {
    var s = 素();
    return s ? s.解析用途(标签) : null;
  }
  function 规范用途(条) {
    var 素A = 素();
    var 类 = 文(条.类别);
    if (类 === '立绘') {
      var 角色 = 文(条.角色);
      var 表情 = 文(条.表情) || 默认表情;
      if (!角色) return '';
      if (素A && 素A.合成用途) return 素A.合成用途({ 类: '立绘', 角色: 角色, 表情: 表情 });
      return '立绘_' + 角色 + '_' + 表情;
    }
    var 名称 = 文(条.名称);
    if (!类 || !名称) return '';
    if (素A && 素A.合成用途) return 素A.合成用途({ 类: 类, 名: 名称 });
    return 类 + '_' + 名称;
  }
  function 规范关联(x) {
    var 原 = Array.isArray(x) ? x : (typeof x === 'string' ? x.split(/[、,，;；]/) : []);
    var 出 = [], 见 = {};
    for (var i = 0; i < 原.length; i++) {
      var s = 文(原[i]);
      if (!s || 见[s]) continue;
      见[s] = true;
      出.push(s);
    }
    return 出;
  }

  /* ---------- 扩展名 / 存储名 / 打包路径 ---------- */
  function 扩展名(文件, 类) {
    var s = 文(文件).split('?')[0].split('#')[0].replace(/\\/g, '/');
    var m = /[.]([A-Za-z0-9]{1,5})$/.exec(s);
    if (m) return m[1].toLowerCase();
    var 类项 = 找类别(类);
    if (类项 && 类项.视频) return 'mp4';
    if (类项 && 类项.图) return 'png';
    return 'mp3';
  }
  function 规范存储名(条) {
    var 用途 = 文(条.用途) || 规范用途(条) || 文(条.名称) || '素材';
    var 素A = 素();
    var 干净 = 素A && 素A.安全名 ? 素A.安全名(用途) : 用途.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_');
    return 干净 + '.' + 扩展名(条.文件, 条.类别);
  }
  function 打包路径(条) {
    if (条.类型 === 'link') return 文(条.文件);
    return 打包目录 + 规范存储名(条);
  }

  /* ---------- 播放参数（10 项；图片/立绘没有播放参数） ---------- */
  function 播放默认(轨道) {
    轨道 = 文(轨道);
    if (轨道 === 'bgm') return { 循环: true, 次数: 1, 间隔: null, 最长: 0, 淡入: 0.8, 淡出: 1.5, 音量: 80, 范围: '到下一次同轨触发', 打断: '替换同轨', 失焦暂停: true, 跨窗恢复: true };
    if (轨道 === 'amb') return { 循环: true, 次数: 1, 间隔: null, 最长: 0, 淡入: 0.5, 淡出: 1, 音量: 60, 范围: '到离开场景', 打断: '叠加', 失焦暂停: true, 跨窗恢复: true };
    if (轨道 === 'sfx') return { 循环: false, 次数: 1, 间隔: { 类型: '固定', 最小: 1, 最大: 1 }, 最长: 15, 淡入: 0, 淡出: 0.3, 音量: 80, 范围: '仅本次', 打断: '忽略重复触发', 失焦暂停: false, 跨窗恢复: false };
    if (轨道 === 'voice') return { 循环: false, 次数: 1, 间隔: null, 最长: 0, 淡入: 0, 淡出: 0, 音量: 90, 范围: '仅本次', 打断: '替换同轨', 失焦暂停: true, 跨窗恢复: false };
    if (轨道 === 'video') return { 循环: false, 次数: 1, 间隔: null, 最长: 0, 淡入: 0.3, 淡出: 0.3, 音量: 80, 范围: '仅本次', 打断: '替换同轨', 失焦暂停: true, 跨窗恢复: false };
    return null;
  }
  function 规范间隔(x) {
    if (x === null || x === undefined || x === '' || x === false) return null;
    if (typeof x === 'number') {
      var 单 = 夹(x, 0, 600);
      return { 类型: '固定', 最小: 单, 最大: 单 };
    }
    if (typeof x !== 'object') return null;
    var 类 = 文(x.类型) === '随机' ? '随机' : '固定';
    var 小 = 夹(x.最小, 0, 600);
    var 大 = 夹(x.最大, 小, 600);
    if (类 !== '随机') return { 类型: '固定', 最小: 小, 最大: 小 };
    return { 类型: '随机', 最小: 小, 最大: 大 };
  }
  function 规范播放(播放, 轨道) {
    var 默 = 播放默认(轨道);
    if (!默) return null;
    var 原 = (播放 && typeof 播放 === 'object') ? 播放 : {};
    return {
      循环: 原.循环 === undefined ? 默.循环 : !!原.循环,
      次数: 夹(原.次数 === undefined ? 默.次数 : 原.次数, 0, 99),
      间隔: 规范间隔(原.间隔 === undefined ? 默.间隔 : 原.间隔),
      最长: 夹(原.最长 === undefined ? 默.最长 : 原.最长, 0, 3600),
      淡入: 夹(原.淡入 === undefined ? 默.淡入 : 原.淡入, 0, 10),
      淡出: 夹(原.淡出 === undefined ? 默.淡出 : 原.淡出, 0, 10),
      音量: 夹(原.音量 === undefined ? 默.音量 : 原.音量, 0, 100),
      范围: 范围表.indexOf(文(原.范围)) >= 0 ? 文(原.范围) : 默.范围,
      打断: 打断表.indexOf(文(原.打断)) >= 0 ? 文(原.打断) : 默.打断,
      失焦暂停: 原.失焦暂停 === undefined ? 默.失焦暂停 : !!原.失焦暂停,
      跨窗恢复: 原.跨窗恢复 === undefined ? 默.跨窗恢复 : !!原.跨窗恢复
    };
  }
  function 播放检查(播放, 轨道) {
    var 默 = 播放默认(轨道);
    if (!默) return { ok: true, 错误: [], 警告: [] };
    var p = 规范播放(播放, 轨道), 错 = [], 警 = [];
    if (!p.循环 && p.次数 === 0) 错.push('循环关着却要「无限次」—— 无限次就是循环，请打开循环或改成有限次数');
    if (p.循环 && p.范围 === '仅本次') 警.push('循环开着但范围是「仅本次」—— 会一直播到换轨，确认这是你要的');
    if (p.循环 && !(p.最长 > 0)) 警.push('循环播放没填「最长时长」—— 建议填一个上限，防止卡死');
    if (!p.循环 && p.次数 > 1 && !p.间隔) 警.push('要响 ' + p.次数 + ' 次但没填间隔 —— 默认按 1 秒播');
    if (p.间隔 && p.间隔.类型 === '随机' && p.间隔.最大 < p.间隔.最小) 错.push('随机间隔的最大值小于最小值');
    return { ok: !错.length, 错误: 错, 警告: 警 };
  }
  function 播放人话(播放, 轨道) {
    var p = 规范播放(播放, 轨道);
    if (!p) return '（图片 / 立绘没有播放参数）';
    var 段 = [];
    if (p.循环) 段.push('循环');
    else 段.push('播 ' + (p.次数 || 1) + ' 次');
    if (!p.循环 && p.次数 > 1 && p.间隔) {
      段.push(p.间隔.类型 === '随机' ? ('间隔随机 ' + p.间隔.最小 + '~' + p.间隔.最大 + ' 秒') : ('间隔 ' + p.间隔.最小 + ' 秒'));
    }
    if (p.最长 > 0) 段.push('最长 ' + p.最长 + ' 秒');
    if (p.淡入) 段.push('淡入 ' + p.淡入 + 's');
    if (p.淡出) 段.push('淡出 ' + p.淡出 + 's');
    段.push('音量 ' + p.音量);
    段.push('范围：' + p.范围);
    if (p.打断 === '叠加') 段.push('可叠加');
    return 段.join('；');
  }

  /* ---------- 触发策略（两层之一：这条素材允许被触发几次） ---------- */
  function 触发默认(类别) {
    if (类别 === 'CG' || 类别 === '音效' || 类别 === '视频') return { 模式: '仅一次', 上限: 1, 冷却: 0, 停止条件: { 类型: '无', 值: '' } };
    return { 模式: '每次出现', 上限: 0, 冷却: 0, 停止条件: { 类型: '无', 值: '' } };
  }
  function 规范触发(触发, 类别) {
    var 默 = 触发默认(类别);
    var 原 = (触发 && typeof 触发 === 'object') ? 触发 : {};
    var 出 = {};
    出.模式 = 触发模式表.indexOf(文(原.模式)) >= 0 ? 文(原.模式) : 默.模式;
    出.上限 = 出.模式 === '仅一次' ? 1 : (出.模式 === '可重复' ? 夹(原.上限 === undefined ? 1 : 原.上限, 1, 99) : 0);
    出.冷却 = 夹(原.冷却, 0, 99);
    var 停 = (原.停止条件 && typeof 原.停止条件 === 'object') ? 原.停止条件 : 默.停止条件;
    出.停止条件 = { 类型: 文(停.类型) || '无', 值: 文(停.值) };
    return 出;
  }
  function 触发检查(触发, 类别) {
    var t = 规范触发(触发, 类别), 错 = [], 警 = [];
    if (t.模式 === '可重复' && !(t.上限 >= 1)) 错.push('「可重复」策略必须给上限 N');
    if (t.模式 === '可重复' && t.上限 >= 99) 警.push('上限 ' + t.上限 + ' 次基本等于不限次数，确认一下');
    if (t.模式 === '每章重置' && !(t.上限 >= 1)) 警.push('「每章重置」建议也填每章上限');
    return { ok: !错.length, 错误: 错, 警告: 警 };
  }
  function 触发变量名(条) {
    var 名 = 文(条 && 条.名称), 出 = {}, t = (条 && 条.触发) || {};
    if (t.模式 === '仅一次') 出.旗 = '旗_' + 名;
    if (t.模式 === '可重复' || t.模式 === '每章重置') {
      出.次数 = '次数_' + 名;
      if (t.冷却 > 0) 出.冷却 = '次数_冷却_' + 名;
    }
    if (条 && 条.类别 === 'CG') 出.解锁CG = '解锁_CG_' + 名;
    return 出;
  }

  /* ---------- 效果层（白名单，时长 0~3000ms） ----------
     G17 · 全卡/逐张 CG 进退场（2026-11-28）
     ------------------------------------------------------------
     · 旧字段 效果.出场 / 时长 / 缓动 / 延迟 原样保留，语义不变；
     · 新字段 效果.进场 / 效果.退场 各自可选，缺省 = 继承全卡默认；
       只要出现，就只覆盖本方向，另一方向和别的 CG 不受影响；
     · 全卡默认在 card.json 根键 CG进退场（同样是进场/退场两份）；
     · “恢复继承”= 删除对应方向键，不在保存时写回任何继承哨兵；
     · 新方向内的效果名用 CG方向效果表，旧效果名仍按 出场表 校验。
     这里只做纯数据规范化，不碰节点转场、UI、样式或播放时机。 */
  function 规范CG方向(原, 方向) {
    if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return null;
    if (原.继承 === true || 原.继承 === '继承' || 原.继承 === '全卡') return null;
    var 退 = 方向 === '退场';
    var 默效 = 退 ? '淡出' : '淡入';
    var 效 = 文(原.效果 !== undefined ? 原.效果 : 原.出场) || 默效;
    if (CG方向效果表.indexOf(效) < 0) 效 = 默效;
    return {
      效果: 效,
      时长: 原.时长 === undefined ? (退 ? CG退场默认时长 : CG进场默认时长) : 夹(原.时长, 0, 3000),
      缓动: 缓动表.indexOf(文(原.缓动)) >= 0 ? 文(原.缓动) : 'ease',
      延迟: 原.延迟 === undefined ? 0 : 夹(原.延迟, 0, 3000)
    };
  }
  function 规范CG默认(原) {
    if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return null;
    var 进 = 规范CG方向(原.进场, '进场');
    var 退 = 规范CG方向(原.退场, '退场');
    if (!进 && !退) return null;
    var 出 = {};
    if (进) 出.进场 = 进;
    if (退) 出.退场 = 退;
    return 出;
  }
  function 解析CG效果(效果, 卡默认) {
    var 旧 = 规范效果(效果);
    var 默 = 规范CG默认(卡默认);
    var 原 = (效果 && typeof 效果 === 'object') ? 效果 : {};
    var 单进 = 规范CG方向(原.进场, '进场');
    var 单退 = 规范CG方向(原.退场, '退场');
    var 进, 退 = null;
    if (单进) { 进 = 单进; 进.来源 = '单张'; }
    else if (默 && 默.进场) { 进 = 深(默.进场); 进.来源 = '全卡'; }
    else { 进 = { 效果: 旧.出场, 时长: 旧.时长, 缓动: 旧.缓动, 延迟: 旧.延迟, 来源: '旧字段' }; }
    if (单退) { 退 = 单退; 退.来源 = '单张'; }
    else if (默 && 默.退场) { 退 = 深(默.退场); 退.来源 = '全卡'; }
    var 出 = { 进场: 进 };
    if (退) 出.退场 = 退;
    return 出;
  }
  function 规范效果(效果) {
    var 原 = (效果 && typeof 效果 === 'object') ? 效果 : {};
    var 出场 = 文(原.出场) || '淡入';
    if (出场表.indexOf(出场) < 0) 出场 = '淡入';
    var 出 = {
      出场: 出场,
      时长: 原.时长 === undefined ? 300 : 夹(原.时长, 0, 3000),
      缓动: 缓动表.indexOf(文(原.缓动)) >= 0 ? 文(原.缓动) : 'ease',
      延迟: 原.延迟 === undefined ? 0 : 夹(原.延迟, 0, 3000)
    };
    var 进 = 规范CG方向(原.进场, '进场');
    var 退 = 规范CG方向(原.退场, '退场');
    if (进) 出.进场 = 进;
    if (退) 出.退场 = 退;
    return 出;
  }
  function 效果检查(效果) {
    var 原 = (效果 && typeof 效果 === 'object') ? 效果 : {};
    var 错 = [], 警 = [];
    if (原.出场 !== undefined && 出场表.indexOf(文(原.出场)) < 0) 警.push('效果名「' + 原.出场 + '」不在白名单里，已回退淡入');
    ['进场', '退场'].forEach(function (方向) {
      var v = 原[方向];
      if (v === undefined || v === null) return;
      if (typeof v !== 'object' || Array.isArray(v)) { 警.push(方向 + '覆盖必须是对象或省略'); return; }
      var 名 = 文(v.效果 !== undefined ? v.效果 : v.出场);
      if (名 && CG方向效果表.indexOf(名) < 0) 警.push(方向 + '效果「' + 名 + '」不在白名单里，已回退' + (方向 === '退场' ? '淡出' : '淡入'));
      ['时长', '延迟'].forEach(function (键) {
        var x = v[键];
        if (x === undefined || x === null || x === '') return;
        var n = 数(x);
        if (n === null || n < 0 || n > 3000) 警.push(方向 + 键 + '应在 0~3000ms');
      });
    });
    return { ok: !错.length, 错误: 错, 警告: 警 };
  }

  /* ---------- 单条规范化 ---------- */
  function 规范图片显示(原) {
    if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return null;
    function 整数(值, 最小, 最大, 默认) {
      return Number.isInteger(值) && 值 >= 最小 && 值 <= 最大 ? 值 : 默认;
    }
    return {
      宽: 整数(原.宽, 1, 4096, null), 高: 整数(原.高, 1, 4096, null),
      适配: 原.适配 === 'cover' ? 'cover' : 'contain',
      焦点X: 整数(原.焦点X, 0, 100, 50), 焦点Y: 整数(原.焦点Y, 0, 100, 50)
    };
  }
  function 图片显示样式(条) {
    if (!条 || (条.轨道 !== 'image' && 条.轨道 !== 'character')) return '';
    var 图 = 规范图片显示(条.图片显示);
    if (!图) return '';
    var 样式 = '';
    if (图.宽 !== null) 样式 += 'width:' + 图.宽 + 'px;';
    if (图.高 !== null) 样式 += 'height:' + 图.高 + 'px;max-height:none;';
    return 样式 + 'object-fit:' + 图.适配 + ';object-position:' + 图.焦点X + '% ' + 图.焦点Y + '%;';
  }
  function 规范条(输入) {
    var 原 = (输入 && typeof 输入 === 'object') ? 输入 : {};
    var 素A = 素();
    var 类 = 文(原.类别 || 原.类);
    var 解 = 解析用途(原.用途 || 原.标签 || '');
    if (!类 && 解) 类 = 解.类;
    var 角色 = 文(原.角色) || (解 && 解.角色) || '';
    var 表情 = 文(原.表情) || (解 && 解.表情) || '';
    if (类 === '立绘') { if (!表情) 表情 = 默认表情 }
    else { 角色 = ''; 表情 = '' }
    var 名称 = 文(原.名称 || 原.显示名);
    if (!名称 && 解) {
      if (解.类 === '立绘') 名称 = 文(解.角色) + '（' + 文(解.表情 || 默认表情) + '）';
      else 名称 = 文(解.名);
    }
    if (!名称 && 类 === '立绘' && 角色) 名称 = 角色 + '（' + (表情 || 默认表情) + '）';
    var 文件 = 文(原.文件 || 原.路径 || 原.链接 || 原.src);
    var 类型原 = 文(原.类型);
    var 类型 = 类型原 === 'link' ? 'link' : (类型原 === 'file' ? 'file' : (是外链(文件) ? 'link' : 'file'));
    var 关联 = 规范关联(原.关联 || 原.关联词条);
    var 体积 = 数(原.体积);
    var 条 = {
      id: 文(原.id),
      code: '',
      名称: 名称,
      类别: 类,
      类型: 类型,
      文件: 文件,
      用途: 文(原.用途 || 原.标签),
      角色: 角色,
      表情: 表情,
      原始文件名: 文(原.原始文件名 || 原.文件名),
      体积: 体积 === null ? 0 : Math.max(0, Math.round(体积)),
      扩展: 文(原.扩展).replace(/^[.]/, '').toLowerCase() || 扩展名(文件, 类),
      哈希: 文(原.哈希 || 原.hash).toLowerCase(),
      适用: 文(原.适用) || (找类别(类) ? 找类别(类).适用 : 'both'),
      轨道: '',
      播放: null,
      触发: null,
      关联: 关联,
      效果: 规范效果(原.效果),
      状态: '',
      说明: 文(原.说明),
      创建: 数(原.创建) || 0,
      更新: 数(原.更新) || 0
    };
    var 码 = 拆短号(原.code || 原.代号 || 原.短号);
    if (码) 条.code = 码.码;
    else 条.code = 文(原.code || 原.代号 || 原.短号);
    条.轨道 = 轨道表.indexOf(文(原.轨道)) >= 0 ? 文(原.轨道) : (找类别(类) ? 找类别(类).轨道 : '');
    if (条.轨道 === 'image' || 条.轨道 === 'character') {
      var 图片 = 规范图片显示(原.图片显示);
      if (图片) 条.图片显示 = 图片;
    }
    条.播放 = 规范播放(原.播放, 条.轨道);
    条.触发 = 规范触发(原.触发, 条.类别);
    条.状态 = (文(原.状态) === 'ok' || 文(原.状态) === '待绑定') ? 文(原.状态) : (条.关联.length ? 'ok' : '待绑定');
    if (原.仅显式引用 === true) 条.仅显式引用 = true;
    if (原.强制随卡发布 === true) 条.强制随卡发布 = true;
    var 库来源 = Array.from(new Set(数组(原.作者素材来源).filter(function (id) {
      return typeof id === 'string' && /^(?:builtin:[a-z0-9_-]+|author:[a-f0-9]{64})$/.test(id);
    })));
    if (库来源.length) 条.作者素材来源 = 库来源;
    var 人物包 = 原.人物素材绑定;
    if (人物包 && /^(?:author|builtin)-person-[a-f0-9]{64}$/.test(文(人物包.包ID)) && 文(人物包.人物ID)) {
      条.人物素材绑定 = { 包ID: 人物包.包ID, 人物ID: 人物包.人物ID };
      if (人物包.备选 === true) 条.人物素材绑定.备选 = true;
    }
    if (!条.用途) 条.用途 = 规范用途(条);
    return 条;
  }

  /* ---------- 本地路径检查（sanitize：禁绝对路径 / 禁 .. / 必须在 media 或 vault/media 下） ---------- */
  function 本地路径错(p) {
    var s = 文(p).replace(/\\/g, '/');
    if (!s) return '没有文件路径';
    if (/^[A-Za-z]:/.test(s) || s.charAt(0) === '/') return '不许用绝对路径：要写工程内相对路径（如 media/xxx.png）';
    if (s.indexOf('..') >= 0) return '路径里不许有 ..（会跑出工程目录）';
    var 段 = s.split('/');
    for (var i = 0; i < 段.length; i++) if (!段[i] || 段[i] === '.') return '路径不干净：' + s;
    if (!/^(media|vault\/media)\//.test(s)) return '文件要放在 media/ 或 vault/media/ 下（现在是「' + s + '」）';
    if (!/[.][A-Za-z0-9]{1,5}$/.test(s)) return '路径没有扩展名：' + s;
    return '';
  }

  /* ---------- 单条校验 ---------- */
  function 校验条(条, 清单, 选项) {
    选项 = 选项 || {};
    var 错 = [], 警 = [];
    var 类项 = 找类别(条.类别);
    if (!类项) 错.push('类别不对：「' + (条.类别 || '(空)') + '」—— 只能是 ' + 类别表.map(function (c) { return c.键 }).join(' / '));
    if (!名称合法(条.名称)) 错.push('名称要 2~40 字，且不能有空格 / 斜杠 / 冒号 / 星问号引号 / 【】 / #（现在是「' + 条.名称 + '」）');
    var 素A = 素();
    if (!素A) 错.push('素材登记.js 没加载 —— 用途标签没法校验');
    else {
      var 解 = 素A.解析用途(条.用途);
      if (!解) 错.push('用途名写法不对：「' + (条.用途 || '') + '」—— 要写成 ' + 素A.写法提示);
      else if (条.类别 && 解.类 !== 条.类别) 错.push('用途名「' + 条.用途 + '」属于「' + 解.类 + '」，与类别「' + 条.类别 + '」不一致');
    }
    if (条.类别 === '立绘' && !条.角色) 错.push('立绘要有角色名');
    if (!拆短号(条.code)) 错.push('代号写法不对：「' + (条.code || '') + '」—— 要 # + 类型字母 + 数字，如 #P21（P=CG；旧卡 #C 仍认）');
    if (!条.id) 错.push('缺少内部 id');
    if (清单 && Array.isArray(清单.条目)) {
      var 忽略 = 文(选项.忽略id);
      for (var i = 0; i < 清单.条目.length; i++) {
        var b = 清单.条目[i];
        if (!b || b.id === 忽略) continue;
        if (b.id === 条.id) 错.push('内部 id 撞了：' + 条.id);
        if (b.code === 条.code) 错.push('代号撞了：' + 条.code + '（代号必须唯一）');
        if (b.名称 === 条.名称) 错.push('名称撞了：' + 条.名称 + '（名称要唯一，重名请改名）');
        if (b.用途 === 条.用途) 错.push('用途名撞了：' + 条.用途);
      }
    }
    if (条.类型 === 'link') {
      if (!/^https?:\/\//i.test(条.文件)) 错.push('链接型必须是 http / https 链接（现在是「' + 条.文件 + '」；javascript: / data: / file: 一律不许）');
    } else {
      var 路错 = 本地路径错(条.文件);
      if (路错) 错.push(路错);
      if (!(条.体积 > 0)) 警.push('体积未知（0）—— 迁移来的老素材常见；补上后总容量才算得准');
      else if (条.体积 > 单文件上限) 错.push('单个文件超过 20MB 上限（' + (Math.round(条.体积 / 1048576 * 10) / 10) + 'MB）');
    }
    if (条.哈希 && !/^[0-9a-f]{8,128}$/.test(条.哈希)) 错.push('哈希要写成 8~128 位十六进制（现在是「' + 条.哈希 + '」）');
    if (轨道表.indexOf(条.轨道) < 0) 错.push('轨道不对：「' + (条.轨道 || '(空)') + '」');
    if (适用表.indexOf(条.适用) < 0) 错.push('适用不对：「' + (条.适用 || '(空)') + '」');
    var p = 播放检查(条.播放, 条.轨道);
    错 = 错.concat(p.错误); 警 = 警.concat(p.警告);
    var t = 触发检查(条.触发, 条.类别);
    错 = 错.concat(t.错误); 警 = 警.concat(t.警告);
    var e = 效果检查(条.效果);
    错 = 错.concat(e.错误); 警 = 警.concat(e.警告);
    return { ok: !错.length, 错误: 错, 警告: 警 };
  }

  /* ---------- 清单规范化 / 序号 / 短号 ---------- */
  function 新清单(现在) {
    return { format: 清单格式, version: 清单版本, 条目: [], 序号: {}, 更新时间: 数(现在) || 0 };
  }
  function 规范序号(原) {
    var 出 = {};
    if (原 && typeof 原 === 'object') {
      for (var k in 原) {
        if (!Object.prototype.hasOwnProperty.call(原, k)) continue;
        var n = 数(原[k]);
        if (n !== null && n >= 0) 出[String(k).toUpperCase()] = Math.floor(n);
      }
    }
    return 出;
  }
  function 新id(清单) {
    var 最大 = 0;
    var 列 = 数组(清单 && 清单.条目);
    for (var i = 0; i < 列.length; i++) {
      var m = /^m([0-9a-z]+)$/.exec(文(列[i].id));
      if (m) 最大 = Math.max(最大, parseInt(m[1], 36) || 0);
    }
    return 'm' + (最大 + 1).toString(36);
  }
  function 下个短号(清单, 类别) {
    var 字母 = 类字母(类别);
    if (!字母) return '';
    var 最大 = 数(清单 && 清单.序号 && 清单.序号[字母]) || 0;
    var 列 = 数组(清单 && 清单.条目);
    for (var i = 0; i < 列.length; i++) {
      var c = 拆短号(列[i].code);
      if (c && c.字母 === 字母) 最大 = Math.max(最大, c.数字);
    }
    return '#' + 字母 + (最大 + 1);
  }
  function 规范Manifest(原始) {
    var 原 = (原始 && typeof 原始 === 'object') ? 原始 : {};
    var 出 = 新清单(原.更新时间);
    出.序号 = 规范序号(原.序号);
    var 列 = Array.isArray(原始) ? 原始 : 数组(原.条目);
    /* 先预扫一遍全部条目的合法短号最大序号与已有 m<n> ID，
       避免前面遇到 #P0 / 空代号时先分配 #P1 导致与后面合法的 #P1 撞号丢图。 */
    var 预id最大 = 0;
    for (var k = 0; k < 列.length; k++) {
      var 预 = 列[k];
      if (!预 || typeof 预 !== 'object') continue;
      var 预码 = 拆短号(预.code !== undefined ? 预.code : (预.代号 !== undefined ? 预.代号 : 预.短号));
      if (预码) 出.序号[预码.字母] = Math.max(出.序号[预码.字母] || 0, 预码.数字);
      var 预m = /^m([0-9a-z]+)$/.exec(文(预.id));
      if (预m) 预id最大 = Math.max(预id最大, parseInt(预m[1], 36) || 0);
    }
    for (var i = 0; i < 列.length; i++) {
      var 条 = 规范条(列[i]);
      if (!条.id) {
        预id最大 += 1;
        条.id = 'm' + 预id最大.toString(36);
      }
      if (!拆短号(条.code)) 条.code = 下个短号(出, 条.类别) || 条.code;
      var c = 拆短号(条.code);
      if (c) 出.序号[c.字母] = Math.max(出.序号[c.字母] || 0, c.数字);
      出.条目.push(条);
    }
    return 出;
  }
  function 原始短号预检(原始) {
    var 列 = Array.isArray(原始) ? 原始 : 数组(原始 && 原始.条目);
    var 错 = [], 警 = [], 见 = {};
    for (var i = 0; i < 列.length; i++) {
      var x = 列[i];
      if (!x || typeof x !== 'object') continue;
      var rawCode = 文(x.code !== undefined ? x.code : (x.代号 !== undefined ? x.代号 : x.短号));
      var 名 = 文(x.名称 || x.name || x.用途 || x.id) || ('第 ' + (i + 1) + ' 条');
      if (rawCode && !拆短号(rawCode)) {
        警.push('原始清单包含非法/0号代号「' + rawCode + '」（' + 名 + '），已按最大序号+1 安全重排（未与已有合法代号撞号）；建议改为 1-based 合法代号');
        continue;
      }
      if (rawCode) {
        var norm = rawCode.toUpperCase();
        if (见[norm]) 错.push('原始清单存在重复代号：' + norm + '（' + 见[norm] + ' 与 ' + 名 + '）');
        else 见[norm] = 名;
      }
    }
    return { ok: !错.length, 错误: 错, 警告: 警 };
  }
  function 规范清单(原始) {
    if (原始 && typeof 原始 === 'object' && !Array.isArray(原始) && 原始.format === 清单格式) return 规范Manifest(原始);
    return 迁移旧登记(原始, {}).清单;
  }
  function 清单JSON(清单) { return JSON.stringify(规范Manifest(清单), null, 2) }
  function 读清单(文本) {
    var s = String(文本 === null || 文本 === undefined ? '' : 文本);
    if (!s.trim()) return { ok: true, 清单: 新清单(), 错误: [], 警告: [], 空: true };
    var 原 = null;
    try { 原 = JSON.parse(s) } catch (e) {
      return { ok: false, 清单: 新清单(), 错误: ['manifest 不是合法 JSON：' + e.message], 警告: [] };
    }
    var 清 = 规范清单(原);
    var 校 = 清单校验(清);
    return { ok: 校.ok, 清单: 清, 错误: 校.错误, 警告: 校.警告 };
  }

  /* ---------- 清单校验 ---------- */
  function 短号检查(清单) {
    var 清 = 规范Manifest(清单);
    var 错 = [], 警 = [], 见 = {}, 最大 = {};
    for (var i = 0; i < 清.条目.length; i++) {
      var 条 = 清.条目[i];
      var c = 拆短号(条.code);
      if (!c) { 错.push('代号写法不对：「' + (条.code || '(空)') + '」（' + (条.名称 || 条.id) + '）'); continue; }
      if (见[条.code]) 错.push('代号重复：' + 条.code);
      见[条.code] = true;
      var 字母 = 类字母(条.类别);
      /* 旧 #C 兼容盘点③（task-23）：`c.键` 在 拆短号 的返回值里不存在，
         所以这个「CG + C」豁免永远不成立 —— #C 条目会在下面报一条黄。
         本次只标注、保留原行为（保守）；确认无 #C 数据后可删掉这半句。 */
      if (字母 && c.字母 !== 字母 && !(c.键 === 'CG' && 字母 === 'C')) 警.push('代号 ' + 条.code + ' 的类型字母与类别「' + 条.类别 + '」不一致（代号冻结，不自动改）');
      最大[c.字母] = Math.max(最大[c.字母] || 0, c.数字);
    }
    return { ok: !错.length, 错误: 错, 警告: 警, 最大: 最大 };
  }
  function 清单校验(清单, 选项) {
    选项 = 选项 || {};
    var 原 = 清单;
    var 清 = 规范Manifest(原);
    var 错 = [], 警 = [];
    if (!(原 && typeof 原 === 'object' && 原.format === 清单格式) && 原 !== undefined) 警.push('这不是 manifest 格式（' + ((原 && 原.format) || '无 format') + '），已按 manifest 规范化后再校验');
    var 总 = 0;
    for (var i = 0; i < 清.条目.length; i++) {
      var 条 = 清.条目[i];
      总 += 条.体积 || 0;
      var 校 = 校验条(条, 清, { 忽略id: 条.id });
      for (var j = 0; j < 校.错误.length; j++) 错.push('第 ' + (i + 1) + ' 条（' + (条.名称 || 条.id) + '）：' + 校.错误[j]);
      for (var k = 0; k < 校.警告.length; k++) 警.push('第 ' + (i + 1) + ' 条（' + (条.名称 || 条.id) + '）：' + 校.警告[k]);
    }
    if (总 > 总量上限) 错.push('整卡媒体总量 ' + (总 / 1048576).toFixed(1) + 'MB 超过 512MB 上限');
    var 码 = 短号检查(清);
    错 = 错.concat(码.错误); 警 = 警.concat(码.警告);
    return {
      ok: !错.length, 错误: 错, 警告: 警,
      汇总: { 条数: 清.条目.length, 总字节: 总, 总MB: Math.round(总 / 1048576 * 10) / 10, 单文件上限: 单文件上限, 总量上限: 总量上限 }
    };
  }
  function 清单统计(清单) {
    var 清 = 规范Manifest(清单);
    var 出 = { 条数: 清.条目.length, 总字节: 0, 总MB: 0, 待绑定: 0, 链接: 0, 按类别: {} };
    for (var i = 0; i < 类别表.length; i++) 出.按类别[类别表[i].键] = 0;
    for (var j = 0; j < 清.条目.length; j++) {
      var b = 清.条目[j];
      出.总字节 += b.体积 || 0;
      if (b.状态 === '待绑定') 出.待绑定++;
      if (b.类型 === 'link') 出.链接++;
      出.按类别[b.类别] = (出.按类别[b.类别] || 0) + 1;
    }
    出.总MB = Math.round(出.总字节 / 1048576 * 10) / 10;
    return 出;
  }

  /* ---------- 查重（哈希 + 文件名 + 名称） ---------- */
  function 查重(清单, 条) {
    var 清 = 规范Manifest(清单);
    var 哈 = 文(条.哈希).toLowerCase();
    var 址 = 文(条.文件);
    var 同内容 = [];
    for (var i = 0; i < 清.条目.length; i++) {
      var b = 清.条目[i];
      var 同 = false;
      if (哈 && 文(b.哈希).toLowerCase() === 哈) 同 = true;
      else if (址 && 文(b.文件) === 址 && b.类型 === 条.类型) 同 = true;
      if (同) 同内容.push(b);
    }
    if (同内容.length) {
      for (var j = 0; j < 同内容.length; j++) {
        if (同内容[j].名称 === 条.名称) {
          return { 结果: '复用', 命中: 同内容[j], 说明: '同名同内容：直接复用已有素材「' + 同内容[j].名称 + '」（' + 同内容[j].code + '）' };
        }
      }
      return { 结果: '可复用', 命中们: 同内容, 说明: '内容相同、名字不同：已有「' + 同内容[0].名称 + '」（' + 同内容[0].code + '），可复用同一个文件' };
    }
    for (var k = 0; k < 清.条目.length; k++) {
      if (清.条目[k].名称 === 条.名称) {
        return { 结果: '拒绝', 命中: 清.条目[k], 说明: '同名不同内容：「' + 条.名称 + '」已经有一条（' + 清.条目[k].code + '，' + 清.条目[k].文件 + '）—— 换名字，或者先删旧的' };
      }
    }
    return { 结果: '无' };
  }

  /* ---------- CRUD ---------- */
  function 新增媒体(清单, 项, 选项) {
    选项 = 选项 || {};
    var 基 = 规范Manifest(清单);
    var 条 = 规范条(项);
    var 现在 = 数(选项.现在);
    if (!条.id) 条.id = 新id(基);
    if (!拆短号(条.code)) 条.code = 下个短号(基, 条.类别) || 条.code;
    if (!条.创建) 条.创建 = 现在 === null ? 0 : 现在;
    条.更新 = 现在 === null ? 0 : 现在;
    条.状态 = 条.关联.length ? 'ok' : '待绑定';
    var 重 = 查重(基, 条);
    if (重.结果 === '拒绝') return { ok: false, 清单: 基, 错误: [重.说明], 查重: 重 };
    if (重.结果 === '复用') return { ok: true, 清单: 基, 条目: 重.命中, 复用: true, 警告: [重.说明], 查重: 重 };
    var 校 = 校验条(条, 基, {});
    if (!校.ok) return { ok: false, 清单: 基, 错误: 校.错误, 警告: 校.警告 };
    基.条目.push(条);
    var 码 = 拆短号(条.code);
    if (码) 基.序号[码.字母] = Math.max(基.序号[码.字母] || 0, 码.数字);
    if (现在 !== null) 基.更新时间 = 现在;
    var 警 = [];
    if (重.结果 === '可复用') 警.push(重.说明);
    if (!条.关联.length) 警.push('还没关联词条 / 触发点 —— 先放这儿，之后去导图绑定');
    for (var i = 0; i < 校.警告.length; i++) 警.push(校.警告[i]);
    return { ok: true, 清单: 基, 条目: 条, 警告: 警, 查重: 重 };
  }
  function 下标(清单, 键) {
    var 清 = 规范Manifest(清单);
    var s = 文(键);
    if (!s) return -1;
    var c = 拆短号(s);
    for (var i = 0; i < 清.条目.length; i++) {
      var b = 清.条目[i];
      if (b.id === s || b.名称 === s || b.用途 === s) return i;
      if (c && b.code === c.码) return i;
    }
    return -1;
  }
  function 查媒体(清单, 键) {
    var 清 = 规范Manifest(清单);
    var i = 下标(清, 键);
    return i < 0 ? null : 清.条目[i];
  }
  function 改媒体(清单, 键, 补丁, 选项) {
    选项 = 选项 || {};
    var 基 = 规范Manifest(清单);
    var i = 下标(基, 键);
    if (i < 0) return { ok: false, 清单: 基, 错误: ['没有这条素材：' + 键] };
    var 旧 = 基.条目[i];
    var 原 = (补丁 && typeof 补丁 === 'object') ? 补丁 : {};
    if (原.code !== undefined) {
      var 新码 = 拆短号(原.code);
      if (!新码 || 新码.码 !== 旧.code) return { ok: false, 清单: 基, 错误: ['代号冻结：' + 旧.code + ' 不能改（改名 / 换文件 / 换链接都不动代号）'] };
    }
    if (原.id !== undefined && 文(原.id) !== 旧.id) return { ok: false, 清单: 基, 错误: ['内部 id 不能改：' + 旧.id] };
    var 合 = {};
    for (var k in 旧) if (Object.prototype.hasOwnProperty.call(旧, k)) 合[k] = 旧[k];
    for (var k2 in 原) if (Object.prototype.hasOwnProperty.call(原, k2)) 合[k2] = 原[k2];
    var 新条 = 规范条(合);
    新条.id = 旧.id;
    新条.code = 旧.code;
    新条.创建 = 旧.创建 || 新条.创建;
    新条.更新 = 数(选项.现在) === null ? 0 : 数(选项.现在);
    if (原.用途 === undefined && 规范用途(新条) !== 规范用途(旧)) 新条.用途 = 规范用途(新条) || 新条.用途;
    if (原.状态 === undefined) 新条.状态 = 新条.关联.length ? 'ok' : '待绑定';
    var 校 = 校验条(新条, 基, { 忽略id: 旧.id });
    if (!校.ok) return { ok: false, 清单: 基, 错误: 校.错误, 警告: 校.警告 };
    var 改了 = [];
    for (var k3 in 新条) {
      if (!Object.prototype.hasOwnProperty.call(新条, k3)) continue;
      if (JSON.stringify(旧[k3]) !== JSON.stringify(新条[k3])) 改了.push(k3);
    }
    基.条目[i] = 新条;
    if (新条.更新) 基.更新时间 = 新条.更新;
    return { ok: true, 清单: 基, 条目: 新条, 改了: 改了, 警告: 校.警告 };
  }
  function 删媒体(清单, 键) {
    var 基 = 规范Manifest(清单);
    var i = 下标(基, 键);
    if (i < 0) return { ok: false, 清单: 基, 错误: ['没有这条素材：' + 键] };
    var 条 = 基.条目[i];
    基.条目.splice(i, 1);
    return {
      ok: true, 清单: 基, 条目: 条, 删了: 条.code,
      要清理: { 关联词条: 条.关联.slice(), 占位代号: 条.code, 说明: 'P1/P4 的保存流水线负责清理正则与词条里的引用；P0 只报告' }
    };
  }

  /* ---------- 旧登记迁移（dry-run：只算不写，幂等） ---------- */
  function 文件名茎(文件) {
    var s = 文(文件).split('?')[0].split('#')[0].replace(/\\/g, '/');
    s = s.slice(s.lastIndexOf('/') + 1);
    var i = s.lastIndexOf('.');
    if (i > 0) s = s.slice(0, i);
    s = s.replace(/^[0-9a-z]{6,10}-/i, '');
    return 名称清洗(s);
  }
  function 迁移旧登记(旧, 选项) {
    选项 = 选项 || {};
    var 现在 = 数(选项.现在) === null ? 0 : 数(选项.现在);
    var 报 = {
      来源: [], 读到: 0, 迁移: 0, 复用: 0, 跳过: [], 冲突: [], 短号: [],
      警告: [], 已有格式: false, 总字节: 0
    };
    var 原 = (旧 && typeof 旧 === 'object') ? 旧 : {};
    if (原.format === 清单格式) {
      报.已有格式 = true;
      var 清0 = 规范Manifest(原);
      报.来源.push('manifest（已是新格式，无需迁移）');
      报.读到 = 清0.条目.length;
      报.迁移 = 清0.条目.length;
      return { 清单: 清0, 报告: 报 };
    }
    var 源 = [];
    if (Array.isArray(旧)) { 报.来源.push('裸条目数组'); 源 = 源.concat(旧) }
    else if (Array.isArray(原.条目)) { 报.来源.push(文(原.format) || '旧素材登记表'); 源 = 源.concat(原.条目) }
    if (Array.isArray(选项.素材插入) && 选项.素材插入.length) { 报.来源.push('美化页插入记录'); 源 = 源.concat(选项.素材插入) }
    if (Array.isArray(选项.待绑定素材) && 选项.待绑定素材.length) { 报.来源.push('待绑定素材'); 源 = 源.concat(选项.待绑定素材) }
    报.读到 = 源.length;
    var 清 = 新清单(现在);
    var 见过 = {};
    for (var i = 0; i < 源.length; i++) {
      var 源条 = 源[i];
      if (typeof 源条 === 'string') 源条 = { 用途: 源条 };
      if (!源条 || typeof 源条 !== 'object') { 报.跳过.push({ 原: String(源条), 原因: '不是对象' }); continue }
      var 用途 = 文(源条.用途 || 源条.标签 || 源条.名称 || 源条.文件名);
      var 类 = 文(源条.类 || 源条.类别);
      var 文件 = 文(源条.文件 || 源条.路径 || 源条.src || 源条.链接);
      if (!用途 && !文件) { 报.跳过.push({ 原: '（空条目）', 原因: '没有用途也没有文件' }); continue }
      if (!文件) { 报.跳过.push({ 原: 用途, 原因: '没有文件路径（先补文件再迁移）' }); continue }
      var 转移 = { 文件: 文件, 类型: 是外链(文件) ? 'link' : 'file', 说明: 文(源条.说明), 关联: 规范关联(源条.关联) };
      var 解 = 解析用途(用途);
      if (解) {
        转移.类别 = 解.类; 转移.用途 = 用途; 转移.角色 = 解.角色 || ''; 转移.表情 = 解.表情 || '';
        if (解.类 === '立绘') 转移.名称 = 文(解.角色) + '（' + 文(解.表情 || 默认表情) + '）';
        else 转移.名称 = 文(解.名);
      } else if (类) {
        转移.类别 = 类;
        var 名源 = 源条.原始文件名 || 源条.文件名 || 文件;
        if (类 === '立绘') {
          转移.角色 = 文(源条.绑定 || 源条.角色) || 文件名茎(名源);
          转移.表情 = 文(源条.表情) || 默认表情;
          转移.名称 = 转移.角色 + '（' + 转移.表情 + '）';
        } else {
          转移.名称 = 文件名茎(名源);
        }
        报.警告.push('用途写法不对，已按文件名兜底：「' + 用途 + '」→ ' + 转移.名称);
      } else {
        报.跳过.push({ 原: 用途 || 文件, 原因: '认不出类别（用途写法不对，也没有类别字段）' });
        continue;
      }
      var 键 = 转移.类别 + '|' + (转移.用途 || 转移.名称);
      if (见过[键]) { 报.冲突.push({ 原: 用途 || 转移.名称, 原因: '同一用途出现多次，只迁移第一条' }); continue }
      见过[键] = true;
      var r = 新增媒体(清, 转移, { 现在: 现在 });
      if (!r.ok) { 报.跳过.push({ 原: 用途 || 转移.名称, 原因: r.错误.join('；') }); continue }
      if (r.复用) { 报.复用++; 报.冲突.push({ 原: 转移.名称, 原因: '内容与已有素材相同，复用 ' + r.条目.code }); continue }
      清 = r.清单;
      报.迁移++;
      报.短号.push({ 用途: r.条目.用途, code: r.条目.code });
      if (!(r.条目.体积 > 0)) 报.警告.push('体积未知：' + r.条目.名称 + '（' + r.条目.code + '）');
      报.总字节 += r.条目.体积 || 0;
    }
    if (现在) 清.更新时间 = 现在;
    return { 清单: 清, 报告: 报 };
  }

  /* ---------- 派生重建（证明 manifest 是唯一真源；老编译链只认旧登记表） ---------- */
  function 导出旧登记(清单) {
    var 清 = 规范Manifest(清单);
    var 条 = [];
    for (var i = 0; i < 清.条目.length; i++) {
      var b = 清.条目[i];
      条.push({ 用途: b.用途, 文件: b.文件, 说明: b.说明 });
    }
    return { format: 旧格式, version: 1, 条目: 条 };
  }
  function 重建派生(清单) {
    var 清 = 规范Manifest(清单);
    var 旧 = 导出旧登记(清);
    var 出 = { 清单: 清, 旧登记: 旧, 素材清单: null, 素材文件: [], 计数: null, 说明: '' };
    var 素A = 素();
    if (!素A) { 出.说明 = '素材登记.js 没加载，派生没算（P0 只需要 manifest 本身）'; return 出 }
    try {
      出.素材清单 = 素A.素材清单(旧);
      出.素材文件 = 素A.素材文件(旧);
      出.计数 = 素A.计数(旧);
    } catch (e) {
      出.说明 = '派生失败：' + ((e && e.message) || String(e));
    }
    return 出;
  }

  /* ---------- 自定义包的基础玩法（T28） ----------
     自定义包在卡上的实际保存形状是：
       `战斗模组.包` = 自定义 id，`包覆盖` = 实际规则包，`自定义包[]` = 草稿。
     草稿里的 `基于` 是作者复制/登记时已有的玩法（作品组合已按它判兼容）。
     素材范围只读这一条事实，沿用既有范围键；不新增 `custom:<id>`，
     不迁移、不改登记、不读外部文件。

     只有包 id 在卡上唯一匹配时才采用：
       · 同一 id 多份（冲突）→ 返回未知，按原判据拒绝，不猜；
       · `基于` 缺失 → 保持原 `模式` 判据（旧卡没有这个字段）；
       · `基于` 认不出 → 返回未知，不用 `模式` 兜底。 */
  function 基础模式(基) {
    var s = 文(基).toLowerCase();
    if (!s) return '';
    /* 这些是现有包/模式已经用过的稳定叫法，不是新协议：
       `战斗模组库.js` 的 id/包id、`模式选择.js` 的 id、
       `data/cultivation/battle-pack.json` 的 id、`data/generic/世界定义.json` 的 id。 */
    if (s === 'pokemon' || s === 'pokemon-official' || s === '宝可梦' ||
        s === 'battle-pack.pokemon.json' || s === 'battle-pack.pokemon') return 'pokemon';
    if (s === 'cultivation' || s === 'xiuxian_five_elements' || s === '修仙' ||
        s === 'battle-pack.cultivation.json' || s === 'battle-pack.cultivation') return 'cultivation';
    if (s === 'generic' || s === 'generic_default' || s === '通用' || s === '通用战斗') return 'generic';
    return '';
  }

  function 自定义基础玩法(模组) {
    var 包ID = 文(模组 && 模组.包);
    if (!包ID) return null;
    var 列表 = 数组(模组 && 模组.自定义包);
    var 命中 = null;
    for (var i = 0; i < 列表.length; i++) {
      var 条 = 列表[i];
      if (!条 || typeof 条 !== 'object') continue;
      if (文(条.id) !== 包ID) continue;
      if (命中) return { 未知: true };
      命中 = 条;
    }
    if (!命中) return null;
    var 基 = 文(命中.基于) || 文(命中.包 && 命中.包.基于);
    if (!基) return null;
    var 模式 = 基础模式(基);
    return 模式 ? { 模式: 模式 } : { 未知: true };
  }

  /* ---------- 卡类型过滤 ---------- */
  function 素材范围(卡类型, 模组) {
    var 不支持 = '不支持的呈现/玩法组合';
    var 卡 = 卡类型 === 'pokemon' ? 'pokemon' : 卡型值(卡类型 || 'normal');
    if (!卡) return 不支持;
    var 判据 = 根.战斗模组判据;
    var 运行 = 模组 && 模组.启用 !== false && (!判据 || 判据.有战斗模组({战斗模组:模组}));
    var 世模 = 运行 ? 判据?.世界战斗模式(模组) : undefined;
    var 模式 = 运行 ? 文(世模 ?? 模组.模式) : '';
    /* 世界没写模式时，自定义包按卡上实际保存的 `基于` 取基础玩法。
       世界已写模式时保持原优先级；未知基类不拿 `模式` 兜底。 */
    if (运行 && !文(世模)) {
      var 基 = 自定义基础玩法(模组);
      if (基 && 基.未知) return 不支持;
      if (基 && 基.模式) 模式 = 基.模式;
    }
    if (模式 === 'pokemon' || 模式 === '宝可梦') return 卡 === 'galgame' ? 不支持 : 'pokemon/pokemon';
    if (卡 === 'pokemon') return 不支持;
    if (模式 === 'cultivation' || 模式 === '修仙') return 卡 + '/cultivation';
    if (模式 === 'generic' || 模式 === '通用') return (卡 === 'normal' || 卡 === 'galgame') ? 卡 + '/generic' : 不支持;
    return 模式 ? 不支持 : (卡 + '/none');
  }

  function 原生角色素材范围(卡类型, 模组) {
    var 范围 = 素材范围(卡类型, 模组);
    // 首胜 OP 可在作者填入战斗队伍或规则包之前登记。
    if (范围 === 'normal/none' && 模组?.启用 !== false && ['pokemon','宝可梦'].includes(模组?.模式)) return 'pokemon/pokemon';
    return 范围;
  }

  function 媒体适合当前卡(条或适用, 卡类型) {
    var 适 = 文(typeof 条或适用 === 'string' ? 条或适用 : (条或适用 && 条或适用.适用)) || 'both';
    var 范围 = 文(卡类型);
    if (!适用表.includes(适)) return false;
    if (!范围) return true;
    if (适 === 范围) return true;
    if (范围.includes('/') && !适用表.includes(范围)) return false;
    var 卡 = 卡型值(范围.split('/')[0]);
    // 旧调用方的自由文本卡型表示不筛选。专用组合必须给出完整范围。
    if (!卡 && !范围.includes('/')) return !['both','pokemon','宝可梦'].includes(范围);
    return !!卡 && (适 === 'both' || 适 === 卡);
  }

  /* ------------------------------------------------------------
     已绑定 = manifest 的 关联 里有词条（和 素材库.js / 演出素材.js 同一条判据）
     ------------------------------------------------------------ */
  function 已绑(条) { return !!(条 && Array.isArray(条.关联) && 条.关联.length) }

  /* ============================================================
     P25 task-21 · 普通卡状态栏素材（2026-10-18）
     ------------------------------------------------------------
     普通卡没有立绘槽位，但状态栏仍要：
       ① 头像 / 名字样式（当前说话人 → manifest.chars 的立绘，或模板指定的媒体代号）
       ② CG / 背景插入（【场景】/【界面】）
       ③ 音频播放（【界面】的 bgm / ambient / sfx）
     文件型进前端（assets/media），链接型只走正则。
     「素材适用」在编译时按卡型过滤（manifest 条目 适用 = galgame / normal / both）。
     ============================================================ */

  /** 卡型归一：认 galgame / normal；其它 = 不过滤（老调用方一个字节都不变） */
  function 卡型值(x) {
    var s = 文(x);
    if (s === 'galgame') return 'galgame';
    if (s === 'normal' || s === '普通卡' || s === '普通') return 'normal';
    return '';
  }

  /**
   * 前端媒体表：把 manifest 里「已绑定 + 适用当前卡型」的条目转成页面 manifest 形状。
   * 路径相对 assets/（如 media/CG_雨夜.png），和 打包路径() 同一口径；
   * 链接型原样给网址（页面不打包它）。
   * 页面把它并进 assets/manifest.json 的那份清单：chars / scene / cg / audio / video。
   *
   * G17（2026-11-28）第三个参数 卡默认 可选：
   *   · 传 card.json 根键 CG进退场；只影响 CG 的附加数据；
   *   · 原有 cg[名] 仍是字符串路径，绝不改成对象（旧页面/旧编译链照旧读）；
   *   · 有新默认或单张覆盖时才补出 CG进退场 / cg效果，老卡无新字段时字节不变；
   *   · 单张覆盖沿用媒体项现有 效果 字段，缺一个方向就继承全卡。
   */
  function 换装表情(表情) {
    var 匹配 = /^换装·((?:约会装|日常装|睡衣|泳衣)(?:·[^·\r\n]{1,20})?)·([^·\r\n]+)$/.exec(文(表情));
    var 接口 = 素();
    return 匹配 && 接口?.Gal立绘表情?.includes(接口.规范Gal立绘表情(匹配[2])) ? 匹配 : null;
  }

  function 有Gal换装素材(清单, 范围, 本地可用) {
    var 角色套数 = new Map();
    for (var 条 of 规范清单(清单).条目) {
      if (条.类别 !== '立绘' || !条.角色 || !已绑(条) || !媒体适合当前卡(条, 范围)) continue;
      if (!条.文件 || (条.类型 !== 'link' && !本地可用(条.文件))) continue;
      var 装 = 换装表情(条.表情);
      if (!装 && 条.表情.startsWith('换装·')) continue;
      if (!角色套数.has(条.角色)) 角色套数.set(条.角色, new Set());
      var 套装 = 角色套数.get(条.角色);
      套装.add(装 ? 装[1] : '校服');
      if (套装.size > 1) return true;
    }
    return false;
  }

  function 前端媒体表(清单, 卡型, 卡默认, 发布) {
    var 清 = 规范清单(清单);
    var 默认 = 规范CG默认(卡默认);
    var 出 = {
      base: 'assets/',
      codes: {},
      chars: {}, scene: {}, cg: {},
      audio: { bgm: {}, ambient: {}, sfx: {}, voice: {} },
      video: {}
    };
    if (默认) 出.CG进退场 = 默认;
    for (var i = 0; i < 清.条目.length; i++) {
      var 条 = 清.条目[i];
      if (发布 ? !发布.代号.includes(条.code) : !已绑(条)) continue;
      if (!媒体适合当前卡(条, 卡型)) continue;
      var 路 = '';
      try { 路 = (条.类型 === 'link') ? 文(条.文件) : 打包路径(条).replace(/^assets[\/]/, '') } catch (e) { continue }
      if (!路) continue;
      if (条.code) 出.codes[条.code] = 路;
      var 名 = 文(条.名称) || 文(条.用途) || 条.code;
      var 类 = 文(条.类别);
      if (条.图片显示) {
        if (!出.图片绑定) 出.图片绑定 = [];
        出.图片绑定.push({码:条.code, 路:路, 类别:类, 名称:名, 角色:条.角色, 表情:条.表情, 显示:条.图片显示});
      }
      if (类 === 'CG') {
        出.cg[名] = 路;
        var 效 = 条.效果 || {};
        if (默认 || 效.进场 !== undefined || 效.退场 !== undefined) {
          if (!出.cg效果) 出.cg效果 = {};
          出.cg效果[名] = 解析CG效果(效, 默认);
        }
      }
      else if (类 === '背景') 出.scene[名] = 路;
      else if (类 === '立绘' && 文(条.角色) && !条.人物素材绑定?.备选) {
        var 角 = 条.人物素材绑定 && 发布?.人物名 ? 发布.人物名[条.人物素材绑定.人物ID] : 文(条.角色);
        if (!角) continue;
        var 情 = 文(条.表情) || 默认表情;
        if (!出.chars[角]) 出.chars[角] = { base: '', 表情: {} };
        var 组 = 出.chars[角], 装 = 换装表情(情);
        if (装) {
          if (!组.服装) 组.服装 = {};
          if (!组.服装[装[1]]) 组.服装[装[1]] = { base: '', 表情: {} };
          组 = 组.服装[装[1]];
          情 = 装[2];
        }
        if (!组.表情[情]) 组.表情[情] = 路;
        if (情 === 默认表情 && !组.base) 组.base = 路;
      } else if (类 === '视频') 出.video[名] = 路;
      else if (类 === 'BGM' || 类 === '环境音' || 类 === '音效' || 类 === '语音') {
        var 轨 = 文(条.轨道) || (类 === 'BGM' ? 'bgm' : (类 === '环境音' ? 'amb' : (类 === '音效' ? 'sfx' : 'voice')));
        if (!出.audio[轨]) 出.audio[轨] = {};
        出.audio[轨][名] = 路;
      }
    }
    /* 立绘没有「平静」那张时，base 用第一张表情兜底（和页面 立绘图() 的兜底一致） */
    for (var 角2 in 出.chars) {
      if (!Object.prototype.hasOwnProperty.call(出.chars, 角2)) continue;
      var c = 出.chars[角2];
      if (!c.base) { var ks = Object.keys(c.表情); if (ks.length) c.base = c.表情[ks[0]] }
      for (var 组 of Object.values(c.服装 || {})) {
        if (!组.base) 组.base = Object.values(组.表情)[0] || '';
      }
    }
    return 出;
  }

  /* ============================================================
     普通卡对话格式正则（设计 §八.2）
     ------------------------------------------------------------
     普通卡不走前端页时，AI 回复里的 <say>/<narrate>/<choice> 由正则渲染：
       <say who="X" mood="Y">台词</say> → 名字 + 台词（mood 只进 data-mood，不上屏）
       <narrate>…</narrate> → 旁白行
       <choice>…</choice>   → 选项按钮
     规矩：
       · 只给普通卡生成（galgame 页面自己解析标签，重复替换会把标签变成源码）
       · 支持大小写 / 全角尖括号 / 全角引号；属性顺序随意
       · who / mood 缺一个 → 整条不匹配、原文不动（设计 §八.3 错误处理）
       · 规则只作用一次：替换结果里不再含 <say>/<narrate>/<choice>
     ============================================================ */

  /* 素材名称可随工程内的绑定修改。短号仍是显示时使用的身份。 */
  function 卡内词典(清单, 范围) {
    return 规范清单(清单).条目.filter(function (条) {
      return 已绑(条) && 媒体适合当前卡(条, 范围) &&
        ['立绘', '背景', 'CG'].indexOf(条.类别) >= 0 && !!拆短号(条.code) &&
        !(条.类别 === '立绘' && 换装表情(条.表情));
    }).map(function (条) {
      return {
        类别: 条.类别, 名称: 条.名称, 代号: 条.code, 关联: 条.关联.slice(),
        角色: 条.角色 || (条.类别 === '立绘' && 条.关联.length === 1 ? 条.关联[0] : ''),
        表情: 条.类别 === '立绘' ? (条.表情 || 默认表情) : '',
        用途: 条.用途, id: 条.id
      };
    });
  }

  function 素材词典行(类, 词条们) {
    return 词条们.filter(function (项) { return 项.类别 === 类 }).map(function (项) {
      var 名 = 文(项.名称).replace(/[\r\n<>%]/g, ' ').trim();
      return (名 || 项.代号) + ' ' + 项.代号;
    }).join('、');
  }

  function 词典分配(词典, 图) {
    var 出 = Object.create(null);
    for (var 节 of 数组(图 && 图.节点)) {
      if (!节) continue;
      var id = 文(节.id);
      if (!id) continue;
      var 角 = 数组(节.人物).map(function (人) { return 文(typeof 人 === 'string' ? 人 : 人 && 人.角色) }).filter(Boolean);
      var 场景 = 文(节.场景);
      var 演 = 数组(节.演出).filter(function (项) { return 项 && 项.类型 === 'CG' && ['剧情中', '两者'].indexOf(文(项.时机)) >= 0 });
      var CG = 词典.filter(function (项) {
        if (项.类别 !== 'CG') return false;
        if (项.关联.indexOf(id) >= 0 || 项.关联.indexOf(文(节.标题)) >= 0) return true;
        return 演.some(function (演出) {
          return [演出.值, 演出.素材, 演出.代号, 演出.code].some(function (值) {
            var 键 = 文(值);
            return !!键 && (键 === 项.代号 || 键 === 项.id ||
              ((键 === 项.名称 || 键 === 项.用途) && 词典.filter(function (候选) {
                return 候选.类别 === 'CG' && (候选.名称 === 键 || 候选.用途 === 键);
              }).length === 1));
          });
        });
      });
      出[id] = { 场景: 场景, 人物: 角, 来信: 节.支线?.主动联系?.启用 === true, 状态变量: 文(节.状态变量) || ('事件_' + 文(节.标题) + '_状态'), CG: 素材词典行('CG', CG.slice(0, 8)), CG项: CG };
    }
    return 出;
  }

  function 事件CG门控(分配, 信号定义, 目标短号) {
    return Object.entries(分配).flatMap(function (项) {
      var 节 = 项[0], 规 = 项[1];
      return 数组(规.CG项).filter(function (cg) { return !目标短号?.includes(cg.代号); }).map(function (cg) {
        return { 节点: 节, 状态变量: 规.状态变量, 信号: !!(信号定义 && Object.prototype.hasOwnProperty.call(信号定义, 节)),
          来信: 规.来信, 代号: cg.代号, 名称: cg.名称, 用途: cg.用途 };
      });
    });
  }

  function 卡内地点(配置) {
    if (!配置?.启用) return [];
    var 登记 = 数组(配置.地点);
    function 可提示(值) {
      return /[\u3400-\u9fff]/.test(值) && !/[/\\<>%\r\n]/.test(值) &&
        登记.filter(function (p) { return p && (文(p.名称) === 值 || 数组(p.别名).map(文).indexOf(值) >= 0); }).length === 1;
    }
    return 登记.filter(function (p) { return p && p.禁用 !== true && p.自动 !== false; }).map(function (p) {
      var 名 = 文(p.名称), 别名 = (p.匹配 || 配置.地点匹配默认) === '精确匹配' ? [] : 数组(p.别名).map(文).filter(可提示);
      if (!可提示(名)) 名 = 别名.shift() || '';
      return { id: 文(p.id), 名: 名, 精确: (p.匹配 || 配置.地点匹配默认) === '精确匹配', 别名: Array.from(new Set(别名)).filter(function (a) { return a !== 名; }) };
    }).filter(function (p) { return p.名; });
  }

  function 演出格式节(词典标题, 本卡地点, 能力) {
    var 配 = 能力 || {};
    var 自动背景 = 配.自动背景 !== false, 立绘 = 配.立绘 !== false, CG = 配.CG !== false;
    var 有地点 = 数组(本卡地点).length > 0;
    return [
      '### 演出素材',
      '只写本轮实际发生的变化。',
      词典标题 ? ('核对' + (有地点 ? '当前地点或场景 CG' : '当前场景 CG') + '时读「' + 词典标题 + '」。' + (有地点 ? '地点命名沿用公共格式。' : '')) : '',
      立绘 ? '全员确实退场才写【界面】{"立绘":null}。有专属表情提示可用登记原词。' : '',
      自动背景 ? '天气或时段实际变化才写入【界面】的已发生，例如【界面】{"已发生":{"天气":["小雨"]}}。' : '',
      CG ? '演到获准画面才将提示短号填入【界面】的 cg。' : '',
      (立绘 || 自动背景 || CG) ? '同处先【界面】后【场景】。' : ''
    ].filter(Boolean).join('\n');
  }

  function 演出范围正文(词典, 分配, 信号定义, 词典提示已批准CG, 内容, 本卡地点) {
    var 现场 = '<% try { var 现场 = JSON.parse(getvar("_演出素材现场") || "{}"); if (现场.版本 === 1 && 现场.节点 === getvar("当前节点")) { %>';
    var 尾 = '<% } } catch (_) {} %>';
    if (内容 === '人物') {
      if (!词典.some(项 => 项.类别 === '立绘') && !Object.values(分配).some(项 => 数组(项.人物).length)) return '';
      // 只消费前端依据真实登记表投影的在场服装；缺数据不补校服，也不重复格式规则。
      var 服装 = '<% var 衣表 = 现场.在场服装; var 衣行 = []; if (衣表 && typeof 衣表 === "object" && !Array.isArray(衣表)) { 人.forEach(function (名) { if (!Object.prototype.hasOwnProperty.call(衣表, 名)) return; var 衣 = 衣表[名]; if (!衣 || !Array.isArray(衣.可选)) return; var 可选 = Array.from(new Set(衣.可选.filter(function (项) { return typeof 项 === "string" && 项.trim(); }))); if (!可选.length) return; var 当前 = 可选.includes(衣.当前) ? "当前" + 衣.当前 + "；" : ""; 衣行.push(名 + "（" + 当前 + "可选" + 可选.join("、") + "）"); }); } if (衣行.length) { %>本场服装：<%= 衣行.join("；") %>。<% } %>';
      return 现场 + '<% var 人 = Array.from(new Set((Array.isArray(现场.在场) ? 现场.在场 : []).filter(名 => typeof 名 === "string" && 名 && 名 !== getvar("姓名")))); %>本场人物：<%= 人.join("、") || "无人" %>。<% var 表情 = 现场.专属表情; if (typeof 现场.可用表情 === "string") { var 标准 = ' + JSON.stringify(素()?.Gal立绘表情 || []) + '; 表情 = 现场.可用表情.split("；").map(function (行) { var 位 = 行.indexOf("："); if (位 < 0) return ""; var 词 = 行.slice(位 + 1).split("、").filter(function (名) { return !标准.includes(名); }); return 词.length ? 行.slice(0, 位 + 1) + 词.join("、") : ""; }).filter(Boolean).join("；"); } if (表情) { %>可用专属表情：<%= 表情 %>。<% } %>' + 服装 + 尾;
    }
    if (!数组(本卡地点).length && !Object.entries(分配).some(([id, 项]) => 项.CG && !信号定义?.[id])) return '';
    // 地点词表只随既有按需条目提供，不增加常驻提示、天气清单或额外输出字段；过滤天气/季节排列噪点，仅保留干净别名。
    var 可给AI地点别名 = function (v) {
      var s = 文(v);
      if (!s || s.length > 10) return false;
      if (/[·\-_（）()\[\]]/.test(s)) return false;
      if (/(?:晴天|雨天|雪天|下雨|下雪|白天|黄昏|夜晚|春季|夏季|秋季|冬季|人多|无人|开场|标题画面)/.test(s)) return false;
      return true;
    };
    var 地点词 = 数组(本卡地点).map(function (p) {
      var 别名 = p.精确 ? [] : 数组(p.别名).filter(function (a) { return a !== p.名 && 可给AI地点别名(a); }).slice(0, 2);
      return [p.名].concat(别名).filter(Boolean).join('/');
    }).filter(Boolean).join('、');
    var 地点表 = 地点词 ? '登记地点：<%= ' + JSON.stringify(地点词) + ' %>。' : '';
    return 地点表 + 现场 + '<% if (现场.地点) { %>本场地点：<%= 现场.地点 %>。<% } if (现场.场景CG) { %>当前场景 CG：<%= 现场.场景CG %>。<% } %>' + 尾;
  }

  function 对话格式规则(卡型) {
    var 卡 = 卡型值(卡型);
    if (卡 === 'galgame') return [];
    var 规 = [];
    /* ============================================================
       **新写法（2026-10-22 晚）：`【say 角色 心情】台词【/say】`**
       ------------------------------------------------------------
       内测期不留旧写法给 AI 看，所以这里**只生成新规则**，id 沿用
       `mdlg-say / mdlg-narrate / mdlg-choice`（老卡里那三条同名规则
       是它自己的一份，不会因为我们不生成就消失）。
       旧 `<say who mood>` 仍由 galgame 页面的解析器认（入口归一），
       但普通卡不再为它生成正则 —— 新提示词只教 `【say】`。
       ============================================================ */
    var 说 = /【say\s+([^\s】]+)(?:\s+([^】]+?))?\s*】([\s\S]*?)【\/\s*say\s*】/;
    规.push({
      id: 'mdlg-say', name: '对话格式·台词（【say 角色 心情】）',
      pattern: 说.source,
      replacement: '<div class="dlg-line" data-who="$1" data-mood="$2"><span class="dlg-name">$1</span><span class="dlg-say">$3</span></div>',
      targets: ['AiOutput'], enabled: true,
      displayOnly: true, promptOnly: false, runOnEdit: false, order: 94
    });
    var 旁 = /【narrate\s*】([\s\S]*?)【\/\s*narrate\s*】/;
    规.push({
      id: 'mdlg-narrate', name: '对话格式·旁白（【narrate】）',
      pattern: 旁.source,
      replacement: '<div class="dlg-narr">$1</div>',
      targets: ['AiOutput'], enabled: true,
      displayOnly: true, promptOnly: false, runOnEdit: false, order: 94
    });
    var 选 = /【choice\s*】([\s\S]*?)【\/\s*choice\s*】/;
    规.push({
      id: 'mdlg-choice', name: '对话格式·选项（【choice】）',
      pattern: 选.source,
      replacement: '<button class="dlg-choice" type="button">$1</button>',
      targets: ['AiOutput'], enabled: true,
      displayOnly: true, promptOnly: false, runOnEdit: false, order: 94
    });
    return 规;
  }

  /* ============================================================
     台词写法体检（2026-11-02；卡型闸 + 全角归一 2026-11-03）
     ------------------------------------------------------------
     普通卡只为 `【say 角色 心情】台词【/say】` 生成正则（见上面 对话格式规则）；
     尖括号写法只有 galgame 引擎在入口归一里认，普通卡没有那一层 ——
     教 AI 写尖括号，标签会原样出到玩家眼前。

     所以拿「教 AI 怎么写」的文本（说明书 / 输出格式规定 / 格式提示词）过一遍，
     出现尖括号 say 就报黄。**只提示，不改生成逻辑**：正则那边照旧只出新写法。

     **卡型闸（2026-11-03）**：galgame 有归一层，尖括号在它那儿本来就是合法写法 ——
     同一条判据照搬到 galgame 卡上，每次出卡都多一条黄，纯误报（出卡体检会走
     体检注册表.跑(CARD,{分类:'台词与格式'})，那个口没有卡型，得从下面 ② 读）。
       · galgame           → 一条都不报（归一层接得住）
       · 普通卡            → 报
       · 给了卡型但认不出  → 不报（判不了就不猜，别把合法写法判成错）
     卡型按这个顺序取第一个认得的：
       ① 第二参数 卡型（'galgame' / 'normal' / '普通卡'…；也可以直接给卡对象，读它的 卡型/模式/类型）；
       ② 页面里的卡型真源 `STORY.图.模式`（和 入口接引 同一个口子 —— 体检注册表那条路
          只把段落/卡传进来，拿不到卡型时只能从这儿读）；
       ③ 都没有 → 按普通卡报，并在 汇总.卡型 里写明「未判」。
          ③ 是有意留的：没有真源的地方（门禁沙箱 / 单文件预览）本来就只有普通卡那套
          正则，这时沉默等于把「标签直出」这条硬伤吞掉；真机页面永远走得到 ②。

     **全角（2026-11-03）**：`＜say` / `＜ｓａｙ` 以前命中 0（正则只认半角 <）。
     现在先把全角 ASCII 段（U+FF01~U+FF5E）和全角空格折成半角再扫 ——
     折算是一对一换字符、长度不变，所以「第 N 行」还按原文字数算得对。

     返回 { ok, 问题: [{级别:'黄', 话, 位置}], 汇总 }，和 媒体输出体检 一个形状。
     ============================================================ */
  /* 全角 → 半角：只折 ASCII 段与全角空格，一对一，不增不减字符 */
  function 折半角(t) {
    return String(t === null || t === undefined ? '' : t)
      .replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0) })
      .replace(/\u3000/g, ' ');
  }
  /* 台词这一层只关心「galgame / 普通卡」两档，其余一律返回 ''（= 判不了） */
  function 台词卡型归一(x) {
    var s = 文(x);
    if (!s) return '';
    if (/^(galgame|gal)$/i.test(s)) return 'galgame';
    if (/^(normal|普通卡|普通|一般)$/.test(s)) return 'normal';
    return '';
  }
  /* 卡型：参数优先，其次卡对象自己的字段，最后读页面真源 STORY.图.模式 */
  function 判台词卡型(来源, 卡型) {
    var 卡 = 台词卡型归一(卡型);
    if (卡) return 卡;
    if (来源 && typeof 来源 === 'object' && !Array.isArray(来源)) {
      卡 = 台词卡型归一(来源.卡型 || 来源.模式 || 来源.类型);
      if (卡) return 卡;
    }
    try {
      if (根.STORY && 根.STORY.图) 卡 = 台词卡型归一(根.STORY.图.模式);
    } catch (e) { 卡 = '' }
    return 卡;
  }
  function 台词写法体检(来源, 卡型) {
    var 卡参 = 文(卡型);
    var 卡 = 判台词卡型(来源, 卡型);
    var 段们 = [];
    function 收(x, 名) {
      if (x === null || x === undefined) return;
      if (typeof x === 'string') { 段们.push({ 名: 文(名), 文: x }); return }
      if (typeof x !== 'object') { 段们.push({ 名: 文(名), 文: String(x) }); return }
      var 正 = (x.正文 !== undefined) ? x.正文 : ((x.content !== undefined) ? x.content : x.文);
      段们.push({ 名: 文(x.名 || x.标题 || x.title || 名), 文: String(正 === undefined || 正 === null ? '' : 正) });
    }
    if (Array.isArray(来源)) { for (var i = 0; i < 来源.length; i++) 收(来源[i], '第 ' + (i + 1) + ' 段') }
    else 收(来源, '');
    /* galgame：归一层会把尖括号吃下去，报它就是拿错判据判人 */
    if (卡 === 'galgame') {
      return {
        ok: true, 问题: [],
        汇总: { 检查: 段们.length, 尖括号: 0, 卡型: 'galgame', 说明: 'galgame 有归一层，尖括号写法在这一层合法，不报' }
      };
    }
    /* 调用方明说了卡型、但这个词认不出来 → 判不了就不猜（既不报也不当普通卡放行） */
    if (卡参 && !卡) {
      return {
        ok: true, 问题: [],
        汇总: { 检查: 段们.length, 尖括号: 0, 卡型: '认不出', 说明: '卡型「' + 卡参 + '」认不出来，判不了就不猜' }
      };
    }
    var 问题 = [];
    for (var j = 0; j < 段们.length; j++) {
      var 段 = 段们[j];
      /* 先折半角再扫：全角 ＜ / 全角字母都在这一折里变成能认的样子。
         折完长度不变，所以下面按 m.index 数行号和原文一致。 */
      var 净 = 折半角(段.文);
      var 尖 = /<\s*say\b/gi, m;
      while ((m = 尖.exec(净)) !== null) {
        var 行 = 净.slice(0, m.index).split(/\r?\n/).length;
        问题.push({
          级别: '黄',
          话: '第 ' + 行 + ' 行用了尖括号的 say 写法 —— 普通卡只认 【say 角色 心情】台词【/say】，尖括号会原样直出到玩家眼前；改成【say …】再交付',
          位置: 段.名 || ('第 ' + 行 + ' 行')
        });
      }
    }
    return { ok: !问题.length, 问题: 问题, 汇总: { 检查: 段们.length, 尖括号: 问题.length, 卡型: 卡 || '未判' } };
  }

  /** 去掉我们自己生成的对话格式规则（和 去掉媒体规则 同一个用途，前缀分开） */
  function 去掉对话规则(规则们) {
    var 列 = Array.isArray(规则们) ? 规则们 : [];
    return 列.filter(function (r) { return !/^mdlg-/.test(String((r && r.id) || '')) });
  }

  /* ============================================================
     P1 · 自动正则：代号 → 元素（2026-10-18）
     ------------------------------------------------------------
     用户定的协议（task-31 / task-34 P1）：
       · AI 只输出 #短号（逐字复制，不写 HTML / 播放器 / 链接）；
       · 外层正则按代号换成真元素：图片 → img、音频 → audio、视频 → video；
       · 停止指令 #X0B(停 BGM) / #X0A(停环境音) / #X0S(停音效) / #X0V(停视频)；
       · 真实文件名 / 链接只出现在正则与 manifest 里；
       · 只为**卡里实际引用到的**代号生成规则（引用即生成、删引用即清理 —— 规则是现算的，不落盘）；
       · 宽松解析：全角 / 半角、空格、大小写都认；未登记代号原样保留 + 提示。
     这一节全是纯函数：不读盘、不写盘、不碰 DOM。编译链 / 服务端各自把结果塞进卡的
     regex_rules（字段形状照 server.mjs 的 mediaRegexRules：id/name/pattern/replacement/
     targets:['AiOutput']/enabled/displayOnly/promptOnly/runOnEdit/order）。
     ============================================================ */
  var 停止码表 = {
    '#X0B': { 轨: 'bgm', 名: '停 BGM' },
    '#X0A': { 轨: 'amb', 名: '停环境音' },
    '#X0S': { 轨: 'sfx', 名: '停音效' },
    '#X0V': { 轨: 'video', 名: '停视频' }
  };

  /* 全角 / 半角互转（只覆盖 ASCII 可见区 + 全角空格；代码里全是 ASCII） */
  function 半角化(s) {
    var 原 = String(s === null || s === undefined ? '' : s), 出 = '';
    for (var i = 0; i < 原.length; i++) {
      var code = 原.charCodeAt(i);
      if (code === 0x3000) 出 += ' ';
      else if (code >= 0xFF01 && code <= 0xFF5E) 出 += String.fromCharCode(code - 0xFEE0);
      else 出 += 原.charAt(i);
    }
    return 出;
  }
  var 全角段 = (function () {
    var 出 = {};
    for (var i = 0; i <= 9; i++) 出[String(i)] = String.fromCharCode(0xFF10 + i);
    for (var j = 0; j < 26; j++) {
      出[String.fromCharCode(65 + j)] = String.fromCharCode(0xFF21 + j);
      出[String.fromCharCode(97 + j)] = String.fromCharCode(0xFF41 + j);
    }
    出['#'] = '＃';
    return 出;
  })();
  function 全角(c) { return 全角段[c] || c }

  /** 宽松代号 → 规范形式 '#P21'；认不出来 = ''（不猜）。旧 #C 也照原样返回（不映射）。 */
  function 规范代号(s) {
    var t = 半角化(s).replace(/\s+/g, '');
    var m = /#([A-Za-z])([0-9]{1,4})/.exec(t);
    if (!m) return '';
    var 码 = '#' + m[1].toUpperCase() + String(Number(m[2]));
    return /^#[A-Z][1-9][0-9]{0,3}$/.test(码) ? 码 : '';
  }
  /** 停止码 → '#X0B' 等；认不出来 = '' */
  function 规范停止码(s) {
    var t = 半角化(s).replace(/\s+/g, '').toUpperCase();
    var m = /#X0([BASV])/.exec(t);
    return m ? ('#X0' + m[1]) : '';
  }
  /* ============================================================
     **示例段不参与引用体检**（O8 · 2026-10-19）
     ------------------------------------------------------------
     「输出格式规定」里会写示例：「（例：#P21）」「正例：… #A3 …」。
     这些是**讲格式用的例子**，不是卡里真的引用了那个素材；以前它们被
     当成未登记代号，导出 stderr 每次都刷、演出状态也亮「2 个代号未登记」。
     识别三类示例区（只把它们抹成空格，长度不变，不影响其它引用）：
       · 反引号里的代码片段
       · 括号里带「例 / 示例 / 例如 / 比如 / 正例 / 反例」的短语
       · 含这些词的分句（按 句号 / 分号 / 换行 切句）
     真正的引用（不在示例语境里）照旧收集 —— 白名单不是整条词条跳过。
     ============================================================ */
  function 掩示例(文本) {
    var s = String(文本 === null || 文本 === undefined ? '' : 文本);
    var 码 = s.split('');
    function 抹(起, 止) {
      for (var i = 起; i < 止 && i < 码.length; i++) if (码[i] !== '\n') 码[i] = ' ';
    }
    var re = /`[^`]*`/g, m;
    while ((m = re.exec(s)) !== null) 抹(m.index, m.index + m[0].length);
    var 例词 = /(?:示例|举例|例如|比如|正例|反例|例[：:])/;
    var re2 = /[（(][^（）()\n]*?(?:示例|举例|例如|比如|正例|反例|例[：:])[^（）()\n]*?[）)]/g;
    while ((m = re2.exec(s)) !== null) 抹(m.index, m.index + m[0].length);
    var 起 = 0;
    for (var i = 0; i <= s.length; i++) {
      var c = (i === s.length) ? '\n' : s.charAt(i);
      if (c === '\n' || c === '。' || c === '；' || c === ';') {
        var 段 = s.slice(起, i);
        if (例词.test(段)) 抹(起, i);
        起 = i + 1;
      }
    }
    return 码.join('');
  }

  /** 从任意文本里宽松地提取代号（去重、保持出现顺序）—— 全角/空格/大小写都认 */
  function 提取引用(文本) {
    var 原 = 半角化(掩示例(文本));
    var 引用 = [], 停止 = [], 见 = {}, 见停 = {};
    var re = /#\s*([A-Za-z])\s*([1-9][0-9]{0,3})/g, m;
    while ((m = re.exec(原)) !== null) {
      var 码 = '#' + m[1].toUpperCase() + String(Number(m[2]));
      if (!/^#[A-Z][1-9][0-9]{0,3}$/.test(码)) continue;
      if (!见[码]) { 见[码] = true; 引用.push(码) }
    }
    var re2 = /#\s*X\s*0\s*([BASV])/gi;
    while ((m = re2.exec(原)) !== null) {
      var 停 = '#X0' + m[1].toUpperCase();
      if (!见停[停]) { 见停[停] = true; 停止.push(停) }
    }
    return { 引用: 引用, 停止: 停止 };
  }

  /* 一条代号在正则里的宽松形态：#P21 → [#＃]\s*[CcＣｃ]\s*[2２]\s*[1１](?![0-9０-９]) */
  function 码形态(码) {
    var s = String(码 || '');
    if (s.charAt(0) !== '#') return '';
    var 反 = String.fromCharCode(92);
    var 出 = '[#＃]' + 反 + 's*';
    for (var i = 1; i < s.length; i++) {
      var c = s.charAt(i), 类 = '';
      if (/[A-Za-z]/.test(c)) 类 = '[' + c.toUpperCase() + c.toLowerCase() + 全角(c.toUpperCase()) + 全角(c.toLowerCase()) + ']';
      else if (/[0-9]/.test(c)) 类 = '[' + c + 全角(c) + ']';
      else return '';
      出 += 类 + (i < s.length - 1 ? (反 + 's*') : '');
    }
    return 出 + '(?![0-9０-９])';
  }
  function 转义正则(s) {
    var 原 = String(s === null || s === undefined ? '' : s), 出 = '';
    var 特殊 = '.*+?^$|{}()[]' + String.fromCharCode(92);
    for (var i = 0; i < 原.length; i++) {
      var c = 原.charAt(i);
      出 += (特殊.indexOf(c) >= 0) ? ('\x5c' + c) : c;
    }
    return 出;
  }

  /** 别名（AI 写错时兜底）：用途名 / 原始文件名 / 规范存储名 / 登记链接 / 工程内路径 */
  function 别名们(条) {
    var 出 = [], 见 = {};
    function 加(x) { var s = 文(x); if (!s || s.length < 2 || 见[s]) return; 见[s] = true; 出.push(s) }
    加(条.用途);
    if (条.原始文件名) 加(条.原始文件名);
    var 存名 = '';
    try { 存名 = 规范存储名(条) } catch (e) {}
    加(存名);
    if (条.类型 === 'link') { 加(条.文件) }
    else {
      var 基 = 文(条.文件).replace(String.fromCharCode(92), '/').split(String.fromCharCode(92)).join('/');
      加(基);
      var 名 = 基.slice(基.lastIndexOf('/') + 1);
      if (名 && 名 !== 基) 加(名);
    }
    return 出;
  }

  function 属性转义(s) {
    return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  /** 代号 → 真元素。图片/立绘/背景 → img；音频 → audio；视频 → video。样式内联（进卡页面没有我们的 CSS） */
  function 媒体元素(条, 选项) {
    选项 = 选项 || {};
    var 前 = 选项.资源前缀 === undefined ? '' : String(选项.资源前缀);
    var 本地地址 = typeof 选项.本地资源地址 === 'function' && 条.类型 !== 'link' ? 选项.本地资源地址(条) : '';
    var 源 = 条.类型 === 'link' ? 文(条.文件) : (本地地址 || (前 + 打包路径(条)));
    源 = 属性转义(源);
    var 码 = 属性转义(条.code);
    if (条.轨道 === 'video') {
      return '<video data-code="' + 码 + '" controls playsinline preload="none" style="display:block;width:100%;max-width:640px;margin:8px 0;border-radius:10px" src="' + 源 + '"></video>';
    }
    if (条.轨道 === 'bgm' || 条.轨道 === 'amb' || 条.轨道 === 'sfx' || 条.轨道 === 'voice') {
      return '<audio data-code="' + 码 + '" controls preload="none" style="display:block;width:100%;max-width:420px;margin:8px 0" src="' + 源 + '"></audio>';
    }
    var 显示 = 图片显示样式(条);
    return '<img data-code="' + 码 + '" style="display:block;max-width:100%;max-height:70vh;margin:10px auto;border-radius:12px' + (显示 ? ';' + 显示 : '') + '" src="' + 源 + '">';
  }
  /** 停止码 → 一个给前端播放器认的钩子（不显示任何东西） */
  function 停止元素(码) {
    var 停 = 停止码表[码];
    if (!停) return '';
    return '<span data-media-stop="' + 停.轨 + '" style="display:none"></span>';
  }

  /**
   * 生成卡里的 regex_rules（只给实际引用到的代号）。
   * 引用 = ['#P21', '#A1', '#X0B'] 或 提取引用() 的返回值（旧 #C 条目同样能生成规则）。
   * 选项：{ 资源前缀: '', 别名兜底: true, 总是停止: false }
   */
  function 生成媒体规则(清单, 引用, 选项) {
    选项 = 选项 || {};
    var 清 = 规范清单(清单);
    /* 2026-10-18 task-21：按卡型过滤（不给 = 不过滤，老调用方行为不变）。
       不适用的条目在 不适用 里单列，编译报告 / 导出日志拿它说人话。 */
    var 卡型 = 选项.范围 || 卡型值(选项.卡型 || 选项.适用卡型);
    var 不适用 = [];
    var 媒体码们 = [], 停码们 = [];
    if (Array.isArray(引用)) {
      for (var i = 0; i < 引用.length; i++) {
        var 原 = 引用[i];
        var 码1 = 规范代号(原);
        if (码1) { 媒体码们.push(码1); continue }
        var 停1 = 规范停止码(原);
        if (停1) 停码们.push(停1);
      }
    } else if (引用 && typeof 引用 === 'object') {
      var a1 = Array.isArray(引用.引用) ? 引用.引用 : [];
      var a2 = Array.isArray(引用.停止) ? 引用.停止 : [];
      for (var j = 0; j < a1.length; j++) { var c = 规范代号(a1[j]); if (c) 媒体码们.push(c) }
      for (var k = 0; k < a2.length; k++) { var s2 = 规范停止码(a2[k]); if (s2) 停码们.push(s2) }
    }
    if (选项.总是停止) {
      for (var t in 停止码表) if (Object.prototype.hasOwnProperty.call(停止码表, t)) 停码们.push(t);
    }
    var 规则 = [], 未登记 = [], 已 = {}, 已停 = {}, 生成过 = {};
    for (var m = 0; m < 媒体码们.length; m++) {
      var 码 = 媒体码们[m];
      if (已[码] || (选项.禁直出短号 && 选项.禁直出短号.includes(码))) continue;
      已[码] = true;
      var 条 = 查媒体(清, 码);
      if (!条) { 未登记.push(码); continue }
      if (卡型 && !媒体适合当前卡(条, 卡型)) { 不适用.push(码); continue }
      var 形 = 码形态(码);
      if (!形) { 未登记.push(码); continue }
      var 备选 = [形];
      if (选项.别名兜底 !== false) {
        var 名们 = 别名们(条);
        for (var n = 0; n < 名们.length; n++) 备选.push(转义正则(名们[n]));
      }
      var pat = 备选.length > 1 ? ('(?:' + 备选.join('|') + ')') : 备选[0];
      生成过[码] = true;
      规则.push({
        id: 'mdc-' + 码.slice(1).toLowerCase(),
        name: '媒体·' + 条.名称 + '（' + 码 + '）',
        pattern: pat,
        replacement: 媒体元素(条, 选项),
        targets: ['AiOutput'], enabled: true,
        displayOnly: true, promptOnly: false, runOnEdit: false, order: 95
      });
    }
    for (var p = 0; p < 停码们.length; p++) {
      var 停码 = 停码们[p];
      if (已停[停码] || !停止码表[停码]) continue;
      已停[停码] = true;
      规则.push({
        id: 'mstop-' + 停码.slice(1).toLowerCase(),
        name: '媒体停止·' + 停止码表[停码].名,
        pattern: 码形态(停码),
        replacement: 停止元素(停码),
        targets: ['AiOutput'], enabled: true,
        displayOnly: true, promptOnly: false, runOnEdit: false, order: 96
      });
    }
    return { 规则: 规则, 未登记: 未登记, 不适用: 不适用, 代号们: Object.keys(生成过), 停止码们: Object.keys(已停) };
  }

    /* ============================================================
     **去掉「我们自己生成的那几条」（mdc-* / mstop-*）。**
     ------------------------------------------------------------
     设定库页「素材库 → 一键更新到正则页」会把生成的规则存进 vault/regex.json，
     那是给作者在正则页上看见 / 核对用的。而导出时这些规则是**按当前 manifest
     现算**的（引用即生成、删引用即消失）—— 两份都带进卡，同一个 id 会出现
     两条规则：一条可能是旧文件名，一条是现在的。留现算的那份才对。
     作者自己的规则（u* / r*）和应用页的（med-*）一概不动。
     ============================================================ */
  function 去掉媒体规则(规则们) {
    var 列 = Array.isArray(规则们) ? 规则们 : [];
    var 出 = [];
    for (var i = 0; i < 列.length; i++) {
      var id = String((列[i] && 列[i].id) || '');
      if (/^(?:mdc|mstop)-/.test(id)) continue;
      出.push(列[i]);
    }
    return 出;
  }

/** 规则本身要能编译 —— 编不过的话 ElecKoi 会整卡拒收（decodePortableRegexRules 会 throw） */
  function 规则体检(规则们) {
    var 列 = Array.isArray(规则们) ? 规则们 : [], 坏 = [];
    for (var i = 0; i < 列.length; i++) {
      try { new RegExp(String(列[i] && 列[i].pattern)) } catch (e) {
        坏.push({ id: 列[i] && 列[i].id, name: 列[i] && 列[i].name, 为什么: '正则写坏了：' + ((e && e.message) || String(e)) });
      }
    }
    return { ok: !坏.length, 坏: 坏, 条数: 列.length };
  }

  /** 把一段正文按规则替换一遍（纯函数，用来演示 / 对账 / 测试；运行时替换在 ElecKoi 显示层） */
  function 替换媒体(文本, 清单, 选项) {
    var 原 = String(文本 === null || 文本 === undefined ? '' : 文本);
    var 引 = 提取引用(原);
    var 规 = 生成媒体规则(清单, 引, 选项);
    var 场 = { 文本: 原, 规则: 规, 命中: [], 别名命中: [] };
    for (var i = 0; i < 规.规则.length; i++) {
      var r = 规.规则[i];
      var re;
      try { re = new RegExp(r.pattern, 'g') } catch (e) { continue }
      var 前 = 场.文本;
      场.文本 = 场.文本.replace(re, function () { return r.replacement });
      if (场.文本 !== 前) 场.命中.push(r.id);
    }
    return 场;
  }

  /** 从卡片各个角落收集媒体引用（条目正文 / 节点演出 / 额外文本） */
  /* 玩家发布只读本卡 manifest。旧有有效绑定仍是动态依赖的保守边界。 */
  function 玩家发布计划(清单, 来源, 选项) {
    选项 = 选项 || {};
    来源 = 来源 || {};
    var 原 = 规范清单(清单), 范围 = 选项.范围;
    var 条目 = 原.条目.filter(function (项) { return 媒体适合当前卡(项, 范围); });
    var 确认 = new Map(), 立绘人物 = new Set(), 地址索引 = new Map();
    var 人物名 = Object.create(null);
    数组(来源.人物素材名册).forEach(function (项) { if (项 && 文(项.id) && 文(项.title)) 人物名[项.id] = 文(项.title); });
    var 是Gal = 卡型值(文(范围).split('/')[0]) === 'galgame';
    for (var 项 of 条目) {
      var 别键 = [项.id, 项.名称, 项.用途, 项.文件];
      if (项.类型 === 'file' && !本地路径错(项.文件)) {
        try { 别键.push(打包路径(项)) } catch (_) {}
      }
      for (var 键 of new Set(别键.filter(Boolean))) {
        var 列 = 地址索引.get(键) || [];
        列.push(项);
        地址索引.set(键, 列);
      }
    }
    var 收 = 选项.引用 || 收集引用(来源, 原, 选项);
    var 直接 = new Set(数组(收.引用));
    function 加(项, 因) { if (项 && !确认.has(项.code)) 确认.set(项.code, 因) }
    function 同名(值, 因) {
      var 名 = 文(值);
      if (!名) return;
      var 码 = 规范代号(名);
      var 命中 = 码 ? 条目.filter(function (项) { return 项.code === 码 }) : 地址索引.get(名) || [];
      if (命中.length === 1) 加(命中[0], 因);
    }
    function 扫结构(值, 因) {
      if (typeof 值 === 'string') 同名(值, 因);
      else if (值 && typeof 值 === 'object') Object.values(值).forEach(function (项) { 扫结构(项, 因) });
    }
    function 扫界面(文本) {
      if (typeof 文本 !== 'string') return;
      文本.split(/\r?\n/).forEach(function (行) {
        var 界 = /^\s*【界面】\s*(\{.*\})\s*$/.exec(行);
        if (界) {
          try { 扫结构(JSON.parse(界[1]), '正文界面引用') } catch (_) {}
          return;
        }
        var 场 = /^\s*【场景】\s*([^【]+)\s*$/.exec(行);
        if (场) 场[1].split(/[|｜]/).forEach(function (名) { 同名(名, '正文场景引用') });
      });
    }
    条目.forEach(function (项) { if (直接.has(项.code)) 加(项, '短号引用'); });
    数组(来源.文本们).forEach(扫界面);
    数组(来源.开场).forEach(function (项) { 扫界面(项?.content); });
    数组(来源.条目们).forEach(function (项) { 扫界面(项?.正文 ?? 项?.content); });
    var 卡 = 来源.卡 || {};
    if (卡.制作区?.确定 === true) 扫结构(卡.制作区, '已确认模板设置');
    扫结构(卡.界面样式, '本卡界面样式');
    if (是Gal && 卡.自动背景?.启用 === true) {
      var 背景 = 卡.自动背景;
      var 开放地点 = 数组(背景.地点).filter(function (p) { return p && p.禁用 !== true && p.自动 !== false; });
      var 开放地点ID = new Set(开放地点.map(function (p) { return p.id; }));
      扫结构({ ...背景, 地点: 开放地点,
        规则: 数组(背景.规则).filter(function (r) { return r && (r.范围 !== '地点' || !r.地点 || 开放地点ID.has(r.地点)); }),
        绑定: 数组(背景.绑定).filter(function (b) { return b && (!b.地点 || 开放地点ID.has(b.地点)); })
      }, '自动背景动态池');
    }
    if (是Gal && 卡.场景音频?.启用 === true) 扫结构(卡.场景音频, '场景音频动态池');
    var 图们 = [来源.图, 来源.故事图, 来源.页面图].filter(Boolean);
    图们.forEach(function (图) {
      数组(图.节点).forEach(function (节点) {
        if (!节点 || (!是Gal && 图.普通剧情桥?.启用 !== true && 图 !== 来源.页面图)) return;
        ['场景', 'cg', '音乐', '普通配乐', '演出', '变量触发', '视频', '视频演出', '目标'].forEach(function (键) {
          if (键 !== '普通配乐' || 图.普通剧情桥?.启用 === true) 扫结构(节点[键], '导图媒体配置');
        });
        数组(节点.人物).forEach(function (人) {
          var 角色 = 文(typeof 人 === 'string' ? 人 : 人?.角色);
          if (角色) 立绘人物.add(角色);
        });
      });
      if (是Gal) 扫结构(图.默认配乐, '默认配乐');
      if (是Gal) 扫结构(图.事件CG门控, '事件CG动态池');
    });
    条目.forEach(function (项) {
      if (项.强制随卡发布 === true) 加(项, '作者强制随卡发布');
      if (项.人物素材绑定) {
        if (人物名[项.人物素材绑定.人物ID]) 加(项, '人物素材包');
        return;
      }
      if (项.类别 === '立绘' && !项.仅显式引用 && !数组(项.作者素材来源).length && 立绘人物.has(项.角色)) 加(项, '旧登场角色表情池');
      if (已绑(项)) 加(项, '已有绑定或旧动态依赖');
    });
    var 发布 = 条目.filter(function (项) { return 确认.has(项.code); });
    var 未选 = 条目.filter(function (项) { return !确认.has(项.code); });
    return { 代号: 发布.map(function (项) { return 项.code }), 条目: 发布, 人物名: 人物名,
      统计: { 本卡适用: 条目.length, 已发布: 发布.length, 未发布备选: 未选.length,
        外链: 发布.filter(function (项) { return 项.类型 === 'link' }).length,
        按原因: Object.fromEntries(Array.from(new Set(确认.values())).map(function (因) {
          return [因, Array.from(确认.values()).filter(function (值) { return 值 === 因; }).length];
        })) } };
  }

  function 收集引用(来源, 清单, 选项) {
    来源 = 来源 || {};
    选项 = 选项 || {};
    var 清 = 规范清单(清单);
    var 卡型 = 选项.范围 || 卡型值(选项.卡型 || 选项.适用卡型);
    var 引用 = [], 停止 = [], 未登记 = [], 不适用 = [], 按来源 = {}, 见 = {}, 见停 = {};
    var 位置集 = 选项.列出位置 ? Object.create(null) : null;
    function 扫(文本, 出处) {
      var r = 提取引用(文本);
      for (var i = 0; i < r.引用.length; i++) {
        var c = r.引用[i];
        if (位置集) {
          if (!位置集[c]) 位置集[c] = new Set();
          位置集[c].add(出处);
        }
        if (见[c]) continue;
        见[c] = true; 引用.push(c); 按来源[c] = 出处;
        var 条 = 查媒体(清, c);
        if (!条) 未登记.push(c);
        else if (卡型 && !媒体适合当前卡(条, 卡型)) 不适用.push(c);
      }
      for (var j = 0; j < r.停止.length; j++) {
        var s = r.停止[j];
        if (!见停[s]) { 见停[s] = true; 停止.push(s) }
      }
    }
    var 条目们 = Array.isArray(来源) ? 来源 : (Array.isArray(来源.条目们) ? 来源.条目们 : []);
    for (var i = 0; i < 条目们.length; i++) {
      var e = 条目们[i] || {};
      var 正文 = (e.正文 !== undefined) ? e.正文 : (e.content !== undefined ? e.content : '');
      扫(正文, '词条「' + 文(e.标题 || e.title) + '」');
    }
    var 文本们 = Array.isArray(来源.文本们) ? 来源.文本们 : [];
    for (var j = 0; j < 文本们.length; j++) 扫(文本们[j], '正文');
    (Array.isArray(来源.开场) ? 来源.开场 : []).forEach(function (项) {
      if (项) 扫(项.content, '开场「' + 文(项.title || 项.id) + '」');
    });
    var 图 = 来源.图 || 来源.故事图;
    if (图 && Array.isArray(图.节点)) {
      for (var k = 0; k < 图.节点.length; k++) {
        var n = 图.节点[k] || {};
        if (选项.包含停用 || (图.模式 === 'normal' && 图.普通剧情桥?.启用 === true)) {
          扫(Object.values(n.普通配乐 || {}).filter(function (v) { return typeof v === 'string' }).join(' '),
            '节点「' + 文(n.标题 || n.id) + '」的场景音乐');
        }
        /* 事件视频（2026-11-23）：作者在导图实际节点选的那段视频也要进引用/正则/打包。 */
        var 视演 = n.视频演出;
        if (视演 && typeof 视演 === 'object') 扫(视演.码 || 视演.code || '', '节点「' + 文(n.标题 || n.id) + '」的事件视频');
        if (!Array.isArray(n.演出)) continue;
        for (var y = 0; y < n.演出.length; y++) {
          var 演 = n.演出[y] || {};
          扫(演.素材 || 演.代号 || 演.code || '', '节点「' + 文(n.标题 || n.id) + '」的演出');
        }
      }
    }
    var 结果 = { 引用: 引用, 停止: 停止, 未登记: 未登记, 不适用: 不适用, 按来源: 按来源 };
    if (位置集) 结果.引用位置 = Object.fromEntries(Object.entries(位置集).map(function (项) { return [项[0], Array.from(项[1])]; }));
    return 结果;
  }

  /**
   * AI 输出体检：正文里出现「不该出现的写法」时报黄。
   * 检查对象：条目（{标题, 正文}）、或它们的数组、或 {条目们}。
   * 返回 { ok, 问题: [{级别:'黄', 话, 位置}], 汇总 }
   */
  function 媒体输出体检(来源, 清单, 选项) {
    var 清 = 规范清单(清单);
    var 条目们 = [];
    if (Array.isArray(来源)) 条目们 = 来源;
    else if (来源 && Array.isArray(来源.条目们)) 条目们 = 来源.条目们;
    else if (来源 && typeof 来源 === 'object') 条目们 = [来源];
    var 问题 = [], 汇总 = { 检查: 0, 引用: 0, 未登记: 0, HTML: 0, 裸链接: 0, 停止: 0 };
    for (var i = 0; i < 条目们.length; i++) {
      var e = 条目们[i] || {};
      var 正文 = String(e.正文 !== undefined ? e.正文 : (e.content !== undefined ? e.content : (typeof e === 'string' ? e : '')));
      var 位置 = 文(e.标题 || e.title);
      汇总.检查++;
      var 引 = 提取引用(正文);
      汇总.引用 += 引.引用.length;
      汇总.停止 += 引.停止.length;
      for (var j = 0; j < 引.引用.length; j++) {
        if (查媒体(清, 引.引用[j])) continue;
        汇总.未登记++;
        问题.push({ 级别: '黄', 话: '媒体代号「' + 引.引用[j] + '」没登记 —— AI 只能用 manifest 里有的代号；去媒体库登记，或者把正文里这句删掉', 位置: 位置 });
      }
      var 标签 = /<\s*(img|audio|video|span|div|iframe|source|p|br)\b[^>]*>/gi, mm;
      while ((mm = 标签.exec(正文)) !== null) {
        汇总.HTML++;
        问题.push({ 级别: '黄', 话: '正文里写了 HTML 标签「' + String(mm[0]).slice(0, 40) + '」—— AI 只该输出媒体代号，元素由外层正则替换', 位置: 位置 });
      }
      var 链 = /https?:\/\/[^\s<>"）)】\]]+/gi;
      while ((mm = 链.exec(正文)) !== null) {
        汇总.裸链接++;
        问题.push({ 级别: '黄', 话: '正文里贴了裸链接「' + String(mm[0]).slice(0, 60) + '」—— 链接只该存在 manifest 与正则里；正文写媒体代号', 位置: 位置 });
      }
      var 坏停 = /#\s*X\s*0\s*([A-Za-z])/gi;
      while ((mm = 坏停.exec(正文)) !== null) {
        var 全 = 半角化(mm[0]).replace(/\s+/g, '').toUpperCase();
        var 好 = 规范停止码(全);
        if (好 && 停止码表[好]) continue;
        问题.push({ 级别: '黄', 话: '停止指令「' + String(mm[0]) + '」写法不对 —— 只有 #X0B / #X0A / #X0S / #X0V 四个', 位置: 位置 });
      }
    }
    return { ok: !问题.length, 问题: 问题, 汇总: 汇总 };
  }

  /** 格式词条里那段「媒体输出协议」—— 只写规则 + 一个示例，不列全表（省 token） */
  function 媒体协议文本() {
    var 行 = [];
    行.push('### 媒体输出协议（媒体代号 #短号）');
    行.push('· 需要展示媒体时，**只输出媒体代号**（例：#P21），逐字复制：不要空格、不要解释、不要写文件名或链接。');
    行.push('· 代号 = # + 类型字母 + 数字：P=CG/图片、L=立绘、B=背景、A=音频（BGM/环境音/音效/语音）、V=视频（旧卡 #C 仍认，不再产生新 #C）。');
    行.push('· **不要自己写 HTML / 播放器 / audio / video / img 标签，也不要贴 http(s) 链接** —— 外层正则会把代号换成真正的元素。');
    行.push('· 停止正在播的声音：单独写 #X0B（停 BGM）、#X0A（停环境音）、#X0S（停音效）、#X0V（停视频）。');
    行.push('· 没登记过的代号会被原样保留（控制台提示）—— **不许猜、不许拿别的素材顶替**。');
    行.push('· 正例：「窗外下起雨来 #A3，她推门进来。」 反例：「<audio controls src="rain.mp3"></audio>」「播放 rain.mp3」。');
    return 行.join(String.fromCharCode(10));
  }

  /* ============================================================
     P2 · 媒体库 UI 用的纯查询/命名助手（2026-10-18）
     ============================================================ */
  /** 自动名称：清洗候选名 → 撞名自动加 _2.._99（上传/登记时用；不猜、不覆盖） */
  function 自动名称(清单, 候选) {
    var 清 = 规范清单(清单);
    var 基 = 名称清洗(候选);
    var 占用 = new Set();
    清.条目.forEach(function (条) {
      [条.名称, 条.用途, 条.id, 条.code].forEach(function (键) { 占用.add(键); });
    });
    var 名 = 基;
    for (var i = 2; 占用.has(名); i++) {
      var 尾 = '_' + i;
      名 = 基.slice(0, 名称最长 - 尾.length).replace(/[\uD800-\uDBFF]$/, '') + 尾;
    }
    return 名;
  }
  /** 按类别分组：类别表顺序；表里没有的类别排在最后 */
  function 按类分组(清单) {
    var 清 = 规范清单(清单);
    var 出 = {};
    for (var i = 0; i < 类别表.length; i++) 出[类别表[i].键] = [];
    for (var j = 0; j < 清.条目.length; j++) {
      var b = 清.条目[j];
      if (!出[b.类别]) 出[b.类别] = [];
      出[b.类别].push(b);
    }
    return 出;
  }
  /** 筛媒体：类别 + 搜索词（名称/代号/用途/文件/原始文件名，大小写不敏感） */
  function 筛媒体(清单, 选项) {
    选项 = 选项 || {};
    var 清 = 规范清单(清单);
    var 类 = 文(选项.类别);
    var 词 = 文(选项.搜索).toLowerCase();
    var 出 = [];
    for (var i = 0; i < 清.条目.length; i++) {
      var b = 清.条目[i];
      if (类 && b.类别 !== 类) continue;
      if (词) {
        var 干草 = (文(b.名称) + ' ' + 文(b.code) + ' ' + 文(b.用途) + ' ' + 文(b.文件) + ' ' + 文(b.原始文件名)).toLowerCase();
        if (干草.indexOf(词) < 0) continue;
      }
      出.push(b);
    }
    return 出;
  }

  /* ---------- 打包对外 ---------- */
  var API = {
    版本: 清单版本, 格式: 清单格式, 旧格式: 旧格式,
    清单路径: 清单路径, 打包目录: 打包目录,
    单文件上限: 单文件上限, 总量上限: 总量上限,
    名称最短: 名称最短, 名称最长: 名称最长,
    默认表情: 默认表情, get 补充立绘表情() { return 素()?.Gal立绘表情?.slice(7) || ['担忧', '坚定', '干劲', '幸福', '哭泣']; }, 罗马表: 罗马表,
    类别表: 类别表, 轨道表: 轨道表, 适用表: 适用表, 适用名: 适用名, 素材范围: 素材范围, 原生角色素材范围: 原生角色素材范围,
    范围表: 范围表, 打断表: 打断表, 触发模式表: 触发模式表,
    出场表: 出场表, 缓动表: 缓动表,
    CG方向效果表: CG方向效果表, CG进场默认时长: CG进场默认时长, CG退场默认时长: CG退场默认时长,

    新清单: 新清单, 规范清单: 规范清单, 规范Manifest: 规范Manifest,
    清单JSON: 清单JSON, 读清单: 读清单, 清单校验: 清单校验, 清单统计: 清单统计,

    规范条: 规范条, 校验条: 校验条,
    新增媒体: 新增媒体, 查媒体: 查媒体, 改媒体: 改媒体, 删媒体: 删媒体, 查重: 查重,

    下个短号: 下个短号, 短号检查: 短号检查, 原始短号预检: 原始短号预检, 拆短号: 拆短号,

    播放默认: 播放默认, 规范间隔: 规范间隔, 规范播放: 规范播放, 播放检查: 播放检查, 播放人话: 播放人话,
    触发默认: 触发默认, 规范触发: 规范触发, 触发检查: 触发检查, 触发变量名: 触发变量名,
    规范效果: 规范效果, 效果检查: 效果检查,
    规范CG方向: 规范CG方向, 规范CG默认: 规范CG默认, 解析CG效果: 解析CG效果,

    图片显示样式: 图片显示样式, 规范用途: 规范用途, 规范存储名: 规范存储名, 打包路径: 打包路径, 扩展名: 扩展名,
    名称合法: 名称合法, 名称清洗: 名称清洗, 本地路径错: 本地路径错,

    迁移旧登记: 迁移旧登记, 导出旧登记: 导出旧登记, 重建派生: 重建派生,
    媒体适合当前卡: 媒体适合当前卡, 已绑: 已绑, 卡型值: 卡型值,

    /* task-21：普通卡状态栏素材（前端媒体表 / 对话格式正则） */
    卡内词典: 卡内词典, 卡内地点: 卡内地点, 事件CG门控: 事件CG门控, 词典分配: 词典分配, 演出格式节: 演出格式节, 演出范围正文: 演出范围正文,
    换装表情: 换装表情, 有Gal换装素材: 有Gal换装素材, 前端媒体表: 前端媒体表, 玩家发布计划: 玩家发布计划, 对话格式规则: 对话格式规则, 去掉对话规则: 去掉对话规则,
    /* 2026-11-02：说明书 / 格式提示里教了尖括号 say 就报黄（只提示，不改生成逻辑） */
    台词写法体检: 台词写法体检,

    /* P1：自动正则 / 停止指令 / 宽松解析 / 输出体检 */
    停止码表: 停止码表, 媒体协议文本: 媒体协议文本,
    规范代号: 规范代号, 规范停止码: 规范停止码, 提取引用: 提取引用, 收集引用: 收集引用,
    码形态: 码形态, 别名们: 别名们, 媒体元素: 媒体元素, 停止元素: 停止元素,
    生成媒体规则: 生成媒体规则, 去掉媒体规则: 去掉媒体规则, 规则体检: 规则体检, 替换媒体: 替换媒体, 媒体输出体检: 媒体输出体检,
    自动名称: 自动名称, 按类分组: 按类分组, 筛媒体: 筛媒体
  };
  根.媒体清单 = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
