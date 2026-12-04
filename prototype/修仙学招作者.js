(function (根) {
  'use strict';

  async function 请求(path, body) {
    const response = await fetch(path, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : undefined);
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || '工作台请求未完成');
    return data;
  }

  function 元素(名, 文 = '') {
    const el = document.createElement(名);
    el.textContent = 文;
    return el;
  }

  function 选框(空项, 条目, 值) {
    const box = 元素('select');
    box.className = 'bp-sel';
    for (const [k, t] of [['', 空项], ...条目]) {
      const option = 元素('option', t);
      option.value = k;
      box.append(option);
    }
    if (值 && !Array.from(box.options).some(o => o.value === 值)) {
      const missing = 元素('option', '失效引用 · ' + 值);
      missing.value = 值;
      box.append(missing);
    }
    box.value = 值 || '';
    return box;
  }

  async function 打开(保存后) {
    const [原, 现状, 图读, 变量] = await Promise.all([
      请求('/api/card'), 请求('/api/state'), 请求('/api/storymap'), 请求('/api/variables')
    ]);
    const 卡 = 原.card;
    const 模 = 卡?.战斗模组;
    const 世界 = 模?.世界?.定义;
    if (!['cultivation', '修仙'].includes(世界?.战斗规则?.模式 ?? 模?.模式) ||
        现状.创建配置?.呈现 !== 'normal' || 图读.图?.普通剧情桥?.启用 !== true || !世界?.id) {
      throw new Error('先在普通修仙工程保存世界和玩家剧情选择');
    }
    if (原.project !== 现状.project || 原.vault !== 现状.vault || 原.project !== 变量.project || 原.vault !== 变量.vault) {
      throw new Error('当前工程已切换，请重新打开');
    }
    const 草稿 = structuredClone(模.修仙学招?.教习 || []);
    const 技 = (世界.技能们 || []).map(s => [s.名, s.名]);
    const 节点 = 图读.图.节点.filter(n => !n.战斗 && n.场景 && n.人物?.length);
    const 人物 = 现状.entries.filter(e => e.board === 'entity' && ['person_main', 'person_minor'].includes(e.sub));
    const 布尔 = (变量.vars?.variables || []).filter(v => v.enabled !== false && v.type === 'boolean' && !v.objectId)
      .map(v => [v.title, v.title]);
    const 境 = (世界.成长?.段们 || []).map(v => [v.名, v.名]);
    const 主 = 选框('选择学习角色', (模.队伍 || []).map(u => [u.名, u.名]), 模.修仙学招?.主角);

    const dialog = 元素('dialog');
    dialog.style.maxWidth = 'min(880px, 94vw)';
    dialog.style.maxHeight = '90vh';
    dialog.style.overflow = 'auto';
    dialog.className = 'bp-card';
    const 关闭 = 元素('button', '关闭');
    const 保存 = 元素('button', '保存教习目录');
    const 加 = 元素('button', '新增教习');
    const 状态 = 元素('p');
    const 列 = 元素('div');
    状态.setAttribute('role', 'status');
    const 主角标签 = 元素('label', '学习角色 ');
    主角标签.append(主);
    dialog.append(元素('h2', '永久学招'), 主角标签, 加, 列, 状态, 保存, 关闭);
    function 画() {
      列.replaceChildren();
      草稿.forEach((r, i) => {
        const 行 = 元素('fieldset');
        行.className = 'bp-card';
        行.append(元素('legend', r.招式 || '新增教习'));
        const 招选 = 选框('选择世界招式', 技, r.招式);
        const 地选 = 选框('选择教习节点', 节点.map(n => [n.id, n.场景 + ' · ' + n.标题]), r.节点);
        const 地 = 节点.find(n => n.id === r.节点);
        const 师选 = 选框('选择该节点的导师', 人物.filter(x => 地?.人物.includes(x.title)).map(x => [x.id, x.title]), r.导师ID);
        const 前置 = 选框('无需剧情前置', 布尔, r.前置);
        const 最低 = 选框('沿招式或世界最低境界', 境, r.最低境界);
        const 示范 = 元素('input');
        示范.className = 'bp-txt';
        示范.value = r.示范 || '';
        示范.placeholder = '玩家要完成的教习动作';
        招选.onchange = () => { r.招式 = 招选.value; 行.firstChild.textContent = r.招式 || '新增教习'; };
        地选.onchange = () => { r.节点 = 地选.value; r.导师ID = ''; r.导师 = ''; 画(); };
        师选.onchange = () => { r.导师ID = 师选.value; r.导师 = 人物.find(x => x.id === r.导师ID)?.title || ''; };
        前置.onchange = () => { r.前置 = 前置.value || null; };
        最低.onchange = () => { r.最低境界 = 最低.value || null; };
        示范.oninput = () => { r.示范 = 示范.value.trim(); };
        for (const [名, 控件] of [['招式', 招选], ['教习地点', 地选], ['导师', 师选], ['既有事实', 前置], ['学习境界', 最低], ['练习内容', 示范]]) {
          const label = 元素('label', 名 + ' ');
          label.append(控件);
          行.append(label, ' ');
        }
        const 删 = 元素('button', '移除');
        删.onclick = () => { 草稿.splice(i, 1); 画(); };
        行.append(删);
        列.append(行);
      });
    }
    加.onclick = () => { 草稿.push({ 招式: '', 节点: '', 导师: '', 导师ID: '', 示范: '' }); 画(); 列.lastElementChild.querySelector('select').focus(); };
    关闭.onclick = () => dialog.close();
    dialog.addEventListener('close', () => dialog.remove());
    保存.onclick = async () => {
      保存.disabled = true;
      状态.textContent = '正在保存';
      try {
        const 教习 = 草稿.length ? { 版本: 1, 世界ID: 世界.id, 主角: 主.value, 教习: 草稿 } : null;
        const next = { ...卡, 战斗模组: { ...模, 修仙学招: 教习 } };
        await 请求('/api/card', { card: next, expectedProject: 原.project, expectedVault: 原.vault, expectedRevision: 原.revision });
        await 保存后(next);
        dialog.close();
      } catch (e) {
        状态.textContent = e.message;
      } finally { 保存.disabled = false; }
    };
    画();
    document.body.append(dialog);
    dialog.showModal();
  }

  根.修仙学招作者 = { 打开 };
})(window);
