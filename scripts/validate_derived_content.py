from __future__ import annotations

import json
from pathlib import Path

from jsonschema import Draft202012Validator


def main() -> None:
    root = Path(__file__).parents[1]
    schema = json.loads((root / "content/schema/derived-lesson.schema.json").read_text(encoding="utf-8"))
    catalog = json.loads((root / "content/source_catalog.json").read_text(encoding="utf-8"))
    source_by_id = {item["sourceId"]: item for item in catalog["files"]}
    validator = Draft202012Validator(schema)
    files = sorted((root / "content/derived").rglob("*.json"))
    errors: list[str] = []
    lessons = 0
    exercises = 0
    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        file_errors = sorted(validator.iter_errors(data), key=lambda error: list(error.path))
        errors.extend(f"{path}: {'/'.join(map(str, error.path))}: {error.message}" for error in file_errors)
        lessons += 1
        exercises += len(data.get("exercises", []))
        for source_id in data.get("provenance", {}).get("sourceIds", []):
            if source_id not in source_by_id:
                errors.append(f"{path}: unknown sourceId {source_id}")
    if errors:
        raise SystemExit("\n".join(errors))
    print(json.dumps({"files": len(files), "lessons": lessons, "exercises": exercises}))


if __name__ == "__main__":
    main()
