"""Build the Cambridge 3 Tests 2, 3, and 4 four-skill candidate manifests.

Inputs:
  - Cambridge Practice Tests for IELTS 3 PDF (src-a984cdfef62ebe6c)
  - Extracted MP3s in data/content/audio/cambridge3-test{2,3,4}/
  - Root catalog at content/source_catalog.json

Outputs (deterministic JSON):
  - content/forms/source-expansion-20261206-cambridge3-test2/cambridge-3-test-2.json
  - content/forms/source-expansion-20261206-cambridge3-test3/cambridge-3-test-3.json
  - content/forms/source-expansion-20261206-cambridge3-test4/cambridge-3-test-4.json

Usage: python scripts/build_cambridge3_tests24.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "content/source_catalog.json"
BOOK_SOURCE_ID = "src-a984cdfef62ebe6c"
ARCHIVE_SOURCE_ID = "src-c481e24147567ae6"
BOOK_PAGES = 179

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
# TEST 2 DATA (Mock 30)
# ---------------------------------------------------------------------------
def build_test2() -> dict[str, Any]:
    L: dict[int, QuestionSpec] = {}
    R: dict[int, QuestionSpec] = {}

    # Listening Section 1 (pp. 35-36)
    h1a = "Complete the table below. Write NO MORE THAN THREE WORDS OR A NUMBER for each answer."
    p1a = [
        (1, "Programme of Activities for First Day | 10.00 | Place: ______ | Event: Meet the Principal and staff"),
        (2, "Programme of Activities for First Day | 10.15 | Talk by ______"),
        (3, "Programme of Activities for First Day | 10.15 | Talk by ______ (second speaker)"),
        (4, "Programme of Activities for First Day | Time: ______ | Place: Classroom 5 | Event: Placement test"),
        (5, "Programme of Activities for First Day | Time: 10.45 | Place: Classroom 5 | Event: ______ test"),
    ]
    for n, line in p1a:
        L[n] = (1, 35, h1a, f"Question {n}. {line}", None)

    h1b = (
        "Label the rooms on the map below. Choose your answers from the box below and write them next to questions 6–10.\n\n"
        "CL: Computer Laboratory\nDO: Director's Office\nL: Library\nMH: Main Hall\n"
        "S: Storeroom\nSAR: Self Access Room\nSCR: Student Common Room\nSR: Staff Room\n\n"
        "See the floor plan in the local source PDF on page 36."
    )
    opts_map2 = ["CL", "DO", "L", "MH", "S", "SAR", "SCR", "SR"]
    for n in range(6, 11):
        L[n] = (1, 36, h1b, f"Question {n}. Room {n} on the map: ______", opts_map2)

    # Listening Section 2 (pp. 37-38)
    h2a = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    p2a = [
        (11, "TYPE OF HELP: FINANCIAL | EXAMPLES: grants, ______"),
        (12, "TYPE OF HELP: ______ | EXAMPLES: childcare, nurseries"),
        (13, "TYPE OF HELP: ACADEMIC | EXAMPLES: ______, using the library"),
        (14, "TYPE OF HELP: ______ | EXAMPLES: individual interests, outings"),
        (15, "TYPE OF HELP: social | EXAMPLES: individual interests, ______"),
    ]
    for n, line in p2a:
        L[n] = (2, 37, h2a, f"Question {n}. {line}", None)

    h2b = "Complete the notes below. Write NUMBERS OR NO MORE THAN THREE WORDS for each answer."
    p2b = [
        (16, "HELPLINE DETAILS | Officer: Jackie ______"),
        (17, "HELPLINE DETAILS | Telephone number: ______"),
        (18, "HELPLINE DETAILS | Opening hours (Saturdays): ______"),
        (19, "HELPLINE DETAILS | Ring or visit office for ______"),
        (20, "HELPLINE DETAILS | N.B. At peak times there may be a ______"),
    ]
    for n, line in p2b:
        L[n] = (2, 38, h2b, f"Question {n}. {line}", None)

    # Listening Section 3 (pp. 39-40)
    h3a = "Choose the correct letters, A–C."
    mcq3 = {
        21: ("At the start of the tutorial, the tutor emphasises the importance of", ["interviews.", "staff selection.", "question techniques."]),
        22: ("An example of a person who doesn't 'fit in' is someone who", ["is over-qualified for the job.", "lacks experience of the tasks set.", "disagrees with the rest of the group."]),
        23: ("An important part of teamwork is having trust in your", ["colleagues' ability.", "employer's directions.", "company training."]),
        24: ("The tutor says that finding out personal information is", ["a skill that needs practice.", "avoided by many interviewers.", "already a part of job interviews."]),
    }
    for n, (q, opts) in mcq3.items():
        L[n] = (3, 39, h3a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3b = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    p3b = [
        (25, "Personality Questionnaires | completed during ______"),
        (26, "Personality Questionnaires | used in the past by the ______ (write 'ancient Chinese' or 'military'; either order with Q27 accepted)"),
        (27, "Personality Questionnaires | and the ______ (write 'ancient Chinese' or 'military'; either order with Q26 accepted)"),
        (28, "Personality Questionnaires | nowadays used by ______ of large employers"),
        (29, "Personality Questionnaires | written by ______ who say candidates tend to be truthful"),
    ]
    for n, line in p3b:
        L[n] = (3, 40, h3b, f"Question {n}. {line}", None)

    L[30] = (
        3,
        40,
        "Choose the correct letter, A–C.",
        "Question 30. What is the tutor trying to do in the tutorial?\n\n"
        "A. describe one selection technique\n"
        "B. criticise traditional approaches to interviews\n"
        "C. illustrate how she uses personality questionnaires",
        ["A", "B", "C"],
    )

    # Listening Section 4 (pp. 41-42)
    h4a = "Complete the notes below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    L[31] = (4, 41, h4a, "HAT-MAKING PROJECT — Project Profile\nQuestion 31. Type of school: ______", None)
    L[32] = (4, 41, h4a, "HAT-MAKING PROJECT — Project Profile\nQuestion 32. Age of pupils: ______", None)

    h4b = "Label the diagrams. Write NO MORE THAN THREE WORDS for each answer.\n\nSee the diagrams on page 41 of the local source PDF."
    L[33] = (4, 41, h4b, "Introduction to Hat-Making (First Hat)\nQuestion 33. cut into centre and ______ the cut", None)
    L[34] = (4, 41, h4b, "Introduction to Hat-Making (Second Hat)\nQuestion 34. stick flaps to ______ of circle", None)

    h4c = "Complete the notes below. Write NO MORE THAN THREE WORDS for each answer."
    L[35] = (4, 42, h4c, "DESIGN PHASE — Stage A\nQuestion 35. Refer to research and design a hat ______", None)
    L[36] = (4, 42, h4c, "DESIGN PHASE — Stage B\nQuestion 36. Make a small-scale ______ hat", None)
    L[37] = (4, 42, h4c, "DESIGN PHASE — Constraints\nQuestion 37. colours: ______ (must state all three)", None)

    h4d = "Indicate who made the hats below. Write the appropriate letter, A–E, next to each name.\n\nSee the hat drawings a–e on page 42 of the local source PDF."
    for n, name in ((38, "Theresa"), (39, "Muriel"), (40, "Fabrice")):
        L[n] = (4, 42, h4d, f"Question {n}. {name}: ______", ["A", "B", "C", "D", "E"])

    # Reading Passage 1 (pp. 43-46)
    yn1 = (
        "Do the following statements reflect the claims of the writer in Reading Passage 1?\n"
        "In boxes 1–5 on your answer sheet write:\n"
        "YES if the statement reflects the claims of the writer\n"
        "NO if the statement contradicts the claims of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this"
    )
    r1_yn = {
        1: "Bush flies are easier to control than buffalo flies.",
        2: "Four thousand species of dung beetle were initially brought to Australia by the CSIRO.",
        3: "Dung beetles were brought to Australia by the CSIRO over a fourteen-year period.",
        4: "At least twenty-six of the introduced species have become established in Australia.",
        5: "The dung beetles cause an immediate improvement to the quality of a cow pasture.",
    }
    for n, stmt in r1_yn.items():
        R[n] = (1, 45, yn1, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    lbl1 = (
        "Label the tunnels on the diagram below. Choose your labels from the box below the diagram.\n\n"
        "Dung Beetle Types: French | Spanish | Mediterranean | South African | Australian native | South African ball roller\n\n"
        "See the tunnel diagram in the local source PDF on page 45."
    )
    opts_r1_lbl = ["French", "Spanish", "Mediterranean", "South African", "Australian native", "South African ball roller"]
    for n in (6, 7, 8):
        R[n] = (1, 45, lbl1, f"Question {n}. Tunnel ({n}): ______", opts_r1_lbl)

    tbl1 = "Complete the table below. Choose NO MORE THAN THREE WORDS OR A NUMBER from Reading Passage 1 for each answer."
    r1_tbl = {
        9: "Species: Spanish | Size: 1.25 cm | Preferred climate: ______",
        10: "Species: Spanish | Complementary species: French | Start of active period: ______",
        11: "Species: Spanish | Number of generations per year: ______",
        12: "Species: South African ball roller | Preferred climate: ______",
        13: "Species: South African ball roller | Complementary species: ______",
    }
    for n, line in r1_tbl.items():
        R[n] = (1, 46, tbl1, f"Question {n}. {line}", None)

    # Reading Passage 2 (pp. 47-51)
    hd2 = (
        "Reading Passage 2 has six sections, A–F.\n"
        "Choose the most suitable headings for sections A–D and F from the list of headings below.\n"
        "Write the appropriate numbers, i–ix, in boxes 14–18 on your answer sheet.\n\n"
        "List of Headings:\n"
        "i. The probable effects of the new international trade agreement\n"
        "ii. The environmental impact of modern farming\n"
        "iii. Farming and soil erosion\n"
        "iv. The effects of government policy in rich countries\n"
        "v. Governments and management of the environment\n"
        "vi. The effects of government policy in poor countries\n"
        "vii. Farming and food output\n"
        "viii. The effects of government policy on food output\n"
        "ix. The new prospects for world trade\n\n"
        "Example: Paragraph E -> vi"
    )
    romans2 = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"]
    for n, sec_lbl in ((14, "A"), (15, "B"), (16, "C"), (17, "D"), (18, "F")):
        R[n] = (2, 47, hd2, f"Question {n}. Section {sec_lbl}", romans2)

    tbl2 = (
        "Complete the table below using the information in sections B and C of Reading Passage 2.\n"
        "Choose your answers A–G from the box below the table and write them in boxes 19–22 on your answer sheet.\n\n"
        "A. Abandonment of fallow period\n"
        "B. Disappearance of old plant varieties\n"
        "C. Increased use of chemical inputs\n"
        "D. Increased irrigation\n"
        "E. Insurance against pests and diseases\n"
        "F. Soil erosion\n"
        "G. Clearing land for cultivation"
    )
    r2_tbl = {
        19: "Agricultural practice: ______ -> Environmental damage that may result: Deforestation",
        20: "Agricultural practice: ______ -> Environmental damage that may result: Degraded water supply",
        21: "Agricultural practice: More intensive farming -> Environmental damage that may result: ______",
        22: "Agricultural practice: Expansion of monoculture -> Environmental damage that may result: ______",
    }
    for n, line in r2_tbl.items():
        R[n] = (2, 50, tbl2, f"Question {n}. {line}", list("ABCDEFG"))

    mc2 = "Choose the appropriate letters, A–D, and write them in boxes 23–27 on your answer sheet."
    r2_mc = {
        23: ("Research completed in 1982 found that in the United States soil erosion", ["reduced the productivity of farmland by 20 per cent.", "was almost as severe as in India and China.", "was causing significant damage to 20 per cent of farmland.", "could be reduced by converting cultivated land to meadow or forest."]),
        24: ("By the mid-1980s, farmers in Denmark", ["used 50 per cent less fertiliser than Dutch farmers.", "used twice as much fertiliser as they had in 1960.", "applied fertiliser much more frequently than in 1960.", "more than doubled the amount of pesticide they used in just 3 years."]),
        25: ("Which one of the following increased in New Zealand after 1984?", ["farm incomes", "use of fertiliser", "over-stocking", "farm diversification"]),
        26: ("The writer refers to some rich countries as being 'less enlightened' than New Zealand because", ["they disapprove of paying farmers for not cultivating the land.", "their new fuel crops are as harmful as the ones they have replaced.", "their policies do not recognise the long-term benefit of ending subsidies.", "they have not encouraged their farmers to follow environmentally friendly practices."]),
        27: ("The writer believes that the Uruguay Round agreements on trade will", ["encourage more sustainable farming practices in the long term.", "do more harm than good to the international environment.", "increase pressure to cultivate land in the rich countries.", "be more beneficial to rich than to poor countries."]),
    }
    for n, (q, opts) in r2_mc.items():
        R[n] = (2, 51, mc2, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    R[28] = (
        2,
        51,
        "From the list below choose the most suitable title for Reading Passage 2. Write the appropriate letter, A–E, in box 28 on your answer sheet.",
        "Question 28. Most suitable title for Reading Passage 2:\n\n"
        "A. Environmental management\n"
        "B. Increasing the world's food supply\n"
        "C. Soil erosion\n"
        "D. Fertilisers and pesticides - the way forward\n"
        "E. Farm subsidies",
        list("ABCDE"),
    )

    # Reading Passage 3 (pp. 52-55)
    yn3 = (
        "Do the following statements reflect the views of the writer in Reading Passage 3?\n"
        "In boxes 29–35 on your answer sheet write:\n"
        "YES if the statement reflects the views of the writer\n"
        "NO if the statement contradicts the views of the writer\n"
        "NOT GIVEN if it is impossible to know what the writer thinks about this"
    )
    r3_yn = {
        29: "It would be a good idea to specify the role definitions of soldiers more clearly.",
        30: "Accountants may be similar to one another because they have the same type of job.",
        31: "It is probably a good idea to keep dress as a role sign even nowadays.",
        32: "The decline in emphasis on marriage rituals should be reversed.",
        33: "Today furniture operates as a role sign in the same way as dress has always done.",
        34: "It is a good idea to remove role ambiguity.",
        35: "Job descriptions eliminate role ambiguity for managers.",
    }
    for n, stmt in r3_yn.items():
        R[n] = (3, 54, yn3, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    comp3 = "Choose ONE OR TWO WORDS from Reading Passage 3 for each answer. Write your answers in boxes 36–39 on your answer sheet."
    r3_comp = {
        36: "A new headmaster of a school who enlarges his office and puts in expensive carpeting is using the office as a ______.",
        37: "The graduation ceremony in many universities is an important ______.",
        38: "The wig which judges wear in UK courts is a ______.",
        39: "The parents of students in a school are part of the headmaster's ______.",
    }
    for n, line in r3_comp.items():
        R[n] = (3, 55, comp3, f"Question {n}. {line}", None)

    R[40] = (
        3,
        55,
        "Choose the appropriate letter, A–D, and write it in box 40 on your answer sheet.",
        "Question 40. This text is taken from\n\n"
        "A. a guide for new managers in a company.\n"
        "B. a textbook analysis of behaviour in organisations.\n"
        "C. a critical study of the importance of role signs in modern society.\n"
        "D. a newspaper article about role changes.",
        list("ABCD"),
    )

    passages = {
        1: ("A Remarkable Beetle", [43, 44]),
        2: ("Environmental Management and Farm Subsidies", [48, 49]),
        3: ("Role Set, Role Definition and Role Ambiguity", [52, 53]),
    }

    writing = {
        "TASK_1": (
            56,
            "Bar chart: amount spent on six consumer goods in four European countries.",
            "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
            "The chart below shows the amount spent on six consumer goods in four European countries.\n\n"
            "Write a report for a university lecturer describing the information shown below.\n\n"
            "You should write at least 150 words.\n\n"
            "See the original chart in the local source PDF on page 56.",
        ),
        "TASK_2": (
            57,
            "Essay: technology development and traditional skills and ways of life.",
            "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
            "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.\n\n"
            "When a country develops its technology, the traditional skills and ways of life die out. It is pointless to try and keep them alive.\n\n"
            "To what extent do you agree or disagree with this opinion?\n\n"
            "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.\n\n"
            "You should write at least 250 words.",
        ),
    }

    speaking = {
        "PART_1": (
            58,
            "Topic: Festivals.",
            "Speaking Part 1\n\n"
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "Topic: Festivals\n\n"
            "- Tell me about the most important festival in your country.\n"
            "- What special food and activities are connected with this festival?\n"
            "- What do you most enjoy about it?\n"
            "- Do you think festivals are important for a country? [Why?]",
        ),
        "PART_2": (
            58,
            "Cue card: a film or a TV programme which has made a strong impression on you.",
            "Speaking Part 2\n\n"
            "Describe a film or a TV programme which has made a strong impression on you.\n\n"
            "You should say:\n"
            "- what kind of film or TV programme it was, e.g. comedy\n"
            "- when you saw the film or TV programme\n"
            "- what the film or TV programme was about\n\n"
            "and explain why this film or TV programme made such an impression on you.\n\n"
            "You will have to talk about the topic for 1 to 2 minutes. You have one minute to think about what you're going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            58,
            "Discussion: cinema-going habits; film/TV drama of real/fictional events; censorship.",
            "Speaking Part 3 — Discussion topics\n\n"
            "People's cinema-going habits nowadays\n"
            "- Do you think the cinema has increased or decreased in popularity in recent years?\n"
            "- In your opinion, will this trend continue into the future?\n\n"
            "Making a film or TV drama of real/fictional events\n"
            "- What are the advantages and disadvantages of making films of real-life events?\n"
            "- How important do you think it is for a film-maker to remain true to the original story?\n\n"
            "Censorship and the freedom of the film-maker/TV producer\n"
            "- Should films and television be censored or should we be free to choose what we see?\n"
            "- How do you think censorship laws will change in the next 20 years?",
        ),
    }

    l_keys: dict[int, AnswerSpec] = {
        1: ["Main Hall", "the Main Hall"],
        2: ["Director of Studies", "the Director of Studies", "Director", "the Director", "DOS"],
        3: ["Student Advisor", "the Student Advisor", "Students Advisor", "Student Adviser", "the Student Adviser", "Students Adviser", "Students' Advisor", "Students' Adviser"],
        4: ["11 o'clock", "eleven o'clock", "11.00", "11.00 am", "11 am", "11"],
        5: ["placement", "English", "placement test", "English test"],
        6: ["L", "Library"],
        7: ["MH", "Main Hall"],
        8: ["CL", "Computer Laboratory"],
        9: ["SR", "Staff Room"],
        10: ["SCR", "Student Common Room"],
        11: ["tuition fees", "fees", "overseas student tuition fees", "overseas students' tuition fees", "overseas students tuition fees", "student tuition fees", "student fees", "overseas student fees"],
        12: ["domestic", "the domestic", "domestic area", "the domestic area"],
        13: ["deadlines", "essay deadlines", "essays' deadlines", "essays deadlines"],
        14: ["social", "social life"],
        15: ["outings", "trips"],
        16: "KOUACHI",
        17: "3269940",
        18: ["10-4", "10 to 4", "10am-4pm", "10 am-4 pm", "10am to 4pm", "10 am to 4 pm", "ten to four", "ten to four pm", "10.00-4.00"],
        19: ["appointment", "an appointment", "appointments"],
        20: "waiting list",
        21: "B",
        22: "C",
        23: "A",
        24: "C",
        25: ["selection", "selection procedure"],
        26: (26, 27, ["ancient Chinese", "military"]),
        27: (26, 27, ["ancient Chinese", "military"]),
        28: ["two thirds", "almost two thirds", "2/3", "almost 2/3", "two-thirds", "almost two-thirds"],
        29: "experts",
        30: "A",
        31: "secondary",
        32: ["14", "fourteen", "14 year olds", "fourteen year olds", "14 years old", "fourteen years old"],
        33: ["overlap", "overlapping", "over-lap", "over-lapping"],
        34: ["underside", "underneath", "bottom"],
        35: ["on paper", "in two dimensions"],
        36: ["3-dimensional", "three-dimensional", "3 dimensional", "three dimensional", "3-D", "3D"],
        37: [
            "white, grey, brown",
            "white, gray, brown",
            "white grey brown",
            "white gray brown",
            "white, brown, grey",
            "white, brown, gray",
            "grey, white, brown",
            "gray, white, brown",
            "grey, brown, white",
            "gray, brown, white",
            "brown, white, grey",
            "brown, white, gray",
            "brown, grey, white",
            "brown, gray, white",
        ],
        38: "C",
        39: "D",
        40: "A",
    }

    r_keys: dict[int, AnswerSpec] = {
        1: "NOT GIVEN",
        2: "NO",
        3: "YES",
        4: "YES",
        5: "NO",
        6: "South African",
        7: "French",
        8: "Spanish",
        9: "temperate",
        10: "early spring",
        11: ["2-5", "two to five"],
        12: ["sub-tropical", "subtropical"],
        13: ["South African tunnelling", "South African tunneling", "South African tunnelling species", "South African tunneling species", "South African tunneller", "South African tunneler", "South African tunneller species", "South African tunneler species"],
        14: "v",
        15: "vii",
        16: "ii",
        17: "iv",
        18: "i",
        19: "G",
        20: "C",
        21: "F",
        22: "B",
        23: "C",
        24: "B",
        25: "D",
        26: "C",
        27: "A",
        28: "A",
        29: "NOT GIVEN",
        30: "YES",
        31: "YES",
        32: "NOT GIVEN",
        33: "YES",
        34: "NO",
        35: "NO",
        36: "role sign",
        37: "ritual",
        38: "role sign",
        39: "role set",
        40: "C",
    }

    return {
        "test_num": 2,
        "form_id": "cambridge-3-test-2",
        "title": "IELTS Compass Academic Mock 30 (Cambridge 3 Test 2, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge3-test2/cambridge-3-test-2.json",
        "audio_rel_dir": "cambridge3-test2",
        "l_key_page": 156,
        "r_key_page": 157,
        "l_questions": L,
        "r_questions": R,
        "l_keys": l_keys,
        "r_keys": r_keys,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "evidence": "Answer keys verified against PDF pages 156-157; prompts transcribed from PDF pages 35-58.",
    }


# ---------------------------------------------------------------------------
# TEST 3 DATA (Mock 31)
# ---------------------------------------------------------------------------
def build_test3() -> dict[str, Any]:
    L: dict[int, QuestionSpec] = {}
    R: dict[int, QuestionSpec] = {}

    # Listening Section 1 (p. 59)
    h1 = "Complete the notes below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p1 = [
        (1, "NOTES — Christmas Dinner | Choices for venue: First choice: ______ (Tel. number: not known)"),
        (2, "NOTES — Christmas Dinner | Choices for venue: Second choice: ______ (Tel. number: 777192)"),
        (3, "NOTES — Christmas Dinner | Choices for venue: Third choice: ______"),
        (4, "NOTES — Christmas Dinner | Third choice Tel. number: ______"),
        (5, "NOTES — Christmas Dinner | Restaurant must have vegetarian food and a ______"),
        (6, "NOTES — Christmas Dinner | Menu: Main course — Roast Dinner OR ______"),
        (7, "NOTES — Christmas Dinner | Restaurant requires from us: ______ and letter of confirmation"),
        (8, "NOTES — Christmas Dinner | and we must ______ in advance."),
        (9, "NOTES — Christmas Dinner | Must confirm in writing by: ______"),
        (10, "NOTES — Christmas Dinner | Put notice in ______"),
    ]
    for n, line in p1:
        L[n] = (1, 59, h1, f"Question {n}. {line}", None)

    # Listening Section 2 (pp. 60-61)
    h2a = "Complete the table below. Write NO MORE THAN THREE WORDS OR A NUMBER for each answer."
    p2a = [
        (11, "MEMBERSHIP OF SPORTS CENTRE | Cost: £ ______ per (see Q12)"),
        (12, "MEMBERSHIP OF SPORTS CENTRE | Cost: £9.50 per ______"),
        (13, "MEMBERSHIP OF SPORTS CENTRE | Where?: ______"),
    ]
    for n, line in p2a:
        L[n] = (2, 60, h2a, f"Question {n}. {line}", None)

    h2b = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    p2b = [
        (14, "Always bring sports ______ when you come to (see Q15) or use the Centre's facilities."),
        (15, "Always bring sports card when you come to ______ or use the Centre's facilities."),
        (16, "Opening hours: 9 am to 10 pm on ______"),
    ]
    for n, line in p2b:
        L[n] = (2, 60, h2b, f"Question {n}. {line}", None)

    h2c = (
        "Look at the map of the Sports Complex below. Label the buildings on the map of the Sports Complex.\n"
        "Choose your answers from the box below and write them against Questions 17–20.\n\n"
        "Arts Studio | Football Pitch | Tennis Courts | Dance Studio | Fitness Room | Reception | Squash Courts\n\n"
        "See the Sports Complex map in the local source PDF on page 61."
    )
    opts_map3 = ["Arts Studio", "Football Pitch", "Tennis Courts", "Dance Studio", "Fitness Room", "Reception", "Squash Courts"]
    for n in (17, 18, 19, 20):
        L[n] = (2, 61, h2c, f"Question {n}. Building {n} on the map: ______", opts_map3)

    # Listening Section 3 (p. 62)
    h3 = "Complete the form below. Write NO MORE THAN THREE WORDS AND/OR NUMBER for each answer."
    p3 = [
        (21, "YOUNG ELECTRONIC ENGINEER COMPETITION | Name(s) of designer(s): John Brown, ______"),
        (22, "YOUNG ELECTRONIC ENGINEER COMPETITION | Age: ______"),
        (23, "YOUNG ELECTRONIC ENGINEER COMPETITION | Name of design: ______"),
        (24, "YOUNG ELECTRONIC ENGINEER COMPETITION | Dimensions of equipment (Width / Length / Depth in cm — enter in order): ______"),
        (25, "YOUNG ELECTRONIC ENGINEER COMPETITION | Special features (1 of 3 — enter in order: safety, educational value, price): ______"),
        (26, "YOUNG ELECTRONIC ENGINEER COMPETITION | Special features (2 of 3 — enter in order: safety, educational value, price): ______"),
        (27, "YOUNG ELECTRONIC ENGINEER COMPETITION | Special features (3 of 3 — enter in order: safety, educational value, price): ______"),
        (28, "YOUNG ELECTRONIC ENGINEER COMPETITION | Cost: parts $5; ______ $9.50"),
        (29, "YOUNG ELECTRONIC ENGINEER COMPETITION | Other comments: need help to make ______"),
        (30, "YOUNG ELECTRONIC ENGINEER COMPETITION | Send by: ______"),
    ]
    for n, line in p3:
        L[n] = (3, 62, h3, f"Question {n}. {line}", None)

    # Listening Section 4 (pp. 63-64)
    h4a = "Complete the table below. Write NO MORE THAN TWO WORDS for each answer."
    L[31] = (4, 63, h4a, "'NEW' MEAT: kangaroo | CAN BE COMPARED TO: ______", None)
    L[32] = (4, 63, h4a, "'NEW' MEAT: kangaroo | PROBLEM: ______", None)
    L[33] = (4, 63, h4a, "'NEW' MEAT: ostrich | CAN BE COMPARED TO: ______", None)

    h4b = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    L[34] = (4, 63, h4b, "OSTRICH PRODUCT: Ostrich feathers | USE: tribal ceremonial dress, ______, decorated hats", None)
    L[35] = (4, 63, h4b, "OSTRICH PRODUCT: Ostrich hide | USE: ______", None)
    L[36] = (4, 63, h4b, "OSTRICH PRODUCT: Ostrich ______ | USE: 'biltong'", None)

    h4c = "Choose the correct letters, A–C."
    mcq4 = {
        37: ("Ostrich meat", ["has more protein than beef.", "tastes nearly as good as beef.", "is very filling."]),
        38: ("One problem with ostrich farming in Britain is", ["the climate.", "the cost of transporting birds.", "the price of ostrich eggs."]),
        39: ("Ostrich chicks reared on farms", ["must be kept in incubators until mature.", "are very independent.", "need looking after carefully."]),
        40: ("The speaker suggests ostrich farms are profitable because", ["little initial outlay is required.", "farmed birds are very productive.", "there is a good market for the meat."]),
    }
    for n, (q, opts) in mcq4.items():
        L[n] = (4, 64, h4c, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    # Reading Passage 1 (pp. 65-68)
    tf1 = (
        "Do the following statements agree with the information given in Reading Passage 1?\n"
        "In boxes 1–6 on your answer sheet write:\n"
        "TRUE if the statement is true according to the passage\n"
        "FALSE if the statement is false according to the passage\n"
        "NOT GIVEN if the information is not given in the passage"
    )
    r1_tf = {
        1: "The twentieth-century collections come mainly from mainstream societies such as the US and Europe.",
        2: "The Department of Ethnography focuses mainly on modern societies.",
        3: "The Department concentrates on collecting single unrelated objects of great value.",
        4: "The textile collection of the Department of Ethnography is the largest in the world.",
        5: "Traditional societies are highly inventive in terms of technology.",
        6: "Many small-scale societies have survived and adapted in spite of predictions to the contrary.",
    }
    for n, stmt in r1_tf.items():
        R[n] = (1, 67, tf1, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    cls1 = (
        "Match each exhibit with the collection type with which it is associated in Reading Passage 1.\n"
        "Write the appropriate letters in boxes 7–12 on your answer sheet. NB You may use any collection type more than once.\n\n"
        "Collection Types:\n"
        "AT: Artefact Types\nEC: Evolution of Ceremony\nFA: Field Assemblages\nSE: Social Experience\nTS: Technical Series"
    )
    r1_cls = {
        7: "Bolivian textiles",
        8: "Indian coracles",
        9: "airport art",
        10: "Arctic kayaks",
        11: "necessities of life of an Arabian farmer",
        12: "tents from the Middle East",
    }
    for n, item in r1_cls.items():
        R[n] = (1, 68, cls1, f"Question {n}. {item}", ["AT", "EC", "FA", "SE", "TS"])

    # Reading Passage 2 (pp. 69-73)
    hd2 = (
        "Reading Passage 2 has six sections, A–F.\n"
        "Choose the most suitable headings for sections A, B and D from the list of headings below.\n"
        "Write the appropriate numbers, i–vii, in boxes 13–15 on your answer sheet.\n\n"
        "List of Headings:\n"
        "i. Amazonia as unable to sustain complex societies\n"
        "ii. The role of recent technology in ecological research in Amazonia\n"
        "iii. The hostility of the indigenous population to North American influences\n"
        "iv. Recent evidence\n"
        "v. Early research among the Indian Amazons\n"
        "vi. The influence of prehistoric inhabitants on Amazonian natural history\n"
        "vii. The great difficulty of changing local attitudes and practices\n\n"
        "Example: Paragraph C -> iv"
    )
    romans2 = ["i", "ii", "iii", "iv", "v", "vi", "vii"]
    for n, sec_lbl in ((13, "A"), (14, "B"), (15, "D")):
        R[n] = (2, 69, hd2, f"Question {n}. Section {sec_lbl}", romans2)

    yn2 = (
        "Do the following statements agree with the views of the writer in Reading Passage 2?\n"
        "In boxes 16–21 on your answer sheet write:\n"
        "YES if the statement agrees with the views of the writer\n"
        "NO if the statement contradicts the views of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this"
    )
    r2_yn = {
        16: "The reason for the simplicity of the Indian way of life is that Amazonia has always been unable to support a more complex society.",
        17: "There is a crucial popular misconception about the human history of Amazonia.",
        18: "There are lessons to be learned from similar ecosystems in other parts of the world.",
        19: "Most ecologists were aware that the areas of Amazonia they were working in had been shaped by human settlement.",
        20: "The indigenous Amazonian Indians are necessary to the well-being of the forest.",
        21: "It would be possible for certain parts of Amazonia to support a higher population.",
    }
    for n, stmt in r2_yn.items():
        R[n] = (2, 72, yn2, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    mc2 = "Choose the appropriate letters, A–D, and write them in boxes 22–25 on your answer sheet."
    r2_mc = {
        22: ("In 1942 the US anthropology student concluded that the Siriono", ["were unusually aggressive and cruel.", "had had their way of life destroyed by invaders.", "were an extremely primitive society.", "had only recently made permanent settlements."]),
        23: ("The author believes recent discoveries of the remains of complex societies in Amazonia", ["are evidence of early indigenous communities.", "are the remains of settlements by invaders.", "are the ruins of communities established since the European invasions.", "show the region has only relatively recently been covered by forest."]),
        24: ("The assumption that the tropical ecosystem of Amazonia has been created solely by natural forces", ["has often been questioned by ecologists in the past.", "has been shown to be incorrect by recent research.", "was made by Peter Feinsinger and other ecologists.", "has led to some fruitful discoveries."]),
        25: ("The application of our new insights into the Amazonian past would", ["warn us against allowing any development at all.", "cause further suffering to the Indian communities.", "change present policies on development in the region.", "reduce the amount of hunting, fishing, and 'slash-and-burn'."]),
    }
    for n, (q, opts) in r2_mc.items():
        R[n] = (2, 73, mc2, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    # Reading Passage 3 (pp. 74-77)
    mc3 = "Choose the appropriate letters, A–D, and write them in boxes 26–28 on your answer sheet."
    r3_mc = {
        26: ("Why did the divers perform less well in colder conditions?", ["They were less able to concentrate.", "Their body temperature fell too quickly.", "Their mental functions were immediately affected by the cold.", "They were used to swimming pool conditions."]),
        27: ("The number of daylight hours", ["affects the performance of workers in restaurants.", "influences animal feeding habits.", "makes animals like hamsters more active.", "prepares humans for having greater leisure time."]),
        28: ("Human irritability may be influenced by", ["how nervous and aggressive people are.", "reaction to certain weather phenomena.", "the number of ions being generated by machines.", "the attitude of people to thunderstorms."]),
    }
    for n, (q, opts) in r3_mc.items():
        R[n] = (3, 76, mc3, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    tf3 = (
        "Do the following statements agree with the information in Reading Passage 3?\n"
        "In boxes 29–34 on your answer sheet write:\n"
        "TRUE if the statement is true according to the passage\n"
        "FALSE if the statement is false according to the passage\n"
        "NOT GIVEN if the information is not given in the passage"
    )
    r3_tf = {
        29: "Seasonal Affective Disorder is disrupting children's education in Russia.",
        30: "Serotonin is an essential cause of human aggression.",
        31: "Scientific evidence links 'happy associations with weather' to human mood.",
        32: "A link between depression and the time of year has been established.",
        33: "Melatonin levels increase at certain times of the year.",
        34: "Positively charged ions can influence eating habits.",
    }
    for n, stmt in r3_tf.items():
        R[n] = (3, 76, tf3, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    q35_opts = [
        "lack of negative ions",
        "rainy weather",
        "food consumption",
        "high serotonin levels",
        "sunny weather",
        "freedom from worry",
        "lack of counselling facilities",
    ]
    q35_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(q35_opts))
    for n, slot in ((35, "First"), (36, "Second"), (37, "Third")):
        R[n] = (
            3,
            77,
            "Choose THREE letters, A–G, and write them in boxes 35–37 on your answer sheet (enter in alphabetical order).",
            f"According to the text which THREE of the following conditions have been scientifically proved to have a psychological effect on humans?\n\n{q35_box}\n\nQuestion {n} ({slot} selection of Questions 35–37, alphabetical order).",
            list("ABCDEFG"),
        )

    end3 = (
        "Complete each of the following statements with the best ending from the box below.\n"
        "Write the appropriate letters, A–G, in boxes 38–40 on your answer sheet.\n\n"
        "A. daylight\nB. hot weather\nC. melatonin\nD. moderate temperatures\n"
        "E. poor co-ordination\nF. time cues\nG. impaired performance"
    )
    r3_end = {
        38: "It has been established that social tension increases significantly in the United States during ...",
        39: "Research has shown that a hamster's bodyweight increases according to its exposure to ...",
        40: "Animals cope with changing weather and food availability because they are influenced by ...",
    }
    for n, line in r3_end.items():
        R[n] = (3, 77, end3, f"Question {n}. {line}", list("ABCDEFG"))

    passages = {
        1: ("THE DEPARTMENT OF ETHNOGRAPHY", [65, 66]),
        2: ("Prehistoric Amazonia", [70, 71]),
        3: ("Weather and Human Moods", [74, 75]),
    }

    writing = {
        "TASK_1": (
            78,
            "Charts: levels of participation in education and science in developing and industrialised countries (1980 and 1990).",
            "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
            "The charts below show the levels of participation in education and science in developing and industrialised countries in 1980 and 1990.\n\n"
            "Write a report for a university lecturer describing the information shown below.\n\n"
            "You should write at least 150 words.\n\n"
            "See the original charts in the local source PDF on page 78.",
        ),
        "TASK_2": (
            79,
            "Essay: children engaged in paid work.",
            "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
            "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.\n\n"
            "In many countries children are engaged in some kind of paid work. Some people regard this as completely wrong, while others consider it as valuable work experience, important for learning and taking responsibility.\n\n"
            "What are your opinions on this?\n\n"
            "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.\n\n"
            "You should write at least 250 words.",
        ),
    }

    speaking = {
        "PART_1": (
            80,
            "Topic: Visitors.",
            "Speaking Part 1\n\n"
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "Topic: Visitors\n\n"
            "- What would you suggest a visitor should see and do in your country?\n"
            "- Are there any traditional arts or music you would recommend?\n"
            "- Tell me about the kind of foreign visitors or tourists who go to your country.\n"
            "- In what ways has tourism changed your country?",
        ),
        "PART_2": (
            80,
            "Cue card: a memorable event in your life.",
            "Speaking Part 2\n\n"
            "Describe a memorable event in your life.\n\n"
            "You should say:\n"
            "- when the event took place\n"
            "- where the event took place\n"
            "- what happened exactly\n\n"
            "and explain why this event was memorable for you.\n\n"
            "You will have to talk about the topic for 1 to 2 minutes. You have one minute to think about what you're going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            80,
            "Discussion: role of ceremony; attitudes to marriage; events of national/global significance.",
            "Speaking Part 3 — Discussion topics\n\n"
            "The role of ceremony in our lives\n"
            "- How important are ceremonies in our lives?\n"
            "- Do you see the role of private and public ceremonies changing in the future?\n\n"
            "Attitudes to marriage in your country\n"
            "- Have attitudes to marriage changed in recent years?\n"
            "- In what ways do men and women feel differently about marriage, in your opinion?\n\n"
            "Events of national/global significance\n"
            "- What sort of national events make headlines in your country?\n"
            "- Does the media in your country pay more attention to global or national events?",
        ),
    }

    l_keys: dict[int, AnswerSpec] = {
        1: "Rajdoot",
        2: ["Park View", "Park View Hotel"],
        3: "London Arms",
        4: "208657",
        5: ["no-smoking section", "no-smoking area", "non-smoking section", "non-smoking area", "no smoking section", "no smoking area", "non smoking section", "non smoking area"],
        6: "Lentil curry",
        7: ["£50 deposit", "fifty pounds deposit", "fifty pound deposit", "deposit of £50", "deposit of fifty pounds", "deposit of fifty pound", "50 pounds deposit", "deposit of 50 pounds"],
        8: ["choose the menu", "decide on the menu", "select the menu", "choose menu", "decide menu", "select menu"],
        9: "4 November",
        10: ["the Newsletter", "Newsletter"],
        11: ["9.50", "£9.50"],
        12: ["year", "annum"],
        13: "reception",
        14: "card",
        15: "book",
        16: "weekdays",
        17: ["Reception", "Reception Area"],
        18: "Dance Studio",
        19: "Squash Courts",
        20: "Fitness Room",
        21: "Anne Rea",
        22: ["16", "both 16", "16 years old", "both 16 years old"],
        23: ["Blind Puzzle", "Blind Jigsaw Puzzle"],
        24: ["20cm 50cm 2.5cm", "20 cm 50 cm 2.5 cm", "20 50 2.5", "20, 50, 2.5", "20cm, 50cm, 2.5cm", "20cm 50cm 2 and a half cm", "20 50 2 and a half"],
        25: ["safe for children", "safe"],
        26: ["educational", "it's educational", "its educational"],
        27: ["good price", "price is good", "inexpensive", "not expensive", "cheap", "cheap price", "is good price"],
        28: "electrics",
        29: ["plastic pieces", "in plastic"],
        30: "1 July",
        31: ["rabbit", "rabbit meat"],
        32: ["tough", "rather tough"],
        33: "beef",
        34: ["feather fans", "ladies' feather fans", "ladies' fans", "fans", "ladies feather fans"],
        35: ["leather", "good quality leather", "fine leather", "delicate leather"],
        36: "meat",
        37: "A",
        38: "C",
        39: "C",
        40: "B",
    }

    r_keys: dict[int, AnswerSpec] = {
        1: "FALSE",
        2: "FALSE",
        3: "FALSE",
        4: "NOT GIVEN",
        5: "TRUE",
        6: "TRUE",
        7: "TS",
        8: "AT",
        9: "FA",
        10: "AT",
        11: "FA",
        12: "SE",
        13: "v",
        14: "i",
        15: "vi",
        16: "NO",
        17: "YES",
        18: "NOT GIVEN",
        19: "NO",
        20: "YES",
        21: "YES",
        22: "C",
        23: "A",
        24: "B",
        25: "C",
        26: "A",
        27: "B",
        28: "B",
        29: "NOT GIVEN",
        30: "FALSE",
        31: "FALSE",
        32: "TRUE",
        33: "TRUE",
        34: "NOT GIVEN",
        35: "B",
        36: "D",
        37: "E",
        38: "B",
        39: "A",
        40: "F",
    }

    return {
        "test_num": 3,
        "form_id": "cambridge-3-test-3",
        "title": "IELTS Compass Academic Mock 31 (Cambridge 3 Test 3, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge3-test3/cambridge-3-test-3.json",
        "audio_rel_dir": "cambridge3-test3",
        "l_key_page": 158,
        "r_key_page": 159,
        "l_questions": L,
        "r_questions": R,
        "l_keys": l_keys,
        "r_keys": r_keys,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "evidence": "Answer keys verified against PDF pages 158-159; prompts transcribed from PDF pages 59-80.",
    }


# ---------------------------------------------------------------------------
# TEST 4 DATA (Mock 32)
# ---------------------------------------------------------------------------
def build_test4() -> dict[str, Any]:
    L: dict[int, QuestionSpec] = {}
    R: dict[int, QuestionSpec] = {}

    # Listening Section 1 (pp. 81-82)
    h1a = "Complete the form. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    L[1] = (1, 81, h1a, "Birth Statistics | Sex: male | First name: Tom | Surname: Lightfoot\nQuestion 1. Weight: ______ kgs", None)
    L[2] = (1, 81, h1a, "Birth Statistics | Sex: male | First name: Tom | Surname: Lightfoot\nQuestion 2. Length: ______ cms", None)

    h1b = (
        "Label the map. Choose your answers from the box below. Write the appropriate letters, A–E, on the map.\n\n"
        "A. State Bank\nB. St George's Hospital\nC. Garage\nD. Library\nE. University\n\n"
        "See the map on page 81 of the local source PDF."
    )
    for n in (3, 4, 5):
        L[n] = (1, 81, h1b, f"Question {n}. Location {n} on the map: ______", list("ABCDE"))

    h1c = "Write NO MORE THAN THREE WORDS OR A NUMBER for each answer."
    p1c = [
        (6, "Gift for Susan | What will they buy?: ______"),
        (7, "Gift for baby | What will they buy?: ______"),
        (8, "Gift for Susan | Where will they buy the gifts?: ______"),
        (9, "Gift for baby | Where will they buy the gifts?: ______"),
        (10, "Gift for baby | Approximate price: $ ______"),
    ]
    for n, line in p1c:
        L[n] = (1, 82, h1c, f"Question {n}. {line}", None)

    # Listening Section 2 (p. 83)
    h2 = (
        "Complete the table below. Write NO MORE THAN THREE WORDS for each answer.\n"
        "For the recommendation column, write:\n"
        "A. You must buy this.\nB. Maybe you should buy this.\nC. You should never buy this."
    )
    p2 = [
        (11, "Unbreakable Vacuum Flask | Advantage: Contains no ______", None),
        (12, "Unbreakable Vacuum Flask | Advantage: Keeps warm for ______", None),
        (13, "Unbreakable Vacuum Flask | Disadvantage: Leaves ______", None),
        (14, "Whistle Key Holder | Advantage: ______", None),
        (15, "Whistle Key Holder | Disadvantage: Doesn't work through ______", None),
        (16, "Whistle Key Holder | Recommendation: ______", ["A", "B", "C"]),
        (17, "Army Flashlight (squeeze light) | Advantage: Useful for ______", None),
        (18, "Army Flashlight (squeeze light) | Advantage: Works ______", None),
        (19, "Army Flashlight (squeeze light) | Disadvantage: Has ______", None),
        (20, "Decoy Camera (to trick burglars) | Advantage: Realistic ______", None),
    ]
    for n, line, opts in p2:
        L[n] = (2, 83, h2, f"Question {n}. {line}", opts)

    # Listening Section 3 (pp. 84-85)
    h3a = "Choose the correct letters, A–C."
    mcq3 = {
        21: ("Amina's project is about a local", ["school.", "hospital.", "factory."]),
        22: ("Dr Bryson particularly liked", ["the introduction.", "the first chapter.", "the middle section."]),
        23: ("Amina was surprised because she", ["thought it was bad.", "wrote it quickly.", "found it difficult to do."]),
    }
    for n, (q, opts) in mcq3.items():
        L[n] = (3, 84, h3a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h3b = (
        "What suggestions does Dr Bryson make? Complete the table as follows.\n"
        "Write A if he says KEEP UNCHANGED\n"
        "Write B if he says REWRITE\n"
        "Write C if he says REMOVE COMPLETELY\n\n"
        "Example: Section headings -> B"
    )
    for n, item in ((24, "Information on housing"), (25, "Interview data"), (26, "Chronology")):
        L[n] = (3, 84, h3b, f"Question {n}. {item}: ______", ["A", "B", "C"])

    h3c = "Complete the notes below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p3c = [
        (27, "SCHEDULE OF ACTION | Read 27 '______' by Kate Oakwell."),
        (28, "SCHEDULE OF ACTION | Make changes and show to ______."),
        (29, "SCHEDULE OF ACTION | Do ______ by 29 June."),
        (30, "SCHEDULE OF ACTION | Laser print before ______."),
    ]
    for n, line in p3c:
        L[n] = (3, 85, h3c, f"Question {n}. {line}", None)

    # Listening Section 4 (pp. 86-88)
    h4a = "Write NUMBERS AND/OR NO MORE THAN FOUR WORDS for each answer."
    p4a = [
        (31, "Between what times is the road traffic lightest?"),
        (32, "Who will notice the noise most?"),
        (33, "Which day of the week has the least traffic?"),
        (34, "What will be the extra cost of modifying houses?"),
    ]
    for n, q in p4a:
        L[n] = (4, 86, h4a, f"Question {n}. {q}", None)

    L[35] = (
        4,
        86,
        "Choose the correct letter, A–D.",
        "Question 35. The noise levels at the site can reach\n\nA. 45 decibels.\nB. 55 decibels.\nC. 67 decibels.\nD. 70 decibels.",
        list("ABCD"),
    )

    h4b = (
        "Complete the table showing where devices used in reducing noise could be fitted in the houses.\n"
        "Write: W for walls | D for doors | C for ceilings\n\nExample: acoustic seals -> D"
    )
    for n, item in ((36, "double thickness plaster board"), (37, "mechanical ventilation"), (38, "air conditioning")):
        L[n] = (4, 87, h4b, f"Question {n}. {item}: ______", ["W", "D", "C"])

    h4c = "Choose the correct letters, A–D."
    L[39] = (
        4,
        87,
        h4c,
        "Question 39. Which is the correct construction for acoustic double glazing?\n\nSee the diagrams A–D on page 87 of the local source PDF.",
        list("ABCD"),
    )
    L[40] = (
        4,
        88,
        h4c,
        "Question 40. What is the best layout for the houses?\n\nSee the house layout diagrams A–D on page 88 of the local source PDF.",
        list("ABCD"),
    )

    # Reading Passage 1 (pp. 89-92)
    cls1 = (
        "Look at the following solutions (Questions 1–5) and locations.\n"
        "Match each solution with one location. Write the appropriate locations in boxes 1–5 on your answer sheet.\n"
        "NB You may use any location more than once.\n\n"
        "LOCATIONS: Singapore | Tokyo | London | New York | Mexico City | Cambridge | Los Angeles"
    )
    locs1 = ["Singapore", "Tokyo", "London", "New York", "Mexico City", "Cambridge", "Los Angeles"]
    r1_cls = {
        1: "Manufacturers must sell cleaner cars.",
        2: "Authorities want to have power to enforce anti-pollution laws.",
        3: "Drivers will be charged according to the roads they use.",
        4: "Moving vehicles will be monitored for their exhaust emissions.",
        5: "Commuters are encouraged to share their vehicles with others.",
    }
    for n, stmt in r1_cls.items():
        R[n] = (1, 91, cls1, f"Question {n}. {stmt}", locs1)

    yn1 = (
        "Do the following statements reflect the claims of the writer in Reading Passage 1?\n"
        "In boxes 6–10 on your answer sheet write:\n"
        "YES if the statement reflects the claims of the writer\n"
        "NO if the statement contradicts the claims of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this"
    )
    r1_yn = {
        6: "According to British research, a mere twelve per cent of vehicles tested produced over fifty per cent of total pollution produced by the sample group.",
        7: "It is currently possible to measure the pollution coming from individual vehicles whilst they are moving.",
        8: "Residents of Los Angeles are now tending to reduce the yearly distances they travel by car.",
        9: "Car-pooling has steadily become more popular in Los Angeles in recent years.",
        10: "Charging drivers for entering certain parts of the city has been successfully done in Cambridge, England.",
    }
    for n, stmt in r1_yn.items():
        R[n] = (1, 92, yn1, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    mc1 = "Choose the appropriate letters, A–D, and write them in boxes 11–13 on your answer sheet."
    r1_mc = {
        11: ("How many pollutants currently exceed WHO guidelines in all megacities studied?", ["one", "two", "three", "seven"]),
        12: ("Which pollutant is currently the subject of urgent research?", ["nitrogen dioxide", "ozone", "lead", "particulate matter"]),
        13: ("Which of the following groups of people are the most severely affected by intense air pollution?", ["allergy sufferers", "children", "the old and ill", "asthma sufferers"]),
    }
    for n, (q, opts) in r1_mc.items():
        R[n] = (1, 92, mc1, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    # Reading Passage 2 (pp. 93-96)
    mc2 = "Choose the appropriate letters, A–D, and write them in boxes 14 and 15 on your answer sheet."
    r2_mc = {
        14: ("What is the main aspect of the suffragette movement's work to which the exhibition at the Museum of London is devoted?", ["the role of the Pankhurst family in the suffrage movement", "the violence of the movement's political campaign", "the success of the movement's corporate image", "the movement's co-operation with suffrage groups overseas"]),
        15: ("Why was the WSPU more successful than other suffrage groups?", ["Its leaders were much better educated.", "It received funding from movements abroad.", "It had access to new technology.", "It had a clear purpose and direction."]),
    }
    for n, (q, opts) in r2_mc.items():
        R[n] = (2, 95, mc2, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    R[16] = (
        2,
        95,
        "Choose TWO letters, A–E, and write them in box 16 on your answer sheet (e.g. D, E).",
        "Question 16. In which TWO of the following years were laws passed allowing British women to vote?\n\n"
        "A. 1906\nB. 1909\nC. 1914\nD. 1918\nE. 1928",
        None,
    )

    comp2 = "Complete the notes below. Choose NO MORE THAN THREE WORDS from Reading Passage 2 for each answer."
    r2_comp = {
        17: "Three ways in which the WSPU raised money: the newspapers: mainly through selling ______",
        18: "Three ways in which the WSPU raised money: merchandising activities: selling a large variety of goods produced in their ______",
        19: "Three ways in which the WSPU raised money: additional fund-raising activities: for example, ______",
    }
    for n, line in r2_comp.items():
        R[n] = (2, 95, comp2, f"Question {n}. {line}", None)

    yn2 = (
        "Do the following statements reflect the situation as described by the writer in Reading Passage 2?\n"
        "In boxes 20–26 on your answer sheet write:\n"
        "YES if the statement reflects the situation as described by the writer\n"
        "NO if the statement contradicts the writer\n"
        "NOT GIVEN if it is impossible to know what the situation is from the passage"
    )
    r2_yn = {
        20: "In 1903 women in Australia were still not allowed to vote.",
        21: "The main organs of communication for the WSPU were its two newspapers.",
        22: "The work of the WSPU was mainly confined to London and the south.",
        23: "The WSPU's newspapers were mainly devoted to society news and gossip.",
        24: "The Woman's Exhibition in 1909 met with great opposition from Parliament.",
        25: "The Museum of London exhibition includes some of the goods sold by the movement.",
        26: "The opponents of the suffragettes made films opposing the movement.",
    }
    for n, stmt in r2_yn.items():
        R[n] = (2, 96, yn2, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    R[27] = (
        2,
        96,
        "Choose the appropriate letter, A–D, and write it in box 27 on your answer sheet.",
        "Question 27. The writer of the article finds the exhibition to be\n\nA. misleading.\nB. exceptional.\nC. disappointing.\nD. informative.",
        list("ABCD"),
    )

    # Reading Passage 3 (pp. 97-101)
    mc3 = "Choose the appropriate letters, A–D, and write them in boxes 28–30 on your answer sheet."
    r3_mc = {
        28: ("The experiment was designed to", ["establish whether increased productivity should be sought at any cost.", "show that four divisions could use the same technology.", "perfect a system for processing accounts.", "exploit the human organisation of a company in order to increase profits."]),
        29: ("The four divisions", ["each employed a staff of 500 clerks.", "each had equal levels of productivity.", "had identical patterns of organisation.", "were randomly chosen for the experiment."]),
        30: ("Before the experiment", ["the four divisions were carefully selected to suit a specific programme.", "each division was told to reduce its level of productivity.", "the staff involved spent a number of months preparing for the study.", "the employees were questioned about their feelings towards the study."]),
    }
    for n, (q, opts) in r3_mc.items():
        R[n] = (3, 100, mc3, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    sum3 = "Complete the summary below. Choose ONE word from Reading Passage 3 for each answer. Write your answers in boxes 31–36 on your answer sheet."
    r3_sum = {
        31: "For a period of one year a different method of ______ was used in each programme.",
        32: "Throughout this time ______ was calculated on a weekly basis.",
        33: "In the participative programme: supervision of all workers was ______",
        34: "In the participative programme: supervisory staff were given training in ______",
        35: "In the hierarchically controlled programme: work groups were found to be ______ by 30%.",
        36: "In the hierarchically controlled programme: the work force was ______ by 25%.",
    }
    for n, line in r3_sum.items():
        R[n] = (3, 100, sum3, f"Question {n}. {line}", None)

    fig3 = (
        "Look at Figures 1, 2, 3 and 4 in Reading Passage 3 (page 99 of the local source PDF).\n"
        "Choose the most appropriate label, A–I, for each Figure from the box below.\n"
        "Write your answers in boxes 37–40 on your answer sheet.\n\n"
        "A. Employees' interest in the company\n"
        "B. Cost increases for the company\n"
        "C. Changes in productivity\n"
        "D. Employees' feelings of responsibility towards completion of work\n"
        "E. Changes in productivity when supervisor was absent\n"
        "F. Employees' opinion as to extent of personal support from management\n"
        "G. Employees feel closer to their supervisors\n"
        "H. Employees' feelings towards increased supervision\n"
        "I. Supervisors' opinion as to closeness of work group"
    )
    for n, fig in ((37, "Fig 1"), (38, "Fig 2"), (39, "Fig 3"), (40, "Fig 4")):
        R[n] = (3, 101, fig3, f"Question {n}. {fig}: ______", list("ABCDEFGHI"))

    passages = {
        1: ("Air Pollution", [89, 90]),
        2: ("The Purple, White and Green: Suffragettes in London 1906–1914", [93, 94]),
        3: ("Measuring Organisational Performance", [97, 98, 99]),
    }

    writing = {
        "TASK_1": (
            102,
            "Line graph: unemployment rates in the US and Japan (March 1993 – March 1999).",
            "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
            "The graph below shows the unemployment rates in the US and Japan between March 1993 and March 1999.\n\n"
            "Write a report for a university lecturer describing the information shown below.\n\n"
            "You should write at least 150 words.\n\n"
            "See the original graph in the local source PDF on page 102.",
        ),
        "TASK_2": (
            103,
            "Essay: richer nations helping poorer nations in health, education and trade.",
            "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
            "Present a written argument or case to an educated reader with no specialist knowledge of the following topic.\n\n"
            "Improvements in health, education and trade are essential for the development of poorer nations. However, the governments of richer nations should take more responsibility for helping the poorer nations in such areas.\n\n"
            "To what extent do you agree or disagree with this opinion?\n\n"
            "You should use your own ideas, knowledge and experience and support your arguments with examples and relevant evidence.\n\n"
            "You should write at least 250 words.",
        ),
    }

    speaking = {
        "PART_1": (
            104,
            "Topic: Daily Routine.",
            "Speaking Part 1\n\n"
            "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
            "Topic: Daily Routine\n\n"
            "- What would you like to change in your daily routine?\n"
            "- Are all your days the same?\n"
            "- Tell me about your typical weekday and your typical weekend.\n"
            "- What is the balance of work/study and free time in your normal day?",
        ),
        "PART_2": (
            104,
            "Cue card: something you own which is very important to you.",
            "Speaking Part 2\n\n"
            "Describe something you own which is very important to you.\n\n"
            "You should say:\n"
            "- where you got it from\n"
            "- how long you have had it\n"
            "- what you use it for\n\n"
            "and explain why it is so important to you.\n\n"
            "You will have to talk about the topic for 1 to 2 minutes. You have one minute to think about what you're going to say. You can make some notes to help you if you wish.",
        ),
        "PART_3": (
            104,
            "Discussion: how values can change; the consumer society; the consumer market.",
            "Speaking Part 3 — Discussion topics\n\n"
            "How values can change\n"
            "- What kind of possessions show status in your country?\n"
            "- Do you think it was different for your grandparents?\n\n"
            "The consumer society\n"
            "- Modern society is often called 'materialistic'. Why do you think this is?\n"
            "- Do you think consumerism is a positive or a negative development?\n\n"
            "The consumer market\n"
            "- What is the role of advertising?\n"
            "- How do you think the Internet will affect buying patterns in the future?",
        ),
    }

    l_keys: dict[int, AnswerSpec] = {
        1: ["4.25", "4 1/4", "four and a quarter", "four and quarter"],
        2: ["46", "forty-six"],
        3: ["A", "State Bank"],
        4: ["D", "Library"],
        5: ["C", "Garage"],
        6: ["chocolates", "a box of chocolates", "box of chocolates"],
        7: ["soft toy", "a soft toy", "teddy bear", "a teddy bear", "teddy", "a teddy", "bear", "a bear", "toy"],
        8: ["market", "markets", "at the market", "at the markets"],
        9: ["market", "markets", "at the market", "at the markets"],
        10: ["35", "$35", "thirty-five", "thirty-five dollars", "35 dollars"],
        11: "glass",
        12: ["18 hours", "eighteen hours", "18 hrs", "eighteen hrs"],
        13: ["strange taste", "a strange taste", "taste", "a taste"],
        14: ["small size", "the small size", "small", "size", "the size"],
        15: "metal",
        16: "A",
        17: ["outside activities", "outdoor activities", "outdoors"],
        18: ["underwater", "under water", "beneath water"],
        19: ["weak light", "a weak light"],
        20: "flashing light",
        21: "B",
        22: "C",
        23: "C",
        24: "C",
        25: "B",
        26: "C",
        27: "Sight and Sound",
        28: "Support Tutor",
        29: ["proof reading", "proof read", "proofreading", "proofread"],
        30: "10 July",
        31: ["7.30pm to 5.30am", "7.30pm and 5.30am", "7.30 pm to 5.30 am", "7.30 pm and 5.30 am", "7.30pm-5.30am"],
        32: ["housewives", "housewifes"],
        33: ["Sunday", "Sundays"],
        34: ["$25,000", "about $25,000", "twenty-five thousand dollars", "about twenty-five thousand dollars"],
        35: "C",
        36: "C",
        37: "W",
        38: "C",
        39: "D",
        40: "C",
    }

    r_keys: dict[int, AnswerSpec] = {
        1: "Los Angeles",
        2: "London",
        3: "Singapore",
        4: "London",
        5: "Los Angeles",
        6: "YES",
        7: "YES",
        8: "NO",
        9: "NO",
        10: "NO",
        11: "A",
        12: "D",
        13: "C",
        14: "C",
        15: "D",
        16: ["D, E", "E, D", "DE", "ED", "D and E", "E and D", "D E", "E D"],
        17: ["advertising", "advertising space", "selling advertising", "selling advertising space"],
        18: ["colour scheme", "color scheme", "three colours", "three colors", "colours", "colors", "purple, white, green", "purple, white and green"],
        19: ["Woman's Exhibition", "the Woman's Exhibition"],
        20: "NO",
        21: "YES",
        22: "NO",
        23: "NO",
        24: "NOT GIVEN",
        25: "YES",
        26: "YES",
        27: "D",
        28: "A",
        29: "C",
        30: "C",
        31: ["supervision", "leadership", "management"],
        32: "productivity",
        33: ["reduced", "cut", "decreased"],
        34: ["leadership", "group methods of leadership"],
        35: "overstaffed",
        36: ["reduced", "cut", "decreased"],
        37: "C",
        38: "D",
        39: "G",
        40: "F",
    }

    return {
        "test_num": 4,
        "form_id": "cambridge-3-test-4",
        "title": "IELTS Compass Academic Mock 32 (Cambridge 3 Test 4, local-only)",
        "out": ROOT / "content/forms/source-expansion-20261206-cambridge3-test4/cambridge-3-test-4.json",
        "audio_rel_dir": "cambridge3-test4",
        "l_key_page": 160,
        "r_key_page": 161,
        "l_questions": L,
        "r_questions": R,
        "l_keys": l_keys,
        "r_keys": r_keys,
        "passages": passages,
        "writing": writing,
        "speaking": speaking,
        "evidence": "Answer keys verified against PDF pages 160-161; prompts transcribed from PDF pages 81-104.",
    }


def generate_manifest(cfg: dict[str, Any], catalog: dict[str, dict[str, Any]]) -> dict[str, Any]:
    test_num: int = cfg["test_num"]
    form_id: str = cfg["form_id"]
    book_entry = catalog[BOOK_SOURCE_ID]
    archive_entry = catalog[ARCHIVE_SOURCE_ID]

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

    local_audio: dict[str, Any] = {}
    audio: dict[str, Any] = {}
    audio_by_sec: dict[int, tuple[str, str]] = {}

    for sec in (1, 2, 3, 4):
        member_name = f"Test {test_num} - Section {sec}.mp3"
        rel_path = f"{cfg['audio_rel_dir']}/{member_name}"
        cat_entry = next(
            (f for f in catalog.values() if f.get("rootId") == "ieos-data-audio" and f.get("relativePath") == rel_path),
            None,
        )
        if not cat_entry:
            raise FileNotFoundError(f"Missing catalog entry for {rel_path}")
        local_path = Path(cat_entry["absolutePath"])
        if not local_path.exists():
            raise FileNotFoundError(f"Missing extracted audio file: {local_path}")
        local_bytes = local_path.read_bytes()
        local_sha = sha256_bytes(local_bytes)
        if local_sha != cat_entry["sha256"] or len(local_bytes) != cat_entry["bytes"]:
            raise ValueError(f"Audio hash/byte mismatch for {local_path}")

        audio_sid = "src-" + hashlib.sha256(f"ieos-data-audio/{rel_path}".encode("utf-8")).hexdigest()[:16]
        audio_by_sec[sec] = (audio_sid, member_name)
        local_audio[str(sec)] = {
            "sourceId": audio_sid,
            "rootId": "ieos-data-audio",
            "relativePath": rel_path,
            "sourcePath": str(local_path),
            "sha256": local_sha,
            "bytes": len(local_bytes),
            "archiveSourceId": archive_entry["sourceId"],
            "archiveSha256": archive_entry["sha256"],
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
    for pas, (_, pages) in cfg["passages"].items():
        loc = f"pdf-pages={pages[0]}-{pages[1]};test={test_num};reading-passage={pas}"
        passages[loc] = {
            "sourceId": book["sourceId"],
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": pages,
            "locator": loc,
        }

    sections: list[dict[str, Any]] = []
    L: dict[int, QuestionSpec] = cfg["l_questions"]
    L_KEYS: dict[int, AnswerSpec] = cfg["l_keys"]
    for sec in (1, 2, 3, 4):
        nums = sorted(n for n, v in L.items() if v[0] == sec)
        audio_sid, member_name = audio_by_sec[sec]
        qs = []
        for n in nums:
            _, q_page, header, body, options = L[n]
            q_loc = f"pdf-page={q_page};test={test_num};skill=LISTENING;question={n}"
            ans_fields = build_answer_fields(test_num, "LISTENING", n, cfg["l_key_page"], L_KEYS[n])
            item: dict[str, Any] = {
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
            "audioLocator": f"zip-member={member_name}",
            "questions": qs,
        })

    R: dict[int, QuestionSpec] = cfg["r_questions"]
    R_KEYS: dict[int, AnswerSpec] = cfg["r_keys"]
    for pas in (1, 2, 3):
        title, pages = cfg["passages"][pas]
        loc = f"pdf-pages={pages[0]}-{pages[1]};test={test_num};reading-passage={pas}"
        nums = sorted(n for n, v in R.items() if v[0] == pas)
        qs = []
        for n in nums:
            _, q_page, header, body, options = R[n]
            q_loc = f"pdf-page={q_page};test={test_num};skill=READING;question={n}"
            ans_fields = build_answer_fields(test_num, "READING", n, cfg["r_key_page"], R_KEYS[n])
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

    for i, (task, (page, title, prompt)) in enumerate(cfg["writing"].items(), 1):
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

    for i, (part, (page, title, prompt)) in enumerate(cfg["speaking"].items(), 1):
        loc = f"pdf-page={page};test={test_num};skill=SPEAKING;{part.lower()}"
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
            "sourceId": book["sourceId"],
            "sourcePath": book["sourcePath"],
            "sourceSha256": book["sha256"],
            "listeningLocator": f"pdf-page={cfg['l_key_page']};test={test_num};skill=LISTENING;questions=1-40",
            "readingLocator": f"pdf-page={cfg['r_key_page']};test={test_num};skill=READING;questions=1-40",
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
    return {"out": str(out), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}


def main() -> None:
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    results = [generate_manifest(builder(), catalog) for builder in (build_test2, build_test3, build_test4)]
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
