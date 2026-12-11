"""Rebuild six local evaluation excerpts. Requires requests, beautifulsoup4 and ffmpeg."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import requests
from bs4 import BeautifulSoup


def fetch_audio(source, path):
    if not path.exists():
        with tempfile.TemporaryDirectory(dir=path.parent) as temp:
            partial = Path(temp) / "download"
            with requests.get(source["audioUrl"], stream=True, timeout=60) as response:
                response.raise_for_status()
                with partial.open("wb") as file:
                    for block in response.iter_content(128 * 1024):
                        file.write(block)
            with partial.open("rb") as file:
                if hashlib.file_digest(file, "sha256").hexdigest() != source["sha256"]:
                    raise ValueError(f"Unexpected audio for {path.name}")
            partial.rename(path)
    else:
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != source["sha256"]:
                raise ValueError(f"Unexpected audio for {path.name}")


def prepare(directory):
    directory.mkdir(parents=True, exist_ok=True)
    records = []
    sources = json.loads(Path(__file__).with_name("loveworld-sources.json").read_text())
    for source in sources:
        slug = source["slug"]
        audio = directory / (slug + ".mp3")
        fetch_audio(source, audio)
        response = requests.get(source["url"], timeout=30)
        response.raise_for_status()
        doc = BeautifulSoup(response.content, "html.parser")
        tags = doc.select("article .lyrics-scroll > p")
        if slug == "glorious-in-all-your-ways":
            # Use the expanded sheet after the compact transcription.
            start = next(i for i, t in enumerate(tags) if t.get_text(strip=True).lower() == "verse")
            tags = tags[start:]
        blocks = [
            [line.strip() for line in tag.get_text("\n").splitlines() if line.strip()]
            for tag in tags if "whitespace-pre-line" in tag.get("class", [])
        ]
        if slug == "god-of-love" and blocks[:len(blocks)//2] == blocks[len(blocks)//2:]:
            blocks = blocks[:len(blocks)//2]
        pages = []
        for lines in blocks:
            offset = 0
            while offset < len(lines):
                count = 2 if len(lines) - offset in (2, 4) else 3
                pages.append(lines[offset:offset + count])
                offset += count
        deck = "\n\n".join("\n".join(page) for page in pages) + "\n"
        if hashlib.sha256(deck.encode()).hexdigest() != source["deckSha256"]:
            raise ValueError(f"Lyric sheet or pagination changed for {slug}")
        (directory / (slug + ".slides.txt")).write_text(deck)
        arrangement = [
            dict(kind="lyric", occurrence="V1", slide=f"{slug}-p{i:02}", referenceText=line)
            for i, page in enumerate(pages, 1) for line in page
        ]
        for start in [0, int(source["duration"] // 2)]:
            name = f"{slug}-{start}s.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", audio, "-ss", str(start),
                            "-t", "45", "-ar", "16000", "-ac", "1", directory / name], check=True)
            records.append(dict(audio=name, title=source["title"], startSec=start,
                                durationMs=45000, arrangement=arrangement, spans=[]))
    (directory / "labels.draft.json").write_text(json.dumps(dict(recordings=records), indent=2))


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
