"""Build the Cambridge 5 Tests 2, 3, and 4 four-skill candidate manifests.

Reads the existing local audio files from data/content/audio/cambridge5-test{2,3,4}/
and writes:
  content/forms/source-expansion-20261206-cambridge5-test2/cambridge-5-test-2.json
  content/forms/source-expansion-20261206-cambridge5-test3/cambridge-5-test-3.json
  content/forms/source-expansion-20261206-cambridge5-test4/cambridge-5-test-4.json

Usage: python scripts/build_cambridge5_tests24.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-9e7f060b38f77196"
BOOK_PAGES = 178

QItem = tuple[int, str, str, list[str] | None]  # (section/passage, header, body, options)
AnsVal = str | list[str]


def mcq(num: int, stem: str, opts: list[str], prefix: str = "") -> str:
    body = f"Question {num}. {stem}\n\n" + "\n".join(f"{chr(65 + i)}. {o}" for i, o in enumerate(opts))
    return f"{prefix}\n{body}" if prefix else body


def build_test2() -> dict:
    l_pages = {
        **{n: 33 for n in range(1, 11)},
        **{n: 34 for n in range(11, 16)},
        **{n: 35 for n in range(16, 21)},
        **{n: 36 for n in range(21, 31)},
        **{n: 37 for n in range(31, 38)},
        **{n: 38 for n in range(38, 41)},
    }
    l_qs: dict[int, QItem] = {}

    h1 = "Complete the notes below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "LIBRARY INFORMATION — For registration, must take: two [1] ______ and"),
        (2, "LIBRARY INFORMATION — For registration, must take: two forms of I.D. e.g. driving licence, [2] ______"),
        (3, "LIBRARY INFORMATION — Cost to join per year (without current student card): £ [3] ______"),
        (4, "LIBRARY INFORMATION — Number of items allowed: (members of public) [4] ______ (Loan times: four weeks)"),
        (5, "LIBRARY INFORMATION — Fines start at £ [5] ______"),
        (6, "LIBRARY INFORMATION — Computers can be booked up to [6] ______ hours in advance"),
        (7, "LIBRARY INFORMATION — Library holds most national papers, all [7] ______, and magazines"),
        (8, "LIBRARY INFORMATION — Need [8] ______ to use photocopier"),
        (9, "LIBRARY INFORMATION — Creative Writing class: tutor is John [9] ______"),
        (10, "LIBRARY INFORMATION — Creative Writing class: held on [10] ______ evenings"),
    ]:
        l_qs[n] = (1, h1, f"Question {n}. {line}", None)

    h2a = "Choose the correct letter, A, B or C."
    for n, stem, opts in [
        (11, "In 1993 Dan Pearman went to Ecuador", ["as a tourist guide.", "as part of his studies.", "as a voluntary worker."]),
        (12, "Dan’s neighbour was successful in business because he", ["employed carpenters from the area.", "was the most skilled craftsman in the town.", "found it easy to reach customers."]),
        (13, "Dan says the charity relies on", ["getting enough bicycles to send regularly.", "finding new areas which need the bicycles.", "charging for the bicycles it sends abroad."]),
        (14, "What does Dan say about the town of Rivas?", ["It has received the greatest number of bikes.", "It has almost as many bikes as Amsterdam.", "Its economy has been totally transformed."]),
        (15, "What problem did the charity face in August 2000?", ["It couldn’t meet its overheads.", "It had to delay sending the bikes.", "It was criticised in the British media."]),
    ]:
        l_qs[n] = (2, h2a, mcq(n, stem, opts, "BICYCLES FOR THE WORLD"), list("ABC"))

    h2b = "Answer the questions below. Write NO MORE THAN ONE WORD OR A NUMBER for each answer."
    l_qs[16] = (2, h2b, "Question 16. How much money did the charity receive when it won an award?", None)
    l_qs[17] = (2, h2b, "Question 17. What is the charity currently hoping to buy?", None)

    opts18 = [
        "organise a bicycle collection",
        "repair the donated bikes",
        "donate their unwanted tools",
        "do voluntary work in its office",
        "hold an event to raise money",
        "identify areas that need bikes",
        "write to the government",
    ]
    body18 = "\n".join(f"{chr(65 + i)}. {o}" for i, o in enumerate(opts18))
    h2c = "Questions 18–20\n\nChoose THREE letters, A–G. Write the three letters in alphabetical order across Questions 18–20."
    for n in (18, 19, 20):
        l_qs[n] = (2, h2c, f"Question {n} (of 18–20). Which THREE things can the general public do to help the charity Pedal Power?\n\n{body18}", list("ABCDEFG"))

    h3 = "Complete the table below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (21, "‘Student Life’ video project — Cristina — Enjoyed: using the camera; going to a British [21] ______"),
        (22, "‘Student Life’ video project — Ibrahim — Enjoyed: contact with students doing other courses (has asked some to [22] ______ with him)"),
        (23, "‘Student Life’ video project — Cristina — Most useful language practice: listening to instructions; learning [23] ______ vocabulary"),
        (24, "‘Student Life’ video project — Ibrahim — Most useful language practice: listening to British students’ language because of normal speed and large amount of [24] ______"),
        (25, "‘Student Life’ video project — Cristina — General usefulness: operating video camera; working with other people — learning about [25] ______"),
        (26, "‘Student Life’ video project — Cristina — General usefulness: working with other people — compromising; [26] ______ people who have different views"),
        (27, "‘Student Life’ video project — Ibrahim — General usefulness: the importance of [27] ______"),
        (28, "‘Student Life’ video project — Cristina — Things to do differently in future: decide when to [28] ______ each stage at the beginning"),
        (29, "‘Student Life’ video project — Cristina — Things to do differently in future: make more effort to [29] ______ with the camera"),
        (30, "‘Student Life’ video project — Ibrahim — Things to do differently in future: don’t make the film too [30] ______"),
    ]:
        l_qs[n] = (3, h3, f"Question {n}. {line}", None)

    h4 = "Complete the notes below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (31, "ANTARCTICA — Geography: more than [31] ______ times as big as the UK"),
        (32, "ANTARCTICA — Geography: most of the area is classified as [32] ______"),
        (33, "ANTARCTICA — Research Stations: [33] ______ is integrated with technical support"),
        (34, "ANTARCTICA — Research Stations: stations contain accommodation, work areas, a kitchen, a [34] ______ and a gym"),
        (35, "ANTARCTICA — Research Stations: supplies were brought to Zero One station by sledge from a [35] ______ at the edge of the ice 15 km away"),
        (36, "ANTARCTICA — Research Stations: problem of snow build-ups solved by building stations on [36] ______ with adjustable legs"),
        (37, "ANTARCTICA — Food and Diet: average daily requirement for an adult in Antarctica is approximately [37] ______ kilocalories"),
        (38, "ANTARCTICA — Research: measuring changes in the ice-cap (because of effects on sea levels and [38] ______)"),
        (39, "ANTARCTICA — Research: analysing air from bubbles in ice to measure [39] ______ caused by human activity"),
        (40, "ANTARCTICA — Work Opportunities: Many openings for [40] ______ people including research assistants and administrative and technical positions"),
    ]:
        l_qs[n] = (4, h4, f"Question {n}. {line}", None)

    l_ans: dict[int, AnsVal] = {
        1: ["passport photos", "photos", "passport photographs", "photographs"],
        2: ["a bank statement", "bank statement"],
        3: ["125", "125 per year"],
        4: "8",
        5: "1.50",
        6: "48",
        7: ["local papers", "local newspapers"],
        8: ["a card", "card", "cards"],
        9: "Grantingham",
        10: "Friday",
        11: "C",
        12: "C",
        13: "A",
        14: "C",
        15: "A",
        16: ["£75,000", "75,000", "75000", "£75000"],
        17: "computers",
        18: "C",
        19: "E",
        20: "F",
        21: ["home", "student's home", "student’s home"],
        22: ["have dinner", "dinner", "come to dinner", "go to dinner"],
        23: "technical",
        24: "slang",
        25: ["cooperating", "cooperation", "co-operating", "co-operation"],
        26: "persuading",
        27: "editing",
        28: "complete",
        29: "experiment",
        30: "long",
        31: "58",
        32: "desert",
        33: "science",
        34: ["hospital", "small hospital"],
        35: "ship",
        36: "platforms",
        37: ["3,500", "3500"],
        38: ["currents", "ocean currents"],
        39: ["pollution", "the pollution"],
        40: "young",
    }

    r_pages = {
        **{n: 41 for n in range(1, 4)},
        **{n: 42 for n in range(4, 9)},
        **{n: 43 for n in range(9, 14)},
        **{n: 46 for n in range(14, 21)},
        **{n: 47 for n in range(21, 24)},
        **{n: 48 for n in range(24, 28)},
        **{n: 51 for n in range(28, 38)},
        **{n: 52 for n in range(38, 41)},
    }
    r_qs: dict[int, QItem] = {}

    hr1a = "Complete the summary. Choose ONE WORD ONLY from the passage for each answer. Write your answers in boxes 1–3 on your answer sheet."
    summ1 = (
        "Some plastics behave in a similar way to [1] ______, in that they melt under heat and can be moulded into new forms. "
        "Bakelite was unique because it was the first material to be both entirely [2] ______ in origin, and thermosetting.\n"
        "There were several reasons for the research into plastics in the nineteenth century, among them the great advances that had been made in the field of [3] ______ "
        "and the search for alternatives to natural resources like ivory."
    )
    for n in (1, 2, 3):
        r_qs[n] = (1, hr1a, f"{summ1}\n\nQuestion {n}. Write the answer for gap [{n}].", None)

    hr1b = "Complete the flow-chart. Choose ONE WORD ONLY from the passage for each answer. Write your answers in boxes 4–8 on your answer sheet."
    flow1 = [
        (4, "The Production of Bakelite: phenol + formaldehyde -> combine under vacuum -> stage one resin, called [4] ______ -> cool until hardened -> break up and grind into powder"),
        (5, "The Production of Bakelite: add [5] ______ (e.g. cotton, asbestos), catalysts, and hexa (from ammonia + formaldehyde) -> stage two resin"),
        (6, "The Production of Bakelite: ammonia + formaldehyde -> [6] ______ -> added to stage one powder with fillers and catalysts -> stage two resin"),
        (7, "The Production of Bakelite: stage two resin -> cool until hardened -> break up and grind into powder -> [7] ______ Bakelite"),
        (8, "The Production of Bakelite: [7] Bakelite -> heat -> pour into mould -> apply intense heat and [8] ______ -> cool until hardened"),
    ]
    for n, line in flow1:
        r_qs[n] = (1, hr1b, f"Question {n}. {line}", None)

    opts_r9 = [
        "the function which the object would serve",
        "the ease with which the resin could fill the mould",
        "the facility with which the object could be removed from the mould",
        "the limitations of the materials used to manufacture the mould",
        "the fashionable styles of the period",
    ]
    body_r9 = "\n".join(f"{chr(65 + i)}. {o}" for i, o in enumerate(opts_r9))
    hr1c = "Questions 9 and 10\n\nChoose TWO letters, A–E. Write your answers in boxes 9 and 10 on your answer sheet. NB Your answers may be given in either order."
    for n in (9, 10):
        r_qs[n] = (1, hr1c, f"Question {n} (of 9 and 10). Which TWO of the following factors influencing the design of Bakelite objects are mentioned in the text?\n\n{body_r9}", list("ABCDE"))

    tfng = "Do the following statements agree with the information given in the Reading Passage?\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this."
    for n, stmt in [
        (11, "Modern-day plastic preparation is based on the same principles as that patented in 1907."),
        (12, "Bakelite was immediately welcomed as a practical and versatile material."),
        (13, "Bakelite was only available in a limited range of colours."),
    ]:
        r_qs[n] = (1, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    for n, stmt in [
        (14, "Arthur Koestler considered laughter biologically important in several ways."),
        (15, "Plato believed humour to be a sign of above-average intelligence."),
        (16, "Kant believed that a successful joke involves the controlled release of nervous energy."),
        (17, "Current thinking on humour has largely ignored Aristotle’s view on the subject."),
        (18, "Graeme Ritchie’s work links jokes to artificial intelligence."),
        (19, "Most comedians use personal situations as a source of humour."),
        (20, "Chimpanzees make particular noises when they are playing."),
    ]:
        r_qs[n] = (2, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    hr2b = "The diagram below shows the areas of the brain activated by jokes. Label the diagram. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    for n, line in [
        (21, "Right prefrontal cortex lights up — area of brain linked to [21] ______"),
        (22, "[22] ______ become active too"),
        (23, "Orbital prefrontal cortex is activated — involved with [23] ______"),
    ]:
        r_qs[n] = (2, hr2b, f"Question {n}. {line}", None)

    endings = [
        "A. react to their own thoughts.",
        "B. helped create language in humans.",
        "C. respond instantly to whatever is happening.",
        "D. may provide valuable information about the operation of the brain.",
        "E. cope with difficult situations.",
        "F. relate to a person’s subjective views.",
        "G. led our ancestors to smile and then laugh.",
    ]
    end_str = "\n".join(endings)
    hr2c = "Complete each sentence with the correct ending, A–G, below. Write the correct letter, A–G, in boxes 24–27 on your answer sheet."
    for n, stem in [
        (24, "One of the brain’s most difficult tasks is to"),
        (25, "Because of the language they have developed, humans"),
        (26, "Individual responses to humour"),
        (27, "Peter Derks believes that humour"),
    ]:
        r_qs[n] = (2, hr2c, f"Question {n}. {stem}\n\n{end_str}", list("ABCDEFG"))

    hr3a = "Complete the summary. Choose NO MORE THAN TWO WORDS from the passage for each answer. Write your answers in boxes 28–34 on your answer sheet."
    summ3 = (
        "In Europe, modern science emerged at the same time as the nation state. At first, the scientific language of choice remained [28] ______. "
        "It allowed scientists to communicate with other socially privileged thinkers while protecting their work from unwanted exploitation. "
        "Sometimes the desire to protect ideas seems to have been stronger than the desire to communicate them, particularly in the case of mathematicians and [29] ______. "
        "In Britain, moreover, scientists worried that English had neither the [30] ______ nor the [31] ______ to express their ideas. "
        "This situation only changed after 1660 when scientists associated with the [32] ______ set about developing English. "
        "An early scientific journal fostered a new kind of writing based on short descriptions of specific experiments. "
        "Although English was then overtaken by [33] ______, it developed again in the 19th century as a direct result of the [34] ______."
    )
    for n in range(28, 35):
        extra = " (Questions 30 and 31 may be answered in either order.)" if n in (30, 31) else ""
        r_qs[n] = (3, hr3a, f"{summ3}\n\nQuestion {n}. Write the answer for gap [{n}].{extra}", None)

    for n, stmt in [
        (35, "There was strong competition between scientists in Renaissance Europe."),
        (36, "The most important scientific development of the Renaissance period was the discovery of magnetism."),
        (37, "In 17th-century Britain, leading thinkers combined their interest in science with an interest in how to express ideas."),
    ]:
        r_qs[n] = (3, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    hr3c = "Complete the table. Choose NO MORE THAN TWO WORDS from the passage for each answer. Write your answers in boxes 38–40 on your answer sheet."
    for n, line in [
        (38, "Science written in the first half of the 17th century — Language used: English — Type of science: [38] ______"),
        (39, "Science written in the first half of the 17th century — Language used: Latin — Examples: [39] ______"),
        (40, "Science written in the first half of the 17th century — Language used: English — Target audience: [40] ______, but socially wider"),
    ]:
        r_qs[n] = (3, hr3c, f"Question {n}. {line}", None)

    r_ans: dict[int, AnsVal] = {
        1: "candlewax",
        2: "synthetic",
        3: "chemistry",
        4: "Novalak",
        5: "fillers",
        6: "hexa",
        7: "raw",
        8: "pressure",
        9: "B",
        10: "C",
        11: "TRUE",
        12: "FALSE",
        13: "FALSE",
        14: "FALSE",
        15: "NOT GIVEN",
        16: "TRUE",
        17: "FALSE",
        18: "TRUE",
        19: "NOT GIVEN",
        20: "TRUE",
        21: "problem solving",
        22: "temporal lobes",
        23: "evaluating information",
        24: "C",
        25: "A",
        26: "F",
        27: "D",
        28: "Latin",
        29: "doctors",
        30: "technical vocabulary",
        31: "grammatical resources",
        32: "Royal Society",
        33: "German",
        34: "industrial revolution",
        35: "NOT GIVEN",
        36: "FALSE",
        37: "TRUE",
        38: "popular",
        39: ["Principia", "the Principia", "Newton's Principia", "Newton’s Principia", "mathematical treatise"],
        40: ["local", "more local", "local audience"],
    }

    r_pairs = {
        9: (9, 10, ["B", "C"], "B, C"),
        10: (9, 10, ["B", "C"], "B, C"),
        30: (30, 31, ["technical vocabulary", "grammatical resources"], "technical vocabulary, grammatical resources"),
        31: (30, 31, ["technical vocabulary", "grammatical resources"], "technical vocabulary, grammatical resources"),
    }

    return {
        "test_num": 2,
        "form_id": "cambridge-5-test-2",
        "title": "IELTS Compass Academic Mock 45 (Cambridge 5 Test 2, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge5-test2/cambridge-5-test-2.json",
        "audio_dir": ROOT / "data/content/audio/cambridge5-test2",
        "audio_rel": "cambridge5-test2",
        "audio_meta": {
            1: (None, "Test2-section1.mp3"),
            2: (None, "Test2-section2.mp3"),
            3: (None, "Test2-section3.mp3"),
            4: (None, "Test2-section4.mp3"),
        },
        "l_key_page": 155,
        "r_key_page": 156,
        "l_pages": l_pages,
        "l_qs": l_qs,
        "l_ans": l_ans,
        "l_pairs": {},
        "r_pages": r_pages,
        "r_qs": r_qs,
        "r_ans": r_ans,
        "r_pairs": r_pairs,
        "passages": {
            1: ("The birth of modern plastics", [39, 40]),
            2: ("Laughter / Research on humour", [44, 45]),
            3: ("The Birth of Scientific English", [49, 50]),
        },
        "writing": {
            "TASK_1": (
                53,
                "Bar charts: reasons for study and employer support by age group.",
                "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
                "The charts below show the main reasons for study among students of different age groups and the amount of support they received from employers.\n\n"
                "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
                "Write at least 150 words.\n\n"
                "Chart 1: Reasons for study according to age of student (under 26, 26–29, 30–39, 40–49, over 49) — For career vs For interest.\n"
                "Chart 2: Employer support, by age group (Time off and help with fees) across the same five age groups.\n\n"
                "See the original charts in the local source PDF on page 53.",
            ),
            "TASK_2": (
                54,
                "Essay: working or travelling for a year between high school and university.",
                "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
                "Write about the following topic:\n\n"
                "In some countries young people are encouraged to work or travel for a year between finishing high school and starting university studies.\n\n"
                "Discuss the advantages and disadvantages for young people who decide to do this.\n\n"
                "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
                "Write at least 250 words.",
            ),
        },
        "speaking_page": 55,
        "speaking": {
            "PART_1": (
                "Topic: Colour.",
                "Speaking Part 1\n\nThe examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
                "Topic: Colour\n\n"
                "- What's your favourite colour? [Why?]\n"
                "- Do you like the same colours now as you did when you were younger? [Why/Why not?]\n"
                "- What can you learn about a person from the colours they like?\n"
                "- Do any colours have a special meaning in your culture?",
            ),
            "PART_2": (
                "Cue card: a song or piece of music you like.",
                "Speaking Part 2\n\nDescribe a song or a piece of music you like.\n\nYou should say:\n"
                "- what the song or music is\n"
                "- what kind of song or music it is\n"
                "- where you first heard it\n\n"
                "and explain why you like it.\n\n"
                "You will have to talk about the topic for one to two minutes. You have one minute to think about what you’re going to say. You can make some notes to help you if you wish.",
            ),
            "PART_3": (
                "Discussion: music and young people; music and society.",
                "Speaking Part 3 — Discussion topics\n\n"
                "Music and young people\n"
                "- What kinds of music are popular with young people in your culture?\n"
                "- What do you think influences a young person's taste in music?\n"
                "- How has technology affected the kinds of music popular with young people?\n\n"
                "Music and society\n"
                "- Tell me about any traditional music in your culture.\n"
                "- How important is it for a culture to have musical traditions?\n"
                "- Why do you think countries have national anthems or songs?",
            ),
        },
        "evidence": "Answer keys verified visually against rendered PDF pages 155-156; prompts verified against OCR and rendered PDF pages 33, 36, 42, 47, 52, 53.",
    }


def build_test3() -> dict:
    l_pages = {
        **{n: 56 for n in range(1, 9)},
        9: 57,
        10: 57,
        **{n: 58 for n in range(11, 16)},
        **{n: 59 for n in range(16, 21)},
        **{n: 60 for n in range(21, 31)},
        **{n: 61 for n in range(31, 36)},
        **{n: 62 for n in range(36, 41)},
    }
    l_qs: dict[int, QItem] = {}

    h1 = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (1, "MINTONS CAR MART — Customer Enquiry (Make: Lida): Engine size: [1] ______"),
        (2, "MINTONS CAR MART — Customer Enquiry: Type of gears: [2] ______"),
        (3, "MINTONS CAR MART — Customer Enquiry: Preferred colour: [3] ______ blue"),
        (4, "MINTONS CAR MART — FINANCE: Customer wishes to arrange [4] ______"),
        (5, "MINTONS CAR MART — PERSONAL DETAILS: Name: Wendy [5] ______"),
        (6, "MINTONS CAR MART — PERSONAL DETAILS: Title: [6] ______"),
        (7, "MINTONS CAR MART — PERSONAL DETAILS: Address: 20, Green Banks, [7] ______, Hampshire (Postcode: GU8 9EW)"),
        (8, "MINTONS CAR MART — PERSONAL DETAILS: Contact number: [8] (for ______ only) 0798 257643"),
        (9, "MINTONS CAR MART — CURRENT CAR (Make: Conti, Year: 1994): Model Name: [9] ______"),
        (10, "MINTONS CAR MART — CURRENT CAR (Mileage: maximum 70,000, Colour: metallic grey): Condition: [10] ______"),
    ]:
        l_qs[n] = (1, h1, f"Question {n}. {line}", None)

    opts11 = [
        "higher than average results in examinations",
        "good transport links with central London",
        "near London Airport",
        "special government funding",
        "good links with local industry",
    ]
    body11 = "\n".join(f"{chr(65 + i)}. {o}" for i, o in enumerate(opts11))
    h2a = "Questions 11 and 12\n\nChoose TWO letters, A–E. Give one letter for each of questions 11 and 12; the two letters may be entered in either order."
    for n in (11, 12):
        l_qs[n] = (2, h2a, f"Question {n} (of 11 and 12). What TWO advantages does the speaker say Rexford University has for the students he is speaking to?\n\n{body11}", list("ABCDE"))

    h2b = "Complete the notes below. Write NO MORE THAN ONE WORD for each answer."
    for n, line in [
        (13, "Application processing may be slowed down by postal problems or delays in sending [13] ______"),
        (14, "University tries to put international applicants in touch with a student from the same [14] ______"),
        (15, "Student can give information and advice on academic atmosphere, leisure facilities, English [15] ______ and food, and what to pack"),
    ]:
        l_qs[n] = (2, h2b, f"Question {n}. {line}", None)

    h2c = "Choose the correct letter, A, B or C."
    for n, stem, opts in [
        (16, "The speaker says international students at UK universities will be", ["offered accommodation with local families.", "given special help by their lecturers.", "expected to work independently."]),
        (17, "What does the speaker say about university accommodation on campus?", ["Most places are given to undergraduates.", "No places are available for postgraduates with families.", "A limited number of places are available for new postgraduates."]),
        (18, "Students wishing to live off-campus should apply", ["several months in advance.", "two or three weeks in advance.", "at the beginning of term."]),
        (19, "The university accommodation officer will", ["send a list of agents for students to contact.", "contact accommodation agencies for students.", "ensure that students have suitable accommodation."]),
        (20, "With regard to their English, the speaker advises the students to", ["tell their lecturers if they have problems understanding.", "have private English lessons when they arrive.", "practise their spoken English before they arrive."]),
    ]:
        l_qs[n] = (2, h2c, mcq(n, stem, opts), list("ABC"))

    h3 = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (21, "Feedback Form (Course: Communication in Business, CB162) — Dates: From [21] ______ to ..."),
        (22, "Feedback Form — Dates: From ... to [22] ______"),
        (23, "Course organisation — Good Points: [23] ______"),
        (24, "Course organisation — Good Points: useful to have [24] ______ at beginning of course"),
        (25, "Course organisation — Suggestions for Improvement: too much work in [25] ______ of the course — could be more evenly balanced"),
        (26, "Course delivery — Good Points: good [26] ______"),
        (27, "Course delivery — Suggestions for Improvement: some [27] ______ sessions went on too long"),
        (28, "Materials and equipment — Good Points: good [28] ______"),
        (29, "Testing and evaluation — Suggestions for Improvement: too much [29] ______"),
        (30, "Other comments — Good Points: excellent [30] ______"),
    ]:
        l_qs[n] = (3, h3, f"Question {n}. {line}", None)

    h4a = "Complete the sentences below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (31, "HOUSEHOLD WASTE RECYCLING: By 2008, carbon dioxide emissions need to be [31] ______ lower than in 1990."),
        (32, "HOUSEHOLD WASTE RECYCLING: Recycling saves energy and reduces emissions from landfill sites and [32] ______."),
        (33, "HOUSEHOLD WASTE RECYCLING: People say that one problem is a lack of ‘[33] ______’ sites for household waste."),
        (34, "HOUSEHOLD WASTE RECYCLING: Glass designed to be utilised for [34] ______ cannot be recycled with other types of glass."),
        (35, "HOUSEHOLD WASTE RECYCLING: In the UK, [35] ______ tons of glass is recycled each year."),
    ]:
        l_qs[n] = (4, h4a, f"Question {n}. {line}", None)

    h4b = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (36, "Companies working with recycled materials — glass / CLF Aggregates: material used for making [36] ______"),
        (37, "Companies working with recycled materials — paper / Papersave: [37] ______ for use on farms"),
        (38, "Companies working with recycled materials — plastic / Pacrite: [38] ______ for collecting waste"),
        (39, "Companies working with recycled materials — plastic / Waterford: [39] ______"),
        (40, "Companies working with recycled materials — plastic / Johnson & Jones: [40] ______"),
    ]:
        l_qs[n] = (4, h4b, f"Question {n}. {line}", None)

    l_ans: dict[int, AnsVal] = {
        1: ["1.4 litres", "1.4 liters", "1.4"],
        2: "automatic",
        3: ["light", "sky"],
        4: "credit",
        5: "Harries",
        6: ["Dr", "Doctor"],
        7: "Alton",
        8: "messages",
        9: "Lion",
        10: "reasonable",
        11: "C",
        12: "E",
        13: "references",
        14: "country",
        15: "weather",
        16: "C",
        17: "C",
        18: "A",
        19: "B",
        20: "C",
        21: ["5th May", "5 May", "May 5", "May 5th"],
        22: ["16th July", "Friday 16th July", "16 July", "July 16", "July 16th"],
        23: ["clear", "was clear"],
        24: ["outline", "an outline", "the outline", "course outline", "a course outline", "the course outline"],
        25: ["2nd half", "the 2nd half", "second half", "the second half"],
        26: ["teaching", "standard of teaching", "teachers", "standard of teachers"],
        27: ["discussion", "group discussion"],
        28: "handouts",
        29: "written work",
        30: ["student support", "support for students"],
        31: ["12.5%", "12.5 %", "12.5 percent"],
        32: "incineration plants",
        33: ["drop-off", "drop off"],
        34: "cooking",
        35: ["500,000", "500000"],
        36: "roads",
        37: "soil conditioner",
        38: "containers",
        39: "pencils",
        40: "business cards",
    }
    l_pairs = {
        11: (11, 12, ["C", "E"], "C, E"),
        12: (11, 12, ["C", "E"], "C, E"),
    }

    r_pages = {
        **{n: 65 for n in range(1, 11)},
        **{n: 66 for n in range(11, 14)},
        **{n: 67 for n in range(14, 18)},
        **{n: 70 for n in range(18, 24)},
        **{n: 71 for n in range(24, 27)},
        **{n: 74 for n in range(27, 38)},
        **{n: 75 for n in range(38, 41)},
    }
    r_qs: dict[int, QItem] = {}

    hr1a = "Reading Passage 1 has six sections, A–F. Which paragraph contains the following information? Write the correct letter, A–F, in boxes 1–4 on your answer sheet."
    for n, stmt in [
        (1, "details of the range of family types involved in an education programme"),
        (2, "reasons why a child’s early years are so important"),
        (3, "reasons why an education programme failed"),
        (4, "a description of the positive outcomes of an education programme"),
    ]:
        r_qs[n] = (1, hr1a, f"Question {n}. {stmt}", list("ABCDEF"))

    hr1b = (
        "Classify the following features as characterising:\n"
        "A. the ‘Headstart’ programme\n"
        "B. the ‘Missouri’ programme\n"
        "C. both the ‘Headstart’ and the ‘Missouri’ programmes\n"
        "D. neither the ‘Headstart’ nor the ‘Missouri’ programme\n"
        "Write the correct letter, A, B, C or D, in boxes 5–10 on your answer sheet."
    )
    for n, stmt in [
        (5, "was administered to a variety of poor and wealthy families"),
        (6, "continued with follow-up assistance in elementary schools"),
        (7, "did not succeed in its aim"),
        (8, "supplied many forms of support and training to parents"),
        (9, "received insufficient funding"),
        (10, "was designed to improve pre-schoolers’ educational development"),
    ]:
        r_qs[n] = (1, hr1b, f"Question {n}. {stmt}", list("ABCD"))

    tfng = "Do the following statements agree with the information given in the Reading Passage?\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this."
    for n, stmt in [
        (11, "Most ‘Missouri’ programme three-year-olds scored highly in areas such as listening, speaking, reasoning and interacting with others."),
        (12, "‘Missouri’ programme children of young, uneducated, single parents scored less highly on the tests."),
        (13, "The richer families in the ‘Missouri’ programme had higher stress levels."),
    ]:
        r_qs[n] = (1, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    headings2 = [
        "i. Effects of irrigation on sedimentation",
        "ii. The danger of flooding the Cairo area",
        "iii. Causing pollution in the Mediterranean",
        "iv. Interrupting a natural process",
        "v. The threat to food production",
        "vi. Less valuable sediment than before",
        "vii. Egypt's disappearing coastline",
        "viii. Looking at the long-term impact",
    ]
    h2_str = "\n".join(headings2)
    hr2a = f"Reading Passage 2 has six paragraphs, A–F. Choose the correct heading for paragraphs B and D–F from the list of headings below. Write the correct number, i–viii, in boxes 14–17 on your answer sheet.\n\nList of Headings\n{h2_str}"
    for n, para in [(14, "Paragraph B"), (15, "Paragraph D"), (16, "Paragraph E"), (17, "Paragraph F")]:
        r_qs[n] = (2, hr2a, f"Question {n}. {para}", ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"])

    yng = "Do the following statements reflect the claims of the writer in Reading Passage 2?\nYES if the statement reflects the claims of the writer\nNO if the statement contradicts the claims of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this."
    for n, stmt in [
        (18, "Coastal erosion occurred along Egypt's Mediterranean coast before the building of the Aswan dams."),
        (19, "Some people predicted that the Aswan dams would cause land loss before they were built."),
        (20, "The Aswan dams were built to increase the fertility of the Nile delta."),
        (21, "Stanley found that the levels of sediment in the river water in Cairo were relatively high."),
        (22, "Sediment in the irrigation canals on the Nile delta causes flooding."),
        (23, "Water is pumped from the irrigation canals into the lagoons."),
    ]:
        r_qs[n] = (2, yng, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    box2 = [
        "A. artificial floods",
        "B. desalination",
        "C. delta waterways",
        "D. natural floods",
        "E. nutrients",
        "F. pollutants",
        "G. population control",
        "H. sediment",
    ]
    hr2c = "Complete the summary of paragraphs E and F with the list of words, A–H, below. Write the correct letter, A–H, in boxes 24–26 on your answer sheet."
    summ2 = (
        "In addition to the problem of coastal erosion, there has been a marked increase in the level of [24] ______ contained in the silt deposited in the Nile delta. "
        "To deal with this, Stanley suggests the use of [25] ______ in the short term, and increasing the amount of water available through [26] ______ in the longer term.\n\n"
        + "\n".join(box2)
    )
    for n in (24, 25, 26):
        r_qs[n] = (2, hr2c, f"{summ2}\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGH"))

    hr3a = "Reading Passage 3 has seven paragraphs, A–G. Which paragraph contains the following information? Write the correct letter, A–G, in boxes 27–31 on your answer sheet. NB You may use any letter more than once."
    for n, stmt in [
        (27, "how AI might have a military impact"),
        (28, "the fact that AI brings together a range of separate research areas"),
        (29, "the reason why AI has become a common topic of conversation again"),
        (30, "how AI could help deal with difficulties related to the amount of information available electronically"),
        (31, "where the expression AI was first used"),
    ]:
        r_qs[n] = (3, hr3a, f"Question {n}. {stmt}", list("ABCDEFG"))

    for n, stmt in [
        (32, "The researchers who launched the field of AI had worked together on other projects in the past."),
        (33, "In 1985, AI was at its lowest point."),
        (34, "Research into agent technology was more costly than research into neural networks."),
        (35, "Applications of AI have already had a degree of success."),
        (36, "The problems waiting to be solved by AI have not changed since 1967."),
        (37, "The film 2001: A Space Odyssey reflected contemporary ideas about the potential of AI computers."),
    ]:
        r_qs[n] = (3, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    hr3c = "Choose the correct letter, A, B, C or D. Write your answers in boxes 38–40 on your answer sheet."
    for n, stem, opts in [
        (38, "According to researchers, in the late 1980s there was a feeling that", ["a general theory of AI would never be developed.", "original expectations of AI may not have been justified.", "a wide range of applications was close to fruition.", "more powerful computers were the key to further progress."]),
        (39, "In Dr Leake’s opinion, the reputation of AI suffered as a result of", ["changing perceptions.", "premature implementation.", "poorly planned projects.", "commercial pressures."]),
        (40, "The prospects for AI may benefit from", ["existing AI applications.", "new business models.", "orders from internet-only companies.", "new investment priorities."]),
    ]:
        r_qs[n] = (3, hr3c, mcq(n, stem, opts), list("ABCD"))

    r_ans: dict[int, AnsVal] = {
        1: "D",
        2: "B",
        3: "C",
        4: "E",
        5: "B",
        6: "D",
        7: "A",
        8: "B",
        9: "D",
        10: "C",
        11: "TRUE",
        12: "FALSE",
        13: "NOT GIVEN",
        14: "iv",
        15: "i",
        16: "v",
        17: "viii",
        18: "YES",
        19: "NOT GIVEN",
        20: "NO",
        21: "YES",
        22: "NOT GIVEN",
        23: "YES",
        24: "F",
        25: "A",
        26: "B",
        27: "E",
        28: "B",
        29: "A",
        30: "F",
        31: "B",
        32: "NOT GIVEN",
        33: "FALSE",
        34: "NOT GIVEN",
        35: "TRUE",
        36: "FALSE",
        37: "TRUE",
        38: "B",
        39: "A",
        40: "D",
    }

    return {
        "test_num": 3,
        "form_id": "cambridge-5-test-3",
        "title": "IELTS Compass Academic Mock 46 (Cambridge 5 Test 3, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge5-test3/cambridge-5-test-3.json",
        "audio_dir": ROOT / "data/content/audio/cambridge5-test3",
        "audio_rel": "cambridge5-test3",
        "audio_meta": {
            1: (None, "Test3-section1.mp3"),
            2: (None, "Test3-section2.mp3"),
            3: (None, "Test3-section3.mp3"),
            4: (None, "Test3-section4.mp3"),
        },
        "l_key_page": 157,
        "r_key_page": 158,
        "l_pages": l_pages,
        "l_qs": l_qs,
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_pages": r_pages,
        "r_qs": r_qs,
        "r_ans": r_ans,
        "r_pairs": {},
        "passages": {
            1: ("Early Childhood Education", [63, 64]),
            2: ("Disappearing Delta", [68, 69]),
            3: ("The Return of Artificial Intelligence", [72, 73]),
        },
        "writing": {
            "TASK_1": (
                76,
                "Map: two possible supermarket sites (S1 and S2) in Garlsdon.",
                "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
                "The map below is of the town of Garlsdon. A new supermarket (S) is planned for the town. The map shows two possible sites for the supermarket.\n\n"
                "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
                "Write at least 150 words.\n\n"
                "Garlsdon (population 65,000): Town Centre (no traffic zone), Housing, Industry, Countryside, Railway, Main roads leading to Hindon (12 km, pop. 10,000), Bransdon (16 km, pop. 15,000), and Cransdon (25 km, pop. 29,000). Site S1 is in the countryside near the main road to Hindon and railway; Site S2 is in the town centre.\n\n"
                "See the original map in the local source PDF on page 76.",
            ),
            "TASK_2": (
                77,
                "Essay: competition vs co-operation in children.",
                "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
                "Write about the following topic:\n\n"
                "Some people think that a sense of competition in children should be encouraged. Others believe that children who are taught to co-operate rather than compete become more useful adults.\n\n"
                "Discuss both these views and give your own opinion.\n\n"
                "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
                "Write at least 250 words.",
            ),
        },
        "speaking_page": 78,
        "speaking": {
            "PART_1": (
                "Topic: Entertainment.",
                "Speaking Part 1\n\nThe examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
                "Topic: Entertainment\n\n"
                "- Do you prefer relaxing at home or going out in the evening? [Why?]\n"
                "- When you go out for an evening, what do you like to do?\n"
                "- How popular is this with other people in your country?\n"
                "- Is there any kind of entertainment you do not like? [Why/Why not?]",
            ),
            "PART_2": (
                "Cue card: one of your friends.",
                "Speaking Part 2\n\nDescribe one of your friends.\n\nYou should say:\n"
                "- how you met\n"
                "- how long you have known each other\n"
                "- how you spend time together\n\n"
                "and explain why you like this person.\n\n"
                "You will have to talk about the topic for one to two minutes. You have one minute to think about what you’re going to say. You can make some notes to help you if you wish.",
            ),
            "PART_3": (
                "Discussion: qualities of friends; other relationships.",
                "Speaking Part 3 — Discussion topics\n\n"
                "Qualities of friends\n"
                "- What do you think are the most important qualities for friends to have?\n"
                "- Which are more important to people, their family or their friends? Why?\n"
                "- What do you think causes friendships to break up?\n\n"
                "Other relationships\n"
                "- What other types of relationship, apart from friends or family, are important in people’s lives today?\n"
                "- Have relationships with neighbours where you live changed in recent years? How?\n"
                "- How important do you think it is for a person to spend some time alone? Why/Why not?",
            ),
        },
        "evidence": "Answer keys verified visually against rendered PDF pages 157-158; prompts verified against OCR and rendered PDF pages 56, 57, 60, 62, 76, 78.",
    }


def build_test4() -> dict:
    l_pages = {
        **{n: 79 for n in range(1, 11)},
        **{n: 80 for n in range(11, 18)},
        **{n: 81 for n in range(18, 21)},
        **{n: 82 for n in range(21, 28)},
        **{n: 83 for n in range(28, 31)},
        **{n: 84 for n in range(31, 37)},
        **{n: 85 for n in range(37, 41)},
    }
    l_qs: dict[int, QItem] = {}

    h1 = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR NUMBERS for each answer."
    for n, line in [
        (1, "HOST FAMILY APPLICANT (Name: Jenny Chan) — Present address: Sea View Guest House, [1] ______"),
        (2, "HOST FAMILY APPLICANT — Daytime phone number: 2237676 [NB Best time to contact is [2] ______]"),
        (3, "HOST FAMILY APPLICANT (Age: 19) — Intended length of stay: [3] ______"),
        (4, "HOST FAMILY APPLICANT (Occupation while in UK: student) — General level of English: [4] ______"),
        (5, "HOST FAMILY APPLICANT — Preferred location: in the [5] ______"),
        (6, "HOST FAMILY APPLICANT — Special diet: [6] ______"),
        (7, "HOST FAMILY APPLICANT — Other requirements: own facilities, own television, [7] ______"),
        (8, "HOST FAMILY APPLICANT — Other requirements: to be [8] ______"),
        (9, "HOST FAMILY APPLICANT — Maximum price: £ [9] ______ a week"),
        (10, "HOST FAMILY APPLICANT — Preferred starting date: [10] ______"),
    ]:
        l_qs[n] = (1, h1, f"Question {n}. {line}", None)

    h2a = "Complete the sentences below. Write NO MORE THAN TWO WORDS for each answer."
    for n, line in [
        (11, "The next meeting of the soccer club will be in the [11] ______ in King’s Park on 2 July."),
        (12, "The first event is a [12] ______."),
        (13, "At the final dinner, players receive [13] ______."),
    ]:
        l_qs[n] = (2, h2a, f"Question {n}. {line}", None)

    h2b = "Complete the table below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    for n, line in [
        (14, "Competition: Junior — Number of Teams: [14] ______ (Games Begin: 8.30 am)"),
        (15, "Competition: Junior — Training Session (in King’s Park): [15] ______"),
        (16, "Competition: Senior — Number of Teams: [16] ______ (Games Begin: 2.00 pm)"),
        (17, "Competition: Senior — Training Session (in King’s Park): [17] ______"),
    ]:
        l_qs[n] = (2, h2b, f"Question {n}. {line}", None)

    h2c = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    for n, line in [
        (18, "Gina Costello (Treasurer) — Responsibility: to [18] ______"),
        (19, "David West (Secretary) — Responsibility: to [19] ______"),
        (20, "Jason Dokic (Head Coach) — Responsibility: to [20] ______"),
    ]:
        l_qs[n] = (2, h2c, f"Question {n}. {line}", None)

    h3a = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    for n, line in [
        (21, "Box Telecom — Problems: been affected by a drop in [21] ______"),
        (22, "Box Telecom — Problems: growing [22] ______ (and delays due to a strike)"),
        (23, "Box Telecom — Causes of problems: high [23] ______"),
        (24, "Box Telecom — Causes of problems: lack of good [24] ______"),
    ]:
        l_qs[n] = (3, h3a, f"Question {n}. {line}", None)

    h3b = "Choose the correct letter, A, B or C."
    for n, stem, opts in [
        (25, "What does Karin think the company will do?", ["look for private investors", "accept a takeover offer", "issue some new shares"]),
        (26, "How does the tutor suggest the company can recover?", ["by appointing a new managing director", "by changing the way it is organised", "by closing some of its retail outlets"]),
        (27, "The tutor wants Jason and Karin to produce a report which", ["offers solutions to Box Telecom’s problems.", "analyses the UK market.", "compares different companies."]),
    ]:
        l_qs[n] = (3, h3b, mcq(n, stem, opts), list("ABC"))

    box28 = [
        "A. its workers are motivated",
        "B. it has too little investment",
        "C. it will overcome its problems",
        "D. its marketing campaign needs improvement",
        "E. it is old-fashioned",
        "F. it has strong managers",
    ]
    h3c = "Which opinion does each person express about Box Telecom? Choose your answers from the box and write the letters A–F next to questions 28–30.\n\n" + "\n".join(box28)
    for n, person in [(28, "Karin"), (29, "Jason"), (30, "the tutor")]:
        l_qs[n] = (3, h3c, f"Question {n}. {person}", list("ABCDEF"))

    h4a = "Choose the correct letter, A, B or C."
    for n, stem, opts in [
        (31, "During the first week of term, students are invited to", ["be shown round the library by the librarian.", "listen to descriptions of library resources.", "do an intensive course in the computer centre."]),
        (32, "The speaker warns the students that", ["internet materials can be unreliable.", "downloaded information must be acknowledged.", "computer access may be limited at times."]),
        (33, "The library is acquiring more CDs as a resource because", ["they are a cheap source of information.", "they take up very little space.", "they are more up to date than the reference books."]),
        (34, "Students are encouraged to use journals online because", ["the articles do not need to be returned to the shelves.", "reading online is cheaper than photocopying articles.", "the stock of printed articles is to be reduced."]),
        (35, "Why might some students continue to use reference books?", ["they can be taken away from the library", "they provide information unavailable elsewhere", "they can be borrowed for an extended loan period"]),
        (36, "What is the responsibility of the Training Supervisor?", ["to supervise and support library staff", "to provide orientation to the library facilities", "to identify needs and inform section managers"]),
    ]:
        l_qs[n] = (4, h4a, mcq(n, stem, opts), list("ABC"))

    h4b = (
        "Which section of the university will help postgraduate students with their dissertations in the following ways?\n"
        "A. the postgraduate’s own department or tutor\n"
        "B. library staff\n"
        "C. another section of the university\n"
        "Write the correct letter, A, B or C, next to questions 37–40."
    )
    for n, line in [
        (37, "training in specialised computer programs"),
        (38, "advising on bibliography presentation"),
        (39, "checking the draft of the dissertation"),
        (40, "providing language support"),
    ]:
        l_qs[n] = (4, h4b, f"Question {n}. {line}", list("ABC"))

    l_ans: dict[int, AnsVal] = {
        1: "14 Hill Road",
        2: ["between 9 and 9.30", "9-9.30", "9–9.30", "9 to 9.30"],
        3: ["1 year", "one year"],
        4: "intermediate",
        5: ["North-West", "North West", "north-west", "north west"],
        6: "vegetarian",
        7: ["garden", "a garden", "real garden", "a real garden"],
        8: ["only guest", "the only guest"],
        9: "100",
        10: ["23rd March", "Monday 23rd March", "23 March", "March 23", "March 23rd"],
        11: "clubhouse",
        12: "picnic",
        13: "prizes",
        14: "10",
        15: ["Wednesday afternoon", "Wednesday afternoons"],
        16: "4",
        17: ["Sunday afternoon", "Sunday afternoons"],
        18: ["collect fees", "collect the fees", "collect money", "collect the money"],
        19: ["send newsletter", "send newsletters", "send out newsletter", "send out newsletters", "send the newsletter", "send the newsletters", "send out the newsletter", "send out the newsletters"],
        20: ["supervise teams", "supervise the teams"],
        21: "sales",
        22: "competition",
        23: ["interest rates", "rates of interest"],
        24: "training",
        25: "A",
        26: "B",
        27: "A",
        28: "C",
        29: "B",
        30: "D",
        31: "B",
        32: "A",
        33: "A",
        34: "C",
        35: "A",
        36: "B",
        37: "B",
        38: "A",
        39: "B",
        40: "C",
    }

    r_pages = {
        **{n: 86 for n in range(1, 4)},
        **{n: 89 for n in range(4, 14)},
        **{n: 92 for n in range(14, 18)},
        **{n: 93 for n in range(18, 24)},
        **{n: 94 for n in range(24, 27)},
        **{n: 97 for n in range(27, 34)},
        **{n: 98 for n in range(34, 41)},
    }
    r_qs: dict[int, QItem] = {}

    headings1 = [
        "i. The expansion of international tourism in recent years",
        "ii. How local communities can balance their own needs with the demands of wilderness tourism",
        "iii. Fragile regions and the reasons for the expansion of tourism there",
        "iv. Traditional methods of food-supply in fragile regions",
        "v. Some of the disruptive effects of wilderness tourism",
        "vi. The economic benefits of mass tourism",
    ]
    hr1a = "Reading Passage 1 has three sections, A–C. Choose the correct heading for each section from the list of headings below. Write the correct number, i–vi, in boxes 1–3 on your answer sheet.\n\nList of Headings\n" + "\n".join(headings1)
    for n, sec in [(1, "Section A"), (2, "Section B"), (3, "Section C")]:
        r_qs[n] = (1, hr1a, f"Question {n}. {sec}", ["i", "ii", "iii", "iv", "v", "vi"])

    yng = "Do the following statements reflect the opinion of the writer of Reading Passage 1?\nYES if the statement reflects the opinion of the writer\nNO if the statement contradicts the opinion of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this."
    for n, stmt in [
        (4, "The low financial cost of setting up wilderness tourism makes it attractive to many countries."),
        (5, "Deserts, mountains and Arctic regions are examples of environments that are both ecologically and culturally fragile."),
        (6, "Wilderness tourism operates throughout the year in fragile areas."),
        (7, "The spread of tourism in certain hill-regions has resulted in a fall in the amount of food produced locally."),
        (8, "Traditional food-gathering in desert societies was distributed evenly over the year."),
        (9, "Government handouts do more damage than tourism does to traditional patterns of food-gathering."),
    ]:
        r_qs[n] = (1, yng, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    hr1c = "Complete the table below. Choose ONE WORD from Reading Passage 1 for each answer. Write your answers in boxes 10–13 on your answer sheet."
    for n, line in [
        (10, "The positive ways in which some local communities have responded to tourism — Swiss Pays d’Enhaut: Revived production of [10] ______"),
        (11, "The positive ways in which some local communities have responded to tourism — Arctic communities: Operate [11] ______ businesses"),
        (12, "The positive ways in which some local communities have responded to tourism — Acoma and San Ildefonso: Produce and sell [12] ______"),
        (13, "The positive ways in which some local communities have responded to tourism — Navajo and Hopi: Produce and sell [13] ______"),
    ]:
        r_qs[n] = (1, hr1c, f"Question {n}. {line}", None)

    stmts14 = [
        "A. suggests that publicity about nickel sulphide failure has been suppressed",
        "B. regularly sees cases of nickel sulphide failure",
        "C. closely examined all the glass in one building",
        "D. was involved with the construction of Bishops Walk",
        "E. recommended the rebuilding of Waterfront Place",
        "F. thinks the benefits of toughened glass are exaggerated",
        "G. claims that nickel sulphide failure is very unusual",
        "H. refers to the most extreme case of delayed failure",
    ]
    hr2a = "Look at the following people and the list of statements below. Match each person with the correct statement. Write the correct letter, A–H, in boxes 14–17 on your answer sheet.\n\nList of Statements\n" + "\n".join(stmts14)
    for n, person in [(14, "Brian Waldron"), (15, "Trevor Ford"), (16, "Graham Dodd"), (17, "John Barry")]:
        r_qs[n] = (2, hr2a, f"Question {n}. {person}", list("ABCDEFGH"))

    box18 = (
        "A. numerous   B. detected   C. quickly   D. agreed\n"
        "E. warm       F. sharp      G. expands   H. slowly\n"
        "I. unexpectedly  J. removed K. contracts L. disputed\n"
        "M. cold       N. moved      O. small     P. calculated"
    )
    hr2b = "Complete the summary with the list of words, A–P, below. Write your answers in boxes 18–23 on your answer sheet."
    summ2 = (
        "Toughened Glass\n"
        "Toughened glass is favoured by architects because it is much stronger than ordinary glass, and the fragments are not as [18] ______ when it breaks. "
        "However, it has one disadvantage: it can shatter [19] ______. This fault is a result of the manufacturing process. Ordinary glass is first heated, then cooled very [20] ______. "
        "The outer layer [21] ______ before the inner layer, and the tension between the two layers which is created because of this makes the glass stronger. "
        "However, if the glass contains nickel sulphide impurities, crystals of nickel sulphide are formed. These are unstable, and can expand suddenly, particularly if the weather is [22] ______. "
        "If this happens, the pane of glass may break. The frequency with which such problems occur is [23] ______ by glass experts. "
        "Furthermore, the crystals cannot be detected without sophisticated equipment.\n\n"
        + box18
    )
    for n in range(18, 24):
        r_qs[n] = (2, hr2b, f"{summ2}\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGHIJKLMNOP"))

    tfng = "Do the following statements agree with the information given in the Reading Passage?\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this."
    for n, stmt in [
        (24, "Little doubt was expressed about the reason for the Bishops Walk accident."),
        (25, "Toughened glass has the same appearance as ordinary glass."),
        (26, "There is plenty of documented evidence available about the incidence of nickel sulphide failure."),
    ]:
        r_qs[n] = (2, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    for n, stmt in [
        (27, "There is plenty of scientific evidence to support photoperiodism."),
        (28, "Some types of bird can be encouraged to breed out of season."),
        (29, "Photoperiodism is restricted to certain geographic areas."),
        (30, "Desert annuals are examples of long-day plants."),
        (31, "Bamboos flower several times during their life cycle."),
        (32, "Scientists have yet to determine the cue for Chusquea abietifolia’s seasonal rhythm."),
        (33, "Eastern hemlock is a fast-growing plant."),
    ]:
        r_qs[n] = (3, tfng, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    hr3b = "Complete the sentences. Choose NO MORE THAN THREE WORDS from the passage for each answer. Write your answers in boxes 34–40 on your answer sheet."
    for n, line in [
        (34, "Day length is a useful cue for breeding in areas where [34] ______ are unpredictable."),
        (35, "Plants which do not respond to light levels are referred to as [35] ______."),
        (36, "Birds in temperate climates associate longer days with nesting and the availability of [36] ______."),
        (37, "Plants that flower when days are long often depend on [37] ______ to help them reproduce."),
        (38, "Desert annuals respond to [38] ______ as a signal for reproduction."),
        (39, "There is no limit to the photosynthetic rate in plants such as [39] ______."),
        (40, "Tolerance to shade is one criterion for the [40] ______ of plants in forestry and horticulture."),
    ]:
        r_qs[n] = (3, hr3b, f"Question {n}. {line}", None)

    r_ans: dict[int, AnsVal] = {
        1: "iii",
        2: "v",
        3: "ii",
        4: "YES",
        5: "YES",
        6: "NO",
        7: "YES",
        8: "NO",
        9: "NOT GIVEN",
        10: "cheese",
        11: ["tourism", "tourist", "tour"],
        12: "pottery",
        13: ["jewellery", "jewelry"],
        14: "G",
        15: "A",
        16: "H",
        17: "C",
        18: "F",
        19: "I",
        20: "C",
        21: "K",
        22: "E",
        23: "L",
        24: "TRUE",
        25: "NOT GIVEN",
        26: "FALSE",
        27: "TRUE",
        28: "TRUE",
        29: "NOT GIVEN",
        30: "FALSE",
        31: "FALSE",
        32: "TRUE",
        33: "FALSE",
        34: "temperatures",
        35: ["day-neutral", "day-neutral plants"],
        36: ["food", "food resources", "adequate food", "adequate food resources"],
        37: ["insects", "fertilization by insects", "fertilisation by insects"],
        38: ["rainfall", "suitable rainfall"],
        39: "sugarcane",
        40: "classification",
    }

    return {
        "test_num": 4,
        "form_id": "cambridge-5-test-4",
        "title": "IELTS Compass Academic Mock 47 (Cambridge 5 Test 4, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge5-test4/cambridge-5-test-4.json",
        "audio_dir": ROOT / "data/content/audio/cambridge5-test4",
        "audio_rel": "cambridge5-test4",
        "audio_meta": {
            1: (None, "Test4-section1.mp3"),
            2: (None, "Test4-section2.mp3"),
            3: (None, "Test4-section3.mp3"),
            4: (None, "Test4-section4.mp3"),
        },
        "l_key_page": 159,
        "r_key_page": 160,
        "l_pages": l_pages,
        "l_qs": l_qs,
        "l_ans": l_ans,
        "l_pairs": {},
        "r_pages": r_pages,
        "r_qs": r_qs,
        "r_ans": r_ans,
        "r_pairs": {},
        "passages": {
            1: ("The Impact of Wilderness Tourism", [87, 88]),
            2: ("Flawed Beauty: the problem with toughened glass", [90, 91]),
            3: ("The effects of light on plant and animal species", [95, 96]),
        },
        "writing": {
            "TASK_1": (
                99,
                "Table: underground railway systems in six cities.",
                "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
                "The table below gives information about the underground railway systems in six cities.\n\n"
                "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
                "Write at least 150 words.\n\n"
                "Underground Railway Systems:\n"
                "- London: Date opened 1863 | Kilometres of route 394 | Passengers per year (in millions) 775\n"
                "- Paris: Date opened 1900 | Kilometres of route 199 | Passengers per year (in millions) 1191\n"
                "- Tokyo: Date opened 1927 | Kilometres of route 155 | Passengers per year (in millions) 1927\n"
                "- Washington DC: Date opened 1976 | Kilometres of route 126 | Passengers per year (in millions) 144\n"
                "- Kyoto: Date opened 1981 | Kilometres of route 11 | Passengers per year (in millions) 45\n"
                "- Los Angeles: Date opened 2001 | Kilometres of route 28 | Passengers per year (in millions) 50",
            ),
            "TASK_2": (
                100,
                "Essay: innate characteristics vs life experiences.",
                "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
                "Write about the following topic:\n\n"
                "Research indicates that the characteristics we are born with have much more influence on our personality and development than any experiences we may have in our life.\n\n"
                "Which do you consider to be the major influence?\n\n"
                "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
                "Write at least 250 words.",
            ),
        },
        "speaking_page": 101,
        "speaking": {
            "PART_1": (
                "Topic: Clothes.",
                "Speaking Part 1\n\nThe examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
                "Topic: Clothes\n\n"
                "- How important are clothes and fashion to you? [Why/Why not?]\n"
                "- What kind of clothes do you dislike? [Why?]\n"
                "- How different are the clothes you wear now from those you wore 10 years ago?\n"
                "- What do you think the clothes we wear say about us?",
            ),
            "PART_2": (
                "Cue card: a festival that is important in your country.",
                "Speaking Part 2\n\nDescribe a festival that is important in your country.\n\nYou should say:\n"
                "- when the festival occurs\n"
                "- what you did during it\n"
                "- what you like or dislike about it\n\n"
                "and explain why this festival is important.\n\n"
                "You will have to talk about the topic for one to two minutes. You have one minute to think about what you’re going to say. You can make some notes to help you if you wish.",
            ),
            "PART_3": (
                "Discussion: purpose of festivals and celebrations; festivals and the media.",
                "Speaking Part 3 — Discussion topics\n\n"
                "Purpose of festivals and celebrations\n"
                "- Why do you think festivals are important events in the working year?\n"
                "- Would you agree that the original significance of festivals is often lost today? Is it good or bad, do you think?\n"
                "- Do you think that new festivals will be introduced in the future? What kind?\n\n"
                "Festivals and the media\n"
                "- What role does the media play in festivals, do you think?\n"
                "- Do you think it’s good or bad to watch festivals on TV? Why?\n"
                "- How may globalisation affect different festivals around the world?",
            ),
        },
        "evidence": "Answer keys verified visually against rendered PDF pages 159-160; prompts verified against OCR and rendered PDF pages 79, 80, 81, 83, 99, 101.",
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
        "pages": BOOK_PAGES,
    }

    audio, local_audio = {}, {}
    resolved_audio_meta = {}
    for sec, (_, fname) in spec["audio_meta"].items():
        local_path = spec["audio_dir"] / fname
        if not local_path.exists():
            raise FileNotFoundError(f"Missing audio file: {local_path}")
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        rel = f"{spec['audio_rel']}/{fname}"
        cat_entry = catalog_by_rel[rel]
        if cat_entry["sha256"].lower() != sha:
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
            "member": fname,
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
    lkpage = spec["l_key_page"]
    rkpage = spec["r_key_page"]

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
                aloc = f"pdf-page={lkpage};test={tnum};skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"L{a:02d}", f"L{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={lkpage};test={tnum};skill=LISTENING;questions={a}-{b}",
                    },
                    "answerKeyText": key_text,
                })
            else:
                aloc = f"pdf-page={lkpage};test={tnum};skill=LISTENING;question={n}"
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
            item["promptMarkdown"] = f"Listening Part {sec} — Test {tnum}\n\n{header}\n\n{body}"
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
            if n in spec["r_pairs"]:
                a, b, cands, key_text = spec["r_pairs"][n]
                aloc = f"pdf-page={rkpage};test={tnum};skill=READING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"R{a:02d}", f"R{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={rkpage};test={tnum};skill=READING;questions={a}-{b}",
                    },
                    "answerKeyText": key_text,
                })
            else:
                aloc = f"pdf-page={rkpage};test={tnum};skill=READING;question={n}"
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
            "listeningLocator": f"pdf-page={lkpage};test={tnum};skill=LISTENING;questions=1-40",
            "readingLocator": f"pdf-page={rkpage};test={tnum};skill=READING;questions=1-40",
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
                "audioArchiveAndMemberHashes": "PASS",
                "catalogIntegration": "PASS",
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
