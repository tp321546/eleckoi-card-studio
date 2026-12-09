# -*- coding: utf-8 -*-
"""Local OpenAI-compatible + Galgame-ready Qwen3-TTS 1.7B API Server (RTX 4070S CUDA, v1.4.0).

Key features:
  - GET  /health                -> status, version, loaded model, GPU VRAM, active job stats
  - GET  /v1/models             -> OpenAI-compatible model list
  - GET  /v1/voices             -> 14 universal anime seed voices (F01..M06) + 9 CustomVoice presets
  - POST /v1/audio/speech       -> OpenAI-compatible TTS endpoint with:
                                   * 50ms GPU preemption via talker forward_pre_hook (X-TTS-Priority: live|prefetch)
                                   * Zero zombie queue backlog (supersedes older requests in 0ms without relying on Windows is_disconnected)
                                   * EOS-loop guard (ellipsis normalization + dynamic max_new_tokens + non_streaming_mode + TF32)
  - POST /v1/tts/clone/register -> register a fixed character reference clip (base64 WAV/MP3 or local path)
"""
import asyncio
import base64
import io
import json
import os
import pathlib
import re
import subprocess
import tempfile
import threading
import time
import types
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

os.environ.setdefault("MODELSCOPE_CACHE", r"G:\Qwen3-TTS\cache\modelscope")
os.environ.setdefault("HF_HOME", r"G:\Qwen3-TTS\cache\hf")

import soundfile as sf
import torch
import uvicorn
try:
    import httpx
except Exception:
    httpx = None
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
from qwen_tts import Qwen3TTSModel
from qwen_tts.core.models.modeling_qwen3_tts import Qwen3TTSTalkerOutputWithPast

if torch.cuda.is_available():
    try:
        torch.backends.cuda.matmul.allow_tf32 = True
        torch.backends.cudnn.allow_tf32 = True
    except Exception:
        pass

_BUILTIN_PACK = pathlib.Path(__file__).resolve().parent.parent
_DEFAULT_ROOT = pathlib.Path(os.environ.get("QWEN_TTS_ROOT", "").strip() or r"G:\Qwen3-TTS")
def _resolve_models_dir() -> pathlib.Path:
    env_m = os.environ.get("QWEN_TTS_MODELS", "").strip()
    if env_m:
        return pathlib.Path(env_m)
    for cand in (
        _BUILTIN_PACK / "models",
        _BUILTIN_PACK.parent / "models",
        pathlib.Path(__file__).resolve().parent / "models",
        _DEFAULT_ROOT / "models",
    ):
        if cand.exists():
            return cand
    return _DEFAULT_ROOT / "models"

ROOT = _DEFAULT_ROOT
MODELS = _resolve_models_dir()
SEED_PACK_DIR = (ROOT / "plugin-voice-pack-v1") if (ROOT / "plugin-voice-pack-v1" / "voice_pack.json").exists() else _BUILTIN_PACK
JA_SEED_PACK_DIR = (ROOT / "ja-free-voice-pack") if (ROOT / "ja-free-voice-pack" / "voice_pack_ja.json").exists() else (_BUILTIN_PACK / "ja")
DEFAULT_MODE = os.environ.get("QWEN_TTS_MODE", "base").strip().lower()
PORT = int(os.environ.get("QWEN_TTS_PORT", "8088"))

PRESET_VOICES = [
    {"id": "Vivian",   "name": "Vivian（清亮略冷少女·女）",       "gender": "女", "lang": "zh", "native": "Chinese",  "tags": ["高冷", "清亮", "略带锋芒"]},
    {"id": "Serena",   "name": "Serena（温柔偏暖少女·女）",       "gender": "女", "lang": "zh", "native": "Chinese",  "tags": ["温柔", "元气", "亲切"]},
    {"id": "Ono_Anna", "name": "Ono_Anna（轻快俏皮日系少女·女）", "gender": "女", "lang": "ja", "native": "Japanese", "tags": ["俏皮", "日系", "轻灵"]},
    {"id": "Sohee",    "name": "Sohee（温暖细腻女声·女）",        "gender": "女", "lang": "ko", "native": "Korean",   "tags": ["温暖", "情绪细腻"]},
    {"id": "Dylan",    "name": "Dylan（清朗少年·男）",            "gender": "男", "lang": "zh", "native": "Chinese",  "tags": ["年轻", "清朗", "自然"]},
    {"id": "Eric",     "name": "Eric（活泼略沙哑少年·男）",       "gender": "男", "lang": "zh", "native": "Chinese",  "tags": ["活泼", "略带懒散"]},
    {"id": "Uncle_Fu", "name": "Uncle_Fu（低沉醇厚成熟·男）",     "gender": "男", "lang": "zh", "native": "Chinese",  "tags": ["低沉", "沉稳", "成熟"]},
    {"id": "Ryan",     "name": "Ryan（节奏感强英文·男）",         "gender": "男", "lang": "en", "native": "English",  "tags": ["利落", "英文", "有张力"]},
    {"id": "Aiden",    "name": "Aiden（阳光美式青年·男）",        "gender": "男", "lang": "en", "native": "English",  "tags": ["阳光", "英文", "温和"]},
]
PRESET_IDS = {v["id"] for v in PRESET_VOICES}

LANG_MAP = {
    "auto": "Auto", "": "Auto",
    "zh": "Chinese", "zh-cn": "Chinese", "chinese": "Chinese", "中文": "Chinese",
    "ja": "Japanese", "jp": "Japanese", "japanese": "Japanese", "日语": "Japanese",
    "en": "English", "en-us": "English", "english": "English", "英语": "English",
}


def _load_one_pack(pack_dir: pathlib.Path, manifest_name: str, pack_tag: str, default_lang: str) -> dict:
    manifest = pack_dir / manifest_name
    if not manifest.exists():
        return {}
    try:
        data = json.loads(manifest.read_text(encoding="utf-8"))
        out = {}
        for v in data.get("voices", []):
            vid = v.get("id")
            wav_rel = v.get("wav") or f"wav/{vid}.wav"
            mp3_rel = v.get("mp3") or f"mp3/{vid}.mp3"
            wav_abs = pack_dir / wav_rel
            mp3_abs = pack_dir / mp3_rel
            audio_path = wav_abs if wav_abs.exists() else (mp3_abs if mp3_abs.exists() else None)
            if vid and audio_path:
                v_lang = LANG_MAP.get(str(v.get("language") or default_lang).strip().lower(), default_lang)
                entry = {**v, "audio_path": str(audio_path), "pack": pack_tag, "language": v_lang}
                wav_ja_rel = v.get("wav_ja")
                mp3_ja_rel = v.get("mp3_ja")
                ja_path = (pack_dir / wav_ja_rel) if (wav_ja_rel and (pack_dir / wav_ja_rel).exists()) else ((pack_dir / mp3_ja_rel) if (mp3_ja_rel and (pack_dir / mp3_ja_rel).exists()) else None)
                if ja_path is not None:
                    entry["audio_path_ja"] = str(ja_path)
                    entry["wav_ja_lang"] = LANG_MAP.get(str(v.get("wav_ja_lang") or "Japanese").strip().lower(), "Japanese")
                out[vid] = entry
        return out
    except Exception as exc:
        print(f"[Qwen3-TTS] Warning: failed to read seed pack {manifest}: {exc}", flush=True)
        return {}


def _load_seed_pack():
    out = {}
    out.update(_load_one_pack(SEED_PACK_DIR, "voice_pack.json", "universal-zh", "Chinese"))
    out.update(_load_one_pack(JA_SEED_PACK_DIR, "voice_pack_ja.json", "ja-free", "Japanese"))
    return out


def _should_use_xvec(voice_id: str, target_lang: str) -> bool:
    """Use full ICL (x_vector_only=False) when reference voice and target language match
    (e.g., ZH->ZH or JA studio ref->JA) to preserve authentic voice-actor prosody and timbre;
    use x_vector_only=True only for cross-lingual synthesis to avoid accent bleed."""
    if target_lang == "Auto":
        return False
    meta = SEED_VOICES.get(voice_id) or {}
    if target_lang == "Japanese" and meta.get("audio_path_ja"):
        ref_lang = LANG_MAP.get(str(meta.get("wav_ja_lang") or "Japanese").strip().lower(), "Japanese")
    else:
        ref_lang = LANG_MAP.get(str(meta.get("language") or "Chinese").strip().lower(), "Chinese")
    if ref_lang == target_lang:
        return False
    return True


SEED_VOICES = _load_seed_pack()

MOOD_INSTRUCT = {
    "平静": "用平稳自然、不急不缓的语气说",
    "思考": "略带思索和轻停顿，声音微沉地说",
    "坚定": "吐字笃定有力、干脆利落地说",
    "微笑": "带着轻微笑意，语气温和放松地说",
    "幸福": "用轻柔温暖、满含笑意的语气说",
    "干劲": "用明亮有精神、充满干劲的语气说",
    "生气": "带着明显怒意和压迫感、重音分明地说",
    "惊讶": "带着意外和惊讶，语调微微上扬地说",
    "难过": "放轻放慢声音，带着低落难过的语气说",
    "哭泣": "声音微微发颤哽咽、语速放慢地说",
    "担忧": "用温柔关切、略带紧张担忧的语气说",
    "害羞": "声音放轻，带着不好意思和轻微停顿地说",
}

app = FastAPI(title="Qwen3-TTS Local Galgame API", version="1.8.3")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


@app.middleware("http")
async def _pna_cors_middleware(request: Request, call_next):
    if request.method == "OPTIONS":
        return Response(
            status_code=204,
            headers={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Expose-Headers": "*",
                "Access-Control-Allow-Private-Network": "true",
            },
        )
    resp = await call_next(request)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Expose-Headers"] = "*"
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    return resp


class _TTSPreempted(Exception):
    """Raised inside talker forward_pre_hook when a newer request supersedes the active GPU job."""


_lock = threading.RLock()
_sched_lock = threading.Lock()
_async_gpu_sem: Optional[asyncio.Semaphore] = None
_model: Optional[Qwen3TTSModel] = None
_loaded_mode: str = ""
_talker_hook_handle = None
_talker_post_hook_handle = None
_clone_prompts = {}
_custom_clone_meta = {}
_trans_cache: dict[tuple[str, str], str] = {}
_trans_lock = threading.Lock()
_trans_pool = ThreadPoolExecutor(max_workers=6)
_http_client_lock = threading.Lock()
_http_client = None

_ZH_ONLY_RE = re.compile(r"[的了吗呢吧啊嘛这那们没别给还把被着过呀啦哦哇嗯呃啥咋哪谁怎让从跟往对为您请谢]")
_PURE_KANJI_JA_KANA = {
    "了解": "りょうかい",
    "大丈夫": "だいじょうぶ",
    "無理": "むり",
    "本当": "ほんとう",
    "当然": "とうぜん",
    "問題": "もんだい",
    "残念": "ざんねん",
    "最高": "さいこう",
    "素敵": "すてき",
    "馬鹿": "ばか",
    "絶対": "ぜったい",
    "承知": "しょうち",
    "結構": "けっこう",
    "秘密": "ひみつ",
    "約束": "やくそく",
    "危険": "きけん",
    "安心": "あんしん",
    "感謝": "かんしゃ",
    "覚悟": "かくご",
    "邪魔": "じゃま",
    "失敗": "しっぱい",
    "成功": "せいこう",
    "準備": "じゅんび",
    "確認": "かくにん",
    "連絡": "れんらく",
}


def _get_http_client():
    global _http_client
    if httpx is None:
        return None
    if _http_client is None:
        with _http_client_lock:
            if _http_client is None:
                _http_client = httpx.Client(
                    http2=False,
                    trust_env=True,
                    timeout=httpx.Timeout(4.5, connect=3.5),
                    limits=httpx.Limits(max_connections=16, max_keepalive_connections=8),
                    headers={"User-Agent": "Mozilla/5.0"},
                )
    return _http_client


def _http_get_json(url: str, timeout_s: float = 4.5):
    cl = _get_http_client()
    if cl is not None:
        r = cl.get(url, timeout=timeout_s)
        r.raise_for_status()
        return r.json()
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _needs_auto_translate(text: str, lang: str) -> Optional[str]:
    if not text:
        return None
    hanzi = re.findall(r"[\u4e00-\u9fff]", text)
    kana = re.findall(r"[\u3040-\u30ff]", text)
    if lang == "Japanese" and hanzi:
        if (not kana) or _ZH_ONLY_RE.search(text) or (len(kana) < 2 and len(hanzi) >= 2):
            return "ja"
    if lang == "English" and hanzi:
        return "en"
    return None


def _is_valid_translation(src: str, out: str, tl: str) -> bool:
    clean_out = (out or "").strip()
    if not clean_out:
        return False
    if tl == "ja":
        if _ZH_ONLY_RE.search(clean_out):
            return False
        has_kana = bool(re.search(r"[\u3040-\u30ff]", clean_out))
        if clean_out == src.strip() and not has_kana:
            return False
        if not has_kana and bool(re.search(r"[\u4e00-\u9fff]", clean_out)):
            return False
    elif tl == "en":
        if bool(re.search(r"[\u4e00-\u9fff]", clean_out)):
            return False
    return True


def _postprocess_translated(translated: str, tl: str) -> str:
    if tl == "ja":
        translated = re.sub(r"(?<=[\u3040-\u30ff\u4e00-\u9fff])\s+(?=[\u3040-\u30ff\u4e00-\u9fff])", "", translated)
        translated = translated.replace("...", "、").replace("……", "、").replace("，", "、").replace(",", "、")
        stripped = re.sub(r"[。！？!?、\s]+$", "", translated)
        if stripped in _PURE_KANJI_JA_KANA:
            suffix = translated[len(stripped):] or "。"
            translated = _PURE_KANJI_JA_KANA[stripped] + suffix
    return _sanitize_tts_text(translated, "Japanese" if tl == "ja" else "English") or translated


def _translate_raw_text(text: str, tl: str) -> tuple[str, bool]:
    """Call resilient HTTP Keep-Alive 3-tier translation endpoints."""
    q = urllib.parse.quote(text)
    urls = [
        ("google", f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl={tl}&dt=t&q={q}", 4.0),
        ("google", f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl={tl}&dt=t&q={q}", 4.5),
        ("google", f"https://translate.google.com/translate_a/single?client=dict-chrome-ex&sl=zh-CN&tl={tl}&dt=t&q={q}", 4.5),
        ("mymemory", f"https://api.mymemory.translated.net/get?q={q}&langpair=zh-CN|{tl}", 4.8),
    ]
    for kind, u, tout in urls:
        try:
            data = _http_get_json(u, timeout_s=tout)
            cand = ""
            if kind == "google":
                if isinstance(data, list) and data and isinstance(data[0], list):
                    cand = "".join(seg[0] for seg in data[0] if isinstance(seg, list) and seg and seg[0]).strip()
            else:
                raw_c = (data.get("responseData") or {}).get("translatedText") or ""
                if raw_c and "MYMEMORY WARNING" not in raw_c.upper():
                    cand = raw_c.strip()
            if cand:
                return cand, True
        except Exception:
            continue
    return "", False


def _auto_translate_with_status(text: str, lang: str) -> tuple[str, bool]:
    """Fast cached zh->ja / zh->en translator returning (text, ok) without caching untranslated Chinese failures."""
    tl = _needs_auto_translate(text, lang)
    if not tl:
        return _sanitize_tts_text(text, lang) or text, True
    key = (tl, text)
    with _trans_lock:
        hit = _trans_cache.get(key)
    if hit:
        return hit, True

    raw_cand, fetched = _translate_raw_text(text, tl)
    if fetched and _is_valid_translation(text, raw_cand, tl):
        out = _postprocess_translated(raw_cand, tl)
        with _trans_lock:
            if len(_trans_cache) > 4096:
                _trans_cache.clear()
            _trans_cache[key] = out
        print(f"[TTS] AutoTranslate({tl}): {text[:24]} -> {out[:36]}", flush=True)
        return out, True

    # Also salvage pure-kanji dictionary words even if translation timed out
    if tl == "ja":
        stripped = re.sub(r"[。！？!?、，,\s]+$", "", text.strip())
        if stripped in _PURE_KANJI_JA_KANA:
            suffix = text.strip()[len(stripped):] or "。"
            out = _PURE_KANJI_JA_KANA[stripped] + suffix
            out = _sanitize_tts_text(out, "Japanese") or out
            with _trans_lock:
                _trans_cache[key] = out
            return out, True

    return text, False


def _auto_translate_for_tts(text: str, lang: str) -> str:
    out, _ = _auto_translate_with_status(text, lang)
    return out


def _translate_specs_parallel(specs: list[dict]) -> None:
    """Batch uncached same-language lines into 1 HTTP request when possible, falling back per-line and finally switching failed JA lines to Chinese to prevent dialect bleed."""
    tasks_by_tl: dict[str, list[tuple[int, str, str]]] = {}
    for i, s in enumerate(specs):
        tl = _needs_auto_translate(s["text"], s["lang"])
        if not tl:
            continue
        key = (tl, s["text"])
        with _trans_lock:
            hit = _trans_cache.get(key)
        if hit:
            s["text"] = hit
            s["translated_ok"] = True
            continue
        tasks_by_tl.setdefault(tl, []).append((i, s["text"], s["lang"]))

    # 1) Try 1-shot batch translation per target language on persistent Keep-Alive connection
    remaining: list[tuple[int, str, str]] = []
    sep = "\n###SEG###\n"
    for tl, items in tasks_by_tl.items():
        if len(items) >= 2:
            joined = sep.join(txt for _, txt, _ in items)
            raw_cand, fetched = _translate_raw_text(joined, tl)
            if fetched and raw_cand:
                parts = re.split(r"\s*###\s*SEG\s*###\s*", raw_cand.strip())
                if len(parts) == len(items):
                    all_ok = True
                    for (idx_s, orig_t, _), part in zip(items, parts):
                        p_clean = part.strip()
                        if _is_valid_translation(orig_t, p_clean, tl):
                            out = _postprocess_translated(p_clean, tl)
                            with _trans_lock:
                                if len(_trans_cache) > 4096:
                                    _trans_cache.clear()
                                _trans_cache[(tl, orig_t)] = out
                            specs[idx_s]["text"] = out
                            specs[idx_s]["translated_ok"] = True
                        else:
                            all_ok = False
                            remaining.append((idx_s, orig_t, specs[idx_s]["lang"]))
                    if all_ok:
                        print(f"[TTS] BatchTranslate({tl}) x{len(items)} OK", flush=True)
                    continue
        remaining.extend(items)

    if remaining:
        futs = [(i, txt, lg, _trans_pool.submit(_auto_translate_with_status, txt, lg)) for i, txt, lg in remaining]
        for i, txt, lg, f in futs:
            try:
                out, ok = f.result(timeout=12.0)
                if ok:
                    specs[i]["text"] = out
                    specs[i]["translated_ok"] = True
                elif lg == "Japanese" and _needs_auto_translate(specs[i]["text"], "Japanese"):
                    specs[i]["lang"] = "Chinese"
                    specs[i]["translate_fallback"] = True
                    print(f"[TTS] AutoTranslate(ja) failed -> fallback lang=Chinese: {txt[:24]}", flush=True)
            except Exception:
                if lg == "Japanese" and _needs_auto_translate(specs[i]["text"], "Japanese"):
                    specs[i]["lang"] = "Chinese"
                    specs[i]["translate_fallback"] = True
                    print(f"[TTS] AutoTranslate(ja) timeout -> fallback lang=Chinese: {txt[:24]}", flush=True)

# Preemptive latest-wins scheduler state
_live_seq: int = 0
_prefetch_seq: int = 0
_active_job: Optional[dict] = None
_preempt_count: int = 0
_completed_count: int = 0


def _talker_preempt_hook(module, args, kwargs=None):
    job = _active_job
    if job is not None and job.get("cancelled"):
        raise _TTSPreempted("superseded by newer request")


def _talker_stream_post_hook(module, args, output):
    job = _active_job
    if job is None or job.get("cancelled"):
        return
    cb = job.get("stream_cb")
    if cb is None:
        return
    hs = getattr(output, "hidden_states", None)
    if not hs or not isinstance(hs, tuple) or len(hs) < 2 or hs[1] is None:
        return
    cb(hs[1])


def _sanitize_tts_text(raw: str, lang: str = "Auto") -> str:
    """Normalize punctuation that commonly triggers Qwen3-TTS 12Hz EOS misses/loops."""
    s = (raw or "").strip()
    is_ja = str(lang or "").strip().lower() in ("japanese", "ja", "jp")
    sep = "、" if is_ja else "，"
    s = re.sub(r"^[…\.—─\-~～、，,：:\s]+", "", s)
    s = re.sub(r"[…]{1,}|[.]{3,}|[—─]{2,}", sep, s)
    if is_ja:
        s = s.replace("，", "、")
        s = re.sub(r"[、,]{2,}", "、", s)
        s = re.sub(r"([。！？!?])[、，,]+", r"\1", s)
    else:
        s = re.sub(r"[，,]{2,}", "，", s)
        s = re.sub(r"([。！？!?])[，,]+", r"\1", s)
    s = re.sub(r"\s+", " ", s).strip()
    if not re.search(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7afA-Za-z0-9]", s):
        return ""
    return s


def _estimate_max_new_tokens(text: str) -> int:
    """Cap Qwen3-TTS 12Hz speech tokens (12.5 tok/s) to prevent 2048-token (164s) EOS loops."""
    cjk = len(re.findall(r"[\u4e00-\u9fff\u3040-\u30ff]", text))
    other = max(0, len(text) - cjk)
    est = int(cjk * 4.8 + other * 1.8 + 42)
    return max(88, min(460, est))


def _decode_audio_bytes(raw_bytes: bytes, ext: str = "wav"):
    try:
        arr, sr = sf.read(io.BytesIO(raw_bytes), dtype="float32")
        if arr.ndim > 1:
            arr = arr.mean(axis=1)
        return arr, sr
    except Exception:
        pass
    ffmpeg_exe = None
    try:
        import imageio_ffmpeg
        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        ffmpeg_exe = "ffmpeg"
    with tempfile.TemporaryDirectory() as td:
        in_p = pathlib.Path(td) / f"in.{ext.lstrip('.') or 'mp3'}"
        out_p = pathlib.Path(td) / "out.wav"
        in_p.write_bytes(raw_bytes)
        subprocess.run([ffmpeg_exe, "-y", "-i", str(in_p), "-ar", "24000", "-ac", "1", str(out_p)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        arr, sr = sf.read(str(out_p), dtype="float32")
        return arr, sr


class _FastSeqResult:
    __slots__ = ("sequences",)
    def __init__(self, sequences: torch.Tensor):
        self.sequences = sequences


class _TinyStaticKVCache:
    """CUDA-Graph-safe fixed-shape KV cache matching Qwen3TTSAttention.forward."""
    def __init__(self, num_layers: int, bsz: int, num_kv_heads: int, max_len: int, head_dim: int, device, dtype):
        self.k = [torch.zeros((bsz, num_kv_heads, max_len, head_dim), device=device, dtype=dtype) for _ in range(num_layers)]
        self.v = [torch.zeros((bsz, num_kv_heads, max_len, head_dim), device=device, dtype=dtype) for _ in range(num_layers)]
        self.valid_len: Optional[int] = None

    def update(self, key_states: torch.Tensor, value_states: torch.Tensor, layer_idx: int, cache_kwargs=None):
        cpos = cache_kwargs["cache_position"]
        kb = self.k[layer_idx]
        vb = self.v[layer_idx]
        kb.index_copy_(2, cpos, key_states)
        vb.index_copy_(2, cpos, value_states)
        if self.valid_len is not None:
            return kb[:, :, :self.valid_len, :], vb[:, :, :self.valid_len, :]
        return kb, vb


class _CUDAGraphCodePredictorRunner:
    """Captures all 15 residual-codebook transformer steps into 1 native CUDAGraph with fresh external Gumbel draws."""
    def __init__(self, cp_mod, default_cfg: dict):
        self.cp = cp_mod
        self.defaults = default_cfg or {}
        self.graphs = {}

    def _sample_with_external_gumbel(self, logits_2d: torch.Tensor, gumbel_row: torch.Tensor, do_sample: bool, temperature: float, top_k: int) -> torch.Tensor:
        if not do_sample or temperature <= 0.0:
            return torch.argmax(logits_2d, dim=-1, keepdim=True)
        scaled = (logits_2d.float() / temperature) if temperature != 1.0 else logits_2d.float()
        if 0 < top_k < scaled.shape[-1]:
            topk_vals, topk_idx = torch.topk(scaled, top_k, dim=-1)
            perturbed = topk_vals + gumbel_row[:, :top_k]
            choice = torch.argmax(perturbed, dim=-1, keepdim=True)
            return topk_idx.gather(-1, choice)
        perturbed = scaled + gumbel_row[:, :scaled.shape[-1]]
        return torch.argmax(perturbed, dim=-1, keepdim=True)

    def _run_15_steps(self, static_in, static_gumbel, kv_cache, prefill_cpos, prefill_pids, prefill_mask, step_cpos, step_pids, do_sample, temperature, top_k):
        cp_mod = self.cp
        m_inner = cp_mod.model
        layers = m_inner.layers[: m_inner.config.num_hidden_layers]
        rotary = m_inner.rotary_emb
        norm = m_inner.norm
        embeds_list = m_inner.get_input_embeddings()
        heads = cp_mod.lm_head
        n_steps = cp_mod.config.num_code_groups - 1

        hs = cp_mod.small_to_mtp_projection(static_in)
        pos_emb = rotary(hs, prefill_pids)
        kv_cache.valid_len = 2
        for layer in layers:
            hs = layer(
                hs,
                attention_mask=prefill_mask,
                position_ids=prefill_pids,
                past_key_values=kv_cache,
                use_cache=True,
                cache_position=prefill_cpos,
                position_embeddings=pos_emb,
            )[0]
        logits = heads[0](norm(hs)[:, -1, :])
        tok = self._sample_with_external_gumbel(logits, static_gumbel[:, 0, :], do_sample, temperature, top_k)
        seqs = [tok]

        for s in range(1, n_steps):
            inp = cp_mod.small_to_mtp_projection(embeds_list[s - 1](tok))
            cpos = step_cpos[s - 1]
            pids = step_pids[s - 1]
            pos_emb = rotary(inp, pids)
            hs = inp
            kv_cache.valid_len = s + 2
            for layer in layers:
                hs = layer(
                    hs,
                    attention_mask=None,
                    position_ids=pids,
                    past_key_values=kv_cache,
                    use_cache=True,
                    cache_position=cpos,
                    position_embeddings=pos_emb,
                )[0]
            logits = heads[s](norm(hs)[:, 0, :])
            tok = self._sample_with_external_gumbel(logits, static_gumbel[:, s, :], do_sample, temperature, top_k)
            seqs.append(tok)
        kv_cache.valid_len = None
        return torch.cat(seqs, dim=-1)

    def _build_graph(self, bsz, device, dtype, do_sample, temperature, top_k):
        cfg = self.cp.config
        max_len = cfg.num_code_groups + 2
        n_steps = cfg.num_code_groups - 1
        head_dim = getattr(cfg, "head_dim", cfg.hidden_size // cfg.num_attention_heads)
        kv_cache = _TinyStaticKVCache(cfg.num_hidden_layers, bsz, cfg.num_key_value_heads, max_len, head_dim, device, dtype)
        in_dim = self.cp.small_to_mtp_projection.in_features if hasattr(self.cp.small_to_mtp_projection, "in_features") else cfg.hidden_size
        static_in = torch.zeros((bsz, 2, in_dim), device=device, dtype=dtype)
        gumbel_width = top_k if (0 < top_k < cfg.vocab_size) else cfg.vocab_size
        static_gumbel = torch.zeros((bsz, n_steps, gumbel_width), device=device, dtype=torch.float32)

        prefill_cpos = torch.arange(0, 2, device=device, dtype=torch.long)
        prefill_pids = prefill_cpos.unsqueeze(0).expand(bsz, -1)
        min_val = torch.finfo(dtype).min
        prefill_mask = torch.full((bsz, 1, 2, 2), min_val, device=device, dtype=dtype)
        prefill_mask[:, :, 0, 0] = 0.0
        prefill_mask[:, :, 1, :2] = 0.0

        step_cpos, step_pids = [], []
        for s in range(1, n_steps):
            pos = s + 1
            cpos = torch.tensor([pos], device=device, dtype=torch.long)
            pids = cpos.unsqueeze(0).expand(bsz, -1)
            step_cpos.append(cpos)
            step_pids.append(pids)

        s_stream = torch.cuda.Stream(device=device)
        s_stream.wait_stream(torch.cuda.current_stream(device))
        with torch.cuda.stream(s_stream):
            for _ in range(3):
                _ = self._run_15_steps(
                    static_in, static_gumbel, kv_cache, prefill_cpos, prefill_pids, prefill_mask,
                    step_cpos, step_pids, do_sample, temperature, top_k
                )
        torch.cuda.current_stream(device).wait_stream(s_stream)

        g = torch.cuda.CUDAGraph()
        with torch.cuda.graph(g, stream=s_stream):
            static_out = self._run_15_steps(
                static_in, static_gumbel, kv_cache, prefill_cpos, prefill_pids, prefill_mask,
                step_cpos, step_pids, do_sample, temperature, top_k
            )
        torch.cuda.synchronize()
        keepalive = (kv_cache, prefill_cpos, prefill_pids, prefill_mask, step_cpos, step_pids)
        return (g, static_in, static_gumbel, static_out, keepalive)

    def __call__(self, inputs_embeds, do_sample=None, top_p=None, top_k=None, temperature=None, **kwargs):
        ds = self.defaults.get("subtalker_dosample", True) if do_sample is None else bool(do_sample)
        tk = int(self.defaults.get("subtalker_top_k", 50) if top_k is None else top_k)
        temp = float(self.defaults.get("subtalker_temperature", 0.9) if temperature is None else temperature)
        bsz = inputs_embeds.shape[0]
        key = (bsz, inputs_embeds.device, inputs_embeds.dtype, ds, round(temp, 4), tk)
        entry = self.graphs.get(key)
        if entry is None:
            entry = self._build_graph(bsz, inputs_embeds.device, inputs_embeds.dtype, ds, temp, tk)
            self.graphs[key] = entry
        g, static_in, static_gumbel, static_out, _ = entry
        static_in.copy_(inputs_embeds)
        if ds and temp > 0.0:
            static_gumbel.exponential_(1.0)
            torch.log_(static_gumbel)
            static_gumbel.neg_()
        g.replay()
        return _FastSeqResult(static_out.clone())


class _CUDAGraphTalkerStepRunner:
    """Captures the 28-layer talker.model single-token decode step into 1 native CUDAGraph per batch size."""
    def __init__(self, talker_for_cg, max_seq_len: int = 768):
        self.talker = talker_for_cg
        self.m = talker_for_cg.model
        self.max_seq_len = max_seq_len
        self.graphs = {}

    def _run_1_step(self, static_embeds, static_pids, static_cpos, static_mask, kv_cache):
        hs = static_embeds
        pos_emb = self.m.rotary_emb(hs, static_pids)
        for layer in self.m.layers[: self.m.config.num_hidden_layers]:
            hs = layer(
                hs,
                attention_mask=static_mask,
                position_ids=static_pids,
                past_key_values=kv_cache,
                use_cache=True,
                cache_position=static_cpos,
                position_embeddings=pos_emb,
            )[0]
        hs = self.m.norm(hs)
        logits = self.talker.codec_head(hs)
        return hs, logits

    def _build_graph(self, bsz, device, dtype):
        cfg = self.m.config
        head_dim = getattr(cfg, "head_dim", cfg.hidden_size // cfg.num_attention_heads)
        kv_cache = _TinyStaticKVCache(cfg.num_hidden_layers, bsz, cfg.num_key_value_heads, self.max_seq_len, head_dim, device, dtype)
        static_embeds = torch.zeros((bsz, 1, cfg.hidden_size), device=device, dtype=dtype)
        static_pids = torch.zeros((3, bsz, 1), device=device, dtype=torch.long)
        static_cpos = torch.zeros((1,), device=device, dtype=torch.long)
        min_val = torch.finfo(dtype).min
        static_mask = torch.full((bsz, 1, 1, self.max_seq_len), min_val, device=device, dtype=dtype)
        static_mask[:, :, 0, 0] = 0.0

        s_stream = torch.cuda.Stream(device=device)
        s_stream.wait_stream(torch.cuda.current_stream(device))
        with torch.cuda.stream(s_stream):
            for _ in range(3):
                _ = self._run_1_step(static_embeds, static_pids, static_cpos, static_mask, kv_cache)
        torch.cuda.current_stream(device).wait_stream(s_stream)

        g = torch.cuda.CUDAGraph()
        with torch.cuda.graph(g, stream=s_stream):
            out_hs, out_logits = self._run_1_step(static_embeds, static_pids, static_cpos, static_mask, kv_cache)
        torch.cuda.synchronize()
        return {
            "graph": g, "kv": kv_cache, "embeds": static_embeds, "pids": static_pids,
            "cpos": static_cpos, "mask": static_mask, "min_val": min_val,
            "out_hs": out_hs, "out_logits": out_logits,
        }

    def sync_from_prefill(self, bsz, device, dtype, dynamic_pkv, attention_mask_2d):
        if dynamic_pkv is None:
            return None
        prefill_len = dynamic_pkv.get_seq_length()
        if prefill_len + 472 >= self.max_seq_len:
            return None
        key = (bsz, device, dtype)
        if key not in self.graphs:
            self.graphs[key] = self._build_graph(bsz, device, dtype)
        entry = self.graphs[key]
        kv = entry["kv"]
        for idx in range(self.m.config.num_hidden_layers):
            k_src, v_src = (dynamic_pkv.layers[idx].keys, dynamic_pkv.layers[idx].values) if hasattr(dynamic_pkv, "layers") else dynamic_pkv[idx]
            kv.k[idx].zero_()
            kv.v[idx].zero_()
            kv.k[idx][:, :, :prefill_len, :].copy_(k_src)
            kv.v[idx][:, :, :prefill_len, :].copy_(v_src)
        smask = entry["mask"]
        smask.fill_(entry["min_val"])
        if attention_mask_2d is not None:
            valid = attention_mask_2d[:, :prefill_len].bool().unsqueeze(1).unsqueeze(2)
            smask[:, :, :, :prefill_len].masked_fill_(valid, 0.0)
        else:
            smask[:, :, :, :prefill_len] = 0.0
        return entry

    def step(self, entry, inputs_embeds, position_ids, pos_int: int):
        entry["embeds"].copy_(inputs_embeds)
        entry["pids"].copy_(position_ids)
        entry["cpos"].fill_(pos_int)
        entry["mask"][:, :, 0, pos_int] = 0.0
        entry["graph"].replay()
        return entry["out_hs"].clone(), entry["out_logits"].clone()


def _install_dual_cudagraph_accelerator(mdl: Qwen3TTSModel):
    if not torch.cuda.is_available():
        return
    talker = getattr(getattr(mdl, "model", None), "talker", None)
    cp = getattr(talker, "code_predictor", None)
    if talker is None or cp is None or getattr(talker, "_dual_cudagraph_installed", False):
        return
    cp_runner = _CUDAGraphCodePredictorRunner(cp, getattr(mdl, "generate_defaults", {}))
    cp.generate = lambda *args, **kwargs: cp_runner(kwargs["inputs_embeds"], **{k: v for k, v in kwargs.items() if k != "inputs_embeds"})
    talker_runner = _CUDAGraphTalkerStepRunner(talker, max_seq_len=768)
    orig_talker_fwd = talker.__class__.forward

    def _fast_talker_forward(
        self,
        input_ids=None,
        attention_mask=None,
        position_ids=None,
        past_key_values=None,
        inputs_embeds=None,
        labels=None,
        use_cache=None,
        output_attentions=None,
        output_hidden_states=None,
        cache_position=None,
        past_hidden=None,
        trailing_text_hidden=None,
        tts_pad_embed=None,
        generation_step=None,
        subtalker_dosample=None,
        subtalker_top_p=None,
        subtalker_top_k=None,
        subtalker_temperature=None,
        **kwargs,
    ):
        if inputs_embeds is not None and inputs_embeds.shape[1] > 1:
            out = orig_talker_fwd(
                self,
                input_ids=input_ids,
                attention_mask=attention_mask,
                position_ids=position_ids,
                past_key_values=past_key_values,
                inputs_embeds=inputs_embeds,
                labels=labels,
                use_cache=use_cache,
                output_attentions=output_attentions,
                output_hidden_states=output_hidden_states,
                cache_position=cache_position,
                past_hidden=past_hidden,
                trailing_text_hidden=trailing_text_hidden,
                tts_pad_embed=tts_pad_embed,
                generation_step=generation_step,
                subtalker_dosample=subtalker_dosample,
                subtalker_top_p=subtalker_top_p,
                subtalker_top_k=subtalker_top_k,
                subtalker_temperature=subtalker_temperature,
                **kwargs,
            )
            self._cg_entry = talker_runner.sync_from_prefill(
                inputs_embeds.shape[0], inputs_embeds.device, inputs_embeds.dtype, out.past_key_values, attention_mask
            )
            self._cg_next_pos = out.past_key_values.get_seq_length() if out.past_key_values is not None else inputs_embeds.shape[1]
            return out

        entry = getattr(self, "_cg_entry", None)
        cur_pos = getattr(self, "_cg_next_pos", 999999)
        if entry is None or cur_pos >= talker_runner.max_seq_len:
            self._cg_entry = None
            return orig_talker_fwd(
                self,
                input_ids=input_ids,
                attention_mask=attention_mask,
                position_ids=position_ids,
                past_key_values=past_key_values,
                inputs_embeds=inputs_embeds,
                labels=labels,
                use_cache=use_cache,
                output_attentions=output_attentions,
                output_hidden_states=output_hidden_states,
                cache_position=cache_position,
                past_hidden=past_hidden,
                trailing_text_hidden=trailing_text_hidden,
                tts_pad_embed=tts_pad_embed,
                generation_step=generation_step,
                subtalker_dosample=subtalker_dosample,
                subtalker_top_p=subtalker_top_p,
                subtalker_top_k=subtalker_top_k,
                subtalker_temperature=subtalker_temperature,
                **kwargs,
            )

        last_id_hidden = self.get_input_embeddings()(input_ids)
        predictor_result = self.code_predictor.generate(
            inputs_embeds=torch.cat((past_hidden, last_id_hidden), dim=1),
            max_new_tokens=self.config.num_code_groups - 1,
            do_sample=subtalker_dosample,
            top_p=subtalker_top_p,
            top_k=subtalker_top_k,
            temperature=subtalker_temperature,
        )
        codec_ids = torch.cat((input_ids, predictor_result.sequences), dim=-1)
        emb_list = self.code_predictor.get_input_embeddings()
        codec_hiddens = torch.cat(
            [last_id_hidden] + [emb_list[i](predictor_result.sequences[..., i : i + 1]) for i in range(self.config.num_code_groups - 1)],
            dim=1,
        )
        step_embeds = codec_hiddens.sum(1, keepdim=True)
        if generation_step < trailing_text_hidden.shape[1]:
            step_embeds = step_embeds + trailing_text_hidden[:, generation_step].unsqueeze(1)
        else:
            step_embeds = step_embeds + tts_pad_embed

        bsz, seq_length = input_ids.shape
        delta = cur_pos + self.rope_deltas
        pids = torch.arange(seq_length, device=input_ids.device).view(1, -1).expand(bsz, -1).add(delta).unsqueeze(0).expand(3, -1, -1)
        hs, logits = talker_runner.step(entry, step_embeds, pids, cur_pos)
        self._cg_next_pos = cur_pos + 1
        return Qwen3TTSTalkerOutputWithPast(
            loss=None,
            logits=logits,
            past_key_values=past_key_values,
            hidden_states=((hs,), codec_ids),
            attentions=None,
            past_hidden=hs[:, -1:, :],
            generation_step=generation_step + 1,
            trailing_text_hidden=trailing_text_hidden,
            tts_pad_embed=tts_pad_embed,
        )

    talker.forward = types.MethodType(_fast_talker_forward, talker)
    talker._dual_cudagraph_installed = True
    print("[Qwen3-TTS] Installed Dual Native CUDA Graph Accelerator (15-step CodePredictor + 28-layer Talker, 6~8x speedup)!", flush=True)


def get_model(mode: str = "base") -> Qwen3TTSModel:
    global _model, _loaded_mode, _talker_hook_handle, _talker_post_hook_handle
    mode = mode.lower()
    folder_map = {
        "custom": "Qwen3-TTS-12Hz-1.7B-CustomVoice",
        "design": "Qwen3-TTS-12Hz-1.7B-VoiceDesign",
        "base":   "Qwen3-TTS-12Hz-1.7B-Base",
    }
    if mode not in folder_map:
        raise HTTPException(400, f"Unknown mode: {mode}")
    with _lock:
        if _model is not None and _loaded_mode == mode:
            return _model
        if _talker_hook_handle is not None:
            try:
                _talker_hook_handle.remove()
            except Exception:
                pass
            _talker_hook_handle = None
        if _talker_post_hook_handle is not None:
            try:
                _talker_post_hook_handle.remove()
            except Exception:
                pass
            _talker_post_hook_handle = None
        if _model is not None:
            del _model
            _model = None
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        ckpt = MODELS / folder_map[mode]
        if not ckpt.exists():
            raise HTTPException(404, f"Model checkpoint not found: {ckpt}")
        print(f"[Qwen3-TTS] Loading {ckpt} on cuda:0 (bfloat16, sdpa, tf32)...", flush=True)
        _model = Qwen3TTSModel.from_pretrained(
            str(ckpt),
            device_map="cuda:0" if torch.cuda.is_available() else "cpu",
            dtype=torch.bfloat16 if torch.cuda.is_available() else torch.float32,
            attn_implementation="sdpa",
        )
        # Install Dual Native CUDA Graph Accelerator + 25ms preemption hook + EOS early-exit stream hook
        _install_dual_cudagraph_accelerator(_model)
        talker = getattr(getattr(_model, "model", None), "talker", None)
        if talker is not None:
            _talker_hook_handle = talker.register_forward_pre_hook(_talker_preempt_hook)
            _talker_post_hook_handle = talker.register_forward_hook(_talker_stream_post_hook)
        _loaded_mode = mode
        return _model


def _ensure_clone_prompt(mdl: Qwen3TTSModel, voice_id: str, x_vector_only: bool = False, target_lang: str = ""):
    meta_seed = SEED_VOICES.get(voice_id)
    use_ja_anchor = bool(meta_seed and target_lang == "Japanese" and meta_seed.get("audio_path_ja"))
    key_prefix = f"{voice_id}::ja" if use_ja_anchor else voice_id
    cache_key = f"{key_prefix}::xvec" if x_vector_only else key_prefix
    if cache_key in _clone_prompts:
        return _clone_prompts[cache_key]
    if meta_seed is not None:
        audio_file = meta_seed["audio_path_ja"] if use_ja_anchor else meta_seed["audio_path"]
        ref_txt = (meta_seed.get("ref_text_ja") or meta_seed["ref_text"]) if use_ja_anchor else meta_seed["ref_text"]
        raw = pathlib.Path(audio_file).read_bytes()
        ext = pathlib.Path(audio_file).suffix
        arr, sr = _decode_audio_bytes(raw, ext)
        if x_vector_only:
            prompt = mdl.create_voice_clone_prompt(ref_audio=(arr, sr), x_vector_only_mode=True)
        else:
            prompt = mdl.create_voice_clone_prompt(ref_audio=(arr, sr), ref_text=ref_txt)
        _clone_prompts[cache_key] = prompt
        return prompt
    if voice_id in _custom_clone_meta:
        meta = _custom_clone_meta[voice_id]
        if x_vector_only:
            prompt = mdl.create_voice_clone_prompt(ref_audio=(meta["arr"], meta["sr"]), x_vector_only_mode=True)
        else:
            prompt = mdl.create_voice_clone_prompt(ref_audio=(meta["arr"], meta["sr"]), ref_text=meta["ref_text"])
        _clone_prompts[cache_key] = prompt
        return prompt
    return None


class SpeechRequest(BaseModel):
    input: str
    model: str = "qwen3-tts-1.7b-base"
    voice: str = "F01_cool_girl"
    language: str = "Auto"
    instruct: Optional[str] = None
    mood: Optional[str] = None
    speed: Optional[float] = 1.0
    ref_audio_b64: Optional[str] = None
    ref_text: Optional[str] = None
    response_format: str = "wav"


class CloneRegisterRequest(BaseModel):
    voice_id: str
    ref_text: str
    audio_base64: Optional[str] = None
    audio_path: Optional[str] = None
    audio_ext: str = "wav"


class SpeechBatchItem(BaseModel):
    input: str
    voice: str = "F01_cool_girl"
    language: str = "Auto"
    instruct: Optional[str] = None
    mood: Optional[str] = None
    ref_audio_b64: Optional[str] = None
    ref_text: Optional[str] = None


class SpeechBatchRequest(BaseModel):
    model: str = "qwen3-tts-1.7b-base"
    items: list[SpeechBatchItem]


@app.on_event("startup")
async def _startup():
    global _async_gpu_sem
    _async_gpu_sem = asyncio.Semaphore(1)
    mdl = get_model(DEFAULT_MODE)
    # Pre-capture CUDA Graphs for B=1, 2, 4 at startup (~4s) so the user's very first click has zero cold-capture delay!
    if torch.cuda.is_available() and DEFAULT_MODE == "base" and SEED_VOICES:
        try:
            t_w = time.perf_counter()
            first_vid = next(iter(SEED_VOICES.keys()))
            pr = _ensure_clone_prompt(mdl, first_vid)
            p_item = pr[0] if isinstance(pr, list) else pr
            total_mb = round(torch.cuda.get_device_properties(0).total_memory / 1048576)
            warm_batches = [1, 2, 4] if total_mb >= 11000 else ([1, 2, 3] if total_mb >= 7600 else [1, 2])
            with _lock, torch.inference_mode():
                for b in warm_batches:
                    mdl.generate_voice_clone(
                        text=["你好。"] * b,
                        language=["Auto"] * b,
                        voice_clone_prompt=[p_item] * b,
                        non_streaming_mode=True,
                        max_new_tokens=16,
                    )
            torch.cuda.synchronize()
            print(f"[Qwen3-TTS] Pre-warmed Dual CUDA Graphs for batches {warm_batches} in {time.perf_counter() - t_w:.2f}s!", flush=True)
        except Exception as exc_w:
            print(f"[Qwen3-TTS] Startup warmup note: {exc_w}", flush=True)


@app.get("/health")
def health():
    vram_mb = round(torch.cuda.memory_allocated(0) / 1048576, 1) if torch.cuda.is_available() else 0
    total_mb = round(torch.cuda.get_device_properties(0).total_memory / 1048576) if torch.cuda.is_available() else 0
    if total_mb <= 0:
        rec_batch = 1
    elif total_mb < 6800:
        rec_batch = 1
    elif total_mb < 7600:
        rec_batch = 2
    elif total_mb < 11000:
        rec_batch = 3
    elif total_mb < 15500:
        rec_batch = 4
    else:
        rec_batch = 6
    pack_counts = {}
    for _v in SEED_VOICES.values():
        pk = _v.get("pack", "universal-zh")
        pack_counts[pk] = pack_counts.get(pk, 0) + 1
    return {
        "ok": True,
        "version": "1.8.3",
        "cudagraph_accelerated": True,
        "auto_translate": True,
        "batch_supported": True,
        "stream_batch_supported": True,
        "same_lang_icl": True,
        "seed_preview_supported": True,
        "max_batch": 6,
        "vram_total_mb": total_mb,
        "recommended_batch": rec_batch,
        "mode": _loaded_mode,
        "cuda": torch.cuda.is_available(),
        "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu",
        "vram_allocated_mb": vram_mb,
        "seed_voices": len(SEED_VOICES),
        "seed_packs": pack_counts,
        "cached_clones": len(_clone_prompts),
        "completed": _completed_count,
        "preempted": _preempt_count,
    }


@app.get("/v1/models")
def list_models():
    return {
        "object": "list",
        "data": [
            {"id": "qwen3-tts-1.7b-base", "object": "model", "owned_by": "local-qwen3-tts"},
            {"id": "qwen3-tts-1.7b-custom", "object": "model", "owned_by": "local-qwen3-tts"},
            {"id": "qwen3-tts-1.7b-design", "object": "model", "owned_by": "local-qwen3-tts"},
        ],
    }


@app.get("/v1/voices")
def list_voices():
    seed_list = [
        {
            "id": vid,
            "name": (
                f"{v['name']}（日配参考·{v['gender']}·{v.get('ageBand', '')}）"
                if v.get("pack") == "ja-free"
                else f"{v['name']}（{v['gender']}·{v.get('ageBand', '')}）"
            ),
            "gender": v["gender"],
            "ageBand": v.get("ageBand", ""),
            "language": v.get("language", "Chinese"),
            "pack": v.get("pack", "universal-zh"),
            "tags": v.get("tags", []),
            "credit": v.get("credit", ""),
            "builtinArchetype": True,
        }
        for vid, v in SEED_VOICES.items()
    ]
    all_clones = list(dict.fromkeys(list(SEED_VOICES.keys()) + list(_clone_prompts.keys()) + list(_custom_clone_meta.keys())))
    return {
        "voices": seed_list + PRESET_VOICES,
        "registered_clones": all_clones,
        "languages": ["Auto", "Chinese", "Japanese", "English"],
    }


@app.get("/v1/seed")
def get_seed_audio(id: str = "", lang: str = "auto"):
    """Stream built-in reference voice seed directly from standalone 8088 server (zero plugin needed)."""
    vid = (id or "").strip()
    meta = SEED_VOICES.get(vid)
    if not meta:
        raise HTTPException(404, f"Unknown seed voice: {vid}")
    want_ja = (lang or "").strip().lower() in ("ja", "jp", "japanese")
    p_str = (meta.get("audio_path_ja") if (want_ja and meta.get("audio_path_ja")) else None) or meta.get("audio_path") or ""
    p = pathlib.Path(p_str)
    if not p.is_file():
        raise HTTPException(404, f"Seed audio file missing for: {vid}")
    ext = p.suffix.lower()
    media_type = "audio/mpeg" if ext == ".mp3" else ("audio/wav" if ext == ".wav" else "application/octet-stream")
    return Response(content=p.read_bytes(), media_type=media_type, headers={"Cache-Control": "public, max-age=3600"})


@app.post("/v1/voices/reload")
def reload_voices():
    global SEED_VOICES
    with _lock:
        SEED_VOICES = _load_seed_pack()
        _clone_prompts.clear()
    return {"ok": True, "seed_voices": len(SEED_VOICES), "ids": list(SEED_VOICES.keys())}


@app.post("/v1/tts/clone/register")
def register_clone(req: CloneRegisterRequest):
    vid = (req.voice_id or "").strip()
    ref_text = (req.ref_text or "").strip()
    if not vid or not ref_text:
        raise HTTPException(400, "voice_id and ref_text are required")
    if req.audio_base64:
        raw = base64.b64decode(req.audio_base64)
        ext = req.audio_ext or "mp3"
    elif req.audio_path and pathlib.Path(req.audio_path).exists():
        p = pathlib.Path(req.audio_path)
        raw = p.read_bytes()
        ext = p.suffix
    else:
        raise HTTPException(400, "Provide audio_base64 or valid audio_path")
    arr, sr = _decode_audio_bytes(raw, ext)
    _custom_clone_meta[vid] = {"arr": arr, "sr": sr, "ref_text": ref_text}
    with _lock, torch.inference_mode():
        if _loaded_mode == "base" and _model is not None:
            _clone_prompts[vid] = _model.create_voice_clone_prompt(ref_audio=(arr, sr), ref_text=ref_text)
        else:
            _clone_prompts.pop(vid, None)
    return {"ok": True, "voice_id": vid, "sample_rate": sr, "duration_sec": round(len(arr) / sr, 2)}


def _run_tts_sync(req: SpeechRequest, text: str, lang: str, instruct: str, mode: str, voice_id: str, job: dict):
    global _active_job
    mdl = get_model(mode)
    max_toks = _estimate_max_new_tokens(text)
    t0 = time.perf_counter()
    with _lock:
        if job.get("cancelled"):
            raise _TTSPreempted("cancelled before gpu start")
        _active_job = job
        try:
            with torch.inference_mode():
                if mode == "custom":
                    speaker = voice_id if voice_id in PRESET_IDS else "Vivian"
                    wavs, sr = mdl.generate_custom_voice(
                        text=text,
                        language=lang,
                        speaker=speaker,
                        instruct=instruct or "",
                        non_streaming_mode=True,
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
                elif mode == "design":
                    wavs, sr = mdl.generate_voice_design(
                        text=text,
                        language=lang,
                        instruct=instruct or "清晰自然的年轻女声",
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
                else:
                    use_xvec = _should_use_xvec(voice_id, lang)
                    if req.ref_audio_b64 and voice_id not in _clone_prompts:
                        raw_b = base64.b64decode(req.ref_audio_b64)
                        arr_b, sr_b = _decode_audio_bytes(raw_b, "mp3")
                        _custom_clone_meta[voice_id] = {
                            "arr": arr_b,
                            "sr": sr_b,
                            "ref_text": (req.ref_text or "").strip() or "你好，请多指教。",
                        }
                    prompt = _ensure_clone_prompt(mdl, voice_id, x_vector_only=use_xvec, target_lang=lang)
                    if prompt is None:
                        fallback_id = next(iter(SEED_VOICES.keys()), None)
                        if not fallback_id:
                            raise HTTPException(400, f"Voice '{voice_id}' not registered in Base clone cache")
                        prompt = _ensure_clone_prompt(mdl, fallback_id, x_vector_only=use_xvec, target_lang=lang)
                    if job.get("cancelled"):
                        raise _TTSPreempted("cancelled after prompt")
                    wavs, sr = mdl.generate_voice_clone(
                        text=text,
                        language=lang,
                        voice_clone_prompt=prompt,
                        non_streaming_mode=True,
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
        finally:
            if _active_job is job:
                _active_job = None

    buf = io.BytesIO()
    sf.write(buf, wavs[0], sr, format="WAV")
    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    dur_s = len(wavs[0]) / max(sr, 1)
    return buf.getvalue(), sr, elapsed_ms, max_toks, dur_s


@app.post("/v1/audio/speech")
async def synthesize(req: SpeechRequest, request: Request):
    global _async_gpu_sem, _live_seq, _prefetch_seq, _preempt_count, _completed_count
    lang = LANG_MAP.get((req.language or "Auto").strip().lower(), req.language or "Auto")
    text = _sanitize_tts_text(req.input or "", lang)
    if not text:
        raise HTTPException(400, "Empty input text")

    translate_fallback = False
    if _needs_auto_translate(text, lang):
        t_out, t_ok = await asyncio.to_thread(_auto_translate_with_status, text, lang)
        if t_ok:
            text = t_out
        elif lang == "Japanese" and _needs_auto_translate(text, "Japanese"):
            lang = "Chinese"
            translate_fallback = True
            print(f"[TTS] AutoTranslate(ja) failed -> fallback lang=Chinese: {text[:24]}", flush=True)
    instruct = (req.instruct or "").strip()
    if not instruct and req.mood:
        instruct = MOOD_INSTRUCT.get(req.mood.strip(), "")

    req_model = (req.model or "").lower()
    voice_id = (req.voice or "F01_cool_girl").strip()

    if req.ref_audio_b64:
        mode = "base"
    elif "design" in req_model:
        mode = "design"
    elif voice_id in SEED_VOICES or voice_id in _clone_prompts or voice_id in _custom_clone_meta:
        mode = "base"
    elif voice_id in PRESET_IDS:
        mode = "custom"
    else:
        mode = "base" if ("base" in req_model or SEED_VOICES) else "custom"

    priority = (request.headers.get("X-TTS-Priority") or "live").strip().lower()
    if priority != "prefetch":
        priority = "live"

    # Latest-wins scheduling: a new live request IMMEDIATELY preempts any older live or prefetch job on GPU!
    with _sched_lock:
        if priority == "live":
            _live_seq += 1
            my_seq = _live_seq
            live_snapshot = _live_seq
            if _active_job is not None:
                _active_job["cancelled"] = True
        else:
            _prefetch_seq += 1
            my_seq = _prefetch_seq
            live_snapshot = _live_seq
            # A newer prefetch preempts an older prefetch, but NEVER preempts a live playback job
            if _active_job is not None and _active_job.get("priority") == "prefetch":
                _active_job["cancelled"] = True

    if _async_gpu_sem is None:
        _async_gpu_sem = asyncio.Semaphore(1)

    t_enter = time.perf_counter()
    async with _async_gpu_sem:
        # Check if already superseded while waiting for semaphore (0ms drop, never trusts broken Windows is_disconnected)
        with _sched_lock:
            superseded = (
                (priority == "live" and my_seq < _live_seq)
                or (priority == "prefetch" and (my_seq < _prefetch_seq or live_snapshot < _live_seq))
            )
        if superseded or await request.is_disconnected():
            _preempt_count += 1
            return Response(status_code=499, content=b"Superseded or client disconnected")

        job = {"priority": priority, "seq": my_seq, "cancelled": False}
        try:
            wav_bytes, sr, elapsed_ms, max_toks, dur_s = await asyncio.to_thread(
                _run_tts_sync, req, text, lang, instruct, mode, voice_id, job
            )
        except _TTSPreempted:
            _preempt_count += 1
            abort_ms = int((time.perf_counter() - t_enter) * 1000)
            print(f"[TTS] preempted {priority} {voice_id} ({len(text)}字) in {abort_ms}ms", flush=True)
            return Response(status_code=499, content=b"Preempted by newer request")

    _completed_count += 1
    print(f"[TTS] OK {priority:8s} {voice_id:22s} {len(text):2d}字 -> {elapsed_ms/1000:.2f}s (audio {dur_s:.2f}s)", flush=True)
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "X-QwenTTS-Latency-Ms": str(elapsed_ms),
            "X-QwenTTS-Sample-Rate": str(sr),
            "X-QwenTTS-Max-Tokens": str(max_toks),
            "X-TTS-Translate-Fallback": "1" if translate_fallback else "0",
            "X-TTS-Effective-Lang": lang,
        },
    )


def _run_tts_batch_sync(items_spec: list[dict], mode: str, job: dict):
    global _active_job
    mdl = get_model(mode)
    texts = [it["text"] for it in items_spec]
    langs = [it["lang"] for it in items_spec]
    max_toks = max(_estimate_max_new_tokens(t) for t in texts)
    t0 = time.perf_counter()
    with _lock:
        if job.get("cancelled"):
            raise _TTSPreempted("cancelled before batch gpu start")
        _active_job = job
        try:
            with torch.inference_mode():
                if mode == "custom":
                    speakers = [it["voice_id"] if it["voice_id"] in PRESET_IDS else "Vivian" for it in items_spec]
                    instructs = [it["instruct"] or "" for it in items_spec]
                    wavs, sr = mdl.generate_custom_voice(
                        text=texts,
                        language=langs,
                        speaker=speakers,
                        instruct=instructs,
                        non_streaming_mode=True,
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
                else:
                    prompts = []
                    for it in items_spec:
                        vid = it["voice_id"]
                        use_xvec = _should_use_xvec(vid, it["lang"])
                        if it.get("ref_audio_b64") and vid not in _custom_clone_meta:
                            raw_b = base64.b64decode(it["ref_audio_b64"])
                            arr_b, sr_b = _decode_audio_bytes(raw_b, "mp3")
                            _custom_clone_meta[vid] = {
                                "arr": arr_b,
                                "sr": sr_b,
                                "ref_text": (it.get("ref_text") or "").strip() or "你好，请多指教。",
                            }
                        pr = _ensure_clone_prompt(mdl, vid, x_vector_only=use_xvec, target_lang=it["lang"])
                        if pr is None:
                            fb = next(iter(SEED_VOICES.keys()), None)
                            if not fb:
                                raise HTTPException(400, f"Voice '{vid}' not registered in Base clone cache")
                            pr = _ensure_clone_prompt(mdl, fb, x_vector_only=use_xvec, target_lang=it["lang"])
                        # create_voice_clone_prompt returns a 1-element list[VoiceClonePromptItem]
                        prompts.append(pr[0] if isinstance(pr, list) else pr)
                    if job.get("cancelled"):
                        raise _TTSPreempted("cancelled after batch prompts")
                    wavs, sr = mdl.generate_voice_clone(
                        text=texts,
                        language=langs,
                        voice_clone_prompt=prompts,
                        non_streaming_mode=True,
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
        finally:
            if _active_job is job:
                _active_job = None

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    out = []
    tot_dur = 0.0
    for idx, w in enumerate(wavs):
        buf = io.BytesIO()
        sf.write(buf, w, sr, format="WAV")
        dur_s = len(w) / max(sr, 1)
        tot_dur += dur_s
        orig_index = items_spec[idx].get("orig_index", idx) if idx < len(items_spec) else idx
        out.append({
            "index": orig_index,
            "mime": "audio/wav",
            "audio_b64": base64.b64encode(buf.getvalue()).decode("ascii"),
            "duration_sec": round(dur_s, 2),
            "translate_fallback": bool(items_spec[idx].get("translate_fallback")) if idx < len(items_spec) else False,
        })
    return out, sr, elapsed_ms, tot_dur


@app.post("/v1/audio/speech_batch")
async def synthesize_batch(req: SpeechBatchRequest, request: Request):
    """Parallel GPU batch synthesis for up to 6 whole dialogue lines (mixed speakers supported)."""
    global _async_gpu_sem, _live_seq, _prefetch_seq, _preempt_count, _completed_count
    if not req.items:
        raise HTTPException(400, "Empty batch items")
    capped = req.items[:6]
    req_model = (req.model or "").lower()
    specs = []
    for orig_idx, it in enumerate(capped):
        lang = LANG_MAP.get((it.language or "Auto").strip().lower(), it.language or "Auto")
        txt = _sanitize_tts_text(it.input or "", lang)
        if not txt:
            continue
        inst = (it.instruct or "").strip()
        if not inst and it.mood:
            inst = MOOD_INSTRUCT.get(it.mood.strip(), "")
        specs.append({
            "orig_index": orig_idx,
            "text": txt,
            "lang": lang,
            "instruct": inst,
            "voice_id": (it.voice or "F01_cool_girl").strip(),
            "ref_audio_b64": it.ref_audio_b64,
            "ref_text": it.ref_text,
        })
    if not specs:
        raise HTTPException(400, "No non-empty text in batch")
    await asyncio.to_thread(_translate_specs_parallel, specs)

    mode = "custom" if ("custom" in req_model and all(s["voice_id"] in PRESET_IDS for s in specs)) else "base"
    priority = (request.headers.get("X-TTS-Priority") or "prefetch").strip().lower()
    if priority != "live":
        priority = "prefetch"

    with _sched_lock:
        if priority == "live":
            _live_seq += 1
            my_seq = _live_seq
            live_snapshot = _live_seq
            if _active_job is not None:
                _active_job["cancelled"] = True
        else:
            _prefetch_seq += 1
            my_seq = _prefetch_seq
            live_snapshot = _live_seq
            if _active_job is not None and _active_job.get("priority") == "prefetch":
                _active_job["cancelled"] = True

    if _async_gpu_sem is None:
        _async_gpu_sem = asyncio.Semaphore(1)

    t_enter = time.perf_counter()
    async with _async_gpu_sem:
        with _sched_lock:
            superseded = (
                (priority == "live" and my_seq < _live_seq)
                or (priority == "prefetch" and (my_seq < _prefetch_seq or live_snapshot < _live_seq))
            )
        if superseded or await request.is_disconnected():
            _preempt_count += 1
            return Response(status_code=499, content=b"Superseded or client disconnected")

        job = {"priority": priority, "seq": my_seq, "cancelled": False}
        try:
            items_out, sr, elapsed_ms, tot_dur = await asyncio.to_thread(
                _run_tts_batch_sync, specs, mode, job
            )
        except _TTSPreempted:
            _preempt_count += 1
            abort_ms = int((time.perf_counter() - t_enter) * 1000)
            print(f"[TTS] preempted batch({len(specs)}) in {abort_ms}ms", flush=True)
            return Response(status_code=499, content=b"Preempted by newer request")

    _completed_count += len(items_out)
    print(f"[TTS] OK BATCH({len(items_out)}) {priority:8s} -> {elapsed_ms/1000:.2f}s (total_audio {tot_dur:.2f}s, RTF {(elapsed_ms/1000)/max(tot_dur,0.01):.2f}x)", flush=True)
    return {
        "ok": True,
        "sample_rate": sr,
        "latency_ms": elapsed_ms,
        "items": items_out,
    }


def _decode_single_codes_item(mdl: Qwen3TTSModel, codes_2d: torch.Tensor, ref_code: Optional[torch.Tensor], orig_index: int, t0: float) -> dict:
    if ref_code is not None:
        c_dec = torch.cat([ref_code.to(codes_2d.device), codes_2d], dim=0)
    else:
        c_dec = codes_2d
    wavs_i, sr = mdl.model.speech_tokenizer.decode([{"audio_codes": c_dec}])
    wav = wavs_i[0]
    if ref_code is not None:
        ref_len = int(ref_code.shape[0])
        tot_len = int(c_dec.shape[0])
        cut = int(ref_len / max(tot_len, 1) * wav.shape[0])
        wav = wav[cut:]
    buf = io.BytesIO()
    sf.write(buf, wav, sr, format="WAV")
    dur_s = len(wav) / max(sr, 1)
    return {
        "index": orig_index,
        "mime": "audio/wav",
        "sample_rate": sr,
        "audio_b64": base64.b64encode(buf.getvalue()).decode("ascii"),
        "duration_sec": round(dur_s, 2),
        "elapsed_ms": int((time.perf_counter() - t0) * 1000),
    }


def _run_tts_batch_stream_sync(items_spec: list[dict], mode: str, job: dict, emit_cb):
    """Run GPU Tensor Batch while streaming out each individual sentence the exact 12Hz step it hits EOS!"""
    global _active_job
    mdl = get_model(mode)
    texts = [it["text"] for it in items_spec]
    langs = [it["lang"] for it in items_spec]
    max_toks = max(_estimate_max_new_tokens(t) for t in texts)
    bsz = len(items_spec)
    eos_id = int(mdl.model.config.talker_config.codec_eos_token_id)
    t0 = time.perf_counter()
    emitted_rows = set()
    row_codes: list[list[torch.Tensor]] = [[] for _ in range(bsz)]
    ref_codes: list[Optional[torch.Tensor]] = [None] * bsz

    with _lock:
        if job.get("cancelled"):
            raise _TTSPreempted("cancelled before stream batch start")
        prompts = []
        if mode != "custom":
            for idx_p, it in enumerate(items_spec):
                vid = it["voice_id"]
                use_xvec = _should_use_xvec(vid, it["lang"])
                if it.get("ref_audio_b64") and vid not in _custom_clone_meta:
                    raw_b = base64.b64decode(it["ref_audio_b64"])
                    arr_b, sr_b = _decode_audio_bytes(raw_b, "mp3")
                    _custom_clone_meta[vid] = {
                        "arr": arr_b,
                        "sr": sr_b,
                        "ref_text": (it.get("ref_text") or "").strip() or "你好，请多指教。",
                    }
                pr = _ensure_clone_prompt(mdl, vid, x_vector_only=use_xvec, target_lang=it["lang"])
                if pr is None:
                    fb = next(iter(SEED_VOICES.keys()), None)
                    if not fb:
                        raise HTTPException(400, f"Voice '{vid}' not registered in Base clone cache")
                    pr = _ensure_clone_prompt(mdl, fb, x_vector_only=use_xvec, target_lang=it["lang"])
                p_item = pr[0] if isinstance(pr, list) else pr
                prompts.append(p_item)
                ref_codes[idx_p] = getattr(p_item, "ref_code", None) if not isinstance(p_item, dict) else p_item.get("ref_code")

        if job.get("cancelled"):
            raise _TTSPreempted("cancelled after stream batch prompts")

        def _on_step_codes(codec_ids: torch.Tensor):
            if codec_ids.dim() != 2 or codec_ids.shape[0] != bsz:
                return
            first_cb = codec_ids[:, 0].detach().cpu().tolist()
            for r_i in range(bsz):
                if r_i in emitted_rows:
                    continue
                if int(first_cb[r_i]) == eos_id:
                    emitted_rows.add(r_i)
                    if len(row_codes[r_i]) >= 2:
                        try:
                            codes_2d = torch.stack(row_codes[r_i], dim=0)
                            orig_idx = items_spec[r_i].get("orig_index", r_i)
                            payload = _decode_single_codes_item(mdl, codes_2d, ref_codes[r_i], orig_idx, t0)
                            if items_spec[r_i].get("translate_fallback"):
                                payload["translate_fallback"] = True
                            row_codes[r_i].clear()
                            emit_cb(payload)
                        except Exception as exc_early:
                            emitted_rows.discard(r_i)
                            print(f"[TTS] early decode fallback row {r_i}: {exc_early}", flush=True)
                else:
                    row_codes[r_i].append(codec_ids[r_i].detach())

        job["stream_cb"] = _on_step_codes
        _active_job = job
        try:
            with torch.inference_mode():
                if mode == "custom":
                    speakers = [it["voice_id"] if it["voice_id"] in PRESET_IDS else "Vivian" for it in items_spec]
                    instructs = [it["instruct"] or "" for it in items_spec]
                    wavs, sr = mdl.generate_custom_voice(
                        text=texts,
                        language=langs,
                        speaker=speakers,
                        instruct=instructs,
                        non_streaming_mode=True,
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
                else:
                    wavs, sr = mdl.generate_voice_clone(
                        text=texts,
                        language=langs,
                        voice_clone_prompt=prompts,
                        non_streaming_mode=True,
                        max_new_tokens=max_toks,
                        repetition_penalty=1.08,
                    )
        finally:
            job["stream_cb"] = None
            if _active_job is job:
                _active_job = None

    # Emit any remaining rows (e.g. rows that reached max_new_tokens without EOS)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    for idx, w in enumerate(wavs):
        if idx in emitted_rows:
            continue
        buf = io.BytesIO()
        sf.write(buf, w, sr, format="WAV")
        dur_s = len(w) / max(sr, 1)
        orig_index = items_spec[idx].get("orig_index", idx) if idx < len(items_spec) else idx
        emitted_rows.add(idx)
        emit_cb({
            "index": orig_index,
            "mime": "audio/wav",
            "sample_rate": sr,
            "audio_b64": base64.b64encode(buf.getvalue()).decode("ascii"),
            "duration_sec": round(dur_s, 2),
            "elapsed_ms": elapsed_ms,
            "translate_fallback": bool(items_spec[idx].get("translate_fallback")) if idx < len(items_spec) else False,
        })
    return len(emitted_rows), elapsed_ms


@app.post("/v1/audio/speech_batch_stream")
async def synthesize_batch_stream(req: SpeechBatchRequest, request: Request):
    """Staggered early-exit NDJSON streaming GPU batch: each sentence flushes immediately on its own EOS with exact index!"""
    global _async_gpu_sem, _live_seq, _prefetch_seq
    if not req.items:
        raise HTTPException(400, "Empty batch items")
    capped = req.items[:6]
    req_model = (req.model or "").lower()
    specs = []
    for orig_idx, it in enumerate(capped):
        lang = LANG_MAP.get((it.language or "Auto").strip().lower(), it.language or "Auto")
        txt = _sanitize_tts_text(it.input or "", lang)
        if not txt:
            continue
        inst = (it.instruct or "").strip()
        if not inst and it.mood:
            inst = MOOD_INSTRUCT.get(it.mood.strip(), "")
        specs.append({
            "orig_index": orig_idx,
            "text": txt,
            "lang": lang,
            "instruct": inst,
            "voice_id": (it.voice or "F01_cool_girl").strip(),
            "ref_audio_b64": it.ref_audio_b64,
            "ref_text": it.ref_text,
        })
    if not specs:
        raise HTTPException(400, "No non-empty text in batch")
    await asyncio.to_thread(_translate_specs_parallel, specs)

    mode = "custom" if ("custom" in req_model and all(s["voice_id"] in PRESET_IDS for s in specs)) else "base"
    priority = (request.headers.get("X-TTS-Priority") or "prefetch").strip().lower()
    if priority != "live":
        priority = "prefetch"

    with _sched_lock:
        if priority == "live":
            _live_seq += 1
            my_seq = _live_seq
            live_snapshot = _live_seq
            if _active_job is not None:
                _active_job["cancelled"] = True
        else:
            _prefetch_seq += 1
            my_seq = _prefetch_seq
            live_snapshot = _live_seq
            if _active_job is not None and _active_job.get("priority") == "prefetch":
                _active_job["cancelled"] = True

    if _async_gpu_sem is None:
        _async_gpu_sem = asyncio.Semaphore(1)

    loop = asyncio.get_running_loop()
    q: asyncio.Queue = asyncio.Queue()

    async def _producer():
        global _preempt_count, _completed_count
        t_enter = time.perf_counter()
        async with _async_gpu_sem:
            with _sched_lock:
                superseded = (
                    (priority == "live" and my_seq < _live_seq)
                    or (priority == "prefetch" and (my_seq < _prefetch_seq or live_snapshot < _live_seq))
                )
            if superseded or await request.is_disconnected():
                _preempt_count += 1
                await q.put({"preempted": True})
                await q.put(None)
                return

            job = {"priority": priority, "seq": my_seq, "cancelled": False, "stream_cb": None}

            def _emit_from_thread(item_dict: dict):
                print(f"[TTS] STREAM-ITEM idx={item_dict['index']} -> {item_dict['elapsed_ms']/1000:.2f}s (audio {item_dict['duration_sec']}s)", flush=True)
                loop.call_soon_threadsafe(q.put_nowait, item_dict)

            try:
                cnt, total_ms = await asyncio.to_thread(
                    _run_tts_batch_stream_sync, specs, mode, job, _emit_from_thread
                )
                _completed_count += cnt
                print(f"[TTS] OK STREAM-BATCH({cnt}) {priority:8s} -> {total_ms/1000:.2f}s total", flush=True)
            except _TTSPreempted:
                _preempt_count += 1
                abort_ms = int((time.perf_counter() - t_enter) * 1000)
                print(f"[TTS] preempted stream-batch({len(specs)}) in {abort_ms}ms", flush=True)
                await q.put({"preempted": True})
            except Exception as exc:
                await q.put({"error": str(exc)})
            finally:
                await q.put(None)

    async def _ndjson_gen():
        task = asyncio.create_task(_producer())
        try:
            while True:
                item = await q.get()
                if item is None:
                    break
                yield (json.dumps(item, ensure_ascii=False) + "\n").encode("utf-8")
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(_ndjson_gen(), media_type="application/x-ndjson")


if __name__ == "__main__":
    print(f"[Qwen3-TTS API v1.8.3] Listening on http://127.0.0.1:{PORT} (default_mode={DEFAULT_MODE}, seeds={len(SEED_VOICES)}, dual-cudagraph=ON, auto-translate=ON, same-lang-icl=ON, dual-anchor-ja=ON, seed-preview=ON, stream-batch=ON, keepalive-batch-trans=ON)", flush=True)
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")
