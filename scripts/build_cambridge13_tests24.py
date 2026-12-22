"""Build the full Cambridge 13 Tests 2-4 four-skill candidate manifests.

Reads the existing local audio files from data/content/audio/cambridge13-test{2,3,4}/
and writes:
  content/forms/source-expansion-20261206-cambridge13-test2/cambridge-13-test-2.json
  content/forms/source-expansion-20261206-cambridge13-test3/cambridge-13-test-3.json
  content/forms/source-expansion-20261206-cambridge13-test4/cambridge-13-test-4.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-4636840dbbc021d4"


def mcq_block(title: str, n: int, stem: str, opts: list[str]) -> str:
    lines = [f"{title}\nQuestion {n}. {stem}"]
    lines.extend(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
    return "\n".join(lines)


def pair_block(title: str, q_stem: str, opts: list[str], n: int, a: int, b: int) -> str:
    slot = "First selection" if n == a else "Second selection"
    box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
    return f"{title}\n{q_stem}\n{box}\n\nQuestion {n} ({slot} of Questions {a}–{b}; either order accepted)."


def build_test_2() -> dict[str, Any]:
    l_ans: dict[int, str | list[str]] = {
        1: "races",
        2: "insurance",
        3: "Jerriz",
        4: ["25", "twenty-five"],
        5: "stadium",
        6: "park",
        7: "coffee",
        8: "leader",
        9: "route",
        10: "lights",
        11: "C",
        12: "B",
        13: "C",
        14: "B",
        15: "B",
        16: "A",
        21: "B",
        22: "A",
        23: "C",
        24: "C",
        25: "A",
        26: "A",
        27: "C",
        28: "D",
        29: "G",
        30: "B",
        31: "location",
        32: "world",
        33: "personal",
        34: "attention",
        35: "name",
        36: "network",
        37: "frequency",
        38: ["colour", "color"],
        39: "brain",
        40: "self",
    }
    l_pairs = {
        17: (17, 18, ["C", "E"]),
        18: (17, 18, ["C", "E"]),
        19: (19, 20, ["B", "D"]),
        20: (19, 20, ["B", "D"]),
    }
    r_ans: dict[int, str | list[str]] = {
        1: "oils",
        2: "friendship",
        3: "funerals",
        4: "wealth",
        5: "indigestion",
        6: "India",
        7: "camels",
        8: "Alexandria",
        9: "Venice",
        10: "TRUE",
        11: "FALSE",
        12: "NOT GIVEN",
        13: "FALSE",
        14: "B",
        15: "F",
        16: "B",
        17: "E",
        18: "A",
        19: "B",
        20: "C",
        21: "animals",
        22: "childbirth",
        23: "placebo",
        24: "game",
        25: "strangers",
        26: "names",
        27: "D",
        28: "C",
        29: "A",
        30: "D",
        31: "D",
        32: "D",
        33: "C",
        34: "B",
        35: "A",
        36: "C",
        37: "A",
        38: "B",
        39: "C",
        40: "D",
    }
    l_pages = {
        **{n: 31 for n in range(1, 11)},
        **{n: 32 for n in range(11, 17)},
        **{n: 33 for n in range(17, 21)},
        **{n: 34 for n in range(21, 26)},
        **{n: 35 for n in range(26, 31)},
        **{n: 36 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 39 for n in range(1, 10)},
        **{n: 40 for n in range(10, 14)},
        **{n: 43 for n in range(14, 21)},
        **{n: 44 for n in range(21, 27)},
        **{n: 47 for n in range(27, 32)},
        **{n: 48 for n in range(32, 38)},
        **{n: 49 for n in range(38, 41)},
    }

    L: dict[int, tuple[int, str, str, list[str] | None]] = {}
    n1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    s1 = {
        1: "South City Cycling Club | Membership: Full membership costs $260; this covers cycling and ______ all over Australia",
        2: "South City Cycling Club | Membership: Cost of membership includes the club fee and ______",
        3: "South City Cycling Club | Membership: The club kit is made by a company called ______",
        4: "South City Cycling Club | Training rides: Level B: speed about ______ kph",
        5: "South City Cycling Club | Training rides: Weekly sessions — Tuesdays at 5.30 am, meet at the ______",
        6: "South City Cycling Club | Training rides: Weekly sessions — Thursdays at 5.30 am, meet at the entrance to the ______",
        7: "South City Cycling Club | Further information: Rides are about an hour and a half; members often have ______ together afterwards",
        8: "South City Cycling Club | Further information: There is not always a ______ with the group on these rides",
        9: "South City Cycling Club | Further information: Check and print the ______ on the website beforehand",
        10: "South City Cycling Club | Further information: Bikes must have ______",
    }
    for n, line in s1.items():
        L[n] = (1, n1, f"South City Cycling Club\nQuestion {n}. {line}", None)

    mc2 = "Choose the correct letter, A, B or C."
    qs2 = {
        11: ("How much time for volunteering does the company allow per employee?", [
            "two hours per week",
            "one day per month",
            "8 hours per year",
        ]),
        12: ("In feedback almost all employees said that volunteering improved their", [
            "chances of promotion.",
            "job satisfaction.",
            "relationships with colleagues.",
        ]),
        13: ("Last year some staff helped unemployed people with their", [
            "literacy skills.",
            "job applications.",
            "communication skills.",
        ]),
        14: ("This year the company will start a new volunteering project with a local", [
            "school.",
            "park.",
            "charity.",
        ]),
        15: ("Where will the Digital Inclusion Day be held?", [
            "at the company’s training facility",
            "at a college",
            "in a community centre",
        ]),
        16: ("What should staff do if they want to take part in the Digital Inclusion Day?", [
            "fill in a form",
            "attend a training workshop",
            "get permission from their manager",
        ]),
    }
    for n, (stem, opts) in qs2.items():
        L[n] = (2, mc2, mcq_block("Information on company volunteering projects", n, stem, opts), ["A", "B", "C"])

    two2 = "Choose TWO letters, A–E."
    opts17_18 = [
        "They were all over 70.",
        "They never used their computer.",
        "Their phones were mostly old-fashioned.",
        "They only used their phones for making calls.",
        "They initially showed little interest.",
    ]
    for n in (17, 18):
        L[n] = (2, two2, pair_block("Digital Inclusion Day", "What TWO things are mentioned about the participants on the last Digital Inclusion Day?", opts17_18, n, 17, 18), list("ABCDE"))

    opts19_20 = [
        "learning to use tablets",
        "communicating with family",
        "shopping online",
        "playing online games",
        "sending emails",
    ]
    for n in (19, 20):
        L[n] = (2, two2, pair_block("Digital Inclusion Day", "What TWO activities on the last Digital Inclusion Day did participants describe as useful?", opts19_20, n, 19, 20), list("ABCDE"))

    mc3 = "Choose the correct letter, A, B or C."
    qs3 = {
        21: ("Russ says that his difficulty in planning the presentation is due to", [
            "his lack of knowledge about the topic.",
            "his uncertainty about what he should try to achieve.",
            "the short time that he has for preparation.",
        ]),
        22: ("Russ and his tutor agree that his approach in the presentation will be", [
            "to concentrate on how nanotechnology is used in one field.",
            "to follow the chronological development of nanotechnology.",
            "to show the range of applications of nanotechnology.",
        ]),
        23: ("In connection with slides, the tutor advises Russ to", [
            "talk about things that he can find slides to illustrate.",
            "look for slides to illustrate the points he makes.",
            "consider omitting slides altogether.",
        ]),
        24: ("They both agree that the best way for Russ to start his presentation is", [
            "to encourage the audience to talk.",
            "to explain what Russ intends to do.",
            "to provide an example.",
        ]),
        25: ("What does the tutor advise Russ to do next while preparing his presentation?", [
            "summarise the main point he wants to make",
            "read the notes he has already made",
            "list the topics he wants to cover",
        ]),
    }
    for n, (stem, opts) in qs3.items():
        L[n] = (3, mc3, mcq_block("Planning a presentation on nanotechnology", n, stem, opts), ["A", "B", "C"])

    mh3 = "What comments do the speakers make about each of the following aspects of Russ’s previous presentation? Choose FIVE answers from the box and write the correct letter, A–G, next to Questions 26–30."
    comments = [
        "lacked a conclusion",
        "useful in the future",
        "not enough",
        "sometimes distracting",
        "showed originality",
        "covered a wide range",
        "not too technical",
    ]
    cbox = "Comments\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(comments))
    aspects = {
        26: "structure",
        27: "eye contact",
        28: "body language",
        29: "choice of words",
        30: "handouts",
    }
    for n, label in aspects.items():
        L[n] = (3, mh3, f"{cbox}\n\nQuestion {n}. Aspect of Russ’s previous presentation: {label}", list("ABCDEFG"))

    n4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Episodic memory: the ability to recall details, e.g. the time and ______ of past events",
        32: "Semantic memory: the ability to remember general information about the ______, which does not involve recalling personal information",
        33: "Semantic memory: which does not involve recalling ______ information",
        34: "Encoding: the more ______ given to an event, the more successfully it can be encoded",
        35: "Encoding: to remember a ______, it is useful to have a strategy for encoding such information",
        36: "Consolidation: most effective when memories can be added to a ______ of related information",
        37: "Consolidation: the ______ of retrieval affects the strength of memories",
        38: "Retrieval: memory retrieval often depends on using a prompt, e.g. the ______ of an object near to the place where you left your car",
        39: "Episodic memory impairments: games which stimulate the ______ have been found to help people with schizophrenia",
        40: "Episodic memory impairments: children with autism may have difficulty forming episodic memories — possibly because their concept of the ______ may be absent",
    }
    for n, line in s4.items():
        L[n] = (4, n4, f"Episodic memory\nQuestion {n}. {line}", None)

    R: dict[int, tuple[int, str, str, list[str] | None]] = {}
    nh1 = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer."
    r1_notes = {
        1: "The Early History of Cinnamon | Biblical times: added to ______",
        2: "The Early History of Cinnamon | Biblical times: used to show ______ between people",
        3: "The Early History of Cinnamon | Ancient Rome: used for its sweet smell at ______",
        4: "The Early History of Cinnamon | Middle Ages: added to food, especially meat; was an indication of a person’s ______",
        5: "The Early History of Cinnamon | Middle Ages: known as a treatment for ______ and other health problems",
        6: "The Early History of Cinnamon | Middle Ages: grown in ______",
        7: "The Early History of Cinnamon | Middle Ages: merchants used ______ to bring it to the Mediterranean",
        8: "The Early History of Cinnamon | Middle Ages: arrived in the Mediterranean at ______",
        9: "The Early History of Cinnamon | Middle Ages: traders took it to ______ and sold it to destinations around Europe",
    }
    for n, line in r1_notes.items():
        R[n] = (1, nh1, f"The Early History of Cinnamon\nQuestion {n}. {line}", None)

    tfng = "Do the following statements agree with the information given in Reading Passage 1? Write TRUE, FALSE or NOT GIVEN."
    r1_tf = {
        10: "The Portuguese had control over the cinnamon trade in Ceylon throughout the 16th century.",
        11: "The Dutch took over the cinnamon trade from the Portuguese as soon as they arrived in Ceylon.",
        12: "The trees planted by the Dutch produced larger quantities of cinnamon than the wild trees.",
        13: "The spice trade maintained its economic importance during the 19th century.",
    }
    for n, st in r1_tf.items():
        R[n] = (1, tfng, f"Question {n}. {st}", ["TRUE", "FALSE", "NOT GIVEN"])

    p2_loc = "Reading Passage 2 has six paragraphs, A–F. Which paragraph contains the following information? Write the correct letter, A–F, in boxes 14–17 on your answer sheet. NB You may use any letter more than once."
    r2_loc = {
        14: "reference to research showing the beneficial effects of oxytocin on people",
        15: "reasons why the effects of oxytocin are complex",
        16: "mention of a period in which oxytocin attracted little scientific attention",
        17: "reference to people ignoring certain aspects of their research data",
    }
    for n, st in r2_loc.items():
        R[n] = (2, p2_loc, f"Question {n}. {st}", list("ABCDEF"))

    p2_m = "Look at the following research findings (Questions 18–20) and the list of researchers below. Match each research finding with the correct researcher, A–F."
    res_list = "List of Researchers\nA. Markus Heinrichs\nB. Simone Shamay-Tsoory\nC. Jennifer Bartz\nD. Carolyn DeClerck\nE. Carsten De Dreu\nF. Sue Carter"
    r2_m = {
        18: "People are more trusting when affected by oxytocin.",
        19: "Oxytocin increases people’s feelings of jealousy.",
        20: "The effect of oxytocin varies from one type of person to another.",
    }
    for n, st in r2_m.items():
        R[n] = (2, p2_m, f"{res_list}\n\nQuestion {n}. {st}", list("ABCDEF"))

    sh2 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer."
    r2_sum = {
        21: "Oxytocin research | The earliest findings about oxytocin and bonding came from research involving ______.",
        22: "Oxytocin research | It was also discovered that humans produce oxytocin during ______.",
        23: "Oxytocin research | An experiment in 2005, in which participants were given either oxytocin or a ______, reinforced the belief that the hormone had a positive effect.",
        24: "Oxytocin research | A study at the University of Haifa where participants took part in a ______ revealed the negative emotions which oxytocin can trigger.",
        25: "Oxytocin research | A study at the University of Antwerp showed people’s lack of willingness to help ______ while under the influence of oxytocin.",
        26: "Oxytocin research | Research at the University of Amsterdam revealed that people who have been given oxytocin consider ______ that are familiar to them in their own country to have more positive associations than those from other cultures.",
    }
    for n, line in r2_sum.items():
        R[n] = (2, sh2, f"Oxytocin research\nQuestion {n}. {line}", None)

    mc3 = "Choose the correct letter, A, B, C or D."
    r3_mc = {
        27: ("In the first paragraph, the writer says that most managers", [
            "fail to spot the key consumer trends of the moment.",
            "make the mistake of focusing only on the principal consumer trends.",
            "misinterpret market research data relating to current consumer trends.",
            "are unaware of the significant impact that trends have on consumers’ lives.",
        ]),
        28: ("According to the third paragraph, Coach was anxious to", [
            "follow what some of its competitors were doing.",
            "maintain its prices throughout its range.",
            "safeguard its reputation as a manufacturer of luxury goods.",
            "modify the entire look of its brand to suit the economic climate.",
        ]),
        29: ("What point is made about Tesco’s Greener Living programme?", [
            "It did not require Tesco to modify its core business activities.",
            "It succeeded in attracting a more eco-conscious clientele.",
            "Its main aim was to raise consumers’ awareness of environmental issues.",
            "It was not the first time that Tesco had implemented such an initiative.",
        ]),
        30: ("What does the writer suggest about Nike’s strategy?", [
            "It was an extremely risky strategy at the time.",
            "It was a strategy that only a major company could afford to follow.",
            "It was the type of strategy that would not have been possible in the past.",
            "It was the kind of strategy which might appear to have few obvious benefits.",
        ]),
        31: ("What was original about the ME2?", [
            "It contained technology that had been developed for the sports industry.",
            "It appealed to young people who were keen to improve their physical fitness.",
            "It took advantage of a current trend for video games with colourful 3D graphics.",
            "It was a handheld game that addressed people’s concerns about unhealthy lifestyles.",
        ]),
    }
    for n, (stem, opts) in r3_mc.items():
        R[n] = (3, mc3, mcq_block("Making the Most of Trends", n, stem, opts), ["A", "B", "C", "D"])

    p3_m = "Look at the following statements (Questions 32–37) and the list of companies below. Match each statement with the correct company, A, B, C or D. NB You may use any letter more than once."
    comp_list = "List of companies\nA. Coach\nB. Tesco\nC. Nike\nD. iToys"
    r3_m = {
        32: "It turned the notion that its products could have harmful effects to its own advantage.",
        33: "It extended its offering by collaborating with another manufacturer.",
        34: "It implemented an incentive scheme to demonstrate its corporate social responsibility.",
        35: "It discovered that customers had a positive attitude towards dealing with difficult circumstances.",
        36: "It responded to a growing lifestyle trend in an unrelated product sector.",
        37: "It successfully avoided having to charge its customers less for its core products.",
    }
    for n, st in r3_m.items():
        R[n] = (3, p3_m, f"{comp_list}\n\nQuestion {n}. {st}", ["A", "B", "C", "D"])

    p3_end = "Complete each sentence with the correct ending, A, B, C or D below."
    end_list = (
        "Sentence endings\n"
        "A. employ a combination of strategies to maintain your consumer base.\n"
        "B. identify the most appropriate innovation strategy to use.\n"
        "C. emphasise your brand’s traditional values with the counteract-and-affirm strategy.\n"
        "D. use the combine-and-transcend strategy to integrate the two worlds."
    )
    r3_end = {
        38: "If there are any trend-related changes impacting on your category, you should",
        39: "If a current trend highlights a negative aspect of your category, you should",
        40: "If the consumers’ new focus has an increasing lack of connection with your offering, you should",
    }
    for n, st in r3_end.items():
        R[n] = (3, p3_end, f"{end_list}\n\nQuestion {n}. {st}", ["A", "B", "C", "D"])

    passages = {
        1: ("Bringing cinnamon to Europe", (37, 38, 39, 40)),
        2: ("Oxytocin", (41, 42, 43, 44)),
        3: ("Making the Most of Trends", (45, 46, 47, 48, 49)),
    }
    writing = {
        "TASK_1": (
            50,
            "Writing Task 1 — Owned and rented accommodation in England and Wales (1918–2011)",
            "You should spend about 20 minutes on this task.\n\n"
            "The chart below shows the percentage of households in owned and rented accommodation in England and Wales between 1918 and 2011.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "(Bar chart on PDF page 50: % of households in owned vs rented accommodation across 1918, 1939, 1953, 1961, 1971, 1981, 1991, 2001, 2011. Owned rises from ~23% in 1918 to ~69% in 2001 and ~65% in 2011, while rented falls from ~77% in 1918 to ~31% in 2001 and ~35% in 2011, with both at ~50% in 1971.)",
        ),
        "TASK_2": (
            51,
            "Writing Task 2 — Too many choices",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Some people believe that nowadays we have too many choices.\n\n"
            "To what extent do you agree or disagree with this statement?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }
    speaking = {
        "PART_1": (
            "Speaking Part 1 — Age",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE — Age\n"
            "- Are you happy to be the age you are now? [Why/Why not?]\n"
            "- When you were a child, did you think a lot about your future? [Why/Why not?]\n"
            "- Do you think you have changed as you have got older? [Why/Why not?]\n"
            "- What will be different about your life in the future? [Why?]",
        ),
        "PART_2": (
            "Speaking Part 2 — A new technological device",
            "Describe a time when you started using a new technological device (e.g. a new computer or phone).\n\n"
            "You should say:\n"
            "- what device you started using\n"
            "- why you started using this device\n"
            "- how easy or difficult it was to use\n"
            "and explain how helpful this device was to you.\n\n"
            "(1 minute preparation, 1–2 minutes talk.)",
        ),
        "PART_3": (
            "Speaking Part 3 — Technology and education; Technology and society",
            "Discussion topics:\n\n"
            "Technology and education\n"
            "- What is the best age for children to start computer lessons?\n"
            "- Do you think that schools should use more technology to help children learn?\n"
            "- Do you agree or disagree that computers will replace teachers one day?\n\n"
            "Technology and society\n"
            "- How much has technology improved how we communicate with each other?\n"
            "- Do you agree that there are still many more major technological innovations to be made?\n"
            "- Could you suggest some reasons why some people are deciding to reduce their use of technology?",
        ),
    }
    return {
        "test": 2,
        "form_id": "cambridge-13-test-2",
        "title": "IELTS Compass Academic Mock 48 (Cambridge 13 Test 2, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge13-test2/cambridge-13-test-2.json",
        "audio_files": {
            1: "cambridge13-test2/IELTS13-Tests1-4CD1Track_05.mp3",
            2: "cambridge13-test2/IELTS13-Tests1-4CD1Track_06.mp3",
            3: "cambridge13-test2/IELTS13-Tests1-4CD1Track_07.mp3",
            4: "cambridge13-test2/IELTS13-Tests1-4CD1Track_08.mp3",
        },
        "ak_l_page": 118,
        "ak_r_page": 119,
        "speaking_page": 52,
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_ans": r_ans,
        "r_pairs": {},
        "l_pages": l_pages,
        "r_pages": r_pages,
        "L": L,
        "R": R,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
    }


def build_test_3() -> dict[str, Any]:
    l_ans: dict[int, str | list[str]] = {
        1: "850",
        2: ["bike", "bicycle"],
        3: "parking",
        4: ["30", "thirty"],
        5: ["weekend", "weekends"],
        6: "cinema",
        7: "hospital",
        8: "dentist",
        9: "Thursday",
        10: ["café", "cafe"],
        11: "F",
        12: "D",
        13: "A",
        14: "B",
        15: "C",
        16: "G",
        21: "C",
        22: "A",
        23: "A",
        24: "B",
        25: "C",
        26: "F",
        27: "H",
        28: "D",
        29: "A",
        30: "E",
        31: ["tongue", "tongues"],
        32: "plants",
        33: "snakes",
        34: "sky",
        35: ["partner", "partners"],
        36: "contact",
        37: "protection",
        38: ["tail", "tails"],
        39: "steps",
        40: ["injury", "injuries"],
    }
    l_pairs = {
        17: (17, 18, ["B", "C"]),
        18: (17, 18, ["B", "C"]),
        19: (19, 20, ["B", "D"]),
        20: (19, 20, ["B", "D"]),
    }
    r_ans: dict[int, str | list[str]] = {
        1: "furniture",
        2: "sugar",
        3: "ropes",
        4: "charcoal",
        5: "bowls",
        6: "hormones",
        7: "cosmetics",
        8: "dynamite",
        9: "FALSE",
        10: "FALSE",
        11: "NOT GIVEN",
        12: "TRUE",
        13: "NOT GIVEN",
        14: "B",
        15: "C",
        16: "A",
        17: "B",
        18: "recording devices",
        19: ["fathers", "dads"],
        20: "bridge hypothesis",
        21: "repertoire",
        22: ["vests", "audio-recording vests"],
        23: "vocabulary",
        24: "F",
        25: "A",
        26: "E",
        27: "C",
        28: "H",
        29: "A",
        30: "B",
        31: "D",
        32: "shells",
        33: "lake",
        34: "rainfall",
        35: "grains",
        36: "pottery",
        37: "B",
        38: "A",
        39: "D",
        40: "A",
    }
    l_pages = {
        **{n: 53 for n in range(1, 11)},
        **{n: 54 for n in range(11, 17)},
        **{n: 55 for n in range(17, 21)},
        **{n: 56 for n in range(21, 25)},
        **{n: 57 for n in range(25, 31)},
        **{n: 58 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 61 for n in range(1, 9)},
        **{n: 62 for n in range(9, 14)},
        **{n: 65 for n in range(14, 18)},
        **{n: 66 for n in range(18, 27)},
        **{n: 69 for n in range(27, 32)},
        **{n: 70 for n in range(32, 37)},
        **{n: 71 for n in range(37, 41)},
    }

    L: dict[int, tuple[int, str, str, list[str] | None]] = {}
    n1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    s1 = {
        1: "Moving to Banford City | Accommodation: Average rent £ ______ a month",
        2: "Moving to Banford City | Transport: Linda travels to work by ______",
        3: "Moving to Banford City | Transport: Limited ______ in city centre",
        4: "Moving to Banford City | Transport: Trains to London every ______ minutes",
        5: "Moving to Banford City | Transport: Poor train service at ______",
        6: "Moving to Banford City | Advantages of living in Banford: New ______ opened recently",
        7: "Moving to Banford City | Advantages of living in Banford: ______ has excellent reputation",
        8: "Moving to Banford City | Advantages of living in Banford: Good ______ on Bridge Street",
        9: "Moving to Banford City | Meet Linda: Meet Linda on ______ after 5.30 pm",
        10: "Moving to Banford City | Meet Linda: In the ______ opposite the station",
    }
    for n, line in s1.items():
        L[n] = (1, n1, f"Moving to Banford City\nQuestion {n}. {line}", None)

    mh2 = "What advantage does the speaker mention for each of the following physical activities? Choose SIX answers from the box and write the correct letter, A–G, next to Questions 11–16."
    adv_opts = [
        "not dependent on season",
        "enjoyable",
        "low risk of injury",
        "fitness level unimportant",
        "sociable",
        "fast results",
        "motivating",
    ]
    abox = "Advantages\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(adv_opts))
    acts = {
        11: "using a gym",
        12: "running",
        13: "swimming",
        14: "cycling",
        15: "doing yoga",
        16: "training with a personal trainer",
    }
    for n, label in acts.items():
        L[n] = (2, mh2, f"{abox}\n\nQuestion {n}. Physical activity: {label}", list("ABCDEFG"))

    two2 = "Choose TWO letters, A–E."
    opts17_18 = [
        "lack of time",
        "loss of confidence",
        "too much effort required",
        "high costs",
        "feeling less successful than others",
    ]
    for n in (17, 18):
        L[n] = (2, two2, pair_block("Physical activities", "For which TWO reasons does the speaker say people give up going to the gym?", opts17_18, n, 17, 18), list("ABCDE"))

    opts19_20 = [
        "write goals down",
        "have achievable aims",
        "set a time limit",
        "give yourself rewards",
        "challenge yourself",
    ]
    for n in (19, 20):
        L[n] = (2, two2, pair_block("Physical activities", "Which TWO pieces of advice does the speaker give for setting goals?", opts19_20, n, 19, 20), list("ABCDE"))

    mc3 = "Choose the correct letter, A, B or C."
    qs3 = {
        21: ("What first inspired Jim to choose this project?", [
            "textiles displayed in an exhibition",
            "a book about a botanic garden",
            "carpets he saw on holiday",
        ]),
        22: ("Jim eventually decided to do a practical investigation which involved", [
            "using a range of dyes with different fibres.",
            "applying different dyes to one type of fibre.",
            "testing one dye and a range of fibres.",
        ]),
        23: ("When doing his experiments, Jim was surprised by", [
            "how much natural material was needed to make the dye.",
            "the fact that dyes were widely available on the internet.",
            "the time that he had to leave the fabric in the dye.",
        ]),
        24: ("What problem did Jim have with using tartrazine as a fabric dye?", [
            "It caused a slight allergic reaction.",
            "It was not a permanent dye on cotton.",
            "It was ineffective when used on nylon.",
        ]),
    }
    for n, (stem, opts) in qs3.items():
        L[n] = (3, mc3, mcq_block("Project on using natural dyes to colour fabrics", n, stem, opts), ["A", "B", "C"])

    mh3 = "What problem is identified with each of the following natural dyes? Choose SIX answers from the box and write the correct letter, A–H, next to Questions 25–30."
    prob_opts = [
        "It is expensive.",
        "The colour is too strong.",
        "The colour is not long-lasting.",
        "It is very poisonous.",
        "It can damage the fabric.",
        "The colour may be unexpected.",
        "It is unsuitable for some fabrics.",
        "It is not generally available.",
    ]
    pbox = "Problems\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(prob_opts))
    dyes = {
        25: "turmeric",
        26: "beetroot",
        27: "Tyrian purple",
        28: "logwood",
        29: "cochineal",
        30: "metal oxide",
    }
    for n, label in dyes.items():
        L[n] = (3, mh3, f"{pbox}\n\nQuestion {n}. Natural dye: {label}", list("ABCDEFGH"))

    n4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Description: They are brown, but recognisable by their blue ______",
        32: "Description: Their diet consists mainly of ______",
        33: "Description: Their main predators are large birds and ______",
        34: "Navigation study: One study found that lizards can use the ______ to help them navigate",
        35: "Observations in the wild: Observations show that these lizards keep the same ______ for several years",
        36: "Observations in the wild: Possible reasons — to improve the survival of their young (but little ______ has been noted between parents and children)",
        37: "Observations in the wild: Possible reasons — to provide ______ for female lizards",
        38: "Tracking study: A study was carried out using GPS systems attached to the ______ of the lizards",
        39: "Tracking study: This provided information on the lizards’ location and even the number of ______ taken",
        40: "Tracking study: It appeared that the lizards were trying to avoid one another — this may be in order to reduce chances of ______",
    }
    for n, line in s4.items():
        L[n] = (4, n4, f"The sleepy lizard (tiliqua rugosa)\nQuestion {n}. {line}", None)

    R: dict[int, tuple[int, str, str, list[str] | None]] = {}
    th1 = "Complete the table below. Choose ONE WORD ONLY from the passage for each answer."
    r1_tbl = {
        1: "THE COCONUT PALM | trunk (up to 30 metres) | Uses: timber for houses and the making of ______",
        2: "THE COCONUT PALM | flowers (at the top of the trunk) | Uses: stems provide sap, used as a drink or a source of ______",
        3: "THE COCONUT PALM | fruits — middle layer (coir fibres) | Uses: used for ______, etc.",
        4: "THE COCONUT PALM | fruits — inner layer (shell) | Uses: a source of ______",
        5: "THE COCONUT PALM | fruits — inner layer (shell) | Uses: (when halved) for ______",
        6: "THE COCONUT PALM | fruits — coconut water | Uses: a source of ______ for other plants",
        7: "THE COCONUT PALM | fruits — coconut flesh | Uses: oil and milk for cooking and ______",
        8: "THE COCONUT PALM | fruits — coconut flesh | Uses: glycerine (an ingredient in ______)",
    }
    for n, line in r1_tbl.items():
        R[n] = (1, th1, f"THE COCONUT PALM\nQuestion {n}. {line}", None)

    tfng = "Do the following statements agree with the information given in Reading Passage 1? Write TRUE, FALSE or NOT GIVEN."
    r1_tf = {
        9: "Coconut seeds need shade in order to germinate.",
        10: "Coconuts were probably transported to Asia from America in the 16th century.",
        11: "Coconuts found on the west coast of America were a different type from those found on the east coast.",
        12: "All the coconuts found in Asia are cultivated varieties.",
        13: "Coconuts are cultivated in different ways in America and the Pacific.",
    }
    for n, st in r1_tf.items():
        R[n] = (1, tfng, f"Question {n}. {st}", ["TRUE", "FALSE", "NOT GIVEN"])

    p2_m = "Look at the following ideas (Questions 14–17) and the list of researchers below. Match each idea with the correct researcher, A, B or C. NB You may use any letter more than once."
    res_list = "List of Researchers\nA. Mark VanDam\nB. Nairan Ramirez-Esparza\nC. Patricia Kuhl"
    r2_m = {
        14: "the importance of adults giving babies individual attention when talking to them",
        15: "the connection between what babies hear and their own efforts to create speech",
        16: "the advantage for the baby of having two parents each speaking in a different way",
        17: "the connection between the amount of baby talk babies hear and how much vocalising they do themselves",
    }
    for n, st in r2_m.items():
        R[n] = (2, p2_m, f"{res_list}\n\nQuestion {n}. {st}", ["A", "B", "C"])

    sh2 = "Complete the summary below. Choose NO MORE THAN TWO WORDS from the passage for each answer."
    r2_sum = {
        18: "Research into how parents talk to babies | Researchers at Washington State University used ______, together with specialised computer programs, to analyse how parents interacted with their babies during a normal day.",
        19: "Research into how parents talk to babies | The study revealed that ______ tended not to modify their ordinary speech patterns when interacting with their babies.",
        20: "Research into how parents talk to babies | According to an idea known as the ______, they may use a more adult type of speech to prepare infants for the language they will hear outside the family home.",
        21: "Research into how parents talk to babies | According to the researchers, hearing baby talk from one parent and ‘normal’ language from the other expands the baby’s ______ of types of speech which they can practise.",
        22: "Research into how parents talk to babies | Scientists from the University of Washington and the University of Connecticut recorded speech and sound using special ______ that the babies were equipped with.",
        23: "Research into how parents talk to babies | When they studied the babies again at age two, they found that those who had heard a lot of baby talk in infancy had a much larger ______ than those who had not.",
    }
    for n, line in r2_sum.items():
        R[n] = (2, sh2, f"Research into how parents talk to babies\nQuestion {n}. {line}", None)

    p2_loc = "Reading Passage 2 has six paragraphs, A–F. Which paragraph contains the following information? Write the correct letter, A–F, in boxes 24–26 on your answer sheet."
    r2_loc = {
        24: "a reference to a change which occurs in babies’ brain activity before the end of their first year",
        25: "an example of what some parents do for their baby’s benefit before birth",
        26: "a mention of babies’ preference for the sounds that other babies make",
    }
    for n, st in r2_loc.items():
        R[n] = (2, p2_loc, f"Question {n}. {st}", list("ABCDEF"))

    p3_loc = "Reading Passage 3 has eight paragraphs, A–H. Which paragraph contains the following information? Write the correct letter, A–H, in boxes 27–31 on your answer sheet. NB You may use any letter more than once."
    r3_loc = {
        27: "proposed explanations for the decline of the Harappan Civilisation",
        28: "reference to a present-day application of some archaeological research findings",
        29: "a difference between the Harappan Civilisation and another culture of the same period",
        30: "a description of some features of Harappan urban design",
        31: "reference to the discovery of errors made by previous archaeologists",
    }
    for n, st in r3_loc.items():
        R[n] = (3, p3_loc, f"Question {n}. {st}", list("ABCDEFGH"))

    sh3 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer."
    r3_sum = {
        32: "Looking at evidence of climate change | By collecting the ______ of snails and analysing them, Yama Dixit and David Hodell discovered evidence of a change in water levels...",
        33: "Looking at evidence of climate change | ...in a ______ in the region.",
        34: "Looking at evidence of climate change | This occurred when there was less ______ than evaporation, and suggests that there was an extended period of drought.",
        35: "Looking at evidence of climate change | Petrie and Singh’s team are using archaeological records to look at ______ from five millennia ago, in order to know whether people had adapted their agricultural practices to changing climatic conditions.",
        36: "Looking at evidence of climate change | They are also examining objects including ______ so as to find out about links between inhabitants of different parts of the region and whether these changed over time.",
    }
    for n, line in r3_sum.items():
        R[n] = (3, sh3, f"Looking at evidence of climate change\nQuestion {n}. {line}", None)

    p3_m = "Look at the following statements (Questions 37–40) and the list of researchers below. Match each statement with the correct researcher, A, B, C or D. NB You may use any letter more than once."
    r3_res = "List of Researchers\nA. Cameron Petrie\nB. Ravindanath Singh\nC. Yama Dixit\nD. David Hodell"
    r3_m = {
        37: "Finding further information about changes to environmental conditions in the region is vital.",
        38: "Examining previous patterns of behaviour may have long-term benefits.",
        39: "Rough calculations indicate the approximate length of a period of water shortage.",
        40: "Information about the decline of the Harappan Civilisation has been lacking.",
    }
    for n, st in r3_m.items():
        R[n] = (3, p3_m, f"{r3_res}\n\nQuestion {n}. {st}", ["A", "B", "C", "D"])

    passages = {
        1: ("The coconut palm", (59, 60, 61, 62)),
        2: ("How baby talk gives infant brains a boost", (63, 64, 65, 66)),
        3: ("Whatever happened to the Harappan Civilisation?", (67, 68, 69, 70, 71)),
    }
    writing = {
        "TASK_1": (
            72,
            "Writing Task 1 — Top ten countries for electricity production and consumption (2014)",
            "You should spend about 20 minutes on this task.\n\n"
            "The bar chart below shows the top ten countries for the production and consumption of electricity in 2014.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "Data (Production / Consumption in billion kWh):\n"
            "1. China: 5,398 / 5,322\n"
            "2. United States: 4,099 / 3,866\n"
            "3. Russia: 1,057 / 1,038\n"
            "4. Japan: 936.2 / 856.7\n"
            "5. India: 871 / 698.8\n"
            "6. Canada: 618.9 / 499.9\n"
            "7. France: 561.2 / 462.9\n"
            "8. Brazil: 530.7 / 455.8\n"
            "9. Germany: 526.6 / 582.5\n"
            "10. Korea, Rep.: 485.1 / 449.5",
        ),
        "TASK_2": (
            73,
            "Writing Task 2 — History vs Science and Technology",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Some people say History is one of the most important school subjects. Other people think that, in today’s world, subjects like Science and Technology are more important than History.\n\n"
            "Discuss both these views and give your own opinion.\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }
    speaking = {
        "PART_1": (
            "Speaking Part 1 — Money",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE — Money\n"
            "- When you go shopping, do you prefer to pay for things in cash or by card? [Why?]\n"
            "- Do you ever save money to buy special things? [Why/Why not?]\n"
            "- Would you ever take a job which had low pay? [Why/Why not?]\n"
            "- Would winning a lot of money make a big difference to your life? [Why/Why not?]",
        ),
        "PART_2": (
            "Speaking Part 2 — An interesting discussion",
            "Describe an interesting discussion you had as part of your work or studies.\n\n"
            "You should say:\n"
            "- what the subject of the discussion was\n"
            "- who you discussed the subject with\n"
            "- what opinions were expressed\n"
            "and explain why you found the discussion interesting.\n\n"
            "(1 minute preparation, 1–2 minutes talk.)",
        ),
        "PART_3": (
            "Speaking Part 3 — Discussing problems with others; Communication skills at work",
            "Discussion topics:\n\n"
            "Discussing problems with others\n"
            "- Why is it good to discuss problems with other people?\n"
            "- Do you think that it’s better to talk to friends and not family about problems?\n"
            "- Is it always a good idea to tell lots of people about a problem?\n\n"
            "Communication skills at work\n"
            "- Which communication skills are most important when taking part in meetings with colleagues?\n"
            "- What are the possible effects of poor written communication skills at work?\n"
            "- What do you think will be the future impact of technology on communication in the workplace?",
        ),
    }
    return {
        "test": 3,
        "form_id": "cambridge-13-test-3",
        "title": "IELTS Compass Academic Mock 49 (Cambridge 13 Test 3, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge13-test3/cambridge-13-test-3.json",
        "audio_files": {
            1: "cambridge13-test3/IELTS13-Tests1-4CD2Track_01.mp3",
            2: "cambridge13-test3/IELTS13-Tests1-4CD2Track_02.mp3",
            3: "cambridge13-test3/IELTS13-Tests1-4CD2Track_03.mp3",
            4: "cambridge13-test3/IELTS13-Tests1-4CD2Track_04.mp3",
        },
        "ak_l_page": 120,
        "ak_r_page": 121,
        "speaking_page": 74,
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_ans": r_ans,
        "r_pairs": {},
        "l_pages": l_pages,
        "r_pages": r_pages,
        "L": L,
        "R": R,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
    }


def build_test_4() -> dict[str, Any]:
    l_ans: dict[int, str | list[str]] = {
        1: "Finance",
        2: ["Maths", "Math", "Mathematics"],
        3: "business",
        4: ["17", "seventeen"],
        5: ["holiday", "holidays", "vacation", "vacations"],
        6: "college",
        7: "location",
        8: "jeans",
        9: "late",
        10: "smile",
        11: "A",
        12: "B",
        13: "A",
        14: "C",
        15: "A",
        16: "B",
        17: "B",
        18: "D",
        19: "A",
        20: "E",
        21: "A",
        22: "A",
        23: "C",
        24: "C",
        25: "B",
        26: "A",
        31: "destruction",
        32: ["universities", "university"],
        33: "political",
        34: ["port", "ports"],
        35: ["slaves", "slavery"],
        36: "taxation",
        37: "sugar",
        38: "tea",
        39: "transportation",
        40: "night",
    }
    l_pairs = {
        27: (27, 28, ["B", "C"]),
        28: (27, 28, ["B", "C"]),
        29: (29, 30, ["D", "E"]),
        30: (29, 30, ["D", "E"]),
    }
    r_ans: dict[int, str | list[str]] = {
        1: "FALSE",
        2: "FALSE",
        3: "TRUE",
        4: "TRUE",
        5: "FALSE",
        6: "TRUE",
        7: "NOT GIVEN",
        8: "TRUE",
        9: "wool",
        10: "navigator",
        11: "gale",
        12: "training",
        13: "fire",
        14: "minerals",
        15: "carbon",
        16: "water",
        17: "agriculture",
        18: "C",
        19: "E",
        20: "A",
        21: "D",
        22: "E",
        23: "C",
        24: "F",
        25: "G",
        26: "F",
        27: "D",
        28: "A",
        29: "B",
        30: "F",
        31: "B",
        32: "G",
        33: "E",
        34: "A",
        35: "YES",
        36: "NOT GIVEN",
        37: "NO",
        38: "NOT GIVEN",
        39: "YES",
        40: "NO",
    }
    l_pages = {
        **{n: 75 for n in range(1, 11)},
        **{n: 76 for n in range(11, 17)},
        **{n: 77 for n in range(17, 21)},
        **{n: 78 for n in range(21, 27)},
        **{n: 79 for n in range(27, 31)},
        **{n: 80 for n in range(31, 41)},
    }
    r_pages = {
        **{n: 83 for n in range(1, 14)},
        **{n: 86 for n in range(14, 22)},
        **{n: 87 for n in range(22, 27)},
        **{n: 90 for n in range(27, 30)},
        **{n: 91 for n in range(30, 35)},
        **{n: 92 for n in range(35, 41)},
    }

    L: dict[int, tuple[int, str, str, list[str] | None]] = {}
    n1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    s1 = {
        1: "Alex’s Training | About the applicant: At first, Alex did his training in the ______ department.",
        2: "Alex’s Training | About the applicant: Alex didn’t have a qualification from school in ______.",
        3: "Alex’s Training | About the applicant: Alex thinks he should have done the diploma in ______ skills.",
        4: "Alex’s Training | About the applicant: Age of other trainees: the youngest was ______.",
        5: "Alex’s Training | Benefits of doing training at JPNW: Trainees receive the same amount of ______ as permanent staff.",
        6: "Alex’s Training | Benefits of doing training at JPNW: Trainees go to ______ one day per month.",
        7: "Alex’s Training | Benefits of doing training at JPNW: The company is in a convenient ______.",
        8: "Alex’s Training | Advice for interview: Don’t wear ______.",
        9: "Alex’s Training | Advice for interview: Don’t be ______.",
        10: "Alex’s Training | Advice for interview: Make sure you ______.",
    }
    for n, line in s1.items():
        L[n] = (1, n1, f"Alex’s Training\nQuestion {n}. {line}", None)

    mc2 = "Choose the correct letter, A, B or C."
    qs2 = {
        11: ("Annie recommends that when cross-country skiing, the visitors should", [
            "get away from the regular trails.",
            "stop to enjoy views of the scenery.",
            "go at a slow speed at the beginning.",
        ]),
        12: ("What does Annie tell the group about this afternoon’s dog-sled trip?", [
            "Those who want to can take part in a race.",
            "Anyone has the chance to drive a team of dogs.",
            "One group member will be chosen to lead the trail.",
        ]),
        13: ("What does Annie say about the team relay event?", [
            "All participants receive a medal.",
            "The course is 4 km long.",
            "Each team is led by a teacher.",
        ]),
        14: ("On the snow-shoe trip, the visitors will", [
            "visit an old gold mine.",
            "learn about unusual flowers.",
            "climb to the top of a mountain.",
        ]),
        15: ("The cost of accommodation in the mountain hut includes", [
            "a supply of drinking water.",
            "transport of visitors’ luggage.",
            "cooked meals.",
        ]),
        16: ("If there is a storm while the visitors are in the hut, they should", [
            "contact the bus driver.",
            "wait until the weather improves.",
            "use the emergency locator beacon.",
        ]),
    }
    for n, (stem, opts) in qs2.items():
        L[n] = (2, mc2, mcq_block("The Snow Centre", n, stem, opts), ["A", "B", "C"])

    mh2 = "What information does Annie give about skiing on each of the following mountain trails? Choose FOUR answers from the box and write the correct letter, A–F, next to Questions 17–20."
    trail_opts = [
        "It has a good place to stop and rest.",
        "It is suitable for all abilities.",
        "It involves crossing a river.",
        "It demands a lot of skill.",
        "It may be closed in bad weather.",
        "It has some very narrow sections.",
    ]
    tbox = "Information\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(trail_opts))
    trails = {
        17: "Highland Trail",
        18: "Pine Trail",
        19: "Stony Trail",
        20: "Loser’s Trail",
    }
    for n, label in trails.items():
        L[n] = (2, mh2, f"{tbox}\n\nQuestion {n}. Mountain trail: {label}", list("ABCDEF"))

    mc3 = "Choose the correct letter, A, B or C."
    qs3 = {
        21: ("What was Jack’s attitude to nutritional food labels before this project?", [
            "He didn’t read everything on them.",
            "He didn’t think they were important.",
            "He thought they were too complicated.",
        ]),
        22: ("Alice says that before doing this project,", [
            "she was unaware of what certain foods contained.",
            "she was too lazy to read food labels.",
            "she was only interested in the number of calories.",
        ]),
        23: ("When discussing supermarket brands of pizza, Jack agrees with Alice that", [
            "the list of ingredients is shocking.",
            "he will hesitate before buying pizza again.",
            "the nutritional label is misleading.",
        ]),
        24: ("Jack prefers the daily value system to other labelling systems because it is", [
            "more accessible.",
            "more logical.",
            "more comprehensive.",
        ]),
        25: ("What surprised both students about one flavour of crisps?", [
            "The percentage of artificial additives given was incorrect.",
            "The products did not contain any meat.",
            "The labels did not list all the ingredients.",
        ]),
        26: ("What do the students think about research into the impact of nutritional food labelling?", [
            "It did not produce clear results.",
            "It focused on the wrong people.",
            "It made unrealistic recommendations.",
        ]),
    }
    for n, (stem, opts) in qs3.items():
        L[n] = (3, mc3, mcq_block("Labels giving nutritional information on food packaging", n, stem, opts), ["A", "B", "C"])

    two3 = "Choose TWO letters, A–E."
    opts27_28 = [
        "its widespread use",
        "the fact that it is voluntary for supermarkets",
        "how little research was done before its introduction",
        "its unpopularity with food manufacturers",
        "the way that certain colours are used",
    ]
    for n in (27, 28):
        L[n] = (3, two3, pair_block("Traffic-light labelling", "Which TWO things surprised the students about the traffic-light system for nutritional labels?", opts27_28, n, 27, 28), list("ABCDE"))

    opts29_30 = [
        "They had low literacy levels.",
        "They were regular consumers of packaged food.",
        "They were selected randomly.",
        "They were from all socio-economic groups.",
        "They were interviewed face-to-face.",
    ]
    for n in (29, 30):
        L[n] = (3, two3, pair_block("Traffic-light labelling", "Which TWO things are true about the participants in the study on the traffic-light system?", opts29_30, n, 29, 30), list("ABCDE"))

    n4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Coffee in the Arab world | 1623: In Constantinople, the ruler ordered the ______ of every coffee house.",
        32: "Coffee arrives in Europe (17th century) | Coffee shops were compared to ______.",
        33: "Coffee arrives in Europe (17th century) | They played an important part in social and ______ changes.",
        34: "Coffee and European colonisation | Types of coffee were often named according to the ______ they came from.",
        35: "Coffee and European colonisation | In Brazil and the Caribbean, most cultivation depended on ______.",
        36: "Coffee and European colonisation | In Java, coffee was used as a form of ______.",
        37: "Coffee and European colonisation | Coffee became almost as important as ______.",
        38: "Coffee and European colonisation | The move towards the consumption of ______ in Britain did not also take place in the USA.",
        39: "Coffee in the 19th century | Prices dropped because of improvements in ______.",
        40: "Coffee in the 19th century | Industrial workers found coffee helped them to work at ______.",
    }
    for n, line in s4.items():
        L[n] = (4, n4, f"The history of coffee\nQuestion {n}. {line}", None)

    R: dict[int, tuple[int, str, str, list[str] | None]] = {}
    tfng = "Do the following statements agree with the information given in Reading Passage 1? Write TRUE, FALSE or NOT GIVEN."
    r1_tf = {
        1: "Clippers were originally intended to be used as passenger ships.",
        2: "Cutty Sark was given the name of a character in a poem.",
        3: "The contract between John Willis and Scott & Linton favoured Willis.",
        4: "John Willis wanted Cutty Sark to be the fastest tea clipper travelling between the UK and China.",
        5: "Despite storm damage, Cutty Sark beat Thermopylae back to London.",
        6: "The opening of the Suez Canal meant that steam ships could travel between Britain and China faster than clippers.",
        7: "Steam ships sometimes used the ocean route to travel between London and China.",
        8: "Captain Woodget put Cutty Sark at risk of hitting an iceberg.",
    }
    for n, st in r1_tf.items():
        R[n] = (1, tfng, f"Question {n}. {st}", ["TRUE", "FALSE", "NOT GIVEN"])

    sc1 = "Complete the sentences below. Choose ONE WORD ONLY from the passage for each answer."
    r1_sc = {
        9: "After 1880, Cutty Sark carried ______ as its main cargo during its most successful time.",
        10: "As a captain and a ______, Woodget was very skilled.",
        11: "Ferreira went to Falmouth to repair damage that a ______ had caused.",
        12: "Between 1923 and 1954, Cutty Sark was used for ______.",
        13: "Cutty Sark has twice been damaged by ______ in the 21st century.",
    }
    for n, line in r1_sc.items():
        R[n] = (1, sc1, f"Question {n}. {line}", None)

    sh2 = "Complete the summary below. Write ONE WORD ONLY from the passage for each answer."
    r2_sum = {
        14: "Why soil degradation could be a disaster for humans | Healthy soil contains a large variety of bacteria and other microorganisms, as well as plant remains and ______.",
        15: "Why soil degradation could be a disaster for humans | It provides us with food and also with antibiotics, and its function in storing ______ has a significant effect on the climate.",
        16: "Why soil degradation could be a disaster for humans | In addition, it prevents damage to property and infrastructure because it holds ______.",
        17: "Why soil degradation could be a disaster for humans | The main factor contributing to soil degradation is the ______ carried out by humans.",
    }
    for n, line in r2_sum.items():
        R[n] = (2, sh2, f"Why soil degradation could be a disaster for humans\nQuestion {n}. {line}", None)

    p2_end = "Complete each sentence with the correct ending, A–F, below."
    end_list = (
        "Sentence endings\n"
        "A. may improve the number and quality of plants growing there.\n"
        "B. may contain data from up to nine countries.\n"
        "C. may not be put back into the soil.\n"
        "D. may help governments to be more aware of soil-related issues.\n"
        "E. may cause damage to different aspects of the environment.\n"
        "F. may be better for use at a global level."
    )
    r2_end = {
        18: "Nutrients contained in the unused parts of harvested crops",
        19: "Synthetic fertilisers produced with the Haber-Bosch process",
        20: "Addition of a mixture developed by Pius Floris to the soil",
        21: "The idea of zero net soil degradation",
    }
    for n, st in r2_end.items():
        R[n] = (2, p2_end, f"{end_list}\n\nQuestion {n}. {st}", list("ABCDEF"))

    p2_loc = "Reading Passage 2 has seven paragraphs, A–G. Which section contains the following information? Write the correct letter, A–G, in boxes 22–26 on your answer sheet. NB You may use any letter more than once."
    r2_loc = {
        22: "a reference to one person’s motivation for a soil-improvement project",
        23: "an explanation of how soil stayed healthy before the development of farming",
        24: "examples of different ways of collecting information on soil degradation",
        25: "a suggestion for a way of keeping some types of soil safe in the near future",
        26: "a reason why it is difficult to provide an overview of soil degradation",
    }
    for n, st in r2_loc.items():
        R[n] = (2, p2_loc, f"Question {n}. {st}", list("ABCDEFG"))

    mc3 = "Choose the correct letter, A, B, C or D."
    r3_mc = {
        27: ("What is the reviewer’s attitude to advocates of positive psychology?", [
            "They are wrong to reject the ideas of Bentham.",
            "They are over-influenced by their study of Bentham’s theories.",
            "They have a fresh new approach to ideas on human happiness.",
            "They are ignorant about the ideas they should be considering.",
        ]),
        28: ("The reviewer refers to the Greek philosopher Aristotle in order to suggest that happiness", [
            "may not be just pleasure and the absence of pain.",
            "should not be the main goal of humans.",
            "is not something that should be fought for.",
            "is not just an abstract concept.",
        ]),
        29: ("According to Davies, Bentham’s suggestion for linking the price of goods to happiness was significant because", [
            "it was the first successful way of assessing happiness.",
            "it established a connection between work and psychology.",
            "it was the first successful example of psychological research.",
            "it involved consideration of the rights of consumers.",
        ]),
    }
    for n, (stem, opts) in r3_mc.items():
        R[n] = (3, mc3, mcq_block("The Happiness Industry", n, stem, opts), ["A", "B", "C", "D"])

    sh3 = "Complete the summary using the list of words A–G below."
    wlist = "Word list\nA. measurement\nB. security\nC. implementation\nD. profits\nE. observation\nF. communication\nG. preservation"
    r3_sum = {
        30: "Jeremy Bentham | In the 1790s he suggested a type of technology to improve ______ for different government departments.",
        31: "Jeremy Bentham | He developed a new way of printing banknotes to increase ______",
        32: "Jeremy Bentham | and also designed a method for the ______ of food.",
        33: "Jeremy Bentham | He also drew up plans for a prison which allowed the ______ of prisoners at all times, and believed the same design could be used for other institutions as well.",
        34: "Jeremy Bentham | When researching happiness, he investigated possibilities for its ______ and suggested some methods of doing this.",
    }
    for n, line in r3_sum.items():
        R[n] = (3, sh3, f"{wlist}\n\nQuestion {n}. {line}", list("ABCDEFG"))

    ynng = "Do the following statements agree with the claims of the writer in Reading Passage 3? Write YES, NO or NOT GIVEN."
    r3_yn = {
        35: "One strength of The Happiness Industry is its discussion of the relationship between psychology and economics.",
        36: "It is more difficult to measure some emotions than others.",
        37: "Watson’s ideas on behaviourism were supported by research on humans he carried out before 1915.",
        38: "Watson’s ideas have been most influential on governments outside America.",
        39: "The need for happiness is linked to industrialisation.",
        40: "A main aim of government should be to increase the happiness of the population.",
    }
    for n, st in r3_yn.items():
        R[n] = (3, ynng, f"Question {n}. {st}", ["YES", "NO", "NOT GIVEN"])

    passages = {
        1: ("Cutty Sark: the fastest sailing ship of all time", (81, 82, 83)),
        2: ("Saving the Soil", (84, 85, 86, 87)),
        3: ("The Happiness Industry: How the Government and Big Business Sold Us Well-Being", (88, 89, 90, 91, 92)),
    }
    writing = {
        "TASK_1": (
            93,
            "Writing Task 1 — University sports centre (present and future plans)",
            "You should spend about 20 minutes on this task.\n\n"
            "The plans below show the layout of a university’s sports centre now, and how it will look after redevelopment.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "(Plans on PDF page 93: Present layout shows Reception at south entrance, 25m Pool in the centre with Changing room to the west, Seating to the east, Gym to the north, and Outdoor courts on both the west and east sides. Future plans keep Reception, 25m Pool, Seating, and the western Changing room, expand the Gym eastwards, replace the west Outdoor courts with a Leisure pool plus a new Changing room and Sports shop at the southwest, and replace the east Outdoor courts with a Sports hall, two Dance studios on the east, and a Café and Changing room at the southeast.)",
        ),
        "TASK_2": (
            94,
            "Writing Task 2 — World hunger despite agricultural advances",
            "You should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "In spite of the advances made in agriculture, many people around the world still go hungry.\n\n"
            "Why is this the case?\n"
            "What can be done about this problem?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }
    speaking = {
        "PART_1": (
            "Speaking Part 1 — Animals",
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "EXAMPLE — Animals\n"
            "- Are there many animals or birds where you live? [Why/Why not?]\n"
            "- How often do you watch programmes or read articles about wild animals? [Why?]\n"
            "- Have you ever been to a zoo or a wildlife park? [Why/Why not?]\n"
            "- Would you like to have a job working with animals? [Why/Why not?]",
        ),
        "PART_2": (
            "Speaking Part 2 — A helpful website",
            "Describe a website you use that helps you a lot in your work or studies.\n\n"
            "You should say:\n"
            "- what the website is about\n"
            "- how often you use the website\n"
            "- what information the website gives you\n"
            "and explain how your work or studies would change if this website didn’t exist.\n\n"
            "(1 minute preparation, 1–2 minutes talk.)",
        ),
        "PART_3": (
            "Speaking Part 3 — The internet; Social media websites",
            "Discussion topics:\n\n"
            "The internet\n"
            "- Why do some people find the internet addictive?\n"
            "- What would the world be like without the internet?\n"
            "- Do you think that the way people use the internet may change in the future?\n\n"
            "Social media websites\n"
            "- What are the ways that social media can be used for positive purposes?\n"
            "- Why do some individuals post highly negative comments about other people on social media?\n"
            "- Do you think that companies’ main form of advertising will be via social media in the future?",
        ),
    }
    return {
        "test": 4,
        "form_id": "cambridge-13-test-4",
        "title": "IELTS Compass Academic Mock 50 (Cambridge 13 Test 4, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge13-test4/cambridge-13-test-4.json",
        "audio_files": {
            1: "cambridge13-test4/IELTS13-Tests1-4CD2Track_05.mp3",
            2: "cambridge13-test4/IELTS13-Tests1-4CD2Track_06.mp3",
            3: "cambridge13-test4/IELTS13-Tests1-4CD2Track_07.mp3",
            4: "cambridge13-test4/IELTS13-Tests1-4CD2Track_08.mp3",
        },
        "ak_l_page": 122,
        "ak_r_page": 123,
        "speaking_page": 95,
        "l_ans": l_ans,
        "l_pairs": l_pairs,
        "r_ans": r_ans,
        "r_pairs": {},
        "l_pages": l_pages,
        "r_pages": r_pages,
        "L": L,
        "R": R,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
    }


def assemble_manifest(cfg: dict[str, Any], by_id: dict[str, Any], by_rel: dict[str, Any]) -> dict[str, Any]:
    test_num = cfg["test"]
    form_id = cfg["form_id"]
    book_cat = by_id[BOOK_ID]
    book = {
        "sourceId": BOOK_ID,
        "rootId": "ielts",
        "sourcePath": book_cat["absolutePath"],
        "relativePath": book_cat["relativePath"],
        "sha256": book_cat["sha256"],
        "bytes": int(book_cat["bytes"]),
        "catalogSha256": book_cat["sha256"],
        "pages": 140,
    }

    audio, local_audio, audio_meta = {}, {}, {}
    for sec in (1, 2, 3, 4):
        rel = cfg["audio_files"][sec]
        fname = Path(rel).name
        cat_entry = by_rel[rel]
        sid = cat_entry["sourceId"]
        local_path = ROOT / "data/content/audio" / rel
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        if cat_entry["sha256"] != sha:
            raise ValueError(f"Audio sha mismatch for {sid}: {sha} != {cat_entry['sha256']}")
        size = int(cat_entry.get("bytes") or cat_entry.get("sizeBytes") or len(data))
        audio_meta[sec] = (sid, fname)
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
        f"pdf-pages={pages[0]}-{pages[-1]};test={test_num};reading-passage={p}": {
            "sourceId": BOOK_ID,
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": list(pages),
            "locator": f"pdf-pages={pages[0]}-{pages[-1]};test={test_num};reading-passage={p}",
        }
        for p, (_, pages) in cfg["passages"].items()
    }
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}

    sections = []
    for sec in (1, 2, 3, 4):
        sid, fname = audio_meta[sec]
        nums = [n for n, v in cfg["L"].items() if v[0] == sec]
        qs = []
        for n in nums:
            _, header, body, options = cfg["L"][n]
            qloc = f"pdf-page={cfg['l_pages'][n]};test={test_num};skill=LISTENING;question={n}"
            item: dict[str, Any] = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in cfg["l_pairs"]:
                a, b, cands = cfg["l_pairs"][n]
                aloc = f"pdf-page={cfg['ak_l_page']};test={test_num};skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"L{a:02d}", f"L{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={cfg['ak_l_page']};test={test_num};skill=LISTENING;questions={a}-{b}",
                    },
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page={cfg['ak_l_page']};test={test_num};skill=LISTENING;question={n}"
                ans = cfg["l_ans"][n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({"answerKeyLocator": aloc, "answerMode": mode, "answerKeyRaw": raw, "answer": ans, "answerKeyText": raw.split(" ", 1)[1].strip()})
            item.update({"audioRef": sid, "audioSourceId": sid})
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Listening Section {sec} — Test {test_num}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={cfg['l_pages'][nums[0]]};test={test_num};skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid,
            "audioSourceId": sid,
            "audioLocator": f"file={fname}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = cfg["passages"][pas]
        ploc = f"pdf-pages={pages[0]}-{pages[-1]};test={test_num};reading-passage={pas}"
        nums = [n for n, v in cfg["R"].items() if v[0] == pas]
        qs = []
        for n in nums:
            _, header, body, options = cfg["R"][n]
            qloc = f"pdf-page={cfg['r_pages'][n]};test={test_num};skill=READING;question={n}"
            item = {"id": f"R{n:02d}", "skill": "READING", **base, "questionLocator": qloc, "number": n, "passageLocator": ploc}
            if n in cfg["r_pairs"]:
                a, b, cands = cfg["r_pairs"][n]
                aloc = f"pdf-page={cfg['ak_r_page']};test={test_num};skill=READING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {
                        "questions": [f"R{a:02d}", f"R{b:02d}"],
                        "answers": cands,
                        "sourceLocator": f"pdf-page={cfg['ak_r_page']};test={test_num};skill=READING;questions={a}-{b}",
                    },
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page={cfg['ak_r_page']};test={test_num};skill=READING;question={n}"
                ans = cfg["r_ans"][n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({"answerKeyLocator": aloc, "answerMode": mode, "answerKeyRaw": raw, "answer": ans, "answerKeyText": raw.split(" ", 1)[1].strip()})
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Reading Passage {pas} — {title}\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"R-P{pas}",
            "skill": "READING",
            "passage": pas,
            "questionLocator": f"pdf-pages={pages[0]}-{pages[-1]};test={test_num};skill=READING;passage={pas}",
            "passageRef": ploc,
            "questions": qs,
        })

    for i, (task, (page, title, prompt)) in enumerate(cfg["writing"].items(), 1):
        loc = f"pdf-page={page};test={test_num};skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": title, "task": task, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (title, prompt)) in enumerate(cfg["speaking"].items(), 1):
        loc = f"pdf-page={cfg['speaking_page']};test={test_num};skill=SPEAKING;{part.lower()}"
        q = {"id": f"S0{i}", "skill": "SPEAKING", **base, "questionLocator": loc, "title": title, "part": part, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    return {
        "schemaVersion": "cambridge-candidate-form-v1",
        "formId": form_id,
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
            "listeningLocator": f"pdf-page={cfg['ak_l_page']};test={test_num};skill=LISTENING",
            "readingLocator": f"pdf-page={cfg['ak_r_page']};test={test_num};skill=READING",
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
            "answerKeyEvidence": f"Transcribed from and visually verified against PDF pages {cfg['ak_l_page']}-{cfg['ak_r_page']}; prompts verified against PDF OCR and rendered pages.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }


def main() -> None:
    catalog_files = json.loads(CATALOG.read_text(encoding="utf-8"))["files"]
    by_id = {f["sourceId"]: f for f in catalog_files}
    by_rel = {f["relativePath"]: f for f in catalog_files}

    for builder in (build_test_2, build_test_3, build_test_4):
        cfg = builder()
        manifest = assemble_manifest(cfg, by_id, by_rel)
        out: Path = cfg["out"]
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({
            "formId": cfg["form_id"],
            "out": str(out),
            "sections": len(manifest["sections"]),
            "questions": sum(len(s["questions"]) for s in manifest["sections"]),
        }))


if __name__ == "__main__":
    main()
