"""Write a self-contained offline review page beside the prepared LoveWorld clips."""
import base64
import hashlib
import json
from pathlib import Path
import sys

here = Path(__file__).parent
directory = Path(sys.argv[1])
sources = json.loads((here / "loveworld-sources.json").read_text())
draft = json.loads((here / "loveworld-review.draft.json").read_text())
clips = []
for item in draft:
    audio = item["audio"]
    source = next(s for s in sources if audio.startswith(s["slug"] + "-"))
    deck = (directory / (source["slug"] + ".slides.txt")).read_bytes()
    if hashlib.sha256(deck).hexdigest() != source["deckSha256"]:
        raise ValueError(f"Unexpected deck for {audio}")
    clips.append(dict(**item, title=source["title"], sourceUrl=source["url"],
                      offset=int(audio.rsplit("-", 1)[1][:-5]),
                      pages=deck.decode().strip().split("\n\n"),
                      wav=base64.b64encode((directory / audio).read_bytes()).decode()))
template = (here / "reviewLoveworld.html").read_text()
payload = json.dumps(clips, ensure_ascii=False).replace("<", "\\u003c")
marker = "/*CLIP_DATA*/ []"
if template.count(marker) != 1:
    raise ValueError("Missing clip data marker")
(directory / "Review LoveWorld.html").write_text(template.replace(marker, payload))
