"""VRS-469 Colab 3-bracket local embedding model shootout.

Runs completely on Google Colab (0 MB downloaded on the operator's metered network).
Evaluates 3 storage brackets against VersAI's real scripture retrieval eval corpus:
  - src/main/retrieval/data/pivot-corpus.json (1,200 WEB/KJV verses)
  - src/main/retrieval/data/queries.json (260 queries: exact, paraphrase, conceptual,
    sermon_phrasing, multi_verse; 240 EN + 20 ES)

Measures per model:
  - Recall@1, Recall@3, Recall@5, MRR (overall + per query class + EN vs ES)
  - Single-query CPU latency (median / p95 ms) — matches real church booth laptops
  - Peak host RAM delta (MB)
  - Approximate quantized int8 ONNX footprint (MB) and prebaked 31,102-verse index size (MB)

Usage in Google Colab (recommended runtime: Python 3, T4 GPU for fast corpus encoding):
  1. Upload this file OR paste into a Colab cell.
  2. Run: !pip install -q sentence-transformers transformers torch numpy psutil
  3. Run: !python vrs469_embedding_shootout.py
  4. Download the generated `vrs469_colab_results.json` and share it back.
"""

from __future__ import annotations

import gc
import json
import os
import statistics
import time
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import psutil
import torch
from sentence_transformers import SentenceTransformer

FULL_PROTESTANT_VERSE_COUNT = 31_102
RAW_BASE = "https://raw.githubusercontent.com/aoaye/versai-electron/main/src/main/retrieval/data"

CANDIDATES: list[dict[str, Any]] = [
    # Bracket 1: Built-in / Standard (~30-50 MB int8 ONNX)
    {
        "id": "bge-small-en-v1.5",
        "bracket": "standard_30_50mb",
        "hf_id": "BAAI/bge-small-en-v1.5",
        "query_prefix": "Represent this sentence for searching relevant passages: ",
        "doc_prefix": "",
        "mrl_dim": None,
        "approx_int8_model_mb": 33,
        "multilingual": False,
        "license": "MIT",
        "trust_remote_code": False,
    },
    {
        "id": "snowflake-arctic-embed-s",
        "bracket": "standard_30_50mb",
        "hf_id": "Snowflake/snowflake-arctic-embed-s",
        "query_prefix": "Represent this sentence for searching relevant passages: ",
        "doc_prefix": "",
        "mrl_dim": None,
        "approx_int8_model_mb": 33,
        "multilingual": False,
        "license": "Apache-2.0",
        "trust_remote_code": False,
    },
    # Bracket 2: Mid-tier (~110-300 MB int8 ONNX, multilingual)
    {
        "id": "snowflake-arctic-embed-m-v2.0",
        "bracket": "mid_110_300mb",
        "hf_id": "Snowflake/snowflake-arctic-embed-m-v2.0",
        "query_prefix": "query: ",
        "doc_prefix": "",
        "mrl_dim": 256,
        "approx_int8_model_mb": 305,
        "multilingual": True,
        "license": "Apache-2.0",
        "trust_remote_code": True,
    },
    {
        "id": "multilingual-e5-small",
        "bracket": "mid_110_300mb",
        "hf_id": "intfloat/multilingual-e5-small",
        "query_prefix": "query: ",
        "doc_prefix": "passage: ",
        "mrl_dim": None,
        "approx_int8_model_mb": 118,
        "multilingual": True,
        "license": "MIT",
        "trust_remote_code": False,
    },
    {
        "id": "embeddinggemma-300m",
        "bracket": "mid_110_300mb",
        "hf_id": "google/embeddinggemma-300m",
        "query_prefix": "task: search result | query: ",
        "doc_prefix": "title: none | text: ",
        "mrl_dim": 512,
        "approx_int8_model_mb": 200,
        "multilingual": True,
        "license": "Gemma",
        "trust_remote_code": False,
    },
    # Bracket 3: High / Ultra (~500-600 MB int8 ONNX, multilingual)
    {
        "id": "qwen3-embedding-0.6b",
        "bracket": "high_500_600mb",
        "hf_id": "Qwen/Qwen3-Embedding-0.6B",
        "query_prefix": "Instruct: Given a spoken sermon excerpt or paraphrase, retrieve the relevant Bible verse\nQuery:",
        "doc_prefix": "",
        "mrl_dim": 512,
        "approx_int8_model_mb": 600,
        "multilingual": True,
        "license": "Apache-2.0",
        "trust_remote_code": False,
    },
    {
        "id": "bge-m3",
        "bracket": "high_500_600mb",
        "hf_id": "BAAI/bge-m3",
        "query_prefix": "",
        "doc_prefix": "",
        "mrl_dim": None,
        "approx_int8_model_mb": 570,
        "multilingual": True,
        "license": "MIT",
        "trust_remote_code": False,
    },
]


def load_json(local_path: Path, raw_name: str) -> Any:
    if local_path.exists():
        return json.loads(local_path.read_text(encoding="utf-8"))
    url = f"{RAW_BASE}/{raw_name}"
    with urllib.request.urlopen(url, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def normalize_rows(mat: np.ndarray, mrl_dim: int | None) -> np.ndarray:
    if mrl_dim is not None and mat.shape[1] > mrl_dim:
        mat = mat[:, :mrl_dim]
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return (mat / norms).astype(np.float32)


def score_rankings(
    sims: np.ndarray,
    verse_ids: list[str],
    queries: list[dict[str, Any]],
) -> dict[str, Any]:
    buckets: dict[str, list[tuple[int, float]]] = {"overall": [], "en": [], "es": []}
    for i, q in enumerate(queries):
        expected = set(q["expected"])
        order = np.argsort(-sims[i])
        rank = 0
        for pos, idx in enumerate(order[:50], start=1):
            if verse_ids[int(idx)] in expected:
                rank = pos
                break
        rr = 1.0 / rank if rank > 0 else 0.0
        rec = (rank, rr)
        buckets["overall"].append(rec)
        lang = q.get("language", "en")
        buckets.setdefault(lang, []).append(rec)
        cls = f"class:{q.get('class', 'unknown')}"
        buckets.setdefault(cls, []).append(rec)

    summary: dict[str, Any] = {}
    for name, items in buckets.items():
        n = len(items)
        if n == 0:
            continue
        summary[name] = {
            "count": n,
            "recall@1": round(sum(1 for r, _ in items if 0 < r <= 1) / n, 4),
            "recall@3": round(sum(1 for r, _ in items if 0 < r <= 3) / n, 4),
            "recall@5": round(sum(1 for r, _ in items if 0 < r <= 5) / n, 4),
            "mrr": round(sum(rr for _, rr in items) / n, 4),
        }
    return summary


def evaluate_candidate(
    spec: dict[str, Any],
    verse_ids: list[str],
    verse_texts: list[str],
    queries: list[dict[str, Any]],
) -> dict[str, Any]:
    proc = psutil.Process(os.getpid())
    ram_before = proc.memory_info().rss / (1024 * 1024)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"\n=== [{spec['bracket']}] {spec['id']} ({spec['hf_id']}) on {device} ===")

    result: dict[str, Any] = {
        "id": spec["id"],
        "bracket": spec["bracket"],
        "hf_id": spec["hf_id"],
        "license": spec["license"],
        "multilingual": spec["multilingual"],
        "approx_int8_model_mb": spec["approx_int8_model_mb"],
    }

    model = None
    model_cpu = None
    try:
        t0 = time.perf_counter()
        model = SentenceTransformer(
            spec["hf_id"],
            device=device,
            trust_remote_code=spec["trust_remote_code"],
        )
        load_s = round(time.perf_counter() - t0, 2)

        doc_inputs = [f"{spec['doc_prefix']}{t}" for t in verse_texts]
        query_inputs = [f"{spec['query_prefix']}{q['query']}" for q in queries]

        t_doc = time.perf_counter()
        doc_emb = model.encode(
            doc_inputs,
            batch_size=64,
            show_progress_bar=False,
            convert_to_numpy=True,
            normalize_embeddings=False,
        )
        doc_s = round(time.perf_counter() - t_doc, 2)

        q_emb = model.encode(
            query_inputs,
            batch_size=64,
            show_progress_bar=False,
            convert_to_numpy=True,
            normalize_embeddings=False,
        )

        mrl_dim = spec["mrl_dim"]
        doc_norm = normalize_rows(doc_emb, mrl_dim)
        q_norm = normalize_rows(q_emb, mrl_dim)
        dim = int(doc_norm.shape[1])

        sims = q_norm @ doc_norm.T
        metrics = score_rankings(sims, verse_ids, queries)

        # Measure true single-query CPU latency (realistic church booth laptop).
        model_cpu = model.to("cpu")
        latencies_ms: list[float] = []
        sample_queries = query_inputs[:25]
        # Warmup
        model_cpu.encode([sample_queries[0]], show_progress_bar=False, convert_to_numpy=True)
        for q_text in sample_queries:
            tq = time.perf_counter()
            model_cpu.encode([q_text], show_progress_bar=False, convert_to_numpy=True)
            latencies_ms.append((time.perf_counter() - tq) * 1000.0)
        latencies_ms.sort()

        ram_after = proc.memory_info().rss / (1024 * 1024)
        index_int8_mb = round((FULL_PROTESTANT_VERSE_COUNT * dim) / (1024 * 1024), 1)

        result.update(
            {
                "status": "ok",
                "dim": dim,
                "load_s": load_s,
                "corpus_encode_s": doc_s,
                "cpu_query_p50_ms": round(statistics.median(latencies_ms), 1),
                "cpu_query_p95_ms": round(latencies_ms[int(len(latencies_ms) * 0.95) - 1], 1),
                "ram_delta_mb": round(max(0.0, ram_after - ram_before), 1),
                "index_int8_mb_est": index_int8_mb,
                "total_bundle_mb_est": round(spec["approx_int8_model_mb"] + index_int8_mb, 1),
                "metrics": metrics,
            }
        )
        print(
            f"  OK dim={dim} | overall R@1={metrics['overall']['recall@1']:.3f} "
            f"R@3={metrics['overall']['recall@3']:.3f} R@5={metrics['overall']['recall@5']:.3f} "
            f"MRR={metrics['overall']['mrr']:.3f} | "
            f"paraphrase R@3={metrics.get('class:paraphrase', {}).get('recall@3', 0):.3f} | "
            f"es R@3={metrics.get('es', {}).get('recall@3', 0):.3f} | "
            f"cpu p50={result['cpu_query_p50_ms']}ms | est={result['total_bundle_mb_est']}MB"
        )
    except Exception as exc:
        msg = str(exc)
        status = "skipped_gated" if "401" in msg or "403" in msg or "gated" in msg.lower() else "error"
        result.update({"status": status, "error": msg[:400]})
        print(f"  {status.upper()}: {msg[:200]}")
    finally:
        model = None
        model_cpu = None
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    return result


def main() -> None:
    repo_data = Path("src/main/retrieval/data")
    corpus = load_json(repo_data / "pivot-corpus.json", "pivot-corpus.json")
    queries = load_json(repo_data / "queries.json", "queries.json")

    verses = corpus["verses"]
    verse_ids = [v["canonicalVerseId"] for v in verses]
    verse_texts = [v["web"] for v in verses]
    print(f"Loaded {len(verses)} verses and {len(queries)} queries.")

    results = {
        "ticket": "VRS-469",
        "device_encode": "cuda" if torch.cuda.is_available() else "cpu",
        "verse_count": len(verses),
        "query_count": len(queries),
        "candidates": [evaluate_candidate(spec, verse_ids, verse_texts, queries) for spec in CANDIDATES],
    }

    out = Path("vrs469_colab_results.json")
    out.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"\nSaved results to {out.resolve()}")


if __name__ == "__main__":
    main()
