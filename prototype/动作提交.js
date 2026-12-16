/* 玩家动作事务：函数可序列化，宿主返回值由调用方按实际 SDK 判定。 */
(function (根) {
  'use strict';
  /** 以当前合法项仲裁输入；模糊匹配只提示，不自动执行。返回 {好,动作|因}。 */
  function 识别动作(文本, 合法项, 匹配器, 选项) {
    var 原始 = String(文本 || '').normalize('NFKC').trim();
    var t = 原始;
    var 名 = String(选项 && 选项.出战名 || '');
    if (名 && t.indexOf(名) === 0 && /^[，,、：:\s]/.test(t.slice(名.length)))
      t = t.slice(名.length).replace(/^[，,、：:\s]+/, '').trim();
    // 句末停顿不改变动作。问号、引号和否定词留给下面的保护分支。
    t = t.replace(/[，,、；;：:。！!．.]+$/, '').trim();
    if (!t) return { 好: false, 因: '请先选择技能或道具，或输入明确动作' };
    // 否定、选择问句及条件句均要求玩家明确选择，保留原始分句。
    if (/不要|别(?:再)?(?:用|使|施|释|放|打|发动|进行|开启)|不用|不许|不想|不是|如果|假如|是否|能否|能不能|可不可以|还是|或者|或是|要么|(?:吗|么|怎么样|如何)(?:[，,。！!？?]|$)|[?？]/.test(原始) || /[“”「」『』"']/.test(原始))
      return { 好: false, 因: '动作含否定、询问或引述，请明确选择本轮动作' };
    if (选项 && 选项.宝可梦 && !(合法项 || []).some(function(x){return x.名===t;})) {
      // 仅剥可识别的指令前缀；后续依旧要求整句匹配本轮合法招式。
      var 指令头 = /^(?:那(?:么)?就(?:先)?|就先|趁现在|呈现在|现在|赶快|快点|快|立刻|马上|请|先)(?:[，,、：:]\s*|\s*)/;
      var 施放头 = /^(?:改用|继续|去吧|使用|使出|施展|施放|释放|发动|用)(?:[，,、：:]\s*|\s*)/;
      var 原 = t;
      t = t.replace(指令头,'');
      var 称呼 = [名, String(选项.昵称 || '')].filter(Boolean).sort(function(a,b){return b.length-a.length;});
      var 呼 = 称呼.find(function(n){
        if (!t.startsWith(n)) return false;
        var 余 = t.slice(n.length);
        return /^[，,、：:\s]/.test(余) || 指令头.test(余) || 施放头.test(余);
      });
      if(呼)t=t.slice(呼.length).replace(/^[，,、：:\s]+/,'');
      t=t.replace(指令头,'').trim();
      if(!t || /不要|别用|不用|不许|没有|["“”「」『』]/.test(原)) t=原;
      else{
        var 完整=function(s){return (合法项 || []).some(function(x){return x.名===s;});};
        if(/[吧了]$/.test(t) && !完整(t))t=t.slice(0,-1);
        var 短=t.replace(施放头,'').trim();
        if(完整(短))t=短;
      }
    }
    var M = 匹配器 || (typeof 招式匹配 !== 'undefined' ? 招式匹配 : null);
    if (!M || typeof M.匹配 !== 'function') return { 好: false, 因: '动作识别模块未加载，请点选动作' };
    var 项 = 合法项 || [];
    var 命中 = 项.filter(function (x) {
      var n = String(x.名 || '');
      if (!n) return false;
      var 连喊 = t.length > n.length && t.length % n.length === 0 && t === n.repeat(t.length / n.length);
      return t === n || 连喊 || ['用', '使用', '施放', '释放', '发动', '服用', '吃'].some(function (v) {
        return ['我', '我要', '我想', ''].some(function (p) {
          return ['', '打他', '打它', '攻击他', '攻击它', '攻击对方', '攻击敌方', '攻击对手', '攻击'].some(function (尾) { return t === p + v + n + 尾; });
        });
      });
    });
    var 候选词=t.replace(/吧$/,'').replace(/^打/,'');
    var 匹 = M.匹配(候选词, 项.map(function (x) { return x.名; }));
    if(!匹.否定 && 命中.some(function(x){return x.歧义;}))
      return {好:false,需澄清:true,因:'同名招式，请说明原招或槽位'};
    if (命中.length === 1 && !匹.否定) return { 好: true, 动作: 命中[0].动作 };
    var 命令 = /^(?:我想|我要|我|请|现在)?(?:改用|这次用|使用|施放|释放|发动|服用|投掷|抛出|丢出|吃|用).+/.test(t);
    var 建议们 = 匹.否定 ? [] : (匹.候选 || []).filter(function (x) { return !x.否定 && (x.类 === '错字' || x.类 === '换位' || 候选词!==t && x.类==='精确' && x.名===候选词); }).map(function (x) { return x.名; });
    return {
      好: false,
      需澄清: !匹.否定 && (命中.length > 1 || 命令 || 建议们.length > 0),
      建议们: 建议们,
      因: 命中.length > 1 ? '动作有歧义，请点选技能或道具' : '未识别到当前可用动作，请点选技能或道具'
    };
  }
  /** 创建页面动作事务。依赖：会话/结算/保存/准备/发送/完成；失败阶段保留同轮结果供同请求重试。
      额外可选依赖：核对停止/取消当前生成/清理取消/发送超时毫秒。
      忙时只承接一个后续动作；新动作替代旧排队，等当前处理释放后只发送一次。 */
  function 创建(依赖) {
    var 忙 = false, 待 = null, 待承接 = null, 提交号 = 0, 当前请求 = null, 停止待办 = false;
    var 接管中 = null, 接管代 = 0;
    function 发超时() { var n = Number(依赖.发送超时毫秒); return Number.isFinite(n) && n > 0 ? n : 20000; }
    function 带超时(工作, 毫秒) {
      if (!Number.isFinite(毫秒) || 毫秒 <= 0) return Promise.resolve(工作);
      var 计 = null;
      var 限 = new Promise(function (_, 拒) {
        计 = setTimeout(function () { var e = Error('发送超时，宿主未在限时内返回'); e.超时 = true; e.未发送 = false; 拒(e); }, 毫秒);
      });
      return Promise.race([Promise.resolve(工作), 限]).finally(function () { if (计) clearTimeout(计); });
    }
    function 释放排队(q, 值) { if (q && typeof q.解 === 'function') { var 解 = q.解; q.解 = null; 解(值); } }
    function 登记承接(请求, 号, 会话) {
      var 旧 = 待承接; 待承接 = null;
      if (旧) 释放排队(旧, { 好: false, 阶段: '已被替代', 已取消: true, 过期: true, 因: '后续动作已替代本次排队' });
      return new Promise(function (解, 拒) { 待承接 = { 请求: 请求, 号: 号, 会话: 会话, 解: 解, 拒: 拒 }; });
    }
    function 回调形状(本) {
      var 请求 = Object.assign({}, 本 && 本.请求 || {});
      if (请求.原话 == null && 本 && 本.演出 != null) 请求.原话 = String(本.演出);
      return Object.assign({}, 本, { 请求: 请求 });
    }
    function 解开中断(本) {
      if (!本 || typeof 本.中断解 !== 'function') return;
      var 解 = 本.中断解; 本.中断解 = null;
      try { 解({ 中断: true, 被接管: true }); } catch (_) {}
    }
    /* 新输入接管：先让宿主取消旧生成，再由桥决定“保留已确认”还是“回滚本事务”。
       旧发送 Promise 只被解开本地等待，不再决定玩家下一轮。 */
    function 启动接管(旧, 请求, 号, 会话, q) {
      if (!旧 || !旧.已存 || !依赖.接管) return false;
      if (接管中) {
        if (接管中.旧 === 旧) { 接管中.请求 = 请求; 接管中.号 = 号; 接管中.队列 = q; }
        return true;
      }
      var 票 = { 代: ++接管代, 旧: 旧, 请求: 请求, 号: 号, 会话: 会话, 队列: q, 重试: 0 };
      接管中 = 票;
      /* 先让旧 action 事务失去发送等待和写权限；桥随后负责宿主停止/回滚/保留。 */
      旧.被接管 = true;
      解开中断(旧);
      Promise.resolve().then(async function () {
        var 结果 = null;
        try {
          for (var i = 0; i < 4 && 接管中 === 票; i++) {
            if (await 依赖.会话() !== 会话) { 结果 = { 好: false, 因: '会话已改变' }; break; }
            结果 = await 依赖.接管(旧, 票.请求);
            if (结果 && 结果.等待宿主) {
              票.重试 = i + 1;
              await new Promise(function (r) { setTimeout(r, 300); });
              continue;
            }
            break;
          }
        } catch (e) { 结果 = { 好: false, 因: String(e && e.message || e) }; }
        if (接管中 !== 票) return;
        var 成功 = !!(结果 && (结果.已回滚 || 结果.已确认 || 结果.已保留已确认 || 结果.保留 || 结果.无需接管 || 结果.就绪 === true));
        if (成功 && 待 === 旧) 待 = null;
        /* 只有接管真的结束（回滚/保留/宿主明确无法停止）才解开旧等待，
           避免“宿主还在生成”时把新输入抢先发出去。 */
        if (成功 || (结果 && !结果.等待宿主)) {
          解开中断(旧);
          if (!成功 && 票.队列) {
            if (待承接 === 票.队列) 待承接 = null;
            释放排队(票.队列, { 好: false, 阶段: '接续失败', 已保存: !!(旧 && 旧.已存),
              新输入已保留: true, 因: 结果.因 || '旧选择接续未完成；新输入已保留' });
          }
        } else if (结果 && 结果.等待宿主) {
          解开中断(旧);
          if (票.队列) {
            if (待承接 === 票.队列) 待承接 = null;
            释放排队(票.队列, { 好: false, 阶段: '等待宿主', 已保存: !!(旧 && 旧.已存),
              新输入已保留: true, 等待宿主: true, 因: 结果.因 || '宿主仍在结束上一次生成；新输入已保留' });
          }
        }
        接管中 = null;
        if (!忙) 排空();
        else Promise.resolve().then(function () { if (!忙) 排空(); });
      });
      return true;
    }
    function 排空() {
      if (忙 || 接管中) return;
      if (待 && 待.等待宿主) return;
      if (停止待办) { 停止待办 = false; Promise.resolve().then(function () { return 停止(); }); return; }
      if (!待承接) return;
      var q = 待承接; 待承接 = null;
      var 锁 = {}; 忙 = 锁;
      Promise.resolve().then(function () { return 提交一次(q.请求, q.号, q.会话, 锁).then(q.解, q.拒); });
    }
    async function 清理待() {
      if (!待) return { 好: true };
      var 本 = 待;
      if (依赖.清理取消) {
        try { var 清 = await 依赖.清理取消(回调形状(本)); if (清 && 清.好 === false) return 清; }
        catch (e) { return { 好: false, 因: String(e.message || e) }; }
      }
      待 = null;
      return { 好: true };
    }
    async function 提交一次(请求, 号, 期望会话, 预锁) {
      if (!预锁 && 忙) return { 好: false, 阶段: '忙' };
      var 本锁 = 预锁 || {};
      忙 = 本锁;
      当前请求 = 请求;
      try {
        var 会话 = await 依赖.会话();
        if (期望会话 && 会话 !== 期望会话) return { 好: false, 阶段: '会话已改变', 因: '排队动作所属会话已关闭，未发送' };
        if (待 && 待.会话 !== 会话) 待 = null;
        var 本 = 待;
        if (本 && 本.发送不确定) {
          if (本.已存 && 本.明确未发送) return { 好: false, 阶段: '已保存未发送', 已保存: true, 明确未发送: true, 可重试发送: true, 可回滚: true, 因: '上一选择已保存但宿主明确未接收；新输入可直接发送，旧选择不会阻止下一轮。' };
          if (本.已存) return { 好: false, 阶段: '已保存待核对', 已保存: true, 发送不确定: true, 可回滚: true, 可接管: true, 因: '上一选择已保存；新输入会自动接管，不需要核对历史。' };
          if (!依赖.核对停止) return { 好: false, 阶段: '发送待核对', 因: '本轮已保存；消息可能已经发出。请查看消息并使用宿主重新生成，勿重复发送本轮动作。' };
          if (依赖.取消当前生成) { try { await 依赖.取消当前生成(回调形状(本), 8000); } catch (_) {} }
          var 停 = await 依赖.核对停止(回调形状(本));
          if (!停 || 停.停止 !== true) return { 好: false, 阶段: '发送待核对', 因: (停 && 停.因) || '仍无法确认上一轮是否已发送；请稍后再核对' };
          var 清本 = await 清理待();
          if (清本 && 清本.好 === false) return { 好: false, 阶段: '清理待重试', 因: String(清本.因 || '历史取消标记未写入') };
          // 旧尝试已按现有取消合同收尾；旧请求本体不复用。复核同会话后，
          // 把本次已接纳的新请求作为新尝试继续提交一次；同文本重提也生成新尝试。
          if ((await 依赖.会话()) !== 会话) return { 好: false, 阶段: '会话已改变', 因: '排队动作所属会话已关闭，未发送' };
          本 = null;
        }
        if (本 && JSON.stringify(本.请求) !== JSON.stringify(请求)) return { 好: false, 阶段: '待提交', 因: '上一动作尚未提交完成，请恢复原输入和选择后重试' };
        if (!本) {
          本 = { id: 'act:' + Date.now().toString(36) + ':' + 号, 会话: 会话, 请求: 请求, 已存: false };
          本.结果 = await 依赖.结算(请求);
          if (!本.结果 || 本.结果.好 === false) return { 好: false, 阶段: '判断', 因: 本.结果 && 本.结果.因 };
          待 = 本;
        }
        async function 同会话() { return (await 依赖.会话()) === 本.会话 && 待 === 本; }
        if (!(await 同会话())) { 待 = null; return { 好: false, 阶段: '会话改变' }; }
        if (!本.已存) {
          try { await 依赖.保存(本.结果, 本.会话); 本.已存 = true; }
          catch (e) { return { 好: false, 阶段: '保存', 因: String(e.message || e) }; }
        }
        if (!(await 同会话())) { 待 = null; return { 好: false, 阶段: '会话改变' }; }
        if (本.演出 == null) 本.演出 = await 依赖.准备(本.结果, 本.请求);
        if (!(await 同会话())) { 待 = null; return { 好: false, 阶段: '会话改变' }; }
        var 中断 = null;
        try {
          中断 = new Promise(function (解) { 本.中断解 = 解; });
          本.中断 = 中断; 本.发送中 = true;
          var 发 = await 带超时(Promise.race([Promise.resolve(依赖.发送(本.演出, 本.会话)), 中断]), 发超时());
          if (发 && 发.中断 === true) return { 好: false, 阶段: '已被接管', 已保存: !!本.已存, 被接管: true, 因: '新输入已接管；旧发送不再决定下一轮' };
          if (本.被接管 || 待 !== 本) return { 好: false, 阶段: '已被接管', 已保存: !!本.已存, 被接管: true, 因: '新输入已接管；旧发送不再写入' };
          if (发 === false) {
            if (本.已存) {
              本.发送不确定 = true; 本.明确未发送 = true;
              return { 好: false, 阶段: '已保存未发送', 已保存: true, 明确未发送: true, 可重试发送: true, 可回滚: true, 因: '选择已保存；宿主明确拒绝本轮消息。新输入仍可直接发送。' };
            }
            return { 好: false, 阶段: '发送', 因: '宿主明确拒绝提交，可重试同轮' };
          }
          if (发 !== true) throw new Error('发送回执不完整');
        } catch (e) {
          if (本.被接管) return { 好: false, 阶段: '已被接管', 已保存: !!本.已存, 被接管: true, 因: '新输入已接管；旧发送不再写入' };
          if (e && e.未发送 === true) {
            if (本.已存) {
              本.发送不确定 = true; 本.明确未发送 = true;
              return { 好: false, 阶段: '已保存未发送', 已保存: true, 明确未发送: true, 可重试发送: true, 可回滚: true, 因: '选择已保存；宿主明确未接收本轮消息。新输入仍可直接发送。' };
            }
            return { 好: false, 阶段: '发送', 因: String(e.message || e) };
          }
          /* 保存已经成功时，发送超时/异常只说明“接收凭据未返回”，
             不等于“动作未提交”。这里不清待、不取消生成、不写取消标记；
             新输入会由上层接管，旧回包不再有写权限。 */
          if (本.已存) {
            本.发送不确定 = true;
            return { 好: false, 阶段: '已保存待核对', 已保存: true, 发送不确定: true, 可回滚: true, 因: '选择已保存；宿主未返回接收凭据。新输入会自动接管，不需要查看历史。' };
          }
          if (e && e.超时 && 依赖.核对停止) {
            if (依赖.取消当前生成) { try { await 依赖.取消当前生成(回调形状(本), 8000); } catch (_) {} }
            var 停2 = await 依赖.核对停止(回调形状(本)).catch(function () { return null; });
            if (停2 && 停2.停止 === true) {
              var 清2 = await 清理待();
              if (清2 && 清2.好 === false) return { 好: false, 阶段: '清理待重试', 因: '发送超时；取消标记尚未写入：' + String(清2.因 || '') };
              return { 好: false, 阶段: '已取消', 已取消: true, 因: '发送超时，本次未保存任何行动；可以修改后重新提交' };
            }
          }
          本.发送不确定 = true;
          return { 好: false, 阶段: '发送待核对', 因: '本轮未保存；发送结果待核对。新输入可直接接管。' };
        } finally {
          本.发送中 = false;
          if (本.中断 === 中断) 本.中断 = null;
          if (本.中断解) 本.中断解 = null;
        }
        if (!(await 同会话())) { 待 = null; return { 好: false, 阶段: '会话改变' }; }
        if (本.被接管) return { 好: false, 阶段: '已被接管', 已保存: !!本.已存, 被接管: true, 因: '新输入已接管；旧发送不再写入' };
        待 = null;
        if (依赖.完成) await 依赖.完成(本.结果, 本.请求);
        return { 好: true, 阶段: '完成', 结果: 本.结果 };
      } catch (e) { return { 好: false, 阶段: '异常', 因: String(e.message || e) }; }
      finally { if (当前请求 === 请求) 当前请求 = null; if (忙 === 本锁) 忙 = false; 排空(); }
    }
    async function 提交(请求) {
      var 号 = ++提交号;
      /* 已经保存、还没被宿主确认的旧选择：新输入先接管一次。
         回滚/保留由桥用上次确认快照判断；这里不要求玩家核对历史。 */
      if (!忙 && 待 && 待.已存 && !待.已确认 && 依赖.接管) {
        待.等待宿主 = false;
        var 接管 = null;
        try { 接管 = await 依赖.接管(待, 请求); }
        catch (e) { 接管 = { 好: false, 因: String(e && e.message || e) }; }
        if (接管 && (接管.已回滚 || 接管.已确认 || 接管.已保留已确认 || 接管.保留)) {
          if (待 && (待 === 接管.事务 || !接管.事务)) 待 = null;
        } else if (接管 && 接管.等待宿主) {
          if (待) 待.等待宿主 = true;
          return { 好: false, 阶段: '等待宿主', 已保存: true, 新输入已保留: true, 等待宿主: true, 因: 接管.因 || '宿主仍在结束上一次生成；新输入已保留' };
        }
      }
      if (忙) {
        if (当前请求 && JSON.stringify(当前请求) === JSON.stringify(请求) && !(待 && 待.发送中)) return { 好: false, 阶段: '重复', 因: '相同动作正在提交，未重复发送' };
        var 会话 = await 依赖.会话();
        var 承诺 = 登记承接(请求, 号, 会话);
        if (待 && 待.已存 && 待.发送中 && !接管中) 启动接管(待, 请求, 号, 会话, 待承接);
        if (!忙 && !接管中) 排空();
        return await 承诺;
      }
      return await 提交一次(请求, 号);
    }
    async function 确认演出() {
      if (忙 || !待 || !待.发送不确定) return { 好:false, 因:'没有待核对的发送' };
      var 本 = 待;
      if (await 依赖.会话() !== 本.会话 || 待 !== 本) return { 好:false, 因:'会话已改变' };
      待 = null;
      if (依赖.完成) await 依赖.完成(本.结果,本.请求);
      return { 好:true, 阶段:'人工确认演出', 结果:本.结果 };
    }
    async function 停止() {
      if (忙) {
        停止待办 = true;
        if (依赖.取消当前生成 && 待) { try { await 依赖.取消当前生成(回调形状(待), 8000); } catch (e) {} }
        if (!忙) 排空();
        return { 好: true, 阶段: '停止排队', 已停止: false, 已收到: false, 因: '已收到停止请求，正在结束本次处理' };
      }
      var 本锁 = {}; 忙 = 本锁;
      try {
        var 本 = 待;
        if (!本) { 停止待办 = false; return { 好: true, 阶段: '无待提交', 已停止: true }; }
        if (本.已存) { 停止待办 = false; return { 好: false, 阶段: '已保存待核对', 已保存: true, 发送不确定: !!本.发送不确定, 可回滚: true, 可接管: true, 因: '动作已保存；停止/取消不会把它当作未提交。新输入可直接接管。' }; }
        if (!依赖.核对停止) return { 好: false, 阶段: '停止', 因: '当前入口未配置停止核对' };
        if (依赖.取消当前生成) { try { await 依赖.取消当前生成(回调形状(本), 8000); } catch (e) {} }
        var 停 = await 依赖.核对停止(回调形状(本)).catch(function (e) { return { 停止: false, 因: String(e.message || e) }; });
        if (!停 || 停.停止 !== true) return { 好: false, 阶段: '停止', 因: (停 && 停.因) || '无法确认本次生成已结束' };
        var 清 = await 清理待();
        if (清 && 清.好 === false) return { 好: false, 阶段: '清理待重试', 因: String(清.因 || '取消标记未写入') };
        return { 好: true, 阶段: '已停止', 已停止: true, 已收到: 停.收到 !== false };
      } finally {
        if (忙 === 本锁) 忙 = false;
        排空();
      }
    }
    return { 提交: 提交, 确认演出: 确认演出, 停止: 停止,
      中断发送: function () { var 本 = 待; 本 && (本.被接管 = true); 解开中断(本); return !!(本 && 本.发送中); },
      状态: function () { return { 忙: !!忙, 待: 待, 排队: !!待承接, 接管中: !!接管中, 停止待办: !!停止待办,
        可输入: true, 可提交: true, 发送中: !!(待 && 待.发送中), 旧发送中断: !!(待 && 待.被接管) }; },
      清除: function () { 待 = null; if (待承接) 释放排队(待承接, { 好: false, 阶段: '已清除', 已取消: true, 因: '事务已清除，排队动作未发送' }); 待承接 = null; 停止待办 = false; 接管中 = null; } };
  }
  /** 正式S/候选C/演出r。依赖负责真实结算、批量保存与消息快照；本函数不计算战斗。 */
  function 创建可重演(依赖) {
    var 忙=false, 草=null, 系统随机=Math.random, 发送在途=null, 核对任务=null;
    var 待承接=null, 提交号=0, 当前请求=null, 停止待办=false, 清理任务=null, 清理任务ID='';
    var 接管中=null, 接管代=0, 尝试代=0;
    function copy(x){return JSON.parse(JSON.stringify(x));}
    /* 中断 Promise / 中断解回调 / 发送中 只属于本次内存事务，不写草稿。 */
    function 运行期字段(x,k,v){try{Object.defineProperty(x,k,{value:v,writable:true,configurable:true,enumerable:false});}catch(e){x[k]=v;}}
    function 可持久(x){
      var z=copy(x);
      ['中断','中断解','发送中','发送已结算','发送结算结果','发送结算错误','已见生成'].forEach(function(k){delete z[k];});
      return z;
    }
    function 外观键(){var x=草;return x?JSON.stringify([x.id,x.C && x.C.id,x.r && x.r.id,x.阶段,x.r && x.r.阶段,x.r && x.r.原因]):'';}
    function 行动键(x){var o={};Object.keys(x || {}).sort().forEach(function(k){if(!['原话','选择','按钮选择','信号消息'].includes(k))o[k]=x[k];});return JSON.stringify(o);}
    function 验(x){
      if(!x || x.version!==1 || typeof x.id!=='string' || !x.id || typeof x.会话!=='string' || !x.S || !Array.isArray(x.随机带) || !Number.isInteger(x.行动版本) || !Number.isInteger(x.尝试版本))throw Error('回合草稿格式无效');
      if(x.C && (!x.C.id || !x.C.数据 || !x.C.请求))throw Error('行动候选格式无效');
      if(x.r && (!x.r.id || x.r.候选ID!==(x.C && x.C.id) || !Array.isArray(x.r.基线) || ((x.r.仅澄清===true || x.r.意图种类==='换人' || x.r.意图种类==='宝可梦行动') && x.r.类型!=='意图') || (x.r.意图种类==='宝可梦行动' && (!x.r.行动线索 || typeof x.r.行动线索!=='object' || !Array.isArray(x.r.行动线索.候选))) || (!x.C && x.r.仅澄清!==true && x.r.意图种类!=='换人' && x.r.意图种类!=='宝可梦行动')))throw Error('演出尝试与候选不一致');
      if(!Number.isInteger(x.随机种子) || x.随机种子<=0 || !Number.isInteger(x.随机状态) || x.随机状态<=0 || x.随机带.some(function(n){return !Number.isFinite(n)||n<0||n>=1;}))throw Error('回合随机状态无效');
      return x;
    }
    async function 同会话(x){if(await 依赖.会话()!==x.会话 || 草!==x)throw Error('会话或回合草稿已改变');}
    function 已核对发送结果(f){return 草 && 草!==f.草?{好:false,阶段:'旧发送已核对',过期:true}:f.结果;}
    async function 存(x,新值){await 同会话(x);await 依赖.保存草稿(可持久(新值 || x),新值?可持久(x):undefined);await 同会话(x);}
    // Only attempt metadata changes after send; S/C/r identity stays fixed.
    // Native SDK receipts identify the admitted user and must survive refresh.
    async function 存发送后(x){if(依赖.保存尝试){await 同会话(x);await 依赖.保存尝试(可持久(x));await 同会话(x);}else if(x.阶段==='明确未发送' && (!依赖.可保存尝试 || await 依赖.可保存尝试()))await 存(x);}
    function 发送超时毫秒(){var n=Number(依赖.发送超时毫秒);return Number.isFinite(n)&&n>0?n:20000;}
    function 停止超时毫秒(){var n=Number(依赖.停止超时毫秒);return Number.isFinite(n)&&n>0?n:8000;}
    function 带超时(工作,毫秒,话){
      if(!Number.isFinite(毫秒)||毫秒<=0)return Promise.resolve(工作);
      var 计=null;
      var 限=new Promise(function(_,拒){计=setTimeout(function(){var e=Error(话||'操作超时');e.超时=true;拒(e);},毫秒);});
      return Promise.race([Promise.resolve(工作),限]).finally(function(){if(计)clearTimeout(计);});
    }
    function 释放排队(q,值){if(q&&typeof q.解==='function'){var 解=q.解;q.解=null;解(值);}}
    function 登记承接(请求,号,会话){
      var 旧=待承接;待承接=null;
      if(旧)释放排队(旧,{好:false,阶段:'已被替代',已取消:true,过期:true,因:'后续动作已替代本次排队'});
      return new Promise(function(解,拒){待承接={请求:请求,号:号,会话:会话,解:解,拒:拒};});
    }
    function 排空(){
      if(忙||接管中)return;
      if(停止待办){停止待办=false;Promise.resolve().then(function(){return 停止();});return;}
      if(!待承接)return;
      var q=待承接;待承接=null;
      var 锁={};忙=锁;
      Promise.resolve().then(function(){return 提交一次(q.请求,q.号,q.会话,锁).then(q.解,q.拒);});
    }
    function 解开中断(x){
      if(!x || typeof x.中断解!=='function')return;
      var 解=x.中断解;x.中断解=null;
      try{解({中断:true,被接管:true});}catch(e){}
    }
    /* 只把“本次发送 Promise 已结算 / 确实观察到本尝试的生成活跃”作为旧回合
       可安全取消的原生证据；同会话 active=false 本身不等于旧 chat.send 已结束。
       这两个标记只留在内存，不写入草稿（non-enumerable，JSON 不会带出）。 */
    function 记发送结算(x,结果,错误){
      if(!x)return;
      try{Object.defineProperty(x,'发送已结算',{value:true,writable:true,configurable:true,enumerable:false});}catch(e){x.发送已结算=true;}
      try{Object.defineProperty(x,'发送结算结果',{value:结果,writable:true,configurable:true,enumerable:false});}catch(e){x.发送结算结果=结果;}
      if(错误!=null){
        try{Object.defineProperty(x,'发送结算错误',{value:错误,writable:true,configurable:true,enumerable:false});}catch(e){x.发送结算错误=错误;}
      }
    }
    function 记已见生成(x){
      if(!x)return;
      try{Object.defineProperty(x,'已见生成',{value:true,writable:true,configurable:true,enumerable:false});}catch(e){x.已见生成=true;}
    }
    /* 本地等待超时后到达的 accepted 回执：只补记“已送达”，不写 r.回执。
       原因：r.回执 一旦存在，本尝试消息 会改走回执身份匹配；本机实测消息没有非空
       turnId 时，该支路要求 messageId 等于助手消息 id，而宿主回执给的是用户消息 id，
       反而会认不出同一条迟到回复。保留 原生轨迹关联 作为迟到归属证据更稳。
       同会话、同草稿、同 r 才写，已送达只落第一次值；是否进下一轮仍由核对按 @@N 严格判定。 */
    async function 记迟到接受(x,flight,r){
      if(!x || !flight || flight.草!==x || 草!==x || !x.r || x.r.id!==flight.尝试)return;
      if(!r || r.accepted!==true || r.conversationId!==x.会话 || typeof r.runId!=='string' || !r.runId || typeof r.messageId!=='string')return;
      if(x.r.已送达!=null)return;
      x.r.已送达=true;
      try{await 存发送后(x);}catch(e){}
      if(依赖.变化)依赖.变化();
    }
    function 旧发送有结算证据(x){return !!(x && (x.发送已结算===true || x.已见生成===true));}
    /* 宝可梦/通用回合共用：新输入先取消旧生成，旧尝试标记取消并失去写权限；
       正式状态从未写入，新行动仍从草稿 S 快照重算。 */
    function 启动接管(旧,请求,号,会话,q){
      if(!旧 || !旧.r || !旧.r.id || !依赖.取消当前生成)return false;
      if(接管中){
        if(接管中.旧===旧){接管中.请求=请求;接管中.号=号;接管中.队列=q;}
        return true;
      }
      var 票={代:++接管代,旧:旧,尝试:旧.r.id,请求:请求,号:号,会话:会话,队列:q};
      接管中=票;
      /* 只先收回旧事务的写权限；正式“取消/停止”标记必须等宿主停止被证明后再写。 */
      旧.被接管=true;
      解开中断(旧);
      Promise.resolve().then(async function(){
        var 停=null,停核=null;
        /* 先记录一次本尝试的生成是否真的活跃；之后停成 active=false 才有
           “从开始到结束”的完整证据，而不是只看到“从未开始”的空闲。
           有发送回执时必须按 runId/generationId 再核对，不能拿别的事务的活跃顶替。 */
        if(typeof 依赖.生成==='function'){
          try{
            var 前回执=旧.r&&旧.r.回执;
            var 前生成=await 带超时(Promise.resolve(依赖.生成()),1000,'生成状态读取超时');
            var 同会话=!!(前生成 && String(前生成.conversationId||'')===String(旧.会话));
            var 同身份=!!(前回执 && 同会话 &&
              (!前回执.runId || String(前生成.runId||'')===String(前回执.runId)) &&
              (!前回执.generationId || String(前生成.generationId||'')===String(前回执.generationId)));
            if(同身份 && 前生成.active===true)记已见生成(旧);
          }catch(e){}
        }
        try{停=await 带超时(Promise.resolve(依赖.取消当前生成(copy(旧),停止超时毫秒())),停止超时毫秒()+1000,'停止调用超时');}
        catch(e){停={好:false,超时:true,因:String(e&&e.message||e)};}
        try{if(依赖.核对停止)停核=await 带超时(Promise.resolve(依赖.核对停止(copy(旧))),1500,'停止核对超时');}catch(e){停核=null;}
        var 停命中=!!(停&&停.好===true&&停.已停止===true);
        if(停命中)记已见生成(旧);
        var 停核命中=!!(停核&&停核.停止===true);
        /* active=false / 核对停止只说明此刻空闲；要么停止调用确实命中了
           本尝试的活跃生成，要么旧发送已结算或已见生成，才允许释放新动作。 */
        var 已停=!!(停命中 ||
          (停&&停.好===true&&停.已停止===false&&(停.空闲===true||停.无活跃===true)&&旧发送有结算证据(旧)) ||
          (停核命中&&旧发送有结算证据(旧)));
        var 收到=!!((停核&&停核.收到===true)||(旧.r&&旧.r.回执&&旧.r.回执.accepted===true));
        if(!已停){
          if(票.队列){
            if(待承接===票.队列)待承接=null;
            释放排队(票.队列,{好:false,阶段:'等待宿主',已保存:false,新输入已保留:true,等待宿主:true,
              因:(停&&停.因)||(停核&&停核.因)||'同会话 active=false 不能证明旧 chat.send 已结束；新输入已保留'});
          }
          接管中=null;if(!忙)排空();
          return;
        }
        if(旧.r && 旧.r.id===票.尝试){
          旧.r.停止=true;旧.r.阶段='取消';旧.r.原因='新输入接管';
          旧.r.清理=旧.r.清理==='完成'?'完成':'待';
          旧.r.已送达=收到;旧.r.代=++尝试代;旧.r.被接管=true;
          旧.阶段=收到?'可重演':'明确未发送';旧.被接管=true;
          try{await 存发送后(旧);}catch(e){}
          if(收到){try{await 清理取消尝试(旧,'新输入接管');}catch(e){}}
          解开中断(旧);
        }
        接管中=null;
        if(!忙)排空();else Promise.resolve().then(function(){if(!忙)排空();});
      });
      return true;
    }
    function 待手动确认(x){
      return !!(x && x.r && x.r.类型==='结果' && x.r.阶段==='未收尾' && x.r.停止!==true && x.C && !x.C.数据.暂停 && x.r.程序结算!==true);
    }
    async function 清理取消尝试(x,原因){
      if(!x || !x.r)return {好:true};
      var 尝试ID=x.r.id;
      if(x.r.已送达===false){if(x.r.id===尝试ID)x.r.清理='完成';return {好:true,跳过:'未送达'};}
      if(x.r.清理==='完成')return {好:true};
      if(!依赖.清理取消)return {好:true};
      if(清理任务 && 清理任务ID===x.r.id)return await 清理任务;
      var 任务=(async function(){
        try{await 同会话(x);}catch(e){return {好:false,因:String(e.message||e)};}
        if(!x.r || x.r.id!==尝试ID)return {好:false,因:'本轮尝试已改变，旧取消标记不写入'};
        if(x.r.停止!==true && x.r.阶段!=='取消' && x.r.阶段!=='失败')return {好:true};
        var r=await 依赖.清理取消(copy(x));
        try{await 同会话(x);}catch(e){return {好:false,因:String(e.message||e)};}
        if(!x.r || x.r.id!==尝试ID)return {好:false,因:'本轮尝试已改变，旧取消标记不写入'};
        if(r && r.好===false)return r;
        x.r.清理='完成';
        try{await 存(x);}catch(e){}
        return {好:true,结果:r};
      })();
      清理任务=任务;清理任务ID=x.r.id;
      try{return await 任务;}
      catch(e){return {好:false,因:String(e.message||e)};}
      finally{if(清理任务===任务){清理任务=null;清理任务ID='';}}
    }
    async function 建草(){
      var cv=await 依赖.会话(),s=await 依赖.基线();
      if(await 依赖.会话()!==cv)throw Error('会话改变，取消候选');
      var nonce=typeof globalThis.crypto==='object' && typeof globalThis.crypto.randomUUID==='function'?globalThis.crypto.randomUUID():Date.now().toString(36)+'-'+系统随机().toString(36).slice(2)+'-'+系统随机().toString(36).slice(2);
      var seed=typeof globalThis.crypto==='object' && typeof globalThis.crypto.getRandomValues==='function'?globalThis.crypto.getRandomValues(new Uint32Array(1))[0]:Math.floor(系统随机()*4294967296);
      seed=(seed>>>0)||1;
      草={version:1,id:String(s.id)+':draft:'+nonce,会话:cv,S:copy(s),C:null,r:null,准备:{},随机种子:seed,随机状态:seed,随机带:[],行动版本:0,尝试版本:0,阶段:'准备'};
      return 草;
    }
    async function 提交正式(x){
      await 同会话(x);
      if(x.r?.停止===true)throw Error('本轮已停止，不能提交正式结算');
      if(!x.C || x.r.类型!=='结果')throw Error('意图尝试不能正式提交');
      if(x.C.数据.暂停)throw Error('招式换人尚未完成，半轮候选不能正式提交');
      if(x.阶段!=='提交待确认'){x.阶段='提交待确认';await 存(x);}
      // 提交实现必须完整读回同候选，不得因Promise拒绝重新结算/发送。
      await 依赖.提交正式(copy(x));await 同会话(x);
      await 依赖.发布(copy(x));草=null;
      return {好:true,阶段:'已提交',已提交:true};
    }
    async function 核对内部(){
      var x=草;if(!x || !x.r)return {好:false,阶段:x && x.阶段 || '无尝试'};
      var 尝试ID=x.r.id;
      await 同会话(x);
      if(x.阶段==='提交待确认')return 提交正式(x);
      var q=await 依赖.核对演出(copy(x));await 同会话(x);
      if(!x.r || x.r.id!==尝试ID)return {好:false,阶段:x.阶段,过期:true,因:'本轮尝试已改变，旧回执不写入'};
      if(!q)return {好:false,阶段:x.阶段};
      if(q.状态==='完整结果' && x.r.类型==='意图')q=Object.assign({},q,{状态:'意图'});
      // A player stop is terminal for this attempt. A late complete/intent event
      // must not auto-commit the next turn; keep the candidate for explicit retry.
      if(x.r.停止===true && q.状态!=='取消' && q.状态!=='失败')q=Object.assign({},q,{状态:'取消',消息ID:q.消息ID,原因:x.r.原因 || '玩家已停止生成'});
      if(q.状态==='完整结果' && x.r.类型==='结果' && x.C && !x.C.数据.暂停){
        x.r.完成消息=String(q.消息ID || '');x.阶段='提交待确认';await 存(x);return 提交正式(x);
      }
      if(q.状态==='取消' || q.状态==='失败' || q.状态==='未收尾' || q.状态==='意图'){
        var next=q.状态==='意图'?'待意图':'可重演';
        if(q.状态==='意图' && typeof q.本轮剧情时间==='string'){
          var 下一稿=copy(x);
          下一稿.S.原值['剧情_时候']=q.本轮剧情时间;
          下一稿.r.阶段='意图';下一稿.r.意图消息=String(q.消息ID || '');下一稿.阶段=next;
          await 存(x,下一稿);
          x.S=下一稿.S;x.r=下一稿.r;x.阶段=下一稿.阶段;
          return {好:false,阶段:x.阶段};
        }
        if(x.r.阶段===q.状态 && x.阶段===next && (!q.原因 || x.r.原因===String(q.原因)) && (q.状态!=='意图' || x.r.意图消息===String(q.消息ID || '')))return {好:false,阶段:x.阶段};
        x.r.阶段=q.状态;if(q.原因)x.r.原因=String(q.原因);if(q.状态==='意图')x.r.意图消息=String(q.消息ID || '');x.阶段=q.状态==='意图'?'待意图':'可重演';
        if(q.状态==='取消'||q.状态==='失败')x.r.清理='待';
        await 存(x);
        if(q.状态==='取消'||q.状态==='失败'){
          var 清=await 清理取消尝试(x,q.原因 || q.状态);
          if(清 && 清.好===false)return {好:false,阶段:x.阶段,因:'本轮已取消，但历史取消标记未写入：'+String(清.因||'')};
        }
      }
      return {好:false,阶段:x.阶段};
    }
    async function 标记停止(收到,原因){
      var x=草;if(!x || !x.r)throw Error('当前没有进行中的演出');
      x.r.停止=true;
      x.r.阶段='取消';
      x.r.原因=原因 || '玩家停止生成';
      x.r.已送达=收到!==false;
      x.r.清理=x.r.清理==='完成'?'完成':'待';
      x.阶段=收到===false?'明确未发送':'可重演';
      await 存(x);
      var 清=x.r.已送达?await 清理取消尝试(x,x.r.原因):{好:true};
      return {好:true,阶段:x.阶段,已停止:true,已收到:收到!==false,...(清 && 清.好===false?{清理待重试:true,清理因:清.因}:{})};
    }
    async function 停止内部(){
      var x=草;if(!x || !x.r)return {好:false,阶段:x && x.阶段 || '无尝试',因:'当前没有进行中的演出'};
      var 尝试ID=x.r.id;
      await 同会话(x);
      if(x.阶段==='提交待确认')return {好:false,阶段:'提交待确认',因:'本轮已进入正式保存，不能停止或取消；请稍候核对保存结果'};
      if(待手动确认(x))return {好:false,阶段:'未收尾',需人工确认:true,因:'本轮正文已完整返回，只缺确认行；请先「查看本轮结算」确认，或明确放弃后再取消。'};
      if(['可重演','待意图','明确未发送'].includes(x.阶段)){
        if(x.r.停止!==true){x.r.停止=true;x.r.阶段='取消';x.r.原因=x.r.原因 || '玩家停止生成';x.r.清理=x.r.清理==='完成'?'完成':'待';await 存(x);}
        var 清=x.r.已送达===false?{好:true}:await 清理取消尝试(x,x.r.原因 || '玩家停止生成');
        return {好:true,阶段:x.阶段,已停止:true,已收到:true,已解锁:true,...(清 && 清.好===false?{清理待重试:true,清理因:清.因}:{})};
      }
      if(依赖.取消当前生成){try{await 依赖.取消当前生成(copy(x),停止超时毫秒());}catch(e){}}
      await 同会话(x);
      if(x.r?.id!==尝试ID)return {好:false,阶段:x.阶段,因:'停止目标已经改变，本轮输入已保留'};
      var s=依赖.核对停止?await 依赖.核对停止(copy(x)):null;
      if(!s || !s.停止)return {好:false,阶段:x.阶段,因:(s && s.因) || '无法确认本次生成已结束；请刷新消息核对后再发送'};
      if(依赖.可保存尝试 && !await 依赖.可保存尝试())return {好:false,阶段:x.阶段,因:'宿主尚未空闲，停止未确认；本轮输入已保留'};
      await 同会话(x);
      if(x.r?.id!==尝试ID)return {好:false,阶段:x.阶段,因:'停止目标已经改变，本轮输入已保留'};
      return await 标记停止(s.收到!==false,s.原因);
    }
    async function 停止(){
      if(忙){
        停止待办=true;
        var 本草=草;
        if(依赖.取消当前生成 && 本草?.r){try{await 同会话(本草);await 依赖.取消当前生成(copy(本草),停止超时毫秒());}catch(e){}}
        if(!忙)排空();
        return {好:true,阶段:'停止排队',已停止:false,已收到:false,因:'已收到停止请求，正在结束本次处理'};
      }
      var 本锁={};忙=本锁;
      try{return await 停止内部();}
      catch(e){return {好:false,阶段:草 && 草.阶段 || '停止',因:String(e.message || e)};}
      finally{if(忙===本锁)忙=false;if(依赖.变化)依赖.变化();排空();}
    }
    async function 核对(){
      if(核对任务)return await 核对任务;
      var flight=发送在途,并行=!!忙;
      if(并行 && (!flight || flight.锁!==忙 || 草!==flight.草 || !草.r || 草.r.id!==flight.尝试))return {好:false,阶段:'忙'};
      if(!草 || !草.r)return {好:false,阶段:草 && 草.阶段 || '无尝试'};
      var 旧外观=外观键(),本锁=并行?null:{};if(本锁)忙=本锁;
      var task=(async function(){
        var result;try{result=await 核对内部();}catch(e){result={好:false,阶段:草 && 草.阶段 || '核对',因:String(e.message || e),陈旧:!!(e&&e.陈旧),未提交:!!(e&&e.未提交)};}
        if(flight && 发送在途===flight){
          var changed=await 依赖.会话()!==flight.草.会话;
          var terminal=result.已提交 || 草===flight.草 && 草.r && 草.r.id===flight.尝试 && ['可重演','待意图','提交待确认'].includes(草.阶段);
          if(changed || terminal){
            flight.已核对=true;flight.结果=changed?{好:false,阶段:'会话已改变',因:'旧发送结果不会写入新会话'}:result;
            if(changed && 草===flight.草)草=null;
            发送在途=null;if(忙===flight.锁)忙=false;
          }
        }
        return result;
      })();核对任务=task;
      try{return await task;}finally{if(核对任务===task)核对任务=null;if(本锁 && 忙===本锁)忙=false;if(依赖.变化 && 外观键()!==旧外观)依赖.变化();排空();}
    }
    async function 提交一次(请求,号,期望会话,预锁){
      if(!预锁 && 忙)return {好:false,阶段:'忙',因:'本次动作仍在处理中，请稍候再发送；本轮输入已保留'};var 本锁=预锁 || {};忙=本锁;当前请求=请求;
      try{
        if(期望会话 && await 依赖.会话()!==期望会话)return {好:false,阶段:'会话已改变',因:'排队动作所属会话已关闭，未发送'};
        if(草 && await 依赖.会话()!==草.会话)草=null;
        if(草 && 待手动确认(草))return {好:false,阶段:'未收尾',需人工确认:true,因:'上一轮正文已完整返回，只缺确认行；请先「查看本轮结算」确认，或明确放弃后再提交新动作。'};
        if(草 && 草.r && 草.r.停止===true && 草.r.清理!=='完成'){
          var 清0=草.r.已送达===false?{好:true}:await 清理取消尝试(草,草.r.原因||'玩家停止生成');
          if(清0 && 清0.好===false)return {好:false,阶段:'清理待重试',因:'历史取消标记尚未写入：'+String(清0.因||'')};
        }
        if(请求 && 请求.宝可梦确认===true && (!草 || !草.r || 草.r.意图种类!=='宝可梦行动' || String(草.r.原话||'')!==String(请求.原话||'')))return {好:false,阶段:'过期',过期:true,因:'宝可梦确认与当前草稿不一致'};
        if(草 && 草.r){
          var checked=await 核对内部();
          if(checked.已提交)return checked;
          // 核对可能刚把新回执写成「未收尾」：必须先按入口同一合同要求人工确认，
          // 不能继续判断/计算并覆盖这个新候选。
          if(草 && 待手动确认(草))return {好:false,阶段:'未收尾',需人工确认:true,因:'上一轮正文已完整返回，只缺确认行；请先「查看本轮结算」确认，或明确放弃后再提交新动作。'};
          if(草 && !['可重演','待意图','明确未发送'].includes(草.阶段)){
            // The host may have been stopped outside this page. Only after the
            // official stream is inactive and this exact attempt is reconciled
            // do we unlock for one explicit retry; never recalculate or commit.
            var 停=await 停止内部();
            if(停 && 停.清理待重试)return {好:false,阶段:'清理待重试',因:'本轮已取消，但历史取消标记未写入：'+String(停.清理因||'')};
            if(!停.好)return {好:false,阶段:草 && 草.阶段 || '停止',因:(停 && 停.因) || '上一演出尚未确认结束，请稍候再发送'};
          }
          if(草 && !['可重演','待意图','明确未发送'].includes(草.阶段))return {好:false,阶段:草.阶段,因:'上一演出仍在生成或发送待核对；输入已保留，宿主结束后会接续'};
        }
        var 判=await 依赖.判断(请求,草 && copy(草));
        if(!判 || 判.好===false)return 判 || {好:false,因:'无法判断本次输入'};
        if(判.意图种类==='宝可梦行动' && (判.澄清!==true || !判.行动线索 || typeof 判.行动线索!=='object' || !Array.isArray(判.行动线索.候选)))return {好:false,因:'宝可梦行动线索无效'};
        if(判.日常 || 判.澄清 && !判.仅澄清 && !判.意图种类 && !(草 && 草.C)){
          if(草 && !草.C && 草.r && (草.r.仅澄清===true || 草.r.意图种类==='换人' || 草.r.意图种类==='宝可梦行动')){
            var 旧澄清=草;
            if(旧澄清.准备.机制){旧澄清.r=null;旧澄清.阶段='准备';await 存(旧澄清);}
            else{await 依赖.放弃草稿(copy(旧澄清));await 同会话(旧澄清);草=null;}
          }
          return await 依赖.日常(请求);
        }
        var 新建=!草,x=草 || await 建草();await 同会话(x);
        if(请求 && 请求.候选ID && 请求.候选ID!==(x.C && x.C.id))return {好:false,因:'旧招式换人窗口已失效，请使用当前候选'};
        if(判.机制){
          var old=x.准备.机制;
          if(!x.C && x.r && (x.r.仅澄清===true || x.r.意图种类==='换人')){x.r=null;x.阶段='准备';await 存(x);}
          if(x.C || x.r){
            // 提交入口已核对宿主终态；未提交候选可从同一S重选机制。
            // 清除旧尝试身份，迟到回执不能确认替换后的行动。
            if(!['可重演','待意图','明确未发送'].includes(x.阶段))return {好:false,因:'上一演出仍未确认结束；输入已保留，旧回包不会写入'};
            x.C=null;x.r=null;x.阶段='准备';
            if(old && 行动键(old)===行动键(判.机制))delete x.准备.机制;
            else x.准备.机制=copy(判.机制);
            await 存(x);return {好:true,阶段:'准备',候选:true};
          }
          if(old && 行动键(old)===行动键(判.机制)){
            if(!依赖.放弃草稿)throw Error('缺少安全恢复入口');await 依赖.放弃草稿(copy(x));await 同会话(x);草=null;return {好:true,阶段:'准备已取消',已取消:true};
          }
          x.准备.机制=copy(判.机制);x.C=null;x.r=null;x.阶段='准备';await 存(x);return {好:true,阶段:'准备',候选:true};
        }
        var 新请求=判.请求 || 请求,文字确认=判.文字结果确认;
        if(x.C?.数据.暂停 && 判.意图种类==='宝可梦行动' && Object.hasOwn(判.行动线索,'备用招式'))
          return {好:false,阶段:'待选择',因:'请先选择招式后的接替伙伴，本轮尚未结束'};
        if(文字确认 && (!判.新行动 || 判.澄清 || 判.续接 || x.阶段!=='待意图' || x.r?.阶段!=='意图' ||
           x.r.类型!=='意图' || x.r.停止===true || x.r.id!==文字确认.意图尝试ID ||
           x.r.意图消息!==文字确认.完成消息ID || 新请求.信号消息!==文字确认.完成消息ID ||
           x.r.候选ID!==(x.C && x.C.id) || x.C?.数据.暂停))
          return {好:false,因:'本轮文字行动回执已失效，请重新核对'};
        if(文字确认 || 判.续接 || 判.新行动 && (!x.C || 行动键(x.C.请求)!==行动键(新请求)) || !x.C && !判.澄清){
          // 文字行动在同一份草稿内保存候选和已收回执，写入前不改动旧稿。
          var 计算稿=文字确认?copy(x):x;
          var cursor=判.续接 && x.C ? Number(x.C.随机末位 || 0) : 0;
          var random=function(){if(cursor===计算稿.随机带.length){var z=计算稿.随机状态;z^=z<<13;z^=z>>>17;z^=z<<5;计算稿.随机状态=z>>>0;计算稿.随机带.push(计算稿.随机状态/4294967296);}var n=计算稿.随机带[cursor++];if(!Number.isFinite(n)||n<0||n>=1)throw Error('随机抽样带无效');return n;};
          var data=await 依赖.计算(copy(计算稿.S),copy(新请求),copy(计算稿.准备),判.续接 && x.C?copy(x.C.数据):null,random);
          await 同会话(x);if(!data || data.好===false){if(新建)草=null;return data || {好:false,因:'候选计算失败'};}
          计算稿.行动版本++;
          计算稿.C={id:x.id+':C'+计算稿.行动版本,请求:copy(新请求),数据:copy(data),随机末位:cursor};
          if(文字确认){
            if(!依赖.核对文字结果 || !await 依赖.核对文字结果(文字确认))
              return {好:false,因:'同轮回复已改变，本轮未结算'};
            await 同会话(x);
            if(停止待办 || x.r.停止===true)return {好:false,因:'本轮已停止，未结算'};
          }
          if(文字确认 && !data.暂停){
            计算稿.尝试版本++;
            计算稿.r={id:x.id+':r'+计算稿.尝试版本,代:++尝试代,候选ID:计算稿.C.id,类型:'结果',
              阶段:'提交待确认',原话:x.r.原话,基线:copy(x.r.基线),程序结算:true,
              文字意图尝试ID:文字确认.意图尝试ID,完成消息:文字确认.完成消息ID};
            计算稿.阶段='提交待确认';
            await 存(x,计算稿);Object.assign(x,计算稿);
            return await 提交正式(x);
          }
          计算稿.r=null;计算稿.阶段=data.暂停?'待选择':'候选';
          if(文字确认){await 存(x,计算稿);Object.assign(x,计算稿);}
          else await 存(x);
          if(data.暂停)return {好:true,阶段:'待选择',候选:true};
        }
        if(!x.C && !判.仅澄清 && !判.意图种类)return {好:false,因:'当前没有可演出的行动候选'};
        if(x.C && x.C.数据.暂停)判.澄清=true;
        if(判.仅意图保存){x.r=null;x.阶段='候选';await 存(x);return {好:true,阶段:'候选',候选:true};}
        x.尝试版本++;
        x.r={id:x.id+':r'+x.尝试版本,代:++尝试代,候选ID:x.C && x.C.id,类型:判.澄清?'意图':'结果',...(判.仅澄清?{仅澄清:true}:{}),...(判.意图种类?{意图种类:判.意图种类}:{}),...(判.意图种类==='宝可梦行动'?{行动线索:copy(判.行动线索)}:{}),...(判.意图目标ID?{意图目标ID:判.意图目标ID}:{}),...(判.换人歧义?.length?{换人歧义:判.换人歧义}:{}),...(判.换人澄清?{换人澄清:判.换人澄清}:{}),阶段:'发送中',原话:String(请求 && 请求.原话 || ''),基线:await 依赖.消息基线()};
        x.阶段='发送中';
        try{await 存(x);}catch(e){
          // 此处尚未调用发送；只解锁这个确定未发送的本地尝试，不把未知发送当取消。
          if(草===x){x.阶段='明确未发送';x.r.阶段=x.阶段;try{await 存(x);}catch(_){} }
          throw e;
        }
        var receipt,flight={草:x,尝试:x.r.id,锁:本锁,已核对:false,结果:null};发送在途=flight;
        var 中断=new Promise(function(解){运行期字段(x,'中断解',解);});运行期字段(x,'中断',中断);运行期字段(x,'发送中',true);
        /* 即使本地被新输入中断，也继续观察真实发送 Promise 的结算；
           它只作为“旧动作已结束”的证据，不参与当前草稿的写权限。 */
        var 发送任务=Promise.resolve().then(function(){return 依赖.发送(可持久(x));});
        发送任务.then(function(r){记发送结算(x,r);},function(e){记发送结算(x,null,String(e&&e.message||e));});
        try{receipt=await 带超时(Promise.race([发送任务,中断]),发送超时毫秒(),'发送超时，宿主未在限时内返回');if(receipt&&receipt.中断===true)return {好:false,阶段:'已被接管',已保存:false,被接管:true,因:'新输入已接管；旧发送不再决定下一轮'};if(核对任务)await 核对任务;if(flight.已核对)return 已核对发送结果(flight);await 同会话(x);}
        catch(e){
          if(核对任务)await 核对任务;
          if(flight.已核对)return 已核对发送结果(flight);
          if(x.被接管)return {好:false,阶段:'已被接管',已保存:false,被接管:true,因:'新输入已接管；旧发送不再写入'};
          if(草!==x || !x.r || x.r.id!==flight.尝试)return {好:false,阶段:'旧发送已失效',过期:true};
          if(e && e.超时){
            /* 本地等待到期只结束本页等待，不证明宿主未接收，也不替玩家停止生成。
               发送 Promise 若在超时后才结算，仍由同一 x/flight 补记 accepted 送达状态；
               随后的核对只按同一会话、同一草稿、同一 r/C 结算；缺 @@N 仍走手动入口。 */
            var 迟到票=发送任务;
            Promise.resolve().then(function(){
              return 迟到票.then(function(r){return 记迟到接受(x,flight,r);},function(){});
            }).catch(function(){});
            x.阶段='发送待核对';x.r.阶段=x.阶段;
            await 存发送后(x);
            return {好:false,阶段:x.阶段,因:'等待宿主回执超过本地时限；消息可能已送达，正在核对，请勿重复发送'};
          }
          x.阶段=e && e.未发送===true?'明确未发送':'发送待核对';x.r.阶段=x.阶段;if(e && e.未发送===true)x.r.已送达=false;await 存发送后(x);return {好:false,阶段:x.阶段,因:String(e.message || e)};
        }
        finally{x.发送中=false;if(x.中断===中断)x.中断=null;if(x.中断解)x.中断解=null;if(发送在途===flight)发送在途=null;}
        if(x.被接管||草!==x||!x.r||x.r.id!==flight.尝试)return {好:false,阶段:'已被接管',已保存:false,被接管:true,因:'新输入已接管；旧发送不再写入'};
        if(receipt && receipt.accepted===false){x.阶段='明确未发送';x.r.阶段=x.阶段;x.r.已送达=false;await 存发送后(x);return {好:false,阶段:x.阶段};}
        if(!receipt || receipt.accepted!==true || receipt.conversationId!==x.会话 || typeof receipt.runId!=='string' || !receipt.runId || typeof receipt.messageId!=='string'){
          x.阶段='发送待核对';x.r.阶段=x.阶段;await 存发送后(x);return {好:false,阶段:x.阶段};
        }
        x.r.回执={accepted:true,conversationId:receipt.conversationId,runId:receipt.runId,messageId:receipt.messageId};x.r.已送达=true;x.r.阶段='等待演出';x.阶段='等待演出';await 存发送后(x);
        if(依赖.接受发送)await 依赖.接受发送(copy(x));
        var result=await 核对内部();return result.已提交?result:{好:true,阶段:草 && 草.阶段 || '已提交',候选:true};
      }catch(e){return {好:false,阶段:草 && 草.阶段 || '异常',因:String(e.message || e),陈旧:!!(e&&e.陈旧),未提交:!!(e&&e.未提交)};}
      finally{if(当前请求===请求)当前请求=null;if(忙===本锁)忙=false;if(依赖.变化)依赖.变化();排空();}
    }
    async function 提交(请求){
      var 号=++提交号;
      if(忙){
        if(当前请求 && JSON.stringify(当前请求)===JSON.stringify(请求) && !发送在途)return {好:false,阶段:'重复',因:'相同动作正在提交，未重复发送'};
        var 会话=await 依赖.会话();
        var 承诺=登记承接(请求,号,会话);
        if(草 && 草.r && 发送在途 && !接管中)启动接管(草,请求,号,会话,待承接);
        if(!忙&&!接管中)排空();
        return await 承诺;
      }
      return await 提交一次(请求,号);
    }
    async function 按程序结算(id,尝试ID){
      if(忙)return {好:false,因:'本轮正在处理，请稍候'};
      var x=草;
      if(!x || x.id!==id || x.r?.id!==尝试ID || x.阶段!=='可重演' || x.r.阶段!=='未收尾' || x.r.类型!=='结果' || !x.C || x.C.数据.暂停)
        return {好:false,因:'当前候选已改变或不能使用程序结算，请重新核对'};
      if(x.r.停止===true)return {好:false,因:'本轮已停止，不能按程序结算或再次入账'};
      var 本锁={};忙=本锁;
      try{
        await 同会话(x);
        // 再验证同一正式会话、同候选、同消息与宿主完成状态。
        var q=await 依赖.核对演出(copy(x));await 同会话(x);
        if(q?.状态!=='未收尾' || !q.消息ID)return {好:false,因:'当前回复已改变，本轮不会写入；请重新选择'};
        var 确认=copy(x);
        确认.r.完成消息=String(q.消息ID);
        确认.r.程序结算=true;
        确认.阶段='提交待确认';
        await 存(x,确认);
        Object.assign(x,确认);
        return await 提交正式(x);
      }catch(e){return {好:false,阶段:x.阶段,因:String(e.message || e),陈旧:!!(e&&e.陈旧),未提交:!!(e&&e.未提交)};}
      finally{if(忙===本锁)忙=false;if(依赖.变化)依赖.变化();排空();}
    }
    async function 放弃(id){
      if(忙)return {好:false,因:'本次处理尚未返回；可先停止当前生成后核对'};
      var x=草;if(!x || x.id!==id)return {好:false,因:'本轮记录已改变，请重新打开记录'};var 本锁={};忙=本锁;
      try{await 同会话(x);if(!依赖.可保存尝试 || !await 依赖.可保存尝试())return {好:false,因:'生成尚未结束，候选仍保留；请先停止当前生成'};
        // An explicitly discarded intent without a candidate has no calculated result to lose.
        var 只放弃意图=!x.C && x.r?.类型==='意图';
        if(x.r && !只放弃意图 && !['可重演','待意图','明确未发送','提交待确认'].includes(x.阶段) && !(x.r.回执 && x.r.回执.accepted===true))return {好:false,因:'发送结果仍不确定，不能当作取消；输入已保留，旧回包不会写入'};
        if(x.阶段==='提交待确认')return {好:false,因:'结果已经演完，请重试保存；不能丢弃可能已提交的结果'};
        if(!依赖.放弃草稿)throw Error('缺少安全恢复入口');await 依赖.放弃草稿(copy(x));await 同会话(x);草=null;return {好:true,已放弃:true};
      }catch(e){return {好:false,因:String(e.message||e)};}finally{if(忙===本锁)忙=false;if(依赖.变化)依赖.变化();排空();}
    }
    // ELE-013 R3：多键 merge 半写后，草稿基线已不再等于正式值，任何重试都会被
    // 提交层的一致性校验永久拒绝。这里只做「按正式值前移基线」——哪些键是本轮
    // 已经写进去的，由页面依赖按键比对；提交层的一致性校验一个字不改，
    // 也不把半写当成功（未写键仍要真写一遍）。
    async function 重建基线(){
      if(忙)return {好:false,因:'正在处理回合，请稍候'};
      var x=草;
      if(!x)return {好:false,因:'没有待处理的回合草稿'};
      if(!x.C || !x.C.数据 || !x.C.数据.补)return {好:false,因:'当前草稿没有本轮候选结果，不能重建基线'};
      if(!依赖.重建基线)return {好:false,因:'缺少重建基线入口'};
      var 本锁={};忙=本锁;
      try{
        await 同会话(x);
        var r=await 依赖.重建基线(copy(x));
        if(!r || !r.好)return r || {好:false,因:'重建基线失败'};
        var 旧原=copy(x.S.原值);
        x.S.原值=r.原值;
        try{await 存(x);}catch(e){x.S.原值=旧原;throw e;}
        return {好:true,阶段:'基线已重建',已写键:r.已写键||[],冲突键:r.冲突键||[],未写键:r.未写键||[]};
      }catch(e){return {好:false,因:String(e && e.message || e)}}
      finally{if(忙===本锁)忙=false;if(依赖.变化)依赖.变化();排空();}
    }
    return {重建基线:重建基线, 提交:提交,核对:核对,停止:停止,放弃:放弃,按程序结算:按程序结算,恢复:function(x){if(忙)throw Error('正在处理回合');草=x?验(copy(x)):null;},状态:function(){var x=草;return {忙:!!忙,待:null,草稿:x?copy(x):null,排队:!!待承接,接管中:!!接管中,停止待办:!!停止待办,可输入:true,可提交:true,发送中:!!(x&&x.发送中),旧回包作废:!!(x&&x.被接管),停止中:!!(x&&x.r&&['发送中','等待演出','发送待核对'].includes(x.阶段)),未收尾:!!(x&&x.r&&x.r.阶段==='未收尾'&&x.r.停止!==true),已取消:!!(x&&x.r&&(x.r.阶段==='取消'||x.阶段==='明确未发送'))};},清除:function(){if(待承接)释放排队(待承接,{好:false,阶段:'已清除',已取消:true,因:'事务已清除，排队动作未发送'});待承接=null;停止待办=false;接管中=null;草=null;}};
  }
  根.动作提交 = { 创建: 创建, 识别动作: 识别动作, 创建可重演: 创建可重演, 取消标记: '〔本轮已取消，未计入正式存档〕' };
  if (typeof module !== 'undefined' && module.exports) module.exports = 根.动作提交;
})(typeof window !== 'undefined' ? window : globalThis);
