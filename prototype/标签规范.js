/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* 标签规范.js · 战斗标签与日常标签的唯一真源（2026-10-20）
   · 标签对象 {名,作用域,绑定,目标,数值,条件,备注}；同一份库给日常印象与将来的战斗页 */
(function () {
  var 作用域们 = ['战斗', '日常', '通用'];
  var 绑定们 = ['攻击', '防御', '闪避', '受伤', '属性加成', '技能加成', '克制修正', '日常印象', '好感倍率'];
  var 日常名们 = ['外向', '内向', '温柔', '高冷', '傲娇', '元气', '成熟', '幼稚', '认真', '随性', '毒舌', '害羞', '强势', '体贴', '理性', '感性', '懒散', '好奇', '谨慎', '直率', '神秘', '细心', '大胆', '悲观'];
  function 对象(x) {
    x = (typeof x === 'string') ? { 名: x } : (x || {});
    return { 名: String(x.名 == null ? (x.name == null ? '' : x.name) : x.名).trim(), 作用域: 作用域们.indexOf(x.作用域) >= 0 ? x.作用域 : '通用', 绑定: 绑定们.indexOf(x.绑定) >= 0 ? x.绑定 : '日常印象', 目标: String(x.目标 == null ? '' : x.目标), 数值: isFinite(Number(x.数值)) ? Number(x.数值) : 0, 条件: String(x.条件 == null ? '' : x.条件), 备注: String(x.备注 == null ? '' : x.备注) };
  }
  function 标签库默认() { return 日常名们.map(function (n) { return 对象({ 名: n, 作用域: '日常', 绑定: '日常印象', 数值: 0, 备注: '默认日常标签' }) }) }
  function 标签库默认名() { return 标签库默认().map(function (x) { return x.名 }) }
  function 名字们(表) { return (表 || []).map(function (x) { return 对象(x).名 }).filter(Boolean) }
  function 标签库(卡数据) {
    var 卡 = 卡数据 || {};
    try { if (!卡.日常 && typeof CARDINFO !== 'undefined' && CARDINFO) 卡 = CARDINFO['关系阶段表现'] || {} } catch (e) {}
    var 日 = 卡.日常 || {};
    if (Array.isArray(日.标签库) && 日.标签库.length) return 日.标签库.map(对象);
    return 标签库默认();
  }
  function 归一(文本, 库) {
    库 = 库 || 标签库默认();
    var 已知 = 名字们(库);
    var t = String(文本 == null ? '' : 文本).replace(/[，、／/；;]+/g, ',').split(',').map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean);
    var 标签 = [], 建议 = [];
    t.forEach(function (w) {
      var 建 = /[?？]$/.test(w);
      var clean = w.replace(/[?？]+$/, '').trim().slice(0, 12);
      if (!clean) return;
      if (!建 && 已知.indexOf(clean) >= 0) { if (!标签.some(function (x) { return x.名 === clean })) 标签.push(对象(库.filter(function (x) { return 对象(x).名 === clean })[0] || clean)) }
      else if (建议.indexOf(clean) < 0) 建议.push(clean);
    });
    return { 标签: 标签, 建议: 建议 };
  }
  function 校验(标签表, 库) {
    var 表 = Array.isArray(标签表) ? 标签表 : 归一(标签表, 库).标签;
    var 已知 = 名字们(库 || 标签库默认());
    var 问题 = [];
    表.forEach(function (x) {
      var o = 对象(x);
      if (!o.名) 问题.push({ 级别: '红', 码: '空名', 话: '标签名为空' });
      else if (已知.indexOf(o.名) < 0) 问题.push({ 级别: '黄', 码: '不在库', 话: '标签「' + o.名 + '」不在标签库' });
      if (作用域们.indexOf(o.作用域) < 0) 问题.push({ 级别: '黄', 码: '作用域错', 话: o.名 + ' 的作用域该是 战斗/日常/通用' });
      if (绑定们.indexOf(o.绑定) < 0) 问题.push({ 级别: '黄', 码: '绑定错', 话: o.名 + ' 的绑定不认识：' + o.绑定 });
    });
    return 问题;
  }
  function 按作用域(标签表, 域) { var q = String(域 || '').trim(); return (标签表 || []).map(对象).filter(function (o) { return q === '通用' ? (o.作用域 === '通用' || o.作用域 === '战斗' || o.作用域 === '日常') : o.作用域 === q }) }
  function 效果合计(标签们) {
    var 合 = { 攻击: 0, 防御: 0, 闪避: 0, 受伤: 0, 印象: 0, 好感: 0 };
    (标签们 || []).forEach(function (x) {
      var o = 对象(x);
      if (o.绑定 === '攻击' || o.绑定 === '属性加成' || o.绑定 === '技能加成' || o.绑定 === '克制修正') 合.攻击 += o.数值;
      else if (o.绑定 === '防御') 合.防御 += o.数值;
      else if (o.绑定 === '闪避') 合.闪避 += o.数值;
      else if (o.绑定 === '受伤') 合.受伤 += o.数值;
      else if (o.绑定 === '日常印象') 合.印象 += o.数值;
      else if (o.绑定 === '好感倍率') 合.好感 += o.数值;
    });
    return 合;
  }
  var API = { 作用域们: 作用域们, 绑定们: 绑定们, 标签库默认: 标签库默认, 标签库: 标签库, 对象: 对象, 名字们: 名字们, 标签库默认名: 标签库默认名, 归一: 归一, 校验: 校验, 按作用域: 按作用域, 效果合计: 效果合计 };
  try { if (typeof window !== 'undefined') window.标签规范 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
