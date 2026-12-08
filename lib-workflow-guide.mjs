/* ============================================================
   lib-workflow-guide.mjs · 通用制卡流程总纲（AI 制卡必读唯一真源）
   ------------------------------------------------------------
   把分散在 分卡型制卡流程.md / 开放世界制卡流程.md / 战斗模组分步制作流程.md /
   前端美化制作流程.md / AI制卡说明书.md 的通用制卡标准流程整合为一份可直接注入
   所有 AI 制卡入口的总纲（/api/ai、一键制卡、接口速查、工作台 AI 面板、
   ElecKoi 创作工作室系统提示与 GET /api/ai/workflow-guide）。
   ============================================================ */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const 公开流程清单 = Object.freeze([
  { 文件: '世界构筑与多AI协作制卡流程.md', 名称: '世界构筑与多 AI 协作制卡流程（创世/扩展/40效果原子/评审会/无损改卡）', 适用: '手机极简一键制卡、全新造世界、相似世界观扩展、多子智能体评审与已有卡诊断改卡' },
  { 文件: 'skills/eleckoi-world-architect/SKILL.md', 别名: 'SKILL.md', 名称: 'ElecKoi World Architect Skill（修仙/通用自由世界构筑与无损改卡作业手册）', 适用: '修仙（cultivation）与通用自由世界（generic）创世、40效果原子落点与已有卡诊断改卡（宝可梦/Galgame 走各自独立 Skill）' },
  { 文件: 'skills/pokemon-card-architect/SKILL.md', 别名: 'pokemon-skill', 名称: 'Pokemon Card Architect Skill（宝可梦九世代全流程架构、1v1三阶赛事、双开局与跨卡零污染规范）', 适用: '专门制作或升级宝可梦角色卡（pokemon），含九世代72道馆、联盟四天王、八大师赛、Mod自选与变量瘦身隔离' },
  { 文件: 'skills/galgame-anime-architect/SKILL.md', 别名: 'galgame-skill', 名称: 'Galgame Anime Architect Skill（百万字二次元 Galgame 架构、性格心防五态与双开场规范）', 适用: '批量制作高质量二次元 Galgame 卡、双开场、剧情点强制主线与性格心防锁定' },
  { 文件: 'skills/galgame-anime-architect/references/anime-character-archetypes.md', 别名: 'anime-archetypes', 名称: '二次元 Galgame 人物思考回路、语气声道与去 AI 味标杆库', 适用: '日系校园/轻小说活人对话、潜台词留白、五态行为池与 10 大去 AI 味雷区' },
  { 文件: 'skills/galgame-anime-architect/references/anime-galgame-patterns.md', 别名: 'anime-patterns', 名称: '日系校园 Galgame 10 大经典剧情桥段原型与日常人际触发网格', 适用: '去 IP 化的经典主线三出口模板与 4 大日常人际支线触发链' },
  { 文件: 'skills/living-character-narrative/SKILL.md', 别名: 'living-narrative', 名称: 'Living Character Narrative Skill（活人角色情景心理五步法与去 AI 味文学规范）', 适用: '所有卡型的剧情对白、演出剧本、书信碑文与物品风味创作' },
  { 文件: 'skills/pure-instrumental-bgm/SKILL.md', 别名: 'bgm-skill', 名称: 'Pure Instrumental BGM Skill（纯器乐零人声 BGM 与 YuE2 LoRA 强制规范）', 适用: '角色卡与游戏场景/日常/探索/战斗 BGM 生成与转码压缩验收' },
  { 文件: '分卡型制卡流程.md', 名称: '分卡型制卡流程（从一篇文章到一张可玩的卡）', 适用: '所有卡型（普通 / Galgame / 修仙 / 通用战斗 / 专用旅程）总流程' },
  { 文件: '开放世界制卡流程.md', 名称: '开放世界制卡流程（多区域与大 cast 分批）', 适用: '多地域、多势力、成批 NPC（≥40 人）开放世界作品' },
  { 文件: '战斗模组分步制作流程.md', 名称: '战斗模组分步制作流程（24 项逐段配置）', 适用: '修仙 / 通用战斗 / 宝可梦世界、招式、装备、功法、商铺、工艺、破境与雷劫' },
  { 文件: '前端美化制作流程.md', 名称: '前端美化制作流程（界面与模板规范）', 适用: '普通卡状态栏、修仙问道开局建角、Galgame 舞台与战斗面板定制' },
  { 文件: 'AI制卡说明书.md', 名称: 'AI 制卡说明书（卡数据契约与体检红线）', 适用: '设定库 / 变量 / EJS / 正则 / 导图 / 素材代号完整数据契约' },
])

export function 通用制卡流程总纲({ 精简 = false } = {}) {
  if (精简) {
    return [
      '【ElecKoi 通用制卡标准流程总纲（AI 制卡必读）】',
      '1. 开工确认单（一次确认 4 项）：① 作品卡型（纯普通 / AI Galgame / 普通×修仙 / 普通×通用战斗 / 开放世界分批 / 专用旅程）与玩家身份目标；② 启用功能与暂缓项；③ 素材策略（已有素材 / 内置库 / 暂缓可选素材）；④ 战斗规则与首战双方（涉及战斗时）。',
      '2. 十步通用流程：① 登记作品与稳定 ID → ② 拆原文（人物/地点/规则/事件/后果）→ ③ 确定玩家与新局建角（修仙用模板 xiuxian-creation-page 与 /api/card/cultivation-opening）→ ④ 建人物（每人一条、保留原文性格边界、关键词含常驻地名防按需查找落空）→ ⑤ 铺世界与四层注意力分散 → ⑥ 定变量（只给会变的值建变量，程序结算真值）→ ⑦ 排可玩事件与导图连线（起因/经过/结果、全分支有出口）→ ⑧ 控制当轮投放（EJS 一律 concept/code/ondemand）→ ⑨ 写第一屏开场（地点/人物/当下变化/留给玩家决定）→ ⑩ 体检清红并导出同批玩家 PNG + 可编辑工程 ZIP。',
      '3. 核心架构硬红线（v2.01.00295~00313）：',
      '   · 行动建议：非宝可梦卡默认开启每轮 AI 主动三选一（每轮剧情候选: true），正文字段末行带 `@@O 行动一｜行动二｜行动三@@`（互异、贴合现场、不锁死主线、常留自由输入）。',
      '   · 注意力与 Token 软体检：不设死常驻条数上限，按常驻总字数/估算 Token 控体量（手工常驻建议精炼、严禁把制卡期 `<人物>/<演法>` 写入运行期常驻；导出时亦自动剥离）；角色阶段 EJS 默认带在场 0 字节门控；大 cast（>12 NPC）普通好感合流为单条动态 EJS `普通好感·在场态度`（陌生人 0 字节）；装备/道具/功法/招式/商铺/配方放前端程序数据。',
      '   · 多开场与建角统一口径：按题材/需求写 1～3 个真正不同身份或起点的开场（绝不强制凑数）；`>=2` 开场时 Galgame `#form` 与普通/战斗开局页均自动提供原生多开场选择器并同步应用对应 `variableVersionId` / 变量初值（开场 `vars` 只写剧情状态，严禁覆盖玩家已选的代言档位与回复字数偏好）；全卡玩家名统一用 `姓名`（`read_mode: required`，禁建冗余 `玩家名`）。',
      '   · Gal 双轨好感闭环与 `A27~A32` 硬检（00313~00318+）：凡声明 `好感度_*` 的 Gal 卡，导图关键/支线事件必须配置 `关系影响`（`好感度_* / 心墙_*`）、将受影响角色列入节点 `人物`、在变量表声明 `心墙_*`（`0..100`），并设合法 `规模`（`小 / 中(标准，解锁 50→80) / 大(里程碑，解锁 80→100)`）；日常对话明显触动/冒犯时在回复末尾写无数字定性信号 `@@H 角色名 +小/+中/+大 简短原因@@`（前端按心墙阻力自动折算）；事件词条 `结果` 必须写具体可判定的完成动作，严禁抄入制卡元术语；可重入计数统一用编译器生成的 `次数_<事件键>`（禁手造 `次数_S_*` 孤儿计数，`A27`）；五态性格锁禁写 `wall > 30 && wall <= 50` 降墙倒退空洞（`A28`）；EJS `getvar(...)` 仅读已声明变量或 `_演出素材现场` / `当前节点`（禁臆造 `当前场景`，`A30`）；`agent_selection_hint` 人工浓缩完整短句禁 `.slice()` 残句（`A31`）；严禁空 `<say>/<narrate>` 标签或纯元数据无台词空 `【屏】`（`A32`）。',
      '   · 演出、12→9 近义表情回退、精简场景包、流式连续接力角色语音与配音呼吸句（00317+）：Gal 立绘支持 12 表情并内置精简 6/8/9 套图近义无损回退（`思考→平静 / 担忧→难过 / 坚定→干劲`）；支持一键挂载内置场景包（含 `campus_urban_compact`，严禁春夏秋雪违背常识组合，音频默认 `.mp3`）；HUD 自动隐藏玩家所扮演主角自己的好感条、禁暴露 `强锁/弱锁/裂隙/破壁` 等内部黑话；零 Token 前端 `voiceCards` 配合 12 语音平台并行/防限流策略（大模型流式输出期间每闭合一句 `</say>` 即连续入队预合成，首句单发抢跑、后续句按 `Batch(2~3)` 或云端多路持续接力，点进在途批次中的下一句无缝复用不掀锅；旁白默认不读可选开，主角默认关；本地大模型推荐 8G+ 显卡，仅 `Qwen3-TTS 1.7B` 走单卡 GPU Tensor Batch `8G=3/12G=4/16G+=6`，其余 4 种本地引擎保护为 `1` 句串行预载，7 种云端 API 分 `2~3` 路并发遇 `429` 自动退避；内存保留最近 3~4 轮录音，回看已释放旧轮次按 `回复组` 限定在该次 AI 回复范围自动补生成）；单条 `<say>` 控制在 `20～45` 字呼吸句（长独白用 `<narrate>` 微动作切开），沉默一律写 `<narrate>`，严禁 `<say>……</say>` 纯标点空台词（`A29`）；所有场景/探索/战斗 BGM 一律纯器乐禁人声（本地 YuE2 须挂 `yue2-instrumental-kto` LoRA）。',
      '   · 全卡型全屏边界与世界构筑/无损改卡：Galgame 视觉舞台卡（`gal-say-*`）顶栏自带自适应全屏（不支持系统 Fullscreen API 的 iOS/内嵌 WebView 自动隐藏按钮并以 `100dvh` 铺满），普通剧情与宝可梦（`总页` 单栏阅读流）不设全屏按钮；全新世界按轻快/标准/丰富三档构筑 `eleckoi.free-world` 并严守 40 种效果原子落点；改已有卡一律走安全副本并另存为新角色，绝不覆盖原卡。',
      '   · 分卡型 Skill 物理隔离（00308+）：四类卡型严格隔离——宝可梦卡走 `?doc=pokemon-skill`（含 10 项自选 Mod 与 192 件神兽本命馈赠、设定库零等级数字八阶按需判定、动态路人 NPC `训练家队伍_档` 持久差分记忆、19 种精灵球 + 五档个体值 + 全链路 `✨闪光` + 洛托姆图鉴、`@@J/@@G/@@O` 战外培育/进化/商店/中心闭环，严禁声明修仙/通用专属变量），AI Galgame 卡走 `?doc=galgame-skill`，修仙/通用战斗卡走 `?doc=SKILL.md`，纯普通剧情卡走 `分卡型制卡流程.md`；台词创作统一遵循 `?doc=living-narrative`，BGM 遵循 `?doc=bgm-skill`。',
      '   · 详版接口与流程：随时读 `GET /api/ai/workflow-guide`（`?doc=世界构筑与多AI协作制卡流程.md` / `?doc=SKILL.md` / `?doc=pokemon-skill` / `?doc=galgame-skill`）、`vault/接口速查.md` 及随包流程文档。',
    ].join('\n')
  }

  return [
    '# ElecKoi 通用制卡标准流程总纲（AI 制卡必读）',
    '',
    '> 本总纲由制卡器内置并自动同步至工作台 AI 面板、`/api/ai/*` 系统提示、`vault/接口速查.md`、`GET /api/ai/workflow-guide` 与 ElecKoi 创作工作室。',
    '',
    '## 一、开工前只确认一张制作单（4 行定调）',
    '1. **作品类型与玩家身份**：纯普通剧情 / AI Galgame / 普通×修仙战斗 / 普通×通用战斗 / 多地域开放世界 / 宝可梦专用旅程；写清玩家扮演谁、开场处境与第一件可做的事。',
    '2. **启用与暂缓功能**：只启用本作真正用到的模块（好感/关系阶段、时间线、商铺、四工艺、破境试炼、同行等），无依据或冲突项先暂缓。',
    '3. **素材与媒体策略**：优先复用已有或内置素材库；明确可选媒体缺失时是暂缓（用默认舞台）还是先补图；**除明确要求的主题歌/OP 外，所有 BGM 必须纯器乐、严禁人声**（本机 YuE2 须挂 `yue2-instrumental-kto` LoRA）。',
    '4. **战斗与首战确认**（有战斗时）：明确世界规则、首战玩家与对手原句，以及是否授权 AI 按规则补齐基础档与制作参数。',
    '',
    '## 二、通用十步制作流程（所有卡型适用）',
    '1. **登记作品**：新建或打开已有工程，保留稳定作品 ID；修改已有成品前先备份工程。',
    '2. **拆原文**：按章提取地点、出场人物、世界规则、公开事实、隐秘线索、可选行动与明确后果；超 60000 字长篇先建总纲工程再分批增补。',
    '3. **确定玩家与建角**：配置新局玩家自设（姓名/称谓/性格/简介）；**修仙卡**默认启用修仙问道开局建角（内置模板 `xiuxian-creation-page`，配置接口 `GET/POST /api/card/cultivation-opening`，含男女双选、四档灵根资质+五行、七维加点、出身、先天命格、入门功法与随机摇签）。',
    '4. **建人物**：每人一条词条，写清姓名/别名、身份、性格、喜恶、目标、顾虑与说话节奏；**按需/关键词人物的关键词应同时包含姓名与常驻地点简称**，避免 AI 在场查人物时 `not_found`。',
    '5. **铺世界与四层 AI 注意力分散（防 Token 膨胀）**：',
    '   - **常驻纯文本层**：严格克制（只放输出协议、角色基调、世界总纲），不把全量百科塞进常驻。',
    '   - **动态 EJS 投影层**（一律 `concept` / `code` / `ondemand`）：仅投影本轮在场人物态度与已保存程序事实；**NPC > 12 人时普通好感合流为单条 `普通好感·在场态度`（陌生人 0 字节）**。',
    '   - **按需/关键词设定层**：人物详情、地域志、支线事件按关键词或事件控制按需投放。',
    '   - **前端程序真值层**：装备、道具、功法、招式、商铺货架、四工艺配方、战斗数值一律进前端程序数据，不占设定库。',
    '6. **定变量**：只把会随剧情变化的事实做成变量，注明类型、初值、范围、唯一写入者与读取方；程序结算真值，AI 只据程序回执写演出。',
    '7. **排可玩事件与导图连线**：事件按「起因 / 经过 / 结果」编写；导图连线写玩家能看懂的行动文本（禁抄内部事件名或导演注解），保证每个分支有出口、可返回、主支线闭环。',
    '8. **控制当轮投放与媒体演出**：媒体在正文或关联中只写已登记代号（`#B` 背景 / `#P` 立绘 / `#A` 音频 / `#V` 视频）；普通卡与战斗卡的 `#B*` 场景图通过 `关联` 绑定节点/场景，到站自动切换全屏氛围底图并跨重开恢复。',
    '9. **写第一屏开场**：建立地点、时间、在场人物、一个清晰变化与留给玩家的自由决定；开场变量初值与首节点完全对齐。',
    '10. **体检、实机核验与同批双件交付**：先清格式体检红项与导图死路，再从同一已保存工程配对导出**玩家卡 PNG + 可编辑工程 ZIP**，并在真实宿主核对开局建角、多轮对话、候选选项、场景切幕、商铺/战斗结算与重开恢复。',
    '',
    '## 三、分卡型直达与 v2.01.00313 关键能力',
    '- **纯普通剧情卡**：普通聊天呈现（`总页` 响应式单栏阅读流，`100dvh` 手机原生铺满，无需系统全屏按钮）+ 状态栏 + 导图事件 + 默认 AI 主动三选一（`@@O 行动一｜行动二｜行动三@@`）+ 自由输入；多开场（`≥2`）在开局建角页自动展示原生开场选择器，且切换开场保留玩家已选的代言档位与字数偏好。',
    '- **AI Galgame 卡**：六档关系阶段 + 角色阶段动态在场 0 字节门控、**双轨好感闭环与 `A27` 五项硬检**（导图事件必配 `关系影响` 与 `规模: 小/中(标准 50→80)/大(里程碑 80→100)`、受影响人入节点 `人物`、声明 `心墙_*`、事件 `结果` 严禁抄制卡元术语；日常明显触动/冒犯用 `@@H 角色名 +小/+中/+大 简短原因@@` 无数字定性微调）、HUD 自动隐藏玩家当前所扮演主角自己的好感条、支持负数下限档位自然回退（严禁暴露 `强锁/弱锁/裂隙/破壁` 等内部术语）、立绘 **12 表情**、内置精简场景包 `campus_urban_compact`（剔除春夏秋雪/霜违背常识项、无季节变量自动精简、音频默认 `.mp3`）、**零 Token 前端 `manifest.voiceCards` + 12 语音平台并行/防限流网关与按轮（`回复组`）回看补配音**（旁白默认不读但玩家可选开启，主角默认关；本地大模型推荐 8GB+ 显卡，仅 `Qwen3-TTS 1.7B` 启用单卡 GPU Tensor Batch `8G=3/12G=4/16G+=6`，其余 4 类本地模型自动 `1` 句串行预载，7 类云端 API 按限流分 `2~3` 路并发并遇 `429` 自动退避降级；单条 `<say>` 控制在 `20～45` 字呼吸句且禁纯省略号 `<say>……</say>`；内存延迟保留 3~4 轮录音，回看已释放旧轮次时按该次 AI 回复 `回复组` 范围自动重生成）、顶栏自适应全屏（不支持系统全屏的手机 WebView 自动隐藏按钮），以及导出前 1-based `#P1` 短号检查与实体 ZIP 零死链终检。',
    '- **常驻与注意力预算原则**：不设死常驻条数上限，按常驻总字数/估算 Token 控体量（工作台与编译链提供非阻断式注意力软体检，并自动在导出时剥离运行期无用的制卡期 `<人物>/<演法>` 规范段）；全卡玩家名统一使用 `姓名`（`read_mode: required`，禁建冗余 `玩家名`）。',
    '- **普通 × 修仙 / 通用战斗卡**：先在「造世界」定属性/五行克制/状态/品阶/功法/装备/破境关卡，再在「战斗模组」配招式/人物档/教习/商铺/四工艺；默认开启 AI 主动三选一（`每轮剧情候选: true`，不锁死路线，常留自由输入）。',
    '- **大型开放世界卡**：同一工程按世界 → 人物 → 路线 → 玩法分批推进，稳定 ID 保持不变；严守四层注意力分散，确保常驻 System Prompt 保持精炼。',
    '- **专用旅程（宝可梦）**：独立加载 `skills/pokemon-card-architect/SKILL.md`（`?doc=pokemon-skill`），包含 1518 图鉴开局自选 + 10 项玩家自选 Mod（含 71 种神兽/幻兽掉落 192 件本命馈赠）、任意角色与随机路人切磋即时 `@@K` 入战、设定库零具体等级数字八阶按需判定、前端 `训练家队伍_档` 持久阵容差分记忆、19 种精灵球 + 五档个体值 + 五面全链路 `✨闪光` + 洛托姆图鉴、`@@J/@@G/@@O` 战外培育/进化/商店/中心闭环、全程 1v1 单打与八道馆→地区联盟→八大师三阶赛事；严禁混入修仙/通用专属变量或 Galgame 标签协议。',
    '',
    '## 四、详版流程与工作台接口速查',
    '- `GET /api/ai/workflow-guide`：获取本总纲 JSON（加 `?format=md` 返回 Markdown；加 `?doc=SKILL.md`、`?doc=pokemon-skill`、`?doc=galgame-skill`、`?doc=living-narrative` 或 `?doc=bgm-skill` 读取详版）。',
    '- `GET /api/接口速查` / `vault/接口速查.md`：读取当前工程真实变量、媒体代号、导图与套装模板接口清单。',
    '- `GET /api/auto-background/builtin-packs` · `POST /api/auto-background/mount-builtin-pack`：查询并一键挂载内置四季/精简场景包（含 `campus_urban_compact`，自动防膨胀）。',
    '- `GET /api/tts/pack` · `GET /api/tts/scan-local` · `POST /api/tts/voices` · `POST /api/tts/speech` · `POST /api/tts/speech-batch` · `POST /api/media/compress-wav`：角色语音 14 声线包、12 平台单句/多角色批合成 TTS 代理网关与工程 WAV 一键压 MP3 接口。',
    '- `GET / POST /api/card/cultivation-opening`：读写修仙问道开局建角配置（内置模板 `xiuxian-creation-page`）。',
    '- 详版随包文档：`世界构筑与多AI协作制卡流程.md` · `skills/eleckoi-world-architect/SKILL.md` · `skills/pokemon-card-architect/SKILL.md` · `skills/galgame-anime-architect/SKILL.md` · `skills/living-character-narrative/SKILL.md` · `skills/pure-instrumental-bgm/SKILL.md` · `分卡型制卡流程.md` · `开放世界制卡流程.md` · `战斗模组分步制作流程.md` · `前端美化制作流程.md` · `AI制卡说明书.md`。',
  ].join('\n')
}

export function 读取流程文档(根, 文件名) {
  const 找 = String(文件名 || '').trim()
  const 项 = 公开流程清单.find(x => x.文件 === 找 || (x.别名 && x.别名 === 找))
  if (!项) return null
  for (const 路 of [join(根, 'plugin', 项.文件), join(根, 项.文件), join(根, '..', 项.文件)]) {
    try {
      if (existsSync(路)) return { ...项, 内容: readFileSync(路, 'utf8') }
    } catch {}
  }
  return null
}

export function 工作流接口响应(根, 查询) {
  const doc = String(查询?.get?.('doc') || '').trim()
  const format = String(查询?.get?.('format') || '').trim().toLowerCase()
  const brief = 查询?.get?.('brief') === '1'
  if (doc) {
    const 读 = 读取流程文档(根, doc)
    if (!读) return { status: 404, type: 'application/json; charset=utf-8', body: JSON.stringify({ ok: false, error: '未找到指定流程文档，允许列表：' + 公开流程清单.map(x => x.文件).join('、') }) }
    if (format === 'md' || format === 'text') return { status: 200, type: 'text/markdown; charset=utf-8', body: 读.内容 }
    return { status: 200, type: 'application/json; charset=utf-8', body: JSON.stringify({ ok: true, doc: 读.文件, 名称: 读.名称, 适用: 读.适用, 内容: 读.内容 }) }
  }
  const md = 通用制卡流程总纲({ 精简: brief })
  if (format === 'md' || format === 'text') return { status: 200, type: 'text/markdown; charset=utf-8', body: md }
  return {
    status: 200,
    type: 'application/json; charset=utf-8',
    body: JSON.stringify({
      ok: true,
      版本: '00318',
      总纲: md,
      精简版: 通用制卡流程总纲({ 精简: true }),
      详版文档: 公开流程清单.map(x => ({ ...x, 读取接口: '/api/ai/workflow-guide?doc=' + encodeURIComponent(x.文件) + '&format=md' })),
      关联接口: [
        '/api/ai/workflow-guide',
        '/api/接口速查',
        '/api/auto-background/builtin-packs',
        '/api/auto-background/mount-builtin-pack',
        '/api/tts/pack',
        '/api/tts/scan-local',
        '/api/tts/voices',
        '/api/tts/speech',
        '/api/tts/speech-batch',
        '/api/media/compress-wav',
        '/api/card/cultivation-opening',
        '/api/ai/one-click-card',
        '/api/ai/make-card',
      ],
    }, null, 2),
  }
}
