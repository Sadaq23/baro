import asyncio, random, shutil, subprocess, time
from pathlib import Path
import edge_tts

VOICE = "so-SO-MuuseNeural"
SEM = asyncio.Semaphore(2)
OUT_DIR = Path(__file__).resolve().parent / "test_100_out"
OUT_DIR.mkdir(parents=True, exist_ok=True)

TEMPLATES = [
    "Ma iga caawin kartaa {n}?",
    "Waxaan raadinayaa {n}.",
    "Meeqa ayuu joogaa {n}?",
    "Xaggee laga helaa {n}?",
    "Waxaan u baahanahay {n} maanta.",
    "Fadlan i tus {n}.",
    "Goorma ayuu imaanayaa {n}?",
    "Miyaan qaadan karaa {n}?",
    "Waa muhiim {n} shaqada.",
    "Mahadsanid, waan helay {n}."
]
NOUNS = [
    "foomkan", "baska", "shaqada", "daawooyinka", "takhtarka",
    "dukaanka", "tigidhka", "buuggan", "furaha", "taleefanka"
]
SENTENCES = [t.format(n=n) for t in TEMPLATES for n in NOUNS]  # 10 x 10 = 100

stats = {"ok": 0, "fail": 0, "retries": 0}

async def synth_one(idx: int, text: str):
    out_file = OUT_DIR / f"clip_{idx:03d}.mp3"
    if out_file.exists() and out_file.stat().st_size > 1000:
        stats["ok"] += 1
        return

    tmp_file = out_file.with_suffix(".tmp.mp3")
    for attempt in range(1, 4):
        async with SEM:
            await asyncio.sleep(random.uniform(0.5, 1.0))
            try:
                comm = edge_tts.Communicate(text, VOICE)
                buf = bytearray()
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        buf.extend(chunk["data"])

                if len(buf) < 1000:
                    raise RuntimeError("0-byte or truncated audio")

                tmp_file.write_bytes(buf)
                if shutil.which("ffmpeg"):
                    subprocess.run(
                        ["ffmpeg", "-y", "-i", str(tmp_file), "-ac", "1", "-ar", "24000",
                         "-b:a", "48k", str(out_file)],
                        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
                    )
                    tmp_file.unlink(missing_ok=True)
                else:
                    tmp_file.replace(out_file)

                stats["ok"] += 1
                kb = out_file.stat().st_size / 1024
                print(f"[{idx+1:03d}/100] OK ({kb:.1f} KB) - {text}")
                return
            except Exception as e:
                tmp_file.unlink(missing_ok=True)
                stats["retries"] += 1
                print(f"[{idx+1:03d}/100] Retry {attempt}/3 ({e})")
                await asyncio.sleep(2 ** attempt)

    stats["fail"] += 1
    print(f"[{idx+1:03d}/100] FAILED permanently")

async def main():
    start = time.time()
    print(f"Starting 100-clip benchmark with {VOICE} (Semaphore=2)...")
    await asyncio.gather(*(synth_one(i, s) for i, s in enumerate(SENTENCES)))
    elapsed = time.time() - start

    total_bytes = sum(f.stat().st_size for f in OUT_DIR.glob("clip_*.mp3"))
    print("\n--- BENCHMARK RESULT ---")
    print(f"Success: {stats['ok']}/100 | Failed: {stats['fail']} | Retries: {stats['retries']}")
    print(f"Elapsed: {elapsed:.1f}s (Est. for 1,000 clips: {(elapsed * 10) / 60:.1f} mins)")
    print(f"Disk size (100 clips): {total_bytes / (1024*1024):.2f} MB (Est. 1,000 clips: {(total_bytes * 10) / (1024*1024):.1f} MB)")

if __name__ == "__main__":
    asyncio.run(main())
