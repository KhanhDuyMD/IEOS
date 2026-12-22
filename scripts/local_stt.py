"""Offline faster-whisper command-line transcription."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

# Prevent Hugging Face clients from attempting network access in this process.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_DATASETS_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"


class SttError(Exception):
    """Expected CLI error with a user-facing message."""


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description="Transcribe audio with local faster-whisper.")
    result.add_argument("audio_path", nargs="?", help="Audio file to transcribe")
    result.add_argument("--audio-path", dest="audio_option", help="Audio file to transcribe")
    result.add_argument(
        "--model-path",
        default=os.environ.get("STT_MODEL_PATH"),
        help="Local faster-whisper model directory (default: STT_MODEL_PATH)",
    )
    result.add_argument(
        "--local-files-only",
        action="store_true",
        default=True,
        help="Require local model files; always enabled",
    )
    result.add_argument(
        "--self-check",
        action="store_true",
        help="Load the local model and verify offline CPU int8 configuration",
    )
    return result


def load_model(model_path: Path) -> Any:
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise SttError("faster-whisper is not installed in the active Python environment") from exc

    try:
        return WhisperModel(
            str(model_path),
            device="cpu",
            compute_type="int8",
            local_files_only=True,
        )
    except Exception as exc:
        raise SttError(f"could not load local model '{model_path}': {exc}") from exc


def resolve_model_path(value: str | None) -> Path:
    if not value:
        snapshots = Path.home() / ".cache" / "huggingface" / "hub" / "models--Systran--faster-whisper-base" / "snapshots"
        candidates = sorted(path for path in snapshots.glob("*") if path.is_dir())
        if candidates:
            return candidates[0]
        raise SttError("model path missing; pass --model-path or set STT_MODEL_PATH")
    path = Path(value).expanduser()
    if not path.exists():
        raise SttError(f"model path does not exist: {path}")
    if not path.is_dir():
        raise SttError(f"model path is not a directory: {path}")
    return path


def resolve_audio_path(positional: str | None, option: str | None) -> Path:
    if positional and option:
        raise SttError("provide audio path once, either positional or with --audio-path")
    value = positional or option
    if not value:
        raise SttError("audio path missing; pass it positionally or with --audio-path")
    path = Path(value).expanduser()
    if not path.exists():
        raise SttError(f"audio file does not exist: {path}")
    if not path.is_file():
        raise SttError(f"audio path is not a file: {path}")
    return path


def transcribe(model: Any, audio_path: Path) -> dict[str, object]:
    try:
        segments, info = model.transcribe(
            str(audio_path),
            beam_size=5,
            vad_filter=True,
            condition_on_previous_text=False,
        )
        segment_list = [
            {
                "start": round(float(s.start), 2),
                "end": round(float(s.end), 2),
                "text": s.text.strip(),
            }
            for s in segments
            if s.text.strip()
        ]
        text = " ".join(item["text"] for item in segment_list).strip()
    except Exception as exc:
        raise SttError(f"transcription failed for '{audio_path}': {exc}") from exc

    duration = getattr(info, "duration", 0.0) or 0.0
    try:
        duration = float(duration)
    except (TypeError, ValueError):
        duration = 0.0
    return {
        "text": text,
        "language": getattr(info, "language", None),
        "duration": duration,
        "durationSeconds": round(duration, 2),
        "segments": segment_list,
    }


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    try:
        model_path = resolve_model_path(args.model_path)
        model = load_model(model_path)
        if args.self_check:
            json.dump(
                {
                    "ok": True,
                    "model_path": str(model_path),
                    "device": "cpu",
                    "compute_type": "int8",
                    "local_files_only": True,
                },
                sys.stdout,
                ensure_ascii=False,
            )
            sys.stdout.write("\n")
            return 0

        audio_path = resolve_audio_path(args.audio_path, args.audio_option)
        json.dump(transcribe(model, audio_path), sys.stdout, ensure_ascii=False)
        sys.stdout.write("\n")
        return 0
    except SttError as exc:
        print(f"local_stt: error: {exc}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print("local_stt: error: interrupted", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
