/* 宝可梦资料：只读投影；不建战斗、不抽随机、不补写档案。 */
(function(根) {
  'use strict';
  function 拷(x) { return x == null ? null : JSON.parse(JSON.stringify(x)); }
  function 有(o,k) { return o && Object.prototype.hasOwnProperty.call(o,k); }
  function 投影(单位,上下文) {
    var u=单位||{}, a=u.档||u, c=上下文||{}, D=根.宝可梦数据||{}, G=根.养成值;
    // 始终查宝可梦独立数据库，不能受当前修仙包影响。
    var g=c.图鉴 || (typeof a.图鉴==='object' && a.图鉴) || (D.查图鉴 && D.查图鉴(a.原名||a.图鉴||a.名)) || {};
    var 战中=c.战中===true || !!(u.档 || u.实), o=c.选项||{}, 包=c.规则包 || (D.规则包 && D.规则包()) || {};
    var 种=a.种族值||g.种族值||null, 性=a.性格, 努=a.努力值;
    if(typeof 性==='string') 性=((包.个体成长||{}).性格||[]).filter(function(x){return x.名===性;})[0]||null;
    var 六=u.实 && u.实.角色 && u.实.角色.属性 || a.六维 || null;
    if(!六 && G && 种 && a.等级!=null) {
      // 与单位档案.成长六维一致：缺省IV由养成值归零，EV使用等级既定成长。
      var 成长=G.个体成长(种,a.等级,a.个体值,努,a.性格,{性格表:(包.个体成长||{}).性格});
      努=成长.努力值; 六=成长.六维;
    }
    六=拷(六);
    var 最大=战中 ? (u.最大生命==null?a.最大生命:u.最大生命) : null;
    if(!战中 && 六 && 六.生命!=null) {
      var 战=根.战斗模块;
      if(战 && typeof 战.生命上限==='function') {
        /* 日常资料与真实建战共用同一个出口：道具生命倍率 + 平加，
           再乘血量倍率与神兽加持，只四舍五入一次。 */
        最大=战.生命上限(a,六.生命,Object.assign({},o,{模式:'pokemon'}));
      } else {
        throw Error('宝可梦资料缺少战斗模块.生命上限');
      }
    }
    if(六 && 最大!=null) 六.生命=最大;
    var 当=u.当前生命==null?a.当前生命:u.当前生命;
    if(当==null && !战中) 当=最大;
    var 携=null;
    ['携带','携带道具','装备','持物'].some(function(k){if(有(a,k)){携=a[k];return true;}return false;});
    if(携==null && g.种族值 && Number(a.等级)>0) 携=[];
    var 持=携==null?null:(Array.isArray(携)?携:[携]).filter(function(x){return x!=null&&x!=='';}).map(function(x){
      var id=typeof x==='object'?(x.id||x.名||x.原名):x;
      return Object.assign({},D.查道具 && D.查道具(id)||{},typeof x==='object'?拷(x):{id:id});
    });
    // 战斗消费投影会移除停用效果，资料仍保留原持物身份；查看不恢复效果。
    var 停=Array.isArray(a.停用持物)?a.停用持物:[];
    if(停.length) {
      if(持==null) 持=[];
      停.forEach(function(x){
        var t=D.查道具 && D.查道具(x.id)||{}, id=t.id||x.id;
        if(!持.some(function(y){return y.id===id;})) 持.push(Object.assign({},t,拷(x),{id:id}));
      });
    }
    if(持) 持=持.map(function(x){
      var t=D.查道具 && D.查道具(x.id||x.原名||x.名), 原停=停.filter(function(y){return y.id===x.id;})[0];
      var 原因=原停 && 原停.原因 || (t && t.馈赠 && !(根.Mod层 && typeof 根.Mod层.本场生效==='function' && 根.Mod层.本场生效(o.mod配置,'mod_legend_gift'))?'神兽馈赠或道具品阶未开启':'');
      return Object.assign({},x,{生效:!原因,停用原因:原因});
    });
    var 特=a.特性生效||a.特性||null;
    if(Array.isArray(特)) 特=特.filter(function(t){return Number(t.序)===Number(a.特性选中||1);})[0]||特[0]||null;
    if(!特 && g.特性 && 根.单位档案 && 根.单位档案.特性槽) {
      var 槽=根.单位档案.特性槽(g.特性); 特=槽.filter(function(t){return Number(t.序)===Number(a.特性选中||a.特性槽||1);})[0]||null;
    }
    if(特) 特=Object.assign({},D.查特性 && D.查特性(typeof 特==='object'?(特.名||特.原名):特)||{},typeof 特==='object'?拷(特):{名:特});
    var 模块=根.战斗模块, 态=c.战斗态;
    var 读当前=态 && (u===态.我 || u===态.敌) && 模块 && 模块.当前招式;
    var 招=Array.isArray(a.招式)?a.招式.map(function(m){
      var n=typeof m==='object'?(m.名||m.id):m, z=Object.assign({},D.查招式 && D.查招式(n)||{},typeof m==='object'?拷(m):{名:n});
      // 衍生招式保留原招的 PP 身份，但说明必须属于当前显示的招式。
      if(z.原招ID && z.id!==z.原招ID){
        var 当前资料=D.查招式 && D.查招式(z.id);
        if(当前资料 && 当前资料.id===z.id){
          z.描述=当前资料.描述||当前资料.说明||null;
          z.说明来源=当前资料.说明来源||null;
        }else{z.描述=null;z.说明=null;z.说明来源=null;}
      }
      var 当前=读当前 ? 模块.当前招式(态,u,z) : null;
      if(当前) z=Object.assign(当前.招,{属性:当前.招.元素});
      z.属性=z.属性||z.元素||null; z.描述=z.描述||z.说明||null;
      var 原=z.复制PP键||z.原招名||z.原招||z.名, 池=(a.招式PP||{})[原], pp=u.PP||{};
      var 上=池 && 池.最大!=null?池.最大:z.最大PP!=null?z.最大PP:z.PP!=null?z.PP:z.pp;
      z.最大PP=上==null?null:上; z.PP=z.最大PP;
      z.当前PP=池 && 池.当前!=null?池.当前:pp[z.名]!=null?pp[z.名]:z.当前PP!=null?z.当前PP:战中?null:z.最大PP;
      return z;
    }):null;
    var 状=有(u,'状态')?u.状态:有(a,'状态')?a.状态:null;
    if(状==null && g.种族值 && Number(a.等级)>0) 状=[];
    var 是闪光 = !!(a.闪光 === true || u.闪光 === true);
    var 评定 = (G && typeof G.个体评定 === 'function' && a.个体值 && typeof a.个体值 === 'object') ? G.个体评定(a.个体值) : null;
    var 出=拷({名:a.名||u.名||'未记录',个体ID:a.个体ID,等级:a.等级,闪光:是闪光,个体值:a.个体值,个体评定:评定,努力值:a.努力值,性格:a.性格,
      原名:a.原名||g.原名,昵称:a.昵称,属性:[].concat(u.类型||u.元素||a.类型||a.元素||g.类型||[]),资格来源:a.资格来源,
      种族值:种,当前六维:六,特性:特,持物:持==null?null:持.length?持.map(function(x){return (x.名||x.原名||x.id)+(x.停用原因?'（未生效：'+x.停用原因+'）':'');}).join('、'):'未携带',持物资料:持,
      状态:状,招式:招,当前生命:当==null?null:当,最大生命:最大==null?null:最大,来源:战中?'战中':'日常',
      资料状态:{持物:持==null?'未记录':持.length?'已携带':'未携带',状态:状==null?'未记录':Array.isArray(状)&&!状.length?'无异常':'已记录',六维:战中?'战斗实时面板':a.六维?'档案面板':'养成值计算',个体值:a.个体值==null?'养成值默认零值':'档案',努力值:a.努力值==null?'等级成长默认':'档案'}});
    ['个体ID','等级','个体值','努力值','性格'].forEach(function(k){if(出[k]==null)出[k]=null;});
    出.特性名称=特 && (特.名||特.原名)||null; 出.特性说明=特 && (特.描述||特.说明)||null;
    if(!a.性格) 出.性格说明='未指定，按中性计算';
    return 出;
  }
  var API={投影:投影}; 根.宝可梦资料=API;
  if(typeof module!=='undefined'&&module.exports) module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
