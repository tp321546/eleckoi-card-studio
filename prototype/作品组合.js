/* 创建作品与更换作品组合共用的目录。
   T-28 隔离副本：在原有自包含目录上增加「来源归一 / 稳定 ID 与版本 / 可运行判据 /
   已登记包 / 同 ID 冲突诊断」，不引入第二套组合格式，也不扫描其它工程。 */
var 作品组合 = (function () {
  'use strict';
  var 普通模板 = Object.freeze(['normal-say']);
  var Galgame模板 = Object.freeze(['gal-say-single', 'gal-say-multi']);
  var Pokemon模板 = Object.freeze(['pokemon-journey-battle']);
  var 无战斗名 = '无战斗';
  var 内置玩法 = Object.freeze(['none', 'generic', 'cultivation', 'pokemon']);
  /* 现有内置包/模式已经用过的稳定 id 与别名。`基于` 是作者复制时留下的
     来源包 id，不是新协议；这些都必须算「内置底座」，否则真实复制出来的
     修仙/通用/宝可梦包会被目录当成「缺依赖」而排除。魔法仍是下线项，
     不在这里。 */
  var 内置包别名 = Object.freeze([
    'none', 'generic', 'generic_default',
    'cultivation', 'xiuxian_five_elements',
    'battle-pack.cultivation.json', 'battle-pack.cultivation',
    'pokemon', 'pokemon-official',
    'battle-pack.pokemon.json', 'battle-pack.pokemon',
    '修仙', '宝可梦', '通用', '通用战斗'
  ]);

  function 取根() {
    if (typeof window !== 'undefined') return window;
    if (typeof global !== 'undefined') return global;
    if (typeof globalThis !== 'undefined') return globalThis;
    return null;
  }

  function 文(值) { return 值 == null ? '' : String(值).trim(); }
  function 是数组(值) { return Object.prototype.toString.call(值) === '[object Array]'; }
  function 是对象(值) {
    return !!值 && typeof 值 === 'object' && !是数组(值);
  }
  function 数组(值) { return 是数组(值) ? 值 : []; }
  function 非空对象(值) {
    if (!是对象(值)) return false;
    for (var 键 in 值) {
      if (Object.prototype.hasOwnProperty.call(值, 键)) return true;
    }
    return false;
  }

  function 稳定串(值) {
    if (值 === undefined) return 'null';
    if (值 === null || typeof 值 !== 'object') return JSON.stringify(值);
    if (是数组(值)) {
      return '[' + 值.map(function (项) { return 稳定串(项); }).join(',') + ']';
    }
    var 键们 = Object.keys(值).sort();
    return '{' + 键们.map(function (键) {
      return JSON.stringify(键) + ':' + 稳定串(值[键]);
    }).join(',') + '}';
  }

  function 取模式目录(源) {
    if (源 && 是数组(源.模式)) return 源.模式;
    var 根 = 取根();
    var 选择 = 根 && 根.模式选择;
    if (!选择 || typeof 选择.全部 !== 'function') return [];
    var 列表 = 选择.全部();
    return 是数组(列表) ? 列表 : [];
  }

  function 取当前自定义包() {
    if (typeof window === 'undefined') return [];
    var 卡 = window.CARDINFO;
    var 战斗模组 = 卡 && 卡.战斗模组;
    var 列表 = 战斗模组 && 战斗模组.自定义包;
    return 是数组(列表) ? 列表 : [];
  }

  /* 兼容旧的 `全部(数组)` 调用；新调用可传：
     { 当前包: [...], 登记包: [...], 模式?: [...] }
     登记包里的记录就是「新建战斗包」导出/导入使用的草稿格式，不另造包格式。 */
  function 规范来源(来源) {
    if (来源 === undefined || 来源 === null) {
      return {当前包: 取当前自定义包(), 登记包: [], 模式: null};
    }
    if (是数组(来源)) return {当前包: 来源, 登记包: [], 模式: null};
    if (!是对象(来源)) return {当前包: [], 登记包: [], 模式: null};
    var 当前包 = 来源.当前包;
    if (当前包 === undefined) 当前包 = 来源.自定义包;
    if (当前包 === undefined) 当前包 = 来源.当前;
    var 登记包 = 来源.登记包;
    if (登记包 === undefined) 登记包 = 来源.已登记;
    if (登记包 === undefined) 登记包 = 来源.安装包;
    return {
      当前包: 数组(当前包),
      登记包: 数组(登记包),
      模式: 来源.模式 === undefined ? null : 来源.模式
    };
  }

  function 规范包记录(原, 来源类型, 序号) {
    var 记录 = 是对象(原) ? (是对象(原.草稿) ? 原.草稿 : 原) : null;
    if (!记录) return null;

    /* 允许直接给一份已编译规则包（eleckoi.battle-pack）作为来源；
       统一包在 `{ id, 名, 版本, 基于, 包 }` 里，后续只认这一种形状。 */
    var 是整包 = 文(记录.格式) === 'eleckoi.battle-pack';
    var 包 = 记录.包;
    if (!是对象(包) && 是整包) 包 = 记录;
    if (!是对象(包) || !非空对象(包)) return null;

    var id = 记录.id !== undefined && 记录.id !== null && 记录.id !== ''
      ? 记录.id : 包.id;
    if (id === undefined || id === null || id === '') return null;
    if (typeof id !== 'string' && typeof id !== 'number') return null;
    if (typeof id === 'number' && !isFinite(id)) return null;

    var 名 = 文(记录.名) || 文(包.名) || String(id);
    var 版本值 = 记录.版本 !== undefined ? 记录.版本 : 包.版本;
    var 版本 = 版本值 === undefined || 版本值 === null || 版本值 === '' ? null : 版本值;
    var 基于 = 文(记录.基于) || 文(包.基于);
    var 依赖 = typeof 记录.依赖 === 'string' ? [记录.依赖] : 数组(记录.依赖);
    依赖 = 依赖.map(文).filter(Boolean);
    if (基于 && 基于 !== 'none' && 依赖.indexOf(基于)<0) 依赖.push(基于);
    var 启用 = 记录.启用 !== false && 记录.禁用 !== true && 记录.停用 !== true &&
      记录.状态 !== '停用' && 记录.状态 !== '禁用';
    var 来源名 = 文(记录.来源) || (来源类型 === '登记' ? '已登记' : '当前工程');

    return {
      id: id,
      键: String(id),
      名: 名,
      版本: 版本,
      基于: 基于,
      依赖: 依赖,
      启用: 启用,
      包: 包,
      记录: 是整包 && !是对象(记录.包)
        ? {id: id, 名: 名, 版本: 版本, 基于: 基于, 包: 包, 启用: 记录.启用}
        : 记录,
      来源: 来源类型,
      来源名: 来源名,
      序号: 序号
    };
  }

  function 内容串(项) {
    return 稳定串({
      id: 项.键,
      版本: 项.版本,
      基于: 项.基于,
      包: 项.包
    });
  }

  function 检查可运行(项) {
    var 包 = 项.包;
    /* 自定义包的身份是外层 `id` / 卡上的 `模组.包`；包内 `id` 通常仍是
       被复制的内置包 id（`新建战斗包.从` 保留源包内容），运行期按
       `包覆盖` 解析，不能拿包内 id 当自定义 id 判冲突。 */

    var 根 = 取根();
    var R = 根 && 根.战斗规则包;
    if (R && typeof R.校验 === 'function') {
      var 问题 = R.校验(包) || [];
      var 红 = 问题.filter(function (项2) { return 项2 && 项2.级别 === '红'; });
      if (红.length) {
        return {ok: false, 原因: '规则包校验未通过：' +
          (红[0].话 || 红[0].码 || '未知错误')};
      }
    } else {
      var 结构 = 结构性检查(包);
      if (结构) return {ok: false, 原因: 结构};
    }

    var N = 根 && 根.新建战斗包;
    if (N && typeof N.校验 === 'function') {
      var 登记问题 = N.校验(项.记录) || [];
      var 登记红 = 登记问题.filter(function (项3) { return 项3 && 项3.级别 === '红'; });
      if (登记红.length) {
        return {ok: false, 原因: '登记记录不完整：' +
          (登记红[0].话 || 登记红[0].码 || '未知错误')};
      }
    }
    return {ok: true, 原因: ''};
  }

  /* 浏览器与 Node 预检都加载 `战斗规则包` 时不会走这里；
     保留同判据的最小兜底，避免目录模块在缺依赖时把坏包当候选。 */
  function 结构性检查(包) {
    if (文(包.格式) !== 'eleckoi.battle-pack') return '规则包格式不是 eleckoi.battle-pack';
    if (!(Number(包.版本) >= 1)) return '规则包版本缺失';
    var 引擎 = 包.引擎 || {};
    if (['属性转化', '种族值'].indexOf(文(引擎.数值管线)) < 0) return '数值管线未知';
    if (['减法', 'gen5', '简化-乘法', '自定义'].indexOf(文(引擎.伤害公式)) < 0) return '伤害公式未知';
    var 回合 = 引擎.回合 || {};
    if (['逐回合', '单次'].indexOf(文(回合.粒度)) < 0) return '回合粒度未知';
    if (文(引擎.数值管线) === '属性转化' &&
        !(数组(包.转化).length || 数组(包.职业).length)) return '缺转化表';
    if (文(引擎.数值管线) === '种族值' && !是对象(包.个体成长)) return '缺个体成长';
    return '';
  }

  function 是宝可梦包(项) {
    var 基 = 文(项.基于) || 文(项.包 && 项.包.基于);
    if (['pokemon', 'pokemon-official', '宝可梦',
      'battle-pack.pokemon.json', 'battle-pack.pokemon'].indexOf(基) >= 0) return true;
    var 引擎 = (项.包 && 项.包.引擎) || {};
    return 文(引擎.伤害公式) === 'gen5' || 文(引擎.数值管线) === '种族值';
  }

  function 兼容呈现(项) {
    /* 宝可梦专用只保留一个单项；普通 / Galgame 的候选不列宝可梦型规则包。 */
    if (是宝可梦包(项)) return ['pokemon'];
    var 声明 = 项.记录 && 项.记录.适用呈现;
    if (typeof 声明 === 'string' && 文(声明)) 声明 = [声明];
    if (是数组(声明) && 声明.length) {
      var 出 = [];
      ['normal', 'galgame', 'pokemon'].forEach(function (呈现) {
        if (声明.indexOf(呈现) >= 0) 出.push(呈现);
      });
      return 出;
    }
    return ['normal', 'galgame'];
  }

  function 取内置IDs(源) {
    var 集 = Object.create(null);
    内置玩法.forEach(function (id) { 集[id] = true; });
    内置包别名.forEach(function (id) { 集[id] = true; });
    取模式目录(源).forEach(function (模式) {
      if (模式 && 模式.id != null && 模式.id !== '') 集[String(模式.id)] = true;
    });
    return 集;
  }

  function 收集候选(源) {
    var 当前 = 规范来源(源);
    var 全部记录 = [];
    function 加(列表, 来源类型) {
      列表.forEach(function (原, i) {
        var 项 = 规范包记录(原, 来源类型, i);
        if (项) 全部记录.push(项);
      });
    }
    加(当前.当前包, '当前');
    加(当前.登记包, '登记');

    var 组 = Object.create(null);
    var 顺序 = [];
    全部记录.forEach(function (项) {
      if (!组[项.键]) {
        组[项.键] = [];
        顺序.push(项.键);
      }
      组[项.键].push(项);
    });

    var 基础候选 = [];
    var 排除 = [];
    顺序.forEach(function (键) {
      var 项们 = 组[键];
      var 唯一 = [];
      var 指纹 = Object.create(null);
      项们.forEach(function (项) {
        var 串 = 内容串(项);
        if (指纹[串]) {
          var 已有 = 指纹[串];
          已有.来源们.push({来源: 项.来源, 来源名: 项.来源名});
          /* 同 ID 同内容可能同时来自当前工程卡和登记表。任一来源停用，
             整个候选就按停用处理 —— 尤其登记表停用后，当前工程里那份
             旧副本不能继续把候选撑回来。 */
          if (!项.启用) 已有.启用 = false;
          项.依赖.forEach(function(id){
            if (已有.依赖.indexOf(id)<0) 已有.依赖.push(id);
          });
          return;
        }
        项.来源们 = [{来源: 项.来源, 来源名: 项.来源名}];
        指纹[串] = 项;
        唯一.push(项);
      });
      if (唯一.length > 1) {
        排除.push({
          键: 键,
          id: 项们[0].id,
          名: 项们[0].名,
          版本: 项们.map(function (项) { return 项.版本; }),
          来源们: 项们.map(function (项) {
            return {来源: 项.来源, 来源名: 项.来源名, 版本: 项.版本};
          }),
          原因: '同 ID 的包内容或版本不一致，请先在已有包管理入口解决'
        });
        return;
      }
      基础候选.push(唯一[0]);
    });

    var 内置IDs = 取内置IDs(当前);
    var 可登记 = Object.create(null), 判定 = Object.create(null);
    var 审查中 = new Set(), 候选 = [];
    基础候选.forEach(function(项) {
      var 运行 = 项.启用 ? 检查可运行(项) : {ok:false, 原因:'包已停用'};
      if (运行.ok) 可登记[项.键] = 项;
      else 判定[项.键] = 运行.原因;
    });

    function 查依赖(id) {
      if (Object.hasOwn(判定,id)) return 判定[id];
      var 项 = 可登记[id];
      if (!项) return '缺少依赖包「' + id + '」';
      if (审查中.has(id)) return '循环依赖包「' + id + '」';
      审查中.add(id);
      var 原因 = '';
      for (var k = 0; k < 项.依赖.length; k += 1) {
        var 上游 = 项.依赖[k];
        if (内置IDs[上游]) continue;
        var 上游原因 = 查依赖(上游);
        if (上游原因) {
          原因 = 可登记[上游] || Object.hasOwn(判定,上游)
            ? '依赖包「' + 上游 + '」不可用：' + 上游原因 : 上游原因;
          break;
        }
      }
      审查中.delete(id);
      判定[id] = 原因;
      return 原因;
    }

    基础候选.forEach(function(项) {
      var 原因 = 查依赖(项.键);
      if (原因) {
        排除.push({键:项.键,id:项.id,名:项.名,版本:项.版本,来源们:项.来源们,原因:原因});
        return;
      }
      项.可用于 = 兼容呈现(项);
      候选.push(项);
    });

    return {候选: 候选, 排除: 排除, 来源: 当前};
  }

  function 复制组合(项) {
    return {
      呈现: 项.呈现,
      玩法: 项.玩法,
      名称: 项.名称,
      模板: 项.模板.slice(),
      玩法名: 项.玩法名,
      包ID: 项.包ID,
      包版本: 项.包版本,
      包来源: 项.包来源,
      组合来源: 项.组合来源
    };
  }

  function 公开包(项) {
    return {
      id: 项.id,
      名: 项.名,
      版本: 项.版本,
      基于: 项.基于,
      来源: 项.来源,
      来源名: 项.来源名,
      可用于: 项.可用于.slice(),
      启用: 项.启用
    };
  }

  function 公开排除(项) {
    return {
      id: 项.id,
      名: 项.名,
      版本: 项.版本,
      来源们: 项.来源们,
      原因: 项.原因
    };
  }

  function 加组合(表, 呈现, 玩法, 名称, 模板, 玩法名, 包项) {
    表.push({
      呈现: 呈现,
      玩法: 玩法,
      名称: 名称,
      模板: 模板.slice(),
      玩法名: 玩法名,
       包ID: 包项 ? 包项.id : null,
       包版本: 包项 ? 包项.版本 : null,
       包来源: 包项 ? 包项.来源名 : null,
       /* 来源必须按收包时的桶区分：当前工程卡上的包和作者登记表里的包
          在目录中可能同 ID，不能统一写成「登记包」。 */
       组合来源: 包项 ? (包项.来源 === '登记' ? '作者登记包' : '当前工程包') : '内置'
     });
  }

  function 生成表(来源) {
    var 分析 = 收集候选(来源);
    var 表 = [];
    加组合(表, 'normal', 'none', '普通聊天', 普通模板, 无战斗名, null);
    加组合(表, 'galgame', 'none', 'Galgame', Galgame模板, 无战斗名, null);

    var 模式们 = 取模式目录(分析.来源);
    for (var i = 0; i < 模式们.length; i += 1) {
      var 模式 = 模式们[i];
      if (!模式 || 模式.id === undefined || 模式.id === null || 模式.id === '') continue;
      if (模式.id === 'none') continue;
      var 名 = typeof 模式.名 === 'string' && 模式.名 ? 模式.名 : String(模式.id);
      if (模式.id === 'pokemon') {
        加组合(表, 'pokemon', 'pokemon', 名 + '专用', Pokemon模板, 名, null);
        continue;
      }
      加组合(表, 'normal', 模式.id, '普通卡＋' + 名, 普通模板, 名, null);
      加组合(表, 'galgame', 模式.id, 'Galgame＋' + 名, Galgame模板, 名, null);
    }

    /* 正式内置「通用战斗」默认世界（2026-11-25）：玩法 id 固定 generic。
       未来若 模式选择 重新登记 generic，以模式目录为准，不重复加。 */
    var 已有通用模式 = 模式们.some(function (模式) { return 模式 && 模式.id === 'generic'; });
    if (!已有通用模式) {
      加组合(表, 'normal', 'generic', '普通卡＋通用战斗', 普通模板, '通用战斗（默认世界）', null);
      加组合(表, 'galgame', 'generic', 'Galgame＋通用战斗', Galgame模板, '通用战斗（默认世界）', null);
    }

    var 名计数 = Object.create(null);
    分析.候选.forEach(function (项) {
      if (!项.可用于.some(function (呈现) { return 呈现 === 'normal' || 呈现 === 'galgame'; })) return;
      名计数[项.名] = (名计数[项.名] || 0) + 1;
    });
    分析.候选.forEach(function (项) {
      if (!项.可用于.some(function (呈现) { return 呈现 === 'normal' || 呈现 === 'galgame'; })) return;
      var 标签 = 项.名;
      if (名计数[项.名] > 1) {
        标签 += '（' + (项.来源 !== '当前' ? 项.来源名 : 'ID ' + 项.键) + '）';
      }
      var 玩法 = 'custom:' + 项.id;
      if (项.可用于.indexOf('normal') >= 0) {
        加组合(表, 'normal', 玩法, '普通卡＋' + 标签, 普通模板, 标签, 项);
      }
      if (项.可用于.indexOf('galgame') >= 0) {
        加组合(表, 'galgame', 玩法, 'Galgame＋' + 标签, Galgame模板, 标签, 项);
      }
    });

    return {表: 表, 候选: 分析.候选, 排除: 分析.排除, 来源: 分析.来源};
  }

  function 找自定义(分析, 玩法) {
    if (typeof 玩法 !== 'string' || 玩法.indexOf('custom:') !== 0) return null;
    var id = 玩法.slice('custom:'.length);
    if (!id) return null;
    for (var i = 0; i < 分析.候选.length; i += 1) {
      if (分析.候选[i].键 === id) return {类型: '候选', 项: 分析.候选[i]};
    }
    for (var j = 0; j < 分析.排除.length; j += 1) {
      if (分析.排除[j].键 === id) return {类型: '排除', 项: 分析.排除[j]};
    }
    return null;
  }

  function 校验(值, 来源) {
    if (!值 || typeof 值 !== 'object' || 是数组(值)) {
      return {ok: false, 错误: '请选择作品的呈现方式、玩法和模板'};
    }
    var 分析 = 生成表(来源);
    for (var i = 0; i < 分析.表.length; i += 1) {
      var 项 = 分析.表[i];
      if (项.呈现 !== 值.呈现 || 项.玩法 !== 值.玩法) continue;
      if (项.模板.indexOf(值.模板) < 0) {
        return {ok: false, 错误: '所选模板不适用于这个作品组合'};
      }
      return {
        ok: true,
        配置: {版本: 1, 呈现: 项.呈现, 玩法: 项.玩法, 模板: 值.模板},
        组合: 复制组合(项)
      };
    }

    var 找 = 找自定义(分析, 值.玩法);
    if (找 && 值.呈现 === 'pokemon') {
      return {
        ok: false,
        错误: '宝可梦专用只使用内置战斗包，不能选自定义包',
        原ID: 值.玩法.slice('custom:'.length)
      };
    }
    if (找) {
      var 原ID = 值.玩法.slice('custom:'.length);
      if (找.类型 === '排除') {
        return {
          ok: false,
          错误: '自定义规则包「' + 原ID + '」当前不可用：' + 找.项.原因,
          原ID: 原ID,
          原因: 找.项.原因
        };
      }
      var 包项 = 找.项;
      if (包项.可用于.indexOf(值.呈现) < 0) {
        var 呈现名 = 值.呈现 === 'galgame' ? 'Galgame' :
          (值.呈现 === 'pokemon' ? '宝可梦专用' : '普通聊天');
        return {
          ok: false,
          错误: '自定义规则包「' + 原ID + '」不适用于' + 呈现名,
          原ID: 原ID,
          可用呈现: 包项.可用于.slice()
        };
      }
      return {ok: false, 错误: '所选模板不适用于这个作品组合'};
    }

    if (typeof 值.玩法 === 'string' && 值.玩法.indexOf('custom:') === 0) {
      var 缺ID = 值.玩法.slice('custom:'.length);
      return {
        ok: false,
        错误: '本卡已找不到自定义规则包「' + 缺ID + '」，请重新选择玩法',
        原ID: 缺ID
      };
    }
    if (值.玩法 === 'pokemon') {
      return {ok: false, 错误: '该呈现方式与玩法不能组合；宝可梦需要使用专用呈现'};
    }
    return {ok: false, 错误: '请重新选择与玩法匹配的界面模板'};
  }

  function 目录(来源) {
    var 分析 = 生成表(来源);
    return {
      组合: 分析.表.map(复制组合),
      候选: 分析.候选.map(公开包),
      排除: 分析.排除.map(公开排除)
    };
  }

  function 取包(玩法, 来源) {
    var 分析 = 收集候选(来源);
    var 找 = 找自定义(分析, 玩法);
    if (!找 || 找.类型 !== '候选') return null;
    var 项 = 找.项;
    return {
      id: 项.id,
      名: 项.名,
      版本: 项.版本,
      基于: 项.基于,
      来源: 项.来源,
      来源名: 项.来源名,
      可用于: 项.可用于.slice(),
      包: 项.包,
      记录: 项.记录
    };
  }

  return Object.freeze({
    全部: function (来源) { return 生成表(来源).表.map(复制组合); },
    目录: 目录,
    校验: 校验,
    包: 取包,
    来源: 规范来源
  });
}());
