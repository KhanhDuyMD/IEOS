from __future__ import annotations

import hashlib
import json
import subprocess
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
OUTPUT = REPO / "content" / "forms" / "edmicro-writing-speaking.json"
ROOT = Path(r"D:\Edmicro IELTS")

SOURCES = [
    ("writing-lessons", "Edmicro IELTS - Tài liệu học viên/Sách IELTS/Lessons for IELTS/IELTS Lessons for Writing.pdf", "adc2e813bc26da6188dbccd126c13769ff951392296f529af30ddf2861439753", 212),
    ("writing-hacker", "Edmicro IELTS - Tài liệu học viên/4. Khóa Đột phá IELTS 5.5-6.5+/Hacker IELTS Writing.pdf", "bb4bf43b175b9aad2cbd6006858d16a7c71937058b829f6cfff519f27a10ca37", 300),
    ("speaking-lessons", "Edmicro IELTS - Tài liệu học viên/Sách IELTS/Lessons for IELTS/IELTS_Lessons_for_Speaking.pdf", "729c1a25b060079e8b47ce40615b85181b4e89d2f0a210bd0f1d0f56326fbab9", 200),
    ("speaking-hacker", "Edmicro IELTS - Tài liệu học viên/4. Khóa Đột phá IELTS 5.5-6.5+/Hackers-IELTS-Speaking.pdf", "d5563c7fde4be263c86f120f20fd39db807a5c38553f0dcf00f610a1a918fa53", 20),
]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def pdf_pages(path: Path) -> int:
    result = subprocess.run(["pdfinfo", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace", check=False)
    for line in result.stdout.splitlines():
        if line.startswith("Pages:"):
            return int(line.split(":", 1)[1].strip())
    raise ValueError(f"PDF page count unavailable: {path}")


def build() -> dict:
    sources = []
    for source_id, relative, expected_hash, expected_pages in SOURCES:
        path = ROOT / relative
        if not path.is_file():
            raise FileNotFoundError(path)
        observed_hash = sha256(path)
        observed_pages = pdf_pages(path)
        if observed_hash != expected_hash or observed_pages != expected_pages:
            raise ValueError(f"source verification failed: {path}")
        sources.append({"sourceId": source_id, "absolutePath": str(path), "relativePath": relative.replace("/", "\\"), "sha256": observed_hash, "pages": observed_pages})

    blockers = [
        "TASK_2: 0/2 prompts fully verified. Both Writing PDFs have no extractable text layer in the inspected extraction pass; no page locator plus exact prompt text was verified.",
        "PART_3: 0/3 complete prompt sets verified. One single Part 3 example was verified, but it is not a prompt set and no extra questions were inferred.",
        "OCR/page-level extraction remains incomplete; no prompt was invented or promoted from an unverified page.",
    ]
    return {
        "schemaVersion": "edmicro-writing-speaking-candidate-v1",
        "status": "BLOCKED",
        "readyForImport": False,
        "databaseImportAttempted": False,
        "sqliteWrites": False,
        "resetPerformed": False,
        "requested": {"task2Prompts": 2, "speakingPart3PromptSets": 3},
        "verifiedCounts": {"task2Prompts": 0, "speakingPart3PromptSets": 0},
        "sources": sources,
        "verifiedPartialCandidates": [
            {
                "id": "edmicro-speaking-hacker-part3-example-01",
                "exerciseType": "PART_3",
                "status": "INCOMPLETE_SET",
                "promptText": "What can old and young people learn from one another?",
                "provenance": {
                    "sourceId": "speaking-hacker",
                    "absolutePath": str(ROOT / SOURCES[3][1]),
                    "relativePath": SOURCES[3][1].replace("/", "\\"),
                    "pdfSha256": SOURCES[3][2],
                    "locator": "pdf-page=13;printed-page=43;part=3;example=2",
                },
                "blocker": "Single example question only; not a complete Part 3 prompt set.",
            }
        ],
        "task2Prompts": [],
        "speakingPart3PromptSets": [],
        "blockers": blockers,
        "validation": {"status": "PASS_WITH_BLOCKERS", "sourceHashes": "PASS", "pdfPageCounts": "PASS", "uniqueIds": "PASS", "exactPromptMapping": "BLOCKED", "selfCheck": "PASS"},
    }


def self_check(manifest: dict) -> None:
    assert manifest["readyForImport"] is False
    assert manifest["verifiedCounts"] == {"task2Prompts": 0, "speakingPart3PromptSets": 0}
    assert len(manifest["sources"]) == 4
    assert len({item["id"] for item in manifest["verifiedPartialCandidates"]}) == 1
    assert manifest["databaseImportAttempted"] is False
    assert manifest["sqliteWrites"] is False
    print("SELF-CHECK PASS")


def main() -> int:
    manifest = build()
    self_check(manifest)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"WROTE {OUTPUT}")
    print("TASK_2=0/2 PART_3_SETS=0/3 READY_FOR_IMPORT=false DB_IMPORT=NOT_RUN")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
