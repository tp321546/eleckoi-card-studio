/* 捕获事务纯模块。算法：第四世代白金版四次16位摇动判定；
 * 来源 https://github.com/pret/pokeplatinum/blob/main/src/battle/battle_script.c
 * BattleScript_CalcCatchShakes（10076..10213）。物种率来自PokeAPI。
 * 未实现的球明确拒绝；伤害公式gen5与本捕获规则代际独立。
 */
(function(根) {
  function 建立() {
    var 球表 = {
      精灵球:10, 超级球:15, 高级球:20, 大师球:10,
      纪念球:10, 豪华球:10, 治愈球:10, 友友球:10,
      先机球:10, 计时球:10, 黑暗球:15, 捕网球:10, 网纹球:10,
      潜水球:10, 巢穴球:10, 重复球:25, 速度球:10, 沉重球:20,
      月亮球:20, 甜蜜球:20, 梦境球:10, 究极球:10
    };
    function 球倍率十倍(球, 状态们, 上下文) {
      var 基 = 球表[球] || 10;
      if (!上下文 || typeof 上下文 !== 'object') return 基;
      var 回合 = Math.max(1, Math.floor(Number(上下文.回合) || 1));
      var 敌 = 上下文.敌 || {}, 环境 = 上下文.环境 || {};
      var 类型 = [].concat(敌.类型 || 敌.元素 || (敌.图鉴 && 敌.图鉴.类型) || []);
      var 级 = Number(敌.等级) || 20;
      var 种速 = Number((敌.种族值 || (敌.图鉴 && 敌.图鉴.种族值) || {}).速度) || 0;
      var 状 = (状态们 || []).map(function(x){return (typeof x==='string'?x:String(x.状态 || x.名 || x.id || '')).replace(/^st_/,'').toLowerCase();});
      var 睡 = 状.some(function(x){return ['睡眠','sleep','slp'].indexOf(x)>=0;});
      if (球 === '先机球') return 回合 <= 1 ? 40 : 10;
      if (球 === '计时球') return Math.min(40, 10 + Math.max(0, (回合 - 1) * 3));
      if (球 === '黑暗球') return /夜|晚|洞|窟|暗|深海/.test(String(环境.时辰 || '') + String(环境.地形 || '') + String(上下文.所在 || '')) ? 30 : 15;
      if (球 === '捕网球' || 球 === '网纹球') return (类型.indexOf('水') >= 0 || 类型.indexOf('虫') >= 0) ? 35 : 10;
      if (球 === '潜水球') return (类型.indexOf('水') >= 0 || /海|港|水|湖|河|滩|岛/.test(String(环境.地形 || '') + String(上下文.所在 || ''))) ? 35 : 10;
      if (球 === '巢穴球') return 级 < 30 ? Math.min(36, Math.max(10, 41 - 级)) : 10;
      if (球 === '速度球') return 种速 >= 100 ? 40 : 10;
      if (球 === '梦境球') return 睡 ? 40 : 10;
      if (球 === '究极球') return String(敌.类 || '') === '异兽' ? 50 : 5;
      return 基;
    }
    function 拷(x) {return JSON.parse(JSON.stringify(x));}
    function 拒(因) {return {可:false,因:因};}
    function 捕获率(d, 数据) {
      var 名=String(d.原名 || d.图鉴 && d.图鉴.原名 || ''), 表=数据 && 数据.物种 || {};
      function 键(n){return n.toLowerCase().replace(/[^a-z0-9]/g,'');}
      if(表[键(名)])return 表[键(名)].捕获率;
      // 只剥离明确的形态后缀；不能使用项目「编号」当全国图鉴号。
      var 块=名.split('-');while(块.length>1){块.pop();var x=表[键(块.join('-'))];if(x)return x.捕获率;}
      return null;
    }
    function 资格(态, 球, 选项) {
      var o=选项 || {}, s=态, u=s && s.敌, d=u && (u.档 || u);
      if(!s || s.结束)return 拒('战斗未开始或已经结束，不能捕获');
      if(!u || !(u.当前生命>0))return 拒('目标已失去战斗能力，不能捕获');
      if(s.处置)return 拒('当前处于战后处置，不能捕获');
      var a=s.捕获授权;
      if(!a || a.来源!=='程序遭遇' || !a.目标个体ID || a.目标个体ID!==d.个体ID)
        return 拒('仅能捕获程序确认的野生宝可梦，训练家对手和未确认身份不可捕获');
      if(!Array.isArray(s.敌方队) || s.敌方队.length!==1)
        return 拒('当前目标不唯一，不能抛球');
      if(u.极巨 || u.太晶化 || u.已Mega || d.已Mega || d.已经太晶)
        return 拒('目标正在特殊变身中，请先结束变身再捕获');
      if(!Object.prototype.hasOwnProperty.call(球表,球))return 拒('该球种不可用于野生捕获，请使用精灵球、超级球、高级球、先机球、黑暗球、计时球、捕网球、潜水球、豪华球或大师球等捕获球');
      if(!Array.isArray(s.背包) || !s.背包.some(function(x){return x && x.名===球 && Number.isInteger(x.数) && x.数>0;}))
        return 拒('背包中没有可用的'+球);
      if(!Number.isInteger(u.最大生命) || !Number.isInteger(u.当前生命) || u.最大生命<=0 || u.当前生命>u.最大生命)
        return 拒('目标生命数据无效，不能计算捕获率');
      var rate=捕获率(d,o.数据);
      if(!Number.isInteger(rate) || rate<0 || rate>255)return 拒('没有这个物种的可靠捕获率，不能抛球');
      return {可:true,因:'',捕获率:rate};
    }
    function 参数(率, 上限, 当前, 球, 状态们, 上下文) {
      var 十倍 = 球倍率十倍(球, 状态们, 上下文);
      var a=Math.floor(Math.floor(率*十倍/10)*(3*上限-2*当前)/(3*上限));
      var 状=(状态们 || []).map(function(x){return (typeof x==='string'?x:String(x.状态 || x.名 || x.id || '')).replace(/^st_/,'').toLowerCase();});
      if(状.some(function(x){return ['睡眠','冰冻','冻结','sleep','freeze','frozen','slp','frz'].indexOf(x)>=0;}))a*=2;
      if(状.some(function(x){return ['中毒','剧毒','灼伤','烧伤','麻痹','poison','toxic','burn','paralysis','tox','psn','brn','par'].indexOf(x)>=0;}))a=Math.floor(a*15/10);
      if(球==='大师球' || a>=255)return {a:a,b:65536,概率:1};
      if(a<=0)return {a:a,b:0,概率:0};
      var b=Math.floor(1048560/Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(16711680/a))))));
      return {a:a,b:b,概率:Math.pow(Math.min(65536,b)/65536,4)};
    }
    // 不改输入；调用方仅在失败敌方行动也成功执行后整体提交「态」。
    function 尝试(态, 球, 选项) {
      var o=选项 || {}, 操作=String(o.操作ID || '');
      if(!操作)return {好:false,因:'缺少捕获事务编号，未消耗球或行动'};
      if(态 && 态.捕获操作 && 态.捕获操作[操作])
        return {好:true,重复:true,态:态,捕获:拷(态.捕获操作[操作])};
      var q=资格(态,球,o);if(!q.可)return {好:false,因:q.因};
      var 新ID=String(o.新个体ID || ('pk-catch-'+操作.replace(/[^a-zA-Z0-9_-]/g,'_')));
      if((态.我方队 || []).concat(态.盒子 || []).some(function(x){return x && x.个体ID===新ID;}))
        return {好:false,因:'新个体编号已经存在，未消耗球或行动'};
      var s=拷(态), u=s.敌, d=u.档 || u;
      var p=参数(q.捕获率,u.最大生命,u.当前生命,球,u.状态,{回合:s.回合,敌:d,环境:s.环境,所在:o.所在}), rng=o.随机数 || Math.random, 摇动=0;
      if(p.概率===1)摇动=4;
      else for(var i=0;i<4;i++){
        var v=rng();if(typeof v!=='number' || !Number.isFinite(v) || v<0 || v>=1)throw new Error('捕获随机数必须在[0,1)');
        if(Math.floor(v*65536)>=p.b)break;摇动++;
      }
      var 位=s.背包.findIndex(function(x){return x && x.名===球 && x.数>0;});
      s.背包[位].数--;if(s.背包[位].数===0)s.背包.splice(位,1);
      var 成功=摇动===4, 对象=null, 去向='';
      if(成功){
        对象=拷(d);对象.个体ID=新ID;对象.当前生命=u.当前生命;对象.最大生命=u.最大生命;
        对象.状态=拷(u.状态 || []);对象.资源=拷(u.资源 || {});
        if(u.闪光===true || d.闪光===true)对象.闪光=true;
        if(球==='治愈球'){对象.当前生命=对象.最大生命;对象.状态=[];}
        if(球==='友友球'){对象.亲密=Math.max(Number(对象.亲密)||70,200);对象.亲密初值来源={种类:'作者配置',配置ID:'ball_friend'};}
        else if(球==='豪华球'){对象.亲密=Math.max(Number(对象.亲密)||70,150);对象.亲密初值来源={种类:'作者配置',配置ID:'ball_luxury'};}
        else if(对象.亲密==null && !对象.亲密初值来源){对象.亲密=70;对象.亲密初值来源={种类:'作者配置',配置ID:'wild_catch'};}
        对象.捕获球=球;对象.捕获来源={规则:'gen4-platinum',原个体ID:d.个体ID,操作ID:操作};
        if((s.我方队 || []).length<6){s.我方队=s.我方队 || [];s.我方队.push(对象);去向='队伍';}
        else{s.盒子=s.盒子 || [];s.盒子.push(对象);去向='盒子';}
        s.刚结束回合=s.回合;s.回合=Number(s.回合 || 1)+1;
        s.结束='捕获';s.结果档='捕获成功';s.战果='捕获成功';
      }
      var 结果={成功:成功,球:球,摇动:摇动,去向:去向,对象:对象,操作ID:操作,规则:'gen4-platinum'};
      s.捕获操作=s.捕获操作 || {};s.捕获操作[操作]=结果;s.最近捕获=结果;
      return {好:true,态:s,捕获:结果,参数:p};
    }
    return {资格:资格,尝试:尝试,参数:参数,捕获率:捕获率,球表:球表};
  }
  var API=建立();API.源码=function(){return 'window.宝可梦捕获 = ('+建立.toString()+')();';};
  if(根)根.宝可梦捕获=API;
  if(typeof module!=='undefined' && module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
