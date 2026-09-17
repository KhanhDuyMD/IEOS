from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


def main() -> None:
    root = Path(__file__).parents[1]
    manifest_dir = root / "data/content/fulltext/manifests"
    catalog = json.loads((root / "content/source_catalog.json").read_text(encoding="utf-8"))
    parts = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(manifest_dir.glob("*.json"))]
    files = {item["sourceId"]: item for part in parts for item in part.get("files", [])}
    failures = {item["sourceId"]: item for part in parts for item in part.get("failures", [])}
    expected = {item["sourceId"] for item in catalog["files"] if item["kind"] in {"pdf", "docx", "epub", "txt", "md", "xlsx"} and item["rootId"] in {"ielts", "edmicro"}}
    output = {
        "schemaVersion": "fulltext-manifest-v1",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "rights": parts[0].get("rights", {}) if parts else {},
        "files": sorted(files.values(), key=lambda item: item["sourceId"]),
        "failures": sorted(failures.values(), key=lambda item: item["sourceId"]),
        "workers": len(parts),
        "unprocessedSourceIds": sorted(expected - set(files) - set(failures)),
    }
    destination = root / "data/content/fulltext/manifest.json"
    destination.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"files": len(output["files"]), "failures": len(output["failures"]), "unprocessed": len(output["unprocessedSourceIds"]), "workers": len(parts)}))


if __name__ == "__main__":
    main()
