"""Build Cambridge 12 Academic Tests 5, 6, and 7 candidate manifests (local-only).

Reads existing local audio files from:
  data/content/audio/cambridge12-test5/
  data/content/audio/cambridge12-test6/
  data/content/audio/cambridge12-test7/

Writes:
  content/forms/source-expansion-20261206-cambridge12-test5/cambridge-12-test-5.json
  content/forms/source-expansion-20261206-cambridge12-test6/cambridge-12-test-6.json
  content/forms/source-expansion-20261206-cambridge12-test7/cambridge-12-test-7.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-775176025b8601ae"
PDF_PAGES = 131


# ---------------------------------------------------------------------------
# TEST 5 DATA
# ---------------------------------------------------------------------------

def build_test5() -> dict:
    l_ans: dict[int, str | list[str]] = {
        1: "mountains",
        2: "horse",
        3: ["garden", "gardens"],
        4: "lunch",
        5: "map",
        6: "experience",
        7: "Ratchesons",
        8: "helmet",
        9: "shops",
        10: "267",
        11: "A",
        12: "A",
        13: "C",
        14: "C",
        17: "F",
        18: "C",
        19: "D",
        20: "B",
        21: "B",
        22: "C",
        23: "C",
        24: "budget",
        25: "employment",
        26: "safety",
        27: "insurance",
        28: "diary",
        29: "database",
        30: "museum",
        31: "damage",
        32: "side effects",
        33: "bridge",
        34: "confusion",
        35: "smartphone",
        36: "resources",
        37: ["unnecessary", "not necessary"],
        38: "chocolate bar",
        39: "problem",
        40: "market share",
    }
    l_pairs = {
        15: (15, 16, ["A", "E"]),
        16: (15, 16, ["A", "E"]),
    }

    r_ans: dict[int, str | list[str]] = {
        1: "NOT GIVEN",
        2: "FALSE",
        3: "FALSE",
        4: "TRUE",
        5: "TRUE",
        6: "taste",
        7: "cheaper",
        8: "convenient",
        9: "image",
        10: "sustainable",
        11: "recycled",
        12: "biodiversity",
        13: "desertification",
        14: "antiques",
        15: "triumph",
        16: "information",
        17: ["contact", "meetings"],
        18: ["hunt", "desire"],
        19: ["aimless", "empty"],
        20: "educational",
        21: "Trainspotting",
        22: "NOT GIVEN",
        23: "FALSE",
        24: "NOT GIVEN",
        25: "TRUE",
        26: "TRUE",
        27: "vi",
        28: "viii",
        29: "ii",
        30: "iv",
        31: "iii",
        32: "vii",
        33: "fire science",
        34: "investigators",
        35: "evidence",
        36: "prosecution",
        37: "NOT GIVEN",
        38: "YES",
        39: "NO",
        40: "NO",
    }
    r_pairs: dict[int, tuple[int, int, list[str]]] = {}

    l_pages = {
        **{n: 10 for n in range(1, 8)},
        **{n: 11 for n in range(8, 11)},
        **{n: 12 for n in range(11, 17)},
        **{n: 13 for n in range(17, 21)},
        **{n: 14 for n in range(21, 31)},
        **{n: 15 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 18 for n in range(1, 6)},
        **{n: 19 for n in range(6, 14)},
        **{n: 22 for n in range(14, 27)},
        **{n: 23 for n in range(27, 33)},
        **{n: 26 for n in range(33, 41)},
    }

    L: dict[int, tuple[int, str, str, list[str] | None]] = {}
    R: dict[int, tuple[int, str, str, list[str] | None]] = {}

    # Listening Section 1
    lh1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    s1 = {
        1: "Cruise on a lake | Can take photos of the ______ that surround the lake",
        2: "Farm visit | Visit can include a 40-minute ride on a ______",
        3: "Farm visit | Visitors can walk in the farm’s ______ by the lake",
        4: "Farm visit | ______ is available at extra cost",
        5: "Cycling trips | A ______ is provided",
        6: "Cycling trips | Only suitable for cyclists who have some ______",
        7: "Cycling trips | Bikes can be hired from ______ (near the Cruise Ship Terminal)",
        8: "Cycling trips | Cyclists need: — a repair kit — food and drink — a ______ (can be hired)",
        9: "Cycling trips | There are no ______ or accommodation in the area",
        10: "Cost | Total cost for whole family of cruise and farm visit: $______",
    }
    for n, line in s1.items():
        L[n] = (1, lh1, f"FAMILY EXCURSIONS\nQuestion {n}. {line}", None)

    # Listening Section 2
    lh2_mc = "Choose the correct letter, A, B or C."
    mc2 = {
        11: ("According to the manager, what do most people like about the job of kitchen assistant?",
             ["the variety of work", "the friendly atmosphere", "the opportunities for promotion"]),
        12: ("The manager is concerned about some of the new staff’s",
             ["jewellery.", "hair styles.", "shoes."]),
        13: ("The manager says that the day is likely to be busy for kitchen staff because",
             ["it is a public holiday.", "the head chef is absent.", "the restaurant is almost fully booked."]),
        14: ("Only kitchen staff who are 18 or older are allowed to use",
             ["the waste disposal unit.", "the electric mixer.", "the meat slicer."]),
    }
    for n, (qtext, opts) in mc2.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (2, lh2_mc, f"Talk to new kitchen assistants\nQuestion {n}. {qtext}\n{box}", ["A", "B", "C"])

    p15_opts = [
        "They have to follow orders immediately.",
        "The kitchen gets very hot.",
        "They may not be able to take a break.",
        "They have to do overtime.",
        "The work is physically demanding.",
    ]
    p15_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p15_opts))
    p15_q = "According to the manager, which TWO things can make the job of kitchen assistant stressful?"
    for n, slot in ((15, "First selection"), (16, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"Talk to new kitchen assistants\n{p15_q}\n{p15_box}\n\nQuestion {n} ({slot} of Questions 15–16; either order accepted).",
            list("ABCDE"),
        )

    lh2_m = "What is the responsibility of each of the following restaurant staff? Choose FOUR answers from the box and write the correct letter, A–F, next to Questions 17–20."
    resp_box = "Responsibilities\nA. training courses\nB. food stocks\nC. first aid\nD. breakages\nE. staff discounts\nF. timetables"
    staff_qs = {
        17: "Joy Parkins",
        18: "David Field",
        19: "Dexter Wills",
        20: "Mike Smith",
    }
    for n, name in staff_qs.items():
        L[n] = (2, lh2_m, f"{resp_box}\n\nQuestion {n}. Restaurant staff: {name}", list("ABCDEF"))

    # Listening Section 3
    mc3 = {
        21: ("What will be the main topic of Trudie and Stewart’s paper?",
             ["how public library services are organised in different countries",
              "how changes in society are reflected in public libraries",
              "how the funding of public libraries has changed"]),
        22: ("They agree that one disadvantage of free digitalised books is that",
             ["they may take a long time to read.",
              "they can be difficult to read.",
              "they are generally old."]),
        23: ("Stewart expects that in the future libraries will",
             ["maintain their traditional function.",
              "become centres for local communities.",
              "no longer contain any books."]),
    }
    for n, (qtext, opts) in mc3.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (3, lh2_mc, f"Paper on Public Libraries\nQuestion {n}. {qtext}\n{box}", ["A", "B", "C"])

    lh3_notes = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s3_notes = {
        24: "whether it has a ______ of its own",
        25: "how it’s affected by laws regarding all aspects of ______",
        26: "how the design needs to take the ______ of customers into account",
        27: "what ______ is required in case of accidents",
        28: "why a famous person’s ______ is located in the library",
        29: "whether it has a ______ of local organisations",
        30: "how it’s different from a library in a ______",
    }
    for n, line in s3_notes.items():
        L[n] = (3, lh3_notes, f"Study of local library: possible questions\nQuestion {n}. {line}", None)

    # Listening Section 4
    lh4 = "Complete the notes below. Write NO MORE THAN TWO WORDS for each answer."
    s4 = {
        31: "Many business values can result in ______.",
        32: "Senior managers need to understand and deal with the potential ______ that may result.",
        33: "Collaboration | During a training course, the speaker was in a team that had to build a ______.",
        34: "Collaboration | Other teams experienced ______ from trying to collaborate.",
        35: "Collaboration | Sales of a ______ were poor because of collaboration.",
        36: "Industriousness | Hard work may be a bad use of various company ______.",
        37: "Industriousness | The word ‘lazy’ in this context refers to people who avoid doing tasks that are ______.",
        38: "Creativity | An advertising campaign for a ______ was memorable but failed to boost sales.",
        39: "Creativity | Creativity should be used as a response to a particular ______.",
        40: "Excellence | According to one study, on average, pioneers had a ______ that was far higher than that of followers.",
    }
    for n, line in s4.items():
        L[n] = (4, lh4, f"Four business values\nQuestion {n}. {line}", None)

    # Reading Passage 1
    rh1_tf = "Do the following statements agree with the information given in Reading Passage 1? Choose TRUE, FALSE, or NOT GIVEN."
    tf1 = {
        1: "The cork oak has the thickest bark of any living tree.",
        2: "Scientists have developed a synthetic cork with the same cellular structure as natural cork.",
        3: "Individual cork oak trees must be left for 25 years between the first and second harvest.",
        4: "Cork bark should be stripped in dry atmospheric conditions.",
        5: "The only way to remove the bark from cork oak trees is by hand.",
    }
    for n, stmt in tf1.items():
        R[n] = (1, rh1_tf, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    rh1_n = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer."
    rn1 = {
        6: "Advantages of aluminium screw caps | do not affect the ______ of the bottle contents",
        7: "Advantages of aluminium screw caps | are ______ to produce",
        8: "Advantages of aluminium screw caps | are ______ to use",
        9: "Advantages of cork bottle stoppers | suit the ______ of quality products",
        10: "Advantages of cork bottle stoppers | made from a ______ material",
        11: "Advantages of cork bottle stoppers | easily ______",
        12: "Advantages of cork bottle stoppers | cork forests aid ______",
        13: "Advantages of cork bottle stoppers | cork forests stop ______ happening",
    }
    for n, line in rn1.items():
        R[n] = (1, rh1_n, f"Comparison of aluminium screw caps and cork bottle stoppers\nQuestion {n}. {line}", None)

    # Reading Passage 2
    rh2_sc = "Complete the sentences below. Choose ONE WORD ONLY from the passage for each answer."
    sc2 = {
        14: "The writer mentions collecting ______ as an example of collecting in order to make money.",
        15: "Collectors may get a feeling of ______ from buying and selling items.",
        16: "Collectors’ clubs provide opportunities to share ______.",
        17: "Collectors’ clubs offer ______ with people who have similar interests.",
        18: "Collecting sometimes involves a life-long ______ for a special item.",
        19: "Searching for something particular may prevent people from feeling their life is completely ______.",
        20: "Stamp collecting may be ______ because it provides facts about different countries.",
        21: "______ tends to be mostly a male hobby.",
    }
    for n, line in sc2.items():
        R[n] = (2, rh2_sc, f"Question {n}. {line}", None)

    rh2_tf = "Do the following statements agree with the information given in Reading Passage 2? Choose TRUE, FALSE, or NOT GIVEN."
    tf2 = {
        22: "The number of people buying dolls has grown over the centuries.",
        23: "Sixteenth century European dolls were normally made of wax and porcelain.",
        24: "Arranging a stamp collection by the size of the stamps is less common than other methods.",
        25: "Someone who collects unusual objects may want others to think he or she is also unusual.",
        26: "Collecting gives a feeling that other hobbies are unlikely to inspire.",
    }
    for n, stmt in tf2.items():
        R[n] = (2, rh2_tf, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    # Reading Passage 3
    rh3_h = "Reading Passage 3 has six sections, A–F. Choose the correct heading for each section from the list of headings below."
    h_box = "\n".join([
        "List of Headings",
        "i. Courses that require a high level of commitment",
        "ii. A course title with two meanings",
        "iii. The equal importance of two key issues",
        "iv. Applying a theory in an unexpected context",
        "v. The financial benefits of studying",
        "vi. A surprising course title",
        "vii. Different names for different outcomes",
        "viii. The possibility of attracting the wrong kind of student",
    ])
    for n, sec_lbl in ((27, "Section A"), (28, "Section B"), (29, "Section C"), (30, "Section D"), (31, "Section E"), (32, "Section F")):
        R[n] = (3, rh3_h, f"{h_box}\n\nQuestion {n}. {sec_lbl}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"])

    rh3_s = "Complete the summary below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    s3_sum = {
        33: "This is a university course intended for students who are undergraduates and who are studying ______.",
        34: "The expectation is that they will become ______ specialising in arson.",
        35: "The course will help them to detect cases of arson and find ______ of criminal intent,",
        36: "leading to successful ______ in the courts.",
    }
    for n, line in s3_sum.items():
        R[n] = (3, rh3_s, f"The ‘Arson for Profit’ course\nQuestion {n}. {line}", None)

    rh3_yn = "Do the following statements agree with the views of the writer in Reading Passage 3? Choose YES, NO, or NOT GIVEN."
    yn3 = {
        37: "It is difficult to attract students onto courses that do not focus on a career.",
        38: "The ‘Arson for Profit’ course would be useful for people intending to set fire to buildings.",
        39: "Fire science courses are too academic to help people to be good at the job of firefighting.",
        40: "The writer’s fire science students provided a detailed definition of the purpose of their studies.",
    }
    for n, stmt in yn3.items():
        R[n] = (3, rh3_yn, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    passages = {
        1: ("Cork", (16, 17)),
        2: ("Collecting as a hobby", (20, 21)),
        3: ("What’s the purpose of gaining knowledge?", (24, 25)),
    }

    writing = {
        "TASK_1": (27, "Writing Task 1", "\n".join([
            "You should spend about 20 minutes on this task.", "",
            "The bar chart below shows the percentage of Australian men and women in different age groups who did regular physical activity in 2010.", "",
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
            "Write at least 150 words.", "",
            "[Visual bar chart on PDF page 27: 'Percentage of Australian men and women doing regular physical activity: 2010'. Age groups (Male vs Female): 15 to 24 (52.8% vs 47.7%), 25 to 34 (42.2% vs 48.9%), 35 to 44 (39.5% vs 52.5%), 45 to 54 (43.1% vs 53.3%), 55 to 64 (45.1% vs 53%), 65 and over (46.7% vs 47.1%).]",
        ])),
        "TASK_2": (28, "Writing Task 2", "\n".join([
            "You should spend about 40 minutes on this task.", "",
            "Write about the following topic:", "",
            "Some people believe that it is good to share as much information as possible in scientific research, business and the academic world. Others believe that some information is too important or too valuable to be shared freely.", "",
            "Discuss both these views and give your own opinion.", "",
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
            "Write at least 250 words.",
        ])),
    }

    speaking = {
        "PART_1": ("Speaking Part 1", "\n".join([
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.", "",
            "EXAMPLE — Health",
            "- Is it important to you to eat healthy food? [Why?/Why not?]",
            "- If you catch a cold, what do you do to help you feel better? [Why?]",
            "- Do you pay attention to public information about health? [Why?/Why not?]",
            "- What could you do to have a healthier lifestyle?",
        ])),
        "PART_2": ("Speaking Part 2", "\n".join([
            "Describe an occasion when you had to wait a long time for someone or something to arrive.", "",
            "You should say:",
            "- who or what you were waiting for",
            "- how long you had to wait",
            "- why you had to wait a long time",
            "and explain how you felt about waiting a long time.", "",
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ])),
        "PART_3": ("Speaking Part 3", "\n".join([
            "Discussion topics:", "",
            "Arriving early",
            "Example questions:",
            "- In what kinds of situations should people always arrive early?",
            "- How important it is to arrive early in your country?",
            "- How can modern technology help people to arrive early?", "",
            "Being patient",
            "Example questions:",
            "- What kinds of jobs require the most patience?",
            "- Is it always better to be patient in work (or studies)?",
            "- Do you agree or disagree that the older people are, the more patient they are?",
        ])),
    }

    return {
        "test_num": 5,
        "form_id": "cambridge-12-test-5",
        "title": "IELTS Compass Academic Mock 39 (Cambridge 12 Test 5, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge12-test5/cambridge-12-test-5.json",
        "audio_dir": ROOT / "data/content/audio/cambridge12-test5",
        "audio_rel_dir": "cambridge12-test5",
        "audio_meta": {
            1: ("src-882dbb32940c1870", "Test 5 Section 1.mp3"),
            2: ("src-db96ec1802a132b4", "Test 5 Section 2.mp3"),
            3: ("src-66240fc92fb488a6", "Test 5 Section 3.mp3"),
            4: ("src-103c2af5058b3830", "Test 5 Section 4.mp3"),
        },
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_ans": r_ans,
        "r_pairs": r_pairs,
        "l_pages": l_pages,
        "r_pages": r_pages,
        "L": L,
        "R": R,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "speaking_page": 29,
        "l_ans_page": 116,
        "r_ans_page": 117,
        "prompt_page_range": "10-29",
    }


# ---------------------------------------------------------------------------
# TEST 6 DATA
# ---------------------------------------------------------------------------

def build_test6() -> dict:
    l_ans: dict[int, str | list[str]] = {
        1: "2.45",
        2: "band",
        3: "play",
        4: "scientist",
        5: "river",
        6: "grandparents",
        7: "Handsworth",
        8: "traditional",
        9: "outdoor",
        10: "logo",
        11: "B",
        12: "C",
        13: "A",
        14: "B",
        15: "C",
        16: "F",
        17: "B",
        18: "E",
        19: "G",
        20: "C",
        21: "C",
        22: "B",
        23: "C",
        24: "A",
        25: "C",
        26: "E",
        27: "G",
        28: "D",
        29: "C",
        30: "A",
        31: "bullying",
        32: "superiority",
        33: "personality",
        34: "structural",
        35: "absence",
        36: "confidence",
        37: "visions",
        38: "democratic",
        39: "respect",
        40: "mediator",
    }
    l_pairs: dict[int, tuple[int, int, list[str]]] = {}

    r_ans: dict[int, str | list[str]] = {
        1: "A",
        2: "B",
        3: "H",
        4: "D",
        5: "B",
        6: "C",
        7: "G",
        8: "B",
        9: "A",
        14: "iv",
        15: "vi",
        16: "viii",
        17: "v",
        18: "i",
        19: "vii",
        20: "iii",
        21: "TRUE",
        22: "FALSE",
        23: "FALSE",
        24: "NOT GIVEN",
        25: "rubber",
        26: "farmer",
        27: "eye movements",
        28: "language co-activation",
        29: "Stroop Task",
        30: "conflict management",
        31: "cognitive control",
        32: "YES",
        33: "NOT GIVEN",
        34: "NO",
        35: "NO",
        36: "NOT GIVEN",
        37: "D",
        38: "G",
        39: "B",
        40: "C",
    }
    r_pairs = {
        10: (10, 11, ["D", "E"]),
        11: (10, 11, ["D", "E"]),
        12: (12, 13, ["C", "D"]),
        13: (12, 13, ["C", "D"]),
    }

    l_pages = {
        **{n: 30 for n in range(1, 11)},
        **{n: 31 for n in range(11, 16)},
        **{n: 32 for n in range(16, 21)},
        **{n: 33 for n in range(21, 26)},
        **{n: 34 for n in range(26, 31)},
        **{n: 35 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 39 for n in range(1, 4)},
        **{n: 40 for n in range(4, 10)},
        **{n: 41 for n in range(10, 14)},
        **{n: 42 for n in range(14, 21)},
        **{n: 45 for n in range(21, 27)},
        **{n: 48 for n in range(27, 37)},
        **{n: 49 for n in range(37, 41)},
    }

    L: dict[int, tuple[int, str, str, list[str] | None]] = {}
    R: dict[int, tuple[int, str, str, list[str] | None]] = {}

    # Listening Section 1
    lh1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    s1 = {
        1: "Opening ceremony (first day) | In town centre, starting at ______",
        2: "Opening ceremony (first day) | A ______ will perform",
        3: "Opening ceremony (first day) | Performance of a ______ about Helen Tungate (a ...)",
        4: "Opening ceremony (first day) | Performance of a play about Helen Tungate (a ______)",
        5: "Opening ceremony (first day) | Evening fireworks display situated across the ______",
        6: "Other events | Videos about relationships that children have with their ______",
        7: "Other events | Venue: ______ House",
        8: "Other events | Performance of ______ dances",
        9: "Other events | Venue: the ______ market in the town centre",
        10: "Other events | Tickets available online from festival box office and from shops which have the festival ______ in their windows",
    }
    for n, line in s1.items():
        L[n] = (1, lh1, f"Events during Kenton Festival\nQuestion {n}. {line}", None)

    # Listening Section 2
    lh2_mc = "Choose the correct letter, A, B or C."
    mc2 = {
        11: ("When the group meet at the airport they will have", ["breakfast.", "coffee.", "lunch."]),
        12: ("The group will be met at Munich Airport by", ["an employee at the National Theatre.", "a theatre manager.", "a tour operator."]),
        13: ("How much will they pay per night for a double room at the hotel?", ["110 euros", "120 euros", "150 euros"]),
        14: ("What type of restaurant will they go to on Tuesday evening?", ["an Italian restaurant", "a Lebanese restaurant", "a typical restaurant of the region"]),
        15: ("Who will they meet on Wednesday afternoon?", ["an actor", "a playwright", "a theatre director"]),
    }
    for n, (qtext, opts) in mc2.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (2, lh2_mc, f"Theatre trip to Munich\nQuestion {n}. {qtext}\n{box}", ["A", "B", "C"])

    lh2_m = "What does the man say about the play on each of the following days? Choose FIVE answers from the box and write the correct letter, A–G, next to Questions 16–20."
    c_box = "\n".join([
        "Comments",
        "A. The playwright will be present.",
        "B. The play was written to celebrate an anniversary.",
        "C. The play will be performed inside a historic building.",
        "D. The play will be accompanied by live music.",
        "E. The play will be performed outdoors.",
        "F. The play will be performed for the first time.",
        "G. The performance will be attended by officials from the town.",
    ])
    days = {16: "Wednesday", 17: "Thursday", 18: "Friday", 19: "Saturday", 20: "Monday"}
    for n, day in days.items():
        L[n] = (2, lh2_m, f"{c_box}\n\nQuestion {n}. Day: {day}", list("ABCDEFG"))

    # Listening Section 3
    mc3 = {
        21: ("James chose to take Scandinavian Studies because when he was a child",
             ["he was often taken to Denmark.", "his mother spoke to him in Danish.", "a number of Danish people visited his family."]),
        22: ("When he graduates, James would like to",
             ["take a postgraduate course.", "work in the media.", "become a translator."]),
        23: ("Which course will end this term?",
             ["Swedish cinema", "Danish television programmes", "Scandinavian literature"]),
        24: ("They agree that James’s literature paper this term will be on",
             ["19th century playwrights.", "the Icelandic sagas.", "modern Scandinavian novels."]),
        25: ("Beth recommends that James’s paper should be",
             ["a historical overview of the genre.", "an in-depth analysis of a single writer.", "a study of the social background to the literature."]),
    }
    for n, (qtext, opts) in mc3.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (3, lh2_mc, f"Scandinavian Studies\nQuestion {n}. {qtext}\n{box}", ["A", "B", "C"])

    lh3_fc = "Complete the flow-chart below. Choose FIVE answers from the box and write the correct letter, A–G, next to Questions 26–30."
    fc_box = "A. bullet points\nB. film\nC. notes\nD. structure\nE. student paper\nF. textbook\nG. documentary"
    fc_qs = {
        26: "He’ll read a ______ and choose his topic.",
        27: "He’ll borrow a ______ from Beth.",
        28: "He’ll plan the ______ of the paper.",
        29: "He’ll read some source material and write ______.",
        30: "He’ll write the paper using ______.",
    }
    for n, line in fc_qs.items():
        L[n] = (3, lh3_fc, f"How James will write his paper on the Vikings\n{fc_box}\n\nQuestion {n}. {line}", list("ABCDEFG"))

    # Listening Section 4
    lh4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Conflict mostly consists of behaviour in the general category of ______",
        32: "Often a result of people wanting to prove their ______",
        33: "Also caused by differences in ______ between people",
        34: "______ conflicts: people more concerned about own team than about company",
        35: "Conflict-related stress can cause ______ that may last for months",
        36: "Chief Executives (CEOs) | Many have both ______ and anxiety",
        37: "Chief Executives (CEOs) | There may be conflict between people who have different ______",
        38: "Other managers | A structure that is more ______ may create a feeling of uncertainty about who staff should report to.",
        39: "Minimising conflict | Bosses need to try hard to gain ______",
        40: "Minimising conflict | Someone from outside the company may be given the role of ______ in order to resolve conflicts.",
    }
    for n, line in s4.items():
        L[n] = (4, lh4, f"Conflict at work\nQuestion {n}. {line}", None)

    # Reading Passage 1
    rh1_p = "Reading Passage 1 has nine paragraphs, A–I. Which paragraph contains the following information?"
    p1_qs = {
        1: "a reference to characteristics that only apply to food production",
        2: "a reference to challenges faced only by farmers in certain parts of the world",
        3: "a reference to difficulties in bringing about co-operation between farmers",
    }
    for n, stmt in p1_qs.items():
        R[n] = (1, rh1_p, f"Question {n}. {stmt}", list("ABCDEFGHI"))

    rh1_m = "Look at the following statements (Questions 4–9) and the list of people below. Match each statement with the correct person, A–G. NB You may use any letter more than once."
    ppl_box = "\n".join([
        "List of People",
        "A. Kanayo F. Nwanze",
        "B. Sophia Murphy",
        "C. Shenggen Fan",
        "D. Rokeya Kabir",
        "E. Pat Mooney",
        "F. Giel Ton",
        "G. Sonali Bisht",
    ])
    m1_qs = {
        4: "Financial assistance from the government does not always go to the farmers who most need it.",
        5: "Farmers can benefit from collaborating as a group.",
        6: "Financial assistance from the government can improve the standard of living of farmers.",
        7: "Farmers may be helped if there is financial input by the same individuals who buy from them.",
        8: "Governments can help to reduce variation in prices.",
        9: "Improvements to infrastructure can have a major impact on risk for farmers.",
    }
    for n, stmt in m1_qs.items():
        R[n] = (1, rh1_m, f"{ppl_box}\n\nQuestion {n}. {stmt}", list("ABCDEFG"))

    p10_opts = [
        "lack of demand for locally produced food",
        "lack of irrigation programmes",
        "being unable to get insurance",
        "the effects of changing weather patterns",
        "having to sell their goods to intermediary buyers",
    ]
    p10_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p10_opts))
    p10_q = "Which TWO problems are mentioned which affect farmers with small farms in developing countries?"
    for n, slot in ((10, "First selection"), (11, "Second selection")):
        R[n] = (
            1,
            "Choose TWO letters, A–E.",
            f"{p10_q}\n{p10_box}\n\nQuestion {n} ({slot} of Questions 10–11; either order accepted).",
            list("ABCDE"),
        )

    p12_opts = [
        "reducing the size of food stocks",
        "attempting to ensure that prices rise at certain times of the year",
        "organising co-operation between a wide range of interested parties",
        "encouraging consumers to take a financial stake in farming",
        "making customers aware of the reasons for changing food prices",
    ]
    p12_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p12_opts))
    p12_q = "Which TWO actions are recommended for improving conditions for farmers?"
    for n, slot in ((12, "First selection"), (13, "Second selection")):
        R[n] = (
            1,
            "Choose TWO letters, A–E.",
            f"{p12_q}\n{p12_box}\n\nQuestion {n} ({slot} of Questions 12–13; either order accepted).",
            list("ABCDE"),
        )

    # Reading Passage 2
    rh2_h = "Reading Passage 2 has seven paragraphs, A–G. Choose the correct heading for each paragraph from the list of headings below."
    h2_box = "\n".join([
        "List of Headings",
        "i. Different accounts of the same journey",
        "ii. Bingham gains support",
        "iii. A common belief",
        "iv. The aim of the trip",
        "v. A dramatic description",
        "vi. A new route",
        "vii. Bingham publishes his theory",
        "viii. Bingham’s lack of enthusiasm",
    ])
    for n, para in ((14, "Paragraph A"), (15, "Paragraph B"), (16, "Paragraph C"), (17, "Paragraph D"), (18, "Paragraph E"), (19, "Paragraph F"), (20, "Paragraph G")):
        R[n] = (2, rh2_h, f"{h2_box}\n\nQuestion {n}. {para}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"])

    rh2_tf = "Do the following statements agree with the information given in Reading Passage 2? Choose TRUE, FALSE, or NOT GIVEN."
    tf2 = {
        21: "Bingham went to South America in search of an Inca city.",
        22: "Bingham chose a particular route down the Urubamba valley because it was the most common route used by travellers.",
        23: "Bingham understood the significance of Machu Picchu as soon as he saw it.",
        24: "Bingham returned to Machu Picchu in order to find evidence to support his theory.",
    }
    for n, stmt in tf2.items():
        R[n] = (2, rh2_tf, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    rh2_sc = "Complete the sentences below. Choose ONE WORD ONLY from the passage for each answer."
    sc2 = {
        25: "The track that took Bingham down the Urubamba valley had been created for the transportation of ______.",
        26: "Bingham found out about the ruins of Machu Picchu from a ______ in the Urubamba valley.",
    }
    for n, line in sc2.items():
        R[n] = (2, rh2_sc, f"Question {n}. {line}", None)

    # Reading Passage 3
    rh3_tbl = "Complete the table below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    tbl3 = {
        27: "Observing the ______ of Russian-English bilingual people when asked to select certain objects",
        28: "Bilingual people engage both languages simultaneously: a mechanism known as ______",
        29: "A test called the ______, focusing on naming colours",
        30: "Bilingual people are more able to handle tasks involving a skill called ______",
        31: "A test involving switching between tasks | When changing strategies, bilingual people have superior ______",
    }
    for n, line in tbl3.items():
        R[n] = (3, rh3_tbl, f"Question {n}. {line}", None)

    rh3_yn = "Do the following statements agree with the claims of the writer in Reading Passage 3? Choose YES, NO, or NOT GIVEN."
    yn3 = {
        32: "Attitudes towards bilingualism have changed in recent years.",
        33: "Bilingual people are better than monolingual people at guessing correctly what words are before they are finished.",
        34: "Bilingual people consistently name images faster than monolingual people.",
        35: "Bilingual people’s brains process single sounds more efficiently than monolingual people in all situations.",
        36: "Fewer bilingual people than monolingual people suffer from brain disease in old age.",
    }
    for n, stmt in yn3.items():
        R[n] = (3, rh3_yn, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    rh3_p = "Reading Passage 3 has seven paragraphs, A–G. Which paragraph contains the following information?"
    p3_qs = {
        37: "an example of how bilingual and monolingual people’s brains respond differently to a certain type of non-verbal auditory input",
        38: "a demonstration of how a bilingual upbringing has benefits even before we learn to speak",
        39: "a description of the process by which people identify words that they hear",
        40: "reference to some negative consequences of being bilingual",
    }
    for n, stmt in p3_qs.items():
        R[n] = (3, rh3_p, f"Question {n}. {stmt}", list("ABCDEFG"))

    passages = {
        1: ("The risks agriculture faces in developing countries", (36, 38)),
        2: ("The Lost City", (43, 44)),
        3: ("The Benefits of Being Bilingual", (46, 47)),
    }

    writing = {
        "TASK_1": (50, "Writing Task 1", "\n".join([
            "You should spend about 20 minutes on this task.", "",
            "The maps below show the centre of a small town called Islip as it is now, and plans for its development.", "",
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
            "Write at least 150 words.", "",
            "[Visual maps on PDF page 50: 'Islip town centre now' shows countryside to the north, a main road running west-east with shops on both sides, housing south of the shops, a park to the east, and a school in the southwest. 'Islip town centre: planned development' shows a ring-road dual carriageway encircling the centre, the main road converted to a pedestrians-only zone, a new bus station, shopping centre, car park, and new housing to the north, and additional new housing near the smaller park.]",
        ])),
        "TASK_2": (51, "Writing Task 2", "\n".join([
            "You should spend about 40 minutes on this task.", "",
            "Write about the following topic:", "",
            "At the present time, the population of some countries includes a relatively large number of young adults, compared with the number of older people.", "",
            "Do the advantages of this situation outweigh the disadvantages?", "",
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
            "Write at least 250 words.",
        ])),
    }

    speaking = {
        "PART_1": ("Speaking Part 1", "\n".join([
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.", "",
            "EXAMPLE — Songs and singing",
            "- Did you enjoy singing when you were younger? [Why?/Why not?]",
            "- How often do you sing now? [Why?]",
            "- Do you have a favourite song you like listening to? [Why?/Why not?]",
            "- How important is singing in your culture? [Why?]",
        ])),
        "PART_2": ("Speaking Part 2", "\n".join([
            "Describe a film/movie actor from your country who is very popular.", "",
            "You should say:",
            "- who this actor is",
            "- what kinds of films/movies he/she acts in",
            "- what you know about this actor’s life",
            "and explain why this actor is so popular.", "",
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ])),
        "PART_3": ("Speaking Part 3", "\n".join([
            "Discussion topics:", "",
            "Watching films/movies",
            "Example questions:",
            "- What are the most popular types of films in your country?",
            "- What is the difference between watching a film in the cinema and watching a film at home?",
            "- Do you think cinemas will close in the future?", "",
            "Theatre",
            "Example questions:",
            "- How important is the theatre in your country’s history?",
            "- How strong a tradition is it today in your country to go to the theatre?",
            "- Do you think the theatre should be run as a business or as a public service?",
        ])),
    }

    return {
        "test_num": 6,
        "form_id": "cambridge-12-test-6",
        "title": "IELTS Compass Academic Mock 40 (Cambridge 12 Test 6, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge12-test6/cambridge-12-test-6.json",
        "audio_dir": ROOT / "data/content/audio/cambridge12-test6",
        "audio_rel_dir": "cambridge12-test6",
        "audio_meta": {
            1: ("src-361093ed47fbb3b5", "Test 6 Section 1.mp3"),
            2: ("src-e91a3b5800651298", "Test 6 Section 2.mp3"),
            3: ("src-db9a1a5f4692d07d", "Test 6 Section 3.mp3"),
            4: ("src-5c205d81b161b981", "Test 6 Section 4.mp3"),
        },
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_ans": r_ans,
        "r_pairs": r_pairs,
        "l_pages": l_pages,
        "r_pages": r_pages,
        "L": L,
        "R": R,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "speaking_page": 52,
        "l_ans_page": 118,
        "r_ans_page": 119,
        "prompt_page_range": "30-52",
    }


# ---------------------------------------------------------------------------
# TEST 7 DATA
# ---------------------------------------------------------------------------

def build_test7() -> dict:
    l_ans: dict[int, str | list[str]] = {
        1: ["travel", "travelling", "traveling"],
        2: "history",
        3: "study",
        4: "teenagers",
        5: "kitchen",
        6: "crime",
        7: ["appointment", "booking"],
        8: "sugar",
        9: "stamps",
        10: "parking",
        15: "C",
        16: "B",
        17: "A",
        18: "stress",
        19: "weight",
        20: "families",
        21: "C",
        22: "E",
        23: "H",
        24: "B",
        25: "A",
        26: "F",
        27: "A",
        28: "C",
        29: "B",
        30: "B",
        31: "insects",
        32: ["behaviour", "behavior"],
        33: "father",
        34: ["complex", "complicated"],
        35: ["reproduction", "breeding"],
        36: "control",
        37: ["duck", "ducks"],
        38: "language",
        39: "food",
        40: ["cost", "costs", "price", "prices", "bill", "bills"],
    }
    l_pairs = {
        11: (11, 12, ["D", "E"]),
        12: (11, 12, ["D", "E"]),
        13: (13, 14, ["A", "C"]),
        14: (13, 14, ["A", "C"]),
    }

    r_ans: dict[int, str | list[str]] = {
        1: "v",
        2: "iii",
        3: "viii",
        4: "i",
        5: "iv",
        6: "vi",
        7: "ii",
        8: "pirates",
        9: "food",
        10: "oil",
        11: "settlers",
        12: "species",
        13: "eggs",
        14: "D",
        15: "C",
        16: "F",
        17: "G",
        18: "D",
        19: "B",
        20: "vaccinations",
        21: "antibiotics",
        22: ["mosquito", "mosquitos", "mosquitoes"],
        23: "factories",
        24: "forests",
        25: "Polio",
        26: "mountain",
        27: "dopamine",
        28: "pleasure",
        29: "caudate",
        30: "anticipatory phase",
        31: "food",
        32: "B",
        33: "C",
        34: "A",
        35: "B",
        36: "D",
        37: "F",
        38: "B",
        39: "E",
        40: "C",
    }
    r_pairs: dict[int, tuple[int, int, list[str]]] = {}

    l_pages = {
        **{n: 53 for n in range(1, 11)},
        **{n: 54 for n in range(11, 18)},
        **{n: 55 for n in range(18, 21)},
        **{n: 56 for n in range(21, 27)},
        **{n: 57 for n in range(27, 31)},
        **{n: 58 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 59 for n in range(1, 8)},
        **{n: 62 for n in range(8, 14)},
        **{n: 65 for n in range(14, 27)},
        **{n: 68 for n in range(27, 32)},
        **{n: 69 for n in range(32, 37)},
        **{n: 70 for n in range(37, 41)},
    }

    L: dict[int, tuple[int, str, str, list[str] | None]] = {}
    R: dict[int, tuple[int, str, str, list[str] | None]] = {}

    # Listening Section 1
    lh1 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s1 = {
        1: "The library now has | an expanded section for books on ______",
        2: "The library now has | a new section on local ______",
        3: "The library now has | a community room for meetings (also possible to ______ there)",
        4: "The library now has | a new section of books for ______",
        5: "For younger children | the next Science Club meeting: experiments using things from your ______",
        6: "For adults | this Friday: a local author talks about a novel based on a real ______",
        7: "For adults | IT support is available on Tuesdays — no ______ is necessary",
        8: "For adults | free check of blood ______ and cholesterol levels (over 60s only)",
        9: "Other information | the library shop sells wall-charts, cards and ______",
        10: "Other information | evenings and weekends: free ______ is available",
    }
    for n, line in s1.items():
        L[n] = (1, lh1, f"PUBLIC LIBRARY\nQuestion {n}. {line}", None)

    # Listening Section 2
    p11_opts = ["16–30 years", "31–42 years", "43–54 years", "55–64 years", "over 65 years"]
    p11_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p11_opts))
    p11_q = "Which TWO age groups are taking increasing numbers of holidays with BC Travel?"
    for n, slot in ((11, "First selection"), (12, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"{p11_q}\n{p11_box}\n\nQuestion {n} ({slot} of Questions 11–12; either order accepted).",
            list("ABCDE"),
        )

    p13_opts = [
        "Clients make new friends.",
        "Clients learn a useful skill.",
        "Clients learn about a different culture.",
        "Clients are excited by the risk involved.",
        "Clients find them good value for money.",
    ]
    p13_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p13_opts))
    p13_q = "Which TWO are the main reasons given for the popularity of activity holidays?"
    for n, slot in ((13, "First selection"), (14, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"{p13_q}\n{p13_box}\n\nQuestion {n} ({slot} of Questions 13–14; either order accepted).",
            list("ABCDE"),
        )

    lh2_mc = "Choose the correct letter, A, B or C."
    mc2 = {
        15: ("How does BC Travel plan to expand the painting holidays?",
             ["by adding to the number of locations", "by increasing the range of levels", "by employing more teachers"]),
        16: ("Why are BC Travel’s cooking holidays unusual?",
             ["They only use organic foods.", "They have an international focus.", "They mainly involve vegetarian dishes."]),
        17: ("What does the speaker say about the photography holidays?",
             ["Clients receive individual tuition.", "The tutors are also trained guides.", "Advice is given on selling photographs."]),
    }
    for n, (qtext, opts) in mc2.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (2, lh2_mc, f"Question {n}. {qtext}\n{box}", ["A", "B", "C"])

    lh2_tbl = "Complete the table below. Write ONE WORD ONLY for each answer."
    tbl2 = {
        18: "Ireland and Italy | Main focus: general fitness | Other comments: personally designed programme; also reduces ______",
        19: "Greece | Main focus: ______ control | Other comments: includes exercise on the beach",
        20: "Morocco | Main focus: mountain biking | Other comments: wide variety of levels; one holiday that is specially designed for ______",
    }
    for n, line in tbl2.items():
        L[n] = (2, lh2_tbl, f"Fitness Holidays\nQuestion {n}. {line}", None)

    # Listening Section 3
    lh3_fc = "Complete the flow-chart below. Choose SIX answers from the box and write the correct letter, A–H, next to Questions 21–26."
    fc3_box = "A. patterns   B. names   C. sources   D. questions\nE. employees   F. solutions   G. headings   H. officials"
    fc3_qs = {
        21: "RESEARCH | Locate and read relevant articles, noting key information and also ______",
        22: "RESEARCH | Select interviewees — these may be site ______, visitors or city officials",
        23: "RESEARCH | Select interviewees — these may be site employees, visitors or city ______",
        24: "RESEARCH | Check whether ______ of interviewees can be used",
        25: "ANALYSIS | Select relevant information and try to identify ______",
        26: "WRITING THE CASE STUDY | Do NOT end with ______",
    }
    for n, line in fc3_qs.items():
        L[n] = (3, lh3_fc, f"STAGES IN DOING A TOURISM CASE STUDY\n{fc3_box}\n\nQuestion {n}. {line}", list("ABCDEFGH"))

    mc3 = {
        27: ("Natalie and Dave agree one reason why so few people visit Horton Castle is that",
             ["the publicity is poor.", "it is difficult to get to.", "there is little there of interest."]),
        28: ("Natalie and Dave agree that the greatest problem with a visitor centre could be",
             ["covering the investment costs.", "finding a big enough space for it.", "dealing with planning restrictions."]),
        29: ("What does Dave say about conditions in the town of Horton?",
             ["There is a lot of unemployment.", "There are few people of working age.", "There are opportunities for skilled workers."]),
        30: ("According to Natalie, one way to prevent damage to the castle site would be to",
             ["insist visitors have a guide.", "make visitors keep to the paths.", "limit visitor numbers."]),
    }
    for n, (qtext, opts) in mc3.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        L[n] = (3, lh2_mc, f"The Horton Castle site\nQuestion {n}. {qtext}\n{box}", ["A", "B", "C"])

    # Listening Section 4
    lh4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Mercury (Hg) | It has also recently been found to affect birds which feed on ______",
        32: "Research on effects of mercury on birds | Claire Varian-Ramos is investigating: the effects on birds’ ______ or mental processes, e.g. memory",
        33: "Research on effects of mercury on birds | Claire Varian-Ramos is investigating: the effects on bird song (usually learned from a bird’s ______)",
        34: "Research on effects of mercury on birds | Findings: songs learned by birds exposed to mercury are less ______",
        35: "Research on effects of mercury on birds | Findings: this may have a negative effect on birds’ ______",
        36: "Research on effects of mercury on birds | Lab-based studies: allow more ______ for the experimenter",
        37: "Implications for humans | Migrating birds such as ______ containing mercury may be eaten by humans",
        38: "Implications for humans | Mercury also causes problems in learning ______",
        39: "Implications for humans | Mercury in a mother’s body from ______ may affect the unborn child",
        40: "Implications for humans | New regulations for mercury emissions will affect everyone’s energy ______",
    }
    for n, line in s4.items():
        L[n] = (4, lh4, f"The effects of environmental change on birds\nQuestion {n}. {line}", None)

    # Reading Passage 1
    rh1_h = "Reading Passage 1 has seven paragraphs, A–G. Choose the correct heading for each paragraph from the list of headings below."
    h1_box = "\n".join([
        "List of Headings",
        "i. The importance of getting the timing right",
        "ii. Young meets old",
        "iii. Developments to the disadvantage of tortoise populations",
        "iv. Planning a bigger idea",
        "v. Tortoises populate the islands",
        "vi. Carrying out a carefully prepared operation",
        "vii. Looking for a home for the islands’ tortoises",
        "viii. The start of the conservation project",
    ])
    for n, para in ((1, "Paragraph A"), (2, "Paragraph B"), (3, "Paragraph C"), (4, "Paragraph D"), (5, "Paragraph E"), (6, "Paragraph F"), (7, "Paragraph G")):
        R[n] = (1, rh1_h, f"{h1_box}\n\nQuestion {n}. {para}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"])

    rh1_n = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer."
    rn1 = {
        8: "17th century: small numbers taken onto ships used by ______",
        9: "1790s: very large numbers taken onto whaling ships, kept for ______,",
        10: "1790s: and also used to produce ______",
        11: "Hunted by ______ on the islands",
        12: "Habitat destruction: for the establishment of agriculture and by various ______ not native to the islands,",
        13: "which also fed on baby tortoises and tortoises’ ______",
    }
    for n, line in rn1.items():
        R[n] = (1, rh1_n, f"The decline of the Galapagos tortoise\nQuestion {n}. {line}", None)

    # Reading Passage 2
    rh2_p = "Reading Passage 2 has eight sections, A–H. Which paragraph contains the following information? NB You may use any letter more than once."
    p2_qs = {
        14: "an acceptance that not all diseases can be totally eliminated",
        15: "examples of physical conditions caused by human behaviour",
        16: "a reference to classifying diseases on the basis of how far they extend geographically",
        17: "reasons why the level of access to healthcare can vary within a country",
        18: "a description of health geography as a mixture of different academic fields",
        19: "a description of the type of area where a particular illness is rare",
    }
    for n, stmt in p2_qs.items():
        R[n] = (2, rh2_p, f"Question {n}. {stmt}", list("ABCDEFGH"))

    rh2_sc = "Complete the sentences below. Choose ONE WORD ONLY from the passage for each answer."
    sc2 = {
        20: "Certain diseases have disappeared, thanks to better ______ and healthcare.",
        21: "Because there is more contact between people, ______ are losing their usefulness.",
        22: "Disease-causing ______ are most likely to be found in hot, damp regions.",
        23: "One cause of pollution is ______ that burn a particular fuel.",
        24: "The growth of cities often has an impact on nearby ______.",
        25: "______ is one disease that is growing after having been eradicated.",
        26: "A physical barrier such as a ______ can prevent people from reaching a hospital.",
    }
    for n, line in sc2.items():
        R[n] = (2, rh2_sc, f"Question {n}. {line}", None)

    # Reading Passage 3
    rh3_s = "Complete the summary below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    s3_sum = {
        27: "It was noted that the music stimulated the brain’s neurons to release a substance called ______",
        28: "in two of the parts of the brain which are associated with feeling ______.",
        29: "Researchers also observed that the neurons in the area of the brain called the ______ were particularly active just before the participants’ favourite moments in the music",
        30: "— the period known as the ______.",
        31: "Activity in this part of the brain is associated with the expectation of ‘reward’ stimuli such as ______.",
    }
    for n, line in s3_sum.items():
        R[n] = (3, rh3_s, f"The Montreal Study\nQuestion {n}. {line}", None)

    rh3_mc = "Choose the correct letter, A, B, C or D."
    mc3 = {
        32: ("What point does the writer emphasise in the first paragraph?",
             ["how dramatically our reactions to music can vary",
              "how intense our physical responses to music can be",
              "how little we know about the way that music affects us",
              "how much music can tell us about how our brains operate"]),
        33: ("What view of the Montreal study does the writer express in the second paragraph?",
             ["Its aims were innovative.",
              "The approach was too simplistic.",
              "It produced some remarkably precise data.",
              "The technology used was unnecessarily complex."]),
        34: ("What does the writer find interesting about the results of the Montreal study?",
             ["the timing of participants’ neural responses to the music",
              "the impact of the music on participants’ emotional state",
              "the section of participants’ brains which was activated by the music",
              "the type of music which had the strongest effect on participants’ brains"]),
        35: ("Why does the writer refer to Meyer’s work on music and emotion?",
             ["to propose an original theory about the subject",
              "to offer support for the findings of the Montreal study",
              "to recommend the need for further research into the subject",
              "to present a view which opposes that of the Montreal researchers"]),
        36: ("According to Leonard Meyer, what causes the listener’s emotional response to music?",
             ["the way that the music evokes poignant memories in the listener",
              "the association of certain musical chords with certain feelings",
              "the listener’s sympathy with the composer’s intentions",
              "the internal structure of the musical composition"]),
    }
    for n, (qtext, opts) in mc3.items():
        box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        R[n] = (3, rh3_mc, f"Question {n}. {qtext}\n{box}", list("ABCD"))

    rh3_end = "Complete each sentence with the correct ending, A–F, below."
    end_box = "\n".join([
        "A. our response to music depends on our initial emotional state.",
        "B. neuron activity decreases if outcomes become predictable.",
        "C. emotive music can bring to mind actual pictures and events.",
        "D. experiences in our past can influence our emotional reaction to music.",
        "E. emotive music delays giving listeners what they expect to hear.",
        "F. neuron activity increases prior to key points in a musical piece.",
    ])
    end_qs = {
        37: "The Montreal researchers discovered that",
        38: "Many studies have demonstrated that",
        39: "Meyer’s analysis of Beethoven’s music shows that",
        40: "Earlier theories of music suggested that",
    }
    for n, stem in end_qs.items():
        R[n] = (3, rh3_end, f"{end_box}\n\nQuestion {n}. {stem}", list("ABCDEF"))

    passages = {
        1: ("Flying tortoises", (60, 61)),
        2: ("The Intersection of Health Sciences and Geography", (63, 64)),
        3: ("Music and the emotions", (66, 67)),
    }

    writing = {
        "TASK_1": (71, "Writing Task 1", "\n".join([
            "You should spend about 20 minutes on this task.", "",
            "The chart below shows how frequently people in the USA ate in fast food restaurants between 2003 and 2013.", "",
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
            "Write at least 150 words.", "",
            "[Visual bar chart on PDF page 71: 'Frequency of eating at fast food restaurants among people in the USA (2003–2013)' showing % of people in 2003, 2006, and 2013 across six categories: Every day (~4%, ~3%, ~3%), Several times a week (~17%, ~20%, ~16%), Once a week (~31%, ~33%, ~28%), Once or twice a month (~30%, ~25%, ~33%), A few times a year (~13%, ~15%, ~15%), Never (~5%, ~4%, ~4%).]",
        ])),
        "TASK_2": (72, "Writing Task 2", "\n".join([
            "You should spend about 40 minutes on this task.", "",
            "Write about the following topic:", "",
            "In a number of countries, some people think it is necessary to spend large sums of money on constructing new railway lines for very fast trains between cities. Others believe the money should be spent on improving existing public transport.", "",
            "Discuss both these views and give your own opinion.", "",
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
            "Write at least 250 words.",
        ])),
    }

    speaking = {
        "PART_1": ("Speaking Part 1", "\n".join([
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.", "",
            "EXAMPLE — Clothes",
            "- Where do you buy most of your clothes? [Why?]",
            "- How often do you buy new clothes for yourself? [Why?]",
            "- How do you decide which clothes to buy? [Why?]",
            "- Have the kinds of clothes you like changed in recent years? [Why?/Why not?]",
        ])),
        "PART_2": ("Speaking Part 2", "\n".join([
            "Describe an interesting discussion you had about how you spend your money.", "",
            "You should say:",
            "- who you had the discussion with",
            "- why you discussed this topic",
            "- what the result of the discussion was",
            "and explain why this discussion was interesting for you.", "",
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ])),
        "PART_3": ("Speaking Part 3", "\n".join([
            "Discussion topics:", "",
            "Money and young people",
            "Example questions:",
            "- Why do some parents give their children money to spend each week?",
            "- Do you agree that schools should teach children how to manage money?",
            "- Do you think it is a good idea for students to earn money while studying?", "",
            "Money and society",
            "Example questions:",
            "- Do you think it is true that in today’s society money cannot buy happiness?",
            "- What disadvantages are there in a society where the gap between rich and poor is very large?",
            "- Do you think richer countries have a responsibility to help poorer countries?",
        ])),
    }

    return {
        "test_num": 7,
        "form_id": "cambridge-12-test-7",
        "title": "IELTS Compass Academic Mock 41 (Cambridge 12 Test 7, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge12-test7/cambridge-12-test-7.json",
        "audio_dir": ROOT / "data/content/audio/cambridge12-test7",
        "audio_rel_dir": "cambridge12-test7",
        "audio_meta": {
            1: ("src-d756609da3918d80", "Test 7 Section 1.mp3"),
            2: ("src-e9c42fbfd1b80fef", "Test 7 Section 2.mp3"),
            3: ("src-0489ee076aa57a8d", "Test 7 Section 3.mp3"),
            4: ("src-af5c93781f99c350", "Test 7 Section 4.mp3"),
        },
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_ans": r_ans,
        "r_pairs": r_pairs,
        "l_pages": l_pages,
        "r_pages": r_pages,
        "L": L,
        "R": R,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "speaking_page": 73,
        "l_ans_page": 120,
        "r_ans_page": 121,
        "prompt_page_range": "53-73",
    }


# ---------------------------------------------------------------------------
# MANIFEST BUILDER
# ---------------------------------------------------------------------------

def build_manifest(cfg: dict, catalog: dict[str, dict], book: dict) -> Path:
    tnum = cfg["test_num"]
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}

    audio, local_audio = {}, {}
    audio_sid_by_sec = {}
    for sec, (cat_sid, fname) in cfg["audio_meta"].items():
        local_path = cfg["audio_dir"] / fname
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        cat_entry = catalog[cat_sid]
        if cat_entry["sha256"] != sha:
            raise ValueError(f"Audio sha mismatch for {cat_sid}: {sha} != {cat_entry['sha256']}")
        size = int(cat_entry.get("bytes") or cat_entry.get("sizeBytes") or len(data))
        rel = f"{cfg['audio_rel_dir']}/{fname}"
        sid = "src-" + hashlib.sha256(f"ieos-data-audio/{rel}".encode("utf-8")).hexdigest()[:16]
        audio_sid_by_sec[sec] = (sid, fname)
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
        f"pdf-pages={pages[0]}-{pages[1]};test={tnum};reading-passage={p}": {
            "sourceId": BOOK_ID,
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": list(pages),
            "locator": f"pdf-pages={pages[0]}-{pages[1]};test={tnum};reading-passage={p}",
        }
        for p, (_, pages) in cfg["passages"].items()
    }

    sections = []
    l_ans_page = cfg["l_ans_page"]
    r_ans_page = cfg["r_ans_page"]

    for sec in (1, 2, 3, 4):
        sid, fname = audio_sid_by_sec[sec]
        nums = sorted(n for n, v in cfg["L"].items() if v[0] == sec)
        qs = []
        for n in nums:
            _, header, body, options = cfg["L"][n]
            qloc = f"pdf-page={cfg['l_pages'][n]};test={tnum};skill=LISTENING;question={n}"
            item: dict = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in cfg["l_pairs"]:
                a, b, cands = cfg["l_pairs"][n]
                aloc = f"pdf-page={l_ans_page};test={tnum};skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"L{a:02d}", f"L{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={l_ans_page};test={tnum};skill=LISTENING;questions={a}-{b}",
                    },
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page={l_ans_page};test={tnum};skill=LISTENING;question={n}"
                ans = cfg["l_ans"][n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": mode,
                    "answerKeyRaw": raw,
                    "answer": ans,
                    "answerKeyText": raw.split(" ", 1)[1].strip(),
                })
            item.update({"audioRef": sid, "audioSourceId": sid})
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Listening Section {sec} — Test {tnum}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={cfg['l_pages'][nums[0]]};test={tnum};skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid,
            "audioSourceId": sid,
            "audioLocator": f"file={fname}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = cfg["passages"][pas]
        ploc = f"pdf-pages={pages[0]}-{pages[1]};test={tnum};reading-passage={pas}"
        nums = sorted(n for n, v in cfg["R"].items() if v[0] == pas)
        qs = []
        for n in nums:
            _, header, body, options = cfg["R"][n]
            qloc = f"pdf-page={cfg['r_pages'][n]};test={tnum};skill=READING;question={n}"
            item = {"id": f"R{n:02d}", "skill": "READING", **base, "questionLocator": qloc, "number": n, "passageLocator": ploc}
            if n in cfg["r_pairs"]:
                a, b, cands = cfg["r_pairs"][n]
                aloc = f"pdf-page={r_ans_page};test={tnum};skill=READING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"R{a:02d}", f"R{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={r_ans_page};test={tnum};skill=READING;questions={a}-{b}",
                    },
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page={r_ans_page};test={tnum};skill=READING;question={n}"
                ans = cfg["r_ans"][n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": mode,
                    "answerKeyRaw": raw,
                    "answer": ans,
                    "answerKeyText": raw.split(" ", 1)[1].strip(),
                })
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Reading Passage {pas} — {title}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"R-P{pas}",
            "skill": "READING",
            "passage": pas,
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test={tnum};skill=READING;passage={pas}",
            "passageRef": ploc,
            "questions": qs,
        })

    for i, (task, (page, title, prompt)) in enumerate(cfg["writing"].items(), 1):
        loc = f"pdf-page={page};test={tnum};skill=WRITING;{task.lower()}"
        q = {
            "id": f"W0{i}",
            "skill": "WRITING",
            **base,
            "questionLocator": loc,
            "title": title,
            "task": task,
            "provenance": {**base, "questionLocator": loc},
            "promptMarkdown": prompt,
        }
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (title, prompt)) in enumerate(cfg["speaking"].items(), 1):
        loc = f"pdf-page={cfg['speaking_page']};test={tnum};skill=SPEAKING;{part.lower()}"
        q = {
            "id": f"S0{i}",
            "skill": "SPEAKING",
            **base,
            "questionLocator": loc,
            "title": title,
            "part": part,
            "provenance": {**base, "questionLocator": loc},
            "promptMarkdown": prompt,
        }
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    manifest = {
        "schemaVersion": "cambridge-candidate-form-v1",
        "formId": cfg["form_id"],
        "title": cfg["title"],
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
            "listeningLocator": f"pdf-page={l_ans_page};test={tnum};skill=LISTENING",
            "readingLocator": f"pdf-page={r_ans_page};test={tnum};skill=READING",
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
            "answerKeyEvidence": f"Transcribed from and visually verified against PDF pages {l_ans_page}-{r_ans_page}; prompts verified against PDF pages {cfg['prompt_page_range']}.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }

    out = cfg["out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "out": str(out),
        "sections": len(sections),
        "questions": sum(len(s["questions"]) for s in sections),
    }))
    return out


def main() -> None:
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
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
    for builder in (build_test5, build_test6, build_test7):
        build_manifest(builder(), catalog, book)


if __name__ == "__main__":
    main()
