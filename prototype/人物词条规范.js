/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   人物词条规范.js · 人物词条 AI 输出的**唯一真源**（2026-10-20）
   ------------------------------------------------------------
   普通卡 / galgame 共用同一套：
     <人物>名字
     <性格>标签1,标签2</性格>
     <喜恶>喜欢：…；讨厌：…</喜恶>
     <标签>标签1,标签2</标签>
     <演法>（仅 galgame；六档：死敌/仇视/寻常/交好/信任/知心）
   · 任何 AI 入口只拼：提示词片段(卡型) + 标签库 + 具体任务
   · 解析只调 解析人物词条；写回只调 写回标签；校验只调 校验人物词条
   · 别在别的文件里再抄这些字面模板（tests/人物词条规范.js 有 grep 守卫）
   ============================================================ */
(function () {
  var 格式 = {
    标签行起: '<' + '标签>',
    标签行止: '</' + '标签>',
    演法档名: ['死敌', '仇视', '寻常', '交好', '信任', '知心'],
    标签分隔符: ','
  };
  var 块名 = { 人物: '人物', 性格: '性格', 喜恶: '喜恶', 标签: '标签', 演法: '演法' };
  function 转义(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }
  function 标签归一(文本) {
    var t = String(文本 == null ? '' : 文本).replace(/[，、／/；;]+/g, 格式.标签分隔符 + '');
    return t.split(格式.标签分隔符).map(function (x) { return String(x == null ? '' : x).trim() }).filter(function (x) { return !!x }).join(格式.标签分隔符);
  }
  function 拆标签(文本) {
    return 标签归一(文本).split(格式.标签分隔符).map(function (x) { return String(x == null ? '' : x).trim() }).filter(function (x) { return !!x });
  }
  function 取卡数据(卡数据) {
    if (卡数据 && typeof 卡数据 === 'object') return 卡数据;
    try { if (typeof CARDINFO !== 'undefined' && CARDINFO) return CARDINFO['关系阶段表现'] || null } catch (e) {}
    return null;
  }
  function 标签库(卡数据) {
    var 卡 = 取卡数据(卡数据);
    var 日 = 卡 && 卡.日常;
    if (日 && Array.isArray(日.标签库)) return 日.标签库.map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean);
    return [];
  }
  function 取块(文本, 块) {
    var t = String(文本 == null ? '' : 文本);
    var re = new RegExp('<' + 块 + '[^>]*>([\\s\\S]*?)<\\/' + 块 + '>');
    var m = re.exec(t);
    if (m) return String(m[1]).trim();
    var re2 = new RegExp('<' + 块 + '[^>]*>([^\\n]*)');
    m = re2.exec(t);
    if (!m) return '';
    var 同行 = String(m[1]).trim();
    if (同行 || (块 !== 块名.性格 && 块 !== 块名.喜恶)) return 同行;
    // 旧一键稿常以独立开始标记起一行，后接一行有效文字，未写闭合标记。
    var 下一行 = t.slice(m.index + m[0].length).split(/\r?\n/, 2)[1];
    下一行 = String(下一行 || '').trim();
    return 下一行 && 下一行[0] !== '<' ? 下一行 : '';
  }
  /* 唯一解析器：<人物> 名字/性别；<性格>/<喜恶>/<演法>/<标签>；中文逗号归一；
     没有 <标签> 时退回从 <性格> 按标签库关键词匹配（老词条不报红）。 */
  function 解析人物词条(文本, 库) {
    库 = Array.isArray(库) ? 库 : [];
    var t = String(文本 == null ? '' : 文本);
    var 名字 = '', 性别 = '';
    var m人 = new RegExp('<' + 块名.人物 + '[^>]*>([^<\\n]*)<\\/' + 块名.人物 + '>').exec(t);
    if (m人) 名字 = String(m人[1]).trim();
    else {
      var m人2 = new RegExp('<' + 块名.人物 + '[^>]*>([^\\n]*)').exec(t);
      if (m人2) 名字 = String(m人2[1]).trim();
    }
    var m性 = new RegExp('<' + 块名.人物 + '[^>]*性别="([^"]*)"').exec(t);
    if (m性) 性别 = String(m性[1]).trim();
    var 性格文本 = 取块(t, 块名.性格), 喜恶 = 取块(t, 块名.喜恶), 演法 = 取块(t, 块名.演法);
    var 标签原文 = 取块(t, 块名.标签);
    var 标签 = [], 建议标签 = [], 问题 = [];
    function 收标(x, 建议) {
      x = String(x == null ? '' : x).replace(/[?？]+$/, '').trim().slice(0, 12);
      if (!x) return;
      if (建议 || (库.length && 库.indexOf(x) < 0)) { if (建议标签.indexOf(x) < 0) 建议标签.push(x); return }
      if (标签.indexOf(x) < 0) 标签.push(x);
    }
    if (标签原文) {
      var 原样 = 标签原文;
      拆标签(原样).forEach(function (w) { 收标(w, /[?？]$/.test(w)) });
      if (/[，、／/；;]/.test(原样)) 问题.push('标签行用了中文逗号/顿号/斜杠 —— 已自动归一为半角逗号');
    }
    var re建议 = new RegExp('<!--\\s*建议标签\\s*[:：]?\\s*([^>]*?)\\s*-->', 'g'), m建;
    while ((m建 = re建议.exec(t)) !== null) 拆标签(m建[1]).forEach(function (w) { 收标(w, true) });
    var 来源 = '标签行';
    if (!标签原文) {
      来源 = '无';
      if (性格文本 && 库.length) {
        库.forEach(function (x) { if (x && 性格文本.indexOf(x) >= 0 && 标签.indexOf(x) < 0) 标签.push(x) });
        if (标签.length) 来源 = '性格关键词';
      }
    }
    return { 名字: 名字, 性别: 性别, 标签: 标签, 建议标签: 建议标签, 性格文本: 性格文本, 喜恶: 喜恶, 演法: 演法, 有标签行: !!标签原文, 来源: 来源, 问题: 问题 };
  }
  function 读六档短演法(文本) {
    var 匹配 = /<演法(?:\s[^>]*)?>([\s\S]*?)<\/演法>/.exec(String(文本 || ''));
    if (!匹配) return null;
    var 行们 = 匹配[1].trim().split(/\r?\n/).map(function (行) { return 行.trim(); }).filter(Boolean);
    if (行们.length !== 格式.演法档名.length) return null;
    var 表 = Object.create(null);
    for (var 行 of 行们) {
      var 档 = /^([^：:]+)[：:]\s*(.+)$/.exec(行);
      if (!档 || !格式.演法档名.includes(档[1]) || 表[档[1]] || !档[2].trim() || /(?:待写|待补)/.test(档[2])) return null;
      表[档[1]] = 档[2].trim();
    }
    return { 段: 匹配[0], 表: 表 };
  }
  function 同步作者阶段短语(正文, 阶段) {
    var 生成段 = /<!-- 关系阶段短语:作者查阅 -->\r?\n[\s\S]*?\r?\n<!-- \/关系阶段短语 -->/;
    if (!生成段.test(正文) || !Array.isArray(阶段)) return 正文;
    var 行 = 阶段.map(function (档) { return 档.名 + '：' + (String(档.行为 || '').trim() || '（待写）'); });
    return 正文.replace(生成段, function () {
      return ['<!-- 关系阶段短语:作者查阅 -->', '<演法>'].concat(行, ['</演法>', '<!-- /关系阶段短语 -->']).join('\n');
    });
  }
  /* ============================================================
     补缺块（2026-10-21 夜）
     ------------------------------------------------------------
     干什么：AI 写的人物词条常常缺一两块（最常缺 <喜恶>），
     这里**只补缺的块**，已有的一个字都不动，也不重排顺序。

     为什么放在这个模块里：块名是这一份的私有知识（`块名` 表）。
     让页面自己拼 `'<' + '性格>'` 的话，哪天块名改了，页面那处不会跟着变，
     而且会绕过 tests/人物词条规范.js 的 grep 守卫（那条守卫专门防这个）。
     ============================================================ */
  function 补缺块(文本, 选项) {
    var o = (选项 && typeof 选项 === 'object') ? 选项 : {};
    var t = String(文本 == null ? '' : 文本);
    var 名 = String(o.名字 == null ? '' : o.名字).trim() || '角色名';
    var 标 = Array.isArray(o.标签) ? o.标签.map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean) : [];
    var 卡型 = String(o.卡型 || 'galgame');
    var 加 = [];
    function 有(块) { return t.indexOf('<' + 块) >= 0 }
    if (!有(块名.人物)) 加.push('<' + 块名.人物 + '>' + 名 + '</' + 块名.人物 + '>');
    if (!有(块名.性格)) 加.push('<' + 块名.性格 + '>' + (标.join(格式.标签分隔符) || '（待写）') + '</' + 块名.性格 + '>');
    if (!有(块名.喜恶)) 加.push('<' + 块名.喜恶 + '>喜欢：（待写）；讨厌：（待写）</' + 块名.喜恶 + '>');
    if (!有(块名.标签)) 加.push(格式.标签行起 + 标.join(格式.标签分隔符) + 格式.标签行止);
    if (卡型 === 'galgame' && !有(块名.演法)) {
      加.push('<' + 块名.演法 + '>' + String.fromCharCode(10) +
        格式.演法档名.map(function (k) { return k + '：（待写）' }).join(String.fromCharCode(10)) +
        String.fromCharCode(10) + '</' + 块名.演法 + '>');
    }
    if (!加.length) return t;
    return t + (t ? String.fromCharCode(10) : '') + 加.join(String.fromCharCode(10));
  }

  /* 唯一写回器：幂等替换/插入标签行（标签只用半角逗号） */  function 写回标签(文本, 标签们) {
    var t = String(文本 == null ? '' : 文本);
    var 词 = [];
    (标签们 || []).forEach(function (x) {
      var 原 = String(x == null ? '' : x).trim();
      if (!原) return;
      var 待 = /[?？]$/.test(原);
      var clean = 原.replace(/[?？]+$/, '').trim();
      if (!clean) return;
      if (词.indexOf(clean + (待 ? '?' : '')) < 0) 词.push(clean + (待 ? '?' : ''));
    });
    if (!词.length) return t;
    var 行 = 格式.标签行起 + 标签归一(词.join(格式.标签分隔符)) + 格式.标签行止;
    var i起 = t.indexOf(格式.标签行起);
    if (i起 >= 0) {
      var i止 = t.indexOf(格式.标签行止, i起 + 格式.标签行起.length);
      if (i止 >= 0) return t.slice(0, i起) + 行 + t.slice(i止 + 格式.标签行止.length);
    }
    var 性格止 = '</' + 块名.性格 + '>';
    if (t.indexOf(性格止) >= 0) return t.replace(性格止, 性格止 + String.fromCharCode(10) + '  ' + 行);
    var 演法起 = '<' + 块名.演法;
    if (t.indexOf(演法起) >= 0) return t.replace(演法起, '  ' + 行 + String.fromCharCode(10) + 演法起);
    return t + String.fromCharCode(10) + '  ' + 行;
  }
  /* 生成完整人物词条（AI 入口 / 骨架 / 测试共用） */
  function 生成人物词条(角色数据, 选项) {
    选项 = 选项 || {};
    var r = (角色数据 && typeof 角色数据 === 'object') ? 角色数据 : {};
    var 卡型 = String(选项.卡型 || '普通卡');
    var 名 = String(r.名字 != null ? r.名字 : (r.名 != null ? r.名 : (r.角色 || ''))).trim() || '角色名';
    var 人设 = (r.人设 && typeof r.人设 === 'object') ? r.人设 : {};
    var 标 = Array.isArray(r.标签) ? r.标签.map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean) : [];
    var 性格 = 标.length ? 标.join(格式.标签分隔符) : String(人设.性格 || r.性格 || '').trim();
    var 喜欢 = String(人设.喜好 || '').trim() || '（待写）';
    var 讨厌 = String(人设.忌讳 || '').trim() || '（待写）';
    var 行 = [];
    行.push('<' + 块名.人物 + (String(r.性别 || '').trim() ? ' 性别="' + 转义(String(r.性别).trim()) + '"' : '') + '>' + 转义(名) + '</' + 块名.人物 + '>');
    行.push('<' + 块名.性格 + '>' + (性格 || '（待写）') + '</' + 块名.性格 + '>');
    行.push('<' + 块名.喜恶 + '>喜欢：' + 喜欢 + '；讨厌：' + 讨厌 + '</' + 块名.喜恶 + '>');
    行.push(格式.标签行起 + (标.length ? 标.join(格式.标签分隔符) : '') + 格式.标签行止);
    if (卡型 === 'galgame') {
      行.push('<' + 块名.演法 + '>');
      格式.演法档名.forEach(function (档) { 行.push(档 + '：' + '（待写）') });
      行.push('</' + 块名.演法 + '>');
    }
    return 行.join(String.fromCharCode(10));
  }
  /* 唯一校验器：返回问题[]（级别 蓝/黄；码/话/修 供体检与一键修） */
  function 校验人物词条(文本, 库, 卡型) {
    库 = Array.isArray(库) ? 库 : [];
    var t = String(文本 == null ? '' : 文本);
    var p = 解析人物词条(t, 库);
    var 出 = [];
    var 缺块 = [];
    if (t.indexOf('<' + 块名.性格) < 0) 缺块.push(块名.性格);
    if (t.indexOf('<' + 块名.喜恶) < 0) 缺块.push(块名.喜恶);
    if (缺块.length) 出.push({ 级别: '红', 码: '缺块', 话: '人物词条缺 ' + 缺块.join(' / ') + ' 块（AI 必须按统一格式写）' });
    if (!p.有标签行) 出.push({ 级别: '蓝', 码: '缺标签行', 话: '人物词条没有 ' + 格式.标签行起 + '…' + 格式.标签行止 + ' 行（解析会退回 <性格> 关键词）——建议补标签行', 修: '关系阶段补标签行' });
    if (p.有标签行 && p.标签.length < 2) 出.push({ 级别: '蓝', 码: '标签不足', 话: '人物标签少于 2 个（建议 2~5 个，否则日常印象只按属性算）', 修: '关系阶段按人设打标签' });
    var 标签原文 = 取块(t, 块名.标签);
    var 原始词 = 标签原文 ? 拆标签(标签原文).map(function (x) { return String(x).replace(/[?？]+$/, '').trim() }).filter(Boolean) : p.标签.slice();
    var 未登记 = 原始词.filter(function (x) { return 库.length && 库.indexOf(x) < 0 });
    if (未登记.length) 出.push({ 级别: '黄', 码: '标签不在库', 话: '标签不在卡内标签库：' + 未登记.join('、') + '（请作者在标签页确认后再用）', 修: '关系阶段登记标签' });
    if (标签原文 && 原始词.filter(function (x) { return x && !/[?？]$/.test(x) }).length < 2) {
      var 未见 = 出.filter(function (x) { return x.码 === '标签不足' }).length;
      if (!未见) 出.push({ 级别: '蓝', 码: '标签不足', 话: '人物标签少于 2 个（建议 2~5 个，否则日常印象只按属性算）', 修: '关系阶段按人设打标签' });
    }
    var 性格标 = [];
    if (库.length && p.性格文本) {
      if (String(卡型 || '') === 'galgame') {
        库.forEach(function (x) { if (x && p.性格文本.indexOf(x) >= 0) 性格标.push(x) });
      } else {
        var 直写标签 = 拆标签(p.性格文本);
        if (直写标签.every(function (x) { return 库.includes(x); })) 性格标 = 直写标签;
      }
    }
    if (p.有标签行 && p.标签.length && 性格标.length) {
      var A = p.标签.slice().sort().join('|'), B = 性格标.slice().sort().join('|');
      if (A !== B) 出.push({ 级别: '黄', 码: '性格标签不一致', 话: '<性格>（' + 性格标.join('、') + '）与 <标签>（' + p.标签.join('、') + '）不是同一组词', 修: '关系阶段按标签重写性格' });
    }
    if (String(卡型 || '') === 'galgame') {
      var 档 = 格式.演法档名;
      var 有档 = 档.filter(function (x) { return String(p.演法 || '').indexOf(x) >= 0 }).length;
      var 旧四 = /陌生|亲密|决裂|普通/.test(String(p.演法 || ''));
      if (!String(p.演法 || '').trim()) 出.push({ 级别: '黄', 码: '缺演法', 话: 'galgame 人物词条必须有 <演法> 六档（' + 档.join(' / ') + '）', 修: '' });
      else if (有档 < 档.length) 出.push({ 级别: '黄', 码: '演法不达标', 话: '<演法> 应为六档（' + 档.join(' / ') + '）' + (旧四 ? '；旧四段写法不达标' : '') + '，目前只找到 ' + 有档 + ' 档', 修: '' });
    }
    return 出;
  }
  /* 所有 AI 提示词共用的一段（人物词条格式 + 标签规则） */
  function 提示词片段(卡型, 选项) {
    var gal = String(卡型 || '') === 'galgame';
    var 面向模型 = !!(选项 && 选项.面向模型);
    var 无词库 = !!(选项 && 选项.无词库);
    var 档 = 格式.演法档名.join(' / ');
    var 行 = [];
    行.push('【人物词条统一格式（普通卡与 galgame 同格式）】');
    行.push('<人物>角色名（性别可写 <人物 性别="女">名字）');
    行.push('<性格>标签1' + 格式.标签分隔符 + '标签2</性格>  ← 必填；标签只用半角逗号，不许中文逗号/顿号/空格');
    行.push('<喜恶>喜欢：…；讨厌：…</喜恶>  ← 必填');
    if (!(面向模型 && 无词库)) {
      行.push(格式.标签行起 + '标签1' + 格式.标签分隔符 + '标签2' + 格式.标签行止 + '  ← 必填；与 <性格> 同一组词（程序解析用，正文不显示）');
    }
    if (gal) 行.push('<' + 块名.演法 + '>  ← Galgame 六档（' + 档 + '），每档 1–2 个态度短语，仅用于演出。不要写具体台词、动作、道具、事件或机制。');
    if (!(面向模型 && 无词库)) {
      行.push('标签规则：每人 2~5 个；只能从本卡标签库里选；想造新词写成 ' + 格式.标签行起 + '温柔' + 格式.标签分隔符 + '嘴硬' + 格式.标签分隔符 + '新词?' + 格式.标签行止 + ' 并在词条行尾写 <!--建议标签:新词-->（只给程序和作者确认，正文不要出现）。');
    }
    return 行.join(String.fromCharCode(10));
  }
  /* 给人看的格式说明（文档 / 接口速查用，不另抄一份） */
  function 规范文本() {
    return 提示词片段('galgame') + String.fromCharCode(10) + String.fromCharCode(10) +
      '普通卡：</' + '演法> 不要求；<性格> / <喜恶> / <标签> 与 galgame 完全同格式。';
  }
  function 普通制作提示(库) {
    var 行 = [
      '普通人物词条：' + ['人物', '性格', '喜恶'].map(function (块) { return '<' + 块 + '>…</' + 块 + '>'; }).join('、') + ' 各自闭合，占独立行；性别只写原文可确认的。',
      '性格用原作支持的短句，喜恶分别保留；标签单独成段，只作表演参考。不要生成六档演法、好感变量或根据标签写入数值。'
    ];
    if (库.length) {
      行.push('本作作者词库：' + JSON.stringify(库) + '。从中按有据的人设选最多 5 个，通常 2～5 个，确无可选则留缺。');
      行.push('使用 ' + 格式.标签行起 + '词1' + 格式.标签分隔符 + '词2' + 格式.标签行止 + '，不用新词、问号标签或建议注释。');
    } else {
      行.push('本作没有保存人物标签库，请保留性格与喜恶文字，省去标签行和建议注释。');
    }
    return 行.join('\n');
  }

  // 只处理本次模型刚生成的词条，作者原有正文交给原保存入口。
  function 普通生成正文(文本, 库) {
    var t = String(文本 == null ? '' : 文本);
    var 标签段 = /<标签(?:\s[^>]*)?>[^<>]*?<\/标签>[ \t]*|<标签(?:\s[^>]*)?>[^<\r\n]*/g;
    var 候选 = (t.match(标签段) || []).flatMap(function (段) { return 解析人物词条(段, 库).标签; });
    var 正文 = t.replace(标签段, '').replace(/<!--[ \t]*建议标签\s*[:：]?[^>]*-->/g, '').trim();
    var 标签 = 库.length ? Array.from(new Set(候选)).slice(0, 5) : [];
    return 标签.length ? 写回标签(正文, 标签) : 正文;
  }

  function 普通改标签(文本, 标签们) {
    var t = String(文本 == null ? '' : 文本);
    var 标签 = 标签归一(标签们.join(格式.标签分隔符));
    var 当前 = /<标签(?:\s[^>]*)?>[^<>]*?<\/标签>|<标签(?:\s[^>]*)?>[^<\r\n]*/;
    if (当前.test(t)) return t.replace(当前, function () {
      return 格式.标签行起 + 标签 + 格式.标签行止;
    });
    return 标签 ? 写回标签(t, 标签们) : t;
  }

  /* ============================================================
     格式附文本 —— 塞进设定库那条「输出格式规定」的最后一节（2026-10-21 夜）
     ------------------------------------------------------------
     用户原话：「设定库的格式词条里面，也要添加标签的书写格式，全部统一，
               正则也要对应写好。」

     为什么要**附**在格式规定后面，而不是让每个作者自己去词条里抄一份：
       · 格式规定那条是 AI 每轮都读的（always），标签写法放在这儿，
         AI 写人物词条时不用另找地方，也不会各张卡写法不一；
       · 标签库是本卡的实际词表 —— 只能从卡里读，抄不进公共文档；
       · 只有这一处生成，改了 `提示词片段` 两边一起变（不会出现
         「这里写半角逗号、那里写顿号」）。

     **普通卡也加**：人物词条格式本来就是两种卡共用的（只有 <演法> 分卡型）。
     ============================================================ */
  function 格式附文本(卡型, 库, 选项) {
    var gal = String(卡型 || '') === 'galgame';
    var 面向模型 = !!(选项 && 选项.面向模型);
    var 词库 = Array.isArray(库) ? 库.map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean) : [];
    var 行 = [];
    行.push('### 人物词条与标签');
    行.push('');
    行.push(面向模型
      ? '（这一节只给程序读取人物词条用；正文、对白、状态栏、预览都不要出现下面的标签、示例或注释。）'
      : '（每个角色第一次出场时按这个写；这一节是设定，不是台词，**不要贴进对话里**。）');
    行.push('');
    String(提示词片段(卡型, 面向模型 ? { 面向模型: true, 无词库: !词库.length } : null)).split(String.fromCharCode(10)).forEach(function (l) { if (l) 行.push(l) });
    行.push('');
    if (词库.length) {
      行.push('本卡标签库（共 ' + 词库.length + ' 个，只能从这里选）：' + 词库.join('、'));
    } else if (面向模型) {
      行.push('本卡标签库还没建：这次不要写 ' + 格式.标签行起 + '行，也不要写 <!--建议标签:…-->；人物词条只写 <人物>/<性格>/<喜恶> 供程序读取。');
    } else {
      行.push('本卡标签库：（还没建）—— 先在工作室的「日常模组」里建几个词，再让 AI 写人物。');
    }
    行.push('');
    if (!(面向模型 && !词库.length)) {
      行.push((面向模型 ? '程序校验示例（只给程序看，不要写进正文）：' : '写法对照（照抄这一行）：') + 格式.标签行起 + (词库.slice(0, 2).join(格式.标签分隔符) || '标签1' + 格式.标签分隔符 + '标签2') + 格式.标签行止);
    }
    行.push('标签只用**半角逗号**；中文逗号 / 顿号 / 空格都会被程序判为不合格（会归一，但最好一次写对）。');
    if (gal) 行.push('<演法> 六档必须写全：' + 格式.演法档名.join(' / ') + '；缺档 AI 就不知道该演多深。');
    return 行.join(String.fromCharCode(10));
  }
  /* ============================================================
     代词（2026-10-26 作者报）
     ------------------------------------------------------------
     性别**本来就有**：写在人设块里（<人物 名字="X" 性别="女">），解析也会带出来。
     问题是界面从来没用它 —— 作者选了男，三问照样叫「她」。

     所以这里给一个唯一出口，界面别自己 if：
       男 → 他　女 → 她　**空 / 认不出 → TA**
     兜底用「TA」不用「他」：拿不准的时候不替作者猜。
     ============================================================ */
  function 代词(性别) {
    var s = String(性别 == null ? '' : 性别).trim();
    if (!s) return 'TA';
    if (/^(男|男性|男他|♂|m|male)/i.test(s)) return '他';
    if (/^(女|女性|女她|♀|f|female)/i.test(s)) return '她';
    return 'TA';
  }

  var API = { 格式: 格式, 标签归一: 标签归一, 标签库: 标签库, 解析人物词条: 解析人物词条, 读六档短演法: 读六档短演法, 同步作者阶段短语: 同步作者阶段短语, 代词: 代词, 写回标签: 写回标签, 生成人物词条: 生成人物词条, 校验人物词条: 校验人物词条, 提示词片段: 提示词片段, 规范文本: 规范文本, 格式附文本: 格式附文本, 补缺块: 补缺块, 普通制作提示: 普通制作提示, 普通生成正文: 普通生成正文, 普通改标签: 普通改标签 };
  try { if (typeof window !== 'undefined') window.人物词条规范 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
