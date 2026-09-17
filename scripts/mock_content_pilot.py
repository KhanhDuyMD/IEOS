from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable


REPORT_SCHEMA = "mock-content-pilot-v1"
REQUIRED_COUNTS = {"LISTENING": 40, "READING": 40}
SKILLS = tuple(REQUIRED_COUNTS)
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


def nested_records(contexts: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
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


def refs(contexts: Iterable[dict[str, Any]], kind: str) -> list[str]:
    keys = (
        ("audioRef", "audioRefs", "audioPath", "audioFile", "audio", "audioSourceId")
        if kind == "AUDIO"
        else ("passageRef", "passageRefs", "passagePath", "passageFile", "passage", "passageSourceId")
    )
    result: list[str] = []
    for context in nested_records(contexts):
        for key in keys:
            result.extend(string_values(context.get(key)))
        for key in ("stimulus", "stimuli"):
            value = context.get(key)
            values = [value] if isinstance(value, dict) else value if isinstance(value, list) else []
            for item in values:
                if not isinstance(item, dict):
                    continue
                item_kind = text(item.get("kind"))
                if item_kind and item_kind.upper() != kind:
                    continue
                result.extend(string_values(item))
    return unique(result)


def source_ids(contexts: Iterable[dict[str, Any]]) -> list[str]:
    result: list[str] = []
    for context in nested_records(contexts):
        for key in ("sourceId", "source_id", "sourceIds", "source_ids", "contentSourceId"):
            result.extend(string_values(context.get(key)))
        provenance = context.get("provenance")
        if isinstance(provenance, dict):
            result.extend(string_values(provenance.get("sourceIds")))
    return unique(result)


def hashes(contexts: Iterable[dict[str, Any]]) -> list[str]:
    result: list[str] = []
    for context in nested_records(contexts):
        values: list[str] = []
        for key in ("sha256", "sourceSha256", "sourceHash", "hash", "contentHash"):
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


def answer_value(question: dict[str, Any]) -> Any:
    for key in ("answerKey", "answer_key", "answer", "key", "correctAnswer"):
        if key in question:
            return question[key]
    return None


def question_id(question: dict[str, Any]) -> str | None:
    for key in ("id", "questionId", "question_id", "externalId"):
        value = text(question.get(key))
        if value:
            return value
    return None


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
    declared_hashes = [value.lower() for value in hashes(contexts) if SHA256_RE.fullmatch(value)]
    for ref in refs_for_kind:
        if len(declared_hashes) > 1:
            errors.append(f"ambiguous source hashes for {kind} ref: {ref}")
        source = resolve_source(ref, by_id, by_ref)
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
        declared_hash = declared_hashes[0] if len(declared_hashes) == 1 else None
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
    stimulus_counts = {"AUDIO": 0, "PASSAGE": 0}
    provenance_counts = {"source": 0, "locator": 0, "hash": 0}
    errors: list[str] = []
    source_reports: list[dict[str, Any]] = []
    for skill, form, section, question in rows:
        if skill not in REQUIRED_COUNTS:
            errors.append(f"question has unsupported or missing skill: {question_id(question) or '<missing-id>'}")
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
        if non_empty(answer_value(question)):
            answer_counts[skill] += 1
        contexts = [form, section, question]
        provenance_counts["source"] += int(bool(source_ids(contexts)))
        provenance_counts["locator"] += int(bool(locators(contexts)))
        provenance_counts["hash"] += int(bool(hashes(contexts)))
        required_kind = "AUDIO" if skill == "LISTENING" else "PASSAGE"
        required_refs = refs(contexts, required_kind)
        if required_refs:
            stimulus_counts[required_kind] += 1
        else:
            errors.append(f"{skill} question missing {required_kind.lower()} reference: {identifier or '<missing-id>'}")
        if not source_ids(contexts):
            errors.append(f"{skill} question missing sourceId: {identifier or '<missing-id>'}")
        if not locators(contexts):
            errors.append(f"{skill} question missing provenance locator: {identifier or '<missing-id>'}")
        reports, source_errors = verify_sources(required_refs, contexts, required_kind, by_id, by_ref)
        source_reports.extend(reports)
        errors.extend(f"{identifier or '<missing-id>'}: {error}" for error in source_errors)

    for skill, required in REQUIRED_COUNTS.items():
        if counts[skill] != required:
            errors.append(f"{skill} requires exactly {required} questions; found {counts[skill]}")
        if answer_counts[skill] != counts[skill]:
            errors.append(f"{skill} answer keys incomplete: {answer_counts[skill]}/{counts[skill]}")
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
    rights_path = content_root / "rights_override.json"
    rights = read_json(rights_path)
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
    rights_ok = rights.get("rightsStatus") == "LICENSED"
    if not rights_ok:
        blockers.append("rights_override.json is not LICENSED.")
    form_invariants = {
        "requiredCounts": {"status": "FAIL" if not selected else "PASS" if all(selected["questionCounts"][skill] == REQUIRED_COUNTS[skill] for skill in SKILLS) else "FAIL", "detail": invariant_fail_detail if not selected else selected["questionCounts"]},
        "questionIds": {"status": "FAIL" if not selected else "PASS" if all(selected["uniqueQuestionIdCounts"][skill] == selected["questionCounts"][skill] for skill in SKILLS) else "FAIL", "detail": invariant_fail_detail if not selected else selected["uniqueQuestionIdCounts"]},
        "answerKeys": {"status": "FAIL" if not selected else "PASS" if selected["answerKeyCounts"] == selected["questionCounts"] else "FAIL", "detail": invariant_fail_detail if not selected else selected["answerKeyCounts"]},
        "audioRefs": {"status": "FAIL" if not selected else "PASS" if selected["stimulusQuestionCounts"]["AUDIO"] == selected["questionCounts"]["LISTENING"] else "FAIL", "detail": invariant_fail_detail if not selected else selected["stimulusQuestionCounts"]["AUDIO"]},
        "passageRefs": {"status": "FAIL" if not selected else "PASS" if selected["stimulusQuestionCounts"]["PASSAGE"] == selected["questionCounts"]["READING"] else "FAIL", "detail": invariant_fail_detail if not selected else selected["stimulusQuestionCounts"]["PASSAGE"]},
        "sourceHashProvenance": {"status": "FAIL" if not selected or not selected["readyForImport"] or not rights_ok else "PASS", "detail": invariant_fail_detail if not selected else "See candidate blockers."},
    }
    return {
        "schemaVersion": REPORT_SCHEMA,
        "generatedAt": utc_now(),
        "mode": "DRY-RUN",
        "root": str(root),
        "catalogPath": str(catalog_path),
        "rights": {
            "path": str(rights_path),
            "rightsStatus": rights.get("rightsStatus"),
            "storagePolicy": rights.get("storagePolicy"),
        },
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
        "readyForImport": bool(selected and selected["readyForImport"] and rights_ok and not blockers),
        "gateRule": "readyForImport=true only when one form has exact counts, unique question IDs, answer keys, stimulus refs, catalog-backed source/hash, and provenance for every question.",
    }


def self_check() -> None:
    assert SHA256_RE.fullmatch("a" * 64)
    assert not SHA256_RE.fullmatch("bad")
    assert refs([{"audioRef": "audio-1"}], "AUDIO") == ["audio-1"]
    assert hashes([{"locator": "sha256=" + "b" * 64}]) == ["b" * 64]
    assert normalize_skill("listening") == "LISTENING"
    assert resolve_source("missing", {"src-1": {"sourceId": "src-1"}}, {}) is None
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
