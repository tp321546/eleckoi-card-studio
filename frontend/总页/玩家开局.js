(function (根) {
  'use strict';
  const 键 = '玩家角色说明';
  const 确认键 = '玩家角色说明已确认';
  const 确认值 = '1';
  const 身份 = ctx => ctx?.conversationId ? JSON.stringify([ctx.characterId || '', ctx.conversationId]) : '';
  const 取 = id => document.getElementById('player-profile' + id);
  const 本机键 = 号 => '玩家角色说明已确认:' + 号;
  const 本机已确认 = 号 => {
    try { return 根.localStorage?.getItem(本机键(号)) === 确认值; } catch (e) { return false; }
  };
  const 记本机确认 = 号 => {
    try { 根.localStorage?.setItem(本机键(号), 确认值); } catch (e) {}
  };
  const 逃 = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  async function 读消息(api) {
    const 页 = await (api.messages.getPage ? api.messages.getPage() : api.messages.list());
    return Array.isArray(页) ? { items: 页, hasMore: false } : 页;
  }
  function 尚未开局(消息) {
    return Array.isArray(消息?.items) && 消息.hasMore === false &&
      消息.items.every(条 => 条?.role === 'assistant' && (条?.id === 'opening' || 条?.selectedOpeningId));
  }

  function 事件在表单内(事件) {
    const 表单 = 取('-form');
    return !!表单 && !表单.hidden && 表单.contains(事件.target);
  }

  function 修仙建角配置() {
    const 主题 = document.documentElement?.getAttribute('data-electheme') || '';
    const 卡 = 根.CARDINFO || {};
    const 模组 = 卡.战斗模组 || {};
    const 是修仙 = 主题 === 'xiuxian' || 模组.模式 === 'cultivation' || 模组.模式 === '修仙';
    if (!是修仙) return null;
    if (卡.制作区?.参数?.修仙开局建角 === false) return null;
    const 原始 = 模组.修仙开局;
    if (原始 && 原始.启用 === false) return null;
    const 自建 = 根.主角自建;
    const 配 = (自建 && typeof 自建.规范修仙开局 === 'function')
      ? 自建.规范修仙开局(原始)
      : {
          启用: true,
          标题: '问道建角 · 踏入仙途',
          副标题: '择性别、定灵根资质、分先天根骨与命格，一纸入尘开启修仙长路。',
          允许性别: true, 允许灵根: true, 允许加点: true, 允许出身: true,
          允许天赋: true, 允许功法: true, 允许难度: true, 允许自述: true, 天赋上限: 3,
          资质档: [
            { 名: '天灵根', 简: '单系极纯 · 修行迅捷', 选数: 1, 点数: 6, 补: { 灵根: 4 } },
            { 名: '真灵根', 简: '双系相生 · 均衡稳健', 选数: 2, 点数: 10, 补: { 灵根: 2, 神识: 2 } },
            { 名: '三灵根', 简: '三行兼修 · 术武宽广', 选数: 3, 点数: 14, 补: { 体质: 2, 道心: 2 } },
            { 名: '五行灵根', 简: '五气俱全 · 大器晚成', 选数: 5, 点数: 18, 补: { 悟性: 3, 气运: 2 } }
          ],
          出身们: [
            { 名: '青岚孤身散修', 简: '流落坊市自谋生路，懂市井冷暖与保命分寸', 补: { 身法: 2, 道心: 2 } },
            { 名: '没落修真世家', 简: '家道中落却留有残卷旧玉，识文断字眼界广', 补: { 神识: 3, 灵根: 1 } },
            { 名: '山村采药药童', 简: '自幼识百草、耐寒暑，精于调息与药理', 补: { 体质: 3, 悟性: 1 } },
            { 名: '古墟拾荒旅人', 简: '胆大心细常探废墟暗巷，偏得一线福缘', 补: { 气运: 2, 身法: 2 } }
          ],
          天赋池: [
            { 名: '剑心通明', 简: '遇兵刃锋锐易生感悟，剑道出招更利' },
            { 名: '草木亲和', 简: '对药草灵植气机敏锐，炼丹采药事半功倍' },
            { 名: '道心坚毅', 简: '临心魔与威压不易动摇，守心稳境' },
            { 名: '福缘深厚', 简: '行走九州多逢暗缘奇遇，吉凶常化险为夷' },
            { 名: '器道灵觉', 简: '辨矿石材质与火候极准，善察器物微瑕' },
            { 名: '灵脉感应', 简: '对天地灵潮与古阵残纹格外敏感' },
            { 名: '红尘不染', 简: '既谙世故人情，又能在烟火里保持清明' },
            { 名: '丹火温润', 简: '控火行气平顺，不易炸炉走火' },
            { 名: '符骨通灵', 简: '落笔绘符灵韵流畅，神识耗损更轻' },
            { 名: '逢凶化吉', 简: '绝境脱身与渡劫求生总有一线转机' }
          ],
          气质标签: ['清冷孤直', '温润随和', '散漫不羁', '沉稳克制', '狡黠灵动', '重诺守心']
        };
    const 功法们 = Array.isArray(模组.功法书)
      ? 模组.功法书.filter(g => g && g.名 && ['凡品', '下品'].includes(g.品阶 || '凡品')).slice(0, 12)
      : [];
    const 原名 = String(卡.character?.name || 卡.name || 卡.名称 || document.title || '').trim();
    const 作品名 = /^(对话与战斗|战斗|ElecKoi)$/i.test(原名) ? '' : 原名;
    return { 配, 功法们, 作品名 };
  }

  function 装修仙建角界面(表单, 态, 修仙) {
    const { 配, 功法们, 作品名 } = 修仙;
    const 五行们 = [
      { 键: '金', 意: '锐利剑锋' },
      { 键: '木', 意: '生机草木' },
      { 键: '水', 意: '清灵身法' },
      { 键: '火', 意: '炽烈丹火' },
      { 键: '土', 意: '厚重护身' }
    ];
    const 七属 = ['灵根', '神识', '体质', '身法', '道心', '悟性', '气运'];
    const 难度们 = [
      { 值: '简单', 简: '敌势缓和 · 偏重游历' },
      { 值: '普通', 简: '标准九州 · 推荐体验' },
      { 值: '困难', 简: '劫难锋锐 · 考验筹谋' },
      { 值: '地狱', 简: '步步惊心 · 极境问道' }
    ];

    const 原输入 = 取(''), 原名 = 取('-name'), 原性 = 取('-trait'), 原钮 = 取('-submit'), 原提 = 取('-tip');
    [原输入, 原名, 原性].forEach(el => {
      const p = el?.closest?.('label');
      if (p) p.hidden = true;
    });
    if (原钮) 原钮.textContent = '确认命格 · 踏入仙途';

    let 宿 = 表单.querySelector('#xiuxian-creation-ui');
    if (宿) 宿.remove();
    宿 = document.createElement('div');
    宿.id = 'xiuxian-creation-ui';
    宿.className = 'xc-wrap';
    表单.classList.add('xc-mode');
    表单.insertBefore(宿, 原钮);

    const 默认名 = String(态?.主角_名 || 态?.姓名 || 根.CARDINFO?.战斗模组?.队伍?.[0]?.名 || '无名散修').trim();
    const 选态 = {
      名: 默认名 === '无名散修' ? '' : 默认名,
      性别: 态?.主角_性别 === '女' ? '女' : '男',
      资质序: 1, // 默认真灵根（双系）
      五行: ['木', '水'],
      加点: Object.fromEntries(七属.map(k => [k, 0])),
      出身序: 0,
      天赋: ['灵脉感应'],
      气质: ['沉稳克制'],
      功法: 功法们[0]?.名 || '',
      难度: '普通',
      自述: ''
    };

    const 当前资质 = () => 配.资质档[选态.资质序] || 配.资质档[0];
    const 当前出身 = () => 配.出身们[选态.出身序] || 配.出身们[0];
    const 已用点 = () => 七属.reduce((s, k) => s + (选态.加点[k] || 0), 0);
    const 剩余点 = () => Math.max(0, (当前资质().点数 || 10) - 已用点());

    function 规整五行(补齐) {
      const 要 = 当前资质().选数 || 2;
      if (要 >= 5) { 选态.五行 = ['金', '木', '水', '火', '土']; return; }
      选态.五行 = 选态.五行.filter(x => 五行们.some(e => e.键 === x)).slice(0, 要);
      if (补齐) {
        for (const e of 五行们) {
          if (选态.五行.length >= 要) break;
          if (!选态.五行.includes(e.键)) 选态.五行.push(e.键);
        }
      }
    }

    function 规整点数() {
      const 顶 = 当前资质().点数 || 10;
      let 超 = 已用点() - 顶;
      if (超 <= 0) return;
      for (let i = 七属.length - 1; i >= 0 && 超 > 0; i--) {
        const k = 七属[i], 减 = Math.min(选态.加点[k] || 0, 超);
        选态.加点[k] -= 减; 超 -= 减;
      }
    }

    function 随机摇签() {
      const 姓池 = ['沈', '林', '顾', '谢', '苏', '江', '温', '陆', '宁', '程', '宋', '白', '裴', '晏'];
      const 男名 = ['清弦', '知行', '青崖', '长宁', '砚尘', '问舟', '明昭', '辞玉', '疏朗', '云起'];
      const 女名 = ['清漪', '知微', '青蘅', '晚棠', '素尘', '问溪', '明月', '辞雪', '疏影', '云舒'];
      const 性别 = Math.random() < 0.5 ? '男' : '女';
      选态.性别 = 性别;
      选态.名 = 姓池[Math.floor(Math.random() * 姓池.length)] + (性别 === '男' ? 男名 : 女名)[Math.floor(Math.random() * 10)];
      选态.资质序 = Math.floor(Math.random() * 配.资质档.length);
      const 要 = 当前资质().选数 || 2;
      const 洗 = 五行们.map(x => x.键).sort(() => Math.random() - 0.5);
      选态.五行 = 要 >= 5 ? ['金', '木', '水', '火', '土'] : 洗.slice(0, 要);
      选态.加点 = Object.fromEntries(七属.map(k => [k, 0]));
      let 池 = 当前资质().点数 || 10;
      while (池 > 0) {
        const k = 七属[Math.floor(Math.random() * 七属.length)];
        if (选态.加点[k] < 8) { 选态.加点[k]++; 池--; }
      }
      选态.出身序 = Math.floor(Math.random() * 配.出身们.length);
      const 赋洗 = 配.天赋池.map(x => x.名).sort(() => Math.random() - 0.5);
      选态.天赋 = 赋洗.slice(0, Math.min(配.天赋上限 || 3, 2 + Math.floor(Math.random() * 2)));
      选态.气质 = [配.气质标签[Math.floor(Math.random() * 配.气质标签.length)]];
      if (功法们.length) 选态.功法 = 功法们[Math.floor(Math.random() * 功法们.length)].名;
      画();
    }

    function 合成说明() {
      const 名 = 选态.名.trim() || '无名散修';
      const 档 = 当前资质(), 身 = 当前出身();
      const 根文 = `${档.名}（${选态.五行.join('·')}）`;
      const 点文 = 七属.map(k => {
        const 实 = (选态.加点[k] || 0) + Number(档.补?.[k] || 0) + Number(身.补?.[k] || 0);
        return 实 > 0 ? `${k}+${实}` : '';
      }).filter(Boolean).join('、');
      const 段 = [
        `道号/姓名：${名}（${选态.性别}）`,
        `灵根资质：${根文}`,
        配.允许出身 ? `出身背景：${身.名}（${身.简}）` : '',
        选态.天赋.length ? `先天命格：${选态.天赋.join('、')}` : '',
        选态.气质.length ? `性情气质：${选态.气质.join('、')}` : '',
        选态.功法 ? `入门功法：${选态.功法}` : '',
        点文 ? `先天偏向：${点文}` : '',
        选态.自述.trim() ? `容貌与补充：${选态.自述.trim()}` : ''
      ].filter(Boolean).join('\n');
      return 段.slice(0, 790);
    }

    function 画() {
      规整五行(false);
      规整点数();
      const 档 = 当前资质(), 身 = 当前出身(), 余 = 剩余点(), 总 = 档.点数 || 10;
      const 差行 = Math.max(0, (档.选数 || 2) - 选态.五行.length);
      if (原钮) 原钮.disabled = 差行 > 0;
      if (原提) 原提.textContent = 差行 > 0 ? ('请再点选 ' + 差行 + ' 项五行灵根以确认命格') : '';
      const html = [];
      html.push(
        '<div class="xc-hero">' +
          '<div class="xc-hero-top">' +
            '<div><div class="xc-kicker">修仙开局建角</div><h2>' + 逃(作品名 ? `${作品名} · ${配.标题}` : 配.标题) + '</h2></div>' +
            '<div class="xc-hero-ops">' +
              '<button type="button" class="xc-mini-btn" data-xc-act="roll">随机摇签</button>' +
              '<button type="button" class="xc-mini-btn" data-xc-act="reset">重置</button>' +
            '</div>' +
          '</div>' +
          '<p class="xc-sub">' + 逃(配.副标题) + '</p>' +
        '</div>'
      );

      // 1. 道号与男女选择
      html.push('<div class="xc-card"><div class="xc-sec-h"><span>一、身世与道号</span><small>开局后 AI 与角色称呼将随此生效</small></div>');
      html.push('<div class="xc-grid-2">');
      html.push('<label class="xc-field"><span>道号 / 姓名（留空默认「无名散修」）</span><input type="text" maxlength="24" placeholder="如：沈清弦 / 林晚棠" data-xc-name value="' + 逃(选态.名) + '"></label>');
      if (配.允许性别) {
        html.push('<div class="xc-field"><span>性别选择</span><div class="xc-gender-row">' +
          ['男', '女'].map(g => '<button type="button" class="xc-choice' + (选态.性别 === g ? ' on' : '') + '" data-xc-gender="' + g + '">' + (g === '男' ? '♂ 男修' : '♀ 女修') + '</button>').join('') +
          '</div></div>');
      }
      html.push('</div>');
      if (配.气质标签?.length) {
        html.push('<div class="xc-subline">性情气质（可多选，最多 2 项）：</div><div class="xc-chips">' +
          配.气质标签.map(t => '<button type="button" class="xc-chip' + (选态.气质.includes(t) ? ' on' : '') + '" data-xc-mood="' + 逃(t) + '">' + 逃(t) + '</button>').join('') +
          '</div>');
      }
      html.push('</div>');

      // 2. 灵根资质 + 五行选择
      if (配.允许灵根) {
        html.push('<div class="xc-card"><div class="xc-sec-h"><span>二、修仙资质与五行灵根</span><small>资质越纯修行越快，灵根越杂先天自由点数越厚</small></div>');
        html.push('<div class="xc-tier-grid">' +
          配.资质档.map((t, i) => '<button type="button" class="xc-tier' + (选态.资质序 === i ? ' on' : '') + '" data-xc-tier="' + i + '"><b>' + 逃(t.名) + '</b><span>' + 逃(t.简) + '</span><em>可选 ' + t.选数 + ' 行 · 根骨 +' + t.点数 + ' 点</em></button>').join('') +
          '</div>');
        html.push('<div class="xc-subline">点选五行灵根（当前需选 ' + 档.选数 + ' 项，已选：<b>' + 逃(选态.五行.join(' · ')) + '</b>）：</div>');
        html.push('<div class="xc-elem-row">' +
          五行们.map(e => {
            const 选 = 选态.五行.includes(e.键);
            const 锁 = 档.选数 >= 5;
            return '<button type="button" class="xc-elem xc-el-' + e.键 + (选 ? ' on' : '') + '" data-xc-elem="' + e.键 + '"' + (锁 ? ' disabled' : '') + '><b>' + e.键 + '</b><small>' + e.意 + '</small></button>';
          }).join('') +
          '</div></div>');
      }

      // 3. 先天根骨自由加点
      if (配.允许加点) {
        html.push('<div class="xc-card"><div class="xc-sec-h"><span>三、先天根骨加点</span><small class="xc-pts-badge">剩余可配：<b>' + 余 + '</b> / ' + 总 + ' 点</small></div>');
        html.push('<div class="xc-attr-grid">' +
          七属.map(k => {
            const 补 = Number(档.补?.[k] || 0) + Number(身.补?.[k] || 0);
            const 加 = 选态.加点[k] || 0;
            const 实 = 补 + 加;
            const 宽 = Math.min(100, Math.round((实 / 14) * 100));
            return '<div class="xc-attr-row">' +
              '<span class="xc-attr-name">' + k + '</span>' +
              '<div class="xc-attr-bar"><i style="width:' + 宽 + '%"></i></div>' +
              '<span class="xc-attr-val">+' + 实 + (补 ? '<small>(含资质/出身+' + 补 + ')</small>' : '') + '</span>' +
              '<button type="button" class="xc-step" data-xc-attr="' + k + '" data-xc-d="-1"' + (加 <= 0 ? ' disabled' : '') + '>−</button>' +
              '<button type="button" class="xc-step" data-xc-attr="' + k + '" data-xc-d="1"' + (余 <= 0 || 加 >= 12 ? ' disabled' : '') + '>+</button>' +
              '</div>';
          }).join('') +
          '</div></div>');
      }

      // 4. 出身与先天命格（天赋）
      if (配.允许出身 || 配.允许天赋) {
        html.push('<div class="xc-card"><div class="xc-sec-h"><span>四、出身背景与先天命格</span><small>先天命格最多任选 ' + (配.天赋上限 || 3) + ' 项（已选 ' + 选态.天赋.length + '）</small></div>');
        if (配.允许出身) {
          html.push('<div class="xc-origin-grid">' +
            配.出身们.map((o, i) => '<button type="button" class="xc-origin' + (选态.出身序 === i ? ' on' : '') + '" data-xc-origin="' + i + '"><b>' + 逃(o.名) + '</b><small>' + 逃(o.简) + '</small></button>').join('') +
            '</div>');
        }
        if (配.允许天赋) {
          html.push('<div class="xc-subline">先天命格 / 天赋词条：</div><div class="xc-chips">' +
            配.天赋池.map(t => {
              const 选 = 选态.天赋.includes(t.名);
              const 满 = !选 && 选态.天赋.length >= (配.天赋上限 || 3);
              return '<button type="button" class="xc-chip' + (选 ? ' on' : '') + '" data-xc-talent="' + 逃(t.名) + '" title="' + 逃(t.简 || t.名) + '"' + (满 ? ' disabled' : '') + '>' + 逃(t.名) + '</button>';
            }).join('') +
            '</div>');
        }
        html.push('</div>');
      }

      // 5. 入门功法、历练难度与自由补充
      html.push('<div class="xc-card"><div class="xc-sec-h"><span>五、入门功法、历练难度与自述</span><small>均可在踏入九州后自由修行改换</small></div>');
      html.push('<div class="xc-grid-2">');
      if (配.允许功法 && 功法们.length) {
        html.push('<label class="xc-field"><span>初始入门功法</span><select data-xc-gongfa>' +
          功法们.map(g => '<option value="' + 逃(g.名) + '"' + (选态.功法 === g.名 ? ' selected' : '') + '>' + 逃(g.名) + '（' + 逃(g.属性 || '通用') + '·' + 逃(g.品阶 || '凡品') + '）</option>').join('') +
          '</select></label>');
      }
      if (配.允许难度) {
        html.push('<label class="xc-field"><span>历练难度</span><select data-xc-diff>' +
          难度们.map(d => '<option value="' + d.值 + '"' + (选态.难度 === d.值 ? ' selected' : '') + '>' + d.值 + ' · ' + d.简 + '</option>').join('') +
          '</select></label>');
      }
      html.push('</div>');
      if (配.允许自述) {
        html.push('<label class="xc-field" style="margin-top:8px"><span>容貌特征 / 补充自述（可选，AI 将在剧情中自然承接）</span>' +
          '<textarea rows="2" maxlength="360" placeholder="例如：身着洗旧素青道袍，右腕系一截红绳，惯于以剑问心……" data-xc-bio>' + 逃(选态.自述) + '</textarea></label>');
      }
      html.push('</div>');

      宿.innerHTML = html.join('');
    }

    宿.addEventListener('click', ev => {
      const btn = ev.target?.closest?.('button');
      if (!btn) return;
      if (btn.dataset.xcAct === 'roll') { 随机摇签(); return; }
      if (btn.dataset.xcAct === 'reset') {
        选态.名 = ''; 选态.性别 = '男'; 选态.资质序 = 1; 选态.五行 = ['木', '水'];
        选态.加点 = Object.fromEntries(七属.map(k => [k, 0]));
        选态.出身序 = 0; 选态.天赋 = ['灵脉感应']; 选态.气质 = ['沉稳克制'];
        选态.难度 = '普通'; 选态.自述 = '';
        画(); return;
      }
      if (btn.dataset.xcGender) { 选态.性别 = btn.dataset.xcGender; 画(); return; }
      if (btn.dataset.xcTier != null) { 选态.资质序 = Number(btn.dataset.xcTier) || 0; 规整五行(true); 画(); return; }
      if (btn.dataset.xcElem) {
        const el = btn.dataset.xcElem, 要 = 当前资质().选数 || 2;
        if (要 >= 5) return;
        if (要 === 1) { 选态.五行 = [el]; 画(); return; }
        if (选态.五行.includes(el)) {
          选态.五行 = 选态.五行.filter(x => x !== el);
        } else {
          if (选态.五行.length >= 要) 选态.五行 = 选态.五行.slice(1).concat(el);
          else 选态.五行 = 选态.五行.concat(el);
        }
        画(); return;
      }
      if (btn.dataset.xcAttr) {
        const k = btn.dataset.xcAttr, d = Number(btn.dataset.xcD) || 0;
        const 现 = 选态.加点[k] || 0;
        if (d > 0 && 剩余点() > 0 && 现 < 12) 选态.加点[k] = 现 + 1;
        else if (d < 0 && 现 > 0) 选态.加点[k] = 现 - 1;
        画(); return;
      }
      if (btn.dataset.xcOrigin != null) { 选态.出身序 = Number(btn.dataset.xcOrigin) || 0; 画(); return; }
      if (btn.dataset.xcTalent) {
        const t = btn.dataset.xcTalent, 顶 = 配.天赋上限 || 3;
        if (选态.天赋.includes(t)) 选态.天赋 = 选态.天赋.filter(x => x !== t);
        else if (选态.天赋.length < 顶) 选态.天赋 = 选态.天赋.concat(t);
        画(); return;
      }
      if (btn.dataset.xcMood) {
        const m = btn.dataset.xcMood;
        if (选态.气质.includes(m)) 选态.气质 = 选态.气质.filter(x => x !== m);
        else if (选态.气质.length < 2) 选态.气质 = 选态.气质.concat(m);
        画(); return;
      }
    });

    宿.addEventListener('input', ev => {
      const t = ev.target;
      if (t?.hasAttribute?.('data-xc-name')) 选态.名 = t.value;
      else if (t?.hasAttribute?.('data-xc-bio')) 选态.自述 = t.value;
    });
    宿.addEventListener('change', ev => {
      const t = ev.target;
      if (t?.hasAttribute?.('data-xc-gongfa')) 选态.功法 = t.value;
      else if (t?.hasAttribute?.('data-xc-diff')) 选态.难度 = t.value;
    });

    画();

    return {
      构建变更(当前态) {
        const 档 = 当前资质(), 身 = 当前出身();
        const 实名 = 选态.名.trim() || '无名散修';
        const 总点 = {};
        七属.forEach(k => {
          const v = (选态.加点[k] || 0) + Number(档.补?.[k] || 0) + Number(身.补?.[k] || 0);
          if (v) 总点[k] = v;
        });
        const 变更 = { [键]: 合成说明() };
        const 写若在 = (名, 值) => {
          if (当前态 && Object.prototype.hasOwnProperty.call(当前态, 名)) 变更[名] = 值;
        };
        写若在(确认键, 确认值);
        写若在('姓名', 实名);
        写若在('性格', 选态.气质.join('、'));
        写若在('主角_名', 实名);
        写若在('主角_性别', 选态.性别);
        写若在('主角_灵根', `${档.名}·${选态.五行.join('')}`);
        写若在('主角_属性点', JSON.stringify(总点));
        写若在('主角_天赋', 选态.天赋.join('、'));
        写若在('主角_出身', 身.名);
        if (选态.功法) 写若在('主角_功法', 选态.功法);
        写若在('主角_难度', 选态.难度);
        return 变更;
      }
    };
  }

  async function 等待(api, 图, 门禁, 内容壳) {
    if (typeof window !== 'undefined' && window.__TRPG_ACTIVE) return;
    const 表单 = 取('-form');
    if (!表单 || !api?.context?.current || !api.variables?.getState || (!api.messages?.getPage && !api.messages?.list)) return;
    const ctx = await api.context.current(), 号 = 身份(ctx);
    if (!号) return;
    const [态, 消息] = await Promise.all([api.variables.getState(), 读消息(api)]);
    if (身份(await api.context.current()) !== 号) return;
    if (typeof 态?.[键] !== 'string' || 态[键].trim() || 态?.[确认键] === 确认值 ||
        本机已确认(号) || !尚未开局(消息)) return;

    const 输入 = 取(''), 姓名 = 取('-name'), 性格 = 取('-trait'), 按钮 = 取('-submit'), 提示 = 取('-tip');
    if (!输入 || !按钮 || !提示) throw Error('开局角色表单缺少必要控件');
    输入.value = '';
    /* 多开场选择器：当本卡存在 >= 2 条开场白且宿主提供 api.openings.list/select 时自动展示，单开场自动隐藏 */
    const 开场盒 = document.getElementById('player-profile-openings');
    const 开场列 = document.getElementById('player-profile-openings-list');
    let 选定开场ID = '';
    if (开场盒) 开场盒.hidden = true;
    if (开场盒 && 开场列 && typeof api.openings?.list === 'function') {
      try {
        const [列表, 当前开] = await Promise.all([
          api.openings.list().catch(() => null),
          api.openings.current?.().catch(() => null),
        ]);
        const 项们 = Array.isArray(列表?.items) ? 列表.items.filter(x => x && x.id) : [];
        if (项们.length >= 2) {
          选定开场ID = (当前开 && 项们.some(x => x.id === 当前开.id)) ? 当前开.id : 项们[0].id;
          const 刷开场 = () => {
            开场列.textContent = '';
            项们.forEach((项, idx) => {
              const btn = document.createElement('button');
              btn.type = 'button';
              const on = 项.id === 选定开场ID;
              btn.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;text-align:left;padding:9px 12px;border-radius:8px;cursor:pointer;font:inherit;color:inherit;' +
                (on ? 'border:1.5px solid var(--elc-accent,#c58a3a);background:rgba(197,138,58,.14);' : 'border:1px solid var(--line,rgba(127,127,127,.35));background:transparent;');
              const t = document.createElement('strong');
              t.textContent = (on ? '● ' : '○ ') + (String(项.title || '').trim() || ('开场路线 ' + (idx + 1)));
              btn.appendChild(t);
              const pre = String(项.content || '').replace(/^【界面】\{[^\r\n]*\}\s*$/gm, '').replace(/@@O[\s\S]*?@@/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              if (pre) {
                const p = document.createElement('span');
                p.style.cssText = 'font-size:12px;opacity:.78;line-height:1.45;';
                p.textContent = pre.length > 68 ? pre.slice(0, 68) + '…' : pre;
                btn.appendChild(p);
              }
              btn.addEventListener('click', () => { 选定开场ID = 项.id; 刷开场(); });
              开场列.appendChild(btn);
            });
          };
          开场盒.hidden = false;
          刷开场();
        }
      } catch {}
    }
    const 修仙 = 修仙建角配置();
    const 修仙控制器 = 修仙 ? 装修仙建角界面(表单, 态, 修仙) : null;
    if (!修仙控制器) {
      if (姓名 && typeof 态.姓名 === 'string') {
        姓名.value = 态.姓名;
        姓名.required = true;
        const 标题 = 姓名.labels?.[0]?.firstChild;
        if (标题?.nodeType === 3) 标题.textContent = 标题.textContent.replace('姓名（可选）', '姓名（必填）');
      }
      if (性格 && typeof 态.性格 === 'string' && 态.性格) 性格.value = 态.性格;
    }
    const 壳样式 = 内容壳 && !内容壳.contains(表单) ? 内容壳.style : null;
    const 原显示 = 壳样式?.getPropertyValue('display') || '';
    const 原显示优先级 = 壳样式?.getPropertyPriority('display') || '';
    门禁(true, 表单);
    壳样式?.setProperty('display', 'none', 'important');
    表单.hidden = false;
    await new Promise(resolve => {
      const 提交 = async event => {
        event.preventDefault();
        if (按钮.disabled) return;
        if (!修仙控制器) {
          const 文本 = 输入.value.trim();
          if (文本.length > 800) { 提示.textContent = '玩家角色说明最多 800 字'; return; }
          if (姓名 && (姓名.required || typeof 态.姓名 === 'string') && !姓名.value.trim()) {
            提示.textContent = '请填写玩家姓名'; 姓名.focus(); return;
          }
        }
        按钮.disabled = true;
        提示.textContent = 修仙控制器 ? '正在凝聚命格并踏入仙途…' : '正在保存角色说明…';
        try {
          let 切前偏好 = null;
          if (选定开场ID && typeof api.openings?.select === 'function') {
            const 现开 = await api.openings.current?.().catch(() => null);
            if (身份(await api.context.current()) !== 号) throw Error('会话已切换');
            if (!现开 || 现开.id !== 选定开场ID) {
              const 切前态 = await api.variables.getState().catch(() => null);
              const 缓存偏好 = 根.卡回复偏好?.读会话缓存?.(ctx?.conversationId) || null;
              切前偏好 = Object.assign({}, 缓存偏好 || {});
              for (const 偏键 of ['玩家代言档位', '工作室_玩家本局回复最少字数', '工作室_玩家本局回复最多字数', '晴窗_本局回复最少字数', '晴窗_本局回复最多字数']) {
                if (切前偏好[偏键] === undefined && 切前态 && Object.hasOwn(切前态, 偏键)) {
                  const 值 = 切前态[偏键];
                  if ((typeof 值 === 'string' && 值 && 值 !== '禁止代言') || (typeof 值 === 'number' && 值 > 0)) 切前偏好[偏键] = 值;
                }
              }
              const 切 = await api.openings.select(选定开场ID);
              if (身份(await api.context.current()) !== 号) throw Error('会话已切换');
              if (切?.selectedId && 切.selectedId !== 选定开场ID) throw Error('宿主未确认切换到所选开场路线');
            }
          }
          const [当前态, 最新消息] = await Promise.all([api.variables.getState(), 读消息(api)]);
          if (身份(await api.context.current()) !== 号) throw Error('会话已切换');
          if (!尚未开局(最新消息)) throw Error('此会话已开始，请继续当前存档');
          const 支持确认键 = typeof 当前态?.[确认键] === 'string';
          let 变更;
          if (修仙控制器) {
            变更 = 修仙控制器.构建变更(当前态);
          } else {
            变更 = { [键]: 输入.value.trim() };
            if (支持确认键) 变更[确认键] = 确认值;
            if (姓名 && typeof 当前态.姓名 === 'string') 变更.姓名 = 姓名.value.trim();
            if (性格 && typeof 当前态.性格 === 'string') 变更.性格 = 性格.value;
          }
          if (切前偏好 && 当前态 && typeof 当前态 === 'object') {
            for (const [偏键, 偏值] of Object.entries(切前偏好)) {
              if (变更[偏键] === undefined && Object.hasOwn(当前态, 偏键) && typeof 当前态[偏键] === typeof 偏值) 变更[偏键] = 偏值;
            }
          }
          await api.variables.merge(变更);
          const 保存结果 = await api.variables.getState();
          if (身份(await api.context.current()) !== 号 ||
              Object.entries(变更).some(([字段, 值]) => 保存结果?.[字段] !== 值))
            throw Error('未能确认当前会话已保存角色说明');
          if (!支持确认键) 记本机确认(号);
          const 选中 = await api.openings?.current?.();
          if (身份(await api.context.current()) !== 号) throw Error('会话已切换');
          const 起点 = 图?.事件开场?.[选中?.id] || 保存结果.当前节点 || 图?.起点;
          const 节点 = 图?.节点?.find(项 => 项.id === 起点);
          if (节点?.视频演出?.用途 === '片头') {
            await new Promise(继续 => {
              if (!根.普通节点视频?.播放(节点, 根.__普通视频表, ctx, 继续)) 继续();
            });
          }
          if (身份(await api.context.current()) !== 号) throw Error('会话已切换');
          按钮.removeEventListener('click', 提交);
          表单.removeEventListener('submit', 提交);
          表单.hidden = true;
          resolve();
        } catch (e) {
          提示.textContent = '暂时无法确认角色资料。请核对后再次确认。';
        } finally {
          按钮.disabled = false;
        }
      };
      按钮.addEventListener('click', 提交);
      表单.addEventListener('submit', 提交);
    });
    if (壳样式) {
      if (原显示) 壳样式.setProperty('display', 原显示, 原显示优先级);
      else 壳样式.removeProperty('display');
    }
    门禁(false, 表单);
  }
  根.玩家开局 = Object.freeze({ 等待, 事件在表单内 });
})(window);
