/* ============================================================
   lib-tts-gateway.mjs · 二次元角色语音（TTS）本机代理网关与多平台适配器
   ------------------------------------------------------------
   设计铁律（对齐 4070S 实机盲测与零 Token 架构）：
     1. 零常驻/单轮 LLM Token：仅消费前端已有的 <say who="角色" mood="心情"> 与
        assets/manifest.json 的 voiceCards，绝不污染设定库与输出协议。
     2. 旁白 <narrate> 永不朗读；主角/玩家台词默认关闭（独立开关）。
     3. 内置 36 种统一全年龄与日配参考声线（26 通用全年龄 Apache-2.0：F01~F15 女 15 声 + M01~M11 男 11 声，
        完整覆盖幼童 / 少年少女 / 青年 / 中年 / 老年，零版权隐患；+ 10 日配真人棚录参考 JA_F01~JA_M04，
        版权与署名见 prototype/内置语音包/ja/LICENSE_CREDITS.md，默认自动配声仅用 26 通用池不改动既有旧卡）：
          · 对克隆型引擎（Qwen3-TTS Base / GPT-SoVITS / Fish Speech / Fish Audio）
            直接喂入种子音频 + ref_text 实现零样本固定音色；
          · 对预设型云端 API（硅基流动 / 阿里百炼 / 火山豆包 / MiniMax / OpenAI 等）
            自动按性别与声型标签映射到最贴合的高表现力预设音色，亦支持手填音色 ID。
     4. 价格提示表显式标注「参考时间：2026-12，具体以各平台官网实时价目为准」。
   ============================================================ */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { basename, extname, join, resolve } from 'node:path'

export const TTS_PRICE_STAMP = '参考时间：2026-12，具体以各平台官网实时价目为准'

export const TTS_PROVIDERS = [
  {
    id: 'qwen_local',
    name: 'PC本地 Qwen3-TTS 1.7B（推荐·8G+显卡·零成本）',
    group: 'local',
    defaultUrl: 'http://127.0.0.1:8088',
    needsKey: false,
    supportsCloneSeed: true,
    supportsNativeSpeed: false,
    supportsBatch: true,
    parallelMode: 'gpu_batch',
    minVramGb: 8,
    defaultBatch: 3,
    defaultParallel: 3,
    maxParallel: 6,
    parallelNote: '原生多角色 GPU Tensor Batch 真并行（6G=1 / 8G默认3 / 12G=4 / 16G+=6）',
    priceRef: '¥0（推荐 8GB+ 独立显卡，8G 默认 3 句并行 / 12G 自动 4 句并行；不足 8G 建议选云端 API）',
    freeQuota: '完全免费开源（Apache-2.0）',
    pros: '音色最稳、唯一支持单卡多角色 GPU Batch 真并行预载、无网可用、中/日/英三语原生支持',
  },
  {
    id: 'gptsovits',
    name: 'PC本地 GPT-SoVITS（9880·零成本）',
    group: 'local',
    defaultUrl: 'http://127.0.0.1:9880',
    needsKey: false,
    supportsCloneSeed: true,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'local_serial',
    defaultParallel: 1,
    maxParallel: 1,
    parallelNote: '单卡不支持多角色同锅 Batch，自动安全串行预载 1 句（防爆显存与锁竞争）',
    priceRef: '¥0（本机显卡推理，支持内置 36 声型统一全年龄与日配参考音频直喂，后台逐句串行预载）',
    freeQuota: '完全免费开源',
    pros: '二次元社区最普及、单句推理较快、支持原生语速调节与自定义角色模型包',
  },
  {
    id: 'fish_local',
    name: 'PC本地 Fish Speech / OpenAudio（8080·零成本）',
    group: 'local',
    defaultUrl: 'http://127.0.0.1:8080',
    needsKey: false,
    supportsCloneSeed: true,
    supportsNativeSpeed: false,
    supportsBatch: false,
    parallelMode: 'local_serial',
    defaultParallel: 1,
    maxParallel: 1,
    parallelNote: '单卡克隆无多角色 Batch 接口，自动安全串行预载 1 句（防爆显存）',
    priceRef: '¥0（本机显卡推理，支持内置 36 声型统一全年龄与日配内联克隆，后台逐句串行预载）',
    freeQuota: '完全免费开源',
    pros: '呼吸停顿自然、跨语种克隆表现强',
  },
  {
    id: 'indextts_local',
    name: 'PC本地 IndexTTS / CosyVoice（9881·零成本）',
    group: 'local',
    defaultUrl: 'http://127.0.0.1:9881',
    needsKey: false,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'local_serial',
    defaultParallel: 1,
    maxParallel: 1,
    parallelNote: '标准单句语音接口，单卡自动安全串行预载 1 句（防爆显存）',
    priceRef: '¥0（本机 OpenAI 兼容语音服务端点，后台逐句串行预载）',
    freeQuota: '完全免费开源',
    pros: '兼容一切暴露 /v1/audio/speech 的本地整合包',
  },
  {
    id: 'voicevox_local',
    name: 'PC本地 VOICEVOX 日语引擎（50021·零成本）',
    group: 'local',
    defaultUrl: 'http://127.0.0.1:50021',
    needsKey: false,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'local_serial',
    defaultParallel: 1,
    maxParallel: 1,
    parallelNote: '内部合成器互斥串行，单句极速 <0.4s，串行预载速度约为播放语速 5 倍',
    priceRef: '¥0（本机 CPU/GPU 均可跑，纯正日式 Galgame 声库）',
    freeQuota: '完全免费',
    pros: '纯正日系声优库，极速合成零等待，配合「中字日配」体验极佳',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow（CosyVoice2·高性价比）',
    group: 'cloud',
    defaultUrl: 'https://api.siliconflow.cn/v1',
    needsKey: true,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 3,
    maxParallel: 4,
    parallelNote: '云端多路 HTTP 并发预载（默认 3 路，安全上限 4 路）',
    priceRef: '约 ¥35~50 / 百万字符（折合每万字约 ¥0.35~0.50）',
    freeQuota: '新注册账号通常赠送体验金',
    pros: '国内直连快、单价低、并发吞吐高、OpenAI 标准接口兼容性好',
  },
  {
    id: 'bailian',
    name: '阿里云百炼（Qwen3-TTS / CosyVoice）',
    group: 'cloud',
    defaultUrl: 'https://dashscope.aliyuncs.com/api/v1',
    needsKey: true,
    supportsCloneSeed: false,
    supportsNativeSpeed: false,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 3,
    maxParallel: 3,
    parallelNote: '云端安全并发预载（默认 3 路，上限 3 路防 DashScope QPS 限流）',
    priceRef: '约 ¥15~45 / 百万字符（qwen3-tts-flash 按量极省）',
    freeQuota: '百炼新开通用户含免费调用额度',
    pros: '官方 Qwen3-TTS 云端版，免显卡即可获得同源高自然度人声',
  },
  {
    id: 'fish_cloud',
    name: 'Fish Audio 云端（海量二次元声线 + 零样本克隆）',
    group: 'cloud',
    defaultUrl: 'https://api.fish.audio/v1',
    needsKey: true,
    supportsCloneSeed: true,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 3,
    maxParallel: 3,
    parallelNote: '云端安全并发预载（默认 3 路，上限 3 路）',
    priceRef: '约 $15 / 百万 UTF-8 字节（折合每万中文字约 ¥1.1）',
    freeQuota: '注册含免费体验额度',
    pros: '直接支持内置 20 种全年龄种子音频免上传克隆，也可填社区声线 ID',
  },
  {
    id: 'minimax',
    name: 'MiniMax 海螺语音（speech-02-turbo / hd）',
    group: 'cloud',
    defaultUrl: 'https://api.minimaxi.com/v1/t2a_v2',
    needsKey: true,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 2,
    maxParallel: 3,
    parallelNote: '云端限流保护并发（默认 2 路，上限 3 路防 RPM/并发限流）',
    priceRef: 'turbo 约 $60 / 百万字符（折合每万字约 ¥4.3），hd 约 $100 / 百万字符（资源包更低）',
    freeQuota: '开放平台新号含体验金',
    pros: '中文二次元少女/少年/御姐情绪张力极强，原生支持情绪枚举（国内新号默认 api.minimaxi.com）',
  },
  {
    id: 'volcengine',
    name: '火山引擎·豆包语音（Seed-TTS 3.0 / 2.0 / 1.0 直连）',
    group: 'cloud',
    defaultUrl: 'https://voice.cn-beijing.volces.com/api/v3/text-to-speech',
    needsKey: true,
    keyHint: '豆包 3.0 填单个 API Key（1.0/2.0 老号填 appid|access_token）',
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 2,
    maxParallel: 3,
    parallelNote: '云端限流保护并发（默认 2 路，上限 3 路适配个人档并发连接数）',
    priceRef: '大模型音色约 ¥1.4~4.5 / 万字（首购流量包大幅优惠）',
    freeQuota: '控制台开通赠送免费试用额度',
    pros: '豆包 3.0 支持单 API Key 免反代直连，同时自动兼容 1.0/2.0 appid|token',
  },
  {
    id: 'azure',
    name: '微软 Azure 语音（免费 50 万字/月·直连）',
    group: 'cloud',
    defaultUrl: 'https://eastus.tts.speech.microsoft.com/cognitiveservices/v1',
    needsKey: true,
    keyHint: '填 Subscription Key 或 region|key（如 eastus|xxx）',
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 3,
    maxParallel: 4,
    parallelNote: '云端多路 HTTP 并发（默认 3 路，上限 4 路）',
    priceRef: '免费层每月 50 万字符 Neural 神经语音（超出按量计费）',
    freeQuota: 'F0 免费档每月 500,000 字符',
    pros: '中/日/英三语全部原生高自然度直连，免代理且免费额度极其充裕',
  },
  {
    id: 'webspeech',
    name: '设备自带语音（Web Speech · 免费免配置兜底）',
    group: 'device',
    defaultUrl: '',
    needsKey: false,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'device_native',
    defaultParallel: 1,
    maxParallel: 1,
    parallelNote: '浏览器/WebView 原生逐句即时朗读',
    priceRef: '¥0 完全免费（无需 API Key、无需网络请求）',
    freeQuota: '无限制',
    pros: '零配置零费用零 CORS 限制，适合未填任何 API 时即时体验配音',
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs（跨语种高表现力）',
    group: 'cloud',
    defaultUrl: 'https://api.elevenlabs.io/v1',
    needsKey: true,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 2,
    maxParallel: 3,
    parallelNote: '云端严格并发保护（默认 2 路，上限 3 路适配 Free=2 / Starter=3 并发锁）',
    priceRef: '订阅制 $5~$22/月（折合约 $100~$160 / 百万字符，单价偏高）',
    freeQuota: '免费档每月约 1 万字符（免费档限 2 并发）',
    pros: '英/日/中跨语种电影级气息，适合预算充足的精品体验',
  },
  {
    id: 'openai_compat',
    name: 'OpenAI 兼容接口（gpt-4o-mini-tts / 各类中转站）',
    group: 'cloud',
    defaultUrl: 'https://api.openai.com/v1',
    needsKey: true,
    supportsCloneSeed: false,
    supportsNativeSpeed: true,
    supportsBatch: false,
    parallelMode: 'cloud_http',
    defaultParallel: 3,
    maxParallel: 4,
    parallelNote: '云端多路 HTTP 并发（默认 3 路，上限 4 路；指向局域网本机时自动转 1 路串行）',
    priceRef: '官方 gpt-4o-mini-tts 约 $15 / 百万字符（中转站依渠道计费）',
    freeQuota: '视所接入中转站而定',
    pros: '与聊天模型共用同一中转 Key，支持语气指令（instructions）',
  },
]

const MOOD_INSTRUCT_ZH = {
  平静: '用平稳自然、不急不缓的语气说',
  思考: '略带思索和轻停顿，声音微沉地说',
  坚定: '吐字笃定有力、干脆利落地说',
  微笑: '带着轻微笑意，语气温和放松地说',
  幸福: '用轻柔温暖、满含笑意的语气说',
  干劲: '用明亮有精神、充满干劲的语气说',
  生气: '带着明显怒意和压迫感、重音分明地说',
  惊讶: '带着意外和惊讶，语调微微上扬地说',
  难过: '放轻放慢声音，带着低落难过的语气说',
  哭泣: '声音微微发颤哽咽、语速放慢地说',
  担忧: '用温柔关切、略带紧张担忧的语气说',
  害羞: '声音放轻，带着不好意思和轻微停顿地说',
}

const MOOD_INSTRUCT_JA = {
  平静: '自然で落ち着いた声で話す',
  思考: '少し考え込みながら、間を取って静かに話す',
  坚定: 'はっきりと力強く、きっぱりと話す',
  微笑: '優しく微笑みながら、穏やかに話す',
  幸福: '温かく柔らかな声で、幸せそうに話す',
  干劲: '明るく元気に、張り切って話す',
  生气: '怒りを込めて、強くはっきりとした口調で話す',
  惊讶: '驚いたように語尾を上げて話す',
  难过: '声を落としてゆっくりと悲しそうに話す',
  哭泣: '声を震わせ、涙ぐみながらゆっくり話す',
  担忧: '気遣うように、少し心配そうな声で話す',
  害羞: '照れくさそうに少し声を落として話す',
}

const MOOD_INSTRUCT_EN = {
  平静: 'Speak naturally in a calm and steady tone',
  思考: 'Speak thoughtfully with a gentle pause and slightly lower tone',
  坚定: 'Speak clearly with firm determination',
  微笑: 'Speak warmly with a gentle smile',
  幸福: 'Speak softly in a joyful and affectionate tone',
  干劲: 'Speak brightly with upbeat energy',
  生气: 'Speak angrily with sharp emphasis',
  惊讶: 'Speak with surprise and rising intonation',
  难过: 'Speak quietly and slowly with sadness',
  哭泣: 'Speak tearfully with a trembling, choked voice',
  担忧: 'Speak gently with caring concern',
  害羞: 'Speak softly with shy hesitation',
}

const MOOD_TO_MINIMAX = {
  平静: 'calm', 思考: 'calm', 坚定: 'calm',
  微笑: 'happy', 幸福: 'happy', 干劲: 'happy', 害羞: 'happy',
  生气: 'angry', 惊讶: 'surprised',
  难过: 'sad', 哭泣: 'sad', 担忧: 'fearful',
}

/* 36 种统一参考声型（通用全年龄 26 声型 F01~F15 / M01~M11 + 日配真人棚录 10 声型 JA_F01~JA_M04）→ 各预设型云平台音色映射表 */
const PRESET_VOICE_MAP = {
  qwen_custom: {
    F01_cool_girl: 'Vivian',
    F02_natural_warm_girl: 'Serena',
    F03_playful_junior: 'Ono_Anna',
    F04_crisp_sister: 'Ono_Anna',
    F05_mature_oneesan: 'Vivian',
    F06_elegant_elder_sister: 'Sohee',
    F07_cool_husky_girl: 'Vivian',
    F08_gentle_healer: 'Serena',
    F09_kind_grandma: 'Sohee',
    F10_sweet_child_girl: 'Ono_Anna',
    F11_warm_mother: 'Serena',
    F12_soft_sweet_girl: 'Serena',
    F13_bright_clear_girl: 'Serena',
    F14_warm_lilt_girl: 'Ono_Anna',
    F15_crisp_cool_girl: 'Vivian',
    JA_F01_cool_rational: 'Vivian',
    JA_F02_bright_cheerful: 'Ono_Anna',
    JA_F03_cute_playful: 'Ono_Anna',
    JA_F04_pure_gentle: 'Ono_Anna',
    JA_F05_soft_whisper: 'Serena',
    JA_F06_mature_oneesan: 'Sohee',
    M01_dry_cynical_boy: 'Dylan',
    M02_sunny_youth: 'Aiden',
    M03_cool_elegant_boy: 'Ryan',
    M04_energetic_hotblood: 'Eric',
    M05_steady_mentor: 'Uncle_Fu',
    M06_gentle_senior: 'Dylan',
    M07_wise_elder: 'Uncle_Fu',
    M08_lively_child_boy: 'Eric',
    M09_stern_authority: 'Uncle_Fu',
    M10_deep_cynical_boy: 'Dylan',
    M11_clear_child_boy: 'Eric',
    JA_M01_low_cynical_youth: 'Dylan',
    JA_M02_natural_youth: 'Aiden',
    JA_M03_clear_senior: 'Ryan',
    JA_M04_deep_mentor: 'Uncle_Fu',
  },
  siliconflow: {
    F01_cool_girl: 'FunAudioLLM/CosyVoice2-0.5B:claire',
    F02_natural_warm_girl: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    F03_playful_junior: 'FunAudioLLM/CosyVoice2-0.5B:bella',
    F04_crisp_sister: 'FunAudioLLM/CosyVoice2-0.5B:bella',
    F05_mature_oneesan: 'FunAudioLLM/CosyVoice2-0.5B:diana',
    F06_elegant_elder_sister: 'FunAudioLLM/CosyVoice2-0.5B:claire',
    F07_cool_husky_girl: 'FunAudioLLM/CosyVoice2-0.5B:diana',
    F08_gentle_healer: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    F09_kind_grandma: 'FunAudioLLM/CosyVoice2-0.5B:diana',
    F10_sweet_child_girl: 'FunAudioLLM/CosyVoice2-0.5B:bella',
    F11_warm_mother: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    F12_soft_sweet_girl: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    F13_bright_clear_girl: 'FunAudioLLM/CosyVoice2-0.5B:bella',
    F14_warm_lilt_girl: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    F15_crisp_cool_girl: 'FunAudioLLM/CosyVoice2-0.5B:claire',
    JA_F01_cool_rational: 'FunAudioLLM/CosyVoice2-0.5B:claire',
    JA_F02_bright_cheerful: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    JA_F03_cute_playful: 'FunAudioLLM/CosyVoice2-0.5B:bella',
    JA_F04_pure_gentle: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    JA_F05_soft_whisper: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    JA_F06_mature_oneesan: 'FunAudioLLM/CosyVoice2-0.5B:diana',
    M01_dry_cynical_boy: 'FunAudioLLM/CosyVoice2-0.5B:alex',
    M02_sunny_youth: 'FunAudioLLM/CosyVoice2-0.5B:david',
    M03_cool_elegant_boy: 'FunAudioLLM/CosyVoice2-0.5B:charles',
    M04_energetic_hotblood: 'FunAudioLLM/CosyVoice2-0.5B:david',
    M05_steady_mentor: 'FunAudioLLM/CosyVoice2-0.5B:benjamin',
    M06_gentle_senior: 'FunAudioLLM/CosyVoice2-0.5B:charles',
    M07_wise_elder: 'FunAudioLLM/CosyVoice2-0.5B:benjamin',
    M08_lively_child_boy: 'FunAudioLLM/CosyVoice2-0.5B:alex',
    M09_stern_authority: 'FunAudioLLM/CosyVoice2-0.5B:benjamin',
    M10_deep_cynical_boy: 'FunAudioLLM/CosyVoice2-0.5B:alex',
    M11_clear_child_boy: 'FunAudioLLM/CosyVoice2-0.5B:alex',
    JA_M01_low_cynical_youth: 'FunAudioLLM/CosyVoice2-0.5B:alex',
    JA_M02_natural_youth: 'FunAudioLLM/CosyVoice2-0.5B:david',
    JA_M03_clear_senior: 'FunAudioLLM/CosyVoice2-0.5B:charles',
    JA_M04_deep_mentor: 'FunAudioLLM/CosyVoice2-0.5B:benjamin',
  },
  bailian: {
    F01_cool_girl: 'Vivian',
    F02_natural_warm_girl: 'Cherry',
    F03_playful_junior: 'Momo',
    F04_crisp_sister: 'Chelsie',
    F05_mature_oneesan: 'Maia',
    F06_elegant_elder_sister: 'Serena',
    F07_cool_husky_girl: 'Vivian',
    F08_gentle_healer: 'Serena',
    F09_kind_grandma: 'Maia',
    F10_sweet_child_girl: 'Momo',
    F11_warm_mother: 'Serena',
    F12_soft_sweet_girl: 'Cherry',
    F13_bright_clear_girl: 'Cherry',
    F14_warm_lilt_girl: 'Momo',
    F15_crisp_cool_girl: 'Vivian',
    JA_F01_cool_rational: 'Vivian',
    JA_F02_bright_cheerful: 'Cherry',
    JA_F03_cute_playful: 'Momo',
    JA_F04_pure_gentle: 'Cherry',
    JA_F05_soft_whisper: 'Serena',
    JA_F06_mature_oneesan: 'Maia',
    M01_dry_cynical_boy: 'Nofish',
    M02_sunny_youth: 'Ethan',
    M03_cool_elegant_boy: 'Moon',
    M04_energetic_hotblood: 'Ethan',
    M05_steady_mentor: 'Aiden',
    M06_gentle_senior: 'Kai',
    M07_wise_elder: 'Aiden',
    M08_lively_child_boy: 'Ethan',
    M09_stern_authority: 'Aiden',
    M10_deep_cynical_boy: 'Nofish',
    M11_clear_child_boy: 'Ethan',
    JA_M01_low_cynical_youth: 'Nofish',
    JA_M02_natural_youth: 'Ethan',
    JA_M03_clear_senior: 'Kai',
    JA_M04_deep_mentor: 'Aiden',
  },
  minimax: {
    F01_cool_girl: 'female-yujie',
    F02_natural_warm_girl: 'female-shaonv',
    F03_playful_junior: 'female-tianmei',
    F04_crisp_sister: 'female-shaonv',
    F05_mature_oneesan: 'female-chengshu',
    F06_elegant_elder_sister: 'female-yujie',
    F07_cool_husky_girl: 'female-chengshu',
    F08_gentle_healer: 'female-tianmei-jingpin',
    F09_kind_grandma: 'female-chengshu',
    F10_sweet_child_girl: 'cute_girl',
    F11_warm_mother: 'female-chengshu',
    F12_soft_sweet_girl: 'female-tianmei-jingpin',
    F13_bright_clear_girl: 'female-shaonv',
    F14_warm_lilt_girl: 'female-tianmei',
    F15_crisp_cool_girl: 'female-yujie',
    JA_F01_cool_rational: 'female-yujie',
    JA_F02_bright_cheerful: 'female-shaonv',
    JA_F03_cute_playful: 'female-tianmei',
    JA_F04_pure_gentle: 'female-tianmei-jingpin',
    JA_F05_soft_whisper: 'female-tianmei-jingpin',
    JA_F06_mature_oneesan: 'female-chengshu',
    M01_dry_cynical_boy: 'male-qn-qingse',
    M02_sunny_youth: 'male-qn-daxuesheng',
    M03_cool_elegant_boy: 'male-qn-jingying',
    M04_energetic_hotblood: 'male-qn-daxuesheng',
    M05_steady_mentor: 'male-qn-badao',
    M06_gentle_senior: 'male-qn-jingying',
    M07_wise_elder: 'male-qn-badao',
    M08_lively_child_boy: 'clever_boy',
    M09_stern_authority: 'male-qn-badao',
    M10_deep_cynical_boy: 'male-qn-qingse',
    M11_clear_child_boy: 'clever_boy',
    JA_M01_low_cynical_youth: 'male-qn-qingse',
    JA_M02_natural_youth: 'male-qn-daxuesheng',
    JA_M03_clear_senior: 'male-qn-jingying',
    JA_M04_deep_mentor: 'male-qn-badao',
  },
  volcengine_v3: {
    F01_cool_girl: 'multi_female_shuangkuaisisi_v3_uranus_bigtts',
    F02_natural_warm_girl: 'multi_female_vv_v3_uranus_bigtts',
    F03_playful_junior: 'multi_female_sajiaoxuemei_v3_uranus_bigtts',
    F04_crisp_sister: 'multi_female_qingchezizi_v3_uranus_bigtts',
    F05_mature_oneesan: 'multi_female_gaolengyujie_v3_uranus_bigtts',
    F06_elegant_elder_sister: 'multi_female_kailangjiejie_v3_uranus_bigtts',
    F07_cool_husky_girl: 'multi_female_gufengshaoyu_v3_uranus_bigtts',
    F08_gentle_healer: 'multi_female_wenrouxiaoya_v3_uranus_bigtts',
    F09_kind_grandma: 'multi_female_popo_v3_uranus_bigtts',
    F10_sweet_child_girl: 'multi_female_tuanzi_v3_uranus_bigtts',
    F11_warm_mother: 'multi_female_wenroumama_v3_uranus_bigtts',
    F12_soft_sweet_girl: 'multi_female_roumeinvyou_v3_uranus_bigtts',
    F13_bright_clear_girl: 'multi_female_qingchezizi_v3_uranus_bigtts',
    F14_warm_lilt_girl: 'multi_female_yingtaowanzi_v3_uranus_bigtts',
    F15_crisp_cool_girl: 'multi_female_shuangkuaisisi_v3_uranus_bigtts',
    JA_F01_cool_rational: 'multi_female_bv521_v3_uranus_bigtts',
    JA_F02_bright_cheerful: 'multi_female_bv522_v3_uranus_bigtts',
    JA_F03_cute_playful: 'multi_female_emomaika_v3_uranus_bigtts',
    JA_F04_pure_gentle: 'multi_female_freetalkjunko_v3_uranus_bigtts',
    JA_F05_soft_whisper: 'multi_female_asmrerikoh_v3_uranus_bigtts',
    JA_F06_mature_oneesan: 'multi_female_newsmack_v3_uranus_bigtts',
    M01_dry_cynical_boy: 'multi_male_fanjuanqingnian_v3_uranus_bigtts',
    M02_sunny_youth: 'multi_male_qingshuangnanda_v3_uranus_bigtts',
    M03_cool_elegant_boy: 'multi_male_ruyaqingnian_v3_uranus_bigtts',
    M04_energetic_hotblood: 'multi_male_yangguangqingnian_v3_uranus_bigtts',
    M05_steady_mentor: 'multi_male_yuanboxiaoshu_v3_uranus_bigtts',
    M06_gentle_senior: 'multi_male_wenrouxiaoge_v3_uranus_bigtts',
    M07_wise_elder: 'multi_male_gaolengchenwen_v3_uranus_bigtts',
    M08_lively_child_boy: 'multi_male_tiancaitongsheng_v3_uranus_bigtts',
    M09_stern_authority: 'multi_male_baqiqingshu_v3_uranus_bigtts',
    M10_deep_cynical_boy: 'multi_male_fanjuanqingnian_v3_uranus_bigtts',
    M11_clear_child_boy: 'multi_male_naiqimengwa_v3_uranus_bigtts',
    JA_M01_low_cynical_youth: 'multi_male_maeda_v3_uranus_bigtts',
    JA_M02_natural_youth: 'multi_male_kazuki_v3_uranus_bigtts',
    JA_M03_clear_senior: 'multi_male_nanase_v3_uranus_bigtts',
    JA_M04_deep_mentor: 'multi_male_bv524_v3_uranus_bigtts',
  },
  volcengine_v3_ja: {
    F01_cool_girl: 'multi_female_bv521_v3_uranus_bigtts',
    F02_natural_warm_girl: 'multi_female_freetalkjunko_v3_uranus_bigtts',
    F03_playful_junior: 'multi_female_emomaika_v3_uranus_bigtts',
    F04_crisp_sister: 'multi_female_bv522_v3_uranus_bigtts',
    F05_mature_oneesan: 'multi_female_newsmack_v3_uranus_bigtts',
    F06_elegant_elder_sister: 'multi_female_freetalkjunko_v3_uranus_bigtts',
    F07_cool_husky_girl: 'multi_female_newsmack_v3_uranus_bigtts',
    F08_gentle_healer: 'multi_female_audiobookhayami_v3_uranus_bigtts',
    F09_kind_grandma: 'multi_female_newsmack_v3_uranus_bigtts',
    F10_sweet_child_girl: 'multi_female_minimi_v3_uranus_bigtts',
    F11_warm_mother: 'multi_female_audiobookhayami_v3_uranus_bigtts',
    F12_soft_sweet_girl: 'multi_female_asmrerikoh_v3_uranus_bigtts',
    F13_bright_clear_girl: 'multi_female_bv522_v3_uranus_bigtts',
    F14_warm_lilt_girl: 'multi_female_emomaika_v3_uranus_bigtts',
    F15_crisp_cool_girl: 'multi_female_bv521_v3_uranus_bigtts',
    JA_F01_cool_rational: 'multi_female_bv521_v3_uranus_bigtts',
    JA_F02_bright_cheerful: 'multi_female_bv522_v3_uranus_bigtts',
    JA_F03_cute_playful: 'multi_female_emomaika_v3_uranus_bigtts',
    JA_F04_pure_gentle: 'multi_female_freetalkjunko_v3_uranus_bigtts',
    JA_F05_soft_whisper: 'multi_female_asmrerikoh_v3_uranus_bigtts',
    JA_F06_mature_oneesan: 'multi_female_newsmack_v3_uranus_bigtts',
    M01_dry_cynical_boy: 'multi_male_maeda_v3_uranus_bigtts',
    M02_sunny_youth: 'multi_male_kazuki_v3_uranus_bigtts',
    M03_cool_elegant_boy: 'multi_male_nanase_v3_uranus_bigtts',
    M04_energetic_hotblood: 'multi_male_kazuki_v3_uranus_bigtts',
    M05_steady_mentor: 'multi_male_bv524_v3_uranus_bigtts',
    M06_gentle_senior: 'multi_male_nanase_v3_uranus_bigtts',
    M07_wise_elder: 'multi_male_bv524_v3_uranus_bigtts',
    M08_lively_child_boy: 'multi_male_m1_v3_uranus_bigtts',
    M09_stern_authority: 'multi_male_bv524_v3_uranus_bigtts',
    M10_deep_cynical_boy: 'multi_male_maeda_v3_uranus_bigtts',
    M11_clear_child_boy: 'multi_male_m1_v3_uranus_bigtts',
    JA_M01_low_cynical_youth: 'multi_male_maeda_v3_uranus_bigtts',
    JA_M02_natural_youth: 'multi_male_kazuki_v3_uranus_bigtts',
    JA_M03_clear_senior: 'multi_male_nanase_v3_uranus_bigtts',
    JA_M04_deep_mentor: 'multi_male_bv524_v3_uranus_bigtts',
  },
  volcengine_v3_en: {
    F01_cool_girl: 'multi_female_sarah_v3_uranus_bigtts',
    F02_natural_warm_girl: 'multi_female_jenny_v3_uranus_bigtts',
    F03_playful_junior: 'multi_female_dacey_v3_uranus_bigtts',
    F04_crisp_sister: 'multi_female_lisa_v3_uranus_bigtts',
    F05_mature_oneesan: 'multi_female_stokie_v3_uranus_bigtts',
    F06_elegant_elder_sister: 'multi_female_sarah_v3_uranus_bigtts',
    F07_cool_husky_girl: 'multi_female_stokie_v3_uranus_bigtts',
    F08_gentle_healer: 'multi_female_jenny_v3_uranus_bigtts',
    F09_kind_grandma: 'multi_female_stokie_v3_uranus_bigtts',
    F10_sweet_child_girl: 'multi_female_dacey_v3_uranus_bigtts',
    F11_warm_mother: 'multi_female_jenny_v3_uranus_bigtts',
    F12_soft_sweet_girl: 'multi_female_myra_v3_uranus_bigtts',
    F13_bright_clear_girl: 'multi_female_lisa_v3_uranus_bigtts',
    F14_warm_lilt_girl: 'multi_female_dacey_v3_uranus_bigtts',
    F15_crisp_cool_girl: 'multi_female_sarah_v3_uranus_bigtts',
    JA_F01_cool_rational: 'multi_female_sarah_v3_uranus_bigtts',
    JA_F02_bright_cheerful: 'multi_female_lisa_v3_uranus_bigtts',
    JA_F03_cute_playful: 'multi_female_dacey_v3_uranus_bigtts',
    JA_F04_pure_gentle: 'multi_female_jenny_v3_uranus_bigtts',
    JA_F05_soft_whisper: 'multi_female_myra_v3_uranus_bigtts',
    JA_F06_mature_oneesan: 'multi_female_stokie_v3_uranus_bigtts',
    M01_dry_cynical_boy: 'multi_male_jamie_v3_uranus_bigtts',
    M02_sunny_youth: 'multi_male_tim_v3_uranus_bigtts',
    M03_cool_elegant_boy: 'multi_male_kevin_v3_uranus_bigtts',
    M04_energetic_hotblood: 'multi_male_tim_v3_uranus_bigtts',
    M05_steady_mentor: 'multi_male_marcus_v3_uranus_bigtts',
    M06_gentle_senior: 'multi_male_kevin_v3_uranus_bigtts',
    M07_wise_elder: 'multi_male_marcus_v3_uranus_bigtts',
    M08_lively_child_boy: 'multi_male_m208_v3_uranus_bigtts',
    M09_stern_authority: 'multi_male_marcus_v3_uranus_bigtts',
    M10_deep_cynical_boy: 'multi_male_jamie_v3_uranus_bigtts',
    M11_clear_child_boy: 'multi_male_m208_v3_uranus_bigtts',
    JA_M01_low_cynical_youth: 'multi_male_jamie_v3_uranus_bigtts',
    JA_M02_natural_youth: 'multi_male_tim_v3_uranus_bigtts',
    JA_M03_clear_senior: 'multi_male_kevin_v3_uranus_bigtts',
    JA_M04_deep_mentor: 'multi_male_marcus_v3_uranus_bigtts',
  },
  volcengine: {
    F01_cool_girl: 'zh_female_shuangkuaisisi_moon_bigtts',
    F02_natural_warm_girl: 'zh_female_wanwanxiaohe_moon_bigtts',
    F03_playful_junior: 'zh_female_cancan_mars_bigtts',
    F04_crisp_sister: 'zh_female_linjia_mars_bigtts',
    F05_mature_oneesan: 'zh_female_meilinvyou_moon_bigtts',
    F06_elegant_elder_sister: 'zh_female_shuangkuaisisi_moon_bigtts',
    F07_cool_husky_girl: 'zh_female_meilinvyou_moon_bigtts',
    F08_gentle_healer: 'zh_female_wanwanxiaohe_moon_bigtts',
    F09_kind_grandma: 'zh_female_meilinvyou_moon_bigtts',
    F10_sweet_child_girl: 'zh_female_cancan_mars_bigtts',
    F11_warm_mother: 'zh_female_wanwanxiaohe_moon_bigtts',
    F12_soft_sweet_girl: 'zh_female_linjia_mars_bigtts',
    F13_bright_clear_girl: 'zh_female_linjia_mars_bigtts',
    F14_warm_lilt_girl: 'zh_female_cancan_mars_bigtts',
    F15_crisp_cool_girl: 'zh_female_shuangkuaisisi_moon_bigtts',
    JA_F01_cool_rational: 'zh_female_shuangkuaisisi_moon_bigtts',
    JA_F02_bright_cheerful: 'zh_female_cancan_mars_bigtts',
    JA_F03_cute_playful: 'zh_female_cancan_mars_bigtts',
    JA_F04_pure_gentle: 'zh_female_wanwanxiaohe_moon_bigtts',
    JA_F05_soft_whisper: 'zh_female_linjia_mars_bigtts',
    JA_F06_mature_oneesan: 'zh_female_meilinvyou_moon_bigtts',
    M01_dry_cynical_boy: 'zh_male_shaonianzixin_moon_bigtts',
    M02_sunny_youth: 'zh_male_yangguangqingnian_moon_bigtts',
    M03_cool_elegant_boy: 'zh_male_wennuanahu_moon_bigtts',
    M04_energetic_hotblood: 'zh_male_yangguangqingnian_moon_bigtts',
    M05_steady_mentor: 'zh_male_yuanboxiaoshu_moon_bigtts',
    M06_gentle_senior: 'zh_male_wennuanahu_moon_bigtts',
    M07_wise_elder: 'zh_male_yuanboxiaoshu_moon_bigtts',
    M08_lively_child_boy: 'zh_male_yangguangqingnian_moon_bigtts',
    M09_stern_authority: 'zh_male_yuanboxiaoshu_moon_bigtts',
    M10_deep_cynical_boy: 'zh_male_shaonianzixin_moon_bigtts',
    M11_clear_child_boy: 'zh_male_yangguangqingnian_moon_bigtts',
    JA_M01_low_cynical_youth: 'zh_male_shaonianzixin_moon_bigtts',
    JA_M02_natural_youth: 'zh_male_yangguangqingnian_moon_bigtts',
    JA_M03_clear_senior: 'zh_male_wennuanahu_moon_bigtts',
    JA_M04_deep_mentor: 'zh_male_yuanboxiaoshu_moon_bigtts',
  },
  volcengine_v2: {
    F01_cool_girl: 'zh_female_vv_uranus_bigtts',
    F02_natural_warm_girl: 'zh_female_xiaohe_uranus_bigtts',
    F03_playful_junior: 'zh_female_sajiaoxuemei_uranus_bigtts',
    F04_crisp_sister: 'zh_female_vv_uranus_bigtts',
    F05_mature_oneesan: 'zh_female_xiaohe_uranus_bigtts',
    F06_elegant_elder_sister: 'zh_female_vv_uranus_bigtts',
    F07_cool_husky_girl: 'zh_female_vv_uranus_bigtts',
    F08_gentle_healer: 'zh_female_xiaohe_uranus_bigtts',
    F09_kind_grandma: 'zh_female_xiaohe_uranus_bigtts',
    F10_sweet_child_girl: 'zh_female_sajiaoxuemei_uranus_bigtts',
    F11_warm_mother: 'zh_female_xiaohe_uranus_bigtts',
    F12_soft_sweet_girl: 'zh_female_sajiaoxuemei_uranus_bigtts',
    F13_bright_clear_girl: 'zh_female_sajiaoxuemei_uranus_bigtts',
    F14_warm_lilt_girl: 'zh_female_xiaohe_uranus_bigtts',
    F15_crisp_cool_girl: 'zh_female_vv_uranus_bigtts',
    JA_F01_cool_rational: 'zh_female_vv_uranus_bigtts',
    JA_F02_bright_cheerful: 'zh_female_sajiaoxuemei_uranus_bigtts',
    JA_F03_cute_playful: 'zh_female_sajiaoxuemei_uranus_bigtts',
    JA_F04_pure_gentle: 'zh_female_xiaohe_uranus_bigtts',
    JA_F05_soft_whisper: 'zh_female_xiaohe_uranus_bigtts',
    JA_F06_mature_oneesan: 'zh_female_vv_uranus_bigtts',
    M01_dry_cynical_boy: 'zh_male_m191_uranus_bigtts',
    M02_sunny_youth: 'zh_male_liufei_uranus_bigtts',
    M03_cool_elegant_boy: 'zh_male_liufei_uranus_bigtts',
    M04_energetic_hotblood: 'zh_male_liufei_uranus_bigtts',
    M05_steady_mentor: 'zh_male_m191_uranus_bigtts',
    M06_gentle_senior: 'zh_male_liufei_uranus_bigtts',
    M07_wise_elder: 'zh_male_m191_uranus_bigtts',
    M08_lively_child_boy: 'zh_male_liufei_uranus_bigtts',
    M09_stern_authority: 'zh_male_m191_uranus_bigtts',
    M10_deep_cynical_boy: 'zh_male_m191_uranus_bigtts',
    M11_clear_child_boy: 'zh_male_liufei_uranus_bigtts',
    JA_M01_low_cynical_youth: 'zh_male_m191_uranus_bigtts',
    JA_M02_natural_youth: 'zh_male_liufei_uranus_bigtts',
    JA_M03_clear_senior: 'zh_male_liufei_uranus_bigtts',
    JA_M04_deep_mentor: 'zh_male_m191_uranus_bigtts',
  },
  volcengine_v1: {
    F01_cool_girl: 'BV001_streaming',
    F02_natural_warm_girl: 'BV406_streaming',
    F03_playful_junior: 'BV421_streaming',
    F04_crisp_sister: 'BV051_streaming',
    F05_mature_oneesan: 'BV034_streaming',
    F06_elegant_elder_sister: 'BV001_streaming',
    F07_cool_husky_girl: 'BV034_streaming',
    F08_gentle_healer: 'BV406_streaming',
    F09_kind_grandma: 'BV034_streaming',
    F10_sweet_child_girl: 'BV051_streaming',
    F11_warm_mother: 'BV034_streaming',
    F12_soft_sweet_girl: 'BV406_streaming',
    F13_bright_clear_girl: 'BV406_streaming',
    F14_warm_lilt_girl: 'BV421_streaming',
    F15_crisp_cool_girl: 'BV001_streaming',
    JA_F01_cool_rational: 'BV001_streaming',
    JA_F02_bright_cheerful: 'BV406_streaming',
    JA_F03_cute_playful: 'BV421_streaming',
    JA_F04_pure_gentle: 'BV406_streaming',
    JA_F05_soft_whisper: 'BV406_streaming',
    JA_F06_mature_oneesan: 'BV034_streaming',
    M01_dry_cynical_boy: 'BV002_streaming',
    M02_sunny_youth: 'BV419_streaming',
    M03_cool_elegant_boy: 'BV119_streaming',
    M04_energetic_hotblood: 'BV419_streaming',
    M05_steady_mentor: 'BV102_streaming',
    M06_gentle_senior: 'BV119_streaming',
    M07_wise_elder: 'BV102_streaming',
    M08_lively_child_boy: 'BV051_streaming',
    M09_stern_authority: 'BV102_streaming',
    M10_deep_cynical_boy: 'BV002_streaming',
    M11_clear_child_boy: 'BV051_streaming',
    JA_M01_low_cynical_youth: 'BV002_streaming',
    JA_M02_natural_youth: 'BV419_streaming',
    JA_M03_clear_senior: 'BV119_streaming',
    JA_M04_deep_mentor: 'BV102_streaming',
  },
  azure_zh: {
    F01_cool_girl: 'zh-CN-XiaohanNeural',
    F02_natural_warm_girl: 'zh-CN-XiaoxiaoNeural',
    F03_playful_junior: 'zh-CN-XiaoyiNeural',
    F04_crisp_sister: 'zh-CN-XiaomengNeural',
    F05_mature_oneesan: 'zh-CN-XiaoruiNeural',
    F06_elegant_elder_sister: 'zh-CN-XiaohanNeural',
    F07_cool_husky_girl: 'zh-CN-XiaohanNeural',
    F08_gentle_healer: 'zh-CN-XiaoxiaoNeural',
    F09_kind_grandma: 'zh-CN-XiaoruiNeural',
    F10_sweet_child_girl: 'zh-CN-XiaoshuangNeural',
    F11_warm_mother: 'zh-CN-XiaoruiNeural',
    F12_soft_sweet_girl: 'zh-CN-XiaomengNeural',
    F13_bright_clear_girl: 'zh-CN-XiaoyiNeural',
    F14_warm_lilt_girl: 'zh-CN-XiaomengNeural',
    F15_crisp_cool_girl: 'zh-CN-XiaohanNeural',
    JA_F01_cool_rational: 'zh-CN-XiaohanNeural',
    JA_F02_bright_cheerful: 'zh-CN-XiaoyiNeural',
    JA_F03_cute_playful: 'zh-CN-XiaomengNeural',
    JA_F04_pure_gentle: 'zh-CN-XiaoxiaoNeural',
    JA_F05_soft_whisper: 'zh-CN-XiaoxiaoNeural',
    JA_F06_mature_oneesan: 'zh-CN-XiaoruiNeural',
    M01_dry_cynical_boy: 'zh-CN-YunxiNeural',
    M02_sunny_youth: 'zh-CN-YunjianNeural',
    M03_cool_elegant_boy: 'zh-CN-YunyangNeural',
    M04_energetic_hotblood: 'zh-CN-YunjianNeural',
    M05_steady_mentor: 'zh-CN-YunzeNeural',
    M06_gentle_senior: 'zh-CN-YunyangNeural',
    M07_wise_elder: 'zh-CN-YunzeNeural',
    M08_lively_child_boy: 'zh-CN-YunxiaNeural',
    M09_stern_authority: 'zh-CN-YunzeNeural',
    M10_deep_cynical_boy: 'zh-CN-YunxiNeural',
    M11_clear_child_boy: 'zh-CN-YunxiaNeural',
    JA_M01_low_cynical_youth: 'zh-CN-YunxiNeural',
    JA_M02_natural_youth: 'zh-CN-YunjianNeural',
    JA_M03_clear_senior: 'zh-CN-YunyangNeural',
    JA_M04_deep_mentor: 'zh-CN-YunzeNeural',
  },
  azure_ja: {
    F01_cool_girl: 'ja-JP-ShioriNeural',
    F02_natural_warm_girl: 'ja-JP-NanamiNeural',
    F03_playful_junior: 'ja-JP-AoiNeural',
    F04_crisp_sister: 'ja-JP-MayuNeural',
    F05_mature_oneesan: 'ja-JP-ShioriNeural',
    F06_elegant_elder_sister: 'ja-JP-ShioriNeural',
    F07_cool_husky_girl: 'ja-JP-ShioriNeural',
    F08_gentle_healer: 'ja-JP-NanamiNeural',
    F09_kind_grandma: 'ja-JP-ShioriNeural',
    F10_sweet_child_girl: 'ja-JP-AoiNeural',
    F11_warm_mother: 'ja-JP-NanamiNeural',
    F12_soft_sweet_girl: 'ja-JP-MayuNeural',
    F13_bright_clear_girl: 'ja-JP-AoiNeural',
    F14_warm_lilt_girl: 'ja-JP-MayuNeural',
    F15_crisp_cool_girl: 'ja-JP-ShioriNeural',
    JA_F01_cool_rational: 'ja-JP-ShioriNeural',
    JA_F02_bright_cheerful: 'ja-JP-AoiNeural',
    JA_F03_cute_playful: 'ja-JP-MayuNeural',
    JA_F04_pure_gentle: 'ja-JP-NanamiNeural',
    JA_F05_soft_whisper: 'ja-JP-NanamiNeural',
    JA_F06_mature_oneesan: 'ja-JP-ShioriNeural',
    M01_dry_cynical_boy: 'ja-JP-DaichiNeural',
    M02_sunny_youth: 'ja-JP-KeitaNeural',
    M03_cool_elegant_boy: 'ja-JP-NaokiNeural',
    M04_energetic_hotblood: 'ja-JP-KeitaNeural',
    M05_steady_mentor: 'ja-JP-NaokiNeural',
    M06_gentle_senior: 'ja-JP-KeitaNeural',
    M07_wise_elder: 'ja-JP-NaokiNeural',
    M08_lively_child_boy: 'ja-JP-KeitaNeural',
    M09_stern_authority: 'ja-JP-NaokiNeural',
    M10_deep_cynical_boy: 'ja-JP-DaichiNeural',
    M11_clear_child_boy: 'ja-JP-KeitaNeural',
    JA_M01_low_cynical_youth: 'ja-JP-DaichiNeural',
    JA_M02_natural_youth: 'ja-JP-KeitaNeural',
    JA_M03_clear_senior: 'ja-JP-NaokiNeural',
    JA_M04_deep_mentor: 'ja-JP-NaokiNeural',
  },
  azure_en: {
    F01_cool_girl: 'en-US-AriaNeural',
    F02_natural_warm_girl: 'en-US-JennyNeural',
    F03_playful_junior: 'en-US-AnaNeural',
    F04_crisp_sister: 'en-US-MichelleNeural',
    F05_mature_oneesan: 'en-US-AriaNeural',
    F06_elegant_elder_sister: 'en-US-MichelleNeural',
    F07_cool_husky_girl: 'en-US-AriaNeural',
    F08_gentle_healer: 'en-US-JennyNeural',
    F09_kind_grandma: 'en-US-MichelleNeural',
    F10_sweet_child_girl: 'en-US-AnaNeural',
    F11_warm_mother: 'en-US-MichelleNeural',
    F12_soft_sweet_girl: 'en-US-JennyNeural',
    F13_bright_clear_girl: 'en-US-AnaNeural',
    F14_warm_lilt_girl: 'en-US-JennyNeural',
    F15_crisp_cool_girl: 'en-US-AriaNeural',
    JA_F01_cool_rational: 'en-US-AriaNeural',
    JA_F02_bright_cheerful: 'en-US-AnaNeural',
    JA_F03_cute_playful: 'en-US-JennyNeural',
    JA_F04_pure_gentle: 'en-US-JennyNeural',
    JA_F05_soft_whisper: 'en-US-MichelleNeural',
    JA_F06_mature_oneesan: 'en-US-AriaNeural',
    M01_dry_cynical_boy: 'en-US-GuyNeural',
    M02_sunny_youth: 'en-US-AndrewNeural',
    M03_cool_elegant_boy: 'en-US-ChristopherNeural',
    M04_energetic_hotblood: 'en-US-AndrewNeural',
    M05_steady_mentor: 'en-US-ChristopherNeural',
    M06_gentle_senior: 'en-US-AndrewNeural',
    M07_wise_elder: 'en-US-ChristopherNeural',
    M08_lively_child_boy: 'en-US-AndrewNeural',
    M09_stern_authority: 'en-US-ChristopherNeural',
    M10_deep_cynical_boy: 'en-US-GuyNeural',
    M11_clear_child_boy: 'en-US-AndrewNeural',
    JA_M01_low_cynical_youth: 'en-US-GuyNeural',
    JA_M02_natural_youth: 'en-US-AndrewNeural',
    JA_M03_clear_senior: 'en-US-ChristopherNeural',
    JA_M04_deep_mentor: 'en-US-ChristopherNeural',
  },
  elevenlabs: {
    F01_cool_girl: 'EXAVITQu4vr4xnSDxMaL',
    F02_natural_warm_girl: 'Xb7hH8MSUJpSbSDYk0k2',
    F03_playful_junior: 'cgSgspJ2msm6clMCkdW9',
    F04_crisp_sister: 'cgSgspJ2msm6clMCkdW9',
    F05_mature_oneesan: '21m00Tcm4TlvDq8ikWAM',
    F06_elegant_elder_sister: 'FGY2WhTYpPnrIDTdsKH5',
    F07_cool_husky_girl: '21m00Tcm4TlvDq8ikWAM',
    F08_gentle_healer: 'Xb7hH8MSUJpSbSDYk0k2',
    F09_kind_grandma: '21m00Tcm4TlvDq8ikWAM',
    F10_sweet_child_girl: 'cgSgspJ2msm6clMCkdW9',
    F11_warm_mother: 'FGY2WhTYpPnrIDTdsKH5',
    F12_soft_sweet_girl: 'Xb7hH8MSUJpSbSDYk0k2',
    F13_bright_clear_girl: 'Xb7hH8MSUJpSbSDYk0k2',
    F14_warm_lilt_girl: 'cgSgspJ2msm6clMCkdW9',
    F15_crisp_cool_girl: 'EXAVITQu4vr4xnSDxMaL',
    JA_F01_cool_rational: 'EXAVITQu4vr4xnSDxMaL',
    JA_F02_bright_cheerful: 'Xb7hH8MSUJpSbSDYk0k2',
    JA_F03_cute_playful: 'cgSgspJ2msm6clMCkdW9',
    JA_F04_pure_gentle: 'Xb7hH8MSUJpSbSDYk0k2',
    JA_F05_soft_whisper: 'Xb7hH8MSUJpSbSDYk0k2',
    JA_F06_mature_oneesan: '21m00Tcm4TlvDq8ikWAM',
    M01_dry_cynical_boy: 'TX3LPaxmHKxFdv7VOQHJ',
    M02_sunny_youth: 'IKne3meq5aSn9XLyUdCD',
    M03_cool_elegant_boy: 'JBFqnCBsd6RMkjVDRZzb',
    M04_energetic_hotblood: 'N2lVS1w4EtoT3dr4eOWO',
    M05_steady_mentor: 'pqHfZKP75CvOlQylNhV4',
    M06_gentle_senior: 'cjVigY5qzO86Huf0OWal',
    M07_wise_elder: 'pqHfZKP75CvOlQylNhV4',
    M08_lively_child_boy: 'IKne3meq5aSn9XLyUdCD',
    M09_stern_authority: 'pqHfZKP75CvOlQylNhV4',
    M10_deep_cynical_boy: 'TX3LPaxmHKxFdv7VOQHJ',
    M11_clear_child_boy: 'IKne3meq5aSn9XLyUdCD',
    JA_M01_low_cynical_youth: 'TX3LPaxmHKxFdv7VOQHJ',
    JA_M02_natural_youth: 'IKne3meq5aSn9XLyUdCD',
    JA_M03_clear_senior: 'cjVigY5qzO86Huf0OWal',
    JA_M04_deep_mentor: 'pqHfZKP75CvOlQylNhV4',
  },
  openai_compat: {
    F01_cool_girl: 'sage',
    F02_natural_warm_girl: 'nova',
    F03_playful_junior: 'coral',
    F04_crisp_sister: 'shimmer',
    F05_mature_oneesan: 'alloy',
    F06_elegant_elder_sister: 'shimmer',
    F07_cool_husky_girl: 'alloy',
    F08_gentle_healer: 'ballad',
    F09_kind_grandma: 'sage',
    F10_sweet_child_girl: 'coral',
    F11_warm_mother: 'ballad',
    F12_soft_sweet_girl: 'ballad',
    F13_bright_clear_girl: 'nova',
    F14_warm_lilt_girl: 'coral',
    F15_crisp_cool_girl: 'sage',
    JA_F01_cool_rational: 'sage',
    JA_F02_bright_cheerful: 'nova',
    JA_F03_cute_playful: 'coral',
    JA_F04_pure_gentle: 'shimmer',
    JA_F05_soft_whisper: 'ballad',
    JA_F06_mature_oneesan: 'alloy',
    M01_dry_cynical_boy: 'ash',
    M02_sunny_youth: 'echo',
    M03_cool_elegant_boy: 'verse',
    M04_energetic_hotblood: 'fable',
    M05_steady_mentor: 'onyx',
    M06_gentle_senior: 'echo',
    M07_wise_elder: 'onyx',
    M08_lively_child_boy: 'fable',
    M09_stern_authority: 'onyx',
    M10_deep_cynical_boy: 'ash',
    M11_clear_child_boy: 'fable',
    JA_M01_low_cynical_youth: 'ash',
    JA_M02_natural_youth: 'echo',
    JA_M03_clear_senior: 'verse',
    JA_M04_deep_mentor: 'onyx',
  },
  voicevox_local: {
    F01_cool_girl: '8',
    F02_natural_warm_girl: '2',
    F03_playful_junior: '3',
    F04_crisp_sister: '1',
    F05_mature_oneesan: '14',
    F06_elegant_elder_sister: '10',
    F07_cool_husky_girl: '9',
    F08_gentle_healer: '20',
    F09_kind_grandma: '10',
    F10_sweet_child_girl: '1',
    F11_warm_mother: '14',
    F12_soft_sweet_girl: '20',
    F13_bright_clear_girl: '2',
    F14_warm_lilt_girl: '3',
    F15_crisp_cool_girl: '8',
    JA_F01_cool_rational: '8',
    JA_F02_bright_cheerful: '2',
    JA_F03_cute_playful: '3',
    JA_F04_pure_gentle: '1',
    JA_F05_soft_whisper: '20',
    JA_F06_mature_oneesan: '14',
    M01_dry_cynical_boy: '13',
    M02_sunny_youth: '11',
    M03_cool_elegant_boy: '12',
    M04_energetic_hotblood: '39',
    M05_steady_mentor: '21',
    M06_gentle_senior: '52',
    M07_wise_elder: '21',
    M08_lively_child_boy: '11',
    M09_stern_authority: '21',
    M10_deep_cynical_boy: '13',
    M11_clear_child_boy: '11',
    JA_M01_low_cynical_youth: '13',
    JA_M02_natural_youth: '11',
    JA_M03_clear_senior: '52',
    JA_M04_deep_mentor: '21',
  },
}

let _内置包缓存 = null
let _内置包根 = ''

export function 读内置语音包(HERE) {
  const 根 = String(HERE || '')
  if (_内置包缓存 && _内置包根 === 根) return _内置包缓存
  const 目录 = join(根, 'prototype', '内置语音包')
  const 清单路 = join(目录, 'voice_pack.json')
  const 日清单路 = join(目录, 'ja', 'voice_pack_ja.json')
  const 日署名路 = join(目录, 'ja', 'LICENSE_CREDITS.md')
  let 原 = { format: 'eleckoi.voice-seed-pack', version: 3, name: '全年龄 36 声型统一语音参考素材库 v3', voices: [] }
  try {
    if (existsSync(清单路)) 原 = JSON.parse(readFileSync(清单路, 'utf8'))
  } catch {}
  const 通用声 = (Array.isArray(原.voices) ? 原.voices : []).map((v) => {
    const mp3Rel = String(v.mp3 || ('mp3/' + v.id + '.mp3')).replace(/\\/g, '/')
    const mp3Abs = join(目录, mp3Rel)
    return {
      ...v,
      pack: v.pack || 'universal-zh',
      language: v.language || 'Chinese',
      mp3: mp3Rel,
      previewUrl: '/内置语音包/' + mp3Rel,
      seedFile: existsSync(mp3Abs) ? mp3Abs : '',
    }
  })
  let 日配声 = []
  try {
    if (existsSync(日清单路)) {
      const 日原 = JSON.parse(readFileSync(日清单路, 'utf8'))
      日配声 = (Array.isArray(日原.voices) ? 日原.voices : []).map((v) => {
        const subRel = String(v.mp3 || ('mp3/' + v.id + '.mp3')).replace(/\\/g, '/')
        const mp3Rel = subRel.startsWith('ja/') ? subRel : ('ja/' + subRel)
        const mp3Abs = join(目录, mp3Rel)
        return {
          ...v,
          pack: 'ja-free',
          language: v.language || 'Japanese',
          mp3: mp3Rel,
          previewUrl: '/内置语音包/' + mp3Rel,
          seedFile: existsSync(mp3Abs) ? mp3Abs : '',
        }
      })
    }
  } catch {}
  const voices = 通用声.concat(日配声)
  let jaCreditsMd = ''
  try { if (existsSync(日署名路)) jaCreditsMd = readFileSync(日署名路, 'utf8') } catch {}
  _内置包缓存 = {
    ...原,
    totalVoices: voices.length,
    packs: { 'universal-zh': 通用声.length, 'ja-free': 日配声.length },
    jaCreditsMd,
    priceStamp: TTS_PRICE_STAMP,
    providers: TTS_PROVIDERS,
    voices,
  }
  _内置包根 = 根
  return _内置包缓存
}

/* 严格男女分池 + 年龄段保护（老年/幼童/中年/青年/少年少女）+ 性格打分（免受「有妹妹/与女主同班」等亲属关系词误伤） */
export function 推断角色性别(描述 = '', 角色名 = '') {
  const 名 = String(角色名 || '').trim()
  const 简 = String(描述 || '').trim()
  const 文 = 简 + ' ' + 名
  if (/(?:性别\s*[:：=]\s*女|^[（(【\[]?\s*女\s*[）)】\]]|\b(?:female|heroine)\b)/i.test(文)) return '女'
  if (/(?:性别\s*[:：=]\s*男|^[（(【\[]?\s*男\s*[）)】\]]|\b(?:male)\b)/i.test(文)) return '男'

  let 女分 = 0
  let 男分 = 0
  /* 角色名直接含强亲属/称谓词优先级最高（如「范奶奶」「王爷爷」「小女孩」「校长」） */
  if (/(?:奶奶|婆婆|祖母|外婆|姥姥|老太太|太婆|阿姨|大婶|婶婶|伯母|妈妈|母亲|太太|夫人|小姐|公主|女王|小女孩|女童)/.test(名)) 女分 += 22
  if (/(?:爷爷|外公|姥爷|老伯|大爷|老先生|祖父|叔父|伯父|大叔|爸爸|父亲|老爹|少爷|公子|世子|校长|小男孩|男童)/.test(名)) 男分 += 22

  /* 首句主语身份权重高（避免后半句「照顾弟弟妹妹」「与女主同班」喧宾夺主） */
  const 首句 = (简 || 名).split(/[，。；,.;！!？?\n]/)[0] || ''
  if (/(?:女主|少女|女生|女孩|女子|女学生|学妹|学姐|御姐|太太|奶奶|老奶奶|婆婆|祖母|外婆|老太太|妈妈|母亲|阿姨|夫人|小女孩|女童|幼女|萝莉|大小姐|千金|女仆|女皇|巫女|修女|圣女|女教师|女侠|女性)/.test(首句)) 女分 += 16
  if (/(?:男主|少年|男生|男孩|男子|男学生|学弟|学长|大叔|爷爷|老爷爷|外公|老伯|老先生|老翁|老者|父亲|爸爸|校长|院长|掌门|小男孩|男童|正太|少爷|公子|世子|老爹|壮汉|青年男|男性|馆主大兄|兄长)/.test(首句)) 男分 += 16

  /* 剔除「有/照顾/保护/和/与/的 + 亲属词」后再统计身份词 */
  const 去亲属从句 = 文.replace(/(?:有|有个|照顾|疼爱|保护|带着|陪着|和|与|跟|的)[一二两三四五六七八九十\d位个名]*(?:弟弟|妹妹|哥哥|姐姐|父亲|母亲|爸爸|妈妈|奶奶|爷爷|外婆|外公|女儿|儿子|女主|男主)/g, ' ')
  const 女词 = 去亲属从句.match(/女主|少女|女生|女孩|女子|女学生|学妹|学姐|御姐|太太|奶奶|老奶奶|婆婆|祖母|外婆|姥姥|老太太|母亲|妈妈|阿姨|大婶|夫人|姐姐|妹妹|小女孩|女童|幼女|萝莉|大小姐|千金|女仆|女皇|巫女|修女|圣女|女教师|女侠|\b(?:girl|woman|grandma|mother)\b/gi) || []
  const 男词 = 去亲属从句.match(/男主|少年|男生|男孩|男子|男学生|学弟|学长|大叔|爷爷|老爷爷|外公|姥爷|老伯|老先生|老翁|老者|父亲|爸爸|校长|掌门|哥哥|弟弟|小男孩|男童|正太|少爷|公子|世子|老爹|壮汉|青年男|\b(?:boy|man|grandpa|father)\b/gi) || []
  女分 += 女词.length * 5
  男分 += 男词.length * 5

  女分 += ((文.match(/她/g) || []).length) * 3
  男分 += ((文.match(/他/g) || []).length) * 3

  const 净名 = 名.replace(/[（(].*?[)）]/g, '').trim()
  const 末字 = 净名.slice(-1)
  if (末字 && /[娟婷娜莉媛嫣婉柔瑶萱琳珊菲芸蕾薇倩妍娴姬妃娘妹姐婆婶嫂妈姨姑樱奈香织凛琴美纱绫惠璃]/.test(末字)) 女分 += 6
  if (末字 && /[刚强勇军伟杰涛超鹏浩博轩辰峰磊彪虎龙雄霸豪震坤乾伯叔爷爹爸哥弟兄郎夫汉武辉太郎健司哲也凡柱]/.test(末字)) 男分 += 6

  if (男分 > 女分) return '男'
  if (女分 > 男分) return '女'
  return '女'
}

export function 推断年龄段(描述 = '', 角色名 = '') {
  const 名 = String(角色名 || '').trim()
  const 文 = 名 + ' ' + String(描述 || '')
  /* 显式岁数优先判断 */
  const 岁 = 文.match(/(\d{1,2})\s*岁/)
  if (岁) {
    const n = Number(岁[1])
    if (n >= 60) return '老年'
    if (n <= 11) return '幼童'
    if (n >= 36) return '中年'
    if (n >= 22) return '青年'
  }
  /* 老年（最高优先级，严禁被少女/青年词抢走） */
  if (/(?:奶奶|老奶奶|婆婆|祖母|外婆|姥姥|老太太|太婆|老妇|爷爷|老爷爷|外公|姥爷|祖父|老伯|老丈|大爷|老先生|老翁|老者|太上长老|长老|宗师|白发苍苍|满头银发|年迈|花甲|古稀|耄耋)/.test(文)) return '老年'
  /* 幼童（严禁被成人/老年词抢走） */
  if (/(?:小女孩|小男孩|幼童|孩童|儿童|小童|童子|童声|幼女|小学生|幼儿园|幼稚园|萝莉|正太|女童|男童|小丫头|小豆丁|小朋友|娃娃|稚气未脱)/.test(文)) return '幼童'
  /* 中年 / 成熟长辈 */
  if (/(?:妈妈|母亲|阿姨|大婶|婶婶|伯母|夫人|太太|爸爸|父亲|老爹|校长|院长|局长|馆长|家主|族长|宗主|掌门|中年)/.test(文)) return '中年'
  if (/(?:大叔|导师|教师|老师|老板|掌柜|师父|成熟|成年|职场|御姐)/.test(文)) return '成年'
  if (/(?:大学|学姐|学长|青年|姐姐|兄长|世子|医生|总裁|前辈)/.test(文)) return '青年'
  return ''
}

export function 匹配角色声型(角色信息 = {}, 已占集合 = new Set(), 声线表 = []) {
  const 名 = String(角色信息.name || 角色信息.名 || '').trim()
  const 显式性别 = String(角色信息.gender || 角色信息.性别 || '').trim()
  const 描述 = [
    角色信息.brief, 角色信息.简述, 角色信息.性格, 角色信息.身份,
    Array.isArray(角色信息.tags) ? 角色信息.tags.join(' ') : 角色信息.标签,
  ].filter(Boolean).join(' ')
  const gender = (显式性别 === '男' || 显式性别 === '女') ? 显式性别 : 推断角色性别(描述, 名)
  const 推断龄 = 推断年龄段(描述, 名)
  const age = String(角色信息.ageBand || 角色信息.年龄段 || 推断龄 || (gender === '男' ? '少年' : '少女'))
  const 显式声型 = String(角色信息.archetype || 角色信息.voiceId || '').trim()

  const 全表 = Array.isArray(声线表) ? 声线表 : []
  if (显式声型) {
    const 直中 = 全表.find((v) => v && v.id === 显式声型)
    if (直中) {
      已占集合.add(直中.id)
      return { gender: 直中.gender || gender, ageBand: 直中.ageBand || age, archetype: 直中.id, archetypeName: 直中.name, playback_speed: 直中.playback_speed || 1.0, clarity_eq: 直中.clarity_eq || 0 }
    }
  }

  /* 默认自动分配仅从通用 Apache-2.0 声型池挑选（不改动既有中文卡默认配音，也不误把日配真人干声塞给普通中文卡） */
  const 通用同性池 = 全表.filter((v) => v && v.gender === gender && v.pack !== 'ja-free' && !/^JA_/.test(String(v.id || '')))
  const 同性池 = 通用同性池.length ? 通用同性池 : 全表.filter((v) => v && v.gender === gender)
  if (!同性池.length) return { gender, ageBand: age, archetype: gender === '男' ? 'M01_dry_cynical_boy' : 'F02_natural_warm_girl', playback_speed: 1.0, clarity_eq: 0 }

  /* 硬年龄段隔离池：老年只用老年声线，幼童只用童声，少年少女/青年绝不误落老年或幼童声线 */
  let 池 = 同性池
  if (age === '老年') {
    const 专 = 同性池.filter((v) => v.ageBand === '老年')
    if (专.length) 池 = 专
  } else if (age === '幼童') {
    const 专 = 同性池.filter((v) => v.ageBand === '幼童')
    if (专.length) 池 = 专
  } else if (age === '中年') {
    const 专 = 同性池.filter((v) => v.ageBand === '中年' || v.ageBand === '成年')
    if (专.length) 池 = 专
  } else {
    const 常规 = 同性池.filter((v) => v.ageBand !== '老年' && v.ageBand !== '幼童')
    if (常规.length) 池 = 常规
  }

  /* 关键词扩展同义词打分（覆盖 26 通用全年龄声型，默认不抢占 10 日配参考声型） */
  const 匹配文本 = 名 + ' ' + 描述
  const 同义扩展 = [
    [/冰山|毒舌|清冷|高冷|冷淡|优等生|孤高|克制|部长/, ['高冷', '清冷', '克制', '理性', '毒舌']],
    [/元气|团子|温柔|开朗|阳光|现充|友善|邻家|活泼同班/, ['元气', '开朗', '随和', '真诚', '阳光', '爽朗']],
    [/小恶魔|学妹|后辈|狡黠|双面|撒娇|俏皮|机灵/, ['小恶魔', '俏皮', '灵动', '撒娇', '学妹']],
    [/妹妹|兄控|初中|清脆|闹腾|家务/, ['妹妹', '清脆', '活泼', '机智', '亲昵']],
    [/老师|教师|御姐|吸烟|相亲|豪爽|护短|女侠|前辈/, ['御姐', '成熟', '爽朗', '护短', '教师']],
    [/姐姐|大学|神秘|腹黑|压迫感|游刃有余|贵女|观察者/, ['大姐姐', '优雅', '神秘', '腹黑', '从容']],
    [/不良|大姐头|酷飒|沙哑|嘴硬|女武者|酷女孩/, ['酷女孩', '飒爽', '直率', '大姐头', '嘴硬']],
    [/治愈|文静|文学|体贴|害羞|柔弱|圣女|医者|青梅/, ['温柔', '文静', '治愈', '体贴', '柔软']],
    [/奶奶|老奶奶|婆婆|祖母|外婆|姥姥|老太太|慈祥|和蔼/, ['奶奶', '老奶奶', '婆婆', '慈祥', '和蔼']],
    [/小女孩|幼童|女童|幼女|萝莉|小学生|小朋友|软萌|天真/, ['小女孩', '女童', '童声', '软萌', '天真']],
    [/妈妈|母亲|太太|阿姨|夫人|温婉|贤惠/, ['妈妈', '母亲', '阿姨', '温婉', '中年']],
    [/死鱼眼|孤狼|自爆|吐槽|阴郁|别扭|现实派/, ['吐槽', '孤狼', '理性', '平淡', '死鱼眼']],
    [/中二|热血|文豪|剑豪|冒险|冲劲|大嗓门/, ['热血', '直率', '中二', '干劲', '冒险']],
    [/贵公子|冷静|学霸|完美|世子|军师/, ['清冷', '优雅', '贵公子', '冷静']],
    [/温和|斯文|暖男|学长|体贴|礼貌|柔和/, ['温和', '斯文', '学长', '治愈', '礼貌']],
    [/大叔|沉稳|老爹|师父|掌柜|沧桑|长辈/, ['大叔', '沉稳', '醇厚', '长辈', '导师']],
    [/爷爷|老爷爷|外公|姥爷|老伯|老先生|老者|长老|宗师|苍老/, ['爷爷', '老爷爷', '老者', '苍老', '慈祥']],
    [/小男孩|男童|正太|顽皮|小学生|小朋友/, ['小男孩', '男童', '童声', '正太', '顽皮']],
    [/校长|父亲|爸爸|严厉|威严|低沉|掌门|上位者|霸总|家主/, ['威严', '校长', '父亲', '严厉', '低沉', '中年']],
  ]
  const 命中的词 = new Set()
  for (const [正则, 词表] of 同义扩展) {
    if (正则.test(匹配文本)) 词表.forEach((w) => 命中的词.add(w))
  }

  let 排 = 池.map((v, idx) => {
    let 分 = 0
    for (const t of (v.tags || [])) {
      if (匹配文本.includes(t)) 分 += 6
      if (命中的词.has(t)) 分 += 4
    }
    for (const 段 of String(v.suitable || '').split(/[、，,\s]+/)) {
      if (段 && 段.length >= 2 && 匹配文本.includes(段)) 分 += 8
    }
    if (age && v.ageBand === age) 分 += 12
    /* 确定性哈希微扰：无标签角色也能按名字稳定散列，不全部挤在 0 号音色 */
    let 哈希 = 0
    for (let i = 0; i < 名.length; i++) 哈希 = ((哈希 * 31) + 名.charCodeAt(i)) >>> 0
    分 += ((哈希 + idx * 7) % 5) * 0.1
    return { v, 分 }
  }).sort((a, b) => b.分 - a.分)

  let 选 = 排.find((x) => !已占集合.has(x.v.id))
  if (!选) 选 = 排[0]
  已占集合.add(选.v.id)
  return {
    gender,
    ageBand: 选.v.ageBand || age,
    archetype: 选.v.id,
    archetypeName: 选.v.name,
    playback_speed: 选.v.playback_speed || 1.0,
    clarity_eq: 选.v.clarity_eq || 0,
  }
}

/* 0-Token 诊断用：校验 voiceCards 是否存在老年/幼童/性别错配（如奶奶配成少女声、爷爷配成少年声） */
export function 校验配声卡年龄性别(voiceCards = {}, 人物简述表 = {}) {
  const 错配 = []
  const 女声前缀 = /^(?:JA_)?F\d{2}_/
  const 男声前缀 = /^(?:JA_)?M\d{2}_/
  const 老年声型 = new Set(['F09_kind_grandma', 'M07_wise_elder'])
  const 幼童声型 = new Set(['F10_sweet_child_girl', 'M08_lively_child_boy', 'M11_clear_child_boy'])
  for (const [名, cfg] of Object.entries(voiceCards || {})) {
    if (!cfg || typeof cfg !== 'object') continue
    const arch = String(cfg.archetype || cfg.voiceId || '').trim()
    if (!arch) continue
    const 上下文 = [名, cfg.brief, cfg.简述, 人物简述表[名]].filter(Boolean).join(' ')
    const 期望性别 = (cfg.gender === '男' || cfg.gender === '女') ? cfg.gender : 推断角色性别(上下文, 名)
    const 期望龄 = 推断年龄段(上下文, 名)
    if (期望性别 === '女' && 男声前缀.test(arch)) {
      错配.push({ 角色: 名, 原因: `女性角色「${名}」绑定了男声「${arch}」`, 建议: '改配对应年龄段的 F01~F15 / JA_F01~F06 女声' })
      continue
    }
    if (期望性别 === '男' && 女声前缀.test(arch)) {
      错配.push({ 角色: 名, 原因: `男性角色「${名}」绑定了女声「${arch}」`, 建议: '改配对应年龄段的 M01~M11 / JA_M01~M04 男声' })
      continue
    }
    if (期望龄 === '老年' && !老年声型.has(arch)) {
      const 推荐 = 期望性别 === '男' ? 'M07_wise_elder（苍老和蔼爷爷）' : 'F09_kind_grandma（慈祥温和奶奶）'
      错配.push({ 角色: 名, 原因: `老年角色「${名}」错配了非老年声线「${arch}」`, 建议: `建议改为 ${推荐}` })
    } else if (期望龄 === '幼童' && !幼童声型.has(arch)) {
      const 推荐 = 期望性别 === '男' ? 'M08_lively_child_boy / M11_clear_child_boy（小男孩）' : 'F10_sweet_child_girl（软萌天真小女孩）'
      错配.push({ 角色: 名, 原因: `幼童角色「${名}」错配了非童声声线「${arch}」`, 建议: `建议改为 ${推荐}` })
    }
  }
  return 错配
}

/* 语言自动识别 */
export function 识别台词语种(文 = '') {
  const s = String(文 || '').trim()
  if (!s) return 'zh'
  if (/[\u3040-\u30ff]/.test(s)) return 'ja'
  const 拉丁 = (s.match(/[A-Za-z]/g) || []).length
  const 汉字 = (s.match(/[\u4e00-\u9fff]/g) || []).length
  if (拉丁 > 汉字 * 2 && 拉丁 >= 4) return 'en'
  return 'zh'
}

/* 清洗送入 TTS 的台词：剥除舞台动作括号、句首连续省略号（防 Qwen3-TTS EOS 卡死）与不可发音符号 */
export function 清洗朗读台词(原文 = '') {
  let s = String(原文 || '')
    .replace(/<[^>]+>/g, '')
    .replace(/（[^）]{1,24}）/g, '')
    .replace(/\([^)]{1,24}\)/g, '')
    .replace(/【[^】]{1,20}】/g, '')
    .replace(/^[….\s，,、；;：:~～\-—─]+/, '')
    .replace(/[—─]{2,}|\.{3,}|…+/g, '，')
    .replace(/[，,]{2,}/g, '，')
    .replace(/，+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  /* 纯标点/省略号无需发声 */
  if (!/[\u4e00-\u9fff\u3040-\u30ffA-Za-z0-9]/.test(s)) return ''
  return s.slice(0, 600)
}

export function 取本机局域网IP() {
  const 出 = []
  try {
    const 网卡 = networkInterfaces()
    for (const 列表 of Object.values(网卡 || {})) {
      for (const 项 of (列表 || [])) {
        if (!项 || 项.internal) continue
        if (项.family === 'IPv4' || 项.family === 4) 出.push(项.address)
      }
    }
  } catch {}
  return 出
}

/* 一键并发扫描本机已启动的开源 TTS 服务（800ms 快速超时） */
export async function 扫描本机TTS() {
  const 探针 = [
    { provider: 'qwen_local', name: 'Qwen3-TTS 1.7B', baseUrl: 'http://127.0.0.1:8088', path: '/health' },
    { provider: 'gptsovits', name: 'GPT-SoVITS', baseUrl: 'http://127.0.0.1:9880', path: '/' },
    { provider: 'fish_local', name: 'Fish Speech', baseUrl: 'http://127.0.0.1:8080', path: '/v1/health' },
    { provider: 'indextts_local', name: 'IndexTTS / CosyVoice', baseUrl: 'http://127.0.0.1:9881', path: '/v1/models' },
    { provider: 'voicevox_local', name: 'VOICEVOX', baseUrl: 'http://127.0.0.1:50021', path: '/version' },
  ]
  const 结果 = await Promise.all(探针.map(async (p) => {
    const t0 = Date.now()
    try {
      const r = await fetch(p.baseUrl + p.path, { signal: AbortSignal.timeout(850) })
      /* GPT-SoVITS 根路径可能回 404/405 JSON，只要 TCP+HTTP 响应即代表进程在线 */
      const 在线 = r.status < 500
      let detail = ''
      let vramTotalMb = 0
      let recommendedBatch = p.provider === 'qwen_local' ? 3 : 1
      if (r.ok) {
        const txt = await r.text().catch(() => '')
        try {
          const j = JSON.parse(txt)
          vramTotalMb = Number(j.vram_total_mb) || 0
          if (p.provider === 'qwen_local') {
            if (Number(j.recommended_batch) >= 1) recommendedBatch = Math.min(6, Math.max(1, Number(j.recommended_batch)))
            else if (vramTotalMb > 0) {
              recommendedBatch = vramTotalMb < 6800 ? 1 : (vramTotalMb < 7600 ? 2 : (vramTotalMb < 11000 ? 3 : (vramTotalMb < 15500 ? 4 : 6)))
            }
            const vramTag = vramTotalMb > 0 ? ` · ${Math.round(vramTotalMb / 1024)}GB` : ''
            const voiceTag = Number(j.seed_voices) >= 36 ? ` · 36声型${j.same_lang_icl ? '·同语种ICL' : ''}` : (Number(j.seed_voices) > 0 ? ` · ${j.seed_voices}声型` : '')
            detail = j.gpu ? `${j.gpu}${vramTag}${voiceTag} (GPU批并行推荐${recommendedBatch}句)` : (j.version ? `v${j.version}${voiceTag}` : '在线')
          } else {
            recommendedBatch = 1
            detail = j.version ? `v${j.version} (单卡串行预载)` : '在线 (单卡串行预载)'
          }
        } catch {
          detail = (txt.slice(0, 40).trim() || '在线') + (p.provider === 'qwen_local' ? '' : ' (单卡串行预载)')
        }
      } else if (在线 && p.provider !== 'qwen_local') {
        detail = `HTTP ${r.status} (单卡串行预载)`
      }
      return { ...p, online: 在线, latencyMs: Date.now() - t0, detail: detail || ('HTTP ' + r.status), vramTotalMb, recommendedBatch }
    } catch {
      return { ...p, online: false, latencyMs: Date.now() - t0, detail: '未启动' }
    }
  }))
  return {
    ok: true,
    lanIps: 取本机局域网IP(),
    services: 结果,
    recommended: 结果.find((x) => x.online) || null,
  }
}

/* 拉取指定平台的可用音色列表（始终融合 14 种二次元通用声型标签） */
export async function 拉取平台音色(请求 = {}, HERE = '') {
  const 包 = 读内置语音包(HERE)
  const provider = String(请求.provider || 'qwen_local').trim()
  const baseUrl = String(请求.baseUrl || (TTS_PROVIDERS.find((x) => x.id === provider)?.defaultUrl) || '').replace(/\/+$/, '')
  const apiKey = String(请求.apiKey || '').trim()

  const 内置声线 = 包.voices.map((v) => ({
    id: v.id,
    name: v.pack === 'ja-free' ? `${v.name}（日配真人·${v.gender}·${v.ageBand}）` : `${v.name}（${v.gender}·${v.ageBand}）`,
    gender: v.gender,
    ageBand: v.ageBand,
    pack: v.pack || 'universal-zh',
    language: v.language || 'Chinese',
    credit: v.credit || '',
    license: v.license || '',
    tags: v.tags,
    suitable: v.suitable,
    previewUrl: v.previewUrl,
    playback_speed: v.playback_speed || 1.0,
    clarity_eq: v.clarity_eq || 0,
    builtinArchetype: true,
  }))

  const 远端附加 = []
  try {
    if (provider === 'qwen_local' && baseUrl) {
      const r = await fetch(baseUrl + '/v1/voices', { signal: AbortSignal.timeout(2000) })
      if (r.ok) {
        const j = await r.json()
        for (const v of (j.voices || [])) {
          if (!内置声线.some((b) => b.id === v.id)) {
            远端附加.push({ id: v.id, name: v.name || v.id, gender: v.gender || '女', tags: v.tags || [], builtinArchetype: false })
          }
        }
      }
    } else if (provider === 'voicevox_local' && baseUrl) {
      const r = await fetch(baseUrl + '/speakers', { signal: AbortSignal.timeout(2000) })
      if (r.ok) {
        const list = await r.json()
        for (const sp of (Array.isArray(list) ? list : [])) {
          for (const st of (sp.styles || [])) {
            远端附加.push({ id: String(st.id), name: `${sp.name} · ${st.name}`, gender: '女', tags: ['日语', 'VOICEVOX'], builtinArchetype: false })
          }
        }
      }
    } else if (provider === 'elevenlabs' && baseUrl && apiKey) {
      const r = await fetch(baseUrl + '/voices', {
        headers: { 'xi-api-key': apiKey },
        signal: AbortSignal.timeout(4000),
      })
      if (r.ok) {
        const j = await r.json()
        for (const v of (j.voices || [])) {
          const g = v.labels?.gender === 'male' ? '男' : '女'
          远端附加.push({ id: v.voice_id, name: `${v.name}（ElevenLabs·${g}）`, gender: g, tags: Object.values(v.labels || {}), previewUrl: v.preview_url || '', builtinArchetype: false })
        }
      }
    }
  } catch {}

  return {
    ok: true,
    provider,
    priceStamp: TTS_PRICE_STAMP,
    voices: 内置声线.concat(远端附加),
  }
}

/* 跨语种轻翻译缓存（仅当玩家显式开启「中字日配」或「中字英配」时按需触发；无 AI 密钥时自动走免费轻译兜底） */
const _译缓存 = new Map()
let _google译熔断至 = 0
async function 按需转译配音台词(台词, 源语, 目标语, 角色名, 轻译回调) {
  if (!目标语 || 目标语 === 'auto' || 目标语 === 源语) return 台词
  const 键 = `${目标语}|${角色名}|${台词}`
  if (_译缓存.has(键)) return _译缓存.get(键)

  const 是外语 = 目标语 === 'ja' || 目标语 === 'en'
  function 规范译文(结果) {
    let 候选 = String(结果 || '').trim().replace(/^["「『]|["」』]$/g, '').trim()
    if (目标语 === 'ja') {
      if (!/[ぁ-ゖァ-ヺ]/.test(候选) || /[吗们这没给谢请过]/.test(候选)) return ''
      候选 = 候选.replace(/(?<=[\u3040-\u30ff\u4e00-\u9fff])\s+(?=[\u3040-\u30ff\u4e00-\u9fff])/g, '').replace(/，/g, '、')
    }
    if (目标语 === 'en' && (!/[a-z]/i.test(候选) || /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(候选))) return ''
    return 候选
  }

  let 译 = ''
  if (typeof 轻译回调 === 'function') {
    try {
      const 目标名 = 目标语 === 'ja' ? '自然口语化的二次元动漫日语台词（只输出日文台词本身，不要罗马音与解释）'
        : 目标语 === 'en' ? 'natural spoken anime English dialogue (output ONLY the spoken English line, no quotes or notes)'
          : '自然的中文对白（只输出中文台词本身）'
      译 = 规范译文(await 轻译回调(台词, 目标名, 角色名))
    } catch {}
  }
  if (!译 && 是外语 && Date.now() >= _google译熔断至) {
    try {
      const sl = 源语 === 'ja' ? 'ja' : (源语 === 'en' ? 'en' : 'zh-CN')
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${目标语}&dt=t&q=${encodeURIComponent(台词)}`
      const r = await fetch(url, { signal: AbortSignal.timeout(3200), headers: { 'user-agent': 'Mozilla/5.0' } })
      if (r.ok) {
        const j = await r.json()
        if (Array.isArray(j) && Array.isArray(j[0])) {
          译 = 规范译文(j[0].map(s => (Array.isArray(s) && s[0]) ? s[0] : '').join(''))
        }
      }
    } catch {}
    if (!译) _google译熔断至 = Date.now() + 180000
  }
  if (!译 && 是外语) {
    try {
      const sl = 源语 === 'ja' ? 'ja' : (源语 === 'en' ? 'en' : 'zh-CN')
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(台词)}&langpair=${sl}|${目标语}`
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) })
      if (r.ok) {
        const j = await r.json()
        const 候选 = String(j?.responseData?.translatedText || '').trim()
        if (候选 && !/MYMEMORY WARNING/i.test(候选)) 译 = 规范译文(候选)
      }
    } catch {}
  }
  if (!译) return 是外语 ? null : 台词
  if (_译缓存.size >= 500) _译缓存.delete(_译缓存.keys().next().value)
  _译缓存.set(键, 译)
  return 译
}

function 解析预设映射音色(provider, voiceId, gender = '女') {
  const 表 = PRESET_VOICE_MAP[provider] || {}
  if (表[voiceId]) return 表[voiceId]
  /* 若用户自己填了平台原生 voice_id（不以 F/M+两位数字或 JA_F/M+两位数字开头），原样透传 */
  if (voiceId && !/^(?:JA_)?[FM]\d{2}_/.test(voiceId)) return voiceId
  const 默认键 = gender === '男' ? 'M01_dry_cynical_boy' : 'F02_natural_warm_girl'
  return 表[默认键] || voiceId
}

/* Qwen3-TTS 本机种子克隆自动注册记录 + 单显卡实时抢占/零积压预取队列 */
const _qwen已注册 = new Set()
const _本地预取队列 = new Map()
const _在途本地预取控制器 = new Map()

function 是本地单卡引擎(provider, baseUrl) {
  return ['qwen_local', 'gptsovits', 'fish_local', 'indextts_local', 'voicevox_local'].includes(provider) ||
    /^https?:\/\/(?:127\.0\.0\.1|localhost|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(String(baseUrl || ''))
}
export function 取平台并行策略(provider = 'qwen_local', baseUrl = '', 显存推荐 = 0) {
  const 项 = TTS_PROVIDERS.find((x) => x.id === provider) || TTS_PROVIDERS[0]
  if (provider === 'qwen_local') {
    const 推荐 = Number(显存推荐) >= 1 ? Math.min(6, Math.max(1, Math.floor(Number(显存推荐)))) : (项.defaultParallel || 3)
    return { mode: 'gpu_batch', supportsBatch: true, defaultParallel: 推荐, maxParallel: 项.maxParallel || 6, note: 项.parallelNote || '' }
  }
  if (是本地单卡引擎(provider, baseUrl)) {
    return { mode: 'local_serial', supportsBatch: false, defaultParallel: 1, maxParallel: 1, note: '本机/局域网单卡引擎自动串行预载 1 句（防爆显存）' }
  }
  return {
    mode: 'cloud_http',
    supportsBatch: false,
    defaultParallel: 项.defaultParallel || 2,
    maxParallel: 项.maxParallel || 3,
    note: 项.parallelNote || '',
  }
}
function 是云端限流错误(err) {
  const m = String(err?.message || err || '')
  return err?.status === 429 || /HTTP\s*429|too_many_concurrent|rate[_\s-]*limit|Throttling|1002|1039|3003|并发|限流|请求过[于多]|频繁/i.test(m)
}
function 可中断等待(毫秒, 外部信号) {
  return new Promise((resolve, reject) => {
    if (外部信号?.aborted) return reject(造中止错())
    const 计时 = setTimeout(() => {
      if (外部信号) 外部信号.removeEventListener('abort', 当中止)
      resolve()
    }, 毫秒)
    function 当中止() {
      clearTimeout(计时)
      reject(造中止错())
    }
    if (外部信号) 外部信号.addEventListener('abort', 当中止, { once: true })
  })
}
function 造中止错(消息 = '语音请求已取消') {
  const err = new Error(消息)
  err.name = 'AbortError'
  err.status = 499
  return err
}
function 组合信号(外部信号, 超时毫秒 = 55000) {
  const 超时 = AbortSignal.timeout(超时毫秒)
  if (!外部信号) return 超时
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([外部信号, 超时])
  return 外部信号
}

/* 核心统一语音合成代理（支持 X-TTS-Priority: live|prefetch 实时抢占、云端 429 自动退避重试与客户端断连即停） */
export async function 合成角色语音(请求 = {}, HERE = '', 选项 = {}) {
  const provider = String(请求.provider || 'qwen_local').trim()
  const 平台项 = TTS_PROVIDERS.find((x) => x.id === provider) || TTS_PROVIDERS[0]
  const baseUrl = String(请求.baseUrl || 平台项.defaultUrl || '').trim().replace(/\/+$/, '')
  const 优先级 = String(选项.priority || 请求.priority || 'live').toLowerCase() === 'prefetch' ? 'prefetch' : 'live'
  const 外部信号 = 选项.signal || null
  if (外部信号?.aborted) throw 造中止错()

  const 本地单卡 = 是本地单卡引擎(provider, baseUrl)
  const 队列键 = baseUrl || provider
  if (本地单卡 && 优先级 === 'live') {
    const 在途预取 = _在途本地预取控制器.get(队列键)
    if (在途预取) {
      _在途本地预取控制器.delete(队列键)
      try { 在途预取.abort() } catch {}
    }
  }
  if (本地单卡 && 优先级 === 'prefetch') {
    const 前序 = _本地预取队列.get(队列键) || Promise.resolve()
    let 释放
    const 当前锁 = new Promise((r) => { 释放 = r })
    _本地预取队列.set(队列键, 前序.catch(() => {}).then(() => 当前锁))
    try {
      await 前序.catch(() => {})
      if (外部信号?.aborted) throw 造中止错('过期语音预取已在排队期跳过')
      const 预取AC = new AbortController()
      const 联动中止 = () => { try { 预取AC.abort() } catch {} }
      if (外部信号) 外部信号.addEventListener('abort', 联动中止, { once: true })
      _在途本地预取控制器.set(队列键, 预取AC)
      try {
        return await _执行合成角色语音(请求, HERE, { ...选项, signal: 预取AC.signal, priority: 'prefetch' }, provider, baseUrl)
      } finally {
        if (外部信号) 外部信号.removeEventListener('abort', 联动中止)
        if (_在途本地预取控制器.get(队列键) === 预取AC) _在途本地预取控制器.delete(队列键)
      }
    } finally {
      释放()
    }
  }
  try {
    return await _执行合成角色语音(请求, HERE, { ...选项, signal: 外部信号, priority: 优先级 }, provider, baseUrl)
  } catch (err) {
    if (!本地单卡 && !外部信号?.aborted && 是云端限流错误(err)) {
      await 可中断等待(780 + Math.floor(Math.random() * 240), 外部信号)
      try {
        return await _执行合成角色语音(请求, HERE, { ...选项, signal: 外部信号, priority: 优先级 }, provider, baseUrl)
      } catch (err2) {
        if (是云端限流错误(err2)) err2.status = 429
        throw err2
      }
    }
    throw err
  }
}

async function _执行合成角色语音(请求 = {}, HERE = '', 选项 = {}, provider = 'qwen_local', baseUrl = '') {
  const t0 = Date.now()
  const 优先级 = 选项.priority === 'prefetch' ? 'prefetch' : 'live'
  const 运行信号 = 选项.signal || null
  if (运行信号?.aborted) throw 造中止错()
  const apiKey = String(请求.apiKey || '').trim()
  const who = String(请求.who || '').trim()
  const mood = String(请求.mood || '平静').trim()
  const brief = String(请求.brief || '').trim()
  const gender = String(请求.gender || '女').trim()
  const voiceId = String(请求.voiceId || (gender === '男' ? 'M01_dry_cynical_boy' : 'F02_natural_warm_girl')).trim()
  const speed = Math.max(0.75, Math.min(1.4, Number(请求.speed) || 1.0))
  const targetLang = String(请求.lang || 'auto').trim().toLowerCase()

  const 净台词 = 清洗朗读台词(请求.text || '')
  if (!净台词) {
    const err = new Error('台词仅含标点或为空，无需合成')
    err.status = 400
    throw err
  }

  const 源语 = 识别台词语种(净台词)
  const 最终语 = (targetLang === 'ja' || targetLang === 'en' || targetLang === 'zh') ? targetLang : 源语
  const 朗读文本 = await 按需转译配音台词(净台词, 源语, 最终语, who, 选项.轻译回调)
  if (运行信号?.aborted) throw 造中止错()
  if (朗读文本 === null) {
    const err = new Error(最终语 === 'ja' ? '日语台词翻译失败，可重试本句配音' : '英语台词翻译失败，可重试本句配音')
    err.status = 422
    err.code = 'TTS_TRANSLATION_FAILED'
    throw err
  }

  const 包 = 读内置语音包(HERE)
  const 种子 = 包.voices.find((v) => v.id === voiceId) || null
  const 语气说明 = MOOD_INSTRUCT_ZH[mood] || MOOD_INSTRUCT_ZH.平静
  const 完整指令 = brief ? `${语气说明}（角色声线：${brief.slice(0, 60)}）` : 语气说明

  /* 1. PC 本机 Qwen3-TTS (8088) */
  if (provider === 'qwen_local') {
    const 语言名 = 最终语 === 'ja' ? 'Japanese' : (最终语 === 'en' ? 'English' : 'Chinese')
    /* 优先查询本机 Qwen3-TTS 当前加载模式与是否已注册 14 种子声线 */
    let 支持Base克隆 = false
    if (种子) {
      if (_qwen已注册.has(baseUrl + '|' + 种子.id)) {
        支持Base克隆 = true
      } else {
        try {
          const vr = await fetch(baseUrl + '/v1/voices', { signal: 组合信号(运行信号, 1500) })
          if (vr.ok) {
            const vj = await vr.json()
            if (Array.isArray(vj.registered_clones) && vj.registered_clones.includes(种子.id)) {
              _qwen已注册.add(baseUrl + '|' + 种子.id)
              支持Base克隆 = true
            } else if (种子.seedFile && !_qwen已注册.has(baseUrl + '|' + 种子.id)) {
              const reg = await fetch(baseUrl + '/v1/tts/clone/register', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  voice_id: 种子.id,
                  ref_text: 种子.ref_text,
                  audio_base64: readFileSync(种子.seedFile).toString('base64'),
                  audio_ext: 'mp3',
                }),
                signal: 组合信号(运行信号, 25000),
              })
              if (reg.ok) {
                _qwen已注册.add(baseUrl + '|' + 种子.id)
                支持Base克隆 = true
              }
            }
          }
        } catch {}
      }
    }

    const 请求体 = 支持Base克隆
      ? { input: 朗读文本, model: 'qwen3-tts-1.7b-base', voice: 种子.id, language: 语言名, mood }
      : { input: 朗读文本, model: 'qwen3-tts-1.7b-custom', voice: 解析预设映射音色('qwen_custom', voiceId, gender), language: 语言名, mood, instruct: 语气说明 }

    const r = await fetch(baseUrl + '/v1/audio/speech', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-tts-priority': 优先级 },
      body: JSON.stringify(请求体),
      signal: 组合信号(运行信号, 55000),
    })
    if (r.status === 499) throw 造中止错('语音请求已被新句抢占')
    if (!r.ok) throw new Error(`本机 Qwen3-TTS 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    return {
      audio: Buffer.from(await r.arrayBuffer()),
      mime: r.headers.get('content-type') || 'audio/wav',
      latencyMs: Date.now() - t0,
      spokenLang: 最终语,
    }
  }

  /* 2. PC 本机 GPT-SoVITS (9880) */
  if (provider === 'gptsovits') {
    if (!种子 || !种子.seedFile) throw new Error('GPT-SoVITS 需要有效的内置参考种子音频：' + voiceId)
    const r = await fetch(baseUrl + '/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: 朗读文本,
        text_lang: 最终语,
        ref_audio_path: resolve(种子.seedFile),
        prompt_text: 种子.ref_text,
        prompt_lang: 种子.language === 'Japanese' ? 'ja' : 'zh',
        speed_factor: speed,
        media_type: 'wav',
      }),
      signal: 组合信号(运行信号, 55000),
    })
    if (!r.ok) throw new Error(`本机 GPT-SoVITS 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    return { audio: Buffer.from(await r.arrayBuffer()), mime: 'audio/wav', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 3. Fish Speech 本机 (8080) & Fish Audio 云端 */
  if (provider === 'fish_local' || provider === 'fish_cloud') {
    if (provider === 'fish_cloud' && !apiKey) throw new Error('请填写 Fish Audio API Key')
    const 头 = { 'content-type': 'application/json' }
    if (provider === 'fish_cloud') 头.model = 请求.model || 's1'
    if (apiKey) 头.authorization = 'Bearer ' + apiKey
    const 体 = { text: 朗读文本, format: 'mp3', prosody: { speed } }
    if (种子 && 种子.seedFile) {
      体.references = [{ audio: readFileSync(种子.seedFile).toString('base64'), text: 种子.ref_text }]
    } else if (voiceId) {
      体.reference_id = voiceId
    }
    const url = baseUrl.endsWith('/tts') ? baseUrl : (baseUrl.includes('/v1') ? baseUrl + '/tts' : baseUrl + '/v1/tts')
    const r = await fetch(url, { method: 'POST', headers: 头, body: JSON.stringify(体), signal: 组合信号(运行信号, 55000) })
    if (!r.ok) throw new Error(`Fish TTS 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    return { audio: Buffer.from(await r.arrayBuffer()), mime: r.headers.get('content-type') || 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 4. VOICEVOX 本机日语引擎 (50021) */
  if (provider === 'voicevox_local') {
    const spk = 解析预设映射音色('voicevox_local', voiceId, gender)
    const q = await fetch(`${baseUrl}/audio_query?text=${encodeURIComponent(朗读文本)}&speaker=${encodeURIComponent(spk)}`, {
      method: 'POST',
      signal: 组合信号(运行信号, 15000),
    })
    if (!q.ok) throw new Error(`VOICEVOX audio_query 失败 HTTP ${q.status}`)
    const queryJson = await q.json()
    queryJson.speedScale = speed
    const syn = await fetch(`${baseUrl}/synthesis?speaker=${encodeURIComponent(spk)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(queryJson),
      signal: 组合信号(运行信号, 35000),
    })
    if (!syn.ok) throw new Error(`VOICEVOX synthesis 失败 HTTP ${syn.status}`)
    return { audio: Buffer.from(await syn.arrayBuffer()), mime: 'audio/wav', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 5. 阿里云百炼 DashScope (qwen3-tts-flash) */
  if (provider === 'bailian') {
    if (!apiKey) throw new Error('请填写阿里云百炼 DashScope API Key')
    const spk = 解析预设映射音色('bailian', voiceId, gender)
    const blBase = /\/compatible-mode\//i.test(baseUrl) ? 'https://dashscope.aliyuncs.com/api/v1' : baseUrl
    const url = blBase.includes('multimodal-generation')
      ? blBase
      : blBase + '/services/aigc/multimodal-generation/generation'
    const languageType = 最终语 === 'ja' ? 'Japanese' : (最终语 === 'en' ? 'English' : (最终语 === 'zh' ? 'Chinese' : 'Auto'))
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
      body: JSON.stringify({
        model: 请求.model || 'qwen3-tts-flash',
        input: { text: 朗读文本, voice: spk, language_type: languageType },
      }),
      signal: 组合信号(运行信号, 35000),
    })
    if (!r.ok) throw new Error(`阿里云百炼返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    const j = await r.json()
    const audioObj = j?.output?.audio || {}
    if (audioObj.data) {
      return { audio: Buffer.from(audioObj.data, 'base64'), mime: 'audio/wav', latencyMs: Date.now() - t0, spokenLang: 最终语 }
    }
    if (audioObj.url) {
      const safeUrl = String(audioObj.url).replace(/^http:\/\//i, 'https://')
      const ar = await fetch(safeUrl, { signal: 组合信号(运行信号, 20000) }).catch(() => fetch(audioObj.url, { signal: 组合信号(运行信号, 20000) }))
      if (!ar.ok) throw new Error('百炼音频下载失败 HTTP ' + ar.status)
      return { audio: Buffer.from(await ar.arrayBuffer()), mime: ar.headers.get('content-type') || 'audio/wav', latencyMs: Date.now() - t0, spokenLang: 最终语 }
    }
    throw new Error('阿里云百炼未返回有效音频字段')
  }

  /* 6. MiniMax 海螺语音 (t2a_v2) */
  if (provider === 'minimax') {
    if (!apiKey) throw new Error('请填写 MiniMax API Key')
    const spk = 解析预设映射音色('minimax', voiceId, gender)
    const mmUrl = baseUrl.endsWith('/t2a_v2') ? baseUrl : (baseUrl.endsWith('/v1') ? baseUrl + '/t2a_v2' : baseUrl + '/v1/t2a_v2')
    const mmBody = {
      model: 请求.model || 'speech-02-turbo',
      text: 朗读文本,
      stream: false,
      voice_setting: { voice_id: spk, speed, vol: 1, pitch: 0, emotion: MOOD_TO_MINIMAX[mood] || 'calm' },
      audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
    }
    if (最终语 === 'ja') mmBody.language_boost = 'Japanese'
    else if (最终语 === 'en') mmBody.language_boost = 'English'
    else if (最终语 === 'zh') mmBody.language_boost = 'Chinese'
    const r = await fetch(mmUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
      body: JSON.stringify(mmBody),
      signal: 组合信号(运行信号, 35000),
    })
    if (!r.ok) throw new Error(`MiniMax 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    const j = await r.json()
    if (j?.base_resp?.status_code && j.base_resp.status_code !== 0) {
      throw new Error('MiniMax 报错：' + (j.base_resp.status_msg || j.base_resp.status_code))
    }
    const hex = j?.data?.audio
    if (!hex) throw new Error('MiniMax 未返回音频数据')
    return { audio: Buffer.from(hex, 'hex'), mime: 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 7. 火山引擎·豆包语音 (Seed-TTS 3.0 / openspeech v3 1.0/2.0 / 兼容自建 v1) */
  if (provider === 'volcengine') {
    const cleanKey = String(apiKey || '').trim()
    if (!cleanKey) throw new Error('请填写火山豆包密钥（3.0 填单个 API Key；1.0/2.0 填 appid|access_token）')
    const extraParam = String(请求.extraParam || '').trim()
    const useV1 = !/(?:openspeech\.bytedance\.com|volces\.com)/i.test(baseUrl) && /\/api\/v1\/tts\/?$/i.test(baseUrl)
    const useSeed30 = !useV1 && !cleanKey.includes('|')
    if (useV1) {
      const [appid, token] = cleanKey.split('|').map((s) => s.trim())
      const realToken = token || appid
      const spk = 解析预设映射音色('volcengine_v1', voiceId, gender)
      const r = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer;' + realToken },
        body: JSON.stringify({
          app: { appid: appid || 'default', token: realToken, cluster: 请求.cluster || 'volcano_tts' },
          user: { uid: 'eleckoi-galgame-player' },
          audio: { voice_type: spk, encoding: 'mp3', speed_ratio: speed },
          request: { reqid: Date.now() + '-' + Math.random().toString(36).slice(2, 8), text: 朗读文本, operation: 'query' },
        }),
        signal: 组合信号(运行信号, 35000),
      })
      if (!r.ok) throw new Error(`火山豆包返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
      const j = await r.json()
      if (!j?.data) throw new Error('火山豆包错误：' + (j?.message || JSON.stringify(j).slice(0, 140)))
      return { audio: Buffer.from(j.data, 'base64'), mime: 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
    }
    if (useSeed30) {
      const isLegacyResTag = /^(?:(?:doubao-)?seed-tts-[123]\.0|volc\.service_type\.\d+)$/i.test(extraParam)
      const hasCustomV30Voice = !!extraParam && !isLegacyResTag
      const v30Lang = 最终语 === 'ja' ? 'ja' : (最终语 === 'en' ? 'en' : (最终语 === 'zh' ? 'zh' : 'auto'))
      const v30MapKey = v30Lang === 'ja' ? 'volcengine_v3_ja' : (v30Lang === 'en' ? 'volcengine_v3_en' : 'volcengine_v3')
      const initVoice = hasCustomV30Voice
        ? extraParam
        : 解析预设映射音色(v30MapKey, voiceId, gender)
      const v30官方源 = 'https://voice.cn-beijing.volces.com'
      const v30Base = baseUrl || v30官方源 + '/api/v3/text-to-speech'
      const v30Endpoint = new URL(v30Base)
      const v30Spd = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0))
      const instTable = v30Lang === 'ja' ? MOOD_INSTRUCT_JA : (v30Lang === 'en' ? MOOD_INSTRUCT_EN : MOOD_INSTRUCT_ZH)
      const v30Inst = instTable[mood] ? [instTable[mood]] : []
      const runSeed30 = async (targetVoice) => {
        let v30Url
        if (v30Base.includes('{voice_id}')) {
          v30Url = v30Base.replace(/\{voice_id\}/g, encodeURIComponent(targetVoice))
        } else if (/\/streaming\/?$/i.test(v30Endpoint.pathname)) {
          v30Url = v30Endpoint.href
        } else if (v30Endpoint.origin === v30官方源 && v30Endpoint.pathname.replace(/\/+$/, '') === '/api/v3/text-to-speech') {
          const url = new URL(v30Endpoint)
          url.pathname = '/api/v3/text-to-speech/' + encodeURIComponent(targetVoice) + '/streaming'
          v30Url = url.href
        } else {
          throw new Error('请填写豆包 3.0 的完整 streaming 地址或含 {voice_id} 的自定义地址')
        }
        const v30Request = new URL(v30Url)
        if (!/^https?:$/.test(v30Request.protocol) || v30Request.origin !== v30Endpoint.origin || v30Request.username || v30Request.password) {
          throw new Error('豆包 3.0 合成请求与已配置的连接地址不一致')
        }
        for (const key of Array.from(v30Request.searchParams.keys())) {
          if (/^(?:api[_-]?key|x-api-key)$/i.test(key)) v30Request.searchParams.delete(key)
        }
        const r = await fetch(v30Request, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'X-Api-Key': cleanKey },
          redirect: 'error',
          body: JSON.stringify({
            text: 朗读文本,
            model_id: 'doubao-seed-tts-3.0',
            language_code: v30Lang,
            enable_subtitle: false,
            enable_inline_tag: false,
            output_format: { format: 'mp3', sample_rate: 24000, bit_rate: 64000 },
            voice_settings: { speed: v30Spd, volume: 1.0, pitch: 0, instructions: v30Inst },
          }),
          signal: 组合信号(运行信号, 35000),
        })
        const txt = await r.text().catch(() => '')
        const segs = []
        let errMsg = '', errCode = ''
        for (const rawLine of txt.split(/\r?\n/)) {
          let ln = rawLine.trim()
          if (!ln) continue
          if (ln.startsWith('data:')) ln = ln.slice(5).trim()
          if (!ln || ln === '[DONE]') continue
          try {
            const obj = JSON.parse(ln)
            if (obj?.event === 'audio' && obj.audio) segs.push(Buffer.from(obj.audio, 'base64'))
            else if (obj?.event === 'final') break
            else if (obj?.event === 'error') {
              errCode = obj?.error?.code || obj?.error?.type || obj?.code || ''
              errMsg = obj?.error?.message || obj?.message || '火山豆包 3.0 合成失败'
              break
            }
          } catch {}
        }
        return { ok: r.ok && !(errMsg && !segs.length), status: r.status, errCode, errMsg, txt, segs }
      }
      let s30 = await runSeed30(initVoice)
      const errMix0 = `${s30.errCode} ${s30.errMsg}`
      const isVoiceDenied = (s30.status === 400 || s30.status === 403 || s30.status === 404) && /voice_access_denied|voice_not_found|invalid_voice_id/i.test(errMix0)
      if (!s30.ok && isVoiceDenied && !hasCustomV30Voice) {
        const fbVoice = gender === '男'
          ? 'multi_male_fanjuanqingnian_v3_uranus_bigtts'
          : (initVoice === 'multi_female_shuangkuaisisi_v3_uranus_bigtts'
            ? 'multi_female_vv_v3_uranus_bigtts'
            : 'multi_female_shuangkuaisisi_v3_uranus_bigtts')
        if (fbVoice !== initVoice) s30 = await runSeed30(fbVoice)
      }
      if (!s30.ok && (s30.status === 429 || /rate_limit_exceeded|concurrent_limit_exceeded|too.?many|concurrency/i.test(`${s30.errCode} ${s30.errMsg}`))) {
        await new Promise((res) => setTimeout(res, 900))
        s30 = await runSeed30(initVoice)
      }
      if (!s30.ok) {
        if (isVoiceDenied && hasCustomV30Voice) {
          throw new Error(`自定义音色「${extraParam}」不可用（${s30.errCode || s30.status}）：请确认已在豆包 3.0 控制台开通且为 3.0 音色 ID`)
        }
        throw new Error(`火山豆包 3.0 返回 HTTP ${s30.status}: ${String(s30.errMsg || s30.txt).slice(0, 180)}`)
      }
      if (!s30.segs.length) throw new Error('火山豆包 3.0 未返回音频分片')
      return { audio: Buffer.concat(s30.segs), mime: 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
    }
    const [appid, token, resFromKey] = cleanKey.split('|').map((s) => s.trim())
    const vcUrl = (!baseUrl || /voice\.cn-beijing\.volces\.com/i.test(baseUrl))
      ? 'https://openspeech.bytedance.com/api/v3/tts/unidirectional'
      : (baseUrl.includes('/unidirectional') ? baseUrl : 'https://openspeech.bytedance.com/api/v3/tts/unidirectional')
    const resInit = resFromKey || String(请求.resourceId || extraParam || '').trim() || 'seed-tts-2.0'
    const allowAutoSwitch = !resFromKey && !String(请求.resourceId || extraParam || '').trim()
    const runV3 = async (resId) => {
      const tableKey = /2\.0|uranus/i.test(resId) ? 'volcengine_v2' : 'volcengine'
      const spk = 解析预设映射音色(tableKey, voiceId, gender)
      const r = await fetch(vcUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-Api-App-Key': appid || 'default',
          'X-Api-Access-Key': token,
          'X-Api-Resource-Id': resId,
        },
        body: JSON.stringify({
          user: { uid: 'eleckoi-galgame-player' },
          req_params: {
            text: 朗读文本,
            speaker: spk,
            audio_params: { format: 'mp3', sample_rate: 24000, speech_rate: Math.max(-50, Math.min(100, Math.round((speed - 1) * 100))) },
          },
        }),
        signal: 组合信号(运行信号, 35000),
      })
      const txt = await r.text().catch(() => '')
      if (!r.ok) return { ok: false, status: r.status, msg: txt, chunks: [] }
      const segs = []
      let errMsg = '', errCode = 0
      for (const rawLine of txt.split(/\r?\n/)) {
        let ln = rawLine.trim()
        if (!ln) continue
        if (ln.startsWith('data:')) ln = ln.slice(5).trim()
        if (!ln || ln === '[DONE]') continue
        try {
          const obj = JSON.parse(ln)
          if (obj?.code !== undefined && obj.code !== 0 && obj.code !== 20000000 && obj.code !== 200) {
            errCode = obj.code
            errMsg = obj.message || `火山豆包错误 code=${obj.code}`
          }
          if (obj?.data) segs.push(Buffer.from(obj.data, 'base64'))
        } catch {}
      }
      if (errMsg && !segs.length) return { ok: false, status: r.status, code: errCode, msg: errMsg, chunks: [] }
      return { ok: true, status: r.status, chunks: segs }
    }
    let res = await runV3(resInit)
    if (!res.ok && allowAutoSwitch && /403|450000|550000|resource|mismatch|grant/i.test(`${res.status} ${res.code || ''} ${res.msg || ''}`)) {
      for (const cand of ['seed-tts-2.0', 'seed-tts-1.0', 'volc.service_type.10029']) {
        if (cand === resInit) continue
        const alt = await runV3(cand)
        if (alt.ok && alt.chunks.length) { res = alt; break }
      }
    }
    if (!res.ok) throw new Error(`火山豆包 v3 返回 HTTP ${res.status}: ${String(res.msg || '').slice(0, 160)}`)
    if (!res.chunks.length) throw new Error('火山豆包 v3 未返回音频分片')
    return { audio: Buffer.concat(res.chunks), mime: 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 7b. 微软 Azure Speech TTS */
  if (provider === 'azure') {
    if (!apiKey) throw new Error('请填写微软 Azure Speech Subscription Key（或 region|key）')
    const [reg, azKey] = apiKey.includes('|') ? apiKey.split('|').map((s) => s.trim()) : ['', apiKey]
    const azUrl = reg ? `https://${encodeURIComponent(reg)}.tts.speech.microsoft.com/cognitiveservices/v1` : baseUrl
    const mapKey = 最终语 === 'ja' ? 'azure_ja' : (最终语 === 'en' ? 'azure_en' : 'azure_zh')
    const xmlLang = 最终语 === 'ja' ? 'ja-JP' : (最终语 === 'en' ? 'en-US' : 'zh-CN')
    const spk = 解析预设映射音色(mapKey, voiceId, gender)
    const pct = Math.round((speed - 1) * 100)
    const rate = `${pct >= 0 ? '+' : ''}${pct}%`
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
    const ssml = `<speak version='1.0' xml:lang='${xmlLang}'><voice xml:lang='${xmlLang}' name='${esc(spk)}'><prosody rate='${rate}'>${esc(朗读文本)}</prosody></voice></speak>`
    const r = await fetch(azUrl, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': azKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      },
      body: ssml,
      signal: 组合信号(运行信号, 35000),
    })
    if (!r.ok) throw new Error(`Azure TTS 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    return { audio: Buffer.from(await r.arrayBuffer()), mime: 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 8. ElevenLabs */
  if (provider === 'elevenlabs') {
    if (!apiKey) throw new Error('请填写 ElevenLabs API Key')
    const spk = 解析预设映射音色('elevenlabs', voiceId, gender)
    const r = await fetch(`${baseUrl}/text-to-speech/${encodeURIComponent(spk)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'xi-api-key': apiKey, accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: 朗读文本,
        model_id: 请求.model || 'eleven_flash_v2_5',
        voice_settings: { stability: 0.52, similarity_boost: 0.78, speed },
      }),
      signal: 组合信号(运行信号, 35000),
    })
    if (!r.ok) throw new Error(`ElevenLabs 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`)
    return { audio: Buffer.from(await r.arrayBuffer()), mime: 'audio/mpeg', latencyMs: Date.now() - t0, spokenLang: 最终语 }
  }

  /* 9. 硅基流动 SiliconFlow / OpenAI 兼容 / IndexTTS 本地 */
  if (provider !== 'indextts_local' && !apiKey && !/^https?:\/\/(?:127\.0\.0\.1|localhost|192\.168\.|10\.)/i.test(baseUrl)) {
    throw new Error('请填写该语音平台的 API Key')
  }
  const 是硅基 = provider === 'siliconflow' || /siliconflow\.cn/i.test(baseUrl)
  const spk = 解析预设映射音色(是硅基 ? 'siliconflow' : 'openai_compat', voiceId, gender)
  const model = 请求.model || 请求.extraParam || (是硅基 ? 'FunAudioLLM/CosyVoice2-0.5B' : (provider === 'openai_compat' ? 'gpt-4o-mini-tts' : 'tts-1'))
  const url = baseUrl.endsWith('/audio/speech') ? baseUrl : (baseUrl.endsWith('/v1') ? baseUrl + '/audio/speech' : baseUrl + '/v1/audio/speech')
  const 头 = { 'content-type': 'application/json' }
  if (apiKey) 头.authorization = 'Bearer ' + apiKey
  const 体 = { model, voice: spk, input: 朗读文本, response_format: 'mp3', speed }
  if (provider === 'openai_compat' && !是硅基 && /gpt-4o-mini-tts/i.test(model)) 体.instructions = 完整指令

  const r = await fetch(url, { method: 'POST', headers: 头, body: JSON.stringify(体), signal: 组合信号(运行信号, 45000) })
  if (!r.ok) throw new Error(`语音接口返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 180)}`)
  return {
    audio: Buffer.from(await r.arrayBuffer()),
    mime: r.headers.get('content-type') || 'audio/mpeg',
    latencyMs: Date.now() - t0,
    spokenLang: 最终语,
  }
}

/* 多句并行批预合成代理（本机 Qwen3-TTS 走 GPU Tensor Batch /v1/audio/speech_batch，旧版或云端自动回退并发单句） */
export async function 批量合成角色语音(请求 = {}, HERE = '', 选项 = {}) {
  const t0 = Date.now()
  const provider = String(请求.provider || 'qwen_local').trim()
  const 平台项 = TTS_PROVIDERS.find((x) => x.id === provider) || TTS_PROVIDERS[0]
  const baseUrl = String(请求.baseUrl || 平台项.defaultUrl || '').trim().replace(/\/+$/, '')
  const apiKey = String(请求.apiKey || '').trim()
  const targetLang = String(请求.lang || 'auto').trim().toLowerCase()
  const 原始列表 = Array.isArray(请求.items) ? 请求.items.slice(0, 6) : []
  const 外部信号 = 选项.signal || null
  if (外部信号?.aborted) throw 造中止错()
  if (!原始列表.length) return { ok: true, latencyMs: 0, items: [] }

  /* PC 本机 Qwen3-TTS 优先走原生多说话人 GPU Batch 接口 */
  if (provider === 'qwen_local') {
    const 队列键 = baseUrl || provider
    const 前序 = _本地预取队列.get(队列键) || Promise.resolve()
    let 释放
    const 当前锁 = new Promise((r) => { 释放 = r })
    _本地预取队列.set(队列键, 前序.catch(() => {}).then(() => 当前锁))
    let 回退单句 = false
    try {
      await 前序.catch(() => {})
      if (外部信号?.aborted) throw 造中止错('过期批量语音预取已在排队期跳过')
      const 预取AC = new AbortController()
      const 联动 = () => { try { 预取AC.abort() } catch {} }
      if (外部信号) 外部信号.addEventListener('abort', 联动, { once: true })
      _在途本地预取控制器.set(队列键, 预取AC)
      try {
        const 包 = 读内置语音包(HERE)
        const 有效项 = []
        const 索引映射 = []
        for (let i = 0; i < 原始列表.length; i++) {
          const it = 原始列表[i] || {}
          const 净 = 清洗朗读台词(it.text || '')
          if (!净) continue
          const 源语 = 识别台词语种(净)
          const 终语 = (targetLang === 'ja' || targetLang === 'en' || targetLang === 'zh') ? targetLang : 源语
          const 朗读文 = await 按需转译配音台词(净, 源语, 终语, String(it.who || ''), 选项.轻译回调)
          if (预取AC.signal.aborted) throw 造中止错()
          if (朗读文 === null) continue
          const gender = String(it.gender || '女').trim()
          const voiceId = String(it.voiceId || (gender === '男' ? 'M01_dry_cynical_boy' : 'F02_natural_warm_girl')).trim()
          const mood = String(it.mood || '平静').trim()
          const 种子 = 包.voices.find((v) => v.id === voiceId) || null
          if (种子 && !_qwen已注册.has(baseUrl + '|' + 种子.id)) {
            try {
              const vr = await fetch(baseUrl + '/v1/voices', { signal: 组合信号(预取AC.signal, 1500) })
              if (vr.ok) {
                const vj = await vr.json()
                if (Array.isArray(vj.registered_clones) && vj.registered_clones.includes(种子.id)) {
                  _qwen已注册.add(baseUrl + '|' + 种子.id)
                } else if (种子.seedFile) {
                  const reg = await fetch(baseUrl + '/v1/tts/clone/register', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                      voice_id: 种子.id,
                      ref_text: 种子.ref_text,
                      audio_base64: readFileSync(种子.seedFile).toString('base64'),
                      audio_ext: 'mp3',
                    }),
                    signal: 组合信号(预取AC.signal, 20000),
                  })
                  if (reg.ok) _qwen已注册.add(baseUrl + '|' + 种子.id)
                }
              }
            } catch {}
          }
          const 语言名 = 终语 === 'ja' ? 'Japanese' : (终语 === 'en' ? 'English' : 'Chinese')
          有效项.push({
            voice: 种子 ? 种子.id : 解析预设映射音色('qwen_custom', voiceId, gender),
            input: 朗读文,
            language: 语言名,
            mood,
            instruct: MOOD_INSTRUCT_ZH[mood] || MOOD_INSTRUCT_ZH.平静,
          })
          索引映射.push(i)
        }
        if (!有效项.length) return { ok: true, latencyMs: 0, items: [] }
        const r = await fetch(baseUrl + '/v1/audio/speech_batch', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-tts-priority': 'prefetch' },
          body: JSON.stringify({ model: 'qwen3-tts-1.7b-base', items: 有效项 }),
          signal: 组合信号(预取AC.signal, 75000),
        })
        if (r.status === 404 || r.status === 405) {
          回退单句 = true
        } else if (r.status === 499) {
          throw 造中止错('批量预取已被实时播放抢占')
        } else if (!r.ok) {
          throw new Error(`本机 Qwen3-TTS 批量接口返回 HTTP ${r.status}`)
        } else {
          const j = await r.json()
          const 返回项 = (Array.isArray(j?.items) ? j.items : []).map((row, idx) => {
            const subIdx = Number.isInteger(row?.index) ? row.index : idx
            return {
              index: 索引映射[subIdx] ?? subIdx,
              mime: row.mime || 'audio/wav',
              audio_b64: row.audio_b64 || '',
              duration_sec: row.duration_sec || 0,
            }
          }).filter((x) => x.audio_b64)
          return { ok: true, latencyMs: Date.now() - t0, batchMode: 'gpu_batch', items: 返回项 }
        }
      } finally {
        if (外部信号) 外部信号.removeEventListener('abort', 联动)
        if (_在途本地预取控制器.get(队列键) === 预取AC) _在途本地预取控制器.delete(队列键)
      }
    } finally {
      释放()
    }
    if (!回退单句) return { ok: true, latencyMs: Date.now() - t0, items: [] }
  }

  /* 云端平台或不支持 /speech_batch 的本地引擎：云端按各平台安全并发上限池化并发，本地严格串行回退单句合成 */
  const 策略 = 取平台并行策略(provider, baseUrl)
  const 本地 = 策略.mode === 'local_serial' || 是本地单卡引擎(provider, baseUrl)
  const 出 = []
  if (本地) {
    for (let i = 0; i < 原始列表.length; i++) {
      if (外部信号?.aborted) throw 造中止错()
      const it = 原始列表[i] || {}
      if (!清洗朗读台词(it.text || '')) continue
      try {
        const 单 = await 合成角色语音({ ...it, provider, baseUrl, apiKey, lang: targetLang }, HERE, { ...选项, priority: 'prefetch' })
        出.push({ index: i, mime: 单.mime || 'audio/mpeg', audio_b64: 单.audio.toString('base64') })
      } catch (err) {
        if (err?.code !== 'TTS_TRANSLATION_FAILED') throw err
      }
    }
  } else {
    const 槽结果 = new Array(原始列表.length).fill(null)
    let 游标 = 0
    const 并发上限 = Math.max(1, Math.min(原始列表.length, Number(请求.maxConcurrency) || 策略.maxParallel || 3))
    const 工们 = []
    for (let w = 0; w < 并发上限; w++) {
      工们.push((async () => {
        while (游标 < 原始列表.length) {
          if (外部信号?.aborted) throw 造中止错()
          const i = 游标++
          const it = 原始列表[i]
          if (!it || !清洗朗读台词(it.text || '')) continue
          try {
            const 单 = await 合成角色语音({ ...it, provider, baseUrl, apiKey, lang: targetLang }, HERE, { ...选项, priority: 'prefetch' })
            槽结果[i] = { index: i, mime: 单.mime || 'audio/mpeg', audio_b64: 单.audio.toString('base64') }
          } catch (err) {
            if (err?.name === 'AbortError' || 外部信号?.aborted) throw err
          }
        }
      })())
    }
    await Promise.all(工们)
    for (const x of 槽结果) if (x) 出.push(x)
  }
  return { ok: true, latencyMs: Date.now() - t0, batchMode: 本地 ? 'serial_fallback' : 'cloud_parallel', effectiveConcurrency: 本地 ? 1 : 策略.maxParallel, items: 出 }
}

/* 查找本机可用 ffmpeg（兼顾系统 PATH 与常见 Python imageio_ffmpeg 二进制） */
export function 找本机FFmpeg() {
  const 候选 = ['ffmpeg']
  const home = process.env.USERPROFILE || process.env.HOME || ''
  if (home) {
    for (const pyDir of ['miniconda3', 'anaconda3', 'AppData\\Local\\Programs\\Python\\Python311', 'AppData\\Local\\Programs\\Python\\Python312']) {
      const binDir = join(home, pyDir, 'Lib', 'site-packages', 'imageio_ffmpeg', 'binaries')
      try {
        if (existsSync(binDir)) {
          for (const f of readdirSync(binDir)) {
            if (/^ffmpeg.*\.(?:exe)$/i.test(f) || f === 'ffmpeg') 候选.push(join(binDir, f))
          }
        }
      } catch {}
    }
  }
  for (const exe of 候选) {
    try {
      execFileSync(exe, ['-version'], { stdio: 'ignore', timeout: 3000, windowsHide: true })
      return exe
    } catch {}
  }
  return ''
}

/* 作者工作台：将工程 media/ 下的大体积 WAV 一键转码为 128kbps MP3，并无损同步更新媒体清单（保持 #M/#A 代号不变） */
export function 压缩工程WAV素材(媒体目录, 指定文件名 = '', 选项 = {}) {
  const ffmpeg = 找本机FFmpeg()
  if (!ffmpeg) return { ok: false, error: '本机未检测到 ffmpeg，无法自动转码 WAV' }
  if (!existsSync(媒体目录)) return { ok: true, converted: [], savedBytes: 0, manifestUpdated: 0 }
  const { 清单路 = '', 媒体API = null, 删原WAV = false, 旧副本目录 = '' } = 选项 || {}
  let 清单 = null
  if (清单路 && existsSync(清单路)) {
    try {
      const raw = JSON.parse(readFileSync(清单路, 'utf8'))
      清单 = 媒体API?.规范清单 ? 媒体API.规范清单(raw) : raw
    } catch {}
  }
  const 目标们 = readdirSync(媒体目录).filter((f) => {
    if (extname(f).toLowerCase() !== '.wav') return false
    if (指定文件名 && f !== basename(指定文件名)) return false
    return true
  })
  const converted = []
  let savedBytes = 0
  let manifestUpdated = 0
  for (const wavName of 目标们) {
    const wavPath = join(媒体目录, wavName)
    const tmpMp3Name = wavName.replace(/\.wav$/i, '.mp3')
    const tmpMp3Path = join(媒体目录, tmpMp3Name)
    const before = statSync(wavPath).size
    execFileSync(ffmpeg, ['-y', '-i', wavPath, '-codec:a', 'libmp3lame', '-b:a', '128k', '-ac', '2', tmpMp3Path], {
      stdio: 'ignore',
      timeout: 60000,
      windowsHide: true,
    })
    if (!existsSync(tmpMp3Path)) continue
    const mp3Buf = readFileSync(tmpMp3Path)
    const mp3Sha = createHash('sha256').update(mp3Buf).digest('hex')
    let finalMp3Name = tmpMp3Name
    let finalMp3Path = tmpMp3Path
    if (/^author-[0-9a-f]{64}\.wav$/i.test(wavName)) {
      finalMp3Name = `author-${mp3Sha}.mp3`
      finalMp3Path = join(媒体目录, finalMp3Name)
      if (finalMp3Path !== tmpMp3Path) {
        writeFileSync(finalMp3Path, mp3Buf)
        try { unlinkSync(tmpMp3Path) } catch {}
      }
    }
    if (清单 && Array.isArray(清单.条目)) {
      for (const 条 of 清单.条目) {
        if (条 && (条.文件 === 'media/' + wavName || basename(String(条.文件 || '')) === wavName)) {
          条.文件 = 'media/' + finalMp3Name
          条.体积 = mp3Buf.length
          条.扩展 = 'mp3'
          条.哈希 = mp3Sha
          manifestUpdated++
        }
      }
    }
    if (删原WAV && finalMp3Path !== wavPath) {
      try { unlinkSync(wavPath) } catch {}
      if (旧副本目录 && existsSync(join(旧副本目录, wavName))) {
        try { unlinkSync(join(旧副本目录, wavName)) } catch {}
      }
    }
    const after = mp3Buf.length
    const diff = Math.max(0, before - after)
    savedBytes += diff
    converted.push({ from: wavName, to: finalMp3Name, beforeBytes: before, afterBytes: after, savedBytes: diff, sha256: mp3Sha })
  }
  if (清单 && manifestUpdated > 0 && 清单路) {
    const outObj = 媒体API?.规范Manifest ? 媒体API.规范Manifest(清单) : 清单
    writeFileSync(清单路, JSON.stringify(outObj, null, 2) + '\n', 'utf8')
  }
  return { ok: true, converted, savedBytes, manifestUpdated }
}
