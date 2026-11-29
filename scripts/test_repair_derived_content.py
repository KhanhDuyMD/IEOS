from __future__ import annotations

import io
import hashlib
import json
import sqlite3
import sys
import tempfile
import threading
import unittest
from contextlib import closing, redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import repair_derived_content as repair
from backup_sqlite import backup_database
from repair_derived_content import (
    PRODUCTION_DATABASE,
    REPAIRS,
    RepairError,
    markdown_for,
    old_markdown_for,
    repair_database,
)


GRAMMAR_EXPLANATION = "After help + object, both the base form maintain and the to-infinitive to maintain are grammatical."
OLD_GRAMMAR_PAYLOAD_EXPLANATION = "Help can be followed by an object and the base verb: helps people maintain. Helps people to maintain is also grammatical, but this key targets the shorter form."
SOURCE_BYTES = b"Verified fixture source bytes"
SOURCE_HASH_HEX = hashlib.sha256(SOURCE_BYTES).hexdigest()


class DerivedContentRepairTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.database = self.root / "repair.sqlite"
        self._make_fixture()

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def _make_lesson_json(
        self,
        lesson_id: str,
        source_id: str,
        skill: str,
        source_exercise: dict,
        concepts: list[dict] | None = None,
    ) -> dict:
        return {
            "schemaVersion": "derived-lesson-v1",
            "id": lesson_id,
            "title": f"Lesson {lesson_id}",
            "level": "IELTS 6.0",
            "skills": [skill],
            "objectives": [f"Objective for {lesson_id}"],
            "concepts": concepts if concepts is not None else [
                {"name": "Concept 1", "explanation": "Explanation 1."}
            ],
            "steps": [{"type": "teach", "instruction": "Study concept.", "minutes": 5}],
            "exercises": [source_exercise],
            "provenance": {
                "sourceIds": [source_id],
                "locators": [f"source-sha256:{SOURCE_HASH_HEX}", "page 1"],
                "rightsStatus": "LICENSED",
                "storagePolicy": "FULL_TEXT_ALLOWED",
                "method": "manual",
                "extractorVersion": "v1",
            },
        }

    def _make_fixture(self) -> None:
        connection = sqlite3.connect(self.database)
        connection.executescript(
            "CREATE TABLE ContentSource (id TEXT PRIMARY KEY, catalogSourceId TEXT, sha256 TEXT, metadataJson TEXT);"
            "CREATE TABLE Lesson (id TEXT PRIMARY KEY, contentSourceId TEXT, title TEXT, skill TEXT, "
            "lessonType TEXT, bodyMarkdown TEXT, objectivesJson TEXT, provenanceJson TEXT, "
            "FOREIGN KEY(contentSourceId) REFERENCES ContentSource(id));"
            "CREATE TABLE ContentCitation (id TEXT PRIMARY KEY, contentSourceId TEXT, lessonId TEXT, locator TEXT, "
            "FOREIGN KEY(contentSourceId) REFERENCES ContentSource(id), FOREIGN KEY(lessonId) REFERENCES Lesson(id));"
            "CREATE TABLE Exercise (id TEXT PRIMARY KEY, externalId TEXT, lessonId TEXT, contentSourceId TEXT, "
            "skill TEXT, source TEXT, payloadJson TEXT, answerKeyJson TEXT, provenanceJson TEXT, "
            "FOREIGN KEY(contentSourceId) REFERENCES ContentSource(id));"
            "CREATE TABLE Attempt (id TEXT PRIMARY KEY, exerciseId TEXT, answerJson TEXT, "
            "FOREIGN KEY(exerciseId) REFERENCES Exercise(id));"
        )
        catalog_files = []
        for index, item in enumerate(REPAIRS):
            row_id, external_id, lesson_id, content_source_id, source_id, source_file, field, old, new, skill = item
            exercise_id = external_id.partition(":")[2]
            payload_explanation = "fixture payload explanation"
            answer_key_meta = {"kind": "exact", "sourceLocator": "page 1"}
            exercise_explanation = "fixture explanation"
            if field == "answer":
                answer_key_meta = {"kind": "accepted", "sourceLocator": "accept maintain or to maintain"}
                exercise_explanation = GRAMMAR_EXPLANATION
                payload_explanation = OLD_GRAMMAR_PAYLOAD_EXPLANATION
            metadata = {
                "skill": skill,
                "part": "part-1",
                "difficulty": 4,
                "band": None,
                "source": {"sourceId": source_id, "title": f"Title {source_id}", "locator": "page 1"},
                "rights": {"status": "RESTRICTED", "storagePolicy": "DERIVED_ONLY", "licenseName": "Local"},
                "answerKey": answer_key_meta,
                "explanation": "meta explanation",
            }
            source_exercise = {
                "id": exercise_id,
                "type": "short-answer",
                "prompt": "Prompt text",
                "answer": new if field == "answer" else "fixture",
                "explanation": exercise_explanation,
                "metadata": metadata,
            }
            concepts = (
                [
                    {
                        "name": "Example Concept",
                        "explanation": "Concept explanation.",
                        "examples": ["First example", "Multiline line 1\nMultiline line 2"],
                    },
                    {"name": "Plain Concept", "explanation": "No examples here."},
                ]
                if index == 0
                else [{"name": "Plain Concept", "explanation": "No examples here."}]
            )
            lesson_doc = self._make_lesson_json(lesson_id, source_id, skill, source_exercise, concepts=concepts)
            source_path = self.root / "content" / "derived" / source_file
            source_path.parent.mkdir(parents=True, exist_ok=True)
            source_path.write_text(json.dumps(lesson_doc), encoding="utf-8")
            raw_source = self.root / "raw-sources" / f"source-{index}.pdf"
            raw_source.parent.mkdir(exist_ok=True)
            raw_source.write_bytes(SOURCE_BYTES)
            catalog_files.append({"sourceId": source_id, "sha256": SOURCE_HASH_HEX, "absolutePath": str(raw_source), "fileName": raw_source.name, "kind": "pdf", "relativePath": raw_source.name})
            connection.execute(
                "INSERT INTO ContentSource VALUES (?, ?, ?, ?)",
                (content_source_id, source_id, SOURCE_HASH_HEX, json.dumps({"sourceId": source_id, "sha256": SOURCE_HASH_HEX})),
            )
            connection.execute(
                "INSERT INTO Lesson VALUES (?, ?, ?, ?, 'DERIVED', ?, ?, ?)",
                (
                    lesson_id,
                    content_source_id,
                    lesson_doc["title"],
                    skill,
                    old_markdown_for(lesson_doc),
                    json.dumps(lesson_doc["objectives"]),
                    json.dumps(lesson_doc["provenance"]),
                ),
            )
            connection.execute(
                "INSERT INTO ContentCitation VALUES (?, ?, ?, ?)",
                (f"citation-{lesson_id}", content_source_id, lesson_id, "page 1"),
            )
            answer_key = {"answer": old if field == "answer" else "fixture"}
            if field == "answer":
                answer_key["marker"] = "preserve"
            provenance = {"sourceIds": [source_id], "exerciseMetadata": metadata}
            payload = {"metadata": metadata, "explanation": payload_explanation}
            connection.execute(
                "INSERT INTO Exercise VALUES (?, ?, ?, ?, ?, 'USER_IMPORTED', ?, ?, ?)",
                (row_id, external_id, lesson_id, content_source_id, old if field == "skill" else skill,
                 json.dumps(payload), json.dumps(answer_key), json.dumps(provenance)),
            )
            connection.execute(
                "INSERT INTO Attempt VALUES (?, ?, ?)",
                (f"attempt-{row_id}", row_id, json.dumps({"answer": "preserve"})),
            )

        roadmap_path = self.root / "content" / "derived" / "roadmap-5-7" / "roadmap-s1-reading.json"
        roadmap_path.parent.mkdir(parents=True, exist_ok=True)
        roadmap_path.write_text(json.dumps({"id": "roadmap-s1-reading", "title": "Roadmap Lesson"}), encoding="utf-8")
        connection.execute(
            "INSERT INTO Lesson VALUES (?, ?, ?, ?, 'ROADMAP', ?, ?, ?)",
            ("roadmap-s1-reading", REPAIRS[0][3], "Roadmap Lesson", "READING", "## Custom Roadmap Body", '["Obj"]', '{"roadmap":{"courseId":"ielts-5-to-7"}}'),
        )

        catalog_path = self.root / "content" / "source_catalog.json"
        catalog_path.parent.mkdir(parents=True, exist_ok=True)
        catalog_path.write_text(json.dumps({"files": catalog_files, "roots": {}}), encoding="utf-8")
        connection.commit()
        connection.close()

    def _rows(self, table: str) -> list[tuple]:
        with closing(sqlite3.connect(self.database)) as connection:
            return connection.execute(f"SELECT * FROM {table} ORDER BY 1").fetchall()

    def test_default_report_is_read_only_and_lists_exact_targets(self) -> None:
        before = self._rows("Exercise")
        lessons_before = self._rows("Lesson")
        report = repair_database(self.database, content_root=self.root)
        self.assertEqual(self._rows("Exercise"), before)
        self.assertEqual(self._rows("Lesson"), lessons_before)
        self.assertEqual(report["mode"], "report")
        self.assertEqual(report["updated"], 0)
        self.assertEqual(report["updatedLessons"], 0)
        self.assertEqual(len(report["repairs"]), 8)
        self.assertTrue(all(item["status"] == "would_update" for item in report["repairs"]))
        self.assertEqual(report["lessonSummary"]["eligibleLessons"], 1)
        self.assertEqual(report["lessonSummary"]["exampleEntries"], 2)
        self.assertEqual(report["lessonSummary"]["missingExampleStrings"], 2)
        self.assertEqual(report["lessonSummary"]["excludedRoadmapLessons"], 1)
        self.assertEqual(report["lessonSummary"]["wouldUpdate"], 1)
        self.assertEqual(report["lessonConflicts"], [])

    def test_apply_updates_only_target_fields_and_preserves_attempts(self) -> None:
        before = {row[0]: row for row in self._rows("Exercise")}
        lessons_before = {row[0]: row for row in self._rows("Lesson")}
        citations_before = self._rows("ContentCitation")
        attempts_before = self._rows("Attempt")
        report = repair_database(self.database, apply=True, content_root=self.root)
        self.assertEqual(report["updated"], 8)
        self.assertEqual(report["updatedLessons"], 1)
        after = {row[0]: row for row in self._rows("Exercise")}
        lessons_after = {row[0]: row for row in self._rows("Lesson")}
        for repair_item in REPAIRS:
            row_id, _, lesson_id, _, _, source_file, field, _, new, _ = repair_item
            old_row, new_row = before[row_id], after[row_id]
            if field == "skill":
                self.assertEqual(new_row[4], new)
                self.assertEqual(new_row[:4] + new_row[5:], old_row[:4] + old_row[5:])
            else:
                updated_answer_key = json.loads(new_row[7])
                self.assertEqual(updated_answer_key["answer"], new)
                self.assertEqual(updated_answer_key["marker"], "preserve")
                old_payload, new_payload = json.loads(old_row[6]), json.loads(new_row[6])
                self.assertEqual(new_payload["explanation"], GRAMMAR_EXPLANATION)
                self.assertEqual({key: value for key, value in new_payload.items() if key != "explanation"},
                                 {key: value for key, value in old_payload.items() if key != "explanation"})
                self.assertEqual(new_row[:6] + new_row[8:], old_row[:6] + old_row[8:])
            old_lesson, new_lesson = lessons_before[lesson_id], lessons_after[lesson_id]
            if lesson_id == REPAIRS[0][2]:
                lesson_doc = json.loads((self.root / "content" / "derived" / source_file).read_text(encoding="utf-8"))
                self.assertEqual(new_lesson[5], markdown_for(lesson_doc))
                self.assertIn("- First example\n- Multiline line 1\n  Multiline line 2", new_lesson[5])
                self.assertEqual(new_lesson[:5] + new_lesson[6:], old_lesson[:5] + old_lesson[6:])
            else:
                self.assertEqual(new_lesson, old_lesson)
        self.assertEqual(lessons_after["roadmap-s1-reading"], lessons_before["roadmap-s1-reading"])
        self.assertEqual(self._rows("ContentCitation"), citations_before)
        self.assertEqual(self._rows("Attempt"), attempts_before)

    def test_apply_is_idempotent(self) -> None:
        first = repair_database(self.database, apply=True, content_root=self.root)
        second = repair_database(self.database, apply=True, content_root=self.root)
        self.assertEqual(first["updated"], 8)
        self.assertEqual(first["updatedLessons"], 1)
        self.assertEqual(second["updated"], 0)
        self.assertEqual(second["updatedLessons"], 0)
        self.assertTrue(all(item["status"] == "already_applied" for item in second["repairs"]))
        self.assertTrue(all(item["status"] == "already_applied" for item in second["lessonRepairs"]))
        grammar_row = next(row for row in self._rows("Exercise") if row[0] == REPAIRS[-1][0])
        self.assertEqual(json.loads(grammar_row[6])["explanation"], GRAMMAR_EXPLANATION)

    def test_drift_aborts_without_partial_updates(self) -> None:
        with closing(sqlite3.connect(self.database)) as connection:
            connection.execute("UPDATE Exercise SET skill = 'LISTENING' WHERE id = ?", (REPAIRS[-2][0],))
            connection.commit()
        before = self._rows("Exercise")
        with self.assertRaisesRegex(RepairError, "Exercise skill drift"):
            repair_database(self.database, apply=True, content_root=self.root)
        self.assertEqual(self._rows("Exercise"), before)

    def test_production_path_is_refused_before_database_open(self) -> None:
        with self.assertRaisesRegex(RepairError, "production opt-in"):
            repair_database(PRODUCTION_DATABASE, apply=True)

    def test_cli_requires_explicit_production_opt_in(self) -> None:
        errors = io.StringIO()
        before = self._rows("Exercise")
        with patch.object(repair, "PRODUCTION_DATABASE", self.database), redirect_stderr(errors):
            result = repair.main(["--database", str(self.database), "--apply"])
        self.assertEqual(result, 1)
        self.assertIn("production opt-in", errors.getvalue())
        self.assertEqual(self._rows("Exercise"), before)

    def test_backup_failure_rolls_back_production_repair(self) -> None:
        before = self._rows("Exercise")
        with patch.object(repair, "PRODUCTION_DATABASE", self.database), patch.object(
            repair, "backup_database", side_effect=OSError("backup disk full"), create=True
        ) as backup:
            with self.assertRaisesRegex(OSError, "backup disk full"):
                repair_database(self.database, apply=True, allow_production=True, content_root=self.root)
        backup.assert_called_once()
        self.assertEqual(self._rows("Exercise"), before)

    def test_production_backup_is_verified_and_precedes_concurrent_writes(self) -> None:
        with closing(sqlite3.connect(self.database)) as connection:
            connection.execute("PRAGMA journal_mode = WAL")
        original_backup = backup_database
        writer_started = threading.Event()
        writer_done = threading.Event()
        writer_errors: list[Exception] = []
        threads: list[threading.Thread] = []

        def concurrent_writer() -> None:
            try:
                with closing(sqlite3.connect(self.database, timeout=2)) as connection:
                    writer_started.set()
                    connection.execute(
                        "UPDATE Attempt SET answerJson = ? WHERE id = ?",
                        (json.dumps({"answer": "concurrent"}), f"attempt-{REPAIRS[0][0]}"),
                    )
                    connection.commit()
            except Exception as error:
                writer_errors.append(error)
            finally:
                writer_done.set()

        def backup_while_writer_waits(source: str, destination: str) -> None:
            thread = threading.Thread(target=concurrent_writer, daemon=True)
            threads.append(thread)
            thread.start()
            if not writer_started.wait(1):
                raise AssertionError("concurrent writer did not start")
            original_backup(source, destination)
            if writer_done.wait(0.05):
                raise AssertionError("concurrent writer committed before repair transaction ended")

        with patch.object(repair, "PRODUCTION_DATABASE", self.database), patch.object(
            repair, "backup_database", side_effect=backup_while_writer_waits
        ):
            output = io.StringIO()
            with redirect_stdout(output):
                self.assertEqual(repair.main([
                    "--database", str(self.database), "--content-root", str(self.root), "--apply", "--allow-production"
                ]), 0)
            report = json.loads(output.getvalue())
        for thread in threads:
            thread.join(timeout=3)
            self.assertFalse(thread.is_alive(), "concurrent writer did not finish after repair commit")
        self.assertEqual(writer_errors, [])
        self.assertEqual(report["updated"], 8)
        self.assertEqual(report["updatedLessons"], 1)
        backup_path = Path(report["backup"])
        self.assertRegex(backup_path.name, r"repair\.pre-repair-\d{8}T\d{12}Z\.sqlite")
        with closing(sqlite3.connect(backup_path)) as snapshot:
            self.assertEqual(snapshot.execute("PRAGMA integrity_check").fetchone(), ("ok",))
            self.assertEqual(snapshot.execute("PRAGMA foreign_key_check").fetchall(), [])
            self.assertEqual(snapshot.execute("SELECT skill FROM Exercise WHERE id = ?", (REPAIRS[0][0],)).fetchone(),
                             (REPAIRS[0][7],))
            self.assertEqual(snapshot.execute("SELECT answerJson FROM Attempt WHERE id = ?",
                                              (f"attempt-{REPAIRS[0][0]}",)).fetchone(),
                             (json.dumps({"answer": "preserve"}),))
        with closing(sqlite3.connect(self.database)) as connection:
            self.assertEqual(connection.execute(
                "SELECT answerJson FROM Attempt WHERE id = ?", (f"attempt-{REPAIRS[0][0]}",)
            ).fetchone(), (json.dumps({"answer": "concurrent"}),))

    def test_source_grammar_answer_key_kind_must_be_accepted(self) -> None:
        source_path = self.root / "content" / "derived" / REPAIRS[-1][5]
        source = json.loads(source_path.read_text(encoding="utf-8"))
        source["exercises"][0]["metadata"]["answerKey"]["kind"] = "exact"
        source_path.write_text(json.dumps(source), encoding="utf-8")
        with self.assertRaisesRegex(RepairError, "Source answer-key kind drift"):
            repair_database(self.database, content_root=self.root)

    def test_payload_grammar_answer_key_kind_must_be_accepted(self) -> None:
        with closing(sqlite3.connect(self.database)) as connection:
            payload = json.loads(connection.execute(
                "SELECT payloadJson FROM Exercise WHERE id = ?", (REPAIRS[-1][0],)
            ).fetchone()[0])
            payload["metadata"]["answerKey"]["kind"] = "exact"
            connection.execute("UPDATE Exercise SET payloadJson = ? WHERE id = ?",
                               (json.dumps(payload), REPAIRS[-1][0]))
            connection.commit()
        with self.assertRaisesRegex(RepairError, "payload answer-key kind drift"):
            repair_database(self.database, content_root=self.root)

    def test_provenance_grammar_answer_key_kind_must_be_accepted(self) -> None:
        with closing(sqlite3.connect(self.database)) as connection:
            provenance = json.loads(connection.execute(
                "SELECT provenanceJson FROM Exercise WHERE id = ?", (REPAIRS[-1][0],)
            ).fetchone()[0])
            provenance["exerciseMetadata"]["answerKey"]["kind"] = "exact"
            connection.execute("UPDATE Exercise SET provenanceJson = ? WHERE id = ?",
                               (json.dumps(provenance), REPAIRS[-1][0]))
            connection.commit()
        with self.assertRaisesRegex(RepairError, "provenance answer-key kind drift"):
            repair_database(self.database, content_root=self.root)

    def test_rollback_after_first_update(self) -> None:
        with closing(sqlite3.connect(self.database)) as connection:
            connection.execute(
                "CREATE TRIGGER fail_second_repair BEFORE UPDATE ON Exercise "
                f"WHEN OLD.id = '{REPAIRS[1][0]}' BEGIN SELECT RAISE(ABORT, 'injected failure'); END"
            )
            connection.commit()
        before = self._rows("Exercise")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "injected failure"):
            repair_database(self.database, apply=True, content_root=self.root)
        self.assertEqual(self._rows("Exercise"), before)

    def test_cli_requires_explicit_database_target(self) -> None:
        errors = io.StringIO()
        with redirect_stderr(errors), self.assertRaises(SystemExit) as exited:
            repair.main([])
        self.assertEqual(exited.exception.code, 2)
        self.assertIn("--database", errors.getvalue())

    def test_lesson_body_drift_reports_conflict_in_report_mode_and_aborts_apply(self) -> None:
        target_lesson = REPAIRS[0][2]
        with closing(sqlite3.connect(self.database)) as connection:
            connection.execute(
                "UPDATE Lesson SET bodyMarkdown = ? WHERE id = ?",
                ("# Manually edited body\nCustom note", target_lesson),
            )
            connection.commit()
        lessons_before = self._rows("Lesson")
        exercises_before = self._rows("Exercise")

        report = repair_database(self.database, apply=False, content_root=self.root)
        self.assertEqual(report["lessonSummary"]["conflicts"], 1)
        self.assertEqual(report["lessonConflicts"][0]["lessonId"], target_lesson)
        self.assertIn("Lesson bodyMarkdown drift", report["lessonConflicts"][0]["reason"])
        self.assertEqual(self._rows("Lesson"), lessons_before)

        with self.assertRaisesRegex(RepairError, "Lesson bodyMarkdown drift"):
            repair_database(self.database, apply=True, content_root=self.root)
        self.assertEqual(self._rows("Lesson"), lessons_before)
        self.assertEqual(self._rows("Exercise"), exercises_before)

    def test_lesson_ownership_and_source_hash_drift_report_conflict_and_reject_apply(self) -> None:
        target_lesson = REPAIRS[0][2]
        target_source = REPAIRS[0][3]
        with closing(sqlite3.connect(self.database)) as connection:
            connection.execute(
                "UPDATE ContentSource SET sha256 = ? WHERE id = ?",
                ("b" * 64, target_source),
            )
            connection.commit()
        lessons_before = self._rows("Lesson")
        report = repair_database(self.database, apply=False, content_root=self.root)
        self.assertEqual(report["lessonSummary"]["conflicts"], 1)
        self.assertIn("ContentSource sha256 drift", report["lessonConflicts"][0]["reason"])
        with self.assertRaisesRegex(RepairError, "ContentSource sha256 drift"):
            repair_database(self.database, apply=True, content_root=self.root)
        self.assertEqual(self._rows("Lesson"), lessons_before)

        with closing(sqlite3.connect(self.database)) as connection:
            connection.execute(
                "UPDATE ContentSource SET sha256 = ? WHERE id = ?",
                (SOURCE_HASH_HEX, target_source),
            )
            connection.execute(
                "UPDATE Lesson SET lessonType = 'ROADMAP' WHERE id = ?",
                (target_lesson,),
            )
            connection.commit()
        report_type = repair_database(self.database, apply=False, content_root=self.root)
        self.assertEqual(report_type["lessonSummary"]["conflicts"], 1)
        self.assertIn("Refusing non-DERIVED lessonType", report_type["lessonConflicts"][0]["reason"])
        with self.assertRaisesRegex(RepairError, "Refusing non-DERIVED lessonType"):
            repair_database(self.database, apply=True, content_root=self.root)


if __name__ == "__main__":
    unittest.main()
