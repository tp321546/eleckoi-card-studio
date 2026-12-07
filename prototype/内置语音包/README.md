# 二次元 14 声型通用语音种子包 v1（ElecKoi 制卡器插件内置预备版）

- **版权状态**：100% 由开源 Apache-2.0 `Qwen3-TTS` 合成，全部台词为原创中性句、**零动漫原著 IP 专名**，可安全保留并随制卡器插件免费分发。
- **体积统计**：
  - `mp3/`（96 kbps 插件随包分发版）：**1.15 MB**（14 条）
  - `wav/`（24 kHz 无损母版，供本地高精度克隆）：**4.56 MB**（14 条）
- **男女配置**：8 位女声原型（`F01`–`F08`）+ 6 位男声原型（`M01`–`M06`），覆盖校园、都市、古风、奇幻绝大多数二次元角色卡，搭配播放端实时语速/清脆度滑块即可微调覆盖全员。

## 搭配什么模型 / API 使用？

1. **直接喂本包音频做零样本克隆 / 复刻（本地 + 云端全通）**：
   - **本地首选**：`Qwen3-TTS 1.7B (Base)`（仅需 ~4 GB 显存，中/日/英三语，二次元音质最干净无鼻音）；
   - **本地扩展**：`GPT-SoVITS v2Pro / v4`、`Fish Speech / OpenAudio S1-mini`、`CosyVoice 2/3`、`F5-TTS`；
   - **商用云 API**：`Fish Audio API`（上传一次锁 `reference_id`）、`阿里云百炼 Qwen3-TTS / CosyVoice`（复刻锁 `voice_id`）、`硅基流动`（上传参考音锁 `uri`）、`MiniMax`、`ElevenLabs`。
2. **仅用官方预设音色库的 API（不吃音频文件，吃 `voice_pack.json` 声型标签映射）**：
   - `火山引擎豆包 Seed TTS 3.0`（1000+ 官方音色）、`OpenAI gpt-4o-mini-tts`、`Azure / Edge-TTS`、`Qwen3-TTS CustomVoice` —— 插件按 `voice_pack.json` 的性别/年龄/风格标签自动匹配各平台对应预设 `voice_id`。
