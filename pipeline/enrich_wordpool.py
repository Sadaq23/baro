import asyncio, csv, gzip, hashlib, json, random, shutil, subprocess, sys
from pathlib import Path
import edge_tts

VOICE_EN = "en-US-AndrewNeural"
SEM = asyncio.Semaphore(2)

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
AUDIO_DIR = BASE_DIR / "output" / "word_audio"
STATIC_DIR = ROOT_DIR / "static"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)
(STATIC_DIR / "audio").mkdir(parents=True, exist_ok=True)
(STATIC_DIR / "data").mkdir(parents=True, exist_ok=True)

CATEGORIES = ["work", "clinic", "errands", "home", "time", "people", "general"]
CAT_SVG = {
    "work": "svg/opt_work.svg",
    "clinic": "svg/opt_pharmacy.svg",
    "errands": "svg/opt_bus.svg",
    "home": "svg/opt_home.svg",
    "time": "svg/opt_clock.svg",
    "people": "svg/opt_chat.svg",
    "general": "svg/opt_form.svg",
}

def word_hash(text: str) -> str:
    h = hashlib.sha256(f"word:{VOICE_EN}:{text.lower().strip()}".encode("utf-8")).hexdigest()[:12]
    return f"w_{h}.mp3"

def trap_mask(word_en: str) -> int:
    w = word_en.lower()
    mask = 0
    if "p" in w: mask |= 1   # P_B
    if "v" in w: mask |= 2   # V_F
    if "th" in w: mask |= 4  # TH
    return mask

async def synth_word_16k(text: str, out_path: Path, retries: int = 3) -> None:
    if out_path.exists() and out_path.stat().st_size > 400:
        return
    tmp = out_path.with_suffix(".tmp.mp3")
    for attempt in range(1, retries + 1):
        async with SEM:
            await asyncio.sleep(random.uniform(0.35, 0.75))
            try:
                comm = edge_tts.Communicate(text, VOICE_EN)
                buf = bytearray()
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        buf.extend(chunk["data"])
                if len(buf) < 400:
                    raise RuntimeError("Empty audio")
                tmp.write_bytes(buf)
                if shutil.which("ffmpeg"):
                    subprocess.run(
                        ["ffmpeg", "-y", "-i", str(tmp), "-ac", "1", "-ar", "16000",
                         "-b:a", "16k", "-af", "loudnorm", str(out_path)],
                        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
                    )
                    tmp.unlink(missing_ok=True)
                else:
                    tmp.replace(out_path)
                return
            except Exception as e:
                tmp.unlink(missing_ok=True)
                if attempt == retries:
                    raise RuntimeError(f"Failed word '{text}': {e}")
                await asyncio.sleep(2 ** attempt)

async def main(csv_path: str):
    rows = []
    seen = set()
    with open(csv_path, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            en = (row.get("wordEn") or "").strip()
            so = (row.get("wordSo") or "").strip()
            if not en or not so or en.lower() in seen:
                continue
            seen.add(en.lower())
            cat = (row.get("category") or "general").strip().lower()
            if cat not in CATEGORIES:
                cat = "general"
            ex_en = (row.get("exampleEn") or "").strip()
            ex_so = (row.get("exampleSo") or "").strip()
            rows.append((en, so, cat, ex_en, ex_so))

    tasks = []
    packed_words = []
    total_audio_bytes = 0

    for en, so, cat, ex_en, ex_so in rows:
        wid = "wp_" + hashlib.sha1(en.lower().encode("utf-8")).hexdigest()[:8]
        mp3 = word_hash(en)
        tasks.append(synth_word_16k(en, AUDIO_DIR / mp3))
        ex = [ex_en, ex_so] if (ex_en and ex_so) else None
        packed_words.append([wid, en, so, CATEGORIES.index(cat), trap_mask(en), mp3, ex])

    await asyncio.gather(*tasks)

    for w in packed_words:
        mp3 = w[5]
        src = AUDIO_DIR / mp3
        assert src.exists() and src.stat().st_size > 400, f"Missing word audio: {mp3}"
        total_audio_bytes += src.stat().st_size
        shutil.copy2(src, STATIC_DIR / "audio" / mp3)

    bundle = {
        "v": 1,
        "cats": CATEGORIES,
        "catSvg": [CAT_SVG[c] for c in CATEGORIES],
        "words": packed_words
    }
    raw_json = json.dumps(bundle, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    gz_bytes = gzip.compress(raw_json, compresslevel=9)
    out_hdp = STATIC_DIR / "data" / "word_pool.hdp"
    out_hdp.write_bytes(gz_bytes)

    print(f"SUCCESS: {len(packed_words)} words packed!")
    print(f"Compressed Word Pool (.hdp): {len(gz_bytes)/1024:.1f} KB (from {len(raw_json)/1024:.1f} KB raw)")
    print(f"Total 16kbps Word Audio: {total_audio_bytes/1024:.1f} KB")

if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else str(BASE_DIR / "raw_input/word_pool.csv")
    asyncio.run(main(target))
