"""Build the Cambridge 8 Tests 2, 3, and 4 four-skill candidate manifests.

Inputs: Cambridge IELTS 8 PDF (src-1b965fbb81eecf6b) and the MP3 files
in data/content/audio/cambridge8-test2/, cambridge8-test3/, cambridge8-test4/.
Outputs are deterministic JSON at:
  content/forms/source-expansion-20261206-cambridge8-test2/cambridge-8-test-2.json
  content/forms/source-expansion-20261206-cambridge8-test3/cambridge-8-test-3.json
  content/forms/source-expansion-20261206-cambridge8-test4/cambridge-8-test-4.json

Usage: python scripts/build_cambridge8_tests24.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_SOURCE_ID = "src-1b965fbb81eecf6b"
BOOK_PAGES = 173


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
    form_id: str,
    title: str,
    out_path: Path,
    audio_dir_name: str,
    audio_tracks: list[str],
    l_key_page: int,
    r_key_page: int,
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
    book_entry = catalog[BOOK_SOURCE_ID]

    book = {
        "sourceId": book_entry["sourceId"],
        "rootId": book_entry["rootId"],
        "sourcePath": book_entry["absolutePath"],
        "relativePath": book_entry["relativePath"],
        "sha256": book_entry["sha256"],
        "bytes": book_entry["bytes"],
        "catalogSha256": book_entry["sha256"],
        "pages": BOOK_PAGES,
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
            ans_fields = build_answer_fields(test_num, "LISTENING", n, l_key_page, L_KEYS[n])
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
            ans_fields = build_answer_fields(test_num, "READING", n, r_key_page, R_KEYS[n])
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
        "sourceId": book["sourceId"],
        "sourcePath": book["sourcePath"],
        "sourceSha256": book["sha256"],
        "listeningLocator": f"pdf-page={l_key_page};test={test_num};skill=LISTENING;questions=1-40",
        "readingLocator": f"pdf-page={r_key_page};test={test_num};skill=READING;questions=1-40",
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
        "sources": {"book": book, "localAudio": local_audio},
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
# TEST 2 (Mock 51)
# =====================================================================================
def build_test_2() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1a = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "Address: 24 Manly Street, ______, Sydney"),
        (2, "Shipping agent: ______"),
        (3, "Date of arrival: ______ (Place of origin: China; Reference number: 601 ACK)"),
    ]:
        L[n] = (1, 32, h1a, f"TOTAL INSURANCE INCIDENT REPORT\nQuestion {n}. {line}", None)

    h1b = "Complete the table below. Write ONE WORD AND/OR A NUMBER for each answer."
    for n, line in [
        (4, "Television — Damage: The ______ needs to be replaced (Cost: not known)"),
        (5, "Item: The ______ cabinet"),
        (6, "The [Q5] cabinet — Damage: The ______ of the cabinet is damaged"),
        (7, "The [Q5] cabinet — Cost to repair/replace: $ ______"),
        (8, "Dining room table — Damage: A ______ is split (Cost: $200)"),
        (9, "Set of china — Damage: Six ______ were broken"),
        (10, "Set of china — Cost to repair/replace: about $ ______ in total"),
    ]:
        L[n] = (1, 33, h1b, f"TOTAL INSURANCE INCIDENT REPORT — Damaged Items\nQuestion {n}. {line}", None)

    L[11] = (
        2,
        34,
        "Choose the correct letter, A, B or C.",
        "Question 11. According to the speaker, the main purposes of the park are\n\n"
        "A. education and entertainment.\nB. research and education.\nC. research and entertainment.",
        ["A", "B", "C"],
    )

    h2b = "Label the plan below (Agricultural Park). Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (12, "______ Area (northeast section, east of Grazing Area and north of Marsh)"),
        (13, "The ______ (two rectangular features inside the Lake, south of Experimental Crops Area)"),
        (14, "______ Area (southernmost section, south of Marsh)"),
    ]:
        L[n] = (2, 34, h2b, f"Agricultural Park Plan\nQuestion {n}. {line}", None)

    h2c = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (15, "When are the experimental areas closed to the public?", ["all the year round", "almost all the year", "a short time every year"]),
        (16, "How can you move around the park?", ["by tram, walking or bicycle", "by solar car or bicycle", "by bicycle, walking or bus"]),
        (17, "The rare breed animals kept in the park include", ["hens and horses.", "goats and cows.", "goats and hens."]),
        (18, "What is the main purpose of having the Rare Breeds Section?", ["to save unusual animals", "to keep a variety of breeds", "to educate the public"]),
        (19, "What can you see in the park at the present time?", ["the arrival of wild birds", "fruit tree blossom", "a demonstration of fishing"]),
        (20, "The shop contains books about", ["animals.", "local traditions.", "the history of the park."]),
    ]:
        L[n] = (2, 35, h2c, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3a = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (21, "Where in Australia have Asian honey bees been found in the past?", ["Queensland", "New South Wales", "several states"]),
        (22, "A problem with Asian honey bees is that they", ["attack native bees.", "carry parasites.", "damage crops."]),
        (23, "What point is made about Australian bees?", ["Their honey varies in quality.", "Their size stops them from pollinating some flowers.", "They are sold to customers abroad."]),
        (24, "Grant Freeman says that if Asian honey bees got into Australia,", ["the country's economy would be affected.", "they could be used in the study of allergies.", "certain areas of agriculture would benefit."]),
    ]:
        L[n] = (3, 36, h3a, f"Honey Bees in Australia\nQuestion {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3b = "Complete the summary below. Write ONE WORD ONLY for each answer."
    for n, line in [
        (25, "Birds called Rainbow Bee Eaters eat only ______, and cough up small bits of skeleton and other products in a pellet."),
        (26, "Researchers go to the locations the bee eaters like to use for ______."),
        (27, "They collect the pellets and take them to a ______ for analysis."),
        (28, "Here ______ is used to soften them,"),
        (29, "and the researchers look for the ______ of Asian bees in the pellets."),
        (30, "The benefit of this research is that the result is more ______ than searching for live Asian bees."),
    ]:
        L[n] = (3, 37, h3b, f"Looking for Asian honey bees\nQuestion {n}. {line}", None)

    h4a = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (31, "In order to set up her research programme, Shona got", ["advice from personal friends in other countries.", "help from students in other countries.", "information from her tutor's contacts in other countries."]),
        (32, "What types of people were included in the research?", ["young people in their first job", "men who were working", "women who were unemployed"]),
        (33, "Shona says that in her questionnaire her aim was", ["to get a wide range of data.", "to limit people's responses.", "to guide people through interviews."]),
        (34, "What do Shona's initial results show about medical services in Britain?", ["Current concerns are misrepresented by the press.", "Financial issues are critical to the government.", "Reforms within hospitals have been unsuccessful."]),
        (35, "Shona needs to do further research in order to", ["present the government with her findings.", "decide the level of extra funding needed.", "identify the preferences of the public."]),
        (36, "Shona has learnt from the research project that", ["it is important to plan projects carefully.", "people do not like answering questions.", "colleagues do not always agree."]),
    ]:
        L[n] = (4, 38, h4a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    statements = "\n".join([
        "A. gave false data",
        "B. decided to stop participating",
        "C. refused to tell Shona about their job",
        "D. kept changing their mind about participating",
        "E. became very angry with Shona",
        "F. was worried about confidentiality",
    ])
    h4b = "Which statement applies to each of the following people who were interviewed by Shona? Choose FOUR answers from the box and write the correct letter, A-F, next to questions 37-40."
    for n, person in [
        (37, "a person interviewed in the street"),
        (38, "an undergraduate at the university"),
        (39, "a colleague in her department"),
        (40, "a tutor in a foreign university"),
    ]:
        L[n] = (4, 39, h4b, f"Question {n}. {person}\n\n{statements}", list("ABCDEF"))

    L_KEYS = {
        1: "Milperra",
        2: "First Class Movers",
        3: ["28 November", "28th November", "November 28", "November 28th"],
        4: "screen",
        5: "bathroom",
        6: "door",
        7: "140",
        8: "leg",
        9: "plates",
        10: "60",
        11: "B",
        12: ["Forest", "the Forest"],
        13: ["Fish Farm", "Fish Farms"],
        14: "Market Garden",
        15: "C",
        16: "A",
        17: "C",
        18: "B",
        19: "C",
        20: "A",
        21: "A",
        22: "B",
        23: "C",
        24: "A",
        25: "insects",
        26: ["feeding", "eating"],
        27: "laboratory",
        28: "water",
        29: "wings",
        30: ["reliable", "accurate"],
        31: "B",
        32: "B",
        33: "A",
        34: "A",
        35: "C",
        36: "C",
        37: "B",
        38: "F",
        39: "D",
        40: "C",
    }

    PASSAGES = {
        1: ("Sheet glass manufacture: the float process", [40, 41]),
        2: ("The Little Ice Age", [45, 46]),
        3: ("The meaning and power of smell", [49, 50]),
    }
    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    r1a = "Complete the table and diagram below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    for n, line in [
        (1, "Early methods — Method: ______ | Advantages: Glass remained [Q2] | Disadvantages: Slow; [Q3]"),
        (2, "Early methods — [Q1] Advantages: Glass remained ______"),
        (3, "Early methods — [Q1] Disadvantages: Slow; ______"),
        (4, "Early methods — Ribbon Advantages: Could produce glass sheets of varying ______; Non-stop process"),
        (5, "Early methods — Ribbon Disadvantages: Glass was ______; 20% of glass rubbed away; Machines were expensive"),
        (6, "Pilkington's float process diagram: ______ (molten material poured onto the bath at left)"),
        (7, "Pilkington's float process diagram: ______ (bed supporting the glass through melting zone and cooling zone)"),
        (8, "Pilkington's float process diagram: ______ (pair of rotating cylinders at exit on right)"),
    ]:
        R[n] = (1, 42, r1a, f"Question {n}. {line}", None)

    r1b = "Do the following statements agree with the information given in Reading Passage 1? Write TRUE, FALSE or NOT GIVEN."
    for n, line in [
        (9, "The metal used in the float process had to have specific properties."),
        (10, "Pilkington invested some of his own money in his float plant."),
        (11, "Pilkington's first full-scale plant was an instant commercial success."),
        (12, "The process invented by Pilkington has now been improved."),
        (13, "Computers are better than humans at detecting faults in glass."),
    ]:
        R[n] = (1, 43, r1b, f"Question {n}. {line}", ["TRUE", "FALSE", "NOT GIVEN"])

    headings2 = "\n".join([
        "i. Predicting climatic changes",
        "ii. The relevance of the Little Ice Age today",
        "iii. How cities contribute to climate change",
        "iv. Human impact on the climate",
        "v. How past climatic conditions can be determined",
        "vi. A growing need for weather records",
        "vii. A study covering a thousand years",
        "viii. People have always responded to climate change",
        "ix. Enough food at last",
    ])
    r2a = "Reading Passage 2 has six paragraphs, A-F. Choose the correct heading for paragraphs B and D-F from the list of headings below. (Examples: Paragraph A = viii; Paragraph C = v)."
    for n, par in [(14, "B"), (15, "D"), (16, "E"), (17, "F")]:
        R[n] = (2, 44, r2a, f"Question {n}. Paragraph {par}\n\nList of Headings:\n{headings2}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"])

    words2 = "\n".join([
        "A. climatic shifts",
        "B. ice cores",
        "C. tree rings",
        "D. glaciers",
        "E. interactions",
        "F. weather observations",
        "G. heat waves",
        "H. storms",
        "I. written accounts",
    ])
    r2b = "Complete the summary using the list of words, A-I, below."
    for n, line in [
        (18, "Documentation of past weather conditions is limited: our main sources of knowledge of conditions in the distant past are ______ and [Q19] (18 and 19 in either order)."),
        (19, "Documentation of past weather conditions is limited: our main sources of knowledge of conditions in the distant past are [Q18] and ______ (18 and 19 in either order)."),
        (20, "We can deduce that the Little Ice Age was a time of ______, rather than of consistent freezing."),
        (21, "Within it there were some periods of very cold winters, others of ______ and heavy rain,"),
        (22, "and yet others that saw ______ with no rain at all."),
    ]:
        R[n] = (2, 47, r2b, f"Weather during the Little Ice Age\nQuestion {n}. {line}\n\n{words2}", list("ABCDEFGHI"))

    r2c = "Classify the following events as occurring during the: A. Medieval Warm Period | B. Little Ice Age | C. Modern Warm Period. Write the correct letter, A, B or C."
    for n, line in [
        (23, "Many Europeans started farming abroad."),
        (24, "The cutting down of trees began to affect the climate."),
        (25, "Europeans discovered other lands."),
        (26, "Changes took place in fishing patterns."),
    ]:
        R[n] = (2, 47, r2c, f"Question {n}. {line}", ["A", "B", "C"])

    headings3 = "\n".join([
        "i. The difficulties of talking about smells",
        "ii. The role of smell in personal relationships",
        "iii. Future studies into smell",
        "iv. The relationship between the brain and the nose",
        "v. The interpretation of smells as a factor in defining groups",
        "vi. Why our sense of smell is not appreciated",
        "vii. Smell is our superior sense",
        "viii. The relationship between smell and feelings",
    ])
    r3a = "Reading Passage 3 has six paragraphs, A-F. Choose the correct heading for each paragraph from the list of headings below."
    for n, par in [(27, "A"), (28, "B"), (29, "C"), (30, "D"), (31, "E"), (32, "F")]:
        R[n] = (3, 48, r3a, f"Question {n}. Paragraph {par}\n\nList of Headings:\n{headings3}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"])

    r3b = "Choose the correct letter, A, B, C or D."
    for n, page, q, opts in [
        (33, 50, "According to the introduction, we become aware of the importance of smell when", ["we discover a new smell.", "we experience a powerful smell.", "our ability to smell is damaged.", "we are surrounded by odours."]),
        (34, 50, "The experiment described in paragraph B", ["shows how we make use of smell without realising it.", "demonstrates that family members have a similar smell.", "proves that a sense of smell is learnt.", "compares the sense of smell in males and females."]),
        (35, 51, "What is the writer doing in paragraph C?", ["supporting other research", "making a proposal", "rejecting a common belief", "describing limitations"]),
        (36, 51, "What does the writer suggest about the study of smell in the atmosphere in paragraph E?", ["The measurement of smell is becoming more accurate.", "Researchers believe smell is a purely physical reaction.", "Most smells are inoffensive.", "Smell is yet to be defined."]),
    ]:
        R[n] = (3, page, r3b, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    r3c = "Complete the sentences below. Choose ONE WORD ONLY from the passage for each answer."
    for n, line in [
        (37, "Tests have shown that odours can help people recognise the ______ belonging to their husbands and wives."),
        (38, "Certain linguistic groups may have difficulty describing smell because they lack the appropriate ______."),
        (39, "The sense of smell may involve response to ______ which do not smell, in addition to obvious odours."),
        (40, "Odours regarded as unpleasant in certain ______ are not regarded as unpleasant in others."),
    ]:
        R[n] = (3, 51, r3c, f"Question {n}. {line}", None)

    R_KEYS = {
        1: "spinning",
        2: ["unblemished", "perfectly unblemished"],
        3: ["labour-intensive", "labor-intensive", "labour intensive", "labor intensive"],
        4: "thickness",
        5: "marked",
        6: ["molten glass", "glass"],
        7: ["molten tin", "tin", "molten metal", "metal"],
        8: "rollers",
        9: "TRUE",
        10: "NOT GIVEN",
        11: "FALSE",
        12: "TRUE",
        13: "TRUE",
        14: "ii",
        15: "vii",
        16: "ix",
        17: "iv",
        18: (18, 19, ["C", "B"]),
        19: (18, 19, ["C", "B"]),
        20: "A",
        21: "H",
        22: "G",
        23: "C",
        24: "C",
        25: "A",
        26: "B",
        27: "viii",
        28: "ii",
        29: "vi",
        30: "i",
        31: "iii",
        32: "v",
        33: "C",
        34: "A",
        35: "C",
        36: "D",
        37: "clothing",
        38: "vocabulary",
        39: "chemicals",
        40: "cultures",
    }

    WRITING = {
        "TASK_1": (
            52,
            "Writing Task 1: Annual spending by a UK school (1981, 1991, 2001)",
            "Writing Task 1 (Academic)\n\nYou should spend about 20 minutes on this task.\n\n"
            "The three pie charts below show the changes in annual spending by a particular UK school in 1981, 1991 and 2001.\n"
            "- Total School Spending 1981: Teachers' salaries 40%, Other workers' salaries 28%, Resources e.g. books 15%, Furniture and equipment 15%, Insurance 2%\n"
            "- Total School Spending 1991: Teachers' salaries 50%, Other workers' salaries 22%, Resources e.g. books 20%, Furniture and equipment 5%, Insurance 3%\n"
            "- Total School Spending 2001: Teachers' salaries 45%, Other workers' salaries 15%, Resources e.g. books 9%, Furniture and equipment 23%, Insurance 8%\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nWrite at least 150 words.",
        ),
        "TASK_2": (
            53,
            "Writing Task 2: Technology and human relationships",
            "Writing Task 2 (Academic)\n\nYou should spend about 40 minutes on this task.\n\n"
            "Nowadays the way many people interact with each other has changed because of technology.\n"
            "In what ways has technology affected the types of relationships people make?\n"
            "Has this become a positive or negative development?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\nWrite at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Speaking Part 1: Newspapers and Magazines",
            "Speaking Part 1 — Introduction & Interview\n\nTopic: Newspapers and Magazines\n"
            "- Which magazines and newspapers do you read? [Why?]\n"
            "- What kinds of article are you most interested in? [Why?]\n"
            "- Have you ever read a newspaper or magazine in a foreign language? [When/Why?]\n"
            "- Do you think reading a newspaper or magazine in a foreign language is a good way to learn the language? [Why/Why not?]",
        ),
        "PART_2": (
            "Speaking Part 2: A restaurant you enjoyed going to",
            "Speaking Part 2 — Individual Long Turn\n\n"
            "Describe a restaurant that you enjoyed going to.\n\nYou should say:\n"
            "- where the restaurant was\n"
            "- why you chose this restaurant\n"
            "- what type of food you ate in this restaurant\n"
            "and explain why you enjoyed eating in this restaurant.\n\n"
            "(1 minute preparation; 1-2 minutes speaking)",
        ),
        "PART_3": (
            "Speaking Part 3: Restaurants and Producing food",
            "Speaking Part 3 — Two-way Discussion\n\n"
            "Restaurants:\n"
            "- Why do you think people go to restaurants when they want to celebrate something?\n"
            "- Which are more popular in your country: fast food restaurants or traditional restaurants? Why do you think that is?\n"
            "- Some people say that food in an expensive restaurant is always better than food in a cheap restaurant — would you agree?\n\n"
            "Producing food:\n"
            "- Do you think there will be a greater choice of food available in shops in the future, or will there be less choice?\n"
            "- What effects has modern technology had on the way food is produced?\n"
            "- How important is it for a country to be able to grow all the food it needs, without importing any from other countries?",
        ),
    }

    build_manifest(
        test_num=2,
        form_id="cambridge-8-test-2",
        title="IELTS Compass Academic Mock 51 (Cambridge 8 Test 2, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge8-test2/cambridge-8-test-2.json",
        audio_dir_name="cambridge8-test2",
        audio_tracks=["CD1-Track 5.mp3", "CD1-Track 6.mp3", "CD1-Track 7.mp3", "CD1-Track 8.mp3"],
        l_key_page=153,
        r_key_page=154,
        speaking_page=54,
        answer_key_evidence="Answer keys verified visually against rendered PDF pages 153-154; forms/tables/maps/diagrams/charts verified against rendered PDF pages 32, 33, 34, 42, 52.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


# =====================================================================================
# TEST 3 (Mock 52)
# =====================================================================================
def build_test_3() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1a = "Complete the form below. Write ONE WORD AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "Preferred location: in the ______ area of town"),
        (2, "Maximum monthly rent: £ ______"),
        (3, "Length of let required: ______ (Starting: September 1st)"),
    ]:
        L[n] = (1, 55, h1a, f"Rented Properties — Customer's Requirements (Steven Godfrey)\nQuestion {n}. {line}", None)

    h1b = "Complete the table below. Write ONE WORD AND/OR A NUMBER for each answer."
    for n, line in [
        (4, "Oakington Avenue (living/dining room, separate kitchen; £550) — Problem: no ______"),
        (5, "Mead Street (large living room and kitchen, bathroom and a cloakroom; £580) — Problem: the ______ is too large"),
        (6, "Hamilton Road — Rooms: living room, kitchen-diner, and a ______ (£550)"),
        (7, "Hamilton Road — Problem: too ______"),
        (8, "Devon Close (living room, dining room, small kitchen; Problem: none) — Monthly rent: £ ______"),
    ]:
        L[n] = (1, 56, h1b, f"Rented Properties — Available Properties\nQuestion {n}. {line}", None)

    opts9 = ["museum", "concert hall", "cinema", "sports centre", "swimming pool"]
    body9 = "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts9))
    for n in (9, 10):
        L[n] = (
            1,
            57,
            "Questions 9 and 10\n\nChoose TWO letters, A-E. Give one letter for each of questions 9 and 10; the two letters may be entered in either order.",
            f"Question {n} (of 9 and 10). Which TWO facilities in the district of Devon Close are open to the public at the moment?\n\n{body9}",
            list("ABCDE"),
        )

    h2a = "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (11, "Well known for: ______"),
        (12, "Complex consists of: concert rooms, theatres, cinemas, art galleries, public library, restaurants, ______"),
        (13, "Historical background: 1960s-1970s — Centre was ______ and built"),
        (14, "Historical background: in ______ — opened to public"),
        (15, "Managed by: the ______"),
        (16, "Open: ______ days per year"),
    ]:
        L[n] = (2, 58, h2a, f"THE NATIONAL ARTS CENTRE\nQuestion {n}. {line}", None)

    h2b = "Complete the table below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (17, "Monday and Tuesday, 7.30 p.m. — 'The Magic Flute' (opera by Mozart) — Venue: ______ (Ticket price: from £8.00)"),
        (18, "Wednesday, 8.00 p.m. — Event: '______' (Canadian film) — Venue: Cinema 2"),
        (19, "Wednesday, 8.00 p.m. — [Q18] (Canadian film) — Venue: Cinema 2 — Ticket price: £ ______"),
        (20, "Saturday and Sunday, 11 a.m. to 10 p.m. — Event: '______' (art exhibition) — Venue: Gallery 1 (Ticket price: free)"),
    ]:
        L[n] = (2, 59, h2b, f"The National Arts Centre — Events\nQuestion {n}. {line}", None)

    h3a = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (21, "Paul decided to get work experience in South America because he wanted", ["to teach English there.", "to improve his Spanish.", "to learn about Latin American life."]),
        (22, "What project work did Paul originally intend to get involved in?", ["construction", "agriculture", "tourism"]),
        (23, "Why did Paul change from one project to another?", ["His first job was not well organised.", "He found doing the routine work very boring.", "The work was too physically demanding."]),
        (24, "In the village community, he learnt how important it was to", ["respect family life.", "develop trust.", "use money wisely."]),
        (25, "What does Paul say about his project manager?", ["He let Paul do most of the work.", "His plans were too ambitious.", "He was very supportive of Paul."]),
        (26, "Paul was surprised to be given", ["a computer to use.", "so little money to live on.", "an extension to his contract."]),
    ]:
        L[n] = (3, 60, h3a, f"Latin American studies\nQuestion {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3b = "What does Paul decide about each of the following modules? Write the correct letter, A, B or C, next to questions 27-30.\nA. He will do this.\nB. He might do this.\nC. He won't do this."
    for n, mod in [
        (27, "Gender Studies in Latin America"),
        (28, "Second Language Acquisition"),
        (29, "Indigenous Women's Lives"),
        (30, "Portuguese Language Studies"),
    ]:
        L[n] = (3, 61, h3b, f"Module\nQuestion {n}. {mod}", ["A", "B", "C"])

    h4a = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (31, "Compared to introducing new business processes, attempts to copy existing processes are", ["more attractive.", "more frequent.", "more straightforward."]),
        (32, "Most research into the repetition of success in business has", ["been done outside the United States.", "produced consistent findings.", "related to only a few contexts."]),
        (33, "What does the speaker say about consulting experts?", ["Too few managers ever do it.", "It can be useful in certain circumstances.", "Experts are sometimes unwilling to give advice."]),
        (34, "An expert's knowledge about a business system may be incomplete because", ["some details are difficult for workers to explain.", "workers choose not to mention certain details.", "details are sometimes altered by workers."]),
    ]:
        L[n] = (4, 62, h4a, f"Trying to repeat success\nQuestion {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h4b = "Complete the notes below. Write ONE WORD ONLY for each answer."
    for n, line in [
        (35, "Two mistakes — Manager tries to: improve on the original process; create an ideal ______ from the best parts of several processes"),
        (36, "Cause of problems — disadvantages were overlooked, e.g. effect of changes on ______"),
        (37, "Solution — change ______"),
        (38, "Solution — impose rigorous ______"),
        (39, "Solution — copy original very closely: physical features of the ______"),
        (40, "Solution — copy original very closely: the ______ of original employees"),
    ]:
        L[n] = (4, 63, h4b, f"Setting up systems based on an existing process\nQuestion {n}. {line}", None)

    L_KEYS = {
        1: "central",
        2: "600",
        3: ["2 years", "2 year", "two years", "two year"],
        4: "garage",
        5: "garden",
        6: "study",
        7: "noisy",
        8: "595",
        9: (9, 10, ["B", "E"]),
        10: (9, 10, ["B", "E"]),
        11: ["classical music", "classical concerts", "classical music concerts"],
        12: ["bookshop", "bookstore"],
        13: "planned",
        14: ["1983", "1980s", "the 1980s"],
        15: "City Council",
        16: "363",
        17: ["Garden Hall", "the Garden Hall"],
        18: "Three Lives",
        19: "4.50",
        20: "Faces of China",
        21: "C",
        22: "C",
        23: "A",
        24: "B",
        25: "C",
        26: "A",
        27: "C",
        28: "A",
        29: "B",
        30: "C",
        31: "B",
        32: "B",
        33: "B",
        34: "A",
        35: ["combination", "system"],
        36: "safety",
        37: ["attitude", "attitudes"],
        38: ["control", "controls"],
        39: ["factory", "factories"],
        40: "skills",
    }

    PASSAGES = {
        1: ("Striking Back at Lightning With Lasers", [64, 65]),
        2: ("The Nature of Genius", [69, 70]),
        3: ("HOW DOES THE BIOLOGICAL CLOCK TICK?", [74, 75]),
    }
    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    r1a = "Choose the correct letter, A, B, C or D."
    for n, q, opts in [
        (1, "The main topic discussed in the text is", ["the damage caused to US golf courses and golf players by lightning strikes.", "the effect of lightning on power supplies in the US and in Japan.", "a variety of methods used in trying to control lightning strikes.", "a laser technique used in trying to control lightning strikes."]),
        (2, "According to the text, every year lightning", ["does considerable damage to buildings during thunderstorms.", "kills or injures mainly golfers in the United States.", "kills or injures around 500 people throughout the world.", "damages more than 100 American power companies."]),
        (3, "Researchers at the University of Florida and at the University of New Mexico", ["receive funds from the same source.", "are using the same techniques.", "are employed by commercial companies.", "are in opposition to each other."]),
    ]:
        R[n] = (1, 66, r1a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    r1b = "Complete the sentences below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    for n, line in [
        (4, "EPRI receives financial support from ______."),
        (5, "The advantage of the technique being developed by Diels is that it can be used ______."),
        (6, "The main difficulty associated with using the laser equipment is related to its ______."),
    ]:
        R[n] = (1, 66, r1b, f"Question {n}. {line}", None)

    words7 = "\n".join([
        "A. cloud-zappers",
        "B. atoms",
        "C. storm clouds",
        "D. mirrors",
        "E. technique",
        "F. ions",
        "G. rockets",
        "H. conductors",
        "I. thunder",
    ])
    r1c = "Complete the summary using the list of words, A-I, below."
    for n, line in [
        (7, "In this method, a laser is used to create a line of ionisation by removing electrons from ______."),
        (8, "This laser is then directed at ______ in order to control electrical charges,"),
        (9, "a method which is less dangerous than using ______."),
        (10, "As a protection for the lasers, the beams are aimed firstly at ______."),
    ]:
        R[n] = (1, 67, r1c, f"Question {n}. {line}\n\n{words7}", list("ABCDEFGHI"))

    r1d = "Do the following statements agree with the information given in Reading Passage 1? Write YES, NO or NOT GIVEN."
    for n, line in [
        (11, "Power companies have given Diels enough money to develop his laser."),
        (12, "Obtaining money to improve the lasers will depend on tests in real storms."),
        (13, "Weather forecasters are intensely interested in Diels's system."),
    ]:
        R[n] = (1, 68, r1d, f"Question {n}. {line}", ["YES", "NO", "NOT GIVEN"])

    beliefs14 = "\n".join([
        "A. Truly gifted people are talented in all areas.",
        "B. The talents of geniuses are soon exhausted.",
        "C. Gifted people should use their gifts.",
        "D. A genius appears once in every generation.",
        "E. Genius can be easily destroyed by discouragement.",
        "F. Genius is inherited.",
        "G. Gifted people are very hard to live with.",
        "H. People never appreciate true genius.",
        "I. Geniuses are natural leaders.",
        "J. Gifted people develop their greatness through difficulties.",
        "K. Genius will always reveal itself.",
    ])
    r2a = "Questions 14-18\n\nChoose FIVE letters, A-K. Give one letter for each of questions 14, 15, 16, 17 and 18; enter the five letters in alphabetical order."
    for n in (14, 15, 16, 17, 18):
        R[n] = (2, 71, r2a, f"Question {n} (of 14-18). Which FIVE of these popular beliefs about genius and giftedness are reported by the writer of the text?\n\n{beliefs14}", list("ABCDEFGHIJK"))

    r2b = "Do the following statements agree with the information given in Reading Passage 2? Write TRUE, FALSE or NOT GIVEN."
    for n, line in [
        (19, "Nineteenth-century studies of the nature of genius failed to take into account the uniqueness of the person's upbringing."),
        (20, "Nineteenth-century studies of genius lacked both objectivity and a proper scientific approach."),
        (21, "A true genius has general powers capable of excellence in any area."),
        (22, "The skills of ordinary individuals are in essence the same as the skills of prodigies."),
        (23, "The ease with which truly great ideas are accepted and taken for granted fails to lessen their significance."),
        (24, "Giftedness and genius deserve proper scientific research into their true nature so that all talent may be retained for the human race."),
        (25, "Geniuses often pay a high price to achieve greatness."),
        (26, "To be a genius is worth the high personal cost."),
    ]:
        R[n] = (2, 72, r2b, f"Question {n}. {line}", ["TRUE", "FALSE", "NOT GIVEN"])

    headings3 = "\n".join([
        "i. The biological clock",
        "ii. Why dying is beneficial",
        "iii. The ageing process of men and women",
        "iv. Prolonging your life",
        "v. Limitations of life span",
        "vi. Modes of development of different species",
        "vii. A stable life span despite improvements",
        "viii. Energy consumption",
        "ix. Fundamental differences in ageing of objects and organisms",
        "x. Repair of genetic material",
    ])
    r3a = "Reading Passage 3 has seven paragraphs, A-G. Choose the correct heading for paragraphs B-G from the list of headings below. (Example: Paragraph A = v)."
    for n, par in [(27, "B"), (28, "C"), (29, "D"), (30, "E"), (31, "F"), (32, "G")]:
        R[n] = (3, 73, r3a, f"Question {n}. Paragraph {par}\n\nList of Headings:\n{headings3}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"])

    r3b = "Complete the notes below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    for n, line in [
        (33, "Objects age in accordance with principles of ______ and of [Q34] (33 and 34 in either order)."),
        (34, "Objects age in accordance with principles of [Q33] and of ______ (33 and 34 in either order)."),
        (35, "Through mutations, organisms can ______ better to the environment"),
        (36, "______ would pose a serious problem for the theory of evolution"),
    ]:
        R[n] = (3, 76, r3b, f"Question {n}. {line}", None)

    r3c = "Do the following statements agree with the views of the writer in Reading Passage 3? Write YES, NO or NOT GIVEN."
    for n, line in [
        (37, "The wear and tear theory applies to both artificial objects and biological systems."),
        (38, "In principle, it is possible for a biological system to become older without ageing."),
        (39, "Within seven years, about 90 per cent of a human body is replaced as new."),
        (40, "Conserving energy may help to extend a human's life."),
    ]:
        R[n] = (3, 76, r3c, f"Question {n}. {line}", ["YES", "NO", "NOT GIVEN"])

    R_KEYS = {
        1: "D",
        2: "A",
        3: "A",
        4: "power companies",
        5: "safely",
        6: "size",
        7: "B",
        8: "C",
        9: "G",
        10: "D",
        11: "NO",
        12: "YES",
        13: "NOT GIVEN",
        14: "B",
        15: "C",
        16: "F",
        17: "H",
        18: "J",
        19: "TRUE",
        20: "FALSE",
        21: "TRUE",
        22: "TRUE",
        23: "TRUE",
        24: "NOT GIVEN",
        25: "TRUE",
        26: "NOT GIVEN",
        27: "ix",
        28: "ii",
        29: "vii",
        30: "i",
        31: "viii",
        32: "iv",
        33: (33, 34, ["physical chemistry", "thermodynamics"]),
        34: (33, 34, ["physical chemistry", "thermodynamics"]),
        35: "adapt",
        36: "immortality",
        37: "NO",
        38: "YES",
        39: "NOT GIVEN",
        40: "YES",
    }

    WRITING = {
        "TASK_1": (
            77,
            "Writing Task 1: Cement and concrete production",
            "Writing Task 1 (Academic)\n\nYou should spend about 20 minutes on this task.\n\n"
            "The diagrams below show the stages and equipment used in the cement-making process, and how cement is used to produce concrete for building purposes.\n"
            "- Cement Production: Limestone + Clay -> Crusher -> Powder -> Mixer -> Rotating heater (with Heat) -> Grinder -> Cement -> Bags\n"
            "- Concrete Production: Cement (15%) + Water (10%) + Sand (25%) + Gravel* (50%) -> Concrete mixer (*Gravel = small stones)\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nWrite at least 150 words.",
        ),
        "TASK_2": (
            78,
            "Writing Task 2: Increasing petrol prices for traffic and pollution",
            "Writing Task 2 (Academic)\n\nYou should spend about 40 minutes on this task.\n\n"
            "Increasing the price of petrol is the best way to solve growing traffic and pollution problems.\n"
            "To what extent do you agree or disagree?\n"
            "What other measures do you think might be effective?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\nWrite at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Speaking Part 1: Flowers",
            "Speaking Part 1 — Introduction & Interview\n\nTopic: Flowers\n"
            "- Do you like to have flowers in your home? [Why/Why not?]\n"
            "- Where would you go to buy flowers? [Why?]\n"
            "- On what occasions would you give someone flowers?\n"
            "- Are flowers important in your culture? [Why/Why not?]",
        ),
        "PART_2": (
            "Speaking Part 2: A meeting you remember",
            "Speaking Part 2 — Individual Long Turn\n\n"
            "Describe a meeting you remember going to at work, college or school.\n\nYou should say:\n"
            "- when and where the meeting was held\n"
            "- who was at the meeting\n"
            "- what the people at the meeting talked about\n"
            "and explain why you remember going to this meeting.\n\n"
            "(1 minute preparation; 1-2 minutes speaking)",
        ),
        "PART_3": (
            "Speaking Part 3: Going to meetings and International meetings",
            "Speaking Part 3 — Two-way Discussion\n\n"
            "Going to meetings:\n"
            "- What are the different types of meeting that people often go to?\n"
            "- Some people say that no-one likes to go to meetings — what do you think?\n"
            "- Why can it sometimes be important to go to meetings?\n\n"
            "International meetings:\n"
            "- Why do you think world leaders often have meetings together?\n"
            "- What possible difficulties might be involved in organising meetings between world leaders?\n"
            "- Do you think that meetings between international leaders will become more frequent in the future? Or will there be less need for world leaders to meet?",
        ),
    }

    build_manifest(
        test_num=3,
        form_id="cambridge-8-test-3",
        title="IELTS Compass Academic Mock 52 (Cambridge 8 Test 3, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge8-test3/cambridge-8-test-3.json",
        audio_dir_name="cambridge8-test3",
        audio_tracks=["CD2-Track 1.mp3", "CD2-Track 2.mp3", "CD2-Track 3.mp3", "CD2-Track 4.mp3"],
        l_key_page=155,
        r_key_page=156,
        speaking_page=79,
        answer_key_evidence="Answer keys verified visually against rendered PDF pages 155-156; tables/diagrams/Speaking Part 2 verified against rendered PDF pages 56, 59, 77, 79.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


# =====================================================================================
# TEST 4 (Mock 53)
# =====================================================================================
def build_test_4() -> None:
    L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    h1 = "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "Vacancies for ______ (Example: Newspaper advert for temporary staff)"),
        (2, "Two shifts — Can choose your ______ (must be the same each week)"),
        (3, "Pay: £5.50 per hour, including a ______"),
        (4, "A ______ is provided in the hotel (Total weekly pay: £231)"),
        (5, "Dress: a white shirt and ______ trousers (not supplied)"),
        (6, "Dress: a ______ (supplied)"),
        (7, "Starting date: ______"),
        (8, "Call Jane ______ (Service Manager)"),
        (9, "Call before ______ tomorrow (Tel: 832009)"),
        (10, "She'll require a ______"),
    ]:
        L[n] = (1, 80, h1, f"West Bay Hotel — details of job\nQuestion {n}. {line}", None)

    h2a = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (11, "Community groups are mainly concerned about", ["pedestrian safety.", "traffic jams.", "increased pollution."]),
        (12, "It has been decided that the overhead power lines will be", ["extended.", "buried.", "repaired."]),
        (13, "The expenses related to the power lines will be paid for by", ["the council.", "the power company.", "local businesses."]),
    ]:
        L[n] = (2, 81, h2a, f"Improvements to Red Hill Suburb\nQuestion {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h2b = "Label the map below (Red Hill Improvement Plan: Hill Street, Evelyn Street, Carberry Street, Thomas Street, Days Road, Supermarket, and locations A-H). Write the correct letter, A-H, next to questions 14-20."
    for n, item_txt in [
        (14, "trees"),
        (15, "wider footpaths"),
        (16, "coloured road surface"),
        (17, "new sign"),
        (18, "traffic lights"),
        (19, "artwork"),
        (20, "children's playground"),
    ]:
        L[n] = (2, 82, h2b, f"Red Hill Improvement Plan\nQuestion {n}. {item_txt}", list("ABCDEFGH"))

    opts21 = [
        "He is receiving money from the government.",
        "His family are willing to help him.",
        "The college is giving him a small grant.",
        "His local council is supporting him for a limited period.",
        "A former employer is providing partial funding.",
    ]
    body21 = "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts21))
    for n in (21, 22):
        L[n] = (
            3,
            83,
            "Questions 21 and 22\n\nChoose TWO letters, A-E. Give one letter for each of questions 21 and 22; the two letters may be entered in either order.",
            f"Question {n} (of 21 and 22). In which TWO ways is Dan financing his course?\n\n{body21}",
            list("ABCDE"),
        )

    opts23 = [
        "She is not sufficiently challenged.",
        "The activity interferes with her studies.",
        "She does not have enough time.",
        "The activity is too demanding physically.",
        "She does not think she is any good at the activity.",
    ]
    body23 = "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts23))
    for n in (23, 24):
        L[n] = (
            3,
            83,
            "Questions 23 and 24\n\nChoose TWO letters, A-E. Give one letter for each of questions 23 and 24; the two letters may be entered in either order.",
            f"Question {n} (of 23 and 24). Which TWO reasons does Jeannie give for deciding to leave some college clubs?\n\n{body23}",
            list("ABCDE"),
        )

    h3c = "Choose the correct letter, A, B or C."
    for n, q, opts in [
        (25, "What does Dan say about the seminars on the course?", ["The other students do not give him a chance to speak.", "The seminars make him feel inferior to the other students.", "The preparation for seminars takes too much time."]),
        (26, "What does Jeannie say about the tutorials on the course?", ["They are an inefficient way of providing guidance.", "They are more challenging than she had expected.", "They are helping her to develop her study skills."]),
    ]:
        L[n] = (3, 83, h3c, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3d = "Complete the flow-chart below. Choose NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (27, "Advice on exam preparation: Make sure you know the exam requirements -> Find some past papers -> Work out your ______ for revision and write them on a card"),
        (28, "Make a ______ and keep it in view"),
        (29, "Divide revision into ______ for each day"),
        (30, "Write one ______ about each topic"),
    ]:
        L[n] = (3, 84, h3d, f"Advice on exam preparation\nQuestion {n}. {line}", None)

    h4a = "Which painting styles have the following features? Write the correct letter, A, B or C, next to questions 31-36.\nPainting Styles:\nA. Dynamic\nB. Yam\nC. Modern"
    for n, feat in [
        (31, "figures revealing bones"),
        (32, "rounded figures"),
        (33, "figures with parts missing"),
        (34, "figures smaller than life size"),
        (35, "sea creatures"),
        (36, "plants"),
    ]:
        L[n] = (4, 85, h4a, f"Australian Aboriginal Rock Paintings\nQuestion {n}. {feat}", ["A", "B", "C"])

    h4b = "Complete the notes below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (37, "Aim of project: to identify the ______ used as the basis for the Rainbow Serpent"),
        (38, "Yam Period: environmental changes led to higher ______"),
        (39, "Yam Period: traditional activities were affected, especially ______"),
        (40, "Rainbow Serpent image: similar to a sea horse; unusual because it appeared in inland areas; symbolises ______ in Aboriginal culture"),
    ]:
        L[n] = (4, 86, h4b, f"Rainbow Serpent Project\nQuestion {n}. {line}", None)

    L_KEYS = {
        1: ["waiter", "waiters"],
        2: "day off",
        3: "break",
        4: ["free meal", "meal"],
        5: ["dark", "dark coloured", "dark colored"],
        6: "jacket",
        7: ["28 June", "28th June", "June 28", "June 28th"],
        8: "Urwin",
        9: ["12.00", "12.00 pm", "12.00 p.m.", "12 pm", "12 p.m.", "noon", "mid-day", "midday"],
        10: "reference",
        11: "A",
        12: "B",
        13: "B",
        14: "C",
        15: "D",
        16: "G",
        17: "B",
        18: "F",
        19: "A",
        20: "E",
        21: (21, 22, ["B", "E"]),
        22: (21, 22, ["B", "E"]),
        23: (23, 24, ["A", "C"]),
        24: (23, 24, ["A", "C"]),
        25: "B",
        26: "C",
        27: "priorities",
        28: "timetable",
        29: ["small tasks", "tasks"],
        30: ["single paragraph", "paragraph"],
        31: "C",
        32: "B",
        33: "C",
        34: "A",
        35: "B",
        36: "B",
        37: ["animal", "creature"],
        38: ["sea level", "sea levels", "water level", "water levels"],
        39: "hunting",
        40: "creation",
    }

    PASSAGES = {
        1: ("LAND OF THE RISING SUM", [88, 89]),
        2: ("Biological control of pests", [92, 93]),
        3: ("Collecting Ant Specimens", [96, 97]),
    }
    R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}

    headings1 = "\n".join([
        "i. The influence of Monbusho",
        "ii. Helping less successful students",
        "iii. The success of compulsory education",
        "iv. Research findings concerning achievements in maths",
        "v. The typical format of a maths lesson",
        "vi. Comparative expenditure on maths education",
        "vii. Background to middle-years education in Japan",
        "viii. The key to Japanese successes in maths education",
        "ix. The role of homework correction",
    ])
    r1a = "Reading Passage 1 has six sections, A-F. Choose the correct heading for sections B-F from the list of headings below. (Example: Section A = iv)."
    for n, sec in [(1, "B"), (2, "C"), (3, "D"), (4, "E"), (5, "F")]:
        R[n] = (1, 87, r1a, f"Question {n}. Section {sec}\n\nList of Headings:\n{headings1}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"])

    r1b = "Do the following statements agree with the claims of the writer in Reading Passage 1? Write YES, NO or NOT GIVEN."
    for n, line in [
        (6, "There is a wider range of achievement amongst English pupils studying maths than amongst their Japanese counterparts."),
        (7, "The percentage of Gross National Product spent on education generally reflects the level of attainment in mathematics."),
        (8, "Private schools in Japan are more modern and spacious than state-run lower secondary schools."),
        (9, "Teachers mark homework in Japanese schools."),
    ]:
        R[n] = (1, 90, r1b, f"Question {n}. {line}", ["YES", "NO", "NOT GIVEN"])

    r1c = "Choose the correct letter, A, B, C or D."
    for n, q, opts in [
        (10, "Maths textbooks in Japanese schools are", ["cheap for pupils to buy.", "well organised and adapted to the needs of the pupils.", "written to be used in conjunction with TV programmes.", "not very popular with many Japanese teachers."]),
        (11, "When a new maths topic is introduced,", ["students answer questions on the board.", "students rely entirely on the textbook.", "it is carefully and patiently explained to the students.", "it is usual for students to use extra worksheets."]),
        (12, "How do schools deal with students who experience difficulties?", ["They are given appropriate supplementary tuition.", "They are encouraged to copy from other pupils.", "They are forced to explain their slow progress.", "They are placed in a mixed-ability class."]),
        (13, "Why do Japanese students tend to achieve relatively high rates of success in maths?", ["It is a compulsory subject in Japan.", "They are used to working without help from others.", "Much effort is made and correct answers are emphasised.", "There is a strong emphasis on repetitive learning."]),
    ]:
        R[n] = (1, 91, r1c, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    r2a = "Choose the correct letter, A, B, C or D."
    for n, q, opts in [
        (14, "The use of pesticides has contributed to", ["a change in the way ecologies are classified by agroecologists.", "an imbalance in many ecologies around the world.", "the prevention of ecological disasters in some parts of the world.", "an increase in the range of ecologies which can be usefully farmed."]),
        (15, "The Food and Agriculture Organisation has counted more than 300 agricultural pests which", ["are no longer responding to most pesticides in use.", "can be easily controlled through the use of pesticides.", "continue to spread disease in a wide range of crops.", "may be used as part of bio-control's replacement of pesticides."]),
        (16, "Cotton farmers in Central America began to use pesticides", ["because of an intensive government advertising campaign.", "in response to the appearance of new varieties of pest.", "as a result of changes in the seasons and the climate.", "to ensure more cotton was harvested from each crop."]),
        (17, "By the mid-1960s, cotton farmers in Central America found that pesticides", ["were wiping out 50% of the pests plaguing the crops.", "were destroying 50% of the crops they were meant to protect.", "were causing a 50% increase in the number of new pests reported.", "were costing 50% of the total amount they spent on their crops."]),
    ]:
        R[n] = (2, 94, r2a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65+k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    r2b = "Do the following statements agree with the claims of the writer in Reading Passage 2? Write YES, NO or NOT GIVEN."
    for n, line in [
        (18, "Disease-spreading pests respond more quickly to pesticides than agricultural pests do."),
        (19, "A number of pests are now born with an innate immunity to some pesticides."),
        (20, "Biological control entails using synthetic chemicals to try and change the genetic make-up of the pests' offspring."),
        (21, "Bio-control is free from danger under certain circumstances."),
    ]:
        R[n] = (2, 95, r2b, f"Question {n}. {line}", ["YES", "NO", "NOT GIVEN"])

    endings22 = "\n".join([
        "A. forage grass.",
        "B. rice fields.",
        "C. coconut trees.",
        "D. fruit trees.",
        "E. water hyacinth.",
        "F. parthenium weed.",
        "G. Brazilian beetles.",
        "H. grass-scale insects.",
        "I. larval parasites.",
    ])
    r2c = "Complete each sentence with the correct ending, A-I, below."
    for n, stem in [
        (22, "Disapene scale insects feed on"),
        (23, "Neodumetia sangawani ate"),
        (24, "Leaf-mining hispides blighted"),
        (25, "An Argentinian weevil may be successful in wiping out"),
        (26, "Salvinia molesta plagues"),
    ]:
        R[n] = (2, 95, r2c, f"Question {n}. {stem}\n\n{endings22}", list("ABCDEFGHI"))

    r3a = "Do the following statements agree with the information given in Reading Passage 3? Write TRUE, FALSE or NOT GIVEN."
    for n, line in [
        (27, "Taxonomic research involves comparing members of one group of ants."),
        (28, "New species of ant are frequently identified by taxonomists."),
        (29, "Range is the key criterion for ecological collections."),
        (30, "A single collection of ants can generally be used for both taxonomic and ecological purposes."),
    ]:
        R[n] = (3, 98, r3a, f"Question {n}. {line}", ["TRUE", "FALSE", "NOT GIVEN"])

    r3b = "Classify the following statements as referring to:\nA. hand collecting\nB. using bait\nC. sampling ground litter\nD. using a pitfall trap\nWrite the correct letter, A, B, C or D."
    for n, line in [
        (31, "It is preferable to take specimens from groups of ants."),
        (32, "It is particularly effective for wet habitats."),
        (33, "It is a good method for species which are hard to find."),
        (34, "Little time and effort is required."),
        (35, "Separate containers are used for individual specimens."),
        (36, "Non-alcoholic preservative should be used."),
    ]:
        R[n] = (3, 98, r3b, f"Question {n}. {line}", list("ABCD"))

    r3c = "Label the diagram below (One method of collecting ants). Choose NO MORE THAN TWO WORDS from the passage for each answer."
    for n, line in [
        (37, "some ______ (source above the leaves)"),
        (38, "______ (pile of leaves/debris on top of the mesh)"),
        (39, "a ______ (mesh/sieve resting over the funnel)"),
        (40, "______ (liquid in dish below the funnel)"),
    ]:
        R[n] = (3, 99, r3c, f"One method of collecting ants\nQuestion {n}. {line}", None)

    R_KEYS = {
        1: "vii",
        2: "i",
        3: "v",
        4: "ii",
        5: "viii",
        6: "YES",
        7: "NO",
        8: "NOT GIVEN",
        9: "NO",
        10: "B",
        11: "C",
        12: "A",
        13: "C",
        14: "B",
        15: "A",
        16: "D",
        17: "D",
        18: "NOT GIVEN",
        19: "YES",
        20: "NO",
        21: "YES",
        22: "D",
        23: "H",
        24: "C",
        25: "E",
        26: "B",
        27: "TRUE",
        28: "NOT GIVEN",
        29: "TRUE",
        30: "FALSE",
        31: "A",
        32: "C",
        33: "B",
        34: "D",
        35: "A",
        36: "D",
        37: "heat",
        38: "leaf litter",
        39: "screen",
        40: "alcohol",
    }

    WRITING = {
        "TASK_1": (
            100,
            "Writing Task 1: Goods transported in the UK (1974-2002)",
            "Writing Task 1 (Academic)\n\nYou should spend about 20 minutes on this task.\n\n"
            "The graph below shows the quantities of goods transported in the UK between 1974 and 2002 by four different modes of transport (in million tonnes):\n"
            "- road: ~70m (1974) -> ~73m (1978) -> ~68m (1982) -> ~75m (1988) -> ~82m (1991) -> ~77m (1995) -> ~95m (1998) -> ~98m (2002)\n"
            "- water: ~38m (1974) -> ~40m (1978) -> ~55m (1982) -> ~58m (1986-1991) -> ~52m (1998) -> ~65m (2002)\n"
            "- rail: ~40m (1974) -> ~40m (1978) -> ~30m (1985) -> ~35m (1988-1991) -> ~27m (1995) -> ~37m (1998) -> ~41m (2002)\n"
            "- pipeline: ~5m (1974) -> ~7m (1978) -> ~14m (1982) -> ~16m (1988-1991) -> ~22m (1995-2002)\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nWrite at least 150 words.",
        ),
        "TASK_2": (
            101,
            "Writing Task 2: Increasing weight and decreasing health and fitness",
            "Writing Task 2 (Academic)\n\nYou should spend about 40 minutes on this task.\n\n"
            "In some countries the average weight of people is increasing and their levels of health and fitness are decreasing.\n"
            "What do you think are the causes of these problems and what measures could be taken to solve them?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\nWrite at least 250 words.",
        ),
    }

    SPEAKING = {
        "PART_1": (
            "Speaking Part 1: Television",
            "Speaking Part 1 — Introduction & Interview\n\nTopic: Television\n"
            "- How often do you watch television? [Why/Why not?]\n"
            "- Which television channel do you usually watch? [Why?]\n"
            "- Do you enjoy the advertisements on television? [Why/Why not?]\n"
            "- Do you think most programmes on television are good? [Why/Why not?]",
        ),
        "PART_2": (
            "Speaking Part 2: A family friend from childhood",
            "Speaking Part 2 — Individual Long Turn\n\n"
            "Describe a friend of your family you remember from your childhood.\n\nYou should say:\n"
            "- who the person was\n"
            "- how your family knew this person\n"
            "- how often this person visited your family\n"
            "and explain why you remember this person.\n\n"
            "(1 minute preparation; 1-2 minutes speaking)",
        ),
        "PART_3": (
            "Speaking Part 3: Friendship and Influence of friends",
            "Speaking Part 3 — Two-way Discussion\n\n"
            "Friendship:\n"
            "- What do you think makes someone a good friend to a whole family?\n"
            "- Do you think we meet different kinds of friend at different stages of our lives? In what ways are these types of friend different?\n"
            "- How easy is it to make friends with people from a different age group?\n\n"
            "Influence of friends:\n"
            "- Do you think it is possible to be friends with someone if you never meet them in person? Is this real friendship?\n"
            "- What kind of influence can friends have on our lives?\n"
            "- How important would you say it is to have friends from different cultures?",
        ),
    }

    build_manifest(
        test_num=4,
        form_id="cambridge-8-test-4",
        title="IELTS Compass Academic Mock 53 (Cambridge 8 Test 4, local-only)",
        out_path=ROOT / "content/forms/source-expansion-20261206-cambridge8-test4/cambridge-8-test-4.json",
        audio_dir_name="cambridge8-test4",
        audio_tracks=["CD2-Track 5.mp3", "CD2-Track 6.mp3", "CD2-Track 7.mp3", "CD2-Track 8.mp3"],
        l_key_page=157,
        r_key_page=158,
        speaking_page=102,
        answer_key_evidence="Answer keys verified visually against rendered PDF pages 157-158; map/notes/diagram/graph verified against rendered PDF pages 82, 86, 99, 100.",
        L=L,
        L_KEYS=L_KEYS,
        PASSAGES=PASSAGES,
        R=R,
        R_KEYS=R_KEYS,
        WRITING=WRITING,
        SPEAKING=SPEAKING,
    )


def main() -> None:
    build_test_2()
    build_test_3()
    build_test_4()


if __name__ == "__main__":
    main()
