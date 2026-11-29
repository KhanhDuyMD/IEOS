import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import validate_mock_forms as vmf


def _base_question(qid: str, skill: str) -> dict:
    q = {
        "id": qid,
        "skill": skill,
        "sourceId": "src-test",
        "locator": f"q={qid}",
        "answer": "A",
    }
    if skill == "LISTENING":
        q["audioRef"] = "audio-1"
    elif skill == "READING":
        q["passageRef"] = "passage-1"
    return q


def _pair_question(qid: str, pair_ids: list[str], answers: list[str]) -> dict:
    return {
        "id": qid,
        "skill": "LISTENING",
        "sourceId": "src-test",
        "locator": f"q={qid}",
        "audioRef": "audio-1",
        "answer": None,
        "answerMode": "PAIR_IN_EITHER_ORDER",
        "answerCandidates": answers,
        "answerConstraint": {"questions": pair_ids, "answers": answers},
    }


class ValidateMockFormsPairTests(unittest.TestCase):
    def test_valid_pair_in_either_order_counts_as_scorable(self) -> None:
        listening = [_pair_question("L14", ["L14", "L15"], ["B", "D"]), _pair_question("L15", ["L14", "L15"], ["B", "D"])]
        listening.extend(_base_question(f"L{i}", "LISTENING") for i in range(16, 54))
        form = {
            "schemaVersion": "ielts-form-manifest-v1",
            "formId": "test-form",
            "requirements": {},
            "sourcePdf": {},
            "answerKey": {},
            "audio": {},
            "passages": {},
            "sections": [{"skill": "LISTENING", "questions": listening}],
        }
        report = vmf.validate_form({"path": "test.json", "data": form}, {}, {})
        self.assertEqual(report["answerKeyCounts"]["LISTENING"], 40)
        self.assertEqual(report["exactAnswerKeyCounts"]["LISTENING"], 40)
        self.assertFalse(any("pair answer" in b for b in report["blockers"]))

    def test_incomplete_or_duplicate_pair_is_blocked(self) -> None:
        incomplete = _pair_question("L14", ["L14", "L15"], ["B", "D"])
        duplicate = _pair_question("L16", ["L16", "L17"], ["B", "B"])
        form = {
            "schemaVersion": "ielts-form-manifest-v1",
            "formId": "test-form",
            "requirements": {},
            "sourcePdf": {},
            "answerKey": {},
            "audio": {},
            "passages": {},
            "sections": [{"skill": "LISTENING", "questions": [incomplete, duplicate]}],
        }
        report = vmf.validate_form({"path": "test.json", "data": form}, {}, {})
        self.assertEqual(report["exactAnswerKeyCounts"]["LISTENING"], 0)
        self.assertTrue(any("incomplete or mismatched pair answer key: L14" in b for b in report["blockers"]))
        self.assertTrue(any("invalid pair answer key: L16" in b for b in report["blockers"]))


if __name__ == "__main__":
    unittest.main()
