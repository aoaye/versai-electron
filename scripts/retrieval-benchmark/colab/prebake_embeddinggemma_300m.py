"""Pre-bake accurate-embeddinggemma-300m 512d MRL int8 VRSI matrix on Colab T4 GPU.

Usage in Google Colab (Runtime -> Python 3 + T4 GPU):
  1. Add HF_TOKEN in Colab Secrets (after accepting google/embeddinggemma-300m license).
  2. !pip install -q sentence-transformers torch numpy
  3. !python prebake_embeddinggemma_300m.py
  4. Download `accurate-embeddinggemma-300m-web-512-int8.bin` (~15.2 MB).
"""

from __future__ import annotations

import hashlib
import json
import struct
import time
import urllib.request
from pathlib import Path

import numpy as np
import torch
from sentence_transformers import SentenceTransformer

ROOT_RAW = "https://raw.githubusercontent.com/aoaye/versai-electron/main/src/db/data/canonical-verses.json"
WEB_RAW = "https://raw.githubusercontent.com/TehShrike/world-english-bible/master/json"
MODEL_ID = "google/embeddinggemma-300m"
DOC_PREFIX = "title: none | text: "
OUT_NAME = "accurate-embeddinggemma-300m-web-512-int8.bin"
DIMENSION = 512
HEADER_BYTES = 64
FORMAT_VERSION = 1
DTYPE_INT8 = 1
INT8_SCALE = 127
BATCH_SIZE = 128

BOOK_MAP = {
    "GEN": "genesis", "EXO": "exodus", "LEV": "leviticus", "NUM": "numbers", "DEU": "deuteronomy",
    "JOS": "joshua", "JDG": "judges", "RUT": "ruth", "1SA": "1samuel", "2SA": "2samuel",
    "1KI": "1kings", "2KI": "2kings", "1CH": "1chronicles", "2CH": "2chronicles", "EZR": "ezra",
    "NEH": "nehemiah", "EST": "esther", "JOB": "job", "PSA": "psalms", "PRO": "proverbs",
    "ECC": "ecclesiastes", "SNG": "songofsolomon", "ISA": "isaiah", "JER": "jeremiah",
    "LAM": "lamentations", "EZK": "ezekiel", "DAN": "daniel", "HOS": "hosea", "JOL": "joel",
    "AMO": "amos", "OBD": "obadiah", "JON": "jonah", "MIC": "micah", "NAH": "nahum",
    "HAB": "habakkuk", "ZEP": "zephaniah", "HAG": "haggai", "ZEC": "zechariah", "MAL": "malachi",
    "MAT": "matthew", "MRK": "mark", "LUK": "luke", "JHN": "john", "ACT": "acts", "ROM": "romans",
    "1CO": "1corinthians", "2CO": "2corinthians", "GAL": "galatians", "EPH": "ephesians",
    "PHP": "philippians", "COL": "colossians", "1TH": "1thessalonians", "2TH": "2thessalonians",
    "1TI": "1timothy", "2TI": "2timothy", "TIT": "titus", "PHM": "philemon", "HEB": "hebrews",
    "JAS": "james", "1PE": "1peter", "2PE": "2peter", "1JN": "1john", "2JN": "2john",
    "3JN": "3john", "JUD": "jude", "REV": "revelation",
}


def fetch_json(url: str):
    with urllib.request.urlopen(url, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    canonical = sorted(fetch_json(ROOT_RAW), key=lambda v: v["ordinal"])
    book_ids = sorted({v["bookId"] for v in canonical})
    text_by_id: dict[str, str] = {}
    for book_id in book_ids:
        entries = fetch_json(f"{WEB_RAW}/{BOOK_MAP[book_id]}.json")
        for entry in entries:
            if entry.get("type") not in ("paragraph text", "line text"):
                continue
            chunk = str(entry.get("value") or "").strip()
            if not chunk:
                continue
            key = f"{book_id}.{entry['chapterNumber']}.{entry['verseNumber']}"
            text_by_id[key] = f"{text_by_id[key]} {chunk}" if key in text_by_id else chunk

    texts = [f"{DOC_PREFIX}{text_by_id[v['id']]}" if v["id"] in text_by_id else " " for v in canonical]
    print(f"Loaded {len(texts)} canonical verses ({len(text_by_id)} matched WEB).")

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loading {MODEL_ID} on {device}...")
    model = SentenceTransformer(MODEL_ID, device=device)

    t0 = time.perf_counter()
    emb = model.encode(texts, batch_size=BATCH_SIZE, show_progress_bar=True, convert_to_numpy=True)
    emb = emb[:, :DIMENSION].astype(np.float32)
    norms = np.linalg.norm(emb, axis=1, keepdims=True)
    emb = emb / np.where(norms == 0, 1.0, norms)
    quant = np.clip(np.rint(emb * INT8_SCALE), -INT8_SCALE, INT8_SCALE).astype(np.int8)

    header = bytearray(HEADER_BYTES)
    header[0:4] = b"VRSI"
    struct.pack_into("<IBBHI", header, 4, FORMAT_VERSION, DTYPE_INT8, 0, DIMENSION, len(canonical))
    struct.pack_into("<f", header, 16, float(INT8_SCALE))

    payload = bytes(header) + quant.tobytes()
    out_path = Path(OUT_NAME)
    out_path.write_bytes(payload)
    sha256 = hashlib.sha256(payload).hexdigest()
    print(f"\nDone in {time.perf_counter() - t0:.1f}s")
    print(f"Artifact: {out_path.resolve()}")
    print(f"rawByteCount: {len(payload)}")
    print(f"rawSha256: {sha256}")


if __name__ == "__main__":
    main()
