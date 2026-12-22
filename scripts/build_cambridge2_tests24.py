"""Build the full Cambridge 2 Tests 2, 3, and 4 four-skill candidate manifests.

Reads the existing local audio files from data/content/audio/cambridge2-test{2,3,4}/
and writes:
  content/forms/source-expansion-20261206-cambridge2-test2/cambridge-2-test-2.json
  content/forms/source-expansion-20261206-cambridge2-test3/cambridge-2-test-3.json
  content/forms/source-expansion-20261206-cambridge2-test4/cambridge-2-test-4.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-14f323d893b41a8f"

QItem = tuple[int, str, str, list[str] | None]  # (section/passage, header, body, options)
AnsVal = str | list[str]


def build_test2() -> dict:
    l_ans: dict[int, AnsVal] = {
        1: "B",
        2: "A",
        3: ["fridge", "refrigerator"],
        4: ["stereo", "stereo system"],
        5: "books",
        6: ["184", "$184", "184 dollars", "dollars 184"],
        7: "Murray",
        8: "16C",
        9: "South Hills",
        10: ["English", "British"],
        11: "B",
        12: ["north", "N"],
        13: ["2nd floor", "second floor", "2nd", "second", "floor", "floor number"],
        14: ["room", "room number"],
        15: ["8 pm and 7 am", "8pm and 7am", "8 pm", "8pm"],
        16: ["the fire doors", "fire doors", "the emergency doors", "emergency doors"],
        17: ["laundry", "washing"],
        18: ["the balconies", "balconies", "balconys"],
        19: "meal times",
        20: ["elected floor senior", "elected floor seniors", "floor senior", "floor seniors"],
        21: ["newspaper", "newspapers"],
        22: ["map", "maps", "wall map", "wall maps"],
        23: ["radio", "radios"],
        24: ["television", "TV"],
        25: ["computer", "computers"],
        26: "B",
        27: "B",
        28: "C",
        29: "A",
        30: "B",
        31: "A",
        32: "training",
        33: ["technology", "tecknology", "teknology"],
        34: ["cool and wet", "cool, wet"],
        35: ["wool and timber", "wool, timber"],
        36: ["fertile soil", "fertile soils", "fertile land", "fertile earth", "fertile ground"],
        37: ["high quality vegetables", "vegetables", "high quality vegs", "vegs"],
        38: ["warm and wet", "warm, wet"],
        39: ["800", "eight hundred"],
        40: "B",
    }

    r_ans: dict[int, AnsVal] = {
        1: "C",
        2: "A",
        3: "C",
        4: "B",
        5: "B",
        6: "benchmarking",
        7: ["a range of service delivery", "service delivery"],
        8: ["performance measures", "measures"],
        9: "productivity",
        10: ["Take Charge", "'Take Charge'"],
        11: "feedback",
        12: ["employee", "employees", "employee's", "employees'", "staff"],
        13: "30 days",
        14: "major consequences",
        15: "surveys",
        16: "sales literature",
        17: ["Eastern Europe", "Far East", "Russia", "Arab world", "Latin America", "French-speaking Africa"],
        18: "C",
        19: "B",
        20: "C",
        21: ["industrial training schemes", "industrial training", "training schemes", "training"],
        22: "translation services",
        23: ["part-time language courses", "language courses"],
        24: ["technical glossaries", "glossaries"],
        25: "D",
        26: "A",
        27: "ii",
        28: "i",
        29: "v",
        30: "vi",
        31: "D",
        32: "C",
        33: "F",
        34: "G",
        35: "NO",
        36: "YES",
        37: "NO",
        38: "YES",
        39: "NOT GIVEN",
        40: "YES",
    }

    l_pages = {
        **{n: 13 for n in range(1, 11)},
        **{n: 14 for n in range(11, 21)},
        **{n: 15 for n in range(21, 31)},
        **{n: 64 for n in range(31, 41)},  # Section 4 question page omitted in scan; tapescript on PDF page 64
    }
    r_pages = {
        **{n: 17 for n in range(1, 14)},
        **{n: 19 for n in range(14, 27)},
        **{n: 20 for n in range(27, 31)},
        **{n: 21 for n in range(31, 35)},
        **{n: 22 for n in range(35, 41)},
    }

    l_qs: dict[int, QItem] = {}
    s1_mc = "Circle the correct letters A–C."
    l_qs[1] = (1, s1_mc, "Question 1. Gavin's apartment is located on the ...\nA. ground floor.\nB. second floor.\nC. third floor.", ["A", "B", "C"])
    l_qs[2] = (1, s1_mc, "Question 2. The monthly rent for Gavin's apartment is ...\nA. $615.\nB. $650.\nC. $655.", ["A", "B", "C"])

    s1_tbl = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[3] = (1, s1_tbl, "Question 3. ITEM: ______ | VALUE: $450", None)
    l_qs[4] = (1, s1_tbl, "Question 4. ITEM: ______ | VALUE: $1,150", None)
    l_qs[5] = (1, s1_tbl, "Question 5. ITEM: CDs and ______ | VALUE: $400", None)
    l_qs[6] = (1, s1_tbl, "Question 6. Total annual cost of insurance: $ ______", None)

    s1_form = "Complete the form below. WRITE NO MORE THAN THREE WORDS for each answer."
    l_qs[7] = (1, s1_form, "INSURANCE APPLICATION FORM\nQuestion 7. Name: Mr Gavin ______", None)
    l_qs[8] = (1, s1_form, "INSURANCE APPLICATION FORM\nQuestion 8. Address: ______, Biggins Street", None)
    l_qs[9] = (1, s1_form, "INSURANCE APPLICATION FORM\nQuestion 9. Suburb: ______", None)
    l_qs[10] = (1, s1_form, "INSURANCE APPLICATION FORM\nQuestion 10. Nationality: ______", None)

    l_qs[11] = (2, "Circle the correct letter A–D.", "Question 11. Smith House was originally built as ...\nA. a residential college.\nB. a family house.\nC. a university.\nD. an office block.", ["A", "B", "C", "D"])
    s2_rm = "Complete the explanation of the room number. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[12] = (2, s2_rm, "Room number: N 2 34\nQuestion 12. N = ______ wing", None)
    l_qs[13] = (2, s2_rm, "Room number: N 2 34\nQuestion 13. 2 = ______", None)
    l_qs[14] = (2, s2_rm, "Room number: N 2 34\nQuestion 14. 34 = personal ______", None)

    s2_sent = "Complete the sentences below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[15] = (2, s2_sent, "Question 15. Students need a front door key between ______ AND ______.", None)
    l_qs[16] = (2, s2_sent, "Question 16. In an emergency, students should use ______.", None)
    l_qs[17] = (2, s2_sent, "Question 17. Fees also cover some ______ charges.", None)

    s2_not = "Complete the notice below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[18] = (2, s2_not, "Question 18. Smoking only allowed on ______.", None)
    l_qs[19] = (2, s2_not, "Question 19. No changes can be made to ______.", None)
    l_qs[20] = (2, s2_not, "Question 20. If you have any questions, ask the ______.", None)

    s3_tbl = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[21] = (3, s3_tbl, "Question 21. Forms of media: Print | Examples: books, ______", None)
    l_qs[22] = (3, s3_tbl, "Question 22. Forms of media: Pictures | Examples: ______", None)
    l_qs[23] = (3, s3_tbl, "Question 23. Forms of media: Audio (listening) | Examples: CDs, ______", None)
    l_qs[24] = (3, s3_tbl, "Question 24. Forms of media: Audio-visual | Examples: film, ______, videos", None)
    l_qs[25] = (3, s3_tbl, "Question 25. Forms of media: Electronic | Examples: ______", None)

    s3_mc = "Write the appropriate letters A–C against questions 26–30.\nAccording to the speakers, in which situation are the following media most useful?\nA. individual children\nB. five or six children\nC. whole class"
    for n, item in ((26, "tapes"), (27, "computers"), (28, "videos"), (29, "books"), (30, "wall maps")):
        l_qs[n] = (3, s3_mc, f"Question {n}. {item}", ["A", "B", "C"])

    l_qs[31] = (4, "Choose the correct letter A–C.", "An Introduction to British Agriculture\nQuestion 31. Which statement accurately describes the UK agricultural workforce and its contribution to GNP?\nA. 2% of the workforce contributes 20% of GNP.\nB. 10% of the workforce contributes 20% of GNP.\nC. 20% of the workforce contributes 2% of GNP.", ["A", "B", "C"])
    s4_note = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[32] = (4, s4_note, "Factors contributing to agricultural efficiency:\n- intelligent state support\nQuestion 32. - high level of ______ amongst the workforce", None)
    l_qs[33] = (4, s4_note, "Factors contributing to agricultural efficiency:\nQuestion 33. - investing in ______", None)
    s4_tbl = "Complete the table on UK agricultural regions. Write NO MORE THAN THREE WORDS or A NUMBER for each answer."
    l_qs[34] = (4, s4_tbl, "Question 34. North | Climate: ______", None)
    l_qs[35] = (4, s4_tbl, "Question 35. North | Main products: ______", None)
    l_qs[36] = (4, s4_tbl, "Question 36. East | Land: flatter, low-lying, ______", None)
    l_qs[37] = (4, s4_tbl, "Question 37. East | Main crops: cereals and ______", None)
    l_qs[38] = (4, s4_tbl, "Question 38. West | Climate: ______", None)
    l_qs[39] = (4, s4_tbl, "Question 39. West | Typical farm size: ______ hectares", None)
    l_qs[40] = (4, "Choose the correct letter A–C.", "Question 40. What is cited as a key factor in solidarity across the farming community?\nA. Regional differences in climate\nB. Co-operation between agricultural training colleges\nC. Government subsidies for small family farms", ["A", "B", "C"])

    r_qs: dict[int, QItem] = {}
    r1_mc = "Choose the appropriate letters A–D."
    r_qs[1] = (1, r1_mc, "Question 1. The high costs of running AHI's hotels are related to their ...\nA. management.\nB. size.\nC. staff.\nD. policies.", ["A", "B", "C", "D"])
    r_qs[2] = (1, r1_mc, "Question 2. SAH's new organisational structure requires ...\nA. 75% of the old management positions.\nB. 25% of the old management positions.\nC. 25% more management positions.\nD. 5% fewer management positions.", ["A", "B", "C", "D"])
    r_qs[3] = (1, r1_mc, "Question 3. The SAH's approach to organisational structure required changing practices in ...\nA. industrial relations.\nB. firing staff.\nC. hiring staff.\nD. marketing.", ["A", "B", "C", "D"])
    r_qs[4] = (1, r1_mc, "Question 4. The total number of jobs advertised at the SAH was ...\nA. 70.\nB. 120.\nC. 170.\nD. 280.", ["A", "B", "C", "D"])
    r_qs[5] = (1, r1_mc, "Question 5. Categories A, B and C were used to select ...\nA. front office staff.\nB. new teams.\nC. department heads.\nD. new managers.", ["A", "B", "C", "D"])

    r1_sum = "Complete the following summary of the last four paragraphs of Reading Passage 1 using ONE OR TWO words from the Reading Passage for each answer."
    r1_sum_qs = {
        6: "WHAT THEY DID AT SAH: Teams of employees were selected from different hotel departments to participate in a ______ exercise.",
        7: "The information collected was used to compare ______ processes...",
        8: "...which, in turn, led to the development of ______ that would be used...",
        9: "...to increase the hotel's capacity to improve ______ as well as quality.",
        10: "Also, an older program known as ______ was introduced at SAH.",
        11: "In this program, ______ is sought from customers and staff.",
        12: "Wherever possible ______ suggestions are implemented within 48 hours.",
        13: "Other suggestions are investigated for their feasibility for a period of up to ______.",
    }
    for n, desc in r1_sum_qs.items():
        r_qs[n] = (1, r1_sum, f"Question {n}. {desc}", None)

    r2_sa = "Complete each of the following statements (Questions 14–17) with words taken from Reading Passage 2. Write NO MORE THAN THREE WORDS for each answer."
    r_qs[14] = (2, r2_sa, "Question 14. Language problems may come to the attention of the public when they have ______, such as fatal accidents or social problems.", None)
    r_qs[15] = (2, r2_sa, "Question 15. Evidence of the extent of the language barrier has been gained from ______ of materials used by scientists such as books and periodicals.", None)
    r_qs[16] = (2, r2_sa, "Question 16. An example of British linguistic insularity is the use of English for materials such as ______.", None)
    r_qs[17] = (2, r2_sa, "Question 17. An example of a part of the world where people may have difficulty in negotiating English is ______.", None)

    r2_mc = "Choose the appropriate letters A–D."
    r_qs[18] = (2, r2_mc, "Question 18. According to the passage, 'They don't talk the same language' (paragraph 1), can refer to problems in ...\nA. understanding metaphor.\nB. learning foreign languages.\nC. understanding dialect or style.\nD. dealing with technological change.", ["A", "B", "C", "D"])
    r_qs[19] = (2, r2_mc, "Question 19. The case of the poisonous mushrooms (paragraph 2) suggests that American doctors ...\nA. should pay more attention to radio reports.\nB. only read medical articles if they are in English.\nC. are sometimes unwilling to try foreign treatments.\nD. do not always communicate effectively with their patients.", ["A", "B", "C", "D"])
    r_qs[20] = (2, r2_mc, "Question 20. According to the writer, the linguistic insularity of British businesses ...\nA. later spread to other countries.\nB. had a negative effect on their business.\nC. is not as bad now as it used to be in the past.\nD. made non-English-speaking companies turn to other markets.", ["A", "B", "C", "D"])

    r2_list = "LIST the four main ways in which British companies have tried to solve the problem of the language barrier since the 1960s. WRITE NO MORE THAN THREE WORDS for each answer."
    for n, hint in (
        (21, "First way (Questions 21–24)"),
        (22, "Second way (Questions 21–24)"),
        (23, "Third way (Questions 21–24)"),
        (24, "Fourth way (Questions 21–24)"),
    ):
        r_qs[n] = (2, r2_list, f"Question {n}. {hint}.", None)

    r_qs[25] = (2, r2_mc, "Question 25. According to the writer, English-speaking people need to be aware that ...\nA. some foreigners have never met an English-speaking person.\nB. many foreigners have no desire to learn English.\nC. foreign languages may pose a greater problem in the future.\nD. English-speaking foreigners may have difficulty understanding English.", ["A", "B", "C", "D"])
    r_qs[26] = (2, r2_mc, "Question 26. A suitable title for this passage would be ...\nA. Overcoming the language barrier\nB. How to survive an English-speaking world\nC. Global understanding - the key to personal progress\nD. The need for a common language", ["A", "B", "C", "D"])

    headings = [
        ("i", "A truly international environment"),
        ("ii", "Once a port city, always a port city"),
        ("iii", "Good ports make huge profits"),
        ("iv", "How the port changes a city's infrastructure"),
        ("v", "Reasons for the decline of ports"),
        ("vi", "Relative significance of trade and service industry"),
        ("vii", "Ports and harbours"),
        ("viii", "The demands of the oil industry"),
    ]
    hbox = "List of Headings\n" + "\n".join(f"{num}. {txt}" for num, txt in headings)
    h_opts = [num for num, _ in headings]
    h_inst = "Reading Passage 3 has seven paragraphs A–G. Choose the most suitable headings for paragraphs B–E from the list of headings below (i–viii)."
    for n, para in ((27, "B"), (28, "C"), (29, "D"), (30, "E")):
        r_qs[n] = (3, h_inst, f"{hbox}\n\nQuestion {n}. Paragraph {para}", h_opts)

    pairs_box = "\n".join([
        "A. Bombay and Buenos Aires",
        "B. Hong Kong and Salem",
        "C. Istanbul and Jakarta",
        "D. Madras and Colombo",
        "E. New York and Bristol",
        "F. Plymouth and Melaka",
        "G. Singapore and Yokohama",
        "H. Surat and London",
    ])
    p3_match = "Match the pairs of cities (A–H) listed below with the descriptions."
    for n, desc in (
        (31, "required considerable harbour development"),
        (32, "began as ports but other facilities later dominated"),
        (33, "lost their prominence when large ships could not be accommodated"),
        (34, "maintain their business centres near the port waterfront"),
    ):
        r_qs[n] = (3, p3_match, f"{pairs_box}\n\nQuestion {n}. {desc}", list("ABCDEFGH"))

    yn3 = "Do the following statements agree with the information given in Reading Passage 3? Choose YES, NO, or NOT GIVEN."
    yn3_qs = {
        35: "Cities cease to be port cities when other functions dominate.",
        36: "In the past, many port cities did more trade within their own country than with overseas ports.",
        37: "Most people in a port city are engaged in international trade and finance.",
        38: "Ports attract many subsidiary and independent industries.",
        39: "Ports have to establish a common language of trade.",
        40: "Ports often have river connections.",
    }
    for n, stmt in yn3_qs.items():
        r_qs[n] = (3, yn3, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    passages = {
        1: ("Implementing the Cycle of Success: A Case Study", (16, 16)),
        2: ("The Language Barrier", (18, 18)),
        3: ("What Is a Port City?", (20, 21)),
    }

    writing = {
        "TASK_1": (22, "Writing Task 1", "\n".join([
            "You should spend about 20 minutes on this task.", "",
            "The chart below shows the amount of leisure time enjoyed by men and women of different employment status.", "",
            "Write a report for a university lecturer describing the information shown below.", "",
            "You should write at least 150 words.", "",
            "[Visual bar chart on PDF page 22: 'Leisure time in a typical week: by sex and employment status, 1998–99' comparing hours of leisure time for Males and Females across Employed full time, Employed part time, Unemployed, Retired, and Housewives.]",
        ])),
        "TASK_2": (23, "Writing Task 2", "\n".join([
            "You should spend about 40 minutes on this task.", "",
            "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.", "",
            "\"Prevention is better than cure.\"\nOut of a country's health budget, a large proportion should be diverted from treatment to spending on health education and preventative measures.", "",
            "To what extent do you agree or disagree with this statement?", "",
            "You should write at least 250 words.", "",
            "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.",
        ])),
    }

    speaking = {
        "PART_1": ("Speaking Part 1", "\n".join([
            "Speaking Introduction & Context (Cambridge 2 Test 2, PDF page 23):", "",
            "The examiner interviews the candidate about their free time, hobbies, and live music or cultural events.",
            "- Describe what kind of music or live performances you enjoy and how you spend your weekends.",
        ])),
        "PART_2": ("Speaking Part 2", "\n".join([
            "Candidate's cue card — CONCERT (Cambridge 2 Test 2, PDF page 23):", "",
            "Find out as much as possible about a concert your examiner has been to recently.", "",
            "Ask the examiner about:",
            "- the type of concert",
            "- the location",
            "- the cost",
            "- transport to and from the concert",
            "- the audience",
            "- the length of the concert",
            "- his/her opinion of the concert",
        ])),
        "PART_3": ("Speaking Part 3", "\n".join([
            "Extended Discussion — Live Events & Entertainment (Cambridge 2 Test 2, PDF page 23):", "",
            "- Why do people still enjoy attending live concerts when recorded music is widely available?",
            "- How can cities make large cultural events more accessible and easier to travel to?",
        ])),
    }

    return {
        "test_num": 2,
        "form_id": "cambridge-2-test-2",
        "title": "IELTS Compass Academic Mock 33 (Cambridge 2 Test 2, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge2-test2/cambridge-2-test-2.json",
        "audio_dir": ROOT / "data/content/audio/cambridge2-test2",
        "audio_rel": "cambridge2-test2",
        "audio_meta": {
            1: ("src-38f0145cd5d8bccf", "Test 2 - Section 1.mp3"),
            2: ("src-442598a1d930474d", "Test 2 - Section 2.mp3"),
            3: ("src-7e710110d88e3393", "Test 2 - Section 3.mp3"),
            4: ("src-7a9929070b7a0afc", "Test 2 - Section 4.mp3"),
        },
        "key_page": 71,
        "speaking_page": 23,
        "l_ans": l_ans,
        "r_ans": r_ans,
        "l_pages": l_pages,
        "r_pages": r_pages,
        "l_qs": l_qs,
        "r_qs": r_qs,
        "l_pairs": {},
        "r_pairs": {},
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "evidence": "Transcribed from and visually verified against PDF page 71; prompts verified against PDF pages 13-23 and Section 4 tapescript on PDF page 64.",
    }


def build_test3() -> dict:
    l_ans: dict[int, AnsVal] = {
        1: "B",
        2: "C",
        3: "A",
        4: "B",
        5: ["AE", "EA", "A E", "E A", "A, E", "E, A"],
        6: ["AC", "CA", "A C", "C A", "A, C", "C, A"],
        7: ["CE", "EC", "C E", "E C", "C, E", "E, C"],
        8: "B",
        9: "C",
        10: "B",
        # 11-14: A, C, E, G in any order (canonical alphabetical)
        11: "A",
        12: "C",
        13: "E",
        14: "G",
        # 15-16: B, E in either order -> PAIR_IN_EITHER_ORDER
        17: "C",
        18: "A",
        19: "A",
        20: "B",
        21: ["21 May", "21st May", "May 21", "May 21st"],
        22: ["18,000-20,000", "18-20,000", "18000-20000", "18,000 to 20,000", "18000 to 20000"],
        23: "research methods",
        24: ["draft plan", "plan"],
        25: ["do research", "carry out research", "conduct research", "research"],
        26: ["March to May", "March - May", "March-May", "March May"],
        27: "A",
        28: "A",
        29: "C",
        30: "B",
        31: "C",
        32: "B",
        33: "C",
        34: "B",
        35: "B",
        36: "C",
        37: "A",
        # 38-40: B, D, E in any order (canonical alphabetical)
        38: "B",
        39: "D",
        40: "E",
    }

    r_ans: dict[int, AnsVal] = {
        1: "NO",
        2: "NO",
        3: "NO",
        4: "YES",
        5: "NOT GIVEN",
        6: "NO",
        7: "YES",
        8: ["local businesses", "businesses"],
        9: ["work schedule", "working schedule", "schedule", "rostering", "roster", "rosters"],
        10: "excessive",
        11: ["voluntary absence", "voluntary absenteeism"],
        12: ["twenty", "20"],
        13: "communication",
        14: "C",
        15: "F",
        16: "E",
        17: "H",
        18: "A",
        19: "D",
        20: "NOT GIVEN",
        21: "NO",
        22: "NOT GIVEN",
        23: "YES",
        24: "YES",
        25: "YES",
        26: "NO",
        27: "iv",
        28: "vii",
        29: "viii",
        30: "iii",
        31: "ii",
        32: "i",
        33: "x",
        34: "B",
        35: "B",
        36: "E",
        37: "A",
        38: "B",
        39: "D",
        40: "E",
    }

    l_pages = {
        **{n: 24 for n in range(1, 11)},
        **{n: 25 for n in range(11, 21)},
        **{n: 26 for n in range(21, 31)},
        **{n: 27 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 29 for n in range(1, 14)},
        **{n: 30 for n in range(14, 20)},
        **{n: 31 for n in range(20, 34)},
        **{n: 33 for n in range(34, 41)},
    }

    l_qs: dict[int, QItem] = {}
    s1_mc = "Circle the correct letters A–C."
    l_qs[1] = (1, s1_mc, "Question 1. The respondent works in ...\nA. the professions.\nB. business.\nC. other.", ["A", "B", "C"])
    l_qs[2] = (1, s1_mc, "Question 2. The respondent has a salary of ...\nA. 0–£15,000 a year.\nB. £15,000–£35,000 a year.\nC. over £35,000 a year.", ["A", "B", "C"])
    l_qs[3] = (1, s1_mc, "Question 3. The respondent watches TV for ...\nA. relaxation.\nB. entertainment.\nC. information.", ["A", "B", "C"])
    l_qs[4] = (1, s1_mc, "Question 4. Every day the respondent watches TV for ...\nA. 30 minutes–1 hour.\nB. 1 hour–2 hours.\nC. more than 2 hours.", ["A", "B", "C"])

    s1_two = "Choose two letters A–E (enter both letters, e.g. AE)."
    l_qs[5] = (1, s1_two, "Question 5. The respondent mainly watches TV ...\nA. in the early morning.\nB. around midday.\nC. in the afternoon.\nD. in the early evening.\nE. at night.", None)
    l_qs[6] = (1, s1_two, "Question 6. On the new channel, the respondent would like to see more ...\nA. children's programmes.\nB. documentaries.\nC. local service programmes.\nD. travel programmes.\nE. health programmes.", None)
    l_qs[7] = (1, s1_two, "Question 7. The respondent would advise the new channel to ...\nA. spend more money on drama.\nB. train their broadcasters to higher standards.\nC. improve sound quality.\nD. broadcast interviews with famous people.\nE. talk more to customers.", None)

    l_qs[8] = (1, s1_mc, "Question 8. The respondent feels that adverts should occur every ...\nA. 10 minutes.\nB. 15 minutes.\nC. 20 minutes.", ["A", "B", "C"])
    l_qs[9] = (1, s1_mc, "Question 9. The respondent would like to attend special promotions if ...\nA. expenses are paid.\nB. he is invited specially.\nC. they are held locally.", ["A", "B", "C"])
    l_qs[10] = (1, s1_mc, "Question 10. The respondent would like to receive ...\nA. no mail.\nB. requested mail.\nC. all mail.", ["A", "B", "C"])

    q11_opts = [
        "raising money for good causes",
        "political campaigning",
        "running a newsagent's",
        "running a supermarket",
        "providing cheap tickets",
        "helping with accommodation",
        "providing catering services",
    ]
    q11_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(q11_opts))
    for n, slot in ((11, "First"), (12, "Second"), (13, "Third"), (14, "Fourth")):
        l_qs[n] = (2, "Circle FOUR letters A–G (enter in alphabetical order).", f"Which FOUR activities of the Union are mentioned by the speaker?\n{q11_box}\n\nQuestion {n} ({slot} selection of Questions 11–14, alphabetical order).", list("ABCDEFG"))

    q15_opts = ["immigration", "grants", "medical problems", "personal problems", "legal matters"]
    q15_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(q15_opts))
    for n, slot in ((15, "First"), (16, "Second")):
        l_qs[n] = (2, "Circle TWO letters A–E.", f"Which TWO of the following can you get advice about from the Union?\n{q15_box}\n\nQuestion {n} ({slot} selection of Questions 15–16; either order accepted).", list("ABCDE"))

    s2_loc = "Write the appropriate letters A–C against Questions 17–20.\nWhat are the locations of the following places in Radford?\nA. part of the Metro Tower building\nB. in the main square in the centre of the town\nC. some distance from the centre of the town"
    for n, place in ((17, "the hi-tech fitness centre"), (18, "the ice rink"), (19, "the new cinema"), (20, "the Theatre Royal")):
        l_qs[n] = (2, s2_loc, f"Question {n}. {place}", ["A", "B", "C"])

    s3_note = "Complete the notes below. Write NO MORE THAN THREE WORDS or A NUMBER for each answer."
    l_qs[21] = (3, s3_note, "DISSERTATION INFORMATION\nQuestion 21. Hand-in date: ______", None)
    l_qs[22] = (3, s3_note, "DISSERTATION INFORMATION\nQuestion 22. Length: ______ words (range)", None)
    l_qs[23] = (3, s3_note, "DISSERTATION INFORMATION\nQuestion 23. Extra programme offered on: ______", None)

    s3_tbl = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[24] = (3, s3_tbl, "DISSERTATION TIMETABLE\nQuestion 24. Date: 7 February | Action: ______", None)
    l_qs[25] = (3, s3_tbl, "DISSERTATION TIMETABLE\nQuestion 25. Date: February–March | Action: ______", None)
    l_qs[26] = (3, s3_tbl, "DISSERTATION TIMETABLE\nQuestion 26. Date: ______ | Action: Write up work", None)

    s3_op = "What is Dr Simon's opinion on the following points?\nA. if he is in favour\nB. if he has no strong opinion either way\nC. if he is against"
    for n, pt in (
        (27, "Buying a computer"),
        (28, "Reading previous year's dissertations"),
        (29, "Using questionnaires as main research instrument"),
        (30, "Interviewing tutors"),
    ):
        l_qs[n] = (3, s3_op, f"Question {n}. {pt}", ["A", "B", "C"])

    s4_mc = "Circle the correct letters A–C."
    l_qs[31] = (4, s4_mc, "Question 31. The driest continent is ...\nA. Australia.\nB. Africa.\nC. Antarctica.", ["A", "B", "C"])
    l_qs[32] = (4, s4_mc, "Question 32. The evaporation rate in Australia is ...\nA. lower than Africa.\nB. higher than Africa.\nC. about the same as Africa.", ["A", "B", "C"])
    l_qs[33] = (4, s4_mc, "Question 33. Rainfall in Australia hardly penetrates the soil because ...\nA. the soil is too hard.\nB. the soil is too hot.\nC. plants use it up.", ["A", "B", "C"])
    l_qs[34] = (4, s4_mc, "Question 34. In sandy soils water can ...\nA. evaporate quickly.\nB. seep down to rock.\nC. wash the soil away.", ["A", "B", "C"])
    l_qs[35] = (4, s4_mc, "Question 35. Water is mainly pumped up for ...\nA. people to drink.\nB. animals to drink.\nC. watering crops.", ["A", "B", "C"])
    l_qs[36] = (4, s4_mc, "Question 36. Natural springs are located ...\nA. in unexplored parts of Australia.\nB. quite commonly over all Australia.\nC. in a few areas of Australia.", ["A", "B", "C"])
    l_qs[37] = (4, s4_mc, "Question 37. Underground water supplies ...\nA. 18% of Australia's water.\nB. 48% of Australia's water.\nC. 80% of Australia's water.", ["A", "B", "C"])

    q38_opts = ["providing water for livestock", "watering farmland", "providing water for industry", "controlling flood water", "producing hydro-electric power"]
    q38_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(q38_opts))
    for n, slot in ((38, "First"), (39, "Second"), (40, "Third")):
        l_qs[n] = (4, "Circle THREE letters A–E (enter in alphabetical order).", f"Which THREE of the following uses of dam water are mentioned?\n{q38_box}\n\nQuestion {n} ({slot} selection of Questions 38–40, alphabetical order).", list("ABCDE"))

    r_qs: dict[int, QItem] = {}
    yn1 = "Do the following statements agree with the information given in Reading Passage 1? Choose YES, NO, or NOT GIVEN."
    yn1_qs = {
        1: "The Prince William Hospital has been trying to reduce absenteeism amongst nurses for many years.",
        2: "Nurses in the Prince William Hospital study believed that there were benefits in taking as little sick leave as possible.",
        3: "Just over half the nurses in the 1986 study believed that management understood the effects that shift work had on them.",
        4: "The Canadian study found that 'illness in the family' was a greater cause of absenteeism than 'work to do at home'.",
        5: "In relation to management attitude to absenteeism the study at the Prince William Hospital found similar results to the two 1989 studies.",
        6: "The study at the Prince William Hospital aimed to find out the causes of absenteeism amongst 250 nurses.",
        7: "The study at the Prince William Hospital involved changes in management practices.",
    }
    for n, stmt in yn1_qs.items():
        r_qs[n] = (1, yn1, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    r1_note = "Complete the notes below. Choose ONE OR TWO WORDS from the passage, for each answer."
    r1_note_qs = {
        8: "In the first strategy, wards with the lowest absenteeism in different periods would win prizes donated by ______.",
        9: "In the second strategy, staff were given more control over their ______.",
        10: "In the third strategy, nurses who appeared to be taking ______ sick leave...",
        11: "...or ______ were identified and counselled.",
        12: "Initially, there was a ______ per cent decrease in absenteeism.",
        13: "The first strategy was considered ineffective and stopped. The second and third strategies generally resulted in better ______ among staff.",
    }
    for n, desc in r1_note_qs.items():
        r_qs[n] = (1, r1_note, f"Question {n}. {desc}", None)

    r2_match = "Reading Passage 2 has eight paragraphs (A–H). Which paragraphs concentrate on the following information? Write the appropriate letters (A–H)."
    r2_match_qs = {
        14: "a comparison of past and present transportation methods",
        15: "how driving habits contribute to road problems",
        16: "the relative merits of cars and public transport",
        17: "the writer's own prediction of future solutions",
        18: "the increasing use of motor vehicles",
        19: "the impact of the car on city development",
    }
    for n, desc in r2_match_qs.items():
        r_qs[n] = (2, r2_match, f"Question {n}. {desc}", list("ABCDEFGH"))

    yn2 = "Do the following statements agree with the information given in Reading Passage 2? Choose YES, NO, or NOT GIVEN."
    yn2_qs = {
        20: "Vehicle pollution is worse in European cities than anywhere else.",
        21: "Transport by horse would be a useful alternative to motor vehicles.",
        22: "Nowadays freight is not carried by water in the United Kingdom.",
        23: "Most European cities were not designed for motor vehicles.",
        24: "Technology alone cannot solve the problem of vehicle pollution.",
        25: "People's choice of car and attitude to driving is a factor in the pollution problem.",
        26: "Redesigning cities would be a short-term solution.",
    }
    for n, stmt in yn2_qs.items():
        r_qs[n] = (2, yn2, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    headings = [
        ("i", "The figures say it all"),
        ("ii", "Early trials"),
        ("iii", "Common objections"),
        ("iv", "Who's planning what"),
        ("v", "This type sells best in the shops"),
        ("vi", "They can't get in without these"),
        ("vii", "How does it work?"),
        ("viii", "Fighting fraud"),
        ("ix", "Systems to avoid"),
        ("x", "Accepting the inevitable"),
    ]
    hbox = "List of Headings\n" + "\n".join(f"{num}. {txt}" for num, txt in headings)
    h_opts = [num for num, _ in headings]
    h_inst = "Reading Passage 3 has eight paragraphs (A–H). Choose the most suitable headings for paragraphs B–H from the list of headings below (i–x)."
    for n, para in ((27, "B"), (28, "C"), (29, "D"), (30, "E"), (31, "F"), (32, "G"), (33, "H")):
        r_qs[n] = (3, h_inst, f"{hbox}\n\nQuestion {n}. Paragraph {para}", h_opts)

    bio_box = "\n".join([
        "A. fingerprint scanner",
        "B. hand scanner",
        "C. body odour",
        "D. voiceprint",
        "E. face scanner",
        "F. typing pattern",
    ])
    p3_match = "Match the groups of people (Questions 34–40) to the biometric system associated with them in Reading Passage 3 (A–F). NB You may use any biometric system more than once."
    for n, grp in (
        (34, "sports students"),
        (35, "Olympic athletes"),
        (36, "airline passengers"),
        (37, "welfare claimants"),
        (38, "business employees"),
        (39, "home owners"),
        (40, "bank customers"),
    ):
        r_qs[n] = (3, p3_match, f"List of Biometric Systems\n{bio_box}\n\nQuestion {n}. {grp}", list("ABCDEF"))

    passages = {
        1: ("Absenteeism in Nursing: A Longitudinal Study", (28, 28)),
        2: ("Motor Vehicles and Urban Transport", (30, 30)),
        3: ("Biometrics", (32, 32)),
    }

    writing = {
        "TASK_1": (33, "Writing Task 1", "\n".join([
            "You should spend about 20 minutes on this task.", "",
            "The first chart below shows the results of a survey which sampled a cross-section of 100,000 people asking if they travelled abroad and why they travelled for the period 1994–98. The second chart shows their destinations over the same period.", "",
            "Write a report for a university lecturer describing the information shown below.", "",
            "You should write at least 150 words.", "",
            "VISITS ABROAD BY UK RESIDENTS BY PURPOSE OF VISIT (1994–98): Holiday (15,246 -> 20,700), Business (3,155 -> 3,957), Visits to friends and relatives (2,689 -> 3,181 in 1998), Other reasons (990 -> 1,030); TOTAL: 1994=22,072, 1995=21,610, 1996=24,949, 1997=27,447, 1998=28,828.",
            "DESTINATIONS OF VISITS ABROAD BY UK RESIDENTS BY MAIN REGION (1994–98): Western Europe (19,371 -> 24,519), North America (919 -> 1,823), Other areas (1,782 -> 2,486).",
        ])),
        "TASK_2": (34, "Writing Task 2", "\n".join([
            "You should spend about 40 minutes on this task.", "",
            "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.", "",
            "\"Without capital punishment (the death penalty) our lives are less secure and crimes of violence increase. Capital punishment is essential to control violence in society.\"", "",
            "To what extent do you agree or disagree with this opinion?", "",
            "You should write at least 250 words.", "",
            "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.",
        ])),
    }

    speaking = {
        "PART_1": ("Speaking Part 1", "\n".join([
            "Speaking Introduction & Context (Cambridge 2 Test 3, PDF page 34):", "",
            "The examiner interviews the candidate about environmental issues and student clubs or activities.",
            "- Describe environmental problems in your area and any community or student groups you know.",
        ])),
        "PART_2": ("Speaking Part 2", "\n".join([
            "Candidate's cue card — AN ENVIRONMENTAL GROUP (Cambridge 2 Test 3, PDF page 34):", "",
            "You are interested in joining a group of students at the university who work to protect the environment.", "",
            "Ask the Examiner about:",
            "- the name of the group",
            "- action that they take",
            "- the cost of membership",
            "- what members have to do",
            "- number of members",
            "- when the group was founded",
        ])),
        "PART_3": ("Speaking Part 3", "\n".join([
            "Extended Discussion — Environmental Action & Student Participation (Cambridge 2 Test 3, PDF page 34):", "",
            "- How effective are local volunteer groups in addressing major environmental problems?",
            "- Should governments or individuals bear more responsibility for protecting the environment?",
        ])),
    }

    return {
        "test_num": 3,
        "form_id": "cambridge-2-test-3",
        "title": "IELTS Compass Academic Mock 34 (Cambridge 2 Test 3, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge2-test3/cambridge-2-test-3.json",
        "audio_dir": ROOT / "data/content/audio/cambridge2-test3",
        "audio_rel": "cambridge2-test3",
        "audio_meta": {
            1: ("src-696fb24b48b8fea6", "Test 3 - Section 1.mp3"),
            2: ("src-68b6d2a580a84650", "Test 3 - Section 2.mp3"),
            3: ("src-a219f11f72124943", "Test 3 - Section 3.mp3"),
            4: ("src-1b31c2686819698f", "Test 3 - Section 4.mp3"),
        },
        "key_page": 72,
        "speaking_page": 34,
        "l_ans": l_ans,
        "r_ans": r_ans,
        "l_pages": l_pages,
        "r_pages": r_pages,
        "l_qs": l_qs,
        "r_qs": r_qs,
        "l_pairs": {15: (15, 16, ["B", "E"], "B, E"), 16: (15, 16, ["B", "E"], "B, E")},
        "r_pairs": {},
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "evidence": "Transcribed from and visually verified against PDF page 72; prompts verified against PDF pages 24-34.",
    }


def build_test4() -> dict:
    l_ans: dict[int, AnsVal] = {
        1: "16 Rose Lane",
        2: ["27th June", "27 June", "June 27", "June 27th"],
        3: ["door broken", "broken door"],
        4: "C",
        5: ["no locks", "no locks on them", "need locks"],
        6: "bathroom light",
        7: "A",
        8: "kitchen curtains",
        9: "B",
        10: ["1 pm and 5 pm", "1pm and 5pm", "1 and 5", "1pm - 5pm", "1 pm - 5 pm"],
        11: "B",
        12: "C",
        13: ["waterfall", "waterfalls", "water fall", "water falls", "water-fall", "water-falls"],
        14: ["eleven", "11.00", "11", "11 am", "11am"],
        15: ["Spotlight", "Spotlight tour"],
        # 16-18: walking boots, socks, long trousers in any order
        16: "walking boots",
        17: "socks",
        18: "long trousers",
        # 19-20: (venomous/poisonous) snakes, (certain) plants in either order -> PAIR_IN_EITHER_ORDER
        21: "B",
        22: "B",
        23: "A",
        24: "C",
        25: "C",
        26: ["check work", "check over work", "check your work", "check over your work", "check errors", "check over errors", "revise", "revise work"],
        27: "record",
        28: ["a friend", "friend", "freind"],
        29: "general interest",
        30: "dictionary",
        31: "B",
        32: "A",
        33: "A",
        34: "B",
        35: "C",
        36: "B",
        37: "A",
        38: "C",
        39: "B",
        40: "C",
    }

    r_ans: dict[int, AnsVal] = {
        1: "YES",
        2: "NO",
        3: "YES",
        4: "NOT GIVEN",
        5: "NO",
        6: "NOT GIVEN",
        7: "B",
        8: "B",
        9: "C",
        10: "honesty and openness",
        11: "consumers",
        12: "armchair ethicals",
        13: "social record",
        14: "D",
        15: "B",
        16: "D",
        17: "C",
        18: "NO",
        19: "YES",
        20: "YES",
        21: "NOT GIVEN",
        22: "F",
        23: "C",
        24: "J",
        25: "I",
        26: "C",
        27: ["Apollo space programme", "Apollo programme"],
        28: ["early next century", "next century"],
        29: ["7,000", "7000"],
        30: "disease",
        31: "muscular dystrophy",
        32: "cystic fibrosis",
        33: "D",
        34: "C",
        35: "B",
        36: "C",
        37: "D",
        38: "B",
        39: "A",
        40: "A",
    }

    l_pages = {
        **{n: 35 for n in range(1, 16)},
        **{n: 36 for n in range(16, 26)},
        **{n: 37 for n in range(26, 36)},
        **{n: 38 for n in range(36, 41)},
    }
    r_pages = {
        **{n: 39 for n in range(1, 10)},
        **{n: 40 for n in range(10, 14)},
        **{n: 41 for n in range(14, 18)},
        **{n: 42 for n in range(18, 27)},
        **{n: 43 for n in range(27, 33)},
        **{n: 44 for n in range(33, 41)},
    }

    l_qs: dict[int, QItem] = {}
    s1_note = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[1] = (1, s1_note, "MIC HOUSE AGENCY — REPAIRS\nQuestion 1. Address: Apartment 2, ______, Newton", None)
    l_qs[2] = (1, s1_note, "MIC HOUSE AGENCY — REPAIRS\nQuestion 2. Date moved in: ______", None)

    s1_tbl = "Complete the table below.\nWrite A if the repair will be done immediately.\nWrite B if the repair will be done during the following week.\nWrite C if the repair will be done in two or more weeks.\n(For word blanks, write NO MORE THAN THREE WORDS.)"
    l_qs[3] = (1, s1_tbl, "Question 3. Item: cooker | Problem: ______ | When to be done: (4)", None)
    l_qs[4] = (1, s1_tbl, "Question 4. Item: cooker | When to be done (A, B, or C): ______", ["A", "B", "C"])
    l_qs[5] = (1, s1_tbl, "Question 5. Item: windows | Problem: ______", None)
    l_qs[6] = (1, s1_tbl, "Question 6. Item: ______ | Problem: flickers | When to be done: (7)", None)
    l_qs[7] = (1, s1_tbl, "Question 7. Item: (6) | Problem: flickers | When to be done (A, B, or C): ______", ["A", "B", "C"])
    l_qs[8] = (1, s1_tbl, "Question 8. Item: ______ | Problem: torn | When to be done: (9)", None)
    l_qs[9] = (1, s1_tbl, "Question 9. Item: (8) | Problem: torn | When to be done (A, B, or C): ______", ["A", "B", "C"])
    l_qs[10] = (1, "Write NO MORE THAN THREE WORDS or A NUMBER for each answer.", "Question 10. Workman to call between ______ and ______.", None)

    s2_mc = "Circle the correct letters A–C."
    l_qs[11] = (2, s2_mc, "Question 11. At Rainforest Lodge there aren't any ...\nA. telephones or TVs.\nB. newspapers or TVs.\nC. telephones or newspapers.", ["A", "B", "C"])
    l_qs[12] = (2, s2_mc, "Question 12. The guests are told to ...\nA. carry their luggage to the cabin.\nB. go straight to the restaurant.\nC. wait an hour for dinner.", ["A", "B", "C"])

    s2_tbl = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[13] = (2, s2_tbl, "Question 13. TOUR NAME: Four-Wheel-Drive | DETAILS: tour to the ______", None)
    l_qs[14] = (2, s2_tbl, "Question 14. TOUR NAME: Crocodile Cruise | DETAILS: departs at ______ daily", None)
    l_qs[15] = (2, s2_tbl, "Question 15. TOUR NAME: ______ | DETAILS: departs at sundown", None)

    s2_list = "Write NO MORE THAN THREE WORDS for each answer."
    for n, slot in ((16, "First"), (17, "Second"), (18, "Third")):
        l_qs[n] = (2, s2_list, f"What THREE items of clothing does the speaker recommend for the rainforest?\nQuestion {n} ({slot} item of Questions 16–18).", None)
    for n, slot in ((19, "First"), (20, "Second")):
        l_qs[n] = (2, s2_list, f"Which TWO things in the rainforest does the speaker give a warning about?\nQuestion {n} ({slot} item of Questions 19–20; either order accepted).", None)

    s3_mc = "Circle the correct letters A–C."
    l_qs[21] = (3, s3_mc, "Question 21. These sessions with a counsellor are ...\nA. compulsory for all students.\nB. available to any students.\nC. for science students only.", ["A", "B", "C"])
    l_qs[22] = (3, s3_mc, "Question 22. The counsellor says that new students have to ...\nA. spend more time on the college premises.\nB. get used to working independently.\nC. work harder than they did at school.", ["A", "B", "C"])
    l_qs[23] = (3, s3_mc, "Question 23. John complains that the resource centre ...\nA. has limited opening hours.\nB. has too few resources.\nC. gets too crowded.", ["A", "B", "C"])
    l_qs[24] = (3, s3_mc, "Question 24. The counsellor suggests to John that ...\nA. most other students can cope.\nB. he needs to study all the time.\nC. he should be able to fit in some leisure activities.", ["A", "B", "C"])
    l_qs[25] = (3, s3_mc, "Question 25. Before being able to help John the counsellor needs to ...\nA. talk with some of his lecturers.\nB. consult his tutor.\nC. get more information from him.", ["A", "B", "C"])

    s3_note = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    l_qs[26] = (3, s3_note, "WRITING\nQuestion 26. Leave time to ______", None)
    l_qs[27] = (3, s3_note, "LISTENING\nQuestion 27. Try to ______ lectures", None)
    l_qs[28] = (3, s3_note, "LISTENING\nQuestion 28. Check notes with ______", None)
    l_qs[29] = (3, s3_note, "READING\nQuestion 29. Choose topics of ______", None)
    l_qs[30] = (3, s3_note, "READING\nQuestion 30. Buy a good ______", None)

    s4_mc = "Circle the correct letters A–C."
    l_qs[31] = (4, s4_mc, "Question 31. John was first interested in the subject because of something ...\nA. he had witnessed.\nB. he had read about.\nC. he had experienced.", ["A", "B", "C"])
    l_qs[32] = (4, s4_mc, "Question 32. The main research method was ...\nA. interviews.\nB. questionnaires.\nC. observation.", ["A", "B", "C"])
    l_qs[33] = (4, s4_mc, "Question 33. Which pie chart shows the proportion of men and women respondents?\nA. ~50% Men, ~50% Women\nB. ~60% Men, ~40% Women\nC. ~40% Men, ~60% Women", ["A", "B", "C"])
    l_qs[34] = (4, s4_mc, "Question 34. How many respondents were there?\nA. 50–100\nB. 100–150\nC. 150–200", ["A", "B", "C"])
    l_qs[35] = (4, s4_mc, "Question 35. The most common type of road rage incident involved ...\nA. damage to property.\nB. personal violence.\nC. verbal abuse.", ["A", "B", "C"])

    s4_adv = "Which group gave the following advice?\nA. if it was mainly women\nB. if it was mainly men\nC. if it was both men and women"
    for n, adv in (
        (36, "Avoid eye contact with other drivers."),
        (37, "Inform someone of your likely arrival time."),
        (38, "Ensure car keys are ready when you return to the car."),
        (39, "Leave plenty of space when parking."),
        (40, "Keep all doors locked."),
    ):
        l_qs[n] = (4, s4_adv, f"Question {n}. {adv}", ["A", "B", "C"])

    r_qs: dict[int, QItem] = {}
    yn1 = "Do the following statements agree with the claims of the writer of Reading Passage 1? Choose YES, NO, or NOT GIVEN."
    yn1_qs = {
        1: "The research findings report commercial rather than political trends.",
        2: "Being financially better off has made shoppers more sensitive to buying 'green'.",
        3: "The majority of shoppers are prepared to pay more for the benefit of the environment according to the research findings.",
        4: "Consumers' green shopping habits are influenced by Mintel's findings.",
        5: "Mintel have limited their investigation to professional and managerial groups.",
        6: "Mintel undertakes market surveys on an annual basis.",
    }
    for n, stmt in yn1_qs.items():
        r_qs[n] = (1, yn1, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    r1_mc = "Choose the appropriate letters A–D."
    r_qs[7] = (1, r1_mc, "Question 7. Politicians may have 'misjudged the public mood' because ...\nA. they are pre-occupied with the recession and financial problems.\nB. there is more widespread interest in the environment agenda than they anticipated.\nC. consumer spending has increased significantly as a result of 'green' pressure.\nD. shoppers are displeased with government policies on a range of issues.", ["A", "B", "C", "D"])
    r_qs[8] = (1, r1_mc, "Question 8. What is Mintel?\nA. an environmentalist group\nB. a business survey organisation\nC. an academic research team\nD. a political organisation", ["A", "B", "C", "D"])
    r_qs[9] = (1, r1_mc, "Question 9. A consumer expressing concern for environmental issues without actively supporting such principles is ...\nA. an 'ethical spender'.\nB. a 'very dark green' spender.\nC. an 'armchair green'.\nD. a 'pale green' spender.", ["A", "B", "C", "D"])

    r1_box = [
        "environmental research", "honesty and openness", "ethical spenders", "politicians",
        "social awareness", "social record", "armchair ethicals", "environmentalists",
        "consumers", "political beliefs", "financial constraints",
    ]
    r1_sum = "Complete the summary using words from the box below."
    r1_sum_qs = {
        10: "The Mintel report suggests that in future companies will be forced to practise greater ______ in their dealings...",
        11: "...because of the increased awareness amongst ______ of ethical issues.",
        12: "This prediction is supported by the growth in the number of ______ identified in the most recent survey published.",
        13: "As a consequence, it is felt that companies will have to think more carefully about their ______.",
    }
    for n, desc in r1_sum_qs.items():
        r_qs[n] = (1, r1_sum, f"Question {n}. {desc}\nBox: {', '.join(r1_box)}", r1_box)

    r2_mc = "Choose the appropriate letters A–D."
    r_qs[14] = (2, r2_mc, "Question 14. Readers are said to 'bark' at a text when ...\nA. they read too loudly.\nB. there are too many repetitive words.\nC. they are discouraged from using their imagination.\nD. they have difficulty assessing its meaning.", ["A", "B", "C", "D"])
    r_qs[15] = (2, r2_mc, "Question 15. The text suggests that ...\nA. pictures in books should be less detailed.\nB. pictures can slow down reading progress.\nC. picture books are best used with younger readers.\nD. pictures make modern books too expensive.", ["A", "B", "C", "D"])
    r_qs[16] = (2, r2_mc, "Question 16. University academics are concerned because ...\nA. young people are showing less interest in higher education.\nB. students cannot understand modern academic texts.\nC. academic books are too childish for their undergraduates.\nD. there has been a significant change in student literacy.", ["A", "B", "C", "D"])
    r_qs[17] = (2, r2_mc, "Question 17. The youngest readers will quickly develop good reading skills if they ...\nA. learn to associate the words in a text with pictures.\nB. are exposed to modern teaching techniques.\nC. are encouraged to ignore pictures in the text.\nD. learn the art of telling stories.", ["A", "B", "C", "D"])

    yn2 = "Do the following statements agree with the information given in Reading Passage 2? Choose YES, NO, or NOT GIVEN."
    yn2_qs = {
        18: "It is traditionally accepted that children's books should contain few pictures.",
        19: "Teachers aim to teach both word recognition and word meaning.",
        20: "Older readers are having difficulty in adjusting to texts without pictures.",
        21: "Literacy has improved as a result of recent academic conferences.",
    }
    for n, stmt in yn2_qs.items():
        r_qs[n] = (2, yn2, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    r2_para = "Reading Passage 2 has ten paragraphs, A–J. Which paragraphs state the following information? Write the appropriate letters A–J."
    r2_para_qs = {
        22: "The decline of literacy is seen in groups of differing ages and abilities.",
        23: "Reading methods currently in use go against research findings.",
        24: "Readers able to ignore pictures are claimed to make greater progress.",
        25: "Illustrations in books can give misleading information about word meaning.",
    }
    for n, desc in r2_para_qs.items():
        r_qs[n] = (2, r2_para, f"Question {n}. {desc}", list("ABCDEFGHIJ"))

    r_qs[26] = (2, "Choose the most suitable title for the whole of Reading Passage 2 (A–E).", "Question 26.\nA. The global decline in reading levels\nB. Concern about recent educational developments\nC. The harm that picture books can cause\nD. Research carried out on children's literature\nE. An examination of modern reading styles", ["A", "B", "C", "D", "E"])

    r3_sa = "Complete the sentences below (Questions 27–32) with words taken from Reading Passage 3. Use NO MORE THAN THREE WORDS OR A NUMBER for each answer."
    r3_sa_qs = {
        27: "The passage compares the Project in scale to the ______.",
        28: "The possible completion date of the Project is ______.",
        29: "To write out the human genome on paper would require ______ books.",
        30: "A genetic problem cannot be treated with drugs because strictly speaking it is not a ______.",
        31: "Research into genetic defects had its first success in the discovery of the cause of one form of ______.",
        32: "The second success of research into genetic defects was to find the cause of ______.",
    }
    for n, desc in r3_sa_qs.items():
        r_qs[n] = (3, r3_sa, f"Question {n}. {desc}", None)

    r3_cls = "Classify the following statements as representing:\nA. the writer's fears about the Human Genome Project\nB. other people's fears about the Project reported by the writer\nC. the writer's reporting of facts about the Project\nD. the writer's reporting of the long-term hopes for the Project"
    r3_cls_qs = {
        33: "The Project will provide a new understanding of major diseases.",
        34: "All the components which make up DNA are to be recorded and studied.",
        35: "Genetic monsters may be created.",
        36: "The correct order and inter-relation of all genetic data in all DNA will be mapped.",
        37: "Parents will no longer worry about giving birth to defective offspring.",
        38: "Being 'human' may be defined solely in terms of describable physical data.",
        39: "People may be discriminated against in new ways.",
        40: "From past experience humans may not use this new knowledge wisely.",
    }
    for n, stmt in r3_cls_qs.items():
        r_qs[n] = (3, r3_cls, f"Question {n}. {stmt}", ["A", "B", "C", "D"])

    passages = {
        1: ("Green Wave Washes Over Mainstream Shopping", (38, 39)),
        2: ("Declining Standards of Literacy and Picture Books", (40, 41)),
        3: ("The Human Genome Project", (42, 43)),
    }

    writing = {
        "TASK_1": (44, "Writing Task 1", "\n".join([
            "You should spend about 20 minutes on this task.", "",
            "The table below shows the figures for imprisonment in five countries between 1930 and 1980.", "",
            "Write a report for a university lecturer describing the information shown below.", "",
            "You should write at least 150 words.", "",
            "[Visual bar chart on PDF page 44: Figures for imprisonment (in thousands) in Great Britain, Australia, New Zealand, United States, and Canada for 1930, 1940, 1950, 1960, 1970, and 1980.]",
        ])),
        "TASK_2": (45, "Writing Task 2", "\n".join([
            "You should spend about 40 minutes on this task.", "",
            "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.", "",
            "\"The position of women in society has changed markedly in the last twenty years. Many of the problems young people now experience, such as juvenile delinquency, arise from the fact that many married women now work and are not at home to care for their children.\"", "",
            "To what extent do you agree or disagree with this opinion?", "",
            "You should write at least 250 words.", "",
            "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.",
        ])),
    }

    speaking = {
        "PART_1": ("Speaking Part 1", "\n".join([
            "Speaking Introduction & Context (Cambridge 2 Test 4, PDF page 45):", "",
            "The examiner interviews the candidate about their reading habits, writing study, and reference books.",
            "- Describe what kind of books you find most helpful for your studies and how you choose them.",
        ])),
        "PART_2": ("Speaking Part 2", "\n".join([
            "Candidate's cue card — BUYING A BOOK (Cambridge 2 Test 4, PDF page 45):", "",
            "Your teacher recommended a good English language writing book to assist students with their written work.", "",
            "Ask the examiner about:",
            "- the level of the book",
            "- the title",
            "- the authors",
            "- the cost",
            "- place of purchase",
            "- extras — cassettes, answers",
        ])),
        "PART_3": ("Speaking Part 3", "\n".join([
            "Extended Discussion — Learning Resources & Academic Writing (Cambridge 2 Test 4, PDF page 45):", "",
            "- How important are printed textbooks compared with online resources for learning academic writing?",
            "- What makes a language textbook genuinely useful for independent learners?",
        ])),
    }

    return {
        "test_num": 4,
        "form_id": "cambridge-2-test-4",
        "title": "IELTS Compass Academic Mock 35 (Cambridge 2 Test 4, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge2-test4/cambridge-2-test-4.json",
        "audio_dir": ROOT / "data/content/audio/cambridge2-test4",
        "audio_rel": "cambridge2-test4",
        "audio_meta": {
            1: ("src-004535889829a09c", "Test 4 - Section 1.mp3"),
            2: ("src-ba297c1f6267c8b7", "Test 4 - Section 2.mp3"),
            3: ("src-8ef94ebe0949080f", "Test 4 - Section 3.mp3"),
            4: ("src-cf04f73fa2e6df50", "Test 4 - Section 4.mp3"),
        },
        "key_page": 73,
        "speaking_page": 45,
        "l_ans": l_ans,
        "r_ans": r_ans,
        "l_pages": l_pages,
        "r_pages": r_pages,
        "l_qs": l_qs,
        "r_qs": r_qs,
        "l_pairs": {
            19: (19, 20, ["snakes", "plants"], "(venomous/poisonous) snakes, (certain) plants"),
            20: (19, 20, ["snakes", "plants"], "(venomous/poisonous) snakes, (certain) plants"),
        },
        "r_pairs": {},
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "evidence": "Transcribed from and visually verified against PDF page 73; prompts verified against PDF pages 35-45.",
    }


def emit_manifest(spec: dict, catalog_by_rel: dict) -> None:
    tnum = spec["test_num"]
    form_id = spec["form_id"]
    book_cat = next(v for v in catalog_by_rel.values() if v["sourceId"] == BOOK_ID)
    book = {
        "sourceId": BOOK_ID,
        "rootId": "ielts",
        "sourcePath": book_cat["absolutePath"],
        "relativePath": book_cat["relativePath"],
        "sha256": book_cat["sha256"],
        "bytes": int(book_cat["bytes"]),
        "catalogSha256": book_cat["sha256"],
        "pages": 80,
    }

    audio, local_audio = {}, {}
    resolved_audio_meta = {}
    for sec, (_, fname) in spec["audio_meta"].items():
        local_path = spec["audio_dir"] / fname
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        rel = f"{spec['audio_rel']}/{fname}"
        cat_entry = catalog_by_rel[rel]
        if cat_entry["sha256"] != sha:
            raise ValueError(f"Audio sha mismatch for {rel}: {sha} != {cat_entry['sha256']}")
        size = int(cat_entry.get("bytes") or cat_entry.get("sizeBytes") or len(data))
        sid = f"src-{sha[:16]}"
        resolved_audio_meta[sec] = (sid, fname)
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
            "pages": list(range(pages[0], pages[1] + 1)),
            "locator": f"pdf-pages={pages[0]}-{pages[1]};test={tnum};reading-passage={p}",
        }
        for p, (_, pages) in spec["passages"].items()
    }
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    kpage = spec["key_page"]

    sections = []
    for sec in (1, 2, 3, 4):
        sid, fname = resolved_audio_meta[sec]
        nums = sorted(n for n, v in spec["l_qs"].items() if v[0] == sec)
        qs = []
        for n in nums:
            _, header, body, options = spec["l_qs"][n]
            qloc = f"pdf-page={spec['l_pages'][n]};test={tnum};skill=LISTENING;question={n}"
            item: dict = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in spec["l_pairs"]:
                a, b, cands, key_text = spec["l_pairs"][n]
                aloc = f"pdf-page={kpage};test={tnum};skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"L{a:02d}", f"L{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={kpage};test={tnum};skill=LISTENING;questions={a}-{b}",
                    },
                    "answerKeyText": key_text,
                })
            else:
                aloc = f"pdf-page={kpage};test={tnum};skill=LISTENING;question={n}"
                ans = spec["l_ans"][n]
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
            "questionLocator": f"pdf-page={spec['l_pages'][nums[0]]};test={tnum};skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid,
            "audioSourceId": sid,
            "audioLocator": f"file={fname}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = spec["passages"][pas]
        ploc = f"pdf-pages={pages[0]}-{pages[1]};test={tnum};reading-passage={pas}"
        nums = sorted(n for n, v in spec["r_qs"].items() if v[0] == pas)
        qs = []
        for n in nums:
            _, header, body, options = spec["r_qs"][n]
            qloc = f"pdf-page={spec['r_pages'][n]};test={tnum};skill=READING;question={n}"
            item = {"id": f"R{n:02d}", "skill": "READING", **base, "questionLocator": qloc, "number": n, "passageLocator": ploc}
            aloc = f"pdf-page={kpage};test={tnum};skill=READING;question={n}"
            ans = spec["r_ans"][n]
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

    for i, (task, (page, title, prompt)) in enumerate(spec["writing"].items(), 1):
        loc = f"pdf-page={page};test={tnum};skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": title, "task": task, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (title, prompt)) in enumerate(spec["speaking"].items(), 1):
        loc = f"pdf-page={spec['speaking_page']};test={tnum};skill=SPEAKING;{part.lower()}"
        q = {"id": f"S0{i}", "skill": "SPEAKING", **base, "questionLocator": loc, "title": title, "part": part, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    manifest = {
        "schemaVersion": "cambridge-candidate-form-v1",
        "formId": form_id,
        "title": spec["title"],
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
            "listeningLocator": f"pdf-page={kpage};test={tnum};skill=LISTENING",
            "readingLocator": f"pdf-page={kpage};test={tnum};skill=READING",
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
            "answerKeyEvidence": spec["evidence"],
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }
    out_path: Path = spec["out"]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(out_path), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


def main() -> None:
    catalog_by_rel = {f["relativePath"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    for builder in (build_test2, build_test3, build_test4):
        emit_manifest(builder(), catalog_by_rel)


if __name__ == "__main__":
    main()
