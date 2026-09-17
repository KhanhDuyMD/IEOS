from __future__ import annotations

import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any


REPO = Path(__file__).resolve().parents[2]
PDF = Path(r"D:\IELTS\CAMBRIDGE IELTS\CAMBRIDGE 17\Cambridge Ielts 17.pdf")
AUDIO_ZIP = Path(r"D:\IELTS\CAMBRIDGE IELTS\CAMBRIDGE 17\Audio cam 17.zip")
CATALOG = REPO / "content" / "source_catalog.json"
OUTPUT = REPO / "content" / "forms" / "cambridge-17-test-1.json"

LISTENING = {
    1: "litter", 2: "dogs", 3: "insects", 4: "butterflies", 5: "wall",
    6: "island", 7: "boots", 8: "beginners", 9: "spoons",
    10: ["35", "thirty five"], 11: "A", 12: "C", 13: "B", 14: "B",
    21: "A", 22: "B", 23: "B", 24: "A", 25: "C", 26: "C",
    27: "A", 28: "E", 29: "F", 30: "C", 31: "puzzle", 32: "logic",
    33: "confusion", 34: "meditation", 35: "stone", 36: "coins",
    37: "tree", 38: "breathing", 39: "paper", 40: "anxiety",
}
READING = {
    1: "population", 2: "suburbs", 3: "businessmen", 4: "funding",
    5: "press", 6: "soil", 7: "FALSE", 8: "NOT GIVEN", 9: "TRUE",
    10: "TRUE", 11: "FALSE", 12: "FALSE", 13: "NOT GIVEN", 14: "A",
    15: "F", 16: "E", 17: "D", 18: "fortress", 19: "bullfights",
    20: "opera", 21: "salt", 22: "shops", 27: "H", 28: "J",
    29: "F", 30: "B", 31: "D", 32: "NOT GIVEN", 33: "NO", 34: "NO",
    35: "YES", 36: "B", 37: "C", 38: "A", 39: "B", 40: "D",
}
LISTENING_PAIRS = {(15, 16): ["A", "D"], (17, 18): ["B", "C"], (19, 20): ["D", "E"]}
READING_PAIRS = {(23, 24): ["C", "D"], (25, 26): ["B", "E"]}

LISTENING_PAGES = [(1, 10, 10, 1), (11, 14, 11, 2), (15, 20, 12, 2), (21, 26, 13, 3), (27, 30, 14, 3), (31, 40, 15, 4)]
READING_PAGES = [(1, 6, 18), (7, 13, 19), (14, 22, 22), (23, 26, 23), (27, 35, 26), (36, 40, 27)]
PASSAGES = [(1, 13, 1, [16, 17]), (14, 26, 2, [20, 21]), (27, 40, 3, [24, 25])]
AUDIO_MEMBERS = {1: "ELT_IELTS17_t1_audio1.mp3", 2: "ELT_IELTS17_t1_audio2.mp3", 3: "ELT_IELTS17_t1_audio3.mp3", 4: "ELT_IELTS17_t1_audio4.mp3"}
PAGE_MARKERS = {
    10: ["PART 1", "Questions 1-10"], 11: ["PART 2", "Questions 11-20"],
    12: ["Questions 15 and 16", "Questions 17 and 18", "Questions 19 and 20"],
    13: ["PART 3", "Questions 21-30"], 14: ["Questions 27-30"],
    15: ["PART 4", "Questions 31-40"], 16: ["READING PASSAGE 1"],
    18: ["Questions 1-6"], 19: ["Questions 7-13"], 20: ["READING PASSAGE 2"],
    22: ["Questions 14-17", "Questions 18-22"], 23: ["Questions 23 and 24", "Questions 25 and 26"],
    24: ["READING PASSAGE 3"], 26: ["Questions 27-31", "Questions 32-35"],
    27: ["Questions 36-40"], 119: ["TEST 1", "LISTENING"], 120: ["TEST 1", "READING"],
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_zip_member(archive: zipfile.ZipFile, name: str) -> str:
    digest = hashlib.sha256()
    with archive.open(name) as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def compact(text: str) -> str:
    return re.sub(r"\s+", " ", text).replace("–", "-").strip()


def catalog_entry(catalog: dict[str, Any], path: Path) -> dict[str, Any]:
    target = str(path).lower()
    for item in catalog.get("files", []):
        if str(item.get("absolutePath", "")).lower() == target:
            return item
    raise ValueError(f"catalog entry missing: {path}")


def page_for(ranges: list[tuple[int, int, int]], number: int) -> int:
    for first, last, page, *_ in ranges:
        if first <= number <= last:
            return page
    raise ValueError(f"no page mapping for question {number}")


def audio_section(number: int) -> int:
    for first, last, _, section in LISTENING_PAGES:
        if first <= number <= last:
            return section
    raise ValueError(f"no audio mapping for question {number}")


def passage_for(number: int) -> tuple[int, list[int]]:
    for first, last, passage, pages in PASSAGES:
        if first <= number <= last:
            return passage, pages
    raise ValueError(f"no passage mapping for question {number}")


def pair_for(number: int, pairs: dict[tuple[int, int], list[str]]) -> tuple[tuple[int, int], list[str]] | None:
    for questions, answers in pairs.items():
        if number in questions:
            return questions, answers
    return None


def source_meta(entry: dict[str, Any], observed_hash: str, pages: int | None = None) -> dict[str, Any]:
    expected = str(entry.get("sha256", "")).lower()
    if expected != observed_hash:
        raise ValueError(f"source hash mismatch: {entry.get('absolutePath')}")
    result = {
        "sourceId": entry["sourceId"],
        "rootId": entry["rootId"],
        "sourcePath": entry["absolutePath"],
        "relativePath": entry["relativePath"],
        "sha256": observed_hash,
        "bytes": entry.get("bytes"),
        "catalogSha256": expected,
    }
    if pages is not None:
        result["pages"] = pages
    return result


def build() -> dict[str, Any]:
    if not PDF.is_file() or not AUDIO_ZIP.is_file():
        raise FileNotFoundError("Cambridge 17 source PDF or audio ZIP missing")
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    pdf_entry = catalog_entry(catalog, PDF)
    audio_entry = catalog_entry(catalog, AUDIO_ZIP)
    pdf_hash = sha256_file(PDF)
    zip_hash = sha256_file(AUDIO_ZIP)

    import pdfplumber

    with pdfplumber.open(PDF) as document:
        pages = len(document.pages)
        text = {number: compact(document.pages[number - 1].extract_text() or "") for number in PAGE_MARKERS}
    if pages != 144:
        raise ValueError(f"unexpected Cambridge 17 page count: {pages}")
    for number, markers in PAGE_MARKERS.items():
        missing = [marker for marker in markers if compact(marker) not in text[number]]
        if missing:
            raise ValueError(f"page {number} missing markers: {missing}")

    pdf_source = source_meta(pdf_entry, pdf_hash, pages)
    with zipfile.ZipFile(AUDIO_ZIP) as archive:
        members = {info.filename: info for info in archive.infolist() if not info.is_dir()}
        audio_sources: dict[int, dict[str, Any]] = {}
        for section, member in AUDIO_MEMBERS.items():
            if member not in members:
                raise ValueError(f"missing audio member: {member}")
            info = members[member]
            audio_sources[section] = {
                "kind": "AUDIO",
                "ref": f"zip-member={member}",
                "archivePath": str(AUDIO_ZIP),
                "archiveSha256": zip_hash,
                "member": member,
                "memberSha256": sha256_zip_member(archive, member),
                "memberBytes": info.file_size,
                "memberCrc32": f"{info.CRC:08x}",
                "locator": f"zip-member={member}",
            }

    blockers = [
        "LISTENING questions 15-16, 17-18, and 19-20 use IN EITHER ORDER answer keys; per-question assignment intentionally omitted.",
        "READING questions 23-24 and 25-26 use IN EITHER ORDER answer keys; per-question assignment intentionally omitted.",
        "Candidate scope contains LISTENING and READING only; it is not a complete four-skill Mock form.",
    ]

    sections: dict[str, list[dict[str, Any]]] = {"LISTENING": [], "READING": []}
    for number in range(1, 41):
        if number in LISTENING or pair_for(number, LISTENING_PAIRS):
            page = page_for(LISTENING_PAGES, number)
            section = audio_section(number)
            pair = pair_for(number, LISTENING_PAIRS)
            question: dict[str, Any] = {
                "id": f"L{number:02d}", "number": number, "skill": "LISTENING",
                "questionLocator": f"pdf-page={page};test=1;skill=LISTENING;question={number}",
                "sourcePath": str(PDF), "sourceSha256": pdf_hash,
                "audioRef": audio_sources[section],
                "answerKeyLocator": f"pdf-page=119;test=1;skill=LISTENING;question={number if not pair else f'{pair[0][0]}-{pair[0][1]}'}",
                "provenance": {"sourceId": pdf_entry["sourceId"], "sourcePath": str(PDF), "sourceSha256": pdf_hash, "questionLocator": f"pdf-page={page};test=1;skill=LISTENING;question={number}", "answerKeyLocator": f"pdf-page=119;test=1;skill=LISTENING;question={number if not pair else f'{pair[0][0]}-{pair[0][1]}'}"},
            }
            if pair:
                question.update({"answer": None, "answerCandidates": pair[1], "answerMode": "PAIR_IN_EITHER_ORDER", "answerKeyRaw": f"{pair[0][0]}&{pair[0][1]} IN EITHER ORDER: {', '.join(pair[1])}", "answerConstraint": {"questions": [f"L{x:02d}" for x in pair[0]], "answers": pair[1], "sourceLocator": f"pdf-page=119;test=1;skill=LISTENING;questions={pair[0][0]}-{pair[0][1]}"}})
            else:
                question.update({"answer": LISTENING[number], "answerMode": "ALTERNATIVES" if isinstance(LISTENING[number], list) else "SINGLE", "answerKeyRaw": f"{number} {' / '.join(LISTENING[number]) if isinstance(LISTENING[number], list) else LISTENING[number]}"})
            sections["LISTENING"].append(question)
        page = page_for(READING_PAGES, number)
        passage, passage_pages = passage_for(number)
        pair = pair_for(number, READING_PAIRS)
        question = {
            "id": f"R{number:02d}", "number": number, "skill": "READING",
            "questionLocator": f"pdf-page={page};test=1;skill=READING;question={number}",
            "sourcePath": str(PDF), "sourceSha256": pdf_hash,
            "passageRef": {"kind": "PASSAGE", "ref": f"pdf-pages={passage_pages[0]}-{passage_pages[-1]};test=1;reading-passage={passage}", "sourcePath": str(PDF), "sourceSha256": pdf_hash, "pages": passage_pages, "locator": f"pdf-pages={passage_pages[0]}-{passage_pages[-1]};test=1;reading-passage={passage}"},
            "answerKeyLocator": f"pdf-page=120;test=1;skill=READING;question={number if not pair else f'{pair[0][0]}-{pair[0][1]}'}",
            "provenance": {"sourceId": pdf_entry["sourceId"], "sourcePath": str(PDF), "sourceSha256": pdf_hash, "questionLocator": f"pdf-page={page};test=1;skill=READING;question={number}", "passageLocator": f"pdf-pages={passage_pages[0]}-{passage_pages[-1]};test=1;reading-passage={passage}", "answerKeyLocator": f"pdf-page=120;test=1;skill=READING;question={number if not pair else f'{pair[0][0]}-{pair[0][1]}'}"},
        }
        if pair:
            question.update({"answer": None, "answerCandidates": pair[1], "answerMode": "PAIR_IN_EITHER_ORDER", "answerKeyRaw": f"{pair[0][0]}&{pair[0][1]} IN EITHER ORDER: {', '.join(pair[1])}", "answerConstraint": {"questions": [f"R{x:02d}" for x in pair[0]], "answers": pair[1], "sourceLocator": f"pdf-page=120;test=1;skill=READING;questions={pair[0][0]}-{pair[0][1]}"}})
        else:
            question.update({"answer": READING[number], "answerMode": "SINGLE", "answerKeyRaw": f"{number} {READING[number]}"})
        sections["READING"].append(question)

    for number, answer in LISTENING.items():
        if isinstance(answer, list):
            if not all(str(value) in text[119] for value in answer):
                raise ValueError(f"answer key evidence missing for Listening {number}: {answer}")
        elif f"{number} {answer}" not in text[119]:
            raise ValueError(f"answer key evidence missing for Listening {number}: {answer}")
    for number, answer in READING.items():
        if f"{number} {answer}" not in text[120]:
            raise ValueError(f"answer key evidence missing for Reading {number}: {answer}")
    for numbers, answers in LISTENING_PAIRS.items():
        if f"{numbers[0]}&{numbers[1]} IN EITHER ORDER" not in text[119]:
            raise ValueError(f"answer pair evidence missing for Listening {numbers}")
        if not all(answer in text[119] for answer in answers):
            raise ValueError(f"answer pair letters missing for Listening {numbers}")
    for numbers, answers in READING_PAIRS.items():
        if f"{numbers[0]}&{numbers[1]} IN EITHER ORDER" not in text[120]:
            raise ValueError(f"answer pair evidence missing for Reading {numbers}")
        if not all(answer in text[120] for answer in answers):
            raise ValueError(f"answer pair letters missing for Reading {numbers}")

    questions = [*sections["LISTENING"], *sections["READING"]]
    if len(sections["LISTENING"]) != 40 or len(sections["READING"]) != 40:
        raise ValueError("question count invariant failed")
    if len({question["id"] for question in questions}) != 80:
        raise ValueError("question ID uniqueness invariant failed")
    if any(not question.get("audioRef") for question in sections["LISTENING"]):
        raise ValueError("audio reference invariant failed")
    if any(not question.get("passageRef") for question in sections["READING"]):
        raise ValueError("passage reference invariant failed")

    return {
        "schemaVersion": "cambridge-candidate-form-v1",
        "formId": "cambridge-17-test-1",
        "status": "EXCLUDED_FROM_IMPORT",
        "scope": ["LISTENING", "READING"],
        "readyForImport": False,
        "databaseImportAttempted": False,
        "sqliteWrites": False,
        "resetPerformed": False,
        "requiredCounts": {"LISTENING": 40, "READING": 40},
        "questionCounts": {"LISTENING": len(sections["LISTENING"]), "READING": len(sections["READING"])},
        "sources": {"book": pdf_source, "audioArchive": {**source_meta(audio_entry, zip_hash), "memberCountForTest1": 4, "members": audio_sources}},
        "answerKey": {"sourcePath": str(PDF), "sourceSha256": pdf_hash, "listeningLocator": "pdf-page=119;test=1;skill=LISTENING", "readingLocator": "pdf-page=120;test=1;skill=READING"},
        "sections": sections,
        "validation": {"status": "PASS_WITH_BLOCKERS", "invariants": {"sourceHashes": "PASS", "pdfPageCount": "PASS", "answerKeyEvidence": "PASS", "questionCounts": "PASS", "uniqueQuestionIds": "PASS", "locators": "PASS", "audioRefs": "PASS", "passageRefs": "PASS"}, "errors": [], "intentionalBlockers": blockers},
        "blockers": blockers,
        "exclusionReason": "IN EITHER ORDER answer pairs remain unresolved; source retained for manual review only.",
    }


def main() -> int:
    try:
        manifest = build()
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"WROTE {OUTPUT}")
        print("LISTENING=40 READING=40 STATUS=EXCLUDED_FROM_IMPORT DB_IMPORT=NOT_RUN")
        return 0
    except Exception as error:  # noqa: BLE001 - CLI validation boundary
        print(f"ERROR: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
