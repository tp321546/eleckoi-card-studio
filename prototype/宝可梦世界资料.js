/* 宝可梦世界资料：5条地区背景与6条显式可选资料摘要。
 * 来源：_diag/T58-地区迁入候选-首3-20261104.json、T58-丰缘神奥样本草稿-20261104.json。
 * 新增来源：T58-审计总清单-20261104.json的23/25/38/39/43/104条facts。
 * 当前仅摘要迁入11部分，不代表153条世界资料完整迁入；不包含奖励、脚本或计算规则。
 */
(function () {
  'use strict';
  var records = [
  {
    "id": "kanto",
    "名": "关都",
    "title": "关都地区",
    "sourceIndex": 1,
    "body": "关都真新镇有大木研究所；深灰有科学博物馆和岩石道馆；华蓝有水道馆；枯叶市有港口、圣特安努号与电道馆；紫苑有宝可梦塔；玉虹有百货和草道馆；浅红有狩猎地带；石英高原设联盟。",
    "keys": [
      "关都",
      "关都地区",
      "真新镇",
      "常青市",
      "深灰市",
      "华蓝市",
      "枯叶市",
      "紫苑镇",
      "玉虹市",
      "浅红市",
      "金黄市",
      "红莲镇",
      "关都石英高原"
    ],
    "category": "地区",
    "sourceKind": "原卡地区背景摘要",
    "versionHint": "公共背景摘要"
  },
  {
    "id": "johto",
    "名": "城都",
    "title": "城都地区",
    "sourceIndex": 2,
    "body": "城都若叶镇有空木博士研究所，桔梗市有喇叭芽之塔；桧皮镇有呆呆兽之井和钢铁之家。满金市设广播电台与磁悬浮列车站；圆朱市有烧焦塔和铃铛塔，浅葱市有光辉灯塔，卡吉镇有愤怒之湖，烟墨市有龙穴。",
    "keys": [
      "若叶镇",
      "吉花市",
      "桔梗市",
      "桧皮镇",
      "满金市",
      "圆朱市",
      "浅葱市",
      "湛蓝市",
      "卡吉镇",
      "烟墨市",
      "城都石英高原",
      "城都",
      "城都地区"
    ],
    "category": "地区",
    "sourceKind": "原卡地区背景摘要",
    "versionHint": "公共背景摘要"
  },
  {
    "id": "kalos",
    "名": "卡洛斯",
    "title": "卡洛斯地区",
    "sourceIndex": 7,
    "body": "卡洛斯密阿雷市有棱镜塔；娑罗市有精通塔与超级进化传承地，海翼市有码头和单轨列车。香薰市有宝可梦球工厂，百刻市有日晷与迷幻森林入口，石香镇有大石阵。卡露妮兼具联盟冠军与电影演员身份。",
    "keys": [
      "卡洛斯",
      "卡洛斯地区",
      "朝香镇",
      "白檀市",
      "密阿雷市",
      "遥香市",
      "娑罗市",
      "海翼市",
      "香薰市",
      "百刻市",
      "映雪市",
      "石香镇"
    ],
    "category": "地区",
    "sourceKind": "原卡地区背景摘要",
    "versionHint": "公共背景摘要"
  },
  {
    "id": "hoenn",
    "名": "丰缘",
    "title": "丰缘地区",
    "sourceIndex": 3,
    "body": "丰缘地区有未白镇、橙华市、卡那兹市、凯那市、紫堇市、水静市、绿岭市、琉璃市和彩幽市等城镇；地标包括得文公司、石之洞窟、海洋博物馆、流星瀑布、温泉、绿岭宇宙中心、觉醒神殿与冠军之路。",
    "keys": [
      "丰缘",
      "丰缘地区",
      "未白镇",
      "古玫镇",
      "橙华市",
      "卡那兹市",
      "武斗镇",
      "凯那市",
      "紫堇市",
      "绿茵镇",
      "秋叶镇",
      "釜炎镇",
      "茵郁市",
      "水静市",
      "绿岭市",
      "琉璃市",
      "彩幽市"
    ],
    "category": "地区",
    "sourceKind": "原卡地区背景摘要",
    "versionHint": "公共背景摘要"
  },
  {
    "id": "sinnoh",
    "名": "神奥",
    "title": "神奥地区",
    "sourceIndex": 5,
    "body": "神奥地区有双叶镇、真砂镇、祝庆市、黑金市、百代市、缘之市、帷幕市、湿原市、水脉市、雪峰市和滨海市等城镇；天冠山贯穿地区，枪之柱是山中的地标。地区地标还有黑金炭坑、苑之花田、银河百代大楼、银河帷幕大楼、大湿地、水脉图书馆、雪峰神殿与滨海灯塔。",
    "keys": [
      "神奥",
      "神奥地区",
      "双叶镇",
      "真砂镇",
      "祝庆市",
      "黑金市",
      "苑之镇",
      "百代市",
      "缘之市",
      "随意镇",
      "帷幕市",
      "湿原市",
      "神和镇",
      "水脉市",
      "雪峰市",
      "滨海市",
      "天冠山"
    ],
    "category": "地区",
    "sourceKind": "原卡地区背景摘要",
    "versionHint": "公共背景摘要"
  },
  {
    "id": "team-rocket",
    "名": "火箭队",
    "title": "火箭队",
    "sourceIndex": 25,
    "body": "坂木领导的火箭队通过抢夺、利用宝可梦牟利，觊觎稀有品种并图谋征服世界。其英文名为 Team Rocket；动画中虽常有喜剧表现，本质设定仍是邪恶组织。",
    "keys": [
      "火箭队",
      "坂木",
      "Team Rocket"
    ],
    "category": "组织",
    "sourceKind": "organization",
    "versionHint": "原卡组织背景摘要"
  },
  {
    "id": "caitlin-source",
    "名": "嘉德丽雅",
    "title": "嘉德丽雅",
    "sourceIndex": 39,
    "body": "本版本的嘉德丽雅是合众超能力系四天王，曾为神奥对战开拓区的城堡大小姐。过去难以控制力量，由管家代为对战；如今寻找能让自己全力以赴的对手，慵懒与认真时的兴奋形成反差。",
    "keys": [
      "嘉德丽雅"
    ],
    "category": "人物",
    "sourceKind": "原卡自设",
    "versionHint": "原卡人物版本"
  },
  {
    "id": "alto-mare",
    "名": "水都奥多马雷",
    "title": "水都奥多马雷",
    "sourceIndex": 43,
    "body": "水都奥多马雷以威尼斯为灵感，是由拉帝亚斯与拉帝欧斯暗中守护的水上迷宫之城。秘密花园藏着拉帝兄妹与心之水滴；水滴是城市生命线与防御系统 DMA 的核心，城中也有水上冲浪比赛传统。",
    "keys": [
      "水都",
      "奥多马雷",
      "水都奥多马雷",
      "拉帝亚斯",
      "拉帝欧斯",
      "秘密花园"
    ],
    "category": "地点",
    "sourceKind": "region",
    "versionHint": "原卡电影地点摘要"
  },
  {
    "id": "mewtwo-investigation",
    "名": "超梦调查线索",
    "title": "超梦调查线索",
    "sourceIndex": 104,
    "body": "红莲火山南麓的基因研究所正在进行项目M。调查线索指向以梦幻基因为蓝本，经克隆与强化创造名为超梦的存在。研究所与项目M之间的线索尚待调查，超梦诞生的详情仍未查明。",
    "keys": [
      "超梦",
      "新岛",
      "项目M"
    ],
    "category": "传说线索",
    "sourceKind": "原卡材料（抽取草稿，未逐项官方核实）",
    "versionHint": "未完成调查线索"
  },
  {
    "id": "sabrina-doll-source",
    "名": "娜姿（非火箭队）",
    "title": "娜姿（非火箭队）",
    "sourceIndex": 23,
    "body": "本版本的娜姿是金黄市道馆馆主，以超能力女王和人偶收藏者为定位。孤独与空虚驱使她寻找独特意志作为藏品；冰冷语调和与人偶互动可作演法参考。人偶化仅属此版本传说，不赋予她强制改变玩家的能力。",
    "keys": [
      "娜姿"
    ],
    "category": "人物",
    "sourceKind": "原卡自设",
    "versionHint": "原卡自设·非火箭队版本",
    "exclusiveGroup": "sabrina-source-version"
  },
  {
    "id": "sabrina-rocket-source",
    "名": "娜姿（火箭队）",
    "title": "娜姿（火箭队）",
    "sourceIndex": 38,
    "body": "本版本的娜姿兼具金黄市道馆馆主与火箭队干部身份，效忠坂木，追求力量与秩序。她高傲而精于算计，倾向预知、幻觉与心理战；计划被意外打破时可流露愤怒与不甘，这些演法不保证全知或必胜。",
    "keys": [
      "娜姿"
    ],
    "category": "人物",
    "sourceKind": "原卡自设",
    "versionHint": "原卡自设·火箭队干部版本",
    "exclusiveGroup": "sabrina-source-version"
  }
];
  function 目录() {
    return records.map(function (r) { return { id:r.id, 名:r.名, 标题:r.title, 来源序号:r.sourceIndex, 类别:r.category, 来源:r.sourceKind, 版本提示:r.versionHint, 互斥组:r.exclusiveGroup || '' }; });
  }
  function 条目们(ids) {
    if (ids == null) return [];
    if (Object.prototype.toString.call(ids) !== '[object Array]') throw new Error('地区资料应为地区ID数组');
    var seen=[],out=[],groups={};
    ids.forEach(function (id) {
      var r=null;
      for (var i=0;i<records.length;i++) if (typeof id==='string' && records[i].id===id) { r=records[i]; break; }
      if (!r) throw new Error('无法识别地区资料：'+String(id));
      if (seen.indexOf(id)>=0) return;
      if (r.exclusiveGroup && groups[r.exclusiveGroup]) throw new Error('世界资料版本互斥：'+groups[r.exclusiveGroup]+' / '+id);
      if (r.exclusiveGroup) groups[r.exclusiveGroup]=id;
      seen.push(id);
      out.push({标题:(r.category==='地区'?'地区资料·':'世界资料·')+r.名,板:'concept',子:'rule',正文:r.body,flags:['keyword','public'],内容:{mode:'plain_text',role:'standard'},别名:r.keys.slice(),hint:r.category==='地区'?'公共地区背景':r.versionHint});
    });
    return out;
  }
  var 根=typeof window!=='undefined'?window:(typeof globalThis!=='undefined'?globalThis:this);
  根.宝可梦世界资料={目录:目录,条目们:条目们};
})();
