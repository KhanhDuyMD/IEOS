from __future__ import annotations

import json
from pathlib import Path

from jsonschema import Draft202012Validator


def main() -> None:
    root = Path(__file__).parents[1]
    schema = json.loads((root / "content/schema/derived-lesson.schema.json").read_text(encoding="utf-8"))
    catalog = json.loads((root / "content/source_catalog.json").read_text(encoding="utf-8"))
    source_by_id = {item["sourceId"]: item for item in catalog["files"]}
    open_catalog_path = root / "content/open_source_catalog.json"
    if open_catalog_path.exists():
        open_catalog = json.loads(open_catalog_path.read_text(encoding="utf-8"))
        source_by_id.update({item["sourceId"]: item for item in open_catalog.get("sources", [])})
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
        for index, exercise in enumerate(data.get("exercises", [])):
            metadata = exercise.get("metadata")
            if metadata:
                source_id = metadata.get("source", {}).get("sourceId")
                if source_id not in source_by_id:
                    errors.append(f"{path}: exercises/{index}/metadata/source: unknown sourceId {source_id}")
    if errors:
        raise SystemExit("\n".join(errors))
    print(json.dumps({"files": len(files), "lessons": lessons, "exercises": exercises}))


if __name__ == "__main__":
    main()
