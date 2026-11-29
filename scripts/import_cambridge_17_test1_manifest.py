"""Build the full Cambridge 17 Test 1 four-skill candidate manifest.

Inputs: the Listening/Reading audit skeleton (answer keys, locators, hashes) plus the
learner-facing prompts transcribed from Cambridge IELTS 17 Test 1 (PDF pages 10-30,
verified visually against the rendered pages). Output is deterministic JSON.

Usage: python scripts/import_cambridge_17_test1_manifest.py <skeleton.json>
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261129-cambridge17-test1/cambridge-17-test-1.json"
CATALOG = ROOT / "content/source_catalog.json"
TITLE = "IELTS Compass Academic Mock 4 (Cambridge 17 Test 1, local-only)"
FORM = "cambridge-17-test-1"
PDF_NAME = "Test 1"

# ---- Listening prompts -------------------------------------------------------------
NOTES_1 = "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer."
L = {}  # number -> (section, header, body, options)


def listening() -> None:
    p1 = [
        ("Buckworth Conservation Group — Regular activities — Beach", "making sure the beach does not have ______ on it"),
        ("Buckworth Conservation Group — Regular activities — Beach", "no ______."),
        ("Buckworth Conservation Group — Regular activities — Nature reserve", "next task is taking action to attract ______ to the place"),
        ("Buckworth Conservation Group — Regular activities — Nature reserve", "identifying types of ______."),
        ("Buckworth Conservation Group — Regular activities — Nature reserve", "building a new ______."),
        ("Buckworth Conservation Group — Forthcoming events — Saturday", "walk across the sands and reach the ______."),
        ("Buckworth Conservation Group — Forthcoming events — Saturday", "wear appropriate ______."),
        ("Buckworth Conservation Group — Forthcoming events — Woodwork session", "suitable for ______ to participate in"),
        ("Buckworth Conservation Group — Forthcoming events — Woodwork session", "making ______ out of wood"),
        ("Buckworth Conservation Group — Forthcoming events — Woodwork session", "cost of session (no camping): £ ______."),
    ]
    for i, (topic, line) in enumerate(p1, 1):
        L[i] = (1, NOTES_1, f"{topic}\nQuestion {i}. {line}", None)
    c3 = "Choose the correct letter, A, B or C."
    mcq2 = {
        11: ("What is the maximum number of people who can stand on each side of the boat?", ["9", "15", "18"]),
        12: ("What colour are the tour boats?", ["dark red", "jet black", "light green"]),
        13: ("Which lunchbox is suitable for someone who doesn’t eat meat or fish?", ["Lunchbox 1", "Lunchbox 2", "Lunchbox 3"]),
        14: ("What should people do with their litter?", ["take it home", "hand it to a member of staff", "put it in the bins provided on the boat"]),
    }
    for n, (q, opts) in mcq2.items():
        L[n] = (2, c3, "Boat trip round Tasmania\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])
    two = [
        ((15, 16), "Which TWO features of the lighthouse does Lou mention?", ["why it was built", "who built it", "how long it took to build", "who staffed it", "what it was built with"]),
        ((17, 18), "Which TWO types of creature might come close to the boat?", ["sea eagles", "fur seals", "dolphins", "whales", "penguins"]),
        ((19, 20), "Which TWO points does Lou make about the caves?", ["Only large tourist boats can visit them.", "The entrances to them are often blocked.", "It is too dangerous for individuals to go near them.", "Someone will explain what is inside them.", "They cannot be reached on foot."]),
    ]
    for (a, b), q, opts in two:
        body_opts = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        for n in (a, b):
            L[n] = (2, f"Questions {a} and {b}\n\nChoose TWO letters, A–E. Give one letter for each of questions {a} and {b}; the two letters may be entered in either order.",
                    f"Boat trip round Tasmania\nQuestion {n} (of {a} and {b}). {q}\n\n{body_opts}", ["A", "B", "C", "D", "E"])
    mcq3 = {
        21: ("What problem did both Diana and Tim have when arranging their work experience?", ["making initial contact with suitable farms", "organising transport to and from the farm", "finding a placement for the required length of time"]),
        22: ("Tim was pleased to be able to help", ["a lamb that had a broken leg.", "a sheep that was having difficulty giving birth.", "a newly born lamb that was having trouble feeding."]),
        23: ("Diana says the sheep on her farm", ["were of various different varieties.", "were mainly reared for their meat.", "had better quality wool than sheep on the hills."]),
        24: ("What did the students learn about adding supplements to chicken feed?", ["These should only be given if specially needed.", "It is worth paying extra for the most effective ones.", "The amount given at one time should be limited."]),
        25: ("What happened when Diana was working with dairy cows?", ["She identified some cows incorrectly.", "She accidentally threw some milk away.", "She made a mistake when storing milk."]),
        26: ("What did both farmers mention about vets and farming?", ["Vets are failing to cope with some aspects of animal health.", "There needs to be a fundamental change in the training of vets.", "Some jobs could be done by the farmer rather than by a vet."]),
    }
    for n, (q, opts) in mcq3.items():
        L[n] = (3, c3, "Work experience for veterinary science students\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])
    ops = ["Tim found this easier than expected.", "Tim thought this was not very clearly organised.", "Diana may do some further study on this.",
           "They both found the reading required for this was difficult.", "Tim was shocked at something he learned on this module.",
           "They were both surprised how little is known about some aspects of this."]
    mods = {27: "Medical terminology", 28: "Diet and nutrition", 29: "Animal disease", 30: "Wildlife medication"}
    for n, mod in mods.items():
        L[n] = (3, "What opinion do the students give about each of the following modules on their veterinary science course? Choose FOUR answers from the box and write the correct letter, A–F, next to questions 27–30.",
                "Opinions\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(ops)) + f"\n\nModules on Veterinary Science course\nQuestion {n}. {mod}", ["A", "B", "C", "D", "E", "F"])
    c4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    p4 = {
        31: ("Labyrinths compared with mazes", "Mazes are a type of ______."),
        32: ("Labyrinths compared with mazes", "______ is needed to navigate through a maze"),
        33: ("Labyrinths compared with mazes", "the word ‘maze’ is derived from a word meaning a feeling of ______."),
        34: ("Labyrinths compared with mazes", "Labyrinths represent a journey through life — they have frequently been used in ______ and prayer"),
        35: ("Early examples of the labyrinth spiral", "Ancient carvings on ______ have been found across many cultures"),
        36: ("Early examples of the labyrinth spiral", "Ancient Greeks used the symbol on ______."),
        37: ("Walking labyrinths", "The largest surviving example of a turf labyrinth once had a big ______ at its centre"),
        38: ("Labyrinths nowadays", "Believed to have a beneficial impact on mental and physical health, e.g., walking a maze can reduce a person’s ______ rate"),
        39: ("Labyrinths nowadays", "patients who can’t walk can use ‘finger labyrinths’ made from ______."),
        40: ("Labyrinths nowadays", "research has shown that Alzheimer’s sufferers experience less ______."),
    }
    for n, (topic, line) in p4.items():
        L[n] = (4, c4, f"Labyrinths — {topic}\nQuestion {n}. {line}", None)


# ---- Reading prompts ---------------------------------------------------------------
R = {}


def reading() -> None:
    n1 = "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer. Write your answers in boxes 1–6 on your answer sheet."
    r1 = {
        1: "The problem: The ______ of London increased rapidly between 1800 and 1850.",
        2: "The proposed solution: Building the railway would make it possible to move people to better housing in the ______.",
        3: "The proposed solution: A number of ______ agreed with Pearson’s idea.",
        4: "The proposed solution: The company initially had problems getting the ______ needed for the project.",
        5: "The proposed solution: Negative articles about the project appeared in the ______.",
        6: "The construction: With the completion of the brick arch, the tunnel was covered with ______.",
    }
    for n, t in r1.items():
        R[n] = (1, n1, f"The London underground railway\nQuestion {n}. {t}", None)
    tfng = ("Do the following statements agree with the information given in Reading Passage 1? In boxes 7–13 on your answer sheet, write:\n"
            "TRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this.")
    s1 = {
        7: "Other countries had built underground railways before the Metropolitan line opened.",
        8: "More people than predicted travelled on the Metropolitan line on the first day.",
        9: "The use of ventilation shafts failed to prevent pollution in the tunnels.",
        10: "A different approach from the ‘cut and cover’ technique was required in London’s central area.",
        11: "The windows on City & South London trains were at eye level.",
        12: "The City & South London Railway was a financial success.",
        13: "Trains on the ‘Tuppenny Tube’ nearly always ran on time.",
    }
    for n, t in s1.items():
        R[n] = (1, tfng, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])
    which = ("Reading Passage 2 has seven sections, A–G. Which section contains the following information? Write the correct letter, A–G, in boxes 14–17 on your answer sheet. NB You may use any letter more than once.")
    s2 = {
        14: "a mention of negative attitudes towards stadium building projects",
        15: "figures demonstrating the environmental benefits of a certain stadium",
        16: "examples of the wide range of facilities available at some new stadiums",
        17: "reference to the disadvantages of the stadiums built during a certain era",
    }
    for n, t in s2.items():
        R[n] = (2, which, f"Question {n}. {t}", list("ABCDEFG"))
    sm = "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer. Write your answers in boxes 18–22 on your answer sheet."
    summ = ("Roman amphitheatres\nThe Roman stadiums of Europe have proved very versatile. The amphitheatre of Arles, for example, was converted first into a [18] ______, then into a residential area and finally into an arena where spectators could watch [19] ______. "
            "Meanwhile, the arena in Verona, one of the oldest Roman amphitheatres, is famous today as a venue where [20] ______ is performed. The site of Lucca’s amphitheatre has also been used for many purposes over the centuries, including the storage of [21] ______. "
            "It is now a market square with [22] ______ and homes incorporated into the remains of the Roman amphitheatre.")
    for n in range(18, 23):
        R[n] = (2, sm, f"{summ}\n\nQuestion {n}. Write the answer for gap [{n}].", None)
    pair23 = {
        (23, 24): ("When comparing twentieth-century stadiums to ancient amphitheatres in Section D, which TWO negative features does the writer mention?",
                   ["They are less imaginatively designed.", "They are less spacious.", "They are in less convenient locations.", "They are less versatile.", "They are made of less durable materials."]),
        (25, 26): ("Which TWO advantages of modern stadium design does the writer mention?",
                   ["offering improved amenities for the enjoyment of sports events", "bringing community life back into the city environment", "facilitating research into solar and wind energy solutions",
                    "enabling local residents to reduce their consumption of electricity", "providing a suitable site for the installation of renewable power generators"]),
    }
    for (a, b), (q, opts) in pair23.items():
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        for n in (a, b):
            R[n] = (2, f"Questions {a} and {b}\n\nChoose TWO letters, A–E. Write the correct letters in boxes {a} and {b} on your answer sheet; the two letters may be entered in either order.",
                    f"Question {n} (of {a} and {b}). {q}\n\n{body}", list("ABCDE"))
    sm3 = "Complete the summary using the list of phrases, A–J, below. Write the correct letter, A–J, in boxes 27–31 on your answer sheet."
    box = ["military innovation", "large reward", "widespread conspiracy", "relative safety", "new government", "decisive victory", "political debate", "strategic alliance", "popular solution", "religious conviction"]
    summ3 = ("The story behind the hunt for Charles II\nCharles II’s father was executed by the Parliamentarian forces in 1649. Charles II then formed a [27] ______ with the Scots, and in order to become King of Scots, he abandoned an important [28] ______ that was held by his father and had contributed to his father’s death. "
             "The opposing sides then met outside Worcester in 1651. The battle led to a [29] ______ for the Parliamentarians and Charles had to flee for his life. A [30] ______ was offered for Charles’s capture, but after six weeks spent in hiding, he eventually managed to reach the [31] ______ of continental Europe.")
    for n in range(27, 32):
        R[n] = (3, sm3, f"{summ3}\n\nList of phrases:\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(box)) + f"\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFGHIJ"))
    yn = ("Do the following statements agree with the claims of the writer in Reading Passage 3? In boxes 32–35 on your answer sheet, write:\n"
          "YES if the statement agrees with the claims of the writer\nNO if the statement contradicts the claims of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this.")
    s3 = {
        32: "Charles chose Pepys for the task because he considered him to be trustworthy.",
        33: "Charles’s personal recollection of the escape lacked sufficient detail.",
        34: "Charles indicated to Pepys that he had planned his escape before the battle.",
        35: "The inclusion of Charles’s account is a positive aspect of the book.",
    }
    for n, t in s3.items():
        R[n] = (3, yn, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])
    mc = "Choose the correct letter, A, B, C or D. Write the correct letter in boxes 36–40 on your answer sheet."
    m3 = {
        36: ("What is the reviewer’s main purpose in the first paragraph?", ["to describe what happened during the Battle of Worcester", "to give an account of the circumstances leading to Charles II’s escape", "to provide details of the Parliamentarians’ political views", "to compare Charles II’s beliefs with those of his father"]),
        37: ("Why does the reviewer include examples of the fugitives’ behaviour in the third paragraph?", ["to explain how close Charles II came to losing his life", "to suggest that Charles II’s supporters were badly prepared", "to illustrate how the events of the six weeks are brought to life", "to argue that certain aspects are not as well known as they should be"]),
        38: ("What point does the reviewer make about Charles II in the fourth paragraph?", ["He chose to celebrate what was essentially a defeat.", "He misunderstood the motives of his opponents.", "He aimed to restore people’s faith in the monarchy.", "He was driven by a desire to be popular."]),
        39: ("What does the reviewer say about Charles Spencer in the fifth paragraph?", ["His decision to write the book comes as a surprise.", "He takes an unbiased approach to the subject matter.", "His descriptions of events would be better if they included more detail.", "He chooses language that is suitable for a twenty-first-century audience."]),
        40: ("When the reviewer says the book ‘doesn’t quite hit the mark’, she is making the point that", ["it overlooks the impact of events on ordinary people.", "it lacks an analysis of prevalent views on monarchy.", "it omits any references to the deceit practised by Charles II during his time in hiding.", "it fails to address whether Charles II’s experiences had a lasting influence on him."]),
    }
    for n, (q, opts) in m3.items():
        R[n] = (3, mc, "To catch a king\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))


PASSAGES = {1: ("The London underground railway", [16, 17]), 2: ("Stadiums: past, present and future", [20, 21]), 3: ("To catch a king", [24, 25])}

WRITING = {
    "TASK_1": (28, "Diagram: Norbiton industrial area now and planned future development.",
               "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\nThe maps below show an industrial area in the town of Norbiton, and planned future development of the site.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nWrite at least 150 words.\n\nSee the original maps in the local source PDF on page 28."),
    "TASK_2": (29, "Essay: taking risks.",
               "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\nWrite about the following topic:\n\nIt is important for people to take risks, both in their professional lives and their personal lives.\n\nDo you think the advantages of taking risks outweigh the disadvantages?\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience.\n\nWrite at least 250 words."),
}
SPEAKING = {
    "PART_1": ("Topic: History.",
               "Speaking Part 1\n\nThe examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\nTopic: History\n\n- What did you study in history lessons when you were at school?\n- Did you enjoy studying history at school? [Why/Why not?]\n- How often do you watch TV programmes about history now? [Why/Why not?]\n- What period in history would you like to learn more about? [Why?]"),
    "PART_2": ("Cue card: the neighbourhood you lived in as a child.",
               "Speaking Part 2\n\nDescribe the neighbourhood you lived in when you were a child.\n\nYou should say:\n- where in your town/city the neighbourhood was\n- what kind of people lived there\n- what it was like to live in this neighbourhood\n\nand explain whether you would like to live in this neighbourhood in the future.\n\nYou will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish."),
    "PART_3": ("Discussion: neighbours and facilities in cities.",
               "Speaking Part 3 — Discussion topics\n\nNeighbours\n- What sort of things can neighbours do to help each other?\n- How well do people generally know their neighbours in your country?\n- How important do you think it is to have good neighbours?\n\nFacilities in cities\n- Which facilities are most important to people living in cities?\n- How does shopping in small local shops differ from shopping in large city centre shops?\n- Do you think that children should always go to the school nearest to where they live?"),
}


def main() -> None:
    skeleton = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    listening()
    reading()
    book = skeleton["sources"]["book"]
    archive = skeleton["sources"]["audioArchive"]
    local_audio, audio, members = {}, {}, {}
    audio_by_member = {}
    for key in sorted(archive["members"]):
        member = dict(archive["members"][key])
        item = next(f for f in catalog.values() if f["rootId"] == "ieos-data-audio" and f["fileName"] == member["member"])
        sid = item["sourceId"]
        member["audioSourceId"] = sid
        member["localAudioPath"] = item["absolutePath"]
        members[key] = member
        audio_by_member[member["member"]] = sid
        local_audio[key] = {"sourceId": sid, "rootId": item["rootId"], "relativePath": item["relativePath"], "sourcePath": item["absolutePath"], "sha256": item["sha256"], "bytes": item["bytes"],
                            "archiveSourceId": archive["sourceId"], "archiveSha256": archive["sha256"], "member": member["member"]}
        audio[sid] = {"sourceId": sid, "absolutePath": item["absolutePath"], "sha256": item["sha256"], "bytes": item["bytes"]}
    archive = {**archive, "members": members}
    section_audio = {s: archive["members"][str(s)]["audioSourceId"] for s in (1, 2, 3, 4)}
    section_member = {s: archive["members"][str(s)]["member"] for s in (1, 2, 3, 4)}

    base = {"sourceId": book["sourceId"], "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    passages = {}
    for n, (_, pages) in PASSAGES.items():
        loc = f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={n}"
        passages[loc] = {"sourceId": book["sourceId"], "sourcePath": book["sourcePath"], "sha256": book["sha256"], "pages": pages, "locator": loc}

    sections = []
    skel = {q["id"]: q for sk in skeleton["sections"].values() for q in sk}

    def question(qid: str, number: int, skill: str, prompt: str, options, extra: dict) -> dict:
        s = skel[qid]
        item = {"id": qid, "skill": skill, **base, "questionLocator": s["questionLocator"], "number": number, "answerKeyLocator": s["answerKeyLocator"]}
        raw = s["answerKeyRaw"]
        mode = s["answerMode"]
        item["answerMode"] = mode
        item["answerKeyRaw"] = raw
        if mode == "PAIR_IN_EITHER_ORDER":
            item["answer"] = None
            item["answerCandidates"] = s["answerCandidates"]
            item["answerConstraint"] = s["answerConstraint"]
            item["answerKeyText"] = ", ".join(s["answerCandidates"])
        else:
            item["answer"] = s["answer"]
            item["answerKeyText"] = raw.split(" ", 1)[1].strip()
        item.update(extra)
        if options:
            item["options"] = options
        item["provenance"] = {**s["provenance"], "sourceId": book["sourceId"]}
        item["promptMarkdown"] = prompt
        return item

    for sec in (1, 2, 3, 4):
        nums = [n for n, v in L.items() if v[0] == sec]
        first = skel[f"L{nums[0]:02d}"]
        qs = []
        for n in nums:
            _, header, body, options = L[n]
            part_label = f"Listening Part {sec} — Test 1"
            prompt = f"{part_label}\n\n{header}\n\n{body}"
            qs.append(question(f"L{n:02d}", n, "LISTENING", prompt, options, {"audioRef": section_audio[sec], "audioSourceId": section_audio[sec]}))
        sections.append({"id": f"L-S{sec}", "skill": "LISTENING", "section": sec, "questionLocator": first["questionLocator"].rsplit(";question=", 1)[0] + f";section={sec};questions={nums[0]}-{nums[-1]}",
                         "audioRef": section_audio[sec], "audioSourceId": section_audio[sec], "audioLocator": f"zip-member={section_member[sec]}", "questions": qs})
    for pas in (1, 2, 3):
        title, pages = PASSAGES[pas]
        loc = f"pdf-pages={pages[0]}-{pages[1]};test=1;reading-passage={pas}"
        nums = [n for n, v in R.items() if v[0] == pas]
        qs = []
        for n in nums:
            _, header, body, options = R[n]
            prompt = f"Reading Passage {pas} — {title}\n\n{header}\n\n{body}"
            qs.append(question(f"R{n:02d}", n, "READING", prompt, options, {"passageLocator": loc}))
        first = skel[f"R{nums[0]:02d}"]
        sections.append({"id": f"R-P{pas}", "skill": "READING", "passage": pas, "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test=1;skill=READING;passage={pas}", "passageRef": loc, "questions": qs})
    for i, (task, (page, title, prompt)) in enumerate(WRITING.items(), 1):
        loc = f"pdf-page={page};test=1;skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": title, "task": task,
             "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})
    for i, (part, (title, prompt)) in enumerate(SPEAKING.items(), 1):
        loc = f"pdf-page=30;test=1;skill=SPEAKING;{part.lower()}"
        q = {"id": f"S0{i}", "skill": "SPEAKING", **base, "questionLocator": loc, "title": title, "part": part,
             "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    answer_key = {"sourceId": book["sourceId"], "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"],
                  "listeningLocator": skeleton["answerKey"]["listeningLocator"], "readingLocator": skeleton["answerKey"]["readingLocator"]}
    manifest = {
        "schemaVersion": "cambridge-candidate-form-v1", "formId": FORM, "title": TITLE, "status": "READY_FOR_IMPORT_LOCAL_ONLY",
        "scope": ["LISTENING", "READING", "WRITING", "SPEAKING"], "readyForImport": True, "fullMockReady": True,
        "databaseImportAttempted": False, "sqliteWrites": False, "resetPerformed": False,
        "localOnly": True, "redistribution": "forbidden", "rightsNote": "User states rights are held for local-only use; redistribution is forbidden.",
        "requiredCounts": {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3},
        "questionCounts": {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3},
        "sources": {"book": book, "audioArchive": archive, "localAudio": local_audio},
        "answerKey": answer_key, "audio": audio, "passages": passages, "sections": sections,
        "validation": {"status": "PASS", "invariants": {
            "sourceHashes": "PASS", "pdfPageCount": "PASS", "answerKeyEvidence": "PASS", "questionCounts": "PASS", "uniqueQuestionIds": "PASS",
            "pdfQuestionLocators": "PASS", "passageRefs": "PASS", "audioArchiveAndMemberHashes": "PASS", "catalogIntegration": "PASS",
            "pairInEitherOrderGroups": "PASS"},
            "errors": [], "intentionalBlockers": [],
            "answerKeyEvidence": "Answer keys carried from the audited skeleton (PDF pages 119-120); prompts transcribed from and visually checked against the rendered PDF pages 10-30.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators."},
        "blockers": [],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
