---
name: pure-instrumental-bgm
description: 为游戏、ElecKoi 角色卡与剧情演出制作或重制背景音乐（BGM）时的强制规范。所有场景/日常/探索/战斗 BGM 一律使用纯器乐（严禁任何人声、演唱、哼唱、吟唱、合唱），调用本地 YuE2-Studio 生成时必须强制挂载已配置的纯器乐 LoRA（yue2-instrumental-kto）。
---

# 纯器乐 BGM 制作与 YuE2 LoRA 强制规范

## 1. 硬性底线（绝对不可违反）
- **所有 BGM 一律纯器乐，零人声**：除非用户明确要求制作「主题歌 / OP / ED / 人声插曲」，任何场景、城镇、行旅、日常、恋爱、秘境、战斗、Boss BGM **严禁出现任何人声、演唱、哼唱、吟唱、人声采样或人声合唱（no vocals, no singing, no humming, no chant, no choir）**。
- **使用本地 YuE2-Studio 生成 BGM 必须挂载已配置好的纯器乐 LoRA**：
  - 本地安装路径：`G:\YuE2-Studio-App\YuE2-Studio.exe`（无头 MCP 地址：`http://127.0.0.1:8791/mcp`）
  - 已配置好的纯器乐 LoRA 路径：`G:\YuE2-Studio-App\data\adapters\yue2-instrumental-kto\`（`instrumental-kto.safetensors`）
  - **原因**：不挂载 `yue2-instrumental-kto` 时，YuE2 即使在提示词写 `instrumental`，仍有约 50% 概率擅自哼唱、吟唱或发声。

## 2. YuE2-Studio 零人声三步硬流水线（必须严格按序执行）

> **踩坑铁证**：仅挂载 `yue2-instrumental-kto` 直接调用 `song_create`，或在 `style` 中写入语言词（`Japanese / Chinese / anime / pop`）与否定人声词（`no vocals / no humming`，文本编码器反向激活人声 token），或在 `lyrics` 写 `[Verse 1] / [Chorus]`，都会导致 YuE2 仍在 `V:Vocal` 谱轨填音符并产生哼唱（humming/ooooh）。因此必须走以下 **三步硬流水线**：

1. **第一步 · 生成乐谱（`score_compose`）**：
   - `lyrics` 只写纯器乐段落标签：`"[Intro]\n\n[Instrumental]\n\n[Outro]"`（**严禁写 `[Verse 1]`、`[Chorus]` 或任何唱词/拟声词**）；
   - `style` 以 `instrumental,` 开头，**只描述 3–5 件纯器乐乐器 + 情绪氛围 + 洁净混音 + BPM**；**严禁出现语言/动漫流行触发词**（禁 `Japanese / Chinese / English / anime / pop / J-pop`）与**反向激活词**（禁 `vocals / singing / humming / choir`）；
   - `cot`: `"full"`。
2. **第二步 · 强制清零人声谱轨（`score_instrumental`）**：
   - 拿到 `score_compose` 返回的 `abc` 后，**必须调用 `score_instrumental({"abc": raw_abc})`**，将 `V:Vocal` 声部中的所有旋律音符彻底移入 `V:Ins` 器乐轨，确保 `V:Vocal` 只剩纯休止符（`z32`）。
3. **第三步 · 挂载纯器乐 LoRA 合成音频（`song_create`）**：
   - 传入第二步去人声后的 `abc`；
   - **强制挂载纯器乐 LoRA**（并在 UI 侧同步勾选「纯音乐，无人声」）：
     ```json
     "adapters": [{"id": "yue2-instrumental-kto", "scales": {"ar": 1.0}}]
     ```
   - `lyrics`: `"[Intro]\n\n[Instrumental]\n\n[Outro]"`、`cot`: `"full"`、`solver`: `"midpoint"`、`duration_seconds`: `70~90`（游戏循环最佳长度）、`output_format`: `"flac"`、`fade_in`: `0.5`、`fade_out`: `2.0`。

## 3. 转码、亲自听审与废片零容忍清退
- 使用 `ffmpeg` 统一转码为跨端通用 MP3（或项目要求的 OGG）：
  - MP3 推荐参数：`-vn -sn -dn -map 0:a:0 -map_metadata -1 -c:a libmp3lame -ar 44100 -ac 2 -b:a 128k -id3v2_version 3 -write_id3v1 1`（体积与音质兼顾，适合角色卡打包）。
- **必须亲自完整听审每一首成品（`read_file` 听审 MP3）**：
  - 只要在任意一秒听到人声、哼唱（hmm/ooh）、气声或合唱，**严禁用 HT-Demucs 强行扒伴奏凑合交付**，必须**立即从 YuE2 Studio 曲库彻底删除并清空回收站（`library_song_delete` + `library_trash_delete`）**，换新 seed / 清洗提示词重走三步流水线，直至每一首都达到 **100% 原生纯器乐零人声**。
