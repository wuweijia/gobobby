#!/usr/bin/env python3
# 从 index.html 抽取全部单词 + 固定短语，用 ElevenLabs 生成标准美音 mp3 到 audio/us/
# 用法: /tmp/el-venv/bin/python tools/gen-audio.py [--force] [--concurrency N] [--limit N]
# 可断点续跑：已存在的 mp3 默认跳过（--force 覆盖重生成）
# 密钥从项目 .env 读 ELEVENLABS_API_KEY（由 `npx -y @elevenlabs/cli@latest onboard init` 写入，已被 gitignore）
import os, re, sys, pathlib, subprocess, threading
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
OUT  = ROOT / "audio" / "us"
ENV_FILE = ROOT / ".env"

VOICE_ID = "cgSgspJ2msm6clMCkdW9"   # Jessica：标准美式女声，咬字清晰，适合儿童启蒙
MODEL_ID = "eleven_v4"
STABILITY = 0.65
SIMILARITY = 0.80
CONCURRENCY = 4

# 固定短语（与游戏内 Speech.say 文本保持一致）
# Bobby 个性化追加 5 条：无名版 "Great review!" 是改名孩子实际会念的文本（此前只存在于
# NAMED_LINES 的 plain 里，既无音频又会永久降级到浏览器 TTS）；四条 named 版只服务默认名。
# 游戏侧只有 NAMED_LINES 白名单内的四种表扬语会带名发声，文本必须与此处逐字一致，
# 否则 slug 对不上 → Pron 记 miss 并永久降级到浏览器 TTS（混声）。
PHRASES = [
    "Great job!", "Oh no! Try again!", "Oops, try again!", "Ouch!",
    # 2026-12-14 被打败台词：掉最后一颗心那一刻说这句（替代 Ouch!，见 tests/defeat-voice.test.js）。
    # 文本必须与 index.html 里 Pron.say 的入参逐字一致，否则 slug 对不上 → 永久混声。
    "Oh no! You got beat!",
    "Golden beam unlocked!", "Awesome!", "Level clear!", "You did it!",
    "Great review!",
    "Great job, Bobby!", "Level clear, Bobby!", "You did it, Bobby!", "Great review, Bobby!",
    # 2026-12-17 Boss 登场台词：每关第 3 只 Boss 登场时喊一次（见 tests/boss-intro.test.js）。
    # 文本必须与 index.html 里 Pron.say 的入参逐字一致，否则 slug 对不上 → 永久混声。
    "Big boss!",
    "Level 1", "Level 2", "Level 3", "Level 4", "Level 5", "Level 6", "Level 7",
]

def slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower())
    return s.strip("-")

def collect_words() -> list[str]:
    html = HTML.read_text(encoding="utf-8")
    found = re.findall(r'\bw:"([^"]+)"', html)
    seen, out = set(), []
    for w in found:
        k = slug(w)
        if k and k not in seen:
            seen.add(k); out.append(w)
    return out

def load_key():
    if os.environ.get("ELEVENLABS_API_KEY"):
        return
    if not ENV_FILE.exists():
        sys.exit("缺少 ELEVENLABS_API_KEY：先运行 npx -y @elevenlabs/cli@latest onboard init")
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

def normalize(raw: pathlib.Path, dst: pathlib.Path):
    # 裁掉首尾静音并统一响度，否则单词之间会忽大忽小、结尾拖拍
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-i", str(raw),
        "-af", ("silenceremove=start_periods=1:start_threshold=-40dB,"
                "areverse,silenceremove=start_periods=1:start_threshold=-40dB,areverse,"
                "loudnorm=I=-16:TP=-1.5:LRA=11"),
        "-ac", "1", "-ar", "44100", "-b:a", "128k", str(dst),
    ], check=True, capture_output=True)
    if dst.stat().st_size < 500:
        raise RuntimeError("normalized output too small")

FATAL = threading.Event()

def synth_one(client, text: str, force: bool, stats: dict, lock: threading.Lock):
    k = slug(text)
    if not k:
        return
    path = OUT / f"{k}.mp3"
    if path.exists() and path.stat().st_size > 500 and not force:
        with lock: stats["skip"] += 1
        return
    for attempt in range(3):
        if FATAL.is_set():
            return
        try:
            data = b"".join(client.text_to_speech.convert(
                voice_id=VOICE_ID, text=text, model_id=MODEL_ID,
                voice_settings={"stability": STABILITY, "similarity_boost": SIMILARITY},
            ))
            if len(data) < 1000:
                raise RuntimeError("empty response")
            raw = OUT / f"{k}.raw.mp3"
            raw.write_bytes(data)
            tmp = OUT / f"{k}.tmp.mp3"
            normalize(raw, tmp)
            raw.unlink(missing_ok=True)
            tmp.replace(path)
            with lock: stats["ok"] += 1
            return
        except Exception as e:
            msg = str(e)
            (OUT / f"{k}.raw.mp3").unlink(missing_ok=True)
            (OUT / f"{k}.tmp.mp3").unlink(missing_ok=True)
            if "402" in msg or "insufficient" in msg.lower() or "quota" in msg.lower():
                FATAL.set()
                print(f"额度/权限不足，已停止：{e}", file=sys.stderr)
                return
            if attempt == 2:
                with lock: stats["fail"] += 1
                print(f"FAIL {text!r} -> {k}: {msg[:200]}", file=sys.stderr)
            else:
                import time
                time.sleep(1.5 * (attempt + 1) * (2 if "429" in msg else 1))

def bump_version():
    # 重生成成功后递增 index.html 里 Pron 的 AV，浏览器/PWA 才会去取新 mp3 而不是命中旧缓存
    text = HTML.read_text(encoding="utf-8")
    m = re.search(r"const AV = '([a-z]+)(\d+)';", text)
    if not m:
        print("未找到 index.html 的 AV 常量，缓存版本号未更新", file=sys.stderr)
        return
    name, num = m.group(1), int(m.group(2)) + 1
    HTML.write_text(text[:m.start()] + f"const AV = '{name}{num}';" + text[m.end():], encoding="utf-8")
    print(f"缓存版本号 {m.group(1)}{m.group(2)} -> {name}{num}")

def main():
    force = "--force" in sys.argv
    limit = 0
    concurrency = CONCURRENCY
    for i, a in enumerate(sys.argv):
        if a == "--concurrency" and i + 1 < len(sys.argv):
            concurrency = int(sys.argv[i + 1])
        if a == "--limit" and i + 1 < len(sys.argv):
            limit = int(sys.argv[i + 1])
    load_key()
    from elevenlabs import ElevenLabs
    client = ElevenLabs()
    OUT.mkdir(parents=True, exist_ok=True)
    words = collect_words()
    items = words + PHRASES
    if limit:
        items = items[:limit]
    chars = sum(len(t) for t in items)
    print(f"voice={VOICE_ID} model={MODEL_ID} words={len(words)} phrases={len(PHRASES)} "
          f"to_process={len(items)} chars≈{chars} -> {OUT}")
    stats = {"ok": 0, "skip": 0, "fail": 0}
    lock = threading.Lock()
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        list(pool.map(lambda t: synth_one(client, t, force, stats, lock), items))
    print(f"DONE ok={stats['ok']} skip={stats['skip']} fail={stats['fail']}"
          + ("  (提前中止)" if FATAL.is_set() else ""))
    if stats['ok'] and not stats['fail'] and not FATAL.is_set():
        bump_version()
    if stats["fail"] or FATAL.is_set():
        sys.exit(2)

if __name__ == "__main__":
    main()
