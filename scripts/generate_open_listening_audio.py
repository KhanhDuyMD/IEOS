from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

from vieneu import Vieneu


def duration_ms(path: Path) -> int:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        check=True,
        capture_output=True,
        text=True,
    )
    return round(float(result.stdout.strip()) * 1000)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path(__file__).parents[1])
    parser.add_argument("--voice", default="Mai Anh")
    parser.add_argument("--backend", default="onnx")
    args = parser.parse_args()
    root = args.root.resolve()
    output_root = root / "data" / "content" / "audio" / "open-ielts-listening"
    output_root.mkdir(parents=True, exist_ok=True)
    tts = Vieneu(backend=args.backend)
    generated = 0
    for lesson_path in sorted((root / "content" / "derived" / "open-ielts-listening").glob("*.json")):
        lesson = json.loads(lesson_path.read_text(encoding="utf-8"))
        changed = False
        for exercise in lesson["exercises"]:
            media = exercise.get("metadata", {}).get("media")
            if not media or not media.get("transcript"):
                continue
            text = media["transcript"].removeprefix("Audio pending.").strip()
            audio_path = output_root / f"{exercise['id']}.wav"
            tts.save(tts.infer(text, voice=args.voice), str(audio_path))
            media.update({
                "kind": "audio",
                "url": f"/api/v1/local-content?ref=open-ielts-listening/{audio_path.name}",
                "startMs": 0,
                "endMs": duration_ms(audio_path),
            })
            changed = True
            generated += 1
        if changed:
            lesson_path.write_text(json.dumps(lesson, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"generated": generated, "output": str(output_root)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
