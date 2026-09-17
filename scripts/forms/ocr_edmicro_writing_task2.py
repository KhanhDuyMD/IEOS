from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path


PDF = Path(r"D:\Edmicro IELTS\Edmicro IELTS - Tài liệu học viên\Sách IELTS\Lessons for IELTS\IELTS Lessons for Writing.pdf")
OUTPUT = Path(r"D:\IEOS\content\forms\edmicro-ocr-candidates\lessons-writing-task2.json")
DPI = 300
PSM = "6"
EXPECTED_SHA256 = "adc2e813bc26da6188dbccd126c13769ff951392296f529af30ddf2861439753"
EXPECTED_PAGES = 212
METHOD = "local Poppler pdftoppm -r 300 -png + local Tesseract -l eng --psm 6"


def tool(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise RuntimeError(f"missing tool: {name}")
    return path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def page_count(pdfinfo: str) -> int:
    result = subprocess.run([pdfinfo, str(PDF)], capture_output=True, text=True, encoding="utf-8", errors="replace", check=True)
    match = re.search(r"^Pages:\s*(\d+)\s*$", result.stdout, re.MULTILINE)
    if not match:
        raise RuntimeError("pdf page count unavailable")
    return int(match.group(1))


def ocr_page(page: int, pdftoppm: str, tesseract: str, temp: Path, psm: str = PSM) -> str:
    prefix = temp / f"page-{page:04d}"
    subprocess.run(
        [pdftoppm, "-f", str(page), "-l", str(page), "-r", str(DPI), "-png", "-singlefile", str(PDF), str(prefix)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
        timeout=180,
    )
    result = subprocess.run(
        [tesseract, str(prefix.with_suffix(".png")), "stdout", "-l", "eng", "--psm", psm],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
        timeout=180,
    )
    return result.stdout.replace("\r\n", "\n").replace("\r", "\n").strip()


def page_confidence(page: int, tesseract: str, temp: Path, psm: str) -> float:
    image = temp / f"page-{page:04d}.png"
    result = subprocess.run(
        [tesseract, str(image), "stdout", "-l", "eng", "--psm", psm, "tsv"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
        timeout=180,
    )
    values = []
    for line in result.stdout.splitlines()[1:]:
        fields = line.split("\t")
        if len(fields) >= 12:
            try:
                value = float(fields[10])
            except ValueError:
                continue
            if value >= 0:
                values.append(value)
    return round(sum(values) / len(values) / 100, 3) if values else 0.0


def likely_task2(text: str) -> bool:
    return bool(re.search(r"\btask\s*2\b|write\s+(?:about|at least)|spend\s+about\s+40\s+minutes", text, re.IGNORECASE))


def likely_prompt(text: str) -> bool:
    return bool(re.search(r"the topic|here is the topic|some people|some teenagers|young people|the olympic games|the increase in tourist|mobile phones represent|evaluate these", text, re.IGNORECASE))


def candidate(page: int, printed_page: int, prompt: str, instructions: str, confidence: float, uncertainties: list[str]) -> dict:
    return {
        "id": f"edmicro-writing-task2-pdf-page-{page:03d}",
        "promptText": prompt,
        "taskType": "TASK_2",
        "surroundingTaskInstructions": instructions,
        "source": {"path": str(PDF), "sha256": EXPECTED_SHA256, "page": page, "printedPage": printed_page},
        "extraction": {
            "method": METHOD,
            "confidence": confidence,
            "confidenceBasis": "Mean full-page Tesseract TSV word confidence, 0-1; prompt boundary reviewed from rendered page.",
            "uncertain": bool(uncertainties),
            "uncertainties": uncertainties,
        },
    }


def confirmed_candidates() -> list[dict]:
    return [
        candidate(26, 24,
            "Some people say that doing a team sport, such as soccer or basketball, is very\npopular because it has many benefits. What are the advantages of doing a team\nsport?",
            "This Unit and IELTS In Task 2 of the IELTS Writing test, you are asked to write\na 250-word essay. This type of essay consists of an\nintroduction, two or three body paragraphs, and a conclusion. in this unit, you will learn\nhow to write the first body paragraph of an essay which describes the benefits, or\nadvantages, of something.\nThe topic for the first model essay is:",
            0.861, []),
        candidate(42, 40,
            "Some teenagers spend a lot of time playing computer games, and this can cause\nboth social and health problems for them. What are some of the problems caused by\nplaying computer games?",
            "This Unit and IELTS In this unit, you will learn how to write a body paragraph of a\nTask 2 essay which asks you to describe a problem or an\nissue.\nThe topic for the first model essay is:",
            0.945, []),
        candidate(48, 46,
            "Some teenagers spend a lot of time on social networking sites, such as\nFacebook or MySpace, and this can cause problems for them. What are some\nof the problems caused by putting personal information onto the Internet?",
            "15 Look at this essay topic and then put the jumbled sentences which follow into the right order to\nmake a paragraph.",
            0.952, []),
        candidate(66, 64,
            "Some people think that single-sex schools are better for students than co-ed schools.\nTo what extent do you agree with this opinion?",
            "This Unit and IELTS In this unit, you will learn how to write two body paragraphs of\na Task 2 essay which asks you to give your opinion on an issue.\nModel 1 discusses one side of the issue, and Model 2 discusses the other side. You will\nbe asked to write your own paragraph discussing a third opinion on the same topic.\nThe topic for the model essay is:",
            0.942, []),
        candidate(82, 80,
            "In the world today, there is a problem with food production. As a result, some people\ndo not have enough to eat. Suggest some ways that farmers can solve this problem.",
            "This Unit and IELTS In this unit, you will learn how to write two body paragraphs\nof a Task 2 essay which asks you to describe solutions to a\nproblem or an issue.\nThe topic for the first model essay is:",
            0.926, []),
        candidate(90, 88,
            "Some parents believe that there is no harm in allowing their children to watch TV\nprogrammes and movies that contain a lot of violence. To what extent do you agree\nwith this opinion?",
            "This Unit and IELTS In many IELTS Task 2 essays, you are asked to write about\ntwo sides of an issue and give your opinion. In this unit,\nyou will learn how to write the body paragraphs of an essay giving your opinion on\ncensorship.\nHere is the topic for the first model essay:",
            0.950, []),
        candidate(98, 96,
            "Some countries attempt to solve the problem of traffic congestion by limiting the\nuse of cars in inner-city areas. What are the advantages and disadvantages of this\napproach to urban planning?",
            "This Unit and IELTS Some Task 2 essays ask the writer to discuss the\nadvantages or disadvantages of something. In this unit,\nyou will learn how to write an introduction and two body paragraphs of an essay\nwhich discusses advantages and disadvantages.\nHere is the topic for the first model essay:",
            0.840, ["Non-prompt page OCR is noisy; prompt text retained without correction."]),
        candidate(130, 128,
            "Young people who are still at school often feel just as much stress as working\nadults. What are some of the causes of this stress, and how does it affect individual\nstudents?",
            "This Unit and IELTS Some IELTS Task 2 essays ask the writer to describe the\ncauses and effects of an issue. In this unit, you will write an\nintroduction and two body paragraphs for an essay which discusses causes and effects.\nThe topic for the first model essay is:",
            0.939, []),
        candidate(136, 134,
            "In some countries in the world, youths commonly commit crimes such as\ntheft or even violence. What are some of the causes of youth crime, and how\ndoes this affect the youths themselves and society as a whole?",
            "Guided Writing\nHere is the topic for Model 2:",
            0.925, []),
        candidate(137, 135,
            "Hamework is part of high school students\uFFFD life. Some people think that\nstudents get too much homework nowadays. Why do you think students get\nmore hamework now than before, and what are the possible results of this?",
            "Writing Practice\n25 Write your own introduction and two body paragraphs for an essay on the following topic:",
            0.918, ["OCR emitted Hamework and hamework; U+FFFD in students\uFFFD life. Text preserved; no correction applied."]),
        candidate(154, 152,
            "The Olympic Games is a major international sporting event, and the opportunity to host\nthis event is keenly contested by many countries. In your opinion, what are the major\nbenefits and drawbacks of hosting an international sporting event such as the Olympic\nGames?",
            "This Unit and IELTS ae . . we . .\nIn this unit, you will practise writing an introduction and two\nbody paragraphs for a Task 2 essay. This essay asks you to\nwrite about advantages and disadvantages, and then to give your opinion.\nHere is the topic for the first model:",
            0.785, ["Page mean confidence is 0.785; surrounding OCR is noisy. Prompt retained as OCR output, including Olympic Games is."]),
        candidate(162, 160,
            "Some people say that mobile phones represent a danger to users because of the\npossible health issues, such as cancer or brain damage, associated with them. Others\nsay that mobile phones are a great benefit to mankind.\nEvaluate these two viewpoints and give your own opinion.",
            "This Unit and IELTS a . . i . .\nin this unit, you will practise writing an introduction, two body\nparagraphs, and a conclusion for a Task 2 essay. In this essay,\nyou are asked to evaluate two points of view and say which one you agree with.\nHere is the topic for the first model essay:",
            0.918, ["OCR artifacts appear in surrounding header text; prompt retained without correction."]),
        candidate(167, 165,
            "Some people say that it is dangerous to use cell phones in cars because of the risk of accidents. Others\nbelieve that having a cell phone in your car is better for safety. Evaluate these two viewpoints and give\nyour own opinion.",
            "Writing conclusions (1): Identify parts of a conclusion\nConclusions go at the end of the essay. In IELTS Task 2 writing, they should be short,\nonly one or two sentences. You need to:\n* \uFFFD briefly summarise your ideas\n* give your opinion\n12 Look at the conclusion in Model 1. Find the summarising part and the opinion part.\nGuided Writing\nHere is the topic for Model 2:",
            0.952, ["Surrounding bullet marker was emitted as U+FFFD; prompt text retained."]),
        candidate(170, 168,
            "The increase in tourist numbers is causing damage to famous places, such as the\nSistine Chapel and the Great Wall of China. Describe some of the causes of these\nproblems and suggest some solutions for them.",
            "This Unit and IELTS In this unit, you will practise writing an introduction, two body\n- paragraphs, and a conclusion for a Task 2 essay. This essay\nis asking you to write about problems and solutions.\nHere is the topic for the first model essay:",
            0.723, ["Page mean confidence is 0.723; surrounding header/image OCR is noisy. Prompt retained as OCR output."]),
    ]


def build_payload() -> dict:
    pdfinfo = tool("pdfinfo")
    tool("pdftoppm")
    tool("tesseract")
    observed_hash = sha256(PDF)
    observed_pages = page_count(pdfinfo)
    if observed_hash != EXPECTED_SHA256 or observed_pages != EXPECTED_PAGES:
        raise RuntimeError("source verification failed")
    return {
        "schemaVersion": "edmicro-ocr-candidates-v1",
        "status": "CANDIDATE",
        "readyForImport": False,
        "databaseImportAttempted": False,
        "sqliteWrites": False,
        "source": {
            "path": str(PDF),
            "sha256": observed_hash,
            "pages": observed_pages,
            "pageNumbering": "1-based PDF page",
        },
        "extraction": {
            "method": METHOD,
            "tool": "Poppler pdftoppm + Tesseract",
            "poppler": "pdftoppm 26.07.0",
            "tesseract": "5.5.3.20260724",
            "language": "eng",
            "renderDpi": DPI,
            "psm": int(PSM),
            "exactOcrPreserved": True,
        },
        "candidates": confirmed_candidates(),
        "blockers": [
            "OCR candidates only; no SQLite/import attempted.",
            "OCR uncertainty is preserved in each record; no text was silently corrected.",
        ],
        "validation": {"sourceHash": "PASS", "pdfPageCount": "PASS", "selfCheck": "PENDING"},
    }


def scan(pages_to_read: list[int] | None = None, psm: str = PSM, prompt_only: bool = False) -> None:
    pdfinfo, pdftoppm, tesseract = tool("pdfinfo"), tool("pdftoppm"), tool("tesseract")
    pages = page_count(pdfinfo)
    with tempfile.TemporaryDirectory(prefix="ieos-edmicro-writing-") as directory:
        temp = Path(directory)
        print(f"PDF_PAGES={pages}")
        print(f"PDF_SHA256={sha256(PDF)}")
        focused = pages_to_read is not None
        pages_to_read = pages_to_read or list(range(1, pages + 1))
        for page in pages_to_read:
            text = ocr_page(page, pdftoppm, tesseract, temp, psm)
            selected = likely_prompt(text) if prompt_only else likely_task2(text)
            if (focused and not prompt_only) or selected:
                confidence = page_confidence(page, tesseract, temp, psm) if focused else None
                prefix = f"\n===== PDF_PAGE {page} ====="
                if confidence is not None:
                    prefix += f"\nPAGE_MEAN_TESSERACT_CONFIDENCE={confidence}"
                print(f"{prefix}\n{text}")


def self_check(payload: dict) -> None:
    assert payload["source"]["path"] == str(PDF)
    assert payload["source"]["sha256"] == EXPECTED_SHA256
    assert payload["source"]["pages"] == EXPECTED_PAGES
    assert payload["extraction"]["renderDpi"] == DPI
    assert payload["extraction"]["tool"] == "Poppler pdftoppm + Tesseract"
    assert payload["extraction"]["psm"] == int(PSM)
    assert len(payload["candidates"]) == 14
    assert len({item["id"] for item in payload["candidates"]}) == len(payload["candidates"])
    assert all(item["taskType"] == "TASK_2" for item in payload["candidates"])
    assert all(item["source"]["path"] == str(PDF) for item in payload["candidates"])
    assert all(item["source"]["sha256"] == payload["source"]["sha256"] for item in payload["candidates"])
    assert all(isinstance(item["source"]["page"], int) and item["source"]["page"] > 0 for item in payload["candidates"])
    assert all(item["promptText"] and item["surroundingTaskInstructions"] for item in payload["candidates"])
    assert payload["databaseImportAttempted"] is False
    assert payload["sqliteWrites"] is False
    print("SELF-CHECK PASS")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scan", action="store_true")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--pages", help="comma-separated PDF pages for focused OCR")
    parser.add_argument("--psm", default=PSM)
    parser.add_argument("--prompt-only", action="store_true")
    args = parser.parse_args()
    if args.scan or args.pages:
        pages = [int(value) for value in args.pages.split(",")] if args.pages else None
        scan(pages, args.psm, args.prompt_only)
        return 0
    if args.write:
        payload = build_payload()
        self_check(payload)
        payload["validation"]["selfCheck"] = "PASS"
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"WROTE {OUTPUT}")
        print(f"STATUS={payload['status']} CANDIDATES={len(payload['candidates'])} SQLITE_IMPORT=NOT_RUN")
        return 0
    raise SystemExit("Use --scan, --pages, or --write.")


if __name__ == "__main__":
    raise SystemExit(main())
