# 免费日语 10 声型干声种子包（男女全覆盖）

本目录收录 10 条精选免费、无底噪的真实日本配音干声（6 女 + 4 男），已统一规范为 **24kHz 单声道 16-bit PCM WAV**（并附 96kbps MP3），可直接作为本地 `Qwen3-TTS-12Hz-1.7B-Base` 日语克隆参考音频使用。

> **用法提示**：将日文台词与对应 `wav/*.wav` + `ref_text` 注册到 `http://127.0.0.1:8088/v1/tts/clone/register` 即可使用；若用于纯日配，建议确保走 **ICL 模式（`x_vector_only=False`）** 以完整保留真实日语声优韵律与断句。

## 清单与来源协议

| ID | 声型 | 性别 | 时长 | 来源与署名 | 协议说明 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `JA_F01_cool_rational` | 清冷果断少女 | 女 | 4.75s | JVS Corpus / 高道慎之介研究室 | Apache-2.0 (HF dataset) / 个人与学术研究免费（商用请以 JVS 原条款为准） |
| `JA_F02_bright_cheerful` | 明亮元气少女 | 女 | 4.58s | あみたろの声素材工房 (https://amitaro.net/) | 免费・可商用・明确允许 AI 语音合成（公开使用需署名） |
| `JA_F03_cute_playful` | 灵动可爱学妹 | 女 | 4.29s | あみたろの声素材工房 (https://amitaro.net/) | 免费・可商用・明确允许 AI 语音合成（公开使用需署名） |
| `JA_F04_pure_gentle` | 纯真清甜少女 | 女 | 6.91s | つくよみちゃんコーパス / CV. 夢前黎 (https://tyc.rei-yumesaki.net/) | 免费・可商用・明确允许 AI 语音合成与克隆参考（公开使用需署名） |
| `JA_F05_soft_whisper` | 温柔轻声少女 | 女 | 4.12s | あみたろの声素材工房 (https://amitaro.net/) | 免费・可商用・明确允许 AI 语音合成（公开使用需署名） |
| `JA_F06_mature_oneesan` | 成熟从容御姐 | 女 | 8.16s | JVS Corpus / 高道慎之介研究室 | Apache-2.0 (HF dataset) / 个人与学术研究免费（商用请以 JVS 原条款为准） |
| `JA_M01_low_cynical_youth` | 偏低沉冷静少年 | 男 | 8.27s | JVS Corpus / 高道慎之介研究室 | Apache-2.0 (HF dataset) / 个人与学术研究免费（商用请以 JVS 原条款为准） |
| `JA_M02_natural_youth` | 自然清朗少年 | 男 | 5.45s | JVS Corpus / 高道慎之介研究室 | Apache-2.0 (HF dataset) / 个人与学术研究免费（商用请以 JVS 原条款为准） |
| `JA_M03_clear_senior` | 清爽稳重学长 | 男 | 5.21s | JVS Corpus / 高道慎之介研究室 | Apache-2.0 (HF dataset) / 个人与学术研究免费（商用请以 JVS 原条款为准） |
| `JA_M04_deep_mentor` | 低沉醇厚成熟男 | 男 | 6.14s | JVS Corpus / 高道慎之介研究室 | Apache-2.0 (HF dataset) / 个人与学术研究免费（商用请以 JVS 原条款为准） |
