---
name: trpg-card-architect
description: >-
  ElecKoi 跑团（TRPG）角色卡全流程架构与零代码制作规范。涵盖「规则硬、AI 只演」铁律、跨卡型物理隔离（与战斗模组严格互斥、未启用跑团板块卡 0 字节注入）、
  Layer 0～3 零代码四层渐进配卡架构、CoC 7e / D&D 5e / 规则怪谈(BitD) / 轻叙事(PbtA) 四套内置框架与 PF2e/Shadowrun/VtM/Fate/Ironsworn/无限流/原创规则积木、
  CSPRNG 真随机防 SL 与物理防剧透隔离（VeilClue/暗骰/6 个零阿拉伯数字契约变量）、默认自动判定隐藏底部手动技能栏与可取消预选防误触交互、
  AI 增量 JSON 补丁规范、6 项 0-Token 静态门禁、以及内嵌独立前端的单张可玩 PNG 玩家卡直出标准。凡制作、扩写或诊断跑团（TRPG）角色卡时必须单独加载。
---

# ElecKoi 跑团角色卡全流程架构与创作规范（`trpg-card-architect`）

> 本 Skill 专用于 **ElecKoi「🎲 跑团板块（`eleckoi.trpg-pack`）」角色卡**，随源码仓库、插件包（`eleckoi-card-runtime`）、工作台接口 `GET /api/ai/workflow-guide?doc=trpg-skill&format=md` 与全局 Agent Skills 同步分发。  
> 编写守密人/GM 旁白、在场 NPC 对白与表层环境氛围时，同时遵循 `living-character-narrative`（情景心理五步法）与 `pure-instrumental-bgm`（纯器乐 BGM 规范）。  
> 底层 Schema 字段、12 效果原语与门禁明细可配合查阅 `跑团模组制作指南.md`（`?doc=trpg-guide`）。

---

## 零、卡型严格隔离与入口边界（开工必核）

1. **与「战斗模组」严格二选一互斥**：
   - 同一张卡**严禁**同时启用 `跑团模组`（`eleckoi.trpg-pack`）与 `战斗模组`（修仙 / 通用 / `eleckoi.free-world` / 宝可梦）；`跑团判据.校验互斥` 会在读卡、预览与导出三处直接阻断。
   - **严禁跨卡混入变量与协议标签**：
     - 跑团卡严禁出现 `修为_总 / 灵根们 / 战斗_功法 / 装备_行 / 轮回_周目 / @@K / @@J / 训练家_* / <say>/<narrate>` 等他卡专属词条；
     - 非跑团卡导出时注入 **0 字节** 跑团变量、脚本与运行时，严禁把 `契约_* / _trpg_ckpt / @@CHK / @@EVT` 塞入普通、Galgame、修仙、通用战斗或宝可梦卡。
2. **制卡插件 0% 参与游玩 · 零外部 CDN**：
   - 跑团全套判定与界面（`trpg-runtime.js`、`trpg-ui.js`、内联 `window.__TRPG_PACK`）随卡独立打包离线运行，不依赖制卡插件进程与任何外部 `http(s)://` CDN。
3. **当前创作入口边界（务必诚实告知用户）**：
   - **PC / 桌面 / Web 完整工作台（已全面支持）**：在创作工作台切换至 **「🎲 跑团板块」** 即可零代码选用四套规则框架、微调 7 张下拉表或高阶积木、粘贴 AI 增量补丁 JSON、运行 6 项 0-Token 静态门禁并一键直出含完整独立前端的**单张可玩 `.png` 玩家卡**与可编辑工程 `.zip`。
   - **手机端极简一键制卡（`?mobile=1`，当前尚未接入跑团板块）**：目前手机极简一键制卡仅服务普通 / AI Galgame / 修仙 / 通用战斗；手机侧制作跑团卡请引导用户访问桌面/Web 工作台「🎲 跑团板块」，或使用独立玩家端（ElecKoi 安卓/PC）直接导入跑团成品 `.png` 游玩。

---

## 一、「规则硬、AI 只演」与物理防剧透核心铁律

1. **真随机、数值与干涉全归卡内前端**：
   - 掷骰（CSPRNG `crypto.getRandomValues`）、暗骰、DC/目标阈值比对、大成功/大失败（含 `protect_fumble` / `shift_degree` / `mitigate`）、优劣势/奖惩骰、孤注一掷/消耗幸运补过/闪回铺垫/消费升档、HP/SAN/压力/时钟/牌堆/特技/队友与好感运算 **100% 在卡内前端完成**。
   - 前端通过 IndexedDB（`ek-trpg/<workId>/<convId>`，含 `dynLore` 与防刷骰锁）+ `< 1500` 字节压缩混淆检查点 `_trpg_ckpt`（`ektrpg3.` 静态索引元组 + 同步 Byte-LZ + XOR + Base64URL，兼容解码 `ektrpg1.`）保持双端存档、Anti-SL 防刷骰锁、删楼回滚与多开场切换。
2. **Zero-Digit AI 演出契约与防长局失忆（严禁 AI 替程序掷骰或报数）**：
   - 运行期只向 AI 暴露 **6 个零阿拉伯数字定性变量**：`契约_动作` / `契约_档` / `契约_必写` / `契约_禁写` / `契约_场景` / `契约_现状`（`<= 220` 字长局防失忆定性摘要，含称号/财富、资源状态、持有物、已揭/受污染线索、快满时钟、同行队友与 6 档定性好感）。
   - **AI 正文绝对禁止**输出骰子点数（如 `1d100=38`、`投出 14 点`）、技能成功率/DC 数字、剩余血量/理智/幸运/好感数字，以及任何内部 ID。AI 只把定性结果写成画面、体感、神态与心理反应。
   - 守密人演法词条严格精简在 **`<= 650` 字**内，涵盖 4 段 `@@CHK 技能|难度|事件|风险(low/mid/high)@@` 与统一 `@@EVT` 剧情变量。
3. **物理防剧透隔离（`VeilClue`）**：
   - 线索的 `truth`（底层真相）、热点真实难度/DC、暗骰目标值、敌方隐藏底细 **只打入前端运行包 `window.__TRPG_PACK`，绝不写入设定库（`setting_library`）或 `开场白` / `atmo` / `npc_tell`**。
   - 在前端解锁特定 `tier: 'truth'` 之前，AI 根本读不到未揭露真相，从物理上杜绝泄密剧透。

---

## 二、Layer 0～3 零代码跑团搭建架构

制卡者与辅助 AI **无需手写一行前端 JS 脚本**，按需逐层配置即可：

| 层级 | 职责 | 覆盖能力 / 作者怎么用 |
|---|---|---|
| **Layer 0 · 焊死底层内核** | `prototype/跑团内核.js` 自动接管 | 6 种骰制、4 种比较器、4 种掷后干涉、全套效果原语（含减伤 `mitigate`、`生死与共`、`on_shock`/`on_limit`、休整 `heal_polluted`、`damage_threat`/`interrupt_intent`/`grant_ability`/`trigger_ending`）、单层 DAG、`ektrpg3.` Byte-LZ 压缩与 6 项 0-Token 静态门禁（含 Gate 4 密室死锁检查）。 |
| **Layer 1 · 4 套一键框架** | 开箱即用，支持「清空示例故事」 | ① **`coc7e`** · ② **`dnd5e`** · ③ **`bitd_horror`** · ④ **`pbta_mystery`**（全部默认开启 `dynamicGrantMode: 'open'`，自带预设独有 `init_tags`/`init_items`/`init_abilities`、主动特技、在场人物与多结局骨架）。 |
| **Layer 2 · 受控下拉表 + AI 补丁** | 可视化增删改 + 一键导入 JSON | 在「🎲 跑团板块」扩展下拉表管理属性/派生、资源（`shock_gte`）、技能、主动特技、道具（`start_owned`/`passive_tag`）、标签、人物与队友、结局、场景与热点（`safe_rest`/`when`/`once`/`locked_hint`）；支持粘贴增量 JSON（含 `addAbilities`/`addNpcs`/`addEndings`）一键合入与孤儿重映射。 |
| **Layer 3 · 高阶规则积木（折叠）** | 零代码参数魔改几乎所有主流规则 | 展开积木直接修改 `dice_mode` / `comparator` / `count` / `sides` / `crit_margin` / `hit_gte` / `danger_dice` / `fudge` / `usage_die` 等参数，轻松派生 PF2e、暗影狂奔、吸血鬼 V5、Fate、Ironsworn、GURPS、无限流与完全原创规则。 |

---

## 三、交互设计、剧情成长门禁与 UX 标准（`v2.01.00327` TRPG 2.0 基准）

独立前端必须保持**故事自由感优先、绝不强迫点按钮或盲猜技能名**：

1. **默认「🧭 自动判定」与两段式防误触（含取消与返回）**：
   - 默认隐藏底部技能条，由 `自动匹配行动` 自动识别移动与热点或由守密人输出 `@@CHK 技能|难度|事件|风险(low/mid/high)@@`（失手/大失败按风险自动扣除资源；可切回手动技能栏；自建角色仅由 `s.base` 与自选 2 项专长+1 项特质起步）。
   - 「自由前往 / 热点 / 道具 / 特技」先进入高亮确认卡支持补话或 `[✕ 取消]`；`🍵 稍作休整` 可在安全区回复并洗净误导线索；遭遇战支持切换 `alt_skills`、触发 `🤝 队友协同`（限 1 次）与 `weakness_tag` 弱点增伤。
2. **统一 `@@EVT` 剧情变量、因果试炼与收下/婉拒回执**：
   - AI 可按前因合理触发 `外景`/`突发遭遇`/`目标`/`血脉`/`天赋`/`特技`/`技能`/`属性`/`新物品`/`财富`/`称号`/`入队`/`离队`/`好感`/`结局`。
   - **防作弊硬门禁**：正向成长必须消耗真实骰赢/破局/重创赚取的 `credit`，否则先化为 `⚡ 奇遇领悟考验 [🎲 投骰领悟] [✕ 散去]`（严禁嘴炮空手套白狼）；无大因果支撑的 `好感|大升` 自动降为 `中升`；好感以 6 档零数字（`生死相托`≥85～`几近决裂`<15）呈现，`>=85` 触发一次挡杀，`<15` 决裂离队。正收益支持 `[✓ 收下]`/`[✕ 婉拒]`（写回同 `aid` 防止 2s 轮询复活），负面代价不可拒绝。
3. **阅读自由度、多题材皮肤、结局卷宗与宿主直连模型切换**：
   - 行动灵感 `@@O` 默认折叠（`fold`），可在「⚙ 模型与设定」切换折叠/隐藏/展开，支持 4 题材×3 模式与宿主原生 `api.chat.selectModel()`；抵达结局时弹出结局卷宗（可 `[继续自由漫游]` 或 `[重开新局]`）。

---

## 四、给大模型写跑团内容时的四条实战准则

1. **AI 增量补丁标准结构（贴入工作台「AI 补丁导入」直接生效）**：
   - 支持增量键：`name` / `desc` / `opening` / `addAttrs` / `addDerived` / `addResources` / `patchRules` / `addSkills` / `addAbilities` / `addItems` / `addTags` / `addClues` / `addThreats` / `addClocks` / `addDecks` / `addScenes` / `addNpcs` / `addEndings` / `addPresets`。
   - **不要手写完整卡包或脚本代码**：增量补丁会被程序校验后安全并入，改删 ID 时若存在旧引用会自动提示 `重映射引用`。
2. **Gumshoe 核心线索防卡死铁律（Gate 4 硬检）**：
   - 凡标记 `core_clue: true` 的核心线索，必须同时在热点的**非成功档**（`partial`、`failure` 或 `crit_failure`）配置实际的 `unlock_clue`（例如付出代价获取表层线索 `tier: "surface"` + 推进警戒时钟 `tick_clock`），严禁出现“一次掷骰失败就彻底断线索卡死”的死局。
3. **零剧透词条分离与 Gumshoe/CoC 氛围写法**：
   - `人物` 表只放 `public_appearance`（外貌神态）、`voice_and_manner`（说话节奏）、`known_gossip`（镇上公开风闻）；人物的真实动机、黑历史与谜底写进 `VeilClue.truth` 或时钟满格后果里，绝不写进人物公开档或常驻词条。
   - `开场白` 按情景心理五步法写足画面感、声音气味与一个开放抓手（不锁死玩家第一步去哪）。
4. **6 项 0-Token 静态门禁必须全绿才能导出**：
   - 导出前程序自动运行 `跑团内核.校验全部`（Gate 1 峰值状态 `<1500B` 与 DAG 无环；Gate 2 100% 外键闭合；Gate 3 预设对所有可用热点数学成功率 `>0%`；Gate 4 核心线索全档防卡死；Gate 5 防剧透真相泄露与零数字红线；Gate 6 宿主词条规范与双核心词条齐备）。
   - 门禁全绿后通过 `GET /api/export?format=png` 直接导出**单张 `.png` 玩家卡**（内置 `eleckoi-bundle=1` + `ekZa` 完整独立前端与封面插画），不再需要用户额外导入压缩包，也不额外生成第二份打包 ZIP 干扰交付；作者后续二次编辑保留同批工程 Backup ZIP 即可。
