import argparse, asyncio, hashlib, json, random, shutil, subprocess
from pathlib import Path
import edge_tts
from schema import LessonPack

VOICE_EN = "en-US-AndrewNeural"
VOICE_PARTNER = "en-US-JennyNeural"
VOICE_SO = "so-SO-MuuseNeural"
SEM = asyncio.Semaphore(2)

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
OUT_DIR = BASE_DIR / "output"
AUDIO_DIR = OUT_DIR / "audio"
STATIC_DIR = ROOT_DIR / "static"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)
(STATIC_DIR / "data").mkdir(parents=True, exist_ok=True)
(STATIC_DIR / "audio").mkdir(parents=True, exist_ok=True)

def content_hash(text: str, voice: str) -> str:
    h = hashlib.sha256(f"{voice}:{text.strip()}".encode("utf-8")).hexdigest()[:12]
    return f"{h}.mp3"

async def synth_safe(text: str, voice: str, out_path: Path, retries: int = 3) -> None:
    if out_path.exists() and out_path.stat().st_size > 600:
        return
    tmp_path = out_path.with_suffix(".tmp.mp3")
    for attempt in range(1, retries + 1):
        async with SEM:
            await asyncio.sleep(random.uniform(0.4, 0.85))
            try:
                communicate = edge_tts.Communicate(text, voice)
                audio_bytes = bytearray()
                async for chunk in communicate.stream():
                    if chunk["type"] == "audio":
                        audio_bytes.extend(chunk["data"])
                if len(audio_bytes) < 600:
                    raise RuntimeError("Empty audio")
                tmp_path.write_bytes(audio_bytes)
                if shutil.which("ffmpeg"):
                    subprocess.run(
                        ["ffmpeg", "-y", "-i", str(tmp_path), "-ac", "1", "-ar", "16000",
                         "-b:a", "20k", "-af", "loudnorm", str(out_path)],
                        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
                    )
                    tmp_path.unlink(missing_ok=True)
                else:
                    tmp_path.replace(out_path)
                return
            except Exception as e:
                tmp_path.unlink(missing_ok=True)
                if attempt == retries:
                    raise RuntimeError(f"Failed TTS for '{text}': {e}")
                await asyncio.sleep(2 ** attempt)

async def main(input_json_path: str, with_somali: bool):
    raw = json.loads(Path(input_json_path).read_text(encoding="utf-8"))
    pack = LessonPack(**raw)

    missing_svgs = set()
    for frame in pack.frames:
        if not (STATIC_DIR / frame.sceneSvg).exists(): missing_svgs.add(frame.sceneSvg)
        for slot in frame.slots:
            if not (STATIC_DIR / slot.svgAsset).exists(): missing_svgs.add(slot.svgAsset)
    for dlg in pack.dialogues:
        if not (STATIC_DIR / dlg.sceneSvg).exists(): missing_svgs.add(dlg.sceneSvg)
        if not (STATIC_DIR / dlg.avatarSvg).exists(): missing_svgs.add(dlg.avatarSvg)
    for st in pack.starters:
        if not (STATIC_DIR / st.svgAsset).exists(): missing_svgs.add(st.svgAsset)
    if missing_svgs:
        raise FileNotFoundError(f"Missing SVGs in static/: {sorted(missing_svgs)}")

    tasks = []
    used_hashes = set()

    for frame in pack.frames:
        for slot in frame.slots:
            en_file = content_hash(slot.fullSentenceEn, VOICE_EN)
            slot.audioEnHash = en_file
            used_hashes.add(en_file)
            tasks.append(synth_safe(slot.fullSentenceEn, VOICE_EN, AUDIO_DIR / en_file))
            if with_somali:
                so_file = content_hash(slot.fullSentenceSo, VOICE_SO)
                slot.audioSoHash = so_file
                used_hashes.add(so_file)
                tasks.append(synth_safe(slot.fullSentenceSo, VOICE_SO, AUDIO_DIR / so_file))
            else:
                slot.audioSoHash = None

    for dlg in pack.dialogues:
        close_file = content_hash(dlg.closingEn, VOICE_PARTNER)
        dlg.closingAudioEnHash = close_file
        used_hashes.add(close_file)
        tasks.append(synth_safe(dlg.closingEn, VOICE_PARTNER, AUDIO_DIR / close_file))
        for turn in dlg.turns:
            p_file = content_hash(turn.partnerEn, VOICE_PARTNER)
            turn.audioEnHash = p_file
            used_hashes.add(p_file)
            tasks.append(synth_safe(turn.partnerEn, VOICE_PARTNER, AUDIO_DIR / p_file))
            for opt in turn.options:
                o_file = content_hash(opt.textEn, VOICE_EN)
                opt.audioEnHash = o_file
                used_hashes.add(o_file)
                tasks.append(synth_safe(opt.textEn, VOICE_EN, AUDIO_DIR / o_file))

    for st in pack.starters:
        en_file = content_hash(st.phraseEn, VOICE_EN)
        so_file = content_hash(st.tipSo, VOICE_SO)
        st.audioEnHash = en_file
        st.audioSoHash = so_file
        used_hashes.update([en_file, so_file])
        tasks.append(synth_safe(st.phraseEn, VOICE_EN, AUDIO_DIR / en_file))
        tasks.append(synth_safe(st.tipSo, VOICE_SO, AUDIO_DIR / so_file))

    for street in pack.streets:
        en_file = content_hash(street.exampleEn, VOICE_PARTNER)
        street.audioBookHash = en_file
        used_hashes.add(en_file)
        tasks.append(synth_safe(street.exampleEn, VOICE_PARTNER, AUDIO_DIR / en_file))

    await asyncio.gather(*tasks)

    final_name = f"{pack.packId}_v{pack.version}.json"
    (OUT_DIR / final_name).write_text(pack.model_dump_json(indent=2), encoding="utf-8")
    (STATIC_DIR / "data" / final_name).write_text(pack.model_dump_json(), encoding="utf-8")

    total_bytes = 0
    for fname in used_hashes:
        src_mp3 = AUDIO_DIR / fname
        assert src_mp3.exists() and src_mp3.stat().st_size > 600, f"Corrupt audio: {fname}"
        total_bytes += src_mp3.stat().st_size
        shutil.copy2(src_mp3, STATIC_DIR / "audio" / fname)

    size_kb = max(1, round(total_bytes / 1024))
    index_file = STATIC_DIR / "data" / "packs_index.json"
    idx = json.loads(index_file.read_text()) if index_file.exists() else {}
    idx[pack.packId] = {
        "packId": pack.packId,
        "version": pack.version,
        "level": pack.level,
        "kind": pack.kind,
        "file": final_name,
        "titleEn": pack.titleEn,
        "titleSo": pack.titleSo,
        "sizeKb": size_kb
    }
    index_file.write_text(json.dumps(idx, indent=2), encoding="utf-8")
    print(f"SUCCESS: {final_name} | Clips: {len(used_hashes)} | Total Audio: {size_kb} KB")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("input_json", nargs="?", default=str(BASE_DIR / "raw_input/pack_survival_01.json"))
    parser.add_argument("--with-somali", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.input_json, args.with_somali))
