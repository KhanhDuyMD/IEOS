from __future__ import annotations

import hashlib
import tempfile
import unittest
from pathlib import Path

from validate_derived_content import validate_lesson


class DerivedContentValidationTest(unittest.TestCase):
    def test_transcript_answers_must_match_media_transcript(self) -> None:
        data = {
            "provenance": {"sourceIds": [], "locators": ["fixture transcript"]},
            "exercises": [
                {
                    "type": "short-answer",
                    "answer": ["The money she would now regularly demand!", "money she would now regularly demand"],
                    "metadata": {
                        "answerKey": {"kind": "transcript", "sourceLocator": "fixture transcript"},
                        "media": {"transcript": "HE WOULD PAY HER THE MONEY WHICH SHE WOULD NOW REGULARLY DEMAND."},
                    },
                }
            ],
        }
        errors = validate_lesson(data, "fixture.json", {}, {}, {}, Path("."))
        self.assertEqual(errors, [])

        data["exercises"][0]["answer"] = ["the money she would now regularly demand", "money he had borrowed"]
        errors = validate_lesson(data, "fixture.json", {}, {}, {}, Path("."))
        self.assertTrue(any("answer does not match metadata.media.transcript" in error for error in errors))

    def test_transcript_matching_answers_check_each_mapping_value(self) -> None:
        data = {
            "provenance": {"sourceIds": [], "locators": ["fixture transcript"]},
            "exercises": [
                {
                    "type": "matching",
                    "answer": {"first term": "safe collection", "second term": "demand reduction"},
                    "metadata": {
                        "answerKey": {"kind": "transcript", "sourceLocator": "fixture transcript"},
                        "media": {"transcript": "We will combine demand reduction, safe collection and careful reuse."},
                    },
                }
            ],
        }
        errors = validate_lesson(data, "fixture.json", {}, {}, {}, Path("."))
        self.assertEqual(errors, [])

        data["exercises"][0]["answer"]["second term"] = "rainwater storage"
        errors = validate_lesson(data, "fixture.json", {}, {}, {}, Path("."))
        self.assertTrue(any("answer does not match metadata.media.transcript" in error for error in errors))

    def test_mcq_and_audio_integrity_fail_closed_without_rights_gating(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            audio = root / "clip.wav"
            audio.write_bytes(b"audio bytes")
            digest = hashlib.sha256(audio.read_bytes()).hexdigest()
            source = {
                "sourceId": "fixture:audio",
                "rootId": "fixture",
                "relativePath": "clip.wav",
                "kind": "audio",
                "sha256": digest,
                "rightsStatus": "RESTRICTED",
                "storagePolicy": "DERIVED_ONLY",
            }
            data = {
                "provenance": {
                    "sourceIds": [source["sourceId"]],
                    "locators": ["clip.wav; segment 1"],
                    "rightsStatus": "RESTRICTED",
                },
                "exercises": [
                    {
                        "id": "q1",
                        "type": "mcq",
                        "answer": "B",
                        "options": ["A. Wrong", "B. Right"],
                        "metadata": {
                            "source": {"sourceId": source["sourceId"], "locator": "clip.wav; segment 1"},
                            "answerKey": {"kind": "exact", "sourceLocator": "clip.wav; segment 1"},
                            "media": {
                                "kind": "audio",
                                "url": "/api/v1/local-content?ref=clip.wav",
                                "transcript": "Right answer",
                            },
                            "rights": {"status": "RESTRICTED", "storagePolicy": "DERIVED_ONLY"},
                        },
                    }
                ],
            }

            def errors() -> list[str]:
                return validate_lesson(
                    data,
                    "fixture.json",
                    {source["sourceId"]: source},
                    {"clip.wav": [source]},
                    {"fixture": str(root)},
                    root,
                )

            self.assertEqual(errors(), [])
            data["exercises"][0]["metadata"]["media"]["url"] = "https://example.invalid/api/v1/local-content?ref=clip.wav"
            self.assertTrue(any("must use the local content endpoint" in error for error in errors()))
            data["exercises"][0]["metadata"]["media"]["url"] = "/api/v1/local-content?ref=clip.wav"
            data["exercises"][0]["answer"] = "C"
            self.assertTrue(any("MCQ answer does not resolve" in error for error in errors()))
            data["exercises"][0]["answer"] = "B"
            source["sha256"] = "0" * 64
            self.assertTrue(any("audio SHA-256 mismatch" in error for error in errors()))
            source["sha256"] = None
            self.assertTrue(any("missing expected audio SHA-256" in error for error in errors()))


if __name__ == "__main__":
    unittest.main()
