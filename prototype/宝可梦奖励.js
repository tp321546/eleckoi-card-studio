/* 本卡自定义四地区奖励策略；不声称官方机制只限这些地区。
 * 纯函数：只返回候选账和原子补丁。调用方必须等待宿主接受后才替换本地账。
 * 配置、遇敌、终态只能来自程序；AI 只能请求登记遭遇ID，不能提供配置/胜负/奖励。
 */
(function(根){
  function 建立(环境){
    function 克(x){return JSON.parse(JSON.stringify(x));}
    function 有(o,k){return !!o && Object.prototype.hasOwnProperty.call(o,k);}
    function 安全ID(x){return /^[a-zA-Z0-9_-]{1,160}$/.test(x)&&['__proto__','prototype','constructor'].indexOf(x)<0;}
    function 个体安全ID(x){return /^[a-zA-Z0-9_:\u4e00-\u9fa5-]{1,160}$/.test(x)&&['__proto__','prototype','constructor'].indexOf(x)<0;}
    function 名(x){return typeof x==='string'?x.trim():'';}
    function 机制键(t){return 名(t&&t.机制);}
    function 数(x){return Number.isFinite(Number(x))?Math.max(0,Math.floor(Number(x))):0;}
    function 败(因){return {好:false,因:因,补丁:{}};}
    function 空账(){return {版本:1,战斗:{},首通:{},库存:{},来源:{},操作:{},授予:{}};}
    function 读账(x){if(x==='')return 空账();if(typeof x==='string'){try{x=JSON.parse(x);}catch(e){throw Error('奖励账无法读取');}}if(x==null)return 空账();if(x.版本!==1)throw Error('奖励账版本不符');var a=克(x);['战斗','首通','库存','来源','操作','授予'].forEach(function(k){if(!a[k]||Array.isArray(a[k])||typeof a[k]!=='object')throw Error('奖励账字段缺失：'+k);});return a;}
    function 是馈赠(t){var id=t&&typeof t==='object'?t.id:t;return (typeof id==='string'&&id.indexOf('gift_')===0)||!!(t&&t.mod==='mod_legend_gift');}
    // 本场馈赠开关只由宿主 Mod 层判定；缺失或未实现时一律视为未开启。
    function 馈赠生效(c){return !!(环境&&环境.Mod层&&typeof 环境.Mod层.本场生效==='function'&&环境.Mod层.本场生效(c,'mod_legend_gift'));}
    // 权威目录由程序另传；配置里的名字和敌人文本不能代替来源身份。
    function 馈赠目录(组){
      var 表=Object.create(null),源=Object.create(null);
      if(!Array.isArray(组)||!组.length)throw Error('馈赠需要独立权威目录');
      组.forEach(function(g){
        if(!g||!名(g.原名)||有(源,g.原名)||typeof g.主神兽!=='boolean'||!Array.isArray(g.普通)||!Array.isArray(g.高级))throw Error('馈赠来源组无效或重复');
        if(g.普通.length!==2||g.高级.length!==(g.主神兽?2:0))throw Error('馈赠目录槽位数量不合法');
        源[g.原名]=g;
        ['普通','高级'].forEach(function(档){g[档].forEach(function(t){
          if(!t||typeof t.id!=='string'||!/^gift_[a-z0-9_]+$/.test(t.id)||!安全ID(t.id)||有(表,t.id)||t.mod!=='mod_legend_gift'||t.来源神兽原名!==g.原名||t.馈赠!==档||(档==='高级'&&g.主神兽!==true))throw Error('馈赠目录身份、来源或档位不合法');
          表[t.id]={道具:t,组:g};
        });});
      });return {表:表,源:源};
    }
    function 配置(作者,馈赠组){
      var 道具表=[
        {id:'it_charizarditex',名:'喷火龙进化石X',地区:'卡洛斯',机制:'mega',物种:['Charizard'],携带:true},
        {id:'it_electriumz',名:'电Z',地区:'阿罗拉',机制:'z',携带:true},
        {id:'key_gmax',名:'极巨资格凭证',地区:'伽勒尔',机制:'gmax'},
        {id:'key_tera',名:'太晶资格凭证',地区:'帕底亚',机制:'tera'}
      ];
      var 遭遇表=[];
      道具表.forEach(function(t,i){
        遭遇表.push({id:'demo-elite-'+t.机制,地区:t.地区,类型:'精英',名:t.地区+'演示精英',关键奖励:[{道具ID:t.id,数量:1,概率:0.25}]});
        遭遇表.push({id:'demo-gym-'+t.机制,地区:t.地区,类型:'道馆',道馆ID:'demo-gym-'+t.机制,名:t.地区+'演示道馆',金钱:500,徽章:1,关键奖励:[{道具ID:t.id,数量:1,概率:1}]});
      });
      var c=作者==null?{种子:'本卡奖励-v1',道具表:道具表,遭遇表:遭遇表}:克(作者);
      if(!Array.isArray(c.道具表)||!Array.isArray(c.遭遇表))throw Error('奖励配置需要道具表和遭遇表');
      [c.道具表,c.遭遇表].forEach(function(a){var seen={};a.forEach(function(t){if(!安全ID(t.id)||有(seen,t.id))throw Error('登记ID无效或重复');seen[t.id]=true;});});
      var 含馈赠=c.道具表.some(是馈赠)||c.遭遇表.some(function(e){return (e.关键奖励||[]).some(function(r){return 是馈赠(r.道具ID);});});
      var 目录=(含馈赠||馈赠组!=null)?馈赠目录(馈赠组):null;
      c.道具表.forEach(function(t){if(!是馈赠(t))return;var q=目录&&目录.表[t.id];if(!q||t.mod!==q.道具.mod||t.来源神兽原名!==q.道具.来源神兽原名||t.馈赠!==q.道具.馈赠||t.携带!==true||!名(t.地区))throw Error('馈赠道具未登记或来源不符');});
      c.道具表.forEach(function(t){
        if(!有(t,'来源条件'))return;
        var q=t.来源条件;
        if(!q||Array.isArray(q)||typeof q!=='object')throw Error('关键道具来源条件必须是对象');
        Object.keys(q).forEach(function(k){if(['场景','地图','事件ID','NPC'].indexOf(k)<0||!名(q[k]))throw Error('关键道具来源条件字段无效');});
      });
      c.遭遇表.forEach(function(e){if(['精英','道馆','训练家','普通'].indexOf(e.类型)<0||!名(e.地区))throw Error('遭遇类型或地区未登记');if(e.类型==='道馆'&&!名(e.道馆ID))throw Error('道馆需要稳定ID');(e.关键奖励||[]).forEach(function(r){var t=c.道具表.find(function(t){return t.id===r.道具ID;});if(!t||t.地区!==e.地区||!Number.isFinite(r.概率)||r.概率<0||r.概率>1||!Number.isInteger(r.数量)||r.数量<1||r.数量>99)throw Error('关键奖励地区或数量概率不合法');
        if(是馈赠(t)){var q=目录.表[t.id];if(e.类型!=='精英'||e.来源神兽原名!==q.道具.来源神兽原名||(t.馈赠==='高级'&&(e.主神兽!==true||q.组.主神兽!==true)))throw Error('馈赠遭遇类型或实际来源不符');}
      });
        if(!有(e,'普通掉落'))return;
        if(e.类型!=='普通')throw Error('普通掉落必须配置在普通遭遇');
        验普通掉落(c,e.普通掉落);
      });
      if(有(c,'普通野生掉落'))验普通掉落(c,c.普通野生掉落);
      return c;
    }
    function 验普通掉落(c,列){
      if(!Array.isArray(列))throw Error('普通野生掉落需要数组');
      var 已登记=new Set();
      列.forEach(function(r){
        if(!r||typeof r.道具ID!=='string'||!安全ID(r.道具ID)||是馈赠(r.道具ID)||已登记.has(r.道具ID)||c.道具表.some(function(t){return t.id===r.道具ID;})||!Number.isFinite(r.概率)||r.概率<0||r.概率>1||!Number.isInteger(r.数量)||r.数量<1||r.数量>99)throw Error('普通掉落道具、数量或概率不合法');
        已登记.add(r.道具ID);
      });
    }
    // 登记行可指定该来源该档位的馈赠 ID 子集；未提供时沿用目录全量。
    // 提供则必须是非空、唯一字符串数组；非法/重复/跨来源/跨档位一律报错，不静默过滤。
    function 选馈赠(值, 档, g){
      if(!Array.isArray(值)||!值.length)throw Error('馈赠ID列表必须是非空字符串数组');
      var 已选=Object.create(null),结果=[];
      值.forEach(function(id){
        if(typeof id!=='string'||!id)throw Error('馈赠ID列表含非法ID');
        if(已选[id])throw Error('馈赠ID列表含重复ID：'+id);
        已选[id]=true;
        var t=g[档].find(function(x){return x.id===id;});
        if(!t)throw Error('馈赠ID不属于该来源该档位：'+id);
        结果.push(t);
      });
      return 结果;
    }
    function 登记馈赠(o){
      o=o||{};if(!Array.isArray(o.登记))throw Error('馈赠登记需要程序登记数组');
      var c=配置(o.配置,o.馈赠组);if(!o.登记.length)return c;
      var 目录=馈赠目录(o.馈赠组);
      o.登记.forEach(function(r){
        if(!r||typeof r.id!=='string'||!安全ID(r.id)||!名(r.名)||!名(r.地区)||!名(r.来源神兽原名)||c.遭遇表.some(function(e){return e.id===r.id;}))throw Error('馈赠登记身份、地区无效或遭遇重复');
        var g=目录.源[r.来源神兽原名];if(!g||g.普通.length!==2||(有(r,'高级')&&typeof r.高级!=='boolean')||(r.高级===true&&(g.主神兽!==true||g.高级.length!==2)))throw Error('馈赠登记来源或高级资格不合法');
        function 概率(x){return typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;}
        if(!概率(r.普通概率)||(r.高级===true&&!概率(r.高级概率))||(有(r,'高级概率')&&!概率(r.高级概率)))throw Error('馈赠概率需要显式合法数值');
        var 普通选=r.普通馈赠ID列表===undefined?g.普通:选馈赠(r.普通馈赠ID列表,'普通',g);
        var 高级选=r.高级馈赠ID列表===undefined?g.高级:选馈赠(r.高级馈赠ID列表,'高级',g);
        var e={id:r.id,名:r.名,地区:r.地区,类型:'精英',来源神兽原名:g.原名,主神兽:g.主神兽,关键奖励:[]};
        普通选.concat(r.高级===true?高级选:[]).forEach(function(t){
          var 元={id:t.id,名:t.名,地区:r.地区,携带:true,mod:t.mod,来源神兽原名:t.来源神兽原名,馈赠:t.馈赠},旧=c.道具表.find(function(x){return x.id===t.id;});
          if(旧&&Object.keys(元).some(function(k){return 旧[k]!==元[k];}))throw Error('馈赠道具元数据或跨地区冲突');
          if(!旧)c.道具表.push(元);
          e.关键奖励.push({道具ID:t.id,数量:1,概率:t.馈赠==='高级'?r.高级概率:r.普通概率});
        });c.遭遇表.push(e);
      });return 配置(c,o.馈赠组);
    }

    function 遭遇匹配目标(e,开战){
      var 敌=名(开战&&开战.敌),敌训=名(开战&&开战.敌训),训标=名(开战&&开战.敌训标识);
      var 首发=Array.isArray(e&&e.敌方队)&&e.敌方队[0];
      var 训名=名(e&&e.训练家&&e.训练家.名),训ID=名((e&&e.训练家&&e.训练家.id)||(e&&e.开赛&&e.开赛.训练家ID));
      var 候选=[名(e&&e.id),名(e&&e.名),训名,训ID,名(首发&&首发.原名),名(首发&&首发.名)].filter(Boolean);
      if(敌&&候选.indexOf(敌)>=0)return true;
      if(敌训&&敌训!=='野生'&&(敌训===训名||敌训===名(e&&e.名)))return true;
      if(训标&&训标===训ID)return true;
      return false;
    }
    function 推断所在地区(所在,地区表){
      if(!所在)return [];
      var 直=地区表.filter(function(d){return 所在.indexOf(d)>=0;});
      if(直.length)return 直;
      try{
        var 原著=环境&&环境.原著人物&&typeof 环境.原著人物.全部==='function'?环境.原著人物.全部():[];
        var 推=[];
        var 关都地标=['真新镇','常青','常磐','深灰','尼比','华蓝','枯叶','紫苑','玉虹','彩虹','浅红','金黄','红莲','石英高原'];
        if(关都地标.some(function(w){return 所在.indexOf(w)>=0;}))推.push('关都');
        (Array.isArray(原著)?原著:[]).forEach(function(r){
          if(!r||!名(r.名))return;
          var 词=[名(r.大会)].concat((r.馆||[]).map(function(g){return 名(g&&g.镇);})).filter(Boolean);
          if(词.some(function(w){return 所在.indexOf(w)>=0;})&&推.indexOf(名(r.名))<0)推.push(名(r.名));
        });
        var 交=推.filter(function(d){return 地区表.indexOf(d)>=0;});
        if(交.length)return 交;
        if(推.length)return 推;
      }catch(err){}
      return [];
    }
    function 解析遭遇(o){
      o=o||{};
      function 拒绝(因){return {好:false,因:因};}
      var 表=Array.isArray(o.表)?o.表.filter(Boolean):[],请求=o.请求,开战=o.开战||{};
      var 敌=名(开战.敌),按身份=表.filter(function(e){return 敌&&(名(e.id)===敌||名(e.名)===敌);});
      var 按训名=敌?表.filter(function(e){var tn=名(e.训练家&&e.训练家.名),tid=名((e.训练家&&e.训练家.id)||(e.开赛&&e.开赛.训练家ID));return (tn&&tn===敌)||(tid&&tid===敌);}):[];
      var e,由原话=false;
      if(请求!=null){
        var 按请求=表.filter(function(e){return e.id===请求.id;});
        if(按请求.length!==1||!安全ID(名(请求.id)))return 拒绝('登记遭遇已变更，请重新选择旅行请求');
        e=按请求[0];
      }else{
        var 原话=名(o.原话);
        var 按原话=原话?表.filter(function(row){
          var id=名(row.id),称呼=名(row.名),训名=名(row.训练家&&row.训练家.名),lead=row.敌方队 && row.敌方队[0];
          function 提到编号(key){return new RegExp('(?:^|[^A-Za-z0-9_-])'+key+'(?=$|[^A-Za-z0-9_-])').test(原话);}
          if(安全ID(id)&&提到编号(id))return true;
          if(称呼 && 称呼!==名(lead?.名) && 称呼!==名(lead?.原名) && (安全ID(称呼)?提到编号(称呼):原话.includes(称呼)))return true;
          if(训名 && /切磋|对战|挑战|较量|热身|来一场|打一场/.test(原话) && 原话.includes(训名))return true;
          return false;
        }):[];
        if(按原话.length>1)return 拒绝('本次提到多个登记遭遇，请先确认挑战目标');
        由原话=按原话.length===1;
        e=按原话[0]||按身份[0]||(按训名.length===1?按训名[0]:null);
        if(!e)return {好:true,普通:true};
      }
      if(按身份.length>1||表.some(function(x){return x!==e&&(x.id===e.id||名(x.名)===名(e.名));}))return 拒绝('登记遭遇身份重复，无法确认挑战目标');
      var 首发=Array.isArray(e.敌方队)&&e.敌方队[0];
      if(!安全ID(名(e.id))||e.id!==名(e.id)||!名(e.名)||!名(e.地区)||!首发||!(名(首发.原名)||名(首发.名)))return 拒绝('登记遭遇缺少完整敌方个体或身份');
      var 快照;
      try{快照=JSON.stringify(e);}catch(err){return 拒绝('登记遭遇无法读取');}
      if(请求!=null){
        if(e.地区!==请求.地区||快照!==请求.快照)return 拒绝('登记遭遇已变更，请重新选择旅行请求');
      }
      if(请求!=null || 由原话){
        if((按身份.length&&按身份[0]!==e)||!敌||!遭遇匹配目标(e,开战))return 拒绝('开战目标与旅行请求的登记遭遇不符');
      }
      var 地区表=Array.from(new Set(表.map(function(x){return 名(x.地区);}).filter(Boolean)));
      // K 明示的地点是本次到达地；未明示时才验证已经保存的剧情所在地。支持原著城镇名反推所属地区。
      var 所在=名(开战.所在)||名(o.所在);
      var 匹配地区=推断所在地区(所在,地区表);
      if(匹配地区.length>1)return 拒绝('开战地点同时包含多个登记地区');
      if(匹配地区.length===1 && 匹配地区[0]!==e.地区)return 拒绝('开战地区与登记遭遇不符');
      if(匹配地区.length===0 && !请求 && !由原话 && !按训名.length && !按身份.length)return 拒绝('开战地点必须明确包含一个登记地区');
      return {好:true,登记:JSON.parse(快照)};
    }
    function 建遇敌(c,请求){
      var r=请求||{},id=名(r.战斗ID);if(!安全ID(id))return 败('缺少程序生成的稳定战斗ID');
      var e=c.遭遇表.find(function(x){return x.id===r.遭遇ID && x.地区===r.地区;});
      return {好:true,遇敌:{战斗ID:id,遭遇ID:e?e.id:'',地区:名(r.地区)},提示:e?'已核验登记遭遇':'普通遭遇：没有登记关键奖励'};
    }
    function 随机(s){var n=2166136261;for(var i=0;i<s.length;i++)n=Math.imul(n^s.charCodeAt(i),16777619);return (n>>>0)/4294967296;}
    function 补(账,增){return Object.assign({'宝可梦_奖励账':JSON.stringify(账),'宝可梦_关键库存':JSON.stringify(账.库存)},增||{});}
    function 普通掉落道具(配置,道具们){
      var items=Array.isArray(道具们)?道具们.filter(Boolean):[];
      var 数量=new Map();
      items.forEach(function(t){数量.set(t.id,(数量.get(t.id)||0)+1);});
      var 保留名=new Set(配置.道具表.map(function(t){return t.名;}));
      var 保留ID=new Set(配置.道具表.map(function(t){return t.id;}));
      return items.filter(function(t){
        return 数量.get(t.id)===1 && 安全ID(t.id) && 名(t.名) && !是馈赠(t) &&
          !保留名.has(t.名) && !保留ID.has(t.id) && Array.isArray(t.分类) &&
          t.分类.some(function(k){return ['isPokeball','isBerry','isGem'].includes(k);});
      });
    }
    function 野生掉落(c,e,b,o){
      var s=o.终态,遇=s.程序遭遇;
      if(!遇||遇.野生!==true||遇.地区!==b.地区||遇.战斗ID!==b.战斗ID||s.战斗ID!==b.战斗ID||s.野生已逃离===true||['捕获','捕获成功'].indexOf(s.结果档)>=0)return null;
      if(typeof 遇.id!=='string'||(遇.id&&!安全ID(遇.id))||typeof 遇.地区!=='string'||(s.选项&&s.选项.模式!=='pokemon'))return null;
      if(!Number.isFinite(s.我.当前生命)||!Number.isFinite(s.敌.当前生命))return null;
      if(e?(遇.id!==e.id||e.类型!=='普通'):(b.遭遇ID!==''||c.遭遇表.some(function(x){return x.id===遇.id;})))return null;
      var 列=(e&&有(e,'普通掉落')?e.普通掉落:c.普通野生掉落)||[];
      if(!列.length)return null;
      if(!Array.isArray(o.物品表))throw Error('普通掉落缺少权威道具表');
      var 目录=new Map(普通掉落道具(c,o.物品表).map(function(t){return [t.id,t];}));
      var 命中=[];
      列.forEach(function(r){
        var t=目录.get(r.道具ID);
        if(!t)throw Error('普通掉落未登记为普通背包道具：'+r.道具ID);
        var 种=JSON.stringify(['野生掉落',c.种子||'',b.战斗ID,遇.id,r.道具ID]);
        if(随机(种)<r.概率)命中.push({道具ID:t.id,名:t.名,数量:r.数量});
      });
      if(!命中.length)return null;
      if(!Array.isArray(o.背包))throw Error('普通掉落缺少背包');
      var 背包=克(o.背包);
      命中.forEach(function(t){
        var 格=背包.filter(function(x){return x&&名(x.名==null?x.词条:x.名)===t.名;});
        var 旧=格[0],数键=旧&&旧.数==null?'份数':'数',值=旧?旧[数键]:0;
        var 份=(typeof 值==='number'||名(值))?Number(值):NaN;
        if(格.length>1||!Number.isSafeInteger(份)||份<0||!Number.isSafeInteger(份+t.数量))throw Error('普通背包库存无效：'+t.名);
        if(旧)旧[数键]=份+t.数量;
        else 背包.push({名:t.名,数:t.数量});
      });
      return {背包:背包,掉落:命中};
    }
    function 结算(o){
      o=o||{};var a,c;try{a=读账(o.账);c=配置(o.配置,o.馈赠组);}catch(e){return 败(e.message);}var b=o.遇敌||{},s=o.终态||{};
      if(!安全ID(名(b.战斗ID)))return 败('没有可靠战斗身份');
      if(!s.结束)return 败('战斗尚未结束');
      if(有(a.战斗,b.战斗ID))return {好:true,重复:true,账:a,补丁:{},提示:'本场已结算'};
      var 同命判胜=s.结束==='击杀' && s.选项?.模式==='pokemon' &&
        ((s.我?.同命倒序===2 && s.敌?.同命倒序===1) || (s.我?.同命倒序===1 && s.敌?.同命倒序===2)) &&
        Number(s.我.当前生命)===0;
      var e=c.遭遇表.find(function(x){return x.id===b.遭遇ID&&x.地区===b.地区;}),胜=['击杀','击败','胜利'].indexOf(s.结束)>=0 && s.我 && (Number(s.我.当前生命)>0 || 同命判胜) && s.敌 && Number(s.敌.当前生命)<=0;
      var 首通=!!(胜&&e&&e.类型==='道馆'&&!有(a.首通,e.地区+':'+e.道馆ID));
      var 可奖=胜&&e&&(e.类型!=='道馆'||首通),变={},得=[];
      var record={遭遇ID:e?e.id:'',地区:名(b.地区),胜利:!!胜,首通:首通,金钱:0,徽章:0,道具:[]};
      if(可奖){
        var 旧钱=Math.min(Number.MAX_SAFE_INTEGER,数(o.金钱));
        record.金钱=Math.min(Number.MAX_SAFE_INTEGER-旧钱,数(e.金钱));
        if(record.金钱){变['训练家_金钱']=旧钱+record.金钱;得.push('₽'+record.金钱);}
        if(首通){
          var key=e.地区+':'+e.道馆ID;
          a.首通[key]=b.战斗ID;
          var 旧章=Math.min(Number.MAX_SAFE_INTEGER,数(o.徽章));
          record.徽章=Math.min(1,数(e.徽章),Number.MAX_SAFE_INTEGER-旧章);
          if(record.徽章){
            变['训练家_徽章']=旧章+record.徽章;
            得.push('徽章 +'+record.徽章);
          }
        }
        // 精英与首通馆可发关键物，普通训练家只能给配置的钱。
        if(e.类型==='精英'||首通)(e.关键奖励||[]).forEach(function(r,i){var t=c.道具表.find(function(t){return t.id===r.道具ID;});if(!t||t.地区!==b.地区)return;if(是馈赠(t)&&!馈赠生效(o.mod配置))return;var roll=随机(String(c.种子||'')+'|'+b.战斗ID+'|'+e.id+'|'+i);if(roll>=r.概率)return;a.库存[t.id]=数(a.库存[t.id])+r.数量;a.来源[t.id]=a.来源[t.id]||[];for(var j=0;j<r.数量;j++)a.来源[t.id].push({战斗ID:b.战斗ID,遭遇ID:e.id,地区:e.地区});record.道具.push({道具ID:t.id,数量:r.数量});得.push(t.名+' ×'+r.数量);});
      }
      var 野生;
      try{野生=胜?野生掉落(c,e,b,o):null;}catch(err){return 败(err.message);}
      if(野生){
        record.普通掉落=野生.掉落;
        变['战斗_背包']=JSON.stringify(野生.背包);
        野生.掉落.forEach(function(t){得.push(t.名+' ×'+t.数量);});
      }
      a.战斗[b.战斗ID]=record;return {好:true,重复:false,账:a,补丁:补(a,变),记录:record,背包:野生&&野生.背包,提示:得.length?'获得：'+得.join('、'):(胜?'本场没有新增奖励':'本场结束')};
    }
    function 可训练家装备(t,规则){
      var 机制=机制键(t);
      return !!(机制&&['gmax','tera'].indexOf(机制)>=0&&规则&&规则.装备门槛&&规则.装备门槛[机制]==='训练家');
    }
    function 训练家装备明细(账,配置){
      var a=读账(账),表=配置&&Array.isArray(配置.道具表)?配置.道具表:[],明细=Object.create(null);
      Object.keys(a.授予||{}).forEach(function(k){
        if(k.indexOf('trainer:')!==0)return;
        var g=a.授予[k]||{},id=名(g.道具ID)||k.slice(8),t=表.find(function(x){return x.id===id;}),机制=名(g.机制)||机制键(t);
        if(机制)明细[机制]={道具ID:id,来源:克(g.来源||{})};
      });
      return 明细;
    }
    function 训练家装备记录(账,配置){
      var 明细=训练家装备明细(账,配置),记=Object.create(null);
      Object.keys(明细).forEach(function(k){记[k]=true;});
      return 记;
    }
    function 装备训练家(o){
      try{
        o=o||{};if(o.模式!=='pokemon')return 败('训练家装备仅限pokemon');
        var a=读账(o.账),id=名(o.道具ID),op=名(o.操作ID),表=o.配置&&Array.isArray(o.配置.道具表)?o.配置.道具表:[],t=表.find(function(x){return x.id===id;}),机制=机制键(t);
        if(!t||!安全ID(op))return 败('缺少登记道具或稳定操作ID');
        if(!可训练家装备(t,o.规则))return 败('该道具不能装备给训练家');
        var k='trainer:'+t.id;
        if(有(a.操作,op)){var 旧=a.操作[op];if(旧.动作!=='装备训练家'||旧.道具ID!==t.id)return 败('操作ID已用于另一项授予');return {好:true,重复:true,账:a,补丁:{},提示:'此操作已完成'};}
        var 已装机制=Object.keys(a.授予||{}).filter(function(key){
          if(key.indexOf('trainer:')!==0)return false;
          var g=a.授予[key]||{},物=表.find(function(x){return x.id===(名(g.道具ID)||key.slice(8));});
          return (名(g.机制)||机制键(物))===机制;
        })[0];
        if(已装机制)return {好:true,重复:true,账:a,补丁:{},提示:'训练家已装备此机制'};
        if(!(数(a.库存[t.id])>0)||!Array.isArray(a.来源[t.id])||!a.来源[t.id].length)return 败('没有可追溯的关键道具库存');
        var 源=a.来源[t.id][0];if(t.地区&&源.地区!==t.地区)return 败('道具来源地区不符');
        if(!(安全ID(名(源.来源ID))||安全ID(名(源.战斗ID))))return 败('道具来源不可追溯');
        a.库存[t.id]--;a.来源[t.id].shift();
        a.授予[k]={操作ID:op,道具ID:t.id,机制:机制,来源:克(源)};
        a.操作[op]={动作:'装备训练家',道具ID:t.id};
        return {好:true,重复:false,账:a,补丁:补(a),提示:'已为训练家装备 '+t.名};
      }catch(e){return 败(e.message);}
    }
    function 装备资格(o){
      o=o||{};var a;try{a=读账(o.账);}catch(e){return 败(e.message);}var d=克(o.个体||{}),op=名(o.操作ID),id=名(d.个体ID),t=o.配置.道具表.find(function(x){return x.id===o.道具ID;});
      if(!安全ID(op)||!个体安全ID(id)||!t)return 败('缺少登记道具、个体ID或稳定操作ID');
      if(是馈赠(t))return 败('馈赠请通过持物管理装备或卸下');
      var k=id+':'+t.id;if(有(a.操作,op)){var old=a.操作[op];if(old.个体ID!==id||old.道具ID!==t.id)return 败('操作ID已用于另一项授予');return {好:true,重复:true,账:a,补丁:{},提示:'此操作已完成'};}
      if(有(a.授予,k))return {好:true,重复:true,账:a,补丁:{},提示:'该个体已获得此道具或资格'};
      if(!(数(a.库存[t.id])>0)||!Array.isArray(a.来源[t.id])||!a.来源[t.id].length)return 败('没有可追溯的关键道具库存');
      if(t.物种&&t.物种.indexOf(d.原名)<0)return 败('道具与物种不匹配');
      var 源=a.来源[t.id][0];if(源.地区!==t.地区)return 败('道具来源地区不符');
      if(t.携带){if((d.携带||[]).length||d.携带道具||d.持物||(d.装备||[]).length)return 败('先卸下当前携带道具，再装备关键物');d.携带=[t.id];}
      else{d.机制资格=d.机制资格||{};d.机制资格[t.机制]=true;}
      d.资格来源=d.资格来源||{};d.资格来源[t.机制]=克(源);a.库存[t.id]--;a.来源[t.id].shift();a.授予[k]={操作ID:op,来源:克(源)};a.操作[op]={个体ID:id,道具ID:t.id,个体:克(d)};
      return {好:true,重复:false,个体:d,账:a,补丁:补(a),提示:t.携带?'已装备 '+t.名:'已授予 '+t.名};
    }
    /*
     * 剧情/事件获得机制关键道具：只登记库存，不自动装备或消耗资格。
     *
     * AI 可以在自然叙述中表达“拿到了喷火龙进化石X”，但不能决定配置、
     * 数量、地区或胜负。调用方必须用程序已经确认的来源 ID 调本函数；
     * 数量固定为 1，操作 ID 幂等，随后玩家仍按正常持物/预选流程使用。
     */
    function 获得关键道具(o){
      o=o||{};var a,c;
      try{a=读账(o.账);c=配置(o.配置,o.馈赠组);}catch(e){return 败(e.message);}
      var op=名(o.操作ID),源=o.来源||{},地区=名(源.地区),来源ID=名(源.来源ID),请求=名(o.道具ID||o.道具名);
      if(!安全ID(op)||!安全ID(来源ID)||!地区||!请求)return 败('缺少稳定操作ID、来源ID、地区或关键道具');
      var t=c.道具表.find(function(x){return x.id===请求||x.名===请求;});
      if(!t||!t.机制||['mega','z','gmax','tera'].indexOf(t.机制)<0)return 败('只能获得已登记的四机制关键道具');
      if(t.地区!==地区)return 败('关键道具来源地区不符');
      if(['剧情','事件','战斗奖励'].indexOf(源.来源)<0)return 败('关键道具来源类型未登记');
      if(源.来源==='战斗奖励' && !安全ID(名(源.战斗ID)))return 败('战斗奖励缺少稳定战斗ID');
      /* 作者可以给剧情关键道具绑定受信来源条件。没有配置条件时保持旧卡兼容；
         配置了条件时，AI 的正文和物品名都不能越过当前场景/事件/NPC 门槛。 */
      if(t.来源条件){
        var 上下文=源.上下文&&typeof 源.上下文==='object'?源.上下文:{};
        var 缺=Object.keys(t.来源条件).filter(function(k){return 名(上下文[k])!==名(t.来源条件[k]);});
        if(缺.length)return 败('关键道具来源条件不符：'+缺.join('、'));
      }
      var old=a.操作[op];
      if(old){
        if(old.道具ID!==t.id||old.来源ID!==来源ID)return 败('操作ID已用于另一项关键道具');
        return {好:true,重复:true,账:a,补丁:{},提示:'此关键道具获得操作已完成'};
      }
      var k='grant:'+来源ID+':'+t.id;
      /* 同一来源同一物品不能重复发；不同来源可以合法再获得同一颗石头。 */
      if(a.授予[k])return {好:true,重复:true,账:a,补丁:{},提示:'该来源的关键道具已登记'};
      var 记录={来源:名(源.来源)||'剧情',来源ID:来源ID,地区:地区};
      if(源.上下文&&typeof 源.上下文==='object')记录.上下文=克(源.上下文);
      if(源.战斗ID)记录.战斗ID=名(源.战斗ID);
      a.库存[t.id]=数(a.库存[t.id])+1;a.来源[t.id]=Array.isArray(a.来源[t.id])?a.来源[t.id]:[];a.来源[t.id].push(记录);
      a.授予[k]={操作ID:op,来源:克(记录),数量:1};a.操作[op]={道具ID:t.id,来源ID:来源ID,数量:1};
      return {好:true,重复:false,道具:t,账:a,补丁:补(a),提示:'已登记 '+t.名+'（未装备）'};
    }
    // 纯持物事务：库存和来源随候选账一起提交，不能靠开关产生物品。
    function 更换持物(o){
      try{
        o=o||{};if(o.模式!=='pokemon')return 败('持物事务仅限pokemon');
        function 净(x){if(!x||typeof x!=='object')return;Object.keys(x).forEach(function(k){if(['__proto__','prototype','constructor'].indexOf(k)>=0)throw Error('拒绝污染字段');净(x[k]);});}
        净(o);var a=读账(o.账),d=克(o.个体||{}),c=o.配置,表=o.物品表,id=名(d.个体ID),op=名(o.操作ID),新=o.道具ID;
        if(!个体安全ID(id)||!安全ID(op)||typeof 新!=='string'||(新!==''&&!安全ID(新)))return 败('缺少稳定个体、道具或操作ID');
        if(!c||!Array.isArray(c.道具表)||!Array.isArray(c.遭遇表)||!Array.isArray(表))return 败('缺少权威物品表或奖励配置');
        function 查(x){var k=typeof x==='string'?x:(x&&typeof x==='object'?(x.id||x.道具ID||x.名||x.原名):'');if(!名(k))throw Error('持物身份无效');var 匹=表.filter(function(t){return t.id===k||t.名===k||t.原名===k;});if(匹.length!==1||!安全ID(匹[0].id))throw Error('未知或歧义持物');var t=匹[0],登记=c.道具表.find(function(r){return r.id===t.id;});if(登记&&!登记.携带)throw Error('资格道具不可携带');return t;}
        var t=新?查(新):null;if(t&&t.id!==新)return 败('新持物必须使用稳定ID');
        var 意图={动作:'更换持物',个体ID:id,道具ID:新};
        if(有(a.操作,op)){var 已=a.操作[op];if(已.动作!==意图.动作||已.个体ID!==id||已.道具ID!==新)return 败('操作ID已用于另一意图');return {好:true,重复:true,账:a,补丁:{},提示:'此持物操作已完成'};}
        if(t&&t.mod==='mod_legend_gift'&&!馈赠生效(o.mod配置))return 败('神兽馈赠或道具品阶未开启');
        var 旧=[];['携带','装备','持物','携带道具'].forEach(function(k){var v=d[k];if(v==null||v==='')return;(Array.isArray(v)?v:[v]).forEach(function(x){var q=查(x);if(旧.indexOf(q.id)<0)旧.push(q.id);});});
        if(旧.length>1)return 败('个体有多个不同持物');var 旧ID=旧[0]||'',旧源=null,新源=null;
        var 馈赠权威=null;
        function 验源(s,item){
          if(!s||typeof s!=='object'||!名(s.地区))return false;
          var 登记=c.道具表.find(function(q){return q.id===item;});if(登记&&登记.地区&&登记.地区!==s.地区)return false;
          var 物=查(item);
          if(是馈赠(物)){
            if(s.来源==='剧情交接')return 安全ID(名(s.来源ID));
            if(s.来源==='演示预授'||!安全ID(名(s.战斗ID)))return false;
            馈赠权威=馈赠权威||馈赠目录(o.馈赠组);var q=馈赠权威.表[item];
            if(!q||物.mod!==q.道具.mod||物.来源神兽原名!==q.道具.来源神兽原名||物.馈赠!==q.道具.馈赠||(物.馈赠==='高级'&&q.组.主神兽!==true))return false;
            if(s.来源==='神兽战利'){
              if(名(s.来源神兽原名)!==q.道具.来源神兽原名)return false;
              var 礼战=a.战斗['馈赠:'+s.战斗ID]||a.战斗[s.战斗ID];
              return !!(礼战&&礼战.胜利===true&&Array.isArray(礼战.道具)&&礼战.道具.some(function(r){return r.道具ID===item&&Number.isInteger(r.数量)&&r.数量>0;}));
            }
            if(!安全ID(名(s.遭遇ID)))return false;
            if(!登记||登记.携带!==true||登记.地区!==s.地区||登记.mod!==q.道具.mod||登记.来源神兽原名!==q.道具.来源神兽原名||登记.馈赠!==q.道具.馈赠)return false;
            var e=c.遭遇表.find(function(e){return e.id===s.遭遇ID&&e.地区===s.地区;}),战=a.战斗[s.战斗ID];
            if(!e||e.类型!=='精英'||e.来源神兽原名!==q.道具.来源神兽原名||!Array.isArray(e.关键奖励)||!e.关键奖励.some(function(r){return r.道具ID===item;})||(物.馈赠==='高级'&&(e.主神兽!==true||q.组.主神兽!==true)))return false;
            return !!(战&&战.胜利===true&&战.遭遇ID===e.id&&战.地区===e.地区&&Array.isArray(战.道具)&&战.道具.some(function(r){return r.道具ID===item&&Number.isInteger(r.数量)&&r.数量>0;}));
          }
          if(s.来源==='演示预授'||s.来源==='剧情交接'||s.来源==='剧情'||s.来源==='事件')return 安全ID(名(s.来源ID));
          return 安全ID(名(s.战斗ID))&&安全ID(名(s.遭遇ID))&&c.遭遇表.some(function(e){return e.id===s.遭遇ID&&e.地区===s.地区;});
        }
        function 库存合法(item){return (!有(a.库存,item)&&!有(a.来源,item))||(Number.isInteger(a.库存[item])&&a.库存[item]>=0&&Array.isArray(a.来源[item])&&a.来源[item].length===a.库存[item]&&a.来源[item].every(function(s){return 验源(s,item);}));}
        if(旧ID){var k=id+':'+旧ID;旧源=d.携带来源&&有(d.携带来源,旧ID)?d.携带来源[旧ID]:(有(a.授予,k)&&a.授予[k].来源);if(!验源(旧源,旧ID)||!库存合法(旧ID))return 败('旧持物缺少可靠来源');}
        if(新&&新!==旧ID){var 登记=c.道具表.find(function(q){return q.id===新;});if(登记&&登记.物种&&登记.物种.indexOf(d.原名)<0)return 败('道具与物种不匹配');if(!库存合法(新)||!(a.库存[新]>0))return 败('没有可追溯的持物库存');新源=克(a.来源[新][0]);}
        if(旧ID!==新){if(旧ID){a.库存[旧ID]=(a.库存[旧ID]||0)+1;a.来源[旧ID]=a.来源[旧ID]||[];a.来源[旧ID].push(克(旧源));delete a.授予[id+':'+旧ID];}if(新){a.库存[新]--;a.来源[新].shift();}}
        else 新源=旧源;
        delete d.装备;delete d.持物;delete d.携带道具;d.携带=新?[新]:[];d.携带来源={};if(新){d.携带来源[新]=克(新源);a.授予[id+':'+新]={操作ID:op,来源:克(新源)};}
        a.操作[op]=意图;return {好:true,重复:false,账:a,个体:d,补丁:补(a),提示:新?'已装备 '+t.名:'已卸下持物'};
      }catch(e){return 败(e.message);}
    }
    // 只预授作者明确的四个演示个体；无匹配ID/物种时不替其他人发资格。
    function 预授演示(o){
      o=o||{};var a;try{a=读账(o.账);}catch(e){return 败(e.message);}var 队=克(o.队伍||[]),变=false;
      var 表=[['demo-pikachu','Pikachu','皮卡丘','z','it_electriumz','阿罗拉'],['demo-charizard','Charizard','喷火龙','mega','it_charizarditex','卡洛斯'],['demo-venusaur','Venusaur','妙蛙花','tera','key_tera','帕底亚'],['demo-blastoise','Blastoise','水箭龟','gmax','key_gmax','伽勒尔']];
      表.forEach(function(r){var d=队.find(function(x){return x.个体ID===r[0]&&(x.原名===r[1]||x.名===r[2]);});if(!d||有(a.授予,r[0]+':'+r[4]))return;var 源={来源:'演示预授',来源ID:'demo-'+r[0],地区:r[5]};d.资格来源=d.资格来源||{};d.资格来源[r[3]]=源;if(r[3]==='gmax'||r[3]==='tera'){d.机制资格=d.机制资格||{};d.机制资格[r[3]]=true;}else{d.携带=[r[4]];}a.授予[r[0]+':'+r[4]]={来源:源,操作ID:'demo-'+r[0]};变=true;});
      return {好:true,重复:!变,队伍:队,账:a,补丁:变?补(a):{},提示:变?'演示预授已登记':''};
    }
    function 结算神兽馈赠(o){
      try{
        o=o||{};var a=读账(o.账),bid=名(o.战斗ID);
        if(!安全ID(bid))return 败('缺少稳定战斗ID');
        if(!馈赠生效(o.mod配置))return {好:true,有变动:false,账:a,补丁:{}};
        var 键='馈赠:'+bid;
        if(有(a.战斗,键))return {好:true,重复:true,有变动:false,账:a,补丁:{}};
        var 已掉=a.战斗[bid]&&Array.isArray(a.战斗[bid].道具)&&a.战斗[bid].道具.some(function(r){return 是馈赠(r&&r.道具ID);});
        if(已掉)return {好:true,重复:true,有变动:false,账:a,补丁:{}};
        var 目录=馈赠目录(o.馈赠组),队=Array.isArray(o.敌方队)?o.敌方队:[],命中组=null;
        for(var i=0;i<队.length;i++){
          var u=队[i]&&(队[i].档||队[i]);if(!u)continue;
          var 原=名(u.原名)||(环境&&环境.宝可梦数据&&typeof 环境.宝可梦数据.查图鉴==='function'&&名((环境.宝可梦数据.查图鉴(u.名||'')||{}).原名))||'';
          if(原&&目录.源[原]){命中组=目录.源[原];break;}
        }
        if(!命中组)return {好:true,有变动:false,账:a,补丁:{}};
        var 种=String(o.种子||'神兽馈赠-v1')+'|'+bid+'|'+命中组.原名;
        var 档=(命中组.主神兽&&命中组.高级.length&&随机(种+'|tier')<0.35)?'高级':'普通';
        var 池=命中组[档];if(!池||!池.length)return {好:true,有变动:false,账:a,补丁:{}};
        var 选=池[Math.min(池.length-1,Math.floor(随机(种+'|pick')*池.length))];
        var 地区=名(o.地区)||'旅途秘境';
        a.库存[选.id]=数(a.库存[选.id])+1;
        a.来源[选.id]=Array.isArray(a.来源[选.id])?a.来源[选.id]:[];
        a.来源[选.id].push({来源:'神兽战利',战斗ID:bid,地区:地区,来源神兽原名:命中组.原名});
        a.战斗[键]={胜利:true,地区:地区,来源神兽原名:命中组.原名,道具:[{道具ID:选.id,名:选.名,数量:1,馈赠:选.馈赠}]};
        return {好:true,有变动:true,道具:选,账:a,补丁:补(a),提示:'获得神兽本命馈赠：'+选.名+(选.馈赠==='高级'?'（金色高阶）':'')};
      }catch(e){return 败(e.message);}
    }
    function 结算普通训练家奖金(o){
      try{
        o=o||{};var a=读账(o.账),bid=名(o.战斗ID);
        if(!安全ID(bid))return 败('缺少稳定战斗ID');
        var 键='训练家战利:'+bid;
        if(有(a.战斗,键))return {好:true,重复:true,有变动:false,账:a,补丁:{}};
        var 队=Array.isArray(o.敌方队)?o.敌方队:[],最高级=0;
        队.forEach(function(u){var d=u&&(u.档||u);var lv=数(d&&d.等级);if(lv>最高级)最高级=lv;});
        if(!(最高级>0))最高级=10;
        var 阶=Math.max(1,Math.min(8,数(o.敌训等级)||2));
        var 奖=Math.max(120,最高级*(16+阶*8));
        var 旧钱=Math.min(Number.MAX_SAFE_INTEGER,数(o.金钱));
        var 实发=Math.min(Number.MAX_SAFE_INTEGER-旧钱,奖);
        if(!(实发>0))return {好:true,有变动:false,账:a,补丁:{}};
        a.战斗[键]={胜利:true,金钱:实发,对手:名(o.对手名)||'训练家'};
        return {好:true,有变动:true,金钱:实发,账:a,补丁:补(a,{'训练家_金钱':旧钱+实发}),提示:'对战奖金 ₽'+实发};
      }catch(e){return 败(e.message);}
    }
    function 商店允许(c,id,动作){if(c.道具表.some(function(t){return t.id===id||t.名===id;}))return {可:false,因:'关键道具只能通过登记遭遇或道馆获得，不可买卖'};return {可:true};}
    return {配置:配置,普通掉落道具:普通掉落道具,登记馈赠:登记馈赠,空账:空账,读账:读账,解析遭遇:解析遭遇,建遇敌:建遇敌,结算:结算,结算神兽馈赠:结算神兽馈赠,结算普通训练家奖金:结算普通训练家奖金,装备资格:装备资格,可训练家装备:可训练家装备,训练家装备记录:训练家装备记录,训练家装备明细:训练家装备明细,装备训练家:装备训练家,获得关键道具:获得关键道具,更换持物:更换持物,商店允许:商店允许,预授演示:预授演示};
  }
  var API=建立(根);API.源码=function(){return 'window.宝可梦奖励=('+建立.toString()+')(window);';};if(根)根.宝可梦奖励=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);

