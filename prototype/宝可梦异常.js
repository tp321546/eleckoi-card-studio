/* 宝可梦新增异常施加约束；不清理历史状态，不改变通用叠层/连控/伤害公式。 */
(function(根){
  'use strict';
  var 类型免疫={中毒:['毒','钢'],剧毒:['毒','钢'],灼伤:['火'],灼烧:['火'],麻痹:['电'],冰冻:['冰'],冰封:['冰']};
  var 主要异常=['中毒','剧毒','灼伤','灼烧','麻痹','冰冻','冰封','睡眠'];
  var 特性免疫={ab_limber:['麻痹'],ab_insomnia:['睡眠','哈欠'],ab_vitalspirit:['睡眠','哈欠'],ab_immunity:['中毒','剧毒'],ab_magmaarmor:['冰冻','冰封'],ab_waterveil:['灼伤','灼烧']};
  function 属性(目标){
    var u=目标||{},a=u.档||u,g=a.图鉴&&typeof a.图鉴==='object'?a.图鉴:{};
    var v=u.元素!=null?u.元素:a.元素!=null?a.元素:a.类型!=null?a.类型:g.类型;
    return Array.isArray(v)?v:typeof v==='string'?[v]:[];
  }
  function 状态选项(态,原){
    var o=Object.assign({},原||{}),c=态&&态.选项||{};
    if(c.模式!=='pokemon')return o;
    var 旧=o.免疫判定;
    o.免疫判定=function(目标,id,定义){
      var 已=typeof 旧==='function'?旧(目标,id,定义):'';if(已)return 已;
      var 名=定义&&定义.名||'',免=类型免疫[名]||[],属=属性(目标);
      if(名==='胃液'){
        var B=根.战斗模块,G=根.道具效果,D=根.宝可梦数据;
        if(!B || !B.特性条 || !G || !G.有效携带 || !D || !D.查道具)throw Error('胃液施加缺少特性或持物身份入口');
        var 特=B.特性条(目标 && 目标.档 || 目标);
        if(特 && Array.isArray(特.标志) && 特.标志.includes('cantsuppress'))return '该特性不能被抑制';
        if(G.有效携带(目标,c).some(function(x){var item=D.查道具(x);return item && item.id==='it_abilityshield';}))return '能力护盾保护了特性';
      }
      var 命中=免.filter(function(t){return 属.indexOf(t)>=0;})[0];
      if(命中)return 命中+'属性免疫'+名;
      if(主要异常.indexOf(名)>=0 || 名==='哈欠'){
        var 模块=根.战斗模块;
        if(!模块 || typeof 模块.有效特性条!=='function')throw Error('异常施加缺少有效特性入口');
        var 当前特性=模块.有效特性条(目标),免疫列表=当前特性 && 特性免疫[当前特性.id];
        if(免疫列表 && 免疫列表.indexOf(名)>=0){
          if(typeof o.忽略特性免疫!=='function')return '特性「'+当前特性.名+'」免疫'+名;
          o.忽略特性免疫();
        }
      }
      if(主要异常.indexOf(名)>=0&&目标&&Array.isArray(目标.免疫状态)&&目标.免疫状态.length)return '特性免疫异常状态';
      var 场地=(态.环境 || c.环境 || {}).场地;
      var 防止=场地==='电气场地' && ['睡眠','哈欠'].includes(名) ||
        场地==='薄雾场地' && (主要异常.includes(名) || 名==='混乱');
      if(防止 && 根.战斗模块.受场地保护(态,目标)){
        var 原因=场地+'阻止'+目标.名+(名==='哈欠'?'受到哈欠影响':'陷入'+名);
        if(typeof o.场地拒绝==='function')o.场地拒绝(原因);
        return 原因;
      }
      return '';
    };
    return o;
  }
  // 特性更新是状态变更；不能在施加资格的只读查询中顺便执行。
  function 更新特性(态,目标){
    if(!态 || !态.选项 || 态.选项.模式!=='pokemon' || !目标 || !(目标.当前生命>0))return [];
    var B=根.战斗模块,Z=根.状态;
    if(!B || typeof B.有效特性条!=='function' || !Z || !Z.找)throw Error('特性更新缺少状态或有效特性入口');
    var 特=B.有效特性条(目标),列表=特 && 特性免疫[特.id],事实=[];
    if(!列表)return 事实;
    目标.状态=(目标.状态 || []).filter(function(x){
      var 键=Z.找(态.状态表,x.状态),定=键 && 态.状态表[键],名=定 && 定.名;
      if(主要异常.indexOf(名)<0 || 列表.indexOf(名)<0)return true;
      事实.push({特性ID:特.id,特性名:特.名,状态:键,状态名:名,目标ID:目标.档 && 目标.档.个体ID,目标名:目标.名});
      return false;
    });
    return 事实;
  }
  var API={状态选项:状态选项,更新特性:更新特性};根.宝可梦异常=API;
  if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
