"""Prepare cold-start development clips with the publisher's synchronized lyric display."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import wave
from urllib.request import urlopen

base = "https://church.douglasyates.rocks"
sources = [
    ("praise-the-lord-all-you-nations", "07350476", "ad17050fa52624395b76b9e2dd85d7c7b76d4d55e83cbb61592ca9bed454d39a",
     "62d4f246b9822012932e3b69e6afc04e3e8c7885dbd7cf1c0d43ef298d6ba40f", [0, 115]),
    ("the-lord-is-my-keeper", "db7a0aa7", "bea73f81b640fc7ce9a9d3c0dbe6d256b90d493193bd149fd775a759ec85479b",
     "5a29083689bccdec62e0ca9a000469828a2541c91d4ce9ac13fe0a774680684b", [0, 120]),
]


def fetch(path, url, digest):
    data = path.read_bytes() if path.exists() else urlopen(url, timeout=60).read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected source revision for {url}")
    if not path.exists():
        path.write_bytes(data)


def prepare(directory):
    directory.mkdir(parents=True, exist_ok=True)
    records = []
    for slug, version, audio_hash, lyric_hash, starts in sources:
        audio = directory / f"{slug}.mp4"
        reference = directory / f"{slug}.json"
        fetch(audio, f"{base}/audio/{slug}-440.mp4?v={version}", audio_hash)
        fetch(reference, f"{base}/lyrics/{slug}.json", lyric_hash)
        duration = float(subprocess.check_output([
            "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audio
        ])) * 1000
        data = json.loads(reference.read_text())
        lines = []
        for number, (section, texts) in enumerate(data["sections"], 1):
            occurrence = ("C" if section.lower() == "chorus" else "V") + str(number)
            for i, text in enumerate(texts):
                lines.append(dict(kind="lyric", occurrence=occurrence, referenceText=text,
                                  slide=f"{occurrence}-slide-{i // 2 + 1}"))
        timings = data["m"]
        if [i for _, i in timings] != list(range(len(lines))):
            raise ValueError("Incomplete publisher timing map")
        bounds = [round(t * duration) for t, _ in timings] + [round(data["v"][1] * duration)]
        if any(a >= b for a, b in zip(bounds, bounds[1:])):
            raise ValueError("Non-monotonic publisher timing")
        spans = [dict(kind="instrumental", startMs=0, endMs=round(data["v"][0] * duration))]
        spans += [dict(line, startMs=a, endMs=b) for line, a, b in zip(lines, bounds, bounds[1:])]
        for offset in starts:
            name = f"{slug}-{offset}s.wav"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", audio, "-ss", str(offset),
                            "-t", "40", "-ac", "1", "-ar", "16000", directory / name], check=True)
            samples = []
            for span in spans:
                a = max(0, span["startMs"] - offset * 1000)
                b = min(40000, span["endMs"] - offset * 1000)
                if a < b:
                    samples.append(dict(span, startMs=a, endMs=b,
                                        clipped=span["startMs"] < offset * 1000 or
                                        span["endMs"] > (offset + 40) * 1000))
            records.append(dict(audio=name, title=slug.replace("-", " ").title(), durationMs=40000,
                                arrangement=lines, spans=samples))
    # Splice two excerpts from the same master. The second begins mid-song while
    # the coordinator still holds position from the first. Keep the full deck.
    skips = directory / "skips"
    skips.mkdir(exist_ok=True)
    transitions = []
    for first, later in zip(records[::2], records[1::2]):
        name = first["audio"].replace("-0s.wav", "-skip.wav")
        with wave.open(str(skips / name), "wb") as target:
            target.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            for clip in [first, later]:
                with wave.open(str(directory / clip["audio"])) as source:
                    target.writeframes(source.readframes(source.getnframes()))
        offset = first["durationMs"]
        spans = first["spans"] + [
            dict(span, startMs=span["startMs"] + offset, endMs=span["endMs"] + offset)
            for span in later["spans"]
        ]
        transitions.append(dict(first, audio=name, jumpMs=offset, durationMs=offset + later["durationMs"], spans=spans))
    (skips / "labels.draft.json").write_text(json.dumps(dict(recordings=transitions), indent=2))
    (directory / "labels.draft.json").write_text(json.dumps(dict(recordings=records), indent=2))


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
