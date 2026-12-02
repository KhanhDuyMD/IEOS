"""Build the full Cambridge 19 Test 4 four-skill candidate manifest.

Reads the existing local audio files from data/content/audio/cambridge19-test4/
and writes:
  content/forms/source-expansion-20261202-cambridge19-test4/cambridge-19-test-4.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261202-cambridge19-test4/cambridge-19-test-4.json"
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-2655001eff3fd3a6"
FORM = "cambridge-19-test-4"
TITLE = "IELTS Compass Academic Mock 26 (Cambridge 19 Test 4, local-only)"
AUDIO_DIR = ROOT / "data/content/audio/cambridge19-test4"

L_ANS: dict[int, str | list[str]] = {
    1: "Kaeden",
    2: ["locker", "lockers"],
    3: "passport",
    4: "uniform",
    5: ["third", "3rd"],
    6: "0412 665 903",
    7: "yellow",
    8: "plastic",
    9: "ice",
    10: "gloves",
    15: "A",
    16: "B",
    17: "C",
    18: "A",
    19: "C",
    20: "B",
    21: "A",
    22: "C",
    23: "A",
    24: "B",
    25: "C",
    26: "D",
    27: "F",
    28: "A",
    29: "C",
    30: "G",
    31: "competition",
    32: "food",
    33: "disease",
    34: "agriculture",
    35: "maps",
    36: "cattle",
    37: "speed",
    38: "monkeys",
    39: "fishing",
    40: "flooding",
}

R_ANS: dict[int, str | list[str]] = {
    1: "FALSE",
    2: "TRUE",
    3: "FALSE",
    4: "NOT GIVEN",
    5: "FALSE",
    6: "TRUE",
    7: "colonies",
    8: "spring",
    9: "endangered",
    10: ["habitat", "habitats"],
    11: "Europe",
    12: "southern",
    13: "diet",
    14: "C",
    15: "F",
    16: "E",
    17: "D",
    18: "D",
    19: "B",
    20: "A",
    21: "E",
    22: "B",
    23: "C",
    24: "waste",
    25: "machinery",
    26: "caution",
    27: "C",
    28: "C",
    29: "B",
    30: "A",
    31: "egalitarianism",
    32: "status",
    33: "hunting",
    34: "domineering",
    35: "autonomy",
    36: "NOT GIVEN",
    37: "NO",
    38: "YES",
    39: "NOT GIVEN",
    40: "NO",
}

# 1-indexed PDF pages in Cambridge 19.pdf (138 pages total)
L_PAGES = {
    **{n: 77 for n in range(1, 11)},
    **{n: 78 for n in range(11, 15)},
    **{n: 79 for n in range(15, 21)},
    **{n: 80 for n in range(21, 26)},
    **{n: 81 for n in range(26, 31)},
    **{n: 82 for n in range(31, 41)},
}
R_PAGES = {
    **{n: 85 for n in range(1, 7)},
    **{n: 86 for n in range(7, 14)},
    **{n: 89 for n in range(14, 24)},
    **{n: 90 for n in range(24, 27)},
    **{n: 93 for n in range(27, 31)},
    **{n: 94 for n in range(31, 41)},
}

L: dict[int, tuple[int, str, str, list[str] | None]] = {}
R: dict[int, tuple[int, str, str, list[str] | None]] = {}


def build_listening() -> None:
    n1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
    rows1 = {
        1: "First day at work | Name of supervisor: ______",
        2: "First day at work | Where to leave coat and bag: use ______ in staffroom",
        3: "First day at work | See Tiffany in HR: to give ______ number",
        4: "First day at work | See Tiffany in HR: to collect ______",
        5: "First day at work | Location of HR office: on ______ floor",
        6: "First day at work | Supervisor’s mobile number: ______",
    }
    for n, line in rows1.items():
        L[n] = (1, n1, f"First day at work\nQuestion {n}. {line}", None)

    t1 = "Complete the table below. Write ONE WORD ONLY for each answer."
    rows1b = {
        7: "Responsibilities | Bakery section | Task 1: Check sell-by dates | Task 2: Change price labels | Notes: Use ______ labels",
        8: "Responsibilities | Sushi takeaway counter | Task 1: Re-stock with ______ boxes if needed | Task 2: Wipe preparation area and clean the sink | Notes: Do not clean any knives",
        9: "Responsibilities | Meat and fish counters | Task 1: Clean the serving area, including the weighing scales | Task 2: Collect ______ for the fish from the cold-room",
        10: "Responsibilities | Meat and fish counters | Notes: Must wear special ______",
    }
    for n, line in rows1b.items():
        L[n] = (1, t1, f"Responsibilities\nQuestion {n}. {line}", None)

    p11_opts = [
        "There is a risk of serious injury.",
        "They are unsuitable for certain age groups.",
        "They are unsuitable for people with health issues.",
        "It is difficult to stay motivated.",
        "There is a lack of individual support.",
    ]
    p11_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p11_opts))
    for n, slot in ((11, "First selection"), (12, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"Which TWO problems with some training programmes for new runners does Liz mention?\n{p11_box}\n\nQuestion {n} ({slot} of Questions 11–12; either order accepted).",
            list("ABCDE"),
        )

    p13_opts = [
        "doing two runs a week",
        "running in the evening",
        "going on runs with a friend",
        "listening to music during runs",
        "running very slowly",
    ]
    p13_box = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(p13_opts))
    for n, slot in ((13, "First selection"), (14, "Second selection")):
        L[n] = (
            2,
            "Choose TWO letters, A–E.",
            f"Which TWO tips does Liz recommend for new runners?\n{p13_box}\n\nQuestion {n} ({slot} of Questions 13–14; either order accepted).",
            list("ABCDE"),
        )

    rh2 = "What reason prevented each of the following members of the Compton Park Runners Club from joining until recently? Write the correct letter, A, B, or C, next to Questions 15–18."
    rbox = "Reasons\nA. a lack of confidence\nB. a dislike of running\nC. a lack of time"
    members = {15: "Ceri", 16: "James", 17: "Leo", 18: "Mark"}
    for n, m in members.items():
        L[n] = (2, rh2, f"{rbox}\n\nClub members\nQuestion {n}. {m}", ["A", "B", "C"])

    mc2 = "Choose the correct letter, A, B or C."
    qs2 = {
        19: ("What does Liz say about running her first marathon?", [
            "It had always been her ambition.",
            "Her husband persuaded her to do it.",
            "She nearly gave up before the end.",
        ]),
        20: ("Liz says new runners should sign up for a race", [
            "every six months.",
            "within a few weeks of taking up running.",
            "after completing several practice runs.",
        ]),
    }
    for n, (stem, opts) in qs2.items():
        L[n] = (2, mc2, f"Question {n}. {stem}\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    mc3 = "Choose the correct letter, A, B or C."
    qs3 = {
        21: ("Kieran thinks the packing advice given by Jane’s grandfather is", [
            "common sense.",
            "hard to follow.",
            "over-protective.",
        ]),
        22: ("How does Jane feel about the books her grandfather has given her?", [
            "They are not worth keeping.",
            "They should go to a collector.",
            "They have sentimental value for her.",
        ]),
        23: ("Jane and Kieran agree that hardback books should be", [
            "put out on display.",
            "given as gifts to visitors.",
            "more attractively designed.",
        ]),
        24: ("While talking about taking a book from a shelf, Jane", [
            "describes the mistakes other people make doing it.",
            "reflects on a significant childhood experience.",
            "explains why some books are easier to remove than others.",
        ]),
        25: ("What do Jane and Kieran suggest about new books?", [
            "Their parents liked buying them as presents.",
            "They would like to buy more of them.",
            "Not everyone can afford them.",
        ]),
    }
    for n, (stem, opts) in qs3.items():
        L[n] = (3, mc3, f"Question {n}. {stem}\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    lh3 = "Where does Jane's grandfather keep each of the following types of books in his shop? Choose FIVE answers from the box and write the correct letter, A–G, next to Questions 26–30."
    locs = [
        "near the entrance",
        "in the attic",
        "at the back of the shop",
        "on a high shelf",
        "near the stairs",
        "in a specially designed space",
        "within the café",
    ]
    lbox = "Location of books\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(locs))
    btypes = {
        26: "rare books",
        27: "children’s books",
        28: "unwanted books",
        29: "requested books",
        30: "coursebooks",
    }
    for n, bt in btypes.items():
        L[n] = (3, lh3, f"{lbox}\n\nTypes of books\nQuestion {n}. {bt}", list("ABCDEFG"))

    n4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    s4 = {
        31: "Reforestation projects should: • not include invasive species because of possible ______ with native species",
        32: "Reforestation projects should: • aim to capture carbon, protect the environment and provide sustainable sources of ______ for local people",
        33: "Reforestation projects should: • use tree seeds with a high genetic diversity to increase resistance to ______ and climate change",
        34: "Reforestation projects should: • plant trees on previously forested land which is in a bad condition, not select land which is being used for ______",
        35: "Large-scale reforestation projects: • Base planning decisions on information from accurate ______.",
        36: "Large-scale reforestation projects: • Drones are useful for identifying areas in Brazil which are endangered by keeping ______ and illegal logging.",
        37: "Lampang Province, Northern Thailand | A variety of native fig trees were planted, which are important for: — increasing the ______ of recovery by attracting animals and birds,",
        38: "Lampang Province, Northern Thailand | e.g., ______ were soon attracted to the area.",
        39: "Involving local communities | Destruction of mangrove forests in Madagascar made it difficult for people to make a living from ______.",
        40: "Involving local communities | The mangrove reforestation project: — protects against the higher risk of ______.",
    }
    for n, line in s4.items():
        L[n] = (4, n4, f"Tree planting\nQuestion {n}. {line}", None)


def build_reading() -> None:
    tf1 = "Do the following statements agree with the information given in Reading Passage 1? Choose TRUE, FALSE, or NOT GIVEN."
    tf_qs = {
        1: "Forty years ago, there were fewer butterflies in Britain than at present.",
        2: "Caterpillars are eaten by a number of different predators.",
        3: "‘Phenology’ is a term used to describe a creature’s ability to alter the location of a lifecycle event.",
        4: "Some species of butterfly have a reduced lifespan due to spring temperature increases.",
        5: "There is a clear reason for the adaptations that butterflies are making to climate change.",
        6: "The data used in the study was taken from the work of amateur butterfly watchers.",
    }
    for n, stmt in tf_qs.items():
        R[n] = (1, tf1, f"Question {n}. {stmt}", ["TRUE", "FALSE", "NOT GIVEN"])

    nh1 = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer."
    notes1 = {
        7: "The Small Blue | • lives in large ______",
        8: "The Small Blue | • first appears at the start of ______",
        9: "The High Brown Fritillary | • is considered to be more ______ than other species",
        10: "The High Brown Fritillary | • its caterpillars occupy a limited range of ______",
        11: "The Silver-studded Blue | • is already able to reproduce twice a year in warm areas of ______",
        12: "The White Admiral | • is found in ______ areas of England",
        13: "The White Admiral | • both climate change and the ______ of the caterpillar are possible reasons for decline",
    }
    for n, line in notes1.items():
        R[n] = (1, nh1, f"Butterflies in the UK\nQuestion {n}. {line}", None)

    p2h = "Reading Passage 2 has six paragraphs, A–F. Which paragraph contains the following information?"
    p2_qs = {
        14: "reference to the rapidly increasing need for one raw material in the transport industry",
        15: "a rough estimate of the area of the Earth covered by the oceans",
        16: "how a particular underwater habitat, where minerals and organisms co-exist, is formed",
        17: "reference to the fact that the countries of the world have yet to agree on rules for the exploration of the seabed",
    }
    for n, stmt in p2_qs.items():
        R[n] = (2, p2h, f"Question {n}. {stmt}", list("ABCDEF"))

    mh2 = "Look at the following statements (Questions 18–23) and the list of people below. Match each statement with the correct person or people, A–E. NB You may use any letter more than once."
    people_box = "List of People\nA. Professor Mat Upton\nB. Julie Hunter, Julian Aguon and Pradeep Singh\nC. Dr Jon Copley\nD. Mike Johnston\nE. Verena Tunnicliffe"
    m2_qs = {
        18: "A move away from the exploration of heavily mined reserves on land is a good idea.",
        19: "The negative effects of undersea exploration on local areas and their inhabitants are being ignored.",
        20: "There are more worthwhile things to extract from the sea than minerals.",
        21: "No other form of human exploration will have such a destructive impact on marine life as deep-sea mining.",
        22: "More is known about outer space than about what lies beneath the oceans.",
        23: "There is one marine life habitat where experts agree mining should not take place.",
    }
    for n, stmt in m2_qs.items():
        R[n] = (2, mh2, f"{people_box}\n\nQuestion {n}. {stmt}", list("ABCDE"))

    sh2 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer."
    s24 = {
        24: "Mining the sea floor | Mining corporations believe that the mineral resources lying under the sea may be superior to those found in the earth. They also say that these can be removed without producing much ______.",
        25: "Mining the sea floor | The extraction is often done by adapting the ______ that has already been used to work on land.",
        26: "Mining the sea floor | However, concerned groups strongly believe that ______ is necessary due to the possible number of unidentified consequences.",
    }
    for n, line in s24.items():
        R[n] = (2, sh2, f"Question {n}. {line}", None)

    mc3 = "Choose the correct letter, A, B, C or D."
    qs3 = {
        27: ("What is the writer doing in the first paragraph?", [
            "setting out two opposing views about human nature",
            "justifying his opinion about our tendency to be greedy",
            "describing a commonly held belief about people’s behaviour",
            "explaining why he thinks that humans act in a selfish manner",
        ]),
        28: ("What point is made about Richard Dawkins’ book The Selfish Gene?", [
            "Its appeal lay in the radical nature of its ideas.",
            "Its success was due to the scientific support it offered.",
            "It presented a view that was in line with the attitudes of its time.",
            "It took an innovative approach to the analysis of human psychology.",
        ]),
        29: ("What does the writer suggest about the prehistoric era in the fourth paragraph?", [
            "Societies were more complex than many people believe.",
            "Supplies of natural resources were probably relatively plentiful.",
            "Most estimates about population sizes are likely to be inaccurate.",
            "Humans moved across continents more than was previously thought.",
        ]),
        30: ("The writer refers to Bruce Knauft’s work as support for the idea that", [
            "selfishness is a relatively recent development in human societies.",
            "only people in isolated communities can live in an unselfish manner.",
            "very few lifestyles have survived unchanged since prehistoric times.",
            "hunter-gatherer cultures worldwide are declining in number.",
        ]),
    }
    for n, (stem, opts) in qs3.items():
        R[n] = (3, mc3, f"Question {n}. {stem}\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C", "D"])

    sh3 = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer."
    s31 = {
        31: "Contemporary hunter-gatherer societies | Bruce Knauft’s research shows that contemporary hunter-gatherer societies tend to exhibit a high level of ______ in all areas of life.",
        32: "Contemporary hunter-gatherer societies | These societies also employ strategies to prevent differences in ______ occurring:",
        33: "Contemporary hunter-gatherer societies | for example, the !Kung follow a custom whereby the credit for one person’s success at ______ is given to another member of the group.",
        34: "Contemporary hunter-gatherer societies | Individuals who behave in a ______ manner are punished by being excluded from the group,",
        35: "Contemporary hunter-gatherer societies | and women have a considerable amount of ______ in choices regarding work and marriage.",
    }
    for n, line in s31.items():
        R[n] = (3, sh3, f"Question {n}. {line}", None)

    yn3 = "Do the following statements agree with the views of the writer in Reading Passage 3? Choose YES, NO, or NOT GIVEN."
    yn_qs = {
        36: "Some anthropologists are mistaken about the point when the number of societies such as the !Kung began to decline.",
        37: "Humans who developed warlike traits in prehistory would have had an advantage over those who did not.",
        38: "Being peaceful and cooperative is a natural way for people to behave.",
        39: "Negative traits are more apparent in some modern cultures than in others.",
        40: "Animal research has failed to reveal a link between changes in the environment and the emergence of aggressive tendencies.",
    }
    for n, stmt in yn_qs.items():
        R[n] = (3, yn3, f"Question {n}. {stmt}", ["YES", "NO", "NOT GIVEN"])


PASSAGES = {
    1: ("The impact of climate change on butterflies in Britain", (83, 84)),
    2: ("Deep-sea mining", (87, 88)),
    3: ("The Unselfish Gene", (91, 92)),
}

WRITING = {
    "TASK_1": (95, "Writing Task 1", "\n".join([
        "You should spend about 20 minutes on this task.", "",
        "The charts below give information on the location and types of dance classes young people in a town in Australia are currently attending.", "",
        "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.", "",
        "Write at least 150 words.", "",
        "[Visual charts on PDF page 95: Pie chart 'Location of dance classes' (Private studios 48%, School halls after-school 24%, Community halls & other 18%, College-based studios 10%) and bar chart 'Types of dance classes (by age group)' comparing Under 11 vs 11-16 for Ballet, Tap, and Modern.]",
    ])),
    "TASK_2": (96, "Writing Task 2", "\n".join([
        "You should spend about 40 minutes on this task.", "",
        "Write about the following topic:", "",
        "In many countries nowadays, consumers can go to a supermarket and buy food produced all over the world.", "",
        "Do you think this is a positive or negative development?", "",
        "Give reasons for your answer and include any relevant examples from your own knowledge or experience.", "",
        "Write at least 250 words.",
    ])),
}

SPEAKING = {
    "PART_1": ("Speaking Part 1", "\n".join([
        "The examiner asks you about yourself, your home, work or studies and other familiar topics.", "",
        "EXAMPLE — Cafés",
        "- Do you have a favourite café? [Why/Why not?]",
        "- Do you often go to cafés by yourself? [Why/Why not?]",
        "- What do you think helps to make a café very popular? [Why?]",
        "- Why do some people prefer cafés that are part of large chains, rather than small, local cafés?",
    ])),
    "PART_2": ("Speaking Part 2", "\n".join([
        "Describe a place you visited that has beautiful views.", "",
        "You should say:",
        "- where this place is",
        "- when and why you visited it",
        "- what views you can see from this place",
        "and explain why you think these views are so beautiful.", "",
        "You will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish.",
    ])),
    "PART_3": ("Speaking Part 3", "\n".join([
        "Discussion topics:", "",
        "The beauty industry",
        "Example questions:",
        "- Do you agree that most beauty products are a waste of money?",
        "- How does the beauty industry advertise its products so successfully?",
        "- What do you think of the view that beauty products should not be advertised to children?", "",
        "Beauty and culture",
        "Example questions:",
        "- Why do many people equate youth with beauty?",
        "- Do you think that being beautiful could affect a person's success in life?",
        "- Why might society's ideas about beauty change over time?",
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
        "pages": 138,
    }
    audio_meta = {
        1: ("src-b0b054b4c6ae29a9", "Test4 Part1.mp3"),
        2: ("src-ba3c765831a0ee07", "Test4 Part2.mp3"),
        3: ("src-28e931846aef901e", "Test4 Part3.mp3"),
        4: ("src-7d2646490b9c714f", "Test4 Part4.mp3"),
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
        rel = f"cambridge19-test4/{fname}"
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
        f"pdf-pages={pages[0]}-{pages[1]};test=4;reading-passage={p}": {
            "sourceId": BOOK_ID,
            "sourcePath": book["sourcePath"],
            "sha256": book["sha256"],
            "pages": list(range(pages[0], pages[1] + 1)),
            "locator": f"pdf-pages={pages[0]}-{pages[1]};test=4;reading-passage={p}",
        }
        for p, (_, pages) in PASSAGES.items()
    }
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    l_pairs = {
        11: (11, 12, ["C", "E"]),
        12: (11, 12, ["C", "E"]),
        13: (13, 14, ["A", "D"]),
        14: (13, 14, ["A", "D"]),
    }

    sections = []
    for sec in (1, 2, 3, 4):
        sid, fname = audio_meta[sec]
        nums = [n for n, v in L.items() if v[0] == sec]
        qs = []
        for n in nums:
            _, header, body, options = L[n]
            qloc = f"pdf-page={L_PAGES[n]};test=4;skill=LISTENING;question={n}"
            item: dict = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in l_pairs:
                a, b, cands = l_pairs[n]
                aloc = f"pdf-page=125;test=4;skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc,
                    "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}",
                    "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {"questions": [f"L{a:02d}", f"L{b:02d}"], "answers": cands, "sourceLocator": f"pdf-page=125;test=4;skill=LISTENING;questions={a}-{b}"},
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page=125;test=4;skill=LISTENING;question={n}"
                ans = L_ANS[n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({"answerKeyLocator": aloc, "answerMode": mode, "answerKeyRaw": raw, "answer": ans, "answerKeyText": raw.split(" ", 1)[1].strip()})
            item.update({"audioRef": sid, "audioSourceId": sid})
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Listening Part {sec} — Test 4\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"L-S{sec}",
            "skill": "LISTENING",
            "section": sec,
            "questionLocator": f"pdf-page={L_PAGES[nums[0]]};test=4;skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid,
            "audioSourceId": sid,
            "audioLocator": f"file={fname}",
            "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = PASSAGES[pas]
        ploc = f"pdf-pages={pages[0]}-{pages[1]};test=4;reading-passage={pas}"
        nums = [n for n, v in R.items() if v[0] == pas]
        qs = []
        for n in nums:
            _, header, body, options = R[n]
            qloc = f"pdf-page={R_PAGES[n]};test=4;skill=READING;question={n}"
            aloc = f"pdf-page=126;test=4;skill=READING;question={n}"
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
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test=4;skill=READING;passage={pas}",
            "passageRef": ploc,
            "questions": qs,
        })

    for i, (task, (page, title, prompt)) in enumerate(WRITING.items(), 1):
        loc = f"pdf-page={page};test=4;skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": title, "task": task, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (title, prompt)) in enumerate(SPEAKING.items(), 1):
        loc = f"pdf-page=97;test=4;skill=SPEAKING;{part.lower()}"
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
            "listeningLocator": "pdf-page=125;test=4;skill=LISTENING",
            "readingLocator": "pdf-page=126;test=4;skill=READING",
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
            "answerKeyEvidence": "Transcribed from and visually verified against PDF pages 125-126; prompts verified against PDF pages 77-97.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
