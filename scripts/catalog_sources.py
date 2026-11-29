from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from zipfile import BadZipFile, ZipFile

ROOTS = {
    "ielts": Path(r"D:\IELTS"),
    "edmicro": Path(r"D:\Edmicro IELTS"),
    "ieos-data-audio": Path(__file__).parents[1] / "data" / "content" / "audio",
}
DOCUMENT_EXTENSIONS = {".pdf", ".docx", ".doc", ".epub", ".txt", ".md", ".pptx", ".xlsx"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".wma", ".m4a", ".ogg", ".flac"}
ARCHIVE_EXTENSIONS = {".zip", ".rar", ".7z"}


def file_kind(path: Path) -> str:
    if path.suffix.lower() in AUDIO_EXTENSIONS:
        return "audio"
    if path.suffix.lower() in ARCHIVE_EXTENSIONS:
        return "archive"
    if path.suffix.lower() in DOCUMENT_EXTENSIONS:
        return path.suffix.lower().lstrip(".")
    return "other"


def infer_skills(text: str) -> list[str]:
    lowered = text.lower()
    checks = {
        "LISTENING": ("listening", "audio", "wma", "mp3"),
        "READING": ("reading",),
        "WRITING": ("writing",),
        "SPEAKING": ("speaking", "pronunciation", "accent"),
        "GRAMMAR": ("grammar",),
        "VOCABULARY": ("vocab", "vocabulary", "words", "lingo"),
    }
    found = [skill for skill, keywords in checks.items() if any(keyword in lowered for keyword in keywords)]
    return found or ["GENERAL"]


def infer_level(text: str) -> list[str]:
    lowered = text.lower()
    levels = []
    for label, pattern in [
        ("0-3.0", r"0[-.]3(?:\.0)?"),
        ("3.0-4.5", r"3(?:\.0)?[-.]4\.5"),
        ("4.5-5.5", r"4\.5[-.]5\.5"),
        ("5.5-6.5", r"5\.5[-.]6\.5"),
        ("6.5-7.5", r"6\.5[-.]7\.5"),
        ("junior", r"junior|cấp 1|cấp 2"),
        ("general-training", r"general"),
        ("cambridge-test", r"cambridge"),
    ]:
        if re.search(pattern, lowered):
            levels.append(label)
    return levels or ["unclassified"]


def copyright_risk(text: str) -> str:
    lowered = text.lower()
    publisher_terms = ("cambridge", "collins", "mindset", "barron", "hackers", "road to ielts", "edmicro")
    return "likely-third-party" if any(term in lowered for term in publisher_terms) else "unknown"


def content_hash(path: Path, include_audio: bool = False) -> str | None:
    if (path.suffix.lower() in AUDIO_EXTENSIONS and not include_audio) or path.stat().st_size > 250 * 1024 * 1024:
        return None
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def pdf_pages(path: Path) -> int | None:
    try:
        from pypdf import PdfReader

        return len(PdfReader(str(path), strict=False).pages)
    except Exception:
        return None


def docx_paragraphs(path: Path) -> int | None:
    try:
        with ZipFile(path) as archive:
            xml = archive.read("word/document.xml")
        return xml.count(b"<w:p")
    except (BadZipFile, KeyError, OSError):
        return None


def record(root_id: str, root: Path, path: Path) -> dict[str, object]:
    relative = path.relative_to(root).as_posix()
    context = f"{root_id}/{relative}"
    kind = file_kind(path)
    result: dict[str, object] = {
        "sourceId": "src-" + hashlib.sha1(context.encode("utf-8")).hexdigest()[:16],
        "rootId": root_id,
        "relativePath": relative,
        "absolutePath": str(path),
        "fileName": path.name,
        "extension": path.suffix.lower(),
        "kind": kind,
        "bytes": path.stat().st_size,
        "modifiedAt": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat(),
        "skills": infer_skills(context),
        "levels": infer_level(context),
        "copyrightRisk": copyright_risk(context),
        "sha256": content_hash(path, root_id == "ieos-data-audio"),
    }
    if kind == "pdf":
        result["pages"] = pdf_pages(path)
    elif kind == "docx":
        result["paragraphs"] = docx_paragraphs(path)
    if "answer" in path.name.lower() or "key" in path.name.lower():
        result["role"] = "answer-key"
    elif "test" in path.name.lower() or "practice" in path.name.lower():
        result["role"] = "practice-material"
    elif kind == "audio":
        result["role"] = "audio-asset"
    else:
        result["role"] = "reference-or-course"
    return result


def catalog_files(roots: dict[str, Path]) -> list[dict[str, object]]:
    files = []
    for root_id, root in roots.items():
        if not root.exists():
            continue
        for path in root.rglob("*"):
            if path.is_file() and not path.name.startswith("."):
                files.append(record(root_id, root, path))
    return sorted(files, key=lambda item: (str(item["rootId"]), str(item["relativePath"]).lower()))


def main() -> None:
    files = catalog_files(ROOTS)
    output = {
        "schemaVersion": "source-catalog-v1",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "roots": {key: str(value) for key, value in ROOTS.items()},
        "copyrightPolicy": "Local extraction only. Store derived summaries/exercises with source/page provenance; do not redistribute verbatim third-party content.",
        "files": files,
    }
    destination = Path("content/source_catalog.json")
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"files": len(files), "output": str(destination)}))


if __name__ == "__main__":
    main()
