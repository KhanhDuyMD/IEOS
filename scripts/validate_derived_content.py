from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path, PurePosixPath
from urllib.parse import parse_qs, urlsplit

from jsonschema import Draft202012Validator


HASH_REFERENCE = re.compile(r"\bsha-?256\b\s*[=:]?\s*([0-9a-f]{64})", re.IGNORECASE)
SOURCE_HASH = re.compile(r"^source-sha256:([0-9a-f]{64})$", re.IGNORECASE)


def _normalized_path(value: str) -> str:
    return value.replace("\\", "/").strip("/").casefold()


def _has_answer(value: object) -> bool:
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, list):
        return bool(value) and all(_has_answer(item) for item in value)
    if isinstance(value, dict):
        return bool(value) and all(isinstance(key, str) and key.strip() and _has_answer(item) for key, item in value.items())
    return False


def _matches_transcript(answer: object, transcript: object) -> bool:
    if not isinstance(transcript, str) or not transcript.strip():
        return False
    answers = [answer] if isinstance(answer, str) else list(answer.values()) if isinstance(answer, dict) else answer
    if not isinstance(answers, list) or not answers:
        return False

    transcript_words = re.findall(r"[^\W_]+", transcript.casefold())
    for candidate in answers:
        if not isinstance(candidate, str) or not candidate.strip():
            return False
        answer_words = re.findall(r"[^\W_]+", candidate.casefold())
        if not answer_words:
            return False
        words = iter(transcript_words)
        if not all(any(word == expected for word in words) for expected in answer_words):
            return False
    return True


def _valid_mcq_answer(answer: object, options: object) -> bool:
    if not isinstance(answer, str) or not isinstance(options, list):
        return False
    if answer in options:
        return True
    label = answer.strip()
    return bool(label) and any(
        isinstance(option, str) and re.match(rf"^\s*{re.escape(label)}[.)]\s+", option, re.IGNORECASE)
        for option in options
    )


def _validate_audio(
    label: str,
    index: int,
    metadata: dict,
    local_audio_by_path: dict[str, list[dict]],
    roots: dict,
    repo_root: Path,
) -> list[str]:
    errors: list[str] = []
    where = f"{label}: exercises/{index}/metadata/media"
    media = metadata.get("media")
    if not isinstance(media, dict):
        return errors
    if media.get("kind") not in {"audio", "audio-script"}:
        return errors
    if not isinstance(media.get("transcript"), str) or not media["transcript"].strip():
        errors.append(f"{where}: missing transcript")
    if media.get("kind") != "audio":
        return errors

    url = media.get("url")
    try:
        parsed_url = urlsplit(url) if isinstance(url, str) else None
        query = parse_qs(parsed_url.query, keep_blank_values=True) if parsed_url else {}
        refs = query.get("ref", [])
    except ValueError:
        parsed_url = None
        query = {}
        refs = []
    if (
        parsed_url is None
        or parsed_url.scheme
        or parsed_url.netloc
        or parsed_url.path != "/api/v1/local-content"
        or parsed_url.fragment
        or set(query) != {"ref"}
        or len(refs) != 1
        or not refs[0].strip()
    ):
        errors.append(f"{where}: audio URL must use the local content endpoint with one ref")
        return errors

    ref = refs[0]
    ref_path = PurePosixPath(ref.replace("\\", "/"))
    if ref_path.is_absolute() or ".." in ref_path.parts:
        errors.append(f"{where}: unsafe audio ref {ref}")
        return errors
    matches = local_audio_by_path.get(_normalized_path(ref), [])
    if len(matches) != 1:
        errors.append(f"{where}: audio ref does not resolve to exactly one cataloged audio source: {ref}")
        return errors

    source = matches[0]
    expected_hashes: set[str] = set()
    catalog_hash = source.get("sha256")
    if catalog_hash is not None:
        if not isinstance(catalog_hash, str) or not re.fullmatch(r"[0-9a-f]{64}", catalog_hash, re.IGNORECASE):
            errors.append(f"{where}: invalid catalog SHA-256 for {ref}")
        else:
            expected_hashes.add(catalog_hash.casefold())
    source_metadata = metadata.get("source")
    answer_key = metadata.get("answerKey")
    locator_text = " ".join(
        value
        for value in (
            source_metadata.get("locator") if isinstance(source_metadata, dict) else None,
            answer_key.get("sourceLocator") if isinstance(answer_key, dict) else None,
        )
        if isinstance(value, str)
    )
    expected_hashes.update(match.casefold() for match in HASH_REFERENCE.findall(locator_text))
    if not expected_hashes:
        errors.append(f"{where}: missing expected audio SHA-256 for {ref}")
        return errors
    if len(expected_hashes) != 1:
        errors.append(f"{where}: conflicting audio SHA-256 metadata for {ref}")
        return errors

    relative = str(source.get("relativePath", ""))
    source_root = Path(str(roots.get(source.get("rootId"), "")))
    if not relative or PurePosixPath(relative.replace("\\", "/")).is_absolute() or ".." in PurePosixPath(relative.replace("\\", "/")).parts:
        errors.append(f"{where}: invalid catalog audio path for {ref}")
        return errors
    if not source_root.is_absolute():
        source_root = repo_root / source_root
    try:
        resolved_root = source_root.resolve()
        audio_path = (resolved_root / Path(relative)).resolve()
        audio_path.relative_to(resolved_root)
    except (OSError, ValueError):
        errors.append(f"{where}: catalog audio path escapes or cannot resolve: {ref}")
        return errors
    if not audio_path.is_file():
        errors.append(f"{where}: catalog audio file is missing: {audio_path}")
        return errors

    digest = hashlib.sha256()
    with audio_path.open("rb") as audio_file:
        for chunk in iter(lambda: audio_file.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != next(iter(expected_hashes)):
        errors.append(f"{where}: audio SHA-256 mismatch for {ref}")
    return errors


def validate_lesson(
    data: object,
    label: str,
    source_by_id: dict[str, dict],
    local_audio_by_path: dict[str, list[dict]],
    roots: dict,
    repo_root: Path,
) -> list[str]:
    if not isinstance(data, dict):
        return []
    errors: list[str] = []
    provenance = data.get("provenance")
    if not isinstance(provenance, dict):
        return errors

    source_ids = provenance.get("sourceIds")
    if not isinstance(source_ids, list):
        source_ids = []
    for source_id in source_ids:
        if not isinstance(source_id, str) or source_id not in source_by_id:
            errors.append(f"{label}: unknown sourceId {source_id}")

    locators = provenance.get("locators")
    if not isinstance(locators, list) or not any(isinstance(item, str) and item.strip() for item in locators):
        errors.append(f"{label}: provenance requires at least one non-empty locator")
    else:
        for locator in locators:
            if not isinstance(locator, str) or not locator.strip():
                errors.append(f"{label}: provenance contains an empty locator")
                continue
            source_hash = SOURCE_HASH.fullmatch(locator.strip())
            if source_hash and not any(
                isinstance(source_by_id.get(source_id), dict)
                and str(source_by_id[source_id].get("sha256", "")).casefold() == source_hash.group(1).casefold()
                for source_id in source_ids
                if isinstance(source_id, str)
            ):
                errors.append(f"{label}: source hash locator does not match a catalog source: {locator}")

    exercises = data.get("exercises")
    if not isinstance(exercises, list):
        return errors
    provenance_ids = {source_id for source_id in source_ids if isinstance(source_id, str)}
    for index, exercise in enumerate(exercises):
        if not isinstance(exercise, dict):
            continue
        where = f"{label}: exercises/{index}"
        answer = exercise.get("answer")
        exercise_type = exercise.get("type")
        if exercise_type == "mcq":
            if not _valid_mcq_answer(answer, exercise.get("options")):
                errors.append(f"{where}: MCQ answer does not resolve to an option")
        elif exercise_type == "matching":
            if not isinstance(answer, dict) or not _has_answer(answer):
                errors.append(f"{where}: matching answer must be a non-empty mapping")
        elif exercise_type in {"short-answer", "transcription"}:
            valid_text = isinstance(answer, str) and bool(answer.strip())
            valid_alternatives = isinstance(answer, list) and bool(answer) and all(
                isinstance(item, str) and item.strip() for item in answer
            )
            if not (valid_text or valid_alternatives):
                errors.append(f"{where}: answer key must contain non-empty answer text")
        elif not _has_answer(answer):
            errors.append(f"{where}: answer key is empty or invalid")

        metadata = exercise.get("metadata")
        if not isinstance(metadata, dict):
            continue
        source = metadata.get("source")
        if isinstance(source, dict):
            source_id = source.get("sourceId")
            if source_id not in source_by_id:
                errors.append(f"{where}/metadata/source: unknown sourceId {source_id}")
            elif source_id not in provenance_ids:
                errors.append(f"{where}/metadata/source: sourceId is not listed in lesson provenance: {source_id}")
            if not isinstance(source.get("locator"), str) or not source["locator"].strip():
                errors.append(f"{where}/metadata/source: missing locator")

        answer_key = metadata.get("answerKey")
        if isinstance(answer_key, dict):
            if answer_key.get("kind") not in {"exact", "accepted", "rubric", "transcript"}:
                errors.append(f"{where}/metadata/answerKey: invalid kind")
            if not isinstance(answer_key.get("sourceLocator"), str) or not answer_key["sourceLocator"].strip():
                errors.append(f"{where}/metadata/answerKey: missing source locator")
            if answer_key.get("kind") == "transcript":
                media = metadata.get("media")
                transcript = media.get("transcript") if isinstance(media, dict) else None
                if not _matches_transcript(answer, transcript):
                    errors.append(f"{where}/metadata/answerKey: answer does not match metadata.media.transcript")

        errors.extend(_validate_audio(label, index, metadata, local_audio_by_path, roots, repo_root))
    return errors


def _selected_files(derived_root: Path, args: list[str]) -> list[Path]:
    if len(args) > 1:
        raise SystemExit("Usage: validate_derived_content.py [derived-lesson.json]")
    if not args:
        return sorted(derived_root.rglob("*.json"))
    requested = args[0].replace("\\", "/")
    prefix = "content/derived/"
    if requested.startswith(prefix):
        requested = requested[len(prefix) :]
    candidate = (derived_root / requested).resolve()
    try:
        candidate.relative_to(derived_root.resolve())
    except ValueError as error:
        raise SystemExit(f"Derived lesson path escapes content/derived: {args[0]}") from error
    if candidate.suffix.lower() != ".json" or not candidate.is_file():
        raise SystemExit(f"No matching derived lesson: {args[0]}")
    return [candidate]


def main() -> None:
    root = Path(__file__).parents[1]
    schema = json.loads((root / "content/schema/derived-lesson.schema.json").read_text(encoding="utf-8"))
    catalog = json.loads((root / "content/source_catalog.json").read_text(encoding="utf-8"))
    source_by_id = {item["sourceId"]: item for item in catalog["files"]}
    local_audio_by_path: dict[str, list[dict]] = {}
    for item in catalog["files"]:
        if item.get("kind") == "audio" and isinstance(item.get("relativePath"), str):
            local_audio_by_path.setdefault(_normalized_path(item["relativePath"]), []).append(item)

    open_catalog_path = root / "content/open_source_catalog.json"
    if open_catalog_path.exists():
        open_catalog = json.loads(open_catalog_path.read_text(encoding="utf-8"))
        open_sources = open_catalog.get("sources", [])
        source_by_id.update({item["sourceId"]: item for item in open_sources})

    validator = Draft202012Validator(schema)
    derived_root = root / "content/derived"
    files = _selected_files(derived_root, sys.argv[1:])
    errors: list[str] = []
    lessons = 0
    exercises = 0
    for path in files:
        label = str(path.relative_to(root))
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as error:
            errors.append(f"{label}: invalid JSON: {error}")
            continue
        file_errors = sorted(validator.iter_errors(data), key=lambda error: tuple(map(str, error.path)))
        errors.extend(f"{label}: {'/'.join(map(str, error.path))}: {error.message}" for error in file_errors)
        lessons += 1
        if isinstance(data, dict):
            exercises += len(data.get("exercises", [])) if isinstance(data.get("exercises"), list) else 0
        errors.extend(validate_lesson(data, label, source_by_id, local_audio_by_path, catalog.get("roots", {}), root))
    if errors:
        raise SystemExit("\n".join(sorted(errors)))
    print(json.dumps({"files": len(files), "lessons": lessons, "exercises": exercises}))


if __name__ == "__main__":
    main()
