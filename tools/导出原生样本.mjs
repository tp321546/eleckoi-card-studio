// 通过制卡器真实导入/导出接口验收样本。禁止在导出 JSON 上补业务字段。
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { 生成导出命名空间, 导出请求前缀, 拼导出接口, 导出命名空间环境变量, 导出IPC环境变量 } from '../lib-export-namespace.mjs';

const 根 = path.resolve(import.meta.dirname, '..')
const 服务入口 = path.join(根, 'server.mjs');
export function 验独立开场(原, 变 = JSON.parse(原.variable_config)) {
  assert.equal(原.format, 'eleckoi.character-card');
  assert([2, 3].includes(原.version), '角色卡版本必须为 v2 或 v3');
  assert(typeof 原.character_openings === 'string' && 原.character_openings.trim(), '缺 v2/v3 独立开场白');
  const 开场 = JSON.parse(原.character_openings);
  assert.deepEqual(Object.keys(开场).sort(), ['characterId', 'defaultOpeningMessageId', 'enabled', 'openingMessages']);
  assert(开场.characterId && 开场.characterId === 变.character_id, '开场白与变量配置角色不一致');
  assert.equal(typeof 开场.enabled, 'boolean');
  assert(Array.isArray(开场.openingMessages) && 开场.openingMessages.length, '独立开场至少一条');
  const 版本 = 变.versions?.length ? 变.versions : [变];
  const 版本号 = new Set(版本.map(v => v.id || v.active_version_id).filter(Boolean));
  assert(版本号.has(变.active_version_id), '活动变量版本不存在');
  const 开场编号 = new Set();
  for (const m of 开场.openingMessages) {
    assert.deepEqual(Object.keys(m).sort(), ['content', 'id', 'title', 'variableVersionId'], '独立开场仅允许官方字段，不得携带旧初态');
    assert(typeof m.id === 'string' && m.id && !开场编号.has(m.id), '开场白编号为空或重复');
    开场编号.add(m.id);
    assert.equal(typeof m.title, 'string');
    assert.equal(typeof m.content, 'string');
    assert(typeof m.variableVersionId === 'string' && 版本号.has(m.variableVersionId), '开场白变量版本未绑定或不存在');
  }
  assert(开场编号.has(开场.defaultOpeningMessageId), '默认开场不存在');
  return 开场.openingMessages.find(m => m.id === 开场.defaultOpeningMessageId);
}
export function 验原生样本(原, 源) {
  const 库 = JSON.parse(原.setting_library);
  const 条 = 库.versions.find(v => v.id === 库.active_version_id).entries;
  const 变 = JSON.parse(原.variable_config);
  const 开场 = 验独立开场(原, 变);
  assert.equal(条.filter(e => e.kind !== 'opening').length, 源.entries.length, '设定条目不能在导入导出时丢失');
  assert.equal(变.variables.length, 源.variables.length, '变量数必须保持');
  assert.equal(new Set(条.map(e => e.id)).size, 条.length, '设定 id 必须唯一');
  assert.equal(new Set(变.variables.map(e => e.id)).size, 变.variables.length, '变量 id 必须唯一');
  assert.deepEqual(原.战斗模组.队伍, 源.战斗模组.队伍, '队伍不能在导入导出时丢失');
  assert.deepEqual(原.战斗模组.选项, 源.战斗模组.选项 || {}, '运行选项不能迁移成可改参数');
  assert.deepEqual(原.战斗模组.环境, 源.战斗模组.环境 || {}, '环境不能丢失');
  for (const k of ['亲密预设','训练家配置']) assert.deepEqual(原.战斗模组[k] ?? null, 源.战斗模组[k] ?? null, '作者配置不能在正式原生导出时丢失：' + k);
  assert.equal(原.character.opening, 源.开场白, '开场白必须来自生成器');
  assert.equal(开场.content, 源.开场白, '默认开场白必须来自生成器');
  assert.equal(开场.variableVersionId, 变.active_version_id, '生成开场必须启用活动变量版本');
  if (!开场.content.trim() && 变.variables.length) console.warn('默认开场正文为空，ElecKoi 0.2.19 不会为新会话启用所绑定的变量版本。');
  for (const e of 源.entries) {
    const 对 = 条.find(t => t.id === e.id);
    assert(对, '条目身份丢失：' + e.title);
    let 预期正文 = e.body;
    if (对.content !== e.body && ['pokemon', '宝可梦'].includes(源.战斗模组.模式)) {
      const 环境 = { window: {} };
      vm.runInNewContext(fs.readFileSync(path.join(根, 'prototype/数据装配.js'), 'utf8'), 环境);
      if (e.title === '战斗·每轮注入' && e.content.mode === 'ejs') {
        预期正文 = 环境.window.数据装配.更新宝可梦回合说明(e.body);
        if (Array.isArray(源.战斗模组.程序遭遇)) 预期正文 = 环境.window.数据装配.更新宝可梦旅行提示(预期正文);
      } else if (e.title === '宝可梦·开战格式' && 对.content_mode === 'plain_text') {
        预期正文 = 环境.window.数据装配.更新宝可梦交接说明(e.body);
      }
    }
    assert.equal(对.content, 预期正文, '条目正文被导出补丁改写：' + e.title);
    if (e.flags.includes('always')) assert.equal(对.trigger_mode, 'always', e.title);
    if (e.flags.includes('keyword')) assert.equal(对.agent_read_strategy, 'keyword', e.title);
    if (e.content.mode === 'ejs') {
      assert.equal(对.content_mode, 'ejs', e.title);
      assert.equal(对.trigger_mode, 'agent_tool', '不能把 EJS 原文作为常驻注入');
    }
  }
  for (const r of 源.regex_rules) {
    const 对 = 原.regex_rules.find(t => t.id === r.id);
    assert(对, '正则丢失：' + r.name);
    for (const k of ['pattern', 'replacement', 'display_only', 'prompt_only', 'run_on_edit']) assert.equal(对[k], r[k], r.name + ':' + k);
  }
  const 正文 = 条.map(e => e.content || '').join('\n');
  // Products may split phase instructions between the permanent rule and the
  // conditional result entry. Keep the numerical contract without requiring an
  // obsolete duplicate label or spaces in both places.
  assert.match(正文, /约\s*500\s*中文字/);
  assert.match(正文, /(?:日常[^\n]{0,80}|正文\s*)1500\s*～\s*2000\s*(?:个)?中文字/);
  assert.doesNotMatch(正文, /120~260|1200~2000/);
  if (源.战斗模组?.包 === 'pokemon' || 源.entries.some(e => e.title === '宝可梦·开战格式')) {
    const 开战 = 条.find(e => e.title === '宝可梦·开战格式');
    assert(开战, '缺宝可梦开战格式');
    assert.equal(开战.content_mode, 'plain_text', '开战交接必须可直接读取');
    assert.equal(开战.trigger_mode, 'always', '开战交接必须常驻');
    assert.match(开战.content, /对手明确，玩家应战或派出伙伴迎战：直接开战，不再问/);
    assert.match(开战.content, /仅意图、对手或首发真有歧义时/);
    assert.match(开战.content, /明确后不重复问/);
    assert.match(开战.content, /末行只写一条完整开战信号，闭合后立即停笔/);
    assert.match(开战.content, /交接不演双方招式/);
    assert.match(开战.content, /不另写裸字母K/);
    assert.match(开战.content, /上场只指玩家这一侧出战的伙伴，逐字复制索引中该我方伙伴的唯一个体ID/);
    const 开关 = 源.战斗模组?.选项?.mod配置?.开启;
    const 训练家启用 = Boolean(开关?.mod_trainer_level || 开关?.mod_trainer_trait);
    const 信号 = [...开战.content.matchAll(/@@K ([^@]+)@@/g)].map(m => m[1]);
    const 新队信号 = 信号.filter(text => /(?:^| )敌队=/.test(text));
    const 常规信号 = 信号.filter(text => !新队信号.includes(text));
    const 开启新增 = 源.战斗模组.AI训练家 === true;
    assert.equal(原.战斗模组.AI训练家 === true, 开启新增, '开关应随原生卡导出');
    assert.deepEqual(原.战斗模组.训练家档案 || [], 源.战斗模组.训练家档案 || [], '作者训练家档案应随原生卡导出');
    assert.equal(新队信号.length, Number(开启新增), '整队示例只在作者开启时出现');
    if (开启新增) {
      assert.match(新队信号[0], /^敌=\S+ 上场=\S+ 敌队级=\d+ 敌队=\S+/);
      assert.equal(/ 敌训=\S+ 敌训境=\S+ 敌训能=\S+$/.test(新队信号[0]), 训练家启用, '整队示例应符合训练家等级与能力开关');
    }
    if (训练家启用) {
      assert.match(开战.content, /剧情出现过姓名不等于程序已登记/);
      assert.match(开战.content, /境只选新手、初级、中级、高级、资深、专业、天王级、冠军级/);
      assert.equal(常规信号.length, 3, '开战格式应有野生、已登记、新NPC三个合法示例');
      const 字段 = new Set(['敌', '上场', '敌训', '敌训标识', '敌训境', '敌训能']);
      const 类型 = 常规信号.map(示例 => {
        const 对 = 示例.split(/\s+/).map(s => s.split('='));
        assert(对.every(([k,v,...多]) => 字段.has(k) && v && !多.length), '非法开战示例字段');
        const 值 = Object.fromEntries(对);
        assert.equal(Object.keys(值).length, 对.length, '开战示例字段重复');
        assert(值.敌 && 值.上场 && (值.敌训 || 值.敌训标识), '开战示例缺身份字段');
        const 身份 = 对.filter(([k]) => k !== '敌' && k !== '上场').map(([k]) => k).sort().join(',');
        return 身份 === '敌训' && 值.敌训 === '野生' ? '野生' : 身份;
      });
      assert.deepEqual(类型.sort(), ['敌训,敌训境,敌训能','敌训标识','野生'].sort(), '三个示例须分别对应野生、已登记、新NPC');
    } else {
      assert.deepEqual(常规信号, ['敌=参战物种 上场=ID'], '未启用训练家扩展时必须有一个基础开战示例');
    }
  } else assert.match(正文, /输出开战信号后立即停止输出/);
  return { 条目: 条.length, 变量: 变.variables.length, 队伍: 原.战斗模组.队伍.length };
}

// 基于工作室第一次正式导出的完整声明派生两个开场版本，再走正式原生导入、导出和验证。
export function 加开场(原, { 默认标题, 额外 }) {
  const 变量 = JSON.parse(原.variable_config);
  const 开场 = JSON.parse(原.character_openings);
  const { format, version, character_id, active_version_id, versions, ...声明 } = 变量;
  assert.equal(versions.length, 0, '多开场验证要求使用本次生成的初始单版本卡');
  assert.equal(开场.openingMessages.length, 1);
  assert(额外.id && 额外.title && 额外.content && 默认标题);
  for (const [键, 值] of Object.entries(额外.初值)) {
    assert(Object.hasOwn(声明.initial_state, 键), '开场初值未声明：' + 键);
    assert.equal(typeof 值, typeof 声明.initial_state[键], '开场初值类型不一致：' + 键);
  }
  const 版本 = { ...声明, id: active_version_id, name: 默认标题 };
  const 新版本ID = 额外.id + '-variables';
  /* ============================================================
     **初值必须同时写进 variables 里的默认值**（2026-11-10 · ELE-005 R1）
     ------------------------------------------------------------
     宿主是**按变量默认值建会话**的，不是按 initial_state。第一版只改了
     initial_state，于是版本 B 的 队伍_档 默认值仍是六伙伴 2,338 字：
     玩家在新手开场里看到皮卡丘/喷火龙/妙蛙花/水箭龟/卡比兽/耿鬼，
     而程序「以为」队伍是空的 —— 开场与队伍直接对不上。

     原生卡变量项是 snake_case（default_value），工作室工作形状是
     camelCase（defaultValue）。**两种形状都要覆盖**：只认一种就会在
     另一条编解码路径上静默丢字段（E-014）。
     ============================================================ */
  const 换默认值 = (项) => {
    if (!项 || typeof 项 !== 'object' || !Object.hasOwn(额外.初值, 项.title)) return 项;
    const 值 = 额外.初值[项.title];
    if (Object.hasOwn(项, 'defaultValue')) return { ...项, defaultValue: 值 };
    return { ...项, default_value: 值 };
  };
  const 新版本 = {
    ...版本, id: 新版本ID, name: 额外.title,
    initial_state: { ...版本.initial_state, ...额外.初值 },
    variables: (版本.variables || []).map(换默认值)
  };
  变量.versions = [版本, 新版本];
  /* 两版本之间只允许「显式声明过的初值」不同：其余键（含默认值）必须逐字节相同。
     这条断言就是 R1 的回归闸 —— 少同步一处会当场红，而不是等到玩家真机。 */
  for (const 项 of 新版本.variables) {
    const 旧 = 版本.variables.find((x) => x && x.id === 项.id);
    if (!旧) continue;
    for (const 键 of new Set([...Object.keys(旧), ...Object.keys(项)])) {
      if (旧[键] === 项[键]) continue;
      assert(Object.hasOwn(额外.初值, 项.title) && (键 === 'default_value' || 键 === 'defaultValue'),
        '版本间只允许显式初值不同：' + 项.title + '.' + 键);
      assert.deepEqual(项[键], 额外.初值[项.title], '初值未同步到变量默认值：' + 项.title);
    }
  }
  for (const [键, 值] of Object.entries(额外.初值)) {
    const 项 = 新版本.variables.find((x) => x && x.title === 键);
    assert(项, '初值没有对应的变量项：' + 键);
    const 默认值 = Object.hasOwn(项, 'defaultValue') ? 项.defaultValue : 项.default_value;
    assert.deepEqual(默认值, 值, '初值必须写进版本默认值：' + 键);
    assert.deepEqual(新版本.initial_state[键], 值, '初值必须写进 initial_state：' + 键);
  }
  开场.openingMessages[0].title = 默认标题;
  开场.openingMessages.push({
    id: 额外.id, title: 额外.title, content: 额外.content, variableVersionId: 新版本ID
  });
  return { ...原, variable_config: JSON.stringify(变量), character_openings: JSON.stringify(开场) };
}

/* ============================================================
   自有服务回收（ELE-005 生命周期修复）
   ------------------------------------------------------------
   finally 不能只 kill 就返回成功：必须等到自己 spawn 的服务真的退出。
   父进程被强杀时，server 的 IPC disconnect 会先触发退出；这里仍以
   exit/close 事件为准，超时则抛错，绝不“kill 后假装成功”。
   ============================================================ */
function 等待退出(服, 毫秒, 轮询) {
  return new Promise((resolve) => {
    if (服.exitCode != null || 服.signalCode != null) { resolve(true); return }
    let 完 = false
    const 收 = () => { if (完) return; 完 = true; clearInterval(定时); clearTimeout(超时); resolve(true) }
    const 定时 = setInterval(() => { if (服.exitCode != null || 服.signalCode != null) 收() }, 轮询)
    const 超时 = setTimeout(() => { if (完) return; 完 = true; clearInterval(定时); resolve(false) }, 毫秒)
    服.once('exit', 收)
    服.once('close', 收)
  })
}

export async function 关闭自有服务(服, 选项 = {}) {
  const 超时 = Number.isInteger(选项.超时Ms) ? 选项.超时Ms : 10000
  const 强杀超时 = Number.isInteger(选项.强杀超时Ms) ? 选项.强杀超时Ms : 5000
  const 轮询 = Number.isInteger(选项.轮询Ms) ? 选项.轮询Ms : 50
  const 起 = Date.now()
  const 证据 = {
    pid: 服.pid, 关闭方式: '已退出', 等待毫秒: 0,
    退出码: 服.exitCode == null ? null : 服.exitCode, 信号: 服.signalCode || null,
    强杀: false, 错误: '',
  }
  if (服.exitCode != null || 服.signalCode != null) return 证据
  证据.关闭方式 = 'kill'
  try { 服.kill() } catch (e) { 证据.kill错误 = String((e && e.message) || e) }
  if (await 等待退出(服, 超时, 轮询)) {
    证据.等待毫秒 = Date.now() - 起
    证据.退出码 = 服.exitCode == null ? null : 服.exitCode
    证据.信号 = 服.signalCode || null
    return 证据
  }
  证据.强杀 = true
  try { 服.kill('SIGKILL') } catch (e) { 证据.强杀错误 = String((e && e.message) || e) }
  if (await 等待退出(服, 强杀超时, 轮询)) {
    证据.等待毫秒 = Date.now() - 起
    证据.退出码 = 服.exitCode == null ? null : 服.exitCode
    证据.信号 = 服.signalCode || null
    return 证据
  }
  证据.等待毫秒 = Date.now() - 起
  证据.退出码 = 服.exitCode == null ? null : 服.exitCode
  证据.信号 = 服.signalCode || null
  证据.错误 = '自有服务未在 ' + (超时 + 强杀超时) + 'ms 内退出'
  console.error(JSON.stringify({ 事件: '自有服务回收失败', ...证据 }))
  const 错 = new Error(证据.错误)
  错.生命周期 = 证据
  throw 错
}

export async function 导出原生样本(入, 出, 端口 = 7393, 选项 = {}) {
  const 卡 = JSON.parse(fs.readFileSync(入, 'utf8'));
  const 命名空间 = 生成导出命名空间();
  const 前缀 = 导出请求前缀(命名空间);
  let 工程 = '回归-宝可梦-' + Date.now();
  /* 同名工程已存在就换名：绝不把本轮内容追加到上一轮的工程里。 */
  for (let i = 2; fs.existsSync(path.join(根, 'projects', 工程)); i++) 工程 = '回归-宝可梦-' + Date.now() + '-' + i;
  // 先检查端口，不能误连另一份正在运行的工作室。
  await new Promise((resolve, reject) => {
    const s = net.createServer(); s.once('error', reject);
    s.listen(端口, '127.0.0.1', () => s.close(resolve));
  });
  /* 绝对入口 + IPC：命令行里有本次副本的绝对 server.mjs，父进程
     被强杀时子进程的 IPC 通道会断，server 自己非 0 退出。 */
  const 服 = spawn(process.execPath, [服务入口, '--no-open', '--project', 工程, '--new'], {
    cwd: 根, windowsHide: true,
    env: { ...process.env, PORT: String(端口), [导出命名空间环境变量]: 命名空间, [导出IPC环境变量]: '1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc']
  });
  let 日志 = ''; let 启动错; let 通道断开 = false;
  服.on('error', e => { 启动错 = e; });
  服.on('disconnect', () => { 通道断开 = true; });
  for (const 流 of [服.stdout, 服.stderr]) 流.on('data', b => { 日志 = (日志 + b.toString()).slice(-6000); });
  const 基 = 'http://127.0.0.1:' + 端口;
  async function 请求(接口, body) {
    const 地址 = 拼导出接口(前缀, 接口);
    const r = await fetch(基 + 地址, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000), redirect: 'error' });
    if (!r.ok) throw new Error(接口 + ' HTTP ' + r.status + ': ' + (await r.text()).slice(0, 300));
    return r.json();
  }
  try {
    let 就绪 = false;
    for (let i = 0; i < 75; i++) {
      if (启动错) throw 启动错;
      if (服.exitCode != null) throw new Error(日志);
      if (通道断开) throw new Error('导出服务 IPC 通道提前断开：' + 日志);
      try { await 请求('/api/export-identity'); 就绪 = true; break; } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    if (!就绪) throw new Error('测试工作室启动超时：' + 日志);
    /* **第一次写之前先核实身份。**
       只有本次命名空间里、本次新建的那个工程，才允许接收 POST /api/import。
       旧/别的实例根本不认这个命名空间，这里连应答都拿不到。 */
    const 身份 = await 请求('/api/export-identity');
    assert.equal(身份.ok, true, '导出身份端点没有返回 ok');
    assert.equal(身份.命名空间, 命名空间, '拒绝写入非本次导出命名空间');
    assert.equal(身份.工程, 工程, '拒绝写入非本次测试工程');
    assert.equal(path.resolve(身份.工程根 || ''), path.resolve(根, 'projects', 工程), '拒绝写入非本次测试工程目录');
    const 导 = await 请求('/api/import', { card: 卡, commit: true, 到哪: '当前工程' });
    assert.equal(导.工程, 工程, '拒绝写入非本次测试工程');
    assert.equal(导.written, 卡.entries.length);
    let 原 = await 请求('/api/export?download=1');
    if (选项.多开场) {
      const 草案 = 加开场(原, 选项.多开场);
      const 多开场工程 = 工程 + '-多开场';
      const 新工程 = await 请求('/api/project/new', { 名: 多开场工程 });
      assert.equal(新工程.名, 多开场工程);
      工程 = 多开场工程;
      /* 同一进程里合法切换到本次新建的多开场工程，也要重新核实身份。 */
      const 新身份 = await 请求('/api/export-identity');
      assert.equal(新身份.命名空间, 命名空间, '多开场工程必须留在本次命名空间');
      assert.equal(新身份.工程, 工程, '多开场工程身份不对');
      assert.equal(path.resolve(新身份.工程根 || ''), path.resolve(根, 'projects', 工程), '多开场工程目录不对');
      const 再导 = await 请求('/api/import', { card: 草案, commit: true, 到哪: '当前工程' });
      assert.equal(再导.工程, 工程);
      assert.equal(再导.openings, 2);
      原 = await 请求('/api/export?download=1');
      assert.deepEqual(JSON.parse(原.character_openings), JSON.parse(草案.character_openings));
      const [六队, 空队] = JSON.parse(原.variable_config).versions;
      const 初值 = 选项.多开场.额外.初值;
      /* R1：两版本的变量表只允许**显式初值**那几项不同，其余逐字节相同。
         原来这里是 assert.deepEqual(六队.variables, 空队.variables) ——
         它把「默认值没同步」当成了正确结果，等于给 bug 上了锁。 */
      assert.equal(六队.variables.length, 空队.variables.length);
      六队.variables.forEach((项, i) => {
        const 对 = 空队.variables[i];
        assert.equal(对.id, 项.id);
        if (Object.hasOwn(初值, 项.title)) {
          assert.deepEqual(Object.hasOwn(对, 'defaultValue') ? 对.defaultValue : 对.default_value, 初值[项.title],
            '初值必须同步到版本变量默认值：' + 项.title);
        } else {
          assert.deepEqual(对, 项, '未声明的变量两版本必须完全一致：' + 项.title);
        }
      });
      assert.deepEqual(六队.objects, 空队.objects);
      assert.equal(六队.schema_code, 空队.schema_code);
      assert.deepEqual(空队.initial_state, { ...六队.initial_state, ...初值 });
    }
    const 统计 = 验原生样本(原, 卡);
    let 正式前端 = null;
    if (选项.验正式前端) {
      const r = await fetch(基 + 拼导出接口(前缀, '/api/export-three?front=1'), {signal:AbortSignal.timeout(30000), redirect: 'error'});
      assert(r.ok, '正式三件套导出失败：' + r.status + (r.ok ? '' : await r.text()));
      正式前端 = Buffer.from(await r.arrayBuffer());
    }
    fs.mkdirSync(path.dirname(出), { recursive: true });
    fs.writeFileSync(出, JSON.stringify(原, null, 2), 'utf8');
    console.log(JSON.stringify({ 工程, 文件: 出, ...统计 }));
    return { 原, 卡, 工程, 统计, 正式前端 };
  } finally {
    const 生命周期 = await 关闭自有服务(服);
    console.error(JSON.stringify({ 事件: '导出服务已回收', ...生命周期, 日志尾部: 日志.slice(-400) }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const 入 = path.resolve(process.argv[2] || path.join(根, 'dist/宝可梦-普通卡/宝可梦-普通卡.json'));
  const 出 = path.resolve(process.argv[3] || path.join(path.dirname(入), '宝可梦-原生卡.json'));
  await 导出原生样本(入, 出, Number(process.env.PORT || 7393));
}
