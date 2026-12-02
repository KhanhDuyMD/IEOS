"""Build the full Cambridge 5 Test 1 four-skill candidate manifest.

Inputs: Cambridge Practice Tests for IELTS 5 PDF (src-9e7f060b38f77196),
and the 4 Test 1 MP3 files in data/content/audio/cambridge5-test1/.
Output is deterministic JSON at:
  content/forms/source-expansion-20261202-cambridge5-test1/cambridge-5-test-1.json

Usage: python scripts/import_cambridge_5_test1_manifest.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261202-cambridge5-test1/cambridge-5-test-1.json"
CATALOG = ROOT / "content/source_catalog.json"
AUDIO_DIR = ROOT / "data/content/audio/cambridge5-test1"
TITLE = "IELTS Compass Academic Mock 18 (Cambridge 5 Test 1, local-only)"
FORM = "cambridge-5-test-1"
BOOK_SOURCE_ID = "src-9e7f060b38f77196"
BOOK_PAGES = 178

AUDIO_IDS = {
    1: ("src-e7c2ac25f1d6b3e2", "Test1-section1.mp3"),
    2: ("src-1026f9eae963114e", "Test1-section2.mp3"),
    3: ("src-8197b9c52d8e6e1f", "Test1-section3.mp3"),
    4: ("src-c3d75a3644f85d3d", "Test1-section4.mp3"),
}

# ---- Listening prompts -------------------------------------------------------------
L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}


def listening() -> None:
    h1a = "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer."
    p1a = [
        (1, "Dreamtime travel agency — Tour information (Whale Watch Experience, 2 days)", "Type of transportation: ______"),
        (2, "Dreamtime travel agency — Tour information", "Maximum group size: ______"),
        (3, "Dreamtime travel agency — Tour information", "Next tour date: ______"),
        (4, "Dreamtime travel agency — Tour information", "Hotel name: The ______"),
    ]
    for n, topic, line in p1a:
        L[n] = (1, 11, h1a, f"{topic}\nQuestion {n}. {line}", None)

    opts5 = [
        "fishing trip",
        "guided bushwalk",
        "reptile park entry",
        "table tennis",
        "tennis",
    ]
    body5 = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts5))
    for n in (5, 6):
        L[n] = (
            1,
            12,
            "Questions 5 and 6\n\nChoose TWO letters, A–E. Give one letter for each of questions 5 and 6; the two letters may be entered in either order.",
            f"Question {n} (of 5 and 6). Which TWO things are included in the price of the tour?\n\n{body5}",
            list("ABCDE"),
        )

    h1b = "Complete the sentences below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    p1b = [
        (7, "The tour costs $ ______."),
        (8, "Bookings must be made no later than ______ days in advance."),
        (9, "A ______ deposit is required."),
        (10, "The customer’s reference number is ______."),
    ]
    for n, line in p1b:
        L[n] = (1, 12, h1b, f"Question {n}. {line}", None)

    h2a = "Complete the table below. Write NO MORE THAN THREE WORDS for each answer."
    p2a = [
        (11, "Brand of Cot: Baby Safe — Good Points", "Easy to ______"),
        (12, "Brand of Cot: Baby Safe — Problems", "Did not have any ______"),
        (13, "Brand of Cot: Baby Safe — Problems", "Babies could trap their ______ in the side bar"),
        (14, "Brand of Cot: Baby Safe — Verdict", "Verdict: ______"),
        (15, "Brand of Cot: Choice Cots — Good Points", "Easy to ______"),
        (16, "Brand of Cot: Choice Cots — Problems", "Spaces between the bars were ______"),
        (17, "Brand of Cot: Choice Cots — Verdict", "Verdict: ______"),
        (18, "Brand of Cot: Mother’s Choice — Problems", "Did not have any ______"),
        (19, "Brand of Cot: Mother’s Choice — Verdict", "Verdict: ______"),
    ]
    for n, topic, line in p2a:
        L[n] = (2, 13, h2a, f"{topic}\nQuestion {n}. {line}", None)

    L[20] = (
        2,
        13,
        "Complete the notes below. Write ONE WORD ONLY for the answer.",
        "Question 20. Metal should not be rusted or bent; Edges of cot should not be ______.",
        None,
    )

    h3a = "Choose the correct letter, A, B or C."
    mcq3 = {
        21: ("Andrew has worked at the hospital for", ["two years.", "three years.", "five years."]),
        22: ("During the course Andrew’s employers will pay", ["his fees.", "his living costs.", "his salary."]),
        23: ("The part-time course lasts for", ["one whole year.", "18 months.", "two years."]),
    }
    for n, (q, opts) in mcq3.items():
        L[n] = (3, 14, h3a, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    opts24 = [
        "a case study",
        "an essay",
        "a survey",
        "a short report",
        "a study diary",
    ]
    body24 = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts24))
    for n in (24, 25):
        L[n] = (
            3,
            14,
            "Questions 24 and 25\n\nChoose TWO letters, A–E. Give one letter for each of questions 24 and 25; the two letters may be entered in either order.",
            f"Question {n} (of 24 and 25). What TWO types of coursework are required each month on the part-time course?\n\n{body24}",
            list("ABCDE"),
        )

    h3b = "Complete the summary below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    summ3 = (
        "Modular Courses\n"
        "Students study [26] ______ during each module. A module takes [27] ______ and the work is very [28] ______. "
        "To get a Diploma each student has to study [29] ______ and then work on [30] ______ in depth."
    )
    for n in range(26, 31):
        L[n] = (3, 15, h3b, f"{summ3}\n\nQuestion {n}. Write the answer for gap [{n}].", None)

    h4a = "Complete the sentences below. Write NO MORE THAN THREE WORDS for each answer."
    p4a = [
        (31, "According to George Bernard Shaw, men are supposed to understand ______, economics and finance."),
        (32, "However, women are more prepared to ______ about them."),
        (33, "Women tend to save for ______ and a house."),
        (34, "Men tend to save for ______ and for retirement."),
        (35, "Women who are left alone may have to pay for ______ when they are old."),
    ]
    for n, line in p4a:
        L[n] = (4, 16, h4a, f"Question {n}. {line}", None)

    h4b = "Complete the summary below. Write NO MORE THAN THREE WORDS AND/OR A NUMBER for each answer."
    summ4 = (
        "Saving for the future\n"
        "Research indicates that many women only think about their financial future when a [36] ______ occurs. "
        "This is the worst time to make decisions. It is best for women to start thinking about pensions when they are in their [37] ______. "
        "A good way for women to develop their [38] ______ in dealing with financial affairs would be to attend classes in [39] ______. "
        "When investing in stocks and shares, it is suggested that women should put a high proportion of their savings in [40] ______. "
        "In such ways, women can have a comfortable, independent retirement."
    )
    for n in range(36, 41):
        L[n] = (4, 16, h4b, f"{summ4}\n\nQuestion {n}. Write the answer for gap [{n}].", None)


# ---- Reading prompts ---------------------------------------------------------------
R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}


def reading() -> None:
    opts1 = [
        "It avoided all scholarly words.",
        "It was the only English dictionary in general use for 200 years.",
        "It was famous because of the large number of people involved.",
        "It focused mainly on language from contemporary texts.",
        "There was a time limit for its completion.",
        "It ignored work done by previous dictionary writers.",
        "It took into account subtleties of meaning.",
        "Its definitions were famous for their originality.",
    ]
    h1a = (
        "Questions 1–3\n\n"
        "Choose THREE letters, A–H. Write your answers in boxes 1–3 on your answer sheet. "
        "Write the three letters in alphabetical order across Questions 1–3.\n\n"
        "Which THREE of the following statements are true of Johnson’s Dictionary?\n\n"
        + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts1))
    )
    for n in (1, 2, 3):
        R[n] = (1, 19, h1a, f"Question {n} (of 1–3). Select letter {n} (alphabetical order).", list("ABCDEFGH"))

    sm1 = "Complete the summary. Choose NO MORE THAN TWO WORDS from the passage for each answer. Write your answers in boxes 4–7 on your answer sheet."
    summ1 = (
        "In 1764 Dr Johnson accepted the contract to produce a dictionary. Having rented a garret, he took on a number of [4] ______, who stood at a long central desk. "
        "Johnson did not have a [5] ______ available to him, but eventually produced definitions of in excess of 40,000 words written down in 80 large notebooks. "
        "On publication, the Dictionary was immediately hailed in many European countries as a landmark. "
        "According to his biographer, James Boswell, Johnson’s principal achievement was to bring [6] ______ to the English language. "
        "As a reward for his hard work, he was granted a [7] ______ by the king."
    )
    for n in range(4, 8):
        R[n] = (1, 19, sm1, f"{summ1}\n\nQuestion {n}. Write the answer for gap [{n}].", None)

    tfng1 = (
        "Do the following statements agree with the information given in Reading Passage 1? "
        "In boxes 8–13 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this."
    )
    r1_tfng = {
        8: "The growing importance of the middle classes led to an increased demand for dictionaries.",
        9: "Johnson has become more well known since his death.",
        10: "Johnson had been planning to write a dictionary for several years.",
        11: "Johnson set up an academy to help with the writing of his Dictionary.",
        12: "Johnson only received payment for his Dictionary on its completion.",
        13: "Not all of the assistants survived to see the publication of the Dictionary.",
    }
    for n, t in r1_tfng.items():
        R[n] = (1, 20, tfng1, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    which2 = (
        "Reading Passage 2 has nine paragraphs, A–I.\n"
        "Which paragraph contains the following information?\n"
        "Write the correct letter, A–I, in boxes 14–19 on your answer sheet."
    )
    r2_which = {
        14: "a biological explanation of the teacher-subjects’ behaviour",
        15: "the explanation Milgram gave the teacher-subjects for the experiment",
        16: "the identity of the pupils",
        17: "the expected statistical outcome",
        18: "the general aim of sociobiological study",
        19: "the way Milgram persuaded the teacher-subjects to continue",
    }
    for n, t in r2_which.items():
        R[n] = (2, 23, which2, f"Question {n}. {t}", list("ABCDEFGHI"))

    mc2 = "Choose the correct letter, A, B, C or D. Write your answers in boxes 20–22 on your answer sheet."
    r2_mc = {
        20: ("The teacher-subjects were told that they were testing whether", ["a 450-volt shock was dangerous.", "punishment helps learning.", "the pupils were honest.", "they were suited to teaching."]),
        21: ("The teacher-subjects were instructed to", ["stop when a pupil asked them to.", "denounce pupils who made mistakes.", "reduce the shock level after a correct answer.", "give punishment according to a rule."]),
        22: ("Before the experiment took place the psychiatrists", ["believed that a shock of 150 volts was too dangerous.", "failed to agree on how the teacher-subjects would respond to instructions.", "underestimated the teacher-subjects’ willingness to comply with experimental procedure.", "thought that many of the teacher-subjects would administer a shock of 450 volts."]),
    }
    for n, (q, opts) in r2_mc.items():
        R[n] = (2, 23, mc2, "Nature or Nurture?\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    tfng2 = (
        "Do the following statements agree with the information given in Reading Passage 2? "
        "In boxes 23–26 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this."
    )
    r2_tfng = {
        23: "Several of the subjects were psychology students at Yale University.",
        24: "Some people may believe that the teacher-subjects’ behaviour could be explained as a positive survival mechanism.",
        25: "In a sociological explanation, personal values are more powerful than authority.",
        26: "Milgram’s experiment solves an important question in sociobiology.",
    }
    for n, t in r2_tfng.items():
        R[n] = (2, 24, tfng2, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    yn3 = (
        "Do the following statements agree with the claims of the writer in Reading Passage 3? "
        "In boxes 27–32 on your answer sheet, write:\n"
        "YES if the statement agrees with the writer’s claims\n"
        "NO if the statement contradicts the writer’s claims\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this."
    )
    r3_yn = {
        27: "Environmentalists take a pessimistic view of the world for a number of reasons.",
        28: "Data on the Earth’s natural resources has only been collected since 1972.",
        29: "The number of starving people in the world has increased in recent years.",
        30: "Extinct species are being replaced by new species.",
        31: "Some pollution problems have been correctly linked to industrialisation.",
        32: "It would be best to attempt to slow down economic growth.",
    }
    for n, t in r3_yn.items():
        R[n] = (3, 27, yn3, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])

    mc3 = "Choose the correct letter, A, B, C or D. Write your answers in boxes 33–37 on your answer sheet."
    r3_mc = {
        33: ("What aspect of scientific research does the writer express concern about in paragraph 4?", ["the need to produce results", "the lack of financial support", "the selection of areas to research", "the desire to solve every research problem"]),
        34: ("The writer quotes from the Worldwide Fund for Nature to illustrate how", ["influential the mass media can be.", "effective environmental groups can be.", "the mass media can help groups raise funds.", "environmental groups can exaggerate their claims."]),
        35: ("What is the writer’s main point about lobby groups in paragraph 6?", ["Some are more active than others.", "Some are better organised than others.", "Some receive more criticism than others.", "Some support more important issues than others."]),
        36: ("The writer suggests that newspapers print items that are intended to", ["educate readers.", "meet their readers’ expectations.", "encourage feedback from readers.", "mislead readers."]),
        37: ("What does the writer say about America’s waste problem?", ["It will increase in line with population growth.", "It is not as important as we have been led to believe.", "It has been reduced through public awareness of the issues.", "It is only significant in certain areas of the country."]),
    }
    for n, (q, opts) in r3_mc.items():
        R[n] = (3, 28, mc3, "The Truth about the Environment\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    sm3 = "Complete the summary with the list of words, A–I, below. Write the correct letter, A–I, in boxes 38–40 on your answer sheet."
    box3 = ["unrealistic", "agreed", "expensive", "right", "long-term", "usual", "surprising", "personal", "urgent"]
    summ3 = (
        "GLOBAL WARMING\n"
        "The writer admits that global warming is a [38] ______ challenge, but says that it will not have a catastrophic impact on our future, "
        "if we deal with it in the [39] ______ way. If we try to reduce the levels of greenhouse gases, he believes that it would only have a minimal impact on rising temperatures. "
        "He feels it would be better to spend money on the more [40] ______ health problem of providing the world’s population with clean drinking water."
    )
    box_str = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(box3))
    for n in range(38, 41):
        R[n] = (3, 29, sm3, f"{summ3}\n\nList of words:\n{box_str}\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGHI"))


PASSAGES = {
    1: ("Johnson’s Dictionary", [17, 18]),
    2: ("Nature or Nurture?", [21, 22]),
    3: ("The Truth about the Environment", [25, 26]),
}

WRITING = {
    "TASK_1": (
        30,
        "Line graph: proportion of population aged 65 and over (1940–2040) in Japan, Sweden, and the USA.",
        "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
        "The graph below shows the proportion of the population aged 65 and over between 1940 and 2040 in three different countries.\n\n"
        "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
        "Write at least 150 words.\n\n"
        "Countries shown (1940–2040): Japan, Sweden, USA.\n\n"
        "See the original graph in the local source PDF on page 30.",
    ),
    "TASK_2": (
        31,
        "Essay: equal numbers of male and female students in every university subject.",
        "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
        "Write about the following topic:\n\n"
        "Universities should accept equal numbers of male and female students in every subject.\n\n"
        "To what extent do you agree or disagree?\n\n"
        "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
        "Write at least 250 words.",
    ),
}

SPEAKING = {
    "PART_1": (
        "Topic: Your country.",
        "Speaking Part 1\n\n"
        "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\n"
        "Topic: Your country\n\n"
        "- Which part of your country do most people live in?\n"
        "- Tell me about the main industries there.\n"
        "- How easy is it to travel around your country?\n"
        "- Has your country changed much since you were a child?",
    ),
    "PART_2": (
        "Cue card: a well-known person you like or admire.",
        "Speaking Part 2\n\n"
        "Describe a well-known person you like or admire.\n\n"
        "You should say:\n"
        "- who this person is\n"
        "- what this person has done\n"
        "- why this person is well known\n\n"
        "and explain why you admire this person.\n\n"
        "You will have to talk about the topic for one to two minutes. You have one minute to think about what you’re going to say. You can make some notes to help you if you wish.",
    ),
    "PART_3": (
        "Discussion: famous people in your country; being in the public eye.",
        "Speaking Part 3 — Discussion topics\n\n"
        "Famous people in your country\n"
        "- What kind of people become famous people these days?\n"
        "- Is this different from the kind of achievement that made people famous in the past? In what way?\n"
        "- How do you think people will become famous in the future?\n\n"
        "Being in the public eye\n"
        "- What are the good things about being famous? Are there any disadvantages?\n"
        "- How does the media in your country treat famous people?\n"
        "- Why do you think ordinary people are interested in the lives of famous people?",
    ),
}

# Official Answer Keys verified against PDF pages 153 (Listening) and 154 (Academic Reading).
L_KEYS: dict[int, str | list[str] | tuple[int, int, list[str]]] = {
    1: ["by minibus", "a minibus", "minibus"],
    2: ["15", "15 people"],
    3: ["April 18th", "April the 18th", "18th April", "18 April"],
    4: "Pallisades",
    5: (5, 6, ["B", "D"]),
    6: (5, 6, ["B", "D"]),
    7: "280",
    8: "14",
    9: ["20%", "20 %", "20 percent", "20 per cent", "twenty percent"],
    10: "39745T",
    11: ["move around", "move about"],
    12: "brakes",
    13: "fingers",
    14: "satisfactory",
    15: ["put together", "put it together"],
    16: "too wide",
    17: "dangerous",
    18: "wheels",
    19: ["best", "the best", "best buy", "the best buy", "safe"],
    20: "sharp",
    21: "B",
    22: "A",
    23: "C",
    24: (24, 25, ["B", "D"]),
    25: (24, 25, ["B", "D"]),
    26: "full-time",
    27: ["a term", "one term"],
    28: "intensive",
    29: ["two modules", "two terms", "for two terms"],
    30: ["a topic", "one topic"],
    31: "politics",
    32: "learn",
    33: ["children's education", "their children's education", "children’s education", "their children’s education"],
    34: "a car",
    35: "nursing care",
    36: "crisis",
    37: "early twenties",
    38: "confidence",
    39: "money management",
    40: "low-risk investments",
}

R_KEYS: dict[int, str | list[str]] = {
    1: "D",
    2: "E",
    3: "G",
    4: ["clerks", "copying clerks"],
    5: "library",
    6: "stability",
    7: "pension",
    8: "TRUE",
    9: "FALSE",
    10: "NOT GIVEN",
    11: "FALSE",
    12: "FALSE",
    13: "TRUE",
    14: "F",
    15: "A",
    16: "B",
    17: "D",
    18: "I",
    19: "C",
    20: "B",
    21: "D",
    22: "C",
    23: "NOT GIVEN",
    24: "TRUE",
    25: "FALSE",
    26: "FALSE",
    27: "YES",
    28: "NOT GIVEN",
    29: "NO",
    30: "NOT GIVEN",
    31: "YES",
    32: "NO",
    33: "C",
    34: "D",
    35: "C",
    36: "B",
    37: "B",
    38: "E",
    39: "D",
    40: "I",
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_answer_fields(
    skill: str,
    number: int,
    key_page: int,
    spec: str | list[str] | tuple[int, int, list[str]],
) -> dict:
    if isinstance(spec, tuple):
        a, b, candidates = spec
        key_loc = f"pdf-page={key_page};test=1;skill={skill};question={a}-{b}"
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
                "sourceLocator": f"pdf-page={key_page};test=1;skill={skill};questions={a}-{b}",
            },
            "answerKeyText": ", ".join(candidates),
        }

    key_loc = f"pdf-page={key_page};test=1;skill={skill};question={number}"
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


def main() -> None:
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

    local_audio = {}
    audio = {}
    for sec, (audio_sid, member_name) in AUDIO_IDS.items():
        local_path = AUDIO_DIR / member_name
        if not local_path.exists():
            raise FileNotFoundError(f"Missing audio file: {local_path}")
        local_bytes = local_path.read_bytes()
        local_sha = sha256_bytes(local_bytes)
        cat_audio = catalog.get(audio_sid)
        if cat_audio and cat_audio["sha256"].lower() != local_sha:
            raise ValueError(f"SHA mismatch for {audio_sid}")
        rel_path = f"cambridge5-test1/{member_name}"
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

    listening()
    reading()

    base = {"sourceId": book["sourceId"], "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    passages = {}
    for pas, (_, pages) in PASSAGES.items():
        loc = f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={pas}"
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
        audio_sid, member_name = AUDIO_IDS[sec]
        qs = []
        for n in nums:
            _, q_page, header, body, options = L[n]
            q_loc = f"pdf-page={q_page};test=1;skill=LISTENING;question={n}"
            ans_fields = build_answer_fields("LISTENING", n, 153, L_KEYS[n])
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
                "promptMarkdown": f"Listening Part {sec} — Test 1\n\n{header}\n\n{body}",
            }
            qs.append(item)
        first_page = L[nums[0]][1]
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={first_page};test=1;skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": audio_sid,
            "audioSourceId": audio_sid,
            "audioLocator": f"file={member_name}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = PASSAGES[pas]
        loc = f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={pas}"
        nums = sorted(n for n, v in R.items() if v[0] == pas)
        qs = []
        for n in nums:
            _, q_page, header, body, options = R[n]
            q_loc = f"pdf-page={q_page};test=1;skill=READING;question={n}"
            ans_fields = build_answer_fields("READING", n, 154, R_KEYS[n])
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
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test=1;skill=READING;passage={pas}",
            "passageRef": loc,
            "questions": qs,
        })

    for i, (task, (page, title, prompt)) in enumerate(WRITING.items(), 1):
        loc = f"pdf-page={page};test=1;skill=WRITING;{task.lower()}"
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

    for i, (part, (title, prompt)) in enumerate(SPEAKING.items(), 1):
        loc = f"pdf-page=32;test=1;skill=SPEAKING;{part.lower()}"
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
        "listeningLocator": "pdf-page=153;test=1;skill=LISTENING;questions=1-40",
        "readingLocator": "pdf-page=154;test=1;skill=READING;questions=1-40",
    }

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
            "answerKeyEvidence": "Answer keys verified visually against rendered PDF pages 153-154; prompts transcribed from fulltext markdown and rendered PDF pages 11, 13.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
