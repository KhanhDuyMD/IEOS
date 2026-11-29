from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
import unicodedata
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable


REPORT_SCHEMA = "mock-content-pilot-v1"
REQUIRED_COUNTS = {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3}
SKILLS = tuple(REQUIRED_COUNTS)
ANSWER_KEY_SKILLS = ("LISTENING", "READING")
REQUIRED_PARTS = {"WRITING": {"TASK_1", "TASK_2"}, "SPEAKING": {"PART_1", "PART_2", "PART_3"}}
SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
SKILL_ALIASES = {skill: skill for skill in SKILLS}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def text(value: Any) -> str | None:
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def non_empty(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, dict)):
        return bool(value)
    return True


def unique(values: Iterable[str]) -> list[str]:
    result: list[str] = []
    for value in values:
        if value not in result:
            result.append(value)
    return result


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalize_skill(value: Any) -> str | None:
    candidate = text(value)
    if not candidate:
        return None
    return SKILL_ALIASES.get(candidate.upper().replace(" ", "_"))


def string_values(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value.strip()] if value.strip() else []
    if isinstance(value, list):
        return [item for part in value for item in string_values(part)]
    if isinstance(value, dict):
        return [
            item
            for key in ("ref", "path", "file", "id", "sourceId", "source_id", "relativePath", "absolutePath")
            for item in string_values(value.get(key))
        ]
    return []


def reference_values(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value.strip()] if value.strip() else []
    if isinstance(value, list):
        return [item for part in value for item in reference_values(part)]
    if isinstance(value, dict):
        return [item for key in ("ref", "path", "file", "relativePath", "absolutePath") for item in reference_values(value.get(key))]
    return []


def nested_records(contexts: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for context in contexts:
        result.append(context)
        for key in ("provenance", "source", "sources", "stimulus", "stimuli", "answerKey", "answer_key", "promptProvenance"):
            value = context.get(key)
            if isinstance(value, dict):
                result.append(value)
            elif isinstance(value, list):
                result.extend(item for item in value if isinstance(item, dict))
    return result


def refs(contexts: Iterable[dict[str, Any]], kind: str) -> list[str]:
    keys = (
        ("audioRef", "audioRefs", "audioPath", "audioFile", "audio")
        if kind == "AUDIO"
        else ("passageRef", "passageRefs", "passagePath", "passageFile", "passage")
    )
    result: list[str] = []
    for context in nested_records(contexts):
        for key in keys:
            result.extend(reference_values(context.get(key)))
        for key in ("stimulus", "stimuli"):
            value = context.get(key)
            values = [value] if isinstance(value, dict) else value if isinstance(value, list) else []
            for item in values:
                if not isinstance(item, dict):
                    continue
                item_kind = text(item.get("kind"))
                if item_kind and item_kind.upper() != kind:
                    continue
                result.extend(reference_values(item))
    return unique(result)


def source_ids(contexts: Iterable[dict[str, Any]]) -> list[str]:
    result: list[str] = []
    for context in nested_records(contexts):
        for key in ("sourceId", "source_id", "sourceIds", "source_ids", "contentSourceId", "audioSourceId", "passageSourceId"):
            result.extend(string_values(context.get(key)))
        provenance = context.get("provenance")
        if isinstance(provenance, dict):
            result.extend(string_values(provenance.get("sourceIds")))
    return unique(result)


def hashes(contexts: Iterable[dict[str, Any]]) -> list[str]:
    result: list[str] = []
    for context in nested_records(contexts):
        values: list[str] = []
        for key in ("sha256", "sourceSha256", "sourceHash", "hash", "contentHash", "audioSha256", "passageSha256"):
            values.extend(string_values(context.get(key)))
        provenance = context.get("provenance")
        if isinstance(provenance, dict):
            for key in ("sha256", "sourceSha256", "sourceHash", "hash"):
                values.extend(string_values(provenance.get(key)))
        for key in ("locator", "locators"):
            values.extend(string_values(context.get(key)))
        for value in values:
            if SHA256_RE.fullmatch(value):
                result.append(value)
            result.extend(re.findall(r"sha256[=:]\s*([0-9a-f]{64})", value, re.IGNORECASE))
    return unique(result)


def locators(contexts: Iterable[dict[str, Any]]) -> list[str]:
    result: list[str] = []
    for context in nested_records(contexts):
        for key in ("locator", "locators", "page", "pages", "section", "position"):
            result.extend(string_values(context.get(key)))
    return unique(result)


def valid_answer_key(value: Any) -> bool:
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return math.isfinite(value)
    return isinstance(value, list) and bool(value) and all(
        (isinstance(item, str) and bool(item.strip())) or (isinstance(item, (int, float)) and not isinstance(item, bool) and math.isfinite(item))
        for item in value
    )


def answer_value(question: dict[str, Any]) -> Any:
    for key in ("answer", "answer_key", "key", "correctAnswer", "answerKey"):
        value = question.get(key)
        if valid_answer_key(value):
            return value
    return None


def answer_matches_source_text(answer: Any, source_text: Any) -> bool:
    if not isinstance(source_text, str) or not source_text.strip() or not valid_answer_key(answer):
        return False
    normalize = lambda value: re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(value))).strip().lower()
    expected = normalize(source_text)
    answers = answer if isinstance(answer, list) else [answer]
    return any(normalize(value) == expected for value in answers)


def answer_key_evidence_matches(question: dict[str, Any], evidence: Any) -> bool:
    if not isinstance(evidence, dict):
        return False
    page = evidence.get("pdfPage")
    key_question = evidence.get("question")
    item_question = question.get("questionNumber")
    if any(not isinstance(value, int) or isinstance(value, bool) for value in (page, key_question, item_question)):
        return False
    locator = text(evidence.get("locator"))
    return page > 0 and key_question > 0 and key_question == item_question and locator == f"pdf-page={page};question={key_question}"


def question_id(question: dict[str, Any]) -> str | None:
    for key in ("id", "questionId", "question_id", "externalId"):
        value = text(question.get(key))
        if value:
            return value
    return None


def is_practice_only(*contexts: dict[str, Any]) -> bool:
    return any(
        record.get("practiceOnly") is True
        or isinstance(record.get("payload"), dict) and record["payload"].get("practiceOnly") is True
        for context in contexts
        for record in nested_records([context])
    )


def question_part(skill: str, question: dict[str, Any], section: dict[str, Any], form: dict[str, Any]) -> str | None:
    text_value = " ".join(
        str(context[key])
        for context in (question, section, form)
        for key in ("part", "task", "exerciseType", "type", "title")
        if isinstance(context.get(key), str)
    ).upper().replace("-", "_")
    match = re.search(r"TASK[_\s]*([12])|PART[_\s]*([123])", text_value)
    if not match:
        return None
    return f"TASK_{match.group(1)}" if skill == "WRITING" and match.group(1) else f"PART_{match.group(2)}" if skill == "SPEAKING" and match.group(2) else None


def source_hashes(contexts: Iterable[dict[str, Any]], source_id: str) -> list[str]:
    result: list[str] = []
    hash_keys = ("sha256", "sourceSha256", "sourceHash", "hash", "contentHash", "audioSha256", "passageSha256")
    id_keys = ("sourceId", "source_id", "sourceIds", "source_ids", "contentSourceId", "audioSourceId", "passageSourceId")
    for record in nested_records(contexts):
        if source_id in [item for key in id_keys for item in string_values(record.get(key))]:
            for key in hash_keys:
                result.extend(string_values(record.get(key)))
    return unique(value.lower() for value in result if SHA256_RE.fullmatch(value))


def valid_prompt(question: dict[str, Any]) -> bool:
    return any(non_empty(question.get(key)) for key in ("promptMarkdown", "promptText", "prompt", "questionText", "text"))


def question_list(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    if isinstance(value, dict):
        return [item for item in value.values() if isinstance(item, dict)]
    return []


def form_payload(data: dict[str, Any]) -> dict[str, Any]:
    nested = data.get("form")
    return nested if isinstance(nested, dict) else data


def form_id(data: dict[str, Any]) -> str | None:
    form = form_payload(data)
    for key in ("formId", "form_id", "mockFormId", "mock_form_id", "testId", "test_id", "id"):
        value = text(form.get(key))
        if value:
            return value
    return None


def question_rows(data: dict[str, Any]) -> list[tuple[str | None, dict[str, Any], dict[str, Any], dict[str, Any]]]:
    form = form_payload(data)
    rows: list[tuple[str | None, dict[str, Any], dict[str, Any], dict[str, Any]]] = []
    top_questions = question_list(form.get("questions"))
    for question in top_questions:
        rows.append((normalize_skill(question.get("skill") or form.get("skill")), form, {}, question))

    sections = form.get("sections")
    if isinstance(sections, dict):
        section_items = [{"skill": key, **value} for key, value in sections.items() if isinstance(value, dict)]
    else:
        section_items = [item for item in sections or [] if isinstance(item, dict)]
    for section in section_items:
        skill = normalize_skill(section.get("skill") or section.get("name") or section.get("section"))
        for question in question_list(section.get("questions") or section.get("items")):
            rows.append((skill or normalize_skill(question.get("skill")), form, section, question))

    for skill in SKILLS:
        value = form.get(skill) or form.get(skill.lower())
        for question in question_list(value):
            rows.append((skill, form, {}, question))
    return rows


def looks_like_form(data: Any) -> bool:
    if not isinstance(data, dict):
        return False
    return bool(question_rows(data))


def discover_forms(root: Path, content_root: Path, manifest: Path | None) -> list[dict[str, Any]]:
    paths = [manifest] if manifest else sorted(content_root.rglob("*.json"))
    forms: list[dict[str, Any]] = []
    for path in paths:
        if not path or not path.is_file() or path.name in {"source_catalog.json", "rights_override.json"}:
            continue
        try:
            data = read_json(path)
        except (OSError, json.JSONDecodeError):
            continue
        entries = data.get("forms") if isinstance(data, dict) else None
        candidates = entries if isinstance(entries, list) else [data]
        for entry in candidates:
            if isinstance(entry, dict) and form_id(entry) and looks_like_form(entry):
                try:
                    display_path = path.relative_to(root).as_posix()
                except ValueError:
                    display_path = str(path)
                forms.append({"path": display_path, "data": entry})
    return forms


def catalog_indexes(catalog: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    by_id: dict[str, dict[str, Any]] = {}
    by_ref: dict[str, dict[str, Any]] = {}
    for item in catalog.get("files", []):
        if not isinstance(item, dict):
            continue
        source_id = text(item.get("sourceId"))
        if not source_id:
            continue
        by_id[source_id] = item
        for key in ("relativePath", "absolutePath"):
            value = text(item.get(key))
            if value:
                by_ref[value.replace("\\", "/").lower()] = item
    return by_id, by_ref


def resolve_source(ref: str, by_id: dict[str, dict[str, Any]], by_ref: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    normalized = ref.replace("\\", "/").lower()
    return by_id.get(ref) or by_ref.get(normalized)


def verify_sources(
    refs_for_kind: list[str],
    contexts: list[dict[str, Any]],
    kind: str,
    by_id: dict[str, dict[str, Any]],
    by_ref: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str]]:
    errors: list[str] = []
    reports: list[dict[str, Any]] = []
    declared_ids = source_ids(contexts)
    for ref in refs_for_kind:
        source = resolve_source(ref, by_id, by_ref)
        if not source and kind == "PASSAGE":
            source = next((by_id[source_id] for source_id in declared_ids if source_id in by_id and str(by_id[source_id].get("kind", "")).lower() != "audio"), None)
        if not source:
            errors.append(f"{kind} ref has no catalog source: {ref}")
            continue
        if source.get("sourceId") not in declared_ids:
            errors.append(f"{kind} ref source is not declared in provenance: {source.get('sourceId')}")
        source_kind = str(source.get("kind", "")).lower()
        if kind == "AUDIO" and source_kind != "audio":
            errors.append(f"audio ref resolves to non-audio source: {source.get('sourceId')}")
        if kind == "PASSAGE" and source_kind == "audio":
            errors.append(f"passage ref resolves to audio source: {source.get('sourceId')}")
        path_value = text(source.get("absolutePath"))
        source_path = Path(path_value) if path_value else None
        exists = bool(source_path and source_path.is_file())
        observed_hash = sha256_file(source_path) if exists else None
        catalog_hash = text(source.get("sha256"))
        declared_hashes = source_hashes(contexts, str(source.get("sourceId", "")))
        declared_hash = declared_hashes[0] if len(declared_hashes) == 1 else None
        if len(declared_hashes) != 1:
            errors.append(f"{kind} ref needs one source-specific hash: {source.get('sourceId')}")
        if catalog_hash and declared_hash and catalog_hash.lower() != declared_hash:
            errors.append(f"declared/catalog hash mismatch: {source.get('sourceId')}")
        if catalog_hash and observed_hash and catalog_hash.lower() != observed_hash.lower():
            errors.append(f"source hash mismatch: {source.get('sourceId')}")
        if declared_hash and observed_hash and declared_hash != observed_hash.lower():
            errors.append(f"declared/observed hash mismatch: {source.get('sourceId')}")
        effective_hash = declared_hash or catalog_hash
        if not effective_hash:
            errors.append(f"missing source hash: {source.get('sourceId')}")
        elif not SHA256_RE.fullmatch(effective_hash):
            errors.append(f"invalid source hash: {source.get('sourceId')}")
        if not exists:
            errors.append(f"source file missing: {source.get('sourceId')}")
        reports.append(
            {
                "ref": ref,
                "sourceId": source.get("sourceId"),
                "relativePath": source.get("relativePath"),
                "kind": source.get("kind"),
                "exists": exists,
                "catalogSha256": catalog_hash,
                "observedSha256": observed_hash,
                "declaredSha256": declared_hash,
            }
        )
    return reports, errors


def validate_form(
    item: dict[str, Any],
    root: Path,
    by_id: dict[str, dict[str, Any]],
    by_ref: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    data = item["data"]
    rows = question_rows(data)
    counts = {skill: 0 for skill in SKILLS}
    seen: dict[str, set[str]] = {skill: set() for skill in SKILLS}
    all_seen: set[str] = set()
    answer_counts = {skill: 0 for skill in SKILLS}
    part_counts: dict[str, set[str]] = {skill: set() for skill in REQUIRED_PARTS}
    stimulus_counts = {"AUDIO": 0, "PASSAGE": 0}
    provenance_counts = {"source": 0, "locator": 0, "hash": 0}
    errors: list[str] = []
    source_reports: list[dict[str, Any]] = []
    verification = data.get("verification")
    answer_key_source = data.get("answerKey")
    answer_source = by_id.get(str(answer_key_source.get("sourceId"))) if isinstance(answer_key_source, dict) else None
    if (
        not isinstance(verification, dict)
        or verification.get("status") != "PASS"
        or verification.get("answersPresent") is not True
        or verification.get("provenanceVerified") is not True
        or not isinstance(verification.get("checkedItems"), dict)
        or any(verification["checkedItems"].get(skill) != REQUIRED_COUNTS[skill] for skill in ANSWER_KEY_SKILLS)
        or not answer_source
        or answer_key_source.get("sourceSha256") != answer_source.get("sha256")
        or answer_key_source.get("sourcePath") != answer_source.get("relativePath")
    ):
        errors.append("Form lacks a passing answer-key verification record tied to a catalog source hash")
    answer_pages = answer_key_source.get("pdfPages") if isinstance(answer_key_source, dict) else {}
    if not isinstance(answer_pages, dict):
        answer_pages = {}
    if not form_id(data):
        errors.append("Form is missing formId")
    for skill, form, section, question in rows:
        if skill not in REQUIRED_COUNTS:
            errors.append(f"question has unsupported or missing skill: {question_id(question) or '<missing-id>'}")
            continue
        if is_practice_only(form, section, question):
            continue
        counts[skill] += 1
        identifier = question_id(question)
        if not identifier:
            errors.append(f"{skill} question missing ID")
        elif identifier in all_seen:
            errors.append(f"{skill} duplicate question ID: {identifier}")
        else:
            seen[skill].add(identifier)
            all_seen.add(identifier)
        if skill in ANSWER_KEY_SKILLS and valid_answer_key(answer_value(question)):
            answer_counts[skill] += 1
        if skill in ANSWER_KEY_SKILLS:
            key_evidence = next((question[key] for key in ("answerKeyProvenance", "answer_key_provenance", "answerKey", "answer_key") if isinstance(question.get(key), dict)), None)
            if not key_evidence or not source_ids([key_evidence]) or not locators([key_evidence]):
                errors.append(f"{skill} question missing answer-key source/locator: {identifier or '<missing-id>'}")
            elif not answer_key_evidence_matches(question, key_evidence):
                errors.append(f"{skill} answer-key locator does not match its page/question: {identifier or '<missing-id>'}")
            elif (
                not isinstance(answer_key_source, dict)
                or key_evidence.get("sourceId") != answer_key_source.get("sourceId")
                or key_evidence.get("sourcePath") != answer_key_source.get("sourcePath")
                or key_evidence.get("pdfPage") != answer_pages.get(skill)
            ):
                errors.append(f"{skill} answer-key source/page differs from the verified manifest: {identifier or '<missing-id>'}")
            if not answer_matches_source_text(answer_value(question), question.get("answerKeyText")):
                errors.append(f"{skill} answer does not match source answer-key text: {identifier or '<missing-id>'}")
        if not valid_prompt(question):
            errors.append(f"{skill} question missing prompt: {identifier or '<missing-id>'}")
        if skill in REQUIRED_PARTS:
            part = question_part(skill, question, section, form)
            if part:
                part_counts[skill].add(part)
            else:
                errors.append(f"{skill} question missing valid part/task: {identifier or '<missing-id>'}")
        contexts = [form, section, question]
        provenance_counts["source"] += int(bool(source_ids(contexts)))
        provenance_counts["locator"] += int(bool(locators(contexts)))
        provenance_counts["hash"] += int(bool(hashes(contexts)))
        required_kind = "AUDIO" if skill == "LISTENING" else "PASSAGE" if skill == "READING" else None
        required_refs = refs(contexts, required_kind) if required_kind else []
        if required_kind and required_refs:
            stimulus_counts[required_kind] += 1
        elif required_kind:
            errors.append(f"{skill} question missing {required_kind.lower()} reference: {identifier or '<missing-id>'}")
        if not source_ids(contexts):
            errors.append(f"{skill} question missing sourceId: {identifier or '<missing-id>'}")
        if not locators(contexts):
            errors.append(f"{skill} question missing provenance locator: {identifier or '<missing-id>'}")
        for source_id in source_ids(contexts):
            source = by_id.get(source_id)
            if not source:
                errors.append(f"{skill} question provenance source missing from catalog: {source_id}")
                continue
            declared = source_hashes(contexts, source_id)
            if len(declared) != 1:
                errors.append(f"{skill} question needs one valid hash for source: {source_id}")
                continue
            path_value = text(source.get("absolutePath"))
            source_path = Path(path_value) if path_value else None
            if not source_path or not source_path.is_file():
                errors.append(f"{skill} provenance source file missing: {source_id}")
                continue
            observed_hash = sha256_file(source_path)
            catalog_hash = text(source.get("sha256"))
            if declared[0] != observed_hash.lower() or catalog_hash and declared[0] != catalog_hash.lower():
                errors.append(f"{skill} provenance source hash mismatch: {source_id}")
        if required_kind:
            reports, source_errors = verify_sources(required_refs, contexts, required_kind, by_id, by_ref)
            source_reports.extend(reports)
            errors.extend(f"{identifier or '<missing-id>'}: {error}" for error in source_errors)

    for skill, required in REQUIRED_COUNTS.items():
        if counts[skill] != required:
            errors.append(f"{skill} requires exactly {required} questions; found {counts[skill]}")
        if skill in ANSWER_KEY_SKILLS and answer_counts[skill] != counts[skill]:
            errors.append(f"{skill} answer keys incomplete: {answer_counts[skill]}/{counts[skill]}")
        if skill in REQUIRED_PARTS and part_counts[skill] != REQUIRED_PARTS[skill]:
            errors.append(f"{skill} parts incomplete: {sorted(part_counts[skill])}")
    if stimulus_counts["AUDIO"] != counts["LISTENING"]:
        errors.append(f"LISTENING audio refs incomplete: {stimulus_counts['AUDIO']}/{counts['LISTENING']}")
    if stimulus_counts["PASSAGE"] != counts["READING"]:
        errors.append(f"READING passage refs incomplete: {stimulus_counts['PASSAGE']}/{counts['READING']}")
    errors = unique(errors)
    return {
        "path": item["path"],
        "formId": form_id(data),
        "questionCounts": counts,
        "uniqueQuestionIdCounts": {skill: len(seen[skill]) for skill in SKILLS},
        "answerKeyCounts": answer_counts,
        "partCounts": {skill: sorted(parts) for skill, parts in part_counts.items()},
        "stimulusQuestionCounts": stimulus_counts,
        "sourceCount": len({str(report.get('sourceId')) for report in source_reports}),
        "sourceHashCounts": {
            "verified": sum(int(bool(report.get("catalogSha256") or report.get("declaredSha256"))) for report in source_reports),
            "required": len(source_reports),
        },
        "provenanceCounts": provenance_counts,
        "sourceReports": source_reports,
        "blockers": errors[:100],
        "readyForImport": not errors,
    }


def derived_summary(content_root: Path) -> dict[str, Any]:
    summary = {
        "files": 0,
        "lessons": 0,
        "exerciseCounts": {skill: 0 for skill in SKILLS},
        "questionIdCounts": {skill: 0 for skill in SKILLS},
        "uniqueQuestionIdCounts": {skill: 0 for skill in SKILLS},
        "answerCounts": {skill: 0 for skill in SKILLS},
        "audioRefs": 0,
        "passageRefs": 0,
        "questionIds": 0,
        "provenanceSourceIds": 0,
        "provenanceLocators": 0,
    }
    question_ids: set[str] = set()
    question_ids_by_skill: dict[str, set[str]] = {skill: set() for skill in SKILLS}
    for path in sorted((content_root / "derived").rglob("*.json")):
        try:
            lesson = read_json(path)
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(lesson, dict):
            continue
        summary["files"] += 1
        skills = [normalize_skill(value) for value in lesson.get("skills", [])]
        skills = [skill for skill in skills if skill in REQUIRED_COUNTS]
        exercises = lesson.get("exercises", []) if isinstance(lesson.get("exercises"), list) else []
        summary["lessons"] += 1
        provenance = lesson.get("provenance") if isinstance(lesson.get("provenance"), dict) else {}
        summary["provenanceSourceIds"] += len(string_values(provenance.get("sourceIds")))
        summary["provenanceLocators"] += len(string_values(provenance.get("locators")))
        for exercise in exercises:
            if not isinstance(exercise, dict):
                continue
            if is_practice_only(lesson, exercise):
                continue
            for skill in skills:
                summary["exerciseCounts"][skill] += 1
                identifier = question_id(exercise)
                if identifier:
                    summary["questionIdCounts"][skill] += 1
                    question_ids.add(identifier)
                    question_ids_by_skill[skill].add(identifier)
                summary["answerCounts"][skill] += int(non_empty(answer_value(exercise)))
                summary["audioRefs"] += len(refs([exercise], "AUDIO"))
                summary["passageRefs"] += len(refs([exercise], "PASSAGE"))
    summary["questionIds"] = len(question_ids)
    summary["uniqueQuestionIdCounts"] = {skill: len(ids) for skill, ids in question_ids_by_skill.items()}
    return summary


def catalog_summary(catalog: dict[str, Any]) -> dict[str, int]:
    files = [item for item in catalog.get("files", []) if isinstance(item, dict)]
    audio = [item for item in files if item.get("kind") == "audio"]
    passage = [
        item
        for item in files
        if item.get("kind") != "audio" and "READING" in (item.get("skills") or [])
    ]
    return {
        "files": len(files),
        "existingFiles": sum(
            int(bool(text(item.get("absolutePath")) and Path(str(item["absolutePath"])).is_file()))
            for item in files
        ),
        "audioAssets": len(audio),
        "audioAssetsWithoutSha256": sum(int(not text(item.get("sha256"))) for item in audio),
        "passageSources": len(passage),
        "answerKeyFiles": sum(int(item.get("role") == "answer-key") for item in files),
        "filesWithSha256": sum(int(bool(text(item.get("sha256")))) for item in files),
    }


def build_report(args: argparse.Namespace) -> dict[str, Any]:
    root = Path(args.root).resolve()
    content_root = Path(args.content_root or root / "content").resolve()
    catalog_path = Path(args.catalog or content_root / "source_catalog.json").resolve()
    catalog = read_json(catalog_path)
    by_id, by_ref = catalog_indexes(catalog)
    manifest = Path(args.manifest).resolve() if args.manifest else None
    forms = discover_forms(root, content_root, manifest)
    candidates = [validate_form(item, root, by_id, by_ref) for item in forms]
    selected = next((candidate for candidate in candidates if candidate["readyForImport"]), candidates[0] if candidates else None)
    blockers: list[str] = []
    if not candidates:
        blockers.append("No Mock form mapping found in content JSON; derived lessons are not form mappings.")
        blockers.append("Listening and Reading question IDs, answer keys, audio/passage refs, source hashes, and provenance are not mapped to one form.")
        blockers.append("Catalog answer-key files and media assets have no question-level form mapping.")
    if selected and not selected["readyForImport"]:
        blockers.extend(selected["blockers"])
    observed = derived_summary(content_root)
    if not candidates:
        if observed["exerciseCounts"]["LISTENING"] < REQUIRED_COUNTS["LISTENING"]:
            blockers.append(
                f"Derived Listening content has {observed['exerciseCounts']['LISTENING']}/{REQUIRED_COUNTS['LISTENING']} exercises; no full form."
            )
        if observed["exerciseCounts"]["READING"] < REQUIRED_COUNTS["READING"]:
            blockers.append(
                f"Derived Reading content has {observed['exerciseCounts']['READING']}/{REQUIRED_COUNTS['READING']} exercises; no full form."
            )
        if observed["audioRefs"] == 0:
            blockers.append("No audio reference exists in derived Listening exercises.")
        if observed["passageRefs"] == 0:
            blockers.append("No passage reference exists in derived Reading exercises.")
    invariant_fail_detail = "No candidate form mapping exists."
    form_invariants = {
        "requiredCounts": {"status": "FAIL" if not selected else "PASS" if all(selected["questionCounts"][skill] == REQUIRED_COUNTS[skill] for skill in SKILLS) else "FAIL", "detail": invariant_fail_detail if not selected else selected["questionCounts"]},
        "questionIds": {"status": "FAIL" if not selected else "PASS" if all(selected["uniqueQuestionIdCounts"][skill] == selected["questionCounts"][skill] for skill in SKILLS) else "FAIL", "detail": invariant_fail_detail if not selected else selected["uniqueQuestionIdCounts"]},
        "answerKeys": {"status": "FAIL" if not selected else "PASS" if all(selected["answerKeyCounts"][skill] == selected["questionCounts"][skill] for skill in ANSWER_KEY_SKILLS) else "FAIL", "detail": invariant_fail_detail if not selected else selected["answerKeyCounts"]},
        "requiredParts": {"status": "FAIL" if not selected else "PASS" if all(set(selected["partCounts"][skill]) == REQUIRED_PARTS[skill] for skill in REQUIRED_PARTS) else "FAIL", "detail": invariant_fail_detail if not selected else selected["partCounts"]},
        "audioRefs": {"status": "FAIL" if not selected else "PASS" if selected["stimulusQuestionCounts"]["AUDIO"] == selected["questionCounts"]["LISTENING"] else "FAIL", "detail": invariant_fail_detail if not selected else selected["stimulusQuestionCounts"]["AUDIO"]},
        "passageRefs": {"status": "FAIL" if not selected else "PASS" if selected["stimulusQuestionCounts"]["PASSAGE"] == selected["questionCounts"]["READING"] else "FAIL", "detail": invariant_fail_detail if not selected else selected["stimulusQuestionCounts"]["PASSAGE"]},
        "sourceHashProvenance": {"status": "FAIL" if not selected or not selected["readyForImport"] else "PASS", "detail": invariant_fail_detail if not selected else "See candidate blockers."},
    }
    return {
        "schemaVersion": REPORT_SCHEMA,
        "generatedAt": utc_now(),
        "mode": "DRY-RUN",
        "root": str(root),
        "catalogPath": str(catalog_path),
        "catalog": catalog_summary(catalog),
        "contentRoot": str(content_root),
        "manifest": str(manifest) if manifest else None,
        "databaseImportAttempted": False,
        "sqliteWrites": False,
        "importPerformed": False,
        "resetPerformed": False,
        "requiredCounts": REQUIRED_COUNTS,
        "candidateFormCount": len(candidates),
        "selectedForm": selected,
        "candidateForms": candidates,
        "formInvariants": form_invariants,
        "observedDerived": observed,
        "blockers": unique(blockers),
        "readyForImport": bool(selected and selected["readyForImport"] and not blockers),
        "gateRule": "readyForImport=true only when one form has exact four-skill counts and parts, unique IDs, valid Listening/Reading answer keys, mapped stimuli, and verified source/hash provenance for every question.",
    }


def self_check() -> None:
    assert SHA256_RE.fullmatch("a" * 64)
    assert not SHA256_RE.fullmatch("bad")
    assert valid_answer_key("answer") and valid_answer_key(["one", 2])
    assert not valid_answer_key(" ") and not valid_answer_key([]) and not valid_answer_key(["one", None]) and not valid_answer_key(float("nan"))
    assert answer_matches_source_text(["The answer", "alternate"], " the   ANSWER ")
    assert answer_matches_source_text("Straße", "STRAẞE")
    assert not answer_matches_source_text("different", "The answer")
    aliased = {"correctAnswer": "The answer", "answerKeyText": "The answer"}
    assert answer_matches_source_text(answer_value(aliased), aliased["answerKeyText"])
    text_only = {"answerKeyText": "The answer"}
    assert not answer_matches_source_text(answer_value(text_only), text_only["answerKeyText"])
    assert answer_key_evidence_matches({"questionNumber": 1}, {"pdfPage": 8, "question": 1, "locator": "pdf-page=8;question=1"})
    assert not answer_key_evidence_matches({"questionNumber": 1}, {"pdfPage": 8, "question": 2, "locator": "pdf-page=8;question=1"})
    assert refs([{"audioRef": "audio-1"}], "AUDIO") == ["audio-1"]
    assert hashes([{"locator": "sha256=" + "b" * 64}]) == ["b" * 64]
    assert normalize_skill("listening") == "LISTENING"
    assert resolve_source("missing", {"src-1": {"sourceId": "src-1"}}, {}) is None
    assert question_part("WRITING", {"task": "TASK_2"}, {}, {}) == "TASK_2"
    assert question_part("SPEAKING", {"part": "PART_3"}, {}, {}) == "PART_3"
    assert is_practice_only({"payload": {"practiceOnly": True}})
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        audio_path, pdf_path = root / "audio.mp3", root / "source.pdf"
        audio_path.write_bytes(b"audio")
        pdf_path.write_bytes(b"pdf")
        audio_hash, pdf_hash = sha256_file(audio_path), sha256_file(pdf_path)
        catalog = {"files": [
            {"sourceId": "src-audio", "kind": "audio", "relativePath": "audio.mp3", "absolutePath": str(audio_path), "sha256": audio_hash},
            {"sourceId": "src-pdf", "kind": "pdf", "relativePath": "source.pdf", "absolutePath": str(pdf_path), "sha256": pdf_hash},
        ]}
        provenance = {"sourceId": "src-pdf", "sourcePath": "source.pdf", "sourceSha256": pdf_hash, "locator": "page=1"}
        sections = []
        for skill, required in REQUIRED_COUNTS.items():
            questions = []
            for index in range(required):
                question: dict[str, Any] = {"id": f"{skill}-{index}", "promptMarkdown": "prompt", "provenance": provenance}
                if skill in ANSWER_KEY_SKILLS:
                    question["answer"] = "answer"
                    question["answerKeyText"] = "answer"
                    question["questionNumber"] = index + 1
                    question["answerKey"] = {"sourceId": "src-pdf", "sourcePath": "source.pdf", "pdfPage": 1, "question": index + 1, "locator": f"pdf-page=1;question={index + 1}"}
                if skill == "LISTENING":
                    question.update(audioRef="audio.mp3", audioSourceId="src-audio", audioSha256=audio_hash)
                if skill == "READING":
                    question.update(passageRef="passage-1", passageSourceId="src-pdf", passageSha256=pdf_hash)
                if skill == "WRITING":
                    question["task"] = f"TASK_{index + 1}"
                if skill == "SPEAKING":
                    question["part"] = f"PART_{index + 1}"
                questions.append(question)
            sections.append({"skill": skill, "items": questions})
        form = {
            "formId": "personal-form",
            "sections": sections,
            "verification": {"status": "PASS", "answersPresent": True, "provenanceVerified": True, "checkedItems": {"LISTENING": 40, "READING": 40}},
            "answerKey": {"sourceId": "src-pdf", "sourcePath": "source.pdf", "sourceSha256": pdf_hash, "pdfPages": {"LISTENING": 1, "READING": 1}},
        }
        manifest = root / "form.json"
        manifest.write_text(json.dumps(form), encoding="utf-8")
        catalog_path = root / "catalog.json"
        catalog_path.write_text(json.dumps(catalog), encoding="utf-8")
        content_root = root / "content"
        content_root.mkdir()
        (content_root / "rights_override.json").write_text('{"rightsStatus":"RESTRICTED"}', encoding="utf-8")
        report = build_report(argparse.Namespace(root=root, content_root=content_root, catalog=catalog_path, manifest=manifest))
        assert report["readyForImport"] and "rights" not in report
        practice_form = json.loads(json.dumps(form))
        practice_form["sections"][0]["items"][0]["practiceOnly"] = True
        result = validate_form({"path": "practice", "data": practice_form}, root, *catalog_indexes(catalog))
        assert not result["readyForImport"] and result["questionCounts"]["LISTENING"] == 39
        invalid_form = json.loads(json.dumps(form))
        invalid_form["sections"][0]["items"][0]["answerKeyText"] = " "
        result = validate_form({"path": "invalid-key", "data": invalid_form}, root, *catalog_indexes(catalog))
        assert not result["readyForImport"] and any("does not match source answer-key text" in error for error in result["blockers"])
        unverified_form = json.loads(json.dumps(form))
        unverified_form["verification"]["status"] = "PENDING"
        result = validate_form({"path": "unverified-key", "data": unverified_form}, root, *catalog_indexes(catalog))
        assert not result["readyForImport"] and any("answer-key verification record" in error for error in result["blockers"])
        misattributed_form = json.loads(json.dumps(form))
        misattributed_key = misattributed_form["sections"][0]["items"][0]["answerKey"]
        misattributed_key.update(sourceId="src-audio", sourcePath="audio.mp3")
        result = validate_form({"path": "misattributed-key", "data": misattributed_form}, root, *catalog_indexes(catalog))
        assert not result["readyForImport"] and any("answer-key source/page differs" in error for error in result["blockers"])
    print("SELF-CHECK PASS")


def print_report(report: dict[str, Any]) -> None:
    print(f"Mock content pilot: {report['mode']}")
    print(f"candidate forms: {report['candidateFormCount']}")
    observed = report["observedDerived"]
    print(
        "derived: "
        f"listening={observed['exerciseCounts']['LISTENING']} "
        f"reading={observed['exerciseCounts']['READING']} "
        f"questionIds={observed['questionIds']} "
        f"answers={observed['answerCounts']['LISTENING']}/{observed['answerCounts']['READING']} "
        f"audioRefs={observed['audioRefs']} passageRefs={observed['passageRefs']}"
    )
    catalog = report["catalog"]
    print(
        "catalog: "
        f"files={catalog['files']} existing={catalog['existingFiles']} "
        f"audio={catalog['audioAssets']} passage={catalog['passageSources']} "
        f"answerKeys={catalog['answerKeyFiles']}"
    )
    for blocker in report["blockers"]:
        print(f"blocker: {blocker}")
    print(f"READY FOR IMPORT: {str(report['readyForImport']).lower()} | DB import: NOT RUN")


def main() -> int:
    parser = argparse.ArgumentParser(description="Dry-run Mock Listening/Reading form validator; never writes SQLite.")
    parser.add_argument("--root", type=Path, default=Path(__file__).parents[1])
    parser.add_argument("--content-root", type=Path, default=None)
    parser.add_argument("--catalog", type=Path, default=None)
    parser.add_argument("--manifest", type=Path, default=None, help="Optional form manifest JSON to validate.")
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument("--write", action="store_true", help="Write JSON report; no DB writes.")
    parser.add_argument("--fail-on-not-ready", action="store_true")
    parser.add_argument("--self-check", action="store_true")
    args = parser.parse_args()
    if args.self_check:
        self_check()
        return 0
    try:
        report = build_report(args)
    except (OSError, json.JSONDecodeError, ValueError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2
    print_report(report)
    if args.write:
        output = Path(args.output or Path(args.root) / "scripts" / "mock-pilot-report.json").resolve()
        scripts_dir = (Path(args.root).resolve() / "scripts").resolve()
        if scripts_dir not in output.parents:
            print(f"ERROR: report must stay under {scripts_dir}", file=sys.stderr)
            return 2
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Report: {output}")
    if args.fail_on_not_ready and not report["readyForImport"]:
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
