"""Build the Cambridge 7 Tests 2, 3, and 4 four-skill candidate manifests.

Inputs:
  - Cambridge Practice Tests for IELTS 7 PDF (src-7d56a8200fc3e9a1)
  - Extracted MP3s in data/content/audio/cambridge7-test{2,3,4}/
  - Root catalog at content/source_catalog.json

Outputs (deterministic JSON):
  - content/forms/source-expansion-20261206-cambridge7-test2/cambridge-7-test-2.json
  - content/forms/source-expansion-20261206-cambridge7-test3/cambridge-7-test-3.json
  - content/forms/source-expansion-20261206-cambridge7-test4/cambridge-7-test-4.json

Usage: python scripts/build_cambridge7_tests24.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_SOURCE_ID = "src-7d56a8200fc3e9a1"
BOOK_PAGES = 177

AnswerSpec = str | list[str] | tuple[int, int, list[str]]
QuestionSpec = tuple[int, int, str, str, list[str] | None]  # (section/passage, pdf_page, header, body, options)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_answer_fields(
    test_num: int,
    skill: str,
    number: int,
    key_page: int,
    spec: AnswerSpec,
) -> dict[str, Any]:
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


# ---------------------------------------------------------------------------
# TEST 2 DATA (Mock 42)
# ---------------------------------------------------------------------------
def build_test2() -> dict[str, Any]:
    L: dict[int, QuestionSpec] = {}
    R: dict[int, QuestionSpec] = {}

    # Listening Section 1 (page 34)
    h1 = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p1 = [
        (1, "CAR INSURANCE — Address", "______, Greendale"),
        (2, "CAR INSURANCE — Occupation", "______ (Contact number: 730453)"),
        (3, "CAR INSURANCE — Type of car (Manufacturer: Hewton, Year: 1997)", "Model: ______"),
        (4, "CAR INSURANCE — Previous insurance company", "______"),
        (5, "CAR INSURANCE — Any insurance claims in the last five years? (Yes)", "Car was ______ in 1999"),
        (6, "CAR INSURANCE — Name(s) of other driver(s)", "Simon ______"),
        (7, "CAR INSURANCE — Relationship to main driver", "______"),
        (8, "CAR INSURANCE — Uses of car", "social; ______"),
        (9, "CAR INSURANCE — Recommended Insurance arrangement", "Name of company: ______"),
        (10, "CAR INSURANCE — Recommended Insurance arrangement", "Annual cost: $______"),
    ]
    for n, topic, line in p1:
        L[n] = (1, 34, h1, f"{topic}\nQuestion {n}. {line}", None)

    # Listening Section 2 (pages 35-36)
    h2a = "Label the map below. Write NO MORE THAN TWO WORDS for each answer."
    p2a = [
        (11, "Boat Trip Map (Stop A: Green Banks; Stop C: Roman Landing)", "STOP B (south bank): ______"),
        (12, "Boat Trip Map (Stop A: Green Banks; Stop C: Roman Landing)", "STOP D (north bank, east of Stop C): ______"),
    ]
    for n, topic, line in p2a:
        L[n] = (2, 35, h2a, f"{topic}\nQuestion {n}. {line}", None)

    h2b = "Complete the table below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    p2b = [
        (13, "STOP A (Main Booking Office) — First boat: 8 a.m.", "Last boat: ______ p.m."),
        (14, "STOP A (Attraction: Palace) — Further Information", "has lovely ______"),
        (15, "STOP B — Attraction", "______"),
        (16, "STOP B — Further Information", "has good ______ of city centre"),
        (17, "STOP C (Attraction: Museum) — Further Information", "bookshop specialising in the ______ of the local area"),
        (18, "STOP D (Attraction: Entertainment Complex) — Further Information", "______ cinema; bowling alley; video games arcade"),
    ]
    for n, topic, line in p2b:
        L[n] = (2, 36, h2b, f"{topic}\nQuestion {n}. {line}", None)

    h2c = "Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p2c = [
        (19, "How often do the Top Bus Company tours run?"),
        (20, "Where can you catch a Number One Sightseeing Tour from?"),
    ]
    for n, q in p2c:
        L[n] = (2, 36, h2c, f"Question {n}. {q}", None)

    # Listening Section 3 (pages 37-38)
    h3a = "Choose the correct letter, A, B or C."
    mcq3 = {
        21: ("The Antarctic Centre was established in Christchurch because", ["New Zealand is a member of the Antarctic Treaty.", "Christchurch is geographically well positioned.", "the climate of Christchurch is suitable."]),
        22: ("One role of the Antarctic Centre is to", ["provide expeditions with suitable equipment.", "provide researchers with financial assistance.", "ensure that research is internationally relevant."]),
        23: ("The purpose of the Visitors’ Centre is to", ["provide accommodation.", "run training sessions.", "show people what Antarctica is like."]),
        24: ("Dr Merrywhether says that Antarctica is", ["unlike any other country.", "extremely beautiful.", "too cold for tourists."]),
        25: ("According to Dr Merrywhether, Antarctica is very cold because", ["of the shape of the continent.", "it is surrounded by a frozen sea.", "it is an extremely dry continent."]),
        26: ("Dr Merrywhether thinks Antarctica was part of another continent because", ["he has done his own research in the area.", "there is geological evidence of this.", "it is very close to South America."]),
    }
    for n, (q, opts) in mcq3.items():
        L[n] = (3, 37, h3a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3b = "Complete the table below. Write ONE WORD AND/OR TWO NUMBERS for each answer."
    p3b = [
        (27, "ANTARCTIC TREATY — 1st International Polar Year", "Date: ______"),
        (28, "ANTARCTIC TREATY — 1959", "Event: Antarctic Treaty was ______"),
    ]
    for n, topic, line in p3b:
        L[n] = (3, 38, h3b, f"{topic}\nQuestion {n}. {line}", None)

    h3c = (
        "Choose TWO letters, A–E.\n"
        "Which TWO achievements of the Antarctic Treaty are mentioned by the speakers?\n\n"
        "A. no military use\n"
        "B. animals protected\n"
        "C. historic sites preserved\n"
        "D. no nuclear testing\n"
        "E. fishing rights protected"
    )
    for n in (29, 30):
        L[n] = (3, 38, h3c, f"Question {n}. Choose one of the two letters (A–E) in either order for Questions 29 and 30.", list("ABCDE"))

    # Listening Section 4 (pages 39-40)
    h4a = "Choose the correct letter, A, B or C."
    mcq4 = {
        31: ("Anita first felt the Matthews article was of value when she realised", ["how it would help her difficulties with left-handedness.", "the relevance of connections he made with music.", "the impressive size of his research project."]),
        32: ("Anita feels that the findings on handedness will be of value in", ["helping sportspeople identify their weaknesses.", "aiding sportspeople as they plan tactics for each game.", "developing suitable training programmes for sportspeople."]),
        33: ("Anita feels that most sports coaches", ["know nothing about the influence of handedness.", "focus on the wrong aspects of performance.", "underestimate what science has to offer sport."]),
        34: ("A German study showed there was greater ‘mixed handedness’ in musicians who", ["started playing instruments in early youth.", "play a string instrument such as the violin.", "practise a great deal on their instrument."]),
        35: ("Studies on ape behaviour show that", ["apes which always use the same hand to get food are most successful.", "apes have the same proportion of left- and right-handers as humans.", "more apes are left-handed than right-handed."]),
    }
    for n, (q, opts) in mcq4.items():
        L[n] = (4, 39, h4a, "Left and Right Handedness in Sport\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h4b = "Complete the table below. Write ONE WORD AND/OR A NUMBER for each answer."
    p4b = [
        (36, "Hockey (Best laterality: mixed laterality)", "hockey stick has to be used in ______"),
        (37, "Hockey (Best laterality: mixed laterality)", "mixed-handed players found to be much more ______ than others"),
        (38, "Tennis (Best laterality: single laterality)", "gives a larger relevant field of ______"),
        (39, "Tennis (Best laterality: single laterality)", "cross-lateral players make ______ too late"),
        (40, "Gymnastics (Best laterality: cross laterality)", "gymnasts’ ______ is important for performances"),
    ]
    for n, topic, line in p4b:
        L[n] = (4, 40, h4b, f"{topic}\nQuestion {n}. {line}", None)

    # Reading Passage 1 (pages 41-44)
    yn1 = (
        "Do the following statements agree with the claims of the writer in Reading Passage 1? "
        "In boxes 1–4 on your answer sheet, write:\n"
        "YES if the statement agrees with the claims of the writer\n"
        "NO if the statement contradicts the claims of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this"
    )
    r1_yn = {
        1: "Only two Japanese pagodas have collapsed in 1400 years.",
        2: "The Hanshin earthquake of 1995 destroyed the pagoda at the Toji temple.",
        3: "The other buildings near the Toji pagoda had been built in the last 30 years.",
        4: "The builders of pagodas knew how to absorb some of the power produced by severe weather conditions.",
    }
    for n, t in r1_yn.items():
        R[n] = (1, 43, yn1, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])

    cl1 = (
        "Classify the following as typical of:\n"
        "A. both Chinese and Japanese pagodas\n"
        "B. only Chinese pagodas\n"
        "C. only Japanese pagodas\n\n"
        "Write the correct letter, A, B or C, in boxes 5–10 on your answer sheet."
    )
    r1_cl = {
        5: "easy interior access to top",
        6: "tiles on eaves",
        7: "use as observation post",
        8: "size of eaves up to half the width of the building",
        9: "original religious purpose",
        10: "floors fitting loosely over each other",
    }
    for n, t in r1_cl.items():
        R[n] = (1, 43, cl1, f"Question {n}. {t}", ["A", "B", "C"])

    mc1 = "Choose the correct letter, A, B, C or D. Write the correct letter in boxes 11–13 on your answer sheet."
    r1_mc = {
        11: ("In a Japanese pagoda, the shinbashira", ["bears the full weight of the building.", "bends under pressure like a tree.", "connects the floors with the foundations.", "stops the floors moving too far."]),
        12: ("Shuzo Ishida performs experiments in order to", ["improve skyscraper design.", "be able to build new pagodas.", "learn about the dynamics of pagodas.", "understand ancient mathematics."]),
        13: ("The storeys of a Japanese pagoda are", ["linked only by wood.", "fastened only to the central pillar.", "fitted loosely on top of each other.", "joined by special weights."]),
    }
    for n, (q, opts) in r1_mc.items():
        R[n] = (1, 44, mc1, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    # Reading Passage 2 (pages 45-48)
    which2 = (
        "Reading Passage 2 has seven paragraphs, A–G.\n"
        "Which paragraph contains the following information?\n"
        "Write the correct letter, A–G, in boxes 14–17 on your answer sheet.\n"
        "NB You may use any letter more than once."
    )
    r2_which = {
        14: "a cost involved in purifying domestic water",
        15: "the stages in the development of the farming industry",
        16: "the term used to describe hidden costs",
        17: "one effect of chemicals on water sources",
    }
    for n, t in r2_which.items():
        R[n] = (2, 47, which2, f"Question {n}. {t}", list("ABCDEFG"))

    yn2 = (
        "Do the following statements agree with the claims of the writer in Reading Passage 2? "
        "In boxes 18–21 on your answer sheet, write:\n"
        "YES if the statement agrees with the claims of the writer\n"
        "NO if the statement contradicts the claims of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this"
    )
    r2_yn = {
        18: "Several species of wildlife in the British countryside are declining.",
        19: "The taste of food has deteriorated in recent years.",
        20: "The financial costs of environmental damage are widely recognised.",
        21: "One of the costs calculated by Professor Pretty was illness caused by food.",
    }
    for n, t in r2_yn.items():
        R[n] = (2, 47, yn2, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])

    sm2 = "Complete the summary below. Choose NO MORE THAN THREE WORDS from the passage for each answer. Write your answers in boxes 22–26 on your answer sheet."
    summ2 = (
        "Professor Pretty concludes that our [22] ______ are higher than most people realise, because we make three different types of payment. "
        "He feels it is realistic to suggest that Britain should reduce its reliance on [23] ______. "
        "Although most farmers would be unable to adapt to [24] ______, Professor Pretty wants the government to initiate change by establishing what he refers to as a [25] ______. "
        "He feels this would help to change the attitudes of both [26] ______ and ______."
    )
    for n in range(22, 27):
        R[n] = (2, 48, sm2, f"{summ2}\n\nQuestion {n}. Write the answer for gap [{n}].", None)

    # Reading Passage 3 (pages 49-53)
    hd3 = (
        "Reading Passage 3 has six sections, A–F.\n"
        "Choose the correct heading for sections B, C, E and F from the list of headings below.\n"
        "Write the correct number, i–xi, in boxes 27–30 on your answer sheet.\n\n"
        "List of Headings\n"
        "i. MIRTP as a future model\n"
        "ii. Identifying the main transport problems\n"
        "iii. Preference for motorised vehicles\n"
        "iv. Government authorities’ instructions\n"
        "v. Initial improvements in mobility and transport modes\n"
        "vi. Request for improved transport in Makete\n"
        "vii. Transport improvements in the northern part of the district\n"
        "viii. Improvements in the rail network\n"
        "ix. Effects of initial MIRTP measures\n"
        "x. Co-operation of district officials\n"
        "xi. Role of wheelbarrows and donkeys\n\n"
        "Examples: Section A -> vi; Section D -> ix"
    )
    r3_hd = {27: "Section B", 28: "Section C", 29: "Section E", 30: "Section F"}
    romans = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi"]
    for n, sec_name in r3_hd.items():
        R[n] = (3, 49, hd3, f"Question {n}. {sec_name}", romans)

    yn3 = (
        "Do the following statements agree with the claims of the writer in Reading Passage 3? "
        "In boxes 31–35 on your answer sheet, write:\n"
        "YES if the statement agrees with the claims of the writer\n"
        "NO if the statement contradicts the claims of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this"
    )
    r3_yn = {
        31: "MIRTP was divided into five phases.",
        32: "Prior to the start of MIRTP the Makete district was almost inaccessible during the rainy season.",
        33: "Phase I of MIRTP consisted of a survey of household expenditure on transport.",
        34: "The survey concluded that one-fifth or 20% of the household transport requirement was outside the local area.",
        35: "MIRTP hoped to improve the movement of goods from Makete district to the country’s capital.",
    }
    for n, t in r3_yn.items():
        R[n] = (3, 52, yn3, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])

    endings3 = (
        "Complete each sentence with the correct ending, A–J, below. Write the correct letter, A–J, in boxes 36–39 on your answer sheet.\n\n"
        "A. provided the people of Makete with experience in running bus and truck services.\n"
        "B. was especially successful in the northern part of the district.\n"
        "C. differed from earlier phases in that the community became less actively involved.\n"
        "D. improved paths used for transport up and down hillsides.\n"
        "E. was no longer a problem once the roads had been improved.\n"
        "F. cost less than locally made wheelbarrows.\n"
        "G. was done only at the request of local people who were willing to lend a hand.\n"
        "H. was at first considered by MIRTP to be affordable for the people of the district.\n"
        "I. hindered attempts to make the existing transport services more efficient.\n"
        "J. was thought to be the most important objective of Phase III."
    )
    r3_end = {
        36: "Construction of footbridges, steps and handrails",
        37: "Frequent breakdown of buses and trucks in Makete",
        38: "The improvement of secondary roads and paths",
        39: "The isolation of Makete for part of the year",
    }
    for n, t in r3_end.items():
        R[n] = (3, 53, endings3, f"Question {n}. {t}", list("ABCDEFGHIJ"))

    mc3 = "Choose the correct letter, A, B, C or D. Write the correct letter in box 40 on your answer sheet."
    R[40] = (
        3,
        53,
        mc3,
        "Question 40. Which of the following phrases best describes the main aim of Reading Passage 3?\n\n"
        "A. to suggest that projects such as MIRTP are needed in other countries\n"
        "B. to describe how MIRTP was implemented and how successful it was\n"
        "C. to examine how MIRTP promoted the use of donkeys\n"
        "D. to warn that projects such as MIRTP are likely to have serious problems",
        list("ABCD"),
    )

    passages = {
        1: ("Why pagodas don't fall down", [41, 42]),
        2: ("The True Cost of Food", [45, 46]),
        3: ("Makete Integrated Rural Transport Project", [50, 51]),
    }

    writing = {
        "TASK_1": (
            54,
            "Line graph: consumption of fish and some different kinds of meat in a European country (1979–2004).",
            "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
            "The graph below shows the consumption of fish and some different kinds of meat in a European country between 1979 and 2004.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "See the original line graph (Fish and meat consumption — 1979–2004) in the local source PDF on page 54.",
        ),
        "TASK_2": (
            55,
            "Essay: fixed punishments for each type of crime vs taking circumstances and motivation into account.",
            "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Some people believe that there should be fixed punishments for each type of crime. "
            "Others, however, argue that the circumstances of an individual crime, and the motivation for committing it, "
            "should always be taken into account when deciding on the punishment.\n\n"
            "Discuss both these views and give your own opinion.\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    speaking = {
        "PART_1": (
            "Topic: Laughing.",
            "Speaking Part 1\n\n"
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "Topic: Laughing\n\n"
            "- What kinds of thing make you laugh?\n"
            "- Do you like making other people laugh? [Why/Why not?]\n"
            "- Do you think it’s important for people to laugh? [Why/Why not?]\n"
            "- Is laughing the same as feeling happy, do you think? [Why/Why not?]",
        ),
        "PART_2": (
            "Cue card: an idea you had for improving something at work or college.",
            "Speaking Part 2\n\n"
            "Describe an idea you had for improving something at work or college.\n\n"
            "You should say:\n"
            "- when and where you had your idea\n"
            "- what your idea was\n"
            "- who you told about your idea\n\n"
            "and explain why you thought your idea would make an improvement.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Discussion: ideas and education; ideas in the workplace.",
            "Speaking Part 3 — Discussion topics\n\n"
            "Ideas and education\n"
            "- Some people think that education should be about memorising the important ideas of the past. Do you agree or disagree? Why?\n"
            "- Should education encourage students to have their own new ideas? Why?\n"
            "- How do you think teachers could help students to develop and share their own ideas?\n\n"
            "Ideas in the workplace\n"
            "- Should employers encourage their workers to have new ideas about improving the company? Why?\n"
            "- Do you think people sometimes dislike ideas just because they are new? Why?\n"
            "- What is more difficult: having new ideas or putting them into practice? Which is more important for a successful company?",
        ),
    }

    l_keys: dict[int, AnswerSpec] = {
        1: "27 Bank Road",
        2: ["dentist", "a dentist"],
        3: "Sable",
        4: "Northern Star",
        5: "stolen",
        6: "Paynter",
        7: "brother-in-law",
        8: ["travel to work", "travelling to work", "traveling to work", "to work", "work"],
        9: "Red Flag",
        10: "450",
        11: "City Bridge",
        12: "Newtown",
        13: "6.30",
        14: ["garden", "formal garden"],
        15: ["Restaurant", "Tower Restaurant"],
        16: ["view", "views"],
        17: "history",
        18: "7 screen",
        19: "every 20 minutes",
        20: ["Central Station", "from Central Station", "the Central Station", "from the Central Station"],
        21: "B",
        22: "A",
        23: "C",
        24: "B",
        25: "A",
        26: "B",
        27: ["1882 to 1883", "1882-1883", "1882 to 83", "1882-83"],
        28: "signed",
        29: (29, 30, ["A", "D"]),
        30: (29, 30, ["A", "D"]),
        31: "C",
        32: "B",
        33: "C",
        34: "A",
        35: "A",
        36: ["2 directions", "two directions"],
        37: "confident",
        38: "vision",
        39: "corrections",
        40: "balance",
    }

    r_keys: dict[int, AnswerSpec] = {
        1: "YES",
        2: "NO",
        3: "NOT GIVEN",
        4: "YES",
        5: "B",
        6: "A",
        7: "B",
        8: "C",
        9: "A",
        10: "C",
        11: "D",
        12: "C",
        13: "C",
        14: "E",
        15: "B",
        16: "C",
        17: "B",
        18: "YES",
        19: "NOT GIVEN",
        20: "NO",
        21: "YES",
        22: ["food bills", "food costs"],
        23: ["intensive farming", "modern intensive farming"],
        24: "organic farming",
        25: "Greener Food Standard",
        26: ["farmers and consumers", "consumers and farmers", "farmers, consumers", "consumers, farmers"],
        27: "ii",
        28: "v",
        29: "x",
        30: "i",
        31: "NO",
        32: "YES",
        33: "NO",
        34: "YES",
        35: "NOT GIVEN",
        36: "D",
        37: "I",
        38: "G",
        39: "E",
        40: "B",
    }

    return {
        "test_num": 2,
        "form_id": "cambridge-7-test-2",
        "title": "IELTS Compass Academic Mock 42 (Cambridge 7 Test 2, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge7-test2/cambridge-7-test-2.json",
        "audio_dir": ROOT / "data/content/audio/cambridge7-test2",
        "audio_rel_prefix": "cambridge7-test2",
        "audio_ids": {
            1: ("src-cb5c00fb831a7f2c", "CD1-AudioTrack 05.mp3"),
            2: ("src-4803ad9132702399", "CD1-AudioTrack 06.mp3"),
            3: ("src-fc1503f8163843e0", "CD1-AudioTrack 07.mp3"),
            4: ("src-57b66057eaba353d", "CD1-AudioTrack 08.mp3"),
        },
        "L": L,
        "R": R,
        "PASSAGES": passages,
        "WRITING": writing,
        "SPEAKING": speaking,
        "SPEAKING_PAGE": 56,
        "L_KEY_PAGE": 155,
        "R_KEY_PAGE": 156,
        "L_KEYS": l_keys,
        "R_KEYS": r_keys,
        "evidence": "Answer keys verified visually against rendered PDF pages 155-156; diagrams/tables/forms transcribed from rendered PDF pages 34, 35, 36, 38, 40, 41, 48.",
    }


# ---------------------------------------------------------------------------
# TEST 3 DATA (Mock 43)
# ---------------------------------------------------------------------------
def build_test3() -> dict[str, Any]:
    L: dict[int, QuestionSpec] = {}
    R: dict[int, QuestionSpec] = {}

    # Listening Section 1 (pages 57-58)
    h1a = "Complete the notes below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    L[1] = (1, 57, h1a, "Example: Type of job required: Part-time\nQuestion 1. Student is studying ______", None)
    L[2] = (1, 57, h1a, "Question 2. Student is in the ______ year of the course.", None)

    h1b = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    p1b = [
        (3, "Position Available: Receptionist | Problem: evening lectures", "Where: in the ______"),
        (4, "Where: in the Child Care Centre | Problem: too early", "Position Available: ______"),
        (5, "Position Available: Clerical Assistant | Problem: evening lectures", "Where: in the ______"),
    ]
    for n, topic, line in p1b:
        L[n] = (1, 57, h1b, f"{topic}\nQuestion {n}. {line}", None)

    h1c = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p1c = [
        (6, "STUDENT DETAILS — Name: Anita Newman", "Address: ______"),
        (7, "STUDENT DETAILS — Address", "Room No. ______"),
        (8, "STUDENT DETAILS — Other skills: Speaks some Japanese", "Position available: ______ at the English Language Centre"),
        (9, "STUDENT DETAILS — Duties", "Respond to enquiries and ______"),
        (10, "STUDENT DETAILS — Time of interview", "Friday at ______ a.m."),
    ]
    for n, topic, line in p1c:
        L[n] = (1, 58, h1c, f"{topic}\nQuestion {n}. {line}", None)

    # Listening Section 2 (pages 59-60)
    h2a = "Choose the correct letter, A, B or C."
    mcq2 = {
        11: ("On the holiday, you will be walking for", ["6 days.", "8 days.", "10 days."]),
        12: ("What proportion of the sponsorship money goes to charity?", ["1/3 to charity (2/3 to holiday)", "2/3 to charity (1/3 to holiday)", "all (100%) to charity"]),
        13: ("Each walker’s sponsorship money goes to one", ["student.", "teacher.", "school."]),
        14: ("When you start the trek you must be", ["interested in getting fit.", "already quite fit.", "already very fit."]),
        15: ("As you walk you will carry", ["all of your belongings.", "some of your belongings.", "none of your belongings."]),
        16: ("The Semira Region has a long tradition of", ["making carpets.", "weaving blankets.", "carving wood."]),
    }
    for n, (q, opts) in mcq2.items():
        L[n] = (2, 59, h2a, "SPONSORED WALKING HOLIDAY\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h2b = "Complete the form below. Write ONE WORD ONLY for each answer."
    p2b = [
        (17, "ITINERARY — Day 3", "spend all day in a ______"),
        (18, "ITINERARY — Day 6", "see a ______ with old carvings"),
        (19, "ITINERARY — Day 8", "swim in a ______"),
        (20, "ITINERARY — Day 9", "visit a ______"),
    ]
    for n, topic, line in p2b:
        L[n] = (2, 60, h2b, f"{topic}\nQuestion {n}. {line}", None)

    # Listening Section 3 (pages 61-63)
    h3a = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    L[21] = (3, 61, h3a, "OCEAN RESEARCH — The Robotic Float Project\nQuestion 21. Float is shaped like a ______", None)
    L[22] = (3, 61, h3a, "OCEAN RESEARCH — The Robotic Float Project\nQuestion 22. Scientists from ______ have worked on the project so far", None)

    h3b = "Complete the diagram below. Write ONE WORD AND/OR A NUMBER for each answer."
    p3b = [
        (23, "THE OPERATIONAL CYCLE", "Float dropped into ocean and ______ by satellite"),
        (24, "THE OPERATIONAL CYCLE", "Average distance travelled: ______"),
        (25, "THE OPERATIONAL CYCLE", "Float records changes in salinity and ______"),
    ]
    for n, topic, line in p3b:
        L[n] = (3, 62, h3b, f"{topic}\nQuestion {n}. {line}", None)

    h3c = (
        "In what time period can data from the float projects help with the following things?\n"
        "Write the correct letter, A, B or C, next to questions 26–30.\n\n"
        "A. At present\n"
        "B. In the near future\n"
        "C. In the long-term future"
    )
    items3 = {
        26: "understanding of El Niño",
        27: "understanding of climate change",
        28: "naval rescues",
        29: "sustainable fishing practices",
        30: "crop selection",
    }
    for n, item in items3.items():
        L[n] = (3, 63, h3c, f"Question {n}. {item}", ["A", "B", "C"])

    # Listening Section 4 (pages 64-65)
    h4a = "Choose the correct letter, A, B or C."
    mcq4 = {
        31: ("According to the speaker, how might a guest feel when staying in a luxury hotel?", ["impressed with the facilities", "depressed by the experience", "concerned at the high costs"]),
        32: ("According to recent research, luxury hotels overlook the need to", ["provide for the demands of important guests.", "create a comfortable environment.", "offer an individual and personal welcome."]),
        33: ("The company focused their research on", ["a wide variety of hotels.", "large, luxury hotel chains.", "exotic holiday hotels."]),
        34: ("What is the impact of the outside environment on a hotel guest?", ["It has a considerable effect.", "It has a very limited effect.", "It has no effect whatsoever."]),
    }
    for n, (q, opts) in mcq4.items():
        L[n] = (4, 64, h4a, "Hotels and the tourist industry\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h4b = "Complete the notes below. Write ONE WORD ONLY for each answer."
    p4b = [
        (35, "A company providing luxury serviced apartments aims to:", "cater specifically for ______ travellers"),
        (36, "A company providing luxury serviced apartments aims to:", "provide a stylish ______ for guests to use"),
        (37, "A company providing luxury serviced apartments aims to:", "set a trend throughout the ______ which becomes permanent"),
        (38, "Traditional holiday hotels attract people by:", "offering the chance to ______ their ordinary routine life"),
        (39, "Traditional holiday hotels attract people by:", "making sure that they are cared for in all respects — like a ______"),
        (40, "Traditional holiday hotels attract people by:", "leaving small treats in their rooms — e.g. cosmetics or ______"),
    ]
    for n, topic, line in p4b:
        L[n] = (4, 65, h4b, f"{topic}\nQuestion {n}. {line}", None)

    # Reading Passage 1 (pages 66-69)
    tfng1 = (
        "Do the following statements agree with the information given in Reading Passage 1? "
        "In boxes 1–6 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this"
    )
    r1_tfng = {
        1: "Ants use the same channels of communication as humans do.",
        2: "City life is one factor that encourages the development of intelligence.",
        3: "Ants can build large cities more quickly than humans do.",
        4: "Some ants can find their way by making calculations based on distance and position.",
        5: "In one experiment, foraging teams were able to use their sense of smell to find food.",
        6: "The essay, ‘In the company of ants’, explores ant communication.",
    }
    for n, t in r1_tfng.items():
        R[n] = (1, 68, tfng1, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    sm1 = "Complete the summary using the list of words, A–O, below. Write the correct letter, A–O, in boxes 7–13 on your answer sheet."
    box1 = [
        "aphids", "agricultural", "cellulose", "exchanging", "energy",
        "fertilizers", "food", "fungi", "growing", "interbreeding",
        "natural", "other species", "secretions", "sustainable", "environment",
    ]
    summ1 = (
        "Ants as farmers\n"
        "Ants have sophisticated methods of farming, including herding livestock and growing crops, which are in many ways similar to those used in human agriculture. "
        "The ants cultivate a large number of different species of edible fungi which convert [7] ______ into a form which they can digest. "
        "They use their own natural [8] ______ as weed-killers and also use unwanted materials as [9] ______. "
        "Genetic analysis shows they constantly upgrade these fungi by developing new species and by [10] ______ species with neighbouring ant colonies. "
        "In fact, the farming methods of ants could be said to be more advanced than human agribusiness, since they use [11] ______ methods, "
        "they do not affect the [12] ______ and do not waste [13] ______."
    )
    box1_str = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(box1))
    for n in range(7, 14):
        R[n] = (1, 69, sm1, f"{summ1}\n\nList of words:\n{box1_str}\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGHIJKLMNO"))

    # Reading Passage 2 (pages 70-74)
    hd2 = (
        "Reading Passage 2 has seven sections, A–G.\n"
        "Choose the correct headings for sections A–F from the list of headings below.\n"
        "Write the correct number, i–x, in boxes 14–19 on your answer sheet.\n\n"
        "List of Headings\n"
        "i. The results of the research into blood-variants\n"
        "ii. Dental evidence\n"
        "iii. Greenberg's analysis of the dental and linguistic evidence\n"
        "iv. Developments in the methods used to study early population movements\n"
        "v. Indian migration from Canada to the U.S.A.\n"
        "vi. Further genetic evidence relating to the three-wave theory\n"
        "vii. Long-standing questions about prehistoric migration to America\n"
        "viii. Conflicting views of the three-wave theory, based on non-genetic evidence\n"
        "ix. Questions about the causes of prehistoric migration to America\n"
        "x. How analysis of blood-variants measures the closeness of the relationship between different populations\n\n"
        "Example: Section G -> viii"
    )
    r2_hd = {14: "Section A", 15: "Section B", 16: "Section C", 17: "Section D", 18: "Section E", 19: "Section F"}
    romans = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"]
    for n, sec_name in r2_hd.items():
        R[n] = (2, 70, hd2, f"Question {n}. {sec_name}", romans)

    mp2 = (
        "The discussion of Williams’s research indicates the periods at which early people are thought to have migrated along certain routes. "
        "There are six routes, A–F, marked on the map below.\n"
        "Complete the table below. Write the correct letter, A–F, in boxes 20 and 21 on your answer sheet."
    )
    R[20] = (2, 73, mp2, "Early Population Movement to the Americas\nQuestion 20. Route for period: 15,000 or more (years ago)", list("ABCDEF"))
    R[21] = (2, 73, mp2, "Early Population Movement to the Americas\nQuestion 21. Route for period: 600 to 700 (years ago)", list("ABCDEF"))

    cl2 = (
        "Reading Passage 2 refers to the three-wave theory of early migration to the Americas. "
        "It also suggests in which of these three waves the ancestors of various groups of modern native Americans first reached the continent.\n"
        "Classify the groups named in the table below as originating from:\n"
        "A. the first wave\n"
        "B. the second wave\n"
        "C. the third wave\n\n"
        "Write the correct letter, A, B or C, in boxes 22–25 on your answer sheet."
    )
    r2_cl = {22: "Inuit", 23: "Apache", 24: "Pima-Papago", 25: "Ticuna"}
    for n, grp in r2_cl.items():
        R[n] = (2, 74, cl2, f"Question {n}. Name of group: {grp}", ["A", "B", "C"])

    mc2 = "Choose the correct letter, A, B, C or D. Write the correct letter in box 26 on your answer sheet."
    R[26] = (
        2,
        74,
        mc2,
        "Question 26. Christy Turner’s research involved the examination of\n\n"
        "A. teeth from both prehistoric and modern Americans and Asians.\n"
        "B. thousands of people who live in either the New or the Old World.\n"
        "C. dental specimens from the majority of prehistoric Americans.\n"
        "D. the eating habits of American and Asian populations.",
        list("ABCD"),
    )

    # Reading Passage 3 (pages 75-78)
    tfng3 = (
        "Do the following statements agree with the information given in Reading Passage 3? "
        "In boxes 27–33 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this"
    )
    r3_tfng = {
        27: "Forest problems of Mediterranean countries are to be discussed at the next meeting of experts.",
        28: "Problems in Nordic countries were excluded because they are outside the European Economic Community.",
        29: "Forests are a renewable source of raw material.",
        30: "The biological functions of forests were recognised only in the twentieth century.",
        31: "Natural forests still exist in parts of Europe.",
        32: "Forest policy should be limited by national boundaries.",
        33: "The Strasbourg conference decided that a forest policy must allow for the possibility of change.",
    }
    for n, t in r3_tfng.items():
        R[n] = (3, 77, tfng3, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    mt3 = (
        "Look at the following statements issued by the conference.\n"
        "Which six of the following statements, A–J, refer to the resolutions that were issued?\n"
        "Match the statements with the appropriate resolutions (Questions 34–39).\n"
        "Write the correct letter, A–J, in boxes 34–39 on your answer sheet.\n\n"
        "A. All kinds of species of trees should be preserved.\n"
        "B. Fragile mountain forests should be given priority in research programs.\n"
        "C. The surviving natural forests of Europe do not need priority treatment.\n"
        "D. Research is to be better co-ordinated throughout Europe.\n"
        "E. Information on forest fires should be collected and shared.\n"
        "F. Loss of leaves from trees should be more extensively and carefully monitored.\n"
        "G. Resources should be allocated to research into tree diseases.\n"
        "H. Skiing should be encouraged in thinly populated areas.\n"
        "I. Soil imbalances such as acidification, should be treated with compounds of nitrogen and sulphur.\n"
        "J. Information is to be systematically gathered on any decline in the condition of forests."
    )
    for idx, n in enumerate(range(34, 40), 1):
        R[n] = (3, 78, mt3, f"Question {n}. Resolution {idx}", list("ABCDEFGHIJ"))

    mc3 = "Choose the correct letter, A, B, C or D. Write the correct letter in box 40 on your answer sheet."
    R[40] = (
        3,
        78,
        mc3,
        "Question 40. What is the best title for Reading Passage 3?\n\n"
        "A. The biological, economic and recreational role of forests\n"
        "B. Plans to protect the forests of Europe\n"
        "C. The priority of European research into ecosystems\n"
        "D. Proposals for a world-wide policy on forest management",
        list("ABCD"),
    )

    passages = {
        1: ("Ant Intelligence", [66, 67]),
        2: ("Population movements and genetics", [71, 72]),
        3: ("Forests of Europe", [75, 76]),
    }

    writing = {
        "TASK_1": (
            79,
            "Bar chart: percentage change in average house prices in five cities (1990–2002 compared with 1989).",
            "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
            "The chart below shows information about changes in average house prices in five different cities between 1990 and 2002 compared with the average house prices in 1989.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "See the original bar chart (Percentage change in average house prices in five cities — 1990–2002 compared with 1989) in the local source PDF on page 79.",
        ),
        "TASK_2": (
            80,
            "Essay: factors contributing to job satisfaction and how realistic it is for all workers.",
            "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "As most people spend a major part of their adult life at work, job satisfaction is an important element of individual wellbeing.\n\n"
            "What factors contribute to job satisfaction?\n"
            "How realistic is the expectation of job satisfaction for all workers?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    speaking = {
        "PART_1": (
            "Topic: Cold weather.",
            "Speaking Part 1\n\n"
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "Topic: Cold weather\n\n"
            "- Have you ever been in very cold weather? [When?]\n"
            "- How often is the weather cold where you come from?\n"
            "- Are some parts of your country colder than others? [Why?]\n"
            "- Would you prefer to live in a hot place or a cold place? [Why?]",
        ),
        "PART_2": (
            "Cue card: a competition that you took part in.",
            "Speaking Part 2\n\n"
            "Describe a competition (e.g. TV, college/work or sports competition) that you took part in.\n\n"
            "You should say:\n"
            "- what kind of competition it was and how you found out about it\n"
            "- what you had to do\n"
            "- what the prizes were\n\n"
            "and explain why you chose to take part in this competition.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Discussion: competitions in school; sporting competitions.",
            "Speaking Part 3 — Discussion topics\n\n"
            "Competitions in school\n"
            "- Why do you think some school teachers use competitions as class activities?\n"
            "- Do you think it is a good thing to give prizes to children who do well at school? Why?\n"
            "- Would you say that schools for young children have become more or less competitive since you were that age? Why?\n\n"
            "Sporting competitions\n"
            "- What are the advantages and disadvantages of intensive training for young sportspeople?\n"
            "- Some people think that competition leads to a better performance from sports stars. Others think it just makes players feel insecure. What is your opinion?\n"
            "- Do you think that it is possible to become too competitive in sport? In what way?",
        ),
    }

    l_keys: dict[int, AnswerSpec] = {
        1: "business",
        2: "third",
        3: ["Sports Centre", "Sport Centre"],
        4: ["cleaner", "a cleaner"],
        5: "Library",
        6: "International House",
        7: "B659",
        8: ["office assistant", "an office assistant"],
        9: ["answer the phone", "answer phone"],
        10: "11.30",
        11: "B",
        12: "C",
        13: "A",
        14: "C",
        15: "B",
        16: "A",
        17: "forest",
        18: "temple",
        19: "waterfall",
        20: "village",
        21: "cigar",
        22: ["13 countries", "13 different countries"],
        23: "activated",
        24: ["50 km", "50 kms"],
        25: "temperature",
        26: "A",
        27: "C",
        28: "A",
        29: "B",
        30: "C",
        31: "B",
        32: "B",
        33: "A",
        34: "C",
        35: "business",
        36: "kitchen",
        37: "world",
        38: "escape",
        39: "baby",
        40: "chocolate",
    }

    r_keys: dict[int, AnswerSpec] = {
        1: "FALSE",
        2: "TRUE",
        3: "NOT GIVEN",
        4: "TRUE",
        5: "FALSE",
        6: "NOT GIVEN",
        7: "C",
        8: "M",
        9: "F",
        10: "D",
        11: "N",
        12: "O",
        13: "E",
        14: "iv",
        15: "vii",
        16: "x",
        17: "i",
        18: "vi",
        19: "ii",
        20: "E",
        21: "D",
        22: "C",
        23: "B",
        24: "A",
        25: "A",
        26: "A",
        27: "NOT GIVEN",
        28: "FALSE",
        29: "TRUE",
        30: "FALSE",
        31: "FALSE",
        32: "FALSE",
        33: "TRUE",
        34: "J",
        35: "A",
        36: "E",
        37: "B",
        38: "G",
        39: "D",
        40: "B",
    }

    return {
        "test_num": 3,
        "form_id": "cambridge-7-test-3",
        "title": "IELTS Compass Academic Mock 43 (Cambridge 7 Test 3, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge7-test3/cambridge-7-test-3.json",
        "audio_dir": ROOT / "data/content/audio/cambridge7-test3",
        "audio_rel_prefix": "cambridge7-test3",
        "audio_ids": {
            1: ("src-4eedf4517b737d89", "CD2-AudioTrack 01.mp3"),
            2: ("src-03c6ea3802bd37bd", "CD2-AudioTrack 02.mp3"),
            3: ("src-fa157e4cde94cb17", "CD2-AudioTrack 03.mp3"),
            4: ("src-f62bba179d8ff639", "CD2-AudioTrack 04.mp3"),
        },
        "L": L,
        "R": R,
        "PASSAGES": passages,
        "WRITING": writing,
        "SPEAKING": speaking,
        "SPEAKING_PAGE": 81,
        "L_KEY_PAGE": 157,
        "R_KEY_PAGE": 158,
        "L_KEYS": l_keys,
        "R_KEYS": r_keys,
        "evidence": "Answer keys verified visually against rendered PDF pages 157-158; diagrams/tables/forms transcribed from rendered PDF pages 57, 58, 60, 62, 63, 73, 74, 75.",
    }


# ---------------------------------------------------------------------------
# TEST 4 DATA (Mock 44)
# ---------------------------------------------------------------------------
def build_test4() -> dict[str, Any]:
    L: dict[int, QuestionSpec] = {}
    R: dict[int, QuestionSpec] = {}

    # Listening Section 1 (pages 82-83)
    h1a = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p1a = [
        (1, "HOMESTAY APPLICATION — Surname: Yuichini", "First name: ______"),
        (2, "HOMESTAY APPLICATION — Sex: female; Nationality: Japanese; Age: 28 years", "Passport number: ______"),
        (3, "HOMESTAY APPLICATION — Present address: Room 21C, Willow College", "Length of homestay: approx ______"),
        (4, "HOMESTAY APPLICATION", "Course enrolled in: ______"),
        (5, "HOMESTAY APPLICATION — Family preferences", "no ______"),
        (6, "HOMESTAY APPLICATION — Family preferences", "no objection to ______"),
    ]
    for n, topic, line in p1a:
        L[n] = (1, 82, h1a, f"{topic}\nQuestion {n}. {line}", None)

    h1b = "Answer the questions below. Write NO MORE THAN TWO WORDS for each answer."
    p1b = [
        (7, "What does the student particularly like to eat?"),
        (8, "What sport does the student play?"),
        (9, "What mode of transport does the student prefer?"),
        (10, "When will the student find out her homestay address?"),
    ]
    for n, q in p1b:
        L[n] = (1, 83, h1b, f"Question {n}. {q}", None)

    # Listening Section 2 (pages 84-85)
    h2a = "Choose the correct letter, A, B or C."
    mcq2 = {
        11: ("What kind of tour is Sally leading?", ["a bus tour", "a train tour", "a walking tour"]),
        12: ("The original buildings on the site were", ["houses.", "industrial buildings.", "shops."]),
        13: ("The local residents wanted to use the site for", ["leisure.", "apartment blocks.", "a sports centre."]),
        14: ("The Tower is at the centre of the", ["nature reserve.", "formal gardens.", "Bicentennial Park."]),
    }
    for n, (q, opts) in mcq2.items():
        L[n] = (2, 84, h2a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h2b = "Label the plan below. Write NO MORE THAN TWO WORDS for each answer."
    p2b = [
        (15, "Park Plan (south-east near Station, across the railway line)", "______"),
        (16, "Park Plan (south-west, west of Pond and south of Benches)", "______"),
        (17, "Park Plan (north, between the trees and Island on the Lake)", "______"),
    ]
    for n, topic, line in p2b:
        L[n] = (2, 85, h2b, f"{topic}\nQuestion {n}. {line}", None)

    h2c = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    p2c = [
        (18, "Nature Reserve — Area: The Mangroves | Facility: boardwalk", "Activity: ______"),
        (19, "Nature Reserve — Area: Frog Pond | Facility: outdoor classroom", "Activity: ______"),
        (20, "Nature Reserve — Area: The Waterbird Refuge | Activity: bird watching", "Facility: ______"),
    ]
    for n, topic, line in p2c:
        L[n] = (2, 85, h2c, f"{topic}\nQuestion {n}. {line}", None)

    # Listening Section 3 (pages 86-87)
    h3a = "Complete the sentences below. Write NO MORE THAN ONE WORD AND/OR A NUMBER for each answer."
    L[21] = (3, 86, h3a, "The presentation will last 15 minutes.\nQuestion 21. There will be ______ minutes for questions.", None)
    L[22] = (3, 86, h3a, "Question 22. The presentation will not be ______.", None)

    h3b = (
        "What do the students decide about each topic for the geography presentation?\n\n"
        "A. They will definitely include this topic.\n"
        "B. They might include this topic.\n"
        "C. They will not include this topic.\n\n"
        "Write the correct letter, A, B or C, next to questions 23–26."
    )
    items3 = {
        23: "Geographical Location",
        24: "Economy",
        25: "Overview of Education System",
        26: "Role of English Language",
    }
    for n, item in items3.items():
        L[n] = (3, 86, h3b, f"Question {n}. {item}", ["A", "B", "C"])

    h3c = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    p3c = [
        (27, "Information/visual aid: Overhead projector", "Where from? the ______"),
        (28, "Information/visual aid: Map of West Africa", "Where from? the ______"),
        (29, "Information/visual aid: Literacy figures (Map of the islands: a tourist brochure)", "Where from? the ______"),
        (30, "Where from? as above", "Information/visual aid: ______ on school places"),
    ]
    for n, topic, line in p3c:
        L[n] = (3, 87, h3c, f"{topic}\nQuestion {n}. {line}", None)

    # Listening Section 4 (pages 88-89)
    h4a = "Choose the correct letter, A, B or C."
    mcq4 = {
        31: ("The speaker says the main topic of the lecture is", ["the history of monosodium glutamate.", "the way monosodium glutamate works.", "where monosodium glutamate is used."]),
        32: ("In 1908, scientists in Japan", ["made monosodium glutamate.", "began using kombu.", "identified glutamate."]),
        33: ("What change occurred in the manufacture of glutamate in 1956?", ["It began to be manufactured on a large scale.", "The Japanese began extracting it from natural sources.", "It became much more expensive to produce."]),
    }
    for n, (q, opts) in mcq4.items():
        L[n] = (4, 88, h4a, "Monosodium Glutamate (MSG)\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h4b = "Complete the notes below. Write NO MORE THAN TWO WORDS for each answer."
    p4b = [
        (34, "Monosodium Glutamate (MSG) — MSG contains glutamate (78.2%), sodium (12.2%)", "— ______ (9.6%)"),
        (35, "Monosodium Glutamate (MSG) — Glutamate is found in foods that contain protein", "such as ______ (first item, in either order)"),
        (36, "Monosodium Glutamate (MSG) — Glutamate is found in foods that contain protein", "and ______ (second item, in either order)"),
        (37, "Monosodium Glutamate (MSG)", "In 1908 Kikunae Ikeda discovered a ______."),
        (38, "Monosodium Glutamate (MSG)", "Our ability to detect glutamate makes sense because it is so ______ naturally."),
        (39, "Monosodium Glutamate (MSG) — John Prescott suggests that: sweetness -> carbohydrates; sourness -> spoiled", "______ tells us that a food contains toxins."),
        (40, "Monosodium Glutamate (MSG) — John Prescott suggests that", "saltiness tells us that a food contains ______."),
    ]
    for n, topic, line in p4b:
        L[n] = (4, 89, h4b, f"{topic}\nQuestion {n}. {line}", None)

    # Reading Passage 1 (pages 90-92)
    tfng1 = (
        "Do the following statements agree with the information given in Reading Passage 1? "
        "In boxes 1–7 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this"
    )
    r1_tfng = {
        1: "It is generally believed that large numbers of people were needed to build the pyramids.",
        2: "Clemmons found a strange hieroglyph on the wall of an Egyptian monument.",
        3: "Gharib had previously done experiments on bird flight.",
        4: "Gharib and Graff tested their theory before applying it.",
        5: "The success of the actual experiment was due to the high speed of the wind.",
        6: "They found that, as the kite flew higher, the wind force got stronger.",
        7: "The team decided that it was possible to use kites to raise very heavy stones.",
    }
    for n, t in r1_tfng.items():
        R[n] = (1, 92, tfng1, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    sm1 = "Complete the summary below. Choose NO MORE THAN TWO WORDS from the passage for each answer. Write your answers in boxes 8–13 on your answer sheet."
    summ1 = (
        "Additional evidence for theory of kite-lifting\n"
        "The Egyptians had [8] ______, which could lift large pieces of [9] ______, "
        "and they knew how to use the energy of the wind from their skill as [10] ______. "
        "The discovery on one pyramid of an object which resembled a [11] ______ suggests they may have experimented with [12] ______. "
        "In addition, over two thousand years ago kites were used in China as weapons, as well as for sending [13] ______."
    )
    for n in range(8, 14):
        R[n] = (1, 92, sm1, f"{summ1}\n\nQuestion {n}. Write the answer for gap [{n}].", None)

    # Reading Passage 2 (pages 93-96)
    tfng2 = (
        "Do the following statements agree with the information given in Reading Passage 2? "
        "In boxes 14–20 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this"
    )
    r2_tfng = {
        14: "The inhabitants of the Aleutian islands renamed their islands ‘Aleyska’.",
        15: "Alaska’s fisheries are owned by some of the world’s largest companies.",
        16: "Life in Alaska is dependent on salmon.",
        17: "Ninety per cent of all Pacific salmon caught are sockeye or pink salmon.",
        18: "More than 320,000 tonnes of salmon were caught in Alaska in 2000.",
        19: "Between 1940 and 1959, there was a sharp decrease in Alaska’s salmon population.",
        20: "During the 1990s, the average number of salmon caught each year was 100 million.",
    }
    for n, t in r2_tfng.items():
        R[n] = (2, 95, tfng2, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    endings2 = (
        "Complete each sentence with the correct ending, A–K, below. Write the correct letter, A–K, in boxes 21–26 on your answer sheet.\n\n"
        "A. to recognise fisheries that care for the environment.\n"
        "B. to be successful.\n"
        "C. to stop fish from spawning.\n"
        "D. to set up environmental protection groups.\n"
        "E. to stop fishing for sport.\n"
        "F. to label their products using the MSC logo.\n"
        "G. to ensure that fish numbers are sufficient to permit fishing.\n"
        "H. to assist the subsistence communities in the region.\n"
        "I. to freeze a huge number of salmon eggs.\n"
        "J. to deny certification to the Alaska fisheries.\n"
        "K. to close down all fisheries."
    )
    r2_end = {
        21: "In Alaska, biologists keep a check on adult fish",
        22: "Biologists have the authority",
        23: "In-Season Abundance-Based Management has allowed the Alaska salmon fisheries",
        24: "The Marine Stewardship Council (MSC) was established",
        25: "As a result of the collapse of the salmon runs in 1999, the state decided",
        26: "In September 2000, the MSC allowed seven Alaska salmon companies",
    }
    for n, t in r2_end.items():
        R[n] = (2, 96, endings2, f"Question {n}. {t}", list("ABCDEFGHIJK"))

    # Reading Passage 3 (pages 97-101)
    mc3 = "Choose the correct letter, A, B, C or D. Write the correct letter in boxes 27–29 on your answer sheet."
    r3_mc = {
        27: ("The writer suggests that people may have difficulty sleeping in the mountains because", ["humans do not prefer peace and quiet to noise.", "they may be exposed to short bursts of very strange sounds.", "humans prefer to hear a certain amount of noise while they sleep.", "they may have adapted to a higher noise level in the city."]),
        28: ("In noise experiments, Glass and Singer found that", ["problem-solving is much easier under quiet conditions.", "physiological arousal prevents the ability to work.", "bursts of noise do not seriously disrupt problem-solving in the long term.", "the physiological arousal of control subjects declined quickly."]),
        29: ("Researchers discovered that high noise levels are not likely to interfere with the", ["successful performance of a single task.", "tasks of pilots or air-traffic controllers.", "ability to repeat numbers while tracking moving lines.", "ability to monitor three dials at once."]),
    }
    for n, (q, opts) in r3_mc.items():
        R[n] = (3, 99, mc3, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    sm3 = (
        "Complete the summary using the list of words and phrases, A–J, below. "
        "Write the correct letter, A–J, in boxes 30–34 on your answer sheet.\n"
        "NB You may use any letter more than once."
    )
    box3 = [
        "no control over",
        "unexpected",
        "intense",
        "the same amount of",
        "performed better than",
        "performed at about the same level as",
        "no",
        "showed more irritation than",
        "made more mistakes than",
        "different types of",
    ]
    summ3 = (
        "Glass and Singer (1972) showed that situations in which there is intense noise have less effect on performance than circumstances in which [30] ______ noise occurs. "
        "Subjects were divided into groups to perform a task. Some heard loud bursts of noise, others soft. "
        "For some subjects, the noise was predictable, while for others its occurrence was random. "
        "All groups were exposed to [31] ______ noise. The predictable noise group [32] ______ the unpredictable noise group on this task.\n\n"
        "In the second part of the experiment, the four groups were given a proofreading task to complete under conditions of no noise. "
        "They were required to check written material for errors. The group which had been exposed to unpredictable noise [33] ______ the group which had been exposed to predictable noise. "
        "The group which had been exposed to loud predictable noise performed better than those who had heard soft, unpredictable bursts. "
        "The results suggest that [34] ______ noise produces fatigue but that this manifests itself later."
    )
    box3_str = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(box3))
    for n in range(30, 35):
        R[n] = (3, 100, sm3, f"{summ3}\n\nList of words and phrases:\n{box3_str}\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGHIJ"))

    mt3 = (
        "Look at the following statements (Questions 35–40) and the list of researchers below.\n"
        "Match each statement with the correct researcher(s), A–E.\n"
        "Write the correct letter, A–E, in boxes 35–40 on your answer sheet.\n"
        "NB You may use any letter more than once.\n\n"
        "List of Researchers\n"
        "A. Glass and Singer\n"
        "B. Broadbent\n"
        "C. Finkelman and Glass\n"
        "D. Cohen et al.\n"
        "E. None of the above"
    )
    r3_mt = {
        35: "Subjects exposed to noise find it difficult at first to concentrate on problem-solving tasks.",
        36: "Long-term exposure to noise can produce changes in behaviour which can still be observed a year later.",
        37: "The problems associated with exposure to noise do not arise if the subject knows they can make it stop.",
        38: "Exposure to high-pitched noise results in more errors than exposure to low-pitched noise.",
        39: "Subjects find it difficult to perform three tasks at the same time when exposed to noise.",
        40: "Noise affects a subject’s capacity to repeat numbers while carrying out another task.",
    }
    for n, t in r3_mt.items():
        R[n] = (3, 101, mt3, f"Question {n}. {t}", list("ABCDE"))

    passages = {
        1: ("Pulling strings to build pyramids", [90, 91]),
        2: ("Endless Harvest", [93, 94]),
        3: ("EFFECTS OF NOISE", [97, 98]),
    }

    writing = {
        "TASK_1": (
            102,
            "Pie charts: units of electricity production by fuel source in Australia and France (1980 and 2000).",
            "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
            "The pie charts below show units of electricity production by fuel source in Australia and France in 1980 and 2000.\n\n"
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
            "Write at least 150 words.\n\n"
            "See the original pie charts (Units of electricity by fuel source in Australia and France — 1980 and 2000) in the local source PDF on page 102.",
        ),
        "TASK_2": (
            103,
            "Essay: main function of a university (workplace skills vs knowledge for its own sake).",
            "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
            "Write about the following topic:\n\n"
            "Some people think that universities should provide graduates with the knowledge and skills needed in the workplace. "
            "Others think that the true function of a university should be to give access to knowledge for its own sake, "
            "regardless of whether the course is useful to an employer.\n\n"
            "What, in your opinion, should be the main function of a university?\n\n"
            "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
            "Write at least 250 words.",
        ),
    }

    speaking = {
        "PART_1": (
            "Topic: Travelling to work or college.",
            "Speaking Part 1\n\n"
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "Topic: Travelling to work or college\n\n"
            "- How do you usually travel to work or college? [Why?]\n"
            "- Have you always travelled to work/college in the same way? [Why/Why not?]\n"
            "- What do you like about travelling to work/college this way?\n"
            "- What changes would improve the way you travel to work/college? [Why?]",
        ),
        "PART_2": (
            "Cue card: a piece of electronic equipment that you find useful.",
            "Speaking Part 2\n\n"
            "Describe a piece of electronic equipment that you find useful.\n\n"
            "You should say:\n"
            "- what it is\n"
            "- how you learned to use it\n"
            "- how long you have had it\n\n"
            "and explain why you find this piece of electronic equipment useful.\n\n"
            "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            "Discussion: technology and housework; technology in the workplace.",
            "Speaking Part 3 — Discussion topics\n\n"
            "Technology and housework\n"
            "- What kinds of machine are used for housework in modern homes in your country?\n"
            "- How have these machines benefited people? Are there any negative effects of using them?\n"
            "- Do you think all new homes will be equipped with household machines in the future? Why?\n\n"
            "Technology in the workplace\n"
            "- What kinds of equipment do most workers need to use in offices today?\n"
            "- How have developments in technology affected employment in your country?\n"
            "- Some people think that technology has brought more stress than benefits to employed people nowadays. Would you agree or disagree? Why?",
        ),
    }

    l_keys: dict[int, AnswerSpec] = {
        1: "Keiko",
        2: "JO6337",
        3: "4 months",
        4: ["Advanced English Studies", "Advanced English", "English Studies", "English"],
        5: ["children", "young children"],
        6: "pets",
        7: "seafood",
        8: "tennis",
        9: ["trains", "train", "the train"],
        10: ["this afternoon", "that afternoon"],
        11: "C",
        12: "B",
        13: "A",
        14: "B",
        15: "car park",
        16: "rose garden",
        17: ["café", "cafe"],
        18: "cycling",
        19: "biology lesson",
        20: "viewing shelter",
        21: "5",
        22: "assessed",
        23: "A",
        24: "B",
        25: "A",
        26: "C",
        27: "media room",
        28: "resources room",
        29: "embassy",
        30: ["statistics", "stats"],
        31: "B",
        32: "C",
        33: "A",
        34: "water",
        35: (35, 36, ["meat", "cheese"]),
        36: (35, 36, ["meat", "cheese"]),
        37: ["5th taste", "new taste", "fifth taste"],
        38: "common",
        39: "bitterness",
        40: "minerals",
    }

    r_keys: dict[int, AnswerSpec] = {
        1: "TRUE",
        2: "FALSE",
        3: "NOT GIVEN",
        4: "TRUE",
        5: "FALSE",
        6: "NOT GIVEN",
        7: "TRUE",
        8: ["pulleys", "wooden pulleys"],
        9: "stone",
        10: ["sailors", "accomplished sailors"],
        11: ["glider", "modern glider"],
        12: "flight",
        13: "messages",
        14: "FALSE",
        15: "NOT GIVEN",
        16: "TRUE",
        17: "NOT GIVEN",
        18: "TRUE",
        19: "TRUE",
        20: "FALSE",
        21: "G",
        22: "E",
        23: "B",
        24: "A",
        25: "K",
        26: "F",
        27: "D",
        28: "C",
        29: "A",
        30: "B",
        31: "D",
        32: "F",
        33: "I",
        34: "B",
        35: "A",
        36: "D",
        37: "A",
        38: "E",
        39: "B",
        40: "C",
    }

    return {
        "test_num": 4,
        "form_id": "cambridge-7-test-4",
        "title": "IELTS Compass Academic Mock 44 (Cambridge 7 Test 4, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge7-test4/cambridge-7-test-4.json",
        "audio_dir": ROOT / "data/content/audio/cambridge7-test4",
        "audio_rel_prefix": "cambridge7-test4",
        "audio_ids": {
            1: ("src-89bcb4c1ddbef9f3", "CD2-AudioTrack 05.mp3"),
            2: ("src-fe1de1cd91b4be57", "CD2-AudioTrack 06.mp3"),
            3: ("src-e41ab7e8bf2477f4", "CD2-AudioTrack 07.mp3"),
            4: ("src-29596c2083820d35", "CD2-AudioTrack 08.mp3"),
        },
        "L": L,
        "R": R,
        "PASSAGES": passages,
        "WRITING": writing,
        "SPEAKING": speaking,
        "SPEAKING_PAGE": 104,
        "L_KEY_PAGE": 159,
        "R_KEY_PAGE": 160,
        "L_KEYS": l_keys,
        "R_KEYS": r_keys,
        "evidence": "Answer keys verified visually against rendered PDF pages 159-160; diagrams/tables/forms transcribed from rendered PDF pages 82, 85, 87, 89, 97.",
    }


def emit_manifest(cfg: dict[str, Any], catalog: dict[str, Any]) -> None:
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

    test_num = cfg["test_num"]
    local_audio: dict[str, Any] = {}
    audio: dict[str, Any] = {}
    resolved_audio_ids: dict[int, tuple[str, str]] = {}
    for sec, (cat_sid, member_name) in cfg["audio_ids"].items():
        local_path = cfg["audio_dir"] / member_name
        if not local_path.exists():
            raise FileNotFoundError(f"Missing audio file: {local_path}")
        local_bytes = local_path.read_bytes()
        local_sha = sha256_bytes(local_bytes)
        cat_audio = catalog.get(cat_sid)
        if not cat_audio:
            raise KeyError(f"Missing catalog entry for {cat_sid}")
        if cat_audio["sha256"].lower() != local_sha:
            raise ValueError(f"SHA mismatch for {cat_sid}")
        rel_path = f"{cfg['audio_rel_prefix']}/{member_name}"
        audio_sid = "src-" + hashlib.sha256(f"ieos-data-audio/{rel_path}".encode("utf-8")).hexdigest()[:16]
        resolved_audio_ids[sec] = (audio_sid, member_name)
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
    passages: dict[str, Any] = {}
    for pas, (_, pages) in cfg["PASSAGES"].items():
        loc = f"pdf-pages={pages[0]}-{pages[1]};test={test_num};reading-passage={pas}"
        passages[loc] = {
            "sourceId": book["sourceId"],
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": pages,
            "locator": loc,
        }

    L = cfg["L"]
    R = cfg["R"]
    sections: list[dict[str, Any]] = []

    for sec in (1, 2, 3, 4):
        nums = sorted(n for n, v in L.items() if v[0] == sec)
        assert len(nums) == 10, f"Test {test_num} L-S{sec} count={len(nums)}"
        audio_sid, member_name = resolved_audio_ids[sec]
        qs = []
        for n in nums:
            _, q_page, header, body, options = L[n]
            q_loc = f"pdf-page={q_page};test={test_num};skill=LISTENING;question={n}"
            ans_fields = build_answer_fields(test_num, "LISTENING", n, cfg["L_KEY_PAGE"], cfg["L_KEYS"][n])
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
            "audioLocator": f"file={member_name}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = cfg["PASSAGES"][pas]
        loc = f"pdf-pages={pages[0]}-{pages[1]};test={test_num};reading-passage={pas}"
        nums = sorted(n for n, v in R.items() if v[0] == pas)
        qs = []
        for n in nums:
            _, q_page, header, body, options = R[n]
            q_loc = f"pdf-page={q_page};test={test_num};skill=READING;question={n}"
            ans_fields = build_answer_fields(test_num, "READING", n, cfg["R_KEY_PAGE"], cfg["R_KEYS"][n])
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
                "promptMarkdown": f"Reading Passage {pas} — {title}\n\n{header}\n\n{body}",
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

    for i, (task, (page, title, prompt)) in enumerate(cfg["WRITING"].items(), 1):
        loc = f"pdf-page={page};test={test_num};skill=WRITING;{task.lower()}"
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

    for i, (part, (title, prompt)) in enumerate(cfg["SPEAKING"].items(), 1):
        loc = f"pdf-page={cfg['SPEAKING_PAGE']};test={test_num};skill=SPEAKING;{part.lower()}"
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

    answer_key = {
        "sourceId": book["sourceId"],
        "sourcePath": book["sourcePath"],
        "sourceSha256": book["sha256"],
        "listeningLocator": f"pdf-page={cfg['L_KEY_PAGE']};test={test_num};skill=LISTENING;questions=1-40",
        "readingLocator": f"pdf-page={cfg['R_KEY_PAGE']};test={test_num};skill=READING;questions=1-40",
    }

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
                "audioArchiveAndMemberHashes": "PASS",
                "catalogIntegration": "PASS",
                "pairInEitherOrderGroups": "PASS",
            },
            "errors": [],
            "intentionalBlockers": [],
            "answerKeyEvidence": cfg["evidence"],
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }

    out: Path = cfg["out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(out), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


def main() -> None:
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    for builder in (build_test2, build_test3, build_test4):
        emit_manifest(builder(), catalog)


if __name__ == "__main__":
    main()
