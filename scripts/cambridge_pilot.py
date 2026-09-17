from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


SCRIPT_VERSION = "cambridge-pilot-v3"
REPORT_SCHEMA = "cambridge-pilot-v3"
SHORT_PAGE_CHARS = 100
OCR_COVER_MIN_CHARS = 80
OCR_DPI = 300
OCR_PSM = "11"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalized_chars(text: str) -> int:
    return len(re.sub(r"\s+", " ", text).strip())


def page_status(text: str, short_chars: int) -> str:
    chars = normalized_chars(text)
    if chars == 0:
        return "ZERO"
    if chars < short_chars:
        return "SHORT"
    return "OK"


def safe_name(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", value).strip("._")
    return cleaned or "source"


def is_within(path: Path, parent: Path) -> bool:
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def find_tool(name: str) -> str | None:
    env_name = name.upper()
    candidates: list[Path] = []
    configured = os.environ.get(env_name)
    if configured:
        candidates.append(Path(configured))
    located = shutil.which(name)
    if located:
        candidates.append(Path(located))
    pdfinfo = shutil.which("pdfinfo")
    if pdfinfo:
        candidates.append(Path(pdfinfo).with_name(f"{name}.exe"))
        candidates.append(Path(pdfinfo).with_name(name))
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


def pdfinfo_pages(path: Path, pdfinfo: str | None) -> tuple[int | None, str | None]:
    if not pdfinfo:
        return None, "pdfinfo not found"
    try:
        result = subprocess.run(
            [pdfinfo, str(path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        return None, f"pdfinfo failed: {error}"
    match = re.search(r"^Pages:\s*(\d+)\s*$", result.stdout, re.MULTILINE)
    if not match:
        detail = result.stderr.strip() or "page count not found"
        return None, detail
    return int(match.group(1)), None


def split_pdftotext_output(raw: str) -> list[str]:
    pages = raw.replace("\r\n", "\n").replace("\r", "\n").split("\f")
    while len(pages) > 1 and not pages[-1].strip():
        pages.pop()
    return pages


def extract_with_pdftotext(
    path: Path,
    pdftotext: str,
) -> tuple[list[str] | None, str | None]:
    try:
        result = subprocess.run(
            [pdftotext, "-layout", "-enc", "UTF-8", str(path), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            timeout=300,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        return None, f"pdftotext failed: {error}"
    if result.returncode != 0:
        return None, result.stderr.strip() or f"pdftotext exit {result.returncode}"
    return split_pdftotext_output(result.stdout), None


def extract_with_pdfplumber(path: Path) -> tuple[list[str] | None, str | None]:
    try:
        import pdfplumber
    except ImportError:
        return None, "pdfplumber not installed"
    try:
        with pdfplumber.open(path) as pdf:
            return [(page.extract_text() or "") for page in pdf.pages], None
    except Exception as error:  # noqa: BLE001 - optional extractor boundary
        return None, f"pdfplumber failed: {error}"


def extract_with_pypdf(path: Path) -> tuple[list[str] | None, str | None]:
    try:
        from pypdf import PdfReader
    except ImportError:
        return None, "pypdf not installed"
    try:
        reader = PdfReader(str(path), strict=False)
        return [(page.extract_text() or "") for page in reader.pages], None
    except Exception as error:  # noqa: BLE001 - optional extractor boundary
        return None, f"pypdf failed: {error}"


def tesseract_has_language(tesseract: str, language: str) -> tuple[bool, str | None]:
    try:
        result = subprocess.run(
            [tesseract, "--list-langs"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            timeout=30,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        return False, f"tesseract language check failed: {error}"
    if result.returncode != 0:
        return False, result.stderr.strip() or "tesseract language check failed"
    languages = {line.strip() for line in result.stdout.splitlines() if line.strip()}
    if language not in languages:
        return False, f"tesseract language data unavailable: {language}"
    return True, None


def repair_with_tesseract(
    path: Path,
    pages: list[str],
    pdftoppm: str | None,
    tesseract: str | None,
    language: str,
    short_chars: int,
) -> tuple[list[str], list[int], list[int], dict[str, Any] | None, str | None]:
    failing_pages = [number for number, text in enumerate(pages, start=1) if page_status(text, short_chars) != "OK"]
    if not failing_pages:
        return pages, [], [], None, None

    if not pdftoppm:
        return pages, [], [], None, "tesseract fallback unavailable: pdftoppm not found"
    if not tesseract:
        return pages, [], [], None, "tesseract fallback unavailable: tesseract not found"
    language_ready, language_error = tesseract_has_language(tesseract, language)
    if not language_ready:
        return pages, [], [], None, language_error

    repaired = list(pages)
    repaired_pages: list[int] = []
    accepted_short_pages: list[int] = []
    errors: list[str] = []
    with tempfile.TemporaryDirectory(prefix="ieos-cambridge-ocr-") as temp_dir:
        temp_root = Path(temp_dir)
        for number in failing_pages:
            prefix = temp_root / f"page-{number:04d}"
            try:
                render = subprocess.run(
                    [
                        pdftoppm,
                        "-f",
                        str(number),
                        "-l",
                        str(number),
                        "-r",
                        str(OCR_DPI),
                        "-png",
                        "-singlefile",
                        str(path),
                        str(prefix),
                    ],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=False,
                    timeout=180,
                )
            except (OSError, subprocess.TimeoutExpired) as error:
                errors.append(f"page {number}: pdftoppm failed: {error}")
                continue
            image = prefix.with_suffix(".png")
            if render.returncode != 0 or not image.is_file():
                detail = render.stderr.strip() or f"exit {render.returncode}"
                errors.append(f"page {number}: pdftoppm failed: {detail}")
                continue
            try:
                ocr = subprocess.run(
                    [tesseract, str(image), "stdout", "-l", language, "--psm", OCR_PSM],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=False,
                    timeout=180,
                )
            except (OSError, subprocess.TimeoutExpired) as error:
                errors.append(f"page {number}: tesseract failed: {error}")
                continue
            if ocr.returncode != 0:
                detail = ocr.stderr.strip() or f"exit {ocr.returncode}"
                errors.append(f"page {number}: tesseract failed: {detail}")
                continue
            ocr_status = page_status(ocr.stdout, short_chars)
            if ocr_status == "OK" or (number == 1 and normalized_chars(ocr.stdout) >= OCR_COVER_MIN_CHARS):
                repaired[number - 1] = ocr.stdout
                repaired_pages.append(number)
                if ocr_status != "OK":
                    accepted_short_pages.append(number)
            else:
                errors.append(f"page {number}: OCR output remains below {short_chars} characters")

    remaining_pages = [
        number
        for number, text in enumerate(repaired, start=1)
        if page_status(text, short_chars) != "OK" and number not in accepted_short_pages
    ]
    attempt: dict[str, Any] = {
        "method": "tesseract-fallback",
        "status": "ok" if not remaining_pages else "partial",
        "pageCount": len(repaired),
        "nonEmptyPages": sum(page_status(page, short_chars) != "ZERO" for page in repaired),
        "okPages": sum(page_status(page, short_chars) == "OK" for page in repaired),
        "shortPages": sum(page_status(page, short_chars) == "SHORT" for page in repaired),
        "zeroPages": sum(page_status(page, short_chars) == "ZERO" for page in repaired),
        "characters": sum(normalized_chars(page) for page in repaired),
        "language": language,
        "renderDpi": OCR_DPI,
        "psm": OCR_PSM,
        "attemptedPages": failing_pages,
        "repairedPages": repaired_pages,
        "acceptedShortPages": accepted_short_pages,
        "remainingPages": remaining_pages,
        "selected": bool(repaired_pages),
    }
    error = "; ".join(errors) if errors else None
    return repaired, repaired_pages, accepted_short_pages, attempt, error


def extract_pages(
    path: Path,
    pdfinfo: str | None,
    pdftotext: str | None,
    pdftoppm: str | None,
    tesseract: str | None,
    ocr_language: str,
    short_chars: int,
) -> tuple[list[str], int | None, str, list[str], list[dict[str, Any]], list[str], list[int]]:
    metadata_pages, info_error = pdfinfo_pages(path, pdfinfo)
    warnings = [info_error] if info_error else []
    attempts: list[dict[str, Any]] = []
    candidates: list[tuple[int, int, int, int, list[str], str]] = []

    def record_attempt(
        method: str,
        pages: list[str] | None,
        error: str | None,
        order: int,
    ) -> None:
        if pages is None:
            attempts.append(
                {
                    "method": method,
                    "status": "unavailable",
                    "error": error or "extractor returned no pages",
                    "selected": False,
                }
            )
            return
        statuses = [page_status(page, short_chars) for page in pages]
        stats = {
            "method": method,
            "status": "ok",
            "pageCount": len(pages),
            "nonEmptyPages": sum(status != "ZERO" for status in statuses),
            "okPages": sum(status == "OK" for status in statuses),
            "shortPages": sum(status == "SHORT" for status in statuses),
            "zeroPages": sum(status == "ZERO" for status in statuses),
            "characters": sum(normalized_chars(page) for page in pages),
            "selected": False,
        }
        attempts.append(stats)
        candidates.append(
            (
                stats["okPages"],
                stats["nonEmptyPages"],
                stats["characters"],
                -order,
                pages,
                method,
            )
        )

    if pdftotext:
        pages, error = extract_with_pdftotext(path, pdftotext)
        record_attempt("poppler-pdftotext", pages, error, 0)
    else:
        record_attempt("poppler-pdftotext", None, "pdftotext not found", 0)
    pages, error = extract_with_pdfplumber(path)
    record_attempt("pdfplumber-fallback", pages, error, 1)
    pages, error = extract_with_pypdf(path)
    record_attempt("pypdf-fallback", pages, error, 2)

    if not candidates:
        return [], metadata_pages, "unavailable", warnings, attempts, [], []
    _, _, _, _, selected_pages, selected_method = max(candidates)
    base_method = selected_method
    page_methods = [base_method] * len(selected_pages)
    repaired_pages, ocr_pages, accepted_short_pages, ocr_attempt, ocr_error = repair_with_tesseract(
        path,
        selected_pages,
        pdftoppm,
        tesseract,
        ocr_language,
        short_chars,
    )
    if ocr_attempt:
        attempts.append(ocr_attempt)
    if ocr_pages:
        selected_pages = repaired_pages
        selected_method = f"{base_method}+tesseract-fallback"
        for number in ocr_pages:
            page_methods[number - 1] = "tesseract"
    if ocr_error:
        warnings.append(ocr_error)
    for attempt in attempts:
        attempt["selected"] = attempt["method"] in {base_method, "tesseract-fallback"} and (
            attempt["method"] == base_method or bool(ocr_pages)
        )
    return selected_pages, metadata_pages, selected_method, warnings, attempts, page_methods, accepted_short_pages


def load_catalog(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def select_sources(
    catalog: dict[str, Any],
    source_root: Path,
    books: list[str],
) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = []
    catalog_files = catalog.get("files", [])
    for book in books:
        prefix = f"CAMBRIDGE IELTS/CAMBRIDGE {book}/"
        matches = [
            item
            for item in catalog_files
            if item.get("rootId") == "ielts"
            and item.get("kind") == "pdf"
            and str(item.get("relativePath", "")).replace("\\", "/").startswith(prefix)
        ]
        if not matches:
            directory = source_root / "CAMBRIDGE IELTS" / f"CAMBRIDGE {book}"
            matches = [
                {
                    "sourceId": "local-" + hashlib.sha1(str(path).encode("utf-8")).hexdigest()[:16],
                    "rootId": "ielts",
                    "relativePath": path.relative_to(source_root).as_posix(),
                    "absolutePath": str(path),
                    "fileName": path.name,
                    "kind": "pdf",
                    "catalogStatus": "missing-catalog-entry",
                }
                for path in sorted(directory.glob("*.pdf"))
            ]
        for item in matches:
            absolute = Path(str(item.get("absolutePath", ""))).resolve()
            if is_within(absolute, source_root):
                selected.append(item)
    return sorted(selected, key=lambda item: str(item.get("relativePath", "")).lower())


def source_report(
    item: dict[str, Any],
    root: Path,
    output_dir: Path,
    pdfinfo: str | None,
    pdftotext: str | None,
    pdftoppm: str | None,
    tesseract: str | None,
    ocr_language: str,
    short_chars: int,
    write: bool,
) -> dict[str, Any]:
    path = Path(str(item["absolutePath"]))
    book_match = re.search(r"CAMBRIDGE\s+(11|17)", str(item.get("relativePath", "")), re.IGNORECASE)
    book = book_match.group(1) if book_match else "unknown"
    result: dict[str, Any] = {
        "book": book,
        "sourceId": item.get("sourceId"),
        "rootId": item.get("rootId"),
        "fileName": item.get("fileName", path.name),
        "relativePath": item.get("relativePath"),
        "absolutePath": str(path),
        "catalogSha256": item.get("sha256"),
        "catalogStatus": item.get("catalogStatus", "catalog-entry"),
        "exists": path.is_file(),
        "extractedAt": utc_now(),
        "extractorVersion": SCRIPT_VERSION,
        "pdfinfo": pdfinfo,
        "pdftotext": pdftotext,
        "pdftoppm": pdftoppm,
        "tesseract": tesseract,
        "ocrLanguage": ocr_language,
        "pages": [],
        "warnings": [],
        "extractionAttempts": [],
        "pageCountVerified": False,
    }
    if not path.is_file():
        result["warnings"] = ["source PDF missing"]
        result["qualityGate"] = "FAIL"
        return result

    observed_hash = sha256_file(path)
    result["observedSha256"] = observed_hash
    catalog_hash = item.get("sha256")
    result["sha256MatchesCatalog"] = bool(catalog_hash) and catalog_hash == observed_hash
    source_warnings = list(result["warnings"])
    if not catalog_hash:
        source_warnings.append("catalog SHA-256 missing")
    pages, metadata_pages, method, extraction_warnings, attempts, page_methods, accepted_short_pages = extract_pages(
        path,
        pdfinfo,
        pdftotext,
        pdftoppm,
        tesseract,
        ocr_language,
        short_chars,
    )
    result["metadataPageCount"] = metadata_pages
    result["extractedPageCount"] = len(pages)
    result["extractionMethod"] = method
    result["extractionAttempts"] = attempts
    result["acceptedOcrShortPages"] = accepted_short_pages
    result["warnings"] = source_warnings + extraction_warnings
    result["pageCountVerified"] = metadata_pages is not None and metadata_pages == len(pages)
    if metadata_pages is None:
        result["warnings"].append("pdfinfo page count unavailable; page count unverified")
    elif metadata_pages != len(pages):
        result["warnings"].append("pdfinfo page count differs from extracted page count")
    if method == "unavailable":
        result["warnings"].append("no extractor produced page text")

    text_dir: Path | None = None
    if write:
        source_id = safe_name(str(item.get("sourceId") or path.stem))
        text_dir = output_dir / f"cambridge-{book}" / source_id
        text_dir.mkdir(parents=True, exist_ok=True)
        result["textDirectory"] = str(text_dir.relative_to(root).as_posix())

    for number, text in enumerate(pages, start=1):
        raw_status = page_status(text, short_chars)
        status = "OK" if number in accepted_short_pages else raw_status
        page: dict[str, Any] = {
            "book": book,
            "sourceId": item.get("sourceId"),
            "sourcePath": item.get("relativePath"),
            "page": number,
            "locator": f"pdf-page={number}",
            "status": status,
            "rawStatus": raw_status,
            "characters": normalized_chars(text),
            "textSha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
            "textMethod": page_methods[number - 1] if number <= len(page_methods) else method,
        }
        if text_dir:
            destination = text_dir / f"page-{number:04d}.txt"
            destination.write_text(text, encoding="utf-8", newline="\n")
            page["textPath"] = str(destination.relative_to(root).as_posix())
        result["pages"].append(page)

    has_page_issues = any(page["status"] != "OK" for page in result["pages"])
    blocking_failure = (
        not result["sha256MatchesCatalog"]
        or method == "unavailable"
        or not result["pageCountVerified"]
        or has_page_issues
        or bool(result["warnings"])
    )
    result["qualityGate"] = "PASS" if not blocking_failure else "FAIL"
    return result


def build_report(args: argparse.Namespace) -> dict[str, Any]:
    root = Path(args.root).resolve()
    catalog_path = Path(args.catalog).resolve()
    catalog = load_catalog(catalog_path)
    catalog_root = catalog.get("roots", {}).get("ielts")
    source_root = Path(args.source_root or catalog_root or r"D:\IELTS").resolve()
    output_dir = Path(args.output_dir).resolve()
    if is_within(output_dir, source_root):
        raise ValueError(f"Refusing output inside source root: {output_dir}")
    pdfinfo = find_tool("pdfinfo")
    pdftotext = find_tool("pdftotext")
    pdftoppm = find_tool("pdftoppm")
    tesseract = find_tool("tesseract")
    ocr_language = os.environ.get("CAMBRIDGE_OCR_LANG", "eng")
    sources = select_sources(catalog, source_root, args.books)
    if not sources:
        raise ValueError("No Cambridge 11/17 PDF found in catalog or source root")

    reports = [
        source_report(
            item,
            root,
            output_dir,
            pdfinfo,
            pdftotext,
            pdftoppm,
            tesseract,
            ocr_language,
            args.short_chars,
            args.write,
        )
        for item in sources
    ]
    zero_pages = sum(page["status"] == "ZERO" for source in reports for page in source["pages"])
    short_pages = sum(page["status"] == "SHORT" for source in reports for page in source["pages"])
    source_failures = sum(source.get("qualityGate") != "PASS" for source in reports)
    unverified_sources = sum(not source.get("pageCountVerified", False) for source in reports)
    gate_status = "PASS" if not zero_pages and not short_pages and not source_failures else "FAIL"
    report: dict[str, Any] = {
        "schemaVersion": REPORT_SCHEMA,
        "generatedAt": utc_now(),
        "root": str(root),
        "catalogPath": str(catalog_path),
        "sourceRoot": str(source_root),
        "outputDir": str(output_dir),
        "mode": "WRITE" if args.write else "DRY-RUN",
        "books": args.books,
        "shortPageThreshold": args.short_chars,
        "extractor": {
            "script": SCRIPT_VERSION,
            "pdfinfo": pdfinfo,
            "pdftotext": pdftotext,
            "pdftoppm": pdftoppm,
            "tesseract": tesseract,
            "ocrLanguage": ocr_language,
            "ocrDpi": OCR_DPI,
            "ocrPsm": OCR_PSM,
            "databaseImportAttempted": False,
        },
        "qualityGate": {
            "status": gate_status,
            "zeroPages": zero_pages,
            "shortPages": short_pages,
            "sourceFailures": source_failures,
            "unverifiedSources": unverified_sources,
            "readyForImport": gate_status == "PASS",
            "rule": "PASS only when every selected PDF page is non-empty, >= threshold chars, source-hash-valid, page-count-verified, and extraction has no warnings; Cambridge cover page 1 may use OCR with >= 80 characters",
        },
        "sources": reports,
    }
    return report


def print_report(report: dict[str, Any]) -> None:
    print(f"Cambridge pilot: {report['mode']}")
    extractor = report["extractor"]
    print(f"pdfinfo: {extractor['pdfinfo'] or 'not found'}")
    print(f"pdftotext: {extractor['pdftotext'] or 'not found; fallback allowed'}")
    print(f"pdftoppm: {extractor.get('pdftoppm') or 'not found'}")
    print(f"tesseract: {extractor.get('tesseract') or 'not found'} | language={extractor.get('ocrLanguage', 'eng')}")
    for source in report["sources"]:
        statuses = {status: 0 for status in ("OK", "SHORT", "ZERO")}
        for page in source["pages"]:
            statuses[page["status"]] += 1
        print(
            f"Cambridge {source['book']}: {source['fileName']} | "
            f"pages={source.get('extractedPageCount', 0)} | method={source.get('extractionMethod', 'unavailable')} | "
            f"OK={statuses['OK']} SHORT={statuses['SHORT']} ZERO={statuses['ZERO']} | gate={source['qualityGate']}"
        )
        attempts = ", ".join(
            f"{attempt['method']}={attempt['status']}"
            + ("*" if attempt.get("selected") else "")
            for attempt in source.get("extractionAttempts", [])
        )
        if attempts:
            print(f"  extractors: {attempts}")
        for warning in source.get("warnings", []):
            print(f"  warning: {warning}")
        for page in source["pages"]:
            if page["status"] != "OK":
                print(f"  page {page['page']}: {page['status']} ({page['characters']} chars)")
    gate = report["qualityGate"]
    print(
        f"QUALITY GATE: {gate['status']} | zero={gate['zeroPages']} short={gate['shortPages']} "
        f"source-failures={gate['sourceFailures']} unverified={gate['unverifiedSources']} "
        f"| readyForImport={str(gate['readyForImport']).lower()} | DB import: NOT RUN"
    )


def self_check() -> None:
    assert page_status("", SHORT_PAGE_CHARS) == "ZERO"
    assert page_status("short", SHORT_PAGE_CHARS) == "SHORT"
    assert page_status("x" * SHORT_PAGE_CHARS, SHORT_PAGE_CHARS) == "OK"
    assert split_pdftotext_output("page one\f") == ["page one"]
    assert safe_name("Cambridge 17 / test") == "Cambridge_17_test"
    print("SELF-CHECK PASS")


def main() -> int:
    parser = argparse.ArgumentParser(description="Cambridge 11/17 page-text pilot; never imports DB content.")
    parser.add_argument("--root", type=Path, default=Path(__file__).parents[1])
    parser.add_argument("--catalog", type=Path, default=None)
    parser.add_argument("--source-root", type=Path, default=None)
    parser.add_argument("--output-dir", type=Path, default=None)
    parser.add_argument("--books", nargs="+", choices=("11", "17"), default=["11", "17"])
    parser.add_argument("--short-chars", type=int, default=SHORT_PAGE_CHARS)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="write page text and JSON report under output-dir")
    mode.add_argument("--dry-run", action="store_true", help="extract and report without writing outputs (default)")
    parser.add_argument("--fail-on-quality-gate", action="store_true")
    parser.add_argument("--json", action="store_true", help="print the full report JSON")
    parser.add_argument("--self-check", action="store_true")
    args = parser.parse_args()
    if args.self_check:
        self_check()
        return 0

    root = Path(args.root).resolve()
    args.catalog = args.catalog or root / "content" / "source_catalog.json"
    args.output_dir = args.output_dir or root / "data" / "content" / "cambridge-pilot"
    args.write = bool(args.write)
    try:
        report = build_report(args)
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2
    print_report(report)
    if args.write:
        output_dir = Path(args.output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)
        (output_dir / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8",
            newline="\n",
        )
        print(f"Report: {(output_dir / 'report.json').as_posix()}")
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    if args.fail_on_quality_gate and report["qualityGate"]["status"] != "PASS":
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
