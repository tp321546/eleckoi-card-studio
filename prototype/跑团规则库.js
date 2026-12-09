/* ============================================================
   跑团规则库.js · Layer 1 四套即插即用基础框架与微型示例故事
   ------------------------------------------------------------
   制卡者选好框架即可直接出卡开玩（0 规则 bug），也可点「清空示例故事」
   只保留规则骨架写自己的剧情，或在 Layer 2 零代码增删表项。
   ============================================================ */
(function (根) {
  'use strict';

  function 深(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; } }
  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 是数组(x) { return Array.isArray(x); }
  function 是对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function 建CoC7e(含示例) {
    var pack = {
      启用: true,
      版本: 1,
      格式: 'eleckoi.trpg-pack',
      框架: 'coc7e',
      主题: 'lovecraft_dossier',
      自由度: { hintMode: 'fold', allowFreeMove: true },
      名称: 含示例 ? '雾港旧邮局（克苏鲁调查示例）' : 'CoC 7e 调查与理智规则骨架',
      简介: '百面暗骰侦查、半数困难、五分之一极难、消耗幸运补过与孤注一掷，配合深层理智侵蚀。',
      规则: {
        dice_mode: 'd100_tier',
        comparator: 'lte_target',
        hard_ratio: 0.5,
        extreme_ratio: 0.2,
        crit_max: 1,
        fumble_threshold: 50,
        fumble_min_high: 100,
        fumble_min_low: 96,
        enable_position_effect: false,
        enable_encounter: true,
        dynamicGrantMode: 'open',
        vital_res: 'san',
        degree_labels: {
          crit_success: '极难大捷',
          success: '顺遂洞察',
          partial: '勉强脱身但留后患',
          failure: '差之毫厘',
          crit_failure: '惨烈大败'
        },
        intervention: {
          spend_to_boost: true,
          boost_resource: 'luck',
          boost_ratio: 1,
          allow_boost_on_fumble: false,
          push_reroll: true,
          spend_to_shift_tier: false,
          flashback_setup: false
        }
      },
      建角: {
        mode: 'preset',
        point_buy_budget: 350,
        allow_custom_roll: true,
        presets: [
          {
            id: 'lin_mo',
            name: '林默',
            role: '港口夜班邮差',
            bio: '跑了六年雾港夜班投递，闭着眼都能摸清防波堤哪块石板会松。平时话少，遇到反常的信件总忍不住多看一眼邮戳。',
            attrs: { str: 55, con: 65, dex: 60, int: 65, pow: 60, app: 50 },
            skills: { spot: 65, listen: 55, talk: 45, library: 40, brawl: 45, dodge: 50, occult: 35, san_check: 60 },
            init_tags: ['night_watch'],
            init_items: ['kerosene_lamp', 'smelling_salts'],
            init_abilities: ['focus_inspect']
          },
          {
            id: 'shen_wan',
            name: '沈晚',
            role: '旧报社校对',
            bio: '戴着圆框眼镜、指尖总沾着一点铅墨味。性子看着温和，可一旦觉得哪句证词对不上茬，非得把底下的账翻个明白不可。',
            attrs: { str: 40, con: 50, dex: 55, int: 75, pow: 65, app: 60 },
            skills: { spot: 55, listen: 50, talk: 65, library: 75, brawl: 30, dodge: 45, occult: 50, san_check: 65 },
            init_tags: ['iron_mind'],
            init_items: ['kerosene_lamp', 'brass_compass'],
            init_abilities: ['steady_ward']
          },
          {
            id: 'zhou_heng',
            name: '周衡',
            role: '退役渔船轮机手',
            bio: '手里常揣着一把擦得发亮的扳手，笑起来嗓门大，遇事却比谁都稳。他不大信鬼神，只信撬棍撬不开的门里头准藏着猫腻。',
            attrs: { str: 75, con: 70, dex: 55, int: 50, pow: 55, app: 45 },
            skills: { spot: 50, listen: 45, talk: 40, library: 30, brawl: 70, dodge: 55, occult: 25, san_check: 55 },
            init_tags: ['steady_hand'],
            init_items: ['kerosene_lamp', 'smelling_salts'],
            init_abilities: ['heavy_blow']
          }
        ]
      },
      属性: [
        { id: 'str', name: '力量', init: 50, min: 15, max: 90, aliases: ['STR', '体魄'] },
        { id: 'con', name: '体质', init: 55, min: 15, max: 90, aliases: ['CON', '耐力'] },
        { id: 'dex', name: '敏捷', init: 55, min: 15, max: 90, aliases: ['DEX', '身手'] },
        { id: 'int', name: '智力', init: 60, min: 15, max: 90, aliases: ['INT', '灵感'] },
        { id: 'pow', name: '意志', init: 60, min: 15, max: 90, aliases: ['POW', '心智'] },
        { id: 'app', name: '外貌', init: 50, min: 15, max: 90, aliases: ['APP', '魅力'] }
      ],
      派生: [
        { id: 'hp_max', name: '生命上限', op: 'linear', base: 0, terms: [{ ref: 'con', mul: 0.2 }], floor: true, min: 6, max: 20 },
        { id: 'san_init', name: '初始理智', op: 'linear', base: 0, terms: [{ ref: 'pow', mul: 1 }], floor: true, min: 15, max: 99 }
      ],
      资源: [
        { id: 'hp', name: '生命', init: 11, min: 0, max: 14, direction: 'down_is_bad', shock_gte: 4, on_shock: [{ op: 'add_tag', target: 'chilled_nerves' }], on_limit: [{ op: 'trigger_ending', target: 'end_coc_fall' }], aliases: ['HP', '体力'] },
        { id: 'san', name: '理智', init: 60, min: 0, max: 99, direction: 'down_is_bad', shock_gte: 5, on_shock: [{ op: 'add_tag', target: 'chilled_nerves' }], on_limit: [{ op: 'trigger_ending', target: 'end_coc_fall' }], aliases: ['SAN', '心神'] },
        { id: 'mp', name: '魔力', init: 12, min: 0, max: 20, direction: 'down_is_bad', aliases: ['MP'] },
        { id: 'luck', name: '幸运', init: 55, min: 0, max: 99, direction: 'down_is_bad', aliases: ['LUCK', '运气'] }
      ],
      技能: [
        { id: 'spot', name: '侦查', attr: 'int', base: 50, aliases: ['Spot Hidden', '观察', '搜查'] },
        { id: 'listen', name: '聆听', attr: 'pow', base: 45, aliases: ['Listen', '倾听'] },
        { id: 'talk', name: '话术', attr: 'app', base: 45, aliases: ['说服', '套话', '交涉'] },
        { id: 'library', name: '图书馆', attr: 'int', base: 45, aliases: ['学识', '查阅', '辨认'] },
        { id: 'brawl', name: '斗殴', attr: 'str', base: 45, aliases: ['格斗', '撬锁', '破门'] },
        { id: 'dodge', name: '闪避', attr: 'dex', base: 45, aliases: ['躲闪'] },
        { id: 'occult', name: '神秘学', attr: 'int', base: 35, aliases: ['民俗'] },
        { id: 'san_check', name: '理智检定', attr: 'pow', base: 60, aliases: ['SAN', '稳住心神'] }
      ],
      道具: [
        {
          id: 'kerosene_lamp', name: '黄铜煤油灯', consume_mode: 'charges', init_charges: 4, start_owned: true,
          desc: '照亮潮湿暗角，可在危机时稳定视线并照退阴影。',
          effects: [{ op: 'add_tag', target: 'lamp_lit' }]
        },
        {
          id: 'smelling_salts', name: '醒神嗅盐', consume_mode: 'charges', init_charges: 2, start_owned: true,
          desc: '刺鼻辛辣气味能把人从恍惚边缘扯回来。',
          effects: [{ op: 'mod_resource', target: 'san', delta: 4 }]
        },
        {
          id: 'brass_compass', name: '褪银怀表罗盘', consume_mode: 'infinite', init_charges: 1, start_owned: false,
          passive_tag: 'iron_mind',
          desc: '老邮局流传下来的校时怀表，带在身上能令心神微稳。',
          effects: [{ op: 'emit_contract', text: '摩挲冰凉的怀表盖片，乱跳的思绪略微定下来' }]
        }
      ],
      特技: [
        {
          id: 'focus_inspect', name: '聚神寻隙', kind: 'boost', skill: 'spot', cost_res: 'mp', cost_val: 2,
          flat_mod: 12, unlocked_by_default: false,
          desc: '凝神扫过蛛丝马迹与可疑缝隙，使本次检定更易看清暗藏之处。',
          effects: [{ op: 'add_tag', target: 'lamp_lit', duration: 1 }]
        },
        {
          id: 'steady_ward', name: '定神诵言', kind: 'direct', cost_res: 'mp', cost_val: 3, once_encounter: false,
          desc: '稳住紊乱呼吸与心绪，恢复少许理智并压下一丝惊惧。',
          effects: [{ op: 'mod_resource', target: 'san', delta: 4 }, { op: 'remove_tag', target: 'chilled_nerves' }]
        },
        {
          id: 'heavy_blow', name: '沉锤破势', kind: 'combat', skill: 'brawl', cost_res: 'hp', cost_val: 1,
          flat_mod: 10, once_encounter: true,
          desc: '孤注一掷借势突击强敌要害，压制威胁气焰并打断后续扑击。',
          effects: [{ op: 'damage_threat', delta: 1 }, { op: 'interrupt_intent' }]
        }
      ],
      标签: [
        {
          id: 'lamp_lit', name: '灯火照拂', exclusiveGroup: 'light', priority: 2, duration: 3,
          when: '', mod: { bonus_dice: 1 },
          aura_text: '昏黄的煤油灯光晕勉强撑开一圈暖色视野'
        },
        {
          id: 'chilled_nerves', name: '海雾寒颤', exclusiveGroup: 'nerve', priority: 1, duration: 2,
          when: 'resource.san<=45', mod: { penalty_dice: 1 },
          aura_text: '脊背发凉且指尖隐隐打颤，耳畔总似有潮汐回响'
        },
        {
          id: 'night_watch', name: '夜巡警觉', exclusiveGroup: 'trait', priority: 1, duration: -1,
          when: '', mod: { flat: 8, protect_fumble: true },
          aura_text: '多年夜班巡路养出的本能让你极少在暗处彻底乱了方寸'
        },
        {
          id: 'iron_mind', name: '校时定神', exclusiveGroup: 'relic', priority: 1, duration: -1,
          when: '', mod: { flat: 6, mitigate: 1 },
          aura_text: '你习惯把混乱归整成时间与字句，不易被怪诞声音动摇'
        },
        {
          id: 'steady_hand', name: '轮机铁腕', exclusiveGroup: 'trait', priority: 1, duration: -1,
          when: '', mod: { flat: 8, mitigate: 1 },
          aura_text: '常年扳手与铁器打交道使你下盘扎得比旁人更沉'
        }
      ],
      线索: [],
      威胁: [],
      时钟: [],
      牌堆: [],
      场景: [],
      人物: [],
      结局: [
        {
          id: 'end_coc_fall', title: '失声于海雾深处', type: 'ruin',
          summary: '理智或体力彻见底线，耳畔尽是远潮与旧钟的深渊回声。'
        }
      ],
      开场白: ''
    };

    if (含示例) {
      pack.开场白 = '海雾把雾港老邮局的玻璃窗糊成一片湿白，柜台里那座挂钟早停了，可雨棚檐下滴水的声儿，却一下一下砸得像在替谁数拍子。今早码头那边传话，说前任值班员老顾把一封没盖回邮戳的湿信锁进了分拣室，人却连雨衣都没披就消失在了雾里。桌案上的煤油灯刚被风晃得暗了半寸，里间木门缝底下，正慢慢洇出一股带着咸腥味儿的凉气。';
      pack.线索 = [
        {
          id: 'cl_log', title: '泡皱的值班日志', core_clue: true,
          surface: '值班日志最后几页被海水泡皱了，勉强能认出老顾连着好几个夜里都在给海角灯塔发空包。',
          truth: '夹页里藏着老顾用铅笔补的小字：灯塔早在去冬就熄了，可每周四半夜仍有电码敲进来，落款是他早年失事的船长兄长。',
          polluted: '你匆匆扫过水渍，误以为老顾只是私吞邮资畏罪躲藏，压根没留神夹页边缘那几行发颤的铅笔字。'
        },
        {
          id: 'cl_letter', title: '无邮戳的湿信', core_clue: true,
          surface: '信封上沾着细碎的藤壶壳，火漆印竟是几十年前港务局早作废的旧章。',
          truth: '信纸里头根本没写字，只压着一片干枯的海藻和一串发报频率——对着地下室断线发报机的铜簧片一碰，机器便会自己起振。',
          polluted: '潮气让你眼睛发花，你觉得那不过是恶作剧孩童塞进去的烂草叶，随手又折回了信封里。'
        },
        {
          id: 'cl_code', title: '纸带上的断续电码', core_clue: true,
          surface: '纸带打出的点划凌乱不堪，像是一只冻僵的手在胡乱拍打电键。',
          truth: '剔掉杂音后，那段电码反复拼着同一句叮嘱：别开灯塔底舱的铜门，老顾是被门里学他兄长嗓音的东西骗走的。',
          polluted: '你听得心烦意乱，竟把断续的哒哒声当成了召唤潮水的咒语，满脑子只剩往海边奔去的冲动。'
        }
      ];
      pack.威胁 = [
        {
          id: 'th_tide_shadow', name: '潮湿黑影', desc: '裹着陈年盐霜与海草气息的人形轮廓，发出的嗓音总带着电报杂音的回声。',
          resist_skill: 'dodge', hp_tiers: 3, weakness_tag: 'lamp_lit',
          intents: [
            { telegraph: '黑影浑身滴下冰冷的盐水，抬起僵硬的手臂朝你的提灯扑抓过来', interruptible: true, effects: [{ op: 'mod_resource', target: 'hp', delta: -2 }] },
            { telegraph: '空气里骤然响起老顾求救般的模糊嗓音，直往你的太阳穴里钻', interruptible: true, effects: [{ op: 'mod_resource', target: 'san', delta: -3 }] }
          ],
          on_defeat: [{ op: 'set_flag', target: 'case_solved' }, { op: 'grant_item', target: 'brass_compass' }]
        }
      ];
      pack.人物 = [
        {
          id: 'npc_granny', name: '陆婆婆', role: '街口杂货铺老掌柜',
          public_appearance: '披着褪色蓝布围裙，银发梳得一丝不苟，左手总握着一把小铜秤。',
          voice_and_manner: '说话慢声细气却极有主心骨，一旦关上店门便像换了个人般沉稳。',
          known_gossip: '在雾港摆摊四十余年，熟知老邮局与旧灯塔每一任值班员的家底。',
          assist_skill: 'talk',
          assist_text: '陆婆婆替你兜住街坊疑虑并递过一枚定神草包',
          assist_effects: [{ op: 'mod_resource', target: 'san', delta: 2 }]
        }
      ];
      pack.结局.unshift({
        id: 'end_coc_truth', title: '雾散潮回 · 守住旧港长夜', type: 'triumph', when: 'flag:case_solved && clue.cl_code==truth',
        summary: '你赶跑了地下室的咸腥暗影，对照纸带电码锁死通往海角灯塔的旧线缆，天明前把陆婆婆护送回家。老邮局窗外第一班汽笛吹破浓雾，潮钟暂时退回深海。'
      });
      pack.场景 = [
        {
          id: 's_dock', name: '雾港老邮局前厅', safe_rest: true,
          atmo: '潮湿的木柜台后方堆着未分拣的旧包裹，窗外雾色浓得连对街路灯都晕成一团淡黄。',
          npc_tell: '陆婆婆（对面杂货铺老掌柜）说话慢悠悠的，一提老顾就不自觉攥紧围裙边，眼神总往柜台底下飘；你若追问昨夜的钟声，她会先打岔劝你早些回去歇着。',
          exits: ['s_sort'],
          hotzones: [
            {
              id: 'hz_desk', label: '翻看值班日志', skill: 'spot', difficulty: 'regular',
              keywords: ['日志', '账本', '柜台', '记录'],
              core_clue: 'cl_log', fail_forward_cost: '磕翻墨水瓶后强行辨出夹页',
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_log', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_log', tier: 'surface' }],
                partial: [{ op: 'unlock_clue', target: 'cl_log', tier: 'surface' }, { op: 'mod_resource', target: 'san', delta: -1 }],
                failure: [{ op: 'unlock_clue', target: 'cl_log', tier: 'surface' }, { op: 'mod_resource', target: 'luck', delta: -2 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_log' }, { op: 'mod_resource', target: 'san', delta: -2 }]
              }
            },
            {
              id: 'hz_granny', label: '套陆婆婆的话', skill: 'talk', difficulty: 'hard', once: true,
              keywords: ['陆婆婆', '老太太', '掌柜', '问话', '老顾'],
              outcomes: {
                crit_success: [{ op: 'set_flag', target: 'granny_warned' }, { op: 'grant_item', target: 'brass_compass' }, { op: 'emit_contract', text: '陆婆婆压低嗓子承认昨夜看见灯塔那头有绿光一闪，还把祖传的校时怀表罗盘借给了你' }],
                success: [{ op: 'set_flag', target: 'granny_warned' }, { op: 'emit_contract', text: '陆婆婆叹口气松了口，说起老顾这周总半夜去地下室守着旧电报机' }],
                partial: [{ op: 'emit_contract', text: '陆婆婆含糊几句便匆匆转身收摊，但临走前还是朝分拣室门锁方向抬了抬下巴' }],
                failure: [{ op: 'emit_contract', text: '陆婆婆警惕地闭上嘴，只推说自己耳朵背，再不肯搭话' }],
                crit_failure: [{ op: 'mod_resource', target: 'san', delta: -1 }, { op: 'emit_contract', text: '陆婆婆神色骤冷地把木窗关死，留你独自面对越发浓重的潮雾' }]
              }
            },
            {
              id: 'hz_door', label: '推开分拣室木门', skill: 'brawl', alt_skills: ['spot'], difficulty: 'regular',
              keywords: ['木门', '分拣室', '门锁', '里间'],
              outcomes: {
                crit_success: [{ op: 'move_scene', target: 's_sort' }, { op: 'emit_contract', text: '你干脆利落拨开虚掩的铜插销，没惊动门框上挂着的旧风铃' }],
                success: [{ op: 'move_scene', target: 's_sort' }],
                partial: [{ op: 'move_scene', target: 's_sort' }, { op: 'mod_resource', target: 'hp', delta: -1 }],
                failure: [{ op: 'move_scene', target: 's_sort' }, { op: 'mod_resource', target: 'hp', delta: -2 }, { op: 'emit_contract', text: '费了九牛二虎之力撞开门闩，肩膀被生锈合页擦破了皮' }],
                crit_failure: [{ op: 'mod_resource', target: 'hp', delta: -2 }, { op: 'emit_contract', text: '门后忽然垂下一缕冰冷湿滑的海草缠住手腕，吓得你踉跄退回柜台边' }]
              }
            }
          ]
        },
        {
          id: 's_sort', name: '荒废分拣室', safe_rest: true,
          atmo: '一排排掉漆的木格塞满发黄的退信，唯独最下层那个标着海角灯塔的格子潮得发黑。',
          npc_tell: '屋角老旧排风扇早就停转，叶片上却还时不时被某种冷风带得轻晃半格。',
          exits: ['s_dock', { target: 's_cellar', when: 'clue.cl_log==truth || clue.cl_log==surface || flag:heard_morse', locked_hint: '须先翻看柜台日志或细听楼下动静，方能找准地下室暗锁机关' }],
          hotzones: [
            {
              id: 'hz_letter', label: '检查无邮戳湿信', skill: 'spot', difficulty: 'regular', blind: true,
              keywords: ['湿信', '信封', '火漆', '灯塔格子'],
              core_clue: 'cl_letter', fail_forward_cost: '拆信划伤指尖仍发现海藻',
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'surface' }],
                failure: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'surface' }, { op: 'mod_resource', target: 'hp', delta: -1 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_letter' }]
              }
            },
            {
              id: 'hz_wall', label: '贴耳细听地板异响', skill: 'listen', difficulty: 'hard', blind: true,
              keywords: ['地板', '异响', '聆听', '哒哒声'],
              outcomes: {
                crit_success: [{ op: 'set_flag', target: 'heard_morse' }, { op: 'emit_contract', text: '你清楚听见地下传来规律的铜片起振声，中间夹着微弱的拖沓脚步' }],
                success: [{ op: 'set_flag', target: 'heard_morse' }, { op: 'emit_contract', text: '木板底下隐约传来断续的哒哒声，像是老式电报机仍在通电' }],
                partial: [{ op: 'mod_resource', target: 'san', delta: -1 }, { op: 'emit_contract', text: '声音忽远忽近，让人摸不准究竟来自脚下还是耳膜深处' }],
                failure: [{ op: 'emit_contract', text: '外头的海浪拍岸声盖住了细微动静，一时分辨不清' }],
                crit_failure: [{ op: 'mod_resource', target: 'san', delta: -2 }, { op: 'add_tag', target: 'chilled_nerves' }]
              }
            },
            {
              id: 'hz_hatch', label: '撬开地窖活板门', skill: 'brawl', difficulty: 'regular',
              keywords: ['地窖', '活板门', '货柜', '地下室'],
              outcomes: {
                crit_success: [{ op: 'move_scene', target: 's_cellar' }],
                success: [{ op: 'move_scene', target: 's_cellar' }],
                partial: [{ op: 'move_scene', target: 's_cellar' }, { op: 'mod_resource', target: 'hp', delta: -1 }],
                failure: [{ op: 'move_scene', target: 's_cellar' }, { op: 'mod_resource', target: 'san', delta: -2 }],
                crit_failure: [{ op: 'mod_resource', target: 'hp', delta: -2 }, { op: 'emit_contract', text: '生锈的铁扣猛地崩开，灰尘和冷水一股脑灌进领口' }]
              }
            }
          ]
        },
        {
          id: 's_cellar', name: '地下旧电报室', safe_rest: false,
          on_enter_once: true,
          on_enter: [{ op: 'mod_resource', target: 'san', delta: -1 }, { op: 'emit_contract', text: '刚踏下最末一级湿滑石阶，空气里浓重的海腥压迫感便扑面而来' }],
          atmo: '一台早已断线的发报机还在自己哒哒轻响，纸带吐了一地，潮湿的砖墙缝里浮着暗绿色的盐霜。',
          npc_tell: '发报机铜座旁边摆着半杯凉透的浓茶，屋角阴影正沿着墙根一寸一寸往外漫。',
          exits: ['s_sort'],
          hotzones: [
            {
              id: 'hz_tape', label: '辨认纸带旧电码', skill: 'library', alt_skills: ['occult', 'spot'], difficulty: 'hard',
              keywords: ['纸带', '电码', '发报机'],
              core_clue: 'cl_code', fail_forward_cost: '顶着精神剧震拼读完纸带',
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_code', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_code', tier: 'truth' }, { op: 'enqueue_followup', skill: 'san_check', difficulty: 'regular', reason: '纸带最后一行映出的称呼令你心神剧震' }],
                partial: [{ op: 'unlock_clue', target: 'cl_code', tier: 'surface' }, { op: 'mod_resource', target: 'san', delta: -2 }],
                failure: [{ op: 'unlock_clue', target: 'cl_code', tier: 'surface' }, { op: 'mod_resource', target: 'san', delta: -3 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_code' }, { op: 'mod_resource', target: 'san', delta: -5 }]
              }
            },
            {
              id: 'hz_shadow', label: '迎战潮湿黑影', skill: 'dodge', alt_skills: ['brawl'], difficulty: 'regular', once: true,
              threat_id: 'th_tide_shadow',
              keywords: ['黑影', '怪物', '阴影', '迎战', '躲避'],
              outcomes: {
                crit_success: [{ op: 'set_flag', target: 'defeated_th_tide_shadow' }, { op: 'switch_phase', phase: 'explore' }, { op: 'set_flag', target: 'case_solved' }, { op: 'emit_contract', text: '你翻身甩开扑来的盐霜手臂，一灯照穿地下室排潮口，黑影发出刺耳啸声缩回海水暗渠' }],
                success: [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_tide_shadow' }, { op: 'emit_contract', text: '你险险避开湿冷扑击，抓紧手边物事与阴影周旋对峙' }],
                partial: [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_tide_shadow' }, { op: 'mod_resource', target: 'hp', delta: -2 }],
                failure: [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_tide_shadow' }, { op: 'mod_resource', target: 'hp', delta: -3 }, { op: 'mod_resource', target: 'san', delta: -2 }],
                crit_failure: [{ op: 'mod_resource', target: 'hp', delta: -4 }, { op: 'mod_resource', target: 'san', delta: -4 }, { op: 'switch_phase', phase: 'encounter', threat_id: 'th_tide_shadow' }]
              }
            }
          ]
        }
      ];
    }
    return pack;
  }

  function 建DND5e(含示例) {
    var pack = {
      启用: true,
      版本: 1,
      格式: 'eleckoi.trpg-pack',
      框架: 'dnd5e',
      主题: 'arcane_parchment',
      自由度: { hintMode: 'fold', allowFreeMove: true },
      名称: 含示例 ? '灰钟酒馆的失踪车队（D&D 5e 示例）' : 'D&D 5e 剑与魔法规则骨架',
      简介: '二十面骰对抗难度 DC、属性调整值单层派生、法术位与护甲交锋、精英敌预告意图遭遇。',
      规则: {
        dice_mode: 'ndm_sum',
        count: 1,
        sides: 20,
        comparator: 'gte_dc',
        crit_margin: 10,
        nat20_shift: 1,
        nat1_shift: 1,
        enable_position_effect: false,
        enable_encounter: true,
        dynamicGrantMode: 'open',
        vital_res: 'hp',
        degree_labels: {
          crit_success: '惊艳大捷',
          success: '漂亮命中',
          partial: '勉强得手但有损耗',
          failure: '差了一线',
          crit_failure: '弄巧成拙'
        },
        intervention: {
          spend_to_boost: true,
          boost_resource: 'stamina',
          boost_ratio: 1,
          allow_boost_on_fumble: false,
          push_reroll: false,
          spend_to_shift_tier: false,
          flashback_setup: false
        }
      },
      建角: {
        mode: 'preset',
        point_buy_budget: 75,
        allow_custom_roll: true,
        presets: [
          {
            id: 'cain', name: '凯恩', role: '折剑巡路骑士',
            bio: '甲片上还留着旧年河谷战役的豁口，说话直来直去，看见落单的商旅总爱多顺路送一程。',
            attrs: { str: 16, dex: 12, con: 15, int: 10, wis: 12, cha: 12 },
            skills: { athletics: 3, stealth: 0, investigation: 1, perception: 2, insight: 2, arcana: 0, attack: 4 },
            init_tags: ['knight_plate'],
            init_items: ['healing_potion', 'torch'],
            init_abilities: ['smite_strike']
          },
          {
            id: 'lyra', name: '莱拉', role: '灰塔学徒法师',
            bio: '袍角常沾着干透的灰烬，手边那本法术笔记写满了密密麻麻的批注。平时总嫌麻烦，真动起真格来却比谁都护着同伴。',
            attrs: { str: 8, dex: 14, con: 12, int: 17, wis: 13, cha: 11 },
            skills: { athletics: 0, stealth: 2, investigation: 4, perception: 2, insight: 2, arcana: 5, attack: 4 },
            init_tags: ['arcane_ward'],
            init_items: ['healing_potion', 'rune_cloak'],
            init_abilities: ['arcane_bolt', 'minor_mend']
          },
          {
            id: 'bren', name: '布伦', role: '森林采药斥候',
            bio: '走路轻得像落叶，腰间挂着几只装满苦味草膏的小皮囊。熟悉官道外头每一条野径，也最懂怎么避开半夜亮火的营地。',
            attrs: { str: 11, dex: 17, con: 13, int: 12, wis: 15, cha: 10 },
            skills: { athletics: 2, stealth: 5, investigation: 2, perception: 4, insight: 3, arcana: 0, attack: 4 },
            init_tags: ['scout_step'],
            init_items: ['healing_potion', 'torch'],
            init_abilities: ['minor_mend']
          }
        ]
      },
      属性: [
        { id: 'str', name: '力量', init: 12, min: 6, max: 20, aliases: ['STR'] },
        { id: 'dex', name: '敏捷', init: 12, min: 6, max: 20, aliases: ['DEX'] },
        { id: 'con', name: '体质', init: 12, min: 6, max: 20, aliases: ['CON'] },
        { id: 'int', name: '智力', init: 12, min: 6, max: 20, aliases: ['INT'] },
        { id: 'wis', name: '感知', init: 12, min: 6, max: 20, aliases: ['WIS'] },
        { id: 'cha', name: '魅力', init: 10, min: 6, max: 20, aliases: ['CHA'] }
      ],
      派生: [
        { id: 'str_mod', name: '力量调整', op: 'linear', base: -5, terms: [{ ref: 'str', mul: 0.5 }], floor: true },
        { id: 'dex_mod', name: '敏捷调整', op: 'linear', base: -5, terms: [{ ref: 'dex', mul: 0.5 }], floor: true },
        { id: 'int_mod', name: '智力调整', op: 'linear', base: -5, terms: [{ ref: 'int', mul: 0.5 }], floor: true },
        { id: 'wis_mod', name: '感知调整', op: 'linear', base: -5, terms: [{ ref: 'wis', mul: 0.5 }], floor: true }
      ],
      资源: [
        { id: 'hp', name: '生命', init: 24, min: 0, max: 32, direction: 'down_is_bad', shock_gte: 6, on_limit: [{ op: 'trigger_ending', target: 'end_dnd_fall' }], aliases: ['HP'] },
        { id: 'spell_slot', name: '法术位', init: 3, min: 0, max: 4, direction: 'down_is_bad', aliases: ['术位'] },
        { id: 'stamina', name: '斗气/余勇', init: 3, min: 0, max: 4, direction: 'down_is_bad', aliases: ['体力'] }
      ],
      技能: [
        { id: 'athletics', name: '运动/强攻', attr: 'str', attr_mod_derived: 'str_mod', base: 1, aliases: ['力量'] },
        { id: 'stealth', name: '隐匿潜行', attr: 'dex', attr_mod_derived: 'dex_mod', base: 1, aliases: ['潜行', '巧手'] },
        { id: 'investigation', name: '调查考据', attr: 'int', attr_mod_derived: 'int_mod', base: 1, aliases: ['调查', '端详'] },
        { id: 'perception', name: '察觉/追踪', attr: 'wis', attr_mod_derived: 'wis_mod', base: 1, aliases: ['察觉', '追踪'] },
        { id: 'insight', name: '察言观色', attr: 'wis', attr_mod_derived: 'wis_mod', base: 1, aliases: ['交涉'] },
        { id: 'arcana', name: '奥秘施法', attr: 'int', attr_mod_derived: 'int_mod', base: 1, aliases: ['施法', '奥秘'] },
        { id: 'attack', name: '战技交锋', attr: 'str', attr_mod_derived: 'str_mod', base: 2, aliases: ['攻击', '交锋'] }
      ],
      道具: [
        { id: 'healing_potion', name: '治疗药水', consume_mode: 'charges', init_charges: 2, start_owned: true, desc: '甜涩的红莓药液，喝下可迅速愈合皮肉创口。', effects: [{ op: 'mod_resource', target: 'hp', delta: 8 }] },
        { id: 'torch', name: '松脂火把', consume_mode: 'charges', init_charges: 3, start_owned: true, desc: '驱散林间雾暗，照出山道岔口的伪装陷阱。', effects: [{ op: 'add_tag', target: 'high_ground' }] },
        { id: 'rune_cloak', name: '灰塔符文披风', consume_mode: 'infinite', init_charges: 1, start_owned: false, passive_tag: 'arcane_ward', desc: '织入防护银丝的旧旅袍，受袭时可卸去些许冲击。', effects: [{ op: 'add_tag', target: 'high_ground' }] }
      ],
      特技: [
        { id: 'smite_strike', name: '斩铁重击', kind: 'combat', skill: 'attack', cost_res: 'stamina', cost_val: 1, flat_mod: 3, once_encounter: true, desc: '倾注余勇劈出沉重一击，重创强敌并震断其动作。', effects: [{ op: 'damage_threat', delta: 2 }, { op: 'interrupt_intent' }] },
        { id: 'arcane_bolt', name: '奥术飞弹', kind: 'combat', skill: 'arcana', cost_res: 'spell_slot', cost_val: 1, flat_mod: 3, once_encounter: false, desc: '耗费一环法术位唤出必定命中的奥术光矢，打击敌方架势。', effects: [{ op: 'damage_threat', delta: 1 }] },
        { id: 'minor_mend', name: '次级治愈术', kind: 'direct', cost_res: 'spell_slot', cost_val: 1, once_encounter: false, desc: '引动温和微光抚平皮肉裂伤，回复少量生命。', effects: [{ op: 'mod_resource', target: 'hp', delta: 6 }] }
      ],
      标签: [
        { id: 'high_ground', name: '先机在握', exclusiveGroup: 'stance', priority: 2, duration: 2, when: '', mod: { advantage: true }, aura_text: '你占据上风视野，出手角度干净利落' },
        { id: 'singed', name: '炉渣灼痛', exclusiveGroup: 'burn', priority: 1, duration: 2, when: '', mod: { flat: -2 }, aura_text: '衣甲焦糊发烫，动作略微迟滞' },
        { id: 'knight_plate', name: '重甲护身', exclusiveGroup: 'armor', priority: 1, duration: -1, when: '', mod: { mitigate: 1 }, aura_text: '铆钉板甲与厚皮衬里替你卸下皮肉刮擦' },
        { id: 'arcane_ward', name: '奥秘灵觉', exclusiveGroup: 'relic', priority: 1, duration: -1, when: '', mod: { flat: 2, protect_fumble: true }, aura_text: '魔网微澜时刻轻拂指尖，难在施法时彻底失控' },
        { id: 'scout_step', name: '林间轻足', exclusiveGroup: 'armor', priority: 1, duration: -1, when: '', mod: { flat: 2 }, aura_text: '踩在落叶碎石上的步点既轻且稳' }
      ],
      线索: [], 威胁: [], 时钟: [], 牌堆: [], 场景: [], 人物: [],
      结局: [{ id: 'end_dnd_fall', title: '冒险折戟长夜', type: 'ruin', summary: '力战耗尽最后一分生机，林道与荒原上的火光悄然熄灭。' }],
      开场白: ''
    };

    if (含示例) {
      pack.开场白 = '灰钟酒馆的壁炉烧得劈啪作响，外头却下着细冷的秋雨。药材商老霍尔把一只沾满泥巴的断辕铁环搁在橡木桌上，指节发白：原本该在黄昏进镇的货车队，连车带马全断在城西断桥那段林道里了。老板娘递来一碗热麦酒，压低嗓子提醒你，昨夜林子里头传来过打铁似的叮当声，可那座废弃石窑早就塌了顶，哪儿来的铁匠。';
      pack.人物 = [
        {
          id: 'npc_mila', name: '护卫米拉', role: '老霍尔的雇佣弩手',
          public_appearance: '肩挎上过弦的轻型手弩，披着溅满泥点的短斗篷。',
          voice_and_manner: '说话简练果断，瞄准前习惯抿嘴轻吹掉弦上的雨水。',
          known_gossip: '在山道口伏击时受过伤，一直想夺回被劫走的药车伙计。',
          assist_skill: 'attack',
          assist_text: '米拉从侧翼掩护放出一记精准弩箭牵制敌人',
          assist_effects: [{ op: 'damage_threat', delta: 1 }]
        }
      ];
      pack.结局.unshift({ id: 'end_dnd_win', title: '护回药车与石窑密账', type: 'triumph', when: 'flag:boss_defeated && clue.cl_ledger==truth', summary: '蚀铁头目被你压制擒下，货车伙计顺利脱险，账本残页也交到镇议会手中。' });
      pack.线索 = [
        { id: 'cl_ring', title: '断辕铁环', core_clue: true, surface: '铁环断口泛着一圈焦蓝，不像山洪或兽爪扯裂的模样。', truth: '这是被某种高热铁钳先烧红再猛力绞断的，铸造手法带着黑石氏族偷炉铁匠的习惯。', polluted: '雨水冲淡了焦痕，你只当是老旧货车失修自己崩断的。' },
        { id: 'cl_tracks', title: '泥地铁靴印', core_clue: true, surface: '车辙边除了拉货骡马印，还散着几排杂乱矮小的抓痕。', truth: '杂乱蹄印里混着一双沉重得反常的铁掌靴印，特意压着骡车退往北坡那座废弃石窑。', polluted: '你顺着滑落的土坡往溪谷望去，差点跟着野鹿踩出的兽径绕进深山。' },
        { id: 'cl_ledger', title: '石窑账本残页', core_clue: true, surface: '铁箱夹层里压着一张没烧完的炭笔货单。', truth: '货单背面盖着城内商会管事的私印便条，这批药材根本不是半道撞见劫匪，而是早有内应通风报信。', polluted: '火灰把字迹熏黑了大半，你勉强只认出几味常见止血草药名字。' }
      ];
      pack.威胁 = [
        {
          id: 'th_goblin_chief', name: '蚀铁哥布林头目', desc: '戴着熏黑铁锅当头盔的强壮地精，拎着一柄烧红的铁匠长锤。',
          resist_skill: 'attack', hp_tiers: 3,
          intents: [
            { telegraph: '它嘶吼着高举滚烫铁锤，摆出兜头横扫的架势', effects: [{ op: 'mod_resource', target: 'hp', delta: -4 }] },
            { telegraph: '它伸爪抓起炉膛里炽红的炭渣朝你面门扬来', effects: [{ op: 'add_tag', target: 'singed' }] },
            { telegraph: '它鼓起腮帮把铜哨含进嘴里，正准备吹响招来外围喽啰', effects: [{ op: 'mod_resource', target: 'stamina', delta: -1 }] }
          ]
        }
      ];
      pack.场景 = [
        {
          id: 's_tavern', name: '灰钟酒馆',
          atmo: '壁炉火光映着湿漉漉的门廊，车夫与酒客缩在木桌边小声议论城西断桥的传闻。',
          npc_tell: '药材商老霍尔反复搓着枯瘦手背，每次门外响起马蹄声就惊得猛站起来张望。',
          exits: ['s_bridge'],
          hotzones: [
            {
              id: 'hz_ring', label: '端详断辕铁环', skill: 'investigation', dc: 11, core_clue: 'cl_ring',
              fail_forward_cost: '请酒馆铁匠凑近火光帮看一眼',
              keywords: ['铁环', '断辕', '桌案'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_ring', tier: 'truth' }, { op: 'add_tag', target: 'high_ground' }],
                success: [{ op: 'unlock_clue', target: 'cl_ring', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_ring', tier: 'surface' }],
                failure: [{ op: 'unlock_clue', target: 'cl_ring', tier: 'surface' }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_ring' }]
              }
            },
            {
              id: 'hz_driver', label: '安抚惊慌车夫套问', skill: 'insight', dc: 12,
              keywords: ['车夫', '老板娘', '霍尔', '打听'],
              outcomes: {
                crit_success: [{ op: 'grant_item', target: 'healing_potion' }, { op: 'emit_contract', text: '车夫稳住心神后绘声绘色说起石窑北坡有暗光，老板娘顺手塞给你一瓶备用的治疗药水' }],
                success: [{ op: 'emit_contract', text: '车夫想起劫匪撤走前朝山坳里的塌顶石窑方向发过一声怪哨' }],
                partial: [{ op: 'emit_contract', text: '车夫结结巴巴说出大约有铁器碰撞声，却分不清具体方向' }],
                failure: [{ op: 'emit_contract', text: '车夫吓得牙关打颤，抱着热茶碗连一句完整的话都拼不连贯' }],
                crit_failure: [{ op: 'mod_resource', target: 'stamina', delta: -1 }]
              }
            },
            {
              id: 'hz_to_bridge', label: '冒雨赶赴断桥林道', skill: 'perception', no_roll: true, dc: 5,
              keywords: ['断桥', '出发', '林道', '出城'],
              outcomes: { success: [{ op: 'move_scene', target: 's_bridge' }] }
            }
          ]
        },
        {
          id: 's_bridge', name: '断桥林道',
          atmo: '坍塌半截的石桥横跨浑浊溪流，两辆翻倒的木板货车陷在深泥沟里，篷布被雨水浇透。',
          npc_tell: '林道深处枯枝偶有折断声，风里混着一丝刺鼻的煤烟味。',
          exits: ['s_tavern', 's_kiln'],
          hotzones: [
            {
              id: 'hz_tracks', label: '追踪泥地铁靴印', skill: 'perception', dc: 12, core_clue: 'cl_tracks',
              fail_forward_cost: '沿着散落药草包摸进林道',
              keywords: ['脚印', '靴印', '泥地', '货车', '追踪'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_tracks', tier: 'truth' }, { op: 'add_tag', target: 'high_ground' }],
                success: [{ op: 'unlock_clue', target: 'cl_tracks', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_tracks', tier: 'surface' }],
                failure: [{ op: 'unlock_clue', target: 'cl_tracks', tier: 'surface' }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_tracks' }]
              }
            },
            {
              id: 'hz_sneak_kiln', label: '潜行摸近废弃石窑', skill: 'stealth', dc: 13, blind: true,
              keywords: ['石窑', '山坳', '潜行', '摸近'],
              outcomes: {
                crit_success: [{ op: 'move_scene', target: 's_kiln' }, { op: 'add_tag', target: 'high_ground' }],
                success: [{ op: 'move_scene', target: 's_kiln' }],
                partial: [{ op: 'move_scene', target: 's_kiln' }, { op: 'switch_phase', phase: 'encounter', threat_id: 'th_goblin_chief' }],
                failure: [{ op: 'move_scene', target: 's_kiln' }, { op: 'switch_phase', phase: 'encounter', threat_id: 'th_goblin_chief' }, { op: 'mod_resource', target: 'hp', delta: -3 }],
                crit_failure: [{ op: 'move_scene', target: 's_kiln' }, { op: 'switch_phase', phase: 'encounter', threat_id: 'th_goblin_chief' }, { op: 'mod_resource', target: 'hp', delta: -5 }]
              }
            }
          ]
        },
        {
          id: 's_kiln', name: '废弃石窑',
          atmo: '塌顶石窑内部竟生着一盆暗红炭火，被捆住手脚的车队伙计缩在木柱后头，铁箱就在火塘边。',
          npc_tell: '戴铁锅头盔的哥布林头目正挥锤敲打着从车队抢来的铁锁，火光把它的影子拉得满墙晃动。',
          exits: ['s_bridge'],
          hotzones: [
            {
              id: 'hz_fight', label: '出手压制蚀铁头目', skill: 'attack', alt_skills: ['arcana'], dc: 13, threat_id: 'th_goblin_chief',
              keywords: ['头目', '哥布林', '交锋', '攻击', '施法'],
              outcomes: {
                crit_success: [{ op: 'switch_phase', phase: 'explore' }, { op: 'set_flag', target: 'boss_defeated' }, { op: 'emit_contract', text: '一击震飞哥布林头目手里的长锤，余下的小地精吓得丢下兵刃钻进荒草丛' }],
                success: [{ op: 'switch_phase', phase: 'explore' }, { op: 'set_flag', target: 'boss_defeated' }, { op: 'emit_contract', text: '经过几合紧咬攻防，你顺利制服了头目并护下被劫的车队货箱' }],
                partial: [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_goblin_chief' }, { op: 'mod_resource', target: 'hp', delta: -3 }],
                failure: [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_goblin_chief' }, { op: 'mod_resource', target: 'hp', delta: -5 }],
                crit_failure: [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_goblin_chief' }, { op: 'mod_resource', target: 'hp', delta: -7 }, { op: 'add_tag', target: 'singed' }]
              }
            },
            {
              id: 'hz_ledger', label: '起获铁箱账本残页', skill: 'investigation', alt_skills: ['athletics'], dc: 11, core_clue: 'cl_ledger',
              fail_forward_cost: '顶着火星烫伤强行撬开铁箱角',
              keywords: ['铁箱', '账本', '内应', '货单'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_ledger', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_ledger', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_ledger', tier: 'surface' }],
                failure: [{ op: 'unlock_clue', target: 'cl_ledger', tier: 'surface' }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_ledger' }]
              }
            }
          ]
        }
      ];
    }
    return pack;
  }

  function 建BitD(含示例) {
    var pack = {
      启用: true,
      版本: 1,
      格式: 'eleckoi.trpg-pack',
      框架: 'bitd_horror',
      主题: 'noir_transit',
      自由度: { hintMode: 'fold', allowFreeMove: true },
      名称: 含示例 ? '末班七号站台（规则怪谈示例）' : '规则怪谈 · 时钟与手电耗竭骨架',
      简介: '多颗六面骰取最高点（零骰罚掷两骰取低）、压力闪回、倒计时时钟、手电降档骰与事件牌堆。',
      规则: {
        dice_mode: 'pool_highest',
        sides: 6,
        comparator: 'band',
        bands: [
          { degree: 'crit_success', min: 6, max: 6, require_double_six: true },
          { degree: 'success', min: 6, max: 6 },
          { degree: 'partial', min: 4, max: 5 },
          { degree: 'failure', min: 1, max: 3 }
        ],
        enable_position_effect: true,
        enable_encounter: false,
        dynamicGrantMode: 'open',
        degree_labels: {
          crit_success: '双六奇效',
          success: '安然过关',
          partial: '惊险做成但惹动异常',
          failure: '失策步入险境',
          crit_failure: '触犯死律崩塌'
        },
        intervention: {
          spend_to_boost: false,
          push_reroll: false,
          spend_to_shift_tier: false,
          flashback_setup: true,
          flashback_resource: 'stress',
          flashback_cost: 2
        }
      },
      建角: {
        mode: 'preset',
        point_buy_budget: 7,
        allow_custom_roll: false,
        presets: [
          {
            id: 'xu_an', name: '许安', role: '加班归家的测绘员',
            bio: '肩上挎着卷图纸筒，习惯把每条通道的门牌和步距默默记在心里。越是慌的时候，他反而越爱拿铅笔在纸边画草图压惊。',
            attrs: { study: 2, prowl: 1, finesse: 2, resolve: 2 },
            skills: { study: 2, prowl: 1, finesse: 2, resolve: 2 },
            init_tags: ['calm_sketch'],
            init_items: ['flashlight_item'],
            init_abilities: ['steady_glance']
          },
          {
            id: 'ji_qing', name: '季晴', role: '夜间便利店店员',
            bio: '帆布包里常年备着胶带、干电池和半包薄荷糖。嘴上念叨着想早点回家补觉，可真碰见落单发抖的人，还是会先把热饮塞过去。',
            attrs: { study: 2, prowl: 2, finesse: 1, resolve: 2 },
            skills: { study: 2, prowl: 2, finesse: 1, resolve: 2 },
            init_tags: ['mint_relief'],
            init_items: ['flashlight_item'],
            init_abilities: ['flash_brace']
          },
          {
            id: 'tang_he', name: '唐鹤', role: '老地铁检修工',
            bio: '袖口洗得发白，腰上挂着一串叮当作响的检修钥匙。他在这条老线路底下走了大半辈子，哪节车厢的灯管眨得不对劲，扫一眼就能察觉。',
            attrs: { study: 1, prowl: 2, finesse: 2, resolve: 2 },
            skills: { study: 1, prowl: 2, finesse: 2, resolve: 2 },
            init_tags: ['calm_sketch'],
            init_items: ['flashlight_item'],
            init_abilities: ['steady_glance']
          }
        ]
      },
      属性: [
        { id: 'study', name: '洞察', init: 1, min: 0, max: 4, aliases: ['细看', '研究'] },
        { id: 'prowl', name: '潜行', init: 1, min: 0, max: 4, aliases: ['匿踪', '屏息'] },
        { id: 'finesse', name: '巧手', init: 1, min: 0, max: 4, aliases: ['灵巧'] },
        { id: 'resolve', name: '决断', init: 1, min: 0, max: 4, aliases: ['抗压', '胆量'] }
      ],
      派生: [],
      资源: [
        { id: 'stress', name: '压力', init: 0, min: 0, max: 9, direction: 'up_is_bad', shock_gte: 3, on_limit: [{ op: 'trigger_ending', target: 'end_bitd_break' }], aliases: ['精神压力'] },
        { id: 'flashlight', name: '手电余电', type: 'usage_die', usage_chain: ['d8', 'd6', 'd4'], degrade_lte: 2, init: 1, min: 0, max: 1, direction: 'down_is_bad', aliases: ['手电'] }
      ],
      技能: [
        { id: 'study', name: '洞察', attr: 'study', base: 1, aliases: ['观察', '细读'] },
        { id: 'prowl', name: '潜行', attr: 'prowl', base: 1, aliases: ['躲避', '绕行'] },
        { id: 'finesse', name: '巧手', attr: 'finesse', base: 1, aliases: ['翻找', '撬锁'] },
        { id: 'resolve', name: '决断', attr: 'resolve', base: 1, aliases: ['硬抗', '拉闸'] }
      ],
      道具: [
        { id: 'flashlight_item', name: '应急强光手电', consume_mode: 'usage_die', usage_chain: ['d8', 'd6', 'd4'], degrade_lte: 2, resource_id: 'flashlight', start_owned: true, desc: '照射黑暗涂鸦与隐藏刻度，每次深照可能令余电降档。', effects: [] }
      ],
      特技: [
        { id: 'steady_glance', name: '默数步距压惊', kind: 'direct', cost_res: '', cost_val: 0, once_encounter: false, desc: '闭眼默念通道砖数稳住心神，稍解逼近的心理压迫。', effects: [{ op: 'mod_resource', target: 'stress', delta: -1 }, { op: 'remove_tag', target: 'in_dark' }] },
        { id: 'flash_brace', name: '逆光急断', kind: 'boost', skill: 'finesse', cost_res: '', cost_val: 0, flat_mod: 1, desc: '借冷白灯光余晖稳住手部动作，小幅提高灵巧精度。', effects: [] }
      ],
      标签: [
        { id: 'in_dark', name: '灯管暗灭', exclusiveGroup: 'station_light', priority: 2, duration: 2, when: '', mod: { pool_mod: -1 }, aura_text: '头顶日光灯刺啦熄灭，四周只剩隧道吹出的闷风' },
        { id: 'calm_sketch', name: '路线测绘在胸', exclusiveGroup: 'station_trait', priority: 1, duration: -1, when: '', mod: { pool_mod: 1 }, aura_text: '站台每根立柱间距都在脑海里标好了刻度' },
        { id: 'mint_relief', name: '清凉定神', exclusiveGroup: 'station_trait', priority: 1, duration: -1, when: '', mod: { protect_fumble: true }, aura_text: '舌底一丝薄荷凉意压住了发抖的念头' }
      ],
      线索: [], 威胁: [], 时钟: [], 牌堆: [], 场景: [], 人物: [],
      结局: [{ id: 'end_bitd_break', title: '失神滞留长夜站台', type: 'ruin', summary: '压力彻底冲垮理智防线，你在幽灵列车的报站女声里下意识迈出了黄线。' }],
      开场白: ''
    };

    if (含示例) {
      pack.开场白 = '末班车广播刚卡顿了一瞬，七号站台顶上的日光灯便齐刷刷暗成发青的冷白。电子屏上的站名全乱了码，只有铁栏杆上新贴着一张被胶水糊皱的白纸须知：别回头数背后有几双鞋、灯灭时立刻背对轨道、听见检票钳轻响就出示车票。远处隧道口传来潮湿的铁轨震颤，可站台尽头那扇写着「工作人员通道」的铁门，此刻正虚掩着一条窄缝。';
      pack.人物 = [
        {
          id: 'npc_chen', name: '老陈', role: '值班室老站务员',
          public_appearance: '缩在检票闸机阴影里，怀里紧紧抱着一盏灭掉的信号提灯。',
          voice_and_manner: '语速压得很低，每说完一句都会下意识朝轨道玻璃瞄一眼。',
          known_gossip: '手里知道工作人员通道哪道铁闸不必触动报警响铃。',
          assist_skill: 'prowl',
          assist_text: '老陈拉了你一把避开巡逻车灯直射',
          assist_effects: [{ op: 'mod_resource', target: 'stress', delta: -1 }]
        }
      ];
      pack.结局.unshift({ id: 'end_bitd_win', title: '升起卷帘走出末班站台', type: 'triumph', when: 'flag:escaped_station', summary: '应急闸刀合上瞬间，夜风顺着楼梯通道灌入，凌晨街灯正安静地亮在地面出口之外。' });
      pack.时钟 = [
        { id: 'clk_midnight', name: '午夜幽灵列车进站', segments: 6, on_full: [{ op: 'mod_resource', target: 'stress', delta: 3 }, { op: 'emit_contract', text: '站台远端刺眼的车灯猛地劈开黑暗，幽灵末班车滑入月台并开启所有锈蚀车门' }] },
        { id: 'clk_gaze', name: '异常注视逼近', segments: 4, on_full: [{ op: 'add_tag', target: 'in_dark' }, { op: 'mod_resource', target: 'stress', delta: 2 }] }
      ];
      pack.牌堆 = [
        {
          id: 'deck_station', name: '站台怪谈异变牌堆',
          cards: [
            { id: 'c_bell', title: '空荡广播杂音', text: '头顶喇叭突然沙沙响起早已停运的报站女声，念出你的名字末字。', effects: [{ op: 'mod_resource', target: 'stress', delta: 1 }] },
            { id: 'c_shoe', title: '玻璃里的倒影鞋尖', text: '站台广告灯箱玻璃中，紧挨着你脚跟后方多出一双湿透的白胶鞋。', effects: [{ op: 'tick_clock', target: 'clk_gaze', delta: 1 }] },
            { id: 'c_ticket', title: '卡在夹缝里的旧票根', text: '风吹起一张没过期的纸质乘车副券，背面盖着清晰的值班印章。', effects: [{ op: 'set_flag', target: 'has_real_ticket' }] },
            { id: 'c_flicker', title: '长明灯一瞬回稳', text: '候车廊尽头的灯管恢复了稳稳的暖白光亮，压力略微喘息。', effects: [{ op: 'mod_resource', target: 'stress', delta: -1 }] }
          ]
        }
      ];
      pack.线索 = [
        { id: 'cl_notice', title: '胶水糊皱的站台须知', core_clue: true, surface: '白纸须知字迹工整，写着三条看似救命的乘客守则。', truth: '须知背面藏着前任夜班站务员用指甲划出的反话：白纸第三条是假的，真正的安全票根在调度室抽屉里。', polluted: '灯太暗了，你把反面划痕当成普通折纸印子，还牢牢背下了伪造的第三条。' },
        { id: 'cl_graffiti', title: '柱后萤光涂鸦', core_clue: true, surface: '立柱背面用红笔写着杂乱的箭头符号。', truth: '柱后涂鸦指出每当灯闪烁停顿，站台玻璃里映出的那扇门才是活门。', polluted: '涂鸦边缘被湿气晕散，你一时看反了左右指示。' },
        { id: 'cl_switch', title: '停运单与应急闸刀', core_clue: true, surface: '闸箱上贴着红章停运通知，旁边垂着两根红黑电源线。', truth: '拉闸前必须先切断广播回路，否则剧烈的电流蜂鸣会惊醒轨道里的东西。', polluted: '你急着脱身，没看停运单右下角写着的分闸顺序。' }
      ];
      pack.场景 = [
        {
          id: 's_gate', name: '检票闸口',
          atmo: '几台老式三棍闸机锈死在门口，铁栏杆上的白纸须知被过堂风吹得哗啦轻响。',
          npc_tell: '闸机旁失物招领箱虚掩着，似乎刚被人匆匆翻找过。',
          exits: ['s_hall'],
          hotzones: [
            {
              id: 'hz_notice', label: '细读站台须知', skill: 'study', core_clue: 'cl_notice', fail_forward_cost: '多耗费心神仍读出背面指甲印',
              keywords: ['须知', '白纸', '规则'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_notice', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_notice', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_notice', tier: 'surface' }, { op: 'tick_clock', target: 'clk_midnight', delta: 1 }],
                failure: [{ op: 'unlock_clue', target: 'cl_notice', tier: 'surface' }, { op: 'mod_resource', target: 'stress', delta: 2 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_notice' }, { op: 'tick_clock', target: 'clk_gaze', delta: 1 }]
              }
            },
            {
              id: 'hz_go_hall', label: '摸向熄灯候车廊', skill: 'prowl', no_roll: true,
              keywords: ['候车廊', '通道', '进去'],
              outcomes: { success: [{ op: 'move_scene', target: 's_hall' }, { op: 'tick_clock', target: 'clk_midnight', delta: 1 }] }
            }
          ]
        },
        {
          id: 's_hall', name: '熄灯候车廊',
          atmo: '整排候车长椅空无一人，隔着几根立柱之后偶有缓慢拖曳的阴影掠过。',
          npc_tell: '广告灯箱偶尔眨亮一瞬，照出墙后模糊红痕与地面干涸水迹。',
          exits: ['s_gate', 's_booth'],
          hotzones: [
            {
              id: 'hz_graffiti', label: '打手电照柱后涂鸦', skill: 'study', core_clue: 'cl_graffiti', fail_forward_cost: '手电消耗降档换取辨清涂鸦',
              keywords: ['手电', '涂鸦', '立柱'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_graffiti', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_graffiti', tier: 'truth' }, { op: 'consume_item', target: 'flashlight_item' }],
                partial: [{ op: 'unlock_clue', target: 'cl_graffiti', tier: 'surface' }, { op: 'consume_item', target: 'flashlight_item' }],
                failure: [{ op: 'unlock_clue', target: 'cl_graffiti', tier: 'surface' }, { op: 'tick_clock', target: 'clk_gaze', delta: 1 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_graffiti' }, { op: 'mod_resource', target: 'stress', delta: 2 }]
              }
            },
            {
              id: 'hz_draw_event', label: '探查站台骤变异响', skill: 'resolve', no_roll: true,
              keywords: ['异响', '风声', '广播', '牌堆'],
              outcomes: { success: [{ op: 'draw_deck', target: 'deck_station', count: 1 }] }
            },
            {
              id: 'hz_stealth_booth', label: '屏息潜入调度玻璃房', skill: 'prowl',
              keywords: ['调度', '玻璃房', '铁门', '工作人员'],
              outcomes: {
                crit_success: [{ op: 'move_scene', target: 's_booth' }],
                success: [{ op: 'move_scene', target: 's_booth' }],
                partial: [{ op: 'move_scene', target: 's_booth' }, { op: 'tick_clock', target: 'clk_gaze', delta: 1 }],
                failure: [{ op: 'move_scene', target: 's_booth' }, { op: 'tick_clock', target: 'clk_gaze', delta: 1 }, { op: 'mod_resource', target: 'stress', delta: 2 }],
                crit_failure: [{ op: 'tick_clock', target: 'clk_gaze', delta: 2 }, { op: 'mod_resource', target: 'stress', delta: 3 }]
              }
            }
          ]
        },
        {
          id: 's_booth', name: '调度玻璃房',
          atmo: '玻璃里头映着站台的冷光，控制台上贴满发黄值班便签，墙角就是手动应急闸刀箱。',
          npc_tell: '控制台收音器发出低沉嗡鸣，窗玻璃外侧似乎停着一抹看不清五官的站姿。',
          exits: ['s_hall'],
          hotzones: [
            {
              id: 'hz_switch', label: '查明停运单后拉闸', skill: 'finesse', alt_skills: ['resolve'], core_clue: 'cl_switch',
              fail_forward_cost: '强行拍下断路卡扣脱身',
              keywords: ['闸刀', '停运单', '应急', '拉闸'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_switch', tier: 'truth' }, { op: 'set_flag', target: 'escaped_station' }, { op: 'emit_contract', text: '你先利落摘掉广播回路再拉下应急闸刀，出口卷帘门顿时通电升起' }],
                success: [{ op: 'unlock_clue', target: 'cl_switch', tier: 'truth' }, { op: 'set_flag', target: 'escaped_station' }],
                partial: [{ op: 'unlock_clue', target: 'cl_switch', tier: 'surface' }, { op: 'tick_clock', target: 'clk_midnight', delta: 1 }, { op: 'set_flag', target: 'escaped_station' }],
                failure: [{ op: 'unlock_clue', target: 'cl_switch', tier: 'surface' }, { op: 'mod_resource', target: 'stress', delta: 2 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_switch' }, { op: 'tick_clock', target: 'clk_gaze', delta: 2 }]
              }
            }
          ]
        }
      ];
    }
    return pack;
  }

  function 建PbtA(含示例) {
    var pack = {
      启用: true,
      版本: 1,
      格式: 'eleckoi.trpg-pack',
      框架: 'pbta_mystery',
      主题: 'mystery_salon',
      自由度: { hintMode: 'fold', allowFreeMove: true },
      名称: 含示例 ? '雪夜山庄遗嘱（轻叙事推理示例）' : 'PbtA 轻叙事与秘密团骨架',
      简介: '两颗六面骰加轻属性，十以上稳妥达成、七至九代价成功，适合悬疑社交与人物暗战。',
      规则: {
        dice_mode: 'ndm_sum',
        count: 2,
        sides: 6,
        comparator: 'band',
        bands: [
          { degree: 'crit_success', min: 12 },
          { degree: 'success', min: 10, max: 11 },
          { degree: 'partial', min: 7, max: 9 },
          { degree: 'failure', max: 6 }
        ],
        enable_position_effect: false,
        enable_encounter: false,
        dynamicGrantMode: 'open',
        degree_labels: {
          crit_success: '妙手翻盘',
          success: '稳妥成事',
          partial: '达成却留破绽',
          failure: '失手生变',
          crit_failure: '满盘露馅'
        },
        intervention: {
          spend_to_boost: false,
          push_reroll: false,
          spend_to_shift_tier: true,
          shift_resource: 'leverage',
          shift_cost: 1,
          flashback_setup: false
        }
      },
      建角: {
        mode: 'preset',
        point_buy_budget: 3,
        allow_custom_roll: false,
        presets: [
          {
            id: 'gu_yan', name: '顾言', role: '私人律师',
            bio: '公文包永远擦得一尘不染，说话客气却滴水不漏。这趟上山宣读遗嘱前，他已在心里把每位亲戚的退路都盘过一遍。',
            attrs: { calm: 2, sharp: 1, edge: 0, empathy: 0 },
            skills: { calm: 2, sharp: 1, edge: 0, empathy: 0 }
          },
          {
            id: 'su_tang', name: '苏棠', role: '久未露面的外甥女',
            bio: '围着一条旧羊绒围巾，看着像是被大雪冻得不太爱搭话。其实她记性好得惊人，谁在席间端杯时指尖发颤，全落在她眼里。',
            attrs: { calm: 1, sharp: 2, edge: 0, empathy: 1 },
            skills: { calm: 1, sharp: 2, edge: 0, empathy: 1 }
          },
          {
            id: 'lu_chen', name: '陆沉', role: '山庄家庭医生',
            bio: '袖口总带着一丝苦杏仁味的消毒皂香，遇事不急不躁。他比谁都清楚老主人临终前那几晚睡得多不安稳。',
            attrs: { calm: 1, sharp: 1, edge: 0, empathy: 2 },
            skills: { calm: 1, sharp: 1, edge: 0, empathy: 2 }
          }
        ]
      },
      属性: [
        { id: 'calm', name: '冷静', init: 1, min: -1, max: 3, aliases: ['cool', '沉着'] },
        { id: 'sharp', name: '锐眼', init: 1, min: -1, max: 3, aliases: ['洞察', '观察'] },
        { id: 'edge', name: '锋芒', init: 0, min: -1, max: 3, aliases: ['硬气', '对峙'] },
        { id: 'empathy', name: '共情', init: 1, min: -1, max: 3, aliases: ['体察', '安抚'] }
      ],
      派生: [],
      资源: [
        { id: 'composure', name: '心神', init: 6, min: 0, max: 6, direction: 'down_is_bad', aliases: ['镇定'] },
        { id: 'leverage', name: '筹码', init: 3, min: 0, max: 5, direction: 'down_is_bad', aliases: ['羁绊', '人情'] }
      ],
      技能: [
        { id: 'calm', name: '冷静周旋', attr: 'calm', base: 0, aliases: ['冷静', '潜入'] },
        { id: 'sharp', name: '锐眼细查', attr: 'sharp', base: 0, aliases: ['锐眼', '调查'] },
        { id: 'edge', name: '锋芒试探', attr: 'edge', base: 0, aliases: ['锋芒', '施压'] },
        { id: 'empathy', name: '共情套话', attr: 'empathy', base: 0, aliases: ['共情', '安抚'] }
      ],
      道具: [],
      特技: [
        { id: 'piercing_word', name: '冷言点破', kind: 'boost', skill: 'sharp', cost_res: 'leverage', cost_val: 1, flat_mod: 1, desc: '耗费一点场面筹码拆穿对方话锋里的破绽。', effects: [] },
        { id: 'calm_breath', name: '静气定局', kind: 'direct', cost_res: 'leverage', cost_val: 1, desc: '顺着壁炉余温平复紊乱心绪，重拾从容筹码。', effects: [{ op: 'mod_resource', target: 'composure', delta: 2 }] }
      ],
      标签: [],
      线索: [], 威胁: [], 时钟: [], 牌堆: [], 场景: [], 人物: [], 结局: [], 开场白: ''
    };

    if (含示例) {
      pack.开场白 = '大雪把通往山下的盘山路彻底封死了，壁炉里的松木烧得暖烘烘的，可长桌边几张脸却一个比一个凉。管家刚把火漆封好的遗嘱铜匣摆上桌面，窗外便猛地断了电——黑暗不过持续了眨眼的工夫，备用烛火亮起时，铜匣上的火漆竟已裂开一道整齐的薄口。坐在主位左侧的大少爷先沉不住气，冷笑着把目光缓缓扫过在座每一个人。';
      pack.人物 = [
        {
          id: 'npc_acheng', name: '花匠阿诚', role: '温室老佣人',
          public_appearance: '棉袄袖口总沾着湿润腐叶土，沉默寡言地站在屏风边。',
          voice_and_manner: '只有提起兰花与老爷子嘱托时眼神才会亮一下。',
          known_gossip: '大雪前夜独自往温室端过一只带铜锁的小木箱。',
          assist_skill: 'sharp',
          assist_text: '阿诚在烛火暗角悄悄指了指老管家袖口边的苔泥',
          assist_effects: [{ op: 'mod_resource', target: 'composure', delta: 1 }]
        }
      ];
      pack.结局 = [
        { id: 'end_pbta_win', title: '雪夜拆封 · 遗嘱尘埃落定', type: 'triumph', when: 'flag:will_revealed', summary: '火漆掉包的真意与密嘱全数水落石出，暴雪初歇，众人各自安静退场。' }
      ];
      pack.时钟 = [
        { id: 'clk_suspicion', name: '席间猜忌升级', segments: 6, on_full: [{ op: 'mod_resource', target: 'composure', delta: -2 }, { op: 'emit_contract', text: '大少爷猛拍桌面要求立刻锁死所有人房间，席间彻底剑拔弩张' }] }
      ];
      pack.线索 = [
        { id: 'cl_wax', title: '裂开的火漆印', core_clue: true, surface: '铜匣封口的红蜡看似断成两截，边缘还算规整。', truth: '火漆并非刚撬开，而是早被热刀削薄后重新虚贴上去，断电只是借机遮眼。', polluted: '烛影摇曳下，你误当是铜匣受冷热缩胀自己崩开了封蜡。' },
        { id: 'cl_letter', title: '老爷子近月私信', core_clue: true, surface: '书桌抽屉夹层放着几页被撕去署名的旧草稿。', truth: '书房信笺揭露老爷子早在入冬前就把真遗嘱托付给花房照料兰花的旧仆。', polluted: '信纸字迹潦草，你只瞥见几笔账目数字便匆忙合上抽屉。' },
        { id: 'cl_butler', title: '管家袖口的湿苔与熔蜡', core_clue: true, surface: '管家端烛台时始终把手背在身侧，指节微微发紧。', truth: '管家袖口沾着温室里特有的湿苔泥与熔蜡碎屑，他调包并非图财，而是受老爷子临终密嘱试探谁会先撕破脸。', polluted: '你先入为主怀疑管家私吞遗产，反叫他彻底闭口不言。' }
      ];
      pack.场景 = [
        {
          id: 's_lounge', name: '壁炉客厅',
          atmo: '备用烛台投出长长人影，铜匣搁在长桌正中，门外风雪呼啸拍窗。',
          npc_tell: '大少爷攥着银餐刀把玩不语，老管家神色如常却悄悄退去了走廊阴影边。',
          exits: ['s_study', 's_greenhouse'],
          hotzones: [
            {
              id: 'hz_wax', label: '细看铜匣火漆裂口', skill: 'sharp', core_clue: 'cl_wax', fail_forward_cost: '被冷嘲一句仍看清切口',
              keywords: ['火漆', '铜匣', '封蜡'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_wax', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_wax', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_wax', tier: 'surface' }, { op: 'tick_clock', target: 'clk_suspicion', delta: 1 }],
                failure: [{ op: 'unlock_clue', target: 'cl_wax', tier: 'surface' }, { op: 'tick_clock', target: 'clk_suspicion', delta: 1 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_wax' }]
              }
            },
            {
              id: 'hz_comfort', label: '安抚并试探大少爷', skill: 'empathy',
              keywords: ['大少爷', '主位', '安抚', '谈话'],
              outcomes: {
                crit_success: [{ op: 'mod_resource', target: 'leverage', delta: 1 }, { op: 'emit_contract', text: '三言两语卸下大少爷的戒心，他泄出老爷子近来总半夜往花房去' }],
                success: [{ op: 'emit_contract', text: '大少爷冷哼一声别过视线，态度软了几分，不再一口咬定在座众人' }],
                partial: [{ op: 'tick_clock', target: 'clk_suspicion', delta: 1 }],
                failure: [{ op: 'mod_resource', target: 'composure', delta: -1 }, { op: 'tick_clock', target: 'clk_suspicion', delta: 1 }]
              }
            },
            {
              id: 'hz_to_study', label: '借口透气溜去二楼书房', skill: 'calm', no_roll: true,
              keywords: ['书房', '二楼', '上楼'],
              outcomes: { success: [{ op: 'move_scene', target: 's_study' }] }
            }
          ]
        },
        {
          id: 's_study', name: '书房暗门',
          atmo: '壁架排满精装旧法典，木桌上留着一点刚吹灭的蜡泪。',
          npc_tell: '窗棂挂着风雪，书架后头那只黄铜烛台明显比别处擦得更勤。',
          exits: ['s_lounge', 's_greenhouse'],
          hotzones: [
            {
              id: 'hz_letter', label: '翻查近月私人信笺', skill: 'sharp', core_clue: 'cl_letter', fail_forward_cost: '弄乱桌面引起警觉仍取得草稿',
              keywords: ['信笺', '抽屉', '书桌'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'truth' }],
                success: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'truth' }],
                partial: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'surface' }, { op: 'tick_clock', target: 'clk_suspicion', delta: 1 }],
                failure: [{ op: 'unlock_clue', target: 'cl_letter', tier: 'surface' }, { op: 'mod_resource', target: 'composure', delta: -1 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_letter' }]
              }
            },
            {
              id: 'hz_to_gh', label: '顺螺旋阶梯下往花房', skill: 'calm', no_roll: true,
              keywords: ['花房', '温室', '阶梯'],
              outcomes: { success: [{ op: 'move_scene', target: 's_greenhouse' }] }
            }
          ]
        },
        {
          id: 's_greenhouse', name: '雪夜温室花房',
          atmo: '玻璃穹顶结了一层厚霜，里头却暖意融融，几盆名贵冬兰花泥尚湿。',
          npc_tell: '老管家正站在炭炉边擦拭手套，听见脚步声并未惊慌，只是安静转过身来。',
          exits: ['s_lounge', 's_study'],
          hotzones: [
            {
              id: 'hz_butler', label: '摊牌指认并追问管家', skill: 'edge', alt_skills: ['empathy', 'calm'], core_clue: 'cl_butler', fail_forward_cost: '亮出书房物证迫使管家交代密嘱',
              keywords: ['管家', '摊牌', '对质', '花房'],
              outcomes: {
                crit_success: [{ op: 'unlock_clue', target: 'cl_butler', tier: 'truth' }, { op: 'set_flag', target: 'will_revealed' }],
                success: [{ op: 'unlock_clue', target: 'cl_butler', tier: 'truth' }, { op: 'set_flag', target: 'will_revealed' }],
                partial: [{ op: 'unlock_clue', target: 'cl_butler', tier: 'surface' }, { op: 'set_flag', target: 'will_revealed' }],
                failure: [{ op: 'unlock_clue', target: 'cl_butler', tier: 'surface' }, { op: 'mod_resource', target: 'composure', delta: -1 }],
                crit_failure: [{ op: 'pollute_clue', target: 'cl_butler' }, { op: 'tick_clock', target: 'clk_suspicion', delta: 2 }]
              }
            }
          ]
        }
      ];
    }
    return pack;
  }

  var 框架目录 = [
    { id: 'coc7e', name: '克苏鲁调查 · 理智与暗骰', desc: 'CoC 7e 口径：d100 百面奖惩骰、半数困难/五分之一极难、消耗幸运补过、孤注一掷与隐藏真相线索。' },
    { id: 'dnd5e', name: '剑与魔法 · d20 与法术位', desc: 'D&D 5e/PF2e 口径：1d20 优势/劣势对抗 DC、属性调整派生、法术位/体力消耗与敌方预告意图遭遇。' },
    { id: 'bitd_horror', name: '规则怪谈 · 时钟、闪回与牌堆', desc: '暗夜刀锋口径：Nd6 取最高点、可控/冒险/绝境立场、压力闪回、倒计时时钟、手电降档骰与事件牌堆。' },
    { id: 'pbta_mystery', name: '轻叙事与秘密团 · 2d6 与羁绊', desc: 'PbtA 口径：2d6+轻属性三档阶梯、消耗羁绊/筹码升档，专注社交套话、推理揭秘与多幕对质。' }
  ];

  function 列表() {
    return 深(框架目录);
  }

  function 主题列表() {
    return [
      { id: 'lovecraft_dossier', name: '旧港档案（克苏鲁 / 民国调查）', desc: '深海岩墨配旧铜金与纸卷衬线正文，支持低理智微氛围与羊皮纸切换' },
      { id: 'arcane_parchment', name: '秘法羊皮（奇幻地下城 / 冒险）', desc: '烛火墨蓝配金箔边饰与秘法翠玉高光，适合史诗奇幻团' },
      { id: 'noir_transit', name: '暗夜雨轨（暗巷帮派 / 都市怪谈）', desc: '雨夜铅灰配钠灯琥珀与冷钢青，硬派节奏感' },
      { id: 'mystery_salon', name: '雾窗沙龙（古典推理 / 轻规则叙事）', desc: '松墨暗底配檀木暖金与柔和卡片层次，专注对话与推理' }
    ];
  }

  function 取框架(id, opts) {
    var o = opts || {};
    var 含示例 = o.含示例 !== false;
    var k = 文(id) || 'coc7e';
    if (k === 'dnd5e') return 建DND5e(含示例);
    if (k === 'bitd_horror') return 建BitD(含示例);
    if (k === 'pbta_mystery') return 建PbtA(含示例);
    return 建CoC7e(含示例);
  }

  function 清空示例故事(pack) {
    var base = 取框架((pack && pack.框架) || 'coc7e', { 含示例: false });
    if (pack && 是对象(pack.规则)) base.规则 = 深(pack.规则);
    if (pack && 是数组(pack.属性) && pack.属性.length) base.属性 = 深(pack.属性);
    if (pack && 是数组(pack.派生)) base.派生 = 深(pack.派生);
    if (pack && 是数组(pack.资源) && pack.资源.length) base.资源 = 深(pack.资源);
    if (pack && 是数组(pack.技能) && pack.技能.length) base.技能 = 深(pack.技能);
    if (pack && 是数组(pack.特技) && pack.特技.length) base.特技 = 深(pack.特技);
    if (pack && 是数组(pack.标签)) base.标签 = 深(pack.标签);
    if (pack && 文(pack.主题)) base.主题 = 文(pack.主题);
    if (pack && 是对象(pack.自由度)) base.自由度 = 深(pack.自由度);
    base.场景 = [{
      id: 's_start',
      name: '起始场景',
      atmo: '请在这里填写开场地点氛围与供玩家探索的热点。',
      npc_tell: '',
      exits: [],
      hotzones: []
    }];
    base.线索 = [];
    base.威胁 = [];
    base.时钟 = [];
    base.牌堆 = [];
    base.人物 = [];
    base.商店 = [];
    base.开场路线 = {};
    var keepEndIds = Object.create(null);
    (base.资源 || []).forEach(function (rs) {
      (rs && rs.on_limit || []).concat(rs && rs.on_shock || []).forEach(function (ef) {
        if (ef && ef.op === 'trigger_ending' && 文(ef.target)) keepEndIds[文(ef.target)] = true;
      });
    });
    base.结局 = (base.结局 || []).filter(function (ed) { return ed && keepEndIds[ed.id]; });
    base.开场白 = '';
    return base;
  }

  function 并入按id(arr, incoming) {
    var list = 是数组(arr) ? arr.slice() : [];
    var idxById = Object.create(null);
    list.forEach(function (x, i) { if (x && x.id) idxById[x.id] = i; });
    var added = 0, updated = 0;
    (是数组(incoming) ? incoming : []).forEach(function (item) {
      if (!item || !文(item.id)) return;
      if (idxById[item.id] != null) {
        list[idxById[item.id]] = 深(item);
        updated++;
      } else {
        idxById[item.id] = list.length;
        list.push(深(item));
        added++;
      }
    });
    return { list: list, added: added, updated: updated };
  }

  function 应用增量补丁(pack, patch) {
    var next = 深(pack || 取框架('coc7e', { 含示例: false }));
    var p = 是对象(patch) ? patch : {};
    var added = { attrs: 0, derived: 0, resources: 0, skills: 0, items: 0, tags: 0, abilities: 0, clues: 0, threats: 0, clocks: 0, decks: 0, scenes: 0, npcs: 0, endings: 0, shops: 0, presets: 0 };
    var updated = { attrs: 0, derived: 0, resources: 0, skills: 0, items: 0, tags: 0, abilities: 0, clues: 0, threats: 0, clocks: 0, decks: 0, scenes: 0, npcs: 0, endings: 0, shops: 0, presets: 0 };

    function 并表(key, patchKey, statKey) {
      var inc = p[patchKey];
      if (!是数组(inc) || !inc.length) return;
      var res = 并入按id(next[key], inc);
      next[key] = res.list;
      added[statKey] = res.added;
      updated[statKey] = res.updated;
    }

    并表('属性', 'addAttrs', 'attrs');
    并表('派生', 'addDerived', 'derived');
    并表('资源', 'addResources', 'resources');
    并表('技能', 'addSkills', 'skills');
    并表('道具', 'addItems', 'items');
    并表('特技', 'addAbilities', 'abilities');
    并表('标签', 'addTags', 'tags');
    并表('线索', 'addClues', 'clues');
    并表('威胁', 'addThreats', 'threats');
    并表('时钟', 'addClocks', 'clocks');
    并表('牌堆', 'addDecks', 'decks');
    并表('场景', 'addScenes', 'scenes');
    并表('人物', 'addNpcs', 'npcs');
    并表('结局', 'addEndings', 'endings');
    并表('商店', 'addShops', 'shops');
    if (是对象(p.patchRules)) {
      var prevRules = next.规则 || {};
      var nextIv = 是对象(p.patchRules.intervention)
        ? Object.assign({}, prevRules.intervention || {}, p.patchRules.intervention)
        : (prevRules.intervention || {});
      var nextCur = 是对象(p.patchRules.currency)
        ? Object.assign({}, prevRules.currency || {}, p.patchRules.currency)
        : prevRules.currency;
      next.规则 = Object.assign({}, prevRules, p.patchRules, { intervention: nextIv });
      if (nextCur) next.规则.currency = nextCur;
    }
    if (是对象(p.currency)) {
      next.规则 = next.规则 || {};
      next.规则.currency = p.currency.name ? 深(p.currency) : null;
    }
    if (是对象(p.patchSceneMedia)) {
      (next.场景 || []).forEach(function (sc) {
        var sm = sc && p.patchSceneMedia[sc.id];
        if (!sm) return;
        if (sm.bg != null) sc.bg = 文(sm.bg);
        if (sm.bgm != null) sc.bgm = 文(sm.bgm);
        if (sm.ambient != null) sc.ambient = 文(sm.ambient);
      });
    }
    if (是数组(p.addPresets) && p.addPresets.length) {
      next.建角 = next.建角 || { mode: 'preset', presets: [] };
      var resPr = 并入按id(next.建角.presets, p.addPresets);
      next.建角.presets = resPr.list;
      added.presets = resPr.added;
      updated.presets = resPr.updated;
    }
    if (是对象(p.openingRoutes)) {
      next.开场路线 = Object.assign({}, next.开场路线 || {}, p.openingRoutes);
    }
    if (是对象(p.freedom)) {
      next.自由度 = Object.assign({}, next.自由度 || {}, p.freedom);
    }
    if (文(p.opening)) next.开场白 = 文(p.opening);
    if (文(p.name)) next.名称 = 文(p.name);
    if (文(p.desc)) next.简介 = 文(p.desc);
    if (文(p.theme)) next.主题 = 文(p.theme);
    return { pack: next, added: added, updated: updated };
  }

  var API = {
    列表: 列表,
    主题列表: 主题列表,
    取框架: 取框架,
    清空示例故事: 清空示例故事,
    应用增量补丁: 应用增量补丁
  };

  try { if (根) 根.跑团规则库 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
