(function (根) {
  'use strict';
  function 文(v, d) { return typeof v === 'string' && v.trim() ? v.trim() : (d || ''); }
  function 布(v, d) { return v === true || v === false ? v : !!d; }
  function 数(v, d) { var n = Number(v); return Number.isFinite(n) ? n : (d == null ? 0 : d); }
  function 复(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; } }
  var 版本 = 1;
  var 训练家境界表 = ['新手', '初级', '中级', '高级', '资深', '专业', '天王级', '冠军级'];
  var 训练家联动表 = [
    { 等级: 1, 境界: '新手', 初始伙伴等级: 5, 可命令等级: 10 },
    { 等级: 2, 境界: '初级', 初始伙伴等级: 15, 可命令等级: 25 },
    { 等级: 3, 境界: '中级', 初始伙伴等级: 25, 可命令等级: 40 },
    { 等级: 4, 境界: '高级', 初始伙伴等级: 35, 可命令等级: 55 },
    { 等级: 5, 境界: '资深', 初始伙伴等级: 45, 可命令等级: 70 },
    { 等级: 6, 境界: '专业', 初始伙伴等级: 55, 可命令等级: 80 },
    { 等级: 7, 境界: '天王级', 初始伙伴等级: 65, 可命令等级: 90 },
    { 等级: 8, 境界: '冠军级', 初始伙伴等级: 75, 可命令等级: 100 }
  ];
  var 难度档表 = [
    { 名: '简单', 简: '敌级 -1 · 敌血 ×0.85 · 敌伤 ×0.8 · 经验 ×1.25（轻松游历）', 敌级差: -1, 道馆级差: -1, 血倍: 0.85, 敌伤倍: 0.8, 经验倍: 1.25, 敌IV下限: 0, 敌训阶差: 0 },
    { 名: '普通', 简: '原版标准数值 · 推荐体验', 敌级差: 0, 道馆级差: 0, 血倍: 1, 敌伤倍: 1, 经验倍: 1, 敌IV下限: 0, 敌训阶差: 0 },
    { 名: '困难', 简: '敌级 +2（道馆 +3）· 敌血 ×1.15 · 敌伤 ×1.15 · 敌方高个体', 敌级差: 2, 道馆级差: 3, 血倍: 1.15, 敌伤倍: 1.15, 经验倍: 1, 敌IV下限: 24, 敌训阶差: 0 },
    { 名: '地狱', 简: '敌级 +4（道馆 +5）· 敌血 ×1.30 · 敌伤 ×1.25 · 满个体 · 敌训 +1 阶', 敌级差: 4, 道馆级差: 5, 血倍: 1.3, 敌伤倍: 1.25, 经验倍: 1, 敌IV下限: 31, 敌训阶差: 1 }
  ];
  var 出生能力表 = [
    { 值: '无', 名: '普通人（无特殊异能）', 简: '凭战术与羁绊一步步成长' },
    { 值: '波导', 名: '波导之力', 简: '共鸣波导，全队防御与特防基础 +1 阶' },
    { 值: '超能', 名: '超能力者', 简: '精神念力感通，全队特攻与特防基础 +1 阶' },
    { 值: '常磐', 名: '常磐之力', 简: '森林亲和治愈，全队攻击与特攻基础 +1 阶' }
  ];
  /* 玩家可在开局页与局内菜单自由开关、调节参数的 10 项完整实装附加 Mod（含神兽馈赠192件多效果与道具五档品阶） */
  var 玩家可选Mod表 = [
    {
      id: 'mod_hp_mul', 名: '对战血量倍率', 简: '双方最大HP按倍率提升，防一击秒杀、更有拉锯演出感',
      默认: false, 参数键: '倍数', 参数名: 'HP倍率', 档位: [1.5, 2, 3], 默认参: 2
    },
    {
      id: 'mod_exp_mul', 名: '成长经验倍率', 简: '对战与训练获取经验按倍率缩放，自由掌控养成节奏',
      默认: false, 参数键: '倍数', 参数名: '经验倍率', 档位: [1.5, 2, 3, 5], 默认参: 2
    },
    {
      id: 'mod_move_mastery', 名: '招式熟练度', 简: '同一招式每实战施展10次威力 +2%（最高 +20%）',
      默认: true, 参数键: '每级', 参数名: '每级加成', 档位: [0.02, 0.04], 默认参: 0.02
    },
    {
      id: 'mod_trainer_level', 名: '训练家境界加成', 简: '训练家境界高于对手时，每高1阶提升全队五维 10%',
      默认: true
    },
    {
      id: 'mod_trainer_trait', 名: '训练家特殊天赋', 简: '启用波导 / 超能 / 常磐之力在战斗中的全队属性阶加成',
      默认: true
    },
    {
      id: 'mod_item_tier', 名: '携带道具五档品阶', 简: '携带物分白/绿/蓝/紫/金五档（按 ×0.5 / ×1 / ×1.25 / ×1.5 / ×2 缩放额外加成）',
      默认: true
    },
    {
      id: 'mod_legend_gift', 名: '神兽本命馈赠（192件）', 简: '战胜71只传说神兽掉落专属多词条本命道具（142件普通+主神兽50件金色极品，可自由携带生效）',
      默认: true
    },
    {
      id: 'mod_legend_buff', 名: '神兽Boss分阶威压', 简: '传说神兽在 75% / 40% 血线依次激发「威压 / 狂化」能力阶提升，更具压迫感',
      默认: false
    },
    {
      id: 'mod_pk_legend_150', 名: '传说神兽越限', 简: '开启后一级神Lv.150 / 二级神与幻兽Lv.120；关闭则统一封顶Lv.100',
      默认: true
    },
    {
      id: 'mod_pk_level_press', 名: '等级压制小真伤', 简: '低等级受高等级攻击时附带微弱保底真伤，体现实力差距',
      默认: true
    }
  ];

  function 训练家联动物(等级或境) {
    var n = Number(等级或境);
    if (Number.isInteger(n) && n >= 1 && n <= 8) return 复(训练家联动表[n - 1]);
    var s = 文(等级或境), idx = 训练家境界表.indexOf(s);
    if (idx >= 0) return 复(训练家联动表[idx]);
    return 复(训练家联动表[0]);
  }
  function 难度规格(名) {
    var s = 文(名);
    for (var i = 0; i < 难度档表.length; i++) if (难度档表[i].名 === s) return 复(难度档表[i]);
    return 复(难度档表[1]);
  }
  function 默认玩家Mod(卡Mod) {
    var 源开 = (卡Mod && (卡Mod.开启 || 卡Mod.开)) || {};
    var 源参 = (卡Mod && 卡Mod.参数) || {};
    var 开 = {}, 参 = {};
    玩家可选Mod表.forEach(function (m) {
      开[m.id] = Object.prototype.hasOwnProperty.call(源开, m.id) ? !!源开[m.id] : !!m.默认;
      if (m.参数键) {
        var v = 源参[m.id] && 源参[m.id][m.参数键];
        参[m.id] = {};
        参[m.id][m.参数键] = Number.isFinite(Number(v)) ? Number(v) : m.默认参;
      }
    });
    return { 开启: 开, 参数: 参 };
  }
  /* 将卡内作者 Mod 配置与玩家在开局/局内保存的开局配置合成为本场生效配置 */
  function 合成生效Mod(卡Mod, 开局配) {
    var 基 = 复(卡Mod) || { 开启: {}, 参数: {} };
    基.开启 = Object.assign({}, 基.开 || {}, 基.开启 || {});
    delete 基.开;
    基.参数 = Object.assign({}, 基.参数 || {});
    var pMod = 开局配 && 开局配.Mod && typeof 开局配.Mod === 'object' ? 开局配.Mod : null;
    var pPar = 开局配 && 开局配.Mod参数 && typeof 开局配.Mod参数 === 'object' ? 开局配.Mod参数 : null;
    if (pMod) {
      Object.keys(pMod).forEach(function (id) {
        if (typeof pMod[id] === 'boolean') 基.开启[id] = pMod[id];
      });
    }
    if (pPar) {
      Object.keys(pPar).forEach(function (id) {
        if (!pPar[id] || typeof pPar[id] !== 'object') return;
        基.参数[id] = Object.assign({}, 基.参数[id] || {});
        Object.keys(pPar[id]).forEach(function (k) {
          var n = Number(pPar[id][k]);
          if (Number.isFinite(n)) 基.参数[id][k] = n;
        });
      });
    }
    if (基.开启.mod_legend_gift === true) {
      /* 神兽馈赠依赖道具品阶投影，开启神兽馈赠时自动联动开启道具品阶 */
      基.开启.mod_item_tier = true;
    }
    if (基.开启.mod_legend_buff === true) {
      var lb = Object.assign({}, 基.参数.mod_legend_buff || {});
      var 有血线 = (Number(lb.血线1) > 0) || (Number(lb.血线2) > 0) || (Number(lb.血线3) > 0);
      if (!有血线) {
        基.参数.mod_legend_buff = Object.assign(lb, {
          层数: 2, 血线1: 75, 攻1: 1, 防1: 1, 速1: 0,
          血线2: 40, 攻2: 1, 防2: 0, 速2: 1,
          血线3: 0, 攻3: 0, 防3: 0, 速3: 0
        });
      }
    }
    return 基;
  }

  var 默认 = {
    版本: 版本, 开场ID: '', 玩家: { 名字: '', 性别: '', 训练家称号: '', 自述: '' },
    地区: '', 初始搭档: '', 训练家等级: 0, 训练家境界: '', 出生能力: '', 难度: '',
    劲敌: { 性别: '', 名字: '' },
    Mod: {}, Mod参数: {}, 台词: { Mega: '', Z招式: '', 太晶化: '', 极巨化: '' }
  };
  function 规范(input, opt) {
    var o = input || {}, p = o.玩家 || {}, r = o.劲敌 || {}, x = o.Mod || o.mod || {}, xp = o.Mod参数 || {}, t = o.台词 || {};
    var 等级Raw = Number(o.训练家等级);
    var 境界Raw = 文(o.训练家境界);
    var 训练家等级 = (Number.isInteger(等级Raw) && 等级Raw >= 1 && 等级Raw <= 8)
      ? 等级Raw
      : (训练家境界表.indexOf(境界Raw) >= 0 ? 训练家境界表.indexOf(境界Raw) + 1 : 0);
    var 训练家境界 = 训练家等级 > 0 ? 训练家境界表[训练家等级 - 1] : '';
    var 难度Raw = 文(o.难度);
    var 难度 = 难度档表.some(function (d) { return d.名 === 难度Raw; }) ? 难度Raw : '';
    var 能力Raw = 文(o.出生能力);
    var 出生能力 = 出生能力表.some(function (a) { return a.值 === 能力Raw; }) ? 能力Raw : '';
    var out = {
      版本: 版本, 开场ID: 文(o.开场ID),
      玩家: { 名字: 文(p.名字 || o.玩家名字), 性别: 文(p.性别 || o.玩家性别), 训练家称号: 文(p.训练家称号), 自述: 文(p.自述) },
      地区: 文(o.地区), 初始搭档: 文(o.初始搭档 || o.搭档),
      训练家等级: 训练家等级, 训练家境界: 训练家境界, 出生能力: 出生能力, 难度: 难度,
      劲敌: { 性别: 文(r.性别 || o.劲敌性别), 名字: 文(r.名字 || o.劲敌名字) },
      Mod: {}, Mod参数: {}, 台词: { Mega: 文(t.Mega), Z招式: 文(t.Z招式), 太晶化: 文(t.太晶化), 极巨化: 文(t.极巨化) }
    };
    Object.keys(x).forEach(function (k) { out.Mod[k] = 布(x[k], false); });
    if (opt && opt.Mod) Object.keys(opt.Mod).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(out.Mod, k)) out.Mod[k] = 布(opt.Mod[k], false); });
    if (xp && typeof xp === 'object' && !Array.isArray(xp)) {
      Object.keys(xp).forEach(function (id) {
        if (!xp[id] || typeof xp[id] !== 'object' || Array.isArray(xp[id])) return;
        var 行 = {};
        Object.keys(xp[id]).forEach(function (k) {
          var n = Number(xp[id][k]);
          if (Number.isFinite(n)) 行[k] = n;
        });
        if (Object.keys(行).length) out.Mod参数[id] = 行;
      });
    }
    return out;
  }
  function 校验(input, opt) {
    var o = 规范(input, opt), e = [];
    if (!o.玩家.名字) e.push('玩家名字不能为空');
    if (o.玩家.性别 && ['男', '女', '其他'].indexOf(o.玩家.性别) < 0) e.push('玩家性别无效');
    if (o.劲敌.性别 && ['男', '女'].indexOf(o.劲敌.性别) < 0) e.push('劲敌性别必须为男或女');
    if (o.玩家.性别 && o.劲敌.性别 && o.玩家.性别 === o.劲敌.性别) e.push('劲敌性别应与玩家不同');
    if (opt && Array.isArray(opt.地区) && o.地区 && opt.地区.indexOf(o.地区) < 0) e.push('地区不在当前卡的候选中');
    if (opt && Array.isArray(opt.搭档) && o.初始搭档 && opt.搭档.indexOf(o.初始搭档) < 0) e.push('初始搭档不在当前地区候选中');
    return { 好: e.length === 0, 错误: e, 配置: o };
  }
  function 补丁(input, meta) {
    var o = 规范(input), m = meta || {};
    return { 宝可梦_开局配置: JSON.stringify(o), 宝可梦_开局配置版本: String(版本), 宝可梦_开局配置会话: 文(m.会话ID) };
  }
  function 键(input) { var o = input || {}; return 'pk-start:' + 文(o.卡ID, 'card') + ':' + 文(o.会话ID || o.对话ID, 'conversation'); }
  function 保存本地(input) { var o = input || {}, k = 键(o), v = 规范(o.配置); try { localStorage.setItem(k, JSON.stringify(v)); return { 好: true, 键: k, 配置: v }; } catch (e) { return { 好: false, 键: k, 因: e.message }; } }
  function 读取本地(input) { var k = 键(input); try { var x = localStorage.getItem(k); return x ? { 好: true, 键: k, 配置: 规范(JSON.parse(x)) } : { 好: false, 键: k, 因: '没有开局配置' }; } catch (e) { return { 好: false, 键: k, 因: e.message }; } }
  function 锁(input) { var o = input || {}; return { 卡ID: 文(o.卡ID), 会话ID: 文(o.会话ID || o.对话ID), 配置版本: 版本, 锁定时间: new Date().toISOString() }; }

  function 有键(o, k) { return Object.prototype.hasOwnProperty.call(o || {}, k); }
  function 校验已存(变量, 会话ID) {
    var v = 变量 && typeof 变量 === 'object' && !Array.isArray(变量) ? 变量 : {};
    var 会话 = 文(会话ID);
    function 坏(因) { return { 好: false, 因: 因, 配置: null }; }
    if (!有键(v, '宝可梦_开局配置')) return 坏('缺少开局配置变量：宝可梦_开局配置');
    if (!有键(v, '宝可梦_开局配置版本')) return 坏('缺少开局配置版本变量，无法确认协议版本');
    if (!有键(v, '宝可梦_开局配置会话')) return 坏('缺少开局配置会话变量，无法确认属于哪个对话');
    var 原 = v['宝可梦_开局配置'];
    if (原 == null || String(原).trim() === '') return 坏('本对话还没有已保存的开局配置');
    if (typeof 原 !== 'string') return 坏('开局配置不是字符串（宿主变量类型不符）');
    var 解;
    try { 解 = JSON.parse(原); } catch (e) { return 坏('开局配置不是合法JSON：' + 文(e && e.message, '解析失败')); }
    if (!解 || typeof 解 !== 'object' || Array.isArray(解)) return 坏('开局配置不是对象');
    var 存版本 = 文(v['宝可梦_开局配置版本']), 存会话 = 文(v['宝可梦_开局配置会话']);
    if (存版本 !== String(版本)) return 坏('开局配置版本不符：存的是 ' + (存版本 || '空') + '，当前协议是 ' + 版本);
    if (!会话) return 坏('无法确认当前会话，不能判断开局配置是否属于本对话');
    if (!存会话) return 坏('开局配置没有记录会话ID（旧版本写入），已忽略');
    if (存会话 !== 会话) return 坏('开局配置不属于当前对话：存的是 ' + 存会话 + '，当前是 ' + 会话);
    return { 好: true, 因: '', 配置: 规范(解) };
  }
  function 锁比对(锁, 当前, 卡ID) {
    var s = 锁 && typeof 锁 === 'object' && !Array.isArray(锁) ? 锁 : null;
    var c = 当前 && typeof 当前 === 'object' && !Array.isArray(当前) ? 当前 : { 会话ID: 当前, 卡ID: 卡ID };
    function 回(因) { return { 好: false, 因: 因 }; }
    if (!s) return 回('没有旧锁');
    var 锁卡 = 文(s.卡ID), 锁会话 = 文(s.会话ID || s.对话ID), 锁版本 = 文(s.配置版本);
    if (!锁卡) return 回('旧锁缺少卡ID，已过期');
    if (!锁版本) return 回('旧锁缺少配置版本，已过期');
    if (!锁会话) return 回('旧锁缺少会话ID，已过期');
    var 当前卡 = 文(c.卡ID), 当前会话 = 文(c.会话ID || c.对话ID);
    if (!当前卡) return 回('无法确认当前卡ID，不能沿用旧锁');
    if (!当前会话) return 回('无法确认当前会话，不能沿用旧锁');
    if (锁卡 !== 当前卡) return 回('旧锁属于另一张卡：' + 锁卡 + ' ≠ ' + 当前卡);
    if (锁版本 !== String(版本)) return 回('旧锁的配置版本已过期：' + 锁版本 + ' ≠ ' + 版本);
    if (锁会话 !== 当前会话) return 回('旧锁属于另一个对话：' + 锁会话 + ' ≠ ' + 当前会话);
    return { 好: true, 因: '' };
  }
  根.宝可梦开局配置 = {
    版本: 版本, 默认: 复(默认),
    训练家境界表: 训练家境界表.slice(), 训练家联动表: 复(训练家联动表), 难度档表: 复(难度档表),
    出生能力表: 复(出生能力表), 玩家可选Mod表: 复(玩家可选Mod表),
    训练家联动物: 训练家联动物, 难度规格: 难度规格, 默认玩家Mod: 默认玩家Mod, 合成生效Mod: 合成生效Mod,
    规范: 规范, 校验: 校验, 补丁: 补丁, 键: 键, 保存本地: 保存本地, 读取本地: 读取本地, 锁: 锁, 校验已存: 校验已存, 锁比对: 锁比对
  };
})(typeof window !== 'undefined' ? window : globalThis);
