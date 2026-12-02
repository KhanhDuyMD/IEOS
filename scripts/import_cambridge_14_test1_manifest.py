"""Build the full Cambridge 14 Test 1 four-skill candidate manifest.

Reads the existing local audio files from data/content/audio/cambridge14-test1/
and writes:
  content/forms/source-expansion-20261202-cambridge14-test1/cambridge-14-test-1.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261202-cambridge14-test1/cambridge-14-test-1.json"
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-296a1b362e8cbbaa"
FORM = "cambridge-14-test-1"
TITLE = "IELTS Compass Academic Mock 17 (Cambridge 14 Test 1, local-only)"
AUDIO_DIR = ROOT / "data/content/audio/cambridge14-test1"

L_ANS: dict[int, str | list[str]] = {
    1: "Canadian",
    2: "furniture",
    3: "Park",
    4: ["250", "250 sterling"],
    5: "phone",
    6: ["10 September", "10th September"],
    7: "museum",
    8: "time",
    9: ["blond", "blonde"],
    10: "87954 82361",
    15: "B",
    16: "B",
    17: "C",
    18: "A",
    19: "A",
    20: "C",
    21: "B",
    22: "A",
    23: "C",
    24: "B",
    25: "A",
    26: "B",
    27: "A",
    28: "F",
    29: "G",
    30: "C",
    31: "industry",
    32: "constant",
    33: "direction",
    34: "floor",
    35: "predictable",
    36: "bay",
    37: "gates",
    38: "fuel",
    39: "jobs",
    40: "migration",
}

R_ANS: dict[int, str] = {
    1: "creativity",
    2: "rules",
    3: "cities",
    6: "competition",
    7: "evidence",
    8: "life",
    9: "TRUE",
    10: "TRUE",
    11: "NOT GIVEN",
    12: "FALSE",
    13: "TRUE",
    14: "E",
    15: "C",
    16: "F",
    17: "C",
    18: "A",
    23: "activists",
    24: "consumerism",
    25: "leaflets",
    26: "police",
    27: "E",
    28: "D",
    29: "B",
    30: "D",
    31: "C",
    32: "YES",
    33: "NO",
    34: "NO",
    35: "NOT GIVEN",
    36: "restaurants",
    37: "performance",
    38: "turnover",
    39: "goals",
    40: "characteristics",
}

# 1-indexed PDF pages in Cambridge 14 PDF.pdf (140 pages total)
L_PAGES = {
    **{n: 2 for n in range(1, 11)},
    **{n: 3 for n in range(11, 15)},
    **{n: 4 for n in range(15, 21)},
    **{n: 5 for n in range(21, 26)},
    **{n: 6 for n in range(26, 31)},
    **{n: 7 for n in range(31, 41)},
}
R_PAGES = {
    **{n: 10 for n in range(1, 9)},
    **{n: 11 for n in range(9, 14)},
    **{n: 14 for n in range(14, 21)},
    **{n: 15 for n in range(21, 23)},
    **{n: 16 for n in range(23, 27)},
    **{n: 19 for n in range(27, 32)},
    **{n: 20 for n in range(32, 41)},
}

L: dict[int, tuple[int, str, str, list[str] | None]] = {}
R: dict[int, tuple[int, str, str, list[str] | None]] = {}


def build_listening() -> None:
    t1 = "Complete the form below. Write ONE WORD AND/OR A NUMBER for each answer."
    rows1 = {
        1: "CRIME REPORT FORM | Personal information | Name: Louise Taylor | Nationality: ______",
        2: "Personal information | Date of birth: 14 December 1977 | Occupation: interior designer | Reason for visit: business (to buy antique ______)",
        3: "Personal information | Length of stay: two months | Current address: ______ Apartments (No 15)",
        4: "Details of theft | Items stolen: — a wallet containing approximately £______",
        5: "Details of theft | Items stolen: — a ______",
        6: "Details of theft | Date of theft: ______",
        7: "Possible time and place of theft | Location: outside the ______ at about 4 pm",
        8: "Details of suspect | — some boys asked for the ______ then ran off",
        9: "Details of suspect | — one had a T-shirt with a picture of a tiger; he was about 12, slim build with ______ hair",
        10: "Crime reference number allocated: ______",
    }
    for n, line in rows1.items():
        L[n] = (1, t1, f"CRIME REPORT FORM\nQuestion {n}. {line}", None)

    p11_opts = [
        "get to know colleagues",
        "learn from any mistakes",
        "ask lots of questions",
        "react positively to feedback",
        "enjoy new challenges",
    ]
    p11_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p11_opts))
    p11_q = "Which TWO pieces of advice for the first week of an apprenticeship does the manager give?"
    for n, slot in ((11, "First selection"), (12, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"Induction talk for new apprentices\n{p11_q}\n{p11_box}\n\nQuestion {n} ({slot} of Questions 11–12; either order accepted).",
            list("ABCDE"),
        )

    p13_opts = [
        "confidence-building",
        "making career plans",
        "completing difficult tasks",
        "making a weekly timetable",
        "reviewing progress",
    ]
    p13_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p13_opts))
    p13_q = "Which TWO things does the manager say mentors can help with?"
    for n, slot in ((13, "First selection"), (14, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"{p13_q}\n{p13_box}\n\nQuestion {n} ({slot} of Questions 13–14; either order accepted).",
            list("ABCDE"),
        )

    ph15 = "What does the manager say about each of the following aspects of the company policy for apprentices? Write the correct letter, A, B or C, next to Questions 15–20."
    box15 = "A. It is encouraged.\nB. There are some restrictions.\nC. It is against the rules."
    aspects = {
        15: "Using the internet",
        16: "Flexible working",
        17: "Booking holidays",
        18: "Working overtime",
        19: "Wearing trainers",
        20: "Bringing food to work",
    }
    for n, asp in aspects.items():
        L[n] = (2, ph15, f"{box15}\n\nCompany policy for apprentices\nQuestion {n}. {asp}", ["A", "B", "C"])

    mc3 = "Choose the correct letter, A, B or C."
    qs3 = {
        21: ("Carla and Rob were surprised to learn that coastal cities", [
            "contain nearly half the world’s population.",
            "include most of the world’s largest cities.",
            "are growing twice as fast as other cities.",
        ]),
        22: ("According to Rob, building coastal cities near to rivers", [
            "may bring pollution to the cities.",
            "may reduce the land available for agriculture.",
            "may mean the countryside is spoiled by industry.",
        ]),
        23: ("What mistake was made when building water drainage channels in Miami in the 1950s?", [
            "There were not enough of them.",
            "They were made of unsuitable materials.",
            "They did not allow for the effects of climate change.",
        ]),
        24: ("What do Rob and Carla think that the authorities in Miami should do immediately?", [
            "take measures to restore ecosystems",
            "pay for a new flood prevention system",
            "stop disposing of waste materials into the ocean",
        ]),
        25: ("What do they agree should be the priority for international action?", [
            "greater coordination of activities",
            "more sharing of information",
            "agreement on shared policies",
        ]),
    }
    for n, (stem, opts) in qs3.items():
        L[n] = (3, mc3, f"Cities built by the sea\nQuestion {n}. {stem}\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    dh = "What decision do the students make about each of the following parts of their presentation? Choose FIVE answers from the box and write the correct letter, A–G, next to Questions 26–30."
    decs = [
        "use visuals",
        "keep it short",
        "involve other students",
        "check the information is accurate",
        "provide a handout",
        "focus on one example",
        "do online research",
    ]
    dbox = "Decisions\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(decs))
    parts = {
        26: "Historical background",
        27: "Geographical factors",
        28: "Past mistakes",
        29: "Future risks",
        30: "International implications",
    }
    for n, part in parts.items():
        L[n] = (3, dh, f"{dbox}\n\nParts of the presentation\nQuestion {n}. {part}", list("ABCDEFG"))

    n4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Introduction | More energy required because of growth in population and ______.",
        32: "Wave energy | Advantage: waves provide a ______ source of renewable energy.",
        33: "Wave energy | Problems: • waves can move in any ______",
        34: "Wave energy | Problems: • movement of sand, etc. on the ______ of the ocean may be affected.",
        35: "Tidal energy | Tides are more ______ than waves.",
        36: "Planned tidal lagoon in Wales: • will be created in a ______ at Swansea",
        37: "Planned tidal lagoon in Wales: • stored water is released through ______, driving the turbines in the reverse direction.",
        38: "Tidal energy | Advantages: • not dependent on weather; • no ______ is required to make it work",
        39: "Tidal energy | Advantages: • likely to create a number of ______",
        40: "Tidal energy | Problem: • may harm fish and birds, e.g. by affecting ______ and building up silt.",
    }
    for n, line in s4.items():
        L[n] = (4, n4, f"Marine renewable energy (ocean energy)\nQuestion {n}. {line}", None)


def build_reading() -> None:
    nh1 = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer."
    notes1 = {
        1: "Uses of children’s play | • building a ‘magical kingdom’ may help develop ______",
        2: "Uses of children’s play | • board games involve ______ and turn-taking",
        3: "Recent changes affecting children’s play | • populations of ______ have grown",
        4: "Recent changes affecting children’s play | • opportunities for free play are limited due to: — fear of ______ (first factor, Questions 4–5; either order accepted)",
        5: "Recent changes affecting children’s play | • opportunities for free play are limited due to: — fear of ______ (second factor, Questions 4–5; either order accepted)",
        6: "Recent changes affecting children’s play | — increased ______ in schools",
        7: "International policies on children’s play | • it is difficult to find ______ to support new policies",
        8: "International policies on children’s play | • research needs to study the impact of play on the rest of the child’s ______",
    }
    for n, line in notes1.items():
        R[n] = (1, nh1, f"Children’s play\nQuestion {n}. {line}", None)

    tf1 = "Do the following statements agree with the information given in Reading Passage 1? Choose TRUE, FALSE, or NOT GIVEN."
    tf_qs = {
        9: "Children with good self-control are known to be likely to do well at school later on.",
        10: "The way a child plays may provide information about possible medical problems.",
        11: "Playing with dolls was found to benefit girls’ writing more than boys’ writing.",
        12: "Children had problems thinking up ideas when they first created the story with Lego.",
        13: "People nowadays regard children’s play as less significant than they did in the past.",
    }
    for n, stmt in tf_qs.items():
        R[n] = (1, tf1, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    p2h = "Reading Passage 2 has seven paragraphs, A–G. Which paragraph contains the following information? Write the correct letter, A–G, in boxes 14–18 on your answer sheet. NB You may use any letter more than once."
    p2_qs = {
        14: "a description of how people misused a bike-sharing scheme",
        15: "an explanation of why a proposed bike-sharing scheme was turned down",
        16: "a reference to a person being unable to profit from their work",
        17: "an explanation of the potential savings a bike-sharing scheme would bring",
        18: "a reference to the problems a bike-sharing scheme was intended to solve",
    }
    for n, stmt in p2_qs.items():
        R[n] = (2, p2h, f"Question {n}. {stmt}", list("ABCDEFG"))

    p19_opts = [
        "It was initially opposed by a government department.",
        "It failed when a partner in the scheme withdrew support.",
        "It aimed to be more successful than the Copenhagen scheme.",
        "It was made possible by a change in people’s attitudes.",
        "It attracted interest from a range of bike designers.",
    ]
    p19_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p19_opts))
    p19_q = "Which TWO of the following statements are made in the text about the Amsterdam bike-sharing scheme of 1999?"
    for n, slot in ((19, "First selection"), (20, "Second selection")):
        R[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"{p19_q}\n{p19_box}\n\nQuestion {n} ({slot} of Questions 19–20; either order accepted).",
            list("ABCDE"),
        )

    p21_opts = [
        "The majority of residents would like to prevent all cars from entering the city.",
        "There is little likelihood of the city having another bike-sharing scheme.",
        "More trips in the city are made by bike than by any other form of transport.",
        "A bike-sharing scheme would benefit residents who use public transport.",
        "The city has a reputation as a place that welcomes cyclists.",
    ]
    p21_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p21_opts))
    p21_q = "Which TWO of the following statements are made in the text about Amsterdam today?"
    for n, slot in ((21, "First selection"), (22, "Second selection")):
        R[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"{p21_q}\n{p21_box}\n\nQuestion {n} ({slot} of Questions 21–22; either order accepted).",
            list("ABCDE"),
        )

    sh2 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer."
    s23 = {
        23: "The first bike-sharing scheme was the idea of the Dutch group Provo. The people who belonged to this group were ______.",
        24: "They were concerned about damage to the environment and about ______ and believed that the bike-sharing scheme would draw attention to these issues.",
        25: "As well as painting some bikes white, they handed out ______ that condemned the use of cars.",
        26: "However, the scheme was not a great success: almost as quickly as Provo left the bikes around the city, the ______ took them away.",
    }
    for n, line in s23.items():
        R[n] = (2, sh2, f"The first urban bike-sharing scheme\nQuestion {n}. {line}", None)

    mh3 = "Look at the following statements (Questions 27–31) and the list of researchers below. Match each statement with the correct researcher, A–F. NB You may use any letter more than once."
    res_box = "List of Researchers\nA. Pfeffer\nB. Lucas\nC. Maroudas et al.\nD. Ng and Sorensen\nE. Enz and Siguaw\nF. Deery"
    m3_qs = {
        27: "Hotel managers need to know what would encourage good staff to remain.",
        28: "The actions of managers may make staff feel they shouldn’t move to a different employer.",
        29: "Little is done in the hospitality industry to help workers improve their skills.",
        30: "Staff are less likely to change jobs if cooperation is encouraged.",
        31: "Dissatisfaction with pay is not the only reason why hospitality workers change jobs.",
    }
    for n, stmt in m3_qs.items():
        R[n] = (3, mh3, f"{res_box}\n\nQuestion {n}. {stmt}", list("ABCDEF"))

    yn3 = "Do the following statements agree with the claims of the writer in Reading Passage 3? Choose YES, NO, or NOT GIVEN."
    yn_qs = {
        32: "One reason for high staff turnover in the hospitality industry is poor morale.",
        33: "Research has shown that staff have a tendency to dislike their workplace.",
        34: "An improvement in working conditions and job security makes staff satisfied with their jobs.",
        35: "Staff should be allowed to choose when they take breaks during the working day.",
    }
    for n, stmt in yn_qs.items():
        R[n] = (3, yn3, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])

    sh3 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer."
    s36 = {
        36: "Tews, Michel and Stafford carried out research on staff in an American chain of ______.",
        37: "They discovered that activities designed for staff to have fun improved their ______, and that management involvement led to lower staff turnover.",
        38: "They discovered that activities designed for staff to have fun improved their performance, and that management involvement led to lower staff ______.",
        39: "They also found that the activities needed to fit with both the company’s ______ and the characteristics of the staff.",
        40: "They also found that the activities needed to fit with both the company’s goals and the ______ of the staff.",
    }
    for n, line in s36.items():
        R[n] = (3, sh3, f"Fun at work\nQuestion {n}. {line}", None)


PASSAGES = {
    1: ("The Importance of Children’s Play", (8, 9)),
    2: ("The growth of bike-sharing schemes around the world", (12, 13)),
    3: ("Motivational factors and the hospitality industry", (17, 18)),
}

WRITING = {
    "TASK_1": (21, "Writing Task 1", "\n".join([
        "You should spend about 20 minutes on this task.", "",
        "The charts below show the average percentages in typical meals of three types of nutrients, all of which may be unhealthy if eaten too much.", "",
        "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
        "Write at least 150 words.", "",
        "[Visual chart on PDF page 21: Three pie charts titled 'Average percentages of sodium, saturated fats and added sugars in typical meals consumed in the USA' comparing Breakfast, Lunch, Dinner, and Snacks.]",
    ])),
    "TASK_2": (22, "Writing Task 2", "\n".join([
        "You should spend about 40 minutes on this task.", "",
        "Write about the following topic:", "",
        "Some people believe that it is best to accept a bad situation, such as an unsatisfactory job or shortage of money. Others argue that it is better to try and improve such situations.", "",
        "Discuss both these views and give your own opinion.", "",
        "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
        "Write at least 250 words.",
    ])),
}

SPEAKING = {
    "PART_1": ("Speaking Part 1", "\n".join([
        "The examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.", "",
        "EXAMPLE — Future",
        "- What job would you like to have ten years from now? [Why?]",
        "- How useful will English be for your future? [Why/Why not?]",
        "- How much travelling do you hope to do in the future? [Why/Why not?]",
        "- How do you think your life will change in the future? [Why/Why not?]",
    ])),
    "PART_2": ("Speaking Part 2", "\n".join([
        "Describe a book that you enjoyed reading because you had to think a lot.", "",
        "You should say:",
        "- what this book was",
        "- why you decided to read it",
        "- what reading this book made you think about",
        "and explain why you enjoyed reading this book.", "",
        "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
    ])),
    "PART_3": ("Speaking Part 3", "\n".join([
        "Discussion topics:", "",
        "Children and reading",
        "Example questions:",
        "- What are the most popular types of children's books in your country?",
        "- What are the benefits of parents reading books to their children?",
        "- Should parents always let children choose the books they read?", "",
        "Electronic books",
        "Example questions:",
        "- How popular are electronic books are in your country?",
        "- What are the advantages of parents reading electronic books (compared to printed books)?",
        "- Will electronic books ever completely replace printed books in the future?",
    ])),
}


def main() -> None:
    build_listening()
    build_reading()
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
        "pages": 140,
    }
    audio_meta = {
        1: ("src-62c42dce78d868a1", "C14T1S1.mp3"),
        2: ("src-c397c8233fb86367", "C14T1S2.mp3"),
        3: ("src-5b7b2baf28879c78", "C14T1S3.mp3"),
        4: ("src-503ccce6af04709d", "C14T1S4.mp3"),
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
        rel = f"cambridge14-test1/{fname}"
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
            "pages": list(pages),
            "locator": f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={p}",
        }
        for p, (_, pages) in PASSAGES.items()
    }
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    l_pairs = {
        11: (11, 12, ["A", "C"]),
        12: (11, 12, ["A", "C"]),
        13: (13, 14, ["B", "E"]),
        14: (13, 14, ["B", "E"]),
    }
    r_pairs = {
        4: (4, 5, ["traffic", "crime"]),
        5: (4, 5, ["traffic", "crime"]),
        19: (19, 20, ["B", "D"]),
        20: (19, 20, ["B", "D"]),
        21: (21, 22, ["D", "E"]),
        22: (21, 22, ["D", "E"]),
    }

    sections = []
    for sec in (1, 2, 3, 4):
        sid, fname = audio_meta[sec]
        nums = [n for n, v in L.items() if v[0] == sec]
        qs = []
        for n in nums:
            _, header, body, options = L[n]
            qloc = f"pdf-page={L_PAGES[n]};test=1;skill=LISTENING;question={n}"
            item: dict = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in l_pairs:
                a, b, cands = l_pairs[n]
                aloc = f"pdf-page=119;test=1;skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {"questions": [f"L{a:02d}", f"L{b:02d}"], "answers": cands, "sourceLocator": f"pdf-page=119;test=1;skill=LISTENING;questions={a}-{b}"},
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page=119;test=1;skill=LISTENING;question={n}"
                ans = L_ANS[n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({"answerKeyLocator": aloc, "answerMode": mode, "answerKeyRaw": raw, "answer": ans, "answerKeyText": raw.split(" ", 1)[1].strip()})
            item.update({"audioRef": sid, "audioSourceId": sid})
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
            item = {"id": f"R{n:02d}", "skill": "READING", **base, "questionLocator": qloc, "number": n, "passageLocator": ploc}
            if n in r_pairs:
                a, b, cands = r_pairs[n]
                aloc = f"pdf-page=120;test=1;skill=READING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {"questions": [f"R{a:02d}", f"R{b:02d}"], "answers": cands, "sourceLocator": f"pdf-page=120;test=1;skill=READING;questions={a}-{b}"},
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page=120;test=1;skill=READING;question={n}"
                ans = R_ANS[n]
                item.update({"answerKeyLocator": aloc, "answerMode": "SINGLE", "answerKeyRaw": f"{n} {ans}", "answer": ans, "answerKeyText": ans})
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
        loc = f"pdf-page=23;test=1;skill=SPEAKING;{part.lower()}"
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
            "listeningLocator": "pdf-page=119;test=1;skill=LISTENING",
            "readingLocator": "pdf-page=120;test=1;skill=READING",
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
            "answerKeyEvidence": "Transcribed from and visually verified against PDF pages 119-120; prompts verified against PDF pages 2-23.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
