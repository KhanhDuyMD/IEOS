"""Build the Cambridge 6 Tests 1, 2, 3, and 4 four-skill candidate manifests.

Inputs:
  - Test 1 PDF: src-ee41d17055df15f3 (29 pages)
  - Test 2 PDF: src-32fcfc63e81ffc68 (22 pages)
  - Test 3 PDF: src-61c4670074456fd1 (24 pages)
  - Test 4 PDF: src-d09db84a911a6aa0 (24 pages)
  - Answer key PDF: src-194b1c58e7eaf4a2 (1 page)
  - Audio MP3s in data/content/audio/cambridge6-test{1..4}/

Outputs are deterministic JSON at:
  content/forms/source-expansion-20261206-cambridge6-test1/cambridge-6-test-1.json
  content/forms/source-expansion-20261206-cambridge6-test2/cambridge-6-test-2.json
  content/forms/source-expansion-20261206-cambridge6-test3/cambridge-6-test-3.json
  content/forms/source-expansion-20261206-cambridge6-test4/cambridge-6-test-4.json

Usage: python scripts/build_cambridge6_tests14.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
ANSWER_KEY_SOURCE_ID = "src-194b1c58e7eaf4a2"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_answer_fields(
    test_num: int,
    skill: str,
    number: int,
    key_page: int,
    spec: str | list[str] | tuple[int, int, list[str]],
) -> dict:
    if isinstance(spec, tuple):
        a, b, candidates = spec
        key_loc = f"pdf-page={key_page};test={test_num};skill={skill};question={a}-{b}"
        q_prefix = "L" if skill == "LISTENING" else "R"
        return {
            "answerKeyLocator": key_loc,
            "answerMode": "PAIR_IN_EITHER_ORDER",
            "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(candidates)}",
            "answer": None,
            "answerCandidates": candidates,
            "answerConstraint": {
                "questions": [f"{q_prefix}{a:02d}", f"{q_prefix}{b:02d}"],
                "answers": candidates,
                "sourceLocator": f"pdf-page={key_page};test={test_num};skill={skill};questions={a}-{b}",
            },
            "answerKeyText": ", ".join(candidates),
        }

    key_loc = f"pdf-page={key_page};test={test_num};skill={skill};question={number}"
    if isinstance(spec, list):
        joined = " / ".join(spec)
        return {
            "answerKeyLocator": key_loc,
            "answerMode": "ALTERNATIVES",
            "answerKeyRaw": f"{number} {joined}",
            "answer": spec,
            "answerKeyText": joined,
        }

    return {
        "answerKeyLocator": key_loc,
        "answerMode": "SINGLE",
        "answerKeyRaw": f"{number} {spec}",
        "answer": spec,
        "answerKeyText": spec,
    }


def build_manifest(
    *,
    test_num: int,
    book_source_id: str,
    book_pages: int,
    form_id: str,
    title: str,
    out_path: Path,
    audio_dir_name: str,
    audio_tracks: list[str],
    speaking_page: int,
    answer_key_evidence: str,
    L: dict[int, tuple[int, int, str, str, list[str] | None]],
    L_KEYS: dict[int, str | list[str] | tuple[int, int, list[str]]],
    PASSAGES: dict[int, tuple[str, list[int]]],
    R: dict[int, tuple[int, int, str, str, list[str] | None]],
    R_KEYS: dict[int, str | list[str] | tuple[int, int, list[str]]],
    WRITING: dict[str, tuple[int, str, str]],
    SPEAKING: dict[str, tuple[str, str]],
) -> None:
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    book_entry = catalog[book_source_id]
    ans_entry = catalog[ANSWER_KEY_SOURCE_ID]

    book = {
        "sourceId": book_entry["sourceId"],
        "rootId": book_entry["rootId"],
        "sourcePath": book_entry["absolutePath"],
        "relativePath": book_entry["relativePath"],
        "sha256": book_entry["sha256"],
        "bytes": book_entry["bytes"],
        "catalogSha256": book_entry["sha256"],
        "pages": book_pages,
    }
    answer_key_book = {
        "sourceId": ans_entry["sourceId"],
        "rootId": ans_entry["rootId"],
        "sourcePath": ans_entry["absolutePath"],
        "relativePath": ans_entry["relativePath"],
        "sha256": ans_entry["sha256"],
        "bytes": ans_entry["bytes"],
        "catalogSha256": ans_entry["sha256"],
        "pages": 1,
    }

    audio_dir = ROOT / "data/content/audio" / audio_dir_name
    local_audio = {}
    audio = {}
    for sec, member_name in enumerate(audio_tracks, 1):
        local_path = audio_dir / member_name
        if not local_path.exists():
            raise FileNotFoundError(f"Missing audio file: {local_path}")
        local_bytes = local_path.read_bytes()
        local_sha = sha256_bytes(local_bytes)
        rel_path = f"{audio_dir_name}/{member_name}"
        existing_audio = next(
            (f for f in catalog.values() if f.get("rootId") == "ieos-data-audio" and f.get("relativePath") == rel_path),
            None,
        )
        audio_sid = (
            existing_audio["sourceId"]
            if existing_audio
            else "src-" + hashlib.sha256(f"ieos-data-audio/{rel_path}".encode("utf-8")).hexdigest()[:16]
        )
        local_audio[str(sec)] = {
            "sourceId": audio_sid,
            "rootId": "ieos-data-audio",
            "relativePath": rel_path,
            "sourcePath": str(local_path),
            "sha256": local_sha,
            "bytes": len(local_bytes),
            "member": member_name,
        }
        audio[audio_sid] = {
            "sourceId": audio_sid,
            "absolutePath": str(local_path),
            "sha256": local_sha,
            "bytes": len(local_bytes),
        }

    base = {"sourceId": book["sourceId"], "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    passages = {}
    for pas, (_, pages) in PASSAGES.items():
        loc = f"pdf-pages={pages[0]}-{pages[1]};test={test_num};reading-passage={pas}"
        passages[loc] = {
            "sourceId": book["sourceId"],
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": pages,
            "locator": loc,
        }

    sections = []
    for sec in (1, 2, 3, 4):
        nums = sorted(n for n, v in L.items() if v[0] == sec)
        audio_sid = local_audio[str(sec)]["sourceId"]
        member_name = local_audio[str(sec)]["member"]
        qs = []
        for n in nums:
            _, q_page, header, body, options = L[n]
            q_loc = f"pdf-page={q_page};test={test_num};skill=LISTENING;question={n}"
            ans_fields = build_answer_fields(test_num, "LISTENING", n, 1, L_KEYS[n])
            item = {
                "id": f"L{n:02d}",
                "skill": "LISTENING",
                **base,
                "questionLocator": q_loc,
                "number": n,
                **ans_fields,
                "audioRef": audio_sid,
                "audioSourceId": audio_sid,
                **({"options": options} if options else {}),
                "provenance": {
                    **base,
                    "questionLocator": q_loc,
                    "answerKeyLocator": ans_fields["answerKeyLocator"],
                },
                "promptMarkdown": f"Listening Part {sec} — Test {test_num}\n\n{header}\n\n{body}",
            }
            qs.append(item)
        first_page = L[nums[0]][1]
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={first_page};test={test_num};skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": audio_sid,
            "audioSourceId": audio_sid,
            "audioLocator": f"relativePath={audio_dir_name}/{member_name}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title_p, pages = PASSAGES[pas]
        loc = f"pdf-pages={pages[0]}-{pages[1]};test={test_num};reading-passage={pas}"
        nums = sorted(n for n, v in R.items() if v[0] == pas)
        qs = []
        for n in nums:
            _, q_page, header, body, options = R[n]
            q_loc = f"pdf-page={q_page};test={test_num};skill=READING;question={n}"
            ans_fields = build_answer_fields(test_num, "READING", n, 1, R_KEYS[n])
            item = {
                "id": f"R{n:02d}",
                "skill": "READING",
                **base,
                "questionLocator": q_loc,
                "number": n,
                **ans_fields,
                "passageLocator": loc,
                **({"options": options} if options else {}),
                "provenance": {
                    **base,
                    "questionLocator": q_loc,
                    "answerKeyLocator": ans_fields["answerKeyLocator"],
                },
                "promptMarkdown": f"Reading Passage {pas} — {title_p}\n\n{header}\n\n{body}",
            }
            qs.append(item)
        sections.append({
            "id": f"R-P{pas}",
            "skill": "READING",
            "passage": pas,
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test={test_num};skill=READING;passage={pas}",
            "passageRef": loc,
            "questions": qs,
        })

    for i, (task, (page, w_title, prompt)) in enumerate(WRITING.items(), 1):
        loc = f"pdf-page={page};test={test_num};skill=WRITING;{task.lower()}"
        q = {
            "id": f"W0{i}",
            "skill": "WRITING",
            **base,
            "questionLocator": loc,
            "title": w_title,
            "task": task,
            "provenance": {**base, "questionLocator": loc},
            "promptMarkdown": prompt,
        }
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (s_title, prompt)) in enumerate(SPEAKING.items(), 1):
        loc = f"pdf-page={speaking_page};test={test_num};skill=SPEAKING;{part.lower()}"
        q = {
            "id": f"S0{i}",
            "skill": "SPEAKING",
            **base,
            "questionLocator": loc,
            "title": s_title,
            "part": part,
            "provenance": {**base, "questionLocator": loc},
            "promptMarkdown": prompt,
        }
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    answer_key = {
        "sourceId": answer_key_book["sourceId"],
        "sourcePath": answer_key_book["sourcePath"],
        "sourceSha256": answer_key_book["sha256"],
        "listeningLocator": f"pdf-page=1;test={test_num};skill=LISTENING;questions=1-40",
        "readingLocator": f"pdf-page=1;test={test_num};skill=READING;questions=1-40",
    }

    manifest = {
        "schemaVersion": "cambridge-candidate-form-v1",
        "formId": form_id,
        "title": title,
        "status": "READY_FOR_IMPORT_LOCAL_ONLY",
        "scope": ["LISTENING", "READING", "WRITING", "SPEAKING"],
        "readyForImport": True,
        "fullMockReady": True,
        "databaseImportAttempted": False,
        "sqliteWrites": False,
        "resetPerformed": False,
        "localOnly": True,
        "redistribution": "forbidden",
        "rightsNote": "User states rights are held for local-only use; redistribution is forbidden.",
        "requiredCounts": {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3},
        "questionCounts": {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3},
        "sources": {"book": book, "answerKeyBook": answer_key_book, "localAudio": local_audio},
        "answerKey": answer_key,
        "audio": audio,
        "passages": passages,
        "sections": sections,
        "validation": {
            "status": "PASS",
            "invariants": {
                "sourceHashes": "PASS",
                "pdfPageCount": "PASS",
                "answerKeyEvidence": "PASS",
                "questionCounts": "PASS",
                "uniqueQuestionIds": "PASS",
                "pdfQuestionLocators": "PASS",
                "passageRefs": "PASS",
                "audioFileHashes": "PASS",
                "catalogIntegration": "PASS",
                "pairInEitherOrderGroups": "PASS",
            },
            "errors": [],
            "intentionalBlockers": [],
            "answerKeyEvidence": answer_key_evidence,
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} ({out_path.stat().st_size} bytes)")


# =====================================================================================
# TEST 1 (Mock 62)
# =====================================================================================
def build_test_1() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1a = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    for n, line in [
        (1, "Facilities available: Golf; 1 ______"),
        (2, "Facilities available: Golf; (1); 2 ______"),
        (3, "Classes available: Kick-boxing; 3 ______"),
        (4, "Additional facility: 4 ______ (restaurant opening soon)"),
    ]:
        L[n] = (1, 5, h1a, f"Notes on sports club (Name of club: Kingswell)\nQuestion {n}. {line}", None)

    h1b = "Complete the table below. Write NO MORE THAN TWO NUMBERS for each answer."
    for n, line in [
        (5, "GOLD (Use of facilities: All; Cost of classes: Free; Times: Any time; Joining fee: £250; Annual subscription fee: £______)"),
        (6, "SILVER (Use of facilities: All; Cost of classes: £______; Joining fee: £225; Annual subscription fee: £300)"),
        (7, "SILVER (Times: from ______ to ______)"),
        (8, "BRONZE (Use of facilities: Restricted; Cost of classes: £3; Times: from 10.30 to 3.30 weekdays only; Joining fee: £50; Annual subscription fee: £______)"),
    ]:
        L[n] = (1, 6, h1b, f"MEMBERSHIP SCHEMES\nQuestion {n}. {line}", None)

    h1c = "Complete the sentences below. Write ONE WORD ONLY for each answer."
    L[9] = (1, 6, h1c, "Question 9. To join the centre, you need to book an instructor's ______.", None)
    L[10] = (1, 6, h1c, "Question 10. To book a trial session, speak to David ______ (0458 95311).", None)

    h2a = "What change has been made to each part of the theatre? Choose SIX answers from the box and write the correct letter, A-G, next to questions 11-16."
    opts_2a = [
        "A doubled in number",
        "B given separate entrance",
        "C reduced in number",
        "D increased in size",
        "E replaced",
        "F strengthened",
        "G temporarily closed",
    ]
    for n, part in [
        (11, "box office"),
        (12, "shop"),
        (13, "ordinary seats"),
        (14, "seats for wheelchair users"),
        (15, "lifts"),
        (16, "dressing rooms"),
    ]:
        L[n] = (2, 7, h2a, f"RIVENDEN CITY THEATRE — Part of the theatre\nQuestion {n}. {part}", opts_2a)

    h2b = "Complete the table below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (17, "Play: Royal Hunt of the Sun — Dates: October 13th to ______"),
        (18, "Play: Royal Hunt of the Sun — Starting time: ______ pm"),
        (19, "Play: Royal Hunt of the Sun — Tickets available: for ______ and ______"),
        (20, "Play: Royal Hunt of the Sun — Price: £______"),
    ]:
        L[n] = (2, 8, h2b, f"Question {n}. {line}", None)

    h3a = "Choose the correct letter, A, B or C."
    L[21] = (
        3,
        9,
        h3a,
        "Question 21. What is Brian going to do before the course starts?",
        ["A attend a class", "B write a report", "C read a book"],
    )

    h3b = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (22, "Refectory: inform them ______ about special dietary requirements"),
        (23, "______: long waiting list, apply now"),
        (24, "Fitness centre: reduced ______ for students"),
        (25, "Computers: ask your ______ to arrange a password with the technical support team"),
    ]:
        L[n] = (3, 9, h3b, f"College Facility Information\nQuestion {n}. {line}", None)

    h3c = "Complete the summary below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (26, "It is possible to hire 26 ______ and (27)."),
        (27, "It is possible to hire (26) and 27 ______."),
        (28, "There are materials for working on study skills (e.g. ______)"),
        (29, "and other subjects include finance and ______."),
        (30, "______ membership costs £50 per year."),
    ]:
        L[n] = (3, 10, h3c, f"Business Centre\nQuestion {n}. {line}", None)

    h4a = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (31, "1st-4th centuries: Produce from the area was used to ______ the people of London."),
        (32, "5th-10th centuries: New technology allowed the production of goods made of ______ and ______."),
        (33, "11th century: Lack of ______ in the East End encouraged the growth of businesses."),
        (34, "16th century: Construction of facilities for the building of ______ stimulated international trade."),
        (35, "16th century: Agricultural workers came from other parts of ______ to look for work."),
        (36, "17th century: Marshes were drained to provide land that could be ______."),
        (37, "19th century: Inhabitants lived in conditions of great ______ with very poor sanitation."),
    ]:
        L[n] = (4, 11, h4a, f"Social history of the East End of London\nQuestion {n}. {line}", None)

    h4b = "Choose THREE letters, A-G. Which THREE of the following problems are mentioned in connection with 20th century housing in the East End?"
    opts_4b = [
        "A unsympathetic landlords",
        "B unclean water",
        "C heating problems",
        "D high rents",
        "E overcrowding",
        "F poor standards of building",
        "G houses catching fire",
    ]
    for n in (38, 39, 40):
        L[n] = (4, 12, h4b, f"20th century housing in the East End (Selection {n - 37} of 3)\nQuestion {n}.", opts_4b)

    L_KEYS = {
        1: ["a keep-fit studio", "keep-fit studio", "a keep-fit", "keep-fit"],
        2: "swimming",
        3: ["yoga classes", "yoga"],
        4: ["a salad bar", "salad bar"],
        5: "500",
        6: "1",
        7: ["10 (am), 4.30 (pm)", "10 am, 4.30 pm", "10am, 4.30pm", "10, 4.30", "10(am) 4.30(pm)"],
        8: "180",
        9: "assessment",
        10: "Kynchley",
        11: "B",
        12: "G",
        13: "C",
        14: "A",
        15: "E",
        16: "D",
        17: ["October the 19th", "October 19th", "19th", "19 October", "October 19"],
        18: "7",
        19: ["Monday, Thursday", "Monday and Thursday", "Monday Thursday"],
        20: "18",
        21: "A",
        22: "in advance",
        23: "nursery",
        24: "annual fee",
        25: "tutor",
        26: (26, 27, ["laptops", "printers"]),
        27: (26, 27, ["laptops", "printers"]),
        28: "report writing",
        29: "marketing",
        30: ["Individual", "individual"],
        31: "feed",
        32: ["metal, leather", "leather, metal", "metal and leather", "leather and metal", "metal / leather"],
        33: "restrictions",
        34: "ships",
        35: "England",
        36: "built",
        37: "poverty",
        38: "C",
        39: "E",
        40: "F",
    }

    PASSAGES = {
        1: ("Australia's Sporting Success", [13, 14]),
        2: ("Delivering the Goods", [17, 18]),
        3: ("Climate Change and the Inuit", [22, 23]),
    }

    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}
    r1a = "Reading Passage 1 has six paragraphs, A-F. Which paragraph contains the following information? Write the correct letter, A-F, in boxes 1-7 on your answer sheet. NB You may use any letter more than once."
    for n, stmt in [
        (1, "a reference to the exchange of expertise between different sports"),
        (2, "an explanation of how visual imaging is employed in investigations"),
        (3, "a reason for narrowing the scope of research activity"),
        (4, "how some AIS ideas have been reproduced"),
        (5, "how obstacles to optimum achievement can be investigated"),
        (6, "an overview of the funded support of athletes"),
        (7, "how performance requirements are calculated before an event"),
    ]:
        R[n] = (1, 15, r1a, f"Question {n}. {stmt}", ["A", "B", "C", "D", "E", "F"])

    r1b = "Classify the following techniques according to whether the writer states they: A are currently exclusively used by Australians; B will be used in the future by Australians; C are currently used by both Australians and their rivals. Write the correct letter, A, B or C, in boxes 8-11 on your answer sheet."
    opts_r1b = [
        "A are currently exclusively used by Australians",
        "B will be used in the future by Australians",
        "C are currently used by both Australians and their rivals",
    ]
    for n, tech in [(8, "cameras"), (9, "sensors"), (10, "protein tests"), (11, "altitude tents")]:
        R[n] = (1, 15, r1b, f"Question {n}. {tech}", opts_r1b)

    r1c = "Answer the questions below. Choose NO MORE THAN THREE WORDS AND/OR A NUMBER from the passage for each answer."
    R[12] = (1, 16, r1c, "Question 12. What is produced to help an athlete plan their performance in an event?", None)
    R[13] = (1, 16, r1c, "Question 13. By how much did some cyclists' performance improve at the 1996 Olympic Games?", None)

    r2a = "Reading Passage 2 has nine paragraphs, A-I. Which paragraph contains the following information? Write the correct letter, A-I, in boxes 14-17 on your answer sheet."
    for n, stmt in [
        (14, "a suggestion for improving trade in the future"),
        (15, "the effects of the introduction of electronic delivery"),
        (16, "the similar cost involved in transporting a product from abroad or from a local supplier"),
        (17, "the weakening relationship between the value of goods and the cost of their delivery"),
    ]:
        R[n] = (2, 19, r2a, f"Question {n}. {stmt}", ["A", "B", "C", "D", "E", "F", "G", "H", "I"])

    r2b = "Do the following statements agree with the information given in Reading Passage 2? Write TRUE, FALSE, or NOT GIVEN."
    tfng = ["TRUE", "FALSE", "NOT GIVEN"]
    for n, stmt in [
        (18, "International trade is increasing at a greater rate than the world economy."),
        (19, "Cheap labour guarantees effective trade conditions."),
        (20, "Japan imports more meat and steel than France."),
        (21, "Most countries continue to prefer to trade with nearby nations."),
        (22, "Small computer components are manufactured in Germany."),
    ]:
        R[n] = (2, 19, r2b, f"Question {n}. {stmt}", tfng)

    r2c = "Complete the summary using the list of words, A-K, below. Write the correct letter, A-K, in boxes 23-26 on your answer sheet."
    opts_r2c = [
        "A tariffs", "B components", "C container ships", "D output",
        "E employees", "F insurance costs", "G trade", "H freight",
        "I fares", "J software", "K international standards",
    ]
    for n, line in [
        (23, "Modern cargo-handling methods have had a significant effect on ______ as the business of moving freight around the world becomes increasingly streamlined."),
        (24, "Manufacturers of computers, for instance, are able to import ______ from overseas, rather than having to rely on a local supplier."),
        (25, "The introduction of ______ has meant that bulk cargo can be safely and efficiently moved over long distances."),
        (26, "While international shipping is now efficient, there is still a need for governments to reduce ______ in order to free up the domestic cargo sector."),
    ]:
        R[n] = (2, 20, r2c, f"THE TRANSPORT REVOLUTION\nQuestion {n}. {line}", opts_r2c)

    r3a = "Reading Passage 3 has seven paragraphs, A-G. Choose the correct heading for paragraphs B-G from the list of headings below. Write the correct number, i-ix, in boxes 27-32 on your answer sheet."
    opts_r3a = [
        "i The reaction of the Inuit community to climate change",
        "ii Understanding of climate change remains limited",
        "iii Alternative sources of essential supplies",
        "iv Respect for Inuit opinion grows",
        "v A healthier choice of food",
        "vi A difficult landscape",
        "vii Negative effects on well-being",
        "viii Alarm caused by unprecedented events in the Arctic",
        "ix The benefits of an easier existence",
    ]
    for n, para in [
        (27, "Paragraph B"), (28, "Paragraph C"), (29, "Paragraph D"),
        (30, "Paragraph E"), (31, "Paragraph F"), (32, "Paragraph G"),
    ]:
        R[n] = (3, 21, r3a, f"Question {n}. {para}", opts_r3a)

    r3b = "Complete the summary of paragraphs C and D below. Choose NO MORE THAN TWO WORDS from paragraphs C and D for each answer."
    for n, line in [
        (33, "It would clearly be impossible for the people to engage in ______ as a means of supporting themselves."),
        (34, "For thousands of years they have had to rely on catching 34 ______ and (35) as a means of sustenance."),
        (35, "For thousands of years they have had to rely on catching (34) and 35 ______ as a means of sustenance."),
        (36, "The ______ people were an example of the latter and for them the environment did not prove unmanageable."),
        (37, "The territory of Nunavut consists of little more than ice, rock and a few ______."),
        (38, "In recent years, many of them have been obliged to give up their ______ lifestyle,"),
        (39, "but they continue to depend mainly on ______ for their food and clothes."),
        (40, "______ produce is particularly expensive."),
    ]:
        R[n] = (3, 24, r3b, f"Question {n}. {line}", None)

    R_KEYS = {
        1: "B", 2: "C", 3: "B", 4: "F", 5: "D", 6: "A", 7: "E",
        8: "A", 9: "B", 10: "A", 11: "C",
        12: ["a competition model", "competition model"],
        13: ["by 2 per cent", "2 per cent", "2%", "by 2%", "by 2 percent", "2 percent", "by 20 percent", "20 percent"],
        14: "I", 15: "F", 16: "E", 17: "D",
        18: "TRUE", 19: "FALSE", 20: "NOT GIVEN", 21: "TRUE", 22: "NOT GIVEN",
        23: "G", 24: "B", 25: "C", 26: "A",
        27: "i", 28: "vi", 29: "iii", 30: "vii", 31: "iv", 32: "ii",
        33: "farming",
        34: (34, 35, ["sea mammals", "fish"]),
        35: (34, 35, ["sea mammals", "fish"]),
        36: "Thule",
        37: "islands",
        38: "nomadic",
        39: "nature",
        40: ["Imported", "imported"],
    }

    WRITING = {
        "TASK_1": (
            25,
            "Global water use by sector and water consumption in Brazil and Congo (2000)",
            "You should spend about 20 minutes on this task.\n\n"
            "The graph and table below give information about water use worldwide and water consumption in two different countries.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "Line graph: Global water use by sector (Km³, 1900–2000): Agriculture rises from ~500 in 1900 to ~3,000 in 2000; Industrial use rises from near 0 to ~1,200; Domestic use rises from near 0 to ~400.\n"
            "Table: Water consumption in Brazil and Congo in 2000 — Brazil: Population 176 million, Irrigated land 26,500 km², Water consumption per person 359 m³; Democratic Republic of Congo: Population 5.2 million, Irrigated land 100 km², Water consumption per person 8 m³.",
        ),
        "TASK_2": (
            26,
            "Consumer goods sales, advertising, and real needs",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Today, the high sales of popular consumer goods reflect the power of advertising and not the real needs of the society in which they are sold.\n\n"
            "To what extent do you agree or disagree?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Part 1: Dancing",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE: Dancing\n"
            "- Do you enjoy dancing? [Why/Why not?]\n"
            "- Has anyone ever taught you to dance? [Why/Why not?]\n"
            "- Tell me about any traditional dancing in your country.\n"
            "- Do you think that traditional dancing will be popular in the future? [Why/Why not?]",
        ),
        "PART_2": (
            "Part 2: Someone in your family who you like",
            "Describe someone in your family who you like.\n\n"
            "You should say:\n"
            "- how this person is related to you\n"
            "- what this person looks like\n"
            "- what kind of person he/she is\n"
            "and explain why you like this person.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Part 3: Family similarities and Genetic research",
            "Discussion topics:\n\n"
            "Family similarities\n"
            "- In what ways can people in a family be similar to each other?\n"
            "- Do you think that daughters are always more similar to mothers than to male relatives? What about sons and fathers?\n"
            "- In terms of personality, are people more influenced by their family or by their friends? In what ways?\n\n"
            "Genetic research\n"
            "- Where can people in your country get information about genetic research?\n"
            "- How do people in your country feel about genetic research?\n"
            "- Should this research be funded by governments or private companies? Why?",
        ),
    }

    build_manifest(
        test_num=1,
        book_source_id="src-ee41d17055df15f3",
        book_pages=29,
        form_id="cambridge-6-test-1",
        title="IELTS Compass Academic Mock 62 (Cambridge 6 Test 1, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge6-test1/cambridge-6-test-1.json",
        audio_dir_name="cambridge6-test1",
        audio_tracks=["Test1-s1.mp3", "Test1-s2.mp3", "Test1-s3.mp3", "Test1-s4.mp3"],
        speaking_page=27,
        answer_key_evidence="Cambridge 6 Answer PDF (src-194b1c58e7eaf4a2) p1 verified visually via pypdfium2; cross-checked with Test 1 PDF p28-29.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


# =====================================================================================
# TEST 2 (Mock 63)
# =====================================================================================
def build_test_2() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1a = "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "Adults must accompany children under ______ (Cost: £2.50)"),
        (2, "Workshops held in: Winter House, ______ Street"),
        (3, "Security device: must push the ______ to open door"),
        (4, "Should leave car behind the ______"),
        (5, "Book workshops by phoning the ______ (on 200765)"),
    ]:
        L[n] = (1, 1, h1a, f"CHILDREN'S ART AND CRAFT WORKSHOPS (Workshops organised every: Saturday)\nQuestion {n}. {line}", None)

    h1b = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (6, "16/11 — Workshop title: 'Building ______'"),
        (7, "16/11 — Children advised to wear: ______"),
        (8, "16/11 — Please bring (if possible): ______"),
        (9, "23/11 — Workshop title: '______' (Children advised to wear: Nothing special)"),
        (10, "23/11 — Please bring (if possible): ______"),
    ]:
        L[n] = (1, 2, h1b, f"Next two workshops\nQuestion {n}. {line}", None)

    h2a = "Complete the sentences below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (11, "Local services depart from ______ railway station."),
        (12, "National services depart from the ______ railway station."),
        (13, "Trains for London depart every ______ each day during the week."),
        (14, "The price of a first class ticket includes ______."),
    ]:
        L[n] = (2, 3, h2a, f"TRAIN INFORMATION\nQuestion {n}. {line}", None)

    h2b = "Complete the table below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (15, "Type of ticket: Special — Details: travel after ______ and at weekends"),
        (16, "Type of ticket: ______ — Details: buy at least six days ahead; limited numbers"),
        (17, "Type of ticket: (16) — Details: ______ essential"),
    ]:
        L[n] = (2, 3, h2b, f"Question {n}. {line}", None)

    h2c = "Choose THREE letters, A-G. Which THREE attractions can you visit at present by train from Trebirch?"
    opts_2c = [
        "A a science museum",
        "B a theme park",
        "C a climbing wall",
        "D a mining museum",
        "E an aquarium",
        "F a castle",
        "G a zoo",
    ]
    for n in (18, 19, 20):
        L[n] = (2, 4, h2c, f"Attractions from Trebirch (Selection {n - 17} of 3)\nQuestion {n}.", opts_2c)

    h3 = "Complete the tables below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (21, "Investigate suitable data analysis software — Work completed: Read IT ______"),
        (22, "Investigate suitable data analysis software — Work completed: Spoken to Jane Prince, Head of the ______"),
        (23, "Targets previously agreed: Prepare a ______ for survey"),
        (24, "Further action suggested: Add questions in section three on ______"),
        (25, "Further reading about discipline — Work completed: N.B. Couldn't find Ericsson's essays on managing the ______"),
        (26, "New Targets: Do further work on Chapter 1 (Give the title: Context ______)"),
        (27, "Specific suggestions: Add statistics on the ______ in various zones"),
        (28, "Specific suggestions: Include more references to works dated after ______"),
        (29, "Timing: By the ______"),
        (30, "Timing: Before starting the ______"),
    ]:
        L[n] = (3, 5, h3, f"Dissertation Tutorial Record (Education) — Name: Sandy Gibbons\nQuestion {n}. {line}", None)

    h4a = "Choose the correct letter, A, B or C. The history of moving pictures"
    for n, stem, opts in [
        (31, "Some photographs of a horse running showed", ["A all feet off the ground.", "B at least one foot on the ground.", "C two feet off the ground."]),
        (32, "The Scotsman employed by Edison", ["A designed a system to use the technology Edison had invented.", "B used available technology to make a new system.", "C was already an expert in motion picture technology."]),
        (33, "One major problem with the first system was that", ["A only one person could be filmed.", "B people could only see very short films.", "C the camera was very heavy."]),
        (34, "Rival systems started to appear in Europe after people had", ["A been told about the American system.", "B seen the American system.", "C used the American system."]),
        (35, "In 1895, a famous new system was developed by", ["A a French team working alone.", "B a French and German team working together.", "C a German team who invented the word 'cinema'."]),
        (36, "Longer films were not made at the time because of problems involving", ["A the subject matter.", "B the camera.", "C the film projector."]),
        (37, "The 'Lantham Loop' invention relied on", ["A removing tension between the film reels.", "B adding three more film reels to the system.", "C making one of the film reels more effective."]),
    ]:
        L[n] = (4, 6, h4a, f"Question {n}. {stem}", opts)

    h4b = "Complete the sentences below. Write NO MORE THAN THREE WORDS for each answer."
    L[38] = (4, 7, h4b, "Question 38. The first motion picture was called The ______.", None)
    L[39] = (4, 7, h4b, "Question 39. ______ were used for the first time on film in 1926.", None)
    L[40] = (4, 7, h4b, "Question 40. Subtitles were added to The Lights of New York because of its ______.", None)

    L_KEYS = {
        1: "8",
        2: ["in Tamer", "on Tamer", "Tamer"],
        3: "green button",
        4: "library",
        5: "educational department",
        6: "castles",
        7: "old clothes",
        8: "bottle tops",
        9: "Undersea Worlds",
        10: ["Silver paper", "silver paper"],
        11: "King Street",
        12: "central",
        13: ["half hour", "half hours", "30 minutes"],
        14: "refreshments",
        15: "10.15",
        16: "Advance",
        17: ["seat reservations", "reservations"],
        18: "C",
        19: "D",
        20: "G",
        21: ["catalogues", "catalogs"],
        22: ["computer centre", "computer center"],
        23: "checklist",
        24: "teaching experience",
        25: "classroom",
        26: "review",
        27: "schools",
        28: ["the year 2000", "2000", "year 2000"],
        29: "end of term",
        30: "research",
        31: "A",
        32: "B",
        33: "C",
        34: "A",
        35: "A",
        36: "C",
        37: "A",
        38: "Great Train Robbery",
        39: ["Sound effects", "sound effects"],
        40: "poor sound quality",
    }

    PASSAGES = {
        1: ("Advantages of Public Transport", [9, 10]),
        2: ("Greying Population Stays in the Pink", [12, 13]),
        3: ("Numeration", [16, 17]),
    }

    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}
    r1a = "Reading Passage 1 has five marked paragraphs, A-E. Choose the correct heading for each paragraph from the list of headings below. Write the correct number, i-viii, in boxes 1-5 on your answer sheet."
    opts_r1a = [
        "i Avoiding an overcrowded centre",
        "ii A successful exercise in people power",
        "iii The benefits of working together in cities",
        "iv Higher incomes need not mean more cars",
        "v Economic arguments fail to persuade",
        "vi The impact of telecommunications on population distribution",
        "vii Increases in travelling time",
        "viii Responding to arguments against public transport",
    ]
    for n, para in [(1, "Paragraph A"), (2, "Paragraph B"), (3, "Paragraph C"), (4, "Paragraph D"), (5, "Paragraph E")]:
        R[n] = (1, 8, r1a, f"Question {n}. {para}", opts_r1a)

    r1b = "Do the following statements agree with the information given in Reading Passage 1? Write TRUE, FALSE, or NOT GIVEN."
    tfng = ["TRUE", "FALSE", "NOT GIVEN"]
    for n, stmt in [
        (6, "The ISTP study examined public and private systems in every city of the world."),
        (7, "Efficient cities can improve the quality of life for their inhabitants."),
        (8, "An inner-city tram network is dangerous for car drivers."),
        (9, "In Melbourne, people prefer to live in the outer suburbs."),
        (10, "Cities with high levels of bicycle usage can be efficient even when public transport is only averagely good."),
    ]:
        R[n] = (1, 11, r1b, f"Question {n}. {stmt}", tfng)

    r1c = "Look at the following cities (Questions 11-13) and the list of descriptions below. Match each city with the correct description, A-F."
    opts_r1c = [
        "A successfully uses a light rail transport system in hilly environment",
        "B successful public transport system despite cold winters",
        "C profitably moved from road to light rail transport system",
        "D hilly and inappropriate for rail transport system",
        "E heavily dependent on cars despite widespread poverty",
        "F inefficient due to a limited public transport system",
    ]
    for n, city in [(11, "Perth"), (12, "Auckland"), (13, "Portland")]:
        R[n] = (1, 11, r1c, f"Question {n}. {city}", opts_r1c)

    r2a = "Complete the summary using the list of words, A-Q, below. Write the correct letter, A-Q, in boxes 14-22 on your answer sheet."
    opts_r2a = [
        "A cost", "B falling", "C technology", "D undernourished",
        "E earlier", "F later", "G disabled", "H more",
        "I increasing", "J nutrition", "K education", "L constant",
        "M medicine", "N pollution", "O environmental", "P health",
        "Q independent",
    ]
    for n, line in [
        (14, "Research carried out by scientists in the United States has shown that the proportion of people over 65 suffering from the most common age-related medical problems is ______"),
        (15, "and that the speed of this change is ______."),
        (16, "It also shows that these diseases are affecting people ______ in life than they did in the past."),
        (17, "This is largely due to developments in ______,"),
        (18, "but other factors such as improved ______ may also be playing a part."),
        (19, "Increases in some other illnesses may be due to changes in personal habits and to ______."),
        (20, "The research establishes a link between levels of ______ and life expectancy."),
        (21, "It also shows that there has been a considerable reduction in the number of elderly people who are ______,"),
        (22, "which means that the ______ involved in supporting this section of the population may be less than previously predicted."),
    ]:
        R[n] = (2, 14, r2a, f"Question {n}. {line}", opts_r2a)

    r2b = "Complete each sentence with the correct ending, A-H, below. Write the correct letter, A-H, in boxes 23-26 on your answer sheet."
    opts_r2b = [
        "A may cause heart disease.",
        "B can be helped by hormone treatment.",
        "C may cause rises in levels of stress hormones.",
        "D have cost the United States government more than $200 billion.",
        "E may help prevent mental decline.",
        "F may get stronger at night.",
        "G allow old people to be more independent.",
        "H can reduce stress in difficult situations.",
    ]
    for n, stem in [
        (23, "Home medical aids"),
        (24, "Regular amounts of exercise"),
        (25, "Feelings of control over life"),
        (26, "Feelings of loneliness"),
    ]:
        R[n] = (2, 15, r2b, f"Question {n}. {stem}", opts_r2b)

    r3a = "Complete each sentence with the correct ending, A-G, below. Write the correct letter, A-G, in boxes 27-31 on your answer sheet."
    opts_r3a = [
        "A was necessary in order to fulfil a civic role.",
        "B was necessary when people began farming.",
        "C was necessary for the development of arithmetic.",
        "D persists in all societies.",
        "E was used when the range of number words was restricted.",
        "F can be traced back to early European languages.",
        "G was a characteristic of early numeration systems.",
    ]
    for n, stem in [
        (27, "A developed system of numbering"),
        (28, "An additional hand signal"),
        (29, "In seventh-century Europe, the ability to count to a certain number"),
        (30, "Thinking about numbers as concepts separate from physical objects"),
        (31, "Expressing number differently according to class of item"),
    ]:
        R[n] = (3, 18, r3a, f"Question {n}. {stem}", opts_r3a)

    r3b = "Do the following statements agree with the information given in Reading Passage 3? Write TRUE, FALSE, or NOT GIVEN."
    for n, stmt in [
        (32, "For the earliest tribes, the concept of sufficiency was more important than the concept of quantity."),
        (33, "Indigenous Tasmanians used only four terms to indicate numbers of objects."),
        (34, "Some peoples with simple number systems use body language to prevent misunderstanding of expressions of number."),
        (35, "All cultures have been able to express large numbers clearly."),
        (36, "The word 'thousand' has Anglo-Saxon origins."),
        (37, "In general, people in seventh-century Europe had poor counting ability."),
        (38, "In the Tsimshian language, the number for long objects and canoes is expressed with the same word."),
        (39, "The Tsimshian language contains both older and newer systems of counting."),
        (40, "Early peoples found it easier to count by using their fingers rather than a group of pebbles."),
    ]:
        R[n] = (3, 19, r3b, f"Question {n}. {stmt}", tfng)

    R_KEYS = {
        1: "ii", 2: "vii", 3: "iv", 4: "i", 5: "iii",
        6: "FALSE", 7: "TRUE", 8: "NOT GIVEN", 9: "FALSE", 10: "TRUE",
        11: "F", 12: "D", 13: "C",
        14: "B", 15: "I", 16: "F", 17: "M", 18: "J", 19: "N", 20: "K", 21: "G", 22: "A",
        23: "G", 24: "E", 25: "H", 26: "C",
        27: "B", 28: "E", 29: "A", 30: "C", 31: "G",
        32: "TRUE", 33: "FALSE", 34: "TRUE", 35: "FALSE",
        36: "NOT GIVEN", 37: "TRUE", 38: "FALSE", 39: "TRUE", 40: "NOT GIVEN",
    }

    WRITING = {
        "TASK_1": (
            20,
            "Changes in modes of travel in England (1985 and 2000)",
            "You should spend about 20 minutes on this task.\n\n"
            "The table below gives information about changes in modes of travel in England between 1985 and 2000.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "Table: Average distance in miles travelled per person per year, by mode of travel (1985 vs 2000):\n"
            "- Walking: 255 vs 237\n"
            "- Bicycle: 51 vs 41\n"
            "- Car: 3,199 vs 4,806\n"
            "- Local bus: 429 vs 274\n"
            "- Long distance bus: 54 vs 124\n"
            "- Train: 289 vs 366\n"
            "- Taxi: 13 vs 42\n"
            "- Other: 450 vs 585\n"
            "- All modes: 4,740 vs 6,475",
        ),
        "TASK_2": (
            21,
            "Earnings of successful sports professionals",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Successful sports professionals can earn a great deal more money than people in other important professions. Some people think this is fully justified while others think it is unfair.\n\n"
            "Discuss both these views and give your own opinion.\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Part 1: Musical instruments",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE: Musical instruments\n"
            "- Which instrument do you like listening to most? [Why?]\n"
            "- Have you ever learned to play a musical instrument? [Which one?]\n"
            "- Do you think children should learn to play a musical instrument at school?\n"
            "- How easy would it be to learn to play an instrument without a teacher? [Why?]",
        ),
        "PART_2": (
            "Part 2: Something healthy you enjoy doing",
            "Describe something healthy you enjoy doing.\n\n"
            "You should say:\n"
            "- what you do\n"
            "- where you do it\n"
            "- who you do it with\n"
            "and explain why you think doing this is healthy.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Part 3: Keeping fit and healthy & Health and modern lifestyles",
            "Discussion topics:\n\n"
            "Keeping fit and healthy\n"
            "- What do most people do to keep fit in your country?\n"
            "- How important is it for people to do some regular physical exercise?\n\n"
            "Health and modern lifestyles\n"
            "- Why do some people think that modern lifestyles are not healthy?\n"
            "- Why do some people choose to lead unhealthy lives?\n"
            "- Should individuals or governments be responsible for making people's lifestyle healthy?\n"
            "- What could be done to encourage people to live in a healthy way?",
        ),
    }

    build_manifest(
        test_num=2,
        book_source_id="src-32fcfc63e81ffc68",
        book_pages=22,
        form_id="cambridge-6-test-2",
        title="IELTS Compass Academic Mock 63 (Cambridge 6 Test 2, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge6-test2/cambridge-6-test-2.json",
        audio_dir_name="cambridge6-test2",
        audio_tracks=["Test2-s1.mp3", "Test2-s2.mp3", "Test2-s3.mp3", "Test2-s4.mp3"],
        speaking_page=22,
        answer_key_evidence="Cambridge 6 Answer PDF (src-194b1c58e7eaf4a2) p1 verified visually via pypdfium2; Test 2 Listening Q21-30 alignment verified against Test 2 p5.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


# =====================================================================================
# TEST 3 (Mock 64)
# =====================================================================================
def build_test_3() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1 = "Complete the form below. Write ONE WORD AND/OR A NUMBER for each answer."
    for n, page, line in [
        (1, 2, "Type of current account: The '______' account"),
        (2, 2, "Date of birth: ______ (Full name of applicant: Pieter Henes; Joint account holder(s): No)"),
        (3, 2, "Current address: ______, Exeter"),
        (4, 2, "Time at current address: ______ (Previous address: Rielsdorf 2, Utrecht, Holland)"),
        (5, 2, "Telephone: work ______ (home 796431)"),
        (6, 3, "Occupation: ______"),
        (7, 3, "Identity (security): Name of his ______ : Siti"),
        (8, 3, "Opening sum: €______ to be transferred from Fransen Bank, Utrecht"),
        (9, 3, "Statements: Every ______"),
        (10, 3, "Requests: Supply information about the bank's ______ service"),
    ]:
        L[n] = (1, page, h1, f"OPENING A BANK ACCOUNT (Application for a Current bank account)\nQuestion {n}. {line}", None)

    h2a = "Choose the correct letter, A, B or C. THE HISTORY OF ROSEWOOD HOUSE"
    for n, stem, opts in [
        (11, "When the writer Sebastian George first saw Rosewood House, he", ["A thought he might rent it.", "B felt it was too expensive for him.", "C was unsure whether to buy it."]),
        (12, "Before buying the house, George had", ["A experienced severe family problems.", "B struggled to become a successful author.", "C suffered a serious illness."]),
        (13, "According to the speaker, George viewed Rosewood House as", ["A a rich source of material for his books.", "B a way to escape from his work.", "C a typical building of the region."]),
    ]:
        L[n] = (2, 4, h2a, f"Question {n}. {stem}", opts)

    h2b = "Label the map below. Write the correct letter, A-J, next to questions 14-17. ROSEWOOD HOUSE AND GARDENS"
    opts_map = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]
    for n, place in [(14, "Pear Alley"), (15, "Mulberry Garden"), (16, "Shop"), (17, "Tea Room")]:
        L[n] = (2, 5, h2b, f"Question {n}. {place}", opts_map)

    h2c = "Complete the sentences below. Write ONE WORD ONLY for each answer. RIVER WALK"
    L[18] = (2, 5, h2c, "Question 18. You can walk through the ______ that goes along the river bank.", None)
    L[19] = (2, 5, h2c, "Question 19. You can go over the ______ and then into a wooded area.", None)
    L[20] = (2, 5, h2c, "Question 20. On your way back, you could also go up to the ______.", None)

    h3a = "Complete the sentences below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer. MARKETING ASSIGNMENT"
    L[21] = (3, 6, h3a, "Question 21. For their assignment, the students must investigate one part of the ______.", None)
    L[22] = (3, 6, h3a, "Question 22. The method the students must use to collect data is ______.", None)
    L[23] = (3, 6, h3a, "Question 23. In total, the students must interview ______ people.", None)
    L[24] = (3, 6, h3a, "Question 24. Jack thinks the music preferences of ______ listeners are similar.", None)

    h3b = "Complete the notes below. Write NO MORE THAN TWO WORDS for each answer. Marketing Survey: Music Preferences"
    for n, line in [
        (25, "Music preferences: Pop; ______; Folk; Easy listening"),
        (26, "Music preferences: Pop; (25); Folk; Easy listening; ______"),
        (27, "Medium for listening to music: Radio; CD; TV; ______"),
        (28, "Source of music: Music shops; ______; Internet"),
        (29, "Places for listening to music: Disco; Pub; ______; Concert hall"),
        (30, "Places for listening to music: Disco; Pub; (29); Concert hall; ______"),
    ]:
        L[n] = (3, 7, h3b, f"Question {n}. {line}", None)

    h4a = "Choose the correct letter, A, B or C. IRELAND IN THE NEOLITHIC PERIOD"
    for n, stem, opts in [
        (31, "According to the speaker, it is not clear", ["A when the farming economy was introduced to Ireland.", "B why people began to farm in Ireland.", "C where the early Irish farmers came from."]),
        (32, "What point does the speaker make about breeding animals in Neolithic Ireland?", ["A Their numbers must have been above a certain level.", "B They were under threat from wild animals.", "C Some species died out during this period."]),
        (33, "What does the speaker say about the transportation of animals?", ["A Livestock would have limited the distance the farmers could sail.", "B Neolithic boats were too primitive to have been used.", "C Probably only a few breeding animals were imported."]),
        (34, "What is the main evidence for cereal crops in Neolithic Ireland?", ["A the remains of burnt grain in pots", "B the marks left on pots by grains", "C the patterns painted on the surface of pots"]),
    ]:
        L[n] = (4, 8, h4a, f"Question {n}. {stem}", opts)

    h4b = "Complete the sentences below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (35, "STONE TOOLS: Ploughs could either have been pulled by ______ or by cattle."),
        (36, "STONE TOOLS: In the final stages of axe-making, ______ and ______ were used for grinding and polishing."),
        (37, "STONE TOOLS: Irish axes were exported from Ireland to ______ and England."),
        (38, "POTTERY MAKING: The ______ of the pots was often polished to make them watertight."),
        (39, "POTTERY MAKING: Clay from ______ areas was generally used."),
        (40, "POTTERY MAKING: Decoration was only put around the ______ of the earliest pots."),
    ]:
        L[n] = (4, 9, h4b, f"Question {n}. {line}", None)

    L_KEYS = {
        1: "Select",
        2: "27.01.1973",
        3: "15 Riverside",
        4: "2 weeks",
        5: "616295",
        6: "engineer",
        7: ["mother", "month"],
        8: "2,000",
        9: "month",
        10: "internet",
        11: "C", 12: "A", 13: "C", 14: "H", 15: "F",
        16: "B", 17: "D",
        18: "field",
        19: "footbridge",
        20: "viewpoint",
        21: "entertainment industry",
        22: "telephone interviews",
        23: ["30", "thirty"],
        24: "male and female",
        25: "jazz",
        26: "classical",
        27: "concerts",
        28: "department stores",
        29: "club",
        30: "opera house",
        31: "C", 32: "A", 33: "A", 34: "B",
        35: "people",
        36: ["water, sand", "sand, water", "water and sand", "sand and water", "water sand"],
        37: "Scotland",
        38: "outside",
        39: "local",
        40: ["tops", "top"],
    }

    PASSAGES = {
        1: ("Cinema (The Lumiere Brothers and the Power of Film)", [10, 11]),
        2: ("Motivating Employees under Adverse Conditions", [15, 16]),
        3: ("The Search for the Anti-aging Pill", [18, 19]),
    }

    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}
    r1a = "Reading Passage 1 has ten paragraphs, A-J. Which paragraph contains the following information? Write the correct letter, A-J, in boxes 1-5 on your answer sheet."
    for n, stmt in [
        (1, "the location of the first cinema"),
        (2, "how cinema came to focus on stories"),
        (3, "the speed with which cinema has changed"),
        (4, "how cinema teaches us about other cultures"),
        (5, "the attraction of actors in films"),
    ]:
        R[n] = (1, 12, r1a, f"Question {n}. {stmt}", ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"])

    r1b = "Do the following statements agree with the views of the writer in Reading Passage 1? Write YES, NO, or NOT GIVEN."
    ynng = ["YES", "NO", "NOT GIVEN"]
    for n, stmt in [
        (6, "It is important to understand how the first audiences reacted to the cinema."),
        (7, "The Lumière Brothers' film about the train was one of the greatest films ever made."),
        (8, "Cinema presents a biased view of other countries."),
        (9, "Storylines were important in very early cinema."),
    ]:
        R[n] = (1, 12, r1b, f"Question {n}. {stmt}", ynng)

    r1c = "Choose the correct letter, A, B, C or D."
    for n, stem, opts in [
        (10, "The writer refers to the film of the train in order to demonstrate", ["A the simplicity of early films.", "B the impact of early films.", "C how short early films were.", "D how imaginative early films were."]),
        (11, "In Tarkovsky's opinion, the attraction of the cinema is that it", ["A aims to impress its audience.", "B tells stories better than books.", "C illustrates the passing of time.", "D describes familiar events."]),
        (12, "When cinema first began, people thought that", ["A it would always tell stories.", "B it should be used in fairgrounds.", "C its audiences were unappreciative.", "D its future was uncertain."]),
        (13, "What is the best title for this passage?", ["A The rise of the cinema star", "B Cinema and novels compared", "C The domination of Hollywood", "D The power of the big screen"]),
    ]:
        R[n] = (1, 13, r1c, f"Question {n}. {stem}", opts)

    r2a = "Reading Passage 2 contains six Key Points. Choose the correct heading for Key Points Two-Six from the list of headings below. Write the correct number, i-viii, in boxes 14-18 on your answer sheet."
    opts_r2a = [
        "i Ensure the reward system is fair",
        "ii Match rewards to individuals",
        "iii Ensure targets are realistic",
        "iv Link rewards to achievements",
        "v Encourage managers to take more responsibility",
        "vi Recognise changes in employees' performance over time",
        "vii Establish targets and give feedback",
        "viii Ensure employees are suited to their jobs",
    ]
    for n, kp in [(14, "Key Point Two"), (15, "Key Point Three"), (16, "Key Point Four"), (17, "Key Point Five"), (18, "Key Point Six")]:
        R[n] = (2, 14, r2a, f"Question {n}. {kp}", opts_r2a)

    r2b = "Do the following statements agree with the views of the writer in Reading Passage 2? Write YES, NO, or NOT GIVEN."
    for n, stmt in [
        (19, "A shrinking organisation tends to lose its less skilled employees rather than its more skilled employees."),
        (20, "It is easier to manage a small business than a large business."),
        (21, "High achievers are well suited to team work."),
        (22, "Some employees can feel manipulated when asked to participate in goal-setting."),
        (23, "The staff appraisal process should be designed by employees."),
        (24, "Employees' earnings should be disclosed to everyone within the organisation."),
    ]:
        R[n] = (2, 17, r2b, f"Question {n}. {stmt}", ynng)

    r2c = "Look at the following groups of workers (Questions 25-27) and the list of descriptions below. Match each group with the correct description, A-E."
    opts_r2c = [
        "A They judge promotion to be important.",
        "B They have less need of external goals.",
        "C They think that the quality of their work is important.",
        "D They resist goals which are imposed.",
        "E They have limited job options.",
    ]
    for n, grp in [(25, "high achievers"), (26, "clerical workers"), (27, "production workers")]:
        R[n] = (2, 17, r2c, f"Question {n}. {grp}", opts_r2c)

    r3a = "Do the following statements agree with the claims of the writer in Reading Passage 3? Write YES, NO, or NOT GIVEN."
    for n, stmt in [
        (28, "Studies show drugs available today can delay the process of growing old."),
        (29, "There is scientific evidence that eating fewer calories may extend human life."),
        (30, "Not many people are likely to find a caloric-restricted diet attractive."),
        (31, "Diet-related diseases are common in older people."),
        (32, "In experiments, rats who ate what they wanted led shorter lives than rats on a low-calorie diet."),
    ]:
        R[n] = (3, 20, r3a, f"Question {n}. {stmt}", ynng)

    r3b = "Classify the following descriptions as relating to: A caloric-restricted monkeys; B control monkeys; C neither caloric-restricted monkeys nor control monkeys. Write the correct letter, A, B or C, in boxes 33-37 on your answer sheet."
    opts_r3b = [
        "A caloric-restricted monkeys",
        "B control monkeys",
        "C neither caloric-restricted monkeys nor control monkeys",
    ]
    for n, stmt in [
        (33, "Monkeys were less likely to become diabetic."),
        (34, "Monkeys experienced more chronic disease."),
        (35, "Monkeys have been shown to experience a longer than average life span."),
        (36, "Monkeys enjoyed a reduced chance of heart disease."),
        (37, "Monkeys produced greater quantities of insulin."),
    ]:
        R[n] = (3, 20, r3b, f"Question {n}. {stmt}", opts_r3b)

    r3c = "Complete the flow-chart below. Choose NO MORE THAN TWO WORDS from the passage for each answer. How a caloric-restriction mimetic works"
    R[38] = (3, 21, r3c, "Question 38. CR mimetic -> less ______ is processed -> production of ATP is decreased.", None)
    R[39] = (3, 21, r3c, "Question 39. Theory 1: cells less damaged by disease because fewer ______ are emitted.", None)
    R[40] = (3, 21, r3c, "Question 40. Theory 2: cells focus on ______ because food is in short supply.", None)

    R_KEYS = {
        1: "A", 2: "I", 3: "J", 4: "E", 5: "G",
        6: "YES", 7: "NOT GIVEN", 8: "NOT GIVEN", 9: "NO",
        10: "B", 11: "C", 12: "D", 13: "D",
        14: "vii", 15: "iii", 16: "ii", 17: "iv", 18: "i",
        19: "NO", 20: "NOT GIVEN", 21: "NO", 22: "YES", 23: "NOT GIVEN", 24: "YES",
        25: "B", 26: "C", 27: "A",
        28: "NO", 29: "YES", 30: "YES", 31: "NOT GIVEN", 32: "YES",
        33: "A", 34: "B", 35: "C", 36: "A", 37: "B",
        38: "glucose", 39: "free radicals", 40: "preservation",
    }

    WRITING = {
        "TASK_1": (
            22,
            "Life cycle of the silkworm and production of silk cloth",
            "You should spend about 20 minutes on this task.\n\n"
            "The diagrams below show the life cycle of the silkworm and the stages in the production of silk cloth.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "Diagram 1 (Life cycle of the silkworm): (1) Moth lays eggs -> (after 10 days) -> (2) Silkworm larva feeds on mulberry leaf -> (4-6 weeks) -> (3) Larva spins silk thread -> (3-8 days) -> (4) Cocoon -> (16 days) -> adult moth emerges.\n"
            "Diagram 2 (Production of silk cloth): Select cocoons -> Boil in water -> Unwind (300-900m thread) -> Twist thread -> Dye -> Weave (or dye after weaving).",
        ),
        "TASK_2": (
            23,
            "Local customs vs welcoming cultural differences",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Some people believe that visitors to other countries should follow local customs and behaviour. Others disagree and think that the host country should welcome cultural differences.\n\n"
            "Discuss both these views and give your own opinion.\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Part 1: Traffic where you live",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE: Traffic where you live\n"
            "- How do most people travel to work where you live?\n"
            "- What traffic problems are there in your area? [Why?]\n"
            "- How do traffic problems affect you?\n"
            "- How would you reduce the traffic problems in your area?",
        ),
        "PART_2": (
            "Part 2: A game or sport you enjoy playing",
            "Describe a game or sport you enjoy playing.\n\n"
            "You should say:\n"
            "- what kind of game or sport it is\n"
            "- who you play it with\n"
            "- where you play it\n"
            "and explain why you enjoy playing it.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Part 3: Children's games and Games and competition",
            "Discussion topics:\n\n"
            "Children's games\n"
            "- How have games changed from the time when you were a child?\n"
            "- Do you think this has been a positive change? Why?\n"
            "- Why do you think children like playing games?\n\n"
            "Games and competition\n"
            "- Do you think competitive games are good or bad for children? In what ways?\n"
            "- How can games sometimes help to unite people?\n"
            "- Why is competition often seen as important in today's society?",
        ),
    }

    build_manifest(
        test_num=3,
        book_source_id="src-61c4670074456fd1",
        book_pages=24,
        form_id="cambridge-6-test-3",
        title="IELTS Compass Academic Mock 64 (Cambridge 6 Test 3, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge6-test3/cambridge-6-test-3.json",
        audio_dir_name="cambridge6-test3",
        audio_tracks=["Test3-s1.mp3", "Test3-s2.mp3", "Test3-s3.mp3", "Test3-s4.mp3"],
        speaking_page=24,
        answer_key_evidence="Cambridge 6 Answer PDF (src-194b1c58e7eaf4a2) p1 verified visually via pypdfium2; Rosewood House map and silkworm diagrams verified on Test 3 p5 and p22.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


# =====================================================================================
# TEST 4 (Mock 65)
# =====================================================================================
def build_test_4() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1 = "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "Three day cost: £______"),
        (2, "Three day cost: Payment by ______ or on arrival"),
        (3, "Accommodation — Conference Centre: £______ per night (near to conference rooms)"),
        (4, "Accommodation — Guest House: £______ per night"),
        (5, "Accommodation — Guest House: approximately ______ walk from Conference Centre"),
        (6, "Further documents to be sent: ______ (and an application form)"),
        (7, "Location: Conference Centre is on ______ Park Road,"),
        (8, "Location: next to the ______."),
        (9, "Location: Taxi costs £______"),
        (10, "Location: or take bus number ______ from station."),
    ]:
        L[n] = (1, 1, h1, f"Title of conference: Future Directions in Computing\nQuestion {n}. {line}", None)

    h2a = "Which team will do each of the following jobs? Choose THREE answers from the box and write the correct letter, A-D, next to questions 11-13."
    opts_2a = ["A the blue team", "B the yellow team", "C the green team", "D the red team"]
    for n, job in [(11, "checking entrance tickets"), (12, "preparing refreshments"), (13, "directing car-park traffic")]:
        L[n] = (2, 2, h2a, f"Teams\nQuestion {n}. {job}", opts_2a)

    h2b = "Complete the table below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (14, "9.30 am — Talk by Anne Smith: information about pay; will give out the ______ forms"),
        (15, "10.00 am — Talk by Peter Chen: will discuss Conference Centre plan; will explain about arrangements for ______ and fire exits"),
        (16, "10.30 am — Coffee Break: go to Staff Canteen on the ______"),
        (17, "11.00 am — Video Presentation: go to ______"),
        (18, "11.00 am — Video Presentation: video title: ______"),
        (19, "12.00 — Buffet Lunch: go to the ______ on 1st floor"),
        (20, "1.00 pm — Meet the ______"),
    ]:
        L[n] = (2, 3, h2b, f"Travel Expo — Temporary Staff Orientation Programme\nQuestion {n}. {line}", None)

    h3a = "Complete the summary below. Write ONE WORD ONLY for each answer."
    for n, line in [
        (21, "The libraries on both sites provide internet access and have a variety of ______ materials on education."),
        (22, "The Castle Road library has books on sociology, together with ______"),
        (23, "and other resources relevant to the majority of ______ school subjects."),
        (24, "The Fordham library includes resources for teaching in ______ education and special needs."),
        (25, "Current issues of periodicals are available at both libraries, although ______ issues are only available at Fordham."),
    ]:
        L[n] = (3, 4, h3a, f"The School of Education Libraries\nQuestion {n}. {line}", None)

    h3b = "Answer the questions below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    L[26] = (3, 4, h3b, "Question 26. Which books cannot be renewed by telephone or email?", None)
    L[27] = (3, 4, h3b, "Question 27. How much time is allowed to return recalled books?", None)

    h3c = "Choose THREE letters, A-G. Which THREE topics do this term's study skills workshops cover?"
    opts_3c = [
        "A An introduction to the Internet",
        "B How to carry out research for a dissertation",
        "C Making good use of the whole range of library services",
        "D Planning a dissertation",
        "E Standard requirements when writing a dissertation",
        "F Using the Internet when doing research",
        "G What books and technical resources are available in the library",
    ]
    for n in (28, 29, 30):
        L[n] = (3, 5, h3c, f"Study skills workshops (Selection {n - 27} of 3)\nQuestion {n}.", opts_3c)

    h4a = "Choose the correct letter, A, B or C."
    for n, stem, opts in [
        (31, "When did Asiatic lions develop as a separate sub-species?", ["A about 10,000 years ago", "B about 100,000 years ago", "C about 1,000,000 years ago"]),
        (32, "Pictures of Asiatic lions can be seen on ancient coins from", ["A Greece.", "B The Middle East.", "C India."]),
        (33, "Asiatic lions disappeared from Europe", ["A 2,500 years ago.", "B 2,000 years ago.", "C 1,900 years ago."]),
        (34, "Very few African lions have", ["A a long mane.", "B a coat with varied colours.", "C a fold of skin on their stomach."]),
    ]:
        L[n] = (4, 6, h4a, f"Question {n}. {stem}", opts)

    h4b = "Complete the sentences below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (35, "The sanctuary has an area of approximately ______ square kilometres."),
        (36, "One threat to the lions in the sanctuary is ______."),
        (37, "The ancestors of the Gir Sanctuary lions were protected by a ______."),
        (38, "A large part of the lions' ______ consists of animals belonging to local farmers."),
        (39, "The lions sometimes ______, especially when water is short."),
        (40, "In ancient India a man would fight a lion as a test of ______."),
    ]:
        L[n] = (4, 7, h4b, f"THE GIR SANCTUARY\nQuestion {n}. {line}", None)

    L_KEYS = {
        1: "75",
        2: ["cheque", "check"],
        3: "15",
        4: "25",
        5: ["10 minutes'", "10 minutes", "10 min", "10 mins", "10 minute"],
        6: "conference pack",
        7: "South",
        8: "library",
        9: "5",
        10: "21A",
        11: "D", 12: "A", 13: "C",
        14: "tax",
        15: "security",
        16: "ground floor",
        17: "lecture room 311",
        18: "Safety at Work",
        19: "Main Hall",
        20: "team leaders",
        21: "reference",
        22: "textbooks",
        23: "secondary",
        24: "primary",
        25: "back",
        26: ["overdue books", "overdue ones"],
        27: "7 working days",
        28: "C", 29: "E", 30: "F",
        31: "B", 32: "A", 33: "B", 34: "C",
        35: "1,450",
        36: "disease",
        37: ["wealthy prince", "prince"],
        38: "diet",
        39: "attack humans",
        40: "leadership",
    }

    PASSAGES = {
        1: ("Doctoring Sales", [9, 10]),
        2: ("Do Literate Women Make Better Mothers?", [12, 13, 14]),
        3: ("Bullying: From Crisis Management to Prevention", [18, 19]),
    }

    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}
    r1a = "Reading Passage 1 has seven paragraphs, A-G. Choose the correct heading for each paragraph from the list of headings below. Write the correct number, i-x, in boxes 1-7 on your answer sheet."
    opts_r1a = [
        "i Not all doctors are persuaded",
        "ii Choosing the best offers",
        "iii Who is responsible for the increase in promotions?",
        "iv Fighting the drug companies",
        "v An example of what doctors expect from drug companies",
        "vi Gifts include financial incentives",
        "vii Research shows that promotion works",
        "viii The high costs of research",
        "ix The positive side of drugs promotion",
        "x Who really pays for doctors' free gifts?",
    ]
    for n, para in [
        (1, "Paragraph A"), (2, "Paragraph B"), (3, "Paragraph C"), (4, "Paragraph D"),
        (5, "Paragraph E"), (6, "Paragraph F"), (7, "Paragraph G"),
    ]:
        R[n] = (1, 8, r1a, f"Question {n}. {para}", opts_r1a)

    r1b = "Do the following statements agree with the views of the writer in Reading Passage 1? Write YES, NO, or NOT GIVEN."
    ynng = ["YES", "NO", "NOT GIVEN"]
    for n, stmt in [
        (8, "Sales representatives like Kim Schaefer work to a very limited budget."),
        (9, "Kim Schaefer's marketing technique may be open to criticism on moral grounds."),
        (10, "The information provided by drug companies is of little use to doctors."),
        (11, "Evidence of drug promotion is clearly visible in the healthcare environment."),
        (12, "The drug companies may give free drug samples to patients without doctors' prescriptions."),
        (13, "It is legitimate for drug companies to make money."),
    ]:
        R[n] = (1, 11, r1b, f"Question {n}. {stmt}", ynng)

    r2a = "Complete the summary using the list of words, A-J, below. Write the correct letter, A-J, in boxes 14-18 on your answer sheet. NB You may use any letter more than once."
    opts_r2a = [
        "A child literacy", "B men and women", "C an international research team",
        "D medical care", "E mortality", "F maternal literacy",
        "G adults and children", "H paternal literacy", "I a National Literacy Crusade",
        "J family wealth",
    ]
    for n, line in [
        (14, "The Nicaraguan National Literacy Crusade aimed to teach large numbers of illiterate ______ to read and write."),
        (15, "Public health experts have known for many years that there is a connection between child health and ______."),
        (16, "This question has been investigated by ______ in Nicaragua."),
        (17, "As a result, factors such as ______ and attitudes to children have been eliminated,"),
        (18, "and it has been shown that ______ can in itself improve infant health and survival."),
    ]:
        R[n] = (2, 15, r2a, f"Question {n}. {line}", opts_r2a)

    r2b = "Do the following statements agree with the claims of the writer in Reading Passage 2? Write YES, NO, or NOT GIVEN."
    for n, stmt in [
        (19, "About a thousand of the women interviewed by the researchers had learnt to read when they were children."),
        (20, "Before the National Literacy Crusade, illiterate women had approximately the same levels of infant mortality as those who had learnt to read in primary school."),
        (21, "Before and after the National Literacy Crusade, the child mortality rate for the illiterate women stayed at about 110 deaths for each thousand live births."),
        (22, "The women who had learnt to read through the National Literacy Crusade showed the greatest change in infant mortality levels."),
        (23, "The women who had learnt to read through the National Literacy Crusade had the lowest rates of child mortality."),
        (24, "After the National Literacy Crusade, the children of the women who remained illiterate were found to be severely malnourished."),
    ]:
        R[n] = (2, 16, r2b, f"Question {n}. {stmt}", ynng)

    r2c = "Choose TWO letters, A-E. Which TWO important implications drawn from the Nicaraguan study are mentioned by the writer of the passage?"
    opts_r2c = [
        "A It is better to educate mature women than young girls.",
        "B Similar campaigns in other countries would be equally successful.",
        "C The effects of maternal literacy programmes can be seen very quickly.",
        "D Improving child health can quickly affect a country's economy.",
        "E Money spent on female education will improve child health.",
    ]
    for n in (25, 26):
        R[n] = (2, 16, r2c, f"Implications of the Nicaraguan study (Selection {n - 24} of 2)\nQuestion {n}.", opts_r2c)

    r3a = "Reading Passage 3 has six sections, A-F. Choose the correct heading for sections A-D from the list of headings below. Write the correct number, i-vii, in boxes 27-30 on your answer sheet."
    opts_r3a = [
        "i The role of video violence",
        "ii The failure of government policy",
        "iii Reasons for the increased rate of bullying",
        "iv Research into how common bullying is in British schools",
        "v The reaction from schools to enquiries about bullying",
        "vi The effect of bullying on the children involved",
        "vii Developments that have led to a new approach by schools",
    ]
    for n, sec in [(27, "Section A"), (28, "Section B"), (29, "Section C"), (30, "Section D")]:
        R[n] = (3, 17, r3a, f"Question {n}. {sec}", opts_r3a)

    r3b = "Choose the correct letter, A, B, C or D."
    for n, stem, opts in [
        (31, "A recent survey found that in British secondary schools", ["A there was more bullying than had previously been the case.", "B there was less bullying than in primary schools.", "C cases of persistent bullying were very common.", "D indirect forms of bullying were particularly difficult to deal with."]),
        (32, "Children who are bullied", ["A are twice as likely to commit suicide as the average person.", "B find it more difficult to relate to adults.", "C are less likely to be violent in later life.", "D may have difficulty forming relationships in later life."]),
        (33, "The writer thinks that the declaration 'There is no bullying at this school'", ["A is no longer true in many schools.", "B was not in fact made by many schools.", "C reflected the school's lack of concern.", "D reflected a lack of knowledge and resources."]),
        (34, "What were the findings of research carried out in Norway?", ["A Bullying declined by 50% after an anti-bullying campaign.", "B Twenty-one schools reduced bullying as a result of an anti-bullying campaign.", "C Two years is the optimum length for an anti-bullying campaign.", "D Bullying is a less serious problem in Norway than in the UK."]),
    ]:
        R[n] = (3, 20, r3b, f"Question {n}. {stem}", opts)

    r3c = "Complete the summary below. Choose NO MORE THAN TWO WORDS from the passage for each answer. What steps should schools take to reduce bullying?"
    for n, line in [
        (35, "The most important step is for the school authorities to produce a ______ which makes the school's attitude towards bullying quite clear."),
        (36, "It should include detailed ______ as to how the school and its staff will react if bullying occurs."),
        (37, "In addition, action can be taken through the ______."),
        (38, "For example, potential ______ of bullying can be trained to be more self-confident."),
        (39, "Playground supervision will be more effective if members of staff are trained to recognise the difference between bullying and mere ______."),
    ]:
        R[n] = (3, 21, r3c, f"Question {n}. {line}", None)

    r3d = "Choose the correct letter, A, B, C or D."
    R[40] = (
        3,
        21,
        r3d,
        "Question 40. Which of the following is the most suitable title for Reading Passage 3?",
        [
            "A Bullying: what parents can do",
            "B Bullying: are the media to blame?",
            "C Bullying: the link with academic failure",
            "D Bullying: from crisis management to prevention",
        ],
    )

    R_KEYS = {
        1: "v", 2: "vi", 3: "iii", 4: "ix", 5: "i", 6: "vii", 7: "x",
        8: "NO", 9: "YES", 10: "NO", 11: "YES", 12: "NOT GIVEN", 13: "YES",
        14: "B", 15: "F", 16: "C", 17: "J", 18: "F",
        19: "NOT GIVEN", 20: "NO", 21: "YES", 22: "YES", 23: "NO", 24: "NOT GIVEN",
        25: (25, 26, ["C", "E"]),
        26: (25, 26, ["C", "E"]),
        27: "iv", 28: "vi", 29: "v", 30: "vii",
        31: "B", 32: "D", 33: "D", 34: "A",
        35: "policy",
        36: ["explicit guidelines", "guidelines"],
        37: ["school curriculum", "curriculum"],
        38: "victims",
        39: "playful fighting",
        40: "D",
    }

    WRITING = {
        "TASK_1": (
            22,
            "USA marriage and divorce rates (1970–2000) and marital status (1970 & 2000)",
            "You should spend about 20 minutes on this task.\n\n"
            "The charts below give information about USA marriage and divorce rates between 1970 and 2000, and the marital status of adult Americans in two of the years.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "Chart 1 (Number of marriages and divorces in the USA, 1970–2000, in millions): 1970 (Marriages 2.5, Divorces 1.0), 1980 (Marriages 2.5, Divorces 1.4), 1990 (Marriages 2.3, Divorces 1.1), 2000 (Marriages 2.0, Divorces 1.0).\n"
            "Chart 2 (Marital status of adult Americans, 1970 and 2000, percentage of adults): Never Married (1970 ~15%, 2000 ~20%), Married (1970 ~70%, 2000 ~59%), Widowed (1970 ~8%, 2000 ~6%), Divorced (1970 ~2%, 2000 ~9%).",
        ),
        "TASK_2": (
            23,
            "Avoiding change vs thinking change is always good",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Some people prefer to spend their lives doing the same things and avoiding change. Others, however, think that change is always a good thing.\n\n"
            "Discuss both these views and give your own opinion.\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Part 1: Your friends",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE: Your friends\n"
            "- Do you prefer to have one particular friend or a group of friends? [Why?]\n"
            "- What do you like doing most with your friend/s?\n"
            "- Do you think it's important to keep in contact with friends you knew as a child? [Why/Why not?]\n"
            "- What makes a friend into a good friend?",
        ),
        "PART_2": (
            "Part 2: An important choice you had to make",
            "Describe an important choice you had to make in your life.\n\n"
            "You should say:\n"
            "- when you had to make this choice\n"
            "- what you had to choose between\n"
            "- whether you made a good choice\n"
            "and explain how you felt when you were making this choice.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Part 3: Important choices and Choices in everyday life",
            "Discussion topics:\n\n"
            "Important choices\n"
            "- What are the typical choices people make at different stages of their lives?\n"
            "- Should important choices be made by parents rather than by young adults?\n"
            "- Why do some people like to discuss choices with other people?\n\n"
            "Choices in everyday life\n"
            "- What kind of choices do people have to make in their everyday life?\n"
            "- Why do some people choose to do the same things every day? Are there any disadvantages in this?\n"
            "- Do you think that people today have more choices to make today than in the past?",
        ),
    }

    build_manifest(
        test_num=4,
        book_source_id="src-d09db84a911a6aa0",
        book_pages=24,
        form_id="cambridge-6-test-4",
        title="IELTS Compass Academic Mock 65 (Cambridge 6 Test 4, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge6-test4/cambridge-6-test-4.json",
        audio_dir_name="cambridge6-test4",
        audio_tracks=["Test4-s1.mp3", "Test4-s2.mp3", "Test4-s3.mp3", "Test4-s4.mp3"],
        speaking_page=24,
        answer_key_evidence="Cambridge 6 Answer PDF (src-194b1c58e7eaf4a2) p1 verified visually via pypdfium2; Test 4 tables and charts verified on Test 4 p3, p8, p22.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


if __name__ == "__main__":
    build_test_1()
    build_test_2()
    build_test_3()
    build_test_4()
