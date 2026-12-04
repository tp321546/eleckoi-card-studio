(function (根) {
  'use strict';

  const 文 = value => typeof value === 'string' ? value.trim() : '';
  const 安全ID = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value) &&
    !['__proto__', 'prototype', 'constructor'].includes(value);
  const 对象 = value => value && typeof value === 'object' && !Array.isArray(value);
  const 一致 = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function 机制装备(值, 名) {
    if (值 === undefined || 值 === null || 值 === '') return [];
    if (!Array.isArray(值)) throw Error(名 + '：NPC 机制装备必须是列表。');
    const M = 根.宝可梦机制约束;
    const 出 = [];
    for (const x of 值) {
      if (!M || typeof M.合法训练家装备 !== 'function' || !M.合法训练家装备(x))
        throw Error(名 + '：机制装备只支持极巨化 / 太晶化。');
      const id = M.规范(x);
      if (!出.includes(id)) 出.push(id);
    }
    return 出;
  }

  function 取表(值, 名) {
    if (值 === undefined) return [];
    if (!Array.isArray(值) || 值.some(x => !对象(x))) throw Error(名 + '不是有效的列表。');
    return 值;
  }

  function 受保护(模组) {
    const 遭遇 = 取表(模组.程序遭遇, '程序遭遇');
    const 馈赠 = 取表(模组.馈赠登记, '馈赠登记');
    const 奖励 = 取表(模组.奖励配置?.遭遇表, '奖励遭遇');
    const 带其他奖励 = 奖励.filter(x => !仅普通掉落(x) || !遭遇.some(row => row.id === x.id));
    return new Set(馈赠.concat(带其他奖励, 遭遇.filter(x => x.来源神兽原名 || x.主神兽))
      .map(x => x.id));
  }

  function 仅普通掉落(row) {
    return row.类型 === '普通' && Object.keys(row).every(k => ['id','名','地区','类型','普通掉落'].includes(k));
  }

  function 可编道馆(模组) {
    const 遭遇 = 取表(模组.程序遭遇, '程序遭遇');
    const 馈赠 = new Set(取表(模组.馈赠登记, '馈赠登记').map(e => e.id));
    const 奖励 = new Map(取表(模组.奖励配置?.遭遇表, '奖励遭遇').map(e => [e.id, e]));
    return new Set(遭遇.filter(e => {
      const 奖 = 奖励.get(e.id);
      return e.野生 === false && !e.来源神兽原名 && !e.主神兽 && !馈赠.has(e.id) &&
        奖?.类型 === '道馆' && 文(奖.道馆ID) && 奖.地区 === e.地区;
    }).map(e => e.id));
  }

  function 招式候选(物种, 等级) {
    if (!物种 || !Number.isInteger(等级) || 等级 < 1 || 等级 > 100) return [];
    const D = 根.宝可梦数据, 配招 = 根.敌方配招;
    const 本种学习表 = D.学招(物种.原名);
    const 前身 = [];
    const 已访 = new Set([物种.id]);
    let 当前 = D.查图鉴(物种.进化?.前身);
    while (当前 && !已访.has(当前.id)) {
      已访.add(当前.id);
      前身.push(当前);
      当前 = D.查图鉴(当前.进化?.前身);
    }
    return 配招.全池({}).filter(招 => {
      if (本种学习表 && Object.hasOwn(本种学习表, 招.名) && 配招.能不能(招, 等级, {}, 物种.原名)) return true;
      if (根.宝可梦学习.评估(物种.id, 招.id).资格 !== '可学') return false;
      return 前身.some(来源 => {
        const 表 = D.学招(来源.原名);
        return 表 && Object.hasOwn(表, 招.名) && 配招.能不能(招, 等级, {}, 来源.原名);
      });
    }).map(招 => 招.名);
  }

  function 编译个体(现, 原, 标识) {
    const 数据 = 根.宝可梦数据, 人物 = 根.人物设定;
    const 物种 = 数据.查图鉴(文(现.原名) || 文(现.名));
    if (!安全ID(现.个体ID) || !物种 || !Number.isInteger(现.等级) || 现.等级 < 1 || 现.等级 > 100) {
      throw Error(标识 + '请选择图鉴物种并填写 1～100 的整数等级。');
    }
    const 换物种 = !原 || 现.原名 !== 原.原名 || 现.名 !== 原.名;
    const 换级 = !原 || 现.等级 !== 原.等级;
    if (换物种 || 现.特性 !== 原.特性) {
      if (现.特性 && !人物.特性们(物种.原名).includes(现.特性)) {
        throw Error(标识 + '所选特性不适用于该物种。');
      }
    }
    const 招们 = 现.招式;
    if (换物种 || 换级 || !一致(招们, 原.招式)) {
      const 招 = 招们 === undefined ? [] : Array.isArray(招们) ? 招们.filter(Boolean) : null;
      const 池 = 招式候选(物种, 现.等级);
      if (!招 || 招.length > 4 || new Set(招).size !== 招.length || 招.some(n => !池.includes(n))) {
        throw Error(标识 + '请选择当前物种和等级允许的招式，每招只能选一次。');
      }
    }
    if (!原 || 现.携带道具 !== 原.携带道具) {
      if (现.携带道具 && !人物.道具们().includes(现.携带道具)) throw Error(标识 + '请选择目录中的持物。');
    }
    const 值 = {...现};
    Object.keys(值).forEach(k => { if (k.indexOf('机制-') === 0) delete 值[k]; });
    if (换物种) {
      值.原名 = 物种.原名;
      值.名 = 物种.名;
    }
    if (Array.isArray(招们) && !一致(招们, 原?.招式)) 值.招式 = 招们.filter(Boolean);
    return 值;
  }

  function 编译训练家(行, 原, 名) {
    const 草 = 行.训练家;
    if (行.野生) return undefined;
    if (草 === undefined || 一致(草, 原)) return 原;
    if (!对象(草) || !文(草.名)) throw Error(名 + '：请填写训练家姓名。');
    const id = 原?.id || 'trainer-' + 根.输出协议.尝试确认串(行.id);
    const 来源 = {...原, id, 名:文(草.名), 来源键:原?.来源键 || 'encounter:' + 行.id,
      分类:原?.分类 || '作者', 等级:草.等级, 能力:草.能力};
    const 登记 = 根.训练家登记;
    const 配置 = {域:'encounter-author', 玩家:{id:'player',等级:1,能力:[]}, 官方赛事NPC默认八阶:false};
    登记.登记来源(登记.初始(配置), 来源, 配置);
    return 来源;
  }

  function 编译(模组, 行们) {
    if (模组?.模式 !== 'pokemon') throw Error('仅宝可梦模式支持此遭遇设置。');
    const 原 = 取表(模组.程序遭遇, '程序遭遇');
    const 锁 = 受保护(模组);
    const 道馆 = 可编道馆(模组);
    const 草稿 = 取表(行们, '遭遇');
    const 草稿ID = new Set(草稿.map(row => row.id));
    const 地区 = 根.遇敌表.地区们;
    const 原映射 = new Map(原.map(x => [x.id, x]));
    if (原映射.size !== 原.length) throw Error('现有遭遇编号重复，请先核对工程。');
    const 编辑 = new Map();
    const 留用身份 = new Set();
    const 个体身份 = new Set();
    for (const row of 原.filter(x => 锁.has(x.id) && !(道馆.has(x.id) && 草稿ID.has(x.id)))) {
      for (const key of [row.id, 文(row.名)]) 留用身份.add(key);
      for (const unit of 取表(row.敌方队, '受保护敌方队')) {
        if (unit.个体ID) 个体身份.add(unit.个体ID);
      }
    }
    for (const 行 of 草稿) {
      const 名 = 文(行.名), id = 行.id;
      const 上次 = 原映射.get(id);
      const 修改道馆 = 道馆.has(id);
      if (!安全ID(id) || !名 || 名.length > 160 || (锁.has(id) && !修改道馆) || 留用身份.has(id) || 留用身份.has(名)) {
        throw Error('请检查遭遇称呼和编号，二者须有效且不能与其他遭遇冲突。');
      }
      留用身份.add(id);
      留用身份.add(名);
      if (修改道馆 && (行.名 !== 上次.名 || 行.地区 !== 上次.地区 || 行.野生 !== 上次.野生)) {
        throw Error(名 + '：道馆的遭遇称呼、地区和类型已与首通奖励绑定。');
      }
      if (行.来源神兽原名 || 行.主神兽) throw Error(名 + '：神兽馈赠来源应在馈赠界面维护。');
      if (!地区.includes(行.地区) && (!上次 || !文(上次.地区) || 上次.地区 !== 行.地区)) {
        throw Error(名 + '：请选择有效的地区。');
      }
      const 队 = 取表(行.敌方队, '敌方队');
      if (typeof 行.野生 !== 'boolean' || 队.length < 1 || 队.length > (行.野生 ? 1 : 6)) {
        throw Error(名 + '：野生遭遇须为一只，训练家队伍须为一至六只。');
      }
      const 原队 = 取表(上次?.敌方队, '已有敌方队');
      const 敌方队 = 队.map((当前, i) => {
        if (个体身份.has(当前.个体ID)) throw Error(名 + '：敌方个体编号重复。');
        const 敌 = 编译个体(当前, 原队.find(u => u.个体ID === 当前.个体ID), 名 + '第 ' + (i + 1) + ' 只：');
        个体身份.add(敌.个体ID);
        if (行.野生 !== 上次?.野生 || Object.hasOwn(敌, '野生')) 敌.野生 = 行.野生;
        return 敌;
      });
      const 更新 = 修改道馆 ? {...上次, 敌方队} : {...行, 名, 敌方队};
      Object.keys(更新).forEach(k => { if (k.indexOf('机制装备-') === 0) delete 更新[k]; });
      const 装备 = 机制装备(行.机制装备, 名);
      if (行.野生 !== false || !装备.length) delete 更新.机制装备;
      else 更新.机制装备 = 装备;
      const 训练家 = 编译训练家(行, 上次?.训练家, 名);
      if (训练家 === undefined) delete 更新.训练家;
      else 更新.训练家 = 训练家;
      编辑.set(id, 更新);
    }
    const 当前 = 原.flatMap(row => {
      const 更新 = 编辑.get(row.id);
      编辑.delete(row.id);
      if (更新) return [更新];
      return 锁.has(row.id) ? [row] : [];
    });
    const 程序遭遇 = 当前.concat([...编辑.values()]);
    const 补 = {程序遭遇};
    if (模组.奖励配置?.遭遇表?.some(row => !锁.has(row.id))) {
      const 遭遇表 = 模组.奖励配置.遭遇表.flatMap(row => {
        if (锁.has(row.id)) return [row];
        const 现 = 程序遭遇.find(item => item.id === row.id);
        return 现?.野生 === true ? [{...row, 名:现.名, 地区:现.地区}] : [];
      });
      补.奖励配置 = {...模组.奖励配置, 遭遇表};
    }
    return JSON.parse(JSON.stringify(补));
  }

  function 合并冲突草稿(原列, 我的列, 最新列) {
    const 冲突 = [];
    const 抄 = 值 => 值 === undefined ? undefined : JSON.parse(JSON.stringify(值));
    function 索引(列, 名) {
      const 表 = new Map();
      for (const 行 of 取表(列, 名)) {
        if (!安全ID(行.id) || 表.has(行.id)) throw Error(名 + '：遭遇编号无效或重复。');
        表.set(行.id, 行);
      }
      return 表;
    }
    const 原表 = 索引(原列, '原列'), 我表 = 索引(我的列, '我的列'), 最表 = 索引(最新列, '最新列');
    function 合并行(id) {
      const 原 = 原表.get(id), 我 = 我表.get(id), 最 = 最表.get(id);
      if (一致(我, 最)) return 抄(我);
      if (一致(我, 原)) return 抄(最);
      if (一致(最, 原)) return 抄(我);
      if (原 !== undefined && (我 === undefined || 最 === undefined)) {
        冲突.push({id, 字段:'行', 原:抄(原), 我的:抄(我), 最新:抄(最)});
        return 抄(最);
      }
      const 出 = {};
      const 键 = new Set([...Object.keys(最 || {}), ...Object.keys(我 || {}), ...Object.keys(原 || {})]);
      for (const 字段 of 键) {
        const 有原 = 原 !== undefined && Object.hasOwn(原, 字段);
        const 有我 = 我 !== undefined && Object.hasOwn(我, 字段);
        const 有最 = 最 !== undefined && Object.hasOwn(最, 字段);
        const 我新同 = 有我 === 有最 && (!有我 || 一致(我[字段], 最[字段]));
        const 我原同 = 有我 === 有原 && (!有我 || 一致(我[字段], 原[字段]));
        const 新原同 = 有最 === 有原 && (!有最 || 一致(最[字段], 原[字段]));
        if (我新同) {
          if (有我) 出[字段] = 抄(我[字段]);
        } else if (我原同) {
          if (有最) 出[字段] = 抄(最[字段]);
        } else if (新原同) {
          if (有我) 出[字段] = 抄(我[字段]);
        } else {
          冲突.push({id, 字段, 原:抄(原?.[字段]), 我的:抄(我?.[字段]), 最新:抄(最?.[字段])});
          if (有最) 出[字段] = 抄(最[字段]);
        }
      }
      return 出;
    }
    const 采用 = new Map();
    for (const id of new Set([...原表.keys(), ...我表.keys(), ...最表.keys()])) {
      const 行 = 合并行(id);
      if (行 !== undefined) 采用.set(id, 行);
    }
    // 最新列是顺序基准；原列只参与三方合并，不再决定输出顺序。
    const 列 = [];
    for (const id of 最表.keys()) {
      const 行 = 采用.get(id);
      if (行 !== undefined) 列.push(行);
    }
    const 我序 = [...我表.keys()];
    let 前项, 前个新增;
    for (const [i, id] of 我序.entries()) {
      if (!采用.has(id)) continue;
      if (!最表.has(id) && !原表.has(id)) {
        const 后项 = 我序.slice(i + 1).find(后 => 最表.has(后) && 采用.has(后));
        const 前位 = Math.max(
          前项 === undefined ? -1 : 列.findIndex(行 => 行.id === 前项),
          前个新增 === undefined ? -1 : 列.findIndex(行 => 行.id === 前个新增));
        const 后位 = 后项 === undefined ? 列.length : 列.findIndex(行 => 行.id === 后项);
        // 锚点顺序相逆时仍要保住新增行的相对次序。
        const 位 = 后项 !== undefined && 后位 > 前位 ? 后位 : 前位 + 1;
        列.splice(位, 0, 采用.get(id));
        前个新增 = id;
      }
      前项 = id;
    }
    return {列, 冲突};
  }

  根.宝可梦遭遇配置 = {受保护, 可编道馆, 招式候选, 编译, 合并冲突草稿};
})(typeof window !== 'undefined' ? window : globalThis);
