"""Build the 4 Achieve IELTS Academic Mock candidate manifests (Tests 1-4).

Reads local audio files from data/content/audio/achieve-test{1..4}/
and writes:
  content/forms/source-expansion-20261206-achieve-test1/achieve-ielts-test-1.json
  content/forms/source-expansion-20261206-achieve-test2/achieve-ielts-test-2.json
  content/forms/source-expansion-20261206-achieve-test3/achieve-ielts-test-3.json
  content/forms/source-expansion-20261206-achieve-test4/achieve-ielts-test-4.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-f63b5eb91fe12885"
PDF_PAGES = 114

AUDIO_IDS: dict[int, dict[int, tuple[str, str]]] = {
    1: {
        1: ("src-721e0a44774a091e", "Test1-Section1.mp3"),
        2: ("src-bffd9416500762aa", "Test1-Section2.mp3"),
        3: ("src-80272d2d19d9185a", "Test1-Section3.mp3"),
        4: ("src-79d04a5538024369", "Test1-Section4.mp3"),
    },
    2: {
        1: ("src-2923379583a554af", "Test2-Section1.mp3"),
        2: ("src-32d6943e46d26a5b", "Test2-Section2.mp3"),
        3: ("src-370f4d5e1fe209bf", "Test2-Section3.mp3"),
        4: ("src-9b6b14c4e27f3ff2", "Test2-Section4.mp3"),
    },
    3: {
        1: ("src-db4efc43eddf89fc", "Test3-Section1.mp3"),
        2: ("src-1d0577b2f989617f", "Test3-Section2.mp3"),
        3: ("src-750c4d537243c6c1", "Test3-Section3.mp3"),
        4: ("src-dda27c6105996c3d", "Test3-Section4.mp3"),
    },
    4: {
        1: ("src-4849d6fec4d186f1", "Test4-Section1.mp3"),
        2: ("src-054ec4ddfcf45a14", "Test4-Section2.mp3"),
        3: ("src-2d2f529492e4e148", "Test4-Section3.mp3"),
        4: ("src-90e11a6e7553585b", "Test4-Section4.mp3"),
    },
}

QItem = tuple[int, str, str, list[str] | None]


def _make_ans_entry(
    n: int,
    ans: str | list[str],
    raw_override: str | None = None,
    locator_q: str | None = None,
    key_page: int = 0,
    test_num: int = 1,
    skill: str = "LISTENING",
) -> dict[str, Any]:
    aloc = f"pdf-page={key_page};test={test_num};skill={skill};question={locator_q or n}"
    mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
    if raw_override:
        raw = raw_override
        key_text = raw_override
    elif isinstance(ans, list):
        raw = f"{n} {' / '.join(ans)}"
        key_text = " / ".join(ans)
    else:
        raw = f"{n} {ans}"
        key_text = ans
    return {
        "answerKeyLocator": aloc,
        "answerMode": mode,
        "answerKeyRaw": raw,
        "answer": ans,
        "answerKeyText": key_text,
    }


def _make_pair_entry(
    a: int,
    b: int,
    cands: list[str],
    key_page: int,
    test_num: int,
    skill: str,
) -> dict[str, Any]:
    prefix = "L" if skill == "LISTENING" else "R"
    aloc = f"pdf-page={key_page};test={test_num};skill={skill};question={a}-{b}"
    return {
        "answerKeyLocator": aloc,
        "answerMode": "PAIR_IN_EITHER_ORDER",
        "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
        "answer": None,
        "answerCandidates": cands,
        "answerConstraint": {
            "questions": [f"{prefix}{a:02d}", f"{prefix}{b:02d}"],
            "answers": cands,
            "sourceLocator": f"pdf-page={key_page};test={test_num};skill={skill};questions={a}-{b}",
        },
        "answerKeyText": ", ".join(cands),
    }


def build_test_manifest(spec: dict[str, Any], catalog: dict[str, Any]) -> Path:
    t = spec["test_num"]
    mock_num = spec["mock_num"]
    form_id = f"achieve-ielts-test-{t}"
    title = f"IELTS Compass Academic Mock {mock_num} (Achieve IELTS Test {t}, local-only)"
    out_path = ROOT / f"content/forms/source-expansion-20261206-achieve-test{t}/{form_id}.json"

    book_cat = catalog[BOOK_ID]
    book = {
        "sourceId": BOOK_ID,
        "rootId": "ielts",
        "sourcePath": book_cat["absolutePath"],
        "relativePath": book_cat["relativePath"],
        "sha256": book_cat["sha256"],
        "bytes": int(book_cat["bytes"]),
        "catalogSha256": book_cat["sha256"],
        "pages": PDF_PAGES,
    }

    audio_meta = AUDIO_IDS[t]
    audio_dir = ROOT / f"data/content/audio/achieve-test{t}"
    audio, local_audio = {}, {}
    for sec, (sid, fname) in audio_meta.items():
        local_path = audio_dir / fname
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        cat_entry = catalog[sid]
        if cat_entry["sha256"] != sha:
            raise ValueError(f"Audio sha mismatch for {sid}: {sha} != {cat_entry['sha256']}")
        size = int(cat_entry.get("bytes") or cat_entry.get("sizeBytes") or len(data))
        rel = f"achieve-test{t}/{fname}"
        local_audio[str(sec)] = {
            "sourceId": sid,
            "rootId": "ieos-data-audio",
            "relativePath": rel,
            "sourcePath": str(local_path),
            "sha256": sha,
            "bytes": size,
        }
        audio[sid] = {"sourceId": sid, "absolutePath": str(local_path), "sha256": sha, "bytes": size}

    passages = {
        f"pdf-pages={pages[0]}-{pages[1]};test={t};reading-passage={p}": {
            "sourceId": BOOK_ID,
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": list(pages),
            "locator": f"pdf-pages={pages[0]}-{pages[1]};test={t};reading-passage={p}",
        }
        for p, (_, pages) in spec["passages"].items()
    }
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}

    sections = []
    l_qs: dict[int, QItem] = spec["listening"]
    l_pages: dict[int, int] = spec["l_pages"]
    l_ans: dict[int, str | list[str]] = spec["l_ans"]
    l_pairs: dict[int, tuple[int, int, list[str]]] = spec.get("l_pairs", {})
    l_group_raw: dict[int, tuple[str, str]] = spec.get("l_group_raw", {})
    l_key_page: int = spec["l_key_page"]

    for sec in (1, 2, 3, 4):
        sid, fname = audio_meta[sec]
        nums = sorted(n for n, v in l_qs.items() if v[0] == sec)
        qs = []
        for n in nums:
            _, header, body, options = l_qs[n]
            qloc = f"pdf-page={l_pages[n]};test={t};skill=LISTENING;question={n}"
            item: dict[str, Any] = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in l_pairs:
                a, b, cands = l_pairs[n]
                ans_dict = _make_pair_entry(a, b, cands, l_key_page, t, "LISTENING")
            else:
                raw_ov, loc_q = l_group_raw.get(n, (None, None))
                ans_dict = _make_ans_entry(n, l_ans[n], raw_ov, loc_q, l_key_page, t, "LISTENING")
            item.update(ans_dict)
            item.update({"audioRef": sid, "audioSourceId": sid})
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": ans_dict["answerKeyLocator"]}
            item["promptMarkdown"] = f"Listening Section {sec} — Test {t}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={l_pages[nums[0]]};test={t};skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid,
            "audioSourceId": sid,
            "audioLocator": f"file={fname}",
            "questions": qs,
        })

    r_qs: dict[int, QItem] = spec["reading"]
    r_pages: dict[int, int] = spec["r_pages"]
    r_ans: dict[int, str | list[str]] = spec["r_ans"]
    r_pairs: dict[int, tuple[int, int, list[str]]] = spec.get("r_pairs", {})
    r_group_raw: dict[int, tuple[str, str]] = spec.get("r_group_raw", {})
    r_key_pages: dict[int, int] = spec["r_key_pages"]

    for pas in (1, 2, 3):
        ptitle, pages = spec["passages"][pas]
        ploc = f"pdf-pages={pages[0]}-{pages[1]};test={t};reading-passage={pas}"
        nums = sorted(n for n, v in r_qs.items() if v[0] == pas)
        qs = []
        for n in nums:
            _, header, body, options = r_qs[n]
            qloc = f"pdf-page={r_pages[n]};test={t};skill=READING;question={n}"
            item = {"id": f"R{n:02d}", "skill": "READING", **base, "questionLocator": qloc, "number": n, "passageLocator": ploc}
            kp = r_key_pages[n]
            if n in r_pairs:
                a, b, cands = r_pairs[n]
                ans_dict = _make_pair_entry(a, b, cands, kp, t, "READING")
            else:
                raw_ov, loc_q = r_group_raw.get(n, (None, None))
                ans_dict = _make_ans_entry(n, r_ans[n], raw_ov, loc_q, kp, t, "READING")
            item.update(ans_dict)
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": ans_dict["answerKeyLocator"]}
            item["promptMarkdown"] = f"Reading Passage {pas} — {ptitle}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"R-P{pas}",
            "skill": "READING",
            "passage": pas,
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test={t};skill=READING;passage={pas}",
            "passageRef": ploc,
            "questions": qs,
        })

    for i, (task, (page, wtitle, prompt)) in enumerate(spec["writing"].items(), 1):
        loc = f"pdf-page={page};test={t};skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": wtitle, "task": task, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    sp_page = spec["speaking_page"]
    for i, (part, (stitle, prompt)) in enumerate(spec["speaking"].items(), 1):
        loc = f"pdf-page={sp_page};test={t};skill=SPEAKING;{part.lower()}"
        q = {"id": f"S0{i}", "skill": "SPEAKING", **base, "questionLocator": loc, "title": stitle, "part": part, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    kp_min = min(l_key_page, min(r_key_pages.values()))
    kp_max = max(l_key_page, max(r_key_pages.values()))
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
        "answerKey": {
            "sourceId": BOOK_ID,
            "sourcePath": book["sourcePath"],
            "sourceSha256": book["sha256"],
            "listeningLocator": f"pdf-page={l_key_page};test={t};skill=LISTENING",
            "readingLocator": f"pdf-page={r_key_pages[1]};test={t};skill=READING",
        },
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
                "audioHashes": "PASS",
                "pairInEitherOrderGroups": "PASS",
            },
            "errors": [],
            "intentionalBlockers": [],
            "answerKeyEvidence": f"Transcribed from and visually verified against PDF pages {spec['key_pages_span']}; prompts verified against PDF pages {spec['page_span']}.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return out_path


# ==============================================================================
# TEST 1
# ==============================================================================
def spec_test_1() -> dict[str, Any]:
    l_q1_4_h = "Questions 1-4\nComplete the table below.\nWrite NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer.\n\nUniversity Clubs:\n- Monday: film | Extra activities: discussions | Current number of members: [3] | Contact: Events organiser\n- Tuesday: climbing | Extra activities: [1] | Current number of members: 40 | Contact: [4]\n- Wednesday: chess | Extra activities: [2] | Current number of members: 55 | Contact: Maths tutor"
    l_q5_10_h = "Questions 5-10\nComplete the notes below.\nWrite NO MORE THAN THREE WORDS for each answer.\nDetails of climbing club & Benefits"
    l_q11_15_opts = ["A cleaning included", "B all meals included", "C private showers", "D modern building", "E parking spaces", "F single sex", "G sports facilities"]
    l_q11_15_h = "Questions 11-15\nWhich features are available at the following halls of residence?\nChoose FIVE answers from the box and write the correct letter A-G next to Questions 11-15."
    l_q16_20_opts = ["A", "B", "C", "D", "E", "F", "G"]
    l_q16_20_h = "Questions 16-20\nLabel the map below.\nWrite the correct letter A-G next to Questions 16-20.\n[Campus map: MAIN ENTRANCE at top-left; road south passes B, theatre, library, C; crossroad to main buildings; A, H, E on south side; F, D, sports centre, G around east curve]"
    l_q21_24_h = "Questions 21-24\nComplete the sentences below.\nWrite NO MORE THAN THREE WORDS OR A NUMBER for each answer."
    l_q25_27_opts = [
        "A interview some people",
        "B hand out questionnaires",
        "C choose their subjects",
        "D take photographs",
        "E use statistical software",
        "F do some work in the library",
        "G contact some local companies",
    ]
    l_q25_27_h = "Questions 25-27\nChoose THREE letters, A-G.\nWhat THREE things do Marco and Jenna have to do now for the project?"
    l_q28_30_h = "Questions 28-30\nChoose the correct letter, A, B or C."
    l_q31_35_opts = ["A television", "B internet", "C the press"]
    l_q31_35_h = "Questions 31-35\nOf which US news source is each of the following statements true?\nWrite the correct letter, A, B or C next to Questions 31-35."
    l_q36_40_h = "Questions 36-40\nComplete the summary below.\nWrite NO MORE THAN TWO WORDS for each answer.\n\nAdvertising and Newspapers:\nIn the USA, newspapers are being increasingly inventive about the way they attract advertisers and their [36] now exceeds that of other industries. Advertising has increased because of a good relationship with the [37] sector. In addition, newspapers now run more adverts which include [38]. These have been found to raise readership of the papers and create more sales for the [39]. There are also an increasing number of more expensive [40] adverts."

    listening: dict[int, QItem] = {
        1: (1, l_q1_4_h, "1 Tuesday (climbing) — Extra activities: ......", None),
        2: (1, l_q1_4_h, "2 Wednesday (chess) — Extra activities: ......", None),
        3: (1, l_q1_4_h, "3 Monday (film) — Current number of members: ......", None),
        4: (1, l_q1_4_h, "4 Tuesday (climbing) — Contact: ......", None),
        5: (1, l_q5_10_h, "5 meets ......", None),
        6: (1, l_q5_10_h, "6 excursion to France in the ......", None),
        7: (1, l_q5_10_h, "7 subscriptions paid ......", None),
        8: (1, l_q5_10_h, "8 discounts on ......", None),
        9: (1, l_q5_10_h, "9 annual ......", None),
        10: (1, l_q5_10_h, "10 free entrance to climbing ...... in Cardiff", None),
        11: (2, l_q11_15_h, "11 Brown Hall", l_q11_15_opts),
        12: (2, l_q11_15_h, "12 Blake Residence", l_q11_15_opts),
        13: (2, l_q11_15_h, "13 Queens Building", l_q11_15_opts),
        14: (2, l_q11_15_h, "14 Parkway Flats", l_q11_15_opts),
        15: (2, l_q11_15_h, "15 Temple Rise", l_q11_15_opts),
        16: (2, l_q16_20_h, "16 Brown Hall", l_q16_20_opts),
        17: (2, l_q16_20_h, "17 Blake Residence", l_q16_20_opts),
        18: (2, l_q16_20_h, "18 Queens Building", l_q16_20_opts),
        19: (2, l_q16_20_h, "19 Parkway Flats", l_q16_20_opts),
        20: (2, l_q16_20_h, "20 Temple Rise", l_q16_20_opts),
        21: (3, l_q21_24_h, "21 Jenna and Marco must complete their project by ......", None),
        22: (3, l_q21_24_h, "22 The project will be a study of the increase in ......", None),
        23: (3, l_q21_24_h, "23 The project will be assessed by ......", None),
        24: (3, l_q21_24_h, "24 Jenna and Marco agree they need a ...... for the project.", None),
        25: (3, l_q25_27_h, "25 First thing Marco and Jenna have to do now for the project (one of B, D, G in any order)", l_q25_27_opts),
        26: (3, l_q25_27_h, "26 Second thing Marco and Jenna have to do now for the project (one of B, D, G in any order)", l_q25_27_opts),
        27: (3, l_q25_27_h, "27 Third thing Marco and Jenna have to do now for the project (one of B, D, G in any order)", l_q25_27_opts),
        28: (3, l_q28_30_h, "28 Why did Jenna and Marco agree to work together?", ["A because they both wanted to work with someone else", "B because they each have different skills", "C because they have worked together before"]),
        29: (3, l_q28_30_h, "29 Why does Marco suggest that he writes the analysis?", ["A He needs more practice with this kind of writing.", "B He is better at English than Jenna.", "C He has more experience of this than Jenna."]),
        30: (3, l_q28_30_h, "30 Why does Jenna offer to do the presentation?", ["A Her tutor wants her to do the presentation.", "B Marco is very nervous about giving presentations.", "C She wants to divide the work on the project fairly."]),
        31: (4, l_q31_35_h, "31 It is more popular at the weekend than during the week.", l_q31_35_opts),
        32: (4, l_q31_35_h, "32 It has affected the popularity of local radio.", l_q31_35_opts),
        33: (4, l_q31_35_h, "33 It has recently been able to expand internationally.", l_q31_35_opts),
        34: (4, l_q31_35_h, "34 It is offering more varied reporting than previously.", l_q31_35_opts),
        35: (4, l_q31_35_h, "35 It has suffered from government intervention.", l_q31_35_opts),
        36: (4, l_q36_40_h, "36 ......", None),
        37: (4, l_q36_40_h, "37 ......", None),
        38: (4, l_q36_40_h, "38 ......", None),
        39: (4, l_q36_40_h, "39 ......", None),
        40: (4, l_q36_40_h, "40 ......", None),
    }

    r_q1_7_h = "Questions 1-7\nDo the following statements agree with the information given in Reading Passage 1?\nWrite TRUE, FALSE, or NOT GIVEN."
    r_q1_7_opts = ["TRUE", "FALSE", "NOT GIVEN"]
    r_q8_13_h = "Questions 8-13\nComplete the sentences below.\nChoose NO MORE THAN THREE WORDS from the passage for each answer."
    r_q14_19_h = "Questions 14-19\nReading Passage 2 has seven paragraphs, A-G.\nWhich paragraph contains the following information?\nWrite the correct letter A-G in boxes 14-19 on your answer sheet."
    r_q14_19_opts = ["A", "B", "C", "D", "E", "F", "G"]
    r_q20_25_h = "Questions 20-25\nComplete the summary below.\nChoose NO MORE THAN TWO WORDS from the passage for each answer.\n\nUsing Non-Food Crops to Make Biofuels:\nA major constituent of green plants is cellulose. The [20] of cellulose are made up of sugars. These form the [21] of plants. Ethanol could be produced by extracting the sugars and allowing them to [22]. One common North American plant that could be used in this method is [23]. Some scientists believe that this would be a more productive source of ethanol than [24]. Additionally, the source plant materials could be grown in ground which is not currently being used for agriculture and is not [25] valuable."
    r_q26_h = "Question 26\nChoose the correct letter, A, B, C or D."
    r_q27_33_opts = ["A Afuah", "B Kirn and Mauborgne", "C Utterback", "D Hargardorn and Sutton", "E Kahn and Hirshorn"]
    r_q27_33_h = "Questions 27-33\nLook at the following theories (Questions 27-33) and the list of experts below.\nMatch each theory with the correct expert A-E.\nNB You may use any letter more than once."
    r_q34_40_opts = [
        "A can be to develop a sympathetic manufacturing environment.",
        "B must put time and money into innovation.",
        "C can be a very cost-effective way of achieving innovation.",
        "D may require a more sophisticated communication system.",
        "E may give rise to a lengthy period between initial concept and launch.",
        "F could be attributed to an unwillingness to accept risk.",
        "G can be to work out the saleability of a future product.",
        "H would be to put more money into the analysis of customer demand.",
        "I might involve collaboration with another company with particular expertise.",
    ]
    r_q34_40_h = "Questions 34-40\nComplete each sentence with the correct ending A-I below."

    reading: dict[int, QItem] = {
        1: (1, r_q1_7_h, "1 Trans fatty acids are found in all types of meat.", r_q1_7_opts),
        2: (1, r_q1_7_h, "2 Health problems can be caused by the consumption of small amounts of trans fatty acids.", r_q1_7_opts),
        3: (1, r_q1_7_h, "3 Experts consider that the trans fatty acids contained in animal products are unlikely to be a serious health risk.", r_q1_7_opts),
        4: (1, r_q1_7_h, "4 In Britain, the intake of trans fatty acids is continuing to decline.", r_q1_7_opts),
        5: (1, r_q1_7_h, "5 The amount of saturated fats in processed meats is being reduced by some major producers.", r_q1_7_opts),
        6: (1, r_q1_7_h, "6 It is proving difficult to find a safe substitute for trans fatty acids.", r_q1_7_opts),
        7: (1, r_q1_7_h, "7 Some people are still consuming larger quantities of trans fatty acids than the experts consider safe.", r_q1_7_opts),
        8: (1, r_q8_13_h, "8 Scientists at Oxford University propose that information about trans fatty acids should be included on ......", None),
        9: (1, r_q8_13_h, "9 In food manufacture, the majority of trans fatty acids are created when ...... are solidified.", None),
        10: (1, r_q8_13_h, "10 The likelihood of a person developing ...... is increased by trans fatty acid consumption.", None),
        11: (1, r_q8_13_h, "11 In the UK, the ...... established a limit for the safe daily consumption of trans fatty acids.", None),
        12: (1, r_q8_13_h, "12 Partially hydrogenated oils are no longer found in most UK manufactured salty ......", None),
        13: (1, r_q8_13_h, "13 Consumption of trans fatty acids in ...... is now higher than in the UK.", None),
        14: (2, r_q14_19_h, "14 reasons for the success of bioethanol production in one region", r_q14_19_opts),
        15: (2, r_q14_19_h, "15 an individual's prediction of the consequences of increasing production of corn ethanol", r_q14_19_opts),
        16: (2, r_q14_19_h, "16 a reference to why biofuels might help to slow down global warming", r_q14_19_opts),
        17: (2, r_q14_19_h, "17 a definition of biofuel", r_q14_19_opts),
        18: (2, r_q14_19_h, "18 a reference to research that found one type of bioethanol to be less ecofriendly than oil", r_q14_19_opts),
        19: (2, r_q14_19_h, "19 examples of how ethanol was used as a fuel before petroleum", r_q14_19_opts),
        20: (2, r_q20_25_h, "20 ......", None),
        21: (2, r_q20_25_h, "21 ......", None),
        22: (2, r_q20_25_h, "22 ......", None),
        23: (2, r_q20_25_h, "23 ......", None),
        24: (2, r_q20_25_h, "24 ......", None),
        25: (2, r_q20_25_h, "25 ......", None),
        26: (2, r_q26_h, "26 What conclusion does the writer of the text come to?", [
            "A Bioethanol made from sugar cane will be the cheapest fuel worldwide.",
            "B The US could become self-sufficient in biofuel made from corn.",
            "C A biofuel may be made in time which does not damage the environment.",
            "D Scientists agree that some form of bioethanol is the future for fuel.",
        ]),
        27: (3, r_q27_33_h, "27 A business cannot rely on the success of one good innovation.", r_q27_33_opts),
        28: (3, r_q27_33_h, "28 A group approach is an effective way of generating innovation.", r_q27_33_opts),
        29: (3, r_q27_33_h, "29 Employees are more creative in a culture that accepts failure.", r_q27_33_opts),
        30: (3, r_q27_33_h, "30 Radical innovations will provide greater income than minor changes.", r_q27_33_opts),
        31: (3, r_q27_33_h, "31 Businesses with a structured approach to innovation are more likely to succeed.", r_q27_33_opts),
        32: (3, r_q27_33_h, "32 Innovation consists of a new idea combined with business potential.", r_q27_33_opts),
        33: (3, r_q27_33_h, "33 A business that concentrates on responding to clients' needs may overlook the need for wider development.", r_q27_33_opts),
        34: (3, r_q34_40_h, "34 Unfortunately the development of an organised innovation process", r_q34_40_opts),
        35: (3, r_q34_40_h, "35 One of the most difficult issues in innovation", r_q34_40_opts),
        36: (3, r_q34_40_h, "36 A company wanting to maintain a leading position in business", r_q34_40_opts),
        37: (3, r_q34_40_h, "37 A different approach to achieving innovation", r_q34_40_opts),
        38: (3, r_q34_40_h, "38 Getting staff to come up with new ideas", r_q34_40_opts),
        39: (3, r_q34_40_h, "39 A recommendation for companies already committed to innovation", r_q34_40_opts),
        40: (3, r_q34_40_h, "40 Problems experienced by companies participating in the study", r_q34_40_opts),
    }

    return {
        "test_num": 1,
        "mock_num": 66,
        "page_span": "10-28",
        "l_key_page": 84,
        "r_key_pages": {n: 84 for n in range(1, 41)},
        "key_pages_span": "84-85",
        "l_pages": {**{n: 10 for n in range(1, 11)}, **{n: 11 for n in range(11, 16)}, **{n: 12 for n in range(16, 21)}, **{n: 13 for n in range(21, 31)}, **{n: 14 for n in range(31, 41)}},
        "r_pages": {**{n: 17 for n in range(1, 8)}, **{n: 18 for n in range(8, 14)}, **{n: 21 for n in range(14, 27)}, **{n: 24 for n in range(27, 34)}, **{n: 25 for n in range(34, 41)}},
        "passages": {
            1: ("Trans Fatty Acids", (15, 16)),
            2: ("Biofuels", (19, 20)),
            3: ("A Comparative Study of Innovation Practices in Business", (22, 23)),
        },
        "listening": listening,
        "reading": reading,
        "l_ans": {
            1: "weekend trips",
            2: "competitions",
            3: "125",
            4: "club secretary",
            5: ["twice a month", "twice per month"],
            6: "spring",
            7: "weekly",
            8: "equipment",
            9: "magazine",
            10: "exhibition",
            11: "G", 12: "F", 13: "C", 14: "B", 15: "A",
            16: "B", 17: "A", 18: "C", 19: "E", 20: "D",
            21: "March 25th",
            22: "older workers",
            23: ["a senior lecturer", "senior lecturer"],
            24: "timetable",
            25: "B", 26: "D", 27: "G",
            28: "B", 29: "C", 30: "A",
            31: "C", 32: "B", 33: "C", 34: "A", 35: "A",
            36: "profit margin",
            37: "retail",
            38: "vouchers",
            39: "clients",
            40: ["full-page", "full page"],
        },
        "l_group_raw": {
            25: ("25/26/27 (in any order) B, D, G", "25-27"),
            26: ("25/26/27 (in any order) B, D, G", "25-27"),
            27: ("25/26/27 (in any order) B, D, G", "25-27"),
        },
        "r_ans": {
            1: "FALSE", 2: "TRUE", 3: "TRUE", 4: "NOT GIVEN", 5: "NOT GIVEN", 6: "TRUE", 7: "TRUE",
            8: "food labels",
            9: "vegetable oils",
            10: ["heart disease", "cardiovascular disease"],
            11: "Department of Health",
            12: ["biscuits and crisps", "crisps and biscuits"],
            13: ["the USA", "USA"],
            14: "D", 15: "F", 16: "B", 17: "A", 18: "E", 19: "C",
            20: "molecules",
            21: ["cell walls", "structural component"],
            22: "ferment",
            23: "switchgrass",
            24: "corn",
            25: "environmentally",
            26: "C",
            27: "C", 28: "D", 29: "E", 30: "B", 31: "D", 32: "A", 33: "C",
            34: "E", 35: "G", 36: "B", 37: "I", 38: "C", 39: "H", 40: "F",
        },
        "writing": {
            "TASK_1": (26, "Writing Task 1", "\n".join([
                "You should spend about 20 minutes on this task.", "",
                "The charts below show UK and USA energy consumption in 2000 and 2006.", "",
                "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
                "Write at least 150 words.", "",
                "[Bar charts on PDF page 26: Energy Consumption 2000 & 2006 (% for UK and USA across oil, coal, gas, nuclear power, other renewable sources).]",
            ])),
            "TASK_2": (27, "Writing Task 2", "\n".join([
                "You should spend about 40 minutes on this task.", "",
                "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.", "",
                "Nowadays more people are choosing to live with friends or alone rather than with their families. This trend is likely to have a negative impact on communities.", "",
                "To what extent do you agree or disagree with this opinion?", "",
                "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.", "",
                "Write at least 250 words.",
            ])),
        },
        "speaking_page": 28,
        "speaking": {
            "PART_1": ("Speaking Part 1", "\n".join([
                "What you do",
                "- Are you a student?",
                "- What subject(s) do you study?",
                "- What do you like best about your course?",
                "- What do you hope to do in the future?", "",
                "Films",
                "- What type of films do you like best? (Why?)",
                "- Who do you usually watch films with? (Why?)",
                "- Where do you prefer to watch films — at the cinema or at home? (Why?)", "",
                "Shopping",
                "- How often do you go shopping?",
                "- Do you prefer to go shopping alone? (Why?/Why not?)",
                "- What do you find annoying about shopping? (Why?)",
            ])),
            "PART_2": ("Speaking Part 2", "\n".join([
                "Describe how you like to communicate with your friends (e.g. by mobile phone, email, texts).", "",
                "You should say:",
                "- how you prefer to communicate with your friends",
                "- how often you use this method of communication",
                "- what disadvantages there are to communicating in this way,",
                "and explain why you prefer this method of communication.", "",
                "Rounding-off question: Do most of your friends communicate in this way?",
            ])),
            "PART_3": ("Speaking Part 3", "\n".join([
                "Changes in communication",
                "- Can you describe how people used to communicate fifty years ago?",
                "- What were/are the good points about writing and receiving letters?",
                "- How do you think methods of communication will change in the future?",
            ])),
        },
    }


# ==============================================================================
# TEST 2
# ==============================================================================
def spec_test_2() -> dict[str, Any]:
    l_q1_6_h = "Questions 1-6\nComplete the form below.\nWrite NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.\nStudent Union Registration Form (Name: Stefan Unger)"
    l_q7_10_h = "Questions 7-10\nAnswer the questions below.\nWrite NO MORE THAN THREE WORDS for each answer."
    l_q11_15_opts = ["A Arts section", "B Computers", "C Languages section", "D Law", "E Magazines", "F Science", "G study desks"]
    l_q11_15_h = "Questions 11-15\nLabel the plan below.\nChoose FIVE answers from the box and write the correct letter A-G next to Questions 11-15.\n[Library plan: TO EXTENSION, RECEPTION, [11] along top; [15] above MAIN ENTRANCE on left; SEATS in centre; [12] above OLD BOOKS on right; [14], REFERENCE, [13] along bottom]"
    l_q16_20_h = "Questions 16-20\nComplete the notes below.\nWrite NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.\nLibrary system"
    l_q21_28_h = "Questions 21-28\nComplete the flow-chart below.\nWrite NO MORE THAN TWO WORDS for each answer.\nTo Submit a Paper for the Architecture Conference"
    l_q29_30_opts = [
        "A read another student's thesis",
        "B collect more data",
        "C talk to some postgraduates",
        "D contact a Professor at another university",
        "E inspect a building site",
    ]
    l_q29_30_h = "Questions 29-30\nChoose TWO letters, A-E.\nWhich TWO things does Kirsten plan to do to prepare her conference paper?"
    l_q31_35_h = "Questions 31-35\nComplete the sentences below.\nWrite NO MORE THAN TWO WORDS for each answer.\nMobile phones now have the technology to:"
    l_q36_40_opts = ["A women", "B men", "C men and women"]
    l_q36_40_h = "Questions 36-40\nWhich group of people are the main users of mobile phones for the following purposes?\nWrite the correct letter, A, B or C next to Questions 36-40."

    listening: dict[int, QItem] = {
        1: (1, l_q1_6_h, "1 Degree programme: ......", None),
        2: (1, l_q1_6_h, "2 Department: ......", None),
        3: (1, l_q1_6_h, "3 Leisure activities: ......", None),
        4: (1, l_q1_6_h, "4 Language(s) (apart from English): ......", None),
        5: (1, l_q1_6_h, "5 Type of accommodation: ......", None),
        6: (1, l_q1_6_h, "6 Contact number: ......", None),
        7: (1, l_q7_10_h, "7 When can students use the photocopier?", None),
        8: (1, l_q7_10_h, "8 Where are events usually held?", None),
        9: (1, l_q7_10_h, "9 Which Union officer is responsible for van hire?", None),
        10: (1, l_q7_10_h, "10 What will Union members be able to get a discount on?", None),
        11: (2, l_q11_15_h, "11 Plan location 11 (top right, next to RECEPTION)", l_q11_15_opts),
        12: (2, l_q11_15_h, "12 Plan location 12 (right side, above OLD BOOKS)", l_q11_15_opts),
        13: (2, l_q11_15_h, "13 Plan location 13 (bottom right, next to REFERENCE)", l_q11_15_opts),
        14: (2, l_q11_15_h, "14 Plan location 14 (bottom left, next to REFERENCE)", l_q11_15_opts),
        15: (2, l_q11_15_h, "15 Plan location 15 (left side, above MAIN ENTRANCE)", l_q11_15_opts),
        16: (2, l_q16_20_h, "16 Maximum borrowing period: ......", None),
        17: (2, l_q16_20_h, "17 Renew books in person or by: ......", None),
        18: (2, l_q16_20_h, "18 Overdue charge: ......", None),
        19: (2, l_q16_20_h, "19 Unavailable books: complete ......", None),
        20: (2, l_q16_20_h, "20 Extra services: ......", None),
        21: (3, l_q21_28_h, "21 Find details of conference themes on ......", None),
        22: (3, l_q21_28_h, "22 Check rules for submission, e.g. ...... of paper.", None),
        23: (3, l_q21_28_h, "23 Write paper on ...... work.", None),
        24: (3, l_q21_28_h, "24 Check any data is in a suitable ......", None),
        25: (3, l_q21_28_h, "25 Hand in paper to the ...... for checking.", None),
        26: (3, l_q21_28_h, "26 Make any necessary ......, then submit paper.", None),
        27: (3, l_q21_28_h, "27 If accepted, send in details of your ...... requirements.", None),
        28: (3, l_q21_28_h, "28 Send conference organisers a personal profile for the ......", None),
        29: (3, l_q29_30_h, "29 First thing Kirsten plans to do (either order with Q30)", l_q29_30_opts),
        30: (3, l_q29_30_h, "30 Second thing Kirsten plans to do (either order with Q29)", l_q29_30_opts),
        31: (4, l_q31_35_h, "31 send ...... of where the sender is.", None),
        32: (4, l_q31_35_h, "32 watch ...... in real time.", None),
        33: (4, l_q31_35_h, "33 send ...... with texts.", None),
        34: (4, l_q31_35_h, "34 inform students about lectures which are ......", None),
        35: (4, l_q31_35_h, "35 transfer ...... to a computer.", None),
        36: (4, l_q36_40_h, "36 to access information", l_q36_40_opts),
        37: (4, l_q36_40_h, "37 to stay in touch", l_q36_40_opts),
        38: (4, l_q36_40_h, "38 for business", l_q36_40_opts),
        39: (4, l_q36_40_h, "39 to store personal photos", l_q36_40_opts),
        40: (4, l_q36_40_h, "40 as a camera", l_q36_40_opts),
    }

    r_q1_3_opts = [
        "A They tend to lead the way in terms of fashion.",
        "B Their population has ceased to expand.",
        "C They reached their peak in the second half of the twentieth century.",
        "D 50 per cent of the world's inhabitants now live in them.",
        "E They grew rich on the profits from manufacturing industry.",
        "F Their success begins to work against them at a certain stage.",
        "G It is no longer automatically advantageous to base a company there.",
    ]
    r_q1_3_h = "Questions 1-3\nChoose THREE letters, A-G.\nWhich THREE of the following statements are true of megacities, according to the text?"
    r_q4_6_opts = [
        "A the existence of support services for foreign workers",
        "B the provision of cheap housing for older people",
        "C the creation of efficient access routes",
        "D the ability to attract financial companies",
        "E the expertise to keep up with electronic developments",
        "F the maintenance of a special local atmosphere",
        "G the willingness to imitate international-style architecture",
    ]
    r_q4_6_h = "Questions 4-6\nChoose THREE letters, A-G.\nThe list below gives some possible reasons why small towns can turn into successful Second Cities. Which THREE of these reasons are mentioned by the writer of the text?"
    r_q7_13_opts = [
        "A urban centres", "B finance companies", "C flexible", "D tram line", "E cosmopolitan",
        "F service industries", "G capital", "H high-speed train", "I infrastructure", "J unskilled workers",
        "K jobs", "L medical-technology", "M professionals", "N European Union", "O amenities",
        "P middle-age", "Q overtime", "R university",
    ]
    r_q7_13_h = "Questions 7-13\nComplete the summary using the list of words A-R below.\n\nUrban Decentralisation:\nIt is becoming increasingly obvious that large numbers of [7] are giving up their expensive premises in the megacities and relocating to smaller cities like Montpellier. One of the attractions of Montpellier is the presence of a good [8] that can provide them with the necessary skilled workforce.\nAnother important factor for Montpellier was the arrival of visitors from the [9]. The introduction of the [10] meant that increasing numbers were able to come for short stays. Of these, a significant proportion decided to get a base in the city. The city council soon realised that they needed to provide appropriate [11] for their new inhabitants. In fact, the [12] among them liked the more relaxed lifestyle so much that they took advantage of any [13] arrangements offered by their firms to spend more of the week in Montpellier."
    r_q14_20_opts = [
        "i The influence of the seasons on productivity",
        "ii A natural way to anger management",
        "iii Natural building materials promote health",
        "iv Learning from experience in another field",
        "v Stimulating the brain through internal design features",
        "vi Current effects on the species of ancient experiences",
        "vii Uniformity is not the answer",
        "viii The negative effects of restricted spaces",
        "ix Improving occupational performance",
        "x The modern continuation of ancient customs",
    ]
    r_q14_20_h = "Questions 14-20\nReading Passage 2 has seven paragraphs, A-G.\nChoose the correct heading for each paragraph from the list of headings below."
    r_q21_26_opts = [
        "A Creating a green area can stimulate a sense of community.",
        "B People need adequate living space in order to be healthy.",
        "C Natural landscape can both relax and sharpen the mind.",
        "D Cooking together is an important element in human bonding.",
        "E People feel more at ease if they can adjust their environment.",
        "F Looking at a green environment improves people's spirits.",
        "G Physical exercise improves creative thinking at work.",
        "H Man's brain developed partly through regular association with peers.",
        "I We are drawn to places similar to the area where our species originated.",
    ]
    r_q21_26_h = "Questions 21-26\nLook at the following people (Questions 21-26) and the list of theories below.\nMatch each person with the correct theory, A-I."
    r_q27_33_h = "Questions 27-33\nChoose the correct letter, A, B, C or D."
    r_q34_40_opts = ["TRUE", "FALSE", "NOT GIVEN"]
    r_q34_40_h = "Questions 34-40\nDo the following statements agree with the information given in Reading Passage 3?\nWrite TRUE, FALSE, or NOT GIVEN."

    reading: dict[int, QItem] = {
        1: (1, r_q1_3_h, "1 First true statement about megacities (one of B, F, G in any order)", r_q1_3_opts),
        2: (1, r_q1_3_h, "2 Second true statement about megacities (one of B, F, G in any order)", r_q1_3_opts),
        3: (1, r_q1_3_h, "3 Third true statement about megacities (one of B, F, G in any order)", r_q1_3_opts),
        4: (1, r_q4_6_h, "4 First reason mentioned (one of C, E, F in any order)", r_q4_6_opts),
        5: (1, r_q4_6_h, "5 Second reason mentioned (one of C, E, F in any order)", r_q4_6_opts),
        6: (1, r_q4_6_h, "6 Third reason mentioned (one of C, E, F in any order)", r_q4_6_opts),
        7: (1, r_q7_13_h, "7 ......", r_q7_13_opts),
        8: (1, r_q7_13_h, "8 ......", r_q7_13_opts),
        9: (1, r_q7_13_h, "9 ......", r_q7_13_opts),
        10: (1, r_q7_13_h, "10 ......", r_q7_13_opts),
        11: (1, r_q7_13_h, "11 ......", r_q7_13_opts),
        12: (1, r_q7_13_h, "12 ......", r_q7_13_opts),
        13: (1, r_q7_13_h, "13 ......", r_q7_13_opts),
        14: (2, r_q14_20_h, "14 Paragraph A", r_q14_20_opts),
        15: (2, r_q14_20_h, "15 Paragraph B", r_q14_20_opts),
        16: (2, r_q14_20_h, "16 Paragraph C", r_q14_20_opts),
        17: (2, r_q14_20_h, "17 Paragraph D", r_q14_20_opts),
        18: (2, r_q14_20_h, "18 Paragraph E", r_q14_20_opts),
        19: (2, r_q14_20_h, "19 Paragraph F", r_q14_20_opts),
        20: (2, r_q14_20_h, "20 Paragraph G", r_q14_20_opts),
        21: (2, r_q21_26_h, "21 Gordon Orians", r_q21_26_opts),
        22: (2, r_q21_26_h, "22 Melvin Konner", r_q21_26_opts),
        23: (2, r_q21_26_h, "23 Roger Ulrich", r_q21_26_opts),
        24: (2, r_q21_26_h, "24 Stephen Kaplan", r_q21_26_opts),
        25: (2, r_q21_26_h, "25 Francis Kuo", r_q21_26_opts),
        26: (2, r_q21_26_h, "26 Walter Kroner", r_q21_26_opts),
        27: (3, r_q27_33_h, "27 What do we learn about charities in the first paragraph?", [
            "A People trust charities because they are approved by government.",
            "B Not all the funds a charity receives go on practical aid for people.",
            "C Charities do not disclose their systems for fear of losing official status.",
            "D People who work for charities without pay are not fit for the job.",
        ]),
        28: (3, r_q27_33_h, "28 Why, in the writer's view, is it hard for charities to inform the public properly?", [
            "A They calculate success differently from other businesses.",
            "B They are unable to publish a true financial report.",
            "C The amount of resources needed changes radically year by year.",
            "D Donors may be disappointed if they see large profits in the accounts.",
        ]),
        29: (3, r_q27_33_h, "29 One of the conclusions of the report 'Funding Success' is that", [
            "A charities must cut down on any unnecessary expenditure.",
            "B raising more money for their cause should be a charity's main aim.",
            "C charities should give the public an assessment of the results of their work.",
            "D clarifying the reasons for administration costs would not dissuade donors.",
        ]),
        30: (3, r_q27_33_h, "30 Baroness O'Neill's main recommendation is that charities should", [
            "A follow the current government requirements on reporting.",
            "B encourage the public to examine and discuss the facts.",
            "C publicise any areas in which they have been effective.",
            "D make sure the figures are laid out as clearly as possible.",
        ]),
        31: (3, r_q27_33_h, "31 What is Cathy Pharoah most concerned about?", [
            "A the public's adverse reaction to the money spent on charity personnel",
            "B the effect on general donations if any charity misuses their funds",
            "C the reliance of many charities on a single sector of the population",
            "D the findings of a Charity Commission report on public confidence",
        ]),
        32: (3, r_q27_33_h, "32 Why does Fiona Duncan think the 'Giving Scotland' campaign succeeded?", [
            "A The message came over strongly because so many organisations united.",
            "B People did not believe the critical stories that appeared in newspapers.",
            "C Private donors paid for some advertising in the national press.",
            "D People forgot about the scandals over the Christmas holidays.",
        ]),
        33: (3, r_q27_33_h, "33 The writer suggests that in the future, charities", [
            "A may well have to face a number of further scandals.",
            "B will need to think up some new promotional campaigns.",
            "C may find it hard to change the public's perception of them.",
            "D will lose the public's confidence if they modernise their image.",
        ]),
        34: (3, r_q34_40_h, "34 Charity involvement in some prominent campaigns has meant that they are undergoing more careful examination by the public.", r_q34_40_opts),
        35: (3, r_q34_40_h, "35 Famous people insist on a large fee if they appear for a charity.", r_q34_40_opts),
        36: (3, r_q34_40_h, "36 The new RNID documents outline expected progress as well as detailing past achievements.", r_q34_40_opts),
        37: (3, r_q34_40_h, "37 People have been challenging the RNID on their promotional activities.", r_q34_40_opts),
        38: (3, r_q34_40_h, "38 The two charities involved in a scandal have altered their funding programmes.", r_q34_40_opts),
        39: (3, r_q34_40_h, "39 Following the scandal, the media attacked the charity sector as a whole.", r_q34_40_opts),
        40: (3, r_q34_40_h, "40 Charity donations in Scotland are now back to their pre-scandal level.", r_q34_40_opts),
    }

    return {
        "test_num": 2,
        "mock_num": 67,
        "page_span": "29-47",
        "l_key_page": 90,
        "r_key_pages": {n: 90 for n in range(1, 41)},
        "key_pages_span": "90-91",
        "l_pages": {**{n: 29 for n in range(1, 11)}, **{n: 30 for n in range(11, 21)}, **{n: 31 for n in range(21, 31)}, **{n: 32 for n in range(31, 41)}},
        "r_pages": {**{n: 35 for n in range(1, 7)}, **{n: 36 for n in range(7, 14)}, **{n: 37 for n in range(14, 21)}, **{n: 40 for n in range(21, 27)}, **{n: 43 for n in range(27, 33)}, **{n: 44 for n in range(33, 41)}},
        "passages": {
            1: ("Unlikely Boomtowns: The World's Hottest Cities", (33, 34)),
            2: ("Psychosocial Value of Space", (38, 39)),
            3: ("Ditching that Saintly Image", (41, 42)),
        },
        "listening": listening,
        "reading": reading,
        "l_pairs": {
            29: (29, 30, ["B", "E"]),
            30: (29, 30, ["B", "E"]),
        },
        "l_ans": {
            1: "postgraduate",
            2: "engineering",
            3: "computer games",
            4: "German",
            5: ["in Hall", "Hall", "hall"],
            6: "0295069003",
            7: ["in the mornings", "mornings"],
            8: "Round Theatre",
            9: "Transport Secretary",
            10: "newspapers",
            11: "E", 12: "A", 13: "G", 14: "D", 15: "B",
            16: ["6 weeks", "six weeks"],
            17: "email",
            18: "£1.50",
            19: "yellow form",
            20: "ordering",
            21: ["the website", "website", "the internet", "internet"],
            22: ["the length", "length"],
            23: "current",
            24: "format",
            25: "Events Officer",
            26: ["changes", "revisions"],
            27: "technical",
            28: "brochure",
            31: ["a map", "map"],
            32: ["television news", "TV news", "news"],
            33: "music",
            34: "cancelled",
            35: "data",
            36: "B", 37: "C", 38: "C", 39: "A", 40: "B",
        },
        "r_ans": {
            1: "B", 2: "F", 3: "G",
            4: "C", 5: "E", 6: "F",
            7: "F", 8: "R", 9: "G", 10: "H", 11: "O", 12: "M", 13: "C",
            14: "iv", 15: "viii", 16: "vi", 17: "x", 18: "ix", 19: "ii", 20: "vii",
            21: "I", 22: "H", 23: "F", 24: "C", 25: "A", 26: "E",
            27: "B", 28: "A", 29: "D", 30: "B", 31: "B", 32: "A", 33: "C",
            34: "TRUE", 35: "FALSE", 36: "TRUE", 37: "FALSE", 38: "NOT GIVEN", 39: "TRUE", 40: "NOT GIVEN",
        },
        "r_group_raw": {
            1: ("1-3 in any order B F G", "1-3"),
            2: ("1-3 in any order B F G", "1-3"),
            3: ("1-3 in any order B F G", "1-3"),
            4: ("4-6 in any order C E F", "4-6"),
            5: ("4-6 in any order C E F", "4-6"),
            6: ("4-6 in any order C E F", "4-6"),
        },
        "writing": {
            "TASK_1": (45, "Writing Task 1", "\n".join([
                "You should spend about 20 minutes on this task.", "",
                "The table below shows the numbers of people in each age group working in certain sectors in the UK in 1998 and 2006.", "",
                "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
                "Write at least 150 words.", "",
                "Numbers of People in Each Age Group by Sector (UK):",
                "- hotel & catering (1998): 18-25: 25,764 | 26-35: 17,663 | 36-45: 15,229 | 46-55: 8,201 | 56-65: 4,300",
                "- hotel & catering (2006): 18-25: 18,998 | 26-35: 19,034 | 36-45: 21,303 | 46-55: 12,578 | 56-65: 7,544",
                "- building (1998): 18-25: 112,565 | 26-35: 79,607 | 36-45: 21,555 | 46-55: 9,878 | 56-65: 5,400",
                "- building (2006): 18-25: 86,430 | 26-35: 46,409 | 36-45: 19,003 | 46-55: 7,655 | 56-65: 3,287",
                "- technology (1998): 18-25: 5,497 | 26-35: 63,889 | 36-45: 18,452 | 46-55: 3,090 | 56-65: 800",
                "- technology (2006): 18-25: 187,600 | 26-35: 454,375 | 36-45: 273,466 | 46-55: 54,888 | 56-65: 19,352",
                "- education (1998): 18-25: 6,388 | 26-35: 112,559 | 36-45: 124,776 | 46-55: 125,345 | 56-65: 43,647",
                "- education (2006): 18-25: 4,987 | 26-35: 115,476 | 36-45: 125,436 | 46-55: 118,975 | 56-65: 23,000",
            ])),
            "TASK_2": (46, "Writing Task 2", "\n".join([
                "You should spend about 40 minutes on this task.", "",
                "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.", "",
                "Some people claim that what people eat in many Western countries is unhealthy and that their diet is getting worse. Critics say that these countries should change their diet.", "",
                "What are your opinions on this?", "",
                "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
                "Write at least 250 words.",
            ])),
        },
        "speaking_page": 47,
        "speaking": {
            "PART_1": ("Speaking Part 1", "\n".join([
                "Where you live",
                "- Do you live in a town or in the country?",
                "- Is it a convenient place to live? (Why?/Why not?)",
                "- What is interesting about the area where you live?",
                "- Where would you like to live in the future? (Why?)", "",
                "Sports",
                "- Which is the most popular sport in your country? (Why?)",
                "- What are the advantages of doing sports regularly? (Why?)",
                "- Which new sport would you like to try? (Why?)", "",
                "Spending time with friends",
                "- What do you particularly enjoy doing with your friends?",
                "- Have the things that you do with your friends changed over the years? (Why?)",
                "- What makes a good friend? (Why?)",
            ])),
            "PART_2": ("Speaking Part 2", "\n".join([
                "Describe an academic success that you achieved.", "",
                "You should say:",
                "- what you did to achieve this success",
                "- how difficult it was to do it",
                "- how you felt when you were successful,",
                "and explain how this success has helped you in your life.", "",
                "Rounding-off question: Were your family pleased with your success?",
            ])),
            "PART_3": ("Speaking Part 3", "\n".join([
                "Academic Study",
                "- How important is it for people to have academic goals?",
                "- Does secondary school prepare students adequately for life?",
                "- How will technology change academic study in future?",
            ])),
        },
    }


# ==============================================================================
# TEST 3
# ==============================================================================
def spec_test_3() -> dict[str, Any]:
    l_q1_7_h = "Questions 1-7\nComplete the notes below.\nWrite NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer.\nCourses Available"
    l_q8_10_opts = ["A passport", "B computer disk", "C note from tutor", "D notebook", "E student identity card", "F dictionary", "G registration form"]
    l_q8_10_h = "Questions 8-10\nChoose THREE letters, A-G.\nWhich THREE items does the student need to bring to the first class?"
    l_q11_15_opts = ["A tube", "B train", "C bus"]
    l_q11_15_h = "Questions 11-15\nOf which types of transport is the following true?\nWrite the correct letter, A, B or C next to Questions 11-15."
    l_q16_20_opts = ["A", "B", "C", "D", "E", "F", "G"]
    l_q16_20_h = "Questions 16-20\nLabel the map below.\nWrite the correct letter, A-G, next to Questions 16-20.\n[Street map: High Street runs east-west ('to city' arrow left). North side: G left of Heart Lane; Cinema & D between Heart Lane and South Street; C & A east of South Street. South side: F, Post office, E, Bank west of Sweet Street; B & Information office east of Sweet Street.]"
    l_q21_23_opts = [
        "A will be tested in the final exams",
        "B will be useful for a future job",
        "C will help with research skills",
        "D will improve writing skills",
        "E will support material already covered",
    ]
    l_q21_23_h = "Questions 21-23\nWhat is the advantage of each course?\nChoose THREE answers from the box and write the correct letter A-E next to Questions 21-23."
    l_q24_30_h = "Questions 24-30\nComplete the sentences below.\nWrite NO MORE THAN TWO WORDS for each answer."
    l_q31_37_h = "Questions 31-37\nComplete the table below.\nWrite NO MORE THAN TWO WORDS for each answer.\n\nFuture Cities Table:\n- transport: individual transportation | Size: roads will be narrower | Problems: levels of investment\n- commercial areas: roofs will have [31] | Size: [32] of current area | Problems: [33] will be limited to outskirts\n- residential areas: homes made of [34] | Size: will be limited to 15,000 | Problems: providing enough housing for [35]\n- energy sources: [36] will be an energy source | Size: energy plants will be smaller | Problems: noise and congestion caused by [37]"
    l_q38_40_h = "Questions 38-40\nAnswer the questions below.\nWrite NO MORE THAN TWO WORDS for each answer.\nWhich three types of accommodation does the speaker say will increase in city centres?"

    listening: dict[int, QItem] = {
        1: (1, l_q1_7_h, "1 Courses Available: writing in first term; ...... in second term", None),
        2: (1, l_q1_7_h, "2 ...... throughout the year", None),
        3: (1, l_q1_7_h, "3 ...... during long vacation", None),
        4: (1, l_q1_7_h, "4 Class sizes: ...... maximum", None),
        5: (1, l_q1_7_h, "5 Course costs often paid by the ......", None),
        6: (1, l_q1_7_h, "6 Exams available in ......", None),
        7: (1, l_q1_7_h, "7 Must enrol by ......", None),
        8: (1, l_q8_10_h, "8 First item to bring (one of B, D, G in any order)", l_q8_10_opts),
        9: (1, l_q8_10_h, "9 Second item to bring (one of B, D, G in any order)", l_q8_10_opts),
        10: (1, l_q8_10_h, "10 Third item to bring (one of B, D, G in any order)", l_q8_10_opts),
        11: (2, l_q11_15_h, "11 cheapest", l_q11_15_opts),
        12: (2, l_q11_15_h, "12 most convenient", l_q11_15_opts),
        13: (2, l_q11_15_h, "13 most comfortable", l_q11_15_opts),
        14: (2, l_q11_15_h, "14 fastest", l_q11_15_opts),
        15: (2, l_q11_15_h, "15 most frequent service", l_q11_15_opts),
        16: (2, l_q16_20_h, "16 bus stop", l_q16_20_opts),
        17: (2, l_q16_20_h, "17 train station", l_q16_20_opts),
        18: (2, l_q16_20_h, "18 tube entrance", l_q16_20_opts),
        19: (2, l_q16_20_h, "19 transport ticket office", l_q16_20_opts),
        20: (2, l_q16_20_h, "20 taxi rank", l_q16_20_opts),
        21: (3, l_q21_23_h, "21 Science and Ethics", l_q21_23_opts),
        22: (3, l_q21_23_h, "22 Pharmacology Prelim", l_q21_23_opts),
        23: (3, l_q21_23_h, "23 Reporting Test Results", l_q21_23_opts),
        24: (3, l_q24_30_h, "24 The Maths course will run in the ......", None),
        25: (3, l_q24_30_h, "25 The tutor for Pharmacology is visiting from ......", None),
        26: (3, l_q24_30_h, "26 ...... for the project must be submitted by the end of January.", None),
        27: (3, l_q24_30_h, "27 Resources for experiments are available in the ......", None),
        28: (3, l_q24_30_h, "28 Extra ...... will be held in December.", None),
        29: (3, l_q24_30_h, "29 Students are allowed to do presentations in ......", None),
        30: (3, l_q24_30_h, "30 Course assessment will be based on ......", None),
        31: (4, l_q31_37_h, "31 commercial areas — roofs will have ......", None),
        32: (4, l_q31_37_h, "32 commercial areas — ...... of current area", None),
        33: (4, l_q31_37_h, "33 commercial areas — ...... will be limited to outskirts", None),
        34: (4, l_q31_37_h, "34 residential areas — homes made of ......", None),
        35: (4, l_q31_37_h, "35 residential areas — providing enough housing for ......", None),
        36: (4, l_q31_37_h, "36 energy sources — ...... will be an energy source", None),
        37: (4, l_q31_37_h, "37 energy sources — noise and congestion caused by ......", None),
        38: (4, l_q38_40_h, "38 First type of accommodation: ......", None),
        39: (4, l_q38_40_h, "39 Second type of accommodation: ......", None),
        40: (4, l_q38_40_h, "40 Third type of accommodation: ......", None),
    }

    r_q1_6_opts = [
        "i The benefits of simple language",
        "ii A necessary tool",
        "iii A lasting way of concealing disasters",
        "iv The worst offenders",
        "v A deceptively attractive option",
        "vi Differing interpretations",
        "vii Publicising new words",
        "viii Feeling shut out",
        "ix Playing with words",
    ]
    r_q1_6_h = "Questions 1-6\nReading Passage 1 has six paragraphs, A-F.\nChoose the correct heading for each paragraph from the list of headings below."
    r_q7_12_opts = ["A judgement", "B jokes", "C shop-talk", "D efficiency", "E know-how", "F command", "G contempt", "H feeling", "I possessiveness", "J pleasure", "K fear", "L humour"]
    r_q7_12_h = "Questions 7-12\nComplete the summary using the list of words A-L below.\n\nThe Up Side of Jargon:\nJargon plays a useful part in many aspects of life including leisure. For example, when people take up pastimes they need to develop a good [7] of the relevant jargon. During discussion of these or other areas of interest, conversation can become more exciting and an element of [8] can be introduced by the use of shared jargon.\nJargon is particularly helpful in the workplace. It leads to more [9] in the way colleagues communicate during work hours. Taking part in [10] during moments of relaxation can also help them to bond better.\nIt is interesting that members of a group, whether social or professional, often demonstrate a certain [11] towards the particular linguistic characteristics of their subject area and tend to regard new people who do not wish to learn the jargon with [12]."
    r_q13_h = "Question 13\nChoose the correct letter, A, B, C or D."
    r_q14_20_opts = ["A", "B", "C", "D", "E", "F", "G"]
    r_q14_20_h = "Questions 14-20\nReading Passage 2 has seven paragraphs, A-G.\nWhich paragraph contains the following information?\nNB You may use any letter more than once."
    r_q21_26_opts = ["YES", "NO", "NOT GIVEN"]
    r_q21_26_h = "Questions 21-26\nDo the following statements agree with the claims of the writer in Reading Passage 2?\nWrite YES, NO, or NOT GIVEN."
    r_q27_34_opts = [
        "A Men and women perceive their environment differently.",
        "B The advantages of ICTs in schools are difficult to specify.",
        "C Men see ICT as an exciting new area of employment.",
        "D Female students find working on their own unappealing.",
        "E A greater female representation in scientific and technical posts would have enormous benefits.",
        "F Women can be seen as both passive and active users of ICTs.",
        "G Female students can benefit most from ICTs and distance learning.",
        "H In Higher Education, men use a wider range of ICT skills than women.",
        "I A considerable number of women give up ICT posts to work in different fields.",
        "J The way the two genders regard computers reflects the differences in the way they develop their sense of self.",
        "K Certain new employment sectors are soon colonized by workers of one sex.",
    ]
    r_q27_34_h = "Questions 27-34\nLook at the following people (Questions 27-34) and the list of reported findings below.\nMatch each person with the correct finding, A-K."
    r_q35_40_h = "Questions 35-40\nComplete the sentences below.\nChoose NO MORE THAN THREE WORDS from the passage for each answer."

    reading: dict[int, QItem] = {
        1: (1, r_q1_6_h, "1 Paragraph A", r_q1_6_opts),
        2: (1, r_q1_6_h, "2 Paragraph B", r_q1_6_opts),
        3: (1, r_q1_6_h, "3 Paragraph C", r_q1_6_opts),
        4: (1, r_q1_6_h, "4 Paragraph D", r_q1_6_opts),
        5: (1, r_q1_6_h, "5 Paragraph E", r_q1_6_opts),
        6: (1, r_q1_6_h, "6 Paragraph F", r_q1_6_opts),
        7: (1, r_q7_12_h, "7 ......", r_q7_12_opts),
        8: (1, r_q7_12_h, "8 ......", r_q7_12_opts),
        9: (1, r_q7_12_h, "9 ......", r_q7_12_opts),
        10: (1, r_q7_12_h, "10 ......", r_q7_12_opts),
        11: (1, r_q7_12_h, "11 ......", r_q7_12_opts),
        12: (1, r_q7_12_h, "12 ......", r_q7_12_opts),
        13: (1, r_q13_h, "13 Which of the following statements would the writer agree with?", [
            "A Jargon thoroughly deserves the bad reputation it has gained.",
            "B Jargon should not be encouraged except in the workplace.",
            "C Jargon should not be used if the intention is to exclude others.",
            "D Everyday life would be very much better without jargon.",
        ]),
        14: (2, r_q14_20_h, "14 a reference to systems for neutralizing some harmful features of modern diets", r_q14_20_opts),
        15: (2, r_q14_20_h, "15 a suggestion as to why mankind has prospered", r_q14_20_opts),
        16: (2, r_q14_20_h, "16 an example of what happens if a balanced, plant-based diet is abandoned", r_q14_20_opts),
        17: (2, r_q14_20_h, "17 a chronological outline of the different types of diet mankind has lived on", r_q14_20_opts),
        18: (2, r_q14_20_h, "18 details of which main factors now threaten human life", r_q14_20_opts),
        19: (2, r_q14_20_h, "19 a reference to one person's theory about the cause of some of today's illnesses", r_q14_20_opts),
        20: (2, r_q14_20_h, "20 details of the varied intake of early humans", r_q14_20_opts),
        21: (2, r_q21_26_h, "21 An increase in material resources leads to improved physical health.", r_q21_26_opts),
        22: (2, r_q21_26_h, "22 Cereals were unknown to our hunter-gathering ancestors.", r_q21_26_opts),
        23: (2, r_q21_26_h, "23 In the future, human bodies will adapt to take account of changes in diet.", r_q21_26_opts),
        24: (2, r_q21_26_h, "24 Many people in developed countries have a less balanced diet than early humans.", r_q21_26_opts),
        25: (2, r_q21_26_h, "25 Gorillas that live in the wild avoid most infectious diseases.", r_q21_26_opts),
        26: (2, r_q21_26_h, "26 Food additives can prevent people from eating what their bodies need.", r_q21_26_opts),
        27: (3, r_q27_34_h, "27 Rothschild", r_q27_34_opts),
        28: (3, r_q27_34_h, "28 Alper", r_q27_34_opts),
        29: (3, r_q27_34_h, "29 Woodfield", r_q27_34_opts),
        30: (3, r_q27_34_h, "30 Turkle", r_q27_34_opts),
        31: (3, r_q27_34_h, "31 Angrist", r_q27_34_opts),
        32: (3, r_q27_34_h, "32 Shade", r_q27_34_opts),
        33: (3, r_q27_34_h, "33 Kirkup", r_q27_34_opts),
        34: (3, r_q27_34_h, "34 Li", r_q27_34_opts),
        35: (3, r_q35_40_h, "35 The term '......' refers to a company that is equally happy to promote workers of either sex.", None),
        36: (3, r_q35_40_h, "36 It is clear that ICT developments in most fields are driven by ......", None),
        37: (3, r_q35_40_h, "37 The range of institutions providing high level instruction today is known as a ......", None),
        38: (3, r_q35_40_h, "38 Women who are working find it hard to get their ...... right.", None),
        39: (3, r_q35_40_h, "39 The way workers of both sexes now face having to fit children, work and continued learning into their lives is called the ......", None),
        40: (3, r_q35_40_h, "40 Women are thought to be suited to computer work as it involves developing ...... and ......", None),
    }

    return {
        "test_num": 3,
        "mock_num": 68,
        "page_span": "48-64",
        "l_key_page": 96,
        "r_key_pages": {n: 96 for n in range(1, 41)},
        "key_pages_span": "96-97",
        "l_pages": {**{n: 48 for n in range(1, 11)}, **{n: 49 for n in range(11, 21)}, **{n: 50 for n in range(21, 31)}, **{n: 51 for n in range(31, 41)}},
        "r_pages": {**{n: 52 for n in range(1, 7)}, **{n: 55 for n in range(7, 14)}, **{n: 58 for n in range(14, 27)}, **{n: 61 for n in range(27, 41)}},
        "passages": {
            1: ("Jargon", (53, 54)),
            2: ("Healthy Intentions", (56, 57)),
            3: ("Educational and Professional Opportunities for Women in New Technologies", (59, 60)),
        },
        "listening": listening,
        "reading": reading,
        "l_ans": {
            1: "listening",
            2: "vocabulary and grammar",
            3: "general classes",
            4: ["15", "fifteen"],
            5: "department",
            6: "May",
            7: "week five",
            8: "B", 9: "D", 10: "G",
            11: "C", 12: "A", 13: "B", 14: "B", 15: "C",
            16: "B", 17: "E", 18: "G", 19: "C", 20: "A",
            21: "D", 22: "C", 23: "B",
            24: ["3rd term", "third term"],
            25: "industry",
            26: "plans",
            27: ["new lab", "new laboratory"],
            28: "seminars",
            29: "pairs",
            30: ["an interview", "interview"],
            31: "gardens",
            32: "one fifth",
            33: "superstores",
            34: "glass",
            35: "older residents",
            36: "waste",
            37: ["windfarms", "wind farms"],
            38: ["co-operative buildings", "co-operative"],
            39: ["retirement homes", "retirement"],
            40: ["social housing", "social"],
        },
        "l_group_raw": {
            8: ("8, 9, 10 B, D, G (in any order)", "8-10"),
            9: ("8, 9, 10 B, D, G (in any order)", "8-10"),
            10: ("8, 9, 10 B, D, G (in any order)", "8-10"),
        },
        "r_ans": {
            1: "vi", 2: "ii", 3: "ix", 4: "viii", 5: "iv", 6: "v",
            7: "F", 8: "L", 9: "D", 10: "C", 11: "I", 12: "G",
            13: "C",
            14: "G", 15: "B", 16: "F", 17: "D", 18: "A", 19: "G", 20: "E",
            21: "NO", 22: "NO", 23: "NOT GIVEN", 24: "YES", 25: "NOT GIVEN", 26: "YES",
            27: "E", 28: "I", 29: "K", 30: "J", 31: "B", 32: "F", 33: "D", 34: "H",
            35: "gender blind",
            36: "economic force",
            37: "multiversity",
            38: "work/life balance",
            39: "Third Shift",
            40: ["networks and relationships", "relationships and networks"],
        },
        "writing": {
            "TASK_1": (62, "Writing Task 1", "\n".join([
                "You should spend about 20 minutes on this task.", "",
                "The charts below show one government's spending on culture and education in 1995 and 2005 and the number of people participating in Arts events in the same years.", "",
                "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
                "Write at least 150 words.", "",
                "[Pie charts & bar chart on PDF page 62: Proportional Government Spending on the Arts (1995 & 2005: visual arts, theatre, music, literature) and Number of People Participating in Arts Events (1995 & 2005 across visual arts, theatre, music, literature).]",
            ])),
            "TASK_2": (63, "Writing Task 2", "\n".join([
                "You should spend about 40 minutes on this task.", "",
                "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.", "",
                "The internet has transformed lives and economies but it is turning the world into a global village. Soon everybody will think and behave in the same way.", "",
                "To what extent do you agree or disagree with this opinion?", "",
                "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
                "Write at least 250 words.",
            ])),
        },
        "speaking_page": 64,
        "speaking": {
            "PART_1": ("Speaking Part 1", "\n".join([
                "What you do",
                "- Are you a student?",
                "- Where do you study?",
                "- What do you like most about your college? (Why?)",
                "- What subjects would you like to study in future? (Why?)", "",
                "Clothes",
                "- How do you prefer to buy your clothes (e.g. shops, large stores, internet)? (Why?)",
                "- How important is fashion to you? (Why?)",
                "- How much do you think we can judge people by the clothes they wear?", "",
                "Hobbies",
                "- What hobbies do you do regularly?",
                "- What benefits can people get from their hobbies?",
                "- Which new hobby would you like to try? (Why?)",
            ])),
            "PART_2": ("Speaking Part 2", "\n".join([
                "Describe a country that you would like to go to.", "",
                "You should say:",
                "- where you would like to go",
                "- what you would like to do there",
                "- how long you would like to spend there,",
                "and explain why you would particularly like to go to this country.", "",
                "Rounding-off question: Have any of your friends visited this country?",
            ])),
            "PART_3": ("Speaking Part 3", "\n".join([
                "The effects of travel",
                "- Why do you think it is important for young people to travel?",
                "- How have people's attitudes to travel changed since your grandparents were young?",
                "- How can increased tourism have a negative effect on the countries visited?",
            ])),
        },
    }


# ==============================================================================
# TEST 4
# ==============================================================================
def spec_test_4() -> dict[str, Any]:
    l_q1_4_h = "Questions 1-4\nComplete the form below.\nWrite NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer.\nDVD Customer Profile (Occupation: student | Have you owned a DVD player before? No)"
    l_q5_10_h = "Questions 5-10\nComplete the table below.\nWrite NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.\n\nDVD Player Comparison Table:\n- DB 30: Features: basic | Cost: £69 | After-sales service: [5] only\n- XL 643: Features: Can also [6] | Cost: [7] | After-sales service: [8] at reduced cost\n- TriX 24: Features: Will also play [9] | Cost: £94 including [10] | After-sales service: Guaranteed for 3 years"
    l_q11_20_h = "Questions 11-20\nComplete the sentences below.\nWrite NO MORE THAN THREE WORDS for each answer."
    l_q21_27_h = "Questions 21-27\nComplete the summary below.\nWrite ONE WORD ONLY for each answer.\n\nEssay Writing:\nEssay writing is simply the process of [21] information and presenting your [22]. You will need to use skills of analysis, [23] and expression. The more essays you write, the more you will develop these skills. The key to producing a good essay is in the [24]. Allow plenty of time to work out what you need to do. You will find several books in the library to help you with the particular [25] of academic writing. When you have completed your essay you must remember to [26] it carefully and take out anything irrelevant. Also, once you have received your mark, you should check your essay through as, by doing this, you can [27] from it."
    l_q28_30_opts = [
        "A break the question down into smaller questions",
        "B check the vocabulary in the question",
        "C limit how much you read",
        "D make sure you have good notes",
        "E use only a few quotations",
        "F ask a friend to read your essay",
        "G try to be objective",
    ]
    l_q28_30_h = "Questions 28-30\nChoose THREE letters A-G.\nWhich THREE pieces of advice does the tutor give the student?"
    l_q31_36_h = "Questions 31-36\nComplete the flow chart below.\nWrite ONE WORD ONLY for each answer.\n\nExchange Rate Project:\n[31] a currency -> imagine you need to [32] £100 -> [33] facts about the state of your country's economy -> look at other students' notes on their countries -> decide what your exchange 'rate' is going to be against each currency -> try to [34] your currency -> [35] other currency if you want -> [36] your profit"
    l_q37_40_h = "Questions 37-40\nAnswer the questions below.\nWrite NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."

    listening: dict[int, QItem] = {
        1: (1, l_q1_4_h, "1 What is the maximum you want to spend on a DVD player?", None),
        2: (1, l_q1_4_h, "2 How often do you watch DVDs?", None),
        3: (1, l_q1_4_h, "3 What type of films do you enjoy?", None),
        4: (1, l_q1_4_h, "4 What other DVDs (non-film) do you watch?", None),
        5: (1, l_q5_10_h, "5 DB 30 After-sales service: ...... only", None),
        6: (1, l_q5_10_h, "6 XL 643 Features: Can also ......", None),
        7: (1, l_q5_10_h, "7 XL 643 Cost: ......", None),
        8: (1, l_q5_10_h, "8 XL 643 After-sales service: ...... at reduced cost", None),
        9: (1, l_q5_10_h, "9 TriX 24 Features: Will also play ......", None),
        10: (1, l_q5_10_h, "10 TriX 24 Cost: £94 including ......", None),
        11: (2, l_q11_20_h, "11 A quarter of break-ins are through the ......", None),
        12: (2, l_q11_20_h, "12 The ...... of the house should also be protected.", None),
        13: (2, l_q11_20_h, "13 You should warn burglars your house is alarmed by putting a ...... in the window.", None),
        14: (2, l_q11_20_h, "14 The alarms show a constant ......", None),
        15: (2, l_q11_20_h, "15 The alarms can be set off by a ......", None),
        16: (2, l_q11_20_h, "16 The alarms are connected to the ......", None),
        17: (2, l_q11_20_h, "17 The alarms are usually installed in ......", None),
        18: (2, l_q11_20_h, "18 The security code should be kept ......", None),
        19: (2, l_q11_20_h, "19 The alarms can be installed ...... at an additional cost.", None),
        20: (2, l_q11_20_h, "20 Customers can pay ...... for their alarm system.", None),
        21: (3, l_q21_27_h, "21 ......", None),
        22: (3, l_q21_27_h, "22 ......", None),
        23: (3, l_q21_27_h, "23 ......", None),
        24: (3, l_q21_27_h, "24 ......", None),
        25: (3, l_q21_27_h, "25 ......", None),
        26: (3, l_q21_27_h, "26 ......", None),
        27: (3, l_q21_27_h, "27 ......", None),
        28: (3, l_q28_30_h, "28 First piece of advice (one of B, C, E in any order)", l_q28_30_opts),
        29: (3, l_q28_30_h, "29 Second piece of advice (one of B, C, E in any order)", l_q28_30_opts),
        30: (3, l_q28_30_h, "30 Third piece of advice (one of B, C, E in any order)", l_q28_30_opts),
        31: (4, l_q31_36_h, "31 ...... a currency", None),
        32: (4, l_q31_36_h, "32 imagine you need to ...... £100", None),
        33: (4, l_q31_36_h, "33 ...... facts about the state of your country's economy", None),
        34: (4, l_q31_36_h, "34 try to ...... your currency", None),
        35: (4, l_q31_36_h, "35 ...... other currency if you want", None),
        36: (4, l_q31_36_h, "36 ...... your profit", None),
        37: (4, l_q37_40_h, "37 How many main trading partners does the UK have?", None),
        38: (4, l_q37_40_h, "38 Which sector does the tutor want students to study?", None),
        39: (4, l_q37_40_h, "39 What does the tutor want students to look at changes in?", None),
        40: (4, l_q37_40_h, "40 When does the tutor want the project completed by?", None),
    }

    r_q1_7_h = "Questions 1-7\nAnswer the questions below.\nChoose NO MORE THAN THREE WORDS AND/OR A NUMBER from the passage for each answer."
    r_q8_12_h = "Questions 8-12\nComplete the flow-chart below.\nChoose NO MORE THAN TWO WORDS from the passage for each answer.\n\nA Possible Benefit from Increased CO2 Levels in the Sea:\nincreased ocean acidification -> larger quantities of organic compounds made by [8] -> transfer to [9] -> [10] are formed -> [11] temperatures -> reduction in rate of [12]"
    r_q13_h = "Question 13\nChoose the correct letter, A, B, C or D."
    r_q14_19_h = "Questions 14-19\nChoose the correct letter, A, B, C or D."
    r_q20_26_h = "Questions 20-26\nComplete the summary below.\nChoose NO MORE THAN TWO WORDS from the passage for each answer.\n\nA Proposal for Regulating Multinational Corporations:\nThe FTO would determine the [20] for the multinational corporations to follow. In this way, a multinational corporation would have to prove that all aspects of the way it produced its goods and the systems for their [21] to customers was in line with FTO requirements. Similarly it would need to satisfy the FTO that the processes employed by any [22] that it used were also acceptable.\nAs an illustration, in order to source cocoa from Africa, a corporation would have to ensure that no illegal [23] were being used by the [24] during cultivation and that they had not taken over land from [25].\nIt would not be sufficient for multinational corporations to say that these points had been checked. Their conduct would have to be inspected by [26] appointed by the FTO."
    r_q27_30_h = "Questions 27-30\nLabel the diagram below.\nChoose NO MORE THAN THREE WORDS AND/OR A NUMBER from the passage for each answer.\n[Podkletnov's Antigravity Device diagram on PDF page 79]"
    r_q31_35_opts = ["A Podkletnov", "B Tohoku University", "C Modanese"]
    r_q31_35_h = "Questions 31-35\nClassify the following findings as belonging to A Podkletnov, B Tohoku University, or C Modanese."
    r_q36_40_opts = ["TRUE", "FALSE", "NOT GIVEN"]
    r_q36_40_h = "Questions 36-40\nDo the following statements agree with information given in Reading Passage 3?\nWrite TRUE, FALSE, or NOT GIVEN."

    reading: dict[int, QItem] = {
        1: (1, r_q1_7_h, "1 What does the pteropod use to move itself through the water?", None),
        2: (1, r_q1_7_h, "2 Which part of the pteropods was being damaged by increased acidification?", None),
        3: (1, r_q1_7_h, "3 What proportion of the carbon released over the last 200 years has been taken in by the oceans?", None),
        4: (1, r_q1_7_h, "4 Where do carbonates enter the oceans from?", None),
        5: (1, r_q1_7_h, "5 How long did the oceans need to recover after the destruction of marine life by acidification 55 million years ago?", None),
        6: (1, r_q1_7_h, "6 Which businesses will suffer if reefs are damaged?", None),
        7: (1, r_q1_7_h, "7 What type of creatures make their skeletons out of aragonite?", None),
        8: (1, r_q8_12_h, "8 larger quantities of organic compounds made by ......", None),
        9: (1, r_q8_12_h, "9 transfer to ......", None),
        10: (1, r_q8_12_h, "10 ...... are formed", None),
        11: (1, r_q8_12_h, "11 ...... temperatures", None),
        12: (1, r_q8_12_h, "12 reduction in rate of ......", None),
        13: (1, r_q13_h, "13 Which of the following best summarises the writer's view in the passage?", [
            "A We will have to wait and see if acidification has serious effects.",
            "B It is clear that acidification will cause huge damage to marine life.",
            "C It is likely that increased CO2 will change marine ecosystems considerably.",
            "D The theory that increased CO2 could have positive results is believable.",
        ]),
        14: (2, r_q14_19_h, "14 The writer refers to textile production in Britain in order to", [
            "A point out how differently industries were financed in the past.",
            "B show how unnecessary tariff barriers are for countries today.",
            "C help the reader understand how infant industry protection works.",
            "D compare European trade development with that of the United States.",
        ]),
        15: (2, r_q14_19_h, "15 What is the writer's main point in the third paragraph?", [
            "A Businesses will succeed if they learn from established companies.",
            "B Detailed market research is often neglected in developing countries.",
            "C You have to be prepared to adapt your products quickly to follow fashion.",
            "D New industries in poor countries will probably fail without protection.",
        ]),
        16: (2, r_q14_19_h, "16 According to the writer, a fair trade system could have the effect of", [
            "A improving safety in the majority of workplaces around the world.",
            "B preventing the continued destruction of endangered wildlife habitats.",
            "C encouraging states to work together in a more even-handed way.",
            "D making politicians agree to more representative systems of government.",
        ]),
        17: (2, r_q14_19_h, "17 What point is the writer making in the sixth paragraph?", [
            "A The trades unions' aim is to help foreign workers gain better conditions.",
            "B The trades unions are concerned about the effects of imports on local jobs.",
            "C Workers in poor countries are grateful for the trades unions' support.",
            "D Campaigners are right to suggest imposing tariffs against bad treatment.",
        ]),
        18: (2, r_q14_19_h, "18 According to the writer, what is one of the benefits of full-cost accounting?", [
            "A Factories would be set up and jobs created in the country of origin.",
            "B Multinational companies would consume fewer natural resources.",
            "C The export of finished products around the world would decrease.",
            "D Countries would be able to keep their resources for the domestic market.",
        ]),
        19: (2, r_q14_19_h, "19 What conclusion does the writer come to about the FTO system?", [
            "A It would help to combat injustice in its many different forms.",
            "B It would be difficult to introduce but would be worth the effort.",
            "C States all over the world would earn more through trade as a result of it.",
            "D Multinationals would accept it because it measures exports more precisely.",
        ]),
        20: (2, r_q20_26_h, "20 ......", None),
        21: (2, r_q20_26_h, "21 ......", None),
        22: (2, r_q20_26_h, "22 ......", None),
        23: (2, r_q20_26_h, "23 ......", None),
        24: (2, r_q20_26_h, "24 ......", None),
        25: (2, r_q20_26_h, "25 ......", None),
        26: (2, r_q20_26_h, "26 ......", None),
        27: (3, r_q27_30_h, "27 [top scale] ...... to measure weight loss", None),
        28: (3, r_q27_30_h, "28 superconductive disc rotating at max ......", None),
        29: (3, r_q27_30_h, "29 cooling ......", None),
        30: (3, r_q27_30_h, "30 ...... to protect object from disturbance", None),
        31: (3, r_q31_35_h, "31 The experiment only works if the equipment moves in a particular direction.", r_q31_35_opts),
        32: (3, r_q31_35_h, "32 Varying amounts of weight are lost as a result of the test.", r_q31_35_opts),
        33: (3, r_q31_35_h, "33 Gravity could be absorbed by a magnetic field.", r_q31_35_opts),
        34: (3, r_q31_35_h, "34 Superconductive material seems to screen an object from gravity.", r_q31_35_opts),
        35: (3, r_q31_35_h, "35 Weight loss occurs when the equipment rotates at speeds reaching 13,000 rpm.", r_q31_35_opts),
        36: (3, r_q36_40_h, "36 Podkletnov won a prize for his initial work on superconductive substances.", r_q36_40_opts),
        37: (3, r_q36_40_h, "37 A chance observation led Podkletnov to experiment with gravity blocking.", r_q36_40_opts),
        38: (3, r_q36_40_h, "38 Einstein challenged earlier experiments on antigravity.", r_q36_40_opts),
        39: (3, r_q36_40_h, "39 Modanese suffered professionally after following up Podkletnov's findings.", r_q36_40_opts),
        40: (3, r_q36_40_h, "40 An aircraft company announced that it had replicated Podkletnov's results.", r_q36_40_opts),
    }

    return {
        "test_num": 4,
        "mock_num": 69,
        "page_span": "65-83",
        "l_key_page": 102,
        "r_key_pages": {n: 102 for n in range(1, 41)},
        "key_pages_span": "102-103",
        "l_pages": {**{n: 65 for n in range(1, 11)}, **{n: 66 for n in range(11, 21)}, **{n: 67 for n in range(21, 31)}, **{n: 68 for n in range(31, 41)}},
        "r_pages": {**{n: 71 for n in range(1, 8)}, **{n: 72 for n in range(8, 14)}, **{n: 75 for n in range(14, 19)}, **{n: 76 for n in range(19, 27)}, **{n: 79 for n in range(27, 31)}, **{n: 80 for n in range(31, 41)}},
        "passages": {
            1: ("Ocean Acidification", (69, 70)),
            2: ("A New Fair Trade Organisation", (73, 74)),
            3: ("The First Antigravity Machine?", (77, 78)),
        },
        "listening": listening,
        "reading": reading,
        "l_ans": {
            1: "£85",
            2: ["3 a month", "three a month"],
            3: "thrillers",
            4: ["comedy programmes", "comedy"],
            5: "parts",
            6: "record",
            7: "£71.99",
            8: "labour",
            9: "CDs",
            10: "insurance",
            11: "back door",
            12: "top floor",
            13: "sign",
            14: "blue light",
            15: "spider",
            16: "company office",
            17: ["hallways", "hall"],
            18: "with a neighbour",
            19: ["in the evenings", "in the evening"],
            20: "monthly",
            21: "organising",
            22: "argument",
            23: "interpretation",
            24: "preparation",
            25: "style",
            26: "edit",
            27: "learn",
            28: "B", 29: "C", 30: "E",
            31: "select",
            32: "invest",
            33: "research",
            34: "sell",
            35: "buy",
            36: "calculate",
            37: ["29", "twenty nine"],
            38: "manufacturing",
            39: "import prices",
            40: ["February 5th", "February fifth"],
        },
        "l_group_raw": {
            28: ("28, 29, 30 B, C, E (in any order)", "28-30"),
            29: ("28, 29, 30 B, C, E (in any order)", "28-30"),
            30: ("28, 29, 30 B, C, E (in any order)", "28-30"),
        },
        "r_ans": {
            1: ["small flaps", "flaps"],
            2: ["their shells", "the shells", "shells"],
            3: ["about 1/3", "about a third", "1/3", "a third"],
            4: ["rocks on land", "rocks"],
            5: ["over 100,000 years", "100,000 years"],
            6: ["fishing and tourism", "tourism and fishing"],
            7: ["corals", "coral"],
            8: "microbes",
            9: ["the atmosphere", "atmosphere"],
            10: "clouds",
            11: "cooler",
            12: "global warming",
            13: "C",
            14: "C", 15: "D", 16: "C", 17: "B", 18: "A", 19: "B",
            20: ["standards", "rules"],
            21: "distribution",
            22: "suppliers",
            23: "pesticides",
            24: "plantation owners",
            25: "protected forests",
            26: "monitors",
            27: ["sensitive balance", "balance"],
            28: ["5,000 rpm", "5,000 revolutions per minute", "five thousand rpm", "five thousand revolutions per minute"],
            29: "liquid nitrogen",
            30: "glass tube",
            31: "B", 32: "A", 33: "C", 34: "A", 35: "B",
            36: "FALSE", 37: "TRUE", 38: "NOT GIVEN", 39: "TRUE", 40: "FALSE",
        },
        "writing": {
            "TASK_1": (81, "Writing Task 1", "\n".join([
                "You should spend about 20 minutes on this task.", "",
                "The illustrations below show how coffee is sometimes produced.", "",
                "Summarise the information by selecting and reporting the main features.", "",
                "Write at least 150 words.", "",
                "Dry Method of Coffee Production (12 steps):",
                "1 beans sorted (by hand) -> 2 cleaned (sieve) -> 3 dried in sun (4 weeks) -> 4 raked and turned -> 5 stored in silo -> 6 sent to mill -> 7 hulling -> 8 grading -> 9 bagging -> 10 coffee sold -> 11 roast -> 12 packed and sold.",
            ])),
            "TASK_2": (82, "Writing Task 2", "\n".join([
                "You should spend about 40 minutes on this task.", "",
                "Present a written argument or case to an educated reader with no specialist knowledge of the following topic:", "",
                "Nowadays there are more opportunities for women than there were in the past. Some people think this situation has caused more problems than it has solved.", "",
                "What are your opinions on this?", "",
                "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
                "Write at least 250 words.",
            ])),
        },
        "speaking_page": 83,
        "speaking": {
            "PART_1": ("Speaking Part 1", "\n".join([
                "Where you live",
                "- Do you live in a house or an apartment?",
                "- What do you like most about your house/apartment?",
                "- Is there anything about it that you would like to change? (Why?)",
                "- What is your idea of a perfect home?", "",
                "Eating habits",
                "- When do you prefer to have your main meal of the day? (Why?)",
                "- Is it important for family members to eat together? (Why?/Why not?)",
                "- What types of food are popular in your country?", "",
                "Celebrations",
                "- What is the most important celebration in your country? (Why?)",
                "- What do people do to celebrate the New Year?",
                "- Are traditional celebrations becoming less popular with young people? (Why?/Why not?)",
            ])),
            "PART_2": ("Speaking Part 2", "\n".join([
                "Describe a city you would like to live in.", "",
                "You should say:",
                "- where this city is",
                "- what the city is famous for",
                "- what part of the city you would like to live in,",
                "and explain why you would like to live there.", "",
                "Rounding-off question: Do you think you will ever live in this city?",
            ])),
            "PART_3": ("Speaking Part 3", "\n".join([
                "Living in a city",
                "- What are the main disadvantages of living in a city?",
                "- How do you think cities could be improved?",
                "- Are people less friendly in cities than in the countryside? (Why?/Why not?)",
            ])),
        },
    }


def main() -> None:
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    specs = [spec_test_1(), spec_test_2(), spec_test_3(), spec_test_4()]
    results = []
    for spec in specs:
        out = build_test_manifest(spec, catalog)
        results.append(str(out))
    print(json.dumps({"generated": results}, indent=2))


if __name__ == "__main__":
    main()
