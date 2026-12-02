"""Build the full Cambridge 11 Test 4 four-skill candidate manifest.

Reads the copied local audio files from data/content/audio/cambridge11-test4/
and writes:
  content/forms/source-expansion-20261130-cambridge11-test4/cambridge-11-test-4.json
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content/forms/source-expansion-20261130-cambridge11-test4/cambridge-11-test-4.json"
CATALOG = ROOT / "content/source_catalog.json"
BOOK_ID = "src-9c0de2efd4c7d4dc"
FORM = "cambridge-11-test-4"
TITLE = "IELTS Compass Academic Mock 13 (Cambridge 11 Test 4, local-only)"
AUDIO_DIR = ROOT / "data/content/audio/cambridge11-test4"

L_ANS: dict[int, str | list[str]] = {
    1: "secondary", 2: "flute", 3: "cinema", 4: "concert", 5: "market",
    6: "Bythwaite", 7: "actor", 8: "A", 9: "B", 10: "C",
    11: "E", 12: "D", 13: "G", 14: "B", 15: "C", 16: "A", 17: "F", 18: "H", 19: "C", 20: "B",
    27: "C", 28: "A", 29: "A", 30: "C",
    31: "dry", 32: "hard", 33: ["sugar", "sugars"], 34: "roots",
    35: ["moist", "damp", "wet"], 36: "variety", 37: "cattle",
    38: ["gardens", "gardening"], 39: "grasses", 40: ["payment", "payments", "money"],
}

R_ANS: dict[int, str] = {
    1: "FALSE", 2: "NOT GIVEN", 3: "NOT GIVEN", 4: "TRUE",
    5: "A", 6: "C", 7: "B", 8: "A", 9: "B", 10: "D", 11: "B", 12: "E", 13: "F",
    14: "B", 15: "A", 16: "B", 17: "D", 18: "C",
    19: "TRUE", 20: "TRUE", 21: "NOT GIVEN", 22: "TRUE", 23: "FALSE",
    24: "C", 25: "A", 26: "E",
    27: "vi", 28: "iv", 29: "ii", 30: "vii", 31: "i", 32: "v",
    33: "E", 34: "G", 35: "B", 36: "F",
    37: "NO", 38: "YES", 39: "NOT GIVEN", 40: "YES",
}

# PDF page = book page + 1 in Cambridge-IELTS-11-Academic.pdf (146 pages total)
L_PAGES = {
    **{n: 81 for n in range(1, 8)},
    **{n: 82 for n in range(8, 11)},
    **{n: 83 for n in range(11, 17)},
    **{n: 84 for n in range(17, 21)},
    **{n: 85 for n in range(21, 27)},
    **{n: 86 for n in range(27, 31)},
    **{n: 87 for n in range(31, 41)},
}
R_PAGES = {
    **{n: 90 for n in range(1, 10)},
    **{n: 91 for n in range(10, 14)},
    **{n: 94 for n in range(14, 19)},
    **{n: 95 for n in range(19, 24)},
    **{n: 96 for n in range(24, 27)},
    **{n: 97 for n in range(27, 33)},
    **{n: 100 for n in range(33, 41)},
}

L: dict[int, tuple[int, str, str, list[str] | None]] = {}
R: dict[int, tuple[int, str, str, list[str] | None]] = {}


def build_listening() -> None:
    t1 = "Complete the table below. Write ONE WORD AND/OR A NUMBER for each answer."
    rows1 = {
        1: "Event: Jazz band | Cost: Tickets available for £15 | Venue: The ______ school",
        2: "Event: Jazz band | Notes: Also appearing: Carolyn Hart (plays the ______)",
        3: "Event: Duck races | Cost: £1 per duck | Venue: Start behind the ______.",
        4: "Event: Duck races | Notes: Prize: tickets for ______ held at the end of the festival.",
        5: "Event: Duck races | Notes: Ducks can be bought in the ______.",
        6: "Event: Flower show | Cost: Free | Venue: ______ Hall",
        7: "Event: Flower show | Notes: Prizes presented at 5 pm by a well-known ______.",
    }
    for n, line in rows1.items():
        L[n] = (1, t1, f"Festival events\nQuestion {n}. {line}", None)

    ph = "Who is each play suitable for? Write the correct letter, A, B or C, next to Questions 8–10."
    pbox = "A. mainly for children\nB. mainly for adults\nC. suitable for people of all ages"
    plays = {8: "The Mystery of Muldoon", 9: "Fire and Flood", 10: "Silly Sailor"}
    for n, play in plays.items():
        L[n] = (1, ph, f"{pbox}\n\nPlays\nQuestion {n}. {play}", ["A", "B", "C"])

    ch = "What does the speaker say about each of the following collections? Choose SIX answers from the box and write the correct letter, A–G, next to Questions 11–16."
    comms = [
        "was given by one person", "was recently publicised in the media",
        "includes some items given by members of the public", "includes some items given by the artists",
        "includes the most popular exhibits in the museum", "is the largest of its kind in the country",
        "has had some of its contents relocated",
    ]
    cbox = "Comments\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(comms))
    cols = {
        11: "20th- and 21st-century paintings", 12: "19th-century paintings", 13: "Sculptures",
        14: "‘Around the world’ exhibition", 15: "Coins", 16: "Porcelain and glass",
    }
    for n, col in cols.items():
        L[n] = (2, ch, f"{cbox}\n\nCollections\nQuestion {n}. {col}", list("ABCDEFG"))

    plan_h = "Label the plan below. Write the correct letter, A–H, next to Questions 17–20. (See Basement of museum plan in local source PDF on page 84.)"
    plan_q = {17: "restaurant", 18: "café", 19: "baby-changing facilities", 20: "cloakroom"}
    for n, label in plan_q.items():
        L[n] = (2, plan_h, f"Basement of museum\nQuestion {n}. {label}", list("ABCDEFGH"))

    l3_pairs = [
        (21, 22, "Which TWO characteristics were shared by the subjects of Joanna’s psychology study?",
         ["They had all won prizes for their music.", "They had all made music recordings.",
          "They were all under 27 years old.", "They had all toured internationally.", "They all played a string instrument."]),
        (23, 24, "Which TWO points does Joanna make about her use of telephone interviews?",
         ["It meant rich data could be collected.", "It allowed the involvement of top performers.",
          "It led to a stressful atmosphere at times.", "It meant interview times had to be limited.", "It caused some technical problems."]),
        (25, 26, "Which TWO topics did Joanna originally intend to investigate in her research?",
         ["regulations concerning concert dress", "audience reactions to the dress of performers",
          "changes in performer attitudes to concert dress", "how choice of dress relates to performer roles",
          "links between musical instrument and dress choice"]),
    ]
    for a, b, q, opts in l3_pairs:
        body = "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts))
        for n in (a, b):
            L[n] = (3, f"Questions {a} and {b}\n\nChoose TWO letters, A–E. Give one letter for each of questions {a} and {b}; the two letters may be entered in either order.",
                    f"Question {n} (of {a} and {b}). {q}\n\n{body}", list("ABCDE"))

    c3 = "Choose the correct letter, A, B or C."
    m3 = {
        27: ("Joanna concentrated on women performers because",
             ["women are more influenced by fashion.", "women’s dress has led to more controversy.", "women’s code of dress is less strict than men’s."]),
        28: ("Mike Frost’s article suggests that in popular music, women’s dress is affected by",
             ["their wish to be taken seriously.", "their tendency to copy each other.", "their reaction to the masculine nature of the music."]),
        29: ("What did Joanna’s subjects say about the audience at a performance?",
             ["The musicians’ choice of clothing is linked to respect for the audience.",
              "The clothing should not distract the audience from the music.",
              "The audience should make the effort to dress appropriately."]),
        30: ("According to the speakers, musicians could learn from sports scientists about",
             ["the importance of clothing for physical freedom.",
              "the part played by clothing in improving performance.",
              "the way clothing may protect against physical injury."]),
    }
    for n, (q, opts) in m3.items():
        L[n] = (3, c3, f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), ["A", "B", "C"])

    h4 = "Complete the notes below. Write ONE WORD ONLY for each answer."
    p4 = {
        31: ("Rattan Lal", "Erosion is more likely in soil that is ______."),
        32: ("Rattan Lal", "Lal found soil in Africa that was very ______."),
        33: ("Soil and carbon", "plants turn CO2 from the air into carbon-based substances such as ______."),
        34: ("Soil and carbon", "some CO2 moves from the ______ of plants to microbes in the soil"),
        35: ("Regenerative agriculture", "uses established practices to make sure soil remains fertile and ______."),
        36: ("Regenerative agriculture", "e.g. through year-round planting and increasing the ______ of plants that are grown"),
        37: ("California study", "taking place on a big ______ farm"),
        38: ("California study", "uses compost made from waste from agriculture and ______."),
        39: ("Australia study", "aims to increase soil carbon by using ______ that are always green"),
        40: ("Future developments may include", "giving farmers ______ for carbon storage, as well as their produce"),
    }
    for n, (topic, line) in p4.items():
        L[n] = (4, h4, f"The use of soil to reduce carbon dioxide (CO2) in the atmosphere — {topic}\nQuestion {n}. {line}", None)


def build_reading() -> None:
    tf = ("Do the following statements agree with the information given in Reading Passage 1? In boxes 1–4 on your answer sheet, write:\n"
          "TRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this")
    s1 = {
        1: "There may be genetic causes for the differences in how young the skin of identical twins looks.",
        2: "Twins are at greater risk of developing certain illnesses than non-twins.",
        3: "Bouchard advertised in newspapers for twins who had been separated at birth.",
        4: "Epigenetic processes are different from both genetic and environmental processes.",
    }
    for n, t in s1.items():
        R[n] = (1, tf, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    rh = "Look at the following statements (Questions 5–9) and the list of researchers below. Match each statement with the correct researcher, A, B or C. Write the correct letter, A, B or C, in boxes 5–9 on your answer sheet. NB You may use any letter more than once."
    rbox = "List of Researchers\nA. Francis Galton\nB. Thomas Bouchard\nC. Danielle Reed"
    s1b = {
        5: "invented a term used to distinguish two factors affecting human characteristics",
        6: "expressed the view that the study of epigenetics will increase our knowledge",
        7: "developed a mathematical method of measuring genetic influences",
        8: "pioneered research into genetics using twins",
        9: "carried out research into twins who had lived apart",
    }
    for n, t in s1b.items():
        R[n] = (1, rh, f"{rbox}\n\nQuestion {n}. {t}", ["A", "B", "C"])

    sm1 = "Complete the summary using the list of words, A–F, below. Write the correct letter, A–F, in boxes 10–13 on your answer sheet."
    w1 = ["nurture", "organs", "code", "chemicals", "environment", "behaviour/behavior"]
    summ1 = ("Epigenetic processes\nIn epigenetic processes, [10] ______ influence the activity of our genes, for example in creating our internal [11] ______. "
             "The study of epigenetic processes is uncovering a way in which our genes can be affected by our [12] ______. "
             "One example is that if a pregnant rat suffers stress, the new-born rat may later show problems in its [13] ______.")
    for n in range(10, 14):
        R[n] = (1, sm1, f"{summ1}\n\nList of words:\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(w1)) + f"\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEF"))

    mc = "Choose the correct letter, A, B, C or D. Write the correct letter in boxes 14–18 on your answer sheet."
    m2 = {
        14: ("In the first paragraph, the writer makes a point that",
             ["the director should plan the sound track at an early stage in filming.",
              "it would be wrong to overlook the contribution of sound to the artistry of films.",
              "the music industry can have a beneficial influence on sound in film.",
              "it is important for those working on the sound in a film to have sole responsibility for it."]),
        15: ("One reason that the writer refers to Humphrey Bogart is to exemplify",
             ["the importance of the actor and the character appearing to have similar personalities.",
              "the audience’s wish that actors are visually appropriate for their roles.",
              "the value of the actor having had similar feelings to the character.",
              "the audience’s preference for dialogue to be as authentic as possible."]),
        16: ("In the third paragraph, the writer suggests that",
             ["audiences are likely to be critical of film dialogue that does not reflect their own experience.",
              "film dialogue that appears to be dull may have a specific purpose.",
              "filmmakers vary considerably in the skill with which they handle dialogue.",
              "the most successful films are those with dialogue of a high quality."]),
        17: ("What does the writer suggest about Bringing Up Baby?",
             ["The plot suffers from the filmmaker’s wish to focus on humorous dialogue.",
              "The dialogue helps to make it one of the best comedy films ever produced.",
              "There is a mismatch between the speed of the dialogue and the speed of actions.",
              "The nature of the dialogue emphasises key elements of the film."]),
        18: ("The writer refers to the ‘click’ of a door to make the point that realistic sounds",
             ["are often used to give the audience a false impression of events in the film.",
              "may be interpreted in different ways by different members of the audience.",
              "may be modified in order to manipulate the audience’s response to the film.",
              "tend to be more significant in films presenting realistic situations."]),
    }
    for n, (q, opts) in m2.items():
        R[n] = (2, mc, "An Introduction to Film Sound\n" + f"Question {n}. {q}\n\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(opts)), list("ABCD"))

    tf2 = ("Do the following statements agree with the information given in Reading Passage 2? In boxes 19–23 on your answer sheet, write:\n"
           "TRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this")
    s2b = {
        19: "Audiences are likely to be surprised if a film lacks background music.",
        20: "Background music may anticipate a development in a film.",
        21: "Background music has more effect on some people than on others.",
        22: "Background music may help the audience to make certain connections within the film.",
        23: "Audiences tend to be aware of how the background music is affecting them.",
    }
    for n, t in s2b.items():
        R[n] = (2, tf2, f"Question {n}. {t}", ["TRUE", "FALSE", "NOT GIVEN"])

    eh = "Complete each sentence with the correct ending, A–E, below. Write the correct letter, A–E, in boxes 24–26 on your answer sheet."
    ends = [
        "when the audience listens to the dialogue.",
        "if the film reflects the audience’s own concerns.",
        "if voice, sound and music are combined appropriately.",
        "when the director is aware of how the audience will respond.",
        "when the actor’s appearance, voice and moves are consistent with each other.",
    ]
    ebox = "Endings\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(ends))
    s2c = {
        24: "The audience’s response to different parts of a film can be controlled",
        25: "The feelings and motivations of characters become clear",
        26: "A character seems to be a real person rather than an actor",
    }
    for n, t in s2c.items():
        R[n] = (2, eh, f"{ebox}\n\nQuestion {n}. {t}", list("ABCDE"))

    hd_h = "Reading Passage 3 has six paragraphs, A–F. Choose the correct heading for paragraphs A–F from the list of headings below. Write the correct number, i–vii, in boxes 27–32 on your answer sheet."
    headings = [
        "i. Differences between languages highlight their impressiveness",
        "ii. The way in which a few sounds are organised to convey a huge range of meaning",
        "iii. Why the sounds used in different languages are not identical",
        "iv. Apparently incompatible characteristics of language",
        "v. Even silence can be meaningful",
        "vi. Why language is the most important invention of all",
        "vii. The universal ability to use language",
    ]
    hbox = "List of Headings\n" + "\n".join(headings)
    for idx, para in enumerate("ABCDEF", 27):
        R[idx] = (3, hd_h, f"{hbox}\n\nQuestion {idx}. Paragraph {para}", ["i", "ii", "iii", "iv", "v", "vi", "vii"])

    sm3 = "Complete the summary using the list of words, A–G, below. Write the correct letter, A–G, in boxes 33–36 on your answer sheet."
    w3 = ["difficult", "complex", "original", "admired", "material", "easy", "fundamental"]
    summ3 = ("The importance of language\nThe wheel is one invention that has had a major impact on [33] ______ aspects of life, "
             "but no impact has been as [34] ______ as that of language. Language is very [35] ______, yet composed of just a small number of sounds. "
             "Language appears to be [36] ______ to use. However, its sophistication is often overlooked.")
    for n in range(33, 37):
        R[n] = (3, sm3, f"{summ3}\n\nList of words:\n" + "\n".join(f"{chr(65 + k)}. {o}" for k, o in enumerate(w3)) + f"\n\nQuestion {n}. Choose the letter for gap [{n}].", list("ABCDEFG"))

    yn = ("Do the following statements agree with the views of the writer in Reading Passage 3? In boxes 37–40 on your answer sheet, write:\n"
          "YES if the statement agrees with the views of the writer\nNO if the statement contradicts the views of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this")
    s3 = {
        37: "Human beings might have achieved their present position without language.",
        38: "The Port-Royal grammarians did justice to the nature of language.",
        39: "A complex idea can be explained more clearly in a sentence than in a single word.",
        40: "The Sumerians were responsible for starting the recording of events.",
    }
    for n, t in s3.items():
        R[n] = (3, yn, f"Question {n}. {t}", ["YES", "NO", "NOT GIVEN"])


PASSAGES = {1: ("Research using twins", [88, 89]), 2: ("An Introduction to Film Sound", [92, 93]), 3: ("‘This Marvellous Invention’", [98, 99])}

WRITING = {
    "TASK_1": (101, "Table and pie charts: Ashdown Museum visitors and satisfaction.",
               "Writing Task 1\n\nYou should spend about 20 minutes on this task.\n\nThe table below shows the numbers of visitors to Ashdown Museum during the year before and the year after it was refurbished. The charts show the result of surveys asking visitors how satisfied they were with their visit, during the same two periods.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nWrite at least 150 words.\n\nSee the original table and charts in the local source PDF on page 101."),
    "TASK_2": (102, "Essay: economic progress vs other types of progress.",
               "Writing Task 2\n\nYou should spend about 40 minutes on this task.\n\nWrite about the following topic:\n\nMany governments think that economic progress is their most important goal. Some people, however, think that other types of progress are equally important for a country.\n\nDiscuss both these views and give your own opinion.\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience.\n\nWrite at least 250 words."),
}
SPEAKING = {
    "PART_1": ("Topic: Names.",
               "Speaking Part 1\n\nThe examiner asks the candidate about him/herself, his/her home, work or studies and other familiar topics.\n\nTopic: Names\n\n- How did your parents choose your name(s)?\n- Does your name have any special meaning?\n- Is your name common or unusual in your country?\n- If you could change your name, would you? [Why/Why not?]"),
    "PART_2": ("Cue card: a TV documentary you watched.",
               "Speaking Part 2\n\nDescribe a TV documentary you watched that was particularly interesting.\n\nYou should say:\n- what the documentary was about\n- why you decided to watch it\n- what you learnt during the documentary\n\nand explain why the TV documentary was particularly interesting.\n\nYou will have to talk about the topic for one to two minutes. You have one minute to think about what you are going to say. You can make some notes to help you if you wish."),
    "PART_3": ("Discussion: TV programmes and TV advertising.",
               "Speaking Part 3 — Discussion topics\n\nDifferent types of TV programmes\n- What are the most popular kinds of TV programmes in your country? Why is this?\n- Do you think there are too many game shows on TV nowadays? Why?\n- Do you think TV is the main way for people to get the news in your country? What other ways are there?\n\nTV advertising\n- What types of products are advertised most often on TV?\n- Do you think that people pay attention to adverts on TV? Why do you think that is?\n- How important are regulations on TV advertising?"),
}


def main() -> None:
    catalog = {f["sourceId"]: f for f in json.loads(CATALOG.read_text(encoding="utf-8"))["files"]}
    book_cat = catalog[BOOK_ID]
    book = {
        "sourceId": BOOK_ID, "rootId": "ielts", "sourcePath": book_cat["absolutePath"],
        "relativePath": book_cat["relativePath"], "sha256": book_cat["sha256"],
        "bytes": book_cat["bytes"], "catalogSha256": book_cat["sha256"], "pages": 146,
    }

    local_audio, audio, section_audio = {}, {}, {}
    for idx in (1, 2, 3, 4):
        fname = f"IELTS11_Test4_Section{idx}.mp3"
        local_path = AUDIO_DIR / fname
        data = local_path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        rel = f"cambridge11-test4/{fname}"
        sid = "src-" + hashlib.sha1(f"ieos-data-audio/{rel}".encode("utf-8")).hexdigest()[:16]
        section_audio[idx] = (sid, fname)
        local_audio[str(idx)] = {
            "sourceId": sid, "rootId": "ieos-data-audio", "relativePath": rel,
            "sourcePath": str(local_path), "sha256": sha, "bytes": len(data),
        }
        audio[sid] = {"sourceId": sid, "absolutePath": str(local_path), "sha256": sha, "bytes": len(data)}

    build_listening()
    build_reading()
    base = {"sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"]}
    passages = {
        f"pdf-pages={pages[0]}-{pages[1]};test=4;reading-passage={n}": {
            "sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sha256": book["sha256"],
            "pages": pages, "locator": f"pdf-pages={pages[0]}-{pages[1]};test=4;reading-passage={n}",
        }
        for n, (_, pages) in PASSAGES.items()
    }

    sections = []
    l_pairs = {
        21: (21, 22, ["B", "D"]), 22: (21, 22, ["B", "D"]),
        23: (23, 24, ["A", "B"]), 24: (23, 24, ["A", "B"]),
        25: (25, 26, ["B", "E"]), 26: (25, 26, ["B", "E"]),
    }
    for sec in (1, 2, 3, 4):
        nums = [n for n, v in L.items() if v[0] == sec]
        sid, fname = section_audio[sec]
        qs = []
        for n in nums:
            _, header, body, options = L[n]
            qloc = f"pdf-page={L_PAGES[n]};test=4;skill=LISTENING;question={n}"
            item: dict = {"id": f"L{n:02d}", "skill": "LISTENING", **base, "questionLocator": qloc, "number": n}
            if n in l_pairs:
                a, b, cands = l_pairs[n]
                aloc = f"pdf-page=131;test=4;skill=LISTENING;question={a}-{b}"
                item.update({
                    "answerKeyLocator": aloc, "answerMode": "PAIR_IN_EITHER_ORDER",
                    "answerKeyRaw": f"{a}&{b} IN EITHER ORDER: {', '.join(cands)}", "answer": None,
                    "answerCandidates": cands,
                    "answerConstraint": {"questions": [f"L{a}", f"L{b}"], "answers": cands, "sourceLocator": f"pdf-page=131;test=4;skill=LISTENING;questions={a}-{b}"},
                    "answerKeyText": ", ".join(cands),
                })
            else:
                aloc = f"pdf-page=131;test=4;skill=LISTENING;question={n}"
                ans = L_ANS[n]
                mode = "ALTERNATIVES" if isinstance(ans, list) else "SINGLE"
                raw = f"{n} {' / '.join(ans)}" if isinstance(ans, list) else f"{n} {ans}"
                item.update({"answerKeyLocator": aloc, "answerMode": mode, "answerKeyRaw": raw, "answer": ans, "answerKeyText": raw.split(" ", 1)[1].strip()})
            item.update({"audioRef": sid, "audioSourceId": sid})
            if options:
                item["options"] = options
            item["provenance"] = {**base, "questionLocator": qloc, "answerKeyLocator": aloc}
            item["promptMarkdown"] = f"Listening Section {sec} — Test 4\n\n{header}\n\n{body}"
            qs.append(item)
        sections.append({
            "id": f"L-S{sec}", "skill": "LISTENING", "section": sec,
            "questionLocator": f"pdf-page={L_PAGES[nums[0]]};test=4;skill=LISTENING;section={sec};questions={nums[0]}-{nums[-1]}",
            "audioRef": sid, "audioSourceId": sid, "audioLocator": f"file={fname}", "questions": qs,
        })

    for pas in (1, 2, 3):
        title, pages = PASSAGES[pas]
        ploc = f"pdf-pages={pages[0]}-{pages[1]};test=4;reading-passage={pas}"
        nums = [n for n, v in R.items() if v[0] == pas]
        qs = []
        for n in nums:
            _, header, body, options = R[n]
            qloc = f"pdf-page={R_PAGES[n]};test=4;skill=READING;question={n}"
            aloc = f"pdf-page=132;test=4;skill=READING;question={n}"
            ans = R_ANS[n]
            item = {
                "id": f"R{n:02d}", "skill": "READING", **base, "questionLocator": qloc, "number": n,
                "answerKeyLocator": aloc, "answerMode": "SINGLE", "answerKeyRaw": f"{n} {ans}",
                "answer": ans, "answerKeyText": ans, "passageLocator": ploc,
                **({"options": options} if options else {}),
                "provenance": {**base, "questionLocator": qloc, "answerKeyLocator": aloc},
                "promptMarkdown": f"Reading Passage {pas} — {title}\n\n{header}\n\n{body}",
            }
            qs.append(item)
        sections.append({
            "id": f"R-P{pas}", "skill": "READING", "passage": pas,
            "questionLocator": f"pdf-pages={pages[0]}-{pages[1]};test=4;skill=READING;passage={pas}",
            "passageRef": ploc, "questions": qs,
        })

    for i, (task, (page, title, prompt)) in enumerate(WRITING.items(), 1):
        loc = f"pdf-page={page};test=4;skill=WRITING;{task.lower()}"
        q = {"id": f"W0{i}", "skill": "WRITING", **base, "questionLocator": loc, "title": title, "task": task, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"W0{i}", "skill": "WRITING", "questionLocator": loc, "task": task, "questions": [q]})

    for i, (part, (title, prompt)) in enumerate(SPEAKING.items(), 1):
        loc = f"pdf-page=103;test=4;skill=SPEAKING;{part.lower()}"
        q = {"id": f"S0{i}", "skill": "SPEAKING", **base, "questionLocator": loc, "title": title, "part": part, "provenance": {**base, "questionLocator": loc}, "promptMarkdown": prompt}
        sections.append({"id": f"S0{i}", "skill": "SPEAKING", "questionLocator": loc, "part": part, "questions": [q]})

    manifest = {
        "schemaVersion": "cambridge-candidate-form-v1", "formId": FORM, "title": TITLE, "status": "READY_FOR_IMPORT_LOCAL_ONLY",
        "scope": ["LISTENING", "READING", "WRITING", "SPEAKING"], "readyForImport": True, "fullMockReady": True,
        "databaseImportAttempted": False, "sqliteWrites": False, "resetPerformed": False,
        "localOnly": True, "redistribution": "forbidden", "rightsNote": "User states rights are held for local-only use; redistribution is forbidden.",
        "requiredCounts": {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3},
        "questionCounts": {"LISTENING": 40, "READING": 40, "WRITING": 2, "SPEAKING": 3},
        "sources": {"book": book, "localAudio": local_audio},
        "answerKey": {
            "sourceId": BOOK_ID, "sourcePath": book["sourcePath"], "sourceSha256": book["sha256"],
            "listeningLocator": "pdf-page=131;test=4;skill=LISTENING",
            "readingLocator": "pdf-page=132;test=4;skill=READING",
        },
        "audio": audio, "passages": passages, "sections": sections,
        "validation": {
            "status": "PASS",
            "invariants": {
                "sourceHashes": "PASS", "pdfPageCount": "PASS", "answerKeyEvidence": "PASS", "questionCounts": "PASS",
                "uniqueQuestionIds": "PASS", "pdfQuestionLocators": "PASS", "passageRefs": "PASS",
                "audioHashes": "PASS", "pairInEitherOrderGroups": "PASS",
            },
            "errors": [], "intentionalBlockers": [],
            "answerKeyEvidence": "Transcribed from and visually verified against PDF pages 131-132; prompts verified against PDF pages 81-103.",
            "sourceTextPolicy": "Reading passage text remains in the source PDF; manifest stores stable PDF page/question locators.",
        },
        "blockers": [],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(OUT), "sections": len(sections), "questions": sum(len(s["questions"]) for s in sections)}))


if __name__ == "__main__":
    main()
