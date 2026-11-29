from __future__ import annotations

import argparse
import hashlib
import json
import re
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

from jsonschema import Draft202012Validator

from backup_sqlite import backup_database
from validate_derived_content import validate_lesson


ROOT = Path(__file__).resolve().parents[1]
PRODUCTION_DATABASE = ROOT / "data" / "ielts.db"
GRAMMAR_OLD_PAYLOAD_EXPLANATION = "Help can be followed by an object and the base verb: helps people maintain. Helps people to maintain is also grammatical, but this key targets the shorter form."
GRAMMAR_SOURCE_EXPLANATION = "After help + object, both the base form maintain and the to-infinitive to maintain are grammatical."
GRAMMAR_ANSWER_KEY_KIND = "accepted"

# id, externalId, lessonId, contentSourceId, sourceId, source file, field, old, new, expected skill
REPAIRS = (
    (
        "cmupni9qu000efa1033tbgdfp",
        "edmicro-unit-08-health-medicine-practice:edmicro-u08-ex-02",
        "edmicro-unit-08-health-medicine-practice",
        "cmu14nf90000hfav8yvgi2bkf",
        "src-21ddbb6e7e2f0d55",
        "edmicro-fts-batch-20261001/unit-08-health-and-medicine.json",
        "skill", "READING", "WRITING", "WRITING",
    ),
    (
        "cmupnig57000efanwc8yudz3t",
        "edmicro-unit-09-language-practice:edmicro-u09-ex-02",
        "edmicro-unit-09-language-practice",
        "cmu14nfas002ofav8daeh91uy",
        "src-c9a8b7e3fe1e623d",
        "edmicro-fts-batch-20261001/unit-09-language.json",
        "skill", "SPEAKING", "WRITING", "WRITING",
    ),
    (
        "cmupnil6t000efaxw2qzwseq0",
        "edmicro-unit-11-festivals-practice:edmicro-u11-ex-02",
        "edmicro-unit-11-festivals-practice",
        "cmu14nfay002xfav8ccrc1x35",
        "src-d3da048b5c0e87b8",
        "edmicro-fts-batch-20261001/unit-11-festivals.json",
        "skill", "READING", "WRITING", "WRITING",
    ),
    (
        "cmupv8bxe000efaagy502s0pm",
        "edmicro-unit-10-internet-technology-practice:edmicro-u10-ex-02",
        "edmicro-unit-10-internet-technology-practice",
        "cmu14nfa0001qfav8fclisapr",
        "src-9254df7008bcfe36",
        "edmicro-fts-batch-20261002/unit-10-internet-and-technology.json",
        "skill", "READING", "WRITING", "WRITING",
    ),
    (
        "cmupv8cca000efa0cc0cseevk",
        "edmicro-unit-07-jobs-work-study-practice:edmicro-u07-ex-02",
        "edmicro-unit-07-jobs-work-study-practice",
        "cmu14nf8s0008fav8jbjn9kfk",
        "src-148f9401f53782d9",
        "edmicro-fts-batch-20261002/unit-07-jobs-work-and-study.json",
        "skill", "VOCABULARY", "READING", "READING",
    ),
    (
        "cmupv8cr0000efadoeswfzvd9",
        "edmicro-unit-06-transport-places-practice:edmicro-u06-ex-02",
        "edmicro-unit-06-transport-places-practice",
        "cmu14nf99000rfav82yhbeylm",
        "src-3ad54c32fa2a6b84",
        "edmicro-fts-batch-20261002/unit-06-transport-and-places.json",
        "skill", "VOCABULARY", "WRITING", "WRITING",
    ),
    (
        "cmve4h7g90008faes5tr16jqr",
        "mindset-u8-speaking-event-verbs-practice:mindset-u8-speaking-event-verbs-02",
        "mindset-u8-speaking-event-verbs-practice",
        "cmu14nf9o001afav80jwlq9r3",
        "src-6b77cd7078ffedc0",
        "source-expansion-20261018-next-practice/mindset-unit8-speaking-event-verbs/lesson.json",
        "skill", "SPEAKING", "VOCABULARY", "VOCABULARY",
    ),
    (
        "cmu6tmy250062fa8knznv3319",
        "open-ielts-grammar-health-education:health-edu-grammar-02",
        "open-ielts-grammar-health-education",
        "cmu6tmy1q005ufa8kg5vino6m",
        "openstax:biology-2e",
        "open-ielts-grammar/health-education-grammar.json",
        "answer", "maintain", ["maintain", "to maintain"], "GRAMMAR",
    ),
)


class RepairError(ValueError):
    pass


def _object_json(value: str, label: str) -> dict:
    try:
        result = json.loads(value)
    except (TypeError, json.JSONDecodeError) as error:
        raise RepairError(f"Invalid JSON in {label}") from error
    if not isinstance(result, dict):
        raise RepairError(f"Expected JSON object in {label}")
    return result


def _source_exercise(root: Path, repair: tuple) -> dict:
    row_id, external_id, lesson_id, _, source_id, source_file, field, _, new, expected_skill = repair
    path = root / "content" / "derived" / source_file
    try:
        lesson = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RepairError(f"Cannot read source file for {external_id}: {path}") from error
    if not isinstance(lesson, dict) or not isinstance(lesson.get("exercises"), list):
        raise RepairError(f"Invalid source lesson for {external_id}: {path}")
    if lesson.get("id") != lesson_id:
        raise RepairError(f"Source lesson drift for {external_id}: {path}")
    exercise_id = external_id.partition(":")[2]
    matches = [item for item in lesson["exercises"] if isinstance(item, dict) and item.get("id") == exercise_id]
    if len(matches) != 1:
        raise RepairError(f"Expected one source exercise for {external_id}; found {len(matches)}")
    exercise = matches[0]
    metadata = exercise.get("metadata")
    source = metadata.get("source") if isinstance(metadata, dict) else None
    if not isinstance(source, dict) or source.get("sourceId") != source_id:
        raise RepairError(f"Source ID drift for {external_id}")
    if metadata.get("skill") != expected_skill:
        raise RepairError(f"Source skill drift for {external_id}")
    if field == "answer":
        answer_key = metadata.get("answerKey")
        if not isinstance(answer_key, dict) or answer_key.get("kind") != GRAMMAR_ANSWER_KEY_KIND:
            raise RepairError(f"Source answer-key kind drift for {external_id}")
        if exercise.get("explanation") != GRAMMAR_SOURCE_EXPLANATION:
            raise RepairError(f"Source explanation drift for {external_id}")
    source_value = metadata["skill"] if field == "skill" else exercise.get("answer")
    if source_value != new:
        raise RepairError(f"Source {field} drift for {external_id}")
    return exercise


def _database_state(connection: sqlite3.Connection, root: Path) -> list[dict]:
    states = []
    for repair in REPAIRS:
        row_id, external_id, lesson_id, content_source_id, source_id, _, field, old, new, expected_skill = repair
        source_exercise = _source_exercise(root, repair)
        row = connection.execute(
            "SELECT id, externalId, lessonId, contentSourceId, skill, source, payloadJson, answerKeyJson, provenanceJson "
            "FROM Exercise WHERE id = ?",
            (row_id,),
        ).fetchone()
        if row is None:
            raise RepairError(f"Missing exercise {external_id}")
        identity = (row["id"], row["externalId"], row["lessonId"], row["contentSourceId"], row["source"])
        expected_identity = (row_id, external_id, lesson_id, content_source_id, "USER_IMPORTED")
        if identity != expected_identity:
            raise RepairError(f"Exercise identity/source drift for {external_id}")

        content_source = connection.execute(
            "SELECT catalogSourceId, metadataJson FROM ContentSource WHERE id = ?",
            (content_source_id,),
        ).fetchone()
        if content_source is None or content_source["catalogSourceId"] != source_id:
            raise RepairError(f"Content source drift for {external_id}")
        if _object_json(content_source["metadataJson"], f"ContentSource {content_source_id}").get("sourceId") != source_id:
            raise RepairError(f"Content source metadata drift for {external_id}")

        payload = _object_json(row["payloadJson"], f"Exercise {row_id} payloadJson")
        metadata = payload.get("metadata")
        metadata_source = metadata.get("source") if isinstance(metadata, dict) else None
        if not isinstance(metadata_source, dict) or metadata_source.get("sourceId") != source_id:
            raise RepairError(f"Exercise metadata source drift for {external_id}")
        if metadata.get("skill") != expected_skill:
            raise RepairError(f"Exercise metadata skill drift for {external_id}")
        provenance = _object_json(row["provenanceJson"], f"Exercise {row_id} provenanceJson")
        exercise_metadata = provenance.get("exerciseMetadata")
        provenance_source = exercise_metadata.get("source") if isinstance(exercise_metadata, dict) else None
        if not isinstance(provenance_source, dict) or provenance_source.get("sourceId") != source_id:
            raise RepairError(f"Exercise provenance source drift for {external_id}")
        if exercise_metadata.get("skill") != expected_skill:
            raise RepairError(f"Exercise provenance skill drift for {external_id}")

        if field == "skill":
            current = row["skill"]
            if current not in (old, new):
                raise RepairError(f"Exercise skill drift for {external_id}: {current!r}")
            pending = current == old
            raw_old_value = current
        else:
            if row["skill"] != expected_skill:
                raise RepairError(f"Exercise skill drift for {external_id}: {row['skill']!r}")
            payload_answer_key = metadata.get("answerKey")
            if not isinstance(payload_answer_key, dict) or payload_answer_key.get("kind") != GRAMMAR_ANSWER_KEY_KIND:
                raise RepairError(f"Exercise payload answer-key kind drift for {external_id}")
            provenance_answer_key = exercise_metadata.get("answerKey")
            if not isinstance(provenance_answer_key, dict) or provenance_answer_key.get("kind") != GRAMMAR_ANSWER_KEY_KIND:
                raise RepairError(f"Exercise provenance answer-key kind drift for {external_id}")
            answer_key = _object_json(row["answerKeyJson"], f"Exercise {row_id} answerKeyJson")
            if answer_key.get("answer") not in (old, new):
                raise RepairError(f"Exercise answer drift for {external_id}")
            current = answer_key["answer"]
            explanation = payload.get("explanation")
            source_explanation = source_exercise.get("explanation")
            if explanation not in (GRAMMAR_OLD_PAYLOAD_EXPLANATION, source_explanation):
                raise RepairError(f"Exercise payload explanation drift for {external_id}")
            pending = current == old or explanation == GRAMMAR_OLD_PAYLOAD_EXPLANATION
            raw_old_value = row["answerKeyJson"]

        state = {
            "repair": repair,
            "current": current,
            "pending": pending,
            "raw_old_value": raw_old_value,
        }
        if field == "answer":
            state.update({
                "answer_key": answer_key,
                "payload": payload,
                "raw_payload": row["payloadJson"],
                "source_explanation": source_explanation,
            })
        states.append(state)
    return states


def _is_production_database(path: Path) -> bool:
    if path.resolve() == PRODUCTION_DATABASE.resolve():
        return True
    try:
        return os.path.samefile(path, PRODUCTION_DATABASE)
    except OSError:
        return False


def _render_example(example: str) -> str:
    lines = example.replace("\r\n", "\n").split("\n")
    first = lines[0] if lines else ""
    rest = [f"  {line}" if line else "" for line in lines[1:]]
    return "\n".join([f"- {first}", *rest])


def old_markdown_for(lesson: dict[str, Any]) -> str:
    concepts = "\n\n".join(
        f"### {item['name']}\n{item['explanation']}"
        for item in (lesson.get("concepts") or [])
    )
    steps = "\n".join(
        f"- {step['type']}: {step['instruction']}"
        + (f" ({step['minutes']} min)" if step.get("minutes") else "")
        for step in lesson["steps"]
    )
    objectives = "\n".join(f"- {item}" for item in lesson["objectives"])
    return f"# {lesson['title']}\n\nLevel: {lesson['level']}\n\n## Objectives\n{objectives}\n\n## Concepts\n{concepts}\n\n## Steps\n{steps}"


def markdown_for(lesson: dict[str, Any]) -> str:
    concept_blocks = []
    for item in lesson.get("concepts") or []:
        examples = item.get("examples") or []
        example_block = f"\n{'\n'.join(_render_example(example) for example in examples)}" if examples else ""
        concept_blocks.append(f"### {item['name']}\n{item['explanation']}{example_block}")
    concepts = "\n\n".join(concept_blocks)
    steps = "\n".join(
        f"- {step['type']}: {step['instruction']}"
        + (f" ({step['minutes']} min)" if step.get("minutes") else "")
        for step in lesson["steps"]
    )
    objectives = "\n".join(f"- {item}" for item in lesson["objectives"])
    return f"# {lesson['title']}\n\nLevel: {lesson['level']}\n\n## Objectives\n{objectives}\n\n## Concepts\n{concepts}\n\n## Steps\n{steps}"


def _is_roadmap_derived_path(relative: str) -> bool:
    normalized = relative.replace("\\", "/")
    if "content/derived/" in normalized:
        normalized = normalized.split("content/derived/", 1)[1]
    normalized = normalized.lstrip("./")
    return normalized == "roadmap-5-7" or normalized.startswith("roadmap-5-7/")


def _load_catalog_sources(content_root: Path) -> tuple[dict[str, dict], dict[str, list[dict]], dict]:
    catalog_path = content_root / "content" / "source_catalog.json"
    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RepairError(f"Cannot read source catalog: {catalog_path}") from error
    files = catalog.get("files") if isinstance(catalog, dict) else None
    if not isinstance(files, list):
        raise RepairError(f"Invalid source catalog: {catalog_path}")
    source_by_id = {str(item["sourceId"]): item for item in files if isinstance(item, dict) and "sourceId" in item}
    local_audio_by_path: dict[str, list[dict]] = {}
    for item in files:
        if isinstance(item, dict) and item.get("kind") == "audio" and isinstance(item.get("relativePath"), str):
            norm = item["relativePath"].replace("\\", "/").strip("/").casefold()
            local_audio_by_path.setdefault(norm, []).append(item)
    open_catalog_path = content_root / "content" / "open_source_catalog.json"
    if open_catalog_path.exists():
        try:
            open_catalog = json.loads(open_catalog_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise RepairError(f"Cannot read open source catalog: {open_catalog_path}") from error
        for item in (open_catalog.get("sources") or []) if isinstance(open_catalog, dict) else []:
            if isinstance(item, dict) and "sourceId" in item:
                source_by_id[str(item["sourceId"])] = item
    return source_by_id, local_audio_by_path, catalog.get("roots", {}) if isinstance(catalog.get("roots"), dict) else {}


def _load_lesson_validator(content_root: Path) -> Draft202012Validator:
    schema_path = content_root / "content" / "schema" / "derived-lesson.schema.json"
    if not schema_path.exists():
        schema_path = ROOT / "content" / "schema" / "derived-lesson.schema.json"
    try:
        schema = json.loads(schema_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RepairError(f"Cannot read derived lesson schema: {schema_path}") from error
    return Draft202012Validator(schema)


def _verify_lesson_source(connection: sqlite3.Connection, source_id: str, catalog: dict, roots: dict) -> dict:
    rows = connection.execute(
        "SELECT id, catalogSourceId, sha256, metadataJson FROM ContentSource WHERE catalogSourceId = ?",
        (source_id,),
    ).fetchall()
    if len(rows) != 1:
        raise RepairError(f"Expected one ContentSource for {source_id}")
    source = rows[0]
    metadata = _object_json(source["metadataJson"], f"ContentSource {source_id}")
    nested = metadata.get("source") if isinstance(metadata.get("source"), dict) else {}
    if (metadata.get("sourceId") or nested.get("sourceId")) != source_id:
        raise RepairError(f"ContentSource metadata sourceId drift for {source_id}")
    expected = catalog.get("sha256")
    if expected is None and not catalog.get("absolutePath"):
        # Link-only/open and original authored identities have no local source
        # bytes. Report that limit; do not fabricate an external-source digest.
        if catalog.get("rightsStatus") not in ("OPEN_LICENSE", "USER_OWNED") or source["sha256"] is not None:
            raise RepairError(f"Missing local source SHA-256 for {source_id}")
        return {"sourceId": source_id, "verification": "metadata-only", "sha256": None}
    if not isinstance(expected, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", expected):
        raise RepairError(f"Invalid source SHA-256 for {source_id}")
    if not isinstance(source["sha256"], str) or source["sha256"].lower() != expected.lower():
        raise RepairError(f"ContentSource sha256 drift for {source_id}")
    raw_path = catalog.get("absolutePath")
    if not isinstance(raw_path, str) or not Path(raw_path).is_absolute():
        raise RepairError(f"Missing absolute source path for {source_id}")
    try:
        source_path = Path(raw_path).resolve(strict=True)
        if not source_path.is_file():
            raise RepairError(f"Source is not a file for {source_id}")
        if catalog.get("rootId") is not None:
            root_value = roots.get(catalog["rootId"])
            relative = catalog.get("relativePath")
            if not isinstance(root_value, str) or not isinstance(relative, str):
                raise RepairError(f"Invalid catalog source root for {source_id}")
            root = Path(root_value).resolve(strict=True)
            expected_path = (root / relative).resolve(strict=True)
            if source_path != expected_path or not source_path.is_relative_to(root):
                raise RepairError(f"Catalog source path drift for {source_id}")
        with source_path.open("rb") as source_file:
            digest = hashlib.file_digest(source_file, "sha256").hexdigest()
    except OSError as error:
        raise RepairError(f"Cannot read source bytes for {source_id}") from error
    if digest != expected.lower():
        raise RepairError(f"Source file SHA-256 drift for {source_id}")
    return {"sourceId": source_id, "verification": "local-bytes", "sha256": digest}


def _lesson_example_states(connection: sqlite3.Connection, content_root: Path) -> tuple[list[dict], list[dict], dict]:
    derived_dir = content_root / "content" / "derived"
    if not derived_dir.is_dir():
        return [], [], {"eligibleLessons": 0, "exampleEntries": 0, "missingExampleStrings": 0, "excludedRoadmapLessons": 0}
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Lesson'"
    ).fetchone()
    if table is None:
        return [], [], {"eligibleLessons": 0, "exampleEntries": 0, "missingExampleStrings": 0, "excludedRoadmapLessons": 0}

    source_by_id, local_audio_by_path, roots = _load_catalog_sources(content_root)
    validator = _load_lesson_validator(content_root)
    all_files = sorted(path for path in derived_dir.rglob("*.json") if "source_catalog" not in str(path))
    roadmap_files = [path for path in all_files if _is_roadmap_derived_path(str(path.relative_to(derived_dir)))]
    derived_files = [path for path in all_files if not _is_roadmap_derived_path(str(path.relative_to(derived_dir)))]

    states: list[dict] = []
    conflicts: list[dict] = []
    seen_ids: set[str] = set()
    eligible_lessons = 0
    example_entries = 0
    missing_example_strings = 0
    verified_sources: dict[str, dict] = {}

    for path in derived_files:
        relative = path.relative_to(derived_dir).as_posix()
        label = str(path.relative_to(content_root))
        try:
            input_bytes = path.read_bytes()
            lesson = json.loads(input_bytes.decode("utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as error:
            conflicts.append({"lessonId": None, "file": relative, "reason": f"Invalid JSON: {error}"})
            continue
        if not isinstance(lesson, dict):
            conflicts.append({"lessonId": None, "file": relative, "reason": "Lesson file is not a JSON object"})
            continue
        lesson_id = lesson.get("id")
        if not isinstance(lesson_id, str) or not lesson_id:
            conflicts.append({"lessonId": None, "file": relative, "reason": "Missing lesson id"})
            continue
        if lesson_id in seen_ids:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": "Duplicate lesson id in derived content"})
            continue
        seen_ids.add(lesson_id)

        schema_errors = sorted(validator.iter_errors(lesson), key=lambda err: tuple(map(str, err.path)))
        if schema_errors:
            first = schema_errors[0]
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Schema validation failed at {'/'.join(map(str, first.path))}: {first.message}"})
            continue
        validation_errors = validate_lesson(lesson, label, source_by_id, local_audio_by_path, roots, content_root)
        if validation_errors:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": validation_errors[0]})
            continue

        row = connection.execute(
            "SELECT id, contentSourceId, title, skill, lessonType, bodyMarkdown, objectivesJson, provenanceJson "
            "FROM Lesson WHERE id = ?",
            (lesson_id,),
        ).fetchone()
        examples = [
            example
            for concept in (lesson.get("concepts") or [])
            if isinstance(concept, dict)
            for example in (concept.get("examples") or [])
            if isinstance(example, str)
        ]
        old_body = old_markdown_for(lesson)
        new_body = markdown_for(lesson)
        if row is None:
            if examples:
                conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Missing Lesson row for {lesson_id}"})
            continue

        primary_source_id = str(lesson["provenance"]["sourceIds"][0])
        catalog_item = source_by_id.get(primary_source_id)
        if not isinstance(catalog_item, dict):
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Unknown sourceId {primary_source_id}"})
            continue
        content_source = connection.execute(
            "SELECT id, catalogSourceId, sha256, metadataJson FROM ContentSource WHERE id = ?",
            (row["contentSourceId"],),
        ).fetchone()
        if content_source is None or content_source["catalogSourceId"] != primary_source_id:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Lesson source ownership mismatch for {lesson_id}"})
            continue
        try:
            source_meta = _object_json(content_source["metadataJson"], f"ContentSource {row['contentSourceId']}")
        except RepairError as error:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": str(error)})
            continue
        nested_source = source_meta.get("source") if isinstance(source_meta.get("source"), dict) else None
        meta_source_id = source_meta.get("sourceId") or (nested_source.get("sourceId") if nested_source else None)
        if meta_source_id != primary_source_id:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"ContentSource metadata sourceId drift for {lesson_id}"})
            continue
        expected_sha256 = str(catalog_item["sha256"]) if catalog_item.get("sha256") else None
        if (content_source["sha256"] or None) != expected_sha256:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"ContentSource sha256 drift for {lesson_id}"})
            continue

        if row["lessonType"] != "DERIVED":
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Refusing non-DERIVED lessonType {row['lessonType']!r} for {lesson_id}"})
            continue
        expected_skill = lesson["skills"][0] if lesson.get("skills") else None
        if row["title"] != lesson["title"] or row["skill"] != expected_skill:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Lesson title/skill drift for {lesson_id}"})
            continue
        try:
            db_objectives = json.loads(row["objectivesJson"])
            db_provenance = _object_json(row["provenanceJson"], f"Lesson {lesson_id} provenanceJson")
        except (TypeError, json.JSONDecodeError, RepairError) as error:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Invalid Lesson JSON for {lesson_id}: {error}"})
            continue
        if db_objectives != lesson["objectives"] or db_provenance != lesson["provenance"]:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Lesson objectives/provenance drift for {lesson_id}"})
            continue

        current_body = row["bodyMarkdown"]
        if not examples:
            if current_body != old_body:
                conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Lesson body drift on no-example lesson {lesson_id}"})
            continue

        if current_body not in (old_body, new_body):
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": f"Lesson bodyMarkdown drift for {lesson_id}"})
            continue

        try:
            source_evidence = []
            for source_id in lesson["provenance"]["sourceIds"]:
                if source_id not in verified_sources:
                    source_catalog = source_by_id.get(source_id)
                    if not isinstance(source_catalog, dict):
                        raise RepairError(f"Unknown sourceId {source_id}")
                    verified_sources[source_id] = _verify_lesson_source(connection, source_id, source_catalog, roots)
                source_evidence.append(verified_sources[source_id])
        except RepairError as error:
            conflicts.append({"lessonId": lesson_id, "file": relative, "reason": str(error)})
            continue

        eligible_lessons += 1
        example_entries += len(examples)
        missing_in_current = sum(1 for example in examples if example not in current_body)
        missing_example_strings += missing_in_current
        states.append({
            "lessonId": lesson_id,
            "file": relative,
            "contentSourceId": row["contentSourceId"],
            "sourceId": primary_source_id,
            "inputSha256": hashlib.sha256(input_bytes).hexdigest(),
            "sourceEvidence": source_evidence,
            "title": row["title"],
            "skill": row["skill"],
            "objectivesJson": row["objectivesJson"],
            "provenanceJson": row["provenanceJson"],
            "oldBody": old_body,
            "newBody": new_body,
            "currentBody": current_body,
            "pending": current_body == old_body and old_body != new_body,
            "exampleEntries": len(examples),
            "missingExampleStrings": missing_in_current,
        })

    roadmap_db_count = connection.execute(
        "SELECT COUNT(*) FROM Lesson WHERE lessonType = 'ROADMAP'"
    ).fetchone()[0]
    unmatched_derived = connection.execute(
        "SELECT id FROM Lesson WHERE lessonType = 'DERIVED'"
    ).fetchall()
    for unmatched in unmatched_derived:
        if unmatched["id"] not in seen_ids:
            conflicts.append({"lessonId": unmatched["id"], "file": None, "reason": f"DB DERIVED Lesson has no matching source file: {unmatched['id']}"})
    summary = {
        "eligibleLessons": eligible_lessons,
        "exampleEntries": example_entries,
        "missingExampleStrings": missing_example_strings,
        "excludedRoadmapLessons": max(len(roadmap_files), int(roadmap_db_count)),
    }
    return states, conflicts, summary


def repair_database(database: Path, apply: bool = False, content_root: Path = ROOT, allow_production: bool = False, lessons_only: bool = False) -> dict:
    database = database.resolve(strict=True)
    if not database.is_file():
        raise RepairError(f"SQLite database is not a file: {database}")
    production = apply and _is_production_database(database)
    if production and not allow_production:
        raise RepairError("Refusing to modify production database without explicit production opt-in")

    if apply:
        connection = sqlite3.connect(database)
    else:
        connection = sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute("BEGIN IMMEDIATE" if apply else "BEGIN")
        # Task 7 must not inspect or mutate legacy Exercise repairs, even if pending.
        states = [] if lessons_only else _database_state(connection, content_root)
        lesson_states, lesson_conflicts, lesson_summary = _lesson_example_states(connection, content_root)
        if apply and lesson_conflicts:
            first = lesson_conflicts[0]
            raise RepairError(f"Lesson conflict for {first.get('lessonId') or first.get('file')}: {first['reason']}")
        output = []
        lesson_output = []
        updated = 0
        updated_lessons = 0
        backup_path = None
        has_pending = any(state["pending"] for state in states) or any(state["pending"] for state in lesson_states)
        if production and has_pending:
            timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            backup_path = database.with_name(f"{database.stem}.pre-repair-{timestamp}{database.suffix}")
            # BEGIN IMMEDIATE keeps this verified snapshot and repair in one write-freeze window.
            backup_database(str(database), str(backup_path))
        for state in states:
            repair = state["repair"]
            row_id, external_id, lesson_id, content_source_id, _, _, field, _, new, expected_skill = repair
            status = "already_applied" if not state["pending"] else "would_update"
            if state["pending"] and apply:
                if field == "skill":
                    result = connection.execute(
                        "UPDATE Exercise SET skill = ? WHERE id = ? AND externalId = ? AND lessonId = ? "
                        "AND contentSourceId = ? AND source = 'USER_IMPORTED' AND skill = ?",
                        (new, row_id, external_id, lesson_id, content_source_id, state["raw_old_value"]),
                    )
                else:
                    answer_key = dict(state["answer_key"])
                    answer_key["answer"] = new
                    new_answer_key = json.dumps(answer_key, ensure_ascii=False, separators=(",", ":"))
                    payload = dict(state["payload"])
                    payload["explanation"] = state["source_explanation"]
                    new_payload = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
                    result = connection.execute(
                        "UPDATE Exercise SET answerKeyJson = ?, payloadJson = ? WHERE id = ? AND externalId = ? AND lessonId = ? "
                        "AND contentSourceId = ? AND source = 'USER_IMPORTED' AND skill = ? AND answerKeyJson = ? AND payloadJson = ?",
                        (new_answer_key, new_payload, row_id, external_id, lesson_id, content_source_id, expected_skill,
                         state["raw_old_value"], state["raw_payload"]),
                    )
                if result.rowcount != 1:
                    raise RepairError(f"Exercise changed during repair: {external_id}")
                status = "updated"
                updated += 1
            output.append({
                "id": row_id,
                "externalId": external_id,
                "field": field,
                "current": state["current"],
                "expected": new,
                "status": status,
            })
        for lesson_state in lesson_states:
            lesson_status = "already_applied" if not lesson_state["pending"] else "would_update"
            if lesson_state["pending"] and apply:
                result = connection.execute(
                    "UPDATE Lesson SET bodyMarkdown = ? WHERE id = ? AND contentSourceId = ? "
                    "AND lessonType = 'DERIVED' AND title = ? AND skill IS ? "
                    "AND objectivesJson = ? AND provenanceJson = ? AND bodyMarkdown = ?",
                    (
                        lesson_state["newBody"],
                        lesson_state["lessonId"],
                        lesson_state["contentSourceId"],
                        lesson_state["title"],
                        lesson_state["skill"],
                        lesson_state["objectivesJson"],
                        lesson_state["provenanceJson"],
                        lesson_state["oldBody"],
                    ),
                )
                if result.rowcount != 1:
                    raise RepairError(f"Lesson changed during repair: {lesson_state['lessonId']}")
                lesson_status = "updated"
                updated_lessons += 1
            lesson_output.append({
                "id": lesson_state["lessonId"],
                "file": lesson_state["file"],
                "sourceId": lesson_state["sourceId"],
                "inputSha256": lesson_state["inputSha256"],
                "sourceEvidence": lesson_state["sourceEvidence"],
                "exampleEntries": lesson_state["exampleEntries"],
                "missingExampleStrings": 0 if lesson_status == "updated" else lesson_state["missingExampleStrings"],
                "status": lesson_status,
            })
        if apply:
            connection.commit()
        else:
            connection.rollback()
        return {
            "mode": "apply" if apply else "report",
            "scope": "lessons-only" if lessons_only else "legacy-and-lessons",
            "database": str(database),
            "backup": str(backup_path) if backup_path else None,
            "updated": updated,
            "updatedLessons": updated_lessons,
            "repairs": output,
            "lessonSummary": {
                **lesson_summary,
                "missingExampleStrings": sum(item["missingExampleStrings"] for item in lesson_output),
                "wouldUpdate": sum(1 for item in lesson_output if item["status"] == "would_update"),
                "updated": updated_lessons,
                "alreadyApplied": sum(1 for item in lesson_output if item["status"] == "already_applied"),
                "conflicts": len(lesson_conflicts),
            },
            "lessonRepairs": lesson_output,
            "lessonConflicts": lesson_conflicts,
        }
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Report or safely repair verified derived-content exercises and lesson concept examples.")
    parser.add_argument("--database", type=Path, required=True, help="existing SQLite database target (explicitly required)")
    parser.add_argument("--content-root", type=Path, default=ROOT, help="repository content root (default: repo root)")
    parser.add_argument("--apply", action="store_true", help="apply guarded updates; production requires --allow-production")
    parser.add_argument("--lessons-only", action="store_true", help="repair lesson examples only; never inspect or update legacy Exercise targets")
    parser.add_argument("--allow-production", action="store_true", help="explicitly allow production updates after a verified timestamped backup")
    arguments = parser.parse_args(argv)
    try:
        result = repair_database(
            arguments.database,
            arguments.apply,
            content_root=arguments.content_root,
            allow_production=arguments.allow_production,
            lessons_only=arguments.lessons_only,
        )
    except (OSError, sqlite3.Error, RepairError) as error:
        print(f"repair_derived_content: {error}", file=sys.stderr)
        return 1
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0



if __name__ == "__main__":
    raise SystemExit(main())
