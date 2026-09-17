from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from zipfile import BadZipFile, ZipFile


class TextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data: str) -> None:
        if data.strip():
            self.parts.append(data.strip())


def docx_text(path: Path) -> str:
    import xml.etree.ElementTree as ET

    with ZipFile(path) as archive:
        xml = ET.fromstring(archive.read("word/document.xml"))
    paragraphs = []
    for paragraph in xml.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"):
        words = [node.text or "" for node in paragraph.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t")]
        if words:
            paragraphs.append("".join(words))
    return "\n".join(paragraphs)


def epub_text(path: Path) -> str:
    parser = TextParser()
    parts = []
    with ZipFile(path) as archive:
        for name in archive.namelist():
            if name.lower().endswith(('.html', '.xhtml', '.htm')):
                parser.feed(archive.read(name).decode("utf-8", errors="ignore"))
                parts.extend(parser.parts)
                parser.parts.clear()
    return "\n".join(parts)


def extract(path: Path, kind: str) -> tuple[str, str]:
    if kind == "pdf":
        try:
            from pypdf import PdfReader

            pages = []
            for index, page in enumerate(PdfReader(str(path), strict=False).pages, start=1):
                pages.append(f"[PAGE {index}]\n{page.extract_text() or ''}")
            return "\n\n".join(pages), "pypdf"
        except ModuleNotFoundError:
            from markitdown import MarkItDown

            return MarkItDown().convert(str(path)).text_content, "markitdown"
    if kind == "docx":
        return docx_text(path), "docx-xml"
    if kind in {"txt", "md"}:
        return path.read_text(encoding="utf-8", errors="ignore"), "plain-text"
    if kind == "epub":
        return epub_text(path), "epub-html"
    if kind == "xlsx":
        from openpyxl import load_workbook

        workbook = load_workbook(path, read_only=True, data_only=True)
        lines = [f"[SHEET] {sheet.title}\n[ROWS] {sheet.max_row}\n[COLUMNS] {sheet.max_column}" for sheet in workbook.worksheets]
        return "\n\n".join(lines), "xlsx-metadata-only"
    raise ValueError(kind)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--worker')
    parser.add_argument('--start', type=int, default=0)
    parser.add_argument('--end', type=int)
    args = parser.parse_args()
    root = Path(__file__).parents[1]
    catalog = json.loads((root / "content/source_catalog.json").read_text(encoding="utf-8"))
    rights = json.loads((root / "content/rights_override.json").read_text(encoding="utf-8"))
    allowed = {"pdf", "docx", "epub", "txt", "md", "xlsx"}
    output_root = root / "data/content/fulltext"
    records = [item for item in catalog["files"] if item["kind"] in allowed and item["rootId"] in rights["scopeRoots"]]
    selected = records[args.start:args.end]
    manifest = []
    failures = []
    for item in selected:
        path = Path(item["absolutePath"])
        if not path.exists():
            failures.append({"sourceId": item["sourceId"], "error": "missing source"})
            continue
        try:
            text, method = extract(path, item["kind"])
            destination = output_root / f"{item['sourceId']}.txt"
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_text(text, encoding="utf-8")
            manifest.append({"sourceId": item["sourceId"], "relativePath": item["relativePath"], "textPath": str(destination.relative_to(root)), "characters": len(text), "method": method, "rightsStatus": rights["rightsStatus"], "storagePolicy": rights["storagePolicy"]})
        except Exception as error:
            failures.append({"sourceId": item["sourceId"], "error": str(error)})
    output_root.mkdir(parents=True, exist_ok=True)
    payload = {"schemaVersion": "fulltext-manifest-v1", "generatedAt": datetime.now(timezone.utc).isoformat(), "rights": rights, "start": args.start, "end": args.end, "files": manifest, "failures": failures}
    destination = output_root / "manifests" / f"{args.worker}.json" if args.worker else output_root / "manifest.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"extracted": len(manifest), "failures": len(failures), "output": str(output_root)}))


if __name__ == "__main__":
    main()
