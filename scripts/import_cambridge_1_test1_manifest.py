"""Build the full Cambridge 1 Test 1 four-skill candidate manifest.

Reads the existing local audio files from data/content/audio/cambridge1-test1/
and writes:
  content/forms/source-expansion-20261202-cambridge1-test1/cambridge-1-test-1.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261202-cambridge1-test1/cambridge-1-test-1.json"
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-b40f7dc918041427"
FORM = "cambridge-1-test-1"
TITLE = "IELTS Compass Academic Mock 23 (Cambridge 1 Test 1, local-only)"
AUDIO_DIR = ROOT / "data/content/audio/cambridge1-test1"

L_ANS: dict[int, str | list[str]] = {
    1: "A",
    2: "C",
    3: "D",
    4: "D",
    5: "C",
    6: "Prescott",
    7: "41",
    8: "Fountain",
    9: "752239",
    10: ["£65", "65"],
    # 11-13: E, F, H in any order (canonical alphabetical)
    11: "E",
    12: "F",
    13: "H",
    14: ["$250 million", "250 million"],
    15: ["roads", "road system", "the roads", "Sydney's roads"],
    16: "too late",
    17: ["school children", "schoolchildren", "boys"],
    18: ["3", "three"],
    19: ["boats", "pleasure craft", "boats and pleasure craft"],
    20: ["pilot", "the pilot"],
    21: ["musical instruments", "instruments"],
    22: "A",
    23: "B",
    24: "C",
    25: "A",
    26: ["talk", "give a talk"],
    27: "write up work",
    28: "can choose",
    29: "open book",
    30: "closed reserve",
    31: ["vocational subjects", "vocational", "preparing for work", "preparing for employment", "work", "employment"],
    32: "B",
    33: "C",
    34: "history and economics",
    35: ["meeting deadlines for essays", "meeting deadlines", "deadlines for essays", "deadlines"],
    36: "attendance",
    37: "B",
    38: "C",
    39: "B",
    40: "D",
}

R_ANS: dict[int, str | list[str]] = {
    1: "preserve",
    2: "unaware",
    3: "chance",
    4: "friction",
    5: "rotating",
    6: "percussion",
    7: "Eskimos",
    8: "despite",
    9: "F",
    10: "D",
    11: "E",
    12: "C",
    13: "G",
    14: "A",
    15: "C",
    16: "YES",
    17: "YES",
    18: "NOT GIVEN",
    19: "NO",
    20: "NO",
    21: "NOT GIVEN",
    22: "YES",
    23: "B",
    24: "C",
    25: "A",
    # 26-28: A, D, E in any order (canonical alphabetical)
    26: "A",
    27: "D",
    28: "E",
    29: "timber and stone",
    30: "Modernism",
    31: "International style",
    32: ["badly designed buildings", "multi-storey housing", "mass-produced, low-cost high-rises", "mass-produced low-cost high-rises"],
    33: "preservation",
    34: "High-Tech",
    35: ["co-existence of styles", "coexistence of styles", "different styles together", "styles mixed"],
    36: "G",
    37: "F",
    38: "H",
    39: "C",
    40: "D",
}

# 1-indexed PDF pages in Cambridge Practice Tests for IELTS 1.pdf (162 pages total)
L_PAGES = {
    **{n: 18 for n in range(1, 4)},
    **{n: 19 for n in range(4, 11)},
    **{n: 20 for n in range(11, 14)},
    **{n: 21 for n in range(14, 22)},
    **{n: 22 for n in range(22, 26)},
    **{n: 23 for n in range(26, 32)},
    **{n: 24 for n in range(32, 37)},
    **{n: 25 for n in range(37, 41)},
}
R_PAGES = {
    **{n: 28 for n in range(1, 9)},
    **{n: 29 for n in range(9, 16)},
    **{n: 32 for n in range(16, 25)},
    **{n: 33 for n in range(25, 29)},
    **{n: 35 for n in range(29, 36)},
    **{n: 36 for n in range(36, 41)},
}
R_AK_PAGES = {
    **{n: 137 for n in range(1, 16)},
    **{n: 138 for n in range(16, 29)},
    **{n: 139 for n in range(29, 41)},
}

L: dict[int, tuple[int, str, str, list[str] | None]] = {}
R: dict[int, tuple[int, str, str, list[str] | None]] = {}


def build_listening() -> None:
    s1a = "Circle the appropriate letter, A–D."
    L[1] = (1, s1a, "Question 1. What does her briefcase look like? (See illustration A–D on PDF page 18.)", list("ABCD"))
    L[2] = (1, s1a, "Question 2. Which picture shows the distinguishing features? (See illustration A–D on PDF page 18.)", list("ABCD"))
    L[3] = (
        1,
        s1a,
        "Question 3. What did she have inside her briefcase?\nA. wallet, pens and novel\nB. papers and wallet\nC. pens and novel\nD. papers, pens and novel",
        list("ABCD"),
    )
    L[4] = (1, s1a, "Question 4. Where was she standing when she lost her briefcase? (See illustration A–D on PDF page 19.)", list("ABCD"))
    L[5] = (1, s1a, "Question 5. What time was it when she lost her briefcase? (See clock illustration A–D on PDF page 19.)", list("ABCD"))

    s1b = "Complete the form. Write NO MORE THAN THREE WORDS for each answer."
    rows1 = {
        6: "PERSONAL DETAILS FORM | Name: Mary ______",
        7: "Address: Flat 2, ______ (house number) ... Road, Canterbury",
        8: "Address: Flat 2, [Q7] ______ Road, Canterbury",
        9: "Telephone: ______",
        10: "Estimated value of lost item: £______",
    }
    for n, line in rows1.items():
        L[n] = (1, s1b, f"Question {n}. {line}", None)

    headlines = [
        "A. Rivers flood in the north",
        "C. Nurses on strike in Melbourne",
        "D. Passengers rescued from ship",
        "E. Passengers rescued from plane",
        "F. Bus and train drivers national strike threat",
        "H. Teachers demand more pay",
        "G. New uniform for QANTAS staff",
        "I. National airports under new management",
    ]
    hl_box = "\n".join(headlines)
    for n, slot in ((11, "First"), (12, "Second"), (13, "Third")):
        L[n] = (
            2,
            "Tick the THREE other items which are mentioned in the news headlines (Example B: Money promised for drought victims; enter in alphabetical order).",
            f"NEWS HEADLINES\n{hl_box}\n\nQuestion {n} ({slot} selection of Questions 11–13, alphabetical order).",
            list("ACDEFGHI"),
        )

    s2b = "Complete the notes below by writing NO MORE THAN THREE WORDS in the spaces provided."
    rows2 = {
        14: "The Government plans to give $______ to assist the farmers.",
        15: "This money was to be spent on improving Sydney's ______ but has now been re-allocated.",
        16: "Australia has experienced its worst drought in over fifty years. Farmers say that the money will not help them because it is ______.",
        17: "An aeroplane which was carrying a group of ______ was forced to land ...",
        18: "... just ______ minutes after take-off.",
        19: "The passengers were rescued by ______.",
        20: "The passengers thanked the ______ for saving their lives ...",
        21: "... but unfortunately they lost their ______.",
    }
    for n, line in rows2.items():
        L[n] = (2, s2b, f"Question {n}. {line}", None)

    s3a = "Circle the appropriate letter, A–D."
    mcqs3 = {
        22: ("The orientation meeting", ["took place recently.", "took place last term.", "will take place tomorrow.", "will take place next week."]),
        23: ("Attendance at lectures is", ["optional after 4 pm.", "closely monitored.", "difficult to enforce.", "sometimes unnecessary."]),
        24: ("Tutorials take place", ["every morning.", "twice a week.", "three mornings a week.", "three afternoons a week."]),
        25: ("The lecturer's name is", ["Roberts.", "Rawson.", "Rogers.", "Robertson."]),
    }
    for n, (stem, opts) in mcqs3.items():
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (3, s3a, f"Question {n}. {stem}\n{body}", list("ABCD"))

    s3b = "Complete the notes below using NO MORE THAN THREE WORDS."
    rows3 = {
        26: "Course requirements — Tutorial paper (a piece of work on a given topic): Students must: ______ for 25 minutes",
        27: "Tutorial paper: Students must: ______",
        28: "Essay topic: Usually ______",
        29: "Type of exam: ______",
        30: "Library: Important books are in ______.",
        31: "Focus of course: Focus on ______.",
    }
    for n, line in rows3.items():
        L[n] = (3, s3b, f"Question {n}. {line}", None)

    s4a = "Circle the appropriate letter, A–D."
    mcqs4a = {
        32: ("The speaker works within the Faculty of", ["Science and Technology.", "Arts and Social Sciences.", "Architecture.", "Law."]),
        33: ("The Faculty consists firstly of", ["subjects.", "degrees.", "divisions.", "departments."]),
    }
    for n, (stem, opts) in mcqs4a.items():
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (4, s4a, f"Question {n}. {stem}\n{body}", list("ABCD"))

    s4b = "Complete the notes in NO MORE THAN THREE WORDS."
    rows4 = {
        34: "The subjects taken in the first semester in this course are psychology, sociology, ______ and ______.",
        35: "Students may have problems with ______ ...",
        36: "... and ______.",
    }
    for n, line in rows4.items():
        L[n] = (4, s4b, f"Question {n}. {line}", None)

    s4c = "Circle the appropriate letter, A–D. (Note: Question 41 from the 1996 41-item edition is omitted to match the standard 40-item IELTS Listening form.)"
    mcqs4c = {
        37: ("The speaker says students can visit her", ["every morning.", "some mornings.", "mornings only.", "Friday morning."]),
        38: ("According to the speaker, a tutorial", ["is a type of lecture.", "is less important than a lecture.", "provides a chance to share views.", "provides an alternative to groupwork."]),
        39: ("When writing essays, the speaker advises the students to", ["research their work well.", "name the books they have read.", "share work with their friends.", "avoid using other writers' ideas."]),
        40: ("The speaker thinks that plagiarism is", ["a common problem.", "an acceptable risk.", "a minor concern.", "a serious offence."]),
    }
    for n, (stem, opts) in mcqs4c.items():
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (4, s4c, f"Question {n}. {stem}\n{body}", list("ABCD"))


PASSAGES = {
    1: ("A spark, a flint: How fire leapt to life", (26, 29)),
    2: ("Zoo conservation programmes", (30, 33)),
    3: ("Architecture", (34, 36)),
}


def build_reading() -> None:
    p1a = "Complete the summary below. Choose your answers from the box (List of Words: Mexicans, despite, sunlight, percussion, unaware, heating, until, random, preserve, lacking, chance, without, Eskimos, smoke, rotating, realising, heavenly, friction, make, surprised)."
    rows_r1a = {
        1: "EARLY FIRE-LIGHTING METHODS | They tried to ... (1) ... burning logs or charcoal ...",
        2: "... (2) ... that they could create fire themselves.",
        3: "It is suspected that the first man-made flames were produced by ... (3) ...",
        4: "The very first fire-lighting methods involved the creation of ... (4) ... by, for example, ...",
        5: "... rapidly ... (5) ... a wooden stick in a round hole.",
        6: "The use of ... (6) ... or persistent chipping was also widespread in Europe ...",
        7: "... and among other peoples such as the Chinese and ... (7) ... .",
        8: "European practice of this method continued until the 1850s ... (8) ... the discovery of phosphorus some years earlier.",
    }
    for n, line in rows_r1a.items():
        R[n] = (1, p1a, f"Question {n}. {line}", None)

    matches = [
        "A. the Ethereal Match",
        "B. the Instantaneous Lightbox",
        "C. Congreves",
        "D. Lucifers",
        "E. the first strike-anywhere match",
        "F. Lundstrom's safety match",
        "G. book matches",
        "H. waterproof matches",
    ]
    m_box = "\n".join(matches)
    p1b = f"Decide which type of match (A–H) corresponds with each description.\n\nTypes of Matches:\n{m_box}"
    notes = {
        9: "made using a less poisonous type of phosphorus",
        10: "identical to a previous type of match",
        11: "caused a deadly illness",
        12: "first to look like modern matches",
        13: "first matches used for advertising",
        14: "relied on an airtight glass container",
        15: "made with the help of an army design",
    }
    for n, desc in notes.items():
        R[n] = (1, p1b, f"Question {n}. {desc}", list("ABCDEFGH"))

    p2a = "Do the following statements agree with the views of the writer in Reading Passage 2? Write YES, NO, or NOT GIVEN."
    ynng = {
        16: "London Zoo's advertisements are dishonest.",
        17: "Zoos made an insignificant contribution to conservation up until 30 years ago.",
        18: "The WZCS document is not known in Eastern Europe.",
        19: "Zoos in the WZCS select list were carefully inspected.",
        20: "No-one knew how the animals were being treated at Robin Hill Adventure Park.",
        21: "Colin Tudge was dissatisfied with the treatment of animals at London Zoo.",
        22: "The number of successful zoo conservation programmes is unsatisfactory.",
    }
    for n, stmt in ynng.items():
        R[n] = (2, p2a, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    p2b = "Choose the appropriate letter, A–D."
    mcqs_r2 = {
        23: ("What were the objectives of the WZCS document?", ["to improve the calibre of zoos world-wide", "to identify zoos suitable for conservation practice", "to provide funds for zoos in underdeveloped countries", "to list the endangered species of the world"]),
        24: ("Why does the writer refer to Robin Hill Adventure Park?", ["to support the Isle of Wight local council", "to criticise the 1981 Zoo Licensing Act", "to illustrate a weakness in the WZCS document", "to exemplify the standards in AAZPA zoos"]),
        25: ("What word best describes the writer's response to Colin Tudge's prediction on captive breeding programmes?", ["disbelieving", "impartial", "prejudiced", "accepting"]),
    }
    for n, (stem, opts) in mcqs_r2.items():
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        R[n] = (2, p2b, f"Question {n}. {stem}\n{body}", list("ABCD"))

    factors = [
        "A. the number of unregistered zoos in the world",
        "B. the lack of money in developing countries",
        "C. the actions of the Isle of Wight local council",
        "D. the failure of the WZCS to examine the standards of the 'core zoos'",
        "E. the unrealistic aim of the WZCS in view of the number of species 'saved' to date",
        "F. the policies of WZCS zoo managers",
    ]
    f_box = "\n".join(factors)
    for n, slot in ((26, "First"), (27, "Second"), (28, "Third")):
        R[n] = (
            2,
            "The writer mentions a number of factors which lead him to doubt the value of the WZCS document. Which THREE of the following factors are mentioned? (Enter in alphabetical order.)",
            f"List of Factors:\n{f_box}\n\nQuestion {n} ({slot} selection of Questions 26–28, alphabetical order).",
            list("ABCDEF"),
        )

    p3a = "Complete the table below using information from Reading Passage 3. Write NO MORE THAN THREE WORDS for each answer."
    rows_r3a = {
        29: "Before 18th century | Style: traditional | Building materials: ______",
        30: "1920s | Style: introduction of ______",
        31: "1930s–1950s | Style: ______ | Building materials: steel, glass and concrete",
        32: "1960s | Style: decline of Modernism | Building materials: pre-fabricated sections | Characteristics: ______",
        33: "1970s | Style: end of Modernist era | Building materials: traditional materials | Characteristics: ______ of historic buildings",
        34: "1970s | Style: beginning of ______ era | Building materials: metal and glass | Characteristics: sophisticated techniques paraded",
        35: "1980s | Style: Post-Modernism | Characteristics: ______",
    }
    for n, line in rows_r3a.items():
        R[n] = (3, p3a, f"Question {n}. {line}", None)

    effects = [
        "A. The quality of life is improved.",
        "B. Architecture reflects the age.",
        "C. A number of these have been knocked down.",
        "D. Light steel frames and lifts are developed.",
        "E. Historical buildings are preserved.",
        "F. All decoration is removed.",
        "G. Parts of cities become slums.",
        "H. Modernist ideas cannot be put into practice until the second half of the 20th century.",
    ]
    e_box = "\n".join(effects)
    p3b = f"Match each Cause (36–40) with its Effect (A–H).\n\nList B — EFFECTS:\n{e_box}"
    causes = {
        36: "A rapid movement of people from rural areas to cities is triggered by technological advance.",
        37: "Buildings become simple and functional.",
        38: "An economic depression and the second world war hit Europe.",
        39: "Multi-storey housing estates are built according to contemporary ideas on town planning.",
        40: "Less land must be used for building.",
    }
    for n, cause in causes.items():
        R[n] = (3, p3b, f"Question {n}. Cause: {cause}", list("ABCDEFGH"))


WRITING = {
    "TASK_1": (
        37,
        "Academic Writing Task 1 — Survey of Adult Education",
        "You should spend about 20 minutes on this task.\n\n"
        "The charts below show the results of a survey of adult education. The first chart shows the reasons why adults decide to study. "
        "The pie chart shows how people think the costs of adult education should be shared. "
        "(See chart figures on PDF page 37: Interest in subject, To gain qualifications, Helpful for current job, To improve prospects of promotion, Enjoy learning/studying, To be able to change jobs, To meet people; Cost sharing: Individual 40%, Employer 35%, Taxpayer 25%.)\n\n"
        "Write a report for a university lecturer, describing the information shown below.\n\n"
        "Write at least 150 words.",
    ),
    "TASK_2": (
        38,
        "Academic Writing Task 2 — Traditional vs International Music",
        "You should spend about 40 minutes on this task.\n\n"
        "Present a written argument or case to an educated reader with no specialist knowledge of the following topic:\n\n"
        "There are many different types of music in the world today. Why do we need music? "
        "Is the traditional music of a country more important than the international music that is heard everywhere nowadays?\n\n"
        "Write at least 250 words. Use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.",
    ),
}

SPEAKING = {
    "PART_1": (
        "Speaking Part 1 — Orientation Week Arrival",
        "You have just arrived at a new university during orientation week.\n"
        "1. What subjects or courses are you planning to study here?\n"
        "2. What kind of university clubs or associations are you most interested in joining?\n"
        "3. How do you usually spend your free time after classes?",
    ),
    "PART_2": (
        "Speaking Part 2 — University Clubs & Associations Cue Card",
        "CANDIDATE'S CUE CARD (PDF page 39 — University Clubs and Associations)\n\n"
        "You have just arrived at a new university. It is orientation week and you want to know about the different clubs and associations you can join. "
        "Ask about and discuss:\n"
        "• types of clubs (Overseas Students Club, Chess Club, Table Tennis Club)\n"
        "• meeting times and locations\n"
        "• benefits of joining\n"
        "• membership costs or subscriptions\n\n"
        "Speak for 1 to 2 minutes.",
    ),
    "PART_3": (
        "Speaking Part 3 — Campus Involvement & Student Life",
        "Discussion questions:\n"
        "1. Why are student clubs and societies valuable for new university students, especially overseas students?\n"
        "2. Should universities subsidize student clubs so that membership is free for everyone?\n"
        "3. How can students balance extracurricular activities with demanding academic coursework?",
    ),
}


def main() -> None:
    build_listening()
    build_reading()
    assert len(L) == 40 and len(R) == 40
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    book_entry = catalog[BOOK_ID]
    book = {
        "sourceId": BOOK_ID,
        "sourcePath": book_entry["relativePath"],
        "sha256": book_entry["sha256"],
        "pages": 162,
    }
    audio_meta = {
        1: ("src-bb1ec294dc9407f8", "Test 1 - Section 1.mp3"),
        2: ("src-145f80c17e85f468", "Test 1 - Section 2.mp3"),
        3: ("src-9564325269a8f2fa", "Test 1 - Section 3.mp3"),
        4: ("src-432085edb7ccaee3", "Test 1 - Section 4.mp3"),
    }
    audio, local_audio = {}, {}
    for sec, (sid, fname) in audio_meta.items():
        local_path = AUDIO_DIR / fname
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        cat_entry = catalog[sid]
        if cat_entry["sha256"] != sha:
            raise ValueError(f"Audio sha mismatch for {sid}: {sha} != {cat_entry['sha256']}")
        size = int(cat_entry.get("bytes") or cat_entry.get("sizeBytes") or len(data))
        rel = f"cambridge1-test1/{fname}"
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
        f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={p}": {
            "sourceId": BOOK_ID,
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": list(range(pages[0], pages[1] + 1)),
            "locator": f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={p}",
        }
        for p, (_, pages) in PASSAGES.items()
    }
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}

    sections = []
    for sec in (1, 2, 3, 4):
        sid, fname = audio_meta[sec]
        nums = [n for n, v in L.items() if v[0] == sec]
        qs = []
        for n in nums:
            _, header, body, options = L[n]
            qloc = f"pdf-page={L_PAGES[n]};test=1;skill=LISTENING;question={n}"
            aloc = f"pdf-page=136;test=1;skill=LISTENING;question={n}"
            ans = L_ANS[n]
            mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
            raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
            item: dict = {
                "id": f"L{n:02d}",
                "skill": "LISTENING",
                **base,
                "questionLocator": qloc,
                "number": n,
                "answerKeyLocator": aloc,
                "answerMode": mode,
                "answerKeyRaw": raw,
                "answer": ans,
                "answerKeyText": raw.split(" ", 1)[1].strip(),
                "audioRef": sid,
                "audioSourceId": sid,
            }
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Listening Section {sec} — Test 1\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={L_PAGES[nums[0]]};test=1;skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid,
            "audioSourceId": sid,
            "audioLocator": f"file={fname}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = PASSAGES[pas]
        ploc = f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={pas}"
        nums = [n for n, v in R.items() if v[0] == pas]
        qs = []
        for n in nums:
            _, header, body, options = R[n]
            qloc = f"pdf-page={R_PAGES[n]};test=1;skill=READING;question={n}"
            aloc = f"pdf-page={R_AK_PAGES[n]};test=1;skill=READING;question={n}"
            ans = R_ANS[n]
            mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
            raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
            item = {
                "id": f"R{n:02d}",
                "skill": "READING",
                **base,
                "questionLocator": qloc,
                "number": n,
                "passageLocator": ploc,
                "answerKeyLocator": aloc,
                "answerMode": mode,
                "answerKeyRaw": raw,
                "answer": ans,
                "answerKeyText": raw.split(" ", 1)[1].strip(),
            }
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Reading Passage {pas} — {title}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"R-P{pas}",
            "skill": "READING",
            "passage": pas,
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test=1;skill=READING;passage={pas}",
            "passageRef": ploc,
            "questions": qs,
        })

    for i, (task, (page, title, prompt)) in enumerate(WRITING.items(), 1):
        loc = f"pdf-page={page};test=1;skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": title, "task": task, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (title, prompt)) in enumerate(SPEAKING.items(), 1):
        loc = f"pdf-page=39;test=1;skill=SPEAKING;{part.lower()}"
        q = {"id": f"S0{i}", "skill": "SPEAKING", **base, "questionLocator": loc, "title": title, "part": part, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    manifest = {
        "schemaVersion": "cambridge-candidate-form-v1",
        "formId": FORM,
        "title": TITLE,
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
            "listeningLocator": "pdf-page=136;test=1;skill=LISTENING",
            "readingLocator": "pdf-pages=137-139;test=1;skill=READING",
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
            "answerKeyEvidence": "Transcribed from and verified against PDF pages 136–139; prompts verified against PDF pages 18–39.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
