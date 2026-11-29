#!/usr/bin/env python3
"""Read-only validator for local IELTS Mock form manifests."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any, Iterable


SKILLS = ("LISTENING", "READING", "WRITING", "SPEAKING")
REQUIRED = {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3}
PARTS = {
    "WRITING": {"TASK_1", "TASK_2"},
    "SPEAKING": {"PART_1", "PART_2", "PART_3"},
}
HASH_RE = re.compile(r"^[0-9a-f]{64}$", re.IGNORECASE)


def text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def unique(values: Iterable[str]) -> list[str]:
    result: list[str] = []
    for value in values:
        if value and value not in result:
            result.append(value)
    return result


def strings(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value.strip()] if value.strip() else []
    if isinstance(value, list):
        return [item for part in value for item in strings(part)]
    if isinstance(value, dict):
        return [item for key in ("ref", "path", "file", "id", "sourceId", "source_id", "relativePath", "absolutePath") for item in strings(value.get(key))]
    return []


def records(contexts: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for context in contexts:
        result.append(context)
        for key in ("provenance", "source", "sources", "stimulus", "stimuli"):
            value = context.get(key)
            if isinstance(value, dict):
                result.append(value)
            elif isinstance(value, list):
                result.extend(item for item in value if isinstance(item, dict))
    return result


def values_for(contexts: Iterable[dict[str, Any]], keys: tuple[str, ...]) -> list[str]:
    return unique(item for context in records(contexts) for key in keys for item in strings(context.get(key)))


def refs(contexts: Iterable[dict[str, Any]], kind: str) -> list[str]:
    keys = ("audioRef", "audioRefs", "audioPath", "audioFile", "audio", "audioSourceId") if kind == "AUDIO" else ("passageRef", "passageRefs", "passagePath", "passageFile", "passage", "passageSourceId")
    found: list[str] = []
    for context in records(contexts):
        for key in keys:
            found.extend(strings(context.get(key)))
        for key in ("stimulus", "stimuli"):
            value = context.get(key)
            items = [value] if isinstance(value, dict) else value if isinstance(value, list) else []
            for item in items:
                if not isinstance(item, dict):
                    continue
                item_kind = text(item.get("kind"))
                if item_kind and item_kind.upper() != kind:
                    continue
                found.extend(strings(item))
    return unique(found)


def source_ids(contexts: Iterable[dict[str, Any]]) -> list[str]:
    return values_for(contexts, ("sourceId", "source_id", "sourceIds", "source_ids", "contentSourceId"))


def hashes(contexts: Iterable[dict[str, Any]]) -> list[str]:
    found: list[str] = []
    for value in values_for(contexts, ("sha256", "sourceSha256", "sourceHash", "hash", "contentHash", "audioSha256", "passageSha256", "memberSha256", "archiveSha256", "expectedSha256", "catalogSha256", "locator", "locators")):
        found.extend(re.findall(r"sha256[=:]\s*([0-9a-f]{64})", value, re.IGNORECASE))
        if HASH_RE.fullmatch(value):
            found.append(value.lower())
    return unique(found)


def locators(contexts: Iterable[dict[str, Any]]) -> list[str]:
    return values_for(contexts, ("locator", "locators", "questionLocator", "answerKeyLocator", "passageLocator", "page", "pages", "section", "position"))


def question_id(question: dict[str, Any]) -> str:
    for key in ("id", "questionId", "question_id", "externalId"):
        value = text(question.get(key))
        if value:
            return value
    return ""


def parse_pair_in_either_order(question: dict[str, Any]) -> tuple[tuple[str, str], tuple[str, str]] | None:
    if question.get("answerMode") != "PAIR_IN_EITHER_ORDER":
        return None
    constraint = question.get("answerConstraint") if isinstance(question.get("answerConstraint"), dict) else {}
    raw_answers = question.get("answerCandidates") or constraint.get("answers")
    if not isinstance(raw_answers, list) or len(raw_answers) != 2:
        return None
    norm_answers = [" ".join(text(item).split()).lower() for item in raw_answers]
    if any(not item for item in norm_answers) or norm_answers[0] == norm_answers[1]:
        return None
    raw_questions = constraint.get("questions") or question.get("pairQuestions")
    if not isinstance(raw_questions, list) or len(raw_questions) != 2:
        return None
    q_ids = [text(item) for item in raw_questions]
    if any(not item for item in q_ids) or q_ids[0] == q_ids[1]:
        return None
    identifier = question_id(question)
    if identifier and identifier not in q_ids:
        return None
    return (tuple(sorted(q_ids)), tuple(sorted(norm_answers)))  # type: ignore[return-value]


def answer_value(question: dict[str, Any], contexts: Iterable[dict[str, Any]]) -> Any:
    for key in ("answerKeyText", "answerKey", "answer_key", "answer", "key", "correctAnswer"):
        if key in question and question[key] not in (None, "", [], {}):
            return question[key]
    if question.get("answerMode") == "PAIR_IN_EITHER_ORDER" and question.get("answerCandidates"):
        return question["answerCandidates"]
    identifier = question_id(question)
    for context in contexts:
        for key in ("answerKeys", "answer_keys", "answers"):
            mapping = context.get(key)
            if isinstance(mapping, dict) and identifier in mapping and mapping[identifier] not in (None, "", [], {}):
                return mapping[identifier]
    return None


def form_id(data: dict[str, Any]) -> str:
    for key in ("formId", "form_id", "mockFormId", "mock_form_id", "testId", "test_id", "id"):
        value = text(data.get(key))
        if value:
            return value
    return ""


def normalize_skill(value: Any) -> str:
    candidate = text(value).upper().replace(" ", "_")
    return candidate if candidate in SKILLS else ""


def part(question: dict[str, Any], contexts: Iterable[dict[str, Any]]) -> str:
    hints = " ".join(value for context in contexts for key in ("part", "task", "section", "exerciseType", "type", "title") for value in [text(context.get(key))] if value).upper().replace("-", "_")
    match = re.search(r"TASK[_ ]?([12])|PART[_ ]?([123])", hints)
    if not match:
        return ""
    return f"TASK_{match.group(1)}" if match.group(1) else f"PART_{match.group(2)}"


def question_list(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    if isinstance(value, dict):
        return [item for item in value.values() if isinstance(item, dict)]
    return []


def question_rows(data: dict[str, Any]) -> list[tuple[str, dict[str, Any], dict[str, Any], dict[str, Any]]]:
    rows: list[tuple[str, dict[str, Any], dict[str, Any], dict[str, Any]]] = []
    top = data.get("questions")
    for question in question_list(top):
        rows.append((normalize_skill(question.get("skill") or data.get("skill")), data, {}, question))
    sections = data.get("sections")
    if isinstance(sections, dict):
        section_items = []
        for key, value in sections.items():
            if isinstance(value, dict):
                section_items.append({"skill": key, **value})
            elif isinstance(value, list):
                section_items.append({"skill": key, "items": value})
    else:
        section_items = [item for item in sections or [] if isinstance(item, dict)]
    for section in section_items:
        skill = normalize_skill(section.get("skill") or section.get("name") or section.get("section"))
        for question in question_list(section.get("questions") or section.get("items")):
            rows.append((skill or normalize_skill(question.get("skill")), data, section, question))
    for skill in SKILLS:
        for question in question_list(data.get(skill) or data.get(skill.lower())):
            rows.append((skill, data, {}, question))
    return rows


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_catalog(path: Path) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    by_id: dict[str, dict[str, Any]] = {}
    by_path: dict[str, dict[str, Any]] = {}
    for item in payload.get("files", []):
        if not isinstance(item, dict) or not text(item.get("sourceId")):
            continue
        by_id[text(item["sourceId"])] = item
        for key in ("relativePath", "absolutePath"):
            value = text(item.get(key))
            if value:
                by_path[value.replace("\\", "/").lower()] = item
    return by_id, by_path


def resolve_source(ref: str, by_id: dict[str, dict[str, Any]], by_path: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    return by_id.get(ref) or by_path.get(ref.replace("\\", "/").lower())


def media_value(data: dict[str, Any], section: dict[str, Any], question: dict[str, Any], kind: str) -> tuple[str, dict[str, Any] | None]:
    key = "audioRef" if kind == "AUDIO" else "passageRef"
    value: Any = None
    for context in (question, section, data):
        if key in context:
            value = context[key]
            break
    if isinstance(value, dict):
        return text(value.get("ref") or value.get("path") or value.get("id")), value
    ref = text(value)
    mapping = data.get("audio" if kind == "AUDIO" else "passages")
    if ref and isinstance(mapping, dict) and isinstance(mapping.get(ref), dict):
        return ref, mapping[ref]
    return ref, None


def verify_media(ref: str, metadata: dict[str, Any] | None, kind: str, by_id: dict[str, dict[str, Any]], by_path: dict[str, dict[str, Any]]) -> tuple[bool, dict[str, Any]]:
    if not ref and not metadata:
        return False, {"ref": ref, "kind": kind, "status": "MISSING"}
    meta = metadata or {}
    archive_path = Path(text(meta.get("archivePath")))
    if kind == "AUDIO" and archive_path.is_file() and text(meta.get("member")):
        expected_archive = text(meta.get("archiveSha256"))
        observed_archive = sha256_file(archive_path)
        errors: list[str] = []
        if expected_archive and expected_archive.lower() != observed_archive.lower():
            errors.append("archive hash mismatch")
        member = text(meta.get("member"))
        expected_member = text(meta.get("memberSha256") or meta.get("sha256"))
        observed_member = None
        try:
            with zipfile.ZipFile(archive_path) as archive:
                with archive.open(member) as handle:
                    digest = hashlib.sha256()
                    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                        digest.update(chunk)
                    observed_member = digest.hexdigest()
        except (KeyError, OSError, zipfile.BadZipFile):
            errors.append("archive member missing or unreadable")
        if expected_member and observed_member and expected_member.lower() != observed_member.lower():
            errors.append("member hash mismatch")
        return not errors and bool(expected_archive and expected_member), {"ref": ref, "kind": kind, "status": "PASS" if not errors else "FAIL", "archiveSha256": observed_archive, "memberSha256": observed_member, "errors": errors}
    source_id = text(meta.get("sourceId") or meta.get("catalogSourceId"))
    source_path = text(meta.get("absolutePath") or meta.get("sourceAbsolutePath") or meta.get("sourcePath"))
    source = resolve_source(source_id, by_id, by_path) if source_id else resolve_source(source_path, by_id, by_path)
    if source:
        source_id = text(source.get("sourceId"))
        source_path = text(source.get("absolutePath"))
    path = Path(source_path) if source_path else None
    observed = sha256_file(path) if path and path.is_file() else None
    expected = text(meta.get("sha256") or meta.get("expectedSha256") or meta.get("sourceSha256") or (source or {}).get("sha256"))
    ok = bool(expected and observed and expected.lower() == observed.lower())
    status = "PASS" if ok else "FAIL"
    errors = []
    if not source and not path:
        errors.append("media source not catalog-backed")
    elif not observed:
        errors.append("media file missing")
    elif not expected:
        errors.append("media hash missing")
    elif expected.lower() != observed.lower():
        errors.append("media hash mismatch")
    return ok, {"ref": ref, "kind": kind, "status": status, "sourceId": source_id or None, "expectedSha256": expected or None, "observedSha256": observed, "errors": errors}


def verify_question_source(question: dict[str, Any], by_id: dict[str, dict[str, Any]], by_path: dict[str, dict[str, Any]]) -> tuple[bool, str | None]:
    ids = source_ids([question])
    declared = hashes([question])
    if not ids or not declared:
        return False, "source hash provenance missing"
    for source_id in ids:
        source = resolve_source(source_id, by_id, by_path)
        if not source:
            continue
        source_path = Path(text(source.get("absolutePath")))
        observed = sha256_file(source_path) if source_path.is_file() else None
        expected = text(source.get("sha256")) or declared[0]
        if observed and expected.lower() == observed.lower():
            return True, None
        if observed and expected.lower() != observed.lower():
            return False, "question source hash mismatch"
    return False, "question source not catalog-backed"


def validate_form(item: dict[str, Any], by_id: dict[str, dict[str, Any]], by_path: dict[str, dict[str, Any]]) -> dict[str, Any]:
    data = item["data"]
    rows = question_rows(data)
    counts = {skill: 0 for skill in SKILLS}
    ids: set[str] = set()
    duplicate_ids: list[str] = []
    answers = {skill: 0 for skill in SKILLS}
    exact_answers = {skill: 0 for skill in SKILLS}
    stimulus = {"AUDIO": 0, "PASSAGE": 0}
    parts = {skill: [] for skill in ("WRITING", "SPEAKING")}
    pair_groups: dict[tuple[str, tuple[str, str]], list[tuple[str, tuple[str, str]]]] = {}
    blockers: list[str] = []
    source_reports: list[dict[str, Any]] = []
    schema = text(data.get("schemaVersion"))
    status = text(data.get("status")).upper()
    if status == "EXCLUDED_FROM_IMPORT":
        blockers.append("form status EXCLUDED_FROM_IMPORT")
    if not form_id(data):
        blockers.append("formId missing")
    if schema not in {"ielts-form-manifest-v1", "cambridge-candidate-form-v1"}:
        blockers.append(f"unsupported schemaVersion: {schema or '<missing>'}")
    required_fields = {
        "ielts-form-manifest-v1": ("requirements", "sourcePdf", "answerKey", "audio", "passages", "sections"),
        "cambridge-candidate-form-v1": ("scope", "requiredCounts", "questionCounts", "sources", "answerKey", "sections", "validation", "blockers"),
    }.get(schema, ())
    blockers.extend(f"schema field missing: {field}" for field in required_fields if field not in data)
    for skill, form, section, question in rows:
        identifier = question_id(question) or "<missing-id>"
        contexts = [form, section, question]
        if skill not in SKILLS:
            blockers.append(f"unsupported skill: {identifier}")
            continue
        counts[skill] += 1
        if identifier in ids:
            duplicate_ids.append(identifier)
        ids.add(identifier)
        if skill in ("LISTENING", "READING"):
            answer = answer_value(question, contexts)
            if answer is not None:
                answers[skill] += 1
                if question.get("answerMode") != "PAIR_IN_EITHER_ORDER":
                    exact_answers[skill] += 1
                else:
                    pair_spec = parse_pair_in_either_order(question)
                    if pair_spec is None:
                        blockers.append(f"{skill} invalid pair answer key: {identifier}")
                    else:
                        pair_groups.setdefault((skill, pair_spec[0]), []).append((identifier, pair_spec[1]))
            else:
                blockers.append(f"{skill} missing exact answer key: {identifier}")
        required_kind = "AUDIO" if skill == "LISTENING" else "PASSAGE" if skill == "READING" else ""
        if required_kind:
            ref, metadata = media_value(data, section, question, required_kind)
            if ref or metadata:
                stimulus[required_kind] += 1
            else:
                blockers.append(f"{skill} missing {required_kind.lower()} ref: {identifier}")
            media_ok, media_report = verify_media(ref, metadata, required_kind, by_id, by_path)
            source_reports.append(media_report)
            if not media_ok:
                blockers.append(f"{required_kind.lower()} hash/media invalid: {identifier}")
        source_ok, source_error = verify_question_source(question, by_id, by_path)
        if not source_ok and source_error:
            blockers.append(f"{source_error}: {identifier}")
        if not source_ids(contexts):
            blockers.append(f"missing sourceId: {identifier}")
        if not locators(contexts):
            blockers.append(f"missing provenance locator: {identifier}")
        if skill in parts:
            value = part(question, contexts)
            if not value:
                blockers.append(f"{skill} missing part: {identifier}")
            else:
                parts[skill].append(value)
    for (skill, pair_key), members in pair_groups.items():
        if len(members) == 2 and members[0][1] == members[1][1] and {members[0][0], members[1][0]} == set(pair_key):
            exact_answers[skill] += 2
        else:
            for identifier, _ in members:
                blockers.append(f"{skill} incomplete or mismatched pair answer key: {identifier}")
    for skill, required in REQUIRED.items():
        if counts[skill] != required:
            blockers.append(f"{skill} count {counts[skill]}/{required}")
    for skill in ("WRITING", "SPEAKING"):
        missing = sorted(PARTS[skill] - set(parts[skill]))
        blockers.extend(f"{skill} missing {value}" for value in missing)
    if duplicate_ids:
        blockers.append(f"duplicate IDs: {', '.join(unique(duplicate_ids))}")
    lr_blockers = [value for value in blockers if not value.startswith("WRITING") and not value.startswith("SPEAKING")]
    lr_ready = all(counts[skill] == REQUIRED[skill] and answers[skill] == REQUIRED[skill] and exact_answers[skill] == REQUIRED[skill] for skill in ("LISTENING", "READING")) and stimulus == {"AUDIO": 40, "PASSAGE": 40} and not lr_blockers
    full_ready = not blockers and all(counts[skill] == required for skill, required in REQUIRED.items())
    return {
        "path": item["path"],
        "formId": form_id(data),
        "schemaVersion": schema,
        "declaredStatus": status,
        "declaredReadyForImport": bool(data.get("readyForImport")),
        "declaredFullMockReady": bool(data.get("fullMockReady")),
        "questionCounts": counts,
        "uniqueQuestionIds": len(ids) == len(rows) and len(ids),
        "answerKeyCounts": answers,
        "exactAnswerKeyCounts": exact_answers,
        "stimulusQuestionCounts": stimulus,
        "parts": {skill: sorted(set(values)) for skill, values in parts.items()},
        "sourceReports": source_reports,
        "blockers": unique(blockers),
        "listeningReadingReady": lr_ready,
        "readyForImport": full_ready,
        "fullMockReady": full_ready,
    }


def discover(forms_root: Path, root: Path) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    if not forms_root.is_dir():
        return results
    for path in sorted(forms_root.rglob("*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        entries = payload.get("forms") if isinstance(payload, dict) else None
        candidates = entries if isinstance(entries, list) else [payload]
        for data in candidates:
            if isinstance(data, dict) and (question_rows(data) or data.get("formId") or data.get("schemaVersion")):
                results.append({"path": path.relative_to(root).as_posix(), "data": data})
    return results


def self_check() -> None:
    assert refs([{"stimulus": [{"kind": "AUDIO", "ref": "a.mp3"}]}], "AUDIO") == ["a.mp3"]
    assert part({"type": "PART_3"}, [{"type": "PART_3"}]) == "PART_3"
    assert answer_value({"answer": "x"}, [{}]) == "x"


def main() -> int:
    parser = argparse.ArgumentParser(description="Read-only IELTS Mock form validator")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--forms-root", type=Path)
    parser.add_argument("--catalog", type=Path)
    parser.add_argument("--self-check", action="store_true")
    parser.add_argument("--fail-on-not-ready", action="store_true")
    args = parser.parse_args()
    if args.self_check:
        self_check()
        print("SELF-CHECK PASS")
        return 0
    root = args.root.resolve()
    forms_root = (args.forms_root or root / "content" / "forms").resolve()
    catalog_path = (args.catalog or root / "content" / "source_catalog.json").resolve()
    by_id, by_path = load_catalog(catalog_path)
    candidates = discover(forms_root, root)
    results = [validate_form(item, by_id, by_path) for item in candidates]
    ready = any(item["readyForImport"] for item in results)
    report = {"formsRoot": str(forms_root), "candidateCount": len(results), "forms": results, "readyForImport": ready, "sqliteWrites": False, "importAttempted": False}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if ready or not args.fail_on_not_ready else 3


if __name__ == "__main__":
    raise SystemExit(main())
