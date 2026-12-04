/* 四机制资格唯一闸。纯函数；账由战斗态持有并随瘦态保存。
 * 资格不执行战斗效果；只有真实 X用 成功后才调用记账。
 * 源码() 可直接拼入生成页，工厂无外部闭包依赖。
 */
(function (根) {
  function 建立() {
    var 装备门槛 = Object.freeze({获得:'获得个体资格', 训练家:'训练家已装备', 携带:'宝可梦携带指定道具', 无:'无额外装备条件'});
    function 文(x) { return x == null ? '' : String(x).trim(); }
    function 列(x) { return Array.isArray(x) ? x : (x == null || x === '' ? [] : [x]); }
    function 净(x) { return 文(x).normalize('NFKC').replace(/\s/g, '').toLowerCase(); }
    function 规范(x) {
      var s = 净(x), 表 = { mega:'mega', mega进化:'mega', 超级进化:'mega', z:'z', z招式:'z', gmax:'gmax', dynamax:'gmax', 极巨化:'gmax', tera:'tera', 太晶化:'tera', 钛晶化:'tera' };
      return 表[s] || '';
    }
    function 拒(码, 因) { return { 可:false, 码:码, 因:因 }; }
    function 新账() { return { 单位:{}, 次数:{} }; }
    // NPC 自己登记的机制装备只允许极巨/太晶：Mega 走石头、Z 走纯晶，二者不是训练家装备。
    function 合法训练家装备(x) { var id = 规范(x); return id === 'gmax' || id === 'tera'; }
    function 训练家装备表(x) {
      var 出 = {};
      if (x && typeof x === 'object' && !Array.isArray(x)) {
        Object.keys(x).forEach(function(k) { var id = 规范(k); if ((id === 'gmax' || id === 'tera') && x[k] === true) 出[id] = true; });
        return 出;
      }
      var 列 = Array.isArray(x) ? x : (x == null || x === '' ? [] : [x]);
      列.forEach(function(v) { var id = 规范(v); if (id === 'gmax' || id === 'tera') 出[id] = true; });
      return 出;
    }
    // pk-道具只保留了「Z结晶」分类，丢失属性/物种/招式关联。
    // 精确id表补回关系；不把名字不明的「通用纯晶」当万能装备。
    function Z规则() {
      var 出 = {}, ids = ['normalium','firium','waterium','electrium','grassium','icium','fightinium','poisonium','groundium','flyinium','psychium','buginium','rockium','ghostium','dragonium','darkinium','steelium','fairium'];
      var 系 = ['一般','火','水','电','草','冰','格斗','毒','地面','飞行','超能','虫','岩石','幽灵','龙','恶','钢','妖精'];
      ids.forEach(function(x,i) { 出['it_'+x+'z'] = {属性:系[i]}; });
      var 专 = [
        ['pikanium',['Pikachu'],'Volt Tackle','伏特攻击'],
        ['pikashunium',['Pikachu-Original','Pikachu-Hoenn','Pikachu-Sinnoh','Pikachu-Unova','Pikachu-Kalos','Pikachu-Alola','Pikachu-Partner','Pikachu-World'],'Thunderbolt','十万伏特'],
        ['aloraichium',['Raichu-Alola'],'Thunderbolt','十万伏特'],
        ['decidium',['Decidueye'],'Spirit Shackle','缝影'],
        ['incinium',['Incineroar'],'Darkest Lariat','DD金勾臂'],
        ['primarium',['Primarina'],'Sparkling Aria','泡影的咏叹调'],
        ['tapunium',['Tapu Koko','Tapu Lele','Tapu Bulu','Tapu Fini'],'Nature’s Madness','自然之怒'],
        ['marshadium',['Marshadow'],'Spectral Thief','暗影偷盗'],
        ['snorlium',['Snorlax'],'Giga Impact','终极冲击'],
        ['eevium',['Eevee'],'Last Resort','珍藏'],
        ['mewnium',['Mew'],'Psychic','精神强念'],
        ['ultranecrozium',['Necrozma-Ultra'],'Photon Geyser','光子喷涌'],
        ['solganium',['Solgaleo','Necrozma-Dusk-Mane'],'Sunsteel Strike','流星闪冲'],
        ['lunalium',['Lunala','Necrozma-Dawn-Wings'],'Moongeist Beam','暗影之光'],
        ['mimikium',['Mimikyu','Mimikyu-Busted'],'Play Rough','嬉闹'],
        ['lycanium',['Lycanroc','Lycanroc-Midnight','Lycanroc-Dusk'],'Stone Edge','尖石攻击'],
        ['kommonium',['Kommo-o'],'Clanging Scales','鳞片噪音']
      ];
      专.forEach(function(x){出['it_'+x[0]+'z']={物种:x[1],招式:[x[2],x[3]]};});
      return 出;
    }
    function 键(c) {
      var u = c.单位 || {}, d = u.档 || u;
      var id = 文(d.个体ID || u.个体ID || c.个体ID);
      return 文(c.侧) + ':' + (id ? 'id:' + id : String(c.队号));
    }
    function 资格(id, c) {
      c = c || {}; id = 规范(id);
      if (!id) return 拒('未知机制', '不认识这个机制');
      var u = c.单位, d = u && (u.档 || u), o = c.开关 || {}, r = c.规则 || {};
      if (!u) return 拒('无单位', '场上没有宝可梦');
      if (u.当前生命 != null && !(Number(u.当前生命) > 0)) return 拒('无法战斗', '宝可梦已经失去战斗能力');
      var 开关键 = {mega:'Mega', z:'Z', gmax:'极巨化', tera:'钛晶化'}[id];
      if (o[开关键] === false) return 拒('世界关闭', '世界规则关闭了这个机制');
      if (c.侧 === '敌' && o.NPC用机制 === false) return 拒('NPC关闭', '世界规则禁止对手使用机制');
      var 标 = 列(d.机制 == null ? (d.机制标签 == null ? d.标签 : d.机制标签) : d.机制)
        .join(',').split(/[,，、;；\s]+/).filter(Boolean).map(规范);
      if (标.length && 标.indexOf(id) < 0) return 拒('未配置', '这只宝可梦没有配置这个机制');
      if (c.侧 !== '我' && !标.length) return 拒('未授权', '对手没有机制授权标签');
      var 账 = c.账 || 新账();
      if ((c.侧 !== '我' && c.侧 !== '敌') || !Number.isInteger(c.队号) || c.队号 < 0)
        return 拒('缺身份', '缺少固定队伍位置，不能可靠记录机制次数');
      var 已 = 账.单位 && 账.单位[键(c)];
      if (已 || d.已Mega || d.已经太晶 || u.极巨 || u.钛晶 && u.钛晶.已开)
        return 拒('单位已用', '这只宝可梦本场已经使用过一种机制，不能再使用其他机制');
      if (账.次数 && 账.次数[c.侧 + ':' + id]) return 拒('本场已用', '这一方本场已经使用过这个机制');
      var 表 = 列(c.道具表), 持有 = 列(d.携带).map(function(x) {
        var n = 净(x && typeof x === 'object' ? (x.id || x.原名 || x.名) : x);
        return 表.filter(function(t) { return [t.id,t.原名,t.名].some(function(v){return 净(v) === n;}); })[0];
      }).filter(Boolean);
      if (id === 'mega') {
        var 形 = c.形, 基 = 文(c.基名 || d.原名);
        if (!形 || !文(形.原名)) return 拒('缺形态', '没有可用的 Mega 形态数据');
        if (!持有.some(function(t) { return 列(t.效果).some(function(e) {
          return e.类型 === '形态变化' && e.方式 === '超进化' && e.变化到 && e.变化到[基] === 形.原名;
        }); })) return 拒('缺进化石', '需要携带与宝可梦及目标形态匹配的进化石');
      }
      if (id === 'z') {
        var 招 = c.招;
        if (!招 || !(Number(招.威力) > 0)) return 拒('缺招式', '请选择能够转为 Z 招式的攻击招式');
        var pp=d.招式PP && d.招式PP[招.原招名 || 招.原招 || 招.名];
        if(pp && !(Number(pp.当前)>0))return 拒('招式PP耗尽','这个原招式已经没有PP，不能发动Z招式');
        if (列(招.衍生).some(function(x){return x === 'Z招式' || x === '极巨招式';})) return 拒('已转换', '机制招式不能再次转换');
        var 匹配 = 持有.some(function(t) {
          var 约 = (r.Z晶石 || Z规则())[t.id];
          if (!约) return false;
          if (约.属性 && 约.属性 !== 招.元素) return false;
          if (约.物种 && 列(约.物种).indexOf(d.原名) < 0) return false;
          if (约.招式 && !列(约.招式).some(function(n){return n === 招.名 || n === 招.原名;})) return false;
          return !!(约.属性 || 约.物种 && 约.招式);
        });
        if (!匹配) return 拒('缺匹配纯晶', '需要携带与属性匹配的 Z 纯晶；专属纯晶还需匹配物种和原招式');
      }
      if (id === 'gmax' || id === 'tera') {
        var 门 = r.装备门槛 && r.装备门槛[id];
        if (typeof 门 !== 'string' || !Object.hasOwn(装备门槛,门)) return 拒('规则待选', '尚未选择此机制的装备规则');
        if (门 === '获得' && !(d.机制资格 && d.机制资格[id] === true))
          return 拒('未获得资格', '这只宝可梦尚未获得'+(id === 'gmax' ? '极巨化' : '太晶化')+'关键道具资格，请通过对应地区的霸主掉落或道馆奖励获得');
        var 训练家装备 = 训练家装备表(c.训练家装备);
        if (门 === '训练家' && !(训练家装备[id] === true)) return 拒('缺训练家装备', '训练家没有对应机制装备');
        if (门 === '携带') {
          var 需 = r.机制道具 && r.机制道具[id];
          if (!列(需).length || !持有.some(function(t){return 列(需).indexOf(t.id) >= 0;})) return 拒('缺携带装备', '宝可梦没有携带对应机制道具');
        }
        if (id === 'tera' && (!文(c.属性) || !列(c.属性系).length || 列(c.属性系).indexOf(c.属性) < 0))
          return 拒('缺太晶属性', '需要选择已登记的太晶属性');
      }
      return { 可:true, 码:'', 因:'' };
    }
    // 返回新账，不修改入参；同一身份使用过任何机制后都不能再次记账。
    function 记账(账, 侧, 队号, id, 个体ID) {
      id = 规范(id);
      if (!id || ['我','敌'].indexOf(侧) < 0 || !Number.isInteger(队号) || 队号 < 0) throw new Error('机制记账身份无效');
      var 出 = JSON.parse(JSON.stringify(账 || 新账())), k = 键({侧:侧,队号:队号,个体ID:个体ID});
      出.单位 = 出.单位 || {}; 出.次数 = 出.次数 || {};
      if (出.单位[k] || 出.次数[侧 + ':' + id]) throw new Error('机制已使用，拒绝重复记账');
      出.单位[k] = id; 出.次数[侧 + ':' + id] = true;
      return 出;
    }
    return { 资格:资格, 新账:新账, 记账:记账, 规范:规范, Z规则:Z规则, 装备门槛:装备门槛, 合法训练家装备:合法训练家装备, 训练家装备表:训练家装备表 };
  }
  var API = 建立();
  API.源码 = function() { return 'window.宝可梦机制约束 = (' + 建立.toString() + ')();'; };
  if (根) 根.宝可梦机制约束 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
