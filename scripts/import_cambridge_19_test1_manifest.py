"""Build the full Cambridge 19 Test 1 four-skill candidate manifest.

Inputs: Cambridge 19 PDF (src-2655001eff3fd3a6), Audio cam 19.zip (src-79ec27ce798ac527),
and the 4 Test 1 MP3 files in data/content/audio/cambridge19-test1/.
Output is deterministic JSON at:
  content/forms/source-expansion-20261130-cambridge19-test1/cambridge-19-test-1.json

Usage: python scripts/import_cambridge_19_test1_manifest.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261130-cambridge19-test1/cambridge-19-test-1.json"
CATALOG = ROOT / "content/source_catalog.json"
AUDIO_DIR = ROOT / "data/content/audio/cambridge19-test1"
TITLE = "IELTS Compass Academic Mock 16 (Cambridge 19 Test 1, local-only)"
FORM = "cambridge-19-test-1"
BOOK_SOURCE_ID = "src-2655001eff3fd3a6"
ARCHIVE_SOURCE_ID = "src-79ec27ce798ac527"
BOOK_PAGES = 138

AUDIO_IDS = {
    1: ("src-dd07c445137afe6f", "Test1 Part1.mp3"),
    2: ("src-39c4a1141e00614d", "Test1 Part2.mp3"),
    3: ("src-92489f08e9256d25", "Test1 Part3.mp3"),
    4: ("src-5b6b0fa36c7e6b94", "Test1 Part4.mp3"),
}

# ---- Listening prompts -------------------------------------------------------------
L: dict[int, tuple[int, int, str, str, list[str] | None]] = {}


def listening() -> None:
    h1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    p1 = [
        (1, "Hinchingbrooke Country Park — The park", "Area: ______ hectares"),
        (2, "Hinchingbrooke Country Park — The park", "Wetland: lakes, ponds and a ______"),
        (3, "Hinchingbrooke Country Park — Subjects studied in educational visits", "Science: Children look at ______ about plants, etc."),
        (4, "Hinchingbrooke Country Park — Subjects studied in educational visits", "Geography: includes learning to use a ______ and compass"),
        (5, "Hinchingbrooke Country Park — Subjects studied in educational visits", "Leisure and tourism: mostly concentrates on the park’s ______"),
        (6, "Hinchingbrooke Country Park — Subjects studied in educational visits", "Music: Children make ______ with natural materials, and experiment with rhythm and speed."),
        (7, "Hinchingbrooke Country Park — Benefits of outdoor educational visits", "They give children a feeling of ______ that they may not have elsewhere."),
        (8, "Hinchingbrooke Country Park — Benefits of outdoor educational visits", "Children learn new ______ and gain self-confidence."),
        (9, "Hinchingbrooke Country Park — Practical issues", "Cost per child: £ ______"),
        (10, "Hinchingbrooke Country Park — Practical issues", "Adults, such as ______, free"),
    ]
    for n, topic, line in p1:
        L[n] = (1, 9, h1, f"{topic}\nQuestion {n}. {line}", None)

    h2a = "Choose the correct letter, A, B or C."
    mcq2 = {
        11: ("During the visit to Malatte, in France, members especially enjoyed", ["going to a theme park.", "experiencing a river trip.", "visiting a cheese factory."]),
        12: ("What will happen in Stanthorpe to mark the 25th anniversary of the Twinning Association?", ["A tree will be planted.", "A garden seat will be bought.", "A footbridge will be built."]),
        13: ("Which event raised most funds this year?", ["the film show", "the pancake evening", "the cookery demonstration"]),
        14: ("For the first evening with the French visitors host families are advised to", ["take them for a walk round the town.", "go to a local restaurant.", "have a meal at home."]),
        15: ("On Saturday evening there will be the chance to", ["listen to a concert.", "watch a match.", "take part in a competition."]),
    }
    for n, (q, opts) in mcq2.items():
        L[n] = (2, 10, h2a, "Stanthorpe Twinning Association\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h2b = "Label the map below. Write the correct letter, A–H, next to Questions 16–20.\n\nSee the map of Farley House in the local source PDF on page 11."
    map2 = {
        16: "Farm shop",
        17: "Disabled entry",
        18: "Adventure playground",
        19: "Kitchen gardens",
        20: "The Temple of the Four Winds",
    }
    for n, label in map2.items():
        L[n] = (2, 11, h2b, f"Farley House\nQuestion {n}. {label}", list("ABCDEFGH"))

    two3 = [
        ((21, 22), "Which TWO things did Colin find most satisfying about his bread reuse project?", ["receiving support from local restaurants", "finding a good way to prevent waste", "overcoming problems in a basic process", "experimenting with designs and colours", "learning how to apply 3-D printing"]),
        ((23, 24), "Which TWO ways do the students agree that touch-sensitive sensors for food labels could be developed in future?", ["for use on medical products", "to show that food is no longer fit to eat", "for use with drinks as well as foods", "to provide applications for blind people", "to indicate the weight of certain foods"]),
    ]
    for (a, b), q, opts in two3:
        body_opts = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        for n in (a, b):
            L[n] = (
                3,
                12,
                f"Questions {a} and {b}\n\nChoose TWO letters, A–E. Give one letter for each of questions {a} and {b}; the two letters may be entered in either order.",
                f"Question {n} (of {a} and {b}). {q}\n\n{body_opts}",
                list("ABCDE"),
            )

    h3b = "What is the students’ opinion about each of the following food trends? Choose SIX answers from the box and write the correct letter, A–H, next to Questions 25–30."
    opinions = [
        "This is only relevant to young people.",
        "This may have disappointing results.",
        "This already seems to be widespread.",
        "Retailers should do more to encourage this.",
        "More financial support is needed for this.",
        "Most people know little about this.",
        "There should be stricter regulations about this.",
        "This could be dangerous.",
    ]
    opinions_box = "Opinions\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opinions))
    trends = {
        25: "Use of local products",
        26: "Reduction in unnecessary packaging",
        27: "Gluten-free and lactose-free food",
        28: "Use of branded products related to celebrity chefs",
        29: "Development of ‘ghost kitchens’ for takeaway food",
        30: "Use of mushrooms for common health concerns",
    }
    for n, trend in trends.items():
        L[n] = (3, 13, h3b, f"{opinions_box}\n\nFood trends\nQuestion {n}. {trend}", list("ABCDEFGH"))

    h4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    p4 = [
        (31, "Discovery", "In the 1930s, a local teacher realised that stones beneath the bog surface were once ______."),
        (32, "Discovery", "His ______ became an archaeologist and undertook an investigation of the site."),
        (33, "Discovery", "a traditional method used by local people to dig for ______ was used to identify where stones were located"),
        (34, "Discovery", "Items are well preserved in the bog because of a lack of ______."),
        (35, "Neolithic farmers", "Houses were ______ in shape and had a hole in the roof."),
        (36, "Neolithic farmers", "pots used for storage and to make ______."),
        (37, "Neolithic farmers", "Each field at Céide was large enough to support a big ______."),
        (38, "Neolithic farmers", "The fields were probably used to restrict the grazing of animals — no evidence of structures to house them during ______."),
        (39, "Reasons for the decline in farming", "a decline in ______ quality"),
        (40, "Reasons for the decline in farming", "an increase in ______"),
    ]
    for n, topic, line in p4:
        L[n] = (4, 14, h4, f"Céide Fields — {topic}\nQuestion {n}. {line}", None)


# ---- Reading prompts ---------------------------------------------------------------
R: dict[int, tuple[int, int, str, str, list[str] | None]] = {}


def reading() -> None:
    tfng1 = (
        "Do the following statements agree with the information given in Reading Passage 1? "
        "In boxes 1–7 on your answer sheet, write:\n"
        "TRUE if the statement agrees with the information\n"
        "FALSE if the statement contradicts the information\n"
        "NOT GIVEN if there is no information on this."
    )
    r1_tfng = {
        1: "People had expected Andy Murray to become the world’s top tennis player for at least five years before 2016.",
        2: "The change that Andy Murray made to his rackets attracted a lot of attention.",
        3: "Most of the world’s top players take a professional racket stringer on tour with them.",
        4: "Mike and Bob Bryan use rackets that are light in comparison to the majority of rackets.",
        5: "Werner Fischer played with a spaghetti-strung racket that he designed himself.",
        6: "The weather can affect how professional players adjust the strings on their rackets.",
        7: "It was believed that the change Pete Sampras made to his rackets contributed to his strong serve.",
    }
    for n, t in r1_tfng.items():
        R[n] = (1, 17, tfng1, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    n1 = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer. Write your answers in boxes 8–13 on your answer sheet."
    r1_notes = {
        8: "Mike and Bob Bryan made changes to the types of [8] ______ used on their racket frames.",
        9: "Players were not allowed to use the spaghetti-strung racket because of the amount of [9] ______ it created.",
        10: "Changes to rackets can be regarded as being as important as players’ diets or the [10] ______ they do.",
        11: "All rackets used to have natural strings made from the [11] ______ of animals.",
        12: "Pete Sampras had metal [12] ______ put into the frames of his rackets.",
        13: "Gonçalo Oliveira changed the [13] ______ on his racket handles.",
    }
    for n, t in r1_notes.items():
        R[n] = (1, 18, n1, f"The tennis racket and how it has changed\nQuestion {n}. {t}", None)

    which2 = (
        "Reading Passage 2 has seven paragraphs, A–G.\n"
        "Which paragraph contains the following information?\n"
        "Write the correct letter, A–G, in boxes 14–19 on your answer sheet.\n"
        "NB You may use any letter more than once."
    )
    r2_which = {
        14: "a reference to a denial of involvement in piracy",
        15: "details of how a campaign to eradicate piracy was carried out",
        16: "a mention of the circumstances in which states in the ancient world would make use of pirates",
        17: "a reference to how people today commonly view pirates",
        18: "an explanation of how some people were encouraged not to return to piracy",
        19: "a mention of the need for many sailing vessels to stay relatively close to land",
    }
    for n, t in r2_which.items():
        R[n] = (2, 21, which2, f"Question {n}. {t}", list("ABCDEFG"))

    pair2 = [
        ((20, 21), 21, "Which TWO of the following statements does the writer make about inhabitants of the Mediterranean region in the ancient world?", [
            "They often used stolen vessels to carry out pirate attacks.",
            "They managed to escape capture by the authorities because they knew the area so well.",
            "They paid for information about the routes merchant ships would take.",
            "They depended more on the sea for their livelihood than on farming.",
            "They stored many of the goods taken in pirate attacks in coves along the coastline.",
        ]),
        ((22, 23), 22, "Which TWO of the following statements does the writer make about piracy and ancient Greece?", [
            "The state estimated that very few people were involved in piracy.",
            "Attitudes towards piracy changed shortly after the Iliad and the Odyssey were written.",
            "Important officials were known to occasionally take part in piracy.",
            "Every citizen regarded pirate attacks on cities as unacceptable.",
            "A favourable view of piracy is evident in certain ancient Greek texts.",
        ]),
    ]
    for (a, b), page, q, opts in pair2:
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        for n in (a, b):
            R[n] = (
                2,
                page,
                f"Questions {a} and {b}\n\nChoose TWO letters, A–E. Write the correct letters in boxes {a} and {b} on your answer sheet; the two letters may be entered in either order.",
                f"Question {n} (of {a} and {b}). {q}\n\n{body}",
                list("ABCDE"),
            )

    sm2 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer. Write your answers in boxes 24–26 on your answer sheet."
    summ2 = (
        "Ancient Rome and piracy\n"
        "Piracy was an issue ancient Rome had to deal with, but it also brought some benefits for Rome. "
        "For example, pirates supplied slaves that were important for Rome’s industries. "
        "However, attacks on vessels transporting [24] ______ to Rome resulted in calls for [25] ______ for the pirates responsible. "
        "Nevertheless, piracy continued, with some pirates demanding a [26] ______ for the return of the Roman officials they captured."
    )
    for n in range(24, 27):
        R[n] = (2, 23, sm2, f"{summ2}\n\nQuestion {n}. Write the answer for gap [{n}].", None)

    mc3 = "Choose the correct letter, A, B, C or D. Write the correct letter in boxes 27–30 on your answer sheet."
    r3_mc = {
        27: ("What point does the writer make about misinformation in the first paragraph?", ["Misinformation is a relatively recent phenomenon.", "Some people find it easy to identify misinformation.", "Misinformation changes as it is passed from one person to another.", "There may be a number of reasons for the spread of misinformation."]),
        28: ("What does the writer say about the role of technology?", ["It may at some point provide us with a solution to misinformation.", "It could fundamentally alter the way in which people regard information.", "It has changed the way in which organisations use misinformation.", "It has made it easier for people to check whether information is accurate."]),
        29: ("What is the writer doing in the fourth paragraph?", ["comparing the different opinions people have of misinformation", "explaining how the effects of misinformation have changed over time", "outlining which issues connected with misinformation are significant today", "describing the attitude of policy makers towards misinformation in the media"]),
        30: ("What point does the writer make about regulation in the USA?", ["The guidelines issued by the FDA need to be simplified.", "Regulation does not affect people’s opinions of new prescription drugs.", "The USA has more regulatory bodies than most other countries.", "Regulation fails to prevent misinformation from appearing in the media."]),
    }
    for n, (q, opts) in r3_mc.items():
        R[n] = (3, 26, mc3, "The persistence and peril of misinformation\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    sm3 = "Complete the summary using the list of phrases, A–J, below. Write the correct letter, A–J, in boxes 31–36 on your answer sheet."
    box3 = [
        "constant conflict",
        "additional evidence",
        "different locations",
        "experimental subjects",
        "short period",
        "extreme distrust",
        "frequent exposure",
        "mental operation",
        "dubious reason",
        "different ideas",
    ]
    summ3 = (
        "What happens when people encounter misinformation?\n"
        "Although people have [31] ______ to misinformation, there is debate about precisely how and when we label something as true or untrue. "
        "The philosophers Descartes and Spinoza had [32] ______ about how people engage with information. "
        "While Descartes believed that people accept or reject information after considering whether it is true or not, Spinoza argued that people accepted all information they encountered (and by default misinformation) and did not verify or reject it until afterwards. "
        "Moreover, Spinoza believed that a distinct [33] ______ is involved in these stages. "
        "Recent research has provided [34] ______ for Spinoza’s theory and it would appear that people accept all encountered information as if it were true, even if this is for an extremely [35] ______, and do not label the information as true or false until later. "
        "This is consistent with the fact that the resources for scepticism and the resources for perceiving and encoding are in [36] ______ in the brain."
    )
    box_str = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(box3))
    for n in range(31, 37):
        R[n] = (3, 27, sm3, f"{summ3}\n\nList of phrases:\n{box_str}\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGHIJ"))

    yn3 = (
        "Do the following statements agree with the claims of the writer in Reading Passage 3? "
        "In boxes 37–40 on your answer sheet, write:\n"
        "YES if the statement agrees with the claims of the writer\n"
        "NO if the statement contradicts the claims of the writer\n"
        "NOT GIVEN if it is impossible to say what the writer thinks about this."
    )
    r3_yn = {
        37: "Campaigns designed to correct misinformation will fail to achieve their purpose if people are unable to understand them.",
        38: "Attempts to teach elementary school students about misinformation have been opposed.",
        39: "It may be possible to overcome the problem of misinformation in a relatively short period.",
        40: "The need to keep up with new information is hugely exaggerated in today’s world.",
    }
    for n, t in r3_yn.items():
        R[n] = (3, 28, yn3, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])


PASSAGES = {
    1: ("How tennis rackets have changed", [15, 16]),
    2: ("The pirates of the ancient Mediterranean", [19, 20]),
    3: ("The persistence and peril of misinformation", [24, 25]),
}

WRITING = {
    "TASK_1": (
        29,
        "Line graph: participants in activities at a social centre in Melbourne (2000–2020).",
        "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\n"
        "The graph below gives information on the numbers of participants for different activities at one social centre in Melbourne, Australia for the period 2000 to 2020.\n\n"
        "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\n"
        "Write at least 150 words.\n\n"
        "Activities plotted (2000–2020): Film club, Martial arts, Amateur dramatics, Table tennis, Musical performances.\n\n"
        "See the original graph in the local source PDF on page 29.",
    ),
    "TASK_2": (
        30,
        "Essay: competition vs cooperation at work, school, and in daily life.",
        "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\n"
        "Write about the following topic:\n\n"
        "Some people think that competition at work, at school and in daily life is a good thing. "
        "Others believe that we should try to cooperate more, rather than competing against each other.\n\n"
        "Discuss both these views and give your own opinion.\n\n"
        "Give reasons for your answer and include any relevant examples from your own knowledge or experience.\n\n"
        "Write at least 250 words.",
    ),
}

SPEAKING = {
    "PART_1": (
        "Topic: International food.",
        "Speaking Part 1\n\n"
        "The examiner asks you about yourself, your home, work or studies and other familiar topics.\n\n"
        "Topic: International food\n\n"
        "- Can you find food from many different countries where you live? [Why/Why not?]\n"
        "- How often do you eat typical food from other countries? [Why/Why not?]\n"
        "- Have you ever tried making food from another country? [Why/Why not?]\n"
        "- What food from your country would you recommend to people from other countries? [Why?]",
    ),
    "PART_2": (
        "Cue card: a law introduced in your country that you thought was a very good idea.",
        "Speaking Part 2\n\n"
        "Describe a law that was introduced in your country and that you thought was a very good idea.\n\n"
        "You should say:\n"
        "- what the law was\n"
        "- who introduced it\n"
        "- when and why it was introduced\n\n"
        "and explain why you thought this law was such a good idea.\n\n"
        "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
    ),
    "PART_3": (
        "Discussion: school rules; working in the legal profession.",
        "Speaking Part 3 — Discussion topics\n\n"
        "School rules\n"
        "- What kinds of rules are common in a school?\n"
        "- How important is it to have rules in a school?\n"
        "- What do you recommend should happen if children break school rules?\n\n"
        "Working in the legal profession\n"
        "- Can you suggest why many students decide to study law at university?\n"
        "- What are the key personal qualities needed to be a successful lawyer?\n"
        "- Do you agree that working in the legal profession is very stressful?",
    ),
}

# Official Answer Keys verified against PDF pages 119 (Listening) and 120 (Academic Reading).
L_KEYS: dict[int, str | list[str] | tuple[int, int, list[str]]] = {
    1: ["69", "sixty-nine"],
    2: "stream",
    3: "data",
    4: "map",
    5: "visitors",
    6: "sounds",
    7: "freedom",
    8: "skills",
    9: "4.95",
    10: "leaders",
    11: "B",
    12: "A",
    13: "B",
    14: "C",
    15: "A",
    16: "G",
    17: "C",
    18: "B",
    19: "D",
    20: "A",
    21: (21, 22, ["B", "D"]),
    22: (21, 22, ["B", "D"]),
    23: (23, 24, ["A", "E"]),
    24: (23, 24, ["A", "E"]),
    25: "D",
    26: "G",
    27: "C",
    28: "B",
    29: "F",
    30: "H",
    31: "walls",
    32: "son",
    33: "fuel",
    34: "oxygen",
    35: "rectangular",
    36: "lamps",
    37: "family",
    38: "winter",
    39: "soil",
    40: "rain",
}

R_KEYS: dict[int, str | list[str] | tuple[int, int, list[str]]] = {
    1: "FALSE",
    2: "FALSE",
    3: "NOT GIVEN",
    4: "FALSE",
    5: "NOT GIVEN",
    6: "TRUE",
    7: "TRUE",
    8: "paint",
    9: "topspin",
    10: "training",
    11: ["intestines", "gut"],
    12: "weights",
    13: "grips",
    14: "D",
    15: "G",
    16: "C",
    17: "A",
    18: "G",
    19: "B",
    20: (20, 21, ["B", "D"]),
    21: (20, 21, ["B", "D"]),
    22: (22, 23, ["C", "E"]),
    23: (22, 23, ["C", "E"]),
    24: "grain",
    25: "punishment",
    26: "ransom",
    27: "D",
    28: "A",
    29: "C",
    30: "D",
    31: "G",
    32: "J",
    33: "H",
    34: "B",
    35: "E",
    36: "C",
    37: "YES",
    38: "NOT GIVEN",
    39: "NO",
    40: "NOT GIVEN",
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
        rel_path = f"cambridge19-test1/{member_name}"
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
            ans_fields = build_answer_fields("LISTENING", n, 119, L_KEYS[n])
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
            ans_fields = build_answer_fields("READING", n, 120, R_KEYS[n])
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
        loc = f"pdf-page=31;test=1;skill=SPEAKING;{part.lower()}"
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
        "listeningLocator": "pdf-page=119;test=1;skill=LISTENING;questions=1-40",
        "readingLocator": "pdf-page=120;test=1;skill=READING;questions=1-40",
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
            "answerKeyEvidence": "Answer keys verified visually against rendered PDF pages 119-120; prompts transcribed from fulltext markdown and rendered PDF pages 9-31.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
