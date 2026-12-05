# ElecKoi 卡制作器插件（eleckoi-card-runtime · v2.01.00299）

> **⚡ 一键制卡与无损诊断改卡直达（PC & 手机通用，AI 与作者第一眼入口）**
> - **页面入口**：手机端打开侧边栏「写卡工作台」默认直入极简首页「✨ 一键制卡 / 🩺 诊断改卡」；PC 完整工作台顶栏亦常驻显眼按钮 **`✨ 一键制卡 / 诊断改卡`**（直链 `http://127.0.0.1:7317/?mobile=1`）。
> - **6 步一键制卡 API**：`POST /api/mobile/world-job/start`（策略判定 → 世界总架构师 → 战斗数值师[40种引擎效果原子] → 叙事活人编剧 → 四角色世界评审会 → 写入工程；支持 `/retry` 断点续跑与 `/reset` 重来）。
> - **已有卡无损诊断改卡（原卡 0 覆盖，支持最高 512 MB 大卡零 Base64 直读）**：`GET /api/mobile/characters` → `POST /load` → `POST /diagnose`（AI 诊断方框）→ `POST /chat-edit` → `POST /undo` → `POST /import-new`（强制另存为新角色）。
> - **v2.01.00295～00298 核心升级**：12 表情立绘（含 `幸福/哭泣`）· 4 套内置四季晴雨雪自由场景包一键挂载（`/api/auto-background/builtin-packs` & `/mount-builtin-pack` + `放学后/课后/午休/半夜` 时段别名兜底）· 全卡型建角页原生多开场选择器（统一 `姓名`）· Galgame `#form` 联动换肤与 CG 开场图 · `ach_rel60` 未入局门控与初值基线 · 变量 `最小/最大` AST 范围夹取 · 导出前 `#P1` 短号与实体 ZIP 零死链终检 · 运行期自动剥离制卡期 `<人物>/<演法>` 规范段并按常驻总字数/Token 软体检（不设死条数上限）。
> - **全部公开分卡型流程与创世/Galgame Skill**：`GET /api/ai/workflow-guide?format=md`（`?doc=SKILL.md` / `?doc=galgame-skill` / `?doc=世界构筑与多AI协作制卡流程.md`）。

装在 ElecKoi 的 DSH 用户 profile 里，提供侧边栏「写卡工作台」入口，并在每轮生成前做卡运行时投影和常驻 EJS 预渲染。

**它不是 ElecKoi 本体，也不改 `Program Files`。** 插件只改用户 profile：复制到 `node_modules`，并在 profile 的 `package.json` 里登记依赖和 bundle。

---

## 三个东西，别混

| 对象 | 是什么 | 怎么用 |
|---|---|---|
| **本插件** | DSH 制卡器插件，装进 ElecKoi 的 profile | `node install.mjs`，然后从侧边栏进入 |
| **ElecKoi 原生卡 JSON** | 卡文件，ElecKoi 自己直接导入 | 在 ElecKoi 里导入卡，**不是插件** |
| **角色前端 ZIP** | 角色前端包 | 在 ElecKoi 里按角色前端导入，**不是插件** |
| **宝可梦前端 ZIP** | 游戏前端包 | **绝不要当成插件安装** |

---

## 当前实际行为

### 1. 侧边栏入口 + 面板

客户端半边在 `main` 和 `sidebar.panellist` 用同一个 key 配对注册：侧边栏出现「写卡工作台」，点开后切到对应页面。

页面里是 **iframe**，加载插件随附的工作室本地服务（默认 `http://127.0.0.1:7317`）。这不是宿主原生控件，也不是「没有本地服务」——工作台本来就是本地 Node 服务。

**默认不弹外部浏览器。** 个人使用时直接点侧边栏入口即可，不需要自己开命令行或手起网页。

只有在这些情况下才可能打开外部浏览器：

- 配置里显式写了 `studio.openBrowser: true`；
- 宿主不支持客户端插件，只能走旧的注入按钮；
- 你主动点旧版「做卡」按钮（当前宿主已有客户端插件时，旧入口会退让）。

### 2. 工作台随插件启动

宿主半边加载时会调用插件随附的 `工作室/server.mjs`，并处理：

- 端口占用时跟着服务端切换到实际端口；
- 工作台掉线时用看门狗尝试拉回；
- 插件卸载时停掉自己起的实例（接管来的孤儿按端口回收）。

`/dsh-card-studio/status` 返回 `ready` / `external` / `starting` / `failed` / `off`，面板顶部的提示和「重试」按钮靠它判断。

### 3. 卡运行时半边

每轮 `prepare` 会：

- 读取工程的 `vault/runtime-card.json`；
- 计算条目档位，写入本轮输入的 `settingLibraryBaseline.projected`；
- 把标成常驻的 EJS 预先渲染成纯文本；
- `afterSave` 按会话保存运行时状态；`prepareRestore` 支持回退。

**能力边界：** 当前宿主是否完整消费 `prepare` 对副本的修改、并让最终提示词体现出来，尚缺完整的当前宿主消费证据。因此：

- 不能写「插件改不了任何东西」；
- 也不能写「插件已经完全控制最终提示词」；
- 常驻 EJS 的预渲染代码已实现，但「AI 实际读到了渲染后的 EJS」还没有端到端证据。

---

## 安装

### 方式一：安卓手机 / ElecKoi（DSH 手机版）免 Root 一键安装（推荐手机用户）

无需电脑、无需 Root、无需命令行：

1. 前往 GitHub Releases 下载标准插件包 **`eleckoi-card-runtime-2.1.299.tgz`**（约 39 MB）到手机「下载」目录；
2. 打开手机上的 **ElecKoi（安卓 DSH 手机版，建议 0.3.14+）**；
3. 点左上角菜单图标 **`☰`** → 点 **「插件」**；
4. 点右上角黑色 **`+ ▼`** 按钮 → 点 **「安装第三方插件」**；
5. 点 **「选择本地插件包」** 选中刚下载的 `eleckoi-card-runtime-2.1.299.tgz`（或直接把 Release 里的 `.tgz` 下载链接粘贴到输入框）→ 点 **「安装」**；
6. 安装完成后点 **「立即启用」**，等待几秒自动拉起本地工作台；
7. 再次点左上角 **`☰`**，即可看到 **「写卡工作台」**，点开默认进入手机极简首页「一键制卡」，顶栏可切「诊断改卡」（读取现有角色卡 → AI 诊断方框 → 对话改卡 → 另存为新角色，绝不覆盖原卡）。

> 桌面版 ElecKoi 的「插件 → 安装第三方插件」也同样支持直接选择该 `.tgz` 插件包安装。

### 方式二：PC 端安装脚本（桌面版完整离线素材推荐）

在 `plugin/` 目录下：

```bash
node install.mjs                 # 安装到默认 profile
node install.mjs --dry           # 只预览，不改文件
node install.mjs --uninstall     # 卸载登记
node install.mjs --root "D:\你的工作室目录"   # 装完顺便写配置
node install.mjs --help          # 只看用法
```

脚本会：

- 把插件复制到 profile 的 `node_modules/eleckoi-card-runtime`；
- 先备份 profile 的 `package.json`；
- 在 `dependencies` 加一行，在 `dsh.profile.bundles` 加一行；
- 复制中途失败时保留旧目录，不会留下半个插件。
- 只迁移白名单用户数据：`工作室/projects`、`工作室/skins`、`工作室/prefs.json`、`工作室/ai.json`，以及作者级 `工作室/data/effect-library.json`、`工作室/data/template-library.json`；`data/` 其余文件按发行包更新。

**升级/修复入口统一用 `node install.mjs`**（`tools/对比已安装.mjs --修` 也会调用它）。仓库根与 `工作室/` 里的 `install-plugin.mjs` 只作独立安装/救援入口，不要当作日常 Ele 整包升级入口。

**只改用户 profile，不碰 `Program Files`，不改 ElecKoi 本体。**

### 手工安装（一般不需要）

安装位置：

```
%APPDATA%\eleckoi-desktop\dsh-runtime\home\profiles\desktop\node_modules\eleckoi-card-runtime
```

profile 的 `package.json` 需要同时有两处：

```json
{
  "dependencies": {
    "eleckoi-card-runtime": "file:./node_modules/eleckoi-card-runtime"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "eleckoi-card-runtime"
      ]
    }
  }
}
```

- `dependencies` 让 profile 认得这个包；
- `dsh.profile.bundles` 决定加载它，缺这一行不会按预期加载；
- 包里的 `exports["./client"]` 和 `dsh.client.platform = "web"` 是客户端半边被 DSH 读取的契约，不要删除。

---

## 配置

配置和日志在 `DSH_HOME` 下。ElecKoi 桌面版通常是：

```
%APPDATA%\eleckoi-desktop\dsh-runtime\home\eleckoi-card-runtime.json
```

未设置 `DSH_HOME` 时回退到 `%USERPROFILE%\.dsh`。

```json
{
  "root": "D:\\我的卡工作室",
  "project": "我的卡",
  "strict": true,
  "byCharacter": {
    "星尘物语": { "project": "stardust" },
    "潮汐灯塔": { "root": "E:\\另一间工作室", "project": "tidewatch" }
  },
  "studio": {
    "port": 7317,
    "openBrowser": false
  }
}
```

| 字段 | 意思 |
|---|---|
| `root` | 工作室目录（含 `server.mjs` 或 `projects/`）；无效时回退到插件自带的 `工作室/` |
| `project` | 默认工程名 |
| `strict` | 找不到映射时，不再静默退回默认工程 |
| `byCharacter` | 角色名 → 工程。字符串值是另一个工程根目录；对象值可同时指定 `root` 和 `project` |
| `studio.port` | 工作台端口，默认 7317 |
| `studio.openBrowser` | 是否在启动时打开外部浏览器，默认 `false` |
| `studio.browser` | 指定浏览器 exe 路径（仅打开外部浏览器时有用） |
| `studio.autoStart` | 是否自动启动工作台，默认 `true` |
| `studio.node` | 指定 Node 路径；默认跟 ElecKoi 绑定 |

### strict 与 byCharacter 的实际规则

一轮开始时按这个顺序找卡：

1. `byCharacter` 里有没有这个角色；
2. 角色名是否与某个工程名完全一致（会忽略 `(1)` 这类导入后缀）；
3. 仅在 `strict: false` 时，检查工作室里是否只有一张「做完了」的卡（有 `vault/runtime-card.json`）；
4. 以上都没有时：
   - `strict: false` → 用默认 `project`；
   - `strict: true` → 这一轮什么都不做，并在日志里点名一次。

`strict: true` 接受显式映射或同名工程；两者都没有时本轮不投影。即使只存在一个工程，也不能据此认定它属于当前角色。缺少匹配时查看日志中的角色名，并在工作台核对工程或配置映射。

### 作者绑定的实际含义（阶段注入）

阶段注入走的是单独的函数 `resolveStageProject`，不沿用上面的单工程/默认工程兜底。它只接受两种绑定：

1. `eleckoi-card-runtime.json` 的 `byCharacter` 显式映射；
2. **运行卡卡名别名**：工作室工程目录名，或该工程 `vault/runtime-card.json` 里的 `card.name` / `card.title` / `project`，与当前角色名一致（忽略 `(1)` 这类导入后缀）。

因此 `strict: true` + `byCharacter: {}` 是有效配置：只要运行卡的卡名（或工程目录名）与角色名一致，阶段仍会注入；对不上就不注入，不会把工作室里唯一一张卡或默认工程静默塞给角色。

- “别名”来自工作台写出的运行卡，不是 ElecKoi 里角色名的模糊匹配。
- 普通卡即使和 Galgame 工程并存，也不会因为“只有一张 Galgame”而拿到阶段。
- `byCharacter` 的字符串值仍是另一个工程根目录；对象值可同时指定 `root` 和 `project`。

### 0.3.4 验证状态

2026-11-20 在 ElecKoi `0.3.4.0` 隔离宿主补验了两条：真实工作台生成、带关系阶段的 Galgame 在默认 `strict: true` + 空 `byCharacter` 下按运行卡卡名 `阿棠` 绑定，首出站 system 与原生 `eleckoi_read_setting_files` 工具结果均含当前阶段；B1 实际成品（普通卡 ZIP）首出站与工具读取均无阶段。该次使用本机回环合成模型，只证明出站请求、system 段与工具结果，不证明真实模型演出、正式发布件或手机。原 A–E 五项未重跑；证据见 `_tmp/g03-g04-author/g03-supplement-20261120/supplement-result.json`。

---

## 用起来

1. 安装后重载 ElecKoi；
2. 点侧边栏的「写卡工作台」；
3. 面板里直接做卡，不需要自己打开 `http://127.0.0.1:7317`。

`/dsh-card-studio/status` 显示 `ready` 或 `external` 时工作台可用；显示 `starting` 时等它起来；`failed` 时看面板提示和日志。

---

## 导出再导入后再装卡

Galgame 导出成原生卡、再导入回工作台后，同名阶段条目会丢失机器来源。再次点「装卡」时：

- 能通过 `agent_selection_hint` 或生成头识别为旧阶段条目的，原位更新，不新建、不用手删；
- 来源/归属或正文会变化时先弹作者选择；选「取消」会保留原文并中止本次装卡；
- 真正手写的同名条目不会被静默覆盖；
- 混合同名时只操作记录 ID 对应的那一条。

---

## 什么时候需要重载

**把文件覆盖进已安装目录，不会让正在运行的宿主内存里的旧模块自动热加载。**

需要重载的情况：

- 安装或卸载插件；
- 修改 profile 的 `dependencies` / `dsh.profile.bundles`；
- 替换已安装目录里的插件代码；
- 修改只影响启动阶段的配置（如 `studio.port`、`studio.autoStart`）。

运行时配置（工程、`strict`、`byCharacter` 等）在每轮 `prepare` 时重新读取；改完如果行为没变化，再重载一次。

**不需要为了读这份说明立刻关机或重启。** 按你正常使用节奏，下次重载时生效即可。

---

## 诊断文件

| 文件 | 内容 |
|---|---|
| `DSH_HOME/eleckoi-card-runtime.log` | 启动、工作台状态、每轮投影和命中日志 |
| `DSH_HOME/eleckoi-card-runtime/<会话>.json` | 每个会话的运行时状态（按 `conversationId` 分桶） |
| `/dsh-card-studio/status` | 工作台当前状态和地址 |

`/dsh-card-studio/probe` 只接收客户端上报并写日志，不执行任何内容。

---

## 已知边界

1. **不替代 ElecKoi 本体。** 不改 `Program Files`，不改 ElecKoi 的数据库。
2. **不把成品卡当插件。** 原生卡 JSON、角色前端 ZIP、宝可梦前端 ZIP 都不是本插件。
3. **不保证最终提示词消费。** `prepare` 写入投影和常驻 EJS 预渲染已实现，但当前宿主完整消费链尚未验证（见上文）。
4. **AI 在 ElecKoi 里自建的条目在角色库，不在工程目录。** 要拉回工作室，用工作室「设定库」页的「从 ElecKoi 拉回来」，和本插件无关。
5. **读的是工程目录。** 不认打包好的 PNG 作为运行时来源。
6. **没有宣称全面宿主真机验收。** 当前只确认到：profile 有依赖和 bundle、DSH 读取 `exports["./client"]` 和 `dsh.client.platform = "web"`、当前宿主 `/dsh-card-studio/status` 返回 `ready`、侧栏/main 同键配对、面板 iframe 指向本地工作室、默认不弹外部浏览器。

---

## 作者与协议

- **作者**：`tp321546`（GitHub：https://github.com/tp321546 ）
- **项目主页**：https://github.com/tp321546/eleckoi-card-studio
- **开源协议**：MIT（Copyright (c) 2026 tp321546）
