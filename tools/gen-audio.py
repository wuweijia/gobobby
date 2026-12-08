#!/usr/bin/env python3
# 从 index.html 抽取全部单词 + 固定短语，用 Edge TTS 生成美式发音 mp3 到 audio/us/
# 用法: /tmp/edge-tts-venv/bin/python tools/gen-audio.py [--force] [--concurrency N]
# 可断点续跑：已存在的 mp3 默认跳过（--force 覆盖重生成）
import asyncio, os, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
OUT  = ROOT / "audio" / "us"
VOICE = "en-US-AriaNeural"          # 标准美式女声，吐字清晰，适合儿童启蒙
# 个别词需要更清楚的咬字：Aria 把 butter 的 t 读成闪音（像 budder），换 Emma 保留清晰 t
VOICE_OVERRIDES = {
    "butter": "en-US-EmmaNeural",
}
CONCURRENCY = 6

def voice_for(text: str) -> str:
    return VOICE_OVERRIDES.get(text.strip().lower(), VOICE)

# 固定短语（与游戏内 Speech.say 文本保持一致）
PHRASES = [
    "Great job!", "Oh no! Try again!", "Oops, try again!", "Ouch!",
    "Golden beam unlocked!", "Awesome!", "Level clear!", "You did it!",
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

async def synth_one(text: str, sem, force, stats):
    k = slug(text)
    if not k:
        return
    path = OUT / f"{k}.mp3"
    if path.exists() and path.stat().st_size > 500 and not force:
        stats["skip"] += 1
        return
    import edge_tts
    async with sem:
        for attempt in range(3):
            try:
                tmp = path.with_suffix(".part")
                await edge_tts.Communicate(text, voice_for(text)).save(str(tmp))
                if tmp.stat().st_size < 200:
                    raise RuntimeError("too small")
                tmp.replace(path)
                stats["ok"] += 1
                return
            except Exception as e:
                if attempt == 2:
                    stats["fail"] += 1
                    print(f"FAIL {text!r} -> {k}: {e}", file=sys.stderr)
                else:
                    await asyncio.sleep(0.6 * (attempt + 1))

async def main():
    force = "--force" in sys.argv
    for i, a in enumerate(sys.argv):
        if a == "--concurrency" and i + 1 < len(sys.argv):
            globals()["CONCURRENCY"] = int(sys.argv[i + 1])
    OUT.mkdir(parents=True, exist_ok=True)
    words = collect_words()
    items = words + PHRASES
    print(f"voice={VOICE}  words={len(words)}  phrases={len(PHRASES)}  total={len(items)}  -> {OUT}")
    sem = asyncio.Semaphore(CONCURRENCY)
    stats = {"ok": 0, "skip": 0, "fail": 0}
    await asyncio.gather(*(synth_one(t, sem, force, stats) for t in items))
    print(f"DONE ok={stats['ok']} skip={stats['skip']} fail={stats['fail']}")
    if stats["fail"]:
        sys.exit(2)

if __name__ == "__main__":
    asyncio.run(main())
