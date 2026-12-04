/* 收藏只读投影。目录不等于奖励池；目录位始终指向作者奖励配置。
 * 道具表、Z规则显式传入，源码重建不借用宿主隐式全局。返回文本由界面统一转义。+ */
(function(根){
  function 建立(){
    function 有(o,k){return !!o&&Object.prototype.hasOwnProperty.call(o,k);}
    function 文(x){return typeof x==='string'?x.trim():'';}
    function 列(x){return Array.isArray(x)?x:[];}
    function ID(x){return typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x)&&!['__proto__','prototype','constructor'].includes(x);}
    function 馆ID(x){return typeof x==='string'&&x.trim().length>0&&x.length<=160&&!/[<>]/.test(x)&&!['__proto__','prototype','constructor'].includes(x);}
    function 数(x){return Number.isFinite(Number(x))?Math.max(0,Math.floor(Number(x))):0;}
    function 账(x){if(typeof x==='string'){try{x=JSON.parse(x);}catch(e){return {};}}return x&&x.版本===1?x:{};}
    function 源文(s,c){
      if(!s||typeof s!=='object')return '';
      var e=列(c.遭遇表).find(function(e){return ID(e.id)&&e.id===s.遭遇ID&&e.地区===s.地区;});
      if(e)return 文(e.地区)+' · '+文(e.名||e.id)+(ID(s.战斗ID)?' · '+s.战斗ID:'');
      var 类=文(s.来源);
      if(类==='演示预授')return '演示预授 · '+文(s.地区);
      if(类==='剧情'||类==='事件'){var 号=文(s.来源ID);return ID(号)?类+' · '+文(s.地区)+' · '+号:'';}
      if(类==='战斗奖励'){var 号=文(s.战斗ID)||文(s.来源ID);return ID(号)?类+' · '+文(s.地区)+' · '+号:'';}
      return '';
    }
    function 关键库存(o){
      o=o||{};var c=o.配置||{},a=账(o.账),登记=列(c.道具表),表=列(o.道具表),规则=o.Z规则||{},目录=new Map(),可训练家=new Set(列(o.训练家可装)),训练家明细=o.训练家装备明细&&typeof o.训练家装备明细==='object'?o.训练家装备明细:{};
      function 类(t){if(t.mod==='mod_legend_gift'||t.馈赠)return ['神兽馈赠',文(t.来源神兽原名)+' · '+文(t.馈赠)+' '+(t.馈赠槽位||'')];var 效=列(t.效果),m=效.find(function(e){return e.类型==='形态变化'&&e.方式==='超进化';});
        if(m){var 到=m.变化到||{};return ['Mega',Object.keys(到).filter(ID).map(function(k){return k+' → '+文(到[k]);}).join(' / ')];}
        if(效.some(function(e){return e.类型==='Z结晶';})||t.机制==='z'){var z=有(规则,t.id)?规则[t.id]:{};return ['Z',文(z.属性)?'属性 · '+z.属性:列(z.物种).length?'专属 · '+z.物种.join(' / '):'未登记属性或专属规则'];}
        if(t.机制==='mega')return ['Mega',列(t.物种).join(' / ')];
        if(t.机制==='gmax')return ['极巨','资格'];if(t.机制==='tera')return ['太晶','资格'];return ['其他关键道具','作者登记'];}
      表.forEach(function(t){if(ID(t.id)&&(['Mega','Z','神兽馈赠'].includes(类(t)[0])))目录.set(t.id,t);});
      登记.forEach(function(t){if(ID(t.id)&&!目录.has(t.id))目录.set(t.id,表.find(function(d){return d.id===t.id;})||t);});
      var 条目=[];目录.forEach(function(t,id){var 位=登记.findIndex(function(d){return d.id===id;}),d=位<0?null:登记[位],分类=类(t),库存=有(a.库存,id)?数(a.库存[id]):0;
        var 来源=列(a.来源&&有(a.来源,id)?a.来源[id]:[]).map(function(s){return 源文(s,c);}).filter(Boolean),已装备=[];
        [['队伍',o.队伍],['盒子',o.盒子]].forEach(function(pair){列(pair[1]).forEach(function(p,i){if(!p||typeof p!=='object')return;var 持=列(p.携带).concat(列(p.装备),p.携带道具||[],p.持物||[]),命中=持.some(function(v){var k=typeof v==='object'&&v?v.id||v.原名||v.名:v;return k===id||k===t.名||k===t.原名;});
          var 授=ID(p.个体ID)&&有(a.授予,p.个体ID+':'+id)?a.授予[p.个体ID+':'+id]:null;
          var 资格=!!(d&&!d.携带&&p.机制资格&&有(p.机制资格,d.机制)&&p.机制资格[d.机制]===true);
          if(命中||资格){var s=授&&源文(授.来源,c)||d&&p.资格来源&&源文(p.资格来源[d.机制],c);已装备.push(pair[0]+' '+(i+1)+' · '+文(p.昵称||p.名||p.原名||p.个体ID)+(s?' · '+s:''));}
        });});
        var 可装训练家=可训练家.has(id),明细=可装训练家&&d&&文(d.机制)?训练家明细[文(d.机制)]:null,已装物=明细&&typeof 明细==='object'?明细.道具ID:'',训练家已装=!!(可装训练家&&已装物===id),训练家同机制=!!(可装训练家&&已装物&&已装物!==id);
        if(训练家已装)已装备.push('训练家');
        var 可追溯=!!(d&&列(a.来源&&有(a.来源,id)?a.来源[id]:[]).some(function(s){return s&&s.地区===d.地区&&源文(s,c);}));
        var 锁=位<0?'作者未登记奖励道具，目录仅供查看':!库存?'没有可消费库存':!可追溯?'库存没有可核验的奖励来源':分类[0]==='神兽馈赠'?'请在宝可梦个体资料的持物管理中装备':'';
        if(训练家已装)锁='训练家已装备此机制';
        else if(训练家同机制)锁='训练家已装备同机制的另一件';
        条目.push({目录位:位,id:id,名:文(t.名||d&&d.名||id),类别:分类[0],副类:分类[1],地区:文(d&&d.地区),库存:库存,已装备:已装备,来源:来源,定义来源:文(t.来源神兽原名),可使用:!锁,锁定原因:锁,训练家:可装训练家,训练家同机制:训练家同机制});
      });
      条目.sort(function(x,y){return Number(y.库存>0)-Number(x.库存>0)||Number(y.已装备.length>0)-Number(x.已装备.length>0)||x.类别.localeCompare(y.类别,'zh-CN')||x.副类.localeCompare(y.副类,'zh-CN')||x.id.localeCompare(y.id);});
      return {条目:条目,显示目录:true,提示:文(o.提示)};
    }
    function 徽章(o){o=o||{};var c=o.配置||{},a=账(o.账),条目=[],见=new Set();
      Object.keys(a.战斗||{}).forEach(function(id){if(!ID(id))return;var r=a.战斗[id];if(!r||r.胜利!==true||r.首通!==true||!数(r.徽章))return;
        var e=列(c.遭遇表).find(function(e){return ID(e.id)&&e.id===r.遭遇ID&&e.地区===r.地区&&e.类型==='道馆'&&馆ID(e.道馆ID);});if(!e)return;
        var k=e.地区+':'+e.道馆ID;if(见.has(k))return;见.add(k);
        条目.push({名:文(e.徽章名)||文(e.名)+'徽章',地区:文(e.地区),道馆:文(e.名||e.道馆ID),获得记录:[{战斗ID:id,遭遇ID:e.id,数量:数(r.徽章)}]});
      });return {条目:条目,总数:Math.max(数(o.总数),条目.reduce(function(n,t){return n+t.获得记录[0].数量;},0))};}
    return {关键库存:关键库存,徽章:徽章};
  }
  var API=建立();API.源码=function(){return 'window.宝可梦收藏=('+建立.toString()+')();';};if(根)根.宝可梦收藏=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
