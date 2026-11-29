"""Extract Cambridge 17 Test 1 audio from the local archive and append catalog entries.

Idempotent and additive: extracts the four members (verifying SHA-256 against the
candidate manifest) into data/content/audio/cambridge17-test1/ and adds/refreshes only
those four entries in content/source_catalog.json (existing entries are untouched).
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).parent))
from catalog_sources import ROOTS, record  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CANDIDATE = ROOT / "content" / "forms" / "cambridge-17-test-1.json"
CATALOG = ROOT / "content" / "source_catalog.json"
OUT = ROOT / "data" / "content" / "audio" / "cambridge17-test1"
NOTE = "Local-only copy from user-provided Cambridge 17 Test 1 audio archive; redistribution forbidden."


def main() -> None:
    candidate = json.loads(CANDIDATE.read_text(encoding="utf-8"))
    archive = candidate["sources"]["audioArchive"]
    OUT.mkdir(parents=True, exist_ok=True)
    extracted: list[Path] = []
    with ZipFile(archive["sourcePath"]) as zf:
        for key in sorted(archive["members"]):
            member = archive["members"][key]
            data = zf.read(member["member"])
            digest = hashlib.sha256(data).hexdigest()
            if digest != member["memberSha256"] or len(data) != member["memberBytes"]:
                raise SystemExit(f"SHA-256/size mismatch for {member['member']}")
            target = OUT / member["member"]
            if not target.exists() or hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                target.write_bytes(data)
            extracted.append(target)

    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    root = ROOTS["ieos-data-audio"]
    new = []
    for path in extracted:
        item = record("ieos-data-audio", root, path)
        item["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        item.update(rightsStatus="LICENSED", storagePolicy="FULL_TEXT_ALLOWED", rightsNote=NOTE)
        new.append(item)
    ids = {item["sourceId"] for item in new}
    files = [f for f in catalog["files"] if f["sourceId"] not in ids]
    for item in new:  # insert in sorted position without reordering existing entries
        key = (str(item["rootId"]), str(item["relativePath"]).lower())
        at = max([i + 1 for i, f in enumerate(files) if (str(f["rootId"]), str(f["relativePath"]).lower()) < key], default=0)
        files.insert(at, item)
    catalog["files"] = files
    CATALOG.write_text(json.dumps(catalog, indent=2), encoding="utf-8")
    print(json.dumps({s["fileName"]: s["sourceId"] for s in new}))


if __name__ == "__main__":
    main()
