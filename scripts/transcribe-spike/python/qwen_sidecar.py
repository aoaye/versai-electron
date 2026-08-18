#!/usr/bin/env python3
"""Persistent Qwen3-ASR 0.6B sidecar for the VRS-134 spike.

JSONL on stdin/stdout. Loads the official Transformers/PyTorch weights once.
Not imported by the Electron app.
"""

from __future__ import annotations

import json
import os
import sys
import time
import traceback


_real_stdout = sys.stdout
sys.stdout = sys.stderr


def reply(payload: dict) -> None:
    _real_stdout.write(json.dumps(payload) + "\n")
    _real_stdout.flush()


def fail(error: str, **extra: object) -> None:
    payload = {"ok": False, "error": error}
    payload.update(extra)
    reply(payload)


class Engine:
    def __init__(self) -> None:
        self.processor = None
        self.model = None
        self.device = "cpu"
        self.provenance = "none"
        self.model_bytes = 0
        self.packaged = 0
        self.qwen_asr = None

    def load(self, model_id: str) -> dict:
        t0 = time.perf_counter()
        try:
            import torch
        except ImportError as exc:
            raise RuntimeError(
                "no module named torch. Install under scripts/transcribe-spike/.venv "
                "with python/requirements-qwen.txt"
            ) from exc

        venv = os.environ.get("VIRTUAL_ENV") or ""
        self.packaged = _dir_bytes(venv) if venv else 0

        try:
            from transformers import AutoModelForMultimodalLM, AutoProcessor

            self.processor = AutoProcessor.from_pretrained(model_id)
            dtype = torch.float32
            self.model = AutoModelForMultimodalLM.from_pretrained(
                model_id,
                dtype=dtype,
                device_map="cpu",
            )
            self.model.eval()
            self.device = str(getattr(self.model, "device", "cpu"))
            self.provenance = f"official-transformers:{model_id}"
        except Exception as transformers_err:
            try:
                from qwen_asr import Qwen3ASRModel

                self.qwen_asr = Qwen3ASRModel.from_pretrained(
                    model_id.replace("-hf", "") if model_id.endswith("-hf") else model_id,
                    dtype=torch.float32,
                    device_map="cpu",
                    max_new_tokens=64,
                )
                self.device = "cpu"
                self.provenance = f"qwen-asr-package:{model_id}"
            except Exception as qwen_err:
                raise RuntimeError(
                    f"transformers load failed ({transformers_err}); "
                    f"qwen_asr load failed ({qwen_err})"
                ) from qwen_err

        self.model_bytes = _hub_bytes(model_id)
        load_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "ok": True,
            "event": "loaded",
            "loadMs": load_ms,
            "device": self.device,
            "provenance": self.provenance,
            "modelBytes": self.model_bytes,
            "packagedRuntimeBytes": self.packaged,
        }

    def transcribe(self, wav_path: str, context: str) -> str:
        t0 = time.perf_counter()
        import soundfile as sf

        audio, _sr = sf.read(wav_path, dtype="float32")
        if self.qwen_asr is not None:
            kwargs = {"audio": audio, "language": "English"}
            if context:
                kwargs["context"] = context
            results = self.qwen_asr.transcribe(**kwargs)
            text = results[0].text if results else ""
            print(f"qwen_asr decodeMs={int((time.perf_counter()-t0)*1000)} textLen={len(text or '')}", file=sys.stderr)
            return (text or "").strip()

        assert self.processor is not None and self.model is not None
        kwargs: dict = {"audio": audio, "language": "English"}
        if context:
            kwargs["prompt"] = context
        inputs = self.processor.apply_transcription_request(**kwargs)
        inputs = inputs.to(self.model.device, self.model.dtype)
        output_ids = self.model.generate(**inputs, max_new_tokens=256)
        prompt_len = int(inputs["input_ids"].shape[1])
        generated = output_ids[:, prompt_len:]
        try:
            text = self.processor.decode(generated, return_format="transcription_only")[0]
        except TypeError:
            text = self.processor.decode(generated)[0]
        print(
            f"transformers decodeMs={int((time.perf_counter()-t0)*1000)} promptLen={prompt_len} genLen={int(generated.shape[1])} textLen={len(text or '')}",
            file=sys.stderr,
        )
        return (text or "").strip()


def _dir_bytes(path: str) -> int:
    total = 0
    if not path or not os.path.isdir(path):
        return 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += os.path.getsize(os.path.join(root, name))
            except OSError:
                pass
    return total


def _hub_bytes(model_id: str) -> int:
    home = os.path.expanduser("~")
    safe = model_id.replace("/", "--")
    return _dir_bytes(os.path.join(home, ".cache/huggingface/hub", f"models--{safe}"))


def main() -> None:
    engine = Engine()
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError as exc:
            fail(f"invalid json: {exc}")
            continue
        cmd = msg.get("cmd")
        try:
            if cmd == "load":
                reply(engine.load(str(msg.get("modelId") or "Qwen/Qwen3-ASR-0.6B-hf")))
            elif cmd == "transcribe":
                text = engine.transcribe(str(msg["wavPath"]), str(msg.get("context") or ""))
                reply({"ok": True, "event": "text", "text": text})
            elif cmd == "stop":
                reply({"ok": True, "event": "bye"})
                return
            else:
                fail(f"unknown cmd {cmd}")
        except Exception as exc:
            fail(str(exc), traceback=traceback.format_exc()[-2000:])


if __name__ == "__main__":
    main()
