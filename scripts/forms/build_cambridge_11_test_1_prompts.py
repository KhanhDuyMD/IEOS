from __future__ import annotations

import copy
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "content" / "forms" / "cambridge-11-test-1.json"
OUTPUT = ROOT / "content" / "forms" / "cambridge-11-test-1-prompts.json"
PDF_SHA256 = "2249e9db6a14822f5508ea2b2014712a9b716ce69a6672430ce5f690ab141f3f"

LISTENING_GROUPS = {
    "notes_room": "Complete the notes below.\nWrite ONE WORD AND/OR A NUMBER for each answer.\n\nHIRING A PUBLIC ROOM",
    "notes_farm": "Complete the notes below.\nWrite ONE WORD for each answer.\n\nFiddy Working Heritage Farm\nAdvice about visiting the farm\nVisitors should",
    "map_farm": "Label the map below.\nWrite the correct letter A-I, next to Questions 15-20.",
    "mcq_physics": "Choose the correct letter, A, B or C.\n\nStudy on Gender in Physics",
    "notes_ocean": "Complete the notes below.\nWrite ONE WORD ONLY for each answer.\n\nOcean Biodiversity",
}

READING_GROUPS = {
    "sentences_indoor": "Complete the sentences below.\nChoose NO MORE THAN TWO WORDS from the passage for each answer.\nWrite your answers in boxes 1-7 on your answer sheet.\n\nIndoor farming",
    "tf_indoor": "Do the following statements agree with the information given in Reading Passage 1?\nIn boxes 8-13 on your answer sheet, write\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this",
    "tf_wheel": "Do the following statements agree with the information given in Reading Passage 2?\nIn boxes 14-19 on your answer sheet, write\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this",
    "diagram_wheel": "Label the diagram below.\nChoose ONE WORD from the passage for each answer.\nWrite your answers in boxes 20-26 on your answer sheet.\n\nHow a boat is lifted on the Falkirk Wheel",
    "paragraph_geo": "Reading Passage 3 has eight paragraphs A-H.\nWhich paragraph contains the following information?\nWrite the correct letter, A-H, in boxes 27-29 on your answer sheet.",
    "table_geo": "Complete the table below.\nChoose ONE WORD from the passage for each answer.\nWrite your answers in boxes 30-36 on your answer sheet.\n\nGEO-ENGINEERING PROJECTS",
    "scientists_geo": "Look at the following statements (Questions 37-40) and the list of scientists below.\nMatch each statement with the correct scientist, A-D.\nWrite the correct letter, A-D, in boxes 37-40 on your answer sheet.",
}


LISTENING_PROMPTS = {
    **{1: ("notes_room", "the 1 ........................................... Room - seats 100"),
       2: ("notes_room", "Cost of Main Hall for Saturday evening: 2 £ ..........................................."),
       3: ("notes_room", "+ £250 deposit (3 ........................................... payment is required)"),
       4: ("notes_room", "Cost includes use of tables and chairs and also 4 .......................................... ."),
       5: ("notes_room", "Will need a 5 ........................................... licence"),
       6: ("notes_room", "Need to contact caretaker (Mr Evans) in advance to arrange 6 .......................................... ."),
       7: ("notes_room", "The band should use the 7 ........................................... door at the back"),
       8: ("notes_room", "Need to know the 8 ........................................... for the cleaning cupboard"),
       9: ("notes_room", "The 9 ........................................... must be washed and rubbish placed in black bags"),
       10: ("notes_room", "All 10 ........................................... must be taken down")},
    **{11: ("notes_farm", "take care not to harm any 11 .........................................."),
       12: ("notes_farm", "not touch any 12 .........................................."),
       13: ("notes_farm", "wear 13 .........................................."),
       14: ("notes_farm", "not bring 14 ........................................... into the farm, with certain exceptions")},
    **{15: ("map_farm", "15 Scarecrow ................................"),
       16: ("map_farm", "16 Maze ................................"),
       17: ("map_farm", "17 Café ................................"),
       18: ("map_farm", "18 Black Barn ................................"),
       19: ("map_farm", "19 Covered picnic area ................................"),
       20: ("map_farm", "20 Fiddy House ................................")},
    21: ("mcq_physics", "The students in Akira Miyake's study were all majoring in\nA physics.\nB psychology or physics.\nC science, technology, engineering or mathematics."),
    22: ("mcq_physics", "The aim of Miyake's study was to investigate\nA what kind of women choose to study physics.\nB a way of improving women's performance in physics.\nC whether fewer women than men study physics at college."),
    23: ("mcq_physics", "The female physics students were wrong to believe that\nA the teachers marked them in an unfair way.\nB the male students expected them to do badly.\nC their test results were lower than the male students'."),
    24: ("mcq_physics", "Miyake's team asked the students to write about\nA what they enjoyed about studying physics.\nB the successful experiences of other people.\nC something that was important to them personally."),
    25: ("mcq_physics", "What was the aim of the writing exercise done by the subjects?\nA to reduce stress\nB to strengthen verbal ability\nC to encourage logical thinking"),
    26: ("mcq_physics", "What surprised the researchers about the study?\nA how few students managed to get A grades\nB the positive impact it had on physics results for women\nC the difference between male and female performance"),
    27: ("mcq_physics", "Greg and Lisa think Miyake's results could have been affected by\nA the length of the writing task.\nB the number of students who took part.\nC the information the students were given."),
    28: ("mcq_physics", "Greg and Lisa decide that in their own project, they will compare the effects of\nA two different writing tasks.\nB a writing task with an oral task.\nC two different oral tasks."),
    29: ("mcq_physics", "The main finding of Smolinsky's research was that class teamwork activities\nA were most effective when done by all-women groups.\nB had no effect on the performance of men or women.\nC improved the results of men more than of women."),
    30: ("mcq_physics", "What will Lisa and Greg do next?\nA talk to a professor\nB observe a science class\nC look at the science timetable"),
    31: ("notes_ocean", "important for locating targets for 31 .........................................."),
    32: ("notes_ocean", "found that ocean hotspots were not always rich in 32 .........................................."),
    33: ("notes_ocean", "had higher temperatures at the 33 .........................................."),
    34: ("notes_ocean", "had sufficient 34 .......................................... in the water"),
    35: ("notes_ocean", "looked for hotspots for marine 35 .........................................."),
    36: ("notes_ocean", "found new ocean species living under the 36 .........................................."),
    37: ("notes_ocean", "rate of 37 .........................................."),
    38: ("notes_ocean", "Aim: to assess 20,000 species and make a distribution 38 .......................................... for each one"),
    39: ("notes_ocean", "establish 39 .......................................... corridors (e.g. for turtles)"),
    40: ("notes_ocean", "catch fish only for the purpose of 40 .........................................."),
}

READING_PROMPTS = {
    **{1: ("sentences_indoor", "Some food plants, including ....................... are already grown indoors."),
       2: ("sentences_indoor", "Vertical farms would be located in ......................, meaning that there would be less need to take them long distances to customers."),
       3: ("sentences_indoor", "Vertical farms could use methane from plants and animals to produce ...................... ."),
       4: ("sentences_indoor", "The consumption of ...................... would be cut because agricultural vehicles would be unnecessary."),
       5: ("sentences_indoor", "The fact that vertical farms would need ...................... light is a disadvantage."),
       6: ("sentences_indoor", "One form of vertical farming involves planting in ...................... which are not fixed."),
       7: ("sentences_indoor", "The most probable development is that food will be grown on ...................... in towns and cities."),
       8: ("tf_indoor", "8 Methods for predicting the Earth's population have recently changed."),
       9: ("tf_indoor", "9 Human beings are responsible for some of the destruction to food-producing land."),
       10: ("tf_indoor", "10 The crops produced in vertical farms will depend on the season."),
       11: ("tf_indoor", "11 Some damage to food crops is caused by climate change."),
       12: ("tf_indoor", "12 Fertilisers will be needed for certain crops in vertical farms."),
       13: ("tf_indoor", "13 Vertical farming will make plants less likely to be affected by infectious diseases.")},
    **{14: ("tf_wheel", "14 The Falkirk Wheel has linked the Forth & Clyde Canal with the Union Canal for the first time in their history."),
       15: ("tf_wheel", "15 There was some opposition to the design of the Falkirk Wheel at first."),
       16: ("tf_wheel", "16 The Falkirk Wheel was initially put together at the location where its components were manufactured."),
       17: ("tf_wheel", "17 The Falkirk Wheel is the only boat lift in the world which has steel sections bolted together by hand."),
       18: ("tf_wheel", "18 The weight of the gondolas varies according to the size of boat being carried."),
       19: ("tf_wheel", "19 The construction of the Falkirk Wheel site took into account the presence of a nearby ancient monument.")},
    20: ("diagram_wheel", "A pair of 20 ...................... are lifted in order to shut out water from canal basin"),
    21: ("diagram_wheel", "A 21 ...................... is taken out, enabling Wheel to rotate"),
    22: ("diagram_wheel", "Hydraulic motors drive 22 ......................"),
    23: ("diagram_wheel", "A range of different-sized 23 ...................... ensures boat keeps upright"),
    24: ("diagram_wheel", "Boat reaches top Wheel, then moves directly onto 24 ......................"),
    25: ("diagram_wheel", "Boat travels through tunnel beneath Roman 25 ......................"),
    26: ("diagram_wheel", "26 ...................... raise boat 11 m to level of Union Canal"),
    27: ("paragraph_geo", "27 mention of a geo-engineering project based on an earlier natural phenomenon"),
    28: ("paragraph_geo", "28 an example of a successful use of geo-engineering"),
    29: ("paragraph_geo", "29 a common definition of geo-engineering"),
    30: ("table_geo", "put a large number of tiny spacecraft into orbit far above Earth — to create a 30 ...................... that would reduce the amount of light reaching Earth"),
    31: ("table_geo", "place 31 ...................... in the sea"),
    32: ("table_geo", "to encourage 32 ...................... to form"),
    33: ("table_geo", "release aerosol sprays into the stratosphere — to create 33 ...................... that would reduce the amount of light reaching Earth"),
    34: ("table_geo", "fix strong 34 ...................... to Greenland ice sheets to prevent icebergs moving into the sea"),
    35: ("table_geo", "plant trees in Russian Arctic that would lose their leaves in winter — to allow the 35 ...................... to reflect radiation"),
    36: ("table_geo", "change the direction of 36 ...................... to bring more cold water into ice-forming areas"),
    37: ("scientists_geo", "37 The effects of geo-engineering may not be long-lasting."),
    38: ("scientists_geo", "38 Geo-engineering is a topic worth exploring."),
    39: ("scientists_geo", "39 It may be necessary to limit the effectiveness of geo-engineering projects."),
    40: ("scientists_geo", "40 Research into non-fossil-based fuels cannot be replaced by geo-engineering."),
}


PAGE_BY_SKILL_GROUP = {
    ("LISTENING", "notes_room"): 11,
    ("LISTENING", "notes_farm"): 13,
    ("LISTENING", "map_farm"): 14,
    ("LISTENING", "mcq_physics"): 15,
    ("LISTENING", "notes_ocean"): 17,
    ("READING", "sentences_indoor"): 21,
    ("READING", "tf_indoor"): 21,
    ("READING", "tf_wheel"): 24,
    ("READING", "diagram_wheel"): 25,
    ("READING", "paragraph_geo"): 28,
    ("READING", "table_geo"): 29,
    ("READING", "scientists_geo"): 30,
}


def prompt_for(item: dict) -> tuple[str, int]:
    skill = item["skill"]
    number = item["questionNumber"]
    group, text = (LISTENING_PROMPTS if skill == "LISTENING" else READING_PROMPTS)[number]
    return f"{LISTENING_GROUPS[group] if skill == 'LISTENING' else READING_GROUPS[group]}\n\n{text}", PAGE_BY_SKILL_GROUP[(skill, group)]


def build() -> dict:
    payload = json.loads(BASE.read_text(encoding="utf-8"))
    payload = copy.deepcopy(payload)
    payload["status"] = "CANDIDATE"
    payload["readyForImport"] = False
    payload["databaseImportAttempted"] = False
    payload["sqliteWrites"] = False
    payload["promptExtraction"] = {
        "status": "PASS_WITH_PAGE_SPOT_CHECKS",
        "method": "pdfplumber text layer with local Poppler/Tesseract 300-DPI spot-checks",
        "pdfSha256": PDF_SHA256,
        "pages": [11, 12, 13, 14, 15, 16, 17, 18, 21, 24, 25, 28, 29, 30],
        "itemCount": 80,
        "exactPromptText": True,
        "notes": ["Existing answer, audio, passage, and provenance fields copied unchanged.", "Prompt blanks and page spelling retained; no answer values inserted into promptMarkdown."],
    }
    payload["sourceManifest"] = str(BASE)
    items = []
    for skill in ("LISTENING", "READING"):
        for item in payload["sections"][skill]["items"]:
            prompt, _ = prompt_for(item)
            page = item["provenance"]["pdfPage"]
            item["promptMarkdown"] = prompt
            item["promptProvenance"] = {
                "sourcePdfPage": page,
                "sourceSha256": PDF_SHA256,
                "extractionMethod": "pdfplumber text layer + local Poppler/Tesseract 300-DPI spot-checks",
            }
            items.append(item)
    payload["promptExtraction"]["validatedItems"] = len(items)
    payload["promptExtraction"]["selfCheck"] = "PASS"
    return payload


def self_check(payload: dict) -> None:
    items = [item for skill in ("LISTENING", "READING") for item in payload["sections"][skill]["items"]]
    assert len(items) == 80
    assert len({item["id"] for item in items}) == 80
    assert all(item.get("promptMarkdown") for item in items)
    assert all(item["promptProvenance"]["sourceSha256"] == PDF_SHA256 for item in items)
    assert all("answer" in item and "provenance" in item for item in items)
    assert all("audioRef" in item for item in payload["sections"]["LISTENING"]["items"])
    assert all("passageRef" in item for item in payload["sections"]["READING"]["items"])
    assert payload["readyForImport"] is False
    assert payload["databaseImportAttempted"] is False
    assert payload["sqliteWrites"] is False


def main() -> int:
    payload = build()
    self_check(payload)
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("SELF-CHECK PASS")
    print(f"WROTE {OUTPUT}")
    print("STATUS=CANDIDATE PROMPTS=80 DB_IMPORT=NOT_RUN SQLITE_WRITES=FALSE")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
