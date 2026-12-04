(function (根) {
  'use strict';

  const 草稿 = new WeakMap();
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  const 样式 = `
    [data-pkloot-row] { display:grid; grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr)) auto; gap:8px; align-items:end; margin:8px 0; }
    [data-pkloot] label { display:grid; gap:4px; min-width:0; }
    [data-pkloot] :is(input,select) { box-sizing:border-box; width:100%; min-width:0; }
    [data-pkloot] h4 { margin:.8em 0 .4em; overflow-wrap:anywhere; }
    @media(max-width:480px) {
      [data-pkloot-row] { grid-template-columns:repeat(2,minmax(0,1fr)); }
      [data-pkloot-row] label:first-child { grid-column:1/-1; }
      [data-pkloot] :is(input,select,button) { min-height:44px; }
    }`;

  function 取当前(卡) {
    const R = 根.宝可梦奖励, D = 根.宝可梦数据;
    const 模组 = 卡.战斗模组 || {};
    const 配置 = R.配置(模组.奖励配置, D.馈赠?.神兽);
    const 目录 = R.普通掉落道具(配置, D.物品表());
    const 登记 = new Map(配置.遭遇表.map(x => [x.id, x]));
    const 馈赠 = new Set((模组.馈赠登记 || []).map(x => x.id));
    const 遭遇 = (模组.程序遭遇 || []).filter(row => {
      const 奖 = 登记.get(row.id);
      return row.野生 === true && !row.来源神兽原名 && !row.主神兽 && !馈赠.has(row.id) && (!奖 || 奖.类型 === '普通');
    });
    const 列 = [{id:'', 名:'全卡默认', 方式:'custom', 掉落:配置.普通野生掉落 || []}];
    for (const row of 遭遇) {
      const 已存 = 登记.get(row.id)?.普通掉落;
      列.push({id:row.id, 名:row.名, 地区:row.地区,
        方式:已存 === undefined ? 'inherit' : 已存.length ? 'custom' : 'none', 掉落:已存 || []});
    }
    return {配置, 目录, 列};
  }

  function 取草稿(卡, 工程) {
    const 当前 = 取当前(卡), 原文 = JSON.stringify(当前.列);
    let 草 = 草稿.get(卡);
    if (!草 || 草.工程 !== 工程 || (!草.改 && !草.忙 && 草.原文 !== 原文)) {
      草 = {工程, 原文, 列:structuredClone(当前.列), 改:false, 忙:false, 话:''};
      草稿.set(卡, 草);
    }
    return {草, 当前};
  }

  function 选项配置(其他) {
    const group = [['精灵球','isPokeball'], ['树果','isBerry'], ['属性宝石','isGem']];
    return {
      空话: '选择道具',
      组序: ['精灵球', '树果', '属性宝石'],
      分组: x => {
        const 原 = x && x.原 || x || {};
        const 命中 = Array.isArray(原.分类) ? group.find(([, k]) => 原.分类.includes(k)) : null;
        return 命中 ? 命中[0] : '';
      },
      禁用: 其他,
      保留无效值: true,
      无效尾: '（不可用）'
    };
  }

  function 道具选项(目录, id, 其他) {
    const 奖励行 = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.奖励行;
    if (奖励行 && typeof 奖励行.选项HTML === 'function') {
      return 奖励行.选项HTML(目录, id, 选项配置(其他));
    }
    const group = [['精灵球','isPokeball'], ['树果','isBerry'], ['属性宝石','isGem']];
    const option = (value, label, disabled) => '<option value="' + esc(value) + '"' +
      (value === id ? ' selected' : '') + (disabled ? ' disabled' : '') + '>' + esc(label) + '</option>';
    const 已存 = id && !目录.some(item => item.id === id) ? option(id, id + '（不可用）', true) : '';
    return '<option value="">选择道具</option>' + 已存 + group.map(([name,type]) =>
      '<optgroup label="' + name + '">' + 目录.filter(x => group.find(([,k]) => x.分类.includes(k))?.[1] === type)
        .map(x => option(x.id, x.名, x.id !== id && 其他.has(x.id))).join('') + '</optgroup>').join('');
  }

  function 行HTML(场, j, 目录) {
    const row = 场.掉落[j] || {};
    const 其他 = new Set(场.掉落.filter((_,k) => k !== j).map(x => x.道具ID));
    const 百分比 = row.百分比 ?? (row.概率 == null ? '' : Number((row.概率 * 100).toPrecision(15)));
    const 奖励行 = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.奖励行;
    if (奖励行 && typeof 奖励行.行 === 'function') {
      return 奖励行.行({
        行包: 'div', 行属性名: 'data-pkloot-row', 行号: j,
        键属性: 'data-pkloot-key',
        道具键: '道具ID', 数量键: '数量', 概率键: '百分比',
        候选: 目录, 道具值: row.道具ID, 选项配置: 选项配置(其他),
        数量: row.数量, 百分比,
        道具标签: '道具', 数量标签: '数量', 概率标签: '概率 (%)',
        删除标签: '删除', 删除属性名: 'data-pkloot-act', 删除键: 'remove',
        删除说明: '删除第 ' + (j + 1) + ' 项掉落'
      });
    }
    return '<div data-pkloot-row="' + j + '"><label>道具<select class="bp-sel" data-pkloot-key="道具ID" data-reward-selectable>' +
      道具选项(目录,row.道具ID,其他) + '</select></label>' +
      '<label>数量<input class="bp-num" type="number" min="1" max="99" step="1" data-pkloot-key="数量" value="' +
      esc(row.数量) + '"></label><label>概率 (%)<input class="bp-num" type="number" min="0" max="100" step="any" data-pkloot-key="百分比" value="' +
      esc(百分比) + '"></label><button type="button" class="bp-btn" data-pkloot-act="remove" aria-label="删除第 ' +
      (j+1) + ' 项掉落">删除</button></div>';
  }

  function 内容(列, 目录) {
    const 模式 = [['inherit','继承全卡'],['none','无掉落'],['custom','自定义']];
    return 列.map((场,index) => '<section data-pkloot-source="' + index + '" data-pkloot-region="' + esc(场.地区 || '') + '"><h4>' +
      esc(场.名) + (场.id && 场.地区 ? ' · ' + esc(场.地区) : '') + ' <span class="bp-tag">' +
      (场.id ? '普通野生' : '普通 · 全卡默认') + '</span></h4>' + (场.id ? '<label>掉落设置<select class="bp-sel" data-pkloot-mode>' +
        模式.map(([value,label]) => '<option value="' + value + '"' + (value === 场.方式 ? ' selected' : '') + '>' +
          label + '</option>').join('') + '</select></label>' : '') + (场.方式 === 'custom'
        ? 场.掉落.map((_,j) => 行HTML(场, j, 目录)).join('') +
          '<button type="button" class="bp-btn" data-pkloot-act="add">添加掉落</button>' : '') + '</section>').join('');
  }

  function 作者段(卡, 工程) {
    try {
      const {草, 当前} = 取草稿(卡, 工程);
      const 地区们 = [...new Set(草.列.map(x => x.地区).filter(Boolean))];
      return '<details class="bp-sec bp-sec-in" data-pkloot><summary class="bp-sec-h">普通野生掉落</summary>' +
        '<div class="bp-sec-b"><style>' + 样式 + '</style><p class="bp-hint">来源：普通野生遭遇 · 发生条件：野生战斗胜利 · 结算：按单件概率进背包，继承用全卡默认。先添加并保存野生遭遇，再设置掉落；把遭遇类型改为训练家后，该遭遇会移出本列表，其普通野生掉落不再生效。</p>' +
        '<div class="bp-actions"><label>搜索道具<input type="search" class="bp-txt" data-reward-search placeholder="输入道具名筛选下拉"></label>' +
        '<label>只看地区<select class="bp-sel" data-pkloot-region-filter><option value="">全部地区</option>' +
        地区们.map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('') + '</select></label></div>' +
        '<div data-pkloot-list>' + 内容(草.列, 当前.目录) +
        '</div><div class="bp-actions"><button type="button" class="bp-btn bp-btn-p" data-pkloot-act="add-wild">＋ 添加野生遭遇</button>' +
        '<button type="button" class="bp-btn" data-pkloot-act="save">保存野生掉落</button></div>' +
        '<p data-pkloot-status role="status" aria-live="polite">' + esc(草.话) + '</p></div></details>';
    } catch (error) {
      return '<p role="alert">普通野生掉落：' + esc(error.message) + '</p>';
    }
  }

  function 规则表(场, 目录) {
    const 允许 = new Set(目录.map(item => item.id));
    const 奖励行 = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.奖励行;
    return 场.掉落.map((row, j) => {
      const 定位 = (场.名 || '全卡默认') + ' 第 ' + (j + 1) + ' 项掉落' +
        (row.道具ID ? '（' + row.道具ID + '）' : '') + '：';
      if (!允许.has(row.道具ID)) throw Error(定位 + '请选择有效的掉落道具。');
      if (奖励行 && typeof 奖励行.读 === 'function') {
        return 奖励行.读(row, { 前缀: 定位 });
      }
      const {百分比, ...其他} = row;
      const 概率 = 百分比 === undefined ? 其他.概率 : 百分比 === '' ? NaN : Number(百分比) / 100;
      if (!Number.isInteger(其他.数量) || 其他.数量 < 1 || 其他.数量 > 99 ||
          !Number.isFinite(概率) || 概率 < 0 || 概率 > 1) {
        throw Error(定位 + '数量应为 1～99 的整数，概率应为 0～100%。');
      }
      return {...其他, 概率};
    });
  }

  function 编译(当前, 列) {
    const [全卡,...场次] = 列;
    const 配置 = structuredClone(当前.配置);
    配置.普通野生掉落 = 规则表(全卡, 当前.目录);
    for (const 场 of 场次) {
      const 奖 = 配置.遭遇表.find(x => x.id === 场.id);
      if (场.方式 === 'inherit') {
        if (奖) {
          delete 奖.普通掉落;
          if (Object.keys(奖).every(k => ['id','名','地区','类型'].includes(k))) {
            配置.遭遇表.splice(配置.遭遇表.indexOf(奖), 1);
          }
        }
        continue;
      }
      const 项 = 奖 || {id:场.id, 名:场.名, 地区:场.地区, 类型:'普通'};
      if (场.方式 === 'custom' && !场.掉落.length) throw Error(场.名 + '：请添加掉落，或选择无掉落。');
      项.普通掉落 = 场.方式 === 'none' ? [] : 规则表(场, 当前.目录);
      if (!奖) 配置.遭遇表.push(项);
    }
    return 根.宝可梦奖励.配置(配置, 根.宝可梦数据.馈赠?.神兽);
  }

  function 挂接(容器, 选项) {
    const 面板 = 容器.querySelector('[data-pkloot]');
    if (!面板) return;
    const 卡 = 选项.取卡(), 工程 = 选项.取工程();
    let {草, 当前} = 取草稿(卡, 工程);
    const list = 面板.querySelector('[data-pkloot-list]');
    const status = 面板.querySelector('[data-pkloot-status]');
    const 同卡 = () => 选项.取卡() === 卡 && 选项.取工程() === 工程;
    const 可改 = () => !草.忙 && 同卡() && 选项.可编辑();
    const 状态 = message => {草.话 = status.textContent = message;};
    const 已编辑 = () => {草.改 = true; 状态('尚未保存');};
    function 应用筛选() {
      const G = 根.宝可梦馈赠界面 && 根.宝可梦馈赠界面.选物;
      const 词 = (面板.querySelector('[data-reward-search]') || {}).value || '';
      if (G && typeof G.筛选 === 'function') G.筛选(面板, 词);
      const 地区 = (面板.querySelector('[data-pkloot-region-filter]') || {}).value || '';
      list.querySelectorAll('[data-pkloot-source]').forEach(sec => {
        sec.hidden = !!地区 && sec.getAttribute('data-pkloot-region') !== 地区;
      });
    }
    const 重画 = () => {list.innerHTML = 内容(草.列, 当前.目录); 应用筛选();};
    面板.addEventListener('pokemon-author-saved', () => {
      if (!面板.isConnected) return;
      if (!同卡() || 草.忙 || 草.改) return;
      const 最新 = 取草稿(卡, 工程);
      草 = 最新.草;
      当前 = 最新.当前;
      状态(草.话);
      重画();
    });
    function 位置(target) {
      const i = Number(target.closest('[data-pkloot-source]')?.dataset.pklootSource ?? -1);
      const j = Number(target.closest('[data-pkloot-row]')?.dataset.pklootRow ?? -1);
      return {i,j};
    }
    function 改字段(e) {
      if (!可改()) return;
      const t = e.target;
      if (t.hasAttribute && t.hasAttribute('data-reward-search')) {
        if (e.type === 'input') 应用筛选();
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-pkloot-region-filter')) {
        if (e.type === 'change') 应用筛选();
        return;
      }
      const {i,j} = 位置(e.target), 场 = 草.列[i];
      if (!场) return;
      const 键 = e.target.dataset.pklootKey;
      if (e.target.hasAttribute('data-pkloot-mode')) {
        if (e.type !== 'change') return;
        场.方式 = e.target.value;
        重画();
        list.querySelector('[data-pkloot-source="' + i + '"] [data-pkloot-mode]')?.focus();
      } else if (j >= 0 && 键) {
        if (e.type === 'input' && e.target.type !== 'number') return;
        场.掉落[j][键] = 键 === '数量' ? Number(e.target.value) : e.target.value;
        if (键 === '道具ID') {
          const inputs = list.querySelectorAll('[data-pkloot-source="' + i + '"] [data-pkloot-key="道具ID"]');
          inputs.forEach((input, index) => {
            const id = 场.掉落[index].道具ID;
            const 其他 = new Set(场.掉落.filter((_,k) => k !== index).map(x => x.道具ID));
            input.innerHTML = 道具选项(当前.目录,id,其他);
            /* 二次编辑后同步筛选缓存；否则后续筛选仍按旧的可选/禁用状态判断。 */
            input.setAttribute('data-reward-all', input.innerHTML);
          });
          应用筛选();
        }
      } else return;
      已编辑();
    }
    面板.addEventListener('input', 改字段);
    面板.addEventListener('change', 改字段);
    面板.addEventListener('click', async e => {
      const b = e.target.closest('[data-pkloot-act]');
      if (!b || !可改()) return;
      if (b.dataset.pklootAct === 'add-wild') {
        if (草.改) {
          状态('普通野生掉落尚未保存：请先点击“保存野生掉落”；当前草稿已保留，本次未添加遭遇。');
          return;
        }
        const 界面 = 根.宝可梦遭遇界面;
        const 结果 = 界面 && typeof 界面.添加野生遭遇 === 'function'
          ? 界面.添加野生遭遇(容器) : {ok:false, error:'遭遇界面尚未挂接。'};
        if (!结果?.ok) {
          状态('未添加野生遭遇：' + (结果?.error || '未知错误。') + ' 掉落草稿未改动。');
          return;
        }
        状态('已添加野生遭遇草稿并展开编辑；请在“遭遇设置”中保存遭遇。');
        return;
      }
      const {i,j} = 位置(b), 场 = 草.列[i];
      if (b.dataset.pklootAct === 'add') {
        场.掉落.push({道具ID:'',数量:1,百分比:''});
        已编辑();
        重画();
        list.querySelector('[data-pkloot-source="' + i + '"] [data-pkloot-row="' + (场.掉落.length - 1) +
          '"] select')?.focus();
        return;
      }
      if (b.dataset.pklootAct === 'remove') {
        场.掉落.splice(j,1);
        已编辑();
        重画();
        list.querySelector('[data-pkloot-source="' + i + '"] [data-pkloot-act="add"]')?.focus();
        return;
      }
      if (!草.改) {
        状态('没有待保存的修改');
        return;
      }
      草.忙 = true;
      const 控件 = Array.from(面板.querySelectorAll('input,select,button'));
      控件.forEach(t => {t.disabled = true;});
      状态('正在保存…');
      try {
        当前 = 取当前(卡);
        if (JSON.stringify(当前.列) !== 草.原文) throw Error('普通遭遇或掉落有变更，请重新打开工程。');
        await 选项.保存({奖励配置:编译(当前, 草.列)});
        if (!同卡()) return;
        当前 = 取当前(卡);
        草.原文 = JSON.stringify(当前.列);
        草.列 = structuredClone(当前.列);
        草.改 = false;
        重画();
        状态('已保存，随当前卡导出。');
      } catch (error) {
        if (同卡()) 状态('尚未保存：' + error.message);
      } finally {
        草.忙 = false;
        控件.forEach(t => {t.disabled = false;});
      }
    });
  }

  根.宝可梦掉落界面 = {作者段, 挂接};
})(typeof window === 'undefined' ? globalThis : window);
