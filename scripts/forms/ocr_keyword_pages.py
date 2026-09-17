"""OCR local PDF pages containing selected IELTS markers."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path


def command(name: str, fallback: str | None = None) -> str:
    found = shutil.which(name) or fallback
    if not found:
        raise SystemExit(f"missing command: {name}")
    return found


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def page_count(pdfinfo: str, source: Path) -> int:
    output = subprocess.check_output([pdfinfo, str(source)], text=True, errors="replace")
    match = re.search(r"^Pages:\s+(\d+)", output, re.MULTILINE)
    if not match:
        raise RuntimeError(f"page count missing: {source}")
    return int(match.group(1))


def ocr_page(pdftoppm: str, tesseract: str, source: Path, page: int, temp: Path) -> str:
    prefix = temp / f"page-{page}"
    subprocess.run(
        [pdftoppm, "-f", str(page), "-l", str(page), "-r", "300", "-png", "-singlefile", str(source), str(prefix)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    image = prefix.with_suffix(".png")
    result = subprocess.run(
        [tesseract, str(image), "stdout", "--psm", "11", "-l", "eng"],
        check=True,
        capture_output=True,
        text=True,
        errors="replace",
    )
    return result.stdout.strip()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--keywords", nargs="+", required=True)
    args = parser.parse_args()
    source = args.source.resolve()
    if not source.is_file():
        raise SystemExit(f"source missing: {source}")
    poppler = command("pdftoppm", r"C:\Users\ntkdu\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\poppler\Library\bin\pdftoppm.exe")
    pdfinfo = command("pdfinfo", r"C:\Users\ntkdu\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\poppler\Library\bin\pdfinfo.exe")
    tesseract = command("tesseract", r"C:\Users\ntkdu\scoop\shims\tesseract.exe")
    normalized_keywords = [keyword.casefold() for keyword in args.keywords]
    pages = page_count(pdfinfo, source)
    matches: list[dict[str, object]] = []
    with tempfile.TemporaryDirectory(prefix="ieos-ocr-") as temp_name:
        temp = Path(temp_name)
        for page in range(1, pages + 1):
            text = ocr_page(poppler, tesseract, source, page, temp)
            folded = text.casefold()
            if any(keyword in folded for keyword in normalized_keywords):
                matches.append({"page": page, "text": text, "keywords": [k for k in args.keywords if k.casefold() in folded]})
    payload = {
        "source": str(source),
        "sha256": sha256(source),
        "pages": pages,
        "keywords": args.keywords,
        "method": "pdftoppm 300dpi + tesseract psm11 eng",
        "matches": matches,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"source": str(source), "pages": pages, "matches": len(matches), "output": str(args.output)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
