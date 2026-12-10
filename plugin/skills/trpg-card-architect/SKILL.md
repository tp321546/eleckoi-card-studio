---
name: trpg-card-architect
description: >-
  ElecKoi 跑团（TRPG）角色卡全流程架构、模块化七阶段制作流水线与零代码制作规范。涵盖「规则硬、AI 只演」铁律、跨卡型物理隔离（与战斗模组严格互斥、未启用跑团板块卡 0 字节注入）、
  Layer 0～3 零代码四层渐进配卡架构、CoC 7e / D&D 5e / 规则怪谈(BitD) / 轻叙事(PbtA) 四套内置框架与 PF2e/Shadowrun/VtM/Fate/Ironsworn/无限流/原创规则即插配方、
  Phase 0～6 模块化制作、开局行动与调查线索设计、现有检定和剧情协议、防剧透、静态门禁、玩家 PNG 和可编辑工程 ZIP 同源交付。用于制作、扩写、诊断或验收跑团（TRPG）角色卡。
---

# ElecKoi 跑团角色卡全流程架构与模块化制作规范（`trpg-card-architect`）

> 本 Skill 专用于 **ElecKoi「🎲 跑团板块（`eleckoi.trpg-pack`）」角色卡**，随源码仓库、插件包（`eleckoi-card-runtime`）、工作台接口 `GET /api/ai/workflow-guide?doc=trpg-skill&format=md` 与全局 Agent Skills 同步分发。  
> 编写守密人/GM 旁白、在场 NPC 对白与表层环境氛围时，同时遵循 `living-character-narrative`（情景心理五步法）与 `pure-instrumental-bgm`（纯器乐 BGM 规范）。  
> 底层 Schema 与补充示例可配合查阅 `跑团模组制作指南.md`（`?doc=trpg-guide`）。

---

## 零、卡型严格隔离与入口边界（开工必核）

1. **与「战斗模组」严格二选一互斥**：
   - 同一张卡**严禁**同时启用 `跑团模组`（`eleckoi.trpg-pack`）与 `战斗模组`（修仙 / 通用 / `eleckoi.free-world` / 宝可梦）；`跑团判据.校验互斥` 会在读卡、预览与导出三处直接阻断。
   - **严禁跨卡混入变量与协议标签**：
     - 跑团卡严禁出现 `修为_总 / 灵根们 / 战斗_功法 / 装备_行 / 轮回_周目 / @@K / @@J / 训练家_* / <say>/<narrate>` 等他卡专属词条；
     - 非跑团卡导出时注入 **0 字节** 跑团变量、脚本与运行时，严禁把 `契约_* / _trpg_ckpt / @@CHK / @@EVT` 塞入普通、Galgame、修仙、通用战斗或宝可梦卡。
2. **制卡插件 0% 参与游玩 · 零外部 CDN**：
   - 跑团全套判定与界面（`trpg-runtime.js`、`trpg-ui.js`、内联 `window.__TRPG_PACK`）随卡独立打包离线运行，不依赖制卡插件进程与任何外部 `http(s)://` CDN。
3. **创作入口（按构建实测登记）**：
   - **PC / 桌面 / Web 完整工作台**：切换至 **「🎲 跑团板块」** 即可零代码选用四套规则框架、微调全量受控表（含场景 `#B*`/`#A*` 图音、货币/商铺货架与遭遇距带）、粘贴 AI 增量补丁 JSON、用内置真随机沙盒测试检定与 `@@EVT`，过 6 项 0-Token 静态门禁后直接导出含完整独立前端的**单张可玩 `.png` 玩家卡**与工程备份 `.zip`。
   - **手机端极简一键制卡（`?mobile=1`）**：在卡型偏好选 **「🎲 跑团」**，再选 CoC 7e / D&D 5e / 规则怪谈 / 轻叙事框架。服务端经自动纠偏和静态门禁写入普通宿主卡型的跑团工程，Tab 2「🩺 诊断改卡」提供跑团体检。物理设备的创卡、PNG 导入与游玩按实际回执记录。

## 七、音频纯器乐、商铺与遭遇距带规范（`v2.01.00329+`）

1. **场景图音联动**：场景支持 `bg`（`#B*` 自动切换沉浸底图与高对比遮罩）、`bgm`（`#A*` 独立 `<audio loop>` 背景乐）与 `ambient`（`#A*` 环境底噪如海风/秋雨），威胁亦可配 `bgm`；导出 TRPG 卡时强制排斥 `normal-scene-audio.js` 避免双播放器打架，且所有 `bgm` 一律仅用**纯器乐**（严禁人声/演唱/合唱，Gate 6 静态标黄提醒）。
2. **货币与商铺交易**：通过 `规则.currency`（`{ name, init, unit }`）+ `PACK.商店` + 效果原语 `delta_money` + 条件 `money>=N` 实现；前端在场景槽内折叠展示可用商铺（支持买进/回收与限购库存），喂给 AI 的 `契约_现状` 仅投影纯定性词（`囊中充裕`/`盘缠尚可`/`手头拮据`/`囊空如洗`），零阿拉伯数字；关键道具可设 `sellable: false` 防卡死。
3. **可选遭遇距带与新原语**：遭遇支持三档距带（`engaged` 近身 / `near` 中距 / `far` 远程），新增 `{ op: "set_zone", step: "closer"|"farther" | zone }` 与 `{ op: "delta_money", delta }` 原语（共 **20+ 效果原语**）。

---

## 一、「规则硬、AI 只演」与物理防剧透核心铁律

1. **真随机、数值与干涉全归卡内前端**：
   - 掷骰（CSPRNG `crypto.getRandomValues`）、暗骰、DC/目标阈值比对、大成功/大失败（含 `protect_fumble` / `shift_degree` / `mitigate`）、优劣势/奖惩骰、孤注一掷/消耗资源补过/闪回铺垫/筹码升档、HP/SAN/压力/时钟/牌堆/特技/队友与好感运算 **100% 在卡内前端完成**。
   - 前端通过 IndexedDB（`ek-trpg/<workId>/<convId>`，含 `dynLore` 与防刷骰锁）+ `< 1500` 字节压缩混淆检查点 `_trpg_ckpt`（`ektrpg3.` 静态索引元组 + 同步 Byte-LZ + XOR + Base64URL，兼容解码 `ektrpg1.`）保持双端存档、Anti-SL 防刷骰锁、删楼回滚与多开场切换。
2. **Zero-Digit AI 演出契约与防长局失忆（严禁 AI 替程序掷骰或报数）**：
   - 运行期只向 AI 暴露 **6 个零阿拉伯数字定性变量**：`契约_动作` / `契约_档` / `契约_必写` / `契约_禁写` / `契约_场景` / `契约_现状`（`<= 220` 字长局防失忆定性摘要，含称号/财富、资源定性、持有物、已揭/受污染线索、紧迫时钟、同行队友与 6 档定性好感）。
   - **AI 正文绝对禁止**输出骰子点数、成功率/DC 数字、剩余血量/理智/幸运/好感数字及内部 ID；守密人演法词条控制在 `<= 650` 字内。
3. **物理防剧透隔离（`VeilClue`）**：
   - 线索的 `truth`（幕后真相）、热点真实难度/DC、暗骰目标值、敌方隐藏底细 **只打入前端运行包 `window.__TRPG_PACK`，绝不写入设定库、`开场白`、`atmo`、`npc_tell` 或 `人物` 公开三项**。
4. **约束模型能改变的剧情事实**。计划由作者配表结算静态事件时，在作品设置关闭「允许 AI 直接结算已登记的剧情事件」（`规则.staticStoryEvents: false`）。把关键线索、物品、旗标、时钟、威胁与结局接进可达的程序效果。有 `when` 的结局按配置裁决。场景与动态事件继续按各自已登记的权限和条件处理。

---

## 二、Layer 0～3 零代码跑团搭建架构

| 层级 | 职责 | 覆盖能力 / 作者怎么用 |
|---|---|---|
| **Layer 0 · 焊死底层内核** | `prototype/跑团内核.js` 自动接管 | 5+1 种骰制（`d100_tier` / `ndm_sum` / `pool_count` / `pool_highest` / `vs_challenge_dice` + `usage_die` 消耗品）、4 种比较器、4 种掷后干涉、全套 17+ 效果原语（含 `on_shock`/`on_limit` 剧变、休整 `heal_polluted`、`生死与共` 挡杀、敌意 `damage_threat`/`interrupt_intent`、`grant_ability`/`trigger_ending`）、单层 DAG、`ektrpg3.` Byte-LZ 压缩与 6 项 0-Token 静态门禁。 |
| **Layer 1 · 4 套一键框架** | 开箱即用，支持「清空示例故事」 | ① **`coc7e`** · ② **`dnd5e`** · ③ **`bitd_horror`** · ④ **`pbta_mystery`**（均带预设专有 `init_tags`/`init_items`/`init_abilities`、主动特技、在场人物与结局骨架）。 |
| **Layer 2 · 全量下拉表 + AI 补丁** | ELE-023 可视化全编辑 | 在「🎲 跑团板块」直接编辑：作品与多开场路线、场景/出口/进场效果/热点五档效果与备选技能、VeilClue 线索、技能、特技、道具遗物、标签光环、人物与协同、威胁意图与击败奖赏、时钟走满效果、牌堆与牌面效果、结局（`triumph`/`neutral`/`ruin`）、属性资源休克极限效果、预设角色；支持粘贴增量 JSON 一键合并与孤儿引用重映射。 |
| **Layer 3 · 高阶规则积木（折叠）** | 零代码参数魔改主流规则 | 直接改 `dice_mode` / `comparator` / `count` / `sides` / `default_dc` / `crit_margin` / `nat20_shift` / `nat1_shift` / `hit_gte` / `explode_gte` / `limit` / `glitch_rule` / `danger_dice` / `fudge` / `vital_res` 与干涉消费资源，派生 PF2e、Shadowrun、VtM V5、Fate、Ironsworn、无限流与原创规则。 |

---

## 三、交互设计、剧情成长门禁与 UX 标准

1. **默认「🧭 自动判定」与两段式防误触（含取消与返回）**：
   - 默认隐藏底部手动技能条，由 `自动匹配行动` 自动识别「前往/返回某地」与「热点关键词+动词」，对话险境由守密人抛出 `@@CHK 技能|难度|事件|风险(low/mid/high)@@`（失手按 `vital_res` 自动扣损）；玩家可随时在「⚙ 模型与设定」切回手动技能栏。
   - 「自由前往 / 热点 / 道具 / 直接特技」点击先进入高亮确认卡，支持补充做法台词后发送或 `[✕ 取消]`；`🍵 稍作休整` 仅在 `safe_rest !== false` 场景生效并清洗受污染线索（同场景不刷屏）。
2. **统一 `@@EVT` 剧情变量、因果试炼与收下/婉拒回执**：
   - 正向成长（血脉/天赋/特技/技能/属性）须消耗真实骰赢/破局赚取的 `credit`（上限 2）；若 `credit == 0`，自动转为 `⚡ 奇遇领悟考验 [🎲 投骰领悟]`，通过方可得；**严禁用新建已完成目标在同一轮空套 `credit`**。
   - 无大因果支撑的 `好感|大升` 自动降为 `中升`；好感分 6 档零数字呈现（`生死相托`≥85～`几近决裂`<15），`>=85` 触发一次挡杀并加成协同技能，`<15` 决裂离队且不可再邀。
   - 正收益支持 `[✓ 收下]`/`[✕ 婉拒]`（同 `aid` 登记防轮询复活），负面代价不可拒绝。

---

## 四、复杂跑团卡模块化七阶段制作流水线与多 Agent 分工（Phase 0～6）

作者从工作台「一键制卡 / 诊断改卡」或手机极简工作台选「跑团」，填故事或设想，选择框架、界面样式和制作方式。

- **简单 · 复用底层（默认）**。复用已有骰制、属性、技能和资源。一次模型撰写场景、人物、谜团、热点与开场，程序负责校验和进卡。上游错误时保留原任务号，从当前失败步骤重试或继续。已经保存的输入和结果随原任务复用。
- **复杂 · 分块制作**。先读原文写场景与人物，并定好场景、人物、必要道具和威胁的共享 ID。再把机制和谜团分给当前所选模型的独立会话并行写作，各块只接所需摘要和索引，引用共用 ID。程序管理合并和检查，避免下游重复读取完整原文或重新生成底层数值。完成后直接取玩家 PNG 和可编辑工程 ZIP。

手工组织中大型跑团卡时按下表处理，先定结构和稳定 ID，再分场写作与合并。执行者与测试时点遵循项目现行 `AGENTS.md`。文学写作用 `living-character-narrative`，机械拼接用工坊或脚本。 [作者回编、发行与玩家验收](../../跑团模组制作指南.md#42-作者回编发行与玩家验收)

| 阶段 | 模块目标与职责 | 执行主体与模型铁律 | 本阶段产出与完成门禁 |
|---|---|---|---|
| **Phase 0 · 架构立项与框架定调** | 确定题材、视角、核心悬案真相、主线三线拓扑（起点→调查分支→高潮对质→多结局）与选用底层骨架（`coc7e` / `dnd5e` / `bitd_horror` / `pbta_mystery` / Layer 3 魔改）。 | **主 Agent 亲自统筹** | 一页设计蓝图（场景清单、3～5 条核心线索真假链、1～3 条开场定位、`openingRoutes`）；确认未启用 `战斗模组`。 |
| **Phase 1 · 数值骨架与能力池** | 配置属性、派生 DAG、核心资源（`vital_res`、`shock_gte`、`on_shock`、`on_limit`）、技能列表、2～4 个代表性标签/遗物被动、2～4 个主动特技（含 1 个 `combat` 战技）、预设角色骨架与可达到的多结局表。 | **主 Agent 定调 + `跑团规则库` 起步** | 所有数值 ID 确定并冻结（后续阶段只引用这些 ID，不随意改名）；`校验派生拓扑` 0 红。 |
| **Phase 2 · 场景拓扑与三层线索网** | 配置 `atmo`、`npc_tell`、相邻 `exits`、`locked_hint`、热点、`alt_skills`、五档 `outcomes`，以及 `surface` / `truth` / `polluted`。 | **场景与规则工位** | 给关键 `core_clue` 配可触发的非成功档 `unlock_clue`。写清各档代价、可达后续和恢复路径。 |
| **Phase 3 · 活人 NPC、遭遇、时钟牌堆与开场** | 编写 `人物` 公开档案（`public_appearance` / `voice_and_manner` / `known_gossip`）与入队协同、`威胁`、`时钟` / `牌堆`，并让每篇开场对应 `openingRoutes` 与宿主 `OPENINGS`。 | **叙事工位（加载 `living-character-narrative`）** | 开场给出可见对象和第一件马上可做的事，保留自由行动。人物档只含公开信息。结局 `type` 用 `triumph` / `neutral` / `ruin`。 |
| **Phase 4 · 增量补丁拼装与进卡落地** | 将 Phase 1～3 产物拼为 `应用增量补丁` JSON 导入工坊「🎲 跑团板块」（或脚本调用 `跑团规则库.应用增量补丁` + `规范化别名`），按第七节规范配好双档真彩 PNG 封面/方圆头像与一代 WebP/128k MP3（如有），点击 **「✦ 应用到卡里」**。 | **机械脚本 / 工坊 UI（0-Token 合并）** | 写入 `7` 个运行期变量、`跑团·守密人演法`、`跑团·本轮演出契约`、`跑团协议隐藏` 正则与公开场景/人物词条；非跑团内容 0 混入；`portrait` 与 `avatarCircle` 已分离。 |
| **Phase 5 · 导出门禁与定向样本** | 处理自动门禁的红错和黄项。相关模块完成后，按已登记的样本在工坊或决定的宿主检查受影响路径，保留原样本与轮次。 | **按项目约定的测试工位** | `redCount == 0`，黄项复核。实际样本与导出门禁各有回执。 |
| **Phase 6 · 同源双件与玩家验收** | 从「试玩与交付」导出玩家 PNG，经「工程备份」取得同批可编辑 ZIP。回编 ZIP 到独立工程，再用同批 PNG 进真实 ElecKoi 宿主，按原样本验收。 | **按项目约定的测试工位** | 记录同源作品身份、两件指纹及实际环境。第一件可做的行动、失利后如何继续、同档重开与未揭真相按本批范围核查。 |

先冻结共用 ID，再并行分发场景与人物。每条开场都应有可点击或可自由描述的首步。用 `keywords` 与 `alt_skills` 接住可信调查，把有效发现和代价分别落到 `outcomes`。从玩家当时能观察到什么写 `polluted`，并检查措辞是否间接暴露被遗漏的物件或位置。完整路径与海港调查范例见 [跑团模组制作指南](../../跑团模组制作指南.md#从第一件可做的事铺到调查结局)。

---

## 五、TRPG 2.0 完整字段、18 效果原语、`when` 微语法与全量协议速查

### 5.1 效果原语完整字典（用于 `outcomes.*` / `on_enter` / `on_defeat` / `on_full` / `on_shock` / `on_limit` / `effects`）

| `op` 原语 | 必填与常用字段 | 作用与防呆说明 |
|---|---|---|
| `mod_resource` | `target`, `delta`（或 `dice`）, `allow_mitigate` | 增减资源；支持标签减伤、亲密队友(`aff>=85`)挡杀、`shock_gte` 与 `on_limit`（内部防重入深度 2）。 |
| `tick_clock` | `target`, `delta` | 推进时钟；走满自动设 `clocks_fired` 并触发 `on_full`（回退则复位）。 |
| `unlock_clue` | `target`, `tier: "surface" \| "truth"` | 解锁线索；`truth` 不可被 `surface`/`pollute_clue` 降级，首解 `truth` 记 `+1 credit`。 |
| `pollute_clue` | `target` | 误导未解 `truth` 的线索，可在 `safe_rest` 场景休整洗清。 |
| `heal_polluted` | `target: "*" \| clue_id` | 洗净误导线索回归 `surface`。 |
| `add_tag` | `target`, `duration`（`-1` 永久） | 添加状态标签；同 `exclusiveGroup` 自动互斥替换。 |
| `remove_tag` | `target` | 移除指定标签。 |
| `grant_item` / `consume_item` | `target`, `count` | 获得/消耗静态道具（自动兼容 `charges` 与 `usage_die` 降档链并同步关联资源）。 |
| `move_scene` | `target` | 切换场景、清理 `ext_scene` 与旧场景休整锁、触发 `on_enter`（支持 `on_enter_once`）。 |
| `switch_phase` | `phase: "explore" \| "encounter"`, `threat_id` | 切入或退出遭遇战；退出时清理 `ab_used_*` 每战限次冷却。 |
| `damage_threat` | `delta` | 削减当前遭遇敌人 `hp_cur`；归零自动胜出并执行 `th.on_defeat`。 |
| `interrupt_intent` | 无 | 标记当前遭遇 `interrupted: true`，跳过本轮敌方意图反击。 |
| `grant_ability` | `target` | 解锁 `PACK.特技` 中的主动特技或法术。 |
| `trigger_ending` | `target` | 直接激活指定结局 `st.ending`，前端弹出结局卷宗。 |
| `set_flag` | `target`, `value`（默认 `true`） | 设置布尔旗标供 `when` 条件判断。 |
| `draw_deck` | `target`, `count` | 不放回抽牌（空堆自动洗弃牌重抽）并执行牌面 `effects`。 |
| `enqueue_followup` | `skill`, `difficulty` / `dc`, `blind`, `reason`, `outcomes` | 排入同级深度=1 连带反应检定（上限 3 条；子效果禁再入队）。 |
| `emit_contract` | `text` | 向本轮 `契约_必写` 追加一段定性演出提示（自动清洗数字）。 |

### 5.2 `when` 条件微语法（支持 `||` 与 `&&` 组合）

| 语法写法 | 含义 | Gate 2 / 4b 校验行为 |
|---|---|---|
| `scene==s_dock` / `phase==encounter` / `skill==spot` | 当前场景 / 阶段 / 本次检定技能 | 校验 `scene` / `skill` 存在 |
| `flag:key` / `!flag:key` | 旗标为真 / 不为真 | Gate 4b 检查出口/热点/结局/特技所需旗标全模组是否有处可设（引擎内置前缀 `done_/defeated_/entered_/rested_/bodyguard_used/broken_/limit_/ab_used_` 自动豁免） |
| `tag:id` / `!tag:id` | 持有 / 未持有静态或动态标签 | 校验标签 ID |
| `clue.cl_id==truth` / `!=surface` | 线索当前处于某档位（`truth`/`surface`/`polluted`） | 校验线索 ID |
| `item:id` / `!item:id` | 持有可用静态道具 | 校验道具 ID |
| `ability:id` / `!ability:id` | 已习得静态或动态特技 | 校验特技 ID |
| `party:npc_id` / `!party:npc_id` | 某 NPC 在同行队伍中 | 校验人物 ID |
| `aff.npc_id>=85` / `clock.clk_id>=3` | 人物好感数值 / 时钟进度对比（`< <= == >= >`） | 校验人物 / 时钟 ID |
| `resource.san<=45` / `threat_hp<=1` | 资源值 / 遭遇敌势对比 | 校验资源 ID |

### 5.3 AI 回复协议标签（`@@CHK` 与 19 类 `@@EVT`）

- **`@@CHK 技能|难度|悬念事件|风险|当前行动全名@@`**。确认玩家实际正在查证或冒险后再提议，通用检定省略末项。匹配现地作者行动时，程序复核场景、前置和技能，使用已登记的难度与后果。日常对话、回忆和谈论其他地点直接演出。玩家原话留在消息里，契约只投影简短行动。
- **`规则.dynamicGrantMode: narrative`**。允许玩家实际到达的临时外景和已经达成的约定持久化。短场景、临时人物与约定可以自由演出。目标完成只记进展，奖励、长期同行、正式证物和结局继续由程序执掌。调查推理团常与 `规则.staticStoryEvents: false` 配合。
- **`@@EVT 类型|参1|参2|参3@@`**（全部中英双别名兼容）：
  - `场景|名`（未知地名自动落 `ext_scene`）/ `外景|名|氛围`（`外景|返回` 退出）/ `线索|标题`（只升到 `surface`）/ `旗标|键|true/false` / `时钟|名|步数`
  - `道具|名|obtain或consume`（支持未知动态道具消耗）/ `新物品|名|效用` / `遭遇|名` / `突发遭遇|名|强中弱` / `脱战` / `目标|名|推进或完成`（同轮新建并完成无外因不奖 `credit`）
  - `血脉|名|正向/负面/正负共存|由头` / `天赋|名|...|由头` / `特技|名|关联技能|强度` / `技能|名|微升/小升/微降|由头`（支持 `dyn_skills` 二次精进）/ `属性|名|小升/微降|由头`
  - `入队|角色|简介` / `离队|角色` / `好感|角色|微升/小升/中升/大升/微降/小降/中降/大降|由头` / `财富|微增/消耗|由头` / `称号|名|由头` / `结局|标题或ID`

### 5.4 Layer 3 主流规则即插配方（无需改内核代码）

| 目标规则系 | 关键 `规则` 配置项 | 关键 `comparator` / 细节 |
|---|---|---|
| **PF2e** | `dice_mode: "ndm_sum", count: 1, sides: 20, crit_margin: 10, nat20_shift: 1, nat1_shift: 1` | `comparator: "gte_dc"`，超过/低于 DC 10 自动暴击/大败 |
| **Shadowrun** | `dice_mode: "pool_count", sides: 6, hit_gte: 5, explode_gte: 6, limit: 4, glitch_rule: "half_ones"` | `comparator: "gte_dc"`（`dc` 表示所需净命中数），`explode_gte: 6` 无限爆骰 |
| **VtM V5** | `dice_mode: "pool_count", sides: 10, hit_gte: 6, danger_dice: 2, danger_crit_face: 10, danger_fail_face: 1` | 自动判定饥渴暴走 `messyCrit` 与险情反噬 `dangerFail` |
| **Fate** | `dice_mode: "ndm_sum", count: 4, sides: 3, fudge: true, crit_margin: 3` | Gate 3 采用 `4dF` 精确分布计算，杜绝虚高概率误判 |
| **Ironsworn** | `dice_mode: "vs_challenge_dice"` + `bands: [{degree:"success",min:2},{degree:"partial",min:1,max:1},{degree:"failure",max:0}]` | `comparator: "band"`，双挑战骰同点数自动触发 `match_twist` |
| **双方对抗** | `dice_mode: "ndm_sum"` 或 `d100_tier` | `comparator: "opposed"`，支持热点固定 `opp_total` 或前端自动 `掷对抗值` |

---

## 六、6 项 0-Token 静态门禁与单 PNG 交付

导出前程序自动执行 `跑团内核.校验全部(..., { strictExport: true })`：
1. **Gate 1**：派生单层 DAG 无环 + 极端满载峰值 `_trpg_ckpt < 1500B`（`ektrpg3.`）。
2. **Gate 2**：100% 外键闭合（覆盖属性/派生/资源/技能/道具/标签/场景/出口/热点与备选技能/线索/威胁与弱点/时钟/牌堆/特技/人物/结局/预设初装/`开场路线`/`when` 条件）。
3. **Gate 3**：所有预设角色对可用非 `impossible`/`no_roll` 热点胜率 `> 0%`。
4. **Gate 4 & 4b**：所有 `core_clue` 在非成功档存在真实 `unlock_clue`；所有 `when` 中引用的 `flag:X`（场景出口/热点/结局/特技）全模组必须有处可设，防密室死锁。
5. **Gate 5**：物理防剧透（设定库、开场白、场景氛围/征兆、公开人物档禁漏 `truth` 多段切片）+ 零数字红线（标签光环/威胁意图/档位名禁止出现阿拉伯数字）。
6. **Gate 6**：词条 `< 40000` 字、零外部 CDN、卡内齐备 `跑团·守密人演法` 与 `跑团·本轮演出契约`。

门禁通过后，同一工程留单张 `.png` 玩家卡和可编辑 `.zip`。作者回编与玩家宿主的操作、证据要求见 [作者回编、发行与玩家验收](../../跑团模组制作指南.md#42-作者回编发行与玩家验收)。

---

## 七、单卡资产无失真压制与体积控制规范（以不失真为前提）

成品单卡以单个 `.png`（外层封面像素 `IDAT` + 内层 `ekZa` ZIP 挂载）交付，既要画面细腻耐看、声音清澈不破音，又要避免无意义重复与虚胖（ElecKoi 单卡解包硬上限 `96 MB`，理想分享体积 3～6 MB）。严格遵循以下无失真压制规程：

### 7.1 零失真四禁红线（严禁违规）
1. **严禁对渐变/插画封面做 PNG8（256 色）调色板量化**：水墨/暗夜光影/肤色渐变量化后极易出现色带断层，封面与头像一律保持 **24-bit 真彩 RGB（或 32-bit RGBA）无损 PNG**。
2. **严禁对已压缩的有损 WebP 或 `≤ 128 kbps` MP3 做二次有损重压**：二压只会叠加噪点与糊块；必须由原始母带或无损图一步压制到位，现有合规 WebP/MP3 原样保留。
3. **严禁将纯器乐 BGM 压成单声道或低采样率（`< 44.1 kHz` / `< 96 kbps`）**：会破坏声场与泛音细节。
4. **严禁把二进制副本放进 `vault/media/`**：图片与音频一律只存 `工程根目录/media/`，`vault/media/` 仅留 `manifest.json`（避双份打包）。

### 7.2 封面与方圆头像双档独立落盘（必做 · 防 4 份重复，单项立省 2～3.5 MB）
`server.mjs` 在 `card.avatarCircle` 留空时会自动把 `card.portrait` 同一张大图复制填满 `avatar.portrait`、`avatar.circle`、`avatar.square` 三个槽，连同外层 PNG `IDAT` 等于**把 1 MB+ 大图重复存 4 份**。必须拆开为双档真彩 PNG：
1. **封面立绘 `card.portrait`（`vault/cover.png`）**：按 ElecKoi 3:4 卡框对齐 `crop.js` 官方规格，**`480×640`～`600×800`**（LANCZOS 高品质重采样，24-bit 真彩 RGB PNG，`optimize=True, compress_level=9`，约 `520～830 KB`），保持 `2.3x～2.8x` 视网膜超清且满足 PNG 载体协议。
2. **方圆头像 `card.avatarCircle`（`vault/avatar-circle.png`）**：居中（人物/视觉重心）1:1 裁剪并重采样至 **`256×256`～`320×320`**（对齐 ElecKoi `250×250` 头像框），24-bit 真彩 RGB PNG，`optimize=True, compress_level=9`（约 `110～175 KB`，比默认套用 1.1 MB 大图省出 90% 且 `image/png` 零宿主 MIME 兼容风险）。

### 7.3 场景图 / 透明立绘 / 纯器乐音频一代压制标尺
| 资产类型 | 编码与参数标尺 | 说明 |
|---|---|---|
| 场景底图 / 剧情 CG | **一代 WebP `quality=85, method=6`**（`1280×720` 或原分辨率） | 单张 ~80～130 KB，视觉与原图几乎无别 |
| 透明底角色立绘 | **一代 RGBA WebP `quality=85~88, method=6`** | 保留完整 Alpha 通道，比 PNG 小 85% |
| 像素风 / 1px 细线 UI | **无损 WebP（`lossless=1`）或真彩 PNG** | 禁有损压制防锐边糊化 |
| 纯器乐 BGM（`#A*`） | **裸 WAV/FLAC 一代转 `128 kbps` 44.1 kHz 立体声 MP3**（时长 35～50s 循环） | 已有 `≤ 128 kbps` 立体声 MP3 直接原样复用 |
| 氛围环境音（`#A*`） | **96～128 kbps 44.1 kHz 立体声 MP3**（时长 35～50s 循环） | 切忌单声道与低采样刺耳压缩感 |

### 7.4 导出体积参考与拆包终检
- **参考体量**：纯文本/轻媒跑团卡 **1.5～3 MB**；带 3～6 张高清 WebP 底图 + 3 首立体声循环 BGM/环境音的富媒体单卡 **4～6 MB**。
- **导出必查**：抽查生成 `.png` 的外层 `IDAT` 与内层 `ekZa` 中 `portraits/0..2` 的大小与校验值——确认 `portraits/0` 为封面（`~500–830 KB`）、`portraits/1` 与 `portraits/2` 均指向轻量方圆头像（`~110–175 KB`），而非 4 份完全相同的 1 MB+ 封面副本。
