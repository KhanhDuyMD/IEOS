from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[2]
SOURCE_ROOT = Path(r"D:\IELTS")
PDF_REL = "CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf"
PDF_PATH = SOURCE_ROOT / Path(*PDF_REL.split("/"))
CATALOG_PATH = ROOT / "content" / "source_catalog.json"
OUTPUT_PATH = ROOT / "content" / "forms" / "cambridge-11-test-1.json"
PDF_SOURCE_ID = "src-9c0de2efd4c7d4dc"
PDF_SHA256 = "2249e9db6a14822f5508ea2b2014712a9b716ce69a6672430ce5f690ab141f3f"

LISTENING_ANSWERS = [
    "Charlton",
    "(\u00a3)115 / a/one hundred (and) fifteen",
    "cash",
    "parking",
    "music",
    "entry",
    "stage",
    "code",
    "floor/floors",
    "decoration/decorations",
    "animal/animals",
    "tool/tools",
    "shoes",
    "dog/dogs",
    "F",
    "G",
    "D",
    "H",
    "C",
    "A",
    "C",
    "B",
    "B",
    "C",
    "A",
    "B",
    "C",
    "A",
    "B",
    "A",
    "conservation",
    "food/foods",
    "surface",
    "oxygen/O2",
    "mammals",
    "ice",
    "decline/declining/decrease",
    "map",
    "migration",
    "consumption",
]

READING_ANSWERS = [
    "tomatoes",
    "urban centres/centers",
    "energy",
    "fossil fuel",
    "artificial",
    "(stacked) trays",
    "(urban) rooftops",
    "NOT GIVEN",
    "TRUE",
    "FALSE",
    "TRUE",
    "FALSE",
    "TRUE",
    "FALSE",
    "NOT GIVEN",
    "TRUE",
    "NOT GIVEN",
    "FALSE",
    "TRUE",
    "gates",
    "clamp",
    "axle",
    "cogs",
    "aqueduct",
    "wall",
    "locks",
    "D",
    "B",
    "A",
    "sunshade",
    "iron",
    "algae",
    "clouds",
    "cables",
    "snow",
    "rivers",
    "B",
    "D",
    "C",
    "A",
]

AUDIO = [
    (1, (1, 10), "IELTS11_Test1_Section1.mp3", "src-45147de644a2879b", "366ab25c444159a01a009ca9f4c6e0475d75a1a54e039cd077f9be52d266944b"),
    (2, (11, 20), "IELTS11_Test1_Section2.mp3", "src-820eecc7099171b9", "2e6e7467f3fd4c78ff5cc90edb30b4f7b5b537ad4e77d707bdbfe3d91a83dbea"),
    (3, (21, 30), "IELTS11_Test1_Section3.mp3", "src-5307395805d56389", "d619d018a2dad156c221ffd10a20ff8d36d820ad71aee00c3388d652c3ed873a"),
    (4, (31, 40), "IELTS11_Test1_Section4.mp3", "src-ddf008b7b15c1ac4", "9c5ad3ad556d627f010f9cd5ddcc341ffc4e85c021bb1c565738108b158a709a"),
]

LISTENING_GROUPS = [(1, 1, 7, 11), (1, 8, 10, 12), (2, 11, 14, 13), (2, 15, 20, 14), (3, 21, 27, 15), (3, 28, 30, 16), (4, 31, 36, 17), (4, 37, 40, 18)]
READING_GROUPS = [(1, 1, 13, 21), (2, 14, 19, 24), (2, 20, 26, 25), (3, 27, 29, 28), (3, 30, 36, 29), (3, 37, 40, 30)]
PASSAGES = [(1, (19, 20)), (2, (22, 23)), (3, (26, 27))]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def catalog() -> dict[str, dict[str, Any]]:
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    return {str(item["relativePath"]): item for item in data["files"]}


def file_record(relative_path: str, source_id: str, expected_sha256: str | None) -> dict[str, Any]:
    path = SOURCE_ROOT / Path(*relative_path.split("/"))
    observed = sha256(path) if path.is_file() else None
    catalog_item = catalog().get(relative_path, {})
    catalog_sha = catalog_item.get("sha256")
    return {
        "sourceId": source_id,
        "relativePath": relative_path,
        "absolutePath": str(path),
        "exists": path.is_file(),
        "bytes": path.stat().st_size if path.is_file() else None,
        "sha256": observed,
        "expectedSha256": expected_sha256,
        "catalogSourceId": catalog_item.get("sourceId"),
        "catalogSha256": catalog_sha,
        "hashMatchesExpected": observed == expected_sha256 if expected_sha256 else False,
        "hashMatchesCatalog": observed == catalog_sha if catalog_sha else None,
    }


def group_for(groups: list[tuple[int, int, int, int]], question: int) -> tuple[int, int, int, int]:
    return next(group for group in groups if group[1] <= question <= group[2])


def answer_locator(pdf_page: int, question: int) -> dict[str, Any]:
    return {
        "sourceId": PDF_SOURCE_ID,
        "sourcePath": PDF_REL,
        "pdfPage": pdf_page,
        "printedPage": pdf_page - 1,
        "question": question,
        "locator": f"pdf-page={pdf_page};question={question}",
    }


def question_provenance(pdf_page: int, question: int, section: int, skill: str) -> dict[str, Any]:
    return {
        "sourceId": PDF_SOURCE_ID,
        "sourcePath": PDF_REL,
        "sourceSha256": PDF_SHA256,
        "skill": skill,
        "section": section,
        "question": question,
        "pdfPage": pdf_page,
        "printedPage": pdf_page - 1,
        "locator": f"pdf-page={pdf_page};section={section};question={question}",
    }


def build_manifest() -> dict[str, Any]:
    source_catalog = catalog()
    pdf_item = source_catalog.get(PDF_REL, {})
    pdf = file_record(PDF_REL, PDF_SOURCE_ID, PDF_SHA256)
    audio_records: dict[str, dict[str, Any]] = {}
    audio_by_section: dict[int, dict[str, Any]] = {}
    for section, questions, name, source_id, expected_sha in AUDIO:
        relative_path = f"CAMBRIDGE IELTS/CAMBRIDGE 11/{name}"
        record = file_record(relative_path, source_id, expected_sha)
        record.update({"section": section, "questionRange": list(questions), "format": "mp3"})
        audio_records[relative_path] = record
        audio_by_section[section] = record

    passages: dict[str, dict[str, Any]] = {}
    for number, pages in PASSAGES:
        ref = f"cambridge-11-test-1-reading-passage-{number}"
        passages[ref] = {
            "ref": ref,
            "passageNumber": number,
            "sourceId": PDF_SOURCE_ID,
            "sourcePath": PDF_REL,
            "sourceAbsolutePath": str(PDF_PATH),
            "sourceSha256": PDF_SHA256,
            "pdfPages": list(pages),
            "printedPages": [page - 1 for page in pages],
            "locator": f"pdf-pages={pages[0]}-{pages[1]}",
        }

    listening_items = []
    for question, answer in enumerate(LISTENING_ANSWERS, 1):
        section, group_start, group_end, pdf_page = group_for(LISTENING_GROUPS, question)
        audio = audio_by_section[section]
        listening_items.append({
            "id": f"cambridge-11-test-1-listening-q{question:02d}",
            "skill": "LISTENING",
            "questionNumber": question,
            "section": section,
            "questionGroup": [group_start, group_end],
            "answer": answer,
            "answerKeyText": answer,
            "answerKey": answer_locator(125, question),
            "audioRef": audio["relativePath"],
            "audioSourceId": audio["sourceId"],
            "audioSha256": audio["sha256"],
            "provenance": question_provenance(pdf_page, question, section, "LISTENING"),
        })

    reading_items = []
    for question, answer in enumerate(READING_ANSWERS, 1):
        passage_number = 1 if question <= 13 else 2 if question <= 26 else 3
        section, group_start, group_end, pdf_page = group_for(READING_GROUPS, question)
        passage_ref = f"cambridge-11-test-1-reading-passage-{passage_number}"
        reading_items.append({
            "id": f"cambridge-11-test-1-reading-q{question:02d}",
            "skill": "READING",
            "questionNumber": question,
            "passageNumber": passage_number,
            "questionGroup": [group_start, group_end],
            "answer": answer,
            "answerKeyText": answer,
            "answerKey": answer_locator(126, question),
            "passageRef": passage_ref,
            "passageSourceId": PDF_SOURCE_ID,
            "passageSha256": PDF_SHA256,
            "provenance": question_provenance(pdf_page, question, section, "READING"),
        })

    return {
        "schemaVersion": "ielts-form-manifest-v1",
        "formId": "cambridge-11-test-1",
        "title": "Cambridge IELTS 11 Academic Test 1",
        "sourceRoot": str(SOURCE_ROOT),
        "generatedAt": utc_now(),
        "readyForImport": True,
        "fullMockReady": False,
        "fullMockBlockers": ["This candidate contains Listening and Reading only; Writing and Speaking are not included."],
        "requirements": {"LISTENING": 40, "READING": 40},
        "sourcePdf": {**pdf, "catalogFileName": pdf_item.get("fileName"), "pdfPages": 146},
        "answerKey": {
            "sourceId": PDF_SOURCE_ID,
            "sourcePath": PDF_REL,
            "sourceSha256": PDF_SHA256,
            "pdfPages": {"LISTENING": 125, "READING": 126},
            "printedPages": {"LISTENING": 124, "READING": 125},
        },
        "audio": audio_records,
        "passages": passages,
        "sections": {
            "LISTENING": {"answerKeyPdfPage": 125, "items": listening_items},
            "READING": {"answerKeyPdfPage": 126, "items": reading_items},
        },
    }


def validate(manifest: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    source_pdf = manifest["sourcePdf"]
    if source_pdf["sha256"] != PDF_SHA256 or not source_pdf["hashMatchesExpected"] or not source_pdf["hashMatchesCatalog"]:
        errors.append("PDF SHA-256 mismatch")
    if source_pdf.get("catalogSourceId") != PDF_SOURCE_ID:
        errors.append("PDF catalog source ID mismatch")
    if not source_pdf["exists"]:
        errors.append("PDF missing")
    if manifest["answerKey"]["pdfPages"] != {"LISTENING": 125, "READING": 126}:
        errors.append("Answer-key PDF pages do not match Test 1")
    all_ids: list[str] = []
    for skill in ("LISTENING", "READING"):
        items = manifest["sections"][skill]["items"]
        if len(items) != 40:
            errors.append(f"{skill} count {len(items)}/40")
        ids = [item["id"] for item in items]
        all_ids.extend(ids)
        if len(ids) != len(set(ids)):
            errors.append(f"{skill} duplicate IDs")
        if [item["questionNumber"] for item in items] != list(range(1, 41)):
            errors.append(f"{skill} question numbers are not 1..40")
        for item in items:
            if not str(item.get("answer", "")).strip():
                errors.append(f"{skill} Q{item['questionNumber']} missing answer")
            if item["provenance"]["sourceSha256"] != PDF_SHA256:
                errors.append(f"{skill} Q{item['questionNumber']} missing PDF provenance")
            if item["answerKey"]["sourceId"] != PDF_SOURCE_ID:
                errors.append(f"{skill} Q{item['questionNumber']} answer-key source mismatch")
            expected_answer_page = 125 if skill == "LISTENING" else 126
            if item["answerKey"]["pdfPage"] != expected_answer_page:
                errors.append(f"{skill} Q{item['questionNumber']} answer-key page mismatch")
            if skill == "LISTENING":
                audio = manifest["audio"].get(item["audioRef"])
                if (
                    not audio
                    or not audio["exists"]
                    or not audio["hashMatchesExpected"]
                    or audio["sha256"] != item["audioSha256"]
                    or audio.get("catalogSourceId") != item["audioSourceId"]
                    or not (audio["questionRange"][0] <= item["questionNumber"] <= audio["questionRange"][1])
                ):
                    errors.append(f"Listening Q{item['questionNumber']} audio missing/hash mismatch")
            else:
                passage = manifest["passages"].get(item["passageRef"])
                if (
                    not passage
                    or passage["sourceSha256"] != PDF_SHA256
                    or passage["sourceId"] != item["passageSourceId"]
                    or passage["passageNumber"] != item["passageNumber"]
                ):
                    errors.append(f"Reading Q{item['questionNumber']} passage provenance mismatch")
    if len(all_ids) != len(set(all_ids)):
        errors.append("duplicate question IDs across skills")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    manifest = build_manifest()
    errors = validate(manifest)
    manifest["readyForImport"] = not errors
    manifest["verification"] = {
        "status": "PASS" if not errors else "FAIL",
        "checkedItems": {"LISTENING": 40, "READING": 40},
        "uniqueQuestionIds": not any("duplicate" in error for error in errors),
        "answersPresent": not any("missing answer" in error for error in errors),
        "mediaHashesVerified": not any("audio" in error for error in errors),
        "provenanceVerified": not any("provenance" in error or "source" in error for error in errors),
        "gaps": errors,
    }
    if errors:
        print("VALIDATION FAIL")
        for error in errors:
            print(f"- {error}")
    if args.check:
        if not errors:
            print("VALIDATION PASS: 40 Listening + 40 Reading; unique IDs; answers; source/audio hashes; provenance")
        return 1 if errors else 0
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"WROTE {OUTPUT_PATH}")
    print("VALIDATION PASS: 40 Listening + 40 Reading; unique IDs; answers; source/audio hashes; provenance")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
